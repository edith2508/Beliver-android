import type { WorkspaceSection } from '../types/study';
import { parseStudyUrl, sanitizeExternalUrl } from './urlHelpers';

// ============================================================================
// 1. Deep-Link Shortcut Intent Parser (beliver://section?action=...)
// ============================================================================

export type ShortcutDeepLinkAction = 'browser' | 'new' | 'focus';

export interface ParsedDeepLinkIntent {
  section: WorkspaceSection;
  action?: ShortcutDeepLinkAction;
}

const VALID_SECTIONS = new Set<WorkspaceSection>([
  'brief',
  'syllabus',
  'resources',
  'canvas',
  'notes',
  'practice',
]);

const VALID_ACTIONS = new Set<ShortcutDeepLinkAction>(['browser', 'new', 'focus']);

export function parseDeepLinkIntent(rawUrl?: string | null): ParsedDeepLinkIntent | null {
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'beliver:') return null;
    const candidate = (parsed.hostname || parsed.pathname.replace(/^\/+/, ''))
      .trim()
      .toLowerCase() as WorkspaceSection;
    if (!VALID_SECTIONS.has(candidate)) return null;
    const rawAction = (parsed.searchParams.get('action') || '').trim().toLowerCase();
    const action = VALID_ACTIONS.has(rawAction as ShortcutDeepLinkAction)
      ? (rawAction as ShortcutDeepLinkAction)
      : undefined;
    return { section: candidate, action };
  } catch {
    return null;
  }
}

// ============================================================================
// 2. Android "Share to BELIVER" Classifier
// ============================================================================

export type ClassifiedSharePayload =
  | { kind: 'youtube'; url: string; title: string; rawText: string }
  | { kind: 'drive'; url: string; title: string; rawText: string }
  | { kind: 'web'; url: string; title: string; rawText: string }
  | { kind: 'text'; title: string; text: string };

const FIRST_HTTP_URL_RE = /https?:\/\/[^\s<>"{}|\\^`[\]]+/i;

export function classifySharedContent(
  rawText?: string | null,
  rawSubject?: string | null
): ClassifiedSharePayload | null {
  const text = (rawText || '').trim();
  const subject = (rawSubject || '').trim();
  if (!text && !subject) return null;

  const urlMatch = text.match(FIRST_HTTP_URL_RE) || subject.match(FIRST_HTTP_URL_RE);
  if (urlMatch) {
    // Strip trailing punctuation often appended by WhatsApp/Chrome shares
    const cleaned = urlMatch[0].replace(/[),.;!?]+$/, '');
    const safeUrl = sanitizeExternalUrl(cleaned);
    if (safeUrl) {
      const fallbackTitle = (() => {
        if (subject && !FIRST_HTTP_URL_RE.test(subject)) return subject.slice(0, 80);
        try {
          return new URL(safeUrl).hostname.replace(/^www\./, '');
        } catch {
          return 'Shared Study Link';
        }
      })();

      const parsedStudy = parseStudyUrl(safeUrl);
      if (parsedStudy?.kind === 'youtube') {
        return { kind: 'youtube', url: safeUrl, title: fallbackTitle, rawText: text };
      }
      if (parsedStudy?.kind === 'drive') {
        return { kind: 'drive', url: safeUrl, title: fallbackTitle, rawText: text };
      }
      return { kind: 'web', url: safeUrl, title: fallbackTitle, rawText: text };
    }
  }

  const finalBody = text || subject;
  const firstLine = finalBody.split(/\r?\n/).find((l) => l.trim().length > 0) || 'Shared Note';
  return {
    kind: 'text',
    title: (subject || firstLine).trim().slice(0, 72),
    text: finalBody,
  };
}

// ============================================================================
// 3. Scheduled Daily Revision Reminders
// ============================================================================

export interface RevisionReminderConfig {
  enabled: boolean;
  morningEnabled: boolean;
  morningTime: string; // "HH:MM"
  eveningEnabled: boolean;
  eveningTime: string; // "HH:MM"
}

const REMINDER_STORAGE_KEY = 'beliver_revision_reminders_v1';

