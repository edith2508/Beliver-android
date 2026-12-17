import { resolveResourceToCanvasTarget } from './studyStudioEngine';
import type {
  CanvasStudyQuest,
  CanvasTab,
  CanvasTabKind,
  CanvasWorkspaceState,
  FlashcardDeck,
  McqDeck,
  NoteA4SheetRecord,
  StudyNote,
  StudyResource,
  Subject,
  SyllabusTopic,
} from '../types/study';

export type BridgePlacement = 'stage' | 'extended' | 'floating' | 'supporting' | 'closed';

export interface BridgeArtifact {
  key: string; // e.g. 'resource:res1', 'note:n1', 'flashcard:fc1', 'mcq:m1'
  entityId: string;
  resourceId?: string;
  title: string;
  tabKind: CanvasTabKind;
  sourceGroup: 'resource' | 'note' | 'a4' | 'flashcard' | 'mcq' | 'tool';
  typeLabel: string;
  metaSummary: string;
  url?: string;
  subjectId?: string;
  subjectLabel?: string;
  topicId?: string;
  topicLabel?: string;
  pinned?: boolean;
  updatedAt: number;
  openPlacement: BridgePlacement;
  openTabId?: string;
  questRefs: Array<{ questId: string; questTitle: string; stepId: string; completed: boolean }>;
}

export interface BridgeTopicBundle {
  topicId: string;
  topicTitle: string;
  subjectTitle: string;
  artifacts: BridgeArtifact[];
  quests: CanvasStudyQuest[];
}

export function resolveTabPlacement(
  workspace: CanvasWorkspaceState | undefined,
  kind: CanvasTabKind,
  entityId: string,
  url?: string
): { placement: BridgePlacement; tabId?: string } {
  if (!workspace) return { placement: 'closed' };
  const tab = workspace.tabs.find(
    (t) => t.kind === kind && t.entityId === entityId && (!url || !t.url || t.url === url)
  );
  if (!tab) return { placement: 'closed' };

  if (workspace.paneTabIds.includes(tab.id)) {
    return { placement: 'stage', tabId: tab.id };
  }
  if ((workspace.extendedWindows || []).some((e) => e.tabId === tab.id)) {
    return { placement: 'extended', tabId: tab.id };
  }
  if ((workspace.floatingWindows || []).some((f) => f.tabId === tab.id)) {
    return { placement: 'floating', tabId: tab.id };
  }
  if ((workspace.supportingTabIds || []).includes(tab.id)) {
    return { placement: 'supporting', tabId: tab.id };
  }
  return { placement: 'supporting', tabId: tab.id };
}

function collectQuestRefs(
  quests: CanvasStudyQuest[],
  kind: CanvasTabKind,
  entityId: string,
  resourceId?: string
): BridgeArtifact['questRefs'] {
  const out: BridgeArtifact['questRefs'] = [];
  for (const q of quests) {
    for (const s of q.steps) {
      const matched =
        (resourceId && s.targetKind === 'resource' && s.targetId === resourceId) ||
        (kind === 'note' && s.targetKind === 'note' && s.targetId === entityId) ||
        (kind === 'a4' && s.targetKind === 'a4' && s.targetId === entityId) ||
        (kind === 'flashcard' && s.targetKind === 'flashcard' && s.targetId === entityId) ||
        (kind === 'mcq' && s.targetKind === 'mcq' && s.targetId === entityId) ||
        (s.targetKind === 'resource' && s.targetId === entityId);
      if (matched) {
        out.push({
          questId: q.id,
          questTitle: q.title,
          stepId: s.id,
          completed: s.completed,
        });
      }
    }
  }
  return out;
}

