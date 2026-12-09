import type { InnerBrowserTab } from './canvasBrowserEngine';

type IncomingTabListener = (tabs: InnerBrowserTab[]) => void;

const listenersByCanvasTabId = new Map<string, Set<IncomingTabListener>>();
const pendingIncomingByCanvasTabId = new Map<string, InnerBrowserTab[]>();
const pendingSpawnByEntityId = new Map<string, InnerBrowserTab>();
const transferredOutInnerTabIds = new Set<string>();

/**
 * Mark an innerTabId as transferred to another Browser window so the source
 * window's unmount cleanup will NEVER destroy its live native WebView.
 */
export function markInnerTabTransferred(innerTabId: string): void {
  transferredOutInnerTabIds.add(innerTabId);
}

export function consumeInnerTabTransferredFlag(innerTabId: string): boolean {
  if (!transferredOutInnerTabIds.has(innerTabId)) return false;
  transferredOutInnerTabIds.delete(innerTabId);
  return true;
}

/**
 * Deliver a moved InnerBrowserTab into an already-open Browser Canvas window.
 * If the destination window is currently backgrounded/unmounted, the tab is
 * safely queued and delivered the moment that window mounts.
 */
export function dispatchMoveTabToBrowserWindow(
  targetCanvasTabId: string,
  tab: InnerBrowserTab
): void {
  markInnerTabTransferred(tab.id);
  const listeners = listenersByCanvasTabId.get(targetCanvasTabId);
  if (listeners && listeners.size > 0) {
    listeners.forEach((fn) => fn([tab]));
    return;
  }
  const queue = pendingIncomingByCanvasTabId.get(targetCanvasTabId) || [];
  queue.push(tab);
  pendingIncomingByCanvasTabId.set(targetCanvasTabId, queue);
}

export function subscribeBrowserWindowIncomingTabs(
  canvasTabId: string,
  handler: IncomingTabListener
): () => void {
  let set = listenersByCanvasTabId.get(canvasTabId);
  if (!set) {
    set = new Set<IncomingTabListener>();
    listenersByCanvasTabId.set(canvasTabId, set);
  }
  set.add(handler);

  // Immediately flush any tabs moved here while this window was backgrounded
  const queued = pendingIncomingByCanvasTabId.get(canvasTabId);
  if (queued && queued.length > 0) {
    pendingIncomingByCanvasTabId.delete(canvasTabId);
    handler(queued);
  }

  return () => {
    const cur = listenersByCanvasTabId.get(canvasTabId);
    if (!cur) return;
    cur.delete(handler);
    if (cur.size === 0) {
      listenersByCanvasTabId.delete(canvasTabId);
    }
  };
}

/**
 * Seed a brand-new Split Browser window with an exact transferred InnerBrowserTab
 * (preserving its stable ID, full navigation history, desktopMode, and zoom).
 */
export function queueSpawnedBrowserWindowTab(entityId: string, tab: InnerBrowserTab): void {
  markInnerTabTransferred(tab.id);
  pendingSpawnByEntityId.set(entityId, tab);
}

export function consumeSpawnedBrowserWindowTab(entityId?: string | null): InnerBrowserTab | null {
  if (!entityId) return null;
  const tab = pendingSpawnByEntityId.get(entityId) || null;
  if (tab) {
    pendingSpawnByEntityId.delete(entityId);
  }
  return tab;
}
