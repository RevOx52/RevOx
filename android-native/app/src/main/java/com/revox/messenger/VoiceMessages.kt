package com.revox.messenger

import android.Manifest
import android.content.pm.PackageManager
import android.content.Context
import android.media.MediaPlayer
import android.media.MediaRecorder
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.awaitLongPressOrCancellation
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.material.icons.filled.Send
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.Icons
import androidx.compose.foundation.clickable
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import com.revox.messenger.ui.theme.RevOxColors
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import org.json.JSONObject
import java.io.File

private fun voiceTime(ms: Long): String {
    val seconds = (ms / 1000).toInt()
    return "%d:%02d".format(seconds / 60, seconds % 60)
}

@Composable
fun VoiceComposer(
    token: String,
    chatId: Int,
    draft: String,
    onDraftChange: (String) -> Unit,
    onSendText: () -> Unit,
    onVoiceSent: (JSONObject) -> Unit,
    onError: (String) -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    var recorder by remember { mutableStateOf<MediaRecorder?>(null) }
    var recordingFile by remember { mutableStateOf<File?>(null) }
    val voiceDraftPrefs = remember(context, chatId) {
        context.getSharedPreferences("revox_voice_drafts", Context.MODE_PRIVATE)
    }
    var previewFile by remember(chatId) {
        val savedPath = voiceDraftPrefs.getString(chatId.toString(), null)
        mutableStateOf(
            savedPath?.let { File(it) }?.takeIf { it.exists() && it.length() > 0 }
        )
    }
    var recording by remember { mutableStateOf(false) }
    var locked by remember { mutableStateOf(false) }
    var uploading by remember { mutableStateOf(false) }
    var elapsed by remember { mutableLongStateOf(0L) }
    var startedAt by remember { mutableLongStateOf(0L) }
    var hasPermission by remember {
        mutableStateOf(
            ContextCompat.checkSelfPermission(
                context, Manifest.permission.RECORD_AUDIO
            ) == PackageManager.PERMISSION_GRANTED
        )
    }

    val waveform = remember { mutableStateListOf<Float>() }

    val permissionLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        hasPermission = granted
        if (!granted) onError("Нужно разрешить доступ к микрофону")
    }

    fun stopRecorder() {
        val active = recorder
        recorder = null
        try {
            active?.stop()
        } catch (_: Exception) {
            recordingFile?.delete()
            recordingFile = null
        } finally {
            try { active?.release() } catch (_: Exception) {}
        }
        recording = false
    }

    fun cancelRecording() {
        stopRecorder()
        recordingFile?.delete()
        recordingFile = null
        previewFile = null
        voiceDraftPrefs.edit().remove(chatId.toString()).apply()
        locked = false
        waveform.clear()
    }

    fun startRecording() {
        if (!hasPermission) {
            permissionLauncher.launch(Manifest.permission.RECORD_AUDIO)
            onError("Разреши микрофон и зажми кнопку ещё раз")
            return
        }
        if (recording || uploading) return

        try {
            val file = File(
                context.cacheDir,
                "voice-${System.currentTimeMillis()}.m4a"
            )
            val active = MediaRecorder()
            active.setAudioSource(MediaRecorder.AudioSource.MIC)
            active.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
            active.setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
            active.setAudioEncodingBitRate(64000)
            active.setAudioSamplingRate(44100)
            active.setOutputFile(file.absolutePath)
            active.prepare()
            active.start()

            recorder = active
            recordingFile = file
            previewFile = null
            voiceDraftPrefs.edit().remove(chatId.toString()).apply()
            startedAt = System.currentTimeMillis()
            elapsed = 0L
            locked = false
            waveform.clear()
            recording = true
        } catch (e: Exception) {
            try { recorder?.release() } catch (_: Exception) {}
            recorder = null
            recording = false
            recordingFile?.delete()
            recordingFile = null
            onError("Не удалось начать запись: ${e.message ?: "ошибка микрофона"}")
        }
    }

    fun finishRecording() {
        if (!recording) return
        val duration = System.currentTimeMillis() - startedAt
        stopRecorder()
        locked = false

        val file = recordingFile
        if (duration < 500 || file == null || !file.exists() || file.length() < 1024) {
            file?.delete()
            recordingFile = null
            onError("Запись слишком короткая")
            return
        }
        previewFile = file
        voiceDraftPrefs.edit()
            .putString(chatId.toString(), file.absolutePath)
            .apply()
    }

    LaunchedEffect(recording) {
        while (recording) {
            elapsed = System.currentTimeMillis() - startedAt
            val level = try {
                (recorder?.getMaxAmplitude() ?: 0) / 32767f
            } catch (_: Exception) {
                0f
            }
            waveform.add(level.coerceIn(0.08f, 1f))
            if (waveform.size > 34) waveform.removeAt(0)
            delay(110)
        }
    }

    DisposableEffect(Unit) {
        onDispose {
            try { recorder?.stop() } catch (_: Exception) {}
            try { recorder?.release() } catch (_: Exception) {}
            val activeFile = recordingFile
            if (activeFile != null &&
                previewFile?.absolutePath != activeFile.absolutePath
            ) {
                activeFile.delete()
            }
            // Готовый предпросмотр сохраняем при выходе из чата.
        }
    }

    Row(
        Modifier.fillMaxWidth().padding(10.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        if (previewFile != null && !recording) {
            TextButton(
                onClick = {
                    val file = previewFile ?: return@TextButton
                    val player = MediaPlayer()
                    try {
                        player.setDataSource(file.absolutePath)
                        player.setOnCompletionListener { it.release() }
                        player.prepare()
                        player.start()
                    } catch (e: Exception) {
                        player.release()
                        onError("Не удалось воспроизвести запись")
                    }
                }
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    Icon(
                        Icons.Filled.PlayArrow,
                        contentDescription = "Прослушать",
                        tint = RevOxColors.Accent
                    )
                    Text("Прослушать", color = RevOxColors.Accent)
                }
            }
            TextButton(onClick = { cancelRecording() }) {
                Icon(
                    Icons.Filled.Close,
                    contentDescription = "Удалить запись",
                    tint = RevOxColors.Error,
                    modifier = Modifier.size(20.dp)
                )
            }
            Spacer(Modifier.weight(1f))
            Button(
                enabled = !uploading,
                onClick = {
                    val file = previewFile ?: return@Button
                    scope.launch {
                        uploading = true
                        try {
                            val result = NativeApi.sendVoice(token, chatId, file)
                            val message = result.optJSONObject("message")
                                ?: throw Exception("Сервер не вернул голосовое")
                            message.put("is_read", false)
                            onVoiceSent(message)
                            file.delete()
                            voiceDraftPrefs.edit().remove(chatId.toString()).apply()
                            previewFile = null
                            recordingFile = null
                            waveform.clear()
                        } catch (e: Exception) {
                            onError(e.message ?: "Не удалось отправить голосовое")
                        } finally {
                            uploading = false
                        }
                    }
                }
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    Icon(
                        Icons.Filled.Send,
                        contentDescription = null,
                        modifier = Modifier.size(18.dp)
                    )
                    Text(if (uploading) "Отправка..." else "Отправить ГС")
                }
            }
        } else if (recording) {
            Text(
                if (locked) "Запись ${voiceTime(elapsed)}" else "● ${voiceTime(elapsed)}",
                color = RevOxColors.Accent,
                fontSize = 12.sp
            )
            Spacer(Modifier.width(8.dp))
            Waveform(waveform.toList(), Modifier.weight(1f).height(34.dp))
            if (locked) {
                TextButton(onClick = { cancelRecording() }) {
                    Text("Отмена", color = RevOxColors.Error)
                }
                Button(onClick = { finishRecording() }) {
                    Text("Готово")
                }
            } else {
                Text(
                    "Отпусти",
                    color = RevOxColors.Secondary,
                    fontSize = 11.sp,
                    modifier = Modifier.padding(horizontal = 8.dp)
                )
            }
        } else {
            OutlinedTextField(
                value = draft,
                onValueChange = onDraftChange,
                modifier = Modifier.weight(1f),
                placeholder = {
                    Text("Сообщение", color = RevOxColors.Muted)
                },
                shape = RoundedCornerShape(22.dp),
                singleLine = true,
                enabled = !uploading,
                colors = OutlinedTextFieldDefaults.colors(
                    focusedBorderColor = RevOxColors.Accent,
                    unfocusedBorderColor = RevOxColors.Border,
                    focusedTextColor = RevOxColors.Primary,
                    unfocusedTextColor = RevOxColors.Primary,
                    cursorColor = RevOxColors.Accent,
                    focusedContainerColor = RevOxColors.Surface,
                    unfocusedContainerColor = RevOxColors.Surface
                )
            )

            Spacer(Modifier.width(6.dp))

            if (draft.isNotBlank()) {
                Box(
                    Modifier
                        .size(44.dp)
                        .background(RevOxColors.Accent, CircleShape)
                        .clickable(enabled = !uploading) {
                            onSendText()
                        },
                    contentAlignment = Alignment.Center
                ) {
                    Icon(
                        Icons.Filled.Send,
                        contentDescription = "Отправить",
                        tint = MaterialTheme.colorScheme.onPrimary,
                        modifier = Modifier.size(20.dp)
                    )
                }

                Spacer(Modifier.width(6.dp))
            }

            Box(
                Modifier.size(46.dp)
                    .background(RevOxColors.Accent, CircleShape)
                    .pointerInput(Unit) {
                        awaitEachGesture {
                            val down = awaitFirstDown(requireUnconsumed = false)
                            val longPress = awaitLongPressOrCancellation(down.id)
                            if (longPress != null) {
                                startRecording()
                                var didLock = false
                                while (true) {
                                    val event = awaitPointerEvent()
                                    val change = event.changes.firstOrNull {
                                        it.id == down.id
                                    } ?: break

                                    val dx = change.position.x - down.position.x
                                    val dy = change.position.y - down.position.y

                                    if (!didLock && dy < -85f) {
                                        didLock = true
                                        locked = true
                                    }
                                    if (dx < -110f) {
                                        cancelRecording()
                                        break
                                    }
                                    if (!change.pressed) {
                                        if (!didLock) finishRecording()
                                        break
                                    }
                                    change.consume()
                                }
                            }
                        }
                    },
                contentAlignment = Alignment.Center
            ) {
                Icon(
                    Icons.Filled.Mic,
                    contentDescription = "Запись голосового сообщения",
                    tint = MaterialTheme.colorScheme.onPrimary,
                    modifier = Modifier.size(22.dp)
                )
            }
        }
    }
}

