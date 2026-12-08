import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Edit3,
  Eye,
  EyeOff,
  FilePlus2,
  Focus,
  GitBranch,
  HelpCircle,
  Lightbulb,
  Maximize2,
  Minimize2,
  Plus,
  Presentation,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  XCircle,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { getCanvasRunnerMemory, patchCanvasRunnerMemory } from '../../lib/sectionMemory';
import { useScrollMemory } from '../../lib/useScrollMemory';
import {
  formatCheatSheetToNoteHtml,
  scoreQuizPayload,
  updateQuizAnswerInPayload,
} from '../../lib/studyStudioEngine';
import type {
  StudyCheatSheetArtifact,
  StudyMindMapArtifact,
  StudyMindMapNode,
  StudyQuizArtifact,
  StudyResource,
  StudySlidesArtifact,
} from '../../types/study';

function useCompanionNoteAppender() {
  const { notes, selectedNoteId, canvasWorkspace, appendHtmlToNote, createNote, setSelectedNoteId, showToast } =
    useStudy();

  return (title: string, htmlBlock: string) => {
    const activeTab = canvasWorkspace.tabs.find(
      (t) => t.id === canvasWorkspace.paneTabIds[canvasWorkspace.activePaneIndex] && t.kind === 'note'
    );
    const anyNoteTab = canvasWorkspace.tabs.find((t) => t.kind === 'note');
    const targetNote =
      (activeTab && notes.find((n) => n.id === activeTab.entityId && !n.trashed)) ||
      (anyNoteTab && notes.find((n) => n.id === anyNoteTab.entityId && !n.trashed)) ||
      notes.find((n) => n.id === selectedNoteId && !n.trashed) ||
      notes.find((n) => !n.trashed);

    if (targetNote) {
      appendHtmlToNote(targetNote.id, htmlBlock);
      showToast(`Inserted "${title}" into "${targetNote.title || 'Note'}"`, 'success');
      return;
    }

    const created = createNote({ title, contentHtml: htmlBlock });
    setSelectedNoteId(created.id);
    showToast(`Created note "${created.title}"`, 'success');
  };
}

