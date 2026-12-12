import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAndroidBackgroundBriefSnapshot,
  buildDailyRevisionQueue,
  buildTodayChecklistItems,
  computeStreakPulseSummary,
  createCustomChecklistItem,
  createStickyNote,
  cycleStickyNoteColor,
  DEFAULT_WIDGET_ORDER,
  deleteCustomChecklistItem,
  deleteStickyNote,
  moveWidgetInOrder,
  pruneOldChecklistItems,
  sanitizeWidgetLayoutConfig,
  toggleCustomChecklistItem,
  toggleStickyNotePin,
  toggleWidgetVisibility,
  updateStickyNoteText,
} from './widgetSuiteEngine';
import type { Subject, SyllabusTopic } from '../types/study';
import type { HeatmapCell } from './dashboardHelpers';

const subjects: Subject[] = [
  { id: 's1', name: 'Corporate Law', code: 'LAW', examDate: '2027-01-31' },
  { id: 's2', name: 'Direct Tax', code: 'TAX', examDate: '2027-02-05' },
];

const topics: SyllabusTopic[] = [
  {
    id: 't1',
    subjectId: 's1',
    unit: 'Unit 1',
    chapter: 'Company Incorporation',
    hours: 4,
    weightage: 'A',
    difficulty: 'medium',
    assignedDate: '2026-12-10',
    completed: true,
    completionDate: '2026-12-10',
    revisionLevel: 1,
    revisionDates: ['2026-12-11', '2026-12-14'],
    revisionHistory: [{ date: '2026-12-10', confidence: 'good', cycleIndex: 1 }],
  },
  {
    id: 't2',
    subjectId: 's2',
    unit: 'Unit 2',
    chapter: 'Capital Gains',
    hours: 5,
    weightage: 'A',
    difficulty: 'hard',
    assignedDate: '2026-12-12',
    completed: false,
    completionDate: '',
    revisionLevel: 0,
    revisionDates: [],
    revisionHistory: [],
  },
  {
    id: 't3',
    subjectId: 's1',
    unit: 'Unit 3',
    chapter: 'Dividends & Audit',
    hours: 3,
    weightage: 'B',
    difficulty: 'light',
    assignedDate: '2026-12-08',
    completed: true,
    completionDate: '2026-12-08',
    revisionLevel: 2,
    revisionDates: ['2026-12-12', '2026-12-19'],
    revisionHistory: [],
  },
  {
    id: 't4',
    subjectId: 's2',
    unit: 'Unit 4',
    chapter: 'TDS Provisions',
    hours: 3,
    weightage: 'A',
    difficulty: 'medium',
    assignedDate: '2026-12-07',
    completed: true,
    completionDate: '2026-12-07',
    revisionLevel: 0,
    revisionDates: ['2026-12-15'],
    revisionHistory: [],
  },
];

test('sticky notes support create, pin sorting, color cycling, edit, and delete', () => {
  const n1 = createStickyNote('Section 185 Loan to Directors', 'amber', 1000);
  const n2 = createStickyNote('Capital Gain indexation formula', 'sky', 2000);

  let list = [n1, n2];
  list = toggleStickyNotePin(list, n1.id, 3000);
  assert.equal(list[0].id, n1.id);
  assert.equal(list[0].pinned, true);

  list = cycleStickyNoteColor(list, n1.id, 4000);
  assert.equal(list[0].color, 'sky');

  list = updateStickyNoteText(list, n2.id, 'Updated formula note', 5000);
  assert.equal(list.find((n) => n.id === n2.id)?.text, 'Updated formula note');

  list = deleteStickyNote(list, n1.id);
  assert.equal(list.length, 1);
  assert.equal(list[0].id, n2.id);
});

test('today interactive checklist combines overdue revisions, due study, and custom tasks cleanly', () => {
  const c1 = createCustomChecklistItem('Solve 20 past-paper MCQs', '2026-12-12', 1000);
  const oldDone = { ...createCustomChecklistItem('Yesterday completed task', '2026-12-11', 500), done: true };
  const oldCarry = createCustomChecklistItem('Carry-over formula sheet', '2026-12-11', 600);

  const pruned = pruneOldChecklistItems([c1, oldDone, oldCarry], '2026-12-12');
  assert.equal(pruned.length, 2);

  const toggled = toggleCustomChecklistItem(pruned, c1.id);
  assert.equal(toggled.find((x) => x.id === c1.id)?.done, true);

  const checklist = buildTodayChecklistItems(topics, subjects, toggled, '2026-12-12');
  // t1 (overdue rev), t3 (today rev), t2 (today study), oldCarry (overdue custom), c1 (done custom)
  assert.equal(checklist.total, 5);
  assert.equal(checklist.completed, 1);
  assert.equal(checklist.remaining, 4);
  assert.equal(checklist.entries[0].topicId, 't1');
  assert.equal(checklist.entries[0].overdue, true);
  assert.equal(checklist.entries[checklist.entries.length - 1].done, true);

  const afterDel = deleteCustomChecklistItem(toggled, c1.id);
  assert.equal(afterDel.length, 1);
});

