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

// Отправка сообщения.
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

        // Проверяем участие пользователя в чате.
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

        // Сразу получаем именно созданное сообщение.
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

        // Отправляем сообщение участникам через Socket.IO.
        if (req.io) {
            req.io.to("chat_" + chatId).emit("new_message", data);
        }

        // Push-уведомления не должны влиять на сохранение сообщения.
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
                            title: "🦆 RevOx",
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

// История сообщений с пагинацией.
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

        // Доступ только участникам чата.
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

        // Загружаем limit + 1, чтобы узнать, есть ли следующая страница.
        let result;

        if (beforeId) {
            result = await database.query(
                `SELECT *
                 FROM messages
                 WHERE chat_id = $1 AND id < $2
                 ORDER BY id DESC
                 LIMIT $3`,
                [chatId, beforeId, limit + 1]
            );
        } else {
            result = await database.query(
                `SELECT *
                 FROM messages
                 WHERE chat_id = $1
                 ORDER BY id DESC
                 LIMIT $2`,
                [chatId, limit + 1]
            );
        }

        const hasMore = result.length > limit;

        if (hasMore) {
            result.pop();
        }

        // Возвращаем сообщения в привычном порядке: старые → новые.
        const messages = result.reverse();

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
