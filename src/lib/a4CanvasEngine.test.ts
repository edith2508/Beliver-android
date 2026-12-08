import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyHandleTransformToStroke,
  computeRealPaperPreviewMetrics,
  doesPointHitStroke,
  eraseStrokesBySegment,
  findHitStroke,
  getHandlePositionsForStroke,
  isConnectorTool,
  isShapeOrSymbolTool,
  resolveEffectiveVisualWidth,
} from './a4CanvasEngine';
import type { A4Stroke } from '../types/study';

test('computeRealPaperPreviewMetrics scales stroke width to match rendered sheet 1:1', () => {
  const halfScale = computeRealPaperPreviewMetrics({
    tool: 'pen',
    width: 4,
    canvasRenderedWidth: 340,
    logicalWidth: 680,
  });
  assert.equal(halfScale.scale, 0.5);
  assert.equal(halfScale.realScreenWidthPx, 2);
  assert.equal(halfScale.clipped, false);

  const highlighterWide = computeRealPaperPreviewMetrics({
    tool: 'highlighter',
    width: 10,
    canvasRenderedWidth: 680,
    logicalWidth: 680,
  });
  assert.equal(highlighterWide.realScreenWidthPx, resolveEffectiveVisualWidth('highlighter', 10));
  assert.equal(highlighterWide.clipped, true);
});

test('doesPointHitStroke & eraseStrokesBySegment delete only targeted stroke and preserve siblings', () => {
  const strokeA: A4Stroke = {
    id: 's-a',
    tool: 'pen',
    color: '#1e293b',
    width: 3,
    points: [
      { x: 40, y: 40 },
      { x: 180, y: 40 },
    ],
  };
  const strokeB: A4Stroke = {
    id: 's-b',
    tool: 'star',
    color: '#e11d48',
    width: 3,
    points: [
      { x: 220, y: 200 },
      { x: 320, y: 300 },
    ],
  };
  const strokeC: A4Stroke = {
    id: 's-c',
    tool: 'arrow',
    color: '#2563eb',
    width: 3,
    points: [
      { x: 100, y: 400 },
      { x: 300, y: 460 },
    ],
  };

  assert.equal(isShapeOrSymbolTool('star'), true);
  assert.equal(isConnectorTool('arrow'), true);
  assert.equal(doesPointHitStroke(strokeA, { x: 110, y: 43 }), true);
  assert.equal(doesPointHitStroke(strokeA, { x: 110, y: 120 }), false);
  assert.equal(findHitStroke([strokeA, strokeB, strokeC], { x: 222, y: 250 })?.id, 's-b');

  // Stroke eraser drag across strokeA only leaves strokeB and strokeC intact
  const erased = eraseStrokesBySegment(
    [strokeA, strokeB, strokeC],
    { x: 90, y: 25 },
    { x: 110, y: 55 }
  );
  assert.deepEqual(erased.removedIds, ['s-a']);
  assert.deepEqual(
    erased.nextStrokes.map((s) => s.id),
    ['s-b', 's-c']
  );
});

test('applyHandleTransformToStroke resizes symbols, moves connector endpoints, and snaps rotation', () => {
  const symbolStroke: A4Stroke = {
    id: 'sym-1',
    tool: 'callout',
    color: '#4f46e5',
    width: 2.5,
    label: 'AS 21',
    points: [
      { x: 100, y: 100 },
      { x: 200, y: 180 },
    ],
  };

  const handles = getHandlePositionsForStroke(symbolStroke);
  assert.equal(handles.length, 5); // nw, ne, se, sw, rotate

  const resized = applyHandleTransformToStroke(symbolStroke, 'se', { x: 260, y: 240 });
  assert.deepEqual(resized.points[0], { x: 100, y: 100 });
  assert.deepEqual(resized.points[1], { x: 260, y: 240 });
  assert.equal(resized.label, 'AS 21');

  // Rotate pointer straight right from center (150, 140) -> +90 degrees
  const rotated = applyHandleTransformToStroke(symbolStroke, 'rotate', { x: 240, y: 140 }, { snapAngle: true });
  assert.equal(rotated.rotation, 90);

  // Rotated shape hit-testing respects local rotated geometry
  assert.equal(doesPointHitStroke(rotated, { x: 150, y: 140 }), true);

  // Connector endpoint handle updates start/end independently
  const arrow: A4Stroke = {
    id: 'arr-1',
    tool: 'darrow',
    color: '#0f172a',
    width: 3,
    points: [
      { x: 50, y: 50 },
      { x: 150, y: 150 },
    ],
  };
  const arrowMoved = applyHandleTransformToStroke(arrow, 'start', { x: 80, y: 90 });
  assert.deepEqual(arrowMoved.points, [
    { x: 80, y: 90 },
    { x: 150, y: 150 },
  ]);
});

