package com.beliver.studio;

import android.app.Activity;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Rect;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.HandlerThread;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.util.Base64;
import android.util.DisplayMetrics;
import android.view.PixelCopy;
import android.view.View;
import android.view.Window;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import androidx.core.app.NotificationCompat;

import java.io.ByteArrayOutputStream;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.lang.ref.WeakReference;
import java.util.Locale;
import java.util.UUID;

@CapacitorPlugin(name = "BeliverNative")
public class BeliverNativePlugin extends Plugin {
    private static WeakReference<BeliverNativePlugin> activeInstance = new WeakReference<>(null);

    private TextToSpeech textToSpeech;
    private boolean ttsReady = false;
    private WebView activePrintWebView;

    @Override
    public void load() {
        super.load();
        activeInstance = new WeakReference<>(this);
        initTtsIfNeeded();
    }

    public static void dispatchSharedContent(JSObject payload) {
        BeliverNativePlugin inst = activeInstance.get();
        if (inst != null && payload != null) {
            inst.notifyListeners("sharedContent", payload);
        }
    }

    public static void dispatchDeepLink(String url) {
        BeliverNativePlugin inst = activeInstance.get();
        if (inst != null && url != null && !url.isEmpty()) {
            JSObject ev = new JSObject();
            ev.put("url", url);
            inst.notifyListeners("shortcutDeepLink", ev);
        }
    }

    public static boolean dispatchWidgetChecklistAction(String actionJson) {
        BeliverNativePlugin inst = activeInstance.get();
        if (inst != null && actionJson != null && !actionJson.isEmpty()) {
            JSObject ev = new JSObject();
            ev.put("actionJson", actionJson);
            inst.notifyListeners("widgetChecklistAction", ev);
            return true;
        }
        return false;
    }

