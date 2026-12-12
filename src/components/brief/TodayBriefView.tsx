import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlarmClock,
  AlertTriangle,
  BarChart3,
  BookOpen,
  CalendarCheck,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Compass,
  FilePlus2,
  Flame,
  FolderOpen,
  Layers,
  ListChecks,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Target,
  Zap,
} from 'lucide-react';
import type { Chart as ChartInstance } from 'chart.js';
import { useStudy } from '../../context/StudyContext';
import {
  buildConsistencyHeatmap,
  computeReadinessScore,
  computeSyllabusTelemetry,
  getResourceCountsSummary,
} from '../../lib/dashboardHelpers';
import { addDaysISO, buildDailyBrief, formatLocalDateISO } from '../../lib/scheduler';
import { getSubjectColorTheme } from '../../lib/subjectColors';
import { computeQuestStats } from '../../lib/canvasQuestEngine';
import { getSectionMemory, patchSectionMemory } from '../../lib/sectionMemory';
import { resolveResourceToCanvasTarget } from '../../lib/studyStudioEngine';
import { useScrollMemory } from '../../lib/useScrollMemory';

type RadarFilter = 'all' | 'revisions' | 'study' | 'weak' | 'upcoming';
type VaultTab = 'notes' | 'docs' | 'cards' | 'mcqs';

const SUBJECT_BAR_COLORS = [
  '#6366f1',
  '#10b981',
  '#f59e0b',
  '#f43f5e',
  '#06b6d4',
  '#8b5cf6',
];