test('daily revision queue orders overdue, today, and upcoming cycles accurately', () => {
  const queue = buildDailyRevisionQueue(topics, subjects, '2026-12-12', 5);
  assert.equal(queue.length, 3);
  assert.equal(queue[0].topicId, 't1');
  assert.equal(queue[0].status, 'overdue');
  assert.equal(queue[0].cycleLabel, 'R2');
  assert.equal(queue[1].topicId, 't3');
  assert.equal(queue[1].status, 'today');
  assert.equal(queue[1].cycleLabel, 'R3');
  assert.equal(queue[2].topicId, 't4');
  assert.equal(queue[2].status, 'upcoming');
  assert.equal(queue[2].daysDelta, 3);
});

test('streak pulse summary calculates 7-day totals and streak protection accurately', () => {
  const cells: HeatmapCell[] = Array.from({ length: 14 }, (_, idx) => ({
    dateISO: `2026-12-${String(idx + 1).padStart(2, '0')}`,
    label: `12-${String(idx + 1).padStart(2, '0')}`,
    focusMinutes: idx === 13 ? 0 : idx >= 7 ? 30 : 10,
    completedTopics: 0,
    revisionsDone: 0,
    checkins: 0,
    intensity: idx === 13 ? 0 : 2,
  }));

  const unprotected = computeStreakPulseSummary(cells, 4, 5, 15);
  assert.equal(unprotected.days.length, 7);
  assert.equal(unprotected.isProtectedToday, true); // 5m > 0 counts as activity
  assert.equal(unprotected.totalMinutes7d, 185);

  const zeroToday = computeStreakPulseSummary(cells, 4, 0, 15);
  assert.equal(zeroToday.isProtectedToday, false);
  assert.equal(zeroToday.minutesToProtect, 15);
});

test('widget layout config supports hide/show, reorder, and full sanitization', () => {
  const base = sanitizeWidgetLayoutConfig({ order: ['sticky_notes'], hidden: ['quick_capture'] });
  assert.equal(base.order.length, DEFAULT_WIDGET_ORDER.length);
  assert.equal(base.order[0], 'sticky_notes');
  assert.deepEqual(base.hidden, ['quick_capture']);

  const toggled = toggleWidgetVisibility(base, 'quick_capture');
  assert.deepEqual(toggled.hidden, []);

  const moved = moveWidgetInOrder(base, 'sticky_notes', 'down');
  assert.equal(moved.order[1], 'sticky_notes');
});

test('Android background brief snapshot includes live checklist, pinned sticky, and compact scheduled topics', () => {
  const sticky = toggleStickyNotePin([createStickyNote('Revise Section 194C TDS rates', 'emerald', 1000)], 'dummy');
  const pinnedSticky = { ...sticky[0], pinned: true };
  const snap = buildAndroidBackgroundBriefSnapshot({
    examTitle: 'CA Inter Jan 2027',
    examDateISO: '2027-01-31',
    countdownDays: 50,
    completionPct: 68,
    requiredDailyPace: 4.5,
    topics,
    subjects,
    flashcardsDue: 14,
    streakDays: 6,
    focusMinutes: 90,
    todayISO: '2026-12-12',
    stickyNotes: [pinnedSticky],
    customChecklist: [],
  });

  assert.equal(snap.examTitle, 'CA Inter Jan 2027');
  assert.equal(snap.dueRevisions, 2);
  assert.equal(snap.dueTopics, 1);
  assert.equal(snap.pinnedStickyText, 'Revise Section 194C TDS rates');
  assert.equal(snap.pinnedStickyColor, 'emerald');
  assert.ok(snap.checklistLines.length >= 3);
  assert.equal(snap.revisionQueueLines.length, 3);
  assert.ok(snap.revisionQueueLines[0].includes('R2'));
  assert.ok(snap.revisionQueueLines[0].includes('Overdue'));
  assert.equal(snap.scheduledTopics.length, 4);
});
