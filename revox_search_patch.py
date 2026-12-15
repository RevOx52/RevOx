from pathlib import Path
import shutil

path = Path("web/src/App.tsx")
source = path.read_text(encoding="utf-8")

changes = [
('''  const [chatMenuOpen, setChatMenuOpen] = useState(false);''',
'''  const [chatMenuOpen, setChatMenuOpen] = useState(false);
  const [chatSearchOpen, setChatSearchOpen] = useState(false);
  const [chatSearchQuery, setChatSearchQuery] = useState("");'''),

('''  const currentMessages = activeChat ? messages[activeChat] || [] : [];''',
'''  const currentMessages = activeChat ? messages[activeChat] || [] : [];
  const visibleMessages = chatSearchQuery.trim()
    ? currentMessages.filter(item =>
        (item.text || "").toLowerCase().includes(chatSearchQuery.trim().toLowerCase())
      )
    : currentMessages;'''),

('''                        { label: "Профиль собеседника", action: () => { setChatMenuOpen(false); void openPeerProfile(); } },''',
'''                        { label: "Профиль собеседника", action: () => { setChatMenuOpen(false); void openPeerProfile(); } },
                        { label: "Поиск по сообщениям", action: () => { setChatMenuOpen(false); setChatSearchQuery(""); setChatSearchOpen(true); } },'''),

('''            <div className="messages-area">
              {currentMessages.length === 0 ? (''',
'''            <div className="messages-area">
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
              {visibleMessages.length === 0 ? ('''),

('''                  <strong>Начните общение</strong>
                  <p>Здесь появятся ваши сообщения.</p>''',
'''                  <strong>{chatSearchQuery.trim() ? "Ничего не найдено" : "Начните общение"}</strong>
                  <p>{chatSearchQuery.trim() ? "Попробуйте изменить поисковый запрос." : "Здесь появятся ваши сообщения."}</p>'''),

('''                currentMessages.map(msg => {''',
'''                visibleMessages.map(msg => {''')
]

for old, new in changes:
    count = source.count(old)
    if count != 1:
        raise SystemExit(f"ОШИБКА: участок найден {count} раз(а), ожидался 1. Файл не изменён.")

shutil.copy2(path, path.with_name(path.name + ".backup"))

for old, new in changes:
    source = source.replace(old, new, 1)

path.write_text(source, encoding="utf-8")
print("Успешно: поиск по сообщениям добавлен.")
