import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Check,
  FilePlus2,
  KeyRound,
  Layers,
  ListChecks,
  Loader2,
  Send,
  ShieldCheck,
  Sparkles,
  Square,
  X,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import {
  generateFlashcardsViaApi,
  generateMcqsViaApi,
  streamContextualAiChat,
  type AiContextItemPayload,
  type AiThinkingMode,
} from '../../lib/aiClient';
import { extractPlainTextFromHtml, sanitizeNoteHtml } from '../../lib/renderRichText';
import { resolveVideoProgressKey } from '../../lib/canvasHelpers';
import type { CanvasTab } from '../../types/study';

interface ChatTurn {
  id: string;
  role: 'user' | 'model';
  text: string;
  grounded: boolean;
  sources: string[];
  error?: boolean;
}

const QUICK_ACTIONS: Array<{
  id: string;
  label: string;
  prompt: string;
}> = [
  {
    id: 'explain-page',
    label: 'Explain PDF Page',
    prompt:
      'Explain the active PDF/document page or selected study excerpt clearly, highlighting definitions, statutory triggers, and practical exam examples.',
  },
  {
    id: 'summarize',
    label: 'Summarize Material',
    prompt:
      'Summarize the selected study materials into structured key bullets, essential rules, and critical takeaways.',
  },
  {
    id: 'formula',
    label: 'Explain Formula',
    prompt:
      'Break down every variable, unit convention, applicability condition, and common calculation trap for the formulas in the selected material.',
  },
  {
    id: 'flashcards',
    label: 'Generate Flashcards',
    prompt: 'Generate 6 high-yield active-recall flashcards based on the selected workspace material.',
  },
  {
    id: 'mcqs',
    label: 'Generate MCQs',
    prompt: 'Generate 4 exam-style caselet MCQs with explanations from the selected workspace material.',
  },
  {
    id: 'revision-notes',
    label: 'Create Revision Notes',
    prompt:
      'Produce crisp last-day revision notes with clear headings, memory cues, and exception traps.',
  },
  {
    id: 'compare',
    label: 'Compare 2 Docs',
    prompt:
      'Compare and contrast the selected materials, calling out overlaps, differences, discrepancies, and how they reinforce each other.',
  },
  {
    id: 'concepts',
    label: 'Extract Key Concepts',
    prompt:
      'Extract the top core concepts, statutory thresholds, and section/standard references from the selected materials.',
  },
  {
    id: 'checklist',
    label: 'Build Study Checklist',
    prompt:
      'Turn the selected materials into an actionable step-by-step study and practice checklist.',
  },
];

