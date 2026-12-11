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
  trimMemory(options: { keepTabIds: string[]; maxLive: number }): Promise<{ evicted: number }>;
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

export function nativeBrowserTrimMemory(keepTabIds: string[], maxLive: number): void {
  if (!isNativeBrowserAvailable()) return;
  const safeMax = Math.max(1, Math.min(4, Math.round(maxLive || 2)));
  void BeliverBrowser.trimMemory({
    keepTabIds: Array.isArray(keepTabIds) ? keepTabIds : [],
    maxLive: safeMax,
  }).catch(() => {});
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