export const DEFAULT_REMINDER_CONFIG: RevisionReminderConfig = {
  enabled: true,
  morningEnabled: true,
  morningTime: '08:30',
  eveningEnabled: true,
  eveningTime: '20:00',
};

export function parseHourMinute(raw: string, fallbackHour: number, fallbackMinute: number): {
  hour: number;
  minute: number;
} {
  const m = /^(\d{1,2}):(\d{2})$/.exec((raw || '').trim());
  if (!m) return { hour: fallbackHour, minute: fallbackMinute };
  const hour = Number(m[1]);
  const minute = Number(m[2]);
  if (!Number.isFinite(hour) || !Number.isFinite(minute) || hour < 0 || hour > 23 || minute < 0 || minute > 59) {
    return { hour: fallbackHour, minute: fallbackMinute };
  }
  return { hour, minute };
}

export function readReminderConfig(): RevisionReminderConfig {
  try {
    const raw = window.localStorage.getItem(REMINDER_STORAGE_KEY);
    if (!raw) return DEFAULT_REMINDER_CONFIG;
    const parsed = JSON.parse(raw) as Partial<RevisionReminderConfig>;
    return {
      enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : DEFAULT_REMINDER_CONFIG.enabled,
      morningEnabled:
        typeof parsed.morningEnabled === 'boolean'
          ? parsed.morningEnabled
          : DEFAULT_REMINDER_CONFIG.morningEnabled,
      morningTime:
        typeof parsed.morningTime === 'string' && /^\d{1,2}:\d{2}$/.test(parsed.morningTime)
          ? parsed.morningTime
          : DEFAULT_REMINDER_CONFIG.morningTime,
      eveningEnabled:
        typeof parsed.eveningEnabled === 'boolean'
          ? parsed.eveningEnabled
          : DEFAULT_REMINDER_CONFIG.eveningEnabled,
      eveningTime:
        typeof parsed.eveningTime === 'string' && /^\d{1,2}:\d{2}$/.test(parsed.eveningTime)
          ? parsed.eveningTime
          : DEFAULT_REMINDER_CONFIG.eveningTime,
    };
  } catch {
    return DEFAULT_REMINDER_CONFIG;
  }
}

