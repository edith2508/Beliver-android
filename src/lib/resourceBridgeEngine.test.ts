import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildResourceBridgeCatalog,
  buildTopicBridgeBundle,
  getContextRelatedBridgeItems,
} from './resourceBridgeEngine';
import type { CanvasSplitNode } from '../types/study';
import { createSeedDataset } from './seedData';

function createSeedWithSampleCanvasTabs() {
  const seed = createSeedDataset();
  return {
    ...seed,
    canvasWorkspace: {
      ...seed.canvasWorkspace,
      tabs: [
        { id: 'ctab-note-1', kind: 'note' as const, title: 'AS 21 Checklist', entityId: 'note-as21', subjectId: 'sub1', topicId: 'acc1' },
        { id: 'ctab-doc-1', kind: 'doc' as const, title: 'AS 14 Formula Sheet', entityId: 'res-doc-checklist', subjectId: 'sub1', topicId: 'acc2' },
        { id: 'ctab-fc-1', kind: 'flashcard' as const, title: 'AS 21 Recall Deck', entityId: 'fc-as21', subjectId: 'sub1', topicId: 'acc1' },
      ],
      paneTabIds: ['ctab-note-1', 'ctab-doc-1', null, null] as [string | null, string | null, string | null, string | null],
      supportingTabIds: ['ctab-fc-1'],
      splitTree: {
        id: 'branch-root',
        type: 'branch' as const,
        direction: 'row' as const,
        ratio: 54,
        children: [
          { id: 'leaf-0', type: 'leaf' as const, tabId: 'ctab-note-1' },
          { id: 'leaf-1', type: 'leaf' as const, tabId: 'ctab-doc-1' },
        ] as [CanvasSplitNode, CanvasSplitNode],
      },
    },
  };
}

test('buildResourceBridgeCatalog unifies resources, notes, decks, placement, and quest references', () => {
  const seed = createSeedWithSampleCanvasTabs();
  const catalog = buildResourceBridgeCatalog({
    subjects: seed.subjects,
    topics: seed.topics,
    resources: seed.resources,
    notes: seed.notes,
    a4Sheets: seed.a4Sheets,
    flashcards: seed.flashcards,
    mcqs: seed.mcqs,
    canvasWorkspace: seed.canvasWorkspace,
  });

  const noteItem = catalog.find((item) => item.key === 'note:note-as21');
  assert.ok(noteItem);
  assert.equal(noteItem.openPlacement, 'stage');
  assert.equal(noteItem.openTabId, 'ctab-note-1');

  const ytItem = catalog.find((item) => item.resourceId === 'res-yt-as21');
  assert.ok(ytItem);
  assert.equal(ytItem.openPlacement, 'closed');
  assert.equal(ytItem.questRefs.length, 1);
  assert.equal(ytItem.questRefs[0].questId, 'quest-seed-as21');

  const fcItem = catalog.find((item) => item.key === 'flashcard:fc-as21');
  assert.ok(fcItem);
  assert.equal(fcItem.openPlacement, 'supporting');
  assert.equal(fcItem.questRefs.length, 1);
});

test('buildTopicBridgeBundle and getContextRelatedBridgeItems group topic study materials deterministically', () => {
  const seed = createSeedWithSampleCanvasTabs();
  const catalog = buildResourceBridgeCatalog({
    subjects: seed.subjects,
    topics: seed.topics,
    resources: seed.resources,
    notes: seed.notes,
    a4Sheets: seed.a4Sheets,
    flashcards: seed.flashcards,
    mcqs: seed.mcqs,
    canvasWorkspace: seed.canvasWorkspace,
  });

  const bundle = buildTopicBridgeBundle(
    'acc1',
    catalog,
    seed.topics,
    seed.subjects,
    seed.canvasWorkspace.customQuests
  );
  assert.ok(bundle);
  assert.equal(bundle.artifacts.length, 4); // yt + note + fc + mcq
  assert.equal(bundle.quests.length, 1);

  const activeNoteTab = seed.canvasWorkspace.tabs.find((t) => t.id === 'ctab-note-1');
  const related = getContextRelatedBridgeItems(activeNoteTab, catalog, 5);
  // Active note itself excluded, sibling acc1 items sorted at top
  assert.ok(!related.some((r) => r.key === 'note:note-as21'));
  assert.equal(related[0].topicId, 'acc1');
});
