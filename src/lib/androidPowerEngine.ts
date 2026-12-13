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

export type ReminderRecurrence = 'once' | 'daily' | 'weekdays' | 'weekly';
export type CustomReminderCategory = 'revision' | 'study' | 'exam' | 'custom';

export interface CustomStudyReminder {
  id: string;
  title: string;
  message: string;
  time: string; // "HH:MM"
  recurrence: ReminderRecurrence;
  date?: string; // "YYYY-MM-DD" for 'once'
  daysOfWeek?: number[]; // 0=Sun..6=Sat for 'weekly'
  category: CustomReminderCategory;
  enabled: boolean;
  createdAt: number;
  lastFiredKey?: string;
  snoozedUntilMs?: number;
}

export interface ScheduledCustomReminderEvent {
  notificationId: number;
  reminderId: string;
  title: string;
  body: string;
  at: Date;
  category: CustomReminderCategory;
  recurrence: ReminderRecurrence;
}

export interface RevisionReminderConfig {
  enabled: boolean;
  morningEnabled: boolean;
  morningTime: string; // "HH:MM"
  eveningEnabled: boolean;
  eveningTime: string; // "HH:MM"
  customReminders: CustomStudyReminder[];
}

const REMINDER_STORAGE_KEY = 'beliver_revision_reminders_v1';
const REMINDER_WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export const DEFAULT_REMINDER_CONFIG: RevisionReminderConfig = {
  enabled: true,
  morningEnabled: true,
  morningTime: '08:30',
  eveningEnabled: true,
  eveningTime: '20:00',
  customReminders: [],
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

function formatLocalISODate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function sanitizeCustomStudyReminder(raw: unknown): CustomStudyReminder | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<CustomStudyReminder>;
  const id = typeof r.id === 'string' && r.id.trim() ? r.id.trim() : '';
  const title = typeof r.title === 'string' && r.title.trim() ? r.title.trim().slice(0, 80) : '';
  if (!id || !title) return null;
  const validRecurrence: ReminderRecurrence =
    r.recurrence === 'once' ||
    r.recurrence === 'daily' ||
    r.recurrence === 'weekdays' ||
    r.recurrence === 'weekly'
      ? r.recurrence
      : 'daily';
  const validCategory: CustomReminderCategory =
    r.category === 'revision' || r.category === 'study' || r.category === 'exam' || r.category === 'custom'
      ? r.category
      : 'study';
  const time = typeof r.time === 'string' && /^\d{1,2}:\d{2}$/.test(r.time) ? r.time : '09:00';
  const daysOfWeek = Array.isArray(r.daysOfWeek)
    ? Array.from(
        new Set(
          r.daysOfWeek
            .map((d) => Math.floor(Number(d)))
            .filter((d) => Number.isFinite(d) && d >= 0 && d <= 6)
        )
      ).sort((a, b) => a - b)
    : undefined;
  return {
    id,
    title,
    message: typeof r.message === 'string' ? r.message.trim().slice(0, 180) : '',
    time,
    recurrence: validRecurrence,
    date: typeof r.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.date) ? r.date : undefined,
    daysOfWeek: validRecurrence === 'weekly' ? (daysOfWeek && daysOfWeek.length > 0 ? daysOfWeek : [1, 3, 5]) : undefined,
    category: validCategory,
    enabled: typeof r.enabled === 'boolean' ? r.enabled : true,
    createdAt: typeof r.createdAt === 'number' && Number.isFinite(r.createdAt) ? r.createdAt : Date.now(),
    lastFiredKey: typeof r.lastFiredKey === 'string' ? r.lastFiredKey : undefined,
    snoozedUntilMs:
      typeof r.snoozedUntilMs === 'number' && Number.isFinite(r.snoozedUntilMs) && r.snoozedUntilMs > 0
        ? Math.floor(r.snoozedUntilMs)
        : undefined,
  };
}

/**
 * Pure computation of the next occurrence Date for a custom reminder given `now`.
 * Respects an active future `snoozedUntilMs`, otherwise supports one-time dates,
 * daily, weekdays (Mon-Fri), and custom weekly day sets.
 */
