const express = require("express");
const database = require("../database");
const auth = require("../middleware/auth");

const router = express.Router();

// Список активных устройств.
router.get("/", auth, async (req, res) => {
    try {
        await database.init();

        const sessions = await database.query(
            `SELECT id, device_name, user_agent,
                    ip_address, created_at, last_used_at,
                    expires_at,
                    (id = $2::uuid) AS is_current
             FROM user_sessions
             WHERE user_id = $1
               AND revoked_at IS NULL
               AND expires_at > NOW()
             ORDER BY last_used_at DESC`,
            [req.user.id, req.user.sid || null]
        );

        return res.json({
            success: true,
            sessions
        });
    } catch (error) {
        console.error("Sessions list error:", error.message);

        return res.status(500).json({
            success: false,
            message: "Could not load sessions"
        });
    }
});

// Завершение всех остальных сессий, сохраняя текущую.
router.delete("/others", auth, async (req, res) => {
    try {
        if (!req.user.sid) {
            return res.status(409).json({
                success: false,
                message: "Current session cannot be identified. Sign in again."
            });
        }

        const revoked = await database.query(
            `UPDATE user_sessions
             SET revoked_at = NOW()
             WHERE user_id = $1
               AND id <> $2::uuid
               AND revoked_at IS NULL
               AND expires_at > NOW()
             RETURNING id`,
            [req.user.id, req.user.sid]
        );

        return res.json({
            success: true,
            revokedCount: revoked.length
        });
    } catch (error) {
        console.error("Other sessions revoke error:", error.message);

        return res.status(500).json({
            success: false,
            message: "Could not revoke other sessions"
        });
    }
});

// Завершение выбранной сессии.
router.delete("/:sessionId", auth, async (req, res) => {
    try {
        const sessionId = String(req.params.sessionId || "");

        if (
            !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(sessionId)
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid session ID"
            });
        }

        const revoked = await database.query(
            `UPDATE user_sessions
             SET revoked_at = NOW()
             WHERE id = $1
               AND user_id = $2
               AND revoked_at IS NULL
             RETURNING id`,
            [sessionId, req.user.id]
        );

        if (!revoked.length) {
            return res.status(404).json({
                success: false,
                message: "Session not found"
            });
        }

        return res.json({
            success: true
        });
    } catch (error) {
        console.error("Session revoke error:", error.message);

        return res.status(500).json({
            success: false,
            message: "Could not revoke session"
        });
    }
});

// Завершение всех сессий пользователя.
router.delete("/", auth, async (req, res) => {
    try {
        const revoked = await database.query(
            `UPDATE user_sessions
             SET revoked_at = NOW()
             WHERE user_id = $1
               AND revoked_at IS NULL
             RETURNING id`,
            [req.user.id]
        );

        return res.json({
            success: true,
            revokedCount: revoked.length
        });
    } catch (error) {
        console.error("Revoke all sessions error:", error.message);

        return res.status(500).json({
            success: false,
            message: "Could not revoke sessions"
        });
    }
});

module.exports = router;
