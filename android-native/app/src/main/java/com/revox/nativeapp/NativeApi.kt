package com.revox.nativeapp

import android.content.Context
import com.google.firebase.messaging.FirebaseMessaging
import org.json.JSONObject
import org.json.JSONArray
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.net.HttpURLConnection
import java.net.URL
import java.io.OutputStreamWriter
import java.io.DataOutputStream
import java.io.File
import java.net.URLEncoder

class NativeApiException(val statusCode: Int, message: String) : Exception(message)

object NativeApi {
    private const val BASE = ServerConfig.BASE_URL
    private const val PREFS = "revox_session"

    fun token(context: Context): String =
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .getString("token", "") ?: ""

    fun userId(context: Context): Int =
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .getString("user_id", "0")?.toIntOrNull() ?: 0

    fun saveSession(context: Context, token: String, user: JSONObject) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
            .putString("token", token)
            .putString("user", user.toString())
            .putString("user_id", user.optString("id"))
            .putString("email", user.optString("email"))
            .putString("name", user.optString("first_name"))
            .putString("username", user.optString("username"))
            .apply()

        syncPushToken(context)
    }

    fun syncPushToken(context: Context) {
        val saved = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .getString("fcm_token", null)

        if (!saved.isNullOrBlank()) {
            registerPushToken(context, saved)
            return
        }

        FirebaseMessaging.getInstance().token
            .addOnSuccessListener { pushToken ->
                if (pushToken.isNotBlank()) {
                    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                        .edit().putString("fcm_token", pushToken).apply()
                    registerPushToken(context, pushToken)
                }
            }
            .addOnFailureListener {
                android.util.Log.w("RevOx", "Could not obtain FCM token", it)
            }
    }

    fun registerPushToken(context: Context, pushToken: String) {
        if (pushToken.isBlank()) return

        val authToken = token(context)
        if (authToken.isBlank()) return

        Thread {
            var connection: HttpURLConnection? = null
            try {
                connection = URL("$BASE/api/user/push-token")
                    .openConnection() as HttpURLConnection
                connection.requestMethod = "POST"
                connection.connectTimeout = 15000
                connection.readTimeout = 15000
                connection.doOutput = true
                connection.setRequestProperty("Authorization", "Bearer $authToken")
                connection.setRequestProperty("Content-Type", "application/json")
                connection.outputStream.use { output ->
                    output.write(
                        JSONObject().put("token", pushToken).toString()
                            .toByteArray(Charsets.UTF_8)
                    )
                }
                val status = connection.responseCode
                if (status !in 200..299) {
                    android.util.Log.w("RevOx", "FCM token registration failed: $status")
                }
            } catch (error: Exception) {
                android.util.Log.w("RevOx", "FCM token registration error", error)
            } finally {
                connection?.disconnect()
            }
        }.start()
    }

    fun clearSession(context: Context) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit().clear().apply()
    }

    private suspend fun request(
        path: String,
        method: String = "GET",
        body: JSONObject? = null,
        authToken: String? = null
    ): JSONObject = withContext(Dispatchers.IO) {
        val connection = URL("$BASE$path").openConnection() as HttpURLConnection
        try {
            connection.requestMethod = method
            connection.connectTimeout = 20000
            connection.readTimeout = 20000
            connection.setRequestProperty("Accept", "application/json")
            connection.setRequestProperty("Content-Type", "application/json")

            if (!authToken.isNullOrBlank()) {
                connection.setRequestProperty("Authorization", "Bearer $authToken")
            }

            if (body != null) {
                connection.doOutput = true
                OutputStreamWriter(connection.outputStream, Charsets.UTF_8).use {
                    it.write(body.toString())
                }
            }

            val code = connection.responseCode
            val stream = if (code in 200..299) connection.inputStream
                         else connection.errorStream
            val response = stream?.bufferedReader()?.use { it.readText() }.orEmpty()
            val json = JSONObject(response.ifBlank { "{}" })

            if (code !in 200..299 || !json.optBoolean("success", true)) {
                throw NativeApiException(code, json.optString("message").ifBlank {
                    "Ошибка сервера ($code)"
                })
            }
            json
        } finally {
            connection.disconnect()
        }
    }

    suspend fun loadMe(token: String): JSONObject =
        request("/api/user/me", authToken = token)
            .optJSONObject("user")
            ?: throw Exception("Сервер не вернул профиль")

    suspend fun googleSignIn(idToken: String, nonce: String) =
        request("/api/auth/google", "POST",
            JSONObject()
                .put("idToken", idToken)
                .put("nonce", nonce))

    suspend fun sendVerificationCode(email: String) =
        request("/api/auth/register", "POST",
            JSONObject().put("email", email.trim()))

    suspend fun verifyCode(email: String, code: String) =
        request("/api/auth/verify", "POST",
            JSONObject().put("email", email.trim()).put("code", code.trim()))

    suspend fun completeRegistration(
        email: String,
        firstName: String,
        lastName: String,
        username: String
    ) = request("/api/auth/complete-registration", "POST",
        JSONObject()
            .put("email", email.trim())
            .put("firstName", firstName.trim())
            .put("lastName", lastName.trim())
            .put("username", username.trim().lowercase()))

    suspend fun loadSettings(token: String): JSONObject =
        request("/api/settings", authToken = token)
            .optJSONObject("settings") ?: JSONObject()

    suspend fun saveSettings(token: String, settings: JSONObject): JSONObject =
        request(
            "/api/settings",
            "PUT",
            JSONObject().put("settings", settings),
            token
        ).optJSONObject("settings") ?: settings

    suspend fun loadChats(token: String): JSONArray =
        request("/api/chats/", authToken = token).optJSONArray("chats") ?: JSONArray()

    suspend fun searchUsers(token: String, query: String): JSONArray =
        request("/api/user/search?q=${URLEncoder.encode(query, "UTF-8")}",
            authToken = token).optJSONArray("users") ?: JSONArray()

    suspend fun createChat(token: String, userId: Int): JSONObject =
        request("/api/chats/create", "POST",
            JSONObject().put("userId", userId), token)

    suspend fun setChatPinned(
        token: String,
        chatId: Int,
        pinned: Boolean
    ): JSONObject =
        request(
            "/api/chats/$chatId/pin",
            "POST",
            JSONObject().put("pinned", pinned),
            token
        )

    suspend fun loadMessages(token: String, chatId: Int): JSONArray =
        request("/api/messages/$chatId", authToken = token)
            .optJSONArray("messages") ?: JSONArray()

    suspend fun sendMessage(token: String, chatId: Int, text: String): JSONObject =
        request("/api/messages/send", "POST",
            JSONObject().put("chatId", chatId).put("text", text), token)

    suspend fun markRead(token: String, chatId: Int, messageId: Int) =
        request("/api/messages/$chatId/read", "POST",
            JSONObject().put("upToMessageId", messageId), token)

    suspend fun loadIceServers(token: String): JSONArray =
        request("/api/calls/ice-servers", authToken = token)
            .optJSONArray("iceServers") ?: JSONArray()

    suspend fun sendVoice(token: String, chatId: Int, file: File): JSONObject =
        withContext(Dispatchers.IO) {
            val boundary = "RevOx-${System.currentTimeMillis()}"
            val connection = URL("$BASE/api/media/send")
                .openConnection() as HttpURLConnection
            try {
                connection.requestMethod = "POST"
                connection.connectTimeout = 30000
                connection.readTimeout = 60000
                connection.doOutput = true
                connection.setRequestProperty("Authorization", "Bearer $token")
                connection.setRequestProperty(
                    "Content-Type", "multipart/form-data; boundary=$boundary"
                )

                DataOutputStream(connection.outputStream).use { out ->
                    out.writeBytes("--$boundary\r\n")
                    out.writeBytes(
                        "Content-Disposition: form-data; name=\"chatId\"\r\n\r\n"
                    )
                    out.writeBytes("$chatId\r\n")

                    out.writeBytes("--$boundary\r\n")
                    out.writeBytes(
                        "Content-Disposition: form-data; name=\"file\"; filename=\"voice.m4a\"\r\n"
                    )
                    out.writeBytes("Content-Type: audio/mp4\r\n\r\n")
                    file.inputStream().use { input -> input.copyTo(out) }
                    out.writeBytes("\r\n--$boundary--\r\n")
                    out.flush()
                }

                val code = connection.responseCode
                val stream = if (code in 200..299) {
                    connection.inputStream
                } else {
                    connection.errorStream
                }
                val response = stream?.bufferedReader()?.use { it.readText() }.orEmpty()
                val json = JSONObject(response.ifBlank { "{}" })
                if (code !in 200..299 || !json.optBoolean("success", false)) {
                    throw Exception(
                        json.optString("message").ifBlank {
                            "Ошибка отправки голосового ($code)"
                        }
                    )
                }
                json
            } finally {
                connection.disconnect()
            }
        }

}
