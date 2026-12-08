import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyArrangementSuggestionPure,
  applyFluidDropPure,
  buildOpenCanvasTrackItems,
  closeTabInFluidWorkspace,
  collectSplitLeaves,
  computeExtendedVirtualGeometry,
  computeSplitTreeRects,
  createSplitLeaf,
  dockFloatingInFluidWorkspace,
  floatTabInFluidWorkspace,
  glideToRevealExtendedWindowPure,
  glideVirtualViewportPure,
  migrateCanvasWorkspaceV2ToV3,
  moveTabToExtendedPure,
  moveTabToSupportingPure,
  moveTrackWindowRegionPure,
  openBundleInOpenCanvas,
  openItemInFluidWorkspace,
  pairTrackWindowsSplitPure,
  promoteExtendedTabPure,
  promoteSupportingTabPure,
  reconcileHibernationLifecycle,
  recoverAllOffscreenWindowsPure,
  redoFluidWorkspace,
  removeLeafFromSplit,
  resizeExtendedWindowPure,
  setPresentationModePure,
  solveElasticWorkspaceFit,
  splitLeafWithTab,
  suggestWorkspaceArrangements,
  toggleExpandSplitNodePure,
  undoFluidWorkspace,
  updateSplitBranchRatio,
} from './canvasFluidEngine';
import type { CanvasSplitNode, CanvasTab, CanvasWorkspaceState } from '../types/study';

function makeTab(id: string, kind: CanvasTab['kind'], title = id): CanvasTab {
  return { id, kind, entityId: `e-${id}`, title };
}

function makeWorkspace(tabs: CanvasTab[], partial?: Partial<CanvasWorkspaceState>): CanvasWorkspaceState {
  return migrateCanvasWorkspaceV2ToV3({
    tabs,
    paneTabIds: [tabs[0]?.id || null, tabs[1]?.id || null, null, null],
    activePaneIndex: 0,
    layoutMode: tabs.length >= 2 ? 'dual-v' : 'single',
    splitRatio: 50,
    ...partial,
  });
}

test('recursive split tree creates, splits, resizes within content min bounds, and removes leaves cleanly', () => {
  const tabs = [makeTab('t1', 'note'), makeTab('t2', 'doc'), makeTab('t3', 'youtube')];
  let tree: CanvasSplitNode = createSplitLeaf('t1', 'l1');
  const s1 = splitLeafWithTab(tree, 'l1', 't2', 'row', false, 50);
  tree = s1.root;
  const s2 = splitLeafWithTab(tree, s1.newLeafId, 't3', 'col', false, 50);
  tree = s2.root;

  const leaves = collectSplitLeaves(tree);
  assert.equal(leaves.length, 3);

  // Attempting to crush branch ratio to 2% must clamp to minimum readable width (note minW=260 on 1000px stage => >=26%)
  assert.equal(tree.type, 'branch');
  const clampedTree = updateSplitBranchRatio(tree, tree.id, 2, tabs, { width: 1000, height: 700 });
  assert.equal(clampedTree.type, 'branch');
  assert.ok(clampedTree.ratio >= 25, `Expected ratio >= 25 to respect note minW, got ${clampedTree.ratio}`);

  const rects = computeSplitTreeRects(clampedTree, { width: 1000, height: 700 });
  assert.equal(rects.length, 3);
  assert.ok(rects[0].w >= 255);

  const afterRemove = removeLeafFromSplit(clampedTree, s2.newLeafId)!;
  assert.equal(collectSplitLeaves(afterRemove).length, 2);
});

