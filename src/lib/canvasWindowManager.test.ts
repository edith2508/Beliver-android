import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyStudioPaneDropPure,
  bringFloatingWindowToFront,
  clampFloatingRect,
  closeTabAndUpdateState,
  computeAnchoredZoomScroll,
  computeFloatingLayerZOrder,
  createSavedWorkspacePresetPure,
  dockFloatingWindowToPaneState,
  floatTabWindowState,
  gatherAllStudioWindowsPure,
  groupAndSortTabs,
  migrateLegacyAnnotation,
  normalizeCanvasWorkspace,
  openItemInCanvasState,
  reopenClosedTabFromStack,
  reorderCanvasTabs,
  resolveAudioPolicyPauseTargets,
  resolveTripleSplitRatios,
  restoreSavedWorkspacePresetPure,
  sendFloatingWindowToBack,
  snapFloatingRect,
  suggestResponsiveLayout,
  toggleExpandStudioPanePure,
  toggleStudioFullViewPanePure,
} from './canvasWindowManager';
import type { CanvasWorkspaceState } from '../types/study';

function makeBaseState(): CanvasWorkspaceState {
  return normalizeCanvasWorkspace({
    tabs: [
      { id: 't-note', kind: 'note', entityId: 'n1', title: 'AS 21 Notes', subjectId: 'sub1' },
      {
        id: 't-yt',
        kind: 'youtube',
        entityId: 'r1',
        title: 'Consolidation Lecture',
        url: 'https://www.youtube.com/watch?v=M7lc1UVf-VE',
        subjectId: 'sub1',
      },
      { id: 't-doc', kind: 'doc', entityId: 'r2', title: 'ICAI Study Mat PDF', subjectId: 'sub2' },
    ],
    paneTabIds: ['t-note', 't-yt', null, null],
    activePaneIndex: 0,
    layoutMode: 'dual-v',
    splitRatio: 50,
  });
}

test('openItemInCanvasState respects active-pane, new-pane, floating, and new-tab destinations', () => {
  const base = makeBaseState();

  // Floating destination keeps current pane assignments intact and opens a floating window
  const floated = openItemInCanvasState(base, {
    kind: 'flashcard',
    entityId: 'fc1',
    title: 'AS 21 Cards',
    targetPane: 'floating',
    bounds: { width: 1200, height: 700 },
  });
  assert.equal(floated.floatingWindows?.length, 1);
  assert.equal(floated.paneTabIds[0], 't-note');
  assert.equal(floated.tabs.some((t) => t.kind === 'flashcard'), true);

  // New-pane from single layout expands to dual-v and places into pane 2
  const single = normalizeCanvasWorkspace({ ...base, layoutMode: 'single', paneTabIds: ['t-note', null, null, null] });
  const split = openItemInCanvasState(single, {
    kind: 'mcq',
    entityId: 'mq1',
    title: 'AS 21 MCQs',
    targetPane: 'new-pane',
  });
  assert.equal(split.layoutMode, 'dual-v');
  assert.equal(split.activePaneIndex, 1);
  assert.equal(split.tabs.find((t) => t.id === split.paneTabIds[1])?.kind, 'mcq');

  // New-tab places into active pane when unseen
  const newTab = openItemInCanvasState(base, {
    kind: 'a4',
    entityId: 'n1',
    title: 'A4 Sheet',
    targetPane: 'new-tab',
  });
  assert.equal(newTab.tabs.find((t) => t.id === newTab.paneTabIds[0])?.kind, 'a4');
});

