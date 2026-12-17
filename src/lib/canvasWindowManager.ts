import { resolveVideoProgressKey, sortCanvasTabsWithPins } from './canvasHelpers';
import {
  ensureBoardHasCardForTab,
  ensureWorkspaceBoards,
  removeTabReferencesFromBoards,
} from './canvasBoardEngine';
import type {
  CanvasAudioPolicy,
  CanvasFloatingWindow,
  CanvasLaunchDestination,
  CanvasLayoutMode,
  CanvasQuadRatios,
  CanvasSavedWorkspacePreset,
  CanvasTab,
  CanvasTabGroupBy,
  CanvasTabKind,
  CanvasVideoSessionState,
  CanvasWorkspaceLayoutSnapshot,
  CanvasWorkspaceState,
  CanvasWorkspaceTemplateId,
  DocAnnotationKind,
  PdfHighlightAnnotation,
  Subject,
  SyllabusTopic,
} from '../types/study';

export type LegacyOrModernDestination =
  | CanvasLaunchDestination
  | 'focus'
  | 'active'
  | 'split'
  | 'triple'
  | 'dock';

export interface WorkspaceBounds {
  width: number;
  height: number;
}

export interface CanvasToolAdapter {
  kind: CanvasTabKind;
  label: string;
  description: string;
  supportsFloating: boolean;
  supportsSplit: boolean;
}

export const CANVAS_TOOL_REGISTRY: CanvasToolAdapter[] = [
  {
    kind: 'note',
    label: 'Notes',
    description: 'Rich editor with formulas, callouts, diagrams & source links',
    supportsFloating: true,
    supportsSplit: true,
  },
  {
    kind: 'a4',
    label: 'A4 Studio',
    description: 'Handwritten grid sheets, drafting geometry tools, sticky notes & stamps',
    supportsFloating: true,
    supportsSplit: true,
  },
  {
    kind: 'doc',
    label: 'Documents & PDFs',
    description: 'Pinch-zoom multi-page PDF, image & text viewer with highlights & citations',
    supportsFloating: true,
    supportsSplit: true,
  },
  {
    kind: 'youtube',
    label: 'YouTube Lecture',
    description: 'Persistent lecture player with A-B loop, checkpoints & auto-float',
    supportsFloating: true,
    supportsSplit: true,
  },
  {
    kind: 'web',
    label: 'Google Drive',
    description: 'Embedded Google Drive files, folders & Docs/Sheets/Slides previews',
    supportsFloating: true,
    supportsSplit: true,
  },
  {
    kind: 'flashcard',
    label: 'Flashcard Deck',
    description: '3D SM-2 active recall practice beside source notes',
    supportsFloating: true,
    supportsSplit: true,
  },
  {
    kind: 'mcq',
    label: 'MCQ Set',
    description: 'Caselet & exam drill runner with live score matrix',
    supportsFloating: true,
    supportsSplit: true,
  },
  {
    kind: 'quiz',
    label: 'Interactive Quiz',
    description: 'Mixed MCQ, True/False & short recall quiz with instant grading',
    supportsFloating: true,
    supportsSplit: true,
  },
  {
    kind: 'mindmap',
    label: 'Mind Map',
    description: 'Interactive hierarchical visual branch map with node summaries',
    supportsFloating: true,
    supportsSplit: true,
  },
  {
    kind: 'slides',
    label: 'Study Slides',
    description: 'Presentation slide outline deck with key takeaways & speaker notes',
    supportsFloating: true,
    supportsSplit: true,
  },
  {
    kind: 'cheatsheet',
    label: 'Cheat Sheet',
    description: 'Structured high-yield revision summary, formulas & exam traps',
    supportsFloating: true,
    supportsSplit: true,
  },
  {
    kind: 'launchpad',
    label: 'Launchpad',
    description: 'Persistent browser & launcher for notes, PDFs, lectures, decks & web links',
    supportsFloating: true,
    supportsSplit: true,
  },
];

export interface SmartWorkspaceTemplateSpec {
  id: CanvasWorkspaceTemplateId;
  name: string;
  description: string;
  layoutMode: CanvasLayoutMode;
  preferredKinds: CanvasTabKind[];
  splitRatio: number;
  secondarySplitRatio?: number;
}

export const BUILT_IN_WORKSPACE_TEMPLATES: SmartWorkspaceTemplateSpec[] = [
  {
    id: 'reading',
    name: 'Reading & Annotation',
    description: 'PDF / Study document side-by-side with Rich Notes',
    layoutMode: 'dual-v',
    preferredKinds: ['doc', 'note'],
    splitRatio: 54,
  },
  {
    id: 'lecture',
    name: 'Video Lecture Synthesis',
    description: 'YouTube lecture stacked with Reference PDF + Timestamp Notes',
    layoutMode: 'triple',
    preferredKinds: ['youtube', 'doc', 'note'],
    splitRatio: 46,
    secondarySplitRatio: 50,
  },
  {
    id: 'practice',
    name: 'Active Practice & Recall',
    description: '3-Column Drill: Notes, Flashcards, and MCQ Simulator',
    layoutMode: 'triple-col',
    preferredKinds: ['note', 'flashcard', 'mcq'],
    splitRatio: 34,
    secondarySplitRatio: 33,
  },
  {
    id: 'research',
    name: 'Drive & Resource Research',
    description: 'Google Drive reference paired with structured Note capture',
    layoutMode: 'dual-v',
    preferredKinds: ['web', 'note'],
    splitRatio: 50,
  },
  {
    id: 'revision',
    name: 'Full 4-Pane Revision Grid',
    description: '2×2 Quad Workstation: Notes, A4 Drafting, Flashcards & MCQs',
    layoutMode: 'quad',
    preferredKinds: ['note', 'a4', 'flashcard', 'mcq'],
    splitRatio: 50,
  },
  {
    id: 'custom',
    name: 'Clean Dual Workspace',
    description: 'Balanced 2-pane split ready for drag-and-drop',
    layoutMode: 'dual-v',
    preferredKinds: ['note', 'doc'],
    splitRatio: 52,
  },
];

export type PaneIndex4 = 0 | 1 | 2 | 3;

export function getVisiblePaneCount(mode: CanvasLayoutMode): 1 | 2 | 3 | 4 {
  if (mode === 'single') return 1;
  if (mode === 'triple' || mode === 'triple-col' || mode === 'triple-row') return 3;
  if (mode === 'quad') return 4;
  return 2;
}

function sanitizeQuadRatios(raw?: Partial<CanvasQuadRatios> | null): CanvasQuadRatios {
  const clamp = (v: unknown, def: number) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(80, Math.max(20, Math.round(n))) : def;
  };
  return {
    colPct: clamp(raw?.colPct, 50),
    leftRowPct: clamp(raw?.leftRowPct, 50),
    rightRowPct: clamp(raw?.rightRowPct, 50),
  };
}

function sanitizeLayoutMode(mode: unknown): CanvasLayoutMode {
  switch (mode) {
    case 'single':
    case 'dual-v':
    case 'dual-h':
    case 'triple-col':
    case 'triple-row':
    case 'triple':
    case 'oneplus-focus':
    case 'quad':
      return mode;
    default:
      return 'dual-v';
  }
}

