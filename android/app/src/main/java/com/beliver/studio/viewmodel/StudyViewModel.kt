package com.beliver.studio.viewmodel

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.beliver.studio.data.BackupCheckpointEntity
import com.beliver.studio.data.BeliverRepository
import com.beliver.studio.data.SeedData
import com.beliver.studio.engine.BackupEngine
import com.beliver.studio.engine.DashboardEngine
import com.beliver.studio.engine.GeminiEngine
import com.beliver.studio.engine.SchedulerEngine
import com.beliver.studio.model.A4Page
import com.beliver.studio.model.A4PaperTemplate
import com.beliver.studio.model.A4PaperTint
import com.beliver.studio.model.A4Stroke
import com.beliver.studio.model.AndroidNativePrefs
import com.beliver.studio.model.BackupModuleSelection
import com.beliver.studio.model.BackupRestoreMode
import com.beliver.studio.model.CanvasQuestStep
import com.beliver.studio.model.CanvasSpatialSticky
import com.beliver.studio.model.CanvasStudyQuest
import com.beliver.studio.model.CanvasTab
import com.beliver.studio.model.CanvasTabKind
import com.beliver.studio.model.ChatMessage
import com.beliver.studio.model.DailyTimeBudget
import com.beliver.studio.model.Difficulty
import com.beliver.studio.model.ExamEvaluationResult
import com.beliver.studio.model.ExamPaperSpec
import com.beliver.studio.model.FlashcardDeck
import com.beliver.studio.model.FlashcardItem
import com.beliver.studio.model.FullStudyState
import com.beliver.studio.model.McqDeck
import com.beliver.studio.model.NoteA4SheetRecord
import com.beliver.studio.model.NoteReviewStage
import com.beliver.studio.model.NoteSnapshot
import com.beliver.studio.model.PaperStyle
import com.beliver.studio.model.PdfHighlightAnnotation
import com.beliver.studio.model.PomodoroSettings
import com.beliver.studio.model.ResourceKind
import com.beliver.studio.model.RevisionConfidence
import com.beliver.studio.model.RevisionHorizonMode
import com.beliver.studio.model.RevisionRuleBundle
import com.beliver.studio.model.StudyLogDay
import com.beliver.studio.model.StudyNote
import com.beliver.studio.model.StudyResource
import com.beliver.studio.model.StudyToolKind
import com.beliver.studio.model.Subject
import com.beliver.studio.model.SubjectColorTheme
import com.beliver.studio.model.SyllabusTopic
import com.beliver.studio.model.ThemeCatalogId
import com.beliver.studio.model.Weightage
import com.beliver.studio.model.WorkspaceSection
import com.beliver.studio.service.AndroidPlatformServices
import com.beliver.studio.service.HapticStyle
import com.beliver.studio.service.NotesTtsController
import com.beliver.studio.service.SecureKeyVault
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.serialization.decodeFromString
import java.util.UUID

data class PomodoroRuntimeState(
    val isRunning: Boolean = false,
    val isBreak: Boolean = false,
    val secondsRemaining: Int = 25 * 60,
    val completedSprintsToday: Int = 0
)

data class StudyUiState(
    val loaded: Boolean = false,
    val activeSection: WorkspaceSection = WorkspaceSection.BRIEF,
    val sectionHistory: List<WorkspaceSection> = emptyList(),
    val study: FullStudyState = SeedData.createSeedDataset(),
    val pomodoro: PomodoroRuntimeState = PomodoroRuntimeState(),
    val chatMessages: List<ChatMessage> = emptyList(),
    val aiBusy: Boolean = false,
    val activeExamPaper: ExamPaperSpec? = null,
    val activeExamEvaluation: ExamEvaluationResult? = null,
    val checkpoints: List<BackupCheckpointEntity> = emptyList(),
    val toastMessage: String? = null
)

class StudyViewModel(application: Application) : AndroidViewModel(application) {

    private val repository = BeliverRepository(application)
    private val keyVault = SecureKeyVault(application)
    val ttsController = NotesTtsController(application)

    private val _uiState = MutableStateFlow(StudyUiState())
    val uiState: StateFlow<StudyUiState> = _uiState.asStateFlow()

    private var timerJob: Job? = null
    private var persistJob: Job? = null

    init {
        viewModelScope.launch {
            val loadedState = repository.loadWorkspace()
            val storedKeys = keyVault.loadKeys()
            val mergedKeys = if (storedKeys.any { it.isNotBlank() }) {
                storedKeys
            } else {
                GeminiEngine.normalizeGeminiKeys(loadedState.preferences.geminiKeys)
            }
            val finalState = loadedState.copy(
                preferences = loadedState.preferences.copy(geminiKeys = mergedKeys)
            )
            val checkpoints = repository.listCheckpoints()
            _uiState.update {
                it.copy(
                    loaded = true,
                    study = finalState,
                    pomodoro = PomodoroRuntimeState(
                        secondsRemaining = finalState.preferences.pomodoro.focusMinutes * 60
                    ),
                    checkpoints = checkpoints
                )
            }
        }
    }

    override fun onCleared() {
        super.onCleared()
        timerJob?.cancel()
        ttsController.shutdown()
    }

    private fun updateStudy(toast: String? = null, transform: (FullStudyState) -> FullStudyState) {
        _uiState.update { cur ->
            val next = transform(cur.study)
            schedulePersist(next)
            cur.copy(study = next, toastMessage = toast ?: cur.toastMessage)
        }
    }

    private fun schedulePersist(state: FullStudyState) {
        persistJob?.cancel()
        persistJob = viewModelScope.launch {
            delay(250)
            repository.saveWorkspace(state)
        }
    }

    fun showToast(message: String) {
        _uiState.update { it.copy(toastMessage = message) }
    }

    fun clearToast() {
        _uiState.update { it.copy(toastMessage = null) }
    }

    private fun haptic(style: HapticStyle) {
        val enabled = _uiState.value.study.preferences.androidPrefs.hapticsEnabled
        AndroidPlatformServices.triggerHaptic(getApplication<Application>(), style, enabled)
    }

