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
    if (initPromise) return initPromise;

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
                push_token TEXT,
                last_seen TIMESTAMPTZ
            );

            ALTER TABLE users
                ADD COLUMN IF NOT EXISTS last_seen TIMESTAMPTZ;

            ALTER TABLE users
                ADD COLUMN IF NOT EXISTS google_sub TEXT;

            CREATE UNIQUE INDEX IF NOT EXISTS idx_users_google_sub
                ON users(google_sub)
                WHERE google_sub IS NOT NULL;

            CREATE TABLE IF NOT EXISTS user_settings (
                user_id BIGINT PRIMARY KEY
                    REFERENCES users(id) ON DELETE CASCADE,
                settings JSONB NOT NULL DEFAULT '{}'::jsonb,
                updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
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
                pinned_at TIMESTAMPTZ,
                UNIQUE(chat_id, user_id)
            );

            ALTER TABLE chat_members
                ADD COLUMN IF NOT EXISTS pinned_at TIMESTAMPTZ;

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

            CREATE TABLE IF NOT EXISTS messages (
                id BIGSERIAL PRIMARY KEY,
                chat_id BIGINT NOT NULL
                    REFERENCES chats(id) ON DELETE CASCADE,
                sender_id BIGINT NOT NULL
                    REFERENCES users(id),
                text TEXT NOT NULL DEFAULT '',
                created_at TIMESTAMPTZ DEFAULT NOW(),
                "read" INTEGER DEFAULT 0,
                type TEXT NOT NULL DEFAULT 'text',
                media_id BIGINT
                    REFERENCES media_files(id) ON DELETE SET NULL,
                edited_at TIMESTAMPTZ,
                deleted_at TIMESTAMPTZ,
                pinned_at TIMESTAMPTZ,
                reply_to_message_id BIGINT
                    REFERENCES messages(id) ON DELETE SET NULL,
                forwarded_from_message_id BIGINT
                    REFERENCES messages(id) ON DELETE SET NULL
            );

            ALTER TABLE messages
                ADD COLUMN IF NOT EXISTS type TEXT NOT NULL DEFAULT 'text';

            ALTER TABLE messages
                ADD COLUMN IF NOT EXISTS media_id BIGINT
                REFERENCES media_files(id) ON DELETE SET NULL;

            ALTER TABLE messages
                ADD COLUMN IF NOT EXISTS edited_at TIMESTAMPTZ;

            ALTER TABLE messages
                ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;

            ALTER TABLE messages
                ADD COLUMN IF NOT EXISTS pinned_at TIMESTAMPTZ;

            ALTER TABLE messages
                ADD COLUMN IF NOT EXISTS reply_to_message_id BIGINT
                REFERENCES messages(id) ON DELETE SET NULL;

            ALTER TABLE messages
                ADD COLUMN IF NOT EXISTS forwarded_from_message_id BIGINT
                REFERENCES messages(id) ON DELETE SET NULL;

            CREATE TABLE IF NOT EXISTS message_receipts (
                id BIGSERIAL PRIMARY KEY,
                message_id BIGINT NOT NULL
                    REFERENCES messages(id) ON DELETE CASCADE,
                user_id BIGINT NOT NULL
                    REFERENCES users(id) ON DELETE CASCADE,
                delivered_at TIMESTAMPTZ,
                read_at TIMESTAMPTZ,
                UNIQUE(message_id, user_id)
            );

            CREATE TABLE IF NOT EXISTS message_reactions (
                id BIGSERIAL PRIMARY KEY,
                message_id BIGINT NOT NULL
                    REFERENCES messages(id) ON DELETE CASCADE,
                user_id BIGINT NOT NULL
                    REFERENCES users(id) ON DELETE CASCADE,
                reaction TEXT NOT NULL,
                created_at TIMESTAMPTZ DEFAULT NOW(),
                UNIQUE(message_id, user_id, reaction)
            );

            CREATE TABLE IF NOT EXISTS message_user_deletions (
                id BIGSERIAL PRIMARY KEY,
                message_id BIGINT NOT NULL
                    REFERENCES messages(id) ON DELETE CASCADE,
                user_id BIGINT NOT NULL
                    REFERENCES users(id) ON DELETE CASCADE,
                UNIQUE(message_id, user_id)
            );

            CREATE TABLE IF NOT EXISTS user_sessions (
                id UUID PRIMARY KEY,
                user_id BIGINT NOT NULL
                    REFERENCES users(id) ON DELETE CASCADE,
                device_name TEXT NOT NULL DEFAULT 'Unknown device',
                user_agent TEXT,
                ip_address TEXT,
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                last_used_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                expires_at TIMESTAMPTZ NOT NULL,
                revoked_at TIMESTAMPTZ
            );

            CREATE INDEX IF NOT EXISTS idx_user_sessions_user
                ON user_sessions(user_id);

            CREATE INDEX IF NOT EXISTS idx_user_sessions_active
                ON user_sessions(user_id, expires_at)
                WHERE revoked_at IS NULL;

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

            CREATE INDEX IF NOT EXISTS idx_message_receipts_user
                ON message_receipts(user_id, message_id);

            CREATE INDEX IF NOT EXISTS idx_message_reactions_message
                ON message_reactions(message_id);

            CREATE INDEX IF NOT EXISTS idx_message_deletions_user
                ON message_user_deletions(user_id, message_id);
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
