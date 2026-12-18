package com.revox.messenger.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.graphics.Color
import androidx.compose.foundation.isSystemInDarkTheme

object RevOxColors {
    private val darkMode = mutableStateOf(false)

    internal fun updateDarkMode(value: Boolean) {
        if (darkMode.value != value) darkMode.value = value
    }

    private val isDark: Boolean
        get() = darkMode.value

    val Background: Color
        get() = if (isDark) Color(0xFF101114) else Color(0xFFF7F8FA)
    val Surface: Color
        get() = if (isDark) Color(0xFF191B20) else Color(0xFFFFFFFF)
    val SurfaceElevated: Color
        get() = if (isDark) Color(0xFF22252B) else Color(0xFFF0F1F5)
    val Glass: Color
        get() = if (isDark) Color(0xE61B1D22) else Color(0xEFFFFFFF)
    val Border: Color
        get() = if (isDark) Color(0xFF30333A) else Color(0xFFE5E7EB)

    val Accent: Color
        get() = if (isDark) Color(0xFFF2F3F5) else Color(0xFF34363B)
    val AccentSoft: Color
        get() = if (isDark) Color(0xFFB7BBC4) else Color(0xFF686B72)

    val Primary: Color
        get() = if (isDark) Color(0xFFF5F6F8) else Color(0xFF17171C)
    val Secondary: Color
        get() = if (isDark) Color(0xFFA1A5AF) else Color(0xFF737681)
    val Muted: Color
        get() = if (isDark) Color(0xFF737985) else Color(0xFF9A9DA7)

    val Online = Color(0xFF279B67)
    val Error = Color(0xFFD94B57)

    val OutgoingMessage: Color
        get() = if (isDark) Color(0xFF24272D) else Color(0xFFF0F1F3)
    val IncomingMessage: Color
        get() = if (isDark) Color(0xFF191B20) else Color(0xFFFFFFFF)
}

private val RevOxLightScheme = lightColorScheme(
    primary = Color(0xFF34363B),
    onPrimary = Color.White,
    secondary = Color(0xFF686B72),
    onSecondary = Color.White,
    background = Color(0xFFF7F8FA),
    onBackground = Color(0xFF17171C),
    surface = Color(0xFFFFFFFF),
    onSurface = Color(0xFF17171C),
    surfaceVariant = Color(0xFFF0F1F5),
    onSurfaceVariant = Color(0xFF737681),
    outline = Color(0xFFE5E7EB),
    error = Color(0xFFD94B57),
    onError = Color.White
)

private val RevOxDarkScheme = darkColorScheme(
    primary = Color(0xFFF2F3F5),
    onPrimary = Color(0xFF17191D),
    secondary = Color(0xFFB7BBC4),
    onSecondary = Color(0xFF17191D),
    background = Color(0xFF101114),
    onBackground = Color(0xFFF5F6F8),
    surface = Color(0xFF191B20),
    onSurface = Color(0xFFF5F6F8),
    surfaceVariant = Color(0xFF22252B),
    onSurfaceVariant = Color(0xFFA1A5AF),
    outline = Color(0xFF30333A),
    error = Color(0xFFD94B57),
    onError = Color.White
)

@Composable
fun RevOxTheme(
    themeMode: String = "system",
    content: @Composable () -> Unit
) {
    val dark = when (themeMode) {
        "dark" -> true
        "light" -> false
        else -> isSystemInDarkTheme()
    }

    SideEffect {
        RevOxColors.updateDarkMode(dark)
    }

    MaterialTheme(
        colorScheme = if (dark) RevOxDarkScheme else RevOxLightScheme,
        content = content
    )
}
