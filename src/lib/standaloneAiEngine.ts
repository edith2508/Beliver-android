import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type {
  ExamEvaluationResult,
  ExamPaperSpec,
  ExamSectionBQuestion,
  NotesGenType,
  PlannerPlanResult,
} from '../types/study';
import type {
  AiAttachmentPayload,
  AiContextItemPayload,
  AiExecutionMeta,
  AiThinkingMode,
  StudioSourcePayload,
} from './aiClient';
import {
  classifyGeminiError,
  executeWithGeminiFallback,
  resolveCompatibleThinkingLevel,
  resolveKeyCandidateOrder,
  resolveModelFallbackChain,
  resolveSelectedModelId,
  type GeminiClientRuntimeConfig,
} from './geminiEngine';

function resolveThinkingLevel(
  modelId: string,
  mode: AiThinkingMode = 'auto',
  isComplexTask = false
): ThinkingLevel {
  const mapped = resolveCompatibleThinkingLevel(modelId, mode, isComplexTask);
  if (mapped === 'MINIMAL') return ThinkingLevel.MINIMAL;
  if (mapped === 'LOW') return ThinkingLevel.LOW;
  if (mapped === 'MEDIUM') return ThinkingLevel.MEDIUM;
  if (mapped === 'XHIGH') return ThinkingLevel.XHIGH;
  return ThinkingLevel.HIGH;
}

function resolveStandaloneConfig(cfg: GeminiClientRuntimeConfig) {
  const primaryModel = resolveSelectedModelId(cfg.model, cfg.customModel);
  const models = resolveModelFallbackChain(primaryModel, cfg.fallbackOrder);
  const keys = resolveKeyCandidateOrder(cfg.keys, cfg.activeKeyIndex, undefined);
  return { primaryModel, models, keys };
}

function requireUserKeys(cfg: GeminiClientRuntimeConfig) {
  const resolved = resolveStandaloneConfig(cfg);
  if (resolved.keys.length === 0) {
    throw new Error(
      'No Gemini API key configured. Open AI Keys in BELIVER to add your personal Gemini API key, or configure VITE_API_BASE_URL for a hosted backend.'
    );
  }
  return resolved;
}

function parseJsonSafe<T>(text: string, fallback: T): T {
  const cleaned = text
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    return fallback;
  }
}

export function getStandaloneAiStatus(cfg: GeminiClientRuntimeConfig) {
  const resolved = resolveStandaloneConfig(cfg);
  return {
    configured: resolved.keys.length > 0,
    model: resolved.primaryModel,
    activeSlot: resolved.keys[0]?.slot ?? null,
    populatedUserSlots: resolved.keys.filter((k) => k.slot > 0).length,
  };
}

export async function testGeminiKeyStandalone(params: {
  apiKey: string;
  model: string;
}): Promise<{ ok: boolean; model?: string; error?: string; category?: string }> {
  const key = params.apiKey.trim();
  if (!key) return { ok: false, error: 'API key is empty.' };
  const model = resolveSelectedModelId(params.model);
  try {
    const ai = new GoogleGenAI({ apiKey: key });
    const res = await ai.models.generateContent({
      model,
      contents: 'Reply with OK.',
      config: { maxOutputTokens: 8 },
    });
    return { ok: Boolean(res.text !== undefined), model };
  } catch (err) {
    return {
      ok: false,
      model,
      error: err instanceof Error ? err.message : 'Key test failed.',
      category: classifyGeminiError(err),
    };
  }
}

