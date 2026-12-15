from pathlib import Path
import shutil

path = Path("web/src/style.css")
css = path.read_text(encoding="utf-8")

if "/* RevOx responsive navigation and fixed chat header */" in css:
    raise SystemExit("Патч уже добавлен. Повторно применять не нужно.")

required = [".app-shell", ".side-nav", ".conversation-header", ".messages-area", "@media (max-width: 700px)"]
for selector in required:
    if selector not in css:
        raise SystemExit(f"ОШИБКА: не найден селектор {selector}. Файл не изменён.")

patch = r"""

/* RevOx responsive navigation and fixed chat header */

.app-shell {
  height: 100dvh;
  min-height: 0;
  overflow: hidden;
}

.sidebar {
  min-height: 0;
  overflow: hidden;
}

.chat-list,
.contact-list {
  min-height: 0;
}

.side-nav {
  flex-shrink: 0;
  margin-top: auto;
}

.conversation {
  height: 100dvh;
  min-height: 0;
  overflow: hidden;
}

.conversation-header {
  position: sticky;
  top: 0;
  z-index: 30;
  flex-shrink: 0;
}

.messages-area {
  min-height: 0;
  overscroll-behavior: contain;
}

.composer {
  flex-shrink: 0;
}

@media (max-width: 700px) {
  .sidebar {
    height: 100dvh;
    min-height: 0;
    padding-bottom: max(8px, env(safe-area-inset-bottom));
  }

  .side-nav {
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 2px;
    margin: 0 -4px;
    padding: 8px 0 max(6px, env(safe-area-inset-bottom));
    border-top: 1px solid var(--border);
    background: #101116;
  }

  .nav-item {
    min-width: 0;
    flex-direction: column;
    justify-content: center;
    gap: 5px;
    padding: 8px 2px;
    border-radius: 10px;
    font-size: 10px;
    text-align: center;
  }

  .nav-item svg {
    flex-shrink: 0;
  }

  .account {
    display: none;
  }

  .conversation {
    height: 100dvh;
    min-height: 0;
  }

  .conversation-header {
    position: sticky;
    top: 0;
    z-index: 40;
    height: 67px;
    padding: 0 12px;
  }

  .messages-area {
    min-height: 0;
    overscroll-behavior: contain;
  }

  .composer {
    margin-bottom: max(12px, env(safe-area-inset-bottom));
  }
}
"""

shutil.copy2(path, path.with_name(path.name + ".backup"))
path.write_text(css + patch, encoding="utf-8")
print("Успешно: закреплена шапка чата и адаптирована навигация.")
print("Резервная копия style.css.backup создана.")
