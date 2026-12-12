import type {
  CanvasFloatingWindow,
  CanvasStudySettings,
  CanvasWindowPowerProfile,
  CanvasWorkspaceState,
} from '../types/study';
import { resolveVideoProgressKey } from './canvasHelpers';
import { resolveCanvasStudySettings } from './canvasSettingsEngine';
import type {
  DeviceHardwareTier,
  MemoryPressureLevel,
} from './deviceMemoryTelemetry';
import {
  deriveOpenCanvasStageState,
  type OpenCanvasStageDerivation,
} from './openCanvasEngine';

/**
 * BELIVER Graceful Adaptive Window Lifecycle & Protection Policy
 * -----------------------------------------------------------------------------
 * Synthesizes modern Android OEM memory & thermal management (Android 14/15
 * Cached App Freezer, Samsung One UI Sleeping Apps, OnePlus/Xiaomi App Lock,
 * Android LMKD / ComponentCallbacks2 pressure ladder) into a calm, graceful
 * 5-state engine that NEVER aggressively kills switched windows:
 *
 *  1. `foreground`   — Physically visible on screen (active Split Stage or open
 *                      Floating Window). Full interactive rendering.
 *  2. `audio-exempt` — Android Foreground Service protection: any YouTube lecture
 *                      currently playing stays alive off-screen or in other sections.
 *  3. `user-locked`  — Explicit user Keep-Awake Lock (padlock button on any window,
 *                      dock tile, rail, tab bar, overview, or launchpad). Immune to
 *                      inactivity timers and normal/moderate/low eviction; freezes
 *                      background timers so it stays cool while keeping full live state.
 *  4. `warm-cached`  — Android Cached App Freezer (Zero CPU / Zero Heat / Instant Return):
 *                      Recently switched, docked, minimized, idle, or briefly backgrounded
 *                      windows stay frozen in RAM for an adaptive 3–5 minute grace window
 *                      (scaled to detected device RAM) so returning is 100% instant.
 *  5. `cold-sleep`   — Deep Sleep (0 RAM / 0 CPU / 0 GPU / 0 MediaCodec): reached ONLY
 *                      gracefully after inactivity grace expires, when overflowing the
 *                      device's RAM-adapted warm pool (oldest unlocked tab first), or under
 *                      genuine Android memory pressure. Saves URL, inner tabs, zoom & video
 *                      timestamp before sleeping so reopening restores seamlessly.
 */
export type WindowLifecycleTier =
  | 'foreground'
  | 'audio-exempt'
  | 'user-locked'
  | 'warm-cached'
  | 'cold-sleep';

export interface WindowPowerBudget {
  profile: CanvasWindowPowerProfile;
  hardwareTier: DeviceHardwareTier;
  pressureLevel: MemoryPressureLevel;
  /** Max unlocked hidden web/drive hosts kept warm-frozen in RAM */
  maxWarmWeb: number;
  /** Max unlocked hidden paused YouTube players kept warm-frozen in RAM */
  maxWarmVideo: number;
  /** Hard cap on live native Android Chromium WebViews (visible + locked + warm combined) */
  maxNativeWebViews: number;
  /** Max simultaneous un-minimized non-pinned floating windows */
  maxVisibleFloating: number;
  /** Adaptive grace window (ms) before an untouched unlocked window demotes to Deep Sleep */
  warmSleepAfterMs: number;
  /** Grace window (ms) when switching to another Android app before background tabs sleep */
  appBackgroundGraceMs: number;
  /** Recommended maximum simultaneous user-locked heavy windows for this RAM tier */
  recommendedMaxLocks: number;
}

export interface WindowLifecyclePlan {
  profile: CanvasWindowPowerProfile;
  hardwareTier: DeviceHardwareTier;
  pressureLevel: MemoryPressureLevel;
  budget: WindowPowerBudget;
  tierByTabId: Record<string, WindowLifecycleTier>;
  visibleStageTabIds: string[];
  visibleFloatingTabIds: string[];
  lockedTabIds: string[];
  protectedTabIds: string[];
  mountedWebTabIds: string[];
  mountedYoutubeTabIds: string[];
  coldSleepingTabIds: string[];
  /** Friendly non-blocking advisory when user locks exceed comfortable device RAM limits */
  lockAdvisory: string | null;
  counts: {
    foreground: number;
    audioExempt: number;
    userLocked: number;
    warmCached: number;
    coldSleep: number;
  };
}

