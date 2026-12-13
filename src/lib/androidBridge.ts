import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { Keyboard } from '@capacitor/keyboard';
import { LocalNotifications } from '@capacitor/local-notifications';
import { Share } from '@capacitor/share';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';
import { THEME_CATALOG } from './themeCatalog';
import type { ThemeCatalogId, WorkspaceSection } from '../types/study';

import {
  buildUpcomingCustomReminderEvents,
  type ActionableStudyNotificationPlan,
  type RevisionReminderConfig,
} from './androidPowerEngine';
import type { AndroidWidgetChecklistAction } from './widgetSuiteEngine';

export interface NativeSharedContentEvent {
  text?: string;
  subject?: string;
  mimeType?: string;
}

export interface StudyWidgetPayload {
  examName: string;
  examTitle?: string;
  examDateISO?: string;
  updatedDateISO?: string;
  lastStudiedDateISO?: string;
  countdownLabel: string;
  countdownDays?: number;
  completionPct?: number;
  requiredDailyPace?: number;
  dueRevisions: number;
  dueTopics: number;
  freshTodayCount?: number;
  revisionsTodayCount?: number;
  overdueCount?: number;
  totalTopicsCount?: number;
  completedTopicsCount?: number;
  flashcardsDue?: number;
  streakDays: number;
  focusMinutes: number;
  checklistItemsJson?: string;
  checklistLinesJson?: string;
  revisionQueueLinesJson?: string;
  pinnedStickyText?: string;
  scheduledTopicsJson?: string;
  remindersEnabled?: boolean;
  morningEnabled?: boolean;
  eveningEnabled?: boolean;
  morningHour?: number;
  morningMin?: number;
  eveningHour?: number;
  eveningMin?: number;
  customRemindersJson?: string;
}

export type AndroidHomeWidgetKey =
  | 'brief'
  | 'countdown'
  | 'checklist'
  | 'revisions'
  | 'sticky'
  | 'streak';

interface BeliverNativePluginInterface {
  printHtml(options: { html: string; jobName: string }): Promise<{ started: boolean }>;
  speakText(options: {
    text: string;
    rate?: number;
    pitch?: number;
    lang?: string;
  }): Promise<{ utteranceId: string }>;
  stopSpeaking(): Promise<void>;
  setSystemBarsTheme(options: { backgroundColor: string; isDarkTheme: boolean }): Promise<void>;
  consumePendingShare(): Promise<{ hasShare: boolean; text?: string; subject?: string; mimeType?: string }>;
  consumePendingDeepLink(): Promise<{ hasDeepLink: boolean; url?: string }>;
  consumePendingWidgetChecklistActions(): Promise<{ actionsJson?: string }>;
  acknowledgeWidgetChecklistAction(options: { actionId: string }): Promise<{ acknowledged: boolean }>;
  syncCustomReminders(options: {
    remindersEnabled: boolean;
    customRemindersJson: string;
  }): Promise<{ synced: boolean }>;
  updateWidgetData(options: StudyWidgetPayload): Promise<{ updated: boolean }>;
  requestPinAppWidget(options: {
    widgetKey: AndroidHomeWidgetKey;
  }): Promise<{ requested: boolean; supported: boolean }>;
  showRichStudyNotification(options: {
    id?: number;
    title: string;
    body: string;
    largeBody?: string;
    summaryText?: string;
    lines?: string[];
    route?: string;
  }): Promise<{ posted: boolean }>;
  isDeviceLockAvailable(): Promise<{ available: boolean }>;
  authenticateDeviceLock(options: {
    title?: string;
    description?: string;
  }): Promise<{ authenticated: boolean; reason?: string }>;
  captureScreenRegion(options: {
    x: number;
    y: number;
    width: number;
    height: number;
    viewportWidth: number;
    viewportHeight: number;
    maxWidth?: number;
    quality?: number;
  }): Promise<{ ok: boolean; dataUrl?: string; source?: string; width?: number; height?: number }>;
  addListener(
    eventName: 'ttsState',
    listenerFunc: (event: { state: 'start' | 'done' | 'error'; utteranceId?: string }) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'sharedContent',
    listenerFunc: (event: NativeSharedContentEvent) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'shortcutDeepLink',
    listenerFunc: (event: { url: string }) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'widgetChecklistAction',
    listenerFunc: (event: { actionJson: string }) => void
  ): Promise<PluginListenerHandle>;
}

