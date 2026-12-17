import type {
  CanvasMaterialLink,
  CanvasWorkspaceState,
  DocAnnotationKind,
  StudyNote,
  StudyResource,
} from '../types/study';
import { normalizeResourceUrlKey } from './resourceEngine';

export type UnifiedAnnotationSourceKind =
  | 'pdf'
  | 'doc'
  | 'image'
  | 'drive'
  | 'youtube'
  | 'web'
  | 'note';

export type UnifiedAnnotationKind = DocAnnotationKind | 'bookmark' | 'citation' | 'link';

export interface UnifiedAnnotation {
  id: string;
  sourceKind: UnifiedAnnotationSourceKind;
  sourceResourceId?: string;
  sourceUrl?: string;
  sourceTitle: string;
  pageNumber?: number;
  timestampSec?: number;
  annotationKind: UnifiedAnnotationKind;
  xPct?: number;
  yPct?: number;
  wPct?: number;
  hPct?: number;
  pointsPct?: Array<{ x: number; y: number }>;
  color?: string;
  excerptText?: string;
  commentText?: string;
  relatedNoteId?: string;
  createdAt: number;
  updatedAt: number;
}

function mapResourceKindToSourceKind(kind: StudyResource['kind']): UnifiedAnnotationSourceKind {
  if (kind === 'pdf') return 'pdf';
  if (kind === 'image') return 'image';
  if (kind === 'drive') return 'drive';
  if (kind === 'youtube') return 'youtube';
  if (kind === 'web') return 'web';
  return 'doc';
}

export function collectUnifiedAnnotations(params: {
  resources: StudyResource[];
  notes: StudyNote[];
  canvasWorkspace?: Pick<CanvasWorkspaceState, 'tabs' | 'materialLinks'>;
}): UnifiedAnnotation[] {
  const { resources, notes, canvasWorkspace } = params;
  const activeResources = resources.filter((r) => !r.trashed);
  const items: UnifiedAnnotation[] = [];
  const resMap = new Map(activeResources.map((r) => [r.id, r]));

  // Build quick lookup of resourceId -> related noteId from note.sources & materialLinks
  const resourceToNoteMap = new Map<string, string>();
  for (const n of notes) {
    if (n.trashed) continue;
    for (const src of n.sources || []) {
      if (src.entityId && !resourceToNoteMap.has(src.entityId)) {
        resourceToNoteMap.set(src.entityId, n.id);
      }
    }
  }
  for (const lnk of canvasWorkspace?.materialLinks || []) {
    if (lnk.sourceKind === 'doc' && lnk.targetKind === 'note') {
      if (!resourceToNoteMap.has(lnk.sourceEntityId)) {
        resourceToNoteMap.set(lnk.sourceEntityId, lnk.targetEntityId);
      }
    } else if (lnk.sourceKind === 'note' && lnk.targetKind === 'doc') {
      if (!resourceToNoteMap.has(lnk.targetEntityId)) {
        resourceToNoteMap.set(lnk.targetEntityId, lnk.sourceEntityId);
      }
    }
  }

  // 1. Document / PDF / Image Annotations & Bookmarks
  for (const res of activeResources) {
    const anns = res.annotations || [];
    if (anns.length === 0) continue;
    const sourceKind = mapResourceKindToSourceKind(res.kind);
    const inferredNoteId = resourceToNoteMap.get(res.id);

    for (const ann of anns) {
      const isDocBookmark =
        ann.id.startsWith('bm-doc-') || (ann.noteText || '').startsWith('[Bookmark]');
      items.push({
        id: `doc-ann:${res.id}:${ann.id}`,
        sourceKind,
        sourceResourceId: res.id,
        sourceUrl: res.url || undefined,
        sourceTitle: res.title,
        pageNumber: ann.page,
        annotationKind: isDocBookmark ? 'bookmark' : ann.kind || 'highlight',
        xPct: ann.xPct,
        yPct: ann.yPct,
        wPct: ann.wPct,
        hPct: ann.hPct,
        pointsPct: ann.pointsPct,
        color: ann.color,
        excerptText: ann.excerptText,
        commentText: ann.noteText,
        relatedNoteId: ann.relatedNoteId || inferredNoteId,
        createdAt: ann.createdAt || res.updatedAt || res.createdAt,
        updatedAt: res.updatedAt || ann.createdAt || res.createdAt,
      });
    }
  }

  // 2. Note Source Citations (PDF, Docs, Drive, YouTube, Web)
  for (const note of notes) {
    if (note.trashed) continue;
    for (const src of note.sources || []) {
      const linkedRes =
        (src.entityId ? resMap.get(src.entityId) : undefined) ||
        (src.url
          ? activeResources.find((r) => normalizeResourceUrlKey(r.url) === normalizeResourceUrlKey(src.url))
          : undefined);
      const sourceKind: UnifiedAnnotationSourceKind = linkedRes
        ? mapResourceKindToSourceKind(linkedRes.kind)
        : src.kind === 'youtube'
          ? 'youtube'
          : src.kind === 'url'
            ? 'web'
            : src.kind === 'note'
              ? 'note'
              : 'doc';
      const isVideo = sourceKind === 'youtube';
      items.push({
        id: `note-src:${note.id}:${src.id}`,
        sourceKind,
        sourceResourceId: linkedRes?.id || src.entityId,
        sourceUrl: src.url || linkedRes?.url || undefined,
        sourceTitle: linkedRes?.title || src.title,
        pageNumber: !isVideo ? src.pageOrSec : undefined,
        timestampSec: isVideo ? src.pageOrSec : undefined,
        annotationKind: 'citation',
        excerptText: src.excerpt,
        commentText: note.title ? `Cited in "${note.title}"` : 'Cited in Study Note',
        relatedNoteId: note.id,
        createdAt: src.addedAt || note.updatedAt,
        updatedAt: src.addedAt || note.updatedAt,
      });
    }
  }

  // 3. YouTube / Lecture Video Bookmarks from Canvas Tabs
  for (const tab of canvasWorkspace?.tabs || []) {
    if (tab.kind !== 'youtube' || !tab.videoBookmarks?.length) continue;
    const linkedRes =
      resMap.get(tab.entityId) ||
      (tab.url
        ? activeResources.find((r) => normalizeResourceUrlKey(r.url) === normalizeResourceUrlKey(tab.url))
        : undefined);
    const inferredNoteId = linkedRes ? resourceToNoteMap.get(linkedRes.id) : undefined;

    for (const bm of tab.videoBookmarks) {
      items.push({
        id: `yt-bm:${tab.id}:${bm.id}`,
        sourceKind: 'youtube',
        sourceResourceId: linkedRes?.id,
        sourceUrl: tab.url || linkedRes?.url,
        sourceTitle: tab.title || linkedRes?.title || 'Video Lecture',
        timestampSec: bm.seconds,
        annotationKind: 'bookmark',
        excerptText: bm.label,
        commentText: bm.note,
        relatedNoteId: inferredNoteId,
        createdAt: linkedRes?.createdAt || Date.now(),
        updatedAt: linkedRes?.updatedAt || Date.now(),
      });
    }
  }

  return items.sort((a, b) => b.updatedAt - a.updatedAt);
}

