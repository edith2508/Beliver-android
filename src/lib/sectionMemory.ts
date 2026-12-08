import type {
  AiThinkingMode,
  StudioSourcePayload,
} from './aiClient';
import type { StudioSourceItem } from './studyStudioEngine';
import type {
  A4StrokeTool,
  DifficultyLevel,
  ExamEvaluationResult,
  ExamPaperSpec,
  NoteReviewStage,
  NoteTemplateItem,
  RevisionHorizonMode,
  RevisionScopeType,
  StudyStudioToolId,
  SubjectColorKey,
  WeightagePriority,
  WorkspaceSection,
} from '../types/study';

export const CANVAS_IDLE_HIBERNATE_MS = 45_000;

export interface ScrollPositionMemory {
  top: number;
  left: number;
}

export interface BriefSectionMemory {
  radarFilter: 'all' | 'revisions' | 'study' | 'weak' | 'upcoming';
  vaultTab: 'notes' | 'docs' | 'cards' | 'mcqs';
  selectedHeatmapDay: string;
  chartsExpanded: boolean;
}

export type SyllabusOpenedWindow =
  | 'none'
  | 'add-subject'
  | 'add-topic'
  | 'edit-topic'
  | 'revision-planner'
  | 'topic-links';

export interface SyllabusSectionMemory {
  subjectFilter: string;
  statusFilter: 'all' | 'pending' | 'completed' | 'due';
  bundleMode: boolean;
  selectedBundleIds: string[];
  daysToShow: number;
  overdueExpanded: boolean;
  monthGridOpen: boolean;
  calMonth: { year: number; month: number } | null;
  rightFilter: 'all' | 'study' | 'revision' | 'subject' | 'history';
  dateJumpFilter: string;
  openedWindow: SyllabusOpenedWindow;
  editingTopicId: string | null;
  topicLinksModalTopicId: string | null;
  newSubDraft?: {
    name: string;
    code: string;
    examDate: string;
    color: SubjectColorKey;
  };
  newTopicDraft?: {
    subjectId: string;
    unit: string;
    chapter: string;
    hours: number;
    weightage: WeightagePriority;
    difficulty: DifficultyLevel;
    assignedDate: string;
  };
  revisionDraft?: {
    scope: RevisionScopeType;
    subjectId: string;
    topicId: string;
    intervalsText: string;
    horizonMode: RevisionHorizonMode;
    horizonCount: number;
    horizonCustomDate: string;
  };
}

export interface ResourcesSectionMemory {
  activeTab: string;
  search: string;
  searchAllSubjects: boolean;
  kindFilter: 'all' | 'youtube' | 'drive' | 'docs' | 'practice' | 'web';
  centerOpen: boolean;
  centerMode: 'upload' | 'url';
  centerSubjectId: string;
  centerTopicId: string;
  centerTagsText: string;
  linkTitle: string;
  linkUrl: string;
  editingResId: string | null;
  editTagsText: string;
}

export interface CanvasRunnerMemory {
  index?: number;
  filter?: string;
  flipped?: boolean;
  mode?: 'practice' | 'exam';
  negativeMarking?: boolean;
  examSubmitted?: boolean;
  secondsElapsed?: number;
  timerAnchorMs?: number;
  slideIdx?: number;
  showNotes?: boolean;
  zoom?: number;
  collapsedIds?: string[];
  selectedNodeId?: string;
}

export interface CanvasSectionMemory {
  questBarOpen: boolean;
  questRailOpen: boolean;
  questRailTab: 'quest' | 'bridge';
  questStudioOpen: boolean;
  openCanvasOverview: boolean;
  activeQuestId: string | null;
  aiPanelOpen: boolean;
  snapshotsModalOpen: boolean;
  syncModalOpen: boolean;
  desksModalOpen: boolean;
  stickiesVisible: boolean;
  launchpadQuery: string;
  launchpadFilterKind: string;
  runners: Record<string, CanvasRunnerMemory>;
}

