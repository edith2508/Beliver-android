import test from 'node:test';
import assert from 'node:assert/strict';
import {
  autoFitTimeBudget,
  buildConsistencyHeatmap,
  buildSyllabusMonthMatrix,
  computeReadinessScore,
  computeSyllabusTelemetry,
  simulateRevisionChain,
} from './dashboardHelpers';
import type { FlashcardDeck, McqDeck, RevisionScheduleConfig, Subject, SyllabusTopic } from '../types/study';

const config: RevisionScheduleConfig = {
  globalIntervals: [1, 3, 7, 15, 30],
  subjectIntervals: {},
  bundles: [],
  topicIntervals: {},
  dailyRevisionCap: 6,
  dailyStudyHours: 6,
  offWeekdays: [0],
  examCutoffDate: '2026-12-30',
};

const subjects: Subject[] = [
  { id: 's1', name: 'Accounting', code: 'ACC', examDate: '2026-12-20' },
];

const topics: SyllabusTopic[] = [
  {
    id: 't1',
    subjectId: 's1',
    unit: 'U1',
    chapter: 'Ch 1',
    hours: 4,
    weightage: 'A',
    difficulty: 'hard',
    assignedDate: '2026-11-23',
    completed: true,
    completionDate: '2026-11-22',
    revisionLevel: 1,
    revisionDates: ['2026-11-24'],
    revisionHistory: [{ date: '2026-11-23', confidence: 'good', cycleIndex: 1 }],
  },
  {
    id: 't2',
    subjectId: 's1',
    unit: 'U1',
    chapter: 'Ch 2',
    hours: 6,
    weightage: 'A',
    difficulty: 'medium',
    assignedDate: '2026-11-24',
    completed: false,
    completionDate: '',
    revisionLevel: 0,
    revisionDates: [],
    revisionHistory: [],
  },
];

test('computeSyllabusTelemetry splits A/B/C completion and calculates remaining pace', () => {
  const res = computeSyllabusTelemetry(topics, subjects, config, '2026-11-24', '2026-12-10');
  assert.equal(res.A.total, 2);
  assert.equal(res.A.done, 1);
  assert.equal(res.A.pct, 50);
  assert.equal(res.pendingHours, 6);
  assert.equal(res.safetyBufferDays, 20);
  assert.equal(res.overallCompletionPct, 50);
});

test('computeReadinessScore blends syllabus, flashcard mastery, and MCQ accuracy', () => {
  const fc: FlashcardDeck[] = [
    {
      id: 'd1',
      title: 'Deck',
      subjectId: 's1',
      topicId: 't1',
      updatedAt: 1,
      cards: [
        { id: 'c1', question: 'Q', answer: 'A', intervalDays: 4, easeFactor: 2.5, repetitions: 2, nextDueDate: '2026-11-28', rating: 'good' },
        { id: 'c2', question: 'Q2', answer: 'A2', intervalDays: 1, easeFactor: 2.5, repetitions: 0, nextDueDate: '2026-11-24' },
      ],
    },
  ];
  const mcqs: McqDeck[] = [
    {
      id: 'm1',
      title: 'MCQ',
      subjectId: 's1',
      topicId: 't1',
      updatedAt: 1,
      questions: [
        { id: 'q1', caseScenario: '', question: 'Q', options: ['A', 'B'], correctAnswer: 'A', explanation: 'E', selectedOption: 'A' },
        { id: 'q2', caseScenario: '', question: 'Q2', options: ['A', 'B'], correctAnswer: 'A', explanation: 'E', selectedOption: 'B' },
      ],
    },
  ];
  const readiness = computeReadinessScore(topics, fc, mcqs, '2026-11-24');
  assert.equal(readiness.syllabusPct, 50);
  assert.equal(readiness.flashcardMasteryPct, 50);
  assert.equal(readiness.mcqAccuracyPct, 50);
  assert.equal(readiness.score, 50);
});

