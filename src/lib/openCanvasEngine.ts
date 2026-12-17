import type {
  CanvasFloatingWindow,
  CanvasSavedWorkspacePreset,
  CanvasSplitNode,
  CanvasStudySettings,
  CanvasTab,
  CanvasTabKind,
  CanvasWorkspaceState,
} from '../types/study';
import {
  collectSplitLeaves,
  createSplitLeaf,
  migrateCanvasWorkspaceV2ToV3,
  pushFluidHistory,
  syncFluidState,
} from './canvasFluidEngine';
import {
  resolveCanvasStudySettings,
  sanitizeCanvasStudySettings,
} from './canvasSettingsEngine';
import { clampFloatingRect, type WorkspaceBounds } from './canvasWindowManager';

export const MAX_OPEN_CANVAS_SPLITS = 3;
export const OPEN_CANVAS_PEEK_BAR_H = 44;
export const MIN_SPLIT_RATIO = 25;
export const MAX_SPLIT_RATIO = 75;
export const SPLIT_OVERSHOOT_LOW = 14;
export const SPLIT_OVERSHOOT_HIGH = 86;

export type SplitDragEdgeState =
  | 'normal'
  | 'limit-min'
  | 'limit-max'
  | 'overshoot-expand-right'
  | 'overshoot-expand-left';

export function resolveSplitDividerDragPure(rawPct: number): {
  clampedRatio: number;
  edgeState: SplitDragEdgeState;
} {
  const safeRaw = Number.isFinite(rawPct) ? rawPct : 50;
  if (safeRaw <= SPLIT_OVERSHOOT_LOW) {
    return { clampedRatio: MIN_SPLIT_RATIO, edgeState: 'overshoot-expand-right' };
  }
  if (safeRaw <= MIN_SPLIT_RATIO) {
    return { clampedRatio: MIN_SPLIT_RATIO, edgeState: 'limit-min' };
  }
  if (safeRaw >= SPLIT_OVERSHOOT_HIGH) {
    return { clampedRatio: MAX_SPLIT_RATIO, edgeState: 'overshoot-expand-left' };
  }
  if (safeRaw >= MAX_SPLIT_RATIO) {
    return { clampedRatio: MAX_SPLIT_RATIO, edgeState: 'limit-max' };
  }
  return {
    clampedRatio: Math.round(safeRaw * 10) / 10,
    edgeState: 'normal',
  };
}

export type OpenCanvasMode = 'empty' | 'focus' | 'split-2' | 'split-3';
export type Split3FocusMode = 'top-pair' | 'bottom' | 'expand-0' | 'expand-1' | 'expand-2';

export interface OpenCanvasTrackGeometry {
  paneW: number;
  gap: number;
  peek: number;
  trackWidth: number;
  trackX: number;
  dividerCenterX: number;
}

export interface OpenCanvasStageDerivation {
  mode: OpenCanvasMode;
  splitTabIds: string[];
  dockedTabIds: string[];
  maxSplitSlots: 2 | 3;
  settings: CanvasStudySettings;
  narrowStackedSplit: boolean;
  twoSplitVirtualActive: boolean;
  focusTopSlot: 0 | 1;
  split3Focus: Split3FocusMode;
  topRowRatio: number;
  splitRatio2: number;
  soloFullTabId: string | null;
  liveFullView: boolean;
  edgeDockSide: 'left' | 'right';
  floatingWindows: CanvasFloatingWindow[];
  trackGeometry: OpenCanvasTrackGeometry;
}

export function resolveMaxSplitSlots(state: Partial<CanvasWorkspaceState>): 2 | 3 {
  const settings = resolveCanvasStudySettings(state);
  return settings.splitMode === 'three-split-classic' ? 3 : 2;
}

/**
 * Extracts ordered unique split tab IDs (strictly capped at active splitMode cap: 2 or 3, excluding floating tabs).
 */
export function extractOrderedSplitTabIds(state: CanvasWorkspaceState): string[] {
  const validTabIds = new Set(state.tabs.filter((t) => t.kind !== 'launchpad').map((t) => t.id));
  const floatingIds = new Set((state.floatingWindows || []).map((f) => f.tabId));
  const maxSlots = resolveMaxSplitSlots(state);

  const ordered: string[] = [];
  const pushUnique = (id: string | null | undefined) => {
    if (!id || !validTabIds.has(id) || floatingIds.has(id) || ordered.includes(id)) return;
    ordered.push(id);
  };

  if (state.splitTree) {
    for (const leaf of collectSplitLeaves(state.splitTree)) {
      pushUnique(leaf.tabId);
    }
  }
  for (const id of state.paneTabIds || []) {
    pushUnique(id);
  }
  for (const ext of state.extendedWindows || []) {
    pushUnique(ext.tabId);
  }

  return ordered.slice(0, maxSlots);
}

/**
 * Extracts ordered unique Bottom Dock tab IDs (strictly parked screens only:
 * never duplicates active Split panes, Floating windows, or launchpad).
 */
export function extractOrderedDockedTabIds(state: CanvasWorkspaceState): string[] {
  const settings = resolveCanvasStudySettings(state);
  const validTabIds = new Set(state.tabs.filter((t) => t.kind !== 'launchpad').map((t) => t.id));
  const splitSet = new Set(extractOrderedSplitTabIds(state));
  const floatingSet = new Set((state.floatingWindows || []).map((f) => f.tabId));

  const ordered: string[] = [];
  for (const id of state.dockedTabIds || []) {
    if (
      id &&
      validTabIds.has(id) &&
      !splitSet.has(id) &&
      !floatingSet.has(id) &&
      !ordered.includes(id)
    ) {
      ordered.push(id);
    }
    if (ordered.length >= settings.dockMaxParked) break;
  }
  return ordered;
}

/**
 * Builds a clean canonical splitTree + paneTabIds from ordered split IDs (0..3).
 */
export function buildCanonicalSplitTree(
  splitIds: string[],
  splitRatio2 = 50,
  topRowRatio = 60
): CanvasSplitNode {
  const safeIds = splitIds.slice(0, MAX_OPEN_CANVAS_SPLITS);
  if (safeIds.length === 0) {
    return createSplitLeaf(null, 'leaf-0');
  }
  if (safeIds.length === 1) {
    return createSplitLeaf(safeIds[0], 'leaf-0');
  }
  const r2 = Math.min(MAX_SPLIT_RATIO, Math.max(MIN_SPLIT_RATIO, Math.round(splitRatio2 * 10) / 10));
  if (safeIds.length === 2) {
    return {
      id: 'branch-oc-2',
      type: 'branch',
      direction: 'row',
      ratio: r2,
      children: [
        createSplitLeaf(safeIds[0], 'leaf-0'),
        createSplitLeaf(safeIds[1], 'leaf-1'),
      ],
    };
  }
  const rTop = Math.min(76, Math.max(24, Math.round(topRowRatio * 10) / 10));
  return {
    id: 'branch-oc-root',
    type: 'branch',
    direction: 'col',
    ratio: rTop,
    children: [
      {
        id: 'branch-oc-top',
        type: 'branch',
        direction: 'row',
        ratio: r2,
        children: [
          createSplitLeaf(safeIds[0], 'leaf-0'),
          createSplitLeaf(safeIds[1], 'leaf-1'),
        ],
      },
      createSplitLeaf(safeIds[2], 'leaf-2'),
    ],
  };
}

function sanitizeSplit3Focus(val: unknown): Split3FocusMode {
  if (
    val === 'top-pair' ||
    val === 'bottom' ||
    val === 'expand-0' ||
    val === 'expand-1' ||
    val === 'expand-2'
  ) {
    return val;
  }
  return 'top-pair';
}

export function applySplitOrderToWorkspace(
  state: CanvasWorkspaceState,
  nextSplitIds: string[],
  opts?: {
    splitRatio2?: number;
    topRowRatio?: number;
    focusSlot?: 0 | 1;
    activeSlot?: 0 | 1 | 2;
    virtual2?: boolean;
    split3Focus?: Split3FocusMode;
    soloFullTabId?: string | null;
    liveFullView?: boolean;
    dockedTabIds?: string[];
  }
): CanvasWorkspaceState {
  const settings = resolveCanvasStudySettings(state);
  const maxSlots = settings.splitMode === 'three-split-classic' ? 3 : 2;
  const validTabIds = new Set(state.tabs.filter((t) => t.kind !== 'launchpad').map((t) => t.id));
  const floatingSet = new Set((state.floatingWindows || []).map((f) => f.tabId));
  const cleanIds: string[] = [];
  for (const id of nextSplitIds) {
    if (id && validTabIds.has(id) && !floatingSet.has(id) && !cleanIds.includes(id)) {
      cleanIds.push(id);
    }
    if (cleanIds.length >= maxSlots) break;
  }

  const splitSet = new Set(cleanIds);
  const rawDocked = opts?.dockedTabIds !== undefined ? opts.dockedTabIds : state.dockedTabIds || [];
  const cleanDocked: string[] = [];
  for (const id of rawDocked) {
    if (
      id &&
      validTabIds.has(id) &&
      !splitSet.has(id) &&
      !floatingSet.has(id) &&
      !cleanDocked.includes(id)
    ) {
      cleanDocked.push(id);
    }
    if (cleanDocked.length >= settings.dockMaxParked) break;
  }

  const ratio2 = Math.min(
    MAX_SPLIT_RATIO,
    Math.max(MIN_SPLIT_RATIO, opts?.splitRatio2 ?? state.splitRatio ?? 50)
  );
  const topRatio = Math.min(76, Math.max(24, opts?.topRowRatio ?? state.openCanvasTopRowRatio ?? 60));
  const nextTree = buildCanonicalSplitTree(cleanIds, ratio2, topRatio);

  const activeSlot = Math.min(Math.max(0, opts?.activeSlot ?? 0), Math.max(0, cleanIds.length - 1)) as 0 | 1 | 2;
  const activeLeafId = cleanIds.length > 0 ? `leaf-${activeSlot}` : 'leaf-0';
  const focusTopSlot: 0 | 1 =
    cleanIds.length < 2
      ? 0
      : opts?.focusSlot !== undefined
        ? opts.focusSlot
        : activeSlot === 1
          ? 1
          : state.openCanvasFocusSlot === 1
            ? 1
            : 0;

  const split3Focus: Split3FocusMode =
    cleanIds.length < 3
      ? 'top-pair'
      : opts?.split3Focus !== undefined
        ? opts.split3Focus
        : sanitizeSplit3Focus(state.openCanvasSplit3Focus);

  const rawSolo =
    opts?.soloFullTabId !== undefined ? opts.soloFullTabId : state.openCanvasSoloFullTabId;
  const soloFullTabId = rawSolo && cleanIds.includes(rawSolo) && cleanIds.length >= 2 ? rawSolo : null;

  const rawLiveFull =
    opts?.liveFullView !== undefined ? opts.liveFullView : Boolean(state.openCanvasLiveFullView);
  const liveFullView = cleanIds.length >= 2 ? rawLiveFull : false;

  return syncFluidState({
    ...state,
    splitTree: nextTree,
    activeSplitLeafId: activeLeafId,
    activePaneIndex: activeSlot,
    splitRatio: ratio2,
    secondarySplitRatio: topRatio,
    openCanvasTopRowRatio: topRatio,
    openCanvasFocusSlot: focusTopSlot,
    openCanvasSplit3Focus: split3Focus,
    openCanvasSoloFullTabId: soloFullTabId,
    openCanvasLiveFullView: liveFullView,
    openCanvasVirtual2: opts?.virtual2 ?? (cleanIds.length === 2 ? Boolean(state.openCanvasVirtual2) : false),
    presentationMode: cleanIds.length >= 2 ? 'split' : 'focus',
    paneTabIds: [cleanIds[0] || null, cleanIds[1] || null, cleanIds[2] || null, null],
    layoutMode:
      cleanIds.length >= 3 ? 'triple' : cleanIds.length === 2 ? 'dual-v' : 'single',
    dockedTabIds: cleanDocked,
    canvasSettings: settings,
    extendedWindows: [],
    supportingTabIds: [],
    expandedNodeId: null,
  });
}

