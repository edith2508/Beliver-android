import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildOrderedTodayWidgetChecklist,
  buildAndroidBackgroundBriefSnapshot,
  type CustomChecklistItem,
  type StickyNoteItem,
} from './widgetSuiteEngine';
import type { Subject, SyllabusTopic } from '../types/study';

const SUBJECTS: Subject[] = [
  { id: 's1', name: 'Financial Reporting', code: 'FR', examDate: '2026-06-01' },
  { id: 's2', name: 'Direct Tax', code: 'DT', examDate: '2026-06-05' },
];

function makeTopic(overrides: Partial<SyllabusTopic>): SyllabusTopic {
  return {
    id: overrides.id || 't-default',
    subjectId: overrides.subjectId || 's1',
    unit: overrides.unit || 'Unit 1',
    chapter: overrides.chapter || 'Chapter',
    hours: overrides.hours ?? 2,
    weightage: overrides.weightage || 'B',
    difficulty: overrides.difficulty || 'medium',
    completed: overrides.completed ?? false,
    revisionLevel: overrides.revisionLevel ?? 0,
    revisionDates: overrides.revisionDates ?? [],
    revisionHistory: overrides.revisionHistory ?? [],
    assignedDate: overrides.assignedDate ?? '',
    completionDate: overrides.completionDate ?? '',
  };
}

test('Phase 3 (#6): Today Study Checklist orders Fresh Topics -> Revisions -> Dues with ZERO 4-line truncation', () => {
  const today = '2026-05-10';
  const topics: SyllabusTopic[] = [
    // 5 fresh topics scheduled today (more than 4 to prove no truncation!)
    makeTopic({ id: 'f1', chapter: 'Ind AS 115 Revenue', assignedDate: today, hours: 3 }),
    makeTopic({ id: 'f2', chapter: 'Ind AS 116 Leases', assignedDate: today, hours: 2 }),
    makeTopic({ id: 'f3', chapter: 'Ind AS 109 Financial Instruments', assignedDate: today, hours: 4 }),
    makeTopic({ id: 'f4', chapter: 'Ind AS 103 Business Combinations', assignedDate: today, hours: 3 }),
    makeTopic({ id: 'f5', chapter: 'Ind AS 12 Income Taxes', assignedDate: today, hours: 2 }),
    // 1 fresh topic already completed today -> stays visible checked in Section 1!
    makeTopic({ id: 'f-done', chapter: 'Ind AS 2 Inventories', completed: true, completionDate: today, hours: 1 }),
    // 2 revisions due today (Section 2)
    makeTopic({
      id: 'r1',
      subjectId: 's2',
      chapter: 'Capital Gains',
      completed: true,
      completionDate: '2026-05-05',
      revisionLevel: 1,
      revisionDates: [today, '2026-05-17'],
    }),
    makeTopic({
      id: 'r2',
      subjectId: 's2',
      chapter: 'PGBP Deductions',
      completed: true,
      completionDate: '2026-05-03',
      revisionLevel: 0,
      revisionDates: [today],
    }),
    // 1 revision already logged today -> stays visible checked in Section 2!
    makeTopic({
      id: 'r-done',
      subjectId: 's2',
      chapter: 'TDS & TCS',
      completed: true,
      completionDate: '2026-05-01',
      revisionLevel: 2,
      revisionDates: ['2026-05-20'],
      revisionHistory: [{ date: today, confidence: 'good', cycleIndex: 1 }],
    }),
    // 2 overdue fresh topics + 2 overdue revisions -> ALL in Section 3 (Dues)!
    makeTopic({ id: 'ov-t1', chapter: 'Consolidation Part 1', assignedDate: '2026-05-07', hours: 3 }),
    makeTopic({ id: 'ov-t2', chapter: 'Share Based Payments', assignedDate: '2026-05-09', hours: 2 }),
    makeTopic({
      id: 'ov-r1',
      subjectId: 's2',
      chapter: 'Transfer Pricing',
      completed: true,
      completionDate: '2026-04-25',
      revisionLevel: 1,
      revisionDates: ['2026-05-06'],
    }),
    makeTopic({
      id: 'ov-r2',
      subjectId: 's2',
      chapter: 'International Tax',
      completed: true,
      completionDate: '2026-04-28',
      revisionLevel: 0,
      revisionDates: ['2026-05-08'],
    }),
    // Future topic (must NOT appear in today's checklist)
    makeTopic({ id: 'future', chapter: 'Future Chapter', assignedDate: '2026-05-15', hours: 2 }),
  ];

  const custom: CustomChecklistItem[] = [];
  const res = buildOrderedTodayWidgetChecklist(topics, SUBJECTS, custom, today);

  assert.equal(res.fresh.length, 6, 'All 5 pending + 1 completed today fresh topics must be visible (no 4-line cap)');
  assert.equal(res.revisions.length, 3, 'All 2 due today + 1 revised today revisions must be visible');
  assert.equal(res.dues.length, 4, 'All 2 overdue fresh topics + 2 overdue revisions must appear under Dues');
  assert.equal(res.allItems.length, 13, 'Future topic excluded; all 13 active items preserved');
  assert.equal(res.completed, 2);
  assert.equal(res.remaining, 11);

  // Verify strict section ordering: every fresh comes before every revision, every revision before every due
  const sections = res.allItems.map((i) => i.section);
  const lastFresh = sections.lastIndexOf('fresh');
  const firstRev = sections.indexOf('revision');
  const lastRev = sections.lastIndexOf('revision');
  const firstDue = sections.indexOf('dues');
  assert.ok(lastFresh < firstRev, 'Fresh Topics must be at top before Revisions');
  assert.ok(lastRev < firstDue, 'Today Revisions must come before Dues');

  // Verify checked items have real topicIds and done=true
  const doneFresh = res.fresh.find((i) => i.topicId === 'f-done');
  assert.ok(doneFresh && doneFresh.done === true);
  const doneRev = res.revisions.find((i) => i.topicId === 'r-done');
  assert.ok(doneRev && doneRev.done === true);

  // Verify Dues covers BOTH overdue topics and overdue revisions
  const dueKinds = new Set(res.dues.map((d) => d.kind));
  assert.ok(dueKinds.has('overdue_topic'));
  assert.ok(dueKinds.has('overdue_revision'));
});

