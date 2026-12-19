from pathlib import Path

def replace_once(path, old, new):
    p = Path(path)
    s = p.read_text()
    count = s.count(old)
    if count != 1:
        raise SystemExit(
            f"ОШИБКА: {path}: ожидалось одно совпадение, найдено {count}. "
            "Файл не изменён этим шагом."
        )
    p.write_text(s.replace(old, new, 1))
    print("Обновлён:", path)

# 1. Статус собеседника + обработка событий присутствия + IME
chat = "android-native/app/src/main/java/com/revox/messenger/MessengerScreens.kt"

marker = "@OptIn(ExperimentalFoundationApi::class)"
presence_helper = '''private fun formatPresence(raw: String): String {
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

'''
s = Path(chat).read_text()
if presence_helper not in s:
    if s.count(marker) != 1:
        raise SystemExit("Не найдено точное место для функции formatPresence")
    s = s.replace(marker, presence_helper + marker, 1)
    Path(chat).write_text(s)
    print("Добавлено форматирование last_seen")

replace_once(
    chat,
    '''    currentUserId: Int,
    onBack: () -> Unit,''',
    '''    currentUserId: Int,
    peerUserId: Int,
    onBack: () -> Unit,'''
)

replace_once(
    chat,
    '''    var error by remember { mutableStateOf("") }
    val scope = rememberCoroutineScope()

    fun addMessage(message: JSONObject) {''',
    '''    var error by remember { mutableStateOf("") }
    var peerOnline by remember(chatId, peerUserId) { mutableStateOf(false) }
    var peerLastSeen by remember(chatId, peerUserId) { mutableStateOf("") }
    val scope = rememberCoroutineScope()

    fun addMessage(message: JSONObject) {'''
)

replace_once(
    chat,
    '''    LaunchedEffect(token, chatId) {
        try {
            NativeSocket.emit("joinChat", JSONObject().put("chatId", chatId))''',
    '''    LaunchedEffect(token, chatId, peerUserId) {
        if (peerUserId > 0) {
            NativeSocket.emit("get_user_status", peerUserId)
        }
        try {
            NativeSocket.emit("joinChat", JSONObject().put("chatId", chatId))'''
)

replace_once(
    chat,
    '''        val readListener = Emitter.Listener { args ->''',
    '''        val statusListener = Emitter.Listener { args ->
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
        val readListener = Emitter.Listener { args ->'''
)

replace_once(
    chat,
    '''        NativeSocket.on("new_message", messageListener)
        NativeSocket.on("messages_read", readListener)
        onDispose {
            NativeSocket.off("new_message")
            NativeSocket.off("messages_read")''',
    '''        NativeSocket.on("new_message", messageListener)
        NativeSocket.on("messages_read", readListener)
        NativeSocket.on("user_status", statusListener)
        NativeSocket.on("user_online", onlineListener)
        NativeSocket.on("user_offline", offlineListener)
        onDispose {
            NativeSocket.off("new_message")
            NativeSocket.off("messages_read")
            NativeSocket.off("user_status", statusListener)
            NativeSocket.off("user_online", onlineListener)
            NativeSocket.off("user_offline", offlineListener)'''
)

replace_once(
    chat,
    '''    Column(
        Modifier.fillMaxSize().background(RevOxColors.Background)
            .statusBarsPadding()
    ) {
        Row(
            Modifier.fillMaxWidth().background(RevOxColors.Surface).padding(12.dp),''',
    '''    Column(
        Modifier.fillMaxSize()
            .background(RevOxColors.Background)
            .statusBarsPadding()
            .imePadding()
    ) {
        Row(
            Modifier.fillMaxWidth().background(RevOxColors.Surface).padding(12.dp),'''
)

replace_once(
    chat,
    '''            Text(
                title,
                color = RevOxColors.Primary,
                fontSize = 16.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier.weight(1f),
                maxLines = 1
            )''',
    '''            Column(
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
            }'''
)

# 2. Убираем двойное применение IME inset и исправляем цвет иконок
voice = "android-native/app/src/main/java/com/revox/messenger/VoiceMessages.kt"

replace_once(
    voice,
    '''        Modifier.fillMaxWidth().imePadding().padding(10.dp),''',
    '''        Modifier.fillMaxWidth().padding(10.dp),'''
)

replace_once(
    voice,
    '''                        tint = Color.White,
                        modifier = Modifier.size(20.dp)''',
    '''                        tint = MaterialTheme.colorScheme.onPrimary,
                        modifier = Modifier.size(20.dp)'''
)

replace_once(
    voice,
    '''                    tint = Color.White,
                    modifier = Modifier.size(22.dp)''',
    '''                    tint = MaterialTheme.colorScheme.onPrimary,
                    modifier = Modifier.size(22.dp)'''
)

# 3. Передаём ID собеседника из MainActivity
main = "android-native/app/src/main/java/com/revox/messenger/MainActivity.kt"

replace_once(
    main,
    '''                    currentUserId = NativeApi.userId(context),
                    onBack = { goBack() },''',
    '''                    currentUserId = NativeApi.userId(context),
                    peerUserId = activeChatUserId,
                    onBack = { goBack() },'''
)

# 4. Просим Android изменять размер окна при открытии клавиатуры
manifest = "android-native/app/src/main/AndroidManifest.xml"

replace_once(
    manifest,
    '''            android:launchMode="singleTop"
            android:exported="true">''',
    '''            android:launchMode="singleTop"
            android:windowSoftInputMode="adjustResize"
            android:exported="true">'''
)

print("\\nПатч применён.")
