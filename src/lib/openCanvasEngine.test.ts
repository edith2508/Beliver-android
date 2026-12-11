import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyCanvasSettingsToWorkspacePure,
  clearAllDockedTabsToIdlePure,
  closeTabOpenCanvasPure,
  computeOpenCanvasTrackGeometry,
  deriveOpenCanvasStageState,
  dismissDockedTabToIdlePure,
  enterSoloFullScreenPure,
  exitSoloFullScreenPure,
  focusOpenCanvasSlotPure,
  hideTabToIdleOpenCanvasPure,
  MAX_OPEN_CANVAS_SPLITS,
  moveTabBetweenSplitAndFloatPure,
  openMaterialInOpenCanvasPure,
  parkTabToBottomDockPure,
  reorderSplitSlotsOpenCanvasPure,
  resolveFloatingEdgeDockSide,
  resolveFloatingSplitDropTarget,
  resolveSplitDividerDragPure,
  setOpenCanvasSplit3FocusPure,
  setOpenCanvasSplitRatioPure,
  setOpenCanvasTopRowRatioPure,
  shouldAutoOpenCanvasLaunchpad,
  shouldCollapseBottomDockOnOutsideTouch,
  swapDockedTabToStagePure,
  switchSidesOpenCanvasPure,
  switchSlotMaterialPure,
  toggleLiveFullViewPure,
  toggleTwoSplitVirtualSpacePure,
} from './openCanvasEngine';
import {
  DEFAULT_CANVAS_STUDY_SETTINGS,
  groupCanvasTabsByTierPure,
  sanitizeCanvasStudySettings,
} from './canvasSettingsEngine';
import { getFaviconUrlForSite } from './canvasBrowserEngine';
import type { CanvasStudySettings, CanvasWorkspaceState } from '../types/study';

function makeEmptyWorkspace(settingsPatch?: Partial<CanvasStudySettings>): CanvasWorkspaceState {
  return {
    tabs: [],
    paneTabIds: [null, null, null, null],
    activePaneIndex: 0,
    layoutMode: 'single',
    splitRatio: 50,
    splitTree: { id: 'leaf-0', type: 'leaf', tabId: null },
    activeSplitLeafId: 'leaf-0',
    floatingWindows: [],
    dockedTabIds: [],
    supportingTabIds: [],
    extendedWindows: [],
    canvasSettings: settingsPatch ? { ...DEFAULT_CANVAS_STUDY_SETTINGS, ...settingsPatch } : undefined,
    openCanvasVirtual2: false,
    openCanvasFocusSlot: 0,
    openCanvasTopRowRatio: 60,
    openCanvasSplit3Focus: 'top-pair',
    openCanvasSoloFullTabId: null,
    openCanvasLiveFullView: false,
  };
}

function makeClassic3SplitWorkspace(): CanvasWorkspaceState {
  return makeEmptyWorkspace({
    splitMode: 'three-split-classic',
  });
}

