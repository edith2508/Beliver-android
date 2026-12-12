import test from 'node:test';
import assert from 'node:assert/strict';
import {
  moveTabBetweenSplitAndFloatPure,
  openMaterialInOpenCanvasPure,
  toggleTwoSplitVirtualSpacePure,
} from './openCanvasEngine';
import { classifyDeviceHardwareTier } from './deviceMemoryTelemetry';
import {
  enforceFloatingWindowActiveCapPure,
  evaluateWindowLifecyclePlan,
  getWindowActivitySnapshot,
  pruneWindowActivityRegistry,
  recordWindowTabsActive,
  resolveWindowPowerBudget,
} from './windowLifecycleEngine';
import { DEFAULT_CANVAS_STUDY_SETTINGS } from './canvasSettingsEngine';
import type { CanvasFloatingWindow, CanvasWorkspaceState } from '../types/study';

function createInitialCanvasWorkspace(): CanvasWorkspaceState {
  return {
    tabs: [],
    paneTabIds: [null, null, null, null],
    activePaneIndex: 0,
    layoutMode: 'single',
    splitRatio: 50,
    splitTree: { id: 'leaf-0', type: 'leaf', tabId: null },
    activeSplitLeafId: 'leaf-0',
    floatingWindows: [],
    dockedTabIds: [],
    lockedTabIds: [],
    supportingTabIds: [],
    extendedWindows: [],
    openCanvasVirtual2: false,
    openCanvasFocusSlot: 0,
    openCanvasTopRowRatio: 60,
    openCanvasSplit3Focus: 'top-pair',
    openCanvasSoloFullTabId: null,
    openCanvasLiveFullView: false,
  };
}

function openWeb(state: CanvasWorkspaceState, id: string, title: string, destination: 'split' | 'dock' | 'floating' = 'split') {
  return openMaterialInOpenCanvasPure(state, {
    kind: 'web',
    entityId: id,
    title,
    url: `https://example.com/${id}`,
    destination,
  });
}

function openYoutube(state: CanvasWorkspaceState, id: string, title: string, destination: 'split' | 'dock' | 'floating' = 'split') {
  return openMaterialInOpenCanvasPure(state, {
    kind: 'youtube',
    entityId: id,
    title,
    url: `https://www.youtube.com/watch?v=${id}`,
    destination,
  });
}

test('classifyDeviceHardwareTier maps RAM cleanly across 4 Android/Web hardware tiers', () => {
  assert.equal(classifyDeviceHardwareTier({ totalRamGb: 4, isNativeAndroid: true }), 'compact');
  assert.equal(classifyDeviceHardwareTier({ totalRamGb: 6, isNativeAndroid: true }), 'standard');
  assert.equal(classifyDeviceHardwareTier({ totalRamGb: 8, isNativeAndroid: true }), 'performance');
  assert.equal(classifyDeviceHardwareTier({ totalRamGb: 12, isNativeAndroid: true }), 'flagship');
  assert.equal(classifyDeviceHardwareTier({ totalRamGb: null, hardwareConcurrency: 4 }), 'compact');
  assert.equal(classifyDeviceHardwareTier({ totalRamGb: null, hardwareConcurrency: 8 }), 'standard');
});

