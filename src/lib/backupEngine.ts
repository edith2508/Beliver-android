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
  | 'preferences'
  | 'companion';

export type BackupRestoreMode = 'replace' | 'merge';

export interface BackupModuleSelection {
  syllabus: boolean;
  notes: boolean;
  flashcards: boolean;
  mcqs: boolean;
  resources: boolean;
  preferences: boolean;
  companion?: boolean;
}

export const DEFAULT_MODULE_SELECTION: BackupModuleSelection = {
  syllabus: true,
  notes: true,
  flashcards: true,
  mcqs: true,
  resources: true,
  preferences: true,
  companion: true,
};

export interface BackupCompanionCounts {
  companionKeys: number;
  stickyNotes: number;
  checklistItems: number;
  reminders: number;
  bookmarks: number;
  offlineArticles: number;
  browserTabPanes: number;
}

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
  boards?: number;
  quests?: number;
  trashedItems?: number;
  companion?: BackupCompanionCounts;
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

export interface BeliverBackupArchiveV3 {
  format: 'beliver-archive-v3';
  version: 3;
  exportedAt: string;
  appVersion: string;
  checksum: string;
  sha256?: string;
  encrypted: false;
  counts: BackupModuleCounts;
  payload: FullStudyState;
  companionStorage: Record<string, string>;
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

export interface BeliverEncryptedArchiveV3 {
  format: 'beliver-archive-v3';
  version: 3;
  exportedAt: string;
  appVersion: string;
  encrypted: true;
  algorithm: 'AES-GCM-256';
  kdf: 'PBKDF2-SHA256';
  saltB64: string;
  ivB64: string;
  cipherB64: string;
}

export type BeliverEncryptedArchiveEnvelope =
  | BeliverEncryptedArchiveV2
  | BeliverEncryptedArchiveV3;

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
  formatLabel:
    | 'BELIVER Archive v3'
    | 'BELIVER Archive v2'
    | 'BELIVER JSON Snapshot'
    | 'Legacy HTML Backup'
    | 'Encrypted Vault';
  encrypted: boolean;
  exportedAt: string | null;
  checksumValid: boolean | null;
  sha256?: string | null;
  counts: BackupModuleCounts | null;
  state: FullStudyState | null;
  companionStorage?: Record<string, string> | null;
  encryptedEnvelope?: BeliverEncryptedArchiveEnvelope;
  warnings: string[];
}

export interface StorageLike {
  length: number;
  key: (index: number) => string | null;
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
}

export const BACKUP_COMPANION_EXACT_KEYS = new Set<string>([
  'beliver.stickyNotes.v1',
  'beliver.checklist.v1',
  'beliver.widgetLayout.v1',
  'beliver.reminders.v1',
  'beliver.autoBackup.v1',
  'beliver.privacyLock.v1',
  'beliver.canvasSettings.v2',
  'beliver:canvas-chrome-autohide',
  'beliver:canvas-chrome-pinned',
  'beliver_canvas_spatial_edge_v1',
  'beliver_canvas_spatial_touch_v1',
  'beliver_canvas_spatial_bg_v1',
  'beliver:youtube-quality-pref',
  'beliver_recent_colors_v1',
  'beliver.notesTtsPrefs.v1',
  'beliver_browser_bookmarks_v1',
  'beliver.browserBookmarkGroups.v1',
  'beliver.browserLastBookmarkGroup.v1',
  'beliver_browser_search_engine_v1',
  'beliver_browser_history_v1',
  'beliver_browser_adblock_v1',
  'beliver.browserShieldConfig.v2',
  'beliver.browserPasswordVault.v1',
  'beliver.browserAccountManager.v1',
  'beliver_browser_offline_articles_v1',
  'beliver_browser_downloads_vault_v1',
  'beliver_browser_tab_groups_v1',
  'beliver_browser_shortcuts_v1',
]);

export const BACKUP_COMPANION_KEY_PREFIXES = [
  'beliver_browser_tabs_v1:',
  'beliver_drive_reader_annotations_v1:',
  'beliver_drive_markup_v1:',
] as const;

