import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AppWindow,
  ArrowDown,
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Columns2,
  Compass,
  Eye,
  FilePlus2,
  FileText,
  GitBranch,
  HardDrive,
  HelpCircle,
  Layers,
  ListChecks,
  ListTree,
  Lock,
  LockOpen,
  Maximize2,
  Minimize2,
  MoreHorizontal,
  PanelBottom,
  PenTool,
  Pin,
  PinOff,
  Presentation,
  RotateCcw,
  SlidersHorizontal,
  Square,
  X,
  Youtube,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { MIN_CONTENT_DIMENSIONS } from '../../lib/canvasFluidEngine';
import {
  computeFloatingBottomResizeRectPure,
  computeFloatingMoveRectPure,
  deriveOpenCanvasStageState,
  resolveFloatingEdgeDockSide,
  resolveFloatingSplitDropTarget,
  type FloatingBottomResizeEdge,
  type FloatingEdgeDockSide,
  type FloatingSplitDropTarget,
} from '../../lib/openCanvasEngine';
import {
  clampFloatingRect,
  computeFloatingLayerZOrder,
  snapFloatingRectWithSiblings,
  type WorkspaceBounds,
} from '../../lib/canvasWindowManager';
import { attachSafePointerSession } from '../../lib/gestureEngine';
import type { CanvasFloatingWindow, CanvasTab } from '../../types/study';
import { ErrorBoundary } from '../common/ErrorBoundary';
import { setActiveCardDragPayload } from '../common/useCardCanvasLaunch';
import { CanvasContextMenu, type CanvasContextMenuItem } from './CanvasContextMenu';
import {
  notifyWebDriveSlotsLayoutMoved,
  setNativeWebViewOverlayLock,
} from './webDriveSessionRegistry';
import { notifyVideoSlotsLayoutMoved } from './youtubeSessionRegistry';

type ResizeEdge = FloatingBottomResizeEdge;

const FLOAT_GROUPS = ['A', 'B', 'C'] as const;

interface CanvasFloatingWindowLayerProps {
  bounds: WorkspaceBounds;
  renderTabContent: (
    tab: CanvasTab,
    options: {
      location: 'floating';
      slotZIndex: number;
      slotOpacity?: number;
      compactMini?: boolean;
      outlineOpen?: boolean;
      onToggleOutline?: (next?: boolean) => void;
    }
  ) => React.ReactNode;
  onDragTabStart?: (tabId: string) => void;
  onDragTabEnd?: () => void;
}

const iconForFloatingTab = (kind: CanvasTab['kind']) => {
  if (kind === 'youtube') return <Youtube className="w-3.5 h-3.5 text-rose-500 shrink-0" />;
  if (kind === 'web') return <HardDrive className="w-3.5 h-3.5 text-sky-500 shrink-0" />;
  if (kind === 'doc') return <FileText className="w-3.5 h-3.5 text-amber-500 shrink-0" />;
  if (kind === 'a4') return <PenTool className="w-3.5 h-3.5 text-emerald-500 shrink-0" />;
  if (kind === 'spatial') return <Layers className="w-3.5 h-3.5 text-teal-500 shrink-0" />;
  if (kind === 'flashcard') return <BookOpen className="w-3.5 h-3.5 text-violet-500 shrink-0" />;
  if (kind === 'mcq') return <ListChecks className="w-3.5 h-3.5 text-orange-500 shrink-0" />;
  if (kind === 'quiz') return <HelpCircle className="w-3.5 h-3.5 text-indigo-500 shrink-0" />;
  if (kind === 'mindmap') return <GitBranch className="w-3.5 h-3.5 text-emerald-500 shrink-0" />;
  if (kind === 'slides') return <Presentation className="w-3.5 h-3.5 text-sky-500 shrink-0" />;
  if (kind === 'cheatsheet') return <BookOpen className="w-3.5 h-3.5 text-amber-500 shrink-0" />;
  if (kind === 'launchpad') return <Compass className="w-3.5 h-3.5 text-cyan-500 shrink-0" />;
  return <FilePlus2 className="w-3.5 h-3.5 text-indigo-500 shrink-0" />;
};

interface FloatingEdgeIconRailProps {
  side: 'left' | 'right';
  onDragTabStart?: (tabId: string) => void;
  onDragTabEnd?: () => void;
}

/**
 * Non-overlapping straight vertical icon sidebar rail (OnePlus Smart-Sidebar style)
 * rendered as a flex sibling outside the stage so it never overlaps window content.
 */
