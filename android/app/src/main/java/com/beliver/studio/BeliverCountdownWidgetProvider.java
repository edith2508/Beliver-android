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

public class BeliverCountdownWidgetProvider extends AppWidgetProvider {
    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        for (int appWidgetId : appWidgetIds) {
            updateSingleWidget(context, appWidgetManager, appWidgetId);
        }
    }

    public static void refreshAllWidgets(Context context) {
        if (context == null) return;
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        ComponentName componentName = new ComponentName(context, BeliverCountdownWidgetProvider.class);
        int[] ids = manager.getAppWidgetIds(componentName);
        if (ids != null && ids.length > 0) {
            for (int id : ids) {
                updateSingleWidget(context, manager, id);
            }
        }
    }

    private static void updateSingleWidget(Context context, AppWidgetManager manager, int appWidgetId) {
        SharedPreferences prefs = context.getSharedPreferences(BeliverWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE);
        String examTitle = prefs.getString("examTitle", "BELIVER Study Brief");
        int countdownDays = prefs.getInt("countdownDays", -1);
        int completionPct = prefs.getInt("completionPct", 0);
        float requiredDailyPace = prefs.getFloat("requiredDailyPace", 0f);

        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_beliver_countdown);
        views.setTextViewText(
                R.id.widget_cd_days,
                countdownDays >= 0 ? (countdownDays + "d") : "Ready"
        );
        views.setTextViewText(
                R.id.widget_cd_exam,
                examTitle != null && !examTitle.isEmpty() ? examTitle : "Set Exam Target"
        );
        views.setTextViewText(
                R.id.widget_cd_meta,
                completionPct + "% done · " + String.format(java.util.Locale.US, "%.1fh/d pace", Math.max(0f, requiredDailyPace))
        );

        Intent launchIntent = new Intent(context, MainActivity.class);
        launchIntent.setAction(Intent.ACTION_VIEW);
        launchIntent.setData(Uri.parse("beliver://brief"));
        launchIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        PendingIntent pendingIntent = PendingIntent.getActivity(context, 402, launchIntent, flags);
        views.setOnClickPendingIntent(R.id.widget_countdown_root, pendingIntent);

        manager.updateAppWidget(appWidgetId, views);
    }
}
