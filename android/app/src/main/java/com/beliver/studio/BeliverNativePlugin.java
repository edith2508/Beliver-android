package com.beliver.studio;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;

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
    public void updateWidgetData(PluginCall call) {
        Context context = getContext();
        if (context == null) {
            call.resolve();
            return;
        }
        String examTitle = call.getString("examTitle", "BELIVER Study Brief");
        int countdownDays = call.getInt("countdownDays", -1);
        int dueRevisions = call.getInt("dueRevisions", 0);
        int dueTopics = call.getInt("dueTopics", 0);
        int streakDays = call.getInt("streakDays", 0);
        int focusMinutes = call.getInt("focusMinutes", 0);

        SharedPreferences prefs = context.getSharedPreferences(BeliverWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE);
        prefs.edit()
                .putString("examTitle", examTitle)
                .putInt("countdownDays", countdownDays)
                .putInt("dueRevisions", dueRevisions)
                .putInt("dueTopics", dueTopics)
                .putInt("streakDays", streakDays)
                .putInt("focusMinutes", focusMinutes)
                .apply();

        BeliverWidgetProvider.refreshAllWidgets(context);
        call.resolve();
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
