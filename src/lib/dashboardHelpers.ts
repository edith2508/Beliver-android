import { addDaysISO, diffDaysISO, formatLocalDateISO, getWeekdayUTC, resolveRevisionRuleForTopic } from './scheduler';
import type {
  DailyTimeBudget,
  FlashcardDeck,
  McqDeck,
  NoteA4SheetRecord,
  RevisionHorizonMode,
  RevisionScheduleConfig,
  StudyLogDay,
  StudyNote,
  StudyResource,
  Subject,
  SyllabusTopic,
} from '../types/study';

export interface WeightageSplitSummary {
  A: { total: number; done: number; pct: number };
  B: { total: number; done: number; pct: number };
  C: { total: number; done: number; pct: number };
  pendingHours: number;
  completedHours: number;
  totalHours: number;
  availableStudyDays: number;
  requiredDailyPace: number;
  safetyBufferDays: number;
  overallCompletionPct: number;
}

export function computeSyllabusTelemetry(
  topics: SyllabusTopic[],
  subjects: Subject[],
  config: RevisionScheduleConfig,
  todayISO: string,
  targetEndDate?: string
): WeightageSplitSummary {
  const split = {
    A: { total: 0, done: 0, pct: 0 },
    B: { total: 0, done: 0, pct: 0 },
    C: { total: 0, done: 0, pct: 0 },
  };
  let pendingHours = 0;
  let completedHours = 0;
  let totalDone = 0;

  for (const t of topics) {
    const key = t.weightage === 'A' || t.weightage === 'B' || t.weightage === 'C' ? t.weightage : 'B';
    const hrs = Math.max(0.5, Number(t.hours) || 2);
    split[key].total += 1;
    if (t.completed) {
      split[key].done += 1;
      totalDone += 1;
      completedHours += hrs;
    } else {
      pendingHours += hrs;
    }
  }

  (['A', 'B', 'C'] as const).forEach((k) => {
    split[k].pct = split[k].total > 0 ? Math.round((split[k].done / split[k].total) * 100) : 0;
  });

  const sortedUpcomingExams = [
    ...subjects.map((s) => s.examDate).filter((d) => Boolean(d) && d >= todayISO),
    ...(config.examCutoffDate && config.examCutoffDate >= todayISO ? [config.examCutoffDate] : []),
  ].sort();

  const earliestExamDate = sortedUpcomingExams[0] || '';
  const effectiveTarget =
    (targetEndDate && targetEndDate >= todayISO ? targetEndDate : '') ||
    config.examCutoffDate ||
    earliestExamDate ||
    addDaysISO(todayISO, 45);

  const totalCalendarDays = Math.max(1, diffDaysISO(todayISO, effectiveTarget));
  const offDays = new Set(config.offWeekdays || []);
  let activeDays = 0;
  for (let i = 0; i < Math.min(totalCalendarDays, 365); i += 1) {
    const probe = addDaysISO(todayISO, i);
    if (!offDays.has(getWeekdayUTC(probe))) {
      activeDays += 1;
    }
  }
  const availableStudyDays = Math.max(1, activeDays);

  const examReference =
    config.examCutoffDate ||
    subjects.map((s) => s.examDate).filter(Boolean).sort()[0] ||
    effectiveTarget;
  const safetyBufferDays = Math.max(0, diffDaysISO(effectiveTarget, examReference));
  const requiredDailyPace = pendingHours > 0 ? Number((pendingHours / availableStudyDays).toFixed(1)) : 0;
  const overallCompletionPct = topics.length > 0 ? Math.round((totalDone / topics.length) * 100) : 0;

  return {
    ...split,
    pendingHours: Number(pendingHours.toFixed(1)),
    completedHours: Number(completedHours.toFixed(1)),
    totalHours: Number((pendingHours + completedHours).toFixed(1)),
    availableStudyDays,
    requiredDailyPace,
    safetyBufferDays,
    overallCompletionPct,
  };
}

export interface ReadinessTelemetry {
  score: number;
  syllabusPct: number;
  mcqAccuracyPct: number;
  flashcardMasteryPct: number;
  totalCards: number;
  dueCards: number;
  reviewedCardsCount: number;
  totalMcqQuestions: number;
  totalMcqAttempted: number;
  totalMcqCorrect: number;
}