interface TierBaseBudget {
  maxWarmWeb: number;
  maxWarmVideo: number;
  maxNativeWebViews: number;
  maxVisibleFloating: number;
  warmSleepAfterMs: number;
  appBackgroundGraceMs: number;
  recommendedMaxLocks: number;
}

const BASE_BUDGET_BY_RAM_TIER: Record<DeviceHardwareTier, TierBaseBudget> = {
  compact: {
    maxWarmWeb: 2,
    maxWarmVideo: 1,
    maxNativeWebViews: 3,
    maxVisibleFloating: 2,
    warmSleepAfterMs: 180_000, // 3 minutes
    appBackgroundGraceMs: 120_000, // 2 minutes
    recommendedMaxLocks: 2,
  },
  standard: {
    maxWarmWeb: 3,
    maxWarmVideo: 1,
    maxNativeWebViews: 4,
    maxVisibleFloating: 2,
    warmSleepAfterMs: 240_000, // 4 minutes
    appBackgroundGraceMs: 150_000, // 2.5 minutes
    recommendedMaxLocks: 3,
  },
  performance: {
    maxWarmWeb: 4,
    maxWarmVideo: 2,
    maxNativeWebViews: 5,
    maxVisibleFloating: 3,
    warmSleepAfterMs: 300_000, // 5 minutes
    appBackgroundGraceMs: 180_000, // 3 minutes
    recommendedMaxLocks: 4,
  },
  flagship: {
    maxWarmWeb: 5,
    maxWarmVideo: 2,
    maxNativeWebViews: 6,
    maxVisibleFloating: 3,
    warmSleepAfterMs: 300_000, // 5 minutes
    appBackgroundGraceMs: 180_000, // 3 minutes
    recommendedMaxLocks: 5,
  },
};

