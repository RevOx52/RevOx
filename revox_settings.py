from pathlib import Path

root = Path.cwd()
db = root / "server/database.js"
server = root / "server/server.js"
route = root / "server/routes/settings.js"

if not db.exists() or not server.exists():
    raise SystemExit("Ошибка: запусти скрипт из корня RevOx")

s = db.read_text()
if "CREATE TABLE IF NOT EXISTS user_settings" not in s:
    marker = "CREATE TABLE IF NOT EXISTS turn_credentials"
    if marker not in s:
        raise SystemExit("Не найден блок turn_credentials")
    s = s.replace(marker, """
            CREATE TABLE IF NOT EXISTS user_settings (
                user_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
                settings JSONB NOT NULL DEFAULT '{}'::jsonb,
                updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            );

            """ + marker, 1)
    db.write_text(s)

route.write_text(r'''const express = require("express");
const router = express.Router();
const database = require("../database");
const auth = require("../middleware/auth");

const DEFAULTS = {
    notifications: true,
    messageNotifications: true,
    groupNotifications: true,
    callNotifications: true,
    sound: true,
    vibration: true,
    messagePreview: true,
    readReceipts: true,
    lastSeen: "contacts",
    callsPrivacy: "contacts",
    groupInvites: "contacts",
    animations: true,
    textSize: "normal",
    autoDownloadPhotos: "wifi",
    autoDownloadVideos: "wifi",
    autoDownloadVoice: true,
    saveToGallery: false,
    archiveOnSwipe: true
};

router.use(auth);

router.get("/", async (req, res) => {
    try {
        const rows = await database.query(
            "SELECT settings FROM user_settings WHERE user_id = $1",
            [req.user.id]
        );
        res.json({
            success: true,
            settings: { ...DEFAULTS, ...(rows[0]?.settings || {}) }
        });
    } catch (error) {
        console.error("Settings load error:", error);
        res.status(500).json({ success: false, message: "Не удалось загрузить настройки" });
    }
});

router.put("/", async (req, res) => {
    try {
        const incoming = req.body?.settings;
        if (!incoming || typeof incoming !== "object" || Array.isArray(incoming)) {
            return res.status(400).json({ success: false, message: "Некорректные настройки" });
        }

        const clean = {};
        for (const key of Object.keys(DEFAULTS)) {
            if (Object.prototype.hasOwnProperty.call(incoming, key)) {
                clean[key] = incoming[key];
            }
        }

        const merged = { ...DEFAULTS, ...clean };
        await database.query(
            `INSERT INTO user_settings (user_id, settings, updated_at)
             VALUES ($1, $2::jsonb, NOW())
             ON CONFLICT (user_id)
             DO UPDATE SET settings = $2::jsonb, updated_at = NOW()`,
            [req.user.id, JSON.stringify(merged)]
        );

        res.json({ success: true, settings: merged });
    } catch (error) {
        console.error("Settings save error:", error);
        res.status(500).json({ success: false, message: "Не удалось сохранить настройки" });
    }
});

module.exports = router;
''')

s = server.read_text()
if 'const settingsRoute = require("./routes/settings");' not in s:
    marker = 'const sessionsRoute = require("./routes/sessions");'
    if marker not in s:
        raise SystemExit("Не найден sessionsRoute")
    s = s.replace(marker, marker + '\nconst settingsRoute = require("./routes/settings");', 1)

if 'app.use("/api/settings", settingsRoute);' not in s:
    marker = 'app.use("/api/sessions", sessionsRoute);'
    if marker not in s:
        raise SystemExit("Не найден маршрут sessions")
    s = s.replace(marker, marker + '\napp.use("/api/settings", settingsRoute);', 1)

server.write_text(s)
print("OK: серверный API настроек добавлен.")
