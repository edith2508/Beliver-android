import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  clearPreRestoreCheckpoint,
  deleteBackupCheckpoint,
  deleteStoreItem,
  getMetaKey,
  listBackupCheckpoints,
  loadFullStudyState,
  loadPreRestoreCheckpoint,
  putMeta,
  replaceStoreItems,
  saveBackupCheckpoint,
  savePreRestoreCheckpoint,
  schedulePutMeta,
  scheduleUpsertStoreItem,
  upsertStoreItem,
  writeFullStudyState,
  type FullStudyState,
  type StoredCheckpointEntry,
} from '../lib/db';
import {
  applyCompanionStorage,
  captureCompanionStorage,
  computeCountsFromState,
  createArchiveV3,
  createArchiveV3Async,
  decryptArchiveV3,
  DEFAULT_MODULE_SELECTION,
  encryptArchiveV3,
  inspectBackupPayload,
  mergeStudyStates,
  type BackupCheckpointMeta,
  type BackupInspectionResult,
  type BackupModuleSelection,
  type BackupRestoreMode,
  type BeliverEncryptedArchiveEnvelope,
} from '../lib/backupEngine';
import {
  buildRecycleBinItemsPure,
  cleanCanvasWorkspaceOnPermanentEntityDelete,
  cleanupNotesAndA4AfterPermanentNoteDeletes,
  findExpiredRecycleBinItems,
  RECYCLE_BIN_RETENTION_DAYS,
  resolveRestoredParentAssignment,
  type TrashedCanvasBoard,
  type TrashedCanvasQuest,
} from '../lib/recycleBinEngine';
import { autoFitTimeBudget } from '../lib/dashboardHelpers';
import {
  completeTopicStudy,
  computeNextFlashcardReview,
  formatLocalDateISO,
  logTopicRevisionWithConfidence,
  pruneOrphanedScheduleConfig,
  rebalanceOverdueTopics,
  recalculateCompletedTopicsSchedulePure,
  reorderTopicsByDrop,
  reorderTopicsWithinSubject,
  resolveEffectiveStopHorizon,
  snoozeTopicNextRevision as snoozeTopicRevisionPure,
} from '../lib/scheduler';
import { setClientGeminiConfig, setClientGeminiFallbackHandler } from '../lib/aiClient';
import { clearDriveTabAllMarkup } from '../lib/driveSessionMarkupRegistry';
import {
  clampGeminiKeyIndex,
  DEFAULT_GEMINI_MODEL_ID,
  normalizeFallbackOrder,
  normalizeGeminiKeys,
} from '../lib/geminiEngine';
import { createEmptyStudyState } from '../lib/seedData';
import { getNextSubjectColor, SUBJECT_COLOR_ORDER } from '../lib/subjectColors';
import { isThemeDark, THEME_CATALOG } from '../lib/themeCatalog';
import { parseCanvasSupportedUrl, parseLaunchpadUrl } from '../lib/urlHelpers';
import { applyPlannerOperationsPure, resolveVideoProgressKey, sortCanvasTabsWithPins } from '../lib/canvasHelpers';
import {
  applyAutoFloatForDisplacedVideos,
  applySmartWorkspaceTemplatePure,
  applyStudioPaneDropPure,
  bringFloatingWindowToFront,
  clampFloatingRect,
  closeTabAndUpdateState,
  deleteSavedWorkspacePresetPure,
  dockFloatingWindowToPaneState,
  floatTabWindowState,
  gatherAllStudioWindowsPure,
  normalizeCanvasWorkspace,
  openItemInCanvasState,
  pushWorkspaceLayoutHistory,
  redoWorkspaceLayout,
  renameSavedWorkspacePresetPure,
  reopenClosedTabFromStack,
  reorderCanvasTabs,
  resetCanvasLayoutPure,
  resolveAudioPolicyPauseTargets,
  restoreRecentlyClosedAsFloating,
  sendFloatingWindowToBack,
  setFloatingWindowGroup,
  swapCanvasPanes as swapCanvasPanesPure,
  toggleExpandStudioPanePure,
  toggleFloatingCompactMode,
  toggleFloatingPinOnTop,
  toggleStudioFullViewPanePure,
  undoWorkspaceLayout,
  type LegacyOrModernDestination,
  type PaneIndex4,
  type StudioPaneDropZone,
  type WorkspaceBounds,
} from '../lib/canvasWindowManager';
import {
  applyBoardTemplate,
  batchDeleteBoardNodes,
  batchMoveBoardNodes,
  bringBoardCustomNodeToFront,
  bringBoardStickyToFront,
  cascadeOverlappingCluster,
  computeAutoLayoutPositions,
  computeFitViewport,
  createBoardCustomNode,
  createBoardZone,
  createDefaultBoard,
  createStickyNote,
  cycleOverlapFocus,
  ensureBoardHasCardForTab,
  ensureWorkspaceBoards,
  findNonOverlappingPlacement,
  getMaxCardZIndex,
  moveBoardZoneWithChildren,
  sendBoardCardToBack,
  tidyBoardLayout,
  toggleAllBoardCardsCollapsed,
  toggleBoardZoneCollapse,
} from '../lib/canvasBoardEngine';
import {
  addOrUpdateSyncRule,
  advanceTopicQuestStep,
  createMaterialLink,
  evaluatePaneSyncEvents,
  removeMaterialLink,
  removeSyncRule,
  toggleSyncRule,
  toggleTopicQuestStep,
  type PaneSyncAction,
} from '../lib/canvasSyncEngine';
import {
  applyArrangementSuggestionPure,
  applyFluidDropPure,
  closeTabInFluidWorkspace,
  collectSplitLeaves,
  createSplitLeaf,
  dockFloatingInFluidWorkspace,
  floatTabInFluidWorkspace,
  glideToRevealExtendedWindowPure,
  glideVirtualViewportPure,
  migrateCanvasWorkspaceV2ToV3,
  moveTabToExtendedPure,
  moveTabToSupportingPure,
  moveTrackWindowRegionPure,
  openBundleInOpenCanvas,
  openItemInFluidWorkspace,
  pairTrackWindowsSplitPure,
  promoteExtendedTabPure,
  promoteSupportingTabPure,
  recoverAllOffscreenWindowsPure,
  redoFluidWorkspace,
  removeLeafFromSplit,
  resizeExtendedWindowPure,
  setLeafTab,
  setPresentationModePure,
  syncFluidState,
  toggleExpandSplitNodePure,
  undoFluidWorkspace,
  updateSplitBranchRatio,
  MIN_CONTENT_DIMENSIONS,
  type BundleOpenItemInput,
} from '../lib/canvasFluidEngine';
import {
  applyCanvasSettingsToWorkspacePure,
  clearAllDockedTabsToIdlePure,
  closeTabOpenCanvasPure,
  createOpenCanvasSavedGroupPure,
  dismissDockedTabToIdlePure,
  enterSoloFullScreenPure,
  exitSoloFullScreenPure,
  focusOpenCanvasSlotPure,
  hideTabToIdleOpenCanvasPure,
  moveTabBetweenSplitAndFloatPure,
  openMaterialInOpenCanvasPure,
  parkTabToBottomDockPure,
  reorderSplitSlotsOpenCanvasPure,
  restoreOpenCanvasSavedGroupPure,
  setOpenCanvasSplit3FocusPure,
  setOpenCanvasSplitRatioPure,
  setOpenCanvasTopRowRatioPure,
  swapDockedTabToStagePure,
  switchSidesOpenCanvasPure,
  switchSlotMaterialPure,
  toggleLiveFullViewPure,
  toggleTwoSplitVirtualSpacePure,
  updateOpenCanvasSavedGroupSnapshotPure,
  type OpenInOpenCanvasInput,
  type Split3FocusMode,
} from '../lib/openCanvasEngine';
import {
  DEFAULT_CANVAS_STUDY_SETTINGS,
  savePersistedCanvasSettings,
} from '../lib/canvasSettingsEngine';
import {
  cleanCanvasAfterResourceDelete,
  findExistingResourceMatch,
  resolveCanvasTabKindForUrl,
} from '../lib/resourceEngine';
import {
  addStepToQuest,
  advanceQuestToNextStep,
  autoBuildQuestFromTopicResources,
  buildQuestLaunchPlan,
  createCustomQuest as createCustomQuestPure,
  createQuestFromTemplate,
  createQuestStep,
  duplicateStepInQuest,
  removeStepFromQuest,
  reorderQuestSteps as reorderQuestStepsPure,
  setActiveQuestStep,
  toggleQuestStepCompletion,
  updateStepInQuest,
} from '../lib/canvasQuestEngine';
import type { BridgeArtifact } from '../lib/resourceBridgeEngine';
import {
  buildSourceCitationBlockHtml,
  quickCaptureToNoteDraft,
} from '../lib/noteWorkspaceEngine';
import {
  extractPlainTextFromHtml,
  extractPlainTextFromSanitizedHtml,
  sanitizeNoteHtml,
} from '../lib/renderRichText';
import { resolveResourceToCanvasTarget } from '../lib/studyStudioEngine';
import {
  compactSectionMemoryForStorage,
  hydrateSectionMemory,
  patchSectionMemory,
  setSectionMemoryPersistHook,
  type SectionMemorySnapshot,
} from '../lib/sectionMemory';
import type {
  A4Page,
  AppPreferences,
  CanvasArrangementSuggestion,
  CanvasAudioPolicy,
  CanvasBoardCardLayout,
  CanvasBoardCustomNode,
  CanvasBoardCustomNodeKind,
  CanvasBoardSticky,
  CanvasBoardTemplateId,
  CanvasBoardViewport,
  CanvasBoardZone,
  CanvasExtendedWing,
  CanvasFloatingWindow,
  CanvasLayoutMode,
  CanvasMaterialLink,
  CanvasPresentationMode,
  CanvasQuadRatios,
  CanvasQuestStep,
  CanvasQuestTemplateId,
  CanvasStickyColor,
  CanvasStudyBoard,
  CanvasStudyQuest,
  CanvasStudySettings,
  CanvasSyncRule,
  CanvasTab,
  CanvasTabGroupBy,
  CanvasTabKind,
  CanvasTabViewState,
  CanvasTopicQuestStep,
  CanvasVideoSessionState,
  CanvasViewMode,
  CanvasWorkspaceState,
  CanvasWorkspaceTemplateId,
  DailyTimeBudget,
  FlashcardDeck,
  FlashcardItem,
  FlashcardRating,
  McqDeck,
  McqQuestionItem,
  NoteA4SheetRecord,
  NoteQuickCapture,
  NoteSnapshot,
  NoteSourceRef,
  NoteTemplateItem,
  PdfHighlightAnnotation,
  PlannerOperation,
  PomodoroSettings,
  RecycleBinItem,
  ResourceKind,
  RevisionRuleBundle,
  RevisionScheduleConfig,
  StudyNote,
  StudyResource,
  StudyToolArtifactPayload,
  Subject,
  SubjectColorKey,
  SyllabusTopic,
  ThemeCatalogId,
  TopicConfidence,
  WorkspaceSection,
} from '../types/study';

interface ToastState {
  id: number;
  text: string;
  tone: 'info' | 'success' | 'error';
}

export type PomodoroMode = 'work' | 'short' | 'long';
export type CanvasLaunchpadMode = 'closed' | 'modal' | 'floating' | 'split' | 'compact' | 'docked';

export interface CanvasSyncCommand extends PaneSyncAction {
  seq: number;
}

export interface PipYoutubeState {
  tabId: string;
  title: string;
  url: string;
  seconds?: number;
}

interface StudyContextValue {
  loaded: boolean;
  activeSection: WorkspaceSection;
  setActiveSection: (section: WorkspaceSection | 'flashcards' | 'mcqs') => void;
  sectionFocusMode: boolean;
  setSectionFocusMode: (enabled: boolean) => void;
  aiDrawerOpen: boolean;
  setAiDrawerOpen: (open: boolean) => void;
  settingsModalOpen: boolean;
  setSettingsModalOpen: (open: boolean) => void;
  backupModalOpen: boolean;
  setBackupModalOpen: (open: boolean) => void;
  geminiVaultOpen: boolean;
  setGeminiVaultOpen: (open: boolean) => void;
  canvasOverlayOpen: boolean;
  setCanvasOverlayOpen: (open: boolean) => void;
  toast: ToastState | null;
  showToast: (text: string, tone?: 'info' | 'success' | 'error') => void;

  subjects: Subject[];
  topics: SyllabusTopic[];
  scheduleConfig: RevisionScheduleConfig;
  resources: StudyResource[];
  notes: StudyNote[];
  a4Sheets: NoteA4SheetRecord[];
  flashcards: FlashcardDeck[];
  mcqs: McqDeck[];
  canvasWorkspace: CanvasWorkspaceState;
  preferences: AppPreferences;

  selectedNoteId: string | null;
  setSelectedNoteId: (id: string | null) => void;
  selectedFlashcardDeckId: string | null;
  setSelectedFlashcardDeckId: (id: string | null) => void;
  selectedMcqDeckId: string | null;
  setSelectedMcqDeckId: (id: string | null) => void;

  // Subject & Topic Actions
  addSubject: (input: { name: string; code: string; examDate?: string; colorTheme?: SubjectColorKey }) => Subject;
  updateSubject: (id: string, patch: Partial<Subject>) => void;
  cycleSubjectColorTheme: (id: string) => void;
  deleteSubject: (id: string) => void;
  clearSubjectTopics: (subjectId: string) => void;
  addTopic: (input: Omit<SyllabusTopic, 'id' | 'completed' | 'completionDate' | 'revisionLevel' | 'revisionDates' | 'revisionHistory'>) => SyllabusTopic;
  updateTopic: (id: string, patch: Partial<SyllabusTopic>) => void;
  deleteTopic: (id: string) => void;
  restoreTopic: (topic: SyllabusTopic, index?: number) => void;
  toggleTopicComplete: (id: string) => void;
  logTopicRevision: (id: string, confidence: TopicConfidence) => void;
  recalculateCompletedTopicsSchedule: (overrideConfig?: RevisionScheduleConfig) => void;
  reorderTopicInSubject: (topicId: string, target: 'up' | 'down' | number | string) => void;
  reorderTopicByDrop: (dragTopicId: string, targetTopicId: string, position?: 'before' | 'after') => void;
  snoozeTopicNextRevision: (topicId: string, days?: number) => void;
  applyAiPlannerOperations: (operations: PlannerOperation[]) => void;
  rebalanceOverdue: () => void;
  updateScheduleConfig: (patch: Partial<RevisionScheduleConfig>) => void;
  saveRevisionBundle: (bundle: RevisionRuleBundle) => void;
  deleteRevisionBundle: (bundleId: string) => void;
  resetSyllabusProgressSafe: () => void;

  // Resource Library & Recycle Bin Actions
  addResource: (input: Omit<StudyResource, 'id' | 'createdAt' | 'updatedAt'>) => StudyResource;
  updateResource: (id: string, patch: Partial<StudyResource>) => void;
  updateStudyToolResourcePayload: (resourceId: string, toolPayload: StudyToolArtifactPayload) => void;
  deleteResource: (id: string) => void;
  saveResourceAnnotations: (id: string, annotations: PdfHighlightAnnotation[]) => void;
  recycleBinItems: RecycleBinItem[];
  restoreFromRecycleBin: (entityKind: RecycleBinItem['entityKind'], id: string) => void;
  deletePermanentlyFromRecycleBin: (entityKind: RecycleBinItem['entityKind'], id: string) => void;
  restoreManyFromRecycleBin: (items: Array<{ entityKind: RecycleBinItem['entityKind']; id: string }>) => void;
  deleteManyFromRecycleBin: (items: Array<{ entityKind: RecycleBinItem['entityKind']; id: string }>) => void;
  purgeExpiredRecycleBin: (days?: number) => void;
  emptyRecycleBin: () => void;

  // Notes, Quick Captures, Templates, Sources & Linked A4 Sheet Actions
  createNote: (
    input?: Partial<
      Pick<
        StudyNote,
        'title' | 'contentHtml' | 'subjectId' | 'topicId' | 'paperStyle' | 'reviewStage' | 'color' | 'reminder' | 'fontSize' | 'sources' | 'templateId' | 'linkedNoteIds'
      >
    >
  ) => StudyNote;
  updateNote: (id: string, patch: Partial<StudyNote>) => void;
  deleteNotePermanently: (id: string) => void;
  appendHtmlToNote: (noteId: string, htmlBlock: string) => void;
  saveNoteSnapshot: (noteId: string, reason?: string) => void;
  restoreNoteSnapshot: (noteId: string, snapshotId: string) => void;
  getNoteA4Pages: (noteId: string) => A4Page[];
  saveNoteA4Pages: (noteId: string, pages: A4Page[]) => void;
  noteQuickCaptures: NoteQuickCapture[];
  noteCustomTemplates: NoteTemplateItem[];
  addQuickCapture: (input: Omit<NoteQuickCapture, 'id' | 'createdAt'>) => NoteQuickCapture;
  deleteQuickCapture: (captureId: string) => void;
  promoteQuickCaptureToNote: (captureId: string) => StudyNote | null;
  appendQuickCaptureToNote: (captureId: string, noteId: string) => void;
  saveNoteTemplate: (input: {
    name: string;
    category: NoteTemplateItem['category'];
    description: string;
    paperStyle?: StudyNote['paperStyle'];
    contentHtml: string;
  }) => NoteTemplateItem;
  deleteNoteTemplate: (templateId: string) => void;
  addNoteSourceRef: (noteId: string, source: Omit<NoteSourceRef, 'id' | 'addedAt'> & { insertCitationBlock?: boolean }) => void;
  removeNoteSourceRef: (noteId: string, sourceId: string) => void;
  linkNoteToNote: (sourceNoteId: string, targetNoteId: string) => void;
  unlinkNoteFromNote: (sourceNoteId: string, targetNoteId: string) => void;
  createLinkedNoteFromNote: (sourceNoteId: string, title: string) => StudyNote;
  openMultipleNotesInCanvas: (noteIds: string[]) => void;

  // Flashcards & MCQs Actions
  rateFlashcard: (deckId: string, cardId: string, rating: FlashcardRating) => void;
  createFlashcardDeck: (input: {
    title: string;
    subjectId: string;
    topicId: string;
    cards: Array<{ question: string; answer: string; keyConceptTag?: string; examTip?: string; sourceCitation?: string }>;
  }) => FlashcardDeck;
  updateFlashcardDeck: (deckId: string, patch: Partial<Pick<FlashcardDeck, 'title' | 'subjectId' | 'topicId'>>) => void;
  deleteFlashcardDeck: (deckId: string) => void;
  addCardToDeck: (deckId: string, card: { question: string; answer: string; keyConceptTag?: string; examTip?: string }) => void;
  updateFlashcardItem: (deckId: string, cardId: string, patch: Partial<FlashcardItem>) => void;
  deleteFlashcardItem: (deckId: string, cardId: string) => void;
  shuffleFlashcardDeck: (deckId: string) => void;

  answerMcqQuestion: (deckId: string, questionId: string, selectedOption: string) => void;
  toggleMcqBookmark: (deckId: string, questionId: string) => void;
  resetMcqDeckAttempts: (deckId: string) => void;
  createMcqDeck: (input: {
    title: string;
    subjectId: string;
    topicId: string;
    questions: Array<{
      caseScenario: string;
      question: string;
      options: string[];
      correctAnswer: string;
      explanation: string;
    }>;
  }) => McqDeck;
  updateMcqDeck: (deckId: string, patch: Partial<Pick<McqDeck, 'title' | 'subjectId' | 'topicId'>>) => void;
  addMcqQuestionToDeck: (deckId: string, q: Omit<McqQuestionItem, 'id'>) => void;
  updateMcqQuestion: (deckId: string, questionId: string, patch: Partial<McqQuestionItem>) => void;
  deleteMcqQuestion: (deckId: string, questionId: string) => void;
  deleteMcqDeck: (deckId: string) => void;

  // Canvas Study Workspace Actions
  openInCanvas: (params: {
    kind: CanvasTabKind;
    entityId: string;
    title: string;
    url?: string;
    subjectId?: string;
    topicId?: string;
    temporary?: boolean;
    targetPane?: LegacyOrModernDestination;
  }) => void;
  openLaunchpadInCanvas: (targetPane?: LegacyOrModernDestination) => void;
  openCustomUrlInCanvas: (
    rawUrl: string,
    title?: string,
    targetPane?: LegacyOrModernDestination,
    meta?: { subjectId?: string; topicId?: string; temporary?: boolean }
  ) => boolean;
  createAndOpenNoteInCanvas: (
    title?: string,
    subjectId?: string,
    topicId?: string,
    targetPane?: LegacyOrModernDestination
  ) => StudyNote;
  closeCanvasTab: (tabId: string) => void;
  hideCanvasTabToIdle: (tabId: string) => void;
  closeOtherCanvasTabs: (keepTabId: string) => void;
  closeUnpinnedCanvasTabs: () => void;
  togglePinCanvasTab: (tabId: string) => void;
  toggleCanvasTabLock: (tabId: string) => void;
  reorderCanvasTab: (dragTabId: string, targetTabId: string) => void;
  closedCanvasTabsCount: number;
  reopenLastClosedCanvasTab: (tabId?: string) => void;
  assignTabToPane: (paneIndex: PaneIndex4, tabId: string | null) => void;
  setActivePaneIndex: (paneIndex: PaneIndex4) => void;
  setCanvasLayoutMode: (mode: CanvasLayoutMode) => void;
  setCanvasSplitRatio: (ratio: number) => void;
  setTripleSplitRatios: (primaryPct: number, secondaryPct: number) => void;
  setQuadSplitRatios: (ratios: Partial<CanvasQuadRatios>) => void;
  setTripleLayoutOrientation: (orientation: 'left-stack' | 'right-stack') => void;
  toggleExpandStudioPane: (paneIndex: PaneIndex4) => void;
  toggleStudioFullViewPane: (paneIndex: PaneIndex4) => void;
  gatherAllStudioWindows: () => void;
  swapCanvasPanes: (idxA: PaneIndex4, idxB: PaneIndex4) => void;
  applyStudioPaneDrop: (params: {
    tabId: string;
    sourcePaneIndex?: PaneIndex4;
    targetPaneIndex: PaneIndex4;
    zone: StudioPaneDropZone;
    conflictResolution?: 'swap' | 'replace';
  }) => void;
  resetCanvasLayout: () => void;
  undoCanvasLayout: () => void;
  redoCanvasLayout: () => void;
  setWindowSidebarOpen: (open: boolean) => void;
  setTabGroupBy: (groupBy: CanvasTabGroupBy) => void;
  setCanvasStageBounds: (bounds: WorkspaceBounds) => void;
  floatCanvasTab: (tabId: string) => void;
  dockCanvasWindow: (tabId: string, paneIndex?: PaneIndex4) => void;
  dockFloatingWindowToLeaf: (
    tabId: string,
    leafId: string,
    zone?: 'left' | 'right' | 'top' | 'bottom' | 'center'
  ) => void;
  updateFloatingWindow: (tabId: string, patch: Partial<CanvasFloatingWindow>) => void;
  bringFloatingWindowFront: (tabId: string) => void;
  sendFloatingWindowBack: (tabId: string) => void;
  toggleMinimizeFloating: (tabId: string) => void;
  toggleMaximizeFloating: (tabId: string) => void;
  togglePinFloatingOnTop: (tabId: string) => void;
  toggleFloatingCompact: (tabId: string) => void;
  setFloatingGroup: (tabId: string, groupId?: string) => void;
  restoreClosedFloatingWindow: (tabId?: string) => void;
  saveWorkspacePreset: (name: string) => void;
  restoreWorkspacePreset: (presetId: string) => void;
  updateWorkspacePresetSnapshot: (presetId: string) => void;
  renameWorkspacePreset: (presetId: string, name: string) => void;
  deleteWorkspacePreset: (presetId: string) => void;
  applyWorkspaceTemplate: (templateId: CanvasWorkspaceTemplateId) => void;
  updateTabViewState: (tabId: string, patch: Partial<CanvasTabViewState>) => void;
  updateCanvasTabMeta: (tabId: string, patch: Partial<Pick<CanvasTab, 'url' | 'title' | 'kind' | 'entityId' | 'temporary'>>) => void;
  saveOrFindUrlResource: (input: {
    url: string;
    title?: string;
    subjectId?: string;
    topicId?: string;
    pinned?: boolean;
    tags?: string[];
  }) => StudyResource | null;
  markTabDirty: (tabId: string, dirty: boolean) => void;
  addVideoBookmark: (tabId: string, seconds: number, label: string, note?: string, isChapter?: boolean) => void;
  deleteVideoBookmark: (tabId: string, bookmarkId: string) => void;
  saveVideoProgress: (key: string, seconds: number, options?: { allowZero?: boolean }) => void;
  updateVideoSession: (
    key: string,
    patch: Partial<CanvasVideoSessionState> & { allowZero?: boolean }
  ) => void;
  setVideoAudioPolicy: (policy: CanvasAudioPolicy) => void;
  setAutoFloatPlayingVideo: (enabled: boolean) => void;
  setAutoFloatPausedVideo: (enabled: boolean) => void;
  registerYoutubeController: (
    tabId: string,
    ctrl: { seekTo: (sec: number) => void; getCurrentTime: () => number; pause?: () => void; play?: () => void }
  ) => () => void;
  getActiveYoutubeTime: (tabId?: string) => number;
  seekYoutubeTimestamp: (opts: { tabId?: string; url?: string; seconds: number }) => void;
  jumpToResourcePosition: (opts: {
    resourceId?: string;
    url?: string;
    title?: string;
    pageNumber?: number;
    timestampSec?: number;
    targetPane?: LegacyOrModernDestination;
  }) => void;
  openTopicAllResourcesInCanvas: (topicId: string) => void;
  launchTodayInCanvas: () => void;
  pipYoutube: PipYoutubeState | null;
  setPipYoutube: (pip: PipYoutubeState | null) => void;
  launchPipForTab: (tabId: string) => void;

  // Persistent Launchpad, Sync, Links & Topic Quests
  canvasLauncherOpen: boolean;
  setCanvasLauncherOpen: (open: boolean) => void;
  launchpadMode: CanvasLaunchpadMode;
  setLaunchpadMode: (mode: CanvasLaunchpadMode) => void;
  windowNavigatorOpen: boolean;
  setWindowNavigatorOpen: (open: boolean) => void;
  toggleFavoriteLaunchItem: (launchKey: string) => void;
  recordLaunchItemUsage: (launchKey: string) => void;

  // Canvas Studio 3.0 Fluid Multitasking & Browser Actions
  setCanvasPresentationMode: (mode: CanvasPresentationMode) => void;
  setActiveSplitLeaf: (leafId: string) => void;
  assignTabToSplitLeaf: (leafId: string, tabId: string | null) => void;
  applyFluidDrop: (params: {
    tabId: string;
    sourceLeafId?: string;
    targetLeafId: string;
    zone: 'left' | 'right' | 'top' | 'bottom' | 'center';
    conflictResolution?: 'swap' | 'replace';
  }) => void;
  resizeFluidSplitBranch: (branchId: string, ratio: number) => void;
  removeFluidSplitLeaf: (leafId: string) => void;
  toggleExpandSplitLeaf: (leafId: string) => void;
  moveTabToSupporting: (tabId: string) => void;
  promoteSupportingTab: (tabId: string, action: 'focus' | 'split' | 'swap-primary') => void;
  moveTabToExtended: (
    tabId: string,
    opts?: { wing?: CanvasExtendedWing; w?: number; h?: number; reveal?: boolean }
  ) => void;
  promoteExtendedTab: (
    tabId: string,
    action: 'focus' | 'split' | 'swap-primary' | 'reveal-in-place'
  ) => void;
  glideVirtualViewport: (input: {
    offsetX?: number;
    offsetY?: number;
    deltaX?: number;
    deltaY?: number;
    snapToNearest?: boolean;
  }) => void;
  revealExtendedWindow: (tabId: string | null) => void;
  resizeExtendedWindow: (tabId: string, w: number, h: number) => void;
  recoverOffscreenWindows: () => void;
  applyFluidArrangement: (suggestion: CanvasArrangementSuggestion) => void;
  openSpatialDeskInCanvas: (
    boardId?: string,
    target?: 'active-pane' | 'split' | 'floating' | 'supporting' | 'extended'
  ) => void;
  unhibernateTab: (tabId: string) => void;
  addMaterialLink: (input: {
    sourceKind: CanvasTabKind | 'topic';
    sourceEntityId: string;
    sourcePageOrSec?: number;
    targetKind: CanvasTabKind | 'topic';
    targetEntityId: string;
    targetPageOrSec?: number;
    label?: string;
  }) => void;
  removeMaterialLinkById: (linkId: string) => void;
  upsertSyncRule: (input: {
    sourceTabId: string;
    targetTabId: string;
    mode: CanvasSyncRule['mode'];
    enabled?: boolean;
  }) => void;
  toggleSyncRuleById: (ruleId: string) => void;
  removeSyncRuleById: (ruleId: string) => void;
  latestSyncCommand: CanvasSyncCommand | null;
  dispatchPaneSyncEvent: (params: {
    sourceTabId: string;
    eventKind: 'doc-page' | 'video-time' | 'note-context';
    pageOrSec: number;
    originId?: string;
  }) => void;
  toggleStudyQuestStep: (topicId: string, step: CanvasTopicQuestStep) => void;
  advanceStudyQuestStep: (topicId: string) => void;

