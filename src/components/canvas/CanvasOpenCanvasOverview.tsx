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
  FilePlus2,
  FileText,
  GitBranch,
  HardDrive,
  HelpCircle,
  Layers,
  ListChecks,
  Lock,
  Maximize2,
  PenTool,
  Plus,
  Presentation,
  RotateCcw,
  Unlock,
  Youtube,
  X,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { isNativeAndroid } from '../../lib/androidBridge';
import { resolveVideoProgressKey } from '../../lib/canvasHelpers';
import type { WorkspaceBounds } from '../../lib/canvasWindowManager';
import {
  getDeviceMemorySnapshot,
  subscribeDeviceMemoryTelemetry,
  type DeviceMemorySnapshot,
} from '../../lib/deviceMemoryTelemetry';
import { deriveOpenCanvasStageState } from '../../lib/openCanvasEngine';
import {
  evaluateWindowLifecyclePlan,
  getWindowActivitySnapshot,
  subscribeWindowActivity,
  type WindowLifecycleTier,
} from '../../lib/windowLifecycleEngine';
import type { CanvasTab, CanvasTabKind } from '../../types/study';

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
    toggleLiveFullView,
    saveWorkspacePreset,
    moveTabBetweenSplitAndFloat,
    recoverOffscreenWindows,
    setLaunchpadMode,
    toggleMinimizeFloating,
    toggleCanvasTabLock,
    swapDockedCanvasTabToStage,
  } = useStudy();

  const [saveInputOpen, setSaveInputOpen] = useState(false);
  const [groupTitle, setGroupTitle] = useState('');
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
    if (tab.kind === 'doc') return view?.docPage ? `Page ${view.docPage}` : null;
    if (tab.kind === 'web' && tab.url) {
      try {
        return new URL(tab.url).hostname.replace(/^www\./, '');
      } catch {
        return null;
      }
    }
    if (tab.kind === 'note') {
      const n = noteMap.get(tab.entityId);
      const txt = (n?.plainText || '').replace(/\s+/g, ' ').trim();
      return txt ? txt.slice(0, 42) : null;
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
    const tierLabel = formatLifecycleLabel(lifecyclePlan.tierByTabId[tab.id]);

    return (
      <div
        key={`ov-split-${slotIndex}-${tab.id}`}
        data-testid={`overview-split-card-${tab.id}`}
        className={`rounded-2xl border p-4 flex flex-col justify-between gap-3 bg-[var(--theme-bg-surface)] transition-all ${
          isFocused
            ? 'border-[var(--theme-accent)] ring-2 ring-[var(--theme-accent)]/25 shadow-lg'
            : 'border-[var(--theme-border-strong)] hover:border-[var(--theme-accent)]/60'
        }`}
      >
        <button
          type="button"
          onClick={() => {
            focusOpenCanvasSlot(slotIndex);
            onClose();
          }}
          className="text-left space-y-1.5 cursor-pointer group"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider text-[var(--theme-accent)]">
              <span className="px-1.5 py-0.5 rounded bg-[var(--theme-accent)]/12 font-mono tabular-nums">
                Slot {slotIndex + 1}
              </span>
              <span>{roleLabel}</span>
            </span>
            <span className="text-[11px] font-medium text-[var(--theme-text-muted)]">
              {isLocked ? 'Locked' : tierLabel}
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

        <div className="flex flex-wrap items-center gap-1.5 pt-2.5 border-t border-[var(--theme-border)]">
          <button
            type="button"
            data-testid={`overview-lock-btn-${tab.id}`}
            aria-pressed={isLocked}
            onClick={() => toggleCanvasTabLock(tab.id)}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer whitespace-nowrap transition-colors ${
              isLocked
                ? 'border-amber-500/50 bg-amber-500/12 text-amber-600 dark:text-amber-300'
                : 'border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] hover:border-amber-500/60 text-[var(--theme-text-secondary)]'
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
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] hover:border-[var(--theme-accent)] text-[11px] font-semibold cursor-pointer whitespace-nowrap"
          >
            <Maximize2 className="w-3 h-3" /> Focus Solo
          </button>
          <button
            type="button"
            onClick={() => moveTabBetweenSplitAndFloat(tab.id, 'floating')}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] hover:border-sky-500 text-[11px] font-semibold cursor-pointer whitespace-nowrap"
          >
            <AppWindow className="w-3 h-3 text-sky-500" /> Float Window
          </button>
        </div>
      </div>
    );
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Open Canvas Four-Finger Bird's-Eye Overview"
      data-testid="open-canvas-overview-modal"
      onClick={onClose}
      className="fixed inset-0 z-[92] bg-slate-950/75 backdrop-blur-md flex items-center justify-center p-3 sm:p-6 animate-in fade-in duration-150"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-5xl max-h-[90vh] rounded-3xl border border-[var(--theme-border-strong)] bg-[var(--theme-bg-app)]/95 shadow-2xl flex flex-col overflow-hidden"
      >
        <header className="px-5 py-3.5 border-b border-[var(--theme-border)] bg-[var(--theme-bg-surface)] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2 className="font-display text-base font-bold text-[var(--theme-text-primary)] tracking-tight">
              Open Canvas Bird&rsquo;s-Eye Overview
            </h2>
            <p className="text-xs text-[var(--theme-text-muted)] tabular-nums">
              {derived.splitTabIds.length}/3 Split · {derived.floatingWindows.length} Floating ·{' '}
              {deviceMemory.summaryLabel} · {deviceMemory.pressureLabel}
            </p>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap shrink-0">
            {derived.splitTabIds.length >= 2 && (
              <>
                <button
                  type="button"
                  data-testid="overview-enter-live-full-btn"
                  onClick={() => {
                    toggleLiveFullView(true);
                    onClose();
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--theme-accent)]/40 bg-[var(--theme-accent)]/10 text-[var(--theme-accent)] hover:bg-[var(--theme-accent)] hover:text-white text-xs font-semibold cursor-pointer whitespace-nowrap transition-colors"
                >
                  <Expand className="w-3.5 h-3.5" /> Live Full-View
                </button>
                <button
                  type="button"
                  data-testid="overview-switch-sides-btn"
                  onClick={() => switchOpenCanvasSides('horizontal')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] hover:border-[var(--theme-accent)] text-xs font-semibold cursor-pointer whitespace-nowrap"
                >
                  <ArrowLeftRight className="w-3.5 h-3.5 text-[var(--theme-accent)]" /> Switch Sides
                </button>
              </>
            )}
            {derived.splitTabIds.length === 3 && (
              <button
                type="button"
                data-testid="overview-swap-bottom-btn"
                onClick={() => switchOpenCanvasSides('vertical')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] hover:border-[var(--theme-accent)] text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                <ArrowUpDown className="w-3.5 h-3.5 text-violet-500" /> Swap w/ Bottom
              </button>
            )}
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
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] hover:border-[var(--theme-accent)] text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                <BookmarkPlus className="w-3.5 h-3.5 text-indigo-500" /> Save Group
              </button>
            )}
            {derived.floatingWindows.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  recoverOffscreenWindows();
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Center Floating
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                onClose();
                setLaunchpadMode('modal');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--theme-accent)] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" /> App Manager
            </button>
            <button
              type="button"
              aria-label="Close Overview"
              onClick={onClose}
              className="p-1.5 rounded-xl hover:bg-[var(--theme-bg-elevated)] text-[var(--theme-text-secondary)] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </header>

        {saveInputOpen && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              saveWorkspacePreset(groupTitle.trim() || 'Study Group');
              setSaveInputOpen(false);
            }}
            className="px-5 py-2.5 border-b border-[var(--theme-border)] bg-[var(--theme-bg-elevated)]/70 flex flex-wrap items-center gap-2 shrink-0"
          >
            <input
              type="text"
              autoFocus
              value={groupTitle}
              onChange={(e) => setGroupTitle(e.target.value)}
              placeholder="Name this study group..."
              className="flex-1 min-w-[200px] px-3 py-1.5 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-xs"
            />
            <button
              type="submit"
              className="px-3 py-1.5 rounded-xl bg-[var(--theme-accent)] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              Save Study Group
            </button>
          </form>
        )}

        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          {derived.splitTabIds.length === 0 &&
          derived.floatingWindows.length === 0 &&
          parkedOrIdleTabs.length === 0 ? (
            <div className="py-12 text-center space-y-3">
              <Compass className="w-8 h-8 text-[var(--theme-accent)] mx-auto" />
              <p className="text-sm font-medium text-[var(--theme-text-secondary)]">
                No open windows yet. Launch any study material from Launchpad.
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  setLaunchpadMode('modal');
                }}
                className="px-4 py-2 rounded-xl bg-[var(--theme-accent)] text-white text-xs font-semibold cursor-pointer"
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

              {/* Split Stage Bird's-Eye Representation */}
              <section className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--theme-text-muted)]">
                    Open Canvas Split Stage ({derived.splitTabIds.length}/3)
                  </h3>
                  <span className="text-[11px] text-[var(--theme-text-muted)]">
                    Click any card to focus · Lock any window to keep it awake
                  </span>
                </div>

                {derived.splitTabIds.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-[var(--theme-border)] p-6 text-center text-xs text-[var(--theme-text-muted)]">
                    Split stage empty — move any Floating window to Split or open a material from Launchpad.
                  </div>
                ) : derived.splitTabIds.length === 1 ? (
                  <div className="grid grid-cols-1">
                    {renderSplitSlotCard(derived.splitTabIds[0], 0, 'Focus View')}
                  </div>
                ) : derived.splitTabIds.length === 2 ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                    {renderSplitSlotCard(
                      derived.splitTabIds[0],
                      0,
                      derived.twoSplitVirtualActive ? 'Left Virtual Window' : 'Left Split'
                    )}
                    {renderSplitSlotCard(
                      derived.splitTabIds[1],
                      1,
                      derived.twoSplitVirtualActive ? 'Right Virtual Window' : 'Right Split'
                    )}
                  </div>
                ) : (
                  <div className="space-y-3.5">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                      {renderSplitSlotCard(derived.splitTabIds[0], 0, 'Top Left')}
                      {renderSplitSlotCard(derived.splitTabIds[1], 1, 'Top Right')}
                    </div>
                    <div>
                      {renderSplitSlotCard(derived.splitTabIds[2], 2, 'Off-Screen Bottom Peek')}
                    </div>
                  </div>
                )}
              </section>

              {/* Floating Windows Bird's-Eye Grid */}
              {derived.floatingWindows.length > 0 && (
                <section className="space-y-3 pt-4 border-t border-[var(--theme-border)]">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--theme-text-muted)]">
                    Desktop Floating Windows ({derived.floatingWindows.length})
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {derived.floatingWindows.map((fw) => {
                      const tab = tabMap.get(fw.tabId);
                      if (!tab) return null;
                      const isLocked = lockedTabIdSet.has(tab.id);
                      const tierLabel = formatLifecycleLabel(lifecyclePlan.tierByTabId[tab.id]);
                      return (
                        <div
                          key={`ov-float-${fw.tabId}`}
                          data-testid={`overview-float-card-${fw.tabId}`}
                          className="rounded-2xl border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] p-3.5 flex flex-col justify-between gap-2.5"
                        >
                          <div className="space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[10.5px] font-bold uppercase tracking-wider text-sky-500">
                                {fw.minimized ? 'Edge Sidebar Rail' : 'Floating Window'}
                              </span>
                              <span className="text-[10.5px] font-medium text-[var(--theme-text-muted)] tabular-nums">
                                {isLocked ? 'Locked' : tierLabel} · {Math.round(fw.w)}×{Math.round(fw.h)}
                              </span>
                            </div>
                            <div className="flex items-center gap-2">
                              {kindIcon(tab.kind)}
                              <span className="text-xs font-bold truncate">{tab.title}</span>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-[var(--theme-border)]">
                            <button
                              type="button"
                              data-testid={`overview-lock-btn-${tab.id}`}
                              aria-pressed={isLocked}
                              onClick={() => toggleCanvasTabLock(tab.id)}
                              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                                isLocked
                                  ? 'border-amber-500/50 bg-amber-500/12 text-amber-600 dark:text-amber-300'
                                  : 'border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] hover:border-amber-500/60 text-[var(--theme-text-secondary)]'
                              }`}
                            >
                              {isLocked ? (
                                <Lock className="w-3 h-3" />
                              ) : (
                                <Unlock className="w-3 h-3" />
                              )}
                              <span>{isLocked ? 'Locked' : 'Lock'}</span>
                            </button>
                            {fw.minimized && (
                              <button
                                type="button"
                                onClick={() => {
                                  toggleMinimizeFloating(fw.tabId);
                                  onClose();
                                }}
                                className="px-2 py-1 rounded-lg bg-sky-600 text-white text-[11px] font-semibold cursor-pointer"
                              >
                                Restore
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                moveTabBetweenSplitAndFloat(fw.tabId, 'split');
                                onClose();
                              }}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] hover:border-[var(--theme-accent)] text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                            >
                              <Columns2 className="w-3 h-3 text-emerald-500" /> Split
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                moveTabBetweenSplitAndFloat(fw.tabId, 'focus');
                                onClose();
                              }}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] hover:border-[var(--theme-accent)] text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                            >
                              <Maximize2 className="w-3 h-3 text-indigo-500" /> Focus Solo
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Docked & Idle Windows Grid */}
              {parkedOrIdleTabs.length > 0 && (
                <section className="space-y-3 pt-4 border-t border-[var(--theme-border)]">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--theme-text-muted)]">
                    Bottom Dock &amp; Idle Tabs ({parkedOrIdleTabs.length})
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {parkedOrIdleTabs.map((tab) => {
                      const isLocked = lockedTabIdSet.has(tab.id);
                      const isDocked = dockedIdSet.has(tab.id);
                      const tierLabel = formatLifecycleLabel(lifecyclePlan.tierByTabId[tab.id]);
                      return (
                        <div
                          key={`ov-parked-${tab.id}`}
                          data-testid={`overview-parked-card-${tab.id}`}
                          className="rounded-2xl border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] p-3.5 flex flex-col justify-between gap-2.5"
                        >
                          <div className="space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[10.5px] font-bold uppercase tracking-wider text-indigo-500">
                                {isDocked ? 'Bottom Dock' : 'Idle Tab'}
                              </span>
                              <span className="text-[10.5px] font-medium text-[var(--theme-text-muted)]">
                                {isLocked ? 'Locked' : tierLabel}
                              </span>
                            </div>
                            <div className="flex items-center gap-2">
                              {kindIcon(tab.kind)}
                              <span className="text-xs font-bold truncate">{tab.title}</span>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-[var(--theme-border)]">
                            <button
                              type="button"
                              data-testid={`overview-lock-btn-${tab.id}`}
                              aria-pressed={isLocked}
                              onClick={() => toggleCanvasTabLock(tab.id)}
                              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                                isLocked
                                  ? 'border-amber-500/50 bg-amber-500/12 text-amber-600 dark:text-amber-300'
                                  : 'border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] hover:border-amber-500/60 text-[var(--theme-text-secondary)]'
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
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] hover:border-[var(--theme-accent)] text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                            >
                              <Columns2 className="w-3 h-3 text-emerald-500" /> Open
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
