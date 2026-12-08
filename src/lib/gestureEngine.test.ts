import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computePinchZoomTransform,
  detectDirectionalIntent,
  evaluateFlickGesture,
  exceededTouchSlop,
  resolveGestureOwnershipPure,
  shouldBlockEdgeForSystemNav,
} from './gestureEngine';

test('gestureEngine: video-player and editor inputs always beat viewport pan & drag', () => {
  const videoRes = resolveGestureOwnershipPure(
    { tagName: 'VIDEO', explicitScope: 'video-player' },
    ['video-player', 'window-drag', 'extended-viewport-pan'],
    'horizontal'
  );
  assert.equal(videoRes.owner, 'video-player');
  assert.equal(videoRes.allowDrag, false);

  const editorRes = resolveGestureOwnershipPure(
    { tagName: 'DIV', isContentEditable: true },
    ['editor-text', 'window-drag', 'extended-viewport-pan'],
    'horizontal'
  );
  assert.equal(editorRes.owner, 'editor-text');
  assert.equal(editorRes.allowTextSelect, true);
  assert.equal(editorRes.allowPan, false);
});

test('gestureEngine: inner scrollable container captures directional scroll before viewport pan', () => {
  const res = resolveGestureOwnershipPure(
    {
      tagName: 'DIV',
      hasOverflowScroll: {
        canScrollX: true,
        canScrollY: true,
        scrollTop: 40,
        maxScrollTop: 400,
        scrollLeft: 20,
        maxScrollLeft: 200,
      },
    },
    ['scrollable-content', 'extended-viewport-pan'],
    'horizontal'
  );
  assert.equal(res.owner, 'scrollable-content');
  assert.equal(res.allowPan, false);

  const fallbackRes = resolveGestureOwnershipPure(
    { tagName: 'DIV' },
    ['extended-viewport-pan', 'spatial-canvas'],
    'horizontal'
  );
  assert.equal(fallbackRes.owner, 'spatial-canvas');
  assert.equal(fallbackRes.allowPan, true);
});

test('gestureEngine: touch slop, directional intent locking, and edge nav guard', () => {
  assert.equal(exceededTouchSlop(2, 2, 'touch'), false);
  assert.equal(exceededTouchSlop(8, 2, 'touch'), true);

  assert.equal(detectDirectionalIntent(3, 2, 'touch'), 'undecided');
  assert.equal(detectDirectionalIntent(28, 5, 'touch'), 'horizontal');
  assert.equal(detectDirectionalIntent(6, 30, 'touch'), 'vertical');

  assert.equal(shouldBlockEdgeForSystemNav(5, 390, 'touch'), true);
  assert.equal(shouldBlockEdgeForSystemNav(385, 390, 'touch'), true);
  assert.equal(shouldBlockEdgeForSystemNav(60, 390, 'touch'), false);
  assert.equal(shouldBlockEdgeForSystemNav(4, 1440, 'mouse'), false);
});

test('gestureEngine: flick velocity and focal pinch zoom calculations', () => {
  const flick = evaluateFlickGesture({ dx: -95, dy: 8, elapsedMs: 120 });
  assert.equal(flick.triggered, true);
  assert.equal(flick.direction, 'left');

  const slowSmallMove = evaluateFlickGesture({ dx: -20, dy: 4, elapsedMs: 400 });
  assert.equal(slowSmallMove.triggered, false);

  const zoomed = computePinchZoomTransform({
    startDist: 100,
    currentDist: 150,
    startZoom: 1,
    focalX: 400,
    focalY: 300,
    startPanX: 0,
    startPanY: 0,
    startFocalX: 400,
    startFocalY: 300,
  });
  assert.equal(zoomed.zoom, 1.5);
  // Focal point stays anchored under the pinch midpoint: (400 - panX) / 1.5 == 400 -> panX == -200
  assert.equal(zoomed.panX, -200);
  assert.equal(zoomed.panY, -150);
});
