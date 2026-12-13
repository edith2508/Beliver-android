package com.beliver.studio;

import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;

import androidx.core.app.NotificationCompat;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;

/**
 * Bulletproof native Android scheduler & broadcast receiver for BELIVER Study Studio:
 * - Self-rescheduling Morning & Evening actionable Study Brief notifications
 * - Silent 00:02 AM Midnight Widget Rollover (zero stale checklists/focus minutes even offline)
 * - Indefinitely self-rescheduling Custom Recurring Reminders (once, daily, weekdays, weekly)
 *   with zero 7-day/48-slot expiration cliff
 * - Interactive notification actions: Snooze 15m & Mark Done
 * - Full survival across device reboots, app updates, clock edits, and timezone changes
 */
public class BeliverDailyBriefReceiver extends BroadcastReceiver {
    public static final String ACTION_DAILY_BRIEF = "com.beliver.studio.ACTION_DAILY_STUDY_BRIEF";
    public static final String ACTION_CUSTOM_REMINDER = "com.beliver.studio.ACTION_CUSTOM_REMINDER";
    public static final String ACTION_REMINDER_SNOOZE = "com.beliver.studio.ACTION_REMINDER_SNOOZE";
    public static final String ACTION_REMINDER_MARK_DONE = "com.beliver.studio.ACTION_REMINDER_MARK_DONE";

    public static final String EXTRA_SLOT = "slot";
    public static final String EXTRA_REMINDER_ID = "reminder_id";
    public static final String EXTRA_REMINDER_TITLE = "reminder_title";
    public static final String EXTRA_REMINDER_BODY = "reminder_body";
    public static final String EXTRA_REMINDER_CATEGORY = "reminder_category";
    public static final String EXTRA_REMINDER_RECURRENCE = "reminder_recurrence";
    public static final String EXTRA_NOTIF_ID = "notif_id";
    public static final String EXTRA_SNOOZE_MINUTES = "snooze_minutes";

    public static final String SLOT_MORNING = "morning";
    public static final String SLOT_EVENING = "evening";
    public static final String SLOT_MIDNIGHT = "midnight";

    private static final int REQ_MORNING = 7301;
    private static final int REQ_EVENING = 7302;
    private static final int REQ_MIDNIGHT = 7303;
    private static final int REQ_CUSTOM_BASE = 7400;
    private static final int REQ_SNOOZE_BASE = 7600;
    private static final int MAX_CUSTOM_REMINDERS = 64;

    private static final String CHANNEL_ID = "beliver_study_brief";
    public static final String KEY_CUSTOM_REMINDERS_JSON = "customRemindersJson";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (context == null || intent == null) return;
        String action = intent.getAction();

