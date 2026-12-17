import { resolveResourceToCanvasTarget } from './studyStudioEngine';
import type {
  CanvasQuestStep,
  CanvasQuestStepKind,
  CanvasQuestStepTargetKind,
  CanvasQuestTemplateId,
  CanvasStudyQuest,
  CanvasTabKind,
  CanvasTabViewState,
  FlashcardDeck,
  McqDeck,
  StudyNote,
  StudyResource,
  Subject,
  SyllabusTopic,
} from '../types/study';

export interface QuestStats {
  totalSteps: number;
  completedSteps: number;
  percentComplete: number;
  totalEstimatedMins: number;
  remainingMins: number;
  nextPendingStep: CanvasQuestStep | null;
  activeStep: CanvasQuestStep | null;
}

export interface QuestLaunchIntent {
  kind: CanvasTabKind;
  entityId: string;
  title: string;
  url?: string;
  subjectId?: string;
  topicId?: string;
  viewStatePatch?: Partial<CanvasTabViewState>;
  seekSeconds?: number;
}

export interface QuestLaunchPlan {
  primary: QuestLaunchIntent | null;
  companion: QuestLaunchIntent | null;
  instructions?: string;
}

export const QUEST_STEP_KIND_META: Record<
  CanvasQuestStepKind,
  { label: string; defaultMins: number }
> = {
  read: { label: 'Read', defaultMins: 20 },
  watch: { label: 'Watch', defaultMins: 25 },
  notes: { label: 'Notes', defaultMins: 15 },
  a4: { label: 'A4 Sheet', defaultMins: 20 },
  drive: { label: 'Drive Doc', defaultMins: 15 },
  recall: { label: 'Flashcards', defaultMins: 12 },
  practice: { label: 'MCQs', defaultMins: 18 },
  quiz: { label: 'Quiz', defaultMins: 15 },
  mindmap: { label: 'Mind Map', defaultMins: 10 },
  slides: { label: 'Slides', defaultMins: 10 },
  cheatsheet: { label: 'Cheat Sheet', defaultMins: 10 },
  custom: { label: 'Checkpoint', defaultMins: 15 },
};

export const QUEST_TEMPLATES: Array<{
  id: CanvasQuestTemplateId;
  title: string;
  description: string;
  steps: Array<{ title: string; kind: CanvasQuestStepKind; estimatedMins: number; instructions: string }>;
}> = [
  {
    id: 'deep-mastery',
    title: 'Deep Concept Mastery Sequence',
    description: 'Read source concept -> watch lecture -> synthesize Smart Notes -> drill recall & practice.',
    steps: [
      { title: 'Core Concept Reading', kind: 'read', estimatedMins: 25, instructions: 'Annotate provisions, definitions, and exceptions.' },
      { title: 'Lecture Breakdown', kind: 'watch', estimatedMins: 30, instructions: 'Capture timestamps for worked examples.' },
      { title: 'Synthesis Smart Note', kind: 'notes', estimatedMins: 20, instructions: 'Write summary tables and trap warnings.' },
      { title: 'Active Recall Flashcards', kind: 'recall', estimatedMins: 12, instructions: 'Rate honest confidence on every due card.' },
      { title: 'Timed MCQ Drill', kind: 'practice', estimatedMins: 18, instructions: 'Verify reasoning explanations after submitting.' },
    ],
  },
  {
    id: 'lecture-capture',
    title: 'Lecture Capture & A4 Working Sequence',
    description: 'Pair video lecture with side-by-side A4 drafting sheet, followed by cheat sheet review.',
    steps: [
      { title: 'Watch Concept Lecture', kind: 'watch', estimatedMins: 35, instructions: 'Keep companion A4 / note docked beside player.' },
      { title: 'A4 Problem Working', kind: 'a4', estimatedMins: 25, instructions: 'Solve illustrations step by step on grid/ruled sheet.' },
      { title: 'Quick Cheat Sheet Audit', kind: 'cheatsheet', estimatedMins: 10, instructions: 'Verify formula units and edge cases.' },
    ],
  },
  {
    id: 'exam-sprint',
    title: 'High-Yield Exam Sprint',
    description: 'Fast pre-exam loop: visual concept map, rapid recall, and timed quiz checkpoint.',
    steps: [
      { title: 'Mind Map Overview', kind: 'mindmap', estimatedMins: 10, instructions: 'Trace hierarchy without peeking at notes.' },
      { title: 'Rapid Flashcard Sprint', kind: 'recall', estimatedMins: 15, instructions: 'Focus on starred or low-ease cards.' },
      { title: 'Full Practice Quiz', kind: 'practice', estimatedMins: 20, instructions: 'Simulate strict exam pacing.' },
    ],
  },
];

