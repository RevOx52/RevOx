const jwt = require("jsonwebtoken");
const database = require("../database");
const firebase = require("../firebase");
require("dotenv").config();

let io = null;

const MAX_CHAT_ROOMS = 50;
const onlineUsers = new Map();

function validChatId(value) {
    const id = Number(value);
    return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function validCallId(value) {
    return typeof value === "string" &&
        value.length >= 8 &&
        value.length <= 100
        ? value
        : null;
}

function chatRoom(chatId) {
    return "chat_" + chatId;
}

function userRoom(userId) {
    return "user_" + userId;
}

function isUserOnline(userId) {
    const sockets = onlineUsers.get(Number(userId));
    return Boolean(sockets && sockets.size > 0);
}

async function areChatMembers(chatId, firstUser, secondUser) {
    if (!chatId || !firstUser || !secondUser || firstUser === secondUser) {
        return false;
    }

    const rows = await database.query(
        `SELECT user_id
         FROM chat_members
         WHERE chat_id = $1
           AND user_id IN ($2, $3)`,
        [chatId, firstUser, secondUser]
    );

    return rows.length === 2;
}

function initSocket(server) {
    io = require("socket.io")(server, {
        cors: { origin: "*" },
        maxHttpBufferSize: 1e6,
        pingInterval: 25000,
        pingTimeout: 20000
    });

    global.io = io;
    global.onlineUsers = onlineUsers;

    io.use(async (socket, next) => {
        try {
            const authToken = socket.handshake.auth?.token;
            const header = socket.handshake.headers?.authorization;

            const token =
                typeof authToken === "string" && authToken
                    ? authToken
                    : typeof header === "string" && /^Bearer\s+/i.test(header)
                        ? header.replace(/^Bearer\s+/i, "")
                        : null;

            if (!token || !process.env.JWT_SECRET) {
                return next(new Error("Authentication required"));
            }

            const decoded = jwt.verify(
                token,
                process.env.JWT_SECRET,
                { algorithms: ["HS256"] }
            );

            if (
                !decoded ||
                typeof decoded.email !== "string" ||
                !decoded.email.trim()
            ) {
                return next(new Error("Invalid token"));
            }

            await database.init();

            const users = await database.query(
                `SELECT id, email
                 FROM users
                 WHERE email = $1
                 LIMIT 1`,
                [decoded.email.trim().toLowerCase()]
            );

            if (!users.length) {
                return next(new Error("User not found"));
            }

            const userId = Number(users[0].id);

            if (!Number.isSafeInteger(userId) || userId <= 0) {
                return next(new Error("Invalid user"));
            }

            // Проверка сессии, если токен содержит sid.
            // Старые токены без sid временно поддерживаются.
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
                    return next(new Error("Session expired or revoked"));
                }
            }

            socket.user = {
                id: userId,
                email: users[0].email
            };

            return next();
        } catch (error) {
            console.error(
                "Socket authentication failed:",
                error.message
            );

            return next(new Error("Authentication failed"));
        }
    });

    io.on("connection", socket => {
        const userId = socket.user.id;

        let sockets = onlineUsers.get(userId);
        const wasOffline = !sockets || sockets.size === 0;

        if (!sockets) {
            sockets = new Set();
            onlineUsers.set(userId, sockets);
        }

        sockets.add(socket.id);
        socket.join(userRoom(userId));

        if (wasOffline) {
            io.emit("user_online", {
                userId,
                online: true
            });
        }

        socket.emit("user_status", {
            userId,
            online: true
        });

        socket.on("get_user_status", async targetUserId => {
            const id = validChatId(targetUserId);
            if (!id) return;

            try {
                const rows = await database.query(
                    "SELECT last_seen FROM users WHERE id = $1 LIMIT 1",
                    [id]
                );

                socket.emit("user_status", {
                    userId: id,
                    online: isUserOnline(id),
                    last_seen: rows[0]?.last_seen || null
                });
            } catch (error) {
                console.error("Get user status failed:", error.message);
            }
        });

        socket.on("joinChat", async value => {
            try {
                const chatId = validChatId(
                    typeof value === "object" && value !== null
                        ? value.chatId
                        : value
                );

                if (!chatId) {
                    return socket.emit("chatError", {
                        message: "Invalid chat ID"
                    });
                }

                const room = chatRoom(chatId);

                if (socket.rooms.has(room)) {
                    return socket.emit("chatJoined", { chatId });
                }

                const joinedChats = [...socket.rooms]
                    .filter(name => name.startsWith("chat_"));

                if (joinedChats.length >= MAX_CHAT_ROOMS) {
                    return socket.emit("chatError", {
                        message: "Too many joined chats"
                    });
                }

                const memberships = await database.query(
                    `SELECT id
                     FROM chat_members
                     WHERE chat_id = $1
                       AND user_id = $2
                     LIMIT 1`,
                    [chatId, userId]
                );

                if (!memberships.length) {
                    return socket.emit("chatError", {
                        message: "You are not a member of this chat"
                    });
                }

                await socket.join(room);
                socket.emit("chatJoined", { chatId });
            } catch (error) {
                console.error("Socket joinChat failed:", error.message);

                socket.emit("chatError", {
                    message: "Could not join chat"
                });
            }
        });

        socket.on("leaveChat", async value => {
            const chatId = validChatId(
                typeof value === "object" && value !== null
                    ? value.chatId
                    : value
            );

            if (!chatId) return;

            await socket.leave(chatRoom(chatId));
            socket.emit("chatLeft", { chatId });
        });

        socket.on("message:send", async data => {
            const clientMessageId =
                typeof data?.clientMessageId === "string" &&
                data.clientMessageId.length <= 80
                    ? data.clientMessageId
                    : "";

            try {
                const chatId = validChatId(data?.chatId);
                const text = typeof data?.text === "string"
                    ? data.text.trim()
                    : "";

                if (!chatId || !text || text.length > 10000 ||
                    !clientMessageId) {
                    socket.emit("message:sent", {
                        success: false,
                        clientMessageId,
                        message: "Некорректное сообщение"
                    });
                    return;
                }

                const membership = await database.query(
                    `SELECT id FROM chat_members
                     WHERE chat_id = $1 AND user_id = $2 LIMIT 1`,
                    [chatId, userId]
                );

                if (!membership.length) {
                    socket.emit("message:sent", {
                        success: false,
                        clientMessageId,
                        message: "Нет доступа к этому чату"
                    });
                    return;
                }

                const inserted = await database.query(
                    `INSERT INTO messages
                        (chat_id, sender_id, text, "read")
                     VALUES ($1, $2, $3, 0)
                     RETURNING *`,
                    [chatId, userId, text]
                );

                const message = {
                    ...inserted[0],
                    client_message_id: clientMessageId,
                    delivered: false,
                    is_read: false
                };

                await database.query(
                    `INSERT INTO message_receipts (message_id, user_id)
                     SELECT $1, user_id
                     FROM chat_members
                     WHERE chat_id = $2 AND user_id != $3
                     ON CONFLICT DO NOTHING`,
                    [message.id, chatId, userId]
                );

                io.to(chatRoom(chatId)).emit("new_message", message);

                socket.emit("message:sent", {
                    success: true,
                    clientMessageId,
                    message
                });

                // Push не должен отменять успешную отправку сообщения.
                try {
                    const recipients = await database.query(
                        `SELECT u.push_token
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
                        } catch (pushError) {
                            console.error(
                                "Socket push failed:",
                                pushError.message
                            );
                        }
                    }
                } catch (pushError) {
                    console.error(
                        "Push processing failed:",
                        pushError.message
                    );
                }
            } catch (error) {
                console.error("Socket message send failed:", error.message);
                socket.emit("message:sent", {
                    success: false,
                    clientMessageId,
                    message: "Ошибка сохранения сообщения"
                });
            }
        });

        socket.on("message:delivered", async data => {
            try {
                const chatId = validChatId(data?.chatId);
                const messageId = validChatId(data?.messageId);

                if (!chatId || !messageId) return;

                const membership = await database.query(
                    `SELECT id FROM chat_members
                     WHERE chat_id = $1 AND user_id = $2 LIMIT 1`,
                    [chatId, userId]
                );

                if (!membership.length) return;

                const updated = await database.query(
                    `UPDATE message_receipts mr
                     SET delivered_at = COALESCE(mr.delivered_at, NOW())
                     FROM messages m
                     WHERE mr.message_id = m.id
                       AND mr.message_id = $1
                       AND m.chat_id = $2
                       AND m.sender_id != $3
                       AND mr.user_id = $3
                     RETURNING mr.message_id`,
                    [messageId, chatId, userId]
                );

                if (updated.length) {
                    io.to(chatRoom(chatId)).emit(
                        "message:delivery_updated",
                        { chatId, messageId, userId }
                    );
                }
            } catch (error) {
                console.error(
                    "Message delivery receipt failed:",
                    error.message
                );
            }
        });

        socket.on("call:invite", async data => {
            try {
                const chatId = validChatId(data?.chatId);
                const targetUserId = validChatId(data?.targetUserId);
                const callId = validCallId(data?.callId);

                if (!chatId || !targetUserId || !callId) {
                    return socket.emit("call:error", {
                        message: "Invalid call data"
                    });
                }

                if (!await areChatMembers(chatId, userId, targetUserId)) {
                    return socket.emit("call:error", {
                        message: "Call is not allowed"
                    });
                }

                const callerRows = await database.query(
                    "SELECT first_name, last_name, username FROM users WHERE id = $1 LIMIT 1",
                    [userId]
                );
                const caller = callerRows[0] || {};
                const fromUserName = [
                    caller.first_name,
                    caller.last_name
                ].filter(Boolean).join(" ").trim()
                    || caller.username
                    || "Неизвестный пользователь";

                const isVideoCall = data.video === true;

                io.to(userRoom(targetUserId)).emit("call:incoming", {
                    chatId,
                    callId,
                    fromUserId: userId,
                    fromUserName,
                    video: isVideoCall
                });

                // Если получатель не подключён, отправляем push-уведомление.
                if (!isUserOnline(targetUserId)) {
                    try {
                        const recipientRows = await database.query(
                            "SELECT push_token FROM users WHERE id = $1 LIMIT 1",
                            [targetUserId]
                        );
                        const pushToken = recipientRows[0]?.push_token;

                        if (pushToken) {
                            await firebase.sendNotification(
                                pushToken,
                                isVideoCall ? "Входящий видеозвонок" : "Входящий аудиозвонок",
                                `Вызов от пользователя: ${fromUserName}`,
                                {
                                    type: "incoming_call",
                                    chatId: String(chatId),
                                    callId,
                                    fromUserId: String(userId),
                                    fromUserName: String(fromUserName),
                                    video: String(isVideoCall)
                                }
                            );
                        }
                    } catch (pushError) {
                        console.error("Incoming call push failed:", pushError.message);
                    }
                }
            } catch (error) {
                console.error("Call invite failed:", error.message);
            }
        });

        socket.on("call:accept", async data => {
            try {
                const chatId = validChatId(data?.chatId);
                const targetUserId = validChatId(data?.targetUserId);
                const callId = validCallId(data?.callId);

                if (!chatId || !targetUserId || !callId) return;
                if (!await areChatMembers(chatId, userId, targetUserId)) return;

                io.to(userRoom(targetUserId)).emit("call:accepted", {
                    chatId,
                    callId,
                    fromUserId: userId
                });
            } catch (error) {
                console.error("Call accept failed:", error.message);
            }
        });

        socket.on("call:signal", async data => {
            try {
                const chatId = validChatId(data?.chatId);
                const targetUserId = validChatId(data?.targetUserId);
                const callId = validCallId(data?.callId);
                const kind = data?.kind;
                const signal = data?.data;

                if (
                    !chatId ||
                    !targetUserId ||
                    !callId ||
                    !["offer", "answer", "ice"].includes(kind) ||
                    !signal ||
                    typeof signal !== "object"
                ) {
                    return;
                }

                if (!await areChatMembers(chatId, userId, targetUserId)) return;

                if (kind === "ice") {
                    if (
                        typeof signal.candidate !== "string" ||
                        signal.candidate.length > 8192
                    ) {
                        return;
                    }
                } else if (
                    typeof signal.sdp !== "string" ||
                    signal.sdp.length > 200000
                ) {
                    return;
                }

                io.to(userRoom(targetUserId)).emit("call:signal", {
                    chatId,
                    callId,
                    fromUserId: userId,
                    kind,
                    data: signal
                });
            } catch (error) {
                console.error("Call signal failed:", error.message);
            }
        });

        socket.on("call:reject", async data => {
            try {
                const chatId = validChatId(data?.chatId);
                const targetUserId = validChatId(data?.targetUserId);
                const callId = validCallId(data?.callId);

                if (!chatId || !targetUserId || !callId) return;
                if (!await areChatMembers(chatId, userId, targetUserId)) return;

                io.to(userRoom(targetUserId)).emit("call:rejected", {
                    chatId,
                    callId,
                    fromUserId: userId
                });
            } catch (error) {
                console.error("Call reject failed:", error.message);
            }
        });

        socket.on("call:end", async data => {
            try {
                const chatId = validChatId(data?.chatId);
                const targetUserId = validChatId(data?.targetUserId);
                const callId = validCallId(data?.callId);

                if (!chatId || !targetUserId || !callId) return;
                if (!await areChatMembers(chatId, userId, targetUserId)) return;

                io.to(userRoom(targetUserId)).emit("call:ended", {
                    chatId,
                    callId,
                    fromUserId: userId
                });
            } catch (error) {
                console.error("Call end failed:", error.message);
            }
        });

        socket.on("disconnect", async reason => {
            const currentSockets = onlineUsers.get(userId);

            if (currentSockets) {
                currentSockets.delete(socket.id);

                if (currentSockets.size === 0) {
                    onlineUsers.delete(userId);

                    try {
                        await database.run(
                            `UPDATE users
                             SET last_seen = NOW()
                             WHERE id = $1`,
                            [userId]
                        );
                    } catch (error) {
                        console.error(
                            "Could not update last_seen:",
                            error.message
                        );
                    }

                    io.emit("user_offline", {
                        userId,
                        online: false
                    });
                }
            }

            console.log("Socket disconnected:", socket.id, reason);
        });
    });

    return io;
}

function sendMessage(chatId, message) {
    const id = validChatId(chatId);

    if (io && id && message) {
        io.to(chatRoom(id)).emit("new_message", message);
    }
}

module.exports = {
    initSocket,
    sendMessage,
    isUserOnline
};
