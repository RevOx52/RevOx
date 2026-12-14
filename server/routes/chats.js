const express = require("express");
const database = require("../database");
const auth = require("../middleware/auth");

const router = express.Router();

// Список личных чатов.
router.get("/", auth, async (req, res) => {
    try {
        const chats = await database.query(
            `SELECT
                c.id,
                u.id AS other_user_id,
                u.first_name,
                u.last_name,
                u.username,
                u.avatar,
                (
                    SELECT m.text
                    FROM messages m
                    WHERE m.chat_id = c.id
                    ORDER BY m.id DESC
                    LIMIT 1
                ) AS last_message
             FROM chats c
             JOIN chat_members me
                ON me.chat_id = c.id
             JOIN chat_members other
                ON other.chat_id = c.id
                AND other.user_id != $1
             JOIN users u
                ON u.id = other.user_id
             WHERE me.user_id = $1
             ORDER BY c.id DESC`,
            [req.user.id]
        );

        return res.json({
            success: true,
            chats
        });
    } catch (error) {
        console.error("Load chats error:", error.message);

        return res.status(500).json({
            success: false
        });
    }
});

// Создание личного чата.
router.post("/create", auth, async (req, res) => {
    const userId = Number(req.body?.userId);
    const currentUserId = Number(req.user.id);

    if (!Number.isSafeInteger(userId) || userId <= 0 ||
        userId === currentUserId) {
        return res.status(400).json({
            success: false,
            message: "Invalid user ID"
        });
    }

    const db = database.getPool();

    let client;

    try {
        await database.init();

        client = await db.connect();
        await client.query("BEGIN");

        const target = await client.query(
            "SELECT id FROM users WHERE id = $1",
            [userId]
        );

        if (!target.rows.length) {
            await client.query("ROLLBACK");

            return res.status(404).json({
                success: false,
                message: "User not found"
            });
        }

        const existing = await client.query(
            `SELECT c.id
             FROM chats c
             JOIN chat_members a ON a.chat_id = c.id
             JOIN chat_members b ON b.chat_id = c.id
             WHERE a.user_id = $1
               AND b.user_id = $2
               AND (
                   SELECT COUNT(*)
                   FROM chat_members cm
                   WHERE cm.chat_id = c.id
               ) = 2
             LIMIT 1`,
            [currentUserId, userId]
        );

        if (existing.rows.length) {
            await client.query("COMMIT");

            return res.json({
                success: true,
                chat_id: existing.rows[0].id
            });
        }

        const created = await client.query(
            "INSERT INTO chats DEFAULT VALUES RETURNING id"
        );

        const chatId = created.rows[0].id;

        await client.query(
            `INSERT INTO chat_members (chat_id, user_id)
             VALUES ($1, $2), ($1, $3)`,
            [chatId, currentUserId, userId]
        );

        await client.query("COMMIT");

        return res.json({
            success: true,
            chat_id: chatId
        });
    } catch (error) {
        if (client) {
            await client.query("ROLLBACK").catch(() => {});
        }

        console.error("Create chat error:", error.message);

        return res.status(500).json({
            success: false
        });
    } finally {
        if (client) {
            client.release();
        }
    }
});

module.exports = router;
