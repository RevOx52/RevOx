const express = require("express");
const database = require("../database");
const auth = require("../middleware/auth");
const firebase = require("../firebase");

const router = express.Router();

function validId(value) {
    const number = Number(value);
    return Number.isSafeInteger(number) && number > 0 ? number : null;
}

function validLimit(value) {
    const number = Number(value);
    if (!Number.isInteger(number)) return 100;
    return Math.min(Math.max(number, 1), 100);
}

async function isMember(chatId, userId) {
    const rows = await database.query(
        `SELECT 1 FROM chat_members
         WHERE chat_id = $1 AND user_id = $2 LIMIT 1`,
        [chatId, userId]
    );
    return rows.length > 0;
}

async function getMessage(messageId) {
    const rows = await database.query(
        "SELECT * FROM messages WHERE id = $1 LIMIT 1",
        [messageId]
    );
    return rows[0] || null;
}

function emit(chatId, event, data) {
    if (global.io) {
        global.io.to("chat_" + chatId).emit(event, data);
    }
}

// Отправка текстового сообщения.
router.post("/send", auth, async (req, res) => {
    const chatId = validId(req.body?.chatId);
    const text = typeof req.body?.text === "string"
        ? req.body.text.trim()
        : "";
    const replyTo = req.body?.replyToMessageId
        ? validId(req.body.replyToMessageId)
        : null;

    if (!chatId || !text || text.length > 10000) {
        return res.status(400).json({
            success: false,
            message: "Invalid chat ID or message text"
        });
    }

    if (req.body?.replyToMessageId && !replyTo) {
        return res.status(400).json({
            success: false,
            message: "Invalid reply message ID"
        });
    }

    try {
        const userId = Number(req.user.id);

        if (!await isMember(chatId, userId)) {
            return res.status(403).json({
                success: false,
                message: "You are not a member of this chat"
            });
        }

        if (replyTo) {
            const parent = await database.query(
                `SELECT id FROM messages
                 WHERE id = $1 AND chat_id = $2
                   AND deleted_at IS NULL`,
                [replyTo, chatId]
            );

            if (!parent.length) {
                return res.status(404).json({
                    success: false,
                    message: "Reply message not found"
                });
            }
        }

        const inserted = await database.query(
            `INSERT INTO messages
                (chat_id, sender_id, text, "read",
                 reply_to_message_id)
             VALUES ($1, $2, $3, 0, $4)
             RETURNING *`,
            [chatId, userId, text, replyTo]
        );

        const message = inserted[0];

        await database.query(
            `INSERT INTO message_receipts (message_id, user_id)
             SELECT $1, user_id
             FROM chat_members
             WHERE chat_id = $2 AND user_id != $3
             ON CONFLICT DO NOTHING`,
            [message.id, chatId, userId]
        );

        emit(chatId, "new_message", message);

        try {
            const recipients = await database.query(
                `SELECT u.id, u.push_token
                 FROM chat_members cm
                 JOIN users u ON u.id = cm.user_id
                 WHERE cm.chat_id = $1 AND cm.user_id != $2`,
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
                            messageId: String(message.id)
                        }
                    });
                } catch (error) {
                    console.error("Push notification failed:", error.message);
                }
            }
        } catch (error) {
            console.error("Push processing failed:", error.message);
        }

        return res.json({ success: true, message });
    } catch (error) {
        console.error("Send message failed:", error.message);
        return res.status(500).json({
            success: false,
            message: "Could not send message"
        });
    }
});

