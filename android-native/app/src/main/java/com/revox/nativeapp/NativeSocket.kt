package com.revox.nativeapp

import io.socket.client.IO
import io.socket.client.Socket
import io.socket.emitter.Emitter
import org.json.JSONObject
import java.net.URI

object NativeSocket {

    private var socket: Socket? = null
    private var currentToken: String = ""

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
        socket = IO.socket(URI.create(ServerConfig.BASE_URL), options)
        socket?.connect()
    }

    fun on(event: String, listener: Emitter.Listener) {
        socket?.on(event, listener)
    }

    fun off(event: String) {
        socket?.off(event)
    }

    fun emit(event: String, data: JSONObject) {
        socket?.emit(event, data)
    }

    fun isConnected(): Boolean {
        return socket?.connected() == true
    }

    @Synchronized
    fun disconnect() {
        socket?.disconnect()
        socket?.off()
        socket = null
        currentToken = ""
    }
}
