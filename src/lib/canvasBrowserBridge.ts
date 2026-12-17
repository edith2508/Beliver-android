import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { isNativeAndroid } from './androidBridge';
import { isSafeHttpUrl } from './canvasBrowserEngine';

export interface NativeBrowserStateEvent {
  tabId: string;
  url: string;
  title: string;
  canGoBack: boolean;
  canGoForward: boolean;
  loading: boolean;
  progress: number;
  isSecure: boolean;
  desktopMode: boolean;
  adBlockEnabled?: boolean;
  privateDnsProvider?: string;
  blockedCount?: number;
  error?: string;
}

export interface NativeBrowserDownloadEvent {
  tabId: string;
  url: string;
  filename: string;
  mimeType?: string;
  contentLength?: number;
  started: boolean;
}

export interface NativeBrowserNewTabEvent {
  tabId: string;
  url: string;
}

export interface NativeBrowserContextLinkEvent {
  tabId: string;
  url: string;
}

export interface NativeBrowserFindResultEvent {
  tabId: string;
  activeMatchOrdinal: number;
  numberOfMatches: number;
  isDoneCounting: boolean;
}

export interface ExtractedWebPagePayload {
  ok: boolean;
  title?: string;
  url?: string;
  paragraphs?: string[];
}

export interface NativeSlotOccluder {
  x: number;
  y: number;
  width: number;
  height: number;
  radius?: number;
}

export interface NativeDeviceMemoryInfo {
  totalRamGb: number;
  availRamGb: number;
  totalMemBytes: number;
  availMemBytes: number;
  lowMemory: boolean;
  pressureLevel: 0 | 1 | 2 | 3;
}

export interface NativeMemoryPressureEvent {
  level: number;
  pressureLevel: 0 | 1 | 2 | 3;
  lowMemory: boolean;
  availRamGb?: number;
  totalRamGb?: number;
  reason?: string;
}

interface BeliverBrowserPluginInterface {
  syncSlot(options: {
    tabId: string;
    url?: string;
    x: number;
    y: number;
    width: number;
    height: number;
    viewportWidth?: number;
    viewportHeight?: number;
    visible: boolean;
    zIndex?: number;
    textZoom?: number;
    desktopMode?: boolean;
    cornerRadius?: number;
    occluders?: NativeSlotOccluder[];
  }): Promise<void>;
  loadUrl(options: { tabId: string; url: string }): Promise<void>;
  goBack(options: { tabId: string }): Promise<{ stepped: boolean }>;
  goForward(options: { tabId: string }): Promise<{ stepped: boolean }>;
  reload(options: { tabId: string }): Promise<void>;
  retryGoogleSignIn(options: { tabId: string; url?: string }): Promise<{ profile: number }>;
  stopLoading(options: { tabId: string }): Promise<void>;
  setDesktopMode(options: { tabId: string; enabled: boolean }): Promise<void>;
  setAdBlockEnabled(options: { enabled: boolean }): Promise<void>;
  setShieldConfig(options: {
    enabled: boolean;
    mode: string;
    categories: {
      ads: boolean;
      trackers: boolean;
      popups: boolean;
      cookieBanners: boolean;
      distractions: boolean;
    };
    allowlistedHosts: string[];
    customBlockedHosts: string[];
  }): Promise<void>;
  setPrivateDnsConfig(options: {
    provider: string;
    dohUrl: string;
    hostname: string;
  }): Promise<{ provider: string; dohUrl: string; hostname: string }>;
  testPrivateDnsConnection(options: {
    provider: string;
    dohUrl: string;
    hostname: string;
  }): Promise<{
    ok: boolean;
    provider?: string;
    hostname?: string;
    dohUrl?: string;
    latencyMs?: number;
    resolvedIp?: string;
    adTestBlocked?: boolean;
    error?: string;
  }>;
  extractPageContent(options: { tabId: string }): Promise<ExtractedWebPagePayload>;
  clearAllHistory(): Promise<void>;
  clearCookiesAndData(): Promise<void>;
  findInPage(options: { tabId: string; query: string }): Promise<void>;
  findNext(options: { tabId: string; forward: boolean }): Promise<void>;
  hideTab(options: { tabId: string }): Promise<void>;
  hideByPrefix(options: { prefix: string }): Promise<void>;
  closeTab(options: { tabId: string }): Promise<void>;
  closeByPrefix(options: { prefix: string }): Promise<void>;
  hideAll(): Promise<void>;
  trimMemory(options: {
    keepTabIds: string[];
    protectedTabIds?: string[];
    maxLive: number;
  }): Promise<{ evicted: number }>;
  getDeviceMemoryInfo(): Promise<NativeDeviceMemoryInfo>;
  handleHardwareBack(): Promise<{ handled: boolean }>;
  openCustomTab(options: { url: string }): Promise<void>;
  openExternalBrowser(options: { url: string }): Promise<void>;
  addListener(
    eventName: 'browserState',
    listenerFunc: (event: NativeBrowserStateEvent) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'browserDownload',
    listenerFunc: (event: NativeBrowserDownloadEvent) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'browserNewTab',
    listenerFunc: (event: NativeBrowserNewTabEvent) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'browserContextLink',
    listenerFunc: (event: NativeBrowserContextLinkEvent) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'memoryPressure',
    listenerFunc: (event: NativeMemoryPressureEvent) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'browserResumed',
    listenerFunc: () => void
  ): Promise<PluginListenerHandle>;
}

