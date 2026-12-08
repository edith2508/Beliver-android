import type {
  CanvasFloatingWindow,
  CanvasSplitNode,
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

/**
 * Extracts ordered unique split tab IDs (strictly capped at 3, excluding floating tabs).
 */
export function extractOrderedSplitTabIds(state: CanvasWorkspaceState): string[] {
  const validTabIds = new Set(state.tabs.filter((t) => t.kind !== 'launchpad').map((t) => t.id));
  const floatingIds = new Set((state.floatingWindows || []).map((f) => f.tabId));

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

  return ordered.slice(0, MAX_OPEN_CANVAS_SPLITS);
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
  }
): CanvasWorkspaceState {
  const validTabIds = new Set(state.tabs.filter((t) => t.kind !== 'launchpad').map((t) => t.id));
  const floatingSet = new Set((state.floatingWindows || []).map((f) => f.tabId));
  const cleanIds: string[] = [];
  for (const id of nextSplitIds) {
    if (id && validTabIds.has(id) && !floatingSet.has(id) && !cleanIds.includes(id)) {
      cleanIds.push(id);
    }
    if (cleanIds.length >= MAX_OPEN_CANVAS_SPLITS) break;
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
  const splitTabIds = extractOrderedSplitTabIds(state);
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

  // Only auto-default to virtual mode on ultra-narrow screens if the user has not explicitly chosen Shrink (false)
  const autoNarrowVirtual =
    state.openCanvasVirtual2 === undefined && bounds.width > 0 && bounds.width < 420;
  const twoSplitVirtualActive =
    mode === 'split-2' && (Boolean(state.openCanvasVirtual2) || autoNarrowVirtual);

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
  const edgeDockSide = state.openCanvasEdgeDockSide === 'left' ? 'left' : 'right';

  return {
    mode,
    splitTabIds,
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
 * Transitions any open tab cleanly between Split Stage (0/1/2/max-3), Focus Solo, and Floating Window.
 * Strict 3-Split cap:
 * - Moving a Floating tab into Split when 3 Splits already exist replaces targetSlot (default Slot 2)
 *   and shifts the displaced tab cleanly into Floating so zero playback/work is lost.
 */
export function moveTabBetweenSplitAndFloatPure(
  prev: CanvasWorkspaceState,
  tabId: string,
  targetMode: 'split' | 'floating' | 'focus',
  opts?: {
    slotIndex?: 0 | 1 | 2;
    virtual2?: boolean;
    bounds?: WorkspaceBounds;
    floatingPosition?: { x: number; y: number };
  }
): { nextState: CanvasWorkspaceState; displacedToFloatTitle?: string } {
  const migrated = prev.splitTree ? prev : migrateCanvasWorkspaceV2ToV3(prev);
  const tab = migrated.tabs.find((t) => t.id === tabId);
  if (!tab) return { nextState: migrated };

  const bounds = opts?.bounds || { width: 1100, height: 680 };
  const currentSplitIds = extractOrderedSplitTabIds(migrated);
  let nextFloats = [...(migrated.floatingWindows || [])];
  const nextHibernated = (migrated.hibernatedTabIds || []).filter((id) => id !== tabId);

  if (targetMode === 'floating') {
    const nextSplitIds = currentSplitIds.filter((id) => id !== tabId);
    const existing = nextFloats.find((f) => f.tabId === tabId);
    const maxZ = Math.max(40, ...nextFloats.map((f) => f.zIndex));
    if (existing) {
      nextFloats = nextFloats.map((f) =>
        f.tabId === tabId ? { ...f, minimized: false, zIndex: maxZ + 1 } : f
      );
    } else {
      nextFloats.push(createFloatingWindowEntry(tab, nextFloats, bounds, opts?.floatingPosition));
    }
    const nextState = pushFluidHistory(
      migrated,
      applySplitOrderToWorkspace(
        { ...migrated, floatingWindows: nextFloats, hibernatedTabIds: nextHibernated },
        nextSplitIds,
        {
          virtual2: nextSplitIds.length === 2 ? migrated.openCanvasVirtual2 : false,
          split3Focus: 'top-pair',
          soloFullTabId:
            migrated.openCanvasSoloFullTabId === tabId ? null : migrated.openCanvasSoloFullTabId,
        }
      )
    );
    return { nextState };
  }

  // Remove target from floating if it was floating
  nextFloats = nextFloats.filter((f) => f.tabId !== tabId);

  if (targetMode === 'focus') {
    const others = currentSplitIds.filter((id) => id !== tabId);
    for (const oid of others) {
      const oTab = migrated.tabs.find((t) => t.id === oid);
      if (oTab && !nextFloats.some((f) => f.tabId === oid)) {
        nextFloats.push(createFloatingWindowEntry(oTab, nextFloats, bounds));
      }
    }
    const nextState = pushFluidHistory(
      migrated,
      applySplitOrderToWorkspace(
        { ...migrated, floatingWindows: nextFloats, hibernatedTabIds: nextHibernated },
        [tabId],
        { activeSlot: 0, focusSlot: 0, virtual2: false, soloFullTabId: null, liveFullView: false }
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

  if (nextSplitIds.length < MAX_OPEN_CANVAS_SPLITS) {
    if (opts?.slotIndex !== undefined && opts.slotIndex <= nextSplitIds.length) {
      nextSplitIds.splice(opts.slotIndex, 0, tabId);
    } else {
      nextSplitIds.push(tabId);
    }
  } else {
    // Strictly 3 splits: replace requested slot or slot 2 (bottom/offscreen), floating the displaced tab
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

  const placedIdx = Math.max(0, nextSplitIds.indexOf(tabId)) as 0 | 1 | 2;
  const focusSlot: 0 | 1 =
    placedIdx === 1 ? 1 : placedIdx === 0 ? 0 : migrated.openCanvasFocusSlot === 1 ? 1 : 0;
  // When opening/replacing slot 2 directly while 3 splits exist, show top-pair by default unless explicitly targeting bottom
  const nextSplit3Focus: Split3FocusMode =
    nextSplitIds.length === 3
      ? opts?.slotIndex === 2
        ? 'bottom'
        : 'top-pair'
      : 'top-pair';

  return {
    displacedToFloatTitle,
    nextState: pushFluidHistory(
      migrated,
      applySplitOrderToWorkspace(
        { ...migrated, floatingWindows: nextFloats, hibernatedTabIds: nextHibernated },
        nextSplitIds,
        {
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
 * In-slot Switch Material ("Switch app"): swaps a specific split slot cleanly with another open tab,
 * placing any displaced split window into Floating rather than discarding it.
 */
export function switchSlotMaterialPure(
  prev: CanvasWorkspaceState,
  slotIndex: 0 | 1 | 2,
  targetTabId: string,
  bounds: WorkspaceBounds = { width: 1100, height: 680 }
): { nextState: CanvasWorkspaceState; displacedToFloatTitle?: string } {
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
    | 'floating'
    | 'replace-slot';
  slotIndex?: 0 | 1 | 2;
  virtual2?: boolean;
  bounds?: WorkspaceBounds;
}

/**
 * Opens (or focuses/moves) a material in Open Canvas while keeping top Chrome tab strip synchronized.
 * Strictly enforces MAX_OPEN_CANVAS_SPLITS = 3; if 3 splits are full and destination is generic 'auto'/'split',
 * cleanly opens as a Floating Window.
 */
export function openMaterialInOpenCanvasPure(
  prev: CanvasWorkspaceState,
  params: OpenInOpenCanvasInput
): {
  nextState: CanvasWorkspaceState;
  tab: CanvasTab;
  overflowedToFloat: boolean;
  displacedToFloatTitle?: string;
} {
  const migrated = prev.splitTree ? prev : migrateCanvasWorkspaceV2ToV3(prev);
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

  if (params.destination === 'floating') {
    const res = moveTabBetweenSplitAndFloatPure(baseState, tab.id, 'floating', { bounds });
    return { nextState: res.nextState, tab, overflowedToFloat: false };
  }

  if (params.destination === 'focus') {
    const res = moveTabBetweenSplitAndFloatPure(baseState, tab.id, 'focus', { bounds });
    return { nextState: res.nextState, tab, overflowedToFloat: false };
  }

  if (
    (params.destination === 'auto' || params.destination === 'split') &&
    !alreadyInSplit &&
    currentSplits.length >= MAX_OPEN_CANVAS_SPLITS &&
    params.slotIndex === undefined
  ) {
    const res = moveTabBetweenSplitAndFloatPure(baseState, tab.id, 'floating', { bounds });
    return { nextState: res.nextState, tab, overflowedToFloat: true };
  }

  let resolvedSlot: 0 | 1 | 2 | undefined = params.slotIndex;
  if (resolvedSlot === undefined) {
    if (params.destination === 'split-left') resolvedSlot = 0;
    else if (params.destination === 'split-right') resolvedSlot = currentSplits.length === 0 ? 0 : 1;
    else if (params.destination === 'split-bottom') resolvedSlot = currentSplits.length >= 2 ? 2 : 1;
  }

  const res = moveTabBetweenSplitAndFloatPure(baseState, tab.id, 'split', {
    slotIndex: resolvedSlot,
    virtual2: params.virtual2,
    bounds,
  });

  // Opening a 3rd item generically puts Top Pair [0, 1] active and newly added [2] tucked at Bottom Peek!
  let finalState = res.nextState;
  if (
    !alreadyInSplit &&
    currentSplits.length === 2 &&
    params.slotIndex === undefined &&
    params.destination !== 'split-bottom'
  ) {
    finalState = { ...finalState, openCanvasSplit3Focus: 'top-pair' };
  }

  return {
    nextState: finalState,
    tab,
    overflowedToFloat: false,
    displacedToFloatTitle: res.displacedToFloatTitle,
  };
}

/**
 * Closes a tab strictly from Chrome Tab Bar and automatically collapses split geometry (3->2->1->0)
 * or closes Floating window seamlessly.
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
      },
      nextSplits,
      {
        virtual2: nextSplits.length === 2 ? migrated.openCanvasVirtual2 : false,
        split3Focus: 'top-pair',
        soloFullTabId:
          migrated.openCanvasSoloFullTabId === tabId ? null : migrated.openCanvasSoloFullTabId,
      }
    )
  );
}

/**
 * Removes a resource window from the active Split / Floating stage while keeping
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

