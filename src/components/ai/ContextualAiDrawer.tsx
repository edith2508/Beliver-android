import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  FilePlus2,
  Globe,
  KeyRound,
  Layers,
  Link2,
  MessageSquare,
  Paperclip,
  Plus,
  RefreshCw,
  Send,
  Sparkles,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { setNativeWebViewOverlayLock } from '../canvas/webDriveSessionRegistry';
import { useStudy } from '../../context/StudyContext';
import {
  fetchAiServerStatus,
  generateFlashcardsViaApi,
  generateMasterNotesStreamViaApi,
  generateMcqsViaApi,
  streamContextualAiChat,
  type AiAttachmentPayload,
  type AiContextItemPayload,
  type AiThinkingMode,
} from '../../lib/aiClient';
import {
  analyzeMasterNotesSources,
  buildYoutubeContextPayload,
  cleanGeneratedNotesHtml,
  isGeneratedNotesBlank,
} from '../../lib/aiAssistEngine';
import { computeQuestStats } from '../../lib/canvasQuestEngine';
import { deriveOpenCanvasStageState } from '../../lib/openCanvasEngine';
import { processUploadedStudyFile } from '../../lib/pdfExtractor';
import { renderInlineMathString, sanitizeNoteHtml } from '../../lib/renderRichText';
import type { NotesGenType, WorkspaceSection } from '../../types/study';

interface ChatTurn {
  id: string;
  role: 'user' | 'model';
  text: string;
}

const SECTION_LABELS: Record<WorkspaceSection, string> = {
  brief: "Today's Brief",
  syllabus: 'Syllabus Matrix',
  resources: 'Resource Library',
  canvas: 'Canvas Studies',
  notes: 'Smart Notes',
  practice: 'Study Studio',
};

const SECTION_PRESETS: Record<WorkspaceSection, string[]> = {
  brief: [
    'Plan today’s 3 highest-impact study blocks from my pending syllabus',
    'Which overdue or high-weightage topics need immediate focus?',
    'Build a 45-minute rapid revision sprint checklist',
    'Create a high-yield formula & trap sheet for today',
  ],
  syllabus: [
    'Order my pending Category-A topics by exam payoff & dependency',
    'Summarize key statutory/core concepts for my selected topics',
    'Identify revision traps across completed chapters',
    'Create a 7-day execution roadmap from my current syllabus',
  ],
  resources: [
    'Synthesize key takeaways from selected uploaded PDFs/docs',
    'Compare concepts across my attached study resources',
    'Extract exam-likely definitions & thresholds from resources',
    'Turn selected resource into structured bullet notes',
  ],
  canvas: [
    'Synthesize & compare my active Split windows into clean exam-ready notes',
    'Generate tricky exam traps & exceptions across my open Canvas materials',
    'Turn open Canvas materials into a structured comparison table',
    'Create a Mermaid flowchart connecting concepts on my stage',
  ],
  notes: [
    'Condense active note into a 1-page rapid revision sheet',
    'Find missing statutory citations, exceptions, or edge cases',
    'Turn active note into 8 tricky exam questions',
    'Create memory hooks & mnemonics for this chapter',
  ],
  practice: [
    'Generate high-yield recall mnemonics & exam traps from my sources',
    'Create multi-step case scenario questions with distractor analysis',
    'Compare look-alike rules or formulas side-by-side',
    'Outline a 5-slide visual teaching deck for this topic',
  ],
};

