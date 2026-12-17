import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AppWindow,
  ArrowDown,
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  ArrowUp,
  ArrowUpDown,
  BookmarkPlus,
  BookOpen,
  Columns2,
  Compass,
  Expand,
  FilePlus2,
  FileText,
  GitBranch,
  GripVertical,
  HardDrive,
  HelpCircle,
  Layers,
  Link2,
  ListChecks,
  Lock,
  LockOpen,
  Maximize2,
  Minimize2,
  MoreHorizontal,
  PanelBottom,
  PenTool,
  Plus,
  Presentation,
  Shrink,
  Sparkles,
  X,
  Youtube,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { resolveVideoProgressKey } from '../../lib/canvasHelpers';
import type { WorkspaceBounds } from '../../lib/canvasWindowManager';
import { attachSafePointerSession, prefersReducedMotion } from '../../lib/gestureEngine';
import {
  deriveOpenCanvasStageState,
  MAX_OPEN_CANVAS_SPLITS,
  MAX_SPLIT_RATIO,
  MIN_SPLIT_RATIO,
  resolveSplitDividerDragPure,
  type Split3FocusMode,
  type SplitDragEdgeState,
} from '../../lib/openCanvasEngine';
import type { CanvasTab, CanvasTabKind } from '../../types/study';
import { ErrorBoundary } from '../common/ErrorBoundary';
import {
  readCardPayloadFromDataTransfer,
  setActiveCardDragPayload,
  useActiveCardDragPayload,
} from '../common/useCardCanvasLaunch';
import { CanvasContextMenu, type CanvasContextMenuItem } from './CanvasContextMenu';
import type { LaunchpadDragPayload } from './CanvasFullLaunchpad';
import {
  notifyWebDriveSlotsLayoutMoved,
  setNativeWebViewOverlayLock,
} from './webDriveSessionRegistry';
import { notifyVideoSlotsLayoutMoved } from './youtubeSessionRegistry';

interface CanvasFluidStageProps {
  bounds: WorkspaceBounds;
  renderTabContent: (
    tab: CanvasTab | undefined,
    options: { location: 'pane'; slotZIndex?: number }
  ) => React.ReactNode;
  draggingTabId: string | null;
  onDragTabStart: (tabId: string) => void;
  onDragTabEnd: () => void;
  dragLaunchPayload: LaunchpadDragPayload | null;
  onClearLaunchPayload: () => void;
  onOpenSyncForTab?: (tabId: string) => void;
  onOpenLaunchpad?: () => void;
  onOpenOverview?: () => void;
  onSaveStudyGroup?: () => void;
}

type StageDropSlot = 'left' | 'right' | 'bottom' | 'dock' | 'floating' | 'slot-0' | 'slot-1' | 'slot-2';

