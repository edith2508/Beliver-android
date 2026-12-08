import type { A4Page, A4PaperTint, A4Stroke, A4StrokeTool, A4TemplateId } from '../types/study';

export type A4ResizeHandle = 'nw' | 'ne' | 'se' | 'sw' | 'start' | 'end' | 'rotate';

export const A4_SHAPE_AND_SYMBOL_TOOLS: A4StrokeTool[] = [
  'line',
  'arrow',
  'darrow',
  'curve',
  'angle',
  'rect',
  'rrect',
  'circle',
  'triangle',
  'diamond',
  'star',
  'check',
  'cross',
  'brace',
  'callout',
  'axes',
];

export const A4_AREA_SYMBOL_TOOLS: A4StrokeTool[] = [
  'rect',
  'rrect',
  'circle',
  'triangle',
  'diamond',
  'star',
  'check',
  'cross',
  'brace',
  'callout',
  'axes',
];

export const A4_CONNECTOR_TOOLS: A4StrokeTool[] = ['line', 'arrow', 'darrow', 'curve', 'angle'];

export function isShapeOrSymbolTool(tool: string): tool is A4StrokeTool {
  return A4_SHAPE_AND_SYMBOL_TOOLS.includes(tool as A4StrokeTool);
}

export function isConnectorTool(tool: string): boolean {
  return A4_CONNECTOR_TOOLS.includes(tool as A4StrokeTool);
}

export function computeAngleDegrees(
  vertex: { x: number; y: number },
  rayEnd: { x: number; y: number }
): { degrees: number; sweepDeg: number; label: string } {
  const dx = rayEnd.x - vertex.x;
  const dy = rayEnd.y - vertex.y;
  if (Math.hypot(dx, dy) < 1) {
    return { degrees: 0, sweepDeg: 0, label: '0.0°' };
  }
  const raw = (Math.atan2(-dy, dx) * 180) / Math.PI;
  const normalized = (raw + 360) % 360;
  const rounded = Number(normalized.toFixed(1));
  return {
    degrees: rounded,
    sweepDeg: rounded,
    label: `${rounded}°`,
  };
}

export function getCurveControlPoint(
  a: { x: number; y: number },
  b: { x: number; y: number }
): { x: number; y: number } {
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const bow = Math.min(84, Math.max(20, len * 0.28));
  return {
    x: mx - (dy / len) * bow,
    y: my + (dx / len) * bow,
  };
}

export function getNextStepBadgeNumber(textItems: Array<{ kind: string; text: string }> | undefined): number {
  if (!textItems || textItems.length === 0) return 1;
  let maxNum = 0;
  for (const item of textItems) {
    if (item.kind === 'step') {
      const parsed = Number.parseInt(item.text.trim(), 10);
      if (Number.isFinite(parsed) && parsed > maxNum) {
        maxNum = parsed;
      }
    }
  }
  return maxNum + 1;
}

export interface A4PaperStyleMeta {
  tintHex: string;
  template: A4TemplateId;
}

export const A4_TINT_HEX: Record<A4PaperTint, string> = {
  white: '#ffffff',
  cream: '#fdf8ec',
  ice: '#f1f7fe',
  mint: '#f0fdf6',
};

export function resolveEffectiveVisualWidth(
  tool: A4StrokeTool | 'text' | 'sticky' | 'formula' | 'step',
  width: number
): number {
  const safe = Math.max(0.5, Number.isFinite(width) ? width : 2.5);
  if (tool === 'eraser') return Math.max(12, safe * 4.5);
  if (tool === 'highlighter') return Math.max(14, safe * 4);
  if (tool === 'marker') return Math.max(5, safe * 1.8);
  if (tool === 'fountain') return Math.max(1.5, safe * 1.15);
  if (tool === 'pencil') return Math.max(1, safe * 0.95);
  return safe;
}

export function computeRealPaperPreviewMetrics(params: {
  tool: A4StrokeTool | 'text' | 'sticky' | 'formula' | 'step';
  width: number;
  canvasRenderedWidth: number;
  logicalWidth: number;
}): { scale: number; realScreenWidthPx: number; boxWidthPx: number; clipped: boolean } {
  const safeLogical = Math.max(100, params.logicalWidth || 680);
  const safeRendered = params.canvasRenderedWidth > 40 ? params.canvasRenderedWidth : 560;
  const scale = safeRendered / safeLogical;
  const logicalStrokeW = resolveEffectiveVisualWidth(params.tool, params.width);
  const realScreenWidthPx = Math.max(1.2, Number((logicalStrokeW * scale).toFixed(2)));
  return {
    scale,
    realScreenWidthPx,
    boxWidthPx: realScreenWidthPx,
    clipped: realScreenWidthPx > 28,
  };
}

