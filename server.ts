import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const execFileAsync = promisify(execFile);
import {
  DEFAULT_GEMINI_MODEL_ID,
  classifyGeminiError,
  executeWithGeminiFallback,
  extractStatusCodeFromError,
  resolveCompatibleThinkingLevel,
  resolveKeyCandidateOrder,
  resolveModelFallbackChain,
  resolveSelectedModelId,
} from './src/lib/geminiEngine.ts';
import {
  cleanGeneratedNotesHtml,
  isGeneratedNotesBlank,
} from './src/lib/aiAssistEngine.ts';
import {
  createNotesStreamBuffer,
  parseStructuredJsonReply,
} from './src/lib/aiStreamParser.ts';
import {
  extractBalancedJsonObject,
  parseYoutubeStoryboardCandidates,
} from './src/lib/youtubeFrameCapture.ts';
import {
  encodeDnsWireQueryPure,
  parseDnsWireResponsePure,
  validatePrivateDnsCustomUrl,
} from './src/lib/browserVaultEngine.ts';
import {
  buildDriveProxyTargetUrl,
  extractFilenameFromContentDisposition,
  runFfmpegPipeAsync,
} from './src/lib/serverMediaHelpers.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

type ThinkingMode = 'auto' | 'deep' | 'fast';

interface ParsedClientAiHeader {
  model?: string;
  customModel?: string;
  keys?: string[];
  activeKeyIndex?: number;
  fallbackOrder?: string[];
  keyFallbackOrder?: number[];
  perKeyModelSequences?: Record<number, string[]>;
}

function makeGeminiClient(apiKey: string): GoogleGenAI {
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function extractRequestGeminiConfig(req: Request) {
  let cfg: ParsedClientAiHeader = {};
  const rawHeader = req.headers['x-gemini-config'];
  if (typeof rawHeader === 'string' && rawHeader.trim()) {
    try {
      cfg = JSON.parse(rawHeader) as ParsedClientAiHeader;
    } catch {
      cfg = {};
    }
  }
  const bodyCfg = (req.body as { aiConfig?: ParsedClientAiHeader } | undefined)?.aiConfig;
  if (bodyCfg && typeof bodyCfg === 'object') {
    cfg = { ...cfg, ...bodyCfg };
  }

  const primaryModel = resolveSelectedModelId(cfg.model, cfg.customModel);
  const models = resolveModelFallbackChain(primaryModel, cfg.fallbackOrder);
  const keys = resolveKeyCandidateOrder(
    cfg.keys,
    cfg.activeKeyIndex,
    process.env.GEMINI_API_KEY,
    cfg.keyFallbackOrder,
    cfg.perKeyModelSequences
  );
  return {
    primaryModel,
    models,
    keys,
    activeKeyIndex: typeof cfg.activeKeyIndex === 'number' ? cfg.activeKeyIndex : 0,
  };
}

function resolveThinkingLevelForModel(
  modelId: string,
  mode: ThinkingMode = 'auto',
  isComplexTask = false
): ThinkingLevel {
  const mapped = resolveCompatibleThinkingLevel(modelId, mode, isComplexTask);
  if (mapped === 'MINIMAL') return ThinkingLevel.MINIMAL;
  if (mapped === 'LOW') return ThinkingLevel.LOW;
  if (mapped === 'MEDIUM') return ThinkingLevel.MEDIUM;
  if (mapped === 'XHIGH') return ThinkingLevel.XHIGH;
  return ThinkingLevel.HIGH;
}

function getErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err || 'Unexpected server error');
  const category = classifyGeminiError(err);
  if (category === 'transient_demand') {
    return 'Gemini is temporarily busy across fallback models. Please wait a few seconds and try again.';
  }
  return raw;
}

function getHttpStatusForGeminiError(err: unknown): number {
  const explicit = extractStatusCodeFromError(err);
  if (explicit && explicit >= 400 && explicit < 600) return explicit;
  const cat = classifyGeminiError(err);
  if (cat === 'transient_demand') return 503;
  if (cat === 'key_limit') return 429;
  return 500;
}

function writeSseEvent(res: Response, payload: Record<string, unknown>) {
  res.write(`data: ${JSON.stringify(payload)}\n\n`);
}