export function computeOpenCanvasTrackGeometry(
  bounds: WorkspaceBounds,
  focusedSlot: 0 | 1
): OpenCanvasTrackGeometry {
  const safeW = Math.max(300, Math.round(bounds.width || 1000));
  const gap = safeW < 540 ? 8 : 10;
  const peek = Math.min(108, Math.max(52, Math.round(safeW * 0.12)));
  const paneW = Math.max(220, safeW - peek - gap);
  const trackWidth = paneW * 2 + gap;
  const trackX = focusedSlot === 0 ? 0 : -(paneW + gap);
  return {
    paneW,
    gap,
    peek,
    trackWidth,
    trackX,
    dividerCenterX: paneW + gap / 2,
  };
}

export function deriveOpenCanvasStageState(
  state: CanvasWorkspaceState,
  bounds: WorkspaceBounds = { width: 1100, height: 680 }
): OpenCanvasStageDerivation {
  const settings = resolveCanvasStudySettings(state);
  const maxSplitSlots: 2 | 3 = settings.splitMode === 'three-split-classic' ? 3 : 2;
  const splitTabIds = extractOrderedSplitTabIds(state);
  const dockedTabIds = extractOrderedDockedTabIds(state);
  const floatingWindows = (state.floatingWindows || []).filter((fw) =>
    state.tabs.some((t) => t.id === fw.tabId)
  );
  const mode: OpenCanvasMode =
    splitTabIds.length === 0
      ? 'empty'
      : splitTabIds.length === 1
        ? 'focus'
        : splitTabIds.length === 2
          ? 'split-2'
          : 'split-3';

  const narrowStackedSplit =
    mode === 'split-2' &&
    (settings.narrowSplitOrientation === 'stacked' ||
      (settings.narrowSplitOrientation === 'auto' && bounds.width > 0 && bounds.width < 520));

  // Only auto-default to virtual mode on ultra-narrow screens if the user explicitly chose side-by-side
  const autoNarrowVirtual =
    !narrowStackedSplit &&
    state.openCanvasVirtual2 === undefined &&
    bounds.width > 0 &&
    bounds.width < 420;
  const twoSplitVirtualActive =
    mode === 'split-2' &&
    (Boolean(state.openCanvasVirtual2) || autoNarrowVirtual);

  const focusTopSlot: 0 | 1 =
    splitTabIds.length < 2
      ? 0
      : state.openCanvasFocusSlot === 1
        ? 1
        : 0;

  const split3Focus: Split3FocusMode =
    mode === 'split-3' ? sanitizeSplit3Focus(state.openCanvasSplit3Focus) : 'top-pair';

  const splitRatio2 = Math.min(
    MAX_SPLIT_RATIO,
    Math.max(MIN_SPLIT_RATIO, state.splitRatio ?? 50)
  );
  const topRowRatio = Math.min(76, Math.max(24, state.openCanvasTopRowRatio ?? 60));

  const soloFullTabId =
    state.openCanvasSoloFullTabId &&
    splitTabIds.includes(state.openCanvasSoloFullTabId) &&
    splitTabIds.length >= 2
      ? state.openCanvasSoloFullTabId
      : null;

  const liveFullView = splitTabIds.length >= 2 && Boolean(state.openCanvasLiveFullView);
  const edgeDockSide = settings.edgeRailSide;

  return {
    mode,
    splitTabIds,
    dockedTabIds,
    maxSplitSlots,
    settings,
    narrowStackedSplit,
    twoSplitVirtualActive,
    focusTopSlot,
    split3Focus,
    topRowRatio,
    splitRatio2,
    soloFullTabId,
    liveFullView,
    edgeDockSide,
    floatingWindows,
    trackGeometry: computeOpenCanvasTrackGeometry(bounds, focusTopSlot),
  };
}

function resolveDockSwapTargetSlot(
  state: CanvasWorkspaceState,
  splitCount: number,
  explicitSlot?: 0 | 1 | 2
): 0 | 1 | 2 {
  if (explicitSlot !== undefined && explicitSlot < splitCount) {
    return explicitSlot;
  }
  const settings = resolveCanvasStudySettings(state);
  const activeIdx = Math.min(Math.max(0, state.activePaneIndex ?? 0), Math.max(0, splitCount - 1));
  if (settings.dockSwapPolicy === 'active-slot') {
    return activeIdx as 0 | 1 | 2;
  }
  if (settings.dockSwapPolicy === 'secondary-slot') {
    return (splitCount >= 2 ? 1 : 0) as 0 | 1 | 2;
  }
  // 'lru': swap into the non-active split slot so the active study screen stays anchored
  if (splitCount === 2) {
    return (activeIdx === 0 ? 1 : 0) as 0 | 1;
  }
  if (splitCount >= 3) {
    return (activeIdx === 2 ? 1 : 2) as 0 | 1 | 2;
  }
  return 0;
}

/**
 * Parks any tab cleanly into the Bottom Hovering Dock (warm/parked tier).
 * Removes it from active Split / Floating / Idle without closing the tab.
 * If dock capacity (dockMaxParked) is exceeded, the oldest parked tab demotes gracefully to Idle in Top Bar.
 */
export function parkTabToBottomDockPure(
  prev: CanvasWorkspaceState,
  tabId: string,
  opts?: { insertAtIndex?: number }
): { nextState: CanvasWorkspaceState; demotedToIdleTitle?: string } {
  const migrated = prev.splitTree ? prev : migrateCanvasWorkspaceV2ToV3(prev);
  const tab = migrated.tabs.find((t) => t.id === tabId && t.kind !== 'launchpad');
  if (!tab) return { nextState: migrated };

  const settings = resolveCanvasStudySettings(migrated);
  const nextSplits = extractOrderedSplitTabIds(migrated).filter((id) => id !== tabId);
  const nextFloats = (migrated.floatingWindows || []).filter((f) => f.tabId !== tabId);
  const currentDocked = extractOrderedDockedTabIds(migrated).filter((id) => id !== tabId);
  const nextHibernated = new Set((migrated.hibernatedTabIds || []).filter((id) => id !== tabId));

  const nextDocked = [...currentDocked];
  if (opts?.insertAtIndex !== undefined && opts.insertAtIndex >= 0 && opts.insertAtIndex <= nextDocked.length) {
    nextDocked.splice(opts.insertAtIndex, 0, tabId);
  } else {
    nextDocked.push(tabId);
  }

  let demotedToIdleTitle: string | undefined;
  while (nextDocked.length > settings.dockMaxParked) {
    const oldestId = nextDocked.shift();
    if (oldestId && oldestId !== tabId) {
      nextHibernated.add(oldestId);
      const oldTab = migrated.tabs.find((t) => t.id === oldestId);
      if (oldTab) demotedToIdleTitle = oldTab.title;
    }
  }

  return {
    demotedToIdleTitle,
    nextState: pushFluidHistory(
      migrated,
      applySplitOrderToWorkspace(
        {
          ...migrated,
          floatingWindows: nextFloats,
          hibernatedTabIds: Array.from(nextHibernated),
        },
        nextSplits,
        {
          dockedTabIds: nextDocked,
          virtual2: nextSplits.length === 2 ? migrated.openCanvasVirtual2 : false,
          split3Focus: 'top-pair',
          soloFullTabId:
            migrated.openCanvasSoloFullTabId === tabId ? null : migrated.openCanvasSoloFullTabId,
        }
      )
    ),
  };
}

/**
 * Dismisses a parked screen from the Bottom Dock -> moves it to Idle in the Top Tab Bar.
 * INVARIANT: NEVER permanently closes/removes the tab from Canvas Study!
 */
export function dismissDockedTabToIdlePure(
  prev: CanvasWorkspaceState,
  tabId: string
): CanvasWorkspaceState {
  const migrated = prev.splitTree ? prev : migrateCanvasWorkspaceV2ToV3(prev);
  const currentDocked = extractOrderedDockedTabIds(migrated);
  if (!currentDocked.includes(tabId)) return migrated;

  const nextDocked = currentDocked.filter((id) => id !== tabId);
  const nextHibernated = new Set(migrated.hibernatedTabIds || []);
  nextHibernated.add(tabId);

  return pushFluidHistory(migrated, {
    ...migrated,
    dockedTabIds: nextDocked,
    hibernatedTabIds: Array.from(nextHibernated),
  });
}

