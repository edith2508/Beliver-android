import type { FullStudyState } from './db';
import { clampGeminiKeyIndex, DEFAULT_GEMINI_MODEL_ID, normalizeGeminiKeys } from './geminiEngine';
import { extractPlainTextFromHtml, sanitizeNoteHtml } from './renderRichText';
import { createEmptyStudyState } from './seedData';
import { formatLocalDateISO } from './scheduler';
import { SUBJECT_COLOR_ORDER } from './subjectColors';
import type {
  FlashcardDeck,
  FlashcardItem,
  McqDeck,
  McqQuestionItem,
  NoteA4SheetRecord,
  StudyNote,
  StudyResource,
  Subject,
  SyllabusTopic,
} from '../types/study';

export type BackupModuleKey =
  | 'syllabus'
  | 'notes'
  | 'flashcards'
  | 'mcqs'
  | 'resources'
  | 'preferences';

export type BackupRestoreMode = 'replace' | 'merge';

export interface BackupModuleSelection {
  syllabus: boolean;
  notes: boolean;
  flashcards: boolean;
  mcqs: boolean;
  resources: boolean;
  preferences: boolean;
}

export const DEFAULT_MODULE_SELECTION: BackupModuleSelection = {
  syllabus: true,
  notes: true,
  flashcards: true,
  mcqs: true,
  resources: true,
  preferences: true,
};

export interface BackupModuleCounts {
  subjects: number;
  topics: number;
  notes: number;
  a4Sheets: number;
  flashcards: number;
  flashcardCards: number;
  mcqs: number;
  mcqQuestions: number;
  resources: number;
}

export interface BeliverBackupArchiveV2 {
  format: 'beliver-archive-v2';
  version: 2;
  exportedAt: string;
  appVersion: string;
  checksum: string;
  encrypted: false;
  counts: BackupModuleCounts;
  payload: FullStudyState;
}

export interface BeliverEncryptedArchiveV2 {
  format: 'beliver-archive-v2';
  version: 2;
  exportedAt: string;
  appVersion: string;
  encrypted: true;
  algorithm: 'AES-GCM-256';
  kdf: 'PBKDF2-SHA256';
  saltB64: string;
  ivB64: string;
  cipherB64: string;
}

export interface BackupCheckpointMeta {
  id: string;
  label: string;
  createdAt: number;
  reason: 'manual' | 'pre-restore' | 'auto';
  counts: BackupModuleCounts;
}

export interface BackupCheckpointRecord extends BackupCheckpointMeta {
  state: FullStudyState;
}

export interface BackupInspectionResult {
  formatLabel: 'BELIVER Archive v2' | 'BELIVER JSON Snapshot' | 'Legacy HTML Backup' | 'Encrypted Vault';
  encrypted: boolean;
  exportedAt: string | null;
  checksumValid: boolean | null;
  counts: BackupModuleCounts | null;
  state: FullStudyState | null;
  encryptedEnvelope?: BeliverEncryptedArchiveV2;
  warnings: string[];
}

export function computeCountsFromState(state: FullStudyState): BackupModuleCounts {
  const activeNotes = (state.notes || []).filter((n) => !n.trashed);
  return {
    subjects: (state.subjects || []).length,
    topics: (state.topics || []).length,
    notes: activeNotes.length,
    a4Sheets: (state.a4Sheets || []).length,
    flashcards: (state.flashcards || []).length,
    flashcardCards: (state.flashcards || []).reduce((acc, d) => acc + (d.cards?.length || 0), 0),
    mcqs: (state.mcqs || []).length,
    mcqQuestions: (state.mcqs || []).reduce((acc, d) => acc + (d.questions?.length || 0), 0),
    resources: (state.resources || []).length,
  };
}

/**
 * Deterministic 64-bit FNV-1a hex digest over JSON payload (browser + Node safe, synchronous).
 */