let questSeq = 0;
function makeQuestId(prefix: string): string {
  questSeq += 1;
  return `${prefix}-${Date.now().toString(36)}-${questSeq}-${Math.random().toString(36).slice(2, 5)}`;
}

function normalizeSteps(steps: CanvasQuestStep[]): CanvasQuestStep[] {
  return steps.map((s, idx) => ({ ...s, order: idx }));
}

export function createQuestStep(input: {
  title: string;
  kind?: CanvasQuestStepKind;
  targetKind?: CanvasQuestStepTargetKind;
  targetId?: string;
  url?: string;
  targetHint?: string;
  companionNoteId?: string;
  companionMode?: 'none' | 'note' | 'a4';
  estimatedMins?: number;
  instructions?: string;
  order?: number;
}): CanvasQuestStep {
  const kind: CanvasQuestStepKind = input.kind || 'custom';
  const defaultMins = QUEST_STEP_KIND_META[kind]?.defaultMins ?? 15;
  return {
    id: makeQuestId('qstep'),
    title: input.title.trim() || QUEST_STEP_KIND_META[kind]?.label || 'Study Step',
    kind,
    targetKind: input.targetKind || 'custom',
    targetId: input.targetId,
    url: input.url,
    targetHint: input.targetHint?.trim() || undefined,
    companionNoteId: input.companionNoteId || undefined,
    companionMode: input.companionMode || (input.companionNoteId ? 'note' : 'none'),
    estimatedMins: Math.max(1, Math.min(240, Math.round(Number(input.estimatedMins) || defaultMins))),
    completed: false,
    instructions: input.instructions?.trim() || undefined,
    order: input.order ?? 0,
  };
}

export function createCustomQuest(input: {
  title: string;
  description?: string;
  subjectId?: string;
  topicId?: string;
  autoPairCompanion?: boolean;
  steps?: CanvasQuestStep[];
}): CanvasStudyQuest {
  const now = Date.now();
  const normalized = normalizeSteps(input.steps || []);
  return {
    id: makeQuestId('quest'),
    title: input.title.trim() || 'Untitled Study Quest',
    description: input.description?.trim() || undefined,
    subjectId: input.subjectId || undefined,
    topicId: input.topicId || undefined,
    steps: normalized,
    activeStepId: normalized[0]?.id || null,
    autoPairCompanion: input.autoPairCompanion ?? true,
    totalFocusSecs: 0,
    createdAt: now,
    updatedAt: now,
  };
}

export function createQuestFromTemplate(
  templateId: CanvasQuestTemplateId,
  meta?: { title?: string; subjectId?: string; topicId?: string; companionNoteId?: string }
): CanvasStudyQuest {
  const tpl = QUEST_TEMPLATES.find((t) => t.id === templateId) || QUEST_TEMPLATES[0];
  const steps = tpl.steps.map((s, idx) =>
    createQuestStep({
      title: s.title,
      kind: s.kind,
      targetKind: s.kind === 'notes' ? 'note' : s.kind === 'a4' ? 'a4' : 'custom',
      targetId: (s.kind === 'notes' || s.kind === 'a4') ? meta?.companionNoteId : undefined,
      companionNoteId: meta?.companionNoteId,
      companionMode:
        meta?.companionNoteId && (s.kind === 'read' || s.kind === 'watch') ? 'note' : 'none',
      estimatedMins: s.estimatedMins,
      instructions: s.instructions,
      order: idx,
    })
  );
  return createCustomQuest({
    title: meta?.title?.trim() || tpl.title,
    description: tpl.description,
    subjectId: meta?.subjectId,
    topicId: meta?.topicId,
    autoPairCompanion: true,
    steps,
  });
}

