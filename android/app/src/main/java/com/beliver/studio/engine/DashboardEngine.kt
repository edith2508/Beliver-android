package com.beliver.studio.engine

import com.beliver.studio.model.DailyTimeBudget
import com.beliver.studio.model.FlashcardDeck
import com.beliver.studio.model.RevisionScheduleConfig
import com.beliver.studio.model.StudyLogDay
import com.beliver.studio.model.SyllabusTopic
import com.beliver.studio.model.Weightage
import kotlin.math.max
import kotlin.math.roundToInt

data class SyllabusTelemetry(
    val totalTopics: Int,
    val completedTopics: Int,
    val completionPercent: Int,
    val totalHours: Double,
    val completedHours: Double,
    val remainingHours: Double,
    val catACompleted: Int,
    val catATotal: Int,
    val dueTodayCount: Int,
    val overdueCount: Int
)

data class ReadinessScoreResult(
    val score: Int,
    val syllabusComponent: Int,
    val revisionComponent: Int,
    val flashcardComponent: Int,
    val label: String
)

data class HeatmapDayCell(
    val date: String,
    val minutes: Int,
    val intensity: Int // 0..4
)

data class ConsistencyHeatmapResult(
    val days: List<HeatmapDayCell>,
    val currentStreak: Int,
    val longestStreak: Int,
    val activeDays14: Int,
    val totalMinutes14: Int
)

object DashboardEngine {

    fun computeSyllabusTelemetry(
        topics: List<SyllabusTopic>,
        todayIso: String = SchedulerEngine.formatLocalDateISO()
    ): SyllabusTelemetry {
        val total = topics.size
        val completed = topics.count { it.completed }
        val totalHours = topics.sumOf { it.hours }
        val completedHours = topics.filter { it.completed }.sumOf { it.hours }
        val catATopics = topics.filter { it.weightage == Weightage.A }
        val catACompleted = catATopics.count { it.completed }

        var overdue = 0
        var dueToday = 0
        for (t in topics) {
            if (!t.completed || t.revisionDates.isEmpty()) continue
            val minDiff = t.revisionDates.minOf { SchedulerEngine.diffDaysISO(todayIso, it) }
            if (minDiff < 0) overdue++
            else if (minDiff == 0) dueToday++
        }

        val pct = if (total == 0) 0 else ((completed.toDouble() / total) * 100.0).roundToInt()

        return SyllabusTelemetry(
            totalTopics = total,
            completedTopics = completed,
            completionPercent = pct,
            totalHours = (totalHours * 10.0).roundToInt() / 10.0,
            completedHours = (completedHours * 10.0).roundToInt() / 10.0,
            remainingHours = (max(0.0, totalHours - completedHours) * 10.0).roundToInt() / 10.0,
            catACompleted = catACompleted,
            catATotal = catATopics.size,
            dueTodayCount = dueToday,
            overdueCount = overdue
        )
    }

    /**
     * Composite Exam Readiness Score:
     * 50% Syllabus mastery + 25% Revision discipline + 25% Flashcard recall health.
     */
    fun computeReadinessScore(
        topics: List<SyllabusTopic>,
        flashcards: List<FlashcardDeck>,
        todayIso: String = SchedulerEngine.formatLocalDateISO()
    ): ReadinessScoreResult {
        val telemetry = computeSyllabusTelemetry(topics, todayIso)
        val syllabusScore = telemetry.completionPercent

        val revisionScore = if (telemetry.completedTopics == 0) {
            0
        } else {
            val penalty = (telemetry.overdueCount.toDouble() / max(1, telemetry.completedTopics)) * 100.0
            (100.0 - penalty).roundToInt().coerceIn(0, 100)
        }

        val allCards = flashcards.flatMap { it.cards }
        val flashcardScore = if (allCards.isEmpty()) {
            50
        } else {
            val masteredOrFresh = allCards.count { card ->
                card.repetitions > 0 && (card.nextDueDate.isBlank() || SchedulerEngine.diffDaysISO(todayIso, card.nextDueDate) >= 0)
            }
            ((masteredOrFresh.toDouble() / allCards.size) * 100.0).roundToInt().coerceIn(0, 100)
        }

        val composite = (syllabusScore * 0.50 + revisionScore * 0.25 + flashcardScore * 0.25)
            .roundToInt()
            .coerceIn(0, 100)

        val label = when {
            composite >= 85 -> "AIR Ranker Zone"
            composite >= 65 -> "Exam Ready Pace"
            composite >= 40 -> "Momentum Building"
            else -> "Foundation Sprint"
        }

        return ReadinessScoreResult(
            score = composite,
            syllabusComponent = syllabusScore,
            revisionComponent = revisionScore,
            flashcardComponent = flashcardScore,
            label = label
        )
    }

