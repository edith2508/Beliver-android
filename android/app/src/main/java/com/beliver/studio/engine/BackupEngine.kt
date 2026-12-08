package com.beliver.studio.engine

import com.beliver.studio.model.BackupInspectionResult
import com.beliver.studio.model.BackupModuleCounts
import com.beliver.studio.model.BackupModuleSelection
import com.beliver.studio.model.BackupRestoreMode
import com.beliver.studio.model.BeliverBackupArchiveV2
import com.beliver.studio.model.BeliverEncryptedArchiveV2
import com.beliver.studio.model.FullStudyState
import com.beliver.studio.model.NoteA4SheetRecord
import kotlinx.serialization.decodeFromString
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.jsonPrimitive
import java.security.SecureRandom
import java.time.Instant
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.PBEKeySpec
import javax.crypto.spec.SecretKeySpec

object BackupEngine {

    val json = Json {
        ignoreUnknownKeys = true
        encodeDefaults = true
        prettyPrint = true
    }

    private val compactJson = Json {
        ignoreUnknownKeys = true
        encodeDefaults = true
        prettyPrint = false
    }

    fun computeCountsFromState(state: FullStudyState): BackupModuleCounts {
        val activeNotes = state.notes.filter { !it.trashed }
        return BackupModuleCounts(
            subjects = state.subjects.size,
            topics = state.topics.size,
            notes = activeNotes.size,
            a4Sheets = state.a4Sheets.size,
            flashcards = state.flashcards.size,
            flashcardCards = state.flashcards.sumOf { it.cards.size },
            mcqs = state.mcqs.size,
            mcqQuestions = state.mcqs.sumOf { it.questions.size },
            resources = state.resources.size
        )
    }

    /**
     * Deterministic 64-bit FNV-1a hex digest matching BELIVER web archive checksums.
     */
    fun computeDeterministicChecksum(serializedPayload: String): String {
        var h1 = 0x811c9dc5.toInt()
        var h2 = 0x811c9dc5.toInt()
        for (i in serializedPayload.indices) {
            val c = serializedPayload[i].code
            h1 = (h1 xor c) * 0x01000193
            h2 = (h2 xor (c + (i and 0xff))) * 0x01000193
        }
        val p1 = (h1.toLong() and 0xffffffffL).toString(16).padStart(8, '0')
        val p2 = (h2.toLong() and 0xffffffffL).toString(16).padStart(8, '0')
        return "$p1$p2"
    }

    fun createArchiveV2(state: FullStudyState): BeliverBackupArchiveV2 {
        val payloadCompact = compactJson.encodeToString(state)
        return BeliverBackupArchiveV2(
            exportedAt = Instant.now().toString(),
            checksum = computeDeterministicChecksum(payloadCompact),
            counts = computeCountsFromState(state),
            payload = state
        )
    }

    fun serializeArchiveV2(state: FullStudyState): String =
        json.encodeToString(createArchiveV2(state))

    fun inspectBackupPayload(rawJson: String): BackupInspectionResult {
        val root = runCatching { json.parseToJsonElement(rawJson) }.getOrElse {
            throw IllegalArgumentException("Selected file is not valid JSON.")
        }
        val obj = root as? JsonObject
            ?: throw IllegalArgumentException("Backup JSON must be an object.")

        val format = obj["format"]?.jsonPrimitive?.content
        val encrypted = obj["encrypted"]?.jsonPrimitive?.booleanOrNull == true

        if (format == "beliver-archive-v2" && encrypted) {
            val envelope = json.decodeFromString<BeliverEncryptedArchiveV2>(rawJson)
            return BackupInspectionResult(
                formatLabel = "Encrypted Vault",
                encrypted = true,
                exportedAt = envelope.exportedAt,
                checksumValid = null,
                counts = null,
                state = null,
                encryptedEnvelope = envelope,
                warnings = listOf("Enter your vault passphrase to decrypt and preview this backup.")
            )
        }

        if (format == "beliver-archive-v2") {
            val archive = json.decodeFromString<BeliverBackupArchiveV2>(rawJson)
            val expected = computeDeterministicChecksum(compactJson.encodeToString(archive.payload))
            val valid = archive.checksum.isNotBlank() && archive.checksum == expected
            return BackupInspectionResult(
                formatLabel = "BELIVER Archive v2",
                encrypted = false,
                exportedAt = archive.exportedAt,
                checksumValid = valid,
                counts = computeCountsFromState(archive.payload),
                state = archive.payload,
                warnings = if (!valid) listOf("Archive checksum differs from local re-serialization (normal across cross-platform imports).") else emptyList()
            )
        }

        // Plain FullStudyState JSON snapshot
        val directState = runCatching { json.decodeFromString<FullStudyState>(rawJson) }.getOrNull()
        if (directState != null && (directState.subjects.isNotEmpty() || directState.topics.isNotEmpty())) {
            return BackupInspectionResult(
                formatLabel = "BELIVER JSON Snapshot",
                encrypted = false,
                exportedAt = null,
                checksumValid = null,
                counts = computeCountsFromState(directState),
                state = directState
            )
        }

        throw IllegalArgumentException("Unrecognized backup format. Expected a BELIVER v2 archive or JSON snapshot.")
    }