test('graceful switching: idle, docked, paused video & section switches stay warm-frozen (never instant killed)', () => {
  let ws = createInitialCanvasWorkspace();
  const r1 = openWeb(ws, 'w1', 'Web 1', 'split');
  ws = r1.nextState;
  const r2 = openYoutube(ws, 'vid12345678', 'Paused Lecture', 'split');
  ws = r2.nextState;
  const r3 = openWeb(ws, 'w3', 'Docked Web', 'dock');
  ws = r3.nextState;

  // Hide r1 to idle top bar (simulating user switching tabs!)
  const now = 1_000_000;
  const lastActive = {
    [r1.tab.id]: now - 15_000, // switched 15s ago
    [r2.tab.id]: now - 10_000,
    [r3.tab.id]: now - 20_000,
  };

  // Switch away to Smart Notes (inCanvasSection = false) for 15 seconds on a 12GB tablet
  const planInNotes = evaluateWindowLifecyclePlan({
    workspace: ws,
    inCanvasSection: false,
    hardwareTier: 'flagship',
    lastActiveAtMap: lastActive,
    nowMs: now,
  });

  // NONE of the recently used tabs should be killed! All should be warm-cached for instant return.
  assert.equal(planInNotes.tierByTabId[r1.tab.id], 'warm-cached');
  assert.equal(planInNotes.tierByTabId[r2.tab.id], 'warm-cached');
  assert.equal(planInNotes.tierByTabId[r3.tab.id], 'warm-cached');

  // After 6 minutes untouched (beyond 5 min flagship grace), unlocked tabs gracefully enter cold-sleep
  const planAfterGrace = evaluateWindowLifecyclePlan({
    workspace: ws,
    inCanvasSection: false,
    hardwareTier: 'flagship',
    lastActiveAtMap: lastActive,
    nowMs: now + 360_000,
  });
  assert.equal(planAfterGrace.tierByTabId[r1.tab.id], 'cold-sleep');
  assert.equal(planAfterGrace.tierByTabId[r2.tab.id], 'cold-sleep');
  assert.equal(planAfterGrace.tierByTabId[r3.tab.id], 'cold-sleep');
});

test('brief Android app switch (e.g. checking OTP for 30s) preserves active tabs warm-frozen', () => {
  let ws = createInitialCanvasWorkspace();
  const r1 = openWeb(ws, 'w1', 'Portal Sign-In', 'split');
  ws = r1.nextState;

  const bgStart = 2_000_000;
  const lastActive = { [r1.tab.id]: bgStart };

  // 30 seconds in another app -> still warm-cached (within 2-3 min app background grace!)
  const briefSwitch = evaluateWindowLifecyclePlan({
    workspace: ws,
    inCanvasSection: true,
    appBackgrounded: true,
    appBackgroundedSinceMs: bgStart,
    hardwareTier: 'performance',
    lastActiveAtMap: lastActive,
    nowMs: bgStart + 30_000,
  });
  assert.equal(briefSwitch.tierByTabId[r1.tab.id], 'warm-cached');

  // 4 minutes in another app -> gracefully sleeps to protect battery
  const longAway = evaluateWindowLifecyclePlan({
    workspace: ws,
    inCanvasSection: true,
    appBackgrounded: true,
    appBackgroundedSinceMs: bgStart,
    hardwareTier: 'performance',
    lastActiveAtMap: lastActive,
    nowMs: bgStart + 240_000,
  });
  assert.equal(longAway.tierByTabId[r1.tab.id], 'cold-sleep');
});

test('user-locked Keep-Awake windows resist inactivity timeout and pressure levels 0..2', () => {
  let ws = createInitialCanvasWorkspace();
  const r1 = openWeb(ws, 'w1', 'Active Tab', 'split');
  ws = r1.nextState;
  const r2 = openWeb(ws, 'w2', 'Locked Portal', 'dock');
  ws = r2.nextState;
  const r3 = openWeb(ws, 'w3', 'Unlocked Dock', 'dock');
  ws = r3.nextState;
  ws = { ...ws, lockedTabIds: [r2.tab.id] };

  const now = 5_000_000;
  // Even after 20 minutes untouched AND under Level 2 Low Memory pressure:
  // Locked tab stays user-locked; unlocked tab goes to cold-sleep!
  const plan = evaluateWindowLifecyclePlan({
    workspace: ws,
    inCanvasSection: true,
    hardwareTier: 'compact',
    pressureLevel: 2,
    lastActiveAtMap: {
      [r2.tab.id]: now - 1_200_000,
      [r3.tab.id]: now - 5_000,
    },
    nowMs: now,
  });

  assert.equal(plan.tierByTabId[r1.tab.id], 'foreground');
  assert.equal(plan.tierByTabId[r2.tab.id], 'user-locked');
  assert.equal(plan.tierByTabId[r3.tab.id], 'cold-sleep');
  assert.ok(plan.protectedTabIds.includes(r2.tab.id));
  assert.ok(plan.mountedWebTabIds.includes(r2.tab.id));
  assert.ok(!plan.mountedWebTabIds.includes(r3.tab.id));
});