export function resolveWindowPowerBudget(params: {
  settings: CanvasStudySettings;
  isNativeAndroid?: boolean;
  hardwareTier?: DeviceHardwareTier;
  pressureLevel?: MemoryPressureLevel;
}): WindowPowerBudget {
  const {
    settings,
    hardwareTier = 'standard',
    pressureLevel = 0,
  } = params;
  const profile: CanvasWindowPowerProfile = settings.windowPowerProfile || 'adaptive';
  const base = BASE_BUDGET_BY_RAM_TIER[hardwareTier] || BASE_BUDGET_BY_RAM_TIER.standard;

  let maxWarmWeb = base.maxWarmWeb;
  let maxWarmVideo = base.maxWarmVideo;
  let maxNativeWebViews = base.maxNativeWebViews;
  let maxVisibleFloating = base.maxVisibleFloating;
  let warmSleepAfterMs = base.warmSleepAfterMs;
  let appBackgroundGraceMs = base.appBackgroundGraceMs;
  let recommendedMaxLocks = base.recommendedMaxLocks;

  if (profile === 'cool-saver') {
    // Still graceful (never 0ms instant kill on tab switch!), just tighter & cooler
    maxWarmWeb = Math.max(1, base.maxWarmWeb - 2);
    maxWarmVideo = 1;
    maxNativeWebViews = Math.max(2, base.maxNativeWebViews - 1);
    maxVisibleFloating = Math.min(2, base.maxVisibleFloating);
    warmSleepAfterMs = Math.min(120_000, Math.round(base.warmSleepAfterMs * 0.5)); // 1.5–2 min
    appBackgroundGraceMs = 60_000; // 1 min
    recommendedMaxLocks = Math.max(1, base.recommendedMaxLocks - 1);
  } else if (profile === 'high-multitask') {
    maxWarmWeb = Math.min(6, base.maxWarmWeb + 1);
    maxWarmVideo = Math.min(3, base.maxWarmVideo + 1);
    maxNativeWebViews = Math.min(6, base.maxNativeWebViews + 1);
    maxVisibleFloating = Math.min(4, base.maxVisibleFloating + 1);
    warmSleepAfterMs = base.warmSleepAfterMs + 180_000; // 6–8 min
    appBackgroundGraceMs = base.appBackgroundGraceMs + 60_000; // 3–4 min
    recommendedMaxLocks = Math.min(6, base.recommendedMaxLocks + 1);
  }

  // Honor explicit pause-background browser preference softly (keep at least 1 warm for instant flip-back)
  if (settings.browserBackgroundPolicy === 'pause-background' && profile !== 'high-multitask') {
    maxWarmWeb = Math.min(maxWarmWeb, 1);
  }

  // Dynamic Android LMKD / TrimMemory Pressure Ladder (0..3)
  if (pressureLevel === 1) {
    // Moderate pressure: halve grace & trim 1 warm slot; user-locked tabs untouched
    maxWarmWeb = Math.max(1, maxWarmWeb - 1);
    maxWarmVideo = Math.max(0, maxWarmVideo - 1);
    warmSleepAfterMs = Math.max(60_000, Math.round(warmSleepAfterMs * 0.5));
    appBackgroundGraceMs = Math.max(30_000, Math.round(appBackgroundGraceMs * 0.5));
  } else if (pressureLevel === 2) {
    // Low RAM: sleep all unlocked hidden tabs; foreground + audio + ALL user-locked stay safe
    maxWarmWeb = 0;
    maxWarmVideo = 0;
    warmSleepAfterMs = 0;
    appBackgroundGraceMs = 0;
  } else if (pressureLevel >= 3) {
    // Critical Crash Shield: zero unlocked warm tabs, tighten native cap to protect foreground
    maxWarmWeb = 0;
    maxWarmVideo = 0;
    maxNativeWebViews = Math.min(maxNativeWebViews, 3);
    warmSleepAfterMs = 0;
    appBackgroundGraceMs = 0;
  }

  return {
    profile,
    hardwareTier,
    pressureLevel,
    maxWarmWeb,
    maxWarmVideo,
    maxNativeWebViews,
    maxVisibleFloating,
    warmSleepAfterMs,
    appBackgroundGraceMs,
    recommendedMaxLocks,
  };
}

/**
 * Android OEM Multi-Window Active Floating Cap (Samsung One UI / OnePlus OxygenOS style):
 * Keeps at most `maxVisibleFloating` non-pinned floating windows visible on screen at once.
 * Excess oldest non-pinned floating windows are gently tucked into the Edge Sidebar Rail
 * (staying warm-frozen, NOT killed!) so they reopen in 1 tap with zero reload.
 */
export function enforceFloatingWindowActiveCapPure(params: {
  floatingWindows: CanvasFloatingWindow[];
  protectedTabId?: string;
  maxVisibleFloating: number;
}): CanvasFloatingWindow[] {
  const list = params.floatingWindows || [];
  const cap = Math.max(1, params.maxVisibleFloating);
  const visible = list.filter((fw) => !fw.minimized);
  if (visible.length <= cap) return list;

  const candidates = visible
    .filter((fw) => fw.tabId !== params.protectedTabId && !fw.pinnedOnTop)
    .sort((a, b) => a.zIndex - b.zIndex);

  const excessCount = visible.length - cap;
  const toMinimize = new Set(candidates.slice(0, excessCount).map((fw) => fw.tabId));
  if (toMinimize.size === 0) return list;

  return list.map((fw) => (toMinimize.has(fw.tabId) ? { ...fw, minimized: true } : fw));
}

/**
 * Computes ONLY the stage pane tab IDs physically painted on screen right now.
 */
