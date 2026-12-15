const express = require("express");
const cors = require("cors");
const http = require("http");
const path = require("path");
const fs = require("fs");

require("dotenv").config();

const database = require("./database");

const authRoute = require("./routes/auth");
const userRoute = require("./routes/user");
const chatsRoute = require("./routes/chats");
const messagesRoute = require("./routes/messages");
const uploadRoute = require("./routes/upload");
const sessionsRoute = require("./routes/sessions");

const app = express();

app.use(cors({ origin: "*" }));

app.use(express.json({
    limit: "10mb"
}));

app.use(express.urlencoded({
    extended: true,
    limit: "10mb"
}));

app.use(
    "/uploads",
    express.static(path.join(__dirname, "uploads"))
);

const server = http.createServer(app);

const { initSocket } = require("./socket/socket");
const io = initSocket(server);

app.use((req, res, next) => {
    req.io = io;
    next();
});

app.get("/", (req, res) => {
    res.json({
        app: "RevOx",
        status: "online",
        socket: true
    });
});

app.use("/api/auth", authRoute);
app.use("/api/user", userRoute);
app.use("/api/chats", chatsRoute);
app.use("/api/messages", messagesRoute);
app.use("/api/upload", uploadRoute);
app.use("/api/sessions", sessionsRoute);

// Подключаем дополнительные маршруты, если их файлы существуют.
const optionalRoutes = [
    ["./routes/media", "/api/media"],
    ["./routes/notifications", "/api/notifications"]
];

for (const [routePath, url] of optionalRoutes) {
    const fullPath = path.join(__dirname, routePath + ".js");

    if (fs.existsSync(fullPath)) {
        app.use(url, require(routePath));
    }
}

app.use((req, res) => {
    res.status(404).json({
        success: false,
        message: "Route not found"
    });
});

app.use((err, req, res, next) => {
    console.error("Server error:", err);

    res.status(500).json({
        success: false,
        message: "Internal server error"
    });
});

const PORT = process.env.PORT || 8080;

async function start() {
    try {
        await database.init();

        server.listen(PORT, "0.0.0.0", () => {
            console.log("RevOx server running", PORT);
        });
    } catch (error) {
        console.error("Server startup error:", error);
        process.exit(1);
    }
}

start();