export function computeReadinessScore(
  topics: SyllabusTopic[],
  flashcards: FlashcardDeck[],
  mcqs: McqDeck[],
  todayISO: string
): ReadinessTelemetry {
  const doneTopics = topics.filter((t) => t.completed).length;
  const syllabusPct = topics.length > 0 ? Math.round((doneTopics / topics.length) * 100) : 0;

  let totalCards = 0;
  let dueCards = 0;
  let masteredCards = 0;
  let reviewedCardsCount = 0;
  for (const deck of flashcards) {
    for (const c of deck.cards) {
      totalCards += 1;
      if (!c.nextDueDate || c.nextDueDate <= todayISO) dueCards += 1;
      if (c.rating || c.lastReviewedAt) reviewedCardsCount += 1;
      if (c.rating === 'good' || c.rating === 'easy' || c.repetitions >= 2) masteredCards += 1;
    }
  }
  const flashcardMasteryPct = totalCards > 0 ? Math.round((masteredCards / totalCards) * 100) : 0;

  let totalMcqQuestions = 0;
  let totalMcqAttempted = 0;
  let totalMcqCorrect = 0;
  for (const deck of mcqs) {
    for (const q of deck.questions) {
      totalMcqQuestions += 1;
      if (q.selectedOption) {
        totalMcqAttempted += 1;
        if (q.selectedOption === q.correctAnswer) totalMcqCorrect += 1;
      }
    }
  }
  const mcqAccuracyPct = totalMcqAttempted > 0 ? Math.round((totalMcqCorrect / totalMcqAttempted) * 100) : 0;

  // Weighted composite: 50% Syllabus, 25% Flashcards, 25% MCQ Accuracy
  const score = Math.round(syllabusPct * 0.5 + flashcardMasteryPct * 0.25 + mcqAccuracyPct * 0.25);

  return {
    score,
    syllabusPct,
    mcqAccuracyPct,
    flashcardMasteryPct,
    totalCards,
    dueCards,
    reviewedCardsCount,
    totalMcqQuestions,
    totalMcqAttempted,
    totalMcqCorrect,
  };
}

export interface HeatmapCell {
  dateISO: string;
  label: string;
  focusMinutes: number;
  checkins: number;
  completedTopics: number;
  revisionsDone: number;
  intensity: 0 | 1 | 2 | 3 | 4;
}

export function buildConsistencyHeatmap(
  daysCount: number,
  todayISO: string,
  studyLogDates: Record<string, StudyLogDay>,
  topics: SyllabusTopic[]
): { cells: HeatmapCell[]; currentStreak: number } {
  const cells: HeatmapCell[] = [];
  for (let i = daysCount - 1; i >= 0; i -= 1) {
    const d = addDaysISO(todayISO, -i);
    const log = studyLogDates[d] || { focusMinutes: 0, checkins: 0 };
    const completedTopics = topics.filter((t) => t.completed && t.completionDate === d).length;
    const revisionsDone = topics.reduce(
      (acc, t) => acc + (t.revisionHistory || []).filter((h) => h.date === d).length,
      0
    );
    const points = log.checkins * 2 + completedTopics * 2 + revisionsDone * 2 + Math.floor(log.focusMinutes / 25);
    const intensity: 0 | 1 | 2 | 3 | 4 =
      points === 0 ? 0 : points <= 2 ? 1 : points <= 4 ? 2 : points <= 7 ? 3 : 4;
    cells.push({
      dateISO: d,
      label: d.slice(5),
      focusMinutes: log.focusMinutes,
      checkins: log.checkins,
      completedTopics,
      revisionsDone,
      intensity,
    });
  }

  let currentStreak = 0;
  for (let i = cells.length - 1; i >= 0; i -= 1) {
    if (cells[i].intensity > 0) currentStreak += 1;
    else if (i < cells.length - 1) break;
  }

  return { cells, currentStreak };
}

export function autoFitTimeBudget(
  capacityHours: number,
  topics: SyllabusTopic[],
  todayISO: string
): DailyTimeBudget {
  const cap = Math.max(2, Math.min(16, Number(capacityHours) || 6));
  const pendingCount = topics.filter((t) => !t.completed).length;
  const dueRevCount = topics.filter(
    (t) => t.completed && (t.revisionDates || []).some((d) => d <= todayISO)
  ).length;

  const revShare = dueRevCount > 3 ? 0.34 : 0.25;
  const lectureShare = pendingCount > 0 ? (dueRevCount > 3 ? 0.42 : 0.5) : 0.2;
  const recallShare = 0.15;

  const lectures = Number((cap * lectureShare).toFixed(1));
  const revision = Number((cap * revShare).toFixed(1));
  const recall = Number((cap * recallShare).toFixed(1));
  const mock = Number(Math.max(0.5, cap - lectures - revision - recall).toFixed(1));

  return { lectures, revision, recall, mock };
}

export interface MonthCalendarDayCell {
  dateISO: string;
  dayNum: number;
  inCurrentMonth: boolean;
  studyCount: number;
  revisionCount: number;
  examLabels: string[];
}