export function buildResourceBridgeCatalog(params: {
  subjects: Subject[];
  topics: SyllabusTopic[];
  resources: StudyResource[];
  notes: StudyNote[];
  a4Sheets: NoteA4SheetRecord[];
  flashcards: FlashcardDeck[];
  mcqs: McqDeck[];
  canvasWorkspace?: CanvasWorkspaceState;
}): BridgeArtifact[] {
  const {
    subjects,
    topics,
    resources,
    notes,
    a4Sheets,
    flashcards,
    mcqs,
    canvasWorkspace,
  } = params;

  const subjectMap = new Map(subjects.map((s) => [s.id, s]));
  const topicMap = new Map(topics.map((t) => [t.id, t]));
  const a4Map = new Map(a4Sheets.map((a) => [a.noteId, a]));
  const quests = canvasWorkspace?.customQuests || [];
  const activeResources = resources.filter((r) => !r.trashed);
  const linkedEntityIds = new Set(
    activeResources.map((r) => r.linkedEntityId).filter((id): id is string => Boolean(id))
  );

  const items: BridgeArtifact[] = [];

  for (const r of activeResources) {
    const target = resolveResourceToCanvasTarget(r);
    const sub = r.subjectId ? subjectMap.get(r.subjectId) : undefined;
    const top = r.topicId ? topicMap.get(r.topicId) : undefined;
    const { placement, tabId } = resolveTabPlacement(canvasWorkspace, target.kind, target.entityId, r.url);

    let typeLabel = 'Document';
    let sourceGroup: BridgeArtifact['sourceGroup'] = 'resource';
    if (r.kind === 'youtube') typeLabel = 'YouTube';
    else if (r.kind === 'drive') typeLabel = 'Google Drive';
    else if (r.kind === 'web') typeLabel = 'Web Link';
    else if (r.kind === 'flashcards') {
      typeLabel = 'Flashcards';
      sourceGroup = 'flashcard';
    } else if (r.kind === 'mcqs') {
      typeLabel = 'MCQs';
      sourceGroup = 'mcq';
    } else if (r.kind === 'quiz' || r.kind === 'mindmap' || r.kind === 'slides' || r.kind === 'cheatsheet') {
      typeLabel =
        r.kind === 'quiz'
          ? 'Quiz'
          : r.kind === 'mindmap'
            ? 'Mind Map'
            : r.kind === 'slides'
              ? 'Slides'
              : 'Cheat Sheet';
      sourceGroup = 'tool';
    } else {
      typeLabel = r.mimeType === 'application/pdf' ? 'PDF' : 'Document';
    }

    const metaParts: string[] = [typeLabel];
    if (sub) metaParts.push(sub.code || sub.name);
    if (top) metaParts.push(top.chapter);

    items.push({
      key: `${target.kind}:${target.entityId}`,
      entityId: target.entityId,
      resourceId: r.id,
      title: r.title,
      tabKind: target.kind,
      sourceGroup,
      typeLabel,
      metaSummary: metaParts.join(' · '),
      url: r.url || undefined,
      subjectId: r.subjectId || undefined,
      subjectLabel: sub?.code || sub?.name,
      topicId: r.topicId || undefined,
      topicLabel: top?.chapter,
      pinned: r.pinned,
      updatedAt: r.updatedAt,
      openPlacement: placement,
      openTabId: tabId,
      questRefs: collectQuestRefs(quests, target.kind, target.entityId, r.id),
    });
  }

  for (const n of notes) {
    if (n.trashed || n.archived) continue;
    const sub = n.subjectId ? subjectMap.get(n.subjectId) : undefined;
    const top = n.topicId ? topicMap.get(n.topicId) : undefined;
    const { placement, tabId } = resolveTabPlacement(canvasWorkspace, 'note', n.id);
    const hasA4 = (a4Map.get(n.id)?.pages.length || 0) > 0;
    const metaParts = ['Smart Note'];
    if (hasA4) metaParts.push('A4 Sheet');
    if (sub) metaParts.push(sub.code || sub.name);

    items.push({
      key: `note:${n.id}`,
      entityId: n.id,
      title: n.title || 'Untitled Note',
      tabKind: 'note',
      sourceGroup: 'note',
      typeLabel: 'Note',
      metaSummary: metaParts.join(' · '),
      subjectId: n.subjectId || undefined,
      subjectLabel: sub?.code || sub?.name,
      topicId: n.topicId || undefined,
      topicLabel: top?.chapter,
      pinned: n.pinned,
      updatedAt: n.updatedAt,
      openPlacement: placement,
      openTabId: tabId,
      questRefs: collectQuestRefs(quests, 'note', n.id),
    });
  }

  for (const fc of flashcards) {
    if (fc.trashed || linkedEntityIds.has(fc.id)) continue;
    const sub = fc.subjectId ? subjectMap.get(fc.subjectId) : undefined;
    const top = fc.topicId ? topicMap.get(fc.topicId) : undefined;
    const { placement, tabId } = resolveTabPlacement(canvasWorkspace, 'flashcard', fc.id);
    items.push({
      key: `flashcard:${fc.id}`,
      entityId: fc.id,
      title: fc.title,
      tabKind: 'flashcard',
      sourceGroup: 'flashcard',
      typeLabel: 'Flashcards',
      metaSummary: `Flashcards · ${fc.cards.length} cards`,
      subjectId: fc.subjectId || undefined,
      subjectLabel: sub?.code || sub?.name,
      topicId: fc.topicId || undefined,
      topicLabel: top?.chapter,
      updatedAt: fc.updatedAt,
      openPlacement: placement,
      openTabId: tabId,
      questRefs: collectQuestRefs(quests, 'flashcard', fc.id),
    });
  }

  for (const mq of mcqs) {
    if (mq.trashed || linkedEntityIds.has(mq.id)) continue;
    const sub = mq.subjectId ? subjectMap.get(mq.subjectId) : undefined;
    const top = mq.topicId ? topicMap.get(mq.topicId) : undefined;
    const { placement, tabId } = resolveTabPlacement(canvasWorkspace, 'mcq', mq.id);
    items.push({
      key: `mcq:${mq.id}`,
      entityId: mq.id,
      title: mq.title,
      tabKind: 'mcq',
      sourceGroup: 'mcq',
      typeLabel: 'MCQs',
      metaSummary: `MCQs · ${mq.questions.length} Qs`,
      subjectId: mq.subjectId || undefined,
      subjectLabel: sub?.code || sub?.name,
      topicId: mq.topicId || undefined,
      topicLabel: top?.chapter,
      updatedAt: mq.updatedAt,
      openPlacement: placement,
      openTabId: tabId,
      questRefs: collectQuestRefs(quests, 'mcq', mq.id),
    });
  }

  return items.sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || b.updatedAt - a.updatedAt);
}

