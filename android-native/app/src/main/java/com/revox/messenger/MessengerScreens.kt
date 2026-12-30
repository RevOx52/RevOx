package com.revox.messenger

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.border
import androidx.compose.ui.draw.clip
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Call
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Videocam
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.revox.messenger.ui.theme.RevOxColors
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import io.socket.emitter.Emitter

private fun JSONArray.toObjects(): List<JSONObject> =
    (0 until length()).mapNotNull { optJSONObject(it) }


private fun formatChatTime(raw: String): String {
    if (raw.isBlank()) return ""

    val patterns = listOf(
        "yyyy-MM-dd'T'HH:mm:ss.SSSSSSXXX",
        "yyyy-MM-dd'T'HH:mm:ss.SSSXXX",
        "yyyy-MM-dd'T'HH:mm:ssXXX"
    )

    val date = patterns.firstNotNullOfOrNull { pattern ->
        try {
            SimpleDateFormat(pattern, Locale.US).apply {
                isLenient = false
            }.parse(raw)
        } catch (_: Exception) {
            null
        }
    } ?: return raw

    val now = Calendar.getInstance()
    val message = Calendar.getInstance().apply {
        time = date
    }

    val sameDay = now.get(Calendar.YEAR) == message.get(Calendar.YEAR) &&
        now.get(Calendar.DAY_OF_YEAR) == message.get(Calendar.DAY_OF_YEAR)

    if (sameDay) {
        return SimpleDateFormat("HH:mm", Locale.getDefault()).format(date)
    }

    val yesterday = now.clone() as Calendar
    yesterday.add(Calendar.DAY_OF_YEAR, -1)

    val wasYesterday =
        yesterday.get(Calendar.YEAR) == message.get(Calendar.YEAR) &&
        yesterday.get(Calendar.DAY_OF_YEAR) == message.get(Calendar.DAY_OF_YEAR)

    return if (wasYesterday) {
        "вчера"
    } else {
        SimpleDateFormat("dd.MM.yy", Locale.getDefault()).format(date)
    }
}

