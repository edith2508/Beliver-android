import type {
  CanvasMaterialLink,
  CanvasTab,
  CanvasTabKind,
  CanvasTabViewState,
  CanvasWorkspaceState,
  FlashcardDeck,
  McqDeck,
  StudyNote,
  StudyResource,
} from '../types/study';
import { closeTabInFluidWorkspace } from './canvasFluidEngine';
import { extractYouTubeVideoId, parseStudyUrl, sanitizeExternalUrl } from './urlHelpers';

const MAX_WEB_HISTORY_ENTRIES = 30;

const KNOWN_IFRAME_BLOCKED_HOSTS = [
  'google.com',
  'accounts.google.com',
  'mail.google.com',
  'calendar.google.com',
  'github.com',
  'gitlab.com',
  'notion.so',
  'notion.site',
  'chatgpt.com',
  'claude.ai',
  'perplexity.ai',
  'x.com',
  'twitter.com',
  'linkedin.com',
  'medium.com',
  'coursera.org',
  'udemy.com',
  'edx.org',
  'khanacademy.org',
  'reddit.com',
  'stackoverflow.com',
  'quora.com',
  'instagram.com',
  'facebook.com',
];

export function isKnownIframeBlockedHost(rawUrl: string): boolean {
  const safe = sanitizeExternalUrl(rawUrl);
  if (!safe) return false;
  try {
    const parsedUrl = new URL(safe);
    const host = parsedUrl.hostname.toLowerCase().replace(/^www\./, '');
    // Google Drive & Docs preview URLs ARE embeddable
    if (host === 'drive.google.com' || host === 'docs.google.com') {
      // Only Google Drive My Drive root / login pages block iframes; /file/d/, /folders/, /document/d/ etc. are converted to /preview
      if (host === 'drive.google.com' && /^\/drive\/(my-drive|home|recent|shared-with-me|starred)/i.test(parsedUrl.pathname)) {
        return true;
      }
      return false;
    }
    if (host === 'youtube.com' || host === 'youtu.be' || host === 'youtube-nocookie.com') {
      return false;
    }
    return KNOWN_IFRAME_BLOCKED_HOSTS.some((blocked) => host === blocked || host.endsWith(`.${blocked}`));
  } catch {
    return false;
  }
}