export function computeVisibleStageTabIds(derived: OpenCanvasStageDerivation): string[] {
  const splits = derived.splitTabIds;
  if (splits.length === 0) return [];

  if (derived.soloFullTabId && splits.includes(derived.soloFullTabId)) {
    return [derived.soloFullTabId];
  }

  if (derived.liveFullView) {
    return [...splits];
  }

  if (derived.mode === 'focus' || splits.length === 1) {
    return [splits[0]];
  }

  if (derived.mode === 'split-2' && splits.length === 2) {
    if (derived.twoSplitVirtualActive) {
      const focused = splits[derived.focusTopSlot] ?? splits[0];
      return focused ? [focused] : [];
    }
    return [splits[0], splits[1]];
  }

  if (derived.mode === 'split-3' && splits.length >= 3) {
    switch (derived.split3Focus) {
      case 'bottom':
      case 'expand-2':
        return [splits[2]];
      case 'expand-0':
        return [splits[0]];
      case 'expand-1':
        return [splits[1]];
      case 'top-pair':
      default:
        return [splits[0], splits[1]];
    }
  }

  return [...splits];
}

export interface EvaluateWindowLifecycleInput {
  workspace: CanvasWorkspaceState;
  /** Whether the user is currently viewing the Canvas Study section */
  inCanvasSection?: boolean;
  /** Whether the entire browser tab / Android app is currently backgrounded/hidden */
  appBackgrounded?: boolean;
  /** Timestamp (ms) when the app entered background (for graceful brief app-switch protection) */
  appBackgroundedSinceMs?: number | null;
  /** True on native Android APK runtime */
  isNativeAndroid?: boolean;
  /** Detected device RAM tier (compact / standard / performance / flagship) */
  hardwareTier?: DeviceHardwareTier;
  /** Real-time memory pressure level (0 Normal, 1 Moderate, 2 Low, 3 Critical) */
  pressureLevel?: MemoryPressureLevel;
  /** Map of tabId -> timestamp (ms) when the tab was last actively visible/focused in this session */
  lastActiveAtMap?: Record<string, number>;
  /** Current timestamp in ms (injectable for deterministic tests) */
  nowMs?: number;
  /** Real-time playing YouTube tab IDs */
  livePlayingVideoTabIds?: Iterable<string>;
  /**
   * Android / Samsung / OnePlus Cold-Start Lazy Boot (default true):
   * Restored non-foreground windows that have NOT yet been opened in this session
   * stay Cold Dormant (`cold-sleep` — 0% CPU / 0% GPU / 0% RAM) until the user opens them.
   * Once opened and later switched away from, they enter `warm-cached` (0% CPU frozen)
   * for the adaptive 3–5 min grace window before gently deep-sleeping.
   */
  coldStartLazyBoot?: boolean;
}

// ============================================================================
// Shared Session Activity Registry (keeps Canvas UI & Persistent Layers in sync)
// ============================================================================

const sessionWindowActivityMap: Record<string, number> = {};
const sessionActivityListeners = new Set<() => void>();

export function recordWindowTabActive(tabId: string, nowMs: number = Date.now()): void {
  if (!tabId) return;
  const prev = sessionWindowActivityMap[tabId] || 0;
  // Avoid redundant notifications when touched within the same second
  sessionWindowActivityMap[tabId] = nowMs;
  if (prev === 0 || nowMs - prev >= 1000) {
    sessionActivityListeners.forEach((fn) => fn());
  }
}

export function recordWindowTabsActive(tabIds: Iterable<string>, nowMs: number = Date.now()): void {
  let changed = false;
  for (const id of tabIds) {
    if (!id) continue;
    const prev = sessionWindowActivityMap[id] || 0;
    sessionWindowActivityMap[id] = nowMs;
    if (prev === 0 || nowMs - prev >= 1000) {
      changed = true;
    }
  }
  if (changed) {
    sessionActivityListeners.forEach((fn) => fn());
  }
}

export function pruneWindowActivityRegistry(validTabIds: Set<string>): void {
  let removed = false;
  for (const key of Object.keys(sessionWindowActivityMap)) {
    if (!validTabIds.has(key)) {
      delete sessionWindowActivityMap[key];
      removed = true;
    }
  }
  if (removed) {
    sessionActivityListeners.forEach((fn) => fn());
  }
}

export function getWindowActivitySnapshot(): Record<string, number> {
  return { ...sessionWindowActivityMap };
}

