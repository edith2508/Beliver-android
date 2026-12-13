import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildUpcomingCustomReminderEvents,
  clearCustomReminderSnoozePure,
  computeLastStudiedDateISOPure,
  computeNextReminderOccurrence,
  deduplicateWidgetActionsPure,
  findDueWebCustomReminders,
  sanitizeCustomStudyReminder,
  snoozeCustomReminderPure,
  summarizeReminderEngineHealthPure,
  type CustomStudyReminder,
  type RevisionReminderConfig,
} from './androidPowerEngine';

// ---------------------------------------------------------------------------
// Phase 2 Upgrade C: Android Widget Streak Anchor & Crash-Safe Sync
// ---------------------------------------------------------------------------

test('Phase 2 (Upgrade C): computeLastStudiedDateISOPure ignores passive days and finds latest true study activity', () => {
  const studyLogDates = {
    '2026-12-08': { focusMinutes: 25, checkins: 0 },
    '2026-12-09': { focusMinutes: 0, checkins: 0 }, // passive open only
    '2026-12-10': { focusMinutes: 0, checkins: 1 },
    '2026-12-12': { focusMinutes: 0, checkins: 0 }, // passive open only
  };

  assert.equal(computeLastStudiedDateISOPure(studyLogDates, []), '2026-12-10');

  // Topic revision history on Dec 11 overrides Dec 10, uncompleted topic completionDate is ignored
  const topics = [
    {
      completed: true,
      completionDate: '2026-12-07',
      revisionHistory: [{ date: '2026-12-11' }],
    },
    {
      completed: false,
      completionDate: '2026-12-13', // not completed -> must NOT count
      revisionHistory: [],
    },
  ];
  assert.equal(computeLastStudiedDateISOPure(studyLogDates, topics), '2026-12-11');

  // Empty logs & topics return empty string
  assert.equal(computeLastStudiedDateISOPure({}, []), '');
});

test('Phase 2 (Upgrade C): deduplicateWidgetActionsPure guarantees idempotency across live event + pending queue drain', () => {
  const seen = new Set<string>();
  const batch1 = [
    { actionId: 'act-1', itemId: 't-1' },
    { actionId: 'act-2', itemId: 't-2' },
    { actionId: 'act-1', itemId: 't-1' }, // duplicate inside same batch
  ];
  const fresh1 = deduplicateWidgetActionsPure(batch1, seen);
  assert.deepEqual(
    fresh1.map((a) => a.actionId),
    ['act-1', 'act-2']
  );

  // Subsequent drain containing act-2 again + new act-3 only yields act-3
  const fresh2 = deduplicateWidgetActionsPure(
    [
      { actionId: 'act-2', itemId: 't-2' },
      { actionId: 'act-3', itemId: 't-3' },
    ],
    seen
  );
  assert.deepEqual(
    fresh2.map((a) => a.actionId),
    ['act-3']
  );

  // History cap prunes oldest entries without throwing
  const cappedSeen = new Set<string>();
  const many = Array.from({ length: 12 }, (_, i) => ({ actionId: `id-${i}` }));
  deduplicateWidgetActionsPure(many, cappedSeen, 5);
  assert.equal(cappedSeen.size, 5);
  assert.equal(cappedSeen.has('id-11'), true);
  assert.equal(cappedSeen.has('id-0'), false);
});

// ---------------------------------------------------------------------------
// Phase 2 Upgrade D: Indefinite Recurrence, Snooze 15m & Engine Health Summary
// ---------------------------------------------------------------------------

