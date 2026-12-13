import type {
  ExamEvaluationResult,
  ExamPaperSpec,
  ExamSectionBQuestion,
  NotesGenType,
  PlannerPlanResult,
} from '../types/study';
import { resolveApiUrl } from './apiConfig';
import {
  createRequestAbortScope,
  createSseLineParserState,
  feedSseTextChunk,
  flushSseLineBuffer,
} from './aiStreamParser';
import type { GeminiClientRuntimeConfig } from './geminiEngine';
import {
  assistNoteTextStandalone,
  evaluateExamCopyStandalone,
  generateFlashcardsStandalone,
  generateMcqsStandalone,
  generateStudyToolStandalone,
  getStandaloneAiStatus,
  runAiPlannerStandalone,
  streamChatStandalone,
  streamMasterNotesStandalone,
  synthesizeExamPaperStandalone,
  testGeminiKeyStandalone,
} from './standaloneAiEngine';

export type AiThinkingMode = 'fast' | 'auto' | 'deep';

export interface AiContextItemPayload {
  label: string;
  kind: string;
  content: string;
}

export interface AiAttachmentPayload {
  name: string;
  mimeType: string;
  dataBase64: string;
}

export interface AiExecutionMeta {
  usedModel: string;
  usedKeySlot: number;
  fallbackNotes: string[];
}

let runtimeGeminiConfig: GeminiClientRuntimeConfig = {
  model: 'gemini-4-hydrogen',
  customModel: '',
  keys: ['', '', '', '', ''],
  activeKeyIndex: 0,
  fallbackOrder: undefined,
  keyFallbackOrder: undefined,
  perKeyModelSequences: undefined,
};

let fallbackListener: ((meta: AiExecutionMeta) => void) | null = null;

export function setClientGeminiConfig(cfg: GeminiClientRuntimeConfig) {
  runtimeGeminiConfig = cfg;
}

export function setClientGeminiFallbackHandler(handler: ((meta: AiExecutionMeta) => void) | null) {
  fallbackListener = handler;
}

function buildAiHeaders(): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    'x-gemini-config': JSON.stringify(runtimeGeminiConfig),
  };
}

function notifyFallbackIfNeeded(meta?: AiExecutionMeta) {
  if (!meta) return;
  if (meta.fallbackNotes && meta.fallbackNotes.length > 0) {
    fallbackListener?.(meta);
  }
}

async function fetchWithTransientRetry(url: string, init: RequestInit): Promise<Response> {
  let attempt = 0;
  while (true) {
    try {
      const res = await fetch(url, init);
      if ((res.status === 502 || res.status === 503 || res.status === 504) && attempt < 1) {
        attempt += 1;
        await new Promise((r) => setTimeout(r, 450));
        continue;
      }
      return res;
    } catch (err) {
      if (init.signal?.aborted || attempt >= 1) throw err;
      attempt += 1;
      await new Promise((r) => setTimeout(r, 450));
    }
  }
}

export async function fetchAiServerStatus(): Promise<{
  configured: boolean;
  model: string;
  activeSlot?: number | null;
  populatedUserSlots?: number;
}> {
  const url = resolveApiUrl('/api/gemini/status');
  if (!url) {
    return getStandaloneAiStatus(runtimeGeminiConfig);
  }
  const scope = createRequestAbortScope(undefined, 8_000);
  try {
    const res = await fetch(url, {
      signal: scope.signal,
      headers: {
        'x-gemini-config': JSON.stringify(runtimeGeminiConfig),
      },
    });
    if (!res.ok) return getStandaloneAiStatus(runtimeGeminiConfig);
    return (await res.json()) as {
      configured: boolean;
      model: string;
      activeSlot?: number | null;
      populatedUserSlots?: number;
    };
  } catch {
    return getStandaloneAiStatus(runtimeGeminiConfig);
  } finally {
    scope.cleanup();
  }
}

export async function testGeminiKeyViaApi(params: {
  apiKey: string;
  model: string;
}): Promise<{ ok: boolean; model?: string; error?: string; category?: string }> {
  const url = resolveApiUrl('/api/gemini/test-key');
  if (!url) {
    return testGeminiKeyStandalone(params);
  }
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  return (await res.json()) as { ok: boolean; model?: string; error?: string; category?: string };
}