// Отметить сообщения прочитанными.
router.post("/:chatId/read", auth, async (req, res) => {
    const chatId = validId(req.params.chatId);
    const upToId = validId(req.body?.upToMessageId);

    if (!chatId || !upToId) {
        return res.status(400).json({ success: false });
    }

    try {
        const userId = Number(req.user.id);

        if (!await isMember(chatId, userId)) {
            return res.status(403).json({ success: false });
        }

        const exists = await database.query(
            `SELECT id FROM messages
             WHERE id = $1 AND chat_id = $2`,
            [upToId, chatId]
        );

        if (!exists.length) {
            return res.status(404).json({ success: false });
        }

        await database.query(
            `UPDATE chat_members
             SET last_read = GREATEST(COALESCE(last_read, 0), $1)
             WHERE chat_id = $2 AND user_id = $3`,
            [upToId, chatId, userId]
        );

        await database.query(
            `UPDATE message_receipts mr
             SET read_at = COALESCE(read_at, NOW()),
                 delivered_at = COALESCE(delivered_at, NOW())
             FROM messages m
             WHERE mr.message_id = m.id
               AND m.chat_id = $1
               AND m.sender_id != $2
               AND m.id <= $3
               AND mr.user_id = $2`,
            [chatId, userId, upToId]
        );

        emit(chatId, "messages_read", {
            chatId,
            userId,
            upToMessageId: upToId
        });

        return res.json({ success: true });
    } catch (error) {
        console.error("Mark read failed:", error.message);
        return res.status(500).json({ success: false });
    }
});

// Редактирование своего сообщения.
router.patch("/:messageId", auth, async (req, res) => {
    const messageId = validId(req.params.messageId);
    const text = typeof req.body?.text === "string"
        ? req.body.text.trim()
        : "";

    if (!messageId || !text || text.length > 10000) {
        return res.status(400).json({ success: false });
    }

    try {
        const userId = Number(req.user.id);
        const message = await getMessage(messageId);

        if (!message) {
            return res.status(404).json({ success: false });
        }

        if (Number(message.sender_id) !== userId) {
            return res.status(403).json({ success: false });
        }

        if (message.deleted_at) {
            return res.status(400).json({
                success: false,
                message: "Message was deleted"
            });
        }

        const updated = await database.query(
            `UPDATE messages
             SET text = $1, edited_at = NOW()
             WHERE id = $2
             RETURNING *`,
            [text, messageId]
        );

        emit(message.chat_id, "message_updated", updated[0]);

        return res.json({
            success: true,
            message: updated[0]
        });
    } catch (error) {
        console.error("Edit message failed:", error.message);
        return res.status(500).json({ success: false });
    }
});

// Удаление для себя или для всех.
router.delete("/:messageId", auth, async (req, res) => {
    const messageId = validId(req.params.messageId);
    const mode = req.query.mode === "all" ? "all" : "me";

    if (!messageId) {
        return res.status(400).json({ success: false });
    }

    try {
        const userId = Number(req.user.id);
        const message = await getMessage(messageId);

        if (!message) {
            return res.status(404).json({ success: false });
        }

        if (!await isMember(message.chat_id, userId)) {
            return res.status(403).json({ success: false });
        }

        if (mode === "all") {
            if (Number(message.sender_id) !== userId) {
                return res.status(403).json({
                    success: false,
                    message: "Only the sender can delete for everyone"
                });
            }

            await database.query(
                `UPDATE messages
                 SET deleted_at = NOW(),
                     text = 'Сообщение удалено',
                     media_id = NULL,
                     edited_at = NULL
                 WHERE id = $1`,
                [messageId]
            );

            emit(message.chat_id, "message_deleted", {
                messageId,
                mode: "all"
            });
        } else {
            await database.query(
                `INSERT INTO message_user_deletions
                    (message_id, user_id)
                 VALUES ($1, $2)
                 ON CONFLICT (message_id, user_id)
                 DO UPDATE SET deleted_at = NOW()`,
                [messageId, userId]
            );
        }

        return res.json({ success: true, mode });
    } catch (error) {
        console.error("Delete message failed:", error.message);
        return res.status(500).json({ success: false });
    }
});

// Закрепление или открепление сообщения.
router.post("/:messageId/pin", auth, async (req, res) => {
    const messageId = validId(req.params.messageId);
    const pinned = req.body?.pinned !== false;

    if (!messageId) {
        return res.status(400).json({ success: false });
    }

    try {
        const userId = Number(req.user.id);
        const message = await getMessage(messageId);

        if (!message || !await isMember(message.chat_id, userId)) {
            return res.status(404).json({ success: false });
        }

        if (message.deleted_at) {
            return res.status(400).json({ success: false });
        }

        const updated = await database.query(
            `UPDATE messages
             SET pinned_at = CASE WHEN $1 THEN NOW() ELSE NULL END
             WHERE id = $2
             RETURNING id, chat_id, pinned_at`,
            [pinned, messageId]
        );

        emit(message.chat_id, "message_pin_updated", updated[0]);

        return res.json({
            success: true,
            message: updated[0]
        });
    } catch (error) {
        console.error("Pin message failed:", error.message);
        return res.status(500).json({ success: false });
    }
});

