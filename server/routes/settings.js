const express = require("express");
const router = express.Router();
const database = require("../database");
const auth = require("../middleware/auth");

const DEFAULTS = {
    notifications: true,
    messageNotifications: true,
    groupNotifications: true,
    callNotifications: true,
    sound: true,
    sounds: true,
    theme: "system",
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
