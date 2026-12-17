import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createNotesStreamBuffer,
  createRequestAbortScope,
  createSseLineParserState,
  feedSseTextChunk,
  flushSseLineBuffer,
  parseStructuredJsonReply,
  type AiStreamExecutionMeta,
} from './aiStreamParser';
import { isGeneratedNotesBlank } from './aiAssistEngine';
import {
  classifyGeminiError,
  executeWithGeminiFallback,
  resetGeminiCooldowns,
} from './geminiEngine';
import {
  resolveGlobalNativeWebViewHideState,
  resolveNativeTabCleanupKeys,
  resolveSlotNativeWebViewAction,
} from './nativeWebViewLifecycle';
import {
  buildCrossResourceRelationships,
  findExistingResourceMatch,
} from './resourceEngine';
import {
  collectUnifiedAnnotations,
  filterUnifiedAnnotationsForNote,
} from './unifiedAnnotationEngine';
import { buildResourceBridgeCatalog } from './resourceBridgeEngine';
import {
  autoBuildQuestFromTopicResources,
  buildQuestLaunchPlan,
} from './canvasQuestEngine';
import { getResourceCountsSummary } from './dashboardHelpers';
import type {
  FlashcardDeck,
  McqDeck,
  StudyNote,
  StudyResource,
  SyllabusTopic,
} from '../types/study';

// ── Phase 5 Upgrade H: AI Routing, SSE Stream & Abort Resilience ──

test('SSE parser handles chunk splits, comments, reset, meta, [DONE], and trailing tail without newline', () => {
  const state = createSseLineParserState();
  const texts: string[] = [];
  let resets = 0;
  let capturedMeta: AiStreamExecutionMeta | undefined;

  const handlers = {
    onText: (delta: string) => texts.push(delta),
    onReset: () => {
      resets += 1;
      texts.length = 0;
    },
    onMeta: (m: AiStreamExecutionMeta) => {
      capturedMeta = m;
    },
  };

  // Split right in the middle of a JSON data frame + heartbeat comment
  feedSseTextChunk(': heartbeat\n\ndata: {"text":"Stub"}\n\ndata: {"re', state, handlers);
  assert.deepEqual(texts, ['Stub']);
  assert.equal(state.emittedNonEmptyText, true);

  feedSseTextChunk('set":true}\n\ndata: {"text":"Clean ', state, handlers);
  assert.equal(resets, 1);
  assert.deepEqual(texts, []); // Tail fragment stays buffered until newline arrives

  // Complete split line + flush tail with no trailing newline
  feedSseTextChunk('Output"}\n\ndata: {"meta":{"usedModel":"gemini-4-hydrogen","usedKeySlot":2,"fallbackNotes":["Switched"]}}\n\ndata: [DONE]', state, handlers);
  assert.equal(state.doneReceived, false); // [DONE] had no trailing \n yet
  flushSseLineBuffer(state, handlers);

  assert.equal(state.doneReceived, true);
  assert.equal(state.emittedNonEmptyText, true);
  assert.deepEqual(texts, ['Clean Output']);
  assert.deepEqual(capturedMeta, {
    usedModel: 'gemini-4-hydrogen',
    usedKeySlot: 2,
    fallbackNotes: ['Switched'],
  });
});

test('SSE parser ignores invalid JSON heartbeats and throws explicit stream error frames', () => {
  const state = createSseLineParserState();
  const texts: string[] = [];
  const handlers = { onText: (d: string) => texts.push(d) };

  feedSseTextChunk('data: {malformed-proxy-fragment\n\ndata: {"text":"OK"}\n\n', state, handlers);
  assert.deepEqual(texts, ['OK']);

  assert.throws(
    () => feedSseTextChunk('data: {"error":"Quota exceeded across all configured keys."}\n\n', state, handlers),
    /Quota exceeded across all configured keys/
  );
});