export async function streamChatStandalone(
  cfg: GeminiClientRuntimeConfig,
  params: {
    history: Array<{ role: 'user' | 'model'; text: string }>;
    message: string;
    contextItems: AiContextItemPayload[];
    files: AiAttachmentPayload[];
    targetExam: string;
    thinkingMode: AiThinkingMode;
    onChunk: (delta: string) => void;
    signal?: AbortSignal;
  },
  onMeta?: (meta: AiExecutionMeta) => void
): Promise<void> {
  const { models, keys } = requireUserKeys(cfg);
  const contextText = (params.contextItems || [])
    .map((item) => `[${item.kind.toUpperCase()} — ${item.label}]\n${item.content.slice(0, 12000)}`)
    .join('\n\n');

  const systemInstruction = `You are BELIVER AI Mentor, an expert study strategist for ${params.targetExam || 'competitive exams'}. Answer clearly, concisely, and accurately using structured Markdown, LaTeX math when relevant, and grounded context provided by the user.`;

  const contents = [
    ...(params.history || []).slice(-12).map((h) => ({
      role: h.role === 'model' ? 'model' : 'user',
      parts: [{ text: h.text }],
    })),
    {
      role: 'user',
      parts: [
        ...(contextText ? [{ text: `Grounded workspace context:\n${contextText}` }] : []),
        ...(params.files || []).map((f) => ({
          inlineData: { mimeType: f.mimeType, data: f.dataBase64 },
        })),
        { text: params.message },
      ],
    },
  ];

  const exec = await executeWithGeminiFallback({
    models,
    keys,
    run: async (apiKey, model) => {
      const ai = new GoogleGenAI({ apiKey });
      const stream = await ai.models.generateContentStream({
        model,
        contents,
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: resolveThinkingLevel(model, params.thinkingMode, false) },
        },
      });
      for await (const chunk of stream) {
        if (params.signal?.aborted) break;
        if (chunk.text) params.onChunk(chunk.text);
      }
      return true;
    },
  });

  onMeta?.({
    usedModel: exec.usedModel,
    usedKeySlot: exec.usedKeySlot,
    fallbackNotes: exec.fallbackNotes,
  });
}

export async function streamMasterNotesStandalone(
  cfg: GeminiClientRuntimeConfig,
  params: {
    topic: string;
    subjectName?: string;
    genType: NotesGenType;
    personaInstruction?: string;
    extraDirectives?: string;
    targetExam: string;
    thinkingMode: AiThinkingMode;
    onChunk: (delta: string) => void;
    signal?: AbortSignal;
  },
  onMeta?: (meta: AiExecutionMeta) => void
): Promise<void> {
  const { models, keys } = requireUserKeys(cfg);
  const prompt = `Create ${params.genType} study notes on "${params.topic}"${
    params.subjectName ? ` (${params.subjectName})` : ''
  } for ${params.targetExam || 'exam preparation'}.\n${
    params.personaInstruction ? `Style: ${params.personaInstruction}\n` : ''
  }${params.extraDirectives ? `Extra instructions: ${params.extraDirectives}\n` : ''}Return clean semantic HTML (headings, paragraphs, bullet lists, tables, callouts) without markdown code fences.`;

  const exec = await executeWithGeminiFallback({
    models,
    keys,
    run: async (apiKey, model) => {
      const ai = new GoogleGenAI({ apiKey });
      const stream = await ai.models.generateContentStream({
        model,
        contents: prompt,
        config: {
          thinkingConfig: { thinkingLevel: resolveThinkingLevel(model, params.thinkingMode, true) },
        },
      });
      for await (const chunk of stream) {
        if (params.signal?.aborted) break;
        if (chunk.text) params.onChunk(chunk.text);
      }
      return true;
    },
  });

  onMeta?.({
    usedModel: exec.usedModel,
    usedKeySlot: exec.usedKeySlot,
    fallbackNotes: exec.fallbackNotes,
  });
}

