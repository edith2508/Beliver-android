import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookMarked,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Clock,
  FileDown,
  FileText,
  Flag,
  Layers,
  Paperclip,
  Pause,
  Play,
  RotateCcw,
  Save,
  Send,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { NumericDraftInput } from '../common/NumericDraftInput';
import { exportExamPaperToPdf } from '../../lib/pdfExport';
import {
  evaluateExamCopyViaApi,
  synthesizeExamPaperViaApi,
  type AiAttachmentPayload,
  type AiThinkingMode,
  type StudioSourcePayload,
} from '../../lib/aiClient';
import { processUploadedStudyFile } from '../../lib/pdfExtractor';
import { renderInlineMathString, sanitizeNoteHtml } from '../../lib/renderRichText';
import { computeResumedCountdownSeconds, getSectionMemory, patchSectionMemory } from '../../lib/sectionMemory';
import type { ExamEvaluationResult, ExamPaperSpec } from '../../types/study';

const MARK_PRESETS = [15, 25, 40, 50, 75, 100, 120] as const;
const RATIO_PRESETS = [
  { value: '30:70', label: '30 : 70 (Standard)' },
  { value: '40:60', label: '40 : 60 (Obj Heavy)' },
  { value: '50:50', label: '50 : 50 (Balanced)' },
  { value: '70:30', label: '70 : 30 (MCQ Focus)' },
  { value: '0:100', label: '0 : 100 (Descriptive)' },
  { value: '100:0', label: '100 : 0 (Objective)' },
] as const;

const DIFFICULTY_PRESETS = [
  { id: 'foundation', label: 'Foundation', value: 'Foundation Concept Check (Direct Application)' },
  { id: 'pyq', label: 'PYQ Standard', value: 'Exam Standard (PYQ Calibrated)' },
  { id: 'ranker', label: 'Ranker Hard', value: 'Ranker Level Hard (Multi-Concept Adjustments)' },
  { id: 'traps', label: 'Trap Heavy', value: 'Examiner Trap Heavy (Statutory Exceptions & Edge Cases)' },
] as const;

function formatTimerClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function escapeHtml(text: string): string {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function buildExamResourceHtml(
  paper: ExamPaperSpec,
  evaluation: ExamEvaluationResult | null,
  subjectLabel: string
): string {
  const secA = paper.sectionA
    .map(
      (q, i) =>
        `<div style="margin-bottom:14px;">` +
        (q.caseScenario ? `<p><em>Case Scenario: ${escapeHtml(q.caseScenario)}</em></p>` : '') +
        `<p><strong>Q${i + 1} (${q.marks}M):</strong> ${escapeHtml(q.question)}</p>` +
        `<ul>${q.options.map((opt) => `<li>${escapeHtml(opt)}</li>`).join('')}</ul>` +
        `<p><strong>Answer:</strong> ${escapeHtml(q.correctAnswer)} — ${escapeHtml(q.explanation)}</p>` +
        `</div>`
    )
    .join('');

  const secB = paper.sectionB
    .map(
      (q) =>
        `<div style="margin-bottom:16px;">` +
        `<p><strong>${escapeHtml(q.qNumber)} (${q.marks} Marks):</strong> ${escapeHtml(q.question)}</p>` +
        `<p><strong>Model Solution:</strong> ${escapeHtml(q.suggestedSolution)}</p>` +
        (q.stepMarkingRubric?.length
          ? `<ul>${q.stepMarkingRubric.map((s) => `<li><strong>+${s.marks}M:</strong> ${escapeHtml(s.step)}</li>`).join('')}</ul>`
          : '') +
        `</div>`
    )
    .join('');

  const evalBlock = evaluation
    ? `<h2>Certified Copy Evaluation</h2><p>${escapeHtml(evaluation.overallFeedback)}</p>` +
      evaluation.evaluations
        .map(
          (ev) =>
            `<p><strong>${escapeHtml(ev.qNumber)}: ${ev.marksAwarded}/${ev.maxMarks}</strong> — ${escapeHtml(ev.examinerRemarks)}</p>`
        )
        .join('')
    : '';

  return `<h1>${escapeHtml(paper.title)}</h1><p><strong>Subject:</strong> ${escapeHtml(subjectLabel)}</p>` +
    (secA ? `<h2>Section A — Objective</h2>${secA}` : '') +
    (secB ? `<h2>Section B — Descriptive</h2>${secB}` : '') +
    evalBlock;
}

export function ExamStudioProPane() {
  const {
    subjects,
    topics,
    notes,
    resources,
    preferences,
    addResource,
    openInCanvas,
    showToast,
  } = useStudy();

  const initialExamMem = useRef(getSectionMemory().practice.examPro || {}).current;

  const [subjectId, setSubjectId] = useState(() => {
    if (initialExamMem.subjectId && subjects.some((s) => s.id === initialExamMem.subjectId)) {
      return initialExamMem.subjectId;
    }
    return subjects[0]?.id || '';
  });
  const [totalMarks, setTotalMarks] = useState<number>(initialExamMem.totalMarks ?? 50);
  const [examModel, setExamModel] = useState<'full' | 'chapter'>(initialExamMem.examModel || 'full');
  const [ratio, setRatio] = useState<string>(initialExamMem.ratio || '30:70');
  const [difficulty, setDifficulty] = useState<string>(
    initialExamMem.difficulty || DIFFICULTY_PRESETS[1].value
  );
  const [selectedTopicIds, setSelectedTopicIds] = useState<string[]>(
    initialExamMem.selectedTopicIds || []
  );
  const [focusTopics, setFocusTopics] = useState(initialExamMem.focusTopics || '');
  const [thinkingMode, setThinkingMode] = useState<AiThinkingMode>(
    initialExamMem.thinkingMode || 'auto'
  );
  const [negativeMarking, setNegativeMarking] = useState(initialExamMem.negativeMarking ?? true);

  // Custom Exam Grounding Sources
  const [examSources, setExamSources] = useState<Array<StudioSourcePayload & { id: string }>>(
    initialExamMem.examSources || []
  );
  const [uploadingSource, setUploadingSource] = useState(false);
  const sourceFileRef = useRef<HTMLInputElement | null>(null);

  // Paper & Attempt Workspace State
  const [synthesizing, setSynthesizing] = useState(false);
  const [evaluating, setEvaluating] = useState(false);
  const [paper, setPaper] = useState<ExamPaperSpec | null>(initialExamMem.paper ?? null);
  const [examMode, setExamMode] = useState<'practice' | 'exam'>(initialExamMem.examMode || 'practice');
  const [sectionASubmitted, setSectionASubmitted] = useState(Boolean(initialExamMem.sectionASubmitted));
  const [mcqAnswers, setMcqAnswers] = useState<Record<number, string>>(initialExamMem.mcqAnswers || {});
  const [digitalAnswers, setDigitalAnswers] = useState<Record<string, string>>(
    initialExamMem.digitalAnswers || {}
  );
  const [flaggedKeys, setFlaggedKeys] = useState<Record<string, boolean>>(initialExamMem.flaggedKeys || {});
  const [expandedRubrics, setExpandedRubrics] = useState<Record<number, boolean>>(
    initialExamMem.expandedRubrics || {}
  );
  const [uploadedPages, setUploadedPages] = useState<AiAttachmentPayload[]>([]);
  const [evaluation, setEvaluation] = useState<ExamEvaluationResult | null>(
    initialExamMem.evaluation ?? null
  );
  const [savedResourceId, setSavedResourceId] = useState<string | null>(
    initialExamMem.savedResourceId ?? null
  );

  // Countdown Timer State (resumes accurately without running background intervals when unmounted)
  const defaultDurationSeconds = Math.max(15 * 60, Math.round(totalMarks * 1.8 * 60));
  const initialTimerState = useRef(
    initialExamMem.secondsLeft !== undefined
      ? computeResumedCountdownSeconds({
          secondsLeft: initialExamMem.secondsLeft,
          wasRunning: Boolean(initialExamMem.timerRunning),
          leftAtEpochMs: initialExamMem.timerAnchorMs || Date.now(),
        })
      : { secondsLeft: defaultDurationSeconds, shouldRun: false }
  ).current;

  const [secondsLeft, setSecondsLeft] = useState<number>(initialTimerState.secondsLeft);
  const [timerRunning, setTimerRunning] = useState(initialTimerState.shouldRun);
  const [navFilter, setNavFilter] = useState<'all' | 'flagged' | 'unanswered'>('all');
  const [activeQuestionKey, setActiveQuestionKey] = useState<string>('A-0');
  const [questionTimeSec, setQuestionTimeSec] = useState<Record<string, number>>({});
  const timerStateRef = useRef({ secondsLeft: initialTimerState.secondsLeft, timerRunning: initialTimerState.shouldRun });
  timerStateRef.current = { secondsLeft, timerRunning };

  useEffect(() => {
    patchSectionMemory('practice', {
      examPro: {
        subjectId,
        totalMarks,
        examModel,
        ratio,
        difficulty,
        selectedTopicIds,
        focusTopics,
        thinkingMode,
        negativeMarking,
        examSources,
        paper,
        examMode,
        sectionASubmitted,
        mcqAnswers,
        digitalAnswers,
        flaggedKeys,
        expandedRubrics,
        evaluation,
        savedResourceId,
        secondsLeft: timerStateRef.current.secondsLeft,
        timerRunning: timerStateRef.current.timerRunning,
        timerAnchorMs: Date.now(),
      },
    });
  }, [
    subjectId,
    totalMarks,
    examModel,
    ratio,
    difficulty,
    selectedTopicIds,
    focusTopics,
    thinkingMode,
    negativeMarking,
    examSources,
    paper,
    examMode,
    sectionASubmitted,
    mcqAnswers,
    digitalAnswers,
    flaggedKeys,
    expandedRubrics,
    evaluation,
    savedResourceId,
    timerRunning,
  ]);

  useEffect(() => {
    return () => {
      const prevExam = getSectionMemory().practice.examPro || {};
      patchSectionMemory('practice', {
        examPro: {
          ...prevExam,
          secondsLeft: timerStateRef.current.secondsLeft,
          timerRunning: timerStateRef.current.timerRunning,
          timerAnchorMs: Date.now(),
        },
      });
    };
  }, []);

  const activeQuestionKeyRef = useRef(activeQuestionKey);
  activeQuestionKeyRef.current = activeQuestionKey;

  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      const focusedKey = activeQuestionKeyRef.current;
      if (focusedKey) {
        setQuestionTimeSec((prev) => ({
          ...prev,
          [focusedKey]: (prev[focusedKey] || 0) + 1,
        }));
      }
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setTimerRunning(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning]);

  const subjectObj = useMemo(
    () => subjects.find((s) => s.id === subjectId) || subjects[0],
    [subjects, subjectId]
  );

  const subjectTopics = useMemo(
    () => topics.filter((t) => t.subjectId === subjectId),
    [topics, subjectId]
  );

  const pyqContextText = useMemo(() => {
    const subNotes = notes
      .filter((n) => !n.trashed && (!subjectId || n.subjectId === subjectId))
      .slice(0, 3)
      .map((n) => `${n.title}: ${(n.plainText || '').slice(0, 1200)}`);
    const subDocs = resources
      .filter((r) => Boolean(r.extractedText) && (!subjectId || r.subjectId === subjectId))
      .slice(0, 3)
      .map((r) => `${r.title}: ${(r.extractedText || '').slice(0, 1200)}`);
    return [...subNotes, ...subDocs].join('\n\n');
  }, [notes, resources, subjectId]);

  const toggleTopicChip = (topicId: string) => {
    setSelectedTopicIds((prev) =>
      prev.includes(topicId) ? prev.filter((id) => id !== topicId) : [...prev, topicId]
    );
  };

  const handleUploadExamSources = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    setUploadingSource(true);
    try {
      for (const f of files.slice(0, 6)) {
        const processed = await processUploadedStudyFile(f);
        const content =
          processed.extractedText.trim() ||
          `Uploaded reference "${processed.name}" (${Math.round(processed.sizeBytes / 1024)} KB).`;
        setExamSources((prev) => [
          ...prev,
          { id: `esrc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, title: processed.name, kind: 'file', content },
        ]);
      }
      showToast('Attached reference source(s) for paper grounding', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to read source file', 'error');
    } finally {
      setUploadingSource(false);
      e.target.value = '';
    }
  };

  const handleAttachSubjectLibrarySources = () => {
    const matching = resources
      .filter((r) => (!subjectId || r.subjectId === subjectId) && Boolean(r.extractedText || r.url))
      .slice(0, 5);
    if (matching.length === 0) {
      showToast('No saved library sources found for this subject yet.', 'info');
      return;
    }
    setExamSources((prev) => {
      const existingTitles = new Set(prev.map((x) => x.title));
      const added = matching
        .filter((r) => !existingTitles.has(r.title))
        .map((r) => ({
          id: `lib-${r.id}`,
          title: r.title,
          kind: r.kind,
          content: (r.extractedText || '').trim() || r.url || r.title,
        }));
      return [...prev, ...added];
    });
    showToast(`Attached ${matching.length} subject resource(s)`, 'success');
  };

  const handleSynthesizePaper = async (e: React.FormEvent) => {
    e.preventDefault();
    const clampedMarks = Math.min(150, Math.max(15, Math.round(totalMarks || 50)));
    setSynthesizing(true);
    setEvaluation(null);
    setMcqAnswers({});
    setDigitalAnswers({});
    setFlaggedKeys({});
    setExpandedRubrics({});
    setUploadedPages([]);
    setSectionASubmitted(false);
    setSavedResourceId(null);

    const chipNames = subjectTopics
      .filter((t) => selectedTopicIds.includes(t.id))
      .map((t) => t.chapter);
    const mergedFocus = [chipNames.join(', '), focusTopics.trim()]
      .filter(Boolean)
      .join(' · ') || subjectTopics.slice(0, 5).map((t) => t.chapter).join(', ');

    try {
      const spec = await synthesizeExamPaperViaApi({
        subjectName: subjectObj?.name || preferences.targetExam,
        targetExam: preferences.targetExam,
        totalMarks: clampedMarks,
        difficulty,
        ratio,
        focusTopics: mergedFocus,
        examModel,
        pyqContext: pyqContextText,
        sources: examSources.length > 0 ? examSources.map(({ title, kind, content }) => ({ title, kind, content })) : undefined,
        thinkingMode,
      });
      setPaper(spec);
      setSecondsLeft(Math.max(15 * 60, Math.round(clampedMarks * 1.8 * 60)));
      setTimerRunning(false);
      showToast('Mock Exam Paper synthesized cleanly', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Paper synthesis failed', 'error');
    } finally {
      setSynthesizing(false);
    }
  };

  const handleUploadAnswerPages = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    for (const f of files.slice(0, 8)) {
      const processed = await processUploadedStudyFile(f);
      if (processed.base64Raw) {
        setUploadedPages((prev) => [
          ...prev,
          { name: processed.name, mimeType: processed.mimeType, dataBase64: processed.base64Raw },
        ]);
      }
    }
    e.target.value = '';
  };

  const handleEvaluateCopy = async () => {
    if (!paper) return;
    setEvaluating(true);
    try {
      const res = await evaluateExamCopyViaApi({
        targetExam: preferences.targetExam,
        subjectName: subjectObj?.name || preferences.targetExam,
        sectionB: paper.sectionB,
        digitalAnswers,
        uploadedPages,
        pyqContext: pyqContextText,
        thinkingMode,
      });
      setEvaluation(res);
      setSectionASubmitted(true);
      setTimerRunning(false);
      showToast('Certified Copy Evaluation completed!', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Evaluation failed', 'error');
    } finally {
      setEvaluating(false);
    }
  };

  const sectionAScore = useMemo(() => {
    if (!paper || paper.sectionA.length === 0) return { scored: 0, max: 0, correct: 0, wrong: 0, attempted: 0 };
    let scored = 0;
    let max = 0;
    let correct = 0;
    let wrong = 0;
    let attempted = 0;
    paper.sectionA.forEach((q, idx) => {
      const marks = q.marks || 1;
      max += marks;
      const chosen = mcqAnswers[idx];
      if (!chosen) return;
      attempted += 1;
      if (chosen === q.correctAnswer) {
        scored += marks;
        correct += 1;
      } else {
        wrong += 1;
        if (negativeMarking) scored -= marks * 0.25;
      }
    });
    return { scored: Math.max(0, Math.round(scored * 100) / 100), max, correct, wrong, attempted };
  }, [paper, mcqAnswers, negativeMarking]);

  const sectionBScore = useMemo(() => {
    if (!evaluation) return null;
    const awarded = evaluation.evaluations.reduce((s, e) => s + (Number(e.marksAwarded) || 0), 0);
    const max = evaluation.evaluations.reduce((s, e) => s + (Number(e.maxMarks) || 0), 0);
    return {
      awarded: Math.round(awarded * 100) / 100,
      max: Math.round(max * 100) / 100,
    };
  }, [evaluation]);

  const canRevealSectionA = examMode === 'practice' || sectionASubmitted;

  const handleSaveToLibrary = (alsoOpenInCanvas = false) => {
    if (!paper) return;
    const subLabel = subjectObj ? `${subjectObj.code} — ${subjectObj.name}` : preferences.targetExam;
    const html = buildExamResourceHtml(paper, evaluation, subLabel);
    let targetId = savedResourceId;
    if (!targetId) {
      const created = addResource({
        title: paper.title || `${subLabel} Mock Paper`,
        kind: 'doc',
        url: '',
        subjectId: subjectObj?.id || '',
        topicId: selectedTopicIds[0] || '',
        pinned: false,
        tags: ['exam-studio', 'mock-paper'],
        extractedText: html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(),
        dataUrl: `data:text/html;charset=utf-8,${encodeURIComponent(html)}`,
      });
      targetId = created.id;
      setSavedResourceId(created.id);
      showToast('Mock Paper saved to Resource Library', 'success');
    }
    if (alsoOpenInCanvas && targetId) {
      openInCanvas({
        kind: 'doc',
        entityId: targetId,
        title: paper.title || `${subLabel} Mock Paper`,
        subjectId: subjectObj?.id || '',
        topicId: selectedTopicIds[0] || '',
        targetPane: 'active',
      });
    }
  };

  const toggleFlag = (key: string) => {
    setFlaggedKeys((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const jumpToQuestion = (key: string) => {
    setActiveQuestionKey(key);
    document.getElementById(`exam-q-${key}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const readinessStats = useMemo(() => {
    if (!paper) return { totalQ: 0, answeredQ: 0, flaggedQ: 0, avgSecPerQ: 0 };
    const totalQ = paper.sectionA.length + paper.sectionB.length;
    const answeredA = paper.sectionA.filter((_, idx) => Boolean(mcqAnswers[idx])).length;
    const answeredB = paper.sectionB.filter((_, idx) => Boolean((digitalAnswers[String(idx)] || '').trim())).length;
    const answeredQ = answeredA + answeredB;
    const flaggedQ = Object.values(flaggedKeys).filter(Boolean).length;
    const totalSpent = Object.values(questionTimeSec).reduce((s, n) => s + (n || 0), 0);
    const avgSecPerQ = answeredQ > 0 ? Math.round(totalSpent / answeredQ) : 0;
    return { totalQ, answeredQ, flaggedQ, avgSecPerQ };
  }, [paper, mcqAnswers, digitalAnswers, flaggedKeys, questionTimeSec]);

  return (
    <div className="space-y-5 text-[var(--theme-text-primary)]">
      {/* Stage 1: Exam Paper Configuration Studio */}
      <form
        onSubmit={handleSynthesizePaper}
        className="rounded-2xl border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] p-4 md:p-5 space-y-4 shadow-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display font-bold text-base">
              Exam Studio Pro — Mock Synthesizer &amp; Certified Copy Examiner
            </h2>
            <p className="text-xs text-[var(--theme-text-muted)]">
              Build calibrated Section A + Section B papers from syllabus chapters and sources, run timed mocks, and evaluate handwritten or typed copies.
            </p>
          </div>
          <label className="inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer">
            <input
              type="checkbox"
              checked={negativeMarking}
              onChange={(e) => setNegativeMarking(e.target.checked)}
              className="cursor-pointer"
            />
            <span>-25% Negative Marking (Section A)</span>
          </label>
        </div>

        {/* Core Controls Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 text-xs">
          <label className="block space-y-1">
            <span className="block font-semibold text-[var(--theme-text-muted)]">Subject</span>
            <select
              value={subjectId}
              onChange={(e) => {
                setSubjectId(e.target.value);
                setSelectedTopicIds([]);
              }}
              className="w-full px-2.5 py-2 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-xs font-medium cursor-pointer"
            >
              {(subjects.length === 0 || !subjectId) && (
                <option value="">General / All Topics</option>
              )}
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code} — {s.name}
                </option>
              ))}
            </select>
          </label>

          <div className="space-y-1">
            <span className="block font-semibold text-[var(--theme-text-muted)]">Total Marks (15–150)</span>
            <div className="flex items-center gap-1.5">
              <select
                aria-label="Total marks preset"
                data-testid="exam-marks-select"
                value={(MARK_PRESETS as readonly number[]).includes(totalMarks) ? totalMarks : 'custom'}
                onChange={(e) => {
                  if (e.target.value !== 'custom') {
                    setTotalMarks(Number(e.target.value));
                  }
                }}
                className="flex-1 min-w-0 px-2 py-2 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-xs font-medium cursor-pointer tabular-nums"
              >
                {MARK_PRESETS.map((m) => (
                  <option key={m} value={m}>
                    {m} Marks
                  </option>
                ))}
                {!(MARK_PRESETS as readonly number[]).includes(totalMarks) && (
                  <option value="custom">{totalMarks}M</option>
                )}
              </select>
              <NumericDraftInput
                aria-label="Custom marks"
                data-testid="exam-marks-input"
                min={15}
                max={150}
                fallback={50}
                value={totalMarks}
                onValueChange={(next) => setTotalMarks(next)}
                className="w-16 px-2 py-2 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-xs font-mono font-semibold text-center"
              />
            </div>
          </div>

          <label className="block space-y-1">
            <span className="block font-semibold text-[var(--theme-text-muted)]">MCQ : Descriptive</span>
            <select
              value={ratio}
              onChange={(e) => setRatio(e.target.value)}
              className="w-full px-2.5 py-2 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-xs font-medium cursor-pointer"
            >
              {RATIO_PRESETS.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1">
            <span className="block font-semibold text-[var(--theme-text-muted)]">Paper Scope</span>
            <select
              value={examModel}
              onChange={(e) => setExamModel(e.target.value as 'full' | 'chapter')}
              className="w-full px-2.5 py-2 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-xs font-medium cursor-pointer"
            >
              <option value="full">Full Mock Paper</option>
              <option value="chapter">Chapter / Topic Test</option>
            </select>
          </label>

          <label className="block space-y-1">
            <span className="block font-semibold text-[var(--theme-text-muted)]">Reasoning Depth</span>
            <select
              value={thinkingMode}
              onChange={(e) => setThinkingMode(e.target.value as AiThinkingMode)}
              className="w-full px-2.5 py-2 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-xs font-medium cursor-pointer"
            >
              <option value="auto">Balanced</option>
              <option value="deep">Deep Examiner</option>
              <option value="fast">Fast</option>
            </select>
          </label>
        </div>

        {/* Multi-topic selector chips */}
        {subjectTopics.length > 0 && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="font-semibold text-[var(--theme-text-muted)]">
                Chapter Focus ({selectedTopicIds.length > 0 ? `${selectedTopicIds.length} selected` : 'All chapters'})
              </span>
              {selectedTopicIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedTopicIds([])}
                  className="text-indigo-500 hover:underline font-semibold cursor-pointer"
                >
                  Clear selection
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
              {subjectTopics.map((t) => {
                const active = selectedTopicIds.includes(t.id);
                return (
                  <button
                    key={t.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleTopicChip(t.id)}
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium cursor-pointer transition-colors ${
                      active
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-[var(--theme-bg-elevated)] text-[var(--theme-text-secondary)] border-[var(--theme-border)] hover:border-indigo-400'
                    }`}
                  >
                    {t.chapter}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Difficulty Calibration + Reference Grounding */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[var(--theme-border)]">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold text-[var(--theme-text-muted)] mr-1">Difficulty:</span>
            {DIFFICULTY_PRESETS.map((preset) => {
              const active = difficulty === preset.value;
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setDifficulty(preset.value)}
                  className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors ${
                    active
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-[var(--theme-bg-elevated)] text-[var(--theme-text-secondary)] border-[var(--theme-border)] hover:border-indigo-400'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <input
              ref={sourceFileRef}
              type="file"
              multiple
              accept=".pdf,.txt,.md,.csv,.png,.jpg,.jpeg"
              onChange={handleUploadExamSources}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => sourceFileRef.current?.click()}
              disabled={uploadingSource}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-[11px] font-semibold hover:border-indigo-400 cursor-pointer"
            >
              <Paperclip className="w-3 h-3 text-indigo-500" />
              {uploadingSource ? 'Reading...' : 'Attach Syllabus/PYQ PDF'}
            </button>
            <button
              type="button"
              onClick={handleAttachSubjectLibrarySources}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-[11px] font-semibold hover:border-emerald-400 cursor-pointer"
            >
              <BookMarked className="w-3 h-3 text-emerald-500" /> Include Subject Library
            </button>
          </div>
        </div>

        {examSources.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {examSources.map((src) => (
              <span
                key={src.id}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-[11px]"
              >
                <FileText className="w-3 h-3 text-indigo-500" />
                <span className="max-w-[180px] truncate">{src.title}</span>
                <button
                  type="button"
                  aria-label={`Remove ${src.title}`}
                  onClick={() => setExamSources((prev) => prev.filter((x) => x.id !== src.id))}
                  className="text-[var(--theme-text-muted)] hover:text-rose-500 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </span>
            ))}
          </div>
        )}

        {/* Custom focus + Submit */}
        <div className="flex flex-col sm:flex-row gap-2 text-xs">
          <input
            type="text"
            value={focusTopics}
            onChange={(e) => setFocusTopics(e.target.value)}
            placeholder="Custom focus directives (e.g. emphasize Sec 139 exceptions, consolidation workings)..."
            className="flex-1 px-3 py-2 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)]"
          />
          <button
            type="submit"
            data-testid="exam-synthesize-btn"
            disabled={synthesizing}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <Sparkles className={`w-4 h-4 ${synthesizing ? 'animate-spin' : ''}`} />
            {synthesizing ? 'Synthesizing Paper...' : 'Synthesize Mock Paper'}
          </button>
        </div>
      </form>

      {/* Stage 2: Live Interactive Exam Workspace */}
      {paper && (
        <div className="space-y-4">
          {/* Exam Workspace Header: Timer, Mode Toggle, Scores, Export & Save */}
          <div className="rounded-2xl border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="font-display font-bold text-base truncate">{paper.title}</h3>
                <p className="text-xs text-[var(--theme-text-muted)] tabular-nums">
                  Section A: {paper.sectionA.length} Objective Items · Section B: {paper.sectionB.length} Descriptive Questions
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {/* Live Countdown Exam Timer */}
                <div
                  data-testid="exam-timer-widget"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-xs"
                >
                  <Clock className={`w-3.5 h-3.5 ${timerRunning ? 'text-indigo-500 animate-pulse' : 'text-[var(--theme-text-muted)]'}`} />
                  <span className="font-mono font-bold tabular-nums">{formatTimerClock(secondsLeft)}</span>
                  <button
                    type="button"
                    aria-label={timerRunning ? 'Pause exam timer' : 'Start exam timer'}
                    onClick={() => setTimerRunning((v) => !v)}
                    className="p-1 rounded hover:bg-[var(--theme-bg-surface)] cursor-pointer"
                  >
                    {timerRunning ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                  </button>
                  <button
                    type="button"
                    aria-label="Reset exam timer"
                    onClick={() => {
                      setTimerRunning(false);
                      setSecondsLeft(Math.max(15 * 60, Math.round(totalMarks * 1.8 * 60)));
                    }}
                    className="p-1 rounded hover:bg-[var(--theme-bg-surface)] cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                  </button>
                </div>

                {/* Practice vs Exam Mode Toggle */}
                <div className="inline-flex items-center p-0.5 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-[11px]">
                  <button
                    type="button"
                    onClick={() => setExamMode('practice')}
                    className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${
                      examMode === 'practice'
                        ? 'bg-indigo-600 text-white'
                        : 'text-[var(--theme-text-secondary)]'
                    }`}
                  >
                    Practice
                  </button>
                  <button
                    type="button"
                    onClick={() => setExamMode('exam')}
                    className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${
                      examMode === 'exam'
                        ? 'bg-indigo-600 text-white'
                        : 'text-[var(--theme-text-secondary)]'
                    }`}
                  >
                    Timed Exam
                  </button>
                </div>
              </div>
            </div>

            {/* Unified Action & Score Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--theme-border)]">
              <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums">
                {paper.sectionA.length > 0 && (
                  <span className="px-2.5 py-1 rounded-lg bg-[var(--theme-bg-elevated)] border border-[var(--theme-border)] font-semibold">
                    {canRevealSectionA
                      ? `Sec A: ${sectionAScore.scored}/${sectionAScore.max} (${sectionAScore.correct}✓ · ${sectionAScore.wrong}✗)`
                      : `Sec A: ${sectionAScore.attempted}/${paper.sectionA.length} answered (Hidden until submit)`}
                  </span>
                )}
                {sectionBScore && (
                  <span className="px-2.5 py-1 rounded-lg bg-emerald-600/15 border border-emerald-500/40 text-emerald-600 dark:text-emerald-300 font-bold">
                    Sec B: {sectionBScore.awarded}/{sectionBScore.max} · Total:{' '}
                    {Math.round((sectionAScore.scored + sectionBScore.awarded) * 100) / 100}/
                    {sectionAScore.max + sectionBScore.max}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {examMode === 'exam' && paper.sectionA.length > 0 && !sectionASubmitted && (
                  <button
                    type="button"
                    onClick={() => setSectionASubmitted(true)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold cursor-pointer"
                  >
                    Submit Objective Section
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleSaveToLibrary(false)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-xs font-semibold hover:border-indigo-400 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5 text-indigo-500" />
                  {savedResourceId ? 'Saved in Library' : 'Save Paper'}
                </button>
                <button
                  type="button"
                  onClick={() => handleSaveToLibrary(true)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-xs font-semibold hover:border-indigo-400 cursor-pointer"
                >
                  <Layers className="w-3.5 h-3.5 text-indigo-500" /> Open in Canvas
                </button>
                <button
                  type="button"
                  onClick={() =>
                    exportExamPaperToPdf({
                      paper,
                      subjectName: subjectObj ? `${subjectObj.code} — ${subjectObj.name}` : 'All Subjects',
                      targetExam: preferences.targetExam || 'Exam Studio Pro',
                      evaluation,
                    })
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-xs font-semibold hover:border-indigo-400 cursor-pointer"
                >
                  <FileDown className="w-3.5 h-3.5 text-emerald-500" /> Export PDF
                </button>
              </div>
            </div>

            {/* Interactive Question Navigator Palette + Readiness Strip */}
            <div className="pt-2 border-t border-[var(--theme-border)] space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="font-semibold text-[var(--theme-text-muted)] mr-0.5">Navigator:</span>
                  {(['all', 'flagged', 'unanswered'] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setNavFilter(mode)}
                      className={`px-2 py-0.5 rounded-md border font-semibold cursor-pointer capitalize ${
                        navFilter === mode
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-[var(--theme-text-secondary)]'
                      }`}
                    >
                      {mode}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-2 font-mono text-[11px] text-[var(--theme-text-muted)] tabular-nums">
                  <span>
                    Readiness: {readinessStats.totalQ > 0 ? Math.round((readinessStats.answeredQ / readinessStats.totalQ) * 100) : 0}%
                  </span>
                  <span>·</span>
                  <span>Flagged: {readinessStats.flaggedQ}</span>
                  <span>·</span>
                  <span>Avg: {readinessStats.avgSecPerQ}s/Q</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {paper.sectionA.map((_, idx) => {
                  const key = `A-${idx}`;
                  const flagged = Boolean(flaggedKeys[key]);
                  const answered = Boolean(mcqAnswers[idx]);
                  if (navFilter === 'flagged' && !flagged) return null;
                  if (navFilter === 'unanswered' && answered) return null;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => jumpToQuestion(key)}
                      className={`px-2 py-0.5 rounded-md border text-[11px] font-mono font-semibold tabular-nums cursor-pointer ${
                        activeQuestionKey === key ? 'ring-2 ring-indigo-500 ' : ''
                      }${
                        flagged
                          ? 'border-amber-500 bg-amber-500/15 text-amber-500'
                          : answered
                          ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-500'
                          : 'border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-[var(--theme-text-muted)]'
                      }`}
                    >
                      A{idx + 1}
                    </button>
                  );
                })}
                {paper.sectionB.map((_, idx) => {
                  const key = `B-${idx}`;
                  const flagged = Boolean(flaggedKeys[key]);
                  const answered = Boolean((digitalAnswers[String(idx)] || '').trim());
                  if (navFilter === 'flagged' && !flagged) return null;
                  if (navFilter === 'unanswered' && answered) return null;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => jumpToQuestion(key)}
                      className={`px-2 py-0.5 rounded-md border text-[11px] font-mono font-semibold tabular-nums cursor-pointer ${
                        activeQuestionKey === key ? 'ring-2 ring-indigo-500 ' : ''
                      }${
                        flagged
                          ? 'border-amber-500 bg-amber-500/15 text-amber-500'
                          : answered
                          ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-500'
                          : 'border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-[var(--theme-text-muted)]'
                      }`}
                    >
                      B{idx + 1}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Section A Objective OMR */}
          {paper.sectionA.length > 0 && (
            <div className="space-y-3">
              <h4 className="font-display font-bold text-sm">
                Section A — Objective / Case Scenario MCQs
              </h4>
              {paper.sectionA.map((q, idx) => {
                const key = `A-${idx}`;
                const chosen = mcqAnswers[idx];
                const answered = Boolean(chosen);
                const flagged = Boolean(flaggedKeys[key]);
                const elapsed = questionTimeSec[key] || 0;
                return (
                  <div
                    id={`exam-q-${key}`}
                    key={`sa-${idx}`}
                    onClick={() => setActiveQuestionKey(key)}
                    className={`rounded-xl border bg-[var(--theme-bg-surface)] p-4 space-y-2.5 text-xs ${
                      activeQuestionKey === key ? 'border-indigo-500/70' : 'border-[var(--theme-border)]'
                    }`}
                  >
                    {q.caseScenario && (
                      <div className="p-2.5 rounded-lg bg-[var(--theme-bg-elevated)] italic text-[var(--theme-text-secondary)]">
                        {q.caseScenario}
                      </div>
                    )}
                    <div className="flex items-start justify-between gap-2 font-semibold text-sm">
                      <span>Q{idx + 1}. {q.question}</span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {elapsed > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-[var(--theme-bg-elevated)] border border-[var(--theme-border)] font-mono text-[10px] text-[var(--theme-text-muted)] tabular-nums">
                            {elapsed}s
                          </span>
                        )}
                        <button
                          type="button"
                          aria-label={`Flag A${idx + 1} for review`}
                          aria-pressed={flagged}
                          onClick={() => toggleFlag(key)}
                          className={`p-1 rounded border cursor-pointer ${
                            flagged
                              ? 'border-amber-500 bg-amber-500/15 text-amber-500'
                              : 'border-[var(--theme-border)] text-[var(--theme-text-muted)] hover:border-amber-400'
                          }`}
                        >
                          <Flag className="w-3 h-3" />
                        </button>
                        <span className="px-2 py-0.5 rounded bg-[var(--theme-bg-elevated)] border border-[var(--theme-border)] font-mono text-[11px] tabular-nums">
                          {q.marks}M
                        </span>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {q.options.map((opt) => {
                        const isSelected = chosen === opt;
                        const isCorrect = opt === q.correctAnswer;
                        let cls = 'border-[var(--theme-border)] bg-[var(--theme-bg-elevated)]/40 hover:border-indigo-400';
                        if (canRevealSectionA && answered) {
                          if (isSelected && isCorrect) {
                            cls = 'border-emerald-500 bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 font-bold';
                          } else if (isSelected && !isCorrect) {
                            cls = 'border-rose-500 bg-rose-500/15 text-rose-600 dark:text-rose-300 font-bold';
                          } else if (isCorrect) {
                            cls = 'border-emerald-400 bg-emerald-500/10';
                          }
                        } else if (isSelected) {
                          cls = 'border-indigo-600 bg-indigo-600/15 font-semibold';
                        }
                        return (
                          <button
                            key={opt}
                            type="button"
                            onClick={() => {
                              setActiveQuestionKey(key);
                              setMcqAnswers((prev) => ({ ...prev, [idx]: opt }));
                            }}
                            className={`text-left px-3 py-2 rounded-lg border cursor-pointer transition-colors ${cls}`}
                          >
                            {opt}
                          </button>
                        );
                      })}
                    </div>
                    {canRevealSectionA && answered && (
                      <div className="p-2.5 rounded-lg bg-indigo-500/10 border border-indigo-500/25 text-[var(--theme-text-secondary)]">
                        <strong>Solution:</strong> {q.explanation}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Section B Descriptive Answer Sheet + Collapsible Step-Marking Rubric */}
          {paper.sectionB.length > 0 && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="font-display font-bold text-sm">
                  Section B — Descriptive Answers &amp; Step-Marking Rubrics
                </h4>
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-xs font-semibold cursor-pointer hover:border-indigo-400">
                  <Upload className="w-3.5 h-3.5 text-indigo-500" />
                  <span>Upload Handwritten Pages ({uploadedPages.length})</span>
                  <input
                    type="file"
                    multiple
                    accept=".png,.jpg,.jpeg,.webp,.pdf"
                    onChange={handleUploadAnswerPages}
                    className="hidden"
                  />
                </label>
              </div>

              {uploadedPages.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {uploadedPages.map((p, i) => (
                    <span
                      key={`${p.name}-${i}`}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--theme-bg-surface)] border border-[var(--theme-border)] text-xs"
                    >
                      <FileText className="w-3.5 h-3.5 text-indigo-500" />
                      <span>{p.name}</span>
                      <button
                        type="button"
                        aria-label={`Remove ${p.name}`}
                        onClick={() => setUploadedPages((prev) => prev.filter((_, idx) => idx !== i))}
                        className="text-[var(--theme-text-muted)] hover:text-rose-500 cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}

              {paper.sectionB.map((q, idx) => {
                const key = `B-${idx}`;
                const flagged = Boolean(flaggedKeys[key]);
                const rubricOpen = Boolean(expandedRubrics[idx]);
                const elapsed = questionTimeSec[key] || 0;
                return (
                  <div
                    id={`exam-q-${key}`}
                    key={`sb-${idx}`}
                    onClick={() => setActiveQuestionKey(key)}
                    className={`rounded-xl border bg-[var(--theme-bg-surface)] p-4 space-y-2.5 text-xs ${
                      activeQuestionKey === key ? 'border-indigo-500/70' : 'border-[var(--theme-border)]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2 font-semibold text-sm">
                      <span>{q.qNumber}. {q.question}</span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {elapsed > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-[var(--theme-bg-elevated)] border border-[var(--theme-border)] font-mono text-[10px] text-[var(--theme-text-muted)] tabular-nums">
                            {elapsed}s
                          </span>
                        )}
                        <button
                          type="button"
                          aria-label={`Flag B${idx + 1} for review`}
                          aria-pressed={flagged}
                          onClick={() => toggleFlag(key)}
                          className={`p-1 rounded border cursor-pointer ${
                            flagged
                              ? 'border-amber-500 bg-amber-500/15 text-amber-500'
                              : 'border-[var(--theme-border)] text-[var(--theme-text-muted)] hover:border-amber-400'
                          }`}
                        >
                          <Flag className="w-3 h-3" />
                        </button>
                        <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-500 font-mono text-[11px] tabular-nums">
                          {q.marks} Marks
                        </span>
                      </div>
                    </div>

                    <textarea
                      rows={4}
                      value={digitalAnswers[String(idx)] || ''}
                      onFocus={() => setActiveQuestionKey(key)}
                      onChange={(e) =>
                        setDigitalAnswers((prev) => ({ ...prev, [String(idx)]: e.target.value }))
                      }
                      placeholder="Type structured working notes, statutory sections, and conclusion (or attach handwritten pages above)..."
                      className="w-full px-3 py-2 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-xs"
                    />

                    <div>
                      <button
                        type="button"
                        aria-expanded={rubricOpen}
                        onClick={() => setExpandedRubrics((prev) => ({ ...prev, [idx]: !prev[idx] }))}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-500 hover:underline cursor-pointer"
                      >
                        {rubricOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                        {rubricOpen ? 'Hide Step-Marking Rubric & Model Solution' : 'Reveal Step-Marking Rubric & Model Solution'}
                      </button>

                      {rubricOpen && (
                        <div className="mt-2 p-3 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] space-y-2">
                          {q.stepMarkingRubric && q.stepMarkingRubric.length > 0 && (
                            <div className="space-y-1">
                              <div className="font-bold text-[11px] uppercase tracking-wide text-indigo-500">
                                Step-Wise Marking Allocation
                              </div>
                              <ul className="space-y-1">
                                {q.stepMarkingRubric.map((step, sIdx) => (
                                  <li key={sIdx} className="flex items-start justify-between gap-2">
                                    <span>{step.step}</span>
                                    <span className="font-mono font-bold text-emerald-500 shrink-0 tabular-nums">
                                      +{step.marks}M
                                    </span>
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}
                          <div>
                            <div className="font-bold text-[11px] uppercase tracking-wide text-emerald-500 mb-1">
                              Suggested RTI Model Solution
                            </div>
                            <p className="leading-relaxed whitespace-pre-wrap text-[var(--theme-text-secondary)]">
                              {q.suggestedSolution}
                            </p>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={evaluating}
                  onClick={handleEvaluateCopy}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm disabled:opacity-50 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  {evaluating ? 'Evaluating Copy Step-by-Step...' : 'Submit for Certified Copy Evaluation'}
                </button>
              </div>
            </div>
          )}

          {/* Stage 3: Certified Copy Evaluation Output */}
          {evaluation && (
            <div className="rounded-2xl border border-emerald-500/40 bg-[var(--theme-bg-surface)] p-5 space-y-4">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  <ClipboardCheck className="w-5 h-5 text-emerald-500" />
                  <h4 className="font-display font-bold text-base">RTI Examiner Evaluation Report</h4>
                </div>
                {sectionBScore && (
                  <span className="px-3 py-1 rounded-lg bg-emerald-500/15 text-emerald-500 font-mono text-xs font-bold tabular-nums">
                    Grand Total: {Math.round((sectionAScore.scored + sectionBScore.awarded) * 100) / 100} /{' '}
                    {sectionAScore.max + sectionBScore.max}
                  </span>
                )}
              </div>
              <p className="text-xs text-[var(--theme-text-secondary)] leading-relaxed">
                {evaluation.overallFeedback}
              </p>

              <div className="space-y-3">
                {evaluation.evaluations.map((ev, i) => (
                  <div
                    key={`ev-${i}`}
                    className="rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)]/40 p-4 space-y-2 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-sm">{ev.qNumber}</span>
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-500 font-mono font-bold tabular-nums">
                        <CheckCircle2 className="w-3.5 h-3.5" /> {ev.marksAwarded} / {ev.maxMarks}
                      </span>
                    </div>
                    <p className="text-[var(--theme-text-secondary)]">
                      <strong>Examiner Remarks:</strong> {ev.examinerRemarks}
                    </p>
                    {ev.annotatedAnswerHtml && (
                      <div
                        className="p-3 rounded-lg bg-[var(--theme-bg-surface)] border border-[var(--theme-border)] prose prose-sm dark:prose-invert max-w-none"
                        dangerouslySetInnerHTML={{
                          __html: sanitizeNoteHtml(renderInlineMathString(ev.annotatedAnswerHtml)),
                        }}
                      />
                    )}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-2 pt-1 text-[11px]">
                      {ev.presentationDiagnostic && (
                        <div className="p-2 rounded bg-indigo-500/10 border border-indigo-500/20">
                          <strong>Presentation:</strong> {ev.presentationDiagnostic}
                        </div>
                      )}
                      {ev.citationDiagnostic && (
                        <div className="p-2 rounded bg-amber-500/10 border border-amber-500/20">
                          <strong>Citations:</strong> {ev.citationDiagnostic}
                        </div>
                      )}
                      {(ev.remedyDiagnostic || ev.improvementTip) && (
                        <div className="p-2 rounded bg-emerald-500/10 border border-emerald-500/20">
                          <strong>Remedy:</strong> {ev.remedyDiagnostic || ev.improvementTip}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
