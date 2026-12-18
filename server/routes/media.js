const express = require("express");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const multer = require("multer");

const auth = require("../middleware/auth");
const database = require("../database");
const firebase = require("../firebase");

const router = express.Router();
const uploadDir = path.join(__dirname, "../uploads");

fs.mkdirSync(uploadDir, { recursive: true });

const allowedMimeTypes = [
    "image/jpeg",
    "image/png",
    "image/webp",
    "video/mp4",
    "video/webm",
    "audio/webm",
    "audio/mp4",
    "audio/ogg",
    "audio/mpeg",
    "audio/wav",
    "audio/x-wav"
];

const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: 25 * 1024 * 1024,
        files: 1
    },
    fileFilter: (req, file, callback) => {
        callback(null, allowedMimeTypes.includes(file.mimetype));
    }
});

function validId(value) {
    const id = Number(value);
    return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function detectFile(buffer, mimeType) {
    if (
        buffer.length >= 8 &&
        buffer.subarray(0, 8).equals(
            Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
        )
    ) return { type: "image", extension: "png", mime: "image/png" };

    if (
        buffer.length >= 3 &&
        buffer[0] === 0xFF &&
        buffer[1] === 0xD8 &&
        buffer[2] === 0xFF
    ) return { type: "image", extension: "jpg", mime: "image/jpeg" };

    if (
        buffer.length >= 12 &&
        buffer.toString("ascii", 0, 4) === "RIFF" &&
        buffer.toString("ascii", 8, 12) === "WEBP"
    ) return { type: "image", extension: "webp", mime: "image/webp" };

    if (
        buffer.length >= 12 &&
        buffer.toString("ascii", 4, 8) === "ftyp"
    ) {
        return mimeType === "audio/mp4"
            ? { type: "audio", extension: "m4a", mime: "audio/mp4" }
            : { type: "video", extension: "mp4", mime: "video/mp4" };
    }

    if (
        buffer.length >= 4 &&
        buffer.subarray(0, 4).equals(
            Buffer.from([0x1A, 0x45, 0xDF, 0xA3])
        )
    ) {
        return mimeType === "audio/webm"
            ? { type: "audio", extension: "webm", mime: "audio/webm" }
            : { type: "video", extension: "webm", mime: "video/webm" };
    }

    if (
        buffer.length >= 4 &&
        buffer.toString("ascii", 0, 4) === "OggS" &&
        mimeType === "audio/ogg"
    ) {
        return { type: "audio", extension: "ogg", mime: "audio/ogg" };
    }

    if (
        buffer.length >= 12 &&
        buffer.toString("ascii", 0, 4) === "RIFF" &&
        buffer.toString("ascii", 8, 12) === "WAVE" &&
        ["audio/wav", "audio/x-wav"].includes(mimeType)
    ) {
        return { type: "audio", extension: "wav", mime: mimeType };
    }

    if (
        buffer.length >= 3 &&
        buffer.toString("ascii", 0, 3) === "ID3" &&
        mimeType === "audio/mpeg"
    ) {
        return { type: "audio", extension: "mp3", mime: "audio/mpeg" };
    }

    return null;
}

function parseUpload(req, res, next) {
    upload.single("file")(req, res, error => {
        if (error) {
            const status = error.code === "LIMIT_FILE_SIZE" ? 413 : 400;

            return res.status(status).json({
                success: false,
                message: status === 413
                    ? "File is too large (maximum 25 MB)"
                    : "Could not process uploaded file"
            });
        }

        next();
    });
}

// Загрузка фото, видео или голосового сообщения.
router.post("/send", auth, parseUpload, async (req, res) => {
    const chatId = validId(req.body?.chatId);
    const replyToMessageId = req.body?.replyToMessageId
        ? validId(req.body.replyToMessageId)
        : null;
    const file = req.file;

    if (!chatId || !file) {
        return res.status(400).json({
            success: false,
            message: "Valid chatId and file are required"
        });
    }

    if (req.body?.replyToMessageId && !replyToMessageId) {
        return res.status(400).json({
            success: false,
            message: "Invalid reply message ID"
        });
    }

    const detected = detectFile(file.buffer, file.mimetype);

    if (!detected || detected.mime !== file.mimetype) {
        return res.status(400).json({
            success: false,
            message: "File content does not match its format"
        });
    }

    if (detected.type === "image" && file.size > 10 * 1024 * 1024) {
        return res.status(413).json({
            success: false,
            message: "Image is too large (maximum 10 MB)"
        });
    }

    const userId = Number(req.user.id);

    let filename;
    let filepath;
    let client;

    try {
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

        filename = crypto.randomBytes(24).toString("hex") +
            "." + detected.extension;

        filepath = path.join(uploadDir, filename);

        await fs.promises.writeFile(filepath, file.buffer, {
            flag: "wx"
        });

        client = await database.getPool().connect();
        await client.query("BEGIN");

        if (replyToMessageId) {
            const reply = await client.query(
                `SELECT id
                 FROM messages
                 WHERE id = $1
                   AND chat_id = $2
                   AND deleted_at IS NULL
                 LIMIT 1`,
                [replyToMessageId, chatId]
            );

            if (!reply.rows.length) {
                await client.query("ROLLBACK");
                await fs.promises.unlink(filepath).catch(() => {});

                return res.status(404).json({
                    success: false,
                    message: "Reply message not found"
                });
            }
        }

        const mediaResult = await client.query(
            `INSERT INTO media_files
                (chat_id, sender_id, filename, mime_type, size_bytes)
             VALUES ($1, $2, $3, $4, $5)
             RETURNING id`,
            [chatId, userId, filename, detected.mime, file.size]
        );

        const mediaId = mediaResult.rows[0].id;

        const messageResult = await client.query(
            `INSERT INTO messages
                (chat_id, sender_id, text, "read", type, media_id,
                 reply_to_message_id)
             VALUES ($1, $2, '', 0, $3, $4, $5)
             RETURNING *`,
            [
                chatId,
                userId,
                detected.type,
                mediaId,
                replyToMessageId
            ]
        );

        const message = messageResult.rows[0];

        await client.query(
            `INSERT INTO message_receipts (message_id, user_id)
             SELECT $1, user_id
             FROM chat_members
             WHERE chat_id = $2
               AND user_id != $3
             ON CONFLICT (message_id, user_id) DO NOTHING`,
            [message.id, chatId, userId]
        );

        await client.query("COMMIT");

        message.media = {
            id: mediaId,
            mime_type: detected.mime,
            size_bytes: file.size,
            url: "/api/media/file/" + mediaId
        };

        if (req.io) {
            req.io.to("chat_" + chatId).emit("new_message", message);
        }

        // Push для фото, видео и голосовых сообщений.
        // Не отправляем уведомление пользователям, которые уже онлайн.
        try {
            const senderRows = await database.query(
                `SELECT first_name, last_name, username
                 FROM users WHERE id = $1 LIMIT 1`,
                [userId]
            );

            const sender = senderRows[0] || {};
            const senderName = [
                sender.first_name,
                sender.last_name
            ].filter(Boolean).join(" ").trim()
                || sender.username
                || "Пользователь";

            const labels = {
                image: "Фото",
                video: "Видео",
                audio: "Голосовое сообщение"
            };

            const body = `${labels[detected.type] || "Вложение"} от ${senderName}`;

            const recipients = await database.query(
                `SELECT u.id, u.push_token
                 FROM chat_members cm
                 JOIN users u ON u.id = cm.user_id
                 WHERE cm.chat_id = $1 AND cm.user_id != $2`,
                [chatId, userId]
            );

            for (const receiver of recipients) {
                if (!receiver.push_token) continue;

                const online = global.onlineUsers?.get(Number(receiver.id));
                if (online && online.size > 0) continue;

                await firebase.sendNotification(
                    receiver.push_token,
                    "RevOx",
                    body,
                    {
                        type: "new_message",
                        chatId: String(chatId),
                        messageId: String(message.id),
                        messageType: String(detected.type),
                        senderId: String(userId),
                        senderName: String(senderName)
                    }
                );
            }
        } catch (pushError) {
            console.error(
                "Media push notification failed:",
                pushError.message
            );
        }

        return res.json({
            success: true,
            message
        });

    } catch (error) {
        if (client) {
            await client.query("ROLLBACK").catch(() => {});
        }

        if (filepath) {
            await fs.promises.unlink(filepath).catch(() => {});
        }

        console.error("Media upload failed:", error.message);

        return res.status(500).json({
            success: false,
            message: "Could not upload media"
        });

    } finally {
        if (client) client.release();
    }
});

// Получение файла: только участникам соответствующего чата.
router.get("/file/:id", auth, async (req, res) => {
    const mediaId = validId(req.params.id);

    if (!mediaId) {
        return res.status(400).json({
            success: false,
            message: "Invalid media ID"
        });
    }

    try {
        const rows = await database.query(
            `SELECT m.filename, m.mime_type, m.chat_id
             FROM media_files m
             JOIN chat_members cm ON cm.chat_id = m.chat_id
             WHERE m.id = $1 AND cm.user_id = $2
             LIMIT 1`,
            [mediaId, Number(req.user.id)]
        );

        if (!rows.length) {
            return res.status(404).json({
                success: false,
                message: "File not found"
            });
        }

        const filepath = path.resolve(uploadDir, rows[0].filename);

        if (!filepath.startsWith(uploadDir + path.sep)) {
            return res.status(400).json({
                success: false,
                message: "Invalid file path"
            });
        }

        return res.sendFile(filepath, {
            headers: {
                "Content-Type": rows[0].mime_type,
                "X-Content-Type-Options": "nosniff",
                "Content-Disposition": "inline"
            }
        }, error => {
            if (error && !res.headersSent) {
                res.status(error.statusCode || 404).end();
            }
        });

    } catch (error) {
        console.error("Media retrieval failed:", error.message);

        return res.status(500).json({
            success: false,
            message: "Could not retrieve file"
        });
    }
});

module.exports = router;
