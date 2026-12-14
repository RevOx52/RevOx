const database = require("../database");

const BASE_URL = "https://revox.metered.live";
const LIFETIME = 48 * 60 * 60;
const ACTIVATION_DELAY = 2 * 60 * 1000;
const LOCK_ID = 728401;

async function createCredential() {
    const secretKey = process.env.METERED_SECRET_KEY;

    if (!secretKey) {
        throw new Error("METERED_SECRET_KEY is not configured");
    }

    const db = database.getPool();
    const client = await db.connect();

    try {
        await client.query("BEGIN");
        await client.query(
            "SELECT pg_advisory_xact_lock($1)",
            [LOCK_ID]
        );

        const recent = await client.query(
            `SELECT id FROM turn_credentials
             WHERE created_at > NOW() - INTERVAL '20 hours'
             LIMIT 1`
        );

        if (recent.rows.length) {
            await client.query("COMMIT");
            console.log("Metered rotation skipped: recent credential exists");
            return { success: true, skipped: true };
        }

        const response = await fetch(
            `${BASE_URL}/api/v1/turn/credential?secretKey=${encodeURIComponent(secretKey)}`,
            {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    expiryInSeconds: LIFETIME,
                    label: "RevOx rotating"
                }),
                signal: AbortSignal.timeout(20000)
            }
        );

        if (!response.ok) {
            throw new Error(`Metered HTTP ${response.status}`);
        }

        const data = await response.json();

        if (!data.apiKey) {
            throw new Error("Metered response has no apiKey");
        }

        const createdAt = new Date();
        const activeAfter = new Date(
            createdAt.getTime() + ACTIVATION_DELAY
        );
        const expiresAt = new Date(
            createdAt.getTime() + LIFETIME * 1000
        );

        await client.query(
            `INSERT INTO turn_credentials
                (api_key, created_at, active_after, expires_at)
             VALUES ($1, $2, $3, $4)
             ON CONFLICT (api_key) DO NOTHING`,
            [data.apiKey, createdAt, activeAfter, expiresAt]
        );

        await client.query(
            "DELETE FROM turn_credentials WHERE expires_at <= NOW()"
        );

        await client.query("COMMIT");

        console.log("Metered credential created; activation in 2 minutes");

        return { success: true, activeAfter, expiresAt };

    } catch (error) {
        await client.query("ROLLBACK");
        throw error;
    } finally {
        client.release();
    }
}

async function getIceServers() {
    const credentials = await database.query(
        `SELECT api_key
         FROM turn_credentials
         WHERE active_after <= NOW()
           AND expires_at > NOW()
         ORDER BY created_at DESC`
    );

    const iceServers = [
        { urls: "stun:stun.l.google.com:19302" }
    ];

    for (const item of credentials) {
        const response = await fetch(
            `${BASE_URL}/api/v1/turn/credentials?apiKey=${encodeURIComponent(item.api_key)}`,
            { signal: AbortSignal.timeout(15000) }
        );

        if (!response.ok) {
            console.error("Metered ICE request failed:", response.status);
            continue;
        }

        const data = await response.json();
        const servers = Array.isArray(data)
            ? data
            : data.iceServers;

        if (Array.isArray(servers)) {
            iceServers.push(...servers);
        }
    }

    return iceServers;
}

module.exports = {
    createCredential,
    getIceServers
};
