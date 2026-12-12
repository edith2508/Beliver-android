import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDailyBrief,
  buildExtendedRevisionCalendarTimeline,
  completeTopicStudy,
  computeNextFlashcardReview,
  logTopicRevisionWithConfidence,
  parseRevisionIntervalsText,
  pruneOrphanedScheduleConfig,
  rebalanceOverdueTopics,
  recalculateCompletedTopicsSchedulePure,
  reorderTopicsByDrop,
  reorderTopicsWithinSubject,
  resolveRevisionRuleForTopic,
  scheduleRevisionsWithCap,
  snoozeTopicNextRevision,
} from './scheduler';
import { parseStudyUrl, sanitizeExternalUrl } from './urlHelpers';
import type { RevisionScheduleConfig, Subject, SyllabusTopic } from '../types/study';

const baseConfig: RevisionScheduleConfig = {
  globalIntervals: [1, 3, 7, 15],
  subjectIntervals: { sub2: [2, 5, 12] },
  bundles: [
    {
      id: 'b1',
      name: 'High Weightage Standards',
      subjectId: 'sub1',
      topicIds: ['t2'],
      intervals: [1, 2, 4, 8],
    },
  ],
  topicIntervals: { t3: [1, 4] },
  dailyRevisionCap: 2,
  dailyStudyHours: 6,
  offWeekdays: [0], // Sunday off
  examCutoffDate: '2026-12-30',
};

const subjects: Subject[] = [
  { id: 'sub1', name: 'Advanced Accounting', code: 'ADV-ACC', examDate: '2026-12-20', colorTheme: 'indigo' },
  { id: 'sub2', name: 'Corporate Law', code: 'LAW', examDate: '2026-12-25', colorTheme: 'emerald' },
];

function makeTopic(overrides: Partial<SyllabusTopic>): SyllabusTopic {
  return {
    id: 't1',
    subjectId: 'sub1',
    unit: 'Unit 1',
    chapter: 'Topic 1',
    hours: 4,
    weightage: 'A',
    difficulty: 'hard',
    assignedDate: '',
    completed: false,
    completionDate: '',
    revisionLevel: 0,
    revisionDates: [],
    revisionHistory: [],
    ...overrides,
  };
}

test('revision rule precedence resolves topic > bundle > subject > global', () => {
  assert.deepEqual(resolveRevisionRuleForTopic(makeTopic({ id: 't3', subjectId: 'sub2' }), baseConfig).source, 'topic');
  assert.deepEqual(resolveRevisionRuleForTopic(makeTopic({ id: 't2', subjectId: 'sub1' }), baseConfig).source, 'bundle');
  assert.deepEqual(resolveRevisionRuleForTopic(makeTopic({ id: 't9', subjectId: 'sub2' }), baseConfig).source, 'subject');
  assert.deepEqual(resolveRevisionRuleForTopic(makeTopic({ id: 't9', subjectId: 'sub1' }), baseConfig).source, 'global');
});

test('parseRevisionIntervalsText preserves repeating gaps and custom order', () => {
  assert.deepEqual(parseRevisionIntervalsText('1, 3, 7, 7'), [1, 3, 7, 7]);
  assert.deepEqual(parseRevisionIntervalsText('1 3 7 7 14'), [1, 3, 7, 7, 14]);
  assert.deepEqual(parseRevisionIntervalsText('5, 2, 5'), [5, 2, 5]);
});

test('chained gap-from-previous-revision matches exact exam horizon example (12 Dec + [1,3,7,7] till 31 Jan 2027)', () => {
  const cfg: RevisionScheduleConfig = {
    ...baseConfig,
    globalIntervals: [1, 3, 7, 7],
    dailyRevisionCap: 6,
    examCutoffDate: '2027-01-31',
    horizonMode: 'exam_date',
  };
  const topic = makeTopic({ id: 't-canonical', subjectId: 'sub-custom' });
  const done = completeTopicStudy(topic, '2026-12-12', [topic], cfg, '2027-01-31');
  assert.deepEqual(done.revisionDates, [
    '2026-12-13', // +1d from Dec 12
    '2026-12-16', // +3d from Dec 13
    '2026-12-23', // +7d from Dec 16
    '2026-12-30', // +7d from Dec 23
    '2027-01-06', // +7d from Dec 30
    '2027-01-13', // +7d from Jan 06
    '2027-01-20', // +7d from Jan 13
    '2027-01-27', // +7d from Jan 20 (next +7d = Feb 03 > Jan 31 -> stops)
  ]);
});

