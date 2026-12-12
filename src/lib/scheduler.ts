import type {
  FlashcardDeck,
  FlashcardItem,
  FlashcardRating,
  RevisionScheduleConfig,
  Subject,
  SyllabusTopic,
  TopicConfidence,
} from '../types/study';

export function formatLocalDateISO(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysISO(baseISO: string, days: number): string {
  const [y, m, d] = baseISO.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  dt.setUTCDate(dt.getUTCDate() + days);
  const ny = dt.getUTCFullYear();
  const nm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const nd = String(dt.getUTCDate()).padStart(2, '0');
  return `${ny}-${nm}-${nd}`;
}

export function diffDaysISO(fromISO: string, toISO: string): number {
  const [y1, m1, d1] = fromISO.split('-').map(Number);
  const [y2, m2, d2] = toISO.split('-').map(Number);
  const t1 = Date.UTC(y1, (m1 || 1) - 1, d1 || 1);
  const t2 = Date.UTC(y2, (m2 || 1) - 1, d2 || 1);
  return Math.round((t2 - t1) / 86_400_000);
}

export function getWeekdayUTC(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1)).getUTCDay();
}

export function formatShortDayLabel(iso: string): { weekday: string; displayDate: string } {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  const weekday = dt.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' });
  const displayDate = dt.toLocaleDateString('en-US', { day: '2-digit', month: 'short', timeZone: 'UTC' });
  return { weekday, displayDate };
}

/**
 * Sanitizes a user-entered gap interval list while preserving exact order and
 * repeated gaps (e.g. [1, 3, 7, 7] stays [1, 3, 7, 7] instead of deduping/sorting).
 */
export function normalizeRevisionIntervals(raw: number[] | undefined | null): number[] {
  if (!Array.isArray(raw)) return [1, 3, 7, 7];
  const cleaned = raw
    .map((n) => Math.round(Number(n)))
    .filter((n) => Number.isFinite(n) && n >= 1 && n <= 365);
  return cleaned.length > 0 ? cleaned : [1, 3, 7, 7];
}

export function parseRevisionIntervalsText(raw: string, fallback: number[] = [1, 3, 7, 7]): number[] {
  const nums = (raw || '')
    .split(/[,\s;]+/)
    .map((s) => Math.round(Number(s.trim())))
    .filter((n) => Number.isFinite(n) && n >= 1 && n <= 365);
  return nums.length > 0 ? nums : normalizeRevisionIntervals(fallback);
}

export function resolveRevisionRuleForTopic(
  topic: SyllabusTopic,
  config: RevisionScheduleConfig
): { intervals: number[]; source: 'topic' | 'bundle' | 'subject' | 'global'; ruleLabel: string } {
  const topicRule = config.topicIntervals?.[topic.id];
  if (Array.isArray(topicRule) && topicRule.length > 0) {
    return {
      intervals: normalizeRevisionIntervals(topicRule),
      source: 'topic',
      ruleLabel: 'Topic Rule',
    };
  }

  const matchedBundle = (config.bundles || []).find(
    (b) => b.topicIds.includes(topic.id) && Array.isArray(b.intervals) && b.intervals.length > 0
  );
  if (matchedBundle) {
    return {
      intervals: normalizeRevisionIntervals(matchedBundle.intervals),
      source: 'bundle',
      ruleLabel: `Bundle: ${matchedBundle.name}`,
    };
  }

  const subjectRule = config.subjectIntervals?.[topic.subjectId];
  if (Array.isArray(subjectRule) && subjectRule.length > 0) {
    return {
      intervals: normalizeRevisionIntervals(subjectRule),
      source: 'subject',
      ruleLabel: 'Subject Rule',
    };
  }

  const fallback =
    Array.isArray(config.globalIntervals) && config.globalIntervals.length > 0
      ? config.globalIntervals
      : [1, 3, 7, 7];
  return {
    intervals: normalizeRevisionIntervals(fallback),
    source: 'global',
    ruleLabel: 'Global Default',
  };
}

export function countRevisionsByDate(topics: SyllabusTopic[], excludeTopicId?: string): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const t of topics) {
    if (excludeTopicId && t.id === excludeTopicId) continue;
    for (const d of t.revisionDates || []) {
      if (d) counts[d] = (counts[d] || 0) + 1;
    }
  }
  return counts;
}

export interface EffectiveStopHorizon {
  mode: NonNullable<RevisionScheduleConfig['horizonMode']>;
  cutoffDateISO?: string;
  maxCount?: number;
  repeatTail: boolean;
  missingTargetDate?: boolean;
}

/**
 * Resolves the authoritative stop horizon for a topic:
 *  - `exam_date`: repeat last gap until `subjectExamDate || config.examCutoffDate`
 *  - `custom_date`: repeat last gap until `config.horizonCustomDate`
 *  - `max_count`: schedule exactly `config.horizonCount` cycles (repeating last gap if needed), without silently chopping by exam date
 *  - `exact_list`: run ONLY the explicitly listed intervals once and stop
 */