export async function generateFlashcardsStandalone(
  cfg: GeminiClientRuntimeConfig,
  params: {
    topic: string;
    subjectName: string;
    count: number;
    customInstruction?: string;
    sources?: StudioSourcePayload[];
    targetExam: string;
    thinkingMode: AiThinkingMode;
  },
  onMeta?: (meta: AiExecutionMeta) => void
): Promise<Array<{ question: string; answer: string }>> {
  const { models, keys } = requireUserKeys(cfg);
  const srcBlock = (params.sources || [])
    .map((s) => `[${s.title}]\n${s.content.slice(0, 8000)}`)
    .join('\n\n');
  const prompt = `Generate ${Math.max(3, Math.min(30, params.count || 10))} high-yield active-recall flashcards for "${params.topic}" (${params.subjectName}, target: ${params.targetExam}).\n${
    params.customInstruction ? `Directives: ${params.customInstruction}\n` : ''
  }${srcBlock ? `Sources:\n${srcBlock}\n` : ''}`;

  const exec = await executeWithGeminiFallback({
    models,
    keys,
    run: async (apiKey, model) => {
      const ai = new GoogleGenAI({ apiKey });
      const res = await ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              cards: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    question: { type: Type.STRING },
                    answer: { type: Type.STRING },
                  },
                  required: ['question', 'answer'],
                },
              },
            },
            required: ['cards'],
          },
          thinkingConfig: { thinkingLevel: resolveThinkingLevel(model, params.thinkingMode, false) },
        },
      });
      return parseJsonSafe<{ cards?: Array<{ question: string; answer: string }> }>(
        res.text || '{}',
        {}
      );
    },
  });

  onMeta?.({
    usedModel: exec.usedModel,
    usedKeySlot: exec.usedKeySlot,
    fallbackNotes: exec.fallbackNotes,
  });
  return Array.isArray(exec.result.cards) ? exec.result.cards : [];
}

export async function generateMcqsStandalone(
  cfg: GeminiClientRuntimeConfig,
  params: {
    topic: string;
    subjectName: string;
    count: number;
    customInstruction?: string;
    sources?: StudioSourcePayload[];
    targetExam: string;
    thinkingMode: AiThinkingMode;
  },
  onMeta?: (meta: AiExecutionMeta) => void
) {
  const { models, keys } = requireUserKeys(cfg);
  const srcBlock = (params.sources || [])
    .map((s) => `[${s.title}]\n${s.content.slice(0, 8000)}`)
    .join('\n\n');
  const prompt = `Generate ${Math.max(3, Math.min(25, params.count || 8))} exam-grade MCQs for "${params.topic}" (${params.subjectName}, target: ${params.targetExam}). Each question must have 4 options, exact correctAnswer matching one option, explanation, and optional caseScenario.\n${
    params.customInstruction ? `Directives: ${params.customInstruction}\n` : ''
  }${srcBlock ? `Sources:\n${srcBlock}\n` : ''}`;

  const exec = await executeWithGeminiFallback({
    models,
    keys,
    run: async (apiKey, model) => {
      const ai = new GoogleGenAI({ apiKey });
      const res = await ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              items: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    caseScenario: { type: Type.STRING },
                    question: { type: Type.STRING },
                    options: { type: Type.ARRAY, items: { type: Type.STRING } },
                    correctAnswer: { type: Type.STRING },
                    explanation: { type: Type.STRING },
                  },
                  required: ['question', 'options', 'correctAnswer', 'explanation'],
                },
              },
            },
            required: ['items'],
          },
          thinkingConfig: { thinkingLevel: resolveThinkingLevel(model, params.thinkingMode, false) },
        },
      });
      return parseJsonSafe<{
        items?: Array<{
          caseScenario: string;
          question: string;
          options: string[];
          correctAnswer: string;
          explanation: string;
        }>;
      }>(res.text || '{}', {});
    },
  });

  onMeta?.({
    usedModel: exec.usedModel,
    usedKeySlot: exec.usedKeySlot,
    fallbackNotes: exec.fallbackNotes,
  });
  return Array.isArray(exec.result.items) ? exec.result.items : [];
}

