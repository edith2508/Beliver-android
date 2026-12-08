import type {
  ExamEvaluationResult,
  ExamPaperSpec,
  ExamSectionBQuestion,
  NotesGenType,
  PlannerPlanResult,
} from '../types/study';
import type { GeminiClientRuntimeConfig } from './geminiEngine';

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
  try {
    const res = await fetch('/api/gemini/status', {
      headers: {
        'x-gemini-config': JSON.stringify(runtimeGeminiConfig),
      },
    });
    if (!res.ok) return { configured: false, model: 'gemini-4-hydrogen' };
    return (await res.json()) as {
      configured: boolean;
      model: string;
      activeSlot?: number | null;
      populatedUserSlots?: number;
    };
  } catch {
    return { configured: false, model: 'gemini-4-hydrogen' };
  }
}

export async function testGeminiKeyViaApi(params: {
  apiKey: string;
  model: string;
}): Promise<{ ok: boolean; model?: string; error?: string; category?: string }> {
  const res = await fetch('/api/gemini/test-key', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  return (await res.json()) as { ok: boolean; model?: string; error?: string; category?: string };
}

async function readSseTextStream(
  res: Response,
  onChunk: (delta: string) => void
): Promise<void> {
  if (!res.ok || !res.body) {
    throw new Error(`AI request failed (${res.status}). Check your Gemini API Key & Model settings.`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) continue;
      const rawJson = trimmed.slice(5).trim();
      if (!rawJson) continue;
      const evt = JSON.parse(rawJson) as {
        text?: string;
        error?: string;
        done?: boolean;
        meta?: AiExecutionMeta;
      };
      if (evt.error) throw new Error(evt.error);
      if (evt.text) onChunk(evt.text);
      if (evt.meta) notifyFallbackIfNeeded(evt.meta);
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
  signal?: AbortSignal;
}): Promise<void> {
  const res = await fetch('/api/gemini/chat-stream', {
    method: 'POST',
    headers: buildAiHeaders(),
    signal: params.signal,
    body: JSON.stringify({
      history: params.history,
      message: params.message,
      contextItems: params.contextItems,
      files: params.files,
      targetExam: params.targetExam,
      thinkingMode: params.thinkingMode,
    }),
  });

  await readSseTextStream(res, params.onChunk);
}

export async function generateMasterNotesStreamViaApi(params: {
  topic: string;
  subjectName?: string;
  genType: NotesGenType;
  personaInstruction?: string;
  extraDirectives?: string;
  targetExam: string;
  thinkingMode: AiThinkingMode;
  onChunk: (delta: string) => void;
  signal?: AbortSignal;
}): Promise<void> {
  const res = await fetch('/api/gemini/notes-stream', {
    method: 'POST',
    headers: buildAiHeaders(),
    signal: params.signal,
    body: JSON.stringify({
      topic: params.topic,
      subjectName: params.subjectName,
      genType: params.genType,
      personaInstruction: params.personaInstruction,
      extraDirectives: params.extraDirectives,
      targetExam: params.targetExam,
      thinkingMode: params.thinkingMode,
    }),
  });

  await readSseTextStream(res, params.onChunk);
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
  const res = await fetchWithTransientRetry('/api/gemini/flashcards', {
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
  const res = await fetchWithTransientRetry('/api/gemini/mcqs', {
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
  const res = await fetchWithTransientRetry('/api/gemini/study-tool', {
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
}): Promise<string> {
  const res = await fetchWithTransientRetry('/api/gemini/notes-assist', {
    method: 'POST',
    headers: buildAiHeaders(),
    body: JSON.stringify(params),
  });
  const data = (await res.json()) as { html?: string; error?: string; meta?: AiExecutionMeta };
  if (!res.ok || data.error) {
    throw new Error(data.error || 'AI assist failed.');
  }
  notifyFallbackIfNeeded(data.meta);
  return data.html || '';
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
  const res = await fetchWithTransientRetry('/api/gemini/planner', {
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
  const res = await fetchWithTransientRetry('/api/gemini/exam-synthesize', {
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
  const res = await fetchWithTransientRetry('/api/gemini/exam-evaluate', {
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
    evaluations: Array.isArray(data.evaluations) ? data.evaluations : [],
  };
}
