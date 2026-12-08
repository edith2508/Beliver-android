import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GEMINI_MODEL_CATALOG,
  classifyGeminiError,
  executeWithGeminiFallback,
  normalizeGeminiKeys,
  resolveKeyCandidateOrder,
  resolveModelFallbackChain,
  resolveSelectedModelId,
} from './geminiEngine';

test('GEMINI_MODEL_CATALOG keeps imported 3.x models and latest Gemini 4 models with Free/Paid tiers', () => {
  const ids = GEMINI_MODEL_CATALOG.map((m) => m.id);
  for (const expected of [
    'gemini-4-hydrogen',
    'gemini-4-neon',
    'gemini-4-carbon',
    'gemini-3.7-flash',
    'gemini-3.6-flash',
    'gemini-3.5-flash',
    'gemini-3.5-flash-lite',
    'gemini-3.1-flash-lite',
  ]) {
    assert.ok(ids.includes(expected), `Missing model ${expected}`);
  }
  assert.ok(!ids.some((id) => id.includes('1.5') || id.includes('2.0')));
  assert.ok(GEMINI_MODEL_CATALOG.every((m) => m.tier === 'free' || m.tier === 'paid'));
  const neon = GEMINI_MODEL_CATALOG.find((m) => m.id === 'gemini-4-neon');
  const hydrogen = GEMINI_MODEL_CATALOG.find((m) => m.id === 'gemini-4-hydrogen');
  assert.equal(neon?.tier, 'paid');
  assert.equal(hydrogen?.tier, 'free');
});

test('normalizeGeminiKeys & resolveKeyCandidateOrder rotate circularly from active slot and include server fallback', () => {
  const keys = normalizeGeminiKeys(['k1', '', 'k3', 'k4']);
  assert.equal(keys.length, 5);
  assert.deepEqual(keys, ['k1', '', 'k3', 'k4', '']);

  const orderFromSlot3 = resolveKeyCandidateOrder(keys, 2, 'env-key');
  assert.deepEqual(orderFromSlot3, [
    { slot: 3, apiKey: 'k3' },
    { slot: 4, apiKey: 'k4' },
    { slot: 1, apiKey: 'k1' },
    { slot: 0, apiKey: 'env-key' },
  ]);
});

test('resolveSelectedModelId handles custom string and fallback chain honors user-configured sequence', () => {
  assert.equal(resolveSelectedModelId('custom', 'gemini-4-argon'), 'gemini-4-argon');
  assert.equal(resolveSelectedModelId('gemini-3.7-flash', ''), 'gemini-3.7-flash');
  const chain = resolveModelFallbackChain('gemini-3.7-flash');
  assert.equal(chain[0], 'gemini-3.7-flash');
  assert.equal(new Set(chain).size, chain.length);
  assert.ok(chain.includes('gemini-4-hydrogen'));

  const customChain = resolveModelFallbackChain('gemini-4-neon', [
    'gemini-3.5-flash-lite',
    'gemini-3.7-flash',
    'gemini-4-hydrogen',
  ]);
  assert.deepEqual(customChain, [
    'gemini-4-neon',
    'gemini-3.5-flash-lite',
    'gemini-3.7-flash',
    'gemini-4-hydrogen',
  ]);
});

test('classifyGeminiError distinguishes key quota/auth errors vs model unavailability', () => {
  assert.equal(classifyGeminiError(Object.assign(new Error('429 RESOURCE_EXHAUSTED quota exceeded'), { status: 429 })), 'key_limit');
  assert.equal(classifyGeminiError(new Error('API_KEY_INVALID')), 'key_limit');
  assert.equal(classifyGeminiError(Object.assign(new Error('models/gemini-3.9 is not found'), { status: 404 })), 'model');
  assert.equal(classifyGeminiError(new Error('Unsupported model for generateContent')), 'model');
  assert.equal(classifyGeminiError(new Error('Prompt text cannot be blank')), 'fatal');
});