test('buildConsistencyHeatmap generates 14 days and calculates streak cleanly', () => {
  const { cells, currentStreak } = buildConsistencyHeatmap(
    14,
    '2026-11-24',
    {
      '2026-11-23': { focusMinutes: 60, checkins: 1 },
      '2026-11-24': { focusMinutes: 30, checkins: 1 },
    },
    topics
  );
  assert.equal(cells.length, 14);
  assert.ok(currentStreak >= 2);
});

test('autoFitTimeBudget allocates total hours within daily capacity', () => {
  const budget = autoFitTimeBudget(8, topics, '2026-11-24');
  const sum = Number((budget.lectures + budget.revision + budget.recall + budget.mock).toFixed(1));
  assert.equal(sum, 8);
});

test('buildSyllabusMonthMatrix produces 42 cells with revision and study counts', () => {
  const cells = buildSyllabusMonthMatrix(2026, 10, topics, subjects);
  assert.equal(cells.length, 42);
  const nov24 = cells.find((c) => c.dateISO === '2026-11-24');
  assert.equal(nov24?.studyCount, 1);
  assert.equal(nov24?.revisionCount, 1);
});

test('simulateRevisionChain uses exact chained gap math across all 4 stop horizons', () => {
  // User's canonical example: 2026-12-12 + [1, 3, 7, 7] till exam 2027-01-31 -> 8 active revisions + 1 crossed-out boundary step
  const canonical = simulateRevisionChain('2026-12-12', [1, 3, 7, 7], 'exam_date', 5, '', '2027-01-31');
  const activeCanonical = canonical.filter((s) => s.withinHorizon);
  assert.deepEqual(
    activeCanonical.map((s) => s.dateISO),
    [
      '2026-12-13',
      '2026-12-16',
      '2026-12-23',
      '2026-12-30',
      '2027-01-06',
      '2027-01-13',
      '2027-01-20',
      '2027-01-27',
    ]
  );
  assert.deepEqual(
    activeCanonical.slice(0, 4).map((s) => s.gapDays),
    [1, 3, 7, 7]
  );
  const boundaryStep = canonical.find((s) => !s.withinHorizon);
  assert.equal(boundaryStep?.dateISO, '2027-02-03');

  // max_count produces exact cycle count even if examDate is empty or shorter
  const byCount = simulateRevisionChain('2026-11-24', [1, 3, 7], 'max_count', 5, '', '2026-11-30');
  assert.equal(byCount.length, 5);
  assert.deepEqual(
    byCount.map((s) => s.dateISO),
    ['2026-11-25', '2026-11-28', '2026-12-05', '2026-12-12', '2026-12-19']
  );

  // exact_list runs listed intervals once and stops
  const byExact = simulateRevisionChain('2026-12-12', [1, 3, 7, 7], 'exact_list', 10, '', '2027-06-01');
  assert.equal(byExact.length, 4);
});

test('computeSyllabusTelemetry excludes offWeekdays from availableStudyDays and computeReadinessScore starts at zero with untouched data', () => {
  // 2026-11-24 (Tue) to 2026-12-01 (Tue) = 7 calendar days, containing 1 Sunday (2026-11-29).
  const res = computeSyllabusTelemetry(
    [{ ...topics[1], completed: false, hours: 6 }],
    subjects,
    { ...config, examCutoffDate: '2026-12-01', offWeekdays: [0] },
    '2026-11-24',
    '2026-12-01'
  );
  assert.equal(res.availableStudyDays, 6);
  assert.equal(res.requiredDailyPace, 1);

  const zeroReadiness = computeReadinessScore(
    [{ ...topics[1], completed: false }],
    [],
    [],
    '2026-11-24'
  );
  assert.equal(zeroReadiness.score, 0);
  assert.equal(zeroReadiness.syllabusPct, 0);
  assert.equal(zeroReadiness.mcqAccuracyPct, 0);
  assert.equal(zeroReadiness.flashcardMasteryPct, 0);
});
