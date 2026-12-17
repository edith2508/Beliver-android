import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlarmClock,
  AppWindow,
  ArrowLeftRight,
  ArrowUpDown,
  BookmarkPlus,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Compass,
  Expand,
  ExternalLink,
  FilePlus2,
  FileText,
  GitBranch,
  Globe,
  HardDrive,
  HelpCircle,
  Layers,
  Link2,
  ListChecks,
  Lock,
  Maximize,
  Maximize2,
  Minimize,
  PanelBottom,
  Pause,
  Pencil,
  PenTool,
  Pin,
  PinOff,
  Play,
  Plus,
  Presentation,
  RefreshCw,
  Settings,
  Sparkles,
  Trash2,
  Unlock,
  X,
  Youtube,
} from 'lucide-react';
import { usePomodoroSecondsLeft, useStudy } from '../../context/StudyContext';
import { createDefaultBoard, ensureWorkspaceBoards } from '../../lib/canvasBoardEngine';
import { BROWSER_HOME_SENTINEL } from '../../lib/canvasBrowserEngine';
import { resolveVideoProgressKey, sortCanvasTabsWithPins } from '../../lib/canvasHelpers';
import { groupCanvasTabsByTierPure } from '../../lib/canvasSettingsEngine';
import type { WorkspaceBounds } from '../../lib/canvasWindowManager';
import {
  deriveOpenCanvasStageState,
  shouldAutoOpenCanvasLaunchpad,
  summarizeOpenCanvasSavedGroupPure,
} from '../../lib/openCanvasEngine';
import { getSectionMemory, patchSectionMemory } from '../../lib/sectionMemory';
import type { CanvasSyncRule, CanvasTab, CanvasTabKind } from '../../types/study';
import { A4DraftingStudio } from '../a4/A4DraftingStudio';
import { RichNoteEditor } from '../notes/RichNoteEditor';
import { FlashcardDeckRunner } from '../practice/FlashcardDeckRunner';
import { McqDeckRunner } from '../practice/McqDeckRunner';
import { CanvasBottomDock } from './CanvasBottomDock';
import { CanvasContextMenu, type CanvasContextMenuItem } from './CanvasContextMenu';
import { CanvasDocPane } from './CanvasDocPane';
import { CanvasFloatingWindowLayer, FloatingEdgeIconRail } from './CanvasFloatingWindowLayer';
import { CanvasFluidStage } from './CanvasFluidStage';
import { CanvasFullLaunchpad, type LaunchpadDragPayload } from './CanvasFullLaunchpad';
import { CanvasWebPane, CanvasYoutubePane } from './CanvasMediaPanes';
import { CanvasOpenCanvasOverview } from './CanvasOpenCanvasOverview';
import { CanvasQuestStudioModal } from './CanvasQuestStudioModal';
import { CanvasSettingsDrawer } from './CanvasSettingsDrawer';
import { CanvasSpatialBoard } from './CanvasSpatialBoard';
import { CanvasStudyQuestBar } from './CanvasStudyQuestBar';
import {
  CanvasCheatSheetPane,
  CanvasMindMapPane,
  CanvasQuizPane,
  CanvasSlidesPane,
} from './CanvasStudyToolPanes';
import { notifyWebDriveSlotsLayoutMoved } from './webDriveSessionRegistry';
import { notifyVideoSlotsLayoutMoved } from './youtubeSessionRegistry';