test('createNotesStreamBuffer withholds blank/refusal stubs until substantive HTML begins and supports clean reset', () => {
  const released: string[] = [];
  const buf = createNotesStreamBuffer(isGeneratedNotesBlank, (chunk) => released.push(chunk));

  buf.push('<p>Sorry');
  buf.push(' short</p>');
  assert.equal(buf.hasReleased(), false);
  assert.deepEqual(released, []);

  // Retry scenario resets buffer cleanly with zero leakage of the short stub
  buf.reset();
  assert.equal(buf.hasReleased(), false);
  assert.equal(buf.getCollected(), '');

  buf.push('<h1>Consolidated Financial Statements (Ind AS 110)</h1>');
  buf.push('<p>Control exists when investor has power over investee, exposure to variable returns, and ability to use power to affect returns.</p>');
  assert.equal(buf.hasReleased(), true);
  assert.equal(released.join('').includes('Ind AS 110'), true);
  assert.equal(released.join('').includes('Sorry'), false);

  // Subsequent delta streams immediately once released
  buf.push('<ul><li>Goodwill = Cost - Share of Net Assets</li></ul>');
  assert.equal(released.at(-1), '<ul><li>Goodwill = Cost - Share of Net Assets</li></ul>');
});

test('parseStructuredJsonReply strips code fences and extracts embedded JSON arrays/objects safely', () => {
  const fencedArr = 'Here are your cards:\n```json\n[{"question":"Q1","answer":"A1"}]\n```\nHope this helps!';
  assert.deepEqual(parseStructuredJsonReply(fencedArr, []), [{ question: 'Q1', answer: 'A1' }]);

  const embeddedObj = 'Output: {"questions":[{"question":"2+2?","options":["3","4","5","6"],"correctIndex":1,"explanation":"4"}]} done';
  const parsed = parseStructuredJsonReply<{ questions: Array<{ correctIndex: number }> }>(embeddedObj, { questions: [] });
  assert.equal(parsed.questions.length, 1);
  assert.equal(parsed.questions[0].correctIndex, 1);

  assert.deepEqual(parseStructuredJsonReply('not valid json', { ok: false }), { ok: false });
});

test('createRequestAbortScope propagates caller cancellation and cleans up cleanly', () => {
  const external = new AbortController();
  const scope = createRequestAbortScope(external.signal, 10_000);
  assert.equal(scope.signal.aborted, false);
  assert.equal(scope.didTimeout(), false);

  external.abort(new Error('User cancelled'));
  assert.equal(scope.signal.aborted, true);
  assert.equal(scope.didTimeout(), false);
  scope.cleanup();

  // Already-aborted caller signal starts aborted synchronously
  const preAborted = new AbortController();
  preAborted.abort();
  const immediateScope = createRequestAbortScope(preAborted.signal, 10_000);
  assert.equal(immediateScope.signal.aborted, true);
  immediateScope.cleanup();
});

test('classifyGeminiError treats AbortError as fatal and executeWithGeminiFallback aborts without fallback/retries', async () => {
  resetGeminiCooldowns();
  const abortErr = Object.assign(new Error('The user aborted a request.'), { name: 'AbortError' });
  assert.equal(classifyGeminiError(abortErr), 'fatal');

  const ctrl = new AbortController();
  let calls = 0;

  await assert.rejects(
    executeWithGeminiFallback({
      keys: [
        { apiKey: 'AIzaTestKey1111', slot: 1, models: ['gemini-4-hydrogen', 'gemini-3.7-flash'] },
        { apiKey: 'AIzaTestKey2222', slot: 2, models: ['gemini-4-hydrogen'] },
      ],
      models: ['gemini-4-hydrogen'],
      signal: ctrl.signal,
      respectCooldowns: false,
      run: async () => {
        calls += 1;
        ctrl.abort();
        throw new Error('Transient error during abort');
      },
    }),
    (err: Error) => err.name === 'AbortError'
  );

  // Must NOT rotate to second model or second key once aborted!
  assert.equal(calls, 1);
});

// ── Phase 5 Upgrade I: Android Native WebView Visibility & Lifecycle Cleanup ──

