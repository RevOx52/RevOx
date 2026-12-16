package com.revox.nativeapp

import android.Manifest
import android.content.pm.PackageManager
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.*
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import kotlinx.coroutines.launch
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import androidx.compose.ui.platform.LocalContext
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import com.revox.nativeapp.ui.theme.RevOxColors
import com.revox.nativeapp.ui.theme.RevOxTheme

private enum class Page {
    AUTH, CHATS, CONTACTS, CHAT, CALLS, PROFILE, SETTINGS, SESSIONS
}

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        WindowCompat.setDecorFitsSystemWindows(window, false)
        WindowInsetsControllerCompat(window, window.decorView).apply {
            hide(WindowInsetsCompat.Type.systemBars())
            systemBarsBehavior =
                WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        }

        setContent {
            RevOxTheme {
                RevOxApp()
            }
        }
    }
}

@Composable
private fun RevOxApp() {
    var page by remember { mutableStateOf(Page.AUTH) }
    var authMode by remember { mutableStateOf(false) }
    var email by remember { mutableStateOf("") }
    var authStage by remember { mutableStateOf(AuthStage.EMAIL) }
    var verificationCode by remember { mutableStateOf("") }
    var firstName by remember { mutableStateOf("") }
    var lastName by remember { mutableStateOf("") }
    var username by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var passwordVisible by remember { mutableStateOf(false) }
    var authMessage by remember { mutableStateOf("") }
    var search by remember { mutableStateOf("") }
    var notifications by remember { mutableStateOf(true) }
    var sounds by remember { mutableStateOf(true) }
    var animations by remember { mutableStateOf(true) }
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var isAuthenticating by remember { mutableStateOf(false) }
    var activeChatId by remember { mutableIntStateOf(0) }
    var activeChatTitle by remember { mutableStateOf("") }
    var activeChatUserId by remember { mutableIntStateOf(0) }


    val callPermissionLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { permissions ->
        val cameraGranted = permissions[Manifest.permission.CAMERA] == true
        val microphoneGranted = permissions[Manifest.permission.RECORD_AUDIO] == true

        authMessage = if (cameraGranted && microphoneGranted) {
            "Камера и микрофон разрешены. Можно подключать звонки."
        } else {
            "Для звонков нужны разрешения камеры и микрофона. Проверь настройки приложения."
        }
    }

    val requestCallPermissions = {
        val cameraGranted = ContextCompat.checkSelfPermission(
            context, Manifest.permission.CAMERA
        ) == PackageManager.PERMISSION_GRANTED

        val microphoneGranted = ContextCompat.checkSelfPermission(
            context, Manifest.permission.RECORD_AUDIO
        ) == PackageManager.PERMISSION_GRANTED

        if (cameraGranted && microphoneGranted) {
            authMessage = "Камера и микрофон уже разрешены."
        } else {
            callPermissionLauncher.launch(
                arrayOf(
                    Manifest.permission.CAMERA,
                    Manifest.permission.RECORD_AUDIO
                )
            )
        }
    }


    val isMain = page != Page.AUTH

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(RevOxColors.Background)
    ) {
        AnimatedContent(
            targetState = page,
            label = "page_transition"
        ) { target ->
            when (target) {
                Page.AUTH -> EmailAuthScreen(
                    stage = authStage,
                    email = email,
                    code = verificationCode,
                    firstName = firstName,
                    lastName = lastName,
                    username = username,
                    message = authMessage,
                    loading = isAuthenticating,
                    onEmail = { email = it },
                    onCode = { verificationCode = it },
                    onFirstName = { firstName = it },
                    onLastName = { lastName = it },
                    onUsername = { username = it },
                    onBack = {
                        authStage = AuthStage.EMAIL
                        verificationCode = ""
                        authMessage = ""
                    },
                    onSubmit = {
                        if (!isAuthenticating) {
                            when (authStage) {
                                AuthStage.EMAIL -> {
                                    if (!email.trim().matches(
                                            Regex("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$")
                                        )
                                    ) {
                                        authMessage = "Проверь адрес электронной почты"
                                    } else {
                                        isAuthenticating = true
                                        authMessage = ""
                                        scope.launch {
                                            try {
                                                NativeApi.sendVerificationCode(email)
                                                authStage = AuthStage.CODE
                                                authMessage = "Код отправлен. Проверь входящие письма и папку «Спам»."
                                            } catch (e: Exception) {
                                                authMessage = e.message ?: "Не удалось отправить код"
                                            } finally {
                                                isAuthenticating = false
                                            }
                                        }
                                    }
                                }

                                AuthStage.CODE -> {
                                    if (verificationCode.length != 6) {
                                        authMessage = "Введи шестизначный код"
                                    } else {
                                        isAuthenticating = true
                                        authMessage = ""
                                        scope.launch {
                                            try {
                                                val result = NativeApi.verifyCode(
                                                    email,
                                                    verificationCode
                                                )

                                                if (result.optBoolean("exists")) {
                                                    val token = result.optString("token")
                                                    val user = result.optJSONObject("user")
                                                        ?: throw Exception("Сервер не вернул профиль")

                                                    if (token.isBlank()) {
                                                        throw Exception("Сервер не вернул токен")
                                                    }

                                                    NativeApi.saveSession(context, token, user)
                                                    NativeSocket.connect(token)
                                                    authMessage = ""
                                                    page = Page.CHATS
                                                } else if (result.optBoolean("needsRegistration")) {
                                                    authStage = AuthStage.PROFILE
                                                    authMessage = "Почта подтверждена"
                                                } else {
                                                    throw Exception("Неожиданный ответ сервера")
                                                }
                                            } catch (e: Exception) {
                                                authMessage = e.message ?: "Не удалось проверить код"
                                            } finally {
                                                isAuthenticating = false
                                            }
                                        }
                                    }
                                }

                                AuthStage.PROFILE -> {
                                    if (firstName.isBlank()) {
                                        authMessage = "Укажи имя"
                                    } else if (!username.matches(Regex("^[a-zA-Z0-9_]{3,24}$"))) {
                                        authMessage = "Username: 3–24 символа, латиница, цифры и _"
                                    } else {
                                        isAuthenticating = true
                                        authMessage = ""
                                        scope.launch {
                                            try {
                                                val result = NativeApi.completeRegistration(
                                                    email = email,
                                                    firstName = firstName,
                                                    lastName = lastName,
                                                    username = username
                                                )

                                                val token = result.optString("token")
                                                val user = result.optJSONObject("user")
                                                    ?: throw Exception("Сервер не вернул профиль")

                                                if (token.isBlank()) {
                                                    throw Exception("Сервер не вернул токен")
                                                }

                                                NativeApi.saveSession(context, token, user)
                                                NativeSocket.connect(token)
                                                authMessage = ""
                                                page = Page.CHATS
                                            } catch (e: Exception) {
                                                authMessage = e.message ?: "Не удалось создать аккаунт"
                                            } finally {
                                                isAuthenticating = false
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                )

                Page.CHATS -> ChatListScreen(
                    token = NativeApi.token(context),
                    onOpenChat = { id, title, userId ->
                        activeChatId = id
                        activeChatTitle = title
                        activeChatUserId = userId
                        page = Page.CHAT
                    },
                    onNewChat = { page = Page.CONTACTS }
                )

                Page.CONTACTS -> ContactsSearchScreen(
                    token = NativeApi.token(context),
                    onBack = { page = Page.CHATS },
                    onOpenChat = { id, title, userId ->
                        activeChatId = id
                        activeChatTitle = title
                        activeChatUserId = userId
                        page = Page.CHAT
                    }
                )

                Page.CHAT -> ConversationScreen(
                    token = NativeApi.token(context),
                    chatId = activeChatId,
                    title = activeChatTitle,
                    currentUserId = NativeApi.userId(context),
                    onBack = { page = Page.CHATS }
                )

                Page.CALLS -> MainContent(
                    title = "Звонки",
                    subtitle = "Голосовые и видеозвонки",
                    search = "",
                    onSearch = {},
                    action = "＋",
                    onAction = { page = Page.CONTACTS },
                    emptyTitle = "История звонков пуста",
                    emptyText = "Здесь будут отображаться входящие, исходящие и пропущенные звонки.",
                    extra = {
                        ActionRow("Проверить доступ к камере и микрофону", "☎") {
                            requestCallPermissions()
                        }
                    }
                )

                Page.PROFILE -> ProfileScreen(
                    onSettings = { page = Page.SETTINGS },
                    onEdit = { authMessage = "Редактирование профиля подключим к API" }
                )

                Page.SESSIONS -> SessionsScreen(
                    onBack = { page = Page.SETTINGS }
                )

                Page.SETTINGS -> SettingsScreen(
                    notifications = notifications,
                    onNotifications = { notifications = it },
                    sounds = sounds,
                    onSounds = { sounds = it },
                    animations = animations,
                    onAnimations = { animations = it },
                    onBack = { page = Page.PROFILE },
                    onSessions = {
                        page = Page.SESSIONS
                    },
                    onPrivacy = {
                        authMessage = "Настройки конфиденциальности добавим отдельно"
                    }
                )
            }
        }

        if (isMain && page != Page.SETTINGS && page != Page.SESSIONS && page != Page.CHAT) {
            BottomNavigation(
                selected = page,
                onSelect = { page = it },
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .navigationBarsPadding()
                    .padding(bottom = 12.dp)
            )
        }

        if (authMessage.isNotBlank() && isMain) {
            Surface(
                modifier = Modifier
                    .align(Alignment.TopCenter)
                    .padding(top = 42.dp, start = 20.dp, end = 20.dp),
                color = RevOxColors.SurfaceElevated,
                shape = RoundedCornerShape(16.dp),
                border = BorderStroke(1.dp, RevOxColors.Border)
            ) {
                Text(
                    authMessage,
                    color = RevOxColors.Primary,
                    fontSize = 12.sp,
                    modifier = Modifier.padding(14.dp)
                )
            }
        }
    }
}

@Composable
private fun AuthScreen(
    email: String,
    onEmail: (String) -> Unit,
    password: String,
    onPassword: (String) -> Unit,
    passwordVisible: Boolean,
    onPasswordVisible: () -> Unit,
    register: Boolean,
    onRegister: () -> Unit,
    message: String,
    onSubmit: () -> Unit,
    loading: Boolean
) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .imePadding()
            .padding(horizontal = 26.dp),
        horizontalAlignment = Alignment.Start,
        verticalArrangement = Arrangement.Center
    ) {
        Box(
            modifier = Modifier
                .size(66.dp)
                .clip(RoundedCornerShape(22.dp))
                .background(RevOxColors.SurfaceElevated),
            contentAlignment = Alignment.Center
        ) {
            Text("R", color = RevOxColors.Accent, fontSize = 36.sp)
        }

        Spacer(Modifier.height(32.dp))

        Text(
            if (register) "Создать аккаунт" else "С возвращением",
            color = RevOxColors.Primary,
            fontSize = 30.sp,
            fontWeight = FontWeight.SemiBold
        )

        Spacer(Modifier.height(8.dp))

        Text(
            "Общение без лишнего.",
            color = RevOxColors.Secondary,
            fontSize = 14.sp
        )

        Spacer(Modifier.height(34.dp))

        Text("Электронная почта", color = RevOxColors.Secondary, fontSize = 12.sp)
        Spacer(Modifier.height(8.dp))
        OutlinedTextField(
            value = email,
            onValueChange = onEmail,
            modifier = Modifier.fillMaxWidth(),
            placeholder = { Text("name@example.com") },
            singleLine = true,
            shape = RoundedCornerShape(16.dp),
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email),
            colors = fieldColors()
        )

        Spacer(Modifier.height(18.dp))

        Text("Пароль", color = RevOxColors.Secondary, fontSize = 12.sp)
        Spacer(Modifier.height(8.dp))
        OutlinedTextField(
            value = password,
            onValueChange = onPassword,
            modifier = Modifier.fillMaxWidth(),
            placeholder = { Text("Минимум 8 символов") },
            singleLine = true,
            shape = RoundedCornerShape(16.dp),
            visualTransformation = if (passwordVisible) {
                VisualTransformation.None
            } else {
                PasswordVisualTransformation()
            },
            trailingIcon = {
                TextButton(onClick = onPasswordVisible) {
                    Text(
                        if (passwordVisible) "Скрыть" else "Показать",
                        color = RevOxColors.Accent,
                        fontSize = 11.sp
                    )
                }
            },
            colors = fieldColors()
        )

        if (message.isNotBlank()) {
            Spacer(Modifier.height(12.dp))
            Text(message, color = RevOxColors.Accent, fontSize = 12.sp)
        }

        Spacer(Modifier.height(24.dp))

        Button(
            onClick = onSubmit,
            enabled = !loading,
            modifier = Modifier
                .fillMaxWidth()
                .height(54.dp),
            shape = RoundedCornerShape(16.dp),
            colors = ButtonDefaults.buttonColors(
                containerColor = RevOxColors.Accent,
                contentColor = RevOxColors.Background
            )
        ) {
            Text(
                if (loading) "Входим..." else if (register) "Продолжить регистрацию" else "Войти",
                fontWeight = FontWeight.SemiBold
            )
        }

        Spacer(Modifier.height(8.dp))

        TextButton(
            onClick = onRegister,
            modifier = Modifier.fillMaxWidth()
        ) {
            Text(
                if (register) "Уже есть аккаунт? Войти"
                else "Создать новый аккаунт",
                color = RevOxColors.Secondary
            )
        }

        Spacer(Modifier.height(12.dp))

        Spacer(Modifier.height(24.dp))

        Text(
            "RevOx · A new minimalist color palette.",
            color = RevOxColors.Muted,
            fontSize = 11.sp
        )
    }
}

@Composable
private fun MainContent(
    title: String,
    subtitle: String,
    search: String,
    onSearch: (String) -> Unit,
    action: String,
    onAction: () -> Unit,
    emptyTitle: String,
    emptyText: String,
    extra: (@Composable ColumnScope.() -> Unit)? = null
) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .statusBarsPadding()
            .padding(horizontal = 20.dp)
            .padding(top = 18.dp, bottom = 112.dp)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text(title, color = RevOxColors.Primary, fontSize = 27.sp, fontWeight = FontWeight.SemiBold)
                Spacer(Modifier.height(4.dp))
                Text(subtitle, color = RevOxColors.Secondary, fontSize = 12.sp)
            }
            Surface(
                onClick = onAction,
                shape = CircleShape,
                color = RevOxColors.SurfaceElevated
            ) {
                Box(Modifier.size(46.dp), contentAlignment = Alignment.Center) {
                    Text(action, color = RevOxColors.Accent, fontSize = 25.sp)
                }
            }
        }

        Spacer(Modifier.height(24.dp))

        if (search.isNotEmpty() || title != "Звонки") {
            OutlinedTextField(
                value = search,
                onValueChange = onSearch,
                modifier = Modifier.fillMaxWidth(),
                placeholder = { Text("Поиск") },
                leadingIcon = {
                    Text("⌕", color = RevOxColors.Secondary, fontSize = 22.sp)
                },
                singleLine = true,
                shape = RoundedCornerShape(17.dp),
                colors = fieldColors()
            )
        }

        Spacer(Modifier.height(22.dp))

        Box(
            modifier = Modifier
                .fillMaxWidth()
                .weight(1f),
            contentAlignment = Alignment.Center
        ) {
            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                Box(
                    modifier = Modifier
                        .size(76.dp)
                        .clip(RoundedCornerShape(25.dp))
                        .background(RevOxColors.Surface),
                    contentAlignment = Alignment.Center
                ) {
                    Text(
                        when (title) {
                            "Сообщения" -> "✉"
                            "Контакты" -> "♙"
                            else -> "☎"
                        },
                        color = RevOxColors.Accent,
                        fontSize = 30.sp
                    )
                }
                Spacer(Modifier.height(20.dp))
                Text(emptyTitle, color = RevOxColors.Primary, fontSize = 17.sp, fontWeight = FontWeight.Medium)
                Spacer(Modifier.height(8.dp))
                Text(
                    emptyText,
                    color = RevOxColors.Secondary,
                    fontSize = 13.sp,
                    lineHeight = 19.sp
                )
                if (extra != null) {
                    Spacer(Modifier.height(24.dp))
                    extra()
                }
            }
        }
    }
}