function stepOrderScore(kind: CanvasQuestStepKind): number {
  const order: CanvasQuestStepKind[] = [
    'read',
    'drive',
    'watch',
    'notes',
    'a4',
    'mindmap',
    'slides',
    'cheatsheet',
    'recall',
    'practice',
    'quiz',
    'custom',
  ];
  const idx = order.indexOf(kind);
  return idx === -1 ? 99 : idx;
}

export function mapResourceKindToQuestStep(
  r: StudyResource,
  companionNoteId?: string
): CanvasQuestStep {
  let kind: CanvasQuestStepKind = 'read';
  let targetKind: CanvasQuestStepTargetKind = 'resource';
  let targetId = r.id;

  if (r.kind === 'youtube') {
    kind = 'watch';
  } else if (r.kind === 'drive') {
    kind = 'drive';
  } else if (r.kind === 'flashcards') {
    kind = 'recall';
    targetKind = 'flashcard';
    targetId = r.linkedEntityId || r.id;
  } else if (r.kind === 'mcqs') {
    kind = 'practice';
    targetKind = 'mcq';
    targetId = r.linkedEntityId || r.id;
  } else if (r.kind === 'quiz') {
    kind = 'quiz';
  } else if (r.kind === 'mindmap') {
    kind = 'mindmap';
  } else if (r.kind === 'slides') {
    kind = 'slides';
  } else if (r.kind === 'cheatsheet') {
    kind = 'cheatsheet';
  } else {
    kind = 'read';
  }

  return createQuestStep({
    title: r.title,
    kind,
    targetKind,
    targetId,
    url: r.url || undefined,
    companionNoteId,
    companionMode:
      companionNoteId && (kind === 'read' || kind === 'watch' || kind === 'drive')
        ? 'note'
        : 'none',
  });
}

export function autoBuildQuestFromTopicResources(params: {
  topic: SyllabusTopic;
  subject?: Subject;
  resources: StudyResource[];
  notes: StudyNote[];
  flashcards: FlashcardDeck[];
  mcqs: McqDeck[];
}): CanvasStudyQuest {
  const { topic, subject, resources, notes, flashcards, mcqs } = params;
  const topicNotes = notes.filter((n) => !n.trashed && n.topicId === topic.id);
  const primaryNote = topicNotes[0];

  const topicResources = resources.filter((r) => !r.trashed && r.topicId === topic.id);
  const linkedEntityIds = new Set(
    topicResources.map((r) => r.linkedEntityId).filter((id): id is string => Boolean(id))
  );

  const builtSteps: CanvasQuestStep[] = [];

  for (const res of topicResources) {
    builtSteps.push(mapResourceKindToQuestStep(res, primaryNote?.id));
  }

  for (const note of topicNotes) {
    builtSteps.push(
      createQuestStep({
        title: note.title || 'Synthesize Smart Note',
        kind: 'notes',
        targetKind: 'note',
        targetId: note.id,
        estimatedMins: 20,
      })
    );
  }

  for (const deck of flashcards) {
    if (!deck.trashed && deck.topicId === topic.id && !linkedEntityIds.has(deck.id)) {
      builtSteps.push(
        createQuestStep({
          title: deck.title,
          kind: 'recall',
          targetKind: 'flashcard',
          targetId: deck.id,
          estimatedMins: Math.max(8, Math.min(25, deck.cards.length * 2)),
        })
      );
    }
  }

  for (const deck of mcqs) {
    if (!deck.trashed && deck.topicId === topic.id && !linkedEntityIds.has(deck.id)) {
      builtSteps.push(
        createQuestStep({
          title: deck.title,
          kind: 'practice',
          targetKind: 'mcq',
          targetId: deck.id,
          estimatedMins: Math.max(10, Math.min(30, deck.questions.length * 2)),
        })
      );
    }
  }

  if (builtSteps.length === 0) {
    return createQuestFromTemplate('deep-mastery', {
      title: `${topic.chapter} Mastery Quest`,
      subjectId: topic.subjectId,
      topicId: topic.id,
    });
  }

  builtSteps.sort((a, b) => stepOrderScore(a.kind) - stepOrderScore(b.kind));

  return createCustomQuest({
    title: `${topic.chapter} Study Sequence`,
    description: subject
      ? `Pedagogical sequence for ${subject.code || subject.name} · ${builtSteps.length} linked step${builtSteps.length === 1 ? '' : 's'}.`
      : `${builtSteps.length} linked study steps.`,
    subjectId: topic.subjectId,
    topicId: topic.id,
    autoPairCompanion: Boolean(primaryNote),
    steps: normalizeSteps(builtSteps),
  });
}