export async function generateStudyToolStandalone(
  cfg: GeminiClientRuntimeConfig,
  params: {
    toolType: 'quiz' | 'mindmap' | 'slides' | 'cheatsheet';
    topic: string;
    subjectName: string;
    count?: number;
    customInstruction?: string;
    sources?: StudioSourcePayload[];
    targetExam: string;
    thinkingMode: AiThinkingMode;
  },
  onMeta?: (meta: AiExecutionMeta) => void
): Promise<Record<string, unknown>> {
  const { models, keys } = requireUserKeys(cfg);
  const srcBlock = (params.sources || [])
    .map((s) => `[${s.title}]\n${s.content.slice(0, 8000)}`)
    .join('\n\n');
  const prompt = `Generate a JSON study artifact of type "${params.toolType}" for "${params.topic}" (${params.subjectName}, target: ${params.targetExam}). Count: ${params.count || 8}.\n${
    params.customInstruction ? `Directives: ${params.customInstruction}\n` : ''
  }${srcBlock ? `Sources:\n${srcBlock}\n` : ''}Return valid JSON matching BELIVER Study Studio ${params.toolType} format.`;

  const exec = await executeWithGeminiFallback({
    models,
    keys,
    run: async (apiKey, model) => {
      const ai = new GoogleGenAI({ apiKey });
      const res = await ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          thinkingConfig: { thinkingLevel: resolveThinkingLevel(model, params.thinkingMode, true) },
        },
      });
      return parseJsonSafe<Record<string, unknown>>(res.text || '{}', {});
    },
  });

  onMeta?.({
    usedModel: exec.usedModel,
    usedKeySlot: exec.usedKeySlot,
    fallbackNotes: exec.fallbackNotes,
  });
  return exec.result;
}

export async function assistNoteTextStandalone(
  cfg: GeminiClientRuntimeConfig,
  params: {
    selectedText: string;
    action: string;
    extra?: string;
    personaInstruction?: string;
    thinkingMode: AiThinkingMode;
  },
  onMeta?: (meta: AiExecutionMeta) => void
): Promise<string> {
  const { models, keys } = requireUserKeys(cfg);
  const prompt = `Perform note editing action "${params.action}" on the following study excerpt.${
    params.extra ? ` Additional instruction: ${params.extra}` : ''
  }${
    params.personaInstruction ? ` Style: ${params.personaInstruction}` : ''
  }\nReturn clean semantic HTML without markdown fences.\n\nExcerpt:\n${params.selectedText}`;

  const exec = await executeWithGeminiFallback({
    models,
    keys,
    run: async (apiKey, model) => {
      const ai = new GoogleGenAI({ apiKey });
      const res = await ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          thinkingConfig: { thinkingLevel: resolveThinkingLevel(model, params.thinkingMode, false) },
        },
      });
      return (res.text || '').replace(/^```(?:html)?\s*/i, '').replace(/\s*```$/i, '').trim();
    },
  });

  onMeta?.({
    usedModel: exec.usedModel,
    usedKeySlot: exec.usedKeySlot,
    fallbackNotes: exec.fallbackNotes,
  });
  return exec.result;
}

export async function runAiPlannerStandalone(
  cfg: GeminiClientRuntimeConfig,
  params: {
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
  },
  onMeta?: (meta: AiExecutionMeta) => void
): Promise<PlannerPlanResult> {
  const { models, keys } = requireUserKeys(cfg);
  const prompt = `You are BELIVER AI Study Strategist. Today: ${params.todayISO}. Study end: ${params.studyEndISO}.\nUser command: ${params.command}\nSubjects: ${JSON.stringify(params.subjects)}\nTopics: ${JSON.stringify(params.topics.slice(0, 120))}\nReturn JSON with { "summary": string, "operations": Array<{ "op": "reschedule" | "priority" | "add_topic", ... }> }.`;

  const exec = await executeWithGeminiFallback({
    models,
    keys,
    run: async (apiKey, model) => {
      const ai = new GoogleGenAI({ apiKey });
      const res = await ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          thinkingConfig: { thinkingLevel: resolveThinkingLevel(model, params.thinkingMode, true) },
        },
      });
      return parseJsonSafe<Partial<PlannerPlanResult>>(res.text || '{}', {});
    },
  });

  onMeta?.({
    usedModel: exec.usedModel,
    usedKeySlot: exec.usedKeySlot,
    fallbackNotes: exec.fallbackNotes,
  });
  return {
    summary: exec.result.summary || '',
    operations: Array.isArray(exec.result.operations) ? exec.result.operations : [],
  };
}

