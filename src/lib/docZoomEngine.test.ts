import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  clampDocZoom,
  computeCommittedPinchScroll,
  computeFreeflowPinchPreview,
  computeWheelZoomMultiplier,
  shouldCommitTouchPageFlip,
} from './docZoomEngine.ts';

describe('docZoomEngine freeflow pinch & zoom math', () => {
  it('clamps invalid and out-of-range zoom values cleanly without locking at 100%', () => {
    assert.equal(clampDocZoom(NaN), 1);
    assert.equal(clampDocZoom(0.1), 0.4);
    assert.equal(clampDocZoom(1.0), 1);
    assert.equal(clampDocZoom(9.0), 3.5);
    assert.equal(clampDocZoom(1.23456), 1.235);
  });

  it('keeps the focal content point pinned under 2-finger midpoint when zooming IN from 100%', () => {
    const out = computeFreeflowPinchPreview({
      startZoom: 1,
      scaleFactor: 2,
      originInStageX: 150,
      originInStageY: 220,
      panDeltaX: 0,
      panDeltaY: 0,
    });
    assert.equal(out.effectiveZoom, 2);
    assert.equal(out.relScale, 2);
    // Point at 150 transforms to tx + 150 * 2 = -150 + 300 = 150
    assert.equal(out.tx + 150 * out.relScale, 150);
    assert.equal(out.ty + 220 * out.relScale, 220);
  });

  it('works seamlessly when zooming OUT from 100% below 100% (0.6x) without stopping at 100%', () => {
    const out = computeFreeflowPinchPreview({
      startZoom: 1,
      scaleFactor: 0.6,
      originInStageX: 200,
      originInStageY: 300,
      panDeltaX: 0,
      panDeltaY: 0,
    });
    assert.equal(out.effectiveZoom, 0.6);
    assert.equal(out.relScale, 0.6);
    assert.ok(Math.abs(out.tx + 200 * out.relScale - 200) < 0.001);
    assert.ok(Math.abs(out.ty + 300 * out.relScale - 300) < 0.001);
  });

  it('passes continuously through 100% (>100% down to <100%) and applies simultaneous 2-finger pan', () => {
    const seq = [1.0, 0.75, 0.67, 0.45].map((sf) =>
      computeFreeflowPinchPreview({
        startZoom: 1.5,
        scaleFactor: sf,
        originInStageX: 300,
        originInStageY: 400,
        panDeltaX: 24,
        panDeltaY: -18,
      })
    );
    // 1.5 * 0.67 = 1.005 (~100%), then 1.5 * 0.45 = 0.675 (<100%)
    assert.ok(seq[2].effectiveZoom <= 1.01 && seq[2].effectiveZoom >= 0.99);
    assert.ok(seq[3].effectiveZoom < 0.7);
    // Verify 2-finger pan shift is preserved accurately
    assert.ok(Math.abs(seq[3].tx + 300 * seq[3].relScale - (300 + 24)) < 0.001);
    assert.ok(Math.abs(seq[3].ty + 400 * seq[3].relScale - (400 - 18)) < 0.001);
  });

  it('computes exact committed scroll coordinates so clearing GPU transform produces zero jump', () => {
    const committed = computeCommittedPinchScroll({
      originInStageX: 300,
      originInStageY: 200,
      relScale: 2,
      targetViewportX: 250,
      targetViewportY: 180,
      stagePaddingLeft: 16,
      stagePaddingTop: 16,
      nextContentWidth: 1200,
      nextContentHeight: 1600,
      viewportWidth: 600,
      viewportHeight: 500,
    });
    // pad (16) + scaled (600) - target (250) = 366
    assert.equal(committed.scrollLeft, 366);
    assert.equal(committed.scrollTop, 236);
  });

  it('scales wheel zoom multiplier continuously and suppresses accidental flip right after pinch', () => {
    assert.ok(computeWheelZoomMultiplier(-100) > 1.2);
    assert.ok(computeWheelZoomMultiplier(100) < 0.85);
    assert.equal(computeWheelZoomMultiplier(0), 1);

    assert.equal(
      shouldCommitTouchPageFlip({
        dx: 80,
        dy: 5,
        startAtLeftEdge: true,
        startAtRightEdge: false,
        currentPage: 2,
        totalPages: 5,
        nowMs: 1000,
        pinchCooldownUntilMs: 1200,
      }),
      null
    );
    assert.equal(
      shouldCommitTouchPageFlip({
        dx: -80,
        dy: 5,
        startAtLeftEdge: false,
        startAtRightEdge: true,
        currentPage: 2,
        totalPages: 5,
        nowMs: 1300,
        pinchCooldownUntilMs: 1200,
      }),
      'next'
    );
  });
});