export function resolveEffectiveStopHorizon(
  config: RevisionScheduleConfig,
  subjectExamDate?: string
): EffectiveStopHorizon {
  const mode = config.horizonMode || 'exam_date';
  if (mode === 'max_count') {
    return {
      mode,
      maxCount: Math.max(1, Math.min(60, Math.round(config.horizonCount || 5))),
      repeatTail: true,
    };
  }
  if (mode === 'exact_list') {
    return {
      mode,
      repeatTail: false,
    };
  }
  if (mode === 'custom_date') {
    const target = (config.horizonCustomDate || '').trim();
    if (target) {
      return {
        mode,
        cutoffDateISO: target,
        repeatTail: true,
      };
    }
    return {
      mode,
      cutoffDateISO: subjectExamDate || config.examCutoffDate || undefined,
      repeatTail: true,
      missingTargetDate: true,
    };
  }
  // exam_date
  const examTarget = (subjectExamDate || config.examCutoffDate || '').trim();
  if (examTarget) {
    return {
      mode: 'exam_date',
      cutoffDateISO: examTarget,
      repeatTail: true,
    };
  }
  return {
    mode: 'exam_date',
    cutoffDateISO: undefined,
    repeatTail: false,
    missingTargetDate: true,
  };
}

export interface ChainedRevisionStep {
  cycle: number;
  gapDays: number;
  cumulativeDays: number;
  dateISO: string;
  withinHorizon: boolean;
}

/**
 * Single source of truth for BELIVER's chained revision math.
 *
 * Each interval represents the gap in days AFTER the previous revision date
 * (not counting the revision day itself).
 * Example: Anchor 2026-12-12, intervals [1, 3, 7, 7], exam 2027-01-31:
 *   R1 (+1d): 2026-12-13
 *   R2 (+3d): 2026-12-16
 *   R3 (+7d): 2026-12-23
 *   R4 (+7d): 2026-12-30
 *   R5 (+7d): 2027-01-06
 *   R6 (+7d): 2027-01-13
 *   R7 (+7d): 2027-01-20
 *   R8 (+7d): 2027-01-27  (next +7d = 2027-02-03 > 2027-01-31 -> stops)
 */
export function buildChainedRevisionSteps(params: {
  anchorDateISO: string;
  intervals: number[];
  horizon: EffectiveStopHorizon;
  startCycleIndex?: number;
  existingCounts?: Record<string, number>;
  dailyCap?: number;
  offWeekdays?: number[];
  skipOffWeekdays?: boolean;
  includeFirstOutOfHorizonStep?: boolean;
  maxCyclesCap?: number;
}): ChainedRevisionStep[] {
  const {
    anchorDateISO,
    intervals,
    horizon,
    startCycleIndex = 0,
    existingCounts,
    dailyCap,
    offWeekdays = [],
    skipOffWeekdays = false,
    includeFirstOutOfHorizonStep = false,
    maxCyclesCap = 60,
  } = params;

  const seed = normalizeRevisionIntervals(intervals);
  const lastGap = seed[seed.length - 1] || 7;
  const offSet = new Set(skipOffWeekdays ? offWeekdays : []);
  const enforceCap = typeof dailyCap === 'number' && dailyCap > 0 && Boolean(existingCounts);
  const safeCap = enforceCap ? Math.max(1, Math.round(dailyCap!)) : Number.POSITIVE_INFINITY;
  const localCounts: Record<string, number> = existingCounts ? { ...existingCounts } : {};

  // Determine how many cycles we are allowed to generate from startCycleIndex
  let maxCyclesToGenerate: number;
  if (horizon.mode === 'max_count') {
    const totalAllowed = Math.max(1, horizon.maxCount || seed.length);
    maxCyclesToGenerate = Math.max(0, totalAllowed - startCycleIndex);
  } else if (horizon.mode === 'exact_list' || !horizon.repeatTail) {
    maxCyclesToGenerate = Math.max(0, seed.length - startCycleIndex);
  } else {
    maxCyclesToGenerate = Math.max(1, Math.min(120, maxCyclesCap));
  }

  if (maxCyclesToGenerate === 0) return [];

  const cutoff = horizon.cutoffDateISO;
  const steps: ChainedRevisionStep[] = [];
  const usedDates = new Set<string>();
  let prevDate = anchorDateISO;

  for (let i = 0; i < maxCyclesToGenerate; i += 1) {
    const cycleIdx = startCycleIndex + i;
    const gapDays = cycleIdx < seed.length ? seed[cycleIdx] : lastGap;
    let candidate = addDaysISO(prevDate, Math.max(1, gapDays));

    // Never land on or before the previous revision date
    if (candidate <= prevDate) {
      candidate = addDaysISO(prevDate, 1);
    }

    // Respect daily revision cap & optional off-days when scheduling
    let guard = 0;
    while (
      (usedDates.has(candidate) ||
        (enforceCap && (localCounts[candidate] || 0) >= safeCap) ||
        (offSet.size > 0 && offSet.size < 7 && offSet.has(getWeekdayUTC(candidate)))) &&
      guard < 90
    ) {
      candidate = addDaysISO(candidate, 1);
      guard += 1;
    }

    const withinHorizon = cutoff ? candidate <= cutoff : true;
    if (!withinHorizon) {
      if (includeFirstOutOfHorizonStep) {
        steps.push({
          cycle: cycleIdx + 1,
          gapDays,
          cumulativeDays: Math.max(1, diffDaysISO(anchorDateISO, candidate)),
          dateISO: candidate,
          withinHorizon: false,
        });
      }
      break;
    }

    usedDates.add(candidate);
    if (enforceCap) {
      localCounts[candidate] = (localCounts[candidate] || 0) + 1;
    }
    steps.push({
      cycle: cycleIdx + 1,
      gapDays,
      cumulativeDays: Math.max(1, diffDaysISO(anchorDateISO, candidate)),
      dateISO: candidate,
      withinHorizon: true,
    });
    prevDate = candidate;
  }

  return steps;
}