test('resolveGlobalNativeWebViewHideState keeps Web iframes visible behind AI Assist while hiding Android native WebViews', () => {
  const base = {
    activeSection: 'canvas',
    settingsModalOpen: false,
    backupModalOpen: false,
    geminiVaultOpen: false,
    pomodoroOverlayOpen: false,
    launchpadMode: 'closed',
    windowNavigatorOpen: false,
    canvasOverlayOpen: false,
    externalOverlayOpen: false,
    themePopoverOpen: false,
    appLocked: false,
    aiDrawerOpen: false,
    nativeMenuOverlayLocked: false,
    layoutTransformActive: false,
    appBackgrounded: false,
  };

  // Normal Canvas foreground -> both visible
  assert.deepEqual(resolveGlobalNativeWebViewHideState(base), {
    occludedByModal: false,
    shouldHideAllNative: false,
  });

  // Contextual AI Drawer open -> Web remains visible for blurred backdrop, Android native MUST hide
  assert.deepEqual(resolveGlobalNativeWebViewHideState({ ...base, aiDrawerOpen: true }), {
    occludedByModal: false,
    shouldHideAllNative: true,
  });

  // Privacy Lock or Theme Popover open -> both occluded and native hidden
  assert.deepEqual(resolveGlobalNativeWebViewHideState({ ...base, appLocked: true }), {
    occludedByModal: true,
    shouldHideAllNative: true,
  });
  assert.deepEqual(resolveGlobalNativeWebViewHideState({ ...base, themePopoverOpen: true }), {
    occludedByModal: true,
    shouldHideAllNative: true,
  });
});

test('resolveSlotNativeWebViewAction prevents popping above AI Assist and resyncs cleanly when overlay closes', () => {
  const common = {
    useNativeWebView: true,
    isVisible: true,
    hasSlotRect: true,
    occludedByModal: false,
    aiDrawerOpen: false,
    nativeOverlayLocked: false,
    layoutTransformActive: false,
    appBackgrounded: false,
    interactive: true,
    embedSrc: 'https://www.google.com',
    clippedVisible: true,
    activeNativeKey: 'inner-tab-1',
    targetNativeKey: 'inner-tab-1',
    lastSyncSig: 'sig-1',
    nextSyncSig: 'sig-1',
  };

  // Must return 'hide' (NOT 'sync' or 'skip') while AI Drawer is open during 2.2s measure() ticks!
  const duringAiDrawer = resolveSlotNativeWebViewAction({ ...common, aiDrawerOpen: true });
  assert.deepEqual(duringAiDrawer, {
    kind: 'hide',
    keysToHide: ['inner-tab-1'],
  });

  // Must also return 'hide' while app is backgrounded or overlay lock is held
  assert.equal(resolveSlotNativeWebViewAction({ ...common, appBackgrounded: true }).kind, 'hide');
  assert.equal(resolveSlotNativeWebViewAction({ ...common, nativeOverlayLocked: true }).kind, 'hide');

  // After drawer closes / Android resumes, host clears lastSyncSig -> same coordinates MUST trigger 'sync'
  const afterResume = resolveSlotNativeWebViewAction({
    ...common,
    activeNativeKey: null,
    lastSyncSig: '',
  });
  assert.deepEqual(afterResume, {
    kind: 'sync',
    hidePreviousKey: null,
    syncKey: 'inner-tab-1',
    syncSig: 'sig-1',
  });

  // Switching inner tabs hides previous native session and syncs new one
  const switched = resolveSlotNativeWebViewAction({
    ...common,
    activeNativeKey: 'inner-tab-1',
    targetNativeKey: 'inner-tab-2',
    nextSyncSig: 'sig-2',
  });
  assert.deepEqual(switched, {
    kind: 'sync',
    hidePreviousKey: 'inner-tab-1',
    syncKey: 'inner-tab-2',
    syncSig: 'sig-2',
  });
});

