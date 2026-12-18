from pathlib import Path
import shutil

ROOT = Path("android-native/app/src/main/java/com/revox/nativeapp")

files = {
    "main": ROOT / "MainActivity.kt",
    "messenger": ROOT / "MessengerScreens.kt",
    "voice": ROOT / "VoiceMessages.kt"
}

for name, path in files.items():
    if not path.exists():
        raise SystemExit(f"Файл не найден: {path}")
    shutil.copy2(path, path.with_name(path.name + ".before_telegram_layout"))

def replace_between(source, start, end, replacement, label):
    a = source.find(start)
    if a < 0:
        raise RuntimeError(f"Не найдена начальная граница: {label}")
    b = source.find(end, a + len(start))
    if b < 0:
        raise RuntimeError(f"Не найдена конечная граница: {label}")
    return source[:a] + replacement + source[b:]

def add_import(source, line):
    if line not in source:
        source = source.replace(
            "package com.revox.nativeapp\n",
            "package com.revox.nativeapp\n\n" + line + "\n",
            1
        )
    return source

# --------------------------------------------------
# 1. MAIN ACTIVITY — нижняя навигация
# --------------------------------------------------

p = files["main"]
s = p.read_text()

for imp in [
    "import androidx.compose.material.icons.filled.*",
]:
    s = add_import(s, imp)

navigation = r'''
@Composable
private fun BottomNavigation(
    selected: Page,
    onSelect: (Page) -> Unit,
    modifier: Modifier = Modifier
) {
    val items = listOf(
        Triple(Page.CHATS, Icons.Filled.Chat, "Чаты"),
        Triple(Page.CONTACTS, Icons.Filled.PeopleAlt, "Контакты"),
        Triple(Page.CALLS, Icons.Filled.Call, "Звонки"),
        Triple(Page.PROFILE, Icons.Filled.Person, "Профиль")
    )

    Surface(
        modifier = modifier
            .fillMaxWidth()
            .height(64.dp),
        shape = RoundedCornerShape(0.dp),
        color = RevOxColors.Surface,
        border = BorderStroke(0.7.dp, RevOxColors.Border),
        shadowElevation = 5.dp
    ) {
        Row(
            modifier = Modifier
                .fillMaxSize()
                .padding(horizontal = 8.dp),
            horizontalArrangement = Arrangement.SpaceEvenly,
            verticalAlignment = Alignment.CenterVertically
        ) {
            items.forEach { (page, icon, label) ->
                val active = selected == page

                Column(
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxHeight()
                        .clickable { onSelect(page) },
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.Center
                ) {
                    Icon(
                        imageVector = icon,
                        contentDescription = label,
                        tint = if (active) RevOxColors.Accent
                        else RevOxColors.Secondary,
                        modifier = Modifier.size(23.dp)
                    )

                    Spacer(Modifier.height(3.dp))

                    Text(
                        label,
                        color = if (active) RevOxColors.Accent
                        else RevOxColors.Secondary,
                        fontSize = 10.sp,
                        fontWeight = if (active) FontWeight.SemiBold
                        else FontWeight.Normal
                    )
                }
            }
        }
    }
}
'''

s = replace_between(
    s,
    "@Composable\nprivate fun BottomNavigation(",
    "@Composable\nprivate fun fieldColors()",
    navigation + "\n",
    "BottomNavigation"
)

s = s.replace(
    ".navigationBarsPadding()\n                    .padding(bottom = 12.dp)",
    ".navigationBarsPadding()"
)

p.write_text(s)

# --------------------------------------------------
# 2. MESSENGER SCREENS — список диалогов и чат
# --------------------------------------------------

p = files["messenger"]
s = p.read_text()

for imp in [
    "import androidx.compose.material.icons.filled.*",
]:
    s = add_import(s, imp)

# Шапка списка чатов
header = r'''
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

            IconButton(onClick = { refresh() }) {
                Icon(
                    Icons.Filled.Refresh,
                    contentDescription = "Обновить",
                    tint = RevOxColors.Secondary
                )
            }

            IconButton(onClick = onNewChat) {
                Icon(
                    Icons.Filled.Edit,
                    contentDescription = "Новое сообщение",
                    tint = RevOxColors.Accent,
                    modifier = Modifier.size(23.dp)
                )
            }
        }

'''

s = replace_between(
    s,
    "        // Верхняя панель",
    "        // Поиск в компактном стиле",
    header,
    "Шапка списка чатов"
)

# Поиск
s = s.replace(
    'Text("⌕", color = RevOxColors.Secondary, fontSize = 23.sp)',
    '''Icon(
                    Icons.Filled.Search,
                    contentDescription = "Поиск",
                    tint = RevOxColors.Secondary
                )'''
)

s = s.replace(
    'shape = RoundedCornerShape(14.dp),',
    'shape = RoundedCornerShape(18.dp),',
    1
)

# Компактнее список, но с нормальным размером аватаров
s = s.replace(
    'contentPadding = PaddingValues(bottom = 110.dp)',
    'contentPadding = PaddingValues(bottom = 12.dp)'
)

s = s.replace(
    '.padding(start = 16.dp, end = 16.dp, top = 10.dp, bottom = 10.dp)',
    '.padding(start = 16.dp, end = 16.dp, top = 8.dp, bottom = 8.dp)'
)