export function isAllowlistedCompanionStorageKey(key: string): boolean {
  if (!key) return false;
  if (BACKUP_COMPANION_EXACT_KEYS.has(key)) return true;
  return BACKUP_COMPANION_KEY_PREFIXES.some((prefix) => key.startsWith(prefix));
}

function getDefaultBrowserStorage(): StorageLike | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

export function captureCompanionStorage(
  storage: StorageLike | null = getDefaultBrowserStorage()
): Record<string, string> {
  if (!storage) return {};
  const out: Record<string, string> = {};
  const keys: string[] = [];
  for (let i = 0; i < storage.length; i += 1) {
    const k = storage.key(i);
    if (k && isAllowlistedCompanionStorageKey(k)) {
      keys.push(k);
    }
  }
  keys.sort();
  for (const k of keys.slice(0, 400)) {
    try {
      const val = storage.getItem(k);
      if (typeof val === 'string') {
        out[k] = val;
      }
    } catch {
      // skip unreadable storage keys
    }
  }
  return out;
}

export function sanitizeCompanionStorageMap(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const rec = raw as Record<string, unknown>;
  const out: Record<string, string> = {};
  const keys = Object.keys(rec).sort();
  for (const k of keys.slice(0, 400)) {
    if (!isAllowlistedCompanionStorageKey(k)) continue;
    const val = rec[k];
    if (typeof val === 'string') {
      out[k] = val;
    }
  }
  return out;
}

function safeJsonLength(raw: string | undefined): number {
  if (!raw) return 0;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.length : 0;
  } catch {
    return 0;
  }
}

export function computeCompanionCounts(
  companionStorage: Record<string, string>
): BackupCompanionCounts {
  const keys = Object.keys(companionStorage);
  let reminders = 0;
  const remRaw = companionStorage['beliver.reminders.v1'];
  if (remRaw) {
    try {
      const parsed = JSON.parse(remRaw) as { customReminders?: unknown[] };
      if (Array.isArray(parsed?.customReminders)) {
        reminders = parsed.customReminders.length;
      }
    } catch {
      reminders = 0;
    }
  }
  return {
    companionKeys: keys.length,
    stickyNotes: safeJsonLength(companionStorage['beliver.stickyNotes.v1']),
    checklistItems: safeJsonLength(companionStorage['beliver.checklist.v1']),
    reminders,
    bookmarks: safeJsonLength(companionStorage['beliver_browser_bookmarks_v1']),
    offlineArticles: safeJsonLength(companionStorage['beliver_browser_offline_articles_v1']),
    browserTabPanes: keys.filter((k) => k.startsWith('beliver_browser_tabs_v1:')).length,
  };
}

function mergeJsonArrayByIdOrUrl(
  existingRaw: string | null,
  incomingRaw: string
): string {
  if (!existingRaw) return incomingRaw;
  try {
    const cur = JSON.parse(existingRaw);
    const inc = JSON.parse(incomingRaw);
    if (!Array.isArray(cur) || !Array.isArray(inc)) return existingRaw;
    const seen = new Map<string, unknown>();
    const makeKey = (item: unknown, idx: number): string => {
      if (item && typeof item === 'object') {
        const r = item as Record<string, unknown>;
        if (typeof r.id === 'string' && r.id) return `id:${r.id}`;
        if (typeof r.url === 'string' && r.url) return `url:${r.url}`;
      }
      return `json:${idx}:${JSON.stringify(item)}`;
    };
    cur.forEach((item, idx) => seen.set(makeKey(item, idx), item));
    inc.forEach((item, idx) => {
      const key = makeKey(item, idx + cur.length);
      if (!seen.has(key)) seen.set(key, item);
    });
    return JSON.stringify(Array.from(seen.values()));
  } catch {
    return existingRaw;
  }
}

const ARRAY_MERGE_COMPANION_KEYS = new Set<string>([
  'beliver.stickyNotes.v1',
  'beliver.checklist.v1',
  'beliver_browser_bookmarks_v1',
  'beliver.browserBookmarkGroups.v1',
  'beliver_browser_history_v1',
  'beliver_browser_offline_articles_v1',
  'beliver_browser_downloads_vault_v1',
  'beliver_browser_tab_groups_v1',
  'beliver_browser_shortcuts_v1',
]);