test('resolveNativeTabCleanupKeys deduplicates keys and preserves popped-out transferred inner tabs', () => {
  const plan = resolveNativeTabCleanupKeys({
    tabId: 'web-main',
    persistedInnerIds: ['web-main::tab-1', 'web-main::tab-2'],
    activeNativeKey: 'web-main::tab-2',
    prefix: 'web-main::',
    isTransferred: (key) => key === 'web-main::tab-1',
  });

  assert.deepEqual(plan.individualKeysToClose, ['web-main::tab-2', 'web-main']);
  assert.equal(plan.closePrefix, true);
});

test('resolveGlobalNativeWebViewHideState keeps stage visible in non-modal Launchpad modes and hides only in modal mode', () => {
  const base = {
    activeSection: 'canvas',
    settingsModalOpen: false,
    backupModalOpen: false,
    geminiVaultOpen: false,
    pomodoroOverlayOpen: false,
    launchpadMode: 'closed',
    windowNavigatorOpen: false,
    canvasOverlayOpen: false,
    externalOverlayOpen: false,
    themePopoverOpen: false,
    appLocked: false,
    aiDrawerOpen: false,
    nativeMenuOverlayLocked: false,
    layoutTransformActive: false,
    appBackgrounded: false,
  };

  for (const mode of ['floating', 'split', 'docked']) {
    assert.deepEqual(resolveGlobalNativeWebViewHideState({ ...base, launchpadMode: mode }), {
      occludedByModal: false,
      shouldHideAllNative: false,
    });
  }

  assert.deepEqual(resolveGlobalNativeWebViewHideState({ ...base, launchpadMode: 'modal' }), {
    occludedByModal: true,
    shouldHideAllNative: true,
  });
});

