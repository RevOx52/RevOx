const { Pool } = require("pg");

let pool;
let initPromise;

function getPool() {
    if (!process.env.DATABASE_URL) {
        throw new Error("DATABASE_URL is not configured");
    }

    if (!pool) {
        pool = new Pool({
            connectionString: process.env.DATABASE_URL,
            max: 5,
            idleTimeoutMillis: 30000,
            connectionTimeoutMillis: 10000
        });

        pool.on("error", error => {
            console.error("PostgreSQL pool error:", error.message);
        });
    }

    return pool;
}

async function init() {
    if (initPromise) {
        return initPromise;
    }

    initPromise = (async () => {
        const db = getPool();

        await db.query(`
            CREATE TABLE IF NOT EXISTS users (
                id BIGSERIAL PRIMARY KEY,
                email TEXT UNIQUE NOT NULL,
                username TEXT UNIQUE,
                first_name TEXT,
                last_name TEXT,
                avatar TEXT,
                password TEXT,
                created_at TIMESTAMPTZ DEFAULT NOW(),
                push_token TEXT
            );

            CREATE TABLE IF NOT EXISTS chats (
                id BIGSERIAL PRIMARY KEY,
                created_at TIMESTAMPTZ DEFAULT NOW()
            );

            CREATE TABLE IF NOT EXISTS chat_members (
                id BIGSERIAL PRIMARY KEY,
                chat_id BIGINT NOT NULL
                    REFERENCES chats(id) ON DELETE CASCADE,
                user_id BIGINT NOT NULL
                    REFERENCES users(id) ON DELETE CASCADE,
                last_read BIGINT DEFAULT 0,
                UNIQUE(chat_id, user_id)
            );

            CREATE TABLE IF NOT EXISTS messages (
                id BIGSERIAL PRIMARY KEY,
                chat_id BIGINT NOT NULL
                    REFERENCES chats(id) ON DELETE CASCADE,
                sender_id BIGINT NOT NULL
                    REFERENCES users(id),
                text TEXT NOT NULL,
                created_at TIMESTAMPTZ DEFAULT NOW(),
                "read" INTEGER DEFAULT 0
            );

            CREATE TABLE IF NOT EXISTS media_files (
                id BIGSERIAL PRIMARY KEY,
                chat_id BIGINT NOT NULL
                    REFERENCES chats(id) ON DELETE CASCADE,
                sender_id BIGINT NOT NULL
                    REFERENCES users(id),
                filename TEXT NOT NULL,
                mime_type TEXT NOT NULL,
                size_bytes BIGINT NOT NULL,
                created_at TIMESTAMPTZ DEFAULT NOW()
            );

            ALTER TABLE messages
                ADD COLUMN IF NOT EXISTS type TEXT NOT NULL DEFAULT 'text';

            ALTER TABLE messages
                ADD COLUMN IF NOT EXISTS media_id BIGINT
                REFERENCES media_files(id) ON DELETE SET NULL;

            CREATE TABLE IF NOT EXISTS turn_credentials (
                id BIGSERIAL PRIMARY KEY,
                api_key TEXT UNIQUE NOT NULL,
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                active_after TIMESTAMPTZ NOT NULL,
                expires_at TIMESTAMPTZ NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_turn_credentials_expiry
                ON turn_credentials(expires_at);

            CREATE INDEX IF NOT EXISTS idx_chat_members_user
                ON chat_members(user_id);

            CREATE INDEX IF NOT EXISTS idx_messages_chat
                ON messages(chat_id, id);

            CREATE INDEX IF NOT EXISTS idx_media_files_chat
                ON media_files(chat_id, id);
        `);

        console.log("PostgreSQL database initialized");
    })();

    try {
        await initPromise;
    } catch (error) {
        initPromise = null;
        throw error;
    }
}

async function query(sql, params = []) {
    const result = await getPool().query(sql, params);
    return result.rows;
}

async function run(sql, params = []) {
    const result = await getPool().query(sql, params);
    return result.rows;
}

async function close() {
    if (pool) {
        await pool.end();
        pool = null;
        initPromise = null;
    }
}

module.exports = {
    init,
    query,
    run,
    close,
    getPool
};
