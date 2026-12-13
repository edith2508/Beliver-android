import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLiveKeyModelFallbackPlan,
  executeWithGeminiFallback,
  normalizeKeyFallbackOrder,
  normalizePerKeyModelSequences,
  resetGeminiCooldowns,
  resolveKeyCandidateOrder,
} from './geminiEngine';
import {
  analyzeMasterNotesSources,
  buildYoutubeContextPayload,
  cleanGeneratedNotesHtml,
  isGeneratedNotesBlank,
  resolveCanonicalYoutubeUrl,
} from './aiAssistEngine';

// ── Item #11: Custom API Key Fallback Order + Per-Key Model Sequences ──

test('normalizeKeyFallbackOrder and normalizePerKeyModelSequences sanitize and preserve exact user sequence', () => {
  assert.deepEqual(normalizeKeyFallbackOrder([3, 1, 3, 99, 0]), [3, 1, 0, 2, 4]);
  assert.deepEqual(normalizeKeyFallbackOrder(undefined), [0, 1, 2, 3, 4]);

  const seqs = normalizePerKeyModelSequences({
    0: ['gemini-4-neon', 'gemini-1.5-pro', 'gemini-3.7-flash', 'gemini-4-neon'],
    2: ['gemini-3.5-flash-lite', 'gemini-2.0-flash'],
  });
  assert.deepEqual(seqs[0], ['gemini-4-neon', 'gemini-3.7-flash']);
  assert.deepEqual(seqs[2], ['gemini-3.5-flash-lite']);
  assert.equal(seqs[1], undefined);
});

test('resolveKeyCandidateOrder and executeWithGeminiFallback follow custom Key order and per-key model sequences', async () => {
  resetGeminiCooldowns();
  const keys = ['AIzaKeySlot1', '', 'AIzaKeySlot3', 'AIzaKeySlot4', ''];
  const customKeyOrder = [2, 0, 3, 1, 4]; // Key #3 -> Key #1 -> Key #4
  const perKeyModels = {
    2: ['gemini-4-neon', 'gemini-3.7-flash'],
    0: ['gemini-3.5-flash-lite', 'gemini-4-hydrogen'],
  };

  const candidates = resolveKeyCandidateOrder(keys, 0, undefined, customKeyOrder, perKeyModels);
  assert.deepEqual(
    candidates.map((c) => ({ slot: c.slot, models: c.models })),
    [
      { slot: 3, models: ['gemini-4-neon', 'gemini-3.7-flash'] },
      { slot: 1, models: ['gemini-3.5-flash-lite', 'gemini-4-hydrogen'] },
      { slot: 4, models: undefined },
    ]
  );

  const attempts: string[] = [];
  const res = await executeWithGeminiFallback({
    keys: candidates,
    models: ['gemini-4-hydrogen'],
    respectCooldowns: false,
    run: async (apiKey, modelId) => {
      attempts.push(`${apiKey}:${modelId}`);
      // Key #3 fails model 404 on gemini-4-neon -> switches to Key #3's second model gemini-3.7-flash
      if (apiKey === 'AIzaKeySlot3' && modelId === 'gemini-4-neon') {
        throw Object.assign(new Error('Model not found'), { status: 404 });
      }
      // Key #3 hits 429 quota on gemini-3.7-flash -> switches to Key #1 starting at Key #1's #1 model (gemini-3.5-flash-lite)
      if (apiKey === 'AIzaKeySlot3' && modelId === 'gemini-3.7-flash') {
        throw Object.assign(new Error('RESOURCE_EXHAUSTED quota'), { status: 429 });
      }
      return 'SUCCESS';
    },
  });

  assert.equal(res.result, 'SUCCESS');
  assert.equal(res.usedKeySlot, 1);
  assert.equal(res.usedModel, 'gemini-3.5-flash-lite');
  assert.deepEqual(attempts, [
    'AIzaKeySlot3:gemini-4-neon',
    'AIzaKeySlot3:gemini-3.7-flash',
    'AIzaKeySlot1:gemini-3.5-flash-lite',
  ]);

  const plan = buildLiveKeyModelFallbackPlan({
    keys,
    keyFallbackOrder: customKeyOrder,
    perKeyModelSequences: perKeyModels,
    globalModels: ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'],
  });
  assert.equal(plan[0].slotNumber, 3);
  assert.deepEqual(plan[0].models, ['gemini-4-neon', 'gemini-3.7-flash']);
  assert.equal(plan[1].slotNumber, 1);
  assert.deepEqual(plan[1].models, ['gemini-3.5-flash-lite', 'gemini-4-hydrogen']);
  assert.equal(plan[2].slotNumber, 4);
  assert.deepEqual(plan[2].models, ['gemini-4-hydrogen', 'gemini-3.1-flash-lite']);
});

