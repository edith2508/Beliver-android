package com.beliver.studio.model

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable
enum class WorkspaceSection(val id: String, val label: String, val shortLabel: String) {
    @SerialName("brief")
    BRIEF("brief", "Today's Brief", "Brief"),

    @SerialName("syllabus")
    SYLLABUS("syllabus", "Syllabus Matrix", "Syllabus"),

    @SerialName("resources")
    RESOURCES("resources", "Resource Library", "Vault"),

    @SerialName("canvas")
    CANVAS("canvas", "Canvas Studies", "Canvas"),

    @SerialName("notes")
    NOTES("notes", "Smart Notes", "Notes"),

    @SerialName("practice")
    PRACTICE("practice", "Study Studio", "Studio");

    companion object {
        fun fromId(id: String?): WorkspaceSection =
            entries.firstOrNull { it.id.equals(id, ignoreCase = true) } ?: BRIEF
    }
}

@Serializable
enum class ThemeCatalogId(val id: String, val displayName: String, val isDark: Boolean) {
    @SerialName("light")
    LIGHT("light", "Daylight Indigo", false),

    @SerialName("obsidian")
    OBSIDIAN("obsidian", "Obsidian Slate", true),

    @SerialName("midnight")
    MIDNIGHT("midnight", "Midnight Cyan", true),

    @SerialName("forest")
    FOREST("forest", "Emerald Forest", true),

    @SerialName("nord")
    NORD("nord", "Nord Arctic", true),

    @SerialName("sepia")
    SEPIA("sepia", "Warm Sepia", false),

    @SerialName("amethyst")
    AMETHYST("amethyst", "Amethyst Royal", true),

    @SerialName("crimson")
    CRIMSON("crimson", "Crimson Focus", true);
}

@Serializable
enum class SubjectColorTheme(val hex: Long) {
    @SerialName("indigo")
    INDIGO(0xFF4F46E5),

    @SerialName("emerald")
    EMERALD(0xFF10B981),

    @SerialName("amber")
    AMBER(0xFFF59E0B),

    @SerialName("rose")
    ROSE(0xFFF43F5E),

    @SerialName("cyan")
    CYAN(0xFF06B6D4),

    @SerialName("violet")
    VIOLET(0xFF8B5CF6),

    @SerialName("orange")
    ORANGE(0xFFF97316),

    @SerialName("teal")
    TEAL(0xFF14B8A6);
}

@Serializable
enum class Weightage(val label: String) {
    @SerialName("A")
    A("Cat A · High Yield"),

    @SerialName("B")
    B("Cat B · Core"),

    @SerialName("C")
    C("Cat C · Quick Win");
}

@Serializable
enum class Difficulty(val label: String) {
    @SerialName("light")
    LIGHT("Light"),

    @SerialName("medium")
    MEDIUM("Medium"),

    @SerialName("hard")
    HARD("Hard");
}

@Serializable
enum class RevisionConfidence(val label: String) {
    @SerialName("struggled")
    STRUGGLED("Struggled"),

    @SerialName("good")
    GOOD("Good Recall"),

    @SerialName("mastered")
    MASTERED("Mastered");
}

@Serializable
enum class RevisionHorizonMode(val label: String) {
    @SerialName("fixed-count")
    FIXED_COUNT("Fixed Passes"),

    @SerialName("until-exam")
    UNTIL_EXAM("Repeat Until Exam");
}

@Serializable
enum class PaperStyle(val cssId: String, val label: String) {
    @SerialName("paper-mode-blank")
    BLANK("paper-mode-blank", "Blank Sheet"),

    @SerialName("paper-mode-dots")
    DOTS("paper-mode-dots", "Dot Grid"),

    @SerialName("paper-mode-grid")
    GRID("paper-mode-grid", "Graph Grid"),

    @SerialName("paper-mode-fine-grid")
    FINE_GRID("paper-mode-fine-grid", "Engineering Grid"),

    @SerialName("paper-mode-lines")
    LINES("paper-mode-lines", "Ruled Lines"),

    @SerialName("paper-mode-wide-lines")
    WIDE_LINES("paper-mode-wide-lines", "Wide Ruled"),

    @SerialName("paper-mode-cornell")
    CORNELL("paper-mode-cornell", "Cornell Notes"),

    @SerialName("paper-mode-isometric")
    ISOMETRIC("paper-mode-isometric", "Isometric");
}

@Serializable
enum class NoteReviewStage(val label: String) {
    @SerialName("unread")
    UNREAD("Unread"),

