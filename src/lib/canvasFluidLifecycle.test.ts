import test from 'node:test';
import assert from 'node:assert/strict';
import {
  closeTabInFluidWorkspace,
  collectSplitLeaves,
  createSplitLeaf,
  dockFloatingInFluidWorkspace,
  floatTabInFluidWorkspace,
  migrateCanvasWorkspaceV2ToV3,
  moveTabToExtendedPure,
  moveTabToSupportingPure,
  openItemInFluidWorkspace,
  pruneOrphanTabViewStatesPure,
  recoverAllOffscreenWindowsPure,
  syncFluidState,
} from './canvasFluidEngine';
import type { CanvasTab, CanvasWorkspaceState } from '../types/study';

function makeTab(id: string, kind: CanvasTab['kind'], entityId = `ent-${id}`, title = id): CanvasTab {
  return { id, kind, entityId, title };
}

function makeBaseState(tabs: CanvasTab[]): CanvasWorkspaceState {
  return migrateCanvasWorkspaceV2ToV3({
    tabs,
    paneTabIds: [tabs[0]?.id || null, tabs[1]?.id || null, null, null],
    activePaneIndex: 0,
    layoutMode: tabs.length >= 2 ? 'dual-v' : 'single',
    splitRatio: 50,
    tabViewStates: Object.fromEntries(
      tabs.map((t, i) => [t.id, { docPage: i + 2, docZoom: 1.15 }])
    ),
  });
}

test('Stage 2 Lifecycle: shared window identity retains view states across Split, Float, Extended, Supporting, and Spatial transitions', () => {
  const docTab = makeTab('t-doc', 'doc', 'res-doc', 'Financial Reporting PDF');
  const noteTab = makeTab('t-note', 'note', 'res-note', 'Ind AS 115 Notes');
  const spatialTab = makeTab('t-sp', 'spatial', 'board-1', 'Audit Map Desk');
  let ws = makeBaseState([docTab, noteTab, spatialTab]);

  // Move doc to Floating
  ws = floatTabInFluidWorkspace(ws, docTab.id, { width: 1200, height: 760 });
  assert.ok(ws.floatingWindows?.some((f) => f.tabId === docTab.id));
  assert.equal(ws.tabViewStates?.[docTab.id]?.docPage, 2);

  // Move doc to Extended Left Wing
  ws = moveTabToExtendedPure(ws, docTab.id, { wing: 'left', bounds: { width: 1200, height: 760 }, reveal: true });
  assert.ok(!ws.floatingWindows?.some((f) => f.tabId === docTab.id));
  assert.ok(ws.extendedWindows?.some((e) => e.tabId === docTab.id && e.wing === 'left'));
  assert.equal(ws.tabViewStates?.[docTab.id]?.docPage, 2);

  // Move doc to Supporting Shelf
  ws = moveTabToSupportingPure(ws, docTab.id);
  assert.ok(!ws.extendedWindows?.some((e) => e.tabId === docTab.id));
  assert.ok(ws.supportingTabIds?.includes(docTab.id));
  assert.equal(ws.tabViewStates?.[docTab.id]?.docPage, 2);

  // Open existing doc back via openItemInFluidWorkspace -> reuses exact same tab identity, zero duplicates
  ws = openItemInFluidWorkspace(ws, {
    kind: 'doc',
    entityId: 'res-doc',
    title: 'Financial Reporting PDF',
    targetPane: 'floating',
  });
  assert.equal(ws.tabs.filter((t) => t.entityId === 'res-doc').length, 1);
  assert.ok(ws.floatingWindows?.some((f) => f.tabId === docTab.id));
  assert.equal(ws.tabViewStates?.[docTab.id]?.docPage, 2);
});

test('Stage 2 Lifecycle: dockFloatingInFluidWorkspace supports docking onto a specific split leaf and drop zone', () => {
  const t1 = makeTab('t1', 'doc');
  const t2 = makeTab('t2', 'note');
  const t3 = makeTab('t3', 'youtube');
  let ws = makeBaseState([t1, t2, t3]);

  const leafIdsBefore = collectSplitLeaves(ws.splitTree).map((l) => l.id);
  const targetLeafId = leafIdsBefore[1] || leafIdsBefore[0];

  ws = dockFloatingInFluidWorkspace(ws, t3.id, 'split', { leafId: targetLeafId, zone: 'bottom' });
  const leavesAfter = collectSplitLeaves(ws.splitTree);
  assert.equal(leavesAfter.length, 3);
  assert.ok(leavesAfter.some((l) => l.tabId === t3.id));
  assert.ok(!ws.floatingWindows?.some((f) => f.tabId === t3.id));
  assert.equal(ws.tabViewStates?.[t3.id]?.docPage, 4);
});

