import type {
  CanvasFloatingWindow,
  CanvasStudySettings,
  CanvasWindowPowerProfile,
  CanvasWorkspaceState,
} from '../types/study';
import { resolveVideoProgressKey } from './canvasHelpers';
import { resolveCanvasStudySettings } from './canvasSettingsEngine';
import {
  deriveOpenCanvasStageState,
  type OpenCanvasStageDerivation,
} from './openCanvasEngine';

/**
 * BELIVER Smart Window Lifecycle Policy
 * -----------------------------------------------------------------------------
 * Synthesizes proven Android OEM memory & thermal management strategies into a
 * single deterministic 4-tier lifecycle engine:
 *
 *  1. `foreground`   — Physically visible on the active Split Stage or an open
 *                      (non-minimized) Floating Window. Full rendering & touch.
 *  2. `audio-exempt` — Android Foreground Service / Samsung "Never Sleeping":
 *                      Any YouTube lecture currently playing audio/video stays
 *                      alive even when tucked off-screen or in another section.
 *  3. `warm-cached`  — Android Cached App Freezer / OnePlus RAM Freeze:
 *                      Strict LRU warm pool for instant switching (e.g. off-screen
 *                      Expanded Mode sibling or most recent Docked tab) with ZERO
 *                      polling timers & paused WebView. Automatically demotes to
 *                      `cold-sleep` after inactivity timeout.
 *  4. `cold-sleep`   — Samsung Deep-Sleeping / Xiaomi Background Killer / Chrome
 *                      Memory Saver: Completely unmounts iframe, YT.Player, hardware
 *                      MediaCodec decoder, and native Android Chromium WebView
 *                      (0 RAM / 0 CPU / 0 GPU). Preserves URL, inner tabs, zoom,
 *                      scroll position, and video timestamp in state so reopening
 *                      resumes the exact last known task seamlessly.
 */
export type WindowLifecycleTier =
  | 'foreground'
  | 'audio-exempt'
  | 'warm-cached'
  | 'cold-sleep';

export interface WindowPowerBudget {
  profile: CanvasWindowPowerProfile;
  /** Max hidden web/drive hosts kept frozen in warm cache (0 = immediate cold sleep) */
  maxWarmWeb: number;
  /** Max hidden paused YouTube players kept warm (0 = immediate cold sleep when paused) */
  maxWarmVideo: number;
  /** Hard cap on live native Android Chromium WebViews (visible + warm combined) */
  maxNativeWebViews: number;
  /** Max simultaneous un-minimized non-pinned floating windows (older ones auto-dock to Edge Rail) */
  maxVisibleFloating: number;
  /** After this many ms hidden, warm-cached tabs automatically demote to cold-sleep */
  warmSleepAfterMs: number;
  /** Idle top-bar tabs always cold-sleep immediately */
  immediateIdleSleep: boolean;
}

export interface WindowLifecyclePlan {
  profile: CanvasWindowPowerProfile;
  budget: WindowPowerBudget;
  tierByTabId: Record<string, WindowLifecycleTier>;
  visibleStageTabIds: string[];
  visibleFloatingTabIds: string[];
  mountedWebTabIds: string[];
  mountedYoutubeTabIds: string[];
  coldSleepingTabIds: string[];
  counts: {
    foreground: number;
    audioExempt: number;
    warmCached: number;
    coldSleep: number;
  };
}

export function resolveWindowPowerBudget(params: {
  settings: CanvasStudySettings;
  isNativeAndroid?: boolean;
}): WindowPowerBudget {
  const { settings, isNativeAndroid = false } = params;
  const profile: CanvasWindowPowerProfile = settings.windowPowerProfile || 'balanced';

  if (profile === 'cool-saver') {
    return {
      profile: 'cool-saver',
      maxWarmWeb: 0,
      maxWarmVideo: 0,
      maxNativeWebViews: 2,
      maxVisibleFloating: 1,
      warmSleepAfterMs: 0,
      immediateIdleSleep: true,
    };
  }

  if (profile === 'keep-warm') {
    return {
      profile: 'keep-warm',
      maxWarmWeb: isNativeAndroid ? 1 : 2,
      maxWarmVideo: isNativeAndroid ? 0 : 1,
      maxNativeWebViews: isNativeAndroid ? 3 : 4,
      maxVisibleFloating: 3,
      warmSleepAfterMs: 180_000, // 3 minutes
      immediateIdleSleep: settings.idleMemorySaver,
    };
  }

  // Default: 'balanced' — Smart Freeze (Samsung + Android Freezer + Chrome Memory Saver)
  // On Android tablets, keep paused hidden videos at 0 (saves MediaCodec hardware slots!)
  // and at most 1 warm web tab if browserBackgroundPolicy isn't pause-background.
  const pauseBg = settings.browserBackgroundPolicy === 'pause-background';
  return {
    profile: 'balanced',
    maxWarmWeb: pauseBg ? 0 : 1,
    maxWarmVideo: 0,
    maxNativeWebViews: pauseBg ? 2 : 3,
    maxVisibleFloating: 2,
    warmSleepAfterMs: 60_000, // 60 seconds
    immediateIdleSleep: true,
  };
}

