import { addDaysISO, formatLocalDateISO } from './scheduler';
import type {
  AppPreferences,
  CanvasWorkspaceState,
  FlashcardDeck,
  McqDeck,
  NoteA4SheetRecord,
  RevisionScheduleConfig,
  StudyNote,
  StudyResource,
  Subject,
  SyllabusTopic,
} from '../types/study';

export function createSeedDataset() {
  const today = formatLocalDateISO();
  const yesterday = addDaysISO(today, -1);
  const tomorrow = addDaysISO(today, 1);
  const dayPlus2 = addDaysISO(today, 2);
  const dayPlus3 = addDaysISO(today, 3);
  const examDate1 = addDaysISO(today, 45);
  const examDate2 = addDaysISO(today, 52);

  const subjects: Subject[] = [
    { id: 'sub1', name: 'Advanced Accounting', code: 'ADV-ACC', examDate: examDate1, colorTheme: 'indigo' },
    { id: 'sub2', name: 'Corporate and Other Laws', code: 'LAW', examDate: examDate2, colorTheme: 'emerald' },
    { id: 'sub3', name: 'Taxation — Direct Tax', code: 'TAX-DT', examDate: addDaysISO(today, 58), colorTheme: 'amber' },
    { id: 'sub4', name: 'Auditing & Ethics', code: 'AUDIT', examDate: addDaysISO(today, 64), colorTheme: 'rose' },
  ];

  // Clean zero-progress start: all topics start pending (no pre-fabricated completions or fake logs)
  const topics: SyllabusTopic[] = [
    {
      id: 'acc1',
      subjectId: 'sub1',
      unit: 'Module 1: Standards',
      chapter: 'AS 21 Consolidated Financial Statements',
      hours: 6,
      weightage: 'A',
      difficulty: 'hard',
      assignedDate: today,
      completed: false,
      completionDate: '',
      revisionLevel: 0,
      revisionDates: [],
      revisionHistory: [],
    },
    {
      id: 'acc2',
      subjectId: 'sub1',
      unit: 'Module 1: Standards',
      chapter: 'Amalgamation & Absorption (AS 14)',
      hours: 5,
      weightage: 'A',
      difficulty: 'hard',
      assignedDate: tomorrow,
      completed: false,
      completionDate: '',
      revisionLevel: 0,
      revisionDates: [],
      revisionHistory: [],
    },
    {
      id: 'acc3',
      subjectId: 'sub1',
      unit: 'Module 2: Company Accounts',
      chapter: 'Internal Reconstruction & Capital Reduction',
      hours: 4,
      weightage: 'B',
      difficulty: 'medium',
      assignedDate: dayPlus2,
      completed: false,
      completionDate: '',
      revisionLevel: 0,
      revisionDates: [],
      revisionHistory: [],
    },
    {
      id: 'acc4',
      subjectId: 'sub1',
      unit: 'Module 2: Company Accounts',
      chapter: 'Buyback of Securities & Differential Rights',
      hours: 3,
      weightage: 'B',
      difficulty: 'light',
      assignedDate: '',
      completed: false,
      completionDate: '',
      revisionLevel: 0,
      revisionDates: [],
      revisionHistory: [],
    },
    {
      id: 'law1',
      subjectId: 'sub2',
      unit: 'Part I: Company Law',
      chapter: 'Prospectus & Allotment of Securities',
      hours: 4,
      weightage: 'A',
      difficulty: 'medium',
      assignedDate: today,
      completed: false,
      completionDate: '',
      revisionLevel: 0,
      revisionDates: [],
      revisionHistory: [],
    },
    {
      id: 'law2',
      subjectId: 'sub2',
      unit: 'Part I: Company Law',
      chapter: 'Management & Administration (General Meetings)',
      hours: 4,
      weightage: 'A',
      difficulty: 'medium',
      assignedDate: dayPlus2,
      completed: false,
      completionDate: '',
      revisionLevel: 0,
      revisionDates: [],
      revisionHistory: [],
    },
    {
      id: 'tax1',
      subjectId: 'sub3',
      unit: 'Heads of Income',
      chapter: 'Capital Gains Exemptions (Sec 54 Series)',
      hours: 5,
      weightage: 'A',
      difficulty: 'hard',
      assignedDate: yesterday,
      completed: false,
      completionDate: '',
      revisionLevel: 0,
      revisionDates: [],
      revisionHistory: [],
    },
    {
      id: 'aud1',
      subjectId: 'sub4',
      unit: 'Standards on Auditing',
      chapter: 'SA 315 & Risk Assessment Procedures',
      hours: 3,
      weightage: 'B',
      difficulty: 'light',
      assignedDate: dayPlus3,
      completed: false,
      completionDate: '',
      revisionLevel: 0,
      revisionDates: [],
      revisionHistory: [],
    },
  ];

  const scheduleConfig: RevisionScheduleConfig = {
    globalIntervals: [1, 3, 7, 7],
    subjectIntervals: {
      sub1: [1, 3, 7, 14],
    },
    bundles: [
      {
        id: 'bundle-core-standards',
        name: 'Core Accounting Standards',
        subjectId: 'sub1',
        topicIds: ['acc1', 'acc2'],
        intervals: [1, 2, 5, 7],
      },
    ],
    topicIntervals: {},
    dailyRevisionCap: 6,
    dailyStudyHours: 6,
    offWeekdays: [0],
    skipOffWeekdaysForRevisions: false,
    examCutoffDate: addDaysISO(today, 64),
    horizonMode: 'exam_date',
    horizonCount: 5,
    horizonCustomDate: addDaysISO(today, 45),
  };

  const notes: StudyNote[] = [
    {
      id: 'note-as21',
      title: 'AS 21 Consolidation Checklist & Working Notes',
      contentHtml:
        '<h1>AS 21 Consolidation Framework</h1><p>Always establish the <strong>Analysis of Profits (AOP)</strong> before computing Goodwill or Minority Interest.</p><h2>Step-by-Step Sequence</h2><ul><li>Determine Holding vs Non-Controlling Interest (NCI) ratio on date of acquisition.</li><li>Split Pre-Acquisition (Capital) vs Post-Acquisition (Revenue) profits accurately.</li><li>Eliminate unrealized profit on inter-company inventory: $URP = \\frac{\\text{Unsold Stock} \\times \\text{Profit\\%}}{100}$.</li></ul><div class="callout-block callout-trap" data-block-accent="rose"><strong>Exam Trap:</strong> Bonus shares issued out of pre-acquisition profits do not change total cost of control—only share count increases.</div>',
      plainText:
        'AS 21 Consolidation Framework Always establish Analysis of Profits before computing Goodwill or Minority Interest. Eliminate unrealized profit on inter-company inventory. Bonus shares issued out of pre-acquisition profits do not change total cost of control.',
      subjectId: 'sub1',
      topicId: 'acc1',
      paperStyle: 'paper-mode-lines',
      reviewStage: 'unread',
      starred: true,
      pinned: true,
      archived: false,
      trashed: false,
      updatedAt: Date.now() - 3600_000,
    },
    {
      id: 'note-sec54',
      title: 'Section 54 Series Quick Comparison',
      contentHtml:
        '<h1>Capital Gains Exemptions (Sec 54 – 54F)</h1><table><thead><tr><th>Section</th><th>Asset Transferred</th><th>New Asset</th><th>Exemption Basis</th></tr></thead><tbody><tr><td>54</td><td>Residential House</td><td>1 Residential House (2 if LTCG ≤ ₹2 Cr once)</td><td>Cost of new house</td></tr><tr><td>54EC</td><td>Land / Building</td><td>NHAI / REC Bonds (within 6 months)</td><td>Max ₹50 Lakhs</td></tr><tr><td>54F</td><td>Any LTCA other than House</td><td>1 Residential House</td><td>Proportionate to Net Consideration</td></tr></tbody></table>',
      plainText:
        'Capital Gains Exemptions Sec 54 Residential House 54EC NHAI REC Bonds max 50 Lakhs 54F Proportionate to Net Consideration.',
      subjectId: 'sub3',
      topicId: 'tax1',
      paperStyle: 'paper-mode-lines',
      reviewStage: 'unread',
      starred: false,
      pinned: false,
      archived: false,
      trashed: false,
      updatedAt: Date.now() - 7200_000,
    },
  ];

  const a4Sheets: NoteA4SheetRecord[] = [
    {
      noteId: 'note-as21',
      updatedAt: Date.now(),
      pages: [
        {
          id: 'a4-page-1',
          background: 'grid',
          template: 'grid',
          paperTint: 'white',
          orientation: 'portrait',
          textItems: [
            {
              id: 'seed-txt-1',
              kind: 'sticky',
              x: 85,
              y: 44,
              header: 'AOP Anchor',
              text: 'Split Pre vs Post Acquisition Reserves first!',
              fontSize: 13,
              color: '#4f46e5',
            },
          ],
          strokes: [
            {
              id: 'seed-stroke-1',
              tool: 'rect',
              color: '#4f46e5',
              width: 2.5,
              dash: 'solid',
              points: [
                { x: 90, y: 120 },
                { x: 310, y: 195 },
              ],
            },
            {
              id: 'seed-stroke-2',
              tool: 'arrow',
              color: '#0f172a',
              width: 2,
              dash: 'solid',
              points: [
                { x: 200, y: 195 },
                { x: 200, y: 260 },
              ],
            },
          ],
        },
      ],
    },
  ];

  const resources: StudyResource[] = [
    {
      id: 'res-yt-as21',
      title: 'AS 21 Consolidation Deep-Dive Concept Lecture',
      kind: 'youtube',
      subjectId: 'sub1',
      topicId: 'acc1',
      url: 'https://www.youtube.com/watch?v=M7lc1UVf-VE',
      pinned: true,
      tags: ['lecture', 'as-21'],
      createdAt: Date.now() - 10_000_000,
      updatedAt: Date.now() - 10_000_000,
    },
    {
      id: 'res-doc-checklist',
      title: 'AS 14 Amalgamation Master Formula Sheet (Reference Note)',
      kind: 'doc',
      subjectId: 'sub1',
      topicId: 'acc2',
      url: '',
      mimeType: 'text/plain',
      extractedText:
        'AS 14 Amalgamation Summary:\n1. Amalgamation in the nature of Merger (Pooling of Interests): All 5 conditions u/s AS 14 must hold (all assets & liabilities taken over, >=90% equity shareholders agree, consideration wholly in equity shares except fractional cash, same business intended, book values preserved).\n2. Purchase Method: Record assets & liabilities at fair values or book values; excess consideration = Goodwill; shortfall = Capital Reserve.',
      dataUrl:
        'data:text/plain;charset=utf-8,' +
        encodeURIComponent(
          'AS 14 Amalgamation Summary\n\n1. Pooling of Interests Method (Merger)\n- All assets and liabilities transferred.\n- >= 90% face value equity shareholders become shareholders of transferee.\n- Consideration discharged wholly by equity shares.\n- Business intended to be carried on.\n- No adjustment to book values.\n\n2. Purchase Method\n- Difference between Purchase Consideration and Net Assets Taken Over = Goodwill or Capital Reserve.'
        ),
      annotations: [],
      pinned: true,
      tags: ['formula', 'as-14'],
      createdAt: Date.now() - 8_000_000,
      updatedAt: Date.now() - 8_000_000,
    },
    {
      id: 'res-web-icai',
      title: 'ICAI BOS Study Portal',
      kind: 'web',
      subjectId: 'sub2',
      topicId: 'law1',
      url: 'https://boslive.icai.org',
      pinned: false,
      tags: ['portal', 'official'],
      createdAt: Date.now() - 5_000_000,
      updatedAt: Date.now() - 5_000_000,
    },
  ];

  const flashcards: FlashcardDeck[] = [
    {
      id: 'fc-as21',
      title: 'AS 21 & Cost of Control Active Recall',
      subjectId: 'sub1',
      topicId: 'acc1',
      updatedAt: Date.now(),
      cards: [
        {
          id: 'c1',
          question: 'What is the formula for Cost of Control (Goodwill / Capital Reserve) under AS 21?',
          answer:
            'Cost of Investment in Subsidiary minus Holding Share in Net Assets (Share Capital + Pre-Acquisition Reserves & Surplus) on acquisition date.',
          keyConceptTag: 'Cost of Control',
          examTip: 'Always adjust Bonus Shares from pre-acquisition reserves without double counting.',
          intervalDays: 1,
          easeFactor: 2.5,
          repetitions: 0,
          nextDueDate: today,
        },
        {
          id: 'c2',
          question: 'How is Unrealized Profit on downstream inter-company stock adjusted in Consolidated Balance Sheet?',
          answer: 'Deduct full unrealized profit from Consolidated P&L (Holding Co. profit) and from Consolidated Inventories.',
          keyConceptTag: 'Downstream URP',
          examTip: 'Upstream vs Downstream only affects NCI allocation if subsidiary has profit.',
          intervalDays: 1,
          easeFactor: 2.5,
          repetitions: 0,
          nextDueDate: today,
        },
        {
          id: 'c3',
          question: 'Can Minority Interest (NCI) carry a debit balance under AS 21?',
          answer: 'Losses exceeding minority interest in equity are adjusted against majority interest unless the minority has a binding obligation to make good the losses.',
          keyConceptTag: 'Minority Interest',
          intervalDays: 1,
          easeFactor: 2.5,
          repetitions: 0,
          nextDueDate: today,
        },
      ],
    },
  ];

  const mcqs: McqDeck[] = [
    {
      id: 'mcq-acc1',
      title: 'AS 21 & Amalgamation Case Scenarios',
      subjectId: 'sub1',
      topicId: 'acc1',
      updatedAt: Date.now(),
      questions: [
        {
          id: 'q1',
          caseScenario:
            'H Ltd. acquired 80% equity of S Ltd. on 1st October for ₹18,00,000. On acquisition date, S Ltd. Equity Capital was ₹15,00,000 and Pre-Acquisition Reserves were ₹5,00,000.',
          question: 'What is the Goodwill / Capital Reserve on consolidation?',
          options: [
            'Goodwill of ₹2,00,000',
            'Capital Reserve of ₹2,00,000',
            'Goodwill of ₹3,00,000',
            'Capital Reserve of ₹1,00,000',
          ],
          correctAnswer: 'Goodwill of ₹2,00,000',
          explanation:
            'Holding share in Net Assets = 80% of (₹15,00,000 + ₹5,00,000) = ₹16,00,000. Since Cost of Investment (₹18,00,000) > ₹16,00,000, excess ₹2,00,000 is Goodwill.',
        },
        {
          id: 'q2',
          caseScenario: '',
          question: 'Which condition is NOT required for an amalgamation in the nature of merger under AS 14?',
          options: [
            'All assets and liabilities of transferor become those of transferee.',
            'Shareholders holding at least 90% face value equity agree to become shareholders.',
            'All assets must be revalued to current market replacement value.',
            'Business of transferor is intended to be carried on by transferee.',
          ],
          correctAnswer: 'All assets must be revalued to current market replacement value.',
          explanation:
            'Under Pooling of Interests (Merger), assets and liabilities are recorded at existing book values—revaluation to market value is prohibited.',
        },
      ],
    },
  ];

  const canvasWorkspace: CanvasWorkspaceState = {
    tabs: [],
    paneTabIds: [null, null, null, null],
    activePaneIndex: 0,
    layoutMode: 'single',
    splitRatio: 50,
    viewMode: 'studio',
    presentationMode: 'split',
    splitTree: { id: 'leaf-0', type: 'leaf', tabId: null },
    activeSplitLeafId: 'leaf-0',
    supportingTabIds: [],
    extendedWindows: [],
    floatingWindows: [],
    openCanvasVirtual2: false,
    openCanvasFocusSlot: 0,
    openCanvasTopRowRatio: 60,
    canvasV3MigratedAt: Date.now(),
    activeBoardId: 'board-main',
    boards: [
      {
        id: 'board-main',
        name: 'Main Study Desk',
        viewport: { panX: 16, panY: 16, zoom: 0.76 },
        zones: [
          {
            id: 'zone-starter-1',
            title: 'Consolidation & Recall Cluster',
            color: 'sky',
            x: 24,
            y: 20,
            w: 970,
            h: 570,
          },
        ],
        cards: [
          { tabId: 'ctab-note-1', x: 42, y: 66, w: 450, h: 496, zIndex: 11, collapsed: false },
          { tabId: 'ctab-doc-1', x: 522, y: 66, w: 450, h: 496, zIndex: 12, collapsed: false },
          { tabId: 'ctab-fc-1', x: 1030, y: 66, w: 410, h: 450, zIndex: 13, collapsed: false },
        ],
        stickies: [
          {
            id: 'sticky-starter-1',
            text: 'Exam Anchor: Verify cost of control (Goodwill / Capital Reserve) on the exact date of acquisition before minority interest.',
            color: 'amber',
            x: 1030,
            y: 540,
            w: 410,
            h: 120,
            zIndex: 14,
          },
        ],
        connectors: [
          {
            id: 'conn-starter-1',
            fromId: 'ctab-note-1',
            toId: 'ctab-fc-1',
            label: 'Recall Drill',
          },
        ],
        updatedAt: Date.now(),
      },
    ],
    activeQuestId: 'quest-seed-as21',
    customQuests: [
      {
        id: 'quest-seed-as21',
        title: 'AS 21 Consolidated Financial Statements',
        description: 'End-to-end concept lecture, paired consolidation checklist, active recall, and case MCQs.',
        subjectId: 'sub1',
        topicId: 'acc1',
        autoPairCompanion: true,
        totalFocusSecs: 0,
        activeStepId: 'qstep-as21-1',
        createdAt: Date.now() - 3600_000,
        updatedAt: Date.now() - 3600_000,
        steps: [
          {
            id: 'qstep-as21-1',
            title: 'Watch AS 21 Concept Lecture',
            kind: 'watch',
            targetKind: 'resource',
            targetId: 'res-yt-as21',
            companionNoteId: 'note-as21',
            companionMode: 'note',
            estimatedMins: 30,
            completed: false,
            instructions: 'Keep AS 21 Consolidation Checklist open alongside lecture.',
            order: 0,
          },
          {
            id: 'qstep-as21-2',
            title: 'Draft AOP Working on A4 Sheet',
            kind: 'a4',
            targetKind: 'a4',
            targetId: 'note-as21',
            companionNoteId: 'note-as21',
            companionMode: 'none',
            estimatedMins: 20,
            completed: false,
            instructions: 'Map Pre-Acquisition vs Post-Acquisition reserve flow.',
            order: 1,
          },
          {
            id: 'qstep-as21-3',
            title: 'Drill Cost of Control Flashcards',
            kind: 'recall',
            targetKind: 'flashcard',
            targetId: 'fc-as21',
            estimatedMins: 12,
            completed: false,
            instructions: 'Recall downstream URP and minority interest loss rules.',
            order: 2,
          },
          {
            id: 'qstep-as21-4',
            title: 'Solve AS 21 Case Scenarios',
            kind: 'practice',
            targetKind: 'mcq',
            targetId: 'mcq-acc1',
            estimatedMins: 15,
            completed: false,
            instructions: 'Verify Goodwill vs Capital Reserve calculation cleanly.',
            order: 3,
          },
        ],
      },
      {
        id: 'quest-seed-sec54',
        title: 'Capital Gains Sec 54 Rapid Revision',
        description: 'Quick formula comparison review and memory reinforcement.',
        subjectId: 'sub3',
        topicId: 'tax1',
        autoPairCompanion: false,
        totalFocusSecs: 0,
        activeStepId: 'qstep-sec54-1',
        createdAt: Date.now() - 1800_000,
        updatedAt: Date.now() - 1800_000,
        steps: [
          {
            id: 'qstep-sec54-1',
            title: 'Compare Sec 54 vs 54EC vs 54F Matrix',
            kind: 'notes',
            targetKind: 'note',
            targetId: 'note-sec54',
            estimatedMins: 15,
            completed: false,
            instructions: 'Check exemption caps and holding period thresholds.',
            order: 0,
          },
        ],
      },
    ],
  };

  // Genuine empty study history until user logs real sessions
  const studyLogDates: Record<string, { focusMinutes: number; checkins: number }> = {};

  const preferences: AppPreferences = {
    themeId: 'light',
    darkMode: false,
    accentTheme: 'light',
    targetExam: 'CA Inter',
    sidebarCollapsed: false,
    planStartDate: today,
    targetEndDate: addDaysISO(today, 38),
    revisionBufferDays: 14,
    dailyTimeBudget: { lectures: 3.0, revision: 1.5, recall: 1.0, mock: 0.5 },
    flashcardPersona: 'Strict AIR-1 Ranker Examiner: crisp recall rules, section numbers, and numerical traps.',
    mcqPersona: 'Official Exam Setter: subtle realistic distractors, statutory provisos, and caselets.',
    notesPersona: 'Scholar: Clear, authoritative academic synthesis with logical structure, examples, and exam traps.',
    geminiModel: 'gemini-4-hydrogen',
    geminiCustomModel: '',
    geminiKeys: ['', '', '', '', ''],
    activeGeminiKeyIndex: 0,
    scratchpadText: '',
    studyLogDates,
    pomodoroSettings: { workMins: 25, shortMins: 5, longMins: 15 },
    pomodoroToday: { date: today, sessions: 0, minutes: 0 },
  };

  return {
    subjects,
    topics,
    scheduleConfig,
    notes,
    a4Sheets,
    resources,
    flashcards,
    mcqs,
    canvasWorkspace,
    preferences,
  };
}

