import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Edit3,
  FilePlus2,
  ListOrdered,
  RotateCw,
  Shuffle,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { formatLocalDateISO } from '../../lib/scheduler';
import { renderInlineMathString, sanitizeNoteHtml } from '../../lib/renderRichText';
import { getCanvasRunnerMemory, patchCanvasRunnerMemory } from '../../lib/sectionMemory';
import { useScrollMemory } from '../../lib/useScrollMemory';
import type { FlashcardDeck, FlashcardItem, FlashcardRating } from '../../types/study';

interface FlashcardDeckRunnerProps {
  deck: FlashcardDeck;
  compact?: boolean;
  initialIndex?: number;
  onIndexChange?: (idx: number) => void;
}

export function FlashcardDeckRunner({
  deck,
  compact = false,
  initialIndex = 0,
  onIndexChange,
}: FlashcardDeckRunnerProps) {
  const {
    rateFlashcard,
    shuffleFlashcardDeck,
    updateFlashcardItem,
    deleteFlashcardItem,
    updateFlashcardDeck,
    subjects,
    topics,
    notes,
    selectedNoteId,
    appendHtmlToNote,
    showToast,
  } = useStudy();

  const runnerKey = `fc:${deck.id}`;
  const initialRunner = getCanvasRunnerMemory(runnerKey);
  const initialFilter =
    initialRunner.filter === 'due' || initialRunner.filter === 'mastered' || initialRunner.filter === 'all'
      ? initialRunner.filter
      : 'all';
  const initialSavedIdx =
    typeof initialRunner.index === 'number' && initialRunner.index >= 0
      ? initialRunner.index
      : Math.max(0, initialIndex);

  const [filter, setFilter] = useState<'all' | 'due' | 'mastered'>(initialFilter);
  const [index, setIndex] = useState(initialSavedIdx);
  const [flipped, setFlipped] = useState(Boolean(initialRunner.flipped));
  const [indexOpen, setIndexOpen] = useState(false);
  const [editingCard, setEditingCard] = useState<FlashcardItem | null>(null);

  const containerRef = useRef<HTMLDivElement | null>(null);
  useScrollMemory(containerRef, `runner:${runnerKey}`, { restoreKey: deck.id });

  const onIndexChangeRef = useRef(onIndexChange);
  onIndexChangeRef.current = onIndexChange;
  const lastNotifiedIdxRef = useRef<number>(Math.max(0, initialSavedIdx));
  const loadedKeyRef = useRef<string>(runnerKey);

  const todayISO = formatLocalDateISO();

  const activeSubject = useMemo(
    () => subjects.find((s) => s.id === deck.subjectId) || null,
    [subjects, deck.subjectId]
  );

  const visibleCards = useMemo(() => {
    return deck.cards.filter((c) => {
      if (filter === 'due') return !c.nextDueDate || c.nextDueDate <= todayISO;
      if (filter === 'mastered') return c.rating === 'easy' || c.intervalDays >= 7;
      return true;
    });
  }, [deck.cards, filter, todayISO]);

  const safeIdx = Math.min(index, Math.max(0, visibleCards.length - 1));
  const currentCard = visibleCards[safeIdx] || null;
  const dueCount = useMemo(
    () => deck.cards.filter((c) => !c.nextDueDate || c.nextDueDate <= todayISO).length,
    [deck.cards, todayISO]
  );
  const masteredCount = useMemo(
    () => deck.cards.filter((c) => c.rating === 'easy' || c.intervalDays >= 7).length,
    [deck.cards]
  );

  useEffect(() => {
    if (loadedKeyRef.current !== runnerKey) {
      loadedKeyRef.current = runnerKey;
      const saved = getCanvasRunnerMemory(runnerKey);
      const nextFilter =
        saved.filter === 'due' || saved.filter === 'mastered' || saved.filter === 'all'
          ? saved.filter
          : 'all';
      const nextIdx =
        typeof saved.index === 'number' && saved.index >= 0
          ? saved.index
          : Math.max(0, initialIndex);
      setFilter(nextFilter);
      setIndex(nextIdx);
      setFlipped(Boolean(saved.flipped));
      lastNotifiedIdxRef.current = nextIdx;
      setIndexOpen(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runnerKey]);

  useEffect(() => {
    if (loadedKeyRef.current !== runnerKey) return;
    patchCanvasRunnerMemory(runnerKey, {
      filter,
      index: safeIdx,
      flipped,
    });
  }, [runnerKey, filter, safeIdx, flipped]);

  useEffect(() => {
    if (filter === 'all' && safeIdx !== lastNotifiedIdxRef.current) {
      lastNotifiedIdxRef.current = safeIdx;
      onIndexChangeRef.current?.(safeIdx);
    }
  }, [safeIdx, filter]);

  const handleRate = (rating: FlashcardRating) => {
    if (!currentCard) return;
    rateFlashcard(deck.id, currentCard.id, rating);
    setFlipped(false);
    setIndex((i) => (i + 1 < visibleCards.length ? i + 1 : 0));
  };

  useEffect(() => {
    if (compact || editingCard) return;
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
      if (e.code === 'Space' && currentCard) {
        e.preventDefault();
        setFlipped((v) => !v);
      } else if (e.key === 'ArrowRight' && visibleCards.length > 0) {
        setIndex((i) => (i + 1 < visibleCards.length ? i + 1 : 0));
        setFlipped(false);
      } else if (e.key === 'ArrowLeft' && visibleCards.length > 0) {
        setIndex((i) => (i - 1 >= 0 ? i - 1 : visibleCards.length - 1));
        setFlipped(false);
      } else if (currentCard && ['1', '2', '3', '4'].includes(e.key)) {
        const ratings: FlashcardRating[] = ['again', 'hard', 'good', 'easy'];
        handleRate(ratings[Number(e.key) - 1]);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [compact, editingCard, currentCard, visibleCards.length]);

  const handleSaveCardToNote = () => {
    if (!currentCard) return;
    const target =
      notes.find((n) => n.id === selectedNoteId && !n.trashed) || notes.find((n) => !n.trashed);
    if (!target) {
      showToast('Create a note first to save flashcards', 'info');
      return;
    }
    appendHtmlToNote(
      target.id,
      `<div class="callout-block callout-highyield" data-block-accent="amber"><strong>Recall Card (${deck.title}):</strong> ${currentCard.question}<br/><strong>Answer:</strong> ${currentCard.answer}${
        currentCard.examTip ? `<br/><em>Exam Tip: ${currentCard.examTip}</em>` : ''
      }</div>`
    );
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCard) return;
    updateFlashcardItem(deck.id, editingCard.id, {
      question: editingCard.question,
      answer: editingCard.answer,
      keyConceptTag: editingCard.keyConceptTag,
      examTip: editingCard.examTip,
    });
    setEditingCard(null);
    showToast('Flashcard updated', 'success');
  };

  const progressPct =
    visibleCards.length > 0 ? Math.round(((safeIdx + 1) / visibleCards.length) * 100) : 0;

  return (
    <div
      ref={containerRef}
      className={`flex flex-col h-full ${compact ? 'p-2.5 space-y-2' : 'p-4 space-y-3'} overflow-y-auto relative`}
    >
      {/* Subject & Topic Map Header Bar (HTML reference style) */}
      {!compact && (
        <header className="px-3.5 py-2 bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] rounded-xl flex flex-col sm:flex-row gap-2.5 items-center justify-between shrink-0">
          <div className="w-full sm:w-1/2 flex items-center gap-2">
            <label className="text-[9px] font-black text-[var(--theme-text-muted)] uppercase tracking-widest shrink-0">
              Subject Map:
            </label>
            <select
              aria-label="Assign deck subject"
              value={deck.subjectId}
              onChange={(e) => updateFlashcardDeck(deck.id, { subjectId: e.target.value, topicId: '' })}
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
              aria-label="Assign deck topic"
              value={deck.topicId}
              onChange={(e) => updateFlashcardDeck(deck.id, { topicId: e.target.value })}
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

      {/* Queue Filter & Action Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="inline-flex p-0.5 rounded-xl bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)]">
          {(
            [
              { id: 'all', label: `All (${deck.cards.length})` },
              { id: 'due', label: `Due (${dueCount})` },
              { id: 'mastered', label: `Mastered (${masteredCount})` },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => {
                setFilter(f.id);
                setIndex(0);
                setFlipped(false);
              }}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                filter === f.id
                  ? 'bg-[var(--theme-bg-surface)] text-pink-600 dark:text-pink-400 shadow-xs'
                  : 'text-[var(--theme-text-muted)] hover:text-[var(--theme-text-primary)]'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5 flex-wrap shrink-0">
          <button
            type="button"
            disabled={deck.cards.length < 2}
            onClick={() => {
              shuffleFlashcardDeck(deck.id);
              setIndex(0);
              setFlipped(false);
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-xs font-semibold hover:border-pink-400 disabled:opacity-40 cursor-pointer whitespace-nowrap"
          >
            <Shuffle className="w-3.5 h-3.5 text-pink-500" /> Shuffle
          </button>

          {visibleCards.length > 1 && (
            <button
              type="button"
              onClick={() => setIndexOpen((v) => !v)}
              aria-expanded={indexOpen}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs font-semibold cursor-pointer whitespace-nowrap ${
                indexOpen
                  ? 'border-pink-500 bg-pink-50 dark:bg-pink-950/40 text-pink-600 dark:text-pink-300'
                  : 'border-[var(--theme-border)] bg-[var(--theme-bg-surface)] hover:border-pink-400'
              }`}
              title="Quick jump card index"
            >
              <ListOrdered className="w-3.5 h-3.5 text-pink-500" /> Index
            </button>
          )}

          {currentCard && (
            <>
              <button
                type="button"
                onClick={handleSaveCardToNote}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-xs font-semibold hover:border-indigo-400 cursor-pointer whitespace-nowrap"
                title="Save this flashcard to active Note"
              >
                <FilePlus2 className="w-3.5 h-3.5 text-indigo-500" /> Save to Note
              </button>
              {!compact && (
                <>
                  <button
                    type="button"
                    aria-label="Edit current flashcard"
                    onClick={() => setEditingCard({ ...currentCard })}
                    className="p-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] hover:border-indigo-400 cursor-pointer"
                    title="Edit card"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Delete current flashcard"
                    onClick={() => {
                      deleteFlashcardItem(deck.id, currentCard.id);
                      setFlipped(false);
                      showToast('Card deleted', 'info');
                    }}
                    className="p-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                    title="Delete card"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </>
              )}
            </>
          )}
        </div>
      </div>

      {/* Quick Card Index Drawer */}
      {indexOpen && visibleCards.length > 0 && (
        <div className="p-3 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-subtle)] flex flex-wrap gap-1.5 shrink-0">
          {visibleCards.map((card, i) => {
            const active = i === safeIdx;
            const dotCls =
              card.rating === 'easy'
                ? 'bg-emerald-500'
                : card.rating === 'again'
                  ? 'bg-rose-500'
                  : card.rating === 'hard'
                    ? 'bg-amber-500'
                    : card.rating === 'good'
                      ? 'bg-indigo-500'
                      : 'bg-slate-400';
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => {
                  setIndex(i);
                  setFlipped(false);
                  setIndexOpen(false);
                }}
                className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-lg text-[11px] font-mono font-bold border cursor-pointer ${
                  active
                    ? 'bg-pink-600 text-white border-pink-600'
                    : 'bg-[var(--theme-bg-surface)] border-[var(--theme-border)] text-[var(--theme-text-secondary)] hover:border-pink-400'
                }`}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${active ? 'bg-white' : dotCls}`} />
                {i + 1}
              </button>
            );
          })}
        </div>
      )}

      {/* Centered Aspect 4:3 3D Card Stage */}
      {!currentCard ? (
        <div className="flex-1 flex flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--theme-border-strong)] p-8 text-center">
          <p className="text-sm font-medium text-[var(--theme-text-muted)]">
            No cards in this filter queue.
          </p>
          {filter !== 'all' && deck.cards.length > 0 && (
            <button
              type="button"
              onClick={() => setFilter('all')}
              className="mt-3 px-3 py-1.5 rounded-xl bg-pink-600 text-white text-xs font-bold cursor-pointer"
            >
              Show All {deck.cards.length} Cards
            </button>
          )}
        </div>
      ) : (
        <div
          className={`flex-1 flex flex-col items-center ${
            compact ? 'justify-between gap-2 min-h-0' : 'justify-center gap-3.5 min-h-[300px]'
          } max-w-xl mx-auto w-full`}
        >
          {/* Thin Deck Progress Bar */}
          <div className="w-full max-w-lg space-y-1 shrink-0">
            <div className="flex items-center justify-between text-[10px] font-mono font-bold text-[var(--theme-text-muted)] uppercase tracking-wider">
              <span className="truncate max-w-[180px]">
                {activeSubject ? `${activeSubject.code} · ${activeSubject.name}` : 'Active Recall Stage'}
              </span>
              <span className="tabular-nums shrink-0">
                {safeIdx + 1} / {visibleCards.length} ({progressPct}%)
              </span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-[var(--theme-bg-subtle)] overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-pink-500 to-indigo-500 transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>

          {/* 3D Flip Card */}
          <button
            type="button"
            data-testid="flashcard-flip-stage"
            aria-label={flipped ? 'Flip flashcard back to question' : 'Flip flashcard to reveal answer'}
            onClick={() => setFlipped((v) => !v)}
            className={`w-full max-w-lg ${
              compact ? 'flex-1 min-h-[168px]' : 'aspect-[4/3] min-h-[265px]'
            } perspective-1000 cursor-pointer text-left focus:outline-none`}
          >
            <div
              data-testid="flashcard-inner"
              className={`relative w-full h-full transform-style-3d shadow-xl rounded-2xl border-2 border-indigo-200/70 dark:border-indigo-900/60 ${
                flipped ? 'rotate-y-180' : ''
              }`}
            >
              {/* Front Side */}
              <div className={`absolute inset-0 bg-[var(--theme-bg-surface)] rounded-2xl ${compact ? 'p-3.5' : 'p-6'} flex flex-col justify-between backface-hidden`}>
                <div className="flex items-center justify-between gap-2 text-xs shrink-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[9px] font-extrabold tracking-widest px-2 py-0.5 rounded-md bg-pink-100 dark:bg-pink-950/60 text-pink-700 dark:text-pink-300 uppercase">
                      Active Recall
                    </span>
                    {currentCard.keyConceptTag && (
                      <span className="px-2 py-0.5 rounded-md bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-semibold text-[10px]">
                        {currentCard.keyConceptTag}
                      </span>
                    )}
                  </div>
                  <span className="font-mono text-[11px] text-[var(--theme-text-muted)]">
                    Interval: {currentCard.intervalDays}d
                  </span>
                </div>

                <div className={`my-auto ${compact ? 'py-2' : 'py-4'} overflow-y-auto text-center`}>
                  <div
                    className={`${compact ? 'text-sm sm:text-base' : 'text-base sm:text-lg'} font-extrabold text-[var(--theme-text-primary)] leading-snug`}
                    dangerouslySetInnerHTML={{
                      __html: sanitizeNoteHtml(renderInlineMathString(currentCard.question)),
                    }}
                  />
                </div>

                <div className="text-[10px] font-bold text-center text-indigo-600 dark:text-indigo-400 uppercase tracking-wider inline-flex items-center justify-center gap-1.5 select-none shrink-0">
                  <RotateCw className="w-3.5 h-3.5" /> Click or press Space to reveal answer
                </div>
              </div>

              {/* Back Side */}
              <div className={`absolute inset-0 bg-[var(--theme-bg-elevated)] rounded-2xl ${compact ? 'p-3.5' : 'p-6'} flex flex-col justify-between rotate-y-180 backface-hidden`}>
                <div className="flex items-center justify-between gap-2 text-[10px] font-mono shrink-0">
                  <span className="text-emerald-600 dark:text-emerald-400 font-extrabold uppercase tracking-wider">
                    Correct Answer · Due {currentCard.nextDueDate || todayISO}
                  </span>
                  {currentCard.sourceCitation && (
                    <span className="text-[10px] text-[var(--theme-text-muted)] truncate max-w-[160px]">
                      {currentCard.sourceCitation}
                    </span>
                  )}
                </div>

                <div className="my-auto py-2 overflow-y-auto space-y-2">
                  <div
                    className="text-sm sm:text-base font-bold text-[var(--theme-text-primary)] leading-snug text-center"
                    dangerouslySetInnerHTML={{
                      __html: sanitizeNoteHtml(renderInlineMathString(currentCard.answer)),
                    }}
                  />
                  {currentCard.examTip && (
                    <div className="p-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-1.5 text-left">
                      <Sparkles className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-500" />
                      <span>
                        <strong>Exam Tip:</strong> {currentCard.examTip}
                      </span>
                    </div>
                  )}
                </div>

                <div className="text-[10px] font-bold text-center text-[var(--theme-text-muted)] uppercase tracking-wider select-none shrink-0">
                  Rate recall below (Keys 1–4) · Click card to flip back
                </div>
              </div>
            </div>
          </button>

          {/* Bottom Navigation & SM-2 Recall Rating Bar */}
          <div className="w-full max-w-lg flex flex-wrap items-center justify-between gap-2 pt-1">
            <button
              type="button"
              aria-label="Previous flashcard"
              onClick={() => {
                setIndex((i) => (i - 1 >= 0 ? i - 1 : visibleCards.length - 1));
                setFlipped(false);
              }}
              className="p-2.5 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-[var(--theme-text-secondary)] hover:border-pink-400 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-1.5 flex-wrap justify-center">
              {(
                [
                  {
                    id: 'again',
                    label: '1 · Again',
                    cls: 'border-rose-300 dark:border-rose-800 bg-rose-50/80 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300',
                  },
                  {
                    id: 'hard',
                    label: '2 · Hard',
                    cls: 'border-amber-300 dark:border-amber-800 bg-amber-50/80 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300',
                  },
                  {
                    id: 'good',
                    label: '3 · Good',
                    cls: 'border-indigo-300 dark:border-indigo-800 bg-indigo-50/80 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300',
                  },
                  {
                    id: 'easy',
                    label: '4 · Easy',
                    cls: 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/80 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300',
                  },
                ] as const
              ).map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => handleRate(r.id)}
                  className={`px-2.5 py-1.5 rounded-xl border text-xs font-bold cursor-pointer whitespace-nowrap transition-transform hover:scale-[1.03] ${
                    currentCard.rating === r.id
                      ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900 ring-2 ring-pink-400/50'
                      : r.cls
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              aria-label="Next flashcard"
              onClick={() => {
                setIndex((i) => (i + 1 < visibleCards.length ? i + 1 : 0));
                setFlipped(false);
              }}
              className="p-2.5 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-[var(--theme-text-secondary)] hover:border-pink-400 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Edit Card Modal */}
      {editingCard && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEdit}
            className="w-full max-w-lg rounded-2xl bg-[var(--theme-bg-surface)] border border-[var(--theme-border)] p-5 shadow-2xl space-y-3"
          >
            <div className="flex items-center justify-between">
              <h4 className="font-display font-bold text-sm">Edit Flashcard</h4>
              <button
                type="button"
                aria-label="Close edit flashcard modal"
                onClick={() => setEditingCard(null)}
                className="p-1 text-[var(--theme-text-muted)] hover:text-[var(--theme-text-primary)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-[11px] font-semibold mb-1">Question Prompt</label>
              <textarea
                rows={3}
                required
                value={editingCard.question}
                onChange={(e) => setEditingCard({ ...editingCard, question: e.target.value })}
                className="w-full px-3 py-2 text-xs rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-subtle)]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold mb-1">Recall Answer</label>
              <textarea
                rows={3}
                required
                value={editingCard.answer}
                onChange={(e) => setEditingCard({ ...editingCard, answer: e.target.value })}
                className="w-full px-3 py-2 text-xs rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-subtle)]"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="text"
                value={editingCard.keyConceptTag || ''}
                onChange={(e) => setEditingCard({ ...editingCard, keyConceptTag: e.target.value })}
                placeholder="Key Concept Tag (e.g. Sec 12)"
                className="px-3 py-1.5 text-xs rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-subtle)]"
              />
              <input
                type="text"
                value={editingCard.examTip || ''}
                onChange={(e) => setEditingCard({ ...editingCard, examTip: e.target.value })}
                placeholder="Exam Tip / Exception"
                className="px-3 py-1.5 text-xs rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-subtle)]"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingCard(null)}
                className="px-3 py-1.5 rounded-xl border border-[var(--theme-border)] text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-xl bg-pink-600 text-white text-xs font-bold cursor-pointer"
              >
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
