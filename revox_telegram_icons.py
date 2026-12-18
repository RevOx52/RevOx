from pathlib import Path
import re
import shutil

p = Path("android-native/app/src/main/java/com/revox/nativeapp/MainActivity.kt")
s = p.read_text()
backup = p.with_name(p.name + ".before-colored-icons")
shutil.copy2(p, backup)

def add_import(value):
    global s
    if value not in s:
        pos = s.rfind("import ")
        if pos < 0:
            raise RuntimeError("Не найдена секция import")
        end = s.find("\n", pos)
        s = s[:end+1] + value + "\n" + s[end+1:]

add_import("import androidx.compose.material.icons.filled.*")
add_import("import androidx.compose.ui.graphics.vector.ImageVector")
add_import("import androidx.compose.animation.core.animateFloatAsState")
add_import("import androidx.compose.animation.core.tween")
add_import("import androidx.compose.ui.draw.rotate")

def replace_function(name, new_code, next_name):
    global s
    start = s.find("@Composable")
    while start >= 0:
        match = re.search(r"private fun " + re.escape(name) + r"\s*\(", s[start:])
        if match:
            start += match.start()
            break
        start = s.find("@Composable", start + 1)
    if start < 0:
        raise RuntimeError("Не найдена функция " + name)

    next_pos = s.find("@Composable", s.find("private fun " + next_name, start))
    if next_pos < 0:
        raise RuntimeError("Не найдена следующая функция " + next_name)

    s = s[:start] + new_code.rstrip() + "\n\n" + s[next_pos:]

tile = r'''
@Composable
private fun RevOxIconTile(
    icon: ImageVector,
    backgroundColor: Color,
    modifier: Modifier = Modifier,
    rotation: Float = 0f
) {
    Box(
        modifier = modifier
            .size(42.dp)
            .clip(RoundedCornerShape(13.dp))
            .background(backgroundColor),
        contentAlignment = Alignment.Center
    ) {
        Icon(
            imageVector = icon,
            contentDescription = null,
            tint = Color.White,
            modifier = Modifier
                .size(21.dp)
                .rotate(rotation)
        )
    }
}
'''

action = r'''
@Composable
private fun ActionRow(
    title: String,
    symbol: String,
    onClick: () -> Unit
) {
    var pressed by remember { mutableStateOf(false) }
    val rotation by animateFloatAsState(
        targetValue = if (pressed) 90f else 0f,
        animationSpec = tween(350),
        label = "settings_rotation"
    )
    Surface(
        onClick = {
            pressed = !pressed
            onClick()
        },
        color = RevOxColors.Surface,
        shape = RoundedCornerShape(16.dp),
        border = BorderStroke(1.dp, RevOxColors.Border)
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(13.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            val icon = when (symbol) {
                "⚙" -> Icons.Filled.Settings
                "◇" -> Icons.Filled.Security
                "▣" -> Icons.Filled.Devices
                "⌑" -> Icons.Filled.Lock
                else -> Icons.Filled.Tune
            }
            val tileColor = when (symbol) {
                "⚙" -> Color(0xFF6875D9)
                "◇" -> Color(0xFF31A879)
                "▣" -> Color(0xFF3989D8)
                "⌑" -> Color(0xFF8A65C7)
                else -> Color(0xFF6875D9)
            }
            RevOxIconTile(
                icon = icon,
                backgroundColor = tileColor,
                rotation = if (symbol == "⚙") rotation else 0f
            )
            Spacer(Modifier.width(13.dp))
            Text(title, color = RevOxColors.Primary, fontSize = 14.sp)
            Spacer(Modifier.weight(1f))
            Icon(
                imageVector = Icons.Filled.ChevronRight,
                contentDescription = null,
                tint = RevOxColors.Secondary
            )
        }
    }
}
'''

switch = r'''
@Composable
private fun SettingSwitch(
    title: String,
    checked: Boolean,
    onChecked: (Boolean) -> Unit
) {
    val icon = when (title) {
        "Уведомления" -> Icons.Filled.Notifications
        "Звуки" -> Icons.Filled.VolumeUp
        "Плавные анимации" -> Icons.Filled.Animation
        else -> Icons.Filled.Tune
    }
    val tileColor = when (title) {
        "Уведомления" -> Color(0xFFE34D59)
        "Звуки" -> Color(0xFF3989D8)
        "Плавные анимации" -> Color(0xFF8A65C7)
        else -> Color(0xFF6875D9)
    }
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 7.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        RevOxIconTile(icon, tileColor)
        Spacer(Modifier.width(13.dp))
        Text(
            title,
            color = RevOxColors.Primary,
            fontSize = 14.sp,
            modifier = Modifier.weight(1f)
        )
        Switch(
            checked = checked,
            onCheckedChange = onChecked,
            colors = SwitchDefaults.colors(
                checkedThumbColor = RevOxColors.Background,
                checkedTrackColor = RevOxColors.Accent
            )
        )
    }
}
'''

replace_function("ActionRow", action, "ProfileScreen")
replace_function("SettingSwitch", switch, "BottomNavigation")

# Вставляем плитку перед ActionRow
action_pos = s.find("@Composable\nprivate fun ActionRow")
if action_pos < 0:
    raise RuntimeError("Не удалось найти место для RevOxIconTile")
s = s[:action_pos] + tile + "\n" + s[action_pos:]

p.write_text(s)
print("Готово: цветные иконки добавлены.")
print("Резервная копия:", backup)
