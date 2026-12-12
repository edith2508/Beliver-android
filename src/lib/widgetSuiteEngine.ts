import type { Subject, SyllabusTopic } from '../types/study';
import type { HeatmapCell } from './dashboardHelpers';
import { diffDaysISO } from './scheduler';

export type WidgetId =
  | 'countdown'
  | 'overview'
  | 'checklist'
  | 'sticky_notes'
  | 'revision_queue'
  | 'focus_timer'
  | 'streak_pulse'
  | 'quick_capture';

export const DEFAULT_WIDGET_ORDER: WidgetId[] = [
  'countdown',
  'overview',
  'checklist',
  'revision_queue',
  'sticky_notes',
  'focus_timer',
  'streak_pulse',
  'quick_capture',
];

export const WIDGET_CATALOG: Array<{
  id: WidgetId;
  title: string;
  description: string;
  androidSynced?: boolean;
}> = [
  {
    id: 'countdown',
    title: 'Exam Countdown',
    description: 'Days left, completion progress ring, and required daily pace',
    androidSynced: true,
  },
  {
    id: 'overview',
    title: 'Quick Study Overview',
    description: 'Due revisions, pending study load, flashcards, and streak',
    androidSynced: true,
  },
  {
    id: 'checklist',
    title: "Today's Checklist",
    description: 'Interactive checklist of today’s revisions, topics, and quick tasks',
    androidSynced: true,
  },
  {
    id: 'revision_queue',
    title: 'Daily Revision Queue',
    description: 'Next spaced revisions with cycle tags, Done & Snooze +1d',
  },
  {
    id: 'sticky_notes',
    title: 'Sticky Notes',
    description: 'Color-coded pinned reminders, formulas, and exam mnemonics',
    androidSynced: true,
  },
  {
    id: 'focus_timer',
    title: 'Focus Mini-Timer',
    description: 'Built-in 15 / 25 / 50 min focus block with live minute logging',
  },
  {
    id: 'streak_pulse',
    title: 'Streak & 7-Day Pulse',
    description: 'Compact 7-day study bar chart and daily streak protection',
  },
  {
    id: 'quick_capture',
    title: 'Quick Capture',
    description: 'Instant 1-tap note or sticky capture without leaving Dashboard',
  },
];

export type StickyNoteColor = 'amber' | 'sky' | 'emerald' | 'rose' | 'violet';

export const STICKY_NOTE_COLORS: StickyNoteColor[] = ['amber', 'sky', 'emerald', 'rose', 'violet'];

export interface StickyNoteItem {
  id: string;
  text: string;
  color: StickyNoteColor;
  pinned: boolean;
  updatedAt: number;
}

export interface CustomChecklistItem {
  id: string;
  text: string;
  done: boolean;
  dateISO: string;
  createdAt: number;
}

export interface TodayChecklistEntry {
  id: string;
  kind: 'revision' | 'study' | 'custom';
  title: string;
  meta: string;
  done: boolean;
  overdue: boolean;
  topicId?: string;
  customId?: string;
}

export interface RevisionQueueEntry {
  topicId: string;
  chapter: string;
  subjectCode: string;
  cycleLabel: string;
  dueDateISO: string;
  status: 'overdue' | 'today' | 'upcoming';
  daysDelta: number;
}

export interface WidgetLayoutConfig {
  order: WidgetId[];
  hidden: WidgetId[];
}

export interface StreakPulseSummary {
  days: Array<{
    dateISO: string;
    label: string;
    minutes: number;
    pctOfMax: number;
    hasActivity: boolean;
  }>;
  totalMinutes7d: number;
  maxMinutes: number;
  currentStreak: number;
  isProtectedToday: boolean;
  minutesToProtect: number;
}

export interface AndroidScheduledTopicLite {
  chapter: string;
  subjectCode: string;
  completed: boolean;
  assignedDate: string;
  revisionDates: string[];
  revisionLevel: number;
}

export interface AndroidBackgroundBriefSnapshot {
  examTitle: string;
  examDateISO: string;
  countdownDays: number;
  completionPct: number;
  requiredDailyPace: number;
  dueRevisions: number;
  dueTopics: number;
  flashcardsDue: number;
  streakDays: number;
  focusMinutes: number;
  updatedDateISO: string;
  checklistLines: string[];
  revisionQueueLines: string[];
  pinnedStickyText: string;
  pinnedStickyColor: StickyNoteColor;
  scheduledTopics: AndroidScheduledTopicLite[];
}

