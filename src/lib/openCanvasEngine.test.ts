import test from 'node:test';
import assert from 'node:assert/strict';
import {
  closeTabOpenCanvasPure,
  computeOpenCanvasTrackGeometry,
  deriveOpenCanvasStageState,
  enterSoloFullScreenPure,
  exitSoloFullScreenPure,
  focusOpenCanvasSlotPure,
  hideTabToIdleOpenCanvasPure,
  MAX_OPEN_CANVAS_SPLITS,
  moveTabBetweenSplitAndFloatPure,
  openMaterialInOpenCanvasPure,
  reorderSplitSlotsOpenCanvasPure,
  resolveFloatingSplitDropTarget,
  resolveSplitDividerDragPure,
  setOpenCanvasSplit3FocusPure,
  setOpenCanvasSplitRatioPure,
  setOpenCanvasTopRowRatioPure,
  switchSidesOpenCanvasPure,
  switchSlotMaterialPure,
  toggleLiveFullViewPure,
  toggleTwoSplitVirtualSpacePure,
} from './openCanvasEngine';
import type { CanvasWorkspaceState } from '../types/study';

function makeEmptyWorkspace(): CanvasWorkspaceState {
  return {
    tabs: [],
    paneTabIds: [null, null, null, null],
    activePaneIndex: 0,
    layoutMode: 'single',
    splitRatio: 50,
    splitTree: { id: 'leaf-0', type: 'leaf', tabId: null },
    activeSplitLeafId: 'leaf-0',
    floatingWindows: [],
    supportingTabIds: [],
    extendedWindows: [],
    openCanvasVirtual2: false,
    openCanvasFocusSlot: 0,
    openCanvasTopRowRatio: 60,
    openCanvasSplit3Focus: 'top-pair',
    openCanvasSoloFullTabId: null,
    openCanvasLiveFullView: false,
  };
}

test('Open Canvas auto-adapts 0 -> 1 Focus -> 2 Split -> 3 Split (default top-pair + off-screen bottom), 4th -> Float', () => {
  const bounds = { width: 1280, height: 760 };
  let ws = makeEmptyWorkspace();

  assert.equal(deriveOpenCanvasStageState(ws, bounds).mode, 'empty');

  ws = openMaterialInOpenCanvasPure(ws, {
    kind: 'note',
    entityId: 'n1',
    title: 'Note 1',
    destination: 'auto',
    bounds,
  }).nextState;
  let derived = deriveOpenCanvasStageState(ws, bounds);
  assert.equal(derived.mode, 'focus');
  assert.equal(derived.splitTabIds.length, 1);

  ws = openMaterialInOpenCanvasPure(ws, {
    kind: 'doc',
    entityId: 'd1',
    title: 'PDF 1',
    destination: 'auto',
    bounds,
  }).nextState;
  derived = deriveOpenCanvasStageState(ws, bounds);
  assert.equal(derived.mode, 'split-2');
  assert.equal(derived.splitTabIds.length, 2);

  // Opening 3rd enters split-3 with Bottom slot off-screen by default ('top-pair')
  ws = openMaterialInOpenCanvasPure(ws, {
    kind: 'youtube',
    entityId: 'y1',
    title: 'Lecture 1',
    url: 'https://www.youtube.com/watch?v=M7lc1UVf-VE',
    destination: 'auto',
    bounds,
  }).nextState;
  derived = deriveOpenCanvasStageState(ws, bounds);
  assert.equal(derived.mode, 'split-3');
  assert.equal(derived.splitTabIds.length, MAX_OPEN_CANVAS_SPLITS);
  assert.equal(derived.split3Focus, 'top-pair');

  // 4th opens as Floating Window
  const fourth = openMaterialInOpenCanvasPure(ws, {
    kind: 'flashcard',
    entityId: 'f1',
    title: 'Recall Cards',
    destination: 'split',
    bounds,
  });
  ws = fourth.nextState;
  assert.equal(fourth.overflowedToFloat, true);
  derived = deriveOpenCanvasStageState(ws, bounds);
  assert.equal(derived.splitTabIds.length, 3);
  assert.equal(derived.floatingWindows.length, 1);
  assert.equal(derived.floatingWindows[0].tabId, fourth.tab.id);
});