export function computeNextReminderOccurrence(
  reminder: CustomStudyReminder,
  now: Date = new Date()
): Date | null {
  if (
    typeof reminder.snoozedUntilMs === 'number' &&
    Number.isFinite(reminder.snoozedUntilMs) &&
    reminder.snoozedUntilMs > now.getTime()
  ) {
    return new Date(reminder.snoozedUntilMs);
  }

  const { hour, minute } = parseHourMinute(reminder.time, 9, 0);

  if (reminder.recurrence === 'once') {
    if (!reminder.date || !/^\d{4}-\d{2}-\d{2}$/.test(reminder.date)) return null;
    const [y, m, d] = reminder.date.split('-').map(Number);
    const target = new Date(y, m - 1, d, hour, minute, 0, 0);
    return target.getTime() > now.getTime() ? target : null;
  }

  const allowedDays =
    reminder.recurrence === 'daily'
      ? new Set([0, 1, 2, 3, 4, 5, 6])
      : reminder.recurrence === 'weekdays'
        ? new Set([1, 2, 3, 4, 5])
        : new Set(
            reminder.daysOfWeek && reminder.daysOfWeek.length > 0
              ? reminder.daysOfWeek
              : [now.getDay()]
          );

  for (let offset = 0; offset <= 7; offset += 1) {
    const candidate = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + offset,
      hour,
      minute,
      0,
      0
    );
    if (!allowedDays.has(candidate.getDay())) continue;
    if (candidate.getTime() > now.getTime()) {
      return candidate;
    }
  }
  return null;
}

export function formatReminderRecurrenceLabel(reminder: CustomStudyReminder): string {
  switch (reminder.recurrence) {
    case 'daily':
      return 'Daily';
    case 'weekdays':
      return 'Weekdays (Mon–Fri)';
    case 'weekly': {
      const days =
        reminder.daysOfWeek && reminder.daysOfWeek.length > 0
          ? reminder.daysOfWeek
          : [1];
      if (days.length === 7) return 'Daily';
      if (days.length === 5 && days.join(',') === '1,2,3,4,5') return 'Weekdays (Mon–Fri)';
      if (days.length === 2 && days.join(',') === '0,6') return 'Weekends (Sat–Sun)';
      return `Weekly · ${days.map((d) => REMINDER_WEEKDAY_LABELS[d] || '').filter(Boolean).join(', ')}`;
    }
    case 'once':
    default:
      return reminder.date ? `Once · ${reminder.date}` : 'One-time';
  }
}

