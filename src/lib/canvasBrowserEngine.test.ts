import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BROWSER_HOME_SENTINEL,
  addCustomBrowserShortcut,
  computeNativeWebViewOccluders,
  computeNativeWebViewRect,
  formatBrowserTabTitle,
  getFaviconUrlForSite,
  isBrowserHomeUrl,
  isGoogleAuthUrl,
  isSafeHttpUrl,
  normalizeShortcutAccent,
  pinSiteToBrowserShortcuts,
  resolveBrowserInputToUrl,
  toggleBrowserBookmarkList,
  updateBrowserShortcut,
} from './canvasBrowserEngine';

test('resolveBrowserInputToUrl normalizes domains and direct URLs', () => {
  const wiki = resolveBrowserInputToUrl('en.wikipedia.org/wiki/Indian_Constitution');
  assert.ok(wiki);
  assert.equal(wiki.mode, 'url');
  assert.equal(wiki.url, 'https://en.wikipedia.org/wiki/Indian_Constitution');
  assert.equal(wiki.displayLabel, 'en.wikipedia.org');

  const explicitHttp = resolveBrowserInputToUrl('http://example.com/docs');
  assert.ok(explicitHttp);
  assert.equal(explicitHttp.mode, 'url');
  assert.equal(explicitHttp.url, 'http://example.com/docs');
});

test('resolveBrowserInputToUrl turns plain keywords into search engine URLs', () => {
  const google = resolveBrowserInputToUrl('photosynthesis light reaction notes', 'google');
  assert.ok(google);
  assert.equal(google.mode, 'search');
  assert.equal(
    google.url,
    'https://www.google.com/search?q=photosynthesis%20light%20reaction%20notes'
  );

  const scholar = resolveBrowserInputToUrl('transformer attention paper', 'scholar');
  assert.ok(scholar);
  assert.equal(scholar.mode, 'search');
  assert.equal(
    scholar.url,
    'https://scholar.google.com/scholar?q=transformer%20attention%20paper'
  );

  const wiki = resolveBrowserInputToUrl('Mitosis', 'wikipedia');
  assert.ok(wiki);
  assert.equal(wiki.mode, 'search');
  assert.equal(wiki.url, 'https://en.wikipedia.org/w/index.php?search=Mitosis');
});

test('resolveBrowserInputToUrl and isSafeHttpUrl block dangerous schemes', () => {
  assert.equal(resolveBrowserInputToUrl('javascript:alert(1)'), null);
  assert.equal(resolveBrowserInputToUrl('file:///etc/passwd'), null);
  assert.equal(resolveBrowserInputToUrl('data:text/html,<script>alert(1)</script>'), null);
  assert.equal(resolveBrowserInputToUrl('intent://scan/#Intent;end'), null);
  assert.equal(isSafeHttpUrl('javascript:void(0)'), false);
  assert.equal(isSafeHttpUrl('https://arxiv.org/abs/1706.03762'), true);
});

test('computeNativeWebViewRect clips native slot bounds inside stage and viewport', () => {
  const clipped = computeNativeWebViewRect({
    slotLeft: 40,
    slotTop: 100,
    slotWidth: 500,
    slotHeight: 600,
    stageLeft: 100,
    stageTop: 120,
    stageRight: 480,
    stageBottom: 650,
    viewportWidth: 1440,
    viewportHeight: 900,
  });
  assert.deepEqual(clipped, {
    visible: true,
    x: 100,
    y: 120,
    width: 380,
    height: 530,
  });

  const hidden = computeNativeWebViewRect({
    slotLeft: 900,
    slotTop: 100,
    slotWidth: 300,
    slotHeight: 400,
    stageLeft: 0,
    stageTop: 0,
    stageRight: 600,
    stageBottom: 800,
    viewportWidth: 1440,
    viewportHeight: 900,
  });
  assert.equal(hidden.visible, false);
});

test('isGoogleAuthUrl, isBrowserHomeUrl, and formatBrowserTabTitle behave deterministically', () => {
  assert.equal(isGoogleAuthUrl('https://accounts.google.com/v3/signin/identifier'), true);
  assert.equal(isGoogleAuthUrl('https://www.google.com/search?q=test'), false);
  assert.equal(isBrowserHomeUrl(''), true);
  assert.equal(isBrowserHomeUrl(BROWSER_HOME_SENTINEL), true);
  assert.equal(isBrowserHomeUrl('https://arxiv.org'), false);
  assert.equal(formatBrowserTabTitle('', 'https://www.khanacademy.org/math'), 'khanacademy.org');
  assert.equal(formatBrowserTabTitle('', BROWSER_HOME_SENTINEL), 'Web Browser');
});

test('toggleBrowserBookmarkList adds and removes bookmarks cleanly', () => {
  const step1 = toggleBrowserBookmarkList([], {
    url: 'https://arxiv.org/',
    title: 'arXiv',
  });
  assert.equal(step1.added, true);
  assert.equal(step1.bookmarks.length, 1);

  const step2 = toggleBrowserBookmarkList(step1.bookmarks, {
    url: 'https://arxiv.org',
    title: 'arXiv',
  });
  assert.equal(step2.added, false);
  assert.equal(step2.bookmarks.length, 0);
});