    @SerialName("revised")
    REVISED("Revised"),

    @SerialName("mastered")
    MASTERED("Mastered");
}

@Serializable
enum class A4PaperTemplate(val label: String) {
    @SerialName("blank")
    BLANK("Blank"),

    @SerialName("ruled")
    RULED("Ruled"),

    @SerialName("wide-ruled")
    WIDE_RULED("Wide Ruled"),

    @SerialName("grid")
    GRID("Grid"),

    @SerialName("fine-grid")
    FINE_GRID("Fine Grid"),

    @SerialName("dot-grid")
    DOT_GRID("Dot Grid"),

    @SerialName("cornell")
    CORNELL("Cornell"),

    @SerialName("isometric")
    ISOMETRIC("Isometric");
}

@Serializable
enum class A4PaperTint(val label: String, val backgroundHex: Long, val inkHex: Long) {
    @SerialName("white")
    WHITE("Pure White", 0xFFFFFFFF, 0xFF0F172A),

    @SerialName("warm")
    WARM("Warm Cream", 0xFFFAF6EE, 0xFF1C1917),

    @SerialName("cool")
    COOL("Cool Ice", 0xFFF1F5F9, 0xFF0F172A),

    @SerialName("dark")
    DARK("Dark Slate", 0xFF111827, 0xFFF8FAFC);
}

@Serializable
enum class A4Tool(val label: String) {
    @SerialName("pen")
    PEN("Pen"),

    @SerialName("highlighter")
    HIGHLIGHTER("Highlighter"),

    @SerialName("line")
    LINE("Line"),

    @SerialName("arrow")
    ARROW("Arrow"),

    @SerialName("rect")
    RECT("Rect"),

    @SerialName("circle")
    CIRCLE("Circle"),

    @SerialName("eraser")
    ERASER("Eraser");
}

@Serializable
enum class ResourceKind(val label: String) {
    @SerialName("pdf")
    PDF("PDF"),

    @SerialName("image")
    IMAGE("Image"),

    @SerialName("youtube")
    YOUTUBE("YouTube"),

    @SerialName("drive")
    DRIVE("Google Drive"),

    @SerialName("web")
    WEB("Web Link"),

    @SerialName("doc")
    DOC("Document"),

    @SerialName("study-tool")
    STUDY_TOOL("Study Tool");
}

@Serializable
enum class StudyToolKind(val label: String) {
    @SerialName("quiz")
    QUIZ("Interactive Quiz"),

    @SerialName("mindmap")
    MINDMAP("Mind Map"),

    @SerialName("slides")
    SLIDES("Study Slides"),

    @SerialName("cheatsheet")
    CHEATSHEET("Cheat Sheet");
}

@Serializable
data class Subject(
    val id: String,
    val name: String,
    val code: String,
    val examDate: String = "",
    val colorTheme: SubjectColorTheme = SubjectColorTheme.INDIGO,
    val customColor: String? = null
)

@Serializable
data class RevisionLogEntry(
    val date: String,
    val confidence: RevisionConfidence,
    val note: String? = null
)

@Serializable
data class SyllabusTopic(
    val id: String,
    val subjectId: String,
    val unit: String = "General",
    val chapter: String,
    val hours: Double = 2.0,
    val weightage: Weightage = Weightage.B,
    val difficulty: Difficulty = Difficulty.MEDIUM,
    val assignedDate: String = "",
    val completed: Boolean = false,
    val completionDate: String = "",
    val revisionLevel: Int = 0,
    val revisionDates: List<String> = emptyList(),
    val revisionHistory: List<RevisionLogEntry> = emptyList(),
    val customRevisionIntervals: List<Int>? = null,
    val customHorizonMode: RevisionHorizonMode? = null,
    val customTailIntervalDays: Int? = null,
    val revisionBundleId: String? = null,
    val notesRef: String? = null
)

@Serializable
data class RevisionRuleBundle(
    val id: String,
    val name: String,
    val color: String = "#4f46e5",
    val intervals: List<Int> = listOf(1, 3, 7, 14, 30),
    val horizonMode: RevisionHorizonMode = RevisionHorizonMode.FIXED_COUNT,
    val tailIntervalDays: Int = 14,
    val description: String = ""
)

