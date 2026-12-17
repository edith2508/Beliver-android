export interface WebDriveSlotRegistration {
  el: HTMLElement;
  zIndex: number;
  opacity?: number;
  embedSrc: string;
  title: string;
  zoom: number;
  reloadNonce: number;
  showFallback: boolean;
  interactive: boolean;
  useNativeWebView?: boolean;
  nativeTabKey?: string;
  desktopMode?: boolean;
  filterCss?: string;
  onLoad?: () => void;
  onError?: () => void;
  onScrollPersist?: (scrollLeft: number, scrollTop: number) => void;
  initialScrollLeft?: number;
  initialScrollTop?: number;
}

export interface WebDriveController {
  getScrollContainer: () => HTMLDivElement | null;
  stepScrollPage: (direction: 'prev' | 'next') => void;
  setScrollPosition: (left: number, top: number) => void;
  setLiveTransform: (transform: { relScale: number; tx: number; ty: number } | null) => void;
}

type Listener = () => void;

const slots = new Map<string, WebDriveSlotRegistration>();
const controllers = new Map<string, WebDriveController>();
const slotListeners = new Set<Listener>();

export function registerWebDriveSlot(tabId: string, reg: WebDriveSlotRegistration | null) {
  if (reg) {
    slots.set(tabId, reg);
  } else {
    slots.delete(tabId);
  }
  slotListeners.forEach((fn) => fn());
}

export function getRegisteredWebDriveSlot(tabId: string): WebDriveSlotRegistration | null {
  return slots.get(tabId) || null;
}

export function subscribeWebDriveSlots(listener: Listener): () => void {
  slotListeners.add(listener);
  return () => {
    slotListeners.delete(listener);
  };
}

export function notifyWebDriveSlotsLayoutMoved() {
  slotListeners.forEach((fn) => fn());
}

export function registerWebDriveController(tabId: string, ctrl: WebDriveController | null) {
  if (ctrl) controllers.set(tabId, ctrl);
  else controllers.delete(tabId);
}

export function getWebDriveController(tabId: string): WebDriveController | null {
  return controllers.get(tabId) || null;
}

// Ref-counted native Android WebView overlay locks for menus, popovers, and hover trays.
// Unlike full-screen modal occlusion, these ONLY hide Android native WebViews (which render above
// Capacitor's HTML WebView) so Web iframes stay smoothly visible underneath high-z-index menus.
const nativeOverlayLocks = new Set<string>();
const nativeOverlayLockListeners = new Set<Listener>();

export function setNativeWebViewOverlayLock(lockId: string, locked: boolean): void {
  if (!lockId) return;
  const hadLock = nativeOverlayLocks.has(lockId);
  if (locked && !hadLock) {
    nativeOverlayLocks.add(lockId);
    nativeOverlayLockListeners.forEach((fn) => fn());
  } else if (!locked && hadLock) {
    nativeOverlayLocks.delete(lockId);
    nativeOverlayLockListeners.forEach((fn) => fn());
  }
}

export function hasActiveNativeWebViewOverlayLock(): boolean {
  return nativeOverlayLocks.size > 0;
}

export function getActiveNativeWebViewOverlayLocks(): string[] {
  return Array.from(nativeOverlayLocks);
}

export function subscribeNativeWebViewOverlayLocks(listener: Listener): () => void {
  nativeOverlayLockListeners.add(listener);
  return () => {
    nativeOverlayLockListeners.delete(listener);
  };
}

export function resetNativeWebViewOverlayLocks(): void {
  if (nativeOverlayLocks.size === 0) return;
  nativeOverlayLocks.clear();
  nativeOverlayLockListeners.forEach((fn) => fn());
}