const BeliverBrowser = registerPlugin<BeliverBrowserPluginInterface>('BeliverBrowser');

export function isNativeBrowserAvailable(): boolean {
  return isNativeAndroid();
}

export function syncNativeBrowserSlot(options: {
  tabId: string;
  url?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  viewportWidth?: number;
  viewportHeight?: number;
  visible: boolean;
  zIndex?: number;
  textZoom?: number;
  desktopMode?: boolean;
  cornerRadius?: number;
  occluders?: NativeSlotOccluder[];
}): void {
  if (!isNativeBrowserAvailable()) return;
  const safeUrl = options.url && isSafeHttpUrl(options.url) ? options.url : undefined;
  void BeliverBrowser.syncSlot({
    ...options,
    url: safeUrl,
  }).catch(() => {
    // Ignore transient native bridge errors during rapid resize
  });
}

export async function nativeBrowserLoadUrl(tabId: string, url: string): Promise<boolean> {
  if (!isNativeBrowserAvailable() || !isSafeHttpUrl(url)) return false;
  try {
    await BeliverBrowser.loadUrl({ tabId, url });
    return true;
  } catch {
    return false;
  }
}

export async function nativeBrowserGoBack(tabId: string): Promise<boolean> {
  if (!isNativeBrowserAvailable()) return false;
  try {
    const res = await BeliverBrowser.goBack({ tabId });
    return Boolean(res?.stepped);
  } catch {
    return false;
  }
}

export async function nativeBrowserGoForward(tabId: string): Promise<boolean> {
  if (!isNativeBrowserAvailable()) return false;
  try {
    const res = await BeliverBrowser.goForward({ tabId });
    return Boolean(res?.stepped);
  } catch {
    return false;
  }
}

export function nativeBrowserReload(tabId: string): void {
  if (!isNativeBrowserAvailable()) return;
  void BeliverBrowser.reload({ tabId }).catch(() => {});
}

export async function nativeBrowserRetryGoogleSignIn(
  tabId: string,
  url?: string
): Promise<number | null> {
  if (!isNativeBrowserAvailable()) return null;
  try {
    const safeUrl = url && isSafeHttpUrl(url) ? url : undefined;
    const res = await BeliverBrowser.retryGoogleSignIn({ tabId, url: safeUrl });
    return typeof res?.profile === 'number' ? res.profile : 0;
  } catch {
    return null;
  }
}

export function nativeBrowserStop(tabId: string): void {
  if (!isNativeBrowserAvailable()) return;
  void BeliverBrowser.stopLoading({ tabId }).catch(() => {});
}

export function nativeBrowserSetDesktopMode(tabId: string, enabled: boolean): void {
  if (!isNativeBrowserAvailable()) return;
  void BeliverBrowser.setDesktopMode({ tabId, enabled }).catch(() => {});
}

export function nativeBrowserSetAdBlock(enabled: boolean): void {
  if (!isNativeBrowserAvailable()) return;
  void BeliverBrowser.setAdBlockEnabled({ enabled }).catch(() => {});
}

export function nativeBrowserSetShieldConfig(options: {
  enabled: boolean;
  mode: string;
  categories: {
    ads: boolean;
    trackers: boolean;
    popups: boolean;
    cookieBanners: boolean;
    distractions: boolean;
  };
  allowlistedHosts: string[];
  customBlockedHosts: string[];
}): void {
  if (!isNativeBrowserAvailable()) return;
  void BeliverBrowser.setShieldConfig(options).catch(() => {
    void BeliverBrowser.setAdBlockEnabled({ enabled: options.enabled }).catch(() => {});
  });
}