/**
 * Clean brand-new workspace with zero demo/sample records.
 * Used as the default initial state for fresh app launches.
 */
export function createEmptyStudyState() {
  const today = formatLocalDateISO();
  const scheduleConfig: RevisionScheduleConfig = {
    globalIntervals: [1, 3, 7, 7],
    subjectIntervals: {},
    bundles: [],
    topicIntervals: {},
    dailyRevisionCap: 6,
    dailyStudyHours: 6,
    offWeekdays: [0],
    skipOffWeekdaysForRevisions: false,
    examCutoffDate: '',
    horizonMode: 'max_count',
    horizonCount: 5,
    horizonCustomDate: '',
  };

  const canvasWorkspace: CanvasWorkspaceState = {
    tabs: [],
    paneTabIds: [null, null, null, null],
    activePaneIndex: 0,
    layoutMode: 'single',
    splitRatio: 50,
    viewMode: 'studio',
    presentationMode: 'split',
    splitTree: { id: 'leaf-0', type: 'leaf', tabId: null },
    activeSplitLeafId: 'leaf-0',
    supportingTabIds: [],
    extendedWindows: [],
    floatingWindows: [],
    openCanvasVirtual2: false,
    openCanvasFocusSlot: 0,
    openCanvasTopRowRatio: 60,
    canvasV3MigratedAt: Date.now(),
    activeBoardId: '',
    boards: [],
    windowSidebarOpen: false,
    tabGroupBy: 'none',
    closedTabs: [],
    savedWorkspaces: [],
    recentlyOpened: [],
    tabViewStates: {},
    favoriteLaunchIds: [],
    recentLaunchIds: [],
    materialLinks: [],
    syncRules: [],
    topicQuests: {},
    layoutHistory: [],
    layoutFuture: [],
    customQuests: [],
    activeQuestId: null,
  };

  const preferences: AppPreferences = {
    themeId: 'light',
    darkMode: false,
    accentTheme: 'light',
    targetExam: '',
    sidebarCollapsed: false,
    planStartDate: today,
    targetEndDate: addDaysISO(today, 90),
    revisionBufferDays: 14,
    dailyTimeBudget: { lectures: 3.0, revision: 1.5, recall: 1.0, mock: 0.5 },
    flashcardPersona: 'Strict AIR-1 Ranker Examiner: crisp recall rules, section numbers, and numerical traps.',
    mcqPersona: 'Official Exam Setter: subtle realistic distractors, statutory provisos, and caselets.',
    notesPersona: 'Scholar: Clear, authoritative academic synthesis with logical structure, examples, and exam traps.',
    geminiModel: 'gemini-4-hydrogen',
    geminiCustomModel: '',
    geminiKeys: ['', '', '', '', ''],
    activeGeminiKeyIndex: 0,
    scratchpadText: '',
    studyLogDates: {},
    pomodoroSettings: { workMins: 25, shortMins: 5, longMins: 15 },
    pomodoroToday: { date: today, sessions: 0, minutes: 0 },
  };

  return {
    subjects: [] as Subject[],
    topics: [] as SyllabusTopic[],
    scheduleConfig,
    notes: [] as StudyNote[],
    a4Sheets: [] as NoteA4SheetRecord[],
    resources: [] as StudyResource[],
    flashcards: [] as FlashcardDeck[],
    mcqs: [] as McqDeck[],
    canvasWorkspace,
    preferences,
  };
}

