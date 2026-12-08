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
