package com.beliver.studio;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Collections;
import java.util.Comparator;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

/**
 * Single native source of truth for all 6 BELIVER Android Home-Screen Widgets & Daily Brief.
 * Ensures zero stale/false data across midnight rollover and handles real interactive
 * Today's Study Checklist checkmarks with two-way sync back into the app.
 */
public final class BeliverWidgetDataHelper {
    public static final String PREFS_NAME = BeliverWidgetProvider.PREFS_NAME;
    public static final String KEY_PENDING_ACTIONS = "pendingWidgetActionsJson";

    private BeliverWidgetDataHelper() {}

    public static final class ChecklistItem {
        public String id;
        public String section; // "fresh" | "revision" | "dues"
        public String kind;    // "fresh_topic" | "today_revision" | "overdue_topic" | "overdue_revision" | "custom"
        public String topicId;
        public String customId;
        public String title;
        public String meta;
        public boolean done;
    }

    public static final class LiveWidgetState {
        public String todayISO;
        public String updatedDateISO;
        public boolean rolledOverDay;
        public String examTitle;
        public String examDateISO;
        public int countdownDays;
        public int completionPct;
        public float requiredDailyPace;
        public int totalTopicsCount;
        public int completedTopicsCount;
        public int dueRevisions;
        public int overdueRevisions;
        public int dueTopics;
        public int freshTodayCount;
        public int revisionsTodayCount;
        public int overdueCount;
        public int flashcardsDue;
        public int streakDays;
        public int focusMinutes;
        public String pinnedStickyText;
        public List<ChecklistItem> freshItems = new ArrayList<>();
        public List<ChecklistItem> revisionItems = new ArrayList<>();
        public List<ChecklistItem> dueItems = new ArrayList<>();
        public List<ChecklistItem> allChecklistItems = new ArrayList<>();
        public List<String> revisionQueueLines = new ArrayList<>();
        public List<String> inboxLines = new ArrayList<>();

        public int getChecklistDoneCount() {
            int c = 0;
            for (ChecklistItem item : allChecklistItems) {
                if (item.done) c++;
            }
            return c;
        }
    }

