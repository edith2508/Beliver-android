import test from 'node:test';
import assert from 'node:assert/strict';
import {
  bringBoardStickyToFront,
  cascadeOverlappingCluster,
  clampBoardCardResize,
  computeAutoLayoutPositions,
  computeConnectorGeometry,
  computeFitViewport,
  computeFocalBoardZoom,
  createDefaultBoard,
  cycleOverlapFocus,
  ensureBoardHasCardForTab,
  ensureWorkspaceBoards,
  findNonOverlappingPlacement,
  findOverlappingCardsForTab,
  screenToBoardCoords,
  sendBoardCardToBack,
  snapBoardCoord,
  snapBoardRect,
  tidyBoardLayout,
  toggleAllBoardCardsCollapsed,
} from './canvasBoardEngine';
import type { CanvasTab, CanvasWorkspaceState } from '../types/study';

test('computeAutoLayoutPositions arranges cards cleanly without overlaps', () => {
  const tabs: CanvasTab[] = [
    { id: 't1', kind: 'youtube', entityId: 'r1', title: 'Lecture 1' },
    { id: 't2', kind: 'doc', entityId: 'r2', title: 'PDF Mat' },
    { id: 't3', kind: 'note', entityId: 'n1', title: 'Notes' },
    { id: 't4', kind: 'flashcard', entityId: 'fc1', title: 'Cards' },
    { id: 't5', kind: 'launchpad', entityId: 'launchpad', title: 'Launchpad' },
  ];

  const cards = computeAutoLayoutPositions(tabs);
  assert.equal(cards.length, 4, 'Launchpad tabs are excluded from spatial cards');

  for (let i = 0; i < cards.length; i += 1) {
    for (let j = i + 1; j < cards.length; j += 1) {
      const a = cards[i];
      const b = cards[j];
      const overlap =
        a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
      assert.equal(overlap, false, `Card ${a.tabId} should not overlap ${b.tabId}`);
    }
  }
});

test('computeFocalBoardZoom keeps cursor board coordinate anchored', () => {
  const initial = { panX: 100, panY: 50, zoom: 1 };
  const focalX = 420;
  const focalY = 290;
  const beforeBoard = screenToBoardCoords(initial, focalX, focalY);

  const zoomed = computeFocalBoardZoom(initial, 1.4, focalX, focalY);
  const afterBoard = screenToBoardCoords(zoomed, focalX, focalY);

  assert.ok(Math.abs(beforeBoard.x - afterBoard.x) <= 1);
  assert.ok(Math.abs(beforeBoard.y - afterBoard.y) <= 1);
});

test('computeFitViewport fits all cards and stickies inside stage dimensions', () => {
  const board = createDefaultBoard('b1', 'Test Board');
  board.cards = [
    { tabId: 'c1', x: 40, y: 40, w: 460, h: 420, zIndex: 10 },
    { tabId: 'c2', x: 560, y: 40, w: 460, h: 520, zIndex: 11 },
    { tabId: 'c3', x: 1080, y: 40, w: 440, h: 480, zIndex: 12 },
  ];

  const vp = computeFitViewport(board, 1000, 640);
  assert.ok(vp.zoom >= 0.35 && vp.zoom <= 1);
  // Left-most edge should appear inside stage (>= 0)
  const leftScreen = 40 * vp.zoom + vp.panX;
  const rightScreen = (1080 + 440) * vp.zoom + vp.panX;
  assert.ok(leftScreen >= 20, `Left screen edge ${leftScreen} should be >= 20`);
  assert.ok(rightScreen <= 980, `Right screen edge ${rightScreen} should be <= 980`);
});

test('ensureBoardHasCardForTab places newly added card without overlapping existing cards', () => {
  let board = createDefaultBoard('b1', 'Desk');
  const t1: CanvasTab = { id: 't1', kind: 'note', entityId: 'n1', title: 'Note 1' };
  const t2: CanvasTab = { id: 't2', kind: 'doc', entityId: 'd1', title: 'Doc 1' };

  board = ensureBoardHasCardForTab(board, t1);
  board = ensureBoardHasCardForTab(board, t2);
  assert.equal(board.cards.length, 2);

  const [a, b] = board.cards;
  const overlap = a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  assert.equal(overlap, false);

  const pos = findNonOverlappingPlacement(board, { w: 240, h: 170 });
  assert.ok(pos.x >= 24 && pos.y >= 24);
});

