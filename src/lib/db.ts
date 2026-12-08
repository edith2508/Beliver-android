import { createSeedDataset } from './seedData';
import { migrateCanvasWorkspaceV2ToV3 } from './canvasFluidEngine';
import { normalizeCanvasWorkspace } from './canvasWindowManager';
import { WriteCoalescer } from './perfEngine';
import type {
  AppPreferences,
  CanvasWorkspaceState,
  FlashcardDeck,
  McqDeck,
  NoteA4SheetRecord,
  RevisionScheduleConfig,
  StudyNote,
  StudyResource,
  Subject,
  SyllabusTopic,
  ThemeCatalogId,
} from '../types/study';

const DB_NAME = 'BeliverModularDB_v2';
const DB_VERSION = 1;

const STORES = [
  'subjects',
  'topics',
  'resources',
  'notes',
  'a4Sheets',
  'flashcards',
  'mcqs',
  'meta',
] as const;

type StoreName = (typeof STORES)[number];

export interface FullStudyState {
  subjects: Subject[];
  topics: SyllabusTopic[];
  scheduleConfig: RevisionScheduleConfig;
  resources: StudyResource[];
  notes: StudyNote[];
  a4Sheets: NoteA4SheetRecord[];
  flashcards: FlashcardDeck[];
  mcqs: McqDeck[];
  canvasWorkspace: CanvasWorkspaceState;
  preferences: AppPreferences;
}

const VALID_THEMES = new Set<ThemeCatalogId>([
  'obsidian',
  'light',
  'midnight',
  'forest',
  'nord',
  'sepia',
  'amethyst',
  'crimson',
]);

function normalizePreferences(loadedPrefs: Partial<AppPreferences> | null, fallback: AppPreferences): AppPreferences {
  if (!loadedPrefs) return fallback;
  const legacyTheme = loadedPrefs.themeId || loadedPrefs.accentTheme;
  let themeId: ThemeCatalogId = fallback.themeId;
  if (legacyTheme && VALID_THEMES.has(legacyTheme as ThemeCatalogId)) {
    themeId = legacyTheme as ThemeCatalogId;
  } else if (loadedPrefs.darkMode) {
    themeId = 'obsidian';
  }
  return {
    ...fallback,
    ...loadedPrefs,
    themeId,
    dailyTimeBudget: { ...fallback.dailyTimeBudget, ...(loadedPrefs.dailyTimeBudget || {}) },
    pomodoroSettings: { ...fallback.pomodoroSettings, ...(loadedPrefs.pomodoroSettings || {}) },
    pomodoroToday: { ...fallback.pomodoroToday, ...(loadedPrefs.pomodoroToday || {}) },
    studyLogDates: loadedPrefs.studyLogDates || fallback.studyLogDates,
  };
}

let cachedDbPromise: Promise<IDBDatabase> | null = null;
const dbWriteCoalescer = new WriteCoalescer();
let lifecycleFlushBound = false;

function ensureLifecycleFlushHooks(): void {
  if (lifecycleFlushBound || typeof window === 'undefined' || typeof document === 'undefined') return;
  lifecycleFlushBound = true;
  window.addEventListener('pagehide', () => {
    void flushPendingDbWrites();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      void flushPendingDbWrites();
    }
  });
}

function openDB(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB unavailable'));
  }
  ensureLifecycleFlushHooks();
  if (cachedDbPromise) return cachedDbPromise;

  cachedDbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('subjects')) db.createObjectStore('subjects', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('topics')) db.createObjectStore('topics', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('resources')) db.createObjectStore('resources', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('notes')) db.createObjectStore('notes', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('a4Sheets')) db.createObjectStore('a4Sheets', { keyPath: 'noteId' });
        if (!db.objectStoreNames.contains('flashcards')) db.createObjectStore('flashcards', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('mcqs')) db.createObjectStore('mcqs', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'key' });
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onclose = () => {
          cachedDbPromise = null;
        };
        db.onversionchange = () => {
          try {
            db.close();
          } catch {
            // ignore
          }
          cachedDbPromise = null;
        };
        resolve(db);
      };
      req.onerror = () => {
        cachedDbPromise = null;
        reject(req.error);
      };
      req.onblocked = () => {
        cachedDbPromise = null;
        reject(new Error('IndexedDB open blocked'));
      };
    } catch (err) {
      cachedDbPromise = null;
      reject(err);
    }
  });

  return cachedDbPromise;
}

