import React, { useMemo, useState } from 'react';
import {
  AppWindow,
  ArrowLeftRight,
  ArrowRight,
  BookOpen,
  ChevronDown,
  ChevronUp,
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
  PenTool,
  Presentation,
  X,
  Youtube,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { resolveVideoProgressKey } from '../../lib/canvasHelpers';
import type { CanvasTab, CanvasTabKind } from '../../types/study';

interface CanvasSupportingShelfProps {
  supportingTabIds: string[];
  overflowAdaptedIds?: string[];
  onDragTabStart?: (tabId: string) => void;
  onDragTabEnd?: () => void;
}

export function CanvasSupportingShelf({
  supportingTabIds,
  overflowAdaptedIds = [],
  onDragTabStart,
  onDragTabEnd,
}: CanvasSupportingShelfProps) {
  const {
    notes,
    canvasWorkspace,
    promoteSupportingTab,
    moveTabToExtended,
    floatCanvasTab,
    closeCanvasTab,
    setWindowNavigatorOpen,
  } = useStudy();

  const [collapsed, setCollapsed] = useState(false);

  const tabMap = useMemo(
    () => new Map(canvasWorkspace.tabs.map((t) => [t.id, t])),
    [canvasWorkspace.tabs]
  );

  const noteMap = useMemo(
    () => new Map(notes.map((n) => [n.id, n])),
    [notes]
  );

  const boardMap = useMemo(
    () => new Map((canvasWorkspace.boards || []).map((b) => [b.id, b])),
    [canvasWorkspace.boards]
  );

  const combinedIds = useMemo(() => {
    const seen = new Set<string>();
    const out: Array<{ id: string; isOverflow: boolean }> = [];
    for (const id of overflowAdaptedIds) {
      if (!seen.has(id) && tabMap.has(id)) {
        seen.add(id);
        out.push({ id, isOverflow: true });
      }
    }
    for (const id of supportingTabIds) {
      if (!seen.has(id) && tabMap.has(id)) {
        seen.add(id);
        out.push({ id, isOverflow: false });
      }
    }
    return out;
  }, [overflowAdaptedIds, supportingTabIds, tabMap]);

  if (combinedIds.length === 0) return null;

  const hibernatedSet = new Set(canvasWorkspace.hibernatedTabIds || []);

  const formatDuration = (sec?: number) => {
    if (!sec || sec <= 0) return '';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${String(s).padStart(2, '0')}`;
  };

  const getContinuityHint = (tab: CanvasTab) => {
    const view = canvasWorkspace.tabViewStates?.[tab.id];
    if (tab.kind === 'youtube') {
      const sess = canvasWorkspace.videoSessions?.[resolveVideoProgressKey(tab)];
      const ts = formatDuration(sess?.seconds);
      return ts ? `@ ${ts}` : 'Video';
    }
    if (tab.kind === 'doc') {
      return view?.docPage ? `p.${view.docPage}` : 'Document';
    }
    if (tab.kind === 'web') {
      const idx = view?.webHistoryIndex ?? -1;
      const raw = (view?.webHistory && idx >= 0 ? view.webHistory[idx] : undefined) || tab.url;
      if (!raw) return 'Browser';
      try {
        return new URL(raw).hostname.replace(/^www\./, '');
      } catch {
        return 'Web';
      }
    }
    if (tab.kind === 'note') {
      const note = noteMap.get(tab.entityId);
      const plain = (note?.plainText || '').replace(/\s+/g, ' ').trim();
      return plain ? plain.slice(0, 28) : 'Note';
    }
    if (tab.kind === 'spatial') {
      const board = boardMap.get(tab.entityId);
      return board ? `${board.cards.length} cards` : 'Spatial';
    }
    return tab.kind.toUpperCase();
  };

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

  return (
    <section
      aria-label="Supporting Workspace Shelf"
      data-testid="canvas-supporting-shelf"
      className="border-t border-[var(--theme-border)] bg-[var(--theme-bg-surface)] shrink-0"
    >
      <div className="px-3 h-8 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            aria-expanded={!collapsed}
            className="inline-flex items-center gap-1.5 min-w-0 text-[11px] font-semibold text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] cursor-pointer whitespace-nowrap"
          >
            {collapsed ? <ChevronUp className="w-3.5 h-3.5 shrink-0" /> : <ChevronDown className="w-3.5 h-3.5 shrink-0" />}
            <span className="truncate">Supporting Workspace</span>
            <span className="text-[var(--theme-text-muted)] tabular-nums shrink-0">({combinedIds.length})</span>
          </button>
          {overflowAdaptedIds.length > 0 && (
            <span className="text-[11px] text-[var(--theme-text-muted)] truncate hidden sm:inline">
              · {overflowAdaptedIds.length} adapted from split for viewport fit
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => setWindowNavigatorOpen(true)}
          className="text-[11px] font-medium text-[var(--theme-text-muted)] hover:text-[var(--theme-accent)] cursor-pointer whitespace-nowrap shrink-0"
        >
          All Windows →
        </button>
      </div>

      {!collapsed && (
        <div className="px-3 pb-2 flex items-center gap-2 overflow-x-auto scrollbar-none">
          {combinedIds.map(({ id, isOverflow }) => {
            const tab = tabMap.get(id);
            if (!tab) return null;
            const isPlayingVideo =
              tab.kind === 'youtube' &&
              canvasWorkspace.videoSessions?.[resolveVideoProgressKey(tab)]?.playbackState === 'playing';
            const isHibernated = hibernatedSet.has(tab.id) && !isPlayingVideo;
            const continuityHint = getContinuityHint(tab);

            return (
              <div
                key={tab.id}
                draggable
                data-testid={`supporting-item-${tab.id}`}
                onDragStart={(e) => {
                  e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer.setData('text/BeliverStudioTabId', tab.id);
                  onDragTabStart?.(tab.id);
                }}
                onDragEnd={() => onDragTabEnd?.()}
                className="group flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] hover:border-[var(--theme-border-strong)] shrink-0 max-w-[320px] cursor-grab active:cursor-grabbing"
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  {iconForKind(tab.kind)}
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-[var(--theme-text-primary)] truncate max-w-[140px]">
                      {tab.title}
                    </div>
                    <div className="text-[10.5px] text-[var(--theme-text-muted)] truncate whitespace-nowrap tabular-nums">
                      {continuityHint}
                      {isOverflow ? ' · Viewport fit' : ''}
                      {isPlayingVideo ? ' · Playing' : isHibernated ? ' · Sleeping' : ''}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-0.5 shrink-0 pl-1 border-l border-[var(--theme-border)]">
                  <button
                    type="button"
                    data-testid={`supporting-focus-${tab.id}`}
                    onClick={() => promoteSupportingTab(tab.id, 'focus')}
                    aria-label={`Focus ${tab.title}`}
                    title="Focus exclusively on stage"
                    className="p-1 rounded text-[var(--theme-text-secondary)] hover:text-[var(--theme-accent)] hover:bg-[var(--theme-bg-surface)] cursor-pointer"
                  >
                    <Maximize2 className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    data-testid={`supporting-swap-${tab.id}`}
                    onClick={() => promoteSupportingTab(tab.id, 'swap-primary')}
                    aria-label={`Swap primary with ${tab.title}`}
                    title="Swap with active primary pane"
                    className="p-1 rounded text-[var(--theme-text-secondary)] hover:text-[var(--theme-accent)] hover:bg-[var(--theme-bg-surface)] cursor-pointer"
                  >
                    <ArrowLeftRight className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    data-testid={`supporting-split-${tab.id}`}
                    onClick={() => promoteSupportingTab(tab.id, 'split')}
                    aria-label={`Add ${tab.title} to split`}
                    title="Add into split stage"
                    className="p-1 rounded text-[var(--theme-text-secondary)] hover:text-[var(--theme-accent)] hover:bg-[var(--theme-bg-surface)] cursor-pointer"
                  >
                    <Columns2 className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    data-testid={`supporting-extended-${tab.id}`}
                    onClick={() => moveTabToExtended(tab.id, { wing: 'right', reveal: true })}
                    aria-label={`Move ${tab.title} to Extended Canvas`}
                    title="Open in Extended Canvas (Right Wing)"
                    className="touch-hitbox p-1 rounded text-[var(--theme-text-secondary)] hover:text-[var(--theme-accent)] hover:bg-[var(--theme-bg-surface)] cursor-pointer"
                  >
                    <ArrowRight className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    data-testid={`supporting-float-${tab.id}`}
                    onClick={() => floatCanvasTab(tab.id)}
                    aria-label={`Float ${tab.title}`}
                    title="Open as floating window"
                    className="touch-hitbox p-1 rounded text-[var(--theme-text-secondary)] hover:text-[var(--theme-accent)] hover:bg-[var(--theme-bg-surface)] cursor-pointer"
                  >
                    <AppWindow className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => closeCanvasTab(tab.id)}
                    aria-label={`Close ${tab.title}`}
                    title="Close window"
                    className="p-1 rounded text-[var(--theme-text-muted)] hover:text-rose-500 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