    // --- Navigation ---
    fun navigateTo(section: WorkspaceSection) {
        haptic(HapticStyle.SELECTION)
        _uiState.update { cur ->
            if (cur.activeSection == section) cur
            else cur.copy(
                activeSection = section,
                sectionHistory = (cur.sectionHistory + cur.activeSection).takeLast(12)
            )
        }
    }

    fun popSectionHistory(): Boolean {
        val history = _uiState.value.sectionHistory
        if (history.isEmpty()) return false
        val prev = history.last()
        _uiState.update {
            it.copy(activeSection = prev, sectionHistory = history.dropLast(1))
        }
        return true
    }

    // --- Theme, Focus, Preferences ---
    fun setTheme(themeId: ThemeCatalogId) {
        haptic(HapticStyle.SELECTION)
        updateStudy("Theme switched to ${themeId.displayName}") { s ->
            s.copy(preferences = s.preferences.copy(themeId = themeId))
        }
    }

    fun toggleFocusMode() {
        haptic(HapticStyle.LIGHT)
        updateStudy { s ->
            s.copy(preferences = s.preferences.copy(focusMode = !s.preferences.focusMode))
        }
    }

    fun updateScratchpad(text: String) {
        updateStudy { s ->
            s.copy(preferences = s.preferences.copy(scratchpad = text))
        }
    }

    fun sendScratchpadToNote() {
        val pad = _uiState.value.study.preferences.scratchpad.trim()
        if (pad.isBlank()) {
            showToast("Scratchpad is empty")
            return
        }
        addNote(
            title = "Scratchpad Capture · ${SchedulerEngine.formatLocalDateISO()}",
            content = pad,
            subjectId = _uiState.value.study.subjects.firstOrNull()?.id.orEmpty()
        )
        updateStudy("Sent scratchpad to Smart Notes") { s ->
            s.copy(preferences = s.preferences.copy(scratchpad = ""))
        }
    }

    fun updateDailyTimeBudget(budget: DailyTimeBudget) {
        updateStudy { s ->
            s.copy(preferences = s.preferences.copy(dailyTimeBudget = budget))
        }
    }

    fun autoFitDailyTimeBudget() {
        haptic(HapticStyle.SUCCESS)
        updateStudy("Auto-fitted schedule to 24.0h") { s ->
            s.copy(
                preferences = s.preferences.copy(
                    dailyTimeBudget = DashboardEngine.autoFitTimeBudget(s.preferences.dailyTimeBudget)
                )
            )
        }
    }

    fun logStudyPulse(minutesDelta: Int = 30) {
        haptic(HapticStyle.SUCCESS)
        val today = SchedulerEngine.formatLocalDateISO()
        updateStudy("Logged +${minutesDelta}m study pulse") { s ->
            val prev = s.preferences.studyLogDates[today] ?: StudyLogDay(date = today)
            val updated = prev.copy(minutes = prev.minutes + minutesDelta)
            s.copy(
                preferences = s.preferences.copy(
                    studyLogDates = s.preferences.studyLogDates + (today to updated)
                )
            )
        }
    }

    fun updateStudyProfile(studentName: String, targetExam: String, examCutoffDate: String, dailyHours: Double) {
        updateStudy("Study settings updated") { s ->
            s.copy(
                scheduleConfig = s.scheduleConfig.copy(
                    examCutoffDate = examCutoffDate.trim(),
                    dailyStudyHours = dailyHours.coerceIn(1.0, 18.0)
                ),
                preferences = s.preferences.copy(
                    studentName = studentName.trim().ifBlank { "Ranker" },
                    targetExam = targetExam.trim().ifBlank { "Target Exam" },
                    targetEndDate = examCutoffDate.trim()
                )
            )
        }
    }

    fun updateAndroidPrefs(prefs: AndroidNativePrefs) {
        updateStudy { s ->
            s.copy(preferences = s.preferences.copy(androidPrefs = prefs))
        }
    }

    // --- Pomodoro Timer ---
    fun togglePomodoro() {
        haptic(HapticStyle.MEDIUM)
        val cur = _uiState.value.pomodoro
        if (cur.isRunning) {
            timerJob?.cancel()
            _uiState.update { it.copy(pomodoro = it.pomodoro.copy(isRunning = false)) }
        } else {
            _uiState.update { it.copy(pomodoro = it.pomodoro.copy(isRunning = true)) }
            startTimerLoop()
        }
    }

    fun resetPomodoro(isBreak: Boolean = false) {
        haptic(HapticStyle.LIGHT)
        timerJob?.cancel()
        val settings = _uiState.value.study.preferences.pomodoro
        val mins = if (isBreak) settings.shortBreakMinutes else settings.focusMinutes
        _uiState.update {
            it.copy(
                pomodoro = it.pomodoro.copy(
                    isRunning = false,
                    isBreak = isBreak,
                    secondsRemaining = mins * 60
                )
            )
        }
    }

    fun updatePomodoroSettings(settings: PomodoroSettings) {
        timerJob?.cancel()
        updateStudy("Pomodoro timer updated") { s ->
            s.copy(preferences = s.preferences.copy(pomodoro = settings))
        }
        _uiState.update {
            it.copy(
                pomodoro = it.pomodoro.copy(
                    isRunning = false,
                    isBreak = false,
                    secondsRemaining = settings.focusMinutes * 60
                )
            )
        }
    }

