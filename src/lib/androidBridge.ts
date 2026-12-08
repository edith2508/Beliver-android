import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { StatusBar, Style } from '@capacitor/status-bar';
import { SplashScreen } from '@capacitor/splash-screen';
import { Share } from '@capacitor/share';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { LocalNotifications } from '@capacitor/local-notifications';
import { THEME_CATALOG } from './themeCatalog';
import type { ThemeCatalogId, WorkspaceSection } from '../types/study';

export type AndroidRuntimeMode =
  | 'native-android'
  | 'android-pwa'
  | 'android-browser'
  | 'desktop-web';

export interface AndroidDevicePreferences {
  hapticsEnabled: boolean;
  statusBarSyncEnabled: boolean;
  doubleBackToExit: boolean;
  studyNotificationsEnabled: boolean;
}

export const ANDROID_PREFS_STORAGE_KEY = 'beliver_android_prefs_v1';

export const DEFAULT_ANDROID_PREFS: AndroidDevicePreferences = {
  hapticsEnabled: true,
  statusBarSyncEnabled: true,
  doubleBackToExit: true,
  studyNotificationsEnabled: true,
};

export interface AndroidStatusBarConfig {
  backgroundColor: string;
  style: 'DARK' | 'LIGHT';
  themeColorMeta: string;
}

export interface BackButtonStateSnapshot {
  androidHubOpen: boolean;
  mobileMenuOpen: boolean;
  settingsModalOpen: boolean;
  backupModalOpen: boolean;
  geminiVaultOpen: boolean;
  themePopoverOpen: boolean;
  pomodoroOverlayOpen: boolean;
  aiDrawerOpen: boolean;
  sectionFocusMode: boolean;
  activeSection: WorkspaceSection;
  sectionHistory: WorkspaceSection[];
  doubleBackToExit: boolean;
  lastRootBackPressMs: number;
  nowMs: number;
}

export type BackButtonDecision =
  | {
      action: 'close-overlay';
      target:
        | 'androidHub'
        | 'mobileMenu'
        | 'settings'
        | 'backup'
        | 'geminiVault'
        | 'themePopover'
        | 'pomodoroOverlay'
        | 'aiDrawer';
    }
  | { action: 'exit-focus' }
  | { action: 'navigate-back'; nextSection: WorkspaceSection; remainingHistory: WorkspaceSection[] }
  | { action: 'navigate-home'; nextSection: 'brief' }
  | { action: 'prompt-exit-confirm' }
  | { action: 'exit-app' };

const VALID_SECTIONS: WorkspaceSection[] = [
  'brief',
  'syllabus',
  'resources',
  'canvas',
  'notes',
  'practice',
];

export function resolveBackButtonAction(state: BackButtonStateSnapshot): BackButtonDecision {
  if (state.androidHubOpen) return { action: 'close-overlay', target: 'androidHub' };
  if (state.mobileMenuOpen) return { action: 'close-overlay', target: 'mobileMenu' };
  if (state.settingsModalOpen) return { action: 'close-overlay', target: 'settings' };
  if (state.backupModalOpen) return { action: 'close-overlay', target: 'backup' };
  if (state.geminiVaultOpen) return { action: 'close-overlay', target: 'geminiVault' };
  if (state.themePopoverOpen) return { action: 'close-overlay', target: 'themePopover' };
  if (state.pomodoroOverlayOpen) return { action: 'close-overlay', target: 'pomodoroOverlay' };
  if (state.aiDrawerOpen) return { action: 'close-overlay', target: 'aiDrawer' };
  if (state.sectionFocusMode) return { action: 'exit-focus' };

  if (state.sectionHistory.length > 0) {
    const remainingHistory = state.sectionHistory.slice(0, -1);
    const nextSection = state.sectionHistory[state.sectionHistory.length - 1];
    return { action: 'navigate-back', nextSection, remainingHistory };
  }

  if (state.activeSection !== 'brief') {
    return { action: 'navigate-home', nextSection: 'brief' };
  }

  if (state.doubleBackToExit && state.nowMs - state.lastRootBackPressMs > 2000) {
    return { action: 'prompt-exit-confirm' };
  }

  return { action: 'exit-app' };
}

