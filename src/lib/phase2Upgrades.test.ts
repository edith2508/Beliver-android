import test from 'node:test';
import assert from 'node:assert/strict';
import {
  commitNumericDraftPure,
  parseInRangeNumericDraftPure,
  sanitizeNumericDraftPure,
} from './numericInput';
import {
  buildUpcomingCustomReminderEvents,
  computeNextReminderOccurrence,
  findDueWebCustomReminders,
  formatNextReminderRunLabel,
  formatReminderRecurrenceLabel,
  sanitizeCustomStudyReminder,
  type CustomStudyReminder,
  type RevisionReminderConfig,
} from './androidPowerEngine';

// ---------------------------------------------------------------------------
// Item #7: Pure Numeric Draft Input Engine (Zero Stuck Digits / Premature Clamps)
// ---------------------------------------------------------------------------

test('Phase 2 (#7): sanitizeNumericDraftPure allows completely empty string & decimal typing', () => {
  assert.equal(sanitizeNumericDraftPure('', false), '');
  assert.equal(sanitizeNumericDraftPure('', true), '');
  assert.equal(sanitizeNumericDraftPure('8.', true), '8.');
  assert.equal(sanitizeNumericDraftPure('8.5.2', true), '8.52');
  assert.equal(sanitizeNumericDraftPure('2a5b', false), '25');
});

test('Phase 2 (#7): parseInRangeNumericDraftPure never snaps back empty or intermediate out-of-range drafts', () => {
  // Empty string stays null (does NOT snap back to fallback!)
  assert.equal(parseInRangeNumericDraftPure('', { min: 1, max: 16, allowDecimal: true }), null);
  assert.equal(parseInRangeNumericDraftPure('8.', { min: 1, max: 16, allowDecimal: true }), null);
  // Typing "1" on the way to "100" when min=15 must NOT clamp immediately
  assert.equal(parseInRangeNumericDraftPure('1', { min: 15, max: 150, allowDecimal: false }), null);
  assert.equal(parseInRangeNumericDraftPure('10', { min: 15, max: 150, allowDecimal: false }), null);
  assert.equal(parseInRangeNumericDraftPure('100', { min: 15, max: 150, allowDecimal: false }), 100);
  // Valid in-range decimal commits immediately
  assert.equal(parseInRangeNumericDraftPure('7.5', { min: 1, max: 16, allowDecimal: true }), 7.5);
});

test('Phase 2 (#7): commitNumericDraftPure safely clamps and restores fallback on blur', () => {
  assert.equal(commitNumericDraftPure('', { min: 1, max: 16, allowDecimal: true, fallback: 6 }), 6);
  assert.equal(commitNumericDraftPure('.', { min: 1, max: 16, allowDecimal: true, fallback: 6 }), 6);
  assert.equal(commitNumericDraftPure('0', { min: 1, max: 16, allowDecimal: true, fallback: 6 }), 1);
  assert.equal(commitNumericDraftPure('99', { min: 1, max: 16, allowDecimal: true, fallback: 6 }), 16);
  assert.equal(commitNumericDraftPure('8.5', { min: 1, max: 16, allowDecimal: true, fallback: 6 }), 8.5);
  assert.equal(commitNumericDraftPure('12.6', { min: 1, max: 25, allowDecimal: false, fallback: 6 }), 13);
});

// ---------------------------------------------------------------------------
// Item #10: Recurring & Custom Study Reminders (Daily, Weekdays, Weekly, Once)
// ---------------------------------------------------------------------------