test('browser home sentinel works cleanly with web history back and forward', async () => {
  const { initWebHistoryState, pushWebHistoryEntry, stepWebHistoryBack, stepWebHistoryForward } =
    await import('./resourceEngine');

  const home = initWebHistoryState(BROWSER_HOME_SENTINEL);
  assert.equal(home.currentUrl, BROWSER_HOME_SENTINEL);

  const visited = pushWebHistoryEntry(home, 'https://en.wikipedia.org/wiki/Main_Page');
  assert.equal(visited.currentUrl, 'https://en.wikipedia.org/wiki/Main_Page');
  assert.equal(visited.index, 1);

  const returnedHome = pushWebHistoryEntry(visited, BROWSER_HOME_SENTINEL);
  assert.equal(returnedHome.currentUrl, BROWSER_HOME_SENTINEL);
  assert.equal(returnedHome.index, 2);

  const steppedBack = stepWebHistoryBack(returnedHome);
  assert.equal(steppedBack.currentUrl, 'https://en.wikipedia.org/wiki/Main_Page');

  const steppedForward = stepWebHistoryForward(steppedBack);
  assert.equal(steppedForward.currentUrl, BROWSER_HOME_SENTINEL);
});

test('multi-tab inner browser maintains strict per-tab isolation on navigate, switch, and close', async () => {
  const {
    initInnerBrowserPaneState,
    addInnerBrowserTab,
    selectInnerBrowserTab,
    closeInnerBrowserTab,
    navigateInnerBrowserTab,
    stepInnerBrowserTabHistory,
    makeNativeBrowserTabKey,
  } = await import('./canvasBrowserEngine');

  let state = initInnerBrowserPaneState(BROWSER_HOME_SENTINEL);
  assert.equal(state.tabs.length, 1);
  const tabA = state.tabs[0].id;

  // Navigate Tab A to Wikipedia
  state = navigateInnerBrowserTab(state, tabA, 'https://en.wikipedia.org/wiki/Cell', 'Cell - Wikipedia');
  assert.equal(state.tabs[0].url, 'https://en.wikipedia.org/wiki/Cell');

  // Open Tab B (starts on Home) without disturbing Tab A
  state = addInnerBrowserTab(state);
  assert.equal(state.tabs.length, 2);
  const tabB = state.activeTabId;
  assert.notEqual(tabA, tabB);
  assert.equal(state.tabs.find((t) => t.id === tabA)?.url, 'https://en.wikipedia.org/wiki/Cell');
  assert.equal(state.tabs.find((t) => t.id === tabB)?.url, BROWSER_HOME_SENTINEL);

  // Navigate Tab B to arXiv and verify native keys are distinct
  state = navigateInnerBrowserTab(state, tabB, 'https://arxiv.org/', 'arXiv');
  assert.notEqual(makeNativeBrowserTabKey('pane-1', tabA), makeNativeBrowserTabKey('pane-1', tabB));
  assert.equal(state.tabs.find((t) => t.id === tabA)?.url, 'https://en.wikipedia.org/wiki/Cell');
  assert.equal(state.tabs.find((t) => t.id === tabB)?.url, 'https://arxiv.org/');

  // Step Tab B back to Home — Tab A stays untouched on Wikipedia
  state = stepInnerBrowserTabHistory(state, tabB, 'back');
  assert.equal(state.tabs.find((t) => t.id === tabB)?.url, BROWSER_HOME_SENTINEL);
  assert.equal(state.tabs.find((t) => t.id === tabA)?.url, 'https://en.wikipedia.org/wiki/Cell');

  // Switch back to Tab A, close Tab B, then close Tab A (last tab resets cleanly to fresh New Tab)
  state = selectInnerBrowserTab(state, tabA);
  assert.equal(state.activeTabId, tabA);
  const closedB = closeInnerBrowserTab(state, tabB);
  assert.equal(closedB.closedTabId, tabB);
  assert.equal(closedB.nextState.tabs.length, 1);
  assert.equal(closedB.nextState.activeTabId, tabA);

  const closedLast = closeInnerBrowserTab(closedB.nextState, tabA);
  assert.equal(closedLast.closedTabId, tabA);
  assert.equal(closedLast.nextState.tabs.length, 1);
  assert.equal(closedLast.nextState.tabs[0].url, BROWSER_HOME_SENTINEL);
  assert.notEqual(closedLast.nextState.tabs[0].id, tabA);
});

