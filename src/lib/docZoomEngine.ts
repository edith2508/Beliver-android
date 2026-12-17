/**
 * Pure GPU-accelerated freeflow pinch/wheel zoom & pan engine for Document and Drive Viewers.
 *
 * Design guarantees:
 * - Zero re-render thrashing: live pinch/wheel drives pure CSS GPU `translate3d(tx, ty, 0) scale(relScale)`
 *   relative to `transform-origin: 0 0`, locking the content point under the finger midpoint / cursor.
 * - Never stops at 100% (`zoom === 1.0`): handles zooming into >100%, zooming out to <100%, and crossing
 *   100% seamlessly in a single fluid gesture.
 * - Exact commit math transitions GPU transform -> layout dimensions + scroll offsets with zero jump.
 */

export const MIN_DOC_ZOOM = 0.4;
export const MAX_DOC_ZOOM = 3.5;

export function clampDocZoom(
  raw: number,
  minZoom = MIN_DOC_ZOOM,
  maxZoom = MAX_DOC_ZOOM
): number {
  if (!Number.isFinite(raw)) return 1;
  return Number(Math.max(minZoom, Math.min(maxZoom, raw)).toFixed(3));
}

export interface LivePinchPreviewResult {
  effectiveZoom: number;
  relScale: number;
  tx: number;
  ty: number;
}

/**
 * Computes 60fps GPU preview transform (`translate3d(tx, ty, 0) scale(relScale)` with `transform-origin: 0 0`)
 * for simultaneous 2-finger pinch zoom + 2-finger freeflow pan (or focal wheel zoom).
 *
 * `originInStageX/Y` is the offset of the initial pinch midpoint inside the un-transformed stage box
 * (`startClientMidX - stageRect.left`, `startClientMidY - stageRect.top`) captured at gesture start.
 */
export function computeFreeflowPinchPreview(input: {
  startZoom: number;
  scaleFactor: number; // e.g., currentDist / startDist
  minZoom?: number;
  maxZoom?: number;
  originInStageX: number;
  originInStageY: number;
  panDeltaX: number; // currMidX - startMidX
  panDeltaY: number; // currMidY - startMidY
}): LivePinchPreviewResult {
  const minZ = input.minZoom ?? MIN_DOC_ZOOM;
  const maxZ = input.maxZoom ?? MAX_DOC_ZOOM;
  const safeStart = Math.max(minZ, Math.min(maxZ, Number.isFinite(input.startZoom) ? input.startZoom : 1));
  const safeFactor = Number.isFinite(input.scaleFactor) && input.scaleFactor > 0.05 ? input.scaleFactor : 1;
  const effectiveZoom = clampDocZoom(safeStart * safeFactor, minZ, maxZ);
  const relScale = effectiveZoom / safeStart;

  // Keep (originInStageX, originInStageY) pinned beneath (startMid + panDelta)
  const tx = input.panDeltaX + input.originInStageX * (1 - relScale);
  const ty = input.panDeltaY + input.originInStageY * (1 - relScale);

  return {
    effectiveZoom,
    relScale,
    tx: Number.isFinite(tx) ? tx : 0,
    ty: Number.isFinite(ty) ? ty : 0,
  };
}

/**
 * Computes the exact committed scroll container offsets after GPU pinch transform settles,
 * so resetting CSS `transform` to `none` and committing `effectiveZoom` produces zero visual jump.
 */
export function computeCommittedPinchScroll(input: {
  originInStageX: number;
  originInStageY: number;
  relScale: number;
  targetViewportX: number; // currMidX relative to scroll container left
  targetViewportY: number; // currMidY relative to scroll container top
  stagePaddingLeft?: number; // padding inside scroll container before stage left edge (e.g. 16px)
  stagePaddingTop?: number;
  nextContentWidth: number;
  nextContentHeight: number;
  viewportWidth: number;
  viewportHeight: number;
}): {
  scrollLeft: number;
  scrollTop: number;
} {
  const padX = input.stagePaddingLeft ?? 16;
  const padY = input.stagePaddingTop ?? 16;
  const maxScrollLeft = Math.max(0, Math.round(input.nextContentWidth + padX * 2 - input.viewportWidth));
  const maxScrollTop = Math.max(0, Math.round(input.nextContentHeight + padY * 2 - input.viewportHeight));

  if (maxScrollLeft <= 0 && maxScrollTop <= 0) {
    return { scrollLeft: 0, scrollTop: 0 };
  }

  const scaledX = input.originInStageX * input.relScale;
  const scaledY = input.originInStageY * input.relScale;

  const rawLeft = padX + scaledX - input.targetViewportX;
  const rawTop = padY + scaledY - input.targetViewportY;

  return {
    scrollLeft: maxScrollLeft > 0 ? Math.max(0, Math.min(maxScrollLeft, Math.round(rawLeft))) : 0,
    scrollTop: maxScrollTop > 0 ? Math.max(0, Math.min(maxScrollTop, Math.round(rawTop))) : 0,
  };
}

/**
 * Smooth exponential wheel/trackpad pinch factor so high-resolution trackpads and stepped mice
 * zoom smoothly through 100% without jarring discrete jumps.
 */
export function computeWheelZoomMultiplier(deltaY: number, deltaMode = 0): number {
  const pxDelta = deltaMode === 1 ? deltaY * 28 : deltaMode === 2 ? deltaY * 120 : deltaY;
  // Clamp extreme spikes per wheel frame
  const clamped = Math.max(-180, Math.min(180, pxDelta));
  return Math.exp(-clamped * 0.0045);
}

/**
 * Evaluates whether a 1-finger touch swipe at container bounds qualifies as an intentional page flip
 * (respecting active pinch cooldown so lifting one finger slightly before the other never flips pages).
 */
export function shouldCommitTouchPageFlip(input: {
  dx: number;
  dy: number;
  startAtLeftEdge: boolean;
  startAtRightEdge: boolean;
  currentPage: number;
  totalPages: number;
  nowMs: number;
  pinchCooldownUntilMs: number;
}): 'prev' | 'next' | null {
  if (input.nowMs < input.pinchCooldownUntilMs) return null;
  if (input.totalPages <= 1) return null;
  if (Math.abs(input.dx) < 52) return null;
  if (Math.abs(input.dx) <= Math.abs(input.dy) * 1.45) return null;

  if (input.dx > 0 && input.startAtLeftEdge && input.currentPage > 1) return 'prev';
  if (input.dx < 0 && input.startAtRightEdge && input.currentPage < input.totalPages) return 'next';
  return null;
}
