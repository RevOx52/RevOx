require("dotenv").config();

const {
    initializeApp,
    cert,
    getApps
} = require("firebase-admin/app");

const {
    getMessaging
} = require("firebase-admin/messaging");

let firebaseReady = false;
let messagingInstance = null;

function validateServiceAccount(account) {
    if (!account || typeof account !== "object" || Array.isArray(account)) {
        throw new Error("JSON root must be an object");
    }

    const required = ["project_id", "client_email", "private_key"];
    const missing = required.filter(
        key => typeof account[key] !== "string" || !account[key].trim()
    );

    if (missing.length) {
        throw new Error("Missing required fields: " + missing.join(", "));
    }

    account.private_key = account.private_key.replace(/\\n/g, "\n");

    if (
        !account.private_key.includes("-----BEGIN PRIVATE KEY-----") ||
        !account.private_key.includes("-----END PRIVATE KEY-----")
    ) {
        throw new Error("private_key has an invalid PEM format");
    }

    return account;
}

try {
    console.log("[Firebase] Stage 1: reading environment");

    const raw = process.env.FIREBASE_SERVICE_ACCOUNT;

    if (!raw || !raw.trim()) {
        throw new Error("FIREBASE_SERVICE_ACCOUNT is empty");
    }

    console.log("[Firebase] Stage 2: parsing JSON");

    const serviceAccount = JSON.parse(raw);

    console.log("[Firebase] Stage 3: validating service account");

    validateServiceAccount(serviceAccount);

    console.log("[Firebase] Stage 4: creating certificate");

    const credential = cert(serviceAccount);

    console.log("[Firebase] Stage 5: initializing Admin SDK");

    const app = getApps().length
        ? getApps()[0]
        : initializeApp({ credential });

    messagingInstance = getMessaging(app);
    firebaseReady = true;

    console.log(
        "[Firebase] Admin initialized. Project:",
        serviceAccount.project_id
    );
} catch (error) {
    firebaseReady = false;
    messagingInstance = null;

    console.error("[Firebase] INITIALIZATION FAILED:", error.message);
    console.error("[Firebase] STACK:", error.stack || "No stack available");
}

const messaging = {
    async send(message) {
        if (!firebaseReady || !messagingInstance) return false;
        return messagingInstance.send(message);
    },

    async sendEachForMulticast(message) {
        if (!firebaseReady || !messagingInstance) {
            return {
                successCount: 0,
                failureCount: message.tokens?.length || 0
            };
        }

        return messagingInstance.sendEachForMulticast(message);
    }
};

async function sendNotification(token, title, body, data = {}) {
    if (!token || !firebaseReady) return false;

    try {
        await messaging.send({
            token,
            notification: { title, body },
            data
        });

        return true;
    } catch (error) {
        console.error("[Firebase] Notification error:", error.message);
        return false;
    }
}

async function sendMulticastNotification(tokens, title, body, data = {}) {
    if (!tokens?.length || !firebaseReady) return false;

    try {
        await messaging.sendEachForMulticast({
            tokens,
            notification: { title, body },
            data
        });

        return true;
    } catch (error) {
        console.error("[Firebase] Multicast error:", error.message);
        return false;
    }
}

module.exports = {
    messaging: () => messaging,
    sendNotification,
    sendMulticastNotification
};