export function nativeBrowserSetPrivateDns(options: {
  provider: string;
  dohUrl: string;
  hostname: string;
}): void {
  if (!isNativeBrowserAvailable()) return;
  void BeliverBrowser.setPrivateDnsConfig({
    provider: options.provider || 'off',
    dohUrl: options.dohUrl || '',
    hostname: options.hostname || '',
  }).catch(() => {});
}

export async function nativeBrowserTestPrivateDns(options: {
  provider: string;
  dohUrl: string;
  hostname: string;
}): Promise<{
  ok: boolean;
  latencyMs: number;
  resolvedIp?: string;
  adTestBlocked?: boolean;
  error?: string;
}> {
  if (!isNativeBrowserAvailable()) {
    return { ok: false, latencyMs: 0, error: 'Native Android bridge unavailable' };
  }
  try {
    const res = await BeliverBrowser.testPrivateDnsConnection(options);
    return {
      ok: Boolean(res?.ok),
      latencyMs: typeof res?.latencyMs === 'number' ? res.latencyMs : 0,
      resolvedIp: typeof res?.resolvedIp === 'string' ? res.resolvedIp : undefined,
      adTestBlocked: typeof res?.adTestBlocked === 'boolean' ? res.adTestBlocked : undefined,
      error: typeof res?.error === 'string' ? res.error : undefined,
    };
  } catch {
    return { ok: false, latencyMs: 0, error: 'Private DNS connection test failed' };
  }
}

export async function nativeBrowserExtractPage(
  tabId: string
): Promise<ExtractedWebPagePayload> {
  if (!isNativeBrowserAvailable()) return { ok: false };
  try {
    return await BeliverBrowser.extractPageContent({ tabId });
  } catch {
    return { ok: false };
  }
}

export function nativeBrowserClearHistory(): void {
  if (!isNativeBrowserAvailable()) return;
  void BeliverBrowser.clearAllHistory().catch(() => {});
}

export async function nativeBrowserClearCookiesAndData(): Promise<boolean> {
  if (!isNativeBrowserAvailable()) return false;
  try {
    await BeliverBrowser.clearCookiesAndData();
    return true;
  } catch {
    return false;
  }
}

export function nativeBrowserFindInPage(tabId: string, query: string): void {
  if (!isNativeBrowserAvailable()) return;
  void BeliverBrowser.findInPage({ tabId, query }).catch(() => {});
}

export function nativeBrowserFindNext(tabId: string, forward: boolean): void {
  if (!isNativeBrowserAvailable()) return;
  void BeliverBrowser.findNext({ tabId, forward }).catch(() => {});
}

export function nativeBrowserHideTab(tabId: string): void {
  if (!isNativeBrowserAvailable()) return;
  void BeliverBrowser.hideTab({ tabId }).catch(() => {});
}

export function nativeBrowserHideByPrefix(prefix: string): void {
  if (!isNativeBrowserAvailable() || !prefix) return;
  void BeliverBrowser.hideByPrefix({ prefix }).catch(() => {});
}

export function nativeBrowserCloseTab(tabId: string): void {
  if (!isNativeBrowserAvailable()) return;
  void BeliverBrowser.closeTab({ tabId }).catch(() => {});
}

export function nativeBrowserCloseByPrefix(prefix: string): void {
  if (!isNativeBrowserAvailable() || !prefix) return;
  void BeliverBrowser.closeByPrefix({ prefix }).catch(() => {});
}

export function nativeBrowserHideAll(): void {
  if (!isNativeBrowserAvailable()) return;
  void BeliverBrowser.hideAll().catch(() => {});
}

export function nativeBrowserTrimMemory(
  keepTabIds: string[],
  maxLive: number,
  protectedTabIds?: string[]
): void {
  if (!isNativeBrowserAvailable()) return;
  const safeMax = Math.max(1, Math.min(6, Math.round(maxLive || 3)));
  void BeliverBrowser.trimMemory({
    keepTabIds: Array.isArray(keepTabIds) ? keepTabIds : [],
    protectedTabIds: Array.isArray(protectedTabIds) ? protectedTabIds : [],
    maxLive: safeMax,
  }).catch(() => {});
}