export function filterUnifiedAnnotationsForNote(params: {
  allAnnotations: UnifiedAnnotation[];
  note: StudyNote;
  resources: StudyResource[];
  materialLinks?: CanvasMaterialLink[];
}): UnifiedAnnotation[] {
  const { allAnnotations, note, resources, materialLinks = [] } = params;
  const linkedResIds = new Set<string>();

  for (const src of note.sources || []) {
    if (src.entityId) linkedResIds.add(src.entityId);
  }
  for (const lnk of materialLinks) {
    if (lnk.sourceKind === 'note' && lnk.sourceEntityId === note.id) {
      linkedResIds.add(lnk.targetEntityId);
    } else if (lnk.targetKind === 'note' && lnk.targetEntityId === note.id) {
      linkedResIds.add(lnk.sourceEntityId);
    }
  }
  if (note.topicId) {
    for (const r of resources) {
      if (!r.trashed && r.topicId && r.topicId === note.topicId) linkedResIds.add(r.id);
    }
  }

  return allAnnotations.filter(
    (ann) =>
      ann.relatedNoteId === note.id ||
      (ann.sourceResourceId ? linkedResIds.has(ann.sourceResourceId) : false)
  );
}

export interface NotesHomeSummary {
  pinnedNotes: StudyNote[];
  recentNotes: StudyNote[];
  folderCounts: Array<{ subjectId: string; count: number; examReadyCount: number }>;
  stageCounts: Record<'unread' | 'summarized' | 'revised' | 'exam-ready', number>;
}

export function categorizeNotesForHome(notes: StudyNote[], recentLimit = 6): NotesHomeSummary {
  const active = notes.filter((n) => !n.trashed);
  const pinnedNotes = active
    .filter((n) => n.pinned)
    .sort((a, b) => b.updatedAt - a.updatedAt);
  const recentNotes = [...active]
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, Math.max(1, recentLimit));

  const folderMap = new Map<string, { count: number; examReadyCount: number }>();
  const stageCounts = {
    unread: 0,
    summarized: 0,
    revised: 0,
    'exam-ready': 0,
  };

  for (const n of active) {
    const subKey = n.subjectId || '__general__';
    const cur = folderMap.get(subKey) || { count: 0, examReadyCount: 0 };
    cur.count += 1;
    const st = n.reviewStage || 'unread';
    stageCounts[st] += 1;
    if (st === 'exam-ready') cur.examReadyCount += 1;
    folderMap.set(subKey, cur);
  }

  const folderCounts = Array.from(folderMap.entries()).map(([subjectId, stats]) => ({
    subjectId,
    count: stats.count,
    examReadyCount: stats.examReadyCount,
  }));

  return {
    pinnedNotes,
    recentNotes,
    folderCounts,
    stageCounts,
  };
}