export function normalizeCanvasWorkspace(
  raw?: Partial<CanvasWorkspaceState> | null
): CanvasWorkspaceState {
  const tabs = Array.isArray(raw?.tabs) ? raw!.tabs : [];
  const validIds = new Set(tabs.map((t) => t.id));
  const rawPanes = Array.isArray(raw?.paneTabIds) ? raw!.paneTabIds : [];
  const paneTabIds: [string | null, string | null, string | null, string | null] = [
    rawPanes[0] && validIds.has(rawPanes[0]) ? rawPanes[0] : tabs[0]?.id || null,
    rawPanes[1] && validIds.has(rawPanes[1]) ? rawPanes[1] : null,
    rawPanes[2] && validIds.has(rawPanes[2]) ? rawPanes[2] : null,
    rawPanes[3] && validIds.has(rawPanes[3]) ? rawPanes[3] : null,
  ];
  const activePaneIndex: PaneIndex4 =
    raw?.activePaneIndex === 1
      ? 1
      : raw?.activePaneIndex === 2
        ? 2
        : raw?.activePaneIndex === 3
          ? 3
          : 0;
  const layoutMode = sanitizeLayoutMode(raw?.layoutMode);

  const floatingWindows: CanvasFloatingWindow[] = (
    Array.isArray(raw?.floatingWindows) ? raw!.floatingWindows : []
  )
    .filter((fw) => fw && validIds.has(fw.tabId))
    .map((fw, idx) => ({
      ...fw,
      x: Math.max(8, Number.isFinite(fw.x) ? fw.x : 40 + idx * 24),
      y: Math.max(8, Number.isFinite(fw.y) ? fw.y : 40 + idx * 24),
      w: Math.max(260, Number.isFinite(fw.w) ? fw.w : 440),
      h: Math.max(190, Number.isFinite(fw.h) ? fw.h : 320),
      zIndex: Number.isFinite(fw.zIndex) ? fw.zIndex : 20 + idx,
      opacity:
        typeof fw.opacity === 'number' && Number.isFinite(fw.opacity)
          ? Math.min(1, Math.max(0.35, Number(fw.opacity.toFixed(2))))
          : 1,
      pinnedOnTop: Boolean(fw.pinnedOnTop),
      compactMode: Boolean(fw.compactMode),
      groupId: fw.groupId || undefined,
    }));

  const expandedPaneIndex: PaneIndex4 | null =
    raw?.expandedPaneIndex === 0 ||
    raw?.expandedPaneIndex === 1 ||
    raw?.expandedPaneIndex === 2 ||
    raw?.expandedPaneIndex === 3
      ? raw.expandedPaneIndex
      : null;

  const studioFullViewPaneIndex: PaneIndex4 | null =
    raw?.studioFullViewPaneIndex === 0 ||
    raw?.studioFullViewPaneIndex === 1 ||
    raw?.studioFullViewPaneIndex === 2 ||
    raw?.studioFullViewPaneIndex === 3
      ? raw.studioFullViewPaneIndex
      : null;

  const tripleLayoutOrientation: 'left-stack' | 'right-stack' =
    raw?.tripleLayoutOrientation === 'right-stack' ? 'right-stack' : 'left-stack';

  const baseNormalized: CanvasWorkspaceState = {
    tabs: sortCanvasTabsWithPins(tabs),
    paneTabIds,
    activePaneIndex,
    layoutMode,
    splitRatio: Math.min(85, Math.max(15, Number(raw?.splitRatio) || 54)),
    secondarySplitRatio: Math.min(60, Math.max(20, Number(raw?.secondarySplitRatio) || 33)),
    quadRatios: sanitizeQuadRatios(raw?.quadRatios),
    expandedPaneIndex,
    studioFullViewPaneIndex,
    tripleLayoutOrientation,
    viewMode: raw?.viewMode === 'board' ? 'board' : 'studio',
    presentationMode: raw?.presentationMode,
    splitTree: raw?.splitTree,
    activeSplitLeafId: raw?.activeSplitLeafId,
    expandedNodeId: raw?.expandedNodeId,
    supportingTabIds: Array.isArray(raw?.supportingTabIds) ? raw!.supportingTabIds : undefined,
    extendedWindows: Array.isArray(raw?.extendedWindows) ? raw!.extendedWindows : undefined,
    virtualViewport: raw?.virtualViewport,
    windowMetrics: raw?.windowMetrics,
    hibernatedTabIds: Array.isArray(raw?.hibernatedTabIds) ? raw!.hibernatedTabIds : undefined,
    canvasV3MigratedAt: raw?.canvasV3MigratedAt,
    activeBoardId: raw?.activeBoardId,
    boards: raw?.boards,
    videoProgressMap: raw?.videoProgressMap || {},
    videoSessions: raw?.videoSessions || {},
    videoAudioPolicy: raw?.videoAudioPolicy || 'pause-others',
    autoFloatPlayingVideo: raw?.autoFloatPlayingVideo !== false,
    autoFloatPausedVideo: Boolean(raw?.autoFloatPausedVideo),
    floatingWindows,
    windowSidebarOpen: Boolean(raw?.windowSidebarOpen),
    tabGroupBy: raw?.tabGroupBy || 'none',
    closedTabs: Array.isArray(raw?.closedTabs) ? raw!.closedTabs.slice(0, 15) : [],
    savedWorkspaces: Array.isArray(raw?.savedWorkspaces) ? raw!.savedWorkspaces : [],
    recentlyOpened: Array.isArray(raw?.recentlyOpened) ? raw!.recentlyOpened.slice(0, 20) : [],
    tabViewStates: raw?.tabViewStates || {},
    favoriteLaunchIds: Array.isArray(raw?.favoriteLaunchIds) ? raw!.favoriteLaunchIds : [],
    recentLaunchIds: Array.isArray(raw?.recentLaunchIds) ? raw!.recentLaunchIds.slice(0, 20) : [],
    materialLinks: Array.isArray(raw?.materialLinks) ? raw!.materialLinks : [],
    syncRules: Array.isArray(raw?.syncRules) ? raw!.syncRules : [],
    topicQuests: raw?.topicQuests || {},
    layoutHistory: Array.isArray(raw?.layoutHistory) ? raw!.layoutHistory.slice(-20) : [],
    layoutFuture: Array.isArray(raw?.layoutFuture) ? raw!.layoutFuture.slice(0, 20) : [],
    openCanvasVirtual2: raw?.openCanvasVirtual2,
    openCanvasFocusSlot: raw?.openCanvasFocusSlot,
    openCanvasTopRowRatio: raw?.openCanvasTopRowRatio,
    openCanvasSplit3Focus: raw?.openCanvasSplit3Focus,
    openCanvasSoloFullTabId: raw?.openCanvasSoloFullTabId ?? null,
    openCanvasLiveFullView: raw?.openCanvasLiveFullView,
    openCanvasEdgeDockSide: raw?.openCanvasEdgeDockSide,
    dockedTabIds: Array.isArray(raw?.dockedTabIds) ? raw!.dockedTabIds : [],
    canvasSettings: raw?.canvasSettings,
  };

  if (Array.isArray(raw?.boards) && raw!.boards.length === 0) {
    return {
      ...baseNormalized,
      boards: [],
      activeBoardId: '',
    };
  }

  const { boards, activeBoardId } = ensureWorkspaceBoards(baseNormalized);
  return {
    ...baseNormalized,
    boards,
    activeBoardId,
  };
}

export function normalizeDestination(dest?: LegacyOrModernDestination): CanvasLaunchDestination {
  if (dest === 'extended') return 'extended';
  if (dest === 'supporting') return 'supporting';
  if (dest === 'split') return 'new-pane';
  if (dest === 'triple') return 'new-pane';
  if (dest === 'floating') return 'floating';
  if (dest === 'new-tab') return 'new-tab';
  if (dest === 'new-pane') return 'new-pane';
  return 'active-pane';
}

export function clampFloatingRect(
  rect: { x: number; y: number; w: number; h: number },
  bounds: WorkspaceBounds,
  minW = 260,
  minH = 180
): { x: number; y: number; w: number; h: number } {
  const safeBoundsW = Math.max(320, bounds.width || 1000);
  const safeBoundsH = Math.max(240, bounds.height || 640);
  const w = Math.min(safeBoundsW - 12, Math.max(Math.min(minW, safeBoundsW - 16), Math.round(rect.w)));
  const h = Math.min(safeBoundsH - 12, Math.max(Math.min(minH, safeBoundsH - 16), Math.round(rect.h)));
  const x = Math.max(6, Math.min(safeBoundsW - w - 6, Math.round(rect.x)));
  const y = Math.max(6, Math.min(safeBoundsH - h - 6, Math.round(rect.y)));
  return { x, y, w, h };
}

export function computeDefaultLaunchpadFloatRect(
  bounds: WorkspaceBounds
): { x: number; y: number; w: number; h: number } {
  const safeW = Math.max(320, bounds.width || 1000);
  const safeH = Math.max(260, bounds.height || 640);
  const targetW = Math.min(Math.max(340, Math.round(safeW * 0.66)), 740, safeW - 24);
  const targetH = Math.min(Math.max(320, Math.round(safeH * 0.82)), 620, safeH - 24);
  const targetX = Math.max(12, safeW - targetW - 18);
  const targetY = Math.max(12, Math.round((safeH - targetH) / 2));
  return clampFloatingRect(
    { x: targetX, y: targetY, w: targetW, h: targetH },
    { width: safeW, height: safeH },
    320,
    280
  );
}

export function snapFloatingRect(
  rect: { x: number; y: number; w: number; h: number },
  bounds: WorkspaceBounds,
  threshold = 18
): { rect: { x: number; y: number; w: number; h: number }; snappedSide?: 'left' | 'right' | 'top' | 'bottom' } {
  const safeBoundsW = Math.max(320, bounds.width || 1000);
  const safeBoundsH = Math.max(240, bounds.height || 640);
  const next = { ...rect };
  let snappedSide: 'left' | 'right' | 'top' | 'bottom' | undefined;

  if (next.x <= threshold) {
    next.x = 8;
    snappedSide = 'left';
  } else if (safeBoundsW - (next.x + next.w) <= threshold) {
    next.x = Math.max(8, safeBoundsW - next.w - 8);
    snappedSide = 'right';
  }

  if (next.y <= threshold) {
    next.y = 8;
    snappedSide = snappedSide || 'top';
  } else if (safeBoundsH - (next.y + next.h) <= threshold) {
    next.y = Math.max(8, safeBoundsH - next.h - 8);
    snappedSide = snappedSide || 'bottom';
  }

  return { rect: clampFloatingRect(next, bounds), snappedSide };
}

