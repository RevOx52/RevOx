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
                u.last_seen,
                me.pinned_at AS chat_pinned_at,
                (
                    SELECT COUNT(*)::int
                    FROM messages unread
                    WHERE unread.chat_id = c.id
                      AND unread.sender_id != $1
                      AND unread.id > COALESCE(me.last_read, 0)
                      AND unread.deleted_at IS NULL
                      AND NOT EXISTS (
                          SELECT 1
                          FROM message_user_deletions mud
                          WHERE mud.message_id = unread.id
                            AND mud.user_id = $1
                      )
                ) AS unread_count,
                (
                    SELECT m.created_at
                    FROM messages m
                    WHERE m.chat_id = c.id
                      AND m.deleted_at IS NULL
                      AND NOT EXISTS (
                          SELECT 1
                          FROM message_user_deletions mud
                          WHERE mud.message_id = m.id
                            AND mud.user_id = $1
                      )
                    ORDER BY m.id DESC
                    LIMIT 1
                ) AS last_message_time,
                (
                    SELECT m.text
                    FROM messages m
                    WHERE m.chat_id = c.id
                      AND m.deleted_at IS NULL
                      AND NOT EXISTS (
                          SELECT 1
                          FROM message_user_deletions mud
                          WHERE mud.message_id = m.id
                            AND mud.user_id = $1
                      )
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
             ORDER BY me.pinned_at DESC NULLS LAST, c.id DESC`,
            [req.user.id]
        );

        const onlineUsers = global.onlineUsers;

        const enrichedChats = chats.map(chat => ({
            ...chat,
            is_online: Boolean(
                onlineUsers &&
                onlineUsers.get(Number(chat.other_user_id))?.size > 0
            ),
            is_pinned: Boolean(chat.chat_pinned_at)
        }));

        return res.json({
            success: true,
            chats: enrichedChats
        });
    } catch (error) {
        console.error("Load chats error:", error.message);

        return res.status(500).json({
            success: false
        });
    }
});

// Закрепление или открепление чата для текущего пользователя.
router.post("/:chatId/pin", auth, async (req, res) => {
    const chatId = Number(req.params.chatId);
    const userId = Number(req.user.id);
    const pinned = req.body?.pinned === true;

    if (!Number.isSafeInteger(chatId) || chatId <= 0) {
        return res.status(400).json({ success: false });
    }

    try {
        const result = await database.query(
            `UPDATE chat_members
             SET pinned_at = CASE WHEN $3
                 THEN NOW()
                 ELSE NULL
             END
             WHERE chat_id = $1 AND user_id = $2
             RETURNING pinned_at`,
            [chatId, userId, pinned]
        );

        if (!result.length) {
            return res.status(404).json({
                success: false,
                message: "Chat not found"
            });
        }

        return res.json({
            success: true,
            pinned: Boolean(result[0].pinned_at)
        });
    } catch (error) {
        console.error("Pin chat failed:", error.message);
        return res.status(500).json({ success: false });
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

// Очистка истории только для текущего пользователя.
router.delete("/:chatId/history", auth, async (req, res) => {
    const chatId = Number(req.params.chatId);
    const userId = Number(req.user.id);

    if (!Number.isSafeInteger(chatId) || chatId <= 0) {
        return res.status(400).json({
            success: false,
            message: "Invalid chat ID"
        });
    }

    try {
        const membership = await database.query(
            `SELECT id
             FROM chat_members
             WHERE chat_id = $1 AND user_id = $2
             LIMIT 1`,
            [chatId, userId]
        );

        if (!membership.length) {
            return res.status(404).json({
                success: false,
                message: "Chat not found"
            });
        }

        await database.query(
            `INSERT INTO message_user_deletions (message_id, user_id)
             SELECT id, $2
             FROM messages
             WHERE chat_id = $1
             ON CONFLICT (message_id, user_id) DO NOTHING`,
            [chatId, userId]
        );

        await database.query(
            `UPDATE chat_members
             SET last_read = 0
             WHERE chat_id = $1 AND user_id = $2`,
            [chatId, userId]
        );

        return res.json({
            success: true,
            message: "Chat history cleared"
        });
    } catch (error) {
        console.error("Clear chat history failed:", error.message);

        return res.status(500).json({
            success: false,
            message: "Could not clear chat history"
        });
    }
});

// Удаление чата только у текущего пользователя.
router.delete("/:chatId", auth, async (req, res) => {
    const chatId = Number(req.params.chatId);
    const userId = Number(req.user.id);

    if (!Number.isSafeInteger(chatId) || chatId <= 0) {
        return res.status(400).json({
            success: false,
            message: "Invalid chat ID"
        });
    }

    try {
        const result = await database.query(
            `DELETE FROM chat_members
             WHERE chat_id = $1
               AND user_id = $2
             RETURNING chat_id`,
            [chatId, userId]
        );

        if (!result.length) {
            return res.status(404).json({
                success: false,
                message: "Chat not found"
            });
        }

        return res.json({
            success: true,
            message: "Chat deleted"
        });
    } catch (error) {
        console.error("Delete chat failed:", error.message);

        return res.status(500).json({
            success: false,
            message: "Could not delete chat"
        });
    }
});

module.exports = router;
