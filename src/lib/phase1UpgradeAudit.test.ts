import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createOpenCanvasSavedGroupPure,
  restoreOpenCanvasSavedGroupPure,
  summarizeOpenCanvasSavedGroupPure,
  updateOpenCanvasSavedGroupSnapshotPure,
} from './openCanvasEngine';
import {
  sanitizeNumericDraftPure,
  commitNumericDraftPure,
} from './numericInput';
import {
  extractNoteOutlineHeadings,
  computeOutlineTopScrollOffset,
} from './richTextTools';
import type { CanvasWorkspaceState } from '../types/study';

function buildWorkspaceFixture(): CanvasWorkspaceState {
  return {
    tabs: [
      { id: 'tab-note-1', kind: 'note', entityId: 'note-1', title: 'Organic Chem Notes' },
      { id: 'tab-doc-1', kind: 'doc', entityId: 'doc-1', title: 'Reaction Mechanisms PDF' },
      { id: 'tab-yt-1', kind: 'youtube', entityId: 'yt-1', title: 'Alkene Lecture' },
      { id: 'tab-web-1', kind: 'web', entityId: 'web-1', title: 'IUPAC Reference' },
      { id: 'tab-fc-1', kind: 'flashcard', entityId: 'fc-1', title: 'Reagents Deck' },
    ],
    layoutMode: 'dual-v',
    paneTabIds: ['tab-note-1', 'tab-doc-1', null, null],
    activePaneIndex: 0,
    splitRatio: 55,
    secondarySplitRatio: 60,
    openCanvasTopRowRatio: 60,
    floatingWindows: [
      {
        tabId: 'tab-yt-1',
        x: 90,
        y: 60,
        w: 440,
        h: 320,
        zIndex: 42,
        minimized: false,
        maximized: false,
        opacity: 1,
        pinnedOnTop: true,
      },
      {
        tabId: 'tab-web-1',
        x: 560,
        y: 80,
        w: 380,
        h: 300,
        zIndex: 43,
        minimized: false,
        maximized: false,
        opacity: 0.9,
      },
    ],
    dockedTabIds: ['tab-fc-1'],
    hibernatedTabIds: [],
    savedWorkspaces: [],
  } as unknown as CanvasWorkspaceState;
}

test('Phase 1: summarizeOpenCanvasSavedGroupPure resolves split, floating, and docked titles without overlap', () => {
  const ws = buildWorkspaceFixture();
  const preset = createOpenCanvasSavedGroupPure(ws, 'Chem Power Setup');
  const summary = summarizeOpenCanvasSavedGroupPure(preset, ws.tabs);

  assert.equal(summary.splitCount, 2);
  assert.equal(summary.floatingCount, 2);
  assert.equal(summary.dockedCount, 1);
  assert.equal(summary.totalCount, 5);
  assert.deepEqual(summary.splitTitles, ['Organic Chem Notes', 'Reaction Mechanisms PDF']);
  assert.deepEqual(summary.floatingTitles, ['Alkene Lecture', 'IUPAC Reference']);
  assert.deepEqual(summary.dockedTitles, ['Reagents Deck']);
});

test('Phase 1: updateOpenCanvasSavedGroupSnapshotPure updates snapshot in-place while preserving preset id & name', () => {
  const ws = buildWorkspaceFixture();
  const preset = createOpenCanvasSavedGroupPure(ws, 'Original Study Group');
  const withSaved: CanvasWorkspaceState = {
    ...ws,
    savedWorkspaces: [preset],
  };

  // Mutate layout: remove one floating window and dock it instead
  const firstFloat = withSaved.floatingWindows?.[0];
  assert.ok(firstFloat);
  const mutated: CanvasWorkspaceState = {
    ...withSaved,
    floatingWindows: [firstFloat],
    dockedTabIds: ['tab-fc-1', 'tab-web-1'],
  };

  const updatedState = updateOpenCanvasSavedGroupSnapshotPure(mutated, preset.id);
  const updatedPreset = updatedState.savedWorkspaces?.find((p) => p.id === preset.id);
  assert.ok(updatedPreset);
  assert.equal(updatedPreset.id, preset.id);
  assert.equal(updatedPreset.name, 'Original Study Group');

  const summary = summarizeOpenCanvasSavedGroupPure(updatedPreset, mutated.tabs);
  assert.equal(summary.floatingCount, 1);
  assert.equal(summary.dockedCount, 2);
  assert.deepEqual(summary.dockedTitles, ['Reagents Deck', 'IUPAC Reference']);
});

test('Phase 1: restoreOpenCanvasSavedGroupPure restores multiple floating windows + splits + docked tabs faithfully', () => {
  const ws = buildWorkspaceFixture();
  const preset = createOpenCanvasSavedGroupPure(ws, 'Full Multi-Float Group');

  // Empty current workspace to simulate reopening after closing everything
  const cleared: CanvasWorkspaceState = {
    ...ws,
    tabs: [],
    paneTabIds: [null, null, null, null],
    splitTree: undefined,
    floatingWindows: [],
    dockedTabIds: [],
    savedWorkspaces: [preset],
  };

  const restored = restoreOpenCanvasSavedGroupPure(cleared, preset, { width: 1200, height: 760 });
  const restoredFloats = restored.floatingWindows || [];
  assert.equal(restoredFloats.length, 2);
  assert.equal(restoredFloats.every((fw) => !fw.minimized), true);
  assert.equal(restoredFloats[0].pinnedOnTop, true);
  assert.equal(restored.dockedTabIds?.length, 1);
  assert.equal(restored.tabs.length, 5);
});

test('Phase 1: numeric draft helpers allow clearing last digit cleanly and clamp safely on commit', () => {
  assert.equal(sanitizeNumericDraftPure('', false), '');
  assert.equal(sanitizeNumericDraftPure('12a3', false), '123');
  assert.equal(sanitizeNumericDraftPure('045', false), '045');
  assert.equal(commitNumericDraftPure('', { min: 1, max: 240, fallback: 20 }), 20);
  assert.equal(commitNumericDraftPure('999', { min: 1, max: 240, fallback: 20 }), 240);
  assert.equal(commitNumericDraftPure('0', { min: 1, max: 240, fallback: 20 }), 1);
  assert.equal(commitNumericDraftPure('45', { min: 1, max: 240, fallback: 20 }), 45);
});

test('Phase 1: live note outline heading extraction and top-aligned scroll offset stay exact', () => {
  const html = '<h1>Chapter 1</h1><p>Intro</p><h2>Section 1.1</h2><p>Body</p><h3>Deep Dive</h3>';
  const headings = extractNoteOutlineHeadings(html);
  assert.equal(headings.length, 3);
  assert.deepEqual(
    headings.map((h) => h.text),
    ['Chapter 1', 'Section 1.1', 'Deep Dive']
  );

  // Target heading near bottom of note scrolls cleanly to top (with top padding)
  const offset = computeOutlineTopScrollOffset(820, 100, 120, 14);
  assert.equal(offset, 826);
});