/**
 * Android OEM Multi-Window Active Floating Cap (Samsung One UI / OnePlus OxygenOS style):
 * Keeps at most `maxVisibleFloating` non-pinned floating windows visible on screen at once.
 * Any older excess floating window is automatically tucked (minimized) into the Edge Sidebar Rail
 * so it enters sleep cleanly without losing state and can be reopened in 1 tap.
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

  // Candidates eligible to auto-minimize: visible, NOT the newly activated tab, and NOT pinnedOnTop
  const candidates = visible
    .filter((fw) => fw.tabId !== params.protectedTabId && !fw.pinnedOnTop)
    .sort((a, b) => a.zIndex - b.zIndex);

  const excessCount = visible.length - cap;
  const toMinimize = new Set(candidates.slice(0, excessCount).map((fw) => fw.tabId));
  if (toMinimize.size === 0) return list;

  return list.map((fw) => (toMinimize.has(fw.tabId) ? { ...fw, minimized: true } : fw));
}

/**
 * Accurately determines ONLY the stage pane tab IDs that are physically painted on screen right now.
 * Off-screen peeked siblings (Expanded Mode rail, Split-3 hidden bottom/top peek, Solo-Full hidden panes)
 * are NOT foreground so they can safely enter warm-cached or cold-sleep!
 */
export function computeVisibleStageTabIds(derived: OpenCanvasStageDerivation): string[] {
  const splits = derived.splitTabIds;
  if (splits.length === 0) return [];

  // Solo Full-Screen shows only the solo pane
  if (derived.soloFullTabId && splits.includes(derived.soloFullTabId)) {
    return [derived.soloFullTabId];
  }

  // Live Full View shows all active split panes side-by-side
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
  /** Whether the user is currently viewing the Canvas Study section (false when in Brief/Notes/etc.) */
  inCanvasSection?: boolean;
  /** Whether the entire browser tab / Android app is currently backgrounded/hidden */
  appBackgrounded?: boolean;
  /** True on native Android APK runtime (stricter WebView & MediaCodec caps) */
  isNativeAndroid?: boolean;
  /** Optional map of tabId -> timestamp (ms) when the tab was last actively visible/focused */
  lastActiveAtMap?: Record<string, number>;
  /** Current timestamp in ms (injectable for deterministic tests) */
  nowMs?: number;
  /** Live playing YouTube tab IDs (optional real-time override in addition to persisted videoSessions) */
  livePlayingVideoTabIds?: Iterable<string>;
}

/**
 * Pure deterministic window lifecycle evaluator.
 * Decides for every open tab in Canvas Study whether it runs in `foreground`,
 * stays alive as `audio-exempt`, rests frozen in `warm-cached`, or unmounts cleanly
 * into zero-resource `cold-sleep`.
 */
