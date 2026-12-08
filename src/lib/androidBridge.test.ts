import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  parseDeepLinkSection,
  resolveAndroidStatusBarConfig,
  resolveBackButtonAction,
  type BackButtonContext,
} from './androidBridge';
import { THEME_CATALOG } from './themeCatalog';

function makeBackCtx(overrides: Partial<BackButtonContext> = {}): BackButtonContext {
  return {
    geminiVaultOpen: false,
    backupModalOpen: false,
    settingsModalOpen: false,
    pomodoroOverlayOpen: false,
    themePopoverOpen: false,
    aiDrawerOpen: false,
    sectionFocusMode: false,
    activeSection: 'brief',
    sectionHistory: [],
    lastBackPressAt: 0,
    now: 10_000,
    ...overrides,
  };
}

describe('androidBridge pure helpers', () => {
  it('maps all 8 BELIVER themes to matching Android status bar colors and polarity', () => {
    for (const theme of THEME_CATALOG) {
      const cfg = resolveAndroidStatusBarConfig(theme.id);
      assert.equal(cfg.backgroundColor, theme.surfaceHex);
      assert.equal(cfg.isDarkTheme, theme.polarity === 'dark');
    }
  });

  it('closes top-most modals and drawers before navigating sections on hardware Back', () => {
    assert.deepEqual(
      resolveBackButtonAction(makeBackCtx({ geminiVaultOpen: true, backupModalOpen: true })),
      { type: 'close-gemini-vault' }
    );
    assert.deepEqual(
      resolveBackButtonAction(makeBackCtx({ backupModalOpen: true, aiDrawerOpen: true })),
      { type: 'close-backup-modal' }
    );
    assert.deepEqual(
      resolveBackButtonAction(makeBackCtx({ settingsModalOpen: true })),
      { type: 'close-settings-modal' }
    );
    assert.deepEqual(
      resolveBackButtonAction(makeBackCtx({ pomodoroOverlayOpen: true })),
      { type: 'close-pomodoro-overlay' }
    );
    assert.deepEqual(
      resolveBackButtonAction(makeBackCtx({ themePopoverOpen: true })),
      { type: 'close-theme-popover' }
    );
    assert.deepEqual(
      resolveBackButtonAction(makeBackCtx({ aiDrawerOpen: true, sectionFocusMode: true })),
      { type: 'close-ai-drawer' }
    );
    assert.deepEqual(
      resolveBackButtonAction(makeBackCtx({ sectionFocusMode: true, activeSection: 'notes' })),
      { type: 'exit-focus-mode' }
    );
  });

  it('pops workspace history, returns to Brief, and confirms double-back exit', () => {
    assert.deepEqual(
      resolveBackButtonAction(
        makeBackCtx({ activeSection: 'notes', sectionHistory: ['brief', 'canvas'] })
      ),
      { type: 'navigate-section', section: 'canvas', popHistory: true }
    );

    assert.deepEqual(
      resolveBackButtonAction(makeBackCtx({ activeSection: 'practice', sectionHistory: [] })),
      { type: 'navigate-section', section: 'brief', popHistory: false }
    );

    assert.deepEqual(
      resolveBackButtonAction(makeBackCtx({ activeSection: 'brief', lastBackPressAt: 0, now: 5000 })),
      { type: 'prompt-exit' }
    );

    assert.deepEqual(
      resolveBackButtonAction(
        makeBackCtx({ activeSection: 'brief', lastBackPressAt: 4200, now: 5800 })
      ),
      { type: 'exit-app' }
    );

    assert.deepEqual(
      resolveBackButtonAction(
        makeBackCtx({ activeSection: 'brief', lastBackPressAt: 1000, now: 5000 })
      ),
      { type: 'prompt-exit' }
    );
  });

  it('parses beliver:// deep links into valid workspace sections only', () => {
    assert.equal(parseDeepLinkSection('beliver://notes'), 'notes');
    assert.equal(parseDeepLinkSection('beliver://canvas'), 'canvas');
    assert.equal(parseDeepLinkSection('beliver://practice'), 'practice');
    assert.equal(parseDeepLinkSection('beliver://unknown-route'), null);
    assert.equal(parseDeepLinkSection('https://example.com/notes'), null);
    assert.equal(parseDeepLinkSection('not-a-url'), null);
  });
});
