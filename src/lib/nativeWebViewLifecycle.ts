/**
 * Deterministic native Android WebView visibility, occlusion, and lifecycle cleanup helpers
 * (Phase 5 Upgrade I).
 */

export interface GlobalNativeOverlayInputs {
  activeSection: string;
  settingsModalOpen: boolean;
  backupModalOpen: boolean;
  geminiVaultOpen: boolean;
  pomodoroOverlayOpen: boolean;
  launchpadMode: string;
  windowNavigatorOpen: boolean;
  canvasOverlayOpen: boolean;
  externalOverlayOpen: boolean;
  themePopoverOpen?: boolean;
  appLocked?: boolean;
  aiDrawerOpen: boolean;
  nativeMenuOverlayLocked: boolean;
  layoutTransformActive: boolean;
  appBackgrounded: boolean;
}

export interface GlobalNativeHideDecision {
  /** Whether Web iframes & native Android WebViews are both hidden by non-AI-drawer chrome */
  occludedByModal: boolean;
  /** Whether Android native WebViews specifically must hide (includes AI drawer, menus, drag transforms) */
  shouldHideAllNative: boolean;
}

export function resolveGlobalNativeWebViewHideState(
  input: GlobalNativeOverlayInputs
): GlobalNativeHideDecision {
  const occludedByModal =
    input.activeSection !== 'canvas' ||
    input.settingsModalOpen ||
    input.backupModalOpen ||
    input.geminiVaultOpen ||
    input.pomodoroOverlayOpen ||
    input.windowNavigatorOpen ||
    input.canvasOverlayOpen ||
    input.externalOverlayOpen ||
    Boolean(input.themePopoverOpen) ||
    Boolean(input.appLocked) ||
    input.launchpadMode !== 'closed';

  const shouldHideAllNative =
    occludedByModal ||
    input.aiDrawerOpen ||
    input.nativeMenuOverlayLocked ||
    input.layoutTransformActive ||
    input.appBackgrounded;

  return {
    occludedByModal,
    shouldHideAllNative,
  };
}

export interface SlotNativeSyncDecisionInput {
  useNativeWebView: boolean;
  isVisible: boolean;
  hasSlotRect: boolean;
  occludedByModal: boolean;
  aiDrawerOpen: boolean;
  nativeOverlayLocked: boolean;
  layoutTransformActive: boolean;
  appBackgrounded: boolean;
  interactive: boolean;
  embedSrc: string;
  clippedVisible: boolean;
  activeNativeKey: string | null;
  targetNativeKey: string;
  lastSyncSig: string;
  nextSyncSig: string;
}

export type SlotNativeSyncAction =
  | { kind: 'hide'; keysToHide: string[] }
  | { kind: 'skip' }
  | { kind: 'sync'; hidePreviousKey: string | null; syncKey: string; syncSig: string };

/**
 * Pure state machine deciding whether a native Android browser/Drive slot should sync visible,
 * hide cleanly, or skip a redundant bridge call. Prevents native WebViews from popping over
 * Contextual AI Assist / modals OR remaining stuck-hidden after closing overlays.
 */
export function resolveSlotNativeWebViewAction(
  input: SlotNativeSyncDecisionInput
): SlotNativeSyncAction {
  const canShow =
    input.useNativeWebView &&
    input.isVisible &&
    input.hasSlotRect &&
    !input.occludedByModal &&
    !input.aiDrawerOpen &&
    !input.nativeOverlayLocked &&
    !input.layoutTransformActive &&
    !input.appBackgrounded &&
    input.interactive &&
    Boolean(input.embedSrc) &&
    input.clippedVisible;

  if (!canShow) {
    const keys = new Set<string>();
    if (input.activeNativeKey) keys.add(input.activeNativeKey);
    if (input.targetNativeKey) keys.add(input.targetNativeKey);
    return {
      kind: 'hide',
      keysToHide: Array.from(keys),
    };
  }

  const hidePreviousKey =
    input.activeNativeKey && input.activeNativeKey !== input.targetNativeKey
      ? input.activeNativeKey
      : null;

  if (!hidePreviousKey && input.lastSyncSig === input.nextSyncSig) {
    return { kind: 'skip' };
  }

  return {
    kind: 'sync',
    hidePreviousKey,
    syncKey: input.targetNativeKey,
    syncSig: input.nextSyncSig,
  };
}

export function resolveNativeTabCleanupKeys(params: {
  tabId: string;
  persistedInnerIds: string[];
  activeNativeKey: string | null;
  prefix: string;
  isTransferred: (nativeKey: string) => boolean;
}): {
  individualKeysToClose: string[];
  closePrefix: boolean;
} {
  const seen = new Set<string>();
  const individualKeysToClose: string[] = [];

  for (const id of params.persistedInnerIds) {
    if (id && !seen.has(id) && !params.isTransferred(id)) {
      seen.add(id);
      individualKeysToClose.push(id);
    }
  }
  if (
    params.activeNativeKey &&
    !seen.has(params.activeNativeKey) &&
    !params.isTransferred(params.activeNativeKey)
  ) {
    seen.add(params.activeNativeKey);
    individualKeysToClose.push(params.activeNativeKey);
  }
  if (params.tabId && !seen.has(params.tabId) && !params.isTransferred(params.tabId)) {
    seen.add(params.tabId);
    individualKeysToClose.push(params.tabId);
  }

  return {
    individualKeysToClose,
    closePrefix: Boolean(params.prefix),
  };
}
