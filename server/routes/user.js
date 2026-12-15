const express = require("express");
const database = require("../database");
const auth = require("../middleware/auth");

const router = express.Router();

// Поиск пользователей.
router.get("/search", auth, async (req, res) => {
    try {
        const q = String(req.query.q || "").trim();

        if (!q) {
            return res.json({
                success: true,
                users: []
            });
        }

        const users = await database.query(
            `SELECT id, username, email, first_name,
                    last_name, avatar
             FROM users
             WHERE (
                username ILIKE $1
                OR email ILIKE $1
                OR first_name ILIKE $1
                OR last_name ILIKE $1
             )
             AND id != $2
             LIMIT 50`,
            [`%${q}%`, req.user.id]
        );

        return res.json({
            success: true,
            users
        });
    } catch (error) {
        console.error("User search error:", error.message);

        return res.status(500).json({
            success: false
        });
    }
});

// Получение своего профиля.
router.get("/me", auth, async (req, res) => {
    try {
        const users = await database.query(
            `SELECT id, username, email,
                    first_name, last_name, avatar,
                    last_seen
             FROM users
             WHERE id = $1`,
            [req.user.id]
        );

        const user = users[0] || null;

        if (user) {
            user.online = Boolean(
                global.onlineUsers?.has(String(user.id)) ||
                global.onlineUsers?.has(user.id)
            );
        }

        return res.json({
            success: true,
            user
        });
    } catch (error) {
        console.error("Profile load error:", error.message);

        return res.status(500).json({
            success: false
        });
    }
});

// Просмотр профиля другого пользователя.
router.get("/:userId", auth, async (req, res) => {
    try {
        const userId = Number(req.params.userId);

        if (!Number.isInteger(userId) || userId <= 0) {
            return res.status(400).json({
                success: false,
                message: "Invalid user ID"
            });
        }

        if (userId === Number(req.user.id)) {
            return res.redirect("/api/user/me");
        }

        const access = await database.query(
            `SELECT 1
             FROM chat_members mine
             INNER JOIN chat_members theirs
                ON theirs.chat_id = mine.chat_id
             WHERE mine.user_id = $1
               AND theirs.user_id = $2
             LIMIT 1`,
            [req.user.id, userId]
        );

        if (!access.length) {
            return res.status(403).json({
                success: false,
                message: "Profile is not available"
            });
        }

        const users = await database.query(
            `SELECT id, username, first_name,
                    last_name, avatar, last_seen
             FROM users
             WHERE id = $1
             LIMIT 1`,
            [userId]
        );

        if (!users.length) {
            return res.status(404).json({
                success: false,
                message: "User not found"
            });
        }

        const user = users[0];

        user.online = Boolean(
            global.onlineUsers?.has(String(user.id)) ||
            global.onlineUsers?.has(user.id)
        );

        return res.json({
            success: true,
            user
        });
    } catch (error) {
        console.error("User profile error:", error.message);

        return res.status(500).json({
            success: false
        });
    }
});

// Сохранение FCM-токена.
router.post("/push-token", auth, async (req, res) => {
    try {
        const token = req.body?.token;

        if (typeof token !== "string" || !token.trim()) {
            return res.status(400).json({
                success: false,
                message: "Token required"
            });
        }

        await database.run(
            `UPDATE users
             SET push_token = $1
             WHERE id = $2`,
            [token, req.user.id]
        );

        return res.json({
            success: true
        });
    } catch (error) {
        console.error("Push token error:", error.message);

        return res.status(500).json({
            success: false
        });
    }
});

// Обновление профиля.
router.put("/update", auth, async (req, res) => {
    try {
        const {
            username,
            first_name,
            last_name,
            avatar
        } = req.body || {};

        const values = [
            typeof username === "string" ? username.trim() : "",
            typeof first_name === "string" ? first_name.trim() : "",
            typeof last_name === "string" ? last_name.trim() : "",
            typeof avatar === "string" ? avatar.trim() : ""
        ];

        if (
            values[0].length > 40 ||
            values[1].length > 80 ||
            values[2].length > 80 ||
            values[3].length > 2000
        ) {
            return res.status(400).json({
                success: false,
                message: "Profile data is too long"
            });
        }

        await database.run(
            `UPDATE users
             SET username = $1,
                 first_name = $2,
                 last_name = $3,
                 avatar = $4
             WHERE id = $5`,
            [...values, req.user.id]
        );

        return res.json({
            success: true
        });
    } catch (error) {
        if (error.code === "23505") {
            return res.status(409).json({
                success: false,
                message: "Username is already taken"
            });
        }

        console.error("Profile update error:", error.message);

        return res.status(500).json({
            success: false
        });
    }
});

module.exports = router;