test('computeAngleDegrees, getCurveControlPoint, and getNextStepBadgeNumber support upgraded A4 tools', async () => {
  const { computeAngleDegrees, getCurveControlPoint, getNextStepBadgeNumber } = await import('./a4CanvasEngine');

  assert.equal(computeAngleDegrees({ x: 100, y: 100 }, { x: 200, y: 100 }).degrees, 0);
  assert.equal(computeAngleDegrees({ x: 100, y: 100 }, { x: 100, y: 0 }).degrees, 90);
  assert.equal(computeAngleDegrees({ x: 100, y: 100 }, { x: 200, y: 0 }).degrees, 45);
  assert.equal(isConnectorTool('curve'), true);
  assert.equal(isConnectorTool('angle'), true);

  const cp = getCurveControlPoint({ x: 0, y: 0 }, { x: 100, y: 0 });
  assert.equal(cp.x, 50);
  assert.equal(cp.y > 19, true);

  assert.equal(getNextStepBadgeNumber(undefined), 1);
  assert.equal(
    getNextStepBadgeNumber([
      { kind: 'step', text: '1' },
      { kind: 'text', text: 'Working Note' },
      { kind: 'step', text: '3' },
    ]),
    4
  );
});

test('snapPointToGrid, findElementsInsideLasso, and detectAutoShapeFromStroke work accurately', async () => {
  const {
    detectAutoShapeFromStroke,
    findElementsInsideLasso,
    snapPointToGrid,
  } = await import('./a4CanvasEngine');

  assert.deepEqual(snapPointToGrid({ x: 35, y: 50 }, 24), { x: 24, y: 48 });

  const s1: A4Stroke = {
    id: 's1',
    tool: 'pen',
    color: '#000',
    width: 2,
    points: [{ x: 120, y: 120 }, { x: 150, y: 140 }],
  };
  const s2: A4Stroke = {
    id: 's2',
    tool: 'pen',
    color: '#000',
    width: 2,
    points: [{ x: 420, y: 420 }, { x: 460, y: 440 }],
  };
  const texts = [
    { id: 't1', x: 130, y: 130 },
    { id: 't2', x: 500, y: 500 },
  ];
  const lassoPoly = [
    { x: 80, y: 80 },
    { x: 220, y: 80 },
    { x: 220, y: 220 },
    { x: 80, y: 220 },
  ];
  const inside = findElementsInsideLasso(lassoPoly, [s1, s2], texts, (t) => ({
    x: t.x,
    y: t.y,
    w: 40,
    h: 20,
  }));
  assert.deepEqual(inside.strokeIds, ['s1']);
  assert.deepEqual(inside.textIds, ['t1']);

  // Straight freehand line snaps to crisp vector line
  const linePts = Array.from({ length: 10 }, (_, idx) => ({ x: 40 + idx * 15, y: 100 + (idx % 2) }));
  const lineSnap = detectAutoShapeFromStroke(linePts);
  assert.equal(lineSnap?.tool, 'line');

  // Closed circle freehand loop snaps to circle
  const circlePts = Array.from({ length: 24 }, (_, idx) => {
    const theta = (idx / 23) * Math.PI * 2;
    return { x: 200 + Math.cos(theta) * 50, y: 200 + Math.sin(theta) * 50 };
  });
  const circleSnap = detectAutoShapeFromStroke(circlePts);
  assert.equal(circleSnap?.tool, 'circle');

  // Closed rectangle freehand loop snaps to rect
  const rectPts = [
    { x: 50, y: 50 }, { x: 100, y: 50 }, { x: 150, y: 50 },
    { x: 150, y: 90 }, { x: 150, y: 130 },
    { x: 100, y: 130 }, { x: 50, y: 130 },
    { x: 50, y: 90 }, { x: 52, y: 52 },
  ];
  const rectSnap = detectAutoShapeFromStroke(rectPts);
  assert.equal(rectSnap?.tool, 'rect');
});