export function CanvasFluidStage({
  bounds,
  renderTabContent,
  draggingTabId,
  onDragTabStart,
  onDragTabEnd,
  dragLaunchPayload,
  onClearLaunchPayload,
  onOpenSyncForTab,
  onOpenLaunchpad,
  onOpenOverview,
  onSaveStudyGroup,
}: CanvasFluidStageProps) {
  const {
    subjects,
    canvasWorkspace,
    openMaterialInOpenCanvas,
    switchOpenCanvasSides,
    toggleTwoSplitVirtualSpace,
    focusOpenCanvasSlot,
    setOpenCanvasSplit3Focus,
    enterSoloFullScreen,
    exitSoloFullScreen,
    toggleLiveFullView,
    switchOpenCanvasSlotTab,
    setOpenCanvasSplitRatio,
    moveTabBetweenSplitAndFloat,
    parkCanvasTabToDock,
    hideCanvasTabToIdle,
    toggleCanvasTabLock,
    unhibernateTab,
    showToast,
  } = useStudy();

  const globalActiveCardDrag = useActiveCardDragPayload();
  const activePayload = dragLaunchPayload || globalActiveCardDrag;
  const isDragOverActive = Boolean(draggingTabId || activePayload);

  const stageWrapRef = useRef<HTMLDivElement | null>(null);
  const split2ContainerRef = useRef<HTMLDivElement | null>(null);
  const topRowPairRef = useRef<HTMLDivElement | null>(null);
  const menuBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const dividerBtnRef = useRef<HTMLButtonElement | null>(null);
  const cleanupDragRef = useRef<(() => void) | null>(null);
  const fourFingerStartSpreadRef = useRef<number | null>(null);
  const fourFingerTriggeredRef = useRef(false);

  const [isDividerDragging, setIsDividerDragging] = useState(false);
  const [dividerFeedback, setDividerFeedback] = useState<{
    ratio: number;
    edgeState: SplitDragEdgeState;
  } | null>(null);
  const [hoverDropZone, setHoverDropZone] = useState<StageDropSlot | null>(null);
  const [menuTabId, setMenuTabId] = useState<string | null>(null);
  const [dividerMenuOpen, setDividerMenuOpen] = useState(false);
  const [floatingContextPos, setFloatingContextPos] = useState<{
    tabId: string;
    x: number;
    y: number;
  } | null>(null);
  const [slideToFloatPreview, setSlideToFloatPreview] = useState<{
    tab: CanvasTab;
    slotIndex: 0 | 1 | 2;
    stageX: number;
    stageY: number;
    dy: number;
    readyToFloat: boolean;
  } | null>(null);

  const derived = useMemo(
    () => deriveOpenCanvasStageState(canvasWorkspace, bounds),
    [canvasWorkspace, bounds]
  );
  const lockedTabSet = useMemo(
    () => new Set(canvasWorkspace.lockedTabIds || []),
    [canvasWorkspace.lockedTabIds]
  );

  const studyTabs = useMemo(
    () => canvasWorkspace.tabs.filter((t) => t.kind !== 'launchpad'),
    [canvasWorkspace.tabs]
  );
  const tabMap = useMemo(() => new Map(studyTabs.map((t) => [t.id, t])), [studyTabs]);
  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const hibernatedSet = useMemo(
    () => new Set(canvasWorkspace.hibernatedTabIds || []),
    [canvasWorkspace.hibernatedTabIds]
  );

  const hasOverlayMediaTabs = useMemo(
    () => studyTabs.some((t) => t.kind === 'web' || t.kind === 'youtube'),
    [studyTabs]
  );

  useEffect(() => {
    if (!hasOverlayMediaTabs) return;
    notifyVideoSlotsLayoutMoved();
    notifyWebDriveSlotsLayoutMoved();
    if (prefersReducedMotion()) return;
    let frame = 0;
    const start = performance.now();
    const pump = () => {
      notifyVideoSlotsLayoutMoved();
      notifyWebDriveSlotsLayoutMoved();
      if (performance.now() - start < 320) {
        frame = window.requestAnimationFrame(pump);
      }
    };
    frame = window.requestAnimationFrame(pump);
    return () => window.cancelAnimationFrame(frame);
  }, [
    hasOverlayMediaTabs,
    derived.mode,
    derived.splitTabIds,
    derived.focusTopSlot,
    derived.twoSplitVirtualActive,
    derived.split3Focus,
    derived.soloFullTabId,
    derived.liveFullView,
    derived.splitRatio2,
    bounds.width,
    bounds.height,
  ]);

  useEffect(() => {
    const active = isDragOverActive || Boolean(slideToFloatPreview);
    setNativeWebViewOverlayLock('canvas-fluid-stage-drag', active);
    return () => {
      setNativeWebViewOverlayLock('canvas-fluid-stage-drag', false);
    };
  }, [isDragOverActive, slideToFloatPreview]);

  useEffect(() => {
    return () => {
      cleanupDragRef.current?.();
    };
  }, []);

  const iconForKind = (kind: CanvasTabKind) => {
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

  const getTabMetaBadge = (tab: CanvasTab): string | null => {
    const view = canvasWorkspace.tabViewStates?.[tab.id];
    if (tab.kind === 'youtube') {
      const sess = canvasWorkspace.videoSessions?.[resolveVideoProgressKey(tab)];
      const sec = sess?.seconds || 0;
      if (sec > 0) {
        const m = Math.floor(sec / 60);
        const s = Math.floor(sec % 60);
        return `${sess?.playbackState === 'playing' ? 'Playing ' : ''}${m}:${String(s).padStart(2, '0')}`;
      }
      return 'Lecture';
    }
    if (tab.kind === 'doc' && view?.docPage) return `p.${view.docPage}`;
    return null;
  };

  // Four-finger pinch/spread -> toggles Live Full-View Mode seamlessly
  const measureTouchSpread = (touches: React.TouchList): number => {
    let cx = 0;
    let cy = 0;
    for (let i = 0; i < touches.length; i += 1) {
      cx += touches[i].clientX;
      cy += touches[i].clientY;
    }
    cx /= touches.length;
    cy /= touches.length;
    let totalDist = 0;
    for (let i = 0; i < touches.length; i += 1) {
      totalDist += Math.hypot(touches[i].clientX - cx, touches[i].clientY - cy);
    }
    return totalDist / touches.length;
  };

  const handleStageTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 4) {
      fourFingerStartSpreadRef.current = measureTouchSpread(e.touches);
      fourFingerTriggeredRef.current = false;
    }
  };

  const handleStageTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 4 && !fourFingerTriggeredRef.current) {
      const startSpread = fourFingerStartSpreadRef.current;
      const curSpread = measureTouchSpread(e.touches);
      if (startSpread !== null && Math.abs(curSpread - startSpread) > 18) {
        fourFingerTriggeredRef.current = true;
        if (derived.splitTabIds.length >= 2) {
          toggleLiveFullView();
        } else {
          onOpenOverview?.();
        }
      }
    }
  };

  const handleStageTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length < 4) {
      fourFingerStartSpreadRef.current = null;
      fourFingerTriggeredRef.current = false;
    }
  };

  // Divider drag for 2-Split (horizontal Left/Right OR vertical Top/Bottom) OR Top-Pair in 3-Split (clamped 25%-75%, auto-expand on overshoot)
  const startSplitDividerDrag = (
    containerEl: HTMLDivElement | null,
    e: React.PointerEvent<HTMLDivElement>,
    axis: 'horizontal' | 'vertical'
  ) => {
    if (!containerEl) return;
    const startedOnMenuBtn = Boolean(
      dividerBtnRef.current &&
        (e.target === dividerBtnRef.current || dividerBtnRef.current.contains(e.target as Node))
    );
    if ((e.target as HTMLElement)?.closest('button') && !startedOnMenuBtn) return;

    e.preventDefault();
    e.stopPropagation();

    const startCoord = axis === 'vertical' ? e.clientY : e.clientX;
    let didDrag = false;
    let overshootTriggered = false;
    let rafId: number | null = null;
    let pendingRatio = Math.min(MAX_SPLIT_RATIO, Math.max(MIN_SPLIT_RATIO, derived.splitRatio2));
    let pendingEdgeState: SplitDragEdgeState = 'normal';

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('canvas:divider-drag', { detail: true }));
    }

    const flush = () => {
      rafId = null;
      setOpenCanvasSplitRatio(pendingRatio, { allowAutoVirtual: false });
      setDividerFeedback({ ratio: pendingRatio, edgeState: pendingEdgeState });
      notifyVideoSlotsLayoutMoved();
      notifyWebDriveSlotsLayoutMoved();
    };

    const triggerOvershootExpand = (edgeState: 'overshoot-expand-left' | 'overshoot-expand-right') => {
      if (overshootTriggered) return;
      overshootTriggered = true;
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      const savedRatio = edgeState === 'overshoot-expand-right' ? MIN_SPLIT_RATIO : MAX_SPLIT_RATIO;
      const targetSlot: 0 | 1 = edgeState === 'overshoot-expand-right' ? 1 : 0;
      setOpenCanvasSplitRatio(savedRatio, { allowAutoVirtual: false });
      if (derived.mode === 'split-3') {
        setOpenCanvasSplit3Focus(targetSlot === 1 ? 'expand-1' : 'expand-0');
      } else {
        focusOpenCanvasSlot(targetSlot);
        toggleTwoSplitVirtualSpace(true);
      }
      notifyVideoSlotsLayoutMoved();
      notifyWebDriveSlotsLayoutMoved();
      showToast(
        targetSlot === 1
          ? `Expanded Screen 2 · Saved ${MIN_SPLIT_RATIO}:${MAX_SPLIT_RATIO} split ratio`
          : `Expanded Screen 1 · Saved ${MAX_SPLIT_RATIO}:${MIN_SPLIT_RATIO} split ratio`
      );
      cleanupDragRef.current?.();
      cleanupDragRef.current = null;
    };

    cleanupDragRef.current?.();
    cleanupDragRef.current = attachSafePointerSession({
      element: e.currentTarget,
      pointerId: e.pointerId,
      ignoreLostCapture: true,
      onMove: (ev) => {
        if (overshootTriggered) return;
        const curCoord = axis === 'vertical' ? ev.clientY : ev.clientX;
        if (!didDrag && Math.abs(curCoord - startCoord) >= 3) {
          didDrag = true;
          setDividerMenuOpen(false);
          setIsDividerDragging(true);
          setDividerFeedback({ ratio: pendingRatio, edgeState: 'normal' });
        }
        if (!didDrag) return;
        const rect = containerEl.getBoundingClientRect();
        const rawPct =
          axis === 'vertical'
            ? ((ev.clientY - rect.top) / Math.max(1, rect.height)) * 100
            : ((ev.clientX - rect.left) / Math.max(1, rect.width)) * 100;
        const resolved = resolveSplitDividerDragPure(rawPct);
        pendingRatio = resolved.clampedRatio;
        pendingEdgeState = resolved.edgeState;

        if (
          resolved.edgeState === 'overshoot-expand-left' ||
          resolved.edgeState === 'overshoot-expand-right'
        ) {
          triggerOvershootExpand(resolved.edgeState);
          return;
        }

        setDividerFeedback({ ratio: pendingRatio, edgeState: pendingEdgeState });
        if (rafId === null) rafId = window.requestAnimationFrame(flush);
      },
      onEnd: (reason) => {
        if (rafId !== null) window.cancelAnimationFrame(rafId);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('canvas:divider-drag', { detail: false }));
        }
        if (didDrag && !overshootTriggered) {
          setOpenCanvasSplitRatio(pendingRatio, { allowAutoVirtual: false });
          notifyVideoSlotsLayoutMoved();
          notifyWebDriveSlotsLayoutMoved();
        } else if (!didDrag && startedOnMenuBtn && reason === 'up') {
          setDividerMenuOpen((v) => !v);
        }
        setIsDividerDragging(false);
        setDividerFeedback(null);
      },
    });
  };

  // Hold & slide down on centered three-dots to convert split window -> floating window (with preview + gesture cancellation)
  const startSlideDownToFloatSession = (
    tab: CanvasTab,
    slotIndex: 0 | 1 | 2,
    e: React.PointerEvent<HTMLButtonElement>
  ) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    e.stopPropagation();

    const startX = e.clientX;
    const startY = e.clientY;
    let enteredSlideMode = false;
    let latestDy = 0;
    let latestClientX = startX;
    let latestClientY = startY;
    const FLOAT_THRESHOLD_PX = 60;

    const toStageCoords = (cx: number, cy: number) => {
      const stageRect = stageWrapRef.current?.getBoundingClientRect();
      if (!stageRect) return { stageX: cx, stageY: cy };
      return {
        stageX: Math.max(40, Math.min(stageRect.width - 40, cx - stageRect.left)),
        stageY: Math.max(16, Math.min(stageRect.height - 40, cy - stageRect.top)),
      };
    };

    cleanupDragRef.current?.();
    cleanupDragRef.current = attachSafePointerSession({
      element: e.currentTarget,
      pointerId: e.pointerId,
      onMove: (ev) => {
        latestClientX = ev.clientX;
        latestClientY = ev.clientY;
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;
        latestDy = dy;

        if (!enteredSlideMode) {
          if (dy > 12 && Math.abs(dy) >= Math.abs(dx) * 0.75) {
            enteredSlideMode = true;
            setMenuTabId(null);
            setFloatingContextPos(null);
          } else {
            return;
          }
        }

        const { stageX, stageY } = toStageCoords(ev.clientX, ev.clientY);
        setSlideToFloatPreview({
          tab,
          slotIndex,
          stageX,
          stageY,
          dy,
          readyToFloat: dy >= FLOAT_THRESHOLD_PX,
        });
      },
      onEnd: (reason) => {
        setSlideToFloatPreview(null);
        if (reason !== 'up') {
          return;
        }
        if (!enteredSlideMode) {
          const dist = Math.hypot(latestClientX - startX, latestClientY - startY);
          if (dist < 10) {
            setFloatingContextPos(null);
            setMenuTabId((prev) => (prev === tab.id ? null : tab.id));
          }
          return;
        }
        if (latestDy >= FLOAT_THRESHOLD_PX) {
          const { stageX, stageY } = toStageCoords(latestClientX, latestClientY);
          moveTabBetweenSplitAndFloat(tab.id, 'floating', undefined, {
            x: stageX,
            y: Math.max(14, stageY - 12),
          });
        }
      },
    });
  };

  const executeStageDrop = (slot: StageDropSlot, e: React.DragEvent<HTMLElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setHoverDropZone(null);

    const launchPayload = readCardPayloadFromDataTransfer(e.dataTransfer) || activePayload;
    const rawPlainTabId = e.dataTransfer.getData('text/plain');
    const droppedTabId =
      draggingTabId ||
      e.dataTransfer.getData('text/BeliverStudioTabId') ||
      e.dataTransfer.getData('text/BeliverCanvasTab') ||
      (rawPlainTabId && tabMap.has(rawPlainTabId) ? rawPlainTabId : '');

    const mappedSlot: 0 | 1 | 2 | undefined =
      slot === 'left' || slot === 'slot-0'
        ? 0
        : slot === 'right' || slot === 'slot-1'
          ? 1
          : slot === 'bottom' || slot === 'slot-2'
            ? 2
            : undefined;

    if (launchPayload) {
      onClearLaunchPayload();
      setActiveCardDragPayload(null);
      openMaterialInOpenCanvas({
        kind: launchPayload.kind,
        entityId: launchPayload.entityId,
        title: launchPayload.title,
        url: launchPayload.url,
        subjectId: launchPayload.subjectId,
        topicId: launchPayload.topicId,
        destination:
          slot === 'floating'
            ? 'floating'
            : slot === 'dock'
              ? 'dock'
              : mappedSlot !== undefined
                ? 'replace-slot'
                : 'split',
        slotIndex: mappedSlot,
      });
      return;
    }

    if (droppedTabId) {
      onDragTabEnd();
      if (slot === 'floating') {
        moveTabBetweenSplitAndFloat(droppedTabId, 'floating');
      } else if (slot === 'dock') {
        parkCanvasTabToDock(droppedTabId);
      } else {
        moveTabBetweenSplitAndFloat(droppedTabId, 'split', mappedSlot);
      }
    }
  };

  const activePaneIdx = canvasWorkspace.activePaneIndex ?? 0;

  const isSlotExpanded3 = (slotIndex: 0 | 1 | 2) =>
    derived.mode === 'split-3' &&
    (derived.split3Focus === `expand-${slotIndex}` ||
      (slotIndex === 2 && derived.split3Focus === 'bottom'));

  const renderSplitPaneShell = (
    tabId: string,
    slotIndex: 0 | 1 | 2,
    opts?: { allowExpandAction?: boolean }
  ) => {
    const tab = tabMap.get(tabId);
    if (!tab) return null;
    const sub = tab.subjectId ? subjectMap.get(tab.subjectId) : undefined;
    const isFocused =
      derived.mode === 'focus' ||
      derived.soloFullTabId === tab.id ||
      (derived.mode === 'split-2' && derived.twoSplitVirtualActive && derived.focusTopSlot === slotIndex) ||
      (derived.mode === 'split-3' &&
        (derived.split3Focus === `expand-${slotIndex}` ||
          (slotIndex === 2 && derived.split3Focus === 'bottom') ||
          (slotIndex < 2 && derived.split3Focus === 'top-pair' && derived.focusTopSlot === slotIndex))) ||
      activePaneIdx === slotIndex;

    const isCurrentlyExpanded =
      (derived.mode === 'split-2' &&
        derived.twoSplitVirtualActive &&
        derived.focusTopSlot === slotIndex) ||
      isSlotExpanded3(slotIndex);

    const isSlideSource = slideToFloatPreview?.tab.id === tab.id;
    const canExpandShrink =
      derived.splitTabIds.length >= 2 &&
      !derived.soloFullTabId &&
      slotIndex < 2 &&
      opts?.allowExpandAction !== false;

    return (
      <section
        key={`open-canvas-slot-${slotIndex}-${tab.id}`}
        data-testid={`open-canvas-pane-${slotIndex}`}
        data-tab-id={tab.id}
        onPointerDown={() => {
          if (hibernatedSet.has(tab.id)) unhibernateTab(tab.id);
          if (derived.mode !== 'split-3' || !derived.split3Focus.startsWith('expand-')) {
            focusOpenCanvasSlot(slotIndex);
          }
        }}
        className={`relative h-full w-full flex flex-col overflow-hidden rounded-xl border transition-[border-color,box-shadow,transform,opacity] duration-150 bg-[var(--theme-bg-surface)] ${
          isSlideSource
            ? 'border-dashed border-sky-500/80 opacity-60 scale-[0.985]'
            : isFocused
              ? 'border-[var(--theme-accent)]/75 shadow-sm ring-1 ring-[var(--theme-accent)]/20'
              : 'border-[var(--theme-border-strong)]'
        }`}
      >
        {/* Clean 3-Column Header: Left Meta | Exact-Center 3-Dots (Hold & Slide Down to Float) | Right Actions */}
        <header
          draggable
          onDragStart={(e) => {
            onDragTabStart(tab.id);
            e.dataTransfer.effectAllowed = 'move';
            e.dataTransfer.setData('text/BeliverStudioTabId', tab.id);
            e.dataTransfer.setData('text/BeliverCanvasTab', tab.id);
          }}
          onDragEnd={onDragTabEnd}
          onContextMenu={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setFloatingContextPos({ tabId: tab.id, x: e.clientX, y: e.clientY });
          }}
          className="h-8 px-2.5 border-b border-[var(--theme-border)] bg-[var(--theme-bg-elevated)]/90 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-1.5 shrink-0 select-none relative"
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              className="cursor-grab active:cursor-grabbing text-[var(--theme-text-muted)] hover:text-[var(--theme-text-primary)] shrink-0"
              title="Drag to swap split slot or pop into Floating window"
            >
              <GripVertical className="w-3.5 h-3.5" />
            </span>
            <span className="inline-flex items-center justify-center w-4 h-4 rounded text-[10px] font-bold font-mono bg-[var(--theme-bg-surface)] border border-[var(--theme-border)] text-[var(--theme-text-muted)] shrink-0 tabular-nums">
              {slotIndex + 1}
            </span>
            {iconForKind(tab.kind)}
            <span className="text-xs font-semibold truncate text-[var(--theme-text-primary)]">
              {tab.title}
            </span>
            {sub && (
              <span className="hidden lg:inline text-[10.5px] font-medium text-[var(--theme-text-muted)] shrink-0">
                · {sub.code}
              </span>
            )}
          </div>

          {/* Exact-Center Three-Dots Menu Button — Tap for Menu OR Hold & Slide Down to Float */}
          <div
            className="flex items-center justify-center shrink-0"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              ref={(el) => {
                menuBtnRefs.current[tab.id] = el;
              }}
              type="button"
              data-testid={`pane-menu-btn-${tab.id}`}
              aria-label={`Window actions for ${tab.title}`}
              onPointerDown={(e) => startSlideDownToFloatSession(tab, slotIndex, e)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setFloatingContextPos(null);
                  setMenuTabId((prev) => (prev === tab.id ? null : tab.id));
                }
              }}
              className="px-2 py-0.5 rounded-full text-[var(--theme-text-secondary)] hover:text-[var(--theme-accent)] hover:bg-[var(--theme-bg-surface)] cursor-pointer touch-none transition-colors"
              title="Tap for window options · Hold & slide down to open Floating Window"
            >
              <MoreHorizontal className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Header Inline Actions (Shrink/Expand ONLY on Screen 1 & 2, never Screen 3) */}
          <div
            className="flex items-center justify-end gap-0.5 shrink-0"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
          >
            {canExpandShrink && (
              <button
                type="button"
                data-testid={`pane-expand-toggle-${slotIndex}`}
                onClick={() => {
                  if (derived.mode === 'split-2') {
                    focusOpenCanvasSlot(slotIndex === 1 ? 1 : 0);
                    toggleTwoSplitVirtualSpace(!derived.twoSplitVirtualActive);
                  } else if (derived.mode === 'split-3') {
                    setOpenCanvasSplit3Focus(isCurrentlyExpanded ? 'top-pair' : (`expand-${slotIndex}` as Split3FocusMode));
                  }
                }}
                title={isCurrentlyExpanded ? 'Shrink back to remembered split ratio' : 'Expand window completely'}
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10.5px] font-semibold text-[var(--theme-text-secondary)] hover:text-[var(--theme-accent)] hover:bg-[var(--theme-bg-surface)] cursor-pointer whitespace-nowrap"
              >
                {isCurrentlyExpanded ? <Shrink className="w-3 h-3" /> : <Expand className="w-3 h-3" />}
                <span className="hidden md:inline">{isCurrentlyExpanded ? 'Shrink' : 'Expand'}</span>
              </button>
            )}
            {derived.splitTabIds.length >= 2 && !derived.soloFullTabId && (
              <button
                type="button"
                data-testid={`pane-float-btn-${tab.id}`}
                onClick={() => moveTabBetweenSplitAndFloat(tab.id, 'floating')}
                title="Switch to Floating Window"
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10.5px] font-semibold text-[var(--theme-text-secondary)] hover:text-[var(--theme-accent)] hover:bg-[var(--theme-bg-surface)] cursor-pointer whitespace-nowrap"
              >
                <AppWindow className="w-3 h-3" />
                <span className="hidden lg:inline">Float</span>
              </button>
            )}
            <button
              type="button"
              data-testid={`pane-lock-btn-${tab.id}`}
              aria-pressed={lockedTabSet.has(tab.id)}
              aria-label={
                lockedTabSet.has(tab.id)
                  ? `Unlock ${tab.title} to allow auto-sleep`
                  : `Lock ${tab.title} awake in memory`
              }
              onClick={() => toggleCanvasTabLock(tab.id)}
              title={
                lockedTabSet.has(tab.id)
                  ? 'Locked Awake (won’t auto-sleep) · Tap to unlock'
                  : 'Lock Awake (keep in memory when switched away)'
              }
              className={`p-1 rounded-md cursor-pointer transition-colors ${
                lockedTabSet.has(tab.id)
                  ? 'text-amber-600 dark:text-amber-400 bg-amber-500/15 hover:bg-amber-500/25'
                  : 'text-[var(--theme-text-muted)] hover:text-amber-600 dark:hover:text-amber-400 hover:bg-[var(--theme-bg-surface)]'
              }`}
            >
              {lockedTabSet.has(tab.id) ? (
                <Lock className="w-3 h-3" />
              ) : (
                <LockOpen className="w-3 h-3" />
              )}
            </button>
            <button
              type="button"
              data-testid={`pane-hide-idle-btn-${tab.id}`}
              aria-label={`Close ${tab.title} from screen (keep idle in top bar)`}
              onClick={() => hideCanvasTabToIdle(tab.id)}
              title="Close from screen (stays idle in top tab bar)"
              className="p-1 rounded-md text-[var(--theme-text-muted)] hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </header>

        {/* Pane Content Surface */}
        <div
          className={`flex-1 min-h-0 flex flex-col overflow-hidden relative ${
            isDividerDragging || isDragOverActive || Boolean(slideToFloatPreview)
              ? 'pointer-events-none select-none'
              : ''
          }`}
        >
          <ErrorBoundary compact fallbackTitle={tab.title} resetKey={tab.id}>
            {renderTabContent(tab, { location: 'pane', slotZIndex: isFocused ? 18 : 14 })}
          </ErrorBoundary>
        </div>
      </section>
    );
  };

  // Non-overlapping Slim Vertical Side Peek Strip (~76px wide) for Off-Screen Side Sibling
  const renderVerticalSidePeekStrip = (
    tabId: string,
    slotIndex: 0 | 1,
    side: 'left' | 'right',
    onClick: () => void
  ) => {
    const tab = tabMap.get(tabId);
    if (!tab) return null;
    const badge = getTabMetaBadge(tab);
    return (
      <div
        key={`side-peek-${slotIndex}-${tab.id}`}
        data-testid={`open-canvas-peek-rail-${slotIndex}`}
        className="w-14 sm:w-20 h-full shrink-0 rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-bg-elevated)]/95 hover:border-[var(--theme-accent)] flex flex-col items-stretch overflow-hidden transition-colors"
      >
        <button
          type="button"
          data-testid={`open-canvas-peek-edge-${slotIndex}`}
          onClick={onClick}
          aria-label={`Switch Open Canvas view to ${tab.title}`}
          title={`Tap to glide to ${tab.title}`}
          className="flex-1 min-h-0 w-full hover:bg-[var(--theme-bg-surface)] flex flex-col items-center justify-center gap-2 p-2 cursor-pointer transition-colors group"
        >
          <span className="w-7 h-7 rounded-lg bg-[var(--theme-bg-surface)] border border-[var(--theme-border)] flex items-center justify-center shrink-0 group-hover:border-[var(--theme-accent)]">
            {iconForKind(tab.kind)}
          </span>
          {side === 'right' ? (
            <ArrowLeft className="w-3.5 h-3.5 text-[var(--theme-accent)] shrink-0" />
          ) : (
            <ArrowRight className="w-3.5 h-3.5 text-[var(--theme-accent)] shrink-0" />
          )}
          <span className="[writing-mode:vertical-rl] rotate-180 text-[11px] font-semibold text-[var(--theme-text-primary)] max-h-44 overflow-hidden text-ellipsis whitespace-nowrap">
            {tab.title}
          </span>
          {badge && (
            <span className="text-[9.5px] font-mono text-[var(--theme-text-muted)] truncate max-w-full">
              {badge}
            </span>
          )}
        </button>

        {/* Bottom compact side-switch arrow: swaps Expanded Window side with Off-Screen Peek Rail */}
        <button
          type="button"
          data-testid={`open-canvas-peek-swap-side-${slotIndex}`}
          aria-label="Switch expanded window side with off-screen rail"
          title={
            side === 'right'
              ? 'Switch sides (move off-screen window to Left)'
              : 'Switch sides (move off-screen window to Right)'
          }
          onClick={(e) => {
            e.stopPropagation();
            switchOpenCanvasSides('horizontal');
          }}
          className="h-8 w-full border-t border-[var(--theme-border)] bg-[var(--theme-bg-surface)]/80 hover:bg-[var(--theme-accent)]/15 text-[var(--theme-text-muted)] hover:text-[var(--theme-accent)] flex items-center justify-center shrink-0 cursor-pointer transition-colors"
        >
          <ArrowLeftRight className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  };

  // Non-overlapping Slim Bottom/Top Peek Strip (44px tall) for Off-Screen 3rd Window or Tucked Top Pair
  const renderHorizontalPeekBar = (
    tabId: string,
    slotIndex: 0 | 1 | 2,
    direction: 'up' | 'down',
    onClick: () => void,
    testId: string
  ) => {
    const tab = tabMap.get(tabId);
    if (!tab) return null;
    const badge = getTabMetaBadge(tab);
    return (
      <button
        key={`h-peek-${slotIndex}-${tab.id}`}
        type="button"
        data-testid={testId}
        onClick={onClick}
        aria-label={`Glide to ${tab.title} (Slot ${slotIndex + 1})`}
        title={`Tap to bring ${tab.title} into main view`}
        className="flex-1 min-w-0 h-11 px-3 rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-bg-elevated)]/95 hover:border-[var(--theme-accent)] hover:bg-[var(--theme-bg-surface)] flex items-center justify-between gap-2 cursor-pointer transition-colors group"
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="inline-flex items-center justify-center w-4 h-4 rounded text-[10px] font-bold font-mono bg-[var(--theme-bg-surface)] border border-[var(--theme-border)] text-[var(--theme-text-muted)] shrink-0 tabular-nums">
            {slotIndex + 1}
          </span>
          {iconForKind(tab.kind)}
          <span className="text-xs font-semibold text-[var(--theme-text-primary)] truncate group-hover:text-[var(--theme-accent)]">
            {tab.title}
          </span>
          {badge && (
            <span className="hidden sm:inline text-[11px] text-[var(--theme-text-muted)] font-mono tabular-nums shrink-0">
              · {badge}
            </span>
          )}
        </div>
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--theme-accent)] shrink-0 whitespace-nowrap">
          {direction === 'up' ? (
            <>
              <ArrowUp className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Bring Up</span>
            </>
          ) : (
            <>
              <ArrowDown className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Back to Top</span>
            </>
          )}
        </span>
      </button>
    );
  };

  // Context Menu items for pane ••• button or right-click
  const activeMenuTabId = floatingContextPos?.tabId || menuTabId;
  const activeMenuTab = activeMenuTabId ? tabMap.get(activeMenuTabId) || null : null;
  const activeMenuSlotIdx = activeMenuTab
    ? (derived.splitTabIds.indexOf(activeMenuTab.id) as -1 | 0 | 1 | 2)
    : -1;

  const otherOpenTabsForSwitch = useMemo(() => {
    if (!activeMenuTab) return [];
    return studyTabs.filter((t) => t.id !== activeMenuTab.id);
  }, [activeMenuTab, studyTabs]);

  const paneMenuItems: CanvasContextMenuItem[] = useMemo(() => {
    if (!activeMenuTab) return [];
    const list: CanvasContextMenuItem[] = [];

    if (derived.splitTabIds.length >= 2) {
      list.push({
        id: 'full-screen-option-a',
        label:
          derived.soloFullTabId === activeMenuTab.id
            ? 'Exit Full Screen (Back to Split)'
            : 'Full Screen (Keep Split Layout)',
        icon:
          derived.soloFullTabId === activeMenuTab.id ? (
            <Minimize2 className="w-3.5 h-3.5 text-[var(--theme-accent)]" />
          ) : (
            <Maximize2 className="w-3.5 h-3.5 text-[var(--theme-accent)]" />
          ),
        onSelect: () => {
          if (derived.soloFullTabId === activeMenuTab.id) {
            exitSoloFullScreen();
          } else {
            enterSoloFullScreen(activeMenuTab.id);
          }
        },
      });
    }

    list.push({
      id: 'move-floating',
      label: 'Floating Window',
      icon: <AppWindow className="w-3.5 h-3.5 text-sky-500" />,
      onSelect: () => moveTabBetweenSplitAndFloat(activeMenuTab.id, 'floating'),
    });

    list.push({
      id: 'park-bottom-dock',
      label: 'Park in Bottom Dock',
      icon: <PanelBottom className="w-3.5 h-3.5 text-indigo-500" />,
      onSelect: () => parkCanvasTabToDock(activeMenuTab.id),
    });

    const isMenuTabLocked = lockedTabSet.has(activeMenuTab.id);
    list.push({
      id: 'toggle-keep-awake-lock',
      label: isMenuTabLocked ? 'Unlock (Allow Smart Auto-Sleep)' : 'Lock Awake (Keep in Memory)',
      icon: isMenuTabLocked ? (
        <Lock className="w-3.5 h-3.5 text-amber-500" />
      ) : (
        <LockOpen className="w-3.5 h-3.5 text-[var(--theme-text-muted)]" />
      ),
      checked: isMenuTabLocked,
      onSelect: () => toggleCanvasTabLock(activeMenuTab.id),
    });

    if (derived.mode === 'split-2' && activeMenuSlotIdx >= 0) {
      list.push({
        id: 'toggle-virtual-2',
        label: derived.twoSplitVirtualActive ? 'Shrink (Side-by-Side Split)' : 'Expand Wide',
        icon: derived.twoSplitVirtualActive ? (
          <Shrink className="w-3.5 h-3.5 text-cyan-500" />
        ) : (
          <Expand className="w-3.5 h-3.5 text-cyan-500" />
        ),
        onSelect: () => {
          focusOpenCanvasSlot(activeMenuSlotIdx === 1 ? 1 : 0);
          toggleTwoSplitVirtualSpace(!derived.twoSplitVirtualActive);
        },
      });
    }

    if (derived.mode === 'split-3' && activeMenuSlotIdx >= 0 && activeMenuSlotIdx < 2) {
      const isExpandedSlot = derived.split3Focus === `expand-${activeMenuSlotIdx}`;
      list.push({
        id: 'toggle-expand-3',
        label: isExpandedSlot ? 'Shrink (Back to Top Pair)' : 'Expand Window Completely',
        icon: isExpandedSlot ? (
          <Shrink className="w-3.5 h-3.5 text-cyan-500" />
        ) : (
          <Expand className="w-3.5 h-3.5 text-cyan-500" />
        ),
        onSelect: () =>
          setOpenCanvasSplit3Focus(
            isExpandedSlot ? 'top-pair' : (`expand-${activeMenuSlotIdx}` as Split3FocusMode)
          ),
      });
    }

    if (derived.splitTabIds.length >= 2) {
      list.push({
        id: 'switch-sides',
        label: 'Switch Sides (Left ↔ Right)',
        icon: <ArrowLeftRight className="w-3.5 h-3.5 text-emerald-500" />,
        onSelect: () => switchOpenCanvasSides('horizontal'),
      });
    }

    if (derived.mode === 'split-3' && activeMenuSlotIdx >= 0 && activeMenuSlotIdx < 2) {
      list.push({
        id: 'swap-bottom',
        label: 'Swap with Bottom Window',
        icon: <ArrowUpDown className="w-3.5 h-3.5 text-violet-500" />,
        onSelect: () => {
          focusOpenCanvasSlot(activeMenuSlotIdx as 0 | 1);
          switchOpenCanvasSides('vertical');
        },
      });
    }

    if (activeMenuSlotIdx >= 0) {
      list.push({
        id: 'switch-app-slot',
        label: 'Switch Item in This Slot',
        icon: <Sparkles className="w-3.5 h-3.5 text-amber-500" />,
        children: [
          ...otherOpenTabsForSwitch.map((ot) => ({
            id: `switch-to-${ot.id}`,
            label: ot.title,
            icon: iconForKind(ot.kind),
            onSelect: () => switchOpenCanvasSlotTab(activeMenuSlotIdx as 0 | 1 | 2, ot.id),
          })),
          ...(otherOpenTabsForSwitch.length > 0 ? [{ id: 'sep-sw', type: 'separator' as const }] : []),
          {
            id: 'switch-open-launchpad',
            label: 'Browse All Materials...',
            icon: <Plus className="w-3.5 h-3.5 text-[var(--theme-accent)]" />,
            onSelect: () => onOpenLaunchpad?.(),
          },
        ],
      });
    }

    if (onSaveStudyGroup && derived.splitTabIds.length >= 2) {
      list.push({
        id: 'save-study-group',
        label: 'Save Current Split Group...',
        icon: <BookmarkPlus className="w-3.5 h-3.5 text-indigo-500" />,
        onSelect: onSaveStudyGroup,
      });
    }

    if (onOpenSyncForTab) {
      list.push(
        { id: 'sep-sync', type: 'separator' },
        {
          id: 'link-sync',
          label: 'Material Sync & Links...',
          icon: <Link2 className="w-3.5 h-3.5 text-cyan-500" />,
          onSelect: () => onOpenSyncForTab(activeMenuTab.id),
        }
      );
    }

    list.push(
      { id: 'sep-idle', type: 'separator' },
      {
        id: 'hide-to-idle-pane',
        label: 'Close from Screen (Keep Idle Tab)',
        icon: <X className="w-3.5 h-3.5 text-rose-500" />,
        onSelect: () => hideCanvasTabToIdle(activeMenuTab.id),
      }
    );

    return list;
  }, [
    activeMenuSlotIdx,
    activeMenuTab,
    derived.mode,
    derived.soloFullTabId,
    derived.split3Focus,
    derived.splitTabIds.length,
    derived.twoSplitVirtualActive,
    enterSoloFullScreen,
    exitSoloFullScreen,
    focusOpenCanvasSlot,
    hideCanvasTabToIdle,
    lockedTabSet,
    moveTabBetweenSplitAndFloat,
    onOpenLaunchpad,
    onOpenSyncForTab,
    onSaveStudyGroup,
    otherOpenTabsForSwitch,
    parkCanvasTabToDock,
    setOpenCanvasSplit3Focus,
    switchOpenCanvasSides,
    switchOpenCanvasSlotTab,
    toggleCanvasTabLock,
    toggleTwoSplitVirtualSpace,
  ]);

  const dividerMenuItems: CanvasContextMenuItem[] = useMemo(() => {
    const list: CanvasContextMenuItem[] = [
      {
        id: 'div-swap-h',
        label: 'Switch Sides (Left ↔ Right)',
        icon: <ArrowLeftRight className="w-3.5 h-3.5 text-[var(--theme-accent)]" />,
        onSelect: () => switchOpenCanvasSides('horizontal'),
      },
    ];
    if (derived.mode === 'split-3') {
      list.push({
        id: 'div-swap-v',
        label: 'Swap Focused Top ↔ Bottom',
        icon: <ArrowUpDown className="w-3.5 h-3.5 text-violet-500" />,
        onSelect: () => switchOpenCanvasSides('vertical'),
      });
    }
    if (derived.mode === 'split-2') {
      list.push({
        id: 'div-reset-50',
        label: 'Balanced 50 / 50 Split',
        icon: <Columns2 className="w-3.5 h-3.5 text-emerald-500" />,
        onSelect: () => setOpenCanvasSplitRatio(50, { allowAutoVirtual: false }),
      });
      list.push({
        id: 'div-expand',
        label: 'Expanded Virtual Space',
        icon: <Expand className="w-3.5 h-3.5 text-cyan-500" />,
        onSelect: () => toggleTwoSplitVirtualSpace(true),
      });
    }
    if (onSaveStudyGroup) {
      list.push(
        { id: 'div-sep', type: 'separator' },
        {
          id: 'div-save-group',
          label: 'Save as Study Group...',
          icon: <BookmarkPlus className="w-3.5 h-3.5 text-indigo-500" />,
          onSelect: onSaveStudyGroup,
        }
      );
    }
    return list;
  }, [
    derived.mode,
    onSaveStudyGroup,
    setOpenCanvasSplitRatio,
    switchOpenCanvasSides,
    toggleTwoSplitVirtualSpace,
  ]);

  const renderCenterVerticalDivider = (
    containerRef: React.RefObject<HTMLDivElement | null>,
    _allowAutoVirtual: boolean,
    testId: string
  ) => {
    const atLimit =
      isDividerDragging &&
      (dividerFeedback?.edgeState === 'limit-min' || dividerFeedback?.edgeState === 'limit-max');
    return (
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Drag to resize split panes"
        data-testid={testId}
        onPointerDown={(e) => startSplitDividerDrag(containerRef.current, e, 'horizontal')}
        className="w-3.5 shrink-0 flex items-center justify-center cursor-col-resize touch-none relative group select-none"
        title="Drag left or right to resize Screen 1 & Screen 2 (25:75 to 75:25; drag further to auto-expand)"
      >
        <div
          className={`w-1 h-16 rounded-full transition-colors ${
            atLimit
              ? 'bg-amber-500 ring-2 ring-amber-400/35'
              : isDividerDragging
                ? 'bg-[var(--theme-accent)]'
                : 'bg-[var(--theme-border-strong)] group-hover:bg-[var(--theme-accent)]'
          }`}
        />
        <button
          ref={dividerBtnRef}
          type="button"
          aria-label="Split divider options"
          data-testid={`${testId}-menu-btn`}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setDividerMenuOpen((v) => !v);
            }
          }}
          title="Tap for divider menu · Drag left/right to resize split ratio"
          className={`w-4 h-7 rounded-full border flex items-center justify-center shadow-xs cursor-col-resize touch-none ${
            atLimit
              ? 'border-amber-500 bg-amber-500/15 text-amber-600 dark:text-amber-300'
              : 'border-[var(--theme-border-strong)] bg-[var(--theme-bg-surface)] text-[var(--theme-text-muted)] hover:text-[var(--theme-accent)] hover:border-[var(--theme-accent)]'
          }`}
        >
          <ArrowLeftRight className="w-2.5 h-2.5" />
        </button>
      </div>
    );
  };

  const renderCenterHorizontalDivider = (
    containerRef: React.RefObject<HTMLDivElement | null>,
    testId: string
  ) => {
    const atLimit =
      isDividerDragging &&
      (dividerFeedback?.edgeState === 'limit-min' || dividerFeedback?.edgeState === 'limit-max');
    return (
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label="Drag up or down to resize top and bottom split panes"
        data-testid={testId}
        onPointerDown={(e) => startSplitDividerDrag(containerRef.current, e, 'vertical')}
        className="h-3.5 w-full shrink-0 flex items-center justify-center cursor-row-resize touch-none relative group select-none"
        title="Drag up or down to resize Top (Screen 1) & Bottom (Screen 2) (25:75 to 75:25; drag further to auto-expand)"
      >
        <div
          className={`h-1 w-20 rounded-full transition-colors ${
            atLimit
              ? 'bg-amber-500 ring-2 ring-amber-400/35'
              : isDividerDragging
                ? 'bg-[var(--theme-accent)]'
                : 'bg-[var(--theme-border-strong)] group-hover:bg-[var(--theme-accent)]'
          }`}
        />
        <button
          ref={dividerBtnRef}
          type="button"
          aria-label="Top-bottom split divider options"
          data-testid={`${testId}-menu-btn`}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setDividerMenuOpen((v) => !v);
            }
          }}
          title="Tap for divider menu · Drag up/down to resize top-bottom split ratio"
          className={`absolute h-4 w-7 rounded-full border flex items-center justify-center shadow-xs cursor-row-resize touch-none ${
            atLimit
              ? 'border-amber-500 bg-amber-500/15 text-amber-600 dark:text-amber-300'
              : 'border-[var(--theme-border-strong)] bg-[var(--theme-bg-surface)] text-[var(--theme-text-muted)] hover:text-[var(--theme-accent)] hover:border-[var(--theme-accent)]'
          }`}
        >
          <ArrowUpDown className="w-2.5 h-2.5" />
        </button>
      </div>
    );
  };

  // Check Option A Temporary Solo Full-Screen Mode
  const soloTab = derived.soloFullTabId ? tabMap.get(derived.soloFullTabId) || null : null;
  const soloSlotIdx = soloTab
    ? (derived.splitTabIds.indexOf(soloTab.id) as -1 | 0 | 1 | 2)
    : -1;

  return (
    <div
      ref={stageWrapRef}
      data-testid="canvas-fluid-stage"
      data-open-canvas-mode={derived.mode}
      data-open-canvas-split3-focus={derived.split3Focus}
      data-open-canvas-live-full={derived.liveFullView ? 'true' : 'false'}
      data-open-canvas-solo-full={derived.soloFullTabId ? 'true' : 'false'}
      onTouchStart={handleStageTouchStart}
      onTouchMove={handleStageTouchMove}
      onTouchEnd={handleStageTouchEnd}
      className="flex-1 min-w-0 min-h-0 flex flex-col relative overflow-hidden p-1.5 sm:p-2 gap-1.5"
    >
      {/* 0 SPLITS: Serene Empty State (when Launchpad is dismissed) */}
      {derived.mode === 'empty' && (
        <div
          data-testid="open-canvas-empty-stage"
          className="flex-1 rounded-2xl border border-dashed border-[var(--theme-border-strong)] bg-[var(--theme-bg-surface)]/70 flex flex-col items-center justify-center p-6 text-center gap-4"
        >
          <div className="w-12 h-12 rounded-2xl bg-[var(--theme-accent)]/12 border border-[var(--theme-accent)]/25 flex items-center justify-center">
            <Layers className="w-6 h-6 text-[var(--theme-accent)]" />
          </div>
          <div className="space-y-1.5 max-w-md">
            <h2 className="font-display text-base font-bold text-[var(--theme-text-primary)]">
              {canvasWorkspace.tabs.some((t) => t.kind !== 'launchpad')
                ? 'No Split Screen Active'
                : 'Open Canvas Ready'}
            </h2>
            <p className="text-xs text-[var(--theme-text-muted)] leading-relaxed">
              {canvasWorkspace.tabs.some((t) => t.kind !== 'launchpad')
                ? 'Your open tabs remain ready in the Top Bar, Bottom Dock, or Floating layer — tap any tab to bring it into Split View.'
                : 'Open 1 item for Focus View, 2 for resizable or Expanded Virtual Split, and up to 3 with off-screen bottom gliding — plus unlimited Floating Windows.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            {onOpenLaunchpad && (
              <button
                type="button"
                data-testid="open-canvas-empty-launchpad-btn"
                onClick={onOpenLaunchpad}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--theme-accent)] text-white text-xs font-semibold shadow-sm cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Open App Manager
              </button>
            )}
            {onOpenOverview && (
              <button
                type="button"
                data-testid="open-canvas-empty-overview-btn"
                onClick={onOpenOverview}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-xs font-semibold hover:border-[var(--theme-accent)] cursor-pointer"
              >
                Overview (Alt+O)
              </button>
            )}
          </div>
        </div>
      )}

      {/* OPTION A NON-DESTRUCTIVE SOLO FULL SCREEN (Preserves underlying 2/3 split untouched) */}
      {soloTab && soloSlotIdx >= 0 && (
        <div
          data-testid="open-canvas-solo-fullscreen"
          className="flex-1 min-h-0 flex flex-col gap-1.5"
        >
          <div className="h-9 px-3 rounded-xl border border-[var(--theme-accent)]/35 bg-[var(--theme-bg-surface)] flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 min-w-0 text-xs">
              <span className="font-bold text-[var(--theme-accent)] shrink-0">Full Screen</span>
              <span className="text-[var(--theme-text-muted)] truncate">
                {soloTab.title} · Split layout ({derived.splitTabIds.length} windows) preserved
              </span>
            </div>
            <button
              type="button"
              data-testid="exit-solo-fullscreen-btn"
              onClick={exitSoloFullScreen}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--theme-accent)] text-white text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
            >
              <Shrink className="w-3.5 h-3.5" /> Exit Full Screen
            </button>
          </div>
          <div className="flex-1 min-h-0 flex">
            {renderSplitPaneShell(soloTab.id, soloSlotIdx as 0 | 1 | 2, { allowExpandAction: false })}
          </div>
        </div>
      )}

      {/* 4-FINGER LIVE FULL-VIEW MODE (Zoomed out showing all 2 or 3 real windows together, ZERO overlap) */}
      {!soloTab && derived.liveFullView && derived.splitTabIds.length >= 2 && (
        <div
          data-testid="open-canvas-live-full-view"
          className="flex-1 min-h-0 flex flex-col gap-1.5"
        >
          <div className="h-9 px-3 rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-bg-surface)] flex items-center justify-between gap-2 shrink-0">
            <span className="text-xs font-semibold text-[var(--theme-text-primary)] truncate">
              Full-View Mode · {derived.splitTabIds.length} live windows visible together
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                data-testid="live-full-switch-sides-btn"
                onClick={() => switchOpenCanvasSides('horizontal')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-[11px] font-semibold cursor-pointer whitespace-nowrap"
              >
                <ArrowLeftRight className="w-3 h-3 text-[var(--theme-accent)]" /> Switch Sides
              </button>
              {onSaveStudyGroup && (
                <button
                  type="button"
                  data-testid="live-full-save-group-btn"
                  onClick={onSaveStudyGroup}
                  className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                >
                  <BookmarkPlus className="w-3 h-3 text-indigo-500" /> Save Group
                </button>
              )}
              <button
                type="button"
                data-testid="exit-live-full-view-btn"
                onClick={() => toggleLiveFullView(false)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--theme-accent)] text-white text-[11px] font-semibold cursor-pointer whitespace-nowrap"
              >
                <Expand className="w-3 h-3" /> Exit Full-View
              </button>
            </div>
          </div>

          {derived.splitTabIds.length === 2 ? (
            <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-2 gap-2">
              {renderSplitPaneShell(derived.splitTabIds[0], 0)}
              {renderSplitPaneShell(derived.splitTabIds[1], 1)}
            </div>
          ) : (
            <div className="flex-1 min-h-0 flex flex-col gap-2">
              <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-2 gap-2">
                {renderSplitPaneShell(derived.splitTabIds[0], 0)}
                {renderSplitPaneShell(derived.splitTabIds[1], 1)}
              </div>
              <div className="flex-1 min-h-0 flex">
                {renderSplitPaneShell(derived.splitTabIds[2], 2)}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 1 SPLIT: Auto Focus View */}
      {!soloTab && !derived.liveFullView && derived.mode === 'focus' && derived.splitTabIds[0] && (
        <div className="flex-1 min-h-0 flex">
          {renderSplitPaneShell(derived.splitTabIds[0], 0)}
        </div>
      )}

      {/* 2 SPLITS: Balanced Drag-Divider Split (Side-by-Side OR Top-Bottom) OR Non-Overlapping Expanded Virtual Peek */}
      {!soloTab && !derived.liveFullView && derived.mode === 'split-2' && derived.splitTabIds.length === 2 && (
        derived.twoSplitVirtualActive ? (
          derived.narrowStackedSplit ? (
            <div
              data-testid="open-canvas-virtual-2-stage"
              data-virtual-orientation="stacked"
              className="flex-1 min-h-0 flex flex-col gap-1.5 overflow-hidden"
            >
              {derived.focusTopSlot === 0 ? (
                <>
                  <div className="flex-1 min-h-0 w-full flex">
                    {renderSplitPaneShell(derived.splitTabIds[0], 0)}
                  </div>
                  <div className="h-11 shrink-0 flex">
                    {renderHorizontalPeekBar(
                      derived.splitTabIds[1],
                      1,
                      'up',
                      () => focusOpenCanvasSlot(1),
                      'open-canvas-peek-edge-1'
                    )}
                  </div>
                </>
              ) : (
                <>
                  <div className="h-11 shrink-0 flex">
                    {renderHorizontalPeekBar(
                      derived.splitTabIds[0],
                      0,
                      'down',
                      () => focusOpenCanvasSlot(0),
                      'open-canvas-peek-edge-0'
                    )}
                  </div>
                  <div className="flex-1 min-h-0 w-full flex">
                    {renderSplitPaneShell(derived.splitTabIds[1], 1)}
                  </div>
                </>
              )}
            </div>
          ) : (
            <div
              data-testid="open-canvas-virtual-2-stage"
              data-virtual-orientation="horizontal"
              className="flex-1 min-h-0 flex items-stretch gap-1.5 overflow-hidden"
            >
              {derived.focusTopSlot === 0 ? (
                <>
                  <div className="flex-1 min-w-0 h-full flex">
                    {renderSplitPaneShell(derived.splitTabIds[0], 0)}
                  </div>
                  {renderVerticalSidePeekStrip(derived.splitTabIds[1], 1, 'right', () =>
                    focusOpenCanvasSlot(1)
                  )}
                </>
              ) : (
                <>
                  {renderVerticalSidePeekStrip(derived.splitTabIds[0], 0, 'left', () =>
                    focusOpenCanvasSlot(0)
                  )}
                  <div className="flex-1 min-w-0 h-full flex">
                    {renderSplitPaneShell(derived.splitTabIds[1], 1)}
                  </div>
                </>
              )}
            </div>
          )
        ) : derived.narrowStackedSplit ? (
          <div
            ref={split2ContainerRef}
            data-testid="open-canvas-stacked-2-stage"
            className="flex-1 min-h-0 flex flex-col relative overflow-hidden"
          >
            <div
              style={{
                flex: `0 0 calc(${derived.splitRatio2}% - 7px)`,
                height: `calc(${derived.splitRatio2}% - 7px)`,
              }}
              className="w-full min-h-0 overflow-hidden flex"
            >
              {renderSplitPaneShell(derived.splitTabIds[0], 0)}
            </div>

            {renderCenterHorizontalDivider(split2ContainerRef, 'open-canvas-divider-2-stacked')}

            <div className="w-full min-h-0 overflow-hidden flex flex-1">
              {renderSplitPaneShell(derived.splitTabIds[1], 1)}
            </div>
          </div>
        ) : (
          <div
            ref={split2ContainerRef}
            data-testid="open-canvas-balanced-2-stage"
            className="flex-1 min-h-0 flex items-stretch relative overflow-hidden"
          >
            <div
              style={{
                flex: `0 0 calc(${derived.splitRatio2}% - 7px)`,
                width: `calc(${derived.splitRatio2}% - 7px)`,
              }}
              className="h-full min-w-0 overflow-hidden flex"
            >
              {renderSplitPaneShell(derived.splitTabIds[0], 0)}
            </div>

            {renderCenterVerticalDivider(split2ContainerRef, true, 'open-canvas-divider-2')}

            <div className="h-full min-w-0 overflow-hidden flex flex-1">
              {renderSplitPaneShell(derived.splitTabIds[1], 1)}
            </div>
          </div>
        )
      )}

      {/* 3 SPLITS (STRICT MAX): 2D Off-Screen Peek Architecture (Bottom Off-Screen by Default, Zero Overlap) */}
      {!soloTab &&
        !derived.liveFullView &&
        derived.mode === 'split-3' &&
        derived.splitTabIds.length === MAX_OPEN_CANVAS_SPLITS && (
          <div
            data-testid="open-canvas-split-3-stage"
            className="flex-1 min-h-0 flex flex-col gap-1.5 overflow-hidden"
          >
            {/* MODE 1 (DEFAULT): Top Pair (Slots 0 & 1 side-by-side ~91% height) + Slot 2 Off-Screen at Bottom (44px peek) */}
            {derived.split3Focus === 'top-pair' && (
              <>
                <div
                  ref={topRowPairRef}
                  className="flex-1 min-h-0 flex items-stretch overflow-hidden"
                >
                  <div
                    style={{
                      flex: `0 0 calc(${derived.splitRatio2}% - 7px)`,
                      width: `calc(${derived.splitRatio2}% - 7px)`,
                    }}
                    className="h-full min-w-0 overflow-hidden flex"
                  >
                    {renderSplitPaneShell(derived.splitTabIds[0], 0)}
                  </div>
                  {renderCenterVerticalDivider(topRowPairRef, false, 'open-canvas-divider-3-top')}
                  <div className="h-full min-w-0 overflow-hidden flex flex-1">
                    {renderSplitPaneShell(derived.splitTabIds[1], 1)}
                  </div>
                </div>

                {/* Off-screen Bottom Window Peek Strip (Non-overlapping 44px flex child) */}
                <div className="h-11 shrink-0 flex">
                  {renderHorizontalPeekBar(
                    derived.splitTabIds[2],
                    2,
                    'up',
                    () => setOpenCanvasSplit3Focus('bottom'),
                    'open-canvas-bottom-peek'
                  )}
                </div>
              </>
            )}

            {/* MODE 2: Bottom Window Glides UP (~91% height) + Top Pair tucked off-screen at Top (44px dual peek) */}
            {derived.split3Focus === 'bottom' && (
              <>
                <div className="h-11 shrink-0 flex items-stretch gap-1.5">
                  {renderHorizontalPeekBar(
                    derived.splitTabIds[0],
                    0,
                    'down',
                    () => {
                      focusOpenCanvasSlot(0);
                      setOpenCanvasSplit3Focus('top-pair');
                    },
                    'open-canvas-top-peek-0'
                  )}
                  {renderHorizontalPeekBar(
                    derived.splitTabIds[1],
                    1,
                    'down',
                    () => {
                      focusOpenCanvasSlot(1);
                      setOpenCanvasSplit3Focus('top-pair');
                    },
                    'open-canvas-top-peek-1'
                  )}
                </div>

                <div className="flex-1 min-h-0 flex">
                  {renderSplitPaneShell(derived.splitTabIds[2], 2)}
                </div>
              </>
            )}

            {/* MODE 3A: Slot 0 Wide Expanded + Slot 1 Side Peek + Slot 2 Bottom Peek (Pull-down "Release to expand") */}
            {derived.split3Focus === 'expand-0' && (
              <>
                <div className="flex-1 min-h-0 flex items-stretch gap-1.5 overflow-hidden">
                  <div className="flex-1 min-w-0 h-full flex">
                    {renderSplitPaneShell(derived.splitTabIds[0], 0)}
                  </div>
                  {renderVerticalSidePeekStrip(derived.splitTabIds[1], 1, 'right', () =>
                    setOpenCanvasSplit3Focus('expand-1')
                  )}
                </div>
                <div className="h-11 shrink-0 flex">
                  {renderHorizontalPeekBar(
                    derived.splitTabIds[2],
                    2,
                    'up',
                    () => setOpenCanvasSplit3Focus('expand-2'),
                    'open-canvas-bottom-peek'
                  )}
                </div>
              </>
            )}

            {/* MODE 3B: Slot 1 Wide Expanded + Slot 0 Side Peek + Slot 2 Bottom Peek */}
            {derived.split3Focus === 'expand-1' && (
              <>
                <div className="flex-1 min-h-0 flex items-stretch gap-1.5 overflow-hidden">
                  {renderVerticalSidePeekStrip(derived.splitTabIds[0], 0, 'left', () =>
                    setOpenCanvasSplit3Focus('expand-0')
                  )}
                  <div className="flex-1 min-w-0 h-full flex">
                    {renderSplitPaneShell(derived.splitTabIds[1], 1)}
                  </div>
                </div>
                <div className="h-11 shrink-0 flex">
                  {renderHorizontalPeekBar(
                    derived.splitTabIds[2],
                    2,
                    'up',
                    () => setOpenCanvasSplit3Focus('expand-2'),
                    'open-canvas-bottom-peek'
                  )}
                </div>
              </>
            )}

            {/* MODE 3C: Slot 2 Wide Expanded + Top Pair Tucked Off-Screen */}
            {derived.split3Focus === 'expand-2' && (
              <>
                <div className="h-11 shrink-0 flex items-stretch gap-1.5">
                  {renderHorizontalPeekBar(
                    derived.splitTabIds[0],
                    0,
                    'down',
                    () => setOpenCanvasSplit3Focus('expand-0'),
                    'open-canvas-top-peek-0'
                  )}
                  {renderHorizontalPeekBar(
                    derived.splitTabIds[1],
                    1,
                    'down',
                    () => setOpenCanvasSplit3Focus('expand-1'),
                    'open-canvas-top-peek-1'
                  )}
                </div>
                <div className="flex-1 min-h-0 flex">
                  {renderSplitPaneShell(derived.splitTabIds[2], 2)}
                </div>
              </>
            )}
          </div>
        )}

      {/* Drag-and-Drop Overlay Targets (when dragging Chrome tab, pane header, edge icon, or Study card) */}
      {isDragOverActive && (
        <div
          data-testid="open-canvas-drop-overlay"
          className="absolute inset-2 z-40 rounded-2xl bg-slate-950/25 backdrop-blur-[2px] p-3 grid grid-cols-12 grid-rows-12 gap-2.5"
        >
          {derived.splitTabIds.length >= 3 ? (
            <>
              <div
                data-testid="drop-zone-slot-0"
                onDragOver={(e) => {
                  e.preventDefault();
                  setHoverDropZone('slot-0');
                }}
                onDragLeave={() => setHoverDropZone(null)}
                onDrop={(e) => executeStageDrop('slot-0', e)}
                className={`col-span-6 row-span-6 rounded-2xl border-2 border-dashed flex flex-col items-center justify-center gap-1 text-xs font-bold transition-all ${
                  hoverDropZone === 'slot-0'
                    ? 'border-[var(--theme-accent)] bg-indigo-600/35 text-white scale-[1.01]'
                    : 'border-white/40 bg-slate-900/70 text-slate-100'
                }`}
              >
                <Columns2 className="w-5 h-5" />
                <span>Release to replace Top-Left (Slot 1)</span>
                <span className="text-[10px] font-normal opacity-80">Moves current to Floating</span>
              </div>

              <div
                data-testid="drop-zone-slot-1"
                onDragOver={(e) => {
                  e.preventDefault();
                  setHoverDropZone('slot-1');
                }}
                onDragLeave={() => setHoverDropZone(null)}
                onDrop={(e) => executeStageDrop('slot-1', e)}
                className={`col-span-6 row-span-6 rounded-2xl border-2 border-dashed flex flex-col items-center justify-center gap-1 text-xs font-bold transition-all ${
                  hoverDropZone === 'slot-1'
                    ? 'border-[var(--theme-accent)] bg-indigo-600/35 text-white scale-[1.01]'
                    : 'border-white/40 bg-slate-900/70 text-slate-100'
                }`}
              >
                <Columns2 className="w-5 h-5" />
                <span>Release to replace Top-Right (Slot 2)</span>
                <span className="text-[10px] font-normal opacity-80">Moves current to Floating</span>
              </div>

              <div
                data-testid="drop-zone-slot-2"
                onDragOver={(e) => {
                  e.preventDefault();
                  setHoverDropZone('slot-2');
                }}
                onDragLeave={() => setHoverDropZone(null)}
                onDrop={(e) => executeStageDrop('slot-2', e)}
                className={`col-span-7 row-span-6 rounded-2xl border-2 border-dashed flex flex-col items-center justify-center gap-1 text-xs font-bold transition-all ${
                  hoverDropZone === 'slot-2'
                    ? 'border-[var(--theme-accent)] bg-indigo-600/35 text-white scale-[1.01]'
                    : 'border-white/40 bg-slate-900/70 text-slate-100'
                }`}
              >
                <ArrowDown className="w-5 h-5" />
                <span>Release to replace Bottom Peek (Slot 3)</span>
                <span className="text-[10px] font-normal opacity-80">Moves current to Floating</span>
              </div>

              <div
                data-testid="drop-zone-floating"
                onDragOver={(e) => {
                  e.preventDefault();
                  setHoverDropZone('floating');
                }}
                onDragLeave={() => setHoverDropZone(null)}
                onDrop={(e) => executeStageDrop('floating', e)}
                className={`col-span-5 row-span-6 rounded-2xl border-2 border-dashed flex flex-col items-center justify-center gap-1 text-xs font-bold transition-all ${
                  hoverDropZone === 'floating'
                    ? 'border-sky-400 bg-sky-600/35 text-white scale-[1.01]'
                    : 'border-white/40 bg-slate-900/70 text-slate-100'
                }`}
              >
                <AppWindow className="w-5 h-5" />
                <span>Open Floating Window</span>
                <span className="text-[10px] font-normal opacity-80">Keep all 3 splits intact</span>
              </div>
            </>
          ) : (
            <>
              <div
                data-testid="drop-zone-left"
                onDragOver={(e) => {
                  e.preventDefault();
                  setHoverDropZone('left');
                }}
                onDragLeave={() => setHoverDropZone(null)}
                onDrop={(e) => executeStageDrop('left', e)}
                className={`col-span-6 row-span-8 rounded-2xl border-2 border-dashed flex flex-col items-center justify-center gap-1 text-xs font-bold transition-all ${
                  hoverDropZone === 'left'
                    ? 'border-[var(--theme-accent)] bg-indigo-600/35 text-white scale-[1.01]'
                    : 'border-white/40 bg-slate-900/70 text-slate-100'
                }`}
              >
                <ArrowLeft className="w-5 h-5" />
                <span>{derived.splitTabIds.length === 0 ? 'Open on Stage' : 'Release to Split Left'}</span>
              </div>

              <div
                data-testid="drop-zone-right"
                onDragOver={(e) => {
                  e.preventDefault();
                  setHoverDropZone('right');
                }}
                onDragLeave={() => setHoverDropZone(null)}
                onDrop={(e) => executeStageDrop('right', e)}
                className={`col-span-6 row-span-8 rounded-2xl border-2 border-dashed flex flex-col items-center justify-center gap-1 text-xs font-bold transition-all ${
                  hoverDropZone === 'right'
                    ? 'border-[var(--theme-accent)] bg-indigo-600/35 text-white scale-[1.01]'
                    : 'border-white/40 bg-slate-900/70 text-slate-100'
                }`}
              >
                <ArrowRight className="w-5 h-5" />
                <span>Release to Split Right</span>
              </div>

              {derived.maxSplitSlots === 3 ? (
                <div
                  data-testid="drop-zone-bottom"
                  onDragOver={(e) => {
                    e.preventDefault();
                    setHoverDropZone('bottom');
                  }}
                  onDragLeave={() => setHoverDropZone(null)}
                  onDrop={(e) => executeStageDrop('bottom', e)}
                  className={`col-span-7 row-span-4 rounded-2xl border-2 border-dashed flex items-center justify-center gap-2 text-xs font-bold transition-all ${
                    hoverDropZone === 'bottom'
                      ? 'border-emerald-400 bg-emerald-600/35 text-white scale-[1.01]'
                      : 'border-white/40 bg-slate-900/70 text-slate-100'
                  }`}
                >
                  <ArrowDown className="w-4 h-4" />
                  <span>Release to add (Off-Screen Bottom Peek S3)</span>
                </div>
              ) : (
                <div
                  data-testid="drop-zone-dock"
                  onDragOver={(e) => {
                    e.preventDefault();
                    setHoverDropZone('dock');
                  }}
                  onDragLeave={() => setHoverDropZone(null)}
                  onDrop={(e) => executeStageDrop('dock', e)}
                  className={`col-span-7 row-span-4 rounded-2xl border-2 border-dashed flex items-center justify-center gap-2 text-xs font-bold transition-all ${
                    hoverDropZone === 'dock'
                      ? 'border-indigo-400 bg-indigo-600/35 text-white scale-[1.01]'
                      : 'border-white/40 bg-slate-900/70 text-slate-100'
                  }`}
                >
                  <PanelBottom className="w-4 h-4" />
                  <span>Release to Park in Bottom Dock</span>
                </div>
              )}

              <div
                data-testid="drop-zone-floating"
                onDragOver={(e) => {
                  e.preventDefault();
                  setHoverDropZone('floating');
                }}
                onDragLeave={() => setHoverDropZone(null)}
                onDrop={(e) => executeStageDrop('floating', e)}
                className={`col-span-5 row-span-4 rounded-2xl border-2 border-dashed flex items-center justify-center gap-2 text-xs font-bold transition-all ${
                  hoverDropZone === 'floating'
                    ? 'border-sky-400 bg-sky-600/35 text-white scale-[1.01]'
                    : 'border-white/40 bg-slate-900/70 text-slate-100'
                }`}
              >
                <AppWindow className="w-4 h-4" />
                <span>Open Floating</span>
              </div>
            </>
          )}
        </div>
      )}

      {/* Live Slide-Down-to-Float Preview Representation + Gesture Cancellation Cue */}
      {slideToFloatPreview && (
        <div
          data-testid="slide-to-float-preview"
          aria-live="polite"
          className="fixed inset-0 z-[72] pointer-events-none"
        >
          {(() => {
            const stageRect = stageWrapRef.current?.getBoundingClientRect();
            const originLeft = stageRect ? stageRect.left : 0;
            const originTop = stageRect ? stageRect.top : 0;
            const previewW = Math.min(380, Math.max(250, Math.round(bounds.width * 0.42)));
            const previewH = Math.min(250, Math.max(170, Math.round(bounds.height * 0.38)));
            const left = Math.max(
              originLeft + 10,
              Math.min(originLeft + bounds.width - previewW - 10, originLeft + slideToFloatPreview.stageX - previewW / 2)
            );
            const top = Math.max(
              originTop + 12,
              Math.min(originTop + bounds.height - previewH - 12, originTop + slideToFloatPreview.stageY - 12)
            );
            return (
              <div
                style={{
                  left: `${Math.round(left)}px`,
                  top: `${Math.round(top)}px`,
                  width: `${previewW}px`,
                  height: `${previewH}px`,
                }}
                className={`fixed rounded-2xl border-2 shadow-2xl backdrop-blur-md flex flex-col overflow-hidden transition-[border-color,background-color,transform] duration-100 ${
                  slideToFloatPreview.readyToFloat
                    ? 'border-sky-500 bg-white/95 dark:bg-slate-900/95 scale-100 ring-4 ring-sky-500/20'
                    : 'border-amber-400/80 bg-white/85 dark:bg-slate-900/85 scale-95 opacity-90'
                }`}
              >
                <div className="h-8 px-3 border-b border-slate-200 dark:border-slate-700 bg-slate-100/90 dark:bg-slate-800/90 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    {iconForKind(slideToFloatPreview.tab.kind)}
                    <span className="text-xs font-semibold truncate text-slate-900 dark:text-slate-100">
                      {slideToFloatPreview.tab.title}
                    </span>
                  </div>
                  <MoreHorizontal className="w-3.5 h-3.5 text-slate-400" />
                  <div className="flex justify-end">
                    <AppWindow className="w-3.5 h-3.5 text-sky-500" />
                  </div>
                </div>
                <div className="flex-1 flex flex-col items-center justify-center gap-2 p-4 text-center">
                  <div
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border ${
                      slideToFloatPreview.readyToFloat
                        ? 'bg-sky-500/15 border-sky-500/40 text-sky-700 dark:text-sky-300'
                        : 'bg-amber-500/10 border-amber-400/40 text-amber-700 dark:text-amber-300'
                    }`}
                  >
                    {slideToFloatPreview.readyToFloat
                      ? 'Release to open Floating Window'
                      : 'Slide up to Cancel · Pull down to Float'}
                  </div>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    {slideToFloatPreview.readyToFloat
                      ? 'Slide back up toward the header to cancel'
                      : 'Drag slightly further down to detach'}
                  </span>
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {/* Pane Header ••• / Right-Click Action Menu */}
      <CanvasContextMenu
        open={Boolean(activeMenuTab)}
        anchorEl={menuTabId ? menuBtnRefs.current[menuTabId] || null : null}
        anchorPoint={floatingContextPos ? { x: floatingContextPos.x, y: floatingContextPos.y } : null}
        onClose={() => {
          setMenuTabId(null);
          setFloatingContextPos(null);
        }}
        items={paneMenuItems}
        width={260}
        testId={activeMenuTab ? `open-canvas-pane-menu-${activeMenuTab.id}` : undefined}
        ariaLabel="Split window placement options"
      />

      {/* Split Divider Action Menu (Swap Sides, Save Group) */}
      <CanvasContextMenu
        open={dividerMenuOpen}
        anchorEl={dividerBtnRef.current}
        anchorPoint={null}
        onClose={() => setDividerMenuOpen(false)}
        items={dividerMenuItems}
        width={236}
        testId="open-canvas-divider-menu"
        ariaLabel="Split divider layout options"
      />

      {/* Full-Viewport Pointer Capture Shield + Limit/Overshoot Live Feedback during Split Ratio Drag */}
      {isDividerDragging && (
        <>
          <div
            data-testid="divider-drag-shield"
            className="fixed inset-0 z-[9990] cursor-col-resize select-none touch-none"
          />
          {dividerFeedback && (
            <div
              data-testid="split-ratio-drag-hud"
              aria-live="polite"
              className={`fixed top-16 left-1/2 -translate-x-1/2 z-[9995] pointer-events-none px-3.5 py-1.5 rounded-xl border shadow-xl backdrop-blur-md flex items-center gap-2 text-xs font-semibold transition-colors ${
                dividerFeedback.edgeState === 'limit-min' ||
                dividerFeedback.edgeState === 'limit-max'
                  ? 'bg-amber-500/95 border-amber-300 text-slate-950'
                  : 'bg-slate-900/92 border-slate-700 text-white'
              }`}
            >
              <span className="font-mono tabular-nums font-bold">
                {Math.round(dividerFeedback.ratio)}% : {Math.round(100 - dividerFeedback.ratio)}%
              </span>
              {dividerFeedback.edgeState === 'limit-min' && (
                <span>· 25:75 limit reached — drag further left to auto-expand</span>
              )}
              {dividerFeedback.edgeState === 'limit-max' && (
                <span>· 75:25 limit reached — drag further right to auto-expand</span>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