test('all 4 stop horizons (exam_date, custom_date, max_count, exact_list) behave accurately', () => {
  const topic = makeTopic({ id: 't-h', subjectId: 'sub-h' });

  // 1. custom_date repeats last gap till custom date
  const byCustomDate = completeTopicStudy(
    topic,
    '2026-12-12',
    [topic],
    {
      ...baseConfig,
      globalIntervals: [1, 3, 7],
      horizonMode: 'custom_date',
      horizonCustomDate: '2027-01-01',
      examCutoffDate: '2026-12-20', // must NOT override custom_date
    }
  );
  assert.deepEqual(byCustomDate.revisionDates, [
    '2026-12-13',
    '2026-12-16',
    '2026-12-23',
    '2026-12-30',
  ]);

  // 2. max_count produces exact cycle count without being silently clipped by examCutoffDate
  const byMaxCount = completeTopicStudy(
    topic,
    '2026-12-12',
    [topic],
    {
      ...baseConfig,
      globalIntervals: [1, 3, 7],
      horizonMode: 'max_count',
      horizonCount: 6,
      examCutoffDate: '2026-12-20', // must NOT silently chop max_count
    }
  );
  assert.equal(byMaxCount.revisionDates.length, 6);
  assert.deepEqual(byMaxCount.revisionDates, [
    '2026-12-13',
    '2026-12-16',
    '2026-12-23',
    '2026-12-30',
    '2027-01-06',
    '2027-01-13',
  ]);

  // 3. exact_list runs ONLY the listed custom gaps once and stops
  const byExactList = completeTopicStudy(
    topic,
    '2026-12-12',
    [topic],
    {
      ...baseConfig,
      globalIntervals: [1, 3, 7, 7],
      horizonMode: 'exact_list',
      examCutoffDate: '2027-06-01',
    }
  );
  assert.deepEqual(byExactList.revisionDates, [
    '2026-12-13',
    '2026-12-16',
    '2026-12-23',
    '2026-12-30',
  ]);
});

test('scheduleRevisionsWithCap chains from cap-shifted previous date without dropping cycles', () => {
  const existingCounts = { '2026-11-25': 2 }; // cap = 2 already reached
  const dates = scheduleRevisionsWithCap('2026-11-24', [1, 3], existingCounts, 2);
  assert.equal(dates[0], '2026-11-26'); // shifted 1 day past capped Nov 25
  assert.equal(dates[1], '2026-11-29'); // +3d chained from actual R1 (Nov 26)

  const collision = scheduleRevisionsWithCap('2026-11-24', [1, 2], { '2026-11-25': 2 }, 2);
  assert.equal(collision.length, 2);
  assert.deepEqual(collision, ['2026-11-26', '2026-11-28']);
});

test('completeTopicStudy generates chained revision dates using resolved rule and max_count horizon', () => {
  const t2 = makeTopic({ id: 't2', subjectId: 'sub1' }); // bundle [1, 2, 4, 8]
  const done = completeTopicStudy(
    t2,
    '2026-11-24',
    [t2],
    { ...baseConfig, horizonMode: 'exact_list' }
  );
  assert.equal(done.completed, true);
  // Chained from Nov 24: +1 -> Nov 25, +2 -> Nov 27, +4 -> Dec 01, +8 -> Dec 09
  assert.deepEqual(done.revisionDates, ['2026-11-25', '2026-11-27', '2026-12-01', '2026-12-09']);

  const doneExtended = completeTopicStudy(
    t2,
    '2026-11-24',
    [t2],
    { ...baseConfig, examCutoffDate: '2027-03-01', horizonMode: 'max_count', horizonCount: 6 }
  );
  assert.equal(doneExtended.revisionDates.length, 6);
});

