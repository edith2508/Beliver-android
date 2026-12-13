/**
 * Pure SSE & Master Notes stream reliability utilities (Phase 5 Upgrade H).
 * Decouples SSE line parsing, partial-chunk buffering, [DONE] sentinels,
 * blank/refusal stub suppression, and AbortSignal timeout composition.
 */

export interface AiStreamExecutionMeta {
  usedModel: string;
  usedKeySlot: number;
  fallbackNotes: string[];
}

export interface ParsedSseEvent {
  text?: string;
  reset?: boolean;
  error?: string;
  done?: boolean;
  meta?: AiStreamExecutionMeta;
}

export interface SseLineParserState {
  pendingLineBuffer: string;
  emittedNonEmptyText: boolean;
  doneReceived: boolean;
}

export function createSseLineParserState(): SseLineParserState {
  return {
    pendingLineBuffer: '',
    emittedNonEmptyText: false,
    doneReceived: false,
  };
}

export interface SseParserHandlers {
  onText: (delta: string) => void;
  onReset?: () => void;
  onMeta?: (meta: AiStreamExecutionMeta) => void;
}

function processSingleSseLine(
  rawLine: string,
  state: SseLineParserState,
  handlers: SseParserHandlers
): void {
  const trimmed = rawLine.trim();
  if (!trimmed || trimmed.startsWith(':')) return;
  if (!trimmed.startsWith('data:')) return;

  const rawJson = trimmed.slice(5).trim();
  if (!rawJson) return;
  if (rawJson === '[DONE]') {
    state.doneReceived = true;
    return;
  }

  let evt: ParsedSseEvent;
  try {
    evt = JSON.parse(rawJson) as ParsedSseEvent;
  } catch {
    // Ignore malformed proxy heartbeat lines rather than crashing active generation
    return;
  }

  if (evt.error) {
    throw new Error(evt.error);
  }
  if (evt.reset) {
    state.emittedNonEmptyText = false;
    handlers.onReset?.();
  }
  if (typeof evt.text === 'string' && evt.text.length > 0) {
    state.emittedNonEmptyText = true;
    handlers.onText(evt.text);
  }
  if (evt.meta) {
    handlers.onMeta?.(evt.meta);
  }
  if (evt.done) {
    state.doneReceived = true;
  }
}

export function feedSseTextChunk(
  chunkText: string,
  state: SseLineParserState,
  handlers: SseParserHandlers
): void {
  if (!chunkText) return;
  state.pendingLineBuffer += chunkText;
  const lines = state.pendingLineBuffer.split(/\r?\n/);
  state.pendingLineBuffer = lines.pop() ?? '';
  for (const line of lines) {
    processSingleSseLine(line, state, handlers);
  }
}

export function flushSseLineBuffer(
  state: SseLineParserState,
  handlers: SseParserHandlers
): void {
  if (state.pendingLineBuffer.trim()) {
    processSingleSseLine(state.pendingLineBuffer, state, handlers);
  }
  state.pendingLineBuffer = '';
}

/**
 * Buffers initial streaming chunks for Master Notes until visible plain text crosses
 * the blank/stub threshold. Prevents short refusal stubs from leaking onto the UI
 * before fallback retry runs cleanly.
 */
export function createNotesStreamBuffer(
  isBlankFn: (raw: string) => boolean,
  onReleaseChunk: (text: string) => void
) {
  let pending = '';
  let released = false;
  let totalCollected = '';

  return {
    push(delta: string) {
      if (!delta) return;
      totalCollected += delta;
      if (released) {
        onReleaseChunk(delta);
        return;
      }
      pending += delta;
      if (!isBlankFn(pending)) {
        released = true;
        const toFlush = pending;
        pending = '';
        onReleaseChunk(toFlush);
      }
    },
    hasReleased(): boolean {
      return released;
    },
    getCollected(): string {
      return totalCollected;
    },
    reset(): void {
      pending = '';
      released = false;
      totalCollected = '';
    },
  };
}

/**
 * Parses LLM JSON replies resiliently (handles optional ```json fences & trailing prose).
 */
export function parseStructuredJsonReply<T>(rawText: string, fallback: T): T {
  const cleaned = (rawText || '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  if (!cleaned) return fallback;
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const firstObj = cleaned.indexOf('{');
    const firstArr = cleaned.indexOf('[');
    const start =
      firstObj === -1
        ? firstArr
        : firstArr === -1
          ? firstObj
          : Math.min(firstObj, firstArr);
    const lastObj = cleaned.lastIndexOf('}');
    const lastArr = cleaned.lastIndexOf(']');
    const end = Math.max(lastObj, lastArr);
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1)) as T;
      } catch {
        return fallback;
      }
    }
    return fallback;
  }
}

/**
 * Creates a combined AbortSignal that fires on caller abort OR timeout expiry,
 * returning an explicit cleanup function to prevent timer leaks.
 */
export function createRequestAbortScope(
  externalSignal?: AbortSignal,
  timeoutMs = 95_000
): {
  signal: AbortSignal;
  didTimeout: () => boolean;
  cleanup: () => void;
} {
  const controller = new AbortController();
  let timedOut = false;

  const onExternalAbort = () => {
    controller.abort(externalSignal?.reason);
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort(externalSignal.reason);
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  const timer =
    timeoutMs > 0
      ? setTimeout(() => {
          timedOut = true;
          controller.abort(new Error(`AI request timed out after ${Math.round(timeoutMs / 1000)}s.`));
        }, timeoutMs)
      : null;

  return {
    signal: controller.signal,
    didTimeout: () => timedOut,
    cleanup: () => {
      if (timer) clearTimeout(timer);
      if (externalSignal) {
        externalSignal.removeEventListener('abort', onExternalAbort);
      }
    },
  };
}
