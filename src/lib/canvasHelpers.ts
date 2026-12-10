import { extractYouTubeVideoId } from './urlHelpers';
import { completeTopicStudy } from './scheduler';
import { resolveResourceToCanvasTarget } from './studyStudioEngine';
import type {
  CanvasTab,
  FlashcardDeck,
  McqDeck,
  PlannerOperation,
  RevisionScheduleConfig,
  StudyNote,
  StudyResource,
  Subject,
  SyllabusTopic,
} from '../types/study';

export type LaunchpadCategory =
  | 'all'
  | 'youtube'
  | 'notes'
  | 'docs'
  | 'a4'
  | 'flashcards'
  | 'mcqs'
  | 'tools'
  | 'links';

export interface LaunchpadCatalogItem {
  id: string;
  tabKind: CanvasTab['kind'];
  category: Exclude<LaunchpadCategory, 'all'>;
  entityId: string;
  title: string;
  subtitle: string;
  subjectId: string;
  subjectCode: string;
  topicId: string;
  topicName: string;
  url?: string;
  pinned: boolean;
  updatedAt: number;
}

export function formatTimestampMMSS(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(Number.isFinite(totalSeconds) ? totalSeconds : 0));
  const hrs = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = clamped % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function parseTimestampInput(raw: string): number {
  const clean = (raw || '').trim();
  if (!clean) return 0;
  if (clean.includes(':')) {
    const parts = clean.split(':').map((p) => Number(p.trim()));
    if (parts.some((n) => Number.isNaN(n) || n < 0)) return 0;
    if (parts.length === 2) return Math.floor(parts[0] * 60 + parts[1]);
    if (parts.length === 3) return Math.floor(parts[0] * 3600 + parts[1] * 60 + parts[2]);
    return 0;
  }
  const n = Number(clean);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

export function resolveVideoProgressKey(tab: Pick<CanvasTab, 'id' | 'url'>): string {
  if (tab.url) {
    const ytId = extractYouTubeVideoId(tab.url);
    if (ytId) return `yt:${ytId}`;
  }
  return `tab:${tab.id}`;
}

export function normalizeLoopBounds(
  aSec: number | null,
  bSec: number | null,
  durationSec?: number
): { a: number; b: number } | null {
  if (aSec === null || bSec === null) return null;
  const maxDur = durationSec && durationSec > 0 ? durationSec : Number.POSITIVE_INFINITY;
  const a = Math.max(0, Math.min(aSec, maxDur));
  const b = Math.max(0, Math.min(bSec, maxDur));
  if (Math.abs(b - a) < 1) return null;
  return a < b ? { a: Math.floor(a), b: Math.floor(b) } : { a: Math.floor(b), b: Math.floor(a) };
}

export function sortCanvasTabsWithPins(tabs: CanvasTab[]): CanvasTab[] {
  const pinned = tabs.filter((t) => Boolean(t.pinned));
  const regular = tabs.filter((t) => !t.pinned);
  return [...pinned, ...regular];
}

export interface ExtractedNoteTimestamp {
  seconds: number;
  label: string;
  tabId?: string;
  url?: string;
}

export function extractTimestampsFromHtml(html: string): ExtractedNoteTimestamp[] {
  if (!html) return [];
  const results: ExtractedNoteTimestamp[] = [];
  const seen = new Set<string>();

  // Match explicit data-yt-seek attributes first
  const buttonRegex = /<button\b([^>]*)>([\s\S]*?)<\/button>/gi;
  let match: RegExpExecArray | null = buttonRegex.exec(html);
  while (match) {
    const attrs = match[1] || '';
    const inner = (match[2] || '').replace(/<[^>]+>/g, '').trim();
    const seekMatch = attrs.match(/data-yt-seek=["'](\d+)["']/i);
    if (seekMatch) {
      const seconds = Number(seekMatch[1]);
      const tabMatch = attrs.match(/data-yt-tab-id=["']([^"']+)["']/i);
      const urlMatch = attrs.match(/data-yt-url=["']([^"']+)["']/i);
      const key = `${seconds}:${tabMatch?.[1] || ''}`;
      if (!seen.has(key)) {
        seen.add(key);
        results.push({
          seconds,
          label: inner || `[${formatTimestampMMSS(seconds)}]`,
          tabId: tabMatch?.[1],
          url: urlMatch?.[1],
        });
      }
    }
    match = buttonRegex.exec(html);
  }

  return results;
}

export function buildLaunchpadCatalog(params: {
  notes: StudyNote[];
  resources: StudyResource[];
  flashcards: FlashcardDeck[];
  mcqs: McqDeck[];
  topics: SyllabusTopic[];
  subjects: Subject[];
  filterSubjectId?: string;
  filterTopicId?: string;
  filterCategory?: LaunchpadCategory;
  query?: string;
}): LaunchpadCatalogItem[] {
  const {
    notes,
    resources,
    flashcards,
    mcqs,
    topics,
    subjects,
    filterSubjectId = 'all',
    filterTopicId = '',
    filterCategory = 'all',
    query = '',
  } = params;

  const subjectMap = new Map(subjects.map((s) => [s.id, s]));
  const topicMap = new Map(topics.map((t) => [t.id, t]));
  const items: LaunchpadCatalogItem[] = [];

  for (const n of notes) {
    if (n.trashed || n.archived) continue;
    const sub = subjectMap.get(n.subjectId);
    const top = topicMap.get(n.topicId);
    const displayNoteTitle = n.title.trim() || 'Untitled Note';
    items.push({
      id: `note:${n.id}`,
      tabKind: 'note',
      category: 'notes',
      entityId: n.id,
      title: displayNoteTitle,
      subtitle: `${(n.plainText || '').slice(0, 72) || 'Rich study note'}`,
      subjectId: n.subjectId,
      subjectCode: sub?.code || 'GEN',
      topicId: n.topicId,
      topicName: top?.chapter || '',
      pinned: Boolean(n.pinned || n.starred),
      updatedAt: n.updatedAt,
    });
    items.push({
      id: `a4:${n.id}`,
      tabKind: 'a4',
      category: 'a4',
      entityId: n.id,
      title: `${displayNoteTitle} — A4 Sheet`,
      subtitle: 'Linked A4 handwritten & diagram canvas',
      subjectId: n.subjectId,
      subjectCode: sub?.code || 'GEN',
      topicId: n.topicId,
      topicName: top?.chapter || '',
      pinned: false,
      updatedAt: n.updatedAt - 1,
    });
  }

  const linkedDeckIds = new Set(
    resources
      .filter((r) => !r.trashed)
      .map((r) => r.linkedEntityId)
      .filter((id): id is string => Boolean(id))
  );

  for (const r of resources) {
    if (r.trashed) continue;
    const sub = subjectMap.get(r.subjectId);
    const top = topicMap.get(r.topicId);
    const target = resolveResourceToCanvasTarget(r);
    const category: Exclude<LaunchpadCategory, 'all'> =
      r.kind === 'youtube'
        ? 'youtube'
        : r.kind === 'drive' || r.kind === 'web'
          ? 'links'
          : r.kind === 'flashcards'
            ? 'flashcards'
            : r.kind === 'mcqs'
              ? 'mcqs'
              : r.kind === 'quiz' || r.kind === 'mindmap' || r.kind === 'slides' || r.kind === 'cheatsheet'
                ? 'tools'
                : 'docs';

    items.push({
      id: `res:${r.id}`,
      tabKind: target.kind,
      category,
      entityId: target.entityId,
      title: r.title,
      subtitle: r.url || `${r.kind.toUpperCase()} resource`,
      subjectId: r.subjectId,
      subjectCode: sub?.code || 'GEN',
      topicId: r.topicId,
      topicName: top?.chapter || '',
      url: target.url,
      pinned: Boolean(r.pinned),
      updatedAt: r.updatedAt,
    });
  }

  for (const fc of flashcards) {
    if (fc.trashed || linkedDeckIds.has(fc.id)) continue;
    const sub = subjectMap.get(fc.subjectId);
    const top = topicMap.get(fc.topicId);
    items.push({
      id: `fc:${fc.id}`,
      tabKind: 'flashcard',
      category: 'flashcards',
      entityId: fc.id,
      title: fc.title,
      subtitle: `${fc.cards.length} active recall flashcards`,
      subjectId: fc.subjectId,
      subjectCode: sub?.code || 'GEN',
      topicId: fc.topicId,
      topicName: top?.chapter || '',
      pinned: false,
      updatedAt: fc.updatedAt,
    });
  }

  for (const mq of mcqs) {
    if (mq.trashed || linkedDeckIds.has(mq.id)) continue;
    const sub = subjectMap.get(mq.subjectId);
    const top = topicMap.get(mq.topicId);
    items.push({
      id: `mcq:${mq.id}`,
      tabKind: 'mcq',
      category: 'mcqs',
      entityId: mq.id,
      title: mq.title,
      subtitle: `${mq.questions.length} MCQ & caselet questions`,
      subjectId: mq.subjectId,
      subjectCode: sub?.code || 'GEN',
      topicId: mq.topicId,
      topicName: top?.chapter || '',
      pinned: false,
      updatedAt: mq.updatedAt,
    });
  }

  const q = query.trim().toLowerCase();
  return items
    .filter((item) => {
      if (filterCategory !== 'all' && item.category !== filterCategory) return false;
      if (filterSubjectId !== 'all' && item.subjectId !== filterSubjectId) return false;
      if (filterTopicId && item.topicId !== filterTopicId) return false;
      if (q) {
        const hay = `${item.title} ${item.subtitle} ${item.subjectCode} ${item.topicName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt);
}

export function applyPlannerOperationsPure(
  topics: SyllabusTopic[],
  operations: PlannerOperation[],
  scheduleConfig: RevisionScheduleConfig,
  todayISO: string
): SyllabusTopic[] {
  if (!Array.isArray(operations) || operations.length === 0) return topics;
  const opByTopicId = new Map<string, PlannerOperation[]>();
  for (const op of operations) {
    if (!op.topicId) continue;
    const list = opByTopicId.get(op.topicId) || [];
    list.push(op);
    opByTopicId.set(op.topicId, list);
  }

  let updated = [...topics];
  for (let i = 0; i < updated.length; i += 1) {
    let t = updated[i];
    const ops = opByTopicId.get(t.id);
    if (!ops || ops.length === 0) continue;

    for (const op of ops) {
      if (op.action === 'assign_date' && op.targetDate && /^\d{4}-\d{2}-\d{2}$/.test(op.targetDate)) {
        t = { ...t, assignedDate: op.targetDate };
      } else if (op.action === 'clear_date') {
        t = { ...t, assignedDate: '' };
      } else if (op.action === 'update_hours' && typeof op.hours === 'number' && op.hours > 0) {
        t = { ...t, hours: Math.min(40, Math.max(0.5, Number(op.hours))) };
      } else if (op.action === 'prioritize') {
        t = { ...t, weightage: 'A' };
      } else if (op.action === 'mark_complete' && !t.completed) {
        t = completeTopicStudy(t, todayISO, updated, scheduleConfig);
      }
    }
    updated[i] = t;
  }

  return updated;
}

export const YOUTUBE_QUALITY_STORAGE_KEY = 'beliver_yt_preferred_quality';

export const YOUTUBE_QUALITY_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'auto', label: 'Auto' },
  { value: 'hd2160', label: '2160p 4K' },
  { value: 'hd1440', label: '1440p HD' },
  { value: 'hd1080', label: '1080p HD' },
  { value: 'hd720', label: '720p HD' },
  { value: 'large', label: '480p' },
  { value: 'medium', label: '360p' },
  { value: 'small', label: '240p' },
  { value: 'tiny', label: '144p' },
];

export function loadPreferredYouTubeQuality(): string {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return 'auto';
    const raw = window.localStorage.getItem(YOUTUBE_QUALITY_STORAGE_KEY);
    if (raw && YOUTUBE_QUALITY_OPTIONS.some((q) => q.value === raw)) return raw;
  } catch {
    // ignore storage errors
  }
  return 'auto';
}

export function savePreferredYouTubeQuality(quality: string): string {
  const valid = YOUTUBE_QUALITY_OPTIONS.some((q) => q.value === quality) ? quality : 'auto';
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(YOUTUBE_QUALITY_STORAGE_KEY, valid);
    }
  } catch {
    // ignore storage errors
  }
  return valid;
}