export interface NoteEditorWindowMemory {
  formatBarOpen?: boolean;
  ttsBarOpen?: boolean;
  findOpen?: boolean;
  findQuery?: string;
  replaceQuery?: string;
  findMatchCase?: boolean;
  diagramModalOpen?: boolean;
  editingMermaidSource?: string;
  a4ModalOpen?: boolean;
  shieldOpen?: boolean;
  outlineDrawerOpen?: boolean;
  activeOutlineIndex?: number;
  sourcesOpen?: boolean;
  focusWritingMode?: boolean;
  sketchPadOpen?: boolean;
  aiAssistOpen?: boolean;
  aiAssistInitialAction?: string;
}

export interface A4StudioWindowMemory {
  pageIndex?: number;
  pageViewMode?: 'single' | 'unlimited';
  tool?: A4StrokeTool | 'text' | 'sticky' | 'formula' | 'step';
  eraserMode?: 'area' | 'stroke';
  color?: string;
  width?: number;
  strokeOpacity?: number;
  dash?: 'solid' | 'dashed' | 'dotted';
  filled?: boolean;
  toolsExpanded?: boolean;
  zenFocus?: boolean;
  snapGrid?: boolean;
  autoShapeSnap?: boolean;
  pagesDeckOpen?: boolean;
  zoom?: number;
}

export interface NotesSectionMemory {
  selectedNoteId: string | null;
  search: string;
  subjectFilter: string;
  topicFilter: string;
  viewMode: 'active' | NoteReviewStage | 'starred' | 'trash';
  railCollapsed: boolean;
  railWidth: number;
  inboxOpen: boolean;
  captureText: string;
  captureUrl: string;
  captureTitle: string;
  templatesOpen: boolean;
  templateCategory: 'all' | NoteTemplateItem['category'];
  multiSelectMode: boolean;
  selectedForCanvasIds: string[];
  splitNoteId: string | null;
  splitRatio: number;
  compactListOpen: boolean;
  editors: Record<string, NoteEditorWindowMemory>;
  a4Studios: Record<string, A4StudioWindowMemory>;
}

export interface StudyStudioMemory {
  subjectId: string;
  selectedTopicId: string;
  manualTopicText: string;
  sources: StudioSourceItem[];
  selectedTool: StudyStudioToolId;
  itemCount: number;
  thinkingMode: AiThinkingMode;
  customInstruction: string;
  sessionArtifactIds: string[];
  pickerOpen: boolean;
  pickerQuery: string;
  urlInputOpen: boolean;
  urlDraft: string;
  urlTitleDraft: string;
}

export interface ExamProMemory {
  subjectId: string;
  totalMarks: number;
  examModel: 'full' | 'chapter';
  ratio: string;
  difficulty: string;
  selectedTopicIds: string[];
  focusTopics: string;
  thinkingMode: AiThinkingMode;
  negativeMarking: boolean;
  examSources: Array<StudioSourcePayload & { id: string }>;
  paper: ExamPaperSpec | null;
  examMode: 'practice' | 'exam';
  sectionASubmitted: boolean;
  mcqAnswers: Record<number, string>;
  digitalAnswers: Record<string, string>;
  flaggedKeys: Record<string, boolean>;
  expandedRubrics: Record<number, boolean>;
  evaluation: ExamEvaluationResult | null;
  savedResourceId: string | null;
  secondsLeft: number;
  timerRunning: boolean;
  timerAnchorMs: number;
}

export interface PracticeSectionMemory {
  studioTab: 'studio' | 'exam-pro';
  studio?: Partial<StudyStudioMemory>;
  examPro?: Partial<ExamProMemory>;
}

export interface SectionMemorySnapshot {
  version: 1;
  activeSection: WorkspaceSection;
  scroll: Record<string, ScrollPositionMemory>;
  brief: BriefSectionMemory;
  syllabus: SyllabusSectionMemory;
  resources: ResourcesSectionMemory;
  canvas: CanvasSectionMemory;
  notes: NotesSectionMemory;
  practice: PracticeSectionMemory;
}