const STICKY_NOTES_STORAGE_KEY = 'beliver_sticky_notes_v1';
const CHECKLIST_STORAGE_KEY = 'beliver_daily_checklist_v1';
const WIDGET_LAYOUT_STORAGE_KEY = 'beliver_widget_layout_v1';
const VALID_WIDGET_SET = new Set<WidgetId>(DEFAULT_WIDGET_ORDER);

// ─── Sticky Notes Pure Helpers ────────────────────────────────────────────────

export function sortStickyNotes(notes: StickyNoteItem[]): StickyNoteItem[] {
  return [...notes].sort(
    (a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt
  );
}

export function createStickyNote(
  text: string,
  color: StickyNoteColor = 'amber',
  now = Date.now()
): StickyNoteItem {
  return {
    id: `sticky-${now}-${Math.random().toString(36).slice(2, 7)}`,
    text: text.trim(),
    color: STICKY_NOTE_COLORS.includes(color) ? color : 'amber',
    pinned: false,
    updatedAt: now,
  };
}

export function updateStickyNoteText(
  notes: StickyNoteItem[],
  id: string,
  text: string,
  now = Date.now()
): StickyNoteItem[] {
  return sortStickyNotes(
    notes.map((n) => (n.id === id ? { ...n, text, updatedAt: now } : n))
  );
}

export function toggleStickyNotePin(
  notes: StickyNoteItem[],
  id: string,
  now = Date.now()
): StickyNoteItem[] {
  return sortStickyNotes(
    notes.map((n) => (n.id === id ? { ...n, pinned: !n.pinned, updatedAt: now } : n))
  );
}

export function cycleStickyNoteColor(
  notes: StickyNoteItem[],
  id: string,
  now = Date.now()
): StickyNoteItem[] {
  return notes.map((n) => {
    if (n.id !== id) return n;
    const idx = STICKY_NOTE_COLORS.indexOf(n.color);
    const nextColor = STICKY_NOTE_COLORS[(idx + 1) % STICKY_NOTE_COLORS.length];
    return { ...n, color: nextColor, updatedAt: now };
  });
}

export function deleteStickyNote(notes: StickyNoteItem[], id: string): StickyNoteItem[] {
  return notes.filter((n) => n.id !== id);
}

export function readStickyNotes(): StickyNoteItem[] {
  try {
    const raw = window.localStorage.getItem(STICKY_NOTES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const clean: StickyNoteItem[] = parsed
      .filter((x) => x && typeof x === 'object' && typeof x.id === 'string' && typeof x.text === 'string')
      .map((x) => ({
        id: String(x.id),
        text: String(x.text),
        color: STICKY_NOTE_COLORS.includes(x.color) ? (x.color as StickyNoteColor) : 'amber',
        pinned: Boolean(x.pinned),
        updatedAt: typeof x.updatedAt === 'number' ? x.updatedAt : Date.now(),
      }));
    return sortStickyNotes(clean);
  } catch {
    return [];
  }
}

export function writeStickyNotes(notes: StickyNoteItem[]): void {
  try {
    window.localStorage.setItem(STICKY_NOTES_STORAGE_KEY, JSON.stringify(sortStickyNotes(notes)));
  } catch {
    // ignore storage quota errors
  }
}

// ─── Custom Checklist Pure Helpers ────────────────────────────────────────────

export function createCustomChecklistItem(
  text: string,
  todayISO: string,
  now = Date.now()
): CustomChecklistItem {
  return {
    id: `chk-${now}-${Math.random().toString(36).slice(2, 7)}`,
    text: text.trim(),
    done: false,
    dateISO: todayISO,
    createdAt: now,
  };
}

export function toggleCustomChecklistItem(
  items: CustomChecklistItem[],
  id: string
): CustomChecklistItem[] {
  return items.map((item) => (item.id === id ? { ...item, done: !item.done } : item));
}

export function deleteCustomChecklistItem(
  items: CustomChecklistItem[],
  id: string
): CustomChecklistItem[] {
  return items.filter((item) => item.id !== id);
}

/**
 * Keeps today's items + uncompleted carry-over items from earlier days, pruning old completed items.
 */
export function pruneOldChecklistItems(
  items: CustomChecklistItem[],
  todayISO: string
): CustomChecklistItem[] {
  return items.filter((item) => item.dateISO >= todayISO || !item.done);
}

export function readCustomChecklistItems(todayISO: string): CustomChecklistItem[] {
  try {
    const raw = window.localStorage.getItem(CHECKLIST_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const clean: CustomChecklistItem[] = parsed
      .filter((x) => x && typeof x === 'object' && typeof x.id === 'string' && typeof x.text === 'string')
      .map((x) => ({
        id: String(x.id),
        text: String(x.text),
        done: Boolean(x.done),
        dateISO: typeof x.dateISO === 'string' ? x.dateISO : todayISO,
        createdAt: typeof x.createdAt === 'number' ? x.createdAt : Date.now(),
      }));
    return pruneOldChecklistItems(clean, todayISO);
  } catch {
    return [];
  }
}

export function writeCustomChecklistItems(items: CustomChecklistItem[]): void {
  try {
    window.localStorage.setItem(CHECKLIST_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // ignore storage quota errors
  }
}

export function buildTodayChecklistItems(
  topics: SyllabusTopic[],
  subjects: Subject[],
  customItems: CustomChecklistItem[],
  todayISO: string
): {
  entries: TodayChecklistEntry[];
  total: number;
  completed: number;
  remaining: number;
} {
  const subMap = new Map(subjects.map((s) => [s.id, s.code || s.name]));
  const entries: TodayChecklistEntry[] = [];

  // 1. Revisions due or overdue today + revisions already logged today
  for (const t of topics) {
    if (!t.completed) continue;
    const subCode = subMap.get(t.subjectId) || 'SUB';
    const dueDates = (t.revisionDates || []).filter((d) => d <= todayISO).sort();
    const doneToday = (t.revisionHistory || []).some((h) => h.date === todayISO);

    if (dueDates.length > 0) {
      const earliest = dueDates[0];
      const overdue = earliest < todayISO;
      entries.push({
        id: `rev:${t.id}`,
        kind: 'revision',
        title: t.chapter,
        meta: `${subCode} · R${t.revisionLevel + 1}${overdue ? ` · Overdue (${earliest.slice(5)})` : ' · Due today'}`,
        done: false,
        overdue,
        topicId: t.id,
      });
    } else if (doneToday) {
      entries.push({
        id: `rev-done:${t.id}`,
        kind: 'revision',
        title: t.chapter,
        meta: `${subCode} · R${Math.max(1, t.revisionLevel)} · Revised today`,
        done: true,
        overdue: false,
        topicId: t.id,
      });
    }
  }

  // 2. Study topics scheduled for today (or overdue) + topics completed today
  for (const t of topics) {
    const subCode = subMap.get(t.subjectId) || 'SUB';
    if (!t.completed && t.assignedDate && t.assignedDate <= todayISO) {
      const overdue = t.assignedDate < todayISO;
      entries.push({
        id: `study:${t.id}`,
        kind: 'study',
        title: t.chapter,
        meta: `${subCode} · ${t.hours}h${overdue ? ` · Overdue (${t.assignedDate.slice(5)})` : ' · Study today'}`,
        done: false,
        overdue,
        topicId: t.id,
      });
    } else if (t.completed && t.completionDate === todayISO) {
      entries.push({
        id: `study-done:${t.id}`,
        kind: 'study',
        title: t.chapter,
        meta: `${subCode} · ${t.hours}h · Completed today`,
        done: true,
        overdue: false,
        topicId: t.id,
      });
    }
  }

  // 3. User custom daily tasks
  for (const c of pruneOldChecklistItems(customItems, todayISO)) {
    entries.push({
      id: `custom:${c.id}`,
      kind: 'custom',
      title: c.text,
      meta: c.dateISO < todayISO ? `Carry-over (${c.dateISO.slice(5)})` : 'Quick task',
      done: c.done,
      overdue: !c.done && c.dateISO < todayISO,
      customId: c.id,
    });
  }

  // Sort: incomplete overdue -> incomplete today -> completed
  entries.sort((a, b) => {
    if (a.done !== b.done) return a.done ? 1 : -1;
    if (a.overdue !== b.overdue) return a.overdue ? -1 : 1;
    const rank = { revision: 0, study: 1, custom: 2 };
    return rank[a.kind] - rank[b.kind];
  });

  const total = entries.length;
  const completed = entries.filter((e) => e.done).length;
  return { entries, total, completed, remaining: total - completed };
}

// ─── Daily Revision Queue ─────────────────────────────────────────────────────

export function buildDailyRevisionQueue(
  topics: SyllabusTopic[],
  subjects: Subject[],
  todayISO: string,
  limit = 5
): RevisionQueueEntry[] {
  const subMap = new Map(subjects.map((s) => [s.id, s.code || s.name]));
  const items: RevisionQueueEntry[] = [];

  for (const t of topics) {
    if (!t.completed || !t.revisionDates || t.revisionDates.length === 0) continue;
    const sortedDates = [...t.revisionDates].sort();
    const nextDate = sortedDates[0];
    if (!nextDate) continue;
    const daysDelta = diffDaysISO(todayISO, nextDate);
    const status: RevisionQueueEntry['status'] =
      daysDelta < 0 ? 'overdue' : daysDelta === 0 ? 'today' : 'upcoming';

    items.push({
      topicId: t.id,
      chapter: t.chapter,
      subjectCode: subMap.get(t.subjectId) || 'SUB',
      cycleLabel: `R${t.revisionLevel + 1}`,
      dueDateISO: nextDate,
      status,
      daysDelta,
    });
  }

  items.sort((a, b) => a.dueDateISO.localeCompare(b.dueDateISO) || a.chapter.localeCompare(b.chapter));
  return items.slice(0, Math.max(1, limit));
}

// ─── Streak & 7-Day Pulse ─────────────────────────────────────────────────────

export function computeStreakPulseSummary(
  heatmapCells: HeatmapCell[],
  currentStreak: number,
  todayFocusMinutes: number,
  targetDailyMinutes = 15
): StreakPulseSummary {
  const last7 = heatmapCells.slice(-7);
  const maxMinutes = Math.max(
    targetDailyMinutes,
    ...last7.map((c) => c.focusMinutes),
    todayFocusMinutes
  );

  const days = last7.map((c, idx) => {
    const isLast = idx === last7.length - 1;
    const mins = isLast ? Math.max(c.focusMinutes, todayFocusMinutes) : c.focusMinutes;
    return {
      dateISO: c.dateISO,
      label: c.label,
      minutes: mins,
      pctOfMax: maxMinutes > 0 ? Math.min(100, Math.round((mins / maxMinutes) * 100)) : 0,
      hasActivity: mins > 0 || c.completedTopics > 0 || c.revisionsDone > 0 || c.checkins > 0,
    };
  });

  const totalMinutes7d = days.reduce((sum, d) => sum + d.minutes, 0);
  const todayCell = days[days.length - 1];
  const isProtectedToday = Boolean(todayCell && (todayCell.minutes >= targetDailyMinutes || todayCell.hasActivity));
  const minutesToProtect = isProtectedToday
    ? 0
    : Math.max(1, targetDailyMinutes - (todayCell?.minutes || 0));

  return {
    days,
    totalMinutes7d,
    maxMinutes,
    currentStreak,
    isProtectedToday,
    minutesToProtect,
  };
}

// ─── Widget Layout Preferences ────────────────────────────────────────────────

export function sanitizeWidgetLayoutConfig(raw?: Partial<WidgetLayoutConfig> | null): WidgetLayoutConfig {
  const rawOrder = Array.isArray(raw?.order) ? raw!.order.filter((id): id is WidgetId => VALID_WIDGET_SET.has(id as WidgetId)) : [];
  const seen = new Set<WidgetId>(rawOrder);
  const fullOrder: WidgetId[] = [...rawOrder];
  for (const id of DEFAULT_WIDGET_ORDER) {
    if (!seen.has(id)) {
      fullOrder.push(id);
      seen.add(id);
    }
  }
  const hidden = Array.isArray(raw?.hidden)
    ? Array.from(new Set(raw!.hidden.filter((id): id is WidgetId => VALID_WIDGET_SET.has(id as WidgetId))))
    : [];
  return { order: fullOrder, hidden };
}

export function toggleWidgetVisibility(cfg: WidgetLayoutConfig, id: WidgetId): WidgetLayoutConfig {
  const isHidden = cfg.hidden.includes(id);
  return {
    ...cfg,
    hidden: isHidden ? cfg.hidden.filter((x) => x !== id) : [...cfg.hidden, id],
  };
}

export function moveWidgetInOrder(
  cfg: WidgetLayoutConfig,
  id: WidgetId,
  direction: 'up' | 'down'
): WidgetLayoutConfig {
  const idx = cfg.order.indexOf(id);
  if (idx < 0) return cfg;
  const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
  if (targetIdx < 0 || targetIdx >= cfg.order.length) return cfg;
  const next = [...cfg.order];
  const [moved] = next.splice(idx, 1);
  next.splice(targetIdx, 0, moved);
  return { ...cfg, order: next };
}

export function readWidgetLayoutConfig(): WidgetLayoutConfig {
  try {
    const raw = window.localStorage.getItem(WIDGET_LAYOUT_STORAGE_KEY);
    if (!raw) return sanitizeWidgetLayoutConfig(null);
    return sanitizeWidgetLayoutConfig(JSON.parse(raw) as Partial<WidgetLayoutConfig>);
  } catch {
    return sanitizeWidgetLayoutConfig(null);
  }
}

export function writeWidgetLayoutConfig(cfg: WidgetLayoutConfig): void {
  try {
    window.localStorage.setItem(WIDGET_LAYOUT_STORAGE_KEY, JSON.stringify(sanitizeWidgetLayoutConfig(cfg)));
  } catch {
    // ignore
  }
}

// ─── Native Android Multi-Day Background Brief & Multi-Widget Snapshot ────────

export function buildAndroidBackgroundBriefSnapshot(input: {
  examTitle: string;
  examDateISO: string;
  countdownDays: number | null;
  completionPct: number;
  requiredDailyPace: number;
  topics: SyllabusTopic[];
  subjects: Subject[];
  flashcardsDue: number;
  streakDays: number;
  focusMinutes: number;
  todayISO: string;
  stickyNotes: StickyNoteItem[];
  customChecklist: CustomChecklistItem[];
}): AndroidBackgroundBriefSnapshot {
  const subMap = new Map(input.subjects.map((s) => [s.id, s.code || s.name]));
  const checklist = buildTodayChecklistItems(
    input.topics,
    input.subjects,
    input.customChecklist,
    input.todayISO
  );

  const dueRevisions = input.topics.filter(
    (t) => t.completed && (t.revisionDates || []).some((d) => d <= input.todayISO)
  ).length;
  const dueTopics = input.topics.filter(
    (t) => !t.completed && Boolean(t.assignedDate) && t.assignedDate <= input.todayISO
  ).length;

  const checklistLines = checklist.entries
    .slice(0, 5)
    .map((e) => `${e.done ? '✓' : '☐'} ${e.title} (${e.meta})`);

  const revisionQueue = buildDailyRevisionQueue(input.topics, input.subjects, input.todayISO, 4);
  const revisionQueueLines = revisionQueue.map((item) => {
    const tag =
      item.status === 'overdue'
        ? `Overdue ${Math.abs(item.daysDelta)}d`
        : item.status === 'today'
          ? 'Due today'
          : `In ${item.daysDelta}d`;
    return `${item.cycleLabel} · ${item.subjectCode} · ${item.chapter} (${tag})`;
  });

  const sortedStickies = sortStickyNotes(input.stickyNotes);
  const topSticky = sortedStickies[0];

  // Compact list of active topics so native Android BroadcastReceiver can recompute
  // fresh due/overdue counts on future mornings even when the app hasn't been opened for days.
  const scheduledTopics: AndroidScheduledTopicLite[] = input.topics
    .filter((t) => (t.completed && (t.revisionDates || []).length > 0) || (!t.completed && Boolean(t.assignedDate)))
    .slice(0, 60)
    .map((t) => ({
      chapter: t.chapter.slice(0, 48),
      subjectCode: (subMap.get(t.subjectId) || 'SUB').slice(0, 10),
      completed: t.completed,
      assignedDate: t.assignedDate || '',
      revisionDates: (t.revisionDates || []).slice(0, 6),
      revisionLevel: t.revisionLevel || 0,
    }));

  return {
    examTitle: input.examTitle || 'BELIVER Study Brief',
    examDateISO: input.examDateISO || '',
    countdownDays: input.countdownDays ?? -1,
    completionPct: Math.max(0, Math.min(100, Math.round(input.completionPct || 0))),
    requiredDailyPace: Number((input.requiredDailyPace || 0).toFixed(1)),
    dueRevisions,
    dueTopics,
    flashcardsDue: Math.max(0, input.flashcardsDue || 0),
    streakDays: Math.max(0, input.streakDays || 0),
    focusMinutes: Math.max(0, input.focusMinutes || 0),
    updatedDateISO: input.todayISO,
    checklistLines,
    revisionQueueLines,
    pinnedStickyText: topSticky ? topSticky.text.slice(0, 220) : '',
    pinnedStickyColor: topSticky ? topSticky.color : 'amber',
    scheduledTopics,
  };
}