/**
 * Schedules chained revision dates from `completionDateISO` where each entry in
 * `intervals` is the gap in days AFTER the previous revision date (not counting the
 * revision day), respecting `dailyCap` and optional `cutoffDateISO`.
 */
export function scheduleRevisionsWithCap(
  completionDateISO: string,
  intervals: number[],
  existingCounts: Record<string, number>,
  dailyCap: number,
  cutoffDateISO?: string,
  options?: {
    repeatLastToCutoff?: boolean;
    offWeekdays?: number[];
    skipOffWeekdays?: boolean;
  }
): string[] {
  const seed = normalizeRevisionIntervals(intervals);
  const repeatTail = Boolean(options?.repeatLastToCutoff && cutoffDateISO);
  const horizon: EffectiveStopHorizon = repeatTail
    ? { mode: 'exam_date', cutoffDateISO, repeatTail: true }
    : { mode: 'exact_list', cutoffDateISO, repeatTail: false };

  const steps = buildChainedRevisionSteps({
    anchorDateISO: completionDateISO,
    intervals: seed,
    horizon,
    existingCounts,
    dailyCap: Math.max(1, dailyCap || 6),
    offWeekdays: options?.offWeekdays,
    skipOffWeekdays: options?.skipOffWeekdays,
  });

  return steps.filter((s) => s.withinHorizon).map((s) => s.dateISO);
}

export function completeTopicStudy(
  topic: SyllabusTopic,
  completionDateISO: string,
  allTopics: SyllabusTopic[],
  config: RevisionScheduleConfig,
  subjectExamDate?: string
): SyllabusTopic {
  const { intervals } = resolveRevisionRuleForTopic(topic, config);
  const counts = countRevisionsByDate(allTopics, topic.id);
  const horizon = resolveEffectiveStopHorizon(config, subjectExamDate);
  const steps = buildChainedRevisionSteps({
    anchorDateISO: completionDateISO,
    intervals,
    horizon,
    startCycleIndex: 0,
    existingCounts: counts,
    dailyCap: Math.max(1, config.dailyRevisionCap || 6),
    offWeekdays: config.offWeekdays,
    skipOffWeekdays: Boolean(config.skipOffWeekdaysForRevisions),
  });

  return {
    ...topic,
    completed: true,
    completionDate: completionDateISO,
    revisionDates: steps.filter((s) => s.withinHorizon).map((s) => s.dateISO),
  };
}

export function logTopicRevisionWithConfidence(
  topic: SyllabusTopic,
  reviewDateISO: string,
  confidence: TopicConfidence,
  allTopics: SyllabusTopic[],
  config: RevisionScheduleConfig,
  subjectExamDate?: string
): SyllabusTopic {
  const nextLevel = topic.revisionLevel + 1;
  const counts = countRevisionsByDate(allTopics, topic.id);
  const horizon = resolveEffectiveStopHorizon(config, subjectExamDate);
  const { intervals } = resolveRevisionRuleForTopic(topic, config);
  const lastGap = intervals[intervals.length - 1] || 7;

  // Build remaining gap sequence starting from `nextLevel`
  const baseRemainingGaps: number[] = [];
  if (horizon.mode === 'max_count') {
    const remainingCount = Math.max(0, (horizon.maxCount || intervals.length) - nextLevel);
    if (remainingCount === 0 && confidence === 'struggled') {
      // Struggling on the final planned cycle schedules 1 reinforcement check
      baseRemainingGaps.push(2);
    } else {
      for (let i = 0; i < remainingCount; i += 1) {
        const idx = nextLevel + i;
        baseRemainingGaps.push(idx < intervals.length ? intervals[idx] : lastGap);
      }
    }
  } else if (horizon.mode === 'exact_list' || !horizon.repeatTail) {
    const remainingCount = Math.max(0, intervals.length - nextLevel);
    if (remainingCount === 0 && confidence === 'struggled') {
      baseRemainingGaps.push(2);
    } else {
      for (let i = 0; i < remainingCount; i += 1) {
        baseRemainingGaps.push(intervals[nextLevel + i]);
      }
    }
  } else {
    // Repeat tail up to exam_date or custom_date: keep remaining explicit steps + repeating lastGap
    const explicitTail = intervals.slice(nextLevel);
    baseRemainingGaps.push(...(explicitTail.length > 0 ? explicitTail : [lastGap]));
  }

  let adjustedGaps: number[] = [];
  if (baseRemainingGaps.length > 0) {
    if (confidence === 'struggled') {
      // Immediate quick reinforcement (+2d, or +1d if next scheduled gap was 1d), then resume gentler gaps
      const reinforcementGap = baseRemainingGaps[0] <= 1 ? 1 : 2;
      const followUps = baseRemainingGaps.map((g, idx) =>
        idx === 0 ? Math.max(2, Math.round(g * 0.7)) : Math.max(2, Math.round(g * 0.85))
      );
      adjustedGaps =
        horizon.mode === 'max_count'
          ? [reinforcementGap, ...followUps].slice(0, Math.max(1, baseRemainingGaps.length))
          : [reinforcementGap, ...followUps];
    } else if (confidence === 'mastered') {
      // Stretch the immediate next gap cleanly (x1.4, at least +2d), gently stretch tail
      adjustedGaps = baseRemainingGaps.map((g, idx) =>
        idx === 0
          ? Math.min(45, Math.max(g + 2, Math.round(g * 1.4)))
          : Math.min(45, Math.max(g, Math.round(g * 1.2)))
      );
    } else {
      adjustedGaps = [...baseRemainingGaps];
    }
  }

  let newDates: string[] = [];
  if (adjustedGaps.length > 0) {
    const effectiveHorizon: EffectiveStopHorizon =
      horizon.mode === 'max_count'
        ? { mode: 'exact_list', cutoffDateISO: horizon.cutoffDateISO, repeatTail: false }
        : horizon.mode === 'exact_list' || !horizon.repeatTail
          ? { mode: 'exact_list', cutoffDateISO: horizon.cutoffDateISO, repeatTail: false }
          : { ...horizon, repeatTail: true };

    const steps = buildChainedRevisionSteps({
      anchorDateISO: reviewDateISO,
      intervals: adjustedGaps,
      horizon: effectiveHorizon,
      startCycleIndex: 0,
      existingCounts: counts,
      dailyCap: Math.max(1, config.dailyRevisionCap || 6),
      offWeekdays: config.offWeekdays,
      skipOffWeekdays: Boolean(config.skipOffWeekdaysForRevisions),
    });
    newDates = steps.filter((s) => s.withinHorizon).map((s) => s.dateISO);
  }

  return {
    ...topic,
    revisionLevel: nextLevel,
    lastConfidence: confidence,
    revisionDates: newDates,
    revisionHistory: [
      ...(topic.revisionHistory || []),
      { date: reviewDateISO, confidence, cycleIndex: nextLevel },
    ],
  };
}