export function snapFloatingRectWithSiblings(params: {
  rect: { x: number; y: number; w: number; h: number };
  bounds: WorkspaceBounds;
  siblings: CanvasFloatingWindow[];
  movingTabId: string;
  threshold?: number;
}): {
  rect: { x: number; y: number; w: number; h: number };
  snappedSide?: 'left' | 'right' | 'top' | 'bottom';
  guides: Array<{ axis: 'x' | 'y'; pos: number }>;
} {
  const threshold = params.threshold ?? 14;
  const edgeSnapped = snapFloatingRect(params.rect, params.bounds, threshold);
  const next = { ...edgeSnapped.rect };
  const guides: Array<{ axis: 'x' | 'y'; pos: number }> = [];

  for (const sib of params.siblings) {
    if (sib.tabId === params.movingTabId || sib.minimized) continue;
    // Horizontal alignments (x)
    const xCandidates = [
      { target: sib.x, applyX: sib.x, guide: sib.x },
      { target: sib.x + sib.w + 8, applyX: sib.x + sib.w + 8, guide: sib.x + sib.w },
      { target: sib.x - next.w - 8, applyX: sib.x - next.w - 8, guide: sib.x },
      { target: sib.x + sib.w - next.w, applyX: sib.x + sib.w - next.w, guide: sib.x + sib.w },
    ];
    for (const cand of xCandidates) {
      if (Math.abs(next.x - cand.target) <= threshold) {
        next.x = cand.applyX;
        guides.push({ axis: 'x', pos: cand.guide });
        break;
      }
    }

    // Vertical alignments (y)
    const yCandidates = [
      { target: sib.y, applyY: sib.y, guide: sib.y },
      { target: sib.y + sib.h + 8, applyY: sib.y + sib.h + 8, guide: sib.y + sib.h },
      { target: sib.y - next.h - 8, applyY: sib.y - next.h - 8, guide: sib.y },
      { target: sib.y + sib.h - next.h, applyY: sib.y + sib.h - next.h, guide: sib.y + sib.h },
    ];
    for (const cand of yCandidates) {
      if (Math.abs(next.y - cand.target) <= threshold) {
        next.y = cand.applyY;
        guides.push({ axis: 'y', pos: cand.guide });
        break;
      }
    }
  }

  return {
    rect: clampFloatingRect(next, params.bounds),
    snappedSide: edgeSnapped.snappedSide,
    guides,
  };
}

export function getNextFloatingZIndex(windows: CanvasFloatingWindow[] = []): number {
  let maxZ = 20;
  for (const w of windows) {
    if (w.zIndex > maxZ) maxZ = w.zIndex;
  }
  return maxZ + 1;
}

export function bringFloatingWindowToFront(
  windows: CanvasFloatingWindow[] = [],
  tabId: string
): CanvasFloatingWindow[] {
  const nextZ = getNextFloatingZIndex(windows);
  return windows.map((w) => (w.tabId === tabId ? { ...w, zIndex: nextZ } : w));
}

export function sendFloatingWindowToBack(
  windows: CanvasFloatingWindow[] = [],
  tabId: string
): CanvasFloatingWindow[] {
  let minZ = 20;
  for (const w of windows) {
    if (w.tabId !== tabId && w.zIndex < minZ) minZ = w.zIndex;
  }
  return windows.map((w) => (w.tabId === tabId ? { ...w, zIndex: Math.max(10, minZ - 1) } : w));
}

export function toggleFloatingPinOnTop(
  windows: CanvasFloatingWindow[] = [],
  tabId: string
): CanvasFloatingWindow[] {
  return windows.map((w) =>
    w.tabId === tabId ? { ...w, pinnedOnTop: !w.pinnedOnTop } : w
  );
}

export function toggleFloatingCompactMode(
  windows: CanvasFloatingWindow[] = [],
  tabId: string
): CanvasFloatingWindow[] {
  return windows.map((w) =>
    w.tabId === tabId ? { ...w, compactMode: !w.compactMode } : w
  );
}

export function setFloatingWindowGroup(
  windows: CanvasFloatingWindow[] = [],
  tabId: string,
  groupId: string | undefined
): CanvasFloatingWindow[] {
  return windows.map((w) =>
    w.tabId === tabId ? { ...w, groupId: groupId || undefined } : w
  );
}

export function isVideoPlayingForTab(
  state: CanvasWorkspaceState,
  tab: CanvasTab | undefined
): boolean {
  if (!tab || tab.kind !== 'youtube') return false;
  const key = resolveVideoProgressKey(tab);
  const session = state.videoSessions?.[key] || state.videoSessions?.[tab.id];
  return session?.playbackState === 'playing';
}

export function applyAutoFloatForDisplacedVideos(
  prevState: CanvasWorkspaceState,
  nextState: CanvasWorkspaceState,
  bounds: WorkspaceBounds = { width: 1100, height: 680 }
): CanvasWorkspaceState {
  const prevVisibleCount = getVisiblePaneCount(prevState.layoutMode);
  const nextVisibleCount = getVisiblePaneCount(nextState.layoutMode);
  const prevVisibleIds = new Set(
    prevState.paneTabIds.slice(0, prevVisibleCount).filter(Boolean) as string[]
  );
  const nextVisibleIds = new Set(
    nextState.paneTabIds.slice(0, nextVisibleCount).filter(Boolean) as string[]
  );

  const nextTabIds = new Set(nextState.tabs.map((t) => t.id));
  const floatingMap = new Map((nextState.floatingWindows || []).map((w) => [w.tabId, w]));
  let changed = false;

  for (const [tabId, fw] of floatingMap.entries()) {
    if (nextVisibleIds.has(tabId) && fw.autoFloatedVideo) {
      floatingMap.delete(tabId);
      changed = true;
    }
  }

  for (const tabId of prevVisibleIds) {
    if (nextVisibleIds.has(tabId) || !nextTabIds.has(tabId)) continue;
    if (floatingMap.has(tabId)) continue;
    const tab = nextState.tabs.find((t) => t.id === tabId);
    if (!tab || tab.kind !== 'youtube') continue;

    const playing = isVideoPlayingForTab(nextState, tab);
    const shouldFloat =
      (playing && nextState.autoFloatPlayingVideo !== false) ||
      (!playing && Boolean(nextState.autoFloatPausedVideo));

    if (shouldFloat) {
      const miniW = Math.min(360, Math.max(280, Math.round(bounds.width * 0.34)));
      const miniH = Math.min(270, Math.max(210, Math.round(bounds.height * 0.38)));
      const offset = (floatingMap.size % 4) * 18;
      const rect = clampFloatingRect(
        {
          x: Math.max(12, bounds.width - miniW - 18 - offset),
          y: Math.max(12, bounds.height - miniH - 18 - offset),
          w: miniW,
          h: miniH,
        },
        bounds
      );
      floatingMap.set(tabId, {
        tabId,
        ...rect,
        zIndex: getNextFloatingZIndex(Array.from(floatingMap.values())),
        minimized: false,
        maximized: false,
        autoFloatedVideo: true,
        pinnedOnTop: true,
      });
      changed = true;
    }
  }

  if (!changed) return nextState;
  return { ...nextState, floatingWindows: Array.from(floatingMap.values()) };
}

export function captureWorkspaceLayoutSnapshot(
  state: CanvasWorkspaceState
): CanvasWorkspaceLayoutSnapshot {
  return {
    layoutMode: state.layoutMode,
    paneTabIds: [...state.paneTabIds] as [string | null, string | null, string | null, string | null],
    activePaneIndex: state.activePaneIndex,
    splitRatio: state.splitRatio,
    secondarySplitRatio: state.secondarySplitRatio,
    tripleLayoutOrientation: state.tripleLayoutOrientation,
    quadRatios: state.quadRatios ? { ...state.quadRatios } : undefined,
    viewMode: state.viewMode,
  };
}

export function pushWorkspaceLayoutHistory(
  prevState: CanvasWorkspaceState,
  nextState: CanvasWorkspaceState,
  maxDepth = 20
): CanvasWorkspaceState {
  const prevSnap = captureWorkspaceLayoutSnapshot(prevState);
  const nextSnap = captureWorkspaceLayoutSnapshot(nextState);
  if (JSON.stringify(prevSnap) === JSON.stringify(nextSnap)) return nextState;
  return {
    ...nextState,
    layoutHistory: [...(prevState.layoutHistory || []).slice(-(maxDepth - 1)), prevSnap],
    layoutFuture: [],
  };
}

export function undoWorkspaceLayout(state: CanvasWorkspaceState): CanvasWorkspaceState {
  const history = state.layoutHistory || [];
  if (history.length === 0) return state;
  const target = history[history.length - 1];
  const currentSnap = captureWorkspaceLayoutSnapshot(state);
  const validIds = new Set(state.tabs.map((t) => t.id));
  const restoredPanes: [string | null, string | null, string | null, string | null] = [
    target.paneTabIds[0] && validIds.has(target.paneTabIds[0]) ? target.paneTabIds[0] : state.paneTabIds[0],
    target.paneTabIds[1] && validIds.has(target.paneTabIds[1]) ? target.paneTabIds[1] : null,
    target.paneTabIds[2] && validIds.has(target.paneTabIds[2]) ? target.paneTabIds[2] : null,
    target.paneTabIds[3] && validIds.has(target.paneTabIds[3]) ? target.paneTabIds[3] : null,
  ];
  return {
    ...state,
    layoutMode: target.layoutMode,
    paneTabIds: restoredPanes,
    activePaneIndex: target.activePaneIndex,
    splitRatio: target.splitRatio,
    secondarySplitRatio: target.secondarySplitRatio ?? state.secondarySplitRatio,
    tripleLayoutOrientation: target.tripleLayoutOrientation ?? state.tripleLayoutOrientation,
    quadRatios: target.quadRatios ?? state.quadRatios,
    viewMode: target.viewMode ?? state.viewMode,
    expandedPaneIndex: null,
    studioFullViewPaneIndex: null,
    layoutHistory: history.slice(0, -1),
    layoutFuture: [currentSnap, ...(state.layoutFuture || []).slice(0, 19)],
  };
}

