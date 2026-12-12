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

import org.json.JSONArray;

public class BeliverChecklistWidgetProvider extends AppWidgetProvider {
    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        for (int appWidgetId : appWidgetIds) {
            updateSingleWidget(context, appWidgetManager, appWidgetId);
        }
    }

    public static void refreshAllWidgets(Context context) {
        if (context == null) return;
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        ComponentName componentName = new ComponentName(context, BeliverChecklistWidgetProvider.class);
        int[] ids = manager.getAppWidgetIds(componentName);
        if (ids != null && ids.length > 0) {
            for (int id : ids) {
                updateSingleWidget(context, manager, id);
            }
        }
    }

    private static void updateSingleWidget(Context context, AppWidgetManager manager, int appWidgetId) {
        SharedPreferences prefs = context.getSharedPreferences(BeliverWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE);
        int dueRevisions = prefs.getInt("dueRevisions", 0);
        int dueTopics = prefs.getInt("dueTopics", 0);
        String rawLines = prefs.getString("checklistLinesJson", "[]");

        String[] lines = new String[]{"", "", "", ""};
        int count = 0;
        try {
            JSONArray arr = new JSONArray(rawLines);
            for (int i = 0; i < Math.min(arr.length(), 4); i++) {
                lines[i] = arr.optString(i, "");
                if (!lines[i].isEmpty()) count++;
            }
        } catch (Exception ignored) {
        }

        if (count == 0) {
            lines[0] = "All scheduled tasks clear · Tap to plan";
        }

        int totalDue = Math.max(0, dueRevisions) + Math.max(0, dueTopics);
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_beliver_checklist);
        views.setTextViewText(R.id.widget_chk_badge, totalDue > 0 ? (totalDue + " due") : "Clear");
        views.setTextViewText(R.id.widget_chk_line1, lines[0]);
        views.setTextViewText(R.id.widget_chk_line2, lines[1]);
        views.setTextViewText(R.id.widget_chk_line3, lines[2]);
        views.setTextViewText(R.id.widget_chk_line4, lines[3]);

        Intent launchIntent = new Intent(context, MainActivity.class);
        launchIntent.setAction(Intent.ACTION_VIEW);
        launchIntent.setData(Uri.parse("beliver://brief"));
        launchIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        PendingIntent pendingIntent = PendingIntent.getActivity(context, 403, launchIntent, flags);
        views.setOnClickPendingIntent(R.id.widget_checklist_root, pendingIntent);

        manager.updateAppWidget(appWidgetId, views);
    }
}
