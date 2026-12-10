import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Brain,
  Check,
  Columns2,
  Compass,
  FilePlus2,
  FileText,
  FolderArchive,
  GitBranch,
  Globe,
  GraduationCap,
  HelpCircle,
  Layers,
  Link2,
  ListChecks,
  Paperclip,
  Plus,
  Presentation,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
  Youtube,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import {
  generateFlashcardsViaApi,
  generateMcqsViaApi,
  generateStudyToolViaApi,
  type AiThinkingMode,
} from '../../lib/aiClient';
import {
  filterTopicLibraryResources,
  GENERAL_SUBJECT_ID,
  resolveGeneratorSubmissionTarget,
} from '../../lib/generatorGrounding';
import { processUploadedStudyFile } from '../../lib/pdfExtractor';
import {
  addStudioSource,
  buildArtifactSearchText,
  buildStudioSourceContext,
  normalizeStudyToolPayload,
  removeStudioSource,
  resolveResourceToCanvasTarget,
  toggleStudioSource,
  type StudioSourceItem,
} from '../../lib/studyStudioEngine';
import { parseStudyUrl } from '../../lib/urlHelpers';
import { buildResourceBridgeCatalog } from '../../lib/resourceBridgeEngine';
import { getSectionMemory, patchSectionMemory } from '../../lib/sectionMemory';
import { useScrollMemory } from '../../lib/useScrollMemory';
import { LaunchableCard } from '../common/useCardCanvasLaunch';
import type { StudyResource, StudyStudioToolId } from '../../types/study';
import { ExamStudioProPane } from './ExamStudioProPane';

interface StudioToolSpec {
  id: StudyStudioToolId;
  label: string;
  hint: string;
  hasCount: boolean;
  defaultCount: number;
  maxCount: number;
  countOptions: number[];
  Icon: React.ComponentType<{ className?: string }>;
  accentText: string;
}

const STUDIO_TOOLS: StudioToolSpec[] = [
  {
    id: 'flashcards',
    label: 'Flashcards',
    hint: 'Active recall Q&A deck',
    hasCount: true,
    defaultCount: 20,
    maxCount: 120,
    countOptions: [10, 20, 30, 50, 75, 100],
    Icon: Brain,
    accentText: 'text-pink-500',
  },
  {
    id: 'mcqs',
    label: 'MCQs & Caselets',
    hint: '4-option exam drills',
    hasCount: true,
    defaultCount: 20,
    maxCount: 120,
    countOptions: [10, 20, 30, 50, 75, 100],
    Icon: ListChecks,
    accentText: 'text-amber-500',
  },
  {
    id: 'quiz',
    label: 'Interactive Quiz',
    hint: 'MCQ, T/F & short recall',
    hasCount: true,
    defaultCount: 15,
    maxCount: 60,
    countOptions: [10, 15, 25, 40, 60],
    Icon: HelpCircle,
    accentText: 'text-indigo-500',
  },
  {
    id: 'mindmap',
    label: 'Mind Map',
    hint: 'Visual branch hierarchy',
    hasCount: false,
    defaultCount: 6,
    maxCount: 30,
    countOptions: [],
    Icon: GitBranch,
    accentText: 'text-emerald-500',
  },
  {
    id: 'slides',
    label: 'Study Slides',
    hint: 'Presentation deck outline',
    hasCount: true,
    defaultCount: 12,
    maxCount: 30,
    countOptions: [8, 12, 16, 24, 30],
    Icon: Presentation,
    accentText: 'text-sky-500',
  },
  {
    id: 'cheatsheet',
    label: 'Cheat Sheet',
    hint: 'Formulas & exam traps',
    hasCount: false,
    defaultCount: 6,
    maxCount: 30,
    countOptions: [],
    Icon: BookOpen,
    accentText: 'text-violet-500',
  },
];

const STUDY_ARTIFACT_KINDS = new Set<StudyResource['kind']>([
  'flashcards',
  'mcqs',
  'quiz',
  'mindmap',
  'slides',
  'cheatsheet',
]);

function artifactMeta(kind: StudyResource['kind']): {
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
  accent: string;
} {
  if (kind === 'flashcards') return { label: 'Flashcards', Icon: Brain, accent: 'text-pink-500' };
  if (kind === 'mcqs') return { label: 'MCQs', Icon: ListChecks, accent: 'text-amber-500' };
  if (kind === 'quiz') return { label: 'Quiz', Icon: HelpCircle, accent: 'text-indigo-500' };
  if (kind === 'mindmap') return { label: 'Mind Map', Icon: GitBranch, accent: 'text-emerald-500' };
  if (kind === 'slides') return { label: 'Slides', Icon: Presentation, accent: 'text-sky-500' };
  return { label: 'Cheat Sheet', Icon: BookOpen, accent: 'text-violet-500' };
}

