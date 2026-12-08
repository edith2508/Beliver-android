export type CoalescedTask = () => Promise<void> | void;

interface PendingEntry {
  timer: ReturnType<typeof setTimeout> | null;
  task: CoalescedTask;
}

/**
 * Keyed trailing-edge write coalescer for IndexedDB and expensive persistence operations.
 * Guarantees latest payload wins for a key, flushes cleanly on pagehide/visibilitychange,
 * and prevents overlapping transaction storms during typing/dragging/drawing.
 */
export class WriteCoalescer {
  private pending = new Map<string, PendingEntry>();
  private inFlight = new Set<Promise<void>>();

  schedule(key: string, delayMs: number, task: CoalescedTask): void {
    const existing = this.pending.get(key);
    if (existing?.timer) {
      clearTimeout(existing.timer);
    }

    if (delayMs <= 0) {
      this.pending.delete(key);
      void this.runTask(task);
      return;
    }

    const timer = setTimeout(() => {
      const current = this.pending.get(key);
      if (!current) return;
      this.pending.delete(key);
      void this.runTask(current.task);
    }, delayMs);

    this.pending.set(key, { timer, task });
  }

  cancel(key: string): void {
    const existing = this.pending.get(key);
    if (existing?.timer) {
      clearTimeout(existing.timer);
    }
    this.pending.delete(key);
  }

  async flush(key: string): Promise<void> {
    const existing = this.pending.get(key);
    if (!existing) return;
    if (existing.timer) clearTimeout(existing.timer);
    this.pending.delete(key);
    await this.runTask(existing.task);
  }

  async flushAll(): Promise<void> {
    const entries = Array.from(this.pending.entries());
    this.pending.clear();
    for (const [, entry] of entries) {
      if (entry.timer) clearTimeout(entry.timer);
    }
    await Promise.all([
      ...entries.map(([, entry]) => this.runTask(entry.task)),
      ...Array.from(this.inFlight),
    ]);
  }

  pendingCount(): number {
    return this.pending.size;
  }

  private runTask(task: CoalescedTask): Promise<void> {
    const p = Promise.resolve()
      .then(() => task())
      .catch((err) => {
        console.warn('Coalesced persistence task failed safely:', err);
      })
      .finally(() => {
        this.inFlight.delete(p);
      });
    this.inFlight.add(p);
    return p;
  }
}

export interface PdfRenderScaleParams {
  widthPx: number;
  heightPx: number;
  baseWidth: number;
  dpr?: number;
  maxPixels?: number;
  maxDpr?: number;
}

/**
 * Computes a safe PDF canvas render scale & pixel dimensions bounded by a strict VRAM budget
 * so multi-page or high-zoom PDFs never trigger Chromium GPU process OOM black-screen crashes.
 */
export function computeSafePdfRenderScale({
  widthPx,
  heightPx,
  baseWidth,
  dpr = 1,
  maxPixels = 3_200_000,
  maxDpr = 2,
}: PdfRenderScaleParams): {
  viewportScale: number;
  canvasWidth: number;
  canvasHeight: number;
  effectiveDpr: number;
} {
  const safeBaseW = Math.max(1, baseWidth);
  const safeCssW = Math.max(1, widthPx);
  const safeCssH = Math.max(1, heightPx);
  const cssScale = safeCssW / safeBaseW;
  const clampedDpr = Math.max(1, Math.min(Number.isFinite(dpr) ? dpr : 1, maxDpr));

  let effectiveDpr = clampedDpr;
  const targetArea = safeCssW * effectiveDpr * (safeCssH * effectiveDpr);
  if (targetArea > maxPixels && targetArea > 0) {
    effectiveDpr = Math.max(0.25, clampedDpr * Math.sqrt(maxPixels / targetArea));
  }

  const canvasWidth = Math.max(1, Math.floor(safeCssW * effectiveDpr));
  const canvasHeight = Math.max(1, Math.floor(safeCssH * effectiveDpr));
  return {
    viewportScale: cssScale * effectiveDpr,
    canvasWidth,
    canvasHeight,
    effectiveDpr,
  };
}

export interface PdfVisibleWindowParams {
  visiblePages: number[];
  currentPage: number;
  numPages: number;
  buffer?: number;
}

/**
 * Computes the inclusive page window [startPage, endPage] that should maintain live PDF bitmaps.
 * Pages outside this window release their <canvas> backing store while preserving layout box height.
 */
export function computePdfVisibleWindow({
  visiblePages,
  currentPage,
  numPages,
  buffer = 2,
}: PdfVisibleWindowParams): { minPage: number; maxPage: number } {
  const total = Math.max(1, Math.floor(numPages));
  const clampedCur = Math.max(1, Math.min(total, Math.floor(currentPage || 1)));
  const validVisible = visiblePages.filter((p) => Number.isFinite(p) && p >= 1 && p <= total);

  const anchorMin = validVisible.length > 0 ? Math.min(...validVisible) : clampedCur;
  const anchorMax = validVisible.length > 0 ? Math.max(...validVisible) : clampedCur;

  const safeBuf = Math.max(0, Math.floor(buffer));
  return {
    minPage: Math.max(1, Math.floor(anchorMin) - safeBuf),
    maxPage: Math.min(total, Math.floor(anchorMax) + safeBuf),
  };
}

export function isPageInPdfWindow(
  pageNumber: number,
  windowBounds: { minPage: number; maxPage: number }
): boolean {
  return pageNumber >= windowBounds.minPage && pageNumber <= windowBounds.maxPage;
}
