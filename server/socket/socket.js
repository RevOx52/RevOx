const jwt = require("jsonwebtoken");
const database = require("../database");

require("dotenv").config();

let io = null;

const MAX_CHAT_ROOMS = 50;

function validChatId(value) {
    const id = Number(value);

    return Number.isSafeInteger(id) && id > 0
        ? id
        : null;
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

async function areChatMembers(chatId, firstUser, secondUser) {
    if (!chatId || !firstUser || !secondUser ||
        firstUser === secondUser) {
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
        cors: {
            origin: "*"
        },
        maxHttpBufferSize: 1e6,
        pingInterval: 25000,
        pingTimeout: 20000
    });

    io.use(async (socket, next) => {
        try {
            const authToken = socket.handshake.auth?.token;
            const header = socket.handshake.headers?.authorization;

            const token =
                typeof authToken === "string" && authToken
                    ? authToken
                    : typeof header === "string" &&
                      /^Bearer\s+/i.test(header)
                        ? header.replace(/^Bearer\s+/i, "")
                        : null;

            if (!token || !process.env.JWT_SECRET) {
                return next(new Error("Authentication required"));
            }

            const decoded = jwt.verify(
                token,
                process.env.JWT_SECRET,
                {
                    algorithms: ["HS256"]
                }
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
        console.log("Authenticated socket:", socket.id);

        // Персональная комната пользователя.
        socket.join(userRoom(socket.user.id));

        // Присоединение к комнате чата.
        socket.on("joinChat", async value => {
            try {
                const chatId = validChatId(
                    typeof value === "object" && value !== null
                        ? value.chatId
                        : value
                );

                if (!chatId) {
                    socket.emit("chatError", {
                        message: "Invalid chat ID"
                    });
                    return;
                }

                const room = chatRoom(chatId);

                if (socket.rooms.has(room)) {
                    socket.emit("chatJoined", { chatId });
                    return;
                }

                const joinedChats = [...socket.rooms]
                    .filter(name => name.startsWith("chat_"));

                if (joinedChats.length >= MAX_CHAT_ROOMS) {
                    socket.emit("chatError", {
                        message: "Too many joined chats"
                    });
                    return;
                }

                const memberships = await database.query(
                    `SELECT id
                     FROM chat_members
                     WHERE chat_id = $1
                       AND user_id = $2
                     LIMIT 1`,
                    [chatId, socket.user.id]
                );

                if (!memberships.length) {
                    socket.emit("chatError", {
                        message: "You are not a member of this chat"
                    });
                    return;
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

        // Выход из комнаты.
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

        // Начало звонка.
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

                const allowed = await areChatMembers(
                    chatId,
                    socket.user.id,
                    targetUserId
                );

                if (!allowed) {
                    return socket.emit("call:error", {
                        message: "Call is not allowed"
                    });
                }

                io.to(userRoom(targetUserId)).emit("call:incoming", {
                    chatId,
                    callId,
                    fromUserId: socket.user.id,
                    video: data.video === true
                });

            } catch (error) {
                console.error("Call invite failed:", error.message);
            }
        });

        // Принятие вызова.
        socket.on("call:accept", async data => {
            try {
                const chatId = validChatId(data?.chatId);
                const targetUserId = validChatId(data?.targetUserId);
                const callId = validCallId(data?.callId);

                if (!chatId || !targetUserId || !callId) return;

                if (!await areChatMembers(
                    chatId,
                    socket.user.id,
                    targetUserId
                )) return;

                io.to(userRoom(targetUserId)).emit("call:accepted", {
                    chatId,
                    callId,
                    fromUserId: socket.user.id
                });

            } catch (error) {
                console.error("Call accept failed:", error.message);
            }
        });

        // Передача WebRTC offer, answer и ICE.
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
                ) return;

                if (!await areChatMembers(
                    chatId,
                    socket.user.id,
                    targetUserId
                )) return;

                if (kind === "ice") {
                    if (
                        typeof signal.candidate !== "string" ||
                        signal.candidate.length > 8192
                    ) return;
                } else {
                    if (
                        typeof signal.sdp !== "string" ||
                        signal.sdp.length > 200000
                    ) return;
                }

                io.to(userRoom(targetUserId)).emit("call:signal", {
                    chatId,
                    callId,
                    fromUserId: socket.user.id,
                    kind,
                    data: signal
                });

            } catch (error) {
                console.error("Call signal failed:", error.message);
            }
        });

        // Отклонение вызова.
        socket.on("call:reject", async data => {
            try {
                const chatId = validChatId(data?.chatId);
                const targetUserId = validChatId(data?.targetUserId);
                const callId = validCallId(data?.callId);

                if (!chatId || !targetUserId || !callId) return;

                if (!await areChatMembers(
                    chatId,
                    socket.user.id,
                    targetUserId
                )) return;

                io.to(userRoom(targetUserId)).emit("call:rejected", {
                    chatId,
                    callId,
                    fromUserId: socket.user.id
                });

            } catch (error) {
                console.error("Call reject failed:", error.message);
            }
        });

        // Завершение вызова.
        socket.on("call:end", async data => {
            try {
                const chatId = validChatId(data?.chatId);
                const targetUserId = validChatId(data?.targetUserId);
                const callId = validCallId(data?.callId);

                if (!chatId || !targetUserId || !callId) return;

                if (!await areChatMembers(
                    chatId,
                    socket.user.id,
                    targetUserId
                )) return;

                io.to(userRoom(targetUserId)).emit("call:ended", {
                    chatId,
                    callId,
                    fromUserId: socket.user.id
                });

            } catch (error) {
                console.error("Call end failed:", error.message);
            }
        });

        socket.on("disconnect", reason => {
            console.log(
                "Socket disconnected:",
                socket.id,
                reason
            );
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
    sendMessage
};