# Верхняя панель открытого чата
chat_header = r'''
        Surface(
            modifier = Modifier.fillMaxWidth(),
            color = RevOxColors.Surface,
            shadowElevation = 2.dp
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(62.dp)
                    .padding(horizontal = 6.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                IconButton(
                    onClick = onBack,
                    modifier = Modifier.size(42.dp)
                ) {
                    Icon(
                        Icons.Filled.ArrowBack,
                        contentDescription = "Назад",
                        tint = RevOxColors.Primary
                    )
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
                        "Личный чат RevOx",
                        color = RevOxColors.Secondary,
                        fontSize = 11.sp,
                        maxLines = 1
                    )
                }

                IconButton(
                    onClick = onAudioCall,
                    modifier = Modifier.size(42.dp)
                ) {
                    Icon(
                        Icons.Filled.Call,
                        contentDescription = "Аудиозвонок",
                        tint = RevOxColors.Primary
                    )
                }

                IconButton(
                    onClick = onVideoCall,
                    modifier = Modifier.size(42.dp)
                ) {
                    Icon(
                        Icons.Filled.Videocam,
                        contentDescription = "Видеозвонок",
                        tint = RevOxColors.Primary
                    )
                }
            }
        }
'''

s = replace_between(
    s,
    "        Row(\n            Modifier.fillMaxWidth().background(RevOxColors.Surface).padding(12.dp),",
    "\n\n        if (error.isNotBlank()) {",
    chat_header,
    "Шапка переписки"
)

# Пузырьки сообщений
s = s.replace(
    'RoundedCornerShape(16.dp)\n                                ).padding(horizontal = 13.dp, vertical = 9.dp)',
    '''RoundedCornerShape(
                                        topStart = 18.dp,
                                        topEnd = 18.dp,
                                        bottomStart = if (mine) 18.dp else 5.dp,
                                        bottomEnd = if (mine) 5.dp else 18.dp
                                    )
                                ).padding(horizontal = 14.dp, vertical = 10.dp)'''
)

# Подключаем текстовый ввод к существующему голосовому композитору
old_voice_call = '''        VoiceComposer(
            token = token,
            chatId = chatId,
            onVoiceSent = { addMessage(it) },
            onError = { error = it }
        )'''

new_voice_call = '''        VoiceComposer(
            token = token,
            chatId = chatId,
            draft = draft,
            onDraftChange = { draft = it },
            onSendText = {
                val textToSend = draft
                if (textToSend.isNotBlank()) {
                    draft = ""
                    sendCurrentMessage(
                        scope = scope,
                        token = token,
                        chatId = chatId,
                        draft = textToSend,
                        onSuccess = { addMessage(it) },
                        onError = { error = it }
                    )
                }
            },
            onVoiceSent = { addMessage(it) },
            onError = { error = it }
        )'''

if old_voice_call not in s:
    raise RuntimeError("Не найден вызов VoiceComposer в MessengerScreens.kt")

s = s.replace(old_voice_call, new_voice_call, 1)

# Аватары — пропорции списка диалогов
s = s.replace(
    'Modifier.size(46.dp).background(RevOxColors.SurfaceElevated, CircleShape)',
    'Modifier.size(50.dp).background(RevOxColors.SurfaceElevated, CircleShape)',
    1
)

p.write_text(s)

# --------------------------------------------------
# 3. VOICE MESSAGES — поле текста + микрофон
# --------------------------------------------------

p = files["voice"]
s = p.read_text()

for imp in [
    "import androidx.compose.material.icons.filled.*",
    "import androidx.compose.ui.text.input.ImeAction",
    "import androidx.compose.foundation.text.KeyboardActions",
    "import androidx.compose.foundation.text.KeyboardOptions",
]:
    s = add_import(s, imp)

old_signature = '''fun VoiceComposer(
    token: String,
    chatId: Int,
    onVoiceSent: (JSONObject) -> Unit,
    onError: (String) -> Unit
)'''

new_signature = '''fun VoiceComposer(
    token: String,
    chatId: Int,
    draft: String,
    onDraftChange: (String) -> Unit,
    onSendText: () -> Unit,
    onVoiceSent: (JSONObject) -> Unit,
    onError: (String) -> Unit
)'''

if old_signature not in s:
    raise RuntimeError("Не найдена сигнатура VoiceComposer")

s = s.replace(old_signature, new_signature, 1)

old_input = '''            OutlinedTextField(
                value = "",
                onValueChange = {},
                readOnly = true,
                enabled = false,
                modifier = Modifier.weight(1f),
                placeholder = { Text("Зажми микрофон для записи") },
                shape = RoundedCornerShape(18.dp),
                singleLine = true
            )'''

new_input = '''            OutlinedTextField(
                value = draft,
                onValueChange = onDraftChange,
                modifier = Modifier.weight(1f),
                placeholder = {
                    Text("Сообщение", fontSize = 14.sp)
                },
                shape = RoundedCornerShape(22.dp),
                singleLine = true,
                keyboardOptions = KeyboardOptions(
                    imeAction = ImeAction.Send
                ),
                keyboardActions = KeyboardActions(
                    onSend = { onSendText() }
                ),
                trailingIcon = {
                    if (draft.isNotBlank()) {
                        IconButton(onClick = onSendText) {
                            Icon(
                                Icons.Filled.Send,
                                contentDescription = "Отправить",
                                tint = RevOxColors.Accent
                            )
                        }
                    }
                }
            )'''

if old_input not in s:
    raise RuntimeError("Не найдено старое поле ввода голосового композитора")

s = s.replace(old_input, new_input, 1)

s = s.replace(
    'Text("●", color = Color.White, fontSize = 19.sp)',
    '''Icon(
                    Icons.Filled.Mic,
                    contentDescription = "Записать голосовое",
                    tint = Color.White,
                    modifier = Modifier.size(23.dp)
                )''',
    1
)

p.write_text(s)

print("Готово: обновлены навигация, список чатов и экран переписки.")
print("Голосовые сообщения сохранены, добавлено текстовое поле ввода.")
print("Резервные копии созданы рядом с исходниками.")
