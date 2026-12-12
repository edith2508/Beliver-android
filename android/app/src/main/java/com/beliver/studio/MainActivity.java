package com.beliver.studio;

import android.app.Activity;
import android.app.KeyguardManager;
import android.content.ComponentCallbacks2;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.webkit.CookieManager;
import android.webkit.WebSettings;
import android.webkit.WebView;

import androidx.annotation.NonNull;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsAnimationCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import com.getcapacitor.BridgeActivity;
import com.getcapacitor.JSObject;

import java.util.List;

public class MainActivity extends BridgeActivity {
    public static final int REQ_DEVICE_LOCK = 9411;

    public interface DeviceLockCallback {
        void onResult(boolean authenticated, String reason);
    }

    private JSObject pendingSharePayload = null;
    private String pendingDeepLinkUrl = null;
    private DeviceLockCallback pendingLockCallback = null;
    private boolean lastImeVisible = false;

    private void ensureContentChildrenMatchParent(View contentRoot) {
        if (!(contentRoot instanceof ViewGroup)) return;
        ViewGroup group = (ViewGroup) contentRoot;
        int count = group.getChildCount();
        for (int i = 0; i < count; i++) {
            View child = group.getChildAt(i);
            if (child == null) continue;
            ViewGroup.LayoutParams lp = child.getLayoutParams();
            if (lp != null && (lp.height != ViewGroup.LayoutParams.MATCH_PARENT || lp.width != ViewGroup.LayoutParams.MATCH_PARENT)) {
                lp.width = ViewGroup.LayoutParams.MATCH_PARENT;
                lp.height = ViewGroup.LayoutParams.MATCH_PARENT;
                child.setLayoutParams(lp);
            }
        }
    }

    private void notifyWebViewViewportRestored() {
        if (this.bridge == null || this.bridge.getWebView() == null) return;
        WebView webView = this.bridge.getWebView();
        webView.requestLayout();
        webView.evaluateJavascript(
                "(function(){try{window.scrollTo(0,0);document.documentElement.scrollTop=0;document.body.scrollTop=0;window.dispatchEvent(new Event('resize'));}catch(e){}})();",
                null
        );
    }

    private void applySafeContentInsets(View contentRoot, WindowInsetsCompat windowInsets) {
        if (contentRoot == null || windowInsets == null) return;

        Insets systemInsets = windowInsets.getInsets(
                WindowInsetsCompat.Type.systemBars()
                        | WindowInsetsCompat.Type.displayCutout()
        );
        boolean imeVisible = windowInsets.isVisible(WindowInsetsCompat.Type.ime());
        Insets imeInsets = windowInsets.getInsets(WindowInsetsCompat.Type.ime());
        int bottomInset = Math.max(systemInsets.bottom, imeVisible ? imeInsets.bottom : 0);

        ensureContentChildrenMatchParent(contentRoot);

        boolean paddingChanged =
                contentRoot.getPaddingLeft() != systemInsets.left
                        || contentRoot.getPaddingTop() != systemInsets.top
                        || contentRoot.getPaddingRight() != systemInsets.right
                        || contentRoot.getPaddingBottom() != bottomInset;

        if (paddingChanged) {
            contentRoot.setPadding(
                    systemInsets.left,
                    systemInsets.top,
                    systemInsets.right,
                    bottomInset
            );
            contentRoot.requestLayout();
        }

        boolean imeJustClosed = lastImeVisible && !imeVisible;
        lastImeVisible = imeVisible;

        if (imeJustClosed) {
            contentRoot.postDelayed(this::syncWindowInsetsNow, 80);
            contentRoot.postDelayed(() -> {
                syncWindowInsetsNow();
                notifyWebViewViewportRestored();
            }, 220);
        }
    }

    private void syncWindowInsetsNow() {
        View contentRoot = findViewById(android.R.id.content);
        if (contentRoot == null) return;
        ensureContentChildrenMatchParent(contentRoot);
        WindowInsetsCompat rootInsets = ViewCompat.getRootWindowInsets(contentRoot);
        if (rootInsets != null) {
            applySafeContentInsets(contentRoot, rootInsets);
        }
        ViewCompat.requestApplyInsets(contentRoot);
        contentRoot.requestLayout();
    }

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(BeliverNativePlugin.class);
        registerPlugin(BeliverBrowserPlugin.class);
        super.onCreate(savedInstanceState);

