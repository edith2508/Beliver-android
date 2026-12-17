import test from 'node:test';
import assert from 'node:assert/strict';

import {
  clampFloatingWindowRect,
  computeBottomCornerResizeRect,
  computeFloatingDragRect,
  computeFloatingPresetRect,
  computeIsolatedFloatingZOrder,
  computeTiledFloatingRects,
  detectExtremeEdgeMinimize,
  type FloatingPresetName,
} from './floatingWindowEngine';
import type { CanvasFloatingWindow } from '../types/study';

test('Bottom-two-corner resize strictly anchors top-left (SE) and top-right (SW) without drift', () => {
  const bounds = { width: 1200, height: 800 };
  const origin = { x: 240, y: 120, w: 420, h: 320 };
  const origRight = origin.x + origin.w;

  // Bottom-Right (SE): x and y stay anchored, width & height grow/shrink
  const seGrow = computeBottomCornerResizeRect(origin, 'se', 110, 90, bounds, 280, 200);
  assert.deepEqual(seGrow, { x: 240, y: 120, w: 530, h: 410 });

  // Extreme shrink on SE respects minW/minH and keeps origin anchored
  const seShrink = computeBottomCornerResizeRect(origin, 'se', -999, -999, bounds, 280, 200);
  assert.deepEqual(seShrink, { x: 240, y: 120, w: 280, h: 200 });

  // Bottom-Left (SW): right edge (x + w) and top edge (y) stay strictly anchored
  const swGrow = computeBottomCornerResizeRect(origin, 'sw', -80, 75, bounds, 280, 200);
  assert.equal(swGrow.x + swGrow.w, origRight);
  assert.equal(swGrow.y, origin.y);
  assert.equal(swGrow.x, 160);
  assert.equal(swGrow.w, 500);
  assert.equal(swGrow.h, 395);

  // Extreme shrink on SW stops at minW without pushing right edge past origRight
  const swShrink = computeBottomCornerResizeRect(origin, 'sw', 999, -999, bounds, 280, 200);
  assert.equal(swShrink.x + swShrink.w, origRight);
  assert.equal(swShrink.w, 280);
  assert.equal(swShrink.h, 200);
  assert.equal(swShrink.y, origin.y);

  // Clamping at left stage edge on SW keeps right edge anchored
  const swLeftEdge = computeBottomCornerResizeRect(origin, 'sw', -1000, 1000, bounds, 280, 200);
  assert.equal(swLeftEdge.x, 8);
  assert.equal(swLeftEdge.x + swLeftEdge.w, origRight);
  assert.equal(swLeftEdge.y + swLeftEdge.h, bounds.height - 8);
});

