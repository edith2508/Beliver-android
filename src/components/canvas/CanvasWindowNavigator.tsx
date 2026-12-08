import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AppWindow,
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowRight,
  BookOpen,
  Columns2,
  Compass,
  FilePlus2,
  FileText,
  GitBranch,
  HardDrive,
  HelpCircle,
  Layers,
  ListChecks,
  Maximize2,
  MoveHorizontal,
  PenTool,
  Presentation,
  RotateCcw,
  Search,
  X,
  Youtube,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { collectSplitLeaves } from '../../lib/canvasFluidEngine';
import { resolveVideoProgressKey } from '../../lib/canvasHelpers';
import type { CanvasTab, CanvasTabKind } from '../../types/study';

interface CanvasWindowNavigatorProps {
  open: boolean;
  onClose: () => void;
}

type NavFilter = 'all' | 'notes' | 'media' | 'practice' | 'spatial';

export function CanvasWindowNavigator({ open, onClose }: CanvasWindowNavigatorProps) {
  const {
    canvasWorkspace,
    promoteSupportingTab,
    moveTabToSupporting,
    moveTabToExtended,
    promoteExtendedTab,
    revealExtendedWindow,
    recoverOffscreenWindows,
    floatCanvasTab,
    dockCanvasWindow,
    toggleMinimizeFloating,
    bringFloatingWindowFront,
    closeCanvasTab,
    setActiveSplitLeaf,
    unhibernateTab,
  } = useStudy();

  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<NavFilter>('all');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => inputRef.current?.focus(), 30);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  const tabMap = useMemo(
    () => new Map(canvasWorkspace.tabs.map((t) => [t.id, t])),
    [canvasWorkspace.tabs]
  );

  const stageLeaves = useMemo(
    () => collectSplitLeaves(canvasWorkspace.splitTree),
    [canvasWorkspace.splitTree]
  );

  const stageTabIds = useMemo(
    () => new Set(stageLeaves.map((l) => l.tabId).filter((id): id is string => Boolean(id))),
    [stageLeaves]
  );

  const floatingList = canvasWorkspace.floatingWindows || [];
  const extendedList = canvasWorkspace.extendedWindows || [];
  const activeFloating = floatingList.filter((f) => !f.minimized && tabMap.has(f.tabId));
  const minimizedFloating = floatingList.filter((f) => f.minimized && tabMap.has(f.tabId));

  const extendedEntries = useMemo(
    () =>
      extendedList
        .map((ew) => ({ ew, tab: tabMap.get(ew.tabId)! }))
        .filter((x) => Boolean(x.tab)),
    [extendedList, tabMap]
  );

  const supportingTabs = useMemo(() => {
    const ids = canvasWorkspace.supportingTabIds || [];
    const floatIds = new Set(floatingList.map((f) => f.tabId));
    const extIds = new Set(extendedList.map((e) => e.tabId));
    const list: CanvasTab[] = [];
    const seen = new Set<string>();
    for (const id of ids) {
      const t = tabMap.get(id);
      if (t && !stageTabIds.has(id) && !floatIds.has(id) && !extIds.has(id) && !seen.has(id)) {
        seen.add(id);
        list.push(t);
      }
    }
    return list;
  }, [canvasWorkspace.supportingTabIds, extendedList, floatingList, stageTabIds, tabMap]);

  if (!open) return null;

  const matchesFilter = (tab: CanvasTab) => {
    const q = query.trim().toLowerCase();
    if (q && !tab.title.toLowerCase().includes(q) && !tab.kind.toLowerCase().includes(q)) {
      return false;
    }
    if (filter === 'all') return true;
    if (filter === 'notes') return tab.kind === 'note' || tab.kind === 'a4';
    if (filter === 'media') return tab.kind === 'youtube' || tab.kind === 'web' || tab.kind === 'doc';
    if (filter === 'practice') {
      return (
        tab.kind === 'flashcard' ||
        tab.kind === 'mcq' ||
        tab.kind === 'quiz' ||
        tab.kind === 'mindmap' ||
        tab.kind === 'slides' ||
        tab.kind === 'cheatsheet'
      );
    }
    return tab.kind === 'spatial';
  };

  const iconForKind = (kind: CanvasTabKind) => {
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
    if (kind === 'launchpad') return <Compass className="w-4 h-4 text-cyan-500 shrink-0" />;
    return <FilePlus2 className="w-4 h-4 text-indigo-500 shrink-0" />;
  };

  const hibernatedSet = new Set(canvasWorkspace.hibernatedTabIds || []);

  const stageItems = stageLeaves
    .map((l) => ({ leafId: l.id, tab: l.tabId ? tabMap.get(l.tabId) || null : null }))
    .filter((entry): entry is { leafId: string; tab: CanvasTab } => Boolean(entry.tab && matchesFilter(entry.tab)));

  const filteredSupporting = supportingTabs.filter(matchesFilter);
  const filteredExtended = extendedEntries.filter((x) => matchesFilter(x.tab));
  const filteredActiveFloat = activeFloating
    .map((f) => ({ fw: f, tab: tabMap.get(f.tabId)! }))
    .filter((x) => Boolean(x.tab && matchesFilter(x.tab)));
  const filteredMinFloat = minimizedFloating
    .map((f) => ({ fw: f, tab: tabMap.get(f.tabId)! }))
    .filter((x) => Boolean(x.tab && matchesFilter(x.tab)));

  const renderWindowCard = (
    tab: CanvasTab,
    locationLabel: string,
    actions: React.ReactNode
  ) => {
    const isPlayingVideo =
      tab.kind === 'youtube' &&
      canvasWorkspace.videoSessions?.[resolveVideoProgressKey(tab)]?.playbackState === 'playing';
    const isSleeping = hibernatedSet.has(tab.id) && !isPlayingVideo;

    return (
      <div
        key={`${locationLabel}-${tab.id}`}
        className="rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] p-3 flex flex-col gap-2.5"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            {iconForKind(tab.kind)}
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[var(--theme-text-primary)] truncate">
                {tab.title}
              </div>
              <div className="text-[11px] text-[var(--theme-text-muted)]">
                {tab.kind.toUpperCase()} · {locationLabel}
                {isPlayingVideo ? ' · Playing' : isSleeping ? ' · Sleeping' : ''}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => closeCanvasTab(tab.id)}
            aria-label={`Close window ${tab.title}`}
            className="p-1 rounded text-[var(--theme-text-muted)] hover:text-rose-500 cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">{actions}</div>
      </div>
    );
  };

  const totalCount =
    stageLeaves.filter((l) => l.tabId && tabMap.has(l.tabId)).length +
    extendedEntries.length +
    supportingTabs.length +
    activeFloating.length +
    minimizedFloating.length;

  const leftExt = extendedEntries.filter((x) => x.ew.wing === 'left');
  const rightExt = extendedEntries.filter((x) => x.ew.wing === 'right');

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Workspace Window Navigator"
      data-testid="canvas-window-navigator"
      onClick={onClose}
      className="fixed inset-0 z-[88] bg-slate-950/75 flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl max-h-[86vh] rounded-2xl border border-[var(--theme-border-strong)] bg-[var(--theme-bg-surface)] shadow-2xl flex flex-col overflow-hidden"
      >
        <div className="px-4 py-3 border-b border-[var(--theme-border)] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-[var(--theme-accent)]" />
            <h2 className="text-sm font-bold text-[var(--theme-text-primary)]">
              Window Navigator
            </h2>
            <span className="text-xs text-[var(--theme-text-muted)] tabular-nums">
              {totalCount} open
            </span>
          </div>

          <div className="flex items-center gap-2 flex-1 max-w-md min-w-[200px]">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-[var(--theme-text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter open windows..."
                className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-xs focus:outline-none focus:border-[var(--theme-accent)]"
              />
            </div>
            <button
              type="button"
              data-testid="navigator-recover-windows-btn"
              onClick={() => {
                recoverOffscreenWindows();
                onClose();
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] hover:border-[var(--theme-accent)] text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0"
              title="Bring all offscreen floating and extended windows back to center"
            >
              <RotateCcw className="w-3.5 h-3.5 text-amber-500" />
              <span className="hidden sm:inline">Recover</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Window Navigator"
              className="p-1.5 rounded-lg border border-[var(--theme-border)] text-[var(--theme-text-muted)] hover:text-[var(--theme-text-primary)] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Category Filter Tabs */}
        <div className="px-4 py-2 border-b border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] flex items-center gap-1.5 overflow-x-auto scrollbar-none shrink-0">
          {(
            [
              { id: 'all', label: 'All Windows' },
              { id: 'notes', label: 'Notes & A4' },
              { id: 'media', label: 'Video, Docs & Web' },
              { id: 'practice', label: 'Practice Tools' },
              { id: 'spatial', label: 'Spatial Desks' },
            ] as Array<{ id: NavFilter; label: string }>
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer whitespace-nowrap shrink-0 ${
                filter === f.id
                  ? 'bg-[var(--theme-accent)] text-white'
                  : 'text-[var(--theme-text-secondary)] hover:bg-[var(--theme-bg-surface)]'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-5">
          {/* Interactive Spatial Mini-Map */}
          <section
            data-testid="navigator-spatial-minimap"
            className="rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)]/60 p-3 space-y-2"
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--theme-text-muted)]">
                Virtual Canvas Spatial Mini-Map
              </span>
              <span className="text-[11px] text-[var(--theme-text-muted)] tabular-nums">
                Active: {canvasWorkspace.virtualViewport?.activeWing || 'center'}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] p-2 space-y-1">
                <div className="text-[10.5px] font-semibold text-[var(--theme-text-muted)]">
                  Left Wing ({leftExt.length})
                </div>
                {leftExt.length === 0 ? (
                  <div className="text-[10.5px] text-[var(--theme-text-muted)] opacity-60">Empty</div>
                ) : (
                  leftExt.map(({ tab }) => (
                    <button
                      key={`mm-l-${tab.id}`}
                      type="button"
                      onClick={() => {
                        unhibernateTab(tab.id);
                        revealExtendedWindow(tab.id);
                        onClose();
                      }}
                      className="w-full text-left px-1.5 py-1 rounded bg-[var(--theme-bg-elevated)] hover:text-[var(--theme-accent)] text-[11px] font-medium truncate cursor-pointer"
                    >
                      {tab.title}
                    </button>
                  ))
                )}
              </div>

              <div className="rounded-lg border border-[var(--theme-accent)]/60 bg-indigo-500/5 p-2 space-y-1">
                <button
                  type="button"
                  onClick={() => {
                    revealExtendedWindow(null);
                    onClose();
                  }}
                  className="text-[10.5px] font-bold text-[var(--theme-accent)] hover:underline cursor-pointer"
                >
                  Center Stage ({stageItems.length})
                </button>
                {stageItems.map(({ leafId, tab }) => (
                  <button
                    key={`mm-c-${leafId}`}
                    type="button"
                    onClick={() => {
                      setActiveSplitLeaf(leafId);
                      revealExtendedWindow(null);
                      unhibernateTab(tab.id);
                      onClose();
                    }}
                    className="w-full text-left px-1.5 py-1 rounded bg-[var(--theme-bg-surface)] text-[11px] font-semibold truncate cursor-pointer"
                  >
                    {tab.title}
                  </button>
                ))}
              </div>

              <div className="rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] p-2 space-y-1">
                <div className="text-[10.5px] font-semibold text-[var(--theme-text-muted)]">
                  Right Wing ({rightExt.length})
                </div>
                {rightExt.length === 0 ? (
                  <div className="text-[10.5px] text-[var(--theme-text-muted)] opacity-60">Empty</div>
                ) : (
                  rightExt.map(({ tab }) => (
                    <button
                      key={`mm-r-${tab.id}`}
                      type="button"
                      onClick={() => {
                        unhibernateTab(tab.id);
                        revealExtendedWindow(tab.id);
                        onClose();
                      }}
                      className="w-full text-left px-1.5 py-1 rounded bg-[var(--theme-bg-elevated)] hover:text-[var(--theme-accent)] text-[11px] font-medium truncate cursor-pointer"
                    >
                      {tab.title}
                    </button>
                  ))
                )}
              </div>
            </div>
          </section>

          {/* Group 1: Stage Panes */}
          <section className="space-y-2">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--theme-text-muted)]">
              Visible on Stage ({stageItems.length})
            </h3>
            {stageItems.length === 0 ? (
              <p className="text-xs text-[var(--theme-text-muted)] py-2">No visible stage windows match.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {stageItems.map(({ leafId, tab }) =>
                  renderWindowCard(
                    tab,
                    leafId === canvasWorkspace.activeSplitLeafId ? 'Primary Stage' : 'Split Pane',
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveSplitLeaf(leafId);
                          unhibernateTab(tab.id);
                          onClose();
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[var(--theme-accent)] text-white text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                      >
                        <Maximize2 className="w-3 h-3" /> Jump
                      </button>
                      <button
                        type="button"
                        onClick={() => moveTabToSupporting(tab.id)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-[11px] font-medium cursor-pointer whitespace-nowrap"
                      >
                        <ArrowDownToLine className="w-3 h-3" /> Supporting
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          floatCanvasTab(tab.id);
                          onClose();
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-[11px] font-medium cursor-pointer whitespace-nowrap"
                      >
                        <AppWindow className="w-3 h-3" /> Float
                      </button>
                    </>
                  )
                )}
              </div>
            )}
          </section>

          {/* Group 2: Supporting Workspace Shelf */}
          <section className="space-y-2">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--theme-text-muted)]">
              Supporting Shelf ({filteredSupporting.length})
            </h3>
            {filteredSupporting.length === 0 ? (
              <p className="text-xs text-[var(--theme-text-muted)] py-2">No windows currently in Supporting Shelf.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {filteredSupporting.map((tab) =>
                  renderWindowCard(
                    tab,
                    'Supporting',
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          unhibernateTab(tab.id);
                          promoteSupportingTab(tab.id, 'focus');
                          onClose();
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[var(--theme-accent)] text-white text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                      >
                        <Maximize2 className="w-3 h-3" /> Focus
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          unhibernateTab(tab.id);
                          promoteSupportingTab(tab.id, 'swap-primary');
                          onClose();
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-[11px] font-medium cursor-pointer whitespace-nowrap"
                      >
                        <ArrowLeftRight className="w-3 h-3" /> Swap
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          unhibernateTab(tab.id);
                          promoteSupportingTab(tab.id, 'split');
                          onClose();
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-[11px] font-medium cursor-pointer whitespace-nowrap"
                      >
                        <Columns2 className="w-3 h-3" /> Split
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          moveTabToExtended(tab.id, { wing: 'right', reveal: true });
                          onClose();
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-[11px] font-medium cursor-pointer whitespace-nowrap"
                      >
                        <ArrowRight className="w-3 h-3" /> Extended
                      </button>
                    </>
                  )
                )}
              </div>
            )}
          </section>

          {/* Group 2: Extended Virtual Canvas Windows */}
          <section className="space-y-2" data-testid="navigator-extended-section">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--theme-text-muted)]">
              Extended Virtual Canvas ({filteredExtended.length})
            </h3>
            {filteredExtended.length === 0 ? (
              <p className="text-xs text-[var(--theme-text-muted)] py-2">
                No windows parked on Extended Canvas wings yet.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {filteredExtended.map(({ ew, tab }) =>
                  renderWindowCard(
                    tab,
                    `Extended ${ew.wing} · ${ew.w}×${ew.h}`,
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          unhibernateTab(tab.id);
                          revealExtendedWindow(tab.id);
                          onClose();
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[var(--theme-accent)] text-white text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                      >
                        <MoveHorizontal className="w-3 h-3" /> Reveal
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          promoteExtendedTab(tab.id, 'swap-primary');
                          onClose();
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-[11px] font-medium cursor-pointer whitespace-nowrap"
                      >
                        <ArrowLeftRight className="w-3 h-3" /> Swap
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          promoteExtendedTab(tab.id, 'split');
                          onClose();
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-[11px] font-medium cursor-pointer whitespace-nowrap"
                      >
                        <Columns2 className="w-3 h-3" /> Split
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          floatCanvasTab(tab.id);
                          onClose();
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-[11px] font-medium cursor-pointer whitespace-nowrap"
                      >
                        <AppWindow className="w-3 h-3" /> Float
                      </button>
                    </>
                  )
                )}
              </div>
            )}
          </section>

          {/* Group 3: Floating & Minimized Windows */}
          {(filteredActiveFloat.length > 0 || filteredMinFloat.length > 0) && (
            <section className="space-y-2">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--theme-text-muted)]">
                Floating &amp; Minimized ({filteredActiveFloat.length + filteredMinFloat.length})
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {[...filteredActiveFloat, ...filteredMinFloat].map(({ fw, tab }) =>
                  renderWindowCard(
                    tab,
                    fw.minimized ? 'Minimized Float' : 'Floating',
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          if (fw.minimized) toggleMinimizeFloating(tab.id);
                          bringFloatingWindowFront(tab.id);
                          onClose();
                        }}
                        className="px-2 py-1 rounded bg-[var(--theme-accent)] text-white text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                      >
                        {fw.minimized ? 'Restore' : 'Bring Front'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          dockCanvasWindow(tab.id);
                          onClose();
                        }}
                        className="px-2 py-1 rounded border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-[11px] font-medium cursor-pointer whitespace-nowrap"
                      >
                        Dock to Split
                      </button>
                    </>
                  )
                )}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
