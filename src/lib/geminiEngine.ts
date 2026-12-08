export interface GeminiModelCatalogEntry {
  id: string;
  name: string;
  series: '4.0' | '3.7' | '3.6' | '3.5' | '3.1';
  tier: 'free' | 'paid';
  badge: string;
  description: string;
}

export const GEMINI_MODEL_CATALOG: GeminiModelCatalogEntry[] = [
  {
    id: 'gemini-4-hydrogen',
    name: 'Gemini 4 Hydrogen (Flash)',
    series: '4.0',
    tier: 'free',
    badge: 'Default Fast',
    description: 'High-speed balanced model for chat, notes, flashcards & MCQs.',
  },
  {
    id: 'gemini-4-neon',
    name: 'Gemini 4 Neon (Pro)',
    series: '4.0',
    tier: 'paid',
    badge: 'Complex STEM',
    description: 'Deep analytical reasoning for mock paper synthesis & case studies.',
  },
  {
    id: 'gemini-4-carbon',
    name: 'Gemini 4 Carbon',
    series: '4.0',
    tier: 'paid',
    badge: 'Deep Think',
    description: 'Maximum reasoning depth for multi-step legal/tax & audit evaluation.',
  },
  {
    id: 'gemini-4-argon',
    name: 'Gemini 4 Argon',
    series: '4.0',
    tier: 'paid',
    badge: 'Frontier',
    description: 'Extended synthesis capacity for dense reference packs.',
  },
  {
    id: 'gemini-3.7-flash',
    name: 'Gemini 3.7 Flash',
    series: '3.7',
    tier: 'free',
    badge: 'Imported 3.7',
    description: 'Classic BELIVER 3.7 Flash study & quick-notes engine.',
  },
  {
    id: 'gemini-3.6-flash',
    name: 'Gemini 3.6 Flash',
    series: '3.6',
    tier: 'free',
    badge: 'Imported 3.6',
    description: 'Reliable 3.6 Flash model from imported BELIVER catalog.',
  },
  {
    id: 'gemini-3.5-flash',
    name: 'Gemini 3.5 Flash',
    series: '3.5',
    tier: 'free',
    badge: 'Imported 3.5',
    description: 'Balanced 3.5 Flash fallback tier.',
  },
  {
    id: 'gemini-3.5-flash-lite',
    name: 'Gemini 3.5 Flash Lite',
    series: '3.5',
    tier: 'free',
    badge: 'Lite 3.5',
    description: 'Ultra-lightweight high-throughput 3.5 tier.',
  },
  {
    id: 'gemini-3.1-flash-lite',
    name: 'Gemini 3.1 Flash Lite',
    series: '3.1',
    tier: 'free',
    badge: 'Lite',
    description: 'Low-latency Flash Lite fallback option.',
  },
];

export const DEFAULT_GEMINI_MODEL_ID = 'gemini-4-hydrogen';
export const DEFAULT_GEMINI_FALLBACK_ORDER: string[] = [
  'gemini-4-hydrogen',
  'gemini-3.1-flash-lite',
  'gemini-4-neon',
  'gemini-4-carbon',
  'gemini-4-argon',
];
export const GEMINI_KEY_SLOT_COUNT = 5;

export type GeminiCompatibleThinkingLevel = 'MINIMAL' | 'LOW' | 'MEDIUM' | 'HIGH' | 'XHIGH';

export interface GeminiClientRuntimeConfig {
  model: string;
  customModel: string;
  keys: string[];
  activeKeyIndex: number;
  fallbackOrder?: string[];
}

export interface KeyCandidate {
  slot: number; // 1..5 for user slots, 0 for server fallback env
  apiKey: string;
}

export type GeminiErrorCategory = 'key_limit' | 'model' | 'transient_demand' | 'fatal';

const KEY_COOLDOWN_UNTIL = new Map<string, number>();

export function markGeminiKeyCooldown(apiKey: string, durationMs = 45_000): void {
  const k = (apiKey || '').trim();
  if (!k) return;
  KEY_COOLDOWN_UNTIL.set(k, Date.now() + Math.max(1_000, durationMs));
}

export function isGeminiKeyInCooldown(apiKey: string, nowMs = Date.now()): boolean {
  const k = (apiKey || '').trim();
  if (!k) return false;
  const until = KEY_COOLDOWN_UNTIL.get(k);
  if (!until) return false;
  if (nowMs >= until) {
    KEY_COOLDOWN_UNTIL.delete(k);
    return false;
  }
  return true;
}

