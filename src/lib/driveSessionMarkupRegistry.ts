/**
 * Temporary in-memory per-page markup registry for Canvas Study's Drive Viewer.
 *
 * Lifecycle guarantee:
 * - Markup (strokes, pins, and per-page undo/redo history) is scoped strictly to
 *   `tabId` and `page` (1-indexed).
 * - Stored ONLY in volatile runtime memory (never written to localStorage / IndexedDB).
 * - Automatically cleared when the Drive tab is closed in Canvas Study or switched
 *   to a different Drive document URL.
 */

import type { DriveMarkupPin, DriveMarkupStroke } from './driveViewerEngine';

export interface DrivePageMarkupSnapshot {
  strokes: DriveMarkupStroke[];
  pins: DriveMarkupPin[];
}

export interface DrivePageMarkupBucket extends DrivePageMarkupSnapshot {
  undoStack: DrivePageMarkupSnapshot[];
  redoStack: DrivePageMarkupSnapshot[];
}

export interface DriveTabMarkupSession {
  pages: Record<number, DrivePageMarkupBucket>;
  updatedAt: number;
}

export interface DriveMarkedPageSummary {
  page: number;
  strokeCount: number;
  pinCount: number;
}

const MAX_UNDO_PER_PAGE = 40;
const EMPTY_BUCKET: DrivePageMarkupBucket = Object.freeze({
  strokes: [],
  pins: [],
  undoStack: [],
  redoStack: [],
}) as DrivePageMarkupBucket;

const sessionRegistry = new Map<string, DriveTabMarkupSession>();
const tabListeners = new Map<string, Set<() => void>>();

function normalizePage(page: number): number {
  if (!Number.isFinite(page)) return 1;
  return Math.max(1, Math.floor(page));
}

function cloneSnapshot(snap: DrivePageMarkupSnapshot): DrivePageMarkupSnapshot {
  return {
    strokes: snap.strokes.slice(),
    pins: snap.pins.slice(),
  };
}

function emitTabChange(tabId: string): void {
  const listeners = tabListeners.get(tabId);
  if (!listeners || listeners.size === 0) return;
  for (const fn of listeners) {
    try {
      fn();
    } catch {
      // Ignore subscriber errors
    }
  }
}

export function subscribeDriveSessionMarkup(tabId: string, listener: () => void): () => void {
  if (!tabId) return () => {};
  let set = tabListeners.get(tabId);
  if (!set) {
    set = new Set();
    tabListeners.set(tabId, set);
  }
  set.add(listener);
  return () => {
    const current = tabListeners.get(tabId);
    if (!current) return;
    current.delete(listener);
    if (current.size === 0) {
      tabListeners.delete(tabId);
    }
  };
}

export function getDriveTabPageMarkup(tabId: string, page: number): DrivePageMarkupBucket {
  if (!tabId) return EMPTY_BUCKET;
  const session = sessionRegistry.get(tabId);
  if (!session) return EMPTY_BUCKET;
  const bucket = session.pages[normalizePage(page)];
  return bucket || EMPTY_BUCKET;
}

export function mutateDriveTabPageMarkup(
  tabId: string,
  page: number,
  updater: (prev: DrivePageMarkupSnapshot) => DrivePageMarkupSnapshot,
  recordUndo = true
): DrivePageMarkupBucket {
  if (!tabId) return EMPTY_BUCKET;
  const p = normalizePage(page);
  let session = sessionRegistry.get(tabId);
  if (!session) {
    session = { pages: {}, updatedAt: Date.now() };
    sessionRegistry.set(tabId, session);
  }

  const prevBucket = session.pages[p] || EMPTY_BUCKET;
  const prevSnap: DrivePageMarkupSnapshot = {
    strokes: prevBucket.strokes,
    pins: prevBucket.pins,
  };
  const nextSnap = updater(prevSnap);

  const normalizedStrokes = nextSnap.strokes.map((s) =>
    s.page === p ? s : { ...s, page: p }
  );
  const normalizedPins = nextSnap.pins.map((pin) =>
    pin.page === p ? pin : { ...pin, page: p }
  );

  const nextBucket: DrivePageMarkupBucket = {
    strokes: normalizedStrokes,
    pins: normalizedPins,
    undoStack: recordUndo
      ? [...prevBucket.undoStack.slice(-(MAX_UNDO_PER_PAGE - 1)), cloneSnapshot(prevSnap)]
      : prevBucket.undoStack,
    redoStack: recordUndo ? [] : prevBucket.redoStack,
  };

  session.pages[p] = nextBucket;
  session.updatedAt = Date.now();
  emitTabChange(tabId);
  return nextBucket;
}