const BeliverNative = registerPlugin<BeliverNativePluginInterface>('BeliverNative');

export interface AndroidStatusBarConfig {
  backgroundColor: string;
  isDarkTheme: boolean;
}

export interface BackButtonContext {
  geminiVaultOpen: boolean;
  backupModalOpen: boolean;
  settingsModalOpen: boolean;
  pomodoroOverlayOpen: boolean;
  themePopoverOpen: boolean;
  aiDrawerOpen: boolean;
  sectionFocusMode: boolean;
  activeSection: WorkspaceSection;
  sectionHistory: WorkspaceSection[];
  lastBackPressAt: number;
  now: number;
}

export type BackButtonAction =
  | { type: 'close-gemini-vault' }
  | { type: 'close-backup-modal' }
  | { type: 'close-settings-modal' }
  | { type: 'close-pomodoro-overlay' }
  | { type: 'close-theme-popover' }
  | { type: 'close-ai-drawer' }
  | { type: 'exit-focus-mode' }
  | { type: 'navigate-section'; section: WorkspaceSection; popHistory: boolean }
  | { type: 'prompt-exit' }
  | { type: 'exit-app' };

const VALID_SECTIONS = new Set<WorkspaceSection>([
  'brief',
  'syllabus',
  'resources',
  'canvas',
  'notes',
  'practice',
]);

/** Pure mapper from BELIVER's 8-theme catalog to native Android status bar colors */
export function resolveAndroidStatusBarConfig(themeId: ThemeCatalogId): AndroidStatusBarConfig {
  const theme = THEME_CATALOG.find((t) => t.id === themeId) || THEME_CATALOG[1];
  return {
    backgroundColor: theme.surfaceHex,
    isDarkTheme: theme.polarity === 'dark',
  };
}

/** Pure deterministic priority chain for Android hardware back button */
export function resolveBackButtonAction(ctx: BackButtonContext): BackButtonAction {
  if (ctx.geminiVaultOpen) return { type: 'close-gemini-vault' };
  if (ctx.backupModalOpen) return { type: 'close-backup-modal' };
  if (ctx.settingsModalOpen) return { type: 'close-settings-modal' };
  if (ctx.pomodoroOverlayOpen) return { type: 'close-pomodoro-overlay' };
  if (ctx.themePopoverOpen) return { type: 'close-theme-popover' };
  if (ctx.aiDrawerOpen) return { type: 'close-ai-drawer' };
  if (ctx.sectionFocusMode) return { type: 'exit-focus-mode' };

  if (ctx.sectionHistory.length > 0) {
    const prev = ctx.sectionHistory[ctx.sectionHistory.length - 1];
    if (prev && prev !== ctx.activeSection && VALID_SECTIONS.has(prev)) {
      return { type: 'navigate-section', section: prev, popHistory: true };
    }
  }

  if (ctx.activeSection !== 'brief') {
    return { type: 'navigate-section', section: 'brief', popHistory: false };
  }

  if (ctx.lastBackPressAt > 0 && ctx.now - ctx.lastBackPressAt <= 2000) {
    return { type: 'exit-app' };
  }
  return { type: 'prompt-exit' };
}

/** Pure deep-link parser for beliver://<section> intents */
export function parseDeepLinkSection(rawUrl: string): WorkspaceSection | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'beliver:') return null;
    const candidate = (parsed.hostname || parsed.pathname.replace(/^\/+/, '')).trim().toLowerCase();
    return VALID_SECTIONS.has(candidate as WorkspaceSection)
      ? (candidate as WorkspaceSection)
      : null;
  } catch {
    return null;
  }
}

export function isNativeAndroid(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  } catch {
    return false;
  }
}