test('auto-floats playing YouTube video when replaced in a pane, and leaves paused video closed unless configured', () => {
  const playingBase = makeBaseState();
  playingBase.videoSessions = {
    'yt:M7lc1UVf-VE': {
      key: 'yt:M7lc1UVf-VE',
      tabId: 't-yt',
      seconds: 145,
      playbackState: 'playing',
    },
  };

  // Switch active pane to 1 and open t-doc there -> t-yt leaves visible pane while playing!
  const focusedPane1 = { ...playingBase, activePaneIndex: 1 as const };
  const afterReplace = openItemInCanvasState(focusedPane1, {
    kind: 'doc',
    entityId: 'r2',
    title: 'ICAI Study Mat PDF',
    targetPane: 'active-pane',
    bounds: { width: 1200, height: 700 },
  });

  const mini = afterReplace.floatingWindows?.find((w) => w.tabId === 't-yt');
  assert.ok(mini, 'Playing YouTube window should automatically float into mini-window');
  assert.equal(mini?.autoFloatedVideo, true);

  // Docking the auto-floated video back into pane 1 clears its auto-floated mini-window
  const docked = dockFloatingWindowToPaneState(afterReplace, 't-yt', 1);
  assert.equal(docked.paneTabIds[1], 't-yt');
  assert.equal(docked.floatingWindows?.some((w) => w.tabId === 't-yt'), false);

  // Paused YouTube video must NOT auto-float by default
  const pausedBase = makeBaseState();
  pausedBase.activePaneIndex = 1;
  pausedBase.videoSessions = {
    'yt:M7lc1UVf-VE': {
      key: 'yt:M7lc1UVf-VE',
      tabId: 't-yt',
      seconds: 40,
      playbackState: 'paused',
    },
  };
  const afterPausedReplace = openItemInCanvasState(pausedBase, {
    kind: 'doc',
    entityId: 'r2',
    title: 'ICAI Study Mat PDF',
    targetPane: 'active-pane',
  });
  assert.equal(afterPausedReplace.floatingWindows?.length || 0, 0);
});

test('floating window clamping, edge snapping, and z-ordering keep windows inside workspace', () => {
  const clamped = clampFloatingRect({ x: 2000, y: -50, w: 400, h: 300 }, { width: 1000, height: 600 });
  assert.ok(clamped.x + clamped.w <= 1000);
  assert.ok(clamped.y >= 6);

  const snapped = snapFloatingRect({ x: 10, y: 12, w: 360, h: 240 }, { width: 1000, height: 600 }, 18);
  assert.equal(snapped.rect.x, 8);
  assert.equal(snapped.rect.y, 8);
  assert.equal(snapped.snappedSide, 'left');

  const w1 = floatTabWindowState(makeBaseState(), 't-doc', { width: 1000, height: 600 });
  const w2 = floatTabWindowState(w1, 't-yt', { width: 1000, height: 600 });
  const brought = bringFloatingWindowToFront(w2.floatingWindows, 't-doc');
  const zDoc = brought.find((w) => w.tabId === 't-doc')!.zIndex;
  const zYt = brought.find((w) => w.tabId === 't-yt')!.zIndex;
  assert.ok(zDoc > zYt);

  const zOrder = computeFloatingLayerZOrder(brought);
  assert.ok(zOrder.slotZMap['t-yt'] === zOrder.windowZMap['t-yt'] + 1);
  assert.ok(zOrder.windowZMap['t-doc'] > zOrder.slotZMap['t-yt']);
  assert.ok(zOrder.windowZMap['t-doc'] >= 40 && zOrder.slotZMap['t-doc'] < 65);

  const sentBack = sendFloatingWindowToBack(brought, 't-doc');
  assert.ok(sentBack.find((w) => w.tabId === 't-doc')!.zIndex < zYt);
});

test('closeTabAndUpdateState and reopenClosedTabFromStack preserve recovery stack', () => {
  const base = makeBaseState();
  const { nextState, closedTab } = closeTabAndUpdateState(base, 't-doc');
  assert.equal(closedTab?.id, 't-doc');
  assert.equal(nextState.tabs.some((t) => t.id === 't-doc'), false);
  assert.equal(nextState.closedTabs?.[0].id, 't-doc');

  const { nextState: restored, reopened } = reopenClosedTabFromStack(nextState);
  assert.equal(reopened?.id, 't-doc');
  assert.equal(restored.tabs.some((t) => t.id === 't-doc'), true);
  assert.equal(restored.paneTabIds[0], 't-doc');
});

