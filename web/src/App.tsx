import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { io } from "socket.io-client";
import type { Socket } from "socket.io-client";
import {
  Search, Plus, MessageCircle, Users, Settings, UserRound,
  Send, Paperclip, MoreHorizontal, Phone, Video,
  CheckCheck, ArrowLeft, LogOut, Mail, LockKeyhole,
  ArrowRight, X, LoaderCircle, RefreshCw
} from "lucide-react";

const API = "https://revox-yuyn.onrender.com";

type User = {
  id: number;
  email: string;
  username?: string;
  first_name?: string;
  last_name?: string;
  avatar?: string;
};

type Chat = {
  id: number;
  first_name?: string;
  last_name?: string;
  username?: string;
  avatar?: string;
  last_message?: string;
};

type Contact = User;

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
  type?: "text" | "image" | "video";
  media?: Media | null;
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
  const colors = ["#6551a0", "#477c91", "#8061a9", "#956a58", "#527b68"];
  return colors[Math.abs(id) % colors.length];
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

function MediaPreview({ media, token }: { media: Media; token: string }) {
  const [src, setSrc] = useState("");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let objectUrl = "";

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

  if (failed) return <div>Не удалось загрузить файл</div>;
  if (!src) return <div>Загрузка файла...</div>;

  if (media.mime_type.startsWith("video/")) {
    return (
      <video
        src={src}
        controls
        playsInline
        style={{ display: "block", maxWidth: "100%", maxHeight: 360, borderRadius: 12, marginBottom: 8 }}
      />
    );
  }

  return (
    <img
      src={src}
      alt="Изображение"
      style={{ display: "block", maxWidth: "100%", maxHeight: 360, objectFit: "contain", borderRadius: 12, marginBottom: 8 }}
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
  const [activeChat, setActiveChat] = useState<number | null>(null);
  const [messages, setMessages] = useState<Record<number, Message[]>>({});
  const [message, setMessage] = useState("");
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [tab, setTab] = useState("chats");
  const [search, setSearch] = useState("");
  const [contactSearch, setContactSearch] = useState("");
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [mobileChatOpen, setMobileChatOpen] = useState(false);

  const socketRef = useRef<Socket | null>(null);

  const selected = chats.find(chat => chat.id === activeChat);
  const currentMessages = activeChat ? messages[activeChat] || [] : [];

  function saveSession(newToken: string, newUser: User) {
    localStorage.setItem("revox_token", newToken);
    setToken(newToken);
    setUser(newUser);
    setError("");
  }

  function logout() {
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

  // Входим в комнату выбранного чата и загружаем его историю.
  useEffect(() => {
    if (!activeChat || !token) return;

    socketRef.current?.emit("joinChat", activeChat);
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
      "video/webm"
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
              last_message: file.type.startsWith("video/") ? "Видео" : "Фото"
            }
          : chat
      ));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ошибка отправки файла.");
    } finally {
      setUploading(false);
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
          <div className="auth-brand">
            <div className="brand-icon">R</div>
            <span>RevOx</span>
            <span className="brand-version">BETA</span>
          </div>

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
        <div className="brand">
          <div className="brand-icon">R</div>
          <span>RevOx</span>
          <span className="brand-version">BETA</span>
        </div>

        <div className="sidebar-heading">
          <div>
            <h1>{tab === "chats" ? "Сообщения" :
              tab === "contacts" ? "Контакты" :
                tab === "profile" ? "Профиль" : "Настройки"}</h1>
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

            <div className="chat-list">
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
                      <span>{chat.last_message || "Начните общение"}</span>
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

        {tab === "profile" && (
          <div className="profile-panel">
            <div className="profile-avatar">
              {(user ? userName(user) : "R").slice(0, 1).toUpperCase()}
            </div>
            <h2>{user ? userName(user) : "Аккаунт"}</h2>
            <p>{user?.email}</p>
            {user?.username && <span>@{user.username}</span>}
          </div>
        )}

        {tab === "settings" && (
          <div className="settings-panel">
            <div className="settings-item">
              <div><strong>Аккаунт</strong><span>{user?.email}</span></div>
              <UserRound size={19} />
            </div>
            <div className="settings-item">
              <div><strong>Подключение</strong><span>RevOx API</span></div>
              <span className="connection-dot" />
            </div>
            <button className="logout-button" onClick={logout}>
              <LogOut size={18} /> Выйти из аккаунта
            </button>
          </div>
        )}

        <nav className="side-nav">
          {[
            { id: "chats", label: "Сообщения", icon: MessageCircle },
            { id: "contacts", label: "Контакты", icon: Users },
            { id: "profile", label: "Профиль", icon: UserRound },
            { id: "settings", label: "Настройки", icon: Settings }
          ].map(item => {
            const Icon = item.icon;
            return (
              <button key={item.id}
                className={tab === item.id ? "nav-item selected" : "nav-item"}
                onClick={() => {
                  setTab(item.id);
                  setMobileChatOpen(false);
                }}>
                <Icon size={19} />
                <span>{item.label}</span>
              </button>
            );
          })}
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
              <div className="avatar" style={{ background: avatarColor(selected.id) }}>
                {chatName(selected).slice(0, 1).toUpperCase()}
              </div>
              <div className="header-person">
                <strong>{chatName(selected)}</strong>
                <span>Личный чат</span>
              </div>
              <div className="header-actions">
                <button className="icon-button" title="Позвонить"><Phone size={19} /></button>
                <button className="icon-button" title="Видеозвонок"><Video size={20} /></button>
                <button className="icon-button" title="Дополнительно"><MoreHorizontal size={21} /></button>
              </div>
            </header>

            <div className="messages-area">
              {currentMessages.length === 0 ? (
                <div className="empty-state message-empty">
                  <MessageCircle size={30} />
                  <strong>Начните общение</strong>
                  <p>Здесь появятся ваши сообщения.</p>
                </div>
              ) : (
                currentMessages.map(msg => {
                  const mine = Number(msg.sender_id) === Number(user?.id);
                  return (
                    <div className={`message-row ${mine ? "mine" : ""}`} key={msg.id}>
                      <div className="message-bubble">
                        {msg.media && <MediaPreview media={msg.media} token={token} />}
                        {msg.text && <p>{msg.text}</p>}
                        <div className="message-meta">
                          <time>{formatTime(msg.created_at)}</time>
                          {mine && <CheckCheck size={14} />}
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
                accept="image/jpeg,image/png,image/webp,video/mp4,video/webm"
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
              <input
                value={message}
                onChange={e => setMessage(e.target.value)}
                placeholder="Написать сообщение..."
              />
              <button type="submit" className="send-button"
                disabled={!message.trim()} title="Отправить">
                <Send size={18} />
              </button>
            </form>
          </>
        ) : (
          <div className="welcome-screen">
            <div className="welcome-logo">R</div>
            <h2>Добро пожаловать в RevOx</h2>
            <p>Выберите чат или найдите пользователя, чтобы начать общение.</p>
            <button className="small-button" onClick={() => {
              setTab("contacts");
              setMobileChatOpen(false);
            }}>
              <Plus size={16} /> Новый диалог
            </button>
          </div>
        )}
      </section>

      {error && (
        <div className="toast-error">
          <span>{error}</span>
          <button onClick={() => setError("")}><X size={17} /></button>
        </div>
      )}
    </main>
  );
}
