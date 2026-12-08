import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computePdfVisibleWindow,
  computeSafePdfRenderScale,
  isPageInPdfWindow,
  WriteCoalescer,
} from './perfEngine.ts';

test('WriteCoalescer coalesces rapid writes on same key and runs latest only', async () => {
  const coalescer = new WriteCoalescer();
  const executed: string[] = [];

  coalescer.schedule('note:n1', 30, () => {
    executed.push('first');
  });
  coalescer.schedule('note:n1', 30, () => {
    executed.push('second');
  });
  coalescer.schedule('note:n1', 30, () => {
    executed.push('third');
  });

  assert.equal(coalescer.pendingCount(), 1);
  await new Promise((r) => setTimeout(r, 70));
  assert.deepEqual(executed, ['third']);
  assert.equal(coalescer.pendingCount(), 0);
});

test('WriteCoalescer flushAll runs all pending keys immediately and swallows errors safely', async () => {
  const coalescer = new WriteCoalescer();
  const executed: string[] = [];

  coalescer.schedule('meta:prefs', 5000, () => {
    executed.push('prefs');
  });
  coalescer.schedule('meta:canvas', 5000, () => {
    executed.push('canvas');
  });
  coalescer.schedule('note:err', 5000, () => {
    throw new Error('simulated quota error');
  });

  assert.equal(coalescer.pendingCount(), 3);
  await coalescer.flushAll();
  assert.deepEqual(executed.sort(), ['canvas', 'prefs']);
  assert.equal(coalescer.pendingCount(), 0);
});

test('computeSafePdfRenderScale bounds VRAM pixel budget on high zoom + high DPR', () => {
  const small = computeSafePdfRenderScale({
    widthPx: 612,
    heightPx: 792,
    baseWidth: 612,
    dpr: 2,
  });
  assert.equal(small.canvasWidth, 1224);
  assert.equal(small.canvasHeight, 1584);
  assert.ok(small.canvasWidth * small.canvasHeight <= 3_200_000);

  const extremeZoom = computeSafePdfRenderScale({
    widthPx: 2200,
    heightPx: 2900,
    baseWidth: 612,
    dpr: 3,
    maxPixels: 3_200_000,
  });
  assert.ok(extremeZoom.canvasWidth * extremeZoom.canvasHeight <= 3_250_000);
  assert.ok(extremeZoom.effectiveDpr < 2);
});

test('computePdfVisibleWindow expands around visible pages with bounded range', () => {
  const win1 = computePdfVisibleWindow({
    visiblePages: [],
    currentPage: 1,
    numPages: 40,
    buffer: 2,
  });
  assert.deepEqual(win1, { minPage: 1, maxPage: 3 });
  assert.equal(isPageInPdfWindow(2, win1), true);
  assert.equal(isPageInPdfWindow(8, win1), false);

  const win2 = computePdfVisibleWindow({
    visiblePages: [14, 15],
    currentPage: 14,
    numPages: 40,
    buffer: 2,
  });
  assert.deepEqual(win2, { minPage: 12, maxPage: 17 });
  assert.equal(isPageInPdfWindow(12, win2), true);
  assert.equal(isPageInPdfWindow(18, win2), false);
});