test('Stage 2 Lifecycle: syncFluidState deduplicates floating, extended, and stage leaf collisions', () => {
  const t1 = makeTab('t1', 'doc');
  const t2 = makeTab('t2', 'note');
  const raw: CanvasWorkspaceState = {
    tabs: [t1, t2],
    paneTabIds: [t1.id, t2.id, null, null],
    activePaneIndex: 0,
    layoutMode: 'dual-v',
    splitRatio: 50,
    splitTree: {
      id: 'b-dup',
      type: 'branch',
      direction: 'row',
      ratio: 50,
      children: [createSplitLeaf(t1.id, 'l-a'), createSplitLeaf(t1.id, 'l-b')],
    },
    floatingWindows: [
      { tabId: t1.id, x: 20, y: 20, w: 400, h: 300, zIndex: 42 },
      { tabId: t1.id, x: 40, y: 40, w: 400, h: 300, zIndex: 43 },
      { tabId: 'non-existent-tab', x: 0, y: 0, w: 300, h: 200, zIndex: 44 },
    ],
    extendedWindows: [
      { tabId: t1.id, wing: 'right', order: 0, w: 500, h: 400 },
      { tabId: t2.id, wing: 'right', order: 0, w: 500, h: 400 },
      { tabId: t2.id, wing: 'left', order: 0, w: 500, h: 400 },
    ],
  };

  const synced = syncFluidState(raw);
  // t1 is floating, so floating appears once, removed from split leaves and extended
  assert.equal(synced.floatingWindows?.length, 1);
  assert.equal(synced.floatingWindows?.[0].tabId, t1.id);
  assert.equal(collectSplitLeaves(synced.splitTree).filter((l) => l.tabId === t1.id).length, 0);
  // t2 appears once in extended
  assert.equal(synced.extendedWindows?.length, 1);
  assert.equal(synced.extendedWindows?.[0].tabId, t2.id);
});

test('Stage 2 Lifecycle: rapid open/close 25 tabs prunes evicted viewStates & metrics without leaking memory', () => {
  let ws = makeBaseState([makeTab('keep-1', 'note')]);
  for (let i = 0; i < 25; i += 1) {
    const entityId = `stress-${i}`;
    ws = openItemInFluidWorkspace(ws, {
      kind: 'doc',
      entityId,
      title: `Doc ${i}`,
      targetPane: i % 3 === 0 ? 'floating' : i % 3 === 1 ? 'extended' : 'supporting',
    });
    const createdTab = ws.tabs.find((t) => t.entityId === entityId)!;
    ws = {
      ...ws,
      tabViewStates: { ...(ws.tabViewStates || {}), [createdTab.id]: { docPage: i + 1 } },
      windowMetrics: { ...(ws.windowMetrics || {}), [createdTab.id]: { w: 500, h: 400, updatedAt: Date.now() } },
    };
    ws = closeTabInFluidWorkspace(ws, createdTab.id);
  }

  // Only keep-1 + up to 15 closedTabs should remain tracked in tabViewStates / windowMetrics
  assert.equal(ws.tabs.length, 1);
  assert.equal((ws.closedTabs || []).length, 15);
  assert.ok(Object.keys(ws.tabViewStates || {}).length <= 16);
  assert.ok(Object.keys(ws.windowMetrics || {}).length <= 16);

  // Explicit orphan prune check
  const withStale = pruneOrphanTabViewStatesPure({
    ...ws,
    tabViewStates: { ...(ws.tabViewStates || {}), 'ghost-orphan': { docPage: 99 } },
  });
  assert.equal(withStale.tabViewStates?.['ghost-orphan'], undefined);
});

test('Stage 2 Lifecycle: recoverAllOffscreenWindowsPure clamps both floating and extended coordinates cleanly', () => {
  const t1 = makeTab('t1', 'note');
  const t2 = makeTab('t2', 'doc');
  const ws: CanvasWorkspaceState = {
    ...makeBaseState([t1, t2]),
    floatingWindows: [{ tabId: t2.id, x: 5000, y: -400, w: 620, h: 500, zIndex: 50, minimized: true }],
    extendedWindows: [{ tabId: t2.id, wing: 'right', order: 0, w: 4000, h: 3000 }],
    virtualViewport: { offsetX: -2500, offsetY: 900, activeWing: 'right', focusedExtendedTabId: t2.id },
  };
  const bounds = { width: 1024, height: 680 };
  const recovered = recoverAllOffscreenWindowsPure(ws, bounds);
  assert.ok(recovered.floatingWindows![0].x <= bounds.width - recovered.floatingWindows![0].w);
  assert.ok(recovered.floatingWindows![0].y >= 6);
  assert.equal(recovered.floatingWindows![0].minimized, false);
  assert.ok(recovered.extendedWindows![0].w <= bounds.width - 20);
  assert.equal(recovered.virtualViewport?.offsetX, 0);
  assert.equal(recovered.virtualViewport?.activeWing, 'center');
});