@Serializable
data class RevisionScheduleConfig(
    val defaultIntervals: List<Int> = listOf(1, 3, 7, 15, 30),
    val subjectIntervals: Map<String, List<Int>> = emptyMap(),
    val subjectHorizonModes: Map<String, RevisionHorizonMode> = emptyMap(),
    val subjectTailIntervals: Map<String, Int> = emptyMap(),
    val bundles: List<RevisionRuleBundle> = emptyList(),
    val defaultHorizonMode: RevisionHorizonMode = RevisionHorizonMode.FIXED_COUNT,
    val defaultTailIntervalDays: Int = 15,
    val maxRevisionsPerDay: Int = 6,
    val examCutoffDate: String = "",
    val dailyStudyHours: Double = 8.0
)

@Serializable
data class NoteSnapshot(
    val id: String,
    val savedAt: Long,
    val title: String,
    val contentText: String
)

@Serializable
data class StudyNote(
    val id: String,
    val title: String,
    val contentHtml: String = "",
    val plainText: String = "",
    val subjectId: String = "",
    val topicId: String = "",
    val paperStyle: PaperStyle = PaperStyle.LINES,
    val reviewStage: NoteReviewStage = NoteReviewStage.UNREAD,
    val starred: Boolean = false,
    val pinned: Boolean = false,
    val archived: Boolean = false,
    val trashed: Boolean = false,
    val snapshots: List<NoteSnapshot> = emptyList(),
    val updatedAt: Long = System.currentTimeMillis()
)

@Serializable
data class A4Point(val x: Float, val y: Float)

@Serializable
data class A4Stroke(
    val id: String,
    val tool: A4Tool = A4Tool.PEN,
    val colorHex: Long = 0xFF1E293B,
    val width: Float = 4f,
    val opacity: Float = 1f,
    val points: List<A4Point> = emptyList()
)

@Serializable
data class A4TextItem(
    val id: String,
    val x: Float,
    val y: Float,
    val text: String,
    val colorHex: Long = 0xFF0F172A,
    val fontSize: Float = 16f
)

@Serializable
data class A4Page(
    val id: String,
    val template: A4PaperTemplate = A4PaperTemplate.RULED,
    val tint: A4PaperTint = A4PaperTint.WHITE,
    val strokes: List<A4Stroke> = emptyList(),
    val textItems: List<A4TextItem> = emptyList()
)

@Serializable
data class NoteA4SheetRecord(
    val noteId: String,
    val title: String = "A4 Sheet",
    val pages: List<A4Page> = listOf(A4Page(id = "page-1")),
    val activePageIndex: Int = 0,
    val updatedAt: Long = System.currentTimeMillis()
)

@Serializable
data class PdfHighlightAnnotation(
    val id: String,
    val pageNumber: Int = 1,
    val text: String,
    val note: String = "",
    val colorHex: Long = 0xFFFDE047,
    val createdAt: Long = System.currentTimeMillis()
)

@Serializable
data class QuizQuestionItem(
    val id: String,
    val prompt: String,
    val options: List<String>,
    val correctIndex: Int = 0,
    val explanation: String = "",
    val selectedIndex: Int? = null
)

@Serializable
data class MindMapNode(
    val id: String,
    val label: String,
    val summary: String = "",
    val children: List<MindMapNode> = emptyList()
)

@Serializable
data class SlideItem(
    val id: String,
    val title: String,
    val bullets: List<String> = emptyList(),
    val takeaway: String = ""
)

@Serializable
data class CheatSheetSection(
    val id: String,
    val heading: String,
    val formulaOrRule: String = "",
    val points: List<String> = emptyList(),
    val trapAlert: String = ""
)

@Serializable
data class StudyToolArtifactPayload(
    val toolKind: StudyToolKind,
    val summary: String = "",
    val quizItems: List<QuizQuestionItem> = emptyList(),
    val mindMapRoot: MindMapNode? = null,
    val slides: List<SlideItem> = emptyList(),
    val cheatSheetSections: List<CheatSheetSection> = emptyList()
)

@Serializable
data class StudyResource(
    val id: String,
    val title: String,
    val kind: ResourceKind,
    val subjectId: String = "",
    val topicId: String = "",
    val url: String = "",
    val localUri: String = "",
    val mimeType: String = "",
    val sizeBytes: Long = 0L,
    val tags: List<String> = emptyList(),
    val pinned: Boolean = false,
    val annotations: List<PdfHighlightAnnotation> = emptyList(),
    val studyToolPayload: StudyToolArtifactPayload? = null,
    val updatedAt: Long = System.currentTimeMillis()
)

