package com.beliver.studio

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.os.Build
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.print.PrintAttributes
import android.print.PrintManager
import android.speech.tts.TextToSpeech
import android.util.Base64
import android.view.View
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.ComponentActivity
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.core.view.WindowCompat
import java.io.File
import java.nio.charset.StandardCharsets
import java.util.Locale
import java.util.concurrent.atomic.AtomicInteger

class BeliverNativeBridge(
    private val activity: ComponentActivity,
    private val rootContainer: View
) {
    private val notificationIdCounter = AtomicInteger(2000)
    private var textToSpeech: TextToSpeech? = null
    private var ttsReady = false
    private var pendingSpeech: Triple<String, Float, Float>? = null
    private var activePrintWebView: WebView? = null

    init {
        textToSpeech = TextToSpeech(activity.applicationContext) { status ->
            if (status == TextToSpeech.SUCCESS) {
                textToSpeech?.language = Locale.US
                ttsReady = true
                val queued = pendingSpeech
                pendingSpeech = null
                if (queued != null) {
                    speakInternal(queued.first, queued.second, queued.third)
                }
            }
        }
    }

    @JavascriptInterface
    fun isNativeAndroid(): Boolean = true

    @JavascriptInterface
    fun triggerHaptic(kind: String?) {
        val vibrator = resolveVibrator() ?: return
        if (!vibrator.hasVibrator()) return
        val (durationMs, amplitude) = when (kind?.lowercase(Locale.ROOT)) {
            "medium" -> 18L to 160
            "success" -> 22L to 200
            "warning" -> 30L to 230
            "selection" -> 8L to 90
            else -> 12L to 120
        }
        try {
            vibrator.vibrate(VibrationEffect.createOneShot(durationMs, amplitude))
        } catch (_: Throwable) {
            // Ignore device-specific vibrator errors
        }
    }

    @JavascriptInterface
    fun syncStatusBar(bgHex: String?, isDark: Boolean) {
        val parsedColor = try {
            Color.parseColor(bgHex ?: if (isDark) "#0f172a" else "#ffffff")
        } catch (_: Throwable) {
            if (isDark) Color.parseColor("#0f172a") else Color.WHITE
        }

        activity.runOnUiThread {
            rootContainer.setBackgroundColor(parsedColor)
            val window = activity.window
            @Suppress("DEPRECATION")
            window.statusBarColor = parsedColor
            @Suppress("DEPRECATION")
            window.navigationBarColor = parsedColor
            val controller = WindowCompat.getInsetsController(window, window.decorView)
            controller.isAppearanceLightStatusBars = !isDark
            controller.isAppearanceLightNavigationBars = !isDark
        }
    }

    @JavascriptInterface
    fun fireNotification(title: String?, body: String?) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val granted = ContextCompat.checkSelfPermission(
                activity,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
            if (!granted) return
        }

        val safeTitle = title?.takeIf { it.isNotBlank() } ?: "BELIVER Study Studio"
        val safeBody = body?.takeIf { it.isNotBlank() } ?: "Your study session update is ready."

        val notification = NotificationCompat.Builder(activity, BeliverApplication.STUDY_CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_beliver)
            .setContentTitle(safeTitle)
            .setContentText(safeBody)
            .setStyle(NotificationCompat.BigTextStyle().bigText(safeBody))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .build()

        try {
            NotificationManagerCompat.from(activity).notify(
                notificationIdCounter.incrementAndGet(),
                notification
            )
        } catch (_: SecurityException) {
            // Permission revoked
        }
    }

    @JavascriptInterface
    fun shareFile(
        filename: String?,
        content: String?,
        mimeType: String?,
        title: String?,
        isBase64: Boolean
    ): Boolean {
        return try {
            val safeName = BeliverBridgeUtils.sanitizeExportFilename(filename)
            val safeMime = mimeType?.takeIf { it.isNotBlank() }
                ?: BeliverBridgeUtils.guessMimeType(safeName)
            val exportDir = File(activity.cacheDir, "exports").apply { mkdirs() }
            val outFile = File(exportDir, safeName)

            val bytes = if (isBase64) {
                Base64.decode(content ?: "", Base64.DEFAULT)
            } else {
                (content ?: "").toByteArray(StandardCharsets.UTF_8)
            }
            outFile.writeBytes(bytes)

            val uri = FileProvider.getUriForFile(
                activity,
                "${activity.packageName}.fileprovider",
                outFile
            )

            val sendIntent = Intent(Intent.ACTION_SEND).apply {
                type = safeMime
                putExtra(Intent.EXTRA_STREAM, uri)
                putExtra(Intent.EXTRA_SUBJECT, title?.takeIf { it.isNotBlank() } ?: safeName)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }

            activity.runOnUiThread {
                val chooser = Intent.createChooser(
                    sendIntent,
                    title?.takeIf { it.isNotBlank() } ?: "Export from BELIVER"
                )
                activity.startActivity(chooser)
            }
            true
        } catch (_: Throwable) {
            false
        }
    }

    @JavascriptInterface
    fun printHtmlDocument(title: String?, html: String?): Boolean {
        val safeTitle = title?.takeIf { it.isNotBlank() } ?: "BELIVER Document"
        val safeHtml = html ?: return false

        activity.runOnUiThread {
            try {
                val printWebView = WebView(activity)
                printWebView.settings.javaScriptEnabled = true
                printWebView.settings.domStorageEnabled = true
                activePrintWebView = printWebView

                printWebView.webViewClient = object : WebViewClient() {
                    override fun shouldOverrideUrlLoading(
                        view: WebView?,
                        request: WebResourceRequest?
                    ): Boolean = false

                    override fun onPageFinished(view: WebView?, url: String?) {
                        val targetView = view ?: return
                        val printManager = activity.getSystemService(Context.PRINT_SERVICE) as? PrintManager
                        if (printManager != null) {
                            val adapter = targetView.createPrintDocumentAdapter(safeTitle)
                            printManager.print(
                                safeTitle,
                                adapter,
                                PrintAttributes.Builder()
                                    .setMediaSize(PrintAttributes.MediaSize.ISO_A4)
                                    .build()
                            )
                        }
                        activePrintWebView = null
                    }
                }

                printWebView.loadDataWithBaseURL(
                    "https://appassets.androidplatform.net/",
                    safeHtml,
                    "text/html",
                    "UTF-8",
                    null
                )
            } catch (_: Throwable) {
                activePrintWebView = null
            }
        }
        return true
    }

    @JavascriptInterface
    fun speakText(text: String?, rate: Float, pitch: Float) {
        val content = text?.trim().orEmpty()
        if (content.isEmpty()) return
        if (!ttsReady) {
            pendingSpeech = Triple(content, rate, pitch)
            return
        }
        speakInternal(content, rate, pitch)
    }

    @JavascriptInterface
    fun stopSpeaking() {
        pendingSpeech = null
        try {
            textToSpeech?.stop()
        } catch (_: Throwable) {
            // Non-fatal
        }
    }

    @JavascriptInterface
    fun exitApp() {
        activity.runOnUiThread {
            activity.finishAffinity()
        }
    }

    fun release() {
        activePrintWebView?.destroy()
        activePrintWebView = null
        try {
            textToSpeech?.stop()
            textToSpeech?.shutdown()
        } catch (_: Throwable) {
            // Non-fatal
        }
        textToSpeech = null
    }

    private fun speakInternal(text: String, rate: Float, pitch: Float) {
        try {
            textToSpeech?.setSpeechRate(rate.coerceIn(0.5f, 2.5f))
            textToSpeech?.setPitch(pitch.coerceIn(0.5f, 2.0f))
            textToSpeech?.speak(text, TextToSpeech.QUEUE_FLUSH, null, "beliver_tts")
        } catch (_: Throwable) {
            // Non-fatal
        }
    }

    private fun resolveVibrator(): Vibrator? {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            val manager = activity.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager
            manager?.defaultVibrator
        } else {
            @Suppress("DEPRECATION")
            activity.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
        }
    }
}