// ── Item #15: Canvas AI Assist real YouTube link + opt-in timestamp (default OFF) ──

test('resolveCanonicalYoutubeUrl normalizes watch, short, embed, and entityId without accidental timestamps', () => {
  assert.equal(
    resolveCanonicalYoutubeUrl('https://youtu.be/dQw4w9WgXcQ?t=45'),
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ'
  );
  assert.equal(
    resolveCanonicalYoutubeUrl('https://www.youtube.com/embed/dQw4w9WgXcQ?start=120'),
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ'
  );
  assert.equal(
    resolveCanonicalYoutubeUrl('', 'dQw4w9WgXcQ'),
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ'
  );
});

test('buildYoutubeContextPayload sends actual YouTube link WITHOUT timestamp by default and includes timestamp ONLY when opted in', () => {
  const defaultOff = buildYoutubeContextPayload({
    title: 'AS 21 Consolidated Financial Statements',
    url: 'https://youtu.be/abcDEF12345?t=99',
    currentSeconds: 185,
    includeTimestamp: false,
  });
  assert.equal(defaultOff.canonicalUrl, 'https://www.youtube.com/watch?v=abcDEF12345');
  assert.equal(defaultOff.effectiveUrl, 'https://www.youtube.com/watch?v=abcDEF12345');
  assert.ok(defaultOff.content.includes('https://www.youtube.com/watch?v=abcDEF12345'));
  assert.ok(!defaultOff.content.includes('Playback Timestamp'));
  assert.ok(!defaultOff.content.includes('t=185'));

  const optedIn = buildYoutubeContextPayload({
    title: 'AS 21 Consolidated Financial Statements',
    url: 'https://youtu.be/abcDEF12345',
    currentSeconds: 185,
    includeTimestamp: true,
  });
  assert.equal(optedIn.effectiveUrl, 'https://www.youtube.com/watch?v=abcDEF12345&t=185s');
  assert.ok(optedIn.content.includes('https://www.youtube.com/watch?v=abcDEF12345&t=185s'));
  assert.ok(optedIn.content.includes('03:05'));
});

// ── Item #17: Master Notes Studio zero-blank detection + unreadable source diagnostics ──

test('cleanGeneratedNotesHtml and isGeneratedNotesBlank strip fences and detect blank outputs accurately', () => {
  assert.equal(cleanGeneratedNotesHtml('```html\n<h1>Hello</h1>\n```'), '<h1>Hello</h1>');
  assert.equal(isGeneratedNotesBlank(''), true);
  assert.equal(isGeneratedNotesBlank('```html\n<div>   </div>\n```'), true);
  assert.equal(isGeneratedNotesBlank('<p>Short stub</p>'), true);
  assert.equal(
    isGeneratedNotesBlank('<h1>Goodwill Calculation</h1><p>Cost of investment minus parent share of net identifiable assets at acquisition date.</p>'),
    false
  );
});

test('analyzeMasterNotesSources flags unreadable YouTube/Drive/empty-PDF sources and enables internet knowledge fallback', () => {
  const ytAndDrive = analyzeMasterNotesSources([
    {
      id: 'canvas:yt1',
      label: 'Split 1: Polity Lecture',
      kind: 'canvas-youtube',
      content: 'YouTube Lecture Link: https://www.youtube.com/watch?v=abcDEF12345',
    },
    {
      id: 'canvas:doc1',
      label: 'Split 2: Scanned Notes.pdf',
      kind: 'canvas-doc',
      content: 'Scanned Notes.pdf\nCurrent PDF Page: 1',
    },
  ]);

  assert.equal(ytAndDrive.unreadableCount, 2);
  assert.equal(ytAndDrive.readableCount, 0);
  assert.equal(ytAndDrive.shouldFallbackToInternetKnowledge, true);
  assert.ok(ytAndDrive.summaryNotice.toLowerCase().includes('internet'));

  const richNote = analyzeMasterNotesSources([
    {
      id: 'note:1',
      label: 'Active Note: Monetary Policy',
      kind: 'note',
      content:
        'Monetary policy is administered by the Reserve Bank of India through repo rate, reverse repo rate, CRR, SLR, and Open Market Operations to maintain price stability while supporting economic growth across fiscal cycles.',
    },
  ]);
  assert.equal(richNote.unreadableCount, 0);
  assert.equal(richNote.readableCount, 1);
  assert.equal(richNote.shouldFallbackToInternetKnowledge, false);
});