function formatSecondsCompact(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (hrs > 0) return `${hrs}:${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function extractTimestampsFromText(text: string): Array<{ label: string; seconds: number }> {
  const regex = /\b(?:(\d{1,2}):)?([0-5]?\d):([0-5]\d)\b/g;
  const seen = new Set<number>();
  const out: Array<{ label: string; seconds: number }> = [];
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    const hrs = match[1] ? Number(match[1]) : 0;
    const mins = Number(match[2]);
    const secs = Number(match[3]);
    const total = hrs * 3600 + mins * 60 + secs;
    if (!seen.has(total) && out.length < 8) {
      seen.add(total);
      out.push({ label: formatSecondsCompact(total), seconds: total });
    }
  }
  return out;
}

const NOTES_GEN_MODES: Array<{ id: NotesGenType; label: string }> = [
  { id: 'comprehensive', label: 'Master Depth' },
  { id: 'summary', label: '1-Page Summary' },
  { id: 'flowchart', label: 'Flowchart' },
  { id: 'comparison', label: 'Comparison Table' },
  { id: 'numerical', label: 'Numerical Lab' },
  { id: 'casestudy', label: 'Case Study' },
  { id: 'pyq', label: 'PYQ & Traps' },
  { id: 'memory', label: 'Memory Hooks' },
];

export function ContextualAiDrawer() {
  const {
    aiDrawerOpen,
    setAiDrawerOpen,
    activeSection,
    notes,
    selectedNoteId,
    resources,
    subjects,
    topics,
    a4Sheets,
    flashcards,
    mcqs,
    canvasWorkspace,
    preferences,
    setGeminiVaultOpen,
    createNote,
    appendHtmlToNote,
    createFlashcardDeck,
    createMcqDeck,
    setActiveSection,
    openInCanvas,
    getActiveYoutubeTime,
    seekYoutubeTimestamp,
    showToast,
  } = useStudy();

  const [drawerTab, setDrawerTab] = useState<'chat' | 'notes-studio'>('chat');
  const [serverStatus, setServerStatus] = useState<{ configured: boolean; model: string }>({
    configured: true,
    model: 'gemini-4-hydrogen',
  });
  const [thinkingMode, setThinkingMode] = useState<AiThinkingMode>('auto');
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [prompt, setPrompt] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [copiedTurnId, setCopiedTurnId] = useState<string | null>(null);
  const [attachedFiles, setAttachedFiles] = useState<
    Array<{ id: string; name: string; mimeType: string; dataBase64: string }>
  >([]);
  const [selectedContextIds, setSelectedContextIds] = useState<string[]>([]);
  const [contextPanelOpen, setContextPanelOpen] = useState(true);
  // Item #15: Opt-in YouTube timestamp toggle — strictly OFF by default so only the real link is sent unless user enables timestamp
  const [includeYoutubeTimestamp, setIncludeYoutubeTimestamp] = useState(false);
  const [wideMode, setWideMode] = useState(false);

  // Master Notes Studio State (/api/gemini/notes-stream)
  const [notesSubId, setNotesSubId] = useState(subjects[0]?.id || '');
  const [notesTopic, setNotesTopic] = useState('');
  const [notesGenType, setNotesGenType] = useState<NotesGenType>('comprehensive');
  const [notesDirectives, setNotesDirectives] = useState('');
  const [notesOutputHtml, setNotesOutputHtml] = useState('');
  const [notesStreaming, setNotesStreaming] = useState(false);
  const [notesStatusNotice, setNotesStatusNotice] = useState<string | null>(null);
  const [notesErrorMsg, setNotesErrorMsg] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const notesAbortRef = useRef<AbortController | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setNativeWebViewOverlayLock('ai-assist-drawer', aiDrawerOpen);
    if (!aiDrawerOpen) {
      abortRef.current?.abort();
      notesAbortRef.current?.abort();
      return;
    }
    fetchAiServerStatus().then(setServerStatus);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAiDrawerOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [aiDrawerOpen, setAiDrawerOpen]);

  useEffect(() => {
    return () => {
      setNativeWebViewOverlayLock('ai-assist-drawer', false);
      abortRef.current?.abort();
      notesAbortRef.current?.abort();
    };
  }, []);

  // Build dynamic student-controllable context options from current workspace
  const availableContextSources = useMemo(() => {
    const items: Array<{ id: string; label: string; kind: string; content: string; url?: string; defaultChecked: boolean }> = [];

    const activeNote = notes.find((n) => n.id === selectedNoteId && !n.trashed);
    if (activeNote) {
      items.push({
        id: `note:${activeNote.id}`,
        label: `Active Note: ${activeNote.title?.trim() || 'Untitled Note'}`,
        kind: 'note',
        content: activeNote.plainText || activeNote.contentHtml,
        defaultChecked: activeSection === 'notes',
      });
      const a4 = a4Sheets.find((s) => s.noteId === activeNote.id);
      if (a4 && a4.pages.some((p) => p.strokes.length > 0)) {
        const strokeCount = a4.pages.reduce((acc, p) => acc + p.strokes.length, 0);
        items.push({
          id: `a4:${activeNote.id}`,
          label: `Linked A4 Sheet (${a4.pages.length} page, ${strokeCount} strokes)`,
          kind: 'a4-sheet',
          content: `Student has an attached ${a4.pages.length}-page handwritten A4 sheet with ${strokeCount} diagram/working-note strokes linked to "${activeNote.title}".`,
          defaultChecked: false,
        });
      }
    }

    if (activeSection === 'canvas') {
      const derived = deriveOpenCanvasStageState(canvasWorkspace);
      const splitIndexByTabId = new Map<string, number>();
      derived.splitTabIds.forEach((id, idx) => splitIndexByTabId.set(id, idx));
      const floatingMap = new Map(
        (canvasWorkspace.floatingWindows || []).map((fw) => [fw.tabId, fw])
      );

      for (const tab of canvasWorkspace.tabs) {
        if (tab.kind === 'launchpad') continue;
        const splitSlot = splitIndexByTabId.get(tab.id);
        const fw = floatingMap.get(tab.id);
        const placementLabel =
          splitSlot !== undefined
            ? derived.mode === 'focus'
              ? 'Focus Pane'
              : `Split ${splitSlot + 1}`
            : fw
              ? fw.minimized
                ? 'Floating (Min)'
                : 'Floating Window'
              : 'Open Tab';

        let tabContent = `${placementLabel} (${tab.kind}): ${tab.title}`;
        if (tab.kind === 'note') {
          const n = notes.find((x) => x.id === tab.entityId && !x.trashed);
          if (n) tabContent = `${n.title}\n${n.plainText || n.contentHtml}`;
        } else if (tab.kind === 'doc') {
          const r = resources.find((x) => x.id === tab.entityId);
          const view = canvasWorkspace.tabViewStates?.[tab.id];
          const annSummary = (r?.annotations || [])
            .slice(0, 12)
            .map((a) => `p.${a.page}: ${a.excerptText || a.noteText || a.kind || 'highlight'}`)
            .join(' | ');
          tabContent = [
            r?.title || tab.title,
            view?.docPage ? `Current PDF Page: ${view.docPage}` : '',
            annSummary ? `Annotations: ${annSummary}` : '',
            r?.extractedText ? r.extractedText.slice(0, 6000) : '',
          ]
            .filter(Boolean)
            .join('\n');
        } else if (tab.kind === 'a4') {
          const a4 = a4Sheets.find((s) => s.noteId === tab.entityId);
          const strokeCount = a4 ? a4.pages.reduce((acc, p) => acc + p.strokes.length, 0) : 0;
          tabContent = `A4 Handwritten Drafting Sheet "${tab.title}" (${a4?.pages.length || 1} pages, ${strokeCount} strokes).`;
        } else if (tab.kind === 'youtube') {
          const currentSec = getActiveYoutubeTime(tab.id);
          const ytPayload = buildYoutubeContextPayload({
            title: tab.title,
            url: tab.url,
            entityId: tab.entityId,
            currentSeconds: currentSec,
            includeTimestamp: includeYoutubeTimestamp,
            bookmarks: tab.videoBookmarks,
          });
          tabContent = ytPayload.content;
        } else if (tab.kind === 'flashcard') {
          const deck = flashcards.find((d) => d.id === tab.entityId);
          if (deck) {
            tabContent = `Flashcard Deck "${deck.title}" (${deck.cards.length} cards):\n${deck.cards
              .slice(0, 10)
              .map((c) => `Q: ${c.question} -> A: ${c.answer}`)
              .join('\n')}`;
          }
        } else if (tab.kind === 'mcq') {
          const deck = mcqs.find((d) => d.id === tab.entityId);
          if (deck) {
            tabContent = `MCQ Deck "${deck.title}" (${deck.questions.length} questions):\n${deck.questions
              .slice(0, 6)
              .map((q) => `Q: ${q.question}`)
              .join('\n')}`;
          }
        } else if (tab.url) {
          tabContent = `${placementLabel} (${tab.kind}) URL: ${tab.url}`;
        }

        const isVisibleOnCanvas =
          splitSlot !== undefined || (fw !== undefined && !fw.minimized);
        const resolvedUrl =
          tab.kind === 'youtube'
            ? buildYoutubeContextPayload({
                title: tab.title,
                url: tab.url,
                entityId: tab.entityId,
                currentSeconds: getActiveYoutubeTime(tab.id),
                includeTimestamp: includeYoutubeTimestamp,
              }).effectiveUrl
            : tab.url;

        items.push({
          id: `canvas:${tab.id}`,
          label: `${placementLabel}: ${tab.title}`,
          kind: `canvas-${tab.kind}`,
          content: tabContent,
          url: resolvedUrl,
          defaultChecked: isVisibleOnCanvas,
        });
      }

      const activeQuest = (canvasWorkspace.customQuests || []).find(
        (q) => q.id === canvasWorkspace.activeQuestId
      );
      if (activeQuest) {
        const stats = computeQuestStats(activeQuest);
        const stepLines = activeQuest.steps
          .map((s, i) => `${i + 1}. [${s.completed ? 'Done' : 'Pending'}] ${s.title}${s.instructions ? ` — ${s.instructions}` : ''}`)
          .join('\n');
        items.push({
          id: `quest:${activeQuest.id}`,
          label: `Active Quest: ${activeQuest.title} (${stats.completedSteps}/${stats.totalSteps})`,
          kind: 'canvas-quest',
          content: `Study Quest "${activeQuest.title}" (${stats.percentComplete}% complete)\n${stepLines}`,
          defaultChecked: true,
        });
      }
    }

    for (const r of resources.slice(0, 6)) {
      if (r.extractedText && !items.some((x) => x.content === r.extractedText)) {
        items.push({
          id: `res:${r.id}`,
          label: `Resource: ${r.title}`,
          kind: r.kind,
          content: r.extractedText,
          defaultChecked: false,
        });
      }
    }

    if (topics.length > 0) {
      const summary = topics
        .slice(0, 25)
        .map((t) => {
          const sub = subjects.find((s) => s.id === t.subjectId);
          return `${sub?.code || ''}: ${t.chapter} [${t.completed ? 'Completed' : 'Pending'}, Priority ${t.weightage}]`;
        })
        .join('\n');
      items.push({
        id: 'syllabus:overview',
        label: 'Syllabus Progress Overview',
        kind: 'syllabus',
        content: summary,
        defaultChecked: activeSection === 'syllabus' || activeSection === 'brief',
      });
    }

    return items;
  }, [
    activeSection,
    a4Sheets,
    canvasWorkspace,
    flashcards,
    getActiveYoutubeTime,
    includeYoutubeTimestamp,
    mcqs,
    notes,
    resources,
    selectedNoteId,
    subjects,
    topics,
  ]);

  const lastSyncedSectionRef = useRef<WorkspaceSection>(activeSection);
  const prevAiOpenRef = useRef<boolean>(aiDrawerOpen);

  useEffect(() => {
    const sectionChanged = lastSyncedSectionRef.current !== activeSection;
    const justOpened = !prevAiOpenRef.current && aiDrawerOpen;
    lastSyncedSectionRef.current = activeSection;
    prevAiOpenRef.current = aiDrawerOpen;
    setSelectedContextIds((prev) => {
      if (sectionChanged || justOpened || prev.length === 0) {
        return availableContextSources.filter((s) => s.defaultChecked).map((s) => s.id);
      }
      const validPrev = prev.filter((id) => availableContextSources.some((s) => s.id === id));
      if (validPrev.length === 0) {
        return availableContextSources.filter((s) => s.defaultChecked).map((s) => s.id);
      }
      return validPrev;
    });
  }, [activeSection, aiDrawerOpen, availableContextSources]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [turns]);

  const activeYoutubeTab = useMemo(() => {
    const derived = deriveOpenCanvasStageState(canvasWorkspace);
    const prioritizedIds = [
      ...derived.splitTabIds,
      ...(canvasWorkspace.floatingWindows || []).filter((fw) => !fw.minimized).map((fw) => fw.tabId),
    ];
    const onStage = prioritizedIds
      .map((pid) => canvasWorkspace.tabs.find((t) => t.id === pid))
      .find((t) => t?.kind === 'youtube');
    return onStage || canvasWorkspace.tabs.find((t) => t.kind === 'youtube') || null;
  }, [canvasWorkspace]);

  const activeYoutubeSeconds = activeYoutubeTab ? getActiveYoutubeTime(activeYoutubeTab.id) : 0;
  const activeYoutubePayload = useMemo(
    () =>
      activeYoutubeTab
        ? buildYoutubeContextPayload({
            title: activeYoutubeTab.title,
            url: activeYoutubeTab.url,
            entityId: activeYoutubeTab.entityId,
            currentSeconds: activeYoutubeSeconds,
            includeTimestamp: includeYoutubeTimestamp,
            bookmarks: activeYoutubeTab.videoBookmarks,
          })
        : null,
    [activeYoutubeTab, activeYoutubeSeconds, includeYoutubeTimestamp]
  );

  const selectedContextSources = useMemo(
    () => availableContextSources.filter((s) => selectedContextIds.includes(s.id)),
    [availableContextSources, selectedContextIds]
  );

  const masterNotesDiagnosis = useMemo(
    () => analyzeMasterNotesSources(selectedContextSources),
    [selectedContextSources]
  );

  const quickPresets = useMemo(() => {
    const base = SECTION_PRESETS[activeSection] || SECTION_PRESETS.canvas;
    if (activeSection === 'canvas' && activeYoutubeTab) {
      return [
        includeYoutubeTimestamp && activeYoutubeSeconds > 0
          ? `Explain the lecture concept around ${formatSecondsCompact(activeYoutubeSeconds)} and connect it to my open Split notes`
          : `Summarize key exam concepts from my open YouTube lecture and connect them to my open Split notes`,
        ...base.slice(0, 3),
      ];
    }
    return base;
  }, [activeSection, activeYoutubeSeconds, activeYoutubeTab, includeYoutubeTimestamp]);

  if (!aiDrawerOpen) return null;

  const toggleContextId = (id: string) => {
    setSelectedContextIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    for (const f of files.slice(0, 4)) {
      const processed = await processUploadedStudyFile(f);
      if (processed.base64Raw) {
        setAttachedFiles((prev) => [
          ...prev,
          {
            id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            name: processed.name,
            mimeType: processed.mimeType,
            dataBase64: processed.base64Raw,
          },
        ]);
      }
    }
    e.target.value = '';
  };

  const handleSend = async (customPrompt?: string) => {
    const messageText = (customPrompt ?? prompt).trim();
    if (!messageText && attachedFiles.length === 0) return;

    const contextPayload: AiContextItemPayload[] = availableContextSources
      .filter((s) => selectedContextIds.includes(s.id))
      .map((s) => ({ label: s.label, kind: s.kind, content: s.content }));

    const filesPayload: AiAttachmentPayload[] = attachedFiles.map((f) => ({
      name: f.name,
      mimeType: f.mimeType,
      dataBase64: f.dataBase64,
    }));

    const userTurn: ChatTurn = { id: `u-${Date.now()}`, role: 'user', text: messageText || 'Analyze attached files' };
    const modelTurnId = `m-${Date.now() + 1}`;

    setTurns((prev) => [...prev, userTurn, { id: modelTurnId, role: 'model', text: '' }]);
    if (!customPrompt) setPrompt('');
    setStreaming(true);

    const ctrl = new AbortController();
    abortRef.current = ctrl;

    try {
      await streamContextualAiChat({
        history: turns.map((t) => ({ role: t.role, text: t.text })),
        message: userTurn.text,
        contextItems: contextPayload,
        files: filesPayload,
        targetExam: preferences.targetExam,
        thinkingMode,
        signal: ctrl.signal,
        onChunk: (delta) => {
          setTurns((prev) =>
            prev.map((t) => (t.id === modelTurnId ? { ...t, text: t.text + delta } : t))
          );
        },
      });
      setAttachedFiles([]);
    } catch (err) {
      if (ctrl.signal.aborted) {
        setTurns((prev) =>
          prev.map((t) =>
            t.id === modelTurnId && !t.text ? { ...t, text: 'Generation stopped.' } : t
          )
        );
      } else {
        const msg = err instanceof Error ? err.message : 'Unable to reach AI service.';
        setTurns((prev) =>
          prev.map((t) => (t.id === modelTurnId ? { ...t, text: `Notice: ${msg}` } : t))
        );
      }
    } finally {
      abortRef.current = null;
      setStreaming(false);
    }
  };

  const handleCopyReply = async (turnId: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedTurnId(turnId);
      window.setTimeout(() => setCopiedTurnId((cur) => (cur === turnId ? null : cur)), 1600);
      showToast('Copied AI response', 'success');
    } catch {
      showToast('Unable to copy response', 'error');
    }
  };

  const runMasterNotesGeneration = async (forceGeneralKnowledgeOnly = false) => {
    const topicClean = notesTopic.trim();
    if (!topicClean) {
      showToast('Enter a chapter or topic name to generate master notes', 'error');
      return;
    }
    const subName = subjects.find((s) => s.id === notesSubId)?.name || preferences.targetExam;
    const diagnosis = forceGeneralKnowledgeOnly
      ? {
          issues: [],
          readableCount: 0,
          unreadableCount: 0,
          shouldFallbackToInternetKnowledge: true,
          summaryNotice:
            'Generating full Master Notes directly from authoritative internet & textbook knowledge.',
        }
      : masterNotesDiagnosis;

    const contextAddon = forceGeneralKnowledgeOnly
      ? ''
      : selectedContextSources
          .map((s) => `${s.label}: ${s.content.slice(0, 1800)}`)
          .join('\n\n');

    const combinedDirectives = [
      notesDirectives.trim(),
      contextAddon ? `Reference Context:\n${contextAddon}` : '',
    ]
      .filter(Boolean)
      .join('\n\n');

    setNotesOutputHtml('');
    setNotesErrorMsg(null);
    setNotesStatusNotice(diagnosis.summaryNotice || null);
    setNotesStreaming(true);

    notesAbortRef.current?.abort();
    const ctrl = new AbortController();
    notesAbortRef.current = ctrl;

    let accumulatedRaw = '';
    try {
      await generateMasterNotesStreamViaApi({
        topic: topicClean,
        subjectName: subName,
        genType: notesGenType,
        extraDirectives: combinedDirectives,
        sourceIssues: diagnosis.issues.map((iss) => `${iss.label}: ${iss.reason}`),
        allowKnowledgeFallback: true,
        targetExam: preferences.targetExam,
        thinkingMode,
        signal: ctrl.signal,
        onReset: () => {
          accumulatedRaw = '';
          setNotesOutputHtml('');
        },
        onChunk: (delta) => {
          accumulatedRaw += delta;
          setNotesOutputHtml(cleanGeneratedNotesHtml(accumulatedRaw));
        },
      });

      if (ctrl.signal.aborted) {
        return;
      }

      // Zero-blank guard on client: if stream still completed with blank/empty output, communicate clearly!
      if (isGeneratedNotesBlank(accumulatedRaw)) {
        setNotesOutputHtml('');
        const issueHint =
          diagnosis.issues.length > 0
            ? `Unreadable source detected (${diagnosis.issues.map((i) => i.label).join(', ')}). `
            : '';
        setNotesErrorMsg(
          `${issueHint}The selected AI model returned blank notes. Click "Retry with Internet Knowledge" below or switch models in AI Keys.`
        );
        showToast('Master Notes returned empty — retry with General Knowledge fallback', 'error');
      }
    } catch (err) {
      const isAbort =
        ctrl.signal.aborted ||
        (err instanceof Error && (err.name === 'AbortError' || /abort|cancelled/i.test(err.message)));
      if (isAbort) {
        setNotesStatusNotice('Master Notes generation stopped.');
      } else {
        const msg = err instanceof Error ? err.message : 'Master Notes generation failed';
        setNotesErrorMsg(msg);
        showToast(msg, 'error');
      }
    } finally {
      if (notesAbortRef.current === ctrl) {
        notesAbortRef.current = null;
      }
      setNotesStreaming(false);
    }
  };

  const handleGenerateMasterNotes = async (e: React.FormEvent) => {
    e.preventDefault();
    await runMasterNotesGeneration(false);
  };

  const handleSaveMasterNotes = (openMode: 'notes' | 'canvas') => {
    if (!notesOutputHtml.trim()) return;
    const created = createNote({
      title: notesTopic.trim() || 'AI Master Study Note',
      subjectId: notesSubId,
      contentHtml: sanitizeNoteHtml(notesOutputHtml),
    });
    if (openMode === 'canvas') {
      openInCanvas({
        kind: 'note',
        entityId: created.id,
        title: created.title,
        subjectId: created.subjectId,
        targetPane: 'active',
      });
    } else {
      setActiveSection('notes');
    }
    showToast(`Saved "${created.title}" to Study Notes`, 'success');
  };

  const handleSaveReplyAsNewNote = (text: string) => {
    const firstLine = text.split('\n')[0].replace(/<[^>]+>|#/g, '').trim().slice(0, 60) || 'AI Study Note';
    const note = createNote({
      title: firstLine,
      contentHtml: sanitizeNoteHtml(`<h2>${firstLine}</h2><p>${text.replace(/\n/g, '<br/>')}</p>`),
    });
    showToast(`Saved "${note.title}" to Notes`, 'success');
    setActiveSection('notes');
  };

  const handleAppendReplyToNote = (htmlOrText: string, alreadyHtml = false) => {
    const target = notes.find((n) => n.id === selectedNoteId && !n.trashed) || notes.find((n) => !n.trashed);
    if (!target) {
      handleSaveReplyAsNewNote(htmlOrText);
      return;
    }
    const block = alreadyHtml
      ? htmlOrText
      : `<div class="callout-block"><strong>AI Study Assist</strong><br/>${htmlOrText.replace(/\n/g, '<br/>')}</div>`;
    appendHtmlToNote(target.id, block);
  };

  const handleQuickFlashcardsFromReply = async (text: string) => {
    try {
      const cards = await generateFlashcardsViaApi({
        topic: text.slice(0, 1200),
        subjectName: preferences.targetExam,
        count: 10,
        targetExam: preferences.targetExam,
        thinkingMode,
      });
      if (cards.length > 0) {
        createFlashcardDeck({
          title: `AI Recall (${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})`,
          subjectId: subjects[0]?.id || '',
          topicId: '',
          cards,
        });
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Flashcard generation error', 'error');
    }
  };

  const handleQuickMcqsFromReply = async (text: string) => {
    try {
      const items = await generateMcqsViaApi({
        topic: text.slice(0, 1200),
        subjectName: preferences.targetExam,
        count: 10,
        targetExam: preferences.targetExam,
        thinkingMode,
      });
      if (items.length > 0) {
        createMcqDeck({
          title: `AI Practice Set (${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})`,
          subjectId: subjects[0]?.id || '',
          topicId: '',
          questions: items,
        });
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'MCQ generation error', 'error');
    }
  };

  return (
    <>
      {/* Item #18: Translucent blurred workspace backdrop — keeps live background content visibly blurred instead of a dark privacy mask */}
      <div
        data-testid="ai-assist-blurred-backdrop"
        aria-hidden="true"
        onClick={() => setAiDrawerOpen(false)}
        className="fixed inset-0 z-[205] bg-slate-900/18 dark:bg-slate-950/28 backdrop-blur-[6px] transition-opacity no-print cursor-pointer"
      />
      <aside
        aria-label="Contextual AI Assist"
        data-testid="contextual-ai-drawer"
        className={`fixed inset-y-0 right-0 z-[206] w-full ${
          wideMode ? 'max-w-[50vw] min-w-[380px]' : 'max-w-md'
        } bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl border-l border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col transition-all`}
      >
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800 shrink-0 bg-gradient-to-r from-indigo-500/10 via-violet-500/10 to-purple-500/10">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-indigo-600 to-purple-600 text-white flex items-center justify-center shadow-xs shrink-0">
            <Sparkles className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="font-display font-bold text-sm text-slate-900 dark:text-white truncate leading-tight">
              Contextual AI Assist
            </h2>
            <div className="flex flex-wrap items-center gap-1 mt-0.5">
              <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold">
                {SECTION_LABELS[activeSection]}
              </span>
              {activeYoutubeTab && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveSection('canvas');
                    seekYoutubeTimestamp({ tabId: activeYoutubeTab.id, seconds: activeYoutubeSeconds });
                  }}
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-100 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 text-[10px] font-bold cursor-pointer hover:opacity-85"
                  title={`Active YouTube Lecture: ${activeYoutubeTab.title}`}
                >
                  <Clock className="w-2.5 h-2.5" />
                  <span>YT @ {formatSecondsCompact(activeYoutubeSeconds)}</span>
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <select
            aria-label="AI Reasoning Depth"
            value={thinkingMode}
            onChange={(e) => setThinkingMode(e.target.value as AiThinkingMode)}
            className="text-xs px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200"
          >
            <option value="fast">Fast</option>
            <option value="auto">Balanced</option>
            <option value="deep">Deep Think</option>
          </select>
          <button
            type="button"
            onClick={() => setWideMode((v) => !v)}
            className={`hidden md:inline-flex px-2 py-1 rounded-md text-xs font-semibold border cursor-pointer ${
              wideMode
                ? 'bg-indigo-600 text-white border-indigo-600'
                : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
            }`}
            title="Toggle 50% Wide View"
          >
            {wideMode ? 'Compact' : 'Wide'}
          </button>
          <button
            type="button"
            aria-label="Close AI Assist"
            onClick={() => setAiDrawerOpen(false)}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Mode Tabs: Chat vs Master Notes Studio */}
      <div className="px-3 py-2 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 grid grid-cols-2 gap-1.5 shrink-0" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={drawerTab === 'chat'}
          onClick={() => setDrawerTab('chat')}
          className={`inline-flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
            drawerTab === 'chat'
              ? 'bg-indigo-600 text-white'
              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
          }`}
        >
          <MessageSquare className="w-3.5 h-3.5" /> Contextual Chat
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={drawerTab === 'notes-studio'}
          onClick={() => setDrawerTab('notes-studio')}
          className={`inline-flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
            drawerTab === 'notes-studio'
              ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white'
              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
          }`}
        >
          <BookOpen className="w-3.5 h-3.5" /> Master Notes Studio
        </button>
      </div>

      {!serverStatus.configured && (
        <div
          data-testid="ai-key-setup-banner"
          className="mx-3 mt-3 p-3 rounded-xl border border-amber-300 dark:border-amber-700/60 bg-amber-50/90 dark:bg-amber-950/35 text-xs text-amber-900 dark:text-amber-200 shrink-0 space-y-2"
        >
          <p className="leading-relaxed">
            Configure your personal Gemini API key in <strong>AI Keys Vault</strong> (runs directly on-device) or set{' '}
            <code className="font-mono">GEMINI_API_KEY</code> on the server. All offline study tools work without it.
          </p>
          <button
            type="button"
            data-testid="ai-open-key-vault-btn"
            onClick={() => setGeminiVaultOpen(true)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold cursor-pointer"
          >
            <KeyRound className="w-3.5 h-3.5" /> Open AI Keys Vault
          </button>
        </div>
      )}

      {/* Student Context Control Bar (Item #16: Explicit Collapse/Expand + Item #15: Real YT Link & Opt-In Timestamp) */}
      <div
        data-testid="ai-context-control-bar"
        data-context-collapsed={contextPanelOpen ? 'false' : 'true'}
        className="border-b border-slate-200 dark:border-slate-800 px-3 py-2 bg-slate-50/70 dark:bg-slate-950/40 shrink-0"
      >
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            data-testid="ai-context-collapse-btn"
            aria-expanded={contextPanelOpen}
            aria-label={contextPanelOpen ? 'Collapse Context Control' : 'Expand Context Control'}
            onClick={() => setContextPanelOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer min-w-0"
          >
            <Layers className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
            <span className="truncate">
              Student Context Control ({selectedContextIds.length}/{availableContextSources.length} active)
            </span>
            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[10px] font-bold text-slate-500 dark:text-slate-300 shrink-0">
              {contextPanelOpen ? (
                <>
                  <ChevronUp className="w-3 h-3" /> Collapse
                </>
              ) : (
                <>
                  <ChevronDown className="w-3 h-3" /> Expand
                </>
              )}
            </span>
          </button>
          {contextPanelOpen && (
            <button
              type="button"
              onClick={() =>
                setSelectedContextIds(
                  selectedContextIds.length === availableContextSources.length
                    ? []
                    : availableContextSources.map((s) => s.id)
                )
              }
              className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer shrink-0"
            >
              {selectedContextIds.length === availableContextSources.length ? 'Clear all' : 'Select all'}
            </button>
          )}
        </div>

        {contextPanelOpen && (
          <div data-testid="ai-context-control-body" className="mt-2 space-y-1.5">
            {/* Item #15: Real YouTube Lecture Link + Opt-in Timestamp Checkbox (DEFAULT OFF) */}
            {activeYoutubeTab && activeYoutubePayload?.canonicalUrl && (
              <div
                data-testid="ai-youtube-link-panel"
                data-youtube-effective-url={activeYoutubePayload.effectiveUrl}
                data-youtube-timestamp-included={includeYoutubeTimestamp ? 'true' : 'false'}
                className="rounded-lg border border-rose-200 dark:border-rose-800/70 bg-rose-50/70 dark:bg-rose-950/30 px-2.5 py-1.5 space-y-1"
              >
                <div className="flex items-center gap-1.5 text-[10px] text-rose-800 dark:text-rose-200 min-w-0">
                  <Link2 className="w-3 h-3 shrink-0 text-rose-600 dark:text-rose-400" />
                  <span className="font-bold shrink-0">YT Link:</span>
                  <span className="font-mono truncate" title={activeYoutubePayload.effectiveUrl}>
                    {activeYoutubePayload.effectiveUrl}
                  </span>
                </div>
                <label className="flex items-center gap-2 text-[11px] font-medium text-slate-700 dark:text-slate-200 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    data-testid="ai-include-yt-timestamp-toggle"
                    checked={includeYoutubeTimestamp}
                    onChange={(e) => setIncludeYoutubeTimestamp(e.target.checked)}
                    className="rounded border-rose-300 text-rose-600 focus:ring-rose-500"
                  />
                  <span>
                    Include current timestamp{' '}
                    <span className="font-mono font-bold text-rose-700 dark:text-rose-300">
                      ({formatSecondsCompact(activeYoutubeSeconds)})
                    </span>{' '}
                    <span className="text-[10px] text-slate-500">(optional · off by default)</span>
                  </span>
                </label>
              </div>
            )}

            <div className="max-h-32 overflow-y-auto space-y-1 pr-1">
              {availableContextSources.length === 0 ? (
                <p className="text-xs text-slate-500">No workspace notes or resources active yet.</p>
              ) : (
                availableContextSources.map((src) => {
                  const checked = selectedContextIds.includes(src.id);
                  return (
                    <label
                      key={src.id}
                      className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 py-0.5 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleContextId(src.id)}
                        className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                      />
                      <span className="truncate">{src.label}</span>
                    </label>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>

      {drawerTab === 'chat' ? (
        <>
          <div className="flex-1 overflow-y-auto p-3 space-y-3">
            {turns.length === 0 && (
              <div className="py-8 px-4 text-center space-y-3">
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                  Unified Study Assistant
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Toggle the exact notes, Canvas tabs, or PDFs you want AI to read above, attach extra files if
                  needed, and ask questions or turn answers directly into Notes, Flashcards, or MCQs.
                </p>
                <div className="flex flex-wrap justify-center gap-1.5 pt-1">
                  {quickPresets.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => handleSend(preset)}
                      className="text-xs px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-indigo-50 dark:hover:bg-indigo-950/30 text-slate-700 dark:text-slate-300 cursor-pointer text-left"
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {turns.map((turn) => {
              const timestamps = turn.role === 'model' ? extractTimestampsFromText(turn.text) : [];
              return (
              <div
                key={turn.id}
                className={`rounded-xl p-3 text-xs leading-relaxed ${
                  turn.role === 'user'
                    ? 'bg-indigo-600 text-white ml-8'
                    : 'bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 mr-4'
                }`}
              >
                {turn.role === 'user' ? (
                  <div className="whitespace-pre-wrap">{turn.text}</div>
                ) : (
                  <>
                    <div
                      className="prose prose-sm dark:prose-invert max-w-none whitespace-pre-wrap"
                      dangerouslySetInnerHTML={{
                        __html: sanitizeNoteHtml(renderInlineMathString(turn.text || (streaming ? 'Thinking...' : ''))),
                      }}
                    />
                    {timestamps.length > 0 && activeYoutubeTab && (
                      <div className="mt-2 flex flex-wrap items-center gap-1">
                        <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 mr-0.5">
                          Jump Video:
                        </span>
                        {timestamps.map((ts) => (
                          <button
                            key={ts.label}
                            type="button"
                            onClick={() => {
                              setActiveSection('canvas');
                              seekYoutubeTimestamp({ tabId: activeYoutubeTab.id, seconds: ts.seconds });
                            }}
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-100 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 text-[10px] font-mono font-bold hover:opacity-85 cursor-pointer"
                          >
                            <Clock className="w-2.5 h-2.5" /> {ts.label}
                          </button>
                        ))}
                      </div>
                    )}
                    {turn.text && !streaming && (
                      <div className="mt-2.5 pt-2 border-t border-slate-200 dark:border-slate-700 flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleCopyReply(turn.id, turn.text)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-medium hover:text-indigo-600 cursor-pointer"
                        >
                          {copiedTurnId === turn.id ? (
                            <><Check className="w-3 h-3 text-emerald-500" /> Copied</>
                          ) : (
                            <><Copy className="w-3 h-3" /> Copy</>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSaveReplyAsNewNote(turn.text)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-medium hover:text-indigo-600 cursor-pointer"
                        >
                          <FilePlus2 className="w-3 h-3" /> New Note
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAppendReplyToNote(turn.text)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-medium hover:text-indigo-600 cursor-pointer"
                        >
                          <Plus className="w-3 h-3" /> Append to Note
                        </button>
                        <button
                          type="button"
                          onClick={() => handleQuickFlashcardsFromReply(turn.text)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-medium hover:text-indigo-600 cursor-pointer"
                        >
                          Make Flashcards
                        </button>
                        <button
                          type="button"
                          onClick={() => handleQuickMcqsFromReply(turn.text)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-medium hover:text-indigo-600 cursor-pointer"
                        >
                          Make MCQs
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
              );
            })}
            <div ref={bottomRef} />
          </div>

          <div className="p-3 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shrink-0 space-y-2">
            {attachedFiles.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {attachedFiles.map((f) => (
                  <span
                    key={f.id}
                    className="inline-flex items-center gap-1 text-[11px] px-2 py-1 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                  >
                    <span className="truncate max-w-[140px]">{f.name}</span>
                    <button
                      type="button"
                      aria-label={`Remove attachment ${f.name}`}
                      onClick={() => setAttachedFiles((prev) => prev.filter((x) => x.id !== f.id))}
                      className="text-slate-400 hover:text-rose-500 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}

            <div className="flex items-end gap-2">
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.md,.csv"
                onChange={handleFileUpload}
                className="hidden"
              />
              <button
                type="button"
                aria-label="Attach PDF or image file"
                onClick={() => fileInputRef.current?.click()}
                className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0 cursor-pointer"
                title="Attach PDF, image, or text document"
              >
                <Paperclip className="w-4 h-4" />
              </button>

              <textarea
                rows={2}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSend();
                  }
                }}
                placeholder="Ask about selected notes, PDFs, or Canvas tabs..."
                className="flex-1 resize-none rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />

              <div className="flex flex-col gap-1 shrink-0">
                {streaming ? (
                  <button
                    type="button"
                    aria-label="Stop AI streaming"
                    onClick={() => abortRef.current?.abort()}
                    className="p-2 rounded-lg bg-rose-600 text-white hover:bg-rose-700 cursor-pointer"
                    title="Stop response"
                  >
                    <Square className="w-4 h-4 fill-current" />
                  </button>
                ) : (
                  <button
                    type="button"
                    aria-label="Send message to AI Assist"
                    onClick={() => void handleSend()}
                    className="p-2 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 cursor-pointer"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  aria-label="Clear chat"
                  disabled={turns.length === 0 || streaming}
                  onClick={() => setTurns([])}
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 disabled:opacity-30 cursor-pointer"
                  title="Clear conversation"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </>
      ) : (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          <form onSubmit={handleGenerateMasterNotes} className="p-3 space-y-2.5 border-b border-slate-200 dark:border-slate-800 shrink-0">
            <div className="grid grid-cols-2 gap-2">
              <select
                aria-label="Master Notes Subject"
                value={notesSubId}
                onChange={(e) => setNotesSubId(e.target.value)}
                className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              >
                {subjects.length === 0 ? (
                  <option value="">General Study</option>
                ) : (
                  subjects.map((s) => (
                    <option key={s.id} value={s.id}>{s.code} — {s.name}</option>
                  ))
                )}
              </select>
              <input
                type="text"
                required
                value={notesTopic}
                onChange={(e) => setNotesTopic(e.target.value)}
                placeholder="Topic (e.g. AS 21 Goodwill)"
                className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1">
              {NOTES_GEN_MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setNotesGenType(m.id)}
                  className={`px-1.5 py-1 rounded text-[10px] font-bold border cursor-pointer truncate ${
                    notesGenType === m.id
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                  title={m.label}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={notesDirectives}
                onChange={(e) => setNotesDirectives(e.target.value)}
                placeholder="Custom focus / statutory citations / depth directives..."
                className="flex-1 px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
              />
              {notesStreaming ? (
                <button
                  type="button"
                  aria-label="Stop Master Notes streaming"
                  onClick={() => notesAbortRef.current?.abort()}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                >
                  <Square className="w-3 h-3 fill-current" /> Stop
                </button>
              ) : (
                <button
                  type="submit"
                  className="px-3 py-1.5 rounded-lg bg-gradient-to-r from-indigo-600 to-violet-600 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                >
                  Generate
                </button>
              )}
            </div>
          </form>

          <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
            {/* Item #17: Clear Source Readability & Auto Internet-Knowledge Fallback Banner */}
            {(masterNotesDiagnosis.issues.length > 0 || notesStatusNotice) && (
              <div
                data-testid="master-notes-diagnostic-banner"
                className={`rounded-xl border p-2.5 text-[11px] space-y-1.5 ${
                  masterNotesDiagnosis.issues.length > 0
                    ? 'border-amber-300 dark:border-amber-700/70 bg-amber-50/90 dark:bg-amber-950/30 text-amber-950 dark:text-amber-100'
                    : 'border-indigo-200 dark:border-indigo-800/70 bg-indigo-50/80 dark:bg-indigo-950/30 text-indigo-900 dark:text-indigo-200'
                }`}
              >
                <div className="flex items-start gap-2 font-bold">
                  {masterNotesDiagnosis.issues.length > 0 ? (
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  ) : (
                    <Globe className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
                  )}
                  <span>
                    {notesStatusNotice || masterNotesDiagnosis.summaryNotice}
                  </span>
                </div>
                {masterNotesDiagnosis.issues.length > 0 && (
                  <ul className="pl-5 list-disc space-y-0.5 text-[10px] opacity-90">
                    {masterNotesDiagnosis.issues.map((iss) => (
                      <li key={iss.sourceId}>
                        <strong>{iss.label}:</strong> {iss.reason}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {/* Item #17: Clear Error / Blank Recovery Card with 1-Click Internet Knowledge Retry */}
            {notesErrorMsg && !notesStreaming && (
              <div
                data-testid="master-notes-error-banner"
                className="rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/35 p-3 text-xs text-rose-900 dark:text-rose-200 space-y-2"
              >
                <div className="flex items-start gap-2 font-semibold">
                  <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                  <span>{notesErrorMsg}</span>
                </div>
                <button
                  type="button"
                  data-testid="master-notes-retry-knowledge-btn"
                  onClick={() => void runMasterNotesGeneration(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-[11px] font-bold hover:bg-indigo-700 cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" /> Retry with Internet Knowledge
                </button>
              </div>
            )}

            {notesOutputHtml ? (
              <div
                data-testid="master-notes-output"
                className="prose prose-sm dark:prose-invert max-w-none note-editor-surface p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40"
                dangerouslySetInnerHTML={{
                  __html: sanitizeNoteHtml(renderInlineMathString(notesOutputHtml)),
                }}
              />
            ) : notesStreaming ? (
              <div className="py-12 flex flex-col items-center justify-center text-center gap-2 text-xs text-indigo-600 dark:text-indigo-400">
                <Sparkles className="w-5 h-5 animate-pulse" />
                <p className="font-semibold">Synthesizing structured Master Notes...</p>
                <p className="text-[11px] text-slate-500 max-w-xs">
                  {masterNotesDiagnosis.shouldFallbackToInternetKnowledge
                    ? 'Auto-supplementing with authoritative internet & exam reference knowledge.'
                    : 'Reading selected study context and building structured notes.'}
                </p>
              </div>
            ) : (
              <div className="h-full flex flex-col items-center justify-center text-center p-6 text-xs text-slate-500 space-y-2">
                <BookOpen className="w-6 h-6 text-indigo-500" />
                <p className="font-semibold text-slate-700 dark:text-slate-200">
                  Master Notes Studio (Merged AI Playground)
                </p>
                <p className="max-w-xs">
                  Choose any of 8 structured modes — Master Depth, 1-Page Summary, Flowchart, Comparison Table,
                  Numerical Lab, Case Study, PYQ &amp; Traps, or Memory Hooks — and stream directly into your Notes or Canvas.
                </p>
              </div>
            )}
          </div>

          {notesOutputHtml && !notesStreaming && (
            <div className="p-3 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => handleSaveMasterNotes('notes')}
                className="flex-1 px-2.5 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-bold cursor-pointer"
              >
                Save as Note
              </button>
              <button
                type="button"
                onClick={() => handleSaveMasterNotes('canvas')}
                className="px-2.5 py-1.5 rounded-lg border border-indigo-300 dark:border-indigo-700 text-indigo-600 dark:text-indigo-300 text-xs font-bold cursor-pointer"
              >
                Open in Canvas
              </button>
              <button
                type="button"
                onClick={() => handleAppendReplyToNote(notesOutputHtml, true)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer"
              >
                Append
              </button>
            </div>
          )}
        </div>
      )}
    </aside>
    </>
  );
}
