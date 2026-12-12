import type {
  CanvasAudioPolicy,
  CanvasBrowserBackgroundPolicy,
  CanvasBrowserClipConnectionPolicy,
  CanvasBrowserLinkOpenPolicy,
  CanvasBrowserYoutubePolicy,
  CanvasDefaultLaunchTarget,
  CanvasDockSwapPolicy,
  CanvasNarrowSplitOrientation,
  CanvasSplitPolicyMode,
  CanvasStudySettings,
  CanvasTab,
  CanvasWindowPowerProfile,
  CanvasWorkspaceState,
} from '../types/study';

export const CANVAS_SETTINGS_STORAGE_KEY = 'beliver_canvas_settings_v2';

export const DEFAULT_CANVAS_STUDY_SETTINGS: CanvasStudySettings = {
  splitMode: 'two-split-dock',
  dockSwapPolicy: 'lru',
  defaultLaunchTarget: 'auto',
  narrowSplitOrientation: 'auto',
  dockAutoHide: true,
  dockPinned: false,
  dockMaxParked: 6,
  dockHoverRevealMs: 140,
  topBarGroupDividers: true,
  topChromeAutoHide: true,
  edgeRailSide: 'right',
  videoAudioPolicy: 'pause-others',
  autoFloatPlayingVideo: true,
  browserBackgroundPolicy: 'keep-warm',
  browserYoutubePolicy: 'show-player-button',
  browserLinkOpenPolicy: 'same-tab',
  browserClipConnectionPolicy: 'auto-append-companion-note',
  idleMemorySaver: true,
  windowPowerProfile: 'adaptive',
};

function validSplitMode(v: unknown): CanvasSplitPolicyMode {
  return v === 'three-split-classic' ? 'three-split-classic' : 'two-split-dock';
}

function validSwapPolicy(v: unknown): CanvasDockSwapPolicy {
  if (v === 'active-slot' || v === 'secondary-slot' || v === 'lru') return v;
  return 'lru';
}

function validLaunchTarget(v: unknown): CanvasDefaultLaunchTarget {
  if (v === 'auto' || v === 'split' || v === 'dock' || v === 'floating') return v;
  return 'auto';
}

function validNarrowOrientation(v: unknown): CanvasNarrowSplitOrientation {
  if (v === 'side-by-side' || v === 'stacked' || v === 'auto') return v;
  return 'auto';
}

function validAudioPolicy(v: unknown): CanvasAudioPolicy {
  if (v === 'allow-all' || v === 'floating-only' || v === 'pause-others') return v;
  return 'pause-others';
}

function validBrowserBgPolicy(v: unknown): CanvasBrowserBackgroundPolicy {
  return v === 'pause-background' ? 'pause-background' : 'keep-warm';
}

function validBrowserYoutubePolicy(v: unknown): CanvasBrowserYoutubePolicy {
  if (
    v === 'show-player-button' ||
    v === 'auto-send-to-player' ||
    v === 'keep-in-browser'
  ) {
    return v;
  }
  return 'show-player-button';
}

function validBrowserLinkOpenPolicy(v: unknown): CanvasBrowserLinkOpenPolicy {
  if (
    v === 'same-tab' ||
    v === 'split-stage' ||
    v === 'bottom-dock' ||
    v === 'floating'
  ) {
    return v;
  }
  return 'same-tab';
}

function validBrowserClipConnectionPolicy(v: unknown): CanvasBrowserClipConnectionPolicy {
  return v === 'prompt-target' ? 'prompt-target' : 'auto-append-companion-note';
}

function validWindowPowerProfile(
  v: unknown,
  _legacyBgPolicy?: CanvasBrowserBackgroundPolicy
): CanvasWindowPowerProfile {
  if (v === 'adaptive' || v === 'cool-saver' || v === 'high-multitask') return v;
  if (v === 'keep-warm') return 'high-multitask';
  if (v === 'balanced') return 'adaptive';
  return 'adaptive';
}