export function formatNextReminderRunLabel(nextDate: Date | null, now: Date = new Date()): string {
  if (!nextDate) return 'Completed / Past';
  const hh = String(nextDate.getHours()).padStart(2, '0');
  const mm = String(nextDate.getMinutes()).padStart(2, '0');
  const todayISO = formatLocalISODate(now);
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const tomorrowISO = formatLocalISODate(tomorrow);
  const targetISO = formatLocalISODate(nextDate);
  if (targetISO === todayISO) return `Today at ${hh}:${mm}`;
  if (targetISO === tomorrowISO) return `Tomorrow at ${hh}:${mm}`;
  const dayLabel = REMINDER_WEEKDAY_LABELS[nextDate.getDay()];
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${dayLabel}, ${monthNames[nextDate.getMonth()]} ${nextDate.getDate()} at ${hh}:${mm}`;
}

/**
 * Expands enabled custom recurring & one-time reminders into concrete upcoming
 * notification slots over `horizonDays` (default 30 days, capped at 128 slots)
 * for previewing schedules and fallback scheduling.
 */
export function buildUpcomingCustomReminderEvents(
  cfg: RevisionReminderConfig,
  now: Date = new Date(),
  horizonDays = 30,
  maxSlots = 128
): ScheduledCustomReminderEvent[] {
  if (!cfg.enabled) return [];
  const enabledList = (cfg.customReminders || []).filter((r) => r.enabled);
  if (enabledList.length === 0) return [];

  const horizonEnd = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + Math.max(1, horizonDays),
    23,
    59,
    59,
    999
  ).getTime();

  const events: Array<Omit<ScheduledCustomReminderEvent, 'notificationId'>> = [];

  for (const reminder of enabledList) {
    const { hour, minute } = parseHourMinute(reminder.time, 9, 0);
    const body =
      reminder.message.trim() ||
      `Scheduled ${formatReminderRecurrenceLabel(reminder).toLowerCase()} study reminder`;

    // Include active future snooze occurrence first if inside horizon
    if (
      typeof reminder.snoozedUntilMs === 'number' &&
      reminder.snoozedUntilMs > now.getTime() &&
      reminder.snoozedUntilMs <= horizonEnd
    ) {
      events.push({
        reminderId: reminder.id,
        title: reminder.title,
        body,
        at: new Date(reminder.snoozedUntilMs),
        category: reminder.category,
        recurrence: reminder.recurrence,
      });
    }

    if (reminder.recurrence === 'once') {
      const next = computeNextReminderOccurrence({ ...reminder, snoozedUntilMs: undefined }, now);
      if (next && next.getTime() <= horizonEnd) {
        events.push({
          reminderId: reminder.id,
          title: reminder.title,
          body,
          at: next,
          category: reminder.category,
          recurrence: reminder.recurrence,
        });
      }
      continue;
    }

    const allowedDays =
      reminder.recurrence === 'daily'
        ? new Set([0, 1, 2, 3, 4, 5, 6])
        : reminder.recurrence === 'weekdays'
          ? new Set([1, 2, 3, 4, 5])
          : new Set(
              reminder.daysOfWeek && reminder.daysOfWeek.length > 0
                ? reminder.daysOfWeek
                : [now.getDay()]
            );

    for (let offset = 0; offset <= horizonDays; offset += 1) {
      const slot = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() + offset,
        hour,
        minute,
        0,
        0
      );
      if (!allowedDays.has(slot.getDay())) continue;
      if (slot.getTime() <= now.getTime() || slot.getTime() > horizonEnd) continue;
      events.push({
        reminderId: reminder.id,
        title: reminder.title,
        body,
        at: slot,
        category: reminder.category,
        recurrence: reminder.recurrence,
      });
    }
  }

  events.sort((a, b) => a.at.getTime() - b.at.getTime());
  const limit = Math.max(1, Math.min(256, Math.floor(maxSlots)));
  return events.slice(0, limit).map((ev, idx) => ({
    ...ev,
    notificationId: 7300 + idx,
  }));
}

/**
 * Pure active-session checker for web / foreground reminder triggers.
 * Matches enabled custom reminders scheduled for the current minute (or within
 * a 2-minute catch-up grace window) or whose snooze timer just elapsed,
 * ensuring each slot fires once and never duplicates.
 */
export function findDueWebCustomReminders(
  cfg: RevisionReminderConfig,
  now: Date = new Date()
): Array<{ reminder: CustomStudyReminder; fireKey: string }> {
  if (!cfg.enabled) return [];
  const todayISO = formatLocalISODate(now);
  const todayDay = now.getDay();
  const nowMs = now.getTime();
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const due: Array<{ reminder: CustomStudyReminder; fireKey: string }> = [];

  for (const reminder of cfg.customReminders || []) {
    if (!reminder.enabled) continue;

    // 1. Check active snooze deadline first (2-minute catch-up window)
    if (
      typeof reminder.snoozedUntilMs === 'number' &&
      Number.isFinite(reminder.snoozedUntilMs) &&
      reminder.snoozedUntilMs > 0
    ) {
      const snoozeElapsedMs = nowMs - reminder.snoozedUntilMs;
      if (snoozeElapsedMs >= 0 && snoozeElapsedMs <= 2 * 60_000) {
        const snoozeFireKey = `snooze@${reminder.snoozedUntilMs}`;
        if (reminder.lastFiredKey !== snoozeFireKey) {
          due.push({ reminder, fireKey: snoozeFireKey });
        }
        continue;
      }
      if (snoozeElapsedMs < 0) {
        // Still actively snoozed into the future — wait for snooze target
        continue;
      }
    }

    const { hour, minute } = parseHourMinute(reminder.time, 9, 0);
    const targetMinutes = hour * 60 + minute;
    const diff = nowMinutes - targetMinutes;
    if (diff < 0 || diff > 2) continue;

    let matchesDay = false;
    if (reminder.recurrence === 'once') {
      matchesDay = reminder.date === todayISO;
    } else if (reminder.recurrence === 'daily') {
      matchesDay = true;
    } else if (reminder.recurrence === 'weekdays') {
      matchesDay = todayDay >= 1 && todayDay <= 5;
    } else if (reminder.recurrence === 'weekly') {
      matchesDay = (reminder.daysOfWeek || []).includes(todayDay);
    }
    if (!matchesDay) continue;

    const fireKey = `${todayISO}@${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
    if (reminder.lastFiredKey === fireKey) continue;
    due.push({ reminder, fireKey });
  }

  return due;
}