/**
 * Moves all currently parked Bottom Dock screens into Idle in the Top Tab Bar.
 * INVARIANT: NEVER permanently closes any tab!
 */
export function clearAllDockedTabsToIdlePure(prev: CanvasWorkspaceState): CanvasWorkspaceState {
  const migrated = prev.splitTree ? prev : migrateCanvasWorkspaceV2ToV3(prev);
  const currentDocked = extractOrderedDockedTabIds(migrated);
  if (currentDocked.length === 0) return migrated;

  const nextHibernated = new Set(migrated.hibernatedTabIds || []);
  for (const id of currentDocked) {
    nextHibernated.add(id);
  }

  return pushFluidHistory(migrated, {
    ...migrated,
    dockedTabIds: [],
    hibernatedTabIds: Array.from(nextHibernated),
  });
}

/**
 * Swaps a parked Bottom Dock screen onto the Split Stage in 1 tap or drag-drop.
 * - If Split Stage has room (< maxSplitSlots), places it on stage without displacing.
 * - If Split Stage is full, swaps with targetSlot (or dockSwapPolicy) and parks the displaced
 *   stage pane right back into the Bottom Dock at the same slot index.
 */
export function swapDockedTabToStagePure(
  prev: CanvasWorkspaceState,
  dockedTabId: string,
  opts?: { targetSlot?: 0 | 1 | 2 }
): { nextState: CanvasWorkspaceState; displacedToDockTitle?: string } {
  const migrated = prev.splitTree ? prev : migrateCanvasWorkspaceV2ToV3(prev);
  const tab = migrated.tabs.find((t) => t.id === dockedTabId && t.kind !== 'launchpad');
  if (!tab) return { nextState: migrated };

  const settings = resolveCanvasStudySettings(migrated);
  const maxSlots = resolveMaxSplitSlots(migrated);
  const currentSplits = extractOrderedSplitTabIds(migrated);
  const currentDocked = extractOrderedDockedTabIds(migrated);
  const dockIndex = currentDocked.indexOf(dockedTabId);
  const nextDocked = currentDocked.filter((id) => id !== dockedTabId);
  const nextHibernated = (migrated.hibernatedTabIds || []).filter((id) => id !== dockedTabId);
  const nextFloats = (migrated.floatingWindows || []).filter((f) => f.tabId !== dockedTabId);

  if (currentSplits.includes(dockedTabId)) {
    const idx = currentSplits.indexOf(dockedTabId) as 0 | 1 | 2;
    return {
      nextState: focusOpenCanvasSlotPure({ ...migrated, dockedTabIds: nextDocked }, idx),
    };
  }

  const nextSplits = [...currentSplits];
  let displacedToDockTitle: string | undefined;

  if (nextSplits.length < maxSlots) {
    if (opts?.targetSlot !== undefined && opts.targetSlot <= nextSplits.length) {
      nextSplits.splice(opts.targetSlot, 0, dockedTabId);
    } else {
      nextSplits.push(dockedTabId);
    }
  } else {
    const replaceSlot = resolveDockSwapTargetSlot(migrated, nextSplits.length, opts?.targetSlot);
    const displacedId = nextSplits[replaceSlot];
    nextSplits[replaceSlot] = dockedTabId;
    if (displacedId && displacedId !== dockedTabId) {
      const insertAt = dockIndex >= 0 ? Math.min(dockIndex, nextDocked.length) : nextDocked.length;
      nextDocked.splice(insertAt, 0, displacedId);
      const dTab = migrated.tabs.find((t) => t.id === displacedId);
      if (dTab) displacedToDockTitle = dTab.title;
    }
  }

  const hibernatedSet = new Set(nextHibernated);
  while (nextDocked.length > settings.dockMaxParked) {
    const oldest = nextDocked.shift();
    if (oldest) hibernatedSet.add(oldest);
  }

  const placedIdx = Math.max(0, nextSplits.indexOf(dockedTabId)) as 0 | 1 | 2;
  const focusSlot: 0 | 1 =
    placedIdx === 1 ? 1 : placedIdx === 0 ? 0 : migrated.openCanvasFocusSlot === 1 ? 1 : 0;

  return {
    displacedToDockTitle,
    nextState: pushFluidHistory(
      migrated,
      applySplitOrderToWorkspace(
        {
          ...migrated,
          floatingWindows: nextFloats,
          hibernatedTabIds: Array.from(hibernatedSet),
        },
        nextSplits,
        {
          dockedTabIds: nextDocked,
          activeSlot: placedIdx,
          focusSlot,
          soloFullTabId: null,
          liveFullView: false,
          split3Focus:
            nextSplits.length === 3 ? (placedIdx === 2 ? 'bottom' : 'top-pair') : 'top-pair',
        }
      )
    ),
  };
}

/**
 * Applies a partial Canvas Study v2 settings patch cleanly across the workspace:
 * - Syncs edgeRailSide, videoAudioPolicy, autoFloatPlayingVideo.
 * - Switching 3-Split Classic -> 2-Split + Dock smoothly parks S3 into Bottom Dock (never loses it).
 * - Trimming dockMaxParked demotes excess docked screens to Idle (never closes them).
 */
export function applyCanvasSettingsToWorkspacePure(
  prev: CanvasWorkspaceState,
  patch: Partial<CanvasStudySettings>
): { nextState: CanvasWorkspaceState; parkedThirdTitle?: string } {
  const migrated = prev.splitTree ? prev : migrateCanvasWorkspaceV2ToV3(prev);
  const currentSettings = resolveCanvasStudySettings(migrated);
  const nextSettings = sanitizeCanvasStudySettings({ ...currentSettings, ...patch }, migrated);

  // Extract raw splits BEFORE changing splitMode so we know if S3 needs graceful parking
  const prevRawSplits = (() => {
    const validTabIds = new Set(migrated.tabs.filter((t) => t.kind !== 'launchpad').map((t) => t.id));
    const floatingIds = new Set((migrated.floatingWindows || []).map((f) => f.tabId));
    const ordered: string[] = [];
    const pushUnique = (id: string | null | undefined) => {
      if (!id || !validTabIds.has(id) || floatingIds.has(id) || ordered.includes(id)) return;
      ordered.push(id);
    };
    if (migrated.splitTree) {
      for (const leaf of collectSplitLeaves(migrated.splitTree)) pushUnique(leaf.tabId);
    }
    for (const id of migrated.paneTabIds || []) pushUnique(id);
    return ordered.slice(0, 3);
  })();

  let nextSplits = [...prevRawSplits];
  const nextDocked = [...extractOrderedDockedTabIds(migrated)];
  let parkedThirdTitle: string | undefined;

  if (nextSettings.splitMode === 'two-split-dock' && nextSplits.length > 2) {
    const thirdId = nextSplits[2];
    nextSplits = nextSplits.slice(0, 2);
    if (thirdId && !nextDocked.includes(thirdId)) {
      nextDocked.unshift(thirdId);
      const thirdTab = migrated.tabs.find((t) => t.id === thirdId);
      if (thirdTab) parkedThirdTitle = thirdTab.title;
    }
  }

  const nextHibernated = new Set(migrated.hibernatedTabIds || []);
  while (nextDocked.length > nextSettings.dockMaxParked) {
    const overflowId = nextDocked.pop();
    if (overflowId) nextHibernated.add(overflowId);
  }

  const updatedBase: CanvasWorkspaceState = {
    ...migrated,
    canvasSettings: nextSettings,
    openCanvasEdgeDockSide: nextSettings.edgeRailSide,
    videoAudioPolicy: nextSettings.videoAudioPolicy,
    autoFloatPlayingVideo: nextSettings.autoFloatPlayingVideo,
    hibernatedTabIds: Array.from(nextHibernated),
  };

  return {
    parkedThirdTitle,
    nextState: applySplitOrderToWorkspace(updatedBase, nextSplits, {
      dockedTabIds: nextDocked,
      activeSlot: Math.min(migrated.activePaneIndex ?? 0, Math.max(0, nextSplits.length - 1)) as 0 | 1 | 2,
    }),
  };
}

/**
 * OxygenOS 16 Switch Sides action:
 * - 2 Splits [A, B] -> [B, A] (inverts balanced splitRatio cleanly + follows focus slot)
 * - 3 Splits [A, B, C]:
 *     axis='horizontal' -> swaps Top Left <-> Top Right ([B, A, C])
 *     axis='vertical' -> swaps focused Top Window <-> Bottom Window ([C, B, A] or [A, C, B])
 */
export function switchSidesOpenCanvasPure(
  prev: CanvasWorkspaceState,
  axis: 'horizontal' | 'vertical' = 'horizontal'
): CanvasWorkspaceState {
  const migrated = prev.splitTree ? prev : migrateCanvasWorkspaceV2ToV3(prev);
  const splitIds = extractOrderedSplitTabIds(migrated);
  if (splitIds.length < 2) return migrated;

  const nextIds = [...splitIds];
  let nextRatio2 = migrated.splitRatio ?? 50;
  let nextFocusSlot: 0 | 1 = migrated.openCanvasFocusSlot === 1 ? 1 : 0;
  let nextSplit3Focus = sanitizeSplit3Focus(migrated.openCanvasSplit3Focus);

  if (splitIds.length === 2) {
    [nextIds[0], nextIds[1]] = [nextIds[1], nextIds[0]];
    nextRatio2 = Math.round((100 - nextRatio2) * 10) / 10;
    nextFocusSlot = nextFocusSlot === 0 ? 1 : 0;
  } else {
    if (axis === 'vertical') {
      const topSlot = nextFocusSlot;
      [nextIds[topSlot], nextIds[2]] = [nextIds[2], nextIds[topSlot]];
      if (nextSplit3Focus === 'bottom') nextSplit3Focus = 'top-pair';
    } else {
      [nextIds[0], nextIds[1]] = [nextIds[1], nextIds[0]];
      nextRatio2 = Math.round((100 - nextRatio2) * 10) / 10;
      nextFocusSlot = nextFocusSlot === 0 ? 1 : 0;
      if (nextSplit3Focus === 'expand-0') nextSplit3Focus = 'expand-1';
      else if (nextSplit3Focus === 'expand-1') nextSplit3Focus = 'expand-0';
    }
  }

  return pushFluidHistory(
    migrated,
    applySplitOrderToWorkspace(migrated, nextIds, {
      splitRatio2: nextRatio2,
      focusSlot: nextFocusSlot,
      activeSlot: nextFocusSlot,
      split3Focus: nextSplit3Focus,
    })
  );
}