export async function syncAndroidStatusBar(themeId: ThemeCatalogId): Promise<void> {
  if (!isNativeAndroid()) return;
  const cfg = resolveAndroidStatusBarConfig(themeId);
  try {
    await BeliverNative.setSystemBarsTheme({
      backgroundColor: cfg.backgroundColor,
      isDarkTheme: cfg.isDarkTheme,
    });
  } catch {
    // Ignore if native plugin is unavailable
  }
  try {
    await StatusBar.setBackgroundColor({ color: cfg.backgroundColor });
    await StatusBar.setStyle({ style: cfg.isDarkTheme ? Style.Dark : Style.Light });
  } catch {
    // Ignore status bar sync failures on unsupported OEM ROMs
  }
}

/**
 * Restores Android WebView scroll & layout bounds immediately when the soft
 * keyboard closes so bottom safe areas never stay shrunk or blank.
 */
export function subscribeAndroidKeyboardRestore(): () => void {
  if (!isNativeAndroid() || typeof window === 'undefined') return () => {};
  const handles: PluginListenerHandle[] = [];
  let disposed = false;
  let timerA: number | null = null;
  let timerB: number | null = null;

  const restoreViewport = () => {
    try {
      window.scrollTo(0, 0);
      if (document.documentElement) document.documentElement.scrollTop = 0;
      if (document.body) document.body.scrollTop = 0;
      window.dispatchEvent(new Event('resize'));
    } catch {
      // Ignore viewport restore errors
    }
  };

  const scheduleRestore = () => {
    restoreViewport();
    if (timerA !== null) window.clearTimeout(timerA);
    if (timerB !== null) window.clearTimeout(timerB);
    timerA = window.setTimeout(restoreViewport, 90);
    timerB = window.setTimeout(restoreViewport, 240);
  };

  const track = (promise: Promise<PluginListenerHandle>) => {
    void promise
      .then((h) => {
        if (disposed) {
          void h.remove();
        } else {
          handles.push(h);
        }
      })
      .catch(() => {
        // Ignore if keyboard plugin is unavailable
      });
  };

  track(Keyboard.addListener('keyboardWillHide', scheduleRestore));
  track(Keyboard.addListener('keyboardDidHide', scheduleRestore));

  const vv = window.visualViewport;
  const onVvResize = () => {
    if (!vv) return;
    if (vv.height >= window.innerHeight - 16) {
      restoreViewport();
    }
  };
  vv?.addEventListener('resize', onVvResize);

  return () => {
    disposed = true;
    if (timerA !== null) window.clearTimeout(timerA);
    if (timerB !== null) window.clearTimeout(timerB);
    vv?.removeEventListener('resize', onVvResize);
    for (const h of handles) {
      void h.remove();
    }
  };
}

export async function hideNativeSplashScreen(): Promise<void> {
  if (!isNativeAndroid()) return;
  try {
    await SplashScreen.hide({ fadeOutDuration: 220 });
  } catch {
    // Ignore if already hidden
  }
}

export async function triggerNativeHaptic(level: 'light' | 'medium' = 'light'): Promise<void> {
  if (!isNativeAndroid()) return;
  try {
    await Haptics.impact({
      style: level === 'medium' ? ImpactStyle.Medium : ImpactStyle.Light,
    });
  } catch {
    // Ignore on devices without haptics motor
  }
}

export async function fireNativeStudyNotification(title: string, body: string): Promise<void> {
  if (!isNativeAndroid()) return;
  try {
    const perms = await LocalNotifications.checkPermissions();
    if (perms.display !== 'granted') {
      const requested = await LocalNotifications.requestPermissions();
      if (requested.display !== 'granted') return;
    }
    await LocalNotifications.schedule({
      notifications: [
        {
          id: Math.floor(Date.now() % 2147483647),
          title,
          body,
          schedule: { at: new Date(Date.now() + 150) },
          smallIcon: 'ic_stat_beliver',
          iconColor: '#4f46e5',
        },
      ],
    });
  } catch {
    // Fallback in-app alarm banner & audio chime remain active
  }
}

