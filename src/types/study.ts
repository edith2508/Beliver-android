export type WorkspaceSection =
  | 'brief'
  | 'syllabus'
  | 'resources'
  | 'canvas'
  | 'notes'
  | 'practice';

export type ThemeCatalogId =
  | 'obsidian'
  | 'light'
  | 'midnight'
  | 'forest'
  | 'nord'
  | 'sepia'
  | 'amethyst'
  | 'crimson';

export type AccentTheme = ThemeCatalogId;

export type SubjectColorKey =
  | 'indigo'
  | 'emerald'
  | 'rose'
  | 'amber'
  | 'cyan'
  | 'purple'
  | 'blue'
  | 'fuchsia';

export type WeightagePriority = 'A' | 'B' | 'C';
export type DifficultyLevel = 'light' | 'medium' | 'hard';
export type TopicConfidence = 'struggled' | 'good' | 'mastered';
export type NoteReviewStage = 'unread' | 'summarized' | 'revised' | 'exam-ready';

export type PaperStyleId =
  | 'paper-mode-blank'
  | 'paper-mode-dots'
  | 'paper-mode-grid'
  | 'paper-mode-fine-grid'
  | 'paper-mode-lines'
  | 'paper-mode-wide-lines'
  | 'paper-mode-cornell'
  | 'paper-mode-isometric';

export interface Subject {
  id: string;
  name: string;
  code: string;
  examDate: string; // YYYY-MM-DD or ''
  colorTheme?: SubjectColorKey;
  customColor?: string;
}

export interface RevisionLogEntry {
  date: string; // YYYY-MM-DD
  confidence: TopicConfidence;
  cycleIndex: number;
}

export interface SyllabusTopic {
  id: string;
  subjectId: string;
  unit: string;
  chapter: string;
  hours: number;
  weightage: WeightagePriority;
  difficulty: DifficultyLevel;
  assignedDate: string; // YYYY-MM-DD manual planned study date (pre-completion)
  completed: boolean;
  completionDate: string; // YYYY-MM-DD
  revisionLevel: number;
  revisionDates: string[]; // Computed upcoming revision YYYY-MM-DD dates
  lastConfidence?: TopicConfidence;
  revisionHistory: RevisionLogEntry[];
}

export type RevisionScopeType = 'global' | 'subject' | 'bundle' | 'topic';
export type RevisionHorizonMode = 'exam_date' | 'max_count' | 'custom_date' | 'exact_list';

export interface RevisionRuleBundle {
  id: string;
  name: string;
  subjectId: string;
  topicIds: string[];
  intervals: number[]; // Gap days after previous revision e.g. [1, 3, 7, 7]
}

export interface RevisionScheduleConfig {
  globalIntervals: number[];
  subjectIntervals: Record<string, number[]>; // subjectId -> intervals
  bundles: RevisionRuleBundle[];
  topicIntervals: Record<string, number[]>; // topicId -> intervals
  dailyRevisionCap: number; // max revisions allowed per calendar day
  dailyStudyHours: number; // default daily study capacity
  offWeekdays: number[]; // 0 = Sun ... 6 = Sat
  examCutoffDate: string; // YYYY-MM-DD
  horizonMode?: RevisionHorizonMode;
  horizonCount?: number;
  horizonCustomDate?: string;
  skipOffWeekdaysForRevisions?: boolean;
}

export type StudyStudioToolId =
  | 'flashcards'
  | 'mcqs'
  | 'quiz'
  | 'mindmap'
  | 'slides'
  | 'cheatsheet';

export type ResourceKind =
  | 'pdf'
  | 'image'
  | 'doc'
  | 'youtube'
  | 'drive'
  | 'web'
  | StudyStudioToolId;

export interface StudyQuizQuestion {
  id: string;
  questionType: 'mcq' | 'true-false' | 'short';
  prompt: string;
  options?: string[];
  correctAnswer: string;
  explanation: string;
  userAnswer?: string;
}