export function buildSyllabusMonthMatrix(
  year: number,
  monthZeroIndexed: number,
  topics: SyllabusTopic[],
  subjects: Subject[]
): MonthCalendarDayCell[] {
  const firstDay = new Date(Date.UTC(year, monthZeroIndexed, 1));
  const startWeekday = firstDay.getUTCDay();
  const gridStartISO = addDaysISO(formatLocalDateISO(new Date(Date.UTC(year, monthZeroIndexed, 1))), -startWeekday);

  const studyMap: Record<string, number> = {};
  const revMap: Record<string, number> = {};
  for (const t of topics) {
    if (!t.completed && t.assignedDate) {
      studyMap[t.assignedDate] = (studyMap[t.assignedDate] || 0) + 1;
    }
    if (t.completed && Array.isArray(t.revisionDates)) {
      for (const d of t.revisionDates) {
        revMap[d] = (revMap[d] || 0) + 1;
      }
    }
  }

  const examMap: Record<string, string[]> = {};
  for (const s of subjects) {
    if (s.examDate) {
      examMap[s.examDate] = [...(examMap[s.examDate] || []), s.code];
    }
  }

  const cells: MonthCalendarDayCell[] = [];
  for (let i = 0; i < 42; i += 1) {
    const dateISO = addDaysISO(gridStartISO, i);
    const [, mStr, dStr] = dateISO.split('-');
    const cellMonth = Number(mStr) - 1;
    cells.push({
      dateISO,
      dayNum: Number(dStr),
      inCurrentMonth: cellMonth === monthZeroIndexed,
      studyCount: studyMap[dateISO] || 0,
      revisionCount: revMap[dateISO] || 0,
      examLabels: examMap[dateISO] || [],
    });
  }

  return cells;
}

export interface RevisionSimulationStep {
  cycle: number;
  offsetDays: number;
  dateISO: string;
  withinHorizon: boolean;
}

export function simulateRevisionChain(
  startDateISO: string,
  intervals: number[],
  horizonMode: RevisionHorizonMode,
  horizonCount: number,
  horizonCustomDate: string,
  examDateISO: string
): RevisionSimulationStep[] {
  const cleanIntervals = Array.from(new Set(intervals.filter((n) => Number.isFinite(n) && n > 0))).sort(
    (a, b) => a - b
  );
  const seed = cleanIntervals.length > 0 ? cleanIntervals : [1, 3, 7, 15];
  const cutoff =
    horizonMode === 'exam_date'
      ? examDateISO || addDaysISO(startDateISO, 90)
      : horizonMode === 'custom_date'
        ? horizonCustomDate || addDaysISO(startDateISO, 60)
        : '';

  const steps: RevisionSimulationStep[] = [];
  const limit = horizonMode === 'max_count' ? Math.max(1, horizonCount || seed.length) : seed.length;

  let lastOffset = 0;
  let stepGap = seed.length >= 2 ? Math.max(7, seed[seed.length - 1] - seed[seed.length - 2]) : Math.max(7, seed[0]);
  for (let i = 0; i < limit; i += 1) {
    let offsetDays: number;
    if (i < seed.length) {
      offsetDays = seed[i];
    } else {
      stepGap = Math.min(45, Math.max(7, Math.round(stepGap * 1.35)));
      offsetDays = lastOffset + stepGap;
    }
    lastOffset = offsetDays;
    const dateISO = addDaysISO(startDateISO, offsetDays);
    const withinHorizon = cutoff ? dateISO <= cutoff : true;
    steps.push({
      cycle: i + 1,
      offsetDays,
      dateISO,
      withinHorizon,
    });
  }

  // For exam_date / custom_date horizons that extend past the last interval, project spaced maintenance cycles up to cutoff
  if (horizonMode !== 'max_count' && cutoff) {
    let curDate = steps[steps.length - 1]?.dateISO || startDateISO;
    let safety = 0;
    while (curDate < cutoff && safety < 8) {
      stepGap = Math.min(45, Math.max(10, Math.round(stepGap * 1.35)));
      const nextOffset = lastOffset + stepGap;
      const nextDate = addDaysISO(startDateISO, nextOffset);
      if (nextDate > cutoff) break;
      lastOffset = nextOffset;
      curDate = nextDate;
      steps.push({
        cycle: steps.length + 1,
        offsetDays: nextOffset,
        dateISO: nextDate,
        withinHorizon: true,
      });
      safety += 1;
    }
  }

  return steps;
}

export function getResourceCountsSummary(
  notes: StudyNote[],
  resources: StudyResource[],
  a4Sheets: NoteA4SheetRecord[]
) {
  const activeNotes = notes.filter((n) => !n.trashed && !n.archived).length;
  const totalDocs = resources.filter((r) => r.kind === 'pdf' || r.kind === 'doc' || r.kind === 'image').length;
  const totalLinks = resources.length - totalDocs;
  const totalA4Pages = a4Sheets.reduce((sum, s) => sum + (s.pages?.length || 0), 0);
  return { activeNotes, totalDocs, totalLinks, totalA4Pages };
}

export function describeTopicRuleShort(topic: SyllabusTopic, config: RevisionScheduleConfig): string {
  const resolved = resolveRevisionRuleForTopic(topic, config);
  return `${resolved.ruleLabel} [${resolved.intervals.join(', ')}d]`;
}