export function normalizeResourceUrlKey(rawUrl?: string | null): string | null {
  if (!rawUrl) return null;
  const safe = sanitizeExternalUrl(rawUrl);
  if (!safe) return null;

  const ytId = extractYouTubeVideoId(safe);
  if (ytId) return `yt:${ytId}`;

  const parsed = parseStudyUrl(safe);
  if (parsed?.kind === 'drive') {
    const fileMatch = safe.match(/drive\.google\.com\/file\/d\/([^/?#]+)/i);
    if (fileMatch?.[1]) return `drive-file:${fileMatch[1]}`;
    const docsMatch = safe.match(/docs\.google\.com\/(document|spreadsheets|presentation|forms)\/d\/([^/?#]+)/i);
    if (docsMatch?.[1] && docsMatch?.[2]) return `gdocs-${docsMatch[1].toLowerCase()}:${docsMatch[2]}`;
    const folderMatch = safe.match(/drive\.google\.com\/drive\/(?:u\/\d+\/)?folders\/([^/?#]+)/i);
    if (folderMatch?.[1]) return `drive-folder:${folderMatch[1]}`;
  }

  try {
    const url = new URL(safe);
    const host = url.hostname.toLowerCase().replace(/^www\./, '');
    const path = url.pathname.replace(/\/+$/, '') || '/';
    return `url:${host}${path}${url.search}`;
  } catch {
    return `url:${safe}`;
  }
}

export function resolveUnifiedResourceKey(input: {
  id?: string;
  kind?: string;
  url?: string;
  linkedEntityId?: string;
}): string {
  const urlKey = normalizeResourceUrlKey(input.url);
  if (urlKey) return urlKey;
  if (input.linkedEntityId) return `entity:${input.linkedEntityId}`;
  if (input.id) return `id:${input.id}`;
  return 'unknown';
}

export function findExistingResourceMatch(
  resources: StudyResource[],
  candidate: { url?: string; linkedEntityId?: string; title?: string }
): StudyResource | null {
  const activeResources = resources.filter((r) => !r.trashed);
  const candidateUrlKey = normalizeResourceUrlKey(candidate.url);
  if (candidateUrlKey) {
    const matchByUrl = activeResources.find((r) => normalizeResourceUrlKey(r.url) === candidateUrlKey);
    if (matchByUrl) return matchByUrl;
  }
  if (candidate.linkedEntityId) {
    const matchByEntity = activeResources.find((r) => r.linkedEntityId === candidate.linkedEntityId);
    if (matchByEntity) return matchByEntity;
  }
  return null;
}

export interface RelatedResourceRef {
  id: string;
  kind: 'resource' | 'note' | 'flashcard' | 'mcq';
  title: string;
  subtitle: string;
  reason: 'linked' | 'topic' | 'citation';
  pageOrSec?: number;
}

export interface CrossResourceGraph {
  byId: Map<string, RelatedResourceRef[]>;
}

export function buildCrossResourceRelationships(params: {
  resources: StudyResource[];
  notes: StudyNote[];
  flashcards: FlashcardDeck[];
  mcqs: McqDeck[];
  materialLinks?: CanvasMaterialLink[];
}): CrossResourceGraph {
  const { resources, notes, flashcards, mcqs, materialLinks = [] } = params;
  const byId = new Map<string, RelatedResourceRef[]>();

  const addRel = (ownerId: string, ref: RelatedResourceRef) => {
    if (!ownerId || ownerId === ref.id) return;
    const list = byId.get(ownerId) || [];
    if (list.some((item) => item.id === ref.id && item.kind === ref.kind)) return;
    list.push(ref);
    byId.set(ownerId, list);
  };

  const activeResources = resources.filter((r) => !r.trashed);
  const activeFlashcards = flashcards.filter((f) => !f.trashed);
  const activeMcqs = mcqs.filter((m) => !m.trashed);

  const resMap = new Map(activeResources.map((r) => [r.id, r]));
  const noteMap = new Map(notes.filter((n) => !n.trashed).map((n) => [n.id, n]));
  const fcMap = new Map(activeFlashcards.map((f) => [f.id, f]));
  const mcqMap = new Map(activeMcqs.map((m) => [m.id, m]));

  // 1. Explicit Material Links (bidirectional)
  for (const link of materialLinks) {
    const srcRes = resMap.get(link.sourceEntityId);
    const srcNote = noteMap.get(link.sourceEntityId);
    const tgtRes = resMap.get(link.targetEntityId);
    const tgtNote = noteMap.get(link.targetEntityId);

    if (tgtRes) {
      addRel(link.sourceEntityId, {
        id: tgtRes.id,
        kind: 'resource',
        title: tgtRes.title,
        subtitle: tgtRes.kind.toUpperCase(),
        reason: 'linked',
        pageOrSec: link.targetPageOrSec,
      });
    } else if (tgtNote) {
      addRel(link.sourceEntityId, {
        id: tgtNote.id,
        kind: 'note',
        title: tgtNote.title || 'Untitled Note',
        subtitle: 'Linked Note',
        reason: 'linked',
        pageOrSec: link.targetPageOrSec,
      });
    }

    if (srcRes) {
      addRel(link.targetEntityId, {
        id: srcRes.id,
        kind: 'resource',
        title: srcRes.title,
        subtitle: srcRes.kind.toUpperCase(),
        reason: 'linked',
        pageOrSec: link.sourcePageOrSec,
      });
    } else if (srcNote) {
      addRel(link.targetEntityId, {
        id: srcNote.id,
        kind: 'note',
        title: srcNote.title || 'Untitled Note',
        subtitle: 'Linked Note',
        reason: 'linked',
        pageOrSec: link.sourcePageOrSec,
      });
    }
  }

  // 2. Note Sources -> Bidirectional Citation Links
  for (const note of notes) {
    if (note.trashed || !note.sources?.length) continue;
    for (const src of note.sources) {
      const targetRes =
        (src.entityId ? resMap.get(src.entityId) : undefined) ||
        (src.url ? activeResources.find((r) => normalizeResourceUrlKey(r.url) === normalizeResourceUrlKey(src.url)) : undefined);
      if (targetRes) {
        addRel(note.id, {
          id: targetRes.id,
          kind: 'resource',
          title: targetRes.title,
          subtitle: src.pageOrSec ? `${targetRes.kind.toUpperCase()} · ${src.pageOrSec}` : targetRes.kind.toUpperCase(),
          reason: 'citation',
          pageOrSec: src.pageOrSec,
        });
        addRel(targetRes.id, {
          id: note.id,
          kind: 'note',
          title: note.title || 'Untitled Note',
          subtitle: src.pageOrSec ? `Cited at ${src.pageOrSec}` : 'Cited in Note',
          reason: 'citation',
          pageOrSec: src.pageOrSec,
        });
      }
    }
  }

  // 3. Shared Topic cluster (connect PDF/Video/Note/Flashcard/MCQ within same topic)
  const topicBuckets = new Map<string, RelatedResourceRef[]>();
  for (const r of activeResources) {
    if (!r.topicId) continue;
    const arr = topicBuckets.get(r.topicId) || [];
    arr.push({
      id: r.linkedEntityId || r.id,
      kind: r.kind === 'flashcards' ? 'flashcard' : r.kind === 'mcqs' ? 'mcq' : 'resource',
      title: r.title,
      subtitle: r.kind.toUpperCase(),
      reason: 'topic',
    });
    topicBuckets.set(r.topicId, arr);
  }
  for (const n of notes) {
    if (n.trashed || !n.topicId) continue;
    const arr = topicBuckets.get(n.topicId) || [];
    arr.push({
      id: n.id,
      kind: 'note',
      title: n.title || 'Untitled Note',
      subtitle: 'Topic Note',
      reason: 'topic',
    });
    topicBuckets.set(n.topicId, arr);
  }
  for (const f of activeFlashcards) {
    if (!f.topicId) continue;
    const arr = topicBuckets.get(f.topicId) || [];
    if (!arr.some((x) => x.id === f.id)) {
      arr.push({
        id: f.id,
        kind: 'flashcard',
        title: f.title,
        subtitle: `${f.cards.length} Cards`,
        reason: 'topic',
      });
      topicBuckets.set(f.topicId, arr);
    }
  }
  for (const m of activeMcqs) {
    if (!m.topicId) continue;
    const arr = topicBuckets.get(m.topicId) || [];
    if (!arr.some((x) => x.id === m.id)) {
      arr.push({
        id: m.id,
        kind: 'mcq',
        title: m.title,
        subtitle: `${m.questions.length} MCQs`,
        reason: 'topic',
      });
      topicBuckets.set(m.topicId, arr);
    }
  }

  for (const items of topicBuckets.values()) {
    for (const a of items) {
      for (const b of items) {
        if (a.id !== b.id) {
          addRel(a.id, b);
          const linkedRes = resMap.get(a.id) || activeResources.find((r) => r.linkedEntityId === a.id);
          if (linkedRes) addRel(linkedRes.id, b);
          if (fcMap.has(a.id) || mcqMap.has(a.id)) addRel(a.id, b);
        }
      }
    }
  }

  return { byId };
}

export interface WebHistorySnapshot {
  history: string[];
  index: number;
  currentUrl: string;
}

const BROWSER_HOME_URL = 'beliver://browser-home';

function sanitizeWebHistoryUrl(raw?: string): string {
  const trimmed = (raw || '').trim();
  if (trimmed === BROWSER_HOME_URL) return BROWSER_HOME_URL;
  return sanitizeExternalUrl(trimmed) || '';
}

export function initWebHistoryState(
  initialUrl?: string,
  viewState?: Partial<CanvasTabViewState>
): WebHistorySnapshot {
  const safeInit = initialUrl ? sanitizeWebHistoryUrl(initialUrl) : '';
  const stored = Array.isArray(viewState?.webHistory)
    ? viewState!.webHistory.filter((u): u is string => typeof u === 'string' && u.length > 0)
    : [];

  if (stored.length > 0) {
    const rawIdx = typeof viewState?.webHistoryIndex === 'number' ? viewState.webHistoryIndex : stored.length - 1;
    const clampedIdx = Math.max(0, Math.min(stored.length - 1, rawIdx));
    return {
      history: stored,
      index: clampedIdx,
      currentUrl: stored[clampedIdx] || safeInit,
    };
  }

  return {
    history: safeInit ? [safeInit] : [],
    index: safeInit ? 0 : -1,
    currentUrl: safeInit,
  };
}

export function pushWebHistoryEntry(
  snapshot: WebHistorySnapshot,
  nextRawUrl: string
): WebHistorySnapshot {
  const nextSafe = sanitizeWebHistoryUrl(nextRawUrl);
  if (!nextSafe) return snapshot;

  if (
    snapshot.currentUrl &&
    snapshot.currentUrl === nextSafe
  ) {
    return snapshot;
  }

  const head = snapshot.index >= 0 ? snapshot.history.slice(0, snapshot.index + 1) : [];
  const nextHistory = [...head, nextSafe];
  const trimmed =
    nextHistory.length > MAX_WEB_HISTORY_ENTRIES
      ? nextHistory.slice(nextHistory.length - MAX_WEB_HISTORY_ENTRIES)
      : nextHistory;
  const nextIndex = trimmed.length - 1;
  return {
    history: trimmed,
    index: nextIndex,
    currentUrl: trimmed[nextIndex],
  };
}

export function stepWebHistoryBack(snapshot: WebHistorySnapshot): WebHistorySnapshot {
  if (snapshot.index <= 0 || snapshot.history.length === 0) return snapshot;
  const nextIndex = snapshot.index - 1;
  return {
    history: snapshot.history,
    index: nextIndex,
    currentUrl: snapshot.history[nextIndex],
  };
}

export function stepWebHistoryForward(snapshot: WebHistorySnapshot): WebHistorySnapshot {
  if (snapshot.index < 0 || snapshot.index >= snapshot.history.length - 1) return snapshot;
  const nextIndex = snapshot.index + 1;
  return {
    history: snapshot.history,
    index: nextIndex,
    currentUrl: snapshot.history[nextIndex],
  };
}

export function canStepWebHistory(snapshot: WebHistorySnapshot): {
  canBack: boolean;
  canForward: boolean;
} {
  return {
    canBack: snapshot.index > 0,
    canForward: snapshot.index >= 0 && snapshot.index < snapshot.history.length - 1,
  };
}

export function cleanCanvasAfterResourceDelete(
  workspace: CanvasWorkspaceState,
  deletedResource: Pick<StudyResource, 'id' | 'linkedEntityId'>
): CanvasWorkspaceState {
  const targetEntityIds = new Set<string>([deletedResource.id]);
  if (deletedResource.linkedEntityId) targetEntityIds.add(deletedResource.linkedEntityId);

  const tabsToClose = workspace.tabs.filter((t) => targetEntityIds.has(t.entityId));
  let next = workspace;
  for (const tab of tabsToClose) {
    next = closeTabInFluidWorkspace(next, tab.id);
  }

  // Also strip deleted tabs from closedTabs history so user cannot reopen a deleted file
  const cleanedClosedTabs = (next.closedTabs || []).filter((t) => !targetEntityIds.has(t.entityId));
  const cleanedMaterialLinks = (next.materialLinks || []).filter(
    (lnk) => !targetEntityIds.has(lnk.sourceEntityId) && !targetEntityIds.has(lnk.targetEntityId)
  );

  if (
    tabsToClose.length === 0 &&
    cleanedClosedTabs.length === (next.closedTabs || []).length &&
    cleanedMaterialLinks.length === (next.materialLinks || []).length
  ) {
    return next;
  }

  return {
    ...next,
    closedTabs: cleanedClosedTabs,
    materialLinks: cleanedMaterialLinks,
  };
}

export function resolveCanvasTabKindForUrl(rawUrl: string): CanvasTabKind {
  const parsed = parseStudyUrl(rawUrl);
  if (parsed?.kind === 'youtube') return 'youtube';
  return 'web';
}

export function findDuplicateCanvasTab(
  tabs: CanvasTab[],
  candidate: { kind: CanvasTabKind; entityId: string; url?: string }
): CanvasTab | undefined {
  const candidateUrlKey = normalizeResourceUrlKey(candidate.url);
  return tabs.find((t) => {
    if (t.kind === candidate.kind && t.entityId === candidate.entityId) return true;
    if (candidateUrlKey && (t.kind === 'youtube' || t.kind === 'web')) {
      return normalizeResourceUrlKey(t.url) === candidateUrlKey;
    }
    return false;
  });
}