test('confidence adaptive revision pulls closer on struggled, stretches cleanly on mastered, and loops past preset end', () => {
  const completed = completeTopicStudy(makeTopic({ id: 't1' }), '2026-11-20', [], baseConfig);
  const struggled = logTopicRevisionWithConfidence(completed, '2026-11-24', 'struggled', [completed], baseConfig);
  assert.equal(struggled.revisionDates[0], '2026-11-26'); // quick 2-day reinforcement
  assert.ok(struggled.revisionDates.length >= 3);

  const mastered = logTopicRevisionWithConfidence(completed, '2026-11-24', 'mastered', [completed], baseConfig);
  assert.ok(mastered.revisionDates[0] > '2026-11-27');

  const endCycleTopic = makeTopic({ id: 't1', completed: true, revisionLevel: 4, revisionDates: ['2026-12-05'] });
  const loopContinued = logTopicRevisionWithConfidence(
    endCycleTopic,
    '2026-12-05',
    'good',
    [endCycleTopic],
    { ...baseConfig, examCutoffDate: '2027-02-01', horizonMode: 'exam_date' }
  );
  assert.ok(loopContinued.revisionDates.length >= 3);
  assert.ok(loopContinued.revisionDates[0] > '2026-12-05');
});

test('recalculateCompletedTopicsSchedulePure preserves history anchor and retains overdue reminder', () => {
  const revisedTopic = makeTopic({
    id: 't-hist',
    subjectId: 'sub1',
    completed: true,
    completionDate: '2026-12-01',
    revisionLevel: 1,
    revisionHistory: [{ date: '2026-12-10', confidence: 'good', cycleIndex: 1 }],
    revisionDates: ['2026-12-15'],
  });
  const unrevisedPastTopic = makeTopic({
    id: 't-past',
    subjectId: 'sub1',
    completed: true,
    completionDate: '2026-12-05',
    revisionLevel: 0,
    revisionHistory: [],
    revisionDates: ['2026-12-06'],
  });
  const cfg: RevisionScheduleConfig = {
    ...baseConfig,
    globalIntervals: [1, 3, 7, 7],
    dailyRevisionCap: 6,
    horizonMode: 'exam_date',
    examCutoffDate: '2027-01-15',
  };
  const { nextTopics, touchedCount } = recalculateCompletedTopicsSchedulePure(
    [revisedTopic, unrevisedPastTopic],
    [{ id: 'sub1', name: 'Acc', code: 'ACC', examDate: '2027-01-15' }],
    cfg,
    '2026-12-12'
  );
  assert.equal(touchedCount, 2);
  // revisedTopic anchors from 2026-12-10 at startCycleIndex=1 (+3d = 2026-12-13, +7d = 2026-12-20, ...)
  assert.equal(nextTopics[0].revisionDates[0], '2026-12-13');
  assert.equal(nextTopics[0].revisionDates[1], '2026-12-20');
  // unrevisedPastTopic retains 1 earliest overdue reminder (2026-12-06) + upcoming future dates
  assert.equal(nextTopics[1].revisionDates[0], '2026-12-06');
  assert.ok(nextTopics[1].revisionDates.some((d) => d >= '2026-12-12'));
});

test('rebalanceOverdueTopics shifts overdue study & revision dates cleanly and never drops exam-eve revisions', () => {
  const topics: SyllabusTopic[] = [
    makeTopic({ id: 't1', assignedDate: '2026-11-20', completed: false, hours: 3 }),
    makeTopic({ id: 't2', completed: true, revisionDates: ['2026-11-21', '2026-12-01'] }),
  ];
  // 2026-11-29 is Sunday (offWeekday=0). Starting on 2026-11-29 should skip Sunday to Monday 2026-11-30 for study.
  const rebalanced = rebalanceOverdueTopics(topics, subjects, baseConfig, '2026-11-29');
  assert.equal(rebalanced[0].assignedDate, '2026-11-30');
  assert.ok(rebalanced[1].revisionDates.every((d) => d >= '2026-11-29'));

  // Even if daily cap is saturated right up to exam date, overdue revision clamps onto exam date rather than vanishing
  const tightSubjects: Subject[] = [{ id: 'sub1', name: 'Acc', code: 'ACC', examDate: '2026-11-30' }];
  const tightTopics: SyllabusTopic[] = [
    makeTopic({ id: 'busy1', completed: true, revisionDates: ['2026-11-29', '2026-11-30'] }),
    makeTopic({ id: 'overdue1', completed: true, revisionDates: ['2026-11-20'] }),
  ];
  const tightRebalanced = rebalanceOverdueTopics(
    tightTopics,
    tightSubjects,
    { ...baseConfig, dailyRevisionCap: 1 },
    '2026-11-29'
  );
  assert.deepEqual(tightRebalanced[1].revisionDates, ['2026-11-30']);
});