    private fun startTimerLoop() {
        timerJob?.cancel()
        timerJob = viewModelScope.launch {
            while (true) {
                delay(1000)
                val state = _uiState.value.pomodoro
                if (!state.isRunning) break
                if (state.secondsRemaining > 1) {
                    _uiState.update {
                        it.copy(pomodoro = it.pomodoro.copy(secondsRemaining = state.secondsRemaining - 1))
                    }
                } else {
                    val prefs = _uiState.value.study.preferences
                    val finishedFocus = !state.isBreak
                    if (finishedFocus) {
                        logStudyPulse(prefs.pomodoro.focusMinutes)
                    }
                    AndroidPlatformServices.notifySprintFinished(
                        context = getApplication<Application>(),
                        title = if (finishedFocus) "Focus Sprint Complete" else "Break Complete",
                        body = if (finishedFocus) {
                            "Logged ${prefs.pomodoro.focusMinutes}m to your streak. Take a ${prefs.pomodoro.shortBreakMinutes}m break!"
                        } else {
                            "Ready for your next deep-focus sprint."
                        },
                        enabled = prefs.androidPrefs.sprintNotificationsEnabled
                    )
                    haptic(HapticStyle.SUCCESS)
                    val nextBreak = !state.isBreak
                    val nextMins = if (nextBreak) prefs.pomodoro.shortBreakMinutes else prefs.pomodoro.focusMinutes
                    _uiState.update {
                        it.copy(
                            pomodoro = it.pomodoro.copy(
                                isRunning = prefs.pomodoro.autoStartBreak,
                                isBreak = nextBreak,
                                secondsRemaining = nextMins * 60,
                                completedSprintsToday = it.pomodoro.completedSprintsToday + if (finishedFocus) 1 else 0
                            )
                        )
                    }
                    if (!prefs.pomodoro.autoStartBreak) break
                }
            }
        }
    }

    // --- Syllabus & Spaced Repetition ---
    fun addSubject(name: String, code: String, examDate: String, color: SubjectColorTheme) {
        if (name.isBlank()) return
        haptic(HapticStyle.SUCCESS)
        val subject = Subject(
            id = "sub-${UUID.randomUUID().toString().take(8)}",
            name = name.trim(),
            code = code.trim().ifBlank { name.trim().take(6).uppercase() },
            examDate = examDate.trim(),
            colorTheme = color
        )
        updateStudy("Added subject ${subject.name}") { s ->
            s.copy(subjects = s.subjects + subject)
        }
    }

    fun deleteSubject(subjectId: String) {
        updateStudy("Removed subject") { s ->
            s.copy(
                subjects = s.subjects.filterNot { it.id == subjectId },
                topics = s.topics.filterNot { it.subjectId == subjectId }
            )
        }
    }

    fun addTopic(
        subjectId: String,
        unit: String,
        chapter: String,
        hours: Double,
        weightage: Weightage,
        difficulty: Difficulty,
        assignedDate: String,
        bundleId: String? = null
    ) {
        if (chapter.isBlank() || subjectId.isBlank()) return
        haptic(HapticStyle.SUCCESS)
        val topic = SyllabusTopic(
            id = "top-${UUID.randomUUID().toString().take(8)}",
            subjectId = subjectId,
            unit = unit.trim().ifBlank { "Core Unit" },
            chapter = chapter.trim(),
            hours = hours.coerceIn(0.5, 40.0),
            weightage = weightage,
            difficulty = difficulty,
            assignedDate = assignedDate.trim(),
            revisionBundleId = bundleId?.takeIf { it.isNotBlank() }
        )
        updateStudy("Added topic ${topic.chapter}") { s ->
            s.copy(topics = s.topics + topic)
        }
    }

    fun deleteTopic(topicId: String) {
        updateStudy("Deleted topic") { s ->
            s.copy(topics = s.topics.filterNot { it.id == topicId })
        }
    }

    fun toggleTopicCompletion(topicId: String) {
        haptic(HapticStyle.MEDIUM)
        val today = SchedulerEngine.formatLocalDateISO()
        updateStudy { s ->
            val updatedTopics = s.topics.map { topic ->
                if (topic.id != topicId) topic
                else if (topic.completed) {
                    topic.copy(completed = false, completionDate = "", revisionDates = emptyList())
                } else {
                    SchedulerEngine.completeTopicStudy(topic, s.topics, s.subjects, s.scheduleConfig, today)
                }
            }
            val prevLog = s.preferences.studyLogDates[today] ?: StudyLogDay(date = today)
            s.copy(
                topics = updatedTopics,
                preferences = s.preferences.copy(
                    studyLogDates = s.preferences.studyLogDates + (today to prevLog.copy(topicsCompleted = prevLog.topicsCompleted + 1))
                )
            )
        }
    }

    fun logRevisionConfidence(topicId: String, confidence: RevisionConfidence, note: String? = null) {
        haptic(HapticStyle.SUCCESS)
        val today = SchedulerEngine.formatLocalDateISO()
        updateStudy("Logged ${confidence.label} revision") { s ->
            val updatedTopics = s.topics.map { topic ->
                if (topic.id != topicId) topic
                else SchedulerEngine.logTopicRevisionWithConfidence(
                    topic = topic,
                    confidence = confidence,
                    allTopics = s.topics,
                    subjects = s.subjects,
                    config = s.scheduleConfig,
                    todayIso = today,
                    note = note
                )
            }
            val prevLog = s.preferences.studyLogDates[today] ?: StudyLogDay(date = today)
            s.copy(
                topics = updatedTopics,
                preferences = s.preferences.copy(
                    studyLogDates = s.preferences.studyLogDates + (today to prevLog.copy(
                        revisionsCompleted = prevLog.revisionsCompleted + 1,
                        minutes = prevLog.minutes + 25
                    ))
                )
            )
        }
    }

    fun snoozeTopicRevision(topicId: String, days: Int) {
        haptic(HapticStyle.LIGHT)
        updateStudy("Snoozed revision by +${days}d") { s ->
            s.copy(
                topics = s.topics.map { t ->
                    if (t.id == topicId) SchedulerEngine.snoozeTopicNextRevision(t, days) else t
                }
            )
        }
    }

    fun rebalanceOverdueRevisions() {
        haptic(HapticStyle.SUCCESS)
        updateStudy("Rebalanced overdue revisions within daily cap") { s ->
            s.copy(
                topics = SchedulerEngine.rebalanceOverdueTopics(s.topics, s.subjects, s.scheduleConfig)
            )
        }
    }

    fun moveTopic(subjectId: String, topicId: String, direction: Int) {
        haptic(HapticStyle.SELECTION)
        updateStudy { s ->
            s.copy(topics = SchedulerEngine.reorderTopicsWithinSubject(s.topics, subjectId, topicId, direction))
        }
    }

