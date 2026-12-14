const express = require("express");
const auth = require("../middleware/auth");

const router = express.Router();

router.get("/ice-servers", auth, (req, res) => {
    try {
        const iceServers = [
            {
                urls: "stun:stun.l.google.com:19302"
            }
        ];

        const turnUrls = (process.env.TURN_URLS || "")
            .split(",")
            .map(url => url.trim())
            .filter(url => /^turns?:/i.test(url));

        const username = process.env.TURN_USERNAME;
        const credential = process.env.TURN_CREDENTIAL;

        const turnEnabled =
            turnUrls.length > 0 &&
            typeof username === "string" &&
            username.length > 0 &&
            typeof credential === "string" &&
            credential.length > 0;

        if (turnEnabled) {
            iceServers.push({
                urls: turnUrls,
                username,
                credential
            });
        }

        return res.json({
            success: true,
            turnEnabled,
            iceServers
        });

    } catch (error) {
        console.error("ICE configuration error:", error.message);

        return res.status(500).json({
            success: false,
            message: "Could not load ICE configuration"
        });
    }
});

module.exports = router;
