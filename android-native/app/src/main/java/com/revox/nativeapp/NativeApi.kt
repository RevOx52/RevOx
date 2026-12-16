package com.revox.nativeapp

import android.content.Context
import org.json.JSONObject
import org.json.JSONArray
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.net.HttpURLConnection
import java.net.URL
import java.io.OutputStreamWriter
import java.net.URLEncoder

object NativeApi {
    private const val BASE = ServerConfig.BASE_URL
    private const val PREFS = "revox_session"

    fun token(context: Context): String =
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .getString("token", "") ?: ""

    fun saveSession(context: Context, token: String, user: JSONObject) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
            .putString("token", token)
            .putString("user", user.toString())
            .putString("user_id", user.optString("id"))
            .putString("email", user.optString("email"))
            .putString("name", user.optString("first_name"))
            .putString("username", user.optString("username"))
            .apply()
    }

    fun clearSession(context: Context) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit()
            .clear()
            .apply()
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
                connection.setRequestProperty(
                    "Authorization",
                    "Bearer $authToken"
                )
            }

            if (body != null) {
                connection.doOutput = true
                OutputStreamWriter(
                    connection.outputStream,
                    Charsets.UTF_8
                ).use {
                    it.write(body.toString())
                }
            }

            val code = connection.responseCode
            val stream = if (code in 200..299) {
                connection.inputStream
            } else {
                connection.errorStream
            }

            val response = stream
                ?.bufferedReader()
                ?.use { it.readText() }
                .orEmpty()

            val json = JSONObject(response.ifBlank { "{}" })

            if (code !in 200..299 || !json.optBoolean("success", true)) {
                throw Exception(
                    json.optString("message").ifBlank {
                        "Ошибка сервера ($code)"
                    }
                )
            }

            json
        } finally {
            connection.disconnect()
        }
    }

    suspend fun sendVerificationCode(email: String): JSONObject =
        request(
            "/api/auth/register",
            "POST",
            JSONObject().put("email", email.trim())
        )

    suspend fun verifyCode(
        email: String,
        code: String
    ): JSONObject =
        request(
            "/api/auth/verify",
            "POST",
            JSONObject()
                .put("email", email.trim())
                .put("code", code.trim())
        )

    suspend fun completeRegistration(
        email: String,
        firstName: String,
        lastName: String,
        username: String
    ): JSONObject =
        request(
            "/api/auth/complete-registration",
            "POST",
            JSONObject()
                .put("email", email.trim())
                .put("firstName", firstName.trim())
                .put("lastName", lastName.trim())
                .put("username", username.trim())
        )

    suspend fun loadChats(token: String): JSONArray =
        request("/api/chats/", authToken = token)
            .optJSONArray("chats") ?: JSONArray()

    suspend fun searchUsers(
        token: String,
        query: String
    ): JSONArray =
        request(
            "/api/user/search?q=${URLEncoder.encode(query, "UTF-8")}",
            authToken = token
        ).optJSONArray("users") ?: JSONArray()

    suspend fun createChat(
        token: String,
        userId: Int
    ): JSONObject =
        request(
            "/api/chats/create",
            "POST",
            JSONObject().put("userId", userId),
            token
        )

    suspend fun loadMessages(
        token: String,
        chatId: Int
    ): JSONArray =
        request(
            "/api/messages/$chatId",
            authToken = token
        ).optJSONArray("messages") ?: JSONArray()

    suspend fun sendMessage(
        token: String,
        chatId: Int,
        text: String
    ): JSONObject =
        request(
            "/api/messages/send",
            "POST",
            JSONObject()
                .put("chatId", chatId)
                .put("text", text),
            token
        )
}