export function undoDriveTabPageMarkup(tabId: string, page: number): boolean {
  if (!tabId) return false;
  const p = normalizePage(page);
  const session = sessionRegistry.get(tabId);
  if (!session) return false;
  const bucket = session.pages[p];
  if (!bucket) return false;

  if (bucket.undoStack.length > 0) {
    const previous = bucket.undoStack[bucket.undoStack.length - 1];
    session.pages[p] = {
      strokes: previous.strokes.slice(),
      pins: previous.pins.slice(),
      undoStack: bucket.undoStack.slice(0, -1),
      redoStack: [
        ...bucket.redoStack.slice(-(MAX_UNDO_PER_PAGE - 1)),
        cloneSnapshot({ strokes: bucket.strokes, pins: bucket.pins }),
      ],
    };
    session.updatedAt = Date.now();
    emitTabChange(tabId);
    return true;
  }

  // Fallback: remove latest stroke/pin on this page if undo stack was empty
  if (bucket.strokes.length > 0 || bucket.pins.length > 0) {
    session.pages[p] = {
      strokes: bucket.strokes.length > 0 ? bucket.strokes.slice(0, -1) : bucket.strokes,
      pins: bucket.strokes.length > 0 ? bucket.pins : bucket.pins.slice(0, -1),
      undoStack: bucket.undoStack,
      redoStack: [
        ...bucket.redoStack.slice(-(MAX_UNDO_PER_PAGE - 1)),
        cloneSnapshot({ strokes: bucket.strokes, pins: bucket.pins }),
      ],
    };
    session.updatedAt = Date.now();
    emitTabChange(tabId);
    return true;
  }

  return false;
}

export function redoDriveTabPageMarkup(tabId: string, page: number): boolean {
  if (!tabId) return false;
  const p = normalizePage(page);
  const session = sessionRegistry.get(tabId);
  if (!session) return false;
  const bucket = session.pages[p];
  if (!bucket || bucket.redoStack.length === 0) return false;

  const restored = bucket.redoStack[bucket.redoStack.length - 1];
  session.pages[p] = {
    strokes: restored.strokes.slice(),
    pins: restored.pins.slice(),
    undoStack: [
      ...bucket.undoStack.slice(-(MAX_UNDO_PER_PAGE - 1)),
      cloneSnapshot({ strokes: bucket.strokes, pins: bucket.pins }),
    ],
    redoStack: bucket.redoStack.slice(0, -1),
  };
  session.updatedAt = Date.now();
  emitTabChange(tabId);
  return true;
}

export function clearDriveTabPageMarkup(tabId: string, page: number): boolean {
  if (!tabId) return false;
  const p = normalizePage(page);
  const bucket = getDriveTabPageMarkup(tabId, p);
  if (bucket.strokes.length === 0 && bucket.pins.length === 0) return false;
  mutateDriveTabPageMarkup(tabId, p, () => ({ strokes: [], pins: [] }), true);
  return true;
}

export function clearDriveTabAllMarkup(tabId: string): boolean {
  if (!tabId) return false;
  const existed = sessionRegistry.delete(tabId);
  if (existed) {
    emitTabChange(tabId);
  }
  return existed;
}

export function pruneDriveSessionMarkupToTabs(activeTabIds: ReadonlySet<string>): number {
  let pruned = 0;
  for (const tabId of Array.from(sessionRegistry.keys())) {
    if (!activeTabIds.has(tabId)) {
      sessionRegistry.delete(tabId);
      emitTabChange(tabId);
      pruned += 1;
    }
  }
  return pruned;
}

export function getDriveTabMarkedPages(tabId: string): DriveMarkedPageSummary[] {
  if (!tabId) return [];
  const session = sessionRegistry.get(tabId);
  if (!session) return [];
  const summaries: DriveMarkedPageSummary[] = [];
  for (const [pageKey, bucket] of Object.entries(session.pages)) {
    const pageNum = Number(pageKey);
    if (!Number.isFinite(pageNum) || pageNum < 1) continue;
    const strokeCount = bucket.strokes.length;
    const pinCount = bucket.pins.length;
    if (strokeCount > 0 || pinCount > 0) {
      summaries.push({ page: pageNum, strokeCount, pinCount });
    }
  }
  summaries.sort((a, b) => a.page - b.page);
  return summaries;
}

export function getDriveTabAllPins(tabId: string): DriveMarkupPin[] {
  if (!tabId) return [];
  const session = sessionRegistry.get(tabId);
  if (!session) return [];
  const allPins: DriveMarkupPin[] = [];
  const pageNums = Object.keys(session.pages)
    .map(Number)
    .filter((n) => Number.isFinite(n))
    .sort((a, b) => a - b);
  for (const pageNum of pageNums) {
    const bucket = session.pages[pageNum];
    if (bucket?.pins?.length) {
      allPins.push(...bucket.pins);
    }
  }
  return allPins;
}

export function getDriveTabTotalMarkupCounts(tabId: string): {
  totalStrokes: number;
  totalPins: number;
  markedPageCount: number;
} {
  const summaries = getDriveTabMarkedPages(tabId);
  let totalStrokes = 0;
  let totalPins = 0;
  for (const item of summaries) {
    totalStrokes += item.strokeCount;
    totalPins += item.pinCount;
  }
  return {
    totalStrokes,
    totalPins,
    markedPageCount: summaries.length,
  };
}

export function hasDriveTabSessionMarkup(tabId: string): boolean {
  return sessionRegistry.has(tabId);
}

/** Test-only helper to inspect active tab IDs in the volatile registry */
export function getActiveDriveSessionMarkupTabIds(): string[] {
  return Array.from(sessionRegistry.keys());
}