test('2-Split supports free ratio dragging, remembers ratio across Expand/Shrink, and Switch Sides', () => {
  const bounds = { width: 1200, height: 700 };
  let ws = makeEmptyWorkspace();
  const tA = openMaterialInOpenCanvasPure(ws, { kind: 'note', entityId: 'n1', title: 'Left Note', destination: 'split', bounds });
  ws = tA.nextState;
  const tB = openMaterialInOpenCanvasPure(ws, { kind: 'doc', entityId: 'd1', title: 'Right Doc', destination: 'split', bounds });
  ws = tB.nextState;

  // Allows free drag ratio between 25:75 and 75:25 without magnetic snap
  ws = setOpenCanvasSplitRatioPure(ws, 65.5);
  assert.equal(deriveOpenCanvasStageState(ws, bounds).splitRatio2, 65.5);
  assert.equal(deriveOpenCanvasStageState(ws, bounds).twoSplitVirtualActive, false);

  // Enforces 75:25 maximum split ratio and 25:75 minimum split ratio
  ws = setOpenCanvasSplitRatioPure(ws, 82);
  assert.equal(deriveOpenCanvasStageState(ws, bounds).splitRatio2, 75);
  assert.equal(deriveOpenCanvasStageState(ws, bounds).twoSplitVirtualActive, false);

  ws = setOpenCanvasSplitRatioPure(ws, 18);
  assert.equal(deriveOpenCanvasStageState(ws, bounds).splitRatio2, 25);

  // Expanding and shrinking back preserves the old clamped session ratio (25% / 75%)
  ws = setOpenCanvasSplitRatioPure(ws, 75);
  ws = toggleTwoSplitVirtualSpacePure(ws, true);
  assert.equal(deriveOpenCanvasStageState(ws, bounds).twoSplitVirtualActive, true);
  ws = toggleTwoSplitVirtualSpacePure(ws, false);
  assert.equal(deriveOpenCanvasStageState(ws, bounds).twoSplitVirtualActive, false);
  assert.equal(deriveOpenCanvasStageState(ws, bounds).splitRatio2, 75);

  // Verify limit notice vs overshoot auto-expand resolution helper
  assert.deepEqual(resolveSplitDividerDragPure(55.4), { clampedRatio: 55.4, edgeState: 'normal' });
  assert.deepEqual(resolveSplitDividerDragPure(22), { clampedRatio: 25, edgeState: 'limit-min' });
  assert.deepEqual(resolveSplitDividerDragPure(12), { clampedRatio: 25, edgeState: 'overshoot-expand-right' });
  assert.deepEqual(resolveSplitDividerDragPure(79), { clampedRatio: 75, edgeState: 'limit-max' });
  assert.deepEqual(resolveSplitDividerDragPure(88), { clampedRatio: 75, edgeState: 'overshoot-expand-left' });

  // Narrow viewport (<560px) still honors explicit Shrink mode (openCanvasVirtual2: false) for free ratio control
  const narrowBounds = { width: 480, height: 700 };
  ws = setOpenCanvasSplitRatioPure(ws, 42);
  assert.equal(deriveOpenCanvasStageState(ws, narrowBounds).twoSplitVirtualActive, false);
  assert.equal(deriveOpenCanvasStageState(ws, narrowBounds).splitRatio2, 42);

  // Switch Sides mirrors ratio cleanly within [25, 75]
  ws = setOpenCanvasSplitRatioPure(ws, 66.7);
  ws = switchSidesOpenCanvasPure(ws, 'horizontal');
  const derived = deriveOpenCanvasStageState(ws, bounds);
  assert.deepEqual(derived.splitTabIds, [tB.tab.id, tA.tab.id]);
  assert.equal(derived.splitRatio2, 33.3);

  const g1 = computeOpenCanvasTrackGeometry({ width: 1000, height: 600 }, 1);
  assert.equal(g1.trackX, -(g1.paneW + g1.gap));
});