export function TodayBriefView() {
  const {
    subjects,
    topics,
    scheduleConfig,
    notes,
    resources,
    a4Sheets,
    flashcards,
    mcqs,
    canvasWorkspace,
    preferences,
    setActiveSection,
    setSelectedNoteId,
    setSelectedFlashcardDeckId,
    setSelectedMcqDeckId,
    toggleTopicComplete,
    logTopicRevision,
    snoozeTopicNextRevision,
    rebalanceOverdue,
    launchTodayInCanvas,
    openTopicAllResourcesInCanvas,
    openInCanvas,
    launchQuestStepInCanvas,
    setActiveQuestId,
    createNote,
    saveScratchpad,
    exportScratchpadToNote,
    updateDailyTimeBudget,
    autoFitDailyTimeBudget,
    resetDailyTimeBudget,
    logStudyPulse,
    quickStartBackgroundFocus,
    setSettingsModalOpen,
    showToast,
  } = useStudy();

  const [today, setToday] = useState<string>(() => formatLocalDateISO());

  // Refresh local date automatically across midnight or when waking tablet from sleep
  useEffect(() => {
    const syncDate = () => {
      const current = formatLocalDateISO();
      setToday((prev) => (prev === current ? prev : current));
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') syncDate();
    };
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      syncDate();
    }, 300_000);
    window.addEventListener('focus', syncDate);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', syncDate);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  const initialBriefMem = useRef(getSectionMemory().brief).current;
  const [radarFilter, setRadarFilter] = useState<RadarFilter>(initialBriefMem.radarFilter);
  const [vaultTab, setVaultTab] = useState<VaultTab>(initialBriefMem.vaultTab);
  const [selectedHeatmapDay, setSelectedHeatmapDay] = useState<string>(
    initialBriefMem.selectedHeatmapDay || today
  );
  const [chartsExpanded, setChartsExpanded] = useState(initialBriefMem.chartsExpanded);

  const briefScrollRef = useRef<HTMLDivElement | null>(null);
  useScrollMemory(briefScrollRef, 'brief:main');

  useEffect(() => {
    patchSectionMemory('brief', {
      radarFilter,
      vaultTab,
      selectedHeatmapDay,
      chartsExpanded,
    });
  }, [radarFilter, vaultTab, selectedHeatmapDay, chartsExpanded]);

  const doughnutCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const weeklyBarCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const brief = useMemo(
    () => buildDailyBrief(topics, subjects, flashcards, scheduleConfig, today),
    [topics, subjects, flashcards, scheduleConfig, today]
  );

  const syllabusTelemetry = useMemo(
    () => computeSyllabusTelemetry(topics, subjects, scheduleConfig, today, preferences.targetEndDate),
    [topics, subjects, scheduleConfig, today, preferences.targetEndDate]
  );

  const readiness = useMemo(
    () => computeReadinessScore(topics, flashcards, mcqs, today),
    [topics, flashcards, mcqs, today]
  );

  const resourceCounts = useMemo(
    () => getResourceCountsSummary(notes, resources, a4Sheets),
    [notes, resources, a4Sheets]
  );

  const { cells: heatmapCells, currentStreak } = useMemo(
    () => buildConsistencyHeatmap(14, today, preferences.studyLogDates || {}, topics),
    [today, preferences.studyLogDates, topics]
  );

  const inspectedDay = heatmapCells.find((c) => c.dateISO === selectedHeatmapDay) || heatmapCells[heatmapCells.length - 1];

  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);

  const overdueRevCount = brief.revisionsOverdue.length;
  const dueTodayRevCount = brief.revisionsDueToday.length;
  const next7DaysRevCount = useMemo(() => {
    const plus7 = addDaysISO(today, 7);
    return topics.filter((t) => t.completed && t.revisionDates.some((d) => d > today && d <= plus7)).length;
  }, [topics, today]);

  const totalOverdueAll = overdueRevCount + brief.studyOverdue.length;

  // Priority Radar Items
  const radarItems = useMemo(() => {
    const revDue = [...brief.revisionsOverdue, ...brief.revisionsDueToday];
    const studyDue = [...brief.studyOverdue, ...brief.studyDueToday];
    const weakTopics = topics.filter(
      (t) => !t.completed && (t.weightage === 'A' || t.difficulty === 'hard')
    );
    const upcomingTopics = topics.filter((t) => !t.completed && t.assignedDate > today).slice(0, 6);

    if (radarFilter === 'revisions') return revDue.map((t) => ({ kind: 'rev' as const, topic: t }));
    if (radarFilter === 'study') return studyDue.map((t) => ({ kind: 'study' as const, topic: t }));
    if (radarFilter === 'weak') return weakTopics.map((t) => ({ kind: 'weak' as const, topic: t }));
    if (radarFilter === 'upcoming') return upcomingTopics.map((t) => ({ kind: 'upcoming' as const, topic: t }));

    const combined: Array<{ kind: 'rev' | 'study' | 'weak'; topic: (typeof topics)[number] }> = [];
    const seen = new Set<string>();
    for (const t of revDue) {
      if (!seen.has(t.id)) {
        seen.add(t.id);
        combined.push({ kind: 'rev', topic: t });
      }
    }
    for (const t of studyDue) {
      if (!seen.has(t.id)) {
        seen.add(t.id);
        combined.push({ kind: 'study', topic: t });
      }
    }
    if (combined.length === 0) {
      for (const t of weakTopics.slice(0, 4)) {
        combined.push({ kind: 'weak', topic: t });
      }
    }
    return combined;
  }, [brief, radarFilter, topics, today]);

  const budget = preferences.dailyTimeBudget || { lectures: 3, revision: 1.5, recall: 1, mock: 0.5 };
  const budgetTotal = Math.max(0.5, Number((budget.lectures + budget.revision + budget.recall + budget.mock).toFixed(1)));

  // Lazy-loaded Chart.js visual telemetry (loads chart.js chunk only when user expands charts)
  useEffect(() => {
    if (!chartsExpanded) return;

    let cancelled = false;
    let doughnutChart: ChartInstance | null = null;
    let barChart: ChartInstance | null = null;

    void import('chart.js').then(
      ({
        ArcElement,
        BarController,
        BarElement,
        CategoryScale,
        Chart,
        DoughnutController,
        Legend,
        LinearScale,
        Tooltip,
      }) => {
        if (cancelled) return;
        Chart.register(
          DoughnutController,
          ArcElement,
          BarController,
          BarElement,
          CategoryScale,
          LinearScale,
          Tooltip,
          Legend
        );

        if (doughnutCanvasRef.current) {
          const ctx = doughnutCanvasRef.current.getContext('2d');
          if (ctx) {
            const subjectHours = subjects.map((s) =>
              topics.filter((t) => t.subjectId === s.id).reduce((sum, t) => sum + (Number(t.hours) || 2), 0)
            );
            doughnutChart = new Chart(ctx, {
              type: 'doughnut',
              data: {
                labels: subjects.map((s) => s.code),
                datasets: [
                  {
                    data: subjectHours,
                    backgroundColor: subjects.map((_, idx) => SUBJECT_BAR_COLORS[idx % SUBJECT_BAR_COLORS.length]),
                    borderWidth: 0,
                  },
                ],
              },
              options: {
                responsive: true,
                maintainAspectRatio: false,
                cutout: '66%',
                plugins: {
                  legend: {
                    position: 'bottom',
                    labels: { boxWidth: 10, font: { size: 11 } },
                  },
                },
              },
            });
          }
        }

        if (weeklyBarCanvasRef.current) {
          const ctx = weeklyBarCanvasRef.current.getContext('2d');
          if (ctx) {
            const last7 = heatmapCells.slice(-7);
            barChart = new Chart(ctx, {
              type: 'bar',
              data: {
                labels: last7.map((c) => c.label),
                datasets: [
                  {
                    label: 'Focus Mins',
                    data: last7.map((c) => c.focusMinutes),
                    backgroundColor: '#6366f1',
                    borderRadius: 6,
                  },
                ],
              },
              options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: { legend: { display: false } },
                scales: {
                  y: { beginAtZero: true, ticks: { font: { size: 10 } } },
                  x: { ticks: { font: { size: 10 } } },
                },
              },
            });
          }
        }
      }
    );

    return () => {
      cancelled = true;
      doughnutChart?.destroy();
      barChart?.destroy();
    };
  }, [chartsExpanded, subjects, topics, heatmapCells]);

  const handleOpenTopicInCanvas = (topic: (typeof topics)[number]) => {
    openTopicAllResourcesInCanvas(topic.id);
  };

  return (
    <div ref={briefScrollRef} className="h-full overflow-y-auto px-4 md:px-6 py-5 space-y-5 max-w-[1440px] mx-auto">
      {/* 1. Executive Command Center Hero */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 md:p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setSettingsModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800 text-[11px] font-extrabold text-indigo-600 dark:text-indigo-300 cursor-pointer"
              >
                <Target className="w-3 h-3" /> {preferences.targetExam || 'Set Exam Goal'}
              </button>
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold ${
                  totalOverdueAll > 0
                    ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-300 border border-rose-200 dark:border-rose-800'
                    : 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                }`}
              >
                {totalOverdueAll > 0 ? <AlertTriangle className="w-3 h-3" /> : <CheckCircle2 className="w-3 h-3" />}
                {totalOverdueAll > 0 ? `${totalOverdueAll} Overdue Action${totalOverdueAll > 1 ? 's' : ''}` : 'On Track'}
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-[11px] font-bold text-amber-600 dark:text-amber-300">
                <Flame className="w-3 h-3" /> {currentStreak}d Streak
              </span>
            </div>
            <h2 className="font-display font-extrabold text-lg md:text-xl text-slate-900 dark:text-white">
              Executive Ranker Command Center
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {brief.studyDueToday.length} study topic(s) & {dueTodayRevCount + overdueRevCount} spaced revision(s) lined up today •{' '}
              {brief.flashcardsDueCount} active recall cards waiting.
            </p>
          </div>

          {/* 3 Telemetry Pills + 1-Click Command Launchers */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-center">
              <div className="text-[10px] font-bold uppercase text-slate-400">Countdown</div>
              <div className="text-sm font-extrabold text-indigo-600 dark:text-indigo-400 tabular-nums">
                {brief.nearestExamDays !== null ? `${brief.nearestExamDays}d` : '—'}
              </div>
            </div>
            <div className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-center">
              <div className="text-[10px] font-bold uppercase text-slate-400">Readiness</div>
              <div className="text-sm font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums">
                {readiness.score}%
              </div>
            </div>
            <div className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-center">
              <div className="text-[10px] font-bold uppercase text-slate-400">Today Focus</div>
              <div className="text-sm font-extrabold text-amber-600 dark:text-amber-400 tabular-nums">
                {preferences.pomodoroToday.minutes}m
              </div>
            </div>

            <button
              type="button"
              onClick={launchTodayInCanvas}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-cyan-600 text-white text-xs font-bold shadow-md cursor-pointer whitespace-nowrap"
            >
              <Layers className="w-3.5 h-3.5" /> Canvas Studies
            </button>
            <button
              type="button"
              onClick={() => {
                const n = createNote({ title: 'Quick Study Capture' });
                setSelectedNoteId(n.id);
                setActiveSection('notes');
              }}
              className="inline-flex items-center gap-1 px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold hover:border-indigo-400 cursor-pointer whitespace-nowrap"
            >
              <FilePlus2 className="w-3.5 h-3.5 text-blue-500" /> + Note
            </button>
            <button
              type="button"
              onClick={quickStartBackgroundFocus}
              className="inline-flex items-center gap-1 px-3 py-2.5 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/30 text-rose-600 dark:text-rose-300 text-xs font-bold cursor-pointer whitespace-nowrap"
            >
              <AlarmClock className="w-3.5 h-3.5" /> Quick Focus
            </button>
          </div>
        </div>
      </section>

      {/* 2. 4-Pillar Colourful Telemetry Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {/* Pillar 01: Syllabus Matrix */}
        <button
          type="button"
          onClick={() => setActiveSection('syllabus')}
          className="text-left rounded-2xl border border-slate-200 dark:border-slate-800 border-t-4 border-t-indigo-500 bg-white dark:bg-slate-900 p-4 space-y-2.5 hover:shadow-md transition-shadow cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-indigo-500">
              01. Syllabus Matrix
            </span>
            <span className="text-sm font-black tabular-nums">{syllabusTelemetry.overallCompletionPct}%</span>
          </div>
          <div className="grid grid-cols-3 gap-1.5 text-[10px] font-bold">
            {(['A', 'B', 'C'] as const).map((tier) => (
              <div key={tier} className="px-2 py-1 rounded-lg bg-slate-50 dark:bg-slate-800">
                <div className="text-slate-400">Cat {tier}</div>
                <div className="text-slate-800 dark:text-slate-100 tabular-nums">{syllabusTelemetry[tier].pct}%</div>
              </div>
            ))}
          </div>
          <div className="text-[11px] text-slate-500 tabular-nums">
            {syllabusTelemetry.pendingHours}h remaining • {syllabusTelemetry.requiredDailyPace}h/day req
          </div>
        </button>

        {/* Pillar 02: Revision Loop */}
        <button
          type="button"
          onClick={() => setActiveSection('syllabus')}
          className="text-left rounded-2xl border border-slate-200 dark:border-slate-800 border-t-4 border-t-emerald-500 bg-white dark:bg-slate-900 p-4 space-y-2.5 hover:shadow-md transition-shadow cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-500">
              02. Revision Loop
            </span>
            <span className="text-sm font-black tabular-nums">{dueTodayRevCount + overdueRevCount} due</span>
          </div>
          <div className="grid grid-cols-3 gap-1.5 text-[10px] font-bold">
            <div className="px-2 py-1 rounded-lg bg-rose-50 dark:bg-rose-950/40 text-rose-600">
              <div>Overdue</div>
              <div className="tabular-nums">{overdueRevCount}</div>
            </div>
            <div className="px-2 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600">
              <div>Today</div>
              <div className="tabular-nums">{dueTodayRevCount}</div>
            </div>
            <div className="px-2 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600">
              <div>Next 7d</div>
              <div className="tabular-nums">{next7DaysRevCount}</div>
            </div>
          </div>
          <div className="text-[11px] text-slate-500">Adaptive Ebbinghaus spacing active</div>
        </button>

        {/* Pillar 03: Notes & Resources */}
        <button
          type="button"
          onClick={() => setActiveSection('notes')}
          className="text-left rounded-2xl border border-slate-200 dark:border-slate-800 border-t-4 border-t-cyan-500 bg-white dark:bg-slate-900 p-4 space-y-2.5 hover:shadow-md transition-shadow cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-cyan-500">
              03. Notes & Vault
            </span>
            <span className="text-sm font-black tabular-nums">{resourceCounts.activeNotes} notes</span>
          </div>
          <div className="grid grid-cols-3 gap-1.5 text-[10px] font-bold">
            <div className="px-2 py-1 rounded-lg bg-slate-50 dark:bg-slate-800">
              <div className="text-slate-400">Docs</div>
              <div className="tabular-nums">{resourceCounts.totalDocs}</div>
            </div>
            <div className="px-2 py-1 rounded-lg bg-slate-50 dark:bg-slate-800">
              <div className="text-slate-400">Links</div>
              <div className="tabular-nums">{resourceCounts.totalLinks}</div>
            </div>
            <div className="px-2 py-1 rounded-lg bg-slate-50 dark:bg-slate-800">
              <div className="text-slate-400">A4 Pgs</div>
              <div className="tabular-nums">{resourceCounts.totalA4Pages}</div>
            </div>
          </div>
          <div className="text-[11px] text-slate-500">Linked A4 sheets & PDF annotations</div>
        </button>

        {/* Pillar 04: Recall & MCQ */}
        <button
          type="button"
          onClick={() => setActiveSection('practice')}
          className="text-left rounded-2xl border border-slate-200 dark:border-slate-800 border-t-4 border-t-amber-500 bg-white dark:bg-slate-900 p-4 space-y-2.5 hover:shadow-md transition-shadow cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-amber-500">
              04. Recall & MCQ
            </span>
            <span className="text-sm font-black tabular-nums">{readiness.mcqAccuracyPct}% acc</span>
          </div>
          <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-amber-500 to-emerald-500 transition-all duration-300"
              style={{ width: `${readiness.mcqAccuracyPct}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-[11px] text-slate-500 tabular-nums">
            <span>{readiness.dueCards}/{readiness.totalCards} cards due</span>
            <span>{readiness.totalMcqAttempted}/{readiness.totalMcqQuestions} Qs attempted</span>
          </div>
        </button>
      </section>

      {/* 3. Daily Time-Block Allocator + 14-Day Consistency Heatmap */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Time-Block Allocator */}
        <section className="lg:col-span-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="font-display font-bold text-sm">Daily Study Time-Block Allocator</h3>
              <p className="text-[11px] text-slate-500">
                Planned {budgetTotal}h / {scheduleConfig.dailyStudyHours}h daily capacity
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={autoFitDailyTimeBudget}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-600 text-white text-[11px] font-bold cursor-pointer"
              >
                <Zap className="w-3 h-3" /> Auto-Fit
              </button>
              <button
                type="button"
                aria-label="Reset Daily Time Budget"
                onClick={resetDailyTimeBudget}
                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Proportion Bar */}
          <div className="h-3 w-full rounded-full overflow-hidden flex bg-slate-100 dark:bg-slate-800">
            <div className="bg-indigo-500 h-full" style={{ width: `${(budget.lectures / budgetTotal) * 100}%` }} title="Lectures & First Study" />
            <div className="bg-emerald-500 h-full" style={{ width: `${(budget.revision / budgetTotal) * 100}%` }} title="Spaced Revision" />
            <div className="bg-pink-500 h-full" style={{ width: `${(budget.recall / budgetTotal) * 100}%` }} title="Flashcards & Active Recall" />
            <div className="bg-amber-500 h-full" style={{ width: `${(budget.mock / budgetTotal) * 100}%` }} title="MCQs & Mock Tests" />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            {([
              ['lectures', 'New Study / Lectures', 'text-indigo-500'],
              ['revision', 'Spaced Revisions', 'text-emerald-500'],
              ['recall', 'Active Recall Cards', 'text-pink-500'],
              ['mock', 'MCQs & Writing Practice', 'text-amber-500'],
            ] as const).map(([key, label, colorCls]) => (
              <label key={key} className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 space-y-1">
                <div className="flex items-center justify-between font-semibold">
                  <span className={colorCls}>{label}</span>
                  <span className="font-mono font-bold tabular-nums">{budget[key]}h</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={10}
                  step={0.5}
                  value={budget[key]}
                  onChange={(e) => updateDailyTimeBudget({ [key]: Number(e.target.value) })}
                  className="w-full accent-indigo-600"
                />
              </label>
            ))}
          </div>
        </section>

        {/* 14-Day Consistency Heatmap & Day Inspector */}
        <section className="lg:col-span-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="font-display font-bold text-sm">14-Day Consistency & Velocity Pulse</h3>
              <p className="text-[11px] text-slate-500">Click any tile to inspect focus minutes & completions</p>
            </div>
            <button
              type="button"
              onClick={() => logStudyPulse(30)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-[11px] font-bold cursor-pointer shrink-0"
            >
              <Plus className="w-3 h-3" /> Log Study Pulse
            </button>
          </div>

          <div className="grid grid-cols-7 gap-2">
            {heatmapCells.map((cell) => {
              const selected = inspectedDay?.dateISO === cell.dateISO;
              const tone =
                cell.intensity === 0
                  ? 'bg-slate-100 dark:bg-slate-800 text-slate-400'
                  : cell.intensity === 1
                    ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                    : cell.intensity === 2
                      ? 'bg-emerald-300 dark:bg-emerald-800 text-emerald-950 dark:text-emerald-100'
                      : cell.intensity === 3
                        ? 'bg-emerald-500 text-white'
                        : 'bg-indigo-600 text-white';
              return (
                <button
                  key={cell.dateISO}
                  type="button"
                  onClick={() => setSelectedHeatmapDay(cell.dateISO)}
                  className={`p-2 rounded-xl text-center transition-all cursor-pointer ${tone} ${
                    selected ? 'ring-2 ring-indigo-500 ring-offset-1 dark:ring-offset-slate-900' : ''
                  }`}
                >
                  <div className="text-[10px] font-bold tabular-nums">{cell.label}</div>
                  <div className="text-[11px] font-extrabold tabular-nums">{cell.focusMinutes}m</div>
                </button>
              );
            })}
          </div>

          {inspectedDay && (
            <div className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-bold text-indigo-600 dark:text-indigo-400">{inspectedDay.dateISO}</span>
              <span className="text-slate-600 dark:text-slate-300 tabular-nums">
                {inspectedDay.focusMinutes}m focus • {inspectedDay.completedTopics} completed •{' '}
                {inspectedDay.revisionsDone} revisions • {inspectedDay.checkins} check-in(s)
              </span>
            </div>
          )}
        </section>
      </div>

      {/* 4. Priority Radar + Pinned Scratchpad & Quick-Resume Vault */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Priority Action & Weak-Area Radar */}
        <section className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display font-bold text-sm">Priority Action & Weak-Area Radar</h3>
            <div className="flex items-center gap-1.5 flex-wrap">
              {([
                ['all', 'All'],
                ['revisions', 'Revisions'],
                ['study', 'Due Study'],
                ['weak', 'Weak ROI'],
                ['upcoming', 'Upcoming'],
              ] as Array<[RadarFilter, string]>).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setRadarFilter(id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                    radarFilter === id
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {label}
                </button>
              ))}
              {totalOverdueAll > 0 && (
                <button
                  type="button"
                  onClick={rebalanceOverdue}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-bold cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" /> Catch-Up
                </button>
              )}
            </div>
          </div>

          <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
            {radarItems.length === 0 ? (
              <div className="p-6 text-center rounded-xl border border-dashed border-slate-200 dark:border-slate-700 text-xs text-slate-500">
                No urgent items in this filter. Open Syllabus Matrix or launch Canvas Study.
              </div>
            ) : (
              radarItems.map(({ kind, topic }) => {
                const sub = subjectMap.get(topic.subjectId);
                return (
                  <div
                    key={`${kind}-${topic.id}`}
                    className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className={`text-[10px] font-extrabold uppercase px-1.5 py-0.5 rounded ${
                            kind === 'rev'
                              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : kind === 'study'
                                ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                                : 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                          }`}
                        >
                          {kind === 'rev' ? `Rev L${topic.revisionLevel + 1}` : kind === 'study' ? 'Study Due' : 'High-Yield'}
                        </span>
                        <span className="text-[11px] font-bold text-slate-500">{sub?.code}</span>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-700 font-semibold">
                          Cat {topic.weightage} • {topic.hours}h
                        </span>
                      </div>
                      <div className="font-semibold text-xs mt-1 truncate">{topic.chapter}</div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleOpenTopicInCanvas(topic)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-600 text-white text-[11px] font-bold cursor-pointer"
                      >
                        <Play className="w-3 h-3" /> Canvas
                      </button>
                      {kind === 'rev' ? (
                        <>
                          <button
                            type="button"
                            onClick={() => logTopicRevision(topic.id, 'good')}
                            className="px-2.5 py-1.5 rounded-lg border border-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold cursor-pointer"
                          >
                            Log Rev
                          </button>
                          <button
                            type="button"
                            onClick={() => snoozeTopicNextRevision(topic.id, 1)}
                            title="Snooze next revision by 1 day"
                            className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 text-[11px] font-semibold hover:border-indigo-400 cursor-pointer"
                          >
                            +1d
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => toggleTopicComplete(topic.id)}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-bold cursor-pointer"
                        >
                          Mark Done
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* Pinned Study Scratchpad + Quick-Resume Vault */}
        <section className="lg:col-span-5 space-y-4">
          {/* Scratchpad */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold uppercase tracking-wider text-amber-500">
                Pinned Study Scratchpad
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const n = exportScratchpadToNote();
                    setSelectedNoteId(n.id);
                    setActiveSection('notes');
                  }}
                  className="px-2 py-1 rounded-lg bg-indigo-600 text-white text-[11px] font-bold cursor-pointer"
                >
                  To Note
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const n = exportScratchpadToNote();
                    openInCanvas({ kind: 'note', entityId: n.id, title: n.title, targetPane: 'active' });
                  }}
                  className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-bold cursor-pointer"
                >
                  Canvas
                </button>
                <button
                  type="button"
                  onClick={() => {
                    saveScratchpad('');
                    showToast('Scratchpad cleared', 'info');
                  }}
                  className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] text-slate-500 cursor-pointer"
                >
                  Clear
                </button>
              </div>
            </div>
            <textarea
              rows={3}
              value={preferences.scratchpadText}
              onChange={(e) => saveScratchpad(e.target.value)}
              placeholder="Jot rapid exam reminders, formulas, or doubts here..."
              className="w-full rounded-xl border p-2.5 text-xs resize-none"
            />
          </div>

          {/* Quick-Resume Vault Feed */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold uppercase tracking-wider text-cyan-500">
                Quick-Resume Vault
              </span>
              <div className="flex items-center gap-1">
                {(['notes', 'docs', 'cards', 'mcqs'] as VaultTab[]).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setVaultTab(t)}
                    className={`px-2 py-0.5 rounded text-[11px] font-bold uppercase cursor-pointer ${
                      vaultTab === t ? 'bg-indigo-600 text-white' : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5 max-h-36 overflow-y-auto">
              {vaultTab === 'notes' &&
                (() => {
                  const activeNotes = notes
                    .filter((n) => !n.trashed)
                    .sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || b.updatedAt - a.updatedAt)
                    .slice(0, 4);
                  if (activeNotes.length === 0) {
                    return (
                      <div className="py-4 text-center text-xs text-slate-500">
                        No notes yet. Use Quick Capture or + Note above to start.
                      </div>
                    );
                  }
                  return activeNotes.map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => {
                        setSelectedNoteId(n.id);
                        setActiveSection('notes');
                      }}
                      className="w-full text-left px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-indigo-400 flex items-center justify-between gap-2 text-xs cursor-pointer"
                    >
                      <span className="truncate font-semibold">
                        {n.pinned ? '📌 ' : ''}
                        {n.title}
                      </span>
                      <span className="text-[10px] text-indigo-500 font-bold shrink-0">Open</span>
                    </button>
                  ));
                })()}
              {vaultTab === 'docs' &&
                (() => {
                  const recentDocs = [...resources]
                    .sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || b.createdAt - a.createdAt)
                    .slice(0, 4);
                  if (recentDocs.length === 0) {
                    return (
                      <div className="py-4 text-center text-xs text-slate-500">
                        No study resources saved yet.{' '}
                        <button
                          type="button"
                          onClick={() => setActiveSection('resources')}
                          className="text-indigo-600 dark:text-indigo-400 font-semibold hover:underline cursor-pointer"
                        >
                          Open Library
                        </button>
                      </div>
                    );
                  }
                  return recentDocs.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => {
                        const target = resolveResourceToCanvasTarget(r);
                        openInCanvas({
                          kind: target.kind,
                          entityId: target.entityId,
                          title: target.title,
                          url: target.url,
                          subjectId: r.subjectId,
                          topicId: r.topicId,
                          targetPane: 'active',
                        });
                      }}
                      className="w-full text-left px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-emerald-400 flex items-center justify-between gap-2 text-xs cursor-pointer"
                    >
                      <span className="truncate font-semibold flex items-center gap-1.5">
                        <FolderOpen className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                        {r.title}
                      </span>
                      <span className="text-[10px] uppercase text-emerald-600 font-bold shrink-0">{r.kind}</span>
                    </button>
                  ));
                })()}
              {vaultTab === 'cards' &&
                (flashcards.length === 0 ? (
                  <div className="py-4 text-center text-xs text-slate-500">
                    No flashcard decks yet.{' '}
                    <button
                      type="button"
                      onClick={() => setActiveSection('practice')}
                      className="text-indigo-600 dark:text-indigo-400 font-semibold hover:underline cursor-pointer"
                    >
                      Create Deck
                    </button>
                  </div>
                ) : (
                  flashcards.slice(0, 4).map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => {
                        setSelectedFlashcardDeckId(d.id);
                        openInCanvas({
                          kind: 'flashcard',
                          entityId: d.id,
                          title: d.title,
                          subjectId: d.subjectId,
                          topicId: d.topicId,
                          targetPane: 'active',
                        });
                      }}
                      className="w-full text-left px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-pink-400 flex items-center justify-between gap-2 text-xs cursor-pointer"
                    >
                      <span className="truncate font-semibold flex items-center gap-1.5">
                        <BookOpen className="w-3.5 h-3.5 text-pink-500 shrink-0" />
                        {d.title}
                      </span>
                      <span className="text-[10px] text-pink-600 font-bold shrink-0">{d.cards.length} cards</span>
                    </button>
                  ))
                ))}
              {vaultTab === 'mcqs' &&
                (mcqs.length === 0 ? (
                  <div className="py-4 text-center text-xs text-slate-500">
                    No MCQ practice sets yet.{' '}
                    <button
                      type="button"
                      onClick={() => setActiveSection('practice')}
                      className="text-indigo-600 dark:text-indigo-400 font-semibold hover:underline cursor-pointer"
                    >
                      Open Practice
                    </button>
                  </div>
                ) : (
                  mcqs.slice(0, 4).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        setSelectedMcqDeckId(m.id);
                        openInCanvas({
                          kind: 'mcq',
                          entityId: m.id,
                          title: m.title,
                          subjectId: m.subjectId,
                          topicId: m.topicId,
                          targetPane: 'active',
                        });
                      }}
                      className="w-full text-left px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-amber-400 flex items-center justify-between gap-2 text-xs cursor-pointer"
                    >
                      <span className="truncate font-semibold flex items-center gap-1.5">
                        <ListChecks className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                        {m.title}
                      </span>
                      <span className="text-[10px] text-amber-600 font-bold shrink-0">{m.questions.length} Qs</span>
                    </button>
                  ))
                ))}
            </div>
          </div>
        </section>
      </div>

      {/* 4B. Active Custom Study Quests Quick-Resume */}
      {(canvasWorkspace.customQuests || []).length > 0 && (
        <section
          data-testid="brief-active-quests"
          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display font-bold text-sm flex items-center gap-1.5">
                <Compass className="w-4 h-4 text-indigo-500" />
                <span>Active Study Quests</span>
              </h3>
              <p className="text-[11px] text-slate-500">
                Resume any ordered study sequence directly inside Canvas Studio 3.0.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                patchSectionMemory('canvas', { questRailOpen: true, questStudioOpen: true });
                setActiveSection('canvas');
              }}
              className="text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
            >
              Open Quest Studio →
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {(canvasWorkspace.customQuests || []).slice(0, 3).map((q) => {
              const qStats = computeQuestStats(q);
              const nextStep = qStats.activeStep || q.steps[0];
              return (
                <div
                  key={q.id}
                  className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 flex flex-col justify-between gap-2.5"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold truncate">{q.title}</span>
                      <span className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 tabular-nums shrink-0">
                        {qStats.completedSteps}/{qStats.totalSteps} · {qStats.percentComplete}%
                      </span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                      <div
                        className="h-full bg-indigo-600 rounded-full transition-all"
                        style={{ width: `${qStats.percentComplete}%` }}
                      />
                    </div>
                    <p className="text-[11px] text-slate-500 truncate tabular-nums">
                      {nextStep ? `Next: ${nextStep.title}` : 'Sequence complete'} · {qStats.remainingMins}m left
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {nextStep && (
                      <button
                        type="button"
                        onClick={() => launchQuestStepInCanvas(q.id, nextStep.id)}
                        className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-600 text-white text-[11px] font-bold cursor-pointer"
                      >
                        <Play className="w-3 h-3" /> Resume in Canvas
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setActiveQuestId(q.id);
                        patchSectionMemory('canvas', { questRailOpen: true, questStudioOpen: true });
                        setActiveSection('canvas');
                      }}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold cursor-pointer"
                    >
                      Edit
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 5. Colourful Subject-by-Subject Command Matrix */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="font-display font-bold text-sm">Subject-by-Subject Command Matrix</h3>
          <button
            type="button"
            onClick={() => setActiveSection('syllabus')}
            className="text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
          >
            Open Full Syllabus Matrix →
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {subjects.map((sub, idx) => {
            const subTopics = topics.filter((t) => t.subjectId === sub.id);
            const done = subTopics.filter((t) => t.completed).length;
            const pct = subTopics.length ? Math.round((done / subTopics.length) * 100) : 0;
            const dueRevs = subTopics.filter((t) => t.completed && t.revisionDates.some((d) => d <= today)).length;
            const theme = getSubjectColorTheme(sub, idx);
            return (
              <div
                key={sub.id}
                className={`rounded-2xl border border-t-4 ${theme.topAccentCls} ${theme.borderCls} ${theme.softBgCls} p-4 space-y-2.5`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className={`px-2 py-0.5 rounded border text-[10px] font-extrabold uppercase tracking-wider ${theme.badgeCls}`}>
                    {sub.code}
                  </span>
                  <span className="text-xs font-black tabular-nums">{pct}%</span>
                </div>
                <div className="font-semibold text-xs truncate">{sub.name}</div>
                <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div className="h-full bg-indigo-600 rounded-full transition-all duration-300" style={{ width: `${pct}%` }} />
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span>
                    {done}/{subTopics.length} topics
                  </span>
                  <span>{dueRevs} rev due</span>
                </div>
                <div className="flex items-center gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      const first = subTopics.find((t) => !t.completed) || subTopics[0];
                      if (first) handleOpenTopicInCanvas(first);
                      else setActiveSection('canvas');
                    }}
                    className="flex-1 py-1.5 rounded-lg bg-indigo-600 text-white text-[11px] font-bold cursor-pointer"
                  >
                    Study Canvas
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      patchSectionMemory('syllabus', { subjectFilter: sub.id });
                      setActiveSection('syllabus');
                    }}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-bold cursor-pointer"
                  >
                    Matrix
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 6. Collapsible Visual Telemetry Drawer (Chart.js) */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <button
          type="button"
          onClick={() => setChartsExpanded((v) => !v)}
          className="w-full px-4 py-3 flex items-center justify-between text-xs font-bold hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer"
        >
          <span className="flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-indigo-500" />
            Visual Telemetry Drawer — Subject Hour Share & 7-Day Focus Velocity
          </span>
          {chartsExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>

        {chartsExpanded && (
          <div className="p-4 pt-1 grid grid-cols-1 md:grid-cols-2 gap-4 border-t border-slate-200 dark:border-slate-800">
            <div className="h-52 flex flex-col">
              <div className="text-[11px] font-bold text-slate-500 mb-2">Subject Effort Distribution (Hours)</div>
              <div className="flex-1 min-h-0 relative">
                <canvas ref={doughnutCanvasRef} />
              </div>
            </div>
            <div className="h-52 flex flex-col">
              <div className="text-[11px] font-bold text-slate-500 mb-2">7-Day Focus Minutes Velocity</div>
              <div className="flex-1 min-h-0 relative">
                <canvas ref={weeklyBarCanvasRef} />
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Footer AI Quick Link */}
      <div className="flex items-center justify-center pb-4">
        <button
          type="button"
          onClick={() => setActiveSection('syllabus')}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-semibold hover:border-indigo-400 cursor-pointer"
        >
          <CalendarCheck className="w-3.5 h-3.5 text-emerald-500" /> View Full Revision Calendar
          <Sparkles className="w-3.5 h-3.5 text-indigo-500" />
        </button>
      </div>
    </div>
  );
}
