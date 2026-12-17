/**
 * Pure gesture & markup geometry engine for Canvas Study's dedicated Drive Viewer.
 * Supports:
 * - Two-finger pinch-to-zoom anchored cleanly on the pinch midpoint
 * - One-finger pan in zoom mode with exact scroll bounds clamping
 * - Clean Pen, Highlighter, Eraser (segment hit-test), and Note Pin coordinate transforms
 */

export const DRIVE_MIN_ZOOM = 0.5;
export const DRIVE_MAX_ZOOM = 4.0;
export const DRIVE_ZOOM_PRESETS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4] as const;

export type DriveMarkupTool = 'off' | 'pen' | 'highlight' | 'eraser' | 'pin';
export type DriveMarkupSize = 'sm' | 'md' | 'lg';

export interface DrivePoint {
  x: number;
  y: number;
}

export interface DriveMarkupStroke {
  id: string;
  tool: 'pen' | 'highlight';
  color: string;
  size: DriveMarkupSize;
  page?: number;
  points: DrivePoint[];
}

export interface DriveMarkupPin {
  id: string;
  x: number;
  y: number;
  page: number;
  text: string;
  createdAt: number;
}

export interface DriveMarkupStore {
  strokes: DriveMarkupStroke[];
  pins: DriveMarkupPin[];
}

export interface DriveContentGeometry {
  scale: number;
  viewportWidth: number;
  viewportHeight: number;
  contentWidth: number;
  contentHeight: number;
  offsetX: number;
  offsetY: number;
  maxScrollLeft: number;
  maxScrollTop: number;
  scrollable: boolean;
}

export function clampDriveZoom(raw: number): number {
  if (!Number.isFinite(raw)) return 1;
  const clamped = Math.max(DRIVE_MIN_ZOOM, Math.min(DRIVE_MAX_ZOOM, raw));
  return Math.round(clamped * 100) / 100;
}

export function computeTwoFingerDistance(p1: DrivePoint, p2: DrivePoint): number {
  return Math.hypot(p2.x - p1.x, p2.y - p1.y);
}

export function computeTwoFingerMidpoint(p1: DrivePoint, p2: DrivePoint): DrivePoint {
  return {
    x: (p1.x + p2.x) * 0.5,
    y: (p1.y + p2.y) * 0.5,
  };
}

/**
 * Computes exact pixel geometry for the Drive document stage at ANY zoom level (0.5x–4.0x).
 * - For zoom < 1.0: the scaled document stage shrinks cleanly and centers inside the viewport mat.
 * - For zoom >= 1.0: the scaled document stage expands to exact pixel dimensions with scroll bounds.
 */
export function computeDriveContentGeometry(
  zoom: number,
  viewportWidth: number,
  viewportHeight: number
): DriveContentGeometry {
  const safeW = Math.max(1, Math.round(viewportWidth));
  const safeH = Math.max(1, Math.round(viewportHeight));
  const scale = clampDriveZoom(zoom);
  const contentWidth = Math.max(1, Math.round(safeW * scale));
  const contentHeight = Math.max(1, Math.round(safeH * scale));
  const offsetX = contentWidth < safeW ? Math.round((safeW - contentWidth) * 0.5) : 0;
  const offsetY = contentHeight < safeH ? Math.round((safeH - contentHeight) * 0.5) : 0;
  const maxScrollLeft = Math.max(0, contentWidth - safeW);
  const maxScrollTop = Math.max(0, contentHeight - safeH);
  return {
    scale,
    viewportWidth: safeW,
    viewportHeight: safeH,
    contentWidth,
    contentHeight,
    offsetX,
    offsetY,
    maxScrollLeft,
    maxScrollTop,
    scrollable: maxScrollLeft > 0 || maxScrollTop > 0,
  };
}