test('computeAnchoredZoomScroll keeps pinch/wheel focal coordinate pinned smoothly', () => {
  const out = computeAnchoredZoomScroll({
    oldZoom: 1,
    newZoom: 2,
    focalViewportX: 250,
    focalViewportY: 180,
    scrollLeft: 100,
    scrollTop: 50,
  });
  // Before zoom: content point = (350, 230). At 2x zoom, point = (700, 460).
  // Minus viewport offset (250, 180) => scroll = (450, 280)
  assert.deepEqual(out, { scrollLeft: 450, scrollTop: 280 });
});

test('triple split ratios, responsive fallback, tab reordering, and grouping behave deterministically', () => {
  const ratios = resolveTripleSplitRatios(50, 40);
  assert.equal(ratios[0] + ratios[1] + ratios[2], 100);
  assert.ok(ratios.every((r) => r >= 18));

  assert.equal(suggestResponsiveLayout('triple', 400).effectiveLayout, 'dual-h');
  assert.equal(suggestResponsiveLayout('triple', 1300).effectiveLayout, 'triple');

  const base = makeBaseState();
  const reordered = reorderCanvasTabs(base.tabs, 't-doc', 't-note');
  assert.deepEqual(
    reordered.map((t) => t.id),
    ['t-doc', 't-note', 't-yt']
  );

  const grouped = groupAndSortTabs(
    base.tabs,
    'subject',
    [
      { id: 'sub1', name: 'Accounting', code: 'ACC', examDate: '' },
      { id: 'sub2', name: 'Law', code: 'LAW', examDate: '' },
    ],
    []
  );
  assert.equal(grouped.length, 2);
  assert.equal(grouped[0].groupLabel, 'ACC');
});

test('audio policy pause targets & saved workspace preset roundtrip & annotation migration', () => {
  const base = makeBaseState();
  const pauseTargets = resolveAudioPolicyPauseTargets({
    policy: 'pause-others',
    startingKey: 'yt:M7lc1UVf-VE',
    sessions: {
      'yt:M7lc1UVf-VE': { key: 'yt:M7lc1UVf-VE', tabId: 't-yt', seconds: 10, playbackState: 'playing' },
      'yt:other': { key: 'yt:other', tabId: 't-yt2', seconds: 42, playbackState: 'playing' },
    },
    floatingTabIds: new Set(),
    tabs: base.tabs,
  });
  assert.deepEqual(pauseTargets, ['yt:other']);

  const preset = createSavedWorkspacePresetPure(base, 'Revision Setup');
  const modified = {
    ...base,
    layoutMode: 'single' as const,
    paneTabIds: ['t-doc', null, null, null] as [string | null, string | null, string | null, string | null],
  };
  const restored = restoreSavedWorkspacePresetPure(modified, preset);
  assert.equal(restored.layoutMode, 'dual-v');
  assert.equal(restored.paneTabIds[0], 't-note');

  const migrated = migrateLegacyAnnotation({
    id: 'a1',
    page: 2,
    xPct: 12,
    yPct: 30,
    wPct: 40,
    hPct: 10,
    color: '#fde047',
  });
  assert.equal(migrated.kind, 'highlight');
  assert.equal(migrated.page, 2);
});

