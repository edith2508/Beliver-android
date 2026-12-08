import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addOrUpdateSyncRule,
  advanceTopicQuestStep,
  createMaterialLink,
  evaluatePaneSyncEvents,
  getLinksForEntity,
  getLinksForTab,
  getTopicQuestCompletionPct,
  removeMaterialLink,
  removeSyncRule,
  toggleSyncRule,
  toggleTopicQuestStep,
} from './canvasSyncEngine';
import type { CanvasTab } from '../types/study';

test('material links support creation, deduplication, lookup by tab/topic, and removal', () => {
  let links = createMaterialLink([], {
    sourceKind: 'doc',
    sourceEntityId: 'pdf-1',
    sourcePageOrSec: 14,
    targetKind: 'note',
    targetEntityId: 'note-1',
    label: 'Page 14 Summary',
  });
  assert.equal(links.length, 1);

  // Deduplicates identical links
  links = createMaterialLink(links, {
    sourceKind: 'doc',
    sourceEntityId: 'pdf-1',
    sourcePageOrSec: 14,
    targetKind: 'note',
    targetEntityId: 'note-1',
  });
  assert.equal(links.length, 1);

  // Adds topic link too
  links = createMaterialLink(links, {
    sourceKind: 'topic',
    sourceEntityId: 'top-as21',
    targetKind: 'flashcard',
    targetEntityId: 'fc-1',
  });
  assert.equal(getLinksForEntity(links, 'note', 'note-1').length, 1);
  assert.equal(
    getLinksForTab(links, { kind: 'note', entityId: 'note-1', topicId: 'top-as21' }).length,
    2
  );

  links = removeMaterialLink(links, links[0].id);
  assert.equal(links.length, 1);
});

test('evaluatePaneSyncEvents enforces opt-in rules and prevents infinite ping-pong loops', () => {
  const tabs: CanvasTab[] = [
    { id: 't-doc', kind: 'doc', entityId: 'r1', title: 'Study Mat' },
    { id: 't-note', kind: 'note', entityId: 'n1', title: 'Notes' },
    { id: 't-yt', kind: 'youtube', entityId: 'r2', title: 'Lecture' },
  ];

  let rules = addOrUpdateSyncRule([], {
    sourceTabId: 't-doc',
    targetTabId: 't-note',
    mode: 'bidirectional',
    enabled: true,
  });
  rules = addOrUpdateSyncRule(rules, {
    sourceTabId: 't-yt',
    targetTabId: 't-note',
    mode: 'video-to-note',
    enabled: true,
  });

  // Doc page -> Note context highlight
  const dispatches = evaluatePaneSyncEvents({
    rules,
    tabs,
    sourceTabId: 't-doc',
    eventKind: 'doc-page',
    pageOrSec: 22,
  });
  assert.equal(dispatches.length, 1);
  assert.equal(dispatches[0].targetTabId, 't-note');
  assert.equal(dispatches[0].action, 'highlight-note-context');
  assert.equal(dispatches[0].pageOrSec, 22);

  // Re-evaluating from t-note with visitedTabIds containing t-doc must NOT bounce back to t-doc!
  const bounced = evaluatePaneSyncEvents({
    rules,
    tabs,
    sourceTabId: 't-note',
    eventKind: 'note-context',
    pageOrSec: 22,
    originId: dispatches[0].originId,
    visitedTabIds: new Set(['t-doc']),
  });
  assert.equal(bounced.length, 0);

  // Toggling rule off disables sync dispatch
  rules = toggleSyncRule(rules, rules[0].id);
  const disabledDispatches = evaluatePaneSyncEvents({
    rules,
    tabs,
    sourceTabId: 't-doc',
    eventKind: 'doc-page',
    pageOrSec: 25,
  });
  assert.equal(disabledDispatches.length, 0);

  rules = removeSyncRule(rules, rules[0].id);
  assert.equal(rules.length, 1);
});

test('topic study quest steps track completion and advance deterministically', () => {
  let quests = advanceTopicQuestStep({}, 'top-1'); // completes 'read'
  assert.deepEqual(quests['top-1'].completedSteps, ['read']);
  assert.equal(quests['top-1'].currentStep, 'watch');
  assert.equal(getTopicQuestCompletionPct(quests['top-1']), 20);

  quests = toggleTopicQuestStep(quests, 'top-1', 'watch');
  quests = toggleTopicQuestStep(quests, 'top-1', 'notes');
  quests = toggleTopicQuestStep(quests, 'top-1', 'recall');
  quests = toggleTopicQuestStep(quests, 'top-1', 'practice');
  assert.equal(getTopicQuestCompletionPct(quests['top-1']), 100);
  assert.equal(quests['top-1'].completedSteps.includes('completed'), true);
  assert.equal(quests['top-1'].currentStep, 'completed');
});
