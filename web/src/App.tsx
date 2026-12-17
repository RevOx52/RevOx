import { useEffect, useRef, useState } from "react";
import type { FormEvent, PointerEvent } from "react";
import { io } from "socket.io-client";
import type { Socket } from "socket.io-client";
import {
  Search, Plus, MessageCircle, Users, Settings, UserRound, PhoneOff,
  Send, Paperclip, MoreHorizontal, Phone, Video,
  Check, CheckCheck, ArrowLeft, LogOut, Mail, LockKeyhole, Play, Pause,
  ArrowRight, X, LoaderCircle, RefreshCw, Mic, MicOff, VideoOff
} from "lucide-react";

const API = "https://revox-yuyn.onrender.com";

type User = {
  id: number;
  email: string;
  username?: string;
  first_name?: string;
  last_name?: string;
  avatar?: string;
  online?: boolean;
  last_seen?: string | null;
};

type Chat = {
  id: number;
  other_user_id?: number;
  first_name?: string;
  last_name?: string;
  username?: string;
  avatar?: string;
  last_message?: string;
  online?: boolean;
  last_seen?: string | null;
};

type Contact = User;

type DeviceSession = {
  id: string;
  device_name?: string | null;
  user_agent?: string | null;
  ip_address?: string | null;
  created_at?: string;
  last_used_at?: string;
  expires_at?: string;
};

type Media = {
  id: number;
  mime_type: string;
  size_bytes: number;
  url: string;
};

type Message = {
  id: number;
  chat_id: number;
  sender_id: number;
  text: string;
  created_at: string;
  read?: number;
  type?: "text" | "image" | "video" | "audio";
  media?: Media | null;
};

type CallState = {
  callId: string;
  chatId: number;
  peerUserId: number;
  peerName: string;
  video: boolean;
  direction: "incoming" | "outgoing";
  status: "incoming" | "calling" | "connecting" | "active";
};