export function writeReminderConfig(cfg: RevisionReminderConfig): void {
  try {
    window.localStorage.setItem(REMINDER_STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    // ignore
  }
}

// ============================================================================
// 4. Automatic Local Backup Safety Net
// ============================================================================

export interface AutoBackupHistoryItem {
  dateISO: string;
  savedAt: number;
  filename: string;
  location: 'android-documents' | 'local-vault';
}

export interface AutoBackupConfig {
  enabled: boolean;
  lastBackupDateISO: string;
  lastBackupAt: number;
  history: AutoBackupHistoryItem[];
}

const AUTO_BACKUP_STORAGE_KEY = 'beliver_auto_backup_cfg_v1';
const AUTO_BACKUP_SNAPSHOT_KEY = 'beliver_auto_backup_latest_json_v1';

export const DEFAULT_AUTO_BACKUP_CONFIG: AutoBackupConfig = {
  enabled: true,
  lastBackupDateISO: '',
  lastBackupAt: 0,
  history: [],
};

export function shouldRunDailyAutoBackup(cfg: AutoBackupConfig, todayISO: string): boolean {
  if (!cfg.enabled) return false;
  return cfg.lastBackupDateISO !== todayISO;
}

export function recordAutoBackupRun(
  cfg: AutoBackupConfig,
  entry: AutoBackupHistoryItem
): AutoBackupConfig {
  const deduped = cfg.history.filter((h) => h.dateISO !== entry.dateISO);
  return {
    ...cfg,
    lastBackupDateISO: entry.dateISO,
    lastBackupAt: entry.savedAt,
    history: [entry, ...deduped].slice(0, 7),
  };
}

export function readAutoBackupConfig(): AutoBackupConfig {
  try {
    const raw = window.localStorage.getItem(AUTO_BACKUP_STORAGE_KEY);
    if (!raw) return DEFAULT_AUTO_BACKUP_CONFIG;
    const parsed = JSON.parse(raw) as Partial<AutoBackupConfig>;
    return {
      enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : true,
      lastBackupDateISO: typeof parsed.lastBackupDateISO === 'string' ? parsed.lastBackupDateISO : '',
      lastBackupAt: typeof parsed.lastBackupAt === 'number' ? parsed.lastBackupAt : 0,
      history: Array.isArray(parsed.history) ? parsed.history.slice(0, 7) : [],
    };
  } catch {
    return DEFAULT_AUTO_BACKUP_CONFIG;
  }
}

export function writeAutoBackupConfig(cfg: AutoBackupConfig): void {
  try {
    window.localStorage.setItem(AUTO_BACKUP_STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    // ignore
  }
}

export function writeLocalAutoBackupSnapshot(json: string): void {
  try {
    window.localStorage.setItem(AUTO_BACKUP_SNAPSHOT_KEY, json);
  } catch {
    // ignore quota limits if vault is huge
  }
}

export function readLocalAutoBackupSnapshot(): string | null {
  try {
    return window.localStorage.getItem(AUTO_BACKUP_SNAPSHOT_KEY);
  } catch {
    return null;
  }
}

// ============================================================================
// 5. Optional App Privacy Lock (Device Biometric / Keyguard + Salted SHA-256 PIN)
// ============================================================================

export interface PrivacyLockConfig {
  enabled: boolean;
  useDeviceBiometric: boolean;
  lockOnResume: boolean;
  pinHash: string;
  pinSalt: string;
}

const PRIVACY_LOCK_STORAGE_KEY = 'beliver_privacy_lock_v1';

export const DEFAULT_PRIVACY_LOCK_CONFIG: PrivacyLockConfig = {
  enabled: false,
  useDeviceBiometric: true,
  lockOnResume: true,
  pinHash: '',
  pinSalt: '',
};

export function generatePinSalt(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const bytes = new Uint8Array(12);
      crypto.getRandomValues(bytes);
      return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    }
  } catch {
    // fallback below
  }
  return `salt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export async function hashPinWithSalt(pin: string, salt: string): Promise<string> {
  const input = `beliver-pin-v1:${salt}:${pin}`;
  if (typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder !== 'undefined') {
    const data = new TextEncoder().encode(input);
    const digest = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  }
  // Deterministic fallback hash only if WebCrypto is unavailable in a restricted runtime
  let h1 = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    h1 ^= input.charCodeAt(i);
    h1 = Math.imul(h1, 0x01000193);
  }
  return `fnv-${(h1 >>> 0).toString(16).padStart(8, '0')}`;
}

export async function verifyPrivacyPin(pin: string, cfg: PrivacyLockConfig): Promise<boolean> {
  if (!cfg.pinHash || !cfg.pinSalt) return false;
  const computed = await hashPinWithSalt(pin, cfg.pinSalt);
  return computed === cfg.pinHash;
}

export function isValidPrivacyPin(pin: string): boolean {
  return /^\d{4,6}$/.test(pin.trim());
}

export function readPrivacyLockConfig(): PrivacyLockConfig {
  try {
    const raw = window.localStorage.getItem(PRIVACY_LOCK_STORAGE_KEY);
    if (!raw) return DEFAULT_PRIVACY_LOCK_CONFIG;
    const parsed = JSON.parse(raw) as Partial<PrivacyLockConfig>;
    return {
      enabled: Boolean(parsed.enabled),
      useDeviceBiometric:
        typeof parsed.useDeviceBiometric === 'boolean' ? parsed.useDeviceBiometric : true,
      lockOnResume: typeof parsed.lockOnResume === 'boolean' ? parsed.lockOnResume : true,
      pinHash: typeof parsed.pinHash === 'string' ? parsed.pinHash : '',
      pinSalt: typeof parsed.pinSalt === 'string' ? parsed.pinSalt : '',
    };
  } catch {
    return DEFAULT_PRIVACY_LOCK_CONFIG;
  }
}

export function writePrivacyLockConfig(cfg: PrivacyLockConfig): void {
  try {
    window.localStorage.setItem(PRIVACY_LOCK_STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    // ignore
  }
}