test('buildExtendedRevisionCalendarTimeline produces full 30-day & +20-day horizons with separated overdue items', () => {
  const topics: SyllabusTopic[] = [
    makeTopic({ id: 't-ov-study', assignedDate: '2026-11-20', completed: false }),
    makeTopic({ id: 't-today-study', assignedDate: '2026-11-24', completed: false }),
    makeTopic({
      id: 't-ov-rev',
      completed: true,
      revisionLevel: 1,
      revisionDates: ['2026-11-22', '2027-01-05'],
      revisionHistory: [{ date: '2026-11-21', confidence: 'good', cycleIndex: 1 }],
    }),
  ];

  const base30 = buildExtendedRevisionCalendarTimeline({
    topics,
    todayISO: '2026-11-24',
    totalDays: 30,
  });
  assert.equal(base30.days.length, 30);
  assert.equal(base30.days[0].isToday, true);
  assert.equal(base30.days[0].items.length, 1);
  assert.equal(base30.days[1].items.length, 0); // blank days preserved cleanly
  assert.equal(base30.overdueStudy.length, 1);
  assert.equal(base30.overdueRevisions.length, 1);
  assert.equal(base30.totalBeyondHorizon, 1); // 2027-01-05 is past 30 days

  const expanded50 = buildExtendedRevisionCalendarTimeline({
    topics,
    todayISO: '2026-11-24',
    totalDays: 50,
    mode: 'revision',
  });
  assert.equal(expanded50.days.length, 50);
  assert.equal(expanded50.overdueStudy.length, 0); // revision-only filter excludes study
  assert.equal(expanded50.overdueRevisions.length, 1);
  assert.equal(expanded50.totalBeyondHorizon, 0); // 2027-01-05 is now inside 50-day window
});

test('computeNextFlashcardReview updates intervals and ease accurately', () => {
  const card = computeNextFlashcardReview(
    { id: 'c1', question: 'Q', answer: 'A', intervalDays: 1, easeFactor: 2.5, repetitions: 0, nextDueDate: '2026-11-24' },
    'good',
    '2026-11-24'
  );
  assert.equal(card.intervalDays, 1);
  assert.equal(card.nextDueDate, '2026-11-25');

  const card2 = computeNextFlashcardReview(card, 'easy', '2026-11-25');
  assert.equal(card2.intervalDays, 7);
  assert.equal(card2.nextDueDate, '2026-12-02');
});

test('buildDailyBrief aggregates due counts and exam countdown accurately', () => {
  const topics: SyllabusTopic[] = [
    makeTopic({ id: 't1', assignedDate: '2026-11-24', completed: false }),
    makeTopic({ id: 't2', assignedDate: '2026-11-20', completed: false }),
    makeTopic({ id: 't3', completed: true, revisionDates: ['2026-11-24'] }),
  ];
  const brief = buildDailyBrief(topics, subjects, [], baseConfig, '2026-11-24');
  assert.equal(brief.studyDueToday.length, 1);
  assert.equal(brief.studyOverdue.length, 1);
  assert.equal(brief.revisionsDueToday.length, 1);
  assert.equal(brief.nearestExamDays, 26); // Nov 24 to Dec 20
});

test('snoozeTopicNextRevision shifts first revision date forward and preserves gaps for following cycles', () => {
  const topic = makeTopic({
    id: 't-snz',
    completed: true,
    revisionDates: ['2026-11-24', '2026-11-28', '2026-12-05'], // gaps: +4d, +7d
  });
  const snoozed = snoozeTopicNextRevision(topic, 2, '2026-12-30');
  assert.deepEqual(snoozed.revisionDates, ['2026-11-26', '2026-11-30', '2026-12-07']);
});