test('playing YouTube stays audio-exempt off-screen and in other sections', () => {
  let ws = createInitialCanvasWorkspace();
  const r1 = openYoutube(ws, 'dQw4w9WgXcQ', 'Physics Lecture', 'split');
  ws = r1.nextState;
  const r2 = openWeb(ws, 'w2', 'Reference', 'split');
  ws = r2.nextState;

  ws = toggleTwoSplitVirtualSpacePure(ws, true);
  ws = {
    ...ws,
    videoSessions: {
      'yt:dQw4w9WgXcQ': {
        key: 'yt:dQw4w9WgXcQ',
        seconds: 120,
        playbackState: 'playing',
        playbackRate: 1.25,
      },
    },
  };

  const plan = evaluateWindowLifecyclePlan({
    workspace: ws,
    inCanvasSection: false,
    hardwareTier: 'compact',
    pressureLevel: 2,
    nowMs: 9_000_000,
  });

  assert.equal(plan.tierByTabId[r1.tab.id], 'audio-exempt');
  assert.ok(plan.mountedYoutubeTabIds.includes(r1.tab.id));
});

test('hardware RAM tiers scale warm pool and lock advisory cleanly', () => {
  const compactBudget = resolveWindowPowerBudget({
    settings: DEFAULT_CANVAS_STUDY_SETTINGS,
    hardwareTier: 'compact',
    pressureLevel: 0,
  });
  const flagshipBudget = resolveWindowPowerBudget({
    settings: DEFAULT_CANVAS_STUDY_SETTINGS,
    hardwareTier: 'flagship',
    pressureLevel: 0,
  });

  assert.ok(flagshipBudget.maxWarmWeb > compactBudget.maxWarmWeb);
  assert.ok(flagshipBudget.maxNativeWebViews > compactBudget.maxNativeWebViews);
  assert.ok(flagshipBudget.warmSleepAfterMs >= 300_000);
  assert.ok(compactBudget.warmSleepAfterMs >= 180_000);

  // Locking more heavy windows than recommended triggers a friendly non-blocking advisory
  let ws = createInitialCanvasWorkspace();
  const w1 = openWeb(ws, 'w1', 'One', 'split');
  ws = w1.nextState;
  const w2 = openWeb(ws, 'w2', 'Two', 'dock');
  ws = w2.nextState;
  const w3 = openWeb(ws, 'w3', 'Three', 'dock');
  ws = w3.nextState;
  ws = { ...ws, lockedTabIds: [w1.tab.id, w2.tab.id, w3.tab.id] };

  const compactPlan = evaluateWindowLifecyclePlan({
    workspace: ws,
    hardwareTier: 'compact',
    nowMs: 1000,
  });
  assert.ok(compactPlan.lockAdvisory !== null);
  assert.ok(compactPlan.lockAdvisory!.includes('3 heavy windows'));
});

test('enforceFloatingWindowActiveCapPure respects active cap and pinned windows', () => {
  const mkFloat = (tabId: string, zIndex: number, pinnedOnTop = false): CanvasFloatingWindow => ({
    tabId,
    x: 20,
    y: 20,
    w: 400,
    h: 320,
    zIndex,
    minimized: false,
    maximized: false,
    pinnedOnTop,
  });

  const next = enforceFloatingWindowActiveCapPure({
    floatingWindows: [
      mkFloat('a', 41, false),
      mkFloat('b', 42, true),
      mkFloat('c', 43, false),
    ],
    protectedTabId: 'c',
    maxVisibleFloating: 2,
  });

  assert.equal(next.find((f) => f.tabId === 'a')?.minimized, true);
  assert.equal(next.find((f) => f.tabId === 'b')?.minimized, false);
  assert.equal(next.find((f) => f.tabId === 'c')?.minimized, false);

  // Also test moveTabBetweenSplitAndFloatPure auto-tucks excess non-locked floats
  let ws = createInitialCanvasWorkspace();
  ws = { ...ws, canvasSettings: { ...DEFAULT_CANVAS_STUDY_SETTINGS, windowPowerProfile: 'cool-saver' } };
  const t1 = openWeb(ws, 'f1', 'Float 1', 'floating');
  ws = t1.nextState;
  const t2 = openWeb(ws, 'f2', 'Float 2', 'floating');
  ws = t2.nextState;
  const t3 = openWeb(ws, 'f3', 'Float 3', 'split');
  ws = t3.nextState;
  ws = moveTabBetweenSplitAndFloatPure(ws, t3.tab.id, 'floating').nextState;
  const visibleFloats = (ws.floatingWindows || []).filter((f) => !f.minimized);
  assert.equal(visibleFloats.length, 2);
});

