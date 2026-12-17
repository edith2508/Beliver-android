package com.beliver.studio;

import android.app.Activity;
import android.app.ActivityManager;
import android.app.DownloadManager;
import android.content.ComponentCallbacks2;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Outline;
import android.graphics.Path;
import android.graphics.Rect;
import android.graphics.RectF;
import android.graphics.Region;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Message;
import android.util.DisplayMetrics;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.ViewOutlineProvider;
import android.webkit.CookieManager;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.URLUtil;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebStorage;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;

import androidx.webkit.UserAgentMetadata;
import androidx.webkit.WebSettingsCompat;
import androidx.webkit.WebViewFeature;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import javax.net.ssl.HttpsURLConnection;

@CapacitorPlugin(name = "BeliverBrowser")
public class BeliverBrowserPlugin extends Plugin {
    private static final int DEFAULT_MAX_LIVE_WEBVIEWS = 4;
    private volatile int maxLiveWebViews = DEFAULT_MAX_LIVE_WEBVIEWS;
    private final Set<String> protectedTabTokens = new HashSet<>();
    private ComponentCallbacks2 memoryCallbacks;
    private static final Pattern CHROME_VERSION_PATTERN = Pattern.compile("Chrome/(\\d+(?:\\.\\d+){0,3})");
    private static final String FALLBACK_CHROME_FULL_VERSION = "135.0.7049.111";
    private static final String DESKTOP_USER_AGENT =
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/135.0.0.0 Safari/537.36";
    // Compatibility fallback profiles for retryGoogleSignIn when a site strictly challenges Client Hints
    private static final String GOOGLE_OAUTH_FIREFOX_DESKTOP_UA =
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:136.0) Gecko/20100101 Firefox/136.0";
    private static final String GOOGLE_OAUTH_FIREFOX_MOBILE_UA =
            "Mozilla/5.0 (Android 14; Mobile; rv:136.0) Gecko/136.0 Firefox/136.0";
    private static final int AUTH_PROFILE_CLEAN_CHROME = 0;
    private static final int AUTH_PROFILE_MOBILE_CHROME = 1;
    private static final int AUTH_PROFILE_FIREFOX_CLEAN_CH = 2;

    private static final Set<String> AD_TRACKER_DOMAINS = new HashSet<>(Arrays.asList(
            "doubleclick.net",
            "googlesyndication.com",
            "googleadservices.com",
            "google-analytics.com",
            "googletagmanager.com",
            "adservice.google.com",
            "adnxs.com",
            "adsrvr.org",
            "criteo.com",
            "criteo.net",
            "outbrain.com",
            "taboola.com",
            "pubmatic.com",
            "rubiconproject.com",
            "openx.net",
            "amazon-adsystem.com",
            "moatads.com",
            "scorecardresearch.com",
            "hotjar.com",
            "popads.net",
            "propellerads.com",
            "mgid.com",
            "revcontent.com",
            "zedo.com",
            "adroll.com",
            "bidswitch.net",
            "casalemedia.com",
            "quantserve.com",
            "chartbeat.com",
            "mixpanel.com",
            "segment.io",
            "ads-twitter.com",
            "advertising.com",
            "adform.net",
            "media.net",
            "sharethrough.com",
            "smartadserver.com",
            "yieldmo.com"
    ));

    // Additional DNS-level ad/telemetry/malware domains blocked when AdGuard / Quad9 Private DNS is active (#23)
    private static final Set<String> PRIVATE_DNS_ADGUARD_DOMAINS = new HashSet<>(Arrays.asList(
            "adcolony.com",
            "applovin.com",
            "app-measurement.com",
            "branch.io",
            "bugsnag.com",
            "clarity.ms",
            "flurry.com",
            "inmobi.com",
            "ironsrc.com",
            "kochava.com",
            "onesignal.com",
            "unityads.unity3d.com",
            "vungle.com"
    ));

    private static final Set<String> PRIVATE_DNS_QUAD9_MALWARE_DOMAINS = new HashSet<>(Arrays.asList(
            "coinhive.com",
            "coin-hive.com",
            "cryptoloot.pro",
            "popcash.net",
            "adsterra.com",
            "exoclick.com",
            "juicyads.com",
            "trafficjunky.net",
            "clickadu.com",
            "hilltopads.net"
    ));

    // Essential YouTube Website playback, media CDN, and integrity hosts — NEVER broken by HTTP 204 interception (#20)
    private static final Set<String> YOUTUBE_ESSENTIAL_HOSTS = new HashSet<>(Arrays.asList(
            "youtube.com",
            "youtu.be",
            "youtube-nocookie.com",
            "googlevideo.com",
            "ytimg.com",
            "ggpht.com",
            "jnn-pa.googleapis.com",
            "youtubei.googleapis.com",
            "gstatic.com",
            "accounts.google.com",
            "fonts.googleapis.com",
            "fonts.gstatic.com"
    ));

    private static final Set<String> YOUTUBE_PLAYBACK_HANDSHAKE_HOSTS = new HashSet<>(Arrays.asList(
            "doubleclick.net",
            "googlesyndication.com",
            "googleadservices.com",
            "adservice.google.com",
            "google-analytics.com",
            "googletagmanager.com",
            "play.google.com"
    ));

    private static final Set<String> SHIELD_TRACKER_DOMAINS = new HashSet<>(Arrays.asList(
            "google-analytics.com",
            "googletagmanager.com",
            "connect.facebook.net",
            "pixel.facebook.com",
            "analytics.tiktok.com",
            "hotjar.com",
            "mixpanel.com",
            "segment.io",
            "amplitude.com",
            "scorecardresearch.com",
            "quantserve.com",
            "clarity.ms",
            "fullstory.com",
            "newrelic.com",
            "sentry.io",
            "chartbeat.com"
    ));

    private static final Set<String> SHIELD_DISTRACTION_DOMAINS = new HashSet<>(Arrays.asList(
            "instagram.com",
            "tiktok.com",
            "facebook.com",
            "snapchat.com",
            "pinterest.com",
            "9gag.com",
            "twitch.tv"
    ));

    private static final String DOH_URL_ADGUARD = "https://dns.adguard-dns.com/dns-query";
    private static final String DOH_URL_CLOUDFLARE = "https://cloudflare-dns.com/dns-query";
    private static final String DOH_URL_QUAD9 = "https://dns.quad9.net/dns-query";
    private static final int DNS_CACHE_MAX_ENTRIES = 400;
    private static final long DNS_CACHE_TTL_MS = 5 * 60 * 1000L;

    private static final class DnsCacheEntry {
        final boolean blocked;
        final long expiresAtMs;

        DnsCacheEntry(boolean blocked, long expiresAtMs) {
            this.blocked = blocked;
            this.expiresAtMs = expiresAtMs;
        }
    }

    private static final class DohWireResult {
        final int rcode;
        final String firstIp;
        final boolean blocked;

        DohWireResult(int rcode, String firstIp, boolean blocked) {
            this.rcode = rcode;
            this.firstIp = firstIp;
            this.blocked = blocked;
        }
    }

    private static final class DohProbeOutcome {
        final boolean ok;
        final int rcode;
        final boolean blocked;
        final String firstIp;
        final long latencyMs;
        final String error;

        DohProbeOutcome(boolean ok, int rcode, boolean blocked, String firstIp, long latencyMs, String error) {
            this.ok = ok;
            this.rcode = rcode;
            this.blocked = blocked;
            this.firstIp = firstIp;
            this.latencyMs = latencyMs;
            this.error = error;
        }
    }

    private static final String PREFS_BROWSER_DNS = "beliver_browser_private_dns_prefs";

    /**
     * Container that wraps each native Chromium WebView, clips rounded window corners,
     * punches out higher-z HTML UI regions (floating windows, dock arrow/tray, side rails),
     * and passes touch events inside those cutouts straight through to Capacitor's WebView.
     */
    private static final class OccludedWebViewContainer extends FrameLayout {
        private final List<RectF> occlusionRects = new ArrayList<>();
        private final List<Float> occlusionRadii = new ArrayList<>();
        private final Path scratchPath = new Path();
        private float cornerRadiusPx = 0f;

        OccludedWebViewContainer(Context context) {
            super(context);
            setWillNotDraw(false);
            setClipChildren(true);
            setClipToPadding(true);
            setBackgroundColor(Color.TRANSPARENT);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                setOutlineProvider(new ViewOutlineProvider() {
                    @Override
                    public void getOutline(View view, Outline outline) {
                        int w = view.getWidth();
                        int h = view.getHeight();
                        if (w <= 0 || h <= 0) return;
                        if (cornerRadiusPx > 0.5f) {
                            // Clip bottom corners cleanly while keeping top edge flush with the browser toolbar
                            int r = Math.round(cornerRadiusPx);
                            outline.setRoundRect(0, -r, w, h, cornerRadiusPx);
                        } else {
                            outline.setRect(0, 0, w, h);
                        }
                    }
                });
            }
        }

        void setCornerRadiusPx(float radiusPx) {
            float clamped = Math.max(0f, radiusPx);
            if (Math.abs(this.cornerRadiusPx - clamped) < 0.5f) return;
            this.cornerRadiusPx = clamped;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                setClipToOutline(clamped > 0.5f);
                invalidateOutline();
            }
            invalidate();
        }

        void setOcclusionRects(List<RectF> rects, List<Float> radii) {
            boolean changed = rects.size() != occlusionRects.size();
            if (!changed) {
                for (int i = 0; i < rects.size(); i++) {
                    RectF a = rects.get(i);
                    RectF b = occlusionRects.get(i);
                    if (Math.abs(a.left - b.left) > 0.5f
                            || Math.abs(a.top - b.top) > 0.5f
                            || Math.abs(a.right - b.right) > 0.5f
                            || Math.abs(a.bottom - b.bottom) > 0.5f
                            || Math.abs(radii.get(i) - occlusionRadii.get(i)) > 0.5f) {
                        changed = true;
                        break;
                    }
                }
            }
            if (!changed) return;
            occlusionRects.clear();
            occlusionRadii.clear();
            occlusionRects.addAll(rects);
            occlusionRadii.addAll(radii);
            invalidate();
        }

        private boolean isPointOccluded(float x, float y) {
            for (int i = 0; i < occlusionRects.size(); i++) {
                if (occlusionRects.get(i).contains(x, y)) {
                    return true;
                }
            }
            return false;
        }

        @Override
        public boolean dispatchTouchEvent(MotionEvent ev) {
            if (ev != null && !occlusionRects.isEmpty()) {
                int action = ev.getActionMasked();
                if (action == MotionEvent.ACTION_DOWN
                        || action == MotionEvent.ACTION_POINTER_DOWN
                        || action == MotionEvent.ACTION_HOVER_MOVE) {
                    int idx = ev.getActionIndex();
                    if (isPointOccluded(ev.getX(idx), ev.getY(idx))) {
                        return false;
                    }
                }
            }
            return super.dispatchTouchEvent(ev);
        }

        @Override
        protected void dispatchDraw(Canvas canvas) {
            if (occlusionRects.isEmpty()) {
                super.dispatchDraw(canvas);
                return;
            }
            int saveCount = canvas.save();
            for (int i = 0; i < occlusionRects.size(); i++) {
                RectF hole = occlusionRects.get(i);
                float radius = occlusionRadii.get(i);
                if (radius > 0.5f) {
                    scratchPath.reset();
                    scratchPath.addRoundRect(hole, radius, radius, Path.Direction.CW);
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                        canvas.clipOutPath(scratchPath);
                    } else {
                        //noinspection deprecation
                        canvas.clipPath(scratchPath, Region.Op.DIFFERENCE);
                    }
                } else {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                        canvas.clipOutRect(hole);
                    } else {
                        //noinspection deprecation
                        canvas.clipRect(hole, Region.Op.DIFFERENCE);
                    }
                }
            }
            super.dispatchDraw(canvas);
            canvas.restoreToCount(saveCount);
        }
    }

    private static final class BrowserSession {
        final String tabId;
        final OccludedWebViewContainer container;
        final WebView webView;
        final String defaultUserAgent;
        final String engineChromeVersion;
        volatile String currentUrl = "";
        volatile String currentTitle = "";
        volatile boolean desktopMode = true;
        volatile int authCompatProfile = AUTH_PROFILE_CLEAN_CHROME;
        volatile boolean visible = false;
        volatile int zIndex = 10;
        final AtomicInteger blockedCount = new AtomicInteger(0);
        volatile long lastTouchedAt = System.currentTimeMillis();

        BrowserSession(
                String tabId,
                OccludedWebViewContainer container,
                WebView webView,
                String defaultUserAgent,
                String engineChromeVersion
        ) {
            this.tabId = tabId;
            this.container = container;
            this.webView = webView;
            this.defaultUserAgent = defaultUserAgent;
            this.engineChromeVersion = engineChromeVersion;
        }
    }

    private final ConcurrentHashMap<String, BrowserSession> sessions = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, DnsCacheEntry> dnsBlockCache = new ConcurrentHashMap<>();
    private final ExecutorService dohExecutor = Executors.newCachedThreadPool();
    private FrameLayout overlayContainer;
    private volatile boolean adBlockEnabled = true;
    private volatile String shieldMode = "standard";
    private volatile boolean shieldAdsEnabled = true;
    private volatile boolean shieldTrackersEnabled = false;
    private volatile boolean shieldPopupsEnabled = true;
    private volatile boolean shieldCookieBannersEnabled = false;
    private volatile boolean shieldDistractionsEnabled = false;
    private final Set<String> shieldAllowlistedHosts = ConcurrentHashMap.newKeySet();
    private final Set<String> shieldCustomBlockedHosts = ConcurrentHashMap.newKeySet();
    private volatile String privateDnsProvider = "off";
    private volatile String privateDnsDohUrl = "";
    private volatile String privateDnsHostname = "";
    private View customVideoView;
    private WebChromeClient.CustomViewCallback customVideoCallback;
    private FrameLayout activePopupHost;
    private WebView activePopupWebView;

    private JSObject buildMemoryInfoPayload(int trimLevel, int overridePressure, String reason) {
        JSObject payload = new JSObject();
        long totalBytes = 0L;
        long availBytes = 0L;
        boolean lowMemory = false;
        int computedPressure = 0;

        Activity act = getActivity();
        if (act != null) {
            ActivityManager am = (ActivityManager) act.getSystemService(Context.ACTIVITY_SERVICE);
            if (am != null) {
                ActivityManager.MemoryInfo mi = new ActivityManager.MemoryInfo();
                am.getMemoryInfo(mi);
                totalBytes = mi.totalMem;
                availBytes = mi.availMem;
                lowMemory = mi.lowMemory;
                if (lowMemory) {
                    computedPressure = 3;
                } else if (totalBytes > 0L) {
                    double availRatio = (double) availBytes / (double) totalBytes;
                    if (availRatio < 0.12) computedPressure = 3;
                    else if (availRatio < 0.18) computedPressure = 2;
                    else if (availRatio < 0.25) computedPressure = 1;
                }
            }
        }

        int finalPressure = Math.max(computedPressure, overridePressure);
        double totalGb = totalBytes > 0L ? Math.round((totalBytes / (1024.0 * 1024.0 * 1024.0)) * 10.0) / 10.0 : 0.0;
        double availGb = availBytes > 0L ? Math.round((availBytes / (1024.0 * 1024.0 * 1024.0)) * 10.0) / 10.0 : 0.0;

        payload.put("level", trimLevel);
        payload.put("pressureLevel", finalPressure);
        payload.put("lowMemory", lowMemory);
        payload.put("totalMemBytes", totalBytes);
        payload.put("availMemBytes", availBytes);
        payload.put("totalRamGb", totalGb);
        payload.put("availRamGb", availGb);
        if (reason != null) {
            payload.put("reason", reason);
        }
        return payload;
    }

    @Override
    public void load() {
        super.load();
        Context ctx = getContext();
        if (ctx != null) {
            try {
                SharedPreferences prefs = ctx.getSharedPreferences(PREFS_BROWSER_DNS, Context.MODE_PRIVATE);
                privateDnsProvider = prefs.getString("provider", "off");
                privateDnsDohUrl = prefs.getString("dohUrl", "");
                privateDnsHostname = prefs.getString("hostname", "");
            } catch (Exception ignored) {
                // ignore
            }
        }
        Activity activity = getActivity();
        if (activity != null && activity.getApplication() != null && memoryCallbacks == null) {
            memoryCallbacks = new ComponentCallbacks2() {
                @Override
                public void onTrimMemory(int level) {
                    // TRIM_MEMORY_UI_HIDDEN (20) happens on every brief app switch — NEVER kill sessions immediately!
                    if (level == ComponentCallbacks2.TRIM_MEMORY_UI_HIDDEN) {
                        notifyListeners("memoryPressure", buildMemoryInfoPayload(level, 0, "ui_hidden"));
                        return;
                    }

                    int mappedPressure = 0;
                    String reason = "normal";
                    boolean trimUnlockedHidden = false;
                    boolean clearCaches = false;
                    boolean emergencyEvictLocked = false;

                    if (level == ComponentCallbacks2.TRIM_MEMORY_RUNNING_MODERATE) {
                        mappedPressure = 1;
                        reason = "running_moderate";
                        clearCaches = true;
                    } else if (level == ComponentCallbacks2.TRIM_MEMORY_RUNNING_LOW
                            || level == ComponentCallbacks2.TRIM_MEMORY_BACKGROUND) {
                        mappedPressure = 2;
                        reason = "running_low";
                        trimUnlockedHidden = true;
                        clearCaches = true;
                    } else if (level == ComponentCallbacks2.TRIM_MEMORY_RUNNING_CRITICAL
                            || level == ComponentCallbacks2.TRIM_MEMORY_MODERATE) {
                        mappedPressure = 3;
                        reason = "critical";
                        trimUnlockedHidden = true;
                        clearCaches = true;
                    } else if (level >= ComponentCallbacks2.TRIM_MEMORY_COMPLETE) {
                        mappedPressure = 3;
                        reason = "complete_low_mem";
                        trimUnlockedHidden = true;
                        clearCaches = true;
                        emergencyEvictLocked = true;
                    }

                    notifyListeners("memoryPressure", buildMemoryInfoPayload(level, mappedPressure, reason));

                    if (trimUnlockedHidden || clearCaches) {
                        final boolean doEvict = trimUnlockedHidden;
                        final boolean doCache = clearCaches;
                        final boolean doEmergency = emergencyEvictLocked;
                        Activity act = getActivity();
                        if (act != null) {
                            act.runOnUiThread(() -> {
                                if (doEvict) {
                                    evictHiddenSessionsGracefully(doCache, doEmergency);
                                } else if (doCache) {
                                    clearHiddenRamCaches();
                                }
                            });
                        }
                    }
                }

                @Override
                public void onConfigurationChanged(Configuration newConfig) {
                    // No-op
                }

                @Override
                public void onLowMemory() {
                    notifyListeners("memoryPressure", buildMemoryInfoPayload(ComponentCallbacks2.TRIM_MEMORY_COMPLETE, 3, "low_memory"));
                    Activity act = getActivity();
                    if (act != null) {
                        act.runOnUiThread(() -> {
                            dismissPopupWebView();
                            evictHiddenSessionsGracefully(true, true);
                        });
                    }
                }
            };
            activity.getApplication().registerComponentCallbacks(memoryCallbacks);
        }
    }

    private static boolean isSafeHttpUrl(String rawUrl) {
        if (rawUrl == null) return false;
        String trimmed = rawUrl.trim();
        if (trimmed.isEmpty()) return false;
        Uri uri = Uri.parse(trimmed);
        String scheme = uri.getScheme();
        return "http".equalsIgnoreCase(scheme) || "https".equalsIgnoreCase(scheme);
    }

    private static boolean isGoogleAuthUrl(String rawUrl) {
        if (!isSafeHttpUrl(rawUrl)) return false;
        try {
            Uri uri = Uri.parse(rawUrl.trim());
            String host = uri.getHost();
            if (host == null) return false;
            String lower = host.toLowerCase(Locale.US);
            String path = uri.getPath() != null ? uri.getPath().toLowerCase(Locale.US) : "";
            return lower.equals("accounts.google.com")
                    || lower.startsWith("accounts.google.")
                    || lower.equals("accounts.youtube.com")
                    || lower.endsWith(".accounts.google.com")
                    || ((lower.equals("www.youtube.com") || lower.equals("m.youtube.com") || lower.equals("youtube.com"))
                        && path.startsWith("/signin"));
        } catch (Exception ignored) {
            return false;
        }
    }

    private static String extractChromeVersion(String rawUa) {
        if (rawUa != null) {
            Matcher matcher = CHROME_VERSION_PATTERN.matcher(rawUa);
            if (matcher.find()) {
                String found = matcher.group(1);
                if (found != null && !found.trim().isEmpty()) {
                    return found.trim();
                }
            }
        }
        return FALLBACK_CHROME_FULL_VERSION;
    }

    private static String extractChromeMajor(String fullVersion) {
        if (fullVersion == null || fullVersion.trim().isEmpty()) return "135";
        int dot = fullVersion.indexOf('.');
        return dot > 0 ? fullVersion.substring(0, dot) : fullVersion;
    }

    private static String buildMatchedDesktopChromeUa(String fullChromeVersion) {
        String major = extractChromeMajor(fullChromeVersion);
        return "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/"
                + major + ".0.0.0 Safari/537.36";
    }

    private static String buildMatchedMobileChromeUa(String fullChromeVersion) {
        String major = extractChromeMajor(fullChromeVersion);
        return "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/"
                + major + ".0.0.0 Mobile Safari/537.36";
    }

    private static void stripRequestedWithHeader(WebSettings settings) {
        if (settings == null) return;
        try {
            if (WebViewFeature.isFeatureSupported(WebViewFeature.REQUESTED_WITH_HEADER_ALLOW_LIST)) {
                WebSettingsCompat.setRequestedWithHeaderOriginAllowList(settings, Collections.emptySet());
            }
        } catch (Throwable ignored) {
            // Gracefully ignore on older WebView builds
        }
    }

    /**
     * Scrubs "Android WebView" from Sec-CH-UA Client Hints so Google and modern OAuth providers
     * receive coherent Chrome Client Hints matching the real Chromium engine version instead of
     * an Android WebView brand or mismatched UA/Client-Hint fingerprint.
     */
    private static void applyScrubbedUserAgentMetadata(
            WebSettings settings,
            boolean desktopMode,
            String fullChromeVersion,
            boolean suppressBrands
    ) {
        if (settings == null) return;
        try {
            if (!WebViewFeature.isFeatureSupported(WebViewFeature.USER_AGENT_METADATA)) {
                return;
            }
            String fullVer = (fullChromeVersion != null && !fullChromeVersion.trim().isEmpty())
                    ? fullChromeVersion.trim()
                    : FALLBACK_CHROME_FULL_VERSION;
            String major = extractChromeMajor(fullVer);
            List<UserAgentMetadata.BrandVersion> brands = new ArrayList<>();
            if (!suppressBrands) {
                brands.add(new UserAgentMetadata.BrandVersion.Builder()
                        .setBrand("Not)A;Brand")
                        .setMajorVersion("99")
                        .setFullVersion("99.0.0.0")
                        .build());
                brands.add(new UserAgentMetadata.BrandVersion.Builder()
                        .setBrand("Google Chrome")
                        .setMajorVersion(major)
                        .setFullVersion(fullVer)
                        .build());
                brands.add(new UserAgentMetadata.BrandVersion.Builder()
                        .setBrand("Chromium")
                        .setMajorVersion(major)
                        .setFullVersion(fullVer)
                        .build());
            }
            UserAgentMetadata metadata = new UserAgentMetadata.Builder()
                    .setBrandVersionList(brands)
                    .setFullVersion(suppressBrands ? "" : fullVer)
                    .setPlatform(desktopMode ? "Windows" : "Android")
                    .setPlatformVersion(desktopMode ? "15.0.0" : (Build.VERSION.RELEASE != null ? Build.VERSION.RELEASE : "14.0.0"))
                    .setArchitecture(desktopMode ? "x86" : "arm")
                    .setModel(desktopMode ? "" : "K")
                    .setMobile(!desktopMode)
                    .setBitness(64)
                    .setWow64(false)
                    .build();
            WebSettingsCompat.setUserAgentMetadata(settings, metadata);
        } catch (Throwable ignored) {
            // Gracefully ignore on older WebView builds
        }
    }

    private static String resolveOptimalUserAgent(
            String url,
            boolean desktopMode,
            String cleanMobileUa,
            String fullChromeVersion,
            int authCompatProfile
    ) {
        if (isGoogleAuthUrl(url)) {
            if (authCompatProfile == AUTH_PROFILE_MOBILE_CHROME) {
                return buildMatchedMobileChromeUa(fullChromeVersion);
            }
            if (authCompatProfile == AUTH_PROFILE_FIREFOX_CLEAN_CH) {
                return desktopMode ? GOOGLE_OAUTH_FIREFOX_DESKTOP_UA : GOOGLE_OAUTH_FIREFOX_MOBILE_UA;
            }
            return desktopMode
                    ? buildMatchedDesktopChromeUa(fullChromeVersion)
                    : buildMatchedMobileChromeUa(fullChromeVersion);
        }
        if (desktopMode) {
            return buildMatchedDesktopChromeUa(fullChromeVersion);
        }
        return cleanMobileUa != null && !cleanMobileUa.isEmpty()
                ? cleanMobileUa
                : buildMatchedMobileChromeUa(fullChromeVersion);
    }

    private static boolean applyOptimalUserAgentForUrl(
            WebView view,
            String url,
            boolean desktopMode,
            String cleanMobileUa,
            String fullChromeVersion,
            int authCompatProfile
    ) {
        if (view == null) return false;
        WebSettings settings = view.getSettings();
        stripRequestedWithHeader(settings);
        boolean isAuth = isGoogleAuthUrl(url);
        boolean effectiveDesktop = (isAuth && authCompatProfile == AUTH_PROFILE_MOBILE_CHROME) ? false : desktopMode;
        boolean suppressBrands = isAuth && authCompatProfile == AUTH_PROFILE_FIREFOX_CLEAN_CH;
        applyScrubbedUserAgentMetadata(settings, effectiveDesktop, fullChromeVersion, suppressBrands);

        String desired = resolveOptimalUserAgent(url, desktopMode, cleanMobileUa, fullChromeVersion, authCompatProfile);
        String current = settings.getUserAgentString();
        if (!desired.equals(current)) {
            settings.setUserAgentString(desired);
            return true;
        }
        return false;
    }

    private static void loadUrlWithOAuthHeaders(
            WebView view,
            String url,
            boolean desktopMode,
            String cleanMobileUa,
            String fullChromeVersion,
            int authCompatProfile
    ) {
        if (view == null || !isSafeHttpUrl(url)) return;
        applyOptimalUserAgentForUrl(view, url, desktopMode, cleanMobileUa, fullChromeVersion, authCompatProfile);
        // Never pass an empty X-Requested-With header; WebSettingsCompat.setRequestedWithHeaderOriginAllowList(emptySet)
        // completely omits the header so Google OAuth never detects an injected X-Requested-With header.
        view.loadUrl(url);
    }

    private static boolean hostMatchesSet(String host, Set<String> domainSet) {
        if (host == null || host.isEmpty() || domainSet == null || domainSet.isEmpty()) return false;
        String lower = host.toLowerCase(Locale.US);
        if (domainSet.contains(lower)) return true;
        int dot = lower.indexOf('.');
        while (dot > 0 && dot < lower.length() - 1) {
            String suffix = lower.substring(dot + 1);
            if (domainSet.contains(suffix)) {
                return true;
            }
            dot = lower.indexOf('.', dot + 1);
        }
        return false;
    }

    private static boolean isYoutubeWebsiteUrl(String rawUrl) {
        if (!isSafeHttpUrl(rawUrl)) return false;
        try {
            Uri uri = Uri.parse(rawUrl.trim());
            String host = uri.getHost();
            if (host == null) return false;
            String lower = host.toLowerCase(Locale.US);
            return lower.equals("youtube.com")
                    || lower.equals("www.youtube.com")
                    || lower.equals("m.youtube.com")
                    || lower.equals("music.youtube.com")
                    || lower.equals("youtu.be")
                    || lower.endsWith(".youtube.com");
        } catch (Exception ignored) {
            return false;
        }
    }

    private static String extractCleanHost(String rawUrl) {
        if (rawUrl == null || rawUrl.trim().isEmpty()) return "";
        try {
            Uri uri = Uri.parse(rawUrl.trim());
            String host = uri.getHost();
            return host != null ? host.toLowerCase(Locale.US) : "";
        } catch (Exception ignored) {
            return "";
        }
    }

    /**
     * Protects YouTube Website playback, integrity/BotGuard handshakes, mid-roll checks,
     * media streams, and watchtime/stats endpoints from synthetic HTTP 204 interception
     * that triggers "Something went wrong, refresh the page or try again later" mid-video (#20).
     * Non-YouTube websites remain 100% protected by Ad & Tracker Shield and Private DNS.
     */
    private static boolean isProtectedYoutubePlaybackRequest(String requestUrl, String requestHost, String pageUrl) {
        if (requestHost == null || requestHost.isEmpty()) return false;
        if (hostMatchesSet(requestHost, YOUTUBE_ESSENTIAL_HOSTS)) return true;
        // Exempt ALL subrequests while browsing YouTube so mid-roll / BotGuard / integrity
        // requests never receive synthetic HTTP 204 responses that trip YouTube's error screen.
        if (isYoutubeWebsiteUrl(pageUrl)) {
            return true;
        }
        return false;
    }

    private static boolean isAdOrTrackerHost(String host) {
        return hostMatchesSet(host, AD_TRACKER_DOMAINS);
    }

    private boolean isBlockedByShieldRules(String targetHost, String pageUrl) {
        if (!adBlockEnabled || "off".equals(shieldMode) || targetHost == null || targetHost.isEmpty()) {
            return false;
        }
        String pageHost = extractCleanHost(pageUrl);
        if (!pageHost.isEmpty() && hostMatchesSet(pageHost, shieldAllowlistedHosts)) {
            return false;
        }
        if (hostMatchesSet(targetHost, shieldAllowlistedHosts)) {
            return false;
        }
        if (hostMatchesSet(targetHost, shieldCustomBlockedHosts)) {
            return true;
        }
        if (shieldTrackersEnabled && hostMatchesSet(targetHost, SHIELD_TRACKER_DOMAINS)) {
            return true;
        }
        if (shieldAdsEnabled
                && hostMatchesSet(targetHost, AD_TRACKER_DOMAINS)
                && !hostMatchesSet(targetHost, SHIELD_TRACKER_DOMAINS)) {
            return true;
        }
        if (shieldDistractionsEnabled && hostMatchesSet(targetHost, SHIELD_DISTRACTION_DOMAINS)) {
            return true;
        }
        return false;
    }

    private static boolean isPublicHttpsDohUrl(String rawUrl) {
        if (rawUrl == null || rawUrl.trim().isEmpty()) return false;
        try {
            URL parsed = new URL(rawUrl.trim());
            if (!"https".equalsIgnoreCase(parsed.getProtocol())) return false;
            String host = parsed.getHost();
            if (host == null || !host.contains(".")) return false;
            String clean = host.toLowerCase(Locale.US).replaceAll("^\\[|\\]$", "");
            if (clean.equals("localhost")
                    || clean.equals("0.0.0.0")
                    || clean.equals("::1")
                    || clean.equals("::")
                    || clean.endsWith(".local")
                    || clean.endsWith(".internal")) {
                return false;
            }
            if (clean.startsWith("127.") || clean.startsWith("10.") || clean.startsWith("192.168.") || clean.startsWith("169.254.")) {
                return false;
            }
            if (clean.matches("^172\\.(1[6-9]|2\\d|3[0-1])\\..*")) {
                return false;
            }
            if (clean.startsWith("fe80:")
                    || clean.startsWith("::ffff:")
                    || clean.matches("^(fc|fd)[0-9a-f]{2}:.*")) {
                return false;
            }
            return true;
        } catch (Exception ignored) {
            return false;
        }
    }

    private String resolveActiveDohUrl() {
        String provider = privateDnsProvider;
        if ("adguard".equals(provider)) return DOH_URL_ADGUARD;
        if ("cloudflare".equals(provider)) return DOH_URL_CLOUDFLARE;
        if ("quad9".equals(provider)) return DOH_URL_QUAD9;
        if ("custom".equals(provider) && isPublicHttpsDohUrl(privateDnsDohUrl)) {
            return privateDnsDohUrl.trim();
        }
        return "";
    }

    private static byte[] encodeDnsWireQuery(String domain) {
        String clean = domain == null ? "" : domain.trim().toLowerCase(Locale.US).replaceAll("\\.+$", "");
        String[] labels = clean.split("\\.");
        List<byte[]> labelBytes = new ArrayList<>();
        int qnameLen = 1;
        for (String label : labels) {
            if (label.isEmpty() || label.length() > 63) continue;
            byte[] b = label.getBytes(StandardCharsets.US_ASCII);
            if (b.length == 0 || b.length > 63) continue;
            labelBytes.add(b);
            qnameLen += 1 + b.length;
        }
        if (labelBytes.isEmpty()) return null;
        byte[] out = new byte[12 + qnameLen + 4];
        out[2] = 0x01; // RD=1
        out[5] = 0x01; // QDCOUNT=1
        int offset = 12;
        for (byte[] b : labelBytes) {
            out[offset++] = (byte) b.length;
            System.arraycopy(b, 0, out, offset, b.length);
            offset += b.length;
        }
        out[offset++] = 0x00;
        out[offset++] = 0x00;
        out[offset++] = 0x01; // QTYPE = A
        out[offset++] = 0x00;
        out[offset] = 0x01;   // QCLASS = IN
        return out;
    }

    private static int skipDnsName(byte[] packet, int startOffset) {
        int idx = startOffset;
        int jumps = 0;
        while (idx < packet.length && jumps < 64) {
            int len = packet[idx] & 0xFF;
            if (len == 0) return idx + 1;
            if ((len & 0xC0) == 0xC0) {
                return Math.min(packet.length, idx + 2);
            }
            idx += 1 + len;
            jumps += 1;
        }
        return packet.length;
    }

    private static DohWireResult parseDnsWireResponse(byte[] packet) {
        if (packet == null || packet.length < 12) {
            return new DohWireResult(-1, "", false);
        }
        int rcode = packet[3] & 0x0F;
        int qdCount = ((packet[4] & 0xFF) << 8) | (packet[5] & 0xFF);
        int anCount = ((packet[6] & 0xFF) << 8) | (packet[7] & 0xFF);

        int cursor = 12;
        for (int i = 0; i < qdCount && cursor < packet.length; i++) {
            cursor = skipDnsName(packet, cursor);
            cursor += 4;
        }

        String firstIp = "";
        boolean sinkholed = false;
        for (int i = 0; i < anCount && cursor + 10 <= packet.length; i++) {
            cursor = skipDnsName(packet, cursor);
            if (cursor + 10 > packet.length) break;
            int type = ((packet[cursor] & 0xFF) << 8) | (packet[cursor + 1] & 0xFF);
            int rdLength = ((packet[cursor + 8] & 0xFF) << 8) | (packet[cursor + 9] & 0xFF);
            cursor += 10;
            if (cursor + rdLength > packet.length) break;

            if (type == 1 && rdLength == 4) {
                String ip = (packet[cursor] & 0xFF) + "."
                        + (packet[cursor + 1] & 0xFF) + "."
                        + (packet[cursor + 2] & 0xFF) + "."
                        + (packet[cursor + 3] & 0xFF);
                if (firstIp.isEmpty()) firstIp = ip;
                if ("0.0.0.0".equals(ip) || "127.0.0.1".equals(ip)) {
                    sinkholed = true;
                }
            } else if (type == 28 && rdLength == 16) {
                boolean allZero = true;
                boolean loopback = true;
                for (int b = 0; b < 16; b++) {
                    int val = packet[cursor + b] & 0xFF;
                    if (val != 0) allZero = false;
                    if (b < 15 && val != 0) loopback = false;
                    if (b == 15 && val != 1) loopback = false;
                }
                if (allZero || loopback) {
                    if (firstIp.isEmpty()) firstIp = allZero ? "::" : "::1";
                    sinkholed = true;
                }
            }
            cursor += rdLength;
        }

        boolean blocked = (rcode == 3) || sinkholed;
        return new DohWireResult(rcode, firstIp, blocked);
    }

    private static DohProbeOutcome queryDohEndpoint(String dohUrl, String domain, int timeoutMs) {
        if (!isPublicHttpsDohUrl(dohUrl)) {
            return new DohProbeOutcome(false, -1, false, "", 0L, "Valid HTTPS DoH endpoint required.");
        }
        byte[] query = encodeDnsWireQuery(domain);
        if (query == null) {
            return new DohProbeOutcome(false, -1, false, "", 0L, "Invalid domain name.");
        }
        HttpsURLConnection conn = null;
        long start = System.currentTimeMillis();
        try {
            URL url = new URL(dohUrl);
            conn = (HttpsURLConnection) url.openConnection();
            conn.setRequestMethod("POST");
            conn.setConnectTimeout(timeoutMs);
            conn.setReadTimeout(timeoutMs);
            conn.setDoOutput(true);
            conn.setRequestProperty("Content-Type", "application/dns-message");
            conn.setRequestProperty("Accept", "application/dns-message");
            try (OutputStream os = conn.getOutputStream()) {
                os.write(query);
                os.flush();
            }
            int status = conn.getResponseCode();
            long elapsed = Math.max(1L, System.currentTimeMillis() - start);
            if (status < 200 || status >= 300) {
                return new DohProbeOutcome(false, -1, false, "", elapsed, "DoH server returned HTTP " + status);
            }
            try (InputStream is = conn.getInputStream();
                 ByteArrayOutputStream bos = new ByteArrayOutputStream()) {
                byte[] buf = new byte[1024];
                int n;
                int total = 0;
                while ((n = is.read(buf)) != -1 && total < 4096) {
                    bos.write(buf, 0, n);
                    total += n;
                }
                DohWireResult parsed = parseDnsWireResponse(bos.toByteArray());
                return new DohProbeOutcome(parsed.rcode >= 0, parsed.rcode, parsed.blocked, parsed.firstIp, elapsed, null);
            }
        } catch (Exception ex) {
            long elapsed = Math.max(0L, System.currentTimeMillis() - start);
            return new DohProbeOutcome(false, -1, false, "", elapsed, "DoH query timed out or failed");
        } finally {
            if (conn != null) {
                conn.disconnect();
            }
        }
    }

    private boolean isBlockedByPrivateDns(String host) {
        if (host == null || host.isEmpty()) return false;
        String provider = privateDnsProvider;
        if ("off".equals(provider)) return false;

        String lower = host.toLowerCase(Locale.US);
        // Fast-path known resolver-level lists immediately without extra latency
        if ("adguard".equals(provider)
                && (hostMatchesSet(lower, AD_TRACKER_DOMAINS) || hostMatchesSet(lower, PRIVATE_DNS_ADGUARD_DOMAINS))) {
            return true;
        }
        if ("quad9".equals(provider) && hostMatchesSet(lower, PRIVATE_DNS_QUAD9_MALWARE_DOMAINS)) {
            return true;
        }

        String dohUrl = resolveActiveDohUrl();
        if (dohUrl.isEmpty()) return false;
        String dohHost = extractCleanHost(dohUrl);
        if (!dohHost.isEmpty() && lower.equals(dohHost)) {
            return false;
        }

        String cacheKey = provider + "|" + dohUrl + "|" + lower;
        long now = System.currentTimeMillis();
        DnsCacheEntry cached = dnsBlockCache.get(cacheKey);
        if (cached != null && cached.expiresAtMs > now) {
            return cached.blocked;
        }

        DohProbeOutcome probe = queryDohEndpoint(dohUrl, lower, 1100);
        if (!probe.ok) {
            return false; // Fail-open on transient DNS probe timeouts
        }
        if (dnsBlockCache.size() >= DNS_CACHE_MAX_ENTRIES) {
            dnsBlockCache.clear();
        }
        dnsBlockCache.put(cacheKey, new DnsCacheEntry(probe.blocked, now + DNS_CACHE_TTL_MS));
        return probe.blocked;
    }

    private void injectShieldCosmeticHiding(WebView view, String url) {
        if (view == null || !adBlockEnabled || "off".equals(shieldMode) || !isSafeHttpUrl(url)) return;
        // Never inject cosmetic hiding stylesheets into YouTube Website pages (#20)
        if (isYoutubeWebsiteUrl(url)) return;
        String pageHost = extractCleanHost(url);
        if (!pageHost.isEmpty() && hostMatchesSet(pageHost, shieldAllowlistedHosts)) return;
        if (!shieldCookieBannersEnabled && !shieldAdsEnabled) return;

        boolean hideCookies = shieldCookieBannersEnabled;
        boolean hideAdSlots = shieldAdsEnabled;
        if (!hideCookies && !hideAdSlots) return;

        StringBuilder css = new StringBuilder();
        if (hideCookies) {
            css.append("#onetrust-banner-sdk,#onetrust-consent-sdk,.onetrust-pc-dark-filter,")
                    .append("#CybotCookiebotDialog,.fc-consent-root,.qc-cmp2-container,")
                    .append("[id*=\"cookie-banner\"],[class*=\"cookie-banner\"],[aria-label*=\"cookie consent\" i]")
                    .append("{display:none!important;visibility:hidden!important;}");
        }
        if (hideAdSlots) {
            css.append("ins.adsbygoogle,.adsbygoogle,[id^=\"google_ads_iframe\"]")
                    .append("{display:none!important;height:0!important;visibility:hidden!important;}");
        }
        final String escapedCss = css.toString().replace("\\", "\\\\").replace("'", "\\'");
        final String js = "(function(){try{"
                + "var id='beliver-shield-cosmetic-style';"
                + "var el=document.getElementById(id);"
                + "if(!el){el=document.createElement('style');el.id=id;(document.head||document.documentElement).appendChild(el);}"
                + "el.textContent='" + escapedCss + "';"
                + "}catch(e){}})();";
        try {
            view.evaluateJavascript(js, null);
        } catch (Exception ignored) {
            // ignore cosmetic script evaluation errors
        }
    }

    /**
     * Restores YouTube Website's built-in Minimize / Miniplayer button on watch pages
     * inside BELIVER Browser so users can minimize a running video in one tap and browse
     * YouTube freely without having to open Home from the sidebar (#21).
     */
    private static void injectYoutubeWebsiteEnhancements(WebView view, String url) {
        if (view == null || !isYoutubeWebsiteUrl(url)) return;
        final String js = "(function(){"
                + "try{"
                + "var host=(location.hostname||'').toLowerCase();"
                + "if(host!=='www.youtube.com'&&host!=='m.youtube.com'&&host!=='youtube.com')return;"
                + "var STYLE_ID='beliver-yt-miniplayer-style';"
                + "if(!document.getElementById(STYLE_ID)){"
                + "var style=document.createElement('style');"
                + "style.id=STYLE_ID;"
                + "style.textContent='ytd-watch-flexy:not([fullscreen]) .ytp-miniplayer-button,ytd-watch-grid:not([fullscreen]) .ytp-miniplayer-button,#movie_player:not(.ytp-fullscreen):not(.ytp-miniplayer) .ytp-miniplayer-button{display:inline-flex!important;align-items:center!important;justify-content:center!important;visibility:visible!important;opacity:1!important;width:40px!important;min-width:36px!important;}'"
                + "+'.beliver-yt-miniplayer-btn{display:inline-flex!important;align-items:center!important;justify-content:center!important;width:40px!important;height:100%!important;padding:0!important;border:0!important;background:transparent!important;color:#fff!important;cursor:pointer!important;opacity:0.92!important;}'"
                + "+'.beliver-yt-miniplayer-mobile-btn{position:absolute!important;top:10px!important;left:10px!important;z-index:60!important;display:inline-flex!important;align-items:center!important;gap:5px!important;padding:6px 10px!important;border-radius:999px!important;border:1px solid rgba(255,255,255,0.28)!important;background:rgba(15,23,42,0.72)!important;color:#fff!important;font:600 11px/1 system-ui,sans-serif!important;cursor:pointer!important;}';"
                + "(document.head||document.documentElement).appendChild(style);"
                + "}"
                + "var SVG='<svg height=\"24\" width=\"24\" viewBox=\"0 0 24 24\" fill=\"currentColor\"><path d=\"M21 3H3c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h18c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 16H3V5h18v14zm-10-7h9v6h-9z\"/></svg>';"
                + "function triggerMini(){"
                + "var n=document.querySelector('#movie_player .ytp-miniplayer-button');"
                + "if(n&&!n.classList.contains('beliver-yt-miniplayer-btn')&&typeof n.click==='function'){n.click();return;}"
                + "var app=document.querySelector('ytd-app');"
                + "if(app&&typeof app.fire==='function'){try{app.fire('yt-activate-miniplayer');}catch(e){}}"
                + "try{var t=document.getElementById('movie_player')||document.body||document;t.dispatchEvent(new KeyboardEvent('keydown',{key:'i',code:'KeyI',keyCode:73,which:73,bubbles:true,cancelable:true}));}catch(e){}"
                + "setTimeout(function(){try{if((location.pathname||'').indexOf('/watch')===0&&!document.querySelector('ytd-miniplayer[active]')){var h=document.querySelector('ytd-mini-guide-entry-renderer a[href=\"/\"],ytd-guide-entry-renderer a[href=\"/\"],a#logo,a[aria-label=\"YouTube Home\"]');if(h&&typeof h.click==='function')h.click();}}catch(e){}},180);"
                + "}"
                + "function ensureBtn(){"
                + "var isWatch=(location.pathname||'').indexOf('/watch')===0;"
                + "var fb=document.querySelector('.beliver-yt-miniplayer-btn');"
                + "var mb=document.querySelector('.beliver-yt-miniplayer-mobile-btn');"
                + "if(!isWatch){if(fb)fb.remove();if(mb)mb.remove();return;}"
                + "var p=document.getElementById('movie_player');"
                + "if(p){"
                + "var fs=p.classList.contains('ytp-fullscreen'),mi=p.classList.contains('ytp-miniplayer');"
                + "var nb=p.querySelector('.ytp-miniplayer-button');"
                + "var nv=nb&&nb.offsetWidth>8&&nb.offsetHeight>8;"
                + "if(fs||mi||nv){if(fb)fb.remove();return;}"
                + "var rc=p.querySelector('.ytp-right-controls');"
                + "if(rc&&!fb){var b=document.createElement('button');b.type='button';b.className='ytp-button beliver-yt-miniplayer-btn';b.title='Miniplayer (i)';b.setAttribute('aria-label','Miniplayer');b.innerHTML=SVG;b.addEventListener('click',function(ev){ev.preventDefault();ev.stopPropagation();triggerMini();});var sb=rc.querySelector('.ytp-size-button,.ytp-fullscreen-button');if(sb&&sb.parentNode===rc)rc.insertBefore(b,sb);else rc.appendChild(b);}"
                + "return;}"
                + "var mc=document.querySelector('.player-container,#player-container-id');"
                + "if(mc&&!mb){var m=document.createElement('button');m.type='button';m.className='beliver-yt-miniplayer-mobile-btn';m.setAttribute('aria-label','Minimize player');m.innerHTML=SVG+'<span>Miniplayer</span>';m.addEventListener('click',function(ev){ev.preventDefault();ev.stopPropagation();triggerMini();});mc.appendChild(m);}"
                + "}"
                + "var tmr=null;function sched(){if(tmr)return;tmr=setTimeout(function(){tmr=null;if(typeof requestAnimationFrame==='function'){requestAnimationFrame(ensureBtn);}else{ensureBtn();}},180);}"
                + "ensureBtn();"
                + "function checkPlaybackError(){"
                + "try{"
                + "if((location.pathname||'').indexOf('/watch')!==0)return;"
                + "var v=document.querySelector('video.html5-main-video');"
                + "var vid=(new URLSearchParams(location.search)).get('v')||'';"
                + "if(!vid)return;"
                + "if(v&&v.currentTime>3&&!v.error){try{sessionStorage.setItem('beliver_yt_t_'+vid,String(Math.floor(v.currentTime)));}catch(e){}}"
                + "var errEl=document.querySelector('yt-playability-error-supported-renderers, .ytp-error-content-wrap-reason, .ytp-error');"
                + "if(!errEl||errEl.offsetHeight<8)return;"
                + "var txt=(errEl.textContent||'').toLowerCase();"
                + "if(txt.indexOf('something went wrong')===-1&&txt.indexOf('refresh')===-1)return;"
                + "var retryKey='beliver_yt_retry_'+vid;"
                + "var retries=0;try{retries=parseInt(sessionStorage.getItem(retryKey)||'0',10)||0;}catch(e){}"
                + "if(retries>=1)return;"
                + "try{sessionStorage.setItem(retryKey,String(retries+1));}catch(e){}"
                + "var savedSec=0;try{savedSec=parseInt(sessionStorage.getItem('beliver_yt_t_'+vid)||'0',10)||0;}catch(e){}"
                + "var nextUrl=new URL(location.href);"
                + "if(savedSec>2){nextUrl.searchParams.set('t',savedSec+'s');}"
                + "location.replace(nextUrl.toString());"
                + "}catch(e){}"
                + "}"
                + "if(!window.__beliverYtMiniplayerHooked){"
                + "window.__beliverYtMiniplayerHooked=true;"
                + "window.addEventListener('yt-navigate-finish',function(){setTimeout(ensureBtn,250);});"
                + "window.addEventListener('popstate',function(){setTimeout(ensureBtn,250);});"
                + "var root=document.querySelector('ytd-app')||document.body||document.documentElement;"
                + "if(root){new MutationObserver(function(){sched();}).observe(root,{childList:true,subtree:true});}"
                + "setInterval(checkPlaybackError,2500);"
                + "}"
                + "}catch(e){}"
                + "})();";
        try {
            view.evaluateJavascript(js, null);
        } catch (Exception ignored) {
            // ignore evaluation errors
        }
    }

    private FrameLayout ensureOverlayContainer() {
        Activity activity = getActivity();
        if (activity == null) return null;
        if (overlayContainer != null && overlayContainer.getParent() != null) {
            return overlayContainer;
        }
        ViewGroup contentRoot = activity.findViewById(android.R.id.content);
        if (contentRoot == null) return null;

        FrameLayout container = new FrameLayout(activity);
        container.setBackgroundColor(Color.TRANSPARENT);
        container.setClickable(false);
        container.setFocusable(false);
        container.setClipChildren(true);
        container.setClipToPadding(true);
        FrameLayout.LayoutParams params = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        );
        contentRoot.addView(container, params);
        overlayContainer = container;
        return overlayContainer;
    }

    private BrowserSession getOrCreateSession(String tabId) {
        BrowserSession existing = sessions.get(tabId);
        if (existing != null) {
            existing.lastTouchedAt = System.currentTimeMillis();
            return existing;
        }

        evictOldestHiddenIfNeeded();

        Activity activity = getActivity();
        FrameLayout container = ensureOverlayContainer();
        if (activity == null || container == null) return null;

        OccludedWebViewContainer slotContainer = new OccludedWebViewContainer(activity);
        slotContainer.setVisibility(View.GONE);
        WebView webView = new WebView(activity);
        webView.setBackgroundColor(Color.WHITE);
        webView.setOverScrollMode(View.OVER_SCROLL_IF_CONTENT_SCROLLS);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);
        settings.setSupportZoom(true);
        settings.setBuiltInZoomControls(true);
        settings.setDisplayZoomControls(false);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(true);
        settings.setSupportMultipleWindows(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.JELLY_BEAN) {
            settings.setAllowFileAccessFromFileURLs(false);
            settings.setAllowUniversalAccessFromFileURLs(false);
        }
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            settings.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            settings.setOffscreenPreRaster(false);
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            settings.setSafeBrowsingEnabled(true);
        }

        CookieManager cookieManager = CookieManager.getInstance();
        cookieManager.setAcceptCookie(true);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            cookieManager.setAcceptThirdPartyCookies(webView, true);
        }

        stripRequestedWithHeader(settings);

        String rawDefaultUa = settings.getUserAgentString();
        String engineChromeVersion = extractChromeVersion(rawDefaultUa);
        // Strip "; wv" and "Version/4.0 " WebView markers so modern sites & OAuth flows work cleanly
        String cleanMobileUa = rawDefaultUa != null
                ? rawDefaultUa
                        .replace("; wv)", ")")
                        .replace("; wv", "")
                        .replace("Version/4.0 ", "")
                : buildMatchedMobileChromeUa(engineChromeVersion);
        BrowserSession session = new BrowserSession(tabId, slotContainer, webView, cleanMobileUa, engineChromeVersion);
        // Desktop site mode is enabled by default for optimal study layout
        session.desktopMode = true;
        settings.setUserAgentString(buildMatchedDesktopChromeUa(engineChromeVersion));
        applyScrubbedUserAgentMetadata(settings, true, engineChromeVersion, false);

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                if (request != null && !request.isForMainFrame()) {
                    Uri uri = request.getUrl();
                    String reqUrlStr = uri != null ? uri.toString() : "";
                    String host = uri != null ? uri.getHost() : null;
                    String pageUrl = session.currentUrl;
                    // Never break YouTube Website playback, BotGuard, stats, or stream handshakes (#20)
                    if (!isProtectedYoutubePlaybackRequest(reqUrlStr, host, pageUrl)) {
                        boolean blockByShield = isBlockedByShieldRules(host, pageUrl);
                        boolean blockByDns = isBlockedByPrivateDns(host);
                        if (blockByShield || blockByDns) {
                            session.blockedCount.incrementAndGet();
                            Map<String, String> headers = Collections.singletonMap("Access-Control-Allow-Origin", "*");
                            return new WebResourceResponse(
                                    "text/plain",
                                    "utf-8",
                                    204,
                                    "Blocked",
                                    headers,
                                    new ByteArrayInputStream(new byte[0])
                            );
                        }
                    }
                }
                return super.shouldInterceptRequest(view, request);
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request != null ? request.getUrl() : null;
                if (uri == null) return true;
                String urlStr = uri.toString();
                if (isSafeHttpUrl(urlStr)) {
                    boolean uaSwitched = applyOptimalUserAgentForUrl(
                            view,
                            urlStr,
                            session.desktopMode,
                            session.defaultUserAgent,
                            session.engineChromeVersion,
                            session.authCompatProfile
                    );
                    if (isGoogleAuthUrl(urlStr) && uaSwitched) {
                        loadUrlWithOAuthHeaders(
                                view,
                                urlStr,
                                session.desktopMode,
                                session.defaultUserAgent,
                                session.engineChromeVersion,
                                session.authCompatProfile
                        );
                        return true;
                    }
                    return false;
                }
                String scheme = uri.getScheme();
                if ("mailto".equalsIgnoreCase(scheme) || "tel".equalsIgnoreCase(scheme)) {
                    try {
                        Intent intent = new Intent(Intent.ACTION_VIEW, uri);
                        activity.startActivity(intent);
                    } catch (Exception ignored) {
                        // Ignore missing handler
                    }
                }
                return true;
            }

            @Override
            public void onPageStarted(WebView view, String url, Bitmap favicon) {
                super.onPageStarted(view, url, favicon);
                session.blockedCount.set(0);
                if (isSafeHttpUrl(url)) {
                    session.currentUrl = url;
                    applyOptimalUserAgentForUrl(
                            view,
                            url,
                            session.desktopMode,
                            session.defaultUserAgent,
                            session.engineChromeVersion,
                            session.authCompatProfile
                    );
                }
                emitBrowserState(session, true, 15, null);
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                if (isSafeHttpUrl(url)) {
                    session.currentUrl = url;
                }
                String title = view.getTitle();
                if (title != null && !title.trim().isEmpty()) {
                    session.currentTitle = title.trim();
                }
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                    try {
                        CookieManager.getInstance().flush();
                    } catch (Exception ignored) {
                        // Ignore cookie flush errors
                    }
                }
                injectShieldCosmeticHiding(view, session.currentUrl);
                injectYoutubeWebsiteEnhancements(view, session.currentUrl);
                emitBrowserState(session, false, 100, null);
            }

            @Override
            public void doUpdateVisitedHistory(WebView view, String url, boolean isReload) {
                super.doUpdateVisitedHistory(view, url, isReload);
                if (isSafeHttpUrl(url)) {
                    session.currentUrl = url;
                    injectYoutubeWebsiteEnhancements(view, url);
                }
            }

            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                // Gracefully recover WebView renderer crash instead of terminating app or leaving broken video (#20)
                String recoverUrl = session.currentUrl;
                Activity act = getActivity();
                if (act != null) {
                    act.runOnUiThread(() -> {
                        destroySession(session.tabId);
                        if (isSafeHttpUrl(recoverUrl)) {
                            BrowserSession fresh = getOrCreateSession(session.tabId);
                            if (fresh != null) {
                                fresh.currentUrl = recoverUrl;
                                loadUrlWithOAuthHeaders(
                                        fresh.webView,
                                        recoverUrl,
                                        fresh.desktopMode,
                                        fresh.defaultUserAgent,
                                        fresh.engineChromeVersion,
                                        fresh.authCompatProfile
                                );
                            }
                        }
                    });
                }
                return true;
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                super.onReceivedError(view, request, error);
                if (request != null && request.isForMainFrame()) {
                    String desc = Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && error != null && error.getDescription() != null
                            ? error.getDescription().toString()
                            : "Unable to load webpage";
                    emitBrowserState(session, false, 100, desc);
                }
            }
        });

        webView.setFindListener((activeMatchOrdinal, numberOfMatches, isDoneCounting) -> {
            JSObject ev = new JSObject();
            ev.put("tabId", tabId);
            ev.put("activeMatchOrdinal", activeMatchOrdinal);
            ev.put("numberOfMatches", numberOfMatches);
            ev.put("isDoneCounting", isDoneCounting);
            notifyListeners("browserFindResult", ev);
        });

        webView.setOnLongClickListener(v -> {
            // Avoid interrupting YouTube watch/shorts touch interactions (e.g. 2x speed hold, scrubbing)
            // with unexpected link context menus
            String curUrl = session.currentUrl != null ? session.currentUrl.toLowerCase(Locale.US) : "";
            if (isYoutubeWebsiteUrl(curUrl) && (curUrl.contains("/watch") || curUrl.contains("/shorts"))) {
                return false;
            }
            WebView.HitTestResult hit = webView.getHitTestResult();
            if (hit == null) return false;
            int type = hit.getType();
            if (type == WebView.HitTestResult.SRC_ANCHOR_TYPE || type == WebView.HitTestResult.SRC_IMAGE_ANCHOR_TYPE) {
                String href = hit.getExtra();
                if (isSafeHttpUrl(href)) {
                    JSObject ev = new JSObject();
                    ev.put("tabId", tabId);
                    ev.put("url", href);
                    notifyListeners("browserContextLink", ev);
                    return true;
                }
            }
            return false;
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onProgressChanged(WebView view, int newProgress) {
                super.onProgressChanged(view, newProgress);
                emitBrowserState(session, newProgress < 100, newProgress, null);
            }

            @Override
            public void onPermissionRequest(PermissionRequest request) {
                if (request == null) return;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                    Uri origin = request.getOrigin();
                    boolean isHttps = origin != null && "https".equalsIgnoreCase(origin.getScheme());
                    String[] resources = request.getResources();
                    List<String> grantable = new ArrayList<>();
                    if (isHttps && resources != null) {
                        for (String res : resources) {
                            // Grant EME/Widevine Protected Media ID for HTTPS video sites like YouTube (#20)
                            if (PermissionRequest.RESOURCE_PROTECTED_MEDIA_ID.equals(res)) {
                                grantable.add(res);
                            }
                        }
                    }
                    if (!grantable.isEmpty()) {
                        request.grant(grantable.toArray(new String[0]));
                        return;
                    }
                    request.deny();
                }
            }

            @Override
            public void onReceivedTitle(WebView view, String title) {
                super.onReceivedTitle(view, title);
                if (title != null && !title.trim().isEmpty()) {
                    session.currentTitle = title.trim();
                    emitBrowserState(session, view.getProgress() < 100, view.getProgress(), null);
                }
            }

            @Override
            public void onShowCustomView(View view, CustomViewCallback callback) {
                if (customVideoView != null) {
                    hideCustomVideoView();
                }
                FrameLayout root = ensureOverlayContainer();
                if (root == null || view == null) {
                    if (callback != null) callback.onCustomViewHidden();
                    return;
                }
                customVideoView = view;
                customVideoCallback = callback;
                view.setBackgroundColor(Color.BLACK);
                FrameLayout.LayoutParams fullLp = new FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT
                );
                root.addView(view, fullLp);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                    view.setElevation(200f);
                }
            }

            @Override
            public void onHideCustomView() {
                hideCustomVideoView();
            }

            @Override
            public boolean onCreateWindow(WebView view, boolean isDialog, boolean isUserGesture, Message resultMsg) {
                WebView.HitTestResult hit = view.getHitTestResult();
                String extra = hit != null ? hit.getExtra() : null;
                if (!isDialog && adBlockEnabled && shieldPopupsEnabled && isSafeHttpUrl(extra)) {
                    String extraHost = extractCleanHost(extra);
                    String pageHost = extractCleanHost(session.currentUrl);
                    boolean pageAllowed = !pageHost.isEmpty() && hostMatchesSet(pageHost, shieldAllowlistedHosts);
                    if (!pageAllowed && (isAdOrTrackerHost(extraHost) || hostMatchesSet(extraHost, shieldCustomBlockedHosts))) {
                        session.blockedCount.incrementAndGet();
                        return false;
                    }
                }
                // Standard target="_blank" link -> emit to BELIVER to open in a real new inner browser tab
                if (!isDialog && isSafeHttpUrl(extra)) {
                    JSObject ev = new JSObject();
                    ev.put("tabId", tabId);
                    ev.put("url", extra);
                    notifyListeners("browserNewTab", ev);
                    return false;
                }

                // Popup / OAuth window (e.g. "Continue with Google") -> host in temporary popup WebView
                dismissPopupWebView();
                FrameLayout root = ensureOverlayContainer();
                if (root == null) return false;

                FrameLayout popupHost = new FrameLayout(activity);
                popupHost.setBackgroundColor(Color.parseColor("#CC0F172A"));
                popupHost.setClickable(true);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                    popupHost.setElevation(180f);
                }

                DisplayMetrics dm = activity.getResources().getDisplayMetrics();
                float density = dm != null ? dm.density : 2f;
                int marginPx = Math.round(14 * density);
                int topBarH = Math.round(42 * density);

                WebView popupView = new WebView(activity);
                WebSettings ps = popupView.getSettings();
                ps.setJavaScriptEnabled(true);
                ps.setDomStorageEnabled(true);
                ps.setDatabaseEnabled(true);
                ps.setSupportZoom(true);
                ps.setJavaScriptCanOpenWindowsAutomatically(true);
                ps.setAllowFileAccess(false);
                ps.setAllowContentAccess(false);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    ps.setOffscreenPreRaster(false);
                }
                stripRequestedWithHeader(ps);
                // Match popup WebView Client Hints + User-Agent cleanly with zero Android WebView markers
                boolean popupDesktop = session.authCompatProfile == AUTH_PROFILE_MOBILE_CHROME ? false : session.desktopMode;
                boolean popupSuppressBrands = session.authCompatProfile == AUTH_PROFILE_FIREFOX_CLEAN_CH;
                applyScrubbedUserAgentMetadata(ps, popupDesktop, session.engineChromeVersion, popupSuppressBrands);
                ps.setUserAgentString(resolveOptimalUserAgent(
                        "https://accounts.google.com/",
                        session.desktopMode,
                        session.defaultUserAgent,
                        session.engineChromeVersion,
                        session.authCompatProfile
                ));

                CookieManager cm = CookieManager.getInstance();
                cm.setAcceptCookie(true);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                    cm.setAcceptThirdPartyCookies(popupView, true);
                }

                popupView.setWebViewClient(new WebViewClient() {
                    @Override
                    public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest req) {
                        String target = req != null && req.getUrl() != null ? req.getUrl().toString() : null;
                        if (!isSafeHttpUrl(target)) return true;
                        // If a non-dialog script-opened link is not an OAuth flow, hand off to a new tab cleanly
                        if (!isDialog && target != null && !target.contains("accounts.google.") && !target.contains("oauth") && !target.contains("login") && !target.contains("signin") && !target.contains("auth")) {
                            JSObject ev = new JSObject();
                            ev.put("tabId", tabId);
                            ev.put("url", target);
                            notifyListeners("browserNewTab", ev);
                            dismissPopupWebView();
                            return true;
                        }
                        if (isGoogleAuthUrl(target)) {
                            boolean switched = applyOptimalUserAgentForUrl(
                                    v,
                                    target,
                                    session.desktopMode,
                                    session.defaultUserAgent,
                                    session.engineChromeVersion,
                                    session.authCompatProfile
                            );
                            if (switched) {
                                loadUrlWithOAuthHeaders(
                                        v,
                                        target,
                                        session.desktopMode,
                                        session.defaultUserAgent,
                                        session.engineChromeVersion,
                                        session.authCompatProfile
                                );
                                return true;
                            }
                        } else {
                            applyOptimalUserAgentForUrl(
                                    v,
                                    target,
                                    session.desktopMode,
                                    session.defaultUserAgent,
                                    session.engineChromeVersion,
                                    session.authCompatProfile
                            );
                        }
                        return false;
                    }

                    @Override
                    public void onPageFinished(WebView v, String finishedUrl) {
                        super.onPageFinished(v, finishedUrl);
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                            try {
                                CookieManager.getInstance().flush();
                            } catch (Exception ignored) {
                                // ignore
                            }
                        }
                    }
                });

                popupView.setWebChromeClient(new WebChromeClient() {
                    @Override
                    public void onCloseWindow(WebView window) {
                        dismissPopupWebView();
                    }
                });

                Button closeBtn = new Button(activity);
                closeBtn.setText("Close Window");
                closeBtn.setAllCaps(false);
                closeBtn.setTextColor(Color.WHITE);
                closeBtn.setBackgroundColor(Color.parseColor("#334155"));
                closeBtn.setOnClickListener(v -> dismissPopupWebView());
                FrameLayout.LayoutParams btnLp = new FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.WRAP_CONTENT,
                        topBarH
                );
                btnLp.gravity = Gravity.TOP | Gravity.END;
                btnLp.topMargin = marginPx;
                btnLp.rightMargin = marginPx;
                popupHost.addView(closeBtn, btnLp);

                FrameLayout.LayoutParams webLp = new FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT
                );
                webLp.leftMargin = marginPx;
                webLp.rightMargin = marginPx;
                webLp.topMargin = marginPx + topBarH + Math.round(6 * density);
                webLp.bottomMargin = marginPx;
                popupHost.addView(popupView, webLp);

                root.addView(popupHost, new FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT
                ));
                activePopupHost = popupHost;
                activePopupWebView = popupView;

                WebView.WebViewTransport transport = (WebView.WebViewTransport) resultMsg.obj;
                transport.setWebView(popupView);
                resultMsg.sendToTarget();
                return true;
            }
        });

        webView.setDownloadListener((url, userAgent, contentDisposition, mimeType, contentLength) -> {
            if (!isSafeHttpUrl(url)) return;
            try {
                String filename = URLUtil.guessFileName(url, contentDisposition, mimeType);
                DownloadManager dm = (DownloadManager) activity.getSystemService(Context.DOWNLOAD_SERVICE);
                if (dm != null) {
                    DownloadManager.Request req = new DownloadManager.Request(Uri.parse(url));
                    req.setTitle(filename);
                    req.setDescription("Downloading from BELIVER Browser");
                    req.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
                    req.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, filename);
                    String cookies = CookieManager.getInstance().getCookie(url);
                    if (cookies != null && !cookies.isEmpty()) {
                        req.addRequestHeader("Cookie", cookies);
                    }
                    if (userAgent != null && !userAgent.isEmpty()) {
                        req.addRequestHeader("User-Agent", userAgent);
                    }
                    dm.enqueue(req);
                    JSObject ev = new JSObject();
                    ev.put("tabId", tabId);
                    ev.put("url", url);
                    ev.put("filename", filename);
                    ev.put("mimeType", mimeType != null ? mimeType : "");
                    ev.put("contentLength", contentLength);
                    ev.put("started", true);
                    notifyListeners("browserDownload", ev);
                }
            } catch (Exception ex) {
                try {
                    Intent fallback = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
                    activity.startActivity(fallback);
                } catch (Exception ignored) {
                    // Ignore missing external handler
                }
            }
        });

        FrameLayout.LayoutParams webLp = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        );
        slotContainer.addView(webView, webLp);
        FrameLayout.LayoutParams initLp = new FrameLayout.LayoutParams(1, 1);
        initLp.gravity = Gravity.TOP | Gravity.START;
        container.addView(slotContainer, initLp);
        sessions.put(tabId, session);
        return session;
    }

    private void hideSessionView(BrowserSession session) {
        if (session == null) return;
        session.visible = false;
        if (session.container.getVisibility() != View.GONE) {
            session.container.setVisibility(View.GONE);
            boolean isYtSession = isYoutubeWebsiteUrl(session.currentUrl);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                try {
                    // Keep YouTube media tabs from losing renderer buffers on brief occlusion (#20)
                    session.webView.setRendererPriorityPolicy(
                            isYtSession ? WebView.RENDERER_PRIORITY_BOUND : WebView.RENDERER_PRIORITY_WAIVED,
                            !isYtSession
                    );
                } catch (Exception ignored) {
                    // Ignore OEM WebView quirks
                }
            }
            // Keep YouTube media timers & MSE buffers running during brief in-app occlusions/menus
            // so video streams never expire mid-playback (Activity backgrounding still pauses cleanly).
            if (!isYtSession) {
                session.webView.onPause();
                try {
                    // Shed RAM bitmap cache for non-YouTube hidden tabs while preserving YouTube MSE media buffers (#20)
                    session.webView.clearCache(false);
                } catch (Exception ignored) {
                    // Ignore
                }
            }
        }
    }

    private boolean isSessionProtected(String sessionTabId) {
        if (sessionTabId == null || protectedTabTokens.isEmpty()) return false;
        for (String tok : protectedTabTokens) {
            if (sessionTabId.equals(tok) || sessionTabId.startsWith(tok)) {
                return true;
            }
        }
        return false;
    }

    private void evictOldestHiddenIfNeeded() {
        int cap = Math.max(1, maxLiveWebViews);
        while (sessions.size() >= cap) {
            // Prefer evicting unlocked hidden sessions first
            BrowserSession candidate = null;
            for (BrowserSession s : sessions.values()) {
                if (!s.visible && !isSessionProtected(s.tabId)
                        && (candidate == null || s.lastTouchedAt < candidate.lastTouchedAt)) {
                    candidate = s;
                }
            }
            if (candidate == null) {
                for (BrowserSession s : sessions.values()) {
                    if (!s.visible && (candidate == null || s.lastTouchedAt < candidate.lastTouchedAt)) {
                        candidate = s;
                    }
                }
            }
            if (candidate != null) {
                destroySession(candidate.tabId);
            } else {
                break;
            }
        }
    }

    private void clearHiddenRamCaches() {
        for (BrowserSession s : sessions.values()) {
            try {
                if (!s.visible && !isYoutubeWebsiteUrl(s.currentUrl)) {
                    s.webView.clearCache(false);
                }
            } catch (Exception ignored) {
                // Ignore cache trim errors
            }
        }
    }

    private void evictHiddenSessionsGracefully(boolean clearRamCaches, boolean includeProtectedInEmergency) {
        List<String> unlockedHidden = new ArrayList<>();
        List<String> lockedHidden = new ArrayList<>();
        for (BrowserSession s : sessions.values()) {
            if (!s.visible || s.container.getVisibility() != View.VISIBLE) {
                if (isSessionProtected(s.tabId)) {
                    lockedHidden.add(s.tabId);
                } else {
                    unlockedHidden.add(s.tabId);
                }
            }
        }
        for (String id : unlockedHidden) {
            destroySession(id);
        }
        if (includeProtectedInEmergency) {
            for (String id : lockedHidden) {
                destroySession(id);
            }
        }
        if (clearRamCaches) {
            for (BrowserSession s : sessions.values()) {
                try {
                    if (!isYoutubeWebsiteUrl(s.currentUrl)) {
                        s.webView.clearCache(false);
                    }
                } catch (Exception ignored) {
                    // Ignore cache trim errors
                }
            }
        }
    }

    private void hideCustomVideoView() {
        try {
            if (customVideoView != null && customVideoView.getParent() instanceof ViewGroup) {
                ((ViewGroup) customVideoView.getParent()).removeView(customVideoView);
            }
            if (customVideoCallback != null) {
                customVideoCallback.onCustomViewHidden();
            }
        } catch (Exception ignored) {
            // Ignore
        }
        customVideoView = null;
        customVideoCallback = null;
    }

    private void dismissPopupWebView() {
        try {
            if (activePopupWebView != null) {
                activePopupWebView.onPause();
                activePopupWebView.stopLoading();
                activePopupWebView.loadUrl("about:blank");
                activePopupWebView.destroy();
            }
            if (activePopupHost != null && activePopupHost.getParent() instanceof ViewGroup) {
                ((ViewGroup) activePopupHost.getParent()).removeView(activePopupHost);
            }
        } catch (Exception ignored) {
            // Ignore
        }
        activePopupWebView = null;
        activePopupHost = null;
    }

    private void destroySession(String tabId) {
        BrowserSession session = sessions.remove(tabId);
        if (session == null) return;
        try {
            if (session.container.getParent() instanceof ViewGroup) {
                ((ViewGroup) session.container.getParent()).removeView(session.container);
            }
            session.container.removeAllViews();
            session.webView.onPause();
            session.webView.stopLoading();
            session.webView.loadUrl("about:blank");
            session.webView.clearHistory();
            session.webView.clearCache(false);
            session.webView.removeAllViews();
            session.webView.destroy();
        } catch (Exception ignored) {
            // Ignore teardown errors
        }
    }

    private void emitBrowserState(BrowserSession session, boolean loading, int progress, String errorMessage) {
        JSObject data = new JSObject();
        data.put("tabId", session.tabId);
        data.put("url", session.currentUrl);
        data.put("title", session.currentTitle);
        data.put("canGoBack", session.webView.canGoBack());
        data.put("canGoForward", session.webView.canGoForward());
        data.put("loading", loading);
        data.put("progress", Math.max(0, Math.min(100, progress)));
        data.put("isSecure", session.currentUrl != null && session.currentUrl.startsWith("https://"));
        data.put("desktopMode", session.desktopMode);
        data.put("adBlockEnabled", adBlockEnabled);
        data.put("privateDnsProvider", privateDnsProvider);
        data.put("blockedCount", session.blockedCount.get());
        if (errorMessage != null) {
            data.put("error", errorMessage);
        }
        notifyListeners("browserState", data);
    }

    private void reorderVisibleSessionsByZIndex() {
        if (overlayContainer == null || sessions.size() <= 1) return;
        List<BrowserSession> visibleList = new ArrayList<>();
        for (BrowserSession s : sessions.values()) {
            if (s.visible && s.container.getParent() == overlayContainer) {
                visibleList.add(s);
            }
        }
        if (visibleList.size() <= 1) return;
        Collections.sort(visibleList, (a, b) -> Integer.compare(a.zIndex, b.zIndex));
        for (BrowserSession s : visibleList) {
            s.container.bringToFront();
        }
    }

    private void applyBounds(
            BrowserSession session,
            double xCss,
            double yCss,
            double wCss,
            double hCss,
            double viewportWidthCss,
            double viewportHeightCss,
            boolean visible,
            int zIndex,
            double cornerRadiusCss,
            JSArray occludersArray
    ) {
        Activity activity = getActivity();
        FrameLayout container = ensureOverlayContainer();
        if (activity == null || container == null) return;

        int prevZ = session.zIndex;
        session.zIndex = zIndex;
        session.lastTouchedAt = System.currentTimeMillis();

        if (!visible || wCss < 24 || hCss < 24) {
            hideSessionView(session);
            return;
        }

        DisplayMetrics metrics = activity.getResources().getDisplayMetrics();
        float fallbackDensity = metrics != null ? metrics.density : 1f;

        int offsetX = 0;
        int offsetY = 0;
        int capWidthPx = container.getWidth();
        int capHeightPx = container.getHeight();
        float scaleX = fallbackDensity;
        float scaleY = fallbackDensity;

        WebView capWebView = this.bridge != null ? this.bridge.getWebView() : null;
        if (capWebView != null) {
            int[] capLoc = new int[2];
            int[] rootLoc = new int[2];
            capWebView.getLocationInWindow(capLoc);
            container.getLocationInWindow(rootLoc);
            offsetX = capLoc[0] - rootLoc[0];
            offsetY = capLoc[1] - rootLoc[1];
            if (capWebView.getWidth() > 0 && capWebView.getHeight() > 0) {
                capWidthPx = capWebView.getWidth();
                capHeightPx = capWebView.getHeight();
                if (viewportWidthCss > 32 && viewportHeightCss > 32) {
                    scaleX = (float) (capWidthPx / viewportWidthCss);
                    scaleY = (float) (capHeightPx / viewportHeightCss);
                }
            }
        }

        if (capWidthPx <= 0 || capHeightPx <= 0) {
            hideSessionView(session);
            return;
        }

        int minLeft = Math.max(0, offsetX);
        int minTop = Math.max(0, offsetY);
        int maxRight = offsetX + capWidthPx;
        int maxBottom = offsetY + capHeightPx;

        int rawLeft = offsetX + Math.round((float) (xCss * scaleX));
        int rawTop = offsetY + Math.round((float) (yCss * scaleY));
        int rawRight = offsetX + Math.round((float) ((xCss + wCss) * scaleX));
        int rawBottom = offsetY + Math.round((float) ((yCss + hCss) * scaleY));

        int leftPx = Math.max(minLeft, Math.min(maxRight, rawLeft));
        int topPx = Math.max(minTop, Math.min(maxBottom, rawTop));
        int rightPx = Math.max(leftPx, Math.min(maxRight, rawRight));
        int bottomPx = Math.max(topPx, Math.min(maxBottom, rawBottom));

        int widthPx = rightPx - leftPx;
        int heightPx = bottomPx - topPx;

        if (widthPx < 24 || heightPx < 24) {
            hideSessionView(session);
            return;
        }

        FrameLayout.LayoutParams lp = (FrameLayout.LayoutParams) session.container.getLayoutParams();
        if (lp == null) {
            lp = new FrameLayout.LayoutParams(widthPx, heightPx);
        }
        lp.gravity = Gravity.TOP | Gravity.START;
        if (lp.width != widthPx || lp.height != heightPx || lp.leftMargin != leftPx || lp.topMargin != topPx) {
            lp.width = widthPx;
            lp.height = heightPx;
            lp.leftMargin = leftPx;
            lp.topMargin = topPx;
            session.container.setLayoutParams(lp);
        }

        float avgScale = (scaleX + scaleY) * 0.5f;
        session.container.setCornerRadiusPx((float) (Math.max(0.0, cornerRadiusCss) * avgScale));

        // Convert higher-z HTML UI occluders into container-local cutout rects
        List<RectF> localHoles = new ArrayList<>();
        List<Float> localRadii = new ArrayList<>();
        if (occludersArray != null && occludersArray.length() > 0) {
            for (int i = 0; i < occludersArray.length(); i++) {
                try {
                    JSONObject obj = occludersArray.getJSONObject(i);
                    if (obj == null) continue;
                    double ox = obj.optDouble("x", 0.0);
                    double oy = obj.optDouble("y", 0.0);
                    double ow = obj.optDouble("width", 0.0);
                    double oh = obj.optDouble("height", 0.0);
                    double orad = obj.optDouble("radius", 0.0);
                    if (ow < 2.0 || oh < 2.0) continue;

                    float holeLeft = (offsetX + (float) (ox * scaleX)) - leftPx - 1f;
                    float holeTop = (offsetY + (float) (oy * scaleY)) - topPx - 1f;
                    float holeRight = (offsetX + (float) ((ox + ow) * scaleX)) - leftPx + 1f;
                    float holeBottom = (offsetY + (float) ((oy + oh) * scaleY)) - topPx + 1f;

                    float cl = Math.max(0f, Math.min(widthPx, holeLeft));
                    float ct = Math.max(0f, Math.min(heightPx, holeTop));
                    float cr = Math.max(cl, Math.min(widthPx, holeRight));
                    float cb = Math.max(ct, Math.min(heightPx, holeBottom));
                    if (cr - cl >= 2f && cb - ct >= 2f) {
                        localHoles.add(new RectF(cl, ct, cr, cb));
                        localRadii.add(Math.max(0f, (float) (orad * avgScale)));
                    }
                } catch (Exception ignored) {
                    // Ignore malformed occluder entry
                }
            }
        }
        session.container.setOcclusionRects(localHoles, localRadii);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            session.container.setElevation(Math.max(1f, Math.min(100f, zIndex)));
        }
        boolean becameVisible = !session.visible;
        session.visible = true;
        if (container.getVisibility() != View.VISIBLE) {
            container.setVisibility(View.VISIBLE);
        }
        if (session.container.getVisibility() != View.VISIBLE) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                try {
                    session.webView.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false);
                } catch (Exception ignored) {
                    // Ignore OEM WebView quirks
                }
            }
            session.webView.onResume();
            session.container.setVisibility(View.VISIBLE);
        }
        if (becameVisible || prevZ != zIndex) {
            reorderVisibleSessionsByZIndex();
        }
    }

    @PluginMethod
    public void syncSlot(PluginCall call) {
        final String tabId = call.getString("tabId", "");
        final String url = call.getString("url", "");
        final double x = call.getDouble("x", 0.0);
        final double y = call.getDouble("y", 0.0);
        final double width = call.getDouble("width", 0.0);
        final double height = call.getDouble("height", 0.0);
        final double viewportWidth = call.getDouble("viewportWidth", 0.0);
        final double viewportHeight = call.getDouble("viewportHeight", 0.0);
        final boolean visible = call.getBoolean("visible", false);
        final int zIndex = call.getInt("zIndex", 10);
        final int textZoom = call.getInt("textZoom", 100);
        final boolean desktopMode = call.getBoolean("desktopMode", true);
        final double cornerRadius = call.getDouble("cornerRadius", 0.0);
        final JSArray occluders = call.getArray("occluders");

        if (tabId == null || tabId.trim().isEmpty()) {
            call.reject("tabId is required");
            return;
        }

        getActivity().runOnUiThread(() -> {
            if (!visible) {
                BrowserSession existing = sessions.get(tabId);
                if (existing != null) {
                    hideSessionView(existing);
                }
                call.resolve();
                return;
            }
            BrowserSession session = getOrCreateSession(tabId);
            if (session == null) {
                call.resolve();
                return;
            }

            int clampedZoom = Math.max(50, Math.min(250, textZoom));
            if (session.webView.getSettings().getTextZoom() != clampedZoom) {
                session.webView.getSettings().setTextZoom(clampedZoom);
            }

            if (session.desktopMode != desktopMode) {
                session.desktopMode = desktopMode;
                applyOptimalUserAgentForUrl(
                        session.webView,
                        session.currentUrl,
                        desktopMode,
                        session.defaultUserAgent,
                        session.engineChromeVersion,
                        session.authCompatProfile
                );
            }

            applyBounds(
                    session,
                    x,
                    y,
                    width,
                    height,
                    viewportWidth,
                    viewportHeight,
                    true,
                    zIndex,
                    cornerRadius,
                    occluders
            );

            if (isSafeHttpUrl(url) && session.currentUrl.isEmpty()) {
                session.currentUrl = url.trim();
                loadUrlWithOAuthHeaders(
                        session.webView,
                        session.currentUrl,
                        session.desktopMode,
                        session.defaultUserAgent,
                        session.engineChromeVersion,
                        session.authCompatProfile
                );
            }

            call.resolve();
        });
    }

    @PluginMethod
    public void loadUrl(PluginCall call) {
        final String tabId = call.getString("tabId", "");
        final String url = call.getString("url", "");
        if (tabId == null || tabId.trim().isEmpty() || !isSafeHttpUrl(url)) {
            call.reject("Valid tabId and http(s) URL are required");
            return;
        }

        getActivity().runOnUiThread(() -> {
            BrowserSession session = getOrCreateSession(tabId);
            if (session != null) {
                session.currentUrl = url.trim();
                loadUrlWithOAuthHeaders(
                        session.webView,
                        session.currentUrl,
                        session.desktopMode,
                        session.defaultUserAgent,
                        session.engineChromeVersion,
                        session.authCompatProfile
                );
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void goBack(PluginCall call) {
        final String tabId = call.getString("tabId", "");
        getActivity().runOnUiThread(() -> {
            BrowserSession session = sessions.get(tabId);
            boolean stepped = false;
            if (session != null && session.webView.canGoBack()) {
                session.webView.goBack();
                stepped = true;
            }
            JSObject ret = new JSObject();
            ret.put("stepped", stepped);
            call.resolve(ret);
        });
    }

    @PluginMethod
    public void goForward(PluginCall call) {
        final String tabId = call.getString("tabId", "");
        getActivity().runOnUiThread(() -> {
            BrowserSession session = sessions.get(tabId);
            boolean stepped = false;
            if (session != null && session.webView.canGoForward()) {
                session.webView.goForward();
                stepped = true;
            }
            JSObject ret = new JSObject();
            ret.put("stepped", stepped);
            call.resolve(ret);
        });
    }

    @PluginMethod
    public void reload(PluginCall call) {
        final String tabId = call.getString("tabId", "");
        getActivity().runOnUiThread(() -> {
            BrowserSession session = sessions.get(tabId);
            if (session != null) {
                session.webView.reload();
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void retryGoogleSignIn(PluginCall call) {
        final String tabId = call.getString("tabId", "");
        final String explicitUrl = call.getString("url", "");
        getActivity().runOnUiThread(() -> {
            BrowserSession session = sessions.get(tabId);
            int nextProfile = AUTH_PROFILE_CLEAN_CHROME;
            if (session != null) {
                session.authCompatProfile = (session.authCompatProfile + 1) % 3;
                nextProfile = session.authCompatProfile;
                String targetUrl = isSafeHttpUrl(explicitUrl) ? explicitUrl.trim() : session.currentUrl;
                if (isSafeHttpUrl(targetUrl)) {
                    session.currentUrl = targetUrl;
                    loadUrlWithOAuthHeaders(
                            session.webView,
                            targetUrl,
                            session.desktopMode,
                            session.defaultUserAgent,
                            session.engineChromeVersion,
                            session.authCompatProfile
                    );
                } else {
                    session.webView.reload();
                }
                emitBrowserState(session, true, 20, null);
            }
            JSObject ret = new JSObject();
            ret.put("profile", nextProfile);
            call.resolve(ret);
        });
    }

    @PluginMethod
    public void stopLoading(PluginCall call) {
        final String tabId = call.getString("tabId", "");
        getActivity().runOnUiThread(() -> {
            BrowserSession session = sessions.get(tabId);
            if (session != null) {
                session.webView.stopLoading();
                emitBrowserState(session, false, 100, null);
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void setDesktopMode(PluginCall call) {
        final String tabId = call.getString("tabId", "");
        final boolean enabled = call.getBoolean("enabled", true);
        getActivity().runOnUiThread(() -> {
            BrowserSession session = sessions.get(tabId);
            if (session != null) {
                session.desktopMode = enabled;
                applyOptimalUserAgentForUrl(
                        session.webView,
                        session.currentUrl,
                        enabled,
                        session.defaultUserAgent,
                        session.engineChromeVersion,
                        session.authCompatProfile
                );
                if (isSafeHttpUrl(session.currentUrl)) {
                    session.webView.reload();
                }
                emitBrowserState(session, true, 20, null);
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void setAdBlockEnabled(PluginCall call) {
        this.adBlockEnabled = call.getBoolean("enabled", true);
        call.resolve();
    }

    @PluginMethod
    public void setShieldConfig(PluginCall call) {
        this.adBlockEnabled = call.getBoolean("enabled", true);
        String mode = call.getString("mode", "standard");
        this.shieldMode = mode != null && !mode.trim().isEmpty() ? mode.trim().toLowerCase(Locale.US) : "standard";

        JSObject cats = call.getObject("categories");
        if (cats != null) {
            this.shieldAdsEnabled = cats.optBoolean("ads", true);
            this.shieldTrackersEnabled = cats.optBoolean("trackers", false);
            this.shieldPopupsEnabled = cats.optBoolean("popups", true);
            this.shieldCookieBannersEnabled = cats.optBoolean("cookieBanners", false);
            this.shieldDistractionsEnabled = cats.optBoolean("distractions", false);
        }

        this.shieldAllowlistedHosts.clear();
        JSArray allowArr = call.getArray("allowlistedHosts");
        if (allowArr != null) {
            for (int i = 0; i < allowArr.length(); i++) {
                String h = allowArr.optString(i, "");
                if (h != null && !h.trim().isEmpty()) {
                    this.shieldAllowlistedHosts.add(h.trim().toLowerCase(Locale.US));
                }
            }
        }

        this.shieldCustomBlockedHosts.clear();
        JSArray blockArr = call.getArray("customBlockedHosts");
        if (blockArr != null) {
            for (int i = 0; i < blockArr.length(); i++) {
                String h = blockArr.optString(i, "");
                if (h != null && !h.trim().isEmpty()) {
                    this.shieldCustomBlockedHosts.add(h.trim().toLowerCase(Locale.US));
                }
            }
        }
        call.resolve();
    }

    @PluginMethod
    public void setPrivateDnsConfig(PluginCall call) {
        String provider = call.getString("provider", "off");
        String dohUrl = call.getString("dohUrl", "");
        String hostname = call.getString("hostname", "");
        if (provider == null || provider.trim().isEmpty()) {
            provider = "off";
        }
        this.privateDnsProvider = provider.trim().toLowerCase(Locale.US);
        this.privateDnsDohUrl = dohUrl != null ? dohUrl.trim() : "";
        this.privateDnsHostname = hostname != null ? hostname.trim() : "";
        this.dnsBlockCache.clear();

        Context ctx = getContext();
        if (ctx != null) {
            try {
                ctx.getSharedPreferences(PREFS_BROWSER_DNS, Context.MODE_PRIVATE)
                        .edit()
                        .putString("provider", this.privateDnsProvider)
                        .putString("dohUrl", this.privateDnsDohUrl)
                        .putString("hostname", this.privateDnsHostname)
                        .apply();
            } catch (Exception ignored) {
                // ignore storage write errors
            }
        }

        JSObject ret = new JSObject();
        ret.put("provider", this.privateDnsProvider);
        ret.put("dohUrl", this.privateDnsDohUrl);
        ret.put("hostname", this.privateDnsHostname);
        call.resolve(ret);
    }

    @PluginMethod
    public void testPrivateDnsConnection(PluginCall call) {
        final String providerRaw = call.getString("provider", "off");
        final String provider = providerRaw != null ? providerRaw.trim().toLowerCase(Locale.US) : "off";
        final String customUrl = call.getString("dohUrl", "");
        final String hostnameArg = call.getString("hostname", "");
        final String targetUrl;
        if ("adguard".equals(provider)) targetUrl = DOH_URL_ADGUARD;
        else if ("cloudflare".equals(provider)) targetUrl = DOH_URL_CLOUDFLARE;
        else if ("quad9".equals(provider)) targetUrl = DOH_URL_QUAD9;
        else targetUrl = customUrl != null ? customUrl.trim() : "";

        if (!isPublicHttpsDohUrl(targetUrl)) {
            JSObject err = new JSObject();
            err.put("ok", false);
            err.put("provider", provider);
            err.put("latencyMs", 0);
            err.put("error", "Select an active HTTPS Private DNS resolver to test.");
            call.resolve(err);
            return;
        }

        dohExecutor.execute(() -> {
            DohProbeOutcome main = queryDohEndpoint(targetUrl, "example.com", 4500);
            JSObject out = new JSObject();
            out.put("provider", provider);
            out.put("hostname", !hostnameArg.isEmpty() ? hostnameArg : extractCleanHost(targetUrl));
            out.put("dohUrl", targetUrl);
            out.put("latencyMs", main.latencyMs);
            if (!main.ok || main.rcode != 0) {
                out.put("ok", false);
                out.put("error", main.error != null
                        ? main.error
                        : ("DoH resolver returned DNS error (RCODE " + main.rcode + ")"));
                call.resolve(out);
                return;
            }
            DohProbeOutcome adCheck = queryDohEndpoint(targetUrl, "doubleclick.net", 3500);
            out.put("ok", true);
            out.put("resolvedIp", !main.firstIp.isEmpty() ? main.firstIp : "Resolved");
            out.put("adTestBlocked", adCheck.ok && adCheck.blocked);
            call.resolve(out);
        });
    }

    @PluginMethod
    public void extractPageContent(PluginCall call) {
        final String tabId = call.getString("tabId", "");
        getActivity().runOnUiThread(() -> {
            BrowserSession session = sessions.get(tabId);
            if (session == null) {
                JSObject empty = new JSObject();
                empty.put("ok", false);
                call.resolve(empty);
                return;
            }
            final String js = "(function(){"
                    + "try{"
                    + "var title=document.title||'';"
                    + "var url=location.href||'';"
                    + "var root=document.querySelector('article')||document.querySelector('main')||document.body;"
                    + "var blocks=[];"
                    + "if(root){"
                    + "var nodes=root.querySelectorAll('h1,h2,h3,p,li,blockquote');"
                    + "for(var i=0;i<nodes.length&&blocks.length<180;i++){"
                    + "var n=nodes[i];"
                    + "if(n.closest('nav,header,footer,aside,script,style'))continue;"
                    + "var t=(n.innerText||'').replace(/\\s+/g,' ').trim();"
                    + "if(t.length>=25){blocks.push(t.slice(0,1500));}"
                    + "}"
                    + "}"
                    + "return JSON.stringify({ok:true,title:title,url:url,paragraphs:blocks});"
                    + "}catch(e){return JSON.stringify({ok:false});}"
                    + "})()";

            session.webView.evaluateJavascript(js, rawValue -> {
                JSObject out = new JSObject();
                try {
                    if (rawValue != null && !"null".equals(rawValue)) {
                        String unwrapped = new JSONArray("[" + rawValue + "]").getString(0);
                        JSONObject parsed = new JSONObject(unwrapped);
                        out.put("ok", parsed.optBoolean("ok", false));
                        out.put("title", parsed.optString("title", session.currentTitle));
                        out.put("url", parsed.optString("url", session.currentUrl));
                        JSONArray arr = parsed.optJSONArray("paragraphs");
                        out.put("paragraphs", arr != null ? arr : new JSONArray());
                        call.resolve(out);
                        return;
                    }
                } catch (Exception ignored) {
                    // Fall through to failure payload
                }
                out.put("ok", false);
                call.resolve(out);
            });
        });
    }

    @PluginMethod
    public void clearAllHistory(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            for (BrowserSession session : sessions.values()) {
                try {
                    session.webView.clearHistory();
                } catch (Exception ignored) {
                    // Ignore
                }
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void clearCookiesAndData(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            try {
                CookieManager cm = CookieManager.getInstance();
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                    cm.removeAllCookies(null);
                    cm.flush();
                } else {
                    cm.removeAllCookie();
                }
                WebStorage.getInstance().deleteAllData();
                for (BrowserSession session : sessions.values()) {
                    session.webView.clearCache(true);
                    session.webView.clearFormData();
                }
            } catch (Exception ignored) {
                // Ignore clear errors
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void findInPage(PluginCall call) {
        final String tabId = call.getString("tabId", "");
        final String query = call.getString("query", "");
        getActivity().runOnUiThread(() -> {
            BrowserSession session = sessions.get(tabId);
            if (session != null) {
                if (query == null || query.isEmpty()) {
                    session.webView.clearMatches();
                } else {
                    session.webView.findAllAsync(query);
                }
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void findNext(PluginCall call) {
        final String tabId = call.getString("tabId", "");
        final boolean forward = call.getBoolean("forward", true);
        getActivity().runOnUiThread(() -> {
            BrowserSession session = sessions.get(tabId);
            if (session != null) {
                session.webView.findNext(forward);
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void hideTab(PluginCall call) {
        final String tabId = call.getString("tabId", "");
        getActivity().runOnUiThread(() -> {
            BrowserSession session = sessions.get(tabId);
            if (session != null) {
                hideSessionView(session);
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void hideByPrefix(PluginCall call) {
        final String prefix = call.getString("prefix", "");
        if (prefix == null || prefix.trim().isEmpty()) {
            call.resolve();
            return;
        }
        getActivity().runOnUiThread(() -> {
            for (BrowserSession session : sessions.values()) {
                if (session.tabId.equals(prefix) || session.tabId.startsWith(prefix)) {
                    hideSessionView(session);
                }
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void closeTab(PluginCall call) {
        final String tabId = call.getString("tabId", "");
        getActivity().runOnUiThread(() -> {
            destroySession(tabId);
            call.resolve();
        });
    }

    @PluginMethod
    public void closeByPrefix(PluginCall call) {
        final String prefix = call.getString("prefix", "");
        if (prefix == null || prefix.trim().isEmpty()) {
            call.resolve();
            return;
        }
        getActivity().runOnUiThread(() -> {
            List<String> keysToDestroy = new ArrayList<>();
            for (String key : sessions.keySet()) {
                if (key.equals(prefix) || key.startsWith(prefix)) {
                    keysToDestroy.add(key);
                }
            }
            for (String key : keysToDestroy) {
                destroySession(key);
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void hideAll(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            hideCustomVideoView();
            dismissPopupWebView();
            for (BrowserSession session : sessions.values()) {
                hideSessionView(session);
            }
            if (overlayContainer != null) {
                overlayContainer.setVisibility(View.GONE);
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void getDeviceMemoryInfo(PluginCall call) {
        call.resolve(buildMemoryInfoPayload(0, 0, "poll"));
    }

    @PluginMethod
    public void trimMemory(PluginCall call) {
        final JSArray keepArr = call.getArray("keepTabIds");
        final JSArray protectedArr = call.getArray("protectedTabIds");
        final int requestedMax = call.getInt("maxLive", DEFAULT_MAX_LIVE_WEBVIEWS);
        final int clampedMax = Math.max(1, Math.min(6, requestedMax));
        final List<String> keepTokens = new ArrayList<>();
        if (keepArr != null) {
            for (int i = 0; i < keepArr.length(); i++) {
                String tok = keepArr.optString(i, "");
                if (tok != null && !tok.trim().isEmpty()) {
                    keepTokens.add(tok.trim());
                }
            }
        }
        final List<String> newProtectedTokens = new ArrayList<>();
        if (protectedArr != null) {
            for (int i = 0; i < protectedArr.length(); i++) {
                String tok = protectedArr.optString(i, "");
                if (tok != null && !tok.trim().isEmpty()) {
                    newProtectedTokens.add(tok.trim());
                }
            }
        }
        getActivity().runOnUiThread(() -> {
            maxLiveWebViews = clampedMax;
            protectedTabTokens.clear();
            protectedTabTokens.addAll(newProtectedTokens);
            int evicted = 0;
            List<String> toDestroy = new ArrayList<>();
            for (BrowserSession session : sessions.values()) {
                if (session.visible && session.container.getVisibility() == View.VISIBLE) {
                    continue;
                }
                boolean shouldKeep = false;
                for (String tok : keepTokens) {
                    if (session.tabId.equals(tok) || session.tabId.startsWith(tok)) {
                        shouldKeep = true;
                        break;
                    }
                }
                if (!shouldKeep) {
                    toDestroy.add(session.tabId);
                }
            }
            for (String id : toDestroy) {
                destroySession(id);
                evicted += 1;
            }
            while (sessions.size() > maxLiveWebViews) {
                BrowserSession oldest = null;
                for (BrowserSession s : sessions.values()) {
                    if (!s.visible && !isSessionProtected(s.tabId)
                            && (oldest == null || s.lastTouchedAt < oldest.lastTouchedAt)) {
                        oldest = s;
                    }
                }
                if (oldest == null) {
                    for (BrowserSession s : sessions.values()) {
                        if (!s.visible && (oldest == null || s.lastTouchedAt < oldest.lastTouchedAt)) {
                            oldest = s;
                        }
                    }
                }
                if (oldest == null) break;
                destroySession(oldest.tabId);
                evicted += 1;
            }
            JSObject ret = new JSObject();
            ret.put("evicted", evicted);
            call.resolve(ret);
        });
    }

    @PluginMethod
    public void handleHardwareBack(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            if (customVideoView != null) {
                hideCustomVideoView();
                JSObject ret = new JSObject();
                ret.put("handled", true);
                call.resolve(ret);
                return;
            }
            if (activePopupWebView != null) {
                if (activePopupWebView.canGoBack()) {
                    activePopupWebView.goBack();
                } else {
                    dismissPopupWebView();
                }
                JSObject ret = new JSObject();
                ret.put("handled", true);
                call.resolve(ret);
                return;
            }
            BrowserSession active = null;
            for (BrowserSession session : sessions.values()) {
                if (session.visible && session.container.getVisibility() == View.VISIBLE && session.webView.canGoBack()) {
                    if (active == null || session.zIndex >= active.zIndex) {
                        active = session;
                    }
                }
            }
            boolean handled = false;
            if (active != null) {
                active.webView.goBack();
                handled = true;
            }
            JSObject ret = new JSObject();
            ret.put("handled", handled);
            call.resolve(ret);
        });
    }

    @PluginMethod
    public void openCustomTab(PluginCall call) {
        final String url = call.getString("url", "");
        if (!isSafeHttpUrl(url)) {
            call.reject("Valid http(s) URL is required");
            return;
        }
        getActivity().runOnUiThread(() -> {
            Uri parsed = Uri.parse(url.trim());
            try {
                // Launch Chrome Custom Tab (trusted system browser session for Google Sign-In, Passkeys & 2FA)
                Intent customTabIntent = new Intent(Intent.ACTION_VIEW, parsed);
                Bundle extras = new Bundle();
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.JELLY_BEAN_MR2) {
                    extras.putBinder("android.support.customtabs.extra.SESSION", null);
                }
                customTabIntent.putExtras(extras);
                customTabIntent.putExtra("android.support.customtabs.extra.TOOLBAR_COLOR", Color.parseColor("#0F172A"));
                customTabIntent.putExtra("android.support.customtabs.extra.TITLE_VISIBILITY", 1);
                customTabIntent.putExtra("android.support.customtabs.extra.SHARE_MENU_ITEM", true);
                customTabIntent.setPackage("com.android.chrome");
                getActivity().startActivity(customTabIntent);
                call.resolve();
                return;
            } catch (Exception ignored) {
                // Fall back to default Custom Tab / system browser if Chrome package is unavailable
            }
            try {
                Intent fallbackIntent = new Intent(Intent.ACTION_VIEW, parsed);
                Bundle extras = new Bundle();
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.JELLY_BEAN_MR2) {
                    extras.putBinder("android.support.customtabs.extra.SESSION", null);
                }
                fallbackIntent.putExtras(extras);
                fallbackIntent.putExtra("android.support.customtabs.extra.TOOLBAR_COLOR", Color.parseColor("#0F172A"));
                fallbackIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getActivity().startActivity(fallbackIntent);
                call.resolve();
            } catch (Exception ex) {
                call.reject("Unable to launch Chrome Custom Tab: " + ex.getMessage());
            }
        });
    }

    @PluginMethod
    public void openExternalBrowser(PluginCall call) {
        final String url = call.getString("url", "");
        if (!isSafeHttpUrl(url)) {
            call.reject("Valid http(s) URL is required");
            return;
        }
        getActivity().runOnUiThread(() -> {
            try {
                Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url.trim()));
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getActivity().startActivity(intent);
                call.resolve();
            } catch (Exception ex) {
                call.reject("Unable to launch external browser: " + ex.getMessage());
            }
        });
    }

    @Override
    protected void handleOnPause() {
        super.handleOnPause();
        Activity activity = getActivity();
        if (activity != null) {
            activity.runOnUiThread(() -> {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                    try {
                        CookieManager.getInstance().flush();
                    } catch (Exception ignored) {
                        // Ignore
                    }
                }
                for (BrowserSession session : sessions.values()) {
                    session.webView.onPause();
                }
            });
        }
    }

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        Activity activity = getActivity();
        if (activity != null) {
            activity.runOnUiThread(() -> {
                boolean anyVisible = false;
                for (BrowserSession session : sessions.values()) {
                    if (session.visible) {
                        anyVisible = true;
                        if (session.container.getVisibility() != View.VISIBLE) {
                            session.container.setVisibility(View.VISIBLE);
                        }
                        session.webView.onResume();
                    }
                }
                if (overlayContainer != null && anyVisible && overlayContainer.getVisibility() != View.VISIBLE) {
                    overlayContainer.setVisibility(View.VISIBLE);
                }
                notifyListeners("browserResumed", new JSObject());
            });
        }
    }

    @Override
    protected void handleOnDestroy() {
        Activity activity = getActivity();
        if (activity != null) {
            if (memoryCallbacks != null && activity.getApplication() != null) {
                try {
                    activity.getApplication().unregisterComponentCallbacks(memoryCallbacks);
                } catch (Exception ignored) {
                    // Ignore
                }
                memoryCallbacks = null;
            }
            activity.runOnUiThread(() -> {
                hideCustomVideoView();
                dismissPopupWebView();
                Iterator<Map.Entry<String, BrowserSession>> it = sessions.entrySet().iterator();
                while (it.hasNext()) {
                    Map.Entry<String, BrowserSession> entry = it.next();
                    BrowserSession session = entry.getValue();
                    it.remove();
                    try {
                        if (session.webView.getParent() instanceof ViewGroup) {
                            ((ViewGroup) session.webView.getParent()).removeView(session.webView);
                        }
                        session.webView.onPause();
                        session.webView.destroy();
                    } catch (Exception ignored) {
                        // Ignore destroy errors
                    }
                }
                if (overlayContainer != null && overlayContainer.getParent() instanceof ViewGroup) {
                    ((ViewGroup) overlayContainer.getParent()).removeView(overlayContainer);
                }
                overlayContainer = null;
            });
        }
        try {
            dohExecutor.shutdownNow();
        } catch (Exception ignored) {
            // ignore executor shutdown errors
        }
        super.handleOnDestroy();
    }
}