test('Pure study engines ignore soft-deleted (trashed) resources, notes, flashcards, and MCQs', () => {
  const now = Date.now();
  const topic: SyllabusTopic = {
    id: 'top-1',
    subjectId: 'sub-1',
    unit: 'Unit 1',
    chapter: 'Consolidation',
    hours: 4,
    weightage: 'A',
    difficulty: 'medium',
    assignedDate: '2026-12-14',
    completed: false,
    completionDate: '',
    revisionLevel: 0,
    revisionDates: [],
    revisionHistory: [],
  };

  const activeRes: StudyResource = {
    id: 'res-active',
    kind: 'pdf',
    title: 'Active PDF',
    url: 'https://example.com/active.pdf',
    subjectId: 'sub-1',
    topicId: 'top-1',
    pinned: false,
    tags: [],
    annotations: [
      {
        id: 'ann-1',
        page: 1,
        kind: 'highlight',
        xPct: 10,
        yPct: 10,
        wPct: 20,
        hPct: 5,
        color: '#facc15',
        excerptText: 'Active excerpt',
        createdAt: now,
      },
    ],
    createdAt: now,
    updatedAt: now,
  };

  const trashedRes: StudyResource = {
    ...activeRes,
    id: 'res-trashed',
    title: 'Trashed PDF',
    url: 'https://example.com/trashed.pdf',
    trashed: true,
    annotations: [
      {
        id: 'ann-trash',
        page: 2,
        kind: 'highlight',
        xPct: 10,
        yPct: 10,
        wPct: 20,
        hPct: 5,
        color: '#facc15',
        excerptText: 'Trashed excerpt',
        createdAt: now,
      },
    ],
  };

  const activeNote: StudyNote = {
    id: 'note-active',
    title: 'Active Note',
    contentHtml: '<p>Hello</p>',
    plainText: 'Hello',
    subjectId: 'sub-1',
    topicId: 'top-1',
    paperStyle: 'paper-mode-blank',
    starred: false,
    pinned: false,
    archived: false,
    trashed: false,
    updatedAt: now,
  };

  const trashedFc: FlashcardDeck = {
    id: 'fc-trashed',
    title: 'Trashed Deck',
    subjectId: 'sub-1',
    topicId: 'top-1',
    cards: [
      {
        id: 'c1',
        question: 'Q',
        answer: 'A',
        intervalDays: 1,
        easeFactor: 2.5,
        repetitions: 0,
        nextDueDate: '2026-12-15',
      },
    ],
    trashed: true,
    updatedAt: now,
  };

  const trashedMcq: McqDeck = {
    id: 'mcq-trashed',
    title: 'Trashed MCQ',
    subjectId: 'sub-1',
    topicId: 'top-1',
    questions: [
      {
        id: 'q1',
        caseScenario: '',
        question: 'Q',
        options: ['A', 'B', 'C', 'D'],
        correctAnswer: 'A',
        explanation: 'A is right',
      },
    ],
    trashed: true,
    updatedAt: now,
  };

  // findExistingResourceMatch skips trashed
  assert.equal(findExistingResourceMatch([trashedRes, activeRes], { url: trashedRes.url }), null);
  assert.equal(findExistingResourceMatch([trashedRes, activeRes], { url: activeRes.url })?.id, 'res-active');

  // buildCrossResourceRelationships skips trashed items
  const graph = buildCrossResourceRelationships({
    resources: [activeRes, trashedRes],
    notes: [activeNote],
    flashcards: [trashedFc],
    mcqs: [trashedMcq],
  });
  const noteRels = graph.byId.get('note-active') || [];
  assert.equal(noteRels.some((r) => r.id === 'res-trashed' || r.id === 'fc-trashed' || r.id === 'mcq-trashed'), false);
  assert.equal(noteRels.some((r) => r.id === 'res-active'), true);

  // collectUnifiedAnnotations & filterUnifiedAnnotationsForNote skip trashed resources
  const anns = collectUnifiedAnnotations({
    resources: [activeRes, trashedRes],
    notes: [activeNote],
  });
  assert.equal(anns.some((a) => a.sourceResourceId === 'res-trashed'), false);
  const noteAnns = filterUnifiedAnnotationsForNote({
    allAnnotations: anns,
    note: activeNote,
    resources: [activeRes, trashedRes],
  });
  assert.equal(noteAnns.length, 1);
  assert.equal(noteAnns[0].sourceResourceId, 'res-active');

  // buildResourceBridgeCatalog skips trashed resources, flashcards, MCQs
  const catalog = buildResourceBridgeCatalog({
    resources: [activeRes, trashedRes],
    notes: [activeNote],
    subjects: [],
    topics: [topic],
    a4Sheets: [],
    flashcards: [trashedFc],
    mcqs: [trashedMcq],
  });
  assert.equal(catalog.some((i) => i.entityId === 'res-trashed' || i.entityId === 'fc-trashed' || i.entityId === 'mcq-trashed'), false);
  assert.equal(catalog.some((i) => i.entityId === 'res-active'), true);

  // Quest builder & launcher skip trashed items
  const quest = autoBuildQuestFromTopicResources({
    topic,
    resources: [activeRes, trashedRes],
    notes: [activeNote],
    flashcards: [trashedFc],
    mcqs: [trashedMcq],
  });
  assert.equal(quest.steps.some((s) => s.targetId === 'res-trashed' || s.targetId === 'fc-trashed' || s.targetId === 'mcq-trashed'), false);

  const launchTrashedRes = buildQuestLaunchPlan({
    quest,
    step: {
      id: 'st-trash',
      title: 'Trashed',
      kind: 'read',
      targetKind: 'resource',
      targetId: 'res-trashed',
      estimatedMins: 10,
      completed: false,
      order: 0,
    },
    resources: [activeRes, trashedRes],
    notes: [activeNote],
    flashcards: [trashedFc],
    mcqs: [trashedMcq],
  });
  assert.equal(launchTrashedRes.primary, null);

  // Dashboard counts summary excludes trashed resources
  const counts = getResourceCountsSummary([activeNote], [activeRes, trashedRes], []);
  assert.equal(counts.totalDocs, 1);
  assert.equal(counts.totalLinks, 0);
});
