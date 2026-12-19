package com.revox.messenger

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage

class RevOxMessagingService : FirebaseMessagingService() {

    override fun onNewToken(token: String) {
        super.onNewToken(token)
        getSharedPreferences("revox_session", Context.MODE_PRIVATE)
            .edit()
            .putString("fcm_token", token)
            .apply()

        NativeApi.registerPushToken(this, token)
    }

    override fun onMessageReceived(message: RemoteMessage) {
        super.onMessageReceived(message)

        val data = message.data
        val isCall = data["type"] == "incoming_call"

        val title = if (isCall) {
            message.notification?.title
                ?: if (data["video"] == "true") "Входящий видеозвонок"
                else "Входящий аудиозвонок"
        } else {
            message.notification?.title ?: "RevOx"
        }

        val body = message.notification?.body
            ?: data["body"]
            ?: if (isCall) {
                "Вызов от пользователя: ${data["fromUserName"].orEmpty()}"
            } else {
                "Новое уведомление"
            }

        // На переднем плане входящий вызов показывает само приложение.
        // В фоне показываем системное уведомление из FCM.
        if (isCall && MainActivity.isForeground) return

        showNotification(title, body, data, isCall)
    }

    private fun showNotification(
        title: String,
        body: String,
        data: Map<String, String>,
        isCall: Boolean
    ) {
        val channelId = if (isCall) "revox_calls" else "revox_messages"
        createChannel(channelId, isCall)

        val intent = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
            if (isCall) {
                putExtra("callId", data["callId"])
                putExtra("chatId", data["chatId"])
                putExtra("fromUserId", data["fromUserId"])
                putExtra("fromUserName", data["fromUserName"])
                putExtra("video", data["video"])
            } else {
                putExtra("chatId", data["chatId"])
            }
        }

        val pendingIntent = PendingIntent.getActivity(
            this,
            if (isCall) 701 else 702,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val icon = applicationInfo.icon
        val notification = NotificationCompat.Builder(this, channelId)
            .setSmallIcon(icon)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setContentIntent(pendingIntent)
            .setAutoCancel(true)
            .setPriority(
                if (isCall) NotificationCompat.PRIORITY_MAX
                else NotificationCompat.PRIORITY_DEFAULT
            )
            .setCategory(
                if (isCall) NotificationCompat.CATEGORY_CALL
                else NotificationCompat.CATEGORY_MESSAGE
            )
            .setTimeoutAfter(if (isCall) 45000L else 0L)
            .build()

        try {
            NotificationManagerCompat.from(this)
                .notify(if (isCall) 701 else 702, notification)
        } catch (error: SecurityException) {
            android.util.Log.w("RevOx", "Notification permission is unavailable")
        }
    }

    private fun createChannel(id: String, isCall: Boolean) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return

        val importance = if (isCall) {
            NotificationManager.IMPORTANCE_HIGH
        } else {
            NotificationManager.IMPORTANCE_DEFAULT
        }

        val channel = NotificationChannel(
            id,
            if (isCall) "Входящие звонки" else "Сообщения",
            importance
        ).apply {
            description = if (isCall) {
                "Уведомления о входящих аудио- и видеозвонках"
            } else {
                "Уведомления о новых сообщениях"
            }
        }

        getSystemService(NotificationManager::class.java)
            .createNotificationChannel(channel)
    }
}