async function request<T>(
  path: string,
  token?: string,
  body?: unknown
): Promise<T> {
  const response = await fetch(`${API}${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });

  const data = await response.json();

  if (!response.ok || data.success === false) {
    throw new Error(data.message || `Ошибка сервера: ${response.status}`);
  }

  return data as T;
}

function chatName(chat: Chat) {
  return [chat.first_name, chat.last_name].filter(Boolean).join(" ")
    || chat.username
    || "Пользователь";
}

function userName(user: User) {
  return [user.first_name, user.last_name].filter(Boolean).join(" ")
    || user.username
    || user.email;
}

function avatarColor(id: number) {
  const shades = ["#55585e", "#686b71", "#777a80", "#484b50", "#606369"];
  return shades[Math.abs(id) % shades.length];
}

function formatTime(value?: string) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString("ru-RU", {
    hour: "2-digit",
    minute: "2-digit"
  });
}

function formatAudioTime(value: number) {
  if (!Number.isFinite(value) || value < 0) return "0:00";
  const minutes = Math.floor(value / 60);
  const seconds = Math.floor(value % 60).toString().padStart(2, "0");
  return `${minutes}:${seconds}`;
}

function MediaPreview({ media, token }: { media: Media; token: string }) {
  const [src, setSrc] = useState("");
  const [failed, setFailed] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    let objectUrl = "";

    setSrc("");
    setFailed(false);
    setPlaying(false);
    setDuration(0);
    setCurrentTime(0);

    fetch(`${API}${media.url}`, {
      headers: { Authorization: `Bearer ${token}` }
    })
      .then(response => {
        if (!response.ok) throw new Error("Не удалось загрузить файл");
        return response.blob();
      })
      .then(blob => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setSrc(objectUrl);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [media.url, token]);

  if (failed) return <div className="media-error">Не удалось загрузить файл</div>;
  if (!src) return <div className="media-loading">Загрузка файла...</div>;

  if (media.mime_type.startsWith("audio/")) {
    const progress = duration > 0 ? (currentTime / duration) * 100 : 0;
    const bars = Array.from({ length: 42 }, (_, index) => {
      const wave = Math.abs(Math.sin((index + 1) * 12.9898 + media.id * 4.17));
      return 5 + Math.round(wave * 17);
    });

    function togglePlayback() {
      const audio = audioRef.current;
      if (!audio) return;

      if (audio.paused) {
        void audio.play().catch(() => setPlaying(false));
      } else {
        audio.pause();
      }
    }

    function seekWave(event: React.MouseEvent<HTMLDivElement>) {
      const audio = audioRef.current;
      if (!audio || !Number.isFinite(audio.duration)) return;

      const rect = event.currentTarget.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
      audio.currentTime = ratio * audio.duration;
      setCurrentTime(audio.currentTime);
    }

    return (
      <div className="voice-player REV0X_CALL_VOICE_PLAYER_V1">
        <audio
          ref={audioRef}
          src={src}
          preload="metadata"
          onLoadedMetadata={event => {
            const value = event.currentTarget.duration;
            if (Number.isFinite(value)) setDuration(value);
          }}
          onTimeUpdate={event => setCurrentTime(event.currentTarget.currentTime)}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => {
            setPlaying(false);
            setCurrentTime(0);
          }}
        />

        <button
          type="button"
          className="voice-play-button"
          onClick={togglePlayback}
          aria-label={playing ? "Пауза" : "Воспроизвести голосовое сообщение"}
        >
          {playing ? <Pause size={21} fill="currentColor" /> : <Play size={21} fill="currentColor" />}
        </button>

        <div className="voice-player-main">
          <div
            className="voice-wave"
            role="slider"
            aria-label="Позиция воспроизведения"
            aria-valuemin={0}
            aria-valuemax={Math.round(duration)}
            aria-valuenow={Math.round(currentTime)}
            tabIndex={0}
            onClick={seekWave}
            onKeyDown={event => {
              const audio = audioRef.current;
              if (!audio || !Number.isFinite(audio.duration)) return;
              if (event.key === "ArrowRight") audio.currentTime = Math.min(audio.duration, audio.currentTime + 5);
              if (event.key === "ArrowLeft") audio.currentTime = Math.max(0, audio.currentTime - 5);
            }}
          >
            {bars.map((height, index) => (
              <span
                key={index}
                className={index / bars.length <= progress / 100 ? "voice-wave-bar played" : "voice-wave-bar"}
                style={{ height: `${height}px` }}
              />
            ))}
          </div>

          <div className="voice-player-meta">
            <span>{formatAudioTime(playing || currentTime > 0 ? currentTime : duration)}</span>
            <span>{formatAudioTime(duration)}</span>
          </div>
        </div>
      </div>
    );
  }

  if (media.mime_type.startsWith("video/")) {
    return (
      <video
        src={src}
        controls
        playsInline
        className="media-video"
      />
    );
  }

  return (
    <img
      src={src}
      alt="Изображение"
      className="media-image"
    />
  );
}

export default function App() {
  const [token, setToken] = useState(
    () => localStorage.getItem("revox_token") || ""
  );
  const [user, setUser] = useState<User | null>(null);

  const [authStep, setAuthStep] = useState<"email" | "code" | "profile">(
    "email"
  );
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [username, setUsername] = useState("");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [chats, setChats] = useState<Chat[]>([]);
  const [onlineUsers, setOnlineUsers] = useState<Record<number, boolean>>({});
  const chatsRef = useRef<Chat[]>([]);
  const [activeChat, setActiveChat] = useState<number | null>(null);
  const [messages, setMessages] = useState<Record<number, Message[]>>({});
  const [message, setMessage] = useState("");
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [recording, setRecording] = useState(false);
  const [recordingLocked, setRecordingLocked] = useState(false);
  const [recordedAudio, setRecordedAudio] = useState<File | null>(null);
  const [audioPreviewUrl, setAudioPreviewUrl] = useState("");
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordingStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const pointerStartYRef = useRef(0);
  const recordingLockedRef = useRef(false);
  const sendAfterRecordingRef = useRef(false);

  const [callState, setCallState] = useState<CallState | null>(null);
  const [callDuration, setCallDuration] = useState(0);
  const [micMuted, setMicMuted] = useState(false);
  const [cameraEnabled, setCameraEnabled] = useState(true);
  const [cameraFacing, setCameraFacing] = useState<"user" | "environment">("user");
  const callStartedAtRef = useRef<number | null>(null);

  const callRef = useRef<CallState | null>(null);
  const peerRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);

  const [tab, setTab] = useState("chats");
  // REV0X_UNIFIED_SETTINGS_V1
  const [showLastMessage, setShowLastMessage] = useState(
    () => localStorage.getItem("revox_show_last_message") !== "false"
  );
  const [compactChatList, setCompactChatList] = useState(
    () => localStorage.getItem("revox_compact_chats") === "true"
  );
  const [confirmDeleteChat, setConfirmDeleteChat] = useState(
    () => localStorage.getItem("revox_confirm_delete") !== "false"
  );
  const [search, setSearch] = useState("");
  const [contactSearch, setContactSearch] = useState("");
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [mobileChatOpen, setMobileChatOpen] = useState(false);
  const [sessions, setSessions] = useState<DeviceSession[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [sessionAction, setSessionAction] = useState("");
  const [viewedProfile, setViewedProfile] = useState<User | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [chatMenuOpen, setChatMenuOpen] = useState(false);
  const [chatSearchOpen, setChatSearchOpen] = useState(false);
  const [chatSearchQuery, setChatSearchQuery] = useState("");

  const socketRef = useRef<Socket | null>(null);
  const chatMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!chatMenuOpen) return;

    function handleOutsideClick(event: globalThis.PointerEvent) {
      if (
        event.target instanceof Node &&
        !chatMenuRef.current?.contains(event.target)
      ) {
        setChatMenuOpen(false);
      }
    }

    function handleEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setChatMenuOpen(false);
    }

    document.addEventListener("pointerdown", handleOutsideClick);
    document.addEventListener("keydown", handleEscape);

    return () => {
      document.removeEventListener("pointerdown", handleOutsideClick);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [chatMenuOpen]);


  useEffect(() => {
    localStorage.setItem("revox_show_last_message", String(showLastMessage));
    localStorage.setItem("revox_compact_chats", String(compactChatList));
    localStorage.setItem("revox_confirm_delete", String(confirmDeleteChat));
  }, [showLastMessage, compactChatList, confirmDeleteChat]);

  useEffect(() => {
    chatsRef.current = chats;
  }, [chats]);

  const selected = chats.find(chat => chat.id === activeChat);
  const currentMessages = activeChat ? messages[activeChat] || [] : [];
  const visibleMessages = chatSearchQuery.trim()
    ? currentMessages.filter(item =>
        (item.text || "").toLowerCase().includes(chatSearchQuery.trim().toLowerCase())
      )
    : currentMessages;

  async function openPeerProfile() {
    const peerId = selected?.other_user_id;
    if (!peerId || profileLoading) return;

    setProfileLoading(true);
    setError("");

    try {
      const result = await request<{
        success: boolean;
        user: User;
      }>(`/api/user/${peerId}`, token);

      setViewedProfile(result.user);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Не удалось загрузить профиль."
      );
    } finally {
      setProfileLoading(false);
    }
  }

  async function clearChatHistory() {
    if (!activeChat || !window.confirm("Очистить историю этого чата только у себя?")) return;
    try {
      const response = await fetch(`${API}/api/chats/${activeChat}/history`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` }
      });
      const result = await response.json();
      if (!response.ok || result.success === false) {
        throw new Error(result.message || "Не удалось очистить историю.");
      }
      setMessages(prev => ({ ...prev, [activeChat]: [] }));
      setChatMenuOpen(false);
      setNotice("История чата очищена.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ошибка очистки истории.");
    }
  }

  async function deleteCurrentChat() {
    if (!activeChat || (confirmDeleteChat && !window.confirm("Удалить этот чат из вашего списка?"))) return;
    try {
      const response = await fetch(`${API}/api/chats/${activeChat}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` }
      });
      const result = await response.json();
      if (!response.ok || result.success === false) {
        throw new Error(result.message || "Не удалось удалить чат.");
      }
      setChats(prev => prev.filter(chat => chat.id !== activeChat));
      setMessages(prev => {
        const next = { ...prev };
        delete next[activeChat];
        return next;
      });
      setActiveChat(null);
      setMobileChatOpen(false);
      setChatMenuOpen(false);
      setNotice("Чат удалён из вашего списка.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ошибка удаления чата.");
    }
  }

  function updateCall(next: CallState | null) {
    callRef.current = next;
    setCallState(next);
  }

  function cleanupCall(notifyPeer = false) {
    const current = callRef.current;

    if (notifyPeer && current) {
      socketRef.current?.emit("call:end", {
        chatId: current.chatId,
        targetUserId: current.peerUserId,
        callId: current.callId
      });
    }

    peerRef.current?.close();
    peerRef.current = null;

    localStreamRef.current?.getTracks().forEach(track => track.stop());
    localStreamRef.current = null;

    remoteStreamRef.current = null;
    pendingIceRef.current = [];

    if (remoteVideoRef.current) {
      remoteVideoRef.current.srcObject = null;
    }

    if (remoteAudioRef.current) {
      remoteAudioRef.current.srcObject = null;
    }

    if (localVideoRef.current) {
      localVideoRef.current.srcObject = null;
    }

    updateCall(null);
  }

  function endCall() {
    cleanupCall(true);
    setMicMuted(false);
    setCameraEnabled(true);
    setCallDuration(0);
    callStartedAtRef.current = null;
  }

  function toggleMicrophone() {
    const next = !micMuted;
    localStreamRef.current?.getAudioTracks().forEach(track => {
      track.enabled = !next;
    });
    setMicMuted(next);
  }

  function toggleCamera() {
    const next = !cameraEnabled;
    localStreamRef.current?.getVideoTracks().forEach(track => {
      track.enabled = next;
    });
    setCameraEnabled(next);
  }

  async function switchCamera() {
    const call = callRef.current;
    if (!call?.video || !localStreamRef.current || !peerRef.current) return;

    try {
      const nextFacing = cameraFacing === "user" ? "environment" : "user";
      const newStream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { exact: nextFacing } }
      });

      const newTrack = newStream.getVideoTracks()[0];
      if (!newTrack) throw new Error("Камера не найдена.");

      const sender = peerRef.current.getSenders().find(
        item => item.track?.kind === "video"
      );

      if (!sender) {
        newTrack.stop();
        throw new Error("Видеоканал ещё не готов.");
      }

      await sender.replaceTrack(newTrack);

      const oldTracks = localStreamRef.current.getVideoTracks();
      oldTracks.forEach(track => {
        localStreamRef.current?.removeTrack(track);
        track.stop();
      });

      localStreamRef.current.addTrack(newTrack);
      newTrack.enabled = cameraEnabled;

      if (localVideoRef.current) {
        localVideoRef.current.srcObject = localStreamRef.current;
      }

      setCameraFacing(nextFacing);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Не удалось переключить камеру."
      );
    }
  }

  function rejectIncomingCall() {
    const current = callRef.current;
    if (!current) return;

    socketRef.current?.emit("call:reject", {
      chatId: current.chatId,
      targetUserId: current.peerUserId,
      callId: current.callId
    });

    cleanupCall(false);
  }

  async function createPeerConnection(call: CallState) {
    const config = await request<{
      success: boolean;
      turnEnabled: boolean;
      iceServers: RTCIceServer[];
    }>("/api/calls/ice-servers", token);

    if (!config.iceServers?.length) {
      throw new Error("Сервер не вернул настройки ICE.");
    }

    console.info(
      "RevOx ICE:",
      config.turnEnabled ? "STUN + TURN" : "STUN only — TURN не настроен"
    );

    const pc = new RTCPeerConnection({
      iceServers: config.iceServers,
      iceCandidatePoolSize: 4
    });

    localStreamRef.current?.getTracks().forEach(track => {
      pc.addTrack(track, localStreamRef.current!);
    });

    pc.ontrack = event => {
      remoteStreamRef.current =
        event.streams[0] || new MediaStream([event.track]);

      if (remoteVideoRef.current) {
        remoteVideoRef.current.srcObject = remoteStreamRef.current;
      }

      if (remoteAudioRef.current) {
        remoteAudioRef.current.srcObject = remoteStreamRef.current;
      }

      const current = callRef.current;

      if (current && current.callId === call.callId) {
        updateCall({ ...current, status: "active" });
      }
    };

    pc.onicecandidate = event => {
      if (!event.candidate) return;

      socketRef.current?.emit("call:signal", {
        chatId: call.chatId,
        targetUserId: call.peerUserId,
        callId: call.callId,
        kind: "ice",
        data: event.candidate.toJSON()
      });
    };

    pc.oniceconnectionstatechange = () => {
      console.info("RevOx ICE state:", pc.iceConnectionState);
    };

    pc.onicegatheringstatechange = () => {
      console.info("RevOx ICE gathering:", pc.iceGatheringState);
    };

    pc.onconnectionstatechange = () => {
      console.info("RevOx connection:", pc.connectionState);

      if (pc.connectionState === "failed") {
        setError("Не удалось установить соединение. Возможно, нужна поддержка TURN.");
        cleanupCall(true);
      }
    };

    peerRef.current = pc;
    return pc;
  }

  async function startCall(video: boolean) {
    if (!selected || !activeChat || !selected.other_user_id) {
      setError("Не удалось определить собеседника.");
      return;
    }

    if (!socketRef.current?.connected) {
      setError("Нет соединения с сервером.");
      return;
    }

    if (callRef.current) {
      setError("Сначала завершите текущий звонок.");
      return;
    }

    const call: CallState = {
      callId: crypto.randomUUID(),
      chatId: activeChat,
      peerUserId: Number(selected.other_user_id),
      peerName: chatName(selected),
      video,
      direction: "outgoing",
      status: "calling"
    };

    updateCall(call);

    socketRef.current.emit("call:invite", {
      chatId: call.chatId,
      targetUserId: call.peerUserId,
      callId: call.callId,
      video
    });
  }

  async function acceptIncomingCall() {
    const call = callRef.current;

    if (!call || call.direction !== "incoming") return;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: call.video
      });

      if (callRef.current?.callId !== call.callId) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }

      localStreamRef.current = stream;
      await createPeerConnection(call);

      updateCall({
        ...call,
        status: "connecting"
      });

      socketRef.current?.emit("call:accept", {
        chatId: call.chatId,
        targetUserId: call.peerUserId,
        callId: call.callId
      });

    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Не удалось получить доступ к микрофону или камере."
      );

      rejectIncomingCall();
    }
  }

  async function beginCallerOffer(callId: string) {
    const call = callRef.current;

    if (!call || call.callId !== callId) return;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: call.video
      });

      if (callRef.current?.callId !== callId) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }

      localStreamRef.current = stream;

      const pc = await createPeerConnection(call);
      const offer = await pc.createOffer();

      await pc.setLocalDescription(offer);

      socketRef.current?.emit("call:signal", {
        chatId: call.chatId,
        targetUserId: call.peerUserId,
        callId: call.callId,
        kind: "offer",
        data: pc.localDescription
      });

      updateCall({
        ...call,
        status: "connecting"
      });

    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Не удалось начать звонок."
      );

      cleanupCall(true);
    }
  }

  async function handleCallSignal(payload: {
    callId: string;
    kind: "offer" | "answer" | "ice";
    data: RTCSessionDescriptionInit | RTCIceCandidateInit;
  }) {
    const call = callRef.current;
    const pc = peerRef.current;

    if (!call || !pc || call.callId !== payload.callId) return;

    try {
      if (payload.kind === "ice") {
        const candidate = payload.data as RTCIceCandidateInit;

        if (pc.remoteDescription) {
          await pc.addIceCandidate(new RTCIceCandidate(candidate));
        } else {
          pendingIceRef.current.push(candidate);
        }

        return;
      }

      const description =
        payload.data as RTCSessionDescriptionInit;

      await pc.setRemoteDescription(
        new RTCSessionDescription(description)
      );

      for (const candidate of pendingIceRef.current) {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      }

      pendingIceRef.current = [];

      if (payload.kind === "offer") {
        const answer = await pc.createAnswer();

        await pc.setLocalDescription(answer);

        socketRef.current?.emit("call:signal", {
          chatId: call.chatId,
          targetUserId: call.peerUserId,
          callId: call.callId,
          kind: "answer",
          data: pc.localDescription
        });

        updateCall({
          ...call,
          status: "connecting"
        });
      } else {
        updateCall({
          ...call,
          status: "active"
        });
      }

    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Ошибка соединения WebRTC."
      );

      cleanupCall(true);
    }
  }

  useEffect(() => {
    if (callState?.status !== "active") {
      callStartedAtRef.current = null;
      setCallDuration(0);
      return;
    }

    if (callStartedAtRef.current === null) {
      callStartedAtRef.current = Date.now();
    }

    const updateDuration = () => {
      const started = callStartedAtRef.current;
      if (started !== null) {
        setCallDuration(Math.floor((Date.now() - started) / 1000));
      }
    };

    updateDuration();
    const timer = window.setInterval(updateDuration, 1000);
    return () => window.clearInterval(timer);
  }, [callState?.status, callState?.callId]);

  function formatCallDuration(total: number) {
    const minutes = Math.floor(total / 60).toString().padStart(2, "0");
    const seconds = (total % 60).toString().padStart(2, "0");
    return minutes + ":" + seconds;
  }

  function saveSession(newToken: string, newUser: User) {
    localStorage.setItem("revox_token", newToken);
    setToken(newToken);
    setUser(newUser);
    setError("");
  }

  function logout() {
    cleanupCall(false);
    socketRef.current?.disconnect();
    socketRef.current = null;
    localStorage.removeItem("revox_token");
    setToken("");
    setUser(null);
    setChats([]);
    setMessages({});
    setActiveChat(null);
    setMobileChatOpen(false);
    setAuthStep("email");
    setEmail("");
    setCode("");
  }

  async function sendCode(e: FormEvent) {
    e.preventDefault();
    setError("");
    setNotice("");

    if (!email.trim()) {
      setError("Введите email.");
      return;
    }

    setLoading(true);
    try {
      await request("/api/auth/register", undefined, {
        email: email.trim()
      });
      setAuthStep("code");
      setNotice("Код подтверждения отправлен на вашу почту.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось отправить код.");
    } finally {
      setLoading(false);
    }
  }

  async function verifyCode(e: FormEvent) {
    e.preventDefault();
    setError("");
    setNotice("");
    setLoading(true);

    try {
      const result = await request<{
        success: boolean;
        exists: boolean;
        needsRegistration?: boolean;
        token?: string;
        user?: User;
      }>("/api/auth/verify", undefined, {
        email: email.trim(),
        code: code.trim()
      });

      if (result.exists && result.token && result.user) {
        saveSession(result.token, result.user);
      } else if (result.needsRegistration) {
        setAuthStep("profile");
        setNotice("Email подтверждён. Теперь создайте профиль.");
      } else {
        setError("Не удалось подтвердить email.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ошибка проверки кода.");
    } finally {
      setLoading(false);
    }
  }

  async function completeRegistration(e: FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const result = await request<{
        success: boolean;
        token: string;
        user: User;
      }>("/api/auth/complete-registration", undefined, {
        email: email.trim(),
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        username: username.trim()
      });

      saveSession(result.token, result.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ошибка регистрации.");
    } finally {
      setLoading(false);
    }
  }

  async function loadChats(currentToken = token) {
    const result = await request<{ success: boolean; chats: Chat[] }>(
      "/api/chats",
      currentToken
    );
    setChats(result.chats || []);
  }

  async function loadSessions() {
    if (!token) return;

    setSessionsLoading(true);
    try {
      const result = await request<{
        success: boolean;
        sessions: DeviceSession[];
      }>("/api/sessions", token);

      setSessions(result.sessions || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось загрузить сеансы.");
    } finally {
      setSessionsLoading(false);
    }
  }

  async function revokeSession(sessionId: string) {
    if (!token || sessionAction) return;

    setSessionAction(sessionId);
    setError("");

    try {
      const response = await fetch(`${API}/api/sessions/${encodeURIComponent(sessionId)}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` }
      });
      const result = await response.json();

      if (!response.ok || result.success === false) {
        throw new Error(result.message || "Не удалось завершить сеанс.");
      }

      setSessions(prev => prev.filter(session => session.id !== sessionId));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось завершить сеанс.");
    } finally {
      setSessionAction("");
    }
  }

  async function revokeAllSessions() {
    if (!token || sessionAction) return;

    setSessionAction("all");
    setError("");

    try {
      const response = await fetch(`${API}/api/sessions`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` }
      });
      const result = await response.json();

      if (!response.ok || result.success === false) {
        throw new Error(result.message || "Не удалось завершить сеансы.");
      }

      setSessions([]);
      logout();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось завершить сеансы.");
    } finally {
      setSessionAction("");
    }
  }

  useEffect(() => {
    if (tab === "settings" && token) {
      void loadSessions();
    }
  }, [tab, token]);

  async function loadMessages(chatId: number) {
    try {
      const result = await request<{
        success: boolean;
        messages: Message[];
      }>(`/api/messages/${chatId}`, token);

      setMessages(prev => ({
        ...prev,
        [chatId]: result.messages || []
      }));

      const latestIncoming = [...(result.messages || [])]
        .filter(item => Number(item.sender_id) !== Number(user?.id))
        .at(-1);

      if (latestIncoming) {
        await request(`/api/messages/${chatId}/read`, token, {
          upToMessageId: latestIncoming.id
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось загрузить сообщения.");
    }
  }

  // Проверка сохранённой сессии и загрузка профиля.
  useEffect(() => {
    if (!token) return;

    let cancelled = false;

    async function initialize() {
      try {
        const result = await request<{
          success: boolean;
          user: User;
        }>("/api/user/me", token);

        if (cancelled) return;

        setUser(result.user);
        await loadChats(token);
      } catch {
        if (!cancelled) logout();
      }
    }

    initialize();

    return () => {
      cancelled = true;
    };
  }, [token]);

  // Подключение к Socket.IO после авторизации.
  useEffect(() => {
    if (!token) return;

    const socket = io(API, {
      auth: { token },
      transports: ["websocket", "polling"]
    });

    socketRef.current = socket;

    socket.on("connect_error", err => {
      console.error("RevOx socket:", err.message);
    });

    socket.on("user_online", (payload: { userId: number; online: boolean }) => {
      setOnlineUsers(prev => ({ ...prev, [Number(payload.userId)]: true }));
    });

    socket.on("user_offline", (payload: { userId: number; online: boolean }) => {
      setOnlineUsers(prev => ({ ...prev, [Number(payload.userId)]: false }));
    });

    socket.on("user_status", (payload: { userId: number; online: boolean }) => {
      setOnlineUsers(prev => ({
        ...prev,
        [Number(payload.userId)]: Boolean(payload.online)
      }));
    });

    socket.on("messages_read", (payload: {
      chatId: number;
      userId: number;
      upToMessageId: number;
    }) => {
      setMessages(prev => {
        const list = prev[Number(payload.chatId)] || [];
        return {
          ...prev,
          [Number(payload.chatId)]: list.map(item =>
            Number(item.sender_id) === Number(user?.id) &&
            Number(item.id) <= Number(payload.upToMessageId)
              ? { ...item, read: 1 }
              : item
          )
        };
      });
    });

    socket.on("connect", () => {
      const currentChats = chatsRef.current;
      currentChats.forEach(chat => {
        if (chat.other_user_id) socket.emit("get_user_status", chat.other_user_id);
      });
    });

    socket.on("call:incoming", (payload: {
      chatId: number;
      callId: string;
      fromUserId: number;
      fromUserName?: string;
      video: boolean;
    }) => {
      if (callRef.current) {
        socket.emit("call:reject", {
          chatId: payload.chatId,
          targetUserId: payload.fromUserId,
          callId: payload.callId
        });
        return;
      }

      const chat = chatsRef.current.find(item => item.id === payload.chatId);

      updateCall({
        callId: payload.callId,
        chatId: payload.chatId,
        peerUserId: payload.fromUserId,
        peerName: payload.fromUserName?.trim()
          || (chat ? chatName(chat) : "Неизвестный пользователь"),
        video: payload.video,
        direction: "incoming",
        status: "incoming"
      });
    });

    socket.on("call:accepted", (payload: { callId: string }) => {
      void beginCallerOffer(payload.callId);
    });

    socket.on("call:signal", (payload: {
      callId: string;
      kind: "offer" | "answer" | "ice";
      data: RTCSessionDescriptionInit | RTCIceCandidateInit;
    }) => {
      void handleCallSignal(payload);
    });

    socket.on("call:rejected", (payload: { callId: string }) => {
      if (callRef.current?.callId !== payload.callId) return;

      cleanupCall(false);
      setNotice("Собеседник отклонил вызов.");
    });

    socket.on("call:ended", (payload: { callId: string }) => {
      if (callRef.current?.callId !== payload.callId) return;

      cleanupCall(false);
      setNotice("Звонок завершён.");
    });

    socket.on("call:error", (payload: { message?: string }) => {
      setError(payload.message || "Ошибка вызова.");
    });

    socket.on("new_message", (incoming: Message) => {
      const chatId = Number(incoming.chat_id);
      if (!chatId) return;

      setMessages(prev => {
        const existing = prev[chatId] || [];
        if (existing.some(item => item.id === incoming.id)) return prev;

        return {
          ...prev,
          [chatId]: [...existing, incoming]
        };
      });

      setChats(prev => prev.map(chat =>
        chat.id === chatId
          ? {
              ...chat,
              last_message: incoming.text ||
                (incoming.type === "video" ? "Видео" :
                  incoming.type === "image" ? "Фото" : chat.last_message)
            }
          : chat
      ));

      if (incoming.media || incoming.type === "image" || incoming.type === "video") {
        loadMessages(chatId);
      }
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [token]);

  // Подключаем локальный и удалённый видеопотоки к элементам интерфейса.
  useEffect(() => {
    if (localVideoRef.current && localStreamRef.current) {
      localVideoRef.current.srcObject = localStreamRef.current;
    }

    if (remoteVideoRef.current && remoteStreamRef.current) {
      remoteVideoRef.current.srcObject = remoteStreamRef.current;
    }

    if (remoteAudioRef.current && remoteStreamRef.current) {
      remoteAudioRef.current.srcObject = remoteStreamRef.current;
    }
  }, [callState]);

  // Входим в комнату выбранного чата и загружаем его историю.
  useEffect(() => {
    if (!activeChat || !token) return;

    socketRef.current?.emit("joinChat", activeChat);

    const peer = chatsRef.current.find(chat => chat.id === activeChat);
    if (peer?.other_user_id) {
      socketRef.current?.emit("get_user_status", peer.other_user_id);
    }

    loadMessages(activeChat);
  }, [activeChat, token]);

  // Поиск пользователей для создания новых диалогов.
  useEffect(() => {
    if (!token || tab !== "contacts") return;

    const query = contactSearch.trim();
    if (query.length < 2) {
      setContacts([]);
      return;
    }

    let cancelled = false;

    const timer = setTimeout(async () => {
      try {
        const result = await request<{
          success: boolean;
          users: Contact[];
        }>(
          `/api/user/search?q=${encodeURIComponent(query)}`,
          token
        );

        if (!cancelled) setContacts(result.users || []);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Ошибка поиска.");
        }
      }
    }, 350);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [contactSearch, tab, token]);

  async function openContact(contact: Contact) {
    setError("");

    try {
      const result = await request<{
        success: boolean;
        chat_id: number;
      }>("/api/chats/create", token, {
        userId: contact.id
      });

      await loadChats();

      setActiveChat(result.chat_id);
      setTab("chats");
      setMobileChatOpen(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось открыть чат.");
    }
  }

  async function sendMessage(e: FormEvent) {
    e.preventDefault();

    const text = message.trim();
    if (!text || !activeChat) return;

    setMessage("");

    try {
      const result = await request<{
        success: boolean;
        message: Message;
      }>("/api/messages/send", token, {
        chatId: activeChat,
        text
      });

      const sent = result.message;

      setMessages(prev => {
        const existing = prev[activeChat] || [];
        if (existing.some(item => item.id === sent.id)) return prev;

        return {
          ...prev,
          [activeChat]: [...existing, sent]
        };
      });

      setChats(prev => prev.map(chat =>
        chat.id === activeChat
          ? { ...chat, last_message: sent.text }
          : chat
      ));
    } catch (err) {
      setMessage(text);
      setError(err instanceof Error ? err.message : "Не удалось отправить сообщение.");
    }
  }

  async function sendMedia(file: File) {
    if (!activeChat || !token) return;

    const allowed = [
      "image/jpeg",
      "image/png",
      "image/webp",
      "video/mp4",
      "video/webm",
      "audio/webm",
      "audio/mp4",
      "audio/ogg",
      "audio/mpeg",
      "audio/wav",
      "audio/x-wav"
    ];

    if (!allowed.includes(file.type)) {
      setError("Поддерживаются JPG, PNG, WebP, MP4 и WebM.");
      return;
    }

    if (file.size > 25 * 1024 * 1024) {
      setError("Размер файла не должен превышать 25 МБ.");
      return;
    }

    const chatId = activeChat;
    const formData = new FormData();
    formData.append("file", file);
    formData.append("chatId", String(chatId));

    setUploading(true);
    setError("");

    try {
      const response = await fetch(`${API}/api/media/send`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`
        },
        body: formData
      });

      const result = await response.json();

      if (!response.ok || result.success === false) {
        throw new Error(result.message || "Не удалось отправить файл.");
      }

      await loadMessages(chatId);

      setChats(prev => prev.map(chat =>
        chat.id === chatId
          ? {
              ...chat,
              last_message: file.type.startsWith("audio/")
                ? "Голосовое сообщение"
                : file.type.startsWith("video/") ? "Видео" : "Фото"
            }
          : chat
      ));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ошибка отправки файла.");
    } finally {
      setUploading(false);
    }
  }

  function clearRecordedAudio() {
    if (audioPreviewUrl) URL.revokeObjectURL(audioPreviewUrl);
    setAudioPreviewUrl("");
    setRecordedAudio(null);
  }

  function finishVoiceRecording(send: boolean) {
    const recorder = mediaRecorderRef.current;
    if (!recorder || recorder.state === "inactive") return;

    sendAfterRecordingRef.current = send;
    setRecording(false);
    setRecordingLocked(false);
    recordingLockedRef.current = false;

    recordingStreamRef.current?.getTracks().forEach(track => track.stop());
    recordingStreamRef.current = null;

    recorder.stop();
  }

  async function startVoiceRecording(event: PointerEvent<HTMLButtonElement>) {
    event.preventDefault();
    if (recording || uploading || recordedAudio) return;

    pointerStartYRef.current = event.clientY;
    recordingLockedRef.current = false;
    sendAfterRecordingRef.current = false;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      recordingStreamRef.current = stream;

      const supportedTypes = ["audio/webm", "audio/mp4", "audio/ogg"];
      const mimeType = supportedTypes.find(type =>
        MediaRecorder.isTypeSupported(type)
      );

      const recorder = new MediaRecorder(
        stream,
        mimeType ? { mimeType } : undefined
      );

      audioChunksRef.current = [];
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = event => {
        if (event.data.size > 0) audioChunksRef.current.push(event.data);
      };

      recorder.onstop = () => {
        const blob = new Blob(audioChunksRef.current, {
          type: recorder.mimeType || "audio/webm"
        });
        const mime = blob.type.split(";")[0] || "audio/webm";
        const extension = mime === "audio/mp4" ? "m4a"
          : mime === "audio/ogg" ? "ogg" : "webm";

        const file = new File(
          [blob],
          "revox-voice-" + Date.now() + "." + extension,
          { type: mime }
        );

        audioChunksRef.current = [];
        mediaRecorderRef.current = null;

        if (sendAfterRecordingRef.current) {
          sendAfterRecordingRef.current = false;
          void sendMedia(file);
        } else if (file.size > 0) {
          setRecordedAudio(file);
          setAudioPreviewUrl(URL.createObjectURL(file));
        }
      };

      recorder.start();
      setRecording(true);
      setRecordingLocked(false);
    } catch (err) {
      recordingStreamRef.current?.getTracks().forEach(track => track.stop());
      recordingStreamRef.current = null;
      setError(
        err instanceof Error
          ? err.message
          : "Не удалось получить доступ к микрофону."
      );
    }
  }

  function moveVoiceRecording(event: PointerEvent<HTMLButtonElement>) {
    if (!recording || recordingLockedRef.current) return;

    if (event.clientY < pointerStartYRef.current - 75) {
      recordingLockedRef.current = true;
      setRecordingLocked(true);
    }
  }

  function releaseVoiceRecording() {
    if (recording && !recordingLockedRef.current) {
      finishVoiceRecording(false);
    }
  }

  const filteredChats = chats.filter(chat =>
    chatName(chat).toLowerCase().includes(search.toLowerCase())
  );

  // Экран авторизации.
  if (!token) {
    return (
      <main className="auth-page">
        <div className="auth-card">

          <div className="auth-symbol">
            {authStep === "email" ? <Mail /> :
              authStep === "code" ? <LockKeyhole /> : <UserRound />}
          </div>

          <h1>
            {authStep === "email" ? "Добро пожаловать" :
              authStep === "code" ? "Проверьте почту" :
                "Создайте профиль"}
          </h1>

          <p className="auth-description">
            {authStep === "email"
              ? "Введите email, чтобы войти или зарегистрироваться."
              : authStep === "code"
                ? `Мы отправили код подтверждения на ${email}.`
                : "Осталось заполнить несколько данных."}
          </p>

          {error && <div className="alert error">{error}</div>}
          {notice && <div className="alert notice">{notice}</div>}

          {authStep === "email" && (
            <form onSubmit={sendCode} className="auth-form">
              <label>Email</label>
              <input
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="name@example.com"
                autoComplete="email"
                required
              />
              <button className="primary-button" disabled={loading}>
                {loading ? <LoaderCircle className="spin" /> : <>Продолжить <ArrowRight size={17} /></>}
              </button>
            </form>
          )}

          {authStep === "code" && (
            <form onSubmit={verifyCode} className="auth-form">
              <label>Код подтверждения</label>
              <input
                value={code}
                onChange={e => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder="000000"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                required
              />
              <button className="primary-button" disabled={loading || code.length !== 6}>
                {loading ? <LoaderCircle className="spin" /> : <>Подтвердить <ArrowRight size={17} /></>}
              </button>
              <button type="button" className="text-button" onClick={() => {
                setAuthStep("email");
                setCode("");
                setError("");
                setNotice("");
              }}>
                Изменить email
              </button>
            </form>
          )}

          {authStep === "profile" && (
            <form onSubmit={completeRegistration} className="auth-form">
              <label>Имя *</label>
              <input
                value={firstName}
                onChange={e => setFirstName(e.target.value)}
                placeholder="Ваше имя"
                maxLength={80}
                required
              />
              <label>Фамилия</label>
              <input
                value={lastName}
                onChange={e => setLastName(e.target.value)}
                placeholder="Необязательно"
                maxLength={80}
              />
              <label>Имя пользователя</label>
              <input
                value={username}
                onChange={e => setUsername(e.target.value)}
                placeholder="username"
                maxLength={40}
              />
              <button className="primary-button" disabled={loading || !firstName.trim()}>
                {loading ? <LoaderCircle className="spin" /> : <>Создать аккаунт <ArrowRight size={17} /></>}
              </button>
            </form>
          )}

          <div className="auth-footer">
            Защищённое подключение RevOx
          </div>
        </div>
      </main>
    );
  }

  // Основной интерфейс мессенджера.
  return (
    <main className="app-shell">
      <aside className={`sidebar ${mobileChatOpen ? "mobile-hidden" : ""}`}>

        <div className="sidebar-heading">
          <div>
            <h1>{tab === "chats" ? "Сообщения" :
              tab === "contacts" ? "Контакты" :
                tab === "calls" ? "Звонки" : "Настройки"}</h1>
            <p>{tab === "chats" ? `${chats.length} диалогов` : "Ваше пространство"}</p>
          </div>
          {tab === "chats" && (
            <button className="icon-button" title="Найти пользователя"
              onClick={() => setTab("contacts")}>
              <Plus size={20} />
            </button>
          )}
        </div>

        {tab === "chats" && (
          <>
            <div className="search-box">
              <Search size={17} />
              <input
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Поиск чатов..."
              />
            </div>

            <div className={`chat-list ${compactChatList ? "compact" : ""}`}>
              {filteredChats.map(chat => (
                <button
                  className={`chat-item ${activeChat === chat.id ? "active" : ""}`}
                  key={chat.id}
                  onClick={() => {
                    setActiveChat(chat.id);
                    setMobileChatOpen(true);
                  }}
                >
                  <div className="avatar" style={{ background: avatarColor(chat.id) }}>
                    {chatName(chat).slice(0, 1).toUpperCase()}
                  </div>
                  <div className="chat-info">
                    <div className="chat-top">
                      <strong>{chatName(chat)}</strong>
                    </div>
                    <div className="chat-bottom">
                      {showLastMessage && <span>{chat.last_message || "Начните общение"}</span>}
                    </div>
                  </div>
                </button>
              ))}

              {filteredChats.length === 0 && (
                <div className="empty-state">
                  <MessageCircle size={25} />
                  <strong>{search ? "Ничего не найдено" : "Пока нет чатов"}</strong>
                  <p>{search
                    ? "Попробуйте изменить запрос."
                    : "Найдите пользователя в контактах, чтобы начать общение."}</p>
                  {!search && (
                    <button className="small-button" onClick={() => setTab("contacts")}>
                      <Plus size={15} /> Найти собеседника
                    </button>
                  )}
                </div>
              )}
            </div>
          </>
        )}

        {tab === "contacts" && (
          <div className="contacts-panel">
            <div className="search-box">
              <Search size={17} />
              <input
                value={contactSearch}
                onChange={e => setContactSearch(e.target.value)}
                placeholder="Имя, username или email..."
              />
            </div>
            <div className="contact-list">
              {contacts.map(contact => (
                <button className="contact-item" key={contact.id}
                  onClick={() => openContact(contact)}>
                  <div className="avatar" style={{ background: avatarColor(contact.id) }}>
                    {userName(contact).slice(0, 1).toUpperCase()}
                  </div>
                  <div className="contact-info">
                    <strong>{userName(contact)}</strong>
                    <span>{contact.username ? `@${contact.username}` : contact.email}</span>
                  </div>
                  <MessageCircle size={18} />
                </button>
              ))}
              {contactSearch.trim().length < 2 && (
                <div className="empty-state">
                  <Users size={25} />
                  <strong>Поиск пользователей</strong>
                  <p>Введите минимум два символа.</p>
                </div>
              )}
              {contactSearch.trim().length >= 2 && contacts.length === 0 && (
                <div className="empty-state">
                  <strong>Пользователи не найдены</strong>
                </div>
              )}
            </div>
          </div>
        )}

        {tab === "calls" && (
          <div className="calls-panel">
            <div className="calls-empty">
              <Phone size={28} />
              <strong>История звонков</strong>
              <p>Здесь будут отображаться входящие, исходящие и пропущенные вызовы.</p>
            </div>
          </div>
        )}

        {tab === "settings" && (
          <div className="settings-panel">
            <div className="settings-profile-card">
              <div className="profile-avatar">
                {(user ? userName(user) : "R").slice(0, 1).toUpperCase()}
              </div>
              <div className="settings-profile-info">
                <strong>{user ? userName(user) : "Аккаунт"}</strong>
                <span>{user?.email}</span>
                {user?.username && <span>@{user.username}</span>}
              </div>
              <UserRound size={20} />
            </div>

            <div className="settings-section-title">Внешний вид и чаты</div>
            <div className="settings-item">
              <div>
                <strong>Последнее сообщение</strong>
                <span>Показывать текст последнего сообщения в списке чатов</span>
              </div>
              <button
                type="button"
                className={`settings-toggle ${showLastMessage ? "on" : ""}`}
                role="switch"
                aria-checked={showLastMessage}
                onClick={() => setShowLastMessage(value => !value)}
              ><span /></button>
            </div>

            <div className="settings-item">
              <div>
                <strong>Компактный список чатов</strong>
                <span>Уменьшить расстояние между диалогами</span>
              </div>
              <button
                type="button"
                className={`settings-toggle ${compactChatList ? "on" : ""}`}
                role="switch"
                aria-checked={compactChatList}
                onClick={() => setCompactChatList(value => !value)}
              ><span /></button>
            </div>

            <div className="settings-section-title">Безопасность</div>
            <div className="settings-item">
              <div>
                <strong>Подтверждать удаление</strong>
                <span>Спрашивать перед удалением чата</span>
              </div>
              <button
                type="button"
                className={`settings-toggle ${confirmDeleteChat ? "on" : ""}`}
                role="switch"
                aria-checked={confirmDeleteChat}
                onClick={() => setConfirmDeleteChat(value => !value)}
              ><span /></button>
            </div>
            <div className="settings-item">
              <div><strong>Аккаунт</strong><span>{user?.email}</span></div>
              <UserRound size={19} />
            </div>

            <div className="settings-item">
              <div><strong>Подключение</strong><span>RevOx API</span></div>
              <span className="connection-dot" />
            </div>

            <div style={{ marginTop: 22 }}>
              <div style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 12,
                marginBottom: 12
              }}>
                <strong>Активные сеансы</strong>
                <button
                  className="icon-button"
                  title="Обновить список"
                  onClick={() => void loadSessions()}
                  disabled={sessionsLoading || Boolean(sessionAction)}
                >
                  <RefreshCw size={17} />
                </button>
              </div>

              {sessionsLoading ? (
                <div className="empty-state">Загрузка сеансов...</div>
              ) : sessions.length === 0 ? (
                <div className="empty-state">Активных сеансов нет.</div>
              ) : (
                <div style={{ display: "grid", gap: 10 }}>
                  {sessions.map(session => (
                    <div
                      key={session.id}
                      className="settings-item"
                      style={{ alignItems: "flex-start", gap: 12 }}
                    >
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <strong>{session.device_name || "Устройство"}</strong>
                        <span style={{ overflowWrap: "anywhere" }}>
                          {session.user_agent || "Информация об устройстве недоступна"}
                        </span>
                        {session.ip_address && (
                          <span>IP: {session.ip_address}</span>
                        )}
                        {session.last_used_at && (
                          <span>Последняя активность: {formatTime(session.last_used_at)}</span>
                        )}
                      </div>
                      <button
                        className="icon-button"
                        title="Завершить сеанс"
                        disabled={Boolean(sessionAction)}
                        onClick={() => void revokeSession(session.id)}
                      >
                        {sessionAction === session.id
                          ? <LoaderCircle className="spin" size={17} />
                          : <X size={17} />}
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {sessions.length > 0 && (
                <button
                  className="logout-button"
                  style={{ marginTop: 12 }}
                  disabled={Boolean(sessionAction)}
                  onClick={() => {
                    if (window.confirm("Завершить все сеансы? Придётся войти заново.")) {
                      void revokeAllSessions();
                    }
                  }}
                >
                  {sessionAction === "all"
                    ? <LoaderCircle className="spin" size={18} />
                    : <LogOut size={18} />}
                  Завершить все сеансы
                </button>
              )}
            </div>

            <button className="logout-button" onClick={logout}>
              <LogOut size={18} /> Выйти из аккаунта
            </button>
          </div>
        )}



        <nav className="side-nav" aria-label="Основная навигация">
          <button className={tab === "chats" ? "nav-item selected" : "nav-item"}
            onClick={() => { setTab("chats"); setMobileChatOpen(false); }}>
            <MessageCircle size={19} /><span>Сообщения</span>
          </button>
          <button className={tab === "contacts" ? "nav-item selected" : "nav-item"}
            onClick={() => { setTab("contacts"); setMobileChatOpen(false); }}>
            <Users size={19} /><span>Контакты</span>
          </button>
          <button className={tab === "calls" ? "nav-item selected" : "nav-item"}
            onClick={() => { setTab("calls"); setMobileChatOpen(false); }}>
            <Phone size={19} /><span>Звонки</span>
          </button>
          <button className={tab === "settings" ? "nav-item selected" : "nav-item"}
            onClick={() => { setTab("settings"); setMobileChatOpen(false); }}>
            <Settings size={19} /><span>Настройки</span>
          </button>
        </nav>

        <div className="account">
          <div className="avatar account-avatar">
            {(user ? userName(user) : "R").slice(0, 1).toUpperCase()}
          </div>
          <div className="account-info">
            <strong>{user ? userName(user) : "Аккаунт"}</strong>
            <span>{user?.email}</span>
          </div>
          <button className="icon-button" title="Выйти" onClick={logout}>
            <LogOut size={17} />
          </button>
        </div>
      </aside>

      <section className={`conversation ${mobileChatOpen ? "mobile-visible" : ""}`}>
        {selected ? (
          <>
            <header className="conversation-header">
              <button className="mobile-back icon-button"
                onClick={() => setMobileChatOpen(false)}>
                <ArrowLeft size={20} />
              </button>
              <button
                type="button"
                className="avatar"
                title="Открыть профиль"
                onClick={openPeerProfile}
                disabled={profileLoading || !selected.other_user_id}
                style={{
                  background: avatarColor(selected.id),
                  border: 0,
                  cursor: "pointer",
                  font: "inherit"
                }}
              >
                {chatName(selected).slice(0, 1).toUpperCase()}
              </button>
              <div className="header-person">
                <strong>{chatName(selected)}</strong>
                <span>
                  {selected.other_user_id && onlineUsers[selected.other_user_id]
                    ? "в сети"
                    : selected.last_seen
                      ? `был(а) в сети ${formatTime(selected.last_seen)}`
                      : "не в сети"}
                </span>
              </div>
              <div className="header-actions">
                <button
                  className="icon-button"
                  title="Аудиозвонок"
                  onClick={() => startCall(false)}
                >
                  <Phone size={19} />
                </button>
                <button
                  className="icon-button"
                  title="Видеозвонок"
                  onClick={() => startCall(true)}
                >
                  <Video size={20} />
                </button>
                <div ref={chatMenuRef} style={{ position: "relative" }}>
                  <button
                    className="icon-button"
                    title="Дополнительно"
                    aria-expanded={chatMenuOpen}
                    onClick={() => setChatMenuOpen(value => !value)}
                  >
                    <MoreHorizontal size={21} />
                  </button>
                  {chatMenuOpen && (
                    <div
                      role="menu"
                      style={{
                        position: "absolute",
                        right: 0,
                        top: "calc(100% + 10px)",
                        zIndex: 50,
                        width: 230,
                        padding: 6,
                        border: "1px solid rgba(255,255,255,.1)",
                        borderRadius: 14,
                        background: "#17191f",
                        boxShadow: "0 12px 35px rgba(0,0,0,.4)"
                      }}
                    >
                      {[
                        { label: "Профиль собеседника", action: () => { setChatMenuOpen(false); void openPeerProfile(); } },
                        { label: "Поиск по сообщениям", action: () => { setChatMenuOpen(false); setChatSearchQuery(""); setChatSearchOpen(true); } },
                        { label: "Очистить историю", action: () => void clearChatHistory(), danger: true },
                        { label: "Удалить чат", action: () => void deleteCurrentChat(), danger: true }
                      ].map(item => (
                        <button
                          key={item.label}
                          role="menuitem"
                          onClick={item.action}
                          style={{
                            display: "block",
                            width: "100%",
                            padding: "11px 12px",
                            border: 0,
                            borderRadius: 9,
                            background: "transparent",
                            color: item.danger ? "#ff7777" : "#f1f2f5",
                            textAlign: "left",
                            cursor: "pointer",
                            fontSize: 14
                          }}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </header>

            <div className="messages-area">
              {chatSearchOpen && (
                <div style={{
                  display: "flex", alignItems: "center", gap: 9,
                  padding: "9px 12px", marginBottom: 12,
                  border: "1px solid rgba(255,255,255,.12)",
                  borderRadius: 12, background: "rgba(255,255,255,.045)"
                }}>
                  <Search size={18} />
                  <input
                    autoFocus
                    value={chatSearchQuery}
                    onChange={event => setChatSearchQuery(event.target.value)}
                    placeholder="Найти сообщение..."
                    aria-label="Поиск по сообщениям"
                    style={{
                      flex: 1, minWidth: 0, border: 0, outline: 0,
                      background: "transparent", color: "inherit", fontSize: 14
                    }}
                  />
                  <span style={{ color: "#9297a3", fontSize: 12, whiteSpace: "nowrap" }}>
                    {visibleMessages.length}
                  </span>
                  <button
                    type="button"
                    className="icon-button"
                    title="Закрыть поиск"
                    onClick={() => {
                      setChatSearchOpen(false);
                      setChatSearchQuery("");
                    }}
                  >
                    <X size={18} />
                  </button>
                </div>
              )}
              {visibleMessages.length === 0 ? (
                <div className="empty-state message-empty">
                  <MessageCircle size={30} />
                  <strong>{chatSearchQuery.trim() ? "Ничего не найдено" : "Начните общение"}</strong>
                  <p>{chatSearchQuery.trim() ? "Попробуйте изменить поисковый запрос." : "Здесь появятся ваши сообщения."}</p>
                </div>
              ) : (
                visibleMessages.map(msg => {
                  const mine = Number(msg.sender_id) === Number(user?.id);
                  return (
                    <div className={`message-row ${mine ? "mine" : ""}`} key={msg.id}>
                      <div className="message-bubble">
                        {msg.media && <MediaPreview media={msg.media} token={token} />}
                        {msg.text && <p>{msg.text}</p>}
                        <div className="message-meta">
                          <time>{formatTime(msg.created_at)}</time>
                          {mine && (
                            msg.read
                              ? <CheckCheck size={14} color="#55a6ff" />
                              : <Check size={14} />
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <form className="composer" onSubmit={sendMessage}>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,audio/*"
                hidden
                onChange={e => {
                  const file = e.target.files?.[0];
                  if (file) sendMedia(file);
                  e.target.value = "";
                }}
              />
              <button
                type="button"
                className="icon-button"
                title="Прикрепить фото или видео"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
              >
                {uploading ? <LoaderCircle className="spin" size={20} /> : <Paperclip size={20} />}
              </button>
              {recordedAudio ? (
                <div className="voice-preview">
                  <audio src={audioPreviewUrl} controls />
                  <button
                    type="button"
                    className="icon-button"
                    title="Удалить голосовое"
                    onClick={clearRecordedAudio}
                  >
                    <X size={18} />
                  </button>
                  <button
                    type="button"
                    className="send-button"
                    title="Отправить голосовое"
                    disabled={uploading}
                    onClick={() => void sendMedia(recordedAudio)}
                  >
                    {uploading ? <LoaderCircle className="spin" size={18} /> : <Send size={18} />}
                  </button>
                </div>
              ) : (
                <>
                  <input
                    value={message}
                    onChange={e => setMessage(e.target.value)}
                    placeholder={
                      recording
                        ? recordingLocked
                          ? "Запись закреплена — нажмите отправить"
                          : "Отпустите, чтобы завершить запись"
                        : "Написать сообщение..."
                    }
                    disabled={recording}
                  />

                  {recording && recordingLocked ? (
                    <button
                      type="button"
                      className="send-button"
                      title="Завершить и отправить голосовое"
                      onClick={() => finishVoiceRecording(true)}
                    >
                      <Send size={18} />
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        className={recording ? "voice-record-button recording" : "voice-record-button"}
                        title="Удерживайте для записи, проведите вверх для блокировки"
                        disabled={uploading}
                        onPointerDown={startVoiceRecording}
                        onPointerMove={moveVoiceRecording}
                        onPointerUp={releaseVoiceRecording}
                        onPointerCancel={releaseVoiceRecording}
                      >
                        <Mic size={19} />
                      </button>

                      {!recording && (
                        <button
                          type="submit"
                          className="send-button"
                          disabled={!message.trim()}
                          title="Отправить"
                        >
                          <Send size={18} />
                        </button>
                      )}
                    </>
                  )}
                </>
              )}
            </form>
          </>
        ) : (
          <div className="welcome-screen">
            <p>Выберите чат, чтобы начать общение.</p>
            <button className="small-button" onClick={() => {
              setTab("contacts");
              setMobileChatOpen(false);
            }}>
              <Plus size={16} /> Новый диалог
            </button>
          </div>
        )}
      </section>

      {viewedProfile && (
        <div
          onClick={() => setViewedProfile(null)}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 1000,
            display: "grid",
            placeItems: "center",
            padding: 20,
            background: "rgba(0,0,0,0.72)"
          }}
        >
          <section
            onClick={event => event.stopPropagation()}
            style={{
              width: "min(400px, 100%)",
              padding: 24,
              borderRadius: 22,
              color: "#fff",
              background: "#17191f",
              border: "1px solid #343943",
              boxShadow: "0 20px 70px rgba(0,0,0,0.45)"
            }}
          >
            <div style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: 24
            }}>
              <strong style={{ fontSize: 18 }}>Профиль</strong>
              <button
                type="button"
                className="icon-button"
                onClick={() => setViewedProfile(null)}
                title="Закрыть"
              >
                <X size={20} />
              </button>
            </div>

            <div style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 10,
              textAlign: "center"
            }}>
              <div style={{
                width: 88,
                height: 88,
                borderRadius: "50%",
                display: "grid",
                placeItems: "center",
                background: avatarColor(viewedProfile.id),
                fontSize: 34,
                fontWeight: 700
              }}>
                {(viewedProfile.first_name || viewedProfile.username || "?")
                  .slice(0, 1).toUpperCase()}
              </div>

              <strong style={{ fontSize: 21 }}>
                {userName(viewedProfile)}
              </strong>

              {viewedProfile.username && (
                <span style={{ color: "#a5adba" }}>
                  @{viewedProfile.username}
                </span>
              )}

              <span style={{
                color: viewedProfile.online ? "#55d69a" : "#a5adba",
                fontSize: 14,
                marginTop: 6
              }}>
                {viewedProfile.online
                  ? "● В сети"
                  : viewedProfile.last_seen
                    ? `Был(а) в сети ${formatTime(viewedProfile.last_seen)}`
                    : "Не в сети"}
              </span>
            </div>
          </section>
        </div>
      )}

      {callState && (
        <div className="call-overlay">
          <section className={`call-screen ${callState.video ? "video-call-screen" : "audio-call-screen"}`}>
            <header className="call-topline">
              <span>{callState.video ? "Видеозвонок" : "Аудиозвонок"}</span>
              <button className="call-close" onClick={endCall} title="Завершить звонок" aria-label="Завершить звонок">
                <X size={21} />
              </button>
            </header>

            {callState.status !== "incoming" && (
              <audio ref={remoteAudioRef} autoPlay playsInline className="call-audio-output" />
            )}

            {callState.video ? (
              <div className="call-video-stage">
                <video
                  ref={remoteVideoRef}
                  autoPlay
                  playsInline
                  className="call-remote-video"
                />
                <video
                  ref={localVideoRef}
                  autoPlay
                  muted
                  playsInline
                  className="call-local-video"
                />
                {!cameraEnabled && (
                  <div className="camera-disabled-label">Камера выключена</div>
                )}
                <div className="video-call-person">
                  <strong>{callState.peerName}</strong>
                  <span>
                    {callState.status === "incoming" ? "Входящий звонок"
                      : callState.status === "calling" ? "Вызов…"
                      : callState.status === "connecting" ? "Соединение…"
                      : formatCallDuration(callDuration)}
                  </span>
                </div>
              </div>
            ) : (
              <div className="call-person">
                <div className="call-avatar">
                  {callState.peerName.slice(0, 1).toUpperCase()}
                </div>
                <h2>{callState.peerName}</h2>
                <p>
                  {callState.status === "incoming" ? "Входящий звонок"
                    : callState.status === "calling" ? "Вызов…"
                    : callState.status === "connecting" ? "Соединение…"
                    : formatCallDuration(callDuration)}
                </p>
                {callState.status === "calling" && (
                  <span className="call-substatus">Ожидание ответа</span>
                )}
                {callState.status === "connecting" && (
                  <span className="call-substatus">Устанавливаем соединение</span>
                )}
              </div>
            )}

            {callState.status === "incoming" ? (
              <div className="call-controls incoming-controls">
                <button className="call-control reject" onClick={rejectIncomingCall}>
                  <PhoneOff size={25} />
                  <span>Отклонить</span>
                </button>
                <button className="call-control accept" onClick={() => void acceptIncomingCall()}>
                  <Phone size={25} />
                  <span>Принять</span>
                </button>
              </div>
            ) : (
              <div className="call-controls">
                <button
                  className={micMuted ? "call-control active" : "call-control"}
                  onClick={toggleMicrophone}
                >
                  {micMuted ? <MicOff size={24} /> : <Mic size={24} />}
                  <span>{micMuted ? "Включить звук" : "Микрофон"}</span>
                </button>

                {callState.video && (
                  <>
                    <button
                      className={!cameraEnabled ? "call-control active" : "call-control"}
                      onClick={toggleCamera}
                    >
                      {cameraEnabled ? <Video size={24} /> : <VideoOff size={24} />}
                      <span>{cameraEnabled ? "Камера" : "Включить"}</span>
                    </button>
                    <button className="call-control" onClick={() => void switchCamera()}>
                      <RefreshCw size={24} />
                      <span>Развернуть</span>
                    </button>
                  </>
                )}

                <button className="call-control reject end-call-control" onClick={endCall}>
                  <PhoneOff size={25} />
                  <span>Завершить</span>
                </button>
              </div>
            )}
          </section>
        </div>
      )}
      {error && (
        <div className="toast-error">
          <span>{error}</span>
          <button onClick={() => setError("")}><X size={17} /></button>
        </div>
      )}
    </main>
  );
}
