package com.beliver.studio;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.widget.RemoteViews;

public class BeliverWidgetProvider extends AppWidgetProvider {
    public static final String PREFS_NAME = "beliver_widget_prefs";

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        for (int appWidgetId : appWidgetIds) {
            updateSingleWidget(context, appWidgetManager, appWidgetId);
        }
    }

    public static void refreshAllWidgets(Context context) {
        if (context == null) return;
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        ComponentName componentName = new ComponentName(context, BeliverWidgetProvider.class);
        int[] ids = manager.getAppWidgetIds(componentName);
        if (ids != null && ids.length > 0) {
            for (int id : ids) {
                updateSingleWidget(context, manager, id);
            }
        }
    }

    private static void updateSingleWidget(Context context, AppWidgetManager manager, int appWidgetId) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        String examTitle = prefs.getString("examTitle", "BELIVER Study Brief");
        int countdownDays = prefs.getInt("countdownDays", -1);
        int dueRevisions = prefs.getInt("dueRevisions", 0);
        int dueTopics = prefs.getInt("dueTopics", 0);
        int streakDays = prefs.getInt("streakDays", 0);
        int focusMinutes = prefs.getInt("focusMinutes", 0);

        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_beliver_study);
        views.setTextViewText(R.id.widget_title, examTitle != null && !examTitle.isEmpty() ? examTitle : "BELIVER Study Brief");
        views.setTextViewText(
                R.id.widget_subtitle,
                dueRevisions > 0
                        ? dueRevisions + " revision" + (dueRevisions == 1 ? "" : "s") + " waiting today"
                        : "All revisions clear · Tap to study"
        );
        views.setTextViewText(
                R.id.widget_countdown,
                countdownDays >= 0 ? (countdownDays + "d left") : "Ready"
        );
        views.setTextViewText(R.id.widget_due_revisions, String.valueOf(Math.max(0, dueRevisions)));
        views.setTextViewText(R.id.widget_due_topics, String.valueOf(Math.max(0, dueTopics)));
        views.setTextViewText(R.id.widget_streak, Math.max(0, streakDays) + "d");
        views.setTextViewText(R.id.widget_focus, Math.max(0, focusMinutes) + "m");

        Intent launchIntent = new Intent(context, MainActivity.class);
        launchIntent.setAction(Intent.ACTION_VIEW);
        launchIntent.setData(Uri.parse("beliver://brief"));
        launchIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);

        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        PendingIntent pendingIntent = PendingIntent.getActivity(context, 401, launchIntent, flags);
        views.setOnClickPendingIntent(R.id.widget_root, pendingIntent);

        manager.updateAppWidget(appWidgetId, views);
    }
}