export function CanvasAiAssistantPanel({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const {
    canvasWorkspace,
    notes,
    resources,
    flashcards,
    mcqs,
    topics,
    subjects,
    preferences,
    getNoteA4Pages,
    getActiveYoutubeTime,
    appendHtmlToNote,
    createNote,
    createFlashcardDeck,
    createMcqDeck,
    openInCanvas,
    setGeminiVaultOpen,
    showToast,
  } = useStudy();

  const candidateTabs = useMemo(
    () => canvasWorkspace.tabs.filter((t) => t.kind !== 'launchpad'),
    [canvasWorkspace.tabs]
  );

  const visiblePaneSet = useMemo(
    () => new Set(canvasWorkspace.paneTabIds.filter(Boolean) as string[]),
    [canvasWorkspace.paneTabIds]
  );

  const [selectedTabIds, setSelectedTabIds] = useState<string[]>([]);
  const [thinkingMode, setThinkingMode] = useState<AiThinkingMode>('auto');
  const [promptInput, setPromptInput] = useState('');
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [streaming, setStreaming] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  // Sync default selection to visible panes whenever panel opens
  useEffect(() => {
    if (!open) return;
    setSelectedTabIds((prev) => {
      const validPrev = prev.filter((id) => candidateTabs.some((t) => t.id === id));
      if (validPrev.length > 0) return validPrev;
      const vis = candidateTabs.filter((t) => visiblePaneSet.has(t.id)).map((t) => t.id);
      if (vis.length > 0) return vis;
      return candidateTabs.slice(0, 2).map((t) => t.id);
    });
  }, [open, candidateTabs, visiblePaneSet]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [turns, streaming]);

  const activeNoteTab = useMemo(() => {
    const activeTabId = canvasWorkspace.paneTabIds[canvasWorkspace.activePaneIndex];
    const activeTab = candidateTabs.find((t) => t.id === activeTabId && t.kind === 'note');
    if (activeTab) return activeTab;
    return candidateTabs.find((t) => t.kind === 'note' && visiblePaneSet.has(t.id)) ||
      candidateTabs.find((t) => t.kind === 'note') ||
      null;
  }, [candidateTabs, canvasWorkspace.activePaneIndex, canvasWorkspace.paneTabIds, visiblePaneSet]);

  const buildContextPayload = (tabIds: string[]): { items: AiContextItemPayload[]; labels: string[] } => {
    const items: AiContextItemPayload[] = [];
    const labels: string[] = [];

    for (const id of tabIds) {
      const tab = candidateTabs.find((t) => t.id === id);
      if (!tab) continue;
      const view = canvasWorkspace.tabViewStates?.[tab.id];

      if (tab.kind === 'note') {
        const note = notes.find((n) => n.id === tab.entityId);
        const body = note ? extractPlainTextFromHtml(note.contentHtml || '') : '';
        items.push({
          label: `Note: ${tab.title}`,
          kind: 'note',
          content: body.slice(0, 8000) || '(Empty study note)',
        });
        labels.push(tab.title);
      } else if (tab.kind === 'doc') {
        const res = resources.find((r) => r.id === tab.entityId);
        const page = view?.docPage || 1;
        const pageAnnots = (res?.annotations || [])
          .filter((a) => a.page === page || !a.page)
          .map((a) => `[p.${a.page || 1}] ${a.noteText || a.excerptText || ''}`)
          .filter(Boolean)
          .join('\n');
        const text = res?.extractedText?.trim() || '';
        items.push({
          label: `Doc: ${tab.title} (Page ${page})`,
          kind: 'doc',
          content:
            [
              text ? text.slice(0, 6500) : `Document URL/File: ${res?.url || tab.title}`,
              pageAnnots ? `Page Annotations:\n${pageAnnots}` : '',
            ]
              .filter(Boolean)
              .join('\n\n') || tab.title,
        });
        labels.push(`${tab.title} (p.${page})`);
      } else if (tab.kind === 'a4') {
        const pages = getNoteA4Pages(tab.entityId);
        const curPage = pages[view?.a4PageIdx || 0];
        const strokeCount = curPage?.strokes?.length || 0;
        const textItems = [
          ...(curPage?.strokes || []).map((s) => s.label),
          ...(curPage?.textItems || []).map((t) => (t.header ? `${t.header}: ${t.text}` : t.text)),
        ]
          .filter(Boolean)
          .join(' | ');
        items.push({
          label: `A4 Sheet: ${tab.title} (Page ${(view?.a4PageIdx || 0) + 1}/${pages.length})`,
          kind: 'a4',
          content: `A4 Sheet "${tab.title}" with ${strokeCount} stroke(s) on current page.${
            textItems ? ` Text annotations: ${textItems}` : ''
          }`,
        });
        labels.push(tab.title);
      } else if (tab.kind === 'youtube') {
        const key = resolveVideoProgressKey(tab);
        const curSec = getActiveYoutubeTime(tab.id) || canvasWorkspace.videoProgressMap?.[key] || 0;
        const mm = Math.floor(curSec / 60);
        const ss = String(curSec % 60).padStart(2, '0');
        const bmList = (tab.videoBookmarks || [])
          .map((b) => `${Math.floor(b.seconds / 60)}:${String(b.seconds % 60).padStart(2, '0')} - ${b.label}`)
          .join('\n');
        items.push({
          label: `Lecture: ${tab.title} (${mm}:${ss})`,
          kind: 'youtube',
          content: `YouTube Lecture "${tab.title}" at ${mm}:${ss}.\nURL: ${tab.url || ''}\n${
            bmList ? `Checkpoints:\n${bmList}` : ''
          }`,
        });
        labels.push(`${tab.title} (${mm}:${ss})`);
      } else if (tab.kind === 'flashcard') {
        const deck = flashcards.find((d) => d.id === tab.entityId);
        const preview = (deck?.cards || [])
          .slice(0, 15)
          .map((c, idx) => `${idx + 1}. Q: ${c.question} | A: ${c.answer}`)
          .join('\n');
        items.push({
          label: `Flashcards: ${tab.title}`,
          kind: 'flashcard',
          content: preview || `Flashcard deck "${tab.title}"`,
        });
        labels.push(tab.title);
      } else if (tab.kind === 'mcq') {
        const deck = mcqs.find((d) => d.id === tab.entityId);
        const preview = (deck?.questions || [])
          .slice(0, 8)
          .map((q, idx) => `${idx + 1}. ${q.question} (Ans: ${q.correctAnswer})`)
          .join('\n');
        items.push({
          label: `MCQ Set: ${tab.title}`,
          kind: 'mcq',
          content: preview || `MCQ deck "${tab.title}"`,
        });
        labels.push(tab.title);
      } else {
        items.push({
          label: `${tab.kind.toUpperCase()}: ${tab.title}`,
          kind: tab.kind,
          content: tab.url ? `Reference link: ${tab.url}` : tab.title,
        });
        labels.push(tab.title);
      }
    }

    return { items, labels };
  };

  const resolveScopeMeta = (tabList: CanvasTab[]) => {
    const first = tabList[0];
    const topic = topics.find((t) => t.id === first?.topicId) || topics[0];
    const subject =
      subjects.find((s) => s.id === (first?.subjectId || topic?.subjectId)) || subjects[0];
    return {
      topicName: topic?.chapter || first?.title || 'Study Material',
      topicId: topic?.id || '',
      subjectName: subject ? `${subject.code} ${subject.name}` : 'General',
      subjectId: subject?.id || '',
    };
  };

  const toggleTabSelected = (tabId: string) => {
    setSelectedTabIds((prev) =>
      prev.includes(tabId) ? prev.filter((id) => id !== tabId) : [...prev, tabId]
    );
  };

  const handleStopStream = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setStreaming(false);
  };

  const runPrompt = async (rawPrompt: string, actionId?: string) => {
    const cleanPrompt = rawPrompt.trim();
    if (!cleanPrompt || streaming) return;

    setApiError(null);
    const selectedTabs = candidateTabs.filter((t) => selectedTabIds.includes(t.id));
    const { items: contextItems, labels: sourceLabels } = buildContextPayload(selectedTabIds);
    const hasGroundedMaterial = contextItems.length > 0;
    const scope = resolveScopeMeta(selectedTabs);

    const userTurnId = `u-${Date.now()}`;
    const modelTurnId = `m-${Date.now() + 1}`;
    const historySnapshot = turns
      .filter((t) => !t.error)
      .map((t) => ({ role: t.role, text: t.text }));

    setPromptInput('');

    // Specialized Flashcard generation directly creates a deck & opens in Canvas
    if (actionId === 'flashcards') {
      setTurns((prev) => [
        ...prev,
        { id: userTurnId, role: 'user', text: cleanPrompt, grounded: hasGroundedMaterial, sources: sourceLabels },
        { id: modelTurnId, role: 'model', text: 'Generating flashcards from selected workspace context...', grounded: hasGroundedMaterial, sources: sourceLabels },
      ]);
      setStreaming(true);
      try {
        const contextSnippet = contextItems
          .map((c) => `### ${c.label}\n${c.content.slice(0, 1800)}`)
          .join('\n\n');
        const cards = await generateFlashcardsViaApi({
          topic: scope.topicName,
          subjectName: scope.subjectName,
          count: 6,
          customInstruction: contextSnippet
            ? `Base every flashcard strictly on these workspace materials:\n${contextSnippet}`
            : cleanPrompt,
          targetExam: preferences.targetExam,
          thinkingMode,
        });
        if (cards.length > 0) {
          const deck = createFlashcardDeck({
            title: `${scope.topicName} — AI Cards`,
            subjectId: scope.subjectId,
            topicId: scope.topicId,
            cards,
          });
          openInCanvas({
            kind: 'flashcard',
            entityId: deck.id,
            title: deck.title,
            subjectId: scope.subjectId,
            topicId: scope.topicId,
            targetPane: 'new-pane',
          });
          const summary = cards
            .map((c, idx) => `${idx + 1}. Q: ${c.question}\n   A: ${c.answer}`)
            .join('\n\n');
          setTurns((prev) =>
            prev.map((t) =>
              t.id === modelTurnId
                ? { ...t, text: `Created Flashcard Deck "${deck.title}" (${cards.length} cards) and opened it in Studio:\n\n${summary}` }
                : t
            )
          );
          showToast(`Created deck "${deck.title}"`, 'success');
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Flashcard generation failed';
        setApiError(msg);
        setTurns((prev) =>
          prev.map((t) => (t.id === modelTurnId ? { ...t, text: msg, error: true } : t))
        );
      } finally {
        setStreaming(false);
      }
      return;
    }

    // Specialized MCQ generation directly creates an MCQ set & opens in Canvas
    if (actionId === 'mcqs') {
      setTurns((prev) => [
        ...prev,
        { id: userTurnId, role: 'user', text: cleanPrompt, grounded: hasGroundedMaterial, sources: sourceLabels },
        { id: modelTurnId, role: 'model', text: 'Generating exam MCQs from selected workspace context...', grounded: hasGroundedMaterial, sources: sourceLabels },
      ]);
      setStreaming(true);
      try {
        const contextSnippet = contextItems
          .map((c) => `### ${c.label}\n${c.content.slice(0, 1800)}`)
          .join('\n\n');
        const items = await generateMcqsViaApi({
          topic: scope.topicName,
          subjectName: scope.subjectName,
          count: 4,
          customInstruction: contextSnippet
            ? `Base questions on these workspace materials:\n${contextSnippet}`
            : cleanPrompt,
          targetExam: preferences.targetExam,
          thinkingMode,
        });
        if (items.length > 0) {
          const deck = createMcqDeck({
            title: `${scope.topicName} — AI Quiz`,
            subjectId: scope.subjectId,
            topicId: scope.topicId,
            questions: items,
          });
          openInCanvas({
            kind: 'mcq',
            entityId: deck.id,
            title: deck.title,
            subjectId: scope.subjectId,
            topicId: scope.topicId,
            targetPane: 'new-pane',
          });
          const summary = items
            .map((q, idx) => `${idx + 1}. ${q.question}\n   Answer: ${q.correctAnswer}`)
            .join('\n\n');
          setTurns((prev) =>
            prev.map((t) =>
              t.id === modelTurnId
                ? { ...t, text: `Created MCQ Set "${deck.title}" (${items.length} questions) and opened it in Studio:\n\n${summary}` }
                : t
            )
          );
          showToast(`Created MCQ set "${deck.title}"`, 'success');
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'MCQ generation failed';
        setApiError(msg);
        setTurns((prev) =>
          prev.map((t) => (t.id === modelTurnId ? { ...t, text: msg, error: true } : t))
        );
      } finally {
        setStreaming(false);
      }
      return;
    }

    // Standard contextual SSE stream
    setTurns((prev) => [
      ...prev,
      { id: userTurnId, role: 'user', text: cleanPrompt, grounded: hasGroundedMaterial, sources: sourceLabels },
      { id: modelTurnId, role: 'model', text: '', grounded: hasGroundedMaterial, sources: sourceLabels },
    ]);

    const controller = new AbortController();
    abortRef.current = controller;
    setStreaming(true);

    try {
      const groundingPrefix = hasGroundedMaterial
        ? 'Answer grounded strictly in the provided workspace context items. Clearly distinguish facts cited from those sources vs any general explanation. Cite item labels explicitly.\n\n'
        : 'No workspace materials were selected; clearly label your answer as External AI Guidance.\n\n';
      await streamContextualAiChat({
        history: historySnapshot,
        message: `${groundingPrefix}${cleanPrompt}`,
        contextItems,
        files: [],
        targetExam: preferences.targetExam,
        thinkingMode,
        signal: controller.signal,
        onChunk: (delta) => {
          setTurns((prev) =>
            prev.map((t) => (t.id === modelTurnId ? { ...t, text: t.text + delta } : t))
          );
        },
      });
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        const msg = err instanceof Error ? err.message : 'AI request failed';
        setApiError(msg);
        setTurns((prev) =>
          prev.map((t) =>
            t.id === modelTurnId
              ? { ...t, text: t.text || msg, error: true }
              : t
          )
        );
      }
    } finally {
      abortRef.current = null;
      setStreaming(false);
    }
  };

  const handleInsertIntoNote = (turn: ChatTurn) => {
    const escaped = turn.text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .split('\n\n')
      .map((para) => `<p>${para.replace(/\n/g, '<br />')}</p>`)
      .join('');
    const sourceBadge = turn.sources.length
      ? `<p><strong>Sources:</strong> ${turn.sources.join(', ')}</p>`
      : '';
    const htmlBlock = sanitizeNoteHtml(
      `<div class="callout-block universal-annotation-box" data-callout-title="AI Study Synthesis" data-callout-color="#4f46e5"><div class="callout-header" contenteditable="false">AI Study Synthesis</div><div class="callout-body">${sourceBadge}${escaped}</div></div>`
    );

    if (activeNoteTab) {
      appendHtmlToNote(activeNoteTab.entityId, htmlBlock);
      showToast(`Inserted into "${activeNoteTab.title}"`, 'success');
      return;
    }

    const created = createNote({
      title: 'AI Study Notes',
      contentHtml: htmlBlock,
    });
    openInCanvas({
      kind: 'note',
      entityId: created.id,
      title: created.title,
      targetPane: 'new-pane',
    });
    showToast('Created & opened new Note with AI output', 'success');
  };

  if (!open) return null;

  return (
    <aside
      data-testid="canvas-ai-assistant-panel"
      aria-label="Canvas AI Study Assistant"
      className="w-80 sm:w-96 shrink-0 h-full border-l border-[var(--theme-border)] bg-[var(--theme-bg-surface)] flex flex-col overflow-hidden"
    >
      {/* Header */}
      <div className="px-3 py-2 border-b border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Sparkles className="w-4 h-4 text-indigo-500 shrink-0" />
          <span className="text-xs font-bold text-[var(--theme-text-primary)] truncate">
            Contextual Study AI
          </span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <select
            aria-label="AI Thinking Depth"
            value={thinkingMode}
            onChange={(e) => setThinkingMode(e.target.value as AiThinkingMode)}
            className="px-1.5 py-0.5 rounded border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-[11px] font-medium"
          >
            <option value="fast">Fast</option>
            <option value="auto">Balanced</option>
            <option value="deep">Deep</option>
          </select>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close AI Assistant"
            className="p-1 rounded-md text-[var(--theme-text-muted)] hover:bg-[var(--theme-bg-surface)] cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Open Material Multi-Selector */}
      <div className="px-3 py-2 border-b border-[var(--theme-border)] bg-[var(--theme-bg-surface)] space-y-1.5 shrink-0">
        <div className="flex items-center justify-between text-[11px] font-semibold text-[var(--theme-text-secondary)]">
          <span className="inline-flex items-center gap-1">
            <Layers className="w-3 h-3 text-indigo-500" /> Context Sources ({selectedTabIds.length}/{candidateTabs.length})
          </span>
          {selectedTabIds.length > 0 ? (
            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
              <ShieldCheck className="w-3 h-3" /> Grounded
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-600 dark:text-amber-400">
              <AlertTriangle className="w-3 h-3" /> External Guidance
            </span>
          )}
        </div>
        {candidateTabs.length === 0 ? (
          <p className="text-[11px] text-[var(--theme-text-muted)]">
            Open notes, PDFs, or lectures in Canvas to ground AI responses.
          </p>
        ) : (
          <div className="max-h-24 overflow-y-auto flex flex-wrap gap-1">
            {candidateTabs.map((tab) => {
              const checked = selectedTabIds.includes(tab.id);
              const paneIdx = canvasWorkspace.paneTabIds.findIndex((id) => id === tab.id);
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => toggleTabSelected(tab.id)}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-medium max-w-[168px] cursor-pointer transition-colors ${
                    checked
                      ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300'
                      : 'border-[var(--theme-border)] text-[var(--theme-text-muted)] hover:border-indigo-300'
                  }`}
                >
                  <span
                    className={`w-3 h-3 rounded-sm flex items-center justify-center border shrink-0 ${
                      checked ? 'bg-indigo-600 border-indigo-600 text-white' : 'border-current'
                    }`}
                  >
                    {checked && <Check className="w-2.5 h-2.5" />}
                  </span>
                  {paneIdx >= 0 && (
                    <span className="text-[9px] font-bold opacity-75 shrink-0">P{paneIdx + 1}</span>
                  )}
                  <span className="truncate">{tab.title}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* 9 Specialized Quick Actions */}
      <div className="px-3 py-2 border-b border-[var(--theme-border)] flex items-center gap-1 overflow-x-auto scrollbar-none shrink-0">
        {QUICK_ACTIONS.map((qa) => (
          <button
            key={qa.id}
            type="button"
            disabled={streaming}
            onClick={() => void runPrompt(qa.prompt, qa.id)}
            className="px-2 py-1 rounded-md border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] hover:border-indigo-400 text-[11px] font-medium text-[var(--theme-text-primary)] whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          >
            {qa.id === 'flashcards' && <BookOpen className="w-3 h-3 inline mr-1 text-violet-500" />}
            {qa.id === 'mcqs' && <ListChecks className="w-3 h-3 inline mr-1 text-orange-500" />}
            {qa.label}
          </button>
        ))}
      </div>

      {/* Conversation Feed */}
      <div ref={scrollRef} className="flex-1 min-h-0 overflow-y-auto p-3 space-y-2.5">
        {turns.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--theme-border)] p-4 text-center space-y-1.5">
            <Sparkles className="w-5 h-5 text-indigo-500 mx-auto" />
            <p className="text-xs font-semibold text-[var(--theme-text-primary)]">
              Workspace-Aware Study Assistant
            </p>
            <p className="text-[11px] text-[var(--theme-text-muted)] leading-relaxed">
              Select open panes above, run a quick action, or ask to explain formulas, summarize PDFs, compare materials, or generate recall decks.
            </p>
          </div>
        ) : (
          turns.map((turn) => (
            <div
              key={turn.id}
              className={`rounded-xl p-2.5 text-xs space-y-1.5 ${
                turn.role === 'user'
                  ? 'bg-indigo-600 text-white ml-6'
                  : turn.error
                    ? 'border border-rose-300 bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-200 mr-2'
                    : 'border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-[var(--theme-text-primary)] mr-2'
              }`}
            >
              {turn.role === 'model' && (
                <div className="flex items-center justify-between gap-2 text-[10px]">
                  <span
                    className={`font-semibold inline-flex items-center gap-1 ${
                      turn.grounded ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'
                    }`}
                  >
                    {turn.grounded ? (
                      <>
                        <ShieldCheck className="w-3 h-3" /> Grounded in {turn.sources.length} source(s)
                      </>
                    ) : (
                      <>
                        <AlertTriangle className="w-3 h-3" /> External AI Guidance (verify)
                      </>
                    )}
                  </span>
                </div>
              )}
              <div className="whitespace-pre-wrap leading-relaxed break-words">
                {turn.text || (streaming ? 'Thinking...' : '')}
              </div>
              {turn.sources.length > 0 && turn.role === 'model' && !turn.error && turn.text && (
                <p className="text-[10px] text-[var(--theme-text-muted)] border-t border-[var(--theme-border)] pt-1">
                  Sources: {turn.sources.join(' · ')}
                </p>
              )}
              {turn.role === 'model' && !turn.error && turn.text && !streaming && (
                <div className="pt-1 flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleInsertIntoNote(turn)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] hover:border-indigo-400 text-[10px] font-semibold text-indigo-600 dark:text-indigo-400 cursor-pointer"
                  >
                    <FilePlus2 className="w-3 h-3" />
                    {activeNoteTab ? `Insert to "${activeNoteTab.title}"` : 'Create Note'}
                  </button>
                </div>
              )}
            </div>
          ))
        )}

        {apiError && (
          <div className="rounded-lg border border-amber-400/70 bg-amber-50 dark:bg-amber-950/30 p-2 text-[11px] text-amber-800 dark:text-amber-200 flex items-center justify-between gap-2">
            <span className="truncate">{apiError}</span>
            <button
              type="button"
              onClick={() => setGeminiVaultOpen(true)}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-600 text-white font-semibold shrink-0 cursor-pointer"
            >
              <KeyRound className="w-3 h-3" /> Keys
            </button>
          </div>
        )}
      </div>

      {/* Input Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void runPrompt(promptInput);
        }}
        className="p-2.5 border-t border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] flex items-center gap-1.5 shrink-0"
      >
        <input
          type="text"
          value={promptInput}
          onChange={(e) => setPromptInput(e.target.value)}
          placeholder="Ask about selected panes..."
          className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-xs text-[var(--theme-text-primary)] focus:outline-none focus:border-indigo-500"
        />
        {streaming ? (
          <button
            type="button"
            onClick={handleStopStream}
            aria-label="Stop generation"
            className="p-1.5 rounded-lg bg-rose-600 text-white cursor-pointer shrink-0"
            title="Stop response"
          >
            <Square className="w-3.5 h-3.5" />
          </button>
        ) : (
          <button
            type="submit"
            disabled={!promptInput.trim()}
            aria-label="Send AI prompt"
            className="p-1.5 rounded-lg bg-indigo-600 text-white cursor-pointer shrink-0 disabled:opacity-40"
          >
            {streaming ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
          </button>
        )}
      </form>
    </aside>
  );
}