export function createDefaultSectionMemory(): SectionMemorySnapshot {
  return {
    version: 1,
    activeSection: 'brief',
    scroll: {},
    brief: {
      radarFilter: 'all',
      vaultTab: 'notes',
      selectedHeatmapDay: '',
      chartsExpanded: true,
    },
    syllabus: {
      subjectFilter: '',
      statusFilter: 'all',
      bundleMode: false,
      selectedBundleIds: [],
      daysToShow: 30,
      overdueExpanded: false,
      monthGridOpen: false,
      calMonth: null,
      rightFilter: 'all',
      dateJumpFilter: '',
      openedWindow: 'none',
      editingTopicId: null,
      topicLinksModalTopicId: null,
    },
    resources: {
      activeTab: '',
      search: '',
      searchAllSubjects: false,
      kindFilter: 'all',
      centerOpen: false,
      centerMode: 'upload',
      centerSubjectId: '',
      centerTopicId: '',
      centerTagsText: '',
      linkTitle: '',
      linkUrl: '',
      editingResId: null,
      editTagsText: '',
    },
    canvas: {
      questBarOpen: false,
      questRailOpen: true,
      questRailTab: 'quest',
      questStudioOpen: false,
      openCanvasOverview: false,
      activeQuestId: null,
      aiPanelOpen: false,
      snapshotsModalOpen: false,
      syncModalOpen: false,
      desksModalOpen: false,
      stickiesVisible: false,
      launchpadQuery: '',
      launchpadFilterKind: 'all',
      runners: {},
    },
    notes: {
      selectedNoteId: null,
      search: '',
      subjectFilter: 'all',
      topicFilter: 'all',
      viewMode: 'active',
      railCollapsed: false,
      railWidth: 296,
      inboxOpen: false,
      captureText: '',
      captureUrl: '',
      captureTitle: '',
      templatesOpen: false,
      templateCategory: 'all',
      multiSelectMode: false,
      selectedForCanvasIds: [],
      splitNoteId: null,
      splitRatio: 52,
      compactListOpen: false,
      editors: {},
      a4Studios: {},
    },
    practice: {
      studioTab: 'studio',
    },
  };
}

const VALID_SECTIONS = new Set<WorkspaceSection>([
  'brief',
  'syllabus',
  'resources',
  'canvas',
  'notes',
  'practice',
]);

export function sanitizeSectionMemory(raw: unknown): SectionMemorySnapshot {
  const base = createDefaultSectionMemory();
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as Partial<SectionMemorySnapshot>;

  const activeSection: WorkspaceSection = VALID_SECTIONS.has(r.activeSection as WorkspaceSection)
    ? (r.activeSection as WorkspaceSection)
    : base.activeSection;

  const scroll: Record<string, ScrollPositionMemory> = {};
  if (r.scroll && typeof r.scroll === 'object') {
    for (const [k, v] of Object.entries(r.scroll)) {
      if (v && typeof v === 'object') {
        const top = Number((v as ScrollPositionMemory).top);
        const left = Number((v as ScrollPositionMemory).left);
        scroll[k] = {
          top: Number.isFinite(top) && top > 0 ? Math.round(top) : 0,
          left: Number.isFinite(left) && left > 0 ? Math.round(left) : 0,
        };
      }
    }
  }

  return {
    version: 1,
    activeSection,
    scroll,
    brief: { ...base.brief, ...(r.brief && typeof r.brief === 'object' ? r.brief : {}) },
    syllabus: { ...base.syllabus, ...(r.syllabus && typeof r.syllabus === 'object' ? r.syllabus : {}) },
    resources: { ...base.resources, ...(r.resources && typeof r.resources === 'object' ? r.resources : {}) },
    canvas: {
      ...base.canvas,
      ...(r.canvas && typeof r.canvas === 'object' ? r.canvas : {}),
      runners: {
        ...(r.canvas?.runners && typeof r.canvas.runners === 'object' ? r.canvas.runners : {}),
      },
    },
    notes: {
      ...base.notes,
      ...(r.notes && typeof r.notes === 'object' ? r.notes : {}),
      editors: {
        ...(r.notes?.editors && typeof r.notes.editors === 'object' ? r.notes.editors : {}),
      },
      a4Studios: {
        ...(r.notes?.a4Studios && typeof r.notes.a4Studios === 'object' ? r.notes.a4Studios : {}),
      },
    },
    practice: {
      ...base.practice,
      ...(r.practice && typeof r.practice === 'object' ? r.practice : {}),
      studioTab: r.practice?.studioTab === 'exam-pro' ? 'exam-pro' : 'studio',
    },
  };
}