@Composable
private fun ActionRow(
    title: String,
    symbol: String,
    onClick: () -> Unit
) {
    Surface(
        onClick = onClick,
        color = RevOxColors.Surface,
        shape = RoundedCornerShape(16.dp),
        border = BorderStroke(1.dp, RevOxColors.Border)
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(16.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text(symbol, color = RevOxColors.Accent, fontSize = 20.sp)
            Spacer(Modifier.width(12.dp))
            Text(title, color = RevOxColors.Primary, fontSize = 13.sp)
            Spacer(Modifier.weight(1f))
            Text("›", color = RevOxColors.Secondary, fontSize = 22.sp)
        }
    }
}

@Composable
private fun ProfileScreen(
    onSettings: () -> Unit,
    onEdit: () -> Unit
) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .statusBarsPadding()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 20.dp)
            .padding(top = 24.dp, bottom = 120.dp)
    ) {
        Text("Профиль", color = RevOxColors.Primary, fontSize = 27.sp, fontWeight = FontWeight.SemiBold)

        Spacer(Modifier.height(30.dp))

        Box(
            modifier = Modifier
                .size(88.dp)
                .clip(CircleShape)
                .background(RevOxColors.SurfaceElevated),
            contentAlignment = Alignment.Center
        ) {
            Text("R", color = RevOxColors.Accent, fontSize = 38.sp)
        }

        Spacer(Modifier.height(18.dp))
        Text("Ваш профиль", color = RevOxColors.Primary, fontSize = 21.sp, fontWeight = FontWeight.Medium)
        Spacer(Modifier.height(5.dp))
        Text("Данные аккаунта появятся после входа", color = RevOxColors.Secondary, fontSize = 12.sp)

        Spacer(Modifier.height(26.dp))

        ActionRow("Редактировать профиль", "✎", onEdit)
        Spacer(Modifier.height(10.dp))
        ActionRow("Настройки", "⚙", onSettings)
        Spacer(Modifier.height(10.dp))
        ActionRow("Конфиденциальность", "◇", onSettings)
        Spacer(Modifier.height(10.dp))
        ActionRow("Устройства и сессии", "▣", onSettings)
    }
}