test('solveElasticWorkspaceFit adapts multi-pane split on small viewport without losing desktop layout', () => {
  const tabs = [makeTab('t1', 'note'), makeTab('t2', 'doc'), makeTab('t3', 'youtube')];
  const ws = makeWorkspace(tabs);
  const splitRes = splitLeafWithTab(ws.splitTree!, collectSplitLeaves(ws.splitTree)[1].id, 't3', 'row', false, 50);

  // Wide desktop fits all 3 panes cleanly
  const wideFit = solveElasticWorkspaceFit({
    splitTree: splitRes.root,
    tabs,
    bounds: { width: 1400, height: 800 },
    activeSplitLeafId: 'leaf-0',
  });
  assert.equal(wideFit.wasAdapted, false);
  assert.equal(wideFit.overflowTabIds.length, 0);

  // Mobile 390px collapses down to 1 active leaf and surfaces overflowTabIds cleanly for Supporting Shelf
  const mobileFit = solveElasticWorkspaceFit({
    splitTree: splitRes.root,
    tabs,
    bounds: { width: 390, height: 740 },
    activeSplitLeafId: 'leaf-0',
  });
  assert.equal(mobileFit.wasAdapted, true);
  assert.equal(collectSplitLeaves(mobileFit.adaptedTree).length, 1);
  assert.equal(mobileFit.overflowTabIds.length, 2);
});

test('supporting workspace shelf transitions preserve open sessions and swap cleanly', () => {
  const tabs = [makeTab('t1', 'note', 'Notes'), makeTab('t2', 'doc', 'PDF'), makeTab('t3', 'youtube', 'Lecture')];
  let ws = makeWorkspace(tabs);
  assert.deepEqual(ws.supportingTabIds, ['t3']);

  // Swap primary with supporting t3 -> t1 moves into supporting without losing state
  ws = promoteSupportingTabPure(ws, 't3', 'swap-primary');
  assert.ok(ws.supportingTabIds?.includes('t1'));
  assert.equal(ws.tabs.length, 3);

  // Move t2 from stage into supporting
  ws = moveTabToSupportingPure(ws, 't2');
  assert.ok(ws.supportingTabIds?.includes('t2'));
  assert.equal(collectSplitLeaves(ws.splitTree).length, 1);

  // Expand toggle is non-destructive
  const activeLeaf = collectSplitLeaves(ws.splitTree)[0];
  ws = promoteSupportingTabPure(ws, 't2', 'split');
  assert.equal(collectSplitLeaves(ws.splitTree).length, 2);
  ws = toggleExpandSplitNodePure(ws, activeLeaf.id);
  assert.equal(ws.expandedNodeId, activeLeaf.id);
  ws = toggleExpandSplitNodePure(ws, activeLeaf.id);
  assert.equal(ws.expandedNodeId, null);
  assert.equal(collectSplitLeaves(ws.splitTree).length, 2);
});

test('applyFluidDropPure creates nested splits on edge drop and swaps on center drop', () => {
  const tabs = [makeTab('t1', 'note'), makeTab('t2', 'doc'), makeTab('t3', 'web')];
  let ws = makeWorkspace(tabs);
  const leaves = collectSplitLeaves(ws.splitTree);

  ws = applyFluidDropPure(ws, {
    tabId: 't3',
    targetLeafId: leaves[1].id,
    zone: 'bottom',
  });
  assert.equal(collectSplitLeaves(ws.splitTree).length, 3);

  const afterLeaves = collectSplitLeaves(ws.splitTree);
  ws = applyFluidDropPure(ws, {
    tabId: afterLeaves[0].tabId!,
    sourceLeafId: afterLeaves[0].id,
    targetLeafId: afterLeaves[2].id,
    zone: 'center',
    conflictResolution: 'swap',
  });
  const swappedLeaves = collectSplitLeaves(ws.splitTree);
  assert.equal(swappedLeaves[0].tabId, 't3');
  assert.equal(swappedLeaves[2].tabId, 't1');
});

test('Canvas 2.0 board mode migrates cleanly into unified spatial content tab', () => {
  const tabs = [makeTab('t1', 'note')];
  const migrated = migrateCanvasWorkspaceV2ToV3({
    tabs,
    paneTabIds: ['t1', null, null, null],
    layoutMode: 'single',
    viewMode: 'board',
  });

  assert.equal(migrated.viewMode, 'studio');
  assert.ok(migrated.tabs.some((t) => t.kind === 'spatial'));
  assert.ok(migrated.canvasV3MigratedAt);
});