    private void initTtsIfNeeded() {
        if (textToSpeech != null) {
            return;
        }
        Context context = getContext();
        if (context == null) {
            return;
        }
        textToSpeech = new TextToSpeech(context.getApplicationContext(), status -> {
            ttsReady = (status == TextToSpeech.SUCCESS);
            if (ttsReady && textToSpeech != null) {
                textToSpeech.setLanguage(Locale.getDefault());
                textToSpeech.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                    @Override
                    public void onStart(String utteranceId) {
                        JSObject event = new JSObject();
                        event.put("state", "start");
                        event.put("utteranceId", utteranceId);
                        notifyListeners("ttsState", event);
                    }

                    @Override
                    public void onDone(String utteranceId) {
                        JSObject event = new JSObject();
                        event.put("state", "done");
                        event.put("utteranceId", utteranceId);
                        notifyListeners("ttsState", event);
                    }

                    @Override
                    public void onError(String utteranceId) {
                        JSObject event = new JSObject();
                        event.put("state", "error");
                        event.put("utteranceId", utteranceId);
                        notifyListeners("ttsState", event);
                    }
                });
            }
        });
    }

    @PluginMethod
    public void printHtml(PluginCall call) {
        final String html = call.getString("html", "");
        final String jobName = call.getString("jobName", "BELIVER Document");

        if (html == null || html.trim().isEmpty()) {
            call.reject("HTML document content is required for Android printing.");
            return;
        }

        getActivity().runOnUiThread(() -> {
            try {
                WebView webView = new WebView(getActivity());
                webView.getSettings().setJavaScriptEnabled(false);
                webView.getSettings().setAllowFileAccess(false);
                webView.getSettings().setAllowContentAccess(false);
                webView.setWebViewClient(new WebViewClient() {
                    @Override
                    public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                        return false;
                    }

                    @Override
                    public void onPageFinished(WebView view, String url) {
                        PrintManager printManager = (PrintManager) getActivity().getSystemService(Context.PRINT_SERVICE);
                        if (printManager == null) {
                            call.reject("Android PrintManager is unavailable on this device.");
                            activePrintWebView = null;
                            return;
                        }
                        PrintDocumentAdapter adapter = view.createPrintDocumentAdapter(jobName);
                        PrintAttributes.Builder attrs = new PrintAttributes.Builder()
                                .setMediaSize(PrintAttributes.MediaSize.ISO_A4)
                                .setMinMargins(PrintAttributes.Margins.NO_MARGINS);
                        printManager.print(jobName, adapter, attrs.build());
                        activePrintWebView = null;
                        JSObject ret = new JSObject();
                        ret.put("started", true);
                        call.resolve(ret);
                    }
                });

                activePrintWebView = webView;
                webView.loadDataWithBaseURL("https://localhost/", html, "text/html", "UTF-8", null);
            } catch (Exception ex) {
                activePrintWebView = null;
                call.reject("Failed to open Android Print / Save PDF dialog: " + ex.getMessage());
            }
        });
    }

    @PluginMethod
    public void speakText(PluginCall call) {
        final String text = call.getString("text", "");
        final float rate = call.getFloat("rate", 1.0f);
        final float pitch = call.getFloat("pitch", 1.0f);
        final String lang = call.getString("lang", "");

        if (text == null || text.trim().isEmpty()) {
            call.reject("Text is required for speech playback.");
            return;
        }

        initTtsIfNeeded();
        if (textToSpeech == null || !ttsReady) {
            call.reject("Android Text-to-Speech engine is initializing. Please try again.");
            return;
        }

        try {
            if (lang != null && !lang.trim().isEmpty()) {
                Locale targetLocale = Locale.forLanguageTag(lang);
                textToSpeech.setLanguage(targetLocale);
            }
            textToSpeech.setSpeechRate(Math.max(0.5f, Math.min(2.5f, rate)));
            textToSpeech.setPitch(Math.max(0.5f, Math.min(2.0f, pitch)));
            String utteranceId = UUID.randomUUID().toString();
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                textToSpeech.speak(text, TextToSpeech.QUEUE_FLUSH, null, utteranceId);
            } else {
                textToSpeech.speak(text, TextToSpeech.QUEUE_FLUSH, null);
            }
            JSObject ret = new JSObject();
            ret.put("utteranceId", utteranceId);
            call.resolve(ret);
        } catch (Exception ex) {
            call.reject("Android TTS playback failed: " + ex.getMessage());
        }
    }

    @PluginMethod
    public void stopSpeaking(PluginCall call) {
        if (textToSpeech != null) {
            textToSpeech.stop();
        }
        call.resolve();
    }

    @PluginMethod
    public void setSystemBarsTheme(PluginCall call) {
        final String backgroundColor = call.getString("backgroundColor", "#0B1120");
        final boolean isDarkTheme = call.getBoolean("isDarkTheme", true);
        if (getActivity() instanceof MainActivity) {
            ((MainActivity) getActivity()).applySystemBarTheme(backgroundColor, isDarkTheme);
        }
        call.resolve();
    }

    @PluginMethod
    public void consumePendingShare(PluginCall call) {
        JSObject ret = new JSObject();
        if (getActivity() instanceof MainActivity) {
            JSObject pending = ((MainActivity) getActivity()).consumePendingSharePayload();
            if (pending != null) {
                ret.put("hasShare", true);
                ret.put("text", pending.getString("text", ""));
                ret.put("subject", pending.getString("subject", ""));
                call.resolve(ret);
                return;
            }
        }
        ret.put("hasShare", false);
        call.resolve(ret);
    }

    @PluginMethod
    public void consumePendingDeepLink(PluginCall call) {
        JSObject ret = new JSObject();
        if (getActivity() instanceof MainActivity) {
            String url = ((MainActivity) getActivity()).consumePendingDeepLinkUrl();
            if (url != null && !url.isEmpty()) {
                ret.put("url", url);
            }
        }
        call.resolve(ret);
    }

    @PluginMethod
    public void consumePendingWidgetChecklistActions(PluginCall call) {
        Context context = getContext();
        JSObject ret = new JSObject();
        ret.put("actionsJson", context != null ? BeliverWidgetDataHelper.consumePendingActionsJson(context) : "[]");
        call.resolve(ret);
    }

    @PluginMethod
    public void acknowledgeWidgetChecklistAction(PluginCall call) {
        Context context = getContext();
        String actionId = call.getString("actionId", "");
        boolean acknowledged = false;
        if (context != null && actionId != null && !actionId.isEmpty()) {
            BeliverWidgetDataHelper.acknowledgePendingAction(context, actionId);
            acknowledged = true;
        }
        JSObject ret = new JSObject();
        ret.put("acknowledged", acknowledged);
        call.resolve(ret);
    }

    @PluginMethod
    public void syncCustomReminders(PluginCall call) {
        Context context = getContext();
        if (context == null) {
            JSObject ret = new JSObject();
            ret.put("synced", false);
            call.resolve(ret);
            return;
        }
        boolean enabled = call.getBoolean("remindersEnabled", true);
        String customRemindersJson = call.getString("customRemindersJson", "[]");
        SharedPreferences prefs = context.getSharedPreferences(BeliverWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE);
        prefs.edit()
                .putBoolean("remindersEnabled", enabled)
                .putString(BeliverDailyBriefReceiver.KEY_CUSTOM_REMINDERS_JSON, customRemindersJson != null ? customRemindersJson : "[]")
                .commit();
        BeliverDailyBriefReceiver.rescheduleFromPrefs(context);
        JSObject ret = new JSObject();
        ret.put("synced", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void updateWidgetData(PluginCall call) {
        Context context = getContext();
        if (context == null) {
            call.resolve();
            return;
        }
        String examTitle = call.getString("examTitle", null);
        if (examTitle == null || examTitle.trim().isEmpty()) {
            examTitle = call.getString("examName", "BELIVER Study Brief");
        }
        int countdownDays = call.getInt("countdownDays", -1);
        if (countdownDays < 0) {
            String countdownLabel = call.getString("countdownLabel", "");
            if (countdownLabel != null) {
                String digits = countdownLabel.replaceAll("[^0-9]", "");
                if (!digits.isEmpty()) {
                    try {
                        countdownDays = Integer.parseInt(digits);
                    } catch (NumberFormatException ignored) {
                        countdownDays = -1;
                    }
                }
            }
        }
        int dueRevisions = call.getInt("dueRevisions", 0);
        int dueTopics = call.getInt("dueTopics", 0);
        int freshTodayCount = call.getInt("freshTodayCount", 0);
        int revisionsTodayCount = call.getInt("revisionsTodayCount", 0);
        int overdueCount = call.getInt("overdueCount", 0);
        int totalTopicsCount = call.getInt("totalTopicsCount", 0);
        int completedTopicsCount = call.getInt("completedTopicsCount", 0);
        int streakDays = call.getInt("streakDays", 0);
        int focusMinutes = call.getInt("focusMinutes", 0);
        String examDateISO = call.getString("examDateISO", "");
        String updatedDateISO = call.getString("updatedDateISO", BeliverWidgetDataHelper.todayISO());
        String lastStudiedDateISO = call.getString("lastStudiedDateISO", null);
        int completionPct = call.getInt("completionPct", 0);
        float requiredDailyPace = call.getFloat("requiredDailyPace", 0f);
        int flashcardsDue = call.getInt("flashcardsDue", 0);
        String checklistItemsJson = call.getString("checklistItemsJson", null);
        String checklistLinesJson = call.getString("checklistLinesJson", null);
        String revisionQueueLinesJson = call.getString("revisionQueueLinesJson", null);
        String pinnedStickyText = call.getString("pinnedStickyText", null);
        String scheduledTopicsJson = call.getString("scheduledTopicsJson", null);
        String customRemindersJson = call.getString("customRemindersJson", null);

        SharedPreferences prefs = context.getSharedPreferences(BeliverWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE);
        SharedPreferences.Editor ed = prefs.edit()
                .putString("examTitle", examTitle)
                .putString("examDateISO", examDateISO != null ? examDateISO : "")
                .putString("updatedDateISO", updatedDateISO != null && !updatedDateISO.isEmpty() ? updatedDateISO : BeliverWidgetDataHelper.todayISO())
                .putInt("countdownDays", countdownDays)
                .putInt("dueRevisions", Math.max(0, dueRevisions))
                .putInt("dueTopics", Math.max(0, dueTopics))
                .putInt("freshTodayCount", Math.max(0, freshTodayCount))
                .putInt("revisionsTodayCount", Math.max(0, revisionsTodayCount))
                .putInt("overdueCount", Math.max(0, overdueCount))
                .putInt("totalTopicsCount", Math.max(0, totalTopicsCount))
                .putInt("completedTopicsCount", Math.max(0, completedTopicsCount))
                .putInt("streakDays", Math.max(0, streakDays))
                .putInt("focusMinutes", Math.max(0, focusMinutes))
                .putInt("completionPct", Math.max(0, Math.min(100, completionPct)))
                .putFloat("requiredDailyPace", Math.max(0f, requiredDailyPace))
                .putInt("flashcardsDue", Math.max(0, flashcardsDue));

        if (lastStudiedDateISO != null) {
            ed.putString("lastStudiedDateISO", lastStudiedDateISO);
        }
        if (checklistItemsJson != null) {
            ed.putString("checklistItemsJson", checklistItemsJson);
        }
        if (checklistLinesJson != null) {
            ed.putString("checklistLinesJson", checklistLinesJson);
        }
        if (revisionQueueLinesJson != null) {
            ed.putString("revisionQueueLinesJson", revisionQueueLinesJson);
        }
        if (pinnedStickyText != null) {
            ed.putString("pinnedStickyText", pinnedStickyText);
        }
        if (scheduledTopicsJson != null) {
            ed.putString("scheduledTopicsJson", scheduledTopicsJson);
        }
        if (customRemindersJson != null) {
            ed.putString(BeliverDailyBriefReceiver.KEY_CUSTOM_REMINDERS_JSON, customRemindersJson);
        }

        Boolean remindersEnabled = call.getBoolean("remindersEnabled", null);
        if (remindersEnabled != null) {
            ed.putBoolean("remindersEnabled", remindersEnabled);
            ed.putBoolean("morningEnabled", call.getBoolean("morningEnabled", true));
            ed.putBoolean("eveningEnabled", call.getBoolean("eveningEnabled", true));
            ed.putInt("morningHour", call.getInt("morningHour", 8));
            ed.putInt("morningMin", call.getInt("morningMin", 30));
            ed.putInt("eveningHour", call.getInt("eveningHour", 20));
            ed.putInt("eveningMin", call.getInt("eveningMin", 0));
        }

        ed.commit();

        BeliverWidgetDataHelper.refreshAllWidgets(context);

        if (remindersEnabled != null || customRemindersJson != null) {
            BeliverDailyBriefReceiver.rescheduleFromPrefs(context);
        }

        JSObject ret = new JSObject();
        ret.put("updated", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void requestPinAppWidget(PluginCall call) {
        Context context = getContext();
        JSObject ret = new JSObject();
        if (context == null) {
            ret.put("requested", false);
            ret.put("supported", false);
            call.resolve(ret);
            return;
        }

        String widgetKey = call.getString("widgetKey", "brief");
        Class<?> providerClass = BeliverWidgetProvider.class;
        if ("countdown".equals(widgetKey)) {
            providerClass = BeliverCountdownWidgetProvider.class;
        } else if ("checklist".equals(widgetKey)) {
            providerClass = BeliverChecklistWidgetProvider.class;
        } else if ("sticky".equals(widgetKey)) {
            providerClass = BeliverStickyNoteWidgetProvider.class;
        } else if ("revisions".equals(widgetKey)) {
            providerClass = BeliverRevisionQueueWidgetProvider.class;
        } else if ("streak".equals(widgetKey)) {
            providerClass = BeliverStreakFocusWidgetProvider.class;
        }

        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            ret.put("requested", false);
            ret.put("supported", false);
            call.resolve(ret);
            return;
        }

        try {
            AppWidgetManager appWidgetManager = AppWidgetManager.getInstance(context);
            if (appWidgetManager == null || !appWidgetManager.isRequestPinAppWidgetSupported()) {
                ret.put("requested", false);
                ret.put("supported", false);
                call.resolve(ret);
                return;
            }
            ComponentName provider = new ComponentName(context, providerClass);
            boolean requested = appWidgetManager.requestPinAppWidget(provider, null, null);
            ret.put("requested", requested);
            ret.put("supported", true);
            call.resolve(ret);
        } catch (Exception ex) {
            ret.put("requested", false);
            ret.put("supported", false);
            call.resolve(ret);
        }
    }

    @PluginMethod
    public void showRichStudyNotification(PluginCall call) {
        Context context = getContext();
        if (context == null) {
            JSObject ret = new JSObject();
            ret.put("posted", false);
            call.resolve(ret);
            return;
        }
        try {
            final String channelId = "beliver_study_brief";
            NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
            if (manager == null) {
                JSObject ret = new JSObject();
                ret.put("posted", false);
                call.resolve(ret);
                return;
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                NotificationChannel channel = new NotificationChannel(
                        channelId,
                        "Daily Study Brief & Revisions",
                        NotificationManager.IMPORTANCE_DEFAULT
                );
                channel.setDescription("Actionable daily revision topics, planned chapters, and evening check-ins");
                manager.createNotificationChannel(channel);
            }

            int notifId = call.getInt("id", 7109);
            String title = call.getString("title", "Today's Study Plan");
            String body = call.getString("body", "Open BELIVER to review today's study tasks.");
            String largeBody = call.getString("largeBody", body);
            String summaryText = call.getString("summaryText", "BELIVER Study");
            String route = call.getString("route", "beliver://brief");
            JSArray lines = call.getArray("lines");

            Intent launchIntent = new Intent(context, MainActivity.class);
            launchIntent.setAction(Intent.ACTION_VIEW);
            launchIntent.setData(Uri.parse(route != null && !route.isEmpty() ? route : "beliver://brief"));
            launchIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            int flags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                flags |= PendingIntent.FLAG_IMMUTABLE;
            }
            PendingIntent pendingIntent = PendingIntent.getActivity(context, notifId, launchIntent, flags);

            int smallIconRes = context.getResources().getIdentifier("ic_stat_beliver", "drawable", context.getPackageName());
            if (smallIconRes == 0) {
                smallIconRes = context.getApplicationInfo().icon;
            }

            NotificationCompat.Builder builder = new NotificationCompat.Builder(context, channelId)
                    .setSmallIcon(smallIconRes)
                    .setColor(Color.parseColor("#4F46E5"))
                    .setContentTitle(title)
                    .setContentText(body)
                    .setSubText(summaryText)
                    .setAutoCancel(true)
                    .setPriority(NotificationCompat.PRIORITY_DEFAULT)
                    .setContentIntent(pendingIntent);

            if (lines != null && lines.length() > 0) {
                NotificationCompat.InboxStyle inboxStyle = new NotificationCompat.InboxStyle()
                        .setBigContentTitle(title)
                        .setSummaryText(summaryText);
                for (int i = 0; i < Math.min(lines.length(), 6); i++) {
                    String line = lines.optString(i, "");
                    if (line != null && !line.trim().isEmpty()) {
                        inboxStyle.addLine(line.trim());
                    }
                }
                builder.setStyle(inboxStyle);
            } else if (largeBody != null && !largeBody.trim().isEmpty()) {
                builder.setStyle(new NotificationCompat.BigTextStyle()
                        .setBigContentTitle(title)
                        .setSummaryText(summaryText)
                        .bigText(largeBody));
            }

            manager.notify(notifId, builder.build());
            JSObject ret = new JSObject();
            ret.put("posted", true);
            call.resolve(ret);
        } catch (Exception ex) {
            JSObject ret = new JSObject();
            ret.put("posted", false);
            call.resolve(ret);
        }
    }

    @PluginMethod
    public void isDeviceLockAvailable(PluginCall call) {
        boolean available = false;
        if (getActivity() instanceof MainActivity) {
            available = ((MainActivity) getActivity()).isDeviceLockSecure();
        }
        JSObject ret = new JSObject();
        ret.put("available", available);
        call.resolve(ret);
    }

    @PluginMethod
    public void authenticateDeviceLock(PluginCall call) {
        if (!(getActivity() instanceof MainActivity)) {
            JSObject ret = new JSObject();
            ret.put("authenticated", false);
            ret.put("reason", "unsupported");
            call.resolve(ret);
            return;
        }
        final String title = call.getString("title", "Unlock BELIVER");
        final String description = call.getString("description", "Verify with Fingerprint, Face, or Device PIN");
        ((MainActivity) getActivity()).requestDeviceAuthentication(title, description, (authenticated, reason) -> {
            JSObject ret = new JSObject();
            ret.put("authenticated", authenticated);
            ret.put("reason", reason);
            call.resolve(ret);
        });
    }

    /**
     * Captures the exact on-screen hardware-composited pixels inside a CSS slot rect
     * (used by BELIVER's Built-in App YouTube Player to capture real live playing frames).
     */
    @PluginMethod
    public void captureScreenRegion(PluginCall call) {
        final double xCss = call.getDouble("x", 0.0);
        final double yCss = call.getDouble("y", 0.0);
        final double wCss = call.getDouble("width", 0.0);
        final double hCss = call.getDouble("height", 0.0);
        final double viewportW = call.getDouble("viewportWidth", 0.0);
        final double viewportH = call.getDouble("viewportHeight", 0.0);
        final int maxWidth = Math.max(240, Math.min(1280, call.getInt("maxWidth", 860)));
        final int quality = Math.max(60, Math.min(95, call.getInt("quality", 88)));

        Activity activity = getActivity();
        if (activity == null || wCss < 16 || hCss < 16) {
            JSObject ret = new JSObject();
            ret.put("ok", false);
            call.resolve(ret);
            return;
        }

        activity.runOnUiThread(() -> {
            try {
                Window window = activity.getWindow();
                View decorView = window != null ? window.getDecorView() : null;
                if (window == null || decorView == null || decorView.getWidth() <= 0 || decorView.getHeight() <= 0) {
                    JSObject ret = new JSObject();
                    ret.put("ok", false);
                    call.resolve(ret);
                    return;
                }

                DisplayMetrics metrics = activity.getResources().getDisplayMetrics();
                float density = metrics != null ? metrics.density : 1f;
                int offsetX = 0;
                int offsetY = 0;
                float scaleX = density;
                float scaleY = density;

                WebView capWebView = this.bridge != null ? this.bridge.getWebView() : null;
                if (capWebView != null && capWebView.getWidth() > 0 && capWebView.getHeight() > 0) {
                    int[] webLoc = new int[2];
                    capWebView.getLocationInWindow(webLoc);
                    offsetX = webLoc[0];
                    offsetY = webLoc[1];
                    if (viewportW > 32 && viewportH > 32) {
                        scaleX = (float) (capWebView.getWidth() / viewportW);
                        scaleY = (float) (capWebView.getHeight() / viewportH);
                    }
                }

                int winW = decorView.getWidth();
                int winH = decorView.getHeight();
                int left = Math.max(0, Math.min(winW - 16, offsetX + Math.round((float) (xCss * scaleX))));
                int top = Math.max(0, Math.min(winH - 16, offsetY + Math.round((float) (yCss * scaleY))));
                int right = Math.max(left + 16, Math.min(winW, offsetX + Math.round((float) ((xCss + wCss) * scaleX))));
                int bottom = Math.max(top + 16, Math.min(winH, offsetY + Math.round((float) ((yCss + hCss) * scaleY))));
                int srcW = right - left;
                int srcH = bottom - top;

                if (srcW < 16 || srcH < 16) {
                    JSObject ret = new JSObject();
                    ret.put("ok", false);
                    call.resolve(ret);
                    return;
                }

                int outW = Math.min(maxWidth, srcW);
                int outH = Math.max(90, Math.round((outW * (float) srcH) / Math.max(1f, (float) srcW)));
                final Bitmap destBitmap = Bitmap.createBitmap(outW, outH, Bitmap.Config.ARGB_8888);

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    Rect srcRect = new Rect(left, top, right, bottom);
                    HandlerThread copyThread = new HandlerThread("BeliverPixelCopy");
                    copyThread.start();
                    Handler copyHandler = new Handler(copyThread.getLooper());
                    try {
                        PixelCopy.request(window, srcRect, destBitmap, copyResult -> {
                            try {
                                if (copyResult == PixelCopy.SUCCESS && !isBitmapLikelyBlank(destBitmap)) {
                                    ByteArrayOutputStream baos = new ByteArrayOutputStream();
                                    destBitmap.compress(Bitmap.CompressFormat.JPEG, quality, baos);
                                    String b64 = Base64.encodeToString(baos.toByteArray(), Base64.NO_WRAP);
                                    JSObject ret = new JSObject();
                                    ret.put("ok", true);
                                    ret.put("source", "native_pixelcopy");
                                    ret.put("width", outW);
                                    ret.put("height", outH);
                                    ret.put("dataUrl", "data:image/jpeg;base64," + b64);
                                    call.resolve(ret);
                                } else {
                                    JSObject ret = new JSObject();
                                    ret.put("ok", false);
                                    ret.put("reason", copyResult == PixelCopy.SUCCESS ? "blank_surface" : "pixelcopy_failed");
                                    call.resolve(ret);
                                }
                            } catch (Exception ex) {
                                JSObject ret = new JSObject();
                                ret.put("ok", false);
                                call.resolve(ret);
                            } finally {
                                destBitmap.recycle();
                                copyThread.quitSafely();
                            }
                        }, copyHandler);
                    } catch (IllegalArgumentException surfaceEx) {
                        destBitmap.recycle();
                        copyThread.quitSafely();
                        JSObject ret = new JSObject();
                        ret.put("ok", false);
                        ret.put("reason", "window_unattached");
                        call.resolve(ret);
                    }
                } else {
                    Bitmap full = Bitmap.createBitmap(winW, winH, Bitmap.Config.ARGB_8888);
                    Canvas fullCanvas = new Canvas(full);
                    decorView.draw(fullCanvas);
                    Canvas outCanvas = new Canvas(destBitmap);
                    outCanvas.drawBitmap(full, new Rect(left, top, right, bottom), new Rect(0, 0, outW, outH), null);
                    full.recycle();
                    boolean blank = isBitmapLikelyBlank(destBitmap);
                    if (blank) {
                        destBitmap.recycle();
                        JSObject ret = new JSObject();
                        ret.put("ok", false);
                        ret.put("reason", "blank_surface");
                        call.resolve(ret);
                        return;
                    }
                    ByteArrayOutputStream baos = new ByteArrayOutputStream();
                    destBitmap.compress(Bitmap.CompressFormat.JPEG, quality, baos);
                    destBitmap.recycle();
                    String b64 = Base64.encodeToString(baos.toByteArray(), Base64.NO_WRAP);
                    JSObject ret = new JSObject();
                    ret.put("ok", true);
                    ret.put("source", "native_viewcopy");
                    ret.put("width", outW);
                    ret.put("height", outH);
                    ret.put("dataUrl", "data:image/jpeg;base64," + b64);
                    call.resolve(ret);
                }
            } catch (Exception ex) {
                JSObject ret = new JSObject();
                ret.put("ok", false);
                call.resolve(ret);
            }
        });
    }

    private static boolean isBitmapLikelyBlank(Bitmap bmp) {
        if (bmp == null || bmp.isRecycled()) return true;
        int w = bmp.getWidth();
        int h = bmp.getHeight();
        if (w < 8 || h < 8) return true;

        int cols = Math.min(16, w);
        int rows = Math.min(12, h);
        int marginX = Math.max(2, (int) Math.floor(w * 0.04));
        int marginY = Math.max(2, (int) Math.floor(h * 0.04));
        int spanX = Math.max(1, w - marginX * 2 - 1);
        int spanY = Math.max(1, h - marginY * 2 - 1);

        int n = cols * rows;
        double[] lumas = new double[n];
        double minLum = 255.0;
        double maxLum = 0.0;
        double sumLum = 0.0;
        int idx = 0;

        for (int r = 0; r < rows; r++) {
            int py = marginY + Math.round((r / (float) Math.max(1, rows - 1)) * spanY);
            for (int c = 0; c < cols; c++) {
                int px = marginX + Math.round((c / (float) Math.max(1, cols - 1)) * spanX);
                int pixel = bmp.getPixel(px, py);
                int red = (pixel >> 16) & 0xff;
                int green = (pixel >> 8) & 0xff;
                int blue = pixel & 0xff;
                double luma = 0.2126 * red + 0.7152 * green + 0.0722 * blue;
                lumas[idx++] = luma;
                sumLum += luma;
                if (luma < minLum) minLum = luma;
                if (luma > maxLum) maxLum = luma;
            }
        }

        double meanLum = sumLum / n;
        double sqDiff = 0.0;
        for (int i = 0; i < n; i++) {
            double d = lumas[i] - meanLum;
            sqDiff += d * d;
        }
        double stdDev = Math.sqrt(sqDiff / n);
        double range = maxLum - minLum;

        if (maxLum < 14.0 && stdDev < 4.5) return true;
        if (range < 10.0 && stdDev < 3.2) return true;
        if (range < 16.0 && stdDev < 2.2) return true;
        return false;
    }

    @Override
    protected void handleOnDestroy() {
        if (textToSpeech != null) {
            textToSpeech.stop();
            textToSpeech.shutdown();
            textToSpeech = null;
            ttsReady = false;
        }
        activePrintWebView = null;
        super.handleOnDestroy();
    }
}