export function FloatingEdgeIconRail({
  side,
  onDragTabStart,
  onDragTabEnd,
}: FloatingEdgeIconRailProps) {
  const {
    canvasWorkspace,
    toggleMinimizeFloating,
    bringFloatingWindowFront,
    moveTabBetweenSplitAndFloat,
    hideCanvasTabToIdle,
    toggleCanvasTabLock,
    setEdgeDockSide,
  } = useStudy();

  const [menuTabId, setMenuTabId] = useState<string | null>(null);
  const anchorRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const railLongPressRef = useRef<number | null>(null);

  const windows = canvasWorkspace.floatingWindows || [];
  const lockedSet = useMemo(
    () => new Set(canvasWorkspace.lockedTabIds || []),
    [canvasWorkspace.lockedTabIds]
  );
  const tabMap = useMemo(
    () => new Map(canvasWorkspace.tabs.map((t) => [t.id, t])),
    [canvasWorkspace.tabs]
  );
  const minimizedWindows = useMemo(
    () => windows.filter((fw) => fw.minimized && tabMap.has(fw.tabId)),
    [windows, tabMap]
  );

  if (minimizedWindows.length === 0) return null;

  const activeTab = menuTabId ? tabMap.get(menuTabId) || null : null;
  const activeTabLocked = activeTab ? lockedSet.has(activeTab.id) : false;
  const railMenuItems: CanvasContextMenuItem[] = activeTab
    ? [
        {
          id: 'rail-restore',
          label: 'Restore Floating Window',
          icon: <AppWindow className="w-3.5 h-3.5 text-sky-500" />,
          onSelect: () => {
            toggleMinimizeFloating(activeTab.id);
            bringFloatingWindowFront(activeTab.id);
          },
        },
        {
          id: 'rail-lock-awake',
          label: activeTabLocked ? 'Unlock (Allow Auto-Sleep)' : 'Lock Awake (Keep in Memory)',
          icon: activeTabLocked ? (
            <Lock className="w-3.5 h-3.5 text-amber-500" />
          ) : (
            <LockOpen className="w-3.5 h-3.5 text-[var(--theme-text-muted)]" />
          ),
          checked: activeTabLocked,
          onSelect: () => toggleCanvasTabLock(activeTab.id),
        },
        {
          id: 'rail-split',
          label: 'Move to Split View',
          icon: <Columns2 className="w-3.5 h-3.5 text-emerald-500" />,
          onSelect: () => moveTabBetweenSplitAndFloat(activeTab.id, 'split'),
        },
        {
          id: 'rail-focus',
          label: 'Focus Solo Window',
          icon: <Maximize2 className="w-3.5 h-3.5 text-[var(--theme-accent)]" />,
          onSelect: () => moveTabBetweenSplitAndFloat(activeTab.id, 'focus'),
        },
        { id: 'rail-sep', type: 'separator' },
        {
          id: 'rail-flip-side',
          label: side === 'right' ? 'Move Sidebar to Left Edge' : 'Move Sidebar to Right Edge',
          icon:
            side === 'right' ? (
              <ArrowLeft className="w-3.5 h-3.5 text-[var(--theme-text-muted)]" />
            ) : (
              <ArrowRight className="w-3.5 h-3.5 text-[var(--theme-text-muted)]" />
            ),
          onSelect: () => setEdgeDockSide(side === 'right' ? 'left' : 'right'),
        },
        {
          id: 'rail-hide-idle',
          label: 'Close from Screen (Keep Idle Tab)',
          icon: <X className="w-3.5 h-3.5 text-rose-500" />,
          onSelect: () => hideCanvasTabToIdle(activeTab.id),
        },
      ]
    : [];

  return (
    <aside
      data-testid="floating-edge-sidebar"
      data-edge-side={side}
      aria-label="Minimized floating windows sidebar"
      className={`w-12 py-2 px-1.5 flex flex-col items-center justify-between gap-2 shrink-0 bg-[var(--theme-bg-surface)]/95 ${
        side === 'left'
          ? 'border-r border-[var(--theme-border)]'
          : 'border-l border-[var(--theme-border)]'
      }`}
    >
      {/* Straight vertical column of clean small app icon tiles */}
      <div className="flex flex-col items-center gap-2 overflow-y-auto scrollbar-none py-1 w-full">
        {minimizedWindows.map((fw) => {
          const tab = tabMap.get(fw.tabId);
          if (!tab) return null;
          const isLocked = lockedSet.has(fw.tabId);
          return (
            <button
              key={`edge-icon-${fw.tabId}`}
              ref={(el) => {
                anchorRefs.current[fw.tabId] = el;
              }}
              type="button"
              draggable
              data-testid={`floating-edge-icon-${fw.tabId}`}
              data-locked={isLocked ? 'true' : 'false'}
              aria-label={`Restore floating window ${tab.title}${isLocked ? ' (Locked Awake)' : ''}`}
              title={`${tab.title}${isLocked ? ' · Locked Awake' : ''} — Tap to restore · Hold or right-click to Lock/Unlock`}
              onPointerDown={(e) => {
                if (e.pointerType === 'mouse' && e.button !== 0) return;
                if (railLongPressRef.current !== null) window.clearTimeout(railLongPressRef.current);
                railLongPressRef.current = window.setTimeout(() => {
                  railLongPressRef.current = null;
                  setMenuTabId(fw.tabId);
                }, 460);
              }}
              onPointerUp={() => {
                if (railLongPressRef.current !== null) {
                  window.clearTimeout(railLongPressRef.current);
                  railLongPressRef.current = null;
                }
              }}
              onPointerCancel={() => {
                if (railLongPressRef.current !== null) {
                  window.clearTimeout(railLongPressRef.current);
                  railLongPressRef.current = null;
                }
              }}
              onClick={() => {
                if (menuTabId === fw.tabId) return;
                toggleMinimizeFloating(fw.tabId);
                bringFloatingWindowFront(fw.tabId);
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setMenuTabId(fw.tabId);
              }}
              onDragStart={(e) => {
                if (railLongPressRef.current !== null) {
                  window.clearTimeout(railLongPressRef.current);
                  railLongPressRef.current = null;
                }
                onDragTabStart?.(fw.tabId);
                setActiveCardDragPayload({
                  kind: tab.kind,
                  entityId: tab.entityId,
                  title: tab.title,
                  url: tab.url,
                  subjectId: tab.subjectId,
                  topicId: tab.topicId,
                });
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/BeliverStudioTabId', fw.tabId);
              }}
              onDragEnd={() => {
                onDragTabEnd?.();
                setActiveCardDragPayload(null);
              }}
              className={`relative w-9 h-9 rounded-xl border ${
                isLocked
                  ? 'border-amber-500/70 bg-amber-500/10'
                  : 'border-[var(--theme-border-strong)] bg-[var(--theme-bg-elevated)]'
              } hover:border-[var(--theme-accent)] hover:bg-[var(--theme-bg-surface)] flex items-center justify-center shadow-xs cursor-pointer active:cursor-grabbing transition-all group shrink-0`}
            >
              {iconForFloatingTab(tab.kind)}
              {isLocked && (
                <span
                  data-testid={`floating-edge-lock-badge-${fw.tabId}`}
                  title="Locked Awake"
                  className="absolute top-0.5 right-0.5 w-3.5 h-3.5 rounded-full bg-amber-500 text-white flex items-center justify-center shadow-xs"
                >
                  <Lock className="w-2 h-2" />
                </span>
              )}
              <span
                className="absolute -bottom-0.5 left-1/2 -translate-x-1/2 w-2.5 h-0.5 rounded-full bg-[var(--theme-accent)] opacity-75 group-hover:opacity-100"
                aria-hidden="true"
              />
            </button>
          );
        })}
      </div>

      {/* Subtle edge-side switch at bottom of rail */}
      <button
        type="button"
        data-testid="floating-edge-flip-btn"
        onClick={() => setEdgeDockSide(side === 'right' ? 'left' : 'right')}
        aria-label={side === 'right' ? 'Dock sidebar on left edge' : 'Dock sidebar on right edge'}
        title={side === 'right' ? 'Move sidebar to left edge' : 'Move sidebar to right edge'}
        className="w-8 h-7 rounded-lg border border-transparent hover:border-[var(--theme-border)] text-[var(--theme-text-muted)] hover:text-[var(--theme-accent)] flex items-center justify-center cursor-pointer shrink-0"
      >
        {side === 'right' ? <ArrowLeft className="w-3.5 h-3.5" /> : <ArrowRight className="w-3.5 h-3.5" />}
      </button>

      <CanvasContextMenu
        open={Boolean(menuTabId && activeTab)}
        anchorEl={menuTabId ? anchorRefs.current[menuTabId] || null : null}
        anchorPoint={null}
        onClose={() => setMenuTabId(null)}
        items={railMenuItems}
        width={220}
        testId="floating-edge-sidebar-menu"
      />
    </aside>
  );
}