  // Canvas Studio 3.0 Open Canvas Track & Custom Learning Sequence Quests
  moveTrackWindowRegion: (
    tabId: string,
    region: 'stage-focus' | 'stage-split' | 'left' | 'right' | 'floating' | 'supporting'
  ) => void;
  pairTrackWindowsSplit: (tabIdA: string, tabIdB: string) => void;
  openBundleInCanvas: (items: BundleOpenItemInput[], toastLabel?: string) => void;
  openBridgeArtifactInCanvas: (artifact: BridgeArtifact, destination?: LegacyOrModernDestination) => void;
  openMaterialInOpenCanvas: (input: Omit<OpenInOpenCanvasInput, 'bounds'>) => void;
  switchOpenCanvasSides: (axis?: 'horizontal' | 'vertical') => void;
  toggleTwoSplitVirtualSpace: (force?: boolean) => void;
  focusOpenCanvasSlot: (slotIndex: 0 | 1 | 2) => void;
  setOpenCanvasSplit3Focus: (focusMode: Split3FocusMode) => void;
  enterSoloFullScreen: (tabId: string) => void;
  exitSoloFullScreen: () => void;
  toggleLiveFullView: (force?: boolean) => void;
  switchOpenCanvasSlotTab: (slotIndex: 0 | 1 | 2, targetTabId: string) => void;
  setEdgeDockSide: (side: 'left' | 'right') => void;
  setOpenCanvasSplitRatio: (ratio: number, options?: { allowAutoVirtual?: boolean }) => void;
  setOpenCanvasTopRowRatio: (ratio: number) => void;
  reorderOpenCanvasSplits: (fromSlot: 0 | 1 | 2, toSlot: 0 | 1 | 2) => void;
  moveTabBetweenSplitAndFloat: (
    tabId: string,
    mode: 'split' | 'floating' | 'focus' | 'dock',
    slotIndex?: 0 | 1 | 2,
    floatingPosition?: { x: number; y: number }
  ) => void;
  updateCanvasSettings: (patch: Partial<CanvasStudySettings>) => void;
  resetCanvasSettings: () => void;
  parkCanvasTabToDock: (tabId: string, insertAtIndex?: number) => void;
  swapDockedCanvasTabToStage: (dockedTabId: string, targetSlot?: 0 | 1 | 2) => void;
  dismissDockedCanvasTabToIdle: (tabId: string) => void;
  clearAllDockedCanvasTabsToIdle: () => void;
  createCustomQuest: (input: {
    title: string;
    description?: string;
    subjectId?: string;
    topicId?: string;
    autoPairCompanion?: boolean;
    templateId?: CanvasQuestTemplateId;
    companionNoteId?: string;
    steps?: CanvasQuestStep[];
  }) => CanvasStudyQuest;
  generateQuestFromTopic: (topicId: string) => CanvasStudyQuest | null;
  updateCustomQuest: (questId: string, patch: Partial<CanvasStudyQuest>) => void;
  deleteCustomQuest: (questId: string) => void;
  setActiveQuestId: (questId: string | null) => void;
  addQuestStep: (questId: string, step: Parameters<typeof createQuestStep>[0], insertAt?: number) => void;
  updateQuestStep: (questId: string, stepId: string, patch: Partial<CanvasQuestStep>) => void;
  removeQuestStep: (questId: string, stepId: string) => void;
  duplicateQuestStep: (questId: string, stepId: string) => void;
  reorderQuestSteps: (questId: string, fromIndex: number, toIndex: number) => void;
  toggleCustomQuestStep: (questId: string, stepId: string) => void;
  launchQuestStepInCanvas: (questId: string, stepId: string) => void;
  advanceActiveQuestStep: (questId?: string) => void;
  addArtifactToActiveQuest: (artifact: BridgeArtifact, questId?: string) => void;

  // Spatial Study Boards
  setCanvasViewMode: (mode: CanvasViewMode) => void;
  createStudyBoard: (name: string, meta?: { topicId?: string; subjectId?: string }) => string;
  switchStudyBoard: (boardId: string) => void;
  renameStudyBoard: (boardId: string, name: string) => void;
  deleteStudyBoard: (boardId: string) => void;
  removeRecentCanvasItem: (kind: CanvasTabKind, entityId: string) => void;
  clearRecentCanvasItems: () => void;
  setBoardViewport: (viewport: CanvasBoardViewport, immediate?: boolean) => void;
  updateBoardCardLayout: (
    tabId: string,
    patch: Partial<CanvasBoardCardLayout>,
    immediate?: boolean
  ) => void;
  bringBoardCardFront: (tabId: string) => void;
  sendBoardCardBack: (tabId: string) => void;
  cycleBoardOverlapFocus: (tabId: string) => void;
  cascadeBoardOverlapCluster: (tabId: string) => void;
  toggleBoardCardCollapse: (tabId: string) => void;
  toggleAllBoardCardsCollapse: (collapsed?: boolean) => void;
  addCardToActiveBoard: (tabId: string) => void;
  removeCardFromActiveBoard: (tabId: string) => void;
  tidyActiveBoard: () => void;
  fitActiveBoard: () => void;
  addBoardSticky: (opts?: { text?: string; color?: CanvasStickyColor; x?: number; y?: number }) => string;
  updateBoardSticky: (stickyId: string, patch: Partial<CanvasBoardSticky>, immediate?: boolean) => void;
  bringBoardStickyFront: (stickyId: string) => void;
  deleteBoardSticky: (stickyId: string) => void;
  addBoardCustomNode: (opts: {
    kind: CanvasBoardCustomNodeKind;
    x?: number;
    y?: number;
    title?: string;
    content?: string;
    color?: CanvasStickyColor;
    sourceCitation?: string;
    imageUrl?: string;
  }) => string;
  updateBoardCustomNode: (nodeId: string, patch: Partial<CanvasBoardCustomNode>, immediate?: boolean) => void;
  deleteBoardCustomNode: (nodeId: string) => void;
  bringBoardCustomNodeFront: (nodeId: string) => void;
  addBoardZone: (opts?: { title?: string; color?: CanvasStickyColor; x?: number; y?: number }) => string;
  updateBoardZone: (zoneId: string, patch: Partial<CanvasBoardZone>, immediate?: boolean) => void;
  deleteBoardZone: (zoneId: string) => void;
  toggleBoardZoneCollapseState: (zoneId: string) => void;
  moveBoardZoneWithChildrenAction: (zoneId: string, dx: number, dy: number, immediate?: boolean) => void;
  applyBoardTemplateLayout: (templateId: CanvasBoardTemplateId) => void;
  batchMoveActiveBoardNodes: (selectedIds: string[], dx: number, dy: number, immediate?: boolean) => void;
  batchDeleteActiveBoardNodes: (selectedIds: string[]) => void;
  replaceActiveBoardSnapshot: (board: CanvasStudyBoard, immediate?: boolean) => void;
  addBoardConnector: (fromId: string, toId: string, label?: string) => void;
  deleteBoardConnector: (connectorId: string) => void;

  // Dashboard Telemetry, Scratchpad & Pomodoro Focus Studio
  saveScratchpad: (text: string) => void;
  exportScratchpadToNote: () => StudyNote;
  updateDailyTimeBudget: (patch: Partial<DailyTimeBudget>) => void;
  autoFitDailyTimeBudget: () => void;
  resetDailyTimeBudget: () => void;
  logStudyPulse: (minutes?: number) => void;

  pomodoroMode: PomodoroMode;
  pomodoroRunning: boolean;
  pomodoroOverlayOpen: boolean;
  pomodoroMinimized: boolean;
  alarmActive: boolean;
  pomodoroFocusLabel: { subjectId: string; topicId: string; customLabel: string };
  setPomodoroFocusLabel: React.Dispatch<
    React.SetStateAction<{ subjectId: string; topicId: string; customLabel: string }>
  >;
  setPomodoroOverlayOpen: (open: boolean) => void;
  setPomodoroMinimized: (minimized: boolean) => void;
  startPomodoro: () => void;
  pausePomodoro: () => void;
  resetPomodoro: () => void;
  stopAndExitPomodoro: () => void;
  quickStartBackgroundFocus: () => void;
  cyclePomodoroMode: () => void;
  setPomodoroModeDirect: (mode: PomodoroMode) => void;
  dismissAlarm: () => void;
  applyPomodoroSettings: (settings: PomodoroSettings) => void;
  clearPomodoroStats: () => void;

  // Preferences & Backup Vault
  updatePreferences: (patch: Partial<AppPreferences>) => void;
  toggleDarkMode: () => void;
  setThemeId: (themeId: ThemeCatalogId) => void;
  cycleNextTheme: () => void;
  setAccentTheme: (theme: ThemeCatalogId) => void;
  setTargetExam: (exam: string) => void;
  toggleSidebarCollapsed: () => void;
  backupCheckpoints: BackupCheckpointMeta[];
  hasPreRestoreCheckpoint: boolean;
  exportBackupJson: () => string;
  exportBackupArchive: (passphrase?: string) => Promise<string>;
  importBackupJson: (jsonStr: string) => Promise<void>;
  inspectBackupFile: (rawJson: string) => BackupInspectionResult;
  unlockEncryptedBackup: (
    envelope: BeliverEncryptedArchiveEnvelope,
    passphrase: string
  ) => Promise<BackupInspectionResult>;
  restoreBackupState: (
    incoming: FullStudyState,
    options: {
      mode: BackupRestoreMode;
      modules: BackupModuleSelection;
      companionStorage?: Record<string, string> | null;
    }
  ) => Promise<void>;
  undoLastRestore: () => Promise<void>;
  saveQuickSnapshot: (label?: string) => Promise<void>;
  restoreQuickSnapshot: (id: string) => Promise<void>;
  deleteQuickSnapshot: (id: string) => Promise<void>;
}

const StudyContext = createContext<StudyContextValue | null>(null);
const PomodoroTickContext = createContext<number>(1500);