test('3-Split 2D Off-Screen Peek (top-pair <-> bottom <-> expand-N), Option A Solo Full Screen, Live Full-View & Switch Item', () => {
  const bounds = { width: 1200, height: 740 };
  let ws = makeEmptyWorkspace();
  const r1 = openMaterialInOpenCanvasPure(ws, { kind: 'note', entityId: 'n1', title: 'Top 1', destination: 'split', bounds });
  ws = r1.nextState;
  const r2 = openMaterialInOpenCanvasPure(ws, { kind: 'doc', entityId: 'd1', title: 'Top 2', destination: 'split', bounds });
  ws = r2.nextState;
  const r3 = openMaterialInOpenCanvasPure(ws, { kind: 'mcq', entityId: 'm1', title: 'Bottom 3', destination: 'split', bounds });
  ws = r3.nextState;

  // Tap Bottom Peek -> glides Bottom 3 UP and Top Pair off-screen at top
  ws = focusOpenCanvasSlotPure(ws, 2);
  assert.equal(deriveOpenCanvasStageState(ws, bounds).split3Focus, 'bottom');

  // Tap Top Peek (Slot 1) -> glides Top Pair back down
  ws = focusOpenCanvasSlotPure(ws, 1);
  assert.equal(deriveOpenCanvasStageState(ws, bounds).split3Focus, 'top-pair');
  assert.equal(deriveOpenCanvasStageState(ws, bounds).focusTopSlot, 1);

  // Pull down "Release to expand" on Slot 0 -> expand-0
  ws = setOpenCanvasSplit3FocusPure(ws, 'expand-0');
  assert.equal(deriveOpenCanvasStageState(ws, bounds).split3Focus, 'expand-0');

  // Option A Non-Destructive Solo Full Screen preserves all 3 split slots
  ws = enterSoloFullScreenPure(ws, r2.tab.id);
  let derived = deriveOpenCanvasStageState(ws, bounds);
  assert.equal(derived.soloFullTabId, r2.tab.id);
  assert.equal(derived.splitTabIds.length, 3);
  ws = exitSoloFullScreenPure(ws);
  assert.equal(deriveOpenCanvasStageState(ws, bounds).soloFullTabId, null);
  assert.equal(deriveOpenCanvasStageState(ws, bounds).splitTabIds.length, 3);

  // Live Full-View zooms out all 3 real windows cleanly
  ws = toggleLiveFullViewPure(ws, true);
  assert.equal(deriveOpenCanvasStageState(ws, bounds).liveFullView, true);
  ws = toggleLiveFullViewPure(ws, false);
  assert.equal(deriveOpenCanvasStageState(ws, bounds).liveFullView, false);

  // Vertical & Horizontal Switch Sides + top row ratio + Switch Item in slot
  ws = setOpenCanvasTopRowRatioPure(ws, 68);
  assert.equal(deriveOpenCanvasStageState(ws, bounds).topRowRatio, 68);

  ws = switchSidesOpenCanvasPure(ws, 'horizontal');
  assert.deepEqual(deriveOpenCanvasStageState(ws, bounds).splitTabIds, [r2.tab.id, r1.tab.id, r3.tab.id]);

  ws = focusOpenCanvasSlotPure(ws, 0);
  ws = switchSidesOpenCanvasPure(ws, 'vertical');
  assert.deepEqual(deriveOpenCanvasStageState(ws, bounds).splitTabIds, [r3.tab.id, r1.tab.id, r2.tab.id]);

  const extra = openMaterialInOpenCanvasPure(ws, { kind: 'a4', entityId: 'a1', title: 'A4 Sheet', destination: 'floating', bounds });
  ws = extra.nextState;
  const swapped = switchSlotMaterialPure(ws, 1, extra.tab.id, bounds);
  ws = swapped.nextState;
  assert.equal(swapped.displacedToFloatTitle, 'Top 1');
  assert.equal(deriveOpenCanvasStageState(ws, bounds).splitTabIds[1], extra.tab.id);

  ws = reorderSplitSlotsOpenCanvasPure(ws, 2, 1);
  assert.deepEqual(deriveOpenCanvasStageState(ws, bounds).splitTabIds, [r3.tab.id, r2.tab.id, extra.tab.id]);
});

