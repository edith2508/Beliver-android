import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeFloatingBottomResizeRectPure,
  computeFloatingMoveRectPure,
  createOpenCanvasSavedGroupPure,
  deriveOpenCanvasStageState,
  moveTabBetweenSplitAndFloatPure,
  restoreOpenCanvasSavedGroupPure,
} from './openCanvasEngine';
import type { CanvasTab, CanvasWorkspaceState } from '../types/study';

function makeTab(id: string, kind: CanvasTab['kind'], title: string): CanvasTab {
  return {
    id,
    kind,
    entityId: `ent-${id}`,
    title,
  };
}

function makeBaseWorkspace(): CanvasWorkspaceState {
  const t1 = makeTab('t1', 'note', 'Polity Notes');
  const t2 = makeTab('t2', 'youtube', 'Polity Lecture');
  const t3 = makeTab('t3', 'doc', 'Constitution PDF');
  const t4 = makeTab('t4', 'a4', 'A4 Diagram');
  return {
    tabs: [t1, t2, t3, t4],
    paneTabIds: ['t1', 't2', null, null],
    activePaneIndex: 0,
    layoutMode: 'dual-v',
    splitRatio: 54,
    floatingWindows: [
      {
        tabId: 't3',
        x: 140,
        y: 90,
        w: 420,
        h: 340,
        zIndex: 45,
        minimized: false,
        maximized: false,
        pinnedOnTop: true,
        opacity: 0.9,
        groupId: 'A',
      },
    ],
    dockedTabIds: ['t4'],
    hibernatedTabIds: [],
  };
}

test('Item 1: computeFloatingMoveRectPure moves window smoothly while strictly locking width and height', () => {
  const bounds = { width: 1200, height: 760 };
  const orig = { x: 200, y: 120, w: 460, h: 340 };

  const moved = computeFloatingMoveRectPure(orig, 135, 85, bounds);
  assert.equal(moved.x, 335);
  assert.equal(moved.y, 205);
  assert.equal(moved.w, 460);
  assert.equal(moved.h, 340);

  // Even when dragged way past bounds, width and height MUST remain 100% locked
  const clampedRight = computeFloatingMoveRectPure(orig, 4000, 3000, bounds);
  assert.equal(clampedRight.w, 460);
  assert.equal(clampedRight.h, 340);
  assert.equal(clampedRight.x, bounds.width - 460 - 6);
  assert.equal(clampedRight.y, bounds.height - 340 - 6);

  const clampedLeft = computeFloatingMoveRectPure(orig, -2000, -1000, bounds);
  assert.equal(clampedLeft.w, 460);
  assert.equal(clampedLeft.h, 340);
  assert.equal(clampedLeft.x, 6);
  assert.equal(clampedLeft.y, 6);
});

test('Item 1: computeFloatingBottomResizeRectPure anchors opposite corner on both bottom-right (se) and bottom-left (sw)', () => {
  const bounds = { width: 1200, height: 760 };
  const orig = { x: 240, y: 100, w: 400, h: 300 };

  // Bottom-right (se): top-left (x, y) must stay strictly anchored
  const seGrow = computeFloatingBottomResizeRectPure(orig, 'se', 120, 90, bounds, 260, 180);
  assert.deepEqual(seGrow, { x: 240, y: 100, w: 520, h: 390 });

  // Overshooting right/bottom clamps w/h without sliding x/y
  const seOvershoot = computeFloatingBottomResizeRectPure(orig, 'se', 5000, 5000, bounds, 260, 180);
  assert.equal(seOvershoot.x, 240);
  assert.equal(seOvershoot.y, 100);
  assert.equal(seOvershoot.x + seOvershoot.w, bounds.width - 6);
  assert.equal(seOvershoot.y + seOvershoot.h, bounds.height - 6);

  // Bottom-left (sw): right edge (x + w = 640) and top edge (y = 100) stay strictly anchored
  const swGrowLeft = computeFloatingBottomResizeRectPure(orig, 'sw', -100, 80, bounds, 260, 180);
  assert.equal(swGrowLeft.x + swGrowLeft.w, 640);
  assert.equal(swGrowLeft.y, 100);
  assert.equal(swGrowLeft.w, 500);
  assert.equal(swGrowLeft.x, 140);
  assert.equal(swGrowLeft.h, 380);

  // Overshooting left clamps x at 6 without moving the right edge (640)
  const swOvershootLeft = computeFloatingBottomResizeRectPure(orig, 'sw', -5000, 40, bounds, 260, 180);
  assert.equal(swOvershootLeft.x, 6);
  assert.equal(swOvershootLeft.x + swOvershootLeft.w, 640);
  assert.equal(swOvershootLeft.y, 100);

  // Shrinking below minimum clamps cleanly at minW/minH while keeping right edge anchored
  const swShrink = computeFloatingBottomResizeRectPure(orig, 'sw', 800, -800, bounds, 260, 180);
  assert.equal(swShrink.w, 260);
  assert.equal(swShrink.h, 180);
  assert.equal(swShrink.x + swShrink.w, 640);
});

