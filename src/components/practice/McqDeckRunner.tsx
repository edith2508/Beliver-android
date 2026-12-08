import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Edit3,
  FilePlus2,
  Filter,
  Grid,
  RotateCcw,
  Timer,
  Trash2,
  X,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { renderInlineMathString, sanitizeNoteHtml } from '../../lib/renderRichText';
import { getCanvasRunnerMemory, patchCanvasRunnerMemory } from '../../lib/sectionMemory';
import type { McqDeck, McqQuestionItem } from '../../types/study';

interface McqDeckRunnerProps {
  deck: McqDeck;
  compact?: boolean;
  initialIndex?: number;
  onIndexChange?: (idx: number) => void;
}

type McqFilter = 'all' | 'correct' | 'incorrect' | 'unattempted' | 'bookmarked';

export function McqDeckRunner({
  deck,
  compact = false,
  initialIndex = 0,
  onIndexChange,
}: McqDeckRunnerProps) {
  const {
    answerMcqQuestion,
    toggleMcqBookmark,
    resetMcqDeckAttempts,
    updateMcqQuestion,
    updateMcqDeck,
    deleteMcqQuestion,
    subjects,
    topics,
    notes,
    selectedNoteId,
    appendHtmlToNote,
    showToast,
  } = useStudy();

  const runnerKey = `mcq:${deck.id}`;
  const initialRunner = getCanvasRunnerMemory(runnerKey);
  const initialMode: 'practice' | 'exam' = initialRunner.mode === 'exam' ? 'exam' : 'practice';
  const initialFilter: McqFilter =
    initialRunner.filter === 'correct' ||
    initialRunner.filter === 'incorrect' ||
    initialRunner.filter === 'unattempted' ||
    initialRunner.filter === 'bookmarked' ||
    initialRunner.filter === 'all'
      ? initialRunner.filter
      : 'all';
  const initialIdx =
    typeof initialRunner.index === 'number' && initialRunner.index >= 0
      ? initialRunner.index
      : Math.max(0, initialIndex);

  const [mode, setMode] = useState<'practice' | 'exam'>(initialMode);
  const [filter, setFilter] = useState<McqFilter>(initialFilter);
  const [currentIndex, setCurrentIndex] = useState(initialIdx);
  const [negativeMarking, setNegativeMarking] = useState(Boolean(initialRunner.negativeMarking));
  const [examSubmitted, setExamSubmitted] = useState(Boolean(initialRunner.examSubmitted));
  const [secondsElapsed, setSecondsElapsed] = useState(
    typeof initialRunner.secondsElapsed === 'number' && initialRunner.secondsElapsed >= 0
      ? initialRunner.secondsElapsed
      : 0
  );
  const [matrixOpen, setMatrixOpen] = useState(false);
  const [editingQuestion, setEditingQuestion] = useState<McqQuestionItem | null>(null);

  const onIndexChangeRef = useRef(onIndexChange);
  onIndexChangeRef.current = onIndexChange;
  const lastNotifiedIdxRef = useRef<number>(Math.max(0, initialIdx));
  const loadedKeyRef = useRef<string>(runnerKey);

  useEffect(() => {
    if (loadedKeyRef.current !== runnerKey) {
      loadedKeyRef.current = runnerKey;
      const saved = getCanvasRunnerMemory(runnerKey);
      const nextMode: 'practice' | 'exam' = saved.mode === 'exam' ? 'exam' : 'practice';
      const nextFilter: McqFilter =
        saved.filter === 'correct' ||
        saved.filter === 'incorrect' ||
        saved.filter === 'unattempted' ||
        saved.filter === 'bookmarked' ||
        saved.filter === 'all'
          ? saved.filter
          : 'all';
      const nextIdx =
        typeof saved.index === 'number' && saved.index >= 0
          ? saved.index
          : Math.max(0, initialIndex);
      setMode(nextMode);
      setFilter(nextFilter);
      setCurrentIndex(nextIdx);
      lastNotifiedIdxRef.current = nextIdx;
      setNegativeMarking(Boolean(saved.negativeMarking));
      setExamSubmitted(Boolean(saved.examSubmitted));
      setSecondsElapsed(typeof saved.secondsElapsed === 'number' ? saved.secondsElapsed : 0);
      setMatrixOpen(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runnerKey]);

  useEffect(() => {
    if (loadedKeyRef.current !== runnerKey) return;
    patchCanvasRunnerMemory(runnerKey, {
      mode,
      filter,
      index: currentIndex,
      negativeMarking,
      examSubmitted,
      secondsElapsed,
    });
  }, [runnerKey, mode, filter, currentIndex, negativeMarking, examSubmitted, secondsElapsed]);

  useEffect(() => {
    if (mode !== 'exam' || examSubmitted) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      setSecondsElapsed((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [mode, examSubmitted]);

  const stats = useMemo(() => {
    let attempted = 0;
    let correct = 0;
    let wrong = 0;
    let bookmarked = 0;
    for (const q of deck.questions) {
      if (q.bookmarked) bookmarked += 1;
      if (q.selectedOption) {
        attempted += 1;
        if (q.selectedOption === q.correctAnswer) correct += 1;
        else wrong += 1;
      }
    }
    const unattempted = deck.questions.length - attempted;
    const accuracy = attempted > 0 ? Math.round((correct / attempted) * 100) : 0;
    const netScore = negativeMarking ? Number((correct - wrong * 0.25).toFixed(2)) : correct;
    return { attempted, correct, wrong, unattempted, bookmarked, accuracy, netScore };
  }, [deck.questions, negativeMarking]);

  const visibleQuestions = useMemo(() => {
    return deck.questions
      .map((q, originalIdx) => ({ q, originalIdx }))
      .filter(({ q }) => {
        if (filter === 'correct') return Boolean(q.selectedOption && q.selectedOption === q.correctAnswer);
        if (filter === 'incorrect') return Boolean(q.selectedOption && q.selectedOption !== q.correctAnswer);
        if (filter === 'unattempted') return !q.selectedOption;
        if (filter === 'bookmarked') return q.bookmarked;
        return true;
      });
  }, [deck.questions, filter]);

  const safeIdx = Math.min(currentIndex, Math.max(0, visibleQuestions.length - 1));
  const currentEntry = visibleQuestions[safeIdx] || null;
  const currentQ = currentEntry?.q || null;
  const globalIdx = currentEntry?.originalIdx ?? 0;

  useEffect(() => {
    if (filter === 'all' && safeIdx !== lastNotifiedIdxRef.current) {
      lastNotifiedIdxRef.current = safeIdx;
      onIndexChangeRef.current?.(safeIdx);
    }
  }, [safeIdx, filter]);

  const toggleStatusFilter = (target: McqFilter) => {
    setFilter((prev) => (prev === target ? 'all' : target));
    setCurrentIndex(0);
  };

  useEffect(() => {
    if (compact || matrixOpen || editingQuestion) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        (e.target as HTMLElement)?.isContentEditable
      ) {
        return;
      }
      if (e.key === 'ArrowRight' && visibleQuestions.length > 0) {
        setCurrentIndex((i) => (i + 1 < visibleQuestions.length ? i + 1 : 0));
      } else if (e.key === 'ArrowLeft' && visibleQuestions.length > 0) {
        setCurrentIndex((i) => (i - 1 >= 0 ? i - 1 : visibleQuestions.length - 1));
      } else if (e.key.toLowerCase() === 'm') {
        setMatrixOpen((v) => !v);
      } else if (currentQ && e.key.toLowerCase() === 'b') {
        toggleMcqBookmark(deck.id, currentQ.id);
      } else if (currentQ) {
        const lower = e.key.toLowerCase();
        let optIdx = -1;
        if (['1', '2', '3', '4'].includes(lower)) optIdx = Number(lower) - 1;
        else if (['a', 'b', 'c', 'd'].includes(lower)) optIdx = lower.charCodeAt(0) - 97;
        if (optIdx >= 0 && optIdx < currentQ.options.length) {
          answerMcqQuestion(deck.id, currentQ.id, currentQ.options[optIdx]);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    compact,
    matrixOpen,
    editingQuestion,
    visibleQuestions.length,
    currentQ,
    deck.id,
    answerMcqQuestion,
    toggleMcqBookmark,
  ]);

  const handleSaveExplanationToNote = (qQuestion: string, explanation: string) => {
    const target =
      notes.find((n) => n.id === selectedNoteId && !n.trashed) || notes.find((n) => !n.trashed);
    if (!target) {
      showToast('Create a note first to save explanations', 'info');
      return;
    }
    appendHtmlToNote(
      target.id,
      `<div class="callout-block callout-cite" data-block-accent="purple"><strong>MCQ Solution:</strong> ${qQuestion}<br/>${explanation}</div>`
    );
  };

  const jumpToQuestionIndex = (targetOriginalIdx: number) => {
    setFilter('all');
    setCurrentIndex(targetOriginalIdx);
    setMatrixOpen(false);
  };

  const mins = String(Math.floor(secondsElapsed / 60)).padStart(2, '0');
  const secs = String(secondsElapsed % 60).padStart(2, '0');

  const revealFeedback = currentQ
    ? (mode === 'practice' && Boolean(currentQ.selectedOption)) ||
      (mode === 'exam' && examSubmitted)
    : false;

  const attemptStatusBadge = (() => {
    if (!currentQ || !currentQ.selectedOption) {
      return {
        label: 'Unattempted',
        cls: 'bg-[var(--theme-bg-subtle)] text-[var(--theme-text-muted)] border-[var(--theme-border)]',
      };
    }
    if (mode === 'exam' && !examSubmitted) {
      return {
        label: 'Marked',
        cls: 'bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800',
      };
    }
    if (currentQ.selectedOption === currentQ.correctAnswer) {
      return {
        label: 'Correct',
        cls: 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
      };
    }
    return {
      label: 'Wrong',
      cls: 'bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800',
    };
  })();

  return (
    <div className="flex flex-col h-full p-4 space-y-3 overflow-hidden">
      {/* Subject & Topic Map Header Bar */}
      {!compact && (
        <header className="px-3.5 py-2 bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] rounded-xl flex flex-col sm:flex-row gap-2.5 items-center justify-between shrink-0">
          <div className="w-full sm:w-1/2 flex items-center gap-2">
            <label className="text-[9px] font-black text-[var(--theme-text-muted)] uppercase tracking-widest shrink-0">
              Subject Map:
            </label>
            <select
              aria-label="Assign MCQ bank subject"
              value={deck.subjectId}
              onChange={(e) => updateMcqDeck(deck.id, { subjectId: e.target.value, topicId: '' })}
              className="w-full bg-[var(--theme-bg-surface)] border border-[var(--theme-border)] text-[11px] font-extrabold rounded-lg px-2 py-1 outline-none text-[var(--theme-text-primary)]"
            >
              <option value="">General (Unlinked)</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code} - {s.name}
                </option>
              ))}
            </select>
          </div>
          <div className="w-full sm:w-1/2 flex items-center gap-2">
            <label className="text-[9px] font-black text-[var(--theme-text-muted)] uppercase tracking-widest shrink-0">
              Topic Map:
            </label>
            <select
              aria-label="Assign MCQ bank topic"
              value={deck.topicId}
              onChange={(e) => updateMcqDeck(deck.id, { topicId: e.target.value })}
              className="w-full bg-[var(--theme-bg-surface)] border border-[var(--theme-border)] text-[11px] font-bold rounded-lg px-2 py-1 outline-none text-[var(--theme-text-primary)]"
            >
              <option value="">Any Topic...</option>
              {topics
                .filter((t) => !deck.subjectId || t.subjectId === deck.subjectId)
                .map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.chapter}
                  </option>
                ))}
            </select>
          </div>
        </header>
      )}

      {/* Mode, Telemetry & Interactive Score Metrics Bar */}
      <div className="space-y-2 shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex p-0.5 rounded-lg bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)]">
            <button
              type="button"
              onClick={() => {
                setMode('practice');
                setExamSubmitted(false);
              }}
              className={`px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                mode === 'practice'
                  ? 'bg-[var(--theme-bg-surface)] text-amber-600 dark:text-amber-400 shadow-xs'
                  : 'text-[var(--theme-text-muted)]'
              }`}
            >
              Practice
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('exam');
                setExamSubmitted(false);
                setSecondsElapsed(0);
              }}
              className={`px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                mode === 'exam'
                  ? 'bg-[var(--theme-bg-surface)] text-amber-600 dark:text-amber-400 shadow-xs'
                  : 'text-[var(--theme-text-muted)]'
              }`}
            >
              Timed Exam
            </button>
          </div>

          <div className="flex items-center gap-2 flex-wrap shrink-0">
            <label className="inline-flex items-center gap-1 text-[11px] font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={negativeMarking}
                onChange={(e) => setNegativeMarking(e.target.checked)}
              />
              <span>-0.25</span>
            </label>
            <span className="inline-flex items-center gap-1 text-xs font-mono tabular-nums text-[var(--theme-text-muted)]">
              <Timer className="w-3.5 h-3.5" />
              {mins}:{secs}
            </span>
            <span className="text-xs font-mono tabular-nums font-bold text-indigo-600 dark:text-indigo-400">
              {stats.netScore}/{deck.questions.length} ({stats.accuracy}%)
            </span>

            {mode === 'exam' && (
              <button
                type="button"
                disabled={examSubmitted}
                onClick={() => setExamSubmitted(true)}
                className="px-2.5 py-1 rounded-lg bg-amber-600 text-white text-xs font-bold disabled:opacity-40 cursor-pointer whitespace-nowrap"
              >
                {examSubmitted ? 'Graded' : 'Submit & Reveal'}
              </button>
            )}

            <button
              type="button"
              aria-label="Reset MCQ attempts"
              onClick={() => {
                resetMcqDeckAttempts(deck.id);
                setExamSubmitted(false);
                setSecondsElapsed(0);
                setFilter('all');
                setCurrentIndex(0);
              }}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-[11px] font-bold cursor-pointer"
              title="Reset attempts"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Reset</span>
            </button>

            <button
              type="button"
              onClick={() => setMatrixOpen(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-xs font-semibold hover:border-amber-400 cursor-pointer whitespace-nowrap"
              title="Open 5-Column Question Matrix (Key M)"
            >
              <Grid className="w-3.5 h-3.5 text-amber-500" /> Matrix
            </button>
          </div>
        </div>

        {/* Clickable Score Metric Cards (HTML reference style) */}
        <div
          id="mcqScoreDeckBar"
          className="grid grid-cols-5 gap-1.5 bg-[var(--theme-bg-subtle)] p-1.5 rounded-xl border border-[var(--theme-border)]"
        >
          {(
            [
              {
                id: 'all',
                label: 'All',
                count: deck.questions.length,
                activeCls:
                  'bg-[var(--theme-bg-surface)] border-slate-500 ring-1 ring-slate-400 text-[var(--theme-text-primary)]',
                textCls: 'text-[var(--theme-text-primary)]',
              },
              {
                id: 'correct',
                label: 'Correct',
                count: stats.correct,
                activeCls:
                  'bg-emerald-500/15 border-emerald-500 ring-1 ring-emerald-400 text-emerald-600 dark:text-emerald-400',
                textCls: 'text-emerald-600 dark:text-emerald-400',
              },
              {
                id: 'incorrect',
                label: 'Incorrect',
                count: stats.wrong,
                activeCls:
                  'bg-rose-500/15 border-rose-500 ring-1 ring-rose-400 text-rose-600 dark:text-rose-400',
                textCls: 'text-rose-600 dark:text-rose-400',
              },
              {
                id: 'unattempted',
                label: 'Todo',
                count: stats.unattempted,
                activeCls:
                  'bg-indigo-500/15 border-indigo-500 ring-1 ring-indigo-400 text-indigo-600 dark:text-indigo-400',
                textCls: 'text-[var(--theme-text-secondary)]',
              },
              {
                id: 'bookmarked',
                label: 'Saved',
                count: stats.bookmarked,
                activeCls:
                  'bg-amber-500/15 border-amber-500 ring-1 ring-amber-400 text-amber-600 dark:text-amber-400',
                textCls: 'text-amber-600 dark:text-amber-400',
              },
            ] as const
          ).map((metric) => {
            const active = filter === metric.id;
            return (
              <button
                key={metric.id}
                type="button"
                onClick={() => toggleStatusFilter(metric.id)}
                className={`p-1.5 rounded-lg border text-center cursor-pointer transition-all ${
                  active
                    ? metric.activeCls
                    : 'bg-[var(--theme-bg-surface)] border-[var(--theme-border)] hover:border-amber-400/60'
                }`}
              >
                <span className={`block text-[8px] font-black uppercase tracking-wider ${metric.textCls}`}>
                  {metric.label}
                </span>
                <span className={`text-sm font-extrabold tabular-nums ${metric.textCls}`}>
                  {metric.count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Single-Question-at-a-Time Viewport */}
      {!currentQ ? (
        <div className="flex-1 flex flex-col items-center justify-center text-center space-y-3 rounded-2xl border border-dashed border-[var(--theme-border-strong)] p-8">
          <span className="w-11 h-11 rounded-2xl bg-[var(--theme-bg-subtle)] text-[var(--theme-text-muted)] flex items-center justify-center">
            <Filter className="w-5 h-5" />
          </span>
          <p className="text-xs font-bold text-[var(--theme-text-muted)]">
            No questions match the &ldquo;{filter}&rdquo; filter.
          </p>
          {filter !== 'all' && deck.questions.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setFilter('all');
                setCurrentIndex(0);
              }}
              className="px-3.5 py-1.5 rounded-xl bg-amber-600 text-white text-xs font-bold cursor-pointer"
            >
              Clear Filter
            </button>
          )}
        </div>
      ) : (
        <div className="flex-1 flex flex-col justify-between min-h-0 gap-3">
          {/* Active Single Question Card */}
          <div
            data-testid="mcq-single-card"
            id={`mcq-q-${currentQ.id}`}
            className="flex-1 overflow-y-auto rounded-2xl border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] p-5 space-y-4 shadow-xs"
          >
            {/* Card Status Header */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--theme-border)] pb-2.5">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[10px] font-black text-amber-600 dark:text-amber-400 uppercase tracking-wider">
                  Scenario {globalIdx + 1} of {deck.questions.length}
                </span>
                {filter !== 'all' && (
                  <span className="text-[9px] font-bold px-2 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-300 uppercase">
                    Filter: {filter} ({safeIdx + 1}/{visibleQuestions.length})
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${attemptStatusBadge.cls}`}
                >
                  {attemptStatusBadge.label}
                </span>
                <button
                  type="button"
                  aria-label={currentQ.bookmarked ? 'Remove bookmark' : 'Bookmark question'}
                  onClick={() => toggleMcqBookmark(deck.id, currentQ.id)}
                  className={`p-1 rounded-lg border border-transparent hover:border-[var(--theme-border)] cursor-pointer ${
                    currentQ.bookmarked ? 'text-amber-500' : 'text-[var(--theme-text-muted)]'
                  }`}
                  title="Bookmark (Key B)"
                >
                  <Bookmark className="w-4 h-4" />
                </button>
                {!compact && (
                  <>
                    <button
                      type="button"
                      aria-label={`Edit question ${globalIdx + 1}`}
                      onClick={() => setEditingQuestion({ ...currentQ, options: [...currentQ.options] })}
                      className="p-1 rounded-lg text-[var(--theme-text-muted)] hover:text-indigo-500 cursor-pointer"
                      title="Edit question"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete question ${globalIdx + 1}`}
                      onClick={() => deleteMcqQuestion(deck.id, currentQ.id)}
                      className="p-1 rounded-lg text-[var(--theme-text-muted)] hover:text-rose-500 cursor-pointer"
                      title="Delete question"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Case Study Scenario Box */}
            {currentQ.caseScenario && (
              <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs text-[var(--theme-text-primary)] leading-relaxed">
                <span className="font-extrabold text-amber-700 dark:text-amber-300 block mb-1">
                  Case Study Scenario:
                </span>
                {currentQ.caseScenario}
              </div>
            )}

            {/* Question Stem */}
            <div
              className="text-sm sm:text-base font-extrabold text-[var(--theme-text-primary)] leading-relaxed"
              dangerouslySetInnerHTML={{
                __html: sanitizeNoteHtml(renderInlineMathString(currentQ.question)),
              }}
            />

            {/* Options Stack with Circular Letter Badges */}
            <div className="space-y-2.5">
              {currentQ.options.map((opt, oIdx) => {
                const isSelected = currentQ.selectedOption === opt;
                const isCorrect = opt === currentQ.correctAnswer;
                const letter = String.fromCharCode(65 + oIdx);

                let optClass =
                  'bg-[var(--theme-bg-subtle)] border-[var(--theme-border)] hover:border-amber-400/70 text-[var(--theme-text-primary)]';
                let badgeClass =
                  'border border-[var(--theme-border-strong)] text-[var(--theme-text-muted)]';
                let badgeContent: React.ReactNode = letter;

                if (revealFeedback) {
                  if (isSelected && isCorrect) {
                    optClass =
                      'bg-emerald-500/15 border-emerald-500 text-emerald-800 dark:text-emerald-200 font-bold ring-1 ring-emerald-500';
                    badgeClass = 'bg-emerald-500 border-emerald-500 text-white';
                    badgeContent = <Check className="w-3 h-3" />;
                  } else if (isSelected && !isCorrect) {
                    optClass =
                      'bg-rose-500/15 border-rose-500 text-rose-800 dark:text-rose-200 font-bold ring-1 ring-rose-500';
                    badgeClass = 'bg-rose-500 border-rose-500 text-white';
                    badgeContent = <X className="w-3 h-3" />;
                  } else if (!isSelected && isCorrect) {
                    optClass =
                      'bg-emerald-500/10 border-emerald-500 text-emerald-700 dark:text-emerald-300 font-semibold';
                    badgeClass = 'border border-emerald-500 text-emerald-500';
                    badgeContent = <Check className="w-3 h-3" />;
                  }
                } else if (isSelected) {
                  optClass =
                    'bg-indigo-500/15 border-indigo-500 text-indigo-800 dark:text-indigo-200 font-bold ring-1 ring-indigo-500';
                  badgeClass = 'bg-indigo-600 border-indigo-600 text-white';
                }

                return (
                  <button
                    key={`${currentQ.id}-${oIdx}-${opt}`}
                    type="button"
                    data-testid={`mcq-option-${oIdx}`}
                    aria-pressed={isSelected}
                    onClick={() => answerMcqQuestion(deck.id, currentQ.id, opt)}
                    className={`w-full flex items-center gap-3 p-3 rounded-xl border text-left text-xs sm:text-sm transition-all cursor-pointer ${optClass}`}
                  >
                    <span
                      className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-extrabold shrink-0 ${badgeClass}`}
                    >
                      {badgeContent}
                    </span>
                    <span className="flex-1 leading-snug">{opt}</span>
                  </button>
                );
              })}
            </div>

            {/* Revealed Solution & Save to Note */}
            {revealFeedback && (
              <div
                data-testid="mcq-explanation-panel"
                className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-extrabold text-xs text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>Correct Answer: {currentQ.correctAnswer}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleSaveExplanationToNote(currentQ.question, currentQ.explanation)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-emerald-500/30 bg-[var(--theme-bg-surface)] text-[11px] font-semibold hover:text-indigo-600 cursor-pointer shrink-0"
                  >
                    <FilePlus2 className="w-3 h-3" /> Save to Note
                  </button>
                </div>
                <div
                  className="text-xs text-[var(--theme-text-secondary)] leading-relaxed"
                  dangerouslySetInnerHTML={{
                    __html: sanitizeNoteHtml(renderInlineMathString(currentQ.explanation)),
                  }}
                />
              </div>
            )}
          </div>

          {/* Fixed Bottom Navigation Footer (Previous / Counter / Next) */}
          <div className="flex items-center justify-between gap-3 pt-1 shrink-0">
            <button
              type="button"
              aria-label="Previous question"
              disabled={visibleQuestions.length <= 1}
              onClick={() =>
                setCurrentIndex((i) => (i - 1 >= 0 ? i - 1 : visibleQuestions.length - 1))
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-xs font-bold text-[var(--theme-text-secondary)] hover:border-amber-400 disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" /> Previous
            </button>

            <div className="text-center">
              <span className="text-xs font-mono font-bold tabular-nums text-[var(--theme-text-muted)]">
                {safeIdx + 1} / {visibleQuestions.length}
                {filter !== 'all' ? ` (Q#${globalIdx + 1})` : ''}
              </span>
              {!compact && (
                <span className="hidden sm:inline text-[10px] text-[var(--theme-text-muted)] ml-2">
                  · Keys A–D answer · ←/→ move · M matrix
                </span>
              )}
            </div>

            <button
              type="button"
              aria-label="Next question"
              disabled={visibleQuestions.length <= 1}
              onClick={() =>
                setCurrentIndex((i) => (i + 1 < visibleQuestions.length ? i + 1 : 0))
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-xs font-bold text-[var(--theme-text-secondary)] hover:border-amber-400 disabled:opacity-40 cursor-pointer"
            >
              Next <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* 5-Column Question Navigation Matrix Modal */}
      {matrixOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-[var(--theme-bg-surface)] border border-[var(--theme-border)] p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="font-display font-bold text-sm">Question Navigation Matrix</h4>
                <p className="text-[11px] text-[var(--theme-text-muted)]">
                  Jump directly to any scenario
                </p>
              </div>
              <button
                type="button"
                aria-label="Close Matrix"
                onClick={() => setMatrixOpen(false)}
                className="p-1 text-[var(--theme-text-muted)] hover:text-[var(--theme-text-primary)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-5 gap-2 max-h-72 overflow-y-auto p-1">
              {deck.questions.map((q, idx) => {
                const answered = Boolean(q.selectedOption);
                const revealed = mode === 'practice' ? answered : examSubmitted && answered;
                const isRight = q.selectedOption === q.correctAnswer;
                const isCurrent = idx === globalIdx && filter === 'all';
                let cls =
                  'border-[var(--theme-border)] text-[var(--theme-text-secondary)] bg-[var(--theme-bg-subtle)]';
                if (revealed) {
                  cls = isRight
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-rose-600 text-white border-rose-600';
                } else if (answered) {
                  cls = 'bg-indigo-600 text-white border-indigo-600';
                }

                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => jumpToQuestionIndex(idx)}
                    className={`relative py-2 rounded-xl border text-xs font-mono font-bold cursor-pointer ${cls} ${
                      isCurrent ? 'ring-2 ring-amber-400' : ''
                    }`}
                  >
                    {idx + 1}
                    {q.bookmarked && (
                      <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-amber-400 border border-white" />
                    )}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-3 text-[10px] text-[var(--theme-text-muted)] pt-2 border-t border-[var(--theme-border)]">
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded bg-emerald-600" /> Correct
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded bg-rose-600" /> Wrong
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded bg-indigo-600" /> Attempted
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-400" /> Bookmarked
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Edit Question Modal */}
      {editingQuestion && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const cleanOpts = editingQuestion.options.map((o) => o.trim() || 'Option');
              const validCorrect = cleanOpts.includes(editingQuestion.correctAnswer)
                ? editingQuestion.correctAnswer
                : cleanOpts[0];
              updateMcqQuestion(deck.id, editingQuestion.id, {
                caseScenario: editingQuestion.caseScenario?.trim() || '',
                question: editingQuestion.question.trim(),
                options: cleanOpts,
                correctAnswer: validCorrect,
                explanation: editingQuestion.explanation.trim(),
              });
              setEditingQuestion(null);
              showToast('Question updated', 'success');
            }}
            className="w-full max-w-lg rounded-2xl bg-[var(--theme-bg-surface)] border border-[var(--theme-border)] p-5 shadow-2xl space-y-3 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h4 className="font-display font-bold text-sm">Edit MCQ Question</h4>
              <button
                type="button"
                aria-label="Close edit MCQ modal"
                onClick={() => setEditingQuestion(null)}
                className="p-1 text-[var(--theme-text-muted)] hover:text-[var(--theme-text-primary)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-[11px] font-semibold mb-1">Case Scenario (Optional)</label>
              <textarea
                rows={2}
                value={editingQuestion.caseScenario || ''}
                onChange={(e) =>
                  setEditingQuestion({ ...editingQuestion, caseScenario: e.target.value })
                }
                className="w-full px-3 py-1.5 text-xs rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-subtle)]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold mb-1">Question Prompt</label>
              <textarea
                rows={2}
                required
                value={editingQuestion.question}
                onChange={(e) =>
                  setEditingQuestion({ ...editingQuestion, question: e.target.value })
                }
                className="w-full px-3 py-1.5 text-xs rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-subtle)]"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {editingQuestion.options.map((opt, idx) => (
                <input
                  key={idx}
                  type="text"
                  required
                  value={opt}
                  onChange={(e) => {
                    const nextOpts = [...editingQuestion.options];
                    const wasCorrect = editingQuestion.correctAnswer === opt;
                    nextOpts[idx] = e.target.value;
                    setEditingQuestion({
                      ...editingQuestion,
                      options: nextOpts,
                      correctAnswer: wasCorrect ? e.target.value : editingQuestion.correctAnswer,
                    });
                  }}
                  placeholder={`Option ${String.fromCharCode(65 + idx)}`}
                  className="px-3 py-1.5 text-xs rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-subtle)]"
                />
              ))}
            </div>
            <div>
              <label className="block text-[11px] font-semibold mb-1">Correct Answer</label>
              <select
                value={editingQuestion.correctAnswer}
                onChange={(e) =>
                  setEditingQuestion({ ...editingQuestion, correctAnswer: e.target.value })
                }
                className="w-full px-3 py-1.5 text-xs rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-subtle)] font-semibold"
              >
                {editingQuestion.options.map((opt, idx) => (
                  <option key={idx} value={opt}>
                    {String.fromCharCode(65 + idx)}: {opt}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold mb-1">Explanation</label>
              <textarea
                rows={2}
                value={editingQuestion.explanation}
                onChange={(e) =>
                  setEditingQuestion({ ...editingQuestion, explanation: e.target.value })
                }
                className="w-full px-3 py-1.5 text-xs rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-subtle)]"
              />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setEditingQuestion(null)}
                className="px-3 py-1.5 rounded-xl border border-[var(--theme-border)] text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-xl bg-amber-600 text-white text-xs font-bold cursor-pointer"
              >
                Save Question
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