export function subscribeWindowActivity(listener: () => void): () => void {
  sessionActivityListeners.add(listener);
  return () => {
    sessionActivityListeners.delete(listener);
  };
}

/**
 * Pure deterministic window lifecycle evaluator.
 * - Cold-Start Lazy Boot: untouched restored background tabs boot dormant at 0% CPU/RAM.
 * - Active Switching: recently used windows stay Warm Frozen (0% CPU/battery) for 3–5 min
 *   (scaled to device RAM) so switching back is instant.
 * - Deep Sleep: expired or excess unlocked windows release all heavy RAM cleanly.
 * - User Lock & Audio-Exempt: strictly honored across normal & moderate/low pressure.
 */
export function evaluateWindowLifecyclePlan(
  input: EvaluateWindowLifecycleInput
): WindowLifecyclePlan {
  const {
    workspace,
    inCanvasSection = true,
    appBackgrounded = false,
    appBackgroundedSinceMs = null,
    isNativeAndroid = false,
    hardwareTier = 'standard',
    pressureLevel = 0,
    lastActiveAtMap = {},
    nowMs = Date.now(),
    livePlayingVideoTabIds,
    coldStartLazyBoot = true,
  } = input;

  const settings = resolveCanvasStudySettings(workspace);
  const budget = resolveWindowPowerBudget({
    settings,
    isNativeAndroid,
    hardwareTier,
    pressureLevel,
  });
  const derived = deriveOpenCanvasStageState(workspace);

  const studyTabs = (workspace.tabs || []).filter((t) => t.kind !== 'launchpad');
  const stageAllSplitSet = new Set(derived.splitTabIds);
  const baseStageVisibleIds = computeVisibleStageTabIds(derived);
  const baseStageVisibleSet = new Set(baseStageVisibleIds);

  const baseFloatingVisibleIds = derived.floatingWindows
    .filter((fw) => !fw.minimized)
    .sort((a, b) => b.zIndex - a.zIndex)
    .map((fw) => fw.tabId);
  const baseFloatingVisibleSet = new Set(baseFloatingVisibleIds);

  const rawVisibleStageIds = inCanvasSection && !appBackgrounded ? baseStageVisibleIds : [];
  const visibleStageSet = new Set(rawVisibleStageIds);

  const visibleFloatingIds = inCanvasSection && !appBackgrounded ? baseFloatingVisibleIds : [];
  const visibleFloatingSet = new Set(visibleFloatingIds);

  const minimizedFloatingSet = new Set(
    derived.floatingWindows.filter((fw) => fw.minimized).map((fw) => fw.tabId)
  );
  const dockedSet = new Set(derived.dockedTabIds);

  const validStudyTabIdSet = new Set(studyTabs.map((t) => t.id));
  const lockedTabIds = (workspace.lockedTabIds || []).filter((id) => validStudyTabIdSet.has(id));
  const lockedSet = new Set(lockedTabIds);

  // Brief app-background grace check: switching to WhatsApp/OTP for 30s NEVER kills windows!
  const appBgElapsedMs =
    appBackgrounded && typeof appBackgroundedSinceMs === 'number' && appBackgroundedSinceMs > 0
      ? Math.max(0, nowMs - appBackgroundedSinceMs)
      : appBackgrounded
        ? 0
        : 0;
  const appBackgroundExpired =
    appBackgrounded &&
    (budget.appBackgroundGraceMs === 0 || appBgElapsedMs >= budget.appBackgroundGraceMs);

  // Playing YouTube audio protection (Android Foreground Service)
  const playingVideoTabSet = new Set<string>(
    livePlayingVideoTabIds ? Array.from(livePlayingVideoTabIds) : []
  );
  for (const tab of studyTabs) {
    if (tab.kind !== 'youtube') continue;
    const key = resolveVideoProgressKey(tab);
    const sess = workspace.videoSessions?.[key];
    if (sess?.playbackState === 'playing') {
      playingVideoTabSet.add(tab.id);
    }
  }

  const tierByTabId: Record<string, WindowLifecycleTier> = {};

  interface WarmCandidate {
    tabId: string;
    priority: number; // higher = kept warm first
    lastActiveAt: number;
  }
  const webWarmCandidates: WarmCandidate[] = [];
  const videoWarmCandidates: WarmCandidate[] = [];
  const lockedHiddenWebCandidates: WarmCandidate[] = [];

  for (const tab of studyTabs) {
    const id = tab.id;
    const isForeground = visibleStageSet.has(id) || visibleFloatingSet.has(id);

    if (isForeground) {
      tierByTabId[id] = 'foreground';
      continue;
    }

    // Playing YouTube audio/lecture is always protected (unless full OS background expired)
    if (tab.kind === 'youtube' && playingVideoTabSet.has(id) && !appBackgroundExpired) {
      tierByTabId[id] = 'audio-exempt';
      continue;
    }

    const lastActive = lastActiveAtMap[id] ?? 0;

    // Android / Samsung / OnePlus Cold-Start Lazy Boot:
    // Restored non-foreground windows that have NOT been opened yet in this session stay
    // Cold Dormant (0% CPU, 0% GPU, 0% RAM, 0% network) instead of bursting on startup!
    if (coldStartLazyBoot && lastActive <= 0) {
      tierByTabId[id] = 'cold-sleep';
      continue;
    }

    // User-Locked ("Keep Awake") tabs stay protected from inactivity timers & pressure levels 0..2!
    if (lockedSet.has(id)) {
      if (tab.kind === 'web' && pressureLevel >= 3) {
        // Under Level 3 Critical Crash Shield only, evaluate whether emergency eviction is needed
        lockedHiddenWebCandidates.push({
          tabId: id,
          priority: baseStageVisibleSet.has(id) || baseFloatingVisibleSet.has(id) ? 5 : 4,
          lastActiveAt: lastActive,
        });
      } else {
        tierByTabId[id] = 'user-locked';
      }
      continue;
    }

    // Lightweight native React panes (note, doc, a4, flashcards, etc.) are managed by CanvasFluidStage
    if (tab.kind !== 'web' && tab.kind !== 'youtube') {
      tierByTabId[id] = 'cold-sleep';
      continue;
    }

    // If whole Android app has been backgrounded beyond appBackgroundGraceMs (or pressure >= 2), sleep unlocked tabs
    if (appBackgroundExpired) {
      tierByTabId[id] = 'cold-sleep';
      continue;
    }

    // Check graceful inactivity timeout (3–5 min adaptive grace, never instant 0ms unless pressure >= 2)
    const inactiveMs = lastActive > 0 ? Math.max(0, nowMs - lastActive) : 0;
    if (budget.warmSleepAfterMs === 0 || (lastActive > 0 && inactiveMs >= budget.warmSleepAfterMs)) {
      tierByTabId[id] = 'cold-sleep';
      continue;
    }

    // Priority order for warm-frozen slots (highest priority stays warm first):
    // 4 = Active Canvas stage/floating tab when user briefly stepped into Notes/Syllabus/another app!
    // 3 = Off-screen split sibling (Expanded Mode rail or Split-3 peek)
    // 2 = Parked Bottom Dock tab
    // 1 = Minimized Floating Edge Rail window
    // 0 = Idle Top Bar tab (gracefully frozen when recently switched, evicted first if pool fills!)
    const wasActiveOnCanvas = baseStageVisibleSet.has(id) || baseFloatingVisibleSet.has(id);
    const isOffscreenStageSibling = stageAllSplitSet.has(id);
    const isDocked = dockedSet.has(id);
    const isMinimizedFloat = minimizedFloatingSet.has(id);
    const priority = wasActiveOnCanvas
      ? 4
      : isOffscreenStageSibling
        ? 3
        : isDocked
          ? 2
          : isMinimizedFloat
            ? 1
            : 0;

    const candidate: WarmCandidate = { tabId: id, priority, lastActiveAt: lastActive };
    if (tab.kind === 'web') {
      webWarmCandidates.push(candidate);
    } else if (tab.kind === 'youtube') {
      videoWarmCandidates.push(candidate);
    }
  }

  const sortCandidates = (a: WarmCandidate, b: WarmCandidate) => {
    if (b.priority !== a.priority) return b.priority - a.priority;
    return b.lastActiveAt - a.lastActiveAt;
  };

  webWarmCandidates.sort(sortCandidates);
  videoWarmCandidates.sort(sortCandidates);

  // Under Level 3 Critical Crash Shield only: keep as many hidden locked web tabs as fit safely,
  // sleeping the oldest hidden locked ones strictly as a last resort to prevent an OS crash.
  if (lockedHiddenWebCandidates.length > 0) {
    lockedHiddenWebCandidates.sort(sortCandidates);
    const fgWebNow = studyTabs.filter(
      (t) => t.kind === 'web' && tierByTabId[t.id] === 'foreground'
    ).length;
    const emergencyLockedSlots = Math.max(1, budget.maxNativeWebViews - fgWebNow);
    lockedHiddenWebCandidates.forEach((cand, idx) => {
      tierByTabId[cand.tabId] = idx < emergencyLockedSlots ? 'user-locked' : 'cold-sleep';
    });
  }

  // Enforce hard native WebView pool cap across (foreground + user-locked + warm-cached)
  const reservedWebCount = studyTabs.filter(
    (t) =>
      t.kind === 'web' &&
      (tierByTabId[t.id] === 'foreground' || tierByTabId[t.id] === 'user-locked')
  ).length;
  const remainingNativeSlots = Math.max(0, budget.maxNativeWebViews - reservedWebCount);
  const allowedWarmWeb = Math.min(budget.maxWarmWeb, remainingNativeSlots);

  webWarmCandidates.forEach((cand, idx) => {
    tierByTabId[cand.tabId] = idx < allowedWarmWeb ? 'warm-cached' : 'cold-sleep';
  });

  videoWarmCandidates.forEach((cand, idx) => {
    tierByTabId[cand.tabId] = idx < budget.maxWarmVideo ? 'warm-cached' : 'cold-sleep';
  });

  const mountedWebTabIds: string[] = [];
  const mountedYoutubeTabIds: string[] = [];
  const coldSleepingTabIds: string[] = [];
  const protectedTabIds: string[] = [];
  const counts = { foreground: 0, audioExempt: 0, userLocked: 0, warmCached: 0, coldSleep: 0 };

  for (const tab of studyTabs) {
    const tier = tierByTabId[tab.id] || 'cold-sleep';
    if (tier === 'foreground') counts.foreground += 1;
    else if (tier === 'audio-exempt') counts.audioExempt += 1;
    else if (tier === 'user-locked') counts.userLocked += 1;
    else if (tier === 'warm-cached') counts.warmCached += 1;
    else counts.coldSleep += 1;

    if (tier === 'foreground' || tier === 'audio-exempt' || tier === 'user-locked') {
      protectedTabIds.push(tab.id);
    }

    if (tier === 'cold-sleep') {
      coldSleepingTabIds.push(tab.id);
    } else if (tab.kind === 'web') {
      mountedWebTabIds.push(tab.id);
    } else if (tab.kind === 'youtube') {
      mountedYoutubeTabIds.push(tab.id);
    }
  }

  // Friendly non-blocking advisory if user locks exceed comfortable heavy-window recommendation
  const lockedHeavyCount = studyTabs.filter(
    (t) => lockedSet.has(t.id) && (t.kind === 'web' || t.kind === 'youtube')
  ).length;
  const lockAdvisory =
    lockedHeavyCount > budget.recommendedMaxLocks
      ? `${lockedHeavyCount} heavy windows are locked (recommended up to ${budget.recommendedMaxLocks} for this device). Unlock unused ones if your device feels warm.`
      : null;

  return {
    profile: budget.profile,
    hardwareTier,
    pressureLevel,
    budget,
    tierByTabId,
    visibleStageTabIds: rawVisibleStageIds,
    visibleFloatingTabIds: visibleFloatingIds,
    lockedTabIds,
    protectedTabIds,
    mountedWebTabIds,
    mountedYoutubeTabIds,
    coldSleepingTabIds,
    lockAdvisory,
    counts,
  };
}