/**
 * Computes exact remaining countdown seconds when returning to Exam Studio Pro
 * without running a background 1Hz timer while unmounted.
 */
export function computeResumedCountdownSeconds(params: {
  secondsLeft: number;
  wasRunning: boolean;
  leftAtEpochMs: number;
  nowEpochMs?: number;
}): { secondsLeft: number; shouldRun: boolean } {
  const safeLeft = Math.max(0, Math.round(Number(params.secondsLeft) || 0));
  if (!params.wasRunning || safeLeft <= 0) {
    return { secondsLeft: safeLeft, shouldRun: false };
  }
  const now = typeof params.nowEpochMs === 'number' ? params.nowEpochMs : Date.now();
  const anchor = Number(params.leftAtEpochMs) || now;
  const elapsedSecs = Math.max(0, Math.floor((now - anchor) / 1000));
  const next = Math.max(0, safeLeft - elapsedSecs);
  return {
    secondsLeft: next,
    shouldRun: next > 0,
  };
}

/**
 * Low-power keep-alive decision for heavy Canvas Studies view:
 * stays warm for quick flips (< 45s) so PDFs don't re-decode on every quick check,
 * then hibernates cleanly (unmounts DOM & releases PDF bitmaps) after prolonged idle away.
 */
export function computeCanvasRetentionDecision(params: {
  activeSection: WorkspaceSection;
  hasMountedOnce: boolean;
  hiddenSinceMs: number | null;
  nowMs: number;
  hibernateAfterMs?: number;
}): { keepMounted: boolean; visible: boolean; remainingWarmMs: number } {
  if (params.activeSection === 'canvas') {
    return { keepMounted: true, visible: true, remainingWarmMs: 0 };
  }
  if (!params.hasMountedOnce) {
    return { keepMounted: false, visible: false, remainingWarmMs: 0 };
  }
  const threshold = params.hibernateAfterMs ?? CANVAS_IDLE_HIBERNATE_MS;
  const hiddenAt = params.hiddenSinceMs ?? params.nowMs;
  const elapsed = Math.max(0, params.nowMs - hiddenAt);
  if (elapsed >= threshold) {
    return { keepMounted: false, visible: false, remainingWarmMs: 0 };
  }
  return {
    keepMounted: true,
    visible: false,
    remainingWarmMs: threshold - elapsed,
  };
}

/**
 * Caps heavy source text extracts before persisting to IndexedDB so UI memory stays
 * fast and storage footprint stays lightweight on mobile/low-power devices.
 */
export function compactSectionMemoryForStorage(snapshot: SectionMemorySnapshot): SectionMemorySnapshot {
  const MAX_CONTENT_CHARS = 18_000;
  const next: SectionMemorySnapshot = {
    ...snapshot,
    scroll: { ...snapshot.scroll },
    brief: { ...snapshot.brief },
    syllabus: { ...snapshot.syllabus },
    resources: { ...snapshot.resources },
    canvas: { ...snapshot.canvas, runners: { ...snapshot.canvas.runners } },
    notes: {
      ...snapshot.notes,
      editors: { ...snapshot.notes.editors },
      a4Studios: { ...snapshot.notes.a4Studios },
    },
    practice: { ...snapshot.practice },
  };

  if (next.practice.studio?.sources) {
    next.practice.studio = {
      ...next.practice.studio,
      sources: next.practice.studio.sources.map((s) =>
        s.content.length > MAX_CONTENT_CHARS
          ? { ...s, content: s.content.slice(0, MAX_CONTENT_CHARS) }
          : s
      ),
    };
  }

  if (next.practice.examPro?.examSources) {
    next.practice.examPro = {
      ...next.practice.examPro,
      examSources: next.practice.examPro.examSources.map((s) =>
        s.content.length > MAX_CONTENT_CHARS
          ? { ...s, content: s.content.slice(0, MAX_CONTENT_CHARS) }
          : s
      ),
    };
  }

  return next;
}