export function computeMaxDriveScroll(
  zoom: number,
  viewportWidth: number,
  viewportHeight: number
): { maxScrollLeft: number; maxScrollTop: number } {
  const geom = computeDriveContentGeometry(zoom, viewportWidth, viewportHeight);
  return {
    maxScrollLeft: geom.maxScrollLeft,
    maxScrollTop: geom.maxScrollTop,
  };
}

/**
 * Computes the next zoom level and scroll offsets anchored on a viewport point (anchorX, anchorY),
 * keeping the document point underneath stationary across both zoom-in and zoom-out (0.5x–4.0x).
 */
export function computeAnchoredDriveZoom(input: {
  startZoom: number;
  targetZoom: number;
  startScrollLeft: number;
  startScrollTop: number;
  anchorX: number; // relative to viewport left (0..viewportWidth)
  anchorY: number; // relative to viewport top (0..viewportHeight)
  viewportWidth: number;
  viewportHeight: number;
}): {
  zoom: number;
  scrollLeft: number;
  scrollTop: number;
} {
  const prevGeom = computeDriveContentGeometry(input.startZoom, input.viewportWidth, input.viewportHeight);
  const nextGeom = computeDriveContentGeometry(input.targetZoom, input.viewportWidth, input.viewportHeight);

  if (!nextGeom.scrollable) {
    return {
      zoom: nextGeom.scale,
      scrollLeft: 0,
      scrollTop: 0,
    };
  }

  // Normalized document point currently under the anchor
  const docX = Math.max(
    0,
    Math.min(1, (input.anchorX + Math.max(0, input.startScrollLeft) - prevGeom.offsetX) / prevGeom.contentWidth)
  );
  const docY = Math.max(
    0,
    Math.min(1, (input.anchorY + Math.max(0, input.startScrollTop) - prevGeom.offsetY) / prevGeom.contentHeight)
  );

  const rawScrollLeft = docX * nextGeom.contentWidth + nextGeom.offsetX - input.anchorX;
  const rawScrollTop = docY * nextGeom.contentHeight + nextGeom.offsetY - input.anchorY;

  return {
    zoom: nextGeom.scale,
    scrollLeft: Math.max(0, Math.min(nextGeom.maxScrollLeft, Math.round(rawScrollLeft))),
    scrollTop: Math.max(0, Math.min(nextGeom.maxScrollTop, Math.round(rawScrollTop))),
  };
}

/**
 * Computes the next zoom level and scroll offsets when pinching with two fingers,
 * keeping the document point under the pinch midpoint anchored in place.
 */
export function computePinchZoomTransform(input: {
  startDistance: number;
  currentDistance: number;
  startZoom: number;
  startScrollLeft: number;
  startScrollTop: number;
  midpointX: number; // relative to viewport left (0..viewportWidth)
  midpointY: number; // relative to viewport top (0..viewportHeight)
  viewportWidth: number;
  viewportHeight: number;
}): {
  zoom: number;
  scrollLeft: number;
  scrollTop: number;
} {
  const safeStartDist = Math.max(8, input.startDistance);
  const safeCurrDist = Math.max(8, input.currentDistance);
  const ratio = safeCurrDist / safeStartDist;
  const startZoom = clampDriveZoom(input.startZoom);
  const targetZoom = clampDriveZoom(startZoom * ratio);

  return computeAnchoredDriveZoom({
    startZoom,
    targetZoom,
    startScrollLeft: input.startScrollLeft,
    startScrollTop: input.startScrollTop,
    anchorX: input.midpointX,
    anchorY: input.midpointY,
    viewportWidth: input.viewportWidth,
    viewportHeight: input.viewportHeight,
  });
}

/**
 * Computes clamped scroll offsets during one-finger pan in zoom mode.
 */