export function subscribeAndroidHardwareBack(handler: () => void): () => void {
  if (!isNativeAndroid()) return () => {};
  let handle: PluginListenerHandle | null = null;
  let disposed = false;

  void CapApp.addListener('backButton', () => {
    handler();
  }).then((listener) => {
    if (disposed) {
      void listener.remove();
    } else {
      handle = listener;
    }
  });

  return () => {
    disposed = true;
    if (handle) {
      void handle.remove();
      handle = null;
    }
  };
}

export function subscribeAndroidAppLifecycle(callbacks: {
  onPause?: () => void;
  onResume?: () => void;
  onDeepLink?: (section: WorkspaceSection) => void;
  onRawDeepLink?: (url: string) => void;
}): () => void {
  if (!isNativeAndroid()) return () => {};
  const handles: PluginListenerHandle[] = [];
  let disposed = false;

  const track = (promise: Promise<PluginListenerHandle>) => {
    void promise.then((h) => {
      if (disposed) {
        void h.remove();
      } else {
        handles.push(h);
      }
    });
  };

  track(
    CapApp.addListener('appStateChange', ({ isActive }) => {
      if (isActive) {
        callbacks.onResume?.();
      } else {
        callbacks.onPause?.();
      }
    })
  );

  track(
    CapApp.addListener('pause', () => {
      callbacks.onPause?.();
    })
  );

  if (callbacks.onDeepLink || callbacks.onRawDeepLink) {
    track(
      CapApp.addListener('appUrlOpen', ({ url }) => {
        if (url && callbacks.onRawDeepLink) {
          callbacks.onRawDeepLink(url);
        }
        const section = parseDeepLinkSection(url);
        if (section) callbacks.onDeepLink?.(section);
      })
    );
  }

  return () => {
    disposed = true;
    for (const h of handles) {
      void h.remove();
    }
    handles.length = 0;
  };
}

export function exitAndroidApp(): void {
  if (!isNativeAndroid()) return;
  try {
    void CapApp.exitApp();
  } catch {
    // Ignore exit failures
  }
}

function sanitizeNativeFilename(filename: string): string {
  const cleaned = filename.replace(/[^a-zA-Z0-9._-]+/g, '_').replace(/^_+|_+$/g, '');
  return cleaned || `beliver-export-${Date.now()}.dat`;
}

/**
 * Exports a text or base64 binary file on Android via Capacitor Filesystem + Android Share/Save sheet.
 * Returns `true` if handled natively on Android; returns `false` on Web so normal `<a download>` runs.
 */
export async function saveOrShareFileNative(params: {
  filename: string;
  content: string;
  mimeType: string;
  isBase64?: boolean;
  dialogTitle?: string;
}): Promise<boolean> {
  if (!isNativeAndroid()) return false;
  const safeName = sanitizeNativeFilename(params.filename);
  try {
    const written = await Filesystem.writeFile({
      path: `exports/${safeName}`,
      data: params.content,
      directory: Directory.Cache,
      encoding: params.isBase64 ? undefined : Encoding.UTF8,
      recursive: true,
    });

    await Share.share({
      title: safeName,
      text: params.dialogTitle || `BELIVER export: ${safeName}`,
      url: written.uri,
      dialogTitle: params.dialogTitle || 'Save or Share BELIVER File',
    });
    return true;
  } catch {
    // Secondary fallback: persist directly into app Documents folder
    try {
      await Filesystem.writeFile({
        path: `BELIVER/${safeName}`,
        data: params.content,
        directory: Directory.Documents,
        encoding: params.isBase64 ? undefined : Encoding.UTF8,
        recursive: true,
      });
      return true;
    } catch {
      return false;
    }
  }
}

export async function blobToBase64(blob: Blob): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to encode file for Android export'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Opens Android's native PrintManager (Save as PDF / Print) for HTML documents.
 * Returns `true` when dispatched to native Android, `false` on Web.
 */
export function printHtmlNativeIfAvailable(params: { html: string; jobName: string }): boolean {
  if (!isNativeAndroid()) return false;
  void BeliverNative.printHtml({
    html: params.html,
    jobName: params.jobName || 'BELIVER Document',
  }).catch(() => {
    // Fallback handled silently
  });
  return true;
}

