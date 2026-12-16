package com.revox.nativeapp.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

object RevOxColors {
    val Background = Color(0xFF111214)
    val Surface = Color(0xFF1B1D20)
    val SurfaceElevated = Color(0xFF232529)
    val Glass = Color(0xB3222429)
    val Border = Color(0x20FFFFFF)

    val Accent = Color(0xFFB8A0FF)
    val AccentSoft = Color(0xFF9580D6)

    val Primary = Color(0xFFF3F3F4)
    val Secondary = Color(0xFF92949A)
    val Muted = Color(0xFF666970)

    val Online = Color(0xFF8BC9A5)
    val Error = Color(0xFFE58D91)
}

private val RevOxDarkScheme = darkColorScheme(
    primary = RevOxColors.Accent,
    onPrimary = RevOxColors.Background,
    secondary = RevOxColors.AccentSoft,
    background = RevOxColors.Background,
    onBackground = RevOxColors.Primary,
    surface = RevOxColors.Surface,
    onSurface = RevOxColors.Primary,
    surfaceVariant = RevOxColors.SurfaceElevated,
    onSurfaceVariant = RevOxColors.Secondary,
    outline = RevOxColors.Border,
    error = RevOxColors.Error
)

@Composable
fun RevOxTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = RevOxDarkScheme,
        content = content
    )
}
