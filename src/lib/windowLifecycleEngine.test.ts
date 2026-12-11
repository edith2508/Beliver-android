import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeVisibleStageTabIds,
  enforceFloatingWindowActiveCapPure,
  evaluateWindowLifecyclePlan,
  resolveWindowPowerBudget,
} from './windowLifecycleEngine';
import { DEFAULT_CANVAS_STUDY_SETTINGS } from './canvasSettingsEngine';
import {
  applyCanvasSettingsToWorkspacePure,
  deriveOpenCanvasStageState,
  hideTabToIdleOpenCanvasPure,
  moveTabBetweenSplitAndFloatPure,
  openMaterialInOpenCanvasPure,
  parkTabToBottomDockPure,
  toggleTwoSplitVirtualSpacePure,
} from './openCanvasEngine';
import type { CanvasWorkspaceState } from '../types/study';

function makeEmptyWorkspace(): CanvasWorkspaceState {
  return {
    tabs: [],
    paneTabIds: [null, null, null, null],
    activePaneIndex: 0,
    layoutMode: 'single',
    splitRatio: 50,
    floatingWindows: [],
    dockedTabIds: [],
    hibernatedTabIds: [],
    canvasSettings: { ...DEFAULT_CANVAS_STUDY_SETTINGS },
    videoSessions: {},
  };
}

test('resolveWindowPowerBudget maps cool-saver, balanced, and keep-warm profiles accurately', () => {
  const cool = resolveWindowPowerBudget({
    settings: { ...DEFAULT_CANVAS_STUDY_SETTINGS, windowPowerProfile: 'cool-saver' },
    isNativeAndroid: true,
  });
  assert.equal(cool.maxWarmWeb, 0);
  assert.equal(cool.maxWarmVideo, 0);
  assert.equal(cool.maxNativeWebViews, 2);
  assert.equal(cool.maxVisibleFloating, 1);

  const balanced = resolveWindowPowerBudget({
    settings: { ...DEFAULT_CANVAS_STUDY_SETTINGS, windowPowerProfile: 'balanced' },
    isNativeAndroid: true,
  });
  assert.equal(balanced.maxWarmWeb, 1);
  assert.equal(balanced.maxWarmVideo, 0);
  assert.equal(balanced.maxNativeWebViews, 3);
  assert.equal(balanced.maxVisibleFloating, 2);

  const keepWarmDesktop = resolveWindowPowerBudget({
    settings: { ...DEFAULT_CANVAS_STUDY_SETTINGS, windowPowerProfile: 'keep-warm' },
    isNativeAndroid: false,
  });
  assert.equal(keepWarmDesktop.maxWarmWeb, 2);
  assert.equal(keepWarmDesktop.maxWarmVideo, 1);
  assert.equal(keepWarmDesktop.maxNativeWebViews, 4);
  assert.equal(keepWarmDesktop.maxVisibleFloating, 3);
});

test('computeVisibleStageTabIds excludes off-screen Expanded Mode and Solo-Full siblings', () => {
  let ws = makeEmptyWorkspace();
  const a = openMaterialInOpenCanvasPure(ws, {
    kind: 'web',
    entityId: 'w1',
    title: 'Web 1',
    url: 'https://example.com/1',
    destination: 'split',
  });
  ws = a.nextState;
  const b = openMaterialInOpenCanvasPure(ws, {
    kind: 'web',
    entityId: 'w2',
    title: 'Web 2',
    url: 'https://example.com/2',
    destination: 'split',
  });
  ws = b.nextState;

  // Normal 2-split: both panes visible
  assert.deepEqual(computeVisibleStageTabIds(deriveOpenCanvasStageState(ws)), [
    a.tab.id,
    b.tab.id,
  ]);

  // Expanded Mode (virtual2): b was most recently opened so slot 1 is focused -> ONLY b is visibly painted
  ws = toggleTwoSplitVirtualSpacePure(ws, true);
  assert.deepEqual(computeVisibleStageTabIds(deriveOpenCanvasStageState(ws)), [b.tab.id]);

  // Solo Full-Screen on slot 0 -> ONLY a is visibly painted
  ws = { ...ws, openCanvasSoloFullTabId: a.tab.id };
  assert.deepEqual(computeVisibleStageTabIds(deriveOpenCanvasStageState(ws)), [a.tab.id]);
});

