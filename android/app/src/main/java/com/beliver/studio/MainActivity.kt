package com.beliver.studio

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.util.Base64
import android.view.View
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.DownloadListener
import android.webkit.PermissionRequest
import android.webkit.URLUtil
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.webkit.ServiceWorkerClientCompat
import androidx.webkit.ServiceWorkerControllerCompat
import androidx.webkit.WebViewAssetLoader
import androidx.webkit.WebViewFeature
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.nio.charset.StandardCharsets

class MainActivity : ComponentActivity() {

    private lateinit var rootContainer: FrameLayout
    private lateinit var webView: WebView
    private lateinit var nativeBridge: BeliverNativeBridge
    private lateinit var assetLoader: WebViewAssetLoader

    private var pageReady = false
    private var splashKeepCondition = true
    private var pendingDeepLink: String? = null
    private var filePathCallback: ValueCallback<Array<Uri>>? = null

    private var customFullscreenView: View? = null
    private var customFullscreenCallback: WebChromeClient.CustomViewCallback? = null

    private val fileChooserLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val callback = filePathCallback
        filePathCallback = null
        if (callback == null) return@registerForActivityResult

        if (result.resultCode != Activity.RESULT_OK || result.data == null) {
            callback.onReceiveValue(null)
            return@registerForActivityResult
        }