    fun updateScheduleRules(
        defaultIntervals: List<Int>,
        maxPerDay: Int,
        horizonMode: RevisionHorizonMode,
        tailIntervalDays: Int
    ) {
        updateStudy("Updated spaced repetition rules") { s ->
            s.copy(
                scheduleConfig = s.scheduleConfig.copy(
                    defaultIntervals = SchedulerEngine.normalizeIntervalList(defaultIntervals),
                    maxRevisionsPerDay = maxPerDay.coerceIn(1, 20),
                    defaultHorizonMode = horizonMode,
                    defaultTailIntervalDays = tailIntervalDays.coerceIn(1, 60)
                )
            )
        }
    }

    fun addRevisionBundle(name: String, intervals: List<Int>, horizonMode: RevisionHorizonMode) {
        if (name.isBlank()) return
        val bundle = RevisionRuleBundle(
            id = "bundle-${UUID.randomUUID().toString().take(8)}",
            name = name.trim(),
            intervals = SchedulerEngine.normalizeIntervalList(intervals),
            horizonMode = horizonMode
        )
        updateStudy("Created revision bundle ${bundle.name}") { s ->
            s.copy(scheduleConfig = s.scheduleConfig.copy(bundles = s.scheduleConfig.bundles + bundle))
        }
    }

    // --- Resources ---
    fun addResource(
        title: String,
        kind: ResourceKind,
        subjectId: String,
        url: String = "",
        localUri: String = "",
        tags: List<String> = emptyList()
    ) {
        if (title.isBlank()) return
        haptic(HapticStyle.SUCCESS)
        val res = StudyResource(
            id = "res-${UUID.randomUUID().toString().take(8)}",
            title = title.trim(),
            kind = kind,
            subjectId = subjectId,
            url = url.trim(),
            localUri = localUri.trim(),
            tags = tags
        )
        updateStudy("Added resource ${res.title}") { s ->
            s.copy(resources = listOf(res) + s.resources)
        }
    }

    fun toggleResourcePin(resourceId: String) {
        updateStudy { s ->
            s.copy(resources = s.resources.map { if (it.id == resourceId) it.copy(pinned = !it.pinned) else it })
        }
    }

    fun deleteResource(resourceId: String) {
        updateStudy("Deleted resource") { s ->
            s.copy(resources = s.resources.filterNot { it.id == resourceId })
        }
    }

    fun addResourceAnnotation(resourceId: String, text: String, note: String) {
        if (text.isBlank()) return
        val ann = PdfHighlightAnnotation(
            id = "ann-${UUID.randomUUID().toString().take(8)}",
            text = text.trim(),
            note = note.trim()
        )
        updateStudy("Saved highlight annotation") { s ->
            s.copy(
                resources = s.resources.map { r ->
                    if (r.id == resourceId) r.copy(annotations = listOf(ann) + r.annotations) else r
                }
            )
        }
    }

    // --- Smart Notes & A4 Drafting Studio ---
    fun addNote(title: String, content: String = "", subjectId: String = "", paperStyle: PaperStyle = PaperStyle.LINES): String {
        val id = "note-${UUID.randomUUID().toString().take(8)}"
        val note = StudyNote(
            id = id,
            title = title.trim().ifBlank { "Untitled Study Note" },
            plainText = content,
            subjectId = subjectId,
            paperStyle = paperStyle,
            updatedAt = System.currentTimeMillis()
        )
        updateStudy("Created note ${note.title}") { s ->
            s.copy(notes = listOf(note) + s.notes)
        }
        return id
    }

    fun updateNote(
        noteId: String,
        title: String? = null,
        plainText: String? = null,
        subjectId: String? = null,
        paperStyle: PaperStyle? = null,
        reviewStage: NoteReviewStage? = null,
        pinned: Boolean? = null,
        starred: Boolean? = null,
        archived: Boolean? = null,
        trashed: Boolean? = null
    ) {
        updateStudy { s ->
            s.copy(
                notes = s.notes.map { n ->
                    if (n.id != noteId) n
                    else n.copy(
                        title = title ?: n.title,
                        plainText = plainText ?: n.plainText,
                        subjectId = subjectId ?: n.subjectId,
                        paperStyle = paperStyle ?: n.paperStyle,
                        reviewStage = reviewStage ?: n.reviewStage,
                        pinned = pinned ?: n.pinned,
                        starred = starred ?: n.starred,
                        archived = archived ?: n.archived,
                        trashed = trashed ?: n.trashed,
                        updatedAt = System.currentTimeMillis()
                    )
                }
            )
        }
    }

    fun saveNoteSnapshot(noteId: String) {
        haptic(HapticStyle.LIGHT)
        updateStudy("Saved note version snapshot") { s ->
            s.copy(
                notes = s.notes.map { n ->
                    if (n.id != noteId) n
                    else {
                        val snap = NoteSnapshot(
                            id = "snap-${System.currentTimeMillis()}",
                            savedAt = System.currentTimeMillis(),
                            title = n.title,
                            contentText = n.plainText
                        )
                        n.copy(snapshots = (listOf(snap) + n.snapshots).take(10))
                    }
                }
            )
        }
    }

    fun getOrCreateA4Sheet(noteId: String, title: String = "A4 Sheet"): NoteA4SheetRecord {
        val existing = _uiState.value.study.a4Sheets.firstOrNull { it.noteId == noteId }
        if (existing != null) return existing
        val created = NoteA4SheetRecord(noteId = noteId, title = title)
        updateStudy { s -> s.copy(a4Sheets = s.a4Sheets + created) }
        return created
    }

    fun addA4Stroke(noteId: String, pageIndex: Int, stroke: A4Stroke) {
        updateStudy { s ->
            val exists = s.a4Sheets.any { it.noteId == noteId }
            val list = if (exists) s.a4Sheets else s.a4Sheets + NoteA4SheetRecord(noteId = noteId)
            s.copy(
                a4Sheets = list.map { sheet ->
                    if (sheet.noteId != noteId) sheet
                    else {
                        val pages = sheet.pages.mapIndexed { idx, p ->
                            if (idx == pageIndex) p.copy(strokes = p.strokes + stroke) else p
                        }
                        sheet.copy(pages = pages, updatedAt = System.currentTimeMillis())
                    }
                }
            )
        }
    }

