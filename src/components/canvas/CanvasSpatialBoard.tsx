import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  BoxSelect,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Columns2,
  Compass,
  EyeOff,
  FilePlus2,
  FileText,
  FolderPlus,
  GitBranch,
  GripHorizontal,
  HardDrive,
  Hand,
  HelpCircle,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  LayoutTemplate,
  Link2,
  ListChecks,
  Lock,
  Magnet,
  Maximize2,
  Minimize2,
  Minus,
  MousePointerClick,
  Network,
  PenTool,
  Plus,
  Presentation,
  Quote,
  Redo2,
  Scan,
  Search,
  Sigma,
  StickyNote,
  Target,
  Trash2,
  Undo2,
  X,
  Youtube,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import {
  type BoardHistoryStack,
  type BoardResizeEdge,
  batchMoveBoardNodes,
  captureBoardSnapshot,
  clampBoardCardResize,
  clampBoardZoom,
  computeConnectorGeometry,
  computeFocalBoardZoom,
  findNodesInMarqueeRect,
  findOverlappingCardsForTab,
  getBoardNodeRect,
  getChildrenInsideZone,
  moveBoardZoneWithChildren,
  pushBoardHistory,
  redoBoardHistory,
  screenToBoardCoords,
  snapBoardCoord,
  snapBoardRect,
  undoBoardHistory,
} from '../../lib/canvasBoardEngine';
import type {
  CanvasBoardCardLayout,
  CanvasBoardCustomNode,
  CanvasBoardCustomNodeKind,
  CanvasBoardSticky,
  CanvasBoardTemplateId,
  CanvasBoardZone,
  CanvasStickyColor,
  CanvasStudyBoard,
  CanvasTab,
  CanvasTabKind,
} from '../../types/study';
import type { LaunchpadDragPayload } from './CanvasLauncherModal';
import { notifyVideoSlotsLayoutMoved } from './youtubeSessionRegistry';

export type SpatialToolbarEdge = 'bottom' | 'top' | 'left' | 'right';
export type SpatialTouchPolicy = 'smart-focus' | 'direct-interact' | 'pan-first';
export type SpatialCardTouchMode = 'auto' | 'interact' | 'pan-lock';
export type SpatialBgPattern = 'dots' | 'grid' | 'clean';

const SPATIAL_TOOLBAR_EDGE_KEY = 'beliver:spatial-toolbar-edge-v2';
const SPATIAL_TOUCH_POLICY_KEY = 'beliver:spatial-touch-policy-v2';
const SPATIAL_BG_PATTERN_KEY = 'beliver:spatial-bg-pattern-v2';

function readStoredToolbarEdge(): SpatialToolbarEdge {
  if (typeof window === 'undefined') return 'bottom';
  try {
    const raw = window.localStorage.getItem(SPATIAL_TOOLBAR_EDGE_KEY);
    if (raw === 'top' || raw === 'bottom' || raw === 'left' || raw === 'right') return raw;
  } catch {
    // ignore
  }
  return 'bottom';
}

function readStoredTouchPolicy(): SpatialTouchPolicy {
  if (typeof window === 'undefined') return 'smart-focus';
  try {
    const raw = window.localStorage.getItem(SPATIAL_TOUCH_POLICY_KEY);
    if (raw === 'smart-focus' || raw === 'direct-interact' || raw === 'pan-first') return raw;
  } catch {
    // ignore
  }
  return 'smart-focus';
}

function readStoredBgPattern(): SpatialBgPattern {
  if (typeof window === 'undefined') return 'dots';
  try {
    const raw = window.localStorage.getItem(SPATIAL_BG_PATTERN_KEY);
    if (raw === 'dots' || raw === 'grid' || raw === 'clean') return raw;
  } catch {
    // ignore
  }
  return 'dots';
}

const STICKY_COLOR_STYLES: Record<
  CanvasStickyColor,
  {
    bg: string;
    border: string;
    text: string;
    zoneBg: string;
    zoneBorder: string;
    dot: string;
  }
> = {
  amber: {
    bg: 'bg-amber-50 dark:bg-amber-950/65',
    border: 'border-amber-300/80 dark:border-amber-700/70',
    text: 'text-amber-950 dark:text-amber-100',
    zoneBg: 'bg-amber-500/[0.04]',
    zoneBorder: 'border-amber-400/50 dark:border-amber-600/40',
    dot: 'bg-amber-400',
  },
  sky: {
    bg: 'bg-sky-50 dark:bg-sky-950/65',
    border: 'border-sky-300/80 dark:border-sky-700/70',
    text: 'text-sky-950 dark:text-sky-100',
    zoneBg: 'bg-sky-500/[0.04]',
    zoneBorder: 'border-sky-400/50 dark:border-sky-600/40',
    dot: 'bg-sky-400',
  },
  emerald: {
    bg: 'bg-emerald-50 dark:bg-emerald-950/65',
    border: 'border-emerald-300/80 dark:border-emerald-700/70',
    text: 'text-emerald-950 dark:text-emerald-100',
    zoneBg: 'bg-emerald-500/[0.04]',
    zoneBorder: 'border-emerald-400/50 dark:border-emerald-600/40',
    dot: 'bg-emerald-400',
  },
  rose: {
    bg: 'bg-rose-50 dark:bg-rose-950/65',
    border: 'border-rose-300/80 dark:border-rose-700/70',
    text: 'text-rose-950 dark:text-rose-100',
    zoneBg: 'bg-rose-500/[0.04]',
    zoneBorder: 'border-rose-400/50 dark:border-rose-600/40',
    dot: 'bg-rose-400',
  },
  violet: {
    bg: 'bg-violet-50 dark:bg-violet-950/65',
    border: 'border-violet-300/80 dark:border-violet-700/70',
    text: 'text-violet-950 dark:text-violet-100',
    zoneBg: 'bg-violet-500/[0.04]',
    zoneBorder: 'border-violet-400/50 dark:border-violet-600/40',
    dot: 'bg-violet-400',
  },
};

const STICKY_COLOR_ORDER: CanvasStickyColor[] = ['amber', 'sky', 'emerald', 'rose', 'violet'];

const CUSTOM_NODE_KIND_META: Record<
  CanvasBoardCustomNodeKind,
  { label: string; icon: React.ReactNode }
> = {
  mindmap: { label: 'Mind Map', icon: <Network className="w-3.5 h-3.5 text-violet-500" /> },
  formula: { label: 'Formula', icon: <Sigma className="w-3.5 h-3.5 text-indigo-500" /> },
  excerpt: { label: 'Excerpt', icon: <Quote className="w-3.5 h-3.5 text-emerald-500" /> },
  text: { label: 'Note Card', icon: <FileText className="w-3.5 h-3.5 text-sky-500" /> },
  image: { label: 'Image Card', icon: <ImageIcon className="w-3.5 h-3.5 text-amber-500" /> },
};

const BOARD_TEMPLATE_OPTIONS: Array<{ id: CanvasBoardTemplateId; label: string; desc: string }> = [
  { id: 'mindmap', label: 'Mind Map', desc: 'Central concept hub with 4 branch nodes' },
  { id: 'lecture-synthesis', label: 'Lecture Synthesis', desc: 'Lecture + reference zone beside synthesis' },
  { id: 'exam-revision', label: 'Exam Revision Web', desc: 'Formulas + exam trap checklist cluster' },
];

const EDGE_CYCLE_ORDER: SpatialToolbarEdge[] = ['bottom', 'right', 'top', 'left'];

interface CanvasSpatialBoardProps {
  board: CanvasStudyBoard;
  tabs: CanvasTab[];
  stageSize: { width: number; height: number };
  onOpenInStudio: (tabId: string) => void;
  renderTabContent: (
    tab: CanvasTab,
    options: { location: 'board'; slotZIndex: number }
  ) => React.ReactNode;
}

