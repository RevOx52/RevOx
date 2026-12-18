package com.revox.messenger


import com.revox.messenger.ui.theme.RevOxColors
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.Alignment
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

private const val SESSION_API = ServerConfig.BASE_URL

private data class DeviceSession(
    val id: String,
    val ip: String,
    val device: String,
    val appVersion: String,
    val osVersion: String,
    val isCurrent: Boolean
)

private suspend fun sessionRequest(
    path: String,
    token: String,
    method: String = "GET"
): JSONObject = withContext(Dispatchers.IO) {
    val connection = URL("$SESSION_API$path").openConnection() as HttpURLConnection

    try {
        connection.requestMethod = method
        connection.connectTimeout = 15000
        connection.readTimeout = 15000
        connection.setRequestProperty("Authorization", "Bearer $token")
        connection.setRequestProperty("Accept", "application/json")

        val code = connection.responseCode
        val stream = if (code in 200..299) {
            connection.inputStream
        } else {
            connection.errorStream
        }

        val body = stream?.bufferedReader()?.use { it.readText() }.orEmpty()
        val json = JSONObject(body.ifBlank { "{}" })

        if (code !in 200..299 || json.optBoolean("success", true).not()) {
            throw Exception(json.optString("message").ifBlank { "Ошибка сервера: $code" })
        }

        json
    } finally {
        connection.disconnect()
    }
}

private fun parseSession(json: JSONObject): DeviceSession {
    val userAgent = json.optString("user_agent")
    val deviceRaw = json.optString("device_name")
    val match = Regex(
        """RevOx/([^\s]+)\s+\(Android\s+([^;]+);\s*([^)]+)\)"""
    ).find(userAgent)

    return DeviceSession(
        id = json.optString("id"),
        ip = json.optString("ip_address").ifBlank { "Не определён" },
        device = match?.groupValues?.get(3)?.trim()
            ?: deviceRaw.ifBlank { "Неизвестное устройство" },
        appVersion = match?.groupValues?.get(1) ?: "—",
        osVersion = match?.groupValues?.get(2)?.let { "Android $it" } ?: "—",
        isCurrent = json.optBoolean("is_current")
    )
}