test('reorderTopicsWithinSubject moves topics cleanly by numeric position within their subject slots only', () => {
  const mixed: SyllabusTopic[] = [
    makeTopic({ id: 'a1', subjectId: 'sub1', chapter: 'A1' }),
    makeTopic({ id: 'b1', subjectId: 'sub2', chapter: 'B1' }),
    makeTopic({ id: 'a2', subjectId: 'sub1', chapter: 'A2' }),
    makeTopic({ id: 'a3', subjectId: 'sub1', chapter: 'A3' }),
  ];
  const movedToEnd = reorderTopicsWithinSubject(mixed, 'a1', 2);
  assert.deepEqual(movedToEnd.map((t) => t.id), ['a2', 'b1', 'a3', 'a1']);

  const movedToZero = reorderTopicsWithinSubject(movedToEnd, 'a1', 0);
  assert.deepEqual(movedToZero.map((t) => t.id), ['a1', 'b1', 'a2', 'a3']);

  const clampedOverflow = reorderTopicsWithinSubject(movedToZero, 'a1', 99);
  assert.deepEqual(clampedOverflow.map((t) => t.id), ['a2', 'b1', 'a3', 'a1']);
});

test('reorderTopicsByDrop inserts dragged topic accurately before or after target within subject', () => {
  const mixed: SyllabusTopic[] = [
    makeTopic({ id: 'a1', subjectId: 'sub1', chapter: 'A1' }),
    makeTopic({ id: 'b1', subjectId: 'sub2', chapter: 'B1' }),
    makeTopic({ id: 'a2', subjectId: 'sub1', chapter: 'A2' }),
    makeTopic({ id: 'a3', subjectId: 'sub1', chapter: 'A3' }),
  ];
  const dropAfterA2 = reorderTopicsByDrop(mixed, 'a1', 'a2', 'after');
  assert.deepEqual(dropAfterA2.map((t) => t.id), ['a2', 'b1', 'a1', 'a3']);

  const dropBeforeA2 = reorderTopicsByDrop(dropAfterA2, 'a3', 'a2', 'before');
  assert.deepEqual(dropBeforeA2.map((t) => t.id), ['a3', 'b1', 'a2', 'a1']);
});

test('urlHelpers safely rejects javascript URLs and converts YouTube & Drive URLs', () => {
  assert.equal(sanitizeExternalUrl('javascript:alert(1)'), null);
  const yt = parseStudyUrl('https://youtu.be/dQw4w9WgXcQ?t=95');
  assert.equal(yt?.kind, 'youtube');
  assert.equal(yt?.youtubeVideoId, 'dQw4w9WgXcQ');
  assert.ok(yt?.embedUrl?.includes('youtube-nocookie.com/embed/dQw4w9WgXcQ'));
  assert.ok(yt?.embedUrl?.includes('start=95'));

  const drive = parseStudyUrl('https://drive.google.com/file/d/1AbCdEfGh/view?usp=sharing');
  assert.equal(drive?.kind, 'drive');
  assert.equal(drive?.embedUrl, 'https://drive.google.com/file/d/1AbCdEfGh/preview');
});

test('pruneOrphanedScheduleConfig removes deleted subject/topic overrides and empty bundles', () => {
  const dirty: RevisionScheduleConfig = {
    ...baseConfig,
    subjectIntervals: { sub1: [1, 2, 4], subDeleted: [1, 5, 10] },
    topicIntervals: { tKeep: [1, 3, 7], tDeleted: [2, 6] },
    bundles: [
      { id: 'b1', name: 'Mixed Bundle', subjectId: 'sub1', topicIds: ['tKeep', 'tDeleted'], intervals: [1, 2, 5] },
      { id: 'b2', name: 'Dead Bundle', subjectId: 'subDeleted', topicIds: ['tDeleted'], intervals: [1, 4] },
    ],
  };

  const pruned = pruneOrphanedScheduleConfig(dirty, new Set(['sub1']), new Set(['tKeep']));
  assert.deepEqual(Object.keys(pruned.subjectIntervals), ['sub1']);
  assert.deepEqual(Object.keys(pruned.topicIntervals), ['tKeep']);
  assert.equal(pruned.bundles.length, 1);
  assert.deepEqual(pruned.bundles[0].topicIds, ['tKeep']);
});