test('OpenCanvas expand/full-view and gatherAllStudioWindowsPure unify floating & full-view panes cleanly', () => {
  let state = makeBaseState();
  state.tabViewStates = {
    't-note': { scrollTop: 420 },
    't-yt': { docZoom: 1 },
  };

  // Expand pane 0, then toggle full-view on pane 1
  const expanded = toggleExpandStudioPanePure(state, 0);
  assert.equal(expanded.expandedPaneIndex, 0);
  assert.equal(expanded.studioFullViewPaneIndex, null);

  const fullView = toggleStudioFullViewPanePure(expanded, 1);
  assert.equal(fullView.studioFullViewPaneIndex, 1);
  assert.equal(fullView.expandedPaneIndex, null);

  // Float t-doc (unminimized) and open an extra minimized window (which stays minimized when gathered)
  let withFloat = floatTabWindowState(fullView, 't-doc', { width: 1200, height: 700 });
  withFloat = normalizeCanvasWorkspace({
    ...withFloat,
    floatingWindows: (withFloat.floatingWindows || []).map((fw) =>
      fw.tabId === 't-doc' ? { ...fw, opacity: 0.65 } : fw
    ),
  });
  assert.equal(withFloat.floatingWindows?.[0].opacity, 0.65);

  const gathered = gatherAllStudioWindowsPure(withFloat);
  assert.equal(gathered.expandedPaneIndex, null);
  assert.equal(gathered.studioFullViewPaneIndex, null);
  assert.equal(gathered.layoutMode, 'triple');
  assert.equal(gathered.paneTabIds[2], 't-doc');
  assert.equal(gathered.floatingWindows?.length || 0, 0);
  assert.equal(gathered.tabViewStates?.['t-note']?.scrollTop, 420);
});

test('applyStudioPaneDropPure splits single to dual-v/dual-h, promotes dual-v to triple, and swaps panes cleanly', () => {
  const base = makeBaseState();
  const single = normalizeCanvasWorkspace({
    ...base,
    layoutMode: 'single',
    paneTabIds: ['t-note', null, null, null],
  });

  // Drop t-yt onto bottom zone of single pane -> creates dual-h with t-note top, t-yt bottom
  const stacked = applyStudioPaneDropPure(single, {
    tabId: 't-yt',
    targetPaneIndex: 0,
    zone: 'bottom',
  });
  assert.equal(stacked.layoutMode, 'dual-h');
  assert.equal(stacked.paneTabIds[0], 't-note');
  assert.equal(stacked.paneTabIds[1], 't-yt');

  // Drop t-doc onto right zone of dual-v -> promotes cleanly to 2+1 triple
  const tripled = applyStudioPaneDropPure(base, {
    tabId: 't-doc',
    targetPaneIndex: 1,
    zone: 'right',
  });
  assert.equal(tripled.layoutMode, 'triple');
  assert.equal(tripled.paneTabIds[2], 't-doc');

  // Drag pane 0 center onto pane 2 -> swaps panes 0 and 2
  const swapped = applyStudioPaneDropPure(tripled, {
    tabId: 't-note',
    sourcePaneIndex: 0,
    targetPaneIndex: 2,
    zone: 'center',
  });
  assert.equal(swapped.paneTabIds[2], 't-note');
  assert.equal(swapped.paneTabIds[0], 't-doc');
});

test('workspace normalization preserves board viewMode, migrates 3-pane arrays to 4 panes, and clamps split ratios', () => {
  const legacyBoard = normalizeCanvasWorkspace({
    viewMode: 'board',
    splitRatio: 12,
    paneTabIds: ['t1', null, null] as unknown as CanvasWorkspaceState['paneTabIds'],
    tabs: [{ id: 't1', kind: 'note', entityId: 'n1', title: 'Board Note' }],
  });
  assert.equal(legacyBoard.viewMode, 'board');
  assert.equal(legacyBoard.paneTabIds.length, 4);
  assert.equal(legacyBoard.splitRatio, 15);

  const wideRight = normalizeCanvasWorkspace({
    viewMode: 'studio',
    splitRatio: 92,
  });
  assert.equal(wideRight.splitRatio, 85);
});

import {
  applySmartWorkspaceTemplatePure,
  deleteSavedWorkspacePresetPure,
  detectPaneDropConflict,
  getVisiblePaneCount,
  redoWorkspaceLayout,
  renameSavedWorkspacePresetPure,
  resetCanvasLayoutPure,
  resolveResponsiveWorkspacePresentation,
  snapFloatingRectWithSiblings,
  swapCanvasPanes,
  toggleFloatingPinOnTop,
  undoWorkspaceLayout,
} from './canvasWindowManager';