test('Drag rect locks dimensions strictly and extreme-edge minimize triggers only on intentional edge drags', () => {
  const bounds = { width: 1000, height: 700 };
  const origin = { x: 200, y: 100, w: 400, h: 300 };

  const drag = computeFloatingDragRect(origin, 150, 80, bounds);
  assert.equal(drag.committedRect.w, 400);
  assert.equal(drag.committedRect.h, 300);
  assert.equal(drag.committedRect.x, 350);
  assert.equal(drag.committedRect.y, 180);

  // Tiny accidental nudge near edge should NOT minimize
  assert.equal(
    detectExtremeEdgeMinimize({
      dragDistancePx: 20,
      dx: -18,
      pointerClientX: 5,
      stageLeft: 0,
      stageRight: 1000,
      rawWindowLeft: -20,
      rawWindowRight: 380,
      windowWidth: 400,
      stageWidth: 1000,
    }),
    null
  );

  // Placing a window neatly near the right edge (only 24px overhang) should NOT falsely minimize
  assert.equal(
    detectExtremeEdgeMinimize({
      dragDistancePx: 140,
      dx: 140,
      pointerClientX: 740,
      stageLeft: 0,
      stageRight: 1000,
      rawWindowLeft: 464,
      rawWindowRight: 1024,
      windowWidth: 560,
      stageWidth: 1000,
    }),
    null
  );

  // Dragging AWAY from the left edge must NOT falsely minimize even when pointer starts near left edge
  assert.equal(
    detectExtremeEdgeMinimize({
      dragDistancePx: 55,
      dx: 42,
      pointerClientX: 30,
      stageLeft: 0,
      stageRight: 1000,
      rawWindowLeft: -70,
      rawWindowRight: 330,
      windowWidth: 400,
      stageWidth: 1000,
    }),
    null
  );

  // Near-edge diagonal push (small dx = +10, larger dy = 45) into right pointer bezel triggers 'right'
  assert.equal(
    detectExtremeEdgeMinimize({
      dragDistancePx: 46,
      dx: 10,
      pointerClientX: 960,
      stageLeft: 0,
      stageRight: 1000,
      rawWindowLeft: 560,
      rawWindowRight: 1020,
      windowWidth: 460,
      stageWidth: 1000,
    }),
    'right'
  );

  // Near-edge intentional push into left bezel (pointer within 56px) triggers 'left' smoothly
  assert.equal(
    detectExtremeEdgeMinimize({
      dragDistancePx: 44,
      dx: -40,
      pointerClientX: 38,
      stageLeft: 0,
      stageRight: 1000,
      rawWindowLeft: -30,
      rawWindowRight: 370,
      windowWidth: 400,
      stageWidth: 1000,
    }),
    'left'
  );

  // Wide desktop window (560px) pushed >= 64px past right edge triggers 'right' immediately
  // even though center pointer is still >200px from screen edge
  const wideDrag = computeFloatingDragRect({ x: 420, y: 100, w: 560, h: 420 }, 90, 0, bounds, true);
  assert.ok(wideDrag.visualX + 560 >= bounds.width + 64);
  assert.equal(
    detectExtremeEdgeMinimize({
      dragDistancePx: 90,
      dx: 90,
      pointerClientX: 790,
      stageLeft: 0,
      stageRight: 1000,
      rawWindowLeft: 510,
      rawWindowRight: 1070,
      windowWidth: 560,
      stageWidth: 1000,
    }),
    'right'
  );

  // Intentional drag to extreme left edge triggers 'left'
  assert.equal(
    detectExtremeEdgeMinimize({
      dragDistancePx: 180,
      dx: -180,
      pointerClientX: 12,
      stageLeft: 0,
      stageRight: 1000,
      rawWindowLeft: -150,
      rawWindowRight: 250,
      windowWidth: 400,
      stageWidth: 1000,
    }),
    'left'
  );

  // Intentional drag to extreme right edge triggers 'right'
  assert.equal(
    detectExtremeEdgeMinimize({
      dragDistancePx: 220,
      dx: 220,
      pointerClientX: 988,
      stageLeft: 0,
      stageRight: 1000,
      rawWindowLeft: 760,
      rawWindowRight: 1160,
      windowWidth: 400,
      stageWidth: 1000,
    }),
    'right'
  );
});

test('All snap/size presets and tiling stay strictly inside stage bounds on both desktop and mobile', () => {
  const presets: FloatingPresetName[] = [
    'left-half',
    'right-half',
    'top-half',
    'bottom-half',
    'center',
    'compact',
    'standard',
    'wide',
    'tall',
  ];

  for (const bounds of [
    { width: 1280, height: 780 },
    { width: 390, height: 700 },
  ]) {
    for (const preset of presets) {
      const r = computeFloatingPresetRect(preset, bounds);
      assert.ok(r.x >= 8 && r.y >= 8, `${preset} violated top/left pad on ${bounds.width}`);
      assert.ok(r.x + r.w <= bounds.width - 8, `${preset} overflowed right on ${bounds.width}`);
      assert.ok(r.y + r.h <= bounds.height - 8, `${preset} overflowed bottom on ${bounds.width}`);
    }
  }

  const tiled = computeTiledFloatingRects(['a', 'b', 'c'], { width: 1200, height: 760 });
  assert.equal(Object.keys(tiled).length, 3);
  for (const r of Object.values(tiled)) {
    const clamped = clampFloatingWindowRect(r, { width: 1200, height: 760 });
    assert.deepEqual(r, clamped);
  }
});

test('Isolated stride-5 Z-order separates sibling floating windows, child overlays, pinned windows, and modals', () => {
  const mk = (tabId: string, zIndex: number, pinnedOnTop = false): CanvasFloatingWindow => ({
    tabId,
    x: 40,
    y: 40,
    w: 400,
    h: 300,
    zIndex,
    minimized: false,
    maximized: false,
    pinnedOnTop,
  });

  const { windowZMap, slotZMap } = computeIsolatedFloatingZOrder([
    mk('a', 10),
    mk('b', 11),
    mk('c', 12),
    mk('p1', 13, true),
    mk('p2', 14, true),
  ]);

  assert.ok(slotZMap.a + 1 < windowZMap.b);
  assert.ok(slotZMap.b + 1 < windowZMap.c);
  assert.ok(slotZMap.c + 1 < windowZMap.p1);
  assert.ok(slotZMap.p1 + 1 < windowZMap.p2);
  assert.ok(slotZMap.p2 + 1 < 180);
});
