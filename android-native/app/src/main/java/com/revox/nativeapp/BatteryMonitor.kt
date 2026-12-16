package com.revox.nativeapp

import android.Manifest
import android.app.*
import android.content.*
import android.content.pm.PackageManager
import android.os.BatteryManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import kotlinx.coroutines.*
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

class BatteryMonitor(private val context: Context) {
    private val mutablePercent =
        MutableStateFlow(readBatteryPercent())

    val percent: StateFlow<Int> = mutablePercent.asStateFlow()

    private var registered = false
    private var warnedThisDischarge = false

    private val receiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            if (intent?.action != Intent.ACTION_BATTERY_CHANGED) return

            val level = intent.getIntExtra(BatteryManager.EXTRA_LEVEL, -1)
            val scale = intent.getIntExtra(BatteryManager.EXTRA_SCALE, 100)

            if (level < 0 || scale <= 0) return

            val value = level * 100 / scale
            mutablePercent.value = value

            if (value >= 25) warnedThisDischarge = false

            if (value < 20 && !warnedThisDischarge) {
                warnedThisDischarge = true
                showNotification()
            }
        }
    }

    fun start() {
        if (registered) return

        val filter = IntentFilter(Intent.ACTION_BATTERY_CHANGED)

        val sticky = if (Build.VERSION.SDK_INT >= 33) {
            context.registerReceiver(
                receiver,
                filter,
                Context.RECEIVER_NOT_EXPORTED
            )
        } else {
            @Suppress("DEPRECATION")
            context.registerReceiver(receiver, filter)
        }

        registered = true

        sticky?.let {
            val level = it.getIntExtra(BatteryManager.EXTRA_LEVEL, -1)
            val scale = it.getIntExtra(BatteryManager.EXTRA_SCALE, 100)
            if (level >= 0 && scale > 0) {
                mutablePercent.value = level * 100 / scale
            }
        }

        if (mutablePercent.value < 20 && !warnedThisDischarge) {
            warnedThisDischarge = true
            showNotification()
        }
    }

    fun stop() {
        if (!registered) return
        try {
            context.unregisterReceiver(receiver)
        } catch (_: Exception) {
        }
        registered = false
    }

    private fun showNotification() {
        if (Build.VERSION.SDK_INT >= 33 &&
            ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.POST_NOTIFICATIONS
            ) != PackageManager.PERMISSION_GRANTED
        ) return

        val manager =
            context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

        if (Build.VERSION.SDK_INT >= 26) {
            manager.createNotificationChannel(
                NotificationChannel(
                    CHANNEL_ID,
                    "Состояние батареи",
                    NotificationManager.IMPORTANCE_DEFAULT
                )
            )
        }

        val actionIntent = Intent(
            context,
            EnableBatterySaverReceiver::class.java
        ).setAction(EnableBatterySaverReceiver.ACTION_ENABLE)

        val actionPendingIntent = PendingIntent.getBroadcast(
            context,
            702,
            actionIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val launchIntent =
            context.packageManager.getLaunchIntentForPackage(context.packageName)

        val contentPendingIntent = launchIntent?.let {
            PendingIntent.getActivity(
                context,
                703,
                it,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
        }

        val notification = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_lock_idle_low_battery)
            .setContentTitle("Низкий заряд батареи")
            .setContentText(
                "Осталось ${mutablePercent.value}%. Включить экономию RevOx?"
            )
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .setAutoCancel(true)
            .addAction(0, "Включить экономию", actionPendingIntent)
            .apply {
                if (contentPendingIntent != null) {
                    setContentIntent(contentPendingIntent)
                }
            }
            .build()

        NotificationManagerCompat.from(context).notify(
            NOTIFICATION_ID,
            notification
        )
    }

    private fun readBatteryPercent(): Int {
        val manager =
            context.getSystemService(Context.BATTERY_SERVICE) as BatteryManager

        return manager.getIntProperty(
            BatteryManager.BATTERY_PROPERTY_CAPACITY
        ).takeIf { it in 0..100 } ?: 100
    }

    companion object {
        private const val CHANNEL_ID = "revox_battery"
        private const val NOTIFICATION_ID = 702
    }
}

class EnableBatterySaverReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        if (intent?.action != ACTION_ENABLE) return

        val pending = goAsync()

        CoroutineScope(Dispatchers.IO).launch {
            try {
                RevOxPreferences.setBatterySaver(context, true)
                RevOxPreferences.setDataSaver(context, true)
            } finally {
                pending.finish()
            }
        }
    }

    companion object {
        const val ACTION_ENABLE =
            "com.revox.nativeapp.ENABLE_BATTERY_SAVER"
    }
}