    public static String todayISO() {
        return new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date());
    }

    public static String yesterdayISO() {
        Calendar cal = Calendar.getInstance();
        cal.add(Calendar.DAY_OF_YEAR, -1);
        return new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(cal.getTime());
    }

    public static String addDaysISO(String baseISO, int days) {
        try {
            SimpleDateFormat sdf = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
            Date parsed = (baseISO != null && baseISO.length() >= 10)
                    ? sdf.parse(baseISO.substring(0, 10))
                    : new Date();
            Calendar cal = Calendar.getInstance();
            if (parsed != null) cal.setTime(parsed);
            cal.add(Calendar.DAY_OF_YEAR, days);
            return sdf.format(cal.getTime());
        } catch (Exception ignored) {
            return todayISO();
        }
    }

    public static int diffDaysISO(String fromISO, String toISO) {
        if (fromISO == null || toISO == null || fromISO.length() < 10 || toISO.length() < 10) {
            return 0;
        }
        try {
            SimpleDateFormat sdf = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
            Date dFrom = sdf.parse(fromISO.substring(0, 10));
            Date dTo = sdf.parse(toISO.substring(0, 10));
            if (dFrom != null && dTo != null) {
                long diff = Math.round((dTo.getTime() - dFrom.getTime()) / 86_400_000.0);
                return (int) diff;
            }
        } catch (Exception ignored) {
        }
        return 0;
    }

    public static LiveWidgetState computeLiveState(Context context) {
        LiveWidgetState state = new LiveWidgetState();
        state.todayISO = todayISO();
        String yestISO = yesterdayISO();

        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        state.updatedDateISO = prefs.getString("updatedDateISO", "");
        state.rolledOverDay = !state.updatedDateISO.isEmpty() && !state.updatedDateISO.equals(state.todayISO);

        String examTitle = prefs.getString("examTitle", "BELIVER Study Brief");
        state.examTitle = (examTitle != null && !examTitle.trim().isEmpty()) ? examTitle.trim() : "BELIVER Study Brief";
        state.examDateISO = prefs.getString("examDateISO", "");
        state.countdownDays = prefs.getInt("countdownDays", -1);
        if (state.examDateISO != null && state.examDateISO.length() >= 10) {
            state.countdownDays = Math.max(0, diffDaysISO(state.todayISO, state.examDateISO));
        }

        state.completionPct = Math.max(0, Math.min(100, prefs.getInt("completionPct", 0)));
        state.requiredDailyPace = Math.max(0f, prefs.getFloat("requiredDailyPace", 0f));
        state.totalTopicsCount = Math.max(0, prefs.getInt("totalTopicsCount", 0));
        state.completedTopicsCount = Math.max(0, prefs.getInt("completedTopicsCount", 0));
        state.flashcardsDue = Math.max(0, prefs.getInt("flashcardsDue", 0));
        state.pinnedStickyText = prefs.getString("pinnedStickyText", "");

        int savedStreak = Math.max(0, prefs.getInt("streakDays", 0));
        int savedFocus = Math.max(0, prefs.getInt("focusMinutes", 0));
        String lastStudiedDateISO = prefs.getString("lastStudiedDateISO", "");
        String streakAnchorISO = (lastStudiedDateISO != null && lastStudiedDateISO.length() >= 10)
                ? lastStudiedDateISO.substring(0, 10)
                : state.updatedDateISO;
        if (state.rolledOverDay) {
            // Focus minutes belong strictly to today — reset to 0 after midnight!
            state.focusMinutes = 0;
            // Streak stays alive ONLY if real study activity occurred yesterday or today.
            state.streakDays = (!streakAnchorISO.isEmpty() && streakAnchorISO.compareTo(yestISO) >= 0)
                    ? savedStreak
                    : 0;
        } else {
            state.focusMinutes = savedFocus;
            state.streakDays = (!streakAnchorISO.isEmpty() && streakAnchorISO.compareTo(yestISO) >= 0)
                    ? savedStreak
                    : 0;
        }

        String rawScheduled = prefs.getString("scheduledTopicsJson", "");
        String rawChecklistItems = prefs.getString("checklistItemsJson", "");

        boolean builtFromScheduled = false;
        if (rawScheduled != null && rawScheduled.trim().startsWith("[")) {
            try {
                JSONArray arr = new JSONArray(rawScheduled);
                if (arr.length() > 0 || state.totalTopicsCount == 0) {
                    populateFromScheduledTopics(arr, state);
                    builtFromScheduled = true;
                }
            } catch (Exception ignored) {
            }
        }

        // When on the same calendar day, prefer exact app-computed checklistItemsJson (includes custom quick tasks!)
        if (!state.rolledOverDay && rawChecklistItems != null && rawChecklistItems.trim().startsWith("[")) {
            try {
                JSONArray chkArr = new JSONArray(rawChecklistItems);
                List<ChecklistItem> parsedFresh = new ArrayList<>();
                List<ChecklistItem> parsedRev = new ArrayList<>();
                List<ChecklistItem> parsedDues = new ArrayList<>();
                for (int i = 0; i < chkArr.length(); i++) {
                    JSONObject o = chkArr.optJSONObject(i);
                    if (o == null) continue;
                    ChecklistItem item = new ChecklistItem();
                    item.id = o.optString("id", "item-" + i);
                    item.section = o.optString("section", "fresh");
                    item.kind = o.optString("kind", "fresh_topic");
                    item.topicId = o.optString("topicId", "");
                    item.customId = o.optString("customId", "");
                    item.title = o.optString("title", "");
                    item.meta = o.optString("meta", "");
                    item.done = o.optBoolean("done", false);
                    if (item.title.isEmpty()) continue;
                    if ("revision".equals(item.section)) {
                        parsedRev.add(item);
                    } else if ("dues".equals(item.section)) {
                        parsedDues.add(item);
                    } else {
                        parsedFresh.add(item);
                    }
                }
                state.freshItems = parsedFresh;
                state.revisionItems = parsedRev;
                state.dueItems = parsedDues;
                state.allChecklistItems = new ArrayList<>();
                state.allChecklistItems.addAll(parsedFresh);
                state.allChecklistItems.addAll(parsedRev);
                state.allChecklistItems.addAll(parsedDues);
                recountSections(state);
            } catch (Exception ignored) {
            }
        }

        // If scheduledTopicsJson wasn't available, fall back to saved counts & revision queue
        if (!builtFromScheduled) {
            state.dueRevisions = Math.max(0, prefs.getInt("dueRevisions", 0));
            state.dueTopics = Math.max(0, prefs.getInt("dueTopics", 0));
            String rawRevLines = prefs.getString("revisionQueueLinesJson", "[]");
            try {
                JSONArray rArr = new JSONArray(rawRevLines);
                for (int i = 0; i < rArr.length(); i++) {
                    String line = rArr.optString(i, "");
                    if (!line.isEmpty()) state.revisionQueueLines.add(line);
                }
            } catch (Exception ignored) {
            }
        }

        return state;
    }

    private static void populateFromScheduledTopics(JSONArray arr, LiveWidgetState state) {
        String today = state.todayISO;
        int totalTopics = arr.length();
        int completedTopics = 0;
        int dueRev = 0;
        int overdueRev = 0;
        int dueStudy = 0;

        List<ChecklistItem> fresh = new ArrayList<>();
        List<ChecklistItem> revisions = new ArrayList<>();
        List<ChecklistItem> dues = new ArrayList<>();

        final class RevCandidate {
            String dueDate;
            String chapter;
            String line;
        }
        List<RevCandidate> revCandidates = new ArrayList<>();

        for (int i = 0; i < arr.length(); i++) {
            JSONObject obj = arr.optJSONObject(i);
            if (obj == null) continue;
            String id = obj.optString("id", "topic-" + i);
            String chapter = obj.optString("chapter", "");
            if (chapter.isEmpty()) continue;
            String code = obj.optString("subjectCode", "SUB");
            boolean completed = obj.optBoolean("completed", false);
            String assignedDate = obj.optString("assignedDate", "");
            String completionDate = obj.optString("completionDate", "");
            double hours = obj.optDouble("hours", 0.0);
            int revLevel = obj.optInt("revisionLevel", 0);
            boolean revisedToday = !state.rolledOverDay && obj.optBoolean("revisedToday", false);

            String hoursTag = hours > 0 ? (hours == Math.floor(hours) ? ((int) hours) + "h" : String.format(Locale.US, "%.1fh", hours)) : "";

            if (!completed) {
                if (!assignedDate.isEmpty() && assignedDate.equals(today)) {
                    dueStudy++;
                    ChecklistItem item = new ChecklistItem();
                    item.id = "fresh:" + id;
                    item.section = "fresh";
                    item.kind = "fresh_topic";
                    item.topicId = id;
                    item.title = chapter;
                    item.meta = hoursTag.isEmpty() ? code : (code + " · " + hoursTag);
                    item.done = false;
                    fresh.add(item);
                    if (state.inboxLines.size() < 5) state.inboxLines.add("Study: " + code + " · " + chapter);
                } else if (!assignedDate.isEmpty() && assignedDate.compareTo(today) < 0) {
                    dueStudy++;
                    int daysLate = Math.max(1, diffDaysISO(assignedDate, today));
                    ChecklistItem item = new ChecklistItem();
                    item.id = "due-topic:" + id;
                    item.section = "dues";
                    item.kind = "overdue_topic";
                    item.topicId = id;
                    item.title = chapter;
                    item.meta = code + " · Overdue " + daysLate + "d";
                    item.done = false;
                    dues.add(item);
                    if (state.inboxLines.size() < 5) state.inboxLines.add("Overdue: " + code + " · " + chapter);
                }
                continue;
            }

            completedTopics++;
            if (completionDate.equals(today)) {
                ChecklistItem item = new ChecklistItem();
                item.id = "fresh:" + id;
                item.section = "fresh";
                item.kind = "fresh_topic";
                item.topicId = id;
                item.title = chapter;
                item.meta = hoursTag.isEmpty() ? (code + " · Done") : (code + " · " + hoursTag + " · Done");
                item.done = true;
                fresh.add(item);
            }

            JSONArray revDates = obj.optJSONArray("revisionDates");
            String earliestAll = null;
            String earliestDue = null;
            if (revDates != null) {
                for (int j = 0; j < revDates.length(); j++) {
                    String d = revDates.optString(j, "");
                    if (d.isEmpty()) continue;
                    if (earliestAll == null || d.compareTo(earliestAll) < 0) {
                        earliestAll = d;
                    }
                    if (d.compareTo(today) <= 0 && (earliestDue == null || d.compareTo(earliestDue) < 0)) {
                        earliestDue = d;
                    }
                }
            }

            if (earliestAll != null) {
                int delta = diffDaysISO(today, earliestAll);
                String tag = delta < 0
                        ? ("Overdue " + Math.abs(delta) + "d")
                        : (delta == 0 ? "Due today" : ("In " + delta + "d"));
                RevCandidate cand = new RevCandidate();
                cand.dueDate = earliestAll;
                cand.chapter = chapter;
                cand.line = "R" + (revLevel + 1) + " · " + code + " · " + chapter + " (" + tag + ")";
                revCandidates.add(cand);
            }

            if (earliestDue != null) {
                dueRev++;
                boolean isOverdue = earliestDue.compareTo(today) < 0;
                if (isOverdue) {
                    overdueRev++;
                    int daysLate = Math.max(1, diffDaysISO(earliestDue, today));
                    ChecklistItem item = new ChecklistItem();
                    item.id = "due-rev:" + id;
                    item.section = "dues";
                    item.kind = "overdue_revision";
                    item.topicId = id;
                    item.title = chapter;
                    item.meta = code + " · R" + (revLevel + 1) + " · Overdue " + daysLate + "d";
                    item.done = false;
                    dues.add(item);
                    if (state.inboxLines.size() < 5) {
                        state.inboxLines.add("Overdue Rev: " + code + " · " + chapter + " (R" + (revLevel + 1) + ")");
                    }
                } else {
                    ChecklistItem item = new ChecklistItem();
                    item.id = "rev:" + id;
                    item.section = "revision";
                    item.kind = "today_revision";
                    item.topicId = id;
                    item.title = chapter;
                    item.meta = code + " · R" + (revLevel + 1);
                    item.done = false;
                    revisions.add(item);
                    if (state.inboxLines.size() < 5) {
                        state.inboxLines.add("Rev: " + code + " · " + chapter + " (R" + (revLevel + 1) + ")");
                    }
                }
            } else if (revisedToday) {
                ChecklistItem item = new ChecklistItem();
                item.id = "rev:" + id;
                item.section = "revision";
                item.kind = "today_revision";
                item.topicId = id;
                item.title = chapter;
                item.meta = code + " · R" + Math.max(1, revLevel) + " · Revised";
                item.done = true;
                revisions.add(item);
            }
        }

        Comparator<ChecklistItem> byDoneThenTitle = (a, b) -> {
            if (a.done != b.done) return a.done ? 1 : -1;
            return a.title.compareToIgnoreCase(b.title);
        };
        Collections.sort(fresh, byDoneThenTitle);
        Collections.sort(revisions, byDoneThenTitle);
        Collections.sort(dues, (a, b) -> {
            if (a.done != b.done) return a.done ? 1 : -1;
            int ra = "overdue_topic".equals(a.kind) ? 0 : ("overdue_revision".equals(a.kind) ? 1 : 2);
            int rb = "overdue_topic".equals(b.kind) ? 0 : ("overdue_revision".equals(b.kind) ? 1 : 2);
            if (ra != rb) return Integer.compare(ra, rb);
            return a.title.compareToIgnoreCase(b.title);
        });

        Collections.sort(revCandidates, (a, b) -> {
            int cmp = a.dueDate.compareTo(b.dueDate);
            return cmp != 0 ? cmp : a.chapter.compareToIgnoreCase(b.chapter);
        });
        state.revisionQueueLines.clear();
        for (int i = 0; i < Math.min(12, revCandidates.size()); i++) {
            state.revisionQueueLines.add(revCandidates.get(i).line);
        }

        state.totalTopicsCount = totalTopics;
        state.completedTopicsCount = completedTopics;
        if (totalTopics > 0) {
            state.completionPct = Math.max(0, Math.min(100, Math.round((completedTopics * 100f) / totalTopics)));
        }
        state.dueRevisions = dueRev;
        state.overdueRevisions = overdueRev;
        state.dueTopics = dueStudy;
        state.freshItems = fresh;
        state.revisionItems = revisions;
        state.dueItems = dues;
        state.allChecklistItems = new ArrayList<>();
        state.allChecklistItems.addAll(fresh);
        state.allChecklistItems.addAll(revisions);
        state.allChecklistItems.addAll(dues);
        recountSections(state);
    }

    private static void recountSections(LiveWidgetState state) {
        int f = 0;
        for (ChecklistItem item : state.freshItems) {
            if (!item.done) f++;
        }
        int r = 0;
        for (ChecklistItem item : state.revisionItems) {
            if (!item.done) r++;
        }
        int d = 0;
        for (ChecklistItem item : state.dueItems) {
            if (!item.done) d++;
        }
        state.freshTodayCount = f;
        state.revisionsTodayCount = r;
        state.overdueCount = d;
    }

    /**
     * Handles a real user tap on a checkmark in the native Android Today's Study Checklist widget:
     * 1. Immediately toggles the item in native SharedPreferences (checklist + scheduledTopics + live counts)
     * 2. Queues the action for StudyContext reconciliation (and dispatches live if the app is active)
     * 3. Refreshes ALL 6 home-screen widgets immediately so the checkmark & counts update on the spot.
     */
    public static void toggleChecklistItemFromWidget(
            Context context,
            String itemId,
            String kind,
            String topicId,
            String customId
    ) {
        if (context == null || itemId == null || itemId.isEmpty()) return;
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        LiveWidgetState live = computeLiveState(context);
        String today = live.todayISO;

        boolean targetDone = true;
        boolean found = false;
        JSONArray updatedChecklistArr = new JSONArray();
        for (ChecklistItem item : live.allChecklistItems) {
            if (itemId.equals(item.id)) {
                // Revisions once marked done today stay done (matching StudyContext.logTopicRevision semantics)
                if (("today_revision".equals(item.kind) || "overdue_revision".equals(item.kind)) && item.done) {
                    return;
                }
                item.done = !item.done;
                targetDone = item.done;
                found = true;
            }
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
                updatedChecklistArr.put(o);
            } catch (Exception ignored) {
            }
        }
        if (!found) return;

        // Also update scheduledTopicsJson so Countdown %, Brief counts, and Revision Queue update right away!
        String rawScheduled = prefs.getString("scheduledTopicsJson", "[]");
        int dueTopicsCount = live.dueTopics;
        int dueRevisionsCount = live.dueRevisions;
        int completedCount = live.completedTopicsCount;
        int totalCount = live.totalTopicsCount;
        String nextScheduledJson = rawScheduled;

        int nextStreakDays = live.streakDays;
        String existingLastStudied = prefs.getString("lastStudiedDateISO", "");
        String nextLastStudied = existingLastStudied != null ? existingLastStudied : "";

        if (topicId != null && !topicId.isEmpty()) {
            try {
                JSONArray schedArr = new JSONArray(rawScheduled);
                int[] defaultSpacedIntervals = new int[]{1, 3, 7, 15, 30};
                for (int i = 0; i < schedArr.length(); i++) {
                    JSONObject t = schedArr.optJSONObject(i);
                    if (t == null || !topicId.equals(t.optString("id", ""))) continue;
                    if ("fresh_topic".equals(kind) || "overdue_topic".equals(kind)) {
                        t.put("completed", targetDone);
                        t.put("completionDate", targetDone ? today : "");
                        if (targetDone) {
                            JSONArray existingRev = t.optJSONArray("revisionDates");
                            if (existingRev == null || existingRev.length() == 0) {
                                JSONArray seed = new JSONArray();
                                seed.put(addDaysISO(today, 1));
                                seed.put(addDaysISO(today, 3));
                                seed.put(addDaysISO(today, 7));
                                seed.put(addDaysISO(today, 15));
                                t.put("revisionDates", seed);
                            }
                            if (!today.equals(nextLastStudied)) {
                                nextLastStudied = today;
                                nextStreakDays = Math.max(1, live.streakDays + 1);
                            }
                        }
                    } else if (("today_revision".equals(kind) || "overdue_revision".equals(kind)) && targetDone) {
                        int nextRevLevel = t.optInt("revisionLevel", 0) + 1;
                        t.put("revisedToday", true);
                        t.put("revisionLevel", nextRevLevel);
                        JSONArray revDates = t.optJSONArray("revisionDates");
                        JSONArray remaining = new JSONArray();
                        if (revDates != null) {
                            for (int j = 0; j < revDates.length(); j++) {
                                String d = revDates.optString(j, "");
                                if (d.compareTo(today) > 0) remaining.put(d);
                            }
                        }
                        if (remaining.length() == 0) {
                            int stepIdx = Math.max(0, Math.min(defaultSpacedIntervals.length - 1, nextRevLevel));
                            remaining.put(addDaysISO(today, defaultSpacedIntervals[stepIdx]));
                        }
                        t.put("revisionDates", remaining);
                        if (!today.equals(nextLastStudied)) {
                            nextLastStudied = today;
                            nextStreakDays = Math.max(1, live.streakDays + 1);
                        }
                    }
                    break;
                }
                nextScheduledJson = schedArr.toString();

                // Recompute accurate totals from updated scheduledTopicsJson
                LiveWidgetState probe = new LiveWidgetState();
                probe.todayISO = today;
                probe.rolledOverDay = false;
                populateFromScheduledTopics(schedArr, probe);
                dueTopicsCount = probe.dueTopics;
                dueRevisionsCount = probe.dueRevisions;
                completedCount = probe.completedTopicsCount;
                totalCount = probe.totalTopicsCount;
            } catch (Exception ignored) {
            }
        }

        int completionPct = totalCount > 0
                ? Math.max(0, Math.min(100, Math.round((completedCount * 100f) / totalCount)))
                : live.completionPct;

        JSONObject actionObj = new JSONObject();
        try {
            actionObj.put("actionId", UUID.randomUUID().toString());
            actionObj.put("itemId", itemId);
            actionObj.put("kind", kind != null ? kind : "fresh_topic");
            if (topicId != null && !topicId.isEmpty()) actionObj.put("topicId", topicId);
            if (customId != null && !customId.isEmpty()) actionObj.put("customId", customId);
            actionObj.put("targetDone", targetDone);
            actionObj.put("timestamp", System.currentTimeMillis());
        } catch (Exception ignored) {
        }

        // Crash-safe two-way sync: ALWAYS persist the action to KEY_PENDING_ACTIONS first
        // so background WebView freezes or process kills can NEVER drop a home-screen checkmark.
        // Live JS deduplicates by actionId and acknowledges once committed to StudyContext.
        SharedPreferences.Editor ed = prefs.edit()
                .putString("updatedDateISO", today)
                .putString("lastStudiedDateISO", nextLastStudied)
                .putInt("streakDays", Math.max(0, nextStreakDays))
                .putString("checklistItemsJson", updatedChecklistArr.toString())
                .putString("scheduledTopicsJson", nextScheduledJson)
                .putInt("dueTopics", Math.max(0, dueTopicsCount))
                .putInt("dueRevisions", Math.max(0, dueRevisionsCount))
                .putInt("completedTopicsCount", Math.max(0, completedCount))
                .putInt("totalTopicsCount", Math.max(0, totalCount))
                .putInt("completionPct", completionPct);

        try {
            JSONArray queue = new JSONArray(prefs.getString(KEY_PENDING_ACTIONS, "[]"));
            queue.put(actionObj);
            // Cap safety queue to most recent 100 actions
            if (queue.length() > 100) {
                JSONArray trimmed = new JSONArray();
                for (int i = queue.length() - 100; i < queue.length(); i++) {
                    trimmed.put(queue.opt(i));
                }
                queue = trimmed;
            }
            ed.putString(KEY_PENDING_ACTIONS, queue.toString());
        } catch (Exception ignored) {
        }
        ed.commit();

        BeliverNativePlugin.dispatchWidgetChecklistAction(actionObj.toString());
        refreshAllWidgets(context);
    }

    public static void acknowledgePendingAction(Context context, String actionId) {
        if (context == null || actionId == null || actionId.isEmpty()) return;
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        String raw = prefs.getString(KEY_PENDING_ACTIONS, "[]");
        if (raw == null || raw.isEmpty() || "[]".equals(raw)) return;
        try {
            JSONArray queue = new JSONArray(raw);
            JSONArray remaining = new JSONArray();
            boolean removed = false;
            for (int i = 0; i < queue.length(); i++) {
                JSONObject o = queue.optJSONObject(i);
                if (o != null && actionId.equals(o.optString("actionId", ""))) {
                    removed = true;
                    continue;
                }
                if (o != null) remaining.put(o);
            }
            if (removed) {
                prefs.edit().putString(KEY_PENDING_ACTIONS, remaining.toString()).apply();
            }
        } catch (Exception ignored) {
        }
    }

    public static String consumePendingActionsJson(Context context) {
        if (context == null) return "[]";
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        String raw = prefs.getString(KEY_PENDING_ACTIONS, "[]");
        if (raw != null && !raw.equals("[]") && !raw.isEmpty()) {
            prefs.edit().remove(KEY_PENDING_ACTIONS).apply();
            return raw;
        }
        return "[]";
    }

    public static void refreshAllWidgets(Context context) {
        if (context == null) return;
        BeliverWidgetProvider.refreshAllWidgets(context);
        BeliverCountdownWidgetProvider.refreshAllWidgets(context);
        BeliverChecklistWidgetProvider.refreshAllWidgets(context);
        BeliverStickyNoteWidgetProvider.refreshAllWidgets(context);
        BeliverRevisionQueueWidgetProvider.refreshAllWidgets(context);
        BeliverStreakFocusWidgetProvider.refreshAllWidgets(context);
    }
}