async function getAllFromStore<T>(db: IDBDatabase, storeName: StoreName): Promise<T[]> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => resolve((req.result || []) as T[]);
    req.onerror = () => reject(req.error);
  });
}

async function getMeta<T>(db: IDBDatabase, key: string): Promise<T | null> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('meta', 'readonly');
    const req = tx.objectStore('meta').get(key);
    req.onsuccess = () => resolve(req.result ? (req.result.value as T) : null);
    req.onerror = () => reject(req.error);
  });
}

export async function getMetaKey<T>(key: string): Promise<T | null> {
  try {
    const db = await openDB();
    return await getMeta<T>(db, key);
  } catch {
    return null;
  }
}

function resolveStoreItemKey(storeName: Exclude<StoreName, 'meta'>, item: unknown): string | null {
  if (!item || typeof item !== 'object') return null;
  const rec = item as Record<string, unknown>;
  const prop = storeName === 'a4Sheets' ? 'noteId' : 'id';
  return typeof rec[prop] === 'string' ? (rec[prop] as string) : null;
}

export async function flushPendingDbWrites(): Promise<void> {
  await dbWriteCoalescer.flushAll();
}

export async function putMeta(key: string, value: unknown): Promise<void> {
  dbWriteCoalescer.cancel(`meta:${key}`);
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('meta', 'readwrite');
    tx.objectStore('meta').put({ key, value });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('IDB transaction aborted'));
  });
}

export function schedulePutMeta(key: string, value: unknown, delayMs = 250): void {
  dbWriteCoalescer.schedule(`meta:${key}`, delayMs, async () => {
    try {
      const db = await openDB();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction('meta', 'readwrite');
        tx.objectStore('meta').put({ key, value });
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error || new Error('IDB transaction aborted'));
      });
    } catch (err) {
      console.warn(`Scheduled putMeta("${key}") failed safely:`, err);
    }
  });
}

export async function replaceStoreItems<T>(storeName: Exclude<StoreName, 'meta'>, items: T[]): Promise<void> {
  for (const item of items) {
    const k = resolveStoreItemKey(storeName, item);
    if (k) dbWriteCoalescer.cancel(`${storeName}:${k}`);
  }
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    store.clear();
    for (const item of items) {
      store.put(item);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('IDB transaction aborted'));
  });
}

export async function upsertStoreItem<T>(storeName: Exclude<StoreName, 'meta'>, item: T): Promise<void> {
  const k = resolveStoreItemKey(storeName, item);
  if (k) dbWriteCoalescer.cancel(`${storeName}:${k}`);
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('IDB transaction aborted'));
  });
}

export function scheduleUpsertStoreItem<T>(
  storeName: Exclude<StoreName, 'meta'>,
  item: T,
  explicitKey?: string,
  delayMs = 320
): void {
  const key = explicitKey || resolveStoreItemKey(storeName, item) || 'singleton';
  dbWriteCoalescer.schedule(`${storeName}:${key}`, delayMs, async () => {
    try {
      const db = await openDB();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(storeName, 'readwrite');
        tx.objectStore(storeName).put(item);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error || new Error('IDB transaction aborted'));
      });
    } catch (err) {
      console.warn(`Scheduled upsertStoreItem("${storeName}", "${key}") failed safely:`, err);
    }
  });
}

export async function deleteStoreItem(storeName: Exclude<StoreName, 'meta'>, key: string): Promise<void> {
  dbWriteCoalescer.cancel(`${storeName}:${key}`);
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('IDB transaction aborted'));
  });
}