test('executeWithGeminiFallback seamlessly switches backup key on quota error and backup model on model error', async () => {
  const attempts: Array<{ key: string; model: string }> = [];
  const keys = resolveKeyCandidateOrder(['bad-key-1', 'good-key-2', '', '', ''], 0);
  const models = ['broken-model-x', 'gemini-4-hydrogen'];

  const outcome = await executeWithGeminiFallback({
    keys,
    models,
    run: async (apiKey, modelId) => {
      attempts.push({ key: apiKey, model: modelId });
      if (apiKey === 'bad-key-1') {
        throw Object.assign(new Error('RESOURCE_EXHAUSTED: Quota limit exceeded'), { status: 429 });
      }
      if (modelId === 'broken-model-x') {
        throw Object.assign(new Error('Model broken-model-x not found'), { status: 404 });
      }
      return `OK:${apiKey}:${modelId}`;
    },
  });

  assert.equal(outcome.result, 'OK:good-key-2:gemini-4-hydrogen');
  assert.equal(outcome.usedKeySlot, 2);
  assert.equal(outcome.usedModel, 'gemini-4-hydrogen');
  assert.equal(outcome.fallbackNotes.length, 2);
  assert.deepEqual(attempts, [
    { key: 'bad-key-1', model: 'broken-model-x' },
    { key: 'good-key-2', model: 'broken-model-x' },
    { key: 'good-key-2', model: 'gemini-4-hydrogen' },
  ]);
});

test('classifyGeminiError & executeWithGeminiFallback handle 503 high-demand retries, model rotation, cooldowns, and paid->free fallback', async () => {
  const {
    isGeminiKeyInCooldown,
    resetGeminiCooldowns,
    resolveCompatibleThinkingLevel,
  } = await import('./geminiEngine');

  resetGeminiCooldowns();

  // Thinking level clamping never emits unsupported levels per model
  assert.equal(resolveCompatibleThinkingLevel('gemini-3.1-flash-lite', 'fast', false), 'MINIMAL');
  assert.equal(resolveCompatibleThinkingLevel('gemini-4-carbon', 'deep', true), 'HIGH');
  assert.equal(resolveCompatibleThinkingLevel('gemini-4-neon', 'deep', true), 'XHIGH');

  assert.equal(
    classifyGeminiError(Object.assign(new Error('This model is currently experiencing high demand. Please try again.'), { status: 503 })),
    'transient_demand'
  );

  // Paid model hitting billing restriction falls back to free model on SAME key before changing keys
  const billingAttempts: string[] = [];
  const billingRes = await executeWithGeminiFallback({
    keys: [{ slot: 1, apiKey: 'free-key-1' }, { slot: 2, apiKey: 'backup-key-2' }],
    models: ['gemini-4-neon', 'gemini-4-hydrogen'],
    maxTransientRetries: 0,
    retryBaseDelayMs: 0,
    respectCooldowns: false,
    run: async (apiKey, modelId) => {
      billingAttempts.push(`${apiKey}:${modelId}`);
      if (modelId === 'gemini-4-neon') {
        throw Object.assign(new Error('Permission denied: billing required for paid tier'), { status: 403 });
      }
      return `OK:${apiKey}:${modelId}`;
    },
  });
  assert.equal(billingRes.result, 'OK:free-key-1:gemini-4-hydrogen');
  assert.deepEqual(billingAttempts, [
    'free-key-1:gemini-4-neon',
    'free-key-1:gemini-4-hydrogen',
  ]);

  // High-demand 503 retries on same model then rotates to fallback model cleanly
  let tries = 0;
  const highDemandRes = await executeWithGeminiFallback({
    keys: [{ slot: 1, apiKey: 'k-main' }, { slot: 2, apiKey: 'k-backup' }],
    models: ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'],
    maxTransientRetries: 1,
    retryBaseDelayMs: 1,
    run: async (_apiKey, modelId) => {
      tries += 1;
      if (modelId === 'gemini-4-hydrogen') {
        throw Object.assign(new Error('503 UNAVAILABLE: experiencing high demand'), { status: 503 });
      }
      return `Recovered:${modelId}`;
    },
  });
  assert.equal(highDemandRes.result, 'Recovered:gemini-3.1-flash-lite');
  assert.equal(tries, 3); // 1 initial + 1 retry on hydrogen, then 1 success on 3.1-flash-lite
  assert.equal(isGeminiKeyInCooldown('k-main'), false);
});