// Добавить реакцию.
router.post("/:messageId/reactions", auth, async (req, res) => {
    const messageId = validId(req.params.messageId);
    const emoji = typeof req.body?.emoji === "string"
        ? req.body.emoji.trim()
        : "";

    if (!messageId || !emoji || emoji.length > 16) {
        return res.status(400).json({ success: false });
    }

    try {
        const userId = Number(req.user.id);
        const message = await getMessage(messageId);

        if (!message || message.deleted_at ||
            !await isMember(message.chat_id, userId)) {
            return res.status(404).json({ success: false });
        }

        await database.query(
            `INSERT INTO message_reactions
                (message_id, user_id, reaction)
             VALUES ($1, $2, $3)
             ON CONFLICT (message_id, user_id, reaction) DO NOTHING`,
            [messageId, userId, emoji]
        );

        const reactions = await database.query(
            `SELECT reaction AS emoji, COUNT(*)::int AS count,
                    ARRAY_AGG(user_id) AS user_ids
             FROM message_reactions
             WHERE message_id = $1
             GROUP BY reaction`,
            [messageId]
        );

        const data = { messageId, reactions };
        emit(message.chat_id, "message_reactions_updated", data);

        return res.json({ success: true, ...data });
    } catch (error) {
        console.error("Add reaction failed:", error.message);
        return res.status(500).json({ success: false });
    }
});

// Удалить свою реакцию.
router.delete("/:messageId/reactions", auth, async (req, res) => {
    const messageId = validId(req.params.messageId);
    const emoji = typeof req.query.emoji === "string"
        ? req.query.emoji
        : "";

    if (!messageId || !emoji) {
        return res.status(400).json({ success: false });
    }

    try {
        const userId = Number(req.user.id);
        const message = await getMessage(messageId);

        if (!message || !await isMember(message.chat_id, userId)) {
            return res.status(404).json({ success: false });
        }

        await database.query(
            `DELETE FROM message_reactions
             WHERE message_id = $1 AND user_id = $2 AND reaction = $3`,
            [messageId, userId, emoji]
        );

        const reactions = await database.query(
            `SELECT reaction AS emoji, COUNT(*)::int AS count,
                    ARRAY_AGG(user_id) AS user_ids
             FROM message_reactions
             WHERE message_id = $1
             GROUP BY reaction`,
            [messageId]
        );

        const data = { messageId, reactions };
        emit(message.chat_id, "message_reactions_updated", data);

        return res.json({ success: true, ...data });
    } catch (error) {
        console.error("Remove reaction failed:", error.message);
        return res.status(500).json({ success: false });
    }
});