/**
 * Pure, cap-aware recalculation for all already-completed topics when revision rules,
 * stop horizon, or exam dates change. Preserves revision history and anchors each
 * already-revised topic from its latest revision date (or completion date if unrevised).
 */
export function recalculateCompletedTopicsSchedulePure(
  topics: SyllabusTopic[],
  subjects: Subject[],
  config: RevisionScheduleConfig,
  todayISO: string
): { nextTopics: SyllabusTopic[]; touchedCount: number } {
  const subjectExamMap = new Map(subjects.map((s) => [s.id, s.examDate]));
  // Accumulate daily revision load dynamically as each completed topic is rebuilt
  const runningCounts: Record<string, number> = {};
  let touchedCount = 0;

  const nextTopics = topics.map((t) => {
    if (!t.completed) return t;
    touchedCount += 1;

    const { intervals } = resolveRevisionRuleForTopic(t, config);
    const horizon = resolveEffectiveStopHorizon(config, subjectExamMap.get(t.subjectId));
    const history = Array.isArray(t.revisionHistory) ? t.revisionHistory : [];
    const completedCycles = Math.max(t.revisionLevel || 0, history.length);
    const lastHistoryDate =
      history.length > 0 ? history[history.length - 1]?.date || '' : '';
    const anchorDate =
      completedCycles > 0 && lastHistoryDate
        ? lastHistoryDate
        : t.completionDate || todayISO;

    const steps = buildChainedRevisionSteps({
      anchorDateISO: anchorDate,
      intervals,
      horizon,
      startCycleIndex: completedCycles,
      existingCounts: runningCounts,
      dailyCap: Math.max(1, config.dailyRevisionCap || 6),
      offWeekdays: config.offWeekdays,
      skipOffWeekdays: Boolean(config.skipOffWeekdaysForRevisions),
    });

    let dates = steps.filter((s) => s.withinHorizon).map((s) => s.dateISO);
    // If topic was completed in the past and has overdue cycles, keep 1 earliest overdue reminder
    // plus all upcoming dates (never flood with redundant past dates, never silently erase overdue work)
    const pastDates = dates.filter((d) => d < todayISO);
    const futureOrToday = dates.filter((d) => d >= todayISO);
    if (pastDates.length > 0 && futureOrToday.length > 0) {
      dates = [pastDates[0], ...futureOrToday];
    } else if (futureOrToday.length > 0) {
      dates = futureOrToday;
    } else if (pastDates.length > 0) {
      dates = [pastDates[pastDates.length - 1]];
    }

    for (const d of dates) {
      runningCounts[d] = (runningCounts[d] || 0) + 1;
    }

    return {
      ...t,
      revisionDates: dates,
    };
  });

  return { nextTopics, touchedCount };
}

const WEIGHTAGE_RANK: Record<SyllabusTopic['weightage'], number> = { A: 0, B: 1, C: 2 };
const DIFFICULTY_RANK: Record<SyllabusTopic['difficulty'], number> = { hard: 0, medium: 1, light: 2 };

