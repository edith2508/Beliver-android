import { cleanCanvasAfterResourceDelete } from './resourceEngine';
import type {
  CanvasStudyBoard,
  CanvasStudyQuest,
  CanvasWorkspaceState,
  FlashcardDeck,
  McqDeck,
  NoteA4SheetRecord,
  RecycleBinEntityKind,
  RecycleBinItem,
  StudyNote,
  StudyResource,
  Subject,
  SyllabusTopic,
} from '../types/study';

export const RECYCLE_BIN_RETENTION_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface TrashedCanvasBoard extends CanvasStudyBoard {
  trashedAt: number;
}

export interface TrashedCanvasQuest extends CanvasStudyQuest {
  trashedAt: number;
}

export function buildRecycleBinItemsPure(params: {
  subjects: Subject[];
  resources: StudyResource[];
  notes: StudyNote[];
  a4Sheets: NoteA4SheetRecord[];
  flashcards: FlashcardDeck[];
  mcqs: McqDeck[];
  trashedBoards?: TrashedCanvasBoard[];
  trashedQuests?: TrashedCanvasQuest[];
}): RecycleBinItem[] {
  const {
    subjects,
    resources,
    notes,
    a4Sheets,
    flashcards,
    mcqs,
    trashedBoards = [],
    trashedQuests = [],
  } = params;

  const subjectCodeById = new Map(subjects.map((s) => [s.id, s.code || s.name]));
  const a4PageCountByNote = new Map<string, number>();
  for (const sheet of a4Sheets) {
    if (sheet.pages && sheet.pages.length > 0) {
      a4PageCountByNote.set(sheet.noteId, sheet.pages.length);
    }
  }

  const items: RecycleBinItem[] = [];
  const trashedLinkedDeckIds = new Set<string>();

  for (const r of resources) {
    if (!r.trashed) continue;
    if (r.linkedEntityId) trashedLinkedDeckIds.add(r.linkedEntityId);
    items.push({
      id: r.id,
      entityKind: 'resource',
      subKind: r.kind,
      title: r.title || 'Untitled Resource',
      subtitle:
        r.url ||
        (r.kind === 'quiz' ||
        r.kind === 'mindmap' ||
        r.kind === 'slides' ||
        r.kind === 'cheatsheet' ||
        r.kind === 'flashcards' ||
        r.kind === 'mcqs'
          ? `Study Studio · ${r.kind.toUpperCase()}`
          : r.mimeType || `${r.kind.toUpperCase()} File`),
      subjectId: r.subjectId,
      subjectCode: r.subjectId ? subjectCodeById.get(r.subjectId) : undefined,
      topicId: r.topicId,
      trashedAt: r.trashedAt || r.updatedAt || Date.now(),
    });
  }

  for (const n of notes) {
    if (!n.trashed) continue;
    const a4Pages = a4PageCountByNote.get(n.id) || 0;
    const preview = n.plainText.trim().slice(0, 72) || 'Smart Note';
    items.push({
      id: n.id,
      entityKind: 'note',
      subKind: a4Pages > 0 ? 'note+a4' : 'note',
      title: n.title || 'Untitled Note',
      subtitle: a4Pages > 0 ? `${preview} (${a4Pages} A4 sheet${a4Pages > 1 ? 's' : ''})` : preview,
      subjectId: n.subjectId,
      subjectCode: n.subjectId ? subjectCodeById.get(n.subjectId) : undefined,
      topicId: n.topicId,
      trashedAt: n.trashedAt || n.updatedAt || Date.now(),
      a4PageCount: a4Pages,
    });
  }

  for (const fc of flashcards) {
    if (!fc.trashed || trashedLinkedDeckIds.has(fc.id)) continue;
    items.push({
      id: fc.id,
      entityKind: 'flashcard',
      subKind: 'flashcards',
      title: fc.title || 'Flashcard Deck',
      subtitle: `${fc.cards.length} flashcards`,
      subjectId: fc.subjectId,
      subjectCode: fc.subjectId ? subjectCodeById.get(fc.subjectId) : undefined,
      topicId: fc.topicId,
      trashedAt: fc.trashedAt || fc.updatedAt || Date.now(),
    });
  }

  for (const mq of mcqs) {
    if (!mq.trashed || trashedLinkedDeckIds.has(mq.id)) continue;
    items.push({
      id: mq.id,
      entityKind: 'mcq',
      subKind: 'mcqs',
      title: mq.title || 'MCQ Set',
      subtitle: `${mq.questions.length} MCQs`,
      subjectId: mq.subjectId,
      subjectCode: mq.subjectId ? subjectCodeById.get(mq.subjectId) : undefined,
      topicId: mq.topicId,
      trashedAt: mq.trashedAt || mq.updatedAt || Date.now(),
    });
  }

  for (const board of trashedBoards) {
    const subId = board.subjectId || '';
    items.push({
      id: board.id,
      entityKind: 'board',
      subKind: 'spatial',
      title: board.name || 'Spatial Desk',
      subtitle: `${board.cards?.length || 0} windows · ${board.stickies?.length || 0} stickies`,
      subjectId: subId,
      subjectCode: subId ? subjectCodeById.get(subId) : undefined,
      topicId: board.topicId || '',
      trashedAt: board.trashedAt || board.updatedAt || Date.now(),
    });
  }

  for (const quest of trashedQuests) {
    const subId = quest.subjectId || '';
    const doneSteps = quest.steps.filter((s) => s.completed).length;
    items.push({
      id: quest.id,
      entityKind: 'quest',
      subKind: 'quest',
      title: quest.title || 'Study Quest',
      subtitle: `${doneSteps}/${quest.steps.length} steps completed`,
      subjectId: subId,
      subjectCode: subId ? subjectCodeById.get(subId) : undefined,
      topicId: quest.topicId || '',
      trashedAt: quest.trashedAt || quest.updatedAt || Date.now(),
    });
  }

  return items.sort((a, b) => b.trashedAt - a.trashedAt);
}