export function CanvasSpatialBoard({
  board,
  tabs,
  stageSize,
  onOpenInStudio,
  renderTabContent,
}: CanvasSpatialBoardProps) {
  const {
    subjects,
    canvasWorkspace,
    setBoardViewport,
    updateBoardCardLayout,
    bringBoardCardFront,
    sendBoardCardBack,
    cascadeBoardOverlapCluster,
    toggleBoardCardCollapse,
    toggleAllBoardCardsCollapse,
    removeCardFromActiveBoard,
    tidyActiveBoard,
    fitActiveBoard,
    addBoardSticky,
    updateBoardSticky,
    bringBoardStickyFront,
    deleteBoardSticky,
    addBoardCustomNode,
    updateBoardCustomNode,
    deleteBoardCustomNode,
    bringBoardCustomNodeFront,
    addBoardZone,
    updateBoardZone,
    deleteBoardZone,
    toggleBoardZoneCollapseState,
    applyBoardTemplateLayout,
    batchDeleteActiveBoardNodes,
    replaceActiveBoardSnapshot,
    addBoardConnector,
    deleteBoardConnector,
    openInCanvas,
    setCanvasLauncherOpen,
    createAndOpenNoteInCanvas,
    promoteSupportingTab,
    applyFluidDrop,
    switchStudyBoard,
  } = useStudy();

  const surfaceRef = useRef<HTMLDivElement | null>(null);
  const [measuredSize, setMeasuredSize] = useState<{ width: number; height: number }>(stageSize);
  const effectiveStageSize = measuredSize.width > 0 && measuredSize.height > 0 ? measuredSize : stageSize;

  useEffect(() => {
    const el = surfaceRef.current;
    if (!el) return;
    const update = () => {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        setMeasuredSize({ width: Math.round(r.width), height: Math.round(r.height) });
      }
    };
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const ensureBoardActive = () => {
    if (canvasWorkspace.activeBoardId !== board.id) {
      switchStudyBoard(board.id);
    }
  };

  const [panning, setPanning] = useState(false);
  const [spacePanKeyDown, setSpacePanKeyDown] = useState(false);
  const [snapToGrid, setSnapToGrid] = useState(false);
  const [connectMode, setConnectMode] = useState(false);
  const [connectFromId, setConnectFromId] = useState<string | null>(null);
  const [hoveredConnectorId, setHoveredConnectorId] = useState<string | null>(null);
  const [editingZoneId, setEditingZoneId] = useState<string | null>(null);
  const [overlapMenuTabId, setOverlapMenuTabId] = useState<string | null>(null);

  // Spatial Desk v2 states: 4-Edge Movable Toolbar, Hide Option, Touch Policy & Per-Window Touch Mode
  const [toolbarEdge, setToolbarEdge] = useState<SpatialToolbarEdge>(() => readStoredToolbarEdge());
  const [toolbarHidden, setToolbarHidden] = useState<boolean>(false);
  const [draggingEdgePreview, setDraggingEdgePreview] = useState<SpatialToolbarEdge | null>(null);
  const [touchPolicy, setTouchPolicy] = useState<SpatialTouchPolicy>(() => readStoredTouchPolicy());
  const [bgPattern, setBgPattern] = useState<SpatialBgPattern>(() => readStoredBgPattern());
  const [cardTouchModeMap, setCardTouchModeMap] = useState<Record<string, SpatialCardTouchMode>>({});
  const [focusedCardTabId, setFocusedCardTabId] = useState<string | null>(null);
  const [touchPolicyMenuOpen, setTouchPolicyMenuOpen] = useState(false);
  const [findCardMenuOpen, setFindCardMenuOpen] = useState(false);
  const [findCardQuery, setFindCardQuery] = useState('');

  // Spatial Board selection & menus
  const [selectToolActive, setSelectToolActive] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [marqueeRect, setMarqueeRect] = useState<{
    x: number;
    y: number;
    w: number;
    h: number;
  } | null>(null);
  const [nodeMenuOpen, setNodeMenuOpen] = useState(false);
  const [templateMenuOpen, setTemplateMenuOpen] = useState(false);
  const [dropActive, setDropActive] = useState(false);
  const [historyStack, setHistoryStack] = useState<BoardHistoryStack>({ past: [], future: [] });

  const activePointersRef = useRef<Set<number>>(new Set());
  const cancelActivePanRef = useRef<(() => void) | null>(null);

  const pendingDropPosRef = useRef<{
    kind: CanvasTabKind;
    entityId: string;
    url?: string;
    x: number;
    y: number;
  } | null>(null);

  const pinchGestureRef = useRef<{
    dist: number;
    midX: number;
    midY: number;
    vp: CanvasStudyBoard['viewport'];
  } | null>(null);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const tabMap = useMemo(() => new Map(tabs.map((t) => [t.id, t])), [tabs]);
  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);

  const handleSetToolbarEdge = useCallback((nextEdge: SpatialToolbarEdge) => {
    setToolbarEdge(nextEdge);
    try {
      window.localStorage.setItem(SPATIAL_TOOLBAR_EDGE_KEY, nextEdge);
    } catch {
      // ignore
    }
  }, []);

  const handleCycleToolbarEdge = useCallback(() => {
    const idx = EDGE_CYCLE_ORDER.indexOf(toolbarEdge);
    const next = EDGE_CYCLE_ORDER[(idx + 1) % EDGE_CYCLE_ORDER.length];
    handleSetToolbarEdge(next);
  }, [handleSetToolbarEdge, toolbarEdge]);

  const handleSetTouchPolicy = useCallback((nextPolicy: SpatialTouchPolicy) => {
    setTouchPolicy(nextPolicy);
    try {
      window.localStorage.setItem(SPATIAL_TOUCH_POLICY_KEY, nextPolicy);
    } catch {
      // ignore
    }
  }, []);

  const handleSetBgPattern = useCallback((nextPattern: SpatialBgPattern) => {
    setBgPattern(nextPattern);
    try {
      window.localStorage.setItem(SPATIAL_BG_PATTERN_KEY, nextPattern);
    } catch {
      // ignore
    }
  }, []);

  // Drag handle to move toolbar freely to any edge (top, bottom, left, right)
  const startToolbarEdgeDrag = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const surface = surfaceRef.current;
    if (!surface) return;
    const startX = e.clientX;
    const startY = e.clientY;
    let moved = false;
    let candidateEdge: SpatialToolbarEdge = toolbarEdge;

    const computeNearestEdge = (clientX: number, clientY: number): SpatialToolbarEdge => {
      const rect = surface.getBoundingClientRect();
      const relX = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
      const relY = Math.max(0, Math.min(1, (clientY - rect.top) / Math.max(1, rect.height)));
      const dTop = relY;
      const dBottom = 1 - relY;
      const dLeft = relX;
      const dRight = 1 - relX;
      const minD = Math.min(dTop, dBottom, dLeft, dRight);
      if (minD === dTop) return 'top';
      if (minD === dLeft) return 'left';
      if (minD === dRight) return 'right';
      return 'bottom';
    };

    const onMove = (ev: PointerEvent) => {
      if (Math.hypot(ev.clientX - startX, ev.clientY - startY) > 10) {
        moved = true;
        candidateEdge = computeNearestEdge(ev.clientX, ev.clientY);
        setDraggingEdgePreview(candidateEdge);
      }
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      setDraggingEdgePreview(null);
      if (moved) {
        handleSetToolbarEdge(candidateEdge);
      } else {
        handleCycleToolbarEdge();
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  // Reposition newly dropped Launchpad item to exact board drop coordinates once created
  useEffect(() => {
    const pending = pendingDropPosRef.current;
    if (!pending) return;
    const matchTab = tabs.find(
      (t) =>
        t.kind === pending.kind &&
        t.entityId === pending.entityId &&
        (!pending.url || t.url === pending.url)
    );
    if (!matchTab) return;
    if (board.cards.some((c) => c.tabId === matchTab.id)) {
      updateBoardCardLayout(matchTab.id, { x: pending.x, y: pending.y }, true);
      pendingDropPosRef.current = null;
    }
  }, [board.cards, tabs, updateBoardCardLayout]);

  const recordUndoSnapshot = () => {
    setHistoryStack((prev) => pushBoardHistory(prev, captureBoardSnapshot(board)));
  };

  const handleBoardUndo = () => {
    const res = undoBoardHistory(board, historyStack);
    if (res.board !== board) {
      replaceActiveBoardSnapshot(res.board, true);
      setHistoryStack(res.stack);
      setSelectedIds([]);
    }
  };

  const handleBoardRedo = () => {
    const res = redoBoardHistory(board, historyStack);
    if (res.board !== board) {
      replaceActiveBoardSnapshot(res.board, true);
      setHistoryStack(res.stack);
      setSelectedIds([]);
    }
  };

  // Compute hidden items inside collapsed zones
  const collapsedZoneMeta = useMemo(() => {
    const hiddenCardIds = new Set<string>();
    const hiddenStickyIds = new Set<string>();
    const hiddenNodeIds = new Set<string>();
    const zoneChildCounts = new Map<string, number>();

    for (const z of board.zones) {
      const children = getChildrenInsideZone(board, z.id);
      const count =
        children.cardTabIds.length + children.stickyIds.length + children.nodeIds.length;
      zoneChildCounts.set(z.id, count);
      if (z.collapsed) {
        children.cardTabIds.forEach((id) => hiddenCardIds.add(id));
        children.stickyIds.forEach((id) => hiddenStickyIds.add(id));
        children.nodeIds.forEach((id) => hiddenNodeIds.add(id));
      }
    }
    return { hiddenCardIds, hiddenStickyIds, hiddenNodeIds, zoneChildCounts };
  }, [board]);

  const overlapMap = useMemo(() => {
    const map = new Map<string, CanvasBoardCardLayout[]>();
    for (const c of board.cards) {
      if (collapsedZoneMeta.hiddenCardIds.has(c.tabId)) continue;
      const sibs = findOverlappingCardsForTab(
        board.cards.filter((x) => !collapsedZoneMeta.hiddenCardIds.has(x.tabId)),
        c.tabId
      );
      if (sibs.length > 0) map.set(c.tabId, sibs);
    }
    return map;
  }, [board.cards, collapsedZoneMeta.hiddenCardIds]);

  useEffect(() => {
    if (
      !overlapMenuTabId &&
      !nodeMenuOpen &&
      !templateMenuOpen &&
      !touchPolicyMenuOpen &&
      !findCardMenuOpen
    ) {
      return;
    }
    const onDismiss = () => {
      setOverlapMenuTabId(null);
      setNodeMenuOpen(false);
      setTemplateMenuOpen(false);
      setTouchPolicyMenuOpen(false);
      setFindCardMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onDismiss();
    };
    window.addEventListener('click', onDismiss);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('click', onDismiss);
      window.removeEventListener('keydown', onKey);
    };
  }, [overlapMenuTabId, nodeMenuOpen, templateMenuOpen, touchPolicyMenuOpen, findCardMenuOpen]);

  const viewportRef = useRef(board.viewport);
  viewportRef.current = board.viewport;

  useEffect(() => {
    notifyVideoSlotsLayoutMoved();
  }, [board.viewport.panX, board.viewport.panY, board.viewport.zoom, board.cards]);

  useEffect(() => {
    if (!connectMode) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setConnectMode(false);
        setConnectFromId(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [connectMode]);

  useEffect(() => {
    const isTypingTarget = (el: EventTarget | null) => {
      const h = el as HTMLElement | null;
      return Boolean(
        h &&
          (h.tagName === 'INPUT' ||
            h.tagName === 'TEXTAREA' ||
            h.tagName === 'SELECT' ||
            h.isContentEditable)
      );
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !isTypingTarget(e.target)) {
        setSpacePanKeyDown(true);
      }
      if (e.key === 'Escape' && selectedIds.length > 0) {
        setSelectedIds([]);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpacePanKeyDown(false);
    };
    const onBlur = () => setSpacePanKeyDown(false);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [selectedIds.length]);

  const customNodes = board.nodes || [];

  const topNodeZ = useMemo(() => {
    let maxZ = 0;
    for (const c of board.cards) if (c.zIndex > maxZ) maxZ = c.zIndex;
    for (const s of board.stickies) if (s.zIndex > maxZ) maxZ = s.zIndex;
    for (const n of customNodes) if (n.zIndex > maxZ) maxZ = n.zIndex;
    return maxZ;
  }, [board.cards, board.stickies, customNodes]);

  const iconForKind = (kind: CanvasTabKind) => {
    if (kind === 'youtube') return <Youtube className="w-3.5 h-3.5 text-rose-500 shrink-0" />;
    if (kind === 'web') return <HardDrive className="w-3.5 h-3.5 text-sky-500 shrink-0" />;
    if (kind === 'doc') return <FileText className="w-3.5 h-3.5 text-amber-500 shrink-0" />;
    if (kind === 'a4') return <PenTool className="w-3.5 h-3.5 text-emerald-500 shrink-0" />;
    if (kind === 'flashcard') return <BookOpen className="w-3.5 h-3.5 text-violet-500 shrink-0" />;
    if (kind === 'mcq') return <ListChecks className="w-3.5 h-3.5 text-orange-500 shrink-0" />;
    if (kind === 'quiz') return <HelpCircle className="w-3.5 h-3.5 text-indigo-500 shrink-0" />;
    if (kind === 'mindmap') return <GitBranch className="w-3.5 h-3.5 text-emerald-500 shrink-0" />;
    if (kind === 'slides') return <Presentation className="w-3.5 h-3.5 text-sky-500 shrink-0" />;
    if (kind === 'cheatsheet') return <BookOpen className="w-3.5 h-3.5 text-amber-500 shrink-0" />;
    return <FilePlus2 className="w-3.5 h-3.5 text-indigo-500 shrink-0" />;
  };

  // Focus & center viewport smoothly on a specific board rectangle
  const centerViewportOnRect = useCallback(
    (rect: { x: number; y: number; w: number; h: number }, targetZoom?: number) => {
      ensureBoardActive();
      const stageW = Math.max(320, effectiveStageSize.width);
      const stageH = Math.max(240, effectiveStageSize.height);
      const fitZ = clampBoardZoom(
        targetZoom ??
          Math.min(1.15, Math.max(0.55, Math.min((stageW - 96) / Math.max(200, rect.w), (stageH - 96) / Math.max(160, rect.h))))
      );
      const centerX = rect.x + rect.w / 2;
      const centerY = rect.y + rect.h / 2;
      const nextPanX = Math.round(stageW / 2 - centerX * fitZ);
      const nextPanY = Math.round(stageH / 2 - centerY * fitZ);
      setBoardViewport({ panX: nextPanX, panY: nextPanY, zoom: fitZ }, true);
      notifyVideoSlotsLayoutMoved();
    },
    [effectiveStageSize.height, effectiveStageSize.width, setBoardViewport]
  );

  // Determine whether a card's body is directly interactive or guarded by the Touch Policy shield
  const isCardBodyInteractive = useCallback(
    (card: CanvasBoardCardLayout): boolean => {
      const explicitMode = cardTouchModeMap[card.tabId] || 'auto';
      if (explicitMode === 'interact') return true;
      if (explicitMode === 'pan-lock') return false;
      if (touchPolicy === 'direct-interact') return true;
      if (touchPolicy === 'pan-first') return false;
      // 'smart-focus': frontmost card or explicitly focused card is interactive
      return focusedCardTabId === card.tabId || card.zIndex >= topNodeZ;
    },
    [cardTouchModeMap, focusedCardTabId, topNodeZ, touchPolicy]
  );

  const toggleCardTouchMode = useCallback((tabId: string, currentlyInteractive: boolean) => {
    setCardTouchModeMap((prev) => {
      const nextMode: SpatialCardTouchMode = currentlyInteractive ? 'pan-lock' : 'interact';
      return { ...prev, [tabId]: nextMode };
    });
    if (!currentlyInteractive) {
      setFocusedCardTabId(tabId);
      bringBoardCardFront(tabId);
    }
  }, [bringBoardCardFront]);

  const toggleNodeSelection = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  // Start Marquee selection box in screen coordinates, convert to board coords on release
  const startMarqueeSelection = (e: React.PointerEvent<HTMLDivElement>) => {
    const surface = surfaceRef.current;
    if (!surface) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const rect = surface.getBoundingClientRect();
    const startBoard = screenToBoardCoords(
      viewportRef.current,
      e.clientX - rect.left,
      e.clientY - rect.top
    );
    let latestMarquee = { x: startBoard.x, y: startBoard.y, w: 0, h: 0 };
    setMarqueeRect(latestMarquee);

    const onMove = (ev: PointerEvent) => {
      const curBoard = screenToBoardCoords(
        viewportRef.current,
        ev.clientX - rect.left,
        ev.clientY - rect.top
      );
      latestMarquee = {
        x: startBoard.x,
        y: startBoard.y,
        w: curBoard.x - startBoard.x,
        h: curBoard.y - startBoard.y,
      };
      setMarqueeRect(latestMarquee);
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      setMarqueeRect(null);
      if (Math.abs(latestMarquee.w) > 8 || Math.abs(latestMarquee.h) > 8) {
        const hits = findNodesInMarqueeRect(board, latestMarquee);
        setSelectedIds([...hits.cardTabIds, ...hits.stickyIds, ...hits.nodeIds]);
      } else {
        setSelectedIds([]);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  // Pan background on pointer drag (with multi-touch arbitration & tap-to-focus support)
  const startViewportPan = (
    e: React.PointerEvent<HTMLElement>,
    onTapCallback?: () => void
  ) => {
    if (activePointersRef.current.size >= 2 || pinchGestureRef.current) return;
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch {
      // ignore
    }
    setPanning(true);
    const startX = e.clientX;
    const startY = e.clientY;
    const origPanX = viewportRef.current.panX;
    const origPanY = viewportRef.current.panY;
    let latestVp = viewportRef.current;
    let movedDistance = 0;
    let cancelledByPinch = false;

    const cleanup = () => {
      setPanning(false);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      if (cancelActivePanRef.current === cancelForPinch) {
        cancelActivePanRef.current = null;
      }
    };

    const cancelForPinch = () => {
      cancelledByPinch = true;
      cleanup();
    };
    cancelActivePanRef.current = cancelForPinch;

    let rafId: number | null = null;
    const onMove = (ev: PointerEvent) => {
      if (cancelledByPinch || activePointersRef.current.size >= 2 || pinchGestureRef.current) {
        cancelForPinch();
        return;
      }
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      movedDistance = Math.max(movedDistance, Math.hypot(dx, dy));
      const next = {
        ...viewportRef.current,
        panX: Math.round(origPanX + dx),
        panY: Math.round(origPanY + dy),
      };
      latestVp = next;
      if (rafId === null) {
        rafId = requestAnimationFrame(() => {
          rafId = null;
          setBoardViewport(next, false);
        });
      }
    };
    const onUp = () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      cleanup();
      if (!cancelledByPinch) {
        if (movedDistance < 7 && onTapCallback) {
          onTapCallback();
        } else {
          setBoardViewport(latestVp, true);
        }
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const handleBackgroundPointerDownCapture = (e: React.PointerEvent<HTMLDivElement>) => {
    activePointersRef.current.add(e.pointerId);
    if (activePointersRef.current.size >= 2) {
      cancelActivePanRef.current?.();
      return;
    }
    if (!spacePanKeyDown && e.button !== 1) return;
    if ((e.target as HTMLElement).closest('[data-board-hud]')) return;
    e.stopPropagation();
    startViewportPan(e);
  };

  const handleSurfacePointerUpOrCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    activePointersRef.current.delete(e.pointerId);
  };

  const handleBackgroundPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.closest('[data-board-node]') || target.closest('[data-board-hud]')) return;
    if (e.button !== 0 && e.button !== 1) return;
    if ((selectToolActive || e.shiftKey) && e.button === 0 && !spacePanKeyDown) {
      startMarqueeSelection(e);
      return;
    }
    if (selectedIds.length > 0) setSelectedIds([]);
    startViewportPan(e);
  };

  const handleSurfaceTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length < 2 || !surfaceRef.current) {
      if (e.touches.length < 2) pinchGestureRef.current = null;
      return;
    }
    // Cancel any 1-finger pan immediately so 2-finger pinch-zoom takes over smoothly
    cancelActivePanRef.current?.();
    const rect = surfaceRef.current.getBoundingClientRect();
    const dx = e.touches[0].clientX - e.touches[1].clientX;
    const dy = e.touches[0].clientY - e.touches[1].clientY;
    const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2 - rect.left;
    const midY = (e.touches[0].clientY + e.touches[1].clientY) / 2 - rect.top;
    pinchGestureRef.current = {
      dist: Math.max(10, Math.hypot(dx, dy)),
      midX,
      midY,
      vp: viewportRef.current,
    };
  };

  let touchRafId: number | null = null;
  const handleSurfaceTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length < 2 || !pinchGestureRef.current || !surfaceRef.current) return;
    const rect = surfaceRef.current.getBoundingClientRect();
    const dx = e.touches[0].clientX - e.touches[1].clientX;
    const dy = e.touches[0].clientY - e.touches[1].clientY;
    const curDist = Math.max(10, Math.hypot(dx, dy));
    const curMidX = (e.touches[0].clientX + e.touches[1].clientX) / 2 - rect.left;
    const curMidY = (e.touches[0].clientY + e.touches[1].clientY) / 2 - rect.top;
    const g = pinchGestureRef.current;
    const zoomed = computeFocalBoardZoom(
      g.vp,
      g.vp.zoom * (curDist / g.dist),
      g.midX,
      g.midY
    );
    const nextVp = {
      ...zoomed,
      panX: Math.round(zoomed.panX + (curMidX - g.midX)),
      panY: Math.round(zoomed.panY + (curMidY - g.midY)),
    };
    if (touchRafId === null) {
      touchRafId = requestAnimationFrame(() => {
        touchRafId = null;
        setBoardViewport(nextVp, false);
      });
    }
  };

  const handleSurfaceTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length < 2 && pinchGestureRef.current) {
      pinchGestureRef.current = null;
      setBoardViewport(viewportRef.current, true);
    }
  };

  let wheelRafId: number | null = null;
  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    const surface = surfaceRef.current;
    if (!surface) return;
    const target = e.target as HTMLElement;
    const insideCardBody = Boolean(target.closest('[data-board-card-body]'));

    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const rect = surface.getBoundingClientRect();
      const fx = e.clientX - rect.left;
      const fy = e.clientY - rect.top;
      const factor = e.deltaY < 0 ? 1.08 : 0.92;
      const next = computeFocalBoardZoom(
        viewportRef.current,
        viewportRef.current.zoom * factor,
        fx,
        fy
      );
      if (wheelRafId === null) {
        wheelRafId = requestAnimationFrame(() => {
          wheelRafId = null;
          setBoardViewport(next, false);
        });
      }
      return;
    }

    if (!insideCardBody) {
      const next = {
        ...viewportRef.current,
        panX: Math.round(viewportRef.current.panX - e.deltaX),
        panY: Math.round(viewportRef.current.panY - e.deltaY),
      };
      if (wheelRafId === null) {
        wheelRafId = requestAnimationFrame(() => {
          wheelRafId = null;
          setBoardViewport(next, false);
        });
      }
    }
  };

  // Batch drag helper if dragging a node that belongs to a multi-selection
  const startBatchSelectionDrag = (e: React.PointerEvent<HTMLElement>) => {
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    recordUndoSnapshot();
    const startX = e.clientX;
    const startY = e.clientY;
    const zoom = viewportRef.current.zoom || 1;
    const initialBoard: CanvasStudyBoard = {
      ...board,
      ...captureBoardSnapshot(board),
    };
    let latestBoard = initialBoard;

    const onMove = (ev: PointerEvent) => {
      let dx = Math.round((ev.clientX - startX) / zoom);
      let dy = Math.round((ev.clientY - startY) / zoom);
      if (snapToGrid) {
        dx = snapBoardCoord(dx);
        dy = snapBoardCoord(dy);
      }
      latestBoard = batchMoveBoardNodes(initialBoard, selectedSet, dx, dy);
      replaceActiveBoardSnapshot(latestBoard, false);
      notifyVideoSlotsLayoutMoved();
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      replaceActiveBoardSnapshot(latestBoard, true);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  // Drag & resize handlers for Cards
  const startDragCard = (card: CanvasBoardCardLayout, e: React.PointerEvent<HTMLElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    if (connectMode) {
      handleNodeConnectClick(card.tabId);
      return;
    }
    if (e.shiftKey) {
      e.stopPropagation();
      toggleNodeSelection(card.tabId);
      return;
    }
    if (selectedSet.has(card.tabId) && selectedSet.size > 1) {
      startBatchSelectionDrag(e);
      return;
    }

    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    recordUndoSnapshot();
    setFocusedCardTabId(card.tabId);
    if (card.zIndex < topNodeZ) bringBoardCardFront(card.tabId);

    const startX = e.clientX;
    const startY = e.clientY;
    const origX = card.x;
    const origY = card.y;
    const zoom = viewportRef.current.zoom || 1;
    let latest = { x: origX, y: origY };

    let cardRafId: number | null = null;
    const onMove = (ev: PointerEvent) => {
      if (activePointersRef.current.size >= 2 || pinchGestureRef.current) return;
      latest = snapBoardRect(
        {
          x: Math.round(origX + (ev.clientX - startX) / zoom),
          y: Math.round(origY + (ev.clientY - startY) / zoom),
        },
        snapToGrid
      );
      if (cardRafId === null) {
        cardRafId = requestAnimationFrame(() => {
          cardRafId = null;
          updateBoardCardLayout(card.tabId, latest, false);
        });
      }
    };
    const onUp = () => {
      if (cardRafId !== null) {
        cancelAnimationFrame(cardRafId);
        cardRafId = null;
      }
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      updateBoardCardLayout(card.tabId, latest, true);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const startResizeCard = (
    card: CanvasBoardCardLayout,
    edge: BoardResizeEdge,
    e: React.PointerEvent<HTMLDivElement>
  ) => {
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    recordUndoSnapshot();
    setFocusedCardTabId(card.tabId);
    if (card.zIndex < topNodeZ) bringBoardCardFront(card.tabId);

    const startX = e.clientX;
    const startY = e.clientY;
    const orig = { x: card.x, y: card.y, w: card.w, h: card.h };
    const zoom = viewportRef.current.zoom || 1;
    let latest = { ...orig };

    const onMove = (ev: PointerEvent) => {
      const dx = (ev.clientX - startX) / zoom;
      const dy = (ev.clientY - startY) / zoom;
      const resized = clampBoardCardResize(orig, edge, dx, dy, 280, 220);
      latest = {
        ...snapBoardRect(resized, snapToGrid),
        w: snapToGrid ? Math.min(1250, Math.max(280, snapBoardCoord(resized.w))) : Math.min(1250, resized.w),
        h: snapToGrid ? Math.min(1050, Math.max(220, snapBoardCoord(resized.h))) : Math.min(1050, resized.h),
      };
      updateBoardCardLayout(card.tabId, latest, false);
      notifyVideoSlotsLayoutMoved();
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      updateBoardCardLayout(card.tabId, latest, true);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  // Drag & resize handlers for Stickies
  const startDragSticky = (sticky: CanvasBoardSticky, e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    if (connectMode) {
      handleNodeConnectClick(sticky.id);
      return;
    }
    if (e.shiftKey) {
      e.stopPropagation();
      toggleNodeSelection(sticky.id);
      return;
    }
    if (selectedSet.has(sticky.id) && selectedSet.size > 1) {
      startBatchSelectionDrag(e);
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    recordUndoSnapshot();
    if (sticky.zIndex < topNodeZ) bringBoardStickyFront(sticky.id);

    const startX = e.clientX;
    const startY = e.clientY;
    const origX = sticky.x;
    const origY = sticky.y;
    const zoom = viewportRef.current.zoom || 1;
    let latest = { x: origX, y: origY };

    const onMove = (ev: PointerEvent) => {
      latest = snapBoardRect(
        {
          x: Math.round(origX + (ev.clientX - startX) / zoom),
          y: Math.round(origY + (ev.clientY - startY) / zoom),
        },
        snapToGrid
      );
      updateBoardSticky(sticky.id, latest, false);
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      updateBoardSticky(sticky.id, latest, true);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const startResizeSticky = (sticky: CanvasBoardSticky, e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    recordUndoSnapshot();
    const startX = e.clientX;
    const startY = e.clientY;
    const origW = sticky.w;
    const origH = sticky.h;
    const zoom = viewportRef.current.zoom || 1;
    let latest = { w: origW, h: origH };

    const onMove = (ev: PointerEvent) => {
      latest = {
        w: Math.max(180, Math.min(560, Math.round(origW + (ev.clientX - startX) / zoom))),
        h: Math.max(110, Math.min(460, Math.round(origH + (ev.clientY - startY) / zoom))),
      };
      updateBoardSticky(sticky.id, latest, false);
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      updateBoardSticky(sticky.id, latest, true);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  // Drag & resize handlers for Custom Nodes (Mind Map, Formula, Excerpt, Note, Image)
  const startDragCustomNode = (node: CanvasBoardCustomNode, e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button') || (e.target as HTMLElement).closest('input')) return;
    if (connectMode) {
      handleNodeConnectClick(node.id);
      return;
    }
    if (e.shiftKey) {
      e.stopPropagation();
      toggleNodeSelection(node.id);
      return;
    }
    if (selectedSet.has(node.id) && selectedSet.size > 1) {
      startBatchSelectionDrag(e);
      return;
    }

    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    recordUndoSnapshot();
    if (node.zIndex < topNodeZ) bringBoardCustomNodeFront(node.id);

    const startX = e.clientX;
    const startY = e.clientY;
    const origX = node.x;
    const origY = node.y;
    const zoom = viewportRef.current.zoom || 1;
    let latest = { x: origX, y: origY };

    const onMove = (ev: PointerEvent) => {
      latest = snapBoardRect(
        {
          x: Math.round(origX + (ev.clientX - startX) / zoom),
          y: Math.round(origY + (ev.clientY - startY) / zoom),
        },
        snapToGrid
      );
      updateBoardCustomNode(node.id, latest, false);
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      updateBoardCustomNode(node.id, latest, true);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const startResizeCustomNode = (
    node: CanvasBoardCustomNode,
    e: React.PointerEvent<HTMLDivElement>
  ) => {
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    recordUndoSnapshot();
    const startX = e.clientX;
    const startY = e.clientY;
    const origW = node.w;
    const origH = node.h;
    const zoom = viewportRef.current.zoom || 1;
    let latest = { w: origW, h: origH };

    const onMove = (ev: PointerEvent) => {
      latest = {
        w: Math.max(200, Math.min(680, Math.round(origW + (ev.clientX - startX) / zoom))),
        h: Math.max(120, Math.min(540, Math.round(origH + (ev.clientY - startY) / zoom))),
      };
      updateBoardCustomNode(node.id, latest, false);
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      updateBoardCustomNode(node.id, latest, true);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  // Drag & resize handlers for Zones (dragging a zone moves enclosed children together!)
  const startDragZone = (zone: CanvasBoardZone, e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button') || (e.target as HTMLElement).closest('input')) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    recordUndoSnapshot();

    const startX = e.clientX;
    const startY = e.clientY;
    const zoom = viewportRef.current.zoom || 1;
    const initialBoard: CanvasStudyBoard = {
      ...board,
      ...captureBoardSnapshot(board),
    };
    const childCache = getChildrenInsideZone(initialBoard, zone.id);
    let latestBoard = initialBoard;

    const onMove = (ev: PointerEvent) => {
      let dx = Math.round((ev.clientX - startX) / zoom);
      let dy = Math.round((ev.clientY - startY) / zoom);
      if (snapToGrid) {
        dx = snapBoardCoord(dx);
        dy = snapBoardCoord(dy);
      }
      latestBoard = moveBoardZoneWithChildren(initialBoard, zone.id, dx, dy, childCache);
      replaceActiveBoardSnapshot(latestBoard, false);
      notifyVideoSlotsLayoutMoved();
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      replaceActiveBoardSnapshot(latestBoard, true);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const startResizeZone = (zone: CanvasBoardZone, e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    recordUndoSnapshot();
    const startX = e.clientX;
    const startY = e.clientY;
    const origW = zone.w;
    const origH = zone.h;
    const zoom = viewportRef.current.zoom || 1;
    let latest = { w: origW, h: origH };

    const onMove = (ev: PointerEvent) => {
      latest = {
        w: Math.max(260, Math.min(2200, Math.round(origW + (ev.clientX - startX) / zoom))),
        h: Math.max(200, Math.min(1800, Math.round(origH + (ev.clientY - startY) / zoom))),
      };
      updateBoardZone(zone.id, latest, false);
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      updateBoardZone(zone.id, latest, true);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const handleNodeConnectClick = (nodeId: string) => {
    if (!connectFromId) {
      setConnectFromId(nodeId);
      return;
    }
    if (connectFromId === nodeId) {
      setConnectFromId(null);
      return;
    }
    recordUndoSnapshot();
    addBoardConnector(connectFromId, nodeId);
    setConnectFromId(null);
    setConnectMode(false);
  };

  const handleZoomStep = (delta: number) => {
    ensureBoardActive();
    const cx = effectiveStageSize.width / 2;
    const cy = effectiveStageSize.height / 2;
    const next = computeFocalBoardZoom(
      board.viewport,
      clampBoardZoom(board.viewport.zoom + delta),
      cx,
      cy
    );
    setBoardViewport(next, true);
  };

  const handleAddStickyAtCenter = () => {
    ensureBoardActive();
    recordUndoSnapshot();
    const centerBoard = screenToBoardCoords(
      board.viewport,
      Math.max(120, effectiveStageSize.width / 2 - 120),
      Math.max(100, effectiveStageSize.height / 2 - 85)
    );
    addBoardSticky({ x: centerBoard.x, y: centerBoard.y, color: 'amber', text: '' });
  };

  const handleAddZoneAtCenter = () => {
    ensureBoardActive();
    recordUndoSnapshot();
    const centerBoard = screenToBoardCoords(
      board.viewport,
      Math.max(80, effectiveStageSize.width / 2 - 220),
      Math.max(80, effectiveStageSize.height / 2 - 160)
    );
    addBoardZone({ x: centerBoard.x, y: centerBoard.y, title: 'Study Cluster', color: 'sky' });
  };

  const handleAddCustomNodeAtCenter = (kind: CanvasBoardCustomNodeKind) => {
    ensureBoardActive();
    recordUndoSnapshot();
    const centerBoard = screenToBoardCoords(
      board.viewport,
      Math.max(100, effectiveStageSize.width / 2 - 140),
      Math.max(80, effectiveStageSize.height / 2 - 90)
    );
    addBoardCustomNode({ kind, x: centerBoard.x, y: centerBoard.y });
    setNodeMenuOpen(false);
  };

  const handleSurfaceDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    const types = Array.from(e.dataTransfer.types || []).map((t) => t.toLowerCase());
    if (types.includes('text/beliverlaunchpayload')) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      if (!dropActive) setDropActive(true);
    }
  };

  const handleSurfaceDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      setDropActive(false);
    }
  };

  const handleSurfaceDrop = (e: React.DragEvent<HTMLDivElement>) => {
    const raw = e.dataTransfer.getData('text/BeliverLaunchPayload');
    setDropActive(false);
    if (!raw || !surfaceRef.current) return;
    try {
      const payload = JSON.parse(raw) as LaunchpadDragPayload;
      e.preventDefault();
      e.stopPropagation();
      recordUndoSnapshot();
      const rect = surfaceRef.current.getBoundingClientRect();
      const dropPt = screenToBoardCoords(
        viewportRef.current,
        e.clientX - rect.left - 180,
        e.clientY - rect.top - 40
      );
      const existingTab = tabs.find(
        (t) =>
          t.kind === payload.kind &&
          t.entityId === payload.entityId &&
          (!payload.url || t.url === payload.url)
      );
      if (existingTab && board.cards.some((c) => c.tabId === existingTab.id)) {
        updateBoardCardLayout(existingTab.id, { x: dropPt.x, y: dropPt.y }, true);
        bringBoardCardFront(existingTab.id);
      } else {
        pendingDropPosRef.current = {
          kind: payload.kind,
          entityId: payload.entityId,
          url: payload.url,
          x: dropPt.x,
          y: dropPt.y,
        };
        openInCanvas({
          kind: payload.kind,
          entityId: payload.entityId,
          title: payload.title,
          url: payload.url,
          subjectId: payload.subjectId,
          topicId: payload.topicId,
          targetPane: 'new-tab',
        });
      }
    } catch {
      // ignore invalid drag data
    }
  };

  const zoomPct = Math.round(board.viewport.zoom * 100);
  const dotSpacing = Math.max(12, Math.round(24 * board.viewport.zoom));
  const anyCardExpanded = board.cards.some((c) => !c.collapsed);
  const isBoardEmpty =
    board.cards.length === 0 &&
    board.stickies.length === 0 &&
    board.zones.length === 0 &&
    customNodes.length === 0;

  const isVerticalToolbar = toolbarEdge === 'left' || toolbarEdge === 'right';

  const toolbarContainerPosClass =
    toolbarEdge === 'top'
      ? 'top-3 inset-x-3 flex-col items-center justify-start'
      : toolbarEdge === 'left'
        ? 'left-3 inset-y-3 flex-row items-center justify-start'
        : toolbarEdge === 'right'
          ? 'right-3 inset-y-3 flex-row-reverse items-center justify-start'
          : 'bottom-3 inset-x-3 flex-col items-center justify-end';

  const popoverAlignClass =
    toolbarEdge === 'top'
      ? 'top-full mt-2 left-1/2 -translate-x-1/2'
      : toolbarEdge === 'left'
        ? 'left-full ml-2 top-1/2 -translate-y-1/2'
        : toolbarEdge === 'right'
          ? 'right-full mr-2 top-1/2 -translate-y-1/2'
          : 'bottom-full mb-2 left-1/2 -translate-x-1/2';

  const surfaceBackgroundStyle: React.CSSProperties =
    bgPattern === 'clean'
      ? {}
      : bgPattern === 'grid'
        ? {
            backgroundImage:
              'linear-gradient(to right, color-mix(in srgb, var(--theme-text-muted) 12%, transparent) 1px, transparent 1px), linear-gradient(to bottom, color-mix(in srgb, var(--theme-text-muted) 12%, transparent) 1px, transparent 1px)',
            backgroundSize: `${dotSpacing}px ${dotSpacing}px`,
            backgroundPosition: `${board.viewport.panX}px ${board.viewport.panY}px`,
          }
        : {
            backgroundImage:
              'radial-gradient(circle, color-mix(in srgb, var(--theme-text-muted) 26%, transparent) 1.25px, transparent 1.25px)',
            backgroundSize: `${dotSpacing}px ${dotSpacing}px`,
            backgroundPosition: `${board.viewport.panX}px ${board.viewport.panY}px`,
          };

  const searchableBoardItems = useMemo(() => {
    const q = findCardQuery.trim().toLowerCase();
    const list: Array<{
      id: string;
      title: string;
      subtitle: string;
      rect: { x: number; y: number; w: number; h: number };
      tabId?: string;
    }> = [];
    for (const c of board.cards) {
      const t = tabMap.get(c.tabId);
      if (!t) continue;
      list.push({
        id: c.tabId,
        title: t.title,
        subtitle: t.kind.toUpperCase(),
        rect: { x: c.x, y: c.y, w: c.w, h: c.collapsed ? 42 : c.h },
        tabId: c.tabId,
      });
    }
    for (const n of customNodes) {
      list.push({
        id: n.id,
        title: n.title,
        subtitle: n.kind.toUpperCase(),
        rect: { x: n.x, y: n.y, w: n.w, h: n.collapsed ? 42 : n.h },
      });
    }
    for (const z of board.zones) {
      list.push({
        id: z.id,
        title: z.title,
        subtitle: 'CLUSTER ZONE',
        rect: { x: z.x, y: z.y, w: z.w, h: z.collapsed ? 42 : z.h },
      });
    }
    if (!q) return list;
    return list.filter(
      (it) => it.title.toLowerCase().includes(q) || it.subtitle.toLowerCase().includes(q)
    );
  }, [board.cards, board.zones, customNodes, findCardQuery, tabMap]);

  return (
    <div
      ref={surfaceRef}
      data-testid="canvas-spatial-board"
      data-spatial-version="v2"
      data-touch-policy={touchPolicy}
      data-toolbar-edge={toolbarEdge}
      data-toolbar-hidden={toolbarHidden ? 'true' : 'false'}
      onPointerDownCapture={(e) => {
        ensureBoardActive();
        handleBackgroundPointerDownCapture(e);
      }}
      onPointerUpCapture={handleSurfacePointerUpOrCancel}
      onPointerCancelCapture={handleSurfacePointerUpOrCancel}
      onPointerDown={handleBackgroundPointerDown}
      onTouchStart={handleSurfaceTouchStart}
      onTouchMove={handleSurfaceTouchMove}
      onTouchEnd={handleSurfaceTouchEnd}
      onWheel={handleWheel}
      onDragOver={handleSurfaceDragOver}
      onDragLeave={handleSurfaceDragLeave}
      onDrop={handleSurfaceDrop}
      style={surfaceBackgroundStyle}
      className={`relative w-full h-full flex-1 min-h-0 overflow-hidden bg-[var(--theme-bg-app)] select-none touch-none ${
        dropActive ? 'ring-2 ring-inset ring-indigo-500' : ''
      } ${
        panning || spacePanKeyDown
          ? 'cursor-grabbing'
          : connectMode || selectToolActive
            ? 'cursor-crosshair'
            : 'cursor-grab'
      }`}
    >
      {/* Edge Drag-Snap Preview Indicator when dragging the toolbar to any of the 4 edges */}
      {draggingEdgePreview && (
        <div
          data-testid="board-toolbar-edge-preview"
          className={`pointer-events-none absolute z-50 border-2 border-dashed border-indigo-500 bg-indigo-500/15 rounded-2xl transition-all ${
            draggingEdgePreview === 'top'
              ? 'top-2 inset-x-10 h-12'
              : draggingEdgePreview === 'bottom'
                ? 'bottom-2 inset-x-10 h-12'
                : draggingEdgePreview === 'left'
                  ? 'left-2 inset-y-10 w-12'
                  : 'right-2 inset-y-10 w-12'
          }`}
        />
      )}

      {/* Drop Overlay Indicator */}
      {dropActive && (
        <div
          data-board-hud="true"
          className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-40 px-3 py-1 rounded-lg bg-indigo-600 text-white text-xs font-semibold shadow-lg"
        >
          Drop to place study card on Spatial Board
        </div>
      )}

      {/* Connect Mode Hint Banner */}
      {connectMode && (
        <div
          data-board-hud="true"
          className="absolute top-3 left-1/2 -translate-x-1/2 z-40 px-3.5 py-1.5 rounded-xl bg-[var(--theme-bg-surface)] border border-indigo-500/60 shadow-lg flex items-center gap-2 text-xs"
        >
          <Link2 className="w-3.5 h-3.5 text-indigo-500" />
          <span className="font-medium text-[var(--theme-text-primary)]">
            {connectFromId
              ? 'Now click a second card, node, or sticky note to link'
              : 'Click any source card, node, or sticky note to start linking'}
          </span>
          <button
            type="button"
            onClick={() => {
              setConnectMode(false);
              setConnectFromId(null);
            }}
            className="text-[var(--theme-text-muted)] hover:text-[var(--theme-text-primary)] font-semibold cursor-pointer ml-1"
          >
            Cancel
          </button>
        </div>
      )}

      {/* Multi-Select Batch Action Bar */}
      {selectedIds.length > 0 && !connectMode && (
        <div
          data-board-hud="true"
          data-testid="board-batch-action-bar"
          className="absolute top-3 left-1/2 -translate-x-1/2 z-40 px-3 py-1.5 rounded-xl bg-[var(--theme-bg-surface)] border border-cyan-500/60 shadow-xl flex items-center gap-2 text-xs"
        >
          <span className="font-bold text-cyan-600 dark:text-cyan-400 tabular-nums whitespace-nowrap">
            {selectedIds.length} selected
          </span>
          <span className="text-[var(--theme-text-muted)] hidden sm:inline">
            · Drag any selected item to move group
          </span>
          <button
            type="button"
            data-testid="board-batch-delete-btn"
            onClick={() => {
              recordUndoSnapshot();
              batchDeleteActiveBoardNodes(selectedIds);
              setSelectedIds([]);
            }}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-600 hover:bg-rose-500 text-white font-semibold cursor-pointer whitespace-nowrap"
          >
            <Trash2 className="w-3 h-3" /> Delete Selected
          </button>
          <button
            type="button"
            onClick={() => setSelectedIds([])}
            className="px-2 py-0.5 rounded-md border border-[var(--theme-border)] hover:bg-[var(--theme-bg-elevated)] font-medium cursor-pointer whitespace-nowrap"
          >
            Clear
          </button>
        </div>
      )}

      {/* Empty Desk Welcome State */}
      {isBoardEmpty && (
        <div
          data-board-hud="true"
          className="absolute inset-0 flex items-center justify-center p-6 pointer-events-none"
        >
          <div className="pointer-events-auto max-w-md w-full rounded-2xl bg-[var(--theme-bg-surface)] border border-[var(--theme-border)] p-6 text-center shadow-sm space-y-4">
            <div className="space-y-1.5">
              <h3 className="font-display text-lg font-bold text-[var(--theme-text-primary)]">
                Your Spatial Study Desk v2 is Ready
              </h3>
              <p className="text-xs text-[var(--theme-text-muted)] leading-relaxed">
                Arrange lectures, PDFs, notes, mind-map nodes, formulas, and study clusters with refined touch gestures and a 4-edge movable tools dock.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => setCanvasLauncherOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" /> Add Study Material
              </button>
              <button
                type="button"
                onClick={() => {
                  recordUndoSnapshot();
                  applyBoardTemplateLayout('mindmap');
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-xs font-semibold hover:border-violet-400 cursor-pointer whitespace-nowrap"
              >
                <LayoutTemplate className="w-3.5 h-3.5 text-violet-500" /> Mind Map Template
              </button>
              <button
                type="button"
                onClick={() => createAndOpenNoteInCanvas('Desk Note', '', '', 'active-pane')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-xs font-semibold hover:border-indigo-400 cursor-pointer whitespace-nowrap"
              >
                <FilePlus2 className="w-3.5 h-3.5 text-indigo-500" /> Quick Note
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Transformed Infinite World Layer */}
      <div
        style={{
          transform: `translate3d(${board.viewport.panX}px, ${board.viewport.panY}px, 0) scale(${board.viewport.zoom})`,
          transformOrigin: '0 0',
          willChange: 'transform',
        }}
        className="absolute top-0 left-0 w-0 h-0"
      >
        {/* 1. Collapsible Study Zones (Dragging Zone Moves Children!) */}
        {board.zones.map((zone) => {
          const palette = STICKY_COLOR_STYLES[zone.color] || STICKY_COLOR_STYLES.sky;
          const nextColor =
            STICKY_COLOR_ORDER[(STICKY_COLOR_ORDER.indexOf(zone.color) + 1) % STICKY_COLOR_ORDER.length];
          const childCount = collapsedZoneMeta.zoneChildCounts.get(zone.id) || 0;
          return (
            <div
              key={zone.id}
              data-board-node={zone.id}
              data-testid={`board-zone-${zone.id}`}
              style={{
                left: `${zone.x}px`,
                top: `${zone.y}px`,
                width: `${zone.w}px`,
                height: zone.collapsed ? '42px' : `${zone.h}px`,
                zIndex: 1,
              }}
              className={`absolute rounded-2xl border-2 border-dashed ${palette.zoneBg} ${palette.zoneBorder} transition-[height,background-color,border-color] overflow-hidden`}
            >
              <div
                onPointerDown={(e) => startDragZone(zone, e)}
                className="px-3 py-2 flex items-center justify-between gap-2 cursor-move touch-none"
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <button
                    type="button"
                    aria-label={zone.collapsed ? `Expand zone ${zone.title}` : `Collapse zone ${zone.title}`}
                    data-testid={`board-zone-collapse-${zone.id}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      recordUndoSnapshot();
                      toggleBoardZoneCollapseState(zone.id);
                    }}
                    className="p-0.5 rounded hover:bg-[var(--theme-bg-surface)] text-[var(--theme-text-muted)] cursor-pointer shrink-0"
                    title={zone.collapsed ? 'Expand study cluster' : 'Collapse study cluster'}
                  >
                    {zone.collapsed ? (
                      <ChevronRight className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                  </button>

                  {editingZoneId === zone.id ? (
                    <input
                      type="text"
                      autoFocus
                      value={zone.title}
                      onPointerDown={(e) => e.stopPropagation()}
                      onChange={(e) => updateBoardZone(zone.id, { title: e.target.value }, false)}
                      onBlur={() => {
                        setEditingZoneId(null);
                        updateBoardZone(zone.id, { title: zone.title.trim() || 'Study Cluster' }, true);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') setEditingZoneId(null);
                      }}
                      className="px-2 py-0.5 rounded border border-[var(--theme-border)] text-xs font-bold bg-[var(--theme-bg-surface)]"
                    />
                  ) : (
                    <button
                      type="button"
                      onDoubleClick={() => setEditingZoneId(zone.id)}
                      onClick={() => setEditingZoneId(zone.id)}
                      className="text-xs font-bold uppercase tracking-wider text-[var(--theme-text-muted)] hover:text-[var(--theme-text-primary)] cursor-text text-left truncate"
                      title="Click to rename cluster · Drag bar to move cluster with children"
                    >
                      {zone.title}
                    </button>
                  )}

                  {zone.collapsed && childCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded bg-[var(--theme-bg-surface)] border border-[var(--theme-border)] text-[10px] font-semibold text-[var(--theme-text-muted)] whitespace-nowrap shrink-0">
                      {childCount} folded
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    aria-label="Center on study cluster"
                    onClick={() =>
                      centerViewportOnRect({
                        x: zone.x,
                        y: zone.y,
                        w: zone.w,
                        h: zone.collapsed ? 42 : zone.h,
                      })
                    }
                    className="p-0.5 rounded text-[var(--theme-text-muted)] hover:text-[var(--theme-accent)] cursor-pointer"
                    title="Focus viewport on this cluster"
                  >
                    <Target className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    aria-label="Cycle cluster color"
                    onClick={() => {
                      recordUndoSnapshot();
                      updateBoardZone(zone.id, { color: nextColor }, true);
                    }}
                    className={`w-3 h-3 rounded-full ${palette.dot} cursor-pointer opacity-75 hover:opacity-100`}
                  />
                  <button
                    type="button"
                    aria-label="Delete study zone"
                    onClick={() => {
                      recordUndoSnapshot();
                      deleteBoardZone(zone.id);
                    }}
                    className="p-0.5 rounded text-[var(--theme-text-muted)] hover:text-rose-500 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {!zone.collapsed && (
                <div
                  onPointerDown={(e) => startResizeZone(zone, e)}
                  title="Resize cluster"
                  className="absolute right-1 bottom-1 w-5 h-5 cursor-nwse-resize opacity-45 hover:opacity-100 flex items-end justify-end p-0.5 touch-none"
                >
                  <span className="w-2.5 h-2.5 border-r-2 border-b-2 border-[var(--theme-text-muted)] rounded-br-xs" />
                </div>
              )}
            </div>
          );
        })}

        {/* 2. SVG Bezier Concept Connectors */}
        {board.connectors.length > 0 && (
          <svg
            style={{ overflow: 'visible', zIndex: 5 }}
            className="absolute top-0 left-0 w-1 h-1 pointer-events-none"
          >
            <defs>
              <marker
                id="canvas-conn-arrow"
                markerWidth="8"
                markerHeight="8"
                refX="7"
                refY="4"
                orient="auto"
              >
                <path d="M 0 1 L 7 4 L 0 7 z" fill="var(--theme-accent)" />
              </marker>
            </defs>
            {board.connectors.map((conn) => {
              if (
                collapsedZoneMeta.hiddenCardIds.has(conn.fromId) ||
                collapsedZoneMeta.hiddenCardIds.has(conn.toId) ||
                collapsedZoneMeta.hiddenStickyIds.has(conn.fromId) ||
                collapsedZoneMeta.hiddenStickyIds.has(conn.toId) ||
                collapsedZoneMeta.hiddenNodeIds.has(conn.fromId) ||
                collapsedZoneMeta.hiddenNodeIds.has(conn.toId)
              ) {
                return null;
              }
              const fromRect = getBoardNodeRect(board, conn.fromId);
              const toRect = getBoardNodeRect(board, conn.toId);
              if (!fromRect || !toRect) return null;
              const geom = computeConnectorGeometry(fromRect, toRect);
              const isHovered = hoveredConnectorId === conn.id;
              return (
                <g
                  key={conn.id}
                  onMouseEnter={() => setHoveredConnectorId(conn.id)}
                  onMouseLeave={() => setHoveredConnectorId(null)}
                  className="pointer-events-auto cursor-pointer"
                >
                  <path
                    d={geom.pathD}
                    fill="none"
                    stroke="transparent"
                    strokeWidth={16}
                    onClick={() => {
                      recordUndoSnapshot();
                      deleteBoardConnector(conn.id);
                    }}
                  />
                  <path
                    d={geom.pathD}
                    fill="none"
                    stroke={isHovered ? '#f43f5e' : 'var(--theme-accent)'}
                    strokeWidth={isHovered ? 2.6 : 2}
                    strokeDasharray={isHovered ? '5 3' : undefined}
                    markerEnd="url(#canvas-conn-arrow)"
                    className="transition-colors"
                  />
                  {(conn.label || isHovered) && (
                    <g
                      onClick={() => {
                        recordUndoSnapshot();
                        deleteBoardConnector(conn.id);
                      }}
                      transform={`translate(${geom.midX}, ${geom.midY})`}
                    >
                      <rect
                        x={-44}
                        y={-11}
                        width={88}
                        height={22}
                        rx={6}
                        fill="var(--theme-bg-surface)"
                        stroke={isHovered ? '#f43f5e' : 'var(--theme-border)'}
                      />
                      <text
                        textAnchor="middle"
                        dominantBaseline="central"
                        fontSize={10}
                        fontWeight={600}
                        fill={isHovered ? '#f43f5e' : 'var(--theme-text-secondary)'}
                      >
                        {isHovered ? 'Remove link' : conn.label}
                      </text>
                    </g>
                  )}
                </g>
              );
            })}
          </svg>
        )}

        {/* 3. Live Interactive Study Material Cards (with Touch Policy & Per-Window Touch Action) */}
        {board.cards.map((card) => {
          if (collapsedZoneMeta.hiddenCardIds.has(card.tabId)) return null;
          const tab = tabMap.get(card.tabId);
          if (!tab) return null;
          const subject = tab.subjectId ? subjectMap.get(tab.subjectId) : undefined;
          const isConnectSource = connectFromId === card.tabId;
          const isSelected = selectedSet.has(card.tabId);
          const overlappingSiblings = overlapMap.get(card.tabId) || [];
          const hasOverlap = overlappingSiblings.length > 0;
          const isOverlapOpen = overlapMenuTabId === card.tabId;
          const bodyInteractive = isCardBodyInteractive(card);

          return (
            <article
              key={card.tabId}
              data-board-node={card.tabId}
              data-testid={`board-card-${card.tabId}`}
              data-touch-interactive={bodyInteractive ? 'true' : 'false'}
              onPointerDownCapture={() => {
                setFocusedCardTabId(card.tabId);
                if (!connectMode && card.zIndex < topNodeZ) {
                  bringBoardCardFront(card.tabId);
                }
              }}
              onPointerDown={() => {
                if (connectMode) {
                  handleNodeConnectClick(card.tabId);
                }
              }}
              style={{
                left: `${card.x}px`,
                top: `${card.y}px`,
                width: `${card.w}px`,
                height: card.collapsed ? '42px' : `${card.h}px`,
                zIndex: isOverlapOpen ? Math.max(card.zIndex, 900) : card.zIndex,
              }}
              className={`absolute flex flex-col rounded-xl bg-[var(--theme-bg-surface)] border shadow-md overflow-visible transition-[box-shadow,border-color] ${
                isConnectSource
                  ? 'border-indigo-500 ring-2 ring-indigo-500/40'
                  : isSelected
                    ? 'border-cyan-500 ring-2 ring-cyan-500/50'
                    : connectMode
                      ? 'border-indigo-400/70 hover:ring-2 hover:ring-indigo-400/40'
                      : bodyInteractive
                        ? 'border-[var(--theme-accent)]/65 shadow-lg'
                        : 'border-[var(--theme-border)] hover:border-[var(--theme-border-strong)]'
              }`}
            >
              <header
                onPointerDown={(e) => startDragCard(card, e)}
                onDoubleClick={() => onOpenInStudio(card.tabId)}
                className={`relative h-9 px-2.5 border-b border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] flex items-center justify-between gap-2 shrink-0 cursor-grab active:cursor-grabbing touch-none ${
                  card.collapsed ? 'rounded-xl' : 'rounded-t-xl'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  {iconForKind(tab.kind)}
                  <span className="text-xs font-semibold text-[var(--theme-text-primary)] truncate">
                    {tab.title}
                  </span>
                  {subject && (
                    <span className="text-[11px] font-medium text-[var(--theme-text-muted)] shrink-0 hidden sm:inline">
                      · {subject.code}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-0.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                  {hasOverlap && (
                    <div className="relative">
                      <button
                        type="button"
                        data-testid={`board-overlap-btn-${card.tabId}`}
                        aria-label={`Manage ${overlappingSiblings.length + 1} overlapping windows`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setOverlapMenuTabId(isOverlapOpen ? null : card.tabId);
                        }}
                        title="Switch between overlapping windows, fan stack, or open side-by-side in Split Studio"
                        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[10px] font-bold cursor-pointer whitespace-nowrap mr-0.5 ${
                          isOverlapOpen
                            ? 'bg-indigo-600 border-indigo-600 text-white'
                            : 'bg-[var(--theme-bg-surface)] border-indigo-400/60 text-indigo-600 dark:text-indigo-300 hover:border-indigo-500'
                        }`}
                      >
                        <Layers className="w-3 h-3" />
                        <span>Stack ({overlappingSiblings.length + 1})</span>
                      </button>

                      {isOverlapOpen && (
                        <div
                          data-testid={`board-overlap-popover-${card.tabId}`}
                          className="absolute right-0 top-full mt-1.5 w-64 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] shadow-2xl p-2 z-50 text-xs space-y-1.5"
                        >
                          <div className="px-1 text-[11px] font-semibold text-[var(--theme-text-muted)]">
                            Overlapping Windows ({overlappingSiblings.length + 1})
                          </div>
                          <div className="max-h-36 overflow-y-auto space-y-0.5">
                            {overlappingSiblings.map((sib) => {
                              const sibTab = tabMap.get(sib.tabId);
                              if (!sibTab) return null;
                              return (
                                <button
                                  key={sib.tabId}
                                  type="button"
                                  onClick={() => {
                                    bringBoardCardFront(sib.tabId);
                                    setOverlapMenuTabId(null);
                                  }}
                                  className="w-full flex items-center gap-1.5 px-2 py-1.5 rounded-lg hover:bg-[var(--theme-bg-elevated)] text-left font-medium cursor-pointer"
                                >
                                  {iconForKind(sibTab.kind)}
                                  <span className="flex-1 truncate">{sibTab.title}</span>
                                  <span className="text-[10px] text-indigo-600 dark:text-indigo-400 font-semibold shrink-0">
                                    Front
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                          <div className="border-t border-[var(--theme-border)] pt-1.5 grid grid-cols-2 gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                sendBoardCardBack(card.tabId);
                                setOverlapMenuTabId(null);
                              }}
                              className="px-2 py-1.5 rounded-lg border border-[var(--theme-border)] hover:bg-[var(--theme-bg-elevated)] font-medium cursor-pointer text-[11px]"
                            >
                              Send Behind
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                recordUndoSnapshot();
                                cascadeBoardOverlapCluster(card.tabId);
                                setOverlapMenuTabId(null);
                              }}
                              className="px-2 py-1.5 rounded-lg border border-[var(--theme-border)] hover:bg-[var(--theme-bg-elevated)] font-medium cursor-pointer text-[11px]"
                            >
                              Fan Stack
                            </button>
                          </div>
                          {overlappingSiblings[0] && (
                            <button
                              type="button"
                              onClick={() => {
                                promoteSupportingTab(card.tabId, 'focus');
                                const targetLeafId = canvasWorkspace.activeSplitLeafId || 'leaf-0';
                                applyFluidDrop({
                                  tabId: overlappingSiblings[0].tabId,
                                  targetLeafId,
                                  zone: 'right',
                                });
                                setOverlapMenuTabId(null);
                              }}
                              className="w-full px-3 py-1.5 rounded-lg bg-indigo-600 text-white font-semibold hover:bg-indigo-500 cursor-pointer text-[11px] flex items-center justify-center gap-1.5 tracking-normal"
                            >
                              <Columns2 className="w-3.5 h-3.5 shrink-0" />
                              <span>Open Top Pair in Split</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Per-Window Touch Mode Toggle (Interact vs Pan-Lock) */}
                  <button
                    type="button"
                    data-testid={`board-card-touch-mode-${card.tabId}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleCardTouchMode(card.tabId, bodyInteractive);
                    }}
                    title={
                      bodyInteractive
                        ? 'Window Touch: Interactive (tap to Pan-Lock so 1-finger drag pans board)'
                        : 'Window Touch: Pan-Locked (tap to unlock direct inner touch/scroll)'
                    }
                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[10px] font-bold cursor-pointer whitespace-nowrap mr-0.5 transition-colors ${
                      bodyInteractive
                        ? 'border-emerald-500/40 bg-emerald-500/12 text-emerald-600 dark:text-emerald-400'
                        : 'border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-[var(--theme-text-muted)] hover:text-[var(--theme-accent)]'
                    }`}
                  >
                    {bodyInteractive ? (
                      <>
                        <MousePointerClick className="w-2.5 h-2.5 shrink-0" />
                        <span className="hidden md:inline">Interact</span>
                      </>
                    ) : (
                      <>
                        <Hand className="w-2.5 h-2.5 shrink-0" />
                        <span className="hidden md:inline">Pan-Lock</span>
                      </>
                    )}
                  </button>

                  {/* Quick Focus / Center Viewport on Window */}
                  <button
                    type="button"
                    data-testid={`board-card-focus-view-${card.tabId}`}
                    aria-label={`Center view on ${tab.title}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      centerViewportOnRect({
                        x: card.x,
                        y: card.y,
                        w: card.w,
                        h: card.collapsed ? 42 : card.h,
                      });
                    }}
                    title="Center & zoom desk viewport on this window"
                    className="p-1 rounded-md text-[var(--theme-text-muted)] hover:text-cyan-500 hover:bg-[var(--theme-bg-surface)] cursor-pointer"
                  >
                    <Target className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    aria-label={`Open ${tab.title} in Split Studio`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenInStudio(card.tabId);
                    }}
                    title="Focus in Split Studio mode"
                    className="p-1 rounded-md text-[var(--theme-text-muted)] hover:text-indigo-600 hover:bg-[var(--theme-bg-surface)] cursor-pointer"
                  >
                    <Maximize2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label={card.collapsed ? `Expand ${tab.title}` : `Collapse ${tab.title}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleBoardCardCollapse(card.tabId);
                    }}
                    title={card.collapsed ? 'Expand card' : 'Collapse card'}
                    className="p-1 rounded-md text-[var(--theme-text-muted)] hover:text-[var(--theme-text-primary)] hover:bg-[var(--theme-bg-surface)] cursor-pointer"
                  >
                    {card.collapsed ? (
                      <ChevronDown className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronUp className="w-3.5 h-3.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    aria-label={`Remove ${tab.title} from board`}
                    onClick={(e) => {
                      e.stopPropagation();
                      recordUndoSnapshot();
                      removeCardFromActiveBoard(card.tabId);
                    }}
                    title="Remove from board (keeps tab)"
                    className="p-1 rounded-md text-[var(--theme-text-muted)] hover:text-rose-500 hover:bg-[var(--theme-bg-surface)] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </header>

              {!card.collapsed && (
                <div
                  data-board-card-body="true"
                  className="relative flex-1 min-h-0 overflow-hidden rounded-b-xl select-text cursor-auto"
                >
                  {renderTabContent(tab, { location: 'board', slotZIndex: card.zIndex })}

                  {/* Touch Policy Shield for Pan-Locked / Unfocused Windows (prevents 1-finger pan getting trapped inside iframes) */}
                  {!bodyInteractive && (
                    <div
                      data-testid={`board-card-touch-shield-${card.tabId}`}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        startViewportPan(e, () => {
                          setFocusedCardTabId(card.tabId);
                          bringBoardCardFront(card.tabId);
                          setCardTouchModeMap((prev) => ({
                            ...prev,
                            [card.tabId]: 'interact',
                          }));
                        });
                      }}
                      title="Drag to pan board · Tap to interact with window"
                      className="absolute inset-0 z-30 bg-transparent hover:bg-indigo-500/[0.03] flex items-end justify-center pb-2.5 cursor-grab active:cursor-grabbing touch-none transition-colors group/shield"
                    >
                      <span className="pointer-events-none px-2.5 py-1 rounded-full bg-slate-900/80 text-white text-[10px] font-semibold shadow-md opacity-0 group-hover/shield:opacity-100 transition-opacity inline-flex items-center gap-1">
                        <Lock className="w-2.5 h-2.5 text-amber-400" />
                        <span>Pan-Locked · Tap to Interact or Drag to Pan</span>
                      </span>
                    </div>
                  )}
                </div>
              )}

              {!card.collapsed && (
                <>
                  <div
                    data-testid={`board-resize-n-${card.tabId}`}
                    onPointerDown={(e) => startResizeCard(card, 'n', e)}
                    title="Resize top edge"
                    className="absolute -top-1.5 left-4 right-4 h-3 cursor-ns-resize touch-none z-20"
                  />
                  <div
                    data-testid={`board-resize-s-${card.tabId}`}
                    onPointerDown={(e) => startResizeCard(card, 's', e)}
                    title="Resize bottom edge"
                    className="absolute -bottom-1.5 left-4 right-4 h-3 cursor-ns-resize touch-none z-20"
                  />
                  <div
                    data-testid={`board-resize-e-${card.tabId}`}
                    onPointerDown={(e) => startResizeCard(card, 'e', e)}
                    title="Resize right edge"
                    className="absolute right-0 -mr-1.5 top-4 bottom-4 w-3 cursor-ew-resize touch-none z-20"
                  />
                  <div
                    data-testid={`board-resize-w-${card.tabId}`}
                    onPointerDown={(e) => startResizeCard(card, 'w', e)}
                    title="Resize left edge"
                    className="absolute left-0 -ml-1.5 top-4 bottom-4 w-3 cursor-ew-resize touch-none z-20"
                  />
                  <div
                    data-testid={`board-resize-nw-${card.tabId}`}
                    onPointerDown={(e) => startResizeCard(card, 'nw', e)}
                    title="Resize top-left corner"
                    className="absolute -top-1.5 -left-1.5 w-5 h-5 cursor-nwse-resize touch-none z-25"
                  />
                  <div
                    data-testid={`board-resize-ne-${card.tabId}`}
                    onPointerDown={(e) => startResizeCard(card, 'ne', e)}
                    title="Resize top-right corner"
                    className="absolute -top-1.5 -right-1.5 w-5 h-5 cursor-nesw-resize touch-none z-25"
                  />
                  <div
                    data-testid={`board-resize-sw-${card.tabId}`}
                    onPointerDown={(e) => startResizeCard(card, 'sw', e)}
                    title="Resize bottom-left corner"
                    className="absolute -bottom-1.5 -left-1.5 w-5 h-5 cursor-nesw-resize touch-none z-25"
                  />
                  <div
                    data-testid={`board-resize-se-${card.tabId}`}
                    onPointerDown={(e) => startResizeCard(card, 'se', e)}
                    title="Resize bottom-right corner"
                    className="absolute -bottom-1 -right-1 w-5 h-5 cursor-nwse-resize touch-none z-25 flex items-end justify-end p-1 opacity-55 hover:opacity-100"
                  >
                    <span className="w-2.5 h-2.5 border-r-2 border-b-2 border-[var(--theme-text-muted)] rounded-br-xs" />
                  </div>
                </>
              )}
            </article>
          );
        })}

        {/* 4. Tactile Sticky Notes */}
        {board.stickies.map((sticky) => {
          if (collapsedZoneMeta.hiddenStickyIds.has(sticky.id)) return null;
          const palette = STICKY_COLOR_STYLES[sticky.color] || STICKY_COLOR_STYLES.amber;
          const nextColor =
            STICKY_COLOR_ORDER[(STICKY_COLOR_ORDER.indexOf(sticky.color) + 1) % STICKY_COLOR_ORDER.length];
          const isConnectSource = connectFromId === sticky.id;
          const isSelected = selectedSet.has(sticky.id);

          return (
            <div
              key={sticky.id}
              data-board-node={sticky.id}
              data-testid={`board-sticky-${sticky.id}`}
              onPointerDownCapture={() => {
                if (!connectMode && sticky.zIndex < topNodeZ) {
                  bringBoardStickyFront(sticky.id);
                }
              }}
              onPointerDown={() => {
                if (connectMode) handleNodeConnectClick(sticky.id);
              }}
              style={{
                left: `${sticky.x}px`,
                top: `${sticky.y}px`,
                width: `${sticky.w}px`,
                height: `${sticky.h}px`,
                zIndex: sticky.zIndex,
              }}
              className={`absolute flex flex-col rounded-xl border shadow-sm overflow-hidden ${palette.bg} ${palette.border} ${
                isConnectSource
                  ? 'ring-2 ring-indigo-500'
                  : isSelected
                    ? 'ring-2 ring-cyan-500'
                    : ''
              }`}
            >
              <div
                onPointerDown={(e) => startDragSticky(sticky, e)}
                className="h-7 px-2.5 flex items-center justify-between gap-2 cursor-grab active:cursor-grabbing shrink-0 touch-none"
              >
                <span className={`text-[10px] font-bold uppercase tracking-wider opacity-70 ${palette.text}`}>
                  Sticky Note
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-label="Change sticky note color"
                    onClick={() => updateBoardSticky(sticky.id, { color: nextColor }, true)}
                    className={`w-3 h-3 rounded-full ${palette.dot} border border-black/15 cursor-pointer`}
                  />
                  <button
                    type="button"
                    aria-label="Delete sticky note"
                    onClick={() => {
                      recordUndoSnapshot();
                      deleteBoardSticky(sticky.id);
                    }}
                    className={`opacity-60 hover:opacity-100 hover:text-rose-600 cursor-pointer ${palette.text}`}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <textarea
                value={sticky.text}
                onPointerDown={(e) => e.stopPropagation()}
                onChange={(e) => updateBoardSticky(sticky.id, { text: e.target.value }, false)}
                onBlur={() => updateBoardSticky(sticky.id, { text: sticky.text }, true)}
                placeholder="Write a key formula, mnemonic, or exam reminder..."
                className={`flex-1 w-full resize-none bg-transparent border-0 px-2.5 pb-2.5 text-xs leading-relaxed focus:outline-none select-text ${palette.text}`}
              />

              <div
                onPointerDown={(e) => startResizeSticky(sticky, e)}
                className="absolute right-0.5 bottom-0.5 w-4 h-4 cursor-nwse-resize opacity-45 hover:opacity-100 flex items-end justify-end p-0.5 touch-none"
              >
                <span className="w-2 h-2 border-r-2 border-b-2 border-current rounded-br-xs opacity-60" />
              </div>
            </div>
          );
        })}

        {/* 5. Custom Board Nodes (Mind Map, Formula, Excerpt, Text Card, Image Card) */}
        {customNodes.map((node) => {
          if (collapsedZoneMeta.hiddenNodeIds.has(node.id)) return null;
          const palette = STICKY_COLOR_STYLES[node.color] || STICKY_COLOR_STYLES.sky;
          const nextColor =
            STICKY_COLOR_ORDER[(STICKY_COLOR_ORDER.indexOf(node.color) + 1) % STICKY_COLOR_ORDER.length];
          const meta = CUSTOM_NODE_KIND_META[node.kind] || CUSTOM_NODE_KIND_META.text;
          const isConnectSource = connectFromId === node.id;
          const isSelected = selectedSet.has(node.id);

          return (
            <div
              key={node.id}
              data-board-node={node.id}
              data-testid={`board-custom-node-${node.id}`}
              onPointerDownCapture={() => {
                if (!connectMode && node.zIndex < topNodeZ) {
                  bringBoardCustomNodeFront(node.id);
                }
              }}
              onPointerDown={() => {
                if (connectMode) handleNodeConnectClick(node.id);
              }}
              style={{
                left: `${node.x}px`,
                top: `${node.y}px`,
                width: `${node.w}px`,
                height: node.collapsed ? '42px' : `${node.h}px`,
                zIndex: node.zIndex,
              }}
              className={`absolute flex flex-col rounded-xl border shadow-md overflow-hidden ${palette.bg} ${palette.border} ${
                isConnectSource
                  ? 'ring-2 ring-indigo-500'
                  : isSelected
                    ? 'ring-2 ring-cyan-500'
                    : ''
              }`}
            >
              <div
                onPointerDown={(e) => startDragCustomNode(node, e)}
                className="h-9 px-2.5 border-b border-black/10 dark:border-white/10 flex items-center justify-between gap-1.5 cursor-grab active:cursor-grabbing shrink-0 touch-none"
              >
                <div className="flex items-center gap-1.5 min-w-0 flex-1">
                  {meta.icon}
                  <input
                    type="text"
                    value={node.title}
                    onPointerDown={(e) => e.stopPropagation()}
                    onChange={(e) => updateBoardCustomNode(node.id, { title: e.target.value }, false)}
                    onBlur={() => updateBoardCustomNode(node.id, { title: node.title.trim() || meta.label }, true)}
                    className={`min-w-0 flex-1 bg-transparent border-0 text-xs font-bold focus:outline-none truncate ${palette.text}`}
                  />
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    aria-label="Cycle node color"
                    onClick={() => updateBoardCustomNode(node.id, { color: nextColor }, true)}
                    className={`w-3 h-3 rounded-full ${palette.dot} border border-black/15 cursor-pointer`}
                  />
                  <button
                    type="button"
                    aria-label={node.collapsed ? 'Expand node' : 'Collapse node'}
                    onClick={() => updateBoardCustomNode(node.id, { collapsed: !node.collapsed }, true)}
                    className={`opacity-70 hover:opacity-100 cursor-pointer ${palette.text}`}
                  >
                    {node.collapsed ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
                  </button>
                  <button
                    type="button"
                    aria-label="Delete custom node"
                    onClick={() => {
                      recordUndoSnapshot();
                      deleteBoardCustomNode(node.id);
                    }}
                    className={`opacity-70 hover:opacity-100 hover:text-rose-600 cursor-pointer ${palette.text}`}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {!node.collapsed && (
                <div className="flex-1 min-h-0 flex flex-col p-2 gap-1.5 select-text">
                  {node.kind === 'image' && (
                    <div className="space-y-1 shrink-0">
                      <input
                        type="url"
                        value={node.imageUrl || ''}
                        onPointerDown={(e) => e.stopPropagation()}
                        onChange={(e) => updateBoardCustomNode(node.id, { imageUrl: e.target.value }, false)}
                        onBlur={() => updateBoardCustomNode(node.id, { imageUrl: node.imageUrl }, true)}
                        placeholder="Paste diagram / image URL..."
                        className="w-full px-2 py-0.5 rounded border border-black/15 dark:border-white/15 bg-white/50 dark:bg-black/20 text-[11px]"
                      />
                      {node.imageUrl && (
                        <img
                          src={node.imageUrl}
                          alt={node.title}
                          className="w-full max-h-28 object-contain rounded border border-black/10"
                        />
                      )}
                    </div>
                  )}

                  <textarea
                    value={node.content}
                    onPointerDown={(e) => e.stopPropagation()}
                    onChange={(e) => updateBoardCustomNode(node.id, { content: e.target.value }, false)}
                    onBlur={() => updateBoardCustomNode(node.id, { content: node.content }, true)}
                    placeholder={`Enter ${meta.label.toLowerCase()} details...`}
                    className={`flex-1 w-full resize-none bg-transparent border-0 text-xs leading-relaxed focus:outline-none ${
                      node.kind === 'formula' ? 'font-mono font-semibold' : ''
                    } ${palette.text}`}
                  />

                  {node.kind === 'excerpt' && (
                    <input
                      type="text"
                      value={node.sourceCitation || ''}
                      onPointerDown={(e) => e.stopPropagation()}
                      onChange={(e) =>
                        updateBoardCustomNode(node.id, { sourceCitation: e.target.value }, false)
                      }
                      onBlur={() =>
                        updateBoardCustomNode(node.id, { sourceCitation: node.sourceCitation }, true)
                      }
                      placeholder="Citation (e.g., Ind AS 115 · Para 31)"
                      className="w-full px-2 py-0.5 rounded border border-black/15 dark:border-white/15 bg-white/40 dark:bg-black/20 text-[10px] font-medium shrink-0"
                    />
                  )}
                </div>
              )}

              {!node.collapsed && (
                <div
                  onPointerDown={(e) => startResizeCustomNode(node, e)}
                  className="absolute right-0.5 bottom-0.5 w-4 h-4 cursor-nwse-resize opacity-45 hover:opacity-100 flex items-end justify-end p-0.5 touch-none"
                >
                  <span className="w-2 h-2 border-r-2 border-b-2 border-current rounded-br-xs opacity-60" />
                </div>
              )}
            </div>
          );
        })}

        {/* 6. Marquee Multi-Select Rectangle */}
        {marqueeRect && (
          <div
            data-testid="board-marquee-rect"
            style={{
              left: `${marqueeRect.w < 0 ? marqueeRect.x + marqueeRect.w : marqueeRect.x}px`,
              top: `${marqueeRect.h < 0 ? marqueeRect.y + marqueeRect.h : marqueeRect.y}px`,
              width: `${Math.abs(marqueeRect.w)}px`,
              height: `${Math.abs(marqueeRect.h)}px`,
              zIndex: 999,
            }}
            className="pointer-events-none absolute border-2 border-dashed border-cyan-500 bg-cyan-500/12 rounded-md"
          />
        )}
      </div>

      {/* Freely Movable 4-Edge (Top / Bottom / Left / Right) & Hideable Spatial Studio Tools Bar */}
      <div
        className={`pointer-events-none absolute z-30 flex ${toolbarContainerPosClass}`}
      >
        {toolbarHidden ? (
          /* Hidden Toolbar Reveal Pill on the active edge */
          <button
            type="button"
            data-board-hud="true"
            data-testid="board-toolbar-reveal-btn"
            onClick={(e) => {
              e.stopPropagation();
              setToolbarHidden(false);
            }}
            title={`Show Spatial Desk Tools Bar (currently docked ${toolbarEdge})`}
            className="pointer-events-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-[var(--theme-border-strong)] bg-[var(--theme-bg-surface)]/95 hover:bg-[var(--theme-bg-elevated)] backdrop-blur-xl shadow-xl text-xs font-bold text-[var(--theme-text-primary)] hover:border-[var(--theme-accent)] cursor-pointer transition-all"
          >
            {toolbarEdge === 'top' ? (
              <ChevronDown className="w-3.5 h-3.5 text-[var(--theme-accent)]" />
            ) : toolbarEdge === 'left' ? (
              <ChevronRight className="w-3.5 h-3.5 text-[var(--theme-accent)]" />
            ) : toolbarEdge === 'right' ? (
              <ChevronLeft className="w-3.5 h-3.5 text-[var(--theme-accent)]" />
            ) : (
              <ChevronUp className="w-3.5 h-3.5 text-[var(--theme-accent)]" />
            )}
            <span>Desk Tools ({board.cards.length})</span>
          </button>
        ) : (
          <div
            data-board-hud="true"
            onClick={(e) => e.stopPropagation()}
            className="pointer-events-auto relative max-w-full max-h-full flex items-center"
          >
            {/* + Node Popover */}
            {nodeMenuOpen && (
              <div
                className={`absolute ${popoverAlignClass} w-48 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] shadow-2xl p-1.5 z-50 text-xs space-y-0.5`}
              >
                <div className="px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[var(--theme-text-muted)]">
                  Insert Spatial Node
                </div>
                {(Object.keys(CUSTOM_NODE_KIND_META) as CanvasBoardCustomNodeKind[]).map((k) => (
                  <button
                    key={k}
                    type="button"
                    data-testid={`dock-node-${k}`}
                    onClick={() => handleAddCustomNodeAtCenter(k)}
                    className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-[var(--theme-bg-elevated)] text-left font-medium cursor-pointer"
                  >
                    {CUSTOM_NODE_KIND_META[k].icon}
                    <span>{CUSTOM_NODE_KIND_META[k].label}</span>
                  </button>
                ))}
              </div>
            )}

            {/* Templates Popover */}
            {templateMenuOpen && (
              <div
                className={`absolute ${popoverAlignClass} w-60 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] shadow-2xl p-1.5 z-50 text-xs space-y-1`}
              >
                <div className="px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[var(--theme-text-muted)]">
                  Board Templates
                </div>
                {BOARD_TEMPLATE_OPTIONS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    data-testid={`board-template-${t.id}`}
                    onClick={() => {
                      recordUndoSnapshot();
                      applyBoardTemplateLayout(t.id);
                      setTemplateMenuOpen(false);
                    }}
                    className="w-full px-2.5 py-1.5 rounded-lg hover:bg-[var(--theme-bg-elevated)] text-left cursor-pointer"
                  >
                    <p className="font-semibold text-[var(--theme-text-primary)]">{t.label}</p>
                    <p className="text-[10px] text-[var(--theme-text-muted)]">{t.desc}</p>
                  </button>
                ))}
              </div>
            )}

            {/* Find / Jump to Card Popover */}
            {findCardMenuOpen && (
              <div
                data-testid="board-find-card-popover"
                className={`absolute ${popoverAlignClass} w-68 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] shadow-2xl p-2 z-50 text-xs space-y-2`}
              >
                <div className="flex items-center gap-1.5 px-2 py-1 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)]">
                  <Search className="w-3.5 h-3.5 text-[var(--theme-text-muted)] shrink-0" />
                  <input
                    type="text"
                    autoFocus
                    value={findCardQuery}
                    onChange={(e) => setFindCardQuery(e.target.value)}
                    placeholder="Jump to window, node, or cluster..."
                    className="flex-1 bg-transparent text-xs focus:outline-none"
                  />
                </div>
                <div className="max-h-48 overflow-y-auto space-y-1">
                  {searchableBoardItems.length === 0 ? (
                    <p className="py-3 text-center text-[11px] text-[var(--theme-text-muted)]">
                      No matching items on this desk.
                    </p>
                  ) : (
                    searchableBoardItems.map((it) => (
                      <button
                        key={it.id}
                        type="button"
                        data-testid={`board-jump-item-${it.id}`}
                        onClick={() => {
                          centerViewportOnRect(it.rect);
                          if (it.tabId) {
                            setFocusedCardTabId(it.tabId);
                            bringBoardCardFront(it.tabId);
                          }
                          setFindCardMenuOpen(false);
                        }}
                        className="w-full px-2.5 py-1.5 rounded-lg hover:bg-[var(--theme-bg-elevated)] flex items-center justify-between gap-2 text-left cursor-pointer"
                      >
                        <span className="truncate font-semibold text-[var(--theme-text-primary)]">
                          {it.title}
                        </span>
                        <span className="text-[9.5px] font-mono text-[var(--theme-accent)] shrink-0">
                          {it.subtitle}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* Touch Policy, 4-Edge Position & Canvas Surface Popover */}
            {touchPolicyMenuOpen && (
              <div
                data-testid="board-touch-policy-popover"
                className={`absolute ${popoverAlignClass} w-72 rounded-2xl border border-[var(--theme-border-strong)] bg-[var(--theme-bg-surface)] shadow-2xl p-3 z-50 text-xs space-y-3`}
              >
                <div className="space-y-1">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--theme-text-muted)]">
                    Window Touch Policy
                  </div>
                  {(
                    [
                      {
                        id: 'smart-focus',
                        label: 'Smart Focus (Recommended)',
                        desc: 'Focused window accepts inner touch; unfocused windows pan board & tap to unlock.',
                      },
                      {
                        id: 'direct-interact',
                        label: 'Direct Interact All',
                        desc: 'All windows accept inner touch/scroll immediately; drag headers to move.',
                      },
                      {
                        id: 'pan-first',
                        label: 'Pan-First Guard',
                        desc: '1-finger drag always pans board unless a window is set to Interact.',
                      },
                    ] as const
                  ).map((tp) => (
                    <button
                      key={tp.id}
                      type="button"
                      data-testid={`board-touch-policy-${tp.id}`}
                      onClick={() => handleSetTouchPolicy(tp.id)}
                      className={`w-full p-2 rounded-xl border text-left cursor-pointer transition-colors ${
                        touchPolicy === tp.id
                          ? 'border-[var(--theme-accent)] bg-[var(--theme-accent)]/12 text-[var(--theme-text-primary)]'
                          : 'border-[var(--theme-border)] hover:bg-[var(--theme-bg-elevated)] text-[var(--theme-text-secondary)]'
                      }`}
                    >
                      <div className="font-bold text-xs">{tp.label}</div>
                      <div className="text-[10.5px] text-[var(--theme-text-muted)] leading-snug mt-0.5">
                        {tp.desc}
                      </div>
                    </button>
                  ))}
                </div>

                <div className="space-y-1 border-t border-[var(--theme-border)] pt-2">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--theme-text-muted)]">
                    Move Tools Bar to Edge
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {(['top', 'bottom', 'left', 'right'] as const).map((edge) => (
                      <button
                        key={edge}
                        type="button"
                        data-testid={`board-toolbar-edge-${edge}`}
                        onClick={() => handleSetToolbarEdge(edge)}
                        className={`py-1.5 rounded-lg border text-[11px] font-bold capitalize cursor-pointer ${
                          toolbarEdge === edge
                            ? 'bg-indigo-600 text-white border-indigo-600'
                            : 'border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-[var(--theme-text-secondary)]'
                        }`}
                      >
                        {edge}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1 border-t border-[var(--theme-border)] pt-2">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--theme-text-muted)]">
                    Desk Surface Pattern
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {(['dots', 'grid', 'clean'] as const).map((pat) => (
                      <button
                        key={pat}
                        type="button"
                        data-testid={`board-bg-pattern-${pat}`}
                        onClick={() => handleSetBgPattern(pat)}
                        className={`py-1 rounded-lg border text-[11px] font-bold capitalize cursor-pointer ${
                          bgPattern === pat
                            ? 'bg-indigo-600 text-white border-indigo-600'
                            : 'border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-[var(--theme-text-secondary)]'
                        }`}
                      >
                        {pat}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Main Movable Tools Dock (Adapts between Horizontal Bar for Top/Bottom and Vertical Rail for Left/Right) */}
            <div
              data-testid="board-bottom-tools-dock"
              data-toolbar-orientation={isVerticalToolbar ? 'vertical' : 'horizontal'}
              className={`flex ${
                isVerticalToolbar
                  ? 'flex-col items-center gap-1 p-1.5 max-h-[82vh] overflow-y-auto'
                  : 'flex-row items-center gap-1 p-1.5 max-w-[95vw] overflow-x-auto'
              } rounded-2xl bg-[var(--theme-bg-surface)]/95 backdrop-blur-xl border border-[var(--theme-border-strong)] shadow-2xl scrollbar-none`}
            >
              {/* Drag-to-Any-Edge Handle / 1-Tap Edge Cycle Button */}
              <button
                type="button"
                data-testid="board-toolbar-edge-cycle"
                onPointerDown={startToolbarEdgeDrag}
                title={`Drag to move toolbar to Top, Bottom, Left, or Right edge (or tap to cycle · currently ${toolbarEdge})`}
                className="p-1.5 rounded-lg text-[var(--theme-text-muted)] hover:text-[var(--theme-accent)] hover:bg-[var(--theme-bg-elevated)] cursor-grab active:cursor-grabbing shrink-0 touch-none"
              >
                <GripHorizontal className={`w-3.5 h-3.5 ${isVerticalToolbar ? 'rotate-90' : ''}`} />
              </button>

              <button
                type="button"
                data-testid="dock-add-material"
                onClick={() => setCanvasLauncherOpen(true)}
                className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
                title="Add study material from Launchpad"
              >
                <Plus className="w-3.5 h-3.5" />
                {!isVerticalToolbar && <span>Material</span>}
              </button>

              <button
                type="button"
                data-testid="dock-add-node"
                onClick={(e) => {
                  e.stopPropagation();
                  setNodeMenuOpen((v) => !v);
                  setTemplateMenuOpen(false);
                  setTouchPolicyMenuOpen(false);
                  setFindCardMenuOpen(false);
                }}
                className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium text-[var(--theme-text-secondary)] hover:bg-[var(--theme-bg-elevated)] cursor-pointer whitespace-nowrap shrink-0"
                title="Insert Mind Map, Formula, Excerpt, Text or Image node"
              >
                <Network className="w-3.5 h-3.5 text-violet-500" />
                {!isVerticalToolbar && <span className="hidden sm:inline">+ Node</span>}
              </button>

              <button
                type="button"
                data-testid="dock-add-note"
                onClick={() => createAndOpenNoteInCanvas('', '', '', 'active-pane')}
                className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium text-[var(--theme-text-secondary)] hover:bg-[var(--theme-bg-elevated)] cursor-pointer whitespace-nowrap shrink-0"
                title="Create quick study note card"
              >
                <FilePlus2 className="w-3.5 h-3.5 text-indigo-500" />
                {!isVerticalToolbar && <span className="hidden sm:inline">Note</span>}
              </button>

              <button
                type="button"
                data-testid="dock-add-sticky"
                onClick={handleAddStickyAtCenter}
                className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium text-[var(--theme-text-secondary)] hover:bg-[var(--theme-bg-elevated)] cursor-pointer whitespace-nowrap shrink-0"
                title="Drop sticky note on desk"
              >
                <StickyNote className="w-3.5 h-3.5 text-amber-500" />
                {!isVerticalToolbar && <span className="hidden sm:inline">Sticky</span>}
              </button>

              <button
                type="button"
                data-testid="dock-add-zone"
                onClick={handleAddZoneAtCenter}
                className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium text-[var(--theme-text-secondary)] hover:bg-[var(--theme-bg-elevated)] cursor-pointer whitespace-nowrap shrink-0"
                title="Add study cluster frame"
              >
                <FolderPlus className="w-3.5 h-3.5 text-sky-500" />
                {!isVerticalToolbar && <span className="hidden sm:inline">Zone</span>}
              </button>

              <button
                type="button"
                data-testid="dock-connect"
                onClick={() => {
                  setConnectMode((v) => !v);
                  setConnectFromId(null);
                }}
                className={`inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                  connectMode
                    ? 'bg-indigo-600 text-white'
                    : 'text-[var(--theme-text-secondary)] hover:bg-[var(--theme-bg-elevated)]'
                }`}
                title="Draw concept link between two items"
              >
                <Link2 className="w-3.5 h-3.5" />
                {!isVerticalToolbar && <span className="hidden sm:inline">Link</span>}
              </button>

              <button
                type="button"
                data-testid="dock-marquee-select"
                aria-pressed={selectToolActive}
                onClick={() => setSelectToolActive((v) => !v)}
                className={`inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                  selectToolActive
                    ? 'bg-cyan-600 text-white'
                    : 'text-[var(--theme-text-secondary)] hover:bg-[var(--theme-bg-elevated)]'
                }`}
                title="Marquee multi-select tool (or hold Shift + drag)"
              >
                <BoxSelect className="w-3.5 h-3.5" />
                {!isVerticalToolbar && <span className="hidden md:inline">Select</span>}
              </button>

              <button
                type="button"
                data-testid="dock-board-templates"
                onClick={(e) => {
                  e.stopPropagation();
                  setTemplateMenuOpen((v) => !v);
                  setNodeMenuOpen(false);
                  setTouchPolicyMenuOpen(false);
                  setFindCardMenuOpen(false);
                }}
                className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium text-[var(--theme-text-secondary)] hover:bg-[var(--theme-bg-elevated)] cursor-pointer whitespace-nowrap shrink-0"
                title="Apply Spatial Board Template"
              >
                <LayoutTemplate className="w-3.5 h-3.5 text-emerald-500" />
                {!isVerticalToolbar && <span className="hidden lg:inline">Templates</span>}
              </button>

              {/* Find / Jump to Window on Desk */}
              <button
                type="button"
                data-testid="dock-find-card"
                onClick={(e) => {
                  e.stopPropagation();
                  setFindCardMenuOpen((v) => !v);
                  setNodeMenuOpen(false);
                  setTemplateMenuOpen(false);
                  setTouchPolicyMenuOpen(false);
                }}
                className={`inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium cursor-pointer whitespace-nowrap shrink-0 ${
                  findCardMenuOpen
                    ? 'bg-indigo-600 text-white'
                    : 'text-[var(--theme-text-secondary)] hover:bg-[var(--theme-bg-elevated)]'
                }`}
                title="Find & jump to any window or cluster on the desk"
              >
                <Compass className="w-3.5 h-3.5 text-cyan-500" />
                {!isVerticalToolbar && <span className="hidden lg:inline">Jump</span>}
              </button>

              {/* Touch Policy & 4-Edge Settings Button */}
              <button
                type="button"
                data-testid="dock-touch-policy-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  setTouchPolicyMenuOpen((v) => !v);
                  setNodeMenuOpen(false);
                  setTemplateMenuOpen(false);
                  setFindCardMenuOpen(false);
                }}
                className={`inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                  touchPolicyMenuOpen
                    ? 'bg-indigo-600 text-white'
                    : 'bg-[var(--theme-bg-elevated)] text-[var(--theme-text-primary)] hover:border-[var(--theme-accent)]'
                }`}
                title="Touch Policy, 4-Edge Toolbar Placement & Grid Pattern"
              >
                <Hand className="w-3.5 h-3.5 text-amber-500" />
                {!isVerticalToolbar && (
                  <span className="hidden md:inline">
                    {touchPolicy === 'smart-focus'
                      ? 'Smart Touch'
                      : touchPolicy === 'direct-interact'
                        ? 'Direct Touch'
                        : 'Pan-First'}
                  </span>
                )}
              </button>

              <button
                type="button"
                data-testid="dock-snap-toggle"
                aria-pressed={snapToGrid}
                onClick={() => setSnapToGrid((v) => !v)}
                className={`inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                  snapToGrid
                    ? 'bg-emerald-600 text-white'
                    : 'text-[var(--theme-text-secondary)] hover:bg-[var(--theme-bg-elevated)]'
                }`}
                title="Snap to 24px spatial grid"
              >
                <Magnet className="w-3.5 h-3.5" />
              </button>

              <div
                className={
                  isVerticalToolbar
                    ? 'h-px w-5 bg-[var(--theme-border)] my-0.5 shrink-0'
                    : 'w-px h-4 bg-[var(--theme-border)] mx-0.5 shrink-0'
                }
              />

              <button
                type="button"
                data-testid="dock-board-undo"
                disabled={historyStack.past.length === 0}
                onClick={handleBoardUndo}
                className="p-1.5 rounded-lg text-[var(--theme-text-secondary)] hover:bg-[var(--theme-bg-elevated)] disabled:opacity-35 cursor-pointer shrink-0"
                title="Undo board action"
              >
                <Undo2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                data-testid="dock-board-redo"
                disabled={historyStack.future.length === 0}
                onClick={handleBoardRedo}
                className="p-1.5 rounded-lg text-[var(--theme-text-secondary)] hover:bg-[var(--theme-bg-elevated)] disabled:opacity-35 cursor-pointer shrink-0"
                title="Redo board action"
              >
                <Redo2 className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                data-testid="dock-collapse-all"
                onClick={() => toggleAllBoardCardsCollapse()}
                className="p-1.5 rounded-lg text-[var(--theme-text-secondary)] hover:bg-[var(--theme-bg-elevated)] cursor-pointer shrink-0"
                title={anyCardExpanded ? 'Collapse all cards' : 'Expand all cards'}
              >
                {anyCardExpanded ? (
                  <Minimize2 className="w-3.5 h-3.5 text-slate-500" />
                ) : (
                  <Maximize2 className="w-3.5 h-3.5 text-indigo-500" />
                )}
              </button>

              <button
                type="button"
                data-testid="dock-tidy"
                onClick={() => {
                  recordUndoSnapshot();
                  tidyActiveBoard();
                }}
                className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium text-[var(--theme-text-secondary)] hover:bg-[var(--theme-bg-elevated)] cursor-pointer whitespace-nowrap shrink-0"
                title="Arrange all desk cards neatly"
              >
                <LayoutGrid className="w-3.5 h-3.5 text-indigo-500" />
                {!isVerticalToolbar && <span className="hidden lg:inline">Tidy</span>}
              </button>

              <div
                className={
                  isVerticalToolbar
                    ? 'h-px w-5 bg-[var(--theme-border)] my-0.5 shrink-0'
                    : 'w-px h-4 bg-[var(--theme-border)] mx-0.5 shrink-0'
                }
              />

              {/* Integrated Zoom & Fit Controls */}
              <button
                type="button"
                aria-label="Zoom out board"
                onClick={() => handleZoomStep(-0.12)}
                className="p-1.5 rounded-lg text-[var(--theme-text-secondary)] hover:bg-[var(--theme-bg-elevated)] cursor-pointer shrink-0"
                title="Zoom Out"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setBoardViewport({ panX: 0, panY: 0, zoom: 1 }, true)}
                title="Reset to 100% and origin"
                className="px-1.5 py-1 rounded-lg font-mono text-[11px] font-semibold tabular-nums text-[var(--theme-text-primary)] hover:bg-[var(--theme-bg-elevated)] cursor-pointer shrink-0"
              >
                {zoomPct}%
              </button>
              <button
                type="button"
                aria-label="Zoom in board"
                onClick={() => handleZoomStep(0.12)}
                className="p-1.5 rounded-lg text-[var(--theme-text-secondary)] hover:bg-[var(--theme-bg-elevated)] cursor-pointer shrink-0"
                title="Zoom In"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                data-testid="board-fit-btn"
                onClick={fitActiveBoard}
                title="Fit all cards into view"
                className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-semibold text-[var(--theme-text-secondary)] hover:bg-[var(--theme-bg-elevated)] cursor-pointer whitespace-nowrap shrink-0"
              >
                <Scan className="w-3.5 h-3.5 text-cyan-500" />
                {!isVerticalToolbar && <span className="hidden sm:inline">Fit</span>}
              </button>
              <button
                type="button"
                data-testid="dock-fit"
                onClick={fitActiveBoard}
                className="hidden"
                aria-hidden="true"
              />

              {/* Hide Tools Bar Button */}
              <button
                type="button"
                data-testid="board-toolbar-hide-btn"
                aria-label="Hide Spatial Desk Tools Bar"
                onClick={() => setToolbarHidden(true)}
                title="Hide Spatial Desk Tools Bar"
                className="p-1.5 rounded-lg text-[var(--theme-text-muted)] hover:text-rose-500 hover:bg-[var(--theme-bg-elevated)] cursor-pointer shrink-0"
              >
                <EyeOff className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