test('Phase 2 (#10): computeNextReminderOccurrence handles daily, weekdays (skipping weekend), weekly & once', () => {
  // Friday Dec 11, 2026 at 18:00 local time
  const fridayEvening = new Date(2026, 11, 11, 18, 0, 0, 0);

  // Daily reminder at 08:30 -> tomorrow (Saturday Dec 12 at 08:30)
  const dailyRem: CustomStudyReminder = {
    id: 'r-daily',
    title: 'Morning Formula Drill',
    message: '',
    time: '08:30',
    recurrence: 'daily',
    category: 'study',
    enabled: true,
    createdAt: 1,
  };
  const nextDaily = computeNextReminderOccurrence(dailyRem, fridayEvening);
  assert.ok(nextDaily);
  assert.equal(nextDaily.getDate(), 12);
  assert.equal(nextDaily.getHours(), 8);
  assert.equal(nextDaily.getMinutes(), 30);

  // Weekdays reminder at 09:00 on Friday evening -> skips Sat(12) & Sun(13), lands on Monday Dec 14 at 09:00!
  const weekdayRem: CustomStudyReminder = {
    id: 'r-weekdays',
    title: 'Weekday Revision Sprint',
    message: '',
    time: '09:00',
    recurrence: 'weekdays',
    category: 'revision',
    enabled: true,
    createdAt: 1,
  };
  const nextWeekday = computeNextReminderOccurrence(weekdayRem, fridayEvening);
  assert.ok(nextWeekday);
  assert.equal(nextWeekday.getDay(), 1); // Monday
  assert.equal(nextWeekday.getDate(), 14);
  assert.equal(nextWeekday.getHours(), 9);

  // Weekly reminder (Mon/Wed/Fri) on Friday evening -> wraps cleanly to Monday Dec 14 at 07:15
  const weeklyRem: CustomStudyReminder = {
    id: 'r-weekly',
    title: 'Audit Case Laws',
    message: '',
    time: '07:15',
    recurrence: 'weekly',
    daysOfWeek: [1, 3, 5],
    category: 'exam',
    enabled: true,
    createdAt: 1,
  };
  const nextWeekly = computeNextReminderOccurrence(weeklyRem, fridayEvening);
  assert.ok(nextWeekly);
  assert.equal(nextWeekly.getDay(), 1);
  assert.equal(nextWeekly.getDate(), 14);
  assert.equal(nextWeekly.getHours(), 7);
  assert.equal(nextWeekly.getMinutes(), 15);
  assert.equal(formatReminderRecurrenceLabel(weeklyRem), 'Weekly · Mon, Wed, Fri');

  // One-time reminder in the future vs past
  const onceFuture: CustomStudyReminder = {
    id: 'r-once-1',
    title: 'Mock Exam',
    message: '',
    time: '14:00',
    recurrence: 'once',
    date: '2026-12-15',
    category: 'exam',
    enabled: true,
    createdAt: 1,
  };
  const nextOnce = computeNextReminderOccurrence(onceFuture, fridayEvening);
  assert.ok(nextOnce);
  assert.equal(nextOnce.getDate(), 15);

  const oncePast: CustomStudyReminder = { ...onceFuture, date: '2026-12-10' };
  assert.equal(computeNextReminderOccurrence(oncePast, fridayEvening), null);
  assert.equal(formatNextReminderRunLabel(null, fridayEvening), 'Completed / Past');
});

test('Phase 2 (#10): buildUpcomingCustomReminderEvents expands 7-day native schedule cleanly', () => {
  const mondayMorning = new Date(2026, 11, 14, 7, 0, 0, 0); // Monday Dec 14, 2026 07:00
  const cfg: RevisionReminderConfig = {
    enabled: true,
    morningEnabled: true,
    morningTime: '08:30',
    eveningEnabled: true,
    eveningTime: '20:00',
    customReminders: [
      {
        id: 'w1',
        title: 'Weekday Focus',
        message: 'Tax revision',
        time: '09:00',
        recurrence: 'weekdays',
        category: 'revision',
        enabled: true,
        createdAt: 1,
      },
      {
        id: 'paused1',
        title: 'Paused Reminder',
        message: '',
        time: '10:00',
        recurrence: 'daily',
        category: 'study',
        enabled: false,
        createdAt: 1,
      },
    ],
  };

  const events = buildUpcomingCustomReminderEvents(cfg, mondayMorning, 7);
  // Mon Dec 14 through Mon Dec 21 inclusive = 6 weekdays (Mon, Tue, Wed, Thu, Fri, next Mon)
  assert.equal(events.length, 6);
  assert.ok(events.every((e) => e.reminderId === 'w1'));
  assert.ok(events.every((e) => e.at.getDay() >= 1 && e.at.getDay() <= 5));
  assert.equal(events[0].notificationId, 7300);
});

test('Phase 2 (#10): findDueWebCustomReminders fires once per slot and never double-fires', () => {
  const tuesdayAt0901 = new Date(2026, 11, 15, 9, 1, 0, 0); // Tuesday Dec 15, 2026 09:01
  const rem: CustomStudyReminder = {
    id: 'due1',
    title: 'Daily MCQ Warmup',
    message: '20 questions',
    time: '09:00',
    recurrence: 'weekdays',
    category: 'exam',
    enabled: true,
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

  const firstCheck = findDueWebCustomReminders(cfg, tuesdayAt0901);
  assert.equal(firstCheck.length, 1);
  assert.equal(firstCheck[0].fireKey, '2026-12-15@09:00');

  // Marking lastFiredKey prevents duplicate firing during the same slot
  const afterFired: RevisionReminderConfig = {
    ...cfg,
    customReminders: [{ ...rem, lastFiredKey: firstCheck[0].fireKey }],
  };
  assert.equal(findDueWebCustomReminders(afterFired, tuesdayAt0901).length, 0);

  // Sanitizer rejects invalid entries and normalizes valid weekly entries
  assert.equal(sanitizeCustomStudyReminder({ id: '', title: '' }), null);
  const sanitized = sanitizeCustomStudyReminder({
    id: 'ok1',
    title: 'Weekly Mock',
    recurrence: 'weekly',
    daysOfWeek: [5, 1, 5, 99],
    time: '19:30',
  });
  assert.ok(sanitized);
  assert.deepEqual(sanitized.daysOfWeek, [1, 5]);
});
