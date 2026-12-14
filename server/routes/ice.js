const express = require("express");
const auth = require("../middleware/auth");
const metered = require("../services/metered");

const router = express.Router();

router.get("/ice-servers", auth, async (req, res) => {
    try {
        const iceServers = await metered.getIceServers();

        return res.json({
            success: true,
            turnEnabled: iceServers.some(server =>
                Array.isArray(server.urls)
                    ? server.urls.some(url => /^turns?:/i.test(url))
                    : /^turns?:/i.test(server.urls || "")
            ),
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
