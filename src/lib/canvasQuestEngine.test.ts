import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addStepToQuest,
  advanceQuestToNextStep,
  autoBuildQuestFromTopicResources,
  buildQuestLaunchPlan,
  computeQuestStats,
  createCustomQuest,
  createQuestFromTemplate,
  duplicateStepInQuest,
  parseStepTargetHint,
  removeStepFromQuest,
  reorderQuestSteps,
  toggleQuestStepCompletion,
} from './canvasQuestEngine';
import { createSeedDataset } from './seedData';

test('createCustomQuest and add/reorder/duplicate/remove steps maintain contiguous order', () => {
  let q = createCustomQuest({
    title: 'Corporate Law Mastery',
    subjectId: 'sub2',
    topicId: 'law1',
  });
  q = addStepToQuest(q, { title: 'Step A', kind: 'read', estimatedMins: 20 });
  q = addStepToQuest(q, { title: 'Step B', kind: 'watch', estimatedMins: 30 });
  q = addStepToQuest(q, { title: 'Step C', kind: 'recall', estimatedMins: 10 });

  assert.equal(q.steps.length, 3);
  assert.deepEqual(
    q.steps.map((s) => s.order),
    [0, 1, 2]
  );

  q = reorderQuestSteps(q, 2, 0);
  assert.deepEqual(
    q.steps.map((s) => s.title),
    ['Step C', 'Step A', 'Step B']
  );

  q = duplicateStepInQuest(q, q.steps[1].id);
  assert.equal(q.steps.length, 4);
  assert.equal(q.steps[2].title, 'Step A (Copy)');

  q = removeStepFromQuest(q, q.steps[2].id);
  assert.equal(q.steps.length, 3);
});

test('toggleQuestStepCompletion and advanceQuestToNextStep update stats and completion cleanly', () => {
  let q = createQuestFromTemplate('exam-sprint', { title: 'Rapid Test' });
  assert.equal(q.steps.length, 3);

  const firstStats = computeQuestStats(q);
  assert.equal(firstStats.percentComplete, 0);
  assert.equal(firstStats.totalEstimatedMins, 45);
  assert.equal(firstStats.remainingMins, 45);

  q = toggleQuestStepCompletion(q, q.steps[0].id);
  const midStats = computeQuestStats(q);
  assert.equal(midStats.completedSteps, 1);
  assert.equal(midStats.percentComplete, 33);
  assert.equal(midStats.nextPendingStep?.id, q.steps[1].id);

  const adv1 = advanceQuestToNextStep(q);
  q = adv1.quest;
  assert.equal(computeQuestStats(q).completedSteps, 2);
  assert.equal(adv1.nextStep?.id, q.steps[2].id);

  const adv2 = advanceQuestToNextStep(q);
  q = adv2.quest;
  assert.equal(computeQuestStats(q).percentComplete, 100);
  assert.ok(typeof q.completedAt === 'number');
});

test('autoBuildQuestFromTopicResources orders topic PDF/YouTube/Note/Flashcard/MCQ into sequence', () => {
  const seed = createSeedDataset();
  const topic = seed.topics.find((t) => t.id === 'acc1')!;
  const subject = seed.subjects.find((s) => s.id === 'sub1');

  const built = autoBuildQuestFromTopicResources({
    topic,
    subject,
    resources: seed.resources,
    notes: seed.notes,
    flashcards: seed.flashcards,
    mcqs: seed.mcqs,
  });

  assert.equal(built.topicId, 'acc1');
  assert.ok(built.steps.length >= 4);
  // Pedagogical order: watch -> notes -> recall -> practice
  assert.deepEqual(
    built.steps.map((s) => s.kind),
    ['watch', 'notes', 'recall', 'practice']
  );
  // Watch step automatically pairs topic companion note
  assert.equal(built.steps[0].companionNoteId, 'note-as21');
});

test('parseStepTargetHint and buildQuestLaunchPlan resolve timestamps, pages, and companion pairing', () => {
  assert.deepEqual(parseStepTargetHint('08:30'), { seekSeconds: 510 });
  assert.deepEqual(parseStepTargetHint('1:02:05'), { seekSeconds: 3725 });
  assert.deepEqual(parseStepTargetHint('p. 14'), { docPage: 14 });
  assert.deepEqual(parseStepTargetHint('420s'), { seekSeconds: 420 });

  const seed = createSeedDataset();
  const quest = seed.canvasWorkspace.customQuests![0];
  const stepWithHint = { ...quest.steps[0], targetHint: '12:15' };
  const plan = buildQuestLaunchPlan({
    quest,
    step: stepWithHint,
    resources: seed.resources,
    notes: seed.notes,
    flashcards: seed.flashcards,
    mcqs: seed.mcqs,
  });

  assert.equal(plan.primary?.kind, 'youtube');
  assert.equal(plan.primary?.seekSeconds, 735);
  assert.equal(plan.companion?.kind, 'note');
  assert.equal(plan.companion?.entityId, 'note-as21');
});