export interface StudyQuizArtifact {
  toolType: 'quiz';
  title: string;
  subjectName: string;
  topicName: string;
  questions: StudyQuizQuestion[];
  submitted?: boolean;
}

export interface StudyMindMapNode {
  id: string;
  label: string;
  summary?: string;
  color?: string;
  children?: StudyMindMapNode[];
}

export interface StudyMindMapArtifact {
  toolType: 'mindmap';
  title: string;
  subtitle?: string;
  root: StudyMindMapNode;
}

export interface StudySlideItem {
  slideNumber: number;
  title: string;
  bullets: string[];
  keyTakeaway: string;
  speakerNotes?: string;
}

export interface StudySlidesArtifact {
  toolType: 'slides';
  title: string;
  subtitle?: string;
  slides: StudySlideItem[];
}

export interface StudyCheatSheetSection {
  heading: string;
  points: string[];
  formulas?: string[];
  examTraps?: string[];
}

export interface StudyCheatSheetArtifact {
  toolType: 'cheatsheet';
  title: string;
  subtitle?: string;
  sections: StudyCheatSheetSection[];
}

export type StudyToolArtifactPayload =
  | StudyQuizArtifact
  | StudyMindMapArtifact
  | StudySlidesArtifact
  | StudyCheatSheetArtifact;

export type DocAnnotationKind = 'highlight' | 'area' | 'underline' | 'ink' | 'sticky' | 'comment';

export interface PdfHighlightAnnotation {
  id: string;
  page: number;
  kind?: DocAnnotationKind;
  xPct: number;
  yPct: number;
  wPct: number;
  hPct: number;
  pointsPct?: Array<{ x: number; y: number }>;
  color: string;
  excerptText?: string;
  noteText?: string;
  relatedNoteId?: string;
  createdAt?: number;
}

export interface StudyResource {
  id: string;
  title: string;
  kind: ResourceKind;
  subjectId: string; // '' = general overall
  topicId: string; // '' = subject-level or overall
  url: string; // For youtube / drive / web
  mimeType?: string;
  fileSizeBytes?: number;
  dataUrl?: string; // Base64 data URL for uploaded PDF/image/text docs
  extractedText?: string; // Extracted text for search & AI context grounding
  linkedEntityId?: string; // Linked FlashcardDeck or McqDeck ID when kind is 'flashcards' | 'mcqs'
  toolPayload?: StudyToolArtifactPayload; // Structured payload for quiz | mindmap | slides | cheatsheet
  annotations?: PdfHighlightAnnotation[];
  pinned: boolean;
  tags: string[];
  trashed?: boolean;
  trashedAt?: number;
  createdAt: number;
  updatedAt: number;
}

export type A4StrokeTool =
  | 'select'
  | 'lasso'
  | 'pan'
  | 'pen'
  | 'fountain'
  | 'pencil'
  | 'marker'
  | 'highlighter'
  | 'laser'
  | 'eraser'
  | 'line'
  | 'arrow'
  | 'darrow'
  | 'curve'
  | 'angle'
  | 'rect'
  | 'rrect'
  | 'circle'
  | 'triangle'
  | 'diamond'
  | 'star'
  | 'check'
  | 'cross'
  | 'brace'
  | 'callout'
  | 'axes';

export interface A4Stroke {
  id: string;
  tool: A4StrokeTool;
  color: string;
  width: number;
  dash?: 'solid' | 'dashed' | 'dotted';
  filled?: boolean;
  rotation?: number; // degrees for editable shapes & symbols
  label?: string; // optional editable text label on shapes/symbols
  opacity?: number; // 0.1..1
  points: Array<{ x: number; y: number; p?: number }>;
}

export interface A4TextItem {
  id: string;
  kind: 'text' | 'sticky' | 'formula' | 'stamp' | 'step';
  x: number;
  y: number;
  header?: string;
  text: string;
  fontSize: number;
  color: string;
}

