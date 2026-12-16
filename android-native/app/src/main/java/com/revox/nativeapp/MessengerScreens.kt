package com.revox.nativeapp

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.revox.nativeapp.ui.theme.RevOxColors
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject
import io.socket.emitter.Emitter

private fun JSONArray.toObjects(): List<JSONObject> =
    (0 until length()).mapNotNull { optJSONObject(it) }

@Composable
fun ChatListScreen(
    token: String,
    onOpenChat: (Int, String, Int) -> Unit,
    onNewChat: () -> Unit
) {
    var chats by remember { mutableStateOf(emptyList<JSONObject>()) }
    var query by remember { mutableStateOf("") }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf("") }
    val scope = rememberCoroutineScope()

    fun refresh() {
        scope.launch {
            loading = true
            try {
                chats = NativeApi.loadChats(token).toObjects()
                error = ""
            } catch (e: Exception) {
                error = e.message ?: "Не удалось загрузить чаты"
            } finally {
                loading = false
            }
        }
    }

    LaunchedEffect(token) { refresh() }

    Column(
        Modifier.fillMaxSize().background(RevOxColors.Background)
            .statusBarsPadding().padding(horizontal = 20.dp)
            .padding(top = 18.dp, bottom = 112.dp)
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text("Сообщения", color = RevOxColors.Primary,
                    fontSize = 27.sp, fontWeight = FontWeight.SemiBold)
                Text("Ваши диалоги", color = RevOxColors.Secondary, fontSize = 12.sp)
            }
            TextButton(onClick = onNewChat) {
                Text("+ Новый чат", color = RevOxColors.Accent)
            }
        }

        Spacer(Modifier.height(20.dp))
        OutlinedTextField(
            value = query, onValueChange = { query = it },
            modifier = Modifier.fillMaxWidth(),
            placeholder = { Text("Поиск по чатам") },
            singleLine = true, shape = RoundedCornerShape(16.dp)
        )
        Spacer(Modifier.height(12.dp))

        when {
            loading -> Box(Modifier.fillMaxSize(), Alignment.Center) {
                CircularProgressIndicator(color = RevOxColors.Accent)
            }
            error.isNotBlank() -> Text(error, color = RevOxColors.Error)
            chats.isEmpty() -> Box(Modifier.fillMaxSize(), Alignment.Center) {
                Text("Пока здесь тихо\nНачни новый диалог",
                    color = RevOxColors.Secondary)
            }
            else -> {
                val filtered = chats.filter {
                    val name = "${it.optString("first_name")} ${it.optString("last_name")} ${it.optString("username")} ${it.optString("last_message")}"
                    name.contains(query, ignoreCase = true)
                }
                LazyColumn(verticalArrangement = Arrangement.spacedBy(7.dp)) {
                    items(filtered, key = { it.optInt("id") }) { chat ->
                        val title = listOf(
                            chat.optString("first_name"),
                            chat.optString("last_name")
                        ).filter { it.isNotBlank() }.joinToString(" ")
                            .ifBlank { chat.optString("username", "Пользователь") }

                        Row(
                            Modifier.fillMaxWidth()
                                .background(RevOxColors.Surface, RoundedCornerShape(17.dp))
                                .clickable {
                                    onOpenChat(
                                        chat.optInt("id"),
                                        title,
                                        chat.optInt("other_user_id")
                                    )
                                }.padding(14.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Avatar(title)
                            Spacer(Modifier.width(13.dp))
                            Column(Modifier.weight(1f)) {
                                Text(title, color = RevOxColors.Primary,
                                    fontSize = 14.sp, fontWeight = FontWeight.Medium)
                                Text(chat.optString("last_message", "Нет сообщений"),
                                    color = RevOxColors.Secondary, fontSize = 12.sp,
                                    maxLines = 1)
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun ContactsSearchScreen(
    token: String,
    onBack: () -> Unit,
    onOpenChat: (Int, String, Int) -> Unit
) {
    var query by remember { mutableStateOf("") }
    var users by remember { mutableStateOf(emptyList<JSONObject>()) }
    var loading by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    val scope = rememberCoroutineScope()

    LaunchedEffect(query, token) {
        if (query.trim().length < 2) {
            users = emptyList()
            return@LaunchedEffect
        }
        delay(350)
        loading = true
        try {
            users = NativeApi.searchUsers(token, query.trim()).toObjects()
            error = ""
        } catch (e: Exception) {
            error = e.message ?: "Ошибка поиска"
        } finally {
            loading = false
        }
    }

    Column(
        Modifier.fillMaxSize().background(RevOxColors.Background)
            .statusBarsPadding().padding(horizontal = 20.dp)
            .padding(top = 15.dp, bottom = 30.dp)
    ) {
        TextButton(onClick = onBack) {
            Text("‹  Назад", color = RevOxColors.Accent)
        }
        Text("Найти людей", color = RevOxColors.Primary,
            fontSize = 27.sp, fontWeight = FontWeight.SemiBold)
        Spacer(Modifier.height(6.dp))
        Text("По имени или username", color = RevOxColors.Secondary, fontSize = 12.sp)
        Spacer(Modifier.height(18.dp))
        OutlinedTextField(
            value = query, onValueChange = { query = it },
            modifier = Modifier.fillMaxWidth(),
            placeholder = { Text("Имя или @username") },
            singleLine = true, shape = RoundedCornerShape(16.dp)
        )
        Spacer(Modifier.height(14.dp))

        when {
            loading -> CircularProgressIndicator(color = RevOxColors.Accent)
            error.isNotBlank() -> Text(error, color = RevOxColors.Error)
            query.length < 2 -> Text("Введи минимум 2 символа",
                color = RevOxColors.Secondary, fontSize = 12.sp)
            users.isEmpty() -> Text("Пользователи не найдены",
                color = RevOxColors.Secondary, fontSize = 13.sp)
            else -> LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                items(users, key = { it.optInt("id") }) { user ->
                    val name = listOf(
                        user.optString("first_name"),
                        user.optString("last_name")
                    ).filter { it.isNotBlank() }.joinToString(" ")
                        .ifBlank { user.optString("username") }

                    Row(
                        Modifier.fillMaxWidth()
                            .background(RevOxColors.Surface, RoundedCornerShape(17.dp))
                            .clickable {
                                scope.launch {
                                    try {
                                        val result = NativeApi.createChat(
                                            token, user.optInt("id")
                                        )
                                        onOpenChat(
                                            result.optInt("chat_id"),
                                            name,
                                            user.optInt("id")
                                        )
                                    } catch (e: Exception) {
                                        error = e.message ?: "Не удалось открыть чат"
                                    }
                                }
                            }.padding(14.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Avatar(name)
                        Spacer(Modifier.width(12.dp))
                        Column {
                            Text(name, color = RevOxColors.Primary,
                                fontSize = 14.sp, fontWeight = FontWeight.Medium)
                            Text("@${user.optString("username")}",
                                color = RevOxColors.Secondary, fontSize = 12.sp)
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun ConversationScreen(
    token: String,
    chatId: Int,
    title: String,
    currentUserId: Int,
    onBack: () -> Unit
) {
    var messages by remember { mutableStateOf(emptyList<JSONObject>()) }
    var draft by remember { mutableStateOf("") }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf("") }
    val scope = rememberCoroutineScope()

    fun addMessage(message: JSONObject) {
        val id = message.optInt("id")
        if (id > 0 && messages.none { it.optInt("id") == id }) {
            messages = messages + message
        }
    }

    LaunchedEffect(token, chatId) {
        try {
            NativeSocket.emit("joinChat", JSONObject().put("chatId", chatId))
            messages = NativeApi.loadMessages(token, chatId).toObjects()
            val lastId = messages.lastOrNull()?.optInt("id") ?: 0
            if (lastId > 0) NativeApi.markRead(token, chatId, lastId)
        } catch (e: Exception) {
            error = e.message ?: "Не удалось загрузить сообщения"
        } finally {
            loading = false
        }
    }

    DisposableEffect(chatId) {
        val messageListener = Emitter.Listener { args ->
            val message = args.firstOrNull() as? JSONObject
            if (message != null && message.optInt("chat_id") == chatId) {
                val messageId = message.optInt("id")
                addMessage(message)
                if (message.optInt("sender_id") != currentUserId && messageId > 0) {
                    scope.launch {
                        try {
                            NativeApi.markRead(token, chatId, messageId)
                        } catch (_: Exception) {
                            // Повторная отметка произойдёт при следующем открытии чата.
                        }
                    }
                }
            }
        }
        val readListener = Emitter.Listener { args ->
            val data = args.firstOrNull() as? JSONObject ?: return@Listener
            val readerId = data.optInt("userId")
            val upToMessageId = data.optInt("upToMessageId")
            if (readerId > 0 && readerId != currentUserId && upToMessageId > 0) {
                messages = messages.map { message ->
                    if (message.optInt("sender_id") == currentUserId &&
                        message.optInt("id") <= upToMessageId
                    ) {
                        message.put("is_read", true)
                    }
                    message
                }
            }
        }
        NativeSocket.on("new_message", messageListener)
        NativeSocket.on("messages_read", readListener)
        onDispose {
            NativeSocket.off("new_message")
            NativeSocket.off("messages_read")
            NativeSocket.emit("leaveChat", JSONObject().put("chatId", chatId))
        }
    }

    Column(
        Modifier.fillMaxSize().background(RevOxColors.Background)
            .statusBarsPadding()
    ) {
        Row(
            Modifier.fillMaxWidth().background(RevOxColors.Surface).padding(12.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            TextButton(onClick = onBack) { Text("‹", color = RevOxColors.Accent, fontSize = 24.sp) }
            Avatar(title)
            Spacer(Modifier.width(10.dp))
            Text(title, color = RevOxColors.Primary,
                fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
        }

        if (error.isNotBlank()) {
            Text(error, color = RevOxColors.Error, modifier = Modifier.padding(12.dp))
        }

        if (loading) {
            Box(Modifier.weight(1f).fillMaxWidth(), Alignment.Center) {
                CircularProgressIndicator(color = RevOxColors.Accent)
            }
        } else {
            LazyColumn(
                Modifier.weight(1f).fillMaxWidth().padding(horizontal = 12.dp),
                reverseLayout = false,
                contentPadding = PaddingValues(vertical = 12.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                items(messages, key = { it.optInt("id") }) { message ->
                    val mine = message.optInt("sender_id") == currentUserId
                    Row(
                        Modifier.fillMaxWidth(),
                        horizontalArrangement = if (mine) Arrangement.End else Arrangement.Start
                    ) {
                        Column(
                            Modifier.widthIn(max = 300.dp)
                                .background(
                                    if (mine) Color(0xFF393344) else RevOxColors.Surface,
                                    RoundedCornerShape(16.dp)
                                ).padding(horizontal = 13.dp, vertical = 9.dp)
                        ) {
                            Text(
                                message.optString("text", ""),
                                color = RevOxColors.Primary, fontSize = 14.sp
                            )
                            if (mine) {
                                Text(
                                    if (message.optBoolean("is_read")) "✓✓" else "✓",
                                    color = RevOxColors.Accent,
                                    fontSize = 10.sp,
                                    modifier = Modifier.align(Alignment.End)
                                )
                            }
                        }
                    }
                }
            }
        }

        Row(
            Modifier.fillMaxWidth().imePadding().padding(10.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            OutlinedTextField(
                value = draft, onValueChange = { draft = it },
                modifier = Modifier.weight(1f),
                placeholder = { Text("Сообщение...") },
                shape = RoundedCornerShape(18.dp),
                maxLines = 4,
                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Send),
                keyboardActions = KeyboardActions(onSend = {
                    sendCurrentMessage(
                        scope, token, chatId, draft,
                        { addMessage(it); draft = "" },
                        { error = it }
                    )
                })
            )
            Spacer(Modifier.width(8.dp))
            Button(
                onClick = {
                    sendCurrentMessage(
                        scope, token, chatId, draft,
                        { addMessage(it); draft = "" },
                        { error = it }
                    )
                },
                enabled = draft.isNotBlank(),
                shape = CircleShape,
                contentPadding = PaddingValues(0.dp),
                modifier = Modifier.size(48.dp)
            ) {
                Text("↑", fontSize = 22.sp)
            }
        }
    }
}

private fun sendCurrentMessage(
    scope: kotlinx.coroutines.CoroutineScope,
    token: String,
    chatId: Int,
    draft: String,
    onSuccess: (JSONObject) -> Unit,
    onError: (String) -> Unit
) {
    val text = draft.trim()
    if (text.isBlank()) return
    scope.launch {
        try {
            val result = NativeApi.sendMessage(token, chatId, text)
            val message = result.optJSONObject("message")
                ?: throw Exception("Сервер не вернул сообщение")
            message.put("is_read", false)
            message.put("delivered", false)
            onSuccess(message)
        } catch (e: Exception) {
            onError(e.message ?: "Не удалось отправить сообщение")
        }
    }
}

@Composable
private fun Avatar(name: String) {
    Box(
        Modifier.size(46.dp).background(RevOxColors.SurfaceElevated, CircleShape),
        contentAlignment = Alignment.Center
    ) {
        Text(name.trim().take(1).uppercase().ifBlank { "R" },
            color = RevOxColors.Primary, fontSize = 18.sp,
            fontWeight = FontWeight.Medium)
    }
}