export async function nativeBrowserGetDeviceMemoryInfo(): Promise<NativeDeviceMemoryInfo | null> {
  if (!isNativeBrowserAvailable()) return null;
  try {
    const info = await BeliverBrowser.getDeviceMemoryInfo();
    if (!info || typeof info.totalRamGb !== 'number') return null;
    return info;
  } catch {
    return null;
  }
}

export function subscribeNativeMemoryPressure(
  listener: (event: NativeMemoryPressureEvent) => void
): () => void {
  if (!isNativeBrowserAvailable()) return () => {};
  let handle: PluginListenerHandle | null = null;
  let disposed = false;

  void BeliverBrowser.addListener('memoryPressure', listener).then((h) => {
    if (disposed) {
      void h.remove();
    } else {
      handle = h;
    }
  });

  const onWindowTrim = (ev: Event) => {
    const detail = (ev as CustomEvent<{ level?: string }>).detail;
    const isCritical = detail?.level === 'critical';
    listener({
      level: isCritical ? 80 : 15,
      pressureLevel: isCritical ? 3 : 2,
      lowMemory: isCritical,
      reason: isCritical ? 'android_trim_critical' : 'android_trim_moderate',
    });
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('beliver-memory-pressure', onWindowTrim);
  }

  return () => {
    disposed = true;
    if (typeof window !== 'undefined') {
      window.removeEventListener('beliver-memory-pressure', onWindowTrim);
    }
    if (handle) {
      void handle.remove();
      handle = null;
    }
  };
}

export async function handleNativeBrowserHardwareBack(): Promise<boolean> {
  if (!isNativeBrowserAvailable()) return false;
  try {
    const res = await BeliverBrowser.handleHardwareBack();
    return Boolean(res?.handled);
  } catch {
    return false;
  }
}

export async function openInAndroidCustomTab(url: string): Promise<boolean> {
  if (!isNativeBrowserAvailable() || !isSafeHttpUrl(url)) return false;
  try {
    await BeliverBrowser.openCustomTab({ url });
    return true;
  } catch {
    return openInExternalAndroidBrowser(url);
  }
}

export async function openInExternalAndroidBrowser(url: string): Promise<boolean> {
  if (!isNativeBrowserAvailable() || !isSafeHttpUrl(url)) return false;
  try {
    await BeliverBrowser.openExternalBrowser({ url });
    return true;
  } catch {
    return false;
  }
}

export function subscribeNativeBrowserState(
  listener: (event: NativeBrowserStateEvent) => void
): () => void {
  if (!isNativeBrowserAvailable()) return () => {};
  let handle: PluginListenerHandle | null = null;
  let disposed = false;

  void BeliverBrowser.addListener('browserState', listener).then((h) => {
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

export function subscribeNativeBrowserDownload(
  listener: (event: NativeBrowserDownloadEvent) => void
): () => void {
  if (!isNativeBrowserAvailable()) return () => {};
  let handle: PluginListenerHandle | null = null;
  let disposed = false;

  void BeliverBrowser.addListener('browserDownload', listener).then((h) => {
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

export function subscribeNativeBrowserNewTab(
  listener: (event: NativeBrowserNewTabEvent) => void
): () => void {
  if (!isNativeBrowserAvailable()) return () => {};
  let handle: PluginListenerHandle | null = null;
  let disposed = false;

  void BeliverBrowser.addListener('browserNewTab', listener).then((h) => {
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

export function subscribeNativeBrowserContextLink(
  listener: (event: NativeBrowserContextLinkEvent) => void
): () => void {
  if (!isNativeBrowserAvailable()) return () => {};
  let handle: PluginListenerHandle | null = null;
  let disposed = false;

  void BeliverBrowser.addListener('browserContextLink', listener).then((h) => {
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

export function subscribeNativeBrowserResumed(listener: () => void): () => void {
  if (!isNativeBrowserAvailable()) return () => {};
  let handle: PluginListenerHandle | null = null;
  let disposed = false;

  void BeliverBrowser.addListener('browserResumed', listener).then((h) => {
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

export function subscribeNativeBrowserFindResult(
  listener: (event: NativeBrowserFindResultEvent) => void
): () => void {
  if (!isNativeBrowserAvailable()) return () => {};
  let handle: PluginListenerHandle | null = null;
  let disposed = false;

  void (
    BeliverBrowser as unknown as {
      addListener: (
        eventName: string,
        cb: (ev: NativeBrowserFindResultEvent) => void
      ) => Promise<PluginListenerHandle>;
    }
  )
    .addListener('browserFindResult', listener)
    .then((h) => {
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