export type A4TemplateId =
  | 'ruled'
  | 'blank'
  | 'grid'
  | 'dotted'
  | 'cornell'
  | 'legal'
  | 'isometric'
  | 'ledger';

export type A4PaperTint = 'white' | 'cream' | 'ice' | 'mint';

export interface A4Page {
  id: string;
  background: 'blank' | 'lined' | 'grid' | 'dots';
  template?: A4TemplateId;
  paperTint?: A4PaperTint;
  orientation?: 'portrait' | 'landscape';
  strokes: A4Stroke[];
  textItems?: A4TextItem[];
}

export interface NoteSnapshot {
  id: string;
  ts: number;
  reason: string;
  title: string;
  contentHtml: string;
}

export type NoteAccentColor = 'default' | 'red' | 'blue' | 'green' | 'yellow';

export interface NoteSourceRef {
  id: string;
  kind: 'resource' | 'url' | 'youtube' | 'note' | 'manual';
  title: string;
  entityId?: string;
  url?: string;
  pageOrSec?: number;
  excerpt?: string;
  addedAt: number;
}

export interface NoteQuickCapture {
  id: string;
  kind: 'text' | 'url' | 'excerpt';
  text: string;
  url?: string;
  sourceTitle?: string;
  subjectId?: string;
  topicId?: string;
  createdAt: number;
}

export interface NoteTemplateItem {
  id: string;
  name: string;
  category: 'academic' | 'revision' | 'research' | 'custom';
  description: string;
  paperStyle?: PaperStyleId;
  contentHtml: string;
  isBuiltin?: boolean;
  createdAt?: number;
}

export interface StudyNote {
  id: string;
  title: string;
  contentHtml: string;
  plainText: string;
  subjectId: string;
  topicId: string;
  paperStyle: PaperStyleId;
  color?: NoteAccentColor;
  reminder?: string; // ISO datetime-local YYYY-MM-DDTHH:mm
  fontSize?: 'sm' | 'base' | 'lg' | number;
  reviewStage?: NoteReviewStage;
  locked?: boolean;
  snapshots?: NoteSnapshot[];
  linkedNoteIds?: string[];
  sources?: NoteSourceRef[];
  templateId?: string;
  starred: boolean;
  pinned: boolean;
  archived: boolean;
  trashed: boolean;
  trashedAt?: number;
  updatedAt: number;
}

export interface NoteA4SheetRecord {
  noteId: string;
  pages: A4Page[];
  updatedAt: number;
}

export type FlashcardRating = 'again' | 'hard' | 'good' | 'easy';

export interface FlashcardItem {
  id: string;
  question: string;
  answer: string;
  keyConceptTag?: string;
  examTip?: string;
  sourceCitation?: string;
  rating?: FlashcardRating;
  intervalDays: number;
  easeFactor: number;
  repetitions: number;
  nextDueDate: string; // YYYY-MM-DD
  lastReviewedAt?: number;
}

export interface FlashcardDeck {
  id: string;
  title: string;
  subjectId: string;
  topicId: string;
  cards: FlashcardItem[];
  trashed?: boolean;
  trashedAt?: number;
  updatedAt: number;
}

export interface McqQuestionItem {
  id: string;
  caseScenario: string;
  question: string;
  options: string[];
  correctAnswer: string;
  explanation: string;
  selectedOption?: string;
  bookmarked?: boolean;
  attemptedWrongOnce?: boolean;
}

export interface McqDeck {
  id: string;
  title: string;
  subjectId: string;
  topicId: string;
  questions: McqQuestionItem[];
  trashed?: boolean;
  trashedAt?: number;
  updatedAt: number;
}

export type RecycleBinEntityKind = 'resource' | 'note' | 'flashcard' | 'mcq' | 'board' | 'quest';

export interface RecycleBinItem {
  id: string;
  entityKind: RecycleBinEntityKind;
  subKind: string;
  title: string;
  subtitle: string;
  subjectId: string;
  subjectCode?: string;
  topicId: string;
  trashedAt: number;
  a4PageCount?: number;
}