        Window window = getWindow();
        if (window != null) {
            WindowCompat.setDecorFitsSystemWindows(window, false);
        }

        View contentRoot = findViewById(android.R.id.content);
        if (contentRoot != null) {
            contentRoot.setBackgroundColor(Color.parseColor("#0B1120"));
            ViewCompat.setOnApplyWindowInsetsListener(contentRoot, (view, windowInsets) -> {
                applySafeContentInsets(view, windowInsets);
                return WindowInsetsCompat.CONSUMED;
            });
            ViewCompat.setWindowInsetsAnimationCallback(
                    contentRoot,
                    new WindowInsetsAnimationCompat.Callback(
                            WindowInsetsAnimationCompat.Callback.DISPATCH_MODE_CONTINUE_ON_SUBTREE
                    ) {
                        @NonNull
                        @Override
                        public WindowInsetsCompat onProgress(
                                @NonNull WindowInsetsCompat insets,
                                @NonNull List<WindowInsetsAnimationCompat> runningAnimations
                        ) {
                            applySafeContentInsets(contentRoot, insets);
                            return insets;
                        }

                        @Override
                        public void onEnd(@NonNull WindowInsetsAnimationCompat animation) {
                            super.onEnd(animation);
                            syncWindowInsetsNow();
                            if (!lastImeVisible) {
                                notifyWebViewViewportRestored();
                            }
                        }
                    }
            );
            ViewCompat.requestApplyInsets(contentRoot);
        }

        applySystemBarTheme("#0B1120", true);

        if (this.bridge != null && this.bridge.getWebView() != null) {
            WebView webView = this.bridge.getWebView();
            WebSettings settings = webView.getSettings();
            settings.setDomStorageEnabled(true);
            settings.setDatabaseEnabled(true);
            settings.setMediaPlaybackRequiresUserGesture(false);
            settings.setJavaScriptCanOpenWindowsAutomatically(true);
            settings.setSupportMultipleWindows(false);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                settings.setOffscreenPreRaster(false);
            }