export function distanceToSegment(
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
  if (lenSq <= 0.0001) {
    return Math.hypot(px - ax, py - ay);
  }
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  const projX = ax + t * dx;
  const projY = ay + t * dy;
  return Math.hypot(px - projX, py - projY);
}

export function getStrokeBox(stroke: A4Stroke): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  cx: number;
  cy: number;
  w: number;
  h: number;
  pad: number;
} | null {
  if (!stroke.points || stroke.points.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of stroke.points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  const pad = Math.max(8, (stroke.width || 2) + 4);
  return {
    minX,
    minY,
    maxX,
    maxY,
    cx: (minX + maxX) / 2,
    cy: (minY + maxY) / 2,
    w: Math.max(12, maxX - minX),
    h: Math.max(12, maxY - minY),
    pad,
  };
}

export function rotatePointAround(
  pt: { x: number; y: number },
  center: { x: number; y: number },
  deg: number
): { x: number; y: number } {
  if (!deg) return pt;
  const rad = (deg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = pt.x - center.x;
  const dy = pt.y - center.y;
  return {
    x: center.x + dx * cos - dy * sin,
    y: center.y + dx * sin + dy * cos,
  };
}

export function doesPointHitStroke(stroke: A4Stroke, pt: { x: number; y: number }, extraTolerance = 8): boolean {
  if (stroke.tool === 'eraser' || !stroke.points || stroke.points.length === 0) return false;
  const effW = resolveEffectiveVisualWidth(stroke.tool, stroke.width);
  const tol = Math.max(10, effW * 0.5 + extraTolerance);
  const box = getStrokeBox(stroke);
  if (!box) return false;

  // Transform pointer into local unrotated shape space if rotated
  const localPt = stroke.rotation
    ? rotatePointAround(pt, { x: box.cx, y: box.cy }, -stroke.rotation)
    : pt;

  if (isConnectorTool(stroke.tool) && stroke.points.length >= 2) {
    const a = stroke.points[0];
    const b = stroke.points[stroke.points.length - 1];
    return distanceToSegment(localPt.x, localPt.y, a.x, a.y, b.x, b.y) <= tol;
  }

  if (isShapeOrSymbolTool(stroke.tool) && stroke.points.length >= 2) {
    const a = stroke.points[0];
    const b = stroke.points[stroke.points.length - 1];
    const left = Math.min(a.x, b.x);
    const right = Math.max(a.x, b.x);
    const top = Math.min(a.y, b.y);
    const bottom = Math.max(a.y, b.y);

    if (stroke.filled || stroke.label || stroke.tool === 'axes' || stroke.tool === 'callout') {
      return (
        localPt.x >= left - tol &&
        localPt.x <= right + tol &&
        localPt.y >= top - tol &&
        localPt.y <= bottom + tol
      );
    }

    // Perimeter proximity check for hollow shapes/symbols (or interior near small symbols)
    if (right - left <= 46 && bottom - top <= 46) {
      return (
        localPt.x >= left - tol &&
        localPt.x <= right + tol &&
        localPt.y >= top - tol &&
        localPt.y <= bottom + tol
      );
    }
    const edges: Array<[number, number, number, number]> = [
      [left, top, right, top],
      [right, top, right, bottom],
      [right, bottom, left, bottom],
      [left, bottom, left, top],
    ];
    return edges.some(([x1, y1, x2, y2]) => distanceToSegment(localPt.x, localPt.y, x1, y1, x2, y2) <= tol);
  }

  if (stroke.points.length === 1) {
    return Math.hypot(localPt.x - stroke.points[0].x, localPt.y - stroke.points[0].y) <= tol;
  }

  for (let i = 1; i < stroke.points.length; i += 1) {
    const p0 = stroke.points[i - 1];
    const p1 = stroke.points[i];
    if (distanceToSegment(localPt.x, localPt.y, p0.x, p0.y, p1.x, p1.y) <= tol) {
      return true;
    }
  }
  return false;
}

export function findHitStroke(strokes: A4Stroke[], pt: { x: number; y: number }, extraTolerance = 8): A4Stroke | null {
  for (let i = strokes.length - 1; i >= 0; i -= 1) {
    const s = strokes[i];
    if (doesPointHitStroke(s, pt, extraTolerance)) {
      return s;
    }
  }
  return null;
}

export function eraseStrokesBySegment(
  strokes: A4Stroke[],
  fromPt: { x: number; y: number },
  toPt: { x: number; y: number }
): { nextStrokes: A4Stroke[]; removedIds: string[] } {
  const steps = Math.max(1, Math.ceil(Math.hypot(toPt.x - fromPt.x, toPt.y - fromPt.y) / 8));
  const hitSet = new Set<string>();
  for (let step = 0; step <= steps; step += 1) {
    const t = step / steps;
    const probe = {
      x: fromPt.x + (toPt.x - fromPt.x) * t,
      y: fromPt.y + (toPt.y - fromPt.y) * t,
    };
    const hit = findHitStroke(strokes, probe, 9);
    if (hit) hitSet.add(hit.id);
  }
  if (hitSet.size === 0) {
    return { nextStrokes: strokes, removedIds: [] };
  }
  return {
    nextStrokes: strokes.filter((s) => !hitSet.has(s.id)),
    removedIds: Array.from(hitSet),
  };
}

export function getHandlePositionsForStroke(stroke: A4Stroke): Array<{
  handle: A4ResizeHandle;
  x: number;
  y: number;
}> {
  if (!stroke.points || stroke.points.length < 2) return [];
  if (isConnectorTool(stroke.tool)) {
    const a = stroke.points[0];
    const b = stroke.points[stroke.points.length - 1];
    return [
      { handle: 'start', x: a.x, y: a.y },
      { handle: 'end', x: b.x, y: b.y },
    ];
  }
  const box = getStrokeBox(stroke);
  if (!box) return [];
  const x1 = box.minX - box.pad;
  const y1 = box.minY - box.pad;
  const x2 = box.maxX + box.pad;
  const y2 = box.maxY + box.pad;
  const rotDeg = stroke.rotation || 0;
  const center = { x: box.cx, y: box.cy };
  const raw: Array<{ handle: A4ResizeHandle; x: number; y: number }> = [
    { handle: 'nw', x: x1, y: y1 },
    { handle: 'ne', x: x2, y: y1 },
    { handle: 'se', x: x2, y: y2 },
    { handle: 'sw', x: x1, y: y2 },
    { handle: 'rotate', x: box.cx, y: y1 - 24 },
  ];
  return rotDeg
    ? raw.map((item) => ({ ...item, ...rotatePointAround({ x: item.x, y: item.y }, center, rotDeg) }))
    : raw;
}

export function hitTestSelectionHandle(stroke: A4Stroke, pt: { x: number; y: number }, radius = 13): A4ResizeHandle | null {
  const handles = getHandlePositionsForStroke(stroke);
  for (const h of handles) {
    if (Math.hypot(pt.x - h.x, pt.y - h.y) <= radius) {
      return h.handle;
    }
  }
  return null;
}

export function applyHandleTransformToStroke(
  originalStroke: A4Stroke,
  handle: A4ResizeHandle,
  pt: { x: number; y: number },
  options?: { snapAngle?: boolean }
): A4Stroke {
  if (!originalStroke.points || originalStroke.points.length < 2) return originalStroke;

  if (handle === 'start' || handle === 'end') {
    const a = originalStroke.points[0];
    const b = originalStroke.points[originalStroke.points.length - 1];
    return {
      ...originalStroke,
      points: handle === 'start' ? [{ ...a, x: pt.x, y: pt.y }, b] : [a, { ...b, x: pt.x, y: pt.y }],
    };
  }

  const box = getStrokeBox(originalStroke);
  if (!box) return originalStroke;
  const center = { x: box.cx, y: box.cy };

  if (handle === 'rotate') {
    const angleRad = Math.atan2(pt.y - center.y, pt.x - center.x);
    let deg = Math.round((angleRad * 180) / Math.PI + 90);
    if (options?.snapAngle) {
      deg = Math.round(deg / 15) * 15;
    }
    return { ...originalStroke, rotation: ((deg % 360) + 360) % 360 };
  }

  // Transform pointer into local unrotated coordinate system
  const localPt = originalStroke.rotation
    ? rotatePointAround(pt, center, -originalStroke.rotation)
    : pt;

  const oldW = Math.max(16, box.maxX - box.minX);
  const oldH = Math.max(16, box.maxY - box.minY);
  let nextMinX = box.minX;
  let nextMinY = box.minY;
  let nextMaxX = box.maxX;
  let nextMaxY = box.maxY;

  if (handle === 'nw') {
    nextMinX = Math.min(box.maxX - 18, localPt.x);
    nextMinY = Math.min(box.maxY - 18, localPt.y);
  } else if (handle === 'ne') {
    nextMaxX = Math.max(box.minX + 18, localPt.x);
    nextMinY = Math.min(box.maxY - 18, localPt.y);
  } else if (handle === 'se') {
    nextMaxX = Math.max(box.minX + 18, localPt.x);
    nextMaxY = Math.max(box.minY + 18, localPt.y);
  } else if (handle === 'sw') {
    nextMinX = Math.min(box.maxX - 18, localPt.x);
    nextMaxY = Math.max(box.minY + 18, localPt.y);
  }

  const newW = Math.max(16, nextMaxX - nextMinX);
  const newH = Math.max(16, nextMaxY - nextMinY);

  const scaledPoints = originalStroke.points.map((p) => {
    const nx = (p.x - box.minX) / oldW;
    const ny = (p.y - box.minY) / oldH;
    return {
      ...p,
      x: nextMinX + nx * newW,
      y: nextMinY + ny * newH,
    };
  });

  return {
    ...originalStroke,
    points: scaledPoints,
  };
}

export function drawPaperTemplateGuides(
  ctx: CanvasRenderingContext2D,
  tpl: A4TemplateId,
  tint: A4PaperTint,
  w: number,
  h: number
) {
  ctx.fillStyle = A4_TINT_HEX[tint] || '#ffffff';
  ctx.fillRect(0, 0, w, h);

  ctx.save();
  if (tpl === 'ruled' || tpl === 'legal') {
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.34)';
    ctx.lineWidth = 1;
    for (let y = 56; y < h; y += 28) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    ctx.strokeStyle = tpl === 'legal' ? 'rgba(239, 68, 68, 0.4)' : 'rgba(239, 68, 68, 0.25)';
    ctx.beginPath();
    ctx.moveTo(tpl === 'legal' ? 84 : 64, 0);
    ctx.lineTo(tpl === 'legal' ? 84 : 64, h);
    ctx.stroke();
    if (tpl === 'legal') {
      ctx.beginPath();
      ctx.moveTo(89, 0);
      ctx.lineTo(89, h);
      ctx.stroke();
    }
  } else if (tpl === 'cornell') {
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.3)';
    ctx.lineWidth = 1;
    for (let y = 84; y < h - 120; y += 26) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(79, 70, 229, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(w * 0.28, 84);
    ctx.lineTo(w * 0.28, h - 120);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, 84);
    ctx.lineTo(w, 84);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, h - 120);
    ctx.lineTo(w, h - 120);
    ctx.stroke();
  } else if (tpl === 'grid') {
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.24)';
    ctx.lineWidth = 1;
    for (let x = 24; x < w; x += 24) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 24; y < h; y += 24) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
  } else if (tpl === 'dotted') {
    ctx.fillStyle = 'rgba(100, 116, 139, 0.36)';
    for (let x = 24; x < w; x += 24) {
      for (let y = 24; y < h; y += 24) {
        ctx.fillRect(x - 0.85, y - 0.85, 1.7, 1.7);
      }
    }
  } else if (tpl === 'isometric') {
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
    ctx.lineWidth = 1;
    const step = 34;
    for (let x = -h; x < w + h; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + h * 0.58, h);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x, h);
      ctx.lineTo(x + h * 0.58, 0);
      ctx.stroke();
    }
  } else if (tpl === 'ledger') {
    ctx.strokeStyle = 'rgba(16, 185, 129, 0.26)';
    ctx.lineWidth = 1;
    for (let y = 64; y < h; y += 28) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(5, 150, 105, 0.35)';
    [w * 0.55, w * 0.77].forEach((x) => {
      ctx.beginPath();
      ctx.moveTo(x, 48);
      ctx.lineTo(x, h);
      ctx.stroke();
    });
  }
  ctx.restore();
}

