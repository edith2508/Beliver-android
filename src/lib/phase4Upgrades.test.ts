import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractNoteOutlineHeadings,
  computeOutlineTopScrollOffset,
  resolveOutlineIndexForScroll,
} from './richTextTools';
import {
  DRIVE_MIN_ZOOM,
  DRIVE_MAX_ZOOM,
  clampDriveZoom,
  computeTwoFingerDistance,
  computeTwoFingerMidpoint,
  computeMaxDriveScroll,
  computePinchZoomTransform,
  computeOneFingerPanScroll,
  screenPointToContentNormalized,
  contentNormalizedToViewportPx,
  appendFilteredStrokePoint,
  pointToSegmentDistance,
  findStrokesHitByEraser,
  getEraserPixelRadius,
  getStrokePixelWidth,
  type DriveMarkupStroke,
} from './driveViewerEngine';

// ── Item #12: Note Outline exact order, callout attribute invariance, and top alignment ──

test('extractNoteOutlineHeadings handles arbitrary callout attribute order and skips nested headings inside callouts', () => {
  const html = [
    '<h1>Unit 1: Constitutional Basics</h1>',
    '<p>Intro paragraph</p>',
    '<div data-callout-title="Exam Trap" class="callout-block universal-annotation-box">',
    '  <div class="callout-header">Exam Trap</div>',
    '  <div class="callout-body"><h3>Nested Heading Inside Callout</h3><p>Detail</p></div>',
    '</div>',
    '<h2>Article 14 Equality</h2>',
    '<div class="callout-block" data-callout-color="#10b981" data-callout-title="Formula Box"><div class="callout-body"><p>Rule</p></div></div>',
    '<h3>Exceptions</h3>',
  ].join('');

  const outline = extractNoteOutlineHeadings(html);
  assert.equal(outline.length, 5);
  assert.deepEqual(
    outline.map((o) => ({ idx: o.index, kind: o.kind, text: o.text })),
    [
      { idx: 0, kind: 'h1', text: 'Unit 1: Constitutional Basics' },
      { idx: 1, kind: 'callout', text: 'Exam Trap' },
      { idx: 2, kind: 'h2', text: 'Article 14 Equality' },
      { idx: 3, kind: 'callout', text: 'Formula Box' },
      { idx: 4, kind: 'h3', text: 'Exceptions' },
    ]
  );
});

test('computeOutlineTopScrollOffset places selected heading at the top of the viewport with breathing room', () => {
  // Heading currently sits at y=920 below a scroller starting at y=120 with scrollTop=300
  // Desired scrollTop = 300 + (920 - 120) - 16 = 1084 so target sits 16px from top of scroller
  assert.equal(computeOutlineTopScrollOffset(920, 120, 300, 16), 1084);

  // Heading currently sits above the viewport (y=-250 relative to viewport, scroller top=100, scrollTop=600)
  // Desired scrollTop = 600 + (-250 - 100) - 16 = 234
  assert.equal(computeOutlineTopScrollOffset(-250, 100, 600, 16), 234);

  // Heading near top of document never produces negative scrollTop
  assert.equal(computeOutlineTopScrollOffset(125, 120, 0, 16), 0);
});

test('resolveOutlineIndexForScroll accurately tracks the active top-anchored heading', () => {
  assert.equal(resolveOutlineIndexForScroll([]), 0);
  // Heading 0 scrolled well above (-420), Heading 1 just above (-120), Heading 2 sitting at top (+16), Heading 3 below (+480)
  assert.equal(resolveOutlineIndexForScroll([-420, -120, 16, 480], 44), 2);
  // All headings below anchor -> clamps to index 0
  assert.equal(resolveOutlineIndexForScroll([80, 320, 680], 44), 0);
  // Scrolled near bottom -> picks final heading
  assert.equal(resolveOutlineIndexForScroll([-900, -520, -180, 12], 44), 3);
});

// ── Item #13: Dedicated Drive Viewer two-finger pinch-zoom & one-finger pan ──

