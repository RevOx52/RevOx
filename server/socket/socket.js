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

function chatRoom(chatId) {
    return "chat_" + chatId;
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

    // Авторизация до установления соединения.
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

        // Присоединение к чату.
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

                // Повторное присоединение не требуется.
                if (socket.rooms.has(room)) {
                    socket.emit("chatJoined", { chatId });
                    return;
                }

                // Ограничиваем число комнат на соединение.
                const joinedChats = [...socket.rooms]
                    .filter(name => name.startsWith("chat_"));

                if (joinedChats.length >= MAX_CHAT_ROOMS) {
                    socket.emit("chatError", {
                        message: "Too many joined chats"
                    });
                    return;
                }

                // Проверяем членство пользователя.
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

                socket.emit("chatJoined", {
                    chatId
                });

            } catch (error) {
                console.error(
                    "Socket joinChat failed:",
                    error.message
                );

                socket.emit("chatError", {
                    message: "Could not join chat"
                });
            }
        });

        // Выход из комнаты чата.
        socket.on("leaveChat", async value => {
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

            await socket.leave(chatRoom(chatId));

            socket.emit("chatLeft", {
                chatId
            });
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

// Отправка события в комнату чата.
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