test('evaluateWindowLifecyclePlan puts idle tabs and paused hidden YouTube tabs straight to cold-sleep while protecting playing lectures', () => {
  let ws = makeEmptyWorkspace();
  const web1 = openMaterialInOpenCanvasPure(ws, {
    kind: 'web',
    entityId: 'w1',
    title: 'Active Web',
    url: 'https://example.com/active',
    destination: 'split',
  });
  ws = web1.nextState;

  const web2 = openMaterialInOpenCanvasPure(ws, {
    kind: 'web',
    entityId: 'w2',
    title: 'Idle Web',
    url: 'https://example.com/idle',
    destination: 'split',
  });
  ws = web2.nextState;

  const ytPlaying = openMaterialInOpenCanvasPure(ws, {
    kind: 'youtube',
    entityId: 'yt1',
    title: 'Playing Lecture',
    url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    destination: 'dock',
  });
  ws = ytPlaying.nextState;

  const ytPaused = openMaterialInOpenCanvasPure(ws, {
    kind: 'youtube',
    entityId: 'yt2',
    title: 'Paused Lecture',
    url: 'https://www.youtube.com/watch?v=abcdefghijk',
    destination: 'dock',
  });
  ws = ytPaused.nextState;

  // Hide web2 to Idle Top Bar
  ws = hideTabToIdleOpenCanvasPure(ws, web2.tab.id);

  // Mark ytPlaying as actively playing, ytPaused as paused
  ws = {
    ...ws,
    videoSessions: {
      'yt:dQw4w9WgXcQ': {
        key: 'yt:dQw4w9WgXcQ',
        tabId: ytPlaying.tab.id,
        seconds: 120,
        playbackState: 'playing',
      },
      'yt:abcdefghijk': {
        key: 'yt:abcdefghijk',
        tabId: ytPaused.tab.id,
        seconds: 45,
        playbackState: 'paused',
      },
    },
  };

  const plan = evaluateWindowLifecyclePlan({
    workspace: ws,
    inCanvasSection: true,
    isNativeAndroid: true,
    nowMs: 100_000,
  });

  assert.equal(plan.tierByTabId[web1.tab.id], 'foreground');
  assert.equal(plan.tierByTabId[web2.tab.id], 'cold-sleep');
  assert.equal(plan.tierByTabId[ytPlaying.tab.id], 'audio-exempt');
  assert.equal(plan.tierByTabId[ytPaused.tab.id], 'cold-sleep');

  assert.deepEqual(plan.mountedWebTabIds, [web1.tab.id]);
  assert.deepEqual(plan.mountedYoutubeTabIds, [ytPlaying.tab.id]);

  // Even when leaving Canvas Study for Notes, playing lecture remains audio-exempt!
  const crossSectionPlan = evaluateWindowLifecyclePlan({
    workspace: ws,
    inCanvasSection: false,
    isNativeAndroid: true,
    nowMs: 100_000,
  });
  assert.equal(crossSectionPlan.tierByTabId[ytPlaying.tab.id], 'audio-exempt');
  assert.equal(crossSectionPlan.tierByTabId[ytPaused.tab.id], 'cold-sleep');
  assert.equal(crossSectionPlan.tierByTabId[web2.tab.id], 'cold-sleep');
});