export function getTemplateForPage(page: A4Page): A4TemplateId {
  if (page.template) return page.template;
  if (page.background === 'lined') return 'ruled';
  if (page.background === 'dots') return 'dotted';
  if (page.background === 'blank') return 'blank';
  return 'grid';
}

export function snapPointToGrid(
  pt: { x: number; y: number },
  gridSize = 24
): { x: number; y: number } {
  const safe = Math.max(4, gridSize);
  return {
    x: Math.round(pt.x / safe) * safe,
    y: Math.round(pt.y / safe) * safe,
  };
}

export function pointInPolygon(
  pt: { x: number; y: number },
  polygon: Array<{ x: number; y: number }>
): boolean {
  if (polygon.length < 3) return false;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i].x;
    const yi = polygon[i].y;
    const xj = polygon[j].x;
    const yj = polygon[j].y;
    const intersect =
      yi > pt.y !== yj > pt.y &&
      pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function findElementsInsideLasso<TText extends { id: string }>(
  polygon: Array<{ x: number; y: number }>,
  strokes: A4Stroke[],
  textItems: TText[],
  getTextBounds: (item: TText) => { x: number; y: number; w: number; h: number }
): { strokeIds: string[]; textIds: string[] } {
  if (polygon.length < 3) return { strokeIds: [], textIds: [] };

  const strokeIds: string[] = [];
  for (const s of strokes) {
    if (s.tool === 'eraser' || !s.points || s.points.length === 0) continue;
    const box = getStrokeBox(s);
    const hitByCenter = box ? pointInPolygon({ x: box.cx, y: box.cy }, polygon) : false;
    const hitByVertex = s.points.some((p) => pointInPolygon(p, polygon));
    if (hitByCenter || hitByVertex) {
      strokeIds.push(s.id);
    }
  }

  const textIds: string[] = [];
  for (const item of textItems) {
    const b = getTextBounds(item);
    const center = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
    if (pointInPolygon(center, polygon)) {
      textIds.push(item.id);
    }
  }

  return { strokeIds, textIds };
}

