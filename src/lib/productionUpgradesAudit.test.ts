import test from 'node:test';
import assert from 'node:assert/strict';

import {
  computeFloatingResizeRectPure,
  computeFloatingPresetRectPure,
  type FloatingResizeEdge,
  type FloatingSnapPreset,
} from './openCanvasEngine';
import { computeFloatingLayerZOrder } from './canvasWindowManager';
import type { CanvasFloatingWindow } from '../types/study';

import {
  DRIVE_MIN_ZOOM,
  DRIVE_MAX_ZOOM,
  DRIVE_ZOOM_PRESETS,
  clampDriveZoom,
  computeDriveContentGeometry,
  computeAnchoredDriveZoom,
  screenPointToContentNormalized,
  contentNormalizedToViewportPx,
  type DriveMarkupStroke,
  type DriveMarkupPin,
} from './driveViewerEngine';

import {
  getDriveTabPageMarkup,
  mutateDriveTabPageMarkup,
  undoDriveTabPageMarkup,
  redoDriveTabPageMarkup,
  clearDriveTabPageMarkup,
  clearDriveTabAllMarkup,
  pruneDriveSessionMarkupToTabs,
  getDriveTabMarkedPages,
  getDriveTabAllPins,
  getDriveTabTotalMarkupCounts,
  hasDriveTabSessionMarkup,
  getActiveDriveSessionMarkupTabIds,
} from './driveSessionMarkupRegistry';

import {
  initInnerBrowserPaneState,
  addInnerBrowserTab,
  navigateInnerBrowserTab,
  togglePinInnerBrowserTab,
  closeInnerBrowserTabsToRight,
  closeOtherInnerBrowserTabs,
  pushRecentlyClosedBrowserTabs,
  popRecentlyClosedBrowserTab,
  buildOmniboxSuggestions,
  type BrowserBookmark,
  type BrowserHistoryEntry,
} from './canvasBrowserEngine';

import {
  isProtectedYoutubePlaybackRequest,
  isYoutubeWebsiteUrl,
} from './browserYoutubeCompat';
import { DEFAULT_SHIELD_CONFIG, evaluateShieldUrl } from './browserVaultEngine';

// ---------------------------------------------------------------------------
// 1. Floating Window 8-Direction Resize & Snap Presets
// ---------------------------------------------------------------------------

test('Floating Window 8-direction resize anchors opposite edges accurately and clamps to bounds', () => {
  const bounds = { width: 1200, height: 800 };
  const orig = { x: 200, y: 150, w: 400, h: 300 };
  const origRight = orig.x + orig.w;
  const origBottom = orig.y + orig.h;

  // East: x, y, h stay anchored; width grows
  const e = computeFloatingResizeRectPure(orig, 'e', 80, 50, bounds);
  assert.deepEqual(e, { x: 200, y: 150, w: 480, h: 300 });

  // South: x, y, w stay anchored; height grows
  const s = computeFloatingResizeRectPure(orig, 's', 80, 90, bounds);
  assert.deepEqual(s, { x: 200, y: 150, w: 400, h: 390 });

  // West: right edge stays anchored at origRight
  const w = computeFloatingResizeRectPure(orig, 'w', -60, 0, bounds);
  assert.equal(w.x + w.w, origRight);
  assert.equal(w.x, 140);
  assert.equal(w.w, 460);
  assert.equal(w.y, orig.y);
  assert.equal(w.h, orig.h);

  // North: bottom edge stays anchored at origBottom
  const n = computeFloatingResizeRectPure(orig, 'n', 0, -50, bounds);
  assert.equal(n.y + n.h, origBottom);
  assert.equal(n.y, 100);
  assert.equal(n.h, 350);
  assert.equal(n.x, orig.x);
  assert.equal(n.w, orig.w);

  // NW: both right and bottom edges stay anchored
  const nw = computeFloatingResizeRectPure(orig, 'nw', 40, 30, bounds);
  assert.equal(nw.x + nw.w, origRight);
  assert.equal(nw.y + nw.h, origBottom);
  assert.equal(nw.w, 360);
  assert.equal(nw.h, 270);

  // NE: left and bottom stay anchored
  const ne = computeFloatingResizeRectPure(orig, 'ne', 50, -40, bounds);
  assert.equal(ne.x, orig.x);
  assert.equal(ne.y + ne.h, origBottom);
  assert.equal(ne.w, 450);
  assert.equal(ne.h, 340);

  // SW: right and top stay anchored
  const sw = computeFloatingResizeRectPure(orig, 'sw', -30, 60, bounds);
  assert.equal(sw.x + sw.w, origRight);
  assert.equal(sw.y, orig.y);
  assert.equal(sw.w, 430);
  assert.equal(sw.h, 360);

  // SE: left and top stay anchored
  const se = computeFloatingResizeRectPure(orig, 'se', 100, 120, bounds);
  assert.deepEqual(se, { x: 200, y: 150, w: 500, h: 420 });

  // Extreme shrink enforces minW=260, minH=180 without drifting opposite edge
  const edges: FloatingResizeEdge[] = ['n', 's', 'e', 'w', 'nw', 'ne', 'sw', 'se'];
  for (const edge of edges) {
    const shrunk = computeFloatingResizeRectPure(orig, edge, edge.includes('w') ? 5000 : -5000, edge.includes('n') ? 5000 : -5000, bounds);
    assert.ok(shrunk.w >= 260, `minW violated on ${edge}: ${shrunk.w}`);
    assert.ok(shrunk.h >= 180, `minH violated on ${edge}: ${shrunk.h}`);
    assert.ok(shrunk.x >= 6 && shrunk.y >= 6, `pad violated on ${edge}`);
    assert.ok(shrunk.x + shrunk.w <= bounds.width - 6, `right clamp violated on ${edge}`);
    assert.ok(shrunk.y + shrunk.h <= bounds.height - 6, `bottom clamp violated on ${edge}`);
  }
});