test('evaluateWindowLifecyclePlan enforces LRU warm cache budget, inactivity auto-sleep, and cool-saver zero-warm policy', () => {
  let ws = makeEmptyWorkspace();
  const w1 = openMaterialInOpenCanvasPure(ws, {
    kind: 'web',
    entityId: 'w1',
    title: 'Stage Web',
    url: 'https://example.com/1',
    destination: 'split',
  });
  ws = w1.nextState;

  const w2 = openMaterialInOpenCanvasPure(ws, {
    kind: 'web',
    entityId: 'w2',
    title: 'Dock Recent Web',
    url: 'https://example.com/2',
    destination: 'dock',
  });
  ws = w2.nextState;

  const w3 = openMaterialInOpenCanvasPure(ws, {
    kind: 'web',
    entityId: 'w3',
    title: 'Dock Older Web',
    url: 'https://example.com/3',
    destination: 'dock',
  });
  ws = w3.nextState;

  const lastActive = {
    [w1.tab.id]: 100_000,
    [w2.tab.id]: 95_000, // more recent
    [w3.tab.id]: 80_000, // older
  };

  // Balanced mode (maxWarmWeb = 1): keeps w1 foreground + w2 warm-cached, sleeps w3 immediately!
  const balancedNow = evaluateWindowLifecyclePlan({
    workspace: ws,
    lastActiveAtMap: lastActive,
    nowMs: 100_000,
  });
  assert.equal(balancedNow.tierByTabId[w1.tab.id], 'foreground');
  assert.equal(balancedNow.tierByTabId[w2.tab.id], 'warm-cached');
  assert.equal(balancedNow.tierByTabId[w3.tab.id], 'cold-sleep');
  assert.deepEqual(balancedNow.mountedWebTabIds, [w1.tab.id, w2.tab.id]);

  // After 65 seconds of inactivity (> 60s balanced timeout), w2 auto-demotes from warm-cached -> cold-sleep!
  const balancedLater = evaluateWindowLifecyclePlan({
    workspace: ws,
    lastActiveAtMap: lastActive,
    nowMs: 165_000,
  });
  assert.equal(balancedLater.tierByTabId[w2.tab.id], 'cold-sleep');
  assert.deepEqual(balancedLater.mountedWebTabIds, [w1.tab.id]);

  // Cool Saver profile: 0 warm hidden tabs immediately, even 1 second after hiding!
  ws = applyCanvasSettingsToWorkspacePure(ws, { windowPowerProfile: 'cool-saver' }).nextState;
  const coolPlan = evaluateWindowLifecyclePlan({
    workspace: ws,
    lastActiveAtMap: lastActive,
    nowMs: 96_000,
  });
  assert.equal(coolPlan.tierByTabId[w1.tab.id], 'foreground');
  assert.equal(coolPlan.tierByTabId[w2.tab.id], 'cold-sleep');
  assert.equal(coolPlan.tierByTabId[w3.tab.id], 'cold-sleep');
  assert.deepEqual(coolPlan.mountedWebTabIds, [w1.tab.id]);

  // Waking w3 back onto the stage immediately restores it to foreground
  ws = moveTabBetweenSplitAndFloatPure(ws, w3.tab.id, 'split').nextState;
  const wokePlan = evaluateWindowLifecyclePlan({
    workspace: ws,
    lastActiveAtMap: lastActive,
    nowMs: 170_000,
  });
  assert.equal(wokePlan.tierByTabId[w3.tab.id], 'foreground');
  assert.ok(wokePlan.mountedWebTabIds.includes(w3.tab.id));
});

test('enforceFloatingWindowActiveCapPure and moveTabBetweenSplitAndFloatPure auto-minimize excess non-pinned floating windows into Edge Rail', () => {
  const capped = enforceFloatingWindowActiveCapPure({
    floatingWindows: [
      { tabId: 'f1', x: 10, y: 10, w: 400, h: 300, zIndex: 41, minimized: false },
      { tabId: 'f2', x: 20, y: 20, w: 400, h: 300, zIndex: 42, minimized: false, pinnedOnTop: true },
      { tabId: 'f3', x: 30, y: 30, w: 400, h: 300, zIndex: 43, minimized: false },
    ],
    protectedTabId: 'f3',
    maxVisibleFloating: 2,
  });
  // f1 (oldest non-pinned) is minimized; f2 (pinned) and f3 (newly opened) remain visible
  assert.equal(capped.find((f) => f.tabId === 'f1')?.minimized, true);
  assert.equal(capped.find((f) => f.tabId === 'f2')?.minimized, false);
  assert.equal(capped.find((f) => f.tabId === 'f3')?.minimized, false);

  // Full workspace flow in cool-saver (cap = 1 visible floating window)
  let ws = makeEmptyWorkspace();
  ws = applyCanvasSettingsToWorkspacePure(ws, { windowPowerProfile: 'cool-saver' }).nextState;
  const a = openMaterialInOpenCanvasPure(ws, {
    kind: 'web',
    entityId: 'w1',
    title: 'Float 1',
    url: 'https://example.com/1',
    destination: 'floating',
  });
  ws = a.nextState;
  const b = openMaterialInOpenCanvasPure(ws, {
    kind: 'web',
    entityId: 'w2',
    title: 'Float 2',
    url: 'https://example.com/2',
    destination: 'floating',
  });
  ws = b.nextState;
  // Float 1 auto-minimized into Edge Rail; Float 2 stays visible
  assert.equal(ws.floatingWindows?.find((f) => f.tabId === a.tab.id)?.minimized, true);
  assert.equal(ws.floatingWindows?.find((f) => f.tabId === b.tab.id)?.minimized, false);

  // And because Float 1 is minimized in cool-saver, it immediately enters cold-sleep!
  const plan = evaluateWindowLifecyclePlan({ workspace: ws });
  assert.equal(plan.tierByTabId[a.tab.id], 'cold-sleep');
  assert.equal(plan.tierByTabId[b.tab.id], 'foreground');

  // Verify parking doesn't lose state
  ws = parkTabToBottomDockPure(ws, b.tab.id).nextState;
  assert.equal(ws.tabs.some((t) => t.id === b.tab.id), true);
});
