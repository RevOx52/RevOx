const express = require("express");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const auth = require("../middleware/auth");
const database = require("../database");

const router = express.Router();

const uploadDir = path.join(__dirname, "../uploads");
const MAX_IMAGE_SIZE = 2 * 1024 * 1024;

fs.mkdirSync(uploadDir, { recursive: true });

function detectImage(buffer) {
    // PNG
    if (
        buffer.length >= 8 &&
        buffer.subarray(0, 8).equals(
            Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
        )
    ) {
        return "png";
    }

    // JPEG
    if (
        buffer.length >= 3 &&
        buffer[0] === 0xFF &&
        buffer[1] === 0xD8 &&
        buffer[2] === 0xFF
    ) {
        return "jpg";
    }

    // WebP
    if (
        buffer.length >= 12 &&
        buffer.toString("ascii", 0, 4) === "RIFF" &&
        buffer.toString("ascii", 8, 12) === "WEBP"
    ) {
        return "webp";
    }

    return null;
}

// Изменение собственного аватара.
router.post("/avatar", auth, async (req, res) => {
    let filepath;

    try {
        const image = req.body?.image;

        if (typeof image !== "string") {
            return res.status(400).json({
                success: false,
                message: "Image required"
            });
        }

        const match = image.match(
            /^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/]+={0,2})$/
        );

        if (!match) {
            return res.status(400).json({
                success: false,
                message: "Unsupported image format"
            });
        }

        const base64 = match[2];

        if (base64.length > Math.ceil(MAX_IMAGE_SIZE * 4 / 3) + 4) {
            return res.status(413).json({
                success: false,
                message: "Image is too large"
            });
        }

        const buffer = Buffer.from(base64, "base64");

        if (
            !buffer.length ||
            buffer.length > MAX_IMAGE_SIZE ||
            buffer.toString("base64") !== base64
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid image data"
            });
        }

        const extension = detectImage(buffer);

        if (!extension) {
            return res.status(400).json({
                success: false,
                message: "Image content does not match supported formats"
            });
        }

        const filename =
            "avatar_" +
            req.user.id +
            "_" +
            crypto.randomBytes(8).toString("hex") +
            "." +
            extension;

        filepath = path.join(uploadDir, filename);

        const temporaryPath = filepath + ".tmp";

        await fs.promises.writeFile(temporaryPath, buffer);
        await fs.promises.rename(temporaryPath, filepath);

        const avatar = "/uploads/" + filename;

        await database.run(
            `UPDATE users
             SET avatar = $1
             WHERE id = $2`,
            [avatar, req.user.id]
        );

        return res.json({
            success: true,
            avatar
        });

    } catch (error) {
        if (filepath) {
            await fs.promises.unlink(filepath).catch(() => {});
        }

        console.error("Avatar upload failed:", error.message);

        return res.status(500).json({
            success: false,
            message: "Could not upload avatar"
        });
    }
});

// Получение аватара пользователя.
router.get("/:userId", async (req, res) => {
    const userId = Number(req.params.userId);

    if (!Number.isSafeInteger(userId) || userId <= 0) {
        return res.status(400).json({
            success: false,
            message: "Invalid user ID"
        });
    }

    try {
        const users = await database.query(
            `SELECT avatar
             FROM users
             WHERE id = $1
             LIMIT 1`,
            [userId]
        );

        if (!users.length) {
            return res.status(404).json({
                success: false
            });
        }

        return res.json({
            success: true,
            avatar: users[0].avatar
        });

    } catch (error) {
        console.error("Avatar retrieval failed:", error.message);

        return res.status(500).json({
            success: false
        });
    }
});

module.exports = router;
