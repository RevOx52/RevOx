const express = require("express");
const database = require("../database");
const auth = require("../middleware/auth");
const firebase = require("../firebase");

const router = express.Router();

function validId(value) {
    const number = Number(value);

    return Number.isSafeInteger(number) && number > 0
        ? number
        : null;
}

function validLimit(value) {
    const number = Number(value);

    if (!Number.isInteger(number)) {
        return 100;
    }

    return Math.min(Math.max(number, 1), 100);
}

// Отправка текстового сообщения.
router.post("/send", auth, async (req, res) => {
    const chatId = validId(req.body?.chatId);
    const text = typeof req.body?.text === "string"
        ? req.body.text.trim()
        : "";

    if (!chatId || !text) {
        return res.status(400).json({
            success: false,
            message: "Valid chatId and non-empty text required"
        });
    }

    if (text.length > 10000) {
        return res.status(400).json({
            success: false,
            message: "Message is too long"
        });
    }

    try {
        const userId = Number(req.user.id);

        const membership = await database.query(
            `SELECT id
             FROM chat_members
             WHERE chat_id = $1 AND user_id = $2
             LIMIT 1`,
            [chatId, userId]
        );

        if (!membership.length) {
            return res.status(403).json({
                success: false,
                message: "You are not a member of this chat"
            });
        }

        const inserted = await database.query(
            `INSERT INTO messages
                (chat_id, sender_id, text, "read")
             VALUES ($1, $2, $3, 0)
             RETURNING *`,
            [chatId, userId, text]
        );

        const data = inserted[0];

        if (!data) {
            throw new Error("Inserted message could not be retrieved");
        }

        if (req.io) {
            req.io.to("chat_" + chatId).emit("new_message", data);
        }

        try {
            const recipients = await database.query(
                `SELECT u.id, u.push_token
                 FROM chat_members cm
                 JOIN users u ON u.id = cm.user_id
                 WHERE cm.chat_id = $1
                   AND cm.user_id != $2`,
                [chatId, userId]
            );

            for (const receiver of recipients) {
                if (!receiver.push_token) continue;

                try {
                    await firebase.messaging().send({
                        token: receiver.push_token,
                        notification: {
                            title: "RevOx",
                            body: text.slice(0, 200)
                        },
                        data: {
                            chatId: String(chatId),
                            messageId: String(data.id)
                        }
                    });
                } catch (pushError) {
                    console.error(
                        "Push notification failed:",
                        pushError.message
                    );
                }
            }
        } catch (pushError) {
            console.error(
                "Could not process push notifications:",
                pushError.message
            );
        }

        return res.json({
            success: true,
            message: data
        });

    } catch (error) {
        console.error("Send message failed:", error.message);

        return res.status(500).json({
            success: false,
            message: "Could not send message"
        });
    }
});

// История сообщений с информацией о медиа.
router.get("/:chatId", auth, async (req, res) => {
    const chatId = validId(req.params.chatId);
    const beforeId = req.query.before
        ? validId(req.query.before)
        : null;
    const limit = validLimit(req.query.limit);

    if (!chatId || (req.query.before && !beforeId)) {
        return res.status(400).json({
            success: false,
            message: "Invalid chat ID or cursor"
        });
    }

    try {
        const userId = Number(req.user.id);

        const membership = await database.query(
            `SELECT id
             FROM chat_members
             WHERE chat_id = $1 AND user_id = $2
             LIMIT 1`,
            [chatId, userId]
        );

        if (!membership.length) {
            return res.status(403).json({
                success: false,
                message: "You are not a member of this chat"
            });
        }

        let result;

        if (beforeId) {
            result = await database.query(
                `SELECT
                    msg.*,
                    mf.id AS media_file_id,
                    mf.mime_type AS media_mime_type,
                    mf.size_bytes AS media_size_bytes
                 FROM messages msg
                 LEFT JOIN media_files mf ON mf.id = msg.media_id
                 WHERE msg.chat_id = $1 AND msg.id < $2
                 ORDER BY msg.id DESC
                 LIMIT $3`,
                [chatId, beforeId, limit + 1]
            );
        } else {
            result = await database.query(
                `SELECT
                    msg.*,
                    mf.id AS media_file_id,
                    mf.mime_type AS media_mime_type,
                    mf.size_bytes AS media_size_bytes
                 FROM messages msg
                 LEFT JOIN media_files mf ON mf.id = msg.media_id
                 WHERE msg.chat_id = $1
                 ORDER BY msg.id DESC
                 LIMIT $2`,
                [chatId, limit + 1]
            );
        }

        const hasMore = result.length > limit;

        if (hasMore) {
            result.pop();
        }

        const messages = result.reverse().map(msg => {
            const {
                media_file_id,
                media_mime_type,
                media_size_bytes,
                ...message
            } = msg;

            if (media_file_id) {
                message.media = {
                    id: media_file_id,
                    mime_type: media_mime_type,
                    size_bytes: media_size_bytes,
                    url: "/api/media/file/" + media_file_id
                };
            } else {
                message.media = null;
            }

            return message;
        });

        const nextCursor = hasMore && messages.length
            ? messages[0].id
            : null;

        return res.json({
            success: true,
            messages,
            hasMore,
            nextCursor
        });

    } catch (error) {
        console.error("Load messages failed:", error.message);

        return res.status(500).json({
            success: false,
            message: "Could not load messages"
        });
    }
});

module.exports = router;
