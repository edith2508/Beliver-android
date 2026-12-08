import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectAndroidRuntimeMode,
  parseDeepLinkSection,
  resolveAndroidStatusBarConfig,
  resolveBackButtonAction,
  type BackButtonStateSnapshot,
} from './androidBridge';
import { THEME_CATALOG } from './themeCatalog';

function makeBaseBackState(overrides: Partial<BackButtonStateSnapshot> = {}): BackButtonStateSnapshot {
  return {
    androidHubOpen: false,
    mobileMenuOpen: false,
    settingsModalOpen: false,
    backupModalOpen: false,
    geminiVaultOpen: false,
    themePopoverOpen: false,
    pomodoroOverlayOpen: false,
    aiDrawerOpen: false,
    sectionFocusMode: false,
    activeSection: 'brief',
    sectionHistory: [],
    doubleBackToExit: true,
    lastRootBackPressMs: 0,
    nowMs: 10000,
    ...overrides,
  };
}

test('resolveBackButtonAction closes topmost modal before changing routes', () => {
  assert.deepEqual(
    resolveBackButtonAction(makeBaseBackState({ androidHubOpen: true, settingsModalOpen: true })),
    { action: 'close-overlay', target: 'androidHub' }
  );
  assert.deepEqual(
    resolveBackButtonAction(makeBaseBackState({ mobileMenuOpen: true, aiDrawerOpen: true })),
    { action: 'close-overlay', target: 'mobileMenu' }
  );
  assert.deepEqual(
    resolveBackButtonAction(makeBaseBackState({ aiDrawerOpen: true, sectionFocusMode: true })),
    { action: 'close-overlay', target: 'aiDrawer' }
  );
});

test('resolveBackButtonAction exits focus mode before popping section history', () => {
  assert.deepEqual(
    resolveBackButtonAction(
      makeBaseBackState({
        sectionFocusMode: true,
        activeSection: 'canvas',
        sectionHistory: ['brief', 'syllabus'],
      })
    ),
    { action: 'exit-focus' }
  );
});

test('resolveBackButtonAction pops navigation history and returns home before exiting', () => {
  assert.deepEqual(
    resolveBackButtonAction(
      makeBaseBackState({
        activeSection: 'notes',
        sectionHistory: ['brief', 'syllabus'],
      })
    ),
    { action: 'navigate-back', nextSection: 'syllabus', remainingHistory: ['brief'] }
  );

  assert.deepEqual(
    resolveBackButtonAction(
      makeBaseBackState({
        activeSection: 'canvas',
        sectionHistory: [],
      })
    ),
    { action: 'navigate-home', nextSection: 'brief' }
  );
});

test('resolveBackButtonAction enforces double-back confirmation window on root view', () => {
  assert.deepEqual(
    resolveBackButtonAction(
      makeBaseBackState({
        activeSection: 'brief',
        doubleBackToExit: true,
        lastRootBackPressMs: 5000,
        nowMs: 8000,
      })
    ),
    { action: 'prompt-exit-confirm' }
  );

  assert.deepEqual(
    resolveBackButtonAction(
      makeBaseBackState({
        activeSection: 'brief',
        doubleBackToExit: true,
        lastRootBackPressMs: 7000,
        nowMs: 8200,
      })
    ),
    { action: 'exit-app' }
  );
});

test('resolveAndroidStatusBarConfig maps all 8 themes accurately', () => {
  for (const theme of THEME_CATALOG) {
    const cfg = resolveAndroidStatusBarConfig(theme.id);
    assert.equal(cfg.backgroundColor, theme.surfaceHex);
    assert.equal(cfg.themeColorMeta, theme.appHex);
    assert.equal(cfg.style, theme.polarity === 'dark' ? 'DARK' : 'LIGHT');
  }
});

test('detectAndroidRuntimeMode classifies native Android, Android PWA, Android browser, and desktop web', () => {
  assert.equal(
    detectAndroidRuntimeMode({
      isCapacitorNative: true,
      platform: 'android',
      userAgent: 'Mozilla/5.0 (Linux; Android 15)',
      isStandalone: false,
    }),
    'native-android'
  );
  assert.equal(
    detectAndroidRuntimeMode({
      isCapacitorNative: false,
      platform: 'web',
      userAgent: 'Mozilla/5.0 (Linux; Android 15) Chrome/130',
      isStandalone: true,
    }),
    'android-pwa'
  );
  assert.equal(
    detectAndroidRuntimeMode({
      isCapacitorNative: false,
      platform: 'web',
      userAgent: 'Mozilla/5.0 (Linux; Android 15) Chrome/130',
      isStandalone: false,
    }),
    'android-browser'
  );
  assert.equal(
    detectAndroidRuntimeMode({
      isCapacitorNative: false,
      platform: 'web',
      userAgent: 'Mozilla/5.0 (X11; Linux x86_64)',
      isStandalone: false,
    }),
    'desktop-web'
  );
});

test('parseDeepLinkSection supports custom beliver:// scheme and query params', () => {
  assert.equal(parseDeepLinkSection('beliver://canvas'), 'canvas');
  assert.equal(parseDeepLinkSection('beliver://notes/123'), 'notes');
  assert.equal(parseDeepLinkSection('beliver://studio'), 'practice');
  assert.equal(parseDeepLinkSection('https://beliver.app/?section=syllabus'), 'syllabus');
  assert.equal(parseDeepLinkSection('beliver://unknown-route'), null);
});
