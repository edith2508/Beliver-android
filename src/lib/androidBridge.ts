import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { LocalNotifications } from '@capacitor/local-notifications';
import { Share } from '@capacitor/share';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';
import { THEME_CATALOG } from './themeCatalog';
import type { ThemeCatalogId, WorkspaceSection } from '../types/study';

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
  addListener(
    eventName: 'ttsState',
    listenerFunc: (event: { state: 'start' | 'done' | 'error'; utteranceId?: string }) => void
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
    await StatusBar.setOverlaysWebView({ overlay: false });
    await StatusBar.setBackgroundColor({ color: cfg.backgroundColor });
    await StatusBar.setStyle({ style: cfg.isDarkTheme ? Style.Dark : Style.Light });
  } catch {
    // Ignore status bar sync failures on unsupported OEM ROMs
  }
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

  if (callbacks.onDeepLink) {
    track(
      CapApp.addListener('appUrlOpen', ({ url }) => {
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
