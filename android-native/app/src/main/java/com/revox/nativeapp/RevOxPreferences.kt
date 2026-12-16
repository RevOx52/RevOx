package com.revox.nativeapp

import android.content.Context
import androidx.datastore.preferences.core.*
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map

private val Context.revOxDataStore by preferencesDataStore(
    name = "revox_preferences"
)

data class RevOxSettings(
    val automaticPerformance: Boolean = true,
    val backgroundBlur: Int = 100,
    val glassBlur: Int = 100,
    val animationIntensity: Int = 100,
    val dataSaver: Boolean = false,
    val batterySaver: Boolean = false,
    val notificationsEnabled: Boolean = true
)

object RevOxPreferences {
    private val AUTO = booleanPreferencesKey("auto_performance")
    private val BG = intPreferencesKey("background_blur")
    private val GLASS = intPreferencesKey("glass_blur")
    private val ANIM = intPreferencesKey("animation_intensity")
    private val DATA = booleanPreferencesKey("data_saver")
    private val BATTERY = booleanPreferencesKey("battery_saver")
    private val NOTIFICATIONS = booleanPreferencesKey("notifications_enabled")

    fun observe(context: Context): Flow<RevOxSettings> =
        context.revOxDataStore.data.map { prefs ->
            val profile = DeviceProfile.detect()
            val auto = prefs[AUTO] ?: true

            RevOxSettings(
                automaticPerformance = auto,
                backgroundBlur = if (auto) profile.defaultBackgroundBlur
                    else prefs[BG] ?: profile.defaultBackgroundBlur,
                glassBlur = if (auto) profile.defaultGlassBlur
                    else prefs[GLASS] ?: profile.defaultGlassBlur,
                animationIntensity = if (auto) profile.defaultAnimation
                    else prefs[ANIM] ?: profile.defaultAnimation,
                dataSaver = prefs[DATA] ?: false,
                batterySaver = prefs[BATTERY] ?: false,
                notificationsEnabled = prefs[NOTIFICATIONS] ?: true
            )
        }

    suspend fun setAutomatic(c: Context, value: Boolean) {
        c.revOxDataStore.edit { it[AUTO] = value }
    }

    suspend fun setBackgroundBlur(c: Context, value: Int) {
        c.revOxDataStore.edit { it[BG] = value.coerceIn(0, 100) }
    }

    suspend fun setGlassBlur(c: Context, value: Int) {
        c.revOxDataStore.edit { it[GLASS] = value.coerceIn(0, 100) }
    }

    suspend fun setAnimations(c: Context, value: Int) {
        c.revOxDataStore.edit { it[ANIM] = value.coerceIn(0, 100) }
    }

    suspend fun setDataSaver(c: Context, value: Boolean) {
        c.revOxDataStore.edit { it[DATA] = value }
    }

    suspend fun setBatterySaver(c: Context, value: Boolean) {
        c.revOxDataStore.edit { it[BATTERY] = value }
    }

    suspend fun setNotifications(c: Context, value: Boolean) {
        c.revOxDataStore.edit { it[NOTIFICATIONS] = value }
    }
}