async function readSseTextStream(
  res: Response,
  onChunk: (delta: string) => void,
  onReset?: () => void,
  signal?: AbortSignal
): Promise<void> {
  if (!res.ok || !res.body) {
    let serverErr = '';
    try {
      const txt = await res.text();
      if (txt) {
        const parsed = JSON.parse(txt) as { error?: string };
        if (parsed?.error) serverErr = parsed.error;
      }
    } catch {
      // ignore non-JSON error body
    }
    throw new Error(
      serverErr || `AI request failed (${res.status}). Check your Gemini API Key & Model settings.`
    );
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  const parserState = createSseLineParserState();
  const handlers = {
    onText: onChunk,
    onReset,
    onMeta: notifyFallbackIfNeeded,
  };

  const onAbort = () => {
    void reader.cancel().catch(() => {});
  };
  if (signal) {
    if (signal.aborted) {
      onAbort();
      const abortErr = new Error('AI request cancelled.');
      abortErr.name = 'AbortError';
      throw abortErr;
    }
    signal.addEventListener('abort', onAbort, { once: true });
  }

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      feedSseTextChunk(decoder.decode(value, { stream: true }), parserState, handlers);
    }
    const tail = decoder.decode();
    if (tail) {
      feedSseTextChunk(tail, parserState, handlers);
    }
    flushSseLineBuffer(parserState, handlers);

    if (!signal?.aborted && !parserState.emittedNonEmptyText) {
      throw new Error(
        'AI stream completed without any generated text. Check your Gemini Key Vault or try another model.'
      );
    }
  } finally {
    if (signal) {
      signal.removeEventListener('abort', onAbort);
    }
    try {
      reader.releaseLock();
    } catch {
      // ignore release errors
    }
  }
}

export async function streamContextualAiChat(params: {
  history: Array<{ role: 'user' | 'model'; text: string }>;
  message: string;
  contextItems: AiContextItemPayload[];
  files: AiAttachmentPayload[];
  targetExam: string;
  thinkingMode: AiThinkingMode;
  onChunk: (delta: string) => void;
  onReset?: () => void;
  signal?: AbortSignal;
}): Promise<void> {
  const url = resolveApiUrl('/api/gemini/chat-stream');
  if (!url) {
    return streamChatStandalone(runtimeGeminiConfig, params, notifyFallbackIfNeeded);
  }
  const scope = createRequestAbortScope(params.signal, 120_000);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: buildAiHeaders(),
      signal: scope.signal,
      body: JSON.stringify({
        history: params.history,
        message: params.message,
        contextItems: params.contextItems,
        files: params.files,
        targetExam: params.targetExam,
        thinkingMode: params.thinkingMode,
      }),
    });

    await readSseTextStream(res, params.onChunk, params.onReset, scope.signal);
  } catch (err) {
    if (scope.didTimeout()) {
      throw new Error('Contextual AI timed out waiting for a response. Please try again or pick a faster model.');
    }
    throw err;
  } finally {
    scope.cleanup();
  }
}

export async function generateMasterNotesStreamViaApi(params: {
  topic: string;
  subjectName?: string;
  genType: NotesGenType;
  personaInstruction?: string;
  extraDirectives?: string;
  sourceIssues?: string[];
  allowKnowledgeFallback?: boolean;
  targetExam: string;
  thinkingMode: AiThinkingMode;
  onChunk: (delta: string) => void;
  onReset?: () => void;
  signal?: AbortSignal;
}): Promise<void> {
  const url = resolveApiUrl('/api/gemini/notes-stream');
  if (!url) {
    return streamMasterNotesStandalone(runtimeGeminiConfig, params, notifyFallbackIfNeeded);
  }
  const scope = createRequestAbortScope(params.signal, 150_000);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: buildAiHeaders(),
      signal: scope.signal,
      body: JSON.stringify({
        topic: params.topic,
        subjectName: params.subjectName,
        genType: params.genType,
        personaInstruction: params.personaInstruction,
        extraDirectives: params.extraDirectives,
        sourceIssues: params.sourceIssues,
        allowKnowledgeFallback: params.allowKnowledgeFallback ?? true,
        targetExam: params.targetExam,
        thinkingMode: params.thinkingMode,
      }),
    });

    await readSseTextStream(res, params.onChunk, params.onReset, scope.signal);
  } catch (err) {
    if (scope.didTimeout()) {
      throw new Error('Master Notes synthesis timed out. Click Retry with Internet Knowledge or switch model.');
    }
    throw err;
  } finally {
    scope.cleanup();
  }
}

