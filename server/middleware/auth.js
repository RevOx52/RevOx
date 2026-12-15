const jwt = require("jsonwebtoken");
const database = require("../database");

require("dotenv").config();

async function auth(req, res, next) {
    const header = req.headers.authorization;

    if (!header) {
        return res.status(401).json({
            success: false,
            message: "Token required"
        });
    }

    const parts = header.trim().split(/\s+/);

    if (
        parts.length !== 2 ||
        parts[0].toLowerCase() !== "bearer" ||
        !parts[1]
    ) {
        return res.status(401).json({
            success: false,
            message: "Invalid authorization format"
        });
    }

    try {
        if (!process.env.JWT_SECRET) {
            throw new Error("JWT_SECRET is not configured");
        }

        const decoded = jwt.verify(
            parts[1],
            process.env.JWT_SECRET,
            { algorithms: ["HS256"] }
        );

        if (
            !decoded ||
            typeof decoded.email !== "string" ||
            !decoded.email.trim()
        ) {
            return res.status(401).json({
                success: false,
                message: "Invalid token payload"
            });
        }

        await database.init();

        const email = decoded.email.trim().toLowerCase();

        const users = await database.query(
            `SELECT id, email
             FROM users
             WHERE email = $1
             LIMIT 1`,
            [email]
        );

        if (!users.length) {
            return res.status(401).json({
                success: false,
                message: "User not found"
            });
        }

        const user = users[0];
        const userId = Number(user.id);

        if (!Number.isSafeInteger(userId) || userId <= 0) {
            return res.status(500).json({
                success: false,
                message: "Authentication failed"
            });
        }

        // Проверяем сессию для новых токенов.
        // Старые токены без sid временно остаются совместимыми.
        if (decoded.sid) {
            const sessions = await database.query(
                `UPDATE user_sessions
                 SET last_used_at = NOW()
                 WHERE id = $1
                   AND user_id = $2
                   AND revoked_at IS NULL
                   AND expires_at > NOW()
                 RETURNING id`,
                [decoded.sid, userId]
            );

            if (!sessions.length) {
                return res.status(401).json({
                    success: false,
                    message: "Session revoked or expired"
                });
            }
        }

        req.user = {
            ...decoded,
            id: userId,
            email: user.email
        };

        return next();
    } catch (error) {
        if (error.message === "JWT_SECRET is not configured") {
            console.error("Authentication configuration error");

            return res.status(500).json({
                success: false,
                message: "Authentication service unavailable"
            });
        }

        if (
            error.name === "JsonWebTokenError" ||
            error.name === "TokenExpiredError" ||
            error.name === "NotBeforeError"
        ) {
            return res.status(401).json({
                success: false,
                message: "Invalid or expired token"
            });
        }

        console.error("Authentication error:", error.message);

        return res.status(500).json({
            success: false,
            message: "Authentication failed"
        });
    }
}

module.exports = auth;