test('Phase 3 (#5): Android background snapshot carries 100% real metrics without 60-topic truncation', () => {
  const today = '2026-05-10';
  const topics: SyllabusTopic[] = [];
  for (let i = 0; i < 85; i += 1) {
    topics.push(
      makeTopic({
        id: `t-${i}`,
        chapter: `Chapter ${i + 1}`,
        assignedDate: i < 10 ? today : i < 15 ? '2026-05-08' : '2026-05-20',
        completed: i >= 75,
        completionDate: i >= 75 ? '2026-05-02' : undefined,
        revisionDates: i >= 80 ? [today] : [],
        hours: 2,
      })
    );
  }

  const stickyNotes: StickyNoteItem[] = [
    { id: 'st-1', text: 'Section 54F Exemption Formula', color: 'amber', pinned: true, updatedAt: 1000 },
  ];

  const snap = buildAndroidBackgroundBriefSnapshot({
    examTitle: 'CA Final May 2026',
    examDateISO: '2026-06-01',
    countdownDays: 22,
    completionPct: 12,
    requiredDailyPace: 5.4,
    topics,
    subjects: SUBJECTS,
    flashcardsDue: 7,
    streakDays: 6,
    focusMinutes: 45,
    todayISO: today,
    stickyNotes,
    customChecklist: [],
  });

  assert.equal(snap.updatedDateISO, today);
  assert.equal(snap.scheduledTopics.length, 85, 'Must NOT truncate at 60 topics');
  assert.equal(snap.totalTopicsCount, 85);
  assert.equal(snap.completedTopicsCount, 10);
  assert.equal(snap.freshTodayCount, 10);
  assert.equal(snap.revisionsTodayCount, 5);
  assert.equal(snap.overdueCount, 5);
  assert.equal(snap.dueTopics, 15);
  assert.equal(snap.dueRevisions, 5);
  assert.equal(snap.checklistItems.length, 20);
  assert.equal(snap.pinnedStickyText, 'Section 54F Exemption Formula');
  assert.equal(snap.streakDays, 6);
  assert.equal(snap.focusMinutes, 45);
});