    fun undoA4Stroke(noteId: String, pageIndex: Int) {
        haptic(HapticStyle.LIGHT)
        updateStudy { s ->
            s.copy(
                a4Sheets = s.a4Sheets.map { sheet ->
                    if (sheet.noteId != noteId) sheet
                    else sheet.copy(
                        pages = sheet.pages.mapIndexed { idx, p ->
                            if (idx == pageIndex && p.strokes.isNotEmpty()) p.copy(strokes = p.strokes.dropLast(1)) else p
                        },
                        updatedAt = System.currentTimeMillis()
                    )
                }
            )
        }
    }

    fun clearA4Page(noteId: String, pageIndex: Int) {
        updateStudy("Cleared A4 page") { s ->
            s.copy(
                a4Sheets = s.a4Sheets.map { sheet ->
                    if (sheet.noteId != noteId) sheet
                    else sheet.copy(
                        pages = sheet.pages.mapIndexed { idx, p ->
                            if (idx == pageIndex) p.copy(strokes = emptyList(), textItems = emptyList()) else p
                        },
                        updatedAt = System.currentTimeMillis()
                    )
                }
            )
        }
    }

    fun updateA4PageStyle(noteId: String, pageIndex: Int, template: A4PaperTemplate? = null, tint: A4PaperTint? = null) {
        updateStudy { s ->
            s.copy(
                a4Sheets = s.a4Sheets.map { sheet ->
                    if (sheet.noteId != noteId) sheet
                    else sheet.copy(
                        pages = sheet.pages.mapIndexed { idx, p ->
                            if (idx == pageIndex) p.copy(template = template ?: p.template, tint = tint ?: p.tint) else p
                        },
                        updatedAt = System.currentTimeMillis()
                    )
                }
            )
        }
    }

    fun addA4Page(noteId: String) {
        haptic(HapticStyle.SELECTION)
        updateStudy("Added new A4 page") { s ->
            s.copy(
                a4Sheets = s.a4Sheets.map { sheet ->
                    if (sheet.noteId != noteId) sheet
                    else {
                        val last = sheet.pages.lastOrNull()
                        val newPage = A4Page(
                            id = "page-${UUID.randomUUID().toString().take(6)}",
                            template = last?.template ?: A4PaperTemplate.RULED,
                            tint = last?.tint ?: A4PaperTint.WHITE
                        )
                        sheet.copy(
                            pages = sheet.pages + newPage,
                            activePageIndex = sheet.pages.size,
                            updatedAt = System.currentTimeMillis()
                        )
                    }
                }
            )
        }
    }

    // --- Flashcards & MCQs ---
    fun addFlashcardDeck(title: String, subjectId: String, cards: List<FlashcardItem> = emptyList()) {
        val deck = FlashcardDeck(
            id = "fc-deck-${UUID.randomUUID().toString().take(8)}",
            title = title.trim().ifBlank { "Active Recall Deck" },
            subjectId = subjectId,
            cards = cards
        )
        updateStudy("Created deck ${deck.title}") { s ->
            s.copy(flashcards = listOf(deck) + s.flashcards)
        }
    }

    fun addFlashcardToDeck(deckId: String, question: String, answer: String, tag: String = "") {
        if (question.isBlank() || answer.isBlank()) return
        val card = FlashcardItem(
            id = "fc-${UUID.randomUUID().toString().take(8)}",
            question = question.trim(),
            answer = answer.trim(),
            keyConceptTag = tag.trim().takeIf { it.isNotBlank() },
            nextDueDate = SchedulerEngine.formatLocalDateISO()
        )
        updateStudy("Added flashcard") { s ->
            s.copy(
                flashcards = s.flashcards.map { d ->
                    if (d.id == deckId) d.copy(cards = d.cards + card, updatedAt = System.currentTimeMillis()) else d
                }
            )
        }
    }

    fun rateFlashcard(deckId: String, cardId: String, quality: Int) {
        haptic(HapticStyle.LIGHT)
        updateStudy { s ->
            s.copy(
                flashcards = s.flashcards.map { deck ->
                    if (deck.id != deckId) deck
                    else deck.copy(
                        cards = deck.cards.map { c ->
                            if (c.id == cardId) SchedulerEngine.computeNextFlashcardReview(c, quality) else c
                        },
                        updatedAt = System.currentTimeMillis()
                    )
                }
            )
        }
    }

    fun selectMcqAnswer(deckId: String, questionId: String, option: String) {
        haptic(HapticStyle.SELECTION)
        updateStudy { s ->
            s.copy(
                mcqs = s.mcqs.map { deck ->
                    if (deck.id != deckId) deck
                    else deck.copy(
                        questions = deck.questions.map { q ->
                            if (q.id == questionId) q.copy(selectedOption = option) else q
                        },
                        updatedAt = System.currentTimeMillis()
                    )
                }
            )
        }
    }

    fun toggleMcqBookmark(deckId: String, questionId: String) {
        updateStudy { s ->
            s.copy(
                mcqs = s.mcqs.map { deck ->
                    if (deck.id != deckId) deck
                    else deck.copy(
                        questions = deck.questions.map { q ->
                            if (q.id == questionId) q.copy(bookmarked = !q.bookmarked) else q
                        }
                    )
                }
            )
        }
    }

    fun resetMcqDeck(deckId: String) {
        updateStudy("Reset MCQ attempt") { s ->
            s.copy(
                mcqs = s.mcqs.map { d ->
                    if (d.id == deckId) d.copy(questions = d.questions.map { it.copy(selectedOption = null) }) else d
                }
            )
        }
    }

