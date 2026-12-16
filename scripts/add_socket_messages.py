from pathlib import Path

p = Path("server/socket/socket.js")
s = p.read_text()

marker = '        socket.on("call:invite", async data => {'

if s.count(marker) != 1:
    raise SystemExit("ОШИБКА: блок call:invite не найден однозначно")

if 'socket.on("message:send"' in s:
    raise SystemExit("Обработчик message:send уже существует")

handler = r'''        socket.on("message:send", async data => {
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

'''

p.write_text(s.replace(marker, handler + marker, 1))
print("OK: Socket.IO отправка и доставка добавлены")