export function detectAutoShapeFromStroke(
  points: Array<{ x: number; y: number }>
): { tool: 'line' | 'rect' | 'circle'; points: Array<{ x: number; y: number }> } | null {
  if (!points || points.length < 6) return null;
  const first = points[0];
  const last = points[points.length - 1];

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let pathLen = 0;

  for (let i = 0; i < points.length; i += 1) {
    const p = points[i];
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
    if (i > 0) {
      pathLen += Math.hypot(p.x - points[i - 1].x, p.y - points[i - 1].y);
    }
  }

  const boxW = maxX - minX;
  const boxH = maxY - minY;
  const diag = Math.hypot(boxW, boxH);
  if (diag < 28 || pathLen < 28) return null;

  const endToEnd = Math.hypot(last.x - first.x, last.y - first.y);

  // 1. Straight line detection: high straightness ratio and low perpendicular deviation
  if (endToEnd >= 32 && pathLen / endToEnd <= 1.15) {
    let maxDev = 0;
    for (const p of points) {
      const dev = distanceToSegment(p.x, p.y, first.x, first.y, last.x, last.y);
      if (dev > maxDev) maxDev = dev;
    }
    if (maxDev <= Math.max(8, endToEnd * 0.08)) {
      return {
        tool: 'line',
        points: [{ x: first.x, y: first.y }, { x: last.x, y: last.y }],
      };
    }
  }

  // 2. Closed loop detection (circle vs rectangle)
  const closedGap = Math.max(26, diag * 0.25);
  if (endToEnd <= closedGap && boxW >= 22 && boxH >= 22) {
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    const rx = Math.max(1, boxW / 2);
    const ry = Math.max(1, boxH / 2);

    // Measure radial consistency on normalized ellipse vs bounding-box edge closeness
    let ellipseErrSum = 0;
    let rectEdgeErrSum = 0;
    for (const p of points) {
      const normR = Math.hypot((p.x - cx) / rx, (p.y - cy) / ry);
      ellipseErrSum += Math.abs(normR - 1);

      const dLeft = Math.abs(p.x - minX);
      const dRight = Math.abs(p.x - maxX);
      const dTop = Math.abs(p.y - minY);
      const dBottom = Math.abs(p.y - maxY);
      const minEdgeDist = Math.min(dLeft, dRight, dTop, dBottom);
      rectEdgeErrSum += minEdgeDist / Math.max(rx, ry);
    }

    const avgEllipseErr = ellipseErrSum / points.length;
    const avgRectErr = rectEdgeErrSum / points.length;

    if (avgEllipseErr < 0.22 && avgEllipseErr < avgRectErr * 1.15) {
      return {
        tool: 'circle',
        points: [{ x: minX, y: minY }, { x: maxX, y: maxY }],
      };
    }

    if (avgRectErr < 0.24) {
      return {
        tool: 'rect',
        points: [{ x: minX, y: minY }, { x: maxX, y: maxY }],
      };
    }
  }

  return null;
}