test('Item 2: Park in Dock moves a floating window directly into Bottom Dock without losing split panes', () => {
  const ws = makeBaseWorkspace();
  const { nextState } = moveTabBetweenSplitAndFloatPure(ws, 't3', 'dock');
  const derived = deriveOpenCanvasStageState(nextState);

  assert.deepEqual(derived.splitTabIds, ['t1', 't2']);
  assert.equal(derived.floatingWindows.length, 0);
  assert.deepEqual(derived.dockedTabIds, ['t4', 't3']);
});

test('Item 24: Save Group captures and faithfully restores Split + Floating (with geometry/flags) + Docked windows', () => {
  const bounds = { width: 1200, height: 760 };
  const ws = makeBaseWorkspace();

  const saved = createOpenCanvasSavedGroupPure(ws, 'Polity Full Desk');
  assert.equal(saved.name, 'Polity Full Desk');
  assert.deepEqual(saved.paneTabIds.slice(0, 2), ['t1', 't2']);
  assert.equal(saved.floatingWindows?.length, 1);
  assert.equal(saved.floatingWindows?.[0].tabId, 't3');
  assert.equal(saved.floatingWindows?.[0].x, 140);
  assert.equal(saved.floatingWindows?.[0].pinnedOnTop, true);
  assert.equal(saved.floatingWindows?.[0].opacity, 0.9);
  assert.deepEqual(saved.dockedTabIds, ['t4']);
  assert.equal(saved.savedTabs?.length, 4);

  // Mutate workspace drastically: clear floating & dock, close t3 and t4 completely, rearrange splits
  const scrambled: CanvasWorkspaceState = {
    ...ws,
    tabs: [ws.tabs[0]], // Only t1 left open! t2, t3, t4 were closed!
    paneTabIds: ['t1', null, null, null],
    floatingWindows: [],
    dockedTabIds: [],
    hibernatedTabIds: ['t1'],
    splitRatio: 30,
  };

  const restored = restoreOpenCanvasSavedGroupPure(scrambled, saved, bounds);
  const derived = deriveOpenCanvasStageState(restored, bounds);

  // Verify split panes, ratio, floating window geometry/flags, AND docked tab are ALL restored!
  assert.deepEqual(derived.splitTabIds, ['t1', 't2']);
  assert.equal(derived.splitRatio2, 54);
  assert.equal(derived.floatingWindows.length, 1);
  assert.equal(derived.floatingWindows[0].tabId, 't3');
  assert.equal(derived.floatingWindows[0].x, 140);
  assert.equal(derived.floatingWindows[0].y, 90);
  assert.equal(derived.floatingWindows[0].w, 420);
  assert.equal(derived.floatingWindows[0].h, 340);
  assert.equal(derived.floatingWindows[0].pinnedOnTop, true);
  assert.equal(derived.floatingWindows[0].groupId, 'A');
  assert.deepEqual(derived.dockedTabIds, ['t4']);
  assert.equal(restored.hibernatedTabIds?.length, 0);
});

test('Item 24: Restoring a saved group with only floating + docked windows (0 splits) works cleanly', () => {
  const bounds = { width: 1200, height: 760 };
  const t1 = makeTab('t1', 'note', 'Floating Note');
  const t2 = makeTab('t2', 'doc', 'Docked PDF');
  const ws: CanvasWorkspaceState = {
    tabs: [t1, t2],
    paneTabIds: [null, null, null, null],
    activePaneIndex: 0,
    layoutMode: 'single',
    splitRatio: 50,
    floatingWindows: [{ tabId: 't1', x: 80, y: 60, w: 480, h: 380, zIndex: 42 }],
    dockedTabIds: ['t2'],
  };

  const saved = createOpenCanvasSavedGroupPure(ws, 'Float + Dock Only');
  const cleared: CanvasWorkspaceState = {
    ...ws,
    floatingWindows: [],
    dockedTabIds: [],
  };

  const restored = restoreOpenCanvasSavedGroupPure(cleared, saved, bounds);
  const derived = deriveOpenCanvasStageState(restored, bounds);

  assert.equal(derived.splitTabIds.length, 0);
  assert.equal(derived.floatingWindows.length, 1);
  assert.equal(derived.floatingWindows[0].tabId, 't1');
  assert.deepEqual(derived.dockedTabIds, ['t2']);
});