export async function speakNativeTts(options: {
  text: string;
  rate?: number;
  pitch?: number;
  lang?: string;
}): Promise<{ utteranceId: string } | null> {
  if (!isNativeAndroid()) return null;
  try {
    return await BeliverNative.speakText(options);
  } catch {
    return null;
  }
}

export function stopNativeTts(): void {
  if (!isNativeAndroid()) return;
  void BeliverNative.stopSpeaking().catch(() => {});
}

export function subscribeNativeTtsState(
  listener: (event: { state: 'start' | 'done' | 'error'; utteranceId?: string }) => void
): () => void {
  if (!isNativeAndroid()) return () => {};
  let handle: PluginListenerHandle | null = null;
  let disposed = false;

  void BeliverNative.addListener('ttsState', listener).then((h) => {
    if (disposed) {
      void h.remove();
    } else {
      handle = h;
    }
  });

  return () => {
    disposed = true;
    if (handle) {
      void handle.remove();
      handle = null;
    }
  };
}

// ============================================================================
// Android Share-to-BELIVER, Quick Shortcuts, Study Widget, Lock, Reminders & Auto-Backup
// ============================================================================

export async function consumePendingAndroidShare(): Promise<NativeSharedContentEvent | null> {
  if (!isNativeAndroid()) return null;
  try {
    const res = await BeliverNative.consumePendingShare();
    if (res?.hasShare) {
      return { text: res.text, subject: res.subject, mimeType: res.mimeType };
    }
  } catch {
    // ignore
  }
  return null;
}

export async function consumePendingAndroidDeepLink(): Promise<string | null> {
  if (!isNativeAndroid()) return null;
  try {
    const res = await BeliverNative.consumePendingDeepLink();
    if (res?.hasDeepLink && res.url) return res.url;
  } catch {
    // ignore
  }
  return null;
}

export function subscribeAndroidSharedContent(
  listener: (event: NativeSharedContentEvent) => void
): () => void {
  if (!isNativeAndroid()) return () => {};
  let handle: PluginListenerHandle | null = null;
  let disposed = false;

  void BeliverNative.addListener('sharedContent', listener).then((h) => {
    if (disposed) {
      void h.remove();
    } else {
      handle = h;
    }
  });

  return () => {
    disposed = true;
    if (handle) {
      void handle.remove();
      handle = null;
    }
  };
}

export function subscribeAndroidShortcutDeepLink(
  listener: (url: string) => void
): () => void {
  if (!isNativeAndroid()) return () => {};
  let handle: PluginListenerHandle | null = null;
  let disposed = false;

  void BeliverNative.addListener('shortcutDeepLink', (ev) => {
    if (ev?.url) listener(ev.url);
  }).then((h) => {
    if (disposed) {
      void h.remove();
    } else {
      handle = h;
    }
  });

  return () => {
    disposed = true;
    if (handle) {
      void handle.remove();
      handle = null;
    }
  };
}

export function updateAndroidStudyWidget(payload: StudyWidgetPayload): void {
  if (!isNativeAndroid()) return;
  const parsedDays =
    typeof payload.countdownDays === 'number'
      ? payload.countdownDays
      : (() => {
          const m = /(\d+)/.exec(payload.countdownLabel || '');
          return m ? Number(m[1]) : -1;
        })();
  void BeliverNative.updateWidgetData({
    ...payload,
    examTitle: payload.examTitle || payload.examName,
    countdownDays: parsedDays,
  }).catch(() => {});
}

function parseWidgetChecklistAction(raw: unknown): AndroidWidgetChecklistAction | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const itemId = typeof obj.itemId === 'string' ? obj.itemId : '';
  const kind = typeof obj.kind === 'string' ? obj.kind : '';
  if (!itemId || !kind) return null;
  if (
    kind !== 'fresh_topic' &&
    kind !== 'today_revision' &&
    kind !== 'overdue_topic' &&
    kind !== 'overdue_revision' &&
    kind !== 'custom'
  ) {
    return null;
  }
  return {
    actionId: typeof obj.actionId === 'string' && obj.actionId ? obj.actionId : `${itemId}:${Date.now()}`,
    itemId,
    kind,
    topicId: typeof obj.topicId === 'string' && obj.topicId ? obj.topicId : undefined,
    customId: typeof obj.customId === 'string' && obj.customId ? obj.customId : undefined,
    targetDone: Boolean(obj.targetDone),
    timestamp: typeof obj.timestamp === 'number' ? obj.timestamp : Date.now(),
  };
}

