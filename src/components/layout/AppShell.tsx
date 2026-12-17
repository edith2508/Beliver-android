import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlarmClock,
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  Clock,
  Compass,
  Download,
  FileText,
  FolderArchive,
  KeyRound,
  Layers,
  LayoutGrid,
  Maximize,
  Minimize,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  Pause,
  Play,
  RotateCcw,
  Settings,
  ShieldCheck,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
  Youtube,
} from 'lucide-react';
import { usePomodoroSecondsLeft, useStudy, type PomodoroMode } from '../../context/StudyContext';
import {
  acknowledgeAndroidWidgetAction,
  consumePendingAndroidDeepLink,
  consumePendingAndroidShare,
  consumePendingWidgetChecklistActions,
  exitAndroidApp,
  fireNativeStudyNotification,
  hideNativeSplashScreen,
  isNativeAndroid,
  resolveBackButtonAction,
  saveRollingAutoBackupNative,
  scheduleDailyRevisionReminders,
  subscribeAndroidAppLifecycle,
  subscribeAndroidHardwareBack,
  subscribeAndroidKeyboardRestore,
  subscribeAndroidSharedContent,
  subscribeAndroidShortcutDeepLink,
  subscribeNativeNotificationTap,
  subscribeWidgetChecklistAction,
  syncAndroidStatusBar,
  triggerNativeHaptic,
  updateAndroidStudyWidget,
  type NativeSharedContentEvent,
} from '../../lib/androidBridge';
import {
  acknowledgeAutoBackupNotice,
  buildActionableStudyNotifications,
  classifySharedContent,
  computeLastStudiedDateISOPure,
  deduplicateWidgetActionsPure,
  findDueWebCustomReminders,
  formatAutoBackupCountsSummary,
  getOrCreateAppSessionId,
  parseDeepLinkIntent,
  readAutoBackupConfig,
  readPrivacyLockConfig,
  readReminderConfig,
  recordAutoBackupRun,
  shouldRunDailyAutoBackup,
  shouldShowAutoBackupNoticeOnOpen,
  snoozeCustomReminderPure,
  writeAutoBackupConfig,
  writeLocalAutoBackupSnapshot,
  writeReminderConfig,
  type CustomStudyReminder,
  type PendingAutoBackupNotice,
  type PrivacyLockConfig,
  type RevisionReminderConfig,
} from '../../lib/androidPowerEngine';
import { BROWSER_HOME_SENTINEL } from '../../lib/canvasBrowserEngine';
import { handleNativeBrowserHardwareBack } from '../../lib/canvasBrowserBridge';
import { resolveVideoProgressKey } from '../../lib/canvasHelpers';
import { flushPendingDbWrites } from '../../lib/db';
import { clampGeminiKeyIndex, normalizeGeminiKeys } from '../../lib/geminiEngine';
import { buildConsistencyHeatmap, computeSyllabusTelemetry } from '../../lib/dashboardHelpers';
import { buildDailyBrief, diffDaysISO, formatLocalDateISO } from '../../lib/scheduler';
import { THEME_CATALOG } from '../../lib/themeCatalog';
import {
  buildAndroidBackgroundBriefSnapshot,
  readCustomChecklistItems,
  readStickyNotes,
  toggleCustomChecklistItem,
  writeCustomChecklistItems,
  type AndroidChecklistWidgetItem,
  type AndroidWidgetChecklistAction,
} from '../../lib/widgetSuiteEngine';
import type { WorkspaceSection } from '../../types/study';
import { ContextualAiDrawer } from '../ai/ContextualAiDrawer';
import { PersistentYouTubeLayer } from '../canvas/PersistentYouTubeLayer';
import { PersistentWebDriveLayer } from '../canvas/PersistentWebDriveLayer';
import { setNativeWebViewOverlayLock } from '../canvas/webDriveSessionRegistry';
import { getVideoCommandController, registerVideoSlot } from '../canvas/youtubeSessionRegistry';
import { AppPrivacyLockGate } from './AppPrivacyLockGate';
import { BackupVaultModal } from './BackupVaultModal';
import { GeminiVaultModal } from './GeminiVaultModal';
import { SettingsPowerSection } from './SettingsPowerSection';
import { SettingsRecycleBinWindow } from './SettingsRecycleBinWindow';
import { SettingsWidgetsWindow, ANDROID_HOME_WIDGETS } from './SettingsWidgetsWindow';
import { NumericDraftInput } from '../common/NumericDraftInput';
import { OfflineIndicator } from '../common/OfflineIndicator';
import { PWAInstallButton } from '../common/PWAInstallButton';
import { CardLaunchMenuHost } from '../common/useCardCanvasLaunch';

function BeliverLogoMark({ className = 'w-8 h-8' }: { className?: string }) {
  return (
    <img
      src="/beliver-logo.png"
      alt="BELIVER"
      referrerPolicy="no-referrer"
      className={`${className} object-cover select-none shadow-xs`}
    />
  );
}