export function addStepToQuest(
  quest: CanvasStudyQuest,
  stepInput: Parameters<typeof createQuestStep>[0],
  insertAt?: number
): CanvasStudyQuest {
  const newStep = createQuestStep({ ...stepInput, order: quest.steps.length });
  const nextSteps = [...quest.steps];
  if (typeof insertAt === 'number' && insertAt >= 0 && insertAt <= nextSteps.length) {
    nextSteps.splice(insertAt, 0, newStep);
  } else {
    nextSteps.push(newStep);
  }
  const normalized = normalizeSteps(nextSteps);
  return {
    ...quest,
    steps: normalized,
    activeStepId: quest.activeStepId || newStep.id,
    completedAt: undefined,
    updatedAt: Date.now(),
  };
}

export function updateStepInQuest(
  quest: CanvasStudyQuest,
  stepId: string,
  patch: Partial<CanvasQuestStep>
): CanvasStudyQuest {
  const nextSteps = quest.steps.map((s) => (s.id === stepId ? { ...s, ...patch } : s));
  return {
    ...quest,
    steps: nextSteps,
    updatedAt: Date.now(),
  };
}

export function removeStepFromQuest(quest: CanvasStudyQuest, stepId: string): CanvasStudyQuest {
  const filtered = normalizeSteps(quest.steps.filter((s) => s.id !== stepId));
  let activeStepId = quest.activeStepId;
  if (activeStepId === stepId) {
    activeStepId = filtered.find((s) => !s.completed)?.id || filtered[0]?.id || null;
  }
  return {
    ...quest,
    steps: filtered,
    activeStepId,
    updatedAt: Date.now(),
  };
}

export function duplicateStepInQuest(quest: CanvasStudyQuest, stepId: string): CanvasStudyQuest {
  const idx = quest.steps.findIndex((s) => s.id === stepId);
  if (idx === -1) return quest;
  const src = quest.steps[idx];
  const copy = createQuestStep({
    title: `${src.title} (Copy)`,
    kind: src.kind,
    targetKind: src.targetKind,
    targetId: src.targetId,
    url: src.url,
    targetHint: src.targetHint,
    companionNoteId: src.companionNoteId,
    companionMode: src.companionMode,
    estimatedMins: src.estimatedMins,
    instructions: src.instructions,
    order: idx + 1,
  });
  const nextSteps = [...quest.steps];
  nextSteps.splice(idx + 1, 0, copy);
  return {
    ...quest,
    steps: normalizeSteps(nextSteps),
    completedAt: undefined,
    updatedAt: Date.now(),
  };
}

export function reorderQuestSteps(
  quest: CanvasStudyQuest,
  fromIndex: number,
  toIndex: number
): CanvasStudyQuest {
  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= quest.steps.length ||
    toIndex >= quest.steps.length
  ) {
    return quest;
  }
  const next = [...quest.steps];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return {
    ...quest,
    steps: normalizeSteps(next),
    updatedAt: Date.now(),
  };
}

