/**
 * Dedicated Minimal Floating Window Engine
 *
 * Single source of truth for floating window geometry, bottom-two-corner ('sw' | 'se')
 * resizing, 60fps drag clamping, extreme-edge minimize detection, snap/size presets,
 * tiling, and strict stride-5 z-order isolation.
 */

import type { CanvasFloatingWindow } from '../types/study';
import type { WorkspaceBounds } from './canvasWindowManager';

export type BottomCornerResizeHandle = 'sw' | 'se';
export type ExtremeEdgeSide = 'left' | 'right' | null;

export type FloatingPresetName =
  | 'left-half'
  | 'right-half'
  | 'top-half'
  | 'bottom-half'
  | 'center'
  | 'compact'
  | 'standard'
  | 'wide'
  | 'tall';

export interface FloatingRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const FLOATING_STAGE_PAD = 8;
export const FLOATING_DEFAULT_MIN_W = 280;
export const FLOATING_DEFAULT_MIN_H = 200;

/**
 * Clamp any floating rectangle cleanly inside the current Canvas stage bounds.
 */
export function clampFloatingWindowRect(
  rect: FloatingRect,
  bounds: WorkspaceBounds,
  minW = FLOATING_DEFAULT_MIN_W,
  minH = FLOATING_DEFAULT_MIN_H
): FloatingRect {
  const safeBoundsW = Math.max(320, Math.round(bounds.width || 960));
  const safeBoundsH = Math.max(240, Math.round(bounds.height || 640));
  const pad = FLOATING_STAGE_PAD;

  const maxW = Math.max(220, safeBoundsW - pad * 2);
  const maxH = Math.max(160, safeBoundsH - pad * 2);
  const effMinW = Math.min(minW, maxW);
  const effMinH = Math.min(minH, maxH);

  const w = Math.round(Math.min(maxW, Math.max(effMinW, Number.isFinite(rect.w) ? rect.w : effMinW)));
  const h = Math.round(Math.min(maxH, Math.max(effMinH, Number.isFinite(rect.h) ? rect.h : effMinH)));

  const maxX = Math.max(pad, safeBoundsW - w - pad);
  const maxY = Math.max(pad, safeBoundsH - h - pad);

  const x = Math.round(Math.min(maxX, Math.max(pad, Number.isFinite(rect.x) ? rect.x : pad)));
  const y = Math.round(Math.min(maxY, Math.max(pad, Number.isFinite(rect.y) ? rect.y : pad)));

  return { x, y, w, h };
}

/**
 * Pure move calculation during 60fps drag. Locks width & height strictly.
 * Allows brief visual overhang on left/right so the extreme-edge minimize gesture
 * feels responsive, while keeping the top chrome always reachable inside the stage.
 */
export function computeFloatingDragRect(
  origin: FloatingRect,
  dx: number,
  dy: number,
  bounds: WorkspaceBounds,
  allowEdgeOverhang = true
): {
  visualX: number;
  visualY: number;
  committedRect: FloatingRect;
} {
  const safeBoundsW = Math.max(320, Math.round(bounds.width || 960));
  const safeBoundsH = Math.max(240, Math.round(bounds.height || 640));
  const pad = FLOATING_STAGE_PAD;

  const w = Math.round(origin.w);
  const h = Math.round(origin.h);

  const rawX = Math.round(origin.x + dx);
  const rawY = Math.round(origin.y + dy);

  const overhangX = allowEdgeOverhang ? Math.min(Math.round(w * 0.55), 220) : 0;
  const minVisualX = pad - overhangX;
  const maxVisualX = safeBoundsW - w - pad + overhangX;
  const minVisualY = pad;
  const maxVisualY = Math.max(pad, safeBoundsH - Math.min(h, 64) - pad);

  const visualX = Math.round(Math.min(maxVisualX, Math.max(minVisualX, rawX)));
  const visualY = Math.round(Math.min(maxVisualY, Math.max(minVisualY, rawY)));

  const committedRect = clampFloatingWindowRect({ x: rawX, y: rawY, w, h }, bounds, w, h);

  return { visualX, visualY, committedRect };
}

/**
 * Detect whether a floating drag has reached the extreme left or right stage boundary
 * to trigger the Extreme-Edge Minimize gesture into the sidebar rail.
 *
 * Mirrors the proven `resolveFloatingEdgeDockSide` geometry:
 *  - Pointer within 56px of the stage left/right edge (comfortably inside Android's 24px back-swipe bezel)
 *  - OR raw window body pushed >= 64px past the left/right stage boundary (effortless when grabbing
 *    the center three-dots pill of a 400–540px wide window, while never falsely triggering when
 *    merely placing a window neatly near the edge)
 *  - No brittle `dx <= -14 / dx >= 14` lock that blocks diagonal or edge-adjacent drags; only guards
 *    against actively dragging away from an edge (`dx > 16` for left, `dx < -16` for right).
 */