export function redoWorkspaceLayout(state: CanvasWorkspaceState): CanvasWorkspaceState {
  const future = state.layoutFuture || [];
  if (future.length === 0) return state;
  const target = future[0];
  const currentSnap = captureWorkspaceLayoutSnapshot(state);
  const validIds = new Set(state.tabs.map((t) => t.id));
  const restoredPanes: [string | null, string | null, string | null, string | null] = [
    target.paneTabIds[0] && validIds.has(target.paneTabIds[0]) ? target.paneTabIds[0] : state.paneTabIds[0],
    target.paneTabIds[1] && validIds.has(target.paneTabIds[1]) ? target.paneTabIds[1] : null,
    target.paneTabIds[2] && validIds.has(target.paneTabIds[2]) ? target.paneTabIds[2] : null,
    target.paneTabIds[3] && validIds.has(target.paneTabIds[3]) ? target.paneTabIds[3] : null,
  ];
  return {
    ...state,
    layoutMode: target.layoutMode,
    paneTabIds: restoredPanes,
    activePaneIndex: target.activePaneIndex,
    splitRatio: target.splitRatio,
    secondarySplitRatio: target.secondarySplitRatio ?? state.secondarySplitRatio,
    tripleLayoutOrientation: target.tripleLayoutOrientation ?? state.tripleLayoutOrientation,
    quadRatios: target.quadRatios ?? state.quadRatios,
    viewMode: target.viewMode ?? state.viewMode,
    expandedPaneIndex: null,
    studioFullViewPaneIndex: null,
    layoutHistory: [...(state.layoutHistory || []).slice(-19), currentSnap],
    layoutFuture: future.slice(1),
  };
}