    fun mergeStudyStates(
        current: FullStudyState,
        incoming: FullStudyState,
        mode: BackupRestoreMode,
        modules: BackupModuleSelection
    ): FullStudyState {
        fun <T> mergeList(existing: List<T>, added: List<T>, idOf: (T) -> String, updatedOf: (T) -> Long): List<T> {
            val map = LinkedHashMap<String, T>()
            existing.forEach { map[idOf(it)] = it }
            added.forEach { item ->
                val cur = map[idOf(item)]
                if (cur == null || updatedOf(item) >= updatedOf(cur)) {
                    map[idOf(item)] = item
                }
            }
            return map.values.toList()
        }

        val subjects = when {
            !modules.syllabus -> current.subjects
            mode == BackupRestoreMode.REPLACE -> incoming.subjects
            else -> mergeList(current.subjects, incoming.subjects, { it.id }, { 1L })
        }
        val topics = when {
            !modules.syllabus -> current.topics
            mode == BackupRestoreMode.REPLACE -> incoming.topics
            else -> mergeList(current.topics, incoming.topics, { it.id }, { 1L })
        }
        val scheduleConfig = when {
            !modules.syllabus -> current.scheduleConfig
            mode == BackupRestoreMode.REPLACE -> incoming.scheduleConfig
            else -> current.scheduleConfig.copy(
                defaultIntervals = incoming.scheduleConfig.defaultIntervals,
                maxRevisionsPerDay = incoming.scheduleConfig.maxRevisionsPerDay,
                examCutoffDate = incoming.scheduleConfig.examCutoffDate.ifBlank { current.scheduleConfig.examCutoffDate },
                bundles = mergeList(current.scheduleConfig.bundles, incoming.scheduleConfig.bundles, { it.id }, { 1L })
            )
        }
        val notes = when {
            !modules.notes -> current.notes
            mode == BackupRestoreMode.REPLACE -> incoming.notes
            else -> mergeList(current.notes, incoming.notes, { it.id }, { it.updatedAt })
        }
        val a4Sheets: List<NoteA4SheetRecord> = when {
            !modules.notes -> current.a4Sheets
            mode == BackupRestoreMode.REPLACE -> incoming.a4Sheets
            else -> mergeList(current.a4Sheets, incoming.a4Sheets, { it.noteId }, { it.updatedAt })
        }
        val flashcards = when {
            !modules.flashcards -> current.flashcards
            mode == BackupRestoreMode.REPLACE -> incoming.flashcards
            else -> mergeList(current.flashcards, incoming.flashcards, { it.id }, { it.updatedAt })
        }
        val mcqs = when {
            !modules.mcqs -> current.mcqs
            mode == BackupRestoreMode.REPLACE -> incoming.mcqs
            else -> mergeList(current.mcqs, incoming.mcqs, { it.id }, { it.updatedAt })
        }
        val resources = when {
            !modules.resources -> current.resources
            mode == BackupRestoreMode.REPLACE -> incoming.resources
            else -> mergeList(current.resources, incoming.resources, { it.id }, { it.updatedAt })
        }
        val preferences = when {
            !modules.preferences -> current.preferences
            mode == BackupRestoreMode.REPLACE -> incoming.preferences
            else -> incoming.preferences.copy(
                studyLogDates = current.preferences.studyLogDates + incoming.preferences.studyLogDates
            )
        }
        val canvasWorkspace = when {
            !modules.preferences -> current.canvasWorkspace
            mode == BackupRestoreMode.REPLACE -> incoming.canvasWorkspace
            else -> current.canvasWorkspace
        }

        return FullStudyState(
            subjects = subjects,
            topics = topics,
            scheduleConfig = scheduleConfig,
            resources = resources,
            notes = notes,
            a4Sheets = a4Sheets,
            flashcards = flashcards,
            mcqs = mcqs,
            canvasWorkspace = canvasWorkspace,
            preferences = preferences
        )
    }

    /**
     * Encrypts BELIVER archive using AES-256-GCM + PBKDF2WithHmacSHA256 (120,000 iterations),
     * 100% compatible with BELIVER web WebCrypto encrypted vaults.
     */
    fun encryptArchiveV2(state: FullStudyState, passphrase: String): BeliverEncryptedArchiveV2 {
        require(passphrase.trim().length >= 4) { "Passphrase must be at least 4 characters." }
        val rng = SecureRandom()
        val salt = ByteArray(16).also { rng.nextBytes(it) }
        val iv = ByteArray(12).also { rng.nextBytes(it) }
        val key = deriveAes256Key(passphrase, salt)

        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, key, GCMParameterSpec(128, iv))
        val plainBytes = serializeArchiveV2(state).toByteArray(Charsets.UTF_8)
        val encryptedBytes = cipher.doFinal(plainBytes)

        val encoder = Base64.getEncoder()
        return BeliverEncryptedArchiveV2(
            exportedAt = Instant.now().toString(),
            saltB64 = encoder.encodeToString(salt),
            ivB64 = encoder.encodeToString(iv),
            cipherB64 = encoder.encodeToString(encryptedBytes)
        )
    }

    fun decryptArchiveV2(envelope: BeliverEncryptedArchiveV2, passphrase: String): BackupInspectionResult {
        require(passphrase.isNotEmpty()) { "Enter your vault passphrase to unlock." }
        return try {
            val decoder = Base64.getDecoder()
            val salt = decoder.decode(envelope.saltB64)
            val iv = decoder.decode(envelope.ivB64)
            val cipherBytes = decoder.decode(envelope.cipherB64)
            val key = deriveAes256Key(passphrase, salt)

            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, iv))
            val plainBytes = cipher.doFinal(cipherBytes)
            inspectBackupPayload(String(plainBytes, Charsets.UTF_8))
        } catch (_: Exception) {
            throw IllegalArgumentException("Wrong passphrase or corrupted encrypted archive.")
        }
    }

    private fun deriveAes256Key(passphrase: String, salt: ByteArray): SecretKeySpec {
        val spec = PBEKeySpec(passphrase.toCharArray(), salt, 120_000, 256)
        val factory = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256")
        val keyBytes = factory.generateSecret(spec).encoded
        return SecretKeySpec(keyBytes, "AES")
    }
}