    fun buildConsistencyHeatmap(
        logs: Map<String, StudyLogDay>,
        todayIso: String = SchedulerEngine.formatLocalDateISO(),
        daysCount: Int = 14
    ): ConsistencyHeatmapResult {
        val cells = (daysCount - 1 downTo 0).map { offset ->
            val date = SchedulerEngine.addDaysISO(todayIso, -offset)
            val mins = logs[date]?.minutes ?: 0
            val intensity = when {
                mins <= 0 -> 0
                mins < 45 -> 1
                mins < 120 -> 2
                mins < 240 -> 3
                else -> 4
            }
            HeatmapDayCell(date = date, minutes = mins, intensity = intensity)
        }

        var currentStreak = 0
        var cursor = todayIso
        while (currentStreak < 365) {
            val mins = logs[cursor]?.minutes ?: 0
            if (mins > 0) {
                currentStreak++
                cursor = SchedulerEngine.addDaysISO(cursor, -1)
            } else {
                break
            }
        }

        val sortedActiveDates = logs.values.filter { it.minutes > 0 }.map { it.date }.sorted()
        var longest = currentStreak
        var run = 0
        var prevDate: String? = null
        for (d in sortedActiveDates) {
            if (prevDate != null && SchedulerEngine.diffDaysISO(prevDate, d) == 1) {
                run++
            } else {
                run = 1
            }
            if (run > longest) longest = run
            prevDate = d
        }

        return ConsistencyHeatmapResult(
            days = cells,
            currentStreak = currentStreak,
            longestStreak = longest,
            activeDays14 = cells.count { it.minutes > 0 },
            totalMinutes14 = cells.sumOf { it.minutes }
        )
    }

    fun autoFitTimeBudget(budget: DailyTimeBudget): DailyTimeBudget {
        val fixed = (budget.sleepHours + budget.mealsAndChoresHours).coerceIn(4.0, 18.0)
        val available = (24.0 - fixed).coerceAtLeast(1.0)
        val flexibleSum = budget.lecturesHours + budget.selfStudyHours + budget.revisionHours + budget.bufferHours
        if (flexibleSum <= 0.01) {
            return budget.copy(
                lecturesHours = roundHalf(available * 0.25),
                selfStudyHours = roundHalf(available * 0.45),
                revisionHours = roundHalf(available * 0.20),
                bufferHours = roundHalf(available * 0.10)
            )
        }
        val scale = available / flexibleSum
        val lec = roundHalf(budget.lecturesHours * scale)
        val self = roundHalf(budget.selfStudyHours * scale)
        val rev = roundHalf(budget.revisionHours * scale)
        val buf = max(0.0, roundHalf(available - lec - self - rev))
        return budget.copy(
            lecturesHours = lec,
            selfStudyHours = self,
            revisionHours = rev,
            bufferHours = buf
        )
    }

    fun totalBudgetHours(budget: DailyTimeBudget): Double =
        ((budget.sleepHours + budget.mealsAndChoresHours + budget.lecturesHours +
            budget.selfStudyHours + budget.revisionHours + budget.bufferHours) * 10.0).roundToInt() / 10.0

    fun describeTopicRuleShort(topic: SyllabusTopic, config: RevisionScheduleConfig): String {
        val resolved = SchedulerEngine.resolveRevisionRuleForTopic(topic, config)
        val prefix = when (resolved.source) {
            ResolvedRuleSource.TOPIC -> "Topic"
            ResolvedRuleSource.BUNDLE -> resolved.bundleName ?: "Bundle"
            ResolvedRuleSource.SUBJECT -> "Subject"
            ResolvedRuleSource.GLOBAL -> "Global"
        }
        return "$prefix · ${resolved.intervals.joinToString("/")}d"
    }

    private fun roundHalf(v: Double): Double = (v * 2.0).roundToInt() / 2.0
}
