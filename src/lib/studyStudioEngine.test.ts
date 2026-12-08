import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addStudioSource,
  buildArtifactSearchText,
  buildStudioSourceContext,
  normalizeStudyToolPayload,
  removeStudioSource,
  resolveResourceToCanvasTarget,
  scoreQuizPayload,
  toggleStudioSource,
  updateQuizAnswerInPayload,
  type StudioSourceItem,
} from './studyStudioEngine';
import type { StudyQuizArtifact, StudyResource } from '../types/study';

test('addStudioSource deduplicates by originId or url and remove/toggle work cleanly', () => {
  let list: StudioSourceItem[] = [];
  list = addStudioSource(list, {
    id: 'src-1',
    originId: 'res-10',
    title: 'GST Lecture Notes',
    kind: 'resource',
    content: 'Input tax credit provisions under Section 16.',
  });
  list = addStudioSource(list, {
    id: 'src-2',
    originId: 'res-10',
    title: 'Duplicate Lecture Notes',
    kind: 'resource',
    content: 'Should not duplicate',
  });
  list = addStudioSource(list, {
    id: 'src-3',
    title: 'YT Lecture',
    kind: 'youtube',
    url: 'https://youtube.com/watch?v=abc',
    content: '',
  });

  assert.equal(list.length, 2);
  list = toggleStudioSource(list, 'src-1');
  assert.equal(list[0].enabled, false);

  const ctx = buildStudioSourceContext(list, 2000);
  assert.equal(ctx.length, 1);
  assert.equal(ctx[0].title, 'YT Lecture');
  assert.match(ctx[0].content, /youtube\.com/);

  list = removeStudioSource(list, 'src-1');
  assert.equal(list.length, 1);
});

test('normalizeStudyToolPayload validates quiz, mindmap, slides, and cheatsheet payloads cleanly', () => {
  const meta = { title: 'Audit Standards', subjectName: 'Auditing', topicName: 'SA 200' };

  const quiz = normalizeStudyToolPayload(
    'quiz',
    {
      questions: [
        {
          questionType: 'mcq',
          prompt: 'Primary objective of audit?',
          options: ['Reasonable assurance', 'Guarantee accuracy'],
          correctAnswer: 'Missing Option',
          explanation: 'SA 200 requires reasonable assurance.',
        },
      ],
    },
    meta
  ) as StudyQuizArtifact;
  assert.equal(quiz.questions.length, 1);
  assert.equal(quiz.questions[0].correctAnswer, 'Reasonable assurance');

  const mindmap = normalizeStudyToolPayload(
    'mindmap',
    {
      root: {
        label: 'SA 200',
        children: [{ label: 'Scope', summary: 'Reasonable assurance' }],
      },
    },
    meta
  );
  assert.equal(mindmap.toolType, 'mindmap');
  assert.equal(mindmap.root.children?.length, 1);
  assert.match(buildArtifactSearchText(mindmap), /Reasonable assurance/);

  const slides = normalizeStudyToolPayload(
    'slides',
    {
      slides: [{ title: 'Overview', bullets: ['Point A', 'Point B'], keyTakeaway: 'Key' }],
    },
    meta
  );
  assert.equal(slides.toolType, 'slides');
  assert.equal(slides.slides[0].slideNumber, 1);

  const cheat = normalizeStudyToolPayload(
    'cheatsheet',
    {
      sections: [{ heading: 'Thresholds', points: ['Limit 1'], examTraps: ['Watch exception'] }],
    },
    meta
  );
  assert.equal(cheat.toolType, 'cheatsheet');
  assert.equal(cheat.sections[0].examTraps?.[0], 'Watch exception');
});

test('updateQuizAnswerInPayload and scoreQuizPayload score MCQ and short answers accurately', () => {
  let quiz: StudyQuizArtifact = {
    toolType: 'quiz',
    title: 'Quick Check',
    subjectName: 'Tax',
    topicName: 'TDS',
    questions: [
      {
        id: 'q1',
        questionType: 'mcq',
        prompt: 'Section 194C covers?',
        options: ['Contractors', 'Rent'],
        correctAnswer: 'Contractors',
        explanation: '194C applies to contractors.',
      },
      {
        id: 'q2',
        questionType: 'short',
        prompt: 'Rate for individual contractor?',
        correctAnswer: '1%',
        explanation: '1% for individual/HUF.',
      },
    ],
  };

  quiz = updateQuizAnswerInPayload(quiz, 'q1', 'Contractors');
  quiz = updateQuizAnswerInPayload(quiz, 'q2', '1%');

  const score = scoreQuizPayload(quiz);
  assert.equal(score.total, 2);
  assert.equal(score.answered, 2);
  assert.equal(score.correct, 2);
  assert.equal(score.pct, 100);
});

test('resolveResourceToCanvasTarget maps study tool artifacts and linked decks directly to Canvas tabs', () => {
  const base: Omit<StudyResource, 'id' | 'kind' | 'title'> = {
    subjectId: 'sub-1',
    topicId: 'top-1',
    url: '',
    pinned: false,
    tags: [],
    createdAt: 1,
    updatedAt: 1,
  };

  const fc = resolveResourceToCanvasTarget({
    ...base,
    id: 'res-fc',
    kind: 'flashcards',
    title: 'Deck 1',
    linkedEntityId: 'fc-99',
  });
  assert.equal(fc.kind, 'flashcard');
  assert.equal(fc.entityId, 'fc-99');

  const mm = resolveResourceToCanvasTarget({
    ...base,
    id: 'res-mm',
    kind: 'mindmap',
    title: 'Mind Map 1',
  });
  assert.equal(mm.kind, 'mindmap');
  assert.equal(mm.entityId, 'res-mm');
});
