package com.revox.messenger

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.media.AudioManager
import androidx.core.content.ContextCompat
import io.socket.emitter.Emitter
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import org.webrtc.AudioSource
import org.webrtc.AudioTrack
import org.webrtc.Camera2Enumerator
import org.webrtc.CameraVideoCapturer
import org.webrtc.DataChannel
import org.webrtc.DefaultVideoDecoderFactory
import org.webrtc.DefaultVideoEncoderFactory
import org.webrtc.EglBase
import org.webrtc.IceCandidate
import org.webrtc.MediaConstraints
import org.webrtc.PeerConnection
import org.webrtc.PeerConnectionFactory
import org.webrtc.RtpReceiver
import org.webrtc.SdpObserver
import org.webrtc.SessionDescription
import org.webrtc.SurfaceTextureHelper
import org.webrtc.VideoSource
import org.webrtc.VideoTrack
import org.webrtc.audio.JavaAudioDeviceModule
import java.util.UUID

data class NativeCallState(
    val callId: String,
    val chatId: Int,
    val peerUserId: Int,
    val peerName: String,
    val video: Boolean,
    val outgoing: Boolean,
    val status: String = "connecting",
    val microphoneEnabled: Boolean = true,
    val cameraEnabled: Boolean = true
)

object NativeCallManager {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)

    @Volatile
    private var call: NativeCallState? = null

    private var factory: PeerConnectionFactory? = null
    private var peer: PeerConnection? = null
    private var egl: EglBase? = null
    private var audioModule: JavaAudioDeviceModule? = null
    private var audioSource: AudioSource? = null
    private var audioTrack: AudioTrack? = null
    private var videoSource: VideoSource? = null
    private var videoTrack: VideoTrack? = null
    private var capturer: CameraVideoCapturer? = null
    private var textureHelper: SurfaceTextureHelper? = null
    private var audioManager: AudioManager? = null
    private val pendingIce = mutableListOf<IceCandidate>()

    var onStateChanged: ((NativeCallState?) -> Unit)? = null
    var onRemoteVideo: ((VideoTrack) -> Unit)? = null
    var onError: ((String) -> Unit)? = null

    private var acceptedListener: Emitter.Listener? = null
    private var signalListener: Emitter.Listener? = null
    private var rejectedListener: Emitter.Listener? = null
    private var endedListener: Emitter.Listener? = null

    fun currentCall(): NativeCallState? = call

    fun startOutgoing(
        context: Context,
        token: String,
        chatId: Int,
        peerUserId: Int,
        peerName: String,
        video: Boolean
    ) {
        if (call != null) {
            onError?.invoke("Сначала завершите текущий звонок")
            return
        }
        if (!NativeSocket.isConnected()) {
            onError?.invoke("Нет соединения с сервером")
            return
        }

        val id = UUID.randomUUID().toString()
        call = NativeCallState(
            id, chatId, peerUserId, peerName, video, true, "calling"
        )
        notifyState()
        registerListeners(context.applicationContext, token)

        NativeSocket.emit(
            "call:invite",
            JSONObject()
                .put("chatId", chatId)
                .put("targetUserId", peerUserId)
                .put("callId", id)
                .put("video", video)
        )
    }

    fun acceptIncoming(
        context: Context,
        token: String,
        chatId: Int,
        peerUserId: Int,
        peerName: String,
        callId: String,
        video: Boolean
    ) {
        if (call != null) {
            onError?.invoke("Уже выполняется другой звонок")
            return
        }
        if (!hasPermissions(context, video)) {
            onError?.invoke("Нужен доступ к микрофону${if (video) " и камере" else ""}")
            return
        }

        call = NativeCallState(
            callId, chatId, peerUserId, peerName, video, false, "connecting"
        )
        notifyState()
        registerListeners(context.applicationContext, token)

        scope.launch {
            try {
                prepareMedia(context.applicationContext, token, video)
                createPeerConnection(context.applicationContext, token)
                NativeSocket.emit(
                    "call:accept",
                    JSONObject()
                        .put("chatId", chatId)
                        .put("targetUserId", peerUserId)
                        .put("callId", callId)
                )
            } catch (error: Exception) {
                fail(error.message ?: "Не удалось принять вызов")
            }
        }
    }

    private fun hasPermissions(context: Context, video: Boolean): Boolean {
        val audio = ContextCompat.checkSelfPermission(
            context, Manifest.permission.RECORD_AUDIO
        ) == PackageManager.PERMISSION_GRANTED
        val camera = !video || ContextCompat.checkSelfPermission(
            context, Manifest.permission.CAMERA
        ) == PackageManager.PERMISSION_GRANTED
        return audio && camera
    }

    private fun registerListeners(context: Context, token: String) {
        removeListeners()

        acceptedListener = Emitter.Listener { args ->
            val data = args.firstOrNull() as? JSONObject ?: return@Listener
            val active = call ?: return@Listener
            if (data.optString("callId") != active.callId || !active.outgoing) {
                return@Listener
            }
            scope.launch {
                try {
                    if (!hasPermissions(context, active.video)) {
                        throw Exception("Нет разрешения на микрофон или камеру")
                    }
                    prepareMedia(context, token, active.video)
                    createPeerConnection(context, token)
                    createOffer()
                } catch (error: Exception) {
                    fail(error.message ?: "Не удалось начать звонок")
                }
            }
        }

        signalListener = Emitter.Listener { args ->
            val data = args.firstOrNull() as? JSONObject ?: return@Listener
            if (data.optString("callId") != call?.callId) return@Listener
            scope.launch { handleSignal(data) }
        }

        rejectedListener = Emitter.Listener { args ->
            val data = args.firstOrNull() as? JSONObject ?: return@Listener
            if (data.optString("callId") == call?.callId) {
                finishLocal("Вызов отклонён")
            }
        }

        endedListener = Emitter.Listener { args ->
            val data = args.firstOrNull() as? JSONObject ?: return@Listener
            if (data.optString("callId") == call?.callId) {
                finishLocal("Звонок завершён")
            }
        }

        NativeSocket.on("call:accepted", acceptedListener!!)
        NativeSocket.on("call:signal", signalListener!!)
        NativeSocket.on("call:rejected", rejectedListener!!)
        NativeSocket.on("call:ended", endedListener!!)
    }

    private fun removeListeners() {
        acceptedListener?.let { NativeSocket.off("call:accepted", it) }
        signalListener?.let { NativeSocket.off("call:signal", it) }
        rejectedListener?.let { NativeSocket.off("call:rejected", it) }
        endedListener?.let { NativeSocket.off("call:ended", it) }
        acceptedListener = null
        signalListener = null
        rejectedListener = null
        endedListener = null
    }

    private suspend fun prepareMedia(
        context: Context,
        token: String,
        video: Boolean
    ) {
        withContext(Dispatchers.IO) {
            val ice = NativeApi.loadIceServers(token)
            if (ice.length() == 0) {
                throw Exception("Сервер не вернул ICE-конфигурацию")
            }
        }

        if (factory == null) {
            PeerConnectionFactory.initialize(
                PeerConnectionFactory.InitializationOptions.builder(context)
                    .createInitializationOptions()
            )

            egl = EglBase.create()
            audioModule = JavaAudioDeviceModule.builder(context).createAudioDeviceModule()

            factory = PeerConnectionFactory.builder()
                .setAudioDeviceModule(audioModule)
                .setVideoEncoderFactory(
                    DefaultVideoEncoderFactory(egl!!.eglBaseContext, true, true)
                )
                .setVideoDecoderFactory(
                    DefaultVideoDecoderFactory(egl!!.eglBaseContext)
                )
                .createPeerConnectionFactory()
        }

        val audioConstraints = MediaConstraints()
        audioSource = factory!!.createAudioSource(audioConstraints)
        audioTrack = factory!!.createAudioTrack("revox_audio", audioSource)

        if (video) {
            val enumerator = Camera2Enumerator(context)
            val cameraName = enumerator.deviceNames.firstOrNull {
                enumerator.isFrontFacing(it)
            } ?: enumerator.deviceNames.firstOrNull()
                ?: throw Exception("Камера не найдена")

            capturer = enumerator.createCapturer(cameraName, null)
                as? CameraVideoCapturer
                ?: throw Exception("Не удалось открыть камеру")

            textureHelper = SurfaceTextureHelper.create(
                "RevOxCameraThread", egl!!.eglBaseContext
            )
            videoSource = factory!!.createVideoSource(false)
            capturer!!.initialize(
                textureHelper,
                context,
                videoSource!!.capturerObserver
            )
            capturer!!.startCapture(1280, 720, 24)
            videoTrack = factory!!.createVideoTrack("revox_video", videoSource)
        }

        audioManager = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
        audioManager?.mode = AudioManager.MODE_IN_COMMUNICATION
        audioManager?.isSpeakerphoneOn = true
    }

    private suspend fun createPeerConnection(context: Context, token: String) {
        val iceJson = withContext(Dispatchers.IO) {
            NativeApi.loadIceServers(token)
        }
        val servers = mutableListOf<PeerConnection.IceServer>()

        for (i in 0 until iceJson.length()) {
            val item = iceJson.optJSONObject(i) ?: continue
            val urlsValue = item.opt("urls")
            val urls = when (urlsValue) {
                is String -> listOf(urlsValue)
                is org.json.JSONArray -> (0 until urlsValue.length())
                    .mapNotNull { urlsValue.optString(it).takeIf(String::isNotBlank) }
                else -> emptyList()
            }
            if (urls.isEmpty()) continue

            val builder = PeerConnection.IceServer.builder(urls)
            val username = item.optString("username")
            val credential = item.optString("credential")
            if (username.isNotBlank()) builder.setUsername(username)
            if (credential.isNotBlank()) builder.setPassword(credential)
            servers.add(builder.createIceServer())
        }

        if (servers.isEmpty()) throw Exception("Нет доступных ICE-серверов")

        val config = PeerConnection.RTCConfiguration(servers).apply {
            iceCandidatePoolSize = 4
            sdpSemantics = PeerConnection.SdpSemantics.UNIFIED_PLAN
        }

        peer = factory!!.createPeerConnection(config, object : PeerConnection.Observer {
            override fun onSignalingChange(state: PeerConnection.SignalingState?) {}
            override fun onIceConnectionChange(state: PeerConnection.IceConnectionState?) {
                if (state == PeerConnection.IceConnectionState.CONNECTED ||
                    state == PeerConnection.IceConnectionState.COMPLETED
                ) {
                    updateState("active")
                }
                if (state == PeerConnection.IceConnectionState.FAILED) {
                    fail("Не удалось установить WebRTC-соединение")
                }
            }
            override fun onIceConnectionReceivingChange(receiving: Boolean) {}
            override fun onIceGatheringChange(state: PeerConnection.IceGatheringState?) {}
            override fun onIceCandidate(candidate: IceCandidate?) {
                candidate ?: return
                val active = call ?: return
                NativeSocket.emit(
                    "call:signal",
                    JSONObject()
                        .put("chatId", active.chatId)
                        .put("targetUserId", active.peerUserId)
                        .put("callId", active.callId)
                        .put("kind", "ice")
                        .put(
                            "data",
                            JSONObject()
                                .put("candidate", candidate.sdp)
                                .put("sdpMid", candidate.sdpMid)
                                .put("sdpMLineIndex", candidate.sdpMLineIndex)
                        )
                )
            }
            override fun onIceCandidatesRemoved(candidates: Array<IceCandidate>?) {}
            override fun onAddStream(stream: org.webrtc.MediaStream?) {}
            override fun onRemoveStream(stream: org.webrtc.MediaStream?) {}
            override fun onDataChannel(channel: DataChannel?) {}
            override fun onRenegotiationNeeded() {}
            override fun onAddTrack(receiver: RtpReceiver?, streams: Array<out org.webrtc.MediaStream>?) {
                val track = receiver?.track() as? VideoTrack ?: return
                onRemoteVideo?.invoke(track)
            }
        }) ?: throw Exception("Не удалось создать PeerConnection")

        audioTrack?.let { peer?.addTrack(it, listOf("revox_stream")) }
        videoTrack?.let { peer?.addTrack(it, listOf("revox_stream")) }
    }

    private suspend fun createOffer() {
        val connection = peer ?: throw Exception("PeerConnection не создан")
        val offer = createDescription(connection, true)
        setLocalDescription(connection, offer)
        sendDescription("offer", offer)
        updateState("connecting")
    }

    private suspend fun handleSignal(data: JSONObject) {
        val connection = peer ?: return
        when (data.optString("kind")) {
            "ice" -> {
                val item = data.optJSONObject("data") ?: return
                val candidate = IceCandidate(
                    item.optString("sdpMid"),
                    item.optInt("sdpMLineIndex"),
                    item.optString("candidate")
                )
                if (connection.remoteDescription != null) {
                    connection.addIceCandidate(candidate)
                } else {
                    pendingIce.add(candidate)
                }
            }
            "offer", "answer" -> {
                val item = data.optJSONObject("data") ?: return
                val type = if (data.optString("kind") == "offer") {
                    SessionDescription.Type.OFFER
                } else {
                    SessionDescription.Type.ANSWER
                }
                val description = SessionDescription(type, item.optString("sdp"))
                setRemoteDescription(connection, description)

                pendingIce.forEach { connection.addIceCandidate(it) }
                pendingIce.clear()

                if (type == SessionDescription.Type.OFFER) {
                    val answer = createDescription(connection, false)
                    setLocalDescription(connection, answer)
                    sendDescription("answer", answer)
                    updateState("connecting")
                } else {
                    updateState("connecting")
                }
            }
        }
    }

    private suspend fun createDescription(
        connection: PeerConnection,
        offer: Boolean
    ): SessionDescription = kotlinx.coroutines.suspendCancellableCoroutine { continuation ->
        val observer = object : SdpObserver {
            override fun onCreateSuccess(description: SessionDescription?) {
                if (description == null) {
                    continuation.resumeWith(Result.failure(Exception("Пустое SDP")))
                } else {
                    continuation.resumeWith(Result.success(description))
                }
            }
            override fun onSetSuccess() {}
            override fun onCreateFailure(error: String?) {
                continuation.resumeWith(Result.failure(Exception(error ?: "SDP error")))
            }
            override fun onSetFailure(error: String?) {}
        }
        if (offer) connection.createOffer(observer, MediaConstraints())
        else connection.createAnswer(observer, MediaConstraints())
    }

    private suspend fun setLocalDescription(
        connection: PeerConnection,
        description: SessionDescription
    ) = kotlinx.coroutines.suspendCancellableCoroutine<Unit> { continuation ->
        connection.setLocalDescription(object : SdpObserver {
            override fun onCreateSuccess(value: SessionDescription?) {}
            override fun onSetSuccess() {
                continuation.resumeWith(Result.success(Unit))
            }
            override fun onCreateFailure(error: String?) {
                if (continuation.isActive) {
                    continuation.resumeWith(Result.failure(
                        Exception(error ?: "Не удалось создать локальное SDP")
                    ))
                }
            }
            override fun onSetFailure(error: String?) {
                if (continuation.isActive) {
                    continuation.resumeWith(Result.failure(
                        Exception(error ?: "Не удалось установить локальное SDP")
                    ))
                }
            }
        }, description)
    }

    private suspend fun setRemoteDescription(
        connection: PeerConnection,
        description: SessionDescription
    ) = kotlinx.coroutines.suspendCancellableCoroutine<Unit> { continuation ->
        connection.setRemoteDescription(object : SdpObserver {
            override fun onCreateSuccess(value: SessionDescription?) {}
            override fun onSetSuccess() {
                continuation.resumeWith(Result.success(Unit))
            }
            override fun onCreateFailure(error: String?) {}
            override fun onSetFailure(error: String?) {
                continuation.resumeWith(
                    Result.failure(Exception(error ?: "Не удалось установить SDP"))
                )
            }
        }, description)
    }

    private fun sendDescription(kind: String, description: SessionDescription) {
        val active = call ?: return
        NativeSocket.emit(
            "call:signal",
            JSONObject()
                .put("chatId", active.chatId)
                .put("targetUserId", active.peerUserId)
                .put("callId", active.callId)
                .put("kind", kind)
                .put("data", JSONObject().put("type", description.type.canonicalForm())
                    .put("sdp", description.description))
        )
    }

    fun toggleMicrophone() {
        val active = call ?: return
        val enabled = !active.microphoneEnabled
        audioTrack?.setEnabled(enabled)
        call = active.copy(microphoneEnabled = enabled)
        notifyState()
    }

    fun toggleCamera() {
        val active = call ?: return
        val enabled = !active.cameraEnabled
        videoTrack?.setEnabled(enabled)
        call = active.copy(cameraEnabled = enabled)
        notifyState()
    }

    fun switchCamera() {
        try {
            capturer?.switchCamera(null)
        } catch (error: Exception) {
            onError?.invoke(error.message ?: "Не удалось переключить камеру")
        }
    }

    fun endCall() {
        val active = call ?: return
        NativeSocket.emit(
            "call:end",
            JSONObject()
                .put("chatId", active.chatId)
                .put("targetUserId", active.peerUserId)
                .put("callId", active.callId)
        )
        finishLocal("Звонок завершён")
    }

    fun rejectIncoming(chatId: Int, peerUserId: Int, callId: String) {
        NativeSocket.emit(
            "call:reject",
            JSONObject()
                .put("chatId", chatId)
                .put("targetUserId", peerUserId)
                .put("callId", callId)
        )
    }

    private fun updateState(status: String) {
        call = call?.copy(status = status)
        notifyState()
    }

    private fun notifyState() {
        onStateChanged?.invoke(call)
    }

    private fun fail(message: String) {
        onError?.invoke(message)
        finishLocal(message)
    }

    private fun finishLocal(message: String) {
        cleanup()
        call = null
        notifyState()
        if (message.isNotBlank()) onError?.invoke(message)
    }

    private fun cleanup() {
        removeListeners()
        try { capturer?.stopCapture() } catch (_: Exception) {}
        capturer?.dispose()
        capturer = null
        textureHelper?.dispose()
        textureHelper = null
        videoTrack?.dispose()
        videoTrack = null
        videoSource?.dispose()
        videoSource = null
        audioTrack?.dispose()
        audioTrack = null
        audioSource?.dispose()
        audioSource = null
        peer?.close()
        peer?.dispose()
        peer = null
        pendingIce.clear()
        audioManager?.isSpeakerphoneOn = false
        audioManager?.mode = AudioManager.MODE_NORMAL
        audioManager = null
    }

    private class SimpleSdpObserver : SdpObserver {
        override fun onCreateSuccess(description: SessionDescription?) {}
        override fun onSetSuccess() {}
        override fun onCreateFailure(error: String?) {}
        override fun onSetFailure(error: String?) {}
    }
}
