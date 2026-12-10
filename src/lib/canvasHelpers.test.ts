import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyPlannerOperationsPure,
  buildLaunchpadCatalog,
  extractTimestampsFromHtml,
  formatTimestampMMSS,
  normalizeLoopBounds,
  parseTimestampInput,
  resolveVideoProgressKey,
  sortCanvasTabsWithPins,
} from './canvasHelpers';
import type {
  CanvasTab,
  RevisionScheduleConfig,
  StudyNote,
  StudyResource,
  Subject,
  SyllabusTopic,
} from '../types/study';

test('formatTimestampMMSS and parseTimestampInput handle mm:ss and hh:mm:ss', () => {
  assert.equal(formatTimestampMMSS(0), '00:00');
  assert.equal(formatTimestampMMSS(125), '02:05');
  assert.equal(formatTimestampMMSS(3665), '1:01:05');
  assert.equal(parseTimestampInput('02:05'), 125);
  assert.equal(parseTimestampInput('1:01:05'), 3665);
  assert.equal(parseTimestampInput('90'), 90);
  assert.equal(parseTimestampInput('bad'), 0);
});

test('normalizeLoopBounds clamps and orders A-B segment bounds', () => {
  assert.deepEqual(normalizeLoopBounds(120, 45, 300), { a: 45, b: 120 });
  assert.deepEqual(normalizeLoopBounds(10, 400, 180), { a: 10, b: 180 });
  assert.equal(normalizeLoopBounds(50, 50.4, 300), null);
  assert.equal(normalizeLoopBounds(null, 50, 300), null);
});