const BUNDLE_ORDER_PRIORITY: Record<CanvasTabKind, number> = {
  doc: 0,
  youtube: 1,
  web: 2,
  note: 3,
  a4: 4,
  mindmap: 5,
  slides: 6,
  cheatsheet: 7,
  flashcard: 8,
  mcq: 9,
  quiz: 10,
  spatial: 11,
  launchpad: 12,
};

export function buildTopicBridgeBundle(
  topicId: string,
  catalog: BridgeArtifact[],
  topics: SyllabusTopic[],
  subjects: Subject[],
  quests: CanvasStudyQuest[] = []
): BridgeTopicBundle | null {
  const topic = topics.find((t) => t.id === topicId);
  if (!topic) return null;
  const subject = subjects.find((s) => s.id === topic.subjectId);
  const matching = catalog
    .filter((item) => item.topicId === topicId)
    .sort(
      (a, b) =>
        (BUNDLE_ORDER_PRIORITY[a.tabKind] ?? 99) - (BUNDLE_ORDER_PRIORITY[b.tabKind] ?? 99)
    );
  const topicQuests = quests.filter((q) => q.topicId === topicId);
  return {
    topicId,
    topicTitle: topic.chapter,
    subjectTitle: subject ? `${subject.code || subject.name}` : 'Syllabus',
    artifacts: matching,
    quests: topicQuests,
  };
}

export function getContextRelatedBridgeItems(
  activeTab: CanvasTab | undefined,
  catalog: BridgeArtifact[],
  limit = 10
): BridgeArtifact[] {
  if (!activeTab) return catalog.slice(0, limit);

  const scored = catalog
    .filter((item) => !(item.tabKind === activeTab.kind && item.entityId === activeTab.entityId))
    .map((item) => {
      let score = 0;
      if (activeTab.topicId && item.topicId === activeTab.topicId) score += 100;
      if (activeTab.subjectId && item.subjectId === activeTab.subjectId) score += 25;
      if (item.questRefs.length > 0) score += 12;
      if (item.pinned) score += 6;
      return { item, score };
    })
    .filter((row) => row.score > 0 || !activeTab.topicId)
    .sort((a, b) => b.score - a.score || b.item.updatedAt - a.item.updatedAt)
    .slice(0, limit)
    .map((row) => row.item);

  return scored.length > 0 ? scored : catalog.slice(0, limit);
}