export function toggleTwoSplitVirtualSpacePure(
  prev: CanvasWorkspaceState,
  force?: boolean
): CanvasWorkspaceState {
  const migrated = prev.splitTree ? prev : migrateCanvasWorkspaceV2ToV3(prev);
  const splitIds = extractOrderedSplitTabIds(migrated);
  if (splitIds.length !== 2) return migrated;
  const nextVal = force !== undefined ? force : !migrated.openCanvasVirtual2;
  const activeLeafIdx = migrated.activeSplitLeafId === 'leaf-1' ? 1 : 0;
  return pushFluidHistory(
    migrated,
    applySplitOrderToWorkspace(migrated, splitIds, {
      virtual2: nextVal,
      splitRatio2: migrated.splitRatio,
      focusSlot: activeLeafIdx,
      activeSlot: activeLeafIdx,
      liveFullView: false,
    })
  );
}

export function setOpenCanvasSplit3FocusPure(
  prev: CanvasWorkspaceState,
  focusMode: Split3FocusMode
): CanvasWorkspaceState {
  const migrated = prev.splitTree ? prev : migrateCanvasWorkspaceV2ToV3(prev);
  const splitIds = extractOrderedSplitTabIds(migrated);
  if (splitIds.length < 3) return migrated;

  const focusSlot: 0 | 1 =
    focusMode === 'expand-1' ? 1 : focusMode === 'expand-0' ? 0 : migrated.openCanvasFocusSlot === 1 ? 1 : 0;
  const activeSlot: 0 | 1 | 2 =
    focusMode === 'bottom' || focusMode === 'expand-2' ? 2 : focusSlot;

  return {
    ...migrated,
    openCanvasSplit3Focus: focusMode,
    openCanvasFocusSlot: focusSlot,
    activePaneIndex: activeSlot,
    activeSplitLeafId: `leaf-${activeSlot}`,
    openCanvasLiveFullView: false,
  };
}

export function enterSoloFullScreenPure(
  prev: CanvasWorkspaceState,
  tabId: string
): CanvasWorkspaceState {
  const migrated = prev.splitTree ? prev : migrateCanvasWorkspaceV2ToV3(prev);
  const splitIds = extractOrderedSplitTabIds(migrated);
  if (!splitIds.includes(tabId) || splitIds.length < 2) return migrated;
  return {
    ...migrated,
    openCanvasSoloFullTabId: tabId,
    openCanvasLiveFullView: false,
  };
}

export function exitSoloFullScreenPure(prev: CanvasWorkspaceState): CanvasWorkspaceState {
  if (!prev.openCanvasSoloFullTabId) return prev;
  return {
    ...prev,
    openCanvasSoloFullTabId: null,
  };
}

export function toggleLiveFullViewPure(
  prev: CanvasWorkspaceState,
  force?: boolean
): CanvasWorkspaceState {
  const migrated = prev.splitTree ? prev : migrateCanvasWorkspaceV2ToV3(prev);
  const splitIds = extractOrderedSplitTabIds(migrated);
  if (splitIds.length < 2) return { ...migrated, openCanvasLiveFullView: false };
  const next = force !== undefined ? force : !migrated.openCanvasLiveFullView;
  return {
    ...migrated,
    openCanvasLiveFullView: next,
    openCanvasSoloFullTabId: next ? null : migrated.openCanvasSoloFullTabId,
  };
}

export function focusOpenCanvasSlotPure(
  prev: CanvasWorkspaceState,
  slotIndex: 0 | 1 | 2
): CanvasWorkspaceState {
  const migrated = prev.splitTree ? prev : migrateCanvasWorkspaceV2ToV3(prev);
  const splitIds = extractOrderedSplitTabIds(migrated);
  if (slotIndex >= splitIds.length) return migrated;

  const nextFocusTop: 0 | 1 =
    slotIndex === 0 ? 0 : slotIndex === 1 ? 1 : migrated.openCanvasFocusSlot === 1 ? 1 : 0;
  const targetLeafId = `leaf-${slotIndex}`;

  let nextSplit3Focus = sanitizeSplit3Focus(migrated.openCanvasSplit3Focus);
  if (splitIds.length === 3) {
    if (slotIndex === 2) {
      if (nextSplit3Focus !== 'expand-2') nextSplit3Focus = 'bottom';
    } else if (nextSplit3Focus === 'bottom' || nextSplit3Focus === 'expand-2') {
      nextSplit3Focus = 'top-pair';
    } else if (nextSplit3Focus === 'expand-0' && slotIndex === 1) {
      nextSplit3Focus = 'expand-1';
    } else if (nextSplit3Focus === 'expand-1' && slotIndex === 0) {
      nextSplit3Focus = 'expand-0';
    }
  }

  return {
    ...migrated,
    activeSplitLeafId: targetLeafId,
    activePaneIndex: slotIndex,
    openCanvasFocusSlot: nextFocusTop,
    openCanvasSplit3Focus: nextSplit3Focus,
  };
}

export function reorderSplitSlotsOpenCanvasPure(
  prev: CanvasWorkspaceState,
  fromSlot: 0 | 1 | 2,
  toSlot: 0 | 1 | 2
): CanvasWorkspaceState {
  const migrated = prev.splitTree ? prev : migrateCanvasWorkspaceV2ToV3(prev);
  const splitIds = extractOrderedSplitTabIds(migrated);
  if (
    fromSlot === toSlot ||
    fromSlot < 0 ||
    toSlot < 0 ||
    fromSlot >= splitIds.length ||
    toSlot >= splitIds.length
  ) {
    return migrated;
  }
  const nextIds = [...splitIds];
  [nextIds[fromSlot], nextIds[toSlot]] = [nextIds[toSlot], nextIds[fromSlot]];
  return pushFluidHistory(
    migrated,
    applySplitOrderToWorkspace(migrated, nextIds, {
      focusSlot: toSlot === 2 ? (migrated.openCanvasFocusSlot === 1 ? 1 : 0) : (toSlot as 0 | 1),
      activeSlot: toSlot,
    })
  );
}

/**
 * Sets free horizontal split ratio (25% - 75%) between Screen 1 and Screen 2 in shrink mode,
 * preserved cleanly for the current session across Expand/Shrink transitions.
 */
export function setOpenCanvasSplitRatioPure(
  prev: CanvasWorkspaceState,
  ratio: number,
  _options?: { allowAutoVirtual?: boolean }
): CanvasWorkspaceState {
  const splitIds = extractOrderedSplitTabIds(prev);
  const freeRatio = Math.min(
    MAX_SPLIT_RATIO,
    Math.max(MIN_SPLIT_RATIO, Math.round(ratio * 10) / 10)
  );

  return applySplitOrderToWorkspace(prev, splitIds, {
    splitRatio2: freeRatio,
    virtual2: false,
  });
}

export function setOpenCanvasTopRowRatioPure(
  prev: CanvasWorkspaceState,
  ratio: number
): CanvasWorkspaceState {
  const clamped = Math.min(76, Math.max(24, Math.round(ratio * 10) / 10));
  const splitIds = extractOrderedSplitTabIds(prev);
  return applySplitOrderToWorkspace(prev, splitIds, {
    topRowRatio: clamped,
  });
}

function createFloatingWindowEntry(
  tab: CanvasTab,
  existingFloats: CanvasFloatingWindow[],
  bounds: WorkspaceBounds,
  preferredPos?: { x: number; y: number }
): CanvasFloatingWindow {
  const idx = existingFloats.length;
  const maxZ = Math.max(40, ...existingFloats.map((f) => f.zIndex));
  const w =
    tab.kind === 'youtube'
      ? Math.min(440, Math.round(bounds.width * 0.45))
      : Math.min(540, Math.round(bounds.width * 0.52));
  const h =
    tab.kind === 'youtube'
      ? Math.min(340, Math.round(bounds.height * 0.52))
      : Math.min(460, Math.round(bounds.height * 0.68));
  const rect = clampFloatingRect(
    {
      x: preferredPos
        ? Math.round(preferredPos.x - w / 2)
        : Math.max(16, Math.round((bounds.width - w) / 2) + ((idx % 4) - 1) * 22),
      y: preferredPos ? Math.round(preferredPos.y) : Math.max(16, 28 + (idx % 4) * 22),
      w,
      h,
    },
    bounds
  );
  return {
    tabId: tab.id,
    ...rect,
    zIndex: maxZ + 1,
    minimized: false,
    maximized: false,
    opacity: 1,
  };
}

/**
 * Transitions any open tab cleanly between Split Stage, Bottom Dock, Focus Solo, and Floating Window.
 * - Default `two-split-dock`: moving a 3rd tab into Split swaps cleanly with targetSlot (or dockSwapPolicy)
 *   and parks the displaced tab in the Bottom Dock.
 * - Fallback `three-split-classic`: preserves strict 3-Split cap, shifting overflow to Floating.
 */