test('3-Split Classic fallback auto-adapts 0 -> 1 Focus -> 2 Split -> 3 Split (default top-pair + off-screen bottom), 4th -> Float', () => {
  const bounds = { width: 1280, height: 760 };
  let ws = makeClassic3SplitWorkspace();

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

  // 4th opens as Floating Window in 3-Split Classic mode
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

test('3-Split Classic 2D Off-Screen Peek (top-pair <-> bottom <-> expand-N), Option A Solo Full Screen, Live Full-View & Switch Item', () => {
  const bounds = { width: 1200, height: 740 };
  let ws = makeClassic3SplitWorkspace();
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

test('3-Split Classic Split <-> Floating switching and Chrome tab Close cascade stage cleanly without losing state', () => {
  const bounds = { width: 1200, height: 700 };
  let ws = makeClassic3SplitWorkspace();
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

test('Canvas Study v2 default 2-Split + Bottom Dock parks overflow screens, preserves 1-tap swap memory, and dismiss-to-Idle never closes tab', () => {
  const bounds = { width: 1280, height: 760 };
  let ws = makeEmptyWorkspace();

  const s1 = openMaterialInOpenCanvasPure(ws, { kind: 'note', entityId: 'n1', title: 'Notes S1', destination: 'split', bounds });
  ws = s1.nextState;
  const s2 = openMaterialInOpenCanvasPure(ws, { kind: 'doc', entityId: 'd1', title: 'PDF S2', destination: 'split', bounds });
  ws = s2.nextState;

  let derived = deriveOpenCanvasStageState(ws, bounds);
  assert.equal(derived.mode, 'split-2');
  assert.equal(derived.maxSplitSlots, 2);
  assert.deepEqual(derived.splitTabIds, [s1.tab.id, s2.tab.id]);
  assert.deepEqual(derived.dockedTabIds, []);

  // Opening 3rd tab in 2-Split + Dock parks 3rd screen directly in Bottom Dock while S1 & S2 remain on stage
  const s3 = openMaterialInOpenCanvasPure(ws, { kind: 'web', entityId: 'b1', title: 'Browser 3', destination: 'split', bounds });
  ws = s3.nextState;
  assert.equal(s3.overflowedToDock, true);
  derived = deriveOpenCanvasStageState(ws, bounds);
  assert.equal(derived.mode, 'split-2');
  assert.deepEqual(derived.splitTabIds, [s1.tab.id, s2.tab.id]);
  assert.deepEqual(derived.dockedTabIds, [s3.tab.id]);

  // 1-tap swap from Bottom Dock (default LRU policy keeps active S2 and swaps S1, or explicit targetSlot=1 swaps S2)
  const swapRes = swapDockedTabToStagePure(ws, s3.tab.id, { targetSlot: 1 });
  ws = swapRes.nextState;
  assert.equal(swapRes.displacedToDockTitle, 'PDF S2');
  derived = deriveOpenCanvasStageState(ws, bounds);
  assert.deepEqual(derived.splitTabIds, [s1.tab.id, s3.tab.id]);
  assert.deepEqual(derived.dockedTabIds, [s2.tab.id]);

  // Dismissing a tile from Bottom Dock MUST move it to Idle in Top Bar — NEVER close/delete the tab
  ws = dismissDockedTabToIdlePure(ws, s2.tab.id);
  derived = deriveOpenCanvasStageState(ws, bounds);
  assert.deepEqual(derived.dockedTabIds, []);
  assert.equal(ws.tabs.some((t) => t.id === s2.tab.id), true);
  assert.equal((ws.hibernatedTabIds || []).includes(s2.tab.id), true);

  // Parking S1 directly to Bottom Dock + Clear All Docked to Idle
  ws = parkTabToBottomDockPure(ws, s1.tab.id).nextState;
  assert.deepEqual(deriveOpenCanvasStageState(ws, bounds).dockedTabIds, [s1.tab.id]);
  ws = clearAllDockedTabsToIdlePure(ws);
  assert.deepEqual(deriveOpenCanvasStageState(ws, bounds).dockedTabIds, []);
  assert.equal(ws.tabs.some((t) => t.id === s1.tab.id), true);
});

test('Canvas Study v2 Swap Policies (lru, active-slot, secondary-slot) and Mode Switching (3-Split Classic -> 2-Split + Dock)', () => {
  const bounds = { width: 1280, height: 760 };

  let ws = makeEmptyWorkspace({ dockSwapPolicy: 'lru' });
  const a1 = openMaterialInOpenCanvasPure(ws, { kind: 'note', entityId: 'n1', title: 'S1', destination: 'split', bounds });
  ws = a1.nextState;
  const a2 = openMaterialInOpenCanvasPure(ws, { kind: 'doc', entityId: 'd1', title: 'S2', destination: 'split', bounds });
  ws = a2.nextState;
  const a3 = openMaterialInOpenCanvasPure(ws, { kind: 'web', entityId: 'w1', title: 'Docked', destination: 'dock', bounds });
  ws = a3.nextState;

  // Focus S1 explicitly -> LRU swaps non-active slot S2
  ws = focusOpenCanvasSlotPure(ws, 0);
  ws = swapDockedTabToStagePure(ws, a3.tab.id).nextState;
  assert.deepEqual(deriveOpenCanvasStageState(ws, bounds).splitTabIds, [a1.tab.id, a3.tab.id]);
  assert.deepEqual(deriveOpenCanvasStageState(ws, bounds).dockedTabIds, [a2.tab.id]);

  // Mode Switch: 3-Split Classic with 3 active panes -> 2-Split + Dock smoothly parks S3 into Bottom Dock
  let ws3 = makeClassic3SplitWorkspace();
  const c1 = openMaterialInOpenCanvasPure(ws3, { kind: 'note', entityId: 'n1', title: 'C1', destination: 'split', bounds });
  ws3 = c1.nextState;
  const c2 = openMaterialInOpenCanvasPure(ws3, { kind: 'doc', entityId: 'd1', title: 'C2', destination: 'split', bounds });
  ws3 = c2.nextState;
  const c3 = openMaterialInOpenCanvasPure(ws3, { kind: 'web', entityId: 'w1', title: 'C3', destination: 'split', bounds });
  ws3 = c3.nextState;
  assert.equal(deriveOpenCanvasStageState(ws3, bounds).splitTabIds.length, 3);

  const switched = applyCanvasSettingsToWorkspacePure(ws3, { splitMode: 'two-split-dock' });
  ws3 = switched.nextState;
  assert.equal(switched.parkedThirdTitle, 'C3');
  const d = deriveOpenCanvasStageState(ws3, bounds);
  assert.equal(d.mode, 'split-2');
  assert.deepEqual(d.splitTabIds, [c1.tab.id, c2.tab.id]);
  assert.deepEqual(d.dockedTabIds, [c3.tab.id]);
});

test('Top Bar Tier Grouping, CanvasSettings sanitization, and Favicon 404 Guard', () => {
  const tabs = [
    { id: 't-idle', kind: 'note' as const, entityId: 'n4', title: 'Idle Tab' },
    { id: 't-s1', kind: 'note' as const, entityId: 'n1', title: 'Active S1' },
    { id: 't-float', kind: 'youtube' as const, entityId: 'y1', title: 'Float Video' },
    { id: 't-dock', kind: 'doc' as const, entityId: 'd1', title: 'Docked PDF' },
    { id: 't-s2', kind: 'web' as const, entityId: 'w1', title: 'Active S2' },
  ];

  const grouped = groupCanvasTabsByTierPure({
    tabs,
    splitTabIds: ['t-s1', 't-s2'],
    dockedTabIds: ['t-dock'],
    floatingTabIds: ['t-float'],
    groupByTier: true,
  });
  assert.deepEqual(
    grouped.map((g) => ({ tier: g.tier, ids: g.tabs.map((t) => t.id) })),
    [
      { tier: 'active', ids: ['t-s1', 't-s2'] },
      { tier: 'dock', ids: ['t-dock'] },
      { tier: 'floating', ids: ['t-float'] },
      { tier: 'idle', ids: ['t-idle'] },
    ]
  );

  // Settings sanitizer falls back cleanly on unknown values
  const sanitized = sanitizeCanvasStudySettings({
    splitMode: 'invalid' as never,
    dockHoverRevealMs: 9999 as never,
    dockMaxParked: 99 as never,
  });
  assert.equal(sanitized.splitMode, 'two-split-dock');
  assert.equal(sanitized.dockHoverRevealMs, 350);
  assert.equal(sanitized.dockMaxParked, 8);

  // Favicon guard suppresses known 404 domains (nptel.ac.in, localhost) while preserving valid sites
  assert.equal(getFaviconUrlForSite('https://nptel.ac.in/courses'), null);
  assert.equal(getFaviconUrlForSite('http://localhost:3000'), null);
  assert.ok(getFaviconUrlForSite('https://en.wikipedia.org/wiki/Physics')?.includes('google.com/s2/favicons'));
});

test('Top-Bottom (stacked) 2-Split supports Expand Mode, free ratio dragging, and Browser Policy settings normalization', () => {
  const bounds = { width: 1200, height: 800 };
  let ws = makeEmptyWorkspace({
    narrowSplitOrientation: 'stacked',
    browserYoutubePolicy: 'auto-send-to-player',
    browserLinkOpenPolicy: 'split-stage',
    browserClipConnectionPolicy: 'auto-append-companion-note',
    browserBackgroundPolicy: 'keep-warm',
  });

  const t1 = openMaterialInOpenCanvasPure(ws, { kind: 'note', entityId: 'n1', title: 'Top Note', destination: 'split', bounds });
  ws = t1.nextState;
  const t2 = openMaterialInOpenCanvasPure(ws, { kind: 'doc', entityId: 'd1', title: 'Bottom PDF', destination: 'split', bounds });
  ws = t2.nextState;

  let derived = deriveOpenCanvasStageState(ws, bounds);
  assert.equal(derived.mode, 'split-2');
  assert.equal(derived.settings.narrowSplitOrientation, 'stacked');
  assert.equal(derived.narrowStackedSplit, true);
  assert.equal(derived.twoSplitVirtualActive, false);

  // Toggling Expand Mode in stacked Top-Bottom view activates twoSplitVirtualActive
  ws = toggleTwoSplitVirtualSpacePure(ws, true);
  derived = deriveOpenCanvasStageState(ws, bounds);
  assert.equal(derived.twoSplitVirtualActive, true);

  // Focusing Top (0) vs Bottom (1) updates focusTopSlot for horizontal peek strip
  ws = focusOpenCanvasSlotPure(ws, 0);
  assert.equal(deriveOpenCanvasStageState(ws, bounds).focusTopSlot, 0);
  ws = focusOpenCanvasSlotPure(ws, 1);
  assert.equal(deriveOpenCanvasStageState(ws, bounds).focusTopSlot, 1);

  // Browser policy sanitizer preserves valid policies and resets invalid values
  const sanitized = sanitizeCanvasStudySettings({
    browserYoutubePolicy: 'auto-send-to-player',
    browserLinkOpenPolicy: 'bottom-dock',
    browserClipConnectionPolicy: 'prompt-target',
    browserBackgroundPolicy: 'pause-background',
  });
  assert.equal(sanitized.browserYoutubePolicy, 'auto-send-to-player');
  assert.equal(sanitized.browserLinkOpenPolicy, 'bottom-dock');
  assert.equal(sanitized.browserClipConnectionPolicy, 'prompt-target');
  assert.equal(sanitized.browserBackgroundPolicy, 'pause-background');

  const fallback = sanitizeCanvasStudySettings({
    browserYoutubePolicy: 'invalid' as never,
    browserLinkOpenPolicy: 'invalid' as never,
    browserClipConnectionPolicy: 'invalid' as never,
    browserBackgroundPolicy: 'invalid' as never,
  });
  assert.equal(fallback.browserYoutubePolicy, 'show-player-button');
  assert.equal(fallback.browserLinkOpenPolicy, 'same-tab');
  assert.equal(fallback.browserClipConnectionPolicy, 'auto-append-companion-note');
  assert.equal(fallback.browserBackgroundPolicy, 'keep-warm');
});

test('shouldAutoOpenCanvasLaunchpad blocks auto-open whenever any tab exists in top bar (idle, docked, floating, or minimized)', () => {
  // Truly empty workspace (0 split, 0 top bar tabs) -> auto-opens
  assert.equal(
    shouldAutoOpenCanvasLaunchpad({
      splitTabCount: 0,
      totalTopBarTabCount: 0,
      prevSplitCount: null,
      dismissed: false,
    }),
    true
  );
  // Closing last tab completely (1 -> 0 split AND 0 top bar tabs) -> auto-opens
  assert.equal(
    shouldAutoOpenCanvasLaunchpad({
      splitTabCount: 0,
      totalTopBarTabCount: 0,
      prevSplitCount: 1,
      dismissed: false,
    }),
    true
  );
  // 0 split tabs, but idle / docked / floating / minimized floating tab exists in top bar -> MUST NOT auto-open
  assert.equal(
    shouldAutoOpenCanvasLaunchpad({
      splitTabCount: 0,
      totalTopBarTabCount: 1,
      prevSplitCount: 1,
      dismissed: false,
    }),
    false
  );
  assert.equal(
    shouldAutoOpenCanvasLaunchpad({
      splitTabCount: 0,
      totalTopBarTabCount: 3,
      prevSplitCount: null,
      dismissed: false,
    }),
    false
  );
  // Dismissed stays closed
  assert.equal(
    shouldAutoOpenCanvasLaunchpad({
      splitTabCount: 0,
      totalTopBarTabCount: 0,
      prevSplitCount: null,
      dismissed: true,
    }),
    false
  );
});

test('shouldCollapseBottomDockOnOutsideTouch collapses unpinned dock on any outside tap and respects pinned state', () => {
  assert.equal(
    shouldCollapseBottomDockOnOutsideTouch({
      dockPinned: false,
      revealed: true,
      dockedCount: 2,
      insideDock: false,
      insideDockMenu: false,
    }),
    true
  );
  // Inside dock or dock menu does NOT collapse
  assert.equal(
    shouldCollapseBottomDockOnOutsideTouch({
      dockPinned: false,
      revealed: true,
      dockedCount: 2,
      insideDock: true,
      insideDockMenu: false,
    }),
    false
  );
  assert.equal(
    shouldCollapseBottomDockOnOutsideTouch({
      dockPinned: false,
      revealed: true,
      dockedCount: 2,
      insideDock: false,
      insideDockMenu: true,
    }),
    false
  );
  // Pinned dock NEVER collapses on outside touch
  assert.equal(
    shouldCollapseBottomDockOnOutsideTouch({
      dockPinned: true,
      revealed: true,
      dockedCount: 2,
      insideDock: false,
      insideDockMenu: false,
    }),
    false
  );
});

test('expanded mode side-switch swaps expanded pane with off-screen peek rail while keeping active pane focused', () => {
  const bounds = { width: 1280, height: 800 };
  let ws = makeEmptyWorkspace();
  ws = openMaterialInOpenCanvasPure(ws, {
    kind: 'web',
    entityId: 'browser-1',
    title: 'Browser',
    url: 'https://example.com',
    destination: 'split',
    bounds,
  }).nextState;
  ws = openMaterialInOpenCanvasPure(ws, {
    kind: 'note',
    entityId: 'n1',
    title: 'Notes',
    destination: 'split',
    bounds,
  }).nextState;
  ws = toggleTwoSplitVirtualSpacePure(ws, true);
  ws = focusOpenCanvasSlotPure(ws, 0);

  let derived = deriveOpenCanvasStageState(ws, bounds);
  assert.equal(derived.twoSplitVirtualActive, true);
  assert.equal(derived.focusTopSlot, 0);
  const firstId = derived.splitTabIds[0];
  const secondId = derived.splitTabIds[1];

  // Clicking the bottom side-switch arrow on the off-screen rail swaps sides cleanly
  ws = switchSidesOpenCanvasPure(ws, 'horizontal');
  derived = deriveOpenCanvasStageState(ws, bounds);
  assert.equal(derived.twoSplitVirtualActive, true);
  assert.equal(derived.splitTabIds[0], secondId);
  assert.equal(derived.splitTabIds[1], firstId);
  assert.equal(derived.focusTopSlot, 1);
});

test('resolveFloatingEdgeDockSide reliably detects right/left edge docking by pointer proximity or window overhang without bezel conflict', () => {
  // Dragging near right edge (within 56px — well inside Android's 24px system-back bezel!)
  assert.equal(
    resolveFloatingEdgeDockSide({
      dragDistancePx: 140,
      clientX: 1200,
      layerLeft: 240,
      layerRight: 1240,
      rawWindowLeft: 700,
      rawWindowRight: 1140,
      boundsWidth: 1000,
      overExplicitSplitChip: false,
    }),
    'right'
  );

  // Dragging by CENTER of a 440px floating titlebar: pointer is 150px left of right bezel,
  // but rawWindowRight overhangs boundsWidth by 80px -> smoothly docks to right rail!
  assert.equal(
    resolveFloatingEdgeDockSide({
      dragDistancePx: 180,
      clientX: 1090,
      layerLeft: 240,
      layerRight: 1240,
      rawWindowLeft: 640,
      rawWindowRight: 1080,
      boundsWidth: 1000,
      overExplicitSplitChip: false,
    }),
    'right'
  );

  // Left edge docking via pointer or overhang
  assert.equal(
    resolveFloatingEdgeDockSide({
      dragDistancePx: 120,
      clientX: 285,
      layerLeft: 240,
      layerRight: 1240,
      rawWindowLeft: 10,
      rawWindowRight: 450,
      boundsWidth: 1000,
      overExplicitSplitChip: false,
    }),
    'left'
  );
  assert.equal(
    resolveFloatingEdgeDockSide({
      dragDistancePx: 160,
      clientX: 400,
      layerLeft: 240,
      layerRight: 1240,
      rawWindowLeft: -80,
      rawWindowRight: 360,
      boundsWidth: 1000,
      overExplicitSplitChip: false,
    }),
    'left'
  );

  // Explicit top split dock chip always wins over edge dock
  assert.equal(
    resolveFloatingEdgeDockSide({
      dragDistancePx: 160,
      clientX: 1220,
      layerLeft: 240,
      layerRight: 1240,
      rawWindowLeft: 720,
      rawWindowRight: 1160,
      boundsWidth: 1000,
      overExplicitSplitChip: true,
    }),
    null
  );

  // Short drag (< 48px) never triggers mistouch dock
  assert.equal(
    resolveFloatingEdgeDockSide({
      dragDistancePx: 30,
      clientX: 1225,
      layerLeft: 240,
      layerRight: 1240,
      rawWindowLeft: 720,
      rawWindowRight: 1160,
      boundsWidth: 1000,
      overExplicitSplitChip: false,
    }),
    null
  );
});



