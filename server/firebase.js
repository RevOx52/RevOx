require("dotenv").config();

const admin = require("firebase-admin");

let firebaseReady = false;

function describeServiceAccount(serviceAccount) {
    if (
        !serviceAccount ||
        typeof serviceAccount !== "object" ||
        Array.isArray(serviceAccount)
    ) {
        return "JSON root must be an object";
    }

    const required = ["project_id", "client_email", "private_key"];
    const missing = required.filter((key) => {
        return (
            typeof serviceAccount[key] !== "string" ||
            !serviceAccount[key].trim()
        );
    });

    if (missing.length) {
        return "Missing or empty required fields: " + missing.join(", ");
    }

    if (
        !serviceAccount.private_key.includes("-----BEGIN PRIVATE KEY-----") ||
        !serviceAccount.private_key.includes("-----END PRIVATE KEY-----")
    ) {
        return "private_key is present but is not a valid PEM private key";
    }

    return null;
}

try {
    const raw = process.env.FIREBASE_SERVICE_ACCOUNT;

    if (!raw || !raw.trim()) {
        console.warn(
            "Firebase is not configured: FIREBASE_SERVICE_ACCOUNT is empty; push notifications are disabled"
        );
    } else {
        let serviceAccount;

        try {
            serviceAccount = JSON.parse(raw);
        } catch {
            throw new Error("FIREBASE_SERVICE_ACCOUNT is not valid JSON");
        }

        const validationError = describeServiceAccount(serviceAccount);

        if (validationError) {
            throw new Error(
                "Invalid FIREBASE_SERVICE_ACCOUNT: " + validationError
            );
        }

        serviceAccount.private_key =
            serviceAccount.private_key.replace(/\\n/g, "\n");

        if (!admin.apps.length) {
            admin.initializeApp({
                credential: admin.credential.cert(serviceAccount)
            });
        }

        firebaseReady = true;

        console.log(
            "Firebase Admin initialized for project:",
            serviceAccount.project_id
        );
    }
} catch (error) {
    firebaseReady = false;

    console.error(
        "Firebase initialization failed; push notifications disabled:",
        error.message
    );
}

const messaging = {
    async send(message) {
        if (!firebaseReady) return false;
        return admin.messaging().send(message);
    },

    async sendEachForMulticast(message) {
        if (!firebaseReady) {
            return {
                successCount: 0,
                failureCount: message.tokens?.length || 0
            };
        }

        return admin.messaging().sendEachForMulticast(message);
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
        console.error("Firebase notification error:", error.message);
        return false;
    }
}

async function sendMulticastNotification(tokens, title, body, data = {}) {
    if (!tokens?.length || !firebaseReady) return false;

    try {
        await admin.messaging().sendEachForMulticast({
            tokens,
            notification: { title, body },
            data
        });

        return true;
    } catch (error) {
        console.error("Firebase multicast error:", error.message);
        return false;
    }
}

module.exports = {
    admin,
    messaging: () => messaging,
    sendNotification,
    sendMulticastNotification
};