test('recordBrowserHistoryList deduplicates recent URLs and ignores Home/unsafe schemes', async () => {
  const { recordBrowserHistoryList } = await import('./canvasBrowserEngine');

  let list = recordBrowserHistoryList([], { url: BROWSER_HOME_SENTINEL, title: 'Home' });
  assert.equal(list.length, 0);

  list = recordBrowserHistoryList(list, { url: 'javascript:alert(1)', title: 'Bad' });
  assert.equal(list.length, 0);

  list = recordBrowserHistoryList(list, { url: 'https://arxiv.org/', title: 'arXiv' });
  list = recordBrowserHistoryList(list, { url: 'https://en.wikipedia.org', title: 'Wikipedia' });
  list = recordBrowserHistoryList(list, { url: 'https://arxiv.org', title: 'arXiv Updated' });
  assert.equal(list.length, 2);
  assert.equal(list[0].title, 'arXiv Updated');
  assert.equal(list[1].title, 'Wikipedia');
});

test('new browser tabs default to Desktop Site mode and history entries are individually deletable', async () => {
  const {
    createInnerBrowserTab,
    recordBrowserHistoryList,
    removeBrowserHistoryEntry,
  } = await import('./canvasBrowserEngine');

  const tab = createInnerBrowserTab('https://en.wikipedia.org/wiki/Tax');
  assert.equal(tab.desktopMode, true);

  let history = recordBrowserHistoryList([], { url: 'https://arxiv.org', title: 'arXiv' });
  history = recordBrowserHistoryList(history, { url: 'https://en.wikipedia.org', title: 'Wiki' });
  assert.equal(history.length, 2);

  const afterDelete = removeBrowserHistoryEntry(history, history[0].id);
  assert.equal(afterDelete.length, 1);
  assert.equal(afterDelete[0].url, 'https://arxiv.org/');
});

test('offline web articles, downloads vault, and saved browser tab groups operate deterministically', async () => {
  const {
    createInnerBrowserTab,
    saveOfflineArticleList,
    deleteOfflineArticleList,
    recordBrowserDownloadList,
    removeBrowserDownloadList,
    saveBrowserTabGroupList,
    deleteBrowserTabGroupList,
    restoreTabGroupToPaneState,
  } = await import('./canvasBrowserEngine');

  // Offline Articles
  let articles = saveOfflineArticleList([], {
    title: 'Fundamental Rights',
    url: 'https://en.wikipedia.org/wiki/Fundamental_rights',
    paragraphs: ['Article 14 guarantees equality before law.', 'Article 21 protects life and personal liberty.'],
  });
  assert.equal(articles.length, 1);
  assert.ok(articles[0].wordCount >= 10);
  articles = deleteOfflineArticleList(articles, articles[0].id);
  assert.equal(articles.length, 0);

  // Downloads Vault
  let downloads = recordBrowserDownloadList([], {
    url: 'https://ncert.nic.in/textbook/pdf/lebo101.pdf',
    filename: 'NCERT_Bio_Ch1.pdf',
    mimeType: 'application/pdf',
    sizeBytes: 245000,
  });
  assert.equal(downloads.length, 1);
  assert.equal(downloads[0].filename, 'NCERT_Bio_Ch1.pdf');
  downloads = removeBrowserDownloadList(downloads, downloads[0].id);
  assert.equal(downloads.length, 0);

  // Saved Tab Groups
  const t1 = createInnerBrowserTab('https://en.wikipedia.org/wiki/GST', 'GST');
  const t2 = createInnerBrowserTab('https://scholar.google.com', 'Scholar');
  let groups = saveBrowserTabGroupList([], 'Taxation Research', [t1, t2]);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].name, 'Taxation Research');
  assert.equal(groups[0].tabs.length, 2);

  const restored = restoreTabGroupToPaneState(groups[0]);
  assert.equal(restored.tabs.length, 2);
  assert.equal(restored.tabs[0].desktopMode, true);
  assert.equal(restored.activeTabId, restored.tabs[0].id);

  groups = deleteBrowserTabGroupList(groups, groups[0].id);
  assert.equal(groups.length, 0);
});

