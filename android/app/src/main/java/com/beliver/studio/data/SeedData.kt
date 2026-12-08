package com.beliver.studio.data

import com.beliver.studio.engine.SchedulerEngine
import com.beliver.studio.model.A4Page
import com.beliver.studio.model.A4PaperTemplate
import com.beliver.studio.model.A4PaperTint
import com.beliver.studio.model.AppPreferences
import com.beliver.studio.model.CanvasQuestStep
import com.beliver.studio.model.CanvasSpatialSticky
import com.beliver.studio.model.CanvasStudyQuest
import com.beliver.studio.model.CanvasTab
import com.beliver.studio.model.CanvasTabKind
import com.beliver.studio.model.CanvasWorkspaceState
import com.beliver.studio.model.CheatSheetSection
import com.beliver.studio.model.Difficulty
import com.beliver.studio.model.FlashcardDeck
import com.beliver.studio.model.FlashcardItem
import com.beliver.studio.model.FullStudyState
import com.beliver.studio.model.McqDeck
import com.beliver.studio.model.McqQuestionItem
import com.beliver.studio.model.NoteA4SheetRecord
import com.beliver.studio.model.NoteReviewStage
import com.beliver.studio.model.PaperStyle
import com.beliver.studio.model.ResourceKind
import com.beliver.studio.model.RevisionHorizonMode
import com.beliver.studio.model.RevisionRuleBundle
import com.beliver.studio.model.RevisionScheduleConfig
import com.beliver.studio.model.StudyLogDay
import com.beliver.studio.model.StudyNote
import com.beliver.studio.model.StudyResource
import com.beliver.studio.model.StudyToolArtifactPayload
import com.beliver.studio.model.StudyToolKind
import com.beliver.studio.model.Subject
import com.beliver.studio.model.SubjectColorTheme
import com.beliver.studio.model.SyllabusTopic
import com.beliver.studio.model.ThemeCatalogId
import com.beliver.studio.model.Weightage

object SeedData {