function EmptyArtifactState({ label }: { label: string }) {
  return (
    <div className="h-full flex flex-col items-center justify-center p-6 text-center gap-2 text-[var(--theme-text-muted)]">
      <Sparkles className="w-6 h-6 text-indigo-500 opacity-80" />
      <p className="text-xs font-semibold text-[var(--theme-text-primary)]">{label} unavailable</p>
      <p className="text-[11px] max-w-xs">
        This item does not have generated content attached yet. Generate a fresh one from Study Studio.
      </p>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 1. Interactive Quiz Pane                                                   */
/* -------------------------------------------------------------------------- */

export function CanvasQuizPane({ resource }: { resource?: StudyResource }) {
  const { updateStudyToolResourcePayload, showToast } = useStudy();
  const insertIntoCompanionNote = useCompanionNoteAppender();
  const listScrollRef = useRef<HTMLDivElement | null>(null);
  useScrollMemory(listScrollRef, `tool-quiz:${resource?.id || 'default'}`, {
    restoreKey: resource?.id || '',
  });

  const [confidenceMap, setConfidenceMap] = useState<Record<string, 'sure' | 'guess'>>({});
  const [revealedHints, setRevealedHints] = useState<Record<string, boolean>>({});
  const [activeJumpId, setActiveJumpId] = useState<string>('');

  const payload =
    resource?.toolPayload?.toolType === 'quiz' ? (resource.toolPayload as StudyQuizArtifact) : null;

  if (!resource || !payload || payload.questions.length === 0) {
    return <EmptyArtifactState label="Interactive Quiz" />;
  }

  const score = scoreQuizPayload(payload);

  const isQuestionCorrect = (q: StudyQuizArtifact['questions'][number]): boolean => {
    const userVal = (q.userAnswer || '').trim();
    if (!userVal) return false;
    const isShort = q.questionType === 'short';
    return isShort
      ? userVal.toLowerCase() === q.correctAnswer.trim().toLowerCase() ||
          (q.correctAnswer.trim().length >= 4 &&
            userVal.toLowerCase().includes(q.correctAnswer.trim().toLowerCase()))
      : userVal.toLowerCase() === q.correctAnswer.trim().toLowerCase();
  };

  const wrongCount = payload.submitted
    ? payload.questions.filter((q) => !isQuestionCorrect(q)).length
    : 0;

  const handleSelectAnswer = (qId: string, answer: string) => {
    if (payload.submitted) return;
    const next = updateQuizAnswerInPayload(payload, qId, answer);
    updateStudyToolResourcePayload(resource.id, next);
  };

  const handleSubmit = () => {
    updateStudyToolResourcePayload(resource.id, { ...payload, submitted: true });
    showToast(`Quiz graded: ${score.correct}/${score.total} (${score.pct}%)`, 'success');
  };

  const handleRetry = () => {
    setConfidenceMap({});
    setRevealedHints({});
    updateStudyToolResourcePayload(resource.id, {
      ...payload,
      submitted: false,
      questions: payload.questions.map((q) => ({ ...q, userAnswer: undefined })),
    });
  };

  const handleRetryWrongOnly = () => {
    setRevealedHints({});
    updateStudyToolResourcePayload(resource.id, {
      ...payload,
      submitted: false,
      questions: payload.questions.map((q) =>
        isQuestionCorrect(q) ? q : { ...q, userAnswer: undefined }
      ),
    });
    showToast(`Reset ${wrongCount} missed question(s) for targeted retry`, 'info');
  };

  const handleJumpToQuestion = (qId: string) => {
    setActiveJumpId(qId);
    document.getElementById(`quiz-q-${resource.id}-${qId}`)?.scrollIntoView({
      behavior: 'smooth',
      block: 'center',
    });
  };

  const handleExportToNote = () => {
    const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const html = `<h2>${esc(payload.title)} (Quiz Review)</h2><ol>${payload.questions
      .map(
        (q) =>
          `<li><strong>${esc(q.prompt)}</strong><br/>Answer: <em>${esc(q.correctAnswer)}</em><br/>${esc(q.explanation)}</li>`
      )
      .join('')}</ol>`;
    insertIntoCompanionNote(payload.title, html);
  };

  return (
    <div className="h-full flex flex-col min-h-0 bg-[var(--theme-bg-surface)] text-[var(--theme-text-primary)]">
      {/* Header */}
      <div className="px-4 py-2.5 border-b border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <HelpCircle className="w-4 h-4 text-indigo-500 shrink-0" />
            <h3 className="font-display font-bold text-sm truncate">{payload.title}</h3>
          </div>
          <p className="text-[11px] text-[var(--theme-text-muted)] tabular-nums mt-0.5">
            {score.answered} / {score.total} answered
            {payload.submitted ? ` · Score ${score.correct}/${score.total} (${score.pct}%)` : ''}
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
          <button
            type="button"
            onClick={handleExportToNote}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-[11px] font-semibold hover:border-indigo-400 cursor-pointer"
          >
            <FilePlus2 className="w-3.5 h-3.5 text-indigo-500" /> Note
          </button>
          {payload.submitted ? (
            <>
              {wrongCount > 0 && (
                <button
                  type="button"
                  data-testid="quiz-retry-wrong-btn"
                  onClick={handleRetryWrongOnly}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-amber-400 bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[11px] font-semibold cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Retry Wrong ({wrongCount})
                </button>
              )}
              <button
                type="button"
                onClick={handleRetry}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Retry All
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={handleSubmit}
              disabled={score.answered === 0}
              className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-[11px] font-semibold cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5" /> Submit Quiz
            </button>
          )}
        </div>
      </div>

      {/* Question Number Jump Pills Strip */}
      <div className="px-4 py-1.5 border-b border-[var(--theme-border)] bg-[var(--theme-bg-surface)] flex items-center gap-1 overflow-x-auto scrollbar-none shrink-0">
        <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--theme-text-muted)] mr-1 shrink-0">
          Jump:
        </span>
        {payload.questions.map((q, idx) => {
          const answered = Boolean((q.userAnswer || '').trim());
          const correct = payload.submitted ? isQuestionCorrect(q) : false;
          const conf = confidenceMap[q.id];
          let pillCls =
            'border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-[var(--theme-text-muted)]';
          if (payload.submitted) {
            pillCls = correct
              ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
              : 'border-rose-500/60 bg-rose-500/15 text-rose-700 dark:text-rose-300';
          } else if (answered) {
            pillCls =
              conf === 'guess'
                ? 'border-amber-400 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                : 'border-indigo-500 bg-indigo-500/15 text-indigo-700 dark:text-indigo-300';
          }
          return (
            <button
              key={`jump-${q.id}`}
              type="button"
              onClick={() => handleJumpToQuestion(q.id)}
              className={`px-2 py-0.5 rounded-md border text-[11px] font-mono font-bold tabular-nums cursor-pointer shrink-0 ${pillCls} ${
                activeJumpId === q.id ? 'ring-2 ring-indigo-500' : ''
              }`}
              title={`Jump to Q${idx + 1}${conf ? ` (${conf})` : ''}`}
            >
              {idx + 1}
              {conf === 'guess' && !payload.submitted ? '?' : ''}
            </button>
          );
        })}
      </div>

      {/* Progress Strip */}
      <div className="h-1 w-full bg-[var(--theme-bg-elevated)] shrink-0">
        <div
          className="h-full bg-indigo-600 transition-all duration-200"
          style={{ width: `${Math.round((score.answered / Math.max(1, score.total)) * 100)}%` }}
        />
      </div>

      {/* Questions List */}
      <div ref={listScrollRef} className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
        {payload.submitted && (
          <div className="rounded-xl border border-indigo-400/40 bg-indigo-50/70 dark:bg-indigo-950/30 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-bold text-indigo-700 dark:text-indigo-300">
                Quiz Completed · {score.pct}% Accuracy
              </div>
              <div className="text-[11px] text-[var(--theme-text-secondary)]">
                {score.correct} correct out of {score.total} questions
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              {wrongCount > 0 && (
                <button
                  type="button"
                  onClick={handleRetryWrongOnly}
                  className="px-2.5 py-1 rounded-lg border border-amber-400 bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[11px] font-semibold cursor-pointer"
                >
                  Drill {wrongCount} Wrong
                </button>
              )}
              <button
                type="button"
                onClick={handleRetry}
                className="px-2.5 py-1 rounded-lg border border-indigo-300 dark:border-indigo-700 bg-[var(--theme-bg-surface)] text-[11px] font-semibold cursor-pointer"
              >
                Retake All
              </button>
            </div>
          </div>
        )}

        {payload.questions.map((q, idx) => {
          const userVal = (q.userAnswer || '').trim();
          const isCorrect = payload.submitted && isQuestionCorrect(q);
          const conf = confidenceMap[q.id];
          const hintOpen = Boolean(revealedHints[q.id]);

          return (
            <div
              key={q.id}
              id={`quiz-q-${resource.id}-${q.id}`}
              className="rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)]/40 p-3.5 space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="text-xs font-bold leading-snug">
                  <span className="text-indigo-500 mr-1.5 tabular-nums">Q{idx + 1}.</span>
                  {q.prompt}
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {!payload.submitted && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          setConfidenceMap((prev) => ({
                            ...prev,
                            [q.id]: prev[q.id] === 'sure' ? 'guess' : 'sure',
                          }))
                        }
                        className={`px-1.5 py-0.5 rounded border text-[10px] font-bold cursor-pointer ${
                          conf === 'sure'
                            ? 'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : conf === 'guess'
                              ? 'border-amber-500 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                              : 'border-[var(--theme-border)] text-[var(--theme-text-muted)]'
                        }`}
                        title="Toggle Sure vs Guess confidence tag"
                      >
                        {conf === 'sure' ? 'Sure' : conf === 'guess' ? 'Guess' : 'Confidence'}
                      </button>
                      {q.explanation && (
                        <button
                          type="button"
                          onClick={() =>
                            setRevealedHints((prev) => ({ ...prev, [q.id]: !prev[q.id] }))
                          }
                          className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border text-[10px] font-semibold cursor-pointer ${
                            hintOpen
                              ? 'border-indigo-500 bg-indigo-500/15 text-indigo-600 dark:text-indigo-300'
                              : 'border-[var(--theme-border)] text-[var(--theme-text-muted)]'
                          }`}
                          title="Show concept explanation hint"
                        >
                          <Lightbulb className="w-2.5 h-2.5" /> Hint
                        </button>
                      )}
                    </>
                  )}
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-[var(--theme-text-muted)]">
                    {q.questionType === 'true-false' ? 'T/F' : q.questionType === 'short' ? 'Recall' : 'MCQ'}
                  </span>
                </div>
              </div>

              {hintOpen && !payload.submitted && q.explanation && (
                <div className="p-2 rounded-lg border border-indigo-300/60 dark:border-indigo-700/60 bg-indigo-50/70 dark:bg-indigo-950/30 text-[11px] text-[var(--theme-text-secondary)]">
                  <strong className="text-indigo-600 dark:text-indigo-300">Concept Hint:</strong> {q.explanation}
                </div>
              )}

              {q.options && q.options.length > 0 && q.questionType !== 'short' ? (
                <div className="grid grid-cols-1 gap-1.5">
                  {q.options.map((opt, optIdx) => {
                    const selected = userVal === opt;
                    const optIsCorrect = opt.trim().toLowerCase() === q.correctAnswer.trim().toLowerCase();
                    let cls =
                      'border-[var(--theme-border)] bg-[var(--theme-bg-surface)] hover:border-indigo-400';
                    if (payload.submitted) {
                      if (optIsCorrect) {
                        cls = 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-200';
                      } else if (selected && !optIsCorrect) {
                        cls = 'border-rose-500 bg-rose-50/70 dark:bg-rose-950/30 text-rose-800 dark:text-rose-200';
                      }
                    } else if (selected) {
                      cls = 'border-indigo-600 bg-indigo-50/70 dark:bg-indigo-950/30';
                    }

                    return (
                      <button
                        key={`${q.id}-opt-${optIdx}`}
                        type="button"
                        disabled={payload.submitted}
                        onClick={() => handleSelectAnswer(q.id, opt)}
                        className={`w-full text-left px-3 py-2 rounded-lg border text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer disabled:cursor-default ${cls}`}
                      >
                        <span className="min-w-0">{opt}</span>
                        {payload.submitted && optIsCorrect && (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        )}
                        {payload.submitted && selected && !optIsCorrect && (
                          <XCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <input
                  type="text"
                  value={q.userAnswer || ''}
                  disabled={payload.submitted}
                  onChange={(e) => handleSelectAnswer(q.id, e.target.value)}
                  placeholder="Type your recall answer..."
                  className="w-full px-3 py-2 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-xs"
                />
              )}

              {payload.submitted && (
                <div className="pt-1.5 border-t border-[var(--theme-border)] text-[11px] space-y-1">
                  <div className="flex items-center gap-1.5 font-semibold">
                    {isCorrect ? (
                      <span className="text-emerald-600 dark:text-emerald-400">Correct</span>
                    ) : (
                      <span className="text-rose-600 dark:text-rose-400">
                        Expected: {q.correctAnswer}
                      </span>
                    )}
                    {conf && (
                      <span className="text-[10px] font-mono text-[var(--theme-text-muted)]">
                        · marked {conf}
                      </span>
                    )}
                  </div>
                  <p className="text-[var(--theme-text-secondary)] leading-relaxed">{q.explanation}</p>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 2. Interactive Mind Map Pane                                               */
/* -------------------------------------------------------------------------- */
/* 2. Interactive Spatial Mind Map Pane (SVG Bezier + Balanced / Tree Layout) */
/* -------------------------------------------------------------------------- */

type MindMapLayoutMode = 'balanced' | 'tree';

const BRANCH_PALETTE = [
  '#6366f1', // indigo
  '#10b981', // emerald
  '#f59e0b', // amber
  '#ec4899', // pink
  '#0ea5e9', // sky
  '#8b5cf6', // violet
  '#14b8a6', // teal
  '#f43f5e', // rose
];

interface PositionedMindNode {
  node: StudyMindMapNode;
  depth: number;
  side: -1 | 0 | 1;
  x: number; // left edge px
  y: number; // top edge px
  w: number;
  h: number;
  color: string;
  descendantCount: number;
  breadcrumb: string[];
}

interface PositionedMindEdge {
  id: string;
  d: string;
  color: string;
}

function countDescendants(node: StudyMindMapNode): number {
  let total = 0;
  for (const c of node.children || []) {
    total += 1 + countDescendants(c);
  }
  return total;
}

function measureNodeBox(node: StudyMindMapNode, depth: number): { w: number; h: number } {
  const w = depth === 0 ? 220 : depth === 1 ? 196 : 182;
  const labelLines = Math.max(1, Math.ceil((node.label || '').length / (depth === 0 ? 22 : 20)));
  const hasSummary = Boolean(node.summary && depth > 0);
  const h = Math.min(110, 26 + labelLines * 17 + (hasSummary ? 26 : 0));
  return { w, h };
}

function computeMindMapLayout(
  root: StudyMindMapNode,
  collapsedIds: Set<string>,
  mode: MindMapLayoutMode
): {
  nodes: PositionedMindNode[];
  edges: PositionedMindEdge[];
  bounds: { minX: number; minY: number; maxX: number; maxY: number; width: number; height: number };
} {
  const nodes: PositionedMindNode[] = [];
  const edges: PositionedMindEdge[] = [];
  const H_GAP = 64;
  const V_GAP = 16;

  const getSubtreeHeight = (n: StudyMindMapNode, depth: number): number => {
    const box = measureNodeBox(n, depth);
    const children = n.children || [];
    if (children.length === 0 || collapsedIds.has(n.id)) {
      return box.h;
    }
    const childrenTotal =
      children.reduce((sum, c) => sum + getSubtreeHeight(c, depth + 1), 0) +
      Math.max(0, children.length - 1) * V_GAP;
    return Math.max(box.h, childrenTotal);
  };

  const placeSubtree = (
    n: StudyMindMapNode,
    depth: number,
    side: -1 | 1,
    anchorX: number,
    centerY: number,
    color: string,
    breadcrumb: string[],
    parentAnchor?: { x: number; y: number }
  ) => {
    const box = measureNodeBox(n, depth);
    const x = side === 1 ? anchorX : anchorX - box.w;
    const y = centerY - box.h / 2;
    const nextBreadcrumb = [...breadcrumb, n.label];

    const myColor = n.color || color;
    nodes.push({
      node: n,
      depth,
      side,
      x,
      y,
      w: box.w,
      h: box.h,
      color: myColor,
      descendantCount: countDescendants(n),
      breadcrumb: nextBreadcrumb,
    });

    if (parentAnchor) {
      const childX = side === 1 ? x : x + box.w;
      const childY = centerY;
      const ctrlOffset = Math.max(28, Math.abs(childX - parentAnchor.x) * 0.5);
      const c1x = parentAnchor.x + (side === 1 ? ctrlOffset : -ctrlOffset);
      const c2x = childX + (side === 1 ? -ctrlOffset : ctrlOffset);
      edges.push({
        id: `${parentAnchor.x}-${parentAnchor.y}->${n.id}`,
        d: `M ${parentAnchor.x} ${parentAnchor.y} C ${c1x} ${parentAnchor.y}, ${c2x} ${childY}, ${childX} ${childY}`,
        color: myColor,
      });
    }

    const children = n.children || [];
    if (children.length === 0 || collapsedIds.has(n.id)) return;

    const childHeights = children.map((c) => getSubtreeHeight(c, depth + 1));
    const totalH =
      childHeights.reduce((a, b) => a + b, 0) + Math.max(0, children.length - 1) * V_GAP;
    let cursorY = centerY - totalH / 2;
    const nextAnchorX = side === 1 ? x + box.w + H_GAP : x - H_GAP;
    const myOutgoingX = side === 1 ? x + box.w : x;

    children.forEach((child, idx) => {
      const ch = childHeights[idx];
      const childCenterY = cursorY + ch / 2;
      placeSubtree(child, depth + 1, side, nextAnchorX, childCenterY, child.color || myColor, nextBreadcrumb, {
        x: myOutgoingX,
        y: centerY,
      });
      cursorY += ch + V_GAP;
    });
  };

  const rootBox = measureNodeBox(root, 0);
  const rootChildren = root.children || [];
  const rootCollapsed = collapsedIds.has(root.id);

  if (mode === 'tree' || rootChildren.length <= 1) {
    const totalH = getSubtreeHeight(root, 0);
    const rootCenterY = totalH / 2 + 40;
    const rootX = 48;
    const rootY = rootCenterY - rootBox.h / 2;
    nodes.push({
      node: root,
      depth: 0,
      side: 0,
      x: rootX,
      y: rootY,
      w: rootBox.w,
      h: rootBox.h,
      color: root.color || '#4f46e5',
      descendantCount: countDescendants(root),
      breadcrumb: [root.label],
    });
    if (!rootCollapsed && rootChildren.length > 0) {
      const childHeights = rootChildren.map((c) => getSubtreeHeight(c, 1));
      const chSum =
        childHeights.reduce((a, b) => a + b, 0) + Math.max(0, rootChildren.length - 1) * V_GAP;
      let cursorY = rootCenterY - chSum / 2;
      rootChildren.forEach((child, idx) => {
        const ch = childHeights[idx];
        const color = child.color || BRANCH_PALETTE[idx % BRANCH_PALETTE.length];
        placeSubtree(
          child,
          1,
          1,
          rootX + rootBox.w + H_GAP,
          cursorY + ch / 2,
          color,
          [root.label],
          { x: rootX + rootBox.w, y: rootCenterY }
        );
        cursorY += ch + V_GAP;
      });
    }
  } else {
    // Balanced left + right distribution around center root
    const rightBranches: Array<{ child: StudyMindMapNode; color: string; height: number }> = [];
    const leftBranches: Array<{ child: StudyMindMapNode; color: string; height: number }> = [];
    rootChildren.forEach((child, idx) => {
      const item = {
        child,
        color: child.color || BRANCH_PALETTE[idx % BRANCH_PALETTE.length],
        height: getSubtreeHeight(child, 1),
      };
      if (idx % 2 === 0) rightBranches.push(item);
      else leftBranches.push(item);
    });

    const rightH =
      rightBranches.reduce((s, b) => s + b.height, 0) + Math.max(0, rightBranches.length - 1) * V_GAP;
    const leftH =
      leftBranches.reduce((s, b) => s + b.height, 0) + Math.max(0, leftBranches.length - 1) * V_GAP;
    const spanH = Math.max(rootBox.h, rightH, leftH);
    const rootCenterY = spanH / 2 + 40;
    const rootCenterX = 720;
    const rootX = rootCenterX - rootBox.w / 2;
    const rootY = rootCenterY - rootBox.h / 2;

    nodes.push({
      node: root,
      depth: 0,
      side: 0,
      x: rootX,
      y: rootY,
      w: rootBox.w,
      h: rootBox.h,
      color: '#4f46e5',
      descendantCount: countDescendants(root),
      breadcrumb: [root.label],
    });

    if (!rootCollapsed) {
      let rCursor = rootCenterY - rightH / 2;
      rightBranches.forEach((b) => {
        placeSubtree(
          b.child,
          1,
          1,
          rootX + rootBox.w + H_GAP,
          rCursor + b.height / 2,
          b.color,
          [root.label],
          { x: rootX + rootBox.w, y: rootCenterY }
        );
        rCursor += b.height + V_GAP;
      });

      let lCursor = rootCenterY - leftH / 2;
      leftBranches.forEach((b) => {
        placeSubtree(
          b.child,
          1,
          -1,
          rootX - H_GAP,
          lCursor + b.height / 2,
          b.color,
          [root.label],
          { x: rootX, y: rootCenterY }
        );
        lCursor += b.height + V_GAP;
      });
    }
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const n of nodes) {
    if (n.x < minX) minX = n.x;
    if (n.y < minY) minY = n.y;
    if (n.x + n.w > maxX) maxX = n.x + n.w;
    if (n.y + n.h > maxY) maxY = n.y + n.h;
  }
  const pad = 48;
  minX -= pad;
  minY -= pad;
  maxX += pad;
  maxY += pad;

  return {
    nodes,
    edges,
    bounds: {
      minX,
      minY,
      maxX,
      maxY,
      width: Math.max(400, maxX - minX),
      height: Math.max(300, maxY - minY),
    },
  };
}

function findMindMapNodeById(node: StudyMindMapNode, id: string): StudyMindMapNode | null {
  if (node.id === id) return node;
  for (const child of node.children || []) {
    const found = findMindMapNodeById(child, id);
    if (found) return found;
  }
  return null;
}

function findMindMapParentAndSiblings(
  node: StudyMindMapNode,
  targetId: string,
  parent: StudyMindMapNode | null = null
): { parent: StudyMindMapNode | null; siblings: StudyMindMapNode[]; index: number } | null {
  if (node.id === targetId) {
    const siblings = parent?.children || [node];
    return { parent, siblings, index: siblings.findIndex((s) => s.id === targetId) };
  }
  for (const child of node.children || []) {
    const res = findMindMapParentAndSiblings(child, targetId, node);
    if (res) return res;
  }
  return null;
}

function mapMindMapTree(
  node: StudyMindMapNode,
  updater: (n: StudyMindMapNode) => StudyMindMapNode
): StudyMindMapNode {
  const mappedChildren = node.children?.map((c) => mapMindMapTree(c, updater));
  return updater({
    ...node,
    children: mappedChildren,
  });
}

function removeMindMapBranch(node: StudyMindMapNode, removeId: string): StudyMindMapNode {
  return {
    ...node,
    children: (node.children || [])
      .filter((c) => c.id !== removeId)
      .map((c) => removeMindMapBranch(c, removeId)),
  };
}

export function CanvasMindMapPane({ resource }: { resource?: StudyResource }) {
  const { updateStudyToolResourcePayload, showToast } = useStudy();
  const insertIntoCompanionNote = useCompanionNoteAppender();

  const payload =
    resource?.toolPayload?.toolType === 'mindmap' ? (resource.toolPayload as StudyMindMapArtifact) : null;

  const runnerKey = `mm:${resource?.id || 'default'}`;
  const initialRunner = getCanvasRunnerMemory(runnerKey);
  const [zoom, setZoom] = useState(
    typeof initialRunner.zoom === 'number' && initialRunner.zoom >= 0.4 && initialRunner.zoom <= 2.0
      ? initialRunner.zoom
      : 0.92
  );
  const [layoutMode, setLayoutMode] = useState<MindMapLayoutMode>('balanced');
  const [searchQuery, setSearchQuery] = useState('');
  const [focusSubtreeRootId, setFocusSubtreeRootId] = useState<string | null>(null);
  const [editingNodeId, setEditingNodeId] = useState<string | null>(null);
  const [editLabelDraft, setEditLabelDraft] = useState('');
  const [editSummaryDraft, setEditSummaryDraft] = useState('');
  const [editColorDraft, setEditColorDraft] = useState<string>('');
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(
    () => new Set(Array.isArray(initialRunner.collapsedIds) ? initialRunner.collapsedIds : [])
  );
  const [selectedNodeId, setSelectedNodeId] = useState<string>(
    () => initialRunner.selectedNodeId || payload?.root.id || ''
  );
  const [pan, setPan] = useState({ x: 24, y: 24 });
  const [copied, setCopied] = useState(false);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const panDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    origPanX: number;
    origPanY: number;
  } | null>(null);
  const loadedKeyRef = useRef(runnerKey);
  const didAutoFitRef = useRef(false);

  useEffect(() => {
    if (loadedKeyRef.current !== runnerKey) {
      loadedKeyRef.current = runnerKey;
      didAutoFitRef.current = false;
      setFocusSubtreeRootId(null);
      setEditingNodeId(null);
      const saved = getCanvasRunnerMemory(runnerKey);
      setZoom(
        typeof saved.zoom === 'number' && saved.zoom >= 0.4 && saved.zoom <= 2.0 ? saved.zoom : 0.92
      );
      setCollapsedIds(new Set(Array.isArray(saved.collapsedIds) ? saved.collapsedIds : []));
      setSelectedNodeId(saved.selectedNodeId || payload?.root.id || '');
    }
  }, [runnerKey, payload?.root.id]);

  useEffect(() => {
    if (loadedKeyRef.current !== runnerKey || !resource?.id) return;
    patchCanvasRunnerMemory(runnerKey, {
      zoom,
      collapsedIds: Array.from(collapsedIds),
      selectedNodeId,
    });
  }, [runnerKey, resource?.id, zoom, collapsedIds, selectedNodeId]);

  const displayedRoot = useMemo(() => {
    if (!payload?.root) return null;
    if (focusSubtreeRootId) {
      return findMindMapNodeById(payload.root, focusSubtreeRootId) || payload.root;
    }
    return payload.root;
  }, [payload?.root, focusSubtreeRootId]);

  const layout = useMemo(() => {
    if (!displayedRoot) return null;
    return computeMindMapLayout(displayedRoot, collapsedIds, layoutMode);
  }, [displayedRoot, collapsedIds, layoutMode]);

  const fitToView = React.useCallback(() => {
    const stage = stageRef.current;
    if (!stage || !layout) return;
    const rect = stage.getBoundingClientRect();
    if (rect.width <= 40 || rect.height <= 40) return;
    const fitScale = Math.max(
      0.42,
      Math.min(1.15, Math.min((rect.width - 28) / layout.bounds.width, (rect.height - 28) / layout.bounds.height))
    );
    const scaledW = layout.bounds.width * fitScale;
    const scaledH = layout.bounds.height * fitScale;
    const offsetX = (rect.width - scaledW) / 2 - layout.bounds.minX * fitScale;
    const offsetY = (rect.height - scaledH) / 2 - layout.bounds.minY * fitScale;
    setZoom(Number(fitScale.toFixed(2)));
    setPan({ x: Math.round(offsetX), y: Math.round(offsetY) });
  }, [layout]);

  useEffect(() => {
    if (!layout || didAutoFitRef.current) return;
    didAutoFitRef.current = true;
    const timer = window.setTimeout(() => fitToView(), 40);
    return () => window.clearTimeout(timer);
  }, [layout, fitToView]);

  const activeNode = useMemo(() => {
    if (!payload?.root) return null;
    return (selectedNodeId && findMindMapNodeById(payload.root, selectedNodeId)) || payload.root;
  }, [payload?.root, selectedNodeId]);

  const activePositioned = useMemo(
    () => (layout && activeNode ? layout.nodes.find((n) => n.node.id === activeNode.id) || null : null),
    [layout, activeNode]
  );

  const matchedIds = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q || !layout) return new Set<string>();
    return new Set(
      layout.nodes
        .filter(
          (n) =>
            n.node.label.toLowerCase().includes(q) ||
            (n.node.summary || '').toLowerCase().includes(q)
        )
        .map((n) => n.node.id)
    );
  }, [layout, searchQuery]);

  const outlineMarkdown = useMemo(() => {
    if (!payload) return '';
    const lines: string[] = [`# ${payload.title}`];
    const walk = (n: StudyMindMapNode, level: number) => {
      const indent = '  '.repeat(level);
      lines.push(`${indent}- **${n.label}**${n.summary ? `: ${n.summary}` : ''}`);
      (n.children || []).forEach((c) => walk(c, level + 1));
    };
    walk(payload.root, 0);
    return lines.join('\n');
  }, [payload]);

  if (!resource || !payload || !layout || !displayedRoot) {
    return <EmptyArtifactState label="Mind Map" />;
  }

  const toggleCollapse = (id: string) => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const collapseToTopBranches = () => {
    const ids = new Set<string>();
    for (const c of displayedRoot.children || []) {
      if ((c.children || []).length > 0) ids.add(c.id);
    }
    setCollapsedIds(ids);
  };

  const focusNodeInStage = (pos: PositionedMindNode) => {
    setSelectedNodeId(pos.node.id);
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    const targetX = rect.width / 2 - (pos.x + pos.w / 2) * zoom;
    const targetY = rect.height / 2 - (pos.y + pos.h / 2) * zoom;
    setPan({ x: Math.round(targetX), y: Math.round(targetY) });
  };

  const handleAddChildNode = (parentNode: StudyMindMapNode) => {
    const newId = `mm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const childNode: StudyMindMapNode = {
      id: newId,
      label: 'New Concept',
      summary: '',
      color: parentNode.color,
      children: [],
    };
    const nextRoot = mapMindMapTree(payload.root, (n) =>
      n.id === parentNode.id ? { ...n, children: [...(n.children || []), childNode] } : n
    );
    updateStudyToolResourcePayload(resource.id, { ...payload, root: nextRoot });
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      next.delete(parentNode.id);
      return next;
    });
    setSelectedNodeId(newId);
    setEditingNodeId(newId);
    setEditLabelDraft('New Concept');
    setEditSummaryDraft('');
    setEditColorDraft(parentNode.color || BRANCH_PALETTE[0]);
    showToast('Added child branch', 'success');
  };

  const handleStartEditNode = (node: StudyMindMapNode) => {
    setEditingNodeId(node.id);
    setEditLabelDraft(node.label);
    setEditSummaryDraft(node.summary || '');
    setEditColorDraft(node.color || activePositioned?.color || BRANCH_PALETTE[0]);
  };

  const handleSaveEditNode = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingNodeId) return;
    const cleanLabel = editLabelDraft.trim() || 'Untitled Concept';
    const nextRoot = mapMindMapTree(payload.root, (n) =>
      n.id === editingNodeId
        ? {
            ...n,
            label: cleanLabel,
            summary: editSummaryDraft.trim() || undefined,
            color: editColorDraft || n.color,
          }
        : n
    );
    updateStudyToolResourcePayload(resource.id, { ...payload, root: nextRoot });
    setEditingNodeId(null);
    showToast('Mind map node updated', 'success');
  };

  const handleDeleteBranch = (nodeId: string) => {
    if (nodeId === payload.root.id) return;
    const loc = findMindMapParentAndSiblings(payload.root, nodeId);
    const nextRoot = removeMindMapBranch(payload.root, nodeId);
    updateStudyToolResourcePayload(resource.id, { ...payload, root: nextRoot });
    if (focusSubtreeRootId === nodeId) setFocusSubtreeRootId(null);
    setEditingNodeId(null);
    setSelectedNodeId(loc?.parent?.id || payload.root.id);
    showToast('Removed branch', 'info');
  };

  const handleStageKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement)?.closest('input, textarea, select')) return;
    if (!activeNode) return;
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      if (collapsedIds.has(activeNode.id)) {
        toggleCollapse(activeNode.id);
        return;
      }
      const firstChild = activeNode.children?.[0];
      if (firstChild) {
        const hit = layout.nodes.find((n) => n.node.id === firstChild.id);
        if (hit) focusNodeInStage(hit);
        else setSelectedNodeId(firstChild.id);
      }
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      const loc = findMindMapParentAndSiblings(displayedRoot, activeNode.id);
      if (loc?.parent) {
        const hit = layout.nodes.find((n) => n.node.id === loc.parent!.id);
        if (hit) focusNodeInStage(hit);
        else setSelectedNodeId(loc.parent.id);
      }
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      const loc = findMindMapParentAndSiblings(displayedRoot, activeNode.id);
      if (!loc || loc.siblings.length <= 1) return;
      e.preventDefault();
      const nextIdx =
        e.key === 'ArrowDown'
          ? (loc.index + 1) % loc.siblings.length
          : (loc.index - 1 + loc.siblings.length) % loc.siblings.length;
      const target = loc.siblings[nextIdx];
      if (target) {
        const hit = layout.nodes.find((n) => n.node.id === target.id);
        if (hit) focusNodeInStage(hit);
        else setSelectedNodeId(target.id);
      }
    }
  };

  const handleCopyOutline = async () => {
    try {
      await navigator.clipboard.writeText(outlineMarkdown);
      setCopied(true);
      showToast('Mind map outline copied', 'success');
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      showToast('Unable to access clipboard', 'error');
    }
  };

  const handleSaveToNote = () => {
    const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const renderHtmlTree = (n: StudyMindMapNode): string => {
      const childrenHtml =
        n.children && n.children.length > 0 ? `<ul>${n.children.map(renderHtmlTree).join('')}</ul>` : '';
      return `<li><strong>${esc(n.label)}</strong>${n.summary ? ` — ${esc(n.summary)}` : ''}${childrenHtml}</li>`;
    };
    insertIntoCompanionNote(payload.title, `<h2>${esc(payload.title)}</h2><ul>${renderHtmlTree(payload.root)}</ul>`);
  };

  return (
    <div
      data-testid={`mindmap-pane-${resource.id}`}
      tabIndex={0}
      onKeyDown={handleStageKeyDown}
      className="h-full flex flex-col min-h-0 bg-[var(--theme-bg-surface)] text-[var(--theme-text-primary)] outline-none"
    >
      {/* Adaptive Single-Line Horizontal-Scroll Mind Map Toolbar */}
      <div
        onWheel={(e) => {
          const el = e.currentTarget;
          if (el.scrollWidth <= el.clientWidth) return;
          if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
            el.scrollLeft += e.deltaY;
          }
        }}
        className="px-3 py-2 border-b border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] flex flex-nowrap items-center gap-2 overflow-x-auto scrollbar-none min-w-0 w-full shrink-0"
      >
        <div className="flex items-center gap-1.5 shrink-0 max-w-[200px]">
          <GitBranch className="w-4 h-4 text-emerald-500 shrink-0" />
          <h3 className="font-display font-bold text-xs sm:text-sm truncate" title={payload.title}>
            {payload.title}
          </h3>
        </div>

        <div className="inline-flex rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] p-0.5 shrink-0">
          {(['balanced', 'tree'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => {
                setLayoutMode(m);
                didAutoFitRef.current = false;
              }}
              className={`px-2 py-0.5 rounded-md text-[11px] font-semibold cursor-pointer whitespace-nowrap ${
                layoutMode === m ? 'bg-indigo-600 text-white' : 'text-[var(--theme-text-secondary)]'
              }`}
            >
              {m === 'balanced' ? 'Balanced' : 'Tree'}
            </button>
          ))}
        </div>

        <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] shrink-0">
          <Search className="w-3 h-3 text-[var(--theme-text-muted)] shrink-0" />
          <input
            type="text"
            aria-label="Search mind map nodes"
            value={searchQuery}
            onChange={(e) => {
              const q = e.target.value;
              setSearchQuery(q);
              const trimQ = q.trim().toLowerCase();
              if (trimQ) {
                const hit = layout.nodes.find(
                  (n) =>
                    n.node.label.toLowerCase().includes(trimQ) ||
                    (n.node.summary || '').toLowerCase().includes(trimQ)
                );
                if (hit) focusNodeInStage(hit);
              }
            }}
            placeholder="Find node..."
            className="w-24 text-[11px] bg-transparent focus:outline-none"
          />
          {searchQuery && (
            <span className="text-[10px] font-mono text-indigo-500 tabular-nums shrink-0">
              {matchedIds.size}
            </span>
          )}
        </div>

        <div className="inline-flex items-center gap-1 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] px-1.5 py-0.5 shrink-0">
          <button
            type="button"
            aria-label="Zoom out mind map"
            onClick={() => setZoom((z) => Math.max(0.4, Number((z - 0.12).toFixed(2))))}
            className="p-0.5 hover:text-indigo-500 cursor-pointer"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <span className="text-[11px] font-semibold tabular-nums w-10 text-center">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            aria-label="Zoom in mind map"
            onClick={() => setZoom((z) => Math.min(2.0, Number((z + 0.12).toFixed(2))))}
            className="p-0.5 hover:text-indigo-500 cursor-pointer"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={fitToView}
            className="px-1.5 py-0.5 rounded text-[10px] font-bold text-indigo-600 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 cursor-pointer whitespace-nowrap"
            title="Fit entire mind map in view"
          >
            <Maximize2 className="w-3 h-3 inline mr-0.5" />
            Fit
          </button>
        </div>

        {activeNode && (
          <button
            type="button"
            onClick={() => {
              if (focusSubtreeRootId) {
                setFocusSubtreeRootId(null);
              } else {
                setFocusSubtreeRootId(activeNode.id);
              }
              didAutoFitRef.current = false;
            }}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
              focusSubtreeRootId
                ? 'bg-emerald-600 text-white border-emerald-600'
                : 'border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-[var(--theme-text-secondary)]'
            }`}
            title={focusSubtreeRootId ? 'Exit focused subtree' : 'Isolate selected node branch'}
          >
            <Focus className="w-3 h-3" />
            <span>{focusSubtreeRootId ? 'Full Map' : 'Focus Branch'}</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => setCollapsedIds(new Set())}
          className="px-2 py-1 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0"
        >
          Expand All
        </button>
        <button
          type="button"
          onClick={collapseToTopBranches}
          className="px-2 py-1 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0"
          title="Collapse sub-branches to top level"
        >
          <Minimize2 className="w-3 h-3 inline mr-0.5" />
          Branches
        </button>
        <button
          type="button"
          onClick={() => void handleCopyOutline()}
          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0"
        >
          {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
          Outline
        </button>
        <button
          type="button"
          onClick={handleSaveToNote}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0"
        >
          <FilePlus2 className="w-3.5 h-3.5" /> Note
        </button>
      </div>

      {/* Spatial Drag-to-Pan & Zoom SVG Connector Mind Map Canvas */}
      <div
        ref={stageRef}
        data-testid={`mindmap-canvas-${resource.id}`}
        onPointerDown={(e) => {
          if ((e.target as HTMLElement)?.closest('[data-mm-node="true"]')) return;
          panDragRef.current = {
            pointerId: e.pointerId,
            startX: e.clientX,
            startY: e.clientY,
            origPanX: pan.x,
            origPanY: pan.y,
          };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const drag = panDragRef.current;
          if (!drag || drag.pointerId !== e.pointerId) return;
          setPan({
            x: drag.origPanX + (e.clientX - drag.startX),
            y: drag.origPanY + (e.clientY - drag.startY),
          });
        }}
        onPointerUp={(e) => {
          if (panDragRef.current?.pointerId === e.pointerId) {
            panDragRef.current = null;
          }
        }}
        onWheel={(e) => {
          if (e.ctrlKey || e.metaKey) {
            e.preventDefault();
            const factor = e.deltaY < 0 ? 1.08 : 0.92;
            setZoom((z) => Math.max(0.4, Math.min(2.0, Number((z * factor).toFixed(2)))));
            return;
          }
          setPan((prev) => ({
            x: prev.x - e.deltaX,
            y: prev.y - e.deltaY,
          }));
        }}
        className="flex-1 min-h-0 relative overflow-hidden cursor-grab active:cursor-grabbing select-none touch-none"
        style={{
          backgroundImage:
            'radial-gradient(circle, rgba(148,163,184,0.22) 1px, transparent 1px)',
          backgroundSize: '20px 20px',
        }}
      >
        <div
          style={{
            transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
            transformOrigin: '0 0',
          }}
          className="absolute top-0 left-0 will-change-transform"
        >
          {/* SVG Cubic Bezier Connectors */}
          <svg
            width={layout.bounds.maxX + 200}
            height={layout.bounds.maxY + 200}
            style={{
              position: 'absolute',
              left: 0,
              top: 0,
              overflow: 'visible',
              pointerEvents: 'none',
            }}
          >
            {layout.edges.map((edge) => (
              <path
                key={edge.id}
                d={edge.d}
                fill="none"
                stroke={edge.color}
                strokeOpacity={0.55}
                strokeWidth={2.4}
                strokeLinecap="round"
              />
            ))}
          </svg>

          {/* Interactive Mind Map Nodes */}
          {layout.nodes.map((pos) => {
            const isSelected = activeNode?.id === pos.node.id;
            const isCollapsed = collapsedIds.has(pos.node.id);
            const hasChildren = (pos.node.children || []).length > 0;
            const isMatch = matchedIds.has(pos.node.id);

            return (
              <div
                key={pos.node.id}
                data-mm-node="true"
                style={{
                  position: 'absolute',
                  left: `${pos.x}px`,
                  top: `${pos.y}px`,
                  width: `${pos.w}px`,
                  minHeight: `${pos.h}px`,
                  borderColor: pos.depth === 0 ? pos.color : isSelected || isMatch ? pos.color : undefined,
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedNodeId(pos.node.id);
                }}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  handleStartEditNode(pos.node);
                }}
                className={`rounded-xl border px-3 py-2 shadow-sm transition-shadow cursor-pointer ${
                  pos.depth === 0
                    ? 'bg-gradient-to-br from-indigo-600 to-violet-600 text-white border-indigo-600 shadow-md'
                    : isSelected
                      ? 'bg-[var(--theme-bg-elevated)] ring-2 ring-indigo-500/70 shadow-md'
                      : 'bg-[var(--theme-bg-surface)] border-[var(--theme-border)] hover:shadow-md'
                } ${isMatch ? 'ring-2 ring-amber-400' : ''}`}
              >
                <div className="flex items-start justify-between gap-1.5">
                  <div className="min-w-0 flex-1">
                    {pos.depth > 0 && (
                      <div className="flex items-center gap-1 mb-0.5">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: pos.color }}
                        />
                        <span className="text-[9px] font-bold uppercase tracking-wider text-[var(--theme-text-muted)]">
                          L{pos.depth}
                        </span>
                      </div>
                    )}
                    <div className="text-xs font-bold leading-snug break-words">{pos.node.label}</div>
                    {pos.node.summary && pos.depth > 0 && (
                      <div className="text-[10px] text-[var(--theme-text-muted)] mt-0.5 line-clamp-2 leading-tight">
                        {pos.node.summary}
                      </div>
                    )}
                  </div>

                  {hasChildren && (
                    <button
                      type="button"
                      aria-label={isCollapsed ? `Expand ${pos.node.label}` : `Collapse ${pos.node.label}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleCollapse(pos.node.id);
                      }}
                      style={!isCollapsed ? { borderColor: pos.color } : undefined}
                      className={`w-5 h-5 rounded-full border text-[10px] font-extrabold flex items-center justify-center shrink-0 cursor-pointer ${
                        pos.depth === 0
                          ? 'bg-white/20 border-white/40 text-white'
                          : isCollapsed
                            ? 'bg-indigo-600 text-white border-indigo-600'
                            : 'bg-[var(--theme-bg-elevated)] text-[var(--theme-text-secondary)]'
                      }`}
                      title={isCollapsed ? `Expand (${pos.descendantCount} nodes)` : 'Collapse branch'}
                    >
                      {isCollapsed ? `+${pos.node.children?.length || 0}` : '−'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div className="absolute bottom-2.5 right-3 pointer-events-none px-2 py-1 rounded-md bg-slate-900/65 text-white text-[10px] font-medium">
          Drag to pan · Arrow keys navigate · Double-click node to edit
        </div>
      </div>

      {/* Selected Node Detail, Inline Editor & Action Inspector Strip */}
      {activeNode && (
        <div className="px-4 py-2.5 border-t border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] shrink-0 space-y-2">
          {editingNodeId === activeNode.id ? (
            <form onSubmit={handleSaveEditNode} className="space-y-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  autoFocus
                  value={editLabelDraft}
                  onChange={(e) => setEditLabelDraft(e.target.value)}
                  placeholder="Concept label..."
                  className="flex-1 min-w-[160px] px-2.5 py-1 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-xs font-bold"
                />
                <div className="flex items-center gap-1">
                  {BRANCH_PALETTE.map((c) => (
                    <button
                      key={c}
                      type="button"
                      aria-label={`Color ${c}`}
                      onClick={() => setEditColorDraft(c)}
                      style={{ backgroundColor: c }}
                      className={`w-4 h-4 rounded-full border cursor-pointer ${
                        editColorDraft === c ? 'ring-2 ring-indigo-500 border-white' : 'border-slate-900/30'
                      }`}
                    />
                  ))}
                </div>
                <button
                  type="submit"
                  className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-[11px] font-bold cursor-pointer"
                >
                  Save
                </button>
                <button
                  type="button"
                  onClick={() => setEditingNodeId(null)}
                  className="px-2 py-1 rounded-lg border border-[var(--theme-border)] text-[11px] cursor-pointer"
                >
                  Cancel
                </button>
              </div>
              <input
                type="text"
                value={editSummaryDraft}
                onChange={(e) => setEditSummaryDraft(e.target.value)}
                placeholder="Optional key summary / formula / statute..."
                className="w-full px-2.5 py-1 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-[11px]"
              />
            </form>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0 flex-1">
                <div className="text-[10px] font-semibold text-[var(--theme-text-muted)] truncate">
                  {activePositioned ? activePositioned.breadcrumb.join(' › ') : payload.title}
                </div>
                <div className="text-xs font-bold text-indigo-600 dark:text-indigo-400 truncate">
                  {activeNode.label}
                </div>
                <p className="text-[11px] text-[var(--theme-text-secondary)] mt-0.5 line-clamp-2">
                  {activeNode.summary || 'Select any branch node to add children, edit notes, or push to your Notes.'}
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                <button
                  type="button"
                  data-testid="mm-add-child-btn"
                  onClick={() => handleAddChildNode(activeNode)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-emerald-400/60 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold cursor-pointer"
                >
                  <Plus className="w-3 h-3" /> Child
                </button>
                <button
                  type="button"
                  data-testid="mm-edit-node-btn"
                  onClick={() => handleStartEditNode(activeNode)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-[11px] font-semibold cursor-pointer"
                >
                  <Edit3 className="w-3 h-3" /> Edit
                </button>
                {activeNode.id !== payload.root.id && (
                  <button
                    type="button"
                    aria-label="Delete branch"
                    onClick={() => handleDeleteBranch(activeNode.id)}
                    className="p-1.5 rounded-lg border border-rose-300/60 text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                    title="Delete selected branch"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
                    insertIntoCompanionNote(
                      activeNode.label,
                      `<h3>${esc(activeNode.label)}</h3>${activeNode.summary ? `<p>${esc(activeNode.summary)}</p>` : ''}`
                    );
                  }}
                  className="px-2.5 py-1 rounded-lg border border-indigo-300 dark:border-indigo-700 text-indigo-600 dark:text-indigo-300 text-[11px] font-bold cursor-pointer whitespace-nowrap"
                >
                  + Push Node
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 3. Study Slides Pane                                                       */
/* -------------------------------------------------------------------------- */

export function CanvasSlidesPane({ resource }: { resource?: StudyResource }) {
  const insertIntoCompanionNote = useCompanionNoteAppender();

  const payload =
    resource?.toolPayload?.toolType === 'slides' ? (resource.toolPayload as StudySlidesArtifact) : null;

  const runnerKey = `slides:${resource?.id || 'default'}`;
  const initialRunner = getCanvasRunnerMemory(runnerKey);
  const [slideIdx, setSlideIdx] = useState(
    typeof initialRunner.slideIdx === 'number' && initialRunner.slideIdx >= 0 ? initialRunner.slideIdx : 0
  );
  const [showNotes, setShowNotes] = useState(initialRunner.showNotes ?? true);
  const [recallBlur, setRecallBlur] = useState(false);
  const [revealedBullets, setRevealedBullets] = useState<Record<string, boolean>>({});

  const slideScrollRef = useRef<HTMLDivElement | null>(null);
  useScrollMemory(slideScrollRef, `tool-slides:${resource?.id || 'default'}`, {
    restoreKey: `${resource?.id || ''}:${slideIdx}`,
  });
  const loadedKeyRef = useRef(runnerKey);

  useEffect(() => {
    if (loadedKeyRef.current !== runnerKey) {
      loadedKeyRef.current = runnerKey;
      const saved = getCanvasRunnerMemory(runnerKey);
      setSlideIdx(
        typeof saved.slideIdx === 'number' && saved.slideIdx >= 0 ? saved.slideIdx : 0
      );
      setShowNotes(saved.showNotes ?? true);
      setRevealedBullets({});
    }
  }, [runnerKey]);

  useEffect(() => {
    if (loadedKeyRef.current !== runnerKey || !resource?.id) return;
    patchCanvasRunnerMemory(runnerKey, { slideIdx, showNotes });
  }, [runnerKey, resource?.id, slideIdx, showNotes]);

  if (!resource || !payload || payload.slides.length === 0) {
    return <EmptyArtifactState label="Study Slides" />;
  }

  const clampedIdx = Math.min(Math.max(0, slideIdx), payload.slides.length - 1);
  const current = payload.slides[clampedIdx];

  const handleExportToNote = () => {
    const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const html = `<h2>${esc(payload.title)}</h2>${payload.slides
      .map(
        (s) =>
          `<h3>Slide ${s.slideNumber}: ${esc(s.title)}</h3><ul>${s.bullets
            .map((b) => `<li>${esc(b)}</li>`)
            .join('')}</ul><p><strong>Key Takeaway:</strong> ${esc(s.keyTakeaway)}</p>`
      )
      .join('')}`;
    insertIntoCompanionNote(payload.title, html);
  };

  const handleExportSingleSlide = () => {
    const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const html = `<h3>Slide ${current.slideNumber}: ${esc(current.title)}</h3><ul>${current.bullets
      .map((b) => `<li>${esc(b)}</li>`)
      .join('')}</ul><p><strong>Key Takeaway:</strong> ${esc(current.keyTakeaway)}</p>`;
    insertIntoCompanionNote(`${payload.title} · Slide ${current.slideNumber}`, html);
  };

  return (
    <div
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') setSlideIdx((i) => Math.min(payload.slides.length - 1, i + 1));
        if (e.key === 'ArrowLeft') setSlideIdx((i) => Math.max(0, i - 1));
      }}
      className="h-full flex flex-col min-h-0 bg-[var(--theme-bg-surface)] text-[var(--theme-text-primary)] outline-none"
    >
      {/* Header */}
      <div className="px-4 py-2.5 border-b border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Presentation className="w-4 h-4 text-sky-500 shrink-0" />
            <h3 className="font-display font-bold text-sm truncate">{payload.title}</h3>
          </div>
          <p className="text-[11px] text-[var(--theme-text-muted)] tabular-nums mt-0.5">
            Slide {clampedIdx + 1} of {payload.slides.length}
            {payload.subtitle ? ` · ${payload.subtitle}` : ''}
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
          <button
            type="button"
            data-testid="slides-recall-blur-btn"
            onClick={() => {
              setRecallBlur((v) => !v);
              setRevealedBullets({});
            }}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
              recallBlur
                ? 'bg-amber-500 text-white border-amber-500'
                : 'border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-[var(--theme-text-secondary)]'
            }`}
            title="Blur slide bullets so you can recall them before tapping to reveal"
          >
            {recallBlur ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            <span>{recallBlur ? 'Recall On' : 'Recall Blur'}</span>
          </button>
          <button
            type="button"
            onClick={() => setSlideIdx((i) => Math.max(0, i - 1))}
            disabled={clampedIdx === 0}
            aria-label="Previous slide"
            className="p-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] disabled:opacity-40 cursor-pointer"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setSlideIdx((i) => Math.min(payload.slides.length - 1, i + 1))}
            disabled={clampedIdx >= payload.slides.length - 1}
            aria-label="Next slide"
            className="p-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] disabled:opacity-40 cursor-pointer"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleExportSingleSlide}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-[11px] font-semibold cursor-pointer"
            title="Send only the current slide into active note"
          >
            <FilePlus2 className="w-3.5 h-3.5 text-emerald-500" /> Slide
          </button>
          <button
            type="button"
            onClick={handleExportToNote}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-[11px] font-semibold cursor-pointer"
          >
            <FilePlus2 className="w-3.5 h-3.5" /> Deck
          </button>
        </div>
      </div>

      {/* Active Slide Card */}
      <div ref={slideScrollRef} className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 flex flex-col gap-4">
        <div className="rounded-2xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)]/45 p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-[var(--theme-border)] pb-3">
            <h4 className="font-display font-bold text-base sm:text-lg leading-snug">{current.title}</h4>
            <span className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 tabular-nums shrink-0">
              {current.slideNumber}/{payload.slides.length}
            </span>
          </div>

          <ul className="space-y-2.5">
            {current.bullets.map((bullet, idx) => {
              const bKey = `${clampedIdx}-${idx}`;
              const isHidden = recallBlur && !revealedBullets[bKey];
              return (
                <li
                  key={idx}
                  onClick={() => {
                    if (!recallBlur) return;
                    setRevealedBullets((prev) => ({ ...prev, [bKey]: !prev[bKey] }));
                  }}
                  className={`flex items-start gap-2.5 text-xs sm:text-sm leading-relaxed ${
                    recallBlur ? 'cursor-pointer rounded-lg px-1.5 py-0.5 hover:bg-indigo-500/5' : ''
                  }`}
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-indigo-500 mt-2 shrink-0" />
                  <span className={isHidden ? 'blur-sm select-none transition-all' : 'transition-all'}>
                    {bullet}
                  </span>
                </li>
              );
            })}
          </ul>

          {current.keyTakeaway && (
            <div className="rounded-xl border border-indigo-300/60 dark:border-indigo-700/60 bg-indigo-50/70 dark:bg-indigo-950/30 px-3.5 py-2.5 text-xs">
              <span className="font-bold text-indigo-700 dark:text-indigo-300 mr-1.5">Key Takeaway:</span>
              <span className="text-[var(--theme-text-primary)]">{current.keyTakeaway}</span>
            </div>
          )}
        </div>

        {current.speakerNotes && (
          <div className="rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-surface)]">
            <button
              type="button"
              onClick={() => setShowNotes((v) => !v)}
              className="w-full px-3.5 py-2 flex items-center justify-between text-xs font-semibold text-[var(--theme-text-secondary)] cursor-pointer"
            >
              <span>Speaker Notes</span>
              <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showNotes ? 'rotate-180' : ''}`} />
            </button>
            {showNotes && (
              <div className="px-3.5 pb-3 text-xs text-[var(--theme-text-secondary)] leading-relaxed border-t border-[var(--theme-border)] pt-2">
                {current.speakerNotes}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom Slide Outline Strip */}
      <div className="px-3 py-2 border-t border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] flex items-center gap-1.5 overflow-x-auto scrollbar-none shrink-0">
        {payload.slides.map((s, idx) => (
          <button
            key={s.slideNumber}
            type="button"
            onClick={() => setSlideIdx(idx)}
            className={`px-2.5 py-1.5 rounded-lg border text-left max-w-[160px] shrink-0 cursor-pointer transition-colors ${
              idx === clampedIdx
                ? 'border-indigo-600 bg-indigo-600 text-white'
                : 'border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-[var(--theme-text-secondary)] hover:border-indigo-400'
            }`}
          >
            <div className="text-[10px] font-bold opacity-80 tabular-nums">Slide {s.slideNumber}</div>
            <div className="text-[11px] font-semibold truncate">{s.title}</div>
          </button>
        ))}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 4. Cheat Sheet & Exam Traps Pane                                           */
/* -------------------------------------------------------------------------- */

export function CanvasCheatSheetPane({ resource }: { resource?: StudyResource }) {
  const { showToast } = useStudy();
  const insertIntoCompanionNote = useCompanionNoteAppender();
  const sheetScrollRef = useRef<HTMLDivElement | null>(null);
  useScrollMemory(sheetScrollRef, `tool-cheat:${resource?.id || 'default'}`, {
    restoreKey: resource?.id || '',
  });

  const payload =
    resource?.toolPayload?.toolType === 'cheatsheet'
      ? (resource.toolPayload as StudyCheatSheetArtifact)
      : null;

  const [copied, setCopied] = useState(false);
  const [searchFilter, setSearchFilter] = useState('');
  const [memorizeBlur, setMemorizeBlur] = useState(false);
  const [revealedItems, setRevealedItems] = useState<Record<string, boolean>>({});

  const filteredSections = useMemo(() => {
    if (!payload) return [];
    const q = searchFilter.trim().toLowerCase();
    if (!q) return payload.sections;
    return payload.sections.filter(
      (sec) =>
        sec.heading.toLowerCase().includes(q) ||
        sec.points.some((p) => p.toLowerCase().includes(q)) ||
        sec.formulas?.some((f) => f.toLowerCase().includes(q)) ||
        sec.examTraps?.some((t) => t.toLowerCase().includes(q))
    );
  }, [payload, searchFilter]);

  if (!resource || !payload || payload.sections.length === 0) {
    return <EmptyArtifactState label="Cheat Sheet" />;
  }

  const markdownText = [
    `# ${payload.title}`,
    payload.subtitle || '',
    ...payload.sections.flatMap((sec) => [
      `\n## ${sec.heading}`,
      ...sec.points.map((p) => `- ${p}`),
      ...(sec.formulas?.length ? ['\n**Key Formulas / Provisions:**', ...sec.formulas.map((f) => `- ${f}`)] : []),
      ...(sec.examTraps?.length ? ['\n**Exam Traps:**', ...sec.examTraps.map((t) => `- ${t}`)] : []),
    ]),
  ]
    .filter(Boolean)
    .join('\n');

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(markdownText);
      setCopied(true);
      showToast('Cheat sheet copied to clipboard', 'success');
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      showToast('Unable to access clipboard', 'error');
    }
  };

  return (
    <div className="h-full flex flex-col min-h-0 bg-[var(--theme-bg-surface)] text-[var(--theme-text-primary)]">
      {/* Header */}
      <div className="px-4 py-2.5 border-b border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-amber-500 shrink-0" />
            <h3 className="font-display font-bold text-sm truncate">{payload.title}</h3>
          </div>
          {payload.subtitle && (
            <p className="text-[11px] text-[var(--theme-text-muted)] truncate mt-0.5">{payload.subtitle}</p>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
          <div className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)]">
            <Search className="w-3 h-3 text-[var(--theme-text-muted)]" />
            <input
              type="text"
              aria-label="Filter cheat sheet"
              value={searchFilter}
              onChange={(e) => setSearchFilter(e.target.value)}
              placeholder="Filter..."
              className="w-24 text-[11px] bg-transparent focus:outline-none"
            />
          </div>
          <button
            type="button"
            data-testid="cheat-memorize-blur-btn"
            onClick={() => {
              setMemorizeBlur((v) => !v);
              setRevealedItems({});
            }}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
              memorizeBlur
                ? 'bg-amber-500 text-white border-amber-500'
                : 'border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-[var(--theme-text-secondary)]'
            }`}
            title="Blur key formulas and exam traps so you can recall them before tapping to reveal"
          >
            {memorizeBlur ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            <span>{memorizeBlur ? 'Memorize On' : 'Memorize Blur'}</span>
          </button>
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-[11px] font-semibold cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
            Copy
          </button>
          <button
            type="button"
            onClick={() => insertIntoCompanionNote(payload.title, formatCheatSheetToNoteHtml(payload))}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-[11px] font-semibold cursor-pointer"
          >
            <FilePlus2 className="w-3.5 h-3.5" /> Note
          </button>
        </div>
      </div>

      {/* Sections */}
      <div ref={sheetScrollRef} className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
        {filteredSections.map((sec, idx) => (
          <section
            key={`${sec.heading}-${idx}`}
            className="rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)]/40 p-4 space-y-3"
          >
            <h4 className="font-display font-bold text-sm text-[var(--theme-text-primary)]">{sec.heading}</h4>

            {sec.points.length > 0 && (
              <ul className="space-y-1.5">
                {sec.points.map((pt, pIdx) => (
                  <li key={pIdx} className="flex items-start gap-2 text-xs leading-relaxed">
                    <span className="w-1.5 h-1.5 rounded-full bg-indigo-500 mt-1.5 shrink-0" />
                    <span>{pt}</span>
                  </li>
                ))}
              </ul>
            )}

            {sec.formulas && sec.formulas.length > 0 && (
              <div className="rounded-lg border border-sky-300/60 dark:border-sky-800/60 bg-sky-50/60 dark:bg-sky-950/25 p-3 space-y-1">
                <div className="text-[11px] font-bold text-sky-700 dark:text-sky-300">
                  Key Formulas &amp; Provisions {memorizeBlur ? '(Tap to reveal)' : ''}
                </div>
                <ul className="space-y-1 text-xs">
                  {sec.formulas.map((fm, fIdx) => {
                    const key = `f-${idx}-${fIdx}`;
                    const blurred = memorizeBlur && !revealedItems[key];
                    return (
                      <li
                        key={fIdx}
                        onClick={() =>
                          memorizeBlur && setRevealedItems((prev) => ({ ...prev, [key]: !prev[key] }))
                        }
                        className={`font-mono text-[11px] ${
                          memorizeBlur ? 'cursor-pointer rounded px-1 py-0.5 hover:bg-sky-500/10' : ''
                        } ${blurred ? 'blur-sm select-none' : ''}`}
                      >
                        {fm}
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            {sec.examTraps && sec.examTraps.length > 0 && (
              <div className="rounded-lg border border-amber-300/60 dark:border-amber-800/60 bg-amber-50/60 dark:bg-amber-950/25 p-3 space-y-1">
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-amber-700 dark:text-amber-300">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" /> Exam Traps{' '}
                  {memorizeBlur ? '(Tap to reveal)' : ''}
                </div>
                <ul className="space-y-1 text-xs">
                  {sec.examTraps.map((trap, tIdx) => {
                    const key = `t-${idx}-${tIdx}`;
                    const blurred = memorizeBlur && !revealedItems[key];
                    return (
                      <li
                        key={tIdx}
                        onClick={() =>
                          memorizeBlur && setRevealedItems((prev) => ({ ...prev, [key]: !prev[key] }))
                        }
                        className={`${
                          memorizeBlur ? 'cursor-pointer rounded px-1 py-0.5 hover:bg-amber-500/10' : ''
                        } ${blurred ? 'blur-sm select-none' : ''}`}
                      >
                        {trap}
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}