export function applyCompanionStorage(
  incomingRawMap: Record<string, string> | null | undefined,
  mode: BackupRestoreMode,
  storage: StorageLike | null = getDefaultBrowserStorage()
): { appliedKeys: number; removedKeys: number } {
  if (!storage) return { appliedKeys: 0, removedKeys: 0 };
  const cleanIncoming = sanitizeCompanionStorageMap(incomingRawMap || {});
  let appliedKeys = 0;
  let removedKeys = 0;

  if (mode === 'replace') {
    const existingAllowlisted: string[] = [];
    for (let i = 0; i < storage.length; i += 1) {
      const k = storage.key(i);
      if (k && isAllowlistedCompanionStorageKey(k)) {
        existingAllowlisted.push(k);
      }
    }
    for (const k of existingAllowlisted) {
      if (!(k in cleanIncoming)) {
        storage.removeItem(k);
        removedKeys += 1;
      }
    }
    for (const [k, v] of Object.entries(cleanIncoming)) {
      storage.setItem(k, v);
      appliedKeys += 1;
    }
    return { appliedKeys, removedKeys };
  }

  for (const [k, incomingVal] of Object.entries(cleanIncoming)) {
    const existingVal = storage.getItem(k);
    if (ARRAY_MERGE_COMPANION_KEYS.has(k)) {
      storage.setItem(k, mergeJsonArrayByIdOrUrl(existingVal, incomingVal));
      appliedKeys += 1;
    } else if (k === 'beliver.reminders.v1' && existingVal) {
      try {
        const curObj = JSON.parse(existingVal) as { customReminders?: unknown[]; [k: string]: unknown };
        const incObj = JSON.parse(incomingVal) as { customReminders?: unknown[]; [k: string]: unknown };
        const curRems = Array.isArray(curObj?.customReminders) ? curObj.customReminders : [];
        const incRems = Array.isArray(incObj?.customReminders) ? incObj.customReminders : [];
        const mergedRems = JSON.parse(
          mergeJsonArrayByIdOrUrl(JSON.stringify(curRems), JSON.stringify(incRems))
        ) as unknown[];
        storage.setItem(k, JSON.stringify({ ...curObj, customReminders: mergedRems }));
        appliedKeys += 1;
      } catch {
        // retain current malformed safety
      }
    } else if (existingVal === null) {
      storage.setItem(k, incomingVal);
      appliedKeys += 1;
    }
  }
  return { appliedKeys, removedKeys };
}

