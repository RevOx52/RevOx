const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { OAuth2Client } = require("google-auth-library");
const { randomInt, randomUUID } = require("crypto");
require("dotenv").config();

const sendCode = require("../mail");
const database = require("../database");

const googleClient = new OAuth2Client();

const router = express.Router();

const codes = new Map();
const verifiedEmails = new Map();

const CODE_TTL = 5 * 60 * 1000;
const VERIFIED_TTL = 10 * 60 * 1000;

function normalizeEmail(value) {
    return typeof value === "string" ? value.trim().toLowerCase() : "";
}

function validEmail(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function publicUser(user) {
    return {
        id: user.id,
        email: user.email,
        username: user.username || "",
        first_name: user.first_name || "",
        last_name: user.last_name || "",
        avatar: user.avatar || ""
    };
}

async function createAuthSession(req, user) {
    if (!process.env.JWT_SECRET) {
        throw new Error("JWT_SECRET is not configured");
    }

    const sessionId = randomUUID();
    const userAgent = String(req.get("user-agent") || "").slice(0, 500);
    const deviceName = userAgent.slice(0, 120) || "Unknown device";
    const ipAddress = req.ip || null;

    await database.query(
        `INSERT INTO user_sessions (
            id, user_id, device_name, user_agent,
            ip_address, created_at, last_used_at, expires_at
        )
        VALUES (
            $1, $2, $3, $4, $5,
            NOW(), NOW(), NOW() + INTERVAL '5 years'
        )`,
        [sessionId, user.id, deviceName, userAgent, ipAddress]
    );

    const token = jwt.sign(
        {
            id: user.id,
            email: user.email,
            sid: sessionId
        },
        process.env.JWT_SECRET,
        { expiresIn: "5y" }
    );

    return { token, sessionId };
}

async function findUser(email) {
    const users = await database.query(
        `SELECT id, email, username, first_name,
                last_name, avatar, password, google_sub
         FROM users
         WHERE email = $1
         LIMIT 1`,
        [email]
    );

    return users[0] || null;
}


router.post("/google", async (req, res) => {
    const idToken = typeof req.body?.idToken === "string"
        ? req.body.idToken : "";
    const nonce = typeof req.body?.nonce === "string"
        ? req.body.nonce : "";
    const clientId = process.env.GOOGLE_CLIENT_ID;

    if (!idToken || !nonce) {
        return res.status(400).json({
            success: false,
            message: "Google credential is missing"
        });
    }

    if (!clientId) {
        return res.status(503).json({
            success: false,
            message: "Google sign-in is not configured on the server"
        });
    }

    try {
        await database.init();

        const ticket = await googleClient.verifyIdToken({
            idToken,
            audience: clientId
        });

        const payload = ticket.getPayload();

        if (
            !payload ||
            !payload.sub ||
            !payload.email ||
            payload.email_verified !== true ||
            payload.nonce !== nonce
        ) {
            return res.status(401).json({
                success: false,
                message: "Google account verification failed"
            });
        }

        const email = normalizeEmail(payload.email);
        const googleSub = String(payload.sub);

        if (!validEmail(email)) {
            return res.status(401).json({
                success: false,
                message: "Google did not provide a verified email"
            });
        }

        const linkedRows = await database.query(
            `SELECT id, email, username, first_name, last_name,
                    avatar, password, google_sub
             FROM users
             WHERE google_sub = $1
             LIMIT 1`,
            [googleSub]
        );

        const linkedUser = linkedRows[0] || null;
        const emailUser = await findUser(email);

        if (
            linkedUser &&
            emailUser &&
            String(linkedUser.id) !== String(emailUser.id)
        ) {
            return res.status(409).json({
                success: false,
                message: "This Google account conflicts with another RevOx account"
            });
        }

        let user = linkedUser || emailUser;

        if (user && user.google_sub && user.google_sub !== googleSub) {
            return res.status(409).json({
                success: false,
                message: "This email is already linked to another Google account"
            });
        }

        const fullName = String(payload.name || "").trim();
        const firstName = String(
            payload.given_name ||
            fullName.split(/\s+/)[0] ||
            email.split("@")[0]
        ).slice(0, 80);

        const lastName = String(
            payload.family_name ||
            fullName.split(/\s+/).slice(1).join(" ")
        ).slice(0, 80);

        const avatar = String(payload.picture || "").slice(0, 2000);

        if (user) {
            await database.query(
                `UPDATE users
                 SET email = $1,
                     google_sub = $2,
                     first_name = COALESCE(NULLIF(first_name, ''), $3),
                     last_name = COALESCE(NULLIF(last_name, ''), $4),
                     avatar = COALESCE(NULLIF(avatar, ''), $5)
                 WHERE id = $6`,
                [email, googleSub, firstName, lastName, avatar, user.id]
            );

            const refreshed = await database.query(
                `SELECT id, email, username, first_name,
                        last_name, avatar, password, google_sub
                 FROM users
                 WHERE id = $1
                 LIMIT 1`,
                [user.id]
            );

            user = refreshed[0];
        } else {
            const username =
                `g_${googleSub.slice(-10)}_${randomInt(1000, 10000)}`;

            const created = await database.query(
                `INSERT INTO users (
                    email, username, first_name, last_name,
                    avatar, password, google_sub
                 )
                 VALUES ($1, $2, $3, $4, $5, NULL, $6)
                 RETURNING id, email, username, first_name,
                           last_name, avatar, password, google_sub`,
                [email, username, firstName, lastName, avatar, googleSub]
            );

            user = created[0];
        }

        const session = await createAuthSession(req, user);

        return res.json({
            success: true,
            token: session.token,
            user: publicUser(user)
        });
    } catch (error) {
        console.error("Google sign-in error:", error.message);

        if (error.code === "23505") {
            return res.status(409).json({
                success: false,
                message: "This account is already registered. Try again."
            });
        }

        return res.status(error.code ? 500 : 401).json({
            success: false,
            message: error.code
                ? "Google sign-in is temporarily unavailable"
                : "Google account verification failed"
        });
    }
});

router.post("/check", async (req, res) => {
    const email = normalizeEmail(req.body?.email);

    if (!validEmail(email)) {
        return res.status(400).json({
            success: false,
            message: "Enter a valid email"
        });
    }

    try {
        await database.init();
        const user = await findUser(email);

        return res.json({ exists: Boolean(user) });
    } catch (error) {
        console.error("Auth check error:", error.message);

        return res.status(500).json({
            success: false,
            message: "Could not check account"
        });
    }
});

router.post("/register", async (req, res) => {
    const email = normalizeEmail(req.body?.email);

    if (!validEmail(email)) {
        return res.status(400).json({
            success: false,
            message: "Enter a valid email"
        });
    }

    try {
        await database.init();

        const code = String(randomInt(100000, 1000000));

        codes.set(email, {
            code,
            expires: Date.now() + CODE_TTL
        });

        verifiedEmails.delete(email);

        try {
            await sendCode(email, code);
        } catch (error) {
            codes.delete(email);
            throw error;
        }

        return res.json({ success: true });
    } catch (error) {
        console.error("Send verification code error:", error.message);

        return res.status(500).json({
            success: false,
            message: "Could not send verification email"
        });
    }
});

router.post("/verify", async (req, res) => {
    const email = normalizeEmail(req.body?.email);
    const code = String(req.body?.code ?? "").trim();
    const saved = codes.get(email);

    if (!validEmail(email) || !saved) {
        return res.status(400).json({
            success: false,
            message: "Code not found or expired"
        });
    }

    if (Date.now() > saved.expires) {
        codes.delete(email);

        return res.status(400).json({
            success: false,
            message: "Code expired"
        });
    }

    if (code !== saved.code) {
        return res.status(400).json({
            success: false,
            message: "Wrong code"
        });
    }

    try {
        await database.init();
        const user = await findUser(email);
        codes.delete(email);

        if (user) {
            const session = await createAuthSession(req, user);

            return res.json({
                success: true,
                exists: true,
                token: session.token,
                user: publicUser(user)
            });
        }

        verifiedEmails.set(email, Date.now() + VERIFIED_TTL);

        return res.json({
            success: true,
            exists: false,
            needsRegistration: true
        });
    } catch (error) {
        console.error("Verify code error:", error.message);

        return res.status(500).json({
            success: false,
            message: "Verification failed"
        });
    }
});

router.post("/complete-registration", async (req, res) => {
    const email = normalizeEmail(req.body?.email);

    const firstName = typeof req.body?.firstName === "string"
        ? req.body.firstName.trim() : "";

    const lastName = typeof req.body?.lastName === "string"
        ? req.body.lastName.trim() : "";

    const username = typeof req.body?.username === "string"
        ? req.body.username.trim() : "";

    const avatar = typeof req.body?.avatar === "string"
        ? req.body.avatar.trim() : "";

    const password = typeof req.body?.password === "string"
        ? req.body.password : "";

    const verifiedUntil = verifiedEmails.get(email);

    if (!validEmail(email) || !verifiedUntil || Date.now() > verifiedUntil) {
        verifiedEmails.delete(email);

        return res.status(403).json({
            success: false,
            message: "Verify your email first"
        });
    }

    if (
        !firstName ||
        firstName.length > 80 ||
        lastName.length > 80 ||
        !/^[a-zA-Z0-9_]{3,24}$/.test(username) ||
        avatar.length > 2000 ||
        password.length > 200
    ) {
        return res.status(400).json({
            success: false,
            message: "Invalid profile data"
        });
    }

    try {
        await database.init();

        if (await findUser(email)) {
            verifiedEmails.delete(email);

            return res.status(409).json({
                success: false,
                message: "Account already exists"
            });
        }

        if (username) {
            const existing = await database.query(
                `SELECT id FROM users WHERE username = $1 LIMIT 1`,
                [username]
            );

            if (existing.length) {
                return res.status(409).json({
                    success: false,
                    message: "Username is already taken"
                });
            }
        }

        const passwordHash = password
            ? await bcrypt.hash(password, 10)
            : "";

        const created = await database.query(
            `INSERT INTO users (
                email, username, first_name,
                last_name, avatar, password
            )
            VALUES ($1, $2, $3, $4, $5, $6)
            RETURNING id, email, username,
                      first_name, last_name, avatar, password`,
            [
                email,
                username || null,
                firstName,
                lastName,
                avatar,
                passwordHash
            ]
        );

        const user = created[0];

        if (!user) {
            throw new Error("Created user could not be found");
        }

        const session = await createAuthSession(req, user);
        verifiedEmails.delete(email);

        return res.status(201).json({
            success: true,
            token: session.token,
            user: publicUser(user)
        });
    } catch (error) {
        if (error.code === "23505") {
            return res.status(409).json({
                success: false,
                message: "Email or username is already taken"
            });
        }

        console.error("Complete registration error:", error.message);

        return res.status(500).json({
            success: false,
            message: "Could not create account"
        });
    }
});

router.post("/set-password", async (req, res) => {
    const email = normalizeEmail(req.body?.email);
    const password = req.body?.password;

    const firstName = typeof req.body?.firstName === "string"
        ? req.body.firstName.trim() : "";

    const lastName = typeof req.body?.lastName === "string"
        ? req.body.lastName.trim() : "";

    const username = typeof req.body?.username === "string"
        ? req.body.username.trim() : "";

    const avatar = typeof req.body?.avatar === "string"
        ? req.body.avatar.trim() : "";

    const verifiedUntil = verifiedEmails.get(email);

    if (!validEmail(email) || !verifiedUntil || Date.now() > verifiedUntil) {
        return res.status(403).json({
            success: false,
            message: "Verify your email first"
        });
    }

    if (
        typeof password !== "string" ||
        password.length < 8 ||
        password.length > 200 ||
        !firstName ||
        !username
    ) {
        return res.status(400).json({
            success: false,
            message: "Password (8+ characters), first name and username required"
        });
    }

    try {
        await database.init();

        if (await findUser(email)) {
            return res.status(409).json({
                success: false,
                message: "Account already exists"
            });
        }

        const existingUsername = await database.query(
            `SELECT id FROM users WHERE username = $1 LIMIT 1`,
            [username]
        );

        if (existingUsername.length) {
            return res.status(409).json({
                success: false,
                message: "Username is already taken"
            });
        }

        const hash = await bcrypt.hash(password, 10);

        const created = await database.query(
            `INSERT INTO users (
                email, username, first_name,
                last_name, avatar, password
            )
            VALUES ($1, $2, $3, $4, $5, $6)
            RETURNING id, email, username,
                      first_name, last_name, avatar`,
            [email, username, firstName, lastName, avatar, hash]
        );

        const user = created[0];
        const session = await createAuthSession(req, user);

        verifiedEmails.delete(email);

        return res.status(201).json({
            success: true,
            token: session.token,
            user: publicUser(user)
        });
    } catch (error) {
        if (error.code === "23505") {
            return res.status(409).json({
                success: false,
                message: "Email or username is already taken"
            });
        }

        console.error("Legacy registration error:", error.message);

        return res.status(500).json({
            success: false,
            message: "Account creation failed"
        });
    }
});

router.post("/login", async (req, res) => {
    const email = normalizeEmail(req.body?.email);
    const password = req.body?.password;

    if (!validEmail(email) || typeof password !== "string") {
        return res.status(400).json({
            success: false,
            message: "Email and password required"
        });
    }

    try {
        await database.init();

        const user = await findUser(email);

        if (!user || !user.password) {
            return res.status(401).json({
                success: false,
                message: "Invalid email or password"
            });
        }

        const match = await bcrypt.compare(password, user.password);

        if (!match) {
            return res.status(401).json({
                success: false,
                message: "Invalid email or password"
            });
        }

        const session = await createAuthSession(req, user);

        return res.json({
            success: true,
            token: session.token,
            user: publicUser(user)
        });
    } catch (error) {
        console.error("Login error:", error.message);

        return res.status(500).json({
            success: false,
            message: "Login failed"
        });
    }
});

module.exports = router;