export function openItemInCanvasState(
  prev: CanvasWorkspaceState,
  params: {
    kind: CanvasTabKind;
    entityId: string;
    title: string;
    url?: string;
    subjectId?: string;
    topicId?: string;
    temporary?: boolean;
    targetPane?: LegacyOrModernDestination;
    bounds?: WorkspaceBounds;
  }
): CanvasWorkspaceState {
  const normalized = normalizeCanvasWorkspace(prev);
  const destination = normalizeDestination(params.targetPane);
  const bounds = params.bounds || { width: 1100, height: 680 };

  const existing = normalized.tabs.find(
    (t) =>
      t.kind === params.kind &&
      t.entityId === params.entityId &&
      (!params.url || t.url === params.url)
  );
  const tab: CanvasTab = existing || {
    id:
      params.kind === 'launchpad'
        ? 'ctab-launchpad'
        : `ctab-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    kind: params.kind,
    entityId: params.entityId,
    title: params.title,
    url: params.url,
    subjectId: params.subjectId,
    topicId: params.topicId,
    temporary: params.temporary,
    pinned: false,
  };

  const tabs = existing ? normalized.tabs : sortCanvasTabsWithPins([...normalized.tabs, tab]);
  const paneTabIds: [string | null, string | null, string | null, string | null] = [
    ...normalized.paneTabIds,
  ];
  let layoutMode = normalized.layoutMode;
  let activePaneIndex: PaneIndex4 = normalized.activePaneIndex;
  let floatingWindows = [...(normalized.floatingWindows || [])];

  if (destination === 'floating') {
    const alreadyFloating = floatingWindows.find((fw) => fw.tabId === tab.id);
    if (alreadyFloating) {
      floatingWindows = bringFloatingWindowToFront(
        floatingWindows.map((fw) =>
          fw.tabId === tab.id ? { ...fw, minimized: false, autoFloatedVideo: false } : fw
        ),
        tab.id
      );
    } else {
      const idx = floatingWindows.length;
      const defaultW =
        tab.kind === 'youtube'
          ? 400
          : tab.kind === 'launchpad'
            ? Math.min(620, Math.round(bounds.width * 0.58))
            : Math.min(540, Math.round(bounds.width * 0.52));
      const defaultH =
        tab.kind === 'youtube' ? 336 : Math.min(460, Math.round(bounds.height * 0.7));
      const rect = clampFloatingRect(
        {
          x: 64 + (idx % 5) * 28,
          y: 36 + (idx % 5) * 28,
          w: defaultW,
          h: defaultH,
        },
        bounds
      );
      floatingWindows.push({
        tabId: tab.id,
        ...rect,
        zIndex: getNextFloatingZIndex(floatingWindows),
        minimized: false,
        maximized: false,
        autoFloatedVideo: false,
      });
    }
  } else if (destination === 'new-pane') {
    floatingWindows = floatingWindows.filter((fw) => fw.tabId !== tab.id);
    if (layoutMode === 'single') {
      layoutMode = 'dual-v';
      paneTabIds[1] = tab.id;
      activePaneIndex = 1;
    } else if (layoutMode !== 'triple' && params.targetPane === 'triple') {
      layoutMode = 'triple';
      paneTabIds[2] = tab.id;
      activePaneIndex = 2;
    } else if (
      layoutMode === 'dual-v' ||
      layoutMode === 'dual-h' ||
      layoutMode === 'oneplus-focus'
    ) {
      // If pane 1 empty assign pane 1; if both occupied expand smoothly into triple!
      if (!paneTabIds[1]) {
        paneTabIds[1] = tab.id;
        activePaneIndex = 1;
      } else if (!paneTabIds.includes(tab.id)) {
        layoutMode = 'triple';
        paneTabIds[2] = tab.id;
        activePaneIndex = 2;
      } else {
        const idx = paneTabIds.indexOf(tab.id);
        activePaneIndex = (idx >= 0 ? idx : 1) as PaneIndex4;
      }
    } else if (layoutMode === 'triple' || layoutMode === 'triple-col' || layoutMode === 'triple-row') {
      const emptySlot = ([0, 1, 2] as PaneIndex4[]).find((i) => !paneTabIds[i]);
      if (emptySlot !== undefined) {
        paneTabIds[emptySlot] = tab.id;
        activePaneIndex = emptySlot;
      } else if (!paneTabIds.includes(tab.id)) {
        layoutMode = 'quad';
        paneTabIds[3] = tab.id;
        activePaneIndex = 3;
      } else {
        const targetIdx: PaneIndex4 = activePaneIndex === 0 ? 1 : 2;
        paneTabIds[targetIdx] = tab.id;
        activePaneIndex = targetIdx;
      }
    } else {
      // quad: fill empty or swap next slot
      const emptySlot = ([0, 1, 2, 3] as PaneIndex4[]).find((i) => !paneTabIds[i]);
      const targetIdx: PaneIndex4 = emptySlot ?? ((activePaneIndex + 1) % 4 as PaneIndex4);
      paneTabIds[targetIdx] = tab.id;
      activePaneIndex = targetIdx;
    }
  } else if (destination === 'new-tab') {
    const visibleIdx = paneTabIds
      .slice(0, getVisiblePaneCount(layoutMode))
      .findIndex((id) => id === tab.id);
    if (visibleIdx >= 0) {
      activePaneIndex = visibleIdx as PaneIndex4;
    } else {
      floatingWindows = floatingWindows.filter((fw) => fw.tabId !== tab.id);
      paneTabIds[activePaneIndex] = tab.id;
    }
  } else {
    floatingWindows = floatingWindows.filter((fw) => fw.tabId !== tab.id);
    paneTabIds[activePaneIndex] = tab.id;
  }

  const recentlyOpened =
    params.kind === 'launchpad'
      ? normalized.recentlyOpened || []
      : [
          {
            kind: tab.kind,
            entityId: tab.entityId,
            title: tab.title,
            url: tab.url,
            subjectId: tab.subjectId,
            topicId: tab.topicId,
            openedAt: Date.now(),
          },
          ...(normalized.recentlyOpened || []).filter(
            (r) => !(r.kind === tab.kind && r.entityId === tab.entityId && r.url === tab.url)
          ),
        ].slice(0, 20);

  const nextBoards = (normalized.boards || []).map((b) =>
    b.id === normalized.activeBoardId ? ensureBoardHasCardForTab(b, tab) : b
  );

  const draft: CanvasWorkspaceState = {
    ...normalized,
    tabs,
    paneTabIds,
    layoutMode,
    activePaneIndex,
    floatingWindows,
    boards: nextBoards,
    recentlyOpened,
  };

  return applyAutoFloatForDisplacedVideos(normalized, draft, bounds);
}

export function floatTabWindowState(
  prev: CanvasWorkspaceState,
  tabId: string,
  bounds: WorkspaceBounds = { width: 1100, height: 680 },
  options?: { autoFloatedVideo?: boolean }
): CanvasWorkspaceState {
  const normalized = normalizeCanvasWorkspace(prev);
  const tab = normalized.tabs.find((t) => t.id === tabId);
  if (!tab) return normalized;

  const existing = (normalized.floatingWindows || []).find((fw) => fw.tabId === tabId);
  if (existing) {
    return {
      ...normalized,
      floatingWindows: bringFloatingWindowToFront(
        (normalized.floatingWindows || []).map((fw) =>
          fw.tabId === tabId ? { ...fw, minimized: false } : fw
        ),
        tabId
      ),
    };
  }

  const floatingSet = new Set((normalized.floatingWindows || []).map((fw) => fw.tabId));
  floatingSet.add(tabId);
  const paneTabIds: [string | null, string | null, string | null, string | null] = [
    ...normalized.paneTabIds,
  ];
  for (let i = 0; i < 4; i += 1) {
    if (paneTabIds[i] === tabId) {
      const replacement = normalized.tabs.find(
        (t) =>
          t.id !== tabId &&
          !floatingSet.has(t.id) &&
          !paneTabIds.some((pid, pIdx) => pIdx !== i && pid === t.id)
      );
      paneTabIds[i] = replacement?.id || null;
    }
  }

  const idx = (normalized.floatingWindows || []).length;
  const w =
    tab.kind === 'youtube'
      ? 400
      : tab.kind === 'launchpad'
        ? Math.min(620, Math.round(bounds.width * 0.58))
        : Math.min(540, Math.round(bounds.width * 0.5));
  const h = tab.kind === 'youtube' ? 336 : Math.min(440, Math.round(bounds.height * 0.66));
  const rect = clampFloatingRect(
    {
      x: Math.max(16, Math.round((bounds.width - w) / 2) + (idx % 4) * 20),
      y: Math.max(16, 40 + (idx % 4) * 20),
      w,
      h,
    },
    bounds
  );

  const nextFloating: CanvasFloatingWindow = {
    tabId,
    ...rect,
    zIndex: getNextFloatingZIndex(normalized.floatingWindows),
    minimized: false,
    maximized: false,
    autoFloatedVideo: Boolean(options?.autoFloatedVideo),
    pinnedOnTop: Boolean(options?.autoFloatedVideo),
  };

  return {
    ...normalized,
    paneTabIds,
    floatingWindows: [...(normalized.floatingWindows || []), nextFloating],
  };
}

export function dockFloatingWindowToPaneState(
  prev: CanvasWorkspaceState,
  tabId: string,
  paneIndex?: PaneIndex4,
  bounds: WorkspaceBounds = { width: 1100, height: 680 }
): CanvasWorkspaceState {
  const normalized = normalizeCanvasWorkspace(prev);
  const targetPane = paneIndex ?? normalized.activePaneIndex;
  const paneTabIds: [string | null, string | null, string | null, string | null] = [
    ...normalized.paneTabIds,
  ];
  paneTabIds[targetPane] = tabId;

  let layoutMode = normalized.layoutMode;
  if (targetPane === 1 && layoutMode === 'single') layoutMode = 'dual-v';
  if (
    targetPane === 2 &&
    layoutMode !== 'triple' &&
    layoutMode !== 'triple-col' &&
    layoutMode !== 'triple-row' &&
    layoutMode !== 'quad'
  ) {
    layoutMode = 'triple';
  }
  if (targetPane === 3) layoutMode = 'quad';

  const floatingWindows = (normalized.floatingWindows || []).filter((fw) => fw.tabId !== tabId);

  const draft: CanvasWorkspaceState = {
    ...normalized,
    layoutMode,
    paneTabIds,
    activePaneIndex: targetPane,
    floatingWindows,
  };
  return applyAutoFloatForDisplacedVideos(normalized, draft, bounds);
}

export function closeTabAndUpdateState(
  prev: CanvasWorkspaceState,
  tabId: string
): { nextState: CanvasWorkspaceState; closedTab: CanvasTab | null } {
  const normalized = normalizeCanvasWorkspace(prev);
  const targetTab = normalized.tabs.find((t) => t.id === tabId) || null;
  const tabs = normalized.tabs.filter((t) => t.id !== tabId);
  const floatingWindows = (normalized.floatingWindows || []).filter((fw) => fw.tabId !== tabId);
  const floatingSet = new Set(floatingWindows.map((fw) => fw.tabId));

  const fallbackPool = tabs.filter((t) => !floatingSet.has(t.id) && t.kind !== 'launchpad');
  const paneTabIds: [string | null, string | null, string | null, string | null] = [
    ...normalized.paneTabIds,
  ];
  for (let i = 0; i < 4; i += 1) {
    if (paneTabIds[i] === tabId) {
      const replacement = fallbackPool.find(
        (t) => !paneTabIds.some((pid, pIdx) => pIdx !== i && pid === t.id)
      );
      paneTabIds[i] = replacement?.id || fallbackPool[0]?.id || null;
    }
  }

  const closedTabs =
    targetTab && targetTab.kind !== 'launchpad'
      ? [targetTab, ...(normalized.closedTabs || []).filter((t) => t.id !== targetTab.id)].slice(
          0,
          15
        )
      : normalized.closedTabs || [];

  const nextViewStates = { ...(normalized.tabViewStates || {}) };
  delete nextViewStates[tabId];

  const nextBoards = removeTabReferencesFromBoards(normalized.boards || [], tabId);

  return {
    closedTab: targetTab,
    nextState: {
      ...normalized,
      tabs,
      paneTabIds,
      floatingWindows,
      boards: nextBoards,
      closedTabs,
      tabViewStates: nextViewStates,
    },
  };
}

export function reopenClosedTabFromStack(
  prev: CanvasWorkspaceState,
  tabId?: string
): { nextState: CanvasWorkspaceState; reopened: CanvasTab | null } {
  const normalized = normalizeCanvasWorkspace(prev);
  const stack = normalized.closedTabs || [];
  if (stack.length === 0) return { nextState: normalized, reopened: null };

  const target = tabId ? stack.find((t) => t.id === tabId) || stack[0] : stack[0];
  const remainingClosed = stack.filter((t) => t.id !== target.id);
  const exists = normalized.tabs.some((t) => t.id === target.id);
  const tabs = sortCanvasTabsWithPins(exists ? normalized.tabs : [...normalized.tabs, target]);
  const paneTabIds: [string | null, string | null, string | null, string | null] = [
    ...normalized.paneTabIds,
  ];
  paneTabIds[normalized.activePaneIndex] = target.id;
  const nextBoards = (normalized.boards || []).map((b) =>
    b.id === normalized.activeBoardId ? ensureBoardHasCardForTab(b, target) : b
  );

  const draft: CanvasWorkspaceState = {
    ...normalized,
    tabs,
    paneTabIds,
    boards: nextBoards,
    closedTabs: remainingClosed,
  };
  return {
    reopened: target,
    nextState: applyAutoFloatForDisplacedVideos(normalized, draft),
  };
}

export function restoreRecentlyClosedAsFloating(
  prev: CanvasWorkspaceState,
  tabId?: string,
  bounds: WorkspaceBounds = { width: 1100, height: 680 }
): CanvasWorkspaceState {
  const normalized = normalizeCanvasWorkspace(prev);
  const stack = normalized.closedTabs || [];
  if (stack.length === 0) return normalized;
  const target = tabId ? stack.find((t) => t.id === tabId) || stack[0] : stack[0];
  const remaining = stack.filter((t) => t.id !== target.id);
  const tabs = sortCanvasTabsWithPins(
    normalized.tabs.some((t) => t.id === target.id) ? normalized.tabs : [...normalized.tabs, target]
  );
  const withTab: CanvasWorkspaceState = {
    ...normalized,
    tabs,
    closedTabs: remaining,
  };
  return floatTabWindowState(withTab, target.id, bounds);
}

export function reorderCanvasTabs(
  tabs: CanvasTab[],
  dragTabId: string,
  targetTabId: string
): CanvasTab[] {
  if (dragTabId === targetTabId) return tabs;
  const dragIdx = tabs.findIndex((t) => t.id === dragTabId);
  const targetIdx = tabs.findIndex((t) => t.id === targetTabId);
  if (dragIdx < 0 || targetIdx < 0) return tabs;
  const copy = [...tabs];
  const [item] = copy.splice(dragIdx, 1);
  copy.splice(targetIdx, 0, item);
  return sortCanvasTabsWithPins(copy);
}

export function groupAndSortTabs(
  tabs: CanvasTab[],
  groupBy: CanvasTabGroupBy,
  subjects: Subject[],
  topics: SyllabusTopic[]
): Array<{ groupKey: string; groupLabel: string; tabs: CanvasTab[] }> {
  const ordered = sortCanvasTabsWithPins(tabs);
  if (groupBy === 'none') {
    return [{ groupKey: 'all', groupLabel: '', tabs: ordered }];
  }

  const subjectMap = new Map(subjects.map((s) => [s.id, s]));
  const topicMap = new Map(topics.map((t) => [t.id, t]));
  const buckets = new Map<string, { label: string; tabs: CanvasTab[] }>();

  for (const tab of ordered) {
    let key = 'general';
    let label = 'General';
    if (groupBy === 'subject') {
      const sub = tab.subjectId ? subjectMap.get(tab.subjectId) : undefined;
      key = sub ? sub.id : 'general';
      label = sub ? sub.code : 'General';
    } else if (groupBy === 'topic') {
      const top = tab.topicId ? topicMap.get(tab.topicId) : undefined;
      key = top ? top.id : 'unassigned';
      label = top ? top.chapter : 'General Topic';
    } else if (groupBy === 'type') {
      key = tab.kind;
      label =
        tab.kind === 'youtube'
          ? 'Videos'
          : tab.kind === 'doc'
            ? 'Docs & PDFs'
            : tab.kind === 'note'
              ? 'Notes'
              : tab.kind === 'a4'
                ? 'A4 Studio'
                : tab.kind === 'flashcard'
                  ? 'Flashcards'
                  : tab.kind === 'mcq'
                    ? 'MCQs'
                    : tab.kind === 'launchpad'
                      ? 'Launchpad'
                      : 'Web & Drive';
    }
    const existing = buckets.get(key);
    if (existing) existing.tabs.push(tab);
    else buckets.set(key, { label, tabs: [tab] });
  }

  return Array.from(buckets.entries()).map(([groupKey, val]) => ({
    groupKey,
    groupLabel: val.label,
    tabs: val.tabs,
  }));
}

export function resolveTripleSplitRatios(
  primaryPct = 33,
  secondaryPct = 33
): [number, number, number] {
  const p1 = Math.max(18, Math.min(64, Math.round(primaryPct)));
  const p2 = Math.max(18, Math.min(82 - p1, Math.round(secondaryPct)));
  const p3 = Math.max(18, 100 - p1 - p2);
  const sum = p1 + p2 + p3;
  if (sum !== 100) {
    return [p1, p2, p3 + (100 - sum)];
  }
  return [p1, p2, p3];
}

export type ResponsiveDeviceClass =
  | 'desktop'
  | 'laptop'
  | 'tablet-landscape'
  | 'tablet-portrait'
  | 'foldable'
  | 'phone';

export interface ResponsiveWorkspacePresentation {
  deviceClass: ResponsiveDeviceClass;
  effectiveLayout: CanvasLayoutMode;
  maxVisiblePanes: 1 | 2 | 3 | 4;
  preferVerticalStack: boolean;
  collapsedDueToViewport: boolean;
}

/**
 * Computes responsive layout presentation across Desktop, Laptop, Tablet, Foldable, and Mobile
 * WITHOUT mutating saved desktop layout or divider ratios.
 */
export function resolveResponsiveWorkspacePresentation(params: {
  layoutMode: CanvasLayoutMode;
  tripleOrientation?: 'left-stack' | 'right-stack';
  viewportWidth: number;
  viewportHeight?: number;
}): ResponsiveWorkspacePresentation {
  const w = params.viewportWidth || 1280;
  const h = params.viewportHeight || 800;

  if (w >= 1120) {
    return {
      deviceClass: 'desktop',
      effectiveLayout: params.layoutMode,
      maxVisiblePanes: getVisiblePaneCount(params.layoutMode),
      preferVerticalStack: false,
      collapsedDueToViewport: false,
    };
  }

  if (w >= 960) {
    // Laptop: crisp 1..3 panes; quad adapts smoothly into 2+1 triple without erasing slot 4 state
    if (params.layoutMode === 'quad') {
      return {
        deviceClass: 'laptop',
        effectiveLayout: 'triple',
        maxVisiblePanes: 3,
        preferVerticalStack: false,
        collapsedDueToViewport: true,
      };
    }
    return {
      deviceClass: 'laptop',
      effectiveLayout: params.layoutMode,
      maxVisiblePanes: getVisiblePaneCount(params.layoutMode),
      preferVerticalStack: false,
      collapsedDueToViewport: false,
    };
  }

  if (w >= 640) {
    const isPortrait = h > w * 1.05;
    const isFoldableHalf = w >= 640 && w <= 780;
    const deviceClass: ResponsiveDeviceClass = isFoldableHalf
      ? 'foldable'
      : isPortrait
        ? 'tablet-portrait'
        : 'tablet-landscape';
    const is3or4 =
      params.layoutMode === 'triple' ||
      params.layoutMode === 'triple-col' ||
      params.layoutMode === 'triple-row' ||
      params.layoutMode === 'quad';

    if (isPortrait || (isFoldableHalf && w < 760)) {
      const effectiveLayout: CanvasLayoutMode =
        params.layoutMode === 'single' ? 'single' : 'dual-h';
      return {
        deviceClass,
        effectiveLayout,
        maxVisiblePanes: effectiveLayout === 'single' ? 1 : 2,
        preferVerticalStack: true,
        collapsedDueToViewport: is3or4 || params.layoutMode === 'dual-v',
      };
    }

    const effectiveLayout: CanvasLayoutMode = is3or4 ? 'dual-v' : params.layoutMode;
    return {
      deviceClass,
      effectiveLayout,
      maxVisiblePanes: effectiveLayout === 'single' ? 1 : 2,
      preferVerticalStack: false,
      collapsedDueToViewport: is3or4,
    };
  }

  // Phone (< 640px)
  if (params.layoutMode === 'single') {
    return {
      deviceClass: 'phone',
      effectiveLayout: 'single',
      maxVisiblePanes: 1,
      preferVerticalStack: true,
      collapsedDueToViewport: false,
    };
  }
  return {
    deviceClass: 'phone',
    effectiveLayout: 'dual-h',
    maxVisiblePanes: 2,
    preferVerticalStack: true,
    collapsedDueToViewport:
      params.layoutMode === 'triple' ||
      params.layoutMode === 'triple-col' ||
      params.layoutMode === 'triple-row' ||
      params.layoutMode === 'quad',
  };
}

export function suggestResponsiveLayout(
  layoutMode: CanvasLayoutMode,
  viewportWidth: number
): { effectiveLayout: CanvasLayoutMode; collapsedDueToViewport: boolean } {
  const res = resolveResponsiveWorkspacePresentation({ layoutMode, viewportWidth });
  return {
    effectiveLayout: res.effectiveLayout,
    collapsedDueToViewport: res.collapsedDueToViewport,
  };
}

export function computeAnchoredZoomScroll(params: {
  oldZoom: number;
  newZoom: number;
  focalViewportX: number;
  focalViewportY: number;
  scrollLeft: number;
  scrollTop: number;
}): { scrollLeft: number; scrollTop: number } {
  const safeOld = Math.max(0.1, params.oldZoom);
  const safeNew = Math.max(0.1, params.newZoom);
  const ratio = safeNew / safeOld;
  const contentX = params.scrollLeft + params.focalViewportX;
  const contentY = params.scrollTop + params.focalViewportY;
  return {
    scrollLeft: Math.max(0, Math.round(contentX * ratio - params.focalViewportX)),
    scrollTop: Math.max(0, Math.round(contentY * ratio - params.focalViewportY)),
  };
}

export function migrateLegacyAnnotation(
  raw: PdfHighlightAnnotation
): PdfHighlightAnnotation & { kind: DocAnnotationKind } {
  return {
    ...raw,
    kind: raw.kind || 'highlight',
    page: Math.max(1, Number(raw.page) || 1),
    xPct: Math.max(0, Math.min(100, Number(raw.xPct) || 0)),
    yPct: Math.max(0, Math.min(100, Number(raw.yPct) || 0)),
    wPct: Math.max(0.5, Math.min(100, Number(raw.wPct) || 4)),
    hPct: Math.max(0.5, Math.min(100, Number(raw.hPct) || 2)),
    color: raw.color || '#fde047',
  };
}

export function resolveAudioPolicyPauseTargets(params: {
  policy: CanvasAudioPolicy;
  startingKey: string;
  sessions: Record<string, CanvasVideoSessionState>;
  floatingTabIds: Set<string>;
  tabs: CanvasTab[];
}): string[] {
  if (params.policy === 'allow-all') return [];
  const keysToPause: string[] = [];
  for (const [key, sess] of Object.entries(params.sessions)) {
    if (key === params.startingKey || sess.playbackState !== 'playing') continue;
    if (params.policy === 'pause-others') {
      keysToPause.push(key);
    } else if (params.policy === 'floating-only') {
      const tab = params.tabs.find(
        (t) => t.id === sess.tabId || resolveVideoProgressKey(t) === key
      );
      if (!tab || !params.floatingTabIds.has(tab.id)) {
        keysToPause.push(key);
      }
    }
  }
  return keysToPause;
}

export interface PlatformPipCapabilities {
  documentPipSupported: boolean;
  html5VideoPipSupported: boolean;
  iframeYoutubeNativePipRestricted: boolean;
  summary: string;
}

export function detectPlatformPipCapabilities(): PlatformPipCapabilities {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return {
      documentPipSupported: false,
      html5VideoPipSupported: false,
      iframeYoutubeNativePipRestricted: true,
      summary: 'Headless environment — using in-app floating mini-window.',
    };
  }
  const hasDocPip = 'documentPictureInPicture' in window;
  const hasVideoPip = Boolean(document.pictureInPictureEnabled);
  return {
    documentPipSupported: hasDocPip,
    html5VideoPipSupported: hasVideoPip,
    iframeYoutubeNativePipRestricted: true,
    summary: hasDocPip
      ? 'Auto-floating mini-window active inside workspace · Browser Document PiP API detected.'
      : 'Auto-floating mini-window active inside workspace (cross-origin YouTube iframes block OS PiP without browser extension/system player).',
  };
}

export function createSavedWorkspacePresetPure(
  state: CanvasWorkspaceState,
  name: string,
  templateId?: CanvasWorkspaceTemplateId
): CanvasSavedWorkspacePreset {
  return {
    id: `ws-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    name:
      name.trim() ||
      `Workspace ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    templateId: templateId || 'custom',
    layoutMode: state.layoutMode,
    paneTabIds: [...state.paneTabIds] as [string | null, string | null, string | null, string | null],
    splitRatio: state.splitRatio,
    secondarySplitRatio: state.secondarySplitRatio,
    tripleLayoutOrientation: state.tripleLayoutOrientation,
    quadRatios: state.quadRatios ? { ...state.quadRatios } : undefined,
    floatingTabIds: (state.floatingWindows || []).map((f) => f.tabId),
  };
}

export function restoreSavedWorkspacePresetPure(
  state: CanvasWorkspaceState,
  preset: CanvasSavedWorkspacePreset,
  bounds: WorkspaceBounds = { width: 1100, height: 680 }
): CanvasWorkspaceState {
  const validIds = new Set(state.tabs.map((t) => t.id));
  const paneTabIds: [string | null, string | null, string | null, string | null] = [
    preset.paneTabIds[0] && validIds.has(preset.paneTabIds[0])
      ? preset.paneTabIds[0]
      : state.paneTabIds[0] || null,
    preset.paneTabIds[1] && validIds.has(preset.paneTabIds[1]) ? preset.paneTabIds[1] : null,
    preset.paneTabIds[2] && validIds.has(preset.paneTabIds[2]) ? preset.paneTabIds[2] : null,
    preset.paneTabIds[3] && validIds.has(preset.paneTabIds[3]) ? preset.paneTabIds[3] : null,
  ];
  let next: CanvasWorkspaceState = {
    ...state,
    viewMode: 'studio',
    layoutMode: sanitizeLayoutMode(preset.layoutMode),
    paneTabIds,
    splitRatio: preset.splitRatio,
    secondarySplitRatio: preset.secondarySplitRatio ?? state.secondarySplitRatio,
    tripleLayoutOrientation: preset.tripleLayoutOrientation ?? state.tripleLayoutOrientation,
    quadRatios: preset.quadRatios ? sanitizeQuadRatios(preset.quadRatios) : state.quadRatios,
    floatingWindows: [],
    expandedPaneIndex: null,
    studioFullViewPaneIndex: null,
  };
  for (const tid of preset.floatingTabIds || []) {
    if (validIds.has(tid)) {
      next = floatTabWindowState(next, tid, bounds);
    }
  }
  return next;
}

export function renameSavedWorkspacePresetPure(
  presets: CanvasSavedWorkspacePreset[] | undefined,
  presetId: string,
  nextName: string
): CanvasSavedWorkspacePreset[] {
  const clean = nextName.trim();
  if (!clean) return presets || [];
  return (presets || []).map((p) =>
    p.id === presetId ? { ...p, name: clean, updatedAt: Date.now() } : p
  );
}

export function deleteSavedWorkspacePresetPure(
  presets: CanvasSavedWorkspacePreset[] | undefined,
  presetId: string
): CanvasSavedWorkspacePreset[] {
  return (presets || []).filter((p) => p.id !== presetId);
}

export function applySmartWorkspaceTemplatePure(
  prev: CanvasWorkspaceState,
  templateId: CanvasWorkspaceTemplateId,
  bounds: WorkspaceBounds = { width: 1100, height: 680 }
): CanvasWorkspaceState {
  const normalized = normalizeCanvasWorkspace(prev);
  const spec =
    BUILT_IN_WORKSPACE_TEMPLATES.find((t) => t.id === templateId) ||
    BUILT_IN_WORKSPACE_TEMPLATES[0];

  const pool = normalized.tabs.filter((t) => t.kind !== 'launchpad');
  const assigned: [string | null, string | null, string | null, string | null] = [
    null,
    null,
    null,
    null,
  ];
  const used = new Set<string>();

  spec.preferredKinds.forEach((kind, idx) => {
    if (idx > 3) return;
    const match = pool.find((t) => t.kind === kind && !used.has(t.id));
    if (match) {
      assigned[idx] = match.id;
      used.add(match.id);
    }
  });

  // Backfill remaining empty slots cleanly from open non-launchpad tabs
  const visibleCount = getVisiblePaneCount(spec.layoutMode);
  for (let i = 0; i < visibleCount; i += 1) {
    if (!assigned[i]) {
      const spare = pool.find((t) => !used.has(t.id));
      if (spare) {
        assigned[i] = spare.id;
        used.add(spare.id);
      }
    }
  }

  const draft: CanvasWorkspaceState = {
    ...normalized,
    viewMode: 'studio',
    layoutMode: spec.layoutMode,
    paneTabIds: assigned,
    activePaneIndex: 0,
    splitRatio: spec.splitRatio,
    secondarySplitRatio: spec.secondarySplitRatio ?? normalized.secondarySplitRatio,
    quadRatios: sanitizeQuadRatios(normalized.quadRatios),
    expandedPaneIndex: null,
    studioFullViewPaneIndex: null,
  };
  return pushWorkspaceLayoutHistory(
    normalized,
    applyAutoFloatForDisplacedVideos(normalized, draft, bounds)
  );
}

export function swapCanvasPanes(
  prev: CanvasWorkspaceState,
  paneA: PaneIndex4,
  paneB: PaneIndex4
): CanvasWorkspaceState {
  if (paneA === paneB) return prev;
  const normalized = normalizeCanvasWorkspace(prev);
  const paneTabIds: [string | null, string | null, string | null, string | null] = [
    ...normalized.paneTabIds,
  ];
  const tmp = paneTabIds[paneA];
  paneTabIds[paneA] = paneTabIds[paneB];
  paneTabIds[paneB] = tmp;
  return pushWorkspaceLayoutHistory(normalized, {
    ...normalized,
    paneTabIds,
    activePaneIndex: paneB,
  });
}

export function resetCanvasLayoutPure(prev: CanvasWorkspaceState): CanvasWorkspaceState {
  const normalized = normalizeCanvasWorkspace(prev);
  return pushWorkspaceLayoutHistory(normalized, {
    ...normalized,
    splitRatio: 50,
    secondarySplitRatio: 33,
    quadRatios: { colPct: 50, leftRowPct: 50, rightRowPct: 50 },
    expandedPaneIndex: null,
    studioFullViewPaneIndex: null,
  });
}

export function toggleExpandStudioPanePure(
  prev: CanvasWorkspaceState,
  paneIndex: PaneIndex4
): CanvasWorkspaceState {
  const normalized = normalizeCanvasWorkspace(prev);
  const nextExpanded = normalized.expandedPaneIndex === paneIndex ? null : paneIndex;
  return {
    ...normalized,
    activePaneIndex: paneIndex,
    expandedPaneIndex: nextExpanded,
    studioFullViewPaneIndex: null,
  };
}

export function toggleStudioFullViewPanePure(
  prev: CanvasWorkspaceState,
  paneIndex: PaneIndex4
): CanvasWorkspaceState {
  const normalized = normalizeCanvasWorkspace(prev);
  const nextFull = normalized.studioFullViewPaneIndex === paneIndex ? null : paneIndex;
  return {
    ...normalized,
    activePaneIndex: paneIndex,
    studioFullViewPaneIndex: nextFull,
    expandedPaneIndex: nextFull !== null ? null : normalized.expandedPaneIndex,
  };
}

export function gatherAllStudioWindowsPure(prev: CanvasWorkspaceState): CanvasWorkspaceState {
  const normalized = normalizeCanvasWorkspace(prev);
  const activeFloating = (normalized.floatingWindows || []).filter((fw) => !fw.minimized);
  const keptMinimized = (normalized.floatingWindows || []).filter((fw) => fw.minimized);

  const paneTabIds: [string | null, string | null, string | null, string | null] = [
    ...normalized.paneTabIds,
  ];
  let layoutMode: CanvasLayoutMode = normalized.layoutMode;

  for (const fw of activeFloating) {
    if (paneTabIds.includes(fw.tabId)) continue;
    const emptyIdx = paneTabIds.findIndex((id) => !id);
    if (emptyIdx >= 0 && emptyIdx < 4) {
      paneTabIds[emptyIdx as PaneIndex4] = fw.tabId;
    } else if (!paneTabIds[3]) {
      paneTabIds[3] = fw.tabId;
    } else if (!paneTabIds[2]) {
      paneTabIds[2] = fw.tabId;
    }
  }

  const populatedCount = paneTabIds.filter(Boolean).length;
  if (populatedCount >= 4) {
    layoutMode = 'quad';
  } else if (
    populatedCount === 3 &&
    layoutMode !== 'triple-col' &&
    layoutMode !== 'triple-row'
  ) {
    layoutMode = 'triple';
  } else if (populatedCount === 2 && layoutMode === 'single') {
    layoutMode = 'dual-v';
  }

  return {
    ...normalized,
    layoutMode,
    paneTabIds,
    floatingWindows: keptMinimized,
    expandedPaneIndex: null,
    studioFullViewPaneIndex: null,
  };
}

/**
 * Assigns coordinated root stacking z-indices with an isolated 5-slot band per floating window:
 *   windowZ     = base + idx * 5   (floating window frame & titlebar)
 *   slotZ       = windowZ + 1      (embedded PersistentWebDriveLayer / PersistentYouTubeLayer slot)
 *   overlayZ    = windowZ + 2      (Drive viewer gesture / markup / HUD portal)
 *   headroom    = windowZ + 3..4   (in-window transient overlays)
 * Pinned floating windows always sit cleanly above unpinned floats with zero cross-window bleed.
 */
export function computeFloatingLayerZOrder(
  floatingWindows: CanvasFloatingWindow[] | undefined
): { windowZMap: Record<string, number>; slotZMap: Record<string, number> } {
  const unpinned = [...(floatingWindows || [])]
    .filter((w) => !w.pinnedOnTop)
    .sort((a, b) => a.zIndex - b.zIndex);
  const pinned = [...(floatingWindows || [])]
    .filter((w) => Boolean(w.pinnedOnTop))
    .sort((a, b) => a.zIndex - b.zIndex);

  const windowZMap: Record<string, number> = {};
  const slotZMap: Record<string, number> = {};
  const STRIDE = 5;

  unpinned.forEach((fw, idx) => {
    const wz = 40 + idx * STRIDE;
    windowZMap[fw.tabId] = wz;
    slotZMap[fw.tabId] = wz + 1;
  });

  const pinnedBase = Math.max(85, 40 + unpinned.length * STRIDE + STRIDE);
  pinned.forEach((fw, idx) => {
    const wz = pinnedBase + idx * STRIDE;
    windowZMap[fw.tabId] = wz;
    slotZMap[fw.tabId] = wz + 1;
  });

  return { windowZMap, slotZMap };
}

export type StudioPaneDropZone = 'center' | 'left' | 'right' | 'top' | 'bottom';

export function detectPaneDropConflict(
  state: CanvasWorkspaceState,
  targetPaneIndex: PaneIndex4,
  incomingTabId: string,
  sourcePaneIndex?: PaneIndex4
): { hasConflict: boolean; existingTabId: string | null } {
  const existingTabId = state.paneTabIds[targetPaneIndex] || null;
  if (!existingTabId || existingTabId === incomingTabId) {
    return { hasConflict: false, existingTabId: null };
  }
  if (sourcePaneIndex !== undefined && sourcePaneIndex === targetPaneIndex) {
    return { hasConflict: false, existingTabId: null };
  }
  return { hasConflict: true, existingTabId };
}

export function applyStudioPaneDropPure(
  prev: CanvasWorkspaceState,
  params: {
    tabId: string;
    sourcePaneIndex?: PaneIndex4;
    targetPaneIndex: PaneIndex4;
    zone: StudioPaneDropZone;
    conflictResolution?: 'swap' | 'replace';
    bounds?: WorkspaceBounds;
  }
): CanvasWorkspaceState {
  const normalized = normalizeCanvasWorkspace(prev);
  const {
    tabId,
    sourcePaneIndex,
    targetPaneIndex,
    zone,
    conflictResolution,
    bounds = { width: 1100, height: 680 },
  } = params;
  if (!normalized.tabs.some((t) => t.id === tabId)) return normalized;

  const withoutFloat: CanvasWorkspaceState = {
    ...normalized,
    floatingWindows: (normalized.floatingWindows || []).filter((fw) => fw.tabId !== tabId),
  };

  const paneTabIds: [string | null, string | null, string | null, string | null] = [
    ...withoutFloat.paneTabIds,
  ];
  let layoutMode: CanvasLayoutMode = withoutFloat.layoutMode;
  let tripleLayoutOrientation = withoutFloat.tripleLayoutOrientation;
  let activePaneIndex: PaneIndex4 = targetPaneIndex;

  if (zone === 'center') {
    if (
      sourcePaneIndex !== undefined &&
      sourcePaneIndex !== targetPaneIndex &&
      paneTabIds[sourcePaneIndex] === tabId
    ) {
      if (conflictResolution === 'replace') {
        paneTabIds[targetPaneIndex] = tabId;
        paneTabIds[sourcePaneIndex] = null;
      } else {
        const displaced = paneTabIds[targetPaneIndex];
        paneTabIds[targetPaneIndex] = tabId;
        paneTabIds[sourcePaneIndex] = displaced;
      }
    } else {
      if (conflictResolution === 'swap' && paneTabIds[targetPaneIndex]) {
        const oldTabId = paneTabIds[targetPaneIndex]!;
        const emptySlot = ([0, 1, 2, 3] as PaneIndex4[]).find(
          (i) => i !== targetPaneIndex && !paneTabIds[i]
        );
        if (emptySlot !== undefined) {
          paneTabIds[emptySlot] = oldTabId;
          if (emptySlot === 1 && layoutMode === 'single') layoutMode = 'dual-v';
          if (emptySlot === 2 && (layoutMode === 'dual-v' || layoutMode === 'dual-h')) layoutMode = 'triple';
          if (emptySlot === 3) layoutMode = 'quad';
        }
      }
      paneTabIds[targetPaneIndex] = tabId;
    }
    const draft: CanvasWorkspaceState = {
      ...withoutFloat,
      layoutMode,
      paneTabIds,
      activePaneIndex,
      expandedPaneIndex: null,
      studioFullViewPaneIndex: null,
    };
    return applyAutoFloatForDisplacedVideos(normalized, draft, bounds);
  }

  if (zone === 'top' || zone === 'bottom') {
    if (layoutMode === 'single' || layoutMode === 'dual-v') {
      const existingPrimary = paneTabIds[targetPaneIndex] || paneTabIds[0];
      if (zone === 'top') {
        paneTabIds[0] = tabId;
        paneTabIds[1] = existingPrimary !== tabId ? existingPrimary : paneTabIds[1];
        activePaneIndex = 0;
      } else {
        paneTabIds[0] = existingPrimary !== tabId ? existingPrimary : paneTabIds[0];
        paneTabIds[1] = tabId;
        activePaneIndex = 1;
      }
      layoutMode = 'dual-h';
    } else if (layoutMode === 'triple' || layoutMode === 'triple-col' || layoutMode === 'triple-row') {
      if (!paneTabIds.includes(tabId) && paneTabIds[0] && paneTabIds[1] && paneTabIds[2]) {
        layoutMode = 'quad';
        paneTabIds[3] = tabId;
        activePaneIndex = 3;
      } else {
        const targetSlot: PaneIndex4 =
          zone === 'top' ? 0 : targetPaneIndex === 2 ? 2 : 1;
        if (sourcePaneIndex !== undefined && sourcePaneIndex !== targetSlot) {
          const prevTarget = paneTabIds[targetSlot];
          paneTabIds[targetSlot] = tabId;
          paneTabIds[sourcePaneIndex] = prevTarget;
        } else {
          paneTabIds[targetSlot] = tabId;
        }
        activePaneIndex = targetSlot;
      }
    } else {
      const targetSlot: PaneIndex4 =
        zone === 'top'
          ? targetPaneIndex === 1 || targetPaneIndex === 3
            ? 1
            : 0
          : targetPaneIndex === 1 || targetPaneIndex === 3
            ? 3
            : 2;
      const safeSlot: PaneIndex4 = layoutMode === 'quad' ? targetSlot : zone === 'top' ? 0 : 1;
      if (sourcePaneIndex !== undefined && sourcePaneIndex !== safeSlot) {
        const prevTarget = paneTabIds[safeSlot];
        paneTabIds[safeSlot] = tabId;
        paneTabIds[sourcePaneIndex] = prevTarget;
      } else {
        paneTabIds[safeSlot] = tabId;
      }
      activePaneIndex = safeSlot;
    }

    const draft: CanvasWorkspaceState = {
      ...withoutFloat,
      layoutMode,
      paneTabIds,
      activePaneIndex,
      expandedPaneIndex: null,
      studioFullViewPaneIndex: null,
    };
    return applyAutoFloatForDisplacedVideos(normalized, draft, bounds);
  }

  // zone === 'left' | 'right'
  if (layoutMode === 'single' || layoutMode === 'dual-h') {
    const existingPrimary = paneTabIds[targetPaneIndex] || paneTabIds[0];
    if (zone === 'left') {
      paneTabIds[0] = tabId;
      paneTabIds[1] = existingPrimary !== tabId ? existingPrimary : paneTabIds[1];
      activePaneIndex = 0;
    } else {
      paneTabIds[0] = existingPrimary !== tabId ? existingPrimary : paneTabIds[0];
      paneTabIds[1] = tabId;
      activePaneIndex = 1;
    }
    layoutMode = 'dual-v';
  } else if (layoutMode === 'dual-v') {
    const isFromSibling = sourcePaneIndex === 0 || sourcePaneIndex === 1;
    if (isFromSibling) {
      const targetSlot: PaneIndex4 = zone === 'left' ? 0 : 1;
      if (sourcePaneIndex !== targetSlot) {
        const tmp = paneTabIds[targetSlot];
        paneTabIds[targetSlot] = tabId;
        paneTabIds[sourcePaneIndex] = tmp;
      }
      activePaneIndex = targetSlot;
    } else if (!paneTabIds.includes(tabId)) {
      layoutMode = 'triple';
      if (zone === 'right') {
        paneTabIds[2] = tabId;
        tripleLayoutOrientation = 'left-stack';
        activePaneIndex = 2;
      } else {
        paneTabIds[2] = paneTabIds[1];
        paneTabIds[1] = paneTabIds[0];
        paneTabIds[0] = tabId;
        tripleLayoutOrientation = 'right-stack';
        activePaneIndex = 0;
      }
    } else {
      const targetSlot: PaneIndex4 = zone === 'left' ? 0 : 1;
      paneTabIds[targetSlot] = tabId;
      activePaneIndex = targetSlot;
    }
  } else if (layoutMode === 'triple' || layoutMode === 'triple-col' || layoutMode === 'triple-row') {
    if (!paneTabIds.includes(tabId) && paneTabIds[0] && paneTabIds[1] && paneTabIds[2]) {
      layoutMode = 'quad';
      paneTabIds[3] = tabId;
      activePaneIndex = 3;
    } else {
      const targetSlot: PaneIndex4 = zone === 'left' ? 0 : 2;
      if (sourcePaneIndex !== undefined && sourcePaneIndex !== targetSlot) {
        const tmp = paneTabIds[targetSlot];
        paneTabIds[targetSlot] = tabId;
        paneTabIds[sourcePaneIndex] = tmp;
      } else {
        paneTabIds[targetSlot] = tabId;
      }
      activePaneIndex = targetSlot;
    }
  } else {
    // quad
    const targetSlot: PaneIndex4 = zone === 'left' ? 0 : 1;
    if (sourcePaneIndex !== undefined && sourcePaneIndex !== targetSlot) {
      const tmp = paneTabIds[targetSlot];
      paneTabIds[targetSlot] = tabId;
      paneTabIds[sourcePaneIndex] = tmp;
    } else {
      paneTabIds[targetSlot] = tabId;
    }
    activePaneIndex = targetSlot;
  }

  const draft: CanvasWorkspaceState = {
    ...withoutFloat,
    layoutMode,
    tripleLayoutOrientation,
    paneTabIds,
    activePaneIndex,
    expandedPaneIndex: null,
    studioFullViewPaneIndex: null,
  };
  return applyAutoFloatForDisplacedVideos(normalized, draft, bounds);
}