export interface StudioSourcePayload {
  title: string;
  kind: string;
  content: string;
}

export async function generateFlashcardsViaApi(params: {
  topic: string;
  subjectName: string;
  count: number;
  customInstruction?: string;
  sources?: StudioSourcePayload[];
  targetExam: string;
  thinkingMode: AiThinkingMode;
}): Promise<Array<{ question: string; answer: string }>> {
  const url = resolveApiUrl('/api/gemini/flashcards');
  if (!url) {
    return generateFlashcardsStandalone(runtimeGeminiConfig, params, notifyFallbackIfNeeded);
  }
  const res = await fetchWithTransientRetry(url, {
    method: 'POST',
    headers: buildAiHeaders(),
    body: JSON.stringify(params),
  });
  const data = (await res.json()) as {
    cards?: Array<{ question: string; answer: string }>;
    error?: string;
    meta?: AiExecutionMeta;
  };
  if (!res.ok || data.error) {
    throw new Error(data.error || 'Failed to generate flashcards.');
  }
  notifyFallbackIfNeeded(data.meta);
  return data.cards || [];
}

export async function generateMcqsViaApi(params: {
  topic: string;
  subjectName: string;
  count: number;
  customInstruction?: string;
  sources?: StudioSourcePayload[];
  targetExam: string;
  thinkingMode: AiThinkingMode;
}): Promise<
  Array<{
    caseScenario: string;
    question: string;
    options: string[];
    correctAnswer: string;
    explanation: string;
  }>
> {
  const url = resolveApiUrl('/api/gemini/mcqs');
  if (!url) {
    return generateMcqsStandalone(runtimeGeminiConfig, params, notifyFallbackIfNeeded);
  }
  const res = await fetchWithTransientRetry(url, {
    method: 'POST',
    headers: buildAiHeaders(),
    body: JSON.stringify(params),
  });
  const data = (await res.json()) as {
    items?: Array<{
      caseScenario: string;
      question: string;
      options: string[];
      correctAnswer: string;
      explanation: string;
    }>;
    error?: string;
    meta?: AiExecutionMeta;
  };
  if (!res.ok || data.error) {
    throw new Error(data.error || 'Failed to generate MCQs.');
  }
  notifyFallbackIfNeeded(data.meta);
  return data.items || [];
}

export async function generateStudyToolViaApi(params: {
  toolType: 'quiz' | 'mindmap' | 'slides' | 'cheatsheet';
  topic: string;
  subjectName: string;
  count?: number;
  customInstruction?: string;
  sources?: StudioSourcePayload[];
  targetExam: string;
  thinkingMode: AiThinkingMode;
}): Promise<Record<string, unknown>> {
  const url = resolveApiUrl('/api/gemini/study-tool');
  if (!url) {
    return generateStudyToolStandalone(runtimeGeminiConfig, params, notifyFallbackIfNeeded);
  }
  const res = await fetchWithTransientRetry(url, {
    method: 'POST',
    headers: buildAiHeaders(),
    body: JSON.stringify(params),
  });
  const data = (await res.json()) as {
    artifact?: Record<string, unknown>;
    error?: string;
    meta?: AiExecutionMeta;
  };
  if (!res.ok || data.error) {
    throw new Error(data.error || `Failed to generate ${params.toolType}.`);
  }
  notifyFallbackIfNeeded(data.meta);
  return data.artifact || {};
}

export async function assistNoteTextViaApi(params: {
  selectedText: string;
  action: string;
  extra?: string;
  personaInstruction?: string;
  thinkingMode: AiThinkingMode;
  signal?: AbortSignal;
}): Promise<string> {
  const url = resolveApiUrl('/api/gemini/notes-assist');
  if (!url) {
    return assistNoteTextStandalone(runtimeGeminiConfig, params, notifyFallbackIfNeeded);
  }
  const scope = createRequestAbortScope(params.signal, 90_000);
  try {
    const res = await fetchWithTransientRetry(url, {
      method: 'POST',
      headers: buildAiHeaders(),
      signal: scope.signal,
      body: JSON.stringify({
        selectedText: params.selectedText,
        action: params.action,
        extra: params.extra,
        personaInstruction: params.personaInstruction,
        thinkingMode: params.thinkingMode,
      }),
    });
    const data = (await res.json()) as { html?: string; error?: string; meta?: AiExecutionMeta };
    if (!res.ok || data.error) {
      throw new Error(data.error || 'AI assist failed.');
    }
    notifyFallbackIfNeeded(data.meta);
    return data.html || '';
  } catch (err) {
    if (scope.didTimeout()) {
      throw new Error('Inline AI Assist timed out. Please try again.');
    }
    throw err;
  } finally {
    scope.cleanup();
  }
}