test('multi-window browser tab transfer handles 0, 1, and 2+ open windows cleanly with stable tab IDs', async () => {
  const {
    BROWSER_HOME_SENTINEL: HOME,
    initInnerBrowserPaneState,
    addInnerBrowserTab,
    duplicateInnerBrowserTab,
    closeOtherInnerBrowserTabs,
    extractInnerBrowserTab,
    receiveInnerBrowserTab,
    resolveOtherBrowserWindows,
    getFaviconUrlForSite,
    getStableNativeBrowserKey,
  } = await import('./canvasBrowserEngine');

  // Case 0: Only 1 browser window open -> 0 other targets
  const onlyOne = [{ id: 'win-1', kind: 'web', title: 'Wikipedia', url: 'https://en.wikipedia.org' }];
  assert.equal(resolveOtherBrowserWindows(onlyOne, 'win-1').length, 0);

  // Case 1: 2 browser windows open + 1 Drive doc + 1 Note -> exactly 1 other browser target
  const twoWindows = [
    { id: 'win-1', kind: 'web', title: 'Wikipedia', url: 'https://en.wikipedia.org' },
    { id: 'drive-1', kind: 'web', title: 'Lecture.pdf', url: 'https://drive.google.com/file/d/abc/view' },
    { id: 'note-1', kind: 'note', title: 'My Note' },
    { id: 'win-2', kind: 'web', title: 'Google Scholar', url: 'https://scholar.google.com' },
  ];
  const targetsForWin1 = resolveOtherBrowserWindows(twoWindows, 'win-1');
  assert.equal(targetsForWin1.length, 1);
  assert.equal(targetsForWin1[0].id, 'win-2');
  assert.equal(targetsForWin1[0].windowNumber, 2);

  // Case 2: 3 browser windows open -> 2 other browser targets with stable window numbers
  const threeWindows = [
    ...twoWindows,
    { id: 'win-3', kind: 'web', title: 'arXiv', url: 'https://arxiv.org' },
  ];
  const targetsForWin2 = resolveOtherBrowserWindows(threeWindows, 'win-2');
  assert.equal(targetsForWin2.length, 2);
  assert.deepEqual(
    targetsForWin2.map((t) => [t.id, t.windowNumber]),
    [
      ['win-1', 1],
      ['win-3', 3],
    ]
  );

  // Extract tab from multi-tab source and move into blank target -> preserves exact innerTab.id (zero reload!)
  let src = initInnerBrowserPaneState('https://en.wikipedia.org/wiki/Mitosis', 'Mitosis');
  src = addInnerBrowserTab(src, 'https://arxiv.org/abs/1706.03762', 'Attention');
  const movingTabId = src.tabs[1].id;
  const extracted = extractInnerBrowserTab(src, movingTabId);
  assert.ok(extracted.movedTab);
  assert.equal(extracted.wasLastTab, false);
  assert.equal(extracted.movedTab.id, movingTabId);
  assert.equal(getStableNativeBrowserKey(extracted.movedTab.id), movingTabId);
  assert.equal(extracted.nextSourceState.tabs.length, 1);

  const blankDest = initInnerBrowserPaneState(HOME, 'New Tab');
  const receivedOnBlank = receiveInnerBrowserTab(blankDest, extracted.movedTab);
  assert.equal(receivedOnBlank.tabs.length, 1);
  assert.equal(receivedOnBlank.activeTabId, movingTabId);
  assert.equal(receivedOnBlank.tabs[0].url, 'https://arxiv.org/abs/1706.03762');

  // Duplicate & Close Other Tabs
  const duplicated = duplicateInnerBrowserTab(receivedOnBlank, movingTabId);
  assert.equal(duplicated.tabs.length, 2);
  assert.notEqual(duplicated.tabs[0].id, duplicated.tabs[1].id);
  const keptOnlyFirst = closeOtherInnerBrowserTabs(duplicated, movingTabId);
  assert.equal(keptOnlyFirst.nextState.tabs.length, 1);
  assert.equal(keptOnlyFirst.closedTabIds.length, 1);

  // Favicon helper
  assert.ok(getFaviconUrlForSite('https://en.wikipedia.org/wiki/Cell')?.includes('en.wikipedia.org'));
  assert.equal(getFaviconUrlForSite(HOME), null);
});

test('createEmptyStudyState starts completely clean with zero demo records', async () => {
  const { createEmptyStudyState } = await import('./seedData');
  const fresh = createEmptyStudyState();
  assert.equal(fresh.subjects.length, 0);
  assert.equal(fresh.topics.length, 0);
  assert.equal(fresh.notes.length, 0);
  assert.equal(fresh.a4Sheets.length, 0);
  assert.equal(fresh.resources.length, 0);
  assert.equal(fresh.flashcards.length, 0);
  assert.equal(fresh.mcqs.length, 0);
  assert.equal(fresh.canvasWorkspace.tabs.length, 0);
  assert.equal(fresh.canvasWorkspace.boards?.length, 0);
  assert.equal(fresh.canvasWorkspace.recentlyOpened?.length, 0);
  assert.equal(fresh.canvasWorkspace.customQuests?.length, 0);
  assert.equal(fresh.preferences.targetExam, '');
});