export async function consumePendingWidgetChecklistActions(): Promise<AndroidWidgetChecklistAction[]> {
  if (!isNativeAndroid()) return [];
  try {
    const res = await BeliverNative.consumePendingWidgetChecklistActions();
    if (!res?.actionsJson) return [];
    const parsed = JSON.parse(res.actionsJson);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((entry) => parseWidgetChecklistAction(entry))
      .filter((entry): entry is AndroidWidgetChecklistAction => entry !== null);
  } catch {
    return [];
  }
}

export function acknowledgeAndroidWidgetAction(actionId: string): void {
  if (!isNativeAndroid() || !actionId) return;
  void BeliverNative.acknowledgeWidgetChecklistAction({ actionId }).catch(() => {});
}

export function subscribeWidgetChecklistAction(
  listener: (action: AndroidWidgetChecklistAction) => void
): () => void {
  if (!isNativeAndroid()) return () => {};
  let handle: PluginListenerHandle | null = null;
  let disposed = false;

  void BeliverNative.addListener('widgetChecklistAction', (ev) => {
    if (!ev?.actionJson) return;
    try {
      const parsed = parseWidgetChecklistAction(JSON.parse(ev.actionJson));
      if (parsed) listener(parsed);
    } catch {
      // ignore malformed payload
    }
  })
    .then((h) => {
      if (disposed) {
        void h.remove();
      } else {
        handle = h;
      }
    })
    .catch(() => {});

  return () => {
    disposed = true;
    if (handle) {
      void handle.remove();
      handle = null;
    }
  };
}

export async function pinAndroidHomeWidget(
  widgetKey: AndroidHomeWidgetKey
): Promise<{ requested: boolean; supported: boolean }> {
  if (!isNativeAndroid()) {
    return { requested: false, supported: false };
  }
  try {
    return await BeliverNative.requestPinAppWidget({ widgetKey });
  } catch {
    return { requested: false, supported: false };
  }
}

export async function isAndroidDeviceLockAvailable(): Promise<boolean> {
  if (!isNativeAndroid()) return false;
  try {
    const res = await BeliverNative.isDeviceLockAvailable();
    return Boolean(res?.available);
  } catch {
    return false;
  }
}

export async function authenticateAndroidDeviceLock(
  title = 'Unlock BELIVER',
  description = 'Confirm your fingerprint, face, or device screen lock to enter BELIVER.'
): Promise<{ authenticated: boolean; reason?: string }> {
  if (!isNativeAndroid()) return { authenticated: false, reason: 'web_environment' };
  try {
    return await BeliverNative.authenticateDeviceLock({ title, description });
  } catch {
    return { authenticated: false, reason: 'native_error' };
  }
}

/**
 * Captures the actual live hardware-composited pixels inside an on-screen rect on Android
 * (used by BELIVER's Built-in App YouTube Player to capture real live playing video frames).
 */
export async function captureNativeScreenRegion(options: {
  x: number;
  y: number;
  width: number;
  height: number;
  viewportWidth: number;
  viewportHeight: number;
  maxWidth?: number;
  quality?: number;
}): Promise<string | null> {
  if (!isNativeAndroid()) return null;
  if (options.width < 16 || options.height < 16) return null;
  try {
    const res = await BeliverNative.captureScreenRegion(options);
    if (res?.ok && typeof res.dataUrl === 'string' && res.dataUrl.startsWith('data:image/')) {
      return res.dataUrl;
    }
    return null;
  } catch {
    return null;
  }
}

const MORNING_REMINDER_ID = 7101;
const EVENING_REMINDER_ID = 7102;
const STUDY_BRIEF_CHANNEL_ID = 'beliver_study_brief';