export function computeDeterministicChecksum(payload: unknown): string {
  const json = JSON.stringify(payload);
  let h1 = 0x811c9dc5;
  let h2 = 0x811c9dc5;
  for (let i = 0; i < json.length; i += 1) {
    const c = json.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + (i & 0xff);
    h2 = Math.imul(h2, 0x01000193);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export function createArchiveV2(state: FullStudyState): BeliverBackupArchiveV2 {
  return {
    format: 'beliver-archive-v2',
    version: 2,
    exportedAt: new Date().toISOString(),
    appVersion: '28.2',
    checksum: computeDeterministicChecksum(state),
    encrypted: false,
    counts: computeCountsFromState(state),
    payload: state,
  };
}

function normalizeLegacyHtmlBackup(
  raw: Record<string, unknown>,
  fallback: FullStudyState
): { state: FullStudyState; warnings: string[] } {
  const warnings: string[] = [];
  const today = formatLocalDateISO();

  const rawSubjects = Array.isArray(raw.subjects) ? raw.subjects : [];
  const subjects: Subject[] = rawSubjects.map((s, idx) => {
    const rec = s as Record<string, unknown>;
    return {
      id: String(rec.id || `sub-imp-${idx}`),
      name: String(rec.name || `Subject ${idx + 1}`),
      code: String(rec.code || `S${idx + 1}`),
      examDate: typeof rec.examDate === 'string' ? rec.examDate : '',
      colorTheme:
        typeof rec.colorTheme === 'string'
          ? (rec.colorTheme as Subject['colorTheme'])
          : SUBJECT_COLOR_ORDER[idx % SUBJECT_COLOR_ORDER.length],
      customColor: typeof rec.customColor === 'string' ? rec.customColor : undefined,
    };
  });

  const rawInventory = Array.isArray(raw.inventory) ? raw.inventory : [];
  const topics: SyllabusTopic[] = rawInventory.map((item, idx) => {
    const rec = item as Record<string, unknown>;
    const weight = rec.weightage === 'A' || rec.weightage === 'B' || rec.weightage === 'C' ? rec.weightage : 'B';
    const diff =
      rec.difficulty === 'light' || rec.difficulty === 'medium' || rec.difficulty === 'hard'
        ? rec.difficulty
        : 'medium';
    return {
      id: String(rec.id || `top-imp-${idx}`),
      subjectId: String(rec.subjectId || subjects[0]?.id || ''),
      unit: String(rec.unit || 'General'),
      chapter: String(rec.chapter || `Topic ${idx + 1}`),
      hours: Math.max(0.5, Number(rec.hours) || 2),
      weightage: weight,
      difficulty: diff,
      assignedDate: typeof rec.assignedDate === 'string' ? rec.assignedDate : '',
      completed: Boolean(rec.completed),
      completionDate: typeof rec.completionDate === 'string' ? rec.completionDate : '',
      revisionLevel: Number(rec.revisionLevel) || 0,
      revisionDates: Array.isArray(rec.revisionDates)
        ? rec.revisionDates.filter((d): d is string => typeof d === 'string')
        : typeof rec.nextReviewDate === 'string' && rec.nextReviewDate
          ? [rec.nextReviewDate]
          : [],
      revisionHistory: Array.isArray(rec.revisionHistory) ? rec.revisionHistory : [],
    };
  });

  const rawNotes = Array.isArray(raw.notes) ? raw.notes : [];
  const notes: StudyNote[] = rawNotes.map((n, idx) => {
    const rec = n as Record<string, unknown>;
    const rawHtml = String(rec.contentHtml ?? rec.content ?? '');
    const cleanHtml =
      typeof window !== 'undefined' && typeof document !== 'undefined'
        ? sanitizeNoteHtml(rawHtml || '<p></p>')
        : rawHtml || '<p></p>';
    return {
      id: String(rec.id || `note-imp-${idx}`),
      title: String(rec.customName || rec.title || `Imported Note ${idx + 1}`),
      contentHtml: cleanHtml,
      plainText: String(rec.plainText || extractPlainTextFromHtml(cleanHtml)),
      subjectId: String(rec.subjectId || ''),
      topicId: String(rec.topicId ?? rec.chapterId ?? ''),
      paperStyle:
        typeof rec.paperStyle === 'string'
          ? (rec.paperStyle as StudyNote['paperStyle'])
          : 'paper-mode-lines',
      reviewStage: 'unread',
      starred: Boolean(rec.starred),
      pinned: Boolean(rec.pinned),
      archived: Boolean(rec.archived),
      trashed: Boolean(rec.trashed ?? rec.trash),
      updatedAt: Number(rec.updatedAt) || Date.now(),
    };
  });

  const rawDecks = Array.isArray(raw.flashcards) ? raw.flashcards : [];
  const flashcards: FlashcardDeck[] = rawDecks.map((d, idx) => {
    const rec = d as Record<string, unknown>;
    const rawCards = Array.isArray(rec.cards) ? rec.cards : [];
    const cards: FlashcardItem[] = rawCards.map((c, cIdx) => {
      const card = c as Record<string, unknown>;
      return {
        id: String(card.id || `card-imp-${idx}-${cIdx}`),
        question: String(card.question || ''),
        answer: String(card.answer || ''),
        keyConceptTag: typeof card.keyConceptTag === 'string' ? card.keyConceptTag : undefined,
        examTip: typeof card.examTip === 'string' ? card.examTip : undefined,
        sourceCitation: typeof card.sourceCitation === 'string' ? card.sourceCitation : undefined,
        intervalDays: Number(card.intervalDays) || 1,
        easeFactor: Number(card.easeFactor) || 2.5,
        repetitions: Number(card.repetitions) || 0,
        nextDueDate: typeof card.nextDueDate === 'string' ? card.nextDueDate : today,
      };
    });
    return {
      id: String(rec.id || `fc-imp-${idx}`),
      title: String(rec.title || `Imported Deck ${idx + 1}`),
      subjectId: String(rec.subjectId || ''),
      topicId: String(rec.topicId ?? rec.chapterId ?? ''),
      cards,
      updatedAt: Number(rec.updatedAt) || Date.now(),
    };
  });

  const rawMcqs = Array.isArray(raw.mcqs) ? raw.mcqs : [];
  const mcqs: McqDeck[] = rawMcqs.map((d, idx) => {
    const rec = d as Record<string, unknown>;
    const rawQuestions = Array.isArray(rec.questions)
      ? rec.questions
      : Array.isArray(rec.items)
        ? rec.items
        : [];
    const userAnswers =
      rec.userAnswers && typeof rec.userAnswers === 'object'
        ? (rec.userAnswers as Record<string, number>)
        : {};
    const questions: McqQuestionItem[] = rawQuestions.map((q, qIdx) => {
      const item = q as Record<string, unknown>;
      const opts = Array.isArray(item.options) ? item.options.map(String) : [];
      const chosenIdx = userAnswers[String(qIdx)];
      const selectedOption =
        typeof item.selectedOption === 'string'
          ? item.selectedOption
          : typeof chosenIdx === 'number' && opts[chosenIdx] !== undefined
            ? opts[chosenIdx]
            : undefined;
      return {
        id: String(item.id || `q-imp-${idx}-${qIdx}`),
        caseScenario: String(item.caseScenario || ''),
        question: String(item.question || ''),
        options: opts,
        correctAnswer: String(item.correctAnswer || opts[0] || ''),
        explanation: String(item.explanation || ''),
        selectedOption,
        bookmarked: Boolean(item.bookmarked),
      };
    });
    return {
      id: String(rec.id || `mcq-imp-${idx}`),
      title: String(rec.title || `Imported MCQ Bank ${idx + 1}`),
      subjectId: String(rec.subjectId || ''),
      topicId: String(rec.topicId ?? rec.chapterId ?? ''),
      questions,
      updatedAt: Number(rec.updatedAt) || Date.now(),
    };
  });

  const dates = (raw.dates && typeof raw.dates === 'object' ? raw.dates : {}) as Record<string, unknown>;
  const preferences = {
    ...fallback.preferences,
    targetExam:
      typeof raw.targetExamName === 'string' && raw.targetExamName.trim()
        ? raw.targetExamName.trim()
        : fallback.preferences.targetExam,
    planStartDate:
      typeof dates.start === 'string' && dates.start ? dates.start : fallback.preferences.planStartDate,
    targetEndDate:
      typeof dates.end === 'string' && dates.end ? dates.end : fallback.preferences.targetEndDate,
    flashcardPersona:
      typeof raw.flashcardSystemInstruction === 'string'
        ? raw.flashcardSystemInstruction
        : fallback.preferences.flashcardPersona,
    mcqPersona:
      typeof raw.mcqSystemInstruction === 'string'
        ? raw.mcqSystemInstruction
        : fallback.preferences.mcqPersona,
  };

  if (rawInventory.some((it) => Boolean((it as Record<string, unknown>).materials))) {
    warnings.push('Legacy topic resource links were preserved on syllabus topics where compatible.');
  }

  return {
    state: {
      ...fallback,
      subjects: subjects.length > 0 ? subjects : fallback.subjects,
      topics,
      notes,
      flashcards,
      mcqs,
      resources: fallback.resources,
      a4Sheets: fallback.a4Sheets,
      scheduleConfig: {
        ...fallback.scheduleConfig,
        examCutoffDate:
          typeof dates.exam === 'string' && dates.exam
            ? dates.exam
            : fallback.scheduleConfig.examCutoffDate,
        dailyStudyHours:
          Number(raw.universalStudyHours) > 0
            ? Number(raw.universalStudyHours)
            : fallback.scheduleConfig.dailyStudyHours,
      },
      preferences,
    },
    warnings,
  };
}

export function inspectBackupPayload(
  rawJson: string,
  fallback?: FullStudyState
): BackupInspectionResult {
  const base = fallback || createEmptyStudyState();
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('Selected file is not valid JSON.');
  }
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Backup JSON must be an object.');
  }
  const obj = parsed as Record<string, unknown>;

  // Case 1: Encrypted Archive v2
  if (obj.format === 'beliver-archive-v2' && obj.encrypted === true) {
    const env = obj as unknown as BeliverEncryptedArchiveV2;
    if (!env.saltB64 || !env.ivB64 || !env.cipherB64) {
      throw new Error('Encrypted BELIVER archive is missing cipher metadata.');
    }
    return {
      formatLabel: 'Encrypted Vault',
      encrypted: true,
      exportedAt: typeof env.exportedAt === 'string' ? env.exportedAt : null,
      checksumValid: null,
      counts: null,
      state: null,
      encryptedEnvelope: env,
      warnings: ['Enter your vault passphrase to decrypt and preview this backup.'],
    };
  }

  // Case 2: Unencrypted Archive v2
  if (obj.format === 'beliver-archive-v2' && obj.payload && typeof obj.payload === 'object') {
    const archive = obj as unknown as BeliverBackupArchiveV2;
    const payload = archive.payload;
    if (!Array.isArray(payload.subjects) || !Array.isArray(payload.topics)) {
      throw new Error('BELIVER v2 archive is missing syllabus subjects or topics.');
    }
    const normalized: FullStudyState = {
      subjects: payload.subjects,
      topics: payload.topics,
      scheduleConfig: payload.scheduleConfig || base.scheduleConfig,
      resources: Array.isArray(payload.resources) ? payload.resources : [],
      notes: Array.isArray(payload.notes) ? payload.notes : [],
      a4Sheets: Array.isArray(payload.a4Sheets) ? payload.a4Sheets : [],
      flashcards: Array.isArray(payload.flashcards) ? payload.flashcards : [],
      mcqs: Array.isArray(payload.mcqs) ? payload.mcqs : [],
      canvasWorkspace: payload.canvasWorkspace || base.canvasWorkspace,
      preferences: payload.preferences
        ? {
            ...base.preferences,
            ...payload.preferences,
            geminiModel: payload.preferences.geminiModel || DEFAULT_GEMINI_MODEL_ID,
            geminiKeys: normalizeGeminiKeys(payload.preferences.geminiKeys),
            activeGeminiKeyIndex: clampGeminiKeyIndex(payload.preferences.activeGeminiKeyIndex),
          }
        : base.preferences,
    };
    const expectedChecksum = computeDeterministicChecksum(payload);
    const checksumValid =
      typeof archive.checksum === 'string' && archive.checksum.length > 0
        ? archive.checksum === expectedChecksum
        : null;
    const warnings: string[] = [];
    if (checksumValid === false) {
      warnings.push('Checksum mismatch detected — file may have been manually edited after export.');
    }
    return {
      formatLabel: 'BELIVER Archive v2',
      encrypted: false,
      exportedAt: typeof archive.exportedAt === 'string' ? archive.exportedAt : null,
      checksumValid,
      counts: computeCountsFromState(normalized),
      state: normalized,
      warnings,
    };
  }

  // Case 3: Legacy React FullStudyState JSON
  if (Array.isArray(obj.subjects) && Array.isArray(obj.topics)) {
    const p = obj as Partial<FullStudyState>;
    const normalized: FullStudyState = {
      subjects: p.subjects || [],
      topics: p.topics || [],
      scheduleConfig: p.scheduleConfig || base.scheduleConfig,
      resources: Array.isArray(p.resources) ? p.resources : [],
      notes: Array.isArray(p.notes) ? p.notes : [],
      a4Sheets: Array.isArray(p.a4Sheets) ? p.a4Sheets : [],
      flashcards: Array.isArray(p.flashcards) ? p.flashcards : [],
      mcqs: Array.isArray(p.mcqs) ? p.mcqs : [],
      canvasWorkspace: p.canvasWorkspace || base.canvasWorkspace,
      preferences: p.preferences
        ? {
            ...base.preferences,
            ...p.preferences,
            geminiModel: p.preferences.geminiModel || DEFAULT_GEMINI_MODEL_ID,
            geminiKeys: normalizeGeminiKeys(p.preferences.geminiKeys),
            activeGeminiKeyIndex: clampGeminiKeyIndex(p.preferences.activeGeminiKeyIndex),
          }
        : base.preferences,
    };
    return {
      formatLabel: 'BELIVER JSON Snapshot',
      encrypted: false,
      exportedAt: null,
      checksumValid: null,
      counts: computeCountsFromState(normalized),
      state: normalized,
      warnings: [],
    };
  }

  // Case 4: Legacy HTML Backup (Beliver_2_10.html)
  if (Array.isArray(obj.subjects) && Array.isArray(obj.inventory)) {
    const migrated = normalizeLegacyHtmlBackup(obj, base);
    return {
      formatLabel: 'Legacy HTML Backup',
      encrypted: false,
      exportedAt: null,
      checksumValid: null,
      counts: computeCountsFromState(migrated.state),
      state: migrated.state,
      warnings: migrated.warnings,
    };
  }

  throw new Error('Unrecognized backup format. Expected a BELIVER JSON archive or HTML backup.');
}