test('computeConnectorGeometry chooses horizontal or vertical edge anchors cleanly', () => {
  const horizontal = computeConnectorGeometry(
    { x: 0, y: 0, w: 400, h: 300 },
    { x: 520, y: 40, w: 400, h: 300 }
  );
  assert.equal(horizontal.x1, 400);
  assert.equal(horizontal.x2, 520);
  assert.ok(horizontal.pathD.startsWith('M 400'));

  const vertical = computeConnectorGeometry(
    { x: 100, y: 0, w: 400, h: 300 },
    { x: 110, y: 420, w: 400, h: 300 }
  );
  assert.equal(vertical.y1, 300);
  assert.equal(vertical.y2, 420);
});

test('ensureWorkspaceBoards migrates legacy workspace safely and tidyBoardLayout resets overlaps', () => {
  const legacy: CanvasWorkspaceState = {
    tabs: [
      { id: 't1', kind: 'note', entityId: 'n1', title: 'Note 1' },
      { id: 't2', kind: 'flashcard', entityId: 'fc1', title: 'Cards' },
    ],
    paneTabIds: ['t1', 't2', null, null],
    activePaneIndex: 0,
    layoutMode: 'dual-v',
    splitRatio: 54,
  };

  const { boards, activeBoardId } = ensureWorkspaceBoards(legacy);
  assert.equal(boards.length, 1);
  assert.equal(activeBoardId, boards[0].id);
  assert.equal(boards[0].cards.length, 2);

  const tidied = tidyBoardLayout(
    {
      ...boards[0],
      cards: [
        { tabId: 't1', x: 10, y: 10, w: 400, h: 400, zIndex: 10 },
        { tabId: 't2', x: 20, y: 20, w: 400, h: 400, zIndex: 11 },
      ],
      viewport: { panX: -400, panY: 200, zoom: 0.6 },
    },
    legacy.tabs
  );
  assert.deepEqual(tidied.viewport, { panX: 0, panY: 0, zoom: 1 });
  assert.notEqual(tidied.cards[0].x, tidied.cards[1].x);
});

test('clampBoardCardResize adjusts x/y/w/h across all 8 edges while respecting minimums', () => {
  const start = { x: 200, y: 180, w: 440, h: 380 };

  const nwGrow = clampBoardCardResize(start, 'nw', -60, -40);
  assert.deepEqual(nwGrow, { x: 140, y: 140, w: 500, h: 420 });

  // Trying to shrink below minW (280) stops x from overshooting past x + (440 - 280) = 360
  const wClamp = clampBoardCardResize(start, 'w', 300, 0);
  assert.equal(wClamp.w, 280);
  assert.equal(wClamp.x, 360);

  const se = clampBoardCardResize(start, 'se', 50, -30);
  assert.deepEqual(se, { x: 200, y: 180, w: 490, h: 350 });
});

test('overlap stack helpers detect overlaps, send behind, cycle focus, and cascade without ejecting cards', () => {
  const board = createDefaultBoard('b1', 'Overlap Desk');
  board.cards = [
    { tabId: 'c1', x: 100, y: 100, w: 440, h: 400, zIndex: 10 },
    { tabId: 'c2', x: 160, y: 150, w: 440, h: 400, zIndex: 15 },
    { tabId: 'c3', x: 900, y: 900, w: 400, h: 380, zIndex: 18 },
  ];

  const overlapsForC2 = findOverlappingCardsForTab(board.cards, 'c2');
  assert.deepEqual(
    overlapsForC2.map((c) => c.tabId),
    ['c1']
  );

  // Cycle focus promotes overlapping sibling c1 above c2
  const { board: cycled, nextFrontTabId } = cycleOverlapFocus(board, 'c2');
  assert.equal(nextFrontTabId, 'c1');
  const c1AfterCycle = cycled.cards.find((c) => c.tabId === 'c1')!;
  const c2AfterCycle = cycled.cards.find((c) => c.tabId === 'c2')!;
  assert.ok(c1AfterCycle.zIndex > c2AfterCycle.zIndex);

  // Send behind moves c1 beneath c2
  const sentBack = sendBoardCardToBack(cycled, 'c1');
  assert.ok(
    sentBack.cards.find((c) => c.tabId === 'c1')!.zIndex <
      sentBack.cards.find((c) => c.tabId === 'c2')!.zIndex
  );

  // Fan/cascade cleanly offsets only the overlapping cluster without throwing c3 or ejecting bounds
  const cascaded = cascadeOverlappingCluster(board, 'c2', 36);
  const casC1 = cascaded.cards.find((c) => c.tabId === 'c1')!;
  const casC2 = cascaded.cards.find((c) => c.tabId === 'c2')!;
  const casC3 = cascaded.cards.find((c) => c.tabId === 'c3')!;
  assert.equal(casC2.x - casC1.x, 36);
  assert.equal(casC2.y - casC1.y, 36);
  assert.equal(casC3.x, 900);
});

