import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUp,
  BookOpen,
  Brain,
  Calendar,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Compass,
  Edit3,
  ExternalLink,
  FileDown,
  FolderArchive,
  GripVertical,
  Layers,
  Link2,
  ListChecks,
  Minus,
  Palette,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Target,
  Trash2,
  X,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { NumericDraftInput } from '../common/NumericDraftInput';
import { exportSyllabusRoadmapToPdf } from '../../lib/pdfExport';
import {
  buildSyllabusMonthMatrix,
  computeSyllabusTelemetry,
  simulateRevisionChain,
} from '../../lib/dashboardHelpers';
import {
  addDaysISO,
  buildExtendedRevisionCalendarTimeline,
  formatLocalDateISO,
  parseRevisionIntervalsText,
  resolveEffectiveStopHorizon,
  resolveRevisionRuleForTopic,
} from '../../lib/scheduler';
import { getSubjectColorTheme, SUBJECT_COLOR_ORDER, SUBJECT_COLOR_THEMES } from '../../lib/subjectColors';
import { nearestSubjectColorKey } from '../../lib/colorEngine';
import { ProColorPicker } from '../common/ProColorPicker';
import { sanitizeExternalUrl } from '../../lib/urlHelpers';
import { getSectionMemory, patchSectionMemory } from '../../lib/sectionMemory';
import { useScrollMemory } from '../../lib/useScrollMemory';
import { computeQuestStats } from '../../lib/canvasQuestEngine';
import type {
  DifficultyLevel,
  RevisionHorizonMode,
  RevisionScheduleConfig,
  RevisionScopeType,
  Subject,
  SubjectColorKey,
  SyllabusTopic,
  WeightagePriority,
} from '../../types/study';

const PRESET_LOOPS: Array<{ label: string; intervals: number[] }> = [
  { label: 'Standard', intervals: [1, 3, 7, 7] },
  { label: 'Memory Curve', intervals: [1, 2, 4, 7, 14] },
  { label: 'Exam Crunch', intervals: [1, 2, 3, 5, 5] },
  { label: 'Light', intervals: [2, 5, 14, 14] },
  { label: 'Long Term', intervals: [1, 3, 7, 15, 30] },
];

type ConfirmDialogState =
  | { kind: 'clear-topics'; subject: Subject; count: number }
  | { kind: 'delete-subject'; subject: Subject; count: number }
  | { kind: 'delete-topic'; topic: SyllabusTopic }
  | null;

function TopicSequenceInput({
  topicId,
  chapter,
  currentIndex,
  total,
  onCommit,
}: {
  topicId: string;
  chapter: string;
  currentIndex: number;
  total: number;
  onCommit: (topicId: string, zeroBasedIndex: number) => void;
}) {
  const [draft, setDraft] = useState(String(currentIndex + 1));
  const [focused, setFocused] = useState(false);

  const displayVal = focused ? draft : String(currentIndex + 1);

  const commit = () => {
    setFocused(false);
    const parsed = Number.parseInt(draft, 10);
    if (!Number.isFinite(parsed) || parsed < 1) {
      setDraft(String(currentIndex + 1));
      return;
    }
    const clamped = Math.min(total, Math.max(1, parsed)) - 1;
    if (clamped !== currentIndex) {
      onCommit(topicId, clamped);
    }
    setDraft(String(clamped + 1));
  };

  return (
    <label
      className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-mono font-bold text-slate-600 dark:text-slate-300 shrink-0"
      title={`Sequence #${currentIndex + 1} of ${total} — edit number and press Enter to reorder`}
    >
      <span className="text-slate-400">#</span>
      <input
        type="text"
        inputMode="numeric"
        aria-label={`Sequence number for ${chapter}`}
        value={displayVal}
        onFocus={(e) => {
          setFocused(true);
          setDraft(String(currentIndex + 1));
          e.currentTarget.select();
        }}
        onChange={(e) => setDraft(e.target.value.replace(/[^0-9]/g, ''))}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.currentTarget.blur();
          } else if (e.key === 'Escape') {
            setDraft(String(currentIndex + 1));
            setFocused(false);
            e.currentTarget.blur();
          }
        }}
        className="w-6 bg-transparent text-center font-mono font-extrabold text-[11px] focus:outline-none tabular-nums"
      />
    </label>
  );
}