export function moveTabBetweenSplitAndFloatPure(
  prev: CanvasWorkspaceState,
  tabId: string,
  targetMode: 'split' | 'floating' | 'focus' | 'dock',
  opts?: {
    slotIndex?: 0 | 1 | 2;
    virtual2?: boolean;
    bounds?: WorkspaceBounds;
    floatingPosition?: { x: number; y: number };
  }
): {
  nextState: CanvasWorkspaceState;
  displacedToFloatTitle?: string;
  displacedToDockTitle?: string;
} {
  const migrated = prev.splitTree ? prev : migrateCanvasWorkspaceV2ToV3(prev);
  const tab = migrated.tabs.find((t) => t.id === tabId);
  if (!tab) return { nextState: migrated };

  if (targetMode === 'dock') {
    const res = parkTabToBottomDockPure(migrated, tabId);
    return { nextState: res.nextState };
  }

  const settings = resolveCanvasStudySettings(migrated);
  const maxSlots = resolveMaxSplitSlots(migrated);
  const bounds = opts?.bounds || { width: 1100, height: 680 };
  const currentSplitIds = extractOrderedSplitTabIds(migrated);
  const currentDockedIds = extractOrderedDockedTabIds(migrated);
  let nextFloats = [...(migrated.floatingWindows || [])];
  const nextHibernated = (migrated.hibernatedTabIds || []).filter((id) => id !== tabId);

  if (targetMode === 'floating') {
    const nextSplitIds = currentSplitIds.filter((id) => id !== tabId);
    const nextDocked = currentDockedIds.filter((id) => id !== tabId);
    const existing = nextFloats.find((f) => f.tabId === tabId);
    const maxZ = Math.max(40, ...nextFloats.map((f) => f.zIndex));
    if (existing) {
      nextFloats = nextFloats.map((f) =>
        f.tabId === tabId ? { ...f, minimized: false, zIndex: maxZ + 1 } : f
      );
    } else {
      nextFloats.push(createFloatingWindowEntry(tab, nextFloats, bounds, opts?.floatingPosition));
    }
    const maxVisibleFloating =
      settings.windowPowerProfile === 'cool-saver'
        ? 2
        : settings.windowPowerProfile === 'high-multitask'
          ? 4
          : 3;
    const lockedSet = new Set(migrated.lockedTabIds || []);
    const visibleFloats = nextFloats.filter((f) => !f.minimized);
    if (visibleFloats.length > maxVisibleFloating) {
      const excessCount = visibleFloats.length - maxVisibleFloating;
      const toAutoMinimize = new Set(
        visibleFloats
          .filter((f) => f.tabId !== tabId && !f.pinnedOnTop && !lockedSet.has(f.tabId))
          .sort((a, b) => a.zIndex - b.zIndex)
          .slice(0, excessCount)
          .map((f) => f.tabId)
      );
      if (toAutoMinimize.size > 0) {
        nextFloats = nextFloats.map((f) =>
          toAutoMinimize.has(f.tabId) ? { ...f, minimized: true } : f
        );
      }
    }
    const nextState = pushFluidHistory(
      migrated,
      applySplitOrderToWorkspace(
        { ...migrated, floatingWindows: nextFloats, hibernatedTabIds: nextHibernated },
        nextSplitIds,
        {
          dockedTabIds: nextDocked,
          virtual2: nextSplitIds.length === 2 ? migrated.openCanvasVirtual2 : false,
          split3Focus: 'top-pair',
          soloFullTabId:
            migrated.openCanvasSoloFullTabId === tabId ? null : migrated.openCanvasSoloFullTabId,
        }
      )
    );
    return { nextState };
  }

  // Remove target from floating and dock if it was there
  nextFloats = nextFloats.filter((f) => f.tabId !== tabId);
  const nextDocked = currentDockedIds.filter((id) => id !== tabId);

  if (targetMode === 'focus') {
    const others = currentSplitIds.filter((id) => id !== tabId);
    if (settings.splitMode === 'two-split-dock') {
      for (const oid of others) {
        if (!nextDocked.includes(oid)) nextDocked.unshift(oid);
      }
    } else {
      for (const oid of others) {
        const oTab = migrated.tabs.find((t) => t.id === oid);
        if (oTab && !nextFloats.some((f) => f.tabId === oid)) {
          nextFloats.push(createFloatingWindowEntry(oTab, nextFloats, bounds));
        }
      }
    }
    const nextState = pushFluidHistory(
      migrated,
      applySplitOrderToWorkspace(
        { ...migrated, floatingWindows: nextFloats, hibernatedTabIds: nextHibernated },
        [tabId],
        {
          dockedTabIds: nextDocked,
          activeSlot: 0,
          focusSlot: 0,
          virtual2: false,
          soloFullTabId: null,
          liveFullView: false,
        }
      )
    );
    return { nextState };
  }

  // targetMode === 'split'
  const existingIdx = currentSplitIds.indexOf(tabId);
  if (existingIdx >= 0) {
    if (
      opts?.slotIndex !== undefined &&
      opts.slotIndex !== existingIdx &&
      opts.slotIndex < currentSplitIds.length
    ) {
      return {
        nextState: reorderSplitSlotsOpenCanvasPure(migrated, existingIdx as 0 | 1 | 2, opts.slotIndex),
      };
    }
    return {
      nextState: focusOpenCanvasSlotPure(
        {
          ...migrated,
          openCanvasSoloFullTabId: null,
          openCanvasLiveFullView: false,
        },
        existingIdx as 0 | 1 | 2
      ),
    };
  }

  const nextSplitIds = [...currentSplitIds];
  let displacedToFloatTitle: string | undefined;
  let displacedToDockTitle: string | undefined;

  if (nextSplitIds.length < maxSlots) {
    if (opts?.slotIndex !== undefined && opts.slotIndex <= nextSplitIds.length) {
      nextSplitIds.splice(opts.slotIndex, 0, tabId);
    } else {
      nextSplitIds.push(tabId);
    }
  } else if (settings.splitMode === 'two-split-dock') {
    const replaceSlot = resolveDockSwapTargetSlot(migrated, nextSplitIds.length, opts?.slotIndex);
    const displacedId = nextSplitIds[replaceSlot];
    nextSplitIds[replaceSlot] = tabId;
    if (displacedId && displacedId !== tabId) {
      const dTab = migrated.tabs.find((t) => t.id === displacedId);
      if (dTab) {
        displacedToDockTitle = dTab.title;
        nextDocked.push(displacedId);
      }
    }
  } else {
    // 3-Split Classic: replace requested slot or slot 2, floating the displaced tab
    const replaceSlot = opts?.slotIndex ?? 2;
    const displacedId = nextSplitIds[replaceSlot];
    nextSplitIds[replaceSlot] = tabId;
    if (displacedId && displacedId !== tabId) {
      const dTab = migrated.tabs.find((t) => t.id === displacedId);
      if (dTab) {
        displacedToFloatTitle = dTab.title;
        if (!nextFloats.some((f) => f.tabId === displacedId)) {
          nextFloats.push(createFloatingWindowEntry(dTab, nextFloats, bounds));
        }
      }
    }
  }

  const hibernatedSet = new Set(nextHibernated);
  while (nextDocked.length > settings.dockMaxParked) {
    const oldest = nextDocked.shift();
    if (oldest) hibernatedSet.add(oldest);
  }

  const placedIdx = Math.max(0, nextSplitIds.indexOf(tabId)) as 0 | 1 | 2;
  const focusSlot: 0 | 1 =
    placedIdx === 1 ? 1 : placedIdx === 0 ? 0 : migrated.openCanvasFocusSlot === 1 ? 1 : 0;
  const nextSplit3Focus: Split3FocusMode =
    nextSplitIds.length === 3
      ? opts?.slotIndex === 2
        ? 'bottom'
        : 'top-pair'
      : 'top-pair';

  return {
    displacedToFloatTitle,
    displacedToDockTitle,
    nextState: pushFluidHistory(
      migrated,
      applySplitOrderToWorkspace(
        { ...migrated, floatingWindows: nextFloats, hibernatedTabIds: Array.from(hibernatedSet) },
        nextSplitIds,
        {
          dockedTabIds: nextDocked,
          focusSlot,
          activeSlot: placedIdx,
          split3Focus: nextSplit3Focus,
          soloFullTabId: null,
          liveFullView: false,
          virtual2:
            nextSplitIds.length === 2 ? (opts?.virtual2 ?? migrated.openCanvasVirtual2) : false,
        }
      )
    ),
  };
}

/**
 * In-slot Switch Material ("Switch app"): swaps a specific split slot cleanly with another open tab.
 */
export function switchSlotMaterialPure(
  prev: CanvasWorkspaceState,
  slotIndex: 0 | 1 | 2,
  targetTabId: string,
  bounds: WorkspaceBounds = { width: 1100, height: 680 }
): {
  nextState: CanvasWorkspaceState;
  displacedToFloatTitle?: string;
  displacedToDockTitle?: string;
} {
  return moveTabBetweenSplitAndFloatPure(prev, targetTabId, 'split', { slotIndex, bounds });
}

export interface OpenInOpenCanvasInput {
  kind: CanvasTabKind;
  entityId: string;
  title: string;
  url?: string;
  subjectId?: string;
  topicId?: string;
  temporary?: boolean;
  destination:
    | 'auto'
    | 'focus'
    | 'split'
    | 'split-left'
    | 'split-right'
    | 'split-bottom'
    | 'dock'
    | 'floating'
    | 'replace-slot';
  slotIndex?: 0 | 1 | 2;
  virtual2?: boolean;
  bounds?: WorkspaceBounds;
}

/**
 * Opens (or focuses/moves) a material in Open Canvas while keeping top Chrome tab strip synchronized.
 * - Default `two-split-dock`: fills S1 -> S2, then parks 3rd+ screens cleanly into Bottom Dock.
 * - Optional `three-split-classic`: fills S1 -> S2 -> S3, then overflows 4th+ to Floating.
 */