test('customizable browser quick shortcuts support add, edit, reorder, delete, and strict URL validation', async () => {
  const {
    getDefaultBrowserShortcuts,
    addCustomBrowserShortcut,
    updateBrowserShortcut,
    deleteBrowserShortcut,
    reorderBrowserShortcut,
    normalizeShortcutUrl,
  } = await import('./canvasBrowserEngine');

  // Strict URL normalization & XSS/unsafe scheme rejection
  assert.equal(normalizeShortcutUrl('leetcode.com/problemset'), 'https://leetcode.com/problemset');
  assert.equal(normalizeShortcutUrl('https://ocw.mit.edu'), 'https://ocw.mit.edu/');
  assert.equal(normalizeShortcutUrl('javascript:alert(1)'), null);
  assert.equal(normalizeShortcutUrl('data:text/html,hi'), null);
  assert.equal(normalizeShortcutUrl('not a valid domain'), null);

  // Add valid custom shortcut
  let list = getDefaultBrowserShortcuts();
  const initialCount = list.length;
  const addedRes = addCustomBrowserShortcut(list, {
    title: 'MIT OpenCourseWare',
    url: 'ocw.mit.edu',
    accent: '#7c3aed',
  });
  assert.ok(addedRes.added);
  assert.equal(addedRes.shortcuts.length, initialCount + 1);
  assert.equal(addedRes.added.url, 'https://ocw.mit.edu/');
  assert.equal(addedRes.added.badge, 'MO');

  // Reject unsafe URL on add
  const badAdd = addCustomBrowserShortcut(addedRes.shortcuts, {
    title: 'Evil',
    url: 'javascript:void(0)',
  });
  assert.equal(badAdd.added, null);
  assert.equal(badAdd.shortcuts.length, initialCount + 1);

  // Edit title & URL
  list = addedRes.shortcuts;
  const customId = addedRes.added.id;
  const edited = updateBrowserShortcut(list, customId, {
    title: 'MIT OCW',
    url: 'https://ocw.mit.edu/courses',
  });
  assert.equal(edited.updated, true);
  const editedItem = edited.shortcuts.find((s) => s.id === customId);
  assert.equal(editedItem?.title, 'MIT OCW');
  assert.equal(editedItem?.url, 'https://ocw.mit.edu/courses');

  // Reorder left
  const movedLeft = reorderBrowserShortcut(edited.shortcuts, customId, 'left');
  assert.equal(movedLeft[movedLeft.length - 2].id, customId);

  // Delete
  const afterDelete = deleteBrowserShortcut(movedLeft, customId);
  assert.equal(afterDelete.length, initialCount);
  assert.equal(afterDelete.some((s) => s.id === customId), false);
});

test('computeDefaultLaunchpadFloatRect always fits inside Canvas Study internal stage bounds on desktop and mobile', async () => {
  const { computeDefaultLaunchpadFloatRect, clampFloatingRect } = await import('./canvasWindowManager');

  // Desktop stage
  const desktopBounds = { width: 1180, height: 740 };
  const desktopRect = computeDefaultLaunchpadFloatRect(desktopBounds);
  assert.ok(desktopRect.x >= 6);
  assert.ok(desktopRect.y >= 6);
  assert.ok(desktopRect.x + desktopRect.w <= desktopBounds.width - 6);
  assert.ok(desktopRect.y + desktopRect.h <= desktopBounds.height - 6);

  // Mobile stage
  const mobileBounds = { width: 390, height: 640 };
  const mobileRect = computeDefaultLaunchpadFloatRect(mobileBounds);
  assert.ok(mobileRect.x >= 6);
  assert.ok(mobileRect.y >= 6);
  assert.ok(mobileRect.x + mobileRect.w <= mobileBounds.width - 6);
  assert.ok(mobileRect.y + mobileRect.h <= mobileBounds.height - 6);

  // Clamping out-of-bounds drag stays strictly inside stage
  const draggedOut = clampFloatingRect(
    { x: 5000, y: -200, w: desktopRect.w, h: desktopRect.h },
    desktopBounds,
    320,
    280
  );
  assert.equal(draggedOut.y, 6);
  assert.ok(draggedOut.x + draggedOut.w <= desktopBounds.width - 6);
});

test('isGoogleAuthUrl and isGoogleSignInBlockedState detect Google/YouTube sign-in routes and blocked states accurately', async () => {
  const { isGoogleAuthUrl, isGoogleSignInBlockedState } = await import('./canvasBrowserEngine');

  const ytRedirectAuthUrl =
    'https://accounts.google.com/v3/signin/identifier?continue=https://www.youtube.com/signin';
  assert.equal(isGoogleAuthUrl(ytRedirectAuthUrl), true);
  assert.equal(isGoogleAuthUrl('https://accounts.youtube.com/accounts/CheckConnection'), true);
  assert.equal(isGoogleAuthUrl('https://www.youtube.com/signin?next=%2F'), true);
  assert.equal(isGoogleAuthUrl('https://www.youtube.com/watch?v=5C560hrMjVA'), false);
  assert.equal(isGoogleAuthUrl('https://en.wikipedia.org/wiki/OAuth'), false);

  const blocked = isGoogleSignInBlockedState(ytRedirectAuthUrl, "Couldn't sign you in");
  assert.equal(blocked.isGoogleAuth, true);
  assert.equal(blocked.isBlocked, true);

  const normalAuth = isGoogleSignInBlockedState(ytRedirectAuthUrl, 'Sign in - Google Accounts');
  assert.equal(normalAuth.isGoogleAuth, true);
  assert.equal(normalAuth.isBlocked, false);

  const normalSite = isGoogleSignInBlockedState(
    'https://example.com',
    "Couldn't sign you in"
  );
  assert.equal(normalSite.isGoogleAuth, false);
  assert.equal(normalSite.isBlocked, false);
});

