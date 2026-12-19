package com.revox.messenger

import io.socket.client.IO
import io.socket.client.Socket
import io.socket.emitter.Emitter
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import org.json.JSONObject
import java.net.URI

enum class SocketState {
    DISCONNECTED,
    CONNECTING,
    CONNECTED
}

object NativeSocket {
    private var socket: Socket? = null
    private var currentToken = ""

    private val mutableState =
        MutableStateFlow(SocketState.DISCONNECTED)

    val state: StateFlow<SocketState> =
        mutableState.asStateFlow()

    @Synchronized
    fun connect(token: String) {
        if (token.isBlank()) return

        if (socket?.connected() == true && currentToken == token) {
            return
        }

        disconnect()

        val options = IO.Options().apply {
            forceNew = true
            reconnection = true
            reconnectionAttempts = Int.MAX_VALUE
            reconnectionDelay = 1000
            reconnectionDelayMax = 5000
            timeout = 20000
            auth = mapOf("token" to token)
        }

        currentToken = token
        mutableState.value = SocketState.CONNECTING

        socket = IO.socket(
            URI.create(ServerConfig.BASE_URL),
            options
        ).apply {
            on(Socket.EVENT_CONNECT) {
                mutableState.value = SocketState.CONNECTED
            }
            on(Socket.EVENT_DISCONNECT) {
                mutableState.value = SocketState.DISCONNECTED
            }
            on(Socket.EVENT_CONNECT_ERROR) {
                mutableState.value = SocketState.DISCONNECTED
            }
            connect()
        }
    }

    fun on(event: String, listener: Emitter.Listener) {
        socket?.on(event, listener)
    }

    fun off(event: String) {
        socket?.off(event)
    }

    fun off(event: String, listener: Emitter.Listener) {
        socket?.off(event, listener)
    }

    fun emit(event: String, data: JSONObject) {
        socket?.emit(event, data)
    }

    fun emit(event: String, data: Int) {
        socket?.emit(event, data)
    }

    fun isConnected(): Boolean = socket?.connected() == true

    @Synchronized
    fun disconnect() {
        socket?.disconnect()
        socket?.off()
        socket = null
        currentToken = ""
        mutableState.value = SocketState.DISCONNECTED
    }
}