export type CanvasTabKind =
  | 'launchpad'
  | 'note'
  | 'doc'
  | 'youtube'
  | 'web'
  | 'a4'
  | 'spatial'
  | 'flashcard'
  | 'mcq'
  | 'quiz'
  | 'mindmap'
  | 'slides'
  | 'cheatsheet';

export type CanvasLaunchDestination =
  | 'active-pane'
  | 'new-pane'
  | 'floating'
  | 'new-tab'
  | 'supporting'
  | 'split'
  | 'extended';

export type CanvasExtendedWing = 'left' | 'right' | 'top' | 'bottom';

export interface CanvasExtendedWindow {
  tabId: string;
  wing: CanvasExtendedWing;
  order: number;
  w: number;
  h: number;
  virtualX?: number;
  virtualY?: number;
  lastUpdatedAt?: number;
}

export interface CanvasVirtualViewport {
  offsetX: number;
  offsetY: number;
  activeWing: 'center' | CanvasExtendedWing;
  focusedExtendedTabId?: string | null;
}

export interface CanvasWindowMetric {
  w: number;
  h: number;
  lastRegion?: 'stage' | 'extended' | 'floating' | 'supporting' | 'spatial';
  updatedAt?: number;
}

export type CanvasPresentationMode = 'focus' | 'split' | 'freeform';

export interface CanvasSplitLeafNode {
  id: string;
  type: 'leaf';
  tabId: string | null;
}

export interface CanvasSplitBranchNode {
  id: string;
  type: 'branch';
  direction: 'row' | 'col'; // 'row' = side-by-side columns, 'col' = top-bottom stacked rows
  ratio: number; // percentage 10..90 allocated to children[0]
  children: [CanvasSplitNode, CanvasSplitNode];
}

export type CanvasSplitNode = CanvasSplitLeafNode | CanvasSplitBranchNode;

export interface CanvasArrangementSuggestion {
  id: string;
  label: string;
  description: string;
  presentationMode: CanvasPresentationMode;
  splitTree: CanvasSplitNode;
  supportingTabIds: string[];
  floatingTabIds: string[];
}

export type CanvasTabGroupBy = 'none' | 'subject' | 'topic' | 'type';

export type CanvasAudioPolicy = 'pause-others' | 'allow-all' | 'floating-only';

export interface CanvasVideoCheckpoint {
  id: string;
  seconds: number;
  label: string;
  note?: string;
  isChapter?: boolean;
}

export interface CanvasTab {
  id: string;
  kind: CanvasTabKind;
  title: string;
  entityId: string; // noteId, resourceId, deckId, boardId, 'launchpad', or custom URL id
  url?: string; // used for youtube/drive links
  pinned?: boolean;
  subjectId?: string;
  topicId?: string;
  temporary?: boolean;
  videoBookmarks?: CanvasVideoCheckpoint[];
  dirty?: boolean;
}

export type CanvasLayoutMode =
  | 'single'
  | 'dual-v'
  | 'dual-h'
  | 'triple-col'
  | 'triple-row'
  | 'triple'
  | 'oneplus-focus'
  | 'quad';

export interface CanvasQuadRatios {
  colPct: number;
  leftRowPct: number;
  rightRowPct: number;
}

export interface CanvasFloatingWindow {
  tabId: string;
  x: number;
  y: number;
  w: number;
  h: number;
  zIndex: number;
  minimized?: boolean;
  maximized?: boolean;
  prevRect?: { x: number; y: number; w: number; h: number };
  autoFloatedVideo?: boolean;
  opacity?: number; // 0.35 .. 1.0 adjustable transparency
  pinnedOnTop?: boolean;
  compactMode?: boolean;
  groupId?: string;
}

