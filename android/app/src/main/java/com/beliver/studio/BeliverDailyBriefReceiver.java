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
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Date;
import java.util.List;
import java.util.Locale;

/**
 * Recomputes today's real revision queue, overdue study topics, and exam countdown directly
 * from the saved compact study snapshot — keeping Android notifications & Home-Screen Widgets
 * accurate even when the user hasn't opened the app for multiple days.
 */
public class BeliverDailyBriefReceiver extends BroadcastReceiver {
    public static final String ACTION_DAILY_BRIEF = "com.beliver.studio.ACTION_DAILY_STUDY_BRIEF";
    public static final String EXTRA_SLOT = "slot";
    public static final String SLOT_MORNING = "morning";
    public static final String SLOT_EVENING = "evening";
    private static final int REQ_MORNING = 7301;
    private static final int REQ_EVENING = 7302;
    private static final String CHANNEL_ID = "beliver_study_brief";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (context == null || intent == null) return;
        String action = intent.getAction();
        if (Intent.ACTION_BOOT_COMPLETED.equals(action) || Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)) {
            rescheduleFromPrefs(context);
            return;
        }
        String slot = intent.getStringExtra(EXTRA_SLOT);
        if (slot == null) slot = SLOT_MORNING;

        recomputeAndPostNotification(context, slot);
        // Reschedule next day's alarm for this slot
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

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, cal.getTimeInMillis(), pi);
            } else {
                am.set(AlarmManager.RTC_WAKEUP, cal.getTimeInMillis(), pi);
            }
        } catch (Exception ignored) {
        }
    }

    private static void recomputeAndPostNotification(Context context, String slot) {
        SharedPreferences prefs = context.getSharedPreferences(BeliverWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE);
        if (!prefs.getBoolean("remindersEnabled", true)) return;

        String todayISO = new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date());
        String examTitle = prefs.getString("examTitle", "BELIVER Study");
        String examDateISO = prefs.getString("examDateISO", "");
        int countdownDays = prefs.getInt("countdownDays", -1);
        int flashcardsDue = prefs.getInt("flashcardsDue", 0);
        int streakDays = prefs.getInt("streakDays", 0);

        // Recompute live exam countdown from examDateISO so days tick down even if app stayed closed!
        if (examDateISO != null && examDateISO.length() == 10) {
            try {
                SimpleDateFormat sdf = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
                Date dToday = sdf.parse(todayISO);
                Date dExam = sdf.parse(examDateISO);
                if (dToday != null && dExam != null) {
                    long diff = (dExam.getTime() - dToday.getTime()) / 86_400_000L;
                    countdownDays = (int) Math.max(0L, diff);
                }
            } catch (Exception ignored) {
            }
        }

        int dueRevCount = 0;
        int overdueRevCount = 0;
        int dueStudyCount = 0;
        List<String> inboxLines = new ArrayList<>();
        List<String> freshChecklistLines = new ArrayList<>();
        List<String> freshRevisionLines = new ArrayList<>();

        String rawTopics = prefs.getString("scheduledTopicsJson", "[]");
        try {
            JSONArray arr = new JSONArray(rawTopics);
            for (int i = 0; i < arr.length(); i++) {
                JSONObject obj = arr.optJSONObject(i);
                if (obj == null) continue;
                String chapter = obj.optString("chapter", "");
                String code = obj.optString("subjectCode", "SUB");
                boolean completed = obj.optBoolean("completed", false);
                if (completed) {
                    JSONArray revDates = obj.optJSONArray("revisionDates");
                    int revLevel = obj.optInt("revisionLevel", 0);
                    String earliestDue = null;
                    if (revDates != null) {
                        for (int j = 0; j < revDates.length(); j++) {
                            String d = revDates.optString(j, "");
                            if (!d.isEmpty() && d.compareTo(todayISO) <= 0) {
                                if (earliestDue == null || d.compareTo(earliestDue) < 0) {
                                    earliestDue = d;
                                }
                            }
                        }
                    }
                    if (earliestDue != null) {
                        dueRevCount++;
                        boolean isOv = earliestDue.compareTo(todayISO) < 0;
                        if (isOv) overdueRevCount++;
                        String line = (isOv ? "Overdue Rev: " : "Rev: ") + code + " · " + chapter + " (R" + (revLevel + 1) + ")";
                        if (inboxLines.size() < 5) inboxLines.add(line);
                        if (freshChecklistLines.size() < 4) freshChecklistLines.add("☐ " + chapter + " (" + code + " · R" + (revLevel + 1) + ")");
                        if (freshRevisionLines.size() < 4) freshRevisionLines.add("R" + (revLevel + 1) + " · " + code + " · " + chapter + (isOv ? " (Overdue)" : " (Today)"));
                    }
                } else {
                    String assigned = obj.optString("assignedDate", "");
                    if (!assigned.isEmpty() && assigned.compareTo(todayISO) <= 0) {
                        dueStudyCount++;
                        String line = "Study: " + code + " · " + chapter;
                        if (inboxLines.size() < 5) inboxLines.add(line);
                        if (freshChecklistLines.size() < 4) freshChecklistLines.add("☐ " + chapter + " (" + code + ")");
                    }
                }
            }
        } catch (Exception ignored) {
        }

        // Persist updated daily counts & fresh checklist for all Home-Screen Widgets
        SharedPreferences.Editor ed = prefs.edit()
                .putInt("countdownDays", countdownDays)
                .putInt("dueRevisions", dueRevCount)
                .putInt("dueTopics", dueStudyCount);
        if (!freshChecklistLines.isEmpty()) {
            JSONArray chkArr = new JSONArray();
            for (String s : freshChecklistLines) chkArr.put(s);
            ed.putString("checklistLinesJson", chkArr.toString());
        }
        if (!freshRevisionLines.isEmpty()) {
            JSONArray revArr = new JSONArray();
            for (String s : freshRevisionLines) revArr.put(s);
            ed.putString("revisionQueueLinesJson", revArr.toString());
        }
        ed.apply();

        BeliverWidgetProvider.refreshAllWidgets(context);
        BeliverCountdownWidgetProvider.refreshAllWidgets(context);
        BeliverChecklistWidgetProvider.refreshAllWidgets(context);
        BeliverStickyNoteWidgetProvider.refreshAllWidgets(context);
        BeliverRevisionQueueWidgetProvider.refreshAllWidgets(context);
        BeliverStreakFocusWidgetProvider.refreshAllWidgets(context);

        // Post live rich Android notification
        try {
            NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
            if (manager == null) return;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                NotificationChannel channel = new NotificationChannel(
                        CHANNEL_ID,
                        "Daily Study Brief & Revisions",
                        NotificationManager.IMPORTANCE_DEFAULT
                );
                manager.createNotificationChannel(channel);
            }

            boolean isEvening = SLOT_EVENING.equals(slot);
            String title = isEvening
                    ? ("Evening Check-In" + (dueRevCount > 0 ? (" · " + dueRevCount + " rev left") : " · Stay consistent"))
                    : ("Today's Study Plan · " + (countdownDays >= 0 ? (countdownDays + "d left") : examTitle));

            String body;
            if (dueRevCount > 0 || dueStudyCount > 0) {
                body = dueRevCount + " revision" + (dueRevCount == 1 ? "" : "s")
                        + (overdueRevCount > 0 ? " (" + overdueRevCount + " overdue)" : "")
                        + " · " + dueStudyCount + " study chapter" + (dueStudyCount == 1 ? "" : "s") + " today.";
            } else if (flashcardsDue > 0) {
                body = flashcardsDue + " flashcards due · Streak: " + streakDays + "d. Tap to start.";
            } else {
                body = "All scheduled revisions clear · Tap to open Today's Brief.";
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
                    .setSubText(examTitle)
                    .setAutoCancel(true)
                    .setPriority(NotificationCompat.PRIORITY_DEFAULT)
                    .setContentIntent(pi);

            if (!inboxLines.isEmpty()) {
                NotificationCompat.InboxStyle style = new NotificationCompat.InboxStyle()
                        .setBigContentTitle(title)
                        .setSummaryText(examTitle);
                for (String line : inboxLines) style.addLine(line);
                builder.setStyle(style);
            }

            manager.notify(notifId, builder.build());
        } catch (Exception ignored) {
        }
    }
}