@Serializable
data class FlashcardItem(
    val id: String,
    val question: String,
    val answer: String,
    val keyConceptTag: String? = null,
    val examTip: String? = null,
    val sourceCitation: String? = null,
    val intervalDays: Int = 1,
    val easeFactor: Double = 2.5,
    val repetitions: Int = 0,
    val nextDueDate: String = ""
)

@Serializable
data class FlashcardDeck(
    val id: String,
    val title: String,
    val subjectId: String = "",
    val topicId: String = "",
    val cards: List<FlashcardItem> = emptyList(),
    val updatedAt: Long = System.currentTimeMillis()
)

@Serializable
data class McqQuestionItem(
    val id: String,
    val caseScenario: String = "",
    val question: String,
    val options: List<String> = emptyList(),
    val correctAnswer: String = "",
    val explanation: String = "",
    val selectedOption: String? = null,
    val bookmarked: Boolean = false
)

@Serializable
data class McqDeck(
    val id: String,
    val title: String,
    val subjectId: String = "",
    val topicId: String = "",
    val questions: List<McqQuestionItem> = emptyList(),
    val updatedAt: Long = System.currentTimeMillis()
)

@Serializable
enum class CanvasTabKind(val label: String) {
    @SerialName("note")
    NOTE("Note"),

    @SerialName("resource")
    RESOURCE("Resource"),

    @SerialName("youtube")
    YOUTUBE("YouTube"),

    @SerialName("flashcards")
    FLASHCARDS("Flashcards"),

    @SerialName("mcq")
    MCQ("MCQ Arena"),

    @SerialName("a4")
    A4("A4 Sheet"),

    @SerialName("board")
    BOARD("Spatial Board");
}

@Serializable
data class CanvasTab(
    val id: String,
    val title: String,
    val kind: CanvasTabKind,
    val entityId: String = "",
    val url: String = "",
    val subjectId: String = "",
    val lastPositionSec: Int = 0
)

@Serializable
data class CanvasQuestStep(
    val id: String,
    val title: String,
    val targetKind: CanvasTabKind,
    val entityId: String = "",
    val completed: Boolean = false,
    val durationMins: Int = 20
)

@Serializable
data class CanvasStudyQuest(
    val id: String,
    val title: String,
    val subjectId: String = "",
    val companionNoteId: String = "",
    val steps: List<CanvasQuestStep> = emptyList(),
    val updatedAt: Long = System.currentTimeMillis()
)

@Serializable
data class CanvasSpatialSticky(
    val id: String,
    val title: String,
    val body: String,
    val x: Float = 40f,
    val y: Float = 40f,
    val colorHex: Long = 0xFFFEF08A
)

@Serializable
data class CanvasWorkspaceState(
    val tabs: List<CanvasTab> = emptyList(),
    val activeTabId: String = "",
    val secondaryTabId: String = "",
    val splitMode: Boolean = false,
    val quests: List<CanvasStudyQuest> = emptyList(),
    val activeQuestId: String = "",
    val stickies: List<CanvasSpatialSticky> = emptyList()
)

@Serializable
data class ExamQuestionItem(
    val id: String,
    val number: String,
    val prompt: String,
    val marks: Int,
    val hint: String = ""
)

@Serializable
data class ExamPaperSpec(
    val id: String,
    val title: String,
    val subjectName: String,
    val durationMinutes: Int = 60,
    val totalMarks: Int = 50,
    val instructions: List<String> = emptyList(),
    val questions: List<ExamQuestionItem> = emptyList()
)

@Serializable
data class ExamQuestionEvaluation(
    val questionId: String,
    val score: Double,
    val maxMarks: Int,
    val feedback: String,
    val modelKeyPoints: List<String> = emptyList()
)

@Serializable
data class ExamEvaluationResult(
    val paperTitle: String,
    val totalScore: Double,
    val totalMarks: Int,
    val percentage: Int,
    val rankerVerdict: String,
    val strengths: List<String> = emptyList(),
    val gaps: List<String> = emptyList(),
    val questionFeedback: List<ExamQuestionEvaluation> = emptyList()
)

@Serializable
data class PomodoroSettings(
    val focusMinutes: Int = 25,
    val shortBreakMinutes: Int = 5,
    val longBreakMinutes: Int = 15,
    val autoStartBreak: Boolean = false
)

@Serializable
data class DailyTimeBudget(
    val sleepHours: Double = 7.5,
    val mealsAndChoresHours: Double = 2.5,
    val lecturesHours: Double = 4.0,
    val selfStudyHours: Double = 6.0,
    val revisionHours: Double = 2.5,
    val bufferHours: Double = 1.5
)