    fun createSeedDataset(todayIso: String = SchedulerEngine.formatLocalDateISO()): FullStudyState {
        val examDate = SchedulerEngine.addDaysISO(todayIso, 75)
        val subjects = listOf(
            Subject(
                id = "sub-acc",
                name = "Advanced Accounting",
                code = "P1 · ADV ACC",
                examDate = examDate,
                colorTheme = SubjectColorTheme.INDIGO
            ),
            Subject(
                id = "sub-law",
                name = "Corporate & Other Laws",
                code = "P2 · CORP LAW",
                examDate = SchedulerEngine.addDaysISO(examDate, 2),
                colorTheme = SubjectColorTheme.EMERALD
            ),
            Subject(
                id = "sub-tax",
                name = "Direct & Indirect Taxation",
                code = "P3 · TAX",
                examDate = SchedulerEngine.addDaysISO(examDate, 4),
                colorTheme = SubjectColorTheme.AMBER
            ),
            Subject(
                id = "sub-cost",
                name = "Cost & Management Accounting",
                code = "P4 · COSTING",
                examDate = SchedulerEngine.addDaysISO(examDate, 6),
                colorTheme = SubjectColorTheme.ROSE
            )
        )

        val bundles = listOf(
            RevisionRuleBundle(
                id = "bundle-as-intensive",
                name = "AS Intensive (1-3-7-14)",
                color = "#4f46e5",
                intervals = listOf(1, 3, 7, 14, 28),
                horizonMode = RevisionHorizonMode.UNTIL_EXAM,
                tailIntervalDays = 14,
                description = "High-frequency retention for Accounting Standards & statutory provisions."
            ),
            RevisionRuleBundle(
                id = "bundle-formula-sprint",
                name = "Formula Sprint (2-6-15)",
                color = "#10b981",
                intervals = listOf(2, 6, 15, 30),
                horizonMode = RevisionHorizonMode.FIXED_COUNT,
                tailIntervalDays = 15,
                description = "Balanced cadence for quantitative costing & computation chapters."
            )
        )

        val topics = listOf(
            SyllabusTopic(
                id = "top-as21",
                subjectId = "sub-acc",
                unit = "Consolidation",
                chapter = "AS 21: Consolidated Financial Statements",
                hours = 6.5,
                weightage = Weightage.A,
                difficulty = Difficulty.HARD,
                assignedDate = SchedulerEngine.addDaysISO(todayIso, -5),
                completed = true,
                completionDate = SchedulerEngine.addDaysISO(todayIso, -5),
                revisionLevel = 1,
                revisionDates = listOf(todayIso, SchedulerEngine.addDaysISO(todayIso, 4), SchedulerEngine.addDaysISO(todayIso, 14)),
                revisionBundleId = "bundle-as-intensive"
            ),
            SyllabusTopic(
                id = "top-amalg",
                subjectId = "sub-acc",
                unit = "Restructuring",
                chapter = "AS 14: Accounting for Amalgamations",
                hours = 5.0,
                weightage = Weightage.A,
                difficulty = Difficulty.HARD,
                assignedDate = SchedulerEngine.addDaysISO(todayIso, -8),
                completed = true,
                completionDate = SchedulerEngine.addDaysISO(todayIso, -8),
                revisionLevel = 1,
                revisionDates = listOf(SchedulerEngine.addDaysISO(todayIso, -1), SchedulerEngine.addDaysISO(todayIso, 6)),
                revisionBundleId = "bundle-as-intensive"
            ),
            SyllabusTopic(
                id = "top-cashflow",
                subjectId = "sub-acc",
                unit = "Financial Statements",
                chapter = "AS 3: Cash Flow Statements",
                hours = 3.5,
                weightage = Weightage.B,
                difficulty = Difficulty.MEDIUM,
                assignedDate = todayIso,
                completed = false
            ),
            SyllabusTopic(
                id = "top-dividend",
                subjectId = "sub-law",
                unit = "Companies Act 2013",
                chapter = "Sec 123–127: Declaration & Payment of Dividend",
                hours = 4.0,
                weightage = Weightage.A,
                difficulty = Difficulty.MEDIUM,
                assignedDate = SchedulerEngine.addDaysISO(todayIso, -3),
                completed = true,
                completionDate = SchedulerEngine.addDaysISO(todayIso, -3),
                revisionLevel = 1,
                revisionDates = listOf(todayIso, SchedulerEngine.addDaysISO(todayIso, 7))
            ),
            SyllabusTopic(
                id = "top-audit",
                subjectId = "sub-law",
                unit = "Companies Act 2013",
                chapter = "Sec 139–148: Appointment & Rotation of Auditors",
                hours = 4.5,
                weightage = Weightage.A,
                difficulty = Difficulty.MEDIUM,
                assignedDate = todayIso,
                completed = false
            ),
            SyllabusTopic(
                id = "top-pgbp",
                subjectId = "sub-tax",
                unit = "Direct Tax",
                chapter = "PGBP Deductions (Sec 30–37 & 43B)",
                hours = 7.0,
                weightage = Weightage.A,
                difficulty = Difficulty.HARD,
                assignedDate = SchedulerEngine.addDaysISO(todayIso, -4),
                completed = true,
                completionDate = SchedulerEngine.addDaysISO(todayIso, -4),
                revisionLevel = 1,
                revisionDates = listOf(SchedulerEngine.addDaysISO(todayIso, 2), SchedulerEngine.addDaysISO(todayIso, 11))
            ),
            SyllabusTopic(
                id = "top-gst-itc",
                subjectId = "sub-tax",
                unit = "Indirect Tax (GST)",
                chapter = "Input Tax Credit — Sec 16, 17(5) & Rule 36(4)",
                hours = 5.5,
                weightage = Weightage.A,
                difficulty = Difficulty.MEDIUM,
                assignedDate = SchedulerEngine.addDaysISO(todayIso, 1),
                completed = false
            ),
            SyllabusTopic(
                id = "top-std-cost",
                subjectId = "sub-cost",
                unit = "Control Techniques",
                chapter = "Standard Costing & Variance Analysis",
                hours = 5.0,
                weightage = Weightage.A,
                difficulty = Difficulty.HARD,
                assignedDate = SchedulerEngine.addDaysISO(todayIso, 2),
                completed = false,
                revisionBundleId = "bundle-formula-sprint"
            )
        )

        val notes = listOf(
            StudyNote(
                id = "note-as21",
                title = "AS 21 Consolidation — 5-Step Ranker Checklist",
                plainText = """
                    AS 21 Consolidated Financial Statements (Mandatory High-Yield Steps)
                    1. Holding Pattern: Calculate % holding on Date of Acquisition (DOA) and Balance Sheet date.
                    2. Analysis of Profit (AOP): Split Subsidiary Reserves & P&L into Pre-Acquisition (Capital) and Post-Acquisition (Revenue). Adjust Abnormal Loss/Gain before time apportionment!
                    3. Cost of Control (Goodwill / Capital Reserve): Investment Cost minus (Face Value + Share in Pre-Acquisition Profit + Pre-Acquisition Dividend received).
                    4. Minority Interest: Minority % of (Share Capital + Pre-Acq Profit + Post-Acq Profit).
                    5. Unrealised Profit on Inter-Company Stock: Eliminate full profit from Consolidated Reserves (Downstream) or split between Parent & MI (Upstream).
                """.trimIndent(),
                subjectId = "sub-acc",
                topicId = "top-as21",
                paperStyle = PaperStyle.CORNELL,
                reviewStage = NoteReviewStage.REVISED,
                pinned = true,
                starred = true
            ),
            StudyNote(
                id = "note-sec43b",
                title = "Sec 43B & 43B(h) MSME Payment Rule — Rapid Recall",
                plainText = """
                    Section 43B Disallowances (Allowed ONLY on actual payment on or before Sec 139(1) due date):
                    - Tax, duty, cess, or fee under any law.
                    - Employer contribution to PF / Gratuity / Superannuation fund.
                    - Bonus or commission to employees, leave encashment.
                    - Interest on loans from Public Financial Institutions / Scheduled Banks / NBFCs.

                    SPECIAL TRAP — Section 43B(h) (Micro & Small Enterprises):
                    - Proviso of Sec 139(1) due date DOES NOT APPLY!
                    - Must be paid within 15 days (no written agreement) or max 45 days (written agreement) under MSMED Act.
                    - Medium enterprises are NOT covered under 43B(h).
                """.trimIndent(),
                subjectId = "sub-tax",
                topicId = "top-pgbp",
                paperStyle = PaperStyle.LINES,
                reviewStage = NoteReviewStage.UNREAD,
                pinned = false,
                starred = true
            )
        )

        val a4Sheets = listOf(
            NoteA4SheetRecord(
                noteId = "note-as21",
                title = "AS 21 Consolidation Flowchart Sheet",
                pages = listOf(
                    A4Page(
                        id = "page-as21-1",
                        template = A4PaperTemplate.DOT_GRID,
                        tint = A4PaperTint.WARM
                    )
                )
            )
        )

        val resources = listOf(
            StudyResource(
                id = "res-as21-cheat",
                title = "AS 21 Consolidation Exam Cheat Sheet",
                kind = ResourceKind.STUDY_TOOL,
                subjectId = "sub-acc",
                topicId = "top-as21",
                pinned = true,
                tags = listOf("High Yield", "AS 21", "Cheat Sheet"),
                studyToolPayload = StudyToolArtifactPayload(
                    toolKind = StudyToolKind.CHEATSHEET,
                    summary = "Rapid exam checklist for Consolidated Balance Sheet working notes under AS 21.",
                    cheatSheetSections = listOf(
                        CheatSheetSection(
                            id = "cs-1",
                            heading = "Cost of Control Formula",
                            formulaOrRule = "Goodwill / (Cap Reserve) = Cost of Investment - Share in Net Assets on DOA",
                            points = listOf(
                                "Deduct pre-acquisition dividend from Investment Cost before Goodwill calc.",
                                "Revaluation Gain/Loss on DOA is always Capital (Pre-Acquisition)."
                            ),
                            trapAlert = "Don't forget additional depreciation on upward revaluation of fixed assets in Post-Acquisition AOP!"
                        ),
                        CheatSheetSection(
                            id = "cs-2",
                            heading = "Inter-Company Eliminations",
                            formulaOrRule = "Unrealised Profit = Unsold Stock × Profit Margin %",
                            points = listOf(
                                "Cancel mutual debtors/creditors and bills receivable/payable (excluding discounted bills).",
                                "Downstream sale: deduct 100% unrealised profit from Holding Co. P&L."
                            ),
                            trapAlert = "Bills discounted with a bank remain a liability to the bank — do NOT cancel them!"
                        )
                    )
                )
            ),
            StudyResource(
                id = "res-icai-bos",
                title = "ICAI BOS Study Material Portal",
                kind = ResourceKind.WEB,
                subjectId = "sub-acc",
                url = "https://boslive.icai.org",
                tags = listOf("Official", "Study Material"),
                pinned = true
            ),
            StudyResource(
                id = "res-yt-as21",
                title = "AS 21 Consolidation Marathon Revision",
                kind = ResourceKind.YOUTUBE,
                subjectId = "sub-acc",
                topicId = "top-as21",
                url = "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
                tags = listOf("Revision", "Video")
            )
        )

        val flashcards = listOf(
            FlashcardDeck(
                id = "fc-deck-as21",
                title = "AS 21 & Corporate Law — High-Yield Recall",
                subjectId = "sub-acc",
                topicId = "top-as21",
                cards = listOf(
                    FlashcardItem(
                        id = "fc-1",
                        question = "Under AS 21, how is Pre-Acquisition Dividend received by the Holding Company treated?",
                        answer = "Credited to Investment in Subsidiary Account (reducing Cost of Investment), NOT Consolidated P&L.",
                        keyConceptTag = "AS 21 · Cost of Control",
                        examTip = "If wrongly credited to P&L by parent, pass rectification: Dr. Parent P&L, Cr. Investment in Subsidiary.",
                        nextDueDate = todayIso
                    ),
                    FlashcardItem(
                        id = "fc-2",
                        question = "What is the maximum time limit to pay Micro/Small suppliers under Sec 43B(h) when a written agreement exists?",
                        answer = "45 days from the date of acceptance (or deemed acceptance). Without written agreement, 15 days. The Sec 139(1) filing due-date grace period does NOT apply.",
                        keyConceptTag = "Direct Tax · Sec 43B(h)",
                        examTip = "Medium enterprises are excluded from Sec 43B(h)!",
                        nextDueDate = todayIso
                    ),
                    FlashcardItem(
                        id = "fc-3",
                        question = "Under Sec 123(1) of Companies Act 2013, can a company declare dividend out of Free Reserves in a year of inadequacy of profits?",
                        answer = "Yes, subject to Rule 3 conditions: rate <= 3-year average dividend, total withdrawal <= 10% of (Paid-up Capital + Free Reserves), and remaining reserves >= 15% of Paid-up Capital.",
                        keyConceptTag = "Corp Law · Sec 123",
                        examTip = "Always test all 3 Rule 3 limits numerically in exam caselets.",
                        nextDueDate = todayIso
                    )
                )
            )
        )

        val mcqs = listOf(
            McqDeck(
                id = "mcq-deck-tax-law",
                title = "CA Inter Caselet MCQ Arena — Tax & Law",
                subjectId = "sub-tax",
                topicId = "top-pgbp",
                questions = listOf(
                    McqQuestionItem(
                        id = "mcq-1",
                        caseScenario = "Apex Traders (audited under Sec 44AB) purchased goods worth ₹4,50,000 on 10 March from M/s Bharat Micro Gears (registered as a Micro enterprise under MSMED Act) with a 60-day written credit agreement. Payment was made on 25 April.",
                        question = "In which financial year will the ₹4,50,000 deduction be allowed under Sec 43B(h)?",
                        options = listOf(
                            "Allowed in FY of purchase since paid before 139(1) due date",
                            "Disallowed in FY of purchase; allowed in FY of actual payment (next FY)",
                            "Allowed in FY of purchase because 60-day written agreement is valid",
                            "Disallowed permanently under Sec 40A(3)"
                        ),
                        correctAnswer = "Disallowed in FY of purchase; allowed in FY of actual payment (next FY)",
                        explanation = "Under MSMED Sec 15 read with Sec 43B(h), written credit period cannot exceed 45 days. 45 days from 10 March ends on 24 April, and payment on 25 April misses the limit. Sec 139(1) proviso does not apply to Sec 43B(h)."
                    ),
                    McqQuestionItem(
                        id = "mcq-2",
                        caseScenario = "H Ltd acquired 80% of S Ltd on 1 July. During the full year ended 31 March, S Ltd earned ₹6,00,000 net profit after charging an abnormal fire loss of ₹1,20,000 in May (before acquisition).",
                        question = "What is the Post-Acquisition Profit of S Ltd for the 9-month period (July–March)?",
                        options = listOf(
                            "₹4,50,000",
                            "₹5,40,000",
                            "₹3,60,000",
                            "₹4,80,000"
                        ),
                        correctAnswer = "₹5,40,000",
                        explanation = "Add back abnormal loss to normalize annual profit: ₹6,00,000 + ₹1,20,000 = ₹7,20,000 (₹60,000/month). Post-acquisition (9 months) = 9 × ₹60,000 = ₹5,40,000. The ₹1,20,000 fire loss occurred in May, so deduct it solely from Pre-Acquisition profit."
                    )
                )
            )
        )

        val studyLogs = mapOf(
            SchedulerEngine.addDaysISO(todayIso, -4) to StudyLogDay(SchedulerEngine.addDaysISO(todayIso, -4), minutes = 185, revisionsCompleted = 2),
            SchedulerEngine.addDaysISO(todayIso, -3) to StudyLogDay(SchedulerEngine.addDaysISO(todayIso, -3), minutes = 220, revisionsCompleted = 3),
            SchedulerEngine.addDaysISO(todayIso, -2) to StudyLogDay(SchedulerEngine.addDaysISO(todayIso, -2), minutes = 140, revisionsCompleted = 1),
            SchedulerEngine.addDaysISO(todayIso, -1) to StudyLogDay(SchedulerEngine.addDaysISO(todayIso, -1), minutes = 260, revisionsCompleted = 4),
            todayIso to StudyLogDay(todayIso, minutes = 95, revisionsCompleted = 1)
        )

        val canvasWorkspace = CanvasWorkspaceState(
            tabs = listOf(
                CanvasTab(
                    id = "tab-note-as21",
                    title = "AS 21 Checklist",
                    kind = CanvasTabKind.NOTE,
                    entityId = "note-as21",
                    subjectId = "sub-acc"
                ),
                CanvasTab(
                    id = "tab-fc-as21",
                    title = "AS 21 Flashcards",
                    kind = CanvasTabKind.FLASHCARDS,
                    entityId = "fc-deck-as21",
                    subjectId = "sub-acc"
                ),
                CanvasTab(
                    id = "tab-a4-as21",
                    title = "A4 Flowchart",
                    kind = CanvasTabKind.A4,
                    entityId = "note-as21",
                    subjectId = "sub-acc"
                )
            ),
            activeTabId = "tab-note-as21",
            secondaryTabId = "tab-fc-as21",
            splitMode = false,
            quests = listOf(
                CanvasStudyQuest(
                    id = "quest-as21-mastery",
                    title = "AS 21 Consolidation Mastery Sprint",
                    subjectId = "sub-acc",
                    companionNoteId = "note-as21",
                    steps = listOf(
                        CanvasQuestStep("qs-1", "Review 5-Step AS 21 Checklist Note", CanvasTabKind.NOTE, "note-as21", completed = true, durationMins = 15),
                        CanvasQuestStep("qs-2", "Drill Active Recall Flashcards", CanvasTabKind.FLASHCARDS, "fc-deck-as21", completed = false, durationMins = 15),
                        CanvasQuestStep("qs-3", "Sketch AOP Working Note on A4 Sheet", CanvasTabKind.A4, "note-as21", completed = false, durationMins = 20),
                        CanvasQuestStep("qs-4", "Solve Caselet MCQs in Arena", CanvasTabKind.MCQ, "mcq-deck-tax-law", completed = false, durationMins = 15)
                    )
                )
            ),
            activeQuestId = "quest-as21-mastery",
            stickies = listOf(
                CanvasSpatialSticky("st-1", "Pre-Acq Dividend Trap", "Always reduce Cost of Investment, never inflate Consolidated P&L.", 30f, 30f, 0xFFFEF08A),
                CanvasSpatialSticky("st-2", "Sec 43B(h) Limit", "15 days (no agreement) / 45 days max (written). Micro & Small only!", 30f, 180f, 0xFFBBF7D0)
            )
        )

        return FullStudyState(
            subjects = subjects,
            topics = topics,
            scheduleConfig = RevisionScheduleConfig(
                defaultIntervals = listOf(1, 3, 7, 15, 30),
                bundles = bundles,
                maxRevisionsPerDay = 6,
                examCutoffDate = examDate,
                dailyStudyHours = 8.5
            ),
            resources = resources,
            notes = notes,
            a4Sheets = a4Sheets,
            flashcards = flashcards,
            mcqs = mcqs,
            canvasWorkspace = canvasWorkspace,
            preferences = AppPreferences(
                studentName = "Ranker",
                targetExam = "CA Intermediate · Group I & II",
                planStartDate = SchedulerEngine.addDaysISO(todayIso, -15),
                targetEndDate = examDate,
                themeId = ThemeCatalogId.OBSIDIAN,
                scratchpad = "Today's non-negotiables:\n1. Finish AS 21 Revision Pass #2\n2. Clear AS 14 overdue catch-up\n3. Solve 2 Sec 43B(h) caselets",
                studyLogDates = studyLogs
            )
        )
    }
}