    // --- Canvas Workspace & Quests ---
    fun openCanvasTab(title: String, kind: CanvasTabKind, entityId: String, url: String = "", subjectId: String = "") {
        haptic(HapticStyle.SELECTION)
        updateStudy { s ->
            val ws = s.canvasWorkspace
            val existing = ws.tabs.firstOrNull { it.kind == kind && it.entityId == entityId && entityId.isNotBlank() }
            if (existing != null) {
                s.copy(canvasWorkspace = ws.copy(activeTabId = existing.id))
            } else {
                val tab = CanvasTab(
                    id = "tab-${UUID.randomUUID().toString().take(8)}",
                    title = title,
                    kind = kind,
                    entityId = entityId,
                    url = url,
                    subjectId = subjectId
                )
                s.copy(canvasWorkspace = ws.copy(tabs = ws.tabs + tab, activeTabId = tab.id))
            }
        }
        navigateTo(WorkspaceSection.CANVAS)
    }

    fun setActiveCanvasTab(tabId: String) {
        updateStudy { s ->
            s.copy(canvasWorkspace = s.canvasWorkspace.copy(activeTabId = tabId))
        }
    }

    fun setSecondaryCanvasTab(tabId: String) {
        updateStudy { s ->
            s.copy(canvasWorkspace = s.canvasWorkspace.copy(secondaryTabId = tabId, splitMode = true))
        }
    }

    fun toggleCanvasSplitMode() {
        haptic(HapticStyle.LIGHT)
        updateStudy { s ->
            val ws = s.canvasWorkspace
            val nextSplit = !ws.splitMode
            val sec = ws.secondaryTabId.ifBlank {
                ws.tabs.firstOrNull { it.id != ws.activeTabId }?.id.orEmpty()
            }
            s.copy(canvasWorkspace = ws.copy(splitMode = nextSplit, secondaryTabId = sec))
        }
    }

    fun closeCanvasTab(tabId: String) {
        updateStudy { s ->
            val ws = s.canvasWorkspace
            val remaining = ws.tabs.filterNot { it.id == tabId }
            val nextActive = if (ws.activeTabId == tabId) remaining.firstOrNull()?.id.orEmpty() else ws.activeTabId
            val nextSec = if (ws.secondaryTabId == tabId) remaining.firstOrNull { it.id != nextActive }?.id.orEmpty() else ws.secondaryTabId
            s.copy(canvasWorkspace = ws.copy(tabs = remaining, activeTabId = nextActive, secondaryTabId = nextSec))
        }
    }

    fun toggleQuestStep(questId: String, stepId: String) {
        haptic(HapticStyle.SUCCESS)
        updateStudy { s ->
            val ws = s.canvasWorkspace
            val quests = ws.quests.map { q ->
                if (q.id != questId) q
                else q.copy(steps = q.steps.map { st -> if (st.id == stepId) st.copy(completed = !st.completed) else st })
            }
            s.copy(canvasWorkspace = ws.copy(quests = quests))
        }
    }

    fun addQuest(title: String, subjectId: String, stepTitles: List<String>) {
        if (title.isBlank()) return
        val quest = CanvasStudyQuest(
            id = "quest-${UUID.randomUUID().toString().take(8)}",
            title = title.trim(),
            subjectId = subjectId,
            steps = stepTitles.filter { it.isNotBlank() }.mapIndexed { idx, t ->
                CanvasQuestStep(
                    id = "qs-${UUID.randomUUID().toString().take(6)}-$idx",
                    title = t.trim(),
                    targetKind = CanvasTabKind.NOTE
                )
            }
        )
        updateStudy("Created Study Quest") { s ->
            s.copy(canvasWorkspace = s.canvasWorkspace.copy(quests = listOf(quest) + s.canvasWorkspace.quests, activeQuestId = quest.id))
        }
    }

    fun addSpatialSticky(title: String, body: String, colorHex: Long) {
        if (title.isBlank() && body.isBlank()) return
        val sticky = CanvasSpatialSticky(
            id = "sticky-${UUID.randomUUID().toString().take(8)}",
            title = title.trim().ifBlank { "Concept Note" },
            body = body.trim(),
            colorHex = colorHex
        )
        updateStudy("Pinned sticky to Spatial Board") { s ->
            s.copy(canvasWorkspace = s.canvasWorkspace.copy(stickies = listOf(sticky) + s.canvasWorkspace.stickies))
        }
    }

    fun deleteSpatialSticky(id: String) {
        updateStudy { s ->
            s.copy(canvasWorkspace = s.canvasWorkspace.copy(stickies = s.canvasWorkspace.stickies.filterNot { it.id == id }))
        }
    }

    // --- Gemini AI Vault & Workflows ---
    fun saveGeminiConfig(keys: List<String>, activeIndex: Int, modelId: String, thinkingLevel: String) {
        val normalized = GeminiEngine.normalizeGeminiKeys(keys)
        keyVault.saveKeys(normalized)
        updateStudy("Saved Gemini 5-Slot Vault") { s ->
            s.copy(
                preferences = s.preferences.copy(
                    geminiKeys = normalized,
                    activeGeminiKeyIndex = GeminiEngine.clampGeminiKeyIndex(activeIndex),
                    geminiModel = modelId,
                    geminiThinkingLevel = thinkingLevel
                )
            )
        }
    }

    fun sendContextualAiChat(prompt: String) {
        if (prompt.isBlank() || _uiState.value.aiBusy) return
        val userMsg = ChatMessage(id = "u-${System.currentTimeMillis()}", role = "user", content = prompt.trim())
        _uiState.update { it.copy(chatMessages = it.chatMessages + userMsg, aiBusy = true) }

        viewModelScope.launch {
            val prefs = _uiState.value.study.preferences
            val telemetry = DashboardEngine.computeSyllabusTelemetry(_uiState.value.study.topics)
            val contextSummary = "Target Exam: ${prefs.targetExam}. Section: ${_uiState.value.activeSection.label}. Syllabus: ${telemetry.completedTopics}/${telemetry.totalTopics} (${telemetry.completionPercent}%), Overdue revisions: ${telemetry.overdueCount}, Due today: ${telemetry.dueTodayCount}."
            val result = runCatching {
                GeminiEngine.chat(
                    keys = prefs.geminiKeys,
                    activeKeyIndex = prefs.activeGeminiKeyIndex,
                    modelId = prefs.geminiModel,
                    thinkingLevel = prefs.geminiThinkingLevel,
                    contextSummary = contextSummary,
                    history = _uiState.value.chatMessages,
                    userMessage = prompt.trim()
                )
            }
            result.onSuccess { res ->
                val assistantMsg = ChatMessage(
                    id = "a-${System.currentTimeMillis()}",
                    role = "assistant",
                    content = res.text
                )
                _uiState.update {
                    it.copy(
                        chatMessages = it.chatMessages + assistantMsg,
                        aiBusy = false,
                        toastMessage = "Answered via ${res.modelUsed}"
                    )
                }
            }.onFailure { err ->
                val errorMsg = ChatMessage(
                    id = "e-${System.currentTimeMillis()}",
                    role = "assistant",
                    content = "AI request paused: ${err.message ?: "Configure a Gemini API key in the 5-Slot Vault."}"
                )
                _uiState.update { it.copy(chatMessages = it.chatMessages + errorMsg, aiBusy = false) }
            }
        }
    }