/**
 * Pure helper to snooze a custom reminder by N minutes (default 15m).
 * Re-enables a one-time reminder if it was just auto-disabled upon firing.
 */
export function snoozeCustomReminderPure(
  cfg: RevisionReminderConfig,
  reminderId: string,
  snoozeMinutes = 15,
  nowMs: number = Date.now()
): RevisionReminderConfig {
  const safeMinutes = Math.max(1, Math.min(240, Math.round(snoozeMinutes)));
  const snoozedUntilMs = nowMs + safeMinutes * 60_000;
  return {
    ...cfg,
    customReminders: (cfg.customReminders || []).map((r) =>
      r.id === reminderId
        ? {
            ...r,
            enabled: true,
            snoozedUntilMs,
          }
        : r
    ),
  };
}

/**
 * Pure helper to clear an active snooze on a custom reminder.
 */
export function clearCustomReminderSnoozePure(
  cfg: RevisionReminderConfig,
  reminderId: string
): RevisionReminderConfig {
  return {
    ...cfg,
    customReminders: (cfg.customReminders || []).map((r) =>
      r.id === reminderId ? { ...r, snoozedUntilMs: undefined } : r
    ),
  };
}

export interface ReminderEngineHealthSummary {
  enabled: boolean;
  activeCustomCount: number;
  snoozedCount: number;
  totalActiveSchedules: number;
  nextEventTitle: string | null;
  nextEventLabel: string;
}

/**
 * Summarizes the next upcoming alert across Morning Brief, Evening Check-In,
 * and all enabled custom reminders (including active snoozes).
 */
export function summarizeReminderEngineHealthPure(
  cfg: RevisionReminderConfig,
  now: Date = new Date()
): ReminderEngineHealthSummary {
  const enabledCustoms = (cfg.customReminders || []).filter((r) => r.enabled);
  const snoozedCount = enabledCustoms.filter(
    (r) => typeof r.snoozedUntilMs === 'number' && r.snoozedUntilMs > now.getTime()
  ).length;
  const dailySlots = (cfg.morningEnabled ? 1 : 0) + (cfg.eveningEnabled ? 1 : 0);

  if (!cfg.enabled) {
    return {
      enabled: false,
      activeCustomCount: enabledCustoms.length,
      snoozedCount,
      totalActiveSchedules: 0,
      nextEventTitle: null,
      nextEventLabel: 'Reminders paused',
    };
  }

  const candidates: Array<{ title: string; at: Date }> = [];

  if (cfg.morningEnabled) {
    const mNext = computeNextReminderOccurrence(
      {
        id: '__morning__',
        title: 'Morning Study Brief',
        message: '',
        time: cfg.morningTime,
        recurrence: 'daily',
        category: 'study',
        enabled: true,
        createdAt: 0,
      },
      now
    );
    if (mNext) candidates.push({ title: 'Morning Study Brief', at: mNext });
  }

  if (cfg.eveningEnabled) {
    const eNext = computeNextReminderOccurrence(
      {
        id: '__evening__',
        title: 'Evening Check-In',
        message: '',
        time: cfg.eveningTime,
        recurrence: 'daily',
        category: 'revision',
        enabled: true,
        createdAt: 0,
      },
      now
    );
    if (eNext) candidates.push({ title: 'Evening Check-In', at: eNext });
  }

  for (const rem of enabledCustoms) {
    const next = computeNextReminderOccurrence(rem, now);
    if (next) {
      candidates.push({ title: rem.title, at: next });
    }
  }

  candidates.sort((a, b) => a.at.getTime() - b.at.getTime());
  const nearest = candidates[0] || null;

  return {
    enabled: true,
    activeCustomCount: enabledCustoms.length,
    snoozedCount,
    totalActiveSchedules: dailySlots + enabledCustoms.length,
    nextEventTitle: nearest ? nearest.title : null,
    nextEventLabel: nearest ? formatNextReminderRunLabel(nearest.at, now) : 'No upcoming schedule',
  };
}