test('clampDriveZoom enforces [0.6, 3.0] bounds and guards non-finite values', () => {
  assert.equal(clampDriveZoom(0.2), DRIVE_MIN_ZOOM);
  assert.equal(clampDriveZoom(4.8), DRIVE_MAX_ZOOM);
  assert.equal(clampDriveZoom(1.456), 1.46);
  assert.equal(clampDriveZoom(Number.NaN), 1);
  assert.equal(clampDriveZoom(Number.POSITIVE_INFINITY), 1);
});

test('computeTwoFingerDistance and computeTwoFingerMidpoint compute exact pinch geometry', () => {
  const d = computeTwoFingerDistance({ x: 100, y: 100 }, { x: 130, y: 140 });
  assert.equal(d, 50);
  assert.deepEqual(
    computeTwoFingerMidpoint({ x: 100, y: 120 }, { x: 260, y: 200 }),
    { x: 180, y: 160 }
  );
});

test('computePinchZoomTransform zooms proportionally and anchors the document point under the pinch midpoint', () => {
  const res = computePinchZoomTransform({
    startDistance: 100,
    currentDistance: 180,
    startZoom: 1,
    startScrollLeft: 0,
    startScrollTop: 0,
    midpointX: 400,
    midpointY: 300,
    viewportWidth: 800,
    viewportHeight: 600,
  });

  assert.equal(res.zoom, 1.8);
  // Content point (400, 300) at 1x becomes (720, 540) at 1.8x -> scroll should be (320, 240)
  assert.equal(res.scrollLeft, 320);
  assert.equal(res.scrollTop, 240);

  // Pinching far out clamps cleanly to DRIVE_MAX_ZOOM and valid max scroll bounds
  const maxed = computePinchZoomTransform({
    startDistance: 50,
    currentDistance: 500,
    startZoom: 1.5,
    startScrollLeft: 200,
    startScrollTop: 150,
    midpointX: 700,
    midpointY: 500,
    viewportWidth: 800,
    viewportHeight: 600,
  });
  assert.equal(maxed.zoom, DRIVE_MAX_ZOOM);
  const bounds = computeMaxDriveScroll(DRIVE_MAX_ZOOM, 800, 600);
  assert.ok(maxed.scrollLeft >= 0 && maxed.scrollLeft <= bounds.maxScrollLeft);
  assert.ok(maxed.scrollTop >= 0 && maxed.scrollTop <= bounds.maxScrollTop);
});

test('computeOneFingerPanScroll pans opposite to drag direction and clamps inside scroll bounds', () => {
  // At 2.0x zoom on 800x600 viewport -> maxScrollLeft = 800, maxScrollTop = 600
  const panned = computeOneFingerPanScroll({
    startScrollLeft: 200,
    startScrollTop: 150,
    deltaX: -120, // dragging finger left reveals content to the right (+120 scrollLeft)
    deltaY: 50,   // dragging finger down reveals content above (-50 scrollTop)
    zoom: 2.0,
    viewportWidth: 800,
    viewportHeight: 600,
  });
  assert.deepEqual(panned, { scrollLeft: 320, scrollTop: 100 });

  // Overshooting clamps to [0, maxScroll]
  const clamped = computeOneFingerPanScroll({
    startScrollLeft: 750,
    startScrollTop: 20,
    deltaX: -500,
    deltaY: 300,
    zoom: 2.0,
    viewportWidth: 800,
    viewportHeight: 600,
  });
  assert.deepEqual(clamped, { scrollLeft: 800, scrollTop: 0 });

  // At 1.0x zoom there is zero pan overflow
  const noPan = computeOneFingerPanScroll({
    startScrollLeft: 0,
    startScrollTop: 0,
    deltaX: -80,
    deltaY: -80,
    zoom: 1.0,
    viewportWidth: 800,
    viewportHeight: 600,
  });
  assert.deepEqual(noPan, { scrollLeft: 0, scrollTop: 0 });
});

// ── Item #14: Upgraded Drive Viewer Markup — Pen, Highlight, Eraser, Coordinate Fidelity ──