export interface CanvasTabViewState {
  scrollTop?: number;
  docPage?: number;
  docZoom?: number;
  docFitMode?: 'width' | 'page' | 'actual' | 'custom';
  docScrollX?: number;
  docScrollY?: number;
  annotationsVisible?: boolean;
  fcIndex?: number;
  fcFilter?: 'all' | 'due' | 'mastered';
  mcqIndex?: number;
  mcqMode?: 'practice' | 'exam';
  a4PageIdx?: number;
  a4Zoom?: number;
  webHistory?: string[];
  webHistoryIndex?: number;
}

export interface CanvasVideoSessionState {
  key: string;
  tabId?: string;
  seconds: number;
  durationSec?: number;
  playbackRate?: number;
  muted?: boolean;
  volume?: number;
  playbackState?: 'playing' | 'paused' | 'ended';
  lastUpdatedAt?: number;
}

export type CanvasWorkspaceTemplateId =
  | 'reading'
  | 'lecture'
  | 'practice'
  | 'research'
  | 'revision'
  | 'custom';

export interface CanvasSavedWorkspacePreset {
  id: string;
  name: string;
  createdAt: number;
  updatedAt?: number;
  templateId?: CanvasWorkspaceTemplateId;
  layoutMode: CanvasLayoutMode;
  paneTabIds: Array<string | null>;
  splitRatio: number;
  secondarySplitRatio?: number;
  tripleLayoutOrientation?: 'left-stack' | 'right-stack';
  quadRatios?: CanvasQuadRatios;
  floatingTabIds?: string[];
  floatingWindows?: CanvasFloatingWindow[];
  dockedTabIds?: string[];
  savedTabs?: CanvasTab[];
  openCanvasTopRowRatio?: number;
  presentationMode?: CanvasPresentationMode;
  splitTree?: CanvasSplitNode;
  supportingTabIds?: string[];
  extendedWindows?: CanvasExtendedWindow[];
  virtualViewport?: CanvasVirtualViewport;
  windowMetrics?: Record<string, CanvasWindowMetric>;
}

export interface CanvasWorkspaceLayoutSnapshot {
  layoutMode: CanvasLayoutMode;
  paneTabIds: [string | null, string | null, string | null, string | null];
  activePaneIndex: 0 | 1 | 2 | 3;
  splitRatio: number;
  secondarySplitRatio?: number;
  tripleLayoutOrientation?: 'left-stack' | 'right-stack';
  quadRatios?: CanvasQuadRatios;
  viewMode?: CanvasViewMode;
  presentationMode?: CanvasPresentationMode;
  splitTree?: CanvasSplitNode;
  activeSplitLeafId?: string;
  supportingTabIds?: string[];
  extendedWindows?: CanvasExtendedWindow[];
  virtualViewport?: CanvasVirtualViewport;
  windowMetrics?: Record<string, CanvasWindowMetric>;
}

export interface CanvasMaterialLink {
  id: string;
  sourceKind: CanvasTabKind | 'topic';
  sourceEntityId: string;
  sourcePageOrSec?: number;
  targetKind: CanvasTabKind | 'topic';
  targetEntityId: string;
  targetPageOrSec?: number;
  label?: string;
  createdAt: number;
}

export interface CanvasSyncRule {
  id: string;
  sourceTabId: string;
  targetTabId: string;
  enabled: boolean;
  mode: 'page-to-note' | 'video-to-note' | 'note-to-doc' | 'bidirectional';
}

export type CanvasTopicQuestStep =
  | 'read'
  | 'watch'
  | 'notes'
  | 'recall'
  | 'practice'
  | 'completed';

export interface CanvasTopicQuestProgress {
  topicId: string;
  currentStep: CanvasTopicQuestStep;
  completedSteps: CanvasTopicQuestStep[];
  updatedAt: number;
}

export type CanvasQuestStepKind =
  | 'read'
  | 'watch'
  | 'notes'
  | 'a4'
  | 'drive'
  | 'recall'
  | 'practice'
  | 'quiz'
  | 'mindmap'
  | 'slides'
  | 'cheatsheet'
  | 'custom';

export type CanvasQuestStepTargetKind =
  | 'resource'
  | 'note'
  | 'a4'
  | 'flashcard'
  | 'mcq'
  | 'url'
  | 'custom';