export function StudyStudioView() {
  const {
    subjects,
    topics,
    resources,
    notes,
    a4Sheets,
    flashcards,
    mcqs,
    canvasWorkspace,
    preferences,
    addResource,
    deleteResource,
    createFlashcardDeck,
    deleteFlashcardDeck,
    createMcqDeck,
    deleteMcqDeck,
    openInCanvas,
    addArtifactToActiveQuest,
    setActiveSection,
    showToast,
  } = useStudy();

  const initialPracticeMem = useRef(getSectionMemory().practice).current;
  const initialStudioMem = initialPracticeMem.studio || {};

  const [studioTab, setStudioTab] = useState<'studio' | 'exam-pro'>(initialPracticeMem.studioTab);

  // Subject & Topic Grounding
  const [subjectId, setSubjectId] = useState<string>(() => {
    if (
      initialStudioMem.subjectId &&
      (initialStudioMem.subjectId === GENERAL_SUBJECT_ID || subjects.some((s) => s.id === initialStudioMem.subjectId))
    ) {
      return initialStudioMem.subjectId;
    }
    return subjects[0]?.id || GENERAL_SUBJECT_ID;
  });
  const [selectedTopicId, setSelectedTopicId] = useState<string>(() => {
    if (initialStudioMem.selectedTopicId !== undefined) {
      return initialStudioMem.selectedTopicId;
    }
    const firstSub = subjects[0]?.id;
    return firstSub ? topics.find((t) => t.subjectId === firstSub)?.id || '' : '';
  });
  const [manualTopicText, setManualTopicText] = useState(initialStudioMem.manualTopicText || '');

  useEffect(() => {
    if (subjectId === GENERAL_SUBJECT_ID) return;
    if (!subjects.some((s) => s.id === subjectId)) {
      const nextSub = subjects[0]?.id || GENERAL_SUBJECT_ID;
      setSubjectId(nextSub);
      setSelectedTopicId(nextSub !== GENERAL_SUBJECT_ID ? topics.find((t) => t.subjectId === nextSub)?.id || '' : '');
    }
  }, [subjectId, subjects, topics]);

  const subjectTopics = useMemo(
    () => (subjectId === GENERAL_SUBJECT_ID ? [] : topics.filter((t) => t.subjectId === subjectId)),
    [topics, subjectId]
  );

  const topicLibraryResources = useMemo(
    () =>
      filterTopicLibraryResources({
        resources,
        subjectId,
        topicId: selectedTopicId,
      }),
    [resources, subjectId, selectedTopicId]
  );

  // Source Desk State
  const [sources, setSources] = useState<StudioSourceItem[]>(initialStudioMem.sources || []);
  const [dropActive, setDropActive] = useState(false);
  const [uploadingFiles, setUploadingFiles] = useState(false);
  const [urlInputOpen, setUrlInputOpen] = useState(Boolean(initialStudioMem.urlInputOpen));
  const [urlDraft, setUrlDraft] = useState(initialStudioMem.urlDraft || '');
  const [urlTitleDraft, setUrlTitleDraft] = useState(initialStudioMem.urlTitleDraft || '');
  const [pickerOpen, setPickerOpen] = useState(Boolean(initialStudioMem.pickerOpen));
  const [pickerQuery, setPickerQuery] = useState(initialStudioMem.pickerQuery || '');
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const studioScrollRef = useRef<HTMLDivElement | null>(null);
  const examScrollRef = useRef<HTMLDivElement | null>(null);
  useScrollMemory(studioScrollRef, 'practice:studio', { active: studioTab === 'studio' });
  useScrollMemory(examScrollRef, 'practice:examPro', { active: studioTab === 'exam-pro' });

  // Tool & Generation State
  const [selectedTool, setSelectedTool] = useState<StudyStudioToolId>(
    initialStudioMem.selectedTool || 'quiz'
  );
  const [itemCount, setItemCount] = useState<number>(initialStudioMem.itemCount ?? 15);
  const [thinkingMode, setThinkingMode] = useState<AiThinkingMode>(
    initialStudioMem.thinkingMode || 'auto'
  );
  const [customInstruction, setCustomInstruction] = useState(initialStudioMem.customInstruction || '');
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);
  const [sessionArtifactIds, setSessionArtifactIds] = useState<string[]>(
    initialStudioMem.sessionArtifactIds || []
  );

  useEffect(() => {
    patchSectionMemory('practice', {
      studioTab,
      studio: {
        subjectId,
        selectedTopicId,
        manualTopicText,
        sources,
        selectedTool,
        itemCount,
        thinkingMode,
        customInstruction,
        sessionArtifactIds,
        pickerOpen,
        pickerQuery,
        urlInputOpen,
        urlDraft,
        urlTitleDraft,
      },
    });
  }, [
    studioTab,
    subjectId,
    selectedTopicId,
    manualTopicText,
    sources,
    selectedTool,
    itemCount,
    thinkingMode,
    customInstruction,
    sessionArtifactIds,
    pickerOpen,
    pickerQuery,
    urlInputOpen,
    urlDraft,
    urlTitleDraft,
  ]);

  const activeToolSpec = useMemo(
    () => STUDIO_TOOLS.find((t) => t.id === selectedTool) || STUDIO_TOOLS[0],
    [selectedTool]
  );

  const handleSelectTool = (tool: StudioToolSpec) => {
    setSelectedTool(tool.id);
    if (tool.hasCount) {
      setItemCount(tool.defaultCount);
    }
    setGenError(null);
  };

  const handleFilesAdded = async (files: FileList | File[]) => {
    const fileArr = Array.from(files);
    if (fileArr.length === 0) return;
    setUploadingFiles(true);
    try {
      let addedCount = 0;
      for (const file of fileArr) {
        const processed = await processUploadedStudyFile(file);
        const fallbackBody =
          processed.extractedText.trim() ||
          `Uploaded ${processed.kind.toUpperCase()} file "${processed.name}" (${Math.round(processed.sizeBytes / 1024)} KB).`;
        setSources((prev) => {
          const next = addStudioSource(prev, {
            id: `src-file-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            title: processed.name,
            kind: 'file',
            content: fallbackBody,
          });
          if (next.length > prev.length) addedCount += 1;
          return next;
        });
      }
      if (addedCount > 0) {
        showToast(`Attached ${addedCount} file source${addedCount === 1 ? '' : 's'}`, 'success');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to read uploaded file', 'error');
    } finally {
      setUploadingFiles(false);
    }
  };

  const handleAttachUrl = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseStudyUrl(urlDraft);
    if (!parsed) {
      showToast('Enter a valid http(s) or domain link', 'error');
      return;
    }
    const title =
      urlTitleDraft.trim() ||
      (parsed.kind === 'youtube' ? `YouTube · ${parsed.displayHost}` : parsed.displayHost);
    const body =
      parsed.kind === 'youtube'
        ? `YouTube Video Lecture Reference: ${parsed.safeUrl} (Title: ${title}). Synthesize study material based on this lecture topic and title.`
        : `External Reference Link: ${parsed.safeUrl} (Title: ${title}).`;
    setSources((prev) =>
      addStudioSource(prev, {
        id: `src-url-${Date.now()}`,
        title,
        kind: parsed.kind === 'youtube' ? 'youtube' : 'url',
        url: parsed.safeUrl,
        content: body,
      })
    );
    setUrlDraft('');
    setUrlTitleDraft('');
    setUrlInputOpen(false);
    showToast(`Attached link "${title}"`, 'success');
  };

  const handleAttachResource = (res: StudyResource) => {
    const content = (res.extractedText || '').trim() || (res.url ? `Resource Link: ${res.url}` : res.title);
    setSources((prev) =>
      addStudioSource(prev, {
        id: `src-res-${res.id}`,
        originId: `res:${res.id}`,
        title: res.title,
        kind: res.kind === 'youtube' ? 'youtube' : 'resource',
        url: res.url || undefined,
        content,
      })
    );
  };

  const handleAttachNote = (noteId: string, title: string, plainText: string) => {
    setSources((prev) =>
      addStudioSource(prev, {
        id: `src-note-${noteId}`,
        originId: `note:${noteId}`,
        title: title.trim() || 'Study Note',
        kind: 'note',
        content: plainText.trim() || title,
      })
    );
  };

  const handleIncludeTopicResources = () => {
    if (topicLibraryResources.length === 0) return;
    let next = sources;
    for (const r of topicLibraryResources) {
      const content = (r.extractedText || '').trim() || (r.url ? `Resource Link: ${r.url}` : r.title);
      next = addStudioSource(next, {
        id: `src-res-${r.id}`,
        originId: `res:${r.id}`,
        title: r.title,
        kind: r.kind === 'youtube' ? 'youtube' : 'resource',
        url: r.url || undefined,
        content,
      });
    }
    setSources(next);
    showToast(`Included ${topicLibraryResources.length} topic resource(s) as sources`, 'success');
  };

  const handleGenerate = async () => {
    setGenError(null);
    const activeSources = buildStudioSourceContext(sources);
    const target = resolveGeneratorSubmissionTarget({
      subjectId,
      selectedTopicId,
      manualTopicText,
      subjects,
      topics,
      fallbackExamName: preferences.targetExam,
    });

    const hasExplicitTopic =
      subjectId === GENERAL_SUBJECT_ID ? Boolean(manualTopicText.trim()) : Boolean(selectedTopicId || target.topicName);

    if (activeSources.length === 0 && !hasExplicitTopic) {
      setGenError('Add at least one source (file, link, or library note) or enter/select a study topic.');
      return;
    }

    const effectiveTopicName =
      subjectId === GENERAL_SUBJECT_ID && !manualTopicText.trim() && activeSources.length > 0
        ? activeSources[0].title
        : target.topicName;

    setGenerating(true);
    try {
      if (selectedTool === 'flashcards') {
        const cards = await generateFlashcardsViaApi({
          topic: effectiveTopicName,
          subjectName: target.subjectName,
          count: itemCount,
          customInstruction: customInstruction.trim() || undefined,
          sources: activeSources.length > 0 ? activeSources : undefined,
          targetExam: preferences.targetExam,
          thinkingMode,
        });
        if (cards.length === 0) {
          throw new Error('The AI returned no flashcards. Try adding more source detail.');
        }
        const createdDeck = createFlashcardDeck({
          title: `${effectiveTopicName} — Flashcards`,
          subjectId: target.subjectId,
          topicId: target.topicId,
          cards,
        });
        setSessionArtifactIds((prev) => [createdDeck.id, ...prev]);
      } else if (selectedTool === 'mcqs') {
        const items = await generateMcqsViaApi({
          topic: effectiveTopicName,
          subjectName: target.subjectName,
          count: itemCount,
          customInstruction: customInstruction.trim() || undefined,
          sources: activeSources.length > 0 ? activeSources : undefined,
          targetExam: preferences.targetExam,
          thinkingMode,
        });
        if (items.length === 0) {
          throw new Error('The AI returned no MCQs. Try adding more source detail.');
        }
        const createdDeck = createMcqDeck({
          title: `${effectiveTopicName} — MCQs`,
          subjectId: target.subjectId,
          topicId: target.topicId,
          questions: items,
        });
        setSessionArtifactIds((prev) => [createdDeck.id, ...prev]);
      } else {
        const rawArtifact = await generateStudyToolViaApi({
          toolType: selectedTool,
          topic: effectiveTopicName,
          subjectName: target.subjectName,
          count: activeToolSpec.hasCount ? itemCount : undefined,
          customInstruction: customInstruction.trim() || undefined,
          sources: activeSources.length > 0 ? activeSources : undefined,
          targetExam: preferences.targetExam,
          thinkingMode,
        });
        const normalizedPayload = normalizeStudyToolPayload(selectedTool, rawArtifact, {
          title: `${effectiveTopicName} — ${activeToolSpec.label}`,
          subjectName: target.subjectName,
          topicName: effectiveTopicName,
        });
        const createdResource = addResource({
          title: normalizedPayload.title,
          kind: selectedTool,
          url: '',
          pinned: false,
          subjectId: target.subjectId,
          topicId: target.topicId,
          tags: [selectedTool, 'study-studio'],
          extractedText: buildArtifactSearchText(normalizedPayload),
          toolPayload: normalizedPayload,
        });
        setSessionArtifactIds((prev) => [createdResource.id, ...prev]);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Generation failed.';
      setGenError(message);
      showToast(message, 'error');
    } finally {
      setGenerating(false);
    }
  };

  // All study tool artifacts stored in Resource Library (+ any unlinked legacy decks)
  const libraryStudyArtifacts = useMemo(() => {
    const resItems = resources.filter((r) => STUDY_ARTIFACT_KINDS.has(r.kind));
    const linkedDeckIds = new Set(
      resItems.map((r) => r.linkedEntityId).filter((id): id is string => Boolean(id))
    );

    const legacyFc: StudyResource[] = flashcards
      .filter((d) => !linkedDeckIds.has(d.id))
      .map((d) => ({
        id: `legacy-fc-${d.id}`,
        title: d.title,
        kind: 'flashcards',
        url: '',
        pinned: false,
        subjectId: d.subjectId,
        topicId: d.topicId,
        tags: ['flashcards'],
        linkedEntityId: d.id,
        createdAt: d.updatedAt,
        updatedAt: d.updatedAt,
      }));

    const legacyMcq: StudyResource[] = mcqs
      .filter((d) => !linkedDeckIds.has(d.id))
      .map((d) => ({
        id: `legacy-mcq-${d.id}`,
        title: d.title,
        kind: 'mcqs',
        url: '',
        pinned: false,
        subjectId: d.subjectId,
        topicId: d.topicId,
        tags: ['mcqs'],
        linkedEntityId: d.id,
        createdAt: d.updatedAt,
        updatedAt: d.updatedAt,
      }));

    return [...resItems, ...legacyFc, ...legacyMcq].sort((a, b) => b.updatedAt - a.updatedAt);
  }, [flashcards, mcqs, resources]);

  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const attachedOrigins = useMemo(
    () => new Set(sources.map((s) => s.originId).filter((x): x is string => Boolean(x))),
    [sources]
  );

  const pickerCandidates = useMemo(() => {
    const q = pickerQuery.trim().toLowerCase();
    const resList = resources
      .filter((r) => !STUDY_ARTIFACT_KINDS.has(r.kind))
      .map((r) => ({
        originKey: `res:${r.id}`,
        type: 'resource' as const,
        title: r.title,
        subtitle: r.url || r.kind.toUpperCase(),
        rawRes: r,
      }));
    const noteList = notes
      .filter((n) => !n.trashed)
      .map((n) => ({
        originKey: `note:${n.id}`,
        type: 'note' as const,
        title: n.title.trim() || 'Untitled Note',
        subtitle: (n.plainText || '').slice(0, 70) || 'Smart Note',
        rawNote: n,
      }));
    const all = [...resList, ...noteList];
    if (!q) return all;
    return all.filter((item) => `${item.title} ${item.subtitle}`.toLowerCase().includes(q));
  }, [notes, pickerQuery, resources]);

  const openArtifactInCanvas = (item: StudyResource, targetPane: 'active' | 'split') => {
    const resolved = resolveResourceToCanvasTarget(item);
    openInCanvas({
      ...resolved,
      targetPane,
    });
  };

  return (
    <div className="h-full flex flex-col min-h-0 bg-[var(--theme-bg-canvas)] text-[var(--theme-text-primary)]">
      {/* Compact Header */}
      <div className="px-4 md:px-6 py-3 border-b border-[var(--theme-border)] bg-[var(--theme-bg-surface)] flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div>
          <h2 className="font-display font-bold text-base sm:text-lg flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-indigo-500" />
            <span>Study Studio</span>
          </h2>
          <p className="text-xs text-[var(--theme-text-muted)]">
            Attach study sources to synthesize flashcards, quizzes, mind maps, slides, and cheat sheets into your Resource Library.
          </p>
        </div>

        <div className="inline-flex items-center p-0.5 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] shrink-0">
          <button
            type="button"
            data-testid="studio-tab-generator"
            onClick={() => setStudioTab('studio')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
              studioTab === 'studio'
                ? 'bg-indigo-600 text-white'
                : 'text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)]'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" /> Source Studio
          </button>
          <button
            type="button"
            data-testid="studio-tab-exam-pro"
            onClick={() => setStudioTab('exam-pro')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
              studioTab === 'exam-pro'
                ? 'bg-indigo-600 text-white'
                : 'text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)]'
            }`}
          >
            <GraduationCap className="w-3.5 h-3.5" /> Exam Studio Pro
          </button>
        </div>
      </div>

      {/* Main Content */}
      {studioTab === 'exam-pro' ? (
        <div ref={examScrollRef} className="flex-1 min-h-0 overflow-y-auto p-4 md:p-6">
          <div className="max-w-[1360px] mx-auto">
            <ExamStudioProPane />
          </div>
        </div>
      ) : (
        <div ref={studioScrollRef} className="flex-1 min-h-0 overflow-y-auto p-4 md:p-6">
          <div className="max-w-[1360px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* LEFT ZONE: Source Desk & Topic Grounding */}
            <section
              aria-label="Study sources and grounding"
              className="lg:col-span-5 rounded-2xl border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] p-4 sm:p-5 space-y-4"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display font-bold text-sm">1. Study Sources</h3>
                <span className="text-[11px] font-semibold text-[var(--theme-text-muted)] tabular-nums">
                  {sources.filter((s) => s.enabled).length} active · {sources.length} total
                </span>
              </div>

              {/* Dropzone */}
              <div
                onDragOver={(e) => {
                  if (e.dataTransfer.types.includes('Files')) {
                    e.preventDefault();
                    setDropActive(true);
                  }
                }}
                onDragLeave={() => setDropActive(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDropActive(false);
                  if (e.dataTransfer.files?.length) {
                    void handleFilesAdded(e.dataTransfer.files);
                  }
                }}
                className={`rounded-xl border border-dashed p-4 text-center space-y-2.5 transition-colors ${
                  dropActive
                    ? 'border-indigo-500 bg-indigo-50/60 dark:bg-indigo-950/30'
                    : 'border-[var(--theme-border)] bg-[var(--theme-bg-elevated)]/45'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept=".pdf,.txt,.md,.csv,.png,.jpg,.jpeg,.webp"
                  onChange={(e) => {
                    if (e.target.files?.length) {
                      void handleFilesAdded(e.target.files);
                      e.target.value = '';
                    }
                  }}
                  className="hidden"
                />
                <Upload className="w-5 h-5 mx-auto text-indigo-500" />
                <div>
                  <p className="text-xs font-semibold">
                    {uploadingFiles ? 'Extracting text from files...' : 'Drop PDF, notes, or images here'}
                  </p>
                  <p className="text-[11px] text-[var(--theme-text-muted)] mt-0.5">
                    PDF, TXT, Markdown, CSV, PNG/JPG supported
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-center gap-1.5 pt-1">
                  <button
                    type="button"
                    data-testid="studio-upload-btn"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={uploadingFiles}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-xs font-semibold hover:border-indigo-400 cursor-pointer"
                  >
                    <Paperclip className="w-3.5 h-3.5 text-indigo-500" /> Upload Files
                  </button>
                  <button
                    type="button"
                    data-testid="studio-paste-url-btn"
                    onClick={() => setUrlInputOpen((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-xs font-semibold hover:border-rose-400 cursor-pointer"
                  >
                    <Link2 className="w-3.5 h-3.5 text-rose-500" /> Paste Link
                  </button>
                  <button
                    type="button"
                    data-testid="studio-pick-library-btn"
                    onClick={() => setPickerOpen(true)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-xs font-semibold hover:border-emerald-400 cursor-pointer"
                  >
                    <FolderArchive className="w-3.5 h-3.5 text-emerald-500" /> From Library &amp; Notes
                  </button>
                </div>
              </div>

              {/* Inline URL Paste Form */}
              {urlInputOpen && (
                <form
                  onSubmit={handleAttachUrl}
                  className="rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)]/60 p-3 space-y-2"
                >
                  <input
                    type="text"
                    required
                    value={urlDraft}
                    onChange={(e) => setUrlDraft(e.target.value)}
                    placeholder="Paste YouTube, Google Drive, or web URL..."
                    className="w-full px-3 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-xs"
                  />
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={urlTitleDraft}
                      onChange={(e) => setUrlTitleDraft(e.target.value)}
                      placeholder="Optional source label..."
                      className="flex-1 px-3 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-xs"
                    />
                    <button
                      type="submit"
                      className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold cursor-pointer shrink-0"
                    >
                      Attach
                    </button>
                  </div>
                </form>
              )}

              {/* Subject & Topic Selector */}
              <div className="space-y-2.5 pt-2 border-t border-[var(--theme-border)]">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <label className="block space-y-1">
                    <span className="text-[11px] font-semibold text-[var(--theme-text-muted)]">Subject</span>
                    <select
                      data-testid="studio-subject-select"
                      value={subjectId}
                      onChange={(e) => {
                        const nextSub = e.target.value;
                        setSubjectId(nextSub);
                        if (nextSub === GENERAL_SUBJECT_ID) {
                          setSelectedTopicId('');
                        } else {
                          const firstTopic = topics.find((t) => t.subjectId === nextSub)?.id || '';
                          setSelectedTopicId(firstTopic);
                        }
                      }}
                      className="w-full px-2.5 py-2 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-xs font-medium cursor-pointer"
                    >
                      {subjects.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.code} — {s.name}
                        </option>
                      ))}
                      <option value={GENERAL_SUBJECT_ID}>General (Manual Topic)</option>
                    </select>
                  </label>

                  {subjectId === GENERAL_SUBJECT_ID ? (
                    <label className="block space-y-1">
                      <span className="text-[11px] font-semibold text-[var(--theme-text-muted)]">
                        Manual Topic
                      </span>
                      <input
                        data-testid="studio-manual-topic-input"
                        type="text"
                        value={manualTopicText}
                        onChange={(e) => setManualTopicText(e.target.value)}
                        placeholder="e.g. Capital Gains Exemption 54F"
                        className="w-full px-2.5 py-2 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-xs"
                      />
                    </label>
                  ) : (
                    <label className="block space-y-1">
                      <span className="text-[11px] font-semibold text-[var(--theme-text-muted)]">
                        Syllabus Topic
                      </span>
                      <select
                        data-testid="studio-topic-select"
                        value={selectedTopicId}
                        onChange={(e) => setSelectedTopicId(e.target.value)}
                        className="w-full px-2.5 py-2 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-xs font-medium cursor-pointer"
                      >
                        <option value="">All / Subject Overview</option>
                        {subjectTopics.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.chapter}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>

                {/* Live Topic Grounding Strip (shown ONLY when a real syllabus topic is selected) */}
                {subjectId !== GENERAL_SUBJECT_ID && selectedTopicId && (
                  <div
                    data-testid="studio-topic-grounding"
                    className="rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)]/45 px-3 py-2.5 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-[var(--theme-text-secondary)]">
                        Topic Library Resources ({topicLibraryResources.length})
                      </span>
                      {topicLibraryResources.length > 0 && (
                        <button
                          type="button"
                          onClick={handleIncludeTopicResources}
                          className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                        >
                          + Attach All to Sources
                        </button>
                      )}
                    </div>
                    {topicLibraryResources.length === 0 ? (
                      <p className="text-[11px] text-[var(--theme-text-muted)]">
                        No resources saved for this topic yet. Attach files, links, or notes above.
                      </p>
                    ) : (
                      <div className="space-y-1 max-h-28 overflow-y-auto">
                        {topicLibraryResources.map((r) => {
                          const isAdded = attachedOrigins.has(`res:${r.id}`);
                          return (
                            <div
                              key={r.id}
                              className="flex items-center justify-between gap-2 text-[11px] py-0.5"
                            >
                              <span className="truncate text-[var(--theme-text-primary)]">{r.title}</span>
                              <button
                                type="button"
                                disabled={isAdded}
                                onClick={() => handleAttachResource(r)}
                                className={`shrink-0 text-[11px] font-semibold cursor-pointer ${
                                  isAdded
                                    ? 'text-emerald-600 dark:text-emerald-400 cursor-default'
                                    : 'text-indigo-600 dark:text-indigo-400 hover:underline'
                                }`}
                              >
                                {isAdded ? 'Attached' : 'Attach'}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Added Sources List */}
              <div className="space-y-2 pt-2 border-t border-[var(--theme-border)]">
                <div className="text-xs font-bold">Added Sources ({sources.length})</div>

                {sources.length === 0 ? (
                  <div className="rounded-xl bg-[var(--theme-bg-elevated)]/40 py-6 px-4 text-center text-[11px] text-[var(--theme-text-muted)]">
                    No sources attached yet. Upload files, paste links, pick from Resource Library, or rely on your selected topic.
                  </div>
                ) : (
                  <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
                    {sources.map((src) => (
                      <div
                        key={src.id}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)]/40"
                      >
                        <label className="flex items-center gap-2.5 min-w-0 flex-1 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={src.enabled}
                            onChange={() => setSources((prev) => toggleStudioSource(prev, src.id))}
                            className="rounded border-[var(--theme-border)] cursor-pointer shrink-0"
                          />
                          {src.kind === 'youtube' ? (
                            <Youtube className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                          ) : src.kind === 'url' ? (
                            <Globe className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                          ) : src.kind === 'note' ? (
                            <FilePlus2 className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                          ) : (
                            <FileText className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-semibold truncate">{src.title}</div>
                            <div className="text-[10px] text-[var(--theme-text-muted)] truncate">
                              {src.kind.toUpperCase()} · {src.content.length.toLocaleString()} chars
                            </div>
                          </div>
                        </label>
                        <button
                          type="button"
                          aria-label={`Remove ${src.title}`}
                          onClick={() => setSources((prev) => removeStudioSource(prev, src.id))}
                          className="p-1 rounded text-[var(--theme-text-muted)] hover:text-rose-500 cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>

            {/* RIGHT ZONE: Multi-Tool Generator & Resource Library Outputs */}
            <div className="lg:col-span-7 space-y-5">
              {/* Studio Tool Selector & Generator */}
              <section
                aria-label="Study tool generator"
                className="rounded-2xl border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] p-4 sm:p-5 space-y-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display font-bold text-sm">2. Choose Study Tool</h3>
                  <span className="text-[11px] text-[var(--theme-text-muted)]">
                    Outputs save directly to Resource Library &amp; open in Canvas
                  </span>
                </div>

                {/* 6 Interactive Study Tool Cards */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {STUDIO_TOOLS.map((tool) => {
                    const Icon = tool.Icon;
                    const active = selectedTool === tool.id;
                    return (
                      <button
                        key={tool.id}
                        type="button"
                        data-testid={`studio-tool-${tool.id}`}
                        onClick={() => handleSelectTool(tool)}
                        className={`text-left p-3 rounded-xl border transition-colors cursor-pointer ${
                          active
                            ? 'border-indigo-600 bg-indigo-50/70 dark:bg-indigo-950/35'
                            : 'border-[var(--theme-border)] bg-[var(--theme-bg-elevated)]/35 hover:border-indigo-400'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <Icon className={`w-4 h-4 shrink-0 ${tool.accentText}`} />
                          <span className="text-xs font-bold truncate">{tool.label}</span>
                        </div>
                        <p className="text-[11px] text-[var(--theme-text-muted)] mt-1 truncate">
                          {tool.hint}
                        </p>
                      </button>
                    );
                  })}
                </div>

                {/* Config & Generate Bar */}
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 pt-2 border-t border-[var(--theme-border)]">
                  {activeToolSpec.hasCount && (
                    <div className="sm:col-span-4 space-y-1">
                      <span className="block text-[11px] font-semibold text-[var(--theme-text-muted)]">
                        Items (5–{activeToolSpec.maxCount})
                      </span>
                      <div className="flex items-center gap-1.5">
                        <select
                          aria-label="Preset item count"
                          data-testid="studio-item-preset-select"
                          value={activeToolSpec.countOptions.includes(itemCount) ? itemCount : 'custom'}
                          onChange={(e) => {
                            if (e.target.value !== 'custom') {
                              setItemCount(Number(e.target.value));
                            }
                          }}
                          className="flex-1 min-w-0 px-2 py-2 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-xs font-medium cursor-pointer tabular-nums"
                        >
                          {activeToolSpec.countOptions.map((cnt) => (
                            <option key={cnt} value={cnt}>
                              {cnt} items
                            </option>
                          ))}
                          {!activeToolSpec.countOptions.includes(itemCount) && (
                            <option value="custom">{itemCount} (Custom)</option>
                          )}
                        </select>
                        <input
                          type="number"
                          aria-label="Custom item count"
                          data-testid="studio-item-custom-input"
                          min={5}
                          max={activeToolSpec.maxCount}
                          value={itemCount}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            if (Number.isFinite(val)) {
                              setItemCount(Math.max(5, Math.min(activeToolSpec.maxCount, Math.round(val))));
                            }
                          }}
                          className="w-16 px-2 py-2 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-xs font-mono font-semibold text-center tabular-nums"
                          title={`Enter exact count (5–${activeToolSpec.maxCount})`}
                        />
                      </div>
                    </div>
                  )}

                  <label className={`${activeToolSpec.hasCount ? 'sm:col-span-3' : 'sm:col-span-4'} block space-y-1`}>
                    <span className="text-[11px] font-semibold text-[var(--theme-text-muted)]">Depth</span>
                    <select
                      value={thinkingMode}
                      onChange={(e) => setThinkingMode(e.target.value as AiThinkingMode)}
                      className="w-full px-2.5 py-2 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-xs font-medium cursor-pointer"
                    >
                      <option value="fast">Fast</option>
                      <option value="auto">Balanced</option>
                      <option value="deep">Deep</option>
                    </select>
                  </label>

                  <label className={`${activeToolSpec.hasCount ? 'sm:col-span-5' : 'sm:col-span-8'} block space-y-1`}>
                    <span className="text-[11px] font-semibold text-[var(--theme-text-muted)]">
                      Custom Focus (optional)
                    </span>
                    <input
                      type="text"
                      value={customInstruction}
                      onChange={(e) => setCustomInstruction(e.target.value)}
                      placeholder="e.g. Emphasize statutory exceptions & numerical steps..."
                      className="w-full px-3 py-2 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-xs"
                    />
                  </label>
                </div>

                {genError && (
                  <div
                    role="alert"
                    className="rounded-xl border border-rose-400/60 bg-rose-50/75 dark:bg-rose-950/35 px-3.5 py-2.5 flex items-start gap-2 text-xs text-rose-700 dark:text-rose-300"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{genError}</span>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] text-[var(--theme-text-muted)]">
                    Target: <strong className="text-[var(--theme-text-primary)]">{activeToolSpec.label}</strong>
                    {sources.filter((s) => s.enabled).length > 0
                      ? ` · Grounded on ${sources.filter((s) => s.enabled).length} source(s)`
                      : ''}
                  </span>
                  <button
                    type="button"
                    data-testid="studio-generate-btn"
                    disabled={generating}
                    onClick={() => void handleGenerate()}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                  >
                    <Sparkles className={`w-3.5 h-3.5 ${generating ? 'animate-spin' : ''}`} />
                    {generating ? `Generating ${activeToolSpec.label}...` : `Generate ${activeToolSpec.label}`}
                  </button>
                </div>
              </section>

              {/* Saved Study Artifacts in Resource Library (One-Click Open in Canvas) */}
              <section
                aria-label="Generated study tools in Resource Library"
                className="rounded-2xl border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] p-4 sm:p-5 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display font-bold text-sm">3. Resource Library Study Outputs</h3>
                    <p className="text-[11px] text-[var(--theme-text-muted)]">
                      Every generated tool is saved in Resource Library and opens directly inside Canvas Studies.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveSection('resources')}
                    className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                  >
                    Open Resource Library
                  </button>
                </div>

                {libraryStudyArtifacts.length === 0 ? (
                  <div className="rounded-xl bg-[var(--theme-bg-elevated)]/40 py-8 px-4 text-center text-xs text-[var(--theme-text-muted)]">
                    Generate your first Flashcard deck, Quiz, Mind Map, Slide outline, or Cheat Sheet above.
                  </div>
                ) : (
                  <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
                    {libraryStudyArtifacts.map((item) => {
                      const meta = artifactMeta(item.kind);
                      const Icon = meta.Icon;
                      const sub = item.subjectId ? subjectMap.get(item.subjectId) : undefined;
                      const isFresh =
                        sessionArtifactIds.includes(item.id) ||
                        (item.linkedEntityId ? sessionArtifactIds.includes(item.linkedEntityId) : false);

                      const resolvedTarget = resolveResourceToCanvasTarget(item);

                      return (
                        <LaunchableCard
                          key={item.id}
                          data-testid={`studio-artifact-${item.id}`}
                          payload={{
                            kind: resolvedTarget.kind,
                            entityId: resolvedTarget.entityId,
                            title: resolvedTarget.title,
                            url: resolvedTarget.url,
                            subjectId: item.subjectId,
                            topicId: item.topicId,
                          }}
                          className={`rounded-xl border p-3 flex flex-wrap items-center justify-between gap-2.5 ${
                            isFresh
                              ? 'border-indigo-500/60 bg-indigo-50/40 dark:bg-indigo-950/20'
                              : 'border-[var(--theme-border)] bg-[var(--theme-bg-elevated)]/30'
                          }`}
                        >
                          <div className="flex items-start gap-2.5 min-w-0 flex-1">
                            <Icon className={`w-4 h-4 mt-0.5 shrink-0 ${meta.accent}`} />
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-bold truncate">{item.title}</div>
                              <div className="text-[11px] text-[var(--theme-text-muted)] truncate mt-0.5">
                                {meta.label}
                                {sub ? ` · ${sub.code}` : ' · General'}
                                {isFresh ? ' · Just generated' : ''}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => openArtifactInCanvas(item, 'active')}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold cursor-pointer"
                            >
                              <Layers className="w-3.5 h-3.5" /> Open in Canvas
                            </button>
                            <button
                              type="button"
                              onClick={() => openArtifactInCanvas(item, 'split')}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-[11px] font-semibold hover:border-indigo-400 cursor-pointer"
                              title="Open side-by-side in Canvas Split"
                            >
                              <Columns2 className="w-3.5 h-3.5" /> Split
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const catalog = buildResourceBridgeCatalog({
                                  subjects,
                                  topics,
                                  resources,
                                  notes,
                                  a4Sheets,
                                  flashcards,
                                  mcqs,
                                  canvasWorkspace,
                                });
                                const hit = catalog.find(
                                  (a) => a.resourceId === item.id || a.entityId === (item.linkedEntityId || item.id)
                                );
                                if (hit) addArtifactToActiveQuest(hit);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-[11px] font-semibold hover:border-indigo-400 cursor-pointer"
                              title="Add to active Canvas Study Quest sequence"
                            >
                              <Compass className="w-3.5 h-3.5 text-indigo-500" /> + Quest
                            </button>
                            <button
                              type="button"
                              aria-label={`Delete ${item.title}`}
                              data-testid={`studio-delete-artifact-${item.id}`}
                              onClick={() => {
                                if (item.id.startsWith('legacy-fc-')) {
                                  deleteFlashcardDeck(item.linkedEntityId || item.id.replace('legacy-fc-', ''));
                                } else if (item.id.startsWith('legacy-mcq-')) {
                                  deleteMcqDeck(item.linkedEntityId || item.id.replace('legacy-mcq-', ''));
                                } else {
                                  deleteResource(item.id);
                                }
                              }}
                              className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-[11px] font-semibold text-[var(--theme-text-muted)] hover:text-rose-500 hover:border-rose-400/60 hover:bg-rose-500/10 cursor-pointer"
                              title="Delete generated study output (moves to Recycle Bin)"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </LaunchableCard>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          </div>
        </div>
      )}

      {/* Library & Notes Source Picker Modal */}
      {pickerOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/55 flex items-center justify-center p-4"
          onClick={() => setPickerOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Pick from Resource Library and Smart Notes"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl max-h-[82vh] flex flex-col rounded-2xl border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] shadow-xl overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-[var(--theme-border)] flex items-center justify-between gap-2">
              <h3 className="font-display font-bold text-sm">Attach from Resource Library &amp; Notes</h3>
              <button
                type="button"
                aria-label="Close source picker"
                onClick={() => setPickerOpen(false)}
                className="p-1 rounded-lg text-[var(--theme-text-muted)] hover:bg-[var(--theme-bg-elevated)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 border-b border-[var(--theme-border)]">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[var(--theme-text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  autoFocus
                  value={pickerQuery}
                  onChange={(e) => setPickerQuery(e.target.value)}
                  placeholder="Search PDFs, YouTube links, or Smart Notes..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)]/40 text-xs"
                />
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-1.5">
              {pickerCandidates.length === 0 ? (
                <p className="py-8 text-center text-xs text-[var(--theme-text-muted)]">
                  No matching resources or notes found.
                </p>
              ) : (
                pickerCandidates.map((cand) => {
                  const isAttached = attachedOrigins.has(cand.originKey);
                  return (
                    <div
                      key={cand.originKey}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)]/30"
                    >
                      <div className="flex items-start gap-2 min-w-0 flex-1">
                        {cand.type === 'note' ? (
                          <FilePlus2 className="w-3.5 h-3.5 text-blue-500 mt-0.5 shrink-0" />
                        ) : (
                          <FileText className="w-3.5 h-3.5 text-indigo-500 mt-0.5 shrink-0" />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold truncate">{cand.title}</div>
                          <div className="text-[11px] text-[var(--theme-text-muted)] truncate">{cand.subtitle}</div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          if (isAttached) {
                            const existing = sources.find((s) => s.originId === cand.originKey);
                            if (existing) setSources((prev) => removeStudioSource(prev, existing.id));
                          } else if (cand.type === 'resource') {
                            handleAttachResource(cand.rawRes);
                          } else {
                            handleAttachNote(cand.rawNote.id, cand.rawNote.title, cand.rawNote.plainText);
                          }
                        }}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer shrink-0 ${
                          isAttached
                            ? 'bg-emerald-600 text-white'
                            : 'border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] hover:border-indigo-400'
                        }`}
                      >
                        {isAttached ? <Check className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
                        {isAttached ? 'Attached' : 'Add'}
                      </button>
                    </div>
                  );
                })
              )}
            </div>

            <div className="px-4 py-2.5 border-t border-[var(--theme-border)] flex justify-end">
              <button
                type="button"
                onClick={() => setPickerOpen(false)}
                className="px-4 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