// Пересылка сообщения в другой чат.
router.post("/:messageId/forward", auth, async (req, res) => {
    const messageId = validId(req.params.messageId);
    const targetChatId = validId(req.body?.chatId);

    if (!messageId || !targetChatId) {
        return res.status(400).json({ success: false });
    }

    const db = database.getPool();
    let client;

    try {
        const userId = Number(req.user.id);
        const source = await getMessage(messageId);

        if (!source || source.deleted_at ||
            !await isMember(source.chat_id, userId) ||
            !await isMember(targetChatId, userId)) {
            return res.status(403).json({ success: false });
        }

        client = await db.connect();
        await client.query("BEGIN");

        let newMediaId = null;

        if (source.media_id) {
            const copiedMedia = await client.query(
                `INSERT INTO media_files
                    (chat_id, sender_id, filename, mime_type, size_bytes)
                 SELECT $1, $2, filename, mime_type, size_bytes
                 FROM media_files
                 WHERE id = $3
                 RETURNING id`,
                [targetChatId, userId, source.media_id]
            );

            newMediaId = copiedMedia.rows[0]?.id || null;
        }

        const inserted = await client.query(
            `INSERT INTO messages
                (chat_id, sender_id, text, type, media_id,
                 forwarded_from_message_id)
             VALUES ($1, $2, $3, $4, $5, $6)
             RETURNING *`,
            [
                targetChatId,
                userId,
                source.text,
                source.type,
                newMediaId,
                source.id
            ]
        );

        const forwarded = inserted.rows[0];

        await client.query(
            `INSERT INTO message_receipts (message_id, user_id)
             SELECT $1, user_id
             FROM chat_members
             WHERE chat_id = $2 AND user_id != $3
             ON CONFLICT DO NOTHING`,
            [forwarded.id, targetChatId, userId]
        );

        await client.query("COMMIT");

        emit(targetChatId, "new_message", forwarded);

        return res.json({
            success: true,
            message: forwarded
        });
    } catch (error) {
        if (client) {
            await client.query("ROLLBACK").catch(() => {});
        }

        console.error("Forward message failed:", error.message);
        return res.status(500).json({ success: false });
    } finally {
        if (client) client.release();
    }
});

// История сообщений.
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

        if (!await isMember(chatId, userId)) {
            return res.status(403).json({
                success: false,
                message: "You are not a member of this chat"
            });
        }

        // При открытии истории сообщения считаются доставленными.
        await database.query(
            `UPDATE message_receipts mr
             SET delivered_at = COALESCE(delivered_at, NOW())
             FROM messages m
             WHERE mr.message_id = m.id
               AND m.chat_id = $1
               AND m.sender_id != $2
               AND mr.user_id = $2`,
            [chatId, userId]
        );

        const result = await database.query(
            `SELECT
                msg.*,
                mf.id AS media_file_id,
                mf.mime_type AS media_mime_type,
                mf.size_bytes AS media_size_bytes,
                reply.text AS reply_text,
                reply.sender_id AS reply_sender_id,
                COALESCE(receipts.delivered, FALSE) AS delivered,
                COALESCE(receipts.is_read, FALSE) AS is_read,
                COALESCE(reactions.items, '[]'::json) AS reactions
             FROM messages msg
             LEFT JOIN media_files mf ON mf.id = msg.media_id
             LEFT JOIN messages reply
                ON reply.id = msg.reply_to_message_id
             LEFT JOIN LATERAL (
                SELECT
                    BOOL_AND(delivered_at IS NOT NULL) AS delivered,
                    BOOL_AND(read_at IS NOT NULL) AS is_read
                FROM message_receipts
                WHERE message_id = msg.id
             ) receipts ON TRUE
             LEFT JOIN LATERAL (
                SELECT JSON_AGG(
                    JSON_BUILD_OBJECT(
                        'emoji', emoji,
                        'count', reaction_count,
                        'user_ids', user_ids
                    )
                ) AS items
                FROM (
                    SELECT reaction AS emoji,
                           COUNT(*)::int AS reaction_count,
                           ARRAY_AGG(user_id) AS user_ids
                    FROM message_reactions
                    WHERE message_id = msg.id
                    GROUP BY reaction
                ) grouped
             ) reactions ON TRUE
             WHERE msg.chat_id = $1
               AND ($2::bigint IS NULL OR msg.id < $2)
               AND NOT EXISTS (
                    SELECT 1
                    FROM message_user_deletions mud
                    WHERE mud.message_id = msg.id
                      AND mud.user_id = $3
               )
             ORDER BY msg.id DESC
             LIMIT $4`,
            [chatId, beforeId, userId, limit + 1]
        );

        const hasMore = result.length > limit;
        if (hasMore) result.pop();

        const messages = result.reverse().map(msg => {
            const {
                media_file_id,
                media_mime_type,
                media_size_bytes,
                ...message
            } = msg;

            message.media = media_file_id
                ? {
                    id: media_file_id,
                    mime_type: media_mime_type,
                    size_bytes: media_size_bytes,
                    url: "/api/media/file/" + media_file_id
                }
                : null;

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