export function rebalanceOverdueTopics(
  topics: SyllabusTopic[],
  subjects: Subject[],
  config: RevisionScheduleConfig,
  todayISO: string
): SyllabusTopic[] {
  const offDays = new Set(config.offWeekdays || []);
  const hoursCap = Math.max(1, config.dailyStudyHours || 6);
  const subjectExamMap = new Map(subjects.filter((s) => s.examDate).map((s) => [s.id, s.examDate]));

  const isStudyDay = (iso: string) => !offDays.has(getWeekdayUTC(iso));
  const nextStudyDay = (iso: string): string => {
    let cur = iso;
    for (let i = 0; i < 14; i += 1) {
      if (isStudyDay(cur)) return cur;
      cur = addDaysISO(cur, 1);
    }
    return iso;
  };

  // Track already-booked hours on today and future dates so overdue items pack into open capacity cleanly
  const hoursUsed: Record<string, number> = {};
  for (const t of topics) {
    if (!t.completed && t.assignedDate && t.assignedDate >= todayISO) {
      hoursUsed[t.assignedDate] = (hoursUsed[t.assignedDate] || 0) + Math.max(1, Number(t.hours) || 2);
    }
  }

  const overdueStudy = topics
    .filter((t) => !t.completed && t.assignedDate && t.assignedDate < todayISO)
    .sort((a, b) => {
      const wa = WEIGHTAGE_RANK[a.weightage] ?? 1;
      const wb = WEIGHTAGE_RANK[b.weightage] ?? 1;
      if (wa !== wb) return wa - wb;
      return (DIFFICULTY_RANK[a.difficulty] ?? 1) - (DIFFICULTY_RANK[b.difficulty] ?? 1);
    });

  const reassignedStudyDates = new Map<string, string>();
  let cursor = nextStudyDay(todayISO);
  for (const t of overdueStudy) {
    const hrs = Math.max(1, Number(t.hours) || 2);
    const maxDate = subjectExamMap.get(t.subjectId) || config.examCutoffDate || '';
    let probe = cursor;
    let chosen = cursor;
    for (let step = 0; step < 180; step += 1) {
      if (isStudyDay(probe)) {
        const used = hoursUsed[probe] || 0;
        if (used === 0 || used + hrs <= hoursCap) {
          chosen = maxDate && maxDate >= todayISO && probe > maxDate ? maxDate : probe;
          break;
        }
      }
      probe = addDaysISO(probe, 1);
    }
    hoursUsed[chosen] = (hoursUsed[chosen] || 0) + hrs;
    if (hoursUsed[chosen] >= hoursCap) {
      cursor = nextStudyDay(addDaysISO(chosen, 1));
    }
    reassignedStudyDates.set(t.id, chosen);
  }

  let updated = topics.map((t) =>
    reassignedStudyDates.has(t.id) ? { ...t, assignedDate: reassignedStudyDates.get(t.id)! } : t
  );

  // Shift overdue revision dates forward to today/available days under daily cap & stop horizon,
  // rebuilding the remaining chain cleanly from the newly shifted first revision date.
  const baseCounts = countRevisionsByDate(
    updated.map((t) => ({
      ...t,
      revisionDates: (t.revisionDates || []).filter((d) => d >= todayISO),
    }))
  );

  const safeRevCap = Math.max(1, config.dailyRevisionCap || 6);
  const revOffSet = new Set(config.skipOffWeekdaysForRevisions ? config.offWeekdays || [] : []);

  updated = updated.map((t) => {
    if (!t.completed || !t.revisionDates || t.revisionDates.length === 0) return t;
    const overdueCount = t.revisionDates.filter((d) => d < todayISO).length;
    if (overdueCount === 0) return t;

    // Remove this topic's old future counts before rebuilding its chained schedule
    for (const d of t.revisionDates) {
      if (d >= todayISO && baseCounts[d]) {
        baseCounts[d] = Math.max(0, baseCounts[d] - 1);
      }
    }

    const horizon = resolveEffectiveStopHorizon(config, subjectExamMap.get(t.subjectId));
    const maxDate = horizon.cutoffDateISO || '';
    let firstCandidate = todayISO;
    let guard = 0;
    while (
      ((baseCounts[firstCandidate] || 0) >= safeRevCap ||
        (revOffSet.size > 0 && revOffSet.size < 7 && revOffSet.has(getWeekdayUTC(firstCandidate)))) &&
      guard < 90
    ) {
      firstCandidate = addDaysISO(firstCandidate, 1);
      guard += 1;
    }

    if (maxDate && maxDate >= todayISO && firstCandidate > maxDate) {
      // Never silently erase a student's overdue revision when cap is full up to exam day —
      // overflow onto the cutoff date so it remains actionable before the exam.
      firstCandidate = maxDate;
    }

    baseCounts[firstCandidate] = (baseCounts[firstCandidate] || 0) + 1;
    const { intervals } = resolveRevisionRuleForTopic(t, config);

    // Rebuild subsequent cycles chained from firstCandidate
    const remainingSteps = buildChainedRevisionSteps({
      anchorDateISO: firstCandidate,
      intervals,
      horizon,
      startCycleIndex: (t.revisionLevel || 0) + 1,
      existingCounts: baseCounts,
      dailyCap: safeRevCap,
      offWeekdays: config.offWeekdays,
      skipOffWeekdays: Boolean(config.skipOffWeekdaysForRevisions),
    });

    const tailDates = remainingSteps.filter((s) => s.withinHorizon).map((s) => s.dateISO);
    for (const d of tailDates) {
      baseCounts[d] = (baseCounts[d] || 0) + 1;
    }

    return { ...t, revisionDates: [firstCandidate, ...tailDates] };
  });

  return updated;
}