@Composable
private fun SettingsScreen(
    notifications: Boolean,
    onNotifications: (Boolean) -> Unit,
    sounds: Boolean,
    onSounds: (Boolean) -> Unit,
    animations: Boolean,
    onAnimations: (Boolean) -> Unit,
    onBack: () -> Unit,
    onSessions: () -> Unit,
    onPrivacy: () -> Unit
) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .statusBarsPadding()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 20.dp)
            .padding(top = 20.dp, bottom = 30.dp)
    ) {
        TextButton(onClick = onBack) {
            Text("‹  Назад", color = RevOxColors.Accent)
        }

        Text("Настройки", color = RevOxColors.Primary, fontSize = 28.sp, fontWeight = FontWeight.SemiBold)
        Spacer(Modifier.height(25.dp))

        Text("УВЕДОМЛЕНИЯ", color = RevOxColors.Muted, fontSize = 11.sp)
        Spacer(Modifier.height(10.dp))
        SettingSwitch("Уведомления", notifications, onNotifications)
        SettingSwitch("Звуки", sounds, onSounds)

        Spacer(Modifier.height(24.dp))
        Text("ВНЕШНИЙ ВИД", color = RevOxColors.Muted, fontSize = 11.sp)
        Spacer(Modifier.height(10.dp))
        SettingSwitch("Плавные анимации", animations, onAnimations)
        Spacer(Modifier.height(24.dp))

        Text("АККАУНТ И БЕЗОПАСНОСТЬ", color = RevOxColors.Muted, fontSize = 11.sp)
        Spacer(Modifier.height(10.dp))
        ActionRow("Устройства и сессии", "▣", onSessions)
        Spacer(Modifier.height(10.dp))
        ActionRow("Конфиденциальность", "◇", onPrivacy)
        Spacer(Modifier.height(10.dp))
        ActionRow("Безопасность", "⌑", onPrivacy)

        Spacer(Modifier.height(25.dp))
        Text("RevOx · 2.5.2", color = RevOxColors.Muted, fontSize = 11.sp)
    }
}