export type CanvasQuestTemplateId =
  | 'deep-mastery'
  | 'lecture-capture'
  | 'exam-sprint';

export interface CanvasQuestStep {
  id: string;
  title: string;
  kind: CanvasQuestStepKind;
  targetKind: CanvasQuestStepTargetKind;
  targetId?: string;
  url?: string;
  targetHint?: string;
  companionNoteId?: string;
  companionMode?: 'none' | 'note' | 'a4';
  estimatedMins: number;
  completed: boolean;
  completedAt?: number;
  instructions?: string;
  order: number;
}

export interface CanvasStudyQuest {
  id: string;
  title: string;
  description?: string;
  subjectId?: string;
  topicId?: string;
  steps: CanvasQuestStep[];
  activeStepId?: string | null;
  autoPairCompanion?: boolean;
  totalFocusSecs?: number;
  createdAt: number;
  updatedAt: number;
  completedAt?: number;
}

export interface CanvasRecentItem {
  kind: CanvasTabKind;
  entityId: string;
  title: string;
  url?: string;
  subjectId?: string;
  topicId?: string;
  openedAt: number;
}

export type CanvasViewMode = 'board' | 'studio';

export type CanvasStickyColor = 'amber' | 'sky' | 'emerald' | 'rose' | 'violet';

export interface CanvasBoardViewport {
  panX: number;
  panY: number;
  zoom: number;
}

export interface CanvasBoardCardLayout {
  tabId: string;
  x: number;
  y: number;
  w: number;
  h: number;
  zIndex: number;
  collapsed?: boolean;
}

export interface CanvasBoardSticky {
  id: string;
  text: string;
  color: CanvasStickyColor;
  x: number;
  y: number;
  w: number;
  h: number;
  zIndex: number;
}

export type CanvasBoardCustomNodeKind = 'mindmap' | 'formula' | 'excerpt' | 'text' | 'image';

export interface CanvasBoardCustomNode {
  id: string;
  kind: CanvasBoardCustomNodeKind;
  title: string;
  content: string;
  imageUrl?: string;
  sourceCitation?: string;
  color: CanvasStickyColor;
  x: number;
  y: number;
  w: number;
  h: number;
  zIndex: number;
  collapsed?: boolean;
}

export interface CanvasBoardZone {
  id: string;
  title: string;
  color: CanvasStickyColor;
  x: number;
  y: number;
  w: number;
  h: number;
  collapsed?: boolean;
}

export interface CanvasBoardConnector {
  id: string;
  fromId: string;
  toId: string;
  label?: string;
}

export type CanvasBoardTemplateId = 'mindmap' | 'lecture-synthesis' | 'exam-revision';

export interface CanvasStudyBoard {
  id: string;
  name: string;
  topicId?: string;
  subjectId?: string;
  viewport: CanvasBoardViewport;
  cards: CanvasBoardCardLayout[];
  stickies: CanvasBoardSticky[];
  nodes?: CanvasBoardCustomNode[];
  zones: CanvasBoardZone[];
  connectors: CanvasBoardConnector[];
  updatedAt: number;
}

export type CanvasSplitPolicyMode = 'two-split-dock' | 'three-split-classic';
export type CanvasDockSwapPolicy = 'lru' | 'active-slot' | 'secondary-slot';
export type CanvasDefaultLaunchTarget = 'auto' | 'split' | 'dock' | 'floating';
export type CanvasNarrowSplitOrientation = 'auto' | 'side-by-side' | 'stacked';
export type CanvasBrowserBackgroundPolicy = 'keep-warm' | 'pause-background';
export type CanvasBrowserYoutubePolicy =
  | 'show-player-button'
  | 'auto-send-to-player'
  | 'keep-in-browser';
export type CanvasBrowserLinkOpenPolicy =
  | 'same-tab'
  | 'split-stage'
  | 'bottom-dock'
  | 'floating';