test('screenPointToContentNormalized and contentNormalizedToViewportPx round-trip accurately at zoomed & panned view', () => {
  const viewportRect = { left: 100, top: 80, width: 800, height: 600 };
  const scrollLeft = 240;
  const scrollTop = 180;
  const zoom = 1.8;

  const clientX = 460; // 360px inside viewport
  const clientY = 320; // 240px inside viewport
  const norm = screenPointToContentNormalized(clientX, clientY, viewportRect, scrollLeft, scrollTop, zoom);
  assert.ok(norm !== null);

  const px = contentNormalizedToViewportPx(norm, viewportRect.width, viewportRect.height, scrollLeft, scrollTop, zoom);
  assert.ok(Math.abs(px.x - 360) < 0.001);
  assert.ok(Math.abs(px.y - 240) < 0.001);
});

test('appendFilteredStrokePoint rejects micro-jitter while preserving clean stroke motion', () => {
  let pts = appendFilteredStrokePoint([], { x: 0.2, y: 0.3 });
  assert.equal(pts.length, 1);

  // Micro jitter (< 0.0022) ignored
  pts = appendFilteredStrokePoint(pts, { x: 0.2005, y: 0.3005 });
  assert.equal(pts.length, 1);

  // Genuine motion appended
  pts = appendFilteredStrokePoint(pts, { x: 0.215, y: 0.32 });
  assert.equal(pts.length, 2);
});

test('pointToSegmentDistance and findStrokesHitByEraser accurately erase intersecting Pen, Highlight, and Dot strokes', () => {
  assert.equal(pointToSegmentDistance(50, 10, 0, 0, 100, 0), 10);
  assert.equal(pointToSegmentDistance(120, 0, 0, 0, 100, 0), 20);
  assert.ok(getEraserPixelRadius('lg') > getEraserPixelRadius('md'));
  assert.ok(getStrokePixelWidth('highlight', 'md', 1) > getStrokePixelWidth('pen', 'md', 1));

  const strokes: DriveMarkupStroke[] = [
    {
      id: 'pen-line',
      tool: 'pen',
      color: '#ef4444',
      size: 'md',
      points: [
        { x: 0.1, y: 0.2 },
        { x: 0.4, y: 0.2 },
      ],
    },
    {
      id: 'pen-dot',
      tool: 'pen',
      color: '#2563eb',
      size: 'md',
      points: [{ x: 0.75, y: 0.75 }],
    },
    {
      id: 'untouched-highlight',
      tool: 'highlight',
      color: '#facc15',
      size: 'md',
      points: [
        { x: 0.1, y: 0.85 },
        { x: 0.4, y: 0.85 },
      ],
    },
  ];

  // Erase directly across the middle of pen-line at (x=250px, y=122px) on 1000x600 viewport
  const hitLine = findStrokesHitByEraser({
    strokes,
    eraserViewportX: 250,
    eraserViewportY: 122,
    eraserRadiusPx: 18,
    viewportWidth: 1000,
    viewportHeight: 600,
    scrollLeft: 0,
    scrollTop: 0,
    zoom: 1,
  });
  assert.deepEqual([...hitLine], ['pen-line']);

  // Erase single-point dot at (750px, 450px)
  const hitDot = findStrokesHitByEraser({
    strokes,
    eraserViewportX: 755,
    eraserViewportY: 452,
    eraserRadiusPx: 18,
    viewportWidth: 1000,
    viewportHeight: 600,
    scrollLeft: 0,
    scrollTop: 0,
    zoom: 1,
  });
  assert.deepEqual([...hitDot], ['pen-dot']);

  // Empty area misses all strokes
  const hitNone = findStrokesHitByEraser({
    strokes,
    eraserViewportX: 500,
    eraserViewportY: 300,
    eraserRadiusPx: 18,
    viewportWidth: 1000,
    viewportHeight: 600,
    scrollLeft: 0,
    scrollTop: 0,
    zoom: 1,
  });
  assert.equal(hitNone.size, 0);
});