test('hibernation lifecycle skips active and playing video tabs while hibernating overflow background tabs', () => {
  const tabs = Array.from({ length: 10 }, (_, idx) =>
    makeTab(`t${idx}`, idx === 9 ? 'youtube' : 'note')
  );
  tabs[9].url = 'https://www.youtube.com/watch?v=abc123def45';
  let ws = makeWorkspace(tabs, {
    videoSessions: {
      'yt:abc123def45': { key: 'yt:abc123def45', tabId: 't9', seconds: 42, playbackState: 'playing' },
    },
  });
  ws = reconcileHibernationLifecycle(ws, 4);
  assert.ok((ws.hibernatedTabIds || []).length >= 3);
  assert.ok(!(ws.hibernatedTabIds || []).includes('t9'), 'Playing YouTube background session must never hibernate');
  assert.ok(!(ws.hibernatedTabIds || []).includes('t0'), 'Visible pane tab must never hibernate');
});

test('workspace intelligence suggests and applies reversible arrangements with layout history', () => {
  const tabs = [makeTab('t1', 'youtube', 'Audit Class'), makeTab('t2', 'note', 'Notes'), makeTab('t3', 'mcq', 'Practice')];
  let ws = makeWorkspace(tabs);
  const suggestions = suggestWorkspaceArrangements({
    tabs: ws.tabs,
    splitTree: ws.splitTree,
    supportingTabIds: ws.supportingTabIds,
    bounds: { width: 1360, height: 820 },
  });
  assert.ok(suggestions.length >= 3);
  const tri = suggestions.find((s) => s.id === 'arr-tri-matrix');
  assert.ok(tri);

  ws = applyArrangementSuggestionPure(ws, tri!, { width: 1360, height: 820 });
  assert.equal(collectSplitLeaves(ws.splitTree).length, 3);
  assert.equal((ws.layoutHistory || []).length, 1);
});

test('setPresentationModePure switches reversibly between Focus and Split without losing sessions', () => {
  const tabs = [makeTab('t1', 'note', 'Notes'), makeTab('t2', 'doc', 'Tax Act')];
  let ws = makeWorkspace(tabs);
  assert.equal(collectSplitLeaves(ws.splitTree).length, 2);

  ws = setPresentationModePure(ws, 'focus');
  assert.equal(ws.presentationMode, 'focus');
  assert.equal(collectSplitLeaves(ws.splitTree).length, 1);
  assert.ok(ws.supportingTabIds?.includes('t2'));

  ws = setPresentationModePure(ws, 'split');
  assert.equal(ws.presentationMode, 'split');
  assert.equal(collectSplitLeaves(ws.splitTree).length, 2);
  assert.ok(!ws.supportingTabIds?.includes('t2'));
});