/**
 * Computes the exact latest local YYYY-MM-DD date on which real study activity
 * occurred (focus minutes/checkins logged, topic completed, or revision logged).
 * Matches buildConsistencyHeatmap strictly — never counts passive app opens.
 */
export function computeLastStudiedDateISOPure(
  studyLogDates: Record<
    string,
    { focusMinutes?: number; checkins?: number }
  > = {},
  topics: Array<{
    completed?: boolean;
    completionDate?: string;
    revisionHistory?: Array<{ date?: string }>;
  }> = []
): string {
  let latest = '';

  const considerDateISO = (iso?: string) => {
    if (!iso || typeof iso !== 'string') return;
    const trimmed = iso.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return;
    if (!latest || trimmed > latest) latest = trimmed;
  };

  for (const [dateISO, entry] of Object.entries(studyLogDates || {})) {
    if (!entry) continue;
    const hasActivity = (entry.focusMinutes || 0) > 0 || (entry.checkins || 0) > 0;
    if (hasActivity) {
      considerDateISO(dateISO);
    }
  }

  for (const t of topics || []) {
    if (t.completed && t.completionDate) {
      considerDateISO(t.completionDate);
    }
    if (Array.isArray(t.revisionHistory)) {
      for (const h of t.revisionHistory) {
        if (h?.date) considerDateISO(h.date);
      }
    }
  }

  return latest;
}

/**
 * Pure idempotent deduplicator for Android home-screen widget checklist actions.
 * Prevents duplicate topic/revision toggles when a widget action arrives both via
 * live BroadcastReceiver event and SharedPreferences pending queue drain.
 */
export function deduplicateWidgetActionsPure<T extends { actionId: string }>(
  actions: T[],
  seenIds: Set<string>,
  maxHistory = 300
): T[] {
  const fresh: T[] = [];
  for (const act of actions) {
    if (!act || !act.actionId) continue;
    if (seenIds.has(act.actionId)) continue;
    seenIds.add(act.actionId);
    fresh.push(act);
  }
  if (seenIds.size > maxHistory) {
    const excess = seenIds.size - maxHistory;
    let removed = 0;
    for (const id of seenIds) {
      seenIds.delete(id);
      removed += 1;
      if (removed >= excess) break;
    }
  }
  return fresh;
}

