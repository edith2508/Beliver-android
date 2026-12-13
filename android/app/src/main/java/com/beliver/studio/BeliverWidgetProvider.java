package com.beliver.studio;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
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
        BeliverWidgetDataHelper.LiveWidgetState live = BeliverWidgetDataHelper.computeLiveState(context);

        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_beliver_study);
        views.setTextViewText(R.id.widget_title, live.examTitle);

        String subtitle;
        if (live.freshTodayCount > 0 || live.revisionsTodayCount > 0 || live.overdueCount > 0) {
            subtitle = live.freshTodayCount + " fresh · "
                    + live.revisionsTodayCount + " rev · "
                    + live.overdueCount + " dues";
        } else {
            subtitle = "All caught up for today · " + live.completionPct + "% syllabus done";
        }
        views.setTextViewText(R.id.widget_subtitle, subtitle);
        views.setTextViewText(
                R.id.widget_countdown,
                live.countdownDays >= 0 ? (live.countdownDays + "d left") : "Set date"
        );
        views.setTextViewText(R.id.widget_due_revisions, String.valueOf(Math.max(0, live.dueRevisions)));
        views.setTextViewText(R.id.widget_due_topics, String.valueOf(Math.max(0, live.dueTopics)));
        views.setTextViewText(R.id.widget_streak, Math.max(0, live.streakDays) + "d");
        views.setTextViewText(R.id.widget_focus, Math.max(0, live.focusMinutes) + "m");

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