@Serializable
data class StudyLogDay(
    val date: String,
    val minutes: Int = 0,
    val revisionsCompleted: Int = 0,
    val topicsCompleted: Int = 0
)

@Serializable
data class AndroidNativePrefs(
    val hapticsEnabled: Boolean = true,
    val statusBarSyncEnabled: Boolean = true,
    val doubleBackToExit: Boolean = true,
    val sprintNotificationsEnabled: Boolean = true
)

@Serializable
data class AppPreferences(
    val studentName: String = "Ranker",
    val targetExam: String = "CA Intermediate · Group I & II",
    val planStartDate: String = "",
    val targetEndDate: String = "",
    val themeId: ThemeCatalogId = ThemeCatalogId.OBSIDIAN,
    val focusMode: Boolean = false,
    val scratchpad: String = "",
    val pomodoro: PomodoroSettings = PomodoroSettings(),
    val dailyTimeBudget: DailyTimeBudget = DailyTimeBudget(),
    val studyLogDates: Map<String, StudyLogDay> = emptyMap(),
    val geminiModel: String = "gemini-4-hydrogen",
    val geminiThinkingLevel: String = "MEDIUM",
    val geminiKeys: List<String> = listOf("", "", "", "", ""),
    val activeGeminiKeyIndex: Int = 0,
    val flashcardPersona: String = "Strict ICAI / UPSC Exam Coach focusing on section numbers, thresholds, and exceptions.",
    val mcqPersona: String = "Application-oriented exam setter crafting multi-step case scenarios with subtle traps.",
    val androidPrefs: AndroidNativePrefs = AndroidNativePrefs()
)

@Serializable
data class FullStudyState(
    val subjects: List<Subject> = emptyList(),
    val topics: List<SyllabusTopic> = emptyList(),
    val scheduleConfig: RevisionScheduleConfig = RevisionScheduleConfig(),
    val resources: List<StudyResource> = emptyList(),
    val notes: List<StudyNote> = emptyList(),
    val a4Sheets: List<NoteA4SheetRecord> = emptyList(),
    val flashcards: List<FlashcardDeck> = emptyList(),
    val mcqs: List<McqDeck> = emptyList(),
    val canvasWorkspace: CanvasWorkspaceState = CanvasWorkspaceState(),
    val preferences: AppPreferences = AppPreferences()
)

@Serializable
data class ChatMessage(
    val id: String,
    val role: String, // "user" | "assistant"
    val content: String,
    val timestamp: Long = System.currentTimeMillis()
)

@Serializable
enum class BackupRestoreMode {
    @SerialName("replace")
    REPLACE,

    @SerialName("merge")
    MERGE
}

@Serializable
data class BackupModuleSelection(
    val syllabus: Boolean = true,
    val notes: Boolean = true,
    val flashcards: Boolean = true,
    val mcqs: Boolean = true,
    val resources: Boolean = true,
    val preferences: Boolean = true
)

@Serializable
data class BackupModuleCounts(
    val subjects: Int = 0,
    val topics: Int = 0,
    val notes: Int = 0,
    val a4Sheets: Int = 0,
    val flashcards: Int = 0,
    val flashcardCards: Int = 0,
    val mcqs: Int = 0,
    val mcqQuestions: Int = 0,
    val resources: Int = 0
)

@Serializable
data class BeliverBackupArchiveV2(
    val format: String = "beliver-archive-v2",
    val version: Int = 2,
    val exportedAt: String,
    val appVersion: String = "28.2.0-kotlin",
    val checksum: String,
    val encrypted: Boolean = false,
    val counts: BackupModuleCounts,
    val payload: FullStudyState
)

@Serializable
data class BeliverEncryptedArchiveV2(
    val format: String = "beliver-archive-v2",
    val version: Int = 2,
    val exportedAt: String,
    val appVersion: String = "28.2.0-kotlin",
    val encrypted: Boolean = true,
    val algorithm: String = "AES-GCM-256",
    val kdf: String = "PBKDF2-SHA256",
    val saltB64: String,
    val ivB64: String,
    val cipherB64: String
)

data class BackupInspectionResult(
    val formatLabel: String,
    val encrypted: Boolean,
    val exportedAt: String?,
    val checksumValid: Boolean?,
    val counts: BackupModuleCounts?,
    val state: FullStudyState?,
    val encryptedEnvelope: BeliverEncryptedArchiveV2? = null,
    val warnings: List<String> = emptyList()
)
