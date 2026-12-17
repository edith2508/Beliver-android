import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AppWindow,
  ArrowDown,
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  Brain,
  Columns2,
  Compass,
  Eye,
  FilePlus2,
  FileText,
  Globe,
  Layers,
  LayoutGrid,
  Lock,
  LockOpen,
  Maximize2,
  Minimize2,
  MoreHorizontal,
  PanelBottom,
  PanelLeft,
  PanelRight,
  Pin,
  PinOff,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Square,
  StickyNote,
  Trash2,
  X,
  Youtube,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { MIN_CONTENT_DIMENSIONS } from '../../lib/canvasFluidEngine';
import { deriveOpenCanvasStageState } from '../../lib/openCanvasEngine';
import {
  clampFloatingWindowRect,
  computeBottomCornerResizeRect,
  computeFloatingDragRect,
  computeFloatingPresetRect,
  computeIsolatedFloatingZOrder,
  computeTiledFloatingRects,
  detectExtremeEdgeMinimize,
  type BottomCornerResizeHandle,
  type ExtremeEdgeSide,
  type FloatingPresetName,
  type FloatingRect,
} from '../../lib/floatingWindowEngine';
import type { WorkspaceBounds } from '../../lib/canvasWindowManager';
import type { CanvasFloatingWindow, CanvasTab } from '../../types/study';
import { ErrorBoundary } from '../common/ErrorBoundary';
import { CanvasContextMenu, type CanvasContextMenuItem } from './CanvasContextMenu';
import { setActiveCardDragPayload } from '../common/useCardCanvasLaunch';
import { triggerNativeHaptic } from '../../lib/androidBridge';
import { notifyVideoSlotsLayoutMoved } from './youtubeSessionRegistry';
import {
  notifyWebDriveSlotsLayoutMoved,
  setNativeWebViewOverlayLock,
} from './webDriveSessionRegistry';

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
    }
  ) => React.ReactNode;
  onDragTabStart?: (tabId: string) => void;
  onDragTabEnd?: () => void;
}

const iconForFloatingTab = (kind: CanvasTab['kind']) => {
  if (kind === 'youtube') return <Youtube className="w-3.5 h-3.5 text-rose-500 shrink-0" />;
  if (kind === 'doc') return <FileText className="w-3.5 h-3.5 text-amber-500 shrink-0" />;
  if (kind === 'note') return <StickyNote className="w-3.5 h-3.5 text-indigo-500 shrink-0" />;
  if (kind === 'a4') return <FileText className="w-3.5 h-3.5 text-sky-500 shrink-0" />;
  if (kind === 'spatial') return <Layers className="w-3.5 h-3.5 text-violet-500 shrink-0" />;
  if (kind === 'web') return <Globe className="w-3.5 h-3.5 text-sky-500 shrink-0" />;
  if (kind === 'quiz' || kind === 'mindmap' || kind === 'slides' || kind === 'cheatsheet') {
    return <Sparkles className="w-3.5 h-3.5 text-violet-500 shrink-0" />;
  }
  if (kind === 'flashcard' || kind === 'mcq') return <Brain className="w-3.5 h-3.5 text-emerald-500 shrink-0" />;
  if (kind === 'launchpad') return <Compass className="w-3.5 h-3.5 text-cyan-500 shrink-0" />;
  return <FilePlus2 className="w-3.5 h-3.5 text-indigo-500 shrink-0" />;
};

interface FloatingEdgeIconRailProps {
  side: 'left' | 'right';
  onDragTabStart?: (tabId: string) => void;
  onDragTabEnd?: () => void;
}

/**
 * Non-overlapping vertical icon sidebar rail for minimized floating windows.
 * Rendered as a flex sibling outside the stage so it never covers content.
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
  const [recentArrivalTabId, setRecentArrivalTabId] = useState<string | null>(null);
  const anchorRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const railLongPressRef = useRef<number | null>(null);
  const prevMinimizedIdsRef = useRef<Set<string>>(new Set());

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

  useEffect(() => {
    const currentIds = new Set(minimizedWindows.map((w) => w.tabId));
    const newlyAdded = minimizedWindows.find((w) => !prevMinimizedIdsRef.current.has(w.tabId));
    prevMinimizedIdsRef.current = currentIds;
    if (!newlyAdded) return;
    setRecentArrivalTabId(newlyAdded.tabId);
    const timer = window.setTimeout(() => {
      setRecentArrivalTabId((prev) => (prev === newlyAdded.tabId ? null : prev));
    }, 950);
    return () => window.clearTimeout(timer);
  }, [minimizedWindows]);

  useEffect(() => {
    return () => {
      if (railLongPressRef.current !== null) {
        window.clearTimeout(railLongPressRef.current);
      }
    };
  }, []);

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
              title={`${tab.title}${isLocked ? ' · Locked Awake' : ''} — Tap to restore · Right-click or hold for options`}
              onPointerDown={(e) => {
                if (e.pointerType === 'mouse' && e.button !== 0) return;
                if (railLongPressRef.current !== null) window.clearTimeout(railLongPressRef.current);
                railLongPressRef.current = window.setTimeout(() => {
                  railLongPressRef.current = null;
                  setMenuTabId(fw.tabId);
                }, 480);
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
                recentArrivalTabId === fw.tabId
                  ? 'border-[var(--theme-accent)] ring-2 ring-[var(--theme-accent)]/60 bg-[var(--theme-accent)]/15 scale-105'
                  : isLocked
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

/**
 * Clean, Minimal, 60fps Floating Window Layer:
 * - Slim minimal top handle strip (NO bulky header bar, NO top/left/right resize edges)
 * - Centered Three-Dots Pill (`•••`): Tap for complete Window Menu · Hold & Drag to move at 60fps
 *   with Extreme-Edge Minimize gesture into the sidebar rail
 * - 100% unobstructed inner content & native scrollbars (zero edge-handle collision)
 * - Bottom-left (`sw`) & Bottom-right (`se`) ONLY resize grips at 60fps with real pointer capture
 */
