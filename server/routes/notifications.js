const express = require("express");
const database = require("../database");
const auth = require("../middleware/auth");

const router = express.Router();

router.get("/unread", auth, async (req, res) => {
    try {
        const userId = Number(req.user.id);

        const data = await database.query(
            `SELECT COUNT(*)::int AS count
             FROM messages m
             JOIN chat_members cm
               ON cm.chat_id = m.chat_id
             WHERE cm.user_id = $1
               AND m.sender_id != $1
               AND m."read" = 0`,
            [userId]
        );

        return res.json({
            success: true,
            count: data[0]?.count || 0
        });

    } catch (error) {
        console.error("Unread notifications error:", error.message);

        return res.status(500).json({
            success: false,
            message: "Could not load notifications"
        });
    }
});

module.exports = router;