        if (Intent.ACTION_BOOT_COMPLETED.equals(action)
                || Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)
                || Intent.ACTION_TIME_CHANGED.equals(action)
                || Intent.ACTION_TIMEZONE_CHANGED.equals(action)
                || Intent.ACTION_DATE_CHANGED.equals(action)) {
            rescheduleFromPrefs(context);
            persistRecomputedWidgets(context);
            return;
        }

        if (ACTION_REMINDER_SNOOZE.equals(action)) {
            handleReminderSnooze(context, intent);
            return;
        }

        if (ACTION_REMINDER_MARK_DONE.equals(action)) {
            handleReminderMarkDone(context, intent);
            return;
        }

        if (ACTION_CUSTOM_REMINDER.equals(action)) {
            handleCustomReminderTrigger(context, intent);
            // Always schedule the next recurrence immediately so schedules never expire!
            rescheduleCustomRemindersFromPrefs(context);
            return;
        }

        String slot = intent.getStringExtra(EXTRA_SLOT);
        if (slot == null) slot = SLOT_MORNING;

        if (SLOT_MIDNIGHT.equals(slot)) {
            persistRecomputedWidgets(context);
            rescheduleFromPrefs(context);
            return;
        }

        recomputeAndPostNotification(context, slot);
        rescheduleFromPrefs(context);
    }

    public static void rescheduleFromPrefs(Context context) {
        if (context == null) return;
        SharedPreferences prefs = context.getSharedPreferences(BeliverWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE);
        boolean enabled = prefs.getBoolean("remindersEnabled", true);
        boolean morningEnabled = prefs.getBoolean("morningEnabled", true);
        boolean eveningEnabled = prefs.getBoolean("eveningEnabled", true);
        int morningHour = prefs.getInt("morningHour", 8);
        int morningMin = prefs.getInt("morningMin", 30);
        int eveningHour = prefs.getInt("eveningHour", 20);
        int eveningMin = prefs.getInt("eveningMin", 0);

        if (!enabled || !morningEnabled) {
            cancelSlot(context, SLOT_MORNING, REQ_MORNING);
        } else {
            scheduleSlot(context, SLOT_MORNING, REQ_MORNING, morningHour, morningMin);
        }

        if (!enabled || !eveningEnabled) {
            cancelSlot(context, SLOT_EVENING, REQ_EVENING);
        } else {
            scheduleSlot(context, SLOT_EVENING, REQ_EVENING, eveningHour, eveningMin);
        }

        // Always maintain silent 00:02 AM midnight rollover so all 6 widgets stay live across day boundaries
        scheduleSlot(context, SLOT_MIDNIGHT, REQ_MIDNIGHT, 0, 2);

        // Reschedule all native custom recurring reminders
        rescheduleCustomRemindersFromPrefs(context);
    }

    public static void rescheduleCustomRemindersFromPrefs(Context context) {
        if (context == null) return;
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;

        SharedPreferences prefs = context.getSharedPreferences(BeliverWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE);
        boolean globalEnabled = prefs.getBoolean("remindersEnabled", true);
        String raw = prefs.getString(KEY_CUSTOM_REMINDERS_JSON, "[]");

        // Cancel previous custom reminder alarm slots cleanly before rescheduling
        int prevCount = Math.min(MAX_CUSTOM_REMINDERS, Math.max(0, prefs.getInt("customRemindersScheduledCount", MAX_CUSTOM_REMINDERS)));
        for (int i = 0; i < Math.max(prevCount, 16); i++) {
            Intent cancelIntent = new Intent(context, BeliverDailyBriefReceiver.class);
            cancelIntent.setAction(ACTION_CUSTOM_REMINDER);
            int flags = PendingIntent.FLAG_NO_CREATE;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) flags |= PendingIntent.FLAG_IMMUTABLE;
            PendingIntent existing = PendingIntent.getBroadcast(context, REQ_CUSTOM_BASE + i, cancelIntent, flags);
            if (existing != null) {
                am.cancel(existing);
                existing.cancel();
            }
        }

        if (!globalEnabled || raw == null || !raw.trim().startsWith("[")) {
            prefs.edit().putInt("customRemindersScheduledCount", 0).apply();
            return;
        }

        int scheduled = 0;
        long nowMs = System.currentTimeMillis();
        try {
            JSONArray arr = new JSONArray(raw);
            int limit = Math.min(arr.length(), MAX_CUSTOM_REMINDERS);
            for (int i = 0; i < limit; i++) {
                JSONObject rem = arr.optJSONObject(i);
                if (rem == null || !rem.optBoolean("enabled", true)) continue;
                String id = rem.optString("id", "").trim();
                String title = rem.optString("title", "").trim();
                if (id.isEmpty() || title.isEmpty()) continue;

                long triggerAtMs = computeNextCustomReminderMillis(rem, nowMs);
                if (triggerAtMs <= nowMs) continue;

                String message = rem.optString("message", "").trim();
                String recurrence = rem.optString("recurrence", "daily");
                String category = rem.optString("category", "study");
                if (message.isEmpty()) {
                    message = "Scheduled " + recurrence + " study reminder";
                }

                Intent alarmIntent = new Intent(context, BeliverDailyBriefReceiver.class);
                alarmIntent.setAction(ACTION_CUSTOM_REMINDER);
                alarmIntent.putExtra(EXTRA_REMINDER_ID, id);
                alarmIntent.putExtra(EXTRA_REMINDER_TITLE, title);
                alarmIntent.putExtra(EXTRA_REMINDER_BODY, message);
                alarmIntent.putExtra(EXTRA_REMINDER_CATEGORY, category);
                alarmIntent.putExtra(EXTRA_REMINDER_RECURRENCE, recurrence);
                alarmIntent.putExtra(EXTRA_NOTIF_ID, REQ_CUSTOM_BASE + scheduled);

                int flags = PendingIntent.FLAG_UPDATE_CURRENT;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) flags |= PendingIntent.FLAG_IMMUTABLE;
                PendingIntent pi = PendingIntent.getBroadcast(context, REQ_CUSTOM_BASE + scheduled, alarmIntent, flags);
                scheduleWakeupAlarm(am, triggerAtMs, pi);
                scheduled++;
            }
        } catch (Exception ignored) {
        }

        prefs.edit().putInt("customRemindersScheduledCount", scheduled).apply();
    }

    private static long computeNextCustomReminderMillis(JSONObject rem, long nowMs) {
        long snoozedUntil = rem.optLong("snoozedUntilMs", 0L);
        if (snoozedUntil > nowMs + 5_000L) {
            return snoozedUntil;
        }

        String timeStr = rem.optString("time", "09:00").trim();
        int hour = 9;
        int minute = 0;
        String[] parts = timeStr.split(":");
        if (parts.length == 2) {
            try {
                int h = Integer.parseInt(parts[0].trim());
                int m = Integer.parseInt(parts[1].trim());
                if (h >= 0 && h <= 23 && m >= 0 && m <= 59) {
                    hour = h;
                    minute = m;
                }
            } catch (NumberFormatException ignored) {
            }
        }

        String recurrence = rem.optString("recurrence", "daily");
        if ("once".equals(recurrence)) {
            String dateStr = rem.optString("date", "").trim();
            if (dateStr.length() < 10) return -1L;
            try {
                SimpleDateFormat sdf = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
                Date parsed = sdf.parse(dateStr.substring(0, 10));
                if (parsed == null) return -1L;
                Calendar cal = Calendar.getInstance();
                cal.setTime(parsed);
                cal.set(Calendar.HOUR_OF_DAY, hour);
                cal.set(Calendar.MINUTE, minute);
                cal.set(Calendar.SECOND, 0);
                cal.set(Calendar.MILLISECOND, 0);
                long t = cal.getTimeInMillis();
                return t > nowMs + 5_000L ? t : -1L;
            } catch (Exception ignored) {
                return -1L;
            }
        }

        // Map JS day-of-week (0=Sun..6=Sat) into Java Calendar.DAY_OF_WEEK (1=Sun..7=Sat)
        Set<Integer> allowedCalDays = new HashSet<>();
        if ("daily".equals(recurrence)) {
            for (int d = Calendar.SUNDAY; d <= Calendar.SATURDAY; d++) allowedCalDays.add(d);
        } else if ("weekdays".equals(recurrence)) {
            allowedCalDays.add(Calendar.MONDAY);
            allowedCalDays.add(Calendar.TUESDAY);
            allowedCalDays.add(Calendar.WEDNESDAY);
            allowedCalDays.add(Calendar.THURSDAY);
            allowedCalDays.add(Calendar.FRIDAY);
        } else {
            JSONArray daysArr = rem.optJSONArray("daysOfWeek");
            if (daysArr != null && daysArr.length() > 0) {
                for (int i = 0; i < daysArr.length(); i++) {
                    int jsDay = daysArr.optInt(i, -1);
                    if (jsDay >= 0 && jsDay <= 6) {
                        allowedCalDays.add(jsDay + 1);
                    }
                }
            }
            if (allowedCalDays.isEmpty()) {
                allowedCalDays.add(Calendar.getInstance().get(Calendar.DAY_OF_WEEK));
            }
        }

        for (int offset = 0; offset <= 8; offset++) {
            Calendar cand = Calendar.getInstance();
            cand.setTimeInMillis(nowMs);
            cand.add(Calendar.DAY_OF_YEAR, offset);
            cand.set(Calendar.HOUR_OF_DAY, hour);
            cand.set(Calendar.MINUTE, minute);
            cand.set(Calendar.SECOND, 0);
            cand.set(Calendar.MILLISECOND, 0);
            if (!allowedCalDays.contains(cand.get(Calendar.DAY_OF_WEEK))) continue;
            if (cand.getTimeInMillis() > nowMs + 15_000L) {
                return cand.getTimeInMillis();
            }
        }
        return -1L;
    }

    private static void scheduleWakeupAlarm(AlarmManager am, long triggerAtMs, PendingIntent pi) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                if (am.canScheduleExactAlarms()) {
                    am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMs, pi);
                } else {
                    am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMs, pi);
                }
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMs, pi);
            } else {
                am.setExact(AlarmManager.RTC_WAKEUP, triggerAtMs, pi);
            }
        } catch (SecurityException se) {
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMs, pi);
                } else {
                    am.set(AlarmManager.RTC_WAKEUP, triggerAtMs, pi);
                }
            } catch (Exception ignored) {
            }
        } catch (Exception ignored) {
        }
    }

    private static void handleCustomReminderTrigger(Context context, Intent intent) {
        SharedPreferences prefs = context.getSharedPreferences(BeliverWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE);
        if (!prefs.getBoolean("remindersEnabled", true)) return;

        String remId = intent.getStringExtra(EXTRA_REMINDER_ID);
        String title = intent.getStringExtra(EXTRA_REMINDER_TITLE);
        String body = intent.getStringExtra(EXTRA_REMINDER_BODY);
        String category = intent.getStringExtra(EXTRA_REMINDER_CATEGORY);
        String recurrence = intent.getStringExtra(EXTRA_REMINDER_RECURRENCE);
        int notifId = intent.getIntExtra(EXTRA_NOTIF_ID, REQ_CUSTOM_BASE);

        if (title == null || title.trim().isEmpty()) title = "BELIVER Study Reminder";
        if (body == null || body.trim().isEmpty()) body = "Time for your scheduled study session.";

        // Clear any elapsed snooze and disable completed one-time reminders in stored JSON
        if (remId != null && !remId.isEmpty()) {
            updateReminderPostFireInPrefs(prefs, remId, "once".equals(recurrence));
        }

        try {
            NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
            if (manager == null) return;
            ensureNotificationChannel(manager);

            String route = "revision".equals(category)
                    ? "beliver://syllabus"
                    : ("exam".equals(category) ? "beliver://practice" : "beliver://brief");

            Intent launchIntent = new Intent(context, MainActivity.class);
            launchIntent.setAction(Intent.ACTION_VIEW);
            launchIntent.setData(Uri.parse(route));
            launchIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            int flags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) flags |= PendingIntent.FLAG_IMMUTABLE;
            PendingIntent openPi = PendingIntent.getActivity(context, notifId, launchIntent, flags);

            // Interactive action 1: Snooze 15 minutes
            Intent snoozeIntent = new Intent(context, BeliverDailyBriefReceiver.class);
            snoozeIntent.setAction(ACTION_REMINDER_SNOOZE);
            snoozeIntent.putExtra(EXTRA_REMINDER_ID, remId);
            snoozeIntent.putExtra(EXTRA_REMINDER_TITLE, title);
            snoozeIntent.putExtra(EXTRA_REMINDER_BODY, body);
            snoozeIntent.putExtra(EXTRA_REMINDER_CATEGORY, category);
            snoozeIntent.putExtra(EXTRA_NOTIF_ID, notifId);
            snoozeIntent.putExtra(EXTRA_SNOOZE_MINUTES, 15);
            PendingIntent snoozePi = PendingIntent.getBroadcast(context, notifId + 1000, snoozeIntent, flags);

            // Interactive action 2: Mark Done
            Intent doneIntent = new Intent(context, BeliverDailyBriefReceiver.class);
            doneIntent.setAction(ACTION_REMINDER_MARK_DONE);
            doneIntent.putExtra(EXTRA_REMINDER_ID, remId);
            doneIntent.putExtra(EXTRA_NOTIF_ID, notifId);
            PendingIntent donePi = PendingIntent.getBroadcast(context, notifId + 2000, doneIntent, flags);

            int smallIconRes = context.getResources().getIdentifier("ic_stat_beliver", "drawable", context.getPackageName());
            if (smallIconRes == 0) smallIconRes = context.getApplicationInfo().icon;

            NotificationCompat.Builder builder = new NotificationCompat.Builder(context, CHANNEL_ID)
                    .setSmallIcon(smallIconRes)
                    .setColor(Color.parseColor("#4F46E5"))
                    .setContentTitle(title)
                    .setContentText(body)
                    .setSubText("BELIVER Study Reminder")
                    .setAutoCancel(true)
                    .setPriority(NotificationCompat.PRIORITY_HIGH)
                    .setContentIntent(openPi)
                    .addAction(0, "Snooze 15m", snoozePi)
                    .addAction(0, "Mark Done", donePi);

            manager.notify(notifId, builder.build());
        } catch (Exception ignored) {
        }
    }

    private static void handleReminderSnooze(Context context, Intent intent) {
        int notifId = intent.getIntExtra(EXTRA_NOTIF_ID, REQ_CUSTOM_BASE);
        int snoozeMins = Math.max(5, Math.min(180, intent.getIntExtra(EXTRA_SNOOZE_MINUTES, 15)));
        String remId = intent.getStringExtra(EXTRA_REMINDER_ID);
        long snoozeTargetMs = System.currentTimeMillis() + (snoozeMins * 60_000L);

        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) nm.cancel(notifId);

        // Persist snoozedUntilMs in SharedPreferences so snooze survives device reboots
        if (remId != null && !remId.isEmpty()) {
            SharedPreferences prefs = context.getSharedPreferences(BeliverWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE);
            persistReminderSnoozeInPrefs(prefs, remId, snoozeTargetMs);
        }

        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;

        Intent followUp = new Intent(context, BeliverDailyBriefReceiver.class);
        followUp.setAction(ACTION_CUSTOM_REMINDER);
        followUp.putExtra(EXTRA_REMINDER_ID, remId);
        followUp.putExtra(EXTRA_REMINDER_TITLE, intent.getStringExtra(EXTRA_REMINDER_TITLE));
        followUp.putExtra(EXTRA_REMINDER_BODY, intent.getStringExtra(EXTRA_REMINDER_BODY));
        followUp.putExtra(EXTRA_REMINDER_CATEGORY, intent.getStringExtra(EXTRA_REMINDER_CATEGORY));
        followUp.putExtra(EXTRA_REMINDER_RECURRENCE, "snoozed");
        followUp.putExtra(EXTRA_NOTIF_ID, notifId);

        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) flags |= PendingIntent.FLAG_IMMUTABLE;
        int snoozeReq = REQ_SNOOZE_BASE + (Math.abs(notifId) % 200);
        PendingIntent pi = PendingIntent.getBroadcast(context, snoozeReq, followUp, flags);
        scheduleWakeupAlarm(am, snoozeTargetMs, pi);
    }

    private static void handleReminderMarkDone(Context context, Intent intent) {
        int notifId = intent.getIntExtra(EXTRA_NOTIF_ID, REQ_CUSTOM_BASE);
        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) nm.cancel(notifId);
    }

    private static void persistReminderSnoozeInPrefs(SharedPreferences prefs, String remId, long snoozeTargetMs) {
        String raw = prefs.getString(KEY_CUSTOM_REMINDERS_JSON, "[]");
        if (raw == null || !raw.trim().startsWith("[")) return;
        try {
            JSONArray arr = new JSONArray(raw);
            boolean changed = false;
            for (int i = 0; i < arr.length(); i++) {
                JSONObject o = arr.optJSONObject(i);
                if (o != null && remId.equals(o.optString("id", ""))) {
                    o.put("enabled", true);
                    o.put("snoozedUntilMs", snoozeTargetMs);
                    changed = true;
                }
            }
            if (changed) {
                prefs.edit().putString(KEY_CUSTOM_REMINDERS_JSON, arr.toString()).commit();
            }
        } catch (Exception ignored) {
        }
    }

    private static void updateReminderPostFireInPrefs(SharedPreferences prefs, String remId, boolean disableOnce) {
        String raw = prefs.getString(KEY_CUSTOM_REMINDERS_JSON, "[]");
        if (raw == null || !raw.trim().startsWith("[")) return;
        try {
            JSONArray arr = new JSONArray(raw);
            boolean changed = false;
            for (int i = 0; i < arr.length(); i++) {
                JSONObject o = arr.optJSONObject(i);
                if (o != null && remId.equals(o.optString("id", ""))) {
                    if (o.has("snoozedUntilMs")) {
                        o.remove("snoozedUntilMs");
                        changed = true;
                    }
                    if (disableOnce && "once".equals(o.optString("recurrence", ""))) {
                        o.put("enabled", false);
                        changed = true;
                    }
                }
            }
            if (changed) {
                prefs.edit().putString(KEY_CUSTOM_REMINDERS_JSON, arr.toString()).commit();
            }
        } catch (Exception ignored) {
        }
    }

    private static void ensureNotificationChannel(NotificationManager manager) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                    CHANNEL_ID,
                    "Daily Study Brief & Revisions",
                    NotificationManager.IMPORTANCE_HIGH
            );
            channel.setDescription("Actionable daily revision topics, planned chapters, and recurring study reminders");
            manager.createNotificationChannel(channel);
        }
    }

    private static void cancelSlot(Context context, String slot, int reqCode) {
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        Intent intent = new Intent(context, BeliverDailyBriefReceiver.class);
        intent.setAction(ACTION_DAILY_BRIEF);
        intent.putExtra(EXTRA_SLOT, slot);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) flags |= PendingIntent.FLAG_IMMUTABLE;
        PendingIntent pi = PendingIntent.getBroadcast(context, reqCode, intent, flags);
        am.cancel(pi);
    }

    private static void scheduleSlot(Context context, String slot, int reqCode, int hour, int minute) {
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;

        Calendar cal = Calendar.getInstance();
        cal.set(Calendar.HOUR_OF_DAY, Math.max(0, Math.min(23, hour)));
        cal.set(Calendar.MINUTE, Math.max(0, Math.min(59, minute)));
        cal.set(Calendar.SECOND, 0);
        cal.set(Calendar.MILLISECOND, 0);
        if (cal.getTimeInMillis() <= System.currentTimeMillis() + 30_000L) {
            cal.add(Calendar.DAY_OF_YEAR, 1);
        }

        Intent intent = new Intent(context, BeliverDailyBriefReceiver.class);
        intent.setAction(ACTION_DAILY_BRIEF);
        intent.putExtra(EXTRA_SLOT, slot);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) flags |= PendingIntent.FLAG_IMMUTABLE;
        PendingIntent pi = PendingIntent.getBroadcast(context, reqCode, intent, flags);

        scheduleWakeupAlarm(am, cal.getTimeInMillis(), pi);
    }

    private static BeliverWidgetDataHelper.LiveWidgetState persistRecomputedWidgets(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(BeliverWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE);
        BeliverWidgetDataHelper.LiveWidgetState live = BeliverWidgetDataHelper.computeLiveState(context);

        JSONArray revArr = new JSONArray();
        for (String s : live.revisionQueueLines) {
            revArr.put(s);
        }
        JSONArray chkArr = new JSONArray();
        for (BeliverWidgetDataHelper.ChecklistItem item : live.allChecklistItems) {
            try {
                JSONObject o = new JSONObject();
                o.put("id", item.id);
                o.put("section", item.section);
                o.put("kind", item.kind);
                if (item.topicId != null && !item.topicId.isEmpty()) o.put("topicId", item.topicId);
                if (item.customId != null && !item.customId.isEmpty()) o.put("customId", item.customId);
                o.put("title", item.title);
                o.put("meta", item.meta);
                o.put("done", item.done);
                chkArr.put(o);
            } catch (Exception ignored) {
            }
        }

        prefs.edit()
                .putString("updatedDateISO", live.todayISO)
                .putInt("countdownDays", live.countdownDays)
                .putInt("dueRevisions", live.dueRevisions)
                .putInt("dueTopics", live.dueTopics)
                .putInt("freshTodayCount", live.freshTodayCount)
                .putInt("revisionsTodayCount", live.revisionsTodayCount)
                .putInt("overdueCount", live.overdueCount)
                .putInt("streakDays", live.streakDays)
                .putInt("focusMinutes", live.focusMinutes)
                .putInt("completionPct", live.completionPct)
                .putString("checklistItemsJson", chkArr.toString())
                .putString("revisionQueueLinesJson", revArr.toString())
                .commit();

        BeliverWidgetDataHelper.refreshAllWidgets(context);
        return live;
    }

    private static void recomputeAndPostNotification(Context context, String slot) {
        SharedPreferences prefs = context.getSharedPreferences(BeliverWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE);
        BeliverWidgetDataHelper.LiveWidgetState live = persistRecomputedWidgets(context);

        if (!prefs.getBoolean("remindersEnabled", true)) return;

        // Post live rich Android notification
        try {
            NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
            if (manager == null) return;
            ensureNotificationChannel(manager);

            boolean isEvening = SLOT_EVENING.equals(slot);
            String title = isEvening
                    ? ("Evening Check-In" + (live.dueRevisions > 0 ? (" · " + live.dueRevisions + " rev left") : " · Stay consistent"))
                    : ("Today's Study Plan · " + (live.countdownDays >= 0 ? (live.countdownDays + "d left") : live.examTitle));

            String body;
            if (live.dueRevisions > 0 || live.dueTopics > 0) {
                body = live.freshTodayCount + " fresh · "
                        + live.revisionsTodayCount + " rev today"
                        + (live.overdueCount > 0 ? " · " + live.overdueCount + " overdue dues" : "")
                        + ".";
            } else if (live.flashcardsDue > 0) {
                body = live.flashcardsDue + " flashcards due · Streak: " + live.streakDays + "d. Tap to start.";
            } else {
                body = "All scheduled topics & revisions clear · Tap to open Today's Brief.";
            }

            Intent launchIntent = new Intent(context, MainActivity.class);
            launchIntent.setAction(Intent.ACTION_VIEW);
            launchIntent.setData(Uri.parse("beliver://brief"));
            launchIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            int flags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) flags |= PendingIntent.FLAG_IMMUTABLE;
            int notifId = isEvening ? 7102 : 7101;
            PendingIntent pi = PendingIntent.getActivity(context, notifId, launchIntent, flags);

            int smallIconRes = context.getResources().getIdentifier("ic_stat_beliver", "drawable", context.getPackageName());
            if (smallIconRes == 0) smallIconRes = context.getApplicationInfo().icon;

            NotificationCompat.Builder builder = new NotificationCompat.Builder(context, CHANNEL_ID)
                    .setSmallIcon(smallIconRes)
                    .setColor(Color.parseColor("#4F46E5"))
                    .setContentTitle(title)
                    .setContentText(body)
                    .setSubText(live.examTitle)
                    .setAutoCancel(true)
                    .setPriority(NotificationCompat.PRIORITY_DEFAULT)
                    .setContentIntent(pi);

            if (!live.inboxLines.isEmpty()) {
                NotificationCompat.InboxStyle style = new NotificationCompat.InboxStyle()
                        .setBigContentTitle(title)
                        .setSummaryText(live.examTitle);
                for (String line : live.inboxLines) style.addLine(line);
                builder.setStyle(style);
            }

            manager.notify(notifId, builder.build());
        } catch (Exception ignored) {
        }
    }
}