test('openItemInFluidWorkspace, float/dock, closeTabInFluidWorkspace, and undo/redo preserve coherent trees', () => {
  const tabs = [makeTab('t1', 'note', 'Notes')];
  let ws = makeWorkspace(tabs);

  // Open new browser tab in split
  ws = openItemInFluidWorkspace(ws, {
    kind: 'web',
    entityId: 'url-1',
    title: 'ICAI Portal',
    url: 'https://www.icai.org',
    temporary: true,
    targetPane: 'split',
    bounds: { width: 1200, height: 760 },
  });
  assert.equal(ws.tabs.length, 2);
  assert.equal(collectSplitLeaves(ws.splitTree).length, 2);

  // Open spatial desk into supporting shelf
  ws = openItemInFluidWorkspace(ws, {
    kind: 'spatial',
    entityId: 'board-1',
    title: 'Main Desk',
    targetPane: 'supporting',
  });
  const spatialTab = ws.tabs.find((t) => t.kind === 'spatial')!;
  assert.ok(spatialTab);
  assert.ok(ws.supportingTabIds?.includes(spatialTab.id));

  // Open another doc directly floating
  ws = openItemInFluidWorkspace(ws, {
    kind: 'doc',
    entityId: 'doc-2',
    title: 'Bare Act',
    targetPane: 'floating',
    bounds: { width: 1200, height: 760 },
  });
  const docTab = ws.tabs.find((t) => t.entityId === 'doc-2')!;
  assert.ok(ws.floatingWindows?.some((f) => f.tabId === docTab.id));

  // Dock floating doc into supporting, then float web tab and dock back to split
  ws = dockFloatingInFluidWorkspace(ws, docTab.id, 'supporting');
  assert.ok(!ws.floatingWindows?.some((f) => f.tabId === docTab.id));
  assert.ok(ws.supportingTabIds?.includes(docTab.id));

  const webTab = ws.tabs.find((t) => t.kind === 'web')!;
  ws = floatTabInFluidWorkspace(ws, webTab.id, { width: 1200, height: 760 });
  assert.ok(ws.floatingWindows?.some((f) => f.tabId === webTab.id));
  assert.equal(collectSplitLeaves(ws.splitTree).length, 1);

  ws = dockFloatingInFluidWorkspace(ws, webTab.id, 'split');
  assert.equal(collectSplitLeaves(ws.splitTree).length, 2);

  // Close web tab cleanly and record in closedTabs
  ws = closeTabInFluidWorkspace(ws, webTab.id);
  assert.ok(!ws.tabs.some((t) => t.id === webTab.id));
  assert.ok(ws.closedTabs?.some((t) => t.id === webTab.id));
  assert.equal(collectSplitLeaves(ws.splitTree).length, 1);

  // Undo & redo restore prior split layout
  const leafCountBeforeUndo = collectSplitLeaves(ws.splitTree).length;
  ws = undoFluidWorkspace(ws);
  assert.equal(collectSplitLeaves(ws.splitTree).length, 2);
  ws = redoFluidWorkspace(ws);
  assert.equal(collectSplitLeaves(ws.splitTree).length, leafCountBeforeUndo);
});