export function toggleQuestStepCompletion(
  quest: CanvasStudyQuest,
  stepId: string
): CanvasStudyQuest {
  const now = Date.now();
  const nextSteps = quest.steps.map((s) => {
    if (s.id !== stepId) return s;
    const completed = !s.completed;
    return {
      ...s,
      completed,
      completedAt: completed ? now : undefined,
    };
  });

  const allDone = nextSteps.length > 0 && nextSteps.every((s) => s.completed);
  const nextUnfinished = nextSteps.find((s) => !s.completed);
  let activeStepId = quest.activeStepId || null;
  if (nextSteps.find((s) => s.id === stepId)?.completed && activeStepId === stepId) {
    activeStepId = nextUnfinished?.id || stepId;
  } else if (!activeStepId && nextUnfinished) {
    activeStepId = nextUnfinished.id;
  }

  return {
    ...quest,
    steps: nextSteps,
    activeStepId,
    completedAt: allDone ? now : undefined,
    updatedAt: now,
  };
}

export function setActiveQuestStep(quest: CanvasStudyQuest, stepId: string): CanvasStudyQuest {
  if (!quest.steps.some((s) => s.id === stepId)) return quest;
  return {
    ...quest,
    activeStepId: stepId,
    updatedAt: Date.now(),
  };
}

export function advanceQuestToNextStep(quest: CanvasStudyQuest): {
  quest: CanvasStudyQuest;
  nextStep: CanvasQuestStep | null;
} {
  const now = Date.now();
  const curId = quest.activeStepId || quest.steps.find((s) => !s.completed)?.id || null;
  const nextSteps = quest.steps.map((s) =>
    s.id === curId && !s.completed ? { ...s, completed: true, completedAt: now } : s
  );
  const nextPending = nextSteps.find((s) => !s.completed) || null;
  const allDone = nextSteps.length > 0 && !nextPending;
  return {
    quest: {
      ...quest,
      steps: nextSteps,
      activeStepId: nextPending?.id || curId,
      completedAt: allDone ? now : undefined,
      updatedAt: now,
    },
    nextStep: nextPending,
  };
}

export function computeQuestStats(quest: CanvasStudyQuest | null | undefined): QuestStats {
  if (!quest || quest.steps.length === 0) {
    return {
      totalSteps: 0,
      completedSteps: 0,
      percentComplete: 0,
      totalEstimatedMins: 0,
      remainingMins: 0,
      nextPendingStep: null,
      activeStep: null,
    };
  }
  const completedSteps = quest.steps.filter((s) => s.completed).length;
  const totalSteps = quest.steps.length;
  const totalEstimatedMins = quest.steps.reduce((acc, s) => acc + (s.estimatedMins || 0), 0);
  const remainingMins = quest.steps.reduce(
    (acc, s) => (s.completed ? acc : acc + (s.estimatedMins || 0)),
    0
  );
  const nextPendingStep = quest.steps.find((s) => !s.completed) || null;
  const activeStep =
    quest.steps.find((s) => s.id === quest.activeStepId) || nextPendingStep || quest.steps[0] || null;
  return {
    totalSteps,
    completedSteps,
    percentComplete: Math.round((completedSteps / totalSteps) * 100),
    totalEstimatedMins,
    remainingMins,
    nextPendingStep,
    activeStep,
  };
}

/**
 * Parses step target hints such as "p. 14", "page 14", "08:30", or "510s"
 * so launching a step navigates straight to the target page or lecture timestamp.
 */
export function parseStepTargetHint(hint?: string): { docPage?: number; seekSeconds?: number } {
  const raw = (hint || '').trim();
  if (!raw) return {};

  const timeMatch = raw.match(/\b(?:(\d{1,2}):)?(\d{1,2}):(\d{2})\b/);
  if (timeMatch) {
    const hrs = timeMatch[1] ? Number(timeMatch[1]) : 0;
    const mins = Number(timeMatch[2]);
    const secs = Number(timeMatch[3]);
    if (Number.isFinite(hrs) && Number.isFinite(mins) && Number.isFinite(secs)) {
      return { seekSeconds: hrs * 3600 + mins * 60 + secs };
    }
  }

  const secMatch = raw.match(/\b(\d+)\s*(?:s|sec|secs|seconds)\b/i);
  if (secMatch) {
    return { seekSeconds: Math.max(0, Number(secMatch[1])) };
  }

  const pageMatch = raw.match(/(?:^|\b)(?:p\.?|page)\s*(\d+)/i);
  if (pageMatch) {
    return { docPage: Math.max(1, Number(pageMatch[1])) };
  }

  if (/^\d+$/.test(raw)) {
    return { docPage: Math.max(1, Number(raw)) };
  }

  return {};
}

