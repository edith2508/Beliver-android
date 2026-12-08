package com.beliver.studio.data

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
import com.beliver.studio.engine.BackupEngine
import com.beliver.studio.model.FullStudyState
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.decodeFromString

@Entity(tableName = "workspace_state")
data class WorkspaceStateEntity(
    @PrimaryKey val id: String = "primary",
    val stateJson: String,
    val updatedAt: Long = System.currentTimeMillis()
)

@Entity(tableName = "backup_checkpoints")
data class BackupCheckpointEntity(
    @PrimaryKey val id: String,
    val label: String,
    val reason: String, // "manual" | "pre-restore" | "auto"
    val stateJson: String,
    val createdAt: Long = System.currentTimeMillis()
)

@Dao
interface BeliverDao {
    @Query("SELECT * FROM workspace_state WHERE id = 'primary' LIMIT 1")
    suspend fun getPrimaryWorkspace(): WorkspaceStateEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertWorkspace(entity: WorkspaceStateEntity)

    @Query("SELECT * FROM backup_checkpoints ORDER BY createdAt DESC LIMIT 12")
    suspend fun getRecentCheckpoints(): List<BackupCheckpointEntity>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertCheckpoint(checkpoint: BackupCheckpointEntity)

    @Query("DELETE FROM backup_checkpoints WHERE id = :id")
    suspend fun deleteCheckpoint(id: String)
}

@Database(
    entities = [WorkspaceStateEntity::class, BackupCheckpointEntity::class],
    version = 1,
    exportSchema = false
)
abstract class BeliverDatabase : RoomDatabase() {
    abstract fun beliverDao(): BeliverDao

    companion object {
        @Volatile
        private var INSTANCE: BeliverDatabase? = null

        fun getInstance(context: Context): BeliverDatabase =
            INSTANCE ?: synchronized(this) {
                INSTANCE ?: Room.databaseBuilder(
                    context.applicationContext,
                    BeliverDatabase::class.java,
                    "beliver_studio_room.db"
                ).fallbackToDestructiveMigration().build().also { INSTANCE = it }
            }
    }
}

class BeliverRepository(context: Context) {
    private val dao = BeliverDatabase.getInstance(context).beliverDao()

    suspend fun loadWorkspace(): FullStudyState = withContext(Dispatchers.IO) {
        val row = dao.getPrimaryWorkspace()
        if (row != null && row.stateJson.isNotBlank()) {
            runCatching {
                BackupEngine.json.decodeFromString<FullStudyState>(row.stateJson)
            }.getOrElse { SeedData.createSeedDataset() }
        } else {
            val seed = SeedData.createSeedDataset()
            saveWorkspace(seed)
            seed
        }
    }

    suspend fun saveWorkspace(state: FullStudyState) = withContext(Dispatchers.IO) {
        val json = BackupEngine.json.encodeToString(FullStudyState.serializer(), state)
        dao.upsertWorkspace(WorkspaceStateEntity(id = "primary", stateJson = json, updatedAt = System.currentTimeMillis()))
    }

    suspend fun createCheckpoint(label: String, reason: String, state: FullStudyState): BackupCheckpointEntity =
        withContext(Dispatchers.IO) {
            val entity = BackupCheckpointEntity(
                id = "chk-${System.currentTimeMillis()}",
                label = label,
                reason = reason,
                stateJson = BackupEngine.json.encodeToString(FullStudyState.serializer(), state),
                createdAt = System.currentTimeMillis()
            )
            dao.insertCheckpoint(entity)
            entity
        }

    suspend fun listCheckpoints(): List<BackupCheckpointEntity> = withContext(Dispatchers.IO) {
        dao.getRecentCheckpoints()
    }

    suspend fun deleteCheckpoint(id: String) = withContext(Dispatchers.IO) {
        dao.deleteCheckpoint(id)
    }
}
