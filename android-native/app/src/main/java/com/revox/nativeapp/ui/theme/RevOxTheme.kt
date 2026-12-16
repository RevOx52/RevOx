package com.revox.nativeapp.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

object RevOxColors {
    val Background = Color(0xFFF7F8FA)
    val Surface = Color(0xFFFFFFFF)
    val SurfaceElevated = Color(0xFFF0F1F5)
    val Glass = Color(0xEFFFFFFF)
    val Border = Color(0xFFE5E7EB)

    val Accent = Color(0xFF7356D8)
    val AccentSoft = Color(0xFF8B75D6)

    val Primary = Color(0xFF17171C)
    val Secondary = Color(0xFF737681)
    val Muted = Color(0xFF9A9DA7)

    val Online = Color(0xFF279B67)
    val Error = Color(0xFFD94B57)

    val OutgoingMessage = Color(0xFFEEE9FF)
    val IncomingMessage = Color(0xFFFFFFFF)
}

private val RevOxLightScheme = lightColorScheme(
    primary = RevOxColors.Accent,
    onPrimary = Color.White,
    secondary = RevOxColors.AccentSoft,
    onSecondary = Color.White,
    background = RevOxColors.Background,
    onBackground = RevOxColors.Primary,
    surface = RevOxColors.Surface,
    onSurface = RevOxColors.Primary,
    surfaceVariant = RevOxColors.SurfaceElevated,
    onSurfaceVariant = RevOxColors.Secondary,
    outline = RevOxColors.Border,
    error = RevOxColors.Error,
    onError = Color.White
)

@Composable
fun RevOxTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = RevOxLightScheme,
        content = content
    )
}
