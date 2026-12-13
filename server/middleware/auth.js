const jwt = require("jsonwebtoken");
const database = require("../database");

require("dotenv").config();

async function auth(req, res, next) {
    const header = req.headers.authorization;

    // Проверяем наличие заголовка.
    if (!header) {
        return res.status(401).json({
            success: false,
            message: "Token required"
        });
    }

    // Строгий формат Bearer.
    const parts = header.trim().split(/\s+/);

    if (
        parts.length !== 2 ||
        parts[0].toLowerCase() !== "bearer" ||
        !parts[1]
    ) {
        return res.status(401).json({
            success: false,
            message: "Invalid authorization format"
        });
    }

    try {
        if (!process.env.JWT_SECRET) {
            throw new Error("JWT_SECRET is not configured");
        }

        // Проверяем подпись и срок действия JWT.
        const decoded = jwt.verify(
            parts[1],
            process.env.JWT_SECRET,
            {
                algorithms: ["HS256"]
            }
        );

        // Проверяем содержимое токена.
        if (
            !decoded ||
            typeof decoded.email !== "string" ||
            !decoded.email.trim()
        ) {
            return res.status(401).json({
                success: false,
                message: "Invalid token payload"
            });
        }

        await database.init();

        // Ищем пользователя безопасным параметризованным запросом.
        const email = decoded.email.trim().toLowerCase();

        const users = await database.query(
            `SELECT id, email
             FROM users
             WHERE email = $1
             LIMIT 1`,
            [email]
        );

        if (!users.length) {
            return res.status(401).json({
                success: false,
                message: "User not found"
            });
        }

        const user = users[0];
        const userId = Number(user.id);

        if (!Number.isSafeInteger(userId) || userId <= 0) {
            console.error("Invalid user ID in database");

            return res.status(500).json({
                success: false,
                message: "Authentication failed"
            });
        }

        // Информация о подтверждённом пользователе.
        req.user = {
            ...decoded,
            id: userId,
            email: user.email
        };

        // Передаём управление следующему обработчику.
        return next();

    } catch (error) {
        if (error.message === "JWT_SECRET is not configured") {
            console.error("Authentication configuration error");

            return res.status(500).json({
                success: false,
                message: "Authentication service unavailable"
            });
        }

        if (
            error.name === "JsonWebTokenError" ||
            error.name === "TokenExpiredError" ||
            error.name === "NotBeforeError"
        ) {
            return res.status(401).json({
                success: false,
                message: "Invalid or expired token"
            });
        }

        console.error("Authentication error:", error.message);

        return res.status(500).json({
            success: false,
            message: "Authentication failed"
        });
    }
}

module.exports = auth;