test('Phase 2 (Upgrade D): snoozeCustomReminderPure schedules exact snooze target, fires once, and clears cleanly', () => {
  const baseNow = new Date(2026, 11, 14, 10, 0, 0, 0); // Mon Dec 14, 10:00
  const rem: CustomStudyReminder = {
    id: 'rem-s1',
    title: 'Direct Tax Formulas',
    message: 'Ch 4–6',
    time: '08:00',
    recurrence: 'once',
    date: '2026-12-14',
    category: 'revision',
    enabled: false, // e.g. just auto-disabled after firing once
    createdAt: 1,
  };
  const cfg: RevisionReminderConfig = {
    enabled: true,
    morningEnabled: true,
    morningTime: '08:30',
    eveningEnabled: true,
    eveningTime: '20:00',
    customReminders: [rem],
  };

  // Snooze 15 minutes from 10:00 -> re-enables reminder & sets snoozedUntilMs = 10:15
  const snoozedCfg = snoozeCustomReminderPure(cfg, 'rem-s1', 15, baseNow.getTime());
  const snoozedRem = snoozedCfg.customReminders[0];
  assert.equal(snoozedRem.enabled, true);
  assert.equal(snoozedRem.snoozedUntilMs, baseNow.getTime() + 15 * 60_000);

  // Next occurrence immediately reflects 10:15 snooze target
  const nextOcc = computeNextReminderOccurrence(snoozedRem, baseNow);
  assert.ok(nextOcc);
  assert.equal(nextOcc.getHours(), 10);
  assert.equal(nextOcc.getMinutes(), 15);

  // Sanitizer preserves valid snoozedUntilMs
  const sanitized = sanitizeCustomStudyReminder(snoozedRem);
  assert.equal(sanitized?.snoozedUntilMs, snoozedRem.snoozedUntilMs);

  // At 10:10 (still before snooze target), NOT due yet
  const at1010 = new Date(2026, 11, 14, 10, 10, 0, 0);
  assert.equal(findDueWebCustomReminders(snoozedCfg, at1010).length, 0);

  // At 10:15:30 (inside 2-minute window), fires once with unique snooze fireKey
  const at101530 = new Date(2026, 11, 14, 10, 15, 30, 0);
  const due = findDueWebCustomReminders(snoozedCfg, at101530);
  assert.equal(due.length, 1);
  assert.equal(due[0].fireKey, `snooze@${snoozedRem.snoozedUntilMs}`);

  // Clear snooze helper strips snoozedUntilMs cleanly
  const clearedCfg = clearCustomReminderSnoozePure(snoozedCfg, 'rem-s1');
  assert.equal(clearedCfg.customReminders[0].snoozedUntilMs, undefined);
});

test('Phase 2 (Upgrade D): buildUpcomingCustomReminderEvents defaults to 30-day / 128-slot horizon with zero 7-day cliff', () => {
  const start = new Date(2026, 11, 1, 7, 0, 0, 0);
  const cfg: RevisionReminderConfig = {
    enabled: true,
    morningEnabled: true,
    morningTime: '08:30',
    eveningEnabled: true,
    eveningTime: '20:00',
    customReminders: [
      {
        id: 'daily-1',
        title: 'Daily MCQ Sprint',
        message: '25 MCQs',
        time: '09:00',
        recurrence: 'daily',
        category: 'exam',
        enabled: true,
        createdAt: 1,
      },
      {
        id: 'daily-2',
        title: 'Evening Formula Recap',
        message: '',
        time: '21:00',
        recurrence: 'daily',
        category: 'revision',
        enabled: true,
        createdAt: 2,
      },
    ],
  };

  const events = buildUpcomingCustomReminderEvents(cfg, start);
  // 2 daily reminders over 31 inclusive days = 62 slots (exceeds old 48-slot cap cleanly!)
  assert.equal(events.length, 62);
  assert.equal(events[0].notificationId, 7300);
  assert.equal(events[61].notificationId, 7361);
});

test('Phase 2 (Upgrade D): summarizeReminderEngineHealthPure picks the nearest schedule across daily briefs & custom reminders', () => {
  const now = new Date(2026, 11, 14, 14, 0, 0, 0); // 14:00
  const cfg: RevisionReminderConfig = {
    enabled: true,
    morningEnabled: true,
    morningTime: '08:30',
    eveningEnabled: true,
    eveningTime: '20:00',
    customReminders: [
      {
        id: 'c1',
        title: 'Afternoon Case Study',
        message: '',
        time: '16:30',
        recurrence: 'daily',
        category: 'study',
        enabled: true,
        createdAt: 1,
      },
    ],
  };

  const summary = summarizeReminderEngineHealthPure(cfg, now);
  assert.equal(summary.enabled, true);
  assert.equal(summary.totalActiveSchedules, 3);
  assert.equal(summary.activeCustomCount, 1);
  assert.equal(summary.snoozedCount, 0);
  assert.equal(summary.nextEventTitle, 'Afternoon Case Study');
  assert.equal(summary.nextEventLabel, 'Today at 16:30');

  // Snoozing a reminder makes it the nearest alert & increments snoozedCount
  const snoozed = snoozeCustomReminderPure(cfg, 'c1', 15, now.getTime());
  const snoozedSummary = summarizeReminderEngineHealthPure(snoozed, now);
  assert.equal(snoozedSummary.snoozedCount, 1);
  assert.equal(snoozedSummary.nextEventLabel, 'Today at 14:15');
});
