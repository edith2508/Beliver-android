package com.beliver.studio.service

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import com.beliver.studio.MainActivity
import com.beliver.studio.R
import com.beliver.studio.engine.GeminiEngine
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import java.io.File
import java.util.Locale

enum class HapticStyle {
    SELECTION, LIGHT, MEDIUM, SUCCESS
}

/**
 * Native Android TextToSpeech controller for Smart Notes audio revision.
 */
class NotesTtsController(context: Context) {
    private var tts: TextToSpeech? = null
    private var ready = false

    private val _isSpeaking = MutableStateFlow(false)
    val isSpeaking: StateFlow<Boolean> = _isSpeaking.asStateFlow()

    private val _speechRate = MutableStateFlow(1.0f)
    val speechRate: StateFlow<Float> = _speechRate.asStateFlow()

    init {
        tts = TextToSpeech(context.applicationContext) { status ->
            ready = status == TextToSpeech.SUCCESS
            if (ready) {
                tts?.language = Locale.US
                tts?.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
                    override fun onStart(utteranceId: String?) {
                        _isSpeaking.value = true
                    }

                    override fun onDone(utteranceId: String?) {
                        _isSpeaking.value = false
                    }

                    @Deprecated("Deprecated in Java")
                    override fun onError(utteranceId: String?) {
                        _isSpeaking.value = false
                    }
                })
            }
        }
    }

    fun speak(text: String) {
        if (!ready || text.isBlank()) return
        tts?.setSpeechRate(_speechRate.value)
        tts?.speak(text.take(3900), TextToSpeech.QUEUE_FLUSH, null, "beliver-note-tts")
        _isSpeaking.value = true
    }

    fun setRate(rate: Float) {
        _speechRate.value = rate.coerceIn(0.6f, 2.0f)
        tts?.setSpeechRate(_speechRate.value)
    }

    fun stop() {
        tts?.stop()
        _isSpeaking.value = false
    }

    fun shutdown() {
        tts?.stop()
        tts?.shutdown()
        tts = null
    }
}

/**
 * Encrypted local vault for 5-slot Gemini API keys backed by Android Keystore.
 */
class SecureKeyVault(context: Context) {
    private val prefs = runCatching {
        val masterKey = MasterKey.Builder(context.applicationContext)
            .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
            .build()
        EncryptedSharedPreferences.create(
            context.applicationContext,
            "beliver_secure_key_vault",
            masterKey,
            EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
            EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
        )
    }.getOrElse {
        context.applicationContext.getSharedPreferences("beliver_key_vault_fallback", Context.MODE_PRIVATE)
    }

    fun saveKeys(keys: List<String>) {
        val normalized = GeminiEngine.normalizeGeminiKeys(keys)
        val editor = prefs.edit()
        normalized.forEachIndexed { idx, value ->
            editor.putString("gemini_slot_$idx", value)
        }
        editor.apply()
    }

    fun loadKeys(): List<String> =
        List(GeminiEngine.KEY_SLOT_COUNT) { idx ->
            prefs.getString("gemini_slot_$idx", "").orEmpty()
        }
}

/**
 * Native Android haptics, sprint completion notifications, and FileProvider backup sharing.
 */
object AndroidPlatformServices {

    const val SPRINT_CHANNEL_ID = "beliver_study_sprints"

    fun ensureNotificationChannel(context: Context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                SPRINT_CHANNEL_ID,
                "BELIVER Focus Sprints & Revisions",
                NotificationManager.IMPORTANCE_DEFAULT
            ).apply {
                description = "Alerts when Pomodoro focus sprints finish or revisions are due."
            }
            val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
            manager?.createNotificationChannel(channel)
        }
    }

    fun notifySprintFinished(context: Context, title: String, body: String, enabled: Boolean) {
        if (!enabled) return
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val granted = ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
            if (!granted) return
        }
        ensureNotificationChannel(context)
        val intent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP
        }
        val pendingIntent = PendingIntent.getActivity(
            context,
            2801,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val notification = NotificationCompat.Builder(context, SPRINT_CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_beliver)
            .setContentTitle(title)
            .setContentText(body)
            .setAutoCancel(true)
            .setContentIntent(pendingIntent)
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .build()
        runCatching {
            NotificationManagerCompat.from(context).notify(2801, notification)
        }
    }

    fun triggerHaptic(context: Context, style: HapticStyle, enabled: Boolean) {
        if (!enabled) return
        val vibrator: Vibrator? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            val vm = context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager
            vm?.defaultVibrator
        } else {
            @Suppress("DEPRECATION")
            context.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
        }
        if (vibrator == null || !vibrator.hasVibrator()) return
        val duration = when (style) {
            HapticStyle.SELECTION -> 10L
            HapticStyle.LIGHT -> 18L
            HapticStyle.MEDIUM -> 28L
            HapticStyle.SUCCESS -> 40L
        }
        runCatching {
            vibrator.vibrate(VibrationEffect.createOneShot(duration, VibrationEffect.DEFAULT_AMPLITUDE))
        }
    }

    fun shareJsonFile(context: Context, filename: String, content: String): Boolean {
        return runCatching {
            val dir = File(context.cacheDir, "backups").apply { mkdirs() }
            val outFile = File(dir, filename)
            outFile.writeText(content, Charsets.UTF_8)
            val uri = FileProvider.getUriForFile(
                context,
                "${context.packageName}.fileprovider",
                outFile
            )
            val intent = Intent(Intent.ACTION_SEND).apply {
                type = "application/json"
                putExtra(Intent.EXTRA_STREAM, uri)
                putExtra(Intent.EXTRA_SUBJECT, "BELIVER Workspace Backup ($filename)")
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            val chooser = Intent.createChooser(intent, "Share BELIVER Backup").apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            context.startActivity(chooser)
            true
        }.getOrDefault(false)
    }
}