export function detectExtremeEdgeMinimize(params: {
  dragDistancePx: number;
  dx?: number;
  pointerClientX: number;
  stageLeft: number;
  stageRight: number;
  rawWindowLeft: number;
  rawWindowRight: number;
  windowWidth: number;
  stageWidth: number;
}): ExtremeEdgeSide {
  const {
    dragDistancePx,
    dx,
    pointerClientX,
    stageLeft,
    stageRight,
    rawWindowLeft,
    rawWindowRight,
    stageWidth,
  } = params;

  // Require an intentional drag so small taps/nudges never accidentally minimize
  if (dragDistancePx < 36 || stageWidth < 260) return null;

  const pointerTriggerPx = 56;
  const overhangTriggerPx = 64;

  // Only block a side if the user is clearly dragging AWAY from that edge
  const draggingAwayFromLeft = dx !== undefined && dx > 16;
  const draggingAwayFromRight = dx !== undefined && dx < -16;

  const hitLeftEdge =
    !draggingAwayFromLeft &&
    (pointerClientX <= stageLeft + pointerTriggerPx || rawWindowLeft <= -overhangTriggerPx);
  const hitRightEdge =
    !draggingAwayFromRight &&
    (pointerClientX >= stageRight - pointerTriggerPx || rawWindowRight >= stageWidth + overhangTriggerPx);

  if (hitLeftEdge && !hitRightEdge) return 'left';
  if (hitRightEdge && !hitLeftEdge) return 'right';
  if (hitLeftEdge && hitRightEdge) {
    const mid = (stageLeft + stageRight) / 2;
    return pointerClientX >= mid ? 'right' : 'left';
  }
  return null;
}

/**
 * Pure Bottom-Two-Corner ('sw' | 'se') Resize Calculation.
 * - 'se' (bottom-right): top-left (x, y) is strictly anchored.
 * - 'sw' (bottom-left): top-right (x + w, y) is strictly anchored without drifting.
 */
export function computeBottomCornerResizeRect(
  origin: FloatingRect,
  corner: BottomCornerResizeHandle,
  dx: number,
  dy: number,
  bounds: WorkspaceBounds,
  minW = FLOATING_DEFAULT_MIN_W,
  minH = FLOATING_DEFAULT_MIN_H
): FloatingRect {
  const safeBoundsW = Math.max(320, Math.round(bounds.width || 960));
  const safeBoundsH = Math.max(240, Math.round(bounds.height || 640));
  const pad = FLOATING_STAGE_PAD;

  const maxStageW = Math.max(220, safeBoundsW - pad * 2);
  const maxStageH = Math.max(160, safeBoundsH - pad * 2);
  const effMinW = Math.min(minW, maxStageW);
  const effMinH = Math.min(minH, maxStageH);

  // Top edge y stays anchored for both bottom corners
  const anchoredY = Math.round(Math.min(safeBoundsH - effMinH - pad, Math.max(pad, origin.y)));
  const maxHFromY = Math.max(effMinH, safeBoundsH - pad - anchoredY);
  const nextH = Math.round(Math.min(maxHFromY, Math.max(effMinH, origin.h + dy)));

  if (corner === 'se') {
    const anchoredX = Math.round(Math.min(safeBoundsW - effMinW - pad, Math.max(pad, origin.x)));
    const maxWFromX = Math.max(effMinW, safeBoundsW - pad - anchoredX);
    const nextW = Math.round(Math.min(maxWFromX, Math.max(effMinW, origin.w + dx)));
    return { x: anchoredX, y: anchoredY, w: nextW, h: nextH };
  }

  // 'sw' corner: strictly anchor the right edge (origin.x + origin.w)
  const anchoredRight = Math.round(
    Math.min(safeBoundsW - pad, Math.max(pad + effMinW, origin.x + origin.w))
  );
  const minLeft = pad;
  const maxLeft = anchoredRight - effMinW;
  const nextX = Math.round(Math.min(maxLeft, Math.max(minLeft, origin.x + dx)));
  const nextW = anchoredRight - nextX;

  return { x: nextX, y: anchoredY, w: nextW, h: nextH };
}

/**
 * Clean snap & size presets strictly inside Canvas stage bounds.
 */