export function evaluateWindowLifecyclePlan(
  input: EvaluateWindowLifecycleInput
): WindowLifecyclePlan {
  const {
    workspace,
    inCanvasSection = true,
    appBackgrounded = false,
    isNativeAndroid = false,
    lastActiveAtMap = {},
    nowMs = Date.now(),
    livePlayingVideoTabIds,
  } = input;

  const settings = resolveCanvasStudySettings(workspace);
  const budget = resolveWindowPowerBudget({ settings, isNativeAndroid });
  const derived = deriveOpenCanvasStageState(workspace);

  const studyTabs = (workspace.tabs || []).filter((t) => t.kind !== 'launchpad');
  const stageAllSplitSet = new Set(derived.splitTabIds);
  const rawVisibleStageIds = inCanvasSection && !appBackgrounded
    ? computeVisibleStageTabIds(derived)
    : [];
  const visibleStageSet = new Set(rawVisibleStageIds);

  const visibleFloatingIds =
    inCanvasSection && !appBackgrounded
      ? derived.floatingWindows
          .filter((fw) => !fw.minimized)
          .sort((a, b) => b.zIndex - a.zIndex)
          .map((fw) => fw.tabId)
      : [];
  const visibleFloatingSet = new Set(visibleFloatingIds);

  const minimizedFloatingSet = new Set(
    derived.floatingWindows.filter((fw) => fw.minimized).map((fw) => fw.tabId)
  );
  const dockedSet = new Set(derived.dockedTabIds);

  // Identify playing YouTube tabs (Android Foreground Service / Audio Exempt protection)
  const playingVideoTabSet = new Set<string>(livePlayingVideoTabIds ? Array.from(livePlayingVideoTabIds) : []);
  for (const tab of studyTabs) {
    if (tab.kind !== 'youtube') continue;
    const key = resolveVideoProgressKey(tab);
    const sess = workspace.videoSessions?.[key];
    if (sess?.playbackState === 'playing') {
      playingVideoTabSet.add(tab.id);
    }
  }

  const tierByTabId: Record<string, WindowLifecycleTier> = {};

  // Warm-cache candidates partitioned by heavy resource class (web vs youtube)
  interface WarmCandidate {
    tabId: string;
    priority: number; // higher = kept warm first
    lastActiveAt: number;
  }
  const webWarmCandidates: WarmCandidate[] = [];
  const videoWarmCandidates: WarmCandidate[] = [];

  for (const tab of studyTabs) {
    const id = tab.id;
    const isForeground = visibleStageSet.has(id) || visibleFloatingSet.has(id);

    if (isForeground) {
      tierByTabId[id] = 'foreground';
      continue;
    }

    // Playing YouTube audio/lecture MUST NEVER be cut off (even across sections or off-screen!)
    if (tab.kind === 'youtube' && playingVideoTabSet.has(id) && !appBackgrounded) {
      tierByTabId[id] = 'audio-exempt';
      continue;
    }

    // When the whole app is backgrounded by Android OS, everything non-foreground sleeps cleanly
    if (appBackgrounded) {
      tierByTabId[id] = 'cold-sleep';
      continue;
    }

    const isOffscreenStageSibling = stageAllSplitSet.has(id);
    const isDocked = dockedSet.has(id);
    const isMinimizedFloat = minimizedFloatingSet.has(id);
    const isIdleTopBar = !isOffscreenStageSibling && !isDocked && !isMinimizedFloat;

    // Idle Top Bar tabs ALWAYS go straight to zero-resource cold-sleep!
    if (isIdleTopBar && budget.immediateIdleSleep) {
      tierByTabId[id] = 'cold-sleep';
      continue;
    }

    // Lightweight native React panes (note, doc, a4, flashcards, etc.) are already unmounted
    // by CanvasFluidStage when not visible, so classify them cleanly as cold-sleep when hidden.
    if (tab.kind !== 'web' && tab.kind !== 'youtube') {
      tierByTabId[id] = 'cold-sleep';
      continue;
    }

    // Check warm inactivity timeout (Android Cached Freezer -> Deep Sleep transition)
    const lastActive = lastActiveAtMap[id] ?? 0;
    const inactiveMs = lastActive > 0 ? Math.max(0, nowMs - lastActive) : 0;
    if (budget.warmSleepAfterMs === 0 || (lastActive > 0 && inactiveMs >= budget.warmSleepAfterMs)) {
      tierByTabId[id] = 'cold-sleep';
      continue;
    }

    // Priority order for scarce warm slots:
    // 3 = off-screen stage sibling (e.g. Expanded Mode rail or Split-3 peek — user flips back often!)
    // 2 = parked Bottom Dock tab
    // 1 = minimized floating edge-rail window
    // 0 = idle (only reachable when immediateIdleSleep is false)
    const priority = isOffscreenStageSibling ? 3 : isDocked ? 2 : isMinimizedFloat ? 1 : 0;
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

  // Enforce hard native WebView budget: never allow (foreground web + warm web) > maxNativeWebViews
  const foregroundWebCount = studyTabs.filter(
    (t) => t.kind === 'web' && tierByTabId[t.id] === 'foreground'
  ).length;
  const remainingNativeSlots = Math.max(0, budget.maxNativeWebViews - foregroundWebCount);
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
  const counts = { foreground: 0, audioExempt: 0, warmCached: 0, coldSleep: 0 };

  for (const tab of studyTabs) {
    const tier = tierByTabId[tab.id] || 'cold-sleep';
    if (tier === 'foreground') counts.foreground += 1;
    else if (tier === 'audio-exempt') counts.audioExempt += 1;
    else if (tier === 'warm-cached') counts.warmCached += 1;
    else counts.coldSleep += 1;

    if (tier === 'cold-sleep') {
      coldSleepingTabIds.push(tab.id);
    } else if (tab.kind === 'web') {
      mountedWebTabIds.push(tab.id);
    } else if (tab.kind === 'youtube') {
      mountedYoutubeTabIds.push(tab.id);
    }
  }

  return {
    profile: budget.profile,
    budget,
    tierByTabId,
    visibleStageTabIds: rawVisibleStageIds,
    visibleFloatingTabIds: visibleFloatingIds,
    mountedWebTabIds,
    mountedYoutubeTabIds,
    coldSleepingTabIds,
    counts,
  };
}