@Composable
fun SessionsScreen(onBack: () -> Unit) {
    val context = LocalContext.current
    val token = remember {
        context.getSharedPreferences("revox_session", 0)
            .getString("token", "").orEmpty()
    }

    val scope = rememberCoroutineScope()
    var sessions by remember { mutableStateOf<List<DeviceSession>>(emptyList()) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf("") }
    var showRevokeOthersDialog by remember { mutableStateOf(false) }
    var revokingOthers by remember { mutableStateOf(false) }

    fun loadSessions() {
        scope.launch {
            loading = true
            error = ""

            try {
                if (token.isBlank()) {
                    throw Exception("Не найдена авторизованная сессия. Сначала войдите в аккаунт.")
                }

                val response = sessionRequest("/api/sessions", token)
                val array = response.optJSONArray("sessions")
                sessions = (0 until (array?.length() ?: 0)).mapNotNull {
                    array?.optJSONObject(it)?.let(::parseSession)
                }
            } catch (e: Exception) {
                error = e.message ?: "Не удалось загрузить сессии"
            } finally {
                loading = false
            }
        }
    }

    LaunchedEffect(Unit) {
        loadSessions()
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(RevOxColors.Background)
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 20.dp)
            .padding(top = 24.dp, bottom = 40.dp)
    ) {
        TextButton(onClick = onBack) {
            Text("‹  Настройки", color = RevOxColors.Accent)
        }

        Text(
            "Устройства и сессии",
            color = RevOxColors.Primary,
            fontSize = 25.sp
        )

        Spacer(Modifier.height(8.dp))

        Text(
            "Устройства, на которых выполнен вход в RevOx.",
            color = RevOxColors.Secondary,
            fontSize = 13.sp
        )

        if (sessions.any { !it.isCurrent } && !loading && error.isBlank()) {
            OutlinedButton(
                onClick = { showRevokeOthersDialog = true },
                enabled = !revokingOthers,
                modifier = Modifier.fillMaxWidth(),
                border = BorderStroke(1.dp, RevOxColors.Error)
            ) {
                Text(
                    "Завершить все другие сеансы",
                    color = RevOxColors.Error
                )
            }
            Spacer(Modifier.height(14.dp))
        }

        Spacer(Modifier.height(22.dp))

        if (loading) {
            CircularProgressIndicator(color = RevOxColors.Accent)
        }

        if (error.isNotBlank()) {
            Text(error, color = RevOxColors.Error, fontSize = 13.sp)
            Spacer(Modifier.height(12.dp))
            OutlinedButton(onClick = { loadSessions() }) {
                Text("Повторить", color = RevOxColors.Primary)
            }
        }

        if (!loading && error.isBlank() && sessions.isEmpty()) {
            Text(
                "Активных сессий не найдено.",
                color = RevOxColors.Secondary,
                fontSize = 14.sp
            )
        }

        sessions.forEach { session ->
            Surface(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(bottom = 12.dp),
                color = RevOxColors.Surface,
                shape = RoundedCornerShape(18.dp),
                border = BorderStroke(1.dp, RevOxColors.Border)
            ) {
                Column(Modifier.padding(17.dp)) {
                    Text(
                        session.device,
                        color = RevOxColors.Primary,
                        fontSize = 16.sp
                    )

                    if (session.isCurrent) {
                        Spacer(Modifier.height(8.dp))
                        Surface(
                            color = RevOxColors.Accent.copy(alpha = 0.12f),
                            shape = RoundedCornerShape(10.dp)
                        ) {
                            Text(
                                "Это устройство · текущий сеанс",
                                color = RevOxColors.Accent,
                                fontSize = 12.sp,
                                modifier = Modifier.padding(
                                    horizontal = 10.dp,
                                    vertical = 7.dp
                                )
                            )
                        }
                    }

                    Spacer(Modifier.height(14.dp))

                    SessionInfo("IP-адрес", session.ip)
                    SessionInfo("Версия приложения", session.appVersion)
                    SessionInfo("Операционная система", session.osVersion)

                    Spacer(Modifier.height(14.dp))

                    if (!session.isCurrent) {
                        OutlinedButton(
                            onClick = {
                                scope.launch {
                                    try {
                                        sessionRequest(
                                            "/api/sessions/${session.id}",
                                            token,
                                            "DELETE"
                                        )
                                        sessions = sessions.filterNot {
                                            it.id == session.id
                                        }
                                    } catch (e: Exception) {
                                        error = e.message ?: "Не удалось завершить сессию"
                                    }
                                }
                            },
                            border = BorderStroke(1.dp, RevOxColors.Error)
                        ) {
                            Text("Завершить сеанс", color = RevOxColors.Error)
                        }
                    }
                }
            }
        }

        Spacer(Modifier.height(12.dp))

        TextButton(onClick = { loadSessions() }) {
            Text("Обновить список", color = RevOxColors.Accent)
        }

        if (showRevokeOthersDialog) {
            AlertDialog(
                onDismissRequest = {
                    if (!revokingOthers) showRevokeOthersDialog = false
                },
                title = {
                    Text("Завершить другие сеансы?")
                },
                text = {
                    Text("На остальных устройствах потребуется войти в RevOx заново. Текущий телефон останется подключён.")
                },
                confirmButton = {
                    TextButton(
                        enabled = !revokingOthers,
                        onClick = {
                            scope.launch {
                                revokingOthers = true
                                try {
                                    sessionRequest(
                                        "/api/sessions/others",
                                        token,
                                        "DELETE"
                                    )
                                    sessions = sessions.filter { it.isCurrent }
                                    showRevokeOthersDialog = false
                                } catch (e: Exception) {
                                    error = e.message ?: "Не удалось завершить сеансы"
                                    showRevokeOthersDialog = false
                                } finally {
                                    revokingOthers = false
                                }
                            }
                        }
                    ) {
                        Text(
                            if (revokingOthers) "Завершаем..." else "Завершить",
                            color = RevOxColors.Error
                        )
                    }
                },
                dismissButton = {
                    TextButton(
                        enabled = !revokingOthers,
                        onClick = { showRevokeOthersDialog = false }
                    ) {
                        Text("Отмена")
                    }
                }
            )
        }
    }
}

@Composable
private fun SessionInfo(label: String, value: String) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 5.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(
            label,
            color = RevOxColors.Secondary,
            fontSize = 12.sp,
            modifier = Modifier.weight(1f)
        )
        Text(
            value,
            color = RevOxColors.Primary,
            fontSize = 12.sp
        )
    }
}