export function computeNextFlashcardReview(
  card: FlashcardItem,
  rating: FlashcardRating,
  todayISO: string
): FlashcardItem {
  let ease = card.easeFactor || 2.5;
  let reps = card.repetitions || 0;
  let interval = card.intervalDays || 1;

  if (rating === 'again') {
    reps = 0;
    interval = 1;
    ease = Math.max(1.3, ease - 0.2);
  } else if (rating === 'hard') {
    reps += 1;
    interval = reps === 1 ? 1 : Math.max(2, Math.round(interval * 1.2));
    ease = Math.max(1.3, ease - 0.15);
  } else if (rating === 'good') {
    reps += 1;
    if (reps === 1) interval = 1;
    else if (reps === 2) interval = 4;
    else interval = Math.round(interval * ease);
  } else {
    reps += 1;
    ease = Math.min(3.0, ease + 0.15);
    if (reps === 1) interval = 3;
    else if (reps === 2) interval = 7;
    else interval = Math.round(interval * ease * 1.25);
  }

  return {
    ...card,
    rating,
    easeFactor: Number(ease.toFixed(2)),
    repetitions: reps,
    intervalDays: interval,
    nextDueDate: addDaysISO(todayISO, interval),
    lastReviewedAt: Date.now(),
  };
}

export interface DailyBriefSummary {
  todayISO: string;
  studyDueToday: SyllabusTopic[];
  studyOverdue: SyllabusTopic[];
  revisionsDueToday: SyllabusTopic[];
  revisionsOverdue: SyllabusTopic[];
  flashcardsDueCount: number;
  nearestExamDays: number | null;
  nearestExamLabel: string;
  completedTopicsCount: number;
  totalTopicsCount: number;
}

export function buildDailyBrief(
  topics: SyllabusTopic[],
  subjects: Subject[],
  flashcardDecks: FlashcardDeck[],
  config: RevisionScheduleConfig,
  todayISO: string
): DailyBriefSummary {
  const studyDueToday = topics.filter((t) => !t.completed && t.assignedDate === todayISO);
  const studyOverdue = topics.filter((t) => !t.completed && t.assignedDate && t.assignedDate < todayISO);

  const revisionsDueToday = topics.filter(
    (t) => t.completed && Array.isArray(t.revisionDates) && t.revisionDates.includes(todayISO)
  );
  const revisionsOverdue = topics.filter(
    (t) => t.completed && Array.isArray(t.revisionDates) && t.revisionDates.some((d) => d < todayISO)
  );

  let flashcardsDueCount = 0;
  for (const deck of flashcardDecks) {
    for (const c of deck.cards) {
      if (!c.nextDueDate || c.nextDueDate <= todayISO) {
        flashcardsDueCount += 1;
      }
    }
  }

  let nearestExamDays: number | null = null;
  let nearestExamLabel = 'No Exam Date Set';
  const candidateExams: Array<{ label: string; date: string }> = [];
  for (const s of subjects) {
    if (s.examDate && s.examDate >= todayISO) {
      candidateExams.push({ label: s.code || s.name, date: s.examDate });
    }
  }
  if (config.examCutoffDate && config.examCutoffDate >= todayISO) {
    candidateExams.push({ label: 'Target Exam', date: config.examCutoffDate });
  }
  candidateExams.sort((a, b) => a.date.localeCompare(b.date));
  if (candidateExams.length > 0) {
    nearestExamDays = Math.max(0, diffDaysISO(todayISO, candidateExams[0].date));
    nearestExamLabel = candidateExams[0].label;
  }

  return {
    todayISO,
    studyDueToday,
    studyOverdue,
    revisionsDueToday,
    revisionsOverdue,
    flashcardsDueCount,
    nearestExamDays,
    nearestExamLabel,
    completedTopicsCount: topics.filter((t) => t.completed).length,
    totalTopicsCount: topics.length,
  };
}

/**
 * Snoozes the next revision date by `days` while cascading any following dates that
 * would collide or invert order, never silently deleting a revision cycle.
 */
export function snoozeTopicNextRevision(
  topic: SyllabusTopic,
  days: number = 1,
  cutoffDateISO?: string
): SyllabusTopic {
  if (!topic.completed || !Array.isArray(topic.revisionDates) || topic.revisionDates.length === 0) {
    return topic;
  }
  const shift = Math.max(1, Math.round(days));
  const sorted = [...topic.revisionDates].sort();
  const nextDates: string[] = [];

  for (let i = 0; i < sorted.length; i += 1) {
    const original = sorted[i];
    if (i === 0) {
      let shifted = addDaysISO(original, shift);
      if (cutoffDateISO && shifted > cutoffDateISO) {
        shifted = cutoffDateISO;
      }
      nextDates.push(shifted);
    } else {
      const prevOriginal = sorted[i - 1];
      const originalGap = Math.max(1, diffDaysISO(prevOriginal, original));
      const prevScheduled = nextDates[nextDates.length - 1];
      const candidate = addDaysISO(prevScheduled, originalGap);
      if (cutoffDateISO && candidate > cutoffDateISO) {
        break;
      }
      nextDates.push(candidate);
    }
  }

  return {
    ...topic,
    revisionDates: nextDates,
  };
}

