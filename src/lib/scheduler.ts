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

export function resolveRevisionRuleForTopic(
  topic: SyllabusTopic,
  config: RevisionScheduleConfig
): { intervals: number[]; source: 'topic' | 'bundle' | 'subject' | 'global'; ruleLabel: string } {
  const topicRule = config.topicIntervals[topic.id];
  if (Array.isArray(topicRule) && topicRule.length > 0) {
    return { intervals: [...topicRule].sort((a, b) => a - b), source: 'topic', ruleLabel: 'Topic Rule' };
  }

  const matchedBundle = config.bundles.find(
    (b) => b.topicIds.includes(topic.id) && Array.isArray(b.intervals) && b.intervals.length > 0
  );
  if (matchedBundle) {
    return {
      intervals: [...matchedBundle.intervals].sort((a, b) => a - b),
      source: 'bundle',
      ruleLabel: `Bundle: ${matchedBundle.name}`,
    };
  }

  const subjectRule = config.subjectIntervals[topic.subjectId];
  if (Array.isArray(subjectRule) && subjectRule.length > 0) {
    return { intervals: [...subjectRule].sort((a, b) => a - b), source: 'subject', ruleLabel: 'Subject Rule' };
  }

  const fallback =
    Array.isArray(config.globalIntervals) && config.globalIntervals.length > 0
      ? config.globalIntervals
      : [1, 3, 7, 15, 30];
  return { intervals: [...fallback].sort((a, b) => a - b), source: 'global', ruleLabel: 'Global Default' };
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

export function scheduleRevisionsWithCap(
  completionDateISO: string,
  intervals: number[],
  existingCounts: Record<string, number>,
  dailyCap: number,
  cutoffDateISO?: string
): string[] {
  const safeCap = Math.max(1, dailyCap || 6);
  const localCounts: Record<string, number> = { ...existingCounts };
  const dates: string[] = [];

  for (const dayOffset of intervals) {
    let candidate = addDaysISO(completionDateISO, Math.max(1, Math.round(dayOffset)));
    if (dates.length > 0 && candidate <= dates[dates.length - 1]) {
      candidate = addDaysISO(dates[dates.length - 1], 1);
    }
    let guard = 0;
    while (((localCounts[candidate] || 0) >= safeCap || dates.includes(candidate)) && guard < 60) {
      candidate = addDaysISO(candidate, 1);
      guard += 1;
    }
    if (cutoffDateISO && candidate > cutoffDateISO) {
      continue;
    }
    if (!dates.includes(candidate)) {
      dates.push(candidate);
      localCounts[candidate] = (localCounts[candidate] || 0) + 1;
    }
  }

  return dates.sort();
}

function resolveEffectiveRevisionCutoff(
  config: RevisionScheduleConfig,
  subjectExamDate?: string
): string | undefined {
  if (config.horizonMode === 'custom_date') {
    return config.horizonCustomDate || subjectExamDate || config.examCutoffDate || undefined;
  }
  if (config.horizonMode === 'max_count') {
    return subjectExamDate || config.examCutoffDate || undefined;
  }
  return subjectExamDate || config.examCutoffDate || undefined;
}

function buildProgressiveIntervalSequence(
  baseIntervals: number[],
  targetCount: number
): number[] {
  const clean = Array.from(
    new Set(baseIntervals.filter((n) => Number.isFinite(n) && n >= 1).map((n) => Math.round(n)))
  ).sort((a, b) => a - b);
  const seed = clean.length > 0 ? clean : [1, 3, 7, 15, 30];
  if (targetCount <= seed.length) {
    return seed.slice(0, Math.max(1, targetCount));
  }
  const out = [...seed];
  const lastStep =
    seed.length >= 2 ? Math.max(7, seed[seed.length - 1] - seed[seed.length - 2]) : Math.max(7, seed[0]);
  let step = lastStep;
  while (out.length < targetCount) {
    step = Math.min(45, Math.max(7, Math.round(step * 1.35)));
    out.push(out[out.length - 1] + step);
  }
  return out;
}

export function completeTopicStudy(
  topic: SyllabusTopic,
  completionDateISO: string,
  allTopics: SyllabusTopic[],
  config: RevisionScheduleConfig,
  subjectExamDate?: string
): SyllabusTopic {
  const { intervals } = resolveRevisionRuleForTopic(topic, config);
  const effectiveIntervals =
    config.horizonMode === 'max_count'
      ? buildProgressiveIntervalSequence(intervals, Math.max(1, config.horizonCount || intervals.length))
      : intervals;
  const counts = countRevisionsByDate(allTopics, topic.id);
  const cutoff = resolveEffectiveRevisionCutoff(config, subjectExamDate);
  const revisionDates = scheduleRevisionsWithCap(
    completionDateISO,
    effectiveIntervals,
    counts,
    config.dailyRevisionCap,
    cutoff
  );
  return {
    ...topic,
    completed: true,
    completionDate: completionDateISO,
    revisionDates,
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
  const cutoff = resolveEffectiveRevisionCutoff(config, subjectExamDate);

  const { intervals } = resolveRevisionRuleForTopic(topic, config);
  const extendedIntervals =
    config.horizonMode === 'max_count'
      ? buildProgressiveIntervalSequence(intervals, Math.max(1, config.horizonCount || intervals.length))
      : intervals;

  const prevBaseOffset =
    nextLevel > 0
      ? extendedIntervals[Math.min(nextLevel - 1, extendedIntervals.length - 1)] || 0
      : 0;

  let remainingBase = extendedIntervals.slice(nextLevel);
  // Keep continuous spaced maintenance loop active past preset end unless max_count explicitly reached
  if (remainingBase.length === 0) {
    if (config.horizonMode === 'max_count') {
      remainingBase = confidence === 'struggled' ? [prevBaseOffset + 2] : [];
    } else {
      const n = extendedIntervals.length;
      const tailGap =
        n >= 2
          ? Math.max(10, extendedIntervals[n - 1] - extendedIntervals[n - 2])
          : Math.max(10, extendedIntervals[0] || 14);
      const nextStep = Math.min(45, Math.max(10, Math.round(tailGap * 1.25)));
      remainingBase = [prevBaseOffset + nextStep];
    }
  }

  const rawDeltas = remainingBase.map((d) => Math.max(1, d - prevBaseOffset));

  let nextIntervals: number[];
  if (confidence === 'struggled') {
    const tail: number[] = [];
    let cursor = 2;
    for (const delta of rawDeltas) {
      const scaledGap = Math.max(3, Math.round(delta * 0.65));
      cursor = Math.max(cursor + 3, scaledGap);
      tail.push(cursor);
    }
    nextIntervals = [2, ...tail];
  } else if (confidence === 'mastered') {
    const out: number[] = [];
    let cursor = 0;
    for (const delta of rawDeltas) {
      const scaled = Math.max(4, Math.round(delta * 1.4));
      cursor = Math.max(cursor + 4, scaled);
      out.push(cursor);
    }
    nextIntervals = out;
  } else {
    const out: number[] = [];
    let cursor = 0;
    for (const delta of rawDeltas) {
      cursor = Math.max(cursor + 3, delta);
      out.push(cursor);
    }
    nextIntervals = out;
  }

  const newDates = scheduleRevisionsWithCap(
    reviewDateISO,
    nextIntervals,
    counts,
    config.dailyRevisionCap,
    cutoff
  );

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

  // Shift overdue revision dates forward to today/available days under daily cap & horizon cutoff
  const baseCounts = countRevisionsByDate(
    updated.map((t) => ({
      ...t,
      revisionDates: (t.revisionDates || []).filter((d) => d >= todayISO),
    }))
  );

  updated = updated.map((t) => {
    if (!t.completed || !t.revisionDates || t.revisionDates.length === 0) return t;
    const overdueCount = t.revisionDates.filter((d) => d < todayISO).length;
    if (overdueCount === 0) return t;

    const futureDates = t.revisionDates.filter((d) => d >= todayISO);
    const maxDate = resolveEffectiveRevisionCutoff(config, subjectExamMap.get(t.subjectId)) || '';
    const rescheduled: string[] = [];
    let candidate = todayISO;
    for (let i = 0; i < overdueCount; i += 1) {
      let guard = 0;
      while (
        ((baseCounts[candidate] || 0) >= Math.max(1, config.dailyRevisionCap || 6) ||
          rescheduled.includes(candidate) ||
          futureDates.includes(candidate)) &&
        guard < 30
      ) {
        candidate = addDaysISO(candidate, 1);
        guard += 1;
      }
      if (maxDate && maxDate >= todayISO && candidate > maxDate) {
        break;
      }
      baseCounts[candidate] = (baseCounts[candidate] || 0) + 1;
      rescheduled.push(candidate);
      candidate = addDaysISO(candidate, 2);
    }

    const merged = Array.from(new Set([...rescheduled, ...futureDates])).sort();
    return { ...t, revisionDates: merged };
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

export function snoozeTopicNextRevision(
  topic: SyllabusTopic,
  days: number = 1,
  cutoffDateISO?: string
): SyllabusTopic {
  if (!topic.completed || !Array.isArray(topic.revisionDates) || topic.revisionDates.length === 0) {
    return topic;
  }
  const shift = Math.max(1, Math.round(days));
  const [first, ...rest] = topic.revisionDates;
  let shifted = addDaysISO(first, shift);
  if (cutoffDateISO && shifted > cutoffDateISO) {
    shifted = cutoffDateISO;
  }
  const merged = Array.from(new Set([shifted, ...rest])).sort();
  return {
    ...topic,
    revisionDates: merged,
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
