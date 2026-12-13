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

public class BeliverChecklistWidgetProvider extends AppWidgetProvider {
    public static final String ACTION_TOGGLE_CHECKLIST_ITEM = "com.beliver.studio.ACTION_TOGGLE_CHECKLIST_ITEM";
    public static final String EXTRA_ITEM_ID = "extra_item_id";
    public static final String EXTRA_ITEM_KIND = "extra_item_kind";
    public static final String EXTRA_TOPIC_ID = "extra_topic_id";
    public static final String EXTRA_CUSTOM_ID = "extra_custom_id";

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        if (context == null || intent == null) return;
        if (ACTION_TOGGLE_CHECKLIST_ITEM.equals(intent.getAction())) {
            String itemId = intent.getStringExtra(EXTRA_ITEM_ID);
            String kind = intent.getStringExtra(EXTRA_ITEM_KIND);
            String topicId = intent.getStringExtra(EXTRA_TOPIC_ID);
            String customId = intent.getStringExtra(EXTRA_CUSTOM_ID);
            BeliverWidgetDataHelper.toggleChecklistItemFromWidget(context, itemId, kind, topicId, customId);
        }
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        for (int appWidgetId : appWidgetIds) {
            updateSingleWidget(context, appWidgetManager, appWidgetId);
        }
        if (appWidgetIds != null && appWidgetIds.length > 0) {
            appWidgetManager.notifyAppWidgetViewDataChanged(appWidgetIds, R.id.widget_chk_list);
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
            manager.notifyAppWidgetViewDataChanged(ids, R.id.widget_chk_list);
        }
    }

    private static void updateSingleWidget(Context context, AppWidgetManager manager, int appWidgetId) {
        BeliverWidgetDataHelper.LiveWidgetState live = BeliverWidgetDataHelper.computeLiveState(context);
        int totalItems = live.allChecklistItems.size();
        int doneItems = live.getChecklistDoneCount();

        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_beliver_checklist);
        String badgeText = totalItems > 0
                ? (doneItems + "/" + totalItems + " done")
                : "Clear";
        views.setTextViewText(R.id.widget_chk_badge, badgeText);

        // Bind scrollable ListView adapter backed by BeliverChecklistWidgetService
        Intent serviceIntent = new Intent(context, BeliverChecklistWidgetService.class);
        serviceIntent.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId);
        serviceIntent.setData(Uri.parse(serviceIntent.toUri(Intent.URI_INTENT_SCHEME)));
        views.setRemoteAdapter(R.id.widget_chk_list, serviceIntent);
        views.setEmptyView(R.id.widget_chk_list, R.id.widget_chk_empty);

        // PendingIntent template for interactive row checkmarks (must be MUTABLE on Android 12+ so fillInIntent merges!)
        Intent toggleIntent = new Intent(context, BeliverChecklistWidgetProvider.class);
        toggleIntent.setAction(ACTION_TOGGLE_CHECKLIST_ITEM);
        toggleIntent.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId);
        int toggleFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            toggleFlags |= PendingIntent.FLAG_MUTABLE;
        }
        PendingIntent togglePendingIntent = PendingIntent.getBroadcast(
                context,
                430 + appWidgetId,
                toggleIntent,
                toggleFlags
        );
        views.setPendingIntentTemplate(R.id.widget_chk_list, togglePendingIntent);

        // Header tap opens Today's Brief inside BELIVER
        Intent launchIntent = new Intent(context, MainActivity.class);
        launchIntent.setAction(Intent.ACTION_VIEW);
        launchIntent.setData(Uri.parse("beliver://brief"));
        launchIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int launchFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            launchFlags |= PendingIntent.FLAG_IMMUTABLE;
        }
        PendingIntent openAppIntent = PendingIntent.getActivity(context, 403, launchIntent, launchFlags);
        views.setOnClickPendingIntent(R.id.widget_chk_header, openAppIntent);
        views.setOnClickPendingIntent(R.id.widget_chk_empty, openAppIntent);

        manager.updateAppWidget(appWidgetId, views);
    }
}