export function computeCountsFromState(
  state: FullStudyState,
  companionStorage?: Record<string, string>
): BackupModuleCounts {
  const activeNotes = (state.notes || []).filter((n) => !n.trashed);
  const trashedCount =
    (state.resources || []).filter((r) => r.trashed).length +
    (state.notes || []).filter((n) => n.trashed).length +
    (state.flashcards || []).filter((d) => d.trashed).length +
    (state.mcqs || []).filter((m) => m.trashed).length +
    (state.canvasWorkspace?.trashedBoards?.length || 0) +
    (state.canvasWorkspace?.trashedQuests?.length || 0);

  return {
    subjects: (state.subjects || []).length,
    topics: (state.topics || []).length,
    notes: activeNotes.length,
    a4Sheets: (state.a4Sheets || []).length,
    flashcards: (state.flashcards || []).filter((d) => !d.trashed).length,
    flashcardCards: (state.flashcards || [])
      .filter((d) => !d.trashed)
      .reduce((acc, d) => acc + (d.cards?.length || 0), 0),
    mcqs: (state.mcqs || []).filter((m) => !m.trashed).length,
    mcqQuestions: (state.mcqs || [])
      .filter((m) => !m.trashed)
      .reduce((acc, d) => acc + (d.questions?.length || 0), 0),
    resources: (state.resources || []).filter((r) => !r.trashed).length,
    boards: (state.canvasWorkspace?.boards || []).length,
    quests: (state.canvasWorkspace?.customQuests || []).length,
    trashedItems: trashedCount,
    companion: companionStorage ? computeCompanionCounts(companionStorage) : undefined,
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

export async function computeSha256Hex(payload: unknown): Promise<string | undefined> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) return undefined;
  const encoded = new TextEncoder().encode(JSON.stringify(payload));
  const digest = await subtle.digest('SHA-256', encoded);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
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

export function createArchiveV3(
  state: FullStudyState,
  companionStorage: Record<string, string> = captureCompanionStorage()
): BeliverBackupArchiveV3 {
  const cleanCompanion = sanitizeCompanionStorageMap(companionStorage);
  return {
    format: 'beliver-archive-v3',
    version: 3,
    exportedAt: new Date().toISOString(),
    appVersion: '30.0',
    checksum: computeDeterministicChecksum({ payload: state, companionStorage: cleanCompanion }),
    encrypted: false,
    counts: computeCountsFromState(state, cleanCompanion),
    payload: state,
    companionStorage: cleanCompanion,
  };
}

export async function createArchiveV3Async(
  state: FullStudyState,
  companionStorage: Record<string, string> = captureCompanionStorage()
): Promise<BeliverBackupArchiveV3> {
  const baseArchive = createArchiveV3(state, companionStorage);
  const sha256 = await computeSha256Hex({
    payload: baseArchive.payload,
    companionStorage: baseArchive.companionStorage,
  });
  return sha256 ? { ...baseArchive, sha256 } : baseArchive;
}

function normalizeStateFields(
  payload: Partial<FullStudyState>,
  base: FullStudyState
): FullStudyState {
  return {
    subjects: Array.isArray(payload.subjects) ? payload.subjects : [],
    topics: Array.isArray(payload.topics) ? payload.topics : [],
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
    noteQuickCaptures: Array.isArray(payload.noteQuickCaptures)
      ? payload.noteQuickCaptures
      : base.noteQuickCaptures,
    noteCustomTemplates: Array.isArray(payload.noteCustomTemplates)
      ? payload.noteCustomTemplates
      : base.noteCustomTemplates,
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

  // Case 1: Encrypted Archive v2 or v3
  if (
    (obj.format === 'beliver-archive-v2' || obj.format === 'beliver-archive-v3') &&
    obj.encrypted === true
  ) {
    const env = obj as unknown as BeliverEncryptedArchiveEnvelope;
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
      companionStorage: null,
      encryptedEnvelope: env,
      warnings: ['Enter your vault passphrase to decrypt and preview this backup.'],
    };
  }

  // Case 2: Unencrypted Archive v3
  if (obj.format === 'beliver-archive-v3' && obj.payload && typeof obj.payload === 'object') {
    const archive = obj as unknown as BeliverBackupArchiveV3;
    const payload = archive.payload;
    if (!Array.isArray(payload.subjects) || !Array.isArray(payload.topics)) {
      throw new Error('BELIVER v3 archive is missing syllabus subjects or topics.');
    }
    const cleanCompanion = sanitizeCompanionStorageMap(archive.companionStorage || {});
    const normalized = normalizeStateFields(payload, base);
    const expectedChecksum = computeDeterministicChecksum({
      payload,
      companionStorage: cleanCompanion,
    });
    const checksumValid =
      typeof archive.checksum === 'string' && archive.checksum.length > 0
        ? archive.checksum === expectedChecksum
        : null;
    const warnings: string[] = [];
    if (checksumValid === false) {
      warnings.push('Checksum mismatch detected — file may have been manually edited after export.');
    }
    return {
      formatLabel: 'BELIVER Archive v3',
      encrypted: false,
      exportedAt: typeof archive.exportedAt === 'string' ? archive.exportedAt : null,
      checksumValid,
      sha256: typeof archive.sha256 === 'string' ? archive.sha256 : null,
      counts: computeCountsFromState(normalized, cleanCompanion),
      state: normalized,
      companionStorage: cleanCompanion,
      warnings,
    };
  }

  // Case 3: Unencrypted Archive v2
  if (obj.format === 'beliver-archive-v2' && obj.payload && typeof obj.payload === 'object') {
    const archive = obj as unknown as BeliverBackupArchiveV2;
    const payload = archive.payload;
    if (!Array.isArray(payload.subjects) || !Array.isArray(payload.topics)) {
      throw new Error('BELIVER v2 archive is missing syllabus subjects or topics.');
    }
    const normalized = normalizeStateFields(payload, base);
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
      companionStorage: null,
      warnings,
    };
  }

  // Case 4: Legacy React FullStudyState JSON
  if (Array.isArray(obj.subjects) && Array.isArray(obj.topics)) {
    const normalized = normalizeStateFields(obj as Partial<FullStudyState>, base);
    return {
      formatLabel: 'BELIVER JSON Snapshot',
      encrypted: false,
      exportedAt: null,
      checksumValid: null,
      counts: computeCountsFromState(normalized),
      state: normalized,
      companionStorage: null,
      warnings: [],
    };
  }

  // Case 5: Legacy HTML Backup (Beliver_2_10.html)
  if (Array.isArray(obj.subjects) && Array.isArray(obj.inventory)) {
    const migrated = normalizeLegacyHtmlBackup(obj, base);
    return {
      formatLabel: 'Legacy HTML Backup',
      encrypted: false,
      exportedAt: null,
      checksumValid: null,
      counts: computeCountsFromState(migrated.state),
      state: migrated.state,
      companionStorage: null,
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
  let noteQuickCaptures = current.noteQuickCaptures;
  let noteCustomTemplates = current.noteCustomTemplates;
  if (modules.notes) {
    if (mode === 'replace') {
      notes = incoming.notes;
      a4Sheets = incoming.a4Sheets;
      if (incoming.noteQuickCaptures) noteQuickCaptures = incoming.noteQuickCaptures;
      if (incoming.noteCustomTemplates) noteCustomTemplates = incoming.noteCustomTemplates;
    } else {
      notes = mergeById(current.notes, incoming.notes);
      a4Sheets = mergeA4ByNoteId(current.a4Sheets, incoming.a4Sheets);
      if (incoming.noteQuickCaptures) {
        noteQuickCaptures = mergeById(current.noteQuickCaptures || [], incoming.noteQuickCaptures);
      }
      if (incoming.noteCustomTemplates) {
        noteCustomTemplates = mergeById(
          current.noteCustomTemplates || [],
          incoming.noteCustomTemplates
        );
      }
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
      canvasWorkspace = {
        ...current.canvasWorkspace,
        boards: mergeById(current.canvasWorkspace.boards || [], incoming.canvasWorkspace.boards || []),
        customQuests: mergeById(
          current.canvasWorkspace.customQuests || [],
          incoming.canvasWorkspace.customQuests || []
        ),
        savedWorkspaces: mergeById(
          current.canvasWorkspace.savedWorkspaces || [],
          incoming.canvasWorkspace.savedWorkspaces || []
        ),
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
    noteQuickCaptures,
    noteCustomTemplates,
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

export async function encryptArchiveV3(
  state: FullStudyState,
  passphrase: string,
  companionStorage: Record<string, string> = captureCompanionStorage()
): Promise<BeliverEncryptedArchiveV3> {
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
  const archive = await createArchiveV3Async(state, companionStorage);
  const encoded = new TextEncoder().encode(JSON.stringify(archive));
  const encryptedBuf = await subtle.encrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    encoded as BufferSource
  );
  return {
    format: 'beliver-archive-v3',
    version: 3,
    exportedAt: archive.exportedAt,
    appVersion: '30.0',
    encrypted: true,
    algorithm: 'AES-GCM-256',
    kdf: 'PBKDF2-SHA256',
    saltB64: bytesToBase64(salt),
    ivB64: bytesToBase64(iv),
    cipherB64: bytesToBase64(new Uint8Array(encryptedBuf)),
  };
}

export async function decryptArchiveV2(
  envelope: BeliverEncryptedArchiveEnvelope,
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

export const decryptArchiveV3 = decryptArchiveV2;