export function getRecycleAgeStatus(
  trashedAt: number,
  nowMs = Date.now(),
  retentionDays = RECYCLE_BIN_RETENTION_DAYS
): {
  ageDays: number;
  daysLeft: number;
  expired: boolean;
  label: string;
} {
  const safeTs = Number.isFinite(trashedAt) && trashedAt > 0 ? trashedAt : nowMs;
  const ageDays = Math.max(0, Math.floor((nowMs - safeTs) / DAY_MS));
  const daysLeft = Math.max(0, retentionDays - ageDays);
  const expired = ageDays >= retentionDays;
  const label = expired
    ? `Expired (${ageDays}d old)`
    : ageDays === 0
      ? `Today · ${daysLeft}d left`
      : `${ageDays}d ago · ${daysLeft}d left`;
  return { ageDays, daysLeft, expired, label };
}

export function findExpiredRecycleBinItems(
  items: RecycleBinItem[],
  nowMs = Date.now(),
  retentionDays = RECYCLE_BIN_RETENTION_DAYS
): RecycleBinItem[] {
  return items.filter((item) => getRecycleAgeStatus(item.trashedAt, nowMs, retentionDays).expired);
}

export function resolveRestoredParentAssignment(params: {
  subjectId?: string;
  topicId?: string;
  subjects: Subject[];
  topics: SyllabusTopic[];
}): {
  subjectId: string;
  topicId: string;
  parentMissing: boolean;
} {
  const validSubjectIds = new Set(params.subjects.map((s) => s.id));
  const topicById = new Map(params.topics.map((t) => [t.id, t]));
  const nextSubjectId =
    params.subjectId && validSubjectIds.has(params.subjectId) ? params.subjectId : '';
  const candidateTopic = params.topicId ? topicById.get(params.topicId) : undefined;
  const nextTopicId =
    candidateTopic &&
    (params.subjectId
      ? Boolean(nextSubjectId) && candidateTopic.subjectId === nextSubjectId
      : validSubjectIds.has(candidateTopic.subjectId))
      ? candidateTopic.id
      : '';
  const parentMissing =
    Boolean(params.subjectId && nextSubjectId !== params.subjectId) ||
    Boolean(params.topicId && nextTopicId !== params.topicId);
  return {
    subjectId: nextSubjectId,
    topicId: nextTopicId,
    parentMissing,
  };
}