    fun generateAiMasterNote(topicTitle: String, subjectId: String, sourceContext: String) {
        if (topicTitle.isBlank() || _uiState.value.aiBusy) return
        _uiState.update { it.copy(aiBusy = true) }
        viewModelScope.launch {
            val prefs = _uiState.value.study.preferences
            val subjectName = _uiState.value.study.subjects.firstOrNull { it.id == subjectId }?.name ?: prefs.targetExam
            runCatching {
                GeminiEngine.generateMasterNote(
                    keys = prefs.geminiKeys,
                    activeKeyIndex = prefs.activeGeminiKeyIndex,
                    modelId = prefs.geminiModel,
                    thinkingLevel = prefs.geminiThinkingLevel,
                    topicTitle = topicTitle,
                    subjectName = subjectName,
                    sourceContext = sourceContext
                )
            }.onSuccess { res ->
                addNote(title = "$topicTitle — AI Master Notes", content = res.text, subjectId = subjectId, paperStyle = PaperStyle.CORNELL)
                _uiState.update { it.copy(aiBusy = false, toastMessage = "Generated Master Note via ${res.modelUsed}") }
            }.onFailure { err ->
                _uiState.update { it.copy(aiBusy = false, toastMessage = err.message ?: "AI generation failed") }
            }
        }
    }

    fun generateAiFlashcards(topicTitle: String, subjectId: String, sourceText: String, count: Int = 8) {
        if (topicTitle.isBlank() || _uiState.value.aiBusy) return
        _uiState.update { it.copy(aiBusy = true) }
        viewModelScope.launch {
            val prefs = _uiState.value.study.preferences
            runCatching {
                GeminiEngine.generateFlashcards(
                    keys = prefs.geminiKeys,
                    activeKeyIndex = prefs.activeGeminiKeyIndex,
                    modelId = prefs.geminiModel,
                    thinkingLevel = prefs.geminiThinkingLevel,
                    persona = prefs.flashcardPersona,
                    topicTitle = topicTitle,
                    sourceText = sourceText,
                    count = count
                )
            }.onSuccess { (cards, res) ->
                addFlashcardDeck(title = "$topicTitle (AI Deck)", subjectId = subjectId, cards = cards)
                _uiState.update { it.copy(aiBusy = false, toastMessage = "Generated ${cards.size} flashcards via ${res.modelUsed}") }
            }.onFailure { err ->
                _uiState.update { it.copy(aiBusy = false, toastMessage = err.message ?: "Flashcard generation failed") }
            }
        }
    }

    fun generateAiMcqs(topicTitle: String, subjectId: String, sourceText: String, count: Int = 5) {
        if (topicTitle.isBlank() || _uiState.value.aiBusy) return
        _uiState.update { it.copy(aiBusy = true) }
        viewModelScope.launch {
            val prefs = _uiState.value.study.preferences
            runCatching {
                GeminiEngine.generateMcqs(
                    keys = prefs.geminiKeys,
                    activeKeyIndex = prefs.activeGeminiKeyIndex,
                    modelId = prefs.geminiModel,
                    thinkingLevel = prefs.geminiThinkingLevel,
                    persona = prefs.mcqPersona,
                    topicTitle = topicTitle,
                    sourceText = sourceText,
                    count = count
                )
            }.onSuccess { (questions, res) ->
                val deck = McqDeck(
                    id = "mcq-deck-${UUID.randomUUID().toString().take(8)}",
                    title = "$topicTitle (AI Caselets)",
                    subjectId = subjectId,
                    questions = questions
                )
                updateStudy("Generated ${questions.size} caselets via ${res.modelUsed}") { s ->
                    s.copy(mcqs = listOf(deck) + s.mcqs)
                }
                _uiState.update { it.copy(aiBusy = false) }
            }.onFailure { err ->
                _uiState.update { it.copy(aiBusy = false, toastMessage = err.message ?: "MCQ generation failed") }
            }
        }
    }

    fun generateAiStudyTool(toolKind: StudyToolKind, topicTitle: String, subjectId: String, sourceText: String) {
        if (topicTitle.isBlank() || _uiState.value.aiBusy) return
        _uiState.update { it.copy(aiBusy = true) }
        viewModelScope.launch {
            val prefs = _uiState.value.study.preferences
            runCatching {
                GeminiEngine.generateStudyTool(
                    keys = prefs.geminiKeys,
                    activeKeyIndex = prefs.activeGeminiKeyIndex,
                    modelId = prefs.geminiModel,
                    thinkingLevel = prefs.geminiThinkingLevel,
                    toolKind = toolKind,
                    topicTitle = topicTitle,
                    sourceText = sourceText
                )
            }.onSuccess { (payload, res) ->
                val artifact = StudyResource(
                    id = "tool-${UUID.randomUUID().toString().take(8)}",
                    title = "$topicTitle · ${toolKind.label}",
                    kind = ResourceKind.STUDY_TOOL,
                    subjectId = subjectId,
                    tags = listOf("AI Studio", toolKind.label),
                    studyToolPayload = payload
                )
                updateStudy("Created ${toolKind.label} via ${res.modelUsed}") { s ->
                    s.copy(resources = listOf(artifact) + s.resources)
                }
                _uiState.update { it.copy(aiBusy = false) }
            }.onFailure { err ->
                _uiState.update { it.copy(aiBusy = false, toastMessage = err.message ?: "Study tool generation failed") }
            }
        }
    }

