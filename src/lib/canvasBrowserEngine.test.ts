import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BROWSER_HOME_SENTINEL,
  computeNativeWebViewRect,
  formatBrowserTabTitle,
  isBrowserHomeUrl,
  isGoogleAuthUrl,
  isSafeHttpUrl,
  resolveBrowserInputToUrl,
  toggleBrowserBookmarkList,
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