export async function ensureStudyBriefNotificationChannel(): Promise<void> {
  if (!isNativeAndroid()) return;
  try {
    await LocalNotifications.createChannel({
      id: STUDY_BRIEF_CHANNEL_ID,
      name: 'Daily Study Brief & Revisions',
      description: 'Actionable daily revision topics, planned chapters, and evening check-ins',
      importance: 4,
      visibility: 1,
      vibration: true,
    });
  } catch {
    // Ignore on older Android APIs where channels do not exist
  }
}

export function subscribeNativeNotificationTap(
  onDeepLink: (url: string) => void
): () => void {
  if (!isNativeAndroid()) return () => {};
  let handle: PluginListenerHandle | null = null;
  let disposed = false;

  void LocalNotifications.addListener('localNotificationActionPerformed', (action) => {
    const extra = action?.notification?.extra as { route?: string } | undefined;
    const route = typeof extra?.route === 'string' && extra.route ? extra.route : 'beliver://brief';
    onDeepLink(route);
  })
    .then((h) => {
      if (disposed) {
        void h.remove();
      } else {
        handle = h;
      }
    })
    .catch(() => {});

  return () => {
    disposed = true;
    if (handle) {
      void handle.remove();
      handle = null;
    }
  };
}

/**
 * Fires an immediate rich native Android study brief notification with real actionable tasks
 * (expandable InboxStyle / BigTextStyle + tap-to-open Today's Brief).
 */
export async function showRichNativeStudyBriefNotification(
  plan: ActionableStudyNotificationPlan
): Promise<{ posted: boolean; permissionDenied?: boolean }> {
  if (!isNativeAndroid()) return { posted: false };
  try {
    const perms = await LocalNotifications.checkPermissions();
    if (perms.display !== 'granted') {
      const requested = await LocalNotifications.requestPermissions();
      if (requested.display !== 'granted') {
        return { posted: false, permissionDenied: true };
      }
    }
    try {
      const res = await BeliverNative.showRichStudyNotification({
        id: 7109,
        title: plan.morningTitle,
        body: plan.morningBody,
        largeBody: plan.morningLargeBody,
        summaryText: plan.summaryText,
        lines: plan.morningInboxLines,
        route: 'beliver://brief',
      });
      if (res?.posted) return { posted: true };
    } catch {
      // Fallback to Capacitor LocalNotifications below
    }

    await ensureStudyBriefNotificationChannel();
    await LocalNotifications.schedule({
      notifications: [
        {
          id: 7109,
          title: plan.morningTitle,
          body: plan.morningBody,
          largeBody: plan.morningLargeBody,
          summaryText: plan.summaryText,
          inboxList: plan.morningInboxLines,
          channelId: STUDY_BRIEF_CHANNEL_ID,
          extra: { route: 'beliver://brief' },
          schedule: { at: new Date(Date.now() + 200) },
          smallIcon: 'ic_stat_beliver',
          iconColor: '#4f46e5',
        },
      ],
    });
    return { posted: true };
  } catch {
    return { posted: false };
  }
}

/**
 * Schedules true daily repeating Android notifications with real actionable study tasks
 * (named due revisions, planned chapters, overdue alerts, flashcards & exam countdown).
 */