export function CanvasFloatingWindowLayer({
  bounds,
  renderTabContent,
}: CanvasFloatingWindowLayerProps) {
  const {
    canvasWorkspace,
    moveTabBetweenSplitAndFloat,
    hideCanvasTabToIdle,
    recoverOffscreenWindows,
    updateFloatingWindow,
    bringFloatingWindowFront,
    sendFloatingWindowBack,
    toggleMinimizeFloating,
    toggleMaximizeFloating,
    togglePinFloatingOnTop,
    toggleCanvasTabLock,
    toggleFloatingCompact,
    setFloatingGroup,
    setEdgeDockSide,
  } = useStudy();

  const lockedTabSet = useMemo(
    () => new Set(canvasWorkspace.lockedTabIds || []),
    [canvasWorkspace.lockedTabIds]
  );

  const layerRef = useRef<HTMLDivElement | null>(null);
  const splitDockZoneRef = useRef<HTMLDivElement | null>(null);
  const [snapHint, setSnapHint] = useState<'left' | 'right' | 'top' | 'bottom' | null>(null);
  const [draggingSplitEligible, setDraggingSplitEligible] = useState(false);
  const [armedSplitDrop, setArmedSplitDrop] = useState<FloatingSplitDropTarget>(null);
  const [hoveredCandidateDrop, setHoveredCandidateDrop] = useState<FloatingSplitDropTarget>(null);
  const [armedEdgeDock, setArmedEdgeDock] = useState<FloatingEdgeDockSide>(null);
  const [snapGuides, setSnapGuides] = useState<Array<{ axis: 'x' | 'y'; pos: number }>>([]);
  const [isInteracting, setIsInteracting] = useState(false);
  const [armedMoveTabId, setArmedMoveTabId] = useState<string | null>(null);
  const [floatingOutlineMap, setFloatingOutlineMap] = useState<Record<string, boolean>>({});
  const [menuState, setMenuState] = useState<{
    tabId: string;
    anchor?: HTMLElement | null;
    position?: { x: number; y: number } | null;
  } | null>(null);

  const menuAnchorRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const activePointerCleanupRef = useRef<(() => void) | null>(null);
  const holdMoveTimerRef = useRef<number | null>(null);
  const suppressMenuClickRef = useRef(false);

  useEffect(() => {
    return () => {
      activePointerCleanupRef.current?.();
      activePointerCleanupRef.current = null;
      if (holdMoveTimerRef.current !== null) {
        window.clearTimeout(holdMoveTimerRef.current);
      }
    };
  }, []);

  const derived = useMemo(
    () => deriveOpenCanvasStageState(canvasWorkspace, bounds),
    [canvasWorkspace, bounds]
  );

  const windows = canvasWorkspace.floatingWindows || [];
  const tabMap = useMemo(
    () => new Map(canvasWorkspace.tabs.map((t) => [t.id, t])),
    [canvasWorkspace.tabs]
  );

  // Synchronize live drag/resize transforms so Android native WebViews hide smoothly and Web iframes lock at 60fps
  useEffect(() => {
    window.dispatchEvent(new CustomEvent('canvas:window-transform', { detail: isInteracting }));
    setNativeWebViewOverlayLock('floating-window-transform', isInteracting);
    if (!isInteracting) {
      const raf = window.requestAnimationFrame(() => {
        notifyVideoSlotsLayoutMoved();
        notifyWebDriveSlotsLayoutMoved();
      });
      return () => window.cancelAnimationFrame(raf);
    }
    return undefined;
  }, [isInteracting]);

  useEffect(() => {
    return () => {
      window.dispatchEvent(new CustomEvent('canvas:window-transform', { detail: false }));
      setNativeWebViewOverlayLock('floating-window-transform', false);
    };
  }, []);

  // Re-sync native WebView occlusion cutouts whenever floating windows appear, disappear, reorder, or change size
  const floatingLayoutSig = useMemo(
    () =>
      windows
        .map((w) => `${w.tabId}:${w.minimized ? 1 : 0}:${w.maximized ? 1 : 0}:${w.zIndex}:${Math.round(w.x)},${Math.round(w.y)},${Math.round(w.w)},${Math.round(w.h)}`)
        .join('|'),
    [windows]
  );

  useEffect(() => {
    const raf = window.requestAnimationFrame(() => {
      notifyVideoSlotsLayoutMoved();
      notifyWebDriveSlotsLayoutMoved();
    });
    return () => window.cancelAnimationFrame(raf);
  }, [floatingLayoutSig]);

  if (windows.length === 0) return null;

  const visibleWindows = windows
    .filter((fw) => !fw.minimized && tabMap.has(fw.tabId))
    .slice()
    .sort((a, b) => a.zIndex - b.zIndex);
  const { windowZMap, slotZMap } = computeFloatingLayerZOrder(visibleWindows);

  const detectCandidateSplitTarget = (
    clientX: number,
    clientY: number
  ): { zone: FloatingSplitDropTarget; viaExplicitDockChip: boolean } => {
    const dockEl = splitDockZoneRef.current;
    if (dockEl) {
      const chips = dockEl.querySelectorAll<HTMLElement>('[data-float-split-target]');
      for (const chip of Array.from(chips)) {
        const cr = chip.getBoundingClientRect();
        if (
          clientX >= cr.left &&
          clientX <= cr.right &&
          clientY >= cr.top &&
          clientY <= cr.bottom
        ) {
          const t = chip.getAttribute('data-float-split-target') as FloatingSplitDropTarget;
          return { zone: t, viaExplicitDockChip: true };
        }
      }
    }

    const r = layerRef.current?.getBoundingClientRect();
    if (!r) return { zone: null, viaExplicitDockChip: false };
    // Left and right edges are cleanly dedicated to Edge-Rail Docking (no collision with Split Left/Right chips)
    if (r.bottom - clientY <= 28) return { zone: 'slot-2', viaExplicitDockChip: false };
    return { zone: null, viaExplicitDockChip: false };
  };

  const startThreeDotsGesture = (
    fw: CanvasFloatingWindow,
    e: React.PointerEvent<HTMLButtonElement>
  ) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.stopPropagation();
    suppressMenuClickRef.current = false;
    bringFloatingWindowFront(fw.tabId);

    const startX = e.clientX;
    const startY = e.clientY;
    let lastClientX = startX;
    let lastClientY = startY;
    const origX = fw.x;
    const origY = fw.y;
    const lockedW = Math.round(fw.w);
    const lockedH = Math.round(fw.h);
    let latestRawLeft = origX;
    let latestRawRight = origX + lockedW;
    let latestRect = { x: origX, y: origY, w: lockedW, h: lockedH };
    let moveRafId: number | null = null;
    let pendingSnapHint: 'left' | 'right' | 'top' | 'bottom' | null = null;
    let pendingArmedSplit: FloatingSplitDropTarget = null;
    let pendingCandidateSplit: FloatingSplitDropTarget = null;
    let pendingEdgeDock: FloatingEdgeDockSide = null;
    let pendingEligible = false;
    let pendingSnapGuides: Array<{ axis: 'x' | 'y'; pos: number }> = [];
    let holdArmed = false;
    let movedDuringGesture = false;
    let edgeHoldZone: FloatingSplitDropTarget = null;
    let edgeHoldEnteredAt = 0;

    // Brief press-and-hold on the centered three-dots handle arms Move Mode with visual confirmation
    if (holdMoveTimerRef.current !== null) window.clearTimeout(holdMoveTimerRef.current);
    holdMoveTimerRef.current = window.setTimeout(() => {
      holdMoveTimerRef.current = null;
      holdArmed = true;
      suppressMenuClickRef.current = true;
      setMenuState(null);
      setArmedMoveTabId(fw.tabId);
      setIsInteracting(true);
    }, 180);

    const flushDragFrame = () => {
      moveRafId = null;
      setSnapHint(pendingEdgeDock ? null : pendingSnapHint);
      setDraggingSplitEligible(pendingEligible);
      setHoveredCandidateDrop(pendingEdgeDock ? null : pendingCandidateSplit);
      setArmedSplitDrop(pendingEdgeDock ? null : pendingArmedSplit);
      setArmedEdgeDock(pendingEdgeDock);
      setSnapGuides(pendingEdgeDock ? [] : pendingSnapGuides);
      if (!fw.maximized) {
        updateFloatingWindow(fw.tabId, {
          x: latestRect.x,
          y: latestRect.y,
          w: lockedW,
          h: lockedH,
          autoFloatedVideo: false,
        });
      }
      window.requestAnimationFrame(() => {
        notifyVideoSlotsLayoutMoved();
        notifyWebDriveSlotsLayoutMoved();
      });
    };

    activePointerCleanupRef.current?.();
    activePointerCleanupRef.current = attachSafePointerSession({
      element: e.currentTarget,
      pointerId: e.pointerId,
      onMove: (ev) => {
        lastClientX = ev.clientX;
        lastClientY = ev.clientY;
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;
        const dist = Math.hypot(dx, dy);

        // Moving > 8px (or dragging after hold-arm) immediately engages Move Mode with locked size
        if (!movedDuringGesture && (dist > 8 || (holdArmed && dist > 3))) {
          if (holdMoveTimerRef.current !== null) {
            window.clearTimeout(holdMoveTimerRef.current);
            holdMoveTimerRef.current = null;
          }
          holdArmed = true;
          movedDuringGesture = true;
          suppressMenuClickRef.current = true;
          setMenuState(null);
          setArmedMoveTabId(fw.tabId);
          setIsInteracting(true);
        }
        if (!movedDuringGesture || fw.maximized) return;

        pendingEligible = dist >= 48;
        latestRawLeft = origX + dx;
        latestRawRight = latestRawLeft + lockedW;

        const cand = detectCandidateSplitTarget(ev.clientX, ev.clientY);
        const layerRect = layerRef.current?.getBoundingClientRect();
        pendingEdgeDock = resolveFloatingEdgeDockSide({
          dragDistancePx: dist,
          clientX: ev.clientX,
          layerLeft: layerRect ? layerRect.left : 0,
          layerRight: layerRect ? layerRect.right : bounds.width,
          rawWindowLeft: latestRawLeft,
          rawWindowRight: latestRawRight,
          boundsWidth: bounds.width,
          overExplicitSplitChip: cand.viaExplicitDockChip,
        });

        if (cand.zone !== edgeHoldZone) {
          edgeHoldZone = cand.zone;
          edgeHoldEnteredAt = cand.zone ? performance.now() : 0;
        }
        const dwellMs = edgeHoldZone ? performance.now() - edgeHoldEnteredAt : 0;
        pendingCandidateSplit = pendingEligible ? cand.zone : null;
        pendingArmedSplit = pendingEdgeDock
          ? null
          : resolveFloatingSplitDropTarget({
              dragDistancePx: dist,
              dwellMs,
              candidateZone: cand.zone,
              viaExplicitDockChip: cand.viaExplicitDockChip,
            });

        const moved = computeFloatingMoveRectPure(
          { x: origX, y: origY, w: lockedW, h: lockedH },
          dx,
          dy,
          bounds
        );
        const snapCheck = snapFloatingRectWithSiblings({
          rect: moved,
          bounds,
          siblings: visibleWindows,
          movingTabId: fw.tabId,
          threshold: 14,
        });
        // Strictly lock width & height so moving can NEVER alter floating window dimensions
        latestRect = {
          x: snapCheck.rect.x,
          y: snapCheck.rect.y,
          w: lockedW,
          h: lockedH,
        };
        pendingSnapHint = snapCheck.snappedSide || null;
        pendingSnapGuides = snapCheck.guides;
        if (moveRafId === null) {
          moveRafId = window.requestAnimationFrame(flushDragFrame);
        }
      },
      onEnd: () => {
        if (holdMoveTimerRef.current !== null) {
          window.clearTimeout(holdMoveTimerRef.current);
          holdMoveTimerRef.current = null;
        }
        if (moveRafId !== null) window.cancelAnimationFrame(moveRafId);
        activePointerCleanupRef.current = null;
        setArmedMoveTabId(null);
        setIsInteracting(false);
        setSnapHint(null);
        setDraggingSplitEligible(false);
        setHoveredCandidateDrop(null);
        setArmedSplitDrop(null);
        setArmedEdgeDock(null);
        setSnapGuides([]);

        // Clear any trailing click-suppression after the current event tick so a
        // hold-without-drag or cancelled touch NEVER leaves the next tap broken.
        const releaseClickSuppressionSoon = () => {
          window.setTimeout(() => {
            suppressMenuClickRef.current = false;
          }, 0);
        };

        // Quick tap on 3-dots (no hold-arm, no drag) -> open Window Menu
        if (!movedDuringGesture) {
          if (!holdArmed) {
            suppressMenuClickRef.current = true;
            const anchor = menuAnchorRefs.current[fw.tabId];
            setMenuState((prev) =>
              prev?.tabId === fw.tabId ? null : { tabId: fw.tabId, anchor }
            );
          }
          releaseClickSuppressionSoon();
          return;
        }
        releaseClickSuppressionSoon();
        if (fw.maximized) return;

        const finalDist = Math.hypot(lastClientX - startX, lastClientY - startY);
        const finalCand = detectCandidateSplitTarget(lastClientX, lastClientY);
        const layerRect = layerRef.current?.getBoundingClientRect();

        const finalEdgeDock = resolveFloatingEdgeDockSide({
          dragDistancePx: finalDist,
          clientX: lastClientX,
          layerLeft: layerRect ? layerRect.left : 0,
          layerRight: layerRect ? layerRect.right : bounds.width,
          rawWindowLeft: latestRawLeft,
          rawWindowRight: latestRawRight,
          boundsWidth: bounds.width,
          overExplicitSplitChip: finalCand.viaExplicitDockChip,
        });
        if (finalEdgeDock) {
          setEdgeDockSide(finalEdgeDock);
          toggleMinimizeFloating(fw.tabId);
          return;
        }

        const finalDwell =
          finalCand.zone === edgeHoldZone && edgeHoldEnteredAt > 0
            ? performance.now() - edgeHoldEnteredAt
            : 0;
        const committedSplit = resolveFloatingSplitDropTarget({
          dragDistancePx: finalDist,
          dwellMs: finalDwell,
          candidateZone: finalCand.zone,
          viaExplicitDockChip: finalCand.viaExplicitDockChip,
        });

        if (committedSplit === 'slot-0') {
          moveTabBetweenSplitAndFloat(fw.tabId, 'split', 0);
          return;
        }
        if (committedSplit === 'slot-1') {
          moveTabBetweenSplitAndFloat(
            fw.tabId,
            'split',
            derived.splitTabIds.length >= 1 ? 1 : 0
          );
          return;
        }
        if (committedSplit === 'slot-2') {
          moveTabBetweenSplitAndFloat(
            fw.tabId,
            'split',
            derived.splitTabIds.length >= 2 ? 2 : 1
          );
          return;
        }

        const snapped = snapFloatingRectWithSiblings({
          rect: latestRect,
          bounds,
          siblings: visibleWindows,
          movingTabId: fw.tabId,
          threshold: 16,
        });
        updateFloatingWindow(fw.tabId, {
          x: snapped.rect.x,
          y: snapped.rect.y,
          w: lockedW,
          h: lockedH,
          autoFloatedVideo: false,
        });
        window.requestAnimationFrame(() => {
          notifyVideoSlotsLayoutMoved();
          notifyWebDriveSlotsLayoutMoved();
        });
      },
    });
  };

  const startResize = (
    fw: CanvasFloatingWindow,
    edge: ResizeEdge,
    e: React.PointerEvent<HTMLDivElement>
  ) => {
    if (fw.maximized) return;
    e.preventDefault();
    e.stopPropagation();
    bringFloatingWindowFront(fw.tabId);
    setIsInteracting(true);

    const tab = tabMap.get(fw.tabId);
    const mins = tab ? MIN_CONTENT_DIMENSIONS[tab.kind] : { minW: 260, minH: 180 };
    const startX = e.clientX;
    const startY = e.clientY;
    const orig = { x: fw.x, y: fw.y, w: fw.w, h: fw.h };
    let pendingRect = { ...orig };
    let resizeRafId: number | null = null;

    const flushResizeFrame = () => {
      resizeRafId = null;
      updateFloatingWindow(fw.tabId, { ...pendingRect, autoFloatedVideo: false });
      window.requestAnimationFrame(() => {
        notifyVideoSlotsLayoutMoved();
        notifyWebDriveSlotsLayoutMoved();
      });
    };

    activePointerCleanupRef.current?.();
    activePointerCleanupRef.current = attachSafePointerSession({
      element: e.currentTarget,
      pointerId: e.pointerId,
      onMove: (ev) => {
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;
        pendingRect = computeFloatingBottomResizeRectPure(
          orig,
          edge,
          dx,
          dy,
          bounds,
          mins.minW,
          mins.minH
        );
        if (resizeRafId === null) {
          resizeRafId = window.requestAnimationFrame(flushResizeFrame);
        }
      },
      onEnd: () => {
        if (resizeRafId !== null) window.cancelAnimationFrame(resizeRafId);
        activePointerCleanupRef.current = null;
        setIsInteracting(false);
        updateFloatingWindow(fw.tabId, { ...pendingRect, autoFloatedVideo: false });
        window.requestAnimationFrame(() => {
          notifyVideoSlotsLayoutMoved();
          notifyWebDriveSlotsLayoutMoved();
        });
      },
    });
  };

  const activeMenuFw = menuState ? windows.find((w) => w.tabId === menuState.tabId) || null : null;
  const activeMenuTab = activeMenuFw ? tabMap.get(activeMenuFw.tabId) || null : null;

  const activeMenuItems: CanvasContextMenuItem[] =
    activeMenuFw && activeMenuTab
      ? [
          {
            id: 'dock-split-auto',
            label:
              derived.splitTabIds.length >= 3
                ? 'Move to Split (Replace Slot)'
                : 'Switch to Split View',
            icon: <Columns2 className="w-3.5 h-3.5 text-emerald-500" />,
            onSelect: () => moveTabBetweenSplitAndFloat(activeMenuFw.tabId, 'split'),
            children: [
              {
                id: 'dock-left',
                label: 'Dock Split Left (Slot 1)',
                icon: <ArrowLeft className="w-3.5 h-3.5 text-indigo-500" />,
                onSelect: () => moveTabBetweenSplitAndFloat(activeMenuFw.tabId, 'split', 0),
              },
              {
                id: 'dock-right',
                label: 'Dock Split Right (Slot 2)',
                icon: <ArrowRight className="w-3.5 h-3.5 text-indigo-500" />,
                onSelect: () =>
                  moveTabBetweenSplitAndFloat(
                    activeMenuFw.tabId,
                    'split',
                    derived.splitTabIds.length >= 1 ? 1 : 0
                  ),
              },
              {
                id: 'dock-bottom',
                label: 'Dock Bottom Peek (Slot 3)',
                icon: <ArrowDown className="w-3.5 h-3.5 text-emerald-500" />,
                onSelect: () =>
                  moveTabBetweenSplitAndFloat(
                    activeMenuFw.tabId,
                    'split',
                    derived.splitTabIds.length >= 2 ? 2 : 1
                  ),
              },
            ],
          },
          {
            id: 'dock-focus-solo',
            label: 'Focus Solo Window',
            icon: <Maximize2 className="w-3.5 h-3.5 text-indigo-500" />,
            onSelect: () => moveTabBetweenSplitAndFloat(activeMenuFw.tabId, 'focus'),
          },
          {
            id: 'park-in-dock',
            label: 'Park in Dock',
            icon: <PanelBottom className="w-3.5 h-3.5 text-cyan-500" />,
            onSelect: () => moveTabBetweenSplitAndFloat(activeMenuFw.tabId, 'dock'),
          },
          { id: 'sep-win-0', type: 'separator' },
          ...(tabMap.get(activeMenuFw.tabId)?.kind === 'note'
            ? [
                {
                  id: 'toggle-note-outline',
                  label: floatingOutlineMap[activeMenuFw.tabId]
                    ? 'Hide Document Outline'
                    : 'Show Document Outline',
                  icon: <ListTree className="w-3.5 h-3.5 text-indigo-500" />,
                  checked: Boolean(floatingOutlineMap[activeMenuFw.tabId]),
                  onSelect: () =>
                    setFloatingOutlineMap((prev) => ({
                      ...prev,
                      [activeMenuFw.tabId]: !prev[activeMenuFw.tabId],
                    })),
                } as CanvasContextMenuItem,
              ]
            : []),
          {
            id: 'maximize',
            label: activeMenuFw.maximized ? 'Restore Floating Size' : 'Maximize Floating Window',
            icon: <Square className="w-3.5 h-3.5 text-indigo-500" />,
            onSelect: () => toggleMaximizeFloating(activeMenuFw.tabId),
          },
          {
            id: 'pin-on-top',
            label: 'Always on Top',
            icon: activeMenuFw.pinnedOnTop ? (
              <Pin className="w-3.5 h-3.5 text-amber-500" />
            ) : (
              <PinOff className="w-3.5 h-3.5 text-[var(--theme-text-muted)]" />
            ),
            checked: Boolean(activeMenuFw.pinnedOnTop),
            onSelect: () => togglePinFloatingOnTop(activeMenuFw.tabId),
          },
          {
            id: 'lock-keep-awake',
            label: lockedTabSet.has(activeMenuFw.tabId)
              ? 'Unlock (Allow Smart Auto-Sleep)'
              : 'Lock Awake (Keep in Memory)',
            icon: lockedTabSet.has(activeMenuFw.tabId) ? (
              <Lock className="w-3.5 h-3.5 text-amber-500" />
            ) : (
              <LockOpen className="w-3.5 h-3.5 text-[var(--theme-text-muted)]" />
            ),
            checked: lockedTabSet.has(activeMenuFw.tabId),
            onSelect: () => toggleCanvasTabLock(activeMenuFw.tabId),
          },
          {
            id: 'compact-header',
            label: 'Compact Titlebar',
            icon: <SlidersHorizontal className="w-3.5 h-3.5 text-sky-500" />,
            checked: Boolean(activeMenuFw.compactMode),
            onSelect: () => toggleFloatingCompact(activeMenuFw.tabId),
          },
          {
            id: 'group-submenu',
            label: activeMenuFw.groupId ? `Group (${activeMenuFw.groupId})` : 'Window Group',
            icon: <Layers className="w-3.5 h-3.5 text-violet-500" />,
            children: [
              {
                id: 'grp-none',
                label: 'None',
                checked: !activeMenuFw.groupId,
                onSelect: () => setFloatingGroup(activeMenuFw.tabId, undefined),
              },
              ...FLOAT_GROUPS.map((g) => ({
                id: `grp-${g}`,
                label: `Group ${g}`,
                checked: activeMenuFw.groupId === g,
                onSelect: () => setFloatingGroup(activeMenuFw.tabId, g),
              })),
            ],
          },
          { id: 'sep-1', type: 'separator' },
          {
            id: 'send-back',
            label: 'Send Behind Siblings',
            icon: <ArrowDownToLine className="w-3.5 h-3.5 text-[var(--theme-text-muted)]" />,
            onSelect: () => sendFloatingWindowBack(activeMenuFw.tabId),
          },
          {
            id: 'minimize',
            label: 'Minimize to Sidebar Rail',
            icon: <Minimize2 className="w-3.5 h-3.5 text-[var(--theme-text-muted)]" />,
            onSelect: () => toggleMinimizeFloating(activeMenuFw.tabId),
          },
          {
            id: 'hide-idle-float',
            label: 'Close from Screen (Keep Idle Tab)',
            icon: <X className="w-3.5 h-3.5 text-rose-500" />,
            onSelect: () => hideCanvasTabToIdle(activeMenuFw.tabId),
          },
          {
            id: 'recover-all',
            label: 'Center Offscreen Windows',
            icon: <RotateCcw className="w-3.5 h-3.5 text-amber-500" />,
            onSelect: () => recoverOffscreenWindows(),
          },
          {
            id: 'opacity-slider',
            type: 'custom',
            render: () => {
              const pct = Math.round(
                Math.min(1, Math.max(0.35, activeMenuFw.opacity ?? 1)) * 100
              );
              return (
                <div className="px-1 py-1 space-y-1">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-[var(--theme-text-secondary)]">
                    <span className="inline-flex items-center gap-1">
                      <Eye className="w-3 h-3 text-indigo-500" />
                      Opacity
                    </span>
                    <span className="tabular-nums">{pct}%</span>
                  </div>
                  <input
                    type="range"
                    aria-label={`Adjustable transparency for ${activeMenuTab.title}`}
                    min={35}
                    max={100}
                    step={5}
                    value={pct}
                    onChange={(e) => {
                      updateFloatingWindow(activeMenuFw.tabId, {
                        opacity: Number(e.target.value) / 100,
                      });
                    }}
                    className="w-full accent-indigo-600 cursor-pointer"
                  />
                </div>
              );
            },
          },
        ]
      : [];

  return (
    <div
      ref={layerRef}
      data-testid="canvas-floating-layer"
      className="absolute inset-0 pointer-events-none overflow-hidden"
    >
      {/* Intentional Drag-and-Drop Floating -> Split Top Dock Targets (Shown only after >=48px drag) */}
      {draggingSplitEligible && (
        <div
          ref={splitDockZoneRef}
          data-testid="floating-split-dock-bar"
          className="absolute top-2 left-1/2 -translate-x-1/2 z-[90] flex items-center gap-1.5 px-2.5 py-1.5 rounded-2xl border border-[var(--theme-border-strong)] bg-[var(--theme-bg-surface)]/95 backdrop-blur-md shadow-2xl pointer-events-none"
        >
          <div
            data-float-split-target="slot-0"
            data-testid="floating-drop-chip-left"
            className={`px-2.5 py-1 rounded-xl border text-[11px] font-bold flex items-center gap-1 transition-all ${
              armedSplitDrop === 'slot-0'
                ? 'border-[var(--theme-accent)] bg-[var(--theme-accent)] text-white scale-105'
                : hoveredCandidateDrop === 'slot-0'
                  ? 'border-[var(--theme-accent)] bg-[var(--theme-accent)]/20 text-[var(--theme-accent)]'
                  : 'border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-[var(--theme-text-secondary)]'
            }`}
          >
            <ArrowLeft className="w-3 h-3" /> Split Left
          </div>
          <div
            data-float-split-target="slot-1"
            data-testid="floating-drop-chip-right"
            className={`px-2.5 py-1 rounded-xl border text-[11px] font-bold flex items-center gap-1 transition-all ${
              armedSplitDrop === 'slot-1'
                ? 'border-[var(--theme-accent)] bg-[var(--theme-accent)] text-white scale-105'
                : hoveredCandidateDrop === 'slot-1'
                  ? 'border-[var(--theme-accent)] bg-[var(--theme-accent)]/20 text-[var(--theme-accent)]'
                  : 'border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-[var(--theme-text-secondary)]'
            }`}
          >
            <ArrowRight className="w-3 h-3" /> Split Right
          </div>
          <div
            data-float-split-target="slot-2"
            data-testid="floating-drop-chip-bottom"
            className={`px-2.5 py-1 rounded-xl border text-[11px] font-bold flex items-center gap-1 transition-all ${
              armedSplitDrop === 'slot-2'
                ? 'border-emerald-500 bg-emerald-600 text-white scale-105'
                : hoveredCandidateDrop === 'slot-2'
                  ? 'border-emerald-500 bg-emerald-500/20 text-emerald-500'
                  : 'border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-[var(--theme-text-secondary)]'
            }`}
          >
            <ArrowDown className="w-3 h-3" /> Bottom Peek
          </div>
        </div>
      )}

      {/* Stage Preview Highlight for Armed Floating -> Split Target */}
      {armedSplitDrop && (
        <div
          data-testid={`floating-aero-snap-${armedSplitDrop}`}
          aria-hidden="true"
          className={`absolute z-[85] rounded-2xl border-2 border-[var(--theme-accent)] bg-indigo-500/20 backdrop-blur-xs flex items-center justify-center text-xs font-bold text-white shadow-2xl pointer-events-none transition-all ${
            armedSplitDrop === 'slot-0'
              ? 'left-2 top-2 bottom-2 w-[46%]'
              : armedSplitDrop === 'slot-1'
                ? 'right-2 top-2 bottom-2 w-[46%]'
                : 'left-2 right-2 bottom-2 h-[42%]'
          }`}
        >
          <span className="px-3 py-1.5 rounded-full bg-slate-950/85 border border-white/20">
            {armedSplitDrop === 'slot-0'
              ? derived.splitTabIds.length >= 3
                ? 'Release to Replace Split Left (Slot 1)'
                : 'Release to Dock Split Left'
              : armedSplitDrop === 'slot-1'
                ? derived.splitTabIds.length >= 3
                  ? 'Release to Replace Split Right (Slot 2)'
                  : 'Release to Dock Split Right'
                : derived.splitTabIds.length >= 3
                  ? 'Release to Replace Bottom Peek (Slot 3)'
                  : 'Release to Dock Bottom Peek (Slot 3)'}
          </span>
        </div>
      )}

      {/* Armed Left / Right Edge-Rail Dock Preview */}
      {armedEdgeDock && (
        <div
          data-testid={`floating-edge-dock-preview-${armedEdgeDock}`}
          aria-hidden="true"
          className={`absolute top-2 bottom-2 z-[88] w-16 rounded-2xl border-2 border-[var(--theme-accent)] bg-[var(--theme-accent)]/20 backdrop-blur-xs flex flex-col items-center justify-center gap-2 shadow-2xl pointer-events-none transition-all ${
            armedEdgeDock === 'right' ? 'right-1.5' : 'left-1.5'
          }`}
        >
          <span className="w-8 h-8 rounded-xl bg-[var(--theme-accent)] text-white flex items-center justify-center shadow-md">
            {armedEdgeDock === 'right' ? (
              <ArrowRight className="w-4 h-4" />
            ) : (
              <ArrowLeft className="w-4 h-4" />
            )}
          </span>
          <span
            style={{ writingMode: 'vertical-rl' }}
            className="text-[10.5px] font-bold tracking-wide text-white bg-slate-950/85 px-1.5 py-2 rounded-lg border border-white/15"
          >
            {armedEdgeDock === 'right' ? 'Dock Right Rail' : 'Dock Left Rail'}
          </span>
        </div>
      )}

      {/* Viewport Edge Alignment Hint */}
      {snapHint && !armedSplitDrop && !armedEdgeDock && (
        <div
          aria-hidden="true"
          className={`absolute bg-indigo-500/15 border-2 border-indigo-500/60 pointer-events-none transition-all ${
            snapHint === 'left'
              ? 'left-1 top-1 bottom-1 w-14 rounded-lg'
              : snapHint === 'right'
                ? 'right-1 top-1 bottom-1 w-14 rounded-lg'
                : snapHint === 'top'
                  ? 'top-1 left-1 right-1 h-10 rounded-lg'
                  : 'bottom-1 left-1 right-1 h-10 rounded-lg'
          }`}
        />
      )}

      {/* Sibling Magnetic Snap Alignment Guides */}
      {snapGuides.map((g, i) =>
        g.axis === 'x' ? (
          <div
            key={`gx-${i}`}
            aria-hidden="true"
            style={{ left: `${g.pos}px` }}
            className="absolute top-0 bottom-0 w-px border-l border-dashed border-cyan-500/80 pointer-events-none z-[75]"
          />
        ) : (
          <div
            key={`gy-${i}`}
            aria-hidden="true"
            style={{ top: `${g.pos}px` }}
            className="absolute left-0 right-0 h-px border-t border-dashed border-cyan-500/80 pointer-events-none z-[75]"
          />
        )
      )}

      {/* Unlimited Desktop Floating Windows */}
      {visibleWindows.map((fw) => {
        const tab = tabMap.get(fw.tabId);
        if (!tab) return null;

        const mins = MIN_CONTENT_DIMENSIONS[tab.kind] || { minW: 240, minH: 180 };
        const clampedRect = fw.maximized
          ? {
              x: 8,
              y: 8,
              w: Math.max(mins.minW, bounds.width - 16),
              h: Math.max(mins.minH, bounds.height - 16),
            }
          : clampFloatingRect(fw, bounds, mins.minW, mins.minH);

        const opacityVal =
          typeof fw.opacity === 'number' && Number.isFinite(fw.opacity)
            ? Math.min(1, Math.max(0.35, fw.opacity))
            : 1;

        const windowZ = windowZMap[fw.tabId] ?? 40;
        const slotZ = slotZMap[fw.tabId] ?? windowZ + 1;

        const rectStyle: React.CSSProperties = {
          left: `${clampedRect.x}px`,
          top: `${clampedRect.y}px`,
          width: `${clampedRect.w}px`,
          height: `${clampedRect.h}px`,
          zIndex: windowZ,
          opacity: opacityVal,
        };

        const isCompactYoutube = tab.kind === 'youtube' && !fw.maximized && clampedRect.w < 460;
        const isNarrowWindow = !fw.maximized && clampedRect.w < 360;
        const isCompactTitlebar = !fw.maximized && clampedRect.w < 430;

        return (
          <section
            key={fw.tabId}
            data-testid={`floating-window-${fw.tabId}`}
            data-floating-z={windowZ}
            aria-label={`Floating window: ${tab.title}`}
            style={rectStyle}
            onPointerDown={() => bringFloatingWindowFront(fw.tabId)}
            className={`absolute pointer-events-auto rounded-2xl border ${
              fw.pinnedOnTop
                ? 'border-amber-400/80 ring-1 ring-amber-400/35 shadow-2xl'
                : 'border-[var(--theme-border-strong)] shadow-2xl'
            } bg-[var(--theme-bg-surface)] flex flex-col overflow-hidden transition-shadow duration-150`}
          >
            {/* Desktop Titlebar — Centered 3-dots tap-for-menu & hold-to-move handle */}
            <div
              data-testid={`floating-header-${fw.tabId}`}
              onDoubleClick={() => toggleMaximizeFloating(fw.tabId)}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setMenuState({ tabId: fw.tabId, position: { x: e.clientX, y: e.clientY } });
              }}
              className={`relative px-2.5 ${
                fw.compactMode ? 'h-7' : 'h-9'
              } border-b border-[var(--theme-border)] bg-[var(--theme-bg-elevated)]/95 backdrop-blur-md grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-1.5 select-none shrink-0`}
            >
              <div className="flex items-center gap-1.5 min-w-0">
                {iconForFloatingTab(tab.kind)}
                <span className="text-xs font-semibold text-[var(--theme-text-primary)] truncate">
                  {tab.title}
                </span>
                {!fw.compactMode && fw.pinnedOnTop && (
                  <span
                    title="Pinned Always on Top"
                    className="inline-flex items-center gap-0.5 text-amber-600 dark:text-amber-400 text-[10px] font-semibold shrink-0 whitespace-nowrap"
                  >
                    <Pin className="w-2.5 h-2.5" />
                  </span>
                )}
                {!fw.compactMode && fw.groupId && (
                  <span className="text-violet-600 dark:text-violet-300 text-[10px] font-semibold shrink-0 whitespace-nowrap">
                    G{fw.groupId}
                  </span>
                )}
              </div>

              {/* Centered Three-Dots Handle: Tap for Menu · Hold & Drag to Move (Size Strictly Locked) */}
              <div
                className="flex items-center justify-center shrink-0"
                onClick={(e) => e.stopPropagation()}
                onDoubleClick={(e) => e.stopPropagation()}
              >
                <button
                  ref={(el) => {
                    menuAnchorRefs.current[fw.tabId] = el;
                  }}
                  type="button"
                  data-drag-handle="true"
                  data-move-armed={armedMoveTabId === fw.tabId ? 'true' : 'false'}
                  data-testid={`floating-menu-btn-${fw.tabId}`}
                  aria-label={`Window menu and move handle for ${tab.title}`}
                  onPointerDown={(e) => startThreeDotsGesture(fw, e)}
                  onDoubleClick={(e) => e.stopPropagation()}
                  onClick={() => {
                    if (suppressMenuClickRef.current) {
                      suppressMenuClickRef.current = false;
                      return;
                    }
                    const anchor = menuAnchorRefs.current[fw.tabId];
                    setMenuState((prev) =>
                      prev?.tabId === fw.tabId ? null : { tabId: fw.tabId, anchor }
                    );
                  }}
                  className={`px-3 py-1 rounded-full border touch-none select-none cursor-grab active:cursor-grabbing transition-all inline-flex items-center justify-center ${
                    armedMoveTabId === fw.tabId
                      ? 'border-[var(--theme-accent)] bg-[var(--theme-accent)] text-white shadow-md scale-105'
                      : 'border-[var(--theme-border)]/80 bg-[var(--theme-bg-surface)]/80 text-[var(--theme-text-secondary)] hover:text-[var(--theme-accent)] hover:border-[var(--theme-accent)]/60 hover:bg-[var(--theme-bg-surface)]'
                  }`}
                  title="Tap for menu · Hold & drag to move window (without resizing)"
                >
                  <MoreHorizontal className="w-4 h-4" />
                </button>
              </div>

              {/* Desktop Window Controls: Responsively collapse secondary buttons on narrow windows (<360px) */}
              <div
                className="flex items-center justify-end gap-0.5 shrink-0"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => e.stopPropagation()}
                onDoubleClick={(e) => e.stopPropagation()}
              >
                {tab.kind === 'note' && (
                  <button
                    type="button"
                    data-testid={`floating-note-outline-btn-${fw.tabId}`}
                    aria-pressed={Boolean(floatingOutlineMap[fw.tabId])}
                    aria-label={`Toggle outline for ${tab.title}`}
                    onClick={() =>
                      setFloatingOutlineMap((prev) => ({
                        ...prev,
                        [fw.tabId]: !prev[fw.tabId],
                      }))
                    }
                    title="Toggle Document Outline"
                    className={`inline-flex items-center gap-1 ${
                      isCompactTitlebar ? 'p-1' : 'px-1.5 py-0.5'
                    } rounded-md border text-[10.5px] font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                      floatingOutlineMap[fw.tabId]
                        ? 'border-[var(--theme-accent)] bg-[var(--theme-accent)] text-white'
                        : 'border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-[var(--theme-text-secondary)] hover:text-[var(--theme-accent)] hover:border-[var(--theme-accent)]'
                    }`}
                  >
                    <ListTree className="w-3 h-3 shrink-0" />
                    {!isCompactTitlebar && <span>Outline</span>}
                  </button>
                )}
                {!isNarrowWindow && (
                  <button
                    type="button"
                    data-testid={`floating-to-split-btn-${fw.tabId}`}
                    onClick={() => moveTabBetweenSplitAndFloat(fw.tabId, 'split')}
                    title="Switch back to Open Canvas Split"
                    className="hidden sm:inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-[10.5px] font-semibold text-[var(--theme-text-secondary)] hover:text-[var(--theme-accent)] hover:border-[var(--theme-accent)] cursor-pointer whitespace-nowrap"
                  >
                    <Columns2 className="w-3 h-3" />
                    {!isCompactTitlebar && <span>Split</span>}
                  </button>
                )}
                {!isNarrowWindow && (
                  <button
                    type="button"
                    data-testid={`floating-lock-btn-${fw.tabId}`}
                    aria-pressed={lockedTabSet.has(fw.tabId)}
                    aria-label={
                      lockedTabSet.has(fw.tabId)
                        ? `Unlock ${tab.title} to allow auto-sleep`
                        : `Lock ${tab.title} awake in memory`
                    }
                    onClick={() => toggleCanvasTabLock(fw.tabId)}
                    title={
                      lockedTabSet.has(fw.tabId)
                        ? 'Locked Awake (won’t auto-sleep) · Tap to unlock'
                        : 'Lock Awake (keep in memory even when minimized)'
                    }
                    className={`p-1 rounded-md cursor-pointer transition-colors ${
                      lockedTabSet.has(fw.tabId)
                        ? 'text-amber-600 dark:text-amber-400 bg-amber-500/15 hover:bg-amber-500/25'
                        : 'text-[var(--theme-text-muted)] hover:text-amber-600 dark:hover:text-amber-400 hover:bg-[var(--theme-bg-surface)]'
                    }`}
                  >
                    {lockedTabSet.has(fw.tabId) ? (
                      <Lock className="w-3 h-3" />
                    ) : (
                      <LockOpen className="w-3 h-3" />
                    )}
                  </button>
                )}
                <button
                  type="button"
                  data-testid={`floating-minimize-btn-${fw.tabId}`}
                  onClick={() => toggleMinimizeFloating(fw.tabId)}
                  aria-label={`Minimize ${tab.title} to sidebar rail`}
                  title="Minimize to Sidebar Rail"
                  className="p-1 rounded-md text-[var(--theme-text-muted)] hover:bg-[var(--theme-bg-surface)] cursor-pointer"
                >
                  <Minimize2 className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => toggleMaximizeFloating(fw.tabId)}
                  aria-label={fw.maximized ? `Restore ${tab.title}` : `Maximize ${tab.title}`}
                  title={fw.maximized ? 'Restore Window' : 'Maximize Window'}
                  className="p-1 rounded-md text-[var(--theme-text-muted)] hover:bg-[var(--theme-bg-surface)] cursor-pointer"
                >
                  <Maximize2 className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  data-testid={`floating-hide-idle-btn-${fw.tabId}`}
                  onClick={() => hideCanvasTabToIdle(fw.tabId)}
                  aria-label={`Close ${tab.title} from screen (keep idle in top bar)`}
                  title="Close from screen (stays idle in top tab bar)"
                  className="p-1 rounded-md text-[var(--theme-text-muted)] hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            </div>

            {/* Body (iframe pointer shield active during drag/resize) */}
            <div
              className={`flex-1 min-h-0 flex flex-col overflow-hidden ${
                isInteracting ? 'pointer-events-none select-none' : ''
              }`}
            >
              <ErrorBoundary compact fallbackTitle={tab.title} resetKey={tab.id}>
                {renderTabContent(tab, {
                  location: 'floating',
                  slotZIndex: slotZ,
                  slotOpacity: opacityVal,
                  compactMini: isCompactYoutube,
                  outlineOpen: Boolean(floatingOutlineMap[fw.tabId]),
                  onToggleOutline: (next) =>
                    setFloatingOutlineMap((prev) => ({
                      ...prev,
                      [fw.tabId]: next !== undefined ? next : !prev[fw.tabId],
                    })),
                })}
              </ErrorBoundary>
            </div>

            {/* Dedicated Non-Overlapping Bottom Resize Footer Rim (Zero overlap with YouTube/Drive corner buttons) */}
            {!fw.maximized && (
              <div
                data-testid={`floating-resize-rim-${fw.tabId}`}
                className="h-3.5 shrink-0 border-t border-[var(--theme-border)]/45 bg-[var(--theme-bg-elevated)]/75 flex items-center justify-between select-none"
              >
                <div
                  data-gesture-scope="window-resize"
                  data-resize-corner="sw"
                  data-testid={`floating-resize-sw-${fw.tabId}`}
                  title="Drag bottom-left corner to resize"
                  onPointerDown={(e) => startResize(fw, 'sw', e)}
                  className="touch-resize-corner h-full w-14 cursor-nesw-resize touch-none flex items-center justify-start px-2 text-[var(--theme-text-muted)]/75 hover:text-[var(--theme-accent)] transition-colors"
                >
                  <svg className="w-2.5 h-2.5" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                    <path d="M2 3V10H9" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </div>
                <span className="text-[9px] font-mono text-[var(--theme-text-muted)]/55 pointer-events-none tabular-nums">
                  {Math.round(clampedRect.w)}×{Math.round(clampedRect.h)}
                </span>
                <div
                  data-gesture-scope="window-resize"
                  data-resize-corner="se"
                  data-testid={`floating-resize-se-${fw.tabId}`}
                  title="Drag bottom-right corner to resize"
                  onPointerDown={(e) => startResize(fw, 'se', e)}
                  className="touch-resize-corner h-full w-14 cursor-nwse-resize touch-none flex items-center justify-end px-2 text-[var(--theme-text-muted)]/75 hover:text-[var(--theme-accent)] transition-colors"
                >
                  <svg className="w-2.5 h-2.5" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                    <path d="M10 3V10H3" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </div>
              </div>
            )}
          </section>
        );
      })}

      {/* Viewport-clamped Contextual Menu for active Floating Window */}
      <CanvasContextMenu
        open={Boolean(menuState && activeMenuFw)}
        anchorEl={menuState?.anchor || null}
        anchorPoint={menuState?.position || null}
        onClose={() => setMenuState(null)}
        items={activeMenuItems}
        width={248}
        testId={activeMenuFw ? `floating-menu-popover-${activeMenuFw.tabId}` : undefined}
      />
    </div>
  );
}