        val data = result.data
        val uris = mutableListOf<Uri>()
        val clipData = data?.clipData
        if (clipData != null) {
            for (i in 0 until clipData.itemCount) {
                clipData.getItemAt(i)?.uri?.let { uris.add(it) }
            }
        } else {
            data?.data?.let { uris.add(it) }
        }
        callback.onReceiveValue(if (uris.isEmpty()) null else uris.toTypedArray())
    }

    private val notificationPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { _ ->
        // Permission result handled silently; notifications remain opt-in
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        val splashScreen = installSplashScreen()
        splashScreen.setKeepOnScreenCondition { splashKeepCondition }

        super.onCreate(savedInstanceState)
        enableEdgeToEdge()

        pendingDeepLink = BeliverBridgeUtils.normalizeDeepLink(intent?.dataString)

        rootContainer = FrameLayout(this).apply {
            setBackgroundColor(Color.parseColor("#0B1120"))
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        }

        assetLoader = WebViewAssetLoader.Builder()
            .setDomain(APP_HOST)
            .addPathHandler("/", PublicAssetsPathHandler(applicationContext, "public"))
            .build()

        configureServiceWorkerInterceptor()

        webView = WebView(this).apply {
            layoutParams = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
            setBackgroundColor(Color.parseColor("#0B1120"))
            overScrollMode = View.OVER_SCROLL_NEVER
        }

        nativeBridge = BeliverNativeBridge(this, rootContainer)
        configureWebView(webView)

        rootContainer.addView(webView)
        setContentView(rootContainer)

        ViewCompat.setOnApplyWindowInsetsListener(rootContainer) { view, insets ->
            val barsAndIme = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() or
                    WindowInsetsCompat.Type.ime() or
                    WindowInsetsCompat.Type.displayCutout()
            )
            view.setPadding(barsAndIme.left, barsAndIme.top, barsAndIme.right, barsAndIme.bottom)
            WindowInsetsCompat.CONSUMED
        }

        registerHardwareBackHandler()
        requestNotificationPermissionIfNeeded()

        // Release splash screen safely even if WebView takes slightly longer on cold boot
        rootContainer.postDelayed({ splashKeepCondition = false }, 700L)

        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState)
        } else {
            webView.loadUrl(APP_ORIGIN)
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        val deepLink = BeliverBridgeUtils.normalizeDeepLink(intent.dataString) ?: return
        if (pageReady) {
            dispatchDeepLinkToWeb(deepLink)
        } else {
            pendingDeepLink = deepLink
        }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        webView.saveState(outState)
    }

    override fun onPause() {
        webView.onPause()
        super.onPause()
    }

    override fun onResume() {
        super.onResume()
        webView.onResume()
    }

    override fun onDestroy() {
        exitCustomFullscreenView()
        nativeBridge.release()
        webView.removeJavascriptInterface(JS_BRIDGE_NAME)
        webView.destroy()
        super.onDestroy()
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun configureWebView(target: WebView) {
        val settings = target.settings
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        settings.databaseEnabled = true
        settings.allowFileAccess = true
        settings.allowContentAccess = true
        settings.javaScriptCanOpenWindowsAutomatically = true
        settings.mediaPlaybackRequiresUserGesture = false
        settings.mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
        settings.useWideViewPort = true
        settings.loadWithOverviewMode = true
        settings.builtInZoomControls = false
        settings.displayZoomControls = false
        settings.setSupportMultipleWindows(false)
        settings.cacheMode = WebSettings.LOAD_DEFAULT
        settings.userAgentString = "${settings.userAgentString} BeliverAndroid/28.3"

        val cookieManager = CookieManager.getInstance()
        cookieManager.setAcceptCookie(true)
        cookieManager.setAcceptThirdPartyCookies(target, true)

        target.addJavascriptInterface(nativeBridge, JS_BRIDGE_NAME)

        target.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(
                view: WebView?,
                request: WebResourceRequest?
            ): WebResourceResponse? {
                val uri = request?.url ?: return null
                if (uri.host == APP_HOST) {
                    return assetLoader.shouldInterceptRequest(uri)
                }
                return super.shouldInterceptRequest(view, request)
            }

            override fun shouldOverrideUrlLoading(
                view: WebView?,
                request: WebResourceRequest?
            ): Boolean {
                val uri = request?.url ?: return false
                val scheme = uri.scheme?.lowercase() ?: return false

                if (scheme == "beliver") {
                    dispatchDeepLinkToWeb(uri.toString())
                    return true
                }

                if (uri.host == APP_HOST) {
                    return false
                }

                // Allow embedded iframes (YouTube, Google Drive, Docs) to navigate internally
                if (request.isForMainFrame && (scheme == "http" || scheme == "https")) {
                    return try {
                        startActivity(Intent(Intent.ACTION_VIEW, uri))
                        true
                    } catch (_: Throwable) {
                        false
                    }
                }
                return false
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                pageReady = true
                splashKeepCondition = false
                val queued = pendingDeepLink
                if (queued != null) {
                    pendingDeepLink = null
                    dispatchDeepLinkToWeb(queued)
                }
            }
        }

        target.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(
                webView: WebView?,
                filePathCallback: ValueCallback<Array<Uri>>?,
                fileChooserParams: FileChooserParams?
            ): Boolean {
                this@MainActivity.filePathCallback?.onReceiveValue(null)
                this@MainActivity.filePathCallback = filePathCallback

                val baseIntent = try {
                    fileChooserParams?.createIntent()
                } catch (_: Throwable) {
                    null
                } ?: Intent(Intent.ACTION_GET_CONTENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE)
                    type = "*/*"
                }

                if (fileChooserParams?.mode == FileChooserParams.MODE_OPEN_MULTIPLE) {
                    baseIntent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
                }

                return try {
                    fileChooserLauncher.launch(baseIntent)
                    true
                } catch (_: Throwable) {
                    this@MainActivity.filePathCallback?.onReceiveValue(null)
                    this@MainActivity.filePathCallback = null
                    false
                }
            }

            override fun onShowCustomView(view: View?, callback: CustomViewCallback?) {
                if (view == null) return
                exitCustomFullscreenView()
                customFullscreenView = view
                customFullscreenCallback = callback
                rootContainer.addView(
                    view,
                    FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT
                    )
                )
                webView.visibility = View.GONE
            }

            override fun onHideCustomView() {
                exitCustomFullscreenView()
            }

            override fun onPermissionRequest(request: PermissionRequest?) {
                request ?: return
                val allowed = request.resources.filter { res ->
                    res == PermissionRequest.RESOURCE_PROTECTED_MEDIA_ID ||
                        res == PermissionRequest.RESOURCE_AUDIO_CAPTURE
                }
                if (allowed.isNotEmpty()) {
                    request.grant(allowed.toTypedArray())
                } else {
                    request.deny()
                }
            }
        }

        target.setDownloadListener(
            DownloadListener { url, _, contentDisposition, mimetype, _ ->
                handleWebViewDownload(url, contentDisposition, mimetype)
            }
        )
    }

    private fun handleWebViewDownload(
        url: String?,
        contentDisposition: String?,
        mimetype: String?
    ) {
        if (url.isNullOrBlank()) return
        val guessedName = BeliverBridgeUtils.sanitizeExportFilename(
            URLUtil.guessFileName(url, contentDisposition, mimetype),
            "beliver-export"
        )
        val safeMime = mimetype?.takeIf { it.isNotBlank() }
            ?: BeliverBridgeUtils.guessMimeType(guessedName)

        when {
            url.startsWith("data:", ignoreCase = true) -> {
                val commaIdx = url.indexOf(',')
                if (commaIdx <= 0) return
                val header = url.substring(0, commaIdx)
                val payload = url.substring(commaIdx + 1)
                val isBase64 = header.contains(";base64", ignoreCase = true)
                val decoded = if (isBase64) payload else Uri.decode(payload)
                nativeBridge.shareFile(guessedName, decoded, safeMime, guessedName, isBase64)
            }

            url.startsWith("blob:", ignoreCase = true) -> {
                val jsUrl = JSONObject.quote(url)
                val jsName = JSONObject.quote(guessedName)
                val jsMime = JSONObject.quote(safeMime)
                val script = """
                    (async function() {
                      try {
                        const res = await fetch($jsUrl);
                        const blob = await res.blob();
                        const reader = new FileReader();
                        reader.onloadend = function() {
                          const dataUrl = String(reader.result || '');
                          const idx = dataUrl.indexOf(',');
                          if (idx > 0 && window.$JS_BRIDGE_NAME && window.$JS_BRIDGE_NAME.shareFile) {
                            const b64 = dataUrl.slice(idx + 1);
                            window.$JS_BRIDGE_NAME.shareFile($jsName, b64, blob.type || $jsMime, $jsName, true);
                          }
                        };
                        reader.readAsDataURL(blob);
                      } catch (e) {}
                    })();
                """.trimIndent()
                webView.evaluateJavascript(script, null)
            }

            url.startsWith("http://", ignoreCase = true) || url.startsWith("https://", ignoreCase = true) -> {
                try {
                    startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
                } catch (_: Throwable) {
                    // Ignore missing external handler
                }
            }
        }
    }

    private fun registerHardwareBackHandler() {
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (customFullscreenView != null) {
                    exitCustomFullscreenView()
                    return
                }
                if (pageReady) {
                    webView.evaluateJavascript(
                        "(function(){ if (window.__beliverHandleAndroidBack) { window.__beliverHandleAndroidBack(); return 'handled'; } return 'fallback'; })()"
                    ) { result ->
                        if (result == null || !result.contains("handled")) {
                            if (webView.canGoBack()) {
                                webView.goBack()
                            } else {
                                finish()
                            }
                        }
                    }
                } else {
                    finish()
                }
            }
        })
    }

    private fun dispatchDeepLinkToWeb(rawUrl: String) {
        val quoted = JSONObject.quote(rawUrl)
        webView.evaluateJavascript(
            "window.__beliverHandleDeepLink && window.__beliverHandleDeepLink($quoted);",
            null
        )
    }

    private fun exitCustomFullscreenView() {
        customFullscreenView?.let { rootContainer.removeView(it) }
        customFullscreenView = null
        customFullscreenCallback?.onCustomViewHidden()
        customFullscreenCallback = null
        webView.visibility = View.VISIBLE
    }

    private fun configureServiceWorkerInterceptor() {
        try {
            if (WebViewFeature.isFeatureSupported(WebViewFeature.SERVICE_WORKER_BASIC_USAGE)) {
                val controller = ServiceWorkerControllerCompat.getInstance()
                controller.setServiceWorkerClient(object : ServiceWorkerClientCompat() {
                    override fun shouldInterceptRequest(request: WebResourceRequest): WebResourceResponse? {
                        return if (request.url.host == APP_HOST) {
                            assetLoader.shouldInterceptRequest(request.url)
                        } else {
                            null
                        }
                    }
                })
            }
        } catch (_: Throwable) {
            // Safe fallback if WebView provider does not support SW interception
        }
    }

    private fun requestNotificationPermissionIfNeeded() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val status = ContextCompat.checkSelfPermission(
                this,
                Manifest.permission.POST_NOTIFICATIONS
            )
            if (status != PackageManager.PERMISSION_GRANTED) {
                notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
            }
        }
    }

    private class PublicAssetsPathHandler(
        private val context: Context,
        private val rootFolder: String
    ) : WebViewAssetLoader.PathHandler {

        override fun handle(path: String): WebResourceResponse {
            val relative = BeliverBridgeUtils.resolveAssetRelativePath(path)
                ?: return notFoundResponse()

            val directResponse = openAssetResponse(relative)
            if (directResponse != null) return directResponse

            if (BeliverBridgeUtils.shouldFallbackToSpaIndex(relative)) {
                val spaFallback = openAssetResponse("index.html")
                if (spaFallback != null) return spaFallback
            }

            return notFoundResponse()
        }

        private fun openAssetResponse(relativePath: String): WebResourceResponse? {
            return try {
                val fullAssetPath = "$rootFolder/$relativePath"
                val stream = context.assets.open(fullAssetPath)
                val mime = BeliverBridgeUtils.guessMimeType(relativePath)
                val isText = mime.startsWith("text/") ||
                    mime == "application/javascript" ||
                    mime == "application/json" ||
                    mime == "image/svg+xml"

                val headers = HashMap<String, String>().apply {
                    put("Access-Control-Allow-Origin", "*")
                    put(
                        "Cache-Control",
                        if (relativePath == "index.html") "no-cache" else "public, max-age=31536000"
                    )
                }

                WebResourceResponse(
                    mime,
                    if (isText) "UTF-8" else null,
                    200,
                    "OK",
                    headers,
                    stream
                )
            } catch (_: Throwable) {
                null
            }
        }

        private fun notFoundResponse(): WebResourceResponse {
            return WebResourceResponse(
                "text/plain",
                "UTF-8",
                404,
                "Not Found",
                mapOf("Cache-Control" to "no-store"),
                ByteArrayInputStream("Not Found".toByteArray(StandardCharsets.UTF_8))
            )
        }
    }

    companion object {
        private const val APP_HOST = "appassets.androidplatform.net"
        private const val APP_ORIGIN = "https://$APP_HOST/"
        private const val JS_BRIDGE_NAME = "BeliverAndroid"
    }
}