export function SyllabusView() {
  const {
    subjects,
    topics,
    scheduleConfig,
    preferences,
    addSubject,
    updateSubject,
    cycleSubjectColorTheme,
    deleteSubject,
    clearSubjectTopics,
    addTopic,
    updateTopic,
    deleteTopic,
    restoreTopic,
    toggleTopicComplete,
    logTopicRevision,
    recalculateCompletedTopicsSchedule,
    reorderTopicInSubject,
    reorderTopicByDrop,
    snoozeTopicNextRevision,
    rebalanceOverdue,
    updateScheduleConfig,
    saveRevisionBundle,
    deleteRevisionBundle,
    openTopicAllResourcesInCanvas,
    openInCanvas,
    setActiveSection,
    setSelectedNoteId,
    createNote,
    setSelectedFlashcardDeckId,
    setSelectedMcqDeckId,
    setSettingsModalOpen,
    notes,
    resources,
    flashcards,
    mcqs,
    canvasWorkspace,
    generateQuestFromTopic,
    showToast,
  } = useStudy();

  const todayISO = formatLocalDateISO();
  const initialSylMem = useRef(getSectionMemory().syllabus).current;
  const [subjectFilter, setSubjectFilter] = useState<string>(() => {
    if (initialSylMem.subjectFilter && subjects.some((s) => s.id === initialSylMem.subjectFilter)) {
      return initialSylMem.subjectFilter;
    }
    return subjects[0]?.id || '';
  });
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'completed' | 'due'>(
    initialSylMem.statusFilter
  );
  const [topicSearch, setTopicSearch] = useState('');
  const [priorityFilter, setPriorityFilter] = useState<'all' | WeightagePriority>('all');
  const [timelineSubjectScope, setTimelineSubjectScope] = useState<'all' | 'active'>('all');
  const [editingSubjectId, setEditingSubjectId] = useState<string | null>(null);
  const [editSubName, setEditSubName] = useState('');
  const [editSubCode, setEditSubCode] = useState('');
  const [dragTopicId, setDragTopicId] = useState<string | null>(null);
  const [dropIndicator, setDropIndicator] = useState<{ targetId: string; position: 'before' | 'after' } | null>(null);
  const pointerInteractiveRef = useRef(false);

  // Bundle Mode selection
  const [bundleMode, setBundleMode] = useState(initialSylMem.bundleMode);
  const [selectedBundleIds, setSelectedBundleIds] = useState<string[]>(initialSylMem.selectedBundleIds);

  // Right Timeline States (30 days default + Load More +20)
  const [daysToShow, setDaysToShow] = useState(initialSylMem.daysToShow || 30);
  const [overdueExpanded, setOverdueExpanded] = useState(initialSylMem.overdueExpanded);
  const [showScrollToday, setShowScrollToday] = useState(false);
  const [monthGridOpen, setMonthGridOpen] = useState(initialSylMem.monthGridOpen);
  const [calMonth, setCalMonth] = useState(() => {
    if (initialSylMem.calMonth) return initialSylMem.calMonth;
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });
  const [rightFilter, setRightFilter] = useState<'all' | 'study' | 'revision' | 'history'>(() =>
    initialSylMem.rightFilter === 'subject' ? 'all' : initialSylMem.rightFilter
  );
  const [dateJumpFilter, setDateJumpFilter] = useState(initialSylMem.dateJumpFilter);
  const outerScrollRef = useRef<HTMLDivElement | null>(null);
  const leftScrollRef = useRef<HTMLDivElement | null>(null);
  const timelineScrollRef = useRef<HTMLElement | null>(null);
  useScrollMemory(outerScrollRef, 'syllabus:outer');
  useScrollMemory(leftScrollRef, 'syllabus:topic-cards');
  useScrollMemory(timelineScrollRef, 'syllabus:right');

  // Subject & Topic Forms / Modals
  const [showAddSubject, setShowAddSubject] = useState(initialSylMem.openedWindow === 'add-subject');
  const [newSubName, setNewSubName] = useState(initialSylMem.newSubDraft?.name || '');
  const [newSubCode, setNewSubCode] = useState(initialSylMem.newSubDraft?.code || '');
  const [newSubExam, setNewSubExam] = useState(initialSylMem.newSubDraft?.examDate || '');
  const [newSubColor, setNewSubColor] = useState<SubjectColorKey>(initialSylMem.newSubDraft?.color || 'indigo');

  const [showAddTopic, setShowAddTopic] = useState(initialSylMem.openedWindow === 'add-topic');
  const [newTopicSubject, setNewTopicSubject] = useState(
    initialSylMem.newTopicDraft?.subjectId || subjects[0]?.id || ''
  );
  const [newTopicUnit, setNewTopicUnit] = useState(initialSylMem.newTopicDraft?.unit || '');
  const [newTopicTitle, setNewTopicTitle] = useState(initialSylMem.newTopicDraft?.chapter || '');
  const [newTopicHours, setNewTopicHours] = useState(initialSylMem.newTopicDraft?.hours ?? 4);
  const [newTopicWeightage, setNewTopicWeightage] = useState<WeightagePriority>(
    initialSylMem.newTopicDraft?.weightage || 'A'
  );
  const [newTopicDifficulty, setNewTopicDifficulty] = useState<DifficultyLevel>(
    initialSylMem.newTopicDraft?.difficulty || 'medium'
  );
  const [newTopicAssignedDate, setNewTopicAssignedDate] = useState(
    initialSylMem.newTopicDraft?.assignedDate || ''
  );

  const [editingTopic, setEditingTopic] = useState<SyllabusTopic | null>(() => {
    if (initialSylMem.openedWindow === 'edit-topic' && initialSylMem.editingTopicId) {
      return topics.find((t) => t.id === initialSylMem.editingTopicId) || null;
    }
    return null;
  });
  const [colorPickerOpen, setColorPickerOpen] = useState(false);
  useEffect(() => {
    if (!colorPickerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setColorPickerOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [colorPickerOpen]);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState>(null);
  const [confirmCodeInput, setConfirmCodeInput] = useState('');
  const [deletedTopicUndo, setDeletedTopicUndo] = useState<{
    topic: SyllabusTopic;
    index: number;
    subjectCode: string;
  } | null>(null);
  const undoTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setConfirmCodeInput('');
  }, [confirmDialog]);

  useEffect(() => {
    return () => {
      if (undoTimerRef.current !== null) window.clearTimeout(undoTimerRef.current);
    };
  }, []);
  const [topicLinksModalTopicId, setTopicLinksModalTopicId] = useState<string | null>(() =>
    initialSylMem.openedWindow === 'topic-links' ? initialSylMem.topicLinksModalTopicId : null
  );

  // Revision Loop Planner Modal
  const [revisionModalOpen, setRevisionModalOpen] = useState(
    initialSylMem.openedWindow === 'revision-planner'
  );

  useEffect(() => {
    if (!revisionModalOpen && !editingTopic && !confirmDialog && !topicLinksModalTopicId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (confirmDialog) {
        setConfirmDialog(null);
      } else if (editingTopic) {
        setEditingTopic(null);
      } else if (topicLinksModalTopicId) {
        setTopicLinksModalTopicId(null);
      } else if (revisionModalOpen) {
        setRevisionModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [revisionModalOpen, editingTopic, confirmDialog, topicLinksModalTopicId]);
  const [revScope, setRevScope] = useState<RevisionScopeType>(
    initialSylMem.revisionDraft?.scope || 'global'
  );
  const [revSubjectId, setRevSubjectId] = useState(
    initialSylMem.revisionDraft?.subjectId || subjects[0]?.id || ''
  );
  const [revTopicId, setRevTopicId] = useState(
    initialSylMem.revisionDraft?.topicId || topics[0]?.id || ''
  );
  const [revIntervalsText, setRevIntervalsText] = useState(
    initialSylMem.revisionDraft?.intervalsText || scheduleConfig.globalIntervals.join(', ')
  );
  const [horizonMode, setHorizonMode] = useState<RevisionHorizonMode>(
    initialSylMem.revisionDraft?.horizonMode || scheduleConfig.horizonMode || 'exam_date'
  );
  const [horizonCount, setHorizonCount] = useState<number>(
    initialSylMem.revisionDraft?.horizonCount ?? scheduleConfig.horizonCount ?? 5
  );
  const [horizonCustomDate, setHorizonCustomDate] = useState<string>(
    initialSylMem.revisionDraft?.horizonCustomDate || scheduleConfig.horizonCustomDate || addDaysISO(todayISO, 45)
  );
  const [skipOffWeekdaysForRevisions, setSkipOffWeekdaysForRevisions] = useState<boolean>(
    Boolean(scheduleConfig.skipOffWeekdaysForRevisions)
  );
  const [bundleName, setBundleName] = useState('');
  const [bundleSubjectId, setBundleSubjectId] = useState(subjects[0]?.id || '');
  const [bundleTopicIds, setBundleTopicIds] = useState<string[]>([]);
  const [editingBundleId, setEditingBundleId] = useState<string | null>(null);
  const prevRevModalOpenRef = useRef(revisionModalOpen);

  useEffect(() => {
    const wasOpen = prevRevModalOpenRef.current;
    prevRevModalOpenRef.current = revisionModalOpen;
    if (!wasOpen && revisionModalOpen) {
      setHorizonMode(scheduleConfig.horizonMode || 'exam_date');
      setHorizonCount(scheduleConfig.horizonCount || 5);
      setHorizonCustomDate(scheduleConfig.horizonCustomDate || addDaysISO(todayISO, 45));
      setSkipOffWeekdaysForRevisions(Boolean(scheduleConfig.skipOffWeekdaysForRevisions));
      if (revScope === 'global') {
        setRevIntervalsText(scheduleConfig.globalIntervals.join(', '));
      } else if (revScope === 'subject') {
        const sid = revSubjectId || subjects[0]?.id || '';
        setRevSubjectId(sid);
        setRevIntervalsText((scheduleConfig.subjectIntervals[sid] || scheduleConfig.globalIntervals).join(', '));
      } else if (revScope === 'topic') {
        const tid = revTopicId || topics[0]?.id || '';
        setRevTopicId(tid);
        const topSubId = topics.find((t) => t.id === tid)?.subjectId || '';
        const inherited =
          scheduleConfig.topicIntervals[tid] ||
          scheduleConfig.subjectIntervals[topSubId] ||
          scheduleConfig.globalIntervals;
        setRevIntervalsText(inherited.join(', '));
      }
    }
  }, [revisionModalOpen, revScope, revSubjectId, revTopicId, scheduleConfig, subjects, topics, todayISO]);

  useEffect(() => {
    const openedWindow = revisionModalOpen
      ? 'revision-planner'
      : topicLinksModalTopicId
        ? 'topic-links'
        : editingTopic
          ? 'edit-topic'
          : showAddTopic
            ? 'add-topic'
            : showAddSubject
              ? 'add-subject'
              : 'none';
    patchSectionMemory('syllabus', {
      subjectFilter,
      statusFilter,
      bundleMode,
      selectedBundleIds,
      daysToShow,
      overdueExpanded,
      monthGridOpen,
      calMonth,
      rightFilter,
      dateJumpFilter,
      openedWindow,
      editingTopicId: editingTopic?.id || null,
      topicLinksModalTopicId,
      newSubDraft: {
        name: newSubName,
        code: newSubCode,
        examDate: newSubExam,
        color: newSubColor,
      },
      newTopicDraft: {
        subjectId: newTopicSubject,
        unit: newTopicUnit,
        chapter: newTopicTitle,
        hours: newTopicHours,
        weightage: newTopicWeightage,
        difficulty: newTopicDifficulty,
        assignedDate: newTopicAssignedDate,
      },
      revisionDraft: {
        scope: revScope,
        subjectId: revSubjectId,
        topicId: revTopicId,
        intervalsText: revIntervalsText,
        horizonMode,
        horizonCount,
        horizonCustomDate,
      },
    });
  }, [
    subjectFilter,
    statusFilter,
    bundleMode,
    selectedBundleIds,
    daysToShow,
    overdueExpanded,
    monthGridOpen,
    calMonth,
    rightFilter,
    dateJumpFilter,
    revisionModalOpen,
    topicLinksModalTopicId,
    editingTopic,
    showAddTopic,
    showAddSubject,
    newSubName,
    newSubCode,
    newSubExam,
    newSubColor,
    newTopicSubject,
    newTopicUnit,
    newTopicTitle,
    newTopicHours,
    newTopicWeightage,
    newTopicDifficulty,
    newTopicAssignedDate,
    revScope,
    revSubjectId,
    revTopicId,
    revIntervalsText,
    horizonMode,
    horizonCount,
    horizonCustomDate,
  ]);

  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const subjectIndexMap = useMemo(() => new Map(subjects.map((s, i) => [s.id, i])), [subjects]);

  // O(1) pre-indexed lookup maps per topic (avoids O(N*M) scans inside every topic card render)
  const linkedNoteCountMap = useMemo(() => {
    const m = new Map<string, number>();
    for (const n of notes) {
      if (!n.trashed && n.topicId) m.set(n.topicId, (m.get(n.topicId) || 0) + 1);
    }
    return m;
  }, [notes]);

  const linkedResCountMap = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of resources) {
      if (r.topicId) m.set(r.topicId, (m.get(r.topicId) || 0) + 1);
    }
    return m;
  }, [resources]);

  const linkedFcCountMap = useMemo(() => {
    const m = new Map<string, number>();
    for (const f of flashcards) {
      if (f.topicId) m.set(f.topicId, (m.get(f.topicId) || 0) + 1);
    }
    return m;
  }, [flashcards]);

  const linkedMcqCountMap = useMemo(() => {
    const m = new Map<string, number>();
    for (const q of mcqs) {
      if (q.topicId) m.set(q.topicId, (m.get(q.topicId) || 0) + 1);
    }
    return m;
  }, [mcqs]);

  const topicQuestMap = useMemo(() => {
    const m = new Map<string, NonNullable<typeof canvasWorkspace.customQuests>[number]>();
    for (const q of canvasWorkspace.customQuests || []) {
      if (q.topicId && !m.has(q.topicId)) m.set(q.topicId, q);
    }
    return m;
  }, [canvasWorkspace.customQuests]);

  React.useEffect(() => {
    if (subjects.length === 0) {
      if (subjectFilter !== '') setSubjectFilter('');
      if (newTopicSubject !== '') setNewTopicSubject('');
      return;
    }
    if (!subjectFilter || !subjects.some((s) => s.id === subjectFilter)) {
      setSubjectFilter(subjects[0].id);
    }
    if (!newTopicSubject || !subjects.some((s) => s.id === newTopicSubject)) {
      setNewTopicSubject(subjects[0].id);
    }
  }, [subjects, subjectFilter, newTopicSubject]);

  const activeSubject = useMemo(
    () => (subjectFilter ? subjectMap.get(subjectFilter) || subjects[0] || null : null),
    [subjectFilter, subjectMap, subjects]
  );

  const telemetry = useMemo(
    () => computeSyllabusTelemetry(topics, subjects, scheduleConfig, todayISO, preferences.targetEndDate),
    [topics, subjects, scheduleConfig, todayISO, preferences.targetEndDate]
  );

  const nearestExamInfo = useMemo(() => {
    const candidates: Array<{ date: string; label: string }> = [];
    for (const s of subjects) {
      if (s.examDate && s.examDate >= todayISO) {
        candidates.push({ date: s.examDate, label: s.code || s.name });
      }
    }
    if (scheduleConfig.examCutoffDate && scheduleConfig.examCutoffDate >= todayISO) {
      candidates.push({ date: scheduleConfig.examCutoffDate, label: 'Cutoff' });
    }
    candidates.sort((a, b) => a.date.localeCompare(b.date));
    if (candidates.length === 0) return { days: null as number | null, label: 'No exam date' };
    const ms = Date.parse(`${candidates[0].date}T00:00:00Z`) - Date.parse(`${todayISO}T00:00:00Z`);
    return {
      days: Math.max(0, Math.round(ms / 86_400_000)),
      label: `${candidates[0].label} (${candidates[0].date.slice(5)})`,
    };
  }, [subjects, scheduleConfig.examCutoffDate, todayISO]);

  const filteredTopics = useMemo(() => {
    const q = topicSearch.trim().toLowerCase();
    return topics.filter((t) => {
      if (subjectFilter !== 'all' && t.subjectId !== subjectFilter) return false;
      if (statusFilter === 'pending' && t.completed) return false;
      if (statusFilter === 'completed' && !t.completed) return false;
      if (statusFilter === 'due' && (!t.completed || !(t.revisionDates || []).some((d) => d <= todayISO))) {
        return false;
      }
      if (priorityFilter !== 'all' && t.weightage !== priorityFilter) return false;
      if (q) {
        const hay = `${t.chapter} ${t.unit}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [topics, subjectFilter, statusFilter, priorityFilter, topicSearch, todayISO]);

  const hasActiveTopicFilters = statusFilter !== 'all' || priorityFilter !== 'all' || topicSearch.trim().length > 0;

  const subjectTopicRankMap = useMemo(() => {
    const map = new Map<string, { index: number; total: number }>();
    const bySub = new Map<string, SyllabusTopic[]>();
    for (const t of topics) {
      const list = bySub.get(t.subjectId) || [];
      list.push(t);
      bySub.set(t.subjectId, list);
    }
    for (const list of bySub.values()) {
      list.forEach((t, idx) => map.set(t.id, { index: idx, total: list.length }));
    }
    return map;
  }, [topics]);

  const revQuickStats = useMemo(() => {
    const plus7 = addDaysISO(todayISO, 7);
    let overdue = 0;
    let today = 0;
    let next7d = 0;
    let done = 0;
    for (const t of topics) {
      if (!t.completed) continue;
      done += (t.revisionHistory || []).length;
      for (const d of t.revisionDates || []) {
        if (d < todayISO) overdue += 1;
        else if (d === todayISO) today += 1;
        else if (d <= plus7) next7d += 1;
      }
    }
    return { overdue, today, next7d, done };
  }, [topics, todayISO]);

  const effectiveTimelineSubjectId =
    timelineSubjectScope === 'active' && activeSubject ? activeSubject.id : 'all';

  const extendedTimeline = useMemo(
    () =>
      buildExtendedRevisionCalendarTimeline({
        topics,
        todayISO,
        totalDays: daysToShow,
        subjectFilter: effectiveTimelineSubjectId,
        mode: rightFilter,
        dateJumpFilter,
      }),
    [topics, todayISO, daysToShow, effectiveTimelineSubjectId, rightFilter, dateJumpFilter]
  );

  const overdueTotalCount = extendedTimeline.overdueStudy.length + extendedTimeline.overdueRevisions.length;

  const monthCells = useMemo(
    () => buildSyllabusMonthMatrix(calMonth.year, calMonth.month, topics, subjects),
    [calMonth, topics, subjects]
  );

  const cycleWeightage = (topic: SyllabusTopic) => {
    const order: WeightagePriority[] = ['A', 'B', 'C'];
    const next = order[(order.indexOf(topic.weightage) + 1) % order.length];
    updateTopic(topic.id, { weightage: next });
  };

  const cycleDifficulty = (topic: SyllabusTopic) => {
    const order: DifficultyLevel[] = ['light', 'medium', 'hard'];
    const next = order[(order.indexOf(topic.difficulty) + 1) % order.length];
    updateTopic(topic.id, { difficulty: next });
  };

  const parseIntervals = (raw: string): number[] =>
    parseRevisionIntervalsText(raw, scheduleConfig.globalIntervals.length > 0 ? scheduleConfig.globalIntervals : [1, 3, 7, 7]);

  const loadScopeIntervals = (scope: RevisionScopeType, subId: string, topId: string) => {
    setRevScope(scope);
    if (scope !== 'bundle') {
      setEditingBundleId(null);
    }
    if (scope === 'global') {
      setRevIntervalsText(scheduleConfig.globalIntervals.join(', '));
    } else if (scope === 'subject') {
      const subArr = scheduleConfig.subjectIntervals[subId] || scheduleConfig.globalIntervals;
      setRevIntervalsText(subArr.join(', '));
    } else if (scope === 'topic') {
      const topSubId = topics.find((t) => t.id === topId)?.subjectId || '';
      const topArr =
        scheduleConfig.topicIntervals[topId] ||
        scheduleConfig.subjectIntervals[topSubId] ||
        scheduleConfig.globalIntervals;
      setRevIntervalsText(topArr.join(', '));
    } else if (scope === 'bundle') {
      if (!editingBundleId) {
        setRevIntervalsText(scheduleConfig.globalIntervals.join(', '));
      }
    }
  };

  const handleResetScopeOverride = () => {
    if (revScope === 'subject' && revSubjectId) {
      const nextMap = { ...scheduleConfig.subjectIntervals };
      delete nextMap[revSubjectId];
      updateScheduleConfig({ subjectIntervals: nextMap });
      setRevIntervalsText(scheduleConfig.globalIntervals.join(', '));
      showToast('Subject reset to Global Default loop', 'info');
    } else if (revScope === 'topic' && revTopicId) {
      const nextMap = { ...scheduleConfig.topicIntervals };
      delete nextMap[revTopicId];
      updateScheduleConfig({ topicIntervals: nextMap });
      const topSubId = topics.find((t) => t.id === revTopicId)?.subjectId || '';
      const fallback = scheduleConfig.subjectIntervals[topSubId] || scheduleConfig.globalIntervals;
      setRevIntervalsText(fallback.join(', '));
      showToast('Topic reset to inherited loop', 'info');
    }
  };

  const buildNextConfigForSave = (): RevisionScheduleConfig | null => {
    const intervals = parseIntervals(revIntervalsText);
    const commonPatch = {
      horizonMode,
      horizonCount: Math.max(1, Math.min(60, Math.round(Number(horizonCount) || 5))),
      horizonCustomDate,
      skipOffWeekdaysForRevisions,
    };
    if (revScope === 'global') {
      return { ...scheduleConfig, globalIntervals: intervals, ...commonPatch };
    }
    if (revScope === 'subject' && revSubjectId) {
      return {
        ...scheduleConfig,
        subjectIntervals: { ...scheduleConfig.subjectIntervals, [revSubjectId]: intervals },
        ...commonPatch,
      };
    }
    if (revScope === 'topic' && revTopicId) {
      return {
        ...scheduleConfig,
        topicIntervals: { ...scheduleConfig.topicIntervals, [revTopicId]: intervals },
        ...commonPatch,
      };
    }
    if (revScope === 'bundle') {
      if (!bundleName.trim() || bundleTopicIds.length === 0) {
        showToast('Enter a bundle name and select at least one topic', 'error');
        return null;
      }
      const nextBundle = {
        id: editingBundleId || `bundle-${Date.now()}`,
        name: bundleName.trim(),
        subjectId: bundleSubjectId,
        topicIds: bundleTopicIds,
        intervals,
      };
      saveRevisionBundle(nextBundle);
      setBundleName('');
      setBundleTopicIds([]);
      setSelectedBundleIds([]);
      setEditingBundleId(null);
      const nextBundles = scheduleConfig.bundles.some((b) => b.id === nextBundle.id)
        ? scheduleConfig.bundles.map((b) => (b.id === nextBundle.id ? nextBundle : b))
        : [...scheduleConfig.bundles, nextBundle];
      return {
        ...scheduleConfig,
        bundles: nextBundles,
        ...commonPatch,
      };
    }
    return { ...scheduleConfig, ...commonPatch };
  };

  const handleSaveRevisionRule = (applyToCompleted = false) => {
    const intervals = parseIntervals(revIntervalsText);
    const nextCfg = buildNextConfigForSave();
    if (!nextCfg) return;
    const commonPatch = {
      horizonMode: nextCfg.horizonMode,
      horizonCount: nextCfg.horizonCount,
      horizonCustomDate: nextCfg.horizonCustomDate,
      skipOffWeekdaysForRevisions: nextCfg.skipOffWeekdaysForRevisions,
    };
    if (revScope === 'global') {
      updateScheduleConfig({ globalIntervals: intervals, ...commonPatch });
      if (!applyToCompleted) showToast('Global default revision loop saved', 'success');
    } else if (revScope === 'subject' && revSubjectId) {
      updateScheduleConfig({
        subjectIntervals: { ...scheduleConfig.subjectIntervals, [revSubjectId]: intervals },
        ...commonPatch,
      });
      if (!applyToCompleted) showToast('Subject revision loop saved', 'success');
    } else if (revScope === 'topic' && revTopicId) {
      updateScheduleConfig({
        topicIntervals: { ...scheduleConfig.topicIntervals, [revTopicId]: intervals },
        ...commonPatch,
      });
      if (!applyToCompleted) showToast('Topic revision loop saved', 'success');
    } else {
      updateScheduleConfig(commonPatch);
    }
    if (applyToCompleted) {
      recalculateCompletedTopicsSchedule(nextCfg);
    }
  };

  const simulationRefExamDate = useMemo(() => {
    if (revScope === 'subject') {
      return subjectMap.get(revSubjectId)?.examDate || scheduleConfig.examCutoffDate;
    }
    if (revScope === 'topic') {
      const topicObj = topics.find((t) => t.id === revTopicId);
      return (topicObj ? subjectMap.get(topicObj.subjectId)?.examDate : '') || scheduleConfig.examCutoffDate;
    }
    if (revScope === 'bundle') {
      return subjectMap.get(bundleSubjectId)?.examDate || scheduleConfig.examCutoffDate;
    }
    return scheduleConfig.examCutoffDate;
  }, [revScope, revSubjectId, revTopicId, bundleSubjectId, subjectMap, topics, scheduleConfig.examCutoffDate]);

  const simulationHorizon = useMemo(
    () =>
      resolveEffectiveStopHorizon(
        {
          ...scheduleConfig,
          horizonMode,
          horizonCount,
          horizonCustomDate,
          skipOffWeekdaysForRevisions,
        },
        simulationRefExamDate
      ),
    [scheduleConfig, horizonMode, horizonCount, horizonCustomDate, skipOffWeekdaysForRevisions, simulationRefExamDate]
  );

  const simulationChain = useMemo(() => {
    const intervals = parseIntervals(revIntervalsText);
    return simulateRevisionChain(
      todayISO,
      intervals,
      horizonMode,
      horizonCount,
      horizonCustomDate,
      simulationRefExamDate,
      {
        offWeekdays: scheduleConfig.offWeekdays,
        skipOffWeekdays: skipOffWeekdaysForRevisions,
      }
    );
  }, [
    revIntervalsText,
    horizonMode,
    horizonCount,
    horizonCustomDate,
    simulationRefExamDate,
    skipOffWeekdaysForRevisions,
    scheduleConfig.offWeekdays,
    todayISO,
  ]);
  const activeSimulationSteps = useMemo(
    () => simulationChain.filter((s) => s.withinHorizon),
    [simulationChain]
  );

  const handleOpenTopicNotes = (topic: SyllabusTopic) => {
    const matched = notes.find((n) => !n.trashed && n.topicId === topic.id);
    if (matched) {
      setSelectedNoteId(matched.id);
      setActiveSection('notes');
      return;
    }
    const created = createNote({
      title: topic.chapter,
      subjectId: topic.subjectId,
      topicId: topic.id,
    });
    setSelectedNoteId(created.id);
    setActiveSection('notes');
    showToast(`Created study note for "${topic.chapter}"`, 'success');
  };

  const handleOpenTopicFlashcards = (topic: SyllabusTopic) => {
    const matched = flashcards.find((d) => d.topicId === topic.id);
    if (matched) {
      setSelectedFlashcardDeckId(matched.id);
      openInCanvas({
        kind: 'flashcard',
        entityId: matched.id,
        title: matched.title,
        subjectId: matched.subjectId || topic.subjectId,
        topicId: topic.id,
        targetPane: 'active',
      });
      return;
    }
    setActiveSection('practice');
  };

  const handleOpenTopicMcqs = (topic: SyllabusTopic) => {
    const matched = mcqs.find((d) => d.topicId === topic.id);
    if (matched) {
      setSelectedMcqDeckId(matched.id);
      openInCanvas({
        kind: 'mcq',
        entityId: matched.id,
        title: matched.title,
        subjectId: matched.subjectId || topic.subjectId,
        topicId: topic.id,
        targetPane: 'active',
      });
      return;
    }
    setActiveSection('practice');
  };

  const handleCreateSubject = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSubName.trim()) return;
    const created = addSubject({
      name: newSubName,
      code: newSubCode,
      examDate: newSubExam,
      colorTheme: newSubColor,
    });
    setNewTopicSubject(created.id);
    setSubjectFilter(created.id);
    setNewSubName('');
    setNewSubCode('');
    setNewSubExam('');
    setShowAddSubject(false);
  };

  const handleCreateTopic = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTopicTitle.trim() || !newTopicSubject) return;
    addTopic({
      subjectId: newTopicSubject,
      unit: newTopicUnit.trim() || 'General Unit',
      chapter: newTopicTitle.trim(),
      hours: Math.max(0.5, Number(newTopicHours) || 3),
      weightage: newTopicWeightage,
      difficulty: newTopicDifficulty,
      assignedDate: newTopicAssignedDate,
    });
    setNewTopicTitle('');
    setNewTopicAssignedDate('');
    setShowAddTopic(false);
  };

  const scrollToTodayCard = () => {
    const el = document.getElementById('timeline-today-card');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else if (timelineScrollRef.current) {
      timelineScrollRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const toggleOverdueFromSticky = () => {
    const next = !overdueExpanded;
    setOverdueExpanded(next);
    if (next && timelineScrollRef.current) {
      timelineScrollRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const pendingCount = topics.filter((t) => !t.completed).length;
  const completedCount = topics.length - pendingCount;

  const topicForLinksModal = topicLinksModalTopicId ? topics.find((t) => t.id === topicLinksModalTopicId) || null : null;
  const topicModalResources = useMemo(() => {
    if (!topicForLinksModal) return [];
    return resources.filter((r) => r.topicId === topicForLinksModal.id);
  }, [resources, topicForLinksModal]);

  return (
    <div ref={outerScrollRef} className="h-full flex flex-col min-h-0 overflow-y-auto lg:overflow-hidden">
      {/* Top Progress Bar + 5 Full-Width KPI Cards + Toolbar */}
      <div className="px-4 md:px-6 pt-3 pb-3 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2.5 shrink-0">
        {/* Progress Strip */}
        <div className="flex items-center gap-3">
          <div className="flex-1 h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-indigo-500 via-violet-500 to-emerald-500 transition-all duration-300"
              style={{ width: `${telemetry.overallCompletionPct}%` }}
            />
          </div>
          <span className="text-xs font-extrabold text-indigo-600 dark:text-indigo-400 tabular-nums shrink-0">
            {telemetry.overallCompletionPct}% ({completedCount}/{topics.length} topics · {telemetry.completedHours}/{telemetry.totalHours}h)
          </span>
        </div>

        {/* 5 Full-Width Distributed KPI Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          <div className="rounded-xl border border-indigo-200/80 dark:border-indigo-800/60 bg-indigo-50/70 dark:bg-indigo-950/35 px-3 py-2 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                Countdown
              </div>
              <div className="text-base font-display font-black text-indigo-950 dark:text-indigo-100 tabular-nums">
                {nearestExamInfo.days !== null ? `${nearestExamInfo.days}d` : '—'}
              </div>
            </div>
            <span className="text-[10px] font-semibold text-indigo-600/80 dark:text-indigo-300 truncate text-right">
              {nearestExamInfo.label}
            </span>
          </div>

          <div className="rounded-xl border border-amber-200/80 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/35 px-3 py-2 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                Pending Load
              </div>
              <div className="text-base font-display font-black text-amber-950 dark:text-amber-100 tabular-nums">
                {telemetry.pendingHours}h
              </div>
            </div>
            <span className="text-[10px] font-semibold text-amber-700/80 dark:text-amber-300 truncate text-right">
              {pendingCount} left
            </span>
          </div>

          <div className="rounded-xl border border-cyan-200/80 dark:border-cyan-800/60 bg-cyan-50/70 dark:bg-cyan-950/35 px-3 py-2 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-cyan-700 dark:text-cyan-400">
                Req. Pace
              </div>
              <div className="text-base font-display font-black text-cyan-950 dark:text-cyan-100 tabular-nums">
                {telemetry.requiredDailyPace}h/d
              </div>
            </div>
            <span className="text-[10px] font-semibold text-cyan-700/80 dark:text-cyan-300 truncate text-right">
              {pendingCount > 0 ? `${telemetry.availableStudyDays} active d` : topics.length > 0 ? 'All done' : 'Add topics'}
            </span>
          </div>

          <div className="rounded-xl border border-emerald-200/80 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/35 px-3 py-2 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                Safety Buffer
              </div>
              <div className="text-base font-display font-black text-emerald-950 dark:text-emerald-100 tabular-nums">
                {telemetry.safetyBufferDays}d
              </div>
            </div>
            <span className="text-[10px] font-semibold text-emerald-700/80 dark:text-emerald-300 truncate text-right">
              to cutoff
            </span>
          </div>

          <div className="col-span-2 sm:col-span-1 rounded-xl border border-rose-200/80 dark:border-rose-800/60 bg-rose-50/70 dark:bg-rose-950/35 px-3 py-2 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-rose-700 dark:text-rose-400">
                Due Rev
              </div>
              <div className="text-base font-display font-black text-rose-950 dark:text-rose-100 tabular-nums">
                {revQuickStats.overdue + revQuickStats.today}
              </div>
            </div>
            <span className="text-[10px] font-semibold text-rose-700/80 dark:text-rose-300 truncate text-right">
              {revQuickStats.overdue} ov · {revQuickStats.today} td
            </span>
          </div>
        </div>

        {/* Clean Action Bar (Manual Scheduling Only) */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-2">
            <Calendar className="w-3.5 h-3.5 text-indigo-500" />
            <span>Manual Date Scheduling • Edit any # sequence number to reorder chapters</span>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => {
                setBundleMode((v) => !v);
                setSelectedBundleIds([]);
              }}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-bold cursor-pointer whitespace-nowrap shrink-0 ${
                bundleMode
                  ? 'bg-purple-600 text-white border-purple-600'
                  : 'border-slate-200 dark:border-slate-700 hover:border-purple-400'
              }`}
            >
              <Layers className="w-3.5 h-3.5" /> Bundle Mode
            </button>

            <button
              type="button"
              onClick={() => setSettingsModalOpen(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:border-indigo-400 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Target className="w-3.5 h-3.5 text-indigo-500" /> Target Dates
            </button>

            <button
              type="button"
              onClick={() => setRevisionModalOpen(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:border-indigo-400 cursor-pointer whitespace-nowrap shrink-0"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-violet-500" /> Loop Rules
            </button>

            <button
              type="button"
              onClick={rebalanceOverdue}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-300 text-xs font-semibold hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer whitespace-nowrap shrink-0"
              title="Pack overdue study & revision items forward starting today"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Catch-Up
            </button>

            <button
              type="button"
              onClick={() =>
                exportSyllabusRoadmapToPdf({
                  targetExam: preferences.targetExam,
                  subjects,
                  topics,
                })
              }
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/30 text-indigo-700 dark:text-indigo-300 text-xs font-bold hover:border-indigo-400 cursor-pointer whitespace-nowrap shrink-0"
              title="Export Full Syllabus Roadmap & Revision Matrix to PDF"
            >
              <FileDown className="w-3.5 h-3.5" /> Export PDF
            </button>
          </div>
        </div>
      </div>

      {/* Bundle Mode Floating Configurator Dock */}
      {bundleMode && (
        <div className="px-4 md:px-6 py-2 bg-gradient-to-r from-purple-600 to-indigo-600 text-white flex flex-wrap items-center justify-between gap-2 text-xs font-semibold shrink-0">
          <span>
            Bundle Mode Active: {selectedBundleIds.length} topic(s) selected for custom spaced loop
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedBundleIds(filteredTopics.map((t) => t.id))}
              className="px-2.5 py-1 rounded bg-white/20 hover:bg-white/30 cursor-pointer"
            >
              Select Visible ({filteredTopics.length})
            </button>
            <button
              type="button"
              onClick={() => setSelectedBundleIds([])}
              className="px-2.5 py-1 rounded bg-white/20 hover:bg-white/30 cursor-pointer"
            >
              Clear
            </button>
            <button
              type="button"
              disabled={selectedBundleIds.length === 0}
              onClick={() => {
                setRevScope('bundle');
                setBundleTopicIds(selectedBundleIds);
                setBundleSubjectId(subjectFilter === 'all' ? subjects[0]?.id || '' : subjectFilter);
                setRevisionModalOpen(true);
              }}
              className="px-3 py-1 rounded bg-white text-indigo-700 font-bold disabled:opacity-50 cursor-pointer"
            >
              Configure Bundle Loop →
            </button>
          </div>
        </div>
      )}

      {/* Main 45% / 55% Split Workspace */}
      <div className="lg:flex-1 lg:min-h-0 flex flex-col lg:flex-row lg:overflow-hidden">
        {/* LEFT 45%: Syllabus Matrix (Fixed Header Controls + Independently Scrolling Topic Cards) */}
        <section
          aria-label="Syllabus Topics Matrix"
          className="w-full lg:w-[45%] flex flex-col lg:h-full lg:min-h-0 lg:overflow-hidden p-4 md:p-5 gap-3 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800"
        >
          <div data-testid="syllabus-fixed-controls" className="shrink-0 space-y-3">
          {/* Subject Tabs + Management Controls (No "All" Subject Tab) */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-0.5">
              {subjects.map((s, idx) => {
                const theme = getSubjectColorTheme(s, idx);
                const selected = (activeSubject?.id || subjectFilter) === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setSubjectFilter(s.id)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer whitespace-nowrap border transition-all ${
                      selected
                        ? `${theme.tabActiveCls} border-transparent`
                        : `${theme.badgeCls} hover:opacity-90`
                    }`}
                  >
                    <span className={`w-2 h-2 rounded-full ${selected ? 'bg-white' : theme.dotCls}`} />
                    <span>{s.code}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  if (activeSubject?.id) setNewTopicSubject(activeSubject.id);
                  setShowAddTopic((v) => !v);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-xs font-bold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Topic
              </button>
              <button
                type="button"
                onClick={() => setShowAddSubject((v) => !v)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:border-indigo-400 cursor-pointer"
              >
                Subjects
              </button>
            </div>
          </div>

          {/* Active Subject Management Strip — Single-Line Fixed Controls + Horizontally Scrollable Name */}
          {activeSubject && (() => {
            const subIdx = subjectIndexMap.get(activeSubject.id) ?? 0;
            const theme = getSubjectColorTheme(activeSubject, subIdx);
            const subTopics = topics.filter((t) => t.subjectId === activeSubject.id);
            const subTopicCount = subTopics.length;
            const unscheduledCount = subTopics.filter((t) => !t.completed && !t.assignedDate).length;
            return (
              <div className={`relative rounded-xl border p-2.5 flex items-center justify-between gap-2 flex-nowrap ${theme.softBgCls} ${theme.borderCls}`}>
                <div className="flex items-center gap-2 flex-1 min-w-0">
                  <span
                    className={`w-2.5 h-2.5 rounded-full shrink-0 ${theme.dotCls}`}
                    style={activeSubject.customColor ? { backgroundColor: activeSubject.customColor } : undefined}
                  />
                  <div className="flex-1 min-w-0">
                    <div
                      data-testid="active-subject-name-scroll"
                      className="text-xs font-extrabold whitespace-nowrap overflow-x-auto scrollbar-none pr-1"
                      title={`${activeSubject.code} — ${activeSubject.name}`}
                    >
                      {activeSubject.code} — {activeSubject.name}
                    </div>
                    <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 whitespace-nowrap truncate">
                      {subTopicCount} topic(s) • Exam: {activeSubject.examDate || 'Not set'}
                      {unscheduledCount > 0 && (
                        <span className="text-amber-600 dark:text-amber-400 font-bold">
                          {' '}
                          • {unscheduledCount} unscheduled
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0 flex-nowrap relative">
                  <button
                    type="button"
                    data-testid="subject-color-popup-btn"
                    onClick={() => setColorPickerOpen((v) => !v)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold cursor-pointer hover:border-indigo-400 whitespace-nowrap shrink-0"
                    title="Choose subject color theme"
                  >
                    <Palette className="w-3 h-3 text-indigo-500 shrink-0" />
                    <span>Color</span>
                  </button>

                  {colorPickerOpen && (
                    <>
                      <div
                        aria-hidden="true"
                        onClick={() => setColorPickerOpen(false)}
                        className="fixed inset-0 z-30"
                      />
                      <div
                        role="dialog"
                        aria-label="Choose Subject Color"
                        data-testid="subject-color-bar-popover"
                        className="fixed left-1/2 -translate-x-1/2 top-16 sm:absolute sm:left-auto sm:right-0 sm:translate-x-0 sm:top-full sm:mt-1.5 z-50 max-h-[78vh] overflow-y-auto space-y-2 rounded-2xl border border-slate-700 bg-[#25262b] p-2.5 shadow-2xl"
                      >
                        <div className="flex items-center justify-between gap-1.5 px-1">
                          {SUBJECT_COLOR_ORDER.map((colorKey) => {
                            const swatch = SUBJECT_COLOR_THEMES[colorKey];
                            const selected =
                              !activeSubject.customColor &&
                              (activeSubject.colorTheme || theme.key) === colorKey;
                            return (
                              <button
                                key={colorKey}
                                type="button"
                                aria-label={`Select ${swatch.label} subject color`}
                                onClick={() => {
                                  updateSubject(activeSubject.id, {
                                    colorTheme: colorKey,
                                    customColor: undefined,
                                  });
                                  setColorPickerOpen(false);
                                }}
                                title={swatch.label}
                                className={`w-6 h-6 rounded-full flex items-center justify-center cursor-pointer border transition-transform hover:scale-110 ${
                                  swatch.dotCls
                                } ${selected ? 'ring-2 ring-offset-1 ring-white border-slate-900' : 'border-white/40'}`}
                              >
                                {selected && <Check className="w-3 h-3 text-white drop-shadow" />}
                              </button>
                            );
                          })}
                        </div>
                        <ProColorPicker
                          testId="subject-pro-color-picker"
                          allowAlpha={false}
                          value={activeSubject.customColor || theme.hex}
                          onChange={(nextHex) =>
                            updateSubject(activeSubject.id, {
                              colorTheme: nearestSubjectColorKey(nextHex),
                              customColor: nextHex,
                            })
                          }
                          className="!border-0 !p-0 !shadow-none !bg-transparent"
                        />
                      </div>
                    </>
                  )}

                  <button
                    type="button"
                    disabled={subTopicCount === 0}
                    onClick={() => {
                      setColorPickerOpen(false);
                      setConfirmDialog({ kind: 'clear-topics', subject: activeSubject, count: subTopicCount });
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 text-amber-700 dark:text-amber-300 text-[11px] font-bold disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0"
                    title="Clear all topics in this subject"
                  >
                    Clear All
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setColorPickerOpen(false);
                      setConfirmDialog({ kind: 'delete-subject', subject: activeSubject, count: subTopicCount });
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-rose-300 dark:border-rose-700 bg-white dark:bg-slate-900 text-rose-600 dark:text-rose-400 text-[11px] font-bold cursor-pointer whitespace-nowrap shrink-0"
                    title="Delete this subject"
                  >
                    <Trash2 className="w-3 h-3 shrink-0" />
                    <span className="hidden sm:inline">Delete</span>
                  </button>
                </div>
              </div>
            );
          })()}

          {/* Status Filter Segmented Strip */}
          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'pending', label: 'Pending' },
                  { id: 'completed', label: 'Done' },
                  { id: 'due', label: 'Due Rev' },
                ] as const
              ).map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setStatusFilter(st.id)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer whitespace-nowrap ${
                    statusFilter === st.id
                      ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs'
                      : 'text-slate-500'
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>
            <span className="text-[11px] font-semibold text-slate-500 tabular-nums">
              Showing {filteredTopics.length} topic(s)
            </span>
          </div>

          {/* Chapter Search + Priority Filter Row */}
          <div className="flex items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                data-testid="syllabus-search-input"
                value={topicSearch}
                onChange={(e) => setTopicSearch(e.target.value)}
                placeholder="Search chapter or unit..."
                className="w-full pl-8 pr-7 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
              {topicSearch && (
                <button
                  type="button"
                  aria-label="Clear syllabus search"
                  onClick={() => setTopicSearch('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
            <select
              aria-label="Filter topics by priority"
              data-testid="syllabus-priority-filter"
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value as 'all' | WeightagePriority)}
              className="px-2 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shrink-0"
            >
              <option value="all">All Cat</option>
              <option value="A">Cat A</option>
              <option value="B">Cat B</option>
              <option value="C">Cat C</option>
            </select>
          </div>

          {/* Manage Subjects Form Drawer */}
          {showAddSubject && (
            <form
              onSubmit={handleCreateSubject}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 shadow-sm"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold">Add & Manage Subjects</span>
                <button type="button" onClick={() => setShowAddSubject(false)} className="text-slate-400 cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  required
                  value={newSubName}
                  onChange={(e) => setNewSubName(e.target.value)}
                  placeholder="Subject Name"
                  className="px-2.5 py-1.5 text-xs rounded-lg border"
                />
                <input
                  type="text"
                  value={newSubCode}
                  onChange={(e) => setNewSubCode(e.target.value)}
                  placeholder="Code (e.g. TAX)"
                  className="px-2.5 py-1.5 text-xs rounded-lg border"
                />
                <input
                  type="date"
                  aria-label="Subject exam date"
                  value={newSubExam}
                  onChange={(e) => setNewSubExam(e.target.value)}
                  className="px-2.5 py-1.5 text-xs rounded-lg border"
                />
              </div>
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-semibold text-slate-500">Color:</span>
                  {SUBJECT_COLOR_ORDER.map((ck) => {
                    const meta = SUBJECT_COLOR_THEMES[ck];
                    return (
                      <button
                        key={ck}
                        type="button"
                        aria-label={`Select color ${meta.label}`}
                        onClick={() => setNewSubColor(ck)}
                        className={`w-5 h-5 rounded-full ${meta.dotCls} cursor-pointer transition-transform ${
                          newSubColor === ck ? 'ring-2 ring-offset-2 ring-indigo-500 scale-110' : 'opacity-70 hover:opacity-100'
                        }`}
                      />
                    );
                  })}
                </div>
                <button type="submit" className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-bold cursor-pointer">
                  + Add Subject
                </button>
              </div>
              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1.5 max-h-52 overflow-y-auto">
                {subjects.map((s, idx) => {
                  const theme = getSubjectColorTheme(s, idx);
                  const subCount = topics.filter((t) => t.subjectId === s.id).length;
                  const isEditingThis = editingSubjectId === s.id;
                  return (
                    <div key={s.id} className="space-y-1.5 py-1 border-b border-slate-100 dark:border-slate-800/60 last:border-b-0">
                      {isEditingThis ? (
                        <div className="flex flex-wrap items-center gap-1.5 text-xs">
                          <input
                            type="text"
                            data-testid="edit-subject-code-input"
                            value={editSubCode}
                            onChange={(e) => setEditSubCode(e.target.value)}
                            placeholder="Code"
                            className="w-20 px-2 py-1 rounded border text-xs font-mono uppercase"
                          />
                          <input
                            type="text"
                            data-testid="edit-subject-name-input"
                            value={editSubName}
                            onChange={(e) => setEditSubName(e.target.value)}
                            placeholder="Subject Name"
                            className="flex-1 min-w-[120px] px-2 py-1 rounded border text-xs"
                          />
                          <button
                            type="button"
                            data-testid="save-subject-edit-btn"
                            onClick={() => {
                              const cleanName = editSubName.trim();
                              if (!cleanName) return;
                              updateSubject(s.id, {
                                name: cleanName,
                                code: editSubCode.trim().toUpperCase() || s.code,
                              });
                              setEditingSubjectId(null);
                              showToast(`Updated subject "${cleanName}"`, 'success');
                            }}
                            className="px-2 py-1 rounded bg-indigo-600 text-white text-[11px] font-bold cursor-pointer"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingSubjectId(null)}
                            className="px-2 py-1 rounded border text-[11px] text-slate-500 cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-2 min-w-0">
                            <button
                              type="button"
                              onClick={() => cycleSubjectColorTheme(s.id)}
                              className={`w-3.5 h-3.5 rounded-full shrink-0 ${theme.dotCls} cursor-pointer`}
                              title="Click to cycle subject color"
                            />
                            <span className="font-bold truncate">{s.code} · {s.name}</span>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <input
                              type="date"
                              aria-label={`Exam date for ${s.name}`}
                              value={s.examDate}
                              onChange={(e) => updateSubject(s.id, { examDate: e.target.value })}
                              className="px-1.5 py-0.5 rounded border text-[11px]"
                            />
                            <button
                              type="button"
                              aria-label={`Rename subject ${s.name}`}
                              data-testid={`edit-subject-btn-${s.id}`}
                              onClick={() => {
                                setEditingSubjectId(s.id);
                                setEditSubName(s.name);
                                setEditSubCode(s.code);
                              }}
                              className="p-1 text-slate-400 hover:text-indigo-600 cursor-pointer"
                              title="Rename subject or code"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={subCount === 0}
                              onClick={() => setConfirmDialog({ kind: 'clear-topics', subject: s, count: subCount })}
                              className="px-1.5 py-0.5 rounded border border-amber-300 text-amber-700 dark:text-amber-300 text-[10px] font-bold disabled:opacity-40 cursor-pointer"
                              title="Clear all topics in this subject"
                            >
                              Clear ({subCount})
                            </button>
                            <button
                              type="button"
                              aria-label={`Delete subject ${s.name}`}
                              onClick={() => setConfirmDialog({ kind: 'delete-subject', subject: s, count: subCount })}
                              className="p-1 text-rose-500 hover:text-rose-700 cursor-pointer"
                              title="Delete subject"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </form>
          )}

          {/* Add Topic Form */}
          {showAddTopic && (
            subjects.length === 0 ? (
              <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 p-4 space-y-2.5 shadow-sm">
                <div className="text-xs font-extrabold text-amber-900 dark:text-amber-200">
                  Create a subject first
                </div>
                <p className="text-xs text-amber-800 dark:text-amber-300">
                  Add at least one subject so your chapters and revision schedules stay neatly organized.
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setShowAddTopic(false);
                      setShowAddSubject(true);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-bold cursor-pointer"
                  >
                    + Create Subject First
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowAddTopic(false)}
                    className="text-xs text-slate-500 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
            <form
              onSubmit={handleCreateTopic}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 shadow-sm"
            >
              <div className="text-xs font-extrabold">Add Syllabus Topic</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <select value={newTopicSubject} onChange={(e) => setNewTopicSubject(e.target.value)} className="px-2.5 py-1.5 text-xs rounded-lg border">
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>{s.code} — {s.name}</option>
                  ))}
                </select>
                <input
                  type="text"
                  value={newTopicUnit}
                  onChange={(e) => setNewTopicUnit(e.target.value)}
                  placeholder="Unit / Module"
                  className="px-2.5 py-1.5 text-xs rounded-lg border"
                />
                <input
                  type="text"
                  required
                  value={newTopicTitle}
                  onChange={(e) => setNewTopicTitle(e.target.value)}
                  placeholder="Topic / Chapter Title"
                  className="sm:col-span-2 px-2.5 py-1.5 text-xs rounded-lg border"
                />
                <div className="flex items-center gap-2">
                  <label className="text-xs text-slate-500">Hours:</label>
                  <NumericDraftInput
                    min={0.5}
                    max={40}
                    step={0.5}
                    allowDecimal
                    fallback={2}
                    aria-label="New topic estimated hours"
                    value={newTopicHours}
                    onValueChange={(next) => setNewTopicHours(next)}
                    className="w-20 px-2 py-1 text-xs rounded-lg border"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <select value={newTopicWeightage} onChange={(e) => setNewTopicWeightage(e.target.value as WeightagePriority)} className="px-2 py-1 text-xs rounded-lg border">
                    <option value="A">Priority A</option>
                    <option value="B">Priority B</option>
                    <option value="C">Priority C</option>
                  </select>
                  <select value={newTopicDifficulty} onChange={(e) => setNewTopicDifficulty(e.target.value as DifficultyLevel)} className="px-2 py-1 text-xs rounded-lg border">
                    <option value="light">Light</option>
                    <option value="medium">Medium</option>
                    <option value="hard">Hard</option>
                  </select>
                </div>
                <label className="sm:col-span-2 flex items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300">
                  <span>Study Target Date (Optional):</span>
                  <input
                    type="date"
                    value={newTopicAssignedDate}
                    onChange={(e) => setNewTopicAssignedDate(e.target.value)}
                    className="px-2 py-1 text-xs rounded-lg border font-mono"
                  />
                </label>
              </div>
              <div className="flex items-center gap-2">
                <button type="submit" className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-bold cursor-pointer">
                  Save Topic
                </button>
                <button type="button" onClick={() => setShowAddTopic(false)} className="text-xs text-slate-500 cursor-pointer">
                  Cancel
                </button>
              </div>
            </form>
            )
          )}

          </div>

          {/* Scrollable Topic Cards Container ONLY */}
          <div
            ref={leftScrollRef}
            data-testid="syllabus-topic-cards-scroll"
            className="flex-1 min-h-0 max-h-[60vh] lg:max-h-none overflow-y-auto pr-1 space-y-3"
          >
            {filteredTopics.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-8 text-center space-y-2.5">
                <div className="text-xs font-semibold text-slate-500">
                  {hasActiveTopicFilters
                    ? 'No topics match your current search or filter.'
                    : 'No syllabus topics in this subject yet.'}
                </div>
                <div className="flex items-center justify-center gap-2 flex-wrap">
                  {hasActiveTopicFilters && (
                    <button
                      type="button"
                      data-testid="syllabus-reset-filters-btn"
                      onClick={() => {
                        setStatusFilter('all');
                        setPriorityFilter('all');
                        setTopicSearch('');
                      }}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:border-indigo-400 cursor-pointer"
                    >
                      Reset Filters
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      if (subjects.length === 0) setShowAddSubject(true);
                      else setShowAddTopic(true);
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-bold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> {subjects.length === 0 ? 'Add First Subject' : 'Add Topic'}
                  </button>
                </div>
              </div>
            ) : (
              filteredTopics.map((topic) => {
                const sub = subjectMap.get(topic.subjectId);
                const subIdx = subjectIndexMap.get(topic.subjectId) ?? 0;
                const theme = getSubjectColorTheme(sub, subIdx);
                const rule = resolveRevisionRuleForTopic(topic, scheduleConfig);
                const linkedNoteCount = linkedNoteCountMap.get(topic.id) || 0;
                const linkedResCount = linkedResCountMap.get(topic.id) || 0;
                const linkedFcCount = linkedFcCountMap.get(topic.id) || 0;
                const linkedMcqCount = linkedMcqCountMap.get(topic.id) || 0;
                const inBundleSelection = selectedBundleIds.includes(topic.id);
                const rank = subjectTopicRankMap.get(topic.id) || { index: 0, total: 1 };
                const completedCycles = (topic.revisionHistory || []).length;
                const plannedCycles = completedCycles + (topic.revisionDates || []).length;

                const isDropBefore =
                  dropIndicator?.targetId === topic.id && dropIndicator.position === 'before';
                const isDropAfter =
                  dropIndicator?.targetId === topic.id && dropIndicator.position === 'after';

                return (
                  <article
                    key={topic.id}
                    data-testid={`topic-card-${topic.id}`}
                    draggable
                    onMouseDown={(e) => {
                      const targetEl = e.target as HTMLElement | null;
                      pointerInteractiveRef.current = Boolean(
                        targetEl?.closest('input, select, textarea, button, a')
                      );
                    }}
                    onDragStart={(e) => {
                      if (pointerInteractiveRef.current) {
                        e.preventDefault();
                        return;
                      }
                      e.dataTransfer.setData('text/plain', topic.id);
                      e.dataTransfer.effectAllowed = 'move';
                      setDragTopicId(topic.id);
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'move';
                      if (!dragTopicId || dragTopicId === topic.id) return;
                      const rect = e.currentTarget.getBoundingClientRect();
                      const pos: 'before' | 'after' =
                        e.clientY - rect.top > rect.height / 2 ? 'after' : 'before';
                      setDropIndicator((prev) =>
                        prev?.targetId === topic.id && prev.position === pos
                          ? prev
                          : { targetId: topic.id, position: pos }
                      );
                    }}
                    onDragLeave={(e) => {
                      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                        setDropIndicator((prev) => (prev?.targetId === topic.id ? null : prev));
                      }
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      const draggedId = dragTopicId || e.dataTransfer.getData('text/plain');
                      if (draggedId && draggedId !== topic.id) {
                        const rect = e.currentTarget.getBoundingClientRect();
                        const pos: 'before' | 'after' =
                          dropIndicator?.targetId === topic.id
                            ? dropIndicator.position
                            : e.clientY - rect.top > rect.height / 2
                              ? 'after'
                              : 'before';
                        reorderTopicByDrop(draggedId, topic.id, pos);
                      }
                      setDragTopicId(null);
                      setDropIndicator(null);
                    }}
                    onDragEnd={() => {
                      setDragTopicId(null);
                      setDropIndicator(null);
                      pointerInteractiveRef.current = false;
                    }}
                    className={`rounded-2xl border p-3.5 flex flex-col gap-2.5 shadow-xs transition-all relative ${theme.softBgCls} ${theme.borderCls} ${
                      dragTopicId === topic.id ? 'opacity-50 scale-[0.98] ring-2 ring-indigo-500' : ''
                    } ${isDropBefore ? 'border-t-4 border-t-indigo-600' : ''} ${
                      isDropAfter ? 'border-b-4 border-b-indigo-600' : ''
                    }`}
                  >
                    {/* Header Row: Drag + Checkbox + Editable #Seq + Title + Edit/Delete */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2 min-w-0">
                        <span
                          title="Drag card to reorder within subject"
                          className="mt-1 text-slate-400 hover:text-indigo-600 dark:text-slate-500 cursor-grab active:cursor-grabbing shrink-0 inline-flex"
                        >
                          <GripVertical className="w-4 h-4" />
                        </span>
                        {bundleMode && (
                          <input
                            type="checkbox"
                            checked={inBundleSelection}
                            onChange={() =>
                              setSelectedBundleIds((prev) =>
                                prev.includes(topic.id) ? prev.filter((id) => id !== topic.id) : [...prev, topic.id]
                              )
                            }
                            aria-label={`Select ${topic.chapter} for bundle`}
                            className="mt-1 rounded border-purple-400 text-purple-600"
                          />
                        )}
                        <button
                          type="button"
                          aria-label={`Mark ${topic.chapter} as ${topic.completed ? 'incomplete' : 'completed'}`}
                          onClick={() => toggleTopicComplete(topic.id)}
                          className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 cursor-pointer ${
                            topic.completed
                              ? 'bg-emerald-600 border-emerald-600 text-white'
                              : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 hover:border-indigo-500'
                          }`}
                        >
                          {topic.completed && <Check className="w-3.5 h-3.5" />}
                        </button>

                        <TopicSequenceInput
                          topicId={topic.id}
                          chapter={topic.chapter}
                          currentIndex={rank.index}
                          total={rank.total}
                          onCommit={reorderTopicInSubject}
                        />

                        <div className="min-w-0">
                          <h3
                            className={`text-[13px] font-extrabold leading-snug ${
                              topic.completed ? 'line-through text-slate-400 dark:text-slate-500' : 'text-slate-900 dark:text-white'
                            }`}
                          >
                            {topic.chapter}
                          </h3>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-1.5 mt-0.5">
                            <span className={`px-1.5 py-0.2 rounded border text-[10px] font-bold ${theme.badgeCls}`}>
                              {sub?.code || 'SUB'}
                            </span>
                            <span>{topic.unit}</span>
                            <span>•</span>
                            <span className="font-semibold text-violet-600 dark:text-violet-400">{rule.ruleLabel}</span>
                            {(() => {
                              const topicQuest = topicQuestMap.get(topic.id);
                              if (!topicQuest) return null;
                              const qs = computeQuestStats(topicQuest);
                              return (
                                <>
                                  <span>•</span>
                                  <span className="font-semibold text-indigo-600 dark:text-indigo-400 tabular-nums">
                                    Quest {qs.completedSteps}/{qs.totalSteps}
                                  </span>
                                </>
                              );
                            })()}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          aria-label={`Edit ${topic.chapter}`}
                          onClick={() => setEditingTopic({ ...topic })}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-500 hover:bg-white/70 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete ${topic.chapter}`}
                          onClick={() => setConfirmDialog({ kind: 'delete-topic', topic })}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-white/70 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Metadata & Manual Schedule Row */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pl-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => cycleWeightage(topic)}
                          title="Click to cycle Priority A -> B -> C"
                          className={`px-2 py-0.5 rounded text-[10px] font-extrabold cursor-pointer ${
                            topic.weightage === 'A'
                              ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                              : topic.weightage === 'B'
                                ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                                : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          Cat {topic.weightage}
                        </button>

                        <button
                          type="button"
                          onClick={() => cycleDifficulty(topic)}
                          title="Click to cycle Difficulty"
                          className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase cursor-pointer ${
                            topic.difficulty === 'hard'
                              ? 'bg-purple-100 text-purple-700 dark:bg-purple-950/50 dark:text-purple-300'
                              : topic.difficulty === 'medium'
                                ? 'bg-cyan-100 text-cyan-700 dark:bg-cyan-950/50 dark:text-cyan-300'
                                : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                          }`}
                        >
                          {topic.difficulty}
                        </button>

                        <div className="inline-flex items-center rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-mono">
                          <button
                            type="button"
                            aria-label={`Decrease hours for ${topic.chapter}`}
                            onClick={() => updateTopic(topic.id, { hours: Math.max(0.5, topic.hours - 0.5) })}
                            className="px-1.5 py-0.5 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <Minus className="w-2.5 h-2.5" />
                          </button>
                          <span className="px-1.5 font-bold tabular-nums">{topic.hours}h</span>
                          <button
                            type="button"
                            aria-label={`Increase hours for ${topic.chapter}`}
                            onClick={() => updateTopic(topic.id, { hours: Math.min(40, topic.hours + 0.5) })}
                            className="px-1.5 py-0.5 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <Plus className="w-2.5 h-2.5" />
                          </button>
                        </div>
                      </div>

                      {/* Manual Date Picker OR Active Revision Cycle Progress */}
                      {!topic.completed ? (
                        <div className="flex items-center gap-1">
                          {!topic.assignedDate && (
                            <button
                              type="button"
                              onClick={() => updateTopic(topic.id, { assignedDate: todayISO })}
                              className="px-2 py-0.5 rounded border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold hover:border-indigo-400 cursor-pointer"
                              title="Schedule this chapter for today"
                            >
                              Today
                            </button>
                          )}
                          <input
                            type="date"
                            aria-label={`Manual study date for ${topic.chapter}`}
                            value={topic.assignedDate || ''}
                            onChange={(e) => updateTopic(topic.id, { assignedDate: e.target.value })}
                            className="px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-mono"
                          />
                          {topic.assignedDate && (
                            <button
                              type="button"
                              aria-label={`Clear date for ${topic.chapter}`}
                              onClick={() => updateTopic(topic.id, { assignedDate: '' })}
                              className="p-1 rounded text-slate-400 hover:text-rose-500 cursor-pointer"
                              title="Clear assigned study date"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center gap-1">
                          <span className="px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-[10px] font-extrabold tabular-nums">
                            Rev {completedCycles}/{Math.max(1, plannedCycles)}
                          </span>
                          {(topic.revisionDates || []).slice(0, 3).map((d, idx) => (
                            <span
                              key={`${topic.id}-r-${d}-${idx}`}
                              className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold ${
                                d < todayISO
                                  ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                                  : d === todayISO
                                    ? 'bg-indigo-600 text-white'
                                    : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              R{topic.revisionLevel + idx + 1}: {d.slice(5)}
                            </span>
                          ))}
                          {(topic.revisionDates || []).length > 0 && (
                            <button
                              type="button"
                              onClick={() => snoozeTopicNextRevision(topic.id, 1)}
                              className="px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[10px] font-bold hover:border-indigo-400 cursor-pointer"
                              title="Snooze next revision +1 day"
                            >
                              +1d
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              loadScopeIntervals('topic', topic.subjectId, topic.id);
                              setRevTopicId(topic.id);
                              setRevisionModalOpen(true);
                            }}
                            className="px-1.5 py-0.5 rounded border border-violet-300 dark:border-violet-700 text-violet-700 dark:text-violet-300 text-[10px] font-bold cursor-pointer"
                            title="Edit topic revision rule"
                          >
                            Loop
                          </button>
                        </div>
                      )}
                    </div>

                    {/* STRICT UNIFIED FIXED BOTTOM ACTION BAR (Identical 5-slot position on EVERY card) */}
                    <div className="grid grid-cols-5 gap-1.5 pt-2 border-t border-slate-200/70 dark:border-slate-700/60">
                      <button
                        type="button"
                        onClick={() => openTopicAllResourcesInCanvas(topic.id)}
                        className="inline-flex items-center justify-center gap-1 py-1.5 px-1 rounded-lg bg-gradient-to-r from-indigo-600 to-violet-600 text-white text-[11px] font-bold hover:opacity-95 cursor-pointer whitespace-nowrap"
                        title="Open ALL notes, resources, flashcards & MCQs linked to this topic in Canvas"
                      >
                        <Layers className="w-3 h-3 shrink-0" />
                        <span>Canvas</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleOpenTopicNotes(topic)}
                        className="inline-flex items-center justify-center gap-1 py-1.5 px-1 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50/80 dark:bg-blue-950/35 text-blue-700 dark:text-blue-300 text-[11px] font-bold hover:border-blue-400 cursor-pointer whitespace-nowrap"
                        title="Open or create Smart Notes for this topic"
                      >
                        <BookOpen className="w-3 h-3 shrink-0" />
                        <span>Notes{linkedNoteCount > 0 ? ` (${linkedNoteCount})` : ''}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleOpenTopicFlashcards(topic)}
                        className="inline-flex items-center justify-center gap-1 py-1.5 px-1 rounded-lg border border-pink-200 dark:border-pink-800 bg-pink-50/80 dark:bg-pink-950/35 text-pink-700 dark:text-pink-300 text-[11px] font-bold hover:border-pink-400 cursor-pointer whitespace-nowrap"
                        title="Open linked Flashcards"
                      >
                        <Brain className="w-3 h-3 shrink-0" />
                        <span>Cards{linkedFcCount > 0 ? ` (${linkedFcCount})` : ''}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleOpenTopicMcqs(topic)}
                        className="inline-flex items-center justify-center gap-1 py-1.5 px-1 rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50/80 dark:bg-amber-950/35 text-amber-700 dark:text-amber-300 text-[11px] font-bold hover:border-amber-400 cursor-pointer whitespace-nowrap"
                        title="Open linked MCQ bank"
                      >
                        <ListChecks className="w-3 h-3 shrink-0" />
                        <span>MCQ{linkedMcqCount > 0 ? ` (${linkedMcqCount})` : ''}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setTopicLinksModalTopicId(topic.id)}
                        className="inline-flex items-center justify-center gap-1 py-1.5 px-1 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50/80 dark:bg-emerald-950/35 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold hover:border-emerald-400 cursor-pointer whitespace-nowrap"
                        title="View attached videos, Drive PDFs & web links for this topic"
                      >
                        <Link2 className="w-3 h-3 shrink-0" />
                        <span>Links{linkedResCount > 0 ? ` (${linkedResCount})` : ''}</span>
                      </button>
                    </div>
                  </article>
                );
              })
            )}
          </div>
        </section>

        {/* RIGHT 55%: Revision & Study Calendar Timeline (30 Days + Load More 20d) */}
        <section
          ref={timelineScrollRef}
          onScroll={(e) => {
            const top = e.currentTarget.scrollTop;
            setShowScrollToday(top > 220);
          }}
          aria-label="Revision and Study Calendar Timeline"
          className="w-full lg:w-[55%] flex flex-col lg:min-h-0 lg:overflow-y-auto p-4 md:p-5 space-y-3 bg-slate-50/60 dark:bg-slate-950/20 relative"
        >
          {/* Colourful Summary Header */}
          <div className="rounded-2xl bg-gradient-to-r from-indigo-600 via-violet-600 to-purple-600 p-4 text-white shadow-sm space-y-3 shrink-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-indigo-100">
                  Revision & Study Command Timeline
                </div>
                <div className="text-sm font-bold">
                  {daysToShow}-Day Horizon ({todayISO} → {extendedTimeline.horizonEndISO})
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMonthGridOpen((v) => !v)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-bold cursor-pointer"
              >
                <Calendar className="w-3.5 h-3.5" />
                {monthGridOpen ? 'Timeline View' : 'Month Grid'}
              </button>
            </div>

            <div className="grid grid-cols-4 gap-2 text-center">
              <div className="rounded-xl bg-white/15 py-1.5 px-2">
                <div className="text-lg font-display font-black tabular-nums">{revQuickStats.overdue}</div>
                <div className="text-[10px] font-bold text-rose-100">Rev Overdue</div>
              </div>
              <div className="rounded-xl bg-white/15 py-1.5 px-2">
                <div className="text-lg font-display font-black tabular-nums">{revQuickStats.today}</div>
                <div className="text-[10px] font-bold text-indigo-100">Rev Today</div>
              </div>
              <div className="rounded-xl bg-white/15 py-1.5 px-2">
                <div className="text-lg font-display font-black tabular-nums">{revQuickStats.next7d}</div>
                <div className="text-[10px] font-bold text-emerald-100">Next 7d</div>
              </div>
              <div className="rounded-xl bg-white/15 py-1.5 px-2">
                <div className="text-lg font-display font-black tabular-nums">{revQuickStats.done}</div>
                <div className="text-[10px] font-bold text-purple-100">Done Logs</div>
              </div>
            </div>
          </div>

          {/* Always-Visible Sticky Filter & Overdue Toggle Strip */}
          <div className="sticky top-0 z-20 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2 shadow-xs flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 overflow-x-auto scrollbar-none">
              {(
                [
                  { id: 'all', label: `All (${daysToShow}d)` },
                  { id: 'study', label: 'Study' },
                  { id: 'revision', label: 'Revisions' },
                  { id: 'history', label: 'History' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setRightFilter(tab.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer whitespace-nowrap ${
                    rightFilter === tab.id
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
              {activeSubject && (
                <button
                  type="button"
                  data-testid="timeline-subject-scope-btn"
                  onClick={() => setTimelineSubjectScope((s) => (s === 'all' ? 'active' : 'all'))}
                  className={`ml-1 px-2 py-1 rounded-lg border text-[11px] font-bold cursor-pointer whitespace-nowrap ${
                    timelineSubjectScope === 'active'
                      ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-500 hover:border-indigo-400'
                  }`}
                  title="Toggle timeline between all subjects and the currently selected subject"
                >
                  {timelineSubjectScope === 'active' ? `Only ${activeSubject.code}` : 'All Subjects'}
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {rightFilter !== 'history' && (
                <button
                  type="button"
                  onClick={toggleOverdueFromSticky}
                  aria-expanded={overdueExpanded}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-extrabold cursor-pointer whitespace-nowrap ${
                    overdueTotalCount > 0
                      ? 'border-rose-300 dark:border-rose-700 bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-500'
                  }`}
                >
                  <AlertTriangle className="w-3 h-3" />
                  <span>Overdue ({overdueTotalCount})</span>
                  {overdueExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                </button>
              )}

              <input
                type="date"
                aria-label="Jump calendar to date"
                value={dateJumpFilter}
                onChange={(e) => setDateJumpFilter(e.target.value)}
                className="px-2 py-0.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-mono"
              />
              {dateJumpFilter && (
                <button
                  type="button"
                  onClick={() => setDateJumpFilter('')}
                  className="text-[11px] text-rose-500 font-bold cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          {monthGridOpen ? (
            /* Monthly Calendar Heatmap Grid */
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  aria-label="Previous month"
                  onClick={() =>
                    setCalMonth((prev) =>
                      prev.month === 0 ? { year: prev.year - 1, month: 11 } : { year: prev.year, month: prev.month - 1 }
                    )
                  }
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="font-display font-bold text-sm">
                  {new Date(calMonth.year, calMonth.month, 1).toLocaleDateString(undefined, {
                    month: 'long',
                    year: 'numeric',
                  })}
                </span>
                <button
                  type="button"
                  aria-label="Next month"
                  onClick={() =>
                    setCalMonth((prev) =>
                      prev.month === 11 ? { year: prev.year + 1, month: 0 } : { year: prev.year, month: prev.month + 1 }
                    )
                  }
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-bold text-slate-400">
                {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                  <div key={d}>{d}</div>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-1">
                {monthCells.map((cell) => (
                  <button
                    key={cell.dateISO}
                    type="button"
                    onClick={() => {
                      setDateJumpFilter(cell.dateISO);
                      setMonthGridOpen(false);
                    }}
                    className={`p-1.5 rounded-lg border text-left min-h-[54px] cursor-pointer transition-all ${
                      cell.dateISO === todayISO
                        ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/40'
                        : 'border-slate-200 dark:border-slate-800 hover:border-indigo-300'
                    } ${cell.inCurrentMonth ? '' : 'opacity-40'}`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-mono font-bold">{cell.dayNum}</span>
                      {cell.examLabels.length > 0 && (
                        <span
                          className="w-1.5 h-1.5 rounded-full bg-rose-500"
                          title={`Exam: ${cell.examLabels.join(', ')}`}
                        />
                      )}
                    </div>
                    <div className="mt-1 space-y-0.5 text-[9px] font-bold">
                      {cell.studyCount > 0 && (
                        <div className="px-1 rounded bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300 truncate">
                          {cell.studyCount} Study
                        </div>
                      )}
                      {cell.revisionCount > 0 && (
                        <div className="px-1 rounded bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 truncate">
                          {cell.revisionCount} Rev
                        </div>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          ) : rightFilter === 'history' ? (
            /* Completed Revision History Log */
            <div className="space-y-3">
              {extendedTimeline.historyDays.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-8 text-center text-xs text-slate-500">
                  No revision history logged yet. Complete topics and log confidence ratings to build your revision trail.
                </div>
              ) : (
                extendedTimeline.historyDays.map((day) => (
                  <div
                    key={day.dateISO}
                    className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"
                  >
                    <div className="px-3.5 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 flex items-center justify-between text-xs font-bold">
                      <span>{day.weekdayLabel} · {day.displayDate}</span>
                      <span className="font-mono text-[11px] text-slate-500">{day.dateISO}</span>
                    </div>
                    <div className="p-2.5 space-y-2">
                      {day.items.map((entry, idx) => {
                        const sub = subjectMap.get(entry.topic.subjectId);
                        return (
                          <div
                            key={`${entry.topic.id}-hist-${idx}`}
                            className="p-2.5 rounded-xl border border-purple-200 dark:border-purple-800 bg-purple-50/50 dark:bg-purple-950/25 flex items-center justify-between gap-2 text-xs"
                          >
                            <div className="min-w-0">
                              <span className="font-bold text-purple-700 dark:text-purple-300">
                                {sub?.code} · {entry.topic.chapter}
                              </span>
                              <div className="text-[11px] text-slate-500">
                                Cycle #{entry.cycleNum} • Confidence: {entry.confidence}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => openTopicAllResourcesInCanvas(entry.topic.id)}
                              className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-[11px] font-bold cursor-pointer shrink-0"
                            >
                              Canvas
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))
              )}
            </div>
          ) : (
            <>
              {/* Pinned Top Collapsible Overdue Section (Collapsed by Default, Stays at Top) */}
              {overdueTotalCount > 0 && overdueExpanded && (
                <div
                  data-testid="overdue-section"
                  className="rounded-2xl border-2 border-rose-300 dark:border-rose-800 bg-rose-50/90 dark:bg-rose-950/35 p-3.5 space-y-2.5 shadow-sm"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-extrabold text-rose-700 dark:text-rose-300">
                      <AlertTriangle className="w-4 h-4" />
                      <span>OVERDUE ITEMS ({overdueTotalCount})</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={rebalanceOverdue}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-bold cursor-pointer"
                      >
                        <RefreshCw className="w-3 h-3" /> Catch-Up All
                      </button>
                      <button
                        type="button"
                        onClick={() => setOverdueExpanded(false)}
                        className="px-2 py-1 rounded-lg border border-rose-300 dark:border-rose-700 text-[11px] font-bold text-rose-700 dark:text-rose-300 cursor-pointer"
                      >
                        Collapse
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2">
                    {extendedTimeline.overdueStudy.map((entry) => {
                      const sub = subjectMap.get(entry.topic.subjectId);
                      return (
                        <div
                          key={`ov-s-${entry.topic.id}`}
                          className="p-2.5 rounded-xl border border-rose-200 dark:border-rose-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[9px] font-extrabold uppercase">
                                Study Overdue
                              </span>
                              <span className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400">
                                {sub?.code}
                              </span>
                              <span className="text-xs font-bold truncate">{entry.topic.chapter}</span>
                            </div>
                            <div className="text-[10px] font-mono text-rose-600 dark:text-rose-400 mt-0.5">
                              Planned for {entry.dateISO} • {entry.topic.hours}h
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => openTopicAllResourcesInCanvas(entry.topic.id)}
                              className="px-2 py-1 rounded-lg bg-indigo-600 text-white text-[10px] font-bold cursor-pointer"
                            >
                              Canvas
                            </button>
                            <button
                              type="button"
                              onClick={() => toggleTopicComplete(entry.topic.id)}
                              className="px-2 py-1 rounded-lg bg-emerald-600 text-white text-[10px] font-bold cursor-pointer"
                            >
                              Mark Studied
                            </button>
                          </div>
                        </div>
                      );
                    })}

                    {extendedTimeline.overdueRevisions.map((entry, idx) => {
                      const sub = subjectMap.get(entry.topic.subjectId);
                      return (
                        <div
                          key={`ov-r-${entry.topic.id}-${entry.dateISO}-${idx}`}
                          className="p-2.5 rounded-xl border border-rose-200 dark:border-rose-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="px-1.5 py-0.5 rounded bg-rose-700 text-white text-[9px] font-extrabold uppercase">
                                Rev #{entry.cycleNum} Overdue
                              </span>
                              <span className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400">
                                {sub?.code}
                              </span>
                              <span className="text-xs font-bold truncate">{entry.topic.chapter}</span>
                            </div>
                            <div className="text-[10px] font-mono text-rose-600 dark:text-rose-400 mt-0.5">
                              Due {entry.dateISO} • Rev {entry.completedCyclesCount}/{Math.max(1, entry.totalPlannedCycles || 1)}
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => logTopicRevision(entry.topic.id, 'struggled')}
                              className="px-2 py-1 rounded border border-rose-300 text-rose-600 text-[10px] font-bold cursor-pointer"
                            >
                              Hard
                            </button>
                            <button
                              type="button"
                              onClick={() => logTopicRevision(entry.topic.id, 'good')}
                              className="px-2 py-1 rounded border border-indigo-300 text-indigo-600 text-[10px] font-bold cursor-pointer"
                            >
                              Done
                            </button>
                            <button
                              type="button"
                              onClick={() => logTopicRevision(entry.topic.id, 'mastered')}
                              className="px-2 py-1 rounded border border-emerald-300 text-emerald-600 text-[10px] font-bold cursor-pointer"
                            >
                              Master
                            </button>
                            <button
                              type="button"
                              onClick={() => snoozeTopicNextRevision(entry.topic.id, 1)}
                              className="px-1.5 py-1 rounded border border-slate-200 dark:border-slate-700 text-[10px] font-bold cursor-pointer"
                            >
                              +1d
                            </button>
                            <button
                              type="button"
                              onClick={() => openTopicAllResourcesInCanvas(entry.topic.id)}
                              className="px-2 py-1 rounded bg-indigo-600 text-white text-[10px] font-bold cursor-pointer"
                            >
                              Canvas
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Full Spaced Day-by-Day Calendar (30 Days + Load More +20) */}
              <div className="space-y-3">
                {extendedTimeline.days.map((day) => {
                  const studyCount = day.items.filter((i) => i.kind === 'study').length;
                  const revCount = day.items.filter((i) => i.kind === 'revision').length;

                  return (
                    <div
                      key={day.dateISO}
                      id={day.isToday ? 'timeline-today-card' : undefined}
                      data-testid={day.isToday ? 'timeline-today-card' : `timeline-day-${day.dateISO}`}
                      className={`rounded-2xl border overflow-hidden transition-all ${
                        day.isToday
                          ? 'border-indigo-500 ring-2 ring-indigo-500/35 bg-white dark:bg-slate-900 shadow-md'
                          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                      }`}
                    >
                      {/* Day Header */}
                      <div
                        className={`px-3.5 py-2 border-b flex items-center justify-between gap-2 ${
                          day.isToday
                            ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white border-indigo-500'
                            : 'bg-slate-50/90 dark:bg-slate-800/40 border-slate-200 dark:border-slate-800'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {day.isToday && (
                            <span className="px-2 py-0.5 rounded-md bg-white text-indigo-700 text-[10px] font-black uppercase tracking-wider shrink-0">
                              TODAY
                            </span>
                          )}
                          <span className="text-xs font-extrabold truncate">
                            {day.weekdayLabel} · {day.displayDate}
                          </span>
                          <span
                            className={`text-[10px] font-mono font-bold ${
                              day.isToday ? 'text-indigo-100' : 'text-slate-400'
                            }`}
                          >
                            {day.isToday ? '' : day.relLabel}
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5 text-[10px] font-bold shrink-0">
                          {studyCount > 0 && (
                            <span
                              className={`px-1.5 py-0.5 rounded ${
                                day.isToday
                                  ? 'bg-sky-400/25 text-white'
                                  : 'bg-sky-100 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300'
                              }`}
                            >
                              {studyCount} Study
                            </span>
                          )}
                          {revCount > 0 && (
                            <span
                              className={`px-1.5 py-0.5 rounded ${
                                day.isToday
                                  ? 'bg-emerald-400/25 text-white'
                                  : 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                              }`}
                            >
                              {revCount} Rev
                            </span>
                          )}
                          <span className={`font-mono ${day.isToday ? 'text-indigo-100' : 'text-slate-400'}`}>
                            {day.dateISO}
                          </span>
                        </div>
                      </div>

                      {/* Day Items or Clean Empty Slot */}
                      {day.items.length === 0 ? (
                        <div className="px-3.5 py-2.5 text-[11px] text-slate-400 dark:text-slate-500 flex items-center justify-between">
                          <span>Open day — no study or revision scheduled</span>
                          <span className="font-mono text-[10px]">{day.weekdayLabel}</span>
                        </div>
                      ) : (
                        <div className="p-2.5 space-y-2">
                          {day.items.map((entry, idx) => {
                            const sub = subjectMap.get(entry.topic.subjectId);
                            const subTheme = getSubjectColorTheme(sub, subjectIndexMap.get(entry.topic.subjectId) ?? 0);
                            const isStudy = entry.kind === 'study';
                            const completedCycles = entry.completedCyclesCount ?? (entry.topic.revisionHistory || []).length;
                            const totalPlanned =
                              entry.totalPlannedCycles ?? completedCycles + (entry.topic.revisionDates || []).length;

                            return (
                              <div
                                key={`${day.dateISO}-${entry.kind}-${entry.topic.id}-${idx}`}
                                className={`rounded-xl border p-2.5 flex flex-wrap items-center justify-between gap-2 ${
                                  isStudy
                                    ? 'border-sky-200 dark:border-sky-800/70 bg-sky-50/75 dark:bg-sky-950/25'
                                    : 'border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/25'
                                }`}
                              >
                                <div className="min-w-0 flex-1 space-y-1">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span
                                      className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase tracking-wide text-white ${
                                        isStudy ? 'bg-sky-600' : 'bg-emerald-600'
                                      }`}
                                    >
                                      {isStudy ? 'STUDY' : `REV #${entry.cycleNum || 1}`}
                                    </span>
                                    <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-extrabold border ${subTheme.badgeCls}`}>
                                      <span
                                        className={`w-1.5 h-1.5 rounded-full ${subTheme.dotCls}`}
                                        style={sub?.customColor ? { backgroundColor: sub.customColor } : undefined}
                                      />
                                      {sub?.code || 'SUB'}
                                    </span>
                                    <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                                      {entry.topic.chapter}
                                    </span>
                                  </div>

                                  {isStudy ? (
                                    <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-2">
                                      <span>{entry.topic.hours}h planned</span>
                                      <span>•</span>
                                      <span>Cat {entry.topic.weightage}</span>
                                    </div>
                                  ) : (
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <span className="px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-200 text-[10px] font-extrabold tabular-nums">
                                        Rev {completedCycles}/{Math.max(1, totalPlanned)}
                                      </span>
                                      {(entry.topic.revisionDates || []).slice(0, 3).map((d, rIdx) => (
                                        <span
                                          key={`${entry.topic.id}-chain-${rIdx}`}
                                          className={`px-1 py-0.2 rounded text-[9px] font-mono font-bold ${
                                            d === day.dateISO
                                              ? 'bg-emerald-600 text-white'
                                              : 'bg-white/80 dark:bg-slate-900 text-slate-500 border border-slate-200 dark:border-slate-700'
                                          }`}
                                        >
                                          R{entry.topic.revisionLevel + rIdx + 1}:{d.slice(5)}
                                        </span>
                                      ))}
                                    </div>
                                  )}
                                </div>

                                {/* Quick Actions for Study & Revision Items */}
                                {isStudy ? (
                                  <div className="flex items-center gap-1.5 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() => openTopicAllResourcesInCanvas(entry.topic.id)}
                                      className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-[11px] font-bold cursor-pointer"
                                    >
                                      Canvas
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => toggleTopicComplete(entry.topic.id)}
                                      className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-bold cursor-pointer"
                                    >
                                      Mark Studied
                                    </button>
                                  </div>
                                ) : (
                                  <div className="flex items-center gap-1 shrink-0 flex-wrap">
                                    <button
                                      type="button"
                                      onClick={() => logTopicRevision(entry.topic.id, 'struggled')}
                                      className="px-2 py-1 rounded border border-rose-300 dark:border-rose-700 bg-white dark:bg-slate-900 text-rose-600 dark:text-rose-300 text-[10px] font-bold cursor-pointer"
                                      title="Needs closer reinforcement"
                                    >
                                      Hard
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => logTopicRevision(entry.topic.id, 'good')}
                                      className="px-2 py-1 rounded border border-indigo-300 dark:border-indigo-700 bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-300 text-[10px] font-bold cursor-pointer"
                                    >
                                      Done
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => logTopicRevision(entry.topic.id, 'mastered')}
                                      className="px-2 py-1 rounded border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-900 text-emerald-600 dark:text-emerald-300 text-[10px] font-bold cursor-pointer"
                                    >
                                      Master
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => snoozeTopicNextRevision(entry.topic.id, 1)}
                                      className="px-1.5 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[10px] font-bold cursor-pointer"
                                      title="Snooze next revision +1d"
                                    >
                                      +1d
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => openTopicAllResourcesInCanvas(entry.topic.id)}
                                      className="px-2 py-1 rounded bg-indigo-600 text-white text-[10px] font-bold cursor-pointer"
                                    >
                                      Canvas
                                    </button>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Load More (+20 Days) Footer */}
              {!dateJumpFilter && (
                <div className="pt-1 pb-4 flex flex-col items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setDaysToShow((d) => d + 20)}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl border border-indigo-300 dark:border-indigo-700 bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 text-xs font-extrabold shadow-xs hover:bg-indigo-50 dark:hover:bg-indigo-950/40 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Load More (+20 Days)</span>
                  </button>
                  <span className="text-[11px] text-slate-500">
                    Showing {daysToShow} days through {extendedTimeline.horizonEndISO}
                    {extendedTimeline.totalBeyondHorizon > 0
                      ? ` • ${extendedTimeline.totalBeyondHorizon} scheduled item(s) beyond`
                      : ''}
                  </span>
                </div>
              )}
            </>
          )}

          {/* Floating Back-to-Today Button when scrolled down */}
          {showScrollToday && (
            <div className="sticky bottom-3 flex justify-end pointer-events-none z-30">
              <button
                type="button"
                aria-label="Scroll back to Today"
                onClick={scrollToTodayCard}
                className="pointer-events-auto inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold shadow-lg shadow-indigo-600/30 cursor-pointer"
              >
                <ArrowUp className="w-3.5 h-3.5" />
                <span>Today</span>
              </button>
            </div>
          )}
        </section>
      </div>

      {/* Topic Links Quick Inspector Modal */}
      {topicForLinksModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Attached links for ${topicForLinksModal.chapter}`}
          onClick={(e) => {
            if (e.target === e.currentTarget) setTopicLinksModalTopicId(null);
          }}
          className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="font-display font-bold text-sm truncate">{topicForLinksModal.chapter}</h3>
                <p className="text-[11px] text-slate-500">Linked Videos, Drive Materials, PDFs & Web Links</p>
              </div>
              <button
                type="button"
                aria-label="Close topic links"
                onClick={() => setTopicLinksModalTopicId(null)}
                className="p-1 text-slate-400 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {topicModalResources.length === 0 ? (
              <div className="p-4 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-center space-y-2">
                <div className="text-xs text-slate-500">No external videos or PDFs linked to this topic yet.</div>
                <button
                  type="button"
                  onClick={() => {
                    setTopicLinksModalTopicId(null);
                    setActiveSection('resources');
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold cursor-pointer"
                >
                  <FolderArchive className="w-3.5 h-3.5" /> Open Resource Library
                </button>
              </div>
            ) : (
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {topicModalResources.map((r) => {
                  const safeExt = r.url ? sanitizeExternalUrl(r.url) : null;
                  return (
                    <div
                      key={r.id}
                      className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold truncate">{r.title}</div>
                        <div className="text-[10px] font-bold uppercase text-indigo-500">{r.kind}</div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            openInCanvas({
                              kind: r.kind === 'youtube' ? 'youtube' : r.kind === 'drive' || r.kind === 'web' ? 'web' : 'doc',
                              entityId: r.id,
                              title: r.title,
                              url: r.url || undefined,
                              subjectId: r.subjectId,
                              topicId: r.topicId,
                              targetPane: 'active',
                            });
                            setTopicLinksModalTopicId(null);
                          }}
                          className="px-2 py-1 rounded bg-indigo-600 text-white text-[10px] font-bold cursor-pointer"
                        >
                          Canvas
                        </button>
                        {safeExt && (
                          <a
                            href={safeExt}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-1.5 rounded border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-indigo-500"
                            title="Open external link"
                          >
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const id = topicForLinksModal.id;
                    setTopicLinksModalTopicId(null);
                    openTopicAllResourcesInCanvas(id);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-gradient-to-r from-indigo-600 to-violet-600 text-white text-xs font-bold cursor-pointer"
                >
                  Open All Topic Resources in Canvas
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const id = topicForLinksModal.id;
                    generateQuestFromTopic(id);
                    setTopicLinksModalTopicId(null);
                    setActiveSection('canvas');
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-indigo-300 dark:border-indigo-700 text-indigo-600 dark:text-indigo-300 text-xs font-bold hover:bg-indigo-50 dark:hover:bg-indigo-950/40 cursor-pointer"
                >
                  <Compass className="w-3.5 h-3.5" /> Start / Open Topic Quest
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  setTopicLinksModalTopicId(null);
                  setActiveSection('resources');
                }}
                className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 cursor-pointer"
              >
                Manage in Library →
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Hardened Confirmation Dialog for Clear All Topics / Delete Subject / Delete Topic */}
      {confirmDialog && (() => {
        const requiresCodeCheck =
          confirmDialog.kind === 'delete-subject' || confirmDialog.kind === 'clear-topics';
        const expectedCode = requiresCodeCheck
          ? (confirmDialog.subject.code || confirmDialog.subject.name).trim()
          : '';
        const codeMatched =
          !requiresCodeCheck ||
          confirmCodeInput.trim().toLowerCase() === expectedCode.toLowerCase();

        const impact =
          confirmDialog.kind === 'delete-topic'
            ? {
                topicsCount: 1,
                completedCount: confirmDialog.topic.completed ? 1 : 0,
                revisionsLogged: (confirmDialog.topic.revisionHistory || []).length,
                linkedNotes: linkedNoteCountMap.get(confirmDialog.topic.id) || 0,
                linkedResources: linkedResCountMap.get(confirmDialog.topic.id) || 0,
              }
            : (() => {
                const subTopics = topics.filter((t) => t.subjectId === confirmDialog.subject.id);
                const topicIdSet = new Set(subTopics.map((t) => t.id));
                return {
                  topicsCount: subTopics.length,
                  completedCount: subTopics.filter((t) => t.completed).length,
                  revisionsLogged: subTopics.reduce(
                    (sum, t) => sum + (t.revisionHistory || []).length,
                    0
                  ),
                  linkedNotes: notes.filter(
                    (n) => !n.trashed && (n.subjectId === confirmDialog.subject.id || (n.topicId && topicIdSet.has(n.topicId)))
                  ).length,
                  linkedResources: resources.filter(
                    (r) => r.subjectId === confirmDialog.subject.id || (r.topicId && topicIdSet.has(r.topicId))
                  ).length,
                };
              })();

        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Confirm destructive action"
            data-testid="syllabus-confirm-dialog"
            onClick={(e) => {
              if (e.target === e.currentTarget) setConfirmDialog(null);
            }}
            className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4"
          >
            <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-rose-300 dark:border-rose-900/70 p-5 space-y-4 shadow-2xl">
              <div className="flex items-start gap-3">
                <span className="w-10 h-10 rounded-xl bg-rose-100 dark:bg-rose-950/60 text-rose-600 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </span>
                <div className="min-w-0">
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-rose-600 dark:text-rose-400">
                    Protected Delete Confirmation
                  </div>
                  <h3 className="font-display font-bold text-sm mt-0.5 break-words">
                    {confirmDialog.kind === 'clear-topics'
                      ? `Clear All Topics in ${confirmDialog.subject.code}?`
                      : confirmDialog.kind === 'delete-subject'
                        ? `Delete Subject "${confirmDialog.subject.name}"?`
                        : `Delete Topic "${confirmDialog.topic.chapter}"?`}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    {confirmDialog.kind === 'clear-topics'
                      ? `All ${impact.topicsCount} syllabus chapter(s) and their revision schedules under ${confirmDialog.subject.name} will be permanently removed.`
                      : confirmDialog.kind === 'delete-subject'
                        ? `Subject "${confirmDialog.subject.name}" (${expectedCode}) and its ${impact.topicsCount} syllabus chapter(s) will be permanently removed.`
                        : `This removes "${confirmDialog.topic.chapter}" and its scheduled spaced revisions. You will have 10 seconds to Undo after confirming.`}
                  </p>
                </div>
              </div>

              {/* Impact Breakdown */}
              <div
                data-testid="syllabus-confirm-impact"
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 p-3 grid grid-cols-3 gap-2 text-center"
              >
                <div>
                  <div className="text-[10px] font-bold uppercase text-slate-400">Chapters</div>
                  <div className="text-sm font-black text-rose-600 dark:text-rose-400 tabular-nums">
                    {impact.topicsCount}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase text-slate-400">Revisions</div>
                  <div className="text-sm font-black text-amber-600 dark:text-amber-400 tabular-nums">
                    {impact.revisionsLogged}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase text-slate-400">Safe in Vault</div>
                  <div className="text-sm font-black text-emerald-600 dark:text-emerald-400 tabular-nums">
                    {impact.linkedNotes + impact.linkedResources}
                  </div>
                </div>
              </div>

              <div className="text-[11px] text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/50 rounded-lg px-2.5 py-1.5">
                Your Notes ({impact.linkedNotes}) and Library Resources ({impact.linkedResources}) stay safe and are never deleted.
              </div>

              {requiresCodeCheck && (
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Type <span className="font-mono font-extrabold text-rose-600 dark:text-rose-400">{expectedCode}</span> to confirm:
                  </label>
                  <input
                    type="text"
                    autoFocus
                    data-testid="syllabus-confirm-code-input"
                    value={confirmCodeInput}
                    onChange={(e) => setConfirmCodeInput(e.target.value)}
                    placeholder={`Type ${expectedCode}`}
                    className="w-full px-3 py-2 rounded-lg border text-xs font-mono font-bold uppercase"
                  />
                </div>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  data-testid="syllabus-confirm-cancel-btn"
                  onClick={() => setConfirmDialog(null)}
                  className="px-3.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!codeMatched}
                  data-testid="syllabus-confirm-delete-btn"
                  onClick={() => {
                    if (!codeMatched) return;
                    if (confirmDialog.kind === 'clear-topics') {
                      clearSubjectTopics(confirmDialog.subject.id);
                    } else if (confirmDialog.kind === 'delete-subject') {
                      deleteSubject(confirmDialog.subject.id);
                      if (subjectFilter === confirmDialog.subject.id) {
                        setSubjectFilter('');
                      }
                    } else {
                      const idx = topics.findIndex((t) => t.id === confirmDialog.topic.id);
                      const subCode = subjectMap.get(confirmDialog.topic.subjectId)?.code || 'SUB';
                      const deletedSnapshot = confirmDialog.topic;
                      deleteTopic(deletedSnapshot.id);
                      if (undoTimerRef.current !== null) window.clearTimeout(undoTimerRef.current);
                      setDeletedTopicUndo({ topic: deletedSnapshot, index: idx, subjectCode: subCode });
                      undoTimerRef.current = window.setTimeout(() => {
                        setDeletedTopicUndo(null);
                      }, 10_000);
                    }
                    setConfirmDialog(null);
                  }}
                  className="px-4 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-bold cursor-pointer"
                >
                  {confirmDialog.kind === 'clear-topics'
                    ? 'Confirm Clear Topics'
                    : confirmDialog.kind === 'delete-subject'
                      ? 'Confirm Delete Subject'
                      : 'Confirm Delete Topic'}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* 10-Second Undo Notification Banner after Confirmed Topic Deletion */}
      {deletedTopicUndo && (
        <div
          role="status"
          data-testid="topic-delete-undo-banner"
          className="fixed bottom-16 md:bottom-6 left-1/2 -translate-x-1/2 z-[95] flex items-center gap-3 px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-slate-800 text-white border border-rose-500/50 shadow-2xl text-xs max-w-[92vw]"
        >
          <span className="truncate">
            Deleted <strong className="font-bold">{deletedTopicUndo.subjectCode} · {deletedTopicUndo.topic.chapter}</strong>
          </span>
          <button
            type="button"
            data-testid="topic-delete-undo-btn"
            onClick={() => {
              if (undoTimerRef.current !== null) window.clearTimeout(undoTimerRef.current);
              restoreTopic(deletedTopicUndo.topic, deletedTopicUndo.index);
              setDeletedTopicUndo(null);
            }}
            className="px-2.5 py-1 rounded-lg bg-indigo-500 hover:bg-indigo-400 text-white font-extrabold text-[11px] cursor-pointer shrink-0"
          >
            Undo
          </button>
          <button
            type="button"
            aria-label="Dismiss undo notice"
            onClick={() => {
              if (undoTimerRef.current !== null) window.clearTimeout(undoTimerRef.current);
              setDeletedTopicUndo(null);
            }}
            className="p-0.5 text-slate-400 hover:text-white cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Edit Topic Modal */}
      {editingTopic && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Edit Topic"
          onClick={(e) => {
            if (e.target === e.currentTarget) setEditingTopic(null);
          }}
          className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4"
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              updateTopic(editingTopic.id, {
                chapter: editingTopic.chapter,
                unit: editingTopic.unit,
                hours: editingTopic.hours,
                weightage: editingTopic.weightage,
                difficulty: editingTopic.difficulty,
                subjectId: editingTopic.subjectId,
                assignedDate: editingTopic.assignedDate,
              });
              setEditingTopic(null);
              showToast('Topic updated', 'success');
            }}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-sm">Edit Syllabus Topic</h3>
              <button type="button" onClick={() => setEditingTopic(null)} className="text-slate-400 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              required
              value={editingTopic.chapter}
              onChange={(e) => setEditingTopic({ ...editingTopic, chapter: e.target.value })}
              className="w-full px-3 py-2 text-xs rounded-lg border"
              placeholder="Topic / Chapter"
            />
            <input
              type="text"
              value={editingTopic.unit}
              onChange={(e) => setEditingTopic({ ...editingTopic, unit: e.target.value })}
              className="w-full px-3 py-2 text-xs rounded-lg border"
              placeholder="Unit / Module"
            />
            <div className="grid grid-cols-3 gap-2">
              <NumericDraftInput
                min={0.5}
                max={40}
                step={0.5}
                allowDecimal
                fallback={1}
                aria-label="Topic estimated hours"
                value={editingTopic.hours}
                onValueChange={(next) => setEditingTopic({ ...editingTopic, hours: next })}
                className="px-2 py-1.5 text-xs rounded-lg border"
              />
              <select
                value={editingTopic.weightage}
                onChange={(e) => setEditingTopic({ ...editingTopic, weightage: e.target.value as WeightagePriority })}
                className="px-2 py-1.5 text-xs rounded-lg border"
              >
                <option value="A">Cat A</option>
                <option value="B">Cat B</option>
                <option value="C">Cat C</option>
              </select>
              <select
                value={editingTopic.difficulty}
                onChange={(e) => setEditingTopic({ ...editingTopic, difficulty: e.target.value as DifficultyLevel })}
                className="px-2 py-1.5 text-xs rounded-lg border"
              >
                <option value="light">Light</option>
                <option value="medium">Medium</option>
                <option value="hard">Hard</option>
              </select>
            </div>
            <label className="flex items-center justify-between text-xs font-semibold">
              <span>Assigned Study Date:</span>
              <input
                type="date"
                value={editingTopic.assignedDate || ''}
                onChange={(e) => setEditingTopic({ ...editingTopic, assignedDate: e.target.value })}
                className="px-2 py-1.5 text-xs rounded-lg border font-mono"
              />
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditingTopic(null)} className="px-3 py-1.5 rounded-lg border text-xs cursor-pointer">
                Cancel
              </button>
              <button type="submit" className="px-4 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-bold cursor-pointer">
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Revision Loop Planner Modal (4 Scopes + 5 Presets + 4 Stop Horizons + Live Chained Simulation) */}
      {revisionModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Revision Loop Scheduler Rules"
          data-testid="revision-planner-modal"
          onClick={(e) => {
            if (e.target === e.currentTarget) setRevisionModalOpen(false);
          }}
          className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-2xl max-h-[90vh] rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="font-display font-bold text-base">Spaced Revision Loop Planner</h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Each interval counts days from the previous revision (not counting the revision day).
                </p>
              </div>
              <button type="button" aria-label="Close revision modal" onClick={() => setRevisionModalOpen(false)} className="text-slate-500 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {([
                  { id: 'global', label: 'Global Default' },
                  { id: 'subject', label: 'Particular Subject' },
                  { id: 'bundle', label: 'Topic Bundle' },
                  { id: 'topic', label: 'Particular Topic' },
                ] as const).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => loadScopeIntervals(tab.id, revSubjectId, revTopicId)}
                    className={`px-3 py-2 rounded-lg text-xs font-bold border cursor-pointer ${
                      revScope === tab.id ? 'bg-indigo-600 text-white border-indigo-600' : 'border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {revScope === 'subject' && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-semibold">Select Subject</label>
                    {Boolean(scheduleConfig.subjectIntervals[revSubjectId]) ? (
                      <button
                        type="button"
                        onClick={handleResetScopeOverride}
                        className="text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                      >
                        Reset to Global Default
                      </button>
                    ) : (
                      <span className="text-[11px] text-slate-500">Inheriting Global Default</span>
                    )}
                  </div>
                  <select
                    value={revSubjectId}
                    onChange={(e) => {
                      setRevSubjectId(e.target.value);
                      loadScopeIntervals('subject', e.target.value, revTopicId);
                    }}
                    className="w-full px-3 py-2 text-xs rounded-lg border"
                  >
                    {subjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.code} — {s.name} {s.examDate ? `(Exam: ${s.examDate})` : '(No exam date)'}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {revScope === 'topic' && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-semibold">Select Particular Topic</label>
                    {Boolean(scheduleConfig.topicIntervals[revTopicId]) ? (
                      <button
                        type="button"
                        onClick={handleResetScopeOverride}
                        className="text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                      >
                        Reset to Inherited Rule
                      </button>
                    ) : (
                      <span className="text-[11px] text-slate-500">Inheriting Subject / Global Rule</span>
                    )}
                  </div>
                  <select
                    value={revTopicId}
                    onChange={(e) => {
                      setRevTopicId(e.target.value);
                      loadScopeIntervals('topic', revSubjectId, e.target.value);
                    }}
                    className="w-full px-3 py-2 text-xs rounded-lg border"
                  >
                    {topics.map((t) => (
                      <option key={t.id} value={t.id}>
                        {subjectMap.get(t.subjectId)?.code} · {t.chapter}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {revScope === 'bundle' && (
                <div className="space-y-3 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/30">
                  {editingBundleId && (
                    <div className="flex items-center justify-between text-[11px] font-semibold text-indigo-600 dark:text-indigo-400">
                      <span>Editing saved bundle</span>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingBundleId(null);
                          setBundleName('');
                          setBundleTopicIds([]);
                        }}
                        className="underline cursor-pointer"
                      >
                        Cancel edit
                      </button>
                    </div>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={bundleName}
                      onChange={(e) => setBundleName(e.target.value)}
                      placeholder="Bundle Name (e.g. Core AS Pack)"
                      className="px-3 py-2 text-xs rounded-lg border"
                    />
                    <select
                      value={bundleSubjectId}
                      onChange={(e) => setBundleSubjectId(e.target.value)}
                      className="px-3 py-2 text-xs rounded-lg border"
                    >
                      {subjects.map((s) => (
                        <option key={s.id} value={s.id}>{s.code} — {s.name}</option>
                      ))}
                    </select>
                  </div>
                  <div className="max-h-28 overflow-y-auto space-y-1">
                    {topics
                      .filter((t) => !bundleSubjectId || t.subjectId === bundleSubjectId)
                      .map((t) => (
                        <label key={t.id} className="flex items-center gap-2 text-xs cursor-pointer">
                          <input
                            type="checkbox"
                            checked={bundleTopicIds.includes(t.id)}
                            onChange={() =>
                              setBundleTopicIds((prev) =>
                                prev.includes(t.id) ? prev.filter((id) => id !== t.id) : [...prev, t.id]
                              )
                            }
                          />
                          <span className="truncate">{t.chapter}</span>
                        </label>
                      ))}
                  </div>
                  {scheduleConfig.bundles.length > 0 && (
                    <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1.5">
                      <div className="text-[11px] font-bold text-slate-500">Saved Bundles</div>
                      {scheduleConfig.bundles.map((b) => (
                        <div key={b.id} className="flex items-center justify-between gap-2 text-xs">
                          <span className="truncate">
                            {b.name} ({b.topicIds.length} topics · [{b.intervals.join(', ')}d])
                          </span>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingBundleId(b.id);
                                setBundleName(b.name);
                                setBundleSubjectId(b.subjectId);
                                setBundleTopicIds(b.topicIds);
                                setRevIntervalsText(b.intervals.join(', '));
                              }}
                              className="text-indigo-600 dark:text-indigo-400 text-[11px] font-semibold cursor-pointer"
                            >
                              Edit
                            </button>
                            <button type="button" onClick={() => deleteRevisionBundle(b.id)} className="text-rose-500 text-[11px] cursor-pointer">
                              Remove
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="space-y-1.5">
                <div className="text-xs font-semibold">Quick Spacing Presets (Gap After Previous Revision)</div>
                <div className="flex flex-wrap gap-1.5">
                  {PRESET_LOOPS.map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => setRevIntervalsText(p.intervals.join(', '))}
                      className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold hover:border-indigo-400 cursor-pointer"
                    >
                      {p.label} [{p.intervals.join(', ')}]
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Revision Gaps (days from previous)</label>
                  <input
                    type="text"
                    data-testid="revision-intervals-input"
                    value={revIntervalsText}
                    onChange={(e) => setRevIntervalsText(e.target.value)}
                    placeholder="1, 3, 7, 7"
                    className="w-full px-3 py-2 text-xs rounded-lg border font-mono"
                  />
                  <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-1">
                    Repeats like <span className="font-mono font-semibold">1, 3, 7, 7</span> are preserved. The last gap keeps repeating until your stop horizon.
                  </p>
                </div>
                <div className="space-y-2">
                  <div>
                    <label className="block text-xs font-semibold mb-1">Max Revisions Per Day (Cap)</label>
                    <NumericDraftInput
                      min={1}
                      max={25}
                      fallback={6}
                      aria-label="Max revisions per day cap"
                      value={scheduleConfig.dailyRevisionCap}
                      onValueChange={(next) => updateScheduleConfig({ dailyRevisionCap: next })}
                      className="w-full px-3 py-2 text-xs rounded-lg border font-mono"
                    />
                  </div>
                  {scheduleConfig.offWeekdays.length > 0 && (
                    <label className="inline-flex items-center gap-2 text-[11px] font-semibold text-slate-600 dark:text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={skipOffWeekdaysForRevisions}
                        onChange={(e) => setSkipOffWeekdaysForRevisions(e.target.checked)}
                      />
                      <span>Skip off-weekdays when scheduling revisions</span>
                    </label>
                  )}
                </div>
              </div>

              <div className="space-y-2.5">
                <div className="text-xs font-semibold">Revision Loop Stop Horizon</div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {([
                    { id: 'exam_date', label: 'Till Exam Date', desc: 'Repeat last gap till exam' },
                    { id: 'custom_date', label: 'Till Custom Date', desc: 'Repeat last gap till date' },
                    { id: 'max_count', label: 'Custom # Cycles', desc: 'Exact cycle count' },
                    { id: 'exact_list', label: 'Exact List Only', desc: 'Run listed gaps once' },
                  ] as const).map((h) => (
                    <button
                      key={h.id}
                      type="button"
                      data-testid={`horizon-btn-${h.id}`}
                      onClick={() => setHorizonMode(h.id)}
                      className={`px-2.5 py-2 rounded-lg border text-left cursor-pointer transition-colors ${
                        horizonMode === h.id
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'border-slate-200 dark:border-slate-700 hover:border-emerald-400'
                      }`}
                    >
                      <div className="text-xs font-bold leading-tight">{h.label}</div>
                      <div className={`text-[10px] mt-0.5 ${horizonMode === h.id ? 'text-emerald-100' : 'text-slate-500'}`}>
                        {h.desc}
                      </div>
                    </button>
                  ))}
                </div>

                {horizonMode === 'max_count' && (
                  <div className="flex items-center gap-2.5">
                    <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Total revision cycles:</label>
                    <NumericDraftInput
                      data-testid="horizon-count-input"
                      aria-label="Total revision cycles"
                      min={1}
                      max={60}
                      fallback={5}
                      value={horizonCount}
                      onValueChange={(next) => setHorizonCount(next)}
                      className="w-28 px-3 py-1.5 text-xs rounded-lg border font-mono"
                    />
                  </div>
                )}

                {horizonMode === 'custom_date' && (
                  <div className="flex items-center gap-2.5">
                    <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Stop on or before:</label>
                    <input
                      type="date"
                      data-testid="horizon-custom-date-input"
                      value={horizonCustomDate}
                      onChange={(e) => setHorizonCustomDate(e.target.value)}
                      className="w-48 px-3 py-1.5 text-xs rounded-lg border font-mono"
                    />
                  </div>
                )}

                {horizonMode === 'exam_date' && !simulationRefExamDate && (
                  <div className="px-3 py-2 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                    No exam date is set for this scope yet — set a Subject Exam Date or Global Exam Cutoff Date in Target Dates so revisions can repeat up to exam day.
                  </div>
                )}

                {horizonMode === 'custom_date' && !horizonCustomDate && (
                  <div className="px-3 py-2 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                    Choose a custom end date above so the revision loop knows when to stop.
                  </div>
                )}
              </div>

              <div
                data-testid="revision-simulation-chain"
                className="p-3.5 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/50 dark:bg-indigo-950/30 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[11px] font-extrabold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                    Live Chained Schedule (if completed today {todayISO})
                  </div>
                  <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
                    {activeSimulationSteps.length} revision{activeSimulationSteps.length === 1 ? '' : 's'}
                    {simulationHorizon.cutoffDateISO ? ` · till ${simulationHorizon.cutoffDateISO}` : ''}
                    {horizonMode === 'exact_list' ? ' · exact list only' : ''}
                  </div>
                </div>
                {activeSimulationSteps.length === 0 ? (
                  <div className="text-xs text-slate-500">
                    No revisions fit before the selected stop date ({simulationHorizon.cutoffDateISO || 'not set'}). Pick a later target date or switch stop horizon mode.
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {simulationChain.slice(0, 18).map((step) => (
                      <span
                        key={step.cycle}
                        data-testid={`sim-step-${step.cycle}`}
                        className={`px-2 py-1 rounded-lg text-[11px] font-mono font-bold tabular-nums ${
                          step.withinHorizon
                            ? 'bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300'
                            : 'bg-slate-200/80 dark:bg-slate-800 text-slate-400 line-through'
                        }`}
                        title={
                          step.withinHorizon
                            ? `Cycle ${step.cycle}: +${step.gapDays}d after previous (${step.offsetDays}d from study)`
                            : `Stopped — past horizon ${simulationHorizon.cutoffDateISO || ''}`
                        }
                      >
                        R{step.cycle} (+{step.gapDays}d) · {step.dateISO}
                      </span>
                    ))}
                    {activeSimulationSteps.length > 18 && (
                      <span className="px-2 py-1 rounded-lg text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        +{activeSimulationSteps.length - 18} more till {activeSimulationSteps[activeSimulationSteps.length - 1]?.dateISO}
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap justify-end gap-2">
              <button type="button" onClick={() => setRevisionModalOpen(false)} className="px-4 py-2 rounded-lg border text-xs font-semibold cursor-pointer">
                Close
              </button>
              <button
                type="button"
                data-testid="revision-save-apply-btn"
                onClick={() => handleSaveRevisionRule(true)}
                className="px-4 py-2 rounded-lg border border-emerald-500 text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 text-xs font-bold cursor-pointer hover:bg-emerald-100 dark:hover:bg-emerald-900/40"
                title="Save rule and recalculate upcoming spaced revisions for already-completed topics"
              >
                Save & Apply to Completed
              </button>
              <button
                type="button"
                data-testid="revision-save-btn"
                onClick={() => handleSaveRevisionRule(false)}
                className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-bold cursor-pointer"
              >
                Save Revision Rule
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