export type CanvasBrowserClipConnectionPolicy =
  | 'auto-append-companion-note'
  | 'prompt-target';
export type CanvasWindowPowerProfile = 'adaptive' | 'cool-saver' | 'high-multitask';

export interface CanvasStudySettings {
  splitMode: CanvasSplitPolicyMode;
  dockSwapPolicy: CanvasDockSwapPolicy;
  defaultLaunchTarget: CanvasDefaultLaunchTarget;
  narrowSplitOrientation: CanvasNarrowSplitOrientation;
  dockAutoHide: boolean;
  dockPinned: boolean;
  dockMaxParked: number;
  dockHoverRevealMs: number;
  topBarGroupDividers: boolean;
  topChromeAutoHide: boolean;
  edgeRailSide: 'left' | 'right';
  videoAudioPolicy: CanvasAudioPolicy;
  autoFloatPlayingVideo: boolean;
  browserBackgroundPolicy: CanvasBrowserBackgroundPolicy;
  browserYoutubePolicy: CanvasBrowserYoutubePolicy;
  browserLinkOpenPolicy: CanvasBrowserLinkOpenPolicy;
  browserClipConnectionPolicy: CanvasBrowserClipConnectionPolicy;
  idleMemorySaver: boolean;
  windowPowerProfile: CanvasWindowPowerProfile;
}

export interface CanvasWorkspaceState {
  tabs: CanvasTab[];
  paneTabIds: [string | null, string | null, string | null, string | null]; // up to 4 panes (legacy synced)
  activePaneIndex: 0 | 1 | 2 | 3;
  layoutMode: CanvasLayoutMode;
  splitRatio: number; // percentage 15..85 for primary split
  secondarySplitRatio?: number; // percentage for secondary split in 3-pane modes
  quadRatios?: CanvasQuadRatios;
  expandedPaneIndex?: 0 | 1 | 2 | 3 | null;
  studioFullViewPaneIndex?: 0 | 1 | 2 | 3 | null;
  tripleLayoutOrientation?: 'left-stack' | 'right-stack'; // 2+1 / 1+2 stacked split orientation
  viewMode?: CanvasViewMode;
  presentationMode?: CanvasPresentationMode;
  splitTree?: CanvasSplitNode;
  activeSplitLeafId?: string;
  expandedNodeId?: string | null;
  supportingTabIds?: string[];
  extendedWindows?: CanvasExtendedWindow[];
  virtualViewport?: CanvasVirtualViewport;
  windowMetrics?: Record<string, CanvasWindowMetric>;
  hibernatedTabIds?: string[];
  lockedTabIds?: string[];
  canvasV3MigratedAt?: number;
  activeBoardId?: string;
  boards?: CanvasStudyBoard[];
  videoProgressMap?: Record<string, number>; // persisted playback seconds keyed by yt:<videoId> or tab:<id>
  videoSessions?: Record<string, CanvasVideoSessionState>;
  videoAudioPolicy?: CanvasAudioPolicy;
  autoFloatPlayingVideo?: boolean;
  autoFloatPausedVideo?: boolean;
  floatingWindows?: CanvasFloatingWindow[];
  windowSidebarOpen?: boolean;
  tabGroupBy?: CanvasTabGroupBy;
  closedTabs?: CanvasTab[];
  savedWorkspaces?: CanvasSavedWorkspacePreset[];
  recentlyOpened?: CanvasRecentItem[];
  tabViewStates?: Record<string, CanvasTabViewState>;
  favoriteLaunchIds?: string[];
  recentLaunchIds?: Array<{ id: string; ts: number }>;
  materialLinks?: CanvasMaterialLink[];
  syncRules?: CanvasSyncRule[];
  topicQuests?: Record<string, CanvasTopicQuestProgress>;
  customQuests?: CanvasStudyQuest[];
  activeQuestId?: string | null;
  layoutHistory?: CanvasWorkspaceLayoutSnapshot[];
  layoutFuture?: CanvasWorkspaceLayoutSnapshot[];
  // Open Canvas 4.0+ auto-adaptive 1/2/3 split + expanded 2D virtual space state
  openCanvasVirtual2?: boolean;
  openCanvasFocusSlot?: 0 | 1;
  openCanvasTopRowRatio?: number;
  openCanvasSplit3Focus?: 'top-pair' | 'bottom' | 'expand-0' | 'expand-1' | 'expand-2';
  openCanvasSoloFullTabId?: string | null;
  openCanvasLiveFullView?: boolean;
  openCanvasEdgeDockSide?: 'left' | 'right';
  // Canvas Study v2: Bottom Hovering Dock (parked screens only) + Global Canvas Settings
  dockedTabIds?: string[];
  canvasSettings?: CanvasStudySettings;
  // Universal Recycle Bin v2: soft-trashed Spatial Desks & Study Quests preserved safely
  trashedBoards?: Array<CanvasStudyBoard & { trashedAt: number }>;
  trashedQuests?: Array<CanvasStudyQuest & { trashedAt: number }>;
}

