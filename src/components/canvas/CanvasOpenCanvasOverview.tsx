import React, { useEffect, useMemo, useState } from 'react';
import {
  AppWindow,
  ArrowLeftRight,
  ArrowUpDown,
  BookmarkPlus,
  BookOpen,
  Columns2,
  Compass,
  Expand,
  EyeOff,
  FilePlus2,
  FileText,
  GitBranch,
  HardDrive,
  HelpCircle,
  Layers,
  LayoutGrid,
  ListChecks,
  Lock,
  Maximize2,
  Minimize2,
  PanelBottom,
  PanelLeft,
  PanelRight,
  PenTool,
  Pin,
  PinOff,
  Plus,
  Presentation,
  Redo2,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  Undo2,
  Unlock,
  Youtube,
  X,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { isNativeAndroid } from '../../lib/androidBridge';
import { MIN_CONTENT_DIMENSIONS } from '../../lib/canvasFluidEngine';
import { resolveVideoProgressKey } from '../../lib/canvasHelpers';
import { resolveCanvasStudySettings } from '../../lib/canvasSettingsEngine';
import type { WorkspaceBounds } from '../../lib/canvasWindowManager';
import {
  getDeviceMemorySnapshot,
  subscribeDeviceMemoryTelemetry,
  type DeviceMemorySnapshot,
} from '../../lib/deviceMemoryTelemetry';
import { computeTiledFloatingRects } from '../../lib/floatingWindowEngine';
import { deriveOpenCanvasStageState } from '../../lib/openCanvasEngine';
import {
  evaluateWindowLifecyclePlan,
  getWindowActivitySnapshot,
  subscribeWindowActivity,
  type WindowLifecycleTier,
} from '../../lib/windowLifecycleEngine';
import type { CanvasTab, CanvasTabKind, CanvasWindowPowerProfile } from '../../types/study';
import { notifyWebDriveSlotsLayoutMoved } from './webDriveSessionRegistry';
import { notifyVideoSlotsLayoutMoved } from './youtubeSessionRegistry';

type OverviewScope = 'all' | 'split' | 'floating' | 'docked';

function formatLifecycleLabel(tier: WindowLifecycleTier | undefined): string {
  switch (tier) {
    case 'foreground':
      return 'Active';
    case 'audio-exempt':
      return 'Playing';
    case 'user-locked':
      return 'Locked';
    case 'warm-cached':
      return 'Frozen';
    case 'cold-sleep':
      return 'Sleeping';
    default:
      return 'Active';
  }
}

function lifecycleToneClass(tier: WindowLifecycleTier | undefined, isLocked: boolean): string {
  if (isLocked || tier === 'user-locked') {
    return 'text-amber-600 dark:text-amber-400';
  }
  if (tier === 'audio-exempt' || tier === 'foreground') {
    return 'text-emerald-600 dark:text-emerald-400';
  }
  if (tier === 'cold-sleep') {
    return 'text-slate-400';
  }
  return 'text-[var(--theme-text-muted)]';
}

interface CanvasOpenCanvasOverviewProps {
  open: boolean;
  onClose: () => void;
  bounds: WorkspaceBounds;
}

function kindIcon(kind: CanvasTabKind) {
  if (kind === 'youtube') return <Youtube className="w-4 h-4 text-rose-500 shrink-0" />;
  if (kind === 'web') return <HardDrive className="w-4 h-4 text-sky-500 shrink-0" />;
  if (kind === 'doc') return <FileText className="w-4 h-4 text-amber-500 shrink-0" />;
  if (kind === 'a4') return <PenTool className="w-4 h-4 text-emerald-500 shrink-0" />;
  if (kind === 'spatial') return <Layers className="w-4 h-4 text-teal-500 shrink-0" />;
  if (kind === 'flashcard') return <BookOpen className="w-4 h-4 text-violet-500 shrink-0" />;
  if (kind === 'mcq') return <ListChecks className="w-4 h-4 text-orange-500 shrink-0" />;
  if (kind === 'quiz') return <HelpCircle className="w-4 h-4 text-indigo-500 shrink-0" />;
  if (kind === 'mindmap') return <GitBranch className="w-4 h-4 text-emerald-500 shrink-0" />;
  if (kind === 'slides') return <Presentation className="w-4 h-4 text-sky-500 shrink-0" />;
  if (kind === 'cheatsheet') return <BookOpen className="w-4 h-4 text-amber-500 shrink-0" />;
  return <FilePlus2 className="w-4 h-4 text-indigo-500 shrink-0" />;
}

export function CanvasOpenCanvasOverview({
  open,
  onClose,
  bounds,
}: CanvasOpenCanvasOverviewProps) {
  const {
    subjects,
    topics,
    notes,
    canvasWorkspace,
    focusOpenCanvasSlot,
    switchOpenCanvasSides,
    toggleTwoSplitVirtualSpace,
    toggleLiveFullView,
    undoCanvasLayout,
    redoCanvasLayout,
    resetCanvasLayout,
    setEdgeDockSide,
    updateCanvasSettings,
    saveWorkspacePreset,
    restoreWorkspacePreset,
    updateWorkspacePresetSnapshot,
    deleteWorkspacePreset,
    moveTabBetweenSplitAndFloat,
    bringFloatingWindowFront,
    updateFloatingWindow,
    recoverOffscreenWindows,
    setLaunchpadMode,
    toggleMinimizeFloating,
    toggleMaximizeFloating,
    togglePinFloatingOnTop,
    togglePinCanvasTab,
    toggleCanvasTabLock,
    parkCanvasTabToDock,
    swapDockedCanvasTabToStage,
    dismissDockedCanvasTabToIdle,
    clearAllDockedCanvasTabsToIdle,
    hideCanvasTabToIdle,
    closeCanvasTab,
    showToast,
  } = useStudy();

  const [saveInputOpen, setSaveInputOpen] = useState(false);
  const [groupTitle, setGroupTitle] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [scopeFilter, setScopeFilter] = useState<OverviewScope>('all');
  const [deviceMemory, setDeviceMemory] = useState<DeviceMemorySnapshot>(() =>
    getDeviceMemorySnapshot()
  );
  const [activityVersion, setActivityVersion] = useState(0);

  useEffect(() => {
    if (!open) return;
    setDeviceMemory(getDeviceMemorySnapshot());
    setActivityVersion((v) => v + 1);
    const unsubMem = subscribeDeviceMemoryTelemetry(() => {
      setDeviceMemory(getDeviceMemorySnapshot());
    });
    const unsubAct = subscribeWindowActivity(() => {
      setActivityVersion((v) => v + 1);
    });
    return () => {
      unsubMem();
      unsubAct();
    };
  }, [open]);

  const derived = useMemo(
    () => deriveOpenCanvasStageState(canvasWorkspace, bounds),
    [canvasWorkspace, bounds]
  );

  const canvasSettings = useMemo(
    () => resolveCanvasStudySettings(canvasWorkspace),
    [canvasWorkspace]
  );

  const lifecyclePlan = useMemo(
    () =>
      evaluateWindowLifecyclePlan({
        workspace: canvasWorkspace,
        inCanvasSection: true,
        isNativeAndroid: isNativeAndroid(),
        hardwareTier: deviceMemory.hardwareTier,
        pressureLevel: deviceMemory.pressureLevel,
        appBackgroundedSinceMs: deviceMemory.appBackgroundedSinceMs,
        lastActiveAtMap: getWindowActivitySnapshot(),
      }),
    [canvasWorkspace, deviceMemory, activityVersion]
  );

  const lockedTabIdSet = useMemo(
    () => new Set(canvasWorkspace.lockedTabIds || []),
    [canvasWorkspace.lockedTabIds]
  );

  const tabMap = useMemo(
    () => new Map(canvasWorkspace.tabs.map((t) => [t.id, t])),
    [canvasWorkspace.tabs]
  );
  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const topicMap = useMemo(() => new Map(topics.map((t) => [t.id, t])), [topics]);
  const noteMap = useMemo(() => new Map(notes.map((n) => [n.id, n])), [notes]);

  const parkedOrIdleTabs = useMemo(() => {
    const splitSet = new Set(derived.splitTabIds);
    const floatSet = new Set(derived.floatingWindows.map((fw) => fw.tabId));
    return canvasWorkspace.tabs.filter(
      (t) => t.kind !== 'launchpad' && !splitSet.has(t.id) && !floatSet.has(t.id)
    );
  }, [canvasWorkspace.tabs, derived.splitTabIds, derived.floatingWindows]);

  const dockedIdSet = useMemo(
    () => new Set(canvasWorkspace.dockedTabIds || []),
    [canvasWorkspace.dockedTabIds]
  );

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const matchesSearch = (tab: CanvasTab | undefined): boolean => {
    if (!tab) return false;
    if (!normalizedQuery) return true;
    const sub = tab.subjectId ? subjectMap.get(tab.subjectId) : undefined;
    const top = tab.topicId ? topicMap.get(tab.topicId) : undefined;
    const haystack = [tab.title, tab.kind, tab.url, sub?.name, sub?.code, top?.chapter]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return haystack.includes(normalizedQuery);
  };

  const filteredSplitSlots = useMemo(() => {
    const roleForIndex = (idx: 0 | 1 | 2): string => {
      if (derived.splitTabIds.length === 1) return 'Focus View';
      if (derived.splitTabIds.length === 2) {
        if (idx === 0) return derived.twoSplitVirtualActive ? 'Left Virtual' : 'Left Split';
        return derived.twoSplitVirtualActive ? 'Right Virtual' : 'Right Split';
      }
      if (idx === 0) return 'Top Left';
      if (idx === 1) return 'Top Right';
      return 'Bottom Peek';
    };
    return derived.splitTabIds
      .map((tabId, idx) => ({
        tabId,
        slotIndex: idx as 0 | 1 | 2,
        roleLabel: roleForIndex(idx as 0 | 1 | 2),
        tab: tabMap.get(tabId),
      }))
      .filter((entry) => matchesSearch(entry.tab));
  }, [derived.splitTabIds, derived.twoSplitVirtualActive, tabMap, normalizedQuery]);

  const filteredFloatingWindows = useMemo(
    () => derived.floatingWindows.filter((fw) => matchesSearch(tabMap.get(fw.tabId))),
    [derived.floatingWindows, tabMap, normalizedQuery]
  );

  const filteredParkedOrIdleTabs = useMemo(
    () => parkedOrIdleTabs.filter((t) => matchesSearch(t)),
    [parkedOrIdleTabs, normalizedQuery]
  );

  const savedWorkspaces = canvasWorkspace.savedWorkspaces || [];
  const filteredPresets = useMemo(() => {
    if (!normalizedQuery) return savedWorkspaces;
    return savedWorkspaces.filter((p) => p.name.toLowerCase().includes(normalizedQuery));
  }, [savedWorkspaces, normalizedQuery]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const canUndoLayout = (canvasWorkspace.layoutHistory?.length || 0) > 0;
  const canRedoLayout = (canvasWorkspace.layoutFuture?.length || 0) > 0;
  const edgeRailSide = canvasWorkspace.openCanvasEdgeDockSide || canvasSettings.edgeRailSide || 'right';
  const visibleFloatingUnminimized = derived.floatingWindows.filter((fw) => !fw.minimized);
  const minimizedFloating = derived.floatingWindows.filter((fw) => fw.minimized);

  const handleTileFloating = () => {
    if (visibleFloatingUnminimized.length === 0) return;
    const rects = computeTiledFloatingRects(
      visibleFloatingUnminimized.map((fw) => fw.tabId),
      bounds,
      (tabId) => {
        const tab = tabMap.get(tabId);
        return tab ? MIN_CONTENT_DIMENSIONS[tab.kind] : { minW: 280, minH: 200 };
      }
    );
    visibleFloatingUnminimized.forEach((fw) => {
      const rect = rects[fw.tabId];
      if (!rect) return;
      updateFloatingWindow(fw.tabId, {
        ...rect,
        maximized: false,
        autoFloatedVideo: false,
      });
    });
    window.requestAnimationFrame(() => {
      notifyVideoSlotsLayoutMoved();
      notifyWebDriveSlotsLayoutMoved();
    });
    showToast(`Tiled ${visibleFloatingUnminimized.length} floating window(s).`, 'success');
  };

  const handleMinimizeAllFloating = () => {
    visibleFloatingUnminimized.forEach((fw) => {
      toggleMinimizeFloating(fw.tabId);
    });
    showToast(`Minimized ${visibleFloatingUnminimized.length} floating window(s) to edge rail.`, 'info');
  };

  const handleRestoreAllFloating = () => {
    minimizedFloating.forEach((fw) => {
      toggleMinimizeFloating(fw.tabId);
    });
    showToast(`Restored ${minimizedFloating.length} floating window(s).`, 'info');
  };

  const getContinuityBadge = (tab: CanvasTab): string | null => {
    const view = canvasWorkspace.tabViewStates?.[tab.id];
    if (tab.kind === 'youtube') {
      const sess = canvasWorkspace.videoSessions?.[resolveVideoProgressKey(tab)];
      const sec = sess?.seconds || 0;
      if (sec > 0) {
        const m = Math.floor(sec / 60);
        const s = Math.floor(sec % 60);
        return `${m}:${String(s).padStart(2, '0')}`;
      }
      return null;
    }
    if (tab.kind === 'doc' || tab.kind === 'web') {
      if (tab.kind === 'doc' && view?.docPage) return `Page ${view.docPage}`;
      if (tab.url) {
        try {
          const host = new URL(tab.url).hostname.replace(/^www\./, '');
          return view?.docPage ? `${host} · P${view.docPage}` : host;
        } catch {
          return view?.docPage ? `P${view.docPage}` : null;
        }
      }
      return null;
    }
    if (tab.kind === 'note') {
      const n = noteMap.get(tab.entityId);
      const txt = (n?.plainText || '').replace(/\s+/g, ' ').trim();
      return txt ? txt.slice(0, 48) : null;
    }
    return null;
  };

  const renderSplitSlotCard = (tabId: string, slotIndex: 0 | 1 | 2, roleLabel: string) => {
    const tab = tabMap.get(tabId);
    if (!tab) return null;
    const sub = tab.subjectId ? subjectMap.get(tab.subjectId) : undefined;
    const top = tab.topicId ? topicMap.get(tab.topicId) : undefined;
    const badge = getContinuityBadge(tab);
    const isFocused =
      derived.mode === 'focus' ||
      (slotIndex < 2 && derived.focusTopSlot === slotIndex) ||
      (slotIndex === 2 && canvasWorkspace.activePaneIndex === 2);
    const isLocked = lockedTabIdSet.has(tab.id);
    const tier = lifecyclePlan.tierByTabId[tab.id];
    const tierLabel = formatLifecycleLabel(tier);

    return (
      <div
        key={`ov-split-${slotIndex}-${tab.id}`}
        data-testid={`overview-split-card-${tab.id}`}
        className={`rounded-xl border p-3.5 flex flex-col justify-between gap-2.5 bg-[var(--theme-bg-surface)] transition-colors ${
          isFocused
            ? 'border-[var(--theme-accent)] ring-1 ring-[var(--theme-accent)]/35'
            : 'border-[var(--theme-border)] hover:border-[var(--theme-accent)]/50'
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              focusOpenCanvasSlot(slotIndex);
              onClose();
            }}
            className="text-left min-w-0 flex-1 space-y-1 cursor-pointer group"
          >
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="px-1.5 py-0.5 rounded bg-[var(--theme-accent)]/12 text-[var(--theme-accent)] font-mono text-[10px] font-bold tabular-nums">
                S{slotIndex + 1}
              </span>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--theme-text-muted)]">
                {roleLabel}
              </span>
              <span className={`text-[10.5px] font-medium ${lifecycleToneClass(tier, isLocked)}`}>
                · {isLocked ? 'Locked' : tierLabel}
              </span>
            </div>
            <div className="flex items-center gap-2 pt-0.5">
              {kindIcon(tab.kind)}
              <span className="text-sm font-bold text-[var(--theme-text-primary)] truncate group-hover:text-[var(--theme-accent)]">
                {tab.title}
              </span>
            </div>
            {(badge || sub || top) && (
              <p className="text-xs text-[var(--theme-text-muted)] truncate">
                {[badge, sub?.code || sub?.name, top?.chapter].filter(Boolean).join(' · ')}
              </p>
            )}
          </button>

          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={() => togglePinCanvasTab(tab.id)}
              aria-label={tab.pinned ? `Unpin ${tab.title}` : `Pin ${tab.title}`}
              title={tab.pinned ? 'Unpin tab' : 'Pin tab'}
              className={`p-1 rounded-md cursor-pointer transition-colors ${
                tab.pinned
                  ? 'text-[var(--theme-accent)] bg-[var(--theme-accent)]/10'
                  : 'text-[var(--theme-text-muted)] hover:text-[var(--theme-text-primary)]'
              }`}
            >
              {tab.pinned ? <Pin className="w-3.5 h-3.5" /> : <PinOff className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => closeCanvasTab(tab.id)}
              aria-label={`Close ${tab.title}`}
              title="Close window"
              className="p-1 rounded-md text-[var(--theme-text-muted)] hover:text-rose-500 cursor-pointer transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-[var(--theme-border)]">
          <button
            type="button"
            data-testid={`overview-lock-btn-${tab.id}`}
            aria-pressed={isLocked}
            onClick={() => toggleCanvasTabLock(tab.id)}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-semibold cursor-pointer whitespace-nowrap transition-colors ${
              isLocked
                ? 'border-amber-500/50 bg-amber-500/10 text-amber-600 dark:text-amber-300'
                : 'border-[var(--theme-border)] bg-[var(--theme-bg-base)] hover:border-amber-500/50 text-[var(--theme-text-secondary)]'
            }`}
            title={
              isLocked
                ? 'Locked Awake — protected from smart sleep (click to unlock)'
                : 'Lock Awake — keep this window in memory'
            }
          >
            {isLocked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
            <span>{isLocked ? 'Locked' : 'Lock Awake'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              moveTabBetweenSplitAndFloat(tab.id, 'focus');
              onClose();
            }}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[var(--theme-border)] bg-[var(--theme-bg-base)] hover:border-[var(--theme-accent)] text-[11px] font-semibold cursor-pointer whitespace-nowrap"
          >
            <Maximize2 className="w-3 h-3" /> Focus
          </button>
          <button
            type="button"
            onClick={() => moveTabBetweenSplitAndFloat(tab.id, 'floating')}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[var(--theme-border)] bg-[var(--theme-bg-base)] hover:border-sky-500 text-[11px] font-semibold cursor-pointer whitespace-nowrap"
          >
            <AppWindow className="w-3 h-3 text-sky-500" /> Float
          </button>
          <button
            type="button"
            onClick={() => parkCanvasTabToDock(tab.id)}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[var(--theme-border)] bg-[var(--theme-bg-base)] hover:border-cyan-500 text-[11px] font-semibold cursor-pointer whitespace-nowrap"
            title="Move window to Bottom Dock"
          >
            <PanelBottom className="w-3 h-3 text-cyan-500" /> Dock
          </button>
          <button
            type="button"
            onClick={() => hideCanvasTabToIdle(tab.id)}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[var(--theme-border)] bg-[var(--theme-bg-base)] hover:border-[var(--theme-text-muted)] text-[11px] font-semibold cursor-pointer whitespace-nowrap text-[var(--theme-text-muted)]"
            title="Hide from split stage to Idle tray"
          >
            <EyeOff className="w-3 h-3" /> Hide
          </button>
        </div>
      </div>
    );
  };

  const hasAnyWindows =
    derived.splitTabIds.length > 0 ||
    derived.floatingWindows.length > 0 ||
    parkedOrIdleTabs.length > 0;

  const showSplitSection = scopeFilter === 'all' || scopeFilter === 'split';
  const showFloatingSection =
    (scopeFilter === 'all' || scopeFilter === 'floating') &&
    (scopeFilter === 'floating' || filteredFloatingWindows.length > 0);
  const showDockedSection =
    (scopeFilter === 'all' || scopeFilter === 'docked') &&
    (scopeFilter === 'docked' || filteredParkedOrIdleTabs.length > 0);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Canvas Studies Command Center"
      data-testid="open-canvas-overview-modal"
      onClick={onClose}
      className="fixed inset-0 z-[210] bg-slate-950/75 backdrop-blur-md flex items-center justify-center p-2.5 sm:p-5 animate-in fade-in duration-150"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-6xl max-h-[92vh] rounded-2xl border border-[var(--theme-border-strong)] bg-[var(--theme-bg-app)] shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Command Center Header */}
        <header className="px-4 sm:px-5 py-3 border-b border-[var(--theme-border)] bg-[var(--theme-bg-surface)] flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          <div className="min-w-0">
            <h2 className="font-display text-base font-bold text-[var(--theme-text-primary)] tracking-tight">
              Canvas Studies Command Center
            </h2>
            <p className="text-xs text-[var(--theme-text-muted)] tabular-nums">
              <span className="font-mono">{derived.splitTabIds.length}/3</span> Split ·{' '}
              <span className="font-mono">{derived.floatingWindows.length}</span> Floating ·{' '}
              <span className="font-mono">{parkedOrIdleTabs.length}</span> Docked/Idle ·{' '}
              {deviceMemory.summaryLabel}
            </p>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap shrink-0">
            <button
              type="button"
              data-testid="overview-undo-layout-btn"
              disabled={!canUndoLayout}
              onClick={undoCanvasLayout}
              title="Undo layout change"
              aria-label="Undo layout change"
              className="h-8 w-8 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-base)] hover:border-[var(--theme-accent)] inline-flex items-center justify-center text-[var(--theme-text-secondary)] disabled:opacity-35 cursor-pointer"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              data-testid="overview-redo-layout-btn"
              disabled={!canRedoLayout}
              onClick={redoCanvasLayout}
              title="Redo layout change"
              aria-label="Redo layout change"
              className="h-8 w-8 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-base)] hover:border-[var(--theme-accent)] inline-flex items-center justify-center text-[var(--theme-text-secondary)] disabled:opacity-35 cursor-pointer"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
            {(derived.splitTabIds.length + derived.floatingWindows.length + derived.dockedTabIds.length >= 2 ||
              derived.floatingWindows.length >= 1 ||
              derived.dockedTabIds.length >= 1) && (
              <button
                type="button"
                data-testid="overview-save-group-toggle-btn"
                onClick={() => {
                  const allIds = [
                    ...derived.splitTabIds,
                    ...derived.floatingWindows.map((fw) => fw.tabId),
                    ...derived.dockedTabIds,
                  ];
                  setGroupTitle(
                    `Study Group — ${allIds
                      .slice(0, 2)
                      .map((id) => tabMap.get(id)?.title || '')
                      .filter(Boolean)
                      .join(' + ')}`.slice(0, 60)
                  );
                  setSaveInputOpen((v) => !v);
                }}
                className="h-8 inline-flex items-center gap-1.5 px-2.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-base)] hover:border-[var(--theme-accent)] text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                <BookmarkPlus className="w-3.5 h-3.5 text-indigo-500" />
                <span>Save Group</span>
              </button>
            )}
            <button
              type="button"
              data-testid="overview-open-launchpad-btn"
              onClick={() => {
                onClose();
                setLaunchpadMode('modal');
              }}
              className="h-8 inline-flex items-center gap-1.5 px-3 rounded-lg bg-[var(--theme-accent)] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>App Manager</span>
            </button>
            <button
              type="button"
              aria-label="Close Overview"
              onClick={onClose}
              className="h-8 w-8 rounded-lg hover:bg-[var(--theme-bg-elevated)] inline-flex items-center justify-center text-[var(--theme-text-secondary)] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Save Study Group Form */}
        {saveInputOpen && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              saveWorkspacePreset(groupTitle.trim() || 'Study Group');
              setSaveInputOpen(false);
            }}
            className="px-4 sm:px-5 py-2.5 border-b border-[var(--theme-border)] bg-[var(--theme-bg-elevated)]/70 flex flex-wrap items-center gap-2 shrink-0"
          >
            <input
              type="text"
              data-testid="overview-save-group-name-input"
              autoFocus
              value={groupTitle}
              onChange={(e) => setGroupTitle(e.target.value)}
              placeholder="Name this study group..."
              className="flex-1 min-w-[180px] h-8 px-3 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-xs select-text"
            />
            <button
              type="submit"
              data-testid="overview-save-group-confirm-btn"
              className="h-8 px-3 rounded-lg bg-[var(--theme-accent)] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              Save Study Group
            </button>
          </form>
        )}

        {/* Command Control Bar: Search + Scope + Stage Layout + Power + Edge Rail */}
        <div className="px-4 sm:px-5 py-2.5 border-b border-[var(--theme-border)] bg-[var(--theme-bg-surface)]/70 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[220px]">
            <div className="relative flex-1 min-w-[170px] max-w-xs">
              <Search className="w-3.5 h-3.5 text-[var(--theme-text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                data-testid="overview-search-input"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter windows, subjects, or presets..."
                aria-label="Filter open windows and presets"
                className="w-full h-8 pl-8 pr-7 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-base)] text-xs text-[var(--theme-text-primary)] focus:outline-none focus:border-[var(--theme-accent)] select-text"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--theme-text-muted)] hover:text-[var(--theme-text-primary)] cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            <div className="inline-flex items-center rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-base)] p-0.5 overflow-x-auto no-scrollbar max-w-full">
              {(
                [
                  {
                    id: 'all',
                    label: `All (${derived.splitTabIds.length + derived.floatingWindows.length + parkedOrIdleTabs.length})`,
                  },
                  { id: 'split', label: `Split (${derived.splitTabIds.length})` },
                  { id: 'floating', label: `Float (${derived.floatingWindows.length})` },
                  { id: 'docked', label: `Dock/Idle (${parkedOrIdleTabs.length})` },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`overview-filter-${item.id}`}
                  onClick={() => setScopeFilter(item.id)}
                  className={`h-6 px-2 rounded-md text-[11px] font-semibold cursor-pointer whitespace-nowrap tabular-nums transition-colors ${
                    scopeFilter === item.id
                      ? 'bg-[var(--theme-accent)] text-white'
                      : 'text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            {/* Power Profile Selector */}
            <div
              data-testid="overview-power-profile-group"
              className="inline-flex items-center rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-base)] p-0.5"
              title="Memory & background window power policy"
            >
              {(
                [
                  { id: 'cool-saver', label: 'Cool' },
                  { id: 'adaptive', label: 'Adaptive' },
                  { id: 'high-multitask', label: 'High' },
                ] as Array<{ id: CanvasWindowPowerProfile; label: string }>
              ).map((prof) => (
                <button
                  key={prof.id}
                  type="button"
                  data-testid={`overview-power-${prof.id}`}
                  onClick={() => updateCanvasSettings({ windowPowerProfile: prof.id })}
                  className={`h-6 px-2 rounded-md text-[11px] font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                    canvasSettings.windowPowerProfile === prof.id
                      ? 'bg-emerald-600 text-white'
                      : 'text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)]'
                  }`}
                >
                  {prof.label}
                </button>
              ))}
            </div>

            {/* Edge Sidebar Rail Side */}
            <div
              className="inline-flex items-center rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-base)] p-0.5"
              title="Edge sidebar rail dock side"
            >
              <button
                type="button"
                data-testid="overview-rail-left-btn"
                onClick={() => setEdgeDockSide('left')}
                className={`h-6 px-1.5 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                  edgeRailSide === 'left'
                    ? 'bg-[var(--theme-accent)] text-white'
                    : 'text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)]'
                }`}
              >
                <PanelLeft className="w-3 h-3" /> Left
              </button>
              <button
                type="button"
                data-testid="overview-rail-right-btn"
                onClick={() => setEdgeDockSide('right')}
                className={`h-6 px-1.5 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                  edgeRailSide === 'right'
                    ? 'bg-[var(--theme-accent)] text-white'
                    : 'text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)]'
                }`}
              >
                Right <PanelRight className="w-3 h-3" />
              </button>
            </div>
          </div>
        </div>

        {/* Main Scrollable Command Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5">
          {!hasAnyWindows && savedWorkspaces.length === 0 ? (
            <div className="py-12 text-center space-y-3">
              <Compass className="w-8 h-8 text-[var(--theme-accent)] mx-auto" />
              <p className="text-sm font-medium text-[var(--theme-text-secondary)]">
                No open windows yet. Launch any study material from App Manager.
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  setLaunchpadMode('modal');
                }}
                className="px-4 py-2 rounded-lg bg-[var(--theme-accent)] text-white text-xs font-semibold cursor-pointer"
              >
                Open Launchpad
              </button>
            </div>
          ) : (
            <>
              {lifecyclePlan.lockAdvisory && (
                <div
                  data-testid="overview-lock-advisory"
                  className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-200"
                >
                  {lifecyclePlan.lockAdvisory}
                </div>
              )}

              {/* Split Stage Section + Layout Commands */}
              {showSplitSection && (
                <section className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--theme-text-muted)]">
                        Split Stage ({derived.splitTabIds.length}/3)
                      </h3>
                      <span className="text-[11px] font-mono text-[var(--theme-text-muted)]">
                        · {derived.mode}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {derived.splitTabIds.length >= 2 && (
                        <>
                          <button
                            type="button"
                            data-testid="overview-enter-live-full-btn"
                            onClick={() => {
                              toggleLiveFullView(true);
                              onClose();
                            }}
                            className="h-7 inline-flex items-center gap-1 px-2.5 rounded-lg border border-[var(--theme-accent)]/40 bg-[var(--theme-accent)]/10 text-[var(--theme-accent)] hover:bg-[var(--theme-accent)] hover:text-white text-[11px] font-semibold cursor-pointer whitespace-nowrap transition-colors"
                          >
                            <Expand className="w-3 h-3" /> Live Full-View
                          </button>
                          <button
                            type="button"
                            data-testid="overview-switch-sides-btn"
                            onClick={() => switchOpenCanvasSides('horizontal')}
                            className="h-7 inline-flex items-center gap-1 px-2.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] hover:border-[var(--theme-accent)] text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                          >
                            <ArrowLeftRight className="w-3 h-3 text-[var(--theme-accent)]" /> Switch Sides
                          </button>
                        </>
                      )}
                      {derived.splitTabIds.length === 2 && (
                        <button
                          type="button"
                          data-testid="overview-virtual-2split-btn"
                          onClick={() => toggleTwoSplitVirtualSpace()}
                          className={`h-7 inline-flex items-center gap-1 px-2.5 rounded-lg border text-[11px] font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                            derived.twoSplitVirtualActive
                              ? 'border-[var(--theme-accent)] bg-[var(--theme-accent)] text-white'
                              : 'border-[var(--theme-border)] bg-[var(--theme-bg-surface)] hover:border-[var(--theme-accent)]'
                          }`}
                        >
                          <Sparkles className="w-3 h-3" /> Virtual 2-Split
                        </button>
                      )}
                      {derived.splitTabIds.length === 3 && (
                        <button
                          type="button"
                          data-testid="overview-swap-bottom-btn"
                          onClick={() => switchOpenCanvasSides('vertical')}
                          className="h-7 inline-flex items-center gap-1 px-2.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] hover:border-[var(--theme-accent)] text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                        >
                          <ArrowUpDown className="w-3 h-3 text-violet-500" /> Swap w/ Bottom
                        </button>
                      )}
                      {derived.splitTabIds.length > 0 && (
                        <button
                          type="button"
                          data-testid="overview-reset-layout-btn"
                          onClick={resetCanvasLayout}
                          className="h-7 inline-flex items-center gap-1 px-2.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] hover:border-[var(--theme-accent)] text-[11px] font-semibold cursor-pointer whitespace-nowrap text-[var(--theme-text-secondary)]"
                          title="Reset split layout ratios"
                        >
                          <RotateCcw className="w-3 h-3" /> Reset Split
                        </button>
                      )}
                    </div>
                  </div>

                  {filteredSplitSlots.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-[var(--theme-border)] p-5 text-center text-xs text-[var(--theme-text-muted)]">
                      {derived.splitTabIds.length === 0
                        ? 'Split stage empty — move any Floating, Docked, or Idle window here or launch a study material.'
                        : 'No Split Stage windows match the current search filter.'}
                    </div>
                  ) : filteredSplitSlots.length === 1 ? (
                    <div className="grid grid-cols-1">
                      {renderSplitSlotCard(
                        filteredSplitSlots[0].tabId,
                        filteredSplitSlots[0].slotIndex,
                        filteredSplitSlots[0].roleLabel
                      )}
                    </div>
                  ) : filteredSplitSlots.length === 2 ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {filteredSplitSlots.map((slot) =>
                        renderSplitSlotCard(slot.tabId, slot.slotIndex, slot.roleLabel)
                      )}
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {filteredSplitSlots
                          .slice(0, 2)
                          .map((slot) =>
                            renderSplitSlotCard(slot.tabId, slot.slotIndex, slot.roleLabel)
                          )}
                      </div>
                      <div>
                        {renderSplitSlotCard(
                          filteredSplitSlots[2].tabId,
                          filteredSplitSlots[2].slotIndex,
                          filteredSplitSlots[2].roleLabel
                        )}
                      </div>
                    </div>
                  )}
                </section>
              )}

              {/* Floating Windows Section + Fleet Controls */}
              {showFloatingSection && (
                <section className="space-y-3 pt-4 border-t border-[var(--theme-border)]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--theme-text-muted)]">
                      Floating Windows ({filteredFloatingWindows.length})
                    </h3>
                    {derived.floatingWindows.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {visibleFloatingUnminimized.length >= 2 && (
                          <button
                            type="button"
                            data-testid="overview-tile-floating-btn"
                            onClick={handleTileFloating}
                            className="h-7 inline-flex items-center gap-1 px-2.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] hover:border-[var(--theme-accent)] text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                          >
                            <LayoutGrid className="w-3 h-3 text-sky-500" /> Tile Grid
                          </button>
                        )}
                        {visibleFloatingUnminimized.length > 0 && (
                          <button
                            type="button"
                            data-testid="overview-minimize-all-float-btn"
                            onClick={handleMinimizeAllFloating}
                            className="h-7 inline-flex items-center gap-1 px-2.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] hover:border-amber-500/60 text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                          >
                            <Minimize2 className="w-3 h-3 text-amber-500" /> Minimize All
                          </button>
                        )}
                        {minimizedFloating.length > 0 && (
                          <button
                            type="button"
                            data-testid="overview-restore-all-float-btn"
                            onClick={handleRestoreAllFloating}
                            className="h-7 inline-flex items-center gap-1 px-2.5 rounded-lg border border-sky-500/40 bg-sky-500/10 text-sky-600 dark:text-sky-300 text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                          >
                            <Maximize2 className="w-3 h-3" /> Restore All ({minimizedFloating.length})
                          </button>
                        )}
                        <button
                          type="button"
                          data-testid="overview-center-floating-btn"
                          onClick={() => {
                            recoverOffscreenWindows();
                            window.requestAnimationFrame(() => {
                              notifyVideoSlotsLayoutMoved();
                              notifyWebDriveSlotsLayoutMoved();
                            });
                            onClose();
                          }}
                          className="h-7 inline-flex items-center gap-1 px-2.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] hover:border-[var(--theme-accent)] text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                        >
                          <RotateCcw className="w-3 h-3" /> Center Off-Screen
                        </button>
                      </div>
                    )}
                  </div>

                  {filteredFloatingWindows.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-[var(--theme-border)] p-5 text-center text-xs text-[var(--theme-text-muted)]">
                      No matching floating windows.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {filteredFloatingWindows.map((fw) => {
                        const tab = tabMap.get(fw.tabId);
                        if (!tab) return null;
                        const isLocked = lockedTabIdSet.has(tab.id);
                        const tier = lifecyclePlan.tierByTabId[tab.id];
                        const tierLabel = formatLifecycleLabel(tier);
                        const sub = tab.subjectId ? subjectMap.get(tab.subjectId) : undefined;
                        return (
                          <div
                            key={`ov-float-${fw.tabId}`}
                            data-testid={`overview-float-card-${fw.tabId}`}
                            className="rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] p-3.5 flex flex-col justify-between gap-2.5 hover:border-[var(--theme-accent)]/45 transition-colors"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  if (fw.minimized) toggleMinimizeFloating(fw.tabId);
                                  bringFloatingWindowFront(fw.tabId);
                                  onClose();
                                }}
                                className="text-left min-w-0 flex-1 space-y-1 cursor-pointer group"
                              >
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="text-[10.5px] font-bold uppercase tracking-wider text-sky-500">
                                    {fw.minimized ? 'Edge Rail' : fw.maximized ? 'Expanded Float' : 'Floating'}
                                  </span>
                                  <span
                                    className={`text-[10.5px] font-medium tabular-nums ${lifecycleToneClass(tier, isLocked)}`}
                                  >
                                    · {isLocked ? 'Locked' : tierLabel} ·{' '}
                                    <span className="font-mono">
                                      {Math.round(fw.w)}×{Math.round(fw.h)}
                                    </span>
                                  </span>
                                </div>
                                <div className="flex items-center gap-2">
                                  {kindIcon(tab.kind)}
                                  <span className="text-xs font-bold truncate group-hover:text-[var(--theme-accent)]">
                                    {tab.title}
                                  </span>
                                </div>
                                {sub && (
                                  <p className="text-[11px] text-[var(--theme-text-muted)] truncate">
                                    {sub.code || sub.name}
                                  </p>
                                )}
                              </button>

                              <div className="flex items-center gap-0.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => togglePinFloatingOnTop(fw.tabId)}
                                  aria-label={fw.pinnedOnTop ? 'Unpin always on top' : 'Pin always on top'}
                                  title={fw.pinnedOnTop ? 'Pinned Always on Top' : 'Pin Always on Top'}
                                  className={`p-1 rounded-md cursor-pointer ${
                                    fw.pinnedOnTop
                                      ? 'text-amber-500 bg-amber-500/12'
                                      : 'text-[var(--theme-text-muted)] hover:text-[var(--theme-text-primary)]'
                                  }`}
                                >
                                  {fw.pinnedOnTop ? (
                                    <Pin className="w-3.5 h-3.5" />
                                  ) : (
                                    <PinOff className="w-3.5 h-3.5" />
                                  )}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => closeCanvasTab(fw.tabId)}
                                  aria-label={`Close ${tab.title}`}
                                  title="Close floating window"
                                  className="p-1 rounded-md text-[var(--theme-text-muted)] hover:text-rose-500 cursor-pointer"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-[var(--theme-border)]">
                              <button
                                type="button"
                                data-testid={`overview-lock-btn-${tab.id}`}
                                aria-pressed={isLocked}
                                onClick={() => toggleCanvasTabLock(tab.id)}
                                className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                                  isLocked
                                    ? 'border-amber-500/50 bg-amber-500/10 text-amber-600 dark:text-amber-300'
                                    : 'border-[var(--theme-border)] bg-[var(--theme-bg-base)] hover:border-amber-500/50 text-[var(--theme-text-secondary)]'
                                }`}
                              >
                                {isLocked ? (
                                  <Lock className="w-3 h-3" />
                                ) : (
                                  <Unlock className="w-3 h-3" />
                                )}
                                <span>{isLocked ? 'Locked' : 'Lock'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => toggleMinimizeFloating(fw.tabId)}
                                className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-semibold cursor-pointer whitespace-nowrap ${
                                  fw.minimized
                                    ? 'border-sky-500 bg-sky-600 text-white'
                                    : 'border-[var(--theme-border)] bg-[var(--theme-bg-base)] hover:border-sky-500'
                                }`}
                              >
                                {fw.minimized ? 'Restore' : 'Rail'}
                              </button>
                              {!fw.minimized && (
                                <button
                                  type="button"
                                  onClick={() => toggleMaximizeFloating(fw.tabId)}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[var(--theme-border)] bg-[var(--theme-bg-base)] hover:border-[var(--theme-accent)] text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                                >
                                  {fw.maximized ? 'Unmax' : 'Max'}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  moveTabBetweenSplitAndFloat(fw.tabId, 'split');
                                  onClose();
                                }}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[var(--theme-border)] bg-[var(--theme-bg-base)] hover:border-[var(--theme-accent)] text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                              >
                                <Columns2 className="w-3 h-3 text-emerald-500" /> Split
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  moveTabBetweenSplitAndFloat(fw.tabId, 'focus');
                                  onClose();
                                }}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[var(--theme-border)] bg-[var(--theme-bg-base)] hover:border-[var(--theme-accent)] text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                              >
                                <Maximize2 className="w-3 h-3 text-indigo-500" /> Focus
                              </button>
                              <button
                                type="button"
                                onClick={() => moveTabBetweenSplitAndFloat(fw.tabId, 'dock')}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[var(--theme-border)] bg-[var(--theme-bg-base)] hover:border-cyan-500 text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                              >
                                <PanelBottom className="w-3 h-3 text-cyan-500" /> Dock
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              )}

              {/* Bottom Dock & Idle Windows Grid */}
              {showDockedSection && (
                <section className="space-y-3 pt-4 border-t border-[var(--theme-border)]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--theme-text-muted)]">
                      Bottom Dock &amp; Idle Tabs ({filteredParkedOrIdleTabs.length})
                    </h3>
                    {derived.dockedTabIds.length > 0 && (
                      <button
                        type="button"
                        data-testid="overview-clear-dock-btn"
                        onClick={clearAllDockedCanvasTabsToIdle}
                        className="h-7 inline-flex items-center gap-1 px-2.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] hover:border-rose-500/50 hover:text-rose-500 text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                      >
                        <Trash2 className="w-3 h-3" /> Clear Dock ({derived.dockedTabIds.length})
                      </button>
                    )}
                  </div>

                  {filteredParkedOrIdleTabs.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-[var(--theme-border)] p-5 text-center text-xs text-[var(--theme-text-muted)]">
                      No matching docked or idle tabs.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {filteredParkedOrIdleTabs.map((tab) => {
                        const isLocked = lockedTabIdSet.has(tab.id);
                        const isDocked = dockedIdSet.has(tab.id);
                        const tier = lifecyclePlan.tierByTabId[tab.id];
                        const tierLabel = formatLifecycleLabel(tier);
                        const badge = getContinuityBadge(tab);
                        return (
                          <div
                            key={`ov-parked-${tab.id}`}
                            data-testid={`overview-parked-card-${tab.id}`}
                            className="rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] p-3.5 flex flex-col justify-between gap-2.5"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0 flex-1 space-y-1">
                                <div className="flex items-center gap-1.5">
                                  <span
                                    className={`text-[10.5px] font-bold uppercase tracking-wider ${
                                      isDocked ? 'text-cyan-500' : 'text-indigo-500'
                                    }`}
                                  >
                                    {isDocked ? 'Bottom Dock' : 'Idle Tab'}
                                  </span>
                                  <span
                                    className={`text-[10.5px] font-medium ${lifecycleToneClass(tier, isLocked)}`}
                                  >
                                    · {isLocked ? 'Locked' : tierLabel}
                                  </span>
                                </div>
                                <div className="flex items-center gap-2">
                                  {kindIcon(tab.kind)}
                                  <span className="text-xs font-bold truncate">{tab.title}</span>
                                </div>
                                {badge && (
                                  <p className="text-[11px] text-[var(--theme-text-muted)] truncate">
                                    {badge}
                                  </p>
                                )}
                              </div>
                              <button
                                type="button"
                                onClick={() => closeCanvasTab(tab.id)}
                                aria-label={`Close ${tab.title}`}
                                title="Close tab"
                                className="p-1 rounded-md text-[var(--theme-text-muted)] hover:text-rose-500 cursor-pointer shrink-0"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-[var(--theme-border)]">
                              <button
                                type="button"
                                data-testid={`overview-lock-btn-${tab.id}`}
                                aria-pressed={isLocked}
                                onClick={() => toggleCanvasTabLock(tab.id)}
                                className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                                  isLocked
                                    ? 'border-amber-500/50 bg-amber-500/10 text-amber-600 dark:text-amber-300'
                                    : 'border-[var(--theme-border)] bg-[var(--theme-bg-base)] hover:border-amber-500/50 text-[var(--theme-text-secondary)]'
                                }`}
                              >
                                {isLocked ? (
                                  <Lock className="w-3 h-3" />
                                ) : (
                                  <Unlock className="w-3 h-3" />
                                )}
                                <span>{isLocked ? 'Locked' : 'Lock'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (isDocked) swapDockedCanvasTabToStage(tab.id);
                                  else moveTabBetweenSplitAndFloat(tab.id, 'split');
                                  onClose();
                                }}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[var(--theme-border)] bg-[var(--theme-bg-base)] hover:border-[var(--theme-accent)] text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                              >
                                <Columns2 className="w-3 h-3 text-emerald-500" /> Split
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  moveTabBetweenSplitAndFloat(tab.id, 'floating');
                                  onClose();
                                }}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[var(--theme-border)] bg-[var(--theme-bg-base)] hover:border-sky-500 text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                              >
                                <AppWindow className="w-3 h-3 text-sky-500" /> Float
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (isDocked) dismissDockedCanvasTabToIdle(tab.id);
                                  else parkCanvasTabToDock(tab.id);
                                }}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[var(--theme-border)] bg-[var(--theme-bg-base)] hover:border-cyan-500 text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                              >
                                <PanelBottom className="w-3 h-3 text-cyan-500" />
                                <span>{isDocked ? 'Undock' : 'Dock'}</span>
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              )}

              {/* Saved Study Groups / Workspace Presets */}
              {filteredPresets.length > 0 && (
                <section
                  data-testid="overview-presets-section"
                  className="space-y-3 pt-4 border-t border-[var(--theme-border)]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--theme-text-muted)]">
                      Saved Study Groups ({filteredPresets.length})
                    </h3>
                    <span className="text-[11px] text-[var(--theme-text-muted)]">
                      Instant layout restore &amp; snapshot update
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {filteredPresets.map((preset) => {
                      const splitCount = (preset.paneTabIds || []).filter(Boolean).length;
                      const floatCount =
                        preset.floatingWindows?.length ?? preset.floatingTabIds?.length ?? 0;
                      const dockCount = preset.dockedTabIds?.length ?? 0;
                      return (
                        <div
                          key={preset.id}
                          data-testid={`overview-preset-card-${preset.id}`}
                          className="rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] p-3.5 flex flex-col justify-between gap-2.5"
                        >
                          <div className="space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-bold text-[var(--theme-text-primary)] truncate">
                                {preset.name}
                              </span>
                              <span className="text-[10px] font-mono text-[var(--theme-text-muted)] shrink-0">
                                {preset.layoutMode}
                              </span>
                            </div>
                            <p className="text-[11px] text-[var(--theme-text-muted)] tabular-nums">
                              <span className="font-mono">{splitCount}</span> Split ·{' '}
                              <span className="font-mono">{floatCount}</span> Float ·{' '}
                              <span className="font-mono">{dockCount}</span> Docked
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 pt-2 border-t border-[var(--theme-border)]">
                            <button
                              type="button"
                              onClick={() => {
                                restoreWorkspacePreset(preset.id);
                                onClose();
                              }}
                              className="flex-1 h-7 rounded-md bg-[var(--theme-accent)] text-white text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                            >
                              Restore Group
                            </button>
                            <button
                              type="button"
                              onClick={() => updateWorkspacePresetSnapshot(preset.id)}
                              title="Update preset snapshot with current workspace"
                              aria-label={`Update ${preset.name} snapshot`}
                              className="h-7 w-7 rounded-md border border-[var(--theme-border)] bg-[var(--theme-bg-base)] hover:border-[var(--theme-accent)] inline-flex items-center justify-center text-[var(--theme-text-secondary)] cursor-pointer"
                            >
                              <RefreshCw className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteWorkspacePreset(preset.id)}
                              title="Delete saved study group"
                              aria-label={`Delete ${preset.name}`}
                              className="h-7 w-7 rounded-md border border-[var(--theme-border)] bg-[var(--theme-bg-base)] hover:border-rose-500/50 hover:text-rose-500 inline-flex items-center justify-center text-[var(--theme-text-muted)] cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
