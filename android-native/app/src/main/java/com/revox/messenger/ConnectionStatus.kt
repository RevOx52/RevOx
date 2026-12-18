package com.revox.messenger

import androidx.compose.animation.core.*
import androidx.compose.foundation.layout.*
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

@Composable
fun ConnectionStatus(
    online: Boolean,
    modifier: Modifier = Modifier
) {
    val socket by NativeSocket.state.collectAsState()

    val connected = online && socket == SocketState.CONNECTED

    val label = when {
        connected -> "RevOx"
        !online -> "Ожидание сети"
        socket == SocketState.CONNECTING -> "Соединение"
        else -> "Нет связи"
    }

    val tint = when {
        connected -> Color(0xFFB8C5B8)
        !online -> Color(0xFF92949A)
        else -> Color(0xFFC5B99D)
    }

    val transition = rememberInfiniteTransition(label = "dots")

    val d1 by transition.animateFloat(
        0.2f, 1f,
        infiniteRepeatable(tween(650), RepeatMode.Reverse),
        label = "dot1"
    )
    val d2 by transition.animateFloat(
        0.2f, 1f,
        infiniteRepeatable(tween(650, delayMillis = 180), RepeatMode.Reverse),
        label = "dot2"
    )
    val d3 by transition.animateFloat(
        0.2f, 1f,
        infiniteRepeatable(tween(650, delayMillis = 360), RepeatMode.Reverse),
        label = "dot3"
    )

    Row(
        modifier = modifier,
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(3.dp)
    ) {
        Text(label, color = tint, fontSize = 12.sp)

        if (!connected) {
            Text("·", color = tint.copy(alpha = d1))
            Text("·", color = tint.copy(alpha = d2))
            Text("·", color = tint.copy(alpha = d3))
        }
    }
}