@Composable
private fun Waveform(
    values: List<Float>,
    modifier: Modifier = Modifier
) {
    Canvas(modifier) {
        if (values.isEmpty()) return@Canvas
        val gap = 3.dp.toPx()
        val barWidth = ((size.width - gap * (values.size - 1)) / values.size)
            .coerceAtLeast(1f)

        values.forEachIndexed { index, value ->
            val height = (size.height * (0.15f + value * 0.85f))
                .coerceIn(3.dp.toPx(), size.height)
            val x = index * (barWidth + gap)
            drawRoundRect(
                color = RevOxColors.Accent,
                topLeft = androidx.compose.ui.geometry.Offset(
                    x, (size.height - height) / 2
                ),
                size = androidx.compose.ui.geometry.Size(barWidth, height),
                cornerRadius = androidx.compose.ui.geometry.CornerRadius(barWidth)
            )
        }
    }
}

@Composable
fun VoiceMessageBubble(
    token: String,
    mediaUrl: String
) {
    val context = LocalContext.current
    var playing by remember { mutableStateOf(false) }
    var loading by remember { mutableStateOf(false) }
    var player by remember { mutableStateOf<MediaPlayer?>(null) }

    DisposableEffect(Unit) {
        onDispose {
            try { player?.release() } catch (_: Exception) {}
            player = null
        }
    }

    Row(verticalAlignment = Alignment.CenterVertically) {
        Button(
            enabled = !loading,
            onClick = {
                if (playing) {
                    player?.pause()
                    playing = false
                    return@Button
                }

                val current = player
                if (current != null) {
                    try {
                        current.start()
                        playing = true
                    } catch (_: Exception) {
                        player = null
                        playing = false
                    }
                } else {
                    loading = true
                    val url = ServerConfig.BASE_URL.trimEnd('/') + mediaUrl
                    val created = MediaPlayer()
                    player = created
                    try {
                        created.setDataSource(
                            context,
                            Uri.parse(url),
                            mapOf("Authorization" to "Bearer $token")
                        )
                        created.setOnPreparedListener {
                            loading = false
                            playing = true
                            it.start()
                        }
                        created.setOnCompletionListener {
                            playing = false
                            try { it.seekTo(0) } catch (_: Exception) {}
                        }
                        created.setOnErrorListener { mp, _, _ ->
                            loading = false
                            playing = false
                            player = null
                            mp.release()
                            true
                        }
                        created.prepareAsync()
                    } catch (_: Exception) {
                        loading = false
                        playing = false
                        player = null
                        created.release()
                    }
                }
            },
            shape = CircleShape,
            contentPadding = PaddingValues(0.dp),
            modifier = Modifier.size(38.dp)
        ) {
            if (loading) {
                CircularProgressIndicator(
                    modifier = Modifier.size(18.dp),
                    color = RevOxColors.Accent,
                    strokeWidth = 2.dp
                )
            } else {
                Icon(
                    if (playing) Icons.Filled.Pause else Icons.Filled.PlayArrow,
                    contentDescription = if (playing) "Пауза" else "Воспроизвести",
                    tint = RevOxColors.Primary
                )
            }
        }
        Spacer(Modifier.width(9.dp))
        Column {
            Text("Голосовое сообщение", color = RevOxColors.Primary, fontSize = 13.sp)
            Text("RevOx Voice", color = RevOxColors.Secondary, fontSize = 10.sp)
        }
    }
}