export function resetGeminiCooldowns(): void {
  KEY_COOLDOWN_UNTIL.clear();
}

export function isPaidGeminiModel(modelId: string): boolean {
  const id = (modelId || '').trim().toLowerCase();
  const entry = GEMINI_MODEL_CATALOG.find((m) => m.id === id);
  if (entry) return entry.tier === 'paid';
  return id.includes('neon') || id.includes('carbon') || id.includes('argon') || id.includes('pro');
}

export function isFreeGeminiModel(modelId: string): boolean {
  return !isPaidGeminiModel(modelId);
}

/**
 * Clamp thinking levels to the exact levels supported by each Gemini model so
 * requests never fail with 400 INVALID_ARGUMENT due to an unsupported ThinkingLevel.
 */
export function resolveCompatibleThinkingLevel(
  modelId: string,
  mode: 'fast' | 'auto' | 'deep',
  isComplexTask = false
): GeminiCompatibleThinkingLevel {
  const id = (modelId || '').trim().toLowerCase();

  // Lite models: MINIMAL | LOW | MEDIUM | HIGH (never XHIGH)
  if (id.includes('flash-lite') || id.includes('lite')) {
    if (mode === 'fast') return 'MINIMAL';
    if (mode === 'deep') return isComplexTask ? 'HIGH' : 'MEDIUM';
    return isComplexTask ? 'MEDIUM' : 'LOW';
  }

  // Gemini 4 Hydrogen / Neon: LOW | MEDIUM | HIGH | XHIGH
  if (id === 'gemini-4-hydrogen' || id === 'gemini-4-neon') {
    if (mode === 'fast') return 'LOW';
    if (mode === 'deep') return isComplexTask && id === 'gemini-4-neon' ? 'XHIGH' : 'HIGH';
    return isComplexTask ? 'HIGH' : 'MEDIUM';
  }

  // Carbon / Argon / other Pro & 3.x Flash models: LOW | MEDIUM | HIGH (clamp XHIGH/MINIMAL safely)
  if (mode === 'fast') return 'LOW';
  if (mode === 'deep') return 'HIGH';
  return isComplexTask ? 'HIGH' : 'MEDIUM';
}

export function normalizeGeminiKeys(raw?: unknown): string[] {
  const arr = Array.isArray(raw) ? raw : [];
  return Array.from({ length: GEMINI_KEY_SLOT_COUNT }, (_, idx) => {
    const val = arr[idx];
    return typeof val === 'string' ? val.trim() : '';
  });
}

export function normalizeFallbackOrder(raw?: unknown): string[] {
  const arr = Array.isArray(raw)
    ? raw.filter((item): item is string => typeof item === 'string' && Boolean(item.trim())).map((s) => s.trim())
    : [];
  const valid = arr.filter((id) => !id.includes('1.5') && !id.includes('2.0'));
  if (valid.length === 0) return [...DEFAULT_GEMINI_FALLBACK_ORDER];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const id of valid) {
    if (!seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  }
  return out;
}

export function clampGeminiKeyIndex(index: unknown): number {
  const num = Number(index);
  if (!Number.isFinite(num)) return 0;
  return Math.max(0, Math.min(GEMINI_KEY_SLOT_COUNT - 1, Math.floor(num)));
}

export function resolveSelectedModelId(model?: string, customModel?: string): string {
  const raw = (model || '').trim();
  if (raw === 'custom') {
    const custom = (customModel || '').trim();
    return custom || DEFAULT_GEMINI_MODEL_ID;
  }
  return raw || DEFAULT_GEMINI_MODEL_ID;
}

export function resolveModelFallbackChain(primaryModel: string, customFallbackOrder?: unknown): string[] {
  const cleanPrimary = (primaryModel || '').trim() || DEFAULT_GEMINI_MODEL_ID;
  const baseOrder = customFallbackOrder !== undefined
    ? normalizeFallbackOrder(customFallbackOrder)
    : DEFAULT_GEMINI_FALLBACK_ORDER;
  const fallbackOrder = [cleanPrimary, ...baseOrder];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const m of fallbackOrder) {
    if (m && !seen.has(m)) {
      seen.add(m);
      out.push(m);
    }
  }
  return out;
}