export function computeOneFingerPanScroll(input: {
  startScrollLeft: number;
  startScrollTop: number;
  deltaX: number; // currentClientX - startClientX
  deltaY: number; // currentClientY - startClientY
  zoom: number;
  viewportWidth: number;
  viewportHeight: number;
}): {
  scrollLeft: number;
  scrollTop: number;
} {
  const { maxScrollLeft, maxScrollTop } = computeMaxDriveScroll(
    input.zoom,
    input.viewportWidth,
    input.viewportHeight
  );
  const nextLeft = Math.max(0, Math.min(maxScrollLeft, Math.round(input.startScrollLeft - input.deltaX)));
  const nextTop = Math.max(0, Math.min(maxScrollTop, Math.round(input.startScrollTop - input.deltaY)));
  return { scrollLeft: nextLeft, scrollTop: nextTop };
}

/**
 * Maps a viewport pointer coordinate into normalized [0..1] Drive document space,
 * accounting for active zoom (including zoom-out mat offsets) and scroll/pan offsets
 * so strokes and pins stay pixel-locked to the page at every zoom level (50%–400%).
 */
export function screenPointToContentNormalized(
  clientX: number,
  clientY: number,
  viewportRect: { left: number; top: number; width: number; height: number },
  scrollLeft: number,
  scrollTop: number,
  zoom: number
): DrivePoint | null {
  if (viewportRect.width <= 0 || viewportRect.height <= 0) return null;
  const geom = computeDriveContentGeometry(zoom, viewportRect.width, viewportRect.height);
  const relX = clientX - viewportRect.left + (geom.scrollable ? Math.max(0, scrollLeft) : 0) - geom.offsetX;
  const relY = clientY - viewportRect.top + (geom.scrollable ? Math.max(0, scrollTop) : 0) - geom.offsetY;
  return {
    x: Math.max(0, Math.min(1, relX / geom.contentWidth)),
    y: Math.max(0, Math.min(1, relY / geom.contentHeight)),
  };
}

/**
 * Maps a normalized [0..1] document coordinate back into viewport pixel coordinates
 * for crisp HTML5 canvas stroke rendering at any zoom/pan state (50%–400%).
 */
export function contentNormalizedToViewportPx(
  pt: DrivePoint,
  viewportWidth: number,
  viewportHeight: number,
  scrollLeft: number,
  scrollTop: number,
  zoom: number
): DrivePoint {
  const geom = computeDriveContentGeometry(zoom, viewportWidth, viewportHeight);
  return {
    x: geom.offsetX + pt.x * geom.contentWidth - (geom.scrollable ? Math.max(0, scrollLeft) : 0),
    y: geom.offsetY + pt.y * geom.contentHeight - (geom.scrollable ? Math.max(0, scrollTop) : 0),
  };
}

export function getStrokePixelWidth(tool: 'pen' | 'highlight', size: DriveMarkupSize, zoom = 1): number {
  const base =
    tool === 'highlight'
      ? size === 'sm'
        ? 14
        : size === 'lg'
          ? 30
          : 22
      : size === 'sm'
        ? 2
        : size === 'lg'
          ? 5.5
          : 3.2;
  return base * Math.max(0.5, Math.min(3.0, zoom));
}

export function getEraserPixelRadius(size: DriveMarkupSize): number {
  return size === 'sm' ? 12 : size === 'lg' ? 30 : 20;
}

/**
 * Appends a pointer sample only when moved beyond minDist so strokes stay lightweight
 * and smooth without noisy duplicate samples.
 */
export function appendFilteredStrokePoint(
  points: DrivePoint[],
  nextPt: DrivePoint,
  minDist = 0.0022
): DrivePoint[] {
  if (points.length === 0) return [nextPt];
  const last = points[points.length - 1];
  if (Math.hypot(nextPt.x - last.x, nextPt.y - last.y) < minDist) {
    return points;
  }
  return [...points, nextPt];
}

/**
 * Euclidean distance from point P to line segment AB.
 */
export function pointToSegmentDistance(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-12) {
    return Math.hypot(px - ax, py - ay);
  }
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  const projX = ax + t * dx;
  const projY = ay + t * dy;
  return Math.hypot(px - projX, py - projY);
}