export function sanitizeCanvasStudySettings(
  raw?: Partial<CanvasStudySettings> | null,
  fallbackWorkspace?: Partial<CanvasWorkspaceState>
): CanvasStudySettings {
  const base = DEFAULT_CANVAS_STUDY_SETTINGS;
  const maxParkedNum = Number(raw?.dockMaxParked);
  const hoverMsNum = Number(raw?.dockHoverRevealMs);

  const dockPinned = typeof raw?.dockPinned === 'boolean' ? raw.dockPinned : base.dockPinned;
  const dockAutoHide = dockPinned
    ? false
    : typeof raw?.dockAutoHide === 'boolean'
      ? raw.dockAutoHide
      : base.dockAutoHide;

  const browserBackgroundPolicy = validBrowserBgPolicy(
    raw?.browserBackgroundPolicy ?? base.browserBackgroundPolicy
  );

  return {
    splitMode: validSplitMode(raw?.splitMode ?? base.splitMode),
    dockSwapPolicy: validSwapPolicy(raw?.dockSwapPolicy ?? base.dockSwapPolicy),
    defaultLaunchTarget: validLaunchTarget(raw?.defaultLaunchTarget ?? base.defaultLaunchTarget),
    narrowSplitOrientation: validNarrowOrientation(
      raw?.narrowSplitOrientation ?? base.narrowSplitOrientation
    ),
    dockAutoHide,
    dockPinned,
    dockMaxParked: Number.isFinite(maxParkedNum)
      ? Math.min(8, Math.max(3, Math.round(maxParkedNum)))
      : base.dockMaxParked,
    dockHoverRevealMs: Number.isFinite(hoverMsNum)
      ? Math.min(350, Math.max(60, Math.round(hoverMsNum)))
      : base.dockHoverRevealMs,
    topBarGroupDividers:
      typeof raw?.topBarGroupDividers === 'boolean'
        ? raw.topBarGroupDividers
        : base.topBarGroupDividers,
    topChromeAutoHide:
      typeof raw?.topChromeAutoHide === 'boolean'
        ? raw.topChromeAutoHide
        : base.topChromeAutoHide,
    edgeRailSide:
      raw?.edgeRailSide === 'left' || raw?.edgeRailSide === 'right'
        ? raw.edgeRailSide
        : fallbackWorkspace?.openCanvasEdgeDockSide === 'left'
          ? 'left'
          : base.edgeRailSide,
    videoAudioPolicy: validAudioPolicy(
      raw?.videoAudioPolicy ?? fallbackWorkspace?.videoAudioPolicy ?? base.videoAudioPolicy
    ),
    autoFloatPlayingVideo:
      typeof raw?.autoFloatPlayingVideo === 'boolean'
        ? raw.autoFloatPlayingVideo
        : typeof fallbackWorkspace?.autoFloatPlayingVideo === 'boolean'
          ? fallbackWorkspace.autoFloatPlayingVideo
          : base.autoFloatPlayingVideo,
    browserBackgroundPolicy,
    browserYoutubePolicy: validBrowserYoutubePolicy(
      raw?.browserYoutubePolicy ?? base.browserYoutubePolicy
    ),
    browserLinkOpenPolicy: validBrowserLinkOpenPolicy(
      raw?.browserLinkOpenPolicy ?? base.browserLinkOpenPolicy
    ),
    browserClipConnectionPolicy: validBrowserClipConnectionPolicy(
      raw?.browserClipConnectionPolicy ?? base.browserClipConnectionPolicy
    ),
    idleMemorySaver:
      typeof raw?.idleMemorySaver === 'boolean' ? raw.idleMemorySaver : base.idleMemorySaver,
    windowPowerProfile: validWindowPowerProfile(raw?.windowPowerProfile, browserBackgroundPolicy),
  };
}

export function resolveCanvasStudySettings(
  state?: Partial<CanvasWorkspaceState> | null
): CanvasStudySettings {
  return sanitizeCanvasStudySettings(state?.canvasSettings, state || undefined);
}

export function loadPersistedCanvasSettings(): Partial<CanvasStudySettings> | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(CANVAS_SETTINGS_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as Partial<CanvasStudySettings>;
  } catch {
    return null;
  }
}

export function savePersistedCanvasSettings(settings: CanvasStudySettings): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(CANVAS_SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // ignore storage quota errors
  }
}

export type CanvasTabTier = 'active' | 'dock' | 'floating' | 'idle';

export interface CanvasTabTierGroup {
  tier: CanvasTabTier;
  label: string;
  tabs: CanvasTab[];
}

/**
 * Groups open Canvas tabs into clean ordered tiers for the Top Chrome Tab Bar
 * with subtle dividers: [ Active S1/S2(/S3) ] | [ Dock ] | [ Float/Rail ] | [ Idle ].
 * When groupByTier is false, returns a single ungrouped flat tier preserving tab order.
 */
export function groupCanvasTabsByTierPure(params: {
  tabs: CanvasTab[];
  splitTabIds: string[];
  dockedTabIds: string[];
  floatingTabIds: string[];
  groupByTier: boolean;
}): CanvasTabTierGroup[] {
  const studyTabs = params.tabs.filter((t) => t.kind !== 'launchpad');
  if (studyTabs.length === 0) return [];

  if (!params.groupByTier) {
    return [{ tier: 'active', label: 'Open', tabs: studyTabs }];
  }

  const splitSet = new Set(params.splitTabIds);
  const dockSet = new Set(params.dockedTabIds);
  const floatSet = new Set(params.floatingTabIds);

  const byId = new Map(studyTabs.map((t) => [t.id, t]));
  const used = new Set<string>();

  const activeTabs: CanvasTab[] = [];
  for (const id of params.splitTabIds) {
    const t = byId.get(id);
    if (t && !used.has(t.id)) {
      activeTabs.push(t);
      used.add(t.id);
    }
  }

  const dockTabs: CanvasTab[] = [];
  for (const id of params.dockedTabIds) {
    const t = byId.get(id);
    if (t && !used.has(t.id) && !splitSet.has(t.id) && !floatSet.has(t.id)) {
      dockTabs.push(t);
      used.add(t.id);
    }
  }

  const floatingTabs: CanvasTab[] = [];
  for (const id of params.floatingTabIds) {
    const t = byId.get(id);
    if (t && !used.has(t.id)) {
      floatingTabs.push(t);
      used.add(t.id);
    }
  }

  const idleTabs: CanvasTab[] = [];
  for (const t of studyTabs) {
    if (!used.has(t.id) && !splitSet.has(t.id) && !dockSet.has(t.id) && !floatSet.has(t.id)) {
      idleTabs.push(t);
      used.add(t.id);
    }
  }

  const groups: CanvasTabTierGroup[] = [];
  if (activeTabs.length > 0) groups.push({ tier: 'active', label: 'Stage', tabs: activeTabs });
  if (dockTabs.length > 0) groups.push({ tier: 'dock', label: 'Dock', tabs: dockTabs });
  if (floatingTabs.length > 0) groups.push({ tier: 'floating', label: 'Float', tabs: floatingTabs });
  if (idleTabs.length > 0) groups.push({ tier: 'idle', label: 'Idle', tabs: idleTabs });
  return groups;
}
