import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AppWindow,
  ArrowUpRight,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Compass,
  FilePlus2,
  FileText,
  GitBranch,
  Globe,
  HardDrive,
  HelpCircle,
  Layers,
  ListChecks,
  Lock,
  LockOpen,
  PenTool,
  Pin,
  PinOff,
  Presentation,
  Trash2,
  X,
  Youtube,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import type { CanvasStudySettings, CanvasTab, CanvasTabKind } from '../../types/study';
import { shouldCollapseBottomDockOnOutsideTouch } from '../../lib/openCanvasEngine';
import { CanvasContextMenu, type CanvasContextMenuItem } from './CanvasContextMenu';
import {
  notifyWebDriveSlotsLayoutMoved,
  setNativeWebViewOverlayLock,
} from './webDriveSessionRegistry';

interface CanvasBottomDockProps {
  dockedTabs: CanvasTab[];
  settings: CanvasStudySettings;
  onDragTabStart?: (tabId: string) => void;
  onDragTabEnd?: () => void;
}

function dockIconForKind(kind: CanvasTabKind, url?: string) {
  if (kind === 'youtube') return <Youtube className="w-4 h-4 text-rose-500 shrink-0" />;
  if (kind === 'web') {
    if (url && (url.includes('drive.google.com') || url.includes('docs.google.com'))) {
      return <HardDrive className="w-4 h-4 text-sky-500 shrink-0" />;
    }
    return <Globe className="w-4 h-4 text-cyan-500 shrink-0" />;
  }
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

function dockMetaForKind(kind: CanvasTabKind, url?: string): { badge: string; accentClass: string } {
  if (kind === 'youtube') {
    return { badge: 'YOUTUBE', accentClass: 'text-rose-500 bg-rose-500/10 border-rose-500/25' };
  }
  if (kind === 'web') {
    if (url && (url.includes('drive.google.com') || url.includes('docs.google.com'))) {
      return { badge: 'DRIVE DOC', accentClass: 'text-sky-500 bg-sky-500/10 border-sky-500/25' };
    }
    return { badge: 'BROWSER', accentClass: 'text-cyan-500 bg-cyan-500/10 border-cyan-500/25' };
  }
  if (kind === 'doc') return { badge: 'PDF / DOC', accentClass: 'text-amber-500 bg-amber-500/10 border-amber-500/25' };
  if (kind === 'a4') return { badge: 'A4 SHEET', accentClass: 'text-emerald-500 bg-emerald-500/10 border-emerald-500/25' };
  if (kind === 'spatial') return { badge: 'SPATIAL', accentClass: 'text-teal-500 bg-teal-500/10 border-teal-500/25' };
  if (kind === 'flashcard') return { badge: 'CARDS', accentClass: 'text-violet-500 bg-violet-500/10 border-violet-500/25' };
  if (kind === 'mcq') return { badge: 'MCQ', accentClass: 'text-orange-500 bg-orange-500/10 border-orange-500/25' };
  if (kind === 'quiz') return { badge: 'QUIZ', accentClass: 'text-indigo-500 bg-indigo-500/10 border-indigo-500/25' };
  if (kind === 'mindmap') return { badge: 'MINDMAP', accentClass: 'text-emerald-500 bg-emerald-500/10 border-emerald-500/25' };
  if (kind === 'slides') return { badge: 'SLIDES', accentClass: 'text-sky-500 bg-sky-500/10 border-sky-500/25' };
  if (kind === 'cheatsheet') return { badge: 'CHEAT SHEET', accentClass: 'text-amber-500 bg-amber-500/10 border-amber-500/25' };
  return { badge: 'NOTE', accentClass: 'text-indigo-500 bg-indigo-500/10 border-indigo-500/25' };
}

export function CanvasBottomDock({
  dockedTabs,
  settings,
  onDragTabStart,
  onDragTabEnd,
}: CanvasBottomDockProps) {
  const {
    canvasWorkspace,
    swapDockedCanvasTabToStage,
    dismissDockedCanvasTabToIdle,
    clearAllDockedCanvasTabsToIdle,
    moveTabBetweenSplitAndFloat,
    toggleCanvasTabLock,
    updateCanvasSettings,
  } = useStudy();

  const lockedTabSet = useMemo(
    () => new Set(canvasWorkspace.lockedTabIds || []),
    [canvasWorkspace.lockedTabIds]
  );

  const [revealed, setRevealed] = useState(false);
  const [tileMenu, setTileMenu] = useState<{ tabId: string; x: number; y: number } | null>(null);
  const hoverTimerRef = useRef<number | null>(null);
  const hideTimerRef = useRef<number | null>(null);
  const swipeStartYRef = useRef<number | null>(null);
  const longPressTimerRef = useRef<number | null>(null);

  const clearTimers = useCallback(() => {
    if (hoverTimerRef.current !== null) {
      window.clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  }, []);

  // Reset revealed when dock empties so a later 0 -> 1 transition starts tucked neatly as upper arrow grab button
  useEffect(() => {
    if (dockedTabs.length === 0) {
      clearTimers();
      setRevealed(false);
      setTileMenu(null);
    }
  }, [clearTimers, dockedTabs.length]);

  useEffect(() => {
    return () => {
      clearTimers();
      if (longPressTimerRef.current !== null) {
        window.clearTimeout(longPressTimerRef.current);
      }
    };
  }, [clearTimers]);

  // Keyboard shortcut: Alt+D toggles dock reveal when parked screens exist
  useEffect(() => {
    if (dockedTabs.length === 0) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.altKey && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        setRevealed((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [dockedTabs.length]);

  // Auto-tuck when typing in an editor or when mobile software keyboard opens
  useEffect(() => {
    if (dockedTabs.length === 0 || settings.dockPinned) return;
    const onFocusIn = (e: FocusEvent) => {
      const el = e.target as HTMLElement | null;
      if (!el || el.closest('[data-testid="canvas-bottom-dock"]')) return;
      if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable) {
        setRevealed(false);
      }
    };
    const vv = window.visualViewport;
    const onViewportResize = () => {
      if (vv && window.innerHeight - vv.height > 140) {
        setRevealed(false);
      }
    };
    document.addEventListener('focusin', onFocusIn);
    vv?.addEventListener('resize', onViewportResize);
    return () => {
      document.removeEventListener('focusin', onFocusIn);
      vv?.removeEventListener('resize', onViewportResize);
    };
  }, [dockedTabs.length, settings.dockPinned]);

  // Collapse unpinned Bottom Dock immediately when user touches/clicks ANY part of the screen outside the dock (including iframes)
  useEffect(() => {
    const dockOpen = revealed || Boolean(tileMenu);
    if (settings.dockPinned || !dockOpen || dockedTabs.length === 0) return;
    const onOutsidePointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      const insideDock = Boolean(target?.closest('[data-testid="canvas-bottom-dock"]'));
      const insideDockMenu = Boolean(target?.closest('[data-testid="bottom-dock-context-menu"]'));
      if (
        shouldCollapseBottomDockOnOutsideTouch({
          dockPinned: settings.dockPinned,
          revealed: dockOpen,
          dockedCount: dockedTabs.length,
          insideDock,
          insideDockMenu,
        })
      ) {
        clearTimers();
        setTileMenu(null);
        setRevealed(false);
      }
    };
    const onWindowBlur = () => {
      // Clicking into a cross-origin iframe blurs the host window; collapse unpinned dock cleanly
      clearTimers();
      setTileMenu(null);
      setRevealed(false);
    };
    document.addEventListener('pointerdown', onOutsidePointerDown, true);
    window.addEventListener('blur', onWindowBlur);
    return () => {
      document.removeEventListener('pointerdown', onOutsidePointerDown, true);
      window.removeEventListener('blur', onWindowBlur);
    };
  }, [clearTimers, dockedTabs.length, revealed, settings.dockPinned, tileMenu]);

  const contextTab = tileMenu ? dockedTabs.find((t) => t.id === tileMenu.tabId) || null : null;

  const menuItems: CanvasContextMenuItem[] = useMemo(() => {
    if (!contextTab) return [];
    return [
      { id: 'dock-lbl', type: 'label', label: 'Parked Screen Actions' },
      {
        id: 'dock-s1',
        label: 'Swap into Screen 1 (Left / Top)',
        icon: <ArrowUpRight className="w-3.5 h-3.5 text-[var(--theme-accent)]" />,
        onSelect: () => {
          swapDockedCanvasTabToStage(contextTab.id, 0);
          if (!settings.dockPinned) setRevealed(false);
        },
      },
      {
        id: 'dock-s2',
        label: 'Swap into Screen 2 (Right / Bottom)',
        icon: <ArrowUpRight className="w-3.5 h-3.5 text-emerald-500" />,
        onSelect: () => {
          swapDockedCanvasTabToStage(contextTab.id, 1);
          if (!settings.dockPinned) setRevealed(false);
        },
      },
      {
        id: 'dock-float',
        label: 'Open as Floating Window',
        icon: <AppWindow className="w-3.5 h-3.5 text-sky-500" />,
        onSelect: () => {
          moveTabBetweenSplitAndFloat(contextTab.id, 'floating');
          if (!settings.dockPinned) setRevealed(false);
        },
      },
      {
        id: 'dock-lock-awake',
        label: lockedTabSet.has(contextTab.id)
          ? 'Unlock (Allow Auto-Sleep)'
          : 'Lock Awake (Keep in Memory)',
        icon: lockedTabSet.has(contextTab.id) ? (
          <Lock className="w-3.5 h-3.5 text-amber-500" />
        ) : (
          <LockOpen className="w-3.5 h-3.5 text-[var(--theme-text-muted)]" />
        ),
        checked: lockedTabSet.has(contextTab.id),
        onSelect: () => toggleCanvasTabLock(contextTab.id),
      },
      { id: 'dock-sep', type: 'separator' },
      {
        id: 'dock-idle',
        label: 'Move to Idle in Top Bar',
        icon: <Compass className="w-3.5 h-3.5 text-slate-400" />,
        onSelect: () => dismissDockedCanvasTabToIdle(contextTab.id),
      },
    ];
  }, [
    contextTab,
    dismissDockedCanvasTabToIdle,
    lockedTabSet,
    moveTabBetweenSplitAndFloat,
    settings.dockPinned,
    swapDockedCanvasTabToStage,
    toggleCanvasTabLock,
  ]);

  const isHoverExpanded =
    dockedTabs.length > 0 && !settings.dockPinned && settings.dockAutoHide && revealed;

  useEffect(() => {
    setNativeWebViewOverlayLock('canvas-bottom-dock-hover', isHoverExpanded);
    return () => {
      setNativeWebViewOverlayLock('canvas-bottom-dock-hover', false);
    };
  }, [isHoverExpanded]);

  const isExpanded = settings.dockPinned || !settings.dockAutoHide || revealed || Boolean(tileMenu);

  // Sync native Android WebView cutouts immediately whenever the Bottom Dock grab arrow or tray appears/changes
  useEffect(() => {
    const raf = window.requestAnimationFrame(() => {
      notifyWebDriveSlotsLayoutMoved();
    });
    return () => window.cancelAnimationFrame(raf);
  }, [dockedTabs.length, isExpanded]);

  if (dockedTabs.length === 0) return null;

  const handleMouseEnterZone = () => {
    clearTimers();
    if (isExpanded) return;
    hoverTimerRef.current = window.setTimeout(() => {
      hoverTimerRef.current = null;
      setRevealed(true);
    }, settings.dockHoverRevealMs);
  };

  const handleMouseLeaveZone = () => {
    clearTimers();
    if (settings.dockPinned || !settings.dockAutoHide || tileMenu) return;
    hideTimerRef.current = window.setTimeout(() => {
      hideTimerRef.current = null;
      setRevealed(false);
    }, 320);
  };

  return (
    <div
      data-testid="canvas-bottom-dock"
      data-dock-expanded={isExpanded ? 'true' : 'false'}
      onMouseEnter={handleMouseEnterZone}
      onMouseLeave={handleMouseLeaveZone}
      className="pointer-events-none absolute inset-x-0 bottom-0 z-[180] flex flex-col items-center justify-end px-2 pb-1.5 sm:pb-2.5"
    >
      {/* Tucked Centered Upper Arrow Hovering Button (replaces text "Dock" pill) */}
      {!isExpanded && (
        <button
          type="button"
          data-testid="canvas-bottom-dock-grab"
          aria-label={`Reveal Bottom Dock with ${dockedTabs.length} parked screen${dockedTabs.length === 1 ? '' : 's'}`}
          onClick={() => {
            clearTimers();
            setRevealed(true);
          }}
          onTouchStart={(e) => {
            swipeStartYRef.current = e.touches[0]?.clientY ?? null;
          }}
          onTouchMove={(e) => {
            if (swipeStartYRef.current === null) return;
            const dy = swipeStartYRef.current - (e.touches[0]?.clientY ?? swipeStartYRef.current);
            if (dy > 16) {
              swipeStartYRef.current = null;
              setRevealed(true);
            }
          }}
          onTouchEnd={() => {
            swipeStartYRef.current = null;
          }}
          className="group pointer-events-auto relative inline-flex items-center justify-center w-11 h-7 rounded-t-2xl rounded-b-lg border border-[var(--theme-border-strong)]/85 bg-[var(--theme-bg-surface)]/95 hover:bg-[var(--theme-bg-elevated)] backdrop-blur-md shadow-lg text-[var(--theme-text-secondary)] hover:text-[var(--theme-accent)] hover:border-[var(--theme-accent)] opacity-50 hover:opacity-85 focus-visible:opacity-95 cursor-pointer transition-all hover:-translate-y-0.5"
          title={`Hover, tap, swipe up, or press Alt+D to open Bottom Dock (${dockedTabs.length} parked)`}
        >
          <ChevronUp className="w-4 h-4 stroke-[2.5] transition-transform group-hover:-translate-y-0.5" />
          <span
            data-testid="canvas-bottom-dock-grab-count"
            className="absolute -top-1.5 -right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-[var(--theme-accent)] text-white text-[9.5px] font-bold inline-flex items-center justify-center shadow-xs tabular-nums"
          >
            {dockedTabs.length}
          </span>
        </button>
      )}

      {/* Expanded Hovering Glassmorphic Tray — Doubly Tall Symmetric Cards (h-24 / 96px cards) */}
      {isExpanded && (
        <div
          role="region"
          aria-label="Canvas Bottom Dock — Parked Screens"
          data-testid="canvas-bottom-dock-tray"
          className="pointer-events-auto max-w-[min(97vw,920px)] rounded-2xl border border-[var(--theme-border-strong)] bg-[var(--theme-bg-surface)]/95 backdrop-blur-2xl shadow-2xl px-3 py-2.5 flex items-stretch gap-2.5 transition-all"
        >
          {/* Symmetric Doubly-Tall Card Strip */}
          <div className="flex items-stretch gap-2.5 overflow-x-auto scrollbar-none touch-pan-x max-w-[min(82vw,800px)] py-0.5">
            {dockedTabs.map((tab) => {
              const meta = dockMetaForKind(tab.kind, tab.url);
              return (
                <div
                  key={tab.id}
                  draggable
                  data-testid={`bottom-dock-tile-${tab.id}`}
                  onDragStart={(e) => {
                    onDragTabStart?.(tab.id);
                    e.dataTransfer.effectAllowed = 'move';
                    e.dataTransfer.setData('text/BeliverStudioTabId', tab.id);
                    e.dataTransfer.setData('text/BeliverCanvasTab', tab.id);
                    e.dataTransfer.setData('text/plain', tab.id);
                  }}
                  onDragEnd={() => onDragTabEnd?.()}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setTileMenu({ tabId: tab.id, x: e.clientX, y: e.clientY - 12 });
                  }}
                  onPointerDown={(e) => {
                    if ((e.target as HTMLElement)?.closest('[data-dock-action="true"]')) return;
                    if (e.pointerType === 'mouse' && e.button !== 0) return;
                    if (longPressTimerRef.current !== null) {
                      window.clearTimeout(longPressTimerRef.current);
                    }
                    const x = e.clientX;
                    const y = e.clientY - 14;
                    longPressTimerRef.current = window.setTimeout(() => {
                      longPressTimerRef.current = null;
                      setTileMenu({ tabId: tab.id, x, y });
                    }, 420);
                  }}
                  onPointerUp={() => {
                    if (longPressTimerRef.current !== null) {
                      window.clearTimeout(longPressTimerRef.current);
                      longPressTimerRef.current = null;
                    }
                  }}
                  onPointerCancel={() => {
                    if (longPressTimerRef.current !== null) {
                      window.clearTimeout(longPressTimerRef.current);
                      longPressTimerRef.current = null;
                    }
                  }}
                  className="group relative w-48 sm:w-52 h-24 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)]/95 hover:border-[var(--theme-accent)] hover:bg-[var(--theme-bg-elevated)] p-2 flex flex-col justify-between shrink-0 transition-all shadow-sm hover:shadow-md select-none"
                >
                  {/* Row 1: Symmetric Top Header (Kind Pill + Live Dot + Dismiss to Idle) */}
                  <div className="flex items-center justify-between gap-1.5">
                    <span
                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[9px] font-bold tracking-wider uppercase ${meta.accentClass}`}
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-current opacity-85" />
                      {meta.badge}
                    </span>

                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        data-dock-action="true"
                        data-testid={`dock-lock-btn-${tab.id}`}
                        aria-pressed={lockedTabSet.has(tab.id)}
                        aria-label={
                          lockedTabSet.has(tab.id)
                            ? `Unlock ${tab.title} to allow auto-sleep`
                            : `Lock ${tab.title} awake in memory`
                        }
                        title={
                          lockedTabSet.has(tab.id)
                            ? 'Locked Awake · Tap to unlock'
                            : 'Lock Awake (keep in memory while parked)'
                        }
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleCanvasTabLock(tab.id);
                        }}
                        className={`w-5 h-5 rounded-md inline-flex items-center justify-center cursor-pointer shrink-0 transition-colors ${
                          lockedTabSet.has(tab.id)
                            ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400 hover:bg-amber-500/25'
                            : 'text-[var(--theme-text-muted)] hover:bg-amber-500/15 hover:text-amber-600 dark:hover:text-amber-400'
                        }`}
                      >
                        {lockedTabSet.has(tab.id) ? (
                          <Lock className="w-2.5 h-2.5" />
                        ) : (
                          <LockOpen className="w-2.5 h-2.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        data-dock-action="true"
                        data-dock-dismiss="true"
                        data-testid={`bottom-dock-dismiss-${tab.id}`}
                        aria-label={`Move ${tab.title} to Idle in Top Bar`}
                        title={`Park "${tab.title}" to Idle in Top Bar (keeps tab open)`}
                        onClick={(e) => {
                          e.stopPropagation();
                          dismissDockedCanvasTabToIdle(tab.id);
                        }}
                        className="w-5 h-5 rounded-md inline-flex items-center justify-center text-[var(--theme-text-muted)] hover:bg-amber-500/15 hover:text-amber-600 dark:hover:text-amber-400 cursor-pointer shrink-0 transition-colors"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  </div>

                  {/* Row 2: Main 1-Tap Swap Body (Icon + Symmetric Title) */}
                  <button
                    type="button"
                    data-testid={`bottom-dock-swap-${tab.id}`}
                    onClick={() => {
                      swapDockedCanvasTabToStage(tab.id);
                      if (!settings.dockPinned) setRevealed(false);
                    }}
                    className="flex items-center gap-2 w-full text-left cursor-pointer group/swap py-0.5"
                    title={`Swap "${tab.title}" onto active Split Stage (or drag onto a split slot)`}
                  >
                    <span className="w-7 h-7 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] inline-flex items-center justify-center shrink-0 group-hover/swap:border-[var(--theme-accent)]/60 transition-colors">
                      {dockIconForKind(tab.kind, tab.url)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-bold text-[var(--theme-text-primary)] group-hover/swap:text-[var(--theme-accent)] transition-colors">
                        {tab.title}
                      </span>
                      <span className="block truncate text-[9.5px] text-[var(--theme-text-muted)]">
                        Tap to swap · Drag to split
                      </span>
                    </span>
                  </button>

                  {/* Row 3: Symmetric Quick-Target Bar (S1 | S2 | Float) */}
                  <div className="grid grid-cols-3 gap-1 pt-1 border-t border-[var(--theme-border)]/70">
                    <button
                      type="button"
                      data-dock-action="true"
                      data-testid={`bottom-dock-s1-${tab.id}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        swapDockedCanvasTabToStage(tab.id, 0);
                        if (!settings.dockPinned) setRevealed(false);
                      }}
                      className="h-5 rounded bg-[var(--theme-bg-surface)] hover:bg-[var(--theme-accent)]/15 hover:text-[var(--theme-accent)] border border-[var(--theme-border)]/80 text-[9.5px] font-bold text-[var(--theme-text-secondary)] inline-flex items-center justify-center cursor-pointer transition-colors"
                      title="Place into Screen 1 (Left / Top)"
                    >
                      S1
                    </button>
                    <button
                      type="button"
                      data-dock-action="true"
                      data-testid={`bottom-dock-s2-${tab.id}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        swapDockedCanvasTabToStage(tab.id, 1);
                        if (!settings.dockPinned) setRevealed(false);
                      }}
                      className="h-5 rounded bg-[var(--theme-bg-surface)] hover:bg-emerald-500/15 hover:text-emerald-600 dark:hover:text-emerald-400 border border-[var(--theme-border)]/80 text-[9.5px] font-bold text-[var(--theme-text-secondary)] inline-flex items-center justify-center cursor-pointer transition-colors"
                      title="Place into Screen 2 (Right / Bottom)"
                    >
                      S2
                    </button>
                    <button
                      type="button"
                      data-dock-action="true"
                      data-testid={`bottom-dock-float-${tab.id}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        moveTabBetweenSplitAndFloat(tab.id, 'floating');
                        if (!settings.dockPinned) setRevealed(false);
                      }}
                      className="h-5 rounded bg-[var(--theme-bg-surface)] hover:bg-sky-500/15 hover:text-sky-600 dark:hover:text-sky-400 border border-[var(--theme-border)]/80 text-[9.5px] font-bold text-[var(--theme-text-secondary)] inline-flex items-center justify-center cursor-pointer transition-colors"
                      title="Open as Floating Window"
                    >
                      Float
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <span aria-hidden="true" className="w-px self-stretch bg-[var(--theme-border)] shrink-0 my-1" />

          {/* Vertical Symmetric Dock Utility Rail */}
          <div className="flex flex-col items-center justify-between py-0.5 shrink-0 gap-1">
            <button
              type="button"
              data-testid="bottom-dock-pin-btn"
              aria-label={settings.dockPinned ? 'Unpin Bottom Dock' : 'Pin Bottom Dock open'}
              onClick={() =>
                updateCanvasSettings({
                  dockPinned: !settings.dockPinned,
                  dockAutoHide: settings.dockPinned,
                })
              }
              className={`w-7 h-7 rounded-lg border inline-flex items-center justify-center text-xs cursor-pointer transition-colors ${
                settings.dockPinned
                  ? 'border-[var(--theme-accent)] bg-[var(--theme-accent)]/15 text-[var(--theme-accent)]'
                  : 'border-[var(--theme-border)]/70 bg-[var(--theme-bg-elevated)]/70 hover:bg-[var(--theme-bg-elevated)] text-[var(--theme-text-muted)] hover:text-[var(--theme-text-primary)]'
              }`}
              title={settings.dockPinned ? 'Unpin Dock (restore auto-hide)' : 'Pin Bottom Dock open'}
            >
              {settings.dockPinned ? <Pin className="w-3.5 h-3.5" /> : <PinOff className="w-3.5 h-3.5" />}
            </button>

            {dockedTabs.length >= 2 && (
              <button
                type="button"
                data-testid="bottom-dock-clear-idle-btn"
                aria-label="Move all parked screens to Idle"
                onClick={clearAllDockedCanvasTabsToIdle}
                className="w-7 h-7 rounded-lg border border-[var(--theme-border)]/70 bg-[var(--theme-bg-elevated)]/70 hover:bg-amber-500/15 hover:border-amber-500/40 text-[var(--theme-text-muted)] hover:text-amber-600 dark:hover:text-amber-400 inline-flex items-center justify-center cursor-pointer transition-colors"
                title="Move all parked Dock screens to Idle in Top Bar"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}

            {!settings.dockPinned && (
              <button
                type="button"
                data-testid="bottom-dock-hide-btn"
                aria-label="Tuck Bottom Dock"
                onClick={() => {
                  clearTimers();
                  setRevealed(false);
                }}
                className="w-7 h-7 rounded-lg border border-[var(--theme-border)]/70 bg-[var(--theme-bg-elevated)]/70 hover:bg-[var(--theme-bg-elevated)] text-[var(--theme-text-muted)] hover:text-[var(--theme-text-primary)] inline-flex items-center justify-center cursor-pointer transition-colors"
                title="Tuck Bottom Dock (Alt+D)"
              >
                <ChevronDown className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      <CanvasContextMenu
        open={Boolean(tileMenu && contextTab)}
        anchorEl={null}
        anchorPoint={tileMenu ? { x: tileMenu.x, y: tileMenu.y } : null}
        onClose={() => setTileMenu(null)}
        items={menuItems}
        width={224}
        testId="bottom-dock-context-menu"
        ariaLabel="Bottom Dock screen actions"
      />
    </div>
  );
}