test('ref-counted native WebView overlay locks coordinate multiple overlapping menus cleanly', async () => {
  const {
    setNativeWebViewOverlayLock,
    hasActiveNativeWebViewOverlayLock,
    getActiveNativeWebViewOverlayLocks,
    subscribeNativeWebViewOverlayLocks,
    resetNativeWebViewOverlayLocks,
  } = await import('../components/canvas/webDriveSessionRegistry');

  resetNativeWebViewOverlayLocks();
  assert.equal(hasActiveNativeWebViewOverlayLock(), false);

  let notifications = 0;
  const unsub = subscribeNativeWebViewOverlayLocks(() => {
    notifications += 1;
  });

  setNativeWebViewOverlayLock('pane-menu-1', true);
  assert.equal(hasActiveNativeWebViewOverlayLock(), true);
  assert.deepEqual(getActiveNativeWebViewOverlayLocks(), ['pane-menu-1']);
  assert.equal(notifications, 1);

  // Duplicate acquire does not re-notify
  setNativeWebViewOverlayLock('pane-menu-1', true);
  assert.equal(notifications, 1);

  // Second overlapping menu acquires its own lock
  setNativeWebViewOverlayLock('bottom-dock-hover', true);
  assert.equal(getActiveNativeWebViewOverlayLocks().length, 2);
  assert.equal(notifications, 2);

  // Releasing only the first menu keeps WebViews locked while second menu is still open
  setNativeWebViewOverlayLock('pane-menu-1', false);
  assert.equal(hasActiveNativeWebViewOverlayLock(), true);
  assert.deepEqual(getActiveNativeWebViewOverlayLocks(), ['bottom-dock-hover']);

  // Releasing the last lock unlocks cleanly
  setNativeWebViewOverlayLock('bottom-dock-hover', false);
  assert.equal(hasActiveNativeWebViewOverlayLock(), false);
  assert.deepEqual(getActiveNativeWebViewOverlayLocks(), []);

  unsub();
  resetNativeWebViewOverlayLocks();
});

test('computeNativeWebViewOccluders clips only higher-z overlapping surfaces (floating windows, dock arrow, side rails)', () => {
  const splitSlot = { x: 80, y: 120, width: 640, height: 600 };

  const cutouts = computeNativeWebViewOccluders(splitSlot, 14, [
    // Lower-z element must be ignored
    { rect: { x: 100, y: 150, width: 200, height: 200 }, zIndex: 10, radius: 12 },
    // Same-z element must be ignored
    { rect: { x: 120, y: 150, width: 200, height: 200 }, zIndex: 14, radius: 12 },
    // Higher-z floating Drive window overlapping partially outside left edge -> clipped to slot
    { rect: { x: 40, y: 200, width: 320, height: 260 }, zIndex: 40, radius: 16 },
    // Higher-z Bottom Dock grab arrow at bottom center -> kept with radius
    { rect: { x: 380, y: 690, width: 44, height: 28 }, zIndex: 110, radius: 14 },
    // Non-overlapping higher-z window -> ignored
    { rect: { x: 800, y: 200, width: 300, height: 300 }, zIndex: 50, radius: 16 },
  ]);

  assert.equal(cutouts.length, 2);
  assert.deepEqual(cutouts[0], { x: 80, y: 200, width: 280, height: 260, radius: 16 });
  assert.deepEqual(cutouts[1], { x: 380, y: 690, width: 44, height: 28, radius: 14 });
});

test('browser pinned shortcuts preserve custom badges, normalize legacy/hex accents, resolve favicons, and pin sites without duplicates', () => {
  assert.equal(normalizeShortcutAccent('#059669', 'seed'), '#059669');
  assert.equal(normalizeShortcutAccent('bg-emerald-500/12 text-emerald-600', 'seed'), '#059669');
  assert.equal(normalizeShortcutAccent('bg-sky-500/12 text-sky-600', 'seed'), '#0284c7');

  const added = addCustomBrowserShortcut([], {
    title: 'ICAI BOS',
    url: 'boslive.icai.org',
    accent: 'bg-violet-500/12 text-violet-600',
    badge: 'ca',
  });
  assert.ok(added.added);
  assert.equal(added.added.badge, 'CA');
  assert.equal(added.added.accent, '#7c3aed');
  assert.ok(getFaviconUrlForSite(added.added.url)?.includes('boslive.icai.org'));

  const edited = updateBrowserShortcut(added.shortcuts, added.added.id, {
    badge: 'ib',
    accent: '#dc2626',
  });
  assert.equal(edited.updated, true);
  assert.equal(edited.shortcuts[0].badge, 'IB');
  assert.equal(edited.shortcuts[0].accent, '#dc2626');

  const dupPin = pinSiteToBrowserShortcuts(edited.shortcuts, {
    title: 'ICAI BOS',
    url: 'https://boslive.icai.org/',
  });
  assert.equal(dupPin.status, 'exists');
  assert.equal(dupPin.shortcuts.length, 1);

  const freshPin = pinSiteToBrowserShortcuts(edited.shortcuts, {
    title: 'NCERT',
    url: 'https://ncert.nic.in',
  });
  assert.equal(freshPin.status, 'added');
  assert.equal(freshPin.shortcuts.length, 2);
});