export function CanvasFloatingWindowLayer({
  bounds,
  renderTabContent,
}: CanvasFloatingWindowLayerProps) {
  const {
    canvasWorkspace,
    updateFloatingWindow,
    bringFloatingWindowFront,
    sendFloatingWindowBack,
    toggleMinimizeFloating,
    toggleMaximizeFloating,
    togglePinFloatingOnTop,
    toggleCanvasTabLock,
    toggleFloatingCompact,
    setFloatingGroup,
    moveTabBetweenSplitAndFloat,
    setEdgeDockSide,
    hideCanvasTabToIdle,
    closeCanvasTab,
    recoverOffscreenWindows,
  } = useStudy();

  const layerRef = useRef<HTMLDivElement | null>(null);
  const windowElRefs = useRef<Record<string, HTMLElement | null>>({});
  const menuAnchorRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const activeCleanupRef = useRef<(() => void) | null>(null);
  const holdArmTimerRef = useRef<number | null>(null);
  const suppressClickRef = useRef(false);
  const suppressClickTimerRef = useRef<number | null>(null);

  const [isInteracting, setIsInteracting] = useState(false);
  const [interactionCursor, setInteractionCursor] = useState<string | null>(null);
  const [armedDragTabId, setArmedDragTabId] = useState<string | null>(null);
  const [draggingTabId, setDraggingTabId] = useState<string | null>(null);
  const [edgeDockVisual, setEdgeDockVisual] = useState<{
    tabId: string;
    side: 'left' | 'right';
  } | null>(null);
  const [resizeHud, setResizeHud] = useState<{
    tabId: string;
    w: number;
    h: number;
    corner: BottomCornerResizeHandle;
  } | null>(null);
  const [menuState, setMenuState] = useState<{
    tabId: string;
    anchor?: HTMLElement | null;
    position?: { x: number; y: number };
  } | null>(null);

  useEffect(() => {
    return () => {
      activeCleanupRef.current?.();
      activeCleanupRef.current = null;
      if (holdArmTimerRef.current !== null) window.clearTimeout(holdArmTimerRef.current);
      if (suppressClickTimerRef.current !== null) window.clearTimeout(suppressClickTimerRef.current);
      setNativeWebViewOverlayLock('floating-window-transform', false);
    };
  }, []);

  const derived = useMemo(
    () => deriveOpenCanvasStageState(canvasWorkspace, bounds),
    [canvasWorkspace, bounds]
  );

  const windows = canvasWorkspace.floatingWindows || [];
  const lockedTabSet = useMemo(
    () => new Set(canvasWorkspace.lockedTabIds || []),
    [canvasWorkspace.lockedTabIds]
  );

  // Sync native Android WebView overlay lock during active drag/resize
  useEffect(() => {
    setNativeWebViewOverlayLock('floating-window-transform', isInteracting);
  }, [isInteracting]);

  // Keep persistent Drive/Browser/YouTube portals synchronized on layout/visibility changes
  const floatingLayoutSig = useMemo(
    () =>
      windows
        .map(
          (w) =>
            `${w.tabId}:${w.minimized ? 1 : 0}:${w.maximized ? 1 : 0}:${w.pinnedOnTop ? 1 : 0}:${w.zIndex}:${Math.round(w.x)},${Math.round(w.y)},${Math.round(w.w)},${Math.round(w.h)}`
        )
        .join('|'),
    [windows]
  );

  useEffect(() => {
    const id = window.requestAnimationFrame(() => {
      notifyVideoSlotsLayoutMoved();
      notifyWebDriveSlotsLayoutMoved();
    });
    return () => window.cancelAnimationFrame(id);
  }, [floatingLayoutSig]);

  const tabMap = useMemo(
    () => new Map(canvasWorkspace.tabs.map((t) => [t.id, t])),
    [canvasWorkspace.tabs]
  );

  const visibleWindows = useMemo(
    () => windows.filter((w) => !w.minimized && tabMap.has(w.tabId)),
    [windows, tabMap]
  );

  const { windowZMap, slotZMap } = useMemo(
    () => computeIsolatedFloatingZOrder(visibleWindows),
    [visibleWindows]
  );

  const topVisibleTabId = useMemo(() => {
    let bestId: string | null = null;
    let bestZ = -Infinity;
    for (const fw of visibleWindows) {
      const wz = windowZMap[fw.tabId] ?? 0;
      if (wz >= bestZ) {
        bestZ = wz;
        bestId = fw.tabId;
      }
    }
    return bestId;
  }, [visibleWindows, windowZMap]);

  const syncPortalSlots = useCallback(() => {
    notifyVideoSlotsLayoutMoved();
    notifyWebDriveSlotsLayoutMoved();
  }, []);

  const applySnapPreset = useCallback(
    (fw: CanvasFloatingWindow, preset: FloatingPresetName) => {
      const tab = tabMap.get(fw.tabId);
      const mins = tab ? MIN_CONTENT_DIMENSIONS[tab.kind] : { minW: 280, minH: 200 };
      const rect = computeFloatingPresetRect(preset, bounds, mins.minW, mins.minH);
      updateFloatingWindow(fw.tabId, {
        ...rect,
        maximized: false,
        autoFloatedVideo: false,
      });
      window.requestAnimationFrame(syncPortalSlots);
    },
    [bounds, syncPortalSlots, tabMap, updateFloatingWindow]
  );

  const tileVisibleFloatingWindows = useCallback(() => {
    if (visibleWindows.length === 0) return;
    const rects = computeTiledFloatingRects(
      visibleWindows.map((fw) => fw.tabId),
      bounds,
      (tabId) => {
        const tab = tabMap.get(tabId);
        return tab ? MIN_CONTENT_DIMENSIONS[tab.kind] : { minW: 280, minH: 200 };
      }
    );
    visibleWindows.forEach((fw) => {
      const rect = rects[fw.tabId];
      if (!rect) return;
      updateFloatingWindow(fw.tabId, {
        ...rect,
        maximized: false,
        autoFloatedVideo: false,
      });
    });
    window.requestAnimationFrame(syncPortalSlots);
  }, [bounds, syncPortalSlots, tabMap, updateFloatingWindow, visibleWindows]);

  const fireEdgeHapticFeedback = useCallback((kind: 'enter' | 'exit' | 'commit') => {
    void triggerNativeHaptic(kind === 'enter' ? 'medium' : 'light');
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        if (kind === 'enter') navigator.vibrate(18);
        else if (kind === 'commit') navigator.vibrate(10);
      }
    } catch {
      // Ignore on browsers/contexts blocking navigator.vibrate without touch gesture
    }
  }, []);

  /**
   * Unified 60fps Drag Controller:
   * - Attached to centered Three-Dots Pill (`•••`) AND top handle strip fallback.
   * - Tap / stationary click on `•••` (< 6px travel): native onClick opens Window Menu.
   * - Moving (>= 6px) starts smooth 60fps GPU-transformed drag with real setPointerCapture
   *   and immediate Extreme-Edge Minimize detection + visible/physical haptic communication.
   * - Commits ONCE on pointer release (`minimized` into side rail if docked at extreme edge).
   */
  const startFloatingDragPointerDown = (
    fw: CanvasFloatingWindow,
    e: React.PointerEvent<HTMLElement>,
    suppressMenuTap: boolean
  ) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (e.pointerType === 'mouse') {
      e.preventDefault();
    }
    e.stopPropagation();

    if (suppressMenuTap) {
      suppressClickRef.current = false;
      if (suppressClickTimerRef.current !== null) {
        window.clearTimeout(suppressClickTimerRef.current);
        suppressClickTimerRef.current = null;
      }
      if (holdArmTimerRef.current !== null) {
        window.clearTimeout(holdArmTimerRef.current);
        holdArmTimerRef.current = null;
      }
    }

    if (fw.tabId !== topVisibleTabId) {
      bringFloatingWindowFront(fw.tabId);
    }

    const handleEl = e.currentTarget;
    const sectionEl = windowElRefs.current[fw.tabId];
    const pointerId = e.pointerId;
    const startX = e.clientX;
    const startY = e.clientY;
    const tab = tabMap.get(fw.tabId);
    const mins = tab ? MIN_CONTENT_DIMENSIONS[tab.kind] : { minW: 280, minH: 200 };
    const startRect = clampFloatingWindowRect(fw, bounds, mins.minW, mins.minH);
    const moveSlopPx = e.pointerType === 'touch' ? 8 : 6;

    let dragging = false;
    let ended = false;
    let rafId: number | null = null;
    let lastClientX = startX;
    let latestVisualX = startRect.x;
    let latestVisualY = startRect.y;
    let latestCommitted: FloatingRect = startRect;
    let latestEdgeSide: ExtremeEdgeSide = null;
    let prevEdgeSide: ExtremeEdgeSide = null;

    // Tactile armed feedback if user pauses briefly on the three dots before dragging
    if (suppressMenuTap && !fw.maximized) {
      holdArmTimerRef.current = window.setTimeout(() => {
        holdArmTimerRef.current = null;
        if (!ended) {
          setArmedDragTabId(fw.tabId);
        }
      }, 150);
    }

    const applyLiveFrame = () => {
      rafId = null;
      if (!sectionEl || ended) return;
      const offsetX = latestVisualX - startRect.x;
      const offsetY = latestVisualY - startRect.y;
      if (latestEdgeSide) {
        const magneticPullPx = latestEdgeSide === 'left' ? -12 : 12;
        sectionEl.style.transform = `translate3d(${offsetX + magneticPullPx}px, ${offsetY}px, 0) scale(0.92)`;
      } else {
        sectionEl.style.transform = `translate3d(${offsetX}px, ${offsetY}px, 0)`;
      }
      setEdgeDockVisual((prev) => {
        if (!latestEdgeSide) return prev === null ? prev : null;
        if (prev && prev.tabId === fw.tabId && prev.side === latestEdgeSide) return prev;
        return { tabId: fw.tabId, side: latestEdgeSide };
      });
      syncPortalSlots();
    };

    const cleanup = (commit: boolean) => {
      if (ended) return;
      ended = true;
      if (holdArmTimerRef.current !== null) {
        window.clearTimeout(holdArmTimerRef.current);
        holdArmTimerRef.current = null;
      }
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }

      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerCancel);
      window.removeEventListener('blur', onWindowBlur);
      try {
        if (handleEl.hasPointerCapture(pointerId)) {
          handleEl.releasePointerCapture(pointerId);
        }
      } catch {
        // Ignore already released capture
      }

      activeCleanupRef.current = null;
      setArmedDragTabId(null);
      setDraggingTabId(null);
      setEdgeDockVisual(null);
      setInteractionCursor(null);
      setIsInteracting(false);

      if (sectionEl) {
        sectionEl.style.transform = '';
        sectionEl.style.willChange = '';
      }

      if (!dragging) return;

      if (suppressMenuTap) {
        // Suppress the synthetic trailing click only because the user genuinely dragged
        suppressClickRef.current = true;
        suppressClickTimerRef.current = window.setTimeout(() => {
          suppressClickRef.current = false;
          suppressClickTimerRef.current = null;
        }, 280);
      }

      if (!commit || fw.maximized) {
        window.requestAnimationFrame(syncPortalSlots);
        return;
      }

      if (latestEdgeSide) {
        fireEdgeHapticFeedback('commit');
        setEdgeDockSide(latestEdgeSide);
        toggleMinimizeFloating(fw.tabId);
        return;
      }

      updateFloatingWindow(fw.tabId, {
        x: latestCommitted.x,
        y: latestCommitted.y,
        w: startRect.w,
        h: startRect.h,
        autoFloatedVideo: false,
      });
      window.requestAnimationFrame(syncPortalSlots);
    };

    const onPointerMove = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId || ended) return;
      lastClientX = ev.clientX;
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      const dist = Math.hypot(dx, dy);

      if (!dragging) {
        if (dist < moveSlopPx || fw.maximized) return;
        dragging = true;
        if (holdArmTimerRef.current !== null) {
          window.clearTimeout(holdArmTimerRef.current);
          holdArmTimerRef.current = null;
        }
        if (suppressMenuTap) {
          suppressClickRef.current = true;
        }
        try {
          window.getSelection()?.removeAllRanges();
        } catch {
          // ignore selection clear errors
        }
        setMenuState(null);
        setArmedDragTabId(fw.tabId);
        setDraggingTabId(fw.tabId);
        setInteractionCursor('grabbing');
        setIsInteracting(true);
        if (sectionEl) {
          sectionEl.style.willChange = 'transform';
        }
        try {
          handleEl.setPointerCapture(pointerId);
        } catch {
          // Fallback to window listeners if synthetic pointer
        }
      }

      const moved = computeFloatingDragRect(startRect, dx, dy, bounds, true);
      latestVisualX = moved.visualX;
      latestVisualY = moved.visualY;
      latestCommitted = moved.committedRect;

      const stageRect = layerRef.current?.getBoundingClientRect();
      const liveStageWidth = stageRect && stageRect.width > 0 ? stageRect.width : bounds.width;
      latestEdgeSide = detectExtremeEdgeMinimize({
        dragDistancePx: dist,
        dx,
        pointerClientX: lastClientX,
        stageLeft: stageRect ? stageRect.left : 0,
        stageRight: stageRect ? stageRect.right : liveStageWidth,
        rawWindowLeft: startRect.x + dx,
        rawWindowRight: startRect.x + dx + startRect.w,
        windowWidth: startRect.w,
        stageWidth: liveStageWidth,
      });

      if (latestEdgeSide !== prevEdgeSide) {
        if (latestEdgeSide !== null) {
          fireEdgeHapticFeedback('enter');
          setEdgeDockVisual({ tabId: fw.tabId, side: latestEdgeSide });
        } else if (prevEdgeSide !== null) {
          fireEdgeHapticFeedback('exit');
          setEdgeDockVisual(null);
        }
        prevEdgeSide = latestEdgeSide;
      }

      if (rafId === null) {
        rafId = window.requestAnimationFrame(applyLiveFrame);
      }
    };

    const onPointerUp = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      cleanup(true);
    };
    const onPointerCancel = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      cleanup(false);
    };
    const onWindowBlur = () => cleanup(true);

    activeCleanupRef.current?.();
    activeCleanupRef.current = () => cleanup(false);

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerCancel);
    window.addEventListener('blur', onWindowBlur);
  };

  /**
   * Bottom-Two-Corner ('sw' | 'se') 60fps Resize Controller:
   * - Real setPointerCapture + transparent drag shield over iframes.
   * - Updates DOM left/width/height directly in rAF + syncs persistent portals frame-locked.
   * - Commits final rect ONCE to StudyContext on release (zero 60fps global state thrashing!).
   */
  const handleCornerResizePointerDown = (
    fw: CanvasFloatingWindow,
    corner: BottomCornerResizeHandle,
    e: React.PointerEvent<HTMLDivElement>
  ) => {
    if (fw.maximized) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();

    setMenuState(null);
    if (fw.tabId !== topVisibleTabId) {
      bringFloatingWindowFront(fw.tabId);
    }

    const handleEl = e.currentTarget;
    const sectionEl = windowElRefs.current[fw.tabId];
    const pointerId = e.pointerId;
    const startX = e.clientX;
    const startY = e.clientY;
    const tab = tabMap.get(fw.tabId);
    const mins = tab ? MIN_CONTENT_DIMENSIONS[tab.kind] : { minW: 280, minH: 200 };
    const startRect = clampFloatingWindowRect(fw, bounds, mins.minW, mins.minH);

    let ended = false;
    let rafId: number | null = null;
    let latestRect: FloatingRect = startRect;

    setInteractionCursor(corner === 'se' ? 'nwse-resize' : 'nesw-resize');
    setIsInteracting(true);
    setResizeHud({ tabId: fw.tabId, w: startRect.w, h: startRect.h, corner });

    try {
      handleEl.setPointerCapture(pointerId);
    } catch {
      // Fallback to window listeners if synthetic pointer
    }

    const applyLiveResizeFrame = () => {
      rafId = null;
      if (!sectionEl || ended) return;
      sectionEl.style.left = `${latestRect.x}px`;
      sectionEl.style.top = `${latestRect.y}px`;
      sectionEl.style.width = `${latestRect.w}px`;
      sectionEl.style.height = `${latestRect.h}px`;
      setResizeHud({ tabId: fw.tabId, w: latestRect.w, h: latestRect.h, corner });
      syncPortalSlots();
    };

    const cleanup = (commit: boolean) => {
      if (ended) return;
      ended = true;
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }

      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerCancel);
      window.removeEventListener('blur', onWindowBlur);
      try {
        if (handleEl.hasPointerCapture(pointerId)) {
          handleEl.releasePointerCapture(pointerId);
        }
      } catch {
        // Ignore already released capture
      }

      activeCleanupRef.current = null;
      setResizeHud(null);
      setInteractionCursor(null);
      setIsInteracting(false);

      if (commit) {
        updateFloatingWindow(fw.tabId, {
          ...latestRect,
          autoFloatedVideo: false,
        });
      } else if (sectionEl) {
        sectionEl.style.left = `${startRect.x}px`;
        sectionEl.style.top = `${startRect.y}px`;
        sectionEl.style.width = `${startRect.w}px`;
        sectionEl.style.height = `${startRect.h}px`;
      }
      window.requestAnimationFrame(syncPortalSlots);
    };

    const onPointerMove = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId || ended) return;
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      latestRect = computeBottomCornerResizeRect(
        startRect,
        corner,
        dx,
        dy,
        bounds,
        mins.minW,
        mins.minH
      );
      if (rafId === null) {
        rafId = window.requestAnimationFrame(applyLiveResizeFrame);
      }
    };

    const onPointerUp = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      cleanup(true);
    };
    const onPointerCancel = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      cleanup(false);
    };
    const onWindowBlur = () => cleanup(true);

    activeCleanupRef.current?.();
    activeCleanupRef.current = () => cleanup(false);

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerCancel);
    window.addEventListener('blur', onWindowBlur);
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
          {
            id: 'snap-size-presets',
            label: 'Snap & Size Presets',
            icon: <LayoutGrid className="w-3.5 h-3.5 text-sky-500" />,
            children: [
              {
                id: 'preset-left-half',
                label: 'Snap Left Half',
                icon: <PanelLeft className="w-3.5 h-3.5 text-indigo-500" />,
                onSelect: () => applySnapPreset(activeMenuFw, 'left-half'),
              },
              {
                id: 'preset-right-half',
                label: 'Snap Right Half',
                icon: <PanelRight className="w-3.5 h-3.5 text-indigo-500" />,
                onSelect: () => applySnapPreset(activeMenuFw, 'right-half'),
              },
              {
                id: 'preset-top-half',
                label: 'Snap Top Half',
                onSelect: () => applySnapPreset(activeMenuFw, 'top-half'),
              },
              {
                id: 'preset-bottom-half',
                label: 'Snap Bottom Half',
                onSelect: () => applySnapPreset(activeMenuFw, 'bottom-half'),
              },
              { id: 'preset-sep', type: 'separator' },
              {
                id: 'preset-center',
                label: 'Center Focus (68%)',
                onSelect: () => applySnapPreset(activeMenuFw, 'center'),
              },
              {
                id: 'preset-compact',
                label: 'Compact (380×290)',
                onSelect: () => applySnapPreset(activeMenuFw, 'compact'),
              },
              {
                id: 'preset-standard',
                label: 'Standard Size',
                onSelect: () => applySnapPreset(activeMenuFw, 'standard'),
              },
              {
                id: 'preset-wide',
                label: 'Wide Reading Size',
                onSelect: () => applySnapPreset(activeMenuFw, 'wide'),
              },
              {
                id: 'preset-tall',
                label: 'Tall Column Size',
                onSelect: () => applySnapPreset(activeMenuFw, 'tall'),
              },
              ...(visibleWindows.length >= 2
                ? [
                    { id: 'preset-sep-2', type: 'separator' } as CanvasContextMenuItem,
                    {
                      id: 'preset-tile-all',
                      label: `Tile All Floating (${visibleWindows.length})`,
                      icon: <LayoutGrid className="w-3.5 h-3.5 text-emerald-500" />,
                      onSelect: () => tileVisibleFloatingWindows(),
                    } as CanvasContextMenuItem,
                  ]
                : []),
            ],
          },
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
            id: 'compact-chrome',
            label: 'Ultra-Slim Top Handle',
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
            icon: <X className="w-3.5 h-3.5 text-amber-500" />,
            onSelect: () => hideCanvasTabToIdle(activeMenuFw.tabId),
          },
          {
            id: 'close-tab-perm',
            label: 'Close Tab Permanently',
            confirmLabel: 'Confirm Close Tab',
            danger: true,
            icon: <Trash2 className="w-3.5 h-3.5" />,
            onSelect: () => closeCanvasTab(activeMenuFw.tabId),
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
      {/* Left & Right Side-Edge Minimize Rails (Always rendered ABOVE live Web/Drive/YouTube iframes) */}
      {draggingTabId &&
        (['left', 'right'] as const).map((side) => {
          const isActive = edgeDockVisual?.side === side;
          const draggedTab = tabMap.get(draggingTabId);
          return (
            <div
              key={`edge-rail-target-${side}`}
              data-testid={`floating-aero-snap-${side}`}
              data-edge-dock-active={isActive ? 'true' : 'false'}
              className={`absolute top-2 bottom-2 z-[190] pointer-events-none flex flex-col items-center justify-center transition-all duration-150 ${
                side === 'left' ? 'left-1.5' : 'right-1.5'
              } ${
                isActive
                  ? 'w-14 rounded-2xl border-2 border-[var(--theme-accent)] bg-[var(--theme-accent)]/16 backdrop-blur-md shadow-[0_0_28px_-4px_color-mix(in_srgb,var(--theme-accent)_60%,transparent)] animate-edge-haptic-pop gap-2.5'
                  : 'w-2.5 rounded-full border border-[var(--theme-accent)]/35 bg-[var(--theme-accent)]/10 opacity-75'
              }`}
            >
              {isActive ? (
                <>
                  {/* Glowing Edge Magnetic Seam */}
                  <span
                    aria-hidden="true"
                    className={`animate-edge-rail-beam absolute top-3 bottom-3 w-1 rounded-full bg-[var(--theme-accent)] shadow-[0_0_14px_var(--theme-accent)] ${
                      side === 'left' ? '-left-1' : '-right-1'
                    }`}
                  />
                  <div className="relative w-10 h-10 rounded-xl border-2 border-[var(--theme-accent)] bg-[var(--theme-bg-surface)]/90 flex items-center justify-center shadow-lg">
                    <span
                      aria-hidden="true"
                      className="absolute inset-0 rounded-xl border-2 border-[var(--theme-accent)] animate-ping opacity-45"
                    />
                    {draggedTab ? (
                      iconForFloatingTab(draggedTab.kind)
                    ) : (
                      <Minimize2 className="w-4 h-4 text-[var(--theme-accent)]" />
                    )}
                  </div>
                  <span className="text-[10px] font-bold text-center px-1 text-[var(--theme-accent)] leading-tight drop-shadow-xs">
                    {side === 'left' ? 'Dock Left' : 'Dock Right'}
                  </span>
                </>
              ) : (
                <span
                  aria-hidden="true"
                  className="w-1 h-12 rounded-full bg-[var(--theme-accent)]/55"
                />
              )}
            </div>
          );
        })}

      {/* Layer-Level Visible Haptic Confirmation Pill (z-[193] — ALWAYS visible above live Web/Drive/YouTube iframes) */}
      {edgeDockVisual && (() => {
        const dockedTab = tabMap.get(edgeDockVisual.tabId);
        const side = edgeDockVisual.side;
        return (
          <div
            data-testid="floating-edge-haptic-banner"
            data-edge-side={side}
            className="animate-edge-pill-pop pointer-events-none absolute top-3 left-1/2 z-[193] px-3.5 py-1.5 rounded-full bg-[var(--theme-accent)] text-white shadow-2xl text-[11.5px] font-bold flex items-center gap-2 border border-white/25 whitespace-nowrap"
          >
            {side === 'left' && <ArrowLeft className="w-3.5 h-3.5 shrink-0" />}
            {dockedTab ? (
              <span className="w-4 h-4 rounded-full bg-white/95 flex items-center justify-center shrink-0">
                {iconForFloatingTab(dockedTab.kind)}
              </span>
            ) : (
              <Minimize2 className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>
              {side === 'left'
                ? 'Release to Minimize to Left Rail'
                : 'Release to Minimize to Right Rail'}
            </span>
            {side === 'right' && <ArrowRight className="w-3.5 h-3.5 shrink-0" />}
          </div>
        );
      })()}

      {/* Invisible Pointer Shield strictly during active 60fps drag/resize so iframes NEVER steal pointer capture */}
      {isInteracting && (
        <div
          data-testid="floating-interaction-shield"
          style={{ cursor: interactionCursor || 'grabbing' }}
          className="fixed inset-0 z-[195] pointer-events-auto select-none bg-transparent"
        />
      )}

      {visibleWindows.map((fw) => {
        const tab = tabMap.get(fw.tabId);
        if (!tab) return null;

        const mins = MIN_CONTENT_DIMENSIONS[tab.kind];
        const clampedRect = fw.maximized
          ? {
              x: 8,
              y: 8,
              w: Math.max(mins.minW, bounds.width - 16),
              h: Math.max(mins.minH, bounds.height - 16),
            }
          : clampFloatingWindowRect(fw, bounds, mins.minW, mins.minH);

        const opacityVal =
          typeof fw.opacity === 'number' && Number.isFinite(fw.opacity)
            ? Math.min(1, Math.max(0.35, fw.opacity))
            : 1;

        const windowZ = windowZMap[fw.tabId] ?? 40;
        const slotZ = slotZMap[fw.tabId] ?? windowZ + 1;
        const isTopWindow = fw.tabId === topVisibleTabId;
        const isCompactYoutube = tab.kind === 'youtube' && !fw.maximized && clampedRect.w < 460;
        const isCompactChrome = !fw.maximized && clampedRect.w < 440;
        const isResizingThis = resizeHud?.tabId === fw.tabId;
        const isEdgeDockTarget = edgeDockVisual?.tabId === fw.tabId ? edgeDockVisual.side : null;
        const effectiveOpacity = isEdgeDockTarget ? Math.min(opacityVal, 0.72) : opacityVal;

        return (
          <section
            key={fw.tabId}
            ref={(el) => {
              windowElRefs.current[fw.tabId] = el;
            }}
            data-testid={`floating-window-${fw.tabId}`}
            data-floating-z={windowZ}
            data-floating-active={isTopWindow ? 'true' : 'false'}
            data-edge-dock-target={isEdgeDockTarget || undefined}
            aria-label={`Floating window: ${tab.title}`}
            style={{
              left: `${clampedRect.x}px`,
              top: `${clampedRect.y}px`,
              width: `${clampedRect.w}px`,
              height: `${clampedRect.h}px`,
              zIndex: windowZ,
              opacity: effectiveOpacity,
            }}
            onPointerDownCapture={() => {
              if (fw.tabId !== topVisibleTabId) {
                bringFloatingWindowFront(fw.tabId);
              }
            }}
            className={`absolute pointer-events-auto rounded-2xl border ${
              isEdgeDockTarget
                ? 'border-[var(--theme-accent)] ring-2 ring-[var(--theme-accent)] animate-edge-haptic-pop'
                : fw.pinnedOnTop
                  ? 'border-amber-400/80 ring-1 ring-amber-400/35 shadow-2xl'
                  : isTopWindow
                    ? 'border-[var(--theme-accent)]/60 ring-1 ring-[var(--theme-accent)]/20 shadow-2xl'
                    : 'border-[var(--theme-border-strong)] shadow-xl'
            } bg-[var(--theme-bg-surface)] flex flex-col overflow-hidden`}
          >
            {/* Minimal Slim Top Handle Strip (NO bulky titlebar, NO top resize edge) */}
            <div
              data-testid={`floating-handle-bar-${fw.tabId}`}
              onPointerDown={(e) => startFloatingDragPointerDown(fw, e, false)}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setMenuState({ tabId: fw.tabId, position: { x: e.clientX, y: e.clientY } });
              }}
              className={`relative shrink-0 touch-none select-none border-b border-[var(--theme-border)]/70 bg-[var(--theme-bg-elevated)]/90 backdrop-blur-md grid items-center ${
                fw.compactMode ? 'h-6' : 'h-7'
              } ${
                isCompactChrome
                  ? 'px-1.5 grid-cols-[minmax(0,1fr)_auto_auto] gap-1'
                  : 'px-2 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] gap-1.5'
              }`}
            >
              {/* Minimal Left Identity Indicator (non-blocking) */}
              <div className="flex items-center gap-1 min-w-0 pointer-events-none">
                {iconForFloatingTab(tab.kind)}
                {!isCompactChrome && (
                  <span className="text-[11px] font-medium text-[var(--theme-text-secondary)] truncate">
                    {tab.title}
                  </span>
                )}
                {fw.pinnedOnTop && (
                  <span
                    title="Pinned Always on Top"
                    className="inline-flex items-center text-amber-600 dark:text-amber-400 shrink-0"
                  >
                    <Pin className="w-2.5 h-2.5" />
                  </span>
                )}
                {fw.groupId && (
                  <span className="text-[10px] font-semibold text-violet-600 dark:text-violet-300 shrink-0">
                    G{fw.groupId}
                  </span>
                )}
              </div>

              {/* Center Three-Dots Handle: Tap for Menu · Hold & Drag to Move + Extreme-Edge Minimize */}
              <div className="flex items-center justify-center shrink-0">
                <button
                  ref={(el) => {
                    menuAnchorRefs.current[fw.tabId] = el;
                  }}
                  type="button"
                  data-drag-handle="true"
                  data-gesture-scope="window-drag"
                  data-move-armed={armedDragTabId === fw.tabId ? 'true' : 'false'}
                  data-testid={`floating-menu-btn-${fw.tabId}`}
                  aria-label={`Window menu and drag handle for ${tab.title}`}
                  aria-expanded={menuState?.tabId === fw.tabId}
                  onPointerDown={(e) => startFloatingDragPointerDown(fw, e, true)}
                  onDragStart={(e) => e.preventDefault()}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (suppressClickRef.current) {
                      suppressClickRef.current = false;
                      return;
                    }
                    const anchor = menuAnchorRefs.current[fw.tabId];
                    setMenuState((prev) =>
                      prev?.tabId === fw.tabId ? null : { tabId: fw.tabId, anchor }
                    );
                  }}
                  className={`${
                    isCompactChrome ? 'px-2 h-5' : 'px-3 h-5'
                  } rounded-full border touch-none select-none cursor-grab active:cursor-grabbing transition-colors inline-flex items-center justify-center ${
                    armedDragTabId === fw.tabId || menuState?.tabId === fw.tabId
                      ? 'border-[var(--theme-accent)] bg-[var(--theme-accent)] text-white shadow-sm'
                      : 'border-[var(--theme-border)]/80 bg-[var(--theme-bg-surface)] text-[var(--theme-text-secondary)] hover:text-[var(--theme-accent)] hover:border-[var(--theme-accent)]/60'
                  }`}
                  title="Tap for Window Menu · Hold & Drag to Move (Drag to screen edge to Minimize)"
                >
                  <MoreHorizontal className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Right Quick Controls (Zero collision with center pill on every width) */}
              <div
                className="flex items-center justify-end gap-0.5 shrink-0"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  data-testid={`floating-to-split-btn-${fw.tabId}`}
                  onClick={() => moveTabBetweenSplitAndFloat(fw.tabId, 'split')}
                  title="Switch to Split View"
                  aria-label={`Move ${tab.title} to Split View`}
                  className="p-1 rounded-md text-[var(--theme-text-muted)] hover:text-[var(--theme-accent)] hover:bg-[var(--theme-bg-surface)] cursor-pointer transition-colors"
                >
                  <Columns2 className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  data-testid={`floating-pin-btn-${fw.tabId}`}
                  aria-pressed={Boolean(fw.pinnedOnTop)}
                  aria-label={
                    fw.pinnedOnTop ? `Unpin ${tab.title} from top` : `Pin ${tab.title} always on top`
                  }
                  onClick={() => togglePinFloatingOnTop(fw.tabId)}
                  title={fw.pinnedOnTop ? 'Pinned Always on Top · Click to unpin' : 'Pin Always on Top'}
                  className={`p-1 rounded-md cursor-pointer transition-colors ${
                    fw.pinnedOnTop
                      ? 'text-amber-600 dark:text-amber-400 bg-amber-500/15 hover:bg-amber-500/25'
                      : 'text-[var(--theme-text-muted)] hover:text-amber-600 dark:hover:text-amber-400 hover:bg-[var(--theme-bg-surface)]'
                  }`}
                >
                  {fw.pinnedOnTop ? <Pin className="w-3 h-3" /> : <PinOff className="w-3 h-3" />}
                </button>
                {clampedRect.w >= 350 && (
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
                        ? 'Locked Awake · Click to unlock'
                        : 'Lock Awake in Memory'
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
                  className="p-1 rounded-md text-[var(--theme-text-muted)] hover:text-[var(--theme-text-primary)] hover:bg-[var(--theme-bg-surface)] cursor-pointer transition-colors"
                >
                  <Minimize2 className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  data-testid={`floating-maximize-btn-${fw.tabId}`}
                  onClick={() => toggleMaximizeFloating(fw.tabId)}
                  aria-label={fw.maximized ? `Restore ${tab.title}` : `Maximize ${tab.title}`}
                  title={fw.maximized ? 'Restore Window' : 'Maximize Window'}
                  className="p-1 rounded-md text-[var(--theme-text-muted)] hover:text-[var(--theme-text-primary)] hover:bg-[var(--theme-bg-surface)] cursor-pointer transition-colors"
                >
                  <Maximize2 className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  data-testid={`floating-hide-idle-btn-${fw.tabId}`}
                  onClick={() => hideCanvasTabToIdle(fw.tabId)}
                  aria-label={`Close ${tab.title} from screen`}
                  title="Close from screen (stays idle in top tab bar)"
                  className="p-1 rounded-md text-[var(--theme-text-muted)] hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer transition-colors"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            </div>

            {/* 100% Unobstructed Edge-to-Edge Content Area (Zero side/top resize strips blocking scrollbars!) */}
            <div
              data-testid={`floating-content-${fw.tabId}`}
              className={`relative flex-1 min-h-0 flex flex-col overflow-hidden ${
                isInteracting ? 'pointer-events-none select-none' : ''
              }`}
            >
              <ErrorBoundary compact fallbackTitle={tab.title} resetKey={tab.id}>
                {renderTabContent(tab, {
                  location: 'floating',
                  slotZIndex: slotZ,
                  slotOpacity: effectiveOpacity,
                  compactMini: isCompactYoutube,
                })}
              </ErrorBoundary>

              {/* Live Resize Dimensions HUD (Shown strictly while resizing) */}
              {isResizingThis && resizeHud && (
                <div
                  data-testid={`floating-resize-hud-${fw.tabId}`}
                  className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-40 px-2.5 py-1 rounded-full bg-slate-950/88 text-white border border-white/15 shadow-lg text-[11px] font-mono tabular-nums flex items-center gap-1.5"
                >
                  <span className="text-sky-300 font-bold">
                    {resizeHud.w} × {resizeHud.h}
                  </span>
                </div>
              )}
            </div>

            {/* ONLY Bottom-Left (SW) and Bottom-Right (SE) Corner Resize Grips — Strictly below content */}
            {!fw.maximized && (
              <div
                data-testid={`floating-resize-rim-${fw.tabId}`}
                className="h-4 shrink-0 border-t border-[var(--theme-border)]/45 bg-[var(--theme-bg-elevated)]/85 flex items-center justify-between select-none"
              >
                <div
                  data-gesture-scope="window-resize"
                  data-resize-corner="sw"
                  data-testid={`floating-resize-sw-${fw.tabId}`}
                  title="Drag bottom-left corner to resize"
                  onPointerDown={(e) => handleCornerResizePointerDown(fw, 'sw', e)}
                  className="h-full w-12 cursor-nesw-resize touch-none flex items-center justify-start px-2 text-[var(--theme-text-muted)] hover:text-[var(--theme-accent)] transition-colors"
                >
                  <svg className="w-2.5 h-2.5" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                    <path
                      d="M2 3V10H9"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </div>

                {/* Inert center spacer (NO bottom-center resize handler) */}
                <div className="flex-1 h-full pointer-events-none flex items-center justify-center">
                  {isResizingThis && resizeHud && (
                    <span className="text-[9.5px] font-mono text-[var(--theme-text-muted)] tabular-nums">
                      {resizeHud.w}×{resizeHud.h}
                    </span>
                  )}
                </div>

                <div
                  data-gesture-scope="window-resize"
                  data-resize-corner="se"
                  data-testid={`floating-resize-se-${fw.tabId}`}
                  title="Drag bottom-right corner to resize"
                  onPointerDown={(e) => handleCornerResizePointerDown(fw, 'se', e)}
                  className="h-full w-12 cursor-nwse-resize touch-none flex items-center justify-end px-2 text-[var(--theme-text-muted)] hover:text-[var(--theme-accent)] transition-colors"
                >
                  <svg className="w-2.5 h-2.5" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                    <path
                      d="M10 3V10H3"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </div>
              </div>
            )}
          </section>
        );
      })}

      {/* Complete Window Menu Popover anchored to the centered Three-Dots Pill */}
      <CanvasContextMenu
        open={Boolean(menuState && activeMenuFw)}
        anchorEl={menuState?.anchor || null}
        anchorPoint={menuState?.position || null}
        onClose={() => setMenuState(null)}
        items={activeMenuItems}
        width={256}
        testId={activeMenuFw ? `floating-menu-popover-${activeMenuFw.tabId}` : undefined}
      />
    </div>
  );
}