export function readReminderConfig(): RevisionReminderConfig {
  try {
    const raw = window.localStorage.getItem(REMINDER_STORAGE_KEY);
    if (!raw) return DEFAULT_REMINDER_CONFIG;
    const parsed = JSON.parse(raw) as Partial<RevisionReminderConfig>;
    const customReminders = Array.isArray(parsed.customReminders)
      ? parsed.customReminders
          .map((item) => sanitizeCustomStudyReminder(item))
          .filter((item): item is CustomStudyReminder => item !== null)
      : [];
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
      customReminders,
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

export interface ActionableStudyTopicItem {
  title: string;
  subjectCode?: string;
  cycleLabel?: string;
  hours?: number;
  isOverdue?: boolean;
}

export interface ActionableStudyNotificationInput {
  examName: string;
  nearestExamDays: number | null;
  overdueRevisions: ActionableStudyTopicItem[];
  dueTodayRevisions: ActionableStudyTopicItem[];
  plannedStudyTopics: ActionableStudyTopicItem[];
  flashcardsDueCount: number;
  streakDays: number;
  focusMinutesToday: number;
}

export interface ActionableStudyNotificationPlan {
  morningTitle: string;
  morningBody: string;
  morningLargeBody: string;
  morningInboxLines: string[];
  eveningTitle: string;
  eveningBody: string;
  eveningLargeBody: string;
  eveningInboxLines: string[];
  summaryText: string;
}

function formatActionTopic(item: ActionableStudyTopicItem): string {
  const code = item.subjectCode ? `[${item.subjectCode}] ` : '';
  const cycle = item.cycleLabel ? ` (${item.cycleLabel})` : '';
  const hrs = typeof item.hours === 'number' && item.hours > 0 ? ` (${item.hours}h)` : '';
  const cleanTitle = (item.title || 'Untitled Topic').trim();
  const shortTitle = cleanTitle.length > 42 ? `${cleanTitle.slice(0, 39).trim()}...` : cleanTitle;
  return `${code}${shortTitle}${cycle}${hrs}`;
}

/**
 * Pure builder for real, actionable Android morning & evening study notifications.
 * Tells the student exactly WHICH topics to revise, WHICH chapters to study,
 * overdue items, flashcards due, and exam countdown — never generic boilerplate.
 */
export function buildActionableStudyNotifications(
  input: ActionableStudyNotificationInput
): ActionableStudyNotificationPlan {
  const examLabel = (input.examName || 'BELIVER Study').trim();
  const countdownTag =
    typeof input.nearestExamDays === 'number' && input.nearestExamDays >= 0
      ? `${input.nearestExamDays}d left`
      : '';
  const summaryText = countdownTag ? `${examLabel} · ${countdownTag}` : examLabel;

  const totalDueRevs = input.overdueRevisions.length + input.dueTodayRevisions.length;
  const totalStudy = input.plannedStudyTopics.length;
  const cardsDue = Math.max(0, Math.round(input.flashcardsDueCount || 0));

  // Build morning inbox lines (up to 5 concrete actionable lines)
  const morningInboxLines: string[] = [];
  if (input.overdueRevisions.length > 0) {
    const firstOv = input.overdueRevisions[0];
    const extra = input.overdueRevisions.length > 1 ? ` +${input.overdueRevisions.length - 1} more` : '';
    morningInboxLines.push(`Overdue rev: ${formatActionTopic(firstOv)}${extra}`);
  }
  for (const rev of input.dueTodayRevisions.slice(0, input.overdueRevisions.length > 0 ? 1 : 2)) {
    morningInboxLines.push(`Revise: ${formatActionTopic(rev)}`);
  }
  if (input.dueTodayRevisions.length > (input.overdueRevisions.length > 0 ? 1 : 2)) {
    const shown = input.overdueRevisions.length > 0 ? 1 : 2;
    morningInboxLines.push(`+ ${input.dueTodayRevisions.length - shown} more revision(s) due today`);
  }
  for (const topic of input.plannedStudyTopics.slice(0, 2)) {
    morningInboxLines.push(`Study: ${formatActionTopic(topic)}`);
  }
  if (input.plannedStudyTopics.length > 2) {
    morningInboxLines.push(`+ ${input.plannedStudyTopics.length - 2} more planned topic(s)`);
  }
  if (cardsDue > 0 && morningInboxLines.length < 5) {
    morningInboxLines.push(`Flashcards: ${cardsDue} card${cardsDue === 1 ? '' : 's'} ready for active recall`);
  }
  if (morningInboxLines.length === 0) {
    morningInboxLines.push('All scheduled revisions are clear — pick your next syllabus topic or start a 25m sprint.');
  }

  // Morning collapsed title & body
  const morningTitle = countdownTag
    ? `Today's Study Plan · ${countdownTag}`
    : `Today's Study Plan · ${examLabel}`;

  const morningParts: string[] = [];
  const leadRev = input.overdueRevisions[0] || input.dueTodayRevisions[0];
  if (leadRev) {
    const moreRevs = totalDueRevs - 1;
    morningParts.push(
      `Revise ${formatActionTopic(leadRev)}${moreRevs > 0 ? ` (+${moreRevs})` : ''}`
    );
  }
  if (input.plannedStudyTopics.length > 0) {
    const leadStudy = input.plannedStudyTopics[0];
    const moreStudy = totalStudy - 1;
    morningParts.push(
      `Study ${formatActionTopic(leadStudy)}${moreStudy > 0 ? ` (+${moreStudy})` : ''}`
    );
  }
  if (cardsDue > 0 && morningParts.length < 2) {
    morningParts.push(`${cardsDue} flashcard${cardsDue === 1 ? '' : 's'} due`);
  }

  const morningBody =
    morningParts.length > 0
      ? morningParts.join(' · ')
      : `All revisions clear for ${examLabel}. Tap to plan today's study block.`;

  const morningLargeBody = morningInboxLines.map((l) => `• ${l}`).join('\n');

  // Evening check-in (remaining work + streak & focus progress)
  const pendingCount = totalDueRevs + totalStudy;
  const eveningInboxLines: string[] = [];
  if (input.overdueRevisions.length > 0) {
    eveningInboxLines.push(
      `Clear overdue: ${formatActionTopic(input.overdueRevisions[0])}${input.overdueRevisions.length > 1 ? ` (+${input.overdueRevisions.length - 1})` : ''}`
    );
  }
  if (input.dueTodayRevisions.length > 0) {
    eveningInboxLines.push(
      `Finish rev: ${formatActionTopic(input.dueTodayRevisions[0])}${input.dueTodayRevisions.length > 1 ? ` (+${input.dueTodayRevisions.length - 1})` : ''}`
    );
  }
  if (input.plannedStudyTopics.length > 0) {
    eveningInboxLines.push(
      `Wrap up: ${formatActionTopic(input.plannedStudyTopics[0])}${input.plannedStudyTopics.length > 1 ? ` (+${input.plannedStudyTopics.length - 1})` : ''}`
    );
  }
  if (cardsDue > 0) {
    eveningInboxLines.push(`Quick recall: ${cardsDue} flashcard${cardsDue === 1 ? '' : 's'} still due`);
  }
  const progressLine = `Today's focus: ${Math.max(0, Math.round(input.focusMinutesToday || 0))}m logged · ${Math.max(0, Math.round(input.streakDays || 0))}d streak`;
  eveningInboxLines.push(progressLine);

  const eveningTitle =
    pendingCount > 0
      ? `Evening Check-In · ${pendingCount} task${pendingCount === 1 ? '' : 's'} left`
      : `Evening Check-In · All clear!`;

  const eveningBody =
    pendingCount > 0
      ? `${eveningInboxLines[0]} · ${progressLine}`
      : `Great work! All revisions complete today (${progressLine}).`;

  const eveningLargeBody = eveningInboxLines.map((l) => `• ${l}`).join('\n');

  return {
    morningTitle,
    morningBody,
    morningLargeBody,
    morningInboxLines: morningInboxLines.slice(0, 5),
    eveningTitle,
    eveningBody,
    eveningLargeBody,
    eveningInboxLines: eveningInboxLines.slice(0, 5),
    summaryText,
  };
}

// ============================================================================
// 4. Automatic Local Backup Safety Net + Next-Open In-App Notification
// ============================================================================

export interface AutoBackupHistoryItem {
  dateISO: string;
  savedAt: number;
  filename: string;
  location: 'android-documents' | 'local-vault';
  summaryText?: string;
}

export interface PendingAutoBackupNotice {
  dateISO: string;
  savedAt: number;
  filename: string;
  location: 'android-documents' | 'local-vault';
  summaryText: string;
  sessionId: string;
}

export interface AutoBackupConfig {
  enabled: boolean;
  lastBackupDateISO: string;
  lastBackupAt: number;
  history: AutoBackupHistoryItem[];
  pendingNotice?: PendingAutoBackupNotice | null;
  acknowledgedBackupAt?: number;
}

const AUTO_BACKUP_STORAGE_KEY = 'beliver_auto_backup_cfg_v1';
const AUTO_BACKUP_SNAPSHOT_KEY = 'beliver_auto_backup_latest_json_v1';
const APP_SESSION_ID_KEY = 'beliver_app_session_id_v1';

let fallbackMemorySessionId = '';

export function getOrCreateAppSessionId(): string {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      const existing = window.sessionStorage.getItem(APP_SESSION_ID_KEY);
      if (existing) return existing;
      const fresh = `sess-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      window.sessionStorage.setItem(APP_SESSION_ID_KEY, fresh);
      return fresh;
    }
  } catch {
    // fallback below
  }
  if (!fallbackMemorySessionId) {
    fallbackMemorySessionId = `sess-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  }
  return fallbackMemorySessionId;
}

export function formatAutoBackupCountsSummary(counts: {
  subjects: number;
  topics: number;
  notes: number;
  flashcards: number;
}): string {
  return `${counts.subjects} subject${counts.subjects === 1 ? '' : 's'} · ${counts.topics} topic${counts.topics === 1 ? '' : 's'} · ${counts.notes} note${counts.notes === 1 ? '' : 's'} · ${counts.flashcards} deck${counts.flashcards === 1 ? '' : 's'}`;
}

export const DEFAULT_AUTO_BACKUP_CONFIG: AutoBackupConfig = {
  enabled: true,
  lastBackupDateISO: '',
  lastBackupAt: 0,
  history: [],
  pendingNotice: null,
  acknowledgedBackupAt: 0,
};

export function shouldRunDailyAutoBackup(cfg: AutoBackupConfig, todayISO: string): boolean {
  if (!cfg.enabled) return false;
  return cfg.lastBackupDateISO !== todayISO;
}

export function recordAutoBackupRun(
  cfg: AutoBackupConfig,
  entry: AutoBackupHistoryItem,
  options?: { sessionId?: string; summaryText?: string; queueNextOpenNotice?: boolean }
): AutoBackupConfig {
  const deduped = cfg.history.filter((h) => h.dateISO !== entry.dateISO);
  const summaryText = options?.summaryText || entry.summaryText || 'Full study vault snapshot saved';
  const enrichedEntry: AutoBackupHistoryItem = {
    ...entry,
    summaryText,
  };
  const nextPendingNotice: PendingAutoBackupNotice | null =
    options?.queueNextOpenNotice === false
      ? cfg.pendingNotice || null
      : {
          dateISO: entry.dateISO,
          savedAt: entry.savedAt,
          filename: entry.filename,
          location: entry.location,
          summaryText,
          sessionId: options?.sessionId || getOrCreateAppSessionId(),
        };

  return {
    ...cfg,
    lastBackupDateISO: entry.dateISO,
    lastBackupAt: entry.savedAt,
    history: [enrichedEntry, ...deduped].slice(0, 7),
    pendingNotice: nextPendingNotice,
  };
}

/**
 * Returns true when an automatic backup completed in a previous app session
 * and has not yet been acknowledged/dismissed by the user on the next open.
 */
export function shouldShowAutoBackupNoticeOnOpen(
  cfg: AutoBackupConfig,
  currentSessionId: string
): boolean {
  const notice = cfg.pendingNotice;
  if (!notice || !notice.savedAt) return false;
  if (notice.savedAt <= (cfg.acknowledgedBackupAt || 0)) return false;
  if (notice.sessionId && currentSessionId && notice.sessionId === currentSessionId) {
    return false;
  }
  return true;
}

export function acknowledgeAutoBackupNotice(cfg: AutoBackupConfig): AutoBackupConfig {
  const ackAt = Math.max(
    cfg.acknowledgedBackupAt || 0,
    cfg.pendingNotice?.savedAt || cfg.lastBackupAt || Date.now()
  );
  return {
    ...cfg,
    pendingNotice: null,
    acknowledgedBackupAt: ackAt,
  };
}

export function readAutoBackupConfig(): AutoBackupConfig {
  try {
    const raw = window.localStorage.getItem(AUTO_BACKUP_STORAGE_KEY);
    if (!raw) return DEFAULT_AUTO_BACKUP_CONFIG;
    const parsed = JSON.parse(raw) as Partial<AutoBackupConfig>;
    const rawNotice = parsed.pendingNotice;
    const pendingNotice: PendingAutoBackupNotice | null =
      rawNotice &&
      typeof rawNotice === 'object' &&
      typeof rawNotice.savedAt === 'number' &&
      typeof rawNotice.filename === 'string'
        ? {
            dateISO: typeof rawNotice.dateISO === 'string' ? rawNotice.dateISO : '',
            savedAt: rawNotice.savedAt,
            filename: rawNotice.filename,
            location: rawNotice.location === 'android-documents' ? 'android-documents' : 'local-vault',
            summaryText: typeof rawNotice.summaryText === 'string' ? rawNotice.summaryText : '',
            sessionId: typeof rawNotice.sessionId === 'string' ? rawNotice.sessionId : '',
          }
        : null;
    return {
      enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : true,
      lastBackupDateISO: typeof parsed.lastBackupDateISO === 'string' ? parsed.lastBackupDateISO : '',
      lastBackupAt: typeof parsed.lastBackupAt === 'number' ? parsed.lastBackupAt : 0,
      history: Array.isArray(parsed.history) ? parsed.history.slice(0, 7) : [],
      pendingNotice,
      acknowledgedBackupAt: typeof parsed.acknowledgedBackupAt === 'number' ? parsed.acknowledgedBackupAt : 0,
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