export function resolveKeyCandidateOrder(
  keysInput?: unknown,
  activeIndexInput?: unknown,
  serverEnvKey?: string
): KeyCandidate[] {
  const keys = normalizeGeminiKeys(keysInput);
  const start = clampGeminiKeyIndex(activeIndexInput);
  const seenKeys = new Set<string>();
  const candidates: KeyCandidate[] = [];

  for (let offset = 0; offset < GEMINI_KEY_SLOT_COUNT; offset += 1) {
    const idx = (start + offset) % GEMINI_KEY_SLOT_COUNT;
    const k = keys[idx];
    if (k && !seenKeys.has(k)) {
      seenKeys.add(k);
      candidates.push({ slot: idx + 1, apiKey: k });
    }
  }

  const envTrimmed = (serverEnvKey || '').trim();
  if (envTrimmed && !seenKeys.has(envTrimmed)) {
    candidates.push({ slot: 0, apiKey: envTrimmed });
  }

  return candidates;
}

export function maskApiKey(key: string): string {
  const t = key.trim();
  if (!t) return 'Empty';
  if (t.length <= 10) return '••••••';
  return `${t.slice(0, 6)}••••${t.slice(-4)}`;
}

export function extractStatusCodeFromError(err: unknown): number | undefined {
  if (!err || typeof err !== 'object') return undefined;
  const rec = err as Record<string, unknown>;
  for (const k of ['status', 'statusCode', 'code']) {
    const val = rec[k];
    if (typeof val === 'number' && val >= 100 && val < 600) return val;
  }
  if (rec.cause && typeof rec.cause === 'object') {
    return extractStatusCodeFromError(rec.cause);
  }
  return undefined;
}

export function classifyGeminiError(err: unknown): GeminiErrorCategory {
  const status = extractStatusCodeFromError(err);
  const msg = (err instanceof Error ? err.message : String(err || '')).toLowerCase();

  // Key / Quota / Auth / Rate limit triggers
  if (
    status === 401 ||
    status === 403 ||
    status === 429 ||
    msg.includes('api_key_invalid') ||
    msg.includes('api key not valid') ||
    msg.includes('invalid api key') ||
    msg.includes('resource_exhausted') ||
    msg.includes('quota') ||
    msg.includes('rate limit') ||
    msg.includes('too many requests') ||
    msg.includes('permission_denied') ||
    msg.includes('permission denied') ||
    msg.includes('billing') ||
    msg.includes('unauthorized')
  ) {
    return 'key_limit';
  }

  // Transient server overload / high demand / network hiccup triggers (retried with backoff, then rotated)
  if (
    status === 503 ||
    status === 500 ||
    status === 502 ||
    status === 504 ||
    msg.includes('high demand') ||
    msg.includes('experiencing high demand') ||
    msg.includes('overloaded') ||
    msg.includes('unavailable') ||
    msg.includes('temporarily unavailable') ||
    msg.includes('try again') ||
    msg.includes('deadline') ||
    msg.includes('timeout') ||
    msg.includes('timed out') ||
    msg.includes('fetch failed') ||
    msg.includes('econnreset') ||
    msg.includes('socket hang up') ||
    msg.includes('network error') ||
    msg.includes('etimedout')
  ) {
    return 'transient_demand';
  }

  // Model unavailable / not found / unsupported / config incompatibility triggers
  if (
    status === 404 ||
    msg.includes('not_found') ||
    msg.includes('is not found') ||
    msg.includes('unknown model') ||
    msg.includes('unsupported model') ||
    msg.includes('model not supported') ||
    msg.includes('not supported for generatecontent') ||
    (msg.includes('thinking') && (msg.includes('invalid') || msg.includes('unsupported') || msg.includes('not supported'))) ||
    (msg.includes('model') && (msg.includes('not found') || msg.includes('invalid') || msg.includes('deprecated')))
  ) {
    return 'model';
  }

  return 'fatal';
}

export interface FallbackExecutionResult<T> {
  result: T;
  usedModel: string;
  usedKeySlot: number;
  fallbackNotes: string[];
}