async function startServer() {
  const app = express();

  // Strict origin allowlist supporting Capacitor Android WebView and configured production domains
  const allowedOrigins = new Set(
    [
      'https://localhost',
      'capacitor://localhost',
      'http://localhost:3000',
      'http://localhost:5173',
      ...(process.env.ALLOWED_ORIGINS || '')
        .split(',')
        .map((o) => o.trim())
        .filter(Boolean),
    ]
  );

  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin && allowedOrigins.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-gemini-config, Authorization');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.use(express.json({ limit: '50mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, model: DEFAULT_GEMINI_MODEL_ID });
  });

  app.get('/api/gemini/status', (req: Request, res: Response) => {
    const cfg = extractRequestGeminiConfig(req);
    const configured = cfg.keys.length > 0;
    const populatedUserSlots = cfg.keys.filter((k) => k.slot > 0).length;
    res.json({
      configured,
      model: cfg.primaryModel,
      activeSlot: cfg.keys[0]?.slot ?? null,
      populatedUserSlots,
      hasServerEnvKey: Boolean(process.env.GEMINI_API_KEY?.trim()),
    });
  });

  // Key Slot Ping Tester (for 5-Slot Key Vault verification)
  app.post('/api/gemini/test-key', async (req: Request, res: Response) => {
    try {
      const { apiKey = '', model = DEFAULT_GEMINI_MODEL_ID } = req.body as {
        apiKey?: string;
        model?: string;
      };
      const cleanKey = apiKey.trim();
      if (!cleanKey) {
        res.status(400).json({ ok: false, error: 'Enter an API key in this slot first.' });
        return;
      }
      const cleanModel = resolveSelectedModelId(model, '');
      const ai = makeGeminiClient(cleanKey);
      const response = await ai.models.generateContent({
        model: cleanModel,
        contents: 'Reply with OK.',
        config: {
          thinkingConfig: { thinkingLevel: resolveThinkingLevelForModel(cleanModel, 'fast', false) },
        },
      });
      res.json({
        ok: true,
        model: cleanModel,
        reply: (response.text || 'OK').trim().slice(0, 40),
      });
    } catch (err) {
      res.status(200).json({
        ok: false,
        category: classifyGeminiError(err),
        error: getErrorMessage(err),
      });
    }
  });

  // 1. Unified Contextual AI Assist Streaming Chat (Multi-turn + Multi-file + Auto-Fallback)
  app.post('/api/gemini/chat-stream', async (req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');

    const streamAbort = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) {
        streamAbort.abort();
      }
    });

    try {
      const {
        history = [],
        message = '',
        files = [],
        contextItems = [],
        targetExam = 'CA Inter',
        thinkingMode = 'auto',
      } = req.body as {
        history?: Array<{ role: 'user' | 'model'; text: string }>;
        message?: string;
        files?: Array<{ name: string; mimeType: string; dataBase64: string }>;
        contextItems?: Array<{ label: string; kind: string; content: string }>;
        targetExam?: string;
        thinkingMode?: ThinkingMode;
      };

      const { keys, models } = extractRequestGeminiConfig(req);
      const contents: Array<{ role: string; parts: Array<Record<string, unknown>> }> = [];

      for (const turn of history.slice(-16)) {
        if (turn.text) {
          contents.push({
            role: turn.role === 'model' ? 'model' : 'user',
            parts: [{ text: turn.text }],
          });
        }
      }

      const currentParts: Array<Record<string, unknown>> = [];
      for (const f of files) {
        if (f?.dataBase64 && f?.mimeType) {
          currentParts.push({
            inlineData: {
              mimeType: f.mimeType,
              data: f.dataBase64,
            },
          });
        }
      }

      const contextSection =
        contextItems.length > 0
          ? `\n\nSelected Student Workspace Context:\n${contextItems
              .map((item, i) => `[${i + 1}. ${item.kind.toUpperCase()}: ${item.label}]\n${item.content.slice(0, 12000)}`)
              .join('\n\n')}`
          : '';

      currentParts.push({
        text: `${message || 'Analyze the selected materials thoroughly.'}${contextSection}`,
      });
      contents.push({ role: 'user', parts: currentParts });

      const isComplexTask = files.length > 0 || contextItems.length > 1 || message.length > 200;

      const outcome = await executeWithGeminiFallback({
        keys,
        models,
        signal: streamAbort.signal,
        run: async (apiKey, modelId) => {
          const ai = makeGeminiClient(apiKey);
          let localEmitted = false;
          const stream = await ai.models.generateContentStream({
            model: modelId,
            contents,
            config: {
              abortSignal: streamAbort.signal,
              systemInstruction: `You are an elite strategic academic mentor for ${targetExam}. Only reference workspace sources the student explicitly included in their selected context. Answer using clear structured prose, semantic HTML or Markdown formatting, KaTeX math ($...$ or $$...$$) where helpful, and Mermaid diagrams (\`\`\`mermaid ... \`\`\`) for flows or hierarchies when helpful.`,
              thinkingConfig: {
                thinkingLevel: resolveThinkingLevelForModel(modelId, thinkingMode, isComplexTask),
              },
            },
          });

          try {
            for await (const chunk of stream) {
              if (streamAbort.signal.aborted) {
                const abortErr = new Error('Client closed stream');
                abortErr.name = 'AbortError';
                throw abortErr;
              }
              if (chunk.text) {
                localEmitted = true;
                writeSseEvent(res, { text: chunk.text });
              }
            }
            if (!localEmitted) {
              throw Object.assign(
                new Error(`Model ${modelId} returned an empty chat stream. Switching fallback...`),
                { statusCode: 503 }
              );
            }
            return true;
          } catch (streamErr) {
            if (localEmitted && !streamAbort.signal.aborted) {
              throw Object.assign(new Error(getErrorMessage(streamErr)), { statusCode: 500, fatalNoRetry: true });
            }
            throw streamErr;
          }
        },
      });

      if (!res.writableEnded) {
        writeSseEvent(res, {
          done: true,
          meta: {
            usedModel: outcome.usedModel,
            usedKeySlot: outcome.usedKeySlot,
            fallbackNotes: outcome.fallbackNotes,
          },
        });
        res.end();
      }
    } catch (err) {
      if (!res.writableEnded) {
        if (!streamAbort.signal.aborted) {
          writeSseEvent(res, { error: getErrorMessage(err) });
        }
        res.end();
      }
    }
  });

  // 2. Notes Master Generator (SSE Streaming + Auto-Fallback + Zero-Blank Knowledge Fallback)
  app.post('/api/gemini/notes-stream', async (req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');

    const streamAbort = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) {
        streamAbort.abort();
      }
    });

    try {
      const {
        topic = '',
        subjectName = '',
        genType = 'comprehensive',
        personaInstruction = '',
        extraDirectives = '',
        sourceIssues = [],
        allowKnowledgeFallback = true,
        targetExam = 'CA Inter',
        thinkingMode = 'auto',
      } = req.body as {
        topic: string;
        subjectName?: string;
        genType?: string;
        personaInstruction?: string;
        extraDirectives?: string;
        sourceIssues?: string[];
        allowKnowledgeFallback?: boolean;
        targetExam?: string;
        thinkingMode?: ThinkingMode;
      };

      if (!topic.trim()) {
        writeSseEvent(res, { error: 'Topic or prompt is required to generate notes.' });
        res.end();
        return;
      }

      const typePrompts: Record<string, string> = {
        comprehensive: 'Produce comprehensive, textbook-depth master study notes with clean H1/H2/H3 structure, core definitions, legal/technical provisions, step-by-step worked illustrations, exception tables, and exam traps.',
        summary: 'Produce an executive 1-page last-day revision summary sheet with crisp bullet takeaways, key threshold figures, and comparison tables.',
        flowchart: 'Build clear conceptual architecture featuring valid Mermaid flowcharts wrapped in <div class="mermaid" data-mermaid-src="...">...</div> alongside concise explanatory sections.',
        comparison: 'Focus on structured side-by-side HTML comparison tables contrasting concepts, provisions, treatments, limits, and exceptions.',
        numerical: 'Focus on formula derivation, KaTeX equations ($...$ and $$...$$), and step-by-step solved numerical working notes.',
        casestudy: 'Focus on real exam case-law / scenario analysis: Facts, Legal Issue, Relevant Provision, Judicial/Examiner Analysis, and Conclusion.',
        pyq: 'Focus on Frequently Tested Exam Traps, High-Yield Previous Year Question patterns, Examiner Remarks, and common student mistakes to avoid.',
        memory: 'Create structured memory hooks, mnemonics, acronym anchors, and active-recall checkpoints for rapid retention.',
      };

      const isComplexNotes = genType === 'comprehensive' || genType === 'casestudy' || genType === 'numerical';
      const issueLines = Array.isArray(sourceIssues) && sourceIssues.length > 0
        ? `\nSource Readability Notes:\n${sourceIssues.map((s) => `- ${s}`).join('\n')}`
        : '';
      const knowledgeFallbackClause = allowKnowledgeFallback
        ? `\nCRITICAL FALLBACK RULE: If any attached link, YouTube URL, Google Drive document, or contextual excerpt cannot be read directly or is insufficient on its own, NEVER produce blank output or refuse. Automatically synthesize complete, authoritative, exam-ready notes from general/internet academic knowledge for "${topic}" (${targetExam}).`
        : '';

      const { keys, models } = extractRequestGeminiConfig(req);
      const outcome = await executeWithGeminiFallback({
        keys,
        models,
        signal: streamAbort.signal,
        run: async (apiKey, modelId) => {
          const ai = makeGeminiClient(apiKey);
          const buffered = createNotesStreamBuffer(isGeneratedNotesBlank, (chunk) => {
            writeSseEvent(res, { text: chunk });
          });
          const stream = await ai.models.generateContentStream({
            model: modelId,
            contents: `Generate semantic HTML study notes (without <html> or <body> tags, just rich semantic tags like <h1>, <h2>, <h3>, <p>, <ul>, <li>, <table>, <blockquote>, and optional <div class="mermaid" data-mermaid-src="...">) for:
Target Exam: ${targetExam}
Subject: ${subjectName || 'General'}
Topic: ${topic}
Mode Instructions: ${typePrompts[genType] || typePrompts.comprehensive}
${extraDirectives ? `Specific User Directives: ${extraDirectives}` : ''}${issueLines}${knowledgeFallbackClause}`,
            config: {
              abortSignal: streamAbort.signal,
              systemInstruction: `${personaInstruction || 'Teach with deep academic rigor and clarity.'} Output clean semantic HTML only (no markdown backticks wrapping the whole HTML). Use LaTeX math ($...$ or $$...$$) when needed. Never return an empty response.`,
              thinkingConfig: {
                thinkingLevel: resolveThinkingLevelForModel(modelId, thinkingMode, isComplexNotes),
              },
            },
          });

          try {
            for await (const chunk of stream) {
              if (streamAbort.signal.aborted) {
                const abortErr = new Error('Client closed notes stream');
                abortErr.name = 'AbortError';
                throw abortErr;
              }
              if (chunk.text) {
                buffered.push(chunk.text);
              }
            }

            // Guard against silent blank / empty-tag generations: auto-fallback cleanly without stub prefix
            if (isGeneratedNotesBlank(buffered.getCollected())) {
              const fallbackResp = await ai.models.generateContent({
                model: modelId,
                contents: `Write complete, comprehensive, exam-ready semantic HTML study notes for "${topic}" (${subjectName || 'General'}, Target Exam: ${targetExam}) in "${genType}" mode using authoritative textbook and internet knowledge. Include <h1>, <h2>, clear structured sections, bullet takeaways, and exam traps. Output clean HTML only without markdown fences.`,
                config: {
                  abortSignal: streamAbort.signal,
                  systemInstruction: 'Output clean semantic HTML study notes only. Never return an empty or refused response.',
                  thinkingConfig: {
                    thinkingLevel: resolveThinkingLevelForModel(modelId, 'auto', false),
                  },
                },
              });
              const cleanRetry = cleanGeneratedNotesHtml(fallbackResp.text || '');
              if (!isGeneratedNotesBlank(cleanRetry)) {
                if (buffered.hasReleased()) {
                  writeSseEvent(res, { reset: true });
                }
                writeSseEvent(res, { text: cleanRetry });
                return true;
              }
              throw Object.assign(
                new Error(`Model ${modelId} returned blank notes for "${topic}". Trying next fallback model...`),
                { statusCode: 404 }
              );
            }

            return true;
          } catch (streamErr) {
            if (buffered.hasReleased() && !streamAbort.signal.aborted) {
              throw Object.assign(new Error(getErrorMessage(streamErr)), { statusCode: 500 });
            }
            throw streamErr;
          }
        },
      });

      if (!res.writableEnded) {
        writeSseEvent(res, {
          done: true,
          meta: {
            usedModel: outcome.usedModel,
            usedKeySlot: outcome.usedKeySlot,
            fallbackNotes: outcome.fallbackNotes,
          },
        });
        res.end();
      }
    } catch (err) {
      if (!res.writableEnded) {
        if (!streamAbort.signal.aborted) {
          writeSseEvent(res, { error: getErrorMessage(err) });
        }
        res.end();
      }
    }
  });

  // 3. Notes Inline AI Assist
  app.post('/api/gemini/notes-assist', async (req: Request, res: Response) => {
    try {
      const {
        selectedText = '',
        action = 'Explain This',
        extra = '',
        personaInstruction = '',
        thinkingMode = 'fast',
      } = req.body as {
        selectedText: string;
        action?: string;
        extra?: string;
        personaInstruction?: string;
        thinkingMode?: ThinkingMode;
      };

      if (!selectedText.trim()) {
        res.status(400).json({ error: 'Selected text is required.' });
        return;
      }

      const { keys, models } = extractRequestGeminiConfig(req);
      const outcome = await executeWithGeminiFallback({
        keys,
        models,
        run: async (apiKey, modelId) => {
          const ai = makeGeminiClient(apiKey);
          return ai.models.generateContent({
            model: modelId,
            contents: `Action: ${action}. ${extra ? `User Note: ${extra}.` : ''}
Return useful semantic HTML only (no outer markdown fences). Selected text:\n${selectedText}`,
            config: {
              systemInstruction: `You are assisting with a study note. Persona: ${personaInstruction || 'Clear academic teacher'}. Do not assume insertion position.`,
              thinkingConfig: {
                thinkingLevel: resolveThinkingLevelForModel(modelId, thinkingMode, action === 'Create Flowchart' || action === 'Make Notes'),
              },
            },
          });
        },
      });

      res.json({
        html: outcome.result.text ?? '',
        meta: {
          usedModel: outcome.usedModel,
          usedKeySlot: outcome.usedKeySlot,
          fallbackNotes: outcome.fallbackNotes,
        },
      });
    } catch (err) {
      res.status(getHttpStatusForGeminiError(err)).json({ error: getErrorMessage(err) });
    }
  });

  // 4. Flashcards Batch Generator
  app.post('/api/gemini/flashcards', async (req: Request, res: Response) => {
    try {
      const {
        topic = '',
        subjectName = '',
        count = 30,
        customInstruction = '',
        sources = [],
        targetExam = 'CA Inter',
        thinkingMode = 'auto',
      } = req.body as {
        topic: string;
        subjectName?: string;
        count?: number;
        customInstruction?: string;
        sources?: Array<{ title: string; kind: string; content: string }>;
        targetExam?: string;
        thinkingMode?: ThinkingMode;
      };

      const sourceBlock = Array.isArray(sources) && sources.length > 0
        ? `\nAttached Study Sources (ground cards strictly in these materials first):\n${sources
            .slice(0, 12)
            .map((s, idx) => `--- Source ${idx + 1}: ${s.title} (${s.kind}) ---\n${String(s.content || '').slice(0, 6000)}`)
            .join('\n\n')}`
        : '';

      if (!topic.trim() && !sourceBlock) {
        res.status(400).json({ error: 'Topic or attached source material is required.' });
        return;
      }

      const effectiveTopic = topic.trim() || sources[0]?.title || subjectName || 'Study Sources';
      const clampedCount = Math.min(120, Math.max(5, Number(count) || 25));
      const { keys, models } = extractRequestGeminiConfig(req);

      const outcome = await executeWithGeminiFallback({
        keys,
        models,
        run: async (apiKey, modelId) => {
          const ai = makeGeminiClient(apiKey);
          return ai.models.generateContent({
            model: modelId,
            contents: `Generate exactly ${clampedCount} high-yield active recall flashcards for "${effectiveTopic}" (${subjectName || targetExam}).
Cover definitions, numerical thresholds, exceptions, accounting/tax/legal treatments, and exam traps thoroughly without shallow repetition.
${customInstruction ? `Custom Directives: ${customInstruction}` : ''}${sourceBlock}`,
            config: {
              systemInstruction: `You are an expert ${targetExam} active-recall deck author. Keep questions sharp and answers crisp, accurate, and exam-ready.`,
              thinkingConfig: {
                thinkingLevel: resolveThinkingLevelForModel(modelId, thinkingMode, true),
              },
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    question: { type: Type.STRING, description: 'Front of card question or concept prompt' },
                    answer: { type: Type.STRING, description: 'Back of card precise answer with key rule or numbers' },
                  },
                  required: ['question', 'answer'],
                },
              },
            },
          });
        },
      });

      const parsed = parseStructuredJsonReply<unknown[]>(outcome.result.text || '[]', []);
      res.json({
        cards: Array.isArray(parsed) ? parsed : [],
        meta: {
          usedModel: outcome.usedModel,
          usedKeySlot: outcome.usedKeySlot,
          fallbackNotes: outcome.fallbackNotes,
        },
      });
    } catch (err) {
      res.status(getHttpStatusForGeminiError(err)).json({ error: getErrorMessage(err) });
    }
  });

  // 5. MCQs & Caselets Batch Generator
  app.post('/api/gemini/mcqs', async (req: Request, res: Response) => {
    try {
      const {
        topic = '',
        subjectName = '',
        count = 30,
        customInstruction = '',
        sources = [],
        targetExam = 'CA Inter',
        thinkingMode = 'auto',
      } = req.body as {
        topic: string;
        subjectName?: string;
        count?: number;
        customInstruction?: string;
        sources?: Array<{ title: string; kind: string; content: string }>;
        targetExam?: string;
        thinkingMode?: ThinkingMode;
      };

      const sourceBlock = Array.isArray(sources) && sources.length > 0
        ? `\nAttached Study Sources (ground MCQs & case scenarios strictly in these materials first):\n${sources
            .slice(0, 12)
            .map((s, idx) => `--- Source ${idx + 1}: ${s.title} (${s.kind}) ---\n${String(s.content || '').slice(0, 6000)}`)
            .join('\n\n')}`
        : '';

      if (!topic.trim() && !sourceBlock) {
        res.status(400).json({ error: 'Topic or attached source material is required.' });
        return;
      }

      const effectiveTopic = topic.trim() || sources[0]?.title || subjectName || 'Study Sources';
      const clampedCount = Math.min(120, Math.max(5, Number(count) || 25));
      const { keys, models } = extractRequestGeminiConfig(req);

      const outcome = await executeWithGeminiFallback({
        keys,
        models,
        run: async (apiKey, modelId) => {
          const ai = makeGeminiClient(apiKey);
          return ai.models.generateContent({
            model: modelId,
            contents: `Generate ${clampedCount} rigorous exam-standard MCQs including integrated multi-part Case Study Scenarios for:
Target Exam: ${targetExam}
Subject: ${subjectName || 'General'}
Topic: ${effectiveTopic}
${customInstruction ? `Directives: ${customInstruction}` : ''}${sourceBlock}
Make distractors subtle and realistic. Include a concise caseScenario where applicable (or empty string for standalone MCQs) and a precise explanation referencing the rule/computation.`,
            config: {
              systemInstruction: `You are an official ${targetExam} examination question paper setter. Every question must have 4 options, and correctAnswer must exactly match one of the 4 option strings.`,
              thinkingConfig: {
                thinkingLevel: resolveThinkingLevelForModel(modelId, thinkingMode, true),
              },
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    caseScenario: { type: Type.STRING, description: 'Integrated case scenario text if applicable, else empty string' },
                    question: { type: Type.STRING, description: 'The MCQ question stem' },
                    options: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                      description: 'Exactly 4 answer choices',
                    },
                    correctAnswer: { type: Type.STRING, description: 'Exact string matching one of the 4 options' },
                    explanation: { type: Type.STRING, description: 'Detailed solution explaining why the answer is right' },
                  },
                  required: ['question', 'options', 'correctAnswer', 'explanation'],
                },
              },
            },
          });
        },
      });

      const parsed = parseStructuredJsonReply<unknown[]>(outcome.result.text || '[]', []);
      res.json({
        items: Array.isArray(parsed) ? parsed : [],
        meta: {
          usedModel: outcome.usedModel,
          usedKeySlot: outcome.usedKeySlot,
          fallbackNotes: outcome.fallbackNotes,
        },
      });
    } catch (err) {
      res.status(getHttpStatusForGeminiError(err)).json({ error: getErrorMessage(err) });
    }
  });

  // 5b. Unified Study Studio Tool Generator (Quiz, Mind Map, Study Slides, Cheat Sheet)
  app.post('/api/gemini/study-tool', async (req: Request, res: Response) => {
    try {
      const {
        toolType = 'quiz',
        topic = '',
        subjectName = '',
        count = 10,
        customInstruction = '',
        sources = [],
        targetExam = 'CA Inter',
        thinkingMode = 'auto',
      } = req.body as {
        toolType: 'quiz' | 'mindmap' | 'slides' | 'cheatsheet';
        topic: string;
        subjectName?: string;
        count?: number;
        customInstruction?: string;
        sources?: Array<{ title: string; kind: string; content: string }>;
        targetExam?: string;
        thinkingMode?: ThinkingMode;
      };

      const sourceBlock = Array.isArray(sources) && sources.length > 0
        ? `\nAttached Study Sources (prioritize grounding all generated knowledge directly from these materials):\n${sources
            .slice(0, 12)
            .map((s, idx) => `--- Source ${idx + 1}: ${s.title} (${s.kind}) ---\n${String(s.content || '').slice(0, 6000)}`)
            .join('\n\n')}`
        : '';

      if (!topic.trim() && !sourceBlock) {
        res.status(400).json({ error: 'Select a topic or add at least one source before generating.' });
        return;
      }

      const effectiveTopic = topic.trim() || sources[0]?.title || subjectName || 'Study Sources';
      const clampedCount = Math.min(60, Math.max(5, Number(count) || 10));
      const { keys, models } = extractRequestGeminiConfig(req);

      let prompt = '';
      let systemInstruction = '';
      let responseSchema: Record<string, unknown>;

      if (toolType === 'quiz') {
        prompt = `Create a mixed interactive practice quiz with ${clampedCount} questions for "${effectiveTopic}" (${subjectName || targetExam}).
Include a balanced mix of "mcq" (4 options), "true-false" (2 options: ["True", "False"]), and concise "short" recall questions.
${customInstruction ? `Focus Directives: ${customInstruction}` : ''}${sourceBlock}`;
        systemInstruction = `You are a ${targetExam} quiz designer. Return structured JSON with a "title" and "questions" array. For "mcq" and "true-false", "correctAnswer" must exactly match one entry in "options".`;
        responseSchema = {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            questions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  questionType: { type: Type.STRING, description: 'One of: mcq, true-false, short' },
                  prompt: { type: Type.STRING },
                  options: { type: Type.ARRAY, items: { type: Type.STRING } },
                  correctAnswer: { type: Type.STRING },
                  explanation: { type: Type.STRING },
                },
                required: ['questionType', 'prompt', 'correctAnswer', 'explanation'],
              },
            },
          },
          required: ['title', 'questions'],
        };
      } else if (toolType === 'mindmap') {
        prompt = `Build a comprehensive hierarchical Mind Map for "${effectiveTopic}" (${subjectName || targetExam}).
Create a clear central root node with 4-6 major conceptual branches, each expanding into 2-4 specific sub-nodes (and leaf details where helpful) covering rules, thresholds, exceptions, and relationships.
${customInstruction ? `Focus Directives: ${customInstruction}` : ''}${sourceBlock}`;
        systemInstruction = `You are an expert ${targetExam} visual knowledge architect. Return crisp, well-organized Mind Map JSON with concise node labels (2-6 words) and 1-sentence summaries.`;
        const leafNodeSchema = {
          type: Type.OBJECT,
          properties: {
            id: { type: Type.STRING },
            label: { type: Type.STRING },
            summary: { type: Type.STRING },
          },
          required: ['label'],
        };
        const subBranchSchema = {
          type: Type.OBJECT,
          properties: {
            id: { type: Type.STRING },
            label: { type: Type.STRING },
            summary: { type: Type.STRING },
            children: { type: Type.ARRAY, items: leafNodeSchema },
          },
          required: ['label'],
        };
        const branchSchema = {
          type: Type.OBJECT,
          properties: {
            id: { type: Type.STRING },
            label: { type: Type.STRING },
            summary: { type: Type.STRING },
            children: { type: Type.ARRAY, items: subBranchSchema },
          },
          required: ['label', 'children'],
        };
        responseSchema = {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            subtitle: { type: Type.STRING },
            root: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                label: { type: Type.STRING },
                summary: { type: Type.STRING },
                children: { type: Type.ARRAY, items: branchSchema },
              },
              required: ['label', 'children'],
            },
          },
          required: ['title', 'root'],
        };
      } else if (toolType === 'slides') {
        const slideCount = Math.min(30, Math.max(5, Number(count) || 8));
        prompt = `Create a structured ${slideCount}-slide Study Presentation Deck for "${effectiveTopic}" (${subjectName || targetExam}).
Each slide must have a crisp title, 3-5 high-signal bullet points, a 1-line Key Takeaway, and brief speaker notes explaining intuition or exam traps.
${customInstruction ? `Focus Directives: ${customInstruction}` : ''}${sourceBlock}`;
        systemInstruction = `You are a master educator preparing crisp revision slides for ${targetExam}. Keep bullets scannable and rich with concrete facts/rules.`;
        responseSchema = {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            subtitle: { type: Type.STRING },
            slides: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  bullets: { type: Type.ARRAY, items: { type: Type.STRING } },
                  keyTakeaway: { type: Type.STRING },
                  speakerNotes: { type: Type.STRING },
                },
                required: ['title', 'bullets', 'keyTakeaway'],
              },
            },
          },
          required: ['title', 'slides'],
        };
      } else {
        prompt = `Create a high-yield Exam Revision Cheat Sheet & Traps Digest for "${effectiveTopic}" (${subjectName || targetExam}).
Organize into 4-6 logical sections covering core rules, formulas/limits/provisions, and common exam traps students miss.
${customInstruction ? `Focus Directives: ${customInstruction}` : ''}${sourceBlock}`;
        systemInstruction = `You are a ${targetExam} revision specialist. Output dense, high-accuracy structured JSON sections.`;
        responseSchema = {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            subtitle: { type: Type.STRING },
            sections: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  heading: { type: Type.STRING },
                  points: { type: Type.ARRAY, items: { type: Type.STRING } },
                  formulas: { type: Type.ARRAY, items: { type: Type.STRING } },
                  examTraps: { type: Type.ARRAY, items: { type: Type.STRING } },
                },
                required: ['heading', 'points'],
              },
            },
          },
          required: ['title', 'sections'],
        };
      }

      const outcome = await executeWithGeminiFallback({
        keys,
        models,
        run: async (apiKey, modelId) => {
          const ai = makeGeminiClient(apiKey);
          return ai.models.generateContent({
            model: modelId,
            contents: prompt,
            config: {
              systemInstruction,
              thinkingConfig: {
                thinkingLevel: resolveThinkingLevelForModel(modelId, thinkingMode, true),
              },
              responseMimeType: 'application/json',
              responseSchema,
            },
          });
        },
      });

      const parsed = parseStructuredJsonReply<Record<string, unknown>>(outcome.result.text || '{}', {});
      res.json({
        artifact: parsed,
        meta: {
          usedModel: outcome.usedModel,
          usedKeySlot: outcome.usedKeySlot,
          fallbackNotes: outcome.fallbackNotes,
        },
      });
    } catch (err) {
      res.status(getHttpStatusForGeminiError(err)).json({ error: getErrorMessage(err) });
    }
  });

  // 6. AI Study Strategist Natural-Language Schedule Operations
  app.post('/api/gemini/planner', async (req: Request, res: Response) => {
    try {
      const {
        command = '',
        todayISO = '',
        studyEndISO = '',
        topics = [],
        subjects = [],
        thinkingMode = 'auto',
      } = req.body as {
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
        thinkingMode?: ThinkingMode;
      };

      if (!command.trim()) {
        res.status(400).json({ error: 'Planner command cannot be empty.' });
        return;
      }

      const { keys, models } = extractRequestGeminiConfig(req);
      const outcome = await executeWithGeminiFallback({
        keys,
        models,
        run: async (apiKey, modelId) => {
          const ai = makeGeminiClient(apiKey);
          return ai.models.generateContent({
            model: modelId,
            contents: `Analyze this student scheduling request and generate exact deterministic modifications to their syllabus topics.
Today (IST): ${todayISO}
Study Cutoff Date: ${studyEndISO}
Subjects: ${JSON.stringify(subjects)}
Topics Summary: ${JSON.stringify(topics.slice(0, 120))}

Student Request: "${command}"`,
            config: {
              systemInstruction: `You are BELIVER AI Study Strategist. Return structured JSON operations referencing real topic "id" values from Topics Summary. Only use action values: "assign_date", "update_hours", "prioritize", "mark_complete", "clear_date". Format targetDate as YYYY-MM-DD.`,
              thinkingConfig: {
                thinkingLevel: resolveThinkingLevelForModel(modelId, thinkingMode, true),
              },
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  summary: { type: Type.STRING, description: 'Clear human explanation of the proposed changes' },
                  operations: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        topicId: { type: Type.STRING },
                        topicTitle: { type: Type.STRING },
                        action: { type: Type.STRING },
                        targetDate: { type: Type.STRING },
                        hours: { type: Type.NUMBER },
                        reason: { type: Type.STRING },
                      },
                      required: ['topicId', 'topicTitle', 'action', 'reason'],
                    },
                  },
                },
                required: ['summary', 'operations'],
              },
            },
          });
        },
      });

      const parsed = parseStructuredJsonReply<Record<string, unknown>>(outcome.result.text || '{}', {});
      res.json({
        ...parsed,
        meta: {
          usedModel: outcome.usedModel,
          usedKeySlot: outcome.usedKeySlot,
          fallbackNotes: outcome.fallbackNotes,
        },
      });
    } catch (err) {
      res.status(getHttpStatusForGeminiError(err)).json({ error: getErrorMessage(err) });
    }
  });

  // 7. Exam Studio Pro Stage 1: Paper Synthesis
  app.post('/api/gemini/exam-synthesize', async (req: Request, res: Response) => {
    try {
      const {
        subjectName = '',
        targetExam = 'CA Inter',
        totalMarks = 100,
        difficulty = 'Exam Standard (PYQ Calibrated)',
        ratio = '30:70',
        focusTopics = '',
        examModel = 'full',
        pyqContext = '',
        sources = [],
        thinkingMode = 'auto',
      } = req.body as {
        subjectName: string;
        targetExam?: string;
        totalMarks?: number;
        difficulty?: string;
        ratio?: string;
        focusTopics?: string;
        examModel?: string;
        pyqContext?: string;
        sources?: Array<{ title: string; kind: string; content: string }>;
        thinkingMode?: ThinkingMode;
      };

      const clampedMarks = Math.min(150, Math.max(15, Number(totalMarks) || 100));
      const examSourceBlock = Array.isArray(sources) && sources.length > 0
        ? `\nAttached Study Sources (prioritize scenarios, figures & statutory provisions from these sources):\n${sources
            .slice(0, 12)
            .map((s, idx) => `--- Source ${idx + 1}: ${s.title} (${s.kind}) ---\n${String(s.content || '').slice(0, 6000)}`)
            .join('\n\n')}`
        : '';

      const { keys, models } = extractRequestGeminiConfig(req);
      const outcome = await executeWithGeminiFallback({
        keys,
        models,
        run: async (apiKey, modelId) => {
          const ai = makeGeminiClient(apiKey);
          return ai.models.generateContent({
            model: modelId,
            contents: `Generate an authoritative mock exam paper:
Target Exam: ${targetExam}
Subject: ${subjectName}
Total Marks: ${clampedMarks}
Paper Type: ${examModel === 'chapter' ? 'Chapter Test' : 'Full Mock Paper'}
MCQ : Descriptive Ratio: ${ratio}
Difficulty Standard: ${difficulty}
Focus Topics: ${focusTopics || 'Comprehensive Subject Coverage'}
${pyqContext ? `Reference PYQ & Examiner Standards Bank:\n${pyqContext}` : ''}${examSourceBlock}

Ensure Section A MCQ total marks + Section B Descriptive marks accurately reflect Total Marks (${clampedMarks}). Include detailed RTI-style suggested solution & step-wise marking rubrics for every descriptive question.`,
            config: {
              systemInstruction: `You are the official Question Paper Synthesis Committee for ${targetExam}. Output clean structured JSON matching the schema.`,
              thinkingConfig: {
                thinkingLevel: resolveThinkingLevelForModel(modelId, thinkingMode, true),
              },
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  sectionA: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        caseScenario: { type: Type.STRING },
                        question: { type: Type.STRING },
                        options: { type: Type.ARRAY, items: { type: Type.STRING } },
                        correctAnswer: { type: Type.STRING },
                        marks: { type: Type.NUMBER },
                        explanation: { type: Type.STRING },
                      },
                      required: ['question', 'options', 'correctAnswer', 'marks', 'explanation'],
                    },
                  },
                  sectionB: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        qNumber: { type: Type.STRING },
                        question: { type: Type.STRING },
                        marks: { type: Type.NUMBER },
                        suggestedSolution: { type: Type.STRING },
                        stepMarkingRubric: {
                          type: Type.ARRAY,
                          items: {
                            type: Type.OBJECT,
                            properties: {
                              step: { type: Type.STRING },
                              marks: { type: Type.NUMBER },
                            },
                            required: ['step', 'marks'],
                          },
                        },
                      },
                      required: ['qNumber', 'question', 'marks', 'suggestedSolution'],
                    },
                  },
                },
                required: ['title', 'sectionA', 'sectionB'],
              },
            },
          });
        },
      });

      const parsed = parseStructuredJsonReply<Record<string, unknown>>(outcome.result.text || '{}', {});
      res.json({
        ...parsed,
        meta: {
          usedModel: outcome.usedModel,
          usedKeySlot: outcome.usedKeySlot,
          fallbackNotes: outcome.fallbackNotes,
        },
      });
    } catch (err) {
      res.status(getHttpStatusForGeminiError(err)).json({ error: getErrorMessage(err) });
    }
  });

  // 8. Exam Studio Pro Stage 2: Multimodal Certified Copy Evaluation
  app.post('/api/gemini/exam-evaluate', async (req: Request, res: Response) => {
    try {
      const {
        targetExam = 'CA Inter',
        subjectName = '',
        sectionB = [],
        digitalAnswers = {},
        uploadedPages = [],
        pyqContext = '',
        thinkingMode = 'auto',
      } = req.body as {
        targetExam?: string;
        subjectName?: string;
        sectionB: Array<{ qNumber: string; question: string; marks: number; suggestedSolution: string }>;
        digitalAnswers?: Record<string, string>;
        uploadedPages?: Array<{ name: string; mimeType: string; dataBase64: string }>;
        pyqContext?: string;
        thinkingMode?: ThinkingMode;
      };

      const parts: Array<Record<string, unknown>> = [];
      for (const page of uploadedPages) {
        if (page?.dataBase64 && page?.mimeType) {
          parts.push({
            inlineData: {
              mimeType: page.mimeType,
              data: page.dataBase64,
            },
          });
        }
      }

      parts.push({
        text: `Evaluate the student's descriptive answers for ${targetExam} (${subjectName}) strictly like an official RTI certified copy examiner.
Questions & Model Answers:
${JSON.stringify(sectionB)}

Typed Digital Answers (by index 0..n-1):
${JSON.stringify(digitalAnswers)}

Handwritten Answer Sheet Pages Attached: ${uploadedPages.length} page(s).
${pyqContext ? `Reference Examiner Standards:\n${pyqContext}` : ''}

Grade each descriptive question index fairly based on step-marking logic, conceptual accuracy, working notes, and legal/technical citations.
For each question, also provide:
- annotatedAnswerHtml: The student's answer preserved verbatim in HTML, enhanced with inline <span class="evaluated-step-badge">+XM Step</span> for valid steps and <span class="evaluated-mistake-highlight">...</span> <span class="evaluated-mistake-badge">-XM Reason</span> for deductions.
- presentationDiagnostic: 1 sentence on presentation, format, or working note structure.
- citationDiagnostic: 1 sentence on statutory section / standard / formula citation accuracy.
- remedyDiagnostic: 1 actionable tip to score full marks in this question.`,
      });

      const { keys, models } = extractRequestGeminiConfig(req);
      const outcome = await executeWithGeminiFallback({
        keys,
        models,
        run: async (apiKey, modelId) => {
          const ai = makeGeminiClient(apiKey);
          return ai.models.generateContent({
            model: modelId,
            contents: { parts },
            config: {
              systemInstruction: `You are a strict official ${targetExam} certified-copy examiner. Return JSON with step-by-step evaluation for every Section B question.`,
              thinkingConfig: {
                thinkingLevel: resolveThinkingLevelForModel(modelId, thinkingMode, true),
              },
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  overallFeedback: { type: Type.STRING },
                  evaluations: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        qIndex: { type: Type.INTEGER },
                        qNumber: { type: Type.STRING },
                        maxMarks: { type: Type.NUMBER },
                        marksAwarded: { type: Type.NUMBER },
                        examinerRemarks: { type: Type.STRING },
                        improvementTip: { type: Type.STRING },
                        annotatedAnswerHtml: { type: Type.STRING },
                        presentationDiagnostic: { type: Type.STRING },
                        citationDiagnostic: { type: Type.STRING },
                        remedyDiagnostic: { type: Type.STRING },
                      },
                      required: ['qIndex', 'qNumber', 'maxMarks', 'marksAwarded', 'examinerRemarks'],
                    },
                  },
                },
                required: ['overallFeedback', 'evaluations'],
              },
            },
          });
        },
      });

      const parsed = parseStructuredJsonReply<Record<string, unknown>>(outcome.result.text || '{}', {});
      res.json({
        ...parsed,
        meta: {
          usedModel: outcome.usedModel,
          usedKeySlot: outcome.usedKeySlot,
          fallbackNotes: outcome.fallbackNotes,
        },
      });
    } catch (err) {
      res.status(getHttpStatusForGeminiError(err)).json({ error: getErrorMessage(err) });
    }
  });

  // Safe same-origin YouTube thumbnail proxy for screenshot embedding inside Notes
  app.get(['/api/yt/thumbnail', '/api/yt/thumb'], async (req: Request, res: Response) => {
    const rawId = typeof req.query.id === 'string' ? req.query.id.trim() : '';
    if (!/^[A-Za-z0-9_-]{11}$/.test(rawId)) {
      res.status(400).json({ error: 'Invalid YouTube video id.' });
      return;
    }
    const candidates = [
      `https://i.ytimg.com/vi/${rawId}/hqdefault.jpg`,
      `https://i.ytimg.com/vi/${rawId}/mqdefault.jpg`,
    ];
    for (const targetUrl of candidates) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
      try {
        const upstream = await fetch(targetUrl, {
          signal: controller.signal,
          headers: { 'User-Agent': 'BeliverStudyStudio/1.0' },
        });
        clearTimeout(timeout);
        if (!upstream.ok) continue;
        const ctype = upstream.headers.get('content-type') || 'image/jpeg';
        if (!ctype.startsWith('image/')) continue;
        const ab = await upstream.arrayBuffer();
        if (ab.byteLength === 0 || ab.byteLength > 5 * 1024 * 1024) continue;
        const cleanMime = ctype.split(';')[0] || 'image/jpeg';
        const dataUrl = `data:${cleanMime};base64,${Buffer.from(ab).toString('base64')}`;
        res.setHeader('Cache-Control', 'public, max-age=3600');
        res.json({ ok: true, mimeType: cleanMime, dataUrl });
        return;
      } catch {
        clearTimeout(timeout);
      }
    }
    res.status(404).json({ ok: false, error: 'YouTube thumbnail unavailable.' });
  });

  // Extract actual YouTube video frame at exact timestamp `t` via ffmpeg stream seek / storyboard crop / cover fallback
  app.get('/api/yt/frame', async (req: Request, res: Response) => {
    const rawId = typeof req.query.id === 'string' ? req.query.id.trim() : '';
    const rawT = Number(req.query.t ?? 0);
    if (!/^[A-Za-z0-9_-]{11}$/.test(rawId)) {
      res.status(400).json({ ok: false, error: 'Invalid YouTube video id.' });
      return;
    }
    const secs = Number.isFinite(rawT) ? Math.max(0, Math.min(43200, Math.floor(rawT))) : 0;

    type PlayerRespShape = {
      videoDetails?: { lengthSeconds?: string };
      streamingData?: {
        formats?: Array<{ url?: string; mimeType?: string; height?: number; width?: number }>;
        adaptiveFormats?: Array<{ url?: string; mimeType?: string; height?: number; width?: number }>;
      };
      storyboards?: { playerStoryboardSpecRenderer?: { spec?: string } };
    };

    const tryFetchPlayerResp = async (): Promise<PlayerRespShape | null> => {
      // 1. Fetch watch page HTML with consent cookie + balanced JSON extraction
      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 4500);
        const r = await fetch(`https://www.youtube.com/watch?v=${rawId}&hl=en`, {
          signal: ctrl.signal,
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/135.0.0.0 Safari/537.36',
            'Accept-Language': 'en-US,en;q=0.9',
            Cookie: 'CONSENT=YES+cb.20240101-00-p0.en+FX+999',
          },
        });
        clearTimeout(timer);
        if (r.ok) {
          const html = await r.text();
          const rawJson = extractBalancedJsonObject(html, 'ytInitialPlayerResponse');
          if (rawJson) {
            const parsed = JSON.parse(rawJson) as PlayerRespShape;
            if (parsed?.storyboards?.playerStoryboardSpecRenderer?.spec || parsed?.streamingData) {
              return parsed;
            }
          }
        }
      } catch {
        // continue to InnerTube fallback
      }

      // 2. Fallback: YouTube InnerTube player API (returns storyboard spec & video metadata cleanly)
      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 4500);
        const r = await fetch('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
          method: 'POST',
          signal: ctrl.signal,
          headers: {
            'Content-Type': 'application/json',
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/135.0.0.0 Safari/537.36',
            Origin: 'https://www.youtube.com',
            Referer: `https://www.youtube.com/watch?v=${rawId}`,
          },
          body: JSON.stringify({
            videoId: rawId,
            context: {
              client: {
                clientName: 'WEB',
                clientVersion: '2.20250401.00.00',
                hl: 'en',
                gl: 'US',
              },
            },
          }),
        });
        clearTimeout(timer);
        if (r.ok) {
          const parsed = (await r.json()) as PlayerRespShape;
          if (parsed?.storyboards?.playerStoryboardSpecRenderer?.spec || parsed?.streamingData) {
            return parsed;
          }
        }
      } catch {
        // continue
      }

      return null;
    };

    try {
      const player = await tryFetchPlayerResp();
      if (player) {
        // 1. Priority: Extract exact timestamp frame from official YouTube Storyboard tiles (highest tier first)
        const spec = player.storyboards?.playerStoryboardSpecRenderer?.spec;
        if (spec) {
          const durationSec = Number(player.videoDetails?.lengthSeconds || 0);
          const candidates = parseYoutubeStoryboardCandidates(spec, durationSec, secs);
          for (const cand of candidates) {
            try {
              const sCtrl = new AbortController();
              const sTimer = setTimeout(() => sCtrl.abort(), 4000);
              const sheetRes = await fetch(cand.sheetUrl, {
                signal: sCtrl.signal,
                headers: {
                  'User-Agent':
                    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/135.0.0.0 Safari/537.36',
                },
              });
              clearTimeout(sTimer);

              if (sheetRes.ok) {
                const sheetBuf = Buffer.from(await sheetRes.arrayBuffer());
                const cropped = await runFfmpegPipeAsync(
                  '/usr/bin/ffmpeg',
                  [
                    '-loglevel',
                    'error',
                    '-f',
                    'image2pipe',
                    '-i',
                    'pipe:0',
                    '-vf',
                    `crop=${cand.tileWidth}:${cand.tileHeight}:${cand.cropX}:${cand.cropY},scale=720:-2`,
                    '-frames:v',
                    '1',
                    '-q:v',
                    '2',
                    '-f',
                    'image2pipe',
                    '-vcodec',
                    'mjpeg',
                    'pipe:1',
                  ],
                  sheetBuf,
                  { timeoutMs: 4200, maxOutputBytes: 4 * 1024 * 1024 }
                );

                if (cropped && cropped.byteLength > 200) {
                  res.json({
                    ok: true,
                    frameSource: 'storyboard',
                    timestamp: secs,
                    mimeType: 'image/jpeg',
                    dataUrl: `data:image/jpeg;base64,${cropped.toString('base64')}`,
                  });
                  return;
                }
              }
            } catch {
              // try next storyboard resolution tier
            }
          }
        }

        // 2. Fallback: if video direct formats exist with valid URLs
        const allFormats = [
          ...(player.streamingData?.formats || []),
          ...(player.streamingData?.adaptiveFormats || []),
        ].filter(
          (f) =>
            typeof f.url === 'string' &&
            f.url.startsWith('https://') &&
            /video\/(mp4|webm)/i.test(f.mimeType || '')
        );

        allFormats.sort((a, b) => Math.abs((a.height || 480) - 480) - Math.abs((b.height || 480) - 480));
        const chosen = allFormats[0];
        if (chosen?.url) {
          try {
            const { stdout } = await execFileAsync(
              '/usr/bin/ffmpeg',
              [
                '-loglevel',
                'error',
                '-ss',
                String(secs),
                '-i',
                chosen.url,
                '-frames:v',
                '1',
                '-vf',
                "scale='min(960,iw)':-2",
                '-q:v',
                '2',
                '-f',
                'image2pipe',
                '-vcodec',
                'mjpeg',
                'pipe:1',
              ],
              { encoding: 'buffer', maxBuffer: 6 * 1024 * 1024, timeout: 6000 }
            );
            const buf = stdout as unknown as Buffer;
            if (buf && buf.byteLength > 500) {
              res.json({
                ok: true,
                frameSource: 'stream',
                timestamp: secs,
                mimeType: 'image/jpeg',
                dataUrl: `data:image/jpeg;base64,${buf.toString('base64')}`,
              });
              return;
            }
          } catch {
            // fallback to thumbnail
          }
        }
      }
    } catch {
      // continue to thumbnail fallback
    }

    const thumbCandidates = [
      `https://i.ytimg.com/vi/${rawId}/maxresdefault.jpg`,
      `https://i.ytimg.com/vi/${rawId}/hqdefault.jpg`,
      `https://i.ytimg.com/vi/${rawId}/mqdefault.jpg`,
    ];
    for (const targetUrl of thumbCandidates) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
      try {
        const upstream = await fetch(targetUrl, {
          signal: controller.signal,
          headers: { 'User-Agent': 'BeliverStudyStudio/1.0' },
        });
        clearTimeout(timeout);
        if (!upstream.ok) continue;
        const ctype = upstream.headers.get('content-type') || 'image/jpeg';
        if (!ctype.startsWith('image/')) continue;
        const ab = await upstream.arrayBuffer();
        if (ab.byteLength === 0 || ab.byteLength > 5 * 1024 * 1024) continue;
        const cleanMime = ctype.split(';')[0] || 'image/jpeg';
        res.json({
          ok: true,
          frameSource: 'thumbnail',
          timestamp: secs,
          mimeType: cleanMime,
          dataUrl: `data:${cleanMime};base64,${Buffer.from(ab).toString('base64')}`,
        });
        return;
      } catch {
        clearTimeout(timeout);
      }
    }
    res.status(404).json({ ok: false, error: 'YouTube frame unavailable.' });
  });

  // SSRF-guarded Google Drive / Docs export proxy so Drive documents render directly via CanvasDocPane
  const ALLOWED_DRIVE_HOSTS = new Set([
    'drive.google.com',
    'docs.google.com',
    'drive.usercontent.google.com',
    'lh3.googleusercontent.com',
  ]);
  const isSafeGoogleMediaHost = (hostname: string): boolean => {
    const h = hostname.toLowerCase();
    return (
      ALLOWED_DRIVE_HOSTS.has(h) ||
      /^[a-z0-9-]+\.googleusercontent\.com$/.test(h) ||
      /^[a-z0-9-]+\.docs\.google\.com$/.test(h)
    );
  };

  app.get('/api/drive/proxy', async (req: Request, res: Response) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    if (!rawUrl) {
      res.status(400).json({ ok: false, reason: 'invalid_url', error: 'Missing url parameter.' });
      return;
    }

    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      res.status(400).json({ ok: false, reason: 'invalid_url', error: 'Malformed URL.' });
      return;
    }

    const hostLower = parsed.hostname.toLowerCase().replace(/^www\./, '');
    if (parsed.protocol !== 'https:' || !ALLOWED_DRIVE_HOSTS.has(hostLower)) {
      res.status(400).json({ ok: false, reason: 'unsupported_host', error: 'Only public Google Drive / Docs URLs are supported.' });
      return;
    }

    const fetchUrl = buildDriveProxyTargetUrl(parsed.toString());

    const safeFetchGoogle = async (
      urlToGet: string,
      hopsLeft = 4
    ): Promise<{ buf: Buffer; contentType: string; finalUrl: string; filename?: string }> => {
      let cur = new URL(urlToGet);
      for (let hop = 0; hop <= hopsLeft; hop += 1) {
        if (cur.protocol !== 'https:' || !isSafeGoogleMediaHost(cur.hostname)) {
          throw new Error('auth_redirect');
        }
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 14000);
        try {
          const upstream = await fetch(cur.toString(), {
            method: 'GET',
            redirect: 'manual',
            signal: controller.signal,
            headers: {
              'User-Agent': 'Mozilla/5.0 (compatible; BeliverStudyStudio/1.0)',
              Accept: 'application/pdf,image/*,text/plain,text/html;q=0.8,*/*;q=0.5',
            },
          });
          clearTimeout(timeout);
          if (upstream.status >= 300 && upstream.status < 400) {
            const loc = upstream.headers.get('location');
            if (!loc) throw new Error('redirect_missing');
            cur = new URL(loc, cur);
            continue;
          }
          if (!upstream.ok) {
            throw new Error(`upstream_${upstream.status}`);
          }
          const ctype = (upstream.headers.get('content-type') || 'application/octet-stream').toLowerCase();
          const filename = extractFilenameFromContentDisposition(upstream.headers.get('content-disposition'));
          const clen = Number(upstream.headers.get('content-length') || '0');
          if (clen > 25 * 1024 * 1024) {
            throw new Error('file_too_large');
          }
          const ab = await upstream.arrayBuffer();
          if (ab.byteLength > 25 * 1024 * 1024) {
            throw new Error('file_too_large');
          }
          return { buf: Buffer.from(ab), contentType: ctype, finalUrl: cur.toString(), filename };
        } catch (err) {
          clearTimeout(timeout);
          throw err;
        }
      }
      throw new Error('too_many_redirects');
    };

    try {
      let result = await safeFetchGoogle(fetchUrl);

      // Handle Google Drive large-file confirmation HTML form once
      if (result.contentType.includes('text/html')) {
        const htmlSnippet = result.buf.toString('utf8', 0, Math.min(result.buf.length, 32000));
        const actionMatch = htmlSnippet.match(/action="(https:\/\/drive\.usercontent\.google\.com\/download[^"]*)"/i);
        if (actionMatch?.[1]) {
          const confirmUrl = new URL(actionMatch[1]);
          const inputMatches = htmlSnippet.matchAll(/<input[^>]*name="([^"]+)"[^>]*value="([^"]*)"/gi);
          for (const m of inputMatches) {
            confirmUrl.searchParams.set(m[1], m[2]);
          }
          result = await safeFetchGoogle(confirmUrl.toString());
        }
      }

      const { buf, contentType, filename } = result;
      const headAscii = buf.toString('ascii', 0, Math.min(buf.length, 16));

      if (headAscii.startsWith('%PDF-') || contentType.includes('application/pdf')) {
        res.json({
          ok: true,
          kind: 'pdf',
          mimeType: 'application/pdf',
          filename,
          dataUrl: `data:application/pdf;base64,${buf.toString('base64')}`,
        });
        return;
      }

      if (
        contentType.startsWith('image/') ||
        (buf[0] === 0x89 && buf[1] === 0x50) ||
        (buf[0] === 0xff && buf[1] === 0xd8) ||
        headAscii.startsWith('GIF8')
      ) {
        const mime = contentType.startsWith('image/') ? contentType.split(';')[0] : 'image/png';
        res.json({
          ok: true,
          kind: 'image',
          mimeType: mime,
          filename,
          dataUrl: `data:${mime};base64,${buf.toString('base64')}`,
        });
        return;
      }

      if (contentType.startsWith('text/plain') || contentType.includes('text/csv') || contentType.includes('text/markdown')) {
        const text = buf.toString('utf8');
        res.json({
          ok: true,
          kind: 'txt',
          mimeType: 'text/plain',
          filename,
          extractedText: text,
          dataUrl: `data:text/plain;base64,${buf.toString('base64')}`,
        });
        return;
      }

      res.json({
        ok: false,
        reason: 'auth_required',
        error: 'Drive item requires sign-in or is not publicly downloadable as PDF/image.',
      });
    } catch (err) {
      const msg = getErrorMessage(err);
      if (msg === 'file_too_large') {
        res.json({ ok: false, reason: 'too_large', error: 'Drive file exceeds 25MB viewer limit.' });
        return;
      }
      res.json({
        ok: false,
        reason: 'auth_required',
        error: 'Using interactive Drive viewer fallback for this link.',
      });
    }
  });

  // Safe SSRF-guarded article extractor for Reader Mode & Offline Web Article Saver
  app.post('/api/browser/extract', async (req: Request, res: Response) => {
    try {
      const rawUrl = String((req.body as { url?: string } | undefined)?.url || '').trim();
      let parsed: URL;
      try {
        parsed = new URL(rawUrl);
      } catch {
        res.status(400).json({ ok: false, error: 'Invalid URL' });
        return;
      }
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        res.status(400).json({ ok: false, error: 'Only http(s) URLs are allowed' });
        return;
      }
      const host = parsed.hostname.toLowerCase();
      const isPrivateHost =
        host === 'localhost' ||
        host.endsWith('.local') ||
        host === '0.0.0.0' ||
        host === '::1' ||
        /^127\./.test(host) ||
        /^10\./.test(host) ||
        /^192\.168\./.test(host) ||
        /^169\.254\./.test(host) ||
        /^172\.(1[6-9]|2\d|3[0-1])\./.test(host);
      if (isPrivateHost) {
        res.status(403).json({ ok: false, error: 'Private network addresses are blocked' });
        return;
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      try {
        const upstream = await fetch(parsed.toString(), {
          redirect: 'follow',
          signal: controller.signal,
          headers: {
            'User-Agent':
              'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
            Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
          },
        });
        if (!upstream.ok) {
          res.status(200).json({ ok: false, error: `Site returned HTTP ${upstream.status}` });
          return;
        }
        const rawHtml = (await upstream.text()).slice(0, 1_500_000);
        const titleMatch = rawHtml.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
        const decodeEntities = (s: string) =>
          s
            .replace(/&nbsp;/gi, ' ')
            .replace(/&amp;/gi, '&')
            .replace(/&lt;/gi, '<')
            .replace(/&gt;/gi, '>')
            .replace(/&quot;/gi, '"')
            .replace(/&#39;/gi, "'")
            .replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(Number(n) || 32));
        const cleanTitle = titleMatch
          ? decodeEntities(titleMatch[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim())
          : parsed.hostname.replace(/^www\./, '');

        const stripped = rawHtml
          .replace(/<(script|style|noscript|svg|iframe|nav|footer|aside|header)[^>]*>[\s\S]*?<\/\1>/gi, ' ');
        const paragraphs: string[] = [];
        const blockRe = /<(h1|h2|h3|p|li|blockquote)[^>]*>([\s\S]*?)<\/\1>/gi;
        let match: RegExpExecArray | null;
        while ((match = blockRe.exec(stripped)) !== null && paragraphs.length < 160) {
          const text = decodeEntities(match[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
          if (text.length >= 28 && !paragraphs.includes(text)) {
            paragraphs.push(text.slice(0, 1500));
          }
        }
        res.json({
          ok: paragraphs.length > 0,
          title: cleanTitle,
          url: parsed.toString(),
          paragraphs,
        });
      } finally {
        clearTimeout(timer);
      }
    } catch {
      res.status(200).json({ ok: false, error: 'Unable to fetch clean article content' });
    }
  });

  // SSRF-guarded real RFC 8484 Encrypted Private DNS (DoH) probe endpoint
  app.post('/api/browser/doh-test', async (req: Request, res: Response) => {
    try {
      const body = (req.body as { dohUrl?: string; provider?: string } | undefined) || {};
      const rawUrl = String(body.dohUrl || '').trim();
      const validated = validatePrivateDnsCustomUrl(rawUrl);
      if (!validated.valid || !validated.normalized) {
        res.status(400).json({ ok: false, error: validated.error || 'Valid HTTPS DoH URL required.' });
        return;
      }

      const probeWire = async (domain: string) => {
        const packet = encodeDnsWireQueryPure(domain, 1);
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 5000);
        try {
          const startedAt = Date.now();
          const upstream = await fetch(validated.normalized, {
            method: 'POST',
            signal: controller.signal,
            headers: {
              'Content-Type': 'application/dns-message',
              Accept: 'application/dns-message',
            },
            body: Buffer.from(packet),
          });
          const latencyMs = Date.now() - startedAt;
          if (!upstream.ok) {
            return { ok: false as const, status: upstream.status, latencyMs };
          }
          const respBytes = new Uint8Array(await upstream.arrayBuffer());
          const parsed = parseDnsWireResponsePure(respBytes);
          return { ok: true as const, parsed, latencyMs };
        } finally {
          clearTimeout(timer);
        }
      };

      const mainRes = await probeWire('example.com');
      if (!mainRes.ok) {
        res.json({
          ok: false,
          hostname: validated.hostname,
          dohUrl: validated.normalized,
          latencyMs: mainRes.latencyMs,
          error: `DoH resolver returned HTTP ${mainRes.status}`,
        });
        return;
      }
      if (mainRes.parsed.rcode !== 0) {
        res.json({
          ok: false,
          hostname: validated.hostname,
          dohUrl: validated.normalized,
          latencyMs: mainRes.latencyMs,
          error: `DoH resolver returned DNS error (RCODE ${mainRes.parsed.rcode})`,
        });
        return;
      }

      const adRes = await probeWire('doubleclick.net').catch(() => null);
      const resolvedIp = mainRes.parsed.answers[0] || 'Resolved';

      res.json({
        ok: true,
        hostname: validated.hostname,
        dohUrl: validated.normalized,
        latencyMs: mainRes.latencyMs,
        resolvedIp,
        adTestBlocked: adRes && adRes.ok ? adRes.parsed.blocked : false,
      });
    } catch {
      res.json({ ok: false, latencyMs: 0, error: 'Unable to reach Private DNS resolver.' });
    }
  });

  // Vite dev middleware or static dist serving
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use((req, _res, next) => {
      if (
        process.env.DISABLE_HMR === 'true' &&
        req.method === 'GET' &&
        (req.path === '/' || req.path === '/index.html')
      ) {
        vite.moduleGraph.invalidateAll();
      }
      next();
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`BELIVER server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start BELIVER server:', err);
  process.exit(1);
});
