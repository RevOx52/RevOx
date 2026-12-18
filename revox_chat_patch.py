from pathlib import Path
import shutil

base = Path("android-native/app/src/main/java/com/revox/nativeapp")
main = base / "MainActivity.kt"
screens = base / "MessengerScreens.kt"
voice = base / "VoiceMessages.kt"

files = [main, screens, voice]
src = {p: p.read_text() for p in files}
out = dict(src)

def replace_once(text, old, new, label):
    count = text.count(old)
    if count != 1:
        raise RuntimeError(
            f"{label}: ожидался один фрагмент, найдено {count}"
        )
    return text.replace(old, new, 1)

# 1. Нижняя навигация
anchor = "@Composable\nprivate fun fieldColors()"

navigation = '''@Composable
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
        color = RevOxColors.Surface,
        border = BorderStroke(1.dp, RevOxColors.Border),
        shadowElevation = 8.dp
    ) {
        Row(
            modifier = Modifier.fillMaxSize(),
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

out[main] = replace_once(
    out[main], anchor, navigation + anchor,
    "Вставка нижней навигации"
)

# 2. Добавляем параметры текстового ввода в VoiceComposer
old_signature = '''fun VoiceComposer(
    token: String,
    chatId: Int,
    onVoiceSent: (JSONObject) -> Unit,
    onError: (String) -> Unit
) {'''

new_signature = '''fun VoiceComposer(
    token: String,
    chatId: Int,
    draft: String,
    onDraftChange: (String) -> Unit,
    onSendText: () -> Unit,
    onVoiceSent: (JSONObject) -> Unit,
    onError: (String) -> Unit
) {'''

out[voice] = replace_once(
    out[voice], old_signature, new_signature,
    "Параметры VoiceComposer"
)

# 3. Меняем заглушку на поле ввода и кнопку отправки
old_input = '''            OutlinedTextField(
                value = "",
                onValueChange = {},
                readOnly = true,
                enabled = false,
                modifier = Modifier.weight(1f),
                placeholder = { Text("Зажми микрофон для записи") },
                shape = RoundedCornerShape(18.dp),
                singleLine = true
            )
            Spacer(Modifier.width(8.dp))
            Box(
                Modifier.size(50.dp)'''

new_input = '''            OutlinedTextField(
                value = draft,
                onValueChange = onDraftChange,
                modifier = Modifier.weight(1f),
                placeholder = {
                    Text("Сообщение", color = RevOxColors.Muted)
                },
                shape = RoundedCornerShape(22.dp),
                singleLine = true,
                enabled = !uploading,
                colors = OutlinedTextFieldDefaults.colors(
                    focusedBorderColor = RevOxColors.Accent,
                    unfocusedBorderColor = RevOxColors.Border,
                    focusedTextColor = RevOxColors.Primary,
                    unfocusedTextColor = RevOxColors.Primary,
                    cursorColor = RevOxColors.Accent,
                    focusedContainerColor = RevOxColors.Surface,
                    unfocusedContainerColor = RevOxColors.Surface
                )
            )

            Spacer(Modifier.width(6.dp))

            if (draft.isNotBlank()) {
                Box(
                    Modifier
                        .size(44.dp)
                        .background(RevOxColors.Accent, CircleShape)
                        .clickable(enabled = !uploading) {
                            onSendText()
                        },
                    contentAlignment = Alignment.Center
                ) {
                    Text(
                        "➤",
                        color = Color.White,
                        fontSize = 20.sp,
                        fontWeight = FontWeight.Bold
                    )
                }

                Spacer(Modifier.width(6.dp))
            }

            Box(
                Modifier.size(46.dp)'''

out[voice] = replace_once(
    out[voice], old_input, new_input,
    "Поле текстового ввода"
)

# 4. Подключаем отправку текста в ConversationScreen
old_call = '''        VoiceComposer(
            token = token,
            chatId = chatId,
            onVoiceSent = { addMessage(it) },
            onError = { error = it }
        )'''

new_call = '''        VoiceComposer(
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
        )'''

out[screens] = replace_once(
    out[screens], old_call, new_call,
    "Подключение отправки текста"
)

# 5. Немного увеличиваем ширину сообщений
out[screens] = replace_once(
    out[screens],
    "Modifier.widthIn(max = 300.dp)",
    "Modifier.widthIn(max = 320.dp)",
    "Ширина сообщений"
)

# 6. Увеличиваем аватары
out[screens] = replace_once(
    out[screens],
    "Modifier.size(46.dp).background(RevOxColors.SurfaceElevated, CircleShape)",
    "Modifier.size(50.dp).background(RevOxColors.SurfaceElevated, CircleShape)",
    "Размер аватара"
)

# Все проверки выполняются до изменения файлов
for path in files:
    if out[path] == src[path]:
        raise RuntimeError(f"Файл не изменился: {path}")

# Резервные копии
for path in files:
    backup = path.with_name(path.name + ".before-chat-patch")

    if not backup.exists():
        shutil.copy2(path, backup)

# Запись изменений
for path in files:
    path.write_text(out[path])

print()
print("REVОX PATCH: ГОТОВО")
print("Изменены:")
for path in files:
    print(" -", path)

print("Резервные копии созданы.")