function sleepMs(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function executeWithGeminiFallback<T>(params: {
  keys: KeyCandidate[];
  models: string[];
  run: (apiKey: string, modelId: string) => Promise<T>;
  maxTransientRetries?: number;
  retryBaseDelayMs?: number;
  respectCooldowns?: boolean;
}): Promise<FallbackExecutionResult<T>> {
  const {
    keys,
    models,
    run,
    maxTransientRetries = 2,
    retryBaseDelayMs = 450,
    respectCooldowns = true,
  } = params;
  if (keys.length === 0) {
    throw Object.assign(
      new Error('No Gemini API key configured. Open AI Keys & Model in the sidebar to add up to 5 keys.'),
      { statusCode: 401 }
    );
  }
  if (models.length === 0) {
    throw Object.assign(new Error('No Gemini model specified.'), { statusCode: 400 });
  }

  const orderedKeys = respectCooldowns
    ? [
        ...keys.filter((k) => !isGeminiKeyInCooldown(k.apiKey)),
        ...keys.filter((k) => isGeminiKeyInCooldown(k.apiKey)),
      ]
    : [...keys];

  const fallbackNotes: string[] = [];
  let lastError: unknown = null;
  let keyIdx = 0;
  let modelIdx = 0;
  const visitedPairs = new Set<string>();

  while (keyIdx < orderedKeys.length && modelIdx < models.length) {
    const pairKey = `${keyIdx}:${modelIdx}`;
    if (visitedPairs.has(pairKey)) {
      if (modelIdx + 1 < models.length) {
        modelIdx += 1;
      } else {
        keyIdx += 1;
        modelIdx = 0;
      }
      continue;
    }
    visitedPairs.add(pairKey);

    const keyCand = orderedKeys[keyIdx];
    const modelId = models[modelIdx];
    const keyLabel = keyCand.slot === 0 ? 'Server Key' : `Key #${keyCand.slot}`;

    let transientAttempt = 0;
    while (true) {
      try {
        const result = await run(keyCand.apiKey, modelId);
        return {
          result,
          usedModel: modelId,
          usedKeySlot: keyCand.slot,
          fallbackNotes,
        };
      } catch (err) {
        lastError = err;
        const category = classifyGeminiError(err);

        if (category === 'transient_demand') {
          if (transientAttempt < maxTransientRetries) {
            const jitter = Math.round(retryBaseDelayMs * 0.2 * Math.random());
            await sleepMs(retryBaseDelayMs * (transientAttempt + 1) + jitter);
            transientAttempt += 1;
            continue;
          }
          // Exhausted local backoff retries on this (key, model); rotate model then key
          if (modelIdx + 1 < models.length) {
            const nextModel = models[modelIdx + 1];
            fallbackNotes.push(`Model ${modelId} experiencing high demand → switched to ${nextModel}`);
            modelIdx += 1;
            break;
          }
          if (keyIdx + 1 < orderedKeys.length) {
            const nextKey = orderedKeys[keyIdx + 1];
            const nextLabel = nextKey.slot === 0 ? 'Server Key' : `Key #${nextKey.slot}`;
            fallbackNotes.push(`${keyLabel} hit high-demand congestion → switched to ${nextLabel}`);
            keyIdx += 1;
            modelIdx = 0;
            break;
          }
          throw err;
        }

        if (category === 'key_limit') {
          // If a paid model fails on billing/access/tier on the current key while free models exist later in the chain,
          // switch to the next free model on the SAME key first before burning key slots.
          const errMsg = (err instanceof Error ? err.message : String(err || '')).toLowerCase();
          const looksLikeTierOrBilling =
            isPaidGeminiModel(modelId) &&
            (errMsg.includes('billing') || errMsg.includes('permission') || errMsg.includes('tier') || extractStatusCodeFromError(err) === 403);
          const nextFreeIdx = looksLikeTierOrBilling
            ? models.findIndex((m, idx) => idx > modelIdx && isFreeGeminiModel(m))
            : -1;

          if (nextFreeIdx !== -1) {
            const freeModel = models[nextFreeIdx];
            fallbackNotes.push(`${modelId} requires billing/tier on ${keyLabel} → switched to ${freeModel}`);
            modelIdx = nextFreeIdx;
            break;
          }

          if (respectCooldowns) {
            markGeminiKeyCooldown(keyCand.apiKey, 45_000);
          }

          if (keyIdx + 1 < orderedKeys.length) {
            const nextKey = orderedKeys[keyIdx + 1];
            const nextLabel = nextKey.slot === 0 ? 'Server Key' : `Key #${nextKey.slot}`;
            fallbackNotes.push(`${keyLabel} hit limit/auth error → switched to ${nextLabel}`);
            keyIdx += 1;
            break;
          }
          throw err;
        }

        if (category === 'model') {
          if (modelIdx + 1 < models.length) {
            const nextModel = models[modelIdx + 1];
            fallbackNotes.push(`Model ${modelId} unavailable → switched to ${nextModel}`);
            modelIdx += 1;
            break;
          }
          throw err;
        }

        throw err;
      }
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Gemini execution failed across fallback chain.');
}