export async function runAiPlannerViaApi(params: {
  command: string;
  todayISO: string;
  studyEndISO: string;
  topics: Array<{
    id: string;
    subjectId: string;
    chapter: string;
    hours: number;
    completed: boolean;
    assignedDate: string;
    weightage: string;
    difficulty: string;
    mastery: number;
  }>;
  subjects: Array<{ id: string; code: string; name: string }>;
  thinkingMode: AiThinkingMode;
}): Promise<PlannerPlanResult> {
  const url = resolveApiUrl('/api/gemini/planner');
  if (!url) {
    return runAiPlannerStandalone(runtimeGeminiConfig, params, notifyFallbackIfNeeded);
  }
  const res = await fetchWithTransientRetry(url, {
    method: 'POST',
    headers: buildAiHeaders(),
    body: JSON.stringify(params),
  });
  const data = (await res.json()) as Partial<PlannerPlanResult> & { error?: string; meta?: AiExecutionMeta };
  if (!res.ok || data.error) {
    throw new Error(data.error || 'AI Study Strategist request failed.');
  }
  notifyFallbackIfNeeded(data.meta);
  return {
    summary: data.summary || '',
    operations: Array.isArray(data.operations) ? data.operations : [],
  };
}

export async function synthesizeExamPaperViaApi(params: {
  subjectName: string;
  targetExam: string;
  totalMarks: number;
  difficulty: string;
  ratio: string;
  focusTopics?: string;
  examModel: 'full' | 'chapter';
  pyqContext?: string;
  sources?: StudioSourcePayload[];
  thinkingMode: AiThinkingMode;
}): Promise<ExamPaperSpec> {
  const url = resolveApiUrl('/api/gemini/exam-synthesize');
  if (!url) {
    return synthesizeExamPaperStandalone(runtimeGeminiConfig, params, notifyFallbackIfNeeded);
  }
  const res = await fetchWithTransientRetry(url, {
    method: 'POST',
    headers: buildAiHeaders(),
    body: JSON.stringify(params),
  });
  const data = (await res.json()) as Partial<ExamPaperSpec> & { error?: string; meta?: AiExecutionMeta };
  if (!res.ok || data.error) {
    throw new Error(data.error || 'Exam paper synthesis failed.');
  }
  notifyFallbackIfNeeded(data.meta);
  return {
    title: data.title || `${params.subjectName} Mock Paper`,
    sectionA: Array.isArray(data.sectionA) ? data.sectionA : [],
    sectionB: Array.isArray(data.sectionB) ? data.sectionB : [],
  };
}

export async function evaluateExamCopyViaApi(params: {
  targetExam: string;
  subjectName: string;
  sectionB: ExamSectionBQuestion[];
  digitalAnswers: Record<string, string>;
  uploadedPages: AiAttachmentPayload[];
  pyqContext?: string;
  thinkingMode: AiThinkingMode;
}): Promise<ExamEvaluationResult> {
  const url = resolveApiUrl('/api/gemini/exam-evaluate');
  if (!url) {
    return evaluateExamCopyStandalone(runtimeGeminiConfig, params, notifyFallbackIfNeeded);
  }
  const res = await fetchWithTransientRetry(url, {
    method: 'POST',
    headers: buildAiHeaders(),
    body: JSON.stringify(params),
  });
  const data = (await res.json()) as Partial<ExamEvaluationResult> & { error?: string; meta?: AiExecutionMeta };
  if (!res.ok || data.error) {
    throw new Error(data.error || 'Certified copy evaluation failed.');
  }
  notifyFallbackIfNeeded(data.meta);
  return {
    overallFeedback: data.overallFeedback || '',
    evaluations: Array.isArray(execResultOrEmpty(data.evaluations)) ? data.evaluations! : [],
  };
}

function execResultOrEmpty<T>(val: T[] | undefined): T[] {
  return Array.isArray(val) ? val : [];
}