export function buildQuestLaunchPlan(params: {
  quest: CanvasStudyQuest;
  step: CanvasQuestStep;
  resources: StudyResource[];
  notes: StudyNote[];
  flashcards: FlashcardDeck[];
  mcqs: McqDeck[];
}): QuestLaunchPlan {
  const { quest, step, resources, notes, flashcards, mcqs } = params;
  const parsedHint = parseStepTargetHint(step.targetHint);

  let primary: QuestLaunchIntent | null = null;

  if (step.targetKind === 'note' || step.targetKind === 'a4') {
    const note = notes.find((n) => !n.trashed && n.id === step.targetId);
    if (note) {
      primary = {
        kind: step.targetKind === 'a4' ? 'a4' : 'note',
        entityId: note.id,
        title: note.title || step.title,
        subjectId: note.subjectId || quest.subjectId,
        topicId: note.topicId || quest.topicId,
      };
    }
  } else if (step.targetKind === 'flashcard') {
    const deck = flashcards.find((d) => !d.trashed && d.id === step.targetId);
    if (deck) {
      primary = {
        kind: 'flashcard',
        entityId: deck.id,
        title: deck.title,
        subjectId: deck.subjectId || quest.subjectId,
        topicId: deck.topicId || quest.topicId,
      };
    }
  } else if (step.targetKind === 'mcq') {
    const deck = mcqs.find((d) => !d.trashed && d.id === step.targetId);
    if (deck) {
      primary = {
        kind: 'mcq',
        entityId: deck.id,
        title: deck.title,
        subjectId: deck.subjectId || quest.subjectId,
        topicId: deck.topicId || quest.topicId,
      };
    }
  } else if (step.targetKind === 'resource' && step.targetId) {
    const res = resources.find((r) => !r.trashed && r.id === step.targetId);
    if (res) {
      const target = resolveResourceToCanvasTarget(res);
      primary = {
        kind: target.kind,
        entityId: target.entityId,
        title: res.title,
        url: res.url,
        subjectId: res.subjectId || quest.subjectId,
        topicId: res.topicId || quest.topicId,
        ...(parsedHint.docPage && target.kind === 'doc'
          ? { viewStatePatch: { docPage: parsedHint.docPage } }
          : {}),
        ...(typeof parsedHint.seekSeconds === 'number' && target.kind === 'youtube'
          ? { seekSeconds: parsedHint.seekSeconds }
          : {}),
      };
    }
  } else if (step.targetKind === 'url' && step.url) {
    const kind: CanvasTabKind = step.kind === 'watch' ? 'youtube' : 'web';
    primary = {
      kind,
      entityId: step.targetId || `quest-url-${step.id}`,
      title: step.title,
      url: step.url,
      subjectId: quest.subjectId,
      topicId: quest.topicId,
      ...(typeof parsedHint.seekSeconds === 'number' && kind === 'youtube'
        ? { seekSeconds: parsedHint.seekSeconds }
        : {}),
    };
  }

  let companion: QuestLaunchIntent | null = null;
  if (
    quest.autoPairCompanion !== false &&
    step.companionNoteId &&
    step.companionMode !== 'none' &&
    !(primary && (primary.kind === 'note' || primary.kind === 'a4') && primary.entityId === step.companionNoteId)
  ) {
    const compNote = notes.find((n) => !n.trashed && n.id === step.companionNoteId);
    if (compNote) {
      companion = {
        kind: step.companionMode === 'a4' ? 'a4' : 'note',
        entityId: compNote.id,
        title:
          step.companionMode === 'a4'
            ? `${compNote.title || 'Note'} (A4 Sheet)`
            : compNote.title || 'Companion Note',
        subjectId: compNote.subjectId || quest.subjectId,
        topicId: compNote.topicId || quest.topicId,
      };
    }
  }

  return {
    primary,
    companion,
    instructions: step.instructions,
  };
}