export function resolveAndroidStatusBarConfig(themeId: ThemeCatalogId): AndroidStatusBarConfig {
  const meta = THEME_CATALOG.find((t) => t.id === themeId) || THEME_CATALOG[1];
  const isDark = meta.polarity === 'dark';
  return {
    backgroundColor: meta.surfaceHex,
    style: isDark ? 'DARK' : 'LIGHT',
    themeColorMeta: meta.appHex,
  };
}

export function detectAndroidRuntimeMode(params: {
  isCapacitorNative: boolean;
  platform: string;
  userAgent: string;
  isStandalone: boolean;
}): AndroidRuntimeMode {
  if (params.isCapacitorNative && params.platform === 'android') {
    return 'native-android';
  }
  const isAndroidUA = /android/i.test(params.userAgent || '');
  if (isAndroidUA && params.isStandalone) {
    return 'android-pwa';
  }
  if (isAndroidUA) {
    return 'android-browser';
  }
  return 'desktop-web';
}

export function parseDeepLinkSection(rawUrl: string): WorkspaceSection | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  try {
    const trimmed = rawUrl.trim();
    if (trimmed.startsWith('beliver://')) {
      const target = trimmed.slice('beliver://'.length).split(/[/?#]/)[0].toLowerCase();
      if (VALID_SECTIONS.includes(target as WorkspaceSection)) {
        return target as WorkspaceSection;
      }
      if (target === 'studio') return 'practice';
      if (target === 'home') return 'brief';
    }
    const parsed = new URL(trimmed);
    const param = (parsed.searchParams.get('section') || '').toLowerCase();
    if (VALID_SECTIONS.includes(param as WorkspaceSection)) {
      return param as WorkspaceSection;
    }
    return null;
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

export function getCurrentAndroidRuntimeMode(): AndroidRuntimeMode {
  const isNative = Capacitor.isNativePlatform();
  const platform = Capacitor.getPlatform();
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const isStandalone =
    typeof window !== 'undefined' &&
    (window.matchMedia?.('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true);

  return detectAndroidRuntimeMode({
    isCapacitorNative: isNative,
    platform,
    userAgent: ua,
    isStandalone,
  });
}

export function loadAndroidPrefs(): AndroidDevicePreferences {
  if (typeof window === 'undefined') return DEFAULT_ANDROID_PREFS;
  try {
    const raw = window.localStorage.getItem(ANDROID_PREFS_STORAGE_KEY);
    if (!raw) return DEFAULT_ANDROID_PREFS;
    const parsed = JSON.parse(raw) as Partial<AndroidDevicePreferences>;
    return {
      hapticsEnabled:
        typeof parsed.hapticsEnabled === 'boolean'
          ? parsed.hapticsEnabled
          : DEFAULT_ANDROID_PREFS.hapticsEnabled,
      statusBarSyncEnabled:
        typeof parsed.statusBarSyncEnabled === 'boolean'
          ? parsed.statusBarSyncEnabled
          : DEFAULT_ANDROID_PREFS.statusBarSyncEnabled,
      doubleBackToExit:
        typeof parsed.doubleBackToExit === 'boolean'
          ? parsed.doubleBackToExit
          : DEFAULT_ANDROID_PREFS.doubleBackToExit,
      studyNotificationsEnabled:
        typeof parsed.studyNotificationsEnabled === 'boolean'
          ? parsed.studyNotificationsEnabled
          : DEFAULT_ANDROID_PREFS.studyNotificationsEnabled,
    };
  } catch {
    return DEFAULT_ANDROID_PREFS;
  }
}

export function saveAndroidPrefs(prefs: AndroidDevicePreferences): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ANDROID_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors
  }
}

export async function triggerNativeHaptic(
  kind: 'light' | 'medium' | 'selection' | 'success' | 'warning' = 'light',
  enabled = true
): Promise<void> {
  if (!enabled) return;
  try {
    if (isNativeAndroid()) {
      if (kind === 'selection') {
        await Haptics.selectionChanged();
      } else if (kind === 'success') {
        await Haptics.notification({ type: NotificationType.Success });
      } else if (kind === 'warning') {
        await Haptics.notification({ type: NotificationType.Warning });
      } else if (kind === 'medium') {
        await Haptics.impact({ style: ImpactStyle.Medium });
      } else {
        await Haptics.impact({ style: ImpactStyle.Light });
      }
      return;
    }
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      const duration = kind === 'medium' || kind === 'success' ? 18 : kind === 'warning' ? 28 : 10;
      navigator.vibrate(duration);
    }
  } catch {
    // Non-fatal on unsupported browsers
  }
}

export async function syncAndroidStatusBar(
  themeId: ThemeCatalogId,
  enabled = true
): Promise<void> {
  if (!enabled) return;
  const cfg = resolveAndroidStatusBarConfig(themeId);
  if (typeof document !== 'undefined') {
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', cfg.themeColorMeta);
    }
  }
  if (!isNativeAndroid()) return;
  try {
    await StatusBar.setOverlaysWebView({ overlay: false });
    await StatusBar.setBackgroundColor({ color: cfg.backgroundColor });
    await StatusBar.setStyle({
      style: cfg.style === 'DARK' ? Style.Dark : Style.Light,
    });
  } catch {
    // Ignore if plugin unavailable
  }
}

export async function hideNativeSplashScreen(): Promise<void> {
  if (!isNativeAndroid()) return;
  try {
    await SplashScreen.hide({ fadeOutDuration: 260 });
  } catch {
    // Ignore outside native shell
  }
}

export async function fireNativeStudyNotification(
  title: string,
  body: string,
  enabled = true
): Promise<void> {
  if (!enabled || !isNativeAndroid()) return;
  try {
    const perm = await LocalNotifications.checkPermissions();
    if (perm.display !== 'granted') {
      const requested = await LocalNotifications.requestPermissions();
      if (requested.display !== 'granted') return;
    }
    await LocalNotifications.schedule({
      notifications: [
        {
          id: Math.floor(Date.now() % 100000),
          title,
          body,
          schedule: { at: new Date(Date.now() + 250) },
          smallIcon: 'ic_stat_beliver',
          iconColor: '#10B981',
        },
      ],
    });
  } catch {
    // Non-fatal fallback: in-app alarm banner already handles visibility
  }
}

export async function shareOrDownloadFileNative(params: {
  filename: string;
  content: string;
  mimeType: string;
  title: string;
}): Promise<'shared' | 'downloaded'> {
  if (isNativeAndroid()) {
    try {
      const written = await Filesystem.writeFile({
        path: params.filename,
        data: params.content,
        directory: Directory.Cache,
        encoding: Encoding.UTF8,
      });
      await Share.share({
        title: params.title,
        text: params.title,
        url: written.uri,
        dialogTitle: params.title,
      });
      return 'shared';
    } catch {
      // Fallback to browser download below
    }
  }

  const blob = new Blob([params.content], { type: params.mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = params.filename;
  a.click();
  URL.revokeObjectURL(url);
  return 'downloaded';
}

export function subscribeAndroidHardwareBack(
  onBack: () => void,
  onDeepLink?: (section: WorkspaceSection) => void
): () => void {
  if (!isNativeAndroid()) {
    return () => {};
  }
  const handles: Array<{ remove: () => Promise<void> }> = [];
  void CapApp.addListener('backButton', () => {
    onBack();
  }).then((h) => handles.push(h));

  if (onDeepLink) {
    void CapApp.addListener('appUrlOpen', ({ url }) => {
      const section = parseDeepLinkSection(url);
      if (section) onDeepLink(section);
    }).then((h) => handles.push(h));
  }

  return () => {
    for (const h of handles) {
      void h.remove().catch(() => {});
    }
  };
}

export async function exitAndroidApp(): Promise<void> {
  if (!isNativeAndroid()) return;
  try {
    await CapApp.exitApp();
  } catch {
    // Ignore outside native shell
  }
}
