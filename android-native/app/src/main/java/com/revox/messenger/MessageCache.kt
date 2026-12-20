package com.revox.messenger

import android.content.Context
import androidx.room.Dao
import androidx.room.Database
import androidx.room.Entity
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.Room
import androidx.room.RoomDatabase
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject

@Entity(tableName = "cached_messages")
data class CachedMessage(
    @PrimaryKey val cacheKey: String,
    val ownerId: Int,
    val chatId: Int,
    val serverMessageId: Int,
    val payload: String
)

@Dao
interface CachedMessageDao {
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertAll(messages: List<CachedMessage>)

    @Query("SELECT payload FROM cached_messages WHERE ownerId = :ownerId AND chatId = :chatId ORDER BY serverMessageId ASC")
    suspend fun getChat(ownerId: Int, chatId: Int): List<String>
}

@Database(entities = [CachedMessage::class], version = 1, exportSchema = false)
abstract class RevOxDatabase : RoomDatabase() {
    abstract fun cachedMessageDao(): CachedMessageDao
}

object MessageCache {
    @Volatile private var instance: RevOxDatabase? = null

    private fun database(context: Context): RevOxDatabase =
        instance ?: synchronized(this) {
            instance ?: Room.databaseBuilder(
                context.applicationContext,
                RevOxDatabase::class.java,
                "revox_messages.db"
            ).build().also { instance = it }
        }

    suspend fun load(context: Context, ownerId: Int, chatId: Int): List<JSONObject> =
        withContext(Dispatchers.IO) {
            database(context).cachedMessageDao().getChat(ownerId, chatId)
                .mapNotNull { raw -> runCatching { JSONObject(raw) }.getOrNull() }
        }

    suspend fun save(context: Context, ownerId: Int, chatId: Int, messages: List<JSONObject>) =
        withContext(Dispatchers.IO) {
            if (ownerId <= 0 || chatId <= 0 || messages.isEmpty()) return@withContext
            val rows = messages.mapNotNull { message ->
                val id = message.optInt("id")
                if (id <= 0) null else CachedMessage(
                    cacheKey = "$ownerId:$chatId:$id",
                    ownerId = ownerId,
                    chatId = chatId,
                    serverMessageId = id,
                    payload = JSONObject(message.toString()).toString()
                )
            }
            if (rows.isNotEmpty()) database(context).cachedMessageDao().upsertAll(rows)
        }
}