export async function loadFullStudyState(): Promise<FullStudyState> {
  try {
    const db = await openDB();
    const initialized = await getMeta<boolean>(db, 'initialized');
    if (!initialized) {
      const seed = createSeedDataset();
      await writeFullStudyState(seed);
      return seed;
    }

    const [
      subjects,
      topics,
      resources,
      notes,
      a4Sheets,
      flashcards,
      mcqs,
      scheduleConfig,
      canvasWorkspace,
      preferences,
    ] = await Promise.all([
      getAllFromStore<Subject>(db, 'subjects'),
      getAllFromStore<SyllabusTopic>(db, 'topics'),
      getAllFromStore<StudyResource>(db, 'resources'),
      getAllFromStore<StudyNote>(db, 'notes'),
      getAllFromStore<NoteA4SheetRecord>(db, 'a4Sheets'),
      getAllFromStore<FlashcardDeck>(db, 'flashcards'),
      getAllFromStore<McqDeck>(db, 'mcqs'),
      getMeta<RevisionScheduleConfig>(db, 'scheduleConfig'),
      getMeta<CanvasWorkspaceState>(db, 'canvasWorkspace'),
      getMeta<AppPreferences>(db, 'preferences'),
    ]);

    const seed = createSeedDataset();
    return {
      subjects: subjects.length ? subjects : seed.subjects,
      topics,
      resources,
      notes,
      a4Sheets,
      flashcards,
      mcqs,
      scheduleConfig: { ...seed.scheduleConfig, ...(scheduleConfig || {}) },
      canvasWorkspace: migrateCanvasWorkspaceV2ToV3(
        normalizeCanvasWorkspace(canvasWorkspace || seed.canvasWorkspace)
      ),
      preferences: normalizePreferences(preferences, seed.preferences),
    };
  } catch (err) {
    console.warn('IndexedDB unavailable, falling back to in-memory seed state:', err);
    return createSeedDataset();
  }
}

export async function writeFullStudyState(state: FullStudyState): Promise<void> {
  await Promise.all([
    replaceStoreItems('subjects', state.subjects),
    replaceStoreItems('topics', state.topics),
    replaceStoreItems('resources', state.resources),
    replaceStoreItems('notes', state.notes),
    replaceStoreItems('a4Sheets', state.a4Sheets),
    replaceStoreItems('flashcards', state.flashcards),
    replaceStoreItems('mcqs', state.mcqs),
    putMeta('scheduleConfig', state.scheduleConfig),
    putMeta('canvasWorkspace', state.canvasWorkspace),
    putMeta('preferences', state.preferences),
    putMeta('initialized', true),
  ]);
}

export interface StoredCheckpointEntry {
  id: string;
  label: string;
  createdAt: number;
  reason: 'manual' | 'pre-restore' | 'auto';
  counts: {
    subjects: number;
    topics: number;
    notes: number;
    a4Sheets: number;
    flashcards: number;
    flashcardCards: number;
    mcqs: number;
    mcqQuestions: number;
    resources: number;
  };
  state: FullStudyState;
}

const CHECKPOINTS_META_KEY = 'backup_checkpoints_v2';
const PRE_RESTORE_META_KEY = 'pre_restore_checkpoint_v2';

export async function listBackupCheckpoints(): Promise<StoredCheckpointEntry[]> {
  try {
    const db = await openDB();
    const list = await getMeta<StoredCheckpointEntry[]>(db, CHECKPOINTS_META_KEY);
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export async function saveBackupCheckpoint(entry: StoredCheckpointEntry): Promise<StoredCheckpointEntry[]> {
  const existing = await listBackupCheckpoints();
  const next = [entry, ...existing.filter((e) => e.id !== entry.id)].slice(0, 5);
  try {
    await putMeta(CHECKPOINTS_META_KEY, next);
    return next;
  } catch (err) {
    // Recover gracefully if storage quota is tight by retaining latest 2 checkpoints
    const trimmed = next.slice(0, 2);
    try {
      await putMeta(CHECKPOINTS_META_KEY, trimmed);
      return trimmed;
    } catch {
      console.warn('Could not persist backup checkpoint:', err);
      return existing;
    }
  }
}

export async function deleteBackupCheckpoint(id: string): Promise<StoredCheckpointEntry[]> {
  const existing = await listBackupCheckpoints();
  const next = existing.filter((e) => e.id !== id);
  await putMeta(CHECKPOINTS_META_KEY, next);
  return next;
}

export async function savePreRestoreCheckpoint(entry: StoredCheckpointEntry): Promise<void> {
  await putMeta(PRE_RESTORE_META_KEY, entry);
}

export async function loadPreRestoreCheckpoint(): Promise<StoredCheckpointEntry | null> {
  try {
    const db = await openDB();
    return await getMeta<StoredCheckpointEntry>(db, PRE_RESTORE_META_KEY);
  } catch {
    return null;
  }
}

export async function clearPreRestoreCheckpoint(): Promise<void> {
  await putMeta(PRE_RESTORE_META_KEY, null);
}