test('snapBoardCoord, bringBoardStickyToFront, and toggleAllBoardCardsCollapsed work deterministically', () => {
  assert.equal(snapBoardCoord(37, 24), 48);
  assert.deepEqual(snapBoardRect({ x: 37, y: 61 }, true, 24), { x: 48, y: 72 });
  assert.deepEqual(snapBoardRect({ x: 37, y: 61 }, false, 24), { x: 37, y: 61 });

  const board = createDefaultBoard('b2', 'Sticky & Collapse');
  board.cards = [
    { tabId: 'c1', x: 40, y: 40, w: 400, h: 300, zIndex: 15, collapsed: false },
    { tabId: 'c2', x: 480, y: 40, w: 400, h: 300, zIndex: 16, collapsed: true },
  ];
  board.stickies = [{ id: 's1', x: 60, y: 60, w: 220, h: 160, color: 'amber', text: 'Hi', zIndex: 11 }];

  const raisedSticky = bringBoardStickyToFront(board, 's1');
  assert.equal(raisedSticky.stickies[0].zIndex, 17);

  const collapsedAll = toggleAllBoardCardsCollapsed(raisedSticky);
  assert.equal(collapsedAll.cards.every((c) => c.collapsed === true), true);
  const expandedAll = toggleAllBoardCardsCollapsed(collapsedAll);
  assert.equal(expandedAll.cards.every((c) => c.collapsed === false), true);
});

import {
  applyBoardTemplate,
  batchDeleteBoardNodes,
  batchMoveBoardNodes,
  captureBoardSnapshot,
  createBoardCustomNode,
  createBoardZone,
  findNodesInMarqueeRect,
  getChildrenInsideZone,
  moveBoardZoneWithChildren,
  pushBoardHistory,
  redoBoardHistory,
  toggleBoardZoneCollapse,
  undoBoardHistory,
} from './canvasBoardEngine';

test('collapsible zones move enclosed items together and support collapse state', () => {
  let board = createDefaultBoard('b-zones', 'Zones');
  const zone = createBoardZone({ x: 50, y: 50, w: 600, h: 480, title: 'Tax Cluster' });
  const insideNode = createBoardCustomNode({ kind: 'formula', x: 100, y: 120, title: 'Formula A' });
  const outsideNode = createBoardCustomNode({ kind: 'text', x: 900, y: 120, title: 'Outside' });
  board = { ...board, zones: [zone], nodes: [insideNode, outsideNode] };

  const children = getChildrenInsideZone(board, zone.id);
  assert.deepEqual(children.nodeIds, [insideNode.id]);

  board = moveBoardZoneWithChildren(board, zone.id, 100, 50, children);
  assert.equal(board.zones[0].x, 150);
  assert.equal(board.nodes!.find((n) => n.id === insideNode.id)!.x, 200);
  assert.equal(board.nodes!.find((n) => n.id === outsideNode.id)!.x, 900);

  board = toggleBoardZoneCollapse(board, zone.id);
  assert.equal(board.zones[0].collapsed, true);
});

test('marquee selection, batch move/delete, board templates, and undo/redo work cleanly', () => {
  const tabs: CanvasTab[] = [
    { id: 't1', kind: 'youtube', entityId: 'r1', title: 'Lecture' },
    { id: 't2', kind: 'note', entityId: 'n1', title: 'Notes' },
  ];
  let board = applyBoardTemplate(createDefaultBoard('b-tmpl', 'Templates'), tabs, 'mindmap');
  assert.equal(board.zones.length, 1);
  assert.ok((board.nodes?.length || 0) >= 5);
  assert.ok(board.connectors.length >= 4);

  let history = pushBoardHistory({ past: [], future: [] }, captureBoardSnapshot(board));
  const marqueeHit = findNodesInMarqueeRect(board, { x: 0, y: 0, w: 900, h: 700 });
  assert.ok(marqueeHit.nodeIds.length >= 2);

  const sel = new Set(marqueeHit.nodeIds.slice(0, 2));
  const oldX = board.nodes!.find((n) => sel.has(n.id))!.x;
  board = batchMoveBoardNodes(board, sel, 40, 25);
  assert.equal(board.nodes!.find((n) => sel.has(n.id))!.x, oldX + 40);

  history = pushBoardHistory(history, captureBoardSnapshot(board));
  board = batchDeleteBoardNodes(board, sel);
  assert.equal(board.nodes!.some((n) => sel.has(n.id)), false);

  const undone = undoBoardHistory(board, history);
  assert.equal(undone.board.nodes!.some((n) => sel.has(n.id)), true);
  const redone = redoBoardHistory(undone.board, undone.stack);
  assert.equal(redone.board.nodes!.some((n) => sel.has(n.id)), false);
});