test('Split <-> Floating switching and Chrome tab Close cascade stage cleanly without losing state', () => {
  const bounds = { width: 1200, height: 700 };
  let ws = makeEmptyWorkspace();
  const a = openMaterialInOpenCanvasPure(ws, { kind: 'note', entityId: 'n1', title: 'Note', destination: 'split', bounds });
  ws = a.nextState;
  const b = openMaterialInOpenCanvasPure(ws, { kind: 'doc', entityId: 'd1', title: 'PDF', destination: 'split', bounds });
  ws = b.nextState;
  const c = openMaterialInOpenCanvasPure(ws, { kind: 'youtube', entityId: 'y1', title: 'YT', destination: 'split', bounds });
  ws = c.nextState;

  ws = moveTabBetweenSplitAndFloatPure(ws, b.tab.id, 'floating', { bounds }).nextState;
  let derived = deriveOpenCanvasStageState(ws, bounds);
  assert.equal(derived.mode, 'split-2');
  assert.equal(derived.floatingWindows.length, 1);
  assert.equal(derived.floatingWindows[0].tabId, b.tab.id);

  ws = moveTabBetweenSplitAndFloatPure(ws, b.tab.id, 'split', { slotIndex: 2, bounds }).nextState;
  derived = deriveOpenCanvasStageState(ws, bounds);
  assert.equal(derived.mode, 'split-3');
  assert.equal(derived.split3Focus, 'bottom');
  assert.equal(derived.floatingWindows.length, 0);

  ws = closeTabOpenCanvasPure(ws, c.tab.id);
  assert.equal(deriveOpenCanvasStageState(ws, bounds).mode, 'split-2');
  ws = closeTabOpenCanvasPure(ws, b.tab.id);
  assert.equal(deriveOpenCanvasStageState(ws, bounds).mode, 'focus');
  ws = closeTabOpenCanvasPure(ws, a.tab.id);
  assert.equal(deriveOpenCanvasStageState(ws, bounds).mode, 'empty');
});

test('Close from Screen keeps Idle tab in Chrome bar and restores onto Stage; Floating -> Split enforces mistouch gates', () => {
  const bounds = { width: 1200, height: 700 };
  let ws = makeEmptyWorkspace();
  const a = openMaterialInOpenCanvasPure(ws, { kind: 'note', entityId: 'n1', title: 'Note A', destination: 'split', bounds });
  ws = a.nextState;
  const b = openMaterialInOpenCanvasPure(ws, { kind: 'doc', entityId: 'd1', title: 'PDF B', destination: 'split', bounds });
  ws = b.nextState;
  const c = openMaterialInOpenCanvasPure(ws, { kind: 'youtube', entityId: 'y1', title: 'Video C', destination: 'floating', bounds });
  ws = c.nextState;

  // Hide split pane A from screen -> kept idle in tabs + hibernatedTabIds, split drops 2 -> 1
  ws = hideTabToIdleOpenCanvasPure(ws, a.tab.id);
  assert.equal(ws.tabs.some((t) => t.id === a.tab.id), true);
  assert.equal((ws.hibernatedTabIds || []).includes(a.tab.id), true);
  assert.equal(deriveOpenCanvasStageState(ws, bounds).mode, 'focus');
  assert.deepEqual(deriveOpenCanvasStageState(ws, bounds).splitTabIds, [b.tab.id]);

  // Hide floating window C from screen -> removed from floatingWindows, kept idle in tabs
  ws = hideTabToIdleOpenCanvasPure(ws, c.tab.id);
  assert.equal(ws.tabs.some((t) => t.id === c.tab.id), true);
  assert.equal((ws.hibernatedTabIds || []).includes(c.tab.id), true);
  assert.equal(deriveOpenCanvasStageState(ws, bounds).floatingWindows.length, 0);

  // Restoring Idle tab A via moveTabBetweenSplitAndFloatPure clears hibernated state and restores split-2
  ws = moveTabBetweenSplitAndFloatPure(ws, a.tab.id, 'split', { bounds }).nextState;
  assert.equal((ws.hibernatedTabIds || []).includes(a.tab.id), false);
  assert.equal(deriveOpenCanvasStageState(ws, bounds).mode, 'split-2');

  // Floating -> Split mistouch prevention gate
  assert.equal(
    resolveFloatingSplitDropTarget({ dragDistancePx: 30, dwellMs: 400, candidateZone: 'slot-0', viaExplicitDockChip: true }),
    null
  );
  assert.equal(
    resolveFloatingSplitDropTarget({ dragDistancePx: 80, dwellMs: 90, candidateZone: 'slot-0', viaExplicitDockChip: false }),
    null
  );
  assert.equal(
    resolveFloatingSplitDropTarget({ dragDistancePx: 80, dwellMs: 170, candidateZone: 'slot-1', viaExplicitDockChip: false }),
    'slot-1'
  );
  assert.equal(
    resolveFloatingSplitDropTarget({ dragDistancePx: 60, dwellMs: 0, candidateZone: 'slot-2', viaExplicitDockChip: true }),
    'slot-2'
  );
});