test('evaluateInnerBrowserTabsLifecycle enforces cold-start dormant boot, warm-frozen RAM caps, and Keep-Awake locks', async () => {
  const {
    addInnerBrowserTab,
    evaluateInnerBrowserTabsLifecycle,
    initInnerBrowserPaneState,
    toggleInnerBrowserTabLock,
  } = await import('./canvasBrowserEngine');

  let pane = initInnerBrowserPaneState('https://en.wikipedia.org/wiki/Cell', 'Cell');
  pane = addInnerBrowserTab(pane, 'https://arxiv.org/abs/1', 'Paper 1');
  pane = addInnerBrowserTab(pane, 'https://ncert.nic.in/textbook.php', 'NCERT');
  pane = addInnerBrowserTab(pane, 'https://nptel.ac.in', 'NPTEL');
  const [t1, t2, t3, t4] = pane.tabs; // t4 is active

  // 1) Cold-start lazy boot: untouched restored background tabs boot in deep-sleep (0% RAM/CPU)
  const coldPlan = evaluateInnerBrowserTabsLifecycle({
    tabs: pane.tabs,
    activeTabId: t4.id,
    lastActiveAtMap: {},
    hardwareTier: 'flagship',
    nowMs: 1_000_000,
  });
  assert.equal(coldPlan.tierByInnerTabId[t4.id], 'active');
  assert.equal(coldPlan.tierByInnerTabId[t1.id], 'deep-sleep');
  assert.equal(coldPlan.tierByInnerTabId[t2.id], 'deep-sleep');
  assert.equal(coldPlan.tierByInnerTabId[t3.id], 'deep-sleep');
  assert.deepEqual(coldPlan.keepLiveInnerTabIds, [t4.id]);

  // 2) Active session with RAM-tier cap (compact allows 1 warm-frozen unlocked tab) + user lock on t1
  pane = toggleInnerBrowserTabLock(pane, t1.id, true);
  const now = 2_000_000;
  const compactPlan = evaluateInnerBrowserTabsLifecycle({
    tabs: pane.tabs,
    activeTabId: t4.id,
    lastActiveAtMap: {
      [t1.id]: now - 400_000, // old, but LOCKED
      [t2.id]: now - 40_000,  // older unlocked -> deep-sleep under compact cap (1)
      [t3.id]: now - 10_000,  // most recent unlocked -> warm-frozen
      [t4.id]: now,
    },
    hardwareTier: 'compact',
    pressureLevel: 0,
    nowMs: now,
  });
  assert.equal(compactPlan.tierByInnerTabId[t4.id], 'active');
  assert.equal(compactPlan.tierByInnerTabId[t1.id], 'locked');
  assert.equal(compactPlan.tierByInnerTabId[t3.id], 'warm-frozen');
  assert.equal(compactPlan.tierByInnerTabId[t2.id], 'deep-sleep');

  // 3) Under Level 2 Low Memory pressure: warm-frozen sleeps immediately, active + locked stay protected
  const pressurePlan = evaluateInnerBrowserTabsLifecycle({
    tabs: pane.tabs,
    activeTabId: t4.id,
    lastActiveAtMap: {
      [t1.id]: now - 400_000,
      [t3.id]: now - 5_000,
      [t4.id]: now,
    },
    hardwareTier: 'flagship',
    pressureLevel: 2,
    nowMs: now,
  });
  assert.equal(pressurePlan.tierByInnerTabId[t4.id], 'active');
  assert.equal(pressurePlan.tierByInnerTabId[t1.id], 'locked');
  assert.equal(pressurePlan.tierByInnerTabId[t3.id], 'deep-sleep');
});

test('buildBrowserCommandItems ranks open tabs, recently closed, groups, bookmarks, and history deterministically', async () => {
  const {
    addInnerBrowserTab,
    buildBrowserCommandItems,
    initInnerBrowserPaneState,
    saveBrowserTabGroupList,
    createInnerBrowserTab,
  } = await import('./canvasBrowserEngine');

  let pane = initInnerBrowserPaneState('https://en.wikipedia.org/wiki/Mitosis', 'Mitosis - Wikipedia');
  pane = addInnerBrowserTab(pane, 'https://arxiv.org/abs/1706.03762', 'Attention Is All You Need');
  const [t1, t2] = pane.tabs;

  const groups = saveBrowserTabGroupList([], 'Biology Revision', [
    createInnerBrowserTab('https://ncert.nic.in/bio', 'NCERT Biology'),
  ]);

  const allItems = buildBrowserCommandItems({
    query: '',
    tabs: pane.tabs,
    activeTabId: t2.id,
    sleepingTabIds: new Set([t1.id]),
    recentlyClosedTabs: [{ title: 'Cell Cycle Notes', url: 'https://khanacademy.org/science/cell' }],
    tabGroups: groups,
    bookmarks: [
      { id: 'bm-1', title: 'MIT OCW', url: 'https://ocw.mit.edu/', createdAt: 1 },
    ],
    history: [
      { id: 'h-1', title: 'Old Visit', url: 'https://example.org', visitedAt: 1 },
    ],
  });

  assert.equal(allItems[0].kind, 'open-tab');
  assert.equal(allItems[0].tabId, t2.id);
  assert.equal(allItems[0].isActive, true);
  const mitosisItem = allItems.find((i) => i.tabId === t1.id);
  assert.equal(mitosisItem?.isSleeping, true);
  assert.equal(allItems.some((i) => i.kind === 'closed-tab'), true);
  assert.equal(allItems.some((i) => i.kind === 'tab-group'), true);
  assert.equal(allItems.some((i) => i.kind === 'bookmark'), true);
  assert.equal(allItems.some((i) => i.kind === 'history'), false);

  const queried = buildBrowserCommandItems({
    query: 'mit',
    tabs: pane.tabs,
    activeTabId: t2.id,
    bookmarks: [{ id: 'bm-1', title: 'MIT OCW', url: 'https://ocw.mit.edu/', createdAt: 1 }],
    history: [{ id: 'h-2', title: 'Mitosis Practice', url: 'https://quizlet.com/mitosis', visitedAt: 2 }],
  });
  assert.ok(queried.some((i) => i.tabId === t1.id));
  assert.ok(queried.some((i) => i.kind === 'bookmark' && i.title === 'MIT OCW'));
  assert.ok(queried.some((i) => i.kind === 'history' && i.title === 'Mitosis Practice'));
});