@Composable
private fun SettingSwitch(
    title: String,
    checked: Boolean,
    onChecked: (Boolean) -> Unit
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 9.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(title, color = RevOxColors.Primary, fontSize = 14.sp, modifier = Modifier.weight(1f))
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

@Composable
private fun BottomNavigation(
    selected: Page,
    onSelect: (Page) -> Unit,
    modifier: Modifier = Modifier
) {
    val items = listOf(
        Triple(Page.CHATS, "▤", "Чаты"),
        Triple(Page.CONTACTS, "♙", "Контакты"),
        Triple(Page.CALLS, "☎", "Звонки"),
        Triple(Page.PROFILE, "●", "Профиль")
    )

    Surface(
        modifier = modifier
            .padding(horizontal = 22.dp)
            .fillMaxWidth()
            .height(72.dp),
        shape = RoundedCornerShape(27.dp),
        color = Color(0xE6222429),
        border = BorderStroke(1.dp, Color(0x24FFFFFF)),
        shadowElevation = 18.dp
    ) {
        Row(
            modifier = Modifier
                .fillMaxSize()
                .padding(horizontal = 8.dp, vertical = 7.dp),
            horizontalArrangement = Arrangement.SpaceEvenly,
            verticalAlignment = Alignment.CenterVertically
        ) {
            items.forEach { (page, icon, label) ->
                val active = selected == page
                Column(
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxHeight()
                        .clip(RoundedCornerShape(19.dp))
                        .background(
                            if (active) Color(0x24B8A0FF)
                            else Color.Transparent
                        )
                        .clickable { onSelect(page) },
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.Center
                ) {
                    Text(
                        icon,
                        color = if (active) RevOxColors.Accent else RevOxColors.Secondary,
                        fontSize = 19.sp
                    )
                    Spacer(Modifier.height(3.dp))
                    Text(
                        label,
                        color = if (active) RevOxColors.Accent else RevOxColors.Secondary,
                        fontSize = 9.sp,
                        fontWeight = if (active) FontWeight.SemiBold else FontWeight.Normal
                    )
                }
            }
        }
    }
}

@Composable
private fun fieldColors() = OutlinedTextFieldDefaults.colors(
    focusedBorderColor = RevOxColors.Accent,
    unfocusedBorderColor = RevOxColors.Border,
    focusedTextColor = RevOxColors.Primary,
    unfocusedTextColor = RevOxColors.Primary,
    cursorColor = RevOxColors.Accent,
    focusedPlaceholderColor = RevOxColors.Muted,
    unfocusedPlaceholderColor = RevOxColors.Muted,
    focusedContainerColor = RevOxColors.Surface,
    unfocusedContainerColor = RevOxColors.Surface
)
