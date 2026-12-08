import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CANVAS_IDLE_HIBERNATE_MS,
  compactSectionMemoryForStorage,
  computeCanvasRetentionDecision,
  computeResumedCountdownSeconds,
  createDefaultSectionMemory,
  getSectionMemory,
  hydrateSectionMemory,
  patchA4StudioMemory,
  patchCanvasRunnerMemory,
  patchNoteEditorMemory,
  patchSectionMemory,
  sanitizeSectionMemory,
  setScrollMemory,
} from './sectionMemory';

test('createDefaultSectionMemory produces clean defaults across all 6 sections', () => {
  const mem = createDefaultSectionMemory();
  assert.equal(mem.activeSection, 'brief');
  assert.equal(mem.brief.vaultTab, 'notes');
  assert.equal(mem.syllabus.openedWindow, 'none');
  assert.equal(mem.resources.centerOpen, false);
  assert.equal(mem.notes.selectedNoteId, null);
  assert.equal(mem.practice.studioTab, 'studio');
  assert.deepEqual(mem.scroll, {});
});

test('sanitizeSectionMemory recovers safely from corrupt or partial snapshots', () => {
  const sanitized = sanitizeSectionMemory({
    activeSection: 'invalid-section',
    scroll: {
      'brief:main': { top: 412.6, left: -12 },
      bad: 'nope',
    },
    notes: {
      selectedNoteId: 'note-2',
      inboxOpen: true,
    },
    practice: {
      studioTab: 'exam-pro',
    },
  });

  assert.equal(sanitized.activeSection, 'brief');
  assert.deepEqual(sanitized.scroll['brief:main'], { top: 413, left: 0 });
  assert.equal(sanitized.notes.selectedNoteId, 'note-2');
  assert.equal(sanitized.notes.inboxOpen, true);
  assert.equal(sanitized.notes.railWidth, 296);
  assert.equal(sanitized.practice.studioTab, 'exam-pro');
});

test('computeResumedCountdownSeconds advances elapsed exam clock without background intervals', () => {
  const running = computeResumedCountdownSeconds({
    secondsLeft: 600,
    wasRunning: true,
    leftAtEpochMs: 10_000,
    nowEpochMs: 25_800,
  });
  assert.equal(running.secondsLeft, 585);
  assert.equal(running.shouldRun, true);

  const expired = computeResumedCountdownSeconds({
    secondsLeft: 10,
    wasRunning: true,
    leftAtEpochMs: 10_000,
    nowEpochMs: 30_000,
  });
  assert.equal(expired.secondsLeft, 0);
  assert.equal(expired.shouldRun, false);

  const paused = computeResumedCountdownSeconds({
    secondsLeft: 320,
    wasRunning: false,
    leftAtEpochMs: 10_000,
    nowEpochMs: 90_000,
  });
  assert.equal(paused.secondsLeft, 320);
  assert.equal(paused.shouldRun, false);
});

test('computeCanvasRetentionDecision keeps canvas warm briefly then hibernates for low power', () => {
  const active = computeCanvasRetentionDecision({
    activeSection: 'canvas',
    hasMountedOnce: true,
    hiddenSinceMs: null,
    nowMs: 100_000,
  });
  assert.deepEqual(active, { keepMounted: true, visible: true, remainingWarmMs: 0 });

  const warm = computeCanvasRetentionDecision({
    activeSection: 'notes',
    hasMountedOnce: true,
    hiddenSinceMs: 100_000,
    nowMs: 112_000,
  });
  assert.equal(warm.keepMounted, true);
  assert.equal(warm.visible, false);
  assert.equal(warm.remainingWarmMs, CANVAS_IDLE_HIBERNATE_MS - 12_000);

  const hibernated = computeCanvasRetentionDecision({
    activeSection: 'notes',
    hasMountedOnce: true,
    hiddenSinceMs: 100_000,
    nowMs: 100_000 + CANVAS_IDLE_HIBERNATE_MS + 100,
  });
  assert.deepEqual(hibernated, { keepMounted: false, visible: false, remainingWarmMs: 0 });
});

test('compactSectionMemoryForStorage truncates oversized attached source extracts', () => {
  const big = 'x'.repeat(25_000);
  const snap = createDefaultSectionMemory();
  snap.practice.studio = {
    sources: [
      { id: 's1', title: 'Big PDF', kind: 'file', enabled: true, content: big, addedAt: 1 },
    ],
  };
  snap.practice.examPro = {
    examSources: [{ id: 'e1', title: 'Exam Ref', kind: 'file', content: big }],
  };

  const compacted = compactSectionMemoryForStorage(snap);
  assert.equal(compacted.practice.studio?.sources?.[0].content.length, 18_000);
  assert.equal(compacted.practice.examPro?.examSources?.[0].content.length, 18_000);
});

test('synchronous store helpers update scroll, editors, A4, and canvas runners cleanly', () => {
  hydrateSectionMemory(createDefaultSectionMemory());
  patchSectionMemory('activeSection', 'notes');
  patchSectionMemory('notes', { selectedNoteId: 'n-5', inboxOpen: true });
  patchNoteEditorMemory('notes:n-5', { a4ModalOpen: true, outlineDrawerOpen: true });
  patchA4StudioMemory('n-5', { pageIndex: 2, zoom: 1.25 });
  patchCanvasRunnerMemory('fc:deck-1', { index: 4, flipped: true });
  setScrollMemory('notes:editor:n-5', 380, 12);

  const cur = getSectionMemory();
  assert.equal(cur.activeSection, 'notes');
  assert.equal(cur.notes.selectedNoteId, 'n-5');
  assert.equal(cur.notes.editors['notes:n-5'].a4ModalOpen, true);
  assert.equal(cur.notes.a4Studios['n-5'].pageIndex, 2);
  assert.equal(cur.canvas.runners['fc:deck-1'].index, 4);
  assert.deepEqual(cur.scroll['notes:editor:n-5'], { top: 380, left: 12 });
});