test('Research Clips vault normalizes URLs, supports CRUD, and escapes HTML safely for Study Notes export', async () => {
  const {
    addBrowserResearchClip,
    deleteBrowserResearchClip,
    formatClipsForPlainText,
    formatClipsForStudyNoteHtml,
    getResearchClipsForUrl,
    normalizeClipUrlKey,
    updateBrowserResearchClip,
  } = await import('./canvasBrowserEngine');

  assert.equal(
    normalizeClipUrlKey('https://www.en.wikipedia.org/wiki/Cell/#Structure'),
    normalizeClipUrlKey('https://en.wikipedia.org/wiki/Cell')
  );
  assert.equal(normalizeClipUrlKey('javascript:alert(1)'), '');

  const added1 = addBrowserResearchClip([], {
    url: 'https://en.wikipedia.org/wiki/Cell#History',
    pageTitle: 'Cell <Biology>',
    content: 'ATP is the energy currency <script>alert(1)</script>',
    tag: 'definition',
  });
  assert.ok(added1.added);
  assert.equal(added1.clips.length, 1);

  const pageClips = getResearchClipsForUrl(added1.clips, 'https://en.wikipedia.org/wiki/Cell/');
  assert.equal(pageClips.length, 1);

  const html = formatClipsForStudyNoteHtml(pageClips, 'Cell <Biology>', 'https://en.wikipedia.org/wiki/Cell');
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.equal(html.includes('<script>'), false);
  assert.ok(html.includes('[Definition]'));

  const plain = formatClipsForPlainText(pageClips, 'Cell Biology', 'https://en.wikipedia.org/wiki/Cell');
  assert.ok(plain.includes('[Definition] ATP'));

  const edited = updateBrowserResearchClip(added1.clips, added1.added.id, {
    content: 'ATP powers cellular reactions',
    tag: 'key-point',
  });
  assert.equal(edited.updated, true);
  assert.equal(edited.clips[0].tag, 'key-point');

  const remaining = deleteBrowserResearchClip(edited.clips, added1.added.id);
  assert.equal(remaining.length, 0);
});

test('Per-site Reading Comfort & Remembered Zoom normalizes hosts, clamps zoom, and cleans up default entries', async () => {
  const {
    getBrowserSitePref,
    normalizeSitePrefHost,
    resetBrowserSitePref,
    upsertBrowserSitePref,
  } = await import('./canvasBrowserEngine');

  assert.equal(normalizeSitePrefHost('https://www.arxiv.org/abs/1234'), 'arxiv.org');
  assert.equal(normalizeSitePrefHost('beliver://browser-home'), null);
  assert.equal(normalizeSitePrefHost('javascript:void(0)'), null);

  let prefs = upsertBrowserSitePref({}, 'https://www.arxiv.org/abs/1234', {
    comfort: 'warm',
    zoomPct: 125,
  });
  const pref = getBrowserSitePref(prefs, 'https://arxiv.org/pdf/9999');
  assert.ok(pref);
  assert.equal(pref.comfort, 'warm');
  assert.equal(pref.zoomPct, 125);

  prefs = upsertBrowserSitePref(prefs, 'https://arxiv.org/abs/1234', { zoomPct: 450 });
  assert.equal(getBrowserSitePref(prefs, 'https://arxiv.org')?.zoomPct, 200);

  prefs = upsertBrowserSitePref(prefs, 'https://arxiv.org', { comfort: 'original', zoomPct: 100 });
  assert.equal(getBrowserSitePref(prefs, 'https://arxiv.org'), null);
  assert.equal(Object.keys(prefs).length, 0);

  prefs = upsertBrowserSitePref(prefs, 'https://ncert.nic.in', { comfort: 'night' });
  assert.equal(getBrowserSitePref(prefs, 'https://ncert.nic.in')?.comfort, 'night');
  prefs = resetBrowserSitePref(prefs, 'https://ncert.nic.in');
  assert.equal(getBrowserSitePref(prefs, 'https://ncert.nic.in'), null);
});