test('cold-start lazy boot: untouched restored windows boot dormant (0% CPU/RAM) until opened', () => {
  let ws = createInitialCanvasWorkspace();
  const fg = openWeb(ws, 'fg1', 'Foreground Doc', 'split');
  ws = fg.nextState;
  const dock1 = openWeb(ws, 'dk1', 'Docked Portal', 'dock');
  ws = dock1.nextState;
  const minFloat = openWeb(ws, 'fl1', 'Minimized Float', 'floating');
  ws = minFloat.nextState;
  ws = {
    ...ws,
    floatingWindows: (ws.floatingWindows || []).map((fw) =>
      fw.tabId === minFloat.tab.id ? { ...fw, minimized: true } : fw
    ),
    lockedTabIds: [dock1.tab.id],
  };

  // 1) App cold-starts onto Dashboard / Today's Brief (inCanvasSection = false) with empty lastActiveAtMap:
  // ZERO Canvas web windows should mount eagerly at startup!
  const coldDashPlan = evaluateWindowLifecyclePlan({
    workspace: ws,
    inCanvasSection: false,
    hardwareTier: 'flagship',
    lastActiveAtMap: {},
    nowMs: 100_000,
  });
  assert.equal(coldDashPlan.mountedWebTabIds.length, 0);
  assert.equal(coldDashPlan.tierByTabId[fg.tab.id], 'cold-sleep');
  assert.equal(coldDashPlan.tierByTabId[dock1.tab.id], 'cold-sleep');
  assert.equal(coldDashPlan.tierByTabId[minFloat.tab.id], 'cold-sleep');

  // 2) User enters Canvas Study for the first time: ONLY physically visible foreground mounts!
  // Untouched docked & minimized windows stay Cold Dormant (0% battery) until actually opened.
  const firstCanvasOpenPlan = evaluateWindowLifecyclePlan({
    workspace: ws,
    inCanvasSection: true,
    hardwareTier: 'flagship',
    lastActiveAtMap: {},
    nowMs: 100_000,
  });
  assert.deepEqual(firstCanvasOpenPlan.mountedWebTabIds, [fg.tab.id]);
  assert.equal(firstCanvasOpenPlan.tierByTabId[fg.tab.id], 'foreground');
  assert.equal(firstCanvasOpenPlan.tierByTabId[dock1.tab.id], 'cold-sleep');
  assert.equal(firstCanvasOpenPlan.tierByTabId[minFloat.tab.id], 'cold-sleep');

  // 3) Once user opens dock1 and minFloat in this session and later switches away:
  // locked dock1 stays user-locked; unlocked minFloat stays warm-frozen for instant return!
  const activeSessionPlan = evaluateWindowLifecyclePlan({
    workspace: ws,
    inCanvasSection: true,
    hardwareTier: 'flagship',
    lastActiveAtMap: {
      [fg.tab.id]: 100_000,
      [dock1.tab.id]: 105_000,
      [minFloat.tab.id]: 108_000,
    },
    nowMs: 120_000,
  });
  assert.equal(activeSessionPlan.tierByTabId[fg.tab.id], 'foreground');
  assert.equal(activeSessionPlan.tierByTabId[dock1.tab.id], 'user-locked');
  assert.equal(activeSessionPlan.tierByTabId[minFloat.tab.id], 'warm-cached');

  // 4) Shared session activity registry records & prunes cleanly
  recordWindowTabsActive(['tab-a', 'tab-b'], 555_000);
  assert.equal(getWindowActivitySnapshot()['tab-a'], 555_000);
  assert.equal(getWindowActivitySnapshot()['tab-b'], 555_000);
  pruneWindowActivityRegistry(new Set(['tab-a']));
  assert.equal(getWindowActivitySnapshot()['tab-a'], 555_000);
  assert.equal(getWindowActivitySnapshot()['tab-b'], undefined);
});