export async function scheduleDailyRevisionReminders(
  cfg: RevisionReminderConfig,
  _summary:
    | ActionableStudyNotificationPlan
    | { dueRevisions: number; dueTopics: number; examName: string }
): Promise<{ scheduledCount: number; permissionDenied?: boolean }> {
  const dailyCount = cfg.enabled
    ? (cfg.morningEnabled ? 1 : 0) + (cfg.eveningEnabled ? 1 : 0)
    : 0;
  const enabledCustomCount = cfg.enabled
    ? (cfg.customReminders || []).filter((r) => r.enabled).length
    : 0;

  if (!isNativeAndroid()) {
    return { scheduledCount: dailyCount + enabledCustomCount };
  }
  try {
    // Cancel any legacy static daily reminders + previously queued LocalNotifications slots (7300..7347)
    // so they never double-fire alongside native AlarmManager (BeliverDailyBriefReceiver).
    const cancelIds = [
      { id: MORNING_REMINDER_ID },
      { id: EVENING_REMINDER_ID },
      ...Array.from({ length: 48 }, (_, i) => ({ id: 7300 + i })),
    ];
    await LocalNotifications.cancel({ notifications: cancelIds }).catch(() => {});

    const customRemindersJson = JSON.stringify(cfg.customReminders || []);

    if (!cfg.enabled || (dailyCount === 0 && enabledCustomCount === 0)) {
      // Still push disabled state to native AlarmManager so existing alarms are cleanly cancelled
      await BeliverNative.syncCustomReminders({
        remindersEnabled: false,
        customRemindersJson,
      }).catch(() => {});
      return { scheduledCount: 0 };
    }

    const perms = await LocalNotifications.checkPermissions();
    if (perms.display !== 'granted') {
      const requested = await LocalNotifications.requestPermissions();
      if (requested.display !== 'granted') {
        return { scheduledCount: 0, permissionDenied: true };
      }
    }

    await ensureStudyBriefNotificationChannel();

    // Primary path: native self-rescheduling AlarmManager engine (indefinite recurrence,
    // reboot/timezone survival, and Snooze 15m / Mark Done notification buttons).
    let syncedNative = false;
    try {
      const nativeRes = await BeliverNative.syncCustomReminders({
        remindersEnabled: cfg.enabled,
        customRemindersJson,
      });
      syncedNative = Boolean(nativeRes?.synced);
    } catch {
      syncedNative = false;
    }

    // Fallback ONLY if running on an older native binary without syncCustomReminders
    if (!syncedNative && enabledCustomCount > 0) {
      const customEvents = buildUpcomingCustomReminderEvents(cfg, new Date(), 30, 48);
      if (customEvents.length > 0) {
        await LocalNotifications.schedule({
          notifications: customEvents.map((ev) => ({
            id: ev.notificationId,
            title: ev.title,
            body: ev.body,
            channelId: STUDY_BRIEF_CHANNEL_ID,
            extra: {
              route:
                ev.category === 'revision'
                  ? 'beliver://syllabus'
                  : ev.category === 'exam'
                    ? 'beliver://practice'
                    : 'beliver://brief',
              reminderId: ev.reminderId,
            },
            schedule: { at: ev.at, allowWhileIdle: true },
            smallIcon: 'ic_stat_beliver',
            iconColor: '#4f46e5',
          })),
        });
      }
    }

    return { scheduledCount: dailyCount + enabledCustomCount };
  } catch {
    return { scheduledCount: dailyCount };
  }
}

/**
 * Writes a rolling daily JSON backup directly to Android's Documents/BELIVER/auto-backups/ folder
 * and prunes backups older than the newest 7 snapshots.
 */
export async function saveRollingAutoBackupNative(
  dateISO: string,
  jsonContent: string
): Promise<{ saved: boolean; filename: string; location: 'android-documents' | 'local-vault' }> {
  const filename = `BELIVER-AutoBackup-${dateISO}.json`;
  if (!isNativeAndroid()) {
    return { saved: false, filename, location: 'local-vault' };
  }
  try {
    await Filesystem.writeFile({
      path: `BELIVER/auto-backups/${filename}`,
      data: jsonContent,
      directory: Directory.Documents,
      encoding: Encoding.UTF8,
      recursive: true,
    });
    // Prune older auto-backups beyond 7 rolling days
    try {
      const listed = await Filesystem.readdir({
        path: 'BELIVER/auto-backups',
        directory: Directory.Documents,
      });
      const files = (listed.files || [])
        .map((f) => (typeof f === 'string' ? f : f.name))
        .filter((name) => /^BELIVER-AutoBackup-\d{4}-\d{2}-\d{2}\.json$/.test(name))
        .sort()
        .reverse();
      for (const oldFile of files.slice(7)) {
        await Filesystem.deleteFile({
          path: `BELIVER/auto-backups/${oldFile}`,
          directory: Directory.Documents,
        }).catch(() => {});
      }
    } catch {
      // Ignore prune failures
    }
    return { saved: true, filename, location: 'android-documents' };
  } catch {
    return { saved: false, filename, location: 'local-vault' };
  }
}