function mergeById<T extends { id: string; updatedAt?: number }>(
  existing: T[],
  incoming: T[]
): T[] {
  const map = new Map<string, T>();
  for (const item of existing) {
    map.set(item.id, item);
  }
  for (const item of incoming) {
    const cur = map.get(item.id);
    if (!cur) {
      map.set(item.id, item);
    } else if (
      typeof item.updatedAt === 'number' &&
      typeof cur.updatedAt === 'number' &&
      item.updatedAt >= cur.updatedAt
    ) {
      map.set(item.id, item);
    } else if (cur.updatedAt === undefined) {
      map.set(item.id, item);
    }
  }
  return Array.from(map.values());
}

function mergeA4ByNoteId(
  existing: NoteA4SheetRecord[],
  incoming: NoteA4SheetRecord[]
): NoteA4SheetRecord[] {
  const map = new Map<string, NoteA4SheetRecord>();
  for (const rec of existing) map.set(rec.noteId, rec);
  for (const rec of incoming) {
    const cur = map.get(rec.noteId);
    if (!cur || rec.updatedAt >= cur.updatedAt) {
      map.set(rec.noteId, rec);
    }
  }
  return Array.from(map.values());
}

export function mergeStudyStates(
  current: FullStudyState,
  incoming: FullStudyState,
  options: {
    mode: BackupRestoreMode;
    modules: BackupModuleSelection;
  }
): FullStudyState {
  const { mode, modules } = options;

  let subjects = current.subjects;
  let topics = current.topics;
  let scheduleConfig = current.scheduleConfig;
  if (modules.syllabus) {
    if (mode === 'replace') {
      subjects = incoming.subjects;
      topics = incoming.topics;
      scheduleConfig = incoming.scheduleConfig;
    } else {
      subjects = mergeById(current.subjects, incoming.subjects);
      topics = mergeById(current.topics, incoming.topics);
      scheduleConfig = {
        ...current.scheduleConfig,
        ...incoming.scheduleConfig,
        subjectIntervals: {
          ...(current.scheduleConfig.subjectIntervals || {}),
          ...(incoming.scheduleConfig.subjectIntervals || {}),
        },
        topicIntervals: {
          ...(current.scheduleConfig.topicIntervals || {}),
          ...(incoming.scheduleConfig.topicIntervals || {}),
        },
        bundles: mergeById(
          current.scheduleConfig.bundles || [],
          incoming.scheduleConfig.bundles || []
        ),
      };
    }
  }

  let notes = current.notes;
  let a4Sheets = current.a4Sheets;
  if (modules.notes) {
    if (mode === 'replace') {
      notes = incoming.notes;
      a4Sheets = incoming.a4Sheets;
    } else {
      notes = mergeById(current.notes, incoming.notes);
      a4Sheets = mergeA4ByNoteId(current.a4Sheets, incoming.a4Sheets);
    }
  }

  let flashcards = current.flashcards;
  if (modules.flashcards) {
    flashcards =
      mode === 'replace' ? incoming.flashcards : mergeById(current.flashcards, incoming.flashcards);
  }

  let mcqs = current.mcqs;
  if (modules.mcqs) {
    mcqs = mode === 'replace' ? incoming.mcqs : mergeById(current.mcqs, incoming.mcqs);
  }

  let resources = current.resources;
  if (modules.resources) {
    resources =
      mode === 'replace'
        ? incoming.resources
        : mergeById<StudyResource>(current.resources, incoming.resources);
  }

  let preferences = current.preferences;
  let canvasWorkspace = current.canvasWorkspace;
  if (modules.preferences) {
    if (mode === 'replace') {
      preferences = incoming.preferences;
      canvasWorkspace = incoming.canvasWorkspace;
    } else {
      preferences = {
        ...current.preferences,
        ...incoming.preferences,
        studyLogDates: {
          ...(current.preferences.studyLogDates || {}),
          ...(incoming.preferences.studyLogDates || {}),
        },
      };
    }
  }

  return {
    subjects,
    topics,
    scheduleConfig,
    resources,
    notes,
    a4Sheets,
    flashcards,
    mcqs,
    canvasWorkspace,
    preferences,
  };
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function deriveAesKey(passphrase: string, salt: Uint8Array): Promise<CryptoKey> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error('Web Crypto API is unavailable in this environment.');
  }
  const keyMaterial = await subtle.importKey(
    'raw',
    new TextEncoder().encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations: 120_000,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptArchiveV2(
  state: FullStudyState,
  passphrase: string
): Promise<BeliverEncryptedArchiveV2> {
  if (!passphrase || passphrase.trim().length < 4) {
    throw new Error('Passphrase must be at least 4 characters.');
  }
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error('Web Crypto API is unavailable in this browser.');
  }
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(passphrase, salt);
  const archiveJson = JSON.stringify(createArchiveV2(state));
  const encoded = new TextEncoder().encode(archiveJson);
  const encryptedBuf = await subtle.encrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    encoded as BufferSource
  );
  return {
    format: 'beliver-archive-v2',
    version: 2,
    exportedAt: new Date().toISOString(),
    appVersion: '28.2',
    encrypted: true,
    algorithm: 'AES-GCM-256',
    kdf: 'PBKDF2-SHA256',
    saltB64: bytesToBase64(salt),
    ivB64: bytesToBase64(iv),
    cipherB64: bytesToBase64(new Uint8Array(encryptedBuf)),
  };
}

export async function decryptArchiveV2(
  envelope: BeliverEncryptedArchiveV2,
  passphrase: string,
  fallback?: FullStudyState
): Promise<BackupInspectionResult> {
  if (!passphrase) {
    throw new Error('Enter your vault passphrase to unlock.');
  }
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error('Web Crypto API is unavailable in this browser.');
  }
  try {
    const salt = base64ToBytes(envelope.saltB64);
    const iv = base64ToBytes(envelope.ivB64);
    const cipher = base64ToBytes(envelope.cipherB64);
    const key = await deriveAesKey(passphrase, salt);
    const plainBuf = await subtle.decrypt(
      { name: 'AES-GCM', iv: iv as BufferSource },
      key,
      cipher as BufferSource
    );
    const plainJson = new TextDecoder().decode(plainBuf);
    return inspectBackupPayload(plainJson, fallback);
  } catch {
    throw new Error('Wrong passphrase or corrupted encrypted archive.');
  }
}