test('Floating Window snap & size presets keep every preset strictly inside stage bounds', () => {
  const bounds = { width: 1280, height: 760 };
  const presets: FloatingSnapPreset[] = [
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

  for (const preset of presets) {
    const rect = computeFloatingPresetRectPure(preset, bounds);
    assert.ok(rect.w >= 260, `${preset} width too small: ${rect.w}`);
    assert.ok(rect.h >= 180, `${preset} height too small: ${rect.h}`);
    assert.ok(rect.x >= 0 && rect.y >= 0, `${preset} negative origin`);
    assert.ok(rect.x + rect.w <= bounds.width, `${preset} overflows right`);
    assert.ok(rect.y + rect.h <= bounds.height, `${preset} overflows bottom`);
  }

  const leftHalf = computeFloatingPresetRectPure('left-half', bounds);
  const rightHalf = computeFloatingPresetRectPure('right-half', bounds);
  assert.ok(leftHalf.x + leftHalf.w < rightHalf.x, 'left-half and right-half should not overlap');
});

// ---------------------------------------------------------------------------
// 2. Drive Viewer Production Zoom & Geometry (50%–400%)
// ---------------------------------------------------------------------------

test('Drive Viewer zoom engine supports full 50%–400% range, centered mat zoom-out, and anchored scroll zoom-in', () => {
  assert.equal(DRIVE_MIN_ZOOM, 0.5);
  assert.equal(DRIVE_MAX_ZOOM, 4.0);
  assert.ok(DRIVE_ZOOM_PRESETS.includes(0.5) && DRIVE_ZOOM_PRESETS.includes(4));

  assert.equal(clampDriveZoom(0.1), 0.5);
  assert.equal(clampDriveZoom(9.9), 4.0);
  assert.equal(clampDriveZoom(Number.NaN), 1);

  // Zoomed out to 50% in a 1000x800 viewport -> 500x400 centered mat with offsets (250, 200)
  const g50 = computeDriveContentGeometry(0.5, 1000, 800);
  assert.equal(g50.contentWidth, 500);
  assert.equal(g50.contentHeight, 400);
  assert.equal(g50.offsetX, 250);
  assert.equal(g50.offsetY, 200);
  assert.equal(g50.scrollable, false);
  assert.equal(g50.maxScrollLeft, 0);
  assert.equal(g50.maxScrollTop, 0);

  // Zoomed in to 250% in a 1000x800 viewport -> 2500x2000 stage with maxScroll (1500, 1200)
  const g250 = computeDriveContentGeometry(2.5, 1000, 800);
  assert.equal(g250.contentWidth, 2500);
  assert.equal(g250.contentHeight, 2000);
  assert.equal(g250.offsetX, 0);
  assert.equal(g250.offsetY, 0);
  assert.equal(g250.scrollable, true);
  assert.equal(g250.maxScrollLeft, 1500);
  assert.equal(g250.maxScrollTop, 1200);

  // Anchored zoom centered on viewport (500, 400) from 1.0 -> 2.0 should scroll to (500, 400)
  const z2 = computeAnchoredDriveZoom({
    startZoom: 1,
    targetZoom: 2,
    startScrollLeft: 0,
    startScrollTop: 0,
    anchorX: 500,
    anchorY: 400,
    viewportWidth: 1000,
    viewportHeight: 800,
  });
  assert.equal(z2.zoom, 2);
  assert.equal(z2.scrollLeft, 500);
  assert.equal(z2.scrollTop, 400);

  // Zooming back out below 1.0 resets scroll to (0, 0)
  const z075 = computeAnchoredDriveZoom({
    startZoom: 2,
    targetZoom: 0.75,
    startScrollLeft: 500,
    startScrollTop: 400,
    anchorX: 500,
    anchorY: 400,
    viewportWidth: 1000,
    viewportHeight: 800,
  });
  assert.equal(z075.zoom, 0.75);
  assert.equal(z075.scrollLeft, 0);
  assert.equal(z075.scrollTop, 0);
});

test('Drive Viewer coordinate mapping round-trips accurately across 50%–400% zoom levels', () => {
  const viewportRect = { left: 100, top: 50, width: 800, height: 600 };
  const testCases = [
    { zoom: 0.5, scrollLeft: 0, scrollTop: 0, clientX: 500, clientY: 350 },
    { zoom: 0.75, scrollLeft: 0, scrollTop: 0, clientX: 460, clientY: 310 },
    { zoom: 1.0, scrollLeft: 0, scrollTop: 0, clientX: 420, clientY: 290 },
    { zoom: 2.5, scrollLeft: 450, scrollTop: 320, clientX: 520, clientY: 380 },
    { zoom: 4.0, scrollLeft: 1200, scrollTop: 900, clientX: 610, clientY: 440 },
  ];

  for (const tc of testCases) {
    const norm = screenPointToContentNormalized(
      tc.clientX,
      tc.clientY,
      viewportRect,
      tc.scrollLeft,
      tc.scrollTop,
      tc.zoom
    );
    assert.ok(norm !== null);
    const px = contentNormalizedToViewportPx(
      norm!,
      viewportRect.width,
      viewportRect.height,
      tc.scrollLeft,
      tc.scrollTop,
      tc.zoom
    );
    assert.ok(Math.abs(px.x - (tc.clientX - viewportRect.left)) < 0.01, `x mismatch at zoom ${tc.zoom}`);
    assert.ok(Math.abs(px.y - (tc.clientY - viewportRect.top)) < 0.01, `y mismatch at zoom ${tc.zoom}`);
  }
});

// ---------------------------------------------------------------------------
// 3. Per-Page Temporary Drive Session Markup Registry (Zero localStorage)
// ---------------------------------------------------------------------------

test('Drive Session Markup Registry isolates per-page strokes/pins, maintains independent per-page undo/redo, and purges on tab close', () => {
  const tabA = 'drive-tab-audit-a';
  const tabB = 'drive-tab-audit-b';
  clearDriveTabAllMarkup(tabA);
  clearDriveTabAllMarkup(tabB);

  const mkStroke = (id: string, page: number): DriveMarkupStroke => ({
    id,
    tool: 'pen',
    color: '#ef4444',
    size: 'md',
    page,
    points: [
      { x: 0.1, y: 0.2 },
      { x: 0.4, y: 0.5 },
    ],
  });
  const mkPin = (id: string, page: number, text: string): DriveMarkupPin => ({
    id,
    x: 0.5,
    y: 0.5,
    text,
    page,
    createdAt: Date.now(),
  });

  // Add stroke on page 1 and pin on page 3 for tabA
  mutateDriveTabPageMarkup(tabA, 1, (prev) => ({
    ...prev,
    strokes: [...prev.strokes, mkStroke('s1', 1)],
  }));
  mutateDriveTabPageMarkup(tabA, 1, (prev) => ({
    ...prev,
    strokes: [...prev.strokes, mkStroke('s2', 1)],
  }));
  mutateDriveTabPageMarkup(tabA, 3, (prev) => ({
    ...prev,
    pins: [...prev.pins, mkPin('p3', 3, 'Remember formula')],
  }));

  // Page isolation check
  assert.equal(getDriveTabPageMarkup(tabA, 1).strokes.length, 2);
  assert.equal(getDriveTabPageMarkup(tabA, 2).strokes.length, 0);
  assert.equal(getDriveTabPageMarkup(tabA, 3).pins.length, 1);
  assert.equal(getDriveTabPageMarkup(tabB, 1).strokes.length, 0);

  // Marked pages summary sorted ascending
  const marked = getDriveTabMarkedPages(tabA);
  assert.deepEqual(
    marked.map((m) => m.page),
    [1, 3]
  );
  assert.equal(getDriveTabAllPins(tabA).length, 1);
  assert.deepEqual(getDriveTabTotalMarkupCounts(tabA), {
    markedPageCount: 2,
    totalStrokes: 2,
    totalPins: 1,
  });

  // Independent per-page Undo/Redo on page 1 does NOT affect page 3
  assert.equal(undoDriveTabPageMarkup(tabA, 1), true);
  assert.equal(getDriveTabPageMarkup(tabA, 1).strokes.length, 1);
  assert.equal(getDriveTabPageMarkup(tabA, 3).pins.length, 1);

  assert.equal(redoDriveTabPageMarkup(tabA, 1), true);
  assert.equal(getDriveTabPageMarkup(tabA, 1).strokes.length, 2);

  // Clear single page leaves page 3 intact
  assert.equal(clearDriveTabPageMarkup(tabA, 1), true);
  assert.equal(getDriveTabPageMarkup(tabA, 1).strokes.length, 0);
  assert.equal(getDriveTabPageMarkup(tabA, 3).pins.length, 1);

  // Add markup on tabB, then prune keeping only tabB -> tabA is purged
  mutateDriveTabPageMarkup(tabB, 2, (prev) => ({
    ...prev,
    strokes: [...prev.strokes, mkStroke('sb1', 2)],
  }));
  assert.equal(hasDriveTabSessionMarkup(tabA), true);
  assert.equal(hasDriveTabSessionMarkup(tabB), true);

  const pruned = pruneDriveSessionMarkupToTabs(new Set([tabB]));
  assert.ok(pruned >= 1);
  assert.equal(hasDriveTabSessionMarkup(tabA), false);
  assert.equal(getDriveTabPageMarkup(tabA, 3).pins.length, 0);
  assert.equal(hasDriveTabSessionMarkup(tabB), true);
  assert.ok(getActiveDriveSessionMarkupTabIds().includes(tabB));

  // Final cleanup
  assert.equal(clearDriveTabAllMarkup(tabB), true);
  assert.equal(hasDriveTabSessionMarkup(tabB), false);
});

// ---------------------------------------------------------------------------
// 4. Dedicated Browser Engine Upgrades + YouTube Playback Protection
// ---------------------------------------------------------------------------

test('Browser inner tab pinning, Close to Right, Close Others, and Recently Closed stack work cleanly', () => {
  let state = initInnerBrowserPaneState('https://en.wikipedia.org/wiki/Physics', 'Physics');
  const firstId = state.activeTabId;

  state = addInnerBrowserTab(state, 'https://www.khanacademy.org/math', 'Khan Math');
  const secondId = state.activeTabId;

  state = addInnerBrowserTab(state, 'https://www.youtube.com/watch?v=abc12345678', 'Lecture Video');
  const thirdId = state.activeTabId;

  state = addInnerBrowserTab(state, 'https://docs.python.org/3/', 'Python Docs');
  const fourthId = state.activeTabId;

  // Pin the 3rd tab -> moves to the front of tabs array
  state = togglePinInnerBrowserTab(state, thirdId);
  assert.equal(state.tabs[0].id, thirdId);
  assert.equal(state.tabs[0].pinned, true);

  // Close tabs to the right of firstId (order is now [thirdId(pinned), firstId, secondId, fourthId])
  const rightClose = closeInnerBrowserTabsToRight(state, firstId);
  assert.deepEqual(rightClose.closedTabIds, [secondId, fourthId]);
  assert.equal(rightClose.nextState.tabs.length, 2);
  assert.equal(rightClose.nextState.tabs[0].id, thirdId);
  assert.equal(rightClose.nextState.tabs[1].id, firstId);

  // Push closed tabs to recently closed stack & pop LIFO
  const stack = pushRecentlyClosedBrowserTabs([], rightClose.closedTabs);
  assert.equal(stack.length, 2);
  const pop1 = popRecentlyClosedBrowserTab(stack);
  assert.equal(pop1.restored?.url, 'https://docs.python.org/3/');
  const pop2 = popRecentlyClosedBrowserTab(pop1.remaining);
  assert.equal(pop2.restored?.url, 'https://www.khanacademy.org/math');

  // Close Others on firstId preserves pinned thirdId!
  const withExtra = navigateInnerBrowserTab(
    addInnerBrowserTab(rightClose.nextState, 'https://example.org', 'Example'),
    'https://example.org',
    'Example'
  );
  const otherClose = closeOtherInnerBrowserTabs(withExtra, firstId);
  assert.equal(otherClose.closedTabIds.length, 1);
  assert.ok(otherClose.nextState.tabs.some((t) => t.id === thirdId && t.pinned));
  assert.ok(otherClose.nextState.tabs.some((t) => t.id === firstId));
});

test('Browser Omnibox suggestions rank open tabs, bookmarks, history, and quick sites cleanly', () => {
  let state = initInnerBrowserPaneState('https://www.google.com', 'Google');
  const activeId = state.activeTabId;
  state = addInnerBrowserTab(state, 'https://en.wikipedia.org/wiki/Calculus', 'Wikipedia: Calculus');
  // Switch active back to first tab so Wikipedia tab shows up as an open-tab suggestion
  state = { ...state, activeTabId: activeId };

  const bookmarks: BrowserBookmark[] = [
    { id: 'bm-1', title: 'Wikipedia Main', url: 'https://en.wikipedia.org/wiki/Main_Page', createdAt: 1 },
  ];
  const history: BrowserHistoryEntry[] = [
    { id: 'h-1', title: 'Wikibooks Organic Chemistry', url: 'https://en.wikibooks.org/wiki/Organic', visitedAt: 2 },
  ];

  const suggestions = buildOmniboxSuggestions('wiki', {
    bookmarks,
    history,
    openTabs: state.tabs,
    activeInnerTabId: activeId,
    limit: 6,
  });

  assert.ok(suggestions.length >= 3);
  assert.equal(suggestions[0].kind, 'open-tab');
  assert.ok(suggestions.some((s) => s.kind === 'bookmark'));
  assert.ok(suggestions.some((s) => s.kind === 'history'));
  assert.deepEqual(
    buildOmniboxSuggestions('   ', { bookmarks, history, openTabs: state.tabs }),
    []
  );
});

test('YouTube mid-playback stability exempts all YouTube page subrequests while Shield still blocks non-YouTube trackers', () => {
  const ytWatch = 'https://www.youtube.com/watch?v=9bZkp7q19f0';
  const ytMobile = 'https://m.youtube.com/watch?v=9bZkp7q19f0';
  const nonYt = 'https://techblog.example.com/post';

  assert.equal(isYoutubeWebsiteUrl(ytWatch), true);
  assert.equal(isYoutubeWebsiteUrl(ytMobile), true);
  assert.equal(isYoutubeWebsiteUrl(nonYt), false);

  const subrequests = [
    'https://googleads.g.doubleclick.net/pagead/ads?ad_type=video',
    'https://www.youtube.com/youtubei/v1/player?prettyPrint=false',
    'https://jnn-pa.googleapis.com/$rpc/google.internal.waa.v1.Waa/Create',
    'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js',
  ];

  for (const req of subrequests) {
    assert.equal(isProtectedYoutubePlaybackRequest(req, ytWatch), true);
    assert.equal(isProtectedYoutubePlaybackRequest(req, ytMobile), true);
    const evalYt = evaluateShieldUrl(DEFAULT_SHIELD_CONFIG, req, ytWatch);
    assert.equal(evalYt.blocked, false, `YouTube subrequest unexpectedly blocked: ${req}`);
  }

  // Non-YouTube ad request MUST still be blocked by Shield
  const evalNonYt = evaluateShieldUrl(
    DEFAULT_SHIELD_CONFIG,
    'https://googleads.g.doubleclick.net/pagead/ads?client=ca-pub',
    nonYt
  );
  assert.equal(evalNonYt.blocked, true);
});

// ---------------------------------------------------------------------------
// 5. Full-App Audit Regressions: Stride-5 Z-Order Isolation & 100% Drive Zoom
// ---------------------------------------------------------------------------

test('Floating window z-order uses stride-5 isolation so Drive/Browser overlays never overlap sibling windows or global modals', () => {
  const mkFloat = (tabId: string, zIndex: number, pinnedOnTop = false): CanvasFloatingWindow => ({
    tabId,
    x: 40,
    y: 40,
    w: 420,
    h: 320,
    zIndex,
    minimized: false,
    maximized: false,
    pinnedOnTop,
  });

  const windows: CanvasFloatingWindow[] = [
    mkFloat('u1', 10, false),
    mkFloat('u2', 11, false),
    mkFloat('u3', 12, false),
    mkFloat('u4', 13, false),
    mkFloat('p1', 14, true),
    mkFloat('p2', 15, true),
  ];

  const { windowZMap, slotZMap } = computeFloatingLayerZOrder(windows);
  const orderedIds = ['u1', 'u2', 'u3', 'u4', 'p1', 'p2'];

  for (let i = 0; i < orderedIds.length; i++) {
    const id = orderedIds[i];
    const wz = windowZMap[id];
    const sz = slotZMap[id];
    const drivePortalOverlayZ = sz + 1;
    assert.equal(sz, wz + 1, `slotZ should sit immediately above windowZ for ${id}`);
    if (i + 1 < orderedIds.length) {
      const nextId = orderedIds[i + 1];
      const nextWz = windowZMap[nextId];
      assert.ok(
        drivePortalOverlayZ < nextWz,
        `Drive overlay z (${drivePortalOverlayZ}) of ${id} collided with higher floating window ${nextId} z (${nextWz})`
      );
    }
    // Every floating window & its overlay must remain strictly below bottom dock (180) and global modals (205+)
    assert.ok(drivePortalOverlayZ < 180, `${id} overlay z (${drivePortalOverlayZ}) exceeded dock layer`);
  }

  // All pinned windows sit strictly above all unpinned windows
  assert.ok(windowZMap.p1 > slotZMap.u4 + 1);
});

test('Drive Viewer zoom transitions cleanly from 100% both upward (to 400%) and downward (to 50%)', () => {
  // Starting at 100%, stepping up +25% and up to 400%
  const up125 = computeAnchoredDriveZoom({
    startZoom: 1.0,
    targetZoom: 1.25,
    startScrollLeft: 0,
    startScrollTop: 0,
    anchorX: 400,
    anchorY: 300,
    viewportWidth: 800,
    viewportHeight: 600,
  });
  assert.equal(up125.zoom, 1.25);
  assert.equal(up125.scrollLeft, 100);
  assert.equal(up125.scrollTop, 75);

  const up400 = computeAnchoredDriveZoom({
    startZoom: 1.0,
    targetZoom: 4.0,
    startScrollLeft: 0,
    startScrollTop: 0,
    anchorX: 400,
    anchorY: 300,
    viewportWidth: 800,
    viewportHeight: 600,
  });
  assert.equal(up400.zoom, 4.0);
  assert.equal(up400.scrollLeft, 1200);
  assert.equal(up400.scrollTop, 900);

  // Starting at 100%, stepping down to 75% and 50%
  const down75 = computeAnchoredDriveZoom({
    startZoom: 1.0,
    targetZoom: 0.75,
    startScrollLeft: 0,
    startScrollTop: 0,
    anchorX: 400,
    anchorY: 300,
    viewportWidth: 800,
    viewportHeight: 600,
  });
  assert.equal(down75.zoom, 0.75);
  assert.equal(down75.scrollLeft, 0);
  assert.equal(down75.scrollTop, 0);

  const g75 = computeDriveContentGeometry(0.75, 800, 600);
  assert.equal(g75.contentWidth, 600);
  assert.equal(g75.contentHeight, 450);
  assert.equal(g75.offsetX, 100);
  assert.equal(g75.offsetY, 75);
});