export function computeFloatingPresetRect(
  preset: FloatingPresetName,
  bounds: WorkspaceBounds,
  minW = FLOATING_DEFAULT_MIN_W,
  minH = FLOATING_DEFAULT_MIN_H
): FloatingRect {
  const bw = Math.max(320, Math.round(bounds.width || 960));
  const bh = Math.max(240, Math.round(bounds.height || 640));
  const pad = 10;
  const gap = 10;
  const usableW = Math.max(240, bw - pad * 2);
  const usableH = Math.max(180, bh - pad * 2);

  let target: FloatingRect;
  switch (preset) {
    case 'left-half': {
      const w = Math.floor((usableW - gap) / 2);
      target = { x: pad, y: pad, w, h: usableH };
      break;
    }
    case 'right-half': {
      const w = Math.floor((usableW - gap) / 2);
      target = { x: bw - pad - w, y: pad, w, h: usableH };
      break;
    }
    case 'top-half': {
      const h = Math.floor((usableH - gap) / 2);
      target = { x: pad, y: pad, w: usableW, h };
      break;
    }
    case 'bottom-half': {
      const h = Math.floor((usableH - gap) / 2);
      target = { x: pad, y: bh - pad - h, w: usableW, h };
      break;
    }
    case 'center': {
      const w = Math.round(usableW * 0.68);
      const h = Math.round(usableH * 0.74);
      target = { x: Math.round((bw - w) / 2), y: Math.round((bh - h) / 2), w, h };
      break;
    }
    case 'compact': {
      const w = Math.min(380, usableW);
      const h = Math.min(290, usableH);
      target = { x: bw - pad - w, y: pad + 8, w, h };
      break;
    }
    case 'standard': {
      const w = Math.min(540, Math.round(usableW * 0.56));
      const h = Math.min(440, Math.round(usableH * 0.68));
      target = { x: Math.round((bw - w) / 2), y: Math.round((bh - h) / 2), w, h };
      break;
    }
    case 'wide': {
      const w = Math.min(820, Math.round(usableW * 0.82));
      const h = Math.min(520, Math.round(usableH * 0.74));
      target = { x: Math.round((bw - w) / 2), y: Math.round((bh - h) / 2), w, h };
      break;
    }
    case 'tall': {
      const w = Math.min(430, Math.round(usableW * 0.44));
      const h = Math.round(usableH * 0.92);
      target = { x: bw - pad - w, y: Math.round((bh - h) / 2), w, h };
      break;
    }
  }

  return clampFloatingWindowRect(target, bounds, minW, minH);
}

/**
 * Tile multiple visible floating windows into a clean non-overlapping grid.
 */
export function computeTiledFloatingRects(
  tabIds: string[],
  bounds: WorkspaceBounds,
  getMinSize?: (tabId: string) => { minW: number; minH: number }
): Record<string, FloatingRect> {
  const result: Record<string, FloatingRect> = {};
  if (tabIds.length === 0) return result;

  const pad = 12;
  const gap = 10;
  const cols = tabIds.length <= 2 ? tabIds.length : Math.ceil(Math.sqrt(tabIds.length));
  const rows = Math.ceil(tabIds.length / cols);
  const cellW = Math.floor((Math.max(320, bounds.width) - pad * 2 - gap * (cols - 1)) / cols);
  const cellH = Math.floor((Math.max(240, bounds.height) - pad * 2 - gap * (rows - 1)) / rows);

  tabIds.forEach((tabId, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const x = pad + col * (cellW + gap);
    const y = pad + row * (cellH + gap);
    const mins = getMinSize?.(tabId) || { minW: FLOATING_DEFAULT_MIN_W, minH: FLOATING_DEFAULT_MIN_H };
    result[tabId] = clampFloatingWindowRect({ x, y, w: cellW, h: cellH }, bounds, mins.minW, mins.minH);
  });

  return result;
}

/**
 * Isolated stride-5 Z-order bands so sibling floating windows and their child
 * Drive/Browser/YouTube overlays can NEVER overlap each other or global modals.
 *   windowZ     = base
 *   slotZ       = base + 1 (persistent Drive/Browser/YouTube viewport)
 *   overlayZ    = base + 2 (Drive markup/Zoom HUD portal)
 *   headroom    = base + 3..4
 * Bottom dock sits at 180, drag shield at 195, global drawers/modals at 205+.
 */
export function computeIsolatedFloatingZOrder(
  floatingWindows: CanvasFloatingWindow[] | undefined
): { windowZMap: Record<string, number>; slotZMap: Record<string, number> } {
  const unpinned = [...(floatingWindows || [])]
    .filter((w) => !w.pinnedOnTop)
    .sort((a, b) => a.zIndex - b.zIndex);
  const pinned = [...(floatingWindows || [])]
    .filter((w) => Boolean(w.pinnedOnTop))
    .sort((a, b) => a.zIndex - b.zIndex);

  const windowZMap: Record<string, number> = {};
  const slotZMap: Record<string, number> = {};
  const STRIDE = 5;

  unpinned.forEach((fw, idx) => {
    const wz = 40 + idx * STRIDE;
    windowZMap[fw.tabId] = wz;
    slotZMap[fw.tabId] = wz + 1;
  });

  const pinnedBase = Math.max(85, 40 + unpinned.length * STRIDE + STRIDE);
  pinned.forEach((fw, idx) => {
    const wz = pinnedBase + idx * STRIDE;
    windowZMap[fw.tabId] = wz;
    slotZMap[fw.tabId] = wz + 1;
  });

  return { windowZMap, slotZMap };
}