export function cleanupNotesAndA4AfterPermanentNoteDeletes(params: {
  deletedNoteIds: string[];
  notes: StudyNote[];
  a4Sheets: NoteA4SheetRecord[];
}): {
  remainingNotes: StudyNote[];
  updatedReferenceNotes: StudyNote[];
  remainingA4Sheets: NoteA4SheetRecord[];
  removedA4NoteIds: string[];
} {
  const deletedSet = new Set(params.deletedNoteIds);
  const updatedReferenceNotes: StudyNote[] = [];

  const remainingNotes = params.notes
    .filter((n) => !deletedSet.has(n.id))
    .map((n) => {
      if (!n.linkedNoteIds || !n.linkedNoteIds.some((lid) => deletedSet.has(lid))) {
        return n;
      }
      const next: StudyNote = {
        ...n,
        linkedNoteIds: n.linkedNoteIds.filter((lid) => !deletedSet.has(lid)),
      };
      updatedReferenceNotes.push(next);
      return next;
    });

  const existingNoteIds = new Set(remainingNotes.map((n) => n.id));
  const removedA4NoteIds: string[] = [];
  const remainingA4Sheets = params.a4Sheets.filter((sheet) => {
    const keep = !deletedSet.has(sheet.noteId) && existingNoteIds.has(sheet.noteId);
    if (!keep) removedA4NoteIds.push(sheet.noteId);
    return keep;
  });

  return {
    remainingNotes,
    updatedReferenceNotes,
    remainingA4Sheets,
    removedA4NoteIds,
  };
}

export function findOrphanedA4SheetIds(
  notes: StudyNote[],
  a4Sheets: NoteA4SheetRecord[]
): string[] {
  const existingNoteIds = new Set(notes.map((n) => n.id));
  return a4Sheets.filter((s) => !existingNoteIds.has(s.noteId)).map((s) => s.noteId);
}

export function cleanCanvasWorkspaceOnPermanentEntityDelete(
  workspace: CanvasWorkspaceState,
  deletedEntityIds: string[],
  kind?: RecycleBinEntityKind
): CanvasWorkspaceState {
  if (deletedEntityIds.length === 0) return workspace;
  let next = workspace;
  const idSet = new Set(deletedEntityIds);

  for (const id of deletedEntityIds) {
    next = cleanCanvasAfterResourceDelete(next, { id });
  }

  const nextClosedTabs = (next.closedTabs || []).filter((t) => !idSet.has(t.entityId) && !idSet.has(t.id));
  const nextRecentlyOpened = (next.recentlyOpened || []).filter(
    (r) => !idSet.has(r.entityId)
  );
  const nextFavorites = (next.favoriteLaunchIds || []).filter((fid) => {
    for (const id of deletedEntityIds) {
      if (fid.endsWith(`:${id}`)) return false;
    }
    return true;
  });
  const nextTrashedBoards =
    kind === 'board' || !kind
      ? (next.trashedBoards || []).filter((b) => !idSet.has(b.id))
      : next.trashedBoards;
  const nextTrashedQuests =
    kind === 'quest' || !kind
      ? (next.trashedQuests || []).filter((q) => !idSet.has(q.id))
      : next.trashedQuests;

  return {
    ...next,
    closedTabs: nextClosedTabs,
    recentlyOpened: nextRecentlyOpened,
    favoriteLaunchIds: nextFavorites,
    trashedBoards: nextTrashedBoards,
    trashedQuests: nextTrashedQuests,
  };
}