export function reorderTopicsWithinSubject(
  topics: SyllabusTopic[],
  topicId: string,
  target: 'up' | 'down' | number | string
): SyllabusTopic[] {
  const sourceTopic = topics.find((t) => t.id === topicId);
  if (!sourceTopic) return topics;

  const subjectIndices: number[] = [];
  const subjectTopics: SyllabusTopic[] = [];
  topics.forEach((t, idx) => {
    if (t.subjectId === sourceTopic.subjectId) {
      subjectIndices.push(idx);
      subjectTopics.push(t);
    }
  });

  const fromSubIdx = subjectTopics.findIndex((t) => t.id === topicId);
  if (fromSubIdx === -1) return topics;

  let toSubIdx = fromSubIdx;
  if (target === 'up') {
    toSubIdx = Math.max(0, fromSubIdx - 1);
  } else if (target === 'down') {
    toSubIdx = Math.min(subjectTopics.length - 1, fromSubIdx + 1);
  } else if (typeof target === 'number') {
    toSubIdx = Math.max(0, Math.min(subjectTopics.length - 1, Math.round(target)));
  } else if (typeof target === 'string') {
    const foundTarget = subjectTopics.findIndex((t) => t.id === target);
    if (foundTarget === -1) return topics;
    toSubIdx = foundTarget;
  }

  if (toSubIdx === fromSubIdx) return topics;

  const reorderedSubject = [...subjectTopics];
  const [moved] = reorderedSubject.splice(fromSubIdx, 1);
  reorderedSubject.splice(toSubIdx, 0, moved);

  const next = [...topics];
  subjectIndices.forEach((globalIdx, slotIdx) => {
    next[globalIdx] = reorderedSubject[slotIdx];
  });
  return next;
}

export function reorderTopicsByDrop(
  topics: SyllabusTopic[],
  dragTopicId: string,
  targetTopicId: string,
  position: 'before' | 'after' = 'before'
): SyllabusTopic[] {
  if (!dragTopicId || !targetTopicId || dragTopicId === targetTopicId) return topics;
  const dragTopic = topics.find((t) => t.id === dragTopicId);
  const targetTopic = topics.find((t) => t.id === targetTopicId);
  if (!dragTopic || !targetTopic || dragTopic.subjectId !== targetTopic.subjectId) {
    return topics;
  }

  const subjectIndices: number[] = [];
  const subjectTopics: SyllabusTopic[] = [];
  topics.forEach((t, idx) => {
    if (t.subjectId === dragTopic.subjectId) {
      subjectIndices.push(idx);
      subjectTopics.push(t);
    }
  });

  const fromIdx = subjectTopics.findIndex((t) => t.id === dragTopicId);
  if (fromIdx === -1) return topics;

  const remaining = [...subjectTopics];
  const [moved] = remaining.splice(fromIdx, 1);

  const targetIdxAfterRemove = remaining.findIndex((t) => t.id === targetTopicId);
  if (targetIdxAfterRemove === -1) return topics;

  const insertIdx = position === 'after' ? targetIdxAfterRemove + 1 : targetIdxAfterRemove;
  remaining.splice(insertIdx, 0, moved);

  const unchanged = remaining.every((t, i) => t.id === subjectTopics[i].id);
  if (unchanged) return topics;

  const next = [...topics];
  subjectIndices.forEach((globalIdx, slotIdx) => {
    next[globalIdx] = remaining[slotIdx];
  });
  return next;
}

export interface TimelineEntry {
  kind: 'study' | 'revision' | 'history';
  dateISO: string;
  topic: SyllabusTopic;
  cycleNum?: number;
  totalPlannedCycles?: number;
  completedCyclesCount?: number;
  confidence?: TopicConfidence;
}

export interface TimelineDayGroup {
  dateISO: string;
  weekdayLabel: string;
  displayDate: string;
  relLabel: string;
  isToday: boolean;
  isTomorrow: boolean;
  items: TimelineEntry[];
}

export interface ExtendedRevisionTimeline {
  overdueStudy: TimelineEntry[];
  overdueRevisions: TimelineEntry[];
  days: TimelineDayGroup[];
  historyDays: Array<{
    dateISO: string;
    weekdayLabel: string;
    displayDate: string;
    items: TimelineEntry[];
  }>;
  totalBeyondHorizon: number;
  horizonEndISO: string;
}