/**
 * Returns IDs of all strokes hit by an eraser point at viewport pixel coordinates.
 * Accurate across single-point dots and multi-segment curves at any zoom/pan level.
 */
export function findStrokesHitByEraser(input: {
  strokes: DriveMarkupStroke[];
  eraserViewportX: number;
  eraserViewportY: number;
  eraserRadiusPx: number;
  viewportWidth: number;
  viewportHeight: number;
  scrollLeft: number;
  scrollTop: number;
  zoom: number;
}): Set<string> {
  const hitIds = new Set<string>();
  const {
    strokes,
    eraserViewportX,
    eraserViewportY,
    eraserRadiusPx,
    viewportWidth,
    viewportHeight,
    scrollLeft,
    scrollTop,
    zoom,
  } = input;

  for (const stroke of strokes) {
    if (!stroke.points || stroke.points.length === 0) continue;
    const strokeHalfW = getStrokePixelWidth(stroke.tool, stroke.size || 'md', zoom) * 0.5;
    const threshold = eraserRadiusPx + strokeHalfW;

    if (stroke.points.length === 1) {
      const p = contentNormalizedToViewportPx(
        stroke.points[0],
        viewportWidth,
        viewportHeight,
        scrollLeft,
        scrollTop,
        zoom
      );
      if (Math.hypot(eraserViewportX - p.x, eraserViewportY - p.y) <= threshold) {
        hitIds.add(stroke.id);
      }
      continue;
    }

    let prev = contentNormalizedToViewportPx(
      stroke.points[0],
      viewportWidth,
      viewportHeight,
      scrollLeft,
      scrollTop,
      zoom
    );
    for (let i = 1; i < stroke.points.length; i += 1) {
      const curr = contentNormalizedToViewportPx(
        stroke.points[i],
        viewportWidth,
        viewportHeight,
        scrollLeft,
        scrollTop,
        zoom
      );
      if (
        pointToSegmentDistance(
          eraserViewportX,
          eraserViewportY,
          prev.x,
          prev.y,
          curr.x,
          curr.y
        ) <= threshold
      ) {
        hitIds.add(stroke.id);
        break;
      }
      prev = curr;
    }
  }
  return hitIds;
}

/**
 * Renders a stroke onto a 2D canvas context using quadratic midpoint Bezier smoothing
 * for crisp, natural Pen and translucent Highlighter lines (including single-point dots).
 */
export function drawSmoothStrokeOnCanvas(
  ctx: CanvasRenderingContext2D,
  stroke: DriveMarkupStroke,
  viewportWidth: number,
  viewportHeight: number,
  scrollLeft: number,
  scrollTop: number,
  zoom: number
): void {
  if (!stroke.points || stroke.points.length === 0) return;
  const pts = stroke.points.map((pt) =>
    contentNormalizedToViewportPx(pt, viewportWidth, viewportHeight, scrollLeft, scrollTop, zoom)
  );
  const lineWidth = getStrokePixelWidth(stroke.tool, stroke.size || 'md', zoom);

  ctx.save();
  ctx.strokeStyle = stroke.color;
  ctx.fillStyle = stroke.color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.globalAlpha = stroke.tool === 'highlight' ? 0.34 : 0.96;
  if (stroke.tool === 'highlight') {
    ctx.globalCompositeOperation = 'multiply';
  }

  if (pts.length === 1) {
    ctx.beginPath();
    ctx.arc(pts[0].x, pts[0].y, Math.max(1.5, lineWidth * 0.5), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  if (pts.length === 2) {
    ctx.lineTo(pts[1].x, pts[1].y);
  } else {
    for (let i = 1; i < pts.length - 1; i += 1) {
      const midX = (pts[i].x + pts[i + 1].x) * 0.5;
      const midY = (pts[i].y + pts[i + 1].y) * 0.5;
      ctx.quadraticCurveTo(pts[i].x, pts[i].y, midX, midY);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last.x, last.y);
  }
  ctx.stroke();
  ctx.restore();
}