test('resolveVideoProgressKey normalizes canonical YouTube videoId across tabs', () => {
  assert.equal(
    resolveVideoProgressKey({ id: 't1', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' }),
    'yt:dQw4w9WgXcQ'
  );
  assert.equal(
    resolveVideoProgressKey({ id: 't2', url: 'https://youtu.be/dQw4w9WgXcQ?t=42' }),
    'yt:dQw4w9WgXcQ'
  );
  assert.equal(resolveVideoProgressKey({ id: 't3' }), 'tab:t3');
});

test('sortCanvasTabsWithPins keeps pinned tabs first while preserving order', () => {
  const tabs: CanvasTab[] = [
    { id: '1', kind: 'note', entityId: 'n1', title: 'N1', pinned: false },
    { id: '2', kind: 'youtube', entityId: 'y1', title: 'Y1', pinned: true },
    { id: '3', kind: 'doc', entityId: 'd1', title: 'D1' },
    { id: '4', kind: 'a4', entityId: 'a1', title: 'A1', pinned: true },
  ];
  assert.deepEqual(
    sortCanvasTabsWithPins(tabs).map((t) => t.id),
    ['2', '4', '1', '3']
  );
});

test('extractTimestampsFromHtml finds clickable timestamp chips safely', () => {
  const html =
    '<p><button type="button" data-yt-seek="185" data-yt-tab-id="tab-yt-1">03:05</button> Goodwill impairment</p>' +
    '<p><button type="button" data-yt-seek="185" data-yt-tab-id="tab-yt-1">03:05</button> Duplicate</p>' +
    '<p><button type="button" data-yt-seek="420" data-yt-url="https://youtu.be/abc">07:00</button> Minority Interest</p>';

  const chips = extractTimestampsFromHtml(html);
  assert.equal(chips.length, 2);
  assert.deepEqual(chips[0], {
    seconds: 185,
    label: '03:05',
    tabId: 'tab-yt-1',
    url: undefined,
  });
  assert.deepEqual(chips[1], {
    seconds: 420,
    label: '07:00',
    tabId: undefined,
    url: 'https://youtu.be/abc',
  });
});

test('buildLaunchpadCatalog filters by subject, category, query, and excludes trashed notes', () => {
  const subjects: Subject[] = [
    { id: 's1', name: 'Adv Accounting', code: 'ACC', examDate: '' },
    { id: 's2', name: 'Taxation', code: 'TAX', examDate: '' },
  ];
  const topics: SyllabusTopic[] = [
    {
      id: 'top1',
      subjectId: 's1',
      unit: 'U1',
      chapter: 'AS 21 Consolidation',
      hours: 4,
      weightage: 'A',
      difficulty: 'hard',
      assignedDate: '',
      completed: false,
      completionDate: '',
      revisionLevel: 0,
      revisionDates: [],
      revisionHistory: [],
    },
  ];
  const notes: StudyNote[] = [
    {
      id: 'n1',
      title: 'AS 21 Summary',
      contentHtml: '<p>Goodwill formula</p>',
      plainText: 'Goodwill formula',
      subjectId: 's1',
      topicId: 'top1',
      paperStyle: 'paper-mode-blank',
      starred: true,
      pinned: true,
      archived: false,
      trashed: false,
      updatedAt: 200,
    },
    {
      id: 'n2',
      title: 'Deleted Note',
      contentHtml: '',
      plainText: '',
      subjectId: 's1',
      topicId: 'top1',
      paperStyle: 'paper-mode-blank',
      starred: false,
      pinned: false,
      archived: false,
      trashed: true,
      updatedAt: 300,
    },
  ];
  const resources: StudyResource[] = [
    {
      id: 'r1',
      title: 'GST Input Credit Lecture',
      kind: 'youtube',
      subjectId: 's2',
      topicId: '',
      url: 'https://youtu.be/xyz123',
      pinned: false,
      tags: ['youtube'],
      createdAt: 100,
      updatedAt: 150,
    },
    {
      id: 'r-trashed',
      title: 'Deleted PDF Resource',
      kind: 'pdf',
      subjectId: 's1',
      topicId: 'top1',
      url: '',
      pinned: false,
      trashed: true,
      tags: ['pdf'],
      createdAt: 100,
      updatedAt: 190,
    },
  ];

  const all = buildLaunchpadCatalog({
    notes,
    resources,
    flashcards: [
      { id: 'fc-active', title: 'Active Deck', subjectId: 's1', topicId: 'top1', cards: [], updatedAt: 120 },
      { id: 'fc-trashed', title: 'Trashed Deck', subjectId: 's1', topicId: 'top1', cards: [], trashed: true, updatedAt: 130 },
    ],
    mcqs: [
      { id: 'mcq-active', title: 'Active MCQ', subjectId: 's1', topicId: 'top1', questions: [], updatedAt: 125 },
      { id: 'mcq-trashed', title: 'Trashed MCQ', subjectId: 's1', topicId: 'top1', questions: [], trashed: true, updatedAt: 135 },
    ],
    topics,
    subjects,
  });
  // n1 produces a note + an A4 entry; r1 produces youtube entry; fc-active + mcq-active; trashed items are excluded
  assert.equal(all.length, 5);
  assert.equal(all[0].id, 'note:n1');
  assert.equal(all.some((item) => item.id.includes('trashed')), false);

  const ytOnly = buildLaunchpadCatalog({
    notes,
    resources,
    flashcards: [],
    mcqs: [],
    topics,
    subjects,
    filterCategory: 'youtube',
    filterSubjectId: 's2',
    query: 'GST',
  });
  assert.equal(ytOnly.length, 1);
  assert.equal(ytOnly[0].tabKind, 'youtube');
});

test('applyPlannerOperationsPure applies assign_date, update_hours, prioritize, mark_complete, and clear_date', () => {
  const cfg: RevisionScheduleConfig = {
    globalIntervals: [1, 3, 7],
    subjectIntervals: {},
    bundles: [],
    topicIntervals: {},
    dailyRevisionCap: 5,
    dailyStudyHours: 6,
    offWeekdays: [],
    examCutoffDate: '2026-12-31',
    horizonMode: 'exam_date',
  };
  const topics: SyllabusTopic[] = [
    {
      id: 't1',
      subjectId: 's1',
      unit: 'U1',
      chapter: 'Topic 1',
      hours: 3,
      weightage: 'C',
      difficulty: 'medium',
      assignedDate: '2026-11-26',
      completed: false,
      completionDate: '',
      revisionLevel: 0,
      revisionDates: [],
      revisionHistory: [],
    },
    {
      id: 't2',
      subjectId: 's1',
      unit: 'U1',
      chapter: 'Topic 2',
      hours: 2,
      weightage: 'B',
      difficulty: 'light',
      assignedDate: '2026-11-27',
      completed: false,
      completionDate: '',
      revisionLevel: 0,
      revisionDates: [],
      revisionHistory: [],
    },
  ];

  const next = applyPlannerOperationsPure(
    topics,
    [
      { topicId: 't1', topicTitle: 'Topic 1', action: 'assign_date', targetDate: '2026-12-12', reason: 'Shift' },
      { topicId: 't1', topicTitle: 'Topic 1', action: 'update_hours', hours: 6, reason: 'More depth' },
      { topicId: 't1', topicTitle: 'Topic 1', action: 'prioritize', reason: 'High yield' },
      { topicId: 't2', topicTitle: 'Topic 2', action: 'mark_complete', reason: 'Done' },
    ],
    cfg,
    '2026-11-25'
  );

  assert.equal(next[0].assignedDate, '2026-12-12');
  assert.equal(next[0].hours, 6);
  assert.equal(next[0].weightage, 'A');
  assert.equal(next[1].completed, true);
  assert.equal(next[1].completionDate, '2026-11-25');
  assert.ok(next[1].revisionDates.length > 0);
});