export function buildExtendedRevisionCalendarTimeline(params: {
  topics: SyllabusTopic[];
  todayISO: string;
  totalDays?: number;
  subjectFilter?: string;
  mode?: 'all' | 'study' | 'revision' | 'subject' | 'history';
  dateJumpFilter?: string;
}): ExtendedRevisionTimeline {
  const {
    topics,
    todayISO,
    totalDays = 30,
    subjectFilter = 'all',
    mode = 'all',
    dateJumpFilter = '',
  } = params;

  const safeDays = Math.max(1, Math.round(totalDays));
  const horizonEndISO = addDaysISO(todayISO, safeDays - 1);

  const scopedTopics =
    mode === 'subject' && subjectFilter !== 'all'
      ? topics.filter((t) => t.subjectId === subjectFilter)
      : subjectFilter !== 'all' && mode !== 'history'
        ? topics.filter((t) => t.subjectId === subjectFilter)
        : topics;

  if (mode === 'history') {
    const histMap = new Map<string, TimelineEntry[]>();
    for (const t of scopedTopics) {
      for (const h of t.revisionHistory || []) {
        if (dateJumpFilter && h.date !== dateJumpFilter) continue;
        const list = histMap.get(h.date) || [];
        list.push({
          kind: 'history',
          dateISO: h.date,
          topic: t,
          cycleNum: h.cycleIndex,
          confidence: h.confidence,
        });
        histMap.set(h.date, list);
      }
    }
    const historyDays = Array.from(histMap.entries())
      .sort(([a], [b]) => b.localeCompare(a))
      .map(([dateISO, items]) => {
        const { weekday, displayDate } = formatShortDayLabel(dateISO);
        return { dateISO, weekdayLabel: weekday, displayDate, items };
      });
    return {
      overdueStudy: [],
      overdueRevisions: [],
      days: [],
      historyDays,
      totalBeyondHorizon: 0,
      horizonEndISO,
    };
  }

  const overdueStudy: TimelineEntry[] = [];
  const overdueRevisions: TimelineEntry[] = [];
  const dayMap = new Map<string, TimelineEntry[]>();
  let totalBeyondHorizon = 0;

  for (const t of scopedTopics) {
    const completedCyclesCount = (t.revisionHistory || []).length;
    const totalPlannedCycles = completedCyclesCount + (t.revisionDates || []).length;

    if (mode !== 'revision' && !t.completed && t.assignedDate) {
      const entry: TimelineEntry = { kind: 'study', dateISO: t.assignedDate, topic: t };
      if (t.assignedDate < todayISO) {
        if (!dateJumpFilter || t.assignedDate === dateJumpFilter) {
          overdueStudy.push(entry);
        }
      } else {
        if (t.assignedDate > horizonEndISO) totalBeyondHorizon += 1;
        const list = dayMap.get(t.assignedDate) || [];
        list.push(entry);
        dayMap.set(t.assignedDate, list);
      }
    }

    if (mode !== 'study' && t.completed && Array.isArray(t.revisionDates)) {
      t.revisionDates.forEach((d, idx) => {
        if (!d) return;
        const entry: TimelineEntry = {
          kind: 'revision',
          dateISO: d,
          topic: t,
          cycleNum: t.revisionLevel + idx + 1,
          totalPlannedCycles,
          completedCyclesCount,
        };
        if (d < todayISO) {
          if (!dateJumpFilter || d === dateJumpFilter) {
            overdueRevisions.push(entry);
          }
        } else {
          if (d > horizonEndISO) totalBeyondHorizon += 1;
          const list = dayMap.get(d) || [];
          list.push(entry);
          dayMap.set(d, list);
        }
      });
    }
  }

  overdueStudy.sort((a, b) => a.dateISO.localeCompare(b.dateISO));
  overdueRevisions.sort((a, b) => a.dateISO.localeCompare(b.dateISO));

  const days: TimelineDayGroup[] = [];
  if (dateJumpFilter && dateJumpFilter >= todayISO) {
    const { weekday, displayDate } = formatShortDayLabel(dateJumpFilter);
    const diff = diffDaysISO(todayISO, dateJumpFilter);
    days.push({
      dateISO: dateJumpFilter,
      weekdayLabel: weekday,
      displayDate,
      relLabel: diff === 0 ? 'Today' : diff === 1 ? 'Tomorrow' : `In ${diff}d`,
      isToday: diff === 0,
      isTomorrow: diff === 1,
      items: dayMap.get(dateJumpFilter) || [],
    });
  } else if (!dateJumpFilter) {
    for (let offset = 0; offset < safeDays; offset += 1) {
      const dateISO = addDaysISO(todayISO, offset);
      const { weekday, displayDate } = formatShortDayLabel(dateISO);
      days.push({
        dateISO,
        weekdayLabel: weekday,
        displayDate,
        relLabel: offset === 0 ? 'Today' : offset === 1 ? 'Tomorrow' : `+${offset}d`,
        isToday: offset === 0,
        isTomorrow: offset === 1,
        items: dayMap.get(dateISO) || [],
      });
    }
  }

  return {
    overdueStudy,
    overdueRevisions,
    days,
    historyDays: [],
    totalBeyondHorizon,
    horizonEndISO,
  };
}

/**
 * Removes orphaned subject/topic custom revision interval overrides and dead bundle topic references
 * whenever subjects or topics are deleted or cleared.
 */
export function pruneOrphanedScheduleConfig(
  config: RevisionScheduleConfig,
  validSubjectIds: ReadonlySet<string>,
  validTopicIds: ReadonlySet<string>
): RevisionScheduleConfig {
  let changed = false;

  const nextSubjectIntervals: Record<string, number[]> = {};
  for (const [subId, arr] of Object.entries(config.subjectIntervals || {})) {
    if (validSubjectIds.has(subId)) {
      nextSubjectIntervals[subId] = arr;
    } else {
      changed = true;
    }
  }

  const nextTopicIntervals: Record<string, number[]> = {};
  for (const [topId, arr] of Object.entries(config.topicIntervals || {})) {
    if (validTopicIds.has(topId)) {
      nextTopicIntervals[topId] = arr;
    } else {
      changed = true;
    }
  }

  const nextBundles = (config.bundles || [])
    .map((b) => {
      const keptTopicIds = (b.topicIds || []).filter((tid) => validTopicIds.has(tid));
      if (keptTopicIds.length !== (b.topicIds || []).length) {
        changed = true;
      }
      if (b.subjectId && !validSubjectIds.has(b.subjectId)) {
        changed = true;
      }
      return {
        ...b,
        subjectId: b.subjectId && validSubjectIds.has(b.subjectId) ? b.subjectId : '',
        topicIds: keptTopicIds,
      };
    })
    .filter((b) => {
      if (b.topicIds.length === 0) {
        changed = true;
        return false;
      }
      return true;
    });

  if (!changed) return config;

  return {
    ...config,
    subjectIntervals: nextSubjectIntervals,
    topicIntervals: nextTopicIntervals,
    bundles: nextBundles,
  };
}