/* -------------------------------------------------------------------------- */
/* Synchronous In-Memory Store + Coalesced Persistence Bridge                 */
/* -------------------------------------------------------------------------- */

let memoryStore: SectionMemorySnapshot = createDefaultSectionMemory();
let persistHook: ((snapshot: SectionMemorySnapshot) => void) | null = null;

export function setSectionMemoryPersistHook(hook: ((snapshot: SectionMemorySnapshot) => void) | null): void {
  persistHook = hook;
}

function notifyPersist(): void {
  if (persistHook) {
    persistHook(memoryStore);
  }
}

export function getSectionMemory(): SectionMemorySnapshot {
  return memoryStore;
}

export function hydrateSectionMemory(raw: unknown): SectionMemorySnapshot {
  memoryStore = sanitizeSectionMemory(raw);
  return memoryStore;
}

export function patchSectionMemory<K extends keyof Omit<SectionMemorySnapshot, 'version'>>(
  section: K,
  patch: Partial<SectionMemorySnapshot[K]> | SectionMemorySnapshot[K]
): void {
  if (section === 'activeSection') {
    const sec = patch as WorkspaceSection;
    if (memoryStore.activeSection === sec) return;
    memoryStore = { ...memoryStore, activeSection: sec };
    notifyPersist();
    return;
  }
  const current = memoryStore[section];
  if (current && typeof current === 'object' && patch && typeof patch === 'object') {
    memoryStore = {
      ...memoryStore,
      [section]: { ...current, ...patch },
    };
    notifyPersist();
  }
}

export function patchNoteEditorMemory(noteKey: string, patch: Partial<NoteEditorWindowMemory>): void {
  const prev = memoryStore.notes.editors[noteKey] || {};
  memoryStore = {
    ...memoryStore,
    notes: {
      ...memoryStore.notes,
      editors: {
        ...memoryStore.notes.editors,
        [noteKey]: { ...prev, ...patch },
      },
    },
  };
  notifyPersist();
}

export function getNoteEditorMemory(noteKey: string): NoteEditorWindowMemory {
  return memoryStore.notes.editors[noteKey] || {};
}

export function patchA4StudioMemory(noteId: string, patch: Partial<A4StudioWindowMemory>): void {
  const prev = memoryStore.notes.a4Studios[noteId] || {};
  memoryStore = {
    ...memoryStore,
    notes: {
      ...memoryStore.notes,
      a4Studios: {
        ...memoryStore.notes.a4Studios,
        [noteId]: { ...prev, ...patch },
      },
    },
  };
  notifyPersist();
}

export function getA4StudioMemory(noteId: string): A4StudioWindowMemory {
  return memoryStore.notes.a4Studios[noteId] || {};
}

export function patchCanvasRunnerMemory(key: string, patch: Partial<CanvasRunnerMemory>): void {
  const prev = memoryStore.canvas.runners[key] || {};
  memoryStore = {
    ...memoryStore,
    canvas: {
      ...memoryStore.canvas,
      runners: {
        ...memoryStore.canvas.runners,
        [key]: { ...prev, ...patch },
      },
    },
  };
  notifyPersist();
}

export function getCanvasRunnerMemory(key: string): CanvasRunnerMemory {
  return memoryStore.canvas.runners[key] || {};
}

export function getScrollMemory(key: string): ScrollPositionMemory {
  return memoryStore.scroll[key] || { top: 0, left: 0 };
}

export function setScrollMemory(key: string, top: number, left = 0): void {
  const safeTop = Math.max(0, Math.round(top));
  const safeLeft = Math.max(0, Math.round(left));
  const prev = memoryStore.scroll[key];
  if (prev && prev.top === safeTop && prev.left === safeLeft) return;
  memoryStore = {
    ...memoryStore,
    scroll: {
      ...memoryStore.scroll,
      [key]: { top: safeTop, left: safeLeft },
    },
  };
  notifyPersist();
}