function formatFocusCountdown(totalSecs: number): string {
  const m = Math.floor(Math.max(0, totalSecs) / 60);
  const s = Math.max(0, totalSecs) % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function CanvasFocusStripControls({ compact = false }: { compact?: boolean }) {
  const {
    preferences,
    pomodoroMode,
    pomodoroRunning,
    pomodoroMinimized,
    setPomodoroOverlayOpen,
    startPomodoro,
    pausePomodoro,
    stopAndExitPomodoro,
    quickStartBackgroundFocus,
    cyclePomodoroMode,
    aiDrawerOpen,
    setAiDrawerOpen,
    setSectionFocusMode,
  } = useStudy();
  const pomodoroSecondsLeft = usePomodoroSecondsLeft();

  const totalModeSeconds = useMemo(() => {
    const m =
      pomodoroMode === 'work'
        ? preferences.pomodoroSettings.workMins
        : pomodoroMode === 'short'
          ? preferences.pomodoroSettings.shortMins
          : preferences.pomodoroSettings.longMins;
    return Math.max(10, Math.round((Number(m) || 25) * 60));
  }, [pomodoroMode, preferences.pomodoroSettings]);

  const showLivePomodoroPill =
    pomodoroRunning || pomodoroMinimized || pomodoroSecondsLeft !== totalModeSeconds;

  return (
    <div
      data-testid={compact ? 'canvas-peek-focus-controls' : 'canvas-action-focus-controls'}
      onClick={(e) => e.stopPropagation()}
      className="inline-flex items-center gap-1 sm:gap-1.5 shrink-0"
    >
      <span aria-hidden="true" className="w-px h-4 bg-[var(--theme-border)] mx-0.5 shrink-0" />

      {!showLivePomodoroPill ? (
        <div
          data-testid={compact ? 'canvas-peek-quick-focus' : 'canvas-focus-quick-focus'}
          className="inline-flex items-center rounded-md border border-rose-300/80 dark:border-rose-700/70 bg-gradient-to-r from-rose-50 to-amber-50 dark:from-rose-950/40 dark:to-amber-950/30 overflow-hidden shrink-0"
        >
          <button
            type="button"
            aria-label="Quick Focus"
            onClick={quickStartBackgroundFocus}
            className={`inline-flex items-center gap-1 ${
              compact ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-0.5 text-[11px]'
            } font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-100/70 dark:hover:bg-rose-900/40 whitespace-nowrap cursor-pointer`}
            title="Start Pomodoro sprint immediately in background"
          >
            <AlarmClock className="w-3 h-3 text-rose-600 dark:text-rose-400 shrink-0" />
            <span>
              <span className="hidden sm:inline">Quick </span>Focus
            </span>
          </button>
          {!compact && (
            <>
              <span className="hidden sm:inline-block w-px h-3.5 bg-rose-200 dark:bg-rose-800" />
              <button
                type="button"
                aria-label="Open Focus Studio"
                onClick={() => setPomodoroOverlayOpen(true)}
                className="hidden sm:inline-flex px-1.5 py-0.5 text-[11px] font-extrabold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100/70 dark:hover:bg-indigo-950/60 whitespace-nowrap cursor-pointer"
                title="Open Full Focus Mode Studio"
              >
                Studio
              </button>
            </>
          )}
        </div>
      ) : (
        <div
          data-testid={compact ? 'canvas-peek-live-pill' : 'canvas-focus-live-pill'}
          className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md border border-indigo-300 dark:border-indigo-700 bg-gradient-to-r from-indigo-50 via-violet-50 to-rose-50 dark:from-indigo-950/60 dark:via-violet-950/50 dark:to-rose-950/40 text-[10.5px] font-semibold shrink-0"
        >
          {!compact && (
            <button
              type="button"
              onClick={cyclePomodoroMode}
              className="hidden md:inline-flex px-1 py-0.25 rounded bg-gradient-to-r from-indigo-600 to-violet-600 text-white text-[9.5px] font-extrabold uppercase tracking-wide cursor-pointer"
              title="Cycle Study / Short / Long mode"
            >
              {pomodoroMode}
            </button>
          )}
          <button
            type="button"
            onClick={() => setPomodoroOverlayOpen(true)}
            className="font-mono font-extrabold text-indigo-800 dark:text-indigo-200 tabular-nums px-1 rounded hover:bg-white/70 dark:hover:bg-slate-800 cursor-pointer"
            title="Open Focus Mode Studio"
          >
            {formatFocusCountdown(pomodoroSecondsLeft)}
          </button>
          <button
            type="button"
            aria-label={pomodoroRunning ? 'Pause Focus Timer' : 'Resume Focus Timer'}
            onClick={pomodoroRunning ? pausePomodoro : startPomodoro}
            className="p-0.5 rounded hover:bg-white/80 dark:hover:bg-slate-800 text-indigo-700 dark:text-indigo-300 cursor-pointer"
            title={pomodoroRunning ? 'Pause' : 'Resume'}
          >
            {pomodoroRunning ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
          </button>
          {!compact && (
            <button
              type="button"
              aria-label="Open Quick Focus Studio"
              onClick={() => setPomodoroOverlayOpen(true)}
              className="hidden sm:inline-flex p-0.5 rounded hover:bg-white/80 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
              title="Open Focus Mode Studio"
            >
              <Maximize className="w-2.5 h-2.5" />
            </button>
          )}
          <button
            type="button"
            aria-label="Stop Focus Timer"
            onClick={stopAndExitPomodoro}
            className="p-0.5 rounded hover:bg-rose-100 dark:hover:bg-rose-950/60 text-rose-600 dark:text-rose-400 cursor-pointer"
            title="Stop Timer"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      )}

      <button
        type="button"
        data-testid={compact ? 'canvas-peek-ai-assist' : 'focus-bar-ai-assist'}
        aria-label="AI Assist"
        onClick={() => setAiDrawerOpen(!aiDrawerOpen)}
        className={`inline-flex items-center gap-1 ${
          compact ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-0.5 text-[11px]'
        } rounded-md font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
          aiDrawerOpen
            ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
            : 'bg-[var(--theme-accent)] text-white hover:opacity-95'
        }`}
        title="Open AI Study Assist"
      >
        <Sparkles className="w-3 h-3 shrink-0" />
        <span className="hidden sm:inline">AI Assist</span>
      </button>

      <button
        type="button"
        data-testid={compact ? 'canvas-peek-exit-focus' : 'exit-focus-mode-btn'}
        aria-label="Exit Focus Mode"
        onClick={() => setSectionFocusMode(false)}
        className={`inline-flex items-center gap-1 ${
          compact ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-0.5 text-[11px]'
        } rounded-md bg-slate-900 dark:bg-slate-800 text-white font-semibold border border-slate-700 hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0`}
        title="Exit Focus Mode (Esc)"
      >
        <Minimize className="w-3 h-3 shrink-0" />
        <span>
          Exit<span className="hidden sm:inline"> Focus</span>
          {!compact && <span className="hidden lg:inline"> (Esc)</span>}
        </span>
      </button>
    </div>
  );
}

export function CanvasStudyView() {
  const {
    canvasWorkspace,
    notes,
    resources,
    flashcards,
    mcqs,
    selectedNoteId,
    appendHtmlToNote,
    canvasLauncherOpen,
    setCanvasLauncherOpen,
    launchpadMode,
    setLaunchpadMode,
    sectionFocusMode,
    focusOpenCanvasSlot,
    switchOpenCanvasSides,
    toggleLiveFullView,
    saveWorkspacePreset,
    restoreWorkspacePreset,
    updateWorkspacePresetSnapshot,
    renameWorkspacePreset,
    deleteWorkspacePreset,
    moveTabBetweenSplitAndFloat,
    toggleMinimizeFloating,
    bringFloatingWindowFront,
    closeCanvasTab,
    hideCanvasTabToIdle,
    closeOtherCanvasTabs,
    togglePinCanvasTab,
    toggleCanvasTabLock,
    reorderCanvasTab,
    reopenLastClosedCanvasTab,
    closedCanvasTabsCount,
    undoCanvasLayout,
    redoCanvasLayout,
    setCanvasStageBounds,
    updateTabViewState,
    addMaterialLink,
    removeMaterialLinkById,
    upsertSyncRule,
    toggleSyncRuleById,
    removeSyncRuleById,
    seekYoutubeTimestamp,
    unhibernateTab,
    setCanvasOverlayOpen,
    openInCanvas,
    updateCanvasSettings,
    resetCanvasSettings,
    parkCanvasTabToDock,
    swapDockedCanvasTabToStage,
    dismissDockedCanvasTabToIdle,
    clearAllDockedCanvasTabsToIdle,
    setVideoAudioPolicy,
    setAutoFloatPlayingVideo,
    setAutoFloatPausedVideo,
    showToast,
  } = useStudy();

  const stageRef = useRef<HTMLDivElement | null>(null);
  const autoLaunchpadDismissedRef = useRef(false);
  const prevSplitCountRef = useRef<number | null>(null);
  const tabLongPressTimerRef = useRef<number | null>(null);
  const tabTouchOriginRef = useRef<{ x: number; y: number } | null>(null);

  const [stageBounds, setStageBounds] = useState<WorkspaceBounds>({ width: 1100, height: 680 });
  const [tabMenu, setTabMenu] = useState<{ tabId: string; x: number; y: number } | null>(null);

  const initialCanvasMem = useMemo(() => getSectionMemory().canvas, []);
  const [questBarOpen, setQuestBarOpen] = useState(initialCanvasMem.questBarOpen);
  const [questStudioOpen, setQuestStudioOpen] = useState(initialCanvasMem.questStudioOpen);
  const [overviewOpen, setOverviewOpen] = useState(initialCanvasMem.openCanvasOverview);
  const [syncModalOpen, setSyncModalOpen] = useState(initialCanvasMem.syncModalOpen);
  const [settingsDrawerOpen, setSettingsDrawerOpen] = useState(false);
  const [saveGroupModalOpen, setSaveGroupModalOpen] = useState(false);
  const [groupNameDraft, setGroupNameDraft] = useState('');
  const [editingSavedGroupId, setEditingSavedGroupId] = useState<string | null>(null);
  const [editingSavedGroupName, setEditingSavedGroupName] = useState('');

  const [syncSourceTabId, setSyncSourceTabId] = useState('');
  const [syncTargetTabId, setSyncTargetTabId] = useState('');
  const [syncModeDraft, setSyncModeDraft] = useState<CanvasSyncRule['mode']>('page-to-note');

  const [draggingTabId, setDraggingTabId] = useState<string | null>(null);
  const [dragLaunchPayload, setDragLaunchPayload] = useState<LaunchpadDragPayload | null>(null);

  const [chromeAutoHideEnabled, setChromeAutoHideEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem('beliver:canvas-chrome-autohide') !== 'false';
    } catch {
      return true;
    }
  });
  const [chromePinnedOpen, setChromePinnedOpen] = useState<boolean>(() => {
    try {
      return localStorage.getItem('beliver:canvas-chrome-pinned') === 'true';
    } catch {
      return false;
    }
  });
  const [chromeRevealed, setChromeRevealed] = useState<boolean>(true);
  const [chromeHovered, setChromeHovered] = useState<boolean>(false);
  const chromeHideTimerRef = useRef<number | null>(null);
  const hubRootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    patchSectionMemory('canvas', {
      questBarOpen,
      questStudioOpen,
      openCanvasOverview: overviewOpen,
      syncModalOpen,
    });
  }, [overviewOpen, questBarOpen, questStudioOpen, syncModalOpen]);

  useEffect(() => {
    setCanvasOverlayOpen(
      overviewOpen ||
        questStudioOpen ||
        syncModalOpen ||
        settingsDrawerOpen ||
        saveGroupModalOpen ||
        launchpadMode === 'modal'
    );
    return () => setCanvasOverlayOpen(false);
  }, [
    launchpadMode,
    overviewOpen,
    questStudioOpen,
    saveGroupModalOpen,
    setCanvasOverlayOpen,
    settingsDrawerOpen,
    syncModalOpen,
  ]);

  useEffect(() => {
    const onShowQuestBar = () => setQuestBarOpen(true);
    window.addEventListener('open-canvas:show-quest-bar', onShowQuestBar);
    return () => window.removeEventListener('open-canvas:show-quest-bar', onShowQuestBar);
  }, []);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        const next = { width: Math.round(rect.width), height: Math.round(rect.height) };
        setStageBounds(next);
        setCanvasStageBounds(next);
        notifyVideoSlotsLayoutMoved();
        notifyWebDriveSlotsLayoutMoved();
      }
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [setCanvasStageBounds]);

  useEffect(() => {
    return () => {
      if (tabLongPressTimerRef.current !== null) {
        window.clearTimeout(tabLongPressTimerRef.current);
      }
    };
  }, []);

  const derived = useMemo(
    () => deriveOpenCanvasStageState(canvasWorkspace, stageBounds),
    [canvasWorkspace, stageBounds]
  );

  const topBarStudyTabCount = useMemo(
    () => canvasWorkspace.tabs.filter((t) => t.kind !== 'launchpad').length,
    [canvasWorkspace.tabs]
  );

  // Auto-open Launchpad ONLY when the entire Canvas workspace has 0 tabs (never when any idle/docked/floating/minimized tab exists in top bar)
  useEffect(() => {
    const count = derived.splitTabIds.length;
    const prev = prevSplitCountRef.current;
    prevSplitCountRef.current = count;
    if (count > 0) {
      autoLaunchpadDismissedRef.current = false;
      return;
    }
    if (
      shouldAutoOpenCanvasLaunchpad({
        splitTabCount: count,
        totalTopBarTabCount: topBarStudyTabCount,
        prevSplitCount: prev,
        dismissed: autoLaunchpadDismissedRef.current,
      })
    ) {
      setLaunchpadMode('modal');
    }
  }, [derived.splitTabIds.length, topBarStudyTabCount, setLaunchpadMode]);

  const handleCloseLaunchpad = useCallback(() => {
    if (derived.splitTabIds.length === 0) {
      autoLaunchpadDismissedRef.current = true;
    }
    setLaunchpadMode('closed');
    setCanvasLauncherOpen(false);
  }, [derived.splitTabIds.length, setCanvasLauncherOpen, setLaunchpadMode]);

  // Open Canvas 4.0 Keyboard Shortcuts
  useEffect(() => {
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
      if (e.altKey && e.key.toLowerCase() === 'l') {
        e.preventDefault();
        if (launchpadMode === 'closed' && !canvasLauncherOpen) {
          setLaunchpadMode('modal');
        } else {
          handleCloseLaunchpad();
        }
      } else if (e.altKey && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        setOverviewOpen((v) => !v);
      } else if (e.altKey && e.key.toLowerCase() === 'q') {
        e.preventDefault();
        setQuestBarOpen((v) => !v);
      } else if (e.altKey && e.shiftKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        switchOpenCanvasSides('horizontal');
      } else if (e.altKey && e.shiftKey && e.key.toLowerCase() === 't') {
        e.preventDefault();
        reopenLastClosedCanvasTab();
      } else if (e.altKey && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        undoCanvasLayout();
      } else if (e.altKey && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redoCanvasLayout();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    canvasLauncherOpen,
    handleCloseLaunchpad,
    launchpadMode,
    redoCanvasLayout,
    reopenLastClosedCanvasTab,
    setLaunchpadMode,
    switchOpenCanvasSides,
    undoCanvasLayout,
  ]);

  const { boards, activeBoardId } = useMemo(
    () => ensureWorkspaceBoards(canvasWorkspace),
    [canvasWorkspace]
  );
  const activeBoard = useMemo(
    () => boards.find((b) => b.id === activeBoardId) || boards[0] || createDefaultBoard(),
    [boards, activeBoardId]
  );

  const studyTabs = useMemo(
    () => sortCanvasTabsWithPins(canvasWorkspace.tabs.filter((t) => t.kind !== 'launchpad')),
    [canvasWorkspace.tabs]
  );
  const tabMap = useMemo(() => new Map(studyTabs.map((t) => [t.id, t])), [studyTabs]);

  const floatingByTabId = useMemo(
    () => new Map((canvasWorkspace.floatingWindows || []).map((f) => [f.tabId, f])),
    [canvasWorkspace.floatingWindows]
  );

  const splitIndexByTabId = useMemo(() => {
    const map = new Map<string, 0 | 1 | 2>();
    derived.splitTabIds.forEach((id, idx) => {
      if (idx === 0 || idx === 1 || idx === 2) map.set(id, idx);
    });
    return map;
  }, [derived.splitTabIds]);

  const dockedIdSet = useMemo(() => new Set(derived.dockedTabIds), [derived.dockedTabIds]);

  const dockedTabs = useMemo(
    () =>
      derived.dockedTabIds
        .map((id) => tabMap.get(id))
        .filter((t): t is CanvasTab => Boolean(t)),
    [derived.dockedTabIds, tabMap]
  );

  const playingTabIds = useMemo(() => {
    const set = new Set<string>();
    for (const tab of studyTabs) {
      if (tab.kind !== 'youtube') continue;
      const isPlaying =
        canvasWorkspace.videoSessions?.[resolveVideoProgressKey(tab)]?.playbackState === 'playing' ||
        canvasWorkspace.videoSessions?.[tab.id]?.playbackState === 'playing';
      if (isPlaying) set.add(tab.id);
    }
    return set;
  }, [canvasWorkspace.videoSessions, studyTabs]);

  const topBarTabGroups = useMemo(
    () =>
      groupCanvasTabsByTierPure({
        tabs: studyTabs,
        splitTabIds: derived.splitTabIds,
        dockedTabIds: derived.dockedTabIds,
        floatingTabIds: derived.floatingWindows.map((f) => f.tabId),
        groupByTier: derived.settings.topBarGroupDividers,
      }),
    [
      derived.settings.topBarGroupDividers,
      derived.dockedTabIds,
      derived.floatingWindows,
      derived.splitTabIds,
      studyTabs,
    ]
  );

  // Keep local top-chrome Auto/Pin state synchronized with CanvasSettings.topChromeAutoHide
  useEffect(() => {
    const autoHide = derived.settings.topChromeAutoHide;
    setChromeAutoHideEnabled(autoHide);
    setChromePinnedOpen(!autoHide);
    if (!autoHide) setChromeRevealed(true);
  }, [derived.settings.topChromeAutoHide]);

  const openSaveGroupDialog = useCallback(() => {
    const allGroupIds = [
      ...derived.splitTabIds,
      ...derived.floatingWindows.map((fw) => fw.tabId),
      ...derived.dockedTabIds,
    ];
    const names = allGroupIds
      .slice(0, 2)
      .map((id) => tabMap.get(id)?.title || '')
      .filter(Boolean);
    setGroupNameDraft(
      names.length > 0 ? `Study Group — ${names.join(' + ')}`.slice(0, 60) : 'My Study Group'
    );
    setSaveGroupModalOpen(true);
  }, [derived.dockedTabIds, derived.floatingWindows, derived.splitTabIds, tabMap]);

  const iconForKind = (kind: CanvasTabKind, url?: string) => {
    if (kind === 'youtube') return <Youtube className="w-3.5 h-3.5 text-rose-500 shrink-0" />;
    if (kind === 'web') {
      if (url && (url.includes('drive.google.com') || url.includes('docs.google.com'))) {
        return <HardDrive className="w-3.5 h-3.5 text-sky-500 shrink-0" />;
      }
      return <Globe className="w-3.5 h-3.5 text-cyan-500 shrink-0" />;
    }
    if (kind === 'doc') return <FileText className="w-3.5 h-3.5 text-amber-500 shrink-0" />;
    if (kind === 'a4') return <PenTool className="w-3.5 h-3.5 text-emerald-500 shrink-0" />;
    if (kind === 'spatial') return <Layers className="w-3.5 h-3.5 text-teal-500 shrink-0" />;
    if (kind === 'flashcard') return <BookOpen className="w-3.5 h-3.5 text-violet-500 shrink-0" />;
    if (kind === 'mcq') return <ListChecks className="w-3.5 h-3.5 text-orange-500 shrink-0" />;
    if (kind === 'quiz') return <HelpCircle className="w-3.5 h-3.5 text-indigo-500 shrink-0" />;
    if (kind === 'mindmap') return <GitBranch className="w-3.5 h-3.5 text-emerald-500 shrink-0" />;
    if (kind === 'slides') return <Presentation className="w-3.5 h-3.5 text-sky-500 shrink-0" />;
    if (kind === 'cheatsheet') return <BookOpen className="w-3.5 h-3.5 text-amber-500 shrink-0" />;
    return <FilePlus2 className="w-3.5 h-3.5 text-indigo-500 shrink-0" />;
  };

  const resolveCompanionNoteId = useCallback(
    (preferredId?: string) => {
      const firstSplitTabId = derived.splitTabIds[0];
      const activeSplitTab = firstSplitTabId
        ? studyTabs.find((t) => t.id === firstSplitTabId && t.kind === 'note')
        : undefined;
      const anyNoteTab = studyTabs.find((t) => t.kind === 'note');
      const candidate =
        (preferredId && preferredId !== 'quick-a4' && notes.find((n) => n.id === preferredId && !n.trashed)) ||
        (activeSplitTab && notes.find((n) => n.id === activeSplitTab.entityId && !n.trashed)) ||
        (anyNoteTab && notes.find((n) => n.id === anyNoteTab.entityId && !n.trashed)) ||
        notes.find((n) => n.id === selectedNoteId && !n.trashed) ||
        notes.find((n) => !n.trashed);
      return candidate?.id || null;
    },
    [derived.splitTabIds, notes, selectedNoteId, studyTabs]
  );

  const embedA4DataUrlsIntoCompanion = useCallback(
    (preferredNoteId: string, dataUrls: string[]) => {
      if (dataUrls.length === 0) return;
      const targetId = resolveCompanionNoteId(preferredNoteId);
      if (!targetId) {
        showToast('Create or open a note first to insert A4 sheets', 'info');
        return;
      }
      const html = dataUrls
        .map(
          (url, idx) =>
            `<p><img data-a4-embed="true" src="${url}" alt="A4 Drafting Sheet ${
              idx + 1
            }" class="w-full max-w-2xl mx-auto rounded-lg border border-slate-200 dark:border-slate-700 my-2" /></p>`
        )
        .join('');
      appendHtmlToNote(targetId, html);
    },
    [appendHtmlToNote, resolveCompanionNoteId, showToast]
  );

  const renderTabContent = useCallback(
    (
      tab: CanvasTab | undefined,
      options: {
        location: 'pane' | 'floating' | 'board';
        slotZIndex?: number;
        slotOpacity?: number;
        compactMini?: boolean;
      }
    ): React.ReactNode => {
      if (!tab) {
        return (
          <div className="h-full flex flex-col items-center justify-center p-6 text-center gap-3">
            <p className="text-xs text-[var(--theme-text-muted)]">
              Open a note, document, YouTube lecture, or Google Drive link from Launchpad.
            </p>
            <button
              type="button"
              onClick={() => setLaunchpadMode('modal')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--theme-accent)] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" /> Open Launchpad
            </button>
          </div>
        );
      }

      if (tab.kind === 'spatial') {
        if (options.location === 'board') {
          return (
            <div className="h-full flex flex-col items-center justify-center p-4 text-center gap-2 text-xs text-[var(--theme-text-muted)]">
              <Layers className="w-5 h-5 text-teal-500" />
              <p className="font-semibold text-[var(--theme-text-primary)]">{tab.title}</p>
              <p>Spatial Desk preview paused inside nested board card.</p>
            </div>
          );
        }
        const targetBoard = boards.find((b) => b.id === tab.entityId) || activeBoard;
        return (
          <CanvasSpatialBoard
            board={targetBoard}
            tabs={studyTabs}
            stageSize={stageBounds}
            onOpenInStudio={(tabId) => moveTabBetweenSplitAndFloat(tabId, 'focus')}
            renderTabContent={(innerTab, opts) =>
              renderTabContent(innerTab, { location: 'board', slotZIndex: opts.slotZIndex })
            }
          />
        );
      }

      if (tab.kind === 'note') {
        const note = notes.find((n) => n.id === tab.entityId && !n.trashed) || notes.find((n) => !n.trashed);
        if (!note) {
          return (
            <div className="h-full flex items-center justify-center p-6 text-xs text-[var(--theme-text-muted)]">
              Note unavailable.
            </div>
          );
        }
        return <RichNoteEditor note={note} compact />;
      }

      if (tab.kind === 'a4') {
        const noteId = tab.entityId || notes.find((n) => !n.trashed)?.id || 'quick-a4';
        return (
          <A4DraftingStudio
            noteId={noteId}
            mode="canvas"
            onToggleMode={undefined}
            onInsertImageToNote={(dataUrl) => embedA4DataUrlsIntoCompanion(noteId, [dataUrl])}
            onInsertAllPagesToNote={(dataUrls) => embedA4DataUrlsIntoCompanion(noteId, dataUrls)}
          />
        );
      }

      if (tab.kind === 'doc') {
        const res = resources.find((r) => r.id === tab.entityId);
        return <CanvasDocPane resource={res} tabId={tab.id} />;
      }

      const isPortalMountedOnStage =
        options.location === 'board' &&
        (canvasWorkspace.paneTabIds.includes(tab.id) ||
          (canvasWorkspace.floatingWindows || []).some((f) => f.tabId === tab.id && !f.minimized));

      if (tab.kind === 'youtube') {
        return (
          <CanvasYoutubePane
            tab={tab}
            slotZIndex={options.slotZIndex ?? 15}
            slotOpacity={options.slotOpacity ?? 1}
            compactMini={Boolean(options.compactMini)}
            disablePortalSlot={isPortalMountedOnStage}
            onFocusInStage={
              isPortalMountedOnStage ? () => moveTabBetweenSplitAndFloat(tab.id, 'focus') : undefined
            }
          />
        );
      }

      if (tab.kind === 'web') {
        return (
          <CanvasWebPane
            tab={tab}
            slotZIndex={options.slotZIndex ?? 15}
            slotOpacity={options.slotOpacity ?? 1}
            disablePortalSlot={isPortalMountedOnStage}
            onFocusInStage={
              isPortalMountedOnStage ? () => moveTabBetweenSplitAndFloat(tab.id, 'focus') : undefined
            }
          />
        );
      }

      if (tab.kind === 'flashcard') {
        const deck = flashcards.find((d) => d.id === tab.entityId) || flashcards[0];
        const savedIdx = canvasWorkspace.tabViewStates?.[tab.id]?.fcIndex ?? 0;
        return deck ? (
          <FlashcardDeckRunner
            deck={deck}
            compact
            initialIndex={savedIdx}
            onIndexChange={(idx) => updateTabViewState(tab.id, { fcIndex: idx })}
          />
        ) : (
          <div className="p-6 text-xs text-[var(--theme-text-muted)]">No flashcard deck found.</div>
        );
      }

      if (tab.kind === 'mcq') {
        const deck = mcqs.find((d) => d.id === tab.entityId) || mcqs[0];
        const savedIdx = canvasWorkspace.tabViewStates?.[tab.id]?.mcqIndex ?? 0;
        return deck ? (
          <McqDeckRunner
            deck={deck}
            compact
            initialIndex={savedIdx}
            onIndexChange={(idx) => updateTabViewState(tab.id, { mcqIndex: idx })}
          />
        ) : (
          <div className="p-6 text-xs text-[var(--theme-text-muted)]">No MCQ deck found.</div>
        );
      }

      if (tab.kind === 'quiz') {
        const res = resources.find((r) => r.id === tab.entityId);
        return <CanvasQuizPane resource={res} />;
      }

      if (tab.kind === 'mindmap') {
        const res = resources.find((r) => r.id === tab.entityId);
        return <CanvasMindMapPane resource={res} />;
      }

      if (tab.kind === 'slides') {
        const res = resources.find((r) => r.id === tab.entityId);
        return <CanvasSlidesPane resource={res} />;
      }

      if (tab.kind === 'cheatsheet') {
        const res = resources.find((r) => r.id === tab.entityId);
        return <CanvasCheatSheetPane resource={res} />;
      }

      return null;
    },
    [
      activeBoard,
      boards,
      canvasWorkspace.floatingWindows,
      canvasWorkspace.paneTabIds,
      canvasWorkspace.tabViewStates,
      embedA4DataUrlsIntoCompanion,
      flashcards,
      mcqs,
      moveTabBetweenSplitAndFloat,
      notes,
      resources,
      setLaunchpadMode,
      stageBounds,
      studyTabs,
      updateTabViewState,
    ]
  );

  const handleSelectChromeTab = (tab: CanvasTab) => {
    unhibernateTab(tab.id);
    const splitSlot = splitIndexByTabId.get(tab.id);
    if (splitSlot !== undefined) {
      focusOpenCanvasSlot(splitSlot);
      return;
    }
    if (dockedIdSet.has(tab.id)) {
      swapDockedCanvasTabToStage(tab.id);
      return;
    }
    const fw = floatingByTabId.get(tab.id);
    if (fw) {
      if (fw.minimized) toggleMinimizeFloating(tab.id);
      bringFloatingWindowFront(tab.id);
      return;
    }
    moveTabBetweenSplitAndFloat(tab.id, 'split');
  };

  const clearTabLongPress = () => {
    if (tabLongPressTimerRef.current !== null) {
      window.clearTimeout(tabLongPressTimerRef.current);
      tabLongPressTimerRef.current = null;
    }
    tabTouchOriginRef.current = null;
  };

  const startTabLongPress = (tabId: string, e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement)?.closest('[data-tab-close="true"]')) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    clearTabLongPress();
    const x = e.clientX;
    const y = e.clientY + 12;
    tabTouchOriginRef.current = { x: e.clientX, y: e.clientY };
    tabLongPressTimerRef.current = window.setTimeout(() => {
      tabLongPressTimerRef.current = null;
      setTabMenu({ tabId, x, y });
    }, 420);
  };

  const moveTabLongPress = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!tabTouchOriginRef.current) return;
    const dx = Math.abs(e.clientX - tabTouchOriginRef.current.x);
    const dy = Math.abs(e.clientY - tabTouchOriginRef.current.y);
    if (dx > 8 || dy > 8) clearTabLongPress();
  };

  const lockedTabIdSet = useMemo(
    () => new Set(canvasWorkspace.lockedTabIds || []),
    [canvasWorkspace.lockedTabIds]
  );

  const contextTab = tabMenu ? tabMap.get(tabMenu.tabId) || null : null;
  const tabContextMenuItems: CanvasContextMenuItem[] = useMemo(() => {
    if (!contextTab) return [];
    const splitIdx = splitIndexByTabId.get(contextTab.id);
    const isFloating = floatingByTabId.has(contextTab.id);
    const isDocked = dockedIdSet.has(contextTab.id);
    const isLocked = lockedTabIdSet.has(contextTab.id);

    const items: CanvasContextMenuItem[] = [
      { id: 'lbl-tab', type: 'label', label: 'Window Placement' },
      {
        id: 'tab-split',
        label:
          splitIdx !== undefined
            ? `On Split (${splitIdx + 1})`
            : isDocked
              ? 'Swap onto Split Stage'
              : 'Open in Split',
        checked: splitIdx !== undefined && derived.mode !== 'focus',
        icon: <Layers className="w-3.5 h-3.5 text-emerald-500" />,
        onSelect: () => {
          unhibernateTab(contextTab.id);
          if (isDocked) {
            swapDockedCanvasTabToStage(contextTab.id);
          } else {
            moveTabBetweenSplitAndFloat(contextTab.id, 'split');
          }
        },
      },
      {
        id: 'tab-focus',
        label: 'Focus Solo on Stage',
        icon: <Maximize2 className="w-3.5 h-3.5 text-[var(--theme-accent)]" />,
        onSelect: () => {
          unhibernateTab(contextTab.id);
          moveTabBetweenSplitAndFloat(contextTab.id, 'focus');
        },
      },
      {
        id: 'tab-float',
        label: isFloating ? 'Bring Floating Forward' : 'Open as Floating Window',
        checked: isFloating,
        icon: <AppWindow className="w-3.5 h-3.5 text-sky-500" />,
        onSelect: () => {
          unhibernateTab(contextTab.id);
          if (isFloating) {
            const fw = floatingByTabId.get(contextTab.id);
            if (fw?.minimized) toggleMinimizeFloating(contextTab.id);
            bringFloatingWindowFront(contextTab.id);
          } else {
            moveTabBetweenSplitAndFloat(contextTab.id, 'floating');
          }
        },
      },
    ];

    items.push({
      id: 'tab-park-dock',
      label: isDocked ? 'Move from Dock to Idle' : 'Park in Bottom Dock',
      checked: isDocked,
      icon: <PanelBottom className="w-3.5 h-3.5 text-indigo-500" />,
      onSelect: () => {
        if (isDocked) {
          dismissDockedCanvasTabToIdle(contextTab.id);
        } else {
          parkCanvasTabToDock(contextTab.id);
        }
      },
    });

    if (splitIdx !== undefined && derived.splitTabIds.length >= 2) {
      items.push({
        id: 'tab-switch-sides',
        label: 'Switch Sides (Left ↔ Right)',
        icon: <ArrowLeftRight className="w-3.5 h-3.5 text-[var(--theme-accent)]" />,
        onSelect: () => switchOpenCanvasSides('horizontal'),
      });
    }
    if (splitIdx !== undefined && derived.splitTabIds.length === 3) {
      items.push({
        id: 'tab-swap-vertical',
        label: 'Swap Top ↔ Bottom',
        icon: <ArrowUpDown className="w-3.5 h-3.5 text-amber-500" />,
        onSelect: () => switchOpenCanvasSides('vertical'),
      });
    }

    items.push(
      { id: 'sep-tab-1', type: 'separator' },
      {
        id: 'tab-sync',
        label: 'Material Sync & Links...',
        icon: <Link2 className="w-3.5 h-3.5 text-cyan-500" />,
        onSelect: () => {
          setSyncSourceTabId(contextTab.id);
          setSyncModalOpen(true);
        },
      },
      {
        id: 'tab-pin',
        label: contextTab.pinned ? 'Unpin Tab' : 'Pin Tab to Front',
        icon: <Pin className="w-3.5 h-3.5 text-indigo-500" />,
        onSelect: () => togglePinCanvasTab(contextTab.id),
      },
      {
        id: 'tab-lock-awake',
        label: isLocked ? 'Unlock Awake (Allow Smart Sleep)' : 'Lock Awake (Keep in Memory)',
        checked: isLocked,
        icon: isLocked ? (
          <Lock className="w-3.5 h-3.5 text-amber-500" />
        ) : (
          <Unlock className="w-3.5 h-3.5 text-amber-500" />
        ),
        onSelect: () => toggleCanvasTabLock(contextTab.id),
      },
      {
        id: 'tab-hide-idle',
        label: 'Close from Screen (Keep Idle Tab)',
        icon: <Compass className="w-3.5 h-3.5 text-slate-400" />,
        disabled: splitIdx === undefined && !isFloating && !isDocked,
        onSelect: () => hideCanvasTabToIdle(contextTab.id),
      },
      { id: 'sep-tab-2', type: 'separator' },
      {
        id: 'tab-close',
        label: 'Remove from Canvas Study',
        danger: true,
        icon: <X className="w-3.5 h-3.5" />,
        onSelect: () => closeCanvasTab(contextTab.id),
      },
      {
        id: 'tab-close-others',
        label: 'Remove Others',
        disabled: studyTabs.length <= 1,
        onSelect: () => closeOtherCanvasTabs(contextTab.id),
      }
    );

    return items;
  }, [
    bringFloatingWindowFront,
    closeCanvasTab,
    closeOtherCanvasTabs,
    contextTab,
    derived.mode,
    derived.splitTabIds.length,
    dismissDockedCanvasTabToIdle,
    dockedIdSet,
    floatingByTabId,
    hideCanvasTabToIdle,
    moveTabBetweenSplitAndFloat,
    parkCanvasTabToDock,
    splitIndexByTabId,
    studyTabs.length,
    swapDockedCanvasTabToStage,
    switchOpenCanvasSides,
    toggleMinimizeFloating,
    togglePinCanvasTab,
    unhibernateTab,
  ]);

  const isLaunchpadOpen = launchpadMode !== 'closed' || canvasLauncherOpen;
  const totalOpenCount = studyTabs.length;
  const activeStageSlot =
    derived.twoSplitVirtualActive || derived.mode === 'split-3'
      ? derived.focusTopSlot
      : canvasWorkspace.activePaneIndex ?? 0;

  const chromeForcedVisible =
    !chromeAutoHideEnabled ||
    chromePinnedOpen ||
    chromeHovered ||
    derived.splitTabIds.length === 0 ||
    isLaunchpadOpen ||
    overviewOpen ||
    syncModalOpen ||
    saveGroupModalOpen ||
    questStudioOpen ||
    Boolean(tabMenu) ||
    Boolean(draggingTabId);

  const barsVisible = chromeForcedVisible || chromeRevealed;

  const triggerChromeReveal = useCallback((durationMs = 3600) => {
    setChromeRevealed(true);
    if (chromeHideTimerRef.current) {
      window.clearTimeout(chromeHideTimerRef.current);
      chromeHideTimerRef.current = null;
    }
    chromeHideTimerRef.current = window.setTimeout(() => {
      chromeHideTimerRef.current = null;
      setChromeRevealed(false);
    }, durationMs);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem('beliver:canvas-chrome-autohide', chromeAutoHideEnabled ? 'true' : 'false');
    } catch {
      // ignore
    }
  }, [chromeAutoHideEnabled]);

  useEffect(() => {
    try {
      localStorage.setItem('beliver:canvas-chrome-pinned', chromePinnedOpen ? 'true' : 'false');
    } catch {
      // ignore
    }
  }, [chromePinnedOpen]);

  // Contextually reveal bars whenever split count, active slot, or floating windows change
  useEffect(() => {
    triggerChromeReveal(3200);
  }, [
    derived.splitTabIds.length,
    derived.mode,
    derived.floatingWindows.length,
    totalOpenCount,
    triggerChromeReveal,
  ]);

  useEffect(() => {
    return () => {
      if (chromeHideTimerRef.current) {
        window.clearTimeout(chromeHideTimerRef.current);
      }
    };
  }, []);

  // Keep PersistentYouTubeLayer & PersistentWebDriveLayer synced during bar expand/collapse transition
  // ONLY when at least one web/youtube overlay tab is open (0% wasted rAF frames for Notes/PDFs/A4!)
  const hasOverlayMediaTabs = useMemo(
    () => canvasWorkspace.tabs.some((t) => t.kind === 'web' || t.kind === 'youtube'),
    [canvasWorkspace.tabs]
  );
  useEffect(() => {
    if (!hasOverlayMediaTabs) return;
    notifyVideoSlotsLayoutMoved();
    notifyWebDriveSlotsLayoutMoved();
    let frame = 0;
    const start = performance.now();
    const pump = () => {
      notifyVideoSlotsLayoutMoved();
      notifyWebDriveSlotsLayoutMoved();
      if (performance.now() - start < 280) {
        frame = window.requestAnimationFrame(pump);
      }
    };
    frame = window.requestAnimationFrame(pump);
    return () => window.cancelAnimationFrame(frame);
  }, [barsVisible, hasOverlayMediaTabs]);

  return (
    <div
      ref={hubRootRef}
      data-testid="canvas-study-hub"
      data-canvas-chrome-visible={barsVisible ? 'true' : 'false'}
      className="h-full flex flex-col min-h-0 bg-[var(--theme-bg-app)] text-[var(--theme-text-primary)] overflow-hidden"
    >
      {/* AUTO-HIDE COLLAPSED PEEK HANDLE (Whole line triggers Show Bar; '+' sits beside Pin) */}
      {!barsVisible && (
        <div
          role="button"
          tabIndex={0}
          data-testid="canvas-chrome-peek"
          aria-label="Expand Canvas tabs and workspace bar"
          onClick={() => triggerChromeReveal(6000)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              triggerChromeReveal(6000);
            }
          }}
          className="h-7 px-2.5 sm:px-3 border-b border-[var(--theme-border)]/70 bg-[var(--theme-bg-surface)]/90 hover:bg-[var(--theme-bg-elevated)] backdrop-blur-sm flex items-center justify-between gap-2 shrink-0 text-[10.5px] text-[var(--theme-text-muted)] cursor-pointer select-none transition-colors"
        >
          <span className={`${sectionFocusMode ? 'hidden sm:inline' : 'inline'} truncate font-medium`}>
            {derived.splitTabIds.length} active pane{derived.splitTabIds.length === 1 ? '' : 's'} · {totalOpenCount} open
          </span>
          <div className={`flex items-center gap-1 sm:gap-1.5 shrink-0 ${sectionFocusMode ? 'ml-auto' : ''}`}>
            <button
              type="button"
              data-testid="canvas-chrome-peek-btn"
              onClick={(e) => {
                e.stopPropagation();
                triggerChromeReveal(6000);
              }}
              className="inline-flex items-center gap-1 px-1.5 sm:px-2 py-0.5 rounded bg-[var(--theme-bg-elevated)] border border-[var(--theme-border)] hover:border-[var(--theme-accent)] hover:text-[var(--theme-accent)] font-semibold cursor-pointer whitespace-nowrap"
              title="Expand tabs & workspace bar"
            >
              <ChevronDown className="w-3 h-3 shrink-0" />
              <span>Show<span className="hidden sm:inline"> Bar</span></span>
            </button>
            <button
              type="button"
              data-testid="canvas-chrome-peek-pin-btn"
              onClick={(e) => {
                e.stopPropagation();
                setChromePinnedOpen(true);
                setChromeAutoHideEnabled(false);
                setChromeRevealed(true);
                updateCanvasSettings({ topChromeAutoHide: false });
              }}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-[var(--theme-bg-elevated)] hover:text-[var(--theme-accent)] cursor-pointer"
              title="Keep top bars always expanded"
            >
              <Pin className="w-3 h-3" /> Pin
            </button>
            <button
              type="button"
              data-testid="canvas-chrome-peek-settings-btn"
              aria-label="Canvas Study Settings"
              onClick={(e) => {
                e.stopPropagation();
                setSettingsDrawerOpen((v) => !v);
              }}
              className={`inline-flex items-center justify-center w-5 h-5 rounded-full border cursor-pointer shrink-0 transition-colors ${
                settingsDrawerOpen
                  ? 'border-[var(--theme-accent)] bg-[var(--theme-accent)]/15 text-[var(--theme-accent)]'
                  : 'border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-[var(--theme-text-secondary)] hover:border-[var(--theme-accent)] hover:text-[var(--theme-accent)]'
              }`}
              title="Canvas Study Settings & Governance"
            >
              <Settings className="w-3 h-3" />
            </button>
            <button
              type="button"
              data-testid="canvas-chrome-peek-add-btn"
              aria-label="Open App Manager"
              onClick={(e) => {
                e.stopPropagation();
                if (isLaunchpadOpen) handleCloseLaunchpad();
                else setLaunchpadMode('modal');
              }}
              className="inline-flex items-center justify-center w-5 h-5 rounded-full border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-[var(--theme-text-secondary)] hover:border-[var(--theme-accent)] hover:text-[var(--theme-accent)] cursor-pointer shrink-0 transition-colors"
              title="Open App Manager & Launchpad (Alt+L)"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
            {sectionFocusMode && <CanvasFocusStripControls compact />}
          </div>
        </div>
      )}

      {/* COLLAPSIBLE CHROME CONTAINER (Top Tab Bar + Overview/Full-View Action Row) */}
      <div
        onMouseEnter={() => setChromeHovered(true)}
        onMouseLeave={() => setChromeHovered(false)}
        onFocusCapture={(e) => {
          if ((e.target as HTMLElement)?.closest('[data-testid="canvas-chrome-hide-now-btn"]')) return;
          triggerChromeReveal(4500);
        }}
        className={`shrink-0 overflow-hidden transition-[max-height,opacity] duration-200 ease-out ${
          barsVisible
            ? 'max-h-24 opacity-100'
            : 'max-h-0 opacity-0 pointer-events-none'
        }`}
      >
      {/* CHROME-LIKE FULL-WIDTH HORIZONTAL TOP TAB BAR (Dedicated 100% to Open Resource Tabs + '+') */}
      <header
        data-testid="canvas-top-bar"
        className="h-11 px-2 sm:px-3 border-b border-[var(--theme-border)] bg-[var(--theme-bg-surface)]/95 backdrop-blur-md flex items-center gap-1.5 shrink-0 max-w-full overflow-hidden"
      >
        <div
          role="tablist"
          aria-label="Open workspace materials"
          className="flex-1 min-w-0 flex items-center gap-1 overflow-x-auto scrollbar-none touch-pan-x py-1"
        >
          {topBarTabGroups.map((group, groupIdx) => (
            <React.Fragment key={group.tier}>
              {groupIdx > 0 && (
                <span
                  data-testid="top-bar-tier-divider"
                  aria-hidden="true"
                  className="w-px h-5 bg-[var(--theme-border-strong)]/80 mx-1 shrink-0"
                />
              )}
              {group.tabs.map((tab) => {
                const splitSlot = splitIndexByTabId.get(tab.id);
                const fw = floatingByTabId.get(tab.id);
                const isFloating = Boolean(fw);
                const isDocked = dockedIdSet.has(tab.id);
                const isIdle = splitSlot === undefined && !isFloating && !isDocked;
                const isFocusedOnStage =
                  splitSlot !== undefined &&
                  (derived.mode === 'focus' || splitSlot === activeStageSlot);
                const isPlaying = playingTabIds.has(tab.id);
                const isLocked = lockedTabIdSet.has(tab.id);

                return (
                  <div
                    key={tab.id}
                    draggable
                    data-testid={`top-tab-${tab.id}`}
                    data-tab-idle={isIdle ? 'true' : 'false'}
                    data-tab-docked={isDocked ? 'true' : 'false'}
                    data-tab-locked={isLocked ? 'true' : 'false'}
                    onDragStart={(e) => {
                      clearTabLongPress();
                      setDraggingTabId(tab.id);
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('text/BeliverStudioTabId', tab.id);
                      e.dataTransfer.setData('text/BeliverCanvasTab', tab.id);
                    }}
                    onDragOver={(e) => {
                      if (draggingTabId && draggingTabId !== tab.id) e.preventDefault();
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (draggingTabId && draggingTabId !== tab.id) {
                        reorderCanvasTab(draggingTabId, tab.id);
                      }
                      setDraggingTabId(null);
                    }}
                    onDragEnd={() => setDraggingTabId(null)}
                    onPointerDown={(e) => startTabLongPress(tab.id, e)}
                    onPointerMove={moveTabLongPress}
                    onPointerUp={clearTabLongPress}
                    onPointerCancel={clearTabLongPress}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      clearTabLongPress();
                      setTabMenu({ tabId: tab.id, x: e.clientX, y: e.clientY });
                    }}
                    className={`group relative inline-flex items-center gap-1 pl-2.5 pr-1 py-1 rounded-t-xl rounded-b-lg text-xs font-medium border shrink-0 whitespace-nowrap transition-all ${
                      isFocusedOnStage
                        ? 'bg-[var(--theme-bg-elevated)] border-[var(--theme-accent)]/70 text-[var(--theme-text-primary)] shadow-xs'
                        : splitSlot !== undefined
                          ? 'bg-[var(--theme-bg-elevated)]/70 border-[var(--theme-border-strong)] text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)]'
                          : isDocked
                            ? 'bg-indigo-50/70 dark:bg-indigo-950/35 border-indigo-400/50 text-indigo-900 dark:text-indigo-100'
                            : isFloating
                              ? 'bg-sky-50/60 dark:bg-sky-950/30 border-sky-400/50 text-sky-900 dark:text-sky-100'
                              : 'bg-[var(--theme-bg-subtle)]/50 border-dashed border-[var(--theme-border)] text-[var(--theme-text-muted)] hover:bg-[var(--theme-bg-elevated)] hover:text-[var(--theme-text-primary)]'
                    }`}
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={isFocusedOnStage}
                      onClick={() => handleSelectChromeTab(tab)}
                      className="inline-flex items-center gap-1.5 cursor-pointer max-w-[140px] sm:max-w-[184px]"
                      title={
                        isDocked
                          ? `${tab.title} (Bottom Dock) — Click to swap onto stage`
                          : isIdle
                            ? `${tab.title} (Idle) — Click to restore to Canvas stage`
                            : `${tab.title} — Click to focus, long-press or right-click for placement`
                      }
                    >
                      {tab.pinned && (
                        <Pin className="w-2.5 h-2.5 text-indigo-500 shrink-0 fill-current" />
                      )}
                      {iconForKind(tab.kind, tab.url)}
                      <span className="truncate">{tab.title}</span>
                      {splitSlot !== undefined && (
                        <span className="text-[9.5px] font-bold font-mono text-[var(--theme-accent)] shrink-0 tabular-nums">
                          S{splitSlot + 1}
                        </span>
                      )}
                      {isDocked && (
                        <span className="text-[9.5px] font-bold text-indigo-600 dark:text-indigo-300 shrink-0">
                          Dock
                        </span>
                      )}
                      {isFloating && (
                        <span className="text-[9.5px] font-bold text-sky-600 dark:text-sky-300 shrink-0">
                          {fw?.minimized ? 'Min' : 'Float'}
                        </span>
                      )}
                      {isIdle && (
                        <span className="text-[9.5px] font-semibold text-[var(--theme-text-muted)] shrink-0">
                          Idle
                        </span>
                      )}
                      {tab.dirty && (
                        <span
                          className="text-[10px] font-bold text-amber-500 shrink-0"
                          title="Unsaved edits"
                        >
                          *
                        </span>
                      )}
                      {isPlaying && (
                        <span className="text-[9.5px] font-bold text-rose-500 shrink-0">Live</span>
                      )}
                    </button>

                    {/* Keep-Awake Lock Toggle */}
                    <button
                      type="button"
                      data-testid={`top-tab-lock-${tab.id}`}
                      aria-pressed={isLocked}
                      aria-label={
                        isLocked
                          ? `Unlock ${tab.title} (allow smart sleep)`
                          : `Lock ${tab.title} awake in memory`
                      }
                      title={
                        isLocked
                          ? 'Locked Awake — protected from smart sleep (click to unlock)'
                          : 'Lock Awake — keep this window in memory'
                      }
                      onClick={(e) => {
                        e.stopPropagation();
                        clearTabLongPress();
                        toggleCanvasTabLock(tab.id);
                      }}
                      className={`p-0.5 rounded-full cursor-pointer shrink-0 transition-colors ${
                        isLocked
                          ? 'text-amber-500 bg-amber-500/15 opacity-100'
                          : 'opacity-45 group-hover:opacity-90 hover:bg-amber-500/12 hover:text-amber-500'
                      }`}
                    >
                      {isLocked ? (
                        <Lock className="w-2.5 h-2.5" />
                      ) : (
                        <Unlock className="w-2.5 h-2.5" />
                      )}
                    </button>

                    {/* COMPLETE REMOVE FROM CANVAS STUDY — Chrome Top Tab Bar ONLY */}
                    <button
                      type="button"
                      data-tab-close="true"
                      data-testid={`top-tab-close-${tab.id}`}
                      aria-label={`Remove ${tab.title} from Canvas Study`}
                      title={`Remove ${tab.title} from Canvas Study completely`}
                      onClick={(e) => {
                        e.stopPropagation();
                        clearTabLongPress();
                        closeCanvasTab(tab.id);
                      }}
                      className="p-0.5 rounded-full opacity-65 group-hover:opacity-100 hover:bg-rose-500/15 hover:text-rose-500 cursor-pointer shrink-0 transition-colors"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                );
              })}
            </React.Fragment>
          ))}
          {studyTabs.length === 0 && (
            <span className="px-2 text-xs text-[var(--theme-text-muted)] truncate">
              Open study resources from +
            </span>
          )}
        </div>

        {/* Chrome '+' New Resource / App Manager Button pinned cleanly at right edge of Tab Line */}
        <button
          type="button"
          data-testid="canvas-add-btn"
          aria-label="Open App Manager"
          onClick={() => {
            if (isLaunchpadOpen) handleCloseLaunchpad();
            else setLaunchpadMode('modal');
          }}
          className={`inline-flex items-center justify-center w-7 h-7 rounded-full text-xs font-semibold cursor-pointer shrink-0 transition-all ${
            isLaunchpadOpen
              ? 'bg-[var(--theme-accent)] text-white shadow-sm'
              : 'text-[var(--theme-text-secondary)] hover:bg-[var(--theme-bg-elevated)] hover:text-[var(--theme-text-primary)] border border-[var(--theme-border)]/70'
          }`}
          title="Open App Manager (Alt+L)"
        >
          <Plus className="w-4 h-4" />
        </button>
      </header>

      {/* SECONDARY COMPACT WORKSPACE ACTION STRIP (Controls moved off tab line cleanly, zero window overlap) */}
      <div
        data-testid="canvas-action-strip"
        className="h-9 px-2 sm:px-3 border-b border-[var(--theme-border)] bg-[var(--theme-bg-surface)]/80 flex items-center justify-between gap-1.5 sm:gap-2 shrink-0 overflow-hidden"
      >
        <div className="flex-1 min-w-0 flex items-center justify-between gap-2 overflow-x-auto scrollbar-none touch-pan-x">
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            data-testid="canvas-overview-btn"
            aria-label="Open Canvas Overview"
            onClick={() => setOverviewOpen(true)}
            className="inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1 rounded-md border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] hover:border-[var(--theme-accent)] text-[11px] font-semibold text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] cursor-pointer whitespace-nowrap shrink-0 transition-colors"
            title="Workspace Overview (Alt+O)"
          >
            <Layers className="w-3.5 h-3.5 text-[var(--theme-accent)] shrink-0" />
            <span>Overview</span>
            {totalOpenCount > 0 && (
              <span className="font-mono tabular-nums text-[var(--theme-text-muted)]">
                {totalOpenCount}
              </span>
            )}
          </button>

          <button
            type="button"
            data-testid="canvas-open-browser-btn"
            aria-label="Open Web Browser tab"
            onClick={() => {
              if (isLaunchpadOpen) handleCloseLaunchpad();
              openInCanvas({
                kind: 'web',
                entityId: `browser-${Date.now()}`,
                title: 'Web Browser',
                url: BROWSER_HOME_SENTINEL,
                temporary: true,
                targetPane: 'split',
              });
            }}
            className="inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1 rounded-md border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] hover:border-[var(--theme-accent)] text-[11px] font-semibold text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] cursor-pointer whitespace-nowrap shrink-0 transition-colors"
            title="Open built-in Web Browser in Canvas Study"
          >
            <Globe className="w-3.5 h-3.5 text-cyan-500 shrink-0" />
            <span>Browser</span>
          </button>

          {derived.splitTabIds.length >= 2 && (
            <>
              <button
                type="button"
                data-testid="canvas-live-full-btn"
                onClick={() => toggleLiveFullView()}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-[11px] font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                  derived.liveFullView
                    ? 'border-[var(--theme-accent)] bg-[var(--theme-accent)] text-white'
                    : 'border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-[var(--theme-text-secondary)] hover:border-[var(--theme-accent)] hover:text-[var(--theme-accent)]'
                }`}
                title="Live Full-View Mode: view all split windows together"
              >
                <Expand className="w-3 h-3 shrink-0" />
                <span>{derived.liveFullView ? 'Split Stage' : 'Full-View'}</span>
              </button>

              <button
                type="button"
                data-testid="canvas-topbar-switch-btn"
                onClick={() => switchOpenCanvasSides('horizontal')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-[11px] font-semibold text-[var(--theme-text-secondary)] hover:border-[var(--theme-accent)] hover:text-[var(--theme-accent)] cursor-pointer whitespace-nowrap"
                title="Switch Left ↔ Right Sides (Alt+Shift+S)"
              >
                <ArrowLeftRight className="w-3 h-3 shrink-0" />
                <span>Switch</span>
              </button>

              {derived.splitTabIds.length === 3 && (
                <button
                  type="button"
                  data-testid="canvas-topbar-swap-vertical-btn"
                  onClick={() => switchOpenCanvasSides('vertical')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-[11px] font-semibold text-[var(--theme-text-secondary)] hover:border-[var(--theme-accent)] hover:text-[var(--theme-accent)] cursor-pointer whitespace-nowrap"
                  title="Swap Focused Top ↔ Bottom Window"
                >
                  <ArrowUpDown className="w-3 h-3 shrink-0" />
                  <span>Swap Bottom</span>
                </button>
              )}
            </>
          )}

          {(derived.splitTabIds.length + derived.floatingWindows.length + derived.dockedTabIds.length >= 2 ||
            derived.floatingWindows.length >= 1 ||
            derived.dockedTabIds.length >= 1) && (
            <button
              type="button"
              data-testid="canvas-topbar-save-group-btn"
              onClick={openSaveGroupDialog}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-[11px] font-semibold text-[var(--theme-text-secondary)] hover:border-[var(--theme-accent)] hover:text-[var(--theme-accent)] cursor-pointer whitespace-nowrap"
              title="Save Split, Floating & Docked Windows as Study Group"
            >
              <BookmarkPlus className="w-3 h-3 text-indigo-500 shrink-0" />
              <span>Save Group</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {studyTabs.length >= 2 && (
            <button
              type="button"
              data-testid="canvas-action-sync-btn"
              onClick={() => setSyncModalOpen(true)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-[11px] font-semibold text-[var(--theme-text-secondary)] hover:border-[var(--theme-accent)] hover:text-[var(--theme-accent)] cursor-pointer whitespace-nowrap"
              title="Material Sync Rules & Cross-References"
            >
              <Link2 className="w-3 h-3 text-cyan-500 shrink-0" />
              <span className="hidden sm:inline">Sync</span>
            </button>
          )}
          {(canvasWorkspace.customQuests || []).length > 0 && (
            <button
              type="button"
              data-testid="canvas-quest-studio-btn"
              onClick={() => setQuestBarOpen((v) => !v)}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-semibold cursor-pointer whitespace-nowrap ${
                questBarOpen
                  ? 'border-[var(--theme-accent)] text-[var(--theme-accent)] bg-[var(--theme-bg-elevated)]'
                  : 'border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-[var(--theme-text-secondary)] hover:text-[var(--theme-accent)]'
              }`}
              title="Toggle Active Study Quest Bar (Alt+Q)"
            >
              <Compass className="w-3 h-3 text-[var(--theme-accent)]" />
              <span>Quest</span>
            </button>
          )}
          {derived.splitTabIds.length > 0 && (
            <>
              <button
                type="button"
                data-testid="canvas-chrome-pin-btn"
                onClick={() => {
                  const nextPinned = !chromePinnedOpen;
                  setChromePinnedOpen(nextPinned);
                  setChromeAutoHideEnabled(!nextPinned);
                  updateCanvasSettings({ topChromeAutoHide: !nextPinned });
                  if (!nextPinned) {
                    triggerChromeReveal(2400);
                  } else {
                    setChromeRevealed(true);
                  }
                }}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-semibold cursor-pointer whitespace-nowrap ${
                  chromePinnedOpen
                    ? 'border-[var(--theme-accent)] text-[var(--theme-accent)] bg-[var(--theme-bg-elevated)]'
                    : 'border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-[var(--theme-text-secondary)] hover:text-[var(--theme-accent)]'
                }`}
                title={
                  chromePinnedOpen
                    ? 'Bars pinned open — click to enable Auto-Hide while studying'
                    : 'Auto-Hide enabled — click to keep bars always expanded'
                }
              >
                {chromePinnedOpen ? <Pin className="w-3 h-3" /> : <PinOff className="w-3 h-3" />}
                <span className="hidden sm:inline">{chromePinnedOpen ? 'Pinned' : 'Auto'}</span>
              </button>
              {!chromePinnedOpen && chromeAutoHideEnabled && (
                <button
                  type="button"
                  data-testid="canvas-chrome-hide-now-btn"
                  onClick={() => {
                    setChromeHovered(false);
                    setChromeRevealed(false);
                    if (chromeHideTimerRef.current) {
                      window.clearTimeout(chromeHideTimerRef.current);
                      chromeHideTimerRef.current = null;
                    }
                  }}
                  className="inline-flex items-center gap-1 px-1.5 py-1 rounded-md border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-[11px] font-semibold text-[var(--theme-text-muted)] hover:text-[var(--theme-accent)] cursor-pointer whitespace-nowrap"
                  title="Hide top bars now for distraction-free study"
                >
                  <ChevronUp className="w-3 h-3" />
                </button>
              )}
            </>
          )}

          {/* Unified Canvas Study Settings Control Center */}
          <button
            type="button"
            data-testid="canvas-settings-btn"
            aria-label="Canvas Study Settings"
            onClick={() => setSettingsDrawerOpen((v) => !v)}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-semibold cursor-pointer whitespace-nowrap transition-colors ${
              settingsDrawerOpen
                ? 'border-[var(--theme-accent)] bg-[var(--theme-accent)] text-white'
                : 'border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-[var(--theme-text-secondary)] hover:border-[var(--theme-accent)] hover:text-[var(--theme-accent)]'
            }`}
            title="Canvas Study Settings (Split Mode, Bottom Dock, Swap Policy & Window Rules)"
          >
            <Settings className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden md:inline">Settings</span>
          </button>
        </div>
        </div>
        {sectionFocusMode && <CanvasFocusStripControls />}
      </div>
      </div>

      {/* Active Study Quest Bar (Strictly hidden when no quest is active) */}
      {questBarOpen && (
        <CanvasStudyQuestBar
          onOpenQuestRail={() => setQuestStudioOpen(true)}
          onOpenQuestStudio={() => setQuestStudioOpen(true)}
          onDismiss={() => setQuestBarOpen(false)}
        />
      )}

      {/* OPEN CANVAS FLUID STAGE + NON-OVERLAPPING STRAIGHT ICON SIDEBAR RAIL */}
      <div className="flex-1 min-h-0 flex relative overflow-hidden">
        {derived.edgeDockSide === 'left' && (
          <FloatingEdgeIconRail
            side="left"
            onDragTabStart={(tabId) => setDraggingTabId(tabId)}
            onDragTabEnd={() => setDraggingTabId(null)}
          />
        )}

        <div
          ref={stageRef}
          data-canvas-stage="true"
          className="flex-1 min-w-0 min-h-0 flex relative overflow-hidden"
        >
          <CanvasFluidStage
            bounds={stageBounds}
            renderTabContent={(tab, opts) =>
              renderTabContent(tab, { location: 'pane', slotZIndex: opts.slotZIndex })
            }
            draggingTabId={draggingTabId}
            onDragTabStart={(tabId) => setDraggingTabId(tabId)}
            onDragTabEnd={() => setDraggingTabId(null)}
            dragLaunchPayload={dragLaunchPayload}
            onClearLaunchPayload={() => setDragLaunchPayload(null)}
            onOpenSyncForTab={(tabId) => {
              setSyncSourceTabId(tabId);
              setSyncModalOpen(true);
            }}
            onOpenLaunchpad={() => setLaunchpadMode('modal')}
            onOpenOverview={() => setOverviewOpen(true)}
            onSaveStudyGroup={openSaveGroupDialog}
          />

          <CanvasFloatingWindowLayer
            bounds={stageBounds}
            renderTabContent={(tab, opts) =>
              renderTabContent(tab, {
                location: 'floating',
                slotZIndex: opts.slotZIndex,
                slotOpacity: opts.slotOpacity,
                compactMini: opts.compactMini,
              })
            }
            onDragTabStart={(tabId) => setDraggingTabId(tabId)}
            onDragTabEnd={() => setDraggingTabId(null)}
          />

          {/* Application Launchpad strictly scoped inside Canvas Study's internal stage area */}
          <CanvasFullLaunchpad
            open={isLaunchpadOpen}
            stageBounds={stageBounds}
            onClose={handleCloseLaunchpad}
            onDragPayloadChange={setDragLaunchPayload}
          />

          {/* Bottom Hovering Dock (Parked/Warm screens only; closing moves to Idle in Top Bar) */}
          <CanvasBottomDock
            dockedTabs={dockedTabs}
            settings={derived.settings}
            onDragTabStart={(id) => setDraggingTabId(id)}
            onDragTabEnd={() => setDraggingTabId(null)}
          />

          {/* Unified Canvas Study Settings Drawer (Scoped strictly inside Canvas stage) */}
          <CanvasSettingsDrawer
            open={settingsDrawerOpen}
            onClose={() => setSettingsDrawerOpen(false)}
            settings={derived.settings}
            dockedCount={dockedTabs.length}
            splitCount={derived.splitTabIds.length}
            floatingCount={derived.floatingWindows.length}
          />
        </div>

        {derived.edgeDockSide === 'right' && (
          <FloatingEdgeIconRail
            side="right"
            onDragTabStart={(tabId) => setDraggingTabId(tabId)}
            onDragTabEnd={() => setDraggingTabId(null)}
          />
        )}
      </div>

      {/* 4-Finger Open Canvas Spatial Overview */}
      <CanvasOpenCanvasOverview
        open={overviewOpen}
        onClose={() => setOverviewOpen(false)}
        bounds={stageBounds}
      />

      {/* Quest Sequence Studio Modal */}
      <CanvasQuestStudioModal
        open={questStudioOpen}
        onClose={() => setQuestStudioOpen(false)}
      />

      {/* Chrome Tab Long-Press / Right-Click Context Menu */}
      <CanvasContextMenu
        open={Boolean(tabMenu && contextTab)}
        anchorEl={null}
        anchorPoint={tabMenu ? { x: tabMenu.x, y: tabMenu.y } : null}
        onClose={() => setTabMenu(null)}
        items={tabContextMenuItems}
        width={240}
        testId="canvas-tab-context-menu"
        ariaLabel="Chrome tab actions"
      />

      {/* Material Sync Rules & Cross-References Modal */}
      {syncModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="workspace-sync-modal"
          onClick={() => setSyncModalOpen(false)}
          className="fixed inset-0 z-[210] bg-slate-950/75 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] shadow-2xl overflow-hidden flex flex-col max-h-[82vh]"
          >
            <div className="px-4 py-3 border-b border-[var(--theme-border)] flex items-center justify-between">
              <span className="text-sm font-bold flex items-center gap-1.5">
                <Link2 className="w-4 h-4 text-cyan-500" /> Linked Materials &amp; Pane Sync Rules
              </span>
              <button
                type="button"
                aria-label="Close sync modal"
                onClick={() => setSyncModalOpen(false)}
                className="p-1 rounded hover:bg-[var(--theme-bg-elevated)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
              <div className="p-3 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)]/60 space-y-2.5">
                <div className="font-bold text-[11px] uppercase tracking-wider text-[var(--theme-text-muted)]">
                  Connect Two Open Materials
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <select
                    aria-label="Source tab"
                    value={syncSourceTabId}
                    onChange={(e) => setSyncSourceTabId(e.target.value)}
                    className="px-2 py-1.5 rounded-lg border border-[var(--theme-border)] text-xs"
                  >
                    <option value="">Select source material...</option>
                    {studyTabs.map((t) => (
                      <option key={t.id} value={t.id}>
                        [{t.kind.toUpperCase()}] {t.title}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Target tab"
                    value={syncTargetTabId}
                    onChange={(e) => setSyncTargetTabId(e.target.value)}
                    className="px-2 py-1.5 rounded-lg border border-[var(--theme-border)] text-xs"
                  >
                    <option value="">Select target material...</option>
                    {studyTabs.map((t) => (
                      <option key={t.id} value={t.id}>
                        [{t.kind.toUpperCase()}] {t.title}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <select
                    aria-label="Sync mode"
                    value={syncModeDraft}
                    onChange={(e) => setSyncModeDraft(e.target.value as CanvasSyncRule['mode'])}
                    className="px-2 py-1.5 rounded-lg border border-[var(--theme-border)] text-xs"
                  >
                    <option value="page-to-note">PDF Page → Note Context</option>
                    <option value="video-to-note">Video Timestamp → Note</option>
                    <option value="note-to-doc">Note Citation → PDF Page</option>
                    <option value="bidirectional">Bidirectional Sync</option>
                  </select>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={!syncSourceTabId || !syncTargetTabId || syncSourceTabId === syncTargetTabId}
                      onClick={() => {
                        const sTab = tabMap.get(syncSourceTabId);
                        const tTab = tabMap.get(syncTargetTabId);
                        if (!sTab || !tTab) return;
                        addMaterialLink({
                          sourceKind: sTab.kind,
                          sourceEntityId: sTab.entityId,
                          targetKind: tTab.kind,
                          targetEntityId: tTab.entityId,
                          label: `${sTab.title} ↔ ${tTab.title}`,
                        });
                      }}
                      className="px-2.5 py-1.5 rounded-lg border border-[var(--theme-border)] hover:border-indigo-400 font-semibold disabled:opacity-40 cursor-pointer whitespace-nowrap"
                    >
                      + Link Reference
                    </button>
                    <button
                      type="button"
                      data-testid="sync-add-rule-btn"
                      disabled={!syncSourceTabId || !syncTargetTabId || syncSourceTabId === syncTargetTabId}
                      onClick={() => {
                        upsertSyncRule({
                          sourceTabId: syncSourceTabId,
                          targetTabId: syncTargetTabId,
                          mode: syncModeDraft,
                          enabled: true,
                        });
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-[var(--theme-accent)] text-white font-semibold disabled:opacity-40 cursor-pointer whitespace-nowrap"
                    >
                      + Enable Sync Rule
                    </button>
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="font-bold text-[11px] uppercase tracking-wider text-[var(--theme-text-muted)]">
                  Active Sync Rules ({canvasWorkspace.syncRules?.length || 0})
                </div>
                {(canvasWorkspace.syncRules || []).length === 0 ? (
                  <p className="text-[11px] text-[var(--theme-text-muted)]">
                    No sync rules active. Pair a PDF or Video with a Note above.
                  </p>
                ) : (
                  (canvasWorkspace.syncRules || []).map((r) => {
                    const src = tabMap.get(r.sourceTabId);
                    const tgt = tabMap.get(r.targetTabId);
                    return (
                      <div
                        key={r.id}
                        className="p-2 rounded-lg border border-[var(--theme-border)] flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="font-semibold truncate">
                            {src?.title || 'Closed Tab'} → {tgt?.title || 'Closed Tab'}
                          </p>
                          <p className="text-[10px] text-[var(--theme-text-muted)]">{r.mode}</p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <input
                            type="checkbox"
                            checked={r.enabled}
                            onChange={() => toggleSyncRuleById(r.id)}
                            aria-label="Toggle sync rule"
                          />
                          <button
                            type="button"
                            onClick={() => removeSyncRuleById(r.id)}
                            className="p-1 text-[var(--theme-text-muted)] hover:text-rose-500 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              <div className="space-y-1.5">
                <div className="font-bold text-[11px] uppercase tracking-wider text-[var(--theme-text-muted)]">
                  Linked Material Cross-References ({canvasWorkspace.materialLinks?.length || 0})
                </div>
                {(canvasWorkspace.materialLinks || []).length === 0 ? (
                  <p className="text-[11px] text-[var(--theme-text-muted)]">
                    No reference links saved yet. Use + Link inside PDF or YouTube panes, or add one above.
                  </p>
                ) : (
                  (canvasWorkspace.materialLinks || []).map((lnk) => (
                    <div
                      key={lnk.id}
                      className="p-2 rounded-lg border border-[var(--theme-border)] flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold truncate">
                          {lnk.label || `${lnk.sourceKind} → ${lnk.targetKind}`}
                        </p>
                        <p className="text-[10px] text-[var(--theme-text-muted)]">
                          {lnk.sourceKind}
                          {lnk.sourcePageOrSec ? ` (${lnk.sourcePageOrSec})` : ''} ↔ {lnk.targetKind}
                          {lnk.targetPageOrSec ? ` (${lnk.targetPageOrSec})` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {lnk.sourceKind === 'youtube' && lnk.sourcePageOrSec !== undefined && (
                          <button
                            type="button"
                            onClick={() => {
                              seekYoutubeTimestamp({ seconds: lnk.sourcePageOrSec! });
                              setSyncModalOpen(false);
                            }}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[var(--theme-accent)] text-white text-[10px] font-semibold cursor-pointer"
                          >
                            <ExternalLink className="w-2.5 h-2.5" /> Jump
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => removeMaterialLinkById(lnk.id)}
                          className="p-1 text-[var(--theme-text-muted)] hover:text-rose-500 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}
      {/* Inline Save & Manage Study Groups Modal (Zero browser prompt/alert dialogs) */}
      {saveGroupModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="save-study-group-modal"
          onClick={() => {
            setSaveGroupModalOpen(false);
            setEditingSavedGroupId(null);
          }}
          className="fixed inset-0 z-[215] bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg max-h-[85vh] flex flex-col rounded-2xl border border-[var(--theme-border-strong)] bg-[var(--theme-bg-surface)] shadow-2xl overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-[var(--theme-border)] flex items-center justify-between shrink-0">
              <span className="text-sm font-bold flex items-center gap-1.5">
                <BookmarkPlus className="w-4 h-4 text-[var(--theme-accent)]" /> Study Groups
              </span>
              <button
                type="button"
                onClick={() => {
                  setSaveGroupModalOpen(false);
                  setEditingSavedGroupId(null);
                }}
                aria-label="Close save group modal"
                className="p-1 rounded hover:bg-[var(--theme-bg-elevated)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-4 overflow-y-auto">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const clean = groupNameDraft.trim() || 'Study Group';
                  saveWorkspacePreset(clean);
                  setGroupNameDraft('');
                  setSaveGroupModalOpen(false);
                }}
                className="space-y-2.5"
              >
                <p className="text-xs text-[var(--theme-text-muted)]">
                  Capture your current workspace arrangement (
                  {[
                    derived.splitTabIds.length > 0 ? `${derived.splitTabIds.length} split` : null,
                    derived.floatingWindows.length > 0
                      ? `${derived.floatingWindows.length} floating`
                      : null,
                    derived.dockedTabIds.length > 0 ? `${derived.dockedTabIds.length} docked` : null,
                  ]
                    .filter(Boolean)
                    .join(' · ') || 'current layout'}
                  ) with exact window positions &amp; tabs.
                </p>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    autoFocus
                    data-testid="save-study-group-input"
                    value={groupNameDraft}
                    onChange={(e) => setGroupNameDraft(e.target.value)}
                    placeholder="e.g. Organic Chem Lecture + Notes"
                    className="flex-1 px-3 py-2 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-xs focus:outline-none focus:border-[var(--theme-accent)]"
                  />
                  <button
                    type="submit"
                    data-testid="save-study-group-confirm-btn"
                    className="px-3.5 py-2 rounded-xl bg-[var(--theme-accent)] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                  >
                    Save Group
                  </button>
                </div>
              </form>

              {(canvasWorkspace.savedWorkspaces || []).length > 0 && (
                <div className="space-y-2 pt-2 border-t border-[var(--theme-border)]">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--theme-text-muted)]">
                    Saved Study Groups ({(canvasWorkspace.savedWorkspaces || []).length})
                  </div>
                  <div className="space-y-2">
                    {(canvasWorkspace.savedWorkspaces || []).map((preset) => {
                      const summary = summarizeOpenCanvasSavedGroupPure(preset, studyTabs);
                      const isEditing = editingSavedGroupId === preset.id;
                      return (
                        <div
                          key={preset.id}
                          data-testid={`saved-group-card-${preset.id}`}
                          className="p-2.5 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)]/70 space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            {isEditing ? (
                              <form
                                className="flex-1 flex items-center gap-1.5"
                                onSubmit={(e) => {
                                  e.preventDefault();
                                  const nextName = editingSavedGroupName.trim();
                                  if (nextName) renameWorkspacePreset(preset.id, nextName);
                                  setEditingSavedGroupId(null);
                                }}
                              >
                                <input
                                  type="text"
                                  autoFocus
                                  data-testid={`saved-group-rename-input-${preset.id}`}
                                  value={editingSavedGroupName}
                                  onChange={(e) => setEditingSavedGroupName(e.target.value)}
                                  className="flex-1 px-2 py-1 rounded-lg border border-[var(--theme-accent)] bg-[var(--theme-bg-surface)] text-xs focus:outline-none"
                                />
                                <button
                                  type="submit"
                                  data-testid={`saved-group-rename-save-${preset.id}`}
                                  aria-label="Save study group name"
                                  className="p-1 rounded-lg bg-[var(--theme-accent)] text-white cursor-pointer"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                </button>
                              </form>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  restoreWorkspacePreset(preset.id);
                                  setSaveGroupModalOpen(false);
                                }}
                                className="min-w-0 flex-1 text-left cursor-pointer group"
                              >
                                <div className="text-xs font-bold truncate group-hover:text-[var(--theme-accent)] transition-colors">
                                  {preset.name}
                                </div>
                                <div className="text-[10.5px] text-[var(--theme-text-muted)] tabular-nums">
                                  {[
                                    summary.splitCount > 0 ? `${summary.splitCount} split` : null,
                                    summary.floatingCount > 0
                                      ? `${summary.floatingCount} floating`
                                      : null,
                                    summary.dockedCount > 0 ? `${summary.dockedCount} docked` : null,
                                  ]
                                    .filter(Boolean)
                                    .join(' · ') || '0 windows'}
                                </div>
                              </button>
                            )}

                            {!isEditing && (
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  data-testid={`saved-group-restore-${preset.id}`}
                                  onClick={() => {
                                    restoreWorkspacePreset(preset.id);
                                    setSaveGroupModalOpen(false);
                                  }}
                                  className="px-2 py-1 rounded-lg bg-[var(--theme-accent)] text-white text-[10.5px] font-semibold cursor-pointer"
                                >
                                  Open
                                </button>
                                <button
                                  type="button"
                                  data-testid={`saved-group-update-${preset.id}`}
                                  aria-label={`Update ${preset.name} with current layout`}
                                  title="Overwrite this group with current Split + Floating + Dock layout"
                                  onClick={() => updateWorkspacePresetSnapshot(preset.id)}
                                  className="p-1.5 rounded-lg border border-[var(--theme-border)] text-[var(--theme-text-secondary)] hover:border-[var(--theme-accent)] hover:text-[var(--theme-accent)] cursor-pointer"
                                >
                                  <RefreshCw className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  data-testid={`saved-group-rename-${preset.id}`}
                                  aria-label={`Rename ${preset.name}`}
                                  title="Rename Study Group"
                                  onClick={() => {
                                    setEditingSavedGroupId(preset.id);
                                    setEditingSavedGroupName(preset.name);
                                  }}
                                  className="p-1.5 rounded-lg border border-[var(--theme-border)] text-[var(--theme-text-secondary)] hover:border-[var(--theme-accent)] hover:text-[var(--theme-accent)] cursor-pointer"
                                >
                                  <Pencil className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  data-testid={`saved-group-delete-${preset.id}`}
                                  aria-label={`Delete ${preset.name}`}
                                  title="Delete Study Group"
                                  onClick={() => deleteWorkspacePreset(preset.id)}
                                  className="p-1.5 rounded-lg border border-[var(--theme-border)] text-[var(--theme-text-muted)] hover:border-rose-400 hover:text-rose-500 cursor-pointer"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            )}
                          </div>

                          {summary.totalCount > 0 && (
                            <div className="flex flex-wrap gap-1 pt-0.5">
                              {summary.splitTitles.map((title, i) => (
                                <span
                                  key={`s-${i}`}
                                  className="text-[10px] px-1.5 py-0.5 rounded bg-indigo-500/12 text-indigo-600 dark:text-indigo-300 border border-indigo-500/20 max-w-[160px] truncate"
                                >
                                  Split: {title}
                                </span>
                              ))}
                              {summary.floatingTitles.map((title, i) => (
                                <span
                                  key={`f-${i}`}
                                  className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/12 text-amber-700 dark:text-amber-300 border border-amber-500/20 max-w-[160px] truncate"
                                >
                                  Float: {title}
                                </span>
                              ))}
                              {summary.dockedTitles.map((title, i) => (
                                <span
                                  key={`d-${i}`}
                                  className="text-[10px] px-1.5 py-0.5 rounded bg-cyan-500/12 text-cyan-700 dark:text-cyan-300 border border-cyan-500/20 max-w-[160px] truncate"
                                >
                                  Dock: {title}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