export type NotesGenType =
  | 'comprehensive'
  | 'summary'
  | 'flowchart'
  | 'comparison'
  | 'numerical'
  | 'casestudy'
  | 'pyq'
  | 'memory';

export type PlannerActionType =
  | 'assign_date'
  | 'update_hours'
  | 'prioritize'
  | 'mark_complete'
  | 'clear_date';

export interface PlannerOperation {
  topicId: string;
  topicTitle: string;
  action: PlannerActionType;
  targetDate?: string;
  hours?: number;
  reason: string;
}

export interface PlannerPlanResult {
  summary: string;
  operations: PlannerOperation[];
}

export interface ExamSectionAMcq {
  caseScenario?: string;
  question: string;
  options: string[];
  correctAnswer: string;
  marks: number;
  explanation: string;
}

export interface ExamSectionBQuestion {
  qNumber: string;
  question: string;
  marks: number;
  suggestedSolution: string;
  stepMarkingRubric?: Array<{ step: string; marks: number }>;
}

export interface ExamPaperSpec {
  title: string;
  sectionA: ExamSectionAMcq[];
  sectionB: ExamSectionBQuestion[];
}

export interface ExamQuestionEvaluation {
  qIndex: number;
  qNumber: string;
  maxMarks: number;
  marksAwarded: number;
  examinerRemarks: string;
  improvementTip?: string;
  annotatedAnswerHtml?: string;
  presentationDiagnostic?: string;
  citationDiagnostic?: string;
  remedyDiagnostic?: string;
}

export interface ExamEvaluationResult {
  overallFeedback: string;
  evaluations: ExamQuestionEvaluation[];
}

export interface DailyTimeBudget {
  lectures: number;
  revision: number;
  recall: number;
  mock: number;
}

export interface PomodoroSettings {
  workMins: number;
  shortMins: number;
  longMins: number;
}

export interface PomodoroTodayStats {
  date: string;
  sessions: number;
  minutes: number;
}

export interface StudyLogDay {
  focusMinutes: number;
  checkins: number;
}

export interface AppPreferences {
  themeId: ThemeCatalogId;
  darkMode: boolean;
  accentTheme?: AccentTheme;
  targetExam: string;
  sidebarCollapsed: boolean;
  planStartDate: string;
  targetEndDate: string;
  revisionBufferDays: number;
  dailyTimeBudget: DailyTimeBudget;
  flashcardPersona: string;
  mcqPersona: string;
  notesPersona?: string;
  geminiModel?: string;
  geminiCustomModel?: string;
  geminiKeys?: string[];
  activeGeminiKeyIndex?: number;
  geminiFallbackOrder?: string[];
  geminiKeyFallbackOrder?: number[];
  geminiPerKeyModelSequences?: Record<number, string[]>;
  scratchpadText: string;
  studyLogDates: Record<string, StudyLogDay>;
  pomodoroSettings: PomodoroSettings;
  pomodoroToday: PomodoroTodayStats;
}