const NAV_ITEMS: Array<{
  id: WorkspaceSection;
  label: string;
  shortLabel: string;
  iconColor: string;
  badgeBg: string;
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'brief', label: "Today's Brief", shortLabel: 'Brief', iconColor: 'text-indigo-500', badgeBg: 'from-indigo-500 to-violet-600', Icon: Compass },
  { id: 'syllabus', label: 'Syllabus Matrix', shortLabel: 'Syllabus', iconColor: 'text-violet-500', badgeBg: 'from-violet-500 to-purple-600', Icon: CalendarClock },
  { id: 'resources', label: 'Resource Library', shortLabel: 'Resources', iconColor: 'text-emerald-500', badgeBg: 'from-emerald-500 to-teal-600', Icon: FolderArchive },
  { id: 'canvas', label: 'Canvas Studies', shortLabel: 'Canvas', iconColor: 'text-cyan-500', badgeBg: 'from-cyan-500 to-blue-600', Icon: Layers },
  { id: 'notes', label: 'Smart Notes', shortLabel: 'Notes', iconColor: 'text-blue-500', badgeBg: 'from-blue-500 to-indigo-600', Icon: FileText },
  { id: 'practice', label: 'Study Studio', shortLabel: 'Studio', iconColor: 'text-pink-500', badgeBg: 'from-pink-500 to-indigo-600', Icon: Sparkles },
];

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function formatCountdownMMSS(totalSecs: number): string {
  const m = Math.floor(Math.max(0, totalSecs) / 60);
  const s = Math.max(0, totalSecs) % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function LiveClockBadge() {
  const [nowClock, setNowClock] = useState(() => new Date());

  useEffect(() => {
    let timeoutId: number | null = null;
    const scheduleNextMinute = () => {
      const now = new Date();
      setNowClock(now);
      const msToNextMinute = Math.max(1000, (60 - now.getSeconds()) * 1000 - now.getMilliseconds() + 50);
      timeoutId = window.setTimeout(() => {
        if (document.visibilityState === 'visible') {
          setNowClock(new Date());
        }
        scheduleNextMinute();
      }, msToNextMinute);
    };
    const onVis = () => {
      if (document.visibilityState === 'visible') {
        setNowClock(new Date());
      }
    };
    scheduleNextMinute();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      if (timeoutId !== null) window.clearTimeout(timeoutId);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  return (
    <span className="hidden xl:inline-flex items-center gap-1.5 text-[11px] font-mono font-medium text-slate-500 dark:text-slate-400 tabular-nums shrink-0 whitespace-nowrap">
      <Clock className="w-3 h-3 text-indigo-500" />
      <span>{nowClock.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
      <span aria-hidden="true">·</span>
      <span>{nowClock.toLocaleDateString([], { weekday: 'short', day: '2-digit', month: 'short' })}</span>
    </span>
  );
}

function HeaderPomodoroControls({ activeFocusTopicTitle }: { activeFocusTopicTitle: string }) {
  const {
    preferences,
    pomodoroMode,
    pomodoroRunning,
    pomodoroMinimized,
    setPomodoroOverlayOpen,
    startPomodoro,
    pausePomodoro,
    resetPomodoro,
    stopAndExitPomodoro,
    quickStartBackgroundFocus,
    cyclePomodoroMode,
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

  if (!showLivePomodoroPill) {
    return (
      <div
        data-testid="quick-focus-launcher"
        className="inline-flex items-center rounded-xl border border-rose-300/80 dark:border-rose-700/70 bg-gradient-to-r from-rose-50 to-amber-50 dark:from-rose-950/40 dark:to-amber-950/30 overflow-hidden shadow-xs shrink-0"
      >
        <button
          type="button"
          aria-label="Quick Focus"
          onClick={quickStartBackgroundFocus}
          className="inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 text-xs font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-100/70 dark:hover:bg-rose-900/40 whitespace-nowrap cursor-pointer"
          title="Start Pomodoro sprint immediately in background"
        >
          <AlarmClock className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
          <span><span className="hidden sm:inline">Quick </span>Focus</span>
        </button>
        <span className="hidden sm:inline-block w-px h-5 bg-rose-200 dark:bg-rose-800" />
        <button
          type="button"
          aria-label="Open Focus Studio"
          onClick={() => setPomodoroOverlayOpen(true)}
          className="hidden sm:inline-flex px-2 sm:px-2.5 py-1.5 text-xs font-extrabold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100/70 dark:hover:bg-indigo-950/60 whitespace-nowrap cursor-pointer"
          title="Open Full Focus Mode Studio"
        >
          Studio
        </button>
      </div>
    );
  }

  return (
    <div
      data-testid="live-focus-pill"
      className="inline-flex items-center gap-1.5 px-2 py-1 rounded-xl border border-indigo-300 dark:border-indigo-700 bg-gradient-to-r from-indigo-50 via-violet-50 to-rose-50 dark:from-indigo-950/60 dark:via-violet-950/50 dark:to-rose-950/40 text-xs font-semibold shadow-xs shrink-0"
    >
      <button
        type="button"
        onClick={cyclePomodoroMode}
        className="px-1.5 py-0.5 rounded-md bg-gradient-to-r from-indigo-600 to-violet-600 text-white text-[10px] font-extrabold uppercase tracking-wide cursor-pointer"
        title="Cycle Study / Short / Long mode"
      >
        {pomodoroMode}
      </button>
      <button
        type="button"
        onClick={() => setPomodoroOverlayOpen(true)}
        className="font-mono font-extrabold text-indigo-800 dark:text-indigo-200 tabular-nums px-1 py-0.5 rounded hover:bg-white/70 dark:hover:bg-slate-800 cursor-pointer"
        title="Open Focus Mode Studio"
      >
        {formatCountdownMMSS(pomodoroSecondsLeft)}
      </button>
      {activeFocusTopicTitle && (
        <span
          className="hidden xl:inline-block max-w-[120px] truncate text-[10px] font-semibold text-slate-600 dark:text-slate-300 px-1.5 py-0.5 rounded bg-white/80 dark:bg-slate-900/70 border border-indigo-200/70 dark:border-indigo-800"
          title={activeFocusTopicTitle}
        >
          {activeFocusTopicTitle}
        </span>
      )}
      <button
        type="button"
        aria-label={pomodoroRunning ? 'Pause Focus Timer' : 'Resume Focus Timer'}
        onClick={pomodoroRunning ? pausePomodoro : startPomodoro}
        className="p-1 rounded-lg hover:bg-white/80 dark:hover:bg-slate-800 text-indigo-700 dark:text-indigo-300 cursor-pointer"
        title={pomodoroRunning ? 'Pause' : 'Resume'}
      >
        {pomodoroRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
      </button>
      <button
        type="button"
        aria-label="Reset Focus Timer"
        onClick={resetPomodoro}
        className="hidden sm:inline-flex p-1 rounded-lg hover:bg-white/80 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
        title="Reset timer"
      >
        <RotateCcw className="w-3 h-3" />
      </button>
      <button
        type="button"
        aria-label="Expand Focus Studio"
        onClick={() => setPomodoroOverlayOpen(true)}
        className="p-1 rounded-lg hover:bg-white/80 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
        title="Open Focus Mode Studio"
      >
        <Maximize className="w-3 h-3" />
      </button>
      <button
        type="button"
        aria-label="Stop and Exit Focus"
        onClick={stopAndExitPomodoro}
        className="p-1 rounded-lg hover:bg-rose-100 dark:hover:bg-rose-950/60 text-rose-600 dark:text-rose-400 cursor-pointer"
        title="Stop & Exit Focus"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}

function FocusBarPomodoroControls() {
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

  if (!showLivePomodoroPill) {
    return (
      <div
        data-testid="focus-bar-quick-focus"
        className="inline-flex items-center rounded-xl border border-rose-300/80 dark:border-rose-700/70 bg-gradient-to-r from-rose-50 to-amber-50 dark:from-rose-950/40 dark:to-amber-950/30 overflow-hidden shadow-2xs shrink-0"
      >
        <button
          type="button"
          aria-label="Quick Focus"
          onClick={quickStartBackgroundFocus}
          className="inline-flex items-center gap-1 px-2 py-1 text-xs font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-100/70 dark:hover:bg-rose-900/40 whitespace-nowrap cursor-pointer"
          title="Start Pomodoro sprint immediately in background"
        >
          <AlarmClock className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
          <span><span className="hidden sm:inline">Quick </span>Focus</span>
        </button>
        <span className="w-px h-4 bg-rose-200 dark:bg-rose-800" />
        <button
          type="button"
          aria-label="Open Focus Studio"
          onClick={() => setPomodoroOverlayOpen(true)}
          className="px-2 py-1 text-xs font-extrabold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100/70 dark:hover:bg-indigo-950/60 whitespace-nowrap cursor-pointer"
          title="Open Full Focus Mode Studio"
        >
          Studio
        </button>
      </div>
    );
  }

  return (
    <div
      data-testid="focus-bar-live-pill"
      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-xl border border-indigo-300 dark:border-indigo-700 bg-gradient-to-r from-indigo-50 via-violet-50 to-rose-50 dark:from-indigo-950/60 dark:via-violet-950/50 dark:to-rose-950/40 text-xs font-semibold shadow-2xs shrink-0"
    >
      <button
        type="button"
        onClick={cyclePomodoroMode}
        className="hidden sm:inline-flex px-1.5 py-0.5 rounded-md bg-gradient-to-r from-indigo-600 to-violet-600 text-white text-[10px] font-extrabold uppercase tracking-wide cursor-pointer"
        title="Cycle Study / Short / Long mode"
      >
        {pomodoroMode}
      </button>
      <button
        type="button"
        onClick={() => setPomodoroOverlayOpen(true)}
        className="font-mono font-extrabold text-indigo-800 dark:text-indigo-200 tabular-nums px-1 py-0.5 rounded hover:bg-white/70 dark:hover:bg-slate-800 cursor-pointer"
        title="Open Focus Mode Studio"
      >
        {formatCountdownMMSS(pomodoroSecondsLeft)}
      </button>
      <button
        type="button"
        aria-label={pomodoroRunning ? 'Pause Focus Timer' : 'Resume Focus Timer'}
        onClick={pomodoroRunning ? pausePomodoro : startPomodoro}
        className="p-1 rounded-lg hover:bg-white/80 dark:hover:bg-slate-800 text-indigo-700 dark:text-indigo-300 cursor-pointer"
        title={pomodoroRunning ? 'Pause' : 'Resume'}
      >
        {pomodoroRunning ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
      </button>
      <button
        type="button"
        aria-label="Open Quick Focus Studio"
        onClick={() => setPomodoroOverlayOpen(true)}
        className="p-1 rounded-lg hover:bg-white/80 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
        title="Open Focus Mode Studio"
      >
        <Maximize className="w-3 h-3" />
      </button>
      <button
        type="button"
        aria-label="Stop Quick Focus Timer"
        onClick={stopAndExitPomodoro}
        className="p-1 rounded-lg hover:bg-rose-100 dark:hover:bg-rose-950/60 text-rose-600 dark:text-rose-400 cursor-pointer"
        title="Stop & Reset Timer"
      >
        <X className="w-3 h-3" />
      </button>
    </div>
  );
}

function FocusModeStudioModal({ activeFocusTopicTitle }: { activeFocusTopicTitle: string }) {
  const {
    preferences,
    subjects,
    topics,
    pomodoroMode,
    pomodoroRunning,
    pomodoroFocusLabel,
    setPomodoroFocusLabel,
    setPomodoroOverlayOpen,
    setPomodoroMinimized,
    startPomodoro,
    pausePomodoro,
    resetPomodoro,
    stopAndExitPomodoro,
    setPomodoroModeDirect,
    applyPomodoroSettings,
    clearPomodoroStats,
  } = useStudy();
  const pomodoroSecondsLeft = usePomodoroSecondsLeft();

  const [workMinsDraft, setWorkMinsDraft] = useState(preferences.pomodoroSettings.workMins);
  const [shortMinsDraft, setShortMinsDraft] = useState(preferences.pomodoroSettings.shortMins);
  const [longMinsDraft, setLongMinsDraft] = useState(preferences.pomodoroSettings.longMins);

  useEffect(() => {
    setWorkMinsDraft(preferences.pomodoroSettings.workMins);
    setShortMinsDraft(preferences.pomodoroSettings.shortMins);
    setLongMinsDraft(preferences.pomodoroSettings.longMins);
  }, [preferences.pomodoroSettings]);

  const totalModeSeconds = useMemo(() => {
    const m =
      pomodoroMode === 'work'
        ? preferences.pomodoroSettings.workMins
        : pomodoroMode === 'short'
          ? preferences.pomodoroSettings.shortMins
          : preferences.pomodoroSettings.longMins;
    return Math.max(10, Math.round((Number(m) || 25) * 60));
  }, [pomodoroMode, preferences.pomodoroSettings]);

  const ringRadius = 86;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringProgress = Math.max(0, Math.min(1, pomodoroSecondsLeft / totalModeSeconds));
  const ringOffset = ringCircumference * (1 - ringProgress);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Focus Mode Studio"
      className="fixed inset-0 z-[210] bg-slate-950/85 flex items-center justify-center p-4 no-print"
    >
      <div className="w-full max-w-lg rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl p-6 space-y-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-rose-500 to-indigo-600 text-white flex items-center justify-center">
              <AlarmClock className="w-4 h-4" />
            </span>
            <div>
              <h3 className="font-display font-bold text-base">Focus Mode Studio</h3>
              <p className="text-[11px] text-slate-500">Pomodoro Sprint Engine • Auto-logs Consistency Heatmap</p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Minimize Focus Studio"
            onClick={() => {
              setPomodoroMinimized(true);
              setPomodoroOverlayOpen(false);
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Minimize className="w-3.5 h-3.5" /> Run in Background
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="grid grid-cols-3 gap-2 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
          {([
            ['work', 'Study Sprint'],
            ['short', 'Short Break'],
            ['long', 'Long Break'],
          ] as Array<[PomodoroMode, string]>).map(([mode, label]) => (
            <button
              key={mode}
              type="button"
              onClick={() => setPomodoroModeDirect(mode)}
              className={`py-2 rounded-lg text-xs font-bold cursor-pointer transition-all ${
                pomodoroMode === mode
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-700'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Optional Focus Target Tagging */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <select
            aria-label="Focus Subject"
            value={pomodoroFocusLabel.subjectId}
            onChange={(e) =>
              setPomodoroFocusLabel((prev) => ({ ...prev, subjectId: e.target.value, topicId: '' }))
            }
            className="px-2.5 py-1.5 rounded-xl border text-xs font-semibold"
          >
            <option value="">Focus Subject (Optional)</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.code} — {s.name}
              </option>
            ))}
          </select>
          <select
            aria-label="Focus Topic"
            value={pomodoroFocusLabel.topicId}
            onChange={(e) => setPomodoroFocusLabel((prev) => ({ ...prev, topicId: e.target.value }))}
            className="px-2.5 py-1.5 rounded-xl border text-xs font-semibold"
          >
            <option value="">Focus Chapter (Optional)</option>
            {topics
              .filter((t) => !pomodoroFocusLabel.subjectId || t.subjectId === pomodoroFocusLabel.subjectId)
              .map((t) => (
                <option key={t.id} value={t.id}>
                  {t.chapter}
                </option>
              ))}
          </select>
        </div>

        {/* Animated SVG Progress Ring */}
        <div className="flex flex-col items-center justify-center py-2">
          <div className="relative w-48 h-48 flex items-center justify-center">
            <svg className="w-48 h-48 -rotate-90" viewBox="0 0 200 200">
              <circle
                cx="100"
                cy="100"
                r={ringRadius}
                fill="none"
                stroke="currentColor"
                strokeWidth="10"
                className="text-slate-200 dark:text-slate-800"
              />
              <circle
                cx="100"
                cy="100"
                r={ringRadius}
                fill="none"
                stroke="url(#pomodoroGrad)"
                strokeWidth="10"
                strokeLinecap="round"
                strokeDasharray={ringCircumference}
                strokeDashoffset={ringOffset}
                className="transition-[stroke-dashoffset] duration-700"
              />
              <defs>
                <linearGradient id="pomodoroGrad" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#6366f1" />
                  <stop offset="100%" stopColor="#ec4899" />
                </linearGradient>
              </defs>
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center px-4 text-center">
              <span className="font-mono font-black text-4xl tabular-nums">
                {formatCountdownMMSS(pomodoroSecondsLeft)}
              </span>
              <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-500 mt-1">
                {pomodoroRunning ? 'Running' : 'Ready'}
              </span>
              {activeFocusTopicTitle && (
                <span className="mt-1 text-[10px] font-semibold text-slate-500 truncate max-w-[140px]">
                  {activeFocusTopicTitle}
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5 mt-3">
            <button
              type="button"
              onClick={pomodoroRunning ? pausePomodoro : startPomodoro}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 text-white text-xs font-bold shadow-md cursor-pointer"
            >
              {pomodoroRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
              {pomodoroRunning ? 'Pause' : 'Start Session'}
            </button>
            <button
              type="button"
              onClick={resetPomodoro}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset
            </button>
            <button
              type="button"
              onClick={stopAndExitPomodoro}
              className="px-3.5 py-2.5 rounded-xl border border-rose-300 dark:border-rose-700 text-rose-600 dark:text-rose-400 text-xs font-semibold cursor-pointer hover:bg-rose-50 dark:hover:bg-rose-950/40"
            >
              Stop & Exit
            </button>
          </div>
        </div>

        {/* Preset Minutes & Today Log */}
        <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
          <label className="text-[11px] font-semibold">
            Work (m)
            <NumericDraftInput
              min={0.5}
              max={180}
              step={0.5}
              allowDecimal
              fallback={25}
              data-testid="pomodoro-work-mins-input"
              aria-label="Pomodoro work duration minutes"
              value={workMinsDraft}
              onValueChange={(next) => setWorkMinsDraft(next)}
              className="mt-1 w-full px-2 py-1.5 rounded-lg border text-xs"
            />
          </label>
          <label className="text-[11px] font-semibold">
            Short (m)
            <NumericDraftInput
              min={0.5}
              max={60}
              step={0.5}
              allowDecimal
              fallback={5}
              data-testid="pomodoro-short-mins-input"
              aria-label="Pomodoro short break minutes"
              value={shortMinsDraft}
              onValueChange={(next) => setShortMinsDraft(next)}
              className="mt-1 w-full px-2 py-1.5 rounded-lg border text-xs"
            />
          </label>
          <label className="text-[11px] font-semibold">
            Long (m)
            <NumericDraftInput
              min={0.5}
              max={90}
              step={0.5}
              allowDecimal
              fallback={15}
              data-testid="pomodoro-long-mins-input"
              aria-label="Pomodoro long break minutes"
              value={longMinsDraft}
              onValueChange={(next) => setLongMinsDraft(next)}
              className="mt-1 w-full px-2 py-1.5 rounded-lg border text-xs"
            />
          </label>
        </div>

        <div className="flex items-center justify-between gap-2 text-xs">
          <div className="text-slate-600 dark:text-slate-300 font-semibold">
            Today: <span className="text-indigo-500 font-bold">{preferences.pomodoroToday.sessions}</span> sessions •{' '}
            <span className="text-emerald-500 font-bold">{preferences.pomodoroToday.minutes}m</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={clearPomodoroStats}
              className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold cursor-pointer"
            >
              Clear Stats
            </button>
            <button
              type="button"
              onClick={() =>
                applyPomodoroSettings({
                  workMins: workMinsDraft,
                  shortMins: shortMinsDraft,
                  longMins: longMinsDraft,
                })
              }
              className="px-3 py-1 rounded-lg bg-indigo-600 text-white text-[11px] font-bold cursor-pointer"
            >
              Save Durations
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const {
    activeSection,
    setActiveSection,
    sectionFocusMode,
    setSectionFocusMode,
    aiDrawerOpen,
    setAiDrawerOpen,
    settingsModalOpen,
    setSettingsModalOpen,
    backupModalOpen,
    setBackupModalOpen,
    geminiVaultOpen,
    setGeminiVaultOpen,
    preferences,
    scheduleConfig,
    updateScheduleConfig,
    recalculateCompletedTopicsSchedule,
    updatePreferences,
    setThemeId,
    cycleNextTheme,
    toggleSidebarCollapsed,
    resetSyllabusProgressSafe,
    canvasWorkspace,
    subjects,
    topics,
    notes,
    flashcards,
    toggleTopicComplete,
    logTopicRevision,
    openInCanvas,
    createNote,
    exportBackupArchive,
    pomodoroMode,
    pomodoroOverlayOpen,
    setPomodoroOverlayOpen,
    alarmActive,
    pomodoroFocusLabel,
    cyclePomodoroMode,
    dismissAlarm,
    setLaunchpadMode,
    recycleBinItems,
    restoreFromRecycleBin,
    deletePermanentlyFromRecycleBin,
    restoreManyFromRecycleBin,
    deleteManyFromRecycleBin,
    purgeExpiredRecycleBin,
    emptyRecycleBin,
    toast,
    showToast,
  } = useStudy();

  const [isAppFullscreen, setIsAppFullscreen] = useState(false);
  const [themePopoverOpen, setThemePopoverOpen] = useState(false);
  const [confirmResetProgress, setConfirmResetProgress] = useState(false);
  const [cutoffRecalcPrompt, setCutoffRecalcPrompt] = useState(false);
  const [widgetsWindowOpen, setWidgetsWindowOpen] = useState(false);
  const [recycleBinWindowOpen, setRecycleBinWindowOpen] = useState(false);
  const [tabletRailExpanded, setTabletRailExpanded] = useState(false);
  const [reminderConfig, setReminderConfig] = useState<RevisionReminderConfig>(() =>
    readReminderConfig()
  );
  const [activeReminderAlerts, setActiveReminderAlerts] = useState<CustomStudyReminder[]>([]);
  const [privacyConfig, setPrivacyConfig] = useState<PrivacyLockConfig>(() =>
    readPrivacyLockConfig()
  );
  const [appLocked, setAppLocked] = useState<boolean>(() => {
    const cfg = readPrivacyLockConfig();
    return Boolean(cfg.enabled && (cfg.pinHash || (isNativeAndroid() && cfg.useDeviceBiometric)));
  });
  const [pendingAutoBackupNotice, setPendingAutoBackupNotice] = useState<PendingAutoBackupNotice | null>(() => {
    const cfg = readAutoBackupConfig();
    const sessionId = getOrCreateAppSessionId();
    return shouldShowAutoBackupNoticeOnOpen(cfg, sessionId) ? cfg.pendingNotice || null : null;
  });
  const handleDismissAutoBackupNotice = () => {
    const cfg = readAutoBackupConfig();
    writeAutoBackupConfig(acknowledgeAutoBackupNotice(cfg));
    setPendingAutoBackupNotice(null);
  };
  const privacyConfigRef = useRef(privacyConfig);
  privacyConfigRef.current = privacyConfig;
  const sectionHistoryRef = useRef<WorkspaceSection[]>([]);
  const prevSectionRef = useRef<WorkspaceSection>(activeSection);
  const lastBackPressAtRef = useRef(0);

  // Track section navigation history for native Android hardware Back button
  useEffect(() => {
    const prev = prevSectionRef.current;
    if (prev !== activeSection) {
      sectionHistoryRef.current = [...sectionHistoryRef.current.filter((s) => s !== prev), prev].slice(-8);
      prevSectionRef.current = activeSection;
    }
  }, [activeSection]);

  const [widgetSyncTick, setWidgetSyncTick] = useState(0);
  const [liveDateISO, setLiveDateISO] = useState(() => formatLocalDateISO());
  useEffect(() => {
    const onWidgetUpdate = () => setWidgetSyncTick((v) => v + 1);
    const onVisibility = () => {
      const currentISO = formatLocalDateISO();
      setLiveDateISO((prev) => (prev === currentISO ? prev : currentISO));
      setWidgetSyncTick((v) => v + 1);
    };
    const dateCheckId = window.setInterval(() => {
      const currentISO = formatLocalDateISO();
      setLiveDateISO((prev) => (prev === currentISO ? prev : currentISO));
    }, 60_000);
    window.addEventListener('beliver-widgets-updated', onWidgetUpdate);
    window.addEventListener('beliver-widget-data-changed', onWidgetUpdate);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(dateCheckId);
      window.removeEventListener('beliver-widgets-updated', onWidgetUpdate);
      window.removeEventListener('beliver-widget-data-changed', onWidgetUpdate);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  // Active-session custom reminder checker (fires interactive foreground banner + toast + notification once per slot)
  const reminderConfigRef = useRef(reminderConfig);
  reminderConfigRef.current = reminderConfig;
  useEffect(() => {
    const checkDueReminders = () => {
      const cfg = reminderConfigRef.current;
      const due = findDueWebCustomReminders(cfg, new Date());
      if (due.length === 0) return;
      const firedMap = new Map(due.map((d) => [d.reminder.id, d.fireKey]));
      const nextCfg: RevisionReminderConfig = {
        ...cfg,
        customReminders: (cfg.customReminders || []).map((r) => {
          const fk = firedMap.get(r.id);
          if (!fk) return r;
          return {
            ...r,
            lastFiredKey: fk,
            snoozedUntilMs: undefined,
            enabled: r.recurrence === 'once' ? false : r.enabled,
          };
        }),
      };
      setReminderConfig(nextCfg);
      writeReminderConfig(nextCfg);
      setActiveReminderAlerts((prev) => {
        const existingIds = new Set(prev.map((a) => a.id));
        const incoming = due.map((d) => d.reminder).filter((r) => !existingIds.has(r.id));
        return incoming.length > 0 ? [...incoming, ...prev].slice(0, 3) : prev;
      });
      for (const { reminder } of due) {
        const msg = reminder.message ? `${reminder.title} — ${reminder.message}` : reminder.title;
        showToast(`Reminder: ${msg}`, 'info');
        if (!isNativeAndroid() && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
          try {
            new Notification(reminder.title, {
              body: reminder.message || 'Scheduled BELIVER study reminder',
            });
          } catch {
            // ignore notification restrictions inside iframe
          }
        }
      }
    };
    checkDueReminders();
    const intervalId = window.setInterval(checkDueReminders, 30000);
    return () => window.clearInterval(intervalId);
  }, [showToast]);

  // Compute live study metrics + actionable Android notifications + 6-widget native snapshot
  const { widgetSummary, widgetSnapshot, notificationPlan } = useMemo(() => {
    const todayISO = liveDateISO;
    const brief = buildDailyBrief(topics, subjects, flashcards, scheduleConfig, todayISO);
    const telemetry = computeSyllabusTelemetry(topics, subjects, scheduleConfig, todayISO, preferences.targetEndDate);
    const subjectCodeMap = new Map(subjects.map((s) => [s.id, s.code || s.name]));
    const dueRevisions = brief.revisionsDueToday.length + brief.revisionsOverdue.length;
    const dueTopics = brief.studyDueToday.length + brief.studyOverdue.length;

    const todayLog = preferences.studyLogDates?.[todayISO];
    const pomoTodayMinutes =
      preferences.pomodoroToday?.date === todayISO ? preferences.pomodoroToday.minutes || 0 : 0;
    const focusMinutes = Math.max(todayLog?.focusMinutes || 0, pomoTodayMinutes);

    // Use the exact same heatmap engine as Dashboard so Streak matches 100% across App & Android Widgets
    const heatmap = buildConsistencyHeatmap(14, todayISO, preferences.studyLogDates || {}, topics);
    const streakDays = heatmap.currentStreak;
    const lastStudiedDateISO = computeLastStudiedDateISOPure(preferences.studyLogDates || {}, topics);

    const examName = preferences.targetExam || brief.nearestExamLabel || 'BELIVER Study';
    const upcomingExamDates = [
      ...subjects.map((s) => s.examDate).filter((d): d is string => Boolean(d && d >= todayISO)),
      ...(scheduleConfig.examCutoffDate && scheduleConfig.examCutoffDate >= todayISO
        ? [scheduleConfig.examCutoffDate]
        : []),
      ...(preferences.targetEndDate && preferences.targetEndDate >= todayISO
        ? [preferences.targetEndDate]
        : []),
    ].sort();
    const nearestExamDateISO = upcomingExamDates[0] || '';
    const effectiveCountdownDays =
      brief.nearestExamDays !== null
        ? brief.nearestExamDays
        : nearestExamDateISO
          ? Math.max(0, diffDaysISO(todayISO, nearestExamDateISO))
          : null;
    const countdownLabel =
      effectiveCountdownDays !== null ? `${effectiveCountdownDays}d left` : 'Set exam date';

    const snap = buildAndroidBackgroundBriefSnapshot({
      examTitle: examName,
      examDateISO: nearestExamDateISO,
      countdownDays: effectiveCountdownDays,
      completionPct: telemetry.overallCompletionPct,
      requiredDailyPace: telemetry.requiredDailyPace,
      topics,
      subjects,
      flashcardsDue: brief.flashcardsDueCount,
      streakDays,
      focusMinutes,
      todayISO,
      stickyNotes: readStickyNotes(),
      customChecklist: readCustomChecklistItems(todayISO),
    });

    const parseHHMM = (raw: string, fallbackH: number, fallbackM: number) => {
      const [h, m] = (raw || '').split(':').map((n) => Number(n));
      return {
        h: Number.isFinite(h) && h >= 0 && h <= 23 ? Math.floor(h) : fallbackH,
        m: Number.isFinite(m) && m >= 0 && m <= 59 ? Math.floor(m) : fallbackM,
      };
    };
    const mTime = parseHHMM(reminderConfig.morningTime, 8, 30);
    const eTime = parseHHMM(reminderConfig.eveningTime, 20, 0);

    const plan = buildActionableStudyNotifications({
      examName,
      nearestExamDays: effectiveCountdownDays,
      overdueRevisions: brief.revisionsOverdue.map((t) => ({
        title: t.chapter,
        subjectCode: subjectCodeMap.get(t.subjectId),
        cycleLabel: `R${(t.revisionLevel || 0) + 1}`,
        isOverdue: true,
      })),
      dueTodayRevisions: brief.revisionsDueToday.map((t) => ({
        title: t.chapter,
        subjectCode: subjectCodeMap.get(t.subjectId),
        cycleLabel: `R${(t.revisionLevel || 0) + 1}`,
      })),
      plannedStudyTopics: [...brief.studyOverdue, ...brief.studyDueToday].map((t) => ({
        title: t.chapter,
        subjectCode: subjectCodeMap.get(t.subjectId),
        hours: t.hours,
        isOverdue: Boolean(t.assignedDate && t.assignedDate < todayISO),
      })),
      flashcardsDueCount: brief.flashcardsDueCount,
      streakDays,
      focusMinutesToday: focusMinutes,
    });
    return {
      widgetSnapshot: snap,
      widgetSummary: {
        examName,
        examTitle: examName,
        examDateISO: snap.examDateISO,
        updatedDateISO: snap.updatedDateISO,
        lastStudiedDateISO,
        countdownLabel,
        countdownDays: snap.countdownDays,
        completionPct: snap.completionPct,
        requiredDailyPace: snap.requiredDailyPace,
        dueRevisions,
        dueTopics,
        freshTodayCount: snap.freshTodayCount,
        revisionsTodayCount: snap.revisionsTodayCount,
        overdueCount: snap.overdueCount,
        totalTopicsCount: snap.totalTopicsCount,
        completedTopicsCount: snap.completedTopicsCount,
        flashcardsDue: snap.flashcardsDue,
        streakDays,
        focusMinutes,
        checklistItemsJson: JSON.stringify(snap.checklistItems),
        checklistLinesJson: JSON.stringify(snap.checklistLines),
        revisionQueueLinesJson: JSON.stringify(snap.revisionQueueLines),
        pinnedStickyText: snap.pinnedStickyText,
        scheduledTopicsJson: JSON.stringify(snap.scheduledTopics),
        remindersEnabled: reminderConfig.enabled,
        morningEnabled: reminderConfig.morningEnabled,
        eveningEnabled: reminderConfig.eveningEnabled,
        morningHour: mTime.h,
        morningMin: mTime.m,
        eveningHour: eTime.h,
        eveningMin: eTime.m,
        customRemindersJson: JSON.stringify(reminderConfig.customReminders || []),
      },
      notificationPlan: plan,
    };
  }, [
    flashcards,
    liveDateISO,
    preferences.pomodoroToday,
    preferences.studyLogDates,
    preferences.targetEndDate,
    preferences.targetExam,
    reminderConfig,
    scheduleConfig,
    subjects,
    topics,
    widgetSyncTick,
  ]);

  const widgetSummaryRef = useRef(widgetSummary);
  widgetSummaryRef.current = widgetSummary;
  const topicsRef = useRef(topics);
  topicsRef.current = topics;
  const lastSyncedWidgetHashRef = useRef<string>('');

  const processedWidgetActionIdsRef = useRef<Set<string>>(new Set());

  // Apply interactive Today's Checklist checkmarks from either Android Home-Screen Widget or Live Preview
  // Idempotent across live events + cold-start queue drain, acknowledging each action back to Android SharedPreferences
  const applyWidgetChecklistActionRef = useRef<(action: AndroidWidgetChecklistAction) => void>(() => {});
  applyWidgetChecklistActionRef.current = (action: AndroidWidgetChecklistAction) => {
    const fresh = deduplicateWidgetActionsPure([action], processedWidgetActionIdsRef.current);
    if (fresh.length === 0) {
      if (action.actionId) acknowledgeAndroidWidgetAction(action.actionId);
      return;
    }

    const todayISO = formatLocalDateISO();
    try {
      if (action.kind === 'custom' && action.customId) {
        const current = readCustomChecklistItems(todayISO);
        const next = toggleCustomChecklistItem(current, action.customId);
        writeCustomChecklistItems(next);
        window.dispatchEvent(new CustomEvent('beliver-widget-data-changed'));
        return;
      }
      if (!action.topicId) return;
      const topic = topicsRef.current.find((t) => t.id === action.topicId);
      if (!topic) return;

      if (action.kind === 'fresh_topic' || action.kind === 'overdue_topic') {
        if (topic.completed !== action.targetDone) {
          toggleTopicComplete(topic.id);
        }
        return;
      }

      if (action.kind === 'today_revision' || action.kind === 'overdue_revision') {
        if (action.targetDone) {
          const hasDue = (topic.revisionDates || []).some((d) => d <= todayISO);
          if (topic.completed && hasDue) {
            logTopicRevision(topic.id, 'good');
          }
        }
      }
    } finally {
      if (action.actionId) {
        acknowledgeAndroidWidgetAction(action.actionId);
      }
    }
  };

  const handleSnoozeActiveReminder = (reminder: CustomStudyReminder, minutes = 15) => {
    const nextCfg = snoozeCustomReminderPure(reminderConfigRef.current, reminder.id, minutes, Date.now());
    setReminderConfig(nextCfg);
    writeReminderConfig(nextCfg);
    if (isNativeAndroid()) {
      void scheduleDailyRevisionReminders(nextCfg, notificationPlan);
    }
    setActiveReminderAlerts((prev) => prev.filter((a) => a.id !== reminder.id));
    showToast(`Snoozed "${reminder.title}" for ${minutes} min`, 'info');
  };

  const handleDismissActiveReminder = (reminderId: string) => {
    setActiveReminderAlerts((prev) => prev.filter((a) => a.id !== reminderId));
  };

  const handleToggleWidgetChecklistItem = (item: AndroidChecklistWidgetItem) => {
    applyWidgetChecklistActionRef.current({
      actionId: `ui-${item.id}-${Date.now()}`,
      itemId: item.id,
      kind: item.kind,
      topicId: item.topicId,
      customId: item.customId,
      targetDone: !item.done,
      timestamp: Date.now(),
    });
  };

  // Keep native Android 6-Widget Suite & Dynamic Multi-Day Daily Reminders synchronized (debounced & deduplicated)
  useEffect(() => {
    const syncKey = JSON.stringify(widgetSummary);
    if (syncKey === lastSyncedWidgetHashRef.current) return;
    const timer = window.setTimeout(() => {
      lastSyncedWidgetHashRef.current = syncKey;
      updateAndroidStudyWidget(widgetSummary);
      if (isNativeAndroid()) {
        void scheduleDailyRevisionReminders(reminderConfig, notificationPlan);
      }
    }, 350);
    return () => window.clearTimeout(timer);
  }, [notificationPlan, reminderConfig, widgetSummary]);

  const backupCountsRef = useRef({ subjects: 0, topics: 0, notes: 0, flashcards: 0 });
  backupCountsRef.current = {
    subjects: subjects.length,
    topics: topics.length,
    notes: notes.filter((n) => !n.trashed).length,
    flashcards: flashcards.length,
  };

  // Automatic Daily Local Backup Safety Net (runs quietly once per calendar day and queues next-open notice)
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const cfg = readAutoBackupConfig();
      const todayISO = formatLocalDateISO();
      if (!shouldRunDailyAutoBackup(cfg, todayISO)) return;
      void (async () => {
        try {
          const json = await exportBackupArchive();
          const nativeRes = await saveRollingAutoBackupNative(todayISO, json);
          writeLocalAutoBackupSnapshot(json);
          const summaryText = formatAutoBackupCountsSummary(backupCountsRef.current);
          const nextCfg = recordAutoBackupRun(
            cfg,
            {
              dateISO: todayISO,
              savedAt: Date.now(),
              filename: nativeRes.filename,
              location: nativeRes.saved ? 'android-documents' : 'local-vault',
              summaryText,
            },
            {
              sessionId: getOrCreateAppSessionId(),
              summaryText,
              queueNextOpenNotice: true,
            }
          );
          writeAutoBackupConfig(nextCfg);
        } catch {
          // Silent background safety net — never interrupt user study flow
        }
      })();
    }, 3200);
    return () => window.clearTimeout(timer);
  }, [exportBackupArchive]);

  // Helper: handle Android Quick Shortcut / beliver:// deep links with ?action= params
  const handleShortcutDeepLinkRef = useRef<(rawUrl: string) => void>(() => {});
  handleShortcutDeepLinkRef.current = (rawUrl: string) => {
    const parsed = parseDeepLinkIntent(rawUrl);
    if (!parsed) return;
    setActiveSection(parsed.section);
    if (parsed.action === 'browser') {
      openInCanvas({
        kind: 'web',
        entityId: `shortcut-browser-${Date.now()}`,
        title: 'Web Browser',
        url: BROWSER_HOME_SENTINEL,
      });
    } else if (parsed.action === 'new') {
      createNote({
        title: `Quick Note · ${new Date().toLocaleDateString([], { month: 'short', day: '2-digit' })}`,
        contentHtml: '<p></p>',
      });
      showToast('Opened a fresh note', 'success');
    } else if (parsed.action === 'focus') {
      setPomodoroOverlayOpen(true);
    }
  };

  // Helper: handle Android "Share to BELIVER" incoming links & study text
  const handleIncomingShareRef = useRef<(payload: NativeSharedContentEvent) => void>(() => {});
  handleIncomingShareRef.current = (payload: NativeSharedContentEvent) => {
    const classified = classifySharedContent(payload.text, payload.subject);
    if (!classified) return;
    if (classified.kind === 'youtube') {
      openInCanvas({
        kind: 'youtube',
        entityId: `shared-yt-${Date.now()}`,
        url: classified.url,
        title: classified.title,
      });
      setActiveSection('canvas');
      showToast(`Opened shared YouTube video in Canvas Study`, 'success');
    } else if (classified.kind === 'drive') {
      openInCanvas({
        kind: 'web',
        entityId: `shared-drive-${Date.now()}`,
        url: classified.url,
        title: classified.title,
      });
      setActiveSection('canvas');
      showToast(`Opened shared Drive file in Canvas Study`, 'success');
    } else if (classified.kind === 'web') {
      openInCanvas({
        kind: 'web',
        entityId: `shared-web-${Date.now()}`,
        url: classified.url,
        title: classified.title,
      });
      setActiveSection('canvas');
      showToast(`Opened shared link in BELIVER Browser`, 'success');
    } else {
      const esc = (s: string) =>
        s
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;')
          .replace(/'/g, '&#39;');
      const paragraphs = classified.text
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => `<p>${esc(line)}</p>`)
        .join('');
      createNote({
        title: classified.title,
        contentHtml: paragraphs || `<p>${esc(classified.text)}</p>`,
      });
      setActiveSection('notes');
      showToast(`Saved shared text to Smart Notes`, 'success');
    }
  };

  // Native Android boot setup: mark html class, hide splash, flush IndexedDB on pause, handle Share & Shortcuts
  useEffect(() => {
    if (!isNativeAndroid()) return;
    document.documentElement.classList.add('android-native');
    void hideNativeSplashScreen();

    // Consume any cold-start Share-to-BELIVER, Quick Shortcut deep link, or Home-Screen Widget checkmarks
    const drainWidgetActions = () => {
      void consumePendingWidgetChecklistActions().then((actions) => {
        if (actions.length === 0) return;
        for (const act of actions) {
          applyWidgetChecklistActionRef.current(act);
        }
      });
    };
    drainWidgetActions();

    void consumePendingAndroidShare().then((pending) => {
      if (pending) handleIncomingShareRef.current(pending);
    });
    void consumePendingAndroidDeepLink().then((pendingUrl) => {
      if (pendingUrl) handleShortcutDeepLinkRef.current(pendingUrl);
    });

    const unsubShare = subscribeAndroidSharedContent((ev) => {
      handleIncomingShareRef.current(ev);
    });
    const unsubShortcut = subscribeAndroidShortcutDeepLink((url) => {
      handleShortcutDeepLinkRef.current(url);
    });
    const unsubNotifTap = subscribeNativeNotificationTap((url) => {
      handleShortcutDeepLinkRef.current(url);
    });
    const unsubWidgetAction = subscribeWidgetChecklistAction((action) => {
      applyWidgetChecklistActionRef.current(action);
    });

    const unsubKeyboardRestore = subscribeAndroidKeyboardRestore();
    const unsubLifecycle = subscribeAndroidAppLifecycle({
      onPause: () => {
        updateAndroidStudyWidget(widgetSummaryRef.current);
        void flushPendingDbWrites();
      },
      onResume: () => {
        drainWidgetActions();
        const currentISO = formatLocalDateISO();
        setLiveDateISO((prev) => (prev === currentISO ? prev : currentISO));
        void syncAndroidStatusBar(preferences.themeId);
        const backupCfg = readAutoBackupConfig();
        if (backupCfg.pendingNotice && backupCfg.pendingNotice.savedAt > (backupCfg.acknowledgedBackupAt || 0)) {
          setPendingAutoBackupNotice(backupCfg.pendingNotice);
        }
        const cfg = privacyConfigRef.current;
        if (cfg.enabled && cfg.lockOnResume && (cfg.pinHash || cfg.useDeviceBiometric)) {
          setAppLocked(true);
        }
      },
      onRawDeepLink: (url) => {
        handleShortcutDeepLinkRef.current(url);
      },
    });
    return () => {
      unsubShare();
      unsubShortcut();
      unsubNotifTap();
      unsubWidgetAction();
      unsubKeyboardRestore();
      unsubLifecycle();
    };
  }, [preferences.themeId]);

  // Keep Android system status bar matched to BELIVER's 8-theme catalog
  useEffect(() => {
    void syncAndroidStatusBar(preferences.themeId);
  }, [preferences.themeId]);

  // Hide native Android browser overlays cleanly whenever AppShell popovers/drawers or Privacy Lock are open
  useEffect(() => {
    setNativeWebViewOverlayLock('theme-studio-popover', themePopoverOpen);
    setNativeWebViewOverlayLock('app-privacy-lock', appLocked);
    window.dispatchEvent(
      new CustomEvent<boolean>('canvas:overlay-change', {
        detail: Boolean(themePopoverOpen || tabletRailExpanded || appLocked),
      })
    );
    return () => {
      setNativeWebViewOverlayLock('theme-studio-popover', false);
      setNativeWebViewOverlayLock('app-privacy-lock', false);
    };
  }, [themePopoverOpen, tabletRailExpanded, appLocked]);

  // Deterministic Android hardware Back button handling
  const backStateRef = useRef({
    geminiVaultOpen,
    backupModalOpen,
    settingsModalOpen,
    widgetsWindowOpen,
    recycleBinWindowOpen,
    pomodoroOverlayOpen,
    themePopoverOpen,
    aiDrawerOpen,
    sectionFocusMode,
    activeSection,
  });
  backStateRef.current = {
    geminiVaultOpen,
    backupModalOpen,
    settingsModalOpen,
    widgetsWindowOpen,
    recycleBinWindowOpen,
    pomodoroOverlayOpen,
    themePopoverOpen,
    aiDrawerOpen,
    sectionFocusMode,
    activeSection,
  };

  useEffect(() => {
    return subscribeAndroidHardwareBack(() => {
      const runBack = async () => {
        const s = backStateRef.current;
        const noGlobalOverlay =
          !s.geminiVaultOpen &&
          !s.backupModalOpen &&
          !s.settingsModalOpen &&
          !s.pomodoroOverlayOpen &&
          !s.themePopoverOpen &&
          !s.aiDrawerOpen;
        if (noGlobalOverlay && s.activeSection === 'canvas') {
          const handledInBrowser = await handleNativeBrowserHardwareBack();
          if (handledInBrowser) return;
        }
        const action = resolveBackButtonAction({
          ...s,
          sectionHistory: sectionHistoryRef.current,
          lastBackPressAt: lastBackPressAtRef.current,
          now: Date.now(),
        });
        switch (action.type) {
          case 'close-gemini-vault':
            setGeminiVaultOpen(false);
            break;
          case 'close-backup-modal':
            setBackupModalOpen(false);
            break;
          case 'close-settings-modal':
            if (s.widgetsWindowOpen) {
              setWidgetsWindowOpen(false);
            } else if (s.recycleBinWindowOpen) {
              setRecycleBinWindowOpen(false);
            } else {
              setSettingsModalOpen(false);
            }
            break;
          case 'close-pomodoro-overlay':
            setPomodoroOverlayOpen(false);
            break;
          case 'close-theme-popover':
            setThemePopoverOpen(false);
            break;
          case 'close-ai-drawer':
            setAiDrawerOpen(false);
            break;
          case 'exit-focus-mode':
            setSectionFocusMode(false);
            break;
          case 'navigate-section':
            if (action.popHistory) {
              sectionHistoryRef.current = sectionHistoryRef.current.slice(0, -1);
            }
            prevSectionRef.current = action.section;
            setActiveSection(action.section);
            break;
          case 'prompt-exit':
            lastBackPressAtRef.current = Date.now();
            showToast('Press back again to exit BELIVER', 'info');
            break;
          case 'exit-app':
            void flushPendingDbWrites().finally(() => exitAndroidApp());
            break;
        }
      };
      void runBack();
    });
  }, [
    setActiveSection,
    setAiDrawerOpen,
    setBackupModalOpen,
    setGeminiVaultOpen,
    setPomodoroOverlayOpen,
    setSectionFocusMode,
    setSettingsModalOpen,
    showToast,
  ]);

  useEffect(() => {
    if (!themePopoverOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setThemePopoverOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [themePopoverOpen]);

  useEffect(() => {
    if (!settingsModalOpen || widgetsWindowOpen || recycleBinWindowOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setConfirmResetProgress(false);
        setSettingsModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [settingsModalOpen, widgetsWindowOpen, recycleBinWindowOpen, setSettingsModalOpen]);

  useEffect(() => {
    const onFsChange = () => {
      setIsAppFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Gentle synthesized WebAudio chime + native Android notification & haptic when Pomodoro sprint/break finishes
  useEffect(() => {
    if (!alarmActive) return;
    void triggerNativeHaptic('medium');
    void fireNativeStudyNotification(
      pomodoroMode === 'work' ? 'BELIVER Study Sprint Complete' : 'BELIVER Break Complete',
      pomodoroMode === 'work'
        ? 'Great focus session! Take a quick break or start your next sprint.'
        : 'Break finished — ready to jump back into deep focus.'
    );
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        const t0 = ctx.currentTime + idx * 0.14;
        gain.gain.setValueAtTime(0.001, t0);
        gain.gain.exponentialRampToValueAtTime(0.14, t0 + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.42);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + 0.45);
      });
      window.setTimeout(() => {
        void ctx.close().catch(() => {});
      }, 1400);
    } catch {
      // Headless or blocked audio context — fallback banner remains visible
    }
  }, [alarmActive, pomodoroMode]);

  const toggleAppFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      showToast('Browser blocked fullscreen request inside embedded preview', 'info');
    }
  };

  const activeNav = NAV_ITEMS.find((i) => i.id === activeSection) || NAV_ITEMS[0];
  const hideChromeForSectionFocus = sectionFocusMode;

  const handleGlobalContextMenu = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
      return;
    }
    e.preventDefault();
  };

  const activeThemeMeta = THEME_CATALOG.find((t) => t.id === preferences.themeId) || THEME_CATALOG[0];
  const savedGeminiKeys = useMemo(() => normalizeGeminiKeys(preferences.geminiKeys), [preferences.geminiKeys]);
  const activeKeySlotNum = clampGeminiKeyIndex(preferences.activeGeminiKeyIndex) + 1;
  const populatedKeysCount = savedGeminiKeys.filter(Boolean).length;

  const activeFocusTopicTitle = useMemo(() => {
    if (pomodoroFocusLabel.topicId) {
      const t = topics.find((item) => item.id === pomodoroFocusLabel.topicId);
      if (t) return t.chapter;
    }
    if (pomodoroFocusLabel.subjectId) {
      const s = subjects.find((item) => item.id === pomodoroFocusLabel.subjectId);
      if (s) return s.code || s.name;
    }
    return pomodoroFocusLabel.customLabel.trim();
  }, [pomodoroFocusLabel, subjects, topics]);

  const activeCanvasWindowsCount = useMemo(
    () => canvasWorkspace.tabs.filter((t) => t.kind !== 'launchpad').length,
    [canvasWorkspace.tabs]
  );

  const compactWorkSurface = activeSection === 'canvas' || activeSection === 'notes';

  const crossSectionVideoSlotRef = useRef<HTMLDivElement | null>(null);
  const [dismissedCrossFloatTabId, setDismissedCrossFloatTabId] = useState<string | null>(null);

  const playingCrossSectionTab = useMemo(() => {
    if (activeSection === 'canvas' || canvasWorkspace.autoFloatPlayingVideo === false) return null;
    const ytTabs = canvasWorkspace.tabs.filter((t) => t.kind === 'youtube');
    for (const tab of ytTabs) {
      if (tab.id === dismissedCrossFloatTabId) continue;
      const key = resolveVideoProgressKey(tab);
      const sess = canvasWorkspace.videoSessions?.[key] || canvasWorkspace.videoSessions?.[tab.id];
      if (sess?.playbackState === 'playing') return tab;
    }
    return null;
  }, [
    activeSection,
    canvasWorkspace.autoFloatPlayingVideo,
    canvasWorkspace.tabs,
    canvasWorkspace.videoSessions,
    dismissedCrossFloatTabId,
  ]);

  useEffect(() => {
    if (activeSection === 'canvas') {
      setDismissedCrossFloatTabId(null);
    }
  }, [activeSection]);

  useEffect(() => {
    if (!playingCrossSectionTab || !crossSectionVideoSlotRef.current) return;
    const tabId = playingCrossSectionTab.id;
    registerVideoSlot(tabId, { el: crossSectionVideoSlotRef.current, zIndex: 45 });
    return () => {
      registerVideoSlot(tabId, null);
    };
  }, [playingCrossSectionTab]);

  return (
    <div
      onContextMenu={handleGlobalContextMenu}
      className="h-screen w-screen flex overflow-hidden text-slate-900 dark:text-slate-100 select-none md:select-auto"
    >
      {/* Adaptive Desktop / Laptop / Tablet Navigation Rail */}
      {!hideChromeForSectionFocus && (
        <aside
          aria-label="Primary Navigation"
          data-testid="primary-nav-sidebar"
          className={`hidden md:flex flex-col border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shrink-0 transition-[width] duration-150 relative z-30 no-print ${
            preferences.sidebarCollapsed
              ? 'w-[68px]'
              : tabletRailExpanded
                ? 'w-56 lg:w-56 xl:w-60'
                : 'w-[68px] lg:w-56 xl:w-60'
          }`}
        >
          {/* Edge-Docked Collapse / Expand Handle (Desktop/Laptop collapses; Tablet expands rail labels) */}
          <button
            type="button"
            aria-label={preferences.sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            onClick={() => {
              if (window.innerWidth < 1024) {
                setTabletRailExpanded((v) => !v);
              } else {
                toggleSidebarCollapsed();
              }
            }}
            data-testid="sidebar-collapse-toggle"
            className="absolute -right-3.5 top-10 z-40 w-7 h-7 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-500 hover:text-[var(--theme-accent)] hover:border-[var(--theme-accent)] shadow-sm flex items-center justify-center cursor-pointer transition-colors"
            title={preferences.sidebarCollapsed ? 'Expand Sidebar' : 'Collapse Sidebar'}
          >
            {preferences.sidebarCollapsed ? <PanelLeftOpen className="w-3.5 h-3.5" /> : <PanelLeftClose className="w-3.5 h-3.5" />}
          </button>

          {/* Brand Row */}
          <div
            className={`h-12 flex items-center border-b border-slate-200 dark:border-slate-800 shrink-0 ${
              preferences.sidebarCollapsed
                ? 'justify-center px-2'
                : tabletRailExpanded
                  ? 'px-3.5 gap-2.5'
                  : 'justify-center px-2 lg:justify-start lg:px-3.5 lg:gap-2.5'
            }`}
          >
            <BeliverLogoMark className="w-8 h-8 shrink-0 rounded-xl" />
            <div
              className={`min-w-0 ${
                preferences.sidebarCollapsed
                  ? 'hidden'
                  : tabletRailExpanded
                    ? 'block'
                    : 'hidden lg:block'
              }`}
            >
              <div className="font-display font-extrabold text-sm tracking-tight text-slate-900 dark:text-white truncate">
                BELIVER
              </div>
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--theme-text-muted)] truncate">
                {preferences.targetExam || 'Studio 4.0'}
              </div>
            </div>
          </div>

          {/* Primary Nav Links */}
          <nav className="flex-1 p-2 space-y-1 overflow-y-auto">
            {NAV_ITEMS.map(({ id, label, iconColor, Icon }) => {
              const active = activeSection === id;
              const showLabels =
                !preferences.sidebarCollapsed && tabletRailExpanded ? true : !preferences.sidebarCollapsed;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveSection(id)}
                  title={label}
                  className={`relative w-full min-h-[42px] flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-[13px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer studio-focus ${
                    active
                      ? 'bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white ring-1 ring-[var(--theme-accent)]/40'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/80'
                  } ${
                    preferences.sidebarCollapsed
                      ? 'justify-center'
                      : tabletRailExpanded
                        ? 'justify-start'
                        : 'justify-center lg:justify-start'
                  }`}
                >
                  {active && (
                    <span
                      aria-hidden="true"
                      className="w-1 h-5 rounded-full bg-[var(--theme-accent)] shrink-0"
                    />
                  )}
                  <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[var(--theme-accent)]' : iconColor}`} />
                  {showLabels && (
                    <span
                      className={`truncate ${
                        tabletRailExpanded ? 'inline' : 'hidden lg:inline'
                      }`}
                    >
                      {label}
                    </span>
                  )}
                  {showLabels && id === 'canvas' && activeCanvasWindowsCount > 0 && (
                    <span
                      className={`ml-auto text-[11px] font-mono font-semibold tabular-nums text-[var(--theme-text-muted)] ${
                        tabletRailExpanded ? 'inline' : 'hidden lg:inline'
                      }`}
                    >
                      {activeCanvasWindowsCount}
                    </span>
                  )}
                </button>
              );
            })}

          </nav>

          {/* Bottom Utility Dock */}
          <div className="p-2 border-t border-slate-200 dark:border-slate-800 space-y-1.5 shrink-0 relative">
            <button
              type="button"
              data-testid="sidebar-gemini-vault-btn"
              aria-label="Open Gemini API Keys and Model Selector"
              onClick={() => setGeminiVaultOpen(true)}
              title={`AI Keys & Model (${preferences.geminiModel || 'gemini-4-hydrogen'} · Key #${activeKeySlotNum})`}
              className={`w-full min-h-[38px] flex items-center rounded-xl border transition-colors cursor-pointer ${
                geminiVaultOpen
                  ? 'border-violet-500 bg-violet-50 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300'
                  : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-slate-800 dark:text-slate-100 hover:border-[var(--theme-accent)]'
              } ${
                preferences.sidebarCollapsed
                  ? 'justify-center p-2'
                  : tabletRailExpanded
                    ? 'gap-2 px-2.5 py-1.5'
                    : 'justify-center p-2 lg:justify-start lg:gap-2 lg:px-2.5 lg:py-1.5'
              }`}
            >
              <KeyRound className="w-4 h-4 text-violet-500 shrink-0" />
              {!preferences.sidebarCollapsed && (
                <div
                  className={`flex-1 min-w-0 items-center justify-between gap-1 ${
                    tabletRailExpanded ? 'flex' : 'hidden lg:flex'
                  }`}
                >
                  <span className="text-xs font-semibold truncate">AI Keys</span>
                  <span className="text-[10px] font-mono font-bold text-[var(--theme-text-muted)] tabular-nums shrink-0">
                    #{activeKeySlotNum}{populatedKeysCount > 0 ? `/${populatedKeysCount}` : ''}
                  </span>
                </div>
              )}
            </button>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setThemePopoverOpen((v) => !v)}
                aria-label="Open Theme Studio"
                title={`Theme: ${activeThemeMeta.name}`}
                className={`flex-1 min-h-[36px] flex items-center gap-2 px-2 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-xs font-semibold hover:border-[var(--theme-accent)] cursor-pointer min-w-0 ${
                  preferences.sidebarCollapsed
                    ? 'justify-center'
                    : tabletRailExpanded
                      ? 'justify-start'
                      : 'justify-center lg:justify-start'
                }`}
              >
                <span
                  className="w-3.5 h-3.5 rounded-full shrink-0 border border-slate-300"
                  style={{ backgroundColor: activeThemeMeta.accentHex }}
                />
                {!preferences.sidebarCollapsed && (
                  <span className={`truncate ${tabletRailExpanded ? 'inline' : 'hidden lg:inline'}`}>
                    {activeThemeMeta.name}
                  </span>
                )}
                {!preferences.sidebarCollapsed && (
                  <Palette className={`w-3.5 h-3.5 text-slate-400 ml-auto shrink-0 ${tabletRailExpanded ? 'inline' : 'hidden lg:inline'}`} />
                )}
              </button>
              {!preferences.sidebarCollapsed && (
                <button
                  type="button"
                  aria-label="Cycle Next Theme"
                  onClick={cycleNextTheme}
                  title="Cycle Next Theme"
                  className={`p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 hover:border-[var(--theme-accent)] cursor-pointer shrink-0 ${
                    tabletRailExpanded ? 'inline-flex' : 'hidden lg:inline-flex'
                  }`}
                >
                  <Shuffle className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div
              className={`grid gap-1 ${
                preferences.sidebarCollapsed
                  ? 'grid-cols-1'
                  : tabletRailExpanded
                    ? 'grid-cols-2'
                    : 'grid-cols-1 lg:grid-cols-2'
              }`}
            >
              <button
                type="button"
                aria-label="Open Study Settings"
                onClick={() => setSettingsModalOpen(true)}
                title="Study & Schedule Settings"
                className="min-h-[34px] flex items-center justify-center gap-1 py-1.5 px-2 rounded-xl border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
              >
                <Settings className="w-3.5 h-3.5 shrink-0" />
                {!preferences.sidebarCollapsed && (
                  <span className={tabletRailExpanded ? 'inline' : 'hidden lg:inline'}>Setup</span>
                )}
              </button>
              <button
                type="button"
                aria-label="Open Backup and Restore"
                onClick={() => setBackupModalOpen(true)}
                title="Backup & Restore"
                className="min-h-[34px] flex items-center justify-center gap-1 py-1.5 px-2 rounded-xl border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 shrink-0" />
                {!preferences.sidebarCollapsed && (
                  <span className={tabletRailExpanded ? 'inline' : 'hidden lg:inline'}>Backup</span>
                )}
              </button>
            </div>

            <button
              type="button"
              data-testid="sidebar-fullscreen-btn"
              aria-label={isAppFullscreen ? 'Exit app fullscreen' : 'Enter app fullscreen'}
              onClick={toggleAppFullscreen}
              title={isAppFullscreen ? 'Exit App Fullscreen' : 'Enter App Fullscreen'}
              className="w-full min-h-[36px] flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200 hover:border-[var(--theme-accent)] cursor-pointer transition-colors whitespace-nowrap py-1.5 px-2 text-xs font-semibold"
            >
              {isAppFullscreen ? (
                <Minimize className="w-4 h-4 text-[var(--theme-accent)] shrink-0" />
              ) : (
                <Maximize className="w-4 h-4 text-[var(--theme-accent)] shrink-0" />
              )}
              {!preferences.sidebarCollapsed && (
                <span className={tabletRailExpanded ? 'inline' : 'hidden lg:inline'}>
                  {isAppFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
                </span>
              )}
            </button>
          </div>
        </aside>
      )}

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0 relative">
        {/* Adaptive Context-Sensitive Header Bar */}
        {!hideChromeForSectionFocus && (
          <header
            className={`${
              compactWorkSurface ? 'h-11' : 'h-12'
            } px-2.5 sm:px-4 md:px-5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 glass-header flex items-center justify-between gap-2 sm:gap-3 shrink-0 no-print`}
          >
            {/* Zone 1: Active Section + Mobile Brand Mark */}
            <div className="flex items-center gap-2 min-w-0">
              <BeliverLogoMark className="w-7 h-7 rounded-lg md:hidden shrink-0" />
              <div
                className={`hidden md:flex w-7 h-7 rounded-lg bg-gradient-to-br ${activeNav.badgeBg} text-white items-center justify-center shrink-0`}
              >
                <activeNav.Icon className="w-3.5 h-3.5" />
              </div>
              <h1 className="font-display font-bold text-[13px] sm:text-sm md:text-[15px] text-slate-900 dark:text-white truncate">
                {activeNav.label}
              </h1>
              <LiveClockBadge />
            </div>

            {/* Zone 2 & 3: Workspace Jump + Pomodoro + AI Assist + Focus Mode */}
            <div className="flex items-center gap-1 sm:gap-2 shrink-0">
              <HeaderPomodoroControls activeFocusTopicTitle={activeFocusTopicTitle} />

              <PWAInstallButton compact />

              <button
                type="button"
                aria-label="AI Assist"
                onClick={() => setAiDrawerOpen(!aiDrawerOpen)}
                className={`inline-flex items-center gap-1.5 px-2 sm:px-3 py-1.5 rounded-xl text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  aiDrawerOpen
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                    : 'bg-[var(--theme-accent)] text-white hover:opacity-95'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">AI Assist</span>
              </button>

              <button
                type="button"
                data-testid="header-focus-mode-btn"
                aria-label={sectionFocusMode ? 'Exit Focus Mode' : 'Enter Focus Mode'}
                onClick={() => setSectionFocusMode(!sectionFocusMode)}
                title="Distraction-Free Workspace Focus (Esc to exit)"
                className={`inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  sectionFocusMode
                    ? 'bg-slate-900 text-white border-slate-700 dark:bg-white dark:text-slate-900'
                    : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:border-[var(--theme-accent)]'
                }`}
              >
                {sectionFocusMode ? <Minimize className="w-3.5 h-3.5" /> : <Maximize className="w-3.5 h-3.5" />}
                <span className="hidden md:inline">{sectionFocusMode ? 'Unfocus' : 'Focus'}</span>
              </button>
            </div>
          </header>
        )}

        {/* Next-Open Auto-Backup Completion Notice (Dismissible, Non-Blocking) */}
        {pendingAutoBackupNotice && !hideChromeForSectionFocus && (
          <div
            role="status"
            data-testid="auto-backup-notice-banner"
            className="px-3 sm:px-4 py-2 border-b border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/90 dark:bg-emerald-950/50 text-emerald-950 dark:text-emerald-100 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0 no-print"
          >
            <div className="flex items-center gap-2 min-w-0">
              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <div className="min-w-0">
                <span className="font-bold">Auto-backup saved</span>
                <span className="text-emerald-800/80 dark:text-emerald-200/80">
                  {' '}
                  · {new Date(pendingAutoBackupNotice.savedAt).toLocaleString([], {
                    month: 'short',
                    day: '2-digit',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}{' '}
                  ({pendingAutoBackupNotice.location === 'android-documents' ? 'Android Documents' : 'Local Vault'})
                  {pendingAutoBackupNotice.summaryText ? ` · ${pendingAutoBackupNotice.summaryText}` : ''}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                data-testid="auto-backup-notice-open-btn"
                onClick={() => {
                  handleDismissAutoBackupNotice();
                  setBackupModalOpen(true);
                }}
                className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer"
              >
                Open Backups
              </button>
              <button
                type="button"
                data-testid="auto-backup-notice-dismiss-btn"
                onClick={handleDismissAutoBackupNotice}
                className="px-2 py-1 rounded-lg border border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 text-[11px] font-semibold cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {/* Persistent Alarm Banner when Focus Session Ends */}
        {alarmActive && (
          <div className="px-4 py-2 bg-gradient-to-r from-rose-600 to-amber-600 text-white flex items-center justify-between gap-3 text-xs font-bold shadow-md z-40 shrink-0 no-print">
            <div className="flex items-center gap-2">
              <AlarmClock className="w-4 h-4" />
              <span>
                {pomodoroMode === 'work'
                  ? 'Study Sprint Complete! Log a quick break or start the next focus cycle.'
                  : 'Break Timer Finished — Ready to jump back into deep focus.'}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  dismissAlarm();
                  cyclePomodoroMode();
                }}
                className="px-2.5 py-1 rounded bg-white text-rose-700 font-bold cursor-pointer"
              >
                Switch Mode
              </button>
              <button
                type="button"
                onClick={dismissAlarm}
                className="px-2.5 py-1 rounded bg-black/25 text-white hover:bg-black/40 cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {/* Section Focus Docked Control Bar (Non-overlapping, clean typography; Canvas integrates these into its own Action Strip) */}
        {hideChromeForSectionFocus && activeSection !== 'canvas' && (
          <header
            data-testid="focus-mode-dock-bar"
            className="h-10 px-3 md:px-4 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-2 shrink-0 z-30 no-print"
          >
            <div className="flex items-center gap-2 min-w-0">
              <div
                className={`w-6 h-6 rounded-lg bg-gradient-to-br ${activeNav.badgeBg} text-white flex items-center justify-center shrink-0`}
              >
                <activeNav.Icon className="w-3.5 h-3.5" />
              </div>
              <span className="font-display font-bold text-xs sm:text-sm text-slate-900 dark:text-white truncate">
                {activeNav.label}
              </span>
              <span className="hidden sm:inline text-[11px] font-medium text-[var(--theme-text-muted)] shrink-0">
                · Focus
              </span>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <FocusBarPomodoroControls />

              <button
                type="button"
                data-testid="focus-bar-ai-assist"
                onClick={() => setAiDrawerOpen(!aiDrawerOpen)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap ${
                  aiDrawerOpen
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                    : 'bg-[var(--theme-accent)] text-white'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">AI Assist</span>
              </button>

              <button
                type="button"
                data-testid="exit-focus-mode-btn"
                onClick={() => setSectionFocusMode(false)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900 dark:bg-slate-800 text-white text-xs font-semibold border border-slate-700 hover:bg-slate-800 cursor-pointer whitespace-nowrap"
              >
                <Minimize className="w-3.5 h-3.5" />
                <span>Exit Focus<span className="hidden md:inline"> (Esc)</span></span>
              </button>
            </div>
          </header>
        )}

        {/* Active Workspace View */}
        <main className="flex-1 min-h-0 overflow-hidden">{children}</main>

        {/* Mobile Bottom Thumb-Zone Navigation Bar (< 768px, strictly <= 15% aggregate height) */}
        {!hideChromeForSectionFocus && (
          <nav
            aria-label="Mobile Navigation"
            data-testid="mobile-bottom-nav"
            className="md:hidden grid grid-cols-6 items-center border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 h-14 pb-safe px-1 shrink-0 no-print"
          >
            {NAV_ITEMS.map(({ id, shortLabel, iconColor, Icon }) => {
              const active = activeSection === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveSection(id)}
                  className={`relative min-h-[44px] flex flex-col items-center justify-center gap-0.5 px-1 py-1 rounded-xl text-[10px] font-semibold cursor-pointer ${
                    active ? 'text-[var(--theme-accent)]' : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {active && (
                    <span
                      aria-hidden="true"
                      className="w-5 h-0.5 rounded-full bg-[var(--theme-accent)] absolute top-0.5"
                    />
                  )}
                  <Icon className={`w-4 h-4 ${active ? 'text-[var(--theme-accent)]' : iconColor}`} />
                  <span className="truncate max-w-full">{shortLabel}</span>
                </button>
              );
            })}
          </nav>
        )}
      </div>

      {/* Contextual AI Drawer */}
      <ContextualAiDrawer />

      {/* Automatic Cross-Section Floating Video Slot (Zero duplicate players — binds directly to PersistentYouTubeLayer) */}
      {playingCrossSectionTab && (
        <aside
          aria-label="Playing Lecture Floating Window"
          className="fixed bottom-16 md:bottom-5 right-5 z-40 w-80 max-w-[calc(100vw-2rem)] rounded-2xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden no-print"
        >
          <div className="flex items-center justify-between gap-2 px-3 py-2 bg-slate-900 text-white text-xs font-semibold">
            <div className="flex items-center gap-1.5 min-w-0">
              <Youtube className="w-3.5 h-3.5 text-rose-400 shrink-0" />
              <span className="truncate">{playingCrossSectionTab.title}</span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => getVideoCommandController(playingCrossSectionTab.id)?.pause()}
                aria-label="Pause floating lecture"
                className="p-1 rounded hover:bg-white/15 cursor-pointer"
                title="Pause"
              >
                <Pause className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => setActiveSection('canvas')}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-indigo-600 hover:bg-indigo-500 text-[11px] font-semibold cursor-pointer"
                title="Return to Canvas Studies"
              >
                <ArrowUpRight className="w-3 h-3" /> Canvas
              </button>
              <button
                type="button"
                aria-label="Dismiss cross-section float"
                onClick={() => {
                  getVideoCommandController(playingCrossSectionTab.id)?.pause();
                  setDismissedCrossFloatTabId(playingCrossSectionTab.id);
                }}
                className="p-1 rounded hover:bg-white/15 cursor-pointer"
                title="Pause & hide mini-window"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
          <div ref={crossSectionVideoSlotRef} className="aspect-video w-full bg-black" />
        </aside>
      )}

      {/* Global Persistent YouTube & Drive/Web Engines (Never unmount across pane/layout/section transitions) */}
      <PersistentYouTubeLayer />
      <PersistentWebDriveLayer />

      {/* Focus Mode Studio Fullscreen Overlay */}
      {pomodoroOverlayOpen && <FocusModeStudioModal activeFocusTopicTitle={activeFocusTopicTitle} />}

      {/* Study & Schedule Settings Configuration Modal */}
      {settingsModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Study and Schedule Settings"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setConfirmResetProgress(false);
              setWidgetsWindowOpen(false);
              setRecycleBinWindowOpen(false);
              setSettingsModalOpen(false);
            }
          }}
          className="fixed inset-0 z-[210] bg-slate-900/30 dark:bg-slate-950/45 backdrop-blur-[6px] flex items-center justify-center p-4 no-print"
        >
          <div className="w-full max-w-lg rounded-2xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200 dark:border-slate-700 p-5 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-indigo-500" />
                <h3 className="font-display font-bold text-base">Workspace & Study Horizon Setup</h3>
              </div>
              <button
                type="button"
                aria-label="Close Settings"
                onClick={() => {
                  setConfirmResetProgress(false);
                  setWidgetsWindowOpen(false);
                  setRecycleBinWindowOpen(false);
                  setSettingsModalOpen(false);
                }}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <label className="font-semibold space-y-1">
                <span>Target Exam Track</span>
                <input
                  type="text"
                  value={preferences.targetExam}
                  onChange={(e) => updatePreferences({ targetExam: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-xs"
                  placeholder="e.g. CA Inter / UPSC / NEET"
                />
              </label>
              <label className="font-semibold space-y-1">
                <span>Daily Study Capacity (hrs/day)</span>
                <NumericDraftInput
                  min={1}
                  max={16}
                  step={0.5}
                  allowDecimal
                  fallback={6}
                  data-testid="settings-daily-hours-input"
                  aria-label="Daily Study Capacity hours per day"
                  value={scheduleConfig.dailyStudyHours}
                  onValueChange={(next) => updateScheduleConfig({ dailyStudyHours: next })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-xs"
                />
              </label>
              <label className="font-semibold space-y-1">
                <span>Plan Start Date</span>
                <input
                  type="date"
                  value={preferences.planStartDate}
                  onChange={(e) => updatePreferences({ planStartDate: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-xs"
                />
              </label>
              <label className="font-semibold space-y-1">
                <span>Target Completion End Date</span>
                <input
                  type="date"
                  value={preferences.targetEndDate}
                  onChange={(e) => updatePreferences({ targetEndDate: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-xs"
                />
              </label>
              <label className="font-semibold space-y-1">
                <span>Exam Cutoff Date</span>
                <input
                  type="date"
                  data-testid="settings-exam-cutoff-input"
                  value={scheduleConfig.examCutoffDate}
                  onChange={(e) => {
                    updateScheduleConfig({ examCutoffDate: e.target.value });
                    if (topics.some((t) => t.completed)) {
                      setCutoffRecalcPrompt(true);
                    }
                  }}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-xs"
                />
              </label>
              <label className="font-semibold space-y-1">
                <span>Daily Revision Cap</span>
                <NumericDraftInput
                  min={1}
                  max={25}
                  fallback={6}
                  data-testid="settings-daily-revision-cap-input"
                  aria-label="Daily Revision Cap"
                  value={scheduleConfig.dailyRevisionCap}
                  onValueChange={(next) => updateScheduleConfig({ dailyRevisionCap: next })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-xs"
                />
              </label>
            </div>

            {cutoffRecalcPrompt && topics.some((t) => t.completed) && (
              <div
                data-testid="settings-cutoff-recalc-prompt"
                className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/90 dark:bg-amber-950/40 px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <span className="font-semibold text-amber-900 dark:text-amber-200">
                  Exam cutoff updated. Recalculate revision dates for {topics.filter((t) => t.completed).length} completed topic(s)?
                </span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    data-testid="settings-cutoff-recalc-btn"
                    onClick={() => {
                      recalculateCompletedTopicsSchedule(scheduleConfig);
                      setCutoffRecalcPrompt(false);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold cursor-pointer"
                  >
                    Recalculate Now
                  </button>
                  <button
                    type="button"
                    onClick={() => setCutoffRecalcPrompt(false)}
                    className="px-2 py-1 rounded-lg border border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-200 text-[11px] font-semibold cursor-pointer"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <div className="text-xs font-semibold">Off-Weekdays (Skipped in Catch-Up & Daily Pace)</div>
              <div className="flex flex-wrap gap-1.5">
                {WEEKDAYS.map((day, idx) => {
                  const isOff = scheduleConfig.offWeekdays.includes(idx);
                  return (
                    <button
                      key={day}
                      type="button"
                      onClick={() => {
                        const next = isOff
                          ? scheduleConfig.offWeekdays.filter((d) => d !== idx)
                          : [...scheduleConfig.offWeekdays, idx];
                        updateScheduleConfig({ offWeekdays: next });
                      }}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold border cursor-pointer ${
                        isOff
                          ? 'bg-rose-600 text-white border-rose-600'
                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {day}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Scheduled Daily Revision Reminders & Optional App Privacy Lock */}
            <SettingsPowerSection
              reminderConfig={reminderConfig}
              onChangeReminderConfig={setReminderConfig}
              notificationPlan={notificationPlan}
              privacyConfig={privacyConfig}
              onChangePrivacyConfig={setPrivacyConfig}
              onLockNow={() => {
                setSettingsModalOpen(false);
                setAppLocked(true);
              }}
              showToast={showToast}
            />

            {/* Dedicated Sub-Windows — Home-Screen Widgets & Recycle Bin */}
            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Dedicated Windows
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  data-testid="settings-open-widgets-window-btn"
                  onClick={() => setWidgetsWindowOpen(true)}
                  className="rounded-xl border border-emerald-200/80 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/20 hover:border-emerald-400 p-3 text-left flex items-center justify-between gap-2.5 cursor-pointer transition-colors"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <LayoutGrid className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span className="truncate">Home-Screen Widgets</span>
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                      {ANDROID_HOME_WIDGETS.length} Android widgets &amp; sticky note
                    </div>
                  </div>
                  <ArrowUpRight className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                </button>

                <button
                  type="button"
                  data-testid="settings-open-recycle-bin-window-btn"
                  onClick={() => setRecycleBinWindowOpen(true)}
                  className="rounded-xl border border-rose-200/80 dark:border-rose-900/60 bg-rose-50/40 dark:bg-rose-950/20 hover:border-rose-400 p-3 text-left flex items-center justify-between gap-2.5 cursor-pointer transition-colors"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <Trash2 className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                      <span className="truncate">Recycle Bin</span>
                      <span className="px-1.5 py-0.5 rounded bg-rose-100 dark:bg-rose-900/50 text-rose-700 dark:text-rose-300 text-[10px] font-bold">
                        {recycleBinItems.length}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                      {recycleBinItems.length === 0
                        ? 'No deleted items'
                        : 'Restore or permanently clear items'}
                    </div>
                  </div>
                  <ArrowUpRight className="w-4 h-4 text-rose-500 shrink-0" />
                </button>
              </div>
            </div>

            {/* Safe Progress Reset */}
            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-bold text-rose-600">Reset Syllabus Progress</div>
                <div className="text-[11px] text-slate-500">Clears completion ticks & revision loops safely (keeps topics).</div>
              </div>
              {!confirmResetProgress ? (
                <button
                  type="button"
                  onClick={() => setConfirmResetProgress(true)}
                  className="px-3 py-1.5 rounded-lg border border-rose-300 text-rose-600 text-xs font-bold cursor-pointer shrink-0"
                >
                  Reset Ticks
                </button>
              ) : (
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      resetSyllabusProgressSafe();
                      setConfirmResetProgress(false);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-bold cursor-pointer"
                  >
                    Confirm Reset
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmResetProgress(false)}
                    className="px-2 py-1.5 rounded-lg border text-xs cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Dedicated Sub-Windows Opening ON TOP of Settings */}
      <SettingsWidgetsWindow
        open={settingsModalOpen && widgetsWindowOpen}
        onClose={() => setWidgetsWindowOpen(false)}
        showToast={showToast}
        snapshot={widgetSnapshot}
        onToggleChecklistItem={handleToggleWidgetChecklistItem}
      />
      <SettingsRecycleBinWindow
        open={settingsModalOpen && recycleBinWindowOpen}
        onClose={() => setRecycleBinWindowOpen(false)}
        items={recycleBinItems}
        onRestore={restoreFromRecycleBin}
        onDeletePermanently={deletePermanentlyFromRecycleBin}
        onRestoreMany={restoreManyFromRecycleBin}
        onDeleteMany={deleteManyFromRecycleBin}
        onPurgeExpired={purgeExpiredRecycleBin}
        onEmptyBin={emptyRecycleBin}
      />

      {/* Floating Theme Studio Popover (Detached from sidebar width so collapsing never clips it) */}
      {themePopoverOpen && (
        <>
          <div
            aria-hidden="true"
            onClick={() => setThemePopoverOpen(false)}
            className="fixed inset-0 z-[204] bg-slate-950/15 no-print"
          />
          <div
            role="dialog"
            aria-label="Theme Studio Catalog"
            className={`fixed bottom-24 z-[205] w-72 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl p-3.5 space-y-2.5 no-print ${
              preferences.sidebarCollapsed ? 'left-[82px]' : 'left-3'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-indigo-500">
                Theme Studio (8)
              </span>
              <button
                type="button"
                aria-label="Close Theme Studio"
                onClick={() => setThemePopoverOpen(false)}
                className="p-1 rounded-md text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {THEME_CATALOG.map((t) => {
                const selected = preferences.themeId === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setThemeId(t.id);
                      setThemePopoverOpen(false);
                    }}
                    className={`flex items-center gap-2 px-2.5 py-2 rounded-xl border text-left text-[11px] font-semibold cursor-pointer transition-all ${
                      selected
                        ? 'border-indigo-500 ring-1 ring-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/40'
                        : 'border-slate-200 dark:border-slate-700 hover:border-indigo-400'
                    }`}
                  >
                    <span
                      className="w-3.5 h-3.5 rounded-full shrink-0 border border-white/40 shadow-xs"
                      style={{ background: `linear-gradient(135deg, ${t.appHex} 45%, ${t.accentHex} 55%)` }}
                    />
                    <span className="truncate">{t.name.split(' ')[0]}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </>
      )}

      {/* Upgraded Snapshot & Recovery Vault Dialog */}
      <BackupVaultModal />

      {/* Gemini 5-Slot API Key Vault & Model Engine */}
      <GeminiVaultModal />

      {/* Interactive Foreground Reminder Alert Banner (Snooze 15m / Mark Done) */}
      {activeReminderAlerts.length > 0 && (
        <div
          data-testid="active-reminder-banner"
          role="alertdialog"
          aria-label="Study Reminder Alert"
          className="fixed top-16 right-4 z-[222] w-[calc(100vw-2rem)] max-w-sm space-y-2 no-print"
        >
          {activeReminderAlerts.map((rem) => (
            <div
              key={rem.id}
              className="rounded-2xl border border-indigo-400/60 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md shadow-2xl p-3.5 space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-xl bg-indigo-600/15 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                    <AlarmClock className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[10px] font-extrabold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                      Study Reminder · {rem.time}
                    </div>
                    <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                      {rem.title}
                    </div>
                    {rem.message && (
                      <div className="text-[11px] text-slate-600 dark:text-slate-300 leading-snug mt-0.5">
                        {rem.message}
                      </div>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="Dismiss reminder"
                  onClick={() => handleDismissActiveReminder(rem.id)}
                  className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="flex items-center justify-end gap-1.5">
                <button
                  type="button"
                  data-testid={`active-reminder-snooze-${rem.id}`}
                  onClick={() => handleSnoozeActiveReminder(rem, 15)}
                  className="px-2.5 py-1.5 rounded-lg border border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300 text-[11px] font-bold hover:bg-indigo-50 dark:hover:bg-indigo-950/50 cursor-pointer"
                >
                  Snooze 15m
                </button>
                <button
                  type="button"
                  data-testid={`active-reminder-done-${rem.id}`}
                  onClick={() => handleDismissActiveReminder(rem.id)}
                  className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold cursor-pointer"
                >
                  Mark Done
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Non-blocking Toast */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-16 md:bottom-5 left-1/2 -translate-x-1/2 z-[225] inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold shadow-lg border no-print ${
            toast.tone === 'error'
              ? 'bg-rose-600 text-white border-rose-500'
              : toast.tone === 'success'
                ? 'bg-emerald-600 text-white border-emerald-500'
                : 'bg-slate-900 text-white border-slate-700'
          }`}
        >
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>{toast.text}</span>
        </div>
      )}

      {/* Global Card Long-Press & Right-Click Canvas Launch Menu */}
      <CardLaunchMenuHost />

      {/* Offline Status Indicator */}
      <OfflineIndicator />

      {/* Optional App Privacy Lock Overlay (Fingerprint / Device Lock / PIN) */}
      {appLocked && (
        <AppPrivacyLockGate
          config={privacyConfig}
          onUnlock={() => setAppLocked(false)}
        />
      )}
    </div>
  );
}