test('Canvas 3.1 Extended Virtual Canvas: move, glide, reveal, resize, swap preserve metrics & recover cleanly', () => {
  const bounds = { width: 1200, height: 740 };
  const tabs = [
    makeTab('t1', 'note', 'Primary Note'),
    makeTab('t2', 'doc', 'PDF Reference'),
    makeTab('t3', 'youtube', 'Lecture Stream'),
    makeTab('t4', 'web', 'Law Portal'),
    makeTab('t5', 'flashcard', 'Cards'),
  ];
  let ws = makeWorkspace(tabs);

  // Move 3 items into Extended Virtual Canvas right/left wings
  ws = moveTabToExtendedPure(ws, 't3', { wing: 'right', w: 620, h: 600, bounds });
  ws = moveTabToExtendedPure(ws, 't4', { wing: 'right', w: 580, h: 590, bounds });
  ws = moveTabToExtendedPure(ws, 't5', { wing: 'left', w: 540, h: 560, bounds });

  assert.equal(ws.extendedWindows?.length, 3);
  assert.ok(!ws.supportingTabIds?.includes('t3'), 'Extended tabs must not duplicate inside supporting shelf');
  assert.ok(!ws.hibernatedTabIds?.includes('t3'), 'Extended tabs stay active and un-hibernated');

  // Verify virtual geometry coordinates sit cleanly beyond physical viewport
  const geom = computeExtendedVirtualGeometry(ws, bounds);
  const rRight1 = geom.rects.find((r) => r.tabId === 't3')!;
  const rLeft1 = geom.rects.find((r) => r.tabId === 't5')!;
  assert.ok(rRight1.x > bounds.width);
  assert.ok(rLeft1.x + rLeft1.w < 0);

  // Glide viewport smoothly to reveal t4
  ws = glideToRevealExtendedWindowPure(ws, 't4', bounds);
  assert.equal(ws.virtualViewport?.activeWing, 'right');
  assert.equal(ws.virtualViewport?.focusedExtendedTabId, 't4');
  assert.ok((ws.virtualViewport?.offsetX || 0) < -500);

  // Resize extended window and verify dimension metric persists across focus swap
  ws = resizeExtendedWindowPure(ws, 't4', 700, 620, bounds);
  assert.equal(ws.windowMetrics?.t4?.w, 700);

  ws = promoteExtendedTabPure(ws, 't4', 'swap-primary', bounds);
  assert.ok(!ws.extendedWindows?.some((e) => e.tabId === 't4'));
  assert.equal(ws.windowMetrics?.t4?.w, 700, 'Saved window width persists after swap into stage');
  assert.equal(ws.virtualViewport?.activeWing, 'center');

  // Re-open directly into Extended Canvas
  ws = openItemInFluidWorkspace(ws, {
    kind: 'mcq',
    entityId: 'mcq-99',
    title: 'Mock Exam',
    targetPane: 'extended',
    bounds,
  });
  const mcqTab = ws.tabs.find((t) => t.entityId === 'mcq-99')!;
  assert.ok(ws.extendedWindows?.some((e) => e.tabId === mcqTab.id));

  // Off-screen floating + panned extended recovery brings all windows safely inside viewport
  ws = {
    ...ws,
    floatingWindows: [{ tabId: 't2', x: 4000, y: -300, w: 500, h: 400, zIndex: 55, minimized: true }],
  };
  ws = glideVirtualViewportPure(ws, { deltaX: -500 }, bounds);
  ws = recoverAllOffscreenWindowsPure(ws, bounds);
  assert.equal(ws.virtualViewport?.offsetX, 0);
  assert.equal(ws.virtualViewport?.activeWing, 'center');
  assert.ok(ws.floatingWindows![0].x <= bounds.width - ws.floatingWindows![0].w);
  assert.ok(ws.floatingWindows![0].y >= 6);
  assert.equal(ws.floatingWindows![0].minimized, false);
});

test('openBundleInOpenCanvas, buildOpenCanvasTrackItems, moveTrackWindowRegionPure & pairTrackWindowsSplitPure work seamlessly', () => {
  const bounds = { width: 1200, height: 700 };
  let ws = makeWorkspace([]);
  ws = openBundleInOpenCanvas(
    ws,
    [
      { kind: 'doc', entityId: 'doc-1', title: 'Primary Doc' },
      { kind: 'note', entityId: 'note-1', title: 'Companion Note' },
      { kind: 'youtube', entityId: 'yt-1', title: 'Concept Lecture' },
      { kind: 'flashcard', entityId: 'fc-1', title: 'Recall Deck' },
    ],
    bounds
  );

  // Item 1 & 2 occupy center stage; 3 & 4 park cleanly on Right Extended Track
  const track = buildOpenCanvasTrackItems(ws, bounds);
  const stageItems = track.filter((t) => t.region === 'stage');
  const rightItems = track.filter((t) => t.region === 'right');
  assert.equal(stageItems.length, 2);
  assert.equal(rightItems.length, 2);
  assert.equal(ws.virtualViewport?.activeWing, 'center');

  // Move right extended window to floating, then pair item 1 & item 3 side-by-side
  const ytTab = rightItems[0].tabId;
  ws = moveTrackWindowRegionPure(ws, ytTab, 'floating', bounds);
  assert.ok(ws.floatingWindows?.some((f) => f.tabId === ytTab));

  const docTab = stageItems[0].tabId;
  ws = pairTrackWindowsSplitPure(ws, docTab, ytTab, bounds);
  const afterTrack = buildOpenCanvasTrackItems(ws, bounds);
  assert.deepEqual(
    afterTrack.filter((t) => t.region === 'stage').map((t) => t.tabId),
    [docTab, ytTab]
  );
  // Displaced note window moved neatly into right extended wing
  assert.ok(afterTrack.some((t) => t.region === 'right' && t.tab.entityId === 'note-1'));
});