export function openMaterialInOpenCanvasPure(
  prev: CanvasWorkspaceState,
  params: OpenInOpenCanvasInput
): {
  nextState: CanvasWorkspaceState;
  tab: CanvasTab;
  overflowedToFloat: boolean;
  overflowedToDock?: boolean;
  displacedToFloatTitle?: string;
  displacedToDockTitle?: string;
} {
  const migrated = prev.splitTree ? prev : migrateCanvasWorkspaceV2ToV3(prev);
  const settings = resolveCanvasStudySettings(migrated);
  const maxSlots = resolveMaxSplitSlots(migrated);

  let tabs = [...migrated.tabs];
  let tab = tabs.find(
    (t) =>
      t.kind === params.kind &&
      t.entityId === params.entityId &&
      (!params.url || !t.url || t.url === params.url)
  );

  if (!tab) {
    tab = {
      id: `ctab-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      kind: params.kind,
      entityId: params.entityId,
      title: params.title,
      url: params.url,
      subjectId: params.subjectId,
      topicId: params.topicId,
      temporary: params.temporary,
    };
    tabs.push(tab);
  } else if (params.url && tab.url !== params.url) {
    tabs = tabs.map((t) => (t.id === tab!.id ? { ...t, url: params.url } : t));
  }

  const baseState: CanvasWorkspaceState = {
    ...migrated,
    tabs,
    hibernatedTabIds: (migrated.hibernatedTabIds || []).filter((id) => id !== tab!.id),
    recentlyOpened: [
      {
        kind: tab.kind,
        entityId: tab.entityId,
        title: tab.title,
        url: tab.url,
        subjectId: tab.subjectId,
        topicId: tab.topicId,
        openedAt: Date.now(),
      },
      ...(migrated.recentlyOpened || []).filter(
        (r) => !(r.kind === tab!.kind && r.entityId === tab!.entityId && r.url === tab!.url)
      ),
    ].slice(0, 20),
  };

  const bounds = params.bounds || { width: 1100, height: 680 };
  const currentSplits = extractOrderedSplitTabIds(baseState);
  const alreadyInSplit = currentSplits.includes(tab.id);

  // Resolve effective destination using user's defaultLaunchTarget when 'auto'
  const effectiveDestination =
    params.destination === 'auto' && settings.defaultLaunchTarget !== 'auto'
      ? settings.defaultLaunchTarget
      : params.destination;

  if (effectiveDestination === 'floating') {
    const res = moveTabBetweenSplitAndFloatPure(baseState, tab.id, 'floating', { bounds });
    return { nextState: res.nextState, tab, overflowedToFloat: false };
  }

  if (effectiveDestination === 'dock') {
    const res = parkTabToBottomDockPure(baseState, tab.id);
    return { nextState: res.nextState, tab, overflowedToFloat: false, overflowedToDock: false };
  }

  if (effectiveDestination === 'focus') {
    const res = moveTabBetweenSplitAndFloatPure(baseState, tab.id, 'focus', { bounds });
    return { nextState: res.nextState, tab, overflowedToFloat: false };
  }

  if (
    (effectiveDestination === 'auto' || effectiveDestination === 'split') &&
    !alreadyInSplit &&
    currentSplits.length >= maxSlots &&
    params.slotIndex === undefined
  ) {
    if (settings.splitMode === 'two-split-dock') {
      const res = parkTabToBottomDockPure(baseState, tab.id);
      return { nextState: res.nextState, tab, overflowedToFloat: false, overflowedToDock: true };
    }
    const res = moveTabBetweenSplitAndFloatPure(baseState, tab.id, 'floating', { bounds });
    return { nextState: res.nextState, tab, overflowedToFloat: true };
  }

  let resolvedSlot: 0 | 1 | 2 | undefined = params.slotIndex;
  if (resolvedSlot === undefined) {
    if (effectiveDestination === 'split-left') resolvedSlot = 0;
    else if (effectiveDestination === 'split-right') resolvedSlot = currentSplits.length === 0 ? 0 : 1;
    else if (effectiveDestination === 'split-bottom') {
      if (maxSlots === 3) {
        resolvedSlot = currentSplits.length >= 2 ? 2 : 1;
      } else {
        // In 2-Split + Dock mode, bottom drop parks into the Bottom Dock
        const res = parkTabToBottomDockPure(baseState, tab.id);
        return { nextState: res.nextState, tab, overflowedToFloat: false, overflowedToDock: false };
      }
    }
  }

  const res = moveTabBetweenSplitAndFloatPure(baseState, tab.id, 'split', {
    slotIndex: resolvedSlot,
    virtual2: params.virtual2,
    bounds,
  });

  // In 3-Split Classic mode, opening a 3rd item generically puts Top Pair [0, 1] active and [2] tucked at Bottom Peek
  let finalState = res.nextState;
  if (
    maxSlots === 3 &&
    !alreadyInSplit &&
    currentSplits.length === 2 &&
    params.slotIndex === undefined &&
    effectiveDestination !== 'split-bottom'
  ) {
    finalState = { ...finalState, openCanvasSplit3Focus: 'top-pair' };
  }

  return {
    nextState: finalState,
    tab,
    overflowedToFloat: false,
    overflowedToDock: false,
    displacedToFloatTitle: res.displacedToFloatTitle,
    displacedToDockTitle: res.displacedToDockTitle,
  };
}

/**
 * Closes a tab strictly from Chrome Tab Bar and automatically collapses split geometry
 * or removes from Bottom Dock / Floating window seamlessly.
 */
export function closeTabOpenCanvasPure(
  prev: CanvasWorkspaceState,
  tabId: string
): CanvasWorkspaceState {
  const migrated = prev.splitTree ? prev : migrateCanvasWorkspaceV2ToV3(prev);
  const closing = migrated.tabs.find((t) => t.id === tabId);
  if (!closing) return migrated;

  const remainingTabs = migrated.tabs.filter((t) => t.id !== tabId);
  const nextFloating = (migrated.floatingWindows || []).filter((f) => f.tabId !== tabId);
  const nextSplits = extractOrderedSplitTabIds(migrated).filter((id) => id !== tabId);
  const nextDocked = extractOrderedDockedTabIds(migrated).filter((id) => id !== tabId);
  const closedTabs = [closing, ...(migrated.closedTabs || []).filter((c) => c.id !== tabId)].slice(0, 15);

  return pushFluidHistory(
    migrated,
    applySplitOrderToWorkspace(
      {
        ...migrated,
        tabs: remainingTabs,
        floatingWindows: nextFloating,
        closedTabs,
        hibernatedTabIds: (migrated.hibernatedTabIds || []).filter((id) => id !== tabId),
        lockedTabIds: (migrated.lockedTabIds || []).filter((id) => id !== tabId),
      },
      nextSplits,
      {
        dockedTabIds: nextDocked,
        virtual2: nextSplits.length === 2 ? migrated.openCanvasVirtual2 : false,
        split3Focus: 'top-pair',
        soloFullTabId:
          migrated.openCanvasSoloFullTabId === tabId ? null : migrated.openCanvasSoloFullTabId,
      }
    )
  );
}

/**
 * Removes a resource window from the active Split / Dock / Floating stage while keeping
 * its tab alive & idle inside the Chrome top tab bar (so clicking the idle tab restores it).
 */
export function hideTabToIdleOpenCanvasPure(
  prev: CanvasWorkspaceState,
  tabId: string
): CanvasWorkspaceState {
  const migrated = prev.splitTree ? prev : migrateCanvasWorkspaceV2ToV3(prev);
  const target = migrated.tabs.find((t) => t.id === tabId && t.kind !== 'launchpad');
  if (!target) return migrated;

  const nextFloating = (migrated.floatingWindows || []).filter((f) => f.tabId !== tabId);
  const nextSplits = extractOrderedSplitTabIds(migrated).filter((id) => id !== tabId);
  const nextDocked = extractOrderedDockedTabIds(migrated).filter((id) => id !== tabId);
  const hibernatedSet = new Set(migrated.hibernatedTabIds || []);
  hibernatedSet.add(tabId);

  return pushFluidHistory(
    migrated,
    applySplitOrderToWorkspace(
      {
        ...migrated,
        floatingWindows: nextFloating,
        hibernatedTabIds: Array.from(hibernatedSet),
      },
      nextSplits,
      {
        dockedTabIds: nextDocked,
        virtual2: nextSplits.length === 2 ? migrated.openCanvasVirtual2 : false,
        split3Focus: 'top-pair',
        soloFullTabId:
          migrated.openCanvasSoloFullTabId === tabId ? null : migrated.openCanvasSoloFullTabId,
      }
    )
  );
}

export type FloatingSplitDropTarget = 'slot-0' | 'slot-1' | 'slot-2' | null;

/**
 * Pure mistouch-prevention gate for Floating -> Split dragging from the floating header.
 * Requires intentional drag travel (>= 48px) before Floating -> Split targets activate,
 * and allows quick direct drops onto the explicit top dock chips OR brief dwell on edges.
 */
export function resolveFloatingSplitDropTarget(params: {
  dragDistancePx: number;
  dwellMs: number;
  candidateZone: FloatingSplitDropTarget;
  viaExplicitDockChip: boolean;
}): FloatingSplitDropTarget {
  if (!params.candidateZone) return null;
  if (params.dragDistancePx < 48) return null;
  if (params.viaExplicitDockChip) return params.candidateZone;
  return params.dwellMs >= 160 ? params.candidateZone : null;
}

/**
 * Pure policy for automatic Launchpad opening in Canvas Study.
 * Launchpad MUST NOT auto-open when 0 split panes are active if ANY tab exists in the
 * top bar (whether idle, docked in bottom dock, floating, or minimized floating).
 * It only auto-opens when the entire Canvas workspace has zero open tabs.
 */
export function shouldAutoOpenCanvasLaunchpad(params: {
  splitTabCount: number;
  totalTopBarTabCount: number;
  prevSplitCount: number | null;
  dismissed: boolean;
}): boolean {
  if (params.splitTabCount > 0) return false;
  if (params.totalTopBarTabCount > 0) return false;
  if (params.dismissed) return false;
  return params.prevSplitCount === null || params.prevSplitCount > 0;
}

/**
 * Pure policy for collapsing the Bottom Dock when the user touches/clicks anywhere
 * outside the dock while it is not pinned.
 */
export function shouldCollapseBottomDockOnOutsideTouch(params: {
  dockPinned: boolean;
  revealed: boolean;
  dockedCount: number;
  insideDock: boolean;
  insideDockMenu: boolean;
}): boolean {
  if (params.dockPinned) return false;
  if (!params.revealed) return false;
  if (params.dockedCount <= 0) return false;
  if (params.insideDock || params.insideDockMenu) return false;
  return true;
}

export type FloatingEdgeDockSide = 'left' | 'right' | null;

/**
 * Pure gesture resolver for docking a Floating Window into the Left or Right Edge Sidebar Rail.
 *
 * Solves two tablet/desktop issues:
 *  1. Android System Back Gesture hijacks touches in the outermost 20-24px bezel, so pointer
 *     detection triggers comfortably within 56px of the canvas stage edge.
 *  2. Users naturally grab the center of a 400-540px floating titlebar; when they push the
 *     window toward the right/left edge, their finger is still ~200px away from the bezel even
 *     though the window itself has pushed past the stage edge. Detecting raw window overhang
 *     (>= 64px past boundsWidth or <= -64px past 0) makes right/left edge docking effortless!
 */
export function resolveFloatingEdgeDockSide(params: {
  dragDistancePx: number;
  clientX: number;
  layerLeft: number;
  layerRight: number;
  rawWindowLeft: number;
  rawWindowRight: number;
  boundsWidth: number;
  overExplicitSplitChip: boolean;
}): FloatingEdgeDockSide {
  if (params.overExplicitSplitChip) return null;
  if (params.dragDistancePx < 48) return null;

  const pointerTriggerPx = 56;
  const overhangTriggerPx = 64;

  const hitRight =
    params.clientX >= params.layerRight - pointerTriggerPx ||
    params.rawWindowRight >= params.boundsWidth + overhangTriggerPx;
  const hitLeft =
    params.clientX <= params.layerLeft + pointerTriggerPx ||
    params.rawWindowLeft <= -overhangTriggerPx;

  if (hitRight && !hitLeft) return 'right';
  if (hitLeft && !hitRight) return 'left';
  if (hitRight && hitLeft) {
    const mid = (params.layerLeft + params.layerRight) / 2;
    return params.clientX >= mid ? 'right' : 'left';
  }
  return null;
}

export type FloatingBottomResizeEdge = 'sw' | 'se';
export type FloatingResizeEdge = 'n' | 's' | 'e' | 'w' | 'nw' | 'ne' | 'sw' | 'se';

export type FloatingSnapPreset =
  | 'left-half'
  | 'right-half'
  | 'top-half'
  | 'bottom-half'
  | 'center'
  | 'compact'
  | 'standard'
  | 'wide'
  | 'tall';

/**
 * Pure move resolver for floating windows dragged from the titlebar or 3-dots handle.
 * INVARIANT: Never changes width or height during a move gesture.
 */
export function computeFloatingMoveRectPure(
  orig: { x: number; y: number; w: number; h: number },
  dx: number,
  dy: number,
  bounds: WorkspaceBounds
): { x: number; y: number; w: number; h: number } {
  const safeBoundsW = Math.max(320, bounds.width || 1000);
  const safeBoundsH = Math.max(240, bounds.height || 640);
  const lockedW = Math.round(orig.w);
  const lockedH = Math.round(orig.h);
  const maxX = Math.max(6, safeBoundsW - lockedW - 6);
  const maxY = Math.max(6, safeBoundsH - lockedH - 6);
  const x = Math.max(6, Math.min(maxX, Math.round(orig.x + dx)));
  const y = Math.max(6, Math.min(maxY, Math.round(orig.y + dy)));
  return { x, y, w: lockedW, h: lockedH };
}

/**
 * Full 8-direction edge & corner resize resolver ('n', 's', 'e', 'w', 'nw', 'ne', 'sw', 'se').
 * Strictly anchors opposite edges in place so resizing can never drift or jump across the stage.
 */
export function computeFloatingResizeRectPure(
  orig: { x: number; y: number; w: number; h: number },
  edge: FloatingResizeEdge,
  dx: number,
  dy: number,
  bounds: WorkspaceBounds,
  minW = 260,
  minH = 180
): { x: number; y: number; w: number; h: number } {
  const pad = 6;
  const safeBoundsW = Math.max(320, bounds.width || 1000);
  const safeBoundsH = Math.max(240, bounds.height || 640);
  const effMinW = Math.min(minW, Math.max(180, safeBoundsW - pad * 2 - 4));
  const effMinH = Math.min(minH, Math.max(140, safeBoundsH - pad * 2 - 4));

  const origX = Math.max(pad, Math.min(safeBoundsW - effMinW - pad, Math.round(orig.x)));
  const origY = Math.max(pad, Math.min(safeBoundsH - effMinH - pad, Math.round(orig.y)));
  const origW = Math.max(effMinW, Math.min(safeBoundsW - pad - origX, Math.round(orig.w)));
  const origH = Math.max(effMinH, Math.min(safeBoundsH - pad - origY, Math.round(orig.h)));
  const origRight = origX + origW;
  const origBottom = origY + origH;

  let nextX = origX;
  let nextY = origY;
  let nextW = origW;
  let nextH = origH;

  if (edge.includes('e')) {
    const maxW = Math.max(effMinW, safeBoundsW - pad - origX);
    nextW = Math.max(effMinW, Math.min(maxW, Math.round(origW + dx)));
  } else if (edge.includes('w')) {
    const maxW = Math.max(effMinW, origRight - pad);
    nextW = Math.max(effMinW, Math.min(maxW, Math.round(origW - dx)));
    nextX = Math.max(pad, origRight - nextW);
  }

  if (edge.includes('s')) {
    const maxH = Math.max(effMinH, safeBoundsH - pad - origY);
    nextH = Math.max(effMinH, Math.min(maxH, Math.round(origH + dy)));
  } else if (edge.includes('n')) {
    const maxH = Math.max(effMinH, origBottom - pad);
    nextH = Math.max(effMinH, Math.min(maxH, Math.round(origH - dy)));
    nextY = Math.max(pad, origBottom - nextH);
  }

  return { x: nextX, y: nextY, w: nextW, h: nextH };
}

/**
 * Pure bottom-corner resize resolver ('sw' bottom-left and 'se' bottom-right).
 * Delegates to computeFloatingResizeRectPure for consistent anchoring and bounds safety.
 */
export function computeFloatingBottomResizeRectPure(
  orig: { x: number; y: number; w: number; h: number },
  edge: FloatingBottomResizeEdge,
  dx: number,
  dy: number,
  bounds: WorkspaceBounds,
  minW = 260,
  minH = 180
): { x: number; y: number; w: number; h: number } {
  return computeFloatingResizeRectPure(orig, edge, dx, dy, bounds, minW, minH);
}

/**
 * Computes clean desktop/tablet snap & size preset rectangles for floating windows.
 */
export function computeFloatingPresetRectPure(
  preset: FloatingSnapPreset,
  bounds: WorkspaceBounds,
  minW = 260,
  minH = 180
): { x: number; y: number; w: number; h: number } {
  const pad = 8;
  const gap = 8;
  const safeW = Math.max(320, bounds.width || 1000);
  const safeH = Math.max(240, bounds.height || 640);
  const availW = safeW - pad * 2;
  const availH = safeH - pad * 2;

  const raw = (() => {
    switch (preset) {
      case 'left-half':
        return { x: pad, y: pad, w: Math.round((availW - gap) / 2), h: availH };
      case 'right-half': {
        const w = Math.round((availW - gap) / 2);
        return { x: safeW - pad - w, y: pad, w, h: availH };
      }
      case 'top-half':
        return { x: pad, y: pad, w: availW, h: Math.round((availH - gap) / 2) };
      case 'bottom-half': {
        const h = Math.round((availH - gap) / 2);
        return { x: pad, y: safeH - pad - h, w: availW, h };
      }
      case 'compact': {
        const w = Math.min(availW, Math.max(minW, 380));
        const h = Math.min(availH, Math.max(minH, 290));
        return { x: Math.round((safeW - w) / 2), y: Math.round((safeH - h) / 2), w, h };
      }
      case 'wide': {
        const w = Math.min(availW, Math.max(minW, Math.round(availW * 0.74)));
        const h = Math.min(availH, Math.max(minH, Math.round(availH * 0.68)));
        return { x: Math.round((safeW - w) / 2), y: Math.round((safeH - h) / 2), w, h };
      }
      case 'tall': {
        const w = Math.min(availW, Math.max(minW, Math.min(480, Math.round(availW * 0.45))));
        const h = Math.min(availH, Math.max(minH, Math.round(availH * 0.88)));
        return { x: Math.round((safeW - w) / 2), y: Math.round((safeH - h) / 2), w, h };
      }
      case 'center': {
        const w = Math.min(availW, Math.max(minW, Math.round(availW * 0.66)));
        const h = Math.min(availH, Math.max(minH, Math.round(availH * 0.76)));
        return { x: Math.round((safeW - w) / 2), y: Math.round((safeH - h) / 2), w, h };
      }
      case 'standard':
      default: {
        const w = Math.min(availW, Math.max(minW, Math.min(560, Math.round(availW * 0.52))));
        const h = Math.min(availH, Math.max(minH, Math.min(440, Math.round(availH * 0.68))));
        return { x: Math.round((safeW - w) / 2), y: Math.round((safeH - h) / 2), w, h };
      }
    }
  })();

  return clampFloatingRect(raw, { width: safeW, height: safeH }, minW, minH);
}

/**
 * Creates a complete Canvas Study Group snapshot capturing:
 * - Active Split panes & ratios
 * - All Floating windows (with exact geometry, minimized/maximized, pinned, opacity, groupId)
 * - All Docked windows parked in the Bottom Dock
 * - Tab definitions (`savedTabs`) so restoring works even if tabs were closed later
 */
export function createOpenCanvasSavedGroupPure(
  prev: CanvasWorkspaceState,
  name: string
): CanvasSavedWorkspacePreset {
  const migrated = prev.splitTree ? prev : migrateCanvasWorkspaceV2ToV3(prev);
  const cleanName = name.trim() || `Study Group ${(migrated.savedWorkspaces?.length || 0) + 1}`;
  const splitIds = extractOrderedSplitTabIds(migrated);
  const dockedIds = extractOrderedDockedTabIds(migrated);
  const tabMap = new Map(migrated.tabs.map((t) => [t.id, t]));
  const floatingWindows: CanvasFloatingWindow[] = (migrated.floatingWindows || [])
    .filter((fw) => tabMap.has(fw.tabId))
    .map((fw) => ({ ...fw }));

  const referencedIds = new Set<string>([
    ...splitIds,
    ...dockedIds,
    ...floatingWindows.map((f) => f.tabId),
  ]);
  const savedTabs: CanvasTab[] = [];
  for (const id of referencedIds) {
    const tab = tabMap.get(id);
    if (tab && tab.kind !== 'launchpad') {
      savedTabs.push({ ...tab });
    }
  }

  const paneTabIds: [string | null, string | null, string | null, string | null] = [
    splitIds[0] || null,
    splitIds[1] || null,
    splitIds[2] || null,
    null,
  ];

  return {
    id: `cpreset-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: cleanName,
    createdAt: Date.now(),
    layoutMode:
      splitIds.length >= 3 ? 'triple' : splitIds.length === 2 ? 'dual-v' : 'single',
    paneTabIds,
    splitRatio: migrated.splitRatio ?? 50,
    secondarySplitRatio: migrated.secondarySplitRatio ?? migrated.openCanvasTopRowRatio ?? 60,
    openCanvasTopRowRatio: migrated.openCanvasTopRowRatio ?? migrated.secondarySplitRatio ?? 60,
    tripleLayoutOrientation: migrated.tripleLayoutOrientation,
    quadRatios: migrated.quadRatios ? { ...migrated.quadRatios } : undefined,
    floatingTabIds: floatingWindows.map((f) => f.tabId),
    floatingWindows,
    dockedTabIds: [...dockedIds],
    savedTabs,
    presentationMode: splitIds.length >= 2 ? 'split' : 'focus',
    splitTree: buildCanonicalSplitTree(
      splitIds,
      migrated.splitRatio ?? 50,
      migrated.openCanvasTopRowRatio ?? 60
    ),
    supportingTabIds: [...(migrated.supportingTabIds || [])],
    extendedWindows: (migrated.extendedWindows || []).map((e) => ({ ...e })),
    virtualViewport: migrated.virtualViewport ? { ...migrated.virtualViewport } : undefined,
    windowMetrics: migrated.windowMetrics ? structuredClone(migrated.windowMetrics) : undefined,
  };
}

/**
 * Restores a Canvas Study Group snapshot including Split panes, Floating windows,
 * AND Bottom Dock windows. Recreates any closed tabs from `savedTabs` without duplicating
 * tabs that are already open.
 */
export function restoreOpenCanvasSavedGroupPure(
  prev: CanvasWorkspaceState,
  preset: CanvasSavedWorkspacePreset,
  bounds: WorkspaceBounds = { width: 1100, height: 680 }
): CanvasWorkspaceState {
  const migrated = prev.splitTree ? prev : migrateCanvasWorkspaceV2ToV3(prev);
  const nextTabs: CanvasTab[] = [...migrated.tabs];
  const idRemap = new Map<string, string>();

  // Reconcile saved tabs: reuse existing tab by ID or (kind + entityId + url), or restore snapshot tab
  for (const snapTab of preset.savedTabs || []) {
    if (!snapTab || snapTab.kind === 'launchpad') continue;
    const byId = nextTabs.find((t) => t.id === snapTab.id);
    if (byId) {
      idRemap.set(snapTab.id, byId.id);
      continue;
    }
    const byIdentity = nextTabs.find(
      (t) =>
        t.kind === snapTab.kind &&
        t.entityId === snapTab.entityId &&
        (!snapTab.url || !t.url || t.url === snapTab.url)
    );
    if (byIdentity) {
      idRemap.set(snapTab.id, byIdentity.id);
      continue;
    }
    nextTabs.push({ ...snapTab });
    idRemap.set(snapTab.id, snapTab.id);
  }

  const validTabIds = new Set(nextTabs.filter((t) => t.kind !== 'launchpad').map((t) => t.id));
  const mapId = (id: string | null | undefined): string | null => {
    if (!id) return null;
    const mapped = idRemap.get(id) || id;
    return validTabIds.has(mapped) ? mapped : null;
  };

  // 1. Collect Split tab IDs (preferring splitTree leaves, falling back to paneTabIds)
  const rawSplitIds: string[] = [];
  const pushSplit = (id: string | null | undefined) => {
    const resolved = mapId(id);
    if (resolved && !rawSplitIds.includes(resolved)) rawSplitIds.push(resolved);
  };
  if (preset.splitTree) {
    for (const leaf of collectSplitLeaves(preset.splitTree)) {
      pushSplit(leaf.tabId);
    }
  }
  for (const pid of preset.paneTabIds || []) {
    pushSplit(pid);
  }

  // 2. Restore Floating windows (full metadata when saved, or legacy floatingTabIds fallback)
  const restoredFloats: CanvasFloatingWindow[] = [];
  const floatingIdSet = new Set<string>();
  const sourceFloats =
    Array.isArray(preset.floatingWindows) && preset.floatingWindows.length > 0
      ? preset.floatingWindows
      : (preset.floatingTabIds || []).map((tid, idx) => ({
          tabId: tid,
          x: 60 + idx * 24,
          y: 44 + idx * 24,
          w: Math.min(520, Math.round(bounds.width * 0.5)),
          h: Math.min(440, Math.round(bounds.height * 0.65)),
          zIndex: 42 + idx,
          minimized: false,
          maximized: false,
          opacity: 1,
        }));

  for (const fw of sourceFloats) {
    const resolvedId = mapId(fw.tabId);
    if (!resolvedId || floatingIdSet.has(resolvedId)) continue;
    floatingIdSet.add(resolvedId);
    const clamped = clampFloatingRect(
      { x: fw.x, y: fw.y, w: fw.w, h: fw.h },
      bounds
    );
    restoredFloats.push({
      ...fw,
      tabId: resolvedId,
      ...clamped,
    });
  }

  // Ensure splits do not duplicate floating tabs
  const splitIds = rawSplitIds.filter((id) => !floatingIdSet.has(id));
  const splitSet = new Set(splitIds);

  // 3. Restore Docked windows (excluding splits and floating windows)
  const restoredDockedIds: string[] = [];
  for (const did of preset.dockedTabIds || []) {
    const resolvedId = mapId(did);
    if (
      resolvedId &&
      !splitSet.has(resolvedId) &&
      !floatingIdSet.has(resolvedId) &&
      !restoredDockedIds.includes(resolvedId)
    ) {
      restoredDockedIds.push(resolvedId);
    }
  }

  // Wake all restored tabs out of hibernation
  const activeRestoredSet = new Set<string>([
    ...splitIds,
    ...floatingIdSet,
    ...restoredDockedIds,
  ]);
  const nextHibernated = (migrated.hibernatedTabIds || []).filter(
    (id) => !activeRestoredSet.has(id)
  );

  const nextState = applySplitOrderToWorkspace(
    {
      ...migrated,
      tabs: nextTabs,
      floatingWindows: restoredFloats,
      hibernatedTabIds: nextHibernated,
      windowMetrics: preset.windowMetrics
        ? structuredClone(preset.windowMetrics)
        : migrated.windowMetrics,
    },
    splitIds,
    {
      splitRatio2: preset.splitRatio ?? migrated.splitRatio ?? 50,
      topRowRatio:
        preset.openCanvasTopRowRatio ??
        preset.secondarySplitRatio ??
        migrated.openCanvasTopRowRatio ??
        60,
      dockedTabIds: restoredDockedIds,
      activeSlot: 0,
      focusSlot: 0,
      soloFullTabId: null,
      liveFullView: false,
    }
  );

  return pushFluidHistory(migrated, nextState);
}

export interface OpenCanvasSavedGroupSummary {
  splitCount: number;
  floatingCount: number;
  dockedCount: number;
  totalCount: number;
  splitTitles: string[];
  floatingTitles: string[];
  dockedTitles: string[];
}

/**
 * Updates an existing Saved Study Group snapshot in-place with the current
 * Split + Floating + Docked workspace arrangement while keeping its id & name.
 */
export function updateOpenCanvasSavedGroupSnapshotPure(
  prev: CanvasWorkspaceState,
  presetId: string
): CanvasWorkspaceState {
  const existing = (prev.savedWorkspaces || []).find((w) => w.id === presetId);
  if (!existing) return prev;
  const fresh = createOpenCanvasSavedGroupPure(prev, existing.name);
  const updated: CanvasSavedWorkspacePreset = {
    ...fresh,
    id: existing.id,
    name: existing.name,
    createdAt: Date.now(),
  };
  return {
    ...prev,
    savedWorkspaces: (prev.savedWorkspaces || []).map((w) =>
      w.id === presetId ? updated : w
    ),
  };
}

/**
 * Produces a structured breakdown of Split, Floating, and Docked windows inside
 * a Saved Study Group so UI managers can preview exact window contents before restoring.
 */
export function summarizeOpenCanvasSavedGroupPure(
  preset: CanvasSavedWorkspacePreset,
  liveTabs: CanvasTab[] = []
): OpenCanvasSavedGroupSummary {
  const titleById = new Map<string, string>();
  for (const t of liveTabs) {
    titleById.set(t.id, t.title || t.kind);
  }
  for (const t of preset.savedTabs || []) {
    if (!titleById.has(t.id)) {
      titleById.set(t.id, t.title || t.kind);
    }
  }
  const resolveTitle = (id: string) => titleById.get(id) || 'Study Window';

  const splitIds: string[] = [];
  const pushSplit = (id: string | null | undefined) => {
    if (id && !splitIds.includes(id)) splitIds.push(id);
  };
  if (preset.splitTree) {
    for (const leaf of collectSplitLeaves(preset.splitTree)) {
      pushSplit(leaf.tabId);
    }
  }
  for (const pid of preset.paneTabIds || []) {
    pushSplit(pid);
  }

  const floatIds: string[] = [];
  const sourceFloatIds =
    Array.isArray(preset.floatingWindows) && preset.floatingWindows.length > 0
      ? preset.floatingWindows.map((fw) => fw.tabId)
      : preset.floatingTabIds || [];
  for (const fid of sourceFloatIds) {
    if (fid && !floatIds.includes(fid)) floatIds.push(fid);
  }

  const floatSet = new Set(floatIds);
  const cleanSplitIds = splitIds.filter((id) => !floatSet.has(id));
  const splitSet = new Set(cleanSplitIds);

  const dockedIds: string[] = [];
  for (const did of preset.dockedTabIds || []) {
    if (did && !splitSet.has(did) && !floatSet.has(did) && !dockedIds.includes(did)) {
      dockedIds.push(did);
    }
  }

  return {
    splitCount: cleanSplitIds.length,
    floatingCount: floatIds.length,
    dockedCount: dockedIds.length,
    totalCount: cleanSplitIds.length + floatIds.length + dockedIds.length,
    splitTitles: cleanSplitIds.map(resolveTitle),
    floatingTitles: floatIds.map(resolveTitle),
    dockedTitles: dockedIds.map(resolveTitle),
  };
}