export function StudyProvider({ children }: { children: React.ReactNode }) {
  const seed = useRef(createEmptyStudyState());
  const [loaded, setLoaded] = useState(false);
  const [activeSection, setActiveSectionState] = useState<WorkspaceSection>('brief');
  const [sectionFocusMode, setSectionFocusModeState] = useState(false);
  const [aiDrawerOpen, setAiDrawerOpen] = useState(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [backupModalOpen, setBackupModalOpen] = useState(false);
  const [geminiVaultOpen, setGeminiVaultOpen] = useState(false);
  const [canvasOverlayOpen, setCanvasOverlayOpen] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);

  const [subjects, setSubjects] = useState<Subject[]>(seed.current.subjects);
  const [topics, setTopics] = useState<SyllabusTopic[]>(seed.current.topics);
  const [scheduleConfig, setScheduleConfig] = useState<RevisionScheduleConfig>(seed.current.scheduleConfig);
  const [resources, setResources] = useState<StudyResource[]>(seed.current.resources);
  const [notes, setNotes] = useState<StudyNote[]>(seed.current.notes);
  const [a4Sheets, setA4Sheets] = useState<NoteA4SheetRecord[]>(seed.current.a4Sheets);
  const [flashcards, setFlashcards] = useState<FlashcardDeck[]>(seed.current.flashcards);
  const [mcqs, setMcqs] = useState<McqDeck[]>(seed.current.mcqs);
  const [canvasWorkspace, setCanvasWorkspace] = useState<CanvasWorkspaceState>(seed.current.canvasWorkspace);
  const [preferences, setPreferences] = useState<AppPreferences>(seed.current.preferences);

  const [selectedNoteId, setSelectedNoteIdState] = useState<string | null>(seed.current.notes[0]?.id || null);
  const setSelectedNoteId = useCallback((id: string | null) => {
    setSelectedNoteIdState(id);
    patchSectionMemory('notes', { selectedNoteId: id });
  }, []);
  const [selectedFlashcardDeckId, setSelectedFlashcardDeckId] = useState<string | null>(
    seed.current.flashcards[0]?.id || null
  );
  const [selectedMcqDeckId, setSelectedMcqDeckId] = useState<string | null>(seed.current.mcqs[0]?.id || null);

  const [backupCheckpoints, setBackupCheckpoints] = useState<StoredCheckpointEntry[]>([]);
  const [hasPreRestoreCheckpoint, setHasPreRestoreCheckpoint] = useState(false);
  const [noteQuickCaptures, setNoteQuickCaptures] = useState<NoteQuickCapture[]>([]);
  const [noteCustomTemplates, setNoteCustomTemplates] = useState<NoteTemplateItem[]>([]);
  const [pipYoutube, setPipYoutube] = useState<PipYoutubeState | null>(null);
  const [launchpadMode, setLaunchpadMode] = useState<CanvasLaunchpadMode>('closed');
  const [windowNavigatorOpen, setWindowNavigatorOpen] = useState(false);
  const canvasLauncherOpen = launchpadMode !== 'closed';
  const setCanvasLauncherOpen = useCallback((open: boolean) => {
    setLaunchpadMode(open ? 'modal' : 'closed');
  }, []);
  const syncSeqRef = useRef(0);
  const [latestSyncCommand, setLatestSyncCommand] = useState<CanvasSyncCommand | null>(null);
  const canvasStageBoundsRef = useRef<WorkspaceBounds>({ width: 1100, height: 680 });
  const canvasPersistTimerRef = useRef<number | null>(null);
  const latestCanvasRef = useRef<CanvasWorkspaceState>(seed.current.canvasWorkspace);
  const ytControllersRef = useRef<
    Map<string, { seekTo: (sec: number) => void; getCurrentTime: () => number; pause?: () => void; play?: () => void }>
  >(new Map());
  const seekYoutubeTimestampRef = useRef<((opts: { tabId?: string; url?: string; seconds: number }) => void) | null>(
    null
  );

  // Pomodoro Studio state
  const [pomodoroMode, setPomodoroMode] = useState<PomodoroMode>('work');
  const [pomodoroSecondsLeft, setPomodoroSecondsLeft] = useState(seed.current.preferences.pomodoroSettings.workMins * 60);
  const [pomodoroRunning, setPomodoroRunning] = useState(false);
  const [pomodoroOverlayOpen, setPomodoroOverlayOpen] = useState(false);
  const [pomodoroMinimized, setPomodoroMinimized] = useState(false);
  const [alarmActive, setAlarmActive] = useState(false);
  const [pomodoroFocusLabel, setPomodoroFocusLabel] = useState({
    subjectId: '',
    topicId: '',
    customLabel: '',
  });

  const showToast = useCallback((text: string, tone: 'info' | 'success' | 'error' = 'info') => {
    const id = Date.now();
    setToast({ id, text, tone });
    window.setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 3400);
  }, []);

  // Wire low-power coalesced persistence hook for per-section working memory
  useEffect(() => {
    setSectionMemoryPersistHook((snapshot) => {
      schedulePutMeta('sectionMemory', compactSectionMemoryForStorage(snapshot), 650);
    });
    return () => {
      setSectionMemoryPersistHook(null);
    };
  }, []);

  // Load persisted IndexedDB state on mount
  useEffect(() => {
    let alive = true;
    Promise.all([
      loadFullStudyState(),
      listBackupCheckpoints(),
      loadPreRestoreCheckpoint(),
      getMetaKey<NoteQuickCapture[]>('noteQuickCaptures'),
      getMetaKey<NoteTemplateItem[]>('noteCustomTemplates'),
      getMetaKey<SectionMemorySnapshot>('sectionMemory'),
    ]).then(
      ([data, checkpoints, preRestore, quickCaps, customTpls, savedSectionMemory]) => {
        if (!alive) return;
        const hydratedMemory = hydrateSectionMemory(savedSectionMemory);
        setSubjects(data.subjects);
        setTopics(data.topics);
        setScheduleConfig(data.scheduleConfig);
        setResources(data.resources);
        setNotes(data.notes);
        setA4Sheets(data.a4Sheets);
        setFlashcards(data.flashcards);
        setMcqs(data.mcqs);
        setCanvasWorkspace(data.canvasWorkspace);
        setPreferences(data.preferences);
        if (Array.isArray(quickCaps)) setNoteQuickCaptures(quickCaps);
        if (Array.isArray(customTpls)) setNoteCustomTemplates(customTpls);
        setPomodoroSecondsLeft((data.preferences.pomodoroSettings?.workMins || 25) * 60);
        setActiveSectionState(hydratedMemory.activeSection);
        const rememberedNoteId = hydratedMemory.notes.selectedNoteId;
        const validRememberedNote =
          rememberedNoteId && data.notes.some((n) => n.id === rememberedNoteId && !n.trashed)
            ? rememberedNoteId
            : null;
        setSelectedNoteIdState(validRememberedNote || data.notes.find((n) => !n.trashed)?.id || null);
        setSelectedFlashcardDeckId(data.flashcards[0]?.id || null);
        setSelectedMcqDeckId(data.mcqs[0]?.id || null);
        setBackupCheckpoints(checkpoints);
        setHasPreRestoreCheckpoint(Boolean(preRestore));
        setLoaded(true);
      }
    );
    return () => {
      alive = false;
    };
  }, []);

  // Sync 8-theme catalog & dark polarity class on <html>
  useEffect(() => {
    const root = document.documentElement;
    const themeId = preferences.themeId || 'light';
    const dark = isThemeDark(themeId);
    if (dark) root.classList.add('dark');
    else root.classList.remove('dark');
    root.setAttribute('data-theme', themeId);
  }, [preferences.themeId]);

  const updatePrefs = useCallback((patch: Partial<AppPreferences>) => {
    setPreferences((prev) => {
      const next = { ...prev, ...patch };
      schedulePutMeta('preferences', next, 250);
      return next;
    });
  }, []);

  // Keep AI Client synchronized with 5-slot Gemini Key Vault & Model selector + custom fallback chain
  useEffect(() => {
    setClientGeminiConfig({
      model: preferences.geminiModel || DEFAULT_GEMINI_MODEL_ID,
      customModel: preferences.geminiCustomModel || '',
      keys: normalizeGeminiKeys(preferences.geminiKeys),
      activeKeyIndex: clampGeminiKeyIndex(preferences.activeGeminiKeyIndex),
      fallbackOrder: normalizeFallbackOrder(preferences.geminiFallbackOrder),
      keyFallbackOrder: preferences.geminiKeyFallbackOrder,
      perKeyModelSequences: preferences.geminiPerKeyModelSequences,
    });
  }, [
    preferences.geminiModel,
    preferences.geminiCustomModel,
    preferences.geminiKeys,
    preferences.activeGeminiKeyIndex,
    preferences.geminiFallbackOrder,
    preferences.geminiKeyFallbackOrder,
    preferences.geminiPerKeyModelSequences,
  ]);

  useEffect(() => {
    setClientGeminiFallbackHandler((meta) => {
      if (meta.usedKeySlot >= 1 && meta.usedKeySlot <= 5) {
        updatePrefs({ activeGeminiKeyIndex: meta.usedKeySlot - 1 });
      }
      if (meta.fallbackNotes.length > 0) {
        showToast(meta.fallbackNotes[meta.fallbackNotes.length - 1], 'info');
      }
    });
    return () => setClientGeminiFallbackHandler(null);
  }, [showToast, updatePrefs]);

  // Enforce Section Focus Mode boundary & migrate legacy 'flashcards'/'mcqs' section routes cleanly
  const setActiveSection = useCallback((section: WorkspaceSection | 'flashcards' | 'mcqs') => {
    const normalized: WorkspaceSection =
      section === 'flashcards' || section === 'mcqs' ? 'practice' : section;
    setActiveSectionState(normalized);
    patchSectionMemory('activeSection', normalized);
    if (normalized !== 'canvas' && normalized !== 'notes') {
      setSectionFocusModeState(false);
    }
  }, []);

  const setSectionFocusMode = useCallback((enabled: boolean) => {
    setSectionFocusModeState(enabled);
  }, []);

  // Escape key exits section focus mode cleanly
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && sectionFocusMode) {
        setSectionFocusModeState(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [sectionFocusMode]);

  // Visibility-aware timestamp Pomodoro tick interval (zero drift when backgrounded)
  useEffect(() => {
    if (!pomodoroRunning) return;
    let lastEpochMs = Date.now();

    const applyElapsed = (elapsedSecs: number) => {
      if (elapsedSecs <= 0) return;
      setPomodoroSecondsLeft((prev) => {
        if (prev <= elapsedSecs) {
          setPomodoroRunning(false);
          setAlarmActive(true);
          if (pomodoroMode === 'work') {
            const today = formatLocalDateISO();
            const mins = preferences.pomodoroSettings?.workMins || 25;
            setPreferences((p) => {
              const prevToday = p.pomodoroToday?.date === today ? p.pomodoroToday : { date: today, sessions: 0, minutes: 0 };
              const prevDayLog = p.studyLogDates?.[today] || { focusMinutes: 0, checkins: 0 };
              const next: AppPreferences = {
                ...p,
                pomodoroToday: {
                  date: today,
                  sessions: prevToday.sessions + 1,
                  minutes: prevToday.minutes + mins,
                },
                studyLogDates: {
                  ...p.studyLogDates,
                  [today]: {
                    focusMinutes: prevDayLog.focusMinutes + mins,
                    checkins: prevDayLog.checkins + 1,
                  },
                },
              };
              void putMeta('preferences', next);
              return next;
            });
          }
          return 0;
        }
        return prev - elapsedSecs;
      });
    };

    const timer = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      const now = Date.now();
      const delta = Math.max(1, Math.floor((now - lastEpochMs) / 1000));
      lastEpochMs += delta * 1000;
      applyElapsed(delta);
    }, 1000);

    const onVisChange = () => {
      if (document.visibilityState === 'visible') {
        const now = Date.now();
        const delta = Math.floor((now - lastEpochMs) / 1000);
        if (delta > 0) {
          lastEpochMs += delta * 1000;
          applyElapsed(delta);
        }
      }
    };
    document.addEventListener('visibilitychange', onVisChange);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisChange);
    };
  }, [pomodoroRunning, pomodoroMode, preferences.pomodoroSettings?.workMins]);

  const durationForMode = useCallback(
    (mode: PomodoroMode, settings = preferences.pomodoroSettings) => {
      const m = mode === 'work' ? settings.workMins : mode === 'short' ? settings.shortMins : settings.longMins;
      return Math.max(10, Math.round((Number(m) || 25) * 60));
    },
    [preferences.pomodoroSettings]
  );

  const startPomodoro = useCallback(() => {
    setAlarmActive(false);
    setPomodoroRunning(true);
  }, []);

  const pausePomodoro = useCallback(() => {
    setPomodoroRunning(false);
  }, []);

  const resetPomodoro = useCallback(() => {
    setPomodoroRunning(false);
    setAlarmActive(false);
    setPomodoroSecondsLeft(durationForMode(pomodoroMode));
  }, [durationForMode, pomodoroMode]);

  const stopAndExitPomodoro = useCallback(() => {
    setPomodoroRunning(false);
    setAlarmActive(false);
    setPomodoroMinimized(false);
    setPomodoroOverlayOpen(false);
    setPomodoroSecondsLeft(durationForMode(pomodoroMode));
  }, [durationForMode, pomodoroMode]);

  const quickStartBackgroundFocus = useCallback(() => {
    setAlarmActive(false);
    setPomodoroOverlayOpen(false);
    setPomodoroMinimized(true);
    setPomodoroRunning(true);
  }, []);

  const setPomodoroModeDirect = useCallback(
    (mode: PomodoroMode) => {
      setPomodoroRunning(false);
      setAlarmActive(false);
      setPomodoroMode(mode);
      setPomodoroSecondsLeft(durationForMode(mode));
    },
    [durationForMode]
  );

  const cyclePomodoroMode = useCallback(() => {
    const order: PomodoroMode[] = ['work', 'short', 'long'];
    const next = order[(order.indexOf(pomodoroMode) + 1) % order.length];
    setPomodoroModeDirect(next);
  }, [pomodoroMode, setPomodoroModeDirect]);

  const dismissAlarm = useCallback(() => {
    setAlarmActive(false);
    setPomodoroSecondsLeft(durationForMode(pomodoroMode));
  }, [durationForMode, pomodoroMode]);

  const applyPomodoroSettings = useCallback(
    (settings: PomodoroSettings) => {
      const sanitized: PomodoroSettings = {
        workMins: Math.min(180, Math.max(0.5, Number(settings.workMins) || 25)),
        shortMins: Math.min(60, Math.max(0.5, Number(settings.shortMins) || 5)),
        longMins: Math.min(90, Math.max(0.5, Number(settings.longMins) || 15)),
      };
      updatePrefs({ pomodoroSettings: sanitized });
      if (!pomodoroRunning) {
        setPomodoroSecondsLeft(durationForMode(pomodoroMode, sanitized));
      }
      showToast('Focus timer presets saved', 'success');
    },
    [durationForMode, pomodoroMode, pomodoroRunning, showToast, updatePrefs]
  );

  const clearPomodoroStats = useCallback(() => {
    const today = formatLocalDateISO();
    updatePrefs({ pomodoroToday: { date: today, sessions: 0, minutes: 0 } });
    showToast('Today focus counter reset', 'info');
  }, [showToast, updatePrefs]);

  // Subject Actions
  const addSubject = useCallback(
    (input: { name: string; code: string; examDate?: string; colorTheme?: SubjectColorKey }) => {
      const assignedColor = input.colorTheme || SUBJECT_COLOR_ORDER[subjects.length % SUBJECT_COLOR_ORDER.length];
      const created: Subject = {
        id: `sub-${Date.now()}`,
        name: input.name.trim(),
        code: (input.code || input.name.slice(0, 6)).trim().toUpperCase(),
        examDate: input.examDate || '',
        colorTheme: assignedColor,
      };
      setSubjects((prev) => [...prev, created]);
      void upsertStoreItem('subjects', created);
      showToast(`Subject "${created.name}" added`, 'success');
      return created;
    },
    [showToast, subjects.length]
  );

  const updateSubject = useCallback(
    (id: string, patch: Partial<Subject>) => {
      let nextSubjectsSnapshot: Subject[] = [];
      setSubjects((prev) => {
        nextSubjectsSnapshot = prev.map((s) => {
          if (s.id !== id) return s;
          const next = { ...s, ...patch };
          void upsertStoreItem('subjects', next);
          return next;
        });
        return nextSubjectsSnapshot;
      });
      if (patch.examDate !== undefined && (scheduleConfig.horizonMode || 'exam_date') === 'exam_date') {
        const today = formatLocalDateISO();
        const updatedSubjects = subjects.map((s) => (s.id === id ? { ...s, ...patch } : s));
        setTopics((prev) => {
          if (!prev.some((t) => t.completed && t.subjectId === id)) return prev;
          const result = recalculateCompletedTopicsSchedulePure(prev, updatedSubjects, scheduleConfig, today);
          void replaceStoreItems('topics', result.nextTopics);
          return result.nextTopics;
        });
      }
    },
    [scheduleConfig, subjects]
  );

  const cycleSubjectColorTheme = useCallback(
    (id: string) => {
      setSubjects((prev) =>
        prev.map((s) => {
          if (s.id !== id) return s;
          const next: Subject = { ...s, colorTheme: getNextSubjectColor(s.colorTheme) };
          void upsertStoreItem('subjects', next);
          return next;
        })
      );
      showToast('Subject color theme updated', 'info');
    },
    [showToast]
  );

  const deleteSubject = useCallback(
    (id: string) => {
      const remainingSubjects = subjects.filter((s) => s.id !== id);
      const remainingTopics = topics.filter((t) => t.subjectId !== id);
      const validSubjectIds = new Set(remainingSubjects.map((s) => s.id));
      const validTopicIds = new Set(remainingTopics.map((t) => t.id));
      setSubjects(remainingSubjects);
      setTopics(remainingTopics);
      void replaceStoreItems('topics', remainingTopics);
      void deleteStoreItem('subjects', id);
      setScheduleConfig((prevCfg) => {
        const pruned = pruneOrphanedScheduleConfig(prevCfg, validSubjectIds, validTopicIds);
        if (pruned !== prevCfg) {
          void putMeta('scheduleConfig', pruned);
        }
        return pruned;
      });
      showToast('Subject and its syllabus topics removed', 'info');
    },
    [subjects, topics, showToast]
  );

  const clearSubjectTopics = useCallback(
    (subjectId: string) => {
      const remainingTopics = topics.filter((t) => t.subjectId !== subjectId);
      const validSubjectIds = new Set(subjects.map((s) => s.id));
      const validTopicIds = new Set(remainingTopics.map((t) => t.id));
      setTopics(remainingTopics);
      void replaceStoreItems('topics', remainingTopics);
      setScheduleConfig((prevCfg) => {
        const pruned = pruneOrphanedScheduleConfig(prevCfg, validSubjectIds, validTopicIds);
        if (pruned !== prevCfg) {
          void putMeta('scheduleConfig', pruned);
        }
        return pruned;
      });
      showToast('Cleared all topics in subject', 'info');
    },
    [subjects, topics, showToast]
  );

  // Topic & Scheduler Actions
  const addTopic = useCallback(
    (
      input: Omit<
        SyllabusTopic,
        'id' | 'completed' | 'completionDate' | 'revisionLevel' | 'revisionDates' | 'revisionHistory'
      >
    ) => {
      const created: SyllabusTopic = {
        ...input,
        id: `top-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        completed: false,
        completionDate: '',
        revisionLevel: 0,
        revisionDates: [],
        revisionHistory: [],
      };
      setTopics((prev) => [...prev, created]);
      void upsertStoreItem('topics', created);
      showToast(`Topic "${created.chapter}" added`, 'success');
      return created;
    },
    [showToast]
  );

  const updateTopic = useCallback((id: string, patch: Partial<SyllabusTopic>) => {
    setTopics((prev) =>
      prev.map((t) => {
        if (t.id !== id) return t;
        const next = { ...t, ...patch };
        void upsertStoreItem('topics', next);
        return next;
      })
    );
  }, []);

  const deleteTopic = useCallback(
    (id: string) => {
      const remainingTopics = topics.filter((t) => t.id !== id);
      const validSubjectIds = new Set(subjects.map((s) => s.id));
      const validTopicIds = new Set(remainingTopics.map((t) => t.id));
      setTopics(remainingTopics);
      void deleteStoreItem('topics', id);
      setScheduleConfig((prevCfg) => {
        const pruned = pruneOrphanedScheduleConfig(prevCfg, validSubjectIds, validTopicIds);
        if (pruned !== prevCfg) {
          void putMeta('scheduleConfig', pruned);
        }
        return pruned;
      });
      showToast('Topic deleted', 'info');
    },
    [subjects, topics, showToast]
  );

  const restoreTopic = useCallback(
    (topic: SyllabusTopic, index?: number) => {
      setTopics((prev) => {
        if (prev.some((t) => t.id === topic.id)) return prev;
        const next = [...prev];
        if (typeof index === 'number' && index >= 0 && index <= next.length) {
          next.splice(index, 0, topic);
        } else {
          next.push(topic);
        }
        return next;
      });
      void upsertStoreItem('topics', topic);
      showToast(`Restored "${topic.chapter}"`, 'success');
    },
    [showToast]
  );

  const toggleTopicComplete = useCallback(
    (id: string) => {
      const today = formatLocalDateISO();
      const subjectExamMap = new Map(subjects.map((s) => [s.id, s.examDate]));
      setTopics((prev) =>
        prev.map((t) => {
          if (t.id !== id) return t;
          const next = t.completed
            ? {
                ...t,
                completed: false,
                completionDate: '',
                revisionDates: [],
                revisionLevel: 0,
                revisionHistory: [],
                lastConfidence: undefined,
              }
            : completeTopicStudy(t, today, prev, scheduleConfig, subjectExamMap.get(t.subjectId));
          void upsertStoreItem('topics', next);
          return next;
        })
      );
      showToast('Study status & spaced revision loop updated', 'success');
    },
    [scheduleConfig, showToast, subjects]
  );

  const logTopicRevision = useCallback(
    (id: string, confidence: TopicConfidence) => {
      const today = formatLocalDateISO();
      const subjectExamMap = new Map(subjects.map((s) => [s.id, s.examDate]));
      setTopics((prev) =>
        prev.map((t) => {
          if (t.id !== id) return t;
          const next = logTopicRevisionWithConfidence(
            t,
            today,
            confidence,
            prev,
            scheduleConfig,
            subjectExamMap.get(t.subjectId)
          );
          void upsertStoreItem('topics', next);
          return next;
        })
      );
      showToast(`Revision logged (${confidence}) — adaptive loop updated`, 'success');
    },
    [scheduleConfig, showToast, subjects]
  );

  const recalculateCompletedTopicsSchedule = useCallback(
    (overrideConfig?: RevisionScheduleConfig) => {
      const activeCfg = overrideConfig || scheduleConfig;
      const today = formatLocalDateISO();
      const completedCount = topics.filter((t) => t.completed).length;
      setTopics((prev) => {
        const result = recalculateCompletedTopicsSchedulePure(prev, subjects, activeCfg, today);
        void replaceStoreItems('topics', result.nextTopics);
        return result.nextTopics;
      });
      showToast(
        completedCount > 0
          ? `Rescheduled spaced revision loops for ${completedCount} completed topic(s)`
          : 'Revision rule saved (no completed topics yet)',
        'success'
      );
    },
    [scheduleConfig, showToast, subjects, topics]
  );

  const reorderTopicInSubject = useCallback(
    (topicId: string, target: 'up' | 'down' | number | string) => {
      setTopics((prev) => {
        const next = reorderTopicsWithinSubject(prev, topicId, target);
        if (next !== prev) {
          void replaceStoreItems('topics', next);
        }
        return next;
      });
    },
    []
  );

  const reorderTopicByDrop = useCallback(
    (dragTopicId: string, targetTopicId: string, position: 'before' | 'after' = 'before') => {
      setTopics((prev) => {
        const next = reorderTopicsByDrop(prev, dragTopicId, targetTopicId, position);
        if (next !== prev) {
          void replaceStoreItems('topics', next);
        }
        return next;
      });
    },
    []
  );

  const snoozeTopicNextRevision = useCallback(
    (topicId: string, days: number = 1) => {
      const subjectExamMap = new Map(subjects.map((s) => [s.id, s.examDate]));
      setTopics((prev) =>
        prev.map((t) => {
          if (t.id !== topicId) return t;
          const horizon = resolveEffectiveStopHorizon(scheduleConfig, subjectExamMap.get(t.subjectId));
          const next = snoozeTopicRevisionPure(t, days, horizon.cutoffDateISO);
          void upsertStoreItem('topics', next);
          return next;
        })
      );
      showToast(`Next revision snoozed +${days}d`, 'info');
    },
    [scheduleConfig, showToast, subjects]
  );

  const applyAiPlannerOperations = useCallback(
    (operations: PlannerOperation[]) => {
      const today = formatLocalDateISO();
      setTopics((prev) => {
        const next = applyPlannerOperationsPure(prev, operations, scheduleConfig, today);
        void replaceStoreItems('topics', next);
        return next;
      });
      showToast(`Applied ${operations.length} AI strategist update(s)`, 'success');
    },
    [scheduleConfig, showToast]
  );

  const rebalanceOverdue = useCallback(() => {
    const today = formatLocalDateISO();
    setTopics((prev) => {
      const next = rebalanceOverdueTopics(prev, subjects, scheduleConfig, today);
      void replaceStoreItems('topics', next);
      return next;
    });
    showToast('Overdue study & revision items rebalanced cleanly from today', 'success');
  }, [subjects, scheduleConfig, showToast]);

  const updateScheduleConfig = useCallback((patch: Partial<RevisionScheduleConfig>) => {
    setScheduleConfig((prev) => {
      const next = { ...prev, ...patch };
      void putMeta('scheduleConfig', next);
      return next;
    });
  }, []);

  const saveRevisionBundle = useCallback(
    (bundle: RevisionRuleBundle) => {
      setScheduleConfig((prev) => {
        const exists = prev.bundles.some((b) => b.id === bundle.id);
        const bundles = exists
          ? prev.bundles.map((b) => (b.id === bundle.id ? bundle : b))
          : [...prev.bundles, bundle];
        const next = { ...prev, bundles };
        void putMeta('scheduleConfig', next);
        return next;
      });
      showToast(`Revision bundle "${bundle.name}" saved`, 'success');
    },
    [showToast]
  );

  const deleteRevisionBundle = useCallback((bundleId: string) => {
    setScheduleConfig((prev) => {
      const next = { ...prev, bundles: prev.bundles.filter((b) => b.id !== bundleId) };
      void putMeta('scheduleConfig', next);
      return next;
    });
  }, []);

  const resetSyllabusProgressSafe = useCallback(() => {
    setTopics((prev) => {
      const next = prev.map((t) => ({
        ...t,
        completed: false,
        completionDate: '',
        revisionLevel: 0,
        revisionDates: [],
        revisionHistory: [],
        lastConfidence: undefined,
      }));
      void replaceStoreItems('topics', next);
      return next;
    });
    showToast('Syllabus completion & revision ticks reset (topics kept safe)', 'info');
  }, [showToast]);

  // Resource Library Actions
  const addResource = useCallback(
    (input: Omit<StudyResource, 'id' | 'createdAt' | 'updatedAt'>) => {
      const now = Date.now();
      const created: StudyResource = {
        ...input,
        id: `res-${now}-${Math.random().toString(36).slice(2, 6)}`,
        createdAt: now,
        updatedAt: now,
      };
      setResources((prev) => [created, ...prev]);
      void upsertStoreItem('resources', created);
      showToast(`Saved "${created.title}" to Resource Library`, 'success');
      return created;
    },
    [showToast]
  );

  const updateResource = useCallback((id: string, patch: Partial<StudyResource>) => {
    setResources((prev) =>
      prev.map((r) => {
        if (r.id !== id) return r;
        const next = { ...r, ...patch, updatedAt: Date.now() };
        void upsertStoreItem('resources', next);
        return next;
      })
    );
  }, []);

  const updateStudyToolResourcePayload = useCallback(
    (resourceId: string, toolPayload: StudyToolArtifactPayload) => {
      setResources((prev) =>
        prev.map((r) => {
          if (r.id !== resourceId) return r;
          const next = { ...r, toolPayload, updatedAt: Date.now() };
          void upsertStoreItem('resources', next);
          return next;
        })
      );
    },
    []
  );

  const saveOrFindUrlResource = useCallback(
    (input: {
      url: string;
      title?: string;
      subjectId?: string;
      topicId?: string;
      pinned?: boolean;
      tags?: string[];
    }): StudyResource | null => {
      const parsed = parseLaunchpadUrl(input.url) || parseCanvasSupportedUrl(input.url);
      if (!parsed) {
        showToast('Enter a valid http:// or https:// URL', 'error');
        return null;
      }
      const existing = findExistingResourceMatch(resources, { url: parsed.safeUrl });
      if (existing) {
        if (input.pinned !== undefined && input.pinned !== existing.pinned) {
          updateResource(existing.id, { pinned: input.pinned });
        }
        return existing;
      }
      const kind: ResourceKind =
        parsed.kind === 'youtube' ? 'youtube' : parsed.kind === 'drive' ? 'drive' : 'web';
      const now = Date.now();
      const created: StudyResource = {
        id: `res-${now}-${Math.random().toString(36).slice(2, 6)}`,
        title:
          input.title?.trim() ||
          (parsed.kind === 'youtube'
            ? 'YouTube Study Lecture'
            : parsed.kind === 'drive'
              ? 'Google Drive Material'
              : parsed.displayHost),
        kind,
        subjectId: input.subjectId ?? '',
        topicId: input.topicId ?? '',
        url: parsed.safeUrl,
        pinned: Boolean(input.pinned),
        tags: Array.from(new Set([kind, ...(input.tags || [])])),
        createdAt: now,
        updatedAt: now,
      };
      setResources((prev) => [created, ...prev]);
      void upsertStoreItem('resources', created);
      showToast(`Saved "${created.title}" to Resource Library`, 'success');
      return created;
    },
    [resources, showToast, updateResource]
  );

  const deleteResource = useCallback(
    (id: string) => {
      const now = Date.now();
      const target = resources.find((r) => r.id === id);
      setResources((prev) =>
        prev.map((r) => {
          if (r.id !== id) return r;
          const next: StudyResource = { ...r, trashed: true, trashedAt: now, updatedAt: now };
          void upsertStoreItem('resources', next);
          return next;
        })
      );
      if (target?.linkedEntityId) {
        if (target.kind === 'flashcards') {
          setFlashcards((prev) =>
            prev.map((d) => {
              if (d.id !== target.linkedEntityId) return d;
              const next: FlashcardDeck = { ...d, trashed: true, trashedAt: now, updatedAt: now };
              void upsertStoreItem('flashcards', next);
              return next;
            })
          );
        } else if (target.kind === 'mcqs') {
          setMcqs((prev) =>
            prev.map((d) => {
              if (d.id !== target.linkedEntityId) return d;
              const next: McqDeck = { ...d, trashed: true, trashedAt: now, updatedAt: now };
              void upsertStoreItem('mcqs', next);
              return next;
            })
          );
        }
      }
      // Safely detach soft-deleted resource from any active/floating/docked Canvas Studio panes
      setCanvasWorkspace((prev) => {
        const cleaned = cleanCanvasAfterResourceDelete(prev, target || { id });
        if (cleaned !== prev) {
          void putMeta('canvasWorkspace', cleaned).catch(() => {});
        }
        return cleaned;
      });
      showToast(`Moved "${target?.title || 'Resource'}" to Recycle Bin`, 'info');
    },
    [resources, showToast]
  );

  const saveResourceAnnotations = useCallback((id: string, annotations: PdfHighlightAnnotation[]) => {
    setResources((prev) =>
      prev.map((r) => {
        if (r.id !== id) return r;
        const next = { ...r, annotations, updatedAt: Date.now() };
        void upsertStoreItem('resources', next);
        return next;
      })
    );
  }, []);

  // Notes & Linked A4 Actions
  const createNote = useCallback(
    (
      input?: Partial<
        Pick<
          StudyNote,
          'title' | 'contentHtml' | 'subjectId' | 'topicId' | 'paperStyle' | 'reviewStage' | 'color' | 'reminder' | 'fontSize' | 'sources' | 'templateId' | 'linkedNoteIds'
        >
      >
    ) => {
      const cleanHtml = sanitizeNoteHtml(input?.contentHtml ?? '');
      const created: StudyNote = {
        id: `note-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: input?.title?.trim() ?? '',
        contentHtml: cleanHtml,
        plainText: extractPlainTextFromSanitizedHtml(cleanHtml),
        subjectId: input?.subjectId ?? (subjects[0]?.id || ''),
        topicId: input?.topicId ?? '',
        paperStyle: input?.paperStyle || 'paper-mode-lines',
        color: input?.color || 'default',
        reminder: input?.reminder || '',
        fontSize: input?.fontSize || 'base',
        reviewStage: input?.reviewStage || 'unread',
        sources: input?.sources || [],
        templateId: input?.templateId,
        linkedNoteIds: input?.linkedNoteIds || [],
        starred: false,
        pinned: false,
        archived: false,
        trashed: false,
        updatedAt: Date.now(),
      };
      setNotes((prev) => [created, ...prev]);
      setSelectedNoteId(created.id);
      void upsertStoreItem('notes', created);
      return created;
    },
    [subjects]
  );

  const updateNote = useCallback((id: string, patch: Partial<StudyNote>) => {
    const isStructuralChange =
      patch.trashed !== undefined || patch.archived !== undefined || patch.locked !== undefined;
    const now = Date.now();
    setNotes((prev) =>
      prev.map((n) => {
        if (n.id !== id) return n;
        const contentHtml = patch.contentHtml !== undefined ? sanitizeNoteHtml(patch.contentHtml) : n.contentHtml;
        const plainText =
          patch.contentHtml !== undefined ? extractPlainTextFromSanitizedHtml(contentHtml) : n.plainText;
        const next: StudyNote = {
          ...n,
          ...patch,
          trashedAt:
            patch.trashed === true
              ? patch.trashedAt ?? now
              : patch.trashed === false
                ? undefined
                : n.trashedAt,
          contentHtml,
          plainText,
          updatedAt: now,
        };
        if (isStructuralChange) {
          void upsertStoreItem('notes', next);
        } else {
          scheduleUpsertStoreItem('notes', next, next.id, 320);
        }
        return next;
      })
    );
    if (patch.trashed === true) {
      setCanvasWorkspace((prev) => {
        const cleaned = cleanCanvasAfterResourceDelete(prev, { id });
        if (cleaned !== prev) {
          void putMeta('canvasWorkspace', cleaned).catch(() => {});
        }
        return cleaned;
      });
    }
  }, []);

  const deleteNotePermanently = useCallback(
    (id: string) => {
      const cleanup = cleanupNotesAndA4AfterPermanentNoteDeletes({
        deletedNoteIds: [id],
        notes,
        a4Sheets,
      });
      setNotes(cleanup.remainingNotes);
      void deleteStoreItem('notes', id);
      for (const updatedRef of cleanup.updatedReferenceNotes) {
        void upsertStoreItem('notes', updatedRef);
      }
      if (cleanup.removedA4NoteIds.length > 0) {
        setA4Sheets(cleanup.remainingA4Sheets);
        for (const a4Id of cleanup.removedA4NoteIds) {
          void deleteStoreItem('a4Sheets', a4Id);
        }
      }
      setCanvasWorkspace((prev) => {
        const cleaned = cleanCanvasWorkspaceOnPermanentEntityDelete(prev, [id], 'note');
        if (cleaned !== prev) {
          void putMeta('canvasWorkspace', cleaned).catch(() => {});
        }
        return cleaned;
      });
      setSelectedNoteIdState((cur) => {
        const next = cur === id ? null : cur;
        if (next !== cur) patchSectionMemory('notes', { selectedNoteId: next });
        return next;
      });
    },
    [a4Sheets, notes]
  );

  const appendHtmlToNote = useCallback(
    (noteId: string, htmlBlock: string) => {
      const safeAppend = sanitizeNoteHtml(htmlBlock);
      setNotes((prev) =>
        prev.map((n) => {
          if (n.id !== noteId) return n;
          const combined = sanitizeNoteHtml(`${n.contentHtml}${safeAppend}`);
          const next: StudyNote = {
            ...n,
            contentHtml: combined,
            plainText: extractPlainTextFromSanitizedHtml(combined),
            updatedAt: Date.now(),
          };
          void upsertStoreItem('notes', next);
          return next;
        })
      );
      showToast('Added to note', 'success');
    },
    [showToast]
  );

  const saveNoteSnapshot = useCallback(
    (noteId: string, reason: string = 'Manual Snapshot') => {
      setNotes((prev) =>
        prev.map((n) => {
          if (n.id !== noteId) return n;
          const snap: NoteSnapshot = {
            id: `snap-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            ts: Date.now(),
            reason,
            title: n.title,
            contentHtml: n.contentHtml,
          };
          const nextSnaps = [snap, ...(n.snapshots || [])].slice(0, 20);
          const next: StudyNote = { ...n, snapshots: nextSnaps };
          void upsertStoreItem('notes', next);
          return next;
        })
      );
      showToast('Recovery snapshot saved', 'success');
    },
    [showToast]
  );

  const restoreNoteSnapshot = useCallback(
    (noteId: string, snapshotId: string) => {
      setNotes((prev) =>
        prev.map((n) => {
          if (n.id !== noteId) return n;
          const target = (n.snapshots || []).find((s) => s.id === snapshotId);
          if (!target) return n;
          const beforeRestore: NoteSnapshot = {
            id: `snap-${Date.now()}-pre`,
            ts: Date.now(),
            reason: 'Before restore',
            title: n.title,
            contentHtml: n.contentHtml,
          };
          const cleanHtml = sanitizeNoteHtml(target.contentHtml);
          const next: StudyNote = {
            ...n,
            title: target.title,
            contentHtml: cleanHtml,
            plainText: extractPlainTextFromSanitizedHtml(cleanHtml),
            snapshots: [beforeRestore, ...(n.snapshots || [])].slice(0, 20),
            updatedAt: Date.now(),
          };
          void upsertStoreItem('notes', next);
          return next;
        })
      );
      showToast('Restored note version cleanly', 'success');
    },
    [showToast]
  );

  const getNoteA4Pages = useCallback(
    (noteId: string): A4Page[] => {
      const record = a4Sheets.find((a) => a.noteId === noteId);
      if (record && record.pages.length > 0) return record.pages;
      return [{ id: `a4-${noteId}-p1`, background: 'grid', template: 'grid', paperTint: 'white', orientation: 'portrait', strokes: [], textItems: [] }];
    },
    [a4Sheets]
  );

  const saveNoteA4Pages = useCallback((noteId: string, pages: A4Page[]) => {
    const rec: NoteA4SheetRecord = { noteId, pages, updatedAt: Date.now() };
    setA4Sheets((prev) => {
      const exists = prev.some((p) => p.noteId === noteId);
      return exists ? prev.map((p) => (p.noteId === noteId ? rec : p)) : [...prev, rec];
    });
    scheduleUpsertStoreItem('a4Sheets', rec, noteId, 300);
  }, []);

  // Notes 3.1: Quick Capture Inbox, Templates, Sources & Backlinks
  const addQuickCapture = useCallback(
    (input: Omit<NoteQuickCapture, 'id' | 'createdAt'>) => {
      const created: NoteQuickCapture = {
        ...input,
        id: `qc-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        createdAt: Date.now(),
      };
      setNoteQuickCaptures((prev) => {
        const next = [created, ...prev].slice(0, 80);
        void putMeta('noteQuickCaptures', next);
        return next;
      });
      showToast('Captured to Inbox', 'success');
      return created;
    },
    [showToast]
  );

  const deleteQuickCapture = useCallback((captureId: string) => {
    setNoteQuickCaptures((prev) => {
      const next = prev.filter((q) => q.id !== captureId);
      void putMeta('noteQuickCaptures', next);
      return next;
    });
  }, []);

  const promoteQuickCaptureToNote = useCallback(
    (captureId: string) => {
      const item = noteQuickCaptures.find((q) => q.id === captureId);
      if (!item) return null;
      const draft = quickCaptureToNoteDraft(item, subjects[0]?.id || '');
      const created = createNote(draft);
      deleteQuickCapture(captureId);
      showToast(`Converted capture into "${created.title || 'New Note'}"`, 'success');
      return created;
    },
    [createNote, deleteQuickCapture, noteQuickCaptures, showToast, subjects]
  );

  const appendQuickCaptureToNote = useCallback(
    (captureId: string, noteId: string) => {
      const item = noteQuickCaptures.find((q) => q.id === captureId);
      if (!item) return;
      const esc = (s: string) =>
        s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
      const block = item.url
        ? `<div data-callout="note"><strong>Quick Capture:</strong><p>${esc(item.text)}</p><p><a href="${esc(item.url)}">${esc(item.sourceTitle || item.url)}</a></p></div>`
        : `<p>${esc(item.text)}</p>`;
      appendHtmlToNote(noteId, block);
      deleteQuickCapture(captureId);
    },
    [appendHtmlToNote, deleteQuickCapture, noteQuickCaptures]
  );

  const saveNoteTemplate = useCallback(
    (input: {
      name: string;
      category: NoteTemplateItem['category'];
      description: string;
      paperStyle?: StudyNote['paperStyle'];
      contentHtml: string;
    }) => {
      const tpl: NoteTemplateItem = {
        id: `tpl-user-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        name: input.name.trim() || 'Custom Note Template',
        category: input.category || 'custom',
        description: input.description.trim() || 'Saved custom template',
        paperStyle: input.paperStyle || 'paper-mode-lines',
        contentHtml: sanitizeNoteHtml(input.contentHtml),
        isBuiltin: false,
        createdAt: Date.now(),
      };
      setNoteCustomTemplates((prev) => {
        const next = [tpl, ...prev].slice(0, 30);
        void putMeta('noteCustomTemplates', next);
        return next;
      });
      showToast(`Template "${tpl.name}" saved`, 'success');
      return tpl;
    },
    [showToast]
  );

  const deleteNoteTemplate = useCallback((templateId: string) => {
    setNoteCustomTemplates((prev) => {
      const next = prev.filter((t) => t.id !== templateId);
      void putMeta('noteCustomTemplates', next);
      return next;
    });
  }, []);

  const addNoteSourceRef = useCallback(
    (
      noteId: string,
      source: Omit<NoteSourceRef, 'id' | 'addedAt'> & { insertCitationBlock?: boolean }
    ) => {
      const { insertCitationBlock, ...rest } = source;
      const newSrc: NoteSourceRef = {
        ...rest,
        id: `nsrc-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        addedAt: Date.now(),
      };
      setNotes((prev) =>
        prev.map((n) => {
          if (n.id !== noteId) return n;
          const nextSources = [newSrc, ...(n.sources || [])];
          const nextHtml = insertCitationBlock
            ? sanitizeNoteHtml(`${n.contentHtml}${buildSourceCitationBlockHtml(newSrc)}`)
            : n.contentHtml;
          const next: StudyNote = {
            ...n,
            sources: nextSources,
            contentHtml: nextHtml,
            plainText: insertCitationBlock ? extractPlainTextFromSanitizedHtml(nextHtml) : n.plainText,
            updatedAt: Date.now(),
          };
          void upsertStoreItem('notes', next);
          return next;
        })
      );
      showToast(`Attached source "${newSrc.title}"`, 'success');
    },
    [showToast]
  );

  const removeNoteSourceRef = useCallback((noteId: string, sourceId: string) => {
    setNotes((prev) =>
      prev.map((n) => {
        if (n.id !== noteId) return n;
        const next: StudyNote = {
          ...n,
          sources: (n.sources || []).filter((s) => s.id !== sourceId),
          updatedAt: Date.now(),
        };
        void upsertStoreItem('notes', next);
        return next;
      })
    );
  }, []);

  const linkNoteToNote = useCallback(
    (sourceNoteId: string, targetNoteId: string) => {
      if (!sourceNoteId || !targetNoteId || sourceNoteId === targetNoteId) return;
      setNotes((prev) =>
        prev.map((n) => {
          if (n.id !== sourceNoteId) return n;
          const cur = n.linkedNoteIds || [];
          if (cur.includes(targetNoteId)) return n;
          const next = { ...n, linkedNoteIds: [...cur, targetNoteId], updatedAt: Date.now() };
          void upsertStoreItem('notes', next);
          return next;
        })
      );
      showToast('Linked note connected', 'success');
    },
    [showToast]
  );

  const unlinkNoteFromNote = useCallback((sourceNoteId: string, targetNoteId: string) => {
    setNotes((prev) =>
      prev.map((n) => {
        if (n.id !== sourceNoteId) return n;
        const next = {
          ...n,
          linkedNoteIds: (n.linkedNoteIds || []).filter((id) => id !== targetNoteId),
          updatedAt: Date.now(),
        };
        void upsertStoreItem('notes', next);
        return next;
      })
    );
  }, []);

  const createLinkedNoteFromNote = useCallback(
    (sourceNoteId: string, title: string) => {
      const parent = notes.find((n) => n.id === sourceNoteId);
      const created = createNote({
        title: title.trim() || 'Linked Note',
        subjectId: parent?.subjectId || subjects[0]?.id || '',
        topicId: parent?.topicId || '',
        linkedNoteIds: parent ? [parent.id] : [],
      });
      if (parent) {
        linkNoteToNote(parent.id, created.id);
      }
      return created;
    },
    [createNote, linkNoteToNote, notes, subjects]
  );

  // Flashcards Actions
  const rateFlashcard = useCallback((deckId: string, cardId: string, rating: FlashcardRating) => {
    const today = formatLocalDateISO();
    setFlashcards((prev) =>
      prev.map((deck) => {
        if (deck.id !== deckId) return deck;
        const nextDeck: FlashcardDeck = {
          ...deck,
          updatedAt: Date.now(),
          cards: deck.cards.map((c) => (c.id === cardId ? computeNextFlashcardReview(c, rating, today) : c)),
        };
        void upsertStoreItem('flashcards', nextDeck);
        return nextDeck;
      })
    );
  }, []);

  const createFlashcardDeck = useCallback(
    (input: {
      title: string;
      subjectId: string;
      topicId: string;
      cards: Array<{ question: string; answer: string; keyConceptTag?: string; examTip?: string; sourceCitation?: string }>;
    }) => {
      const today = formatLocalDateISO();
      const now = Date.now();
      const deck: FlashcardDeck = {
        id: `fc-${now}`,
        title: input.title.trim() || 'Active Recall Deck',
        subjectId: input.subjectId,
        topicId: input.topicId,
        updatedAt: now,
        cards: input.cards.map((c, i) => ({
          id: `card-${now}-${i}`,
          question: c.question,
          answer: c.answer,
          keyConceptTag: c.keyConceptTag,
          examTip: c.examTip,
          sourceCitation: c.sourceCitation,
          intervalDays: 1,
          easeFactor: 2.5,
          repetitions: 0,
          nextDueDate: today,
        })),
      };
      setFlashcards((prev) => [deck, ...prev]);
      setSelectedFlashcardDeckId(deck.id);
      void upsertStoreItem('flashcards', deck);

      const linkedResource: StudyResource = {
        id: `res-fc-${now}`,
        title: deck.title,
        kind: 'flashcards',
        url: '',
        pinned: false,
        subjectId: deck.subjectId,
        topicId: deck.topicId,
        tags: ['flashcards', 'study-studio'],
        linkedEntityId: deck.id,
        extractedText: deck.cards.map((c) => `${c.question} ${c.answer}`).join('\n').slice(0, 4000),
        createdAt: now,
        updatedAt: now,
      };
      setResources((prev) => [linkedResource, ...prev]);
      void upsertStoreItem('resources', linkedResource);

      showToast(`Flashcards "${deck.title}" saved to Resource Library`, 'success');
      return deck;
    },
    [showToast]
  );

  const updateFlashcardDeck = useCallback((deckId: string, patch: Partial<Pick<FlashcardDeck, 'title' | 'subjectId' | 'topicId'>>) => {
    setFlashcards((prev) =>
      prev.map((d) => {
        if (d.id !== deckId) return d;
        const next = { ...d, ...patch, updatedAt: Date.now() };
        void upsertStoreItem('flashcards', next);
        return next;
      })
    );
    setResources((prev) =>
      prev.map((r) => {
        if (r.linkedEntityId !== deckId || r.kind !== 'flashcards') return r;
        const next = {
          ...r,
          ...(patch.title !== undefined ? { title: patch.title } : {}),
          ...(patch.subjectId !== undefined ? { subjectId: patch.subjectId } : {}),
          ...(patch.topicId !== undefined ? { topicId: patch.topicId } : {}),
          updatedAt: Date.now(),
        };
        void upsertStoreItem('resources', next);
        return next;
      })
    );
  }, []);

  const deleteFlashcardDeck = useCallback(
    (deckId: string) => {
      const now = Date.now();
      const targetDeck = flashcards.find((d) => d.id === deckId);
      setFlashcards((prev) =>
        prev.map((d) => {
          if (d.id !== deckId) return d;
          const next: FlashcardDeck = { ...d, trashed: true, trashedAt: now, updatedAt: now };
          void upsertStoreItem('flashcards', next);
          return next;
        })
      );
      setResources((prev) =>
        prev.map((r) => {
          if (r.linkedEntityId !== deckId || r.kind !== 'flashcards') return r;
          const next: StudyResource = { ...r, trashed: true, trashedAt: now, updatedAt: now };
          void upsertStoreItem('resources', next);
          return next;
        })
      );
      setCanvasWorkspace((prev) => {
        const cleaned = cleanCanvasAfterResourceDelete(prev, { id: deckId, linkedEntityId: deckId });
        if (cleaned !== prev) {
          void putMeta('canvasWorkspace', cleaned).catch(() => {});
        }
        return cleaned;
      });
      showToast(`Moved "${targetDeck?.title || 'Flashcard deck'}" to Recycle Bin`, 'info');
    },
    [flashcards, showToast]
  );

  const addCardToDeck = useCallback(
    (deckId: string, card: { question: string; answer: string; keyConceptTag?: string; examTip?: string }) => {
      const today = formatLocalDateISO();
      setFlashcards((prev) =>
        prev.map((d) => {
          if (d.id !== deckId) return d;
          const nextCard: FlashcardItem = {
            id: `card-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            question: card.question.trim(),
            answer: card.answer.trim(),
            keyConceptTag: card.keyConceptTag?.trim() || undefined,
            examTip: card.examTip?.trim() || undefined,
            intervalDays: 1,
            easeFactor: 2.5,
            repetitions: 0,
            nextDueDate: today,
          };
          const next = { ...d, cards: [nextCard, ...d.cards], updatedAt: Date.now() };
          void upsertStoreItem('flashcards', next);
          return next;
        })
      );
      showToast('Flashcard added to deck', 'success');
    },
    [showToast]
  );

  const updateFlashcardItem = useCallback((deckId: string, cardId: string, patch: Partial<FlashcardItem>) => {
    setFlashcards((prev) =>
      prev.map((d) => {
        if (d.id !== deckId) return d;
        const next = {
          ...d,
          updatedAt: Date.now(),
          cards: d.cards.map((c) => (c.id === cardId ? { ...c, ...patch } : c)),
        };
        void upsertStoreItem('flashcards', next);
        return next;
      })
    );
  }, []);

  const deleteFlashcardItem = useCallback((deckId: string, cardId: string) => {
    setFlashcards((prev) =>
      prev.map((d) => {
        if (d.id !== deckId) return d;
        const next = { ...d, updatedAt: Date.now(), cards: d.cards.filter((c) => c.id !== cardId) };
        void upsertStoreItem('flashcards', next);
        return next;
      })
    );
  }, []);

  const shuffleFlashcardDeck = useCallback(
    (deckId: string) => {
      setFlashcards((prev) =>
        prev.map((d) => {
          if (d.id !== deckId) return d;
          const copy = [...d.cards];
          for (let i = copy.length - 1; i > 0; i -= 1) {
            const j = Math.floor(Math.random() * (i + 1));
            [copy[i], copy[j]] = [copy[j], copy[i]];
          }
          const next = { ...d, cards: copy, updatedAt: Date.now() };
          void upsertStoreItem('flashcards', next);
          return next;
        })
      );
      showToast('Deck cards shuffled', 'info');
    },
    [showToast]
  );

  // MCQs Actions
  const answerMcqQuestion = useCallback((deckId: string, questionId: string, selectedOption: string) => {
    setMcqs((prev) =>
      prev.map((deck) => {
        if (deck.id !== deckId) return deck;
        const nextDeck: McqDeck = {
          ...deck,
          updatedAt: Date.now(),
          questions: deck.questions.map((q) => {
            if (q.id !== questionId) return q;
            const togglingOff = q.selectedOption === selectedOption;
            const nextChoice = togglingOff ? undefined : selectedOption;
            const isWrong = Boolean(nextChoice && nextChoice !== q.correctAnswer);
            return {
              ...q,
              selectedOption: nextChoice,
              attemptedWrongOnce: q.attemptedWrongOnce || isWrong,
            };
          }),
        };
        void upsertStoreItem('mcqs', nextDeck);
        return nextDeck;
      })
    );
  }, []);

  const toggleMcqBookmark = useCallback((deckId: string, questionId: string) => {
    setMcqs((prev) =>
      prev.map((deck) => {
        if (deck.id !== deckId) return deck;
        const nextDeck: McqDeck = {
          ...deck,
          updatedAt: Date.now(),
          questions: deck.questions.map((q) =>
            q.id === questionId ? { ...q, bookmarked: !q.bookmarked } : q
          ),
        };
        void upsertStoreItem('mcqs', nextDeck);
        return nextDeck;
      })
    );
  }, []);

  const resetMcqDeckAttempts = useCallback((deckId: string) => {
    setMcqs((prev) =>
      prev.map((deck) => {
        if (deck.id !== deckId) return deck;
        const nextDeck: McqDeck = {
          ...deck,
          updatedAt: Date.now(),
          questions: deck.questions.map((q) => ({ ...q, selectedOption: undefined })),
        };
        void upsertStoreItem('mcqs', nextDeck);
        return nextDeck;
      })
    );
  }, []);

  const createMcqDeck = useCallback(
    (input: {
      title: string;
      subjectId: string;
      topicId: string;
      questions: Array<{
        caseScenario: string;
        question: string;
        options: string[];
        correctAnswer: string;
        explanation: string;
      }>;
    }) => {
      const now = Date.now();
      const deck: McqDeck = {
        id: `mcq-${now}`,
        title: input.title.trim() || 'Exam Practice Set',
        subjectId: input.subjectId,
        topicId: input.topicId,
        updatedAt: now,
        questions: input.questions.map((q, i) => ({
          ...q,
          id: `q-${now}-${i}`,
        })),
      };
      setMcqs((prev) => [deck, ...prev]);
      setSelectedMcqDeckId(deck.id);
      void upsertStoreItem('mcqs', deck);

      const linkedResource: StudyResource = {
        id: `res-mcq-${now}`,
        title: deck.title,
        kind: 'mcqs',
        url: '',
        pinned: false,
        subjectId: deck.subjectId,
        topicId: deck.topicId,
        tags: ['mcqs', 'study-studio'],
        linkedEntityId: deck.id,
        extractedText: deck.questions.map((q) => `${q.question} ${q.explanation}`).join('\n').slice(0, 4000),
        createdAt: now,
        updatedAt: now,
      };
      setResources((prev) => [linkedResource, ...prev]);
      void upsertStoreItem('resources', linkedResource);

      showToast(`MCQ set "${deck.title}" saved to Resource Library`, 'success');
      return deck;
    },
    [showToast]
  );

  const updateMcqDeck = useCallback((deckId: string, patch: Partial<Pick<McqDeck, 'title' | 'subjectId' | 'topicId'>>) => {
    setMcqs((prev) =>
      prev.map((d) => {
        if (d.id !== deckId) return d;
        const next = { ...d, ...patch, updatedAt: Date.now() };
        void upsertStoreItem('mcqs', next);
        return next;
      })
    );
    setResources((prev) =>
      prev.map((r) => {
        if (r.linkedEntityId !== deckId || r.kind !== 'mcqs') return r;
        const next = {
          ...r,
          ...(patch.title !== undefined ? { title: patch.title } : {}),
          ...(patch.subjectId !== undefined ? { subjectId: patch.subjectId } : {}),
          ...(patch.topicId !== undefined ? { topicId: patch.topicId } : {}),
          updatedAt: Date.now(),
        };
        void upsertStoreItem('resources', next);
        return next;
      })
    );
  }, []);

  const addMcqQuestionToDeck = useCallback(
    (deckId: string, q: Omit<McqQuestionItem, 'id'>) => {
      setMcqs((prev) =>
        prev.map((d) => {
          if (d.id !== deckId) return d;
          const nextQ: McqQuestionItem = { ...q, id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 5)}` };
          const next = { ...d, questions: [...d.questions, nextQ], updatedAt: Date.now() };
          void upsertStoreItem('mcqs', next);
          return next;
        })
      );
      showToast('MCQ added to bank', 'success');
    },
    [showToast]
  );

  const updateMcqQuestion = useCallback(
    (deckId: string, questionId: string, patch: Partial<McqQuestionItem>) => {
      setMcqs((prev) =>
        prev.map((d) => {
          if (d.id !== deckId) return d;
          const next: McqDeck = {
            ...d,
            updatedAt: Date.now(),
            questions: d.questions.map((q) => (q.id === questionId ? { ...q, ...patch } : q)),
          };
          void upsertStoreItem('mcqs', next);
          return next;
        })
      );
    },
    []
  );

  const deleteMcqQuestion = useCallback((deckId: string, questionId: string) => {
    setMcqs((prev) =>
      prev.map((d) => {
        if (d.id !== deckId) return d;
        const next = { ...d, questions: d.questions.filter((q) => q.id !== questionId), updatedAt: Date.now() };
        void upsertStoreItem('mcqs', next);
        return next;
      })
    );
  }, []);

  const deleteMcqDeck = useCallback(
    (deckId: string) => {
      const now = Date.now();
      const targetDeck = mcqs.find((d) => d.id === deckId);
      setMcqs((prev) =>
        prev.map((d) => {
          if (d.id !== deckId) return d;
          const next: McqDeck = { ...d, trashed: true, trashedAt: now, updatedAt: now };
          void upsertStoreItem('mcqs', next);
          return next;
        })
      );
      setResources((prev) =>
        prev.map((r) => {
          if (r.linkedEntityId !== deckId || r.kind !== 'mcqs') return r;
          const next: StudyResource = { ...r, trashed: true, trashedAt: now, updatedAt: now };
          void upsertStoreItem('resources', next);
          return next;
        })
      );
      setCanvasWorkspace((prev) => {
        const cleaned = cleanCanvasAfterResourceDelete(prev, { id: deckId, linkedEntityId: deckId });
        if (cleaned !== prev) {
          void putMeta('canvasWorkspace', cleaned).catch(() => {});
        }
        return cleaned;
      });
      showToast(`Moved "${targetDeck?.title || 'MCQ set'}" to Recycle Bin`, 'info');
    },
    [mcqs, showToast]
  );

  // Unified Recycle Bin (Bin) computed items & actions
  const activeResources = useMemo(() => resources.filter((r) => !r.trashed), [resources]);
  const activeFlashcards = useMemo(() => flashcards.filter((d) => !d.trashed), [flashcards]);
  const activeMcqs = useMemo(() => mcqs.filter((m) => !m.trashed), [mcqs]);

  const recycleBinItems = useMemo<RecycleBinItem[]>(
    () =>
      buildRecycleBinItemsPure({
        subjects,
        resources,
        notes,
        a4Sheets,
        flashcards,
        mcqs,
        trashedBoards: canvasWorkspace.trashedBoards,
        trashedQuests: canvasWorkspace.trashedQuests,
      }),
    [
      a4Sheets,
      canvasWorkspace.trashedBoards,
      canvasWorkspace.trashedQuests,
      flashcards,
      mcqs,
      notes,
      resources,
      subjects,
    ]
  );

  const restoreFromRecycleBin = useCallback(
    (entityKind: RecycleBinItem['entityKind'], id: string) => {
      const now = Date.now();
      if (entityKind === 'note') {
        let missingParent = false;
        setNotes((prev) =>
          prev.map((n) => {
            if (n.id !== id) return n;
            const parent = resolveRestoredParentAssignment({
              subjectId: n.subjectId,
              topicId: n.topicId,
              subjects,
              topics,
            });
            missingParent = parent.parentMissing;
            const next: StudyNote = {
              ...n,
              subjectId: parent.subjectId,
              topicId: parent.topicId,
              trashed: false,
              trashedAt: undefined,
              updatedAt: now,
            };
            void upsertStoreItem('notes', next);
            return next;
          })
        );
        showToast(
          missingParent
            ? 'Restored note (original subject/topic removed — moved to General)'
            : 'Restored note from Recycle Bin',
          'success'
        );
        return;
      }

      if (entityKind === 'flashcard') {
        let missingParent = false;
        setFlashcards((prev) =>
          prev.map((d) => {
            if (d.id !== id) return d;
            const parent = resolveRestoredParentAssignment({
              subjectId: d.subjectId,
              topicId: d.topicId,
              subjects,
              topics,
            });
            missingParent = parent.parentMissing;
            const next: FlashcardDeck = {
              ...d,
              subjectId: parent.subjectId,
              topicId: parent.topicId,
              trashed: false,
              trashedAt: undefined,
              updatedAt: now,
            };
            void upsertStoreItem('flashcards', next);
            return next;
          })
        );
        setResources((prev) =>
          prev.map((r) => {
            if (r.linkedEntityId !== id || r.kind !== 'flashcards') return r;
            const parent = resolveRestoredParentAssignment({
              subjectId: r.subjectId,
              topicId: r.topicId,
              subjects,
              topics,
            });
            const next: StudyResource = {
              ...r,
              subjectId: parent.subjectId,
              topicId: parent.topicId,
              trashed: false,
              trashedAt: undefined,
              updatedAt: now,
            };
            void upsertStoreItem('resources', next);
            return next;
          })
        );
        showToast(
          missingParent
            ? 'Restored flashcard deck (moved to General)'
            : 'Restored flashcard deck from Recycle Bin',
          'success'
        );
        return;
      }

      if (entityKind === 'mcq') {
        let missingParent = false;
        setMcqs((prev) =>
          prev.map((d) => {
            if (d.id !== id) return d;
            const parent = resolveRestoredParentAssignment({
              subjectId: d.subjectId,
              topicId: d.topicId,
              subjects,
              topics,
            });
            missingParent = parent.parentMissing;
            const next: McqDeck = {
              ...d,
              subjectId: parent.subjectId,
              topicId: parent.topicId,
              trashed: false,
              trashedAt: undefined,
              updatedAt: now,
            };
            void upsertStoreItem('mcqs', next);
            return next;
          })
        );
        setResources((prev) =>
          prev.map((r) => {
            if (r.linkedEntityId !== id || r.kind !== 'mcqs') return r;
            const parent = resolveRestoredParentAssignment({
              subjectId: r.subjectId,
              topicId: r.topicId,
              subjects,
              topics,
            });
            const next: StudyResource = {
              ...r,
              subjectId: parent.subjectId,
              topicId: parent.topicId,
              trashed: false,
              trashedAt: undefined,
              updatedAt: now,
            };
            void upsertStoreItem('resources', next);
            return next;
          })
        );
        showToast(
          missingParent
            ? 'Restored MCQ set (moved to General)'
            : 'Restored MCQ set from Recycle Bin',
          'success'
        );
        return;
      }

      if (entityKind === 'board') {
        setCanvasWorkspace((prev) => {
          const trashed = prev.trashedBoards || [];
          const targetBoard = trashed.find((b) => b.id === id);
          if (!targetBoard) return prev;
          const { trashedAt: _ignored, ...restoredBoard } = targetBoard;
          const parent = resolveRestoredParentAssignment({
            subjectId: restoredBoard.subjectId,
            topicId: restoredBoard.topicId,
            subjects,
            topics,
          });
          const nextBoard: CanvasStudyBoard = {
            ...restoredBoard,
            subjectId: parent.subjectId || undefined,
            topicId: parent.topicId || undefined,
            updatedAt: now,
          };
          const next: CanvasWorkspaceState = {
            ...prev,
            trashedBoards: trashed.filter((b) => b.id !== id),
            boards: [...(prev.boards || []), nextBoard],
            activeBoardId: prev.activeBoardId || nextBoard.id,
          };
          void putMeta('canvasWorkspace', next).catch(() => {});
          return next;
        });
        showToast('Restored Spatial Desk from Recycle Bin', 'success');
        return;
      }

      if (entityKind === 'quest') {
        setCanvasWorkspace((prev) => {
          const trashed = prev.trashedQuests || [];
          const targetQuest = trashed.find((q) => q.id === id);
          if (!targetQuest) return prev;
          const { trashedAt: _ignored, ...restoredQuest } = targetQuest;
          const parent = resolveRestoredParentAssignment({
            subjectId: restoredQuest.subjectId,
            topicId: restoredQuest.topicId,
            subjects,
            topics,
          });
          const nextQuest: CanvasStudyQuest = {
            ...restoredQuest,
            subjectId: parent.subjectId || undefined,
            topicId: parent.topicId || undefined,
            updatedAt: now,
          };
          const next: CanvasWorkspaceState = {
            ...prev,
            trashedQuests: trashed.filter((q) => q.id !== id),
            customQuests: [nextQuest, ...(prev.customQuests || [])],
            activeQuestId: prev.activeQuestId || nextQuest.id,
          };
          void putMeta('canvasWorkspace', next).catch(() => {});
          return next;
        });
        showToast('Restored Study Quest from Recycle Bin', 'success');
        return;
      }

      const targetRes = resources.find((r) => r.id === id);
      let missingResParent = false;
      setResources((prev) =>
        prev.map((r) => {
          if (r.id !== id) return r;
          const parent = resolveRestoredParentAssignment({
            subjectId: r.subjectId,
            topicId: r.topicId,
            subjects,
            topics,
          });
          missingResParent = parent.parentMissing;
          const next: StudyResource = {
            ...r,
            subjectId: parent.subjectId,
            topicId: parent.topicId,
            trashed: false,
            trashedAt: undefined,
            updatedAt: now,
          };
          void upsertStoreItem('resources', next);
          return next;
        })
      );
      if (targetRes?.linkedEntityId) {
        if (targetRes.kind === 'flashcards') {
          setFlashcards((prev) =>
            prev.map((d) => {
              if (d.id !== targetRes.linkedEntityId) return d;
              const parent = resolveRestoredParentAssignment({
                subjectId: d.subjectId,
                topicId: d.topicId,
                subjects,
                topics,
              });
              const next: FlashcardDeck = {
                ...d,
                subjectId: parent.subjectId,
                topicId: parent.topicId,
                trashed: false,
                trashedAt: undefined,
                updatedAt: now,
              };
              void upsertStoreItem('flashcards', next);
              return next;
            })
          );
        } else if (targetRes.kind === 'mcqs') {
          setMcqs((prev) =>
            prev.map((d) => {
              if (d.id !== targetRes.linkedEntityId) return d;
              const parent = resolveRestoredParentAssignment({
                subjectId: d.subjectId,
                topicId: d.topicId,
                subjects,
                topics,
              });
              const next: McqDeck = {
                ...d,
                subjectId: parent.subjectId,
                topicId: parent.topicId,
                trashed: false,
                trashedAt: undefined,
                updatedAt: now,
              };
              void upsertStoreItem('mcqs', next);
              return next;
            })
          );
        }
      }
      showToast(
        missingResParent
          ? `Restored "${targetRes?.title || 'Resource'}" (moved to General)`
          : `Restored "${targetRes?.title || 'Resource'}" from Recycle Bin`,
        'success'
      );
    },
    [resources, showToast, subjects, topics]
  );

  const deletePermanentlyFromRecycleBin = useCallback(
    (entityKind: RecycleBinItem['entityKind'], id: string) => {
      if (entityKind === 'note') {
        deleteNotePermanently(id);
        showToast('Note & linked A4 sheet permanently deleted', 'info');
        return;
      }

      if (entityKind === 'flashcard') {
        setFlashcards((prev) => prev.filter((d) => d.id !== id));
        void deleteStoreItem('flashcards', id);
        const linkedIds = resources
          .filter((r) => r.linkedEntityId === id && r.kind === 'flashcards')
          .map((r) => r.id);
        if (linkedIds.length > 0) {
          setResources((prev) => prev.filter((r) => !linkedIds.includes(r.id)));
          linkedIds.forEach((rid) => void deleteStoreItem('resources', rid));
        }
        setCanvasWorkspace((prev) => {
          const cleaned = cleanCanvasWorkspaceOnPermanentEntityDelete(prev, [id, ...linkedIds], 'flashcard');
          if (cleaned !== prev) void putMeta('canvasWorkspace', cleaned).catch(() => {});
          return cleaned;
        });
        showToast('Flashcard deck permanently deleted', 'info');
        return;
      }

      if (entityKind === 'mcq') {
        setMcqs((prev) => prev.filter((d) => d.id !== id));
        void deleteStoreItem('mcqs', id);
        const linkedIds = resources
          .filter((r) => r.linkedEntityId === id && r.kind === 'mcqs')
          .map((r) => r.id);
        if (linkedIds.length > 0) {
          setResources((prev) => prev.filter((r) => !linkedIds.includes(r.id)));
          linkedIds.forEach((rid) => void deleteStoreItem('resources', rid));
        }
        setCanvasWorkspace((prev) => {
          const cleaned = cleanCanvasWorkspaceOnPermanentEntityDelete(prev, [id, ...linkedIds], 'mcq');
          if (cleaned !== prev) void putMeta('canvasWorkspace', cleaned).catch(() => {});
          return cleaned;
        });
        showToast('MCQ set permanently deleted', 'info');
        return;
      }

      if (entityKind === 'board' || entityKind === 'quest') {
        setCanvasWorkspace((prev) => {
          const cleaned = cleanCanvasWorkspaceOnPermanentEntityDelete(prev, [id], entityKind);
          if (cleaned !== prev) void putMeta('canvasWorkspace', cleaned).catch(() => {});
          return cleaned;
        });
        showToast(
          entityKind === 'board' ? 'Spatial Desk permanently deleted' : 'Study Quest permanently deleted',
          'info'
        );
        return;
      }

      const target = resources.find((r) => r.id === id);
      setResources((prev) => prev.filter((r) => r.id !== id));
      void deleteStoreItem('resources', id);
      const removedIds = [id];
      if (target?.linkedEntityId) {
        removedIds.push(target.linkedEntityId);
        if (target.kind === 'flashcards') {
          setFlashcards((prev) => prev.filter((d) => d.id !== target.linkedEntityId));
          void deleteStoreItem('flashcards', target.linkedEntityId);
        } else if (target.kind === 'mcqs') {
          setMcqs((prev) => prev.filter((d) => d.id !== target.linkedEntityId));
          void deleteStoreItem('mcqs', target.linkedEntityId);
        }
      }
      setCanvasWorkspace((prev) => {
        const cleaned = cleanCanvasWorkspaceOnPermanentEntityDelete(prev, removedIds, 'resource');
        if (cleaned !== prev) void putMeta('canvasWorkspace', cleaned).catch(() => {});
        return cleaned;
      });
      showToast('Resource permanently deleted', 'info');
    },
    [deleteNotePermanently, resources, showToast]
  );

  const deleteManyFromRecycleBin = useCallback(
    (targets: Array<{ entityKind: RecycleBinItem['entityKind']; id: string }>) => {
      if (targets.length === 0) return;
      const noteIds: string[] = [];
      const resIds = new Set<string>();
      const fcIds = new Set<string>();
      const mcqIds = new Set<string>();
      const boardIds: string[] = [];
      const questIds: string[] = [];

      for (const item of targets) {
        if (item.entityKind === 'note') noteIds.push(item.id);
        else if (item.entityKind === 'resource') {
          resIds.add(item.id);
          const targetRes = resources.find((r) => r.id === item.id);
          if (targetRes?.linkedEntityId) {
            if (targetRes.kind === 'flashcards') fcIds.add(targetRes.linkedEntityId);
            else if (targetRes.kind === 'mcqs') mcqIds.add(targetRes.linkedEntityId);
          }
        } else if (item.entityKind === 'flashcard') {
          fcIds.add(item.id);
          resources
            .filter((r) => r.linkedEntityId === item.id && r.kind === 'flashcards')
            .forEach((r) => resIds.add(r.id));
        } else if (item.entityKind === 'mcq') {
          mcqIds.add(item.id);
          resources
            .filter((r) => r.linkedEntityId === item.id && r.kind === 'mcqs')
            .forEach((r) => resIds.add(r.id));
        } else if (item.entityKind === 'board') {
          boardIds.push(item.id);
        } else if (item.entityKind === 'quest') {
          questIds.push(item.id);
        }
      }

      if (noteIds.length > 0) {
        const cleanup = cleanupNotesAndA4AfterPermanentNoteDeletes({
          deletedNoteIds: noteIds,
          notes,
          a4Sheets,
        });
        setNotes(cleanup.remainingNotes);
        noteIds.forEach((id) => void deleteStoreItem('notes', id));
        cleanup.updatedReferenceNotes.forEach((n) => void upsertStoreItem('notes', n));
        setA4Sheets(cleanup.remainingA4Sheets);
        cleanup.removedA4NoteIds.forEach((id) => void deleteStoreItem('a4Sheets', id));
        setSelectedNoteIdState((cur) => (cur && noteIds.includes(cur) ? null : cur));
      }

      if (resIds.size > 0) {
        setResources((prev) => prev.filter((r) => !resIds.has(r.id)));
        resIds.forEach((id) => void deleteStoreItem('resources', id));
      }
      if (fcIds.size > 0) {
        setFlashcards((prev) => prev.filter((d) => !fcIds.has(d.id)));
        fcIds.forEach((id) => void deleteStoreItem('flashcards', id));
      }
      if (mcqIds.size > 0) {
        setMcqs((prev) => prev.filter((m) => !mcqIds.has(m.id)));
        mcqIds.forEach((id) => void deleteStoreItem('mcqs', id));
      }

      const allEntityIds = [
        ...noteIds,
        ...Array.from(resIds),
        ...Array.from(fcIds),
        ...Array.from(mcqIds),
        ...boardIds,
        ...questIds,
      ];
      if (allEntityIds.length > 0) {
        setCanvasWorkspace((prev) => {
          const cleaned = cleanCanvasWorkspaceOnPermanentEntityDelete(prev, allEntityIds);
          if (cleaned !== prev) void putMeta('canvasWorkspace', cleaned).catch(() => {});
          return cleaned;
        });
      }

      showToast(`Permanently deleted ${targets.length} item${targets.length === 1 ? '' : 's'}`, 'info');
    },
    [a4Sheets, notes, resources, showToast]
  );

  const restoreManyFromRecycleBin = useCallback(
    (targets: Array<{ entityKind: RecycleBinItem['entityKind']; id: string }>) => {
      if (targets.length === 0) return;
      for (const item of targets) {
        restoreFromRecycleBin(item.entityKind, item.id);
      }
      showToast(`Restored ${targets.length} item${targets.length === 1 ? '' : 's'} from Recycle Bin`, 'success');
    },
    [restoreFromRecycleBin, showToast]
  );

  const purgeExpiredRecycleBin = useCallback(
    (days = RECYCLE_BIN_RETENTION_DAYS) => {
      const expired = findExpiredRecycleBinItems(recycleBinItems, Date.now(), days);
      if (expired.length === 0) {
        showToast(`No items older than ${days} days to purge`, 'info');
        return;
      }
      deleteManyFromRecycleBin(expired.map((item) => ({ entityKind: item.entityKind, id: item.id })));
    },
    [deleteManyFromRecycleBin, recycleBinItems, showToast]
  );

  const emptyRecycleBin = useCallback(() => {
    const trashedResIds = resources.filter((r) => r.trashed).map((r) => r.id);
    const trashedNoteIds = notes.filter((n) => n.trashed).map((n) => n.id);
    const trashedFcIds = flashcards.filter((d) => d.trashed).map((d) => d.id);
    const trashedMcqIds = mcqs.filter((m) => m.trashed).map((m) => m.id);
    const trashedBoardIds = (canvasWorkspace.trashedBoards || []).map((b) => b.id);
    const trashedQuestIds = (canvasWorkspace.trashedQuests || []).map((q) => q.id);

    if (trashedResIds.length > 0) {
      setResources((prev) => prev.filter((r) => !r.trashed));
      trashedResIds.forEach((id) => void deleteStoreItem('resources', id));
    }
    if (trashedNoteIds.length > 0 || a4Sheets.length > 0) {
      const cleanup = cleanupNotesAndA4AfterPermanentNoteDeletes({
        deletedNoteIds: trashedNoteIds,
        notes,
        a4Sheets,
      });
      if (trashedNoteIds.length > 0) {
        setNotes(cleanup.remainingNotes);
        trashedNoteIds.forEach((id) => void deleteStoreItem('notes', id));
        cleanup.updatedReferenceNotes.forEach((n) => void upsertStoreItem('notes', n));
        setSelectedNoteIdState((cur) => (cur && trashedNoteIds.includes(cur) ? null : cur));
      }
      if (cleanup.removedA4NoteIds.length > 0) {
        setA4Sheets(cleanup.remainingA4Sheets);
        cleanup.removedA4NoteIds.forEach((id) => void deleteStoreItem('a4Sheets', id));
      }
    }
    if (trashedFcIds.length > 0) {
      setFlashcards((prev) => prev.filter((d) => !d.trashed));
      trashedFcIds.forEach((id) => void deleteStoreItem('flashcards', id));
    }
    if (trashedMcqIds.length > 0) {
      setMcqs((prev) => prev.filter((m) => !m.trashed));
      trashedMcqIds.forEach((id) => void deleteStoreItem('mcqs', id));
    }

    const allIds = [
      ...trashedResIds,
      ...trashedNoteIds,
      ...trashedFcIds,
      ...trashedMcqIds,
      ...trashedBoardIds,
      ...trashedQuestIds,
    ];
    setCanvasWorkspace((prev) => {
      const cleaned = cleanCanvasWorkspaceOnPermanentEntityDelete(
        {
          ...prev,
          trashedBoards: [],
          trashedQuests: [],
        },
        allIds
      );
      void putMeta('canvasWorkspace', cleaned).catch(() => {});
      return cleaned;
    });

    showToast('Recycle Bin emptied permanently', 'info');
  }, [
    a4Sheets,
    canvasWorkspace.trashedBoards,
    canvasWorkspace.trashedQuests,
    flashcards,
    mcqs,
    notes,
    resources,
    showToast,
  ]);

  // Canvas Study Workspace Actions (Debounced + Immediate Structural Persistence)
  const flushCanvasPersistence = useCallback((stateToPersist?: CanvasWorkspaceState) => {
    if (canvasPersistTimerRef.current !== null) {
      window.clearTimeout(canvasPersistTimerRef.current);
      canvasPersistTimerRef.current = null;
    }
    const target = stateToPersist || latestCanvasRef.current;
    void putMeta('canvasWorkspace', target).catch((err) => {
      console.warn('Canvas workspace save skipped:', err);
    });
  }, []);

  const commitCanvas = useCallback(
    (updater: (prev: CanvasWorkspaceState) => CanvasWorkspaceState, immediate = true) => {
      setCanvasWorkspace((prev) => {
        const next = updater(prev);
        if (next === prev) return prev;
        latestCanvasRef.current = next;
        if (immediate) {
          flushCanvasPersistence(next);
        } else {
          if (canvasPersistTimerRef.current !== null) {
            window.clearTimeout(canvasPersistTimerRef.current);
          }
          canvasPersistTimerRef.current = window.setTimeout(() => {
            canvasPersistTimerRef.current = null;
            void putMeta('canvasWorkspace', latestCanvasRef.current).catch(() => {});
          }, 400);
        }
        return next;
      });
    },
    [flushCanvasPersistence]
  );

  // Flush pending canvas/video state cleanly on tab hide or unload
  useEffect(() => {
    latestCanvasRef.current = canvasWorkspace;
  }, [canvasWorkspace]);

  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        flushCanvasPersistence();
      }
    };
    const onPageHide = () => flushCanvasPersistence();
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, [flushCanvasPersistence]);

  const setCanvasStageBounds = useCallback((bounds: WorkspaceBounds) => {
    if (bounds.width > 120 && bounds.height > 120) {
      canvasStageBoundsRef.current = bounds;
    }
  }, []);

  const openMaterialInOpenCanvas = useCallback(
    (input: Omit<OpenInOpenCanvasInput, 'bounds'>) => {
      let overflowedFloat = false;
      let overflowedDock = false;
      let displacedFloatTitle: string | undefined;
      let displacedDockTitle: string | undefined;
      commitCanvas((prev) => {
        const res = openMaterialInOpenCanvasPure(prev, {
          ...input,
          bounds: canvasStageBoundsRef.current,
        });
        overflowedFloat = res.overflowedToFloat;
        overflowedDock = Boolean(res.overflowedToDock);
        displacedFloatTitle = res.displacedToFloatTitle;
        displacedDockTitle = res.displacedToDockTitle;
        return res.nextState;
      });
      setActiveSection('canvas');
      if (overflowedDock) {
        showToast(`2 split slots full — parked "${input.title}" in Bottom Dock`, 'info');
      } else if (overflowedFloat) {
        showToast(`3 split slots full — opened "${input.title}" as Floating window`, 'info');
      } else if (displacedDockTitle) {
        showToast(`Swapped in "${input.title}" · parked "${displacedDockTitle}" in Bottom Dock`, 'info');
      } else if (displacedFloatTitle) {
        showToast(`Replaced split with "${input.title}" · moved "${displacedFloatTitle}" to Floating`, 'info');
      }
    },
    [commitCanvas, setActiveSection, showToast]
  );

  const openInCanvas = useCallback(
    (params: {
      kind: CanvasTabKind;
      entityId: string;
      title: string;
      url?: string;
      subjectId?: string;
      topicId?: string;
      temporary?: boolean;
      targetPane?: LegacyOrModernDestination;
    }) => {
      const dest: OpenInOpenCanvasInput['destination'] =
        params.targetPane === 'floating'
          ? 'floating'
          : params.targetPane === 'dock'
            ? 'dock'
            : params.targetPane === 'focus'
              ? 'focus'
              : 'auto';
      openMaterialInOpenCanvas({
        kind: params.kind,
        entityId: params.entityId,
        title: params.title,
        url: params.url,
        subjectId: params.subjectId,
        topicId: params.topicId,
        temporary: params.temporary,
        destination: dest,
      });
    },
    [openMaterialInOpenCanvas]
  );

  const openLaunchpadInCanvas = useCallback(
    (targetPane?: LegacyOrModernDestination | CanvasLaunchpadMode) => {
      setActiveSection('canvas');
      if (
        targetPane === 'split' ||
        targetPane === 'floating' ||
        targetPane === 'compact' ||
        targetPane === 'modal' ||
        targetPane === 'docked'
      ) {
        setLaunchpadMode(targetPane);
      } else {
        setLaunchpadMode('modal');
      }
    },
    [setActiveSection]
  );

  const openMultipleNotesInCanvas = useCallback(
    (noteIds: string[]) => {
      const selected = noteIds
        .map((id) => notes.find((n) => n.id === id && !n.trashed))
        .filter((n): n is StudyNote => Boolean(n));
      if (selected.length === 0) return;
      selected.forEach((n, idx) => {
        openInCanvas({
          kind: 'note',
          entityId: n.id,
          title: n.title || 'Untitled Note',
          subjectId: n.subjectId,
          topicId: n.topicId,
          targetPane: idx === 0 ? 'active-pane' : idx === 1 ? 'split' : 'extended',
        });
      });
    },
    [notes, openInCanvas]
  );

  const openCustomUrlInCanvas = useCallback(
    (
      rawUrl: string,
      title?: string,
      targetPane: LegacyOrModernDestination = 'active-pane',
      meta?: { subjectId?: string; topicId?: string; temporary?: boolean }
    ) => {
      const parsed = parseLaunchpadUrl(rawUrl) || parseCanvasSupportedUrl(rawUrl);
      if (!parsed) {
        showToast('Enter a valid http(s) URL, YouTube link, Google Drive link, or institutional portal', 'error');
        return false;
      }
      const existingResource = findExistingResourceMatch(activeResources, { url: parsed.safeUrl });
      const kind: CanvasTabKind = parsed.kind === 'youtube' ? 'youtube' : 'web';
      const resolvedTitle =
        existingResource?.title ||
        title?.trim() ||
        (parsed.kind === 'youtube'
          ? `YouTube (${parsed.youtubeVideoId})`
          : parsed.kind === 'drive'
            ? 'Google Drive Material'
            : parsed.displayHost);

      openInCanvas({
        kind,
        entityId: existingResource?.id || `url-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        title: resolvedTitle,
        url: existingResource?.url || parsed.safeUrl,
        subjectId: existingResource?.subjectId ?? meta?.subjectId,
        topicId: existingResource?.topicId ?? meta?.topicId,
        temporary: existingResource ? false : meta?.temporary,
        targetPane,
      });
      return true;
    },
    [activeResources, openInCanvas, showToast]
  );

  const createAndOpenNoteInCanvas = useCallback(
    (
      title?: string,
      subjectId?: string,
      topicId?: string,
      targetPane: LegacyOrModernDestination = 'active-pane'
    ) => {
      const note = createNote({ title: title?.trim() ?? '', subjectId, topicId });
      openInCanvas({
        kind: 'note',
        entityId: note.id,
        title: note.title || 'Untitled Note',
        subjectId: note.subjectId,
        topicId: note.topicId,
        targetPane,
      });
      return note;
    },
    [createNote, openInCanvas]
  );

  const closeCanvasTab = useCallback(
    (tabId: string) => {
      clearDriveTabAllMarkup(tabId);
      commitCanvas((prev) => closeTabOpenCanvasPure(prev, tabId));
    },
    [commitCanvas]
  );

  const hideCanvasTabToIdle = useCallback(
    (tabId: string) => {
      commitCanvas((prev) => hideTabToIdleOpenCanvasPure(prev, tabId));
      showToast('Closed from screen — kept idle in top tab bar', 'info');
    },
    [commitCanvas, showToast]
  );

  const closeOtherCanvasTabs = useCallback(
    (keepTabId: string) => {
      commitCanvas((prev) => {
        const keepSet = new Set([keepTabId, ...prev.tabs.filter((t) => t.pinned).map((t) => t.id)]);
        const toClose = prev.tabs.filter((t) => !keepSet.has(t.id) && t.kind !== 'launchpad');
        let next = prev;
        for (const t of toClose) {
          clearDriveTabAllMarkup(t.id);
          next = closeTabAndUpdateState(next, t.id).nextState;
        }
        return next;
      });
    },
    [commitCanvas]
  );

  const closeUnpinnedCanvasTabs = useCallback(() => {
    commitCanvas((prev) => {
      const toClose = prev.tabs.filter((t) => !t.pinned && t.kind !== 'launchpad');
      let next = prev;
      for (const t of toClose) {
        clearDriveTabAllMarkup(t.id);
        next = closeTabAndUpdateState(next, t.id).nextState;
      }
      return next;
    });
  }, [commitCanvas]);

  const togglePinCanvasTab = useCallback(
    (tabId: string) => {
      commitCanvas((prev) => {
        const updated = prev.tabs.map((t) => (t.id === tabId ? { ...t, pinned: !t.pinned } : t));
        return { ...prev, tabs: sortCanvasTabsWithPins(updated) };
      });
    },
    [commitCanvas]
  );

  const toggleCanvasTabLock = useCallback(
    (tabId: string) => {
      let lockedNow = false;
      commitCanvas((prev) => {
        const current = prev.lockedTabIds || [];
        const exists = current.includes(tabId);
        lockedNow = !exists;
        const nextLocked = exists
          ? current.filter((id) => id !== tabId)
          : [...current, tabId];
        return {
          ...prev,
          lockedTabIds: nextLocked,
        };
      });
      showToast(
        lockedNow
          ? 'Window locked awake — protected from auto-sleep'
          : 'Window unlocked — returns to smart auto-sleep',
        'info'
      );
    },
    [commitCanvas, showToast]
  );

  const reorderCanvasTab = useCallback(
    (dragTabId: string, targetTabId: string) => {
      commitCanvas((prev) => ({
        ...prev,
        tabs: reorderCanvasTabs(prev.tabs, dragTabId, targetTabId),
      }));
    },
    [commitCanvas]
  );

  const reopenLastClosedCanvasTab = useCallback(
    (tabId?: string) => {
      const stack = canvasWorkspace.closedTabs || [];
      if (stack.length === 0) {
        showToast('No recently closed tabs', 'info');
        return;
      }
      let reopenedTitle = stack[0].title;
      commitCanvas((prev) => {
        const res = reopenClosedTabFromStack(prev, tabId);
        if (res.reopened) reopenedTitle = res.reopened.title;
        return res.nextState;
      });
      showToast(`Reopened "${reopenedTitle}"`, 'success');
    },
    [canvasWorkspace.closedTabs, commitCanvas, showToast]
  );

  const assignTabToPane = useCallback(
    (paneIndex: PaneIndex4, tabId: string | null) => {
      commitCanvas((prev) => {
        const paneTabIds: [string | null, string | null, string | null, string | null] = [
          prev.paneTabIds[0] || null,
          prev.paneTabIds[1] || null,
          prev.paneTabIds[2] || null,
          prev.paneTabIds[3] || null,
        ];
        paneTabIds[paneIndex] = tabId;
        const draft = { ...prev, paneTabIds, activePaneIndex: paneIndex };
        return pushWorkspaceLayoutHistory(
          prev,
          applyAutoFloatForDisplacedVideos(prev, draft, canvasStageBoundsRef.current)
        );
      });
    },
    [commitCanvas]
  );

  const setActivePaneIndex = useCallback(
    (paneIndex: PaneIndex4) => {
      commitCanvas((prev) => (prev.activePaneIndex === paneIndex ? prev : { ...prev, activePaneIndex: paneIndex }));
    },
    [commitCanvas]
  );

  const setCanvasLayoutMode = useCallback(
    (mode: CanvasLayoutMode) => {
      commitCanvas((prev) => {
        const paneTabIds: [string | null, string | null, string | null, string | null] = [
          prev.paneTabIds[0] || null,
          prev.paneTabIds[1] || null,
          prev.paneTabIds[2] || null,
          prev.paneTabIds[3] || null,
        ];
        const floatingSet = new Set((prev.floatingWindows || []).map((f) => f.tabId));
        const pickFallback = (exclude: Array<string | null>) =>
          prev.tabs.find((t) => !exclude.includes(t.id) && !floatingSet.has(t.id) && t.kind !== 'launchpad')?.id ||
          prev.tabs.find((t) => !exclude.includes(t.id) && t.kind !== 'launchpad')?.id ||
          prev.tabs.find((t) => t.kind !== 'launchpad')?.id ||
          prev.tabs[0]?.id ||
          null;

        if (mode !== 'single' && !paneTabIds[1]) {
          paneTabIds[1] = pickFallback([paneTabIds[0]]);
        }
        if ((mode === 'triple' || mode === 'triple-col' || mode === 'triple-row' || mode === 'quad') && !paneTabIds[2]) {
          paneTabIds[2] = pickFallback([paneTabIds[0], paneTabIds[1]]);
        }
        if (mode === 'quad' && !paneTabIds[3]) {
          paneTabIds[3] = pickFallback([paneTabIds[0], paneTabIds[1], paneTabIds[2]]);
        }
        const draft: CanvasWorkspaceState = {
          ...prev,
          layoutMode: mode,
          paneTabIds,
          expandedPaneIndex: null,
          studioFullViewPaneIndex: null,
        };
        return pushWorkspaceLayoutHistory(
          prev,
          applyAutoFloatForDisplacedVideos(prev, draft, canvasStageBoundsRef.current)
        );
      });
    },
    [commitCanvas]
  );

  const setCanvasSplitRatio = useCallback(
    (ratio: number) => {
      commitCanvas(
        (prev) => ({
          ...prev,
          splitRatio: Math.min(85, Math.max(15, Math.round(ratio * 10) / 10)),
          expandedPaneIndex: null,
        }),
        false
      );
    },
    [commitCanvas]
  );

  const setTripleSplitRatios = useCallback(
    (primaryPct: number, secondaryPct: number) => {
      const p1 = Math.min(85, Math.max(15, Math.round(primaryPct * 10) / 10));
      const p2 = Math.min(85, Math.max(15, Math.round(secondaryPct * 10) / 10));
      commitCanvas(
        (prev) => ({
          ...prev,
          splitRatio: p1,
          secondarySplitRatio: p2,
          expandedPaneIndex: null,
        }),
        false
      );
    },
    [commitCanvas]
  );

  const setQuadSplitRatios = useCallback(
    (ratios: Partial<CanvasQuadRatios>) => {
      commitCanvas(
        (prev) => {
          const cur = prev.quadRatios || { colPct: 50, leftRowPct: 50, rightRowPct: 50 };
          const clamp = (v: number | undefined, fb: number) =>
            v === undefined ? fb : Math.min(80, Math.max(20, Math.round(v * 10) / 10));
          return {
            ...prev,
            quadRatios: {
              colPct: clamp(ratios.colPct, cur.colPct),
              leftRowPct: clamp(ratios.leftRowPct, cur.leftRowPct),
              rightRowPct: clamp(ratios.rightRowPct, cur.rightRowPct),
            },
            expandedPaneIndex: null,
          };
        },
        false
      );
    },
    [commitCanvas]
  );

  const setTripleLayoutOrientation = useCallback(
    (orientation: 'left-stack' | 'right-stack') => {
      commitCanvas((prev) => ({ ...prev, tripleLayoutOrientation: orientation }));
    },
    [commitCanvas]
  );

  const toggleExpandStudioPane = useCallback(
    (paneIndex: PaneIndex4) => {
      commitCanvas((prev) => toggleExpandStudioPanePure(prev, paneIndex));
    },
    [commitCanvas]
  );

  const toggleStudioFullViewPane = useCallback(
    (paneIndex: PaneIndex4) => {
      commitCanvas((prev) => toggleStudioFullViewPanePure(prev, paneIndex));
    },
    [commitCanvas]
  );

  const gatherAllStudioWindows = useCallback(() => {
    commitCanvas((prev) => pushWorkspaceLayoutHistory(prev, gatherAllStudioWindowsPure(prev)));
    showToast('Gathered all active windows into Split Studio', 'info');
  }, [commitCanvas, showToast]);

  const swapCanvasPanes = useCallback(
    (idxA: PaneIndex4, idxB: PaneIndex4) => {
      commitCanvas((prev) => swapCanvasPanesPure(prev, idxA, idxB));
    },
    [commitCanvas]
  );

  const applyStudioPaneDrop = useCallback(
    (params: {
      tabId: string;
      sourcePaneIndex?: PaneIndex4;
      targetPaneIndex: PaneIndex4;
      zone: StudioPaneDropZone;
      conflictResolution?: 'swap' | 'replace';
    }) => {
      commitCanvas((prev) =>
        pushWorkspaceLayoutHistory(
          prev,
          applyStudioPaneDropPure(prev, {
            ...params,
            bounds: canvasStageBoundsRef.current,
          })
        )
      );
    },
    [commitCanvas]
  );

  const resetCanvasLayout = useCallback(() => {
    commitCanvas((prev) => resetCanvasLayoutPure(prev));
    showToast('Split ratios reset to default', 'info');
  }, [commitCanvas, showToast]);

  const undoCanvasLayout = useCallback(() => {
    commitCanvas((prev) => undoFluidWorkspace(prev));
  }, [commitCanvas]);

  const redoCanvasLayout = useCallback(() => {
    commitCanvas((prev) => redoFluidWorkspace(prev));
  }, [commitCanvas]);

  const setWindowSidebarOpen = useCallback(
    (open: boolean) => {
      commitCanvas((prev) => ({ ...prev, windowSidebarOpen: open }));
    },
    [commitCanvas]
  );

  const setTabGroupBy = useCallback(
    (tabGroupBy: CanvasTabGroupBy) => {
      commitCanvas((prev) => ({ ...prev, tabGroupBy }));
    },
    [commitCanvas]
  );

  const floatCanvasTab = useCallback(
    (tabId: string) => {
      commitCanvas(
        (prev) =>
          moveTabBetweenSplitAndFloatPure(prev, tabId, 'floating', {
            bounds: canvasStageBoundsRef.current,
          }).nextState
      );
    },
    [commitCanvas]
  );

  const dockCanvasWindow = useCallback(
    (tabId: string, paneIndex?: PaneIndex4) => {
      let displacedTitle: string | undefined;
      commitCanvas((prev) => {
        const res = moveTabBetweenSplitAndFloatPure(prev, tabId, 'split', {
          slotIndex: paneIndex !== undefined && paneIndex < 3 ? (paneIndex as 0 | 1 | 2) : undefined,
          bounds: canvasStageBoundsRef.current,
        });
        displacedTitle = res.displacedToFloatTitle;
        return res.nextState;
      });
      if (displacedTitle) {
        showToast(`Moved "${displacedTitle}" to Floating window`, 'info');
      }
    },
    [commitCanvas, showToast]
  );

  const dockFloatingWindowToLeaf = useCallback(
    (tabId: string, _leafId: string, zone: 'left' | 'right' | 'top' | 'bottom' | 'center' = 'right') => {
      const slotIndex: 0 | 1 | 2 | undefined =
        zone === 'left' ? 0 : zone === 'right' ? 1 : zone === 'bottom' ? 2 : undefined;
      commitCanvas(
        (prev) =>
          moveTabBetweenSplitAndFloatPure(prev, tabId, 'split', {
            slotIndex,
            bounds: canvasStageBoundsRef.current,
          }).nextState
      );
    },
    [commitCanvas]
  );

  const updateFloatingWindow = useCallback(
    (tabId: string, patch: Partial<CanvasFloatingWindow>) => {
      commitCanvas(
        (prev) => {
          const tab = prev.tabs.find((t) => t.id === tabId);
          const mins = tab ? MIN_CONTENT_DIMENSIONS[tab.kind] : { minW: 260, minH: 180 };
          return {
            ...prev,
            floatingWindows: (prev.floatingWindows || []).map((fw) => {
              if (fw.tabId !== tabId) return fw;
              const merged = { ...fw, ...patch };
              if (!merged.maximized) {
                const clamped = clampFloatingRect(
                  merged,
                  canvasStageBoundsRef.current,
                  mins.minW,
                  mins.minH
                );
                return { ...merged, ...clamped };
              }
              return merged;
            }),
          };
        },
        false
      );
    },
    [commitCanvas]
  );

  const bringFloatingWindowFront = useCallback(
    (tabId: string) => {
      commitCanvas((prev) => ({
        ...prev,
        floatingWindows: bringFloatingWindowToFront(prev.floatingWindows, tabId),
      }));
    },
    [commitCanvas]
  );

  const sendFloatingWindowBack = useCallback(
    (tabId: string) => {
      commitCanvas((prev) => ({
        ...prev,
        floatingWindows: sendFloatingWindowToBack(prev.floatingWindows, tabId),
      }));
    },
    [commitCanvas]
  );

  const toggleMinimizeFloating = useCallback(
    (tabId: string) => {
      commitCanvas((prev) => {
        const list = prev.floatingWindows || [];
        const target = list.find((fw) => fw.tabId === tabId);
        if (!target) return prev;
        const restoring = Boolean(target.minimized);
        const maxZ = Math.max(40, ...list.map((f) => f.zIndex));
        let nextList = list.map((fw) =>
          fw.tabId === tabId
            ? { ...fw, minimized: !fw.minimized, zIndex: restoring ? maxZ + 1 : fw.zIndex }
            : fw
        );
        if (restoring) {
          const profile = prev.canvasSettings?.windowPowerProfile || 'adaptive';
          const cap = profile === 'cool-saver' ? 2 : profile === 'high-multitask' ? 4 : 3;
          const lockedSet = new Set(prev.lockedTabIds || []);
          const visible = nextList.filter((f) => !f.minimized);
          if (visible.length > cap) {
            const toMin = new Set(
              visible
                .filter((f) => f.tabId !== tabId && !f.pinnedOnTop && !lockedSet.has(f.tabId))
                .sort((a, b) => a.zIndex - b.zIndex)
                .slice(0, visible.length - cap)
                .map((f) => f.tabId)
            );
            if (toMin.size > 0) {
              nextList = nextList.map((f) => (toMin.has(f.tabId) ? { ...f, minimized: true } : f));
            }
          }
        }
        return {
          ...prev,
          floatingWindows: nextList,
        };
      });
    },
    [commitCanvas]
  );

  const toggleMaximizeFloating = useCallback(
    (tabId: string) => {
      commitCanvas((prev) => ({
        ...prev,
        floatingWindows: (prev.floatingWindows || []).map((fw) => {
          if (fw.tabId !== tabId) return fw;
          if (fw.maximized) {
            const restored = fw.prevRect || { x: 40, y: 24, w: 560, h: 420 };
            return { ...fw, ...restored, maximized: false, minimized: false, prevRect: undefined };
          }
          const b = canvasStageBoundsRef.current;
          return {
            ...fw,
            prevRect: { x: fw.x, y: fw.y, w: fw.w, h: fw.h },
            x: 8,
            y: 8,
            w: Math.max(320, b.width - 16),
            h: Math.max(240, b.height - 16),
            maximized: true,
            minimized: false,
          };
        }),
      }));
    },
    [commitCanvas]
  );

  const togglePinFloatingOnTop = useCallback(
    (tabId: string) => {
      commitCanvas((prev) => ({
        ...prev,
        floatingWindows: toggleFloatingPinOnTop(prev.floatingWindows, tabId),
      }));
    },
    [commitCanvas]
  );

  const toggleFloatingCompact = useCallback(
    (tabId: string) => {
      commitCanvas((prev) => ({
        ...prev,
        floatingWindows: toggleFloatingCompactMode(prev.floatingWindows, tabId),
      }));
    },
    [commitCanvas]
  );

  const setFloatingGroup = useCallback(
    (tabId: string, groupId?: string) => {
      commitCanvas((prev) => ({
        ...prev,
        floatingWindows: setFloatingWindowGroup(prev.floatingWindows, tabId, groupId),
      }));
    },
    [commitCanvas]
  );

  const restoreClosedFloatingWindow = useCallback(
    (tabId?: string) => {
      commitCanvas((prev) => restoreRecentlyClosedAsFloating(prev, tabId, canvasStageBoundsRef.current));
      showToast('Restored closed window as floating panel', 'info');
    },
    [commitCanvas, showToast]
  );

  const saveWorkspacePreset = useCallback(
    (name: string) => {
      commitCanvas((prev) => {
        const preset = createOpenCanvasSavedGroupPure(prev, name);
        return {
          ...prev,
          savedWorkspaces: [preset, ...(prev.savedWorkspaces || [])].slice(0, 12),
        };
      });
      showToast(`Saved Study Group "${name.trim() || 'Snapshot'}"`, 'success');
    },
    [commitCanvas, showToast]
  );

  const restoreWorkspacePreset = useCallback(
    (presetId: string) => {
      commitCanvas((prev) => {
        const preset = (prev.savedWorkspaces || []).find((p) => p.id === presetId);
        if (!preset) return prev;
        return restoreOpenCanvasSavedGroupPure(prev, preset, canvasStageBoundsRef.current);
      });
      showToast('Study Group restored (splits, floating & dock)', 'success');
    },
    [commitCanvas, showToast]
  );

  const setCanvasPresentationMode = useCallback(
    (mode: CanvasPresentationMode) => {
      commitCanvas((prev) => setPresentationModePure(prev, mode));
    },
    [commitCanvas]
  );

  const setActiveSplitLeaf = useCallback(
    (leafId: string) => {
      commitCanvas(
        (prev) => (prev.activeSplitLeafId === leafId ? prev : { ...prev, activeSplitLeafId: leafId }),
        false
      );
    },
    [commitCanvas]
  );

  const assignTabToSplitLeaf = useCallback(
    (leafId: string, tabId: string | null) => {
      commitCanvas((prev) => {
        const migrated = prev.splitTree ? prev : migrateCanvasWorkspaceV2ToV3(prev);
        const nextTree = setLeafTab(migrated.splitTree!, leafId, tabId);
        return syncFluidState({
          ...migrated,
          splitTree: nextTree,
          activeSplitLeafId: leafId,
          supportingTabIds: tabId
            ? (migrated.supportingTabIds || []).filter((id) => id !== tabId)
            : migrated.supportingTabIds,
          floatingWindows: tabId
            ? (migrated.floatingWindows || []).filter((f) => f.tabId !== tabId)
            : migrated.floatingWindows,
        });
      });
    },
    [commitCanvas]
  );

  const applyFluidDrop = useCallback(
    (params: {
      tabId: string;
      sourceLeafId?: string;
      targetLeafId: string;
      zone: 'left' | 'right' | 'top' | 'bottom' | 'center';
      conflictResolution?: 'swap' | 'replace';
    }) => {
      commitCanvas((prev) => applyFluidDropPure(prev, params));
    },
    [commitCanvas]
  );

  const resizeFluidSplitBranch = useCallback(
    (branchId: string, ratio: number) => {
      commitCanvas((prev) => {
        const migrated = prev.splitTree ? prev : migrateCanvasWorkspaceV2ToV3(prev);
        const nextTree = updateSplitBranchRatio(
          migrated.splitTree!,
          branchId,
          ratio,
          migrated.tabs,
          canvasStageBoundsRef.current
        );
        return syncFluidState({ ...migrated, splitTree: nextTree });
      }, false);
    },
    [commitCanvas]
  );

  const removeFluidSplitLeaf = useCallback(
    (leafId: string) => {
      commitCanvas((prev) => {
        const migrated = prev.splitTree ? prev : migrateCanvasWorkspaceV2ToV3(prev);
        const leaves = collectSplitLeaves(migrated.splitTree!);
        const leaf = leaves.find((l) => l.id === leafId);
        if (!leaf) return migrated;
        if (leaves.length <= 1) {
          return leaf.tabId ? moveTabToSupportingPure(migrated, leaf.tabId) : migrated;
        }
        const nextTree = removeLeafFromSplit(migrated.splitTree!, leafId) || createSplitLeaf(null);
        const nextSupporting = leaf.tabId
          ? [leaf.tabId, ...(migrated.supportingTabIds || [])]
          : migrated.supportingTabIds;
        return syncFluidState({
          ...migrated,
          splitTree: nextTree,
          supportingTabIds: nextSupporting,
          expandedNodeId: migrated.expandedNodeId === leafId ? null : migrated.expandedNodeId,
        });
      });
    },
    [commitCanvas]
  );

  const toggleExpandSplitLeaf = useCallback(
    (leafId: string) => {
      commitCanvas((prev) => toggleExpandSplitNodePure(prev, leafId));
    },
    [commitCanvas]
  );

  const moveTabToSupporting = useCallback(
    (tabId: string) => {
      commitCanvas((prev) => moveTabToSupportingPure(prev, tabId));
    },
    [commitCanvas]
  );

  const promoteSupportingTab = useCallback(
    (tabId: string, action: 'focus' | 'split' | 'swap-primary') => {
      commitCanvas((prev) => promoteSupportingTabPure(prev, tabId, action));
    },
    [commitCanvas]
  );

  const moveTabToExtended = useCallback(
    (tabId: string, opts?: { wing?: CanvasExtendedWing; w?: number; h?: number; reveal?: boolean }) => {
      commitCanvas((prev) =>
        moveTabToExtendedPure(prev, tabId, { ...opts, bounds: canvasStageBoundsRef.current })
      );
    },
    [commitCanvas]
  );

  const promoteExtendedTab = useCallback(
    (tabId: string, action: 'focus' | 'split' | 'swap-primary' | 'reveal-in-place') => {
      commitCanvas((prev) => promoteExtendedTabPure(prev, tabId, action, canvasStageBoundsRef.current));
    },
    [commitCanvas]
  );

  const glideVirtualViewport = useCallback(
    (input: { offsetX?: number; offsetY?: number; deltaX?: number; deltaY?: number; snapToNearest?: boolean }) => {
      commitCanvas(
        (prev) => glideVirtualViewportPure(prev, input, canvasStageBoundsRef.current),
        false
      );
    },
    [commitCanvas]
  );

  const revealExtendedWindow = useCallback(
    (tabId: string | null) => {
      commitCanvas((prev) => glideToRevealExtendedWindowPure(prev, tabId, canvasStageBoundsRef.current));
    },
    [commitCanvas]
  );

  const resizeExtendedWindow = useCallback(
    (tabId: string, w: number, h: number) => {
      commitCanvas(
        (prev) => resizeExtendedWindowPure(prev, tabId, w, h, canvasStageBoundsRef.current),
        false
      );
    },
    [commitCanvas]
  );

  const recoverOffscreenWindows = useCallback(() => {
    commitCanvas((prev) => recoverAllOffscreenWindowsPure(prev, canvasStageBoundsRef.current));
    showToast('Recovered all floating and extended windows into view', 'success');
  }, [commitCanvas, showToast]);

  const applyFluidArrangement = useCallback(
    (suggestion: CanvasArrangementSuggestion) => {
      commitCanvas((prev) => applyArrangementSuggestionPure(prev, suggestion, canvasStageBoundsRef.current));
      showToast(`Applied "${suggestion.label}"`, 'success');
    },
    [commitCanvas, showToast]
  );

  const openSpatialDeskInCanvas = useCallback(
    (boardId?: string, target: 'active-pane' | 'split' | 'floating' | 'supporting' | 'extended' = 'active-pane') => {
      const ws = latestCanvasRef.current;
      const ensured = ensureWorkspaceBoards(ws);
      const targetBoard =
        (boardId && ensured.boards.find((b) => b.id === boardId)) ||
        ensured.boards.find((b) => b.id === ensured.activeBoardId) ||
        ensured.boards[0];
      if (!targetBoard) return;
      if (targetBoard.id !== ws.activeBoardId) {
        commitCanvas((prev) => ({ ...prev, boards: ensured.boards, activeBoardId: targetBoard.id }));
      }
      openInCanvas({
        kind: 'spatial',
        entityId: targetBoard.id,
        title: targetBoard.name || 'Spatial Desk',
        subjectId: targetBoard.subjectId,
        topicId: targetBoard.topicId,
        targetPane: target,
      });
    },
    [commitCanvas, openInCanvas]
  );

  const unhibernateTab = useCallback(
    (tabId: string) => {
      commitCanvas((prev) => ({
        ...prev,
        hibernatedTabIds: (prev.hibernatedTabIds || []).filter((id) => id !== tabId),
      }), false);
    },
    [commitCanvas]
  );

  const updateWorkspacePresetSnapshot = useCallback(
    (presetId: string) => {
      commitCanvas((prev) => updateOpenCanvasSavedGroupSnapshotPure(prev, presetId));
      showToast('Updated Study Group with current layout', 'success');
    },
    [commitCanvas, showToast]
  );

  const renameWorkspacePreset = useCallback(
    (presetId: string, name: string) => {
      commitCanvas((prev) => ({
        ...prev,
        savedWorkspaces: renameSavedWorkspacePresetPure(prev.savedWorkspaces, presetId, name),
      }));
    },
    [commitCanvas]
  );

  const deleteWorkspacePreset = useCallback(
    (presetId: string) => {
      commitCanvas((prev) => ({
        ...prev,
        savedWorkspaces: deleteSavedWorkspacePresetPure(prev.savedWorkspaces, presetId),
      }));
    },
    [commitCanvas]
  );

  const applyWorkspaceTemplate = useCallback(
    (templateId: CanvasWorkspaceTemplateId) => {
      commitCanvas((prev) =>
        applySmartWorkspaceTemplatePure(prev, templateId, canvasStageBoundsRef.current)
      );
      showToast('Applied workspace template', 'success');
    },
    [commitCanvas, showToast]
  );

  const toggleFavoriteLaunchItem = useCallback(
    (launchKey: string) => {
      commitCanvas((prev) => {
        const existing = prev.favoriteLaunchIds || [];
        const has = existing.includes(launchKey);
        return {
          ...prev,
          favoriteLaunchIds: has
            ? existing.filter((id) => id !== launchKey)
            : [launchKey, ...existing].slice(0, 40),
        };
      });
    },
    [commitCanvas]
  );

  const recordLaunchItemUsage = useCallback(
    (launchKey: string) => {
      commitCanvas((prev) => ({
        ...prev,
        recentLaunchIds: [
          { id: launchKey, ts: Date.now() },
          ...(prev.recentLaunchIds || []).filter((r) => r.id !== launchKey),
        ].slice(0, 20),
      }), false);
    },
    [commitCanvas]
  );

  const addMaterialLink = useCallback(
    (input: {
      sourceKind: CanvasTabKind | 'topic';
      sourceEntityId: string;
      sourcePageOrSec?: number;
      targetKind: CanvasTabKind | 'topic';
      targetEntityId: string;
      targetPageOrSec?: number;
      label?: string;
    }) => {
      commitCanvas((prev) => ({
        ...prev,
        materialLinks: createMaterialLink(prev.materialLinks, input),
      }));
      showToast('Material link added', 'success');
    },
    [commitCanvas, showToast]
  );

  const removeMaterialLinkById = useCallback(
    (linkId: string) => {
      commitCanvas((prev) => ({
        ...prev,
        materialLinks: removeMaterialLink(prev.materialLinks, linkId),
      }));
    },
    [commitCanvas]
  );

  const upsertSyncRule = useCallback(
    (input: {
      sourceTabId: string;
      targetTabId: string;
      mode: CanvasSyncRule['mode'];
      enabled?: boolean;
    }) => {
      commitCanvas((prev) => ({
        ...prev,
        syncRules: addOrUpdateSyncRule(prev.syncRules, input),
      }));
      showToast('Sync link saved', 'success');
    },
    [commitCanvas, showToast]
  );

  const toggleSyncRuleById = useCallback(
    (ruleId: string) => {
      commitCanvas((prev) => ({
        ...prev,
        syncRules: toggleSyncRule(prev.syncRules, ruleId),
      }));
    },
    [commitCanvas]
  );

  const removeSyncRuleById = useCallback(
    (ruleId: string) => {
      commitCanvas((prev) => ({
        ...prev,
        syncRules: removeSyncRule(prev.syncRules, ruleId),
      }));
    },
    [commitCanvas]
  );

  const dispatchPaneSyncEvent = useCallback(
    (params: {
      sourceTabId: string;
      eventKind: 'doc-page' | 'video-time' | 'note-context';
      pageOrSec: number;
      originId?: string;
    }) => {
      const ws = latestCanvasRef.current;
      const actions = evaluatePaneSyncEvents({
        rules: ws.syncRules,
        tabs: ws.tabs,
        sourceTabId: params.sourceTabId,
        eventKind: params.eventKind,
        pageOrSec: params.pageOrSec,
        originId: params.originId,
      });
      if (actions.length === 0) return;

      for (const act of actions) {
        if (act.action === 'seek-video') {
          const ctrl = ytControllersRef.current.get(act.targetTabId);
          if (ctrl) ctrl.seekTo(act.pageOrSec);
          const tab = ws.tabs.find((t) => t.id === act.targetTabId);
          if (tab) {
            const key = resolveVideoProgressKey(tab);
            commitCanvas((prev) => ({
              ...prev,
              videoProgressMap: { ...(prev.videoProgressMap || {}), [key]: act.pageOrSec },
            }), false);
          }
        } else if (act.action === 'jump-doc-page') {
          commitCanvas((prev) => ({
            ...prev,
            tabViewStates: {
              ...(prev.tabViewStates || {}),
              [act.targetTabId]: {
                ...(prev.tabViewStates?.[act.targetTabId] || {}),
                docPage: act.pageOrSec,
              },
            },
          }), false);
        }
        syncSeqRef.current += 1;
        setLatestSyncCommand({ ...act, seq: syncSeqRef.current });
      }
    },
    [commitCanvas]
  );

  const toggleStudyQuestStep = useCallback(
    (topicId: string, step: CanvasTopicQuestStep) => {
      commitCanvas((prev) => ({
        ...prev,
        topicQuests: toggleTopicQuestStep(prev.topicQuests, topicId, step),
      }));
    },
    [commitCanvas]
  );

  const advanceStudyQuestStep = useCallback(
    (topicId: string) => {
      commitCanvas((prev) => ({
        ...prev,
        topicQuests: advanceTopicQuestStep(prev.topicQuests, topicId),
      }));
    },
    [commitCanvas]
  );

  // Canvas Studio 3.0 Open Canvas Track + Overview Actions
  const moveTrackWindowRegion = useCallback(
    (
      tabId: string,
      region: 'stage-focus' | 'stage-split' | 'left' | 'right' | 'floating' | 'supporting'
    ) => {
      commitCanvas((prev) =>
        moveTrackWindowRegionPure(prev, tabId, region, canvasStageBoundsRef.current)
      );
    },
    [commitCanvas]
  );

  const pairTrackWindowsSplit = useCallback(
    (tabIdA: string, tabIdB: string) => {
      commitCanvas((prev) =>
        pairTrackWindowsSplitPure(prev, tabIdA, tabIdB, canvasStageBoundsRef.current)
      );
      showToast('Paired windows side-by-side on Open Canvas Stage', 'success');
    },
    [commitCanvas, showToast]
  );

  const switchOpenCanvasSides = useCallback(
    (axis: 'horizontal' | 'vertical' = 'horizontal') => {
      commitCanvas((prev) => switchSidesOpenCanvasPure(prev, axis));
    },
    [commitCanvas]
  );

  const toggleTwoSplitVirtualSpace = useCallback(
    (force?: boolean) => {
      commitCanvas((prev) => toggleTwoSplitVirtualSpacePure(prev, force));
    },
    [commitCanvas]
  );

  const focusOpenCanvasSlot = useCallback(
    (slotIndex: 0 | 1 | 2) => {
      commitCanvas((prev) => focusOpenCanvasSlotPure(prev, slotIndex));
    },
    [commitCanvas]
  );

  const setOpenCanvasSplit3Focus = useCallback(
    (focusMode: Split3FocusMode) => {
      commitCanvas((prev) => setOpenCanvasSplit3FocusPure(prev, focusMode));
    },
    [commitCanvas]
  );

  const enterSoloFullScreen = useCallback(
    (tabId: string) => {
      commitCanvas((prev) => enterSoloFullScreenPure(prev, tabId));
    },
    [commitCanvas]
  );

  const exitSoloFullScreen = useCallback(() => {
    commitCanvas((prev) => exitSoloFullScreenPure(prev));
  }, [commitCanvas]);

  const toggleLiveFullView = useCallback(
    (force?: boolean) => {
      commitCanvas((prev) => toggleLiveFullViewPure(prev, force));
    },
    [commitCanvas]
  );

  const switchOpenCanvasSlotTab = useCallback(
    (slotIndex: 0 | 1 | 2, targetTabId: string) => {
      let displacedTitle: string | undefined;
      commitCanvas((prev) => {
        const res = switchSlotMaterialPure(
          prev,
          slotIndex,
          targetTabId,
          canvasStageBoundsRef.current
        );
        displacedTitle = res.displacedToFloatTitle;
        return res.nextState;
      });
      if (displacedTitle) {
        showToast(`Moved "${displacedTitle}" to Floating window`, 'info');
      }
    },
    [commitCanvas, showToast]
  );

  const setEdgeDockSide = useCallback(
    (side: 'left' | 'right') => {
      commitCanvas((prev) => {
        const res = applyCanvasSettingsToWorkspacePure(prev, { edgeRailSide: side });
        if (res.nextState.canvasSettings) {
          savePersistedCanvasSettings(res.nextState.canvasSettings);
        }
        return res.nextState;
      });
    },
    [commitCanvas]
  );

  const setOpenCanvasSplitRatio = useCallback(
    (ratio: number, options?: { allowAutoVirtual?: boolean }) => {
      commitCanvas((prev) => setOpenCanvasSplitRatioPure(prev, ratio, options), false);
    },
    [commitCanvas]
  );

  const setOpenCanvasTopRowRatio = useCallback(
    (ratio: number) => {
      commitCanvas((prev) => setOpenCanvasTopRowRatioPure(prev, ratio), false);
    },
    [commitCanvas]
  );

  const reorderOpenCanvasSplits = useCallback(
    (fromSlot: 0 | 1 | 2, toSlot: 0 | 1 | 2) => {
      commitCanvas((prev) => reorderSplitSlotsOpenCanvasPure(prev, fromSlot, toSlot));
    },
    [commitCanvas]
  );

  const moveTabBetweenSplitAndFloat = useCallback(
    (
      tabId: string,
      mode: 'split' | 'floating' | 'focus' | 'dock',
      slotIndex?: 0 | 1 | 2,
      floatingPosition?: { x: number; y: number }
    ) => {
      let displacedFloatTitle: string | undefined;
      let displacedDockTitle: string | undefined;
      commitCanvas((prev) => {
        const res = moveTabBetweenSplitAndFloatPure(prev, tabId, mode, {
          slotIndex,
          bounds: canvasStageBoundsRef.current,
          floatingPosition,
        });
        displacedFloatTitle = res.displacedToFloatTitle;
        displacedDockTitle = res.displacedToDockTitle;
        return res.nextState;
      });
      if (displacedDockTitle) {
        showToast(`Parked "${displacedDockTitle}" in Bottom Dock`, 'info');
      } else if (displacedFloatTitle) {
        showToast(`Moved "${displacedFloatTitle}" to Floating window`, 'info');
      }
    },
    [commitCanvas, showToast]
  );

  const updateCanvasSettings = useCallback(
    (patch: Partial<CanvasStudySettings>) => {
      let parkedThirdTitle: string | undefined;
      commitCanvas((prev) => {
        const res = applyCanvasSettingsToWorkspacePure(prev, patch);
        parkedThirdTitle = res.parkedThirdTitle;
        if (res.nextState.canvasSettings) {
          savePersistedCanvasSettings(res.nextState.canvasSettings);
        }
        return res.nextState;
      });
      if (parkedThirdTitle) {
        showToast(`Switched to 2-Split + Dock · parked "${parkedThirdTitle}" in Bottom Dock`, 'info');
      }
    },
    [commitCanvas, showToast]
  );

  const resetCanvasSettings = useCallback(() => {
    commitCanvas((prev) => {
      const res = applyCanvasSettingsToWorkspacePure(prev, DEFAULT_CANVAS_STUDY_SETTINGS);
      if (res.nextState.canvasSettings) {
        savePersistedCanvasSettings(res.nextState.canvasSettings);
      }
      return res.nextState;
    });
    showToast('Canvas Study settings reset to defaults', 'info');
  }, [commitCanvas, showToast]);

  const parkCanvasTabToDock = useCallback(
    (tabId: string, insertAtIndex?: number) => {
      let demotedTitle: string | undefined;
      commitCanvas((prev) => {
        const res = parkTabToBottomDockPure(prev, tabId, { insertAtIndex });
        demotedTitle = res.demotedToIdleTitle;
        return res.nextState;
      });
      if (demotedTitle) {
        showToast(`Dock full — moved "${demotedTitle}" to Idle in Top Bar`, 'info');
      }
    },
    [commitCanvas, showToast]
  );

  const swapDockedCanvasTabToStage = useCallback(
    (dockedTabId: string, targetSlot?: 0 | 1 | 2) => {
      let displacedTitle: string | undefined;
      commitCanvas((prev) => {
        const res = swapDockedTabToStagePure(prev, dockedTabId, { targetSlot });
        displacedTitle = res.displacedToDockTitle;
        return res.nextState;
      });
      if (displacedTitle) {
        showToast(`Swapped onto Stage · parked "${displacedTitle}" in Bottom Dock`, 'info');
      }
    },
    [commitCanvas, showToast]
  );

  const dismissDockedCanvasTabToIdle = useCallback(
    (tabId: string) => {
      commitCanvas((prev) => dismissDockedTabToIdlePure(prev, tabId));
      showToast('Moved screen to Idle in Top Bar', 'info');
    },
    [commitCanvas, showToast]
  );

  const clearAllDockedCanvasTabsToIdle = useCallback(() => {
    commitCanvas((prev) => clearAllDockedTabsToIdlePure(prev));
    showToast('Moved all parked Dock screens to Idle in Top Bar', 'info');
  }, [commitCanvas, showToast]);

  const openBundleInCanvas = useCallback(
    (items: BundleOpenItemInput[], toastLabel?: string) => {
      if (items.length === 0) return;
      commitCanvas((prev) => {
        let next = prev;
        items.forEach((item, idx) => {
          next = openMaterialInOpenCanvasPure(next, {
            kind: item.kind,
            entityId: item.entityId,
            title: item.title,
            url: item.url,
            subjectId: item.subjectId,
            topicId: item.topicId,
            destination: idx < 3 ? 'split' : 'floating',
            bounds: canvasStageBoundsRef.current,
          }).nextState;
        });
        return next;
      });
      setActiveSection('canvas');
      if (toastLabel) {
        showToast(toastLabel, 'success');
      }
    },
    [commitCanvas, setActiveSection, showToast]
  );

  const openBridgeArtifactInCanvas = useCallback(
    (artifact: BridgeArtifact, destination: LegacyOrModernDestination = 'active-pane') => {
      openInCanvas({
        kind: artifact.tabKind,
        entityId: artifact.entityId,
        title: artifact.title,
        url: artifact.url,
        subjectId: artifact.subjectId,
        topicId: artifact.topicId,
        targetPane: destination,
      });
    },
    [openInCanvas]
  );

  // Custom Learning Sequence Quest Actions
  const createCustomQuestAction = useCallback(
    (input: {
      title: string;
      description?: string;
      subjectId?: string;
      topicId?: string;
      autoPairCompanion?: boolean;
      templateId?: CanvasQuestTemplateId;
      companionNoteId?: string;
      steps?: CanvasQuestStep[];
    }) => {
      const created = input.templateId
        ? createQuestFromTemplate(input.templateId, {
            title: input.title,
            subjectId: input.subjectId,
            topicId: input.topicId,
            companionNoteId: input.companionNoteId,
          })
        : createCustomQuestPure(input);
      commitCanvas((prev) => ({
        ...prev,
        customQuests: [created, ...(prev.customQuests || [])],
        activeQuestId: created.id,
      }));
      patchSectionMemory('canvas', { activeQuestId: created.id });
      showToast(`Quest "${created.title}" created`, 'success');
      return created;
    },
    [commitCanvas, showToast]
  );

  const generateQuestFromTopic = useCallback(
    (topicId: string) => {
      const topic = topics.find((t) => t.id === topicId);
      if (!topic) return null;
      const subject = subjects.find((s) => s.id === topic.subjectId);
      const built = autoBuildQuestFromTopicResources({
        topic,
        subject,
        resources: activeResources,
        notes: notes.filter((n) => !n.trashed),
        flashcards: activeFlashcards,
        mcqs: activeMcqs,
      });
      commitCanvas((prev) => ({
        ...prev,
        customQuests: [built, ...(prev.customQuests || [])],
        activeQuestId: built.id,
      }));
      patchSectionMemory('canvas', { activeQuestId: built.id });
      showToast(`Built "${built.title}" (${built.steps.length} steps)`, 'success');
      return built;
    },
    [activeFlashcards, activeMcqs, activeResources, commitCanvas, notes, showToast, subjects, topics]
  );

  const updateCustomQuest = useCallback(
    (questId: string, patch: Partial<CanvasStudyQuest>) => {
      commitCanvas((prev) => ({
        ...prev,
        customQuests: (prev.customQuests || []).map((q) =>
          q.id === questId ? { ...q, ...patch, updatedAt: Date.now() } : q
        ),
      }));
    },
    [commitCanvas]
  );

  const deleteCustomQuest = useCallback(
    (questId: string) => {
      commitCanvas((prev) => {
        const list = prev.customQuests || [];
        const target = list.find((q) => q.id === questId);
        const remaining = list.filter((q) => q.id !== questId);
        const nextActive =
          prev.activeQuestId === questId ? remaining[0]?.id || null : prev.activeQuestId ?? null;
        const trashedEntry: TrashedCanvasQuest | null = target
          ? { ...target, trashedAt: Date.now() }
          : null;
        const prevTrashed = (prev.trashedQuests || []).filter((q) => q.id !== questId);
        return {
          ...prev,
          customQuests: remaining,
          activeQuestId: nextActive,
          trashedQuests: trashedEntry ? [trashedEntry, ...prevTrashed].slice(0, 40) : prevTrashed,
        };
      });
      showToast('Moved Study Quest to Recycle Bin', 'info');
    },
    [commitCanvas, showToast]
  );

  const setActiveQuestId = useCallback(
    (questId: string | null) => {
      commitCanvas((prev) => ({
        ...prev,
        activeQuestId: questId,
      }));
      patchSectionMemory('canvas', { activeQuestId: questId });
    },
    [commitCanvas]
  );

  const addQuestStepAction = useCallback(
    (questId: string, step: Parameters<typeof createQuestStep>[0], insertAt?: number) => {
      commitCanvas((prev) => ({
        ...prev,
        customQuests: (prev.customQuests || []).map((q) =>
          q.id === questId ? addStepToQuest(q, step, insertAt) : q
        ),
      }));
    },
    [commitCanvas]
  );

  const updateQuestStepAction = useCallback(
    (questId: string, stepId: string, patch: Partial<CanvasQuestStep>) => {
      commitCanvas((prev) => ({
        ...prev,
        customQuests: (prev.customQuests || []).map((q) =>
          q.id === questId ? updateStepInQuest(q, stepId, patch) : q
        ),
      }));
    },
    [commitCanvas]
  );

  const removeQuestStepAction = useCallback(
    (questId: string, stepId: string) => {
      commitCanvas((prev) => ({
        ...prev,
        customQuests: (prev.customQuests || []).map((q) =>
          q.id === questId ? removeStepFromQuest(q, stepId) : q
        ),
      }));
    },
    [commitCanvas]
  );

  const duplicateQuestStepAction = useCallback(
    (questId: string, stepId: string) => {
      commitCanvas((prev) => ({
        ...prev,
        customQuests: (prev.customQuests || []).map((q) =>
          q.id === questId ? duplicateStepInQuest(q, stepId) : q
        ),
      }));
    },
    [commitCanvas]
  );

  const reorderQuestStepsAction = useCallback(
    (questId: string, fromIndex: number, toIndex: number) => {
      commitCanvas((prev) => ({
        ...prev,
        customQuests: (prev.customQuests || []).map((q) =>
          q.id === questId ? reorderQuestStepsPure(q, fromIndex, toIndex) : q
        ),
      }));
    },
    [commitCanvas]
  );

  const toggleCustomQuestStep = useCallback(
    (questId: string, stepId: string) => {
      commitCanvas((prev) => ({
        ...prev,
        customQuests: (prev.customQuests || []).map((q) =>
          q.id === questId ? toggleQuestStepCompletion(q, stepId) : q
        ),
      }));
    },
    [commitCanvas]
  );

  const launchQuestStepInCanvas = useCallback(
    (questId: string, stepId: string) => {
      const ws = latestCanvasRef.current;
      const quest = (ws.customQuests || []).find((q) => q.id === questId);
      if (!quest) return;
      const step = quest.steps.find((s) => s.id === stepId);
      if (!step) return;

      const plan = buildQuestLaunchPlan({
        quest,
        step,
        resources,
        notes,
        flashcards,
        mcqs,
      });

      const bundle: BundleOpenItemInput[] = [];
      if (plan.primary) bundle.push(plan.primary);
      if (plan.companion) bundle.push(plan.companion);

      commitCanvas((prev) => {
        let next: CanvasWorkspaceState = {
          ...prev,
          activeQuestId: questId,
          customQuests: (prev.customQuests || []).map((q) =>
            q.id === questId ? setActiveQuestStep(q, stepId) : q
          ),
        };

        if (bundle.length > 0) {
          next = openBundleInOpenCanvas(next, bundle, canvasStageBoundsRef.current);
          if (plan.primary?.viewStatePatch) {
            const pTab = next.tabs.find(
              (t) =>
                t.kind === plan.primary!.kind &&
                t.entityId === plan.primary!.entityId &&
                (!plan.primary!.url || t.url === plan.primary!.url)
            );
            if (pTab) {
              next = {
                ...next,
                tabViewStates: {
                  ...(next.tabViewStates || {}),
                  [pTab.id]: {
                    ...(next.tabViewStates?.[pTab.id] || {}),
                    ...plan.primary.viewStatePatch,
                  },
                },
              };
            }
          }
        }
        return next;
      });

      patchSectionMemory('canvas', { activeQuestId: questId });
      setActiveSection('canvas');

      if (plan.primary && typeof plan.primary.seekSeconds === 'number') {
        const targetSec = plan.primary.seekSeconds;
        window.setTimeout(() => {
          seekYoutubeTimestampRef.current?.({ url: plan.primary?.url, seconds: targetSec });
        }, 450);
      }

      showToast(`Quest step active: "${step.title}"`, 'success');
    },
    [commitCanvas, flashcards, mcqs, notes, resources, setActiveSection, showToast]
  );

  const advanceActiveQuestStep = useCallback(
    (questId?: string) => {
      const ws = latestCanvasRef.current;
      const targetId = questId || ws.activeQuestId || ws.customQuests?.[0]?.id;
      if (!targetId) return;
      const currentQuest = (ws.customQuests || []).find((q) => q.id === targetId);
      if (!currentQuest) return;
      const { quest: updated, nextStep } = advanceQuestToNextStep(currentQuest);

      commitCanvas((prev) => ({
        ...prev,
        activeQuestId: targetId,
        customQuests: (prev.customQuests || []).map((q) => (q.id === targetId ? updated : q)),
      }));

      if (nextStep) {
        window.setTimeout(() => launchQuestStepInCanvas(targetId, nextStep.id), 30);
      } else {
        showToast(`Quest "${updated.title}" completed!`, 'success');
      }
    },
    [commitCanvas, launchQuestStepInCanvas, showToast]
  );

  const addArtifactToActiveQuest = useCallback(
    (artifact: BridgeArtifact, questId?: string) => {
      const ws = latestCanvasRef.current;
      const targetId = questId || ws.activeQuestId || ws.customQuests?.[0]?.id;
      const stepKind =
        artifact.tabKind === 'youtube'
          ? 'watch'
          : artifact.tabKind === 'note'
            ? 'notes'
            : artifact.tabKind === 'a4'
              ? 'a4'
              : artifact.tabKind === 'flashcard'
                ? 'recall'
                : artifact.tabKind === 'mcq'
                  ? 'practice'
                  : artifact.tabKind === 'quiz'
                    ? 'quiz'
                    : artifact.tabKind === 'mindmap'
                      ? 'mindmap'
                      : artifact.tabKind === 'slides'
                        ? 'slides'
                        : artifact.tabKind === 'cheatsheet'
                          ? 'cheatsheet'
                          : artifact.typeLabel === 'Google Drive'
                            ? 'drive'
                            : 'read';
      const targetKind =
        artifact.tabKind === 'note'
          ? 'note'
          : artifact.tabKind === 'a4'
            ? 'a4'
            : artifact.tabKind === 'flashcard'
              ? 'flashcard'
              : artifact.tabKind === 'mcq'
                ? 'mcq'
                : 'resource';
      const targetIdVal = artifact.resourceId || artifact.entityId;

      if (!targetId) {
        const topic = topics.find((t) => t.id === artifact.topicId);
        const created = createCustomQuestAction({
          title: topic ? `${topic.chapter} Quest` : `${artifact.title} Quest`,
          subjectId: artifact.subjectId,
          topicId: artifact.topicId,
          steps: [
            createQuestStep({
              title: artifact.title,
              kind: stepKind,
              targetKind,
              targetId: targetIdVal,
              url: artifact.url,
            }),
          ],
        });
        showToast(`Created Quest "${created.title}" with "${artifact.title}"`, 'success');
        return;
      }

      addQuestStepAction(targetId, {
        title: artifact.title,
        kind: stepKind,
        targetKind,
        targetId: targetIdVal,
        url: artifact.url,
      });
      const qTitle = (ws.customQuests || []).find((q) => q.id === targetId)?.title || 'Active Quest';
      showToast(`Added "${artifact.title}" to "${qTitle}"`, 'success');
    },
    [addQuestStepAction, createCustomQuestAction, showToast, topics]
  );

  const updateTabViewState = useCallback(
    (tabId: string, patch: Partial<CanvasTabViewState>) => {
      commitCanvas((prev) => {
        const existing = prev.tabViewStates?.[tabId] || {};
        const keys = Object.keys(patch) as (keyof CanvasTabViewState)[];
        const changed = keys.some((k) => existing[k] !== patch[k]);
        if (!changed) return prev;
        return {
          ...prev,
          tabViewStates: {
            ...(prev.tabViewStates || {}),
            [tabId]: {
              ...existing,
              ...patch,
            },
          },
        };
      }, false);
    },
    [commitCanvas]
  );

  const updateCanvasTabMeta = useCallback(
    (tabId: string, patch: Partial<Pick<CanvasTab, 'url' | 'title' | 'kind' | 'entityId' | 'temporary'>>) => {
      commitCanvas((prev) => {
        const cur = prev.tabs.find((t) => t.id === tabId);
        if (!cur) return prev;
        return {
          ...prev,
          tabs: prev.tabs.map((t) => (t.id === tabId ? { ...t, ...patch } : t)),
        };
      });
    },
    [commitCanvas]
  );

  const markTabDirty = useCallback(
    (tabId: string, dirty: boolean) => {
      commitCanvas((prev) => {
        const cur = prev.tabs.find((t) => t.id === tabId);
        if (!cur || Boolean(cur.dirty) === dirty) return prev;
        return {
          ...prev,
          tabs: prev.tabs.map((t) => (t.id === tabId ? { ...t, dirty } : t)),
        };
      }, false);
    },
    [commitCanvas]
  );

  const addVideoBookmark = useCallback(
    (tabId: string, seconds: number, label: string, note?: string, isChapter?: boolean) => {
      commitCanvas((prev) => ({
        ...prev,
        tabs: prev.tabs.map((t) =>
          t.id === tabId
            ? {
                ...t,
                videoBookmarks: [
                  ...(t.videoBookmarks || []),
                  {
                    id: `bm-${Date.now()}-${Math.random().toString(36).slice(2, 4)}`,
                    seconds: Math.max(0, Math.floor(seconds)),
                    label: label.trim() || 'Key Point',
                    note: note?.trim() || undefined,
                    isChapter,
                  },
                ].sort((a, b) => a.seconds - b.seconds),
              }
            : t
        ),
      }));
    },
    [commitCanvas]
  );

  const deleteVideoBookmark = useCallback(
    (tabId: string, bookmarkId: string) => {
      commitCanvas((prev) => ({
        ...prev,
        tabs: prev.tabs.map((t) =>
          t.id === tabId
            ? { ...t, videoBookmarks: (t.videoBookmarks || []).filter((b) => b.id !== bookmarkId) }
            : t
        ),
      }));
    },
    [commitCanvas]
  );

  const saveVideoProgress = useCallback(
    (key: string, seconds: number, options?: { allowZero?: boolean }) => {
      const floored = Math.max(0, Math.floor(seconds));
      commitCanvas((prev) => {
        const curMap = prev.videoProgressMap || {};
        const prevSec = curMap[key] || 0;
        // Guard against transient unload resets overwriting saved timestamp with 0
        if (floored === 0 && prevSec > 3 && !options?.allowZero) {
          return prev;
        }
        if (prevSec === floored) return prev;
        return {
          ...prev,
          videoProgressMap: {
            ...curMap,
            [key]: floored,
          },
        };
      }, false);
    },
    [commitCanvas]
  );

  const updateVideoSession = useCallback(
    (key: string, patch: Partial<CanvasVideoSessionState> & { allowZero?: boolean }) => {
      const { allowZero, ...cleanPatch } = patch;
      // Enforce multi-video audio policy whenever playback transitions to 'playing'
      if (cleanPatch.playbackState === 'playing') {
        const cur = latestCanvasRef.current;
        const pauseKeys = resolveAudioPolicyPauseTargets({
          policy: cur.videoAudioPolicy || 'pause-others',
          startingKey: key,
          sessions: cur.videoSessions || {},
          floatingTabIds: new Set((cur.floatingWindows || []).map((f) => f.tabId)),
          tabs: cur.tabs,
        });
        for (const pk of pauseKeys) {
          const matchingTabs = cur.tabs.filter(
            (t) => t.kind === 'youtube' && (t.id === pk || resolveVideoProgressKey(t) === pk)
          );
          for (const mt of matchingTabs) {
            ytControllersRef.current.get(mt.id)?.pause?.();
          }
        }
      }

      commitCanvas((prev) => {
        const curSession = prev.videoSessions?.[key] || { key, seconds: prev.videoProgressMap?.[key] || 0 };
        let nextSeconds =
          cleanPatch.seconds !== undefined ? Math.max(0, Math.floor(cleanPatch.seconds)) : curSession.seconds;
        if (nextSeconds === 0 && curSession.seconds > 3 && !allowZero) {
          nextSeconds = curSession.seconds;
        }
        const nextSession: CanvasVideoSessionState = {
          ...curSession,
          ...cleanPatch,
          key,
          seconds: nextSeconds,
          lastUpdatedAt: Date.now(),
        };
        const prevProgress = prev.videoProgressMap?.[key] || 0;
        const shouldSaveProgress = nextSeconds > 0 || prevProgress === 0 || Boolean(allowZero);
        return {
          ...prev,
          videoProgressMap: shouldSaveProgress
            ? { ...(prev.videoProgressMap || {}), [key]: nextSeconds }
            : prev.videoProgressMap,
          videoSessions: {
            ...(prev.videoSessions || {}),
            [key]: nextSession,
          },
        };
      }, cleanPatch.playbackState !== undefined);
    },
    [commitCanvas]
  );

  const setVideoAudioPolicy = useCallback(
    (videoAudioPolicy: CanvasAudioPolicy) => {
      commitCanvas((prev) => ({ ...prev, videoAudioPolicy }));
    },
    [commitCanvas]
  );

  const setAutoFloatPlayingVideo = useCallback(
    (autoFloatPlayingVideo: boolean) => {
      commitCanvas((prev) => ({ ...prev, autoFloatPlayingVideo }));
    },
    [commitCanvas]
  );

  const setAutoFloatPausedVideo = useCallback(
    (autoFloatPausedVideo: boolean) => {
      commitCanvas((prev) => ({ ...prev, autoFloatPausedVideo }));
    },
    [commitCanvas]
  );

  const registerYoutubeController = useCallback(
    (
      tabId: string,
      ctrl: { seekTo: (sec: number) => void; getCurrentTime: () => number; pause?: () => void; play?: () => void }
    ) => {
      ytControllersRef.current.set(tabId, ctrl);
      return () => {
        if (ytControllersRef.current.get(tabId) === ctrl) {
          ytControllersRef.current.delete(tabId);
        }
      };
    },
    []
  );

  const getActiveYoutubeTime = useCallback(
    (preferredTabId?: string): number => {
      const ytTab =
        (preferredTabId && canvasWorkspace.tabs.find((t) => t.id === preferredTabId && t.kind === 'youtube')) ||
        canvasWorkspace.tabs.find(
          (t) => t.kind === 'youtube' && canvasWorkspace.paneTabIds.includes(t.id)
        ) ||
        canvasWorkspace.tabs.find((t) => t.kind === 'youtube');

      if (!ytTab) return 0;
      const ctrl = ytControllersRef.current.get(ytTab.id);
      if (ctrl) {
        const live = Math.floor(ctrl.getCurrentTime());
        if (Number.isFinite(live) && live >= 0) return live;
      }
      const key = resolveVideoProgressKey(ytTab);
      return canvasWorkspace.videoProgressMap?.[key] || 0;
    },
    [canvasWorkspace.tabs, canvasWorkspace.paneTabIds, canvasWorkspace.videoProgressMap]
  );

  const seekYoutubeTimestamp = useCallback(
    (opts: { tabId?: string; url?: string; seconds: number }) => {
      const secs = Math.max(0, Math.floor(opts.seconds));
      const matchedTab =
        (opts.tabId && canvasWorkspace.tabs.find((t) => t.id === opts.tabId && t.kind === 'youtube')) ||
        (opts.url && canvasWorkspace.tabs.find((t) => t.kind === 'youtube' && t.url === opts.url)) ||
        canvasWorkspace.tabs.find((t) => t.kind === 'youtube');

      if (matchedTab) {
        const key = resolveVideoProgressKey(matchedTab);
        saveVideoProgress(key, secs, { allowZero: secs === 0 });
        const ctrl = ytControllersRef.current.get(matchedTab.id);
        if (ctrl) {
          ctrl.seekTo(secs);
        }
        const isFloating = (canvasWorkspace.floatingWindows || []).some((w) => w.tabId === matchedTab.id && !w.minimized);
        if (!isFloating && !canvasWorkspace.paneTabIds.includes(matchedTab.id)) {
          commitCanvas((prev) => {
            const paneTabIds: [string | null, string | null, string | null, string | null] = [
              prev.paneTabIds[0] || null,
              prev.paneTabIds[1] || null,
              prev.paneTabIds[2] || null,
              prev.paneTabIds[3] || null,
            ];
            const targetIdx = prev.layoutMode === 'single' ? 1 : prev.activePaneIndex === 0 ? 1 : 0;
            const nextLayout = prev.layoutMode === 'single' ? 'dual-v' : prev.layoutMode;
            paneTabIds[targetIdx] = matchedTab.id;
            return { ...prev, layoutMode: nextLayout, paneTabIds };
          });
        }
        setActiveSection('canvas');
        showToast(`Jumped lecture to ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`, 'info');
        return;
      }

      if (opts.url) {
        openCustomUrlInCanvas(opts.url, undefined, 'new-pane');
        saveVideoProgress(resolveVideoProgressKey({ id: 'temp', url: opts.url }), secs);
      } else {
        showToast('Open a YouTube lecture tab in Canvas to seek to this timestamp', 'info');
      }
    },
    [
      canvasWorkspace.tabs,
      canvasWorkspace.paneTabIds,
      canvasWorkspace.floatingWindows,
      commitCanvas,
      openCustomUrlInCanvas,
      saveVideoProgress,
      setActiveSection,
      showToast,
    ]
  );

  seekYoutubeTimestampRef.current = seekYoutubeTimestamp;

  const jumpToResourcePosition = useCallback(
    (opts: {
      resourceId?: string;
      url?: string;
      title?: string;
      pageNumber?: number;
      timestampSec?: number;
      targetPane?: LegacyOrModernDestination;
    }) => {
      const targetRes =
        (opts.resourceId ? activeResources.find((r) => r.id === opts.resourceId) : undefined) ||
        (opts.url ? findExistingResourceMatch(activeResources, { url: opts.url }) : undefined);

      const resolvedUrl = targetRes?.url || opts.url;
      if (
        (targetRes?.kind === 'youtube' || (resolvedUrl && resolveCanvasTabKindForUrl(resolvedUrl) === 'youtube')) &&
        typeof opts.timestampSec === 'number'
      ) {
        seekYoutubeTimestamp({ url: resolvedUrl, seconds: opts.timestampSec });
        return;
      }

      if (targetRes) {
        const tabKind: CanvasTabKind =
          targetRes.kind === 'youtube'
            ? 'youtube'
            : targetRes.kind === 'drive' || targetRes.kind === 'web'
              ? 'web'
              : 'doc';
        const targetPage =
          typeof opts.pageNumber === 'number' && opts.pageNumber >= 1
            ? Math.round(opts.pageNumber)
            : undefined;

        commitCanvas((prev) => {
          const dest: OpenInOpenCanvasInput['destination'] =
            opts.targetPane === 'floating'
              ? 'floating'
              : opts.targetPane === 'focus' || opts.targetPane === 'active-pane'
                ? 'focus'
                : 'split';
          const { nextState: opened } = openMaterialInOpenCanvasPure(prev, {
            kind: tabKind,
            entityId: targetRes.id,
            title: targetRes.title,
            url: targetRes.url,
            subjectId: targetRes.subjectId,
            topicId: targetRes.topicId,
            destination: dest,
            bounds: canvasStageBoundsRef.current,
          });
          if (!targetPage) return opened;
          const matchedTab = opened.tabs.find((t) => t.kind === tabKind && t.entityId === targetRes.id);
          if (!matchedTab) return opened;
          const matchedTabId = matchedTab.id;
          const matchedKind = matchedTab.kind;
          queueMicrotask(() => {
            syncSeqRef.current += 1;
            setLatestSyncCommand({
              seq: syncSeqRef.current,
              targetTabId: matchedTabId,
              targetKind: matchedKind,
              action: 'jump-doc-page',
              pageOrSec: targetPage,
              originId: `unified-jump-${Date.now()}`,
            });
          });
          return {
            ...opened,
            tabViewStates: {
              ...(opened.tabViewStates || {}),
              [matchedTabId]: {
                ...(opened.tabViewStates?.[matchedTabId] || {}),
                docPage: targetPage,
              },
            },
          };
        });
        setActiveSection('canvas');
        if (targetPage) {
          showToast(`Opened "${targetRes.title}" at Page ${targetPage}`, 'info');
        }
        return;
      }

      if (opts.url) {
        openCustomUrlInCanvas(opts.url, opts.title, opts.targetPane || 'split');
      }
    },
    [activeResources, commitCanvas, openCustomUrlInCanvas, seekYoutubeTimestamp, setActiveSection, showToast]
  );

  const launchPipForTab = useCallback(
    (tabId: string) => {
      floatCanvasTab(tabId);
    },
    [floatCanvasTab]
  );

  const openTopicAllResourcesInCanvas = useCallback(
    (topicId: string) => {
      const topic = topics.find((t) => t.id === topicId);
      if (!topic) return;

      const kindOrder: Record<StudyResource['kind'], number> = {
        youtube: 0,
        drive: 1,
        doc: 2,
        pdf: 2,
        image: 2,
        web: 3,
        cheatsheet: 4,
        slides: 5,
        mindmap: 6,
        quiz: 7,
        flashcards: 8,
        mcqs: 9,
      };
      const topicResources = activeResources
        .filter((r) => r.topicId === topicId)
        .sort((a, b) => (kindOrder[a.kind] ?? 9) - (kindOrder[b.kind] ?? 9));
      const linkedDeckIds = new Set(
        topicResources.map((r) => r.linkedEntityId).filter((id): id is string => Boolean(id))
      );
      const topicNotes = notes.filter((n) => !n.trashed && n.topicId === topicId);
      const topicFlashcards = activeFlashcards.filter((d) => d.topicId === topicId && !linkedDeckIds.has(d.id));
      const topicMcqs = activeMcqs.filter((d) => d.topicId === topicId && !linkedDeckIds.has(d.id));

      const targets: Array<{
        kind: CanvasTabKind;
        entityId: string;
        title: string;
        url?: string;
        subjectId?: string;
        topicId?: string;
      }> = [];

      for (const r of topicResources) {
        const resolved = resolveResourceToCanvasTarget(r);
        targets.push({
          ...resolved,
          subjectId: resolved.subjectId || topic.subjectId,
          topicId: topic.id,
        });
      }
      for (const n of topicNotes) {
        targets.push({
          kind: 'note',
          entityId: n.id,
          title: n.title,
          subjectId: n.subjectId || topic.subjectId,
          topicId: topic.id,
        });
      }
      for (const d of topicFlashcards) {
        targets.push({
          kind: 'flashcard',
          entityId: d.id,
          title: d.title,
          subjectId: d.subjectId || topic.subjectId,
          topicId: topic.id,
        });
      }
      for (const m of topicMcqs) {
        targets.push({
          kind: 'mcq',
          entityId: m.id,
          title: m.title,
          subjectId: m.subjectId || topic.subjectId,
          topicId: topic.id,
        });
      }

      if (targets.length === 0) {
        const createdNote = createNote({
          title: topic.chapter,
          subjectId: topic.subjectId,
          topicId: topic.id,
        });
        targets.push({
          kind: 'note',
          entityId: createdNote.id,
          title: createdNote.title,
          subjectId: createdNote.subjectId,
          topicId: topic.id,
        });
        targets.push({
          kind: 'a4',
          entityId: createdNote.id,
          title: `${createdNote.title} (A4)`,
          subjectId: createdNote.subjectId,
          topicId: topic.id,
        });
      }

      commitCanvas((prev) => {
        const bundled = openBundleInOpenCanvas(prev, targets, canvasStageBoundsRef.current);

        // Keep dedicated Topic Spatial Board synchronized cleanly
        const { boards: existingBoards } = ensureWorkspaceBoards(bundled);
        const topicBoardId = `board-topic-${topic.id}`;
        const existingBoard = existingBoards.find(
          (b) => b.id === topicBoardId || b.topicId === topic.id
        );
        const targetKeys = new Set(targets.map((t) => `${t.kind}:${t.entityId}`));
        const openedTabs = bundled.tabs.filter((t) => targetKeys.has(`${t.kind}:${t.entityId}`));

        let nextBoards: CanvasStudyBoard[];
        let nextActiveBoardId: string;

        if (existingBoard) {
          let updatedBoard = existingBoard;
          for (const t of openedTabs) {
            updatedBoard = ensureBoardHasCardForTab(updatedBoard, t);
          }
          nextBoards = existingBoards.map((b) => (b.id === existingBoard.id ? updatedBoard : b));
          nextActiveBoardId = existingBoard.id;
        } else {
          const topicBoard = createDefaultBoard(topicBoardId, topic.chapter, {
            topicId: topic.id,
            subjectId: topic.subjectId,
          });
          topicBoard.cards = computeAutoLayoutPositions(openedTabs);
          topicBoard.viewport = computeFitViewport(
            topicBoard,
            canvasStageBoundsRef.current.width || 1100,
            canvasStageBoundsRef.current.height || 660
          );
          nextBoards = [...existingBoards, topicBoard];
          nextActiveBoardId = topicBoard.id;
        }

        return {
          ...bundled,
          boards: nextBoards,
          activeBoardId: nextActiveBoardId,
        };
      });

      setActiveSection('canvas');
      showToast(
        `Opened ${targets.length} item${targets.length === 1 ? '' : 's'} for "${topic.chapter}" in Open Canvas`,
        'success'
      );
    },
    [activeFlashcards, activeMcqs, activeResources, commitCanvas, createNote, notes, setActiveSection, showToast, topics]
  );

  // Unified Studio & Spatial Board Mode Switcher (non-destructive)
  const setCanvasViewMode = useCallback(
    (viewMode: CanvasViewMode) => {
      const normalizedMode: CanvasViewMode = viewMode === 'board' ? 'board' : 'studio';
      commitCanvas((prev) => (prev.viewMode === normalizedMode ? prev : { ...prev, viewMode: normalizedMode }));
    },
    [commitCanvas]
  );

  const createStudyBoard = useCallback(
    (name: string, meta?: { topicId?: string; subjectId?: string }) => {
      const id = `board-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
      const board = createDefaultBoard(id, name.trim() || 'Untitled Desk', meta);
      commitCanvas((prev) => {
        const { boards } = ensureWorkspaceBoards(prev);
        return {
          ...prev,
          boards: [...boards, board],
          activeBoardId: id,
        };
      });
      return id;
    },
    [commitCanvas]
  );

  const switchStudyBoard = useCallback(
    (boardId: string) => {
      commitCanvas((prev) => {
        const { boards } = ensureWorkspaceBoards(prev);
        if (!boards.some((b) => b.id === boardId)) return prev;
        return { ...prev, boards, activeBoardId: boardId };
      });
    },
    [commitCanvas]
  );

  const renameStudyBoard = useCallback(
    (boardId: string, name: string) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      commitCanvas((prev) => {
        const { boards } = ensureWorkspaceBoards(prev);
        return {
          ...prev,
          boards: boards.map((b) => (b.id === boardId ? { ...b, name: trimmed, updatedAt: Date.now() } : b)),
        };
      });
    },
    [commitCanvas]
  );

  const deleteStudyBoard = useCallback(
    (boardId: string) => {
      commitCanvas((prev) => {
        const currentBoards = Array.isArray(prev.boards) ? prev.boards : [];
        const targetBoard = currentBoards.find((b) => b.id === boardId);
        const remaining = currentBoards.filter((b) => b.id !== boardId);
        let nextState: CanvasWorkspaceState = prev;
        const matchingSpatialTabs = prev.tabs.filter(
          (t) => t.kind === 'spatial' && t.entityId === boardId
        );
        for (const st of matchingSpatialTabs) {
          nextState = closeTabAndUpdateState(nextState, st.id).nextState;
        }
        const trashedEntry: TrashedCanvasBoard | null = targetBoard
          ? { ...targetBoard, trashedAt: Date.now() }
          : null;
        const prevTrashed = (nextState.trashedBoards || []).filter((b) => b.id !== boardId);
        return {
          ...nextState,
          boards: remaining,
          activeBoardId:
            nextState.activeBoardId === boardId ? remaining[0]?.id || '' : nextState.activeBoardId,
          recentlyOpened: (nextState.recentlyOpened || []).filter(
            (r) => !(r.kind === 'spatial' && r.entityId === boardId)
          ),
          favoriteLaunchIds: (nextState.favoriteLaunchIds || []).filter(
            (fid) => fid !== `spatial:${boardId}`
          ),
          trashedBoards: trashedEntry ? [trashedEntry, ...prevTrashed].slice(0, 40) : prevTrashed,
        };
      }, true);
      showToast('Moved Spatial Desk to Recycle Bin', 'info');
    },
    [commitCanvas, showToast]
  );

  const removeRecentCanvasItem = useCallback(
    (kind: CanvasTabKind, entityId: string) => {
      commitCanvas(
        (prev) => ({
          ...prev,
          recentlyOpened: (prev.recentlyOpened || []).filter(
            (r) => !(r.kind === kind && r.entityId === entityId)
          ),
        }),
        true
      );
    },
    [commitCanvas]
  );

  const clearRecentCanvasItems = useCallback(() => {
    commitCanvas(
      (prev) => ({
        ...prev,
        recentlyOpened: [],
      }),
      true
    );
    showToast('Recent Launchpad history cleared', 'info');
  }, [commitCanvas, showToast]);

  const setBoardViewport = useCallback(
    (viewport: CanvasBoardViewport, immediate = false) => {
      commitCanvas((prev) => {
        const { boards, activeBoardId } = ensureWorkspaceBoards(prev);
        return {
          ...prev,
          boards: boards.map((b) => (b.id === activeBoardId ? { ...b, viewport } : b)),
          activeBoardId,
        };
      }, immediate);
    },
    [commitCanvas]
  );

  const updateBoardCardLayout = useCallback(
    (tabId: string, patch: Partial<CanvasBoardCardLayout>, immediate = false) => {
      commitCanvas((prev) => {
        const { boards, activeBoardId } = ensureWorkspaceBoards(prev);
        return {
          ...prev,
          activeBoardId,
          boards: boards.map((b) => {
            if (b.id !== activeBoardId) return b;
            return {
              ...b,
              updatedAt: Date.now(),
              cards: b.cards.map((c) => (c.tabId === tabId ? { ...c, ...patch } : c)),
            };
          }),
        };
      }, immediate);
    },
    [commitCanvas]
  );

  const bringBoardCardFront = useCallback(
    (tabId: string) => {
      commitCanvas((prev) => {
        const { boards, activeBoardId } = ensureWorkspaceBoards(prev);
        const curBoard = boards.find((b) => b.id === activeBoardId);
        if (!curBoard) return prev;
        const targetCard = curBoard.cards.find((c) => c.tabId === tabId);
        if (!targetCard) return prev;
        const otherMaxZ = Math.max(
          ...curBoard.cards.filter((c) => c.tabId !== tabId).map((c) => c.zIndex),
          ...curBoard.stickies.map((s) => s.zIndex),
          0
        );
        if (targetCard.zIndex > otherMaxZ) return prev;
        const nextZ = getMaxCardZIndex(curBoard) + 1;
        return {
          ...prev,
          activeBoardId,
          boards: boards.map((b) =>
            b.id === activeBoardId
              ? { ...b, cards: b.cards.map((c) => (c.tabId === tabId ? { ...c, zIndex: nextZ } : c)) }
              : b
          ),
        };
      }, false);
    },
    [commitCanvas]
  );

  const sendBoardCardBack = useCallback(
    (tabId: string) => {
      commitCanvas((prev) => {
        const { boards, activeBoardId } = ensureWorkspaceBoards(prev);
        return {
          ...prev,
          activeBoardId,
          boards: boards.map((b) => (b.id === activeBoardId ? sendBoardCardToBack(b, tabId) : b)),
        };
      });
    },
    [commitCanvas]
  );

  const cycleBoardOverlapFocus = useCallback(
    (tabId: string) => {
      commitCanvas((prev) => {
        const { boards, activeBoardId } = ensureWorkspaceBoards(prev);
        return {
          ...prev,
          activeBoardId,
          boards: boards.map((b) =>
            b.id === activeBoardId ? cycleOverlapFocus(b, tabId).board : b
          ),
        };
      });
    },
    [commitCanvas]
  );

  const cascadeBoardOverlapCluster = useCallback(
    (tabId: string) => {
      commitCanvas((prev) => {
        const { boards, activeBoardId } = ensureWorkspaceBoards(prev);
        return {
          ...prev,
          activeBoardId,
          boards: boards.map((b) =>
            b.id === activeBoardId ? cascadeOverlappingCluster(b, tabId, 36) : b
          ),
        };
      });
      showToast('Fanned overlapping stack', 'info');
    },
    [commitCanvas, showToast]
  );

  const toggleBoardCardCollapse = useCallback(
    (tabId: string) => {
      commitCanvas((prev) => {
        const { boards, activeBoardId } = ensureWorkspaceBoards(prev);
        return {
          ...prev,
          activeBoardId,
          boards: boards.map((b) =>
            b.id === activeBoardId
              ? {
                  ...b,
                  cards: b.cards.map((c) => (c.tabId === tabId ? { ...c, collapsed: !c.collapsed } : c)),
                }
              : b
          ),
        };
      });
    },
    [commitCanvas]
  );

  const toggleAllBoardCardsCollapse = useCallback(
    (collapsed?: boolean) => {
      commitCanvas((prev) => {
        const { boards, activeBoardId } = ensureWorkspaceBoards(prev);
        return {
          ...prev,
          activeBoardId,
          boards: boards.map((b) =>
            b.id === activeBoardId ? toggleAllBoardCardsCollapsed(b, collapsed) : b
          ),
        };
      });
    },
    [commitCanvas]
  );

  const addCardToActiveBoard = useCallback(
    (tabId: string) => {
      commitCanvas((prev) => {
        const tab = prev.tabs.find((t) => t.id === tabId);
        if (!tab) return prev;
        const { boards, activeBoardId } = ensureWorkspaceBoards(prev);
        return {
          ...prev,
          activeBoardId,
          boards: boards.map((b) => (b.id === activeBoardId ? ensureBoardHasCardForTab(b, tab) : b)),
        };
      });
    },
    [commitCanvas]
  );

  const removeCardFromActiveBoard = useCallback(
    (tabId: string) => {
      commitCanvas((prev) => {
        const { boards, activeBoardId } = ensureWorkspaceBoards(prev);
        return {
          ...prev,
          activeBoardId,
          boards: boards.map((b) =>
            b.id === activeBoardId
              ? {
                  ...b,
                  cards: b.cards.filter((c) => c.tabId !== tabId),
                  connectors: b.connectors.filter((cn) => cn.fromId !== tabId && cn.toId !== tabId),
                }
              : b
          ),
        };
      });
    },
    [commitCanvas]
  );

  const tidyActiveBoard = useCallback(() => {
    commitCanvas((prev) => {
      const { boards, activeBoardId } = ensureWorkspaceBoards(prev);
      return {
        ...prev,
        activeBoardId,
        boards: boards.map((b) => (b.id === activeBoardId ? tidyBoardLayout(b, prev.tabs) : b)),
      };
    });
    showToast('Arranged desk cards cleanly', 'success');
  }, [commitCanvas, showToast]);

  const fitActiveBoard = useCallback(() => {
    commitCanvas((prev) => {
      const { boards, activeBoardId } = ensureWorkspaceBoards(prev);
      return {
        ...prev,
        activeBoardId,
        boards: boards.map((b) =>
          b.id === activeBoardId
            ? {
                ...b,
                viewport: computeFitViewport(
                  b,
                  canvasStageBoundsRef.current.width || 1100,
                  canvasStageBoundsRef.current.height || 660
                ),
              }
            : b
        ),
      };
    });
  }, [commitCanvas]);

  const addBoardSticky = useCallback(
    (opts?: { text?: string; color?: CanvasStickyColor; x?: number; y?: number }) => {
      let createdId = '';
      commitCanvas((prev) => {
        const { boards, activeBoardId } = ensureWorkspaceBoards(prev);
        return {
          ...prev,
          activeBoardId,
          boards: boards.map((b) => {
            if (b.id !== activeBoardId) return b;
            const pos =
              opts?.x !== undefined && opts?.y !== undefined
                ? { x: opts.x, y: opts.y }
                : findNonOverlappingPlacement(b, { w: 240, h: 170 });
            const sticky = createStickyNote({
              x: pos.x,
              y: pos.y,
              color: opts?.color,
              text: opts?.text,
              zIndex: getMaxCardZIndex(b) + 1,
            });
            createdId = sticky.id;
            return { ...b, stickies: [...b.stickies, sticky], updatedAt: Date.now() };
          }),
        };
      });
      return createdId;
    },
    [commitCanvas]
  );

  const updateBoardSticky = useCallback(
    (stickyId: string, patch: Partial<CanvasBoardSticky>, immediate = false) => {
      commitCanvas((prev) => {
        const { boards, activeBoardId } = ensureWorkspaceBoards(prev);
        return {
          ...prev,
          activeBoardId,
          boards: boards.map((b) => {
            if (b.id !== activeBoardId) return b;
            return {
              ...b,
              stickies: b.stickies.map((s) => (s.id === stickyId ? { ...s, ...patch } : s)),
              updatedAt: Date.now(),
            };
          }),
        };
      }, immediate);
    },
    [commitCanvas]
  );

  const bringBoardStickyFront = useCallback(
    (stickyId: string) => {
      commitCanvas((prev) => {
        const { boards, activeBoardId } = ensureWorkspaceBoards(prev);
        return {
          ...prev,
          activeBoardId,
          boards: boards.map((b) =>
            b.id === activeBoardId ? bringBoardStickyToFront(b, stickyId) : b
          ),
        };
      }, false);
    },
    [commitCanvas]
  );

  const deleteBoardSticky = useCallback(
    (stickyId: string) => {
      commitCanvas((prev) => {
        const { boards, activeBoardId } = ensureWorkspaceBoards(prev);
        return {
          ...prev,
          activeBoardId,
          boards: boards.map((b) =>
            b.id === activeBoardId
              ? {
                  ...b,
                  stickies: b.stickies.filter((s) => s.id !== stickyId),
                  connectors: b.connectors.filter((cn) => cn.fromId !== stickyId && cn.toId !== stickyId),
                  updatedAt: Date.now(),
                }
              : b
          ),
        };
      });
    },
    [commitCanvas]
  );

  const addBoardZone = useCallback(
    (opts?: { title?: string; color?: CanvasStickyColor; x?: number; y?: number }) => {
      let createdId = '';
      commitCanvas((prev) => {
        const { boards, activeBoardId } = ensureWorkspaceBoards(prev);
        return {
          ...prev,
          activeBoardId,
          boards: boards.map((b) => {
            if (b.id !== activeBoardId) return b;
            const zone = createBoardZone({
              x: opts?.x ?? 48 + (b.zones.length % 3) * 60,
              y: opts?.y ?? 48 + (b.zones.length % 3) * 60,
              title: opts?.title,
              color: opts?.color,
            });
            createdId = zone.id;
            return { ...b, zones: [...b.zones, zone], updatedAt: Date.now() };
          }),
        };
      });
      return createdId;
    },
    [commitCanvas]
  );

  const updateBoardZone = useCallback(
    (zoneId: string, patch: Partial<CanvasBoardZone>, immediate = false) => {
      commitCanvas((prev) => {
        const { boards, activeBoardId } = ensureWorkspaceBoards(prev);
        return {
          ...prev,
          activeBoardId,
          boards: boards.map((b) =>
            b.id === activeBoardId
              ? {
                  ...b,
                  zones: b.zones.map((z) => (z.id === zoneId ? { ...z, ...patch } : z)),
                  updatedAt: Date.now(),
                }
              : b
          ),
        };
      }, immediate);
    },
    [commitCanvas]
  );

  const deleteBoardZone = useCallback(
    (zoneId: string) => {
      commitCanvas((prev) => {
        const { boards, activeBoardId } = ensureWorkspaceBoards(prev);
        return {
          ...prev,
          activeBoardId,
          boards: boards.map((b) =>
            b.id === activeBoardId
              ? { ...b, zones: b.zones.filter((z) => z.id !== zoneId), updatedAt: Date.now() }
              : b
          ),
        };
      });
    },
    [commitCanvas]
  );

  const addBoardConnector = useCallback(
    (fromId: string, toId: string, label?: string) => {
      if (!fromId || !toId || fromId === toId) return;
      commitCanvas((prev) => {
        const { boards, activeBoardId } = ensureWorkspaceBoards(prev);
        return {
          ...prev,
          activeBoardId,
          boards: boards.map((b) => {
            if (b.id !== activeBoardId) return b;
            const exists = b.connectors.some(
              (c) => (c.fromId === fromId && c.toId === toId) || (c.fromId === toId && c.toId === fromId)
            );
            if (exists) return b;
            return {
              ...b,
              connectors: [
                ...b.connectors,
                {
                  id: `conn-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                  fromId,
                  toId,
                  label,
                },
              ],
              updatedAt: Date.now(),
            };
          }),
        };
      });
    },
    [commitCanvas]
  );

  const deleteBoardConnector = useCallback(
    (connectorId: string) => {
      commitCanvas((prev) => {
        const { boards, activeBoardId } = ensureWorkspaceBoards(prev);
        return {
          ...prev,
          activeBoardId,
          boards: boards.map((b) =>
            b.id === activeBoardId
              ? {
                  ...b,
                  connectors: b.connectors.filter((c) => c.id !== connectorId),
                  updatedAt: Date.now(),
                }
              : b
          ),
        };
      });
    },
    [commitCanvas]
  );

  const addBoardCustomNode = useCallback(
    (opts: {
      kind: CanvasBoardCustomNodeKind;
      x?: number;
      y?: number;
      title?: string;
      content?: string;
      color?: CanvasStickyColor;
      sourceCitation?: string;
      imageUrl?: string;
    }) => {
      let createdId = '';
      commitCanvas((prev) => {
        const { boards, activeBoardId } = ensureWorkspaceBoards(prev);
        return {
          ...prev,
          activeBoardId,
          boards: boards.map((b) => {
            if (b.id !== activeBoardId) return b;
            const pos =
              opts.x !== undefined && opts.y !== undefined
                ? { x: opts.x, y: opts.y }
                : findNonOverlappingPlacement(b, { w: 280, h: 170 });
            const node = createBoardCustomNode({
              kind: opts.kind,
              x: pos.x,
              y: pos.y,
              title: opts.title,
              content: opts.content,
              color: opts.color,
              sourceCitation: opts.sourceCitation,
              imageUrl: opts.imageUrl,
              zIndex: getMaxCardZIndex(b) + 1,
            });
            createdId = node.id;
            return { ...b, nodes: [...(b.nodes || []), node], updatedAt: Date.now() };
          }),
        };
      });
      return createdId;
    },
    [commitCanvas]
  );

  const updateBoardCustomNode = useCallback(
    (nodeId: string, patch: Partial<CanvasBoardCustomNode>, immediate = false) => {
      commitCanvas((prev) => {
        const { boards, activeBoardId } = ensureWorkspaceBoards(prev);
        return {
          ...prev,
          activeBoardId,
          boards: boards.map((b) =>
            b.id === activeBoardId
              ? {
                  ...b,
                  nodes: (b.nodes || []).map((n) => (n.id === nodeId ? { ...n, ...patch } : n)),
                  updatedAt: Date.now(),
                }
              : b
          ),
        };
      }, immediate);
    },
    [commitCanvas]
  );

  const deleteBoardCustomNode = useCallback(
    (nodeId: string) => {
      commitCanvas((prev) => {
        const { boards, activeBoardId } = ensureWorkspaceBoards(prev);
        return {
          ...prev,
          activeBoardId,
          boards: boards.map((b) =>
            b.id === activeBoardId
              ? {
                  ...b,
                  nodes: (b.nodes || []).filter((n) => n.id !== nodeId),
                  connectors: b.connectors.filter((cn) => cn.fromId !== nodeId && cn.toId !== nodeId),
                  updatedAt: Date.now(),
                }
              : b
          ),
        };
      });
    },
    [commitCanvas]
  );

  const bringBoardCustomNodeFront = useCallback(
    (nodeId: string) => {
      commitCanvas((prev) => {
        const { boards, activeBoardId } = ensureWorkspaceBoards(prev);
        return {
          ...prev,
          activeBoardId,
          boards: boards.map((b) =>
            b.id === activeBoardId ? bringBoardCustomNodeToFront(b, nodeId) : b
          ),
        };
      }, false);
    },
    [commitCanvas]
  );

  const toggleBoardZoneCollapseState = useCallback(
    (zoneId: string) => {
      commitCanvas((prev) => {
        const { boards, activeBoardId } = ensureWorkspaceBoards(prev);
        return {
          ...prev,
          activeBoardId,
          boards: boards.map((b) =>
            b.id === activeBoardId ? toggleBoardZoneCollapse(b, zoneId) : b
          ),
        };
      });
    },
    [commitCanvas]
  );

  const moveBoardZoneWithChildrenAction = useCallback(
    (zoneId: string, dx: number, dy: number, immediate = false) => {
      commitCanvas((prev) => {
        const { boards, activeBoardId } = ensureWorkspaceBoards(prev);
        return {
          ...prev,
          activeBoardId,
          boards: boards.map((b) =>
            b.id === activeBoardId ? moveBoardZoneWithChildren(b, zoneId, dx, dy) : b
          ),
        };
      }, immediate);
    },
    [commitCanvas]
  );

  const applyBoardTemplateLayout = useCallback(
    (templateId: CanvasBoardTemplateId) => {
      commitCanvas((prev) => {
        const { boards, activeBoardId } = ensureWorkspaceBoards(prev);
        return {
          ...prev,
          activeBoardId,
          boards: boards.map((b) =>
            b.id === activeBoardId ? applyBoardTemplate(b, prev.tabs, templateId) : b
          ),
        };
      });
      showToast('Applied study board template', 'success');
    },
    [commitCanvas, showToast]
  );

  const batchMoveActiveBoardNodes = useCallback(
    (selectedIds: string[], dx: number, dy: number, immediate = false) => {
      const idSet = new Set(selectedIds);
      commitCanvas((prev) => {
        const { boards, activeBoardId } = ensureWorkspaceBoards(prev);
        return {
          ...prev,
          activeBoardId,
          boards: boards.map((b) =>
            b.id === activeBoardId ? batchMoveBoardNodes(b, idSet, dx, dy) : b
          ),
        };
      }, immediate);
    },
    [commitCanvas]
  );

  const batchDeleteActiveBoardNodes = useCallback(
    (selectedIds: string[]) => {
      const idSet = new Set(selectedIds);
      commitCanvas((prev) => {
        const { boards, activeBoardId } = ensureWorkspaceBoards(prev);
        return {
          ...prev,
          activeBoardId,
          boards: boards.map((b) =>
            b.id === activeBoardId ? batchDeleteBoardNodes(b, idSet) : b
          ),
        };
      });
    },
    [commitCanvas]
  );

  const replaceActiveBoardSnapshot = useCallback(
    (board: CanvasStudyBoard, immediate = true) => {
      commitCanvas((prev) => {
        const { boards, activeBoardId } = ensureWorkspaceBoards(prev);
        return {
          ...prev,
          activeBoardId,
          boards: boards.map((b) => (b.id === activeBoardId ? board : b)),
        };
      }, immediate);
    },
    [commitCanvas]
  );

  const launchTodayInCanvas = useCallback(() => {
    const today = formatLocalDateISO();
    const todayTopic =
      topics.find((t) => !t.completed && t.assignedDate === today) ||
      topics.find((t) => t.completed && t.revisionDates.includes(today)) ||
      topics[0];

    if (todayTopic) {
      openTopicAllResourcesInCanvas(todayTopic.id);
      return;
    }
    setActiveSection('canvas');
  }, [openTopicAllResourcesInCanvas, setActiveSection, topics]);

  // Dashboard Telemetry, Scratchpad & Consistency Pulse
  const saveScratchpad = useCallback((scratchpadText: string) => {
    updatePrefs({ scratchpadText });
  }, [updatePrefs]);

  const exportScratchpadToNote = useCallback(() => {
    const raw = preferences.scratchpadText.trim();
    const html = `<h1>Study Scratchpad Snapshot</h1><p>${raw.replace(/\n/g, '</p><p>') || 'Quick capture note'}</p>`;
    const created = createNote({ title: `Scratchpad — ${formatLocalDateISO()}`, contentHtml: html });
    showToast('Scratchpad saved to Notes', 'success');
    return created;
  }, [createNote, preferences.scratchpadText, showToast]);

  const updateDailyTimeBudget = useCallback(
    (patch: Partial<DailyTimeBudget>) => {
      updatePrefs({ dailyTimeBudget: { ...preferences.dailyTimeBudget, ...patch } });
    },
    [preferences.dailyTimeBudget, updatePrefs]
  );

  const autoFitDailyTimeBudget = useCallback(() => {
    const today = formatLocalDateISO();
    const fitted = autoFitTimeBudget(scheduleConfig.dailyStudyHours, topics, today);
    updatePrefs({ dailyTimeBudget: fitted });
    showToast(`Auto-fitted ${scheduleConfig.dailyStudyHours}h daily time budget`, 'success');
  }, [scheduleConfig.dailyStudyHours, topics, updatePrefs, showToast]);

  const resetDailyTimeBudget = useCallback(() => {
    updatePrefs({ dailyTimeBudget: { lectures: 3.0, revision: 1.5, recall: 1.0, mock: 0.5 } });
    showToast('Time budget reset to default', 'info');
  }, [showToast, updatePrefs]);

  const logStudyPulse = useCallback(
    (minutes = 30) => {
      const today = formatLocalDateISO();
      setPreferences((prev) => {
        const cur = prev.studyLogDates?.[today] || { focusMinutes: 0, checkins: 0 };
        const next: AppPreferences = {
          ...prev,
          studyLogDates: {
            ...(prev.studyLogDates || {}),
            [today]: {
              focusMinutes: cur.focusMinutes + minutes,
              checkins: cur.checkins + 1,
            },
          },
        };
        void putMeta('preferences', next);
        return next;
      });
      showToast(`Study pulse logged (+${minutes}m)`, 'success');
    },
    [showToast]
  );

  // Theme & Preferences
  const setThemeId = useCallback(
    (themeId: ThemeCatalogId) => {
      updatePrefs({ themeId, accentTheme: themeId, darkMode: isThemeDark(themeId) });
    },
    [updatePrefs]
  );

  const cycleNextTheme = useCallback(() => {
    const idx = THEME_CATALOG.findIndex((t) => t.id === (preferences.themeId || 'light'));
    const nextTheme = THEME_CATALOG[(idx + 1) % THEME_CATALOG.length];
    setThemeId(nextTheme.id);
    showToast(`Theme: ${nextTheme.name}`, 'info');
  }, [preferences.themeId, setThemeId, showToast]);

  const toggleDarkMode = useCallback(() => {
    const currentlyDark = isThemeDark(preferences.themeId || 'light');
    setThemeId(currentlyDark ? 'light' : 'obsidian');
  }, [preferences.themeId, setThemeId]);

  const setAccentTheme = useCallback((theme: ThemeCatalogId) => setThemeId(theme), [setThemeId]);
  const setTargetExam = useCallback((targetExam: string) => updatePrefs({ targetExam }), [updatePrefs]);
  const toggleSidebarCollapsed = useCallback(() => {
    updatePrefs({ sidebarCollapsed: !preferences.sidebarCollapsed });
  }, [preferences.sidebarCollapsed, updatePrefs]);

  const buildCurrentFullState = useCallback((): FullStudyState => {
    return {
      subjects,
      topics,
      scheduleConfig,
      resources,
      notes,
      a4Sheets,
      flashcards,
      mcqs,
      canvasWorkspace,
      preferences,
      noteQuickCaptures,
      noteCustomTemplates,
    };
  }, [
    subjects,
    topics,
    scheduleConfig,
    resources,
    notes,
    a4Sheets,
    flashcards,
    mcqs,
    canvasWorkspace,
    preferences,
    noteQuickCaptures,
    noteCustomTemplates,
  ]);

  const applyFullStudyState = useCallback(
    async (
      next: FullStudyState,
      companionStorage?: Record<string, string> | null,
      companionMode: BackupRestoreMode = 'replace'
    ) => {
      await writeFullStudyState(next);
      setSubjects(next.subjects);
      setTopics(next.topics);
      setScheduleConfig(next.scheduleConfig);
      setResources(next.resources);
      setNotes(next.notes);
      setA4Sheets(next.a4Sheets);
      setFlashcards(next.flashcards);
      setMcqs(next.mcqs);
      setCanvasWorkspace(next.canvasWorkspace);
      setPreferences(next.preferences);
      if (Array.isArray(next.noteQuickCaptures)) {
        setNoteQuickCaptures(next.noteQuickCaptures);
      }
      if (Array.isArray(next.noteCustomTemplates)) {
        setNoteCustomTemplates(next.noteCustomTemplates);
      }
      if (companionStorage && Object.keys(companionStorage).length > 0) {
        applyCompanionStorage(companionStorage, companionMode);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new Event('beliver-widgets-updated'));
          window.dispatchEvent(new Event('beliver-widget-data-changed'));
        }
      }
    },
    []
  );

  const exportBackupJson = useCallback(() => {
    const archive = createArchiveV3(buildCurrentFullState(), captureCompanionStorage());
    return JSON.stringify(archive);
  }, [buildCurrentFullState]);

  const exportBackupArchive = useCallback(
    async (passphrase?: string) => {
      await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
      const snapshot = buildCurrentFullState();
      const companion = captureCompanionStorage();
      if (passphrase && passphrase.trim().length > 0) {
        const encrypted = await encryptArchiveV3(snapshot, passphrase.trim(), companion);
        return JSON.stringify(encrypted);
      }
      const archive = await createArchiveV3Async(snapshot, companion);
      return JSON.stringify(archive);
    },
    [buildCurrentFullState]
  );

  const inspectBackupFile = useCallback(
    (rawJson: string): BackupInspectionResult => {
      return inspectBackupPayload(rawJson, buildCurrentFullState());
    },
    [buildCurrentFullState]
  );

  const unlockEncryptedBackup = useCallback(
    async (envelope: BeliverEncryptedArchiveEnvelope, passphrase: string) => {
      return decryptArchiveV3(envelope, passphrase, buildCurrentFullState());
    },
    [buildCurrentFullState]
  );

  const restoreBackupState = useCallback(
    async (
      incoming: FullStudyState,
      options: {
        mode: BackupRestoreMode;
        modules: BackupModuleSelection;
        companionStorage?: Record<string, string> | null;
      }
    ) => {
      const current = buildCurrentFullState();
      const currentCompanion = captureCompanionStorage();
      const safetyEntry: StoredCheckpointEntry = {
        id: `pre-${Date.now()}`,
        label: `Pre-Restore Safety (${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})`,
        createdAt: Date.now(),
        reason: 'pre-restore',
        counts: computeCountsFromState(current, currentCompanion),
        state: current,
        companionStorage: currentCompanion,
      };
      await savePreRestoreCheckpoint(safetyEntry);
      setHasPreRestoreCheckpoint(true);

      const next = mergeStudyStates(current, incoming, options);
      const shouldRestoreCompanion =
        options.modules.companion !== false &&
        Boolean(options.companionStorage && Object.keys(options.companionStorage).length > 0);
      await applyFullStudyState(
        next,
        shouldRestoreCompanion ? options.companionStorage : undefined,
        options.mode
      );
      showToast(
        options.mode === 'merge'
          ? 'Selected modules smart-merged (pre-restore safety checkpoint saved)'
          : 'Selected modules restored (pre-restore safety checkpoint saved)',
        'success'
      );
    },
    [applyFullStudyState, buildCurrentFullState, showToast]
  );

  const undoLastRestore = useCallback(async () => {
    const safety = await loadPreRestoreCheckpoint();
    if (!safety?.state) {
      showToast('No pre-restore checkpoint available', 'info');
      return;
    }
    await applyFullStudyState(safety.state, safety.companionStorage || null, 'replace');
    await clearPreRestoreCheckpoint();
    setHasPreRestoreCheckpoint(false);
    showToast('Reverted workspace to pre-restore checkpoint', 'success');
  }, [applyFullStudyState, showToast]);

  const saveQuickSnapshot = useCallback(
    async (label?: string) => {
      const current = buildCurrentFullState();
      const companion = captureCompanionStorage();
      const entry: StoredCheckpointEntry = {
        id: `snap-${Date.now()}`,
        label:
          label?.trim() ||
          `Snapshot · ${new Date().toLocaleDateString([], { month: 'short', day: '2-digit' })} ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
        createdAt: Date.now(),
        reason: 'manual',
        counts: computeCountsFromState(current, companion),
        state: current,
        companionStorage: companion,
      };
      const updated = await saveBackupCheckpoint(entry);
      setBackupCheckpoints(updated);
      showToast(`Saved local checkpoint "${entry.label}"`, 'success');
    },
    [buildCurrentFullState, showToast]
  );

  const restoreQuickSnapshot = useCallback(
    async (id: string) => {
      const target = backupCheckpoints.find((c) => c.id === id);
      if (!target) return;
      await restoreBackupState(target.state, {
        mode: 'replace',
        modules: DEFAULT_MODULE_SELECTION,
        companionStorage: target.companionStorage || null,
      });
    },
    [backupCheckpoints, restoreBackupState]
  );

  const deleteQuickSnapshot = useCallback(
    async (id: string) => {
      const updated = await deleteBackupCheckpoint(id);
      setBackupCheckpoints(updated);
      showToast('Local snapshot deleted', 'info');
    },
    [showToast]
  );

  const importBackupJson = useCallback(
    async (jsonStr: string) => {
      const inspected = inspectBackupFile(jsonStr);
      if (!inspected.state) {
        throw new Error('Encrypted backup requires passphrase unlock inside Backup Vault.');
      }
      await restoreBackupState(inspected.state, {
        mode: 'replace',
        modules: DEFAULT_MODULE_SELECTION,
        companionStorage: inspected.companionStorage || null,
      });
    },
    [inspectBackupFile, restoreBackupState]
  );

  const compactCheckpoints = useMemo(
    () => backupCheckpoints.map(({ state: _s, ...meta }) => meta),
    [backupCheckpoints]
  );

  const contextValue = useMemo<StudyContextValue>(
    () => ({
      loaded,
      activeSection,
      setActiveSection,
      sectionFocusMode,
      setSectionFocusMode,
      aiDrawerOpen,
      setAiDrawerOpen,
      settingsModalOpen,
      setSettingsModalOpen,
      backupModalOpen,
      setBackupModalOpen,
      geminiVaultOpen,
      setGeminiVaultOpen,
      canvasOverlayOpen,
      setCanvasOverlayOpen,
      toast,
      showToast,
      subjects,
      topics,
      scheduleConfig,
      resources: activeResources,
      notes,
      a4Sheets,
      flashcards: activeFlashcards,
      mcqs: activeMcqs,
      canvasWorkspace,
      preferences,
      selectedNoteId,
      setSelectedNoteId,
      selectedFlashcardDeckId,
      setSelectedFlashcardDeckId,
      selectedMcqDeckId,
      setSelectedMcqDeckId,
      addSubject,
      updateSubject,
      cycleSubjectColorTheme,
      deleteSubject,
      clearSubjectTopics,
      addTopic,
      updateTopic,
      deleteTopic,
      restoreTopic,
      toggleTopicComplete,
      logTopicRevision,
      recalculateCompletedTopicsSchedule,
      reorderTopicInSubject,
      reorderTopicByDrop,
      snoozeTopicNextRevision,
      applyAiPlannerOperations,
      rebalanceOverdue,
      updateScheduleConfig,
      saveRevisionBundle,
      deleteRevisionBundle,
      resetSyllabusProgressSafe,
      addResource,
      updateResource,
      updateStudyToolResourcePayload,
      deleteResource,
      saveResourceAnnotations,
      recycleBinItems,
      restoreFromRecycleBin,
      deletePermanentlyFromRecycleBin,
      restoreManyFromRecycleBin,
      deleteManyFromRecycleBin,
      purgeExpiredRecycleBin,
      emptyRecycleBin,
      createNote,
      updateNote,
      deleteNotePermanently,
      appendHtmlToNote,
      saveNoteSnapshot,
      restoreNoteSnapshot,
      getNoteA4Pages,
      saveNoteA4Pages,
      noteQuickCaptures,
      noteCustomTemplates,
      addQuickCapture,
      deleteQuickCapture,
      promoteQuickCaptureToNote,
      appendQuickCaptureToNote,
      saveNoteTemplate,
      deleteNoteTemplate,
      addNoteSourceRef,
      removeNoteSourceRef,
      linkNoteToNote,
      unlinkNoteFromNote,
      createLinkedNoteFromNote,
      openMultipleNotesInCanvas,
      rateFlashcard,
      createFlashcardDeck,
      updateFlashcardDeck,
      deleteFlashcardDeck,
      addCardToDeck,
      updateFlashcardItem,
      deleteFlashcardItem,
      shuffleFlashcardDeck,
      answerMcqQuestion,
      toggleMcqBookmark,
      resetMcqDeckAttempts,
      createMcqDeck,
      updateMcqDeck,
      addMcqQuestionToDeck,
      updateMcqQuestion,
      deleteMcqQuestion,
      deleteMcqDeck,
      openInCanvas,
      openLaunchpadInCanvas,
      openCustomUrlInCanvas,
      createAndOpenNoteInCanvas,
      closeCanvasTab,
      hideCanvasTabToIdle,
      closeOtherCanvasTabs,
      closeUnpinnedCanvasTabs,
      togglePinCanvasTab,
      toggleCanvasTabLock,
      reorderCanvasTab,
      closedCanvasTabsCount: (canvasWorkspace.closedTabs || []).length,
      reopenLastClosedCanvasTab,
      assignTabToPane,
      setActivePaneIndex,
      setCanvasLayoutMode,
      setCanvasSplitRatio,
      setTripleSplitRatios,
      setQuadSplitRatios,
      setTripleLayoutOrientation,
      toggleExpandStudioPane,
      toggleStudioFullViewPane,
      gatherAllStudioWindows,
      swapCanvasPanes,
      applyStudioPaneDrop,
      resetCanvasLayout,
      undoCanvasLayout,
      redoCanvasLayout,
      setWindowSidebarOpen,
      setTabGroupBy,
      setCanvasStageBounds,
      floatCanvasTab,
      dockCanvasWindow,
      dockFloatingWindowToLeaf,
      updateFloatingWindow,
      bringFloatingWindowFront,
      sendFloatingWindowBack,
      toggleMinimizeFloating,
      toggleMaximizeFloating,
      togglePinFloatingOnTop,
      toggleFloatingCompact,
      setFloatingGroup,
      restoreClosedFloatingWindow,
      saveWorkspacePreset,
      restoreWorkspacePreset,
      updateWorkspacePresetSnapshot,
      renameWorkspacePreset,
      deleteWorkspacePreset,
      applyWorkspaceTemplate,
      updateTabViewState,
      updateCanvasTabMeta,
      saveOrFindUrlResource,
      markTabDirty,
      addVideoBookmark,
      deleteVideoBookmark,
      saveVideoProgress,
      updateVideoSession,
      setVideoAudioPolicy,
      setAutoFloatPlayingVideo,
      setAutoFloatPausedVideo,
      registerYoutubeController,
      getActiveYoutubeTime,
      seekYoutubeTimestamp,
      jumpToResourcePosition,
      openTopicAllResourcesInCanvas,
      launchTodayInCanvas,
      pipYoutube,
      setPipYoutube,
      launchPipForTab,
      canvasLauncherOpen,
      setCanvasLauncherOpen,
      launchpadMode,
      setLaunchpadMode,
      windowNavigatorOpen,
      setWindowNavigatorOpen,
      toggleFavoriteLaunchItem,
      recordLaunchItemUsage,
      setCanvasPresentationMode,
      setActiveSplitLeaf,
      assignTabToSplitLeaf,
      applyFluidDrop,
      resizeFluidSplitBranch,
      removeFluidSplitLeaf,
      toggleExpandSplitLeaf,
      moveTabToSupporting,
      promoteSupportingTab,
      moveTabToExtended,
      promoteExtendedTab,
      glideVirtualViewport,
      revealExtendedWindow,
      resizeExtendedWindow,
      recoverOffscreenWindows,
      applyFluidArrangement,
      openSpatialDeskInCanvas,
      unhibernateTab,
      addMaterialLink,
      removeMaterialLinkById,
      upsertSyncRule,
      toggleSyncRuleById,
      removeSyncRuleById,
      latestSyncCommand,
      dispatchPaneSyncEvent,
      toggleStudyQuestStep,
      advanceStudyQuestStep,
      moveTrackWindowRegion,
      pairTrackWindowsSplit,
      openBundleInCanvas,
      openBridgeArtifactInCanvas,
      openMaterialInOpenCanvas,
      switchOpenCanvasSides,
      toggleTwoSplitVirtualSpace,
      focusOpenCanvasSlot,
      setOpenCanvasSplit3Focus,
      enterSoloFullScreen,
      exitSoloFullScreen,
      toggleLiveFullView,
      switchOpenCanvasSlotTab,
      setEdgeDockSide,
      setOpenCanvasSplitRatio,
      setOpenCanvasTopRowRatio,
      reorderOpenCanvasSplits,
      moveTabBetweenSplitAndFloat,
      updateCanvasSettings,
      resetCanvasSettings,
      parkCanvasTabToDock,
      swapDockedCanvasTabToStage,
      dismissDockedCanvasTabToIdle,
      clearAllDockedCanvasTabsToIdle,
      createCustomQuest: createCustomQuestAction,
      generateQuestFromTopic,
      updateCustomQuest,
      deleteCustomQuest,
      setActiveQuestId,
      addQuestStep: addQuestStepAction,
      updateQuestStep: updateQuestStepAction,
      removeQuestStep: removeQuestStepAction,
      duplicateQuestStep: duplicateQuestStepAction,
      reorderQuestSteps: reorderQuestStepsAction,
      toggleCustomQuestStep,
      launchQuestStepInCanvas,
      advanceActiveQuestStep,
      addArtifactToActiveQuest,
      setCanvasViewMode,
      createStudyBoard,
      switchStudyBoard,
      renameStudyBoard,
      deleteStudyBoard,
      removeRecentCanvasItem,
      clearRecentCanvasItems,
      setBoardViewport,
      updateBoardCardLayout,
      bringBoardCardFront,
      sendBoardCardBack,
      cycleBoardOverlapFocus,
      cascadeBoardOverlapCluster,
      toggleBoardCardCollapse,
      toggleAllBoardCardsCollapse,
      addCardToActiveBoard,
      removeCardFromActiveBoard,
      tidyActiveBoard,
      fitActiveBoard,
      addBoardSticky,
      updateBoardSticky,
      bringBoardStickyFront,
      deleteBoardSticky,
      addBoardCustomNode,
      updateBoardCustomNode,
      deleteBoardCustomNode,
      bringBoardCustomNodeFront,
      addBoardZone,
      updateBoardZone,
      deleteBoardZone,
      toggleBoardZoneCollapseState,
      moveBoardZoneWithChildrenAction,
      applyBoardTemplateLayout,
      batchMoveActiveBoardNodes,
      batchDeleteActiveBoardNodes,
      replaceActiveBoardSnapshot,
      addBoardConnector,
      deleteBoardConnector,
      saveScratchpad,
      exportScratchpadToNote,
      updateDailyTimeBudget,
      autoFitDailyTimeBudget,
      resetDailyTimeBudget,
      logStudyPulse,
      pomodoroMode,
      pomodoroRunning,
      pomodoroOverlayOpen,
      pomodoroMinimized,
      alarmActive,
      pomodoroFocusLabel,
      setPomodoroFocusLabel,
      setPomodoroOverlayOpen,
      setPomodoroMinimized,
      startPomodoro,
      pausePomodoro,
      resetPomodoro,
      stopAndExitPomodoro,
      quickStartBackgroundFocus,
      cyclePomodoroMode,
      setPomodoroModeDirect,
      dismissAlarm,
      applyPomodoroSettings,
      clearPomodoroStats,
      updatePreferences: updatePrefs,
      toggleDarkMode,
      setThemeId,
      cycleNextTheme,
      setAccentTheme,
      setTargetExam,
      toggleSidebarCollapsed,
      backupCheckpoints: compactCheckpoints,
      hasPreRestoreCheckpoint,
      exportBackupJson,
      exportBackupArchive,
      importBackupJson,
      inspectBackupFile,
      unlockEncryptedBackup,
      restoreBackupState,
      undoLastRestore,
      saveQuickSnapshot,
      restoreQuickSnapshot,
      deleteQuickSnapshot,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      loaded,
      activeSection,
      sectionFocusMode,
      aiDrawerOpen,
      settingsModalOpen,
      backupModalOpen,
      geminiVaultOpen,
      canvasOverlayOpen,
      toast,
      subjects,
      topics,
      scheduleConfig,
      resources,
      notes,
      a4Sheets,
      flashcards,
      mcqs,
      canvasWorkspace,
      preferences,
      selectedNoteId,
      selectedFlashcardDeckId,
      selectedMcqDeckId,
      launchpadMode,
      windowNavigatorOpen,
      latestSyncCommand,
      pipYoutube,
      pomodoroMode,
      pomodoroRunning,
      pomodoroOverlayOpen,
      pomodoroMinimized,
      alarmActive,
      pomodoroFocusLabel,
      compactCheckpoints,
      hasPreRestoreCheckpoint,
      noteQuickCaptures,
      noteCustomTemplates,
    ]
  );

  return (
    <StudyContext.Provider value={contextValue}>
      <PomodoroTickContext.Provider value={pomodoroSecondsLeft}>{children}</PomodoroTickContext.Provider>
    </StudyContext.Provider>
  );
}

export function useStudy() {
  const ctx = useContext(StudyContext);
  if (!ctx) throw new Error('useStudy must be used within StudyProvider');
  return ctx;
}

export function usePomodoroSecondsLeft() {
  return useContext(PomodoroTickContext);
}