export async function synthesizeExamPaperStandalone(
  cfg: GeminiClientRuntimeConfig,
  params: {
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
  },
  onMeta?: (meta: AiExecutionMeta) => void
): Promise<ExamPaperSpec> {
  const { models, keys } = requireUserKeys(cfg);
  const prompt = `Synthesize a ${params.totalMarks}-mark ${params.difficulty} ${params.examModel} mock exam paper for ${params.subjectName} (${params.targetExam}), MCQ:Descriptive ratio ${params.ratio}.${
    params.focusTopics ? ` Focus topics: ${params.focusTopics}.` : ''
  }${params.pyqContext ? ` PYQ context: ${params.pyqContext.slice(0, 4000)}` : ''} Return JSON { "title": string, "sectionA": [{ "caseScenario": string, "question": string, "options": string[], "correctAnswer": string, "explanation": string, "marks": number }], "sectionB": [{ "qNumber": string, "question": string, "marks": number, "suggestedSolution": string, "rubricPoints": string[] }] }.`;

  const exec = await executeWithGeminiFallback({
    models,
    keys,
    run: async (apiKey, model) => {
      const ai = new GoogleGenAI({ apiKey });
      const res = await ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          thinkingConfig: { thinkingLevel: resolveThinkingLevel(model, params.thinkingMode, true) },
        },
      });
      return parseJsonSafe<Partial<ExamPaperSpec>>(res.text || '{}', {});
    },
  });

  onMeta?.({
    usedModel: exec.usedModel,
    usedKeySlot: exec.usedKeySlot,
    fallbackNotes: exec.fallbackNotes,
  });
  return {
    title: exec.result.title || `${params.subjectName} Mock Paper`,
    sectionA: Array.isArray(exec.result.sectionA) ? exec.result.sectionA : [],
    sectionB: Array.isArray(exec.result.sectionB) ? exec.result.sectionB : [],
  };
}

export async function evaluateExamCopyStandalone(
  cfg: GeminiClientRuntimeConfig,
  params: {
    targetExam: string;
    subjectName: string;
    sectionB: ExamSectionBQuestion[];
    digitalAnswers: Record<string, string>;
    uploadedPages: AiAttachmentPayload[];
    pyqContext?: string;
    thinkingMode: AiThinkingMode;
  },
  onMeta?: (meta: AiExecutionMeta) => void
): Promise<ExamEvaluationResult> {
  const { models, keys } = requireUserKeys(cfg);
  const parts = [
    {
      text: `You are a certified ${params.targetExam} examiner grading ${params.subjectName}. Evaluate the student's descriptive answers against Section B questions and rubric.\nQuestions: ${JSON.stringify(
        params.sectionB
      )}\nDigital Answers: ${JSON.stringify(
        params.digitalAnswers
      )}\nReturn JSON { "overallFeedback": string, "evaluations": [{ "qNumber": string, "marksAwarded": number, "maxMarks": number, "examinerRemarks": string, "missingKeywords": string[] }] }.`,
    },
    ...(params.uploadedPages || []).map((p) => ({
      inlineData: { mimeType: p.mimeType, data: p.dataBase64 },
    })),
  ];

  const exec = await executeWithGeminiFallback({
    models,
    keys,
    run: async (apiKey, model) => {
      const ai = new GoogleGenAI({ apiKey });
      const res = await ai.models.generateContent({
        model,
        contents: [{ role: 'user', parts }],
        config: {
          responseMimeType: 'application/json',
          thinkingConfig: { thinkingLevel: resolveThinkingLevel(model, params.thinkingMode, true) },
        },
      });
      return parseJsonSafe<Partial<ExamEvaluationResult>>(res.text || '{}', {});
    },
  });

  onMeta?.({
    usedModel: exec.usedModel,
    usedKeySlot: exec.usedKeySlot,
    fallbackNotes: exec.fallbackNotes,
  });
  return {
    overallFeedback: exec.result.overallFeedback || '',
    evaluations: Array.isArray(exec.result.evaluations) ? exec.result.evaluations : [],
  };
}