    fun synthesizeMockExam(subjectId: String, marks: Int = 40, durationMins: Int = 60) {
        if (_uiState.value.aiBusy) return
        _uiState.update { it.copy(aiBusy = true, activeExamEvaluation = null) }
        viewModelScope.launch {
            val s = _uiState.value.study
            val subject = s.subjects.firstOrNull { it.id == subjectId } ?: s.subjects.firstOrNull()
            val subjectName = subject?.name ?: s.preferences.targetExam
            val topicsSummary = s.topics.filter { subject == null || it.subjectId == subject.id }
                .joinToString(", ") { it.chapter }.ifBlank { subjectName }
            runCatching {
                GeminiEngine.synthesizeExamPaper(
                    keys = s.preferences.geminiKeys,
                    activeKeyIndex = s.preferences.activeGeminiKeyIndex,
                    modelId = s.preferences.geminiModel,
                    thinkingLevel = s.preferences.geminiThinkingLevel,
                    subjectName = subjectName,
                    topicsSummary = topicsSummary,
                    totalMarks = marks,
                    durationMinutes = durationMins
                )
            }.onSuccess { (paper, res) ->
                _uiState.update {
                    it.copy(
                        activeExamPaper = paper,
                        aiBusy = false,
                        toastMessage = "Exam paper ready via ${res.modelUsed}"
                    )
                }
            }.onFailure { err ->
                _uiState.update { it.copy(aiBusy = false, toastMessage = err.message ?: "Paper synthesis failed") }
            }
        }
    }

    fun evaluateMockExam(answersByQuestionId: Map<String, String>) {
        val paper = _uiState.value.activeExamPaper ?: return
        if (_uiState.value.aiBusy) return
        _uiState.update { it.copy(aiBusy = true) }
        viewModelScope.launch {
            val prefs = _uiState.value.study.preferences
            runCatching {
                GeminiEngine.evaluateExamAnswers(
                    keys = prefs.geminiKeys,
                    activeKeyIndex = prefs.activeGeminiKeyIndex,
                    modelId = prefs.geminiModel,
                    thinkingLevel = prefs.geminiThinkingLevel,
                    paper = paper,
                    answersByQuestionId = answersByQuestionId
                )
            }.onSuccess { (eval, res) ->
                _uiState.update {
                    it.copy(
                        activeExamEvaluation = eval,
                        aiBusy = false,
                        toastMessage = "Evaluated (${eval.percentage}%) via ${res.modelUsed}"
                    )
                }
            }.onFailure { err ->
                _uiState.update { it.copy(aiBusy = false, toastMessage = err.message ?: "Evaluation failed") }
            }
        }
    }

    // --- Backup & Restore Vault ---
    fun exportBackupAndShare(passphrase: String = "") {
        val state = _uiState.value.study
        val today = SchedulerEngine.formatLocalDateISO()
        val result = runCatching {
            if (passphrase.trim().length >= 4) {
                val env = BackupEngine.encryptArchiveV2(state, passphrase.trim())
                val json = BackupEngine.json.encodeToString(
                    com.beliver.studio.model.BeliverEncryptedArchiveV2.serializer(),
                    env
                )
                AndroidPlatformServices.shareJsonFile(getApplication<Application>(), "beliver-vault-encrypted-$today.json", json)
            } else {
                val json = BackupEngine.serializeArchiveV2(state)
                AndroidPlatformServices.shareJsonFile(getApplication<Application>(), "beliver-backup-v2-$today.json", json)
            }
        }
        if (result.getOrDefault(false)) {
            showToast("Backup ready to save or share")
        } else {
            showToast("Could not export backup archive")
        }
    }

    fun createManualCheckpoint(label: String = "Manual Snapshot") {
        viewModelScope.launch {
            repository.createCheckpoint(label, "manual", _uiState.value.study)
            val list = repository.listCheckpoints()
            _uiState.update { it.copy(checkpoints = list, toastMessage = "Saved local checkpoint") }
        }
    }

    fun restoreFromCheckpoint(checkpoint: BackupCheckpointEntity) {
        viewModelScope.launch {
            runCatching {
                BackupEngine.json.decodeFromString<FullStudyState>(checkpoint.stateJson)
            }.onSuccess { restored ->
                repository.createCheckpoint("Pre-Restore Safety Net", "pre-restore", _uiState.value.study)
                repository.saveWorkspace(restored)
                val list = repository.listCheckpoints()
                _uiState.update {
                    it.copy(
                        study = restored,
                        checkpoints = list,
                        toastMessage = "Restored checkpoint: ${checkpoint.label}"
                    )
                }
            }.onFailure {
                showToast("Could not restore checkpoint")
            }
        }
    }

    fun importBackupJson(rawJson: String, passphrase: String, mode: BackupRestoreMode, modules: BackupModuleSelection) {
        viewModelScope.launch {
            runCatching {
                val inspected = BackupEngine.inspectBackupPayload(rawJson)
                val resolved = if (inspected.encrypted && inspected.encryptedEnvelope != null) {
                    BackupEngine.decryptArchiveV2(inspected.encryptedEnvelope, passphrase)
                } else {
                    inspected
                }
                val incoming = resolved.state ?: error("Archive did not contain restorable study data.")
                repository.createCheckpoint("Pre-Import Safety Net", "pre-restore", _uiState.value.study)
                val merged = BackupEngine.mergeStudyStates(_uiState.value.study, incoming, mode, modules)
                repository.saveWorkspace(merged)
                val list = repository.listCheckpoints()
                _uiState.update {
                    it.copy(
                        study = merged,
                        checkpoints = list,
                        toastMessage = "Restored ${resolved.formatLabel} (${mode.name.lowercase()})"
                    )
                }
            }.onFailure { err ->
                showToast(err.message ?: "Import failed")
            }
        }
    }
}