test('Canvas 2.0 responsive presentation adapts quad/triple cleanly across viewports without mutating state', () => {
  assert.equal(getVisiblePaneCount('quad'), 4);
  assert.equal(getVisiblePaneCount('triple-col'), 3);
  assert.equal(getVisiblePaneCount('triple-row'), 3);

  const desktop = resolveResponsiveWorkspacePresentation({ layoutMode: 'quad', viewportWidth: 1440 });
  assert.equal(desktop.deviceClass, 'desktop');
  assert.equal(desktop.effectiveLayout, 'quad');
  assert.equal(desktop.maxVisiblePanes, 4);

  const laptop = resolveResponsiveWorkspacePresentation({ layoutMode: 'quad', viewportWidth: 1080 });
  assert.equal(laptop.deviceClass, 'laptop');
  assert.equal(laptop.effectiveLayout, 'triple');

  const tabletPort = resolveResponsiveWorkspacePresentation({
    layoutMode: 'triple-col',
    viewportWidth: 760,
    viewportHeight: 1024,
  });
  assert.equal(tabletPort.effectiveLayout, 'dual-h');
  assert.equal(tabletPort.maxVisiblePanes, 2);
});

test('Canvas 2.0 pinnedOnTop floating order, sibling snap guides, templates, snapshots, conflict detection, and undo/redo', () => {
  let state = makeBaseState();
  state = floatTabWindowState(state, 't-note', { width: 1200, height: 700 });
  state = floatTabWindowState(state, 't-doc', { width: 1200, height: 700 });

  // Pin t-note on top -> even when t-doc has higher base zIndex, t-note renders above t-doc
  const withPinned = toggleFloatingPinOnTop(state.floatingWindows, 't-note');
  const zOrder = computeFloatingLayerZOrder(withPinned);
  assert.ok(zOrder.windowZMap['t-note'] > zOrder.slotZMap['t-doc']);

  // Sibling snapping produces vertical/horizontal guides when approaching sibling edges
  const sib = withPinned.find((w) => w.tabId === 't-doc')!;
  const snapped = snapFloatingRectWithSiblings({
    rect: { x: sib.x + sib.w + 14, y: sib.y + 4, w: 280, h: 240 },
    bounds: { width: 1440, height: 800 },
    siblings: withPinned,
    movingTabId: 't-note',
  });
  assert.ok(snapped.guides.length > 0);
  assert.equal(snapped.rect.x, sib.x + sib.w + 8);

  // Drop conflict detection on occupied pane 1 (still holding t-yt)
  const conflict = detectPaneDropConflict(state, 1, 't-doc');
  assert.equal(conflict.hasConflict, true);
  assert.equal(conflict.existingTabId, 't-yt');

  // Smart template + swap + reset + undo/redo
  const templated = applySmartWorkspaceTemplatePure(state, 'lecture');
  assert.equal(templated.layoutMode, 'triple');
  const swapped = swapCanvasPanes(templated, 0, 1);
  assert.equal(swapped.paneTabIds[0], templated.paneTabIds[1]);

  const undone = undoWorkspaceLayout(swapped);
  assert.equal(undone.paneTabIds[0], templated.paneTabIds[0]);
  const redone = redoWorkspaceLayout(undone);
  assert.equal(redone.paneTabIds[0], swapped.paneTabIds[0]);

  const reset = resetCanvasLayoutPure(redone);
  assert.equal(reset.splitRatio, 50);

  // Snapshot rename & delete
  const preset = createSavedWorkspacePresetPure(reset, 'Old Name');
  const renamed = renameSavedWorkspacePresetPure([preset], preset.id, 'Exam Sprint Desk');
  assert.equal(renamed[0].name, 'Exam Sprint Desk');
  assert.equal(deleteSavedWorkspacePresetPure(renamed, preset.id).length, 0);
});