            CookieManager cookieManager = CookieManager.getInstance();
            cookieManager.setAcceptCookie(true);
            cookieManager.setAcceptThirdPartyCookies(webView, true);
        }

        captureIncomingIntent(getIntent(), false);
    }

    @Override
    public void onTrimMemory(int level) {
        super.onTrimMemory(level);
        if (this.bridge == null || this.bridge.getWebView() == null) return;
        WebView webView = this.bridge.getWebView();
        String pressure = null;
        if (level >= ComponentCallbacks2.TRIM_MEMORY_COMPLETE
                || level == ComponentCallbacks2.TRIM_MEMORY_RUNNING_CRITICAL) {
            pressure = "critical";
        } else if (level >= ComponentCallbacks2.TRIM_MEMORY_MODERATE
                || level == ComponentCallbacks2.TRIM_MEMORY_RUNNING_LOW
                || level == ComponentCallbacks2.TRIM_MEMORY_UI_HIDDEN) {
            pressure = "moderate";
        }
        if (pressure != null) {
            final String levelStr = pressure;
            runOnUiThread(() -> {
                try {
                    // Release RAM-only WebView image/decode cache while preserving offline disk cache
                    webView.clearCache(false);
                    webView.evaluateJavascript(
                            "(function(){try{window.dispatchEvent(new CustomEvent('beliver-memory-pressure',{detail:{level:'"
                                    + levelStr
                                    + "'}}));}catch(e){}})();",
                            null
                    );
                } catch (Exception ignored) {
                }
            });
        }
    }

    @Override
    public void onResume() {
        super.onResume();
        View contentRoot = findViewById(android.R.id.content);
        if (contentRoot != null) {
            contentRoot.post(this::syncWindowInsetsNow);
        }
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            View contentRoot = findViewById(android.R.id.content);
            if (contentRoot != null) {
                contentRoot.post(this::syncWindowInsetsNow);
            }
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        captureIncomingIntent(intent, true);
    }

    private void captureIncomingIntent(Intent intent, boolean notifyNow) {
        if (intent == null) return;
        String action = intent.getAction();

        if (Intent.ACTION_SEND.equals(action)) {
            String sharedText = intent.getStringExtra(Intent.EXTRA_TEXT);
            String sharedSubject = intent.getStringExtra(Intent.EXTRA_SUBJECT);
            if (sharedText != null && !sharedText.trim().isEmpty()) {
                JSObject payload = new JSObject();
                payload.put("text", sharedText.trim());
                payload.put("subject", sharedSubject != null ? sharedSubject.trim() : "");
                payload.put("receivedAt", System.currentTimeMillis());
                this.pendingSharePayload = payload;
                if (notifyNow) {
                    BeliverNativePlugin.dispatchSharedContent(payload);
                }
            }
            return;
        }

        if (Intent.ACTION_VIEW.equals(action)) {
            Uri data = intent.getData();
            if (data != null && "beliver".equalsIgnoreCase(data.getScheme())) {
                String deepUrl = data.toString();
                this.pendingDeepLinkUrl = deepUrl;
                if (notifyNow) {
                    BeliverNativePlugin.dispatchDeepLink(deepUrl);
                }
            }
        }
    }

    public JSObject consumePendingSharePayload() {
        JSObject out = this.pendingSharePayload;
        this.pendingSharePayload = null;
        return out;
    }

    public String consumePendingDeepLinkUrl() {
        String out = this.pendingDeepLinkUrl;
        this.pendingDeepLinkUrl = null;
        return out;
    }

    public boolean isDeviceLockSecure() {
        KeyguardManager km = (KeyguardManager) getSystemService(Context.KEYGUARD_SERVICE);
        if (km == null) return false;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            return km.isDeviceSecure();
        }
        return km.isKeyguardSecure();
    }

    public void requestDeviceAuthentication(String title, String description, DeviceLockCallback callback) {
        runOnUiThread(() -> {
            KeyguardManager km = (KeyguardManager) getSystemService(Context.KEYGUARD_SERVICE);
            if (km == null || !isDeviceLockSecure()) {
                callback.onResult(false, "no_device_lock");
                return;
            }
            try {
                @SuppressWarnings("deprecation")
                Intent authIntent = km.createConfirmDeviceCredentialIntent(
                        title != null && !title.isEmpty() ? title : "Unlock BELIVER",
                        description != null && !description.isEmpty() ? description : "Verify with Fingerprint, Face, or Device PIN"
                );
                if (authIntent == null) {
                    callback.onResult(false, "unavailable");
                    return;
                }
                this.pendingLockCallback = callback;
                startActivityForResult(authIntent, REQ_DEVICE_LOCK);
            } catch (Exception ex) {
                this.pendingLockCallback = null;
                callback.onResult(false, "error");
            }
        });
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == REQ_DEVICE_LOCK) {
            DeviceLockCallback cb = this.pendingLockCallback;
            this.pendingLockCallback = null;
            if (cb != null) {
                cb.onResult(resultCode == Activity.RESULT_OK, resultCode == Activity.RESULT_OK ? "ok" : "cancelled");
            }
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    public void applySystemBarTheme(String hexColor, boolean isDarkTheme) {
        runOnUiThread(() -> {
            int parsedColor = Color.parseColor("#0B1120");
            if (hexColor != null && !hexColor.trim().isEmpty()) {
                try {
                    parsedColor = Color.parseColor(hexColor.trim());
                } catch (IllegalArgumentException ignored) {
                    // Keep safe fallback background color
                }
            }

            View contentRoot = findViewById(android.R.id.content);
            if (contentRoot != null) {
                contentRoot.setBackgroundColor(parsedColor);
            }

            Window window = getWindow();
            if (window != null) {
                if (Build.VERSION.SDK_INT < Build.VERSION_CODES.VANILLA_ICE_CREAM) {
                    window.setStatusBarColor(parsedColor);
                    window.setNavigationBarColor(parsedColor);
                }
                View decorView = window.getDecorView();
                WindowInsetsControllerCompat controller =
                        WindowCompat.getInsetsController(window, decorView);
                if (controller != null) {
                    controller.setAppearanceLightStatusBars(!isDarkTheme);
                    controller.setAppearanceLightNavigationBars(!isDarkTheme);
                }
            }
        });
    }
}