private fun formatPresence(raw: String): String {
    if (raw.isBlank()) return ""

    val patterns = listOf(
        "yyyy-MM-dd'T'HH:mm:ss.SSSSSSXXX",
        "yyyy-MM-dd'T'HH:mm:ss.SSSXXX",
        "yyyy-MM-dd'T'HH:mm:ssXXX",
        "yyyy-MM-dd'T'HH:mm:ss.SSS'Z'",
        "yyyy-MM-dd'T'HH:mm:ss'Z'"
    )

    val date = patterns.firstNotNullOfOrNull { pattern ->
        try {
            SimpleDateFormat(pattern, Locale.US).apply {
                isLenient = false
            }.parse(raw)
        } catch (_: Exception) {
            null
        }
    } ?: return ""

    val now = Calendar.getInstance()
    val seen = Calendar.getInstance().apply { time = date }

    fun dayStart(calendar: Calendar): Calendar =
        (calendar.clone() as Calendar).apply {
            set(Calendar.HOUR_OF_DAY, 0)
            set(Calendar.MINUTE, 0)
            set(Calendar.SECOND, 0)
            set(Calendar.MILLISECOND, 0)
        }

    val today = dayStart(now)
    val seenDay = dayStart(seen)
    val daysAgo = ((today.timeInMillis - seenDay.timeInMillis) /
        (24L * 60L * 60L * 1000L)).toInt()
    val time = SimpleDateFormat("HH:mm", Locale.getDefault()).format(date)

    return when (daysAgo) {
        0 -> "был(а) сегодня $time"
        1 -> "был(а) вчера $time"
        in 2..6 -> {
            val weekday = when (seen.get(Calendar.DAY_OF_WEEK)) {
                Calendar.MONDAY -> "пн"
                Calendar.TUESDAY -> "вт"
                Calendar.WEDNESDAY -> "ср"
                Calendar.THURSDAY -> "чт"
                Calendar.FRIDAY -> "пт"
                Calendar.SATURDAY -> "сб"
                else -> "вс"
            }
            "был(а) в $weekday $time"
        }
        else -> "был(а) ${SimpleDateFormat("dd.MM.yy HH:mm", Locale.getDefault()).format(date)}"
    }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
fun ChatListScreen(
    token: String,
    onOpenChat: (Int, String, Int) -> Unit,
    onNewChat: () -> Unit
) {
    var chats by remember { mutableStateOf(emptyList<JSONObject>()) }
    var query by remember { mutableStateOf("") }
    var filter by remember { mutableStateOf("Все") }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf("") }
    val scope = rememberCoroutineScope()

    fun refresh() {
        scope.launch {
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

    val filtered = chats
        .filter { chat ->
            val name = listOf(
                chat.optString("first_name"),
                chat.optString("last_name"),
                chat.optString("username"),
                chat.optString("last_message")
            ).joinToString(" ")

            val matchesQuery = name.contains(query.trim(), ignoreCase = true)
            val unread = chat.optInt("unread_count") > 0
            matchesQuery && (filter == "Все" || unread)
        }
        .sortedByDescending { it.optBoolean("is_pinned") }

    Column(
        Modifier
            .fillMaxSize()
            .background(RevOxColors.Background)
            .statusBarsPadding()
    ) {
        // Верхняя панель
        Row(
            Modifier
                .fillMaxWidth()
                .height(58.dp)
                .padding(horizontal = 16.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text(
                "RevOx",
                color = RevOxColors.Primary,
                fontSize = 25.sp,
                fontWeight = FontWeight.Bold,
                modifier = Modifier.weight(1f)
            )

            Surface(
                onClick = { refresh() },
                shape = CircleShape,
                color = RevOxColors.Surface.copy(alpha = 0.72f),
                border = BorderStroke(
                    1.dp,
                    RevOxColors.Border.copy(alpha = 0.75f)
                )
            ) {
                Box(
                    Modifier.size(42.dp),
                    contentAlignment = Alignment.Center
                ) {
                    Icon(
                        Icons.Filled.Refresh,
                        contentDescription = "Обновить чаты",
                        tint = RevOxColors.Secondary,
                        modifier = Modifier.size(21.dp)
                    )
                }
            }

            Spacer(Modifier.width(9.dp))

            Surface(
                onClick = onNewChat,
                shape = CircleShape,
                color = RevOxColors.Accent.copy(alpha = 0.17f),
                border = BorderStroke(
                    1.dp,
                    RevOxColors.Accent.copy(alpha = 0.38f)
                )
            ) {
                Box(
                    Modifier.size(42.dp),
                    contentAlignment = Alignment.Center
                ) {
                    Icon(
                        Icons.Filled.Add,
                        contentDescription = "Новый чат",
                        tint = RevOxColors.Accent,
                        modifier = Modifier.size(25.dp)
                    )
                }
            }
        }

        // Поиск в компактном стиле
        OutlinedTextField(
            value = query,
            onValueChange = { query = it },
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 12.dp),
            placeholder = {
                Text("Поиск", color = RevOxColors.Muted, fontSize = 14.sp)
            },
            leadingIcon = {
                Text("⌕", color = RevOxColors.Secondary, fontSize = 23.sp)
            },
            singleLine = true,
            shape = RoundedCornerShape(24.dp),
            colors = OutlinedTextFieldDefaults.colors(
                focusedBorderColor = RevOxColors.Accent.copy(alpha = 0.65f),
                unfocusedBorderColor = RevOxColors.Border.copy(alpha = 0.55f),
                focusedTextColor = RevOxColors.Primary,
                unfocusedTextColor = RevOxColors.Primary,
                cursorColor = RevOxColors.Accent,
                focusedContainerColor = RevOxColors.Surface.copy(alpha = 0.88f),
                unfocusedContainerColor = RevOxColors.Surface.copy(alpha = 0.68f)
            )
        )

        Spacer(Modifier.height(8.dp))

        // Фильтры
        Row(
            Modifier
                .fillMaxWidth()
                .padding(horizontal = 12.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            listOf("Все", "Непрочитанные").forEach { item ->
                FilterChip(
                    selected = filter == item,
                    onClick = { filter = item },
                    label = { Text(item, fontSize = 12.sp) },
                    shape = RoundedCornerShape(20.dp),
                    colors = FilterChipDefaults.filterChipColors(
                        selectedContainerColor = RevOxColors.Accent.copy(alpha = 0.16f),
                        selectedLabelColor = RevOxColors.Accent,
                        labelColor = RevOxColors.Secondary
                    ),
                    border = FilterChipDefaults.filterChipBorder(
                        enabled = true,
                        selected = filter == item,
                        borderColor = Color.Transparent,
                        selectedBorderColor = Color.Transparent
                    )
                )
            }
        }

        HorizontalDivider(
            color = RevOxColors.Border,
            thickness = 0.7.dp
        )

        when {
            loading -> Box(
                Modifier.fillMaxSize(),
                contentAlignment = Alignment.Center
            ) {
                CircularProgressIndicator(color = RevOxColors.Accent)
            }

            error.isNotBlank() -> Box(
                Modifier.fillMaxSize(),
                contentAlignment = Alignment.Center
            ) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Text(error, color = RevOxColors.Error, fontSize = 13.sp)
                    TextButton(onClick = { refresh() }) {
                        Text("Повторить", color = RevOxColors.Accent)
                    }
                }
            }

            filtered.isEmpty() -> Box(
                Modifier.fillMaxSize(),
                contentAlignment = Alignment.Center
            ) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Text(
                        if (query.isNotBlank()) "Ничего не найдено"
                        else if (filter == "Непрочитанные") "Нет непрочитанных сообщений"
                        else "Пока нет диалогов",
                        color = RevOxColors.Primary,
                        fontSize = 17.sp,
                        fontWeight = FontWeight.SemiBold
                    )
                    Spacer(Modifier.height(6.dp))
                    Text(
                        if (query.isNotBlank()) "Измени поисковый запрос"
                        else "Начни новый разговор",
                        color = RevOxColors.Secondary,
                        fontSize = 12.sp
                    )
                }
            }

            else -> LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(bottom = 110.dp)
            ) {
                items(filtered, key = { it.optInt("id") }) { chat ->
                    val title = listOf(
                        chat.optString("first_name"),
                        chat.optString("last_name")
                    ).filter { it.isNotBlank() }.joinToString(" ")
                        .ifBlank { chat.optString("username", "Пользователь") }

                    val unread = chat.optInt("unread_count")
                    val online = chat.optBoolean("is_online")
                    val pinned = chat.optBoolean("is_pinned")
                    val preview = chat.optString("last_message")
                        .ifBlank { "Нет сообщений" }
                    val time = formatChatTime(
                        chat.optString("last_message_time")
                            .ifBlank { chat.optString("time") }
                    )

                    var menuExpanded by remember(chat.optInt("id")) {
                        mutableStateOf(false)
                    }
                    var pinning by remember(chat.optInt("id")) {
                        mutableStateOf(false)
                    }

                    // Плоская строка диалога на всю ширину
                    Row(
                        Modifier
                            .fillMaxWidth()
                            .combinedClickable(
                                onClick = {
                                    onOpenChat(
                                        chat.optInt("id"),
                                        title,
                                        chat.optInt("other_user_id")
                                    )
                                },
                                onLongClick = { menuExpanded = true }
                            )
                            .padding(start = 16.dp, end = 16.dp, top = 10.dp, bottom = 10.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Box {
                            Avatar(title)

                            if (online) {
                                Box(
                                    Modifier
                                        .align(Alignment.BottomEnd)
                                        .size(13.dp)
                                        .background(
                                            RevOxColors.Online,
                                            CircleShape
                                        )
                                        .border(
                                            2.dp,
                                            RevOxColors.Background,
                                            CircleShape
                                        )
                                )
                            }
                        }

                        Spacer(Modifier.width(12.dp))

                        Column(
                            Modifier
                                .weight(1f)
                                .padding(vertical = 2.dp)
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Text(
                                    title,
                                    color = RevOxColors.Primary,
                                    fontSize = 16.sp,
                                    fontWeight = if (unread > 0) FontWeight.Bold
                                    else FontWeight.SemiBold,
                                    maxLines = 1,
                                    modifier = Modifier.weight(1f)
                                )

                                if (pinned) {
                                    Text(
                                        "⌖",
                                        color = RevOxColors.Muted,
                                        fontSize = 13.sp,
                                        modifier = Modifier.padding(start = 5.dp)
                                    )
                                }

                                Text(
                                    time,
                                    color = if (unread > 0) RevOxColors.Accent
                                    else RevOxColors.Muted,
                                    fontSize = 11.sp,
                                    modifier = Modifier.padding(start = 7.dp)
                                )
                            }

                            Spacer(Modifier.height(5.dp))

                            Row(
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Text(
                                    preview,
                                    color = if (unread > 0) RevOxColors.Primary
                                    else RevOxColors.Secondary,
                                    fontSize = 13.sp,
                                    maxLines = 1,
                                    modifier = Modifier.weight(1f)
                                )

                                if (unread > 0) {
                                    Spacer(Modifier.width(8.dp))
                                    Box(
                                        Modifier
                                            .defaultMinSize(
                                                minWidth = 21.dp,
                                                minHeight = 21.dp
                                            )
                                            .background(
                                                RevOxColors.Accent,
                                                CircleShape
                                            )
                                            .padding(horizontal = 6.dp),
                                        contentAlignment = Alignment.Center
                                    ) {
                                        Text(
                                            if (unread > 99) "99+" else unread.toString(),
                                            color = RevOxColors.Background,
                                            fontSize = 10.sp,
                                            fontWeight = FontWeight.Bold
                                        )
                                    }
                                }

                                Box(Modifier.size(1.dp)) {
                                    DropdownMenu(
                                        expanded = menuExpanded,
                                        onDismissRequest = { menuExpanded = false },
                                        containerColor = RevOxColors.SurfaceElevated
                                    ) {
                                        DropdownMenuItem(
                                            text = {
                                                Text(
                                                    if (pinned) "Открепить" else "Закрепить",
                                                    color = RevOxColors.Primary
                                                )
                                            },
                                            onClick = {
                                                menuExpanded = false
                                                scope.launch {
                                                    pinning = true
                                                    val oldChats = chats
                                                    chats = chats.map { item ->
                                                        if (item.optInt("id") == chat.optInt("id")) {
                                                            JSONObject(item.toString()).put(
                                                                "is_pinned",
                                                                !pinned
                                                            )
                                                        } else item
                                                    }
                                                    try {
                                                        NativeApi.setChatPinned(
                                                            token,
                                                            chat.optInt("id"),
                                                            !pinned
                                                        )
                                                    } catch (e: Exception) {
                                                        chats = oldChats
                                                        error = e.message
                                                            ?: "Не удалось изменить закрепление"
                                                    } finally {
                                                        pinning = false
                                                    }
                                                }
                                            }
                                        )
                                    }
                                }
                            }
                        }
                    }

                    HorizontalDivider(
                        color = RevOxColors.Border,
                        thickness = 0.6.dp,
                        modifier = Modifier.padding(start = 76.dp)
                    )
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
    peerUserId: Int,
    onBack: () -> Unit,
    onAudioCall: () -> Unit,
    onVideoCall: () -> Unit
) {
    var messages by remember { mutableStateOf(emptyList<JSONObject>()) }
    var draft by remember { mutableStateOf("") }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf("") }
    var peerOnline by remember(chatId, peerUserId) { mutableStateOf(false) }
    var peerLastSeen by remember(chatId, peerUserId) { mutableStateOf("") }
    val scope = rememberCoroutineScope()
    val context = androidx.compose.ui.platform.LocalContext.current

    fun addMessage(message: JSONObject) {
        val id = message.optInt("id")
        if (id > 0) {
            val merged = messages.associateBy { it.optInt("id") }.toMutableMap()
            merged[id] = JSONObject(message.toString())
            messages = merged.values.sortedBy { it.optInt("id") }
            scope.launch { MessageCache.save(context, currentUserId, chatId, listOf(message)) }
        }
    }

    LaunchedEffect(token, chatId, peerUserId, currentUserId) {
        if (peerUserId > 0) NativeSocket.emit("get_user_status", peerUserId)
        val cached = runCatching {
            MessageCache.load(context, currentUserId, chatId)
        }.getOrDefault(emptyList())
        if (cached.isNotEmpty()) {
            messages = cached
            loading = false
        }
        try {
            NativeSocket.emit("joinChat", JSONObject().put("chatId", chatId))
            val remote = NativeApi.loadMessages(token, chatId).toObjects()
            MessageCache.save(context, currentUserId, chatId, remote)
            messages = (messages + remote).associateBy { it.optInt("id") }
                .values.sortedBy { it.optInt("id") }
            val lastId = remote.lastOrNull()?.optInt("id") ?: 0
            if (lastId > 0) NativeApi.markRead(token, chatId, lastId)
        } catch (e: Exception) {
            if (cached.isEmpty()) error = e.message ?: "Нет соединения. История появится после подключения."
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
        val statusListener = Emitter.Listener { args ->
            val data = args.firstOrNull() as? JSONObject ?: return@Listener
            if (data.optInt("userId") == peerUserId) {
                peerOnline = data.optBoolean("online")
                peerLastSeen = data.optString("last_seen")
            }
        }
        val onlineListener = Emitter.Listener { args ->
            val data = args.firstOrNull() as? JSONObject ?: return@Listener
            if (data.optInt("userId") == peerUserId) {
                peerOnline = true
            }
        }
        val offlineListener = Emitter.Listener { args ->
            val data = args.firstOrNull() as? JSONObject ?: return@Listener
            if (data.optInt("userId") == peerUserId) {
                peerOnline = false
                NativeSocket.emit("get_user_status", peerUserId)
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
                    ) JSONObject(message.toString()).put("is_read", true) else message
                }
                scope.launch { MessageCache.save(context, currentUserId, chatId, messages) }
            }
        }
        NativeSocket.on("new_message", messageListener)
        NativeSocket.on("messages_read", readListener)
        NativeSocket.on("user_status", statusListener)
        NativeSocket.on("user_online", onlineListener)
        NativeSocket.on("user_offline", offlineListener)
        onDispose {
            NativeSocket.off("new_message", messageListener)
            NativeSocket.off("messages_read", readListener)
            NativeSocket.off("user_status", statusListener)
            NativeSocket.off("user_online", onlineListener)
            NativeSocket.off("user_offline", offlineListener)
            NativeSocket.emit("leaveChat", JSONObject().put("chatId", chatId))
        }
    }

    Column(
        Modifier.fillMaxSize()
            .background(RevOxColors.Background)
            .statusBarsPadding()
            .navigationBarsPadding()
            .imePadding()
    ) {
        Row(
            Modifier.fillMaxWidth().background(RevOxColors.Surface).padding(12.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            TextButton(onClick = onBack) {
                Text("‹", color = RevOxColors.Primary, fontSize = 24.sp)
            }
            Avatar(title)
            Spacer(Modifier.width(10.dp))
            Column(
                modifier = Modifier.weight(1f),
                verticalArrangement = Arrangement.Center
            ) {
                Text(
                    title,
                    color = RevOxColors.Primary,
                    fontSize = 16.sp,
                    fontWeight = FontWeight.SemiBold,
                    maxLines = 1
                )
                Text(
                    if (peerOnline) "в сети"
                    else formatPresence(peerLastSeen).ifBlank { "не в сети" },
                    color = if (peerOnline) RevOxColors.Online
                    else RevOxColors.Secondary,
                    fontSize = 11.sp,
                    maxLines = 1
                )
            }
            IconButton(
                onClick = onAudioCall,
                modifier = Modifier
                    .size(40.dp)
                    .background(RevOxColors.Background, CircleShape)
            ) {
                Icon(
                    imageVector = Icons.Filled.Call,
                    contentDescription = "Аудиозвонок",
                    tint = RevOxColors.Primary
                )
            }
            Spacer(Modifier.width(6.dp))
            IconButton(
                onClick = onVideoCall,
                modifier = Modifier
                    .size(40.dp)
                    .background(RevOxColors.Background, CircleShape)
            ) {
                Icon(
                    imageVector = Icons.Filled.Videocam,
                    contentDescription = "Видеозвонок",
                    tint = RevOxColors.Primary
                )
            }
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
                            Modifier.widthIn(max = 320.dp)
                                .background(
                                    if (mine) RevOxColors.OutgoingMessage else RevOxColors.IncomingMessage,
                                    RoundedCornerShape(16.dp)
                                ).padding(horizontal = 13.dp, vertical = 9.dp)
                        ) {
                            val media = message.optJSONObject("media")
                            if (message.optString("type") == "audio" && media != null) {
                                VoiceMessageBubble(
                                    token = token,
                                    mediaUrl = media.optString("url")
                                )
                            } else {
                                Text(
                                    message.optString("text", ""),
                                    color = RevOxColors.Primary, fontSize = 14.sp
                                )
                            }
                            if (mine) {
                                ReadReceipt(
                                    read = message.optBoolean("is_read"),
                                    modifier = Modifier.align(Alignment.End)
                                )
                            }
                        }
                    }
                }
            }
        }

        VoiceComposer(
            token = token,
            chatId = chatId,
            draft = draft,
            onDraftChange = { draft = it },
            onSendText = {
                val textToSend = draft.trim()

                if (textToSend.isNotBlank()) {
                    sendCurrentMessage(
                        scope = scope,
                        token = token,
                        chatId = chatId,
                        draft = textToSend,
                        onSuccess = {
                            addMessage(it)
                            draft = ""
                        },
                        onError = { error = it }
                    )
                }
            },
            onVoiceSent = { addMessage(it) },
            onError = { error = it }
        )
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
        Modifier.size(50.dp).background(RevOxColors.SurfaceElevated, CircleShape),
        contentAlignment = Alignment.Center
    ) {
        Text(name.trim().take(1).uppercase().ifBlank { "R" },
            color = RevOxColors.Primary, fontSize = 18.sp,
            fontWeight = FontWeight.Medium)
    }
}


@Composable
private fun ReadReceipt(read: Boolean, modifier: Modifier = Modifier) {
    androidx.compose.foundation.Canvas(
        modifier = modifier.size(width = if (read) 19.dp else 12.dp, height = 12.dp)
    ) {
        val color = RevOxColors.Secondary
        val stroke = androidx.compose.ui.graphics.drawscope.Stroke(
            width = 1.5.dp.toPx(),
            cap = androidx.compose.ui.graphics.StrokeCap.Round,
            join = androidx.compose.ui.graphics.StrokeJoin.Round
        )
        fun check(x: Float, y: Float) {
            val path = androidx.compose.ui.graphics.Path().apply {
                moveTo(x, y + size.height * .45f)
                lineTo(x + size.width * .22f, y + size.height * .72f)
                lineTo(x + size.width * .68f, y + size.height * .18f)
            }
            drawPath(path, color, style = stroke)
        }
        if (read) {
            check(size.width * .02f, 0f)
            check(size.width * .30f, 0f)
        } else {
            check(size.width * .10f, 0f)
        }
    }
}
