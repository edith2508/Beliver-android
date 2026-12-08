package com.beliver.studio.engine

import com.beliver.studio.model.FlashcardItem
import com.beliver.studio.model.RevisionConfidence
import com.beliver.studio.model.RevisionHorizonMode
import com.beliver.studio.model.RevisionLogEntry
import com.beliver.studio.model.RevisionScheduleConfig
import com.beliver.studio.model.Subject
import com.beliver.studio.model.SyllabusTopic
import java.time.LocalDate
import java.time.temporal.ChronoUnit
import kotlin.math.max
import kotlin.math.roundToInt

enum class ResolvedRuleSource {
    TOPIC, BUNDLE, SUBJECT, GLOBAL
}

data class ResolvedRevisionRule(
    val intervals: List<Int>,
    val horizonMode: RevisionHorizonMode,
    val tailIntervalDays: Int,
    val source: ResolvedRuleSource,
    val bundleName: String? = null
)

data class RevisionCalendarEntry(
    val date: String,
    val topicId: String,
    val subjectId: String,
    val chapter: String,
    val revisionPass: Int,
    val isOverdue: Boolean
)

data class DailyBriefSummary(
    val todayDate: String,
    val overdueRevisions: List<SyllabusTopic>,
    val dueTodayRevisions: List<SyllabusTopic>,
    val scheduledFreshTopics: List<SyllabusTopic>,
    val upcomingRevisions7Days: List<RevisionCalendarEntry>,
    val totalDailyLoadCount: Int
)

object SchedulerEngine {

    fun formatLocalDateISO(date: LocalDate = LocalDate.now()): String = date.toString()

    fun parseLocalDateISO(iso: String): LocalDate? =
        runCatching { LocalDate.parse(iso.trim().take(10)) }.getOrNull()

    fun addDaysISO(iso: String, deltaDays: Int): String {
        val base = parseLocalDateISO(iso) ?: LocalDate.now()
        return base.plusDays(deltaDays.toLong()).toString()
    }

    fun diffDaysISO(fromIso: String, toIso: String): Int {
        val a = parseLocalDateISO(fromIso) ?: return 0
        val b = parseLocalDateISO(toIso) ?: return 0
        return ChronoUnit.DAYS.between(a, b).toInt()
    }

    fun normalizeIntervalList(raw: List<Int>): List<Int> {
        val cleaned = raw.filter { it > 0 }.distinct().sorted()
        return if (cleaned.isEmpty()) listOf(1, 3, 7, 15, 30) else cleaned
    }

    fun resolveRevisionRuleForTopic(
        topic: SyllabusTopic,
        config: RevisionScheduleConfig
    ): ResolvedRevisionRule {
        val globalIntervals = normalizeIntervalList(config.defaultIntervals)
        val globalMode = config.defaultHorizonMode
        val globalTail = max(1, config.defaultTailIntervalDays)

        // Priority 1: Topic-specific override
        if (!topic.customRevisionIntervals.isNullOrEmpty()) {
            return ResolvedRevisionRule(
                intervals = normalizeIntervalList(topic.customRevisionIntervals),
                horizonMode = topic.customHorizonMode ?: globalMode,
                tailIntervalDays = max(1, topic.customTailIntervalDays ?: globalTail),
                source = ResolvedRuleSource.TOPIC
            )
        }

        // Priority 2: Revision rule bundle
        if (!topic.revisionBundleId.isNullOrBlank()) {
            val bundle = config.bundles.firstOrNull { it.id == topic.revisionBundleId }
            if (bundle != null) {
                return ResolvedRevisionRule(
                    intervals = normalizeIntervalList(bundle.intervals),
                    horizonMode = topic.customHorizonMode ?: bundle.horizonMode,
                    tailIntervalDays = max(1, topic.customTailIntervalDays ?: bundle.tailIntervalDays),
                    source = ResolvedRuleSource.BUNDLE,
                    bundleName = bundle.name
                )
            }
        }

        // Priority 3: Subject-specific override
        val subjectIntervals = config.subjectIntervals[topic.subjectId]
        val subjectMode = config.subjectHorizonModes[topic.subjectId]
        val subjectTail = config.subjectTailIntervals[topic.subjectId]
        if (!subjectIntervals.isNullOrEmpty() || subjectMode != null || subjectTail != null) {
            return ResolvedRevisionRule(
                intervals = if (!subjectIntervals.isNullOrEmpty()) {
                    normalizeIntervalList(subjectIntervals)
                } else {
                    globalIntervals
                },
                horizonMode = topic.customHorizonMode ?: subjectMode ?: globalMode,
                tailIntervalDays = max(1, topic.customTailIntervalDays ?: subjectTail ?: globalTail),
                source = ResolvedRuleSource.SUBJECT
            )
        }

        // Priority 4: Global defaults
        return ResolvedRevisionRule(
            intervals = globalIntervals,
            horizonMode = topic.customHorizonMode ?: globalMode,
            tailIntervalDays = max(1, topic.customTailIntervalDays ?: globalTail),
            source = ResolvedRuleSource.GLOBAL
        )
    }

    private fun resolveCutoffDateForTopic(
        topic: SyllabusTopic,
        subjects: List<Subject>,
        config: RevisionScheduleConfig
    ): String {
        val subjectExam = subjects.firstOrNull { it.id == topic.subjectId }?.examDate.orEmpty()
        return when {
            subjectExam.isNotBlank() -> subjectExam
            config.examCutoffDate.isNotBlank() -> config.examCutoffDate
            else -> ""
        }
    }

    fun scheduleRevisionsWithCap(
        topic: SyllabusTopic,
        completionDateIso: String,
        allTopics: List<SyllabusTopic>,
        subjects: List<Subject>,
        config: RevisionScheduleConfig
    ): List<String> {
        val rule = resolveRevisionRuleForTopic(topic, config)
        val cutoffIso = resolveCutoffDateForTopic(topic, subjects, config)
        val maxPerDay = max(1, config.maxRevisionsPerDay)

        // Count existing scheduled revision loads per date from other topics
        val loadMap = mutableMapOf<String, Int>()
        for (other in allTopics) {
            if (other.id == topic.id) continue
            for (d in other.revisionDates) {
                loadMap[d] = (loadMap[d] ?: 0) + 1
            }
        }

        // Generate candidate target dates
        val candidates = mutableListOf<String>()
        var lastOffset = 0
        for (offset in rule.intervals) {
            val target = addDaysISO(completionDateIso, offset)
            if (cutoffIso.isNotBlank() && diffDaysISO(target, cutoffIso) < 0) break
            candidates.add(target)
            lastOffset = offset
        }

        if (rule.horizonMode == RevisionHorizonMode.UNTIL_EXAM && cutoffIso.isNotBlank()) {
            var cursor = if (candidates.isNotEmpty()) candidates.last() else completionDateIso
            var guard = 0
            while (guard < 60) {
                guard++
                val next = addDaysISO(cursor, rule.tailIntervalDays)
                if (diffDaysISO(next, cutoffIso) < 0) break
                candidates.add(next)
                cursor = next
            }
        } else if (candidates.isEmpty() && lastOffset == 0) {
            candidates.add(addDaysISO(completionDateIso, 1))
        }

        // Apply daily revision cap deferral
        val scheduled = mutableListOf<String>()
        for (rawTarget in candidates) {
            var placed = rawTarget
            var shift = 0
            while ((loadMap[placed] ?: 0) >= maxPerDay && shift < 30) {
                shift++
                val shifted = addDaysISO(rawTarget, shift)
                if (cutoffIso.isNotBlank() && diffDaysISO(shifted, cutoffIso) < 0) {
                    placed = rawTarget
                    break
                }
                placed = shifted
            }
            if (scheduled.isEmpty() || placed != scheduled.last()) {
                scheduled.add(placed)
                loadMap[placed] = (loadMap[placed] ?: 0) + 1
            }
        }
        return scheduled.distinct().sorted()
    }

    fun completeTopicStudy(
        topic: SyllabusTopic,
        allTopics: List<SyllabusTopic>,
        subjects: List<Subject>,
        config: RevisionScheduleConfig,
        completionDateIso: String = formatLocalDateISO()
    ): SyllabusTopic {
        val dates = scheduleRevisionsWithCap(topic, completionDateIso, allTopics, subjects, config)
        return topic.copy(
            completed = true,
            completionDate = completionDateIso,
            revisionDates = dates
        )
    }

    fun logTopicRevisionWithConfidence(
        topic: SyllabusTopic,
        confidence: RevisionConfidence,
        allTopics: List<SyllabusTopic>,
        subjects: List<Subject>,
        config: RevisionScheduleConfig,
        todayIso: String = formatLocalDateISO(),
        note: String? = null
    ): SyllabusTopic {
        val history = topic.revisionHistory + RevisionLogEntry(
            date = todayIso,
            confidence = confidence,
            note = note
        )
        val remainingFuture = topic.revisionDates.filter { diffDaysISO(todayIso, it) > 0 }
        val updatedDates = when (confidence) {
            RevisionConfidence.STRUGGLED -> {
                // Re-anchor aggressively starting tomorrow
                scheduleRevisionsWithCap(topic, todayIso, allTopics, subjects, config)
            }
            RevisionConfidence.GOOD -> {
                if (remainingFuture.isNotEmpty()) {
                    remainingFuture
                } else {
                    val rule = resolveRevisionRuleForTopic(topic, config)
                    listOf(addDaysISO(todayIso, rule.tailIntervalDays))
                }
            }
            RevisionConfidence.MASTERED -> {
                // Stretch remaining revision intervals by +30%
                val cutoff = resolveCutoffDateForTopic(topic, subjects, config)
                remainingFuture.mapNotNull { futureDate ->
                    val gap = max(1, diffDaysISO(todayIso, futureDate))
                    val stretched = (gap * 1.3).roundToInt().coerceAtLeast(gap + 1)
                    val newDate = addDaysISO(todayIso, stretched)
                    if (cutoff.isNotBlank() && diffDaysISO(newDate, cutoff) < 0) cutoff else newDate
                }.distinct().sorted()
            }
        }

        return topic.copy(
            completed = true,
            completionDate = topic.completionDate.ifBlank { todayIso },
            revisionLevel = topic.revisionLevel + 1,
            revisionDates = updatedDates,
            revisionHistory = history
        )
    }

    fun snoozeTopicNextRevision(
        topic: SyllabusTopic,
        days: Int,
        todayIso: String = formatLocalDateISO()
    ): SyllabusTopic {
        if (topic.revisionDates.isEmpty()) return topic
        val sorted = topic.revisionDates.sorted()
        val firstDueIdx = sorted.indexOfFirst { diffDaysISO(todayIso, it) <= 0 }.let {
            if (it >= 0) it else 0
        }
        val base = if (diffDaysISO(todayIso, sorted[firstDueIdx]) < 0) todayIso else sorted[firstDueIdx]
        val shifted = addDaysISO(base, max(1, days))
        val updated = sorted.toMutableList()
        updated[firstDueIdx] = shifted
        return topic.copy(revisionDates = updated.distinct().sorted())
    }

    fun rebalanceOverdueTopics(
        topics: List<SyllabusTopic>,
        subjects: List<Subject>,
        config: RevisionScheduleConfig,
        todayIso: String = formatLocalDateISO()
    ): List<SyllabusTopic> {
        val maxPerDay = max(1, config.maxRevisionsPerDay)
        val loadMap = mutableMapOf<String, Int>()

        // Preload future non-overdue revision counts
        for (t in topics) {
            for (d in t.revisionDates) {
                if (diffDaysISO(todayIso, d) >= 0) {
                    loadMap[d] = (loadMap[d] ?: 0) + 1
                }
            }
        }

        // Prioritize Weightage A > B > C, then oldest overdue first
        val overdueTopics = topics
            .filter { t -> t.completed && t.revisionDates.any { diffDaysISO(todayIso, it) < 0 } }
            .sortedWith(
                compareBy<SyllabusTopic> { it.weightage.ordinal }
                    .thenBy { it.revisionDates.minOrNull() ?: todayIso }
            )

        val updatedMap = mutableMapOf<String, SyllabusTopic>()
        for (topic in overdueTopics) {
            val cutoff = resolveCutoffDateForTopic(topic, subjects, config)
            val futureDates = topic.revisionDates.filter { diffDaysISO(todayIso, it) >= 0 }
            var candidate = todayIso
            var offset = 0
            while ((loadMap[candidate] ?: 0) >= maxPerDay && offset < 21) {
                offset++
                val next = addDaysISO(todayIso, offset)
                if (cutoff.isNotBlank() && diffDaysISO(next, cutoff) < 0) {
                    candidate = todayIso
                    break
                }
                candidate = next
            }
            loadMap[candidate] = (loadMap[candidate] ?: 0) + 1
            val merged = (listOf(candidate) + futureDates).distinct().sorted()
            updatedMap[topic.id] = topic.copy(revisionDates = merged)
        }

        return topics.map { updatedMap[it.id] ?: it }
    }

    fun reorderTopicsWithinSubject(
        topics: List<SyllabusTopic>,
        subjectId: String,
        topicId: String,
        direction: Int // -1 up, +1 down
    ): List<SyllabusTopic> {
        val subjectIndices = topics.mapIndexedNotNull { idx, t -> if (t.subjectId == subjectId) idx else null }
        val pos = subjectIndices.indexOfFirst { topics[it].id == topicId }
        if (pos < 0) return topics
        val targetPos = pos + direction
        if (targetPos !in subjectIndices.indices) return topics
        val mutable = topics.toMutableList()
        val a = subjectIndices[pos]
        val b = subjectIndices[targetPos]
        val tmp = mutable[a]
        mutable[a] = mutable[b]
        mutable[b] = tmp
        return mutable
    }

    /**
     * SuperMemo SM-2 algorithm for Active Recall Flashcards.
     * quality: 0 = Again, 3 = Hard, 4 = Good, 5 = Easy
     */
    fun computeNextFlashcardReview(
        card: FlashcardItem,
        quality: Int,
        todayIso: String = formatLocalDateISO()
    ): FlashcardItem {
        val q = quality.coerceIn(0, 5)
        var ease = card.easeFactor
        var reps = card.repetitions
        val nextInterval: Int

        if (q < 3) {
            reps = 0
            nextInterval = 1
        } else {
            nextInterval = when (reps) {
                0 -> 1
                1 -> 6
                else -> (card.intervalDays * ease).roundToInt().coerceAtLeast(1)
            }
            reps += 1
        }

        ease = (ease + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02))).coerceAtLeast(1.3)
        val adjustedInterval = if (q == 5) (nextInterval * 1.25).roundToInt().coerceAtLeast(nextInterval + 1) else nextInterval

        return card.copy(
            intervalDays = adjustedInterval,
            easeFactor = (ease * 100.0).roundToInt() / 100.0,
            repetitions = reps,
            nextDueDate = addDaysISO(todayIso, adjustedInterval)
        )
    }

    fun buildDailyBrief(
        topics: List<SyllabusTopic>,
        todayIso: String = formatLocalDateISO()
    ): DailyBriefSummary {
        val overdue = mutableListOf<SyllabusTopic>()
        val dueToday = mutableListOf<SyllabusTopic>()
        val freshToday = mutableListOf<SyllabusTopic>()
        val upcoming7 = mutableListOf<RevisionCalendarEntry>()

        for (topic in topics) {
            if (topic.completed && topic.revisionDates.isNotEmpty()) {
                val hasOverdue = topic.revisionDates.any { diffDaysISO(todayIso, it) < 0 }
                val hasToday = topic.revisionDates.any { diffDaysISO(todayIso, it) == 0 }
                if (hasOverdue) overdue.add(topic)
                else if (hasToday) dueToday.add(topic)

                topic.revisionDates.forEachIndexed { idx, date ->
                    val diff = diffDaysISO(todayIso, date)
                    if (diff in 1..7) {
                        upcoming7.add(
                            RevisionCalendarEntry(
                                date = date,
                                topicId = topic.id,
                                subjectId = topic.subjectId,
                                chapter = topic.chapter,
                                revisionPass = topic.revisionLevel + idx + 1,
                                isOverdue = false
                            )
                        )
                    }
                }
            } else if (!topic.completed) {
                if (topic.assignedDate.isNotBlank() && diffDaysISO(todayIso, topic.assignedDate) <= 0) {
                    freshToday.add(topic)
                }
            }
        }

        val sortedOverdue = overdue.sortedBy { it.weightage.ordinal }
        val sortedDueToday = dueToday.sortedBy { it.weightage.ordinal }
        val sortedFresh = freshToday.sortedBy { it.weightage.ordinal }

        return DailyBriefSummary(
            todayDate = todayIso,
            overdueRevisions = sortedOverdue,
            dueTodayRevisions = sortedDueToday,
            scheduledFreshTopics = sortedFresh,
            upcomingRevisions7Days = upcoming7.sortedBy { it.date },
            totalDailyLoadCount = sortedOverdue.size + sortedDueToday.size + sortedFresh.size
        )
    }

    fun buildExtendedRevisionCalendarTimeline(
        topics: List<SyllabusTopic>,
        todayIso: String = formatLocalDateISO(),
        horizonDays: Int = 30
    ): Map<String, List<RevisionCalendarEntry>> {
        val result = linkedMapOf<String, MutableList<RevisionCalendarEntry>>()
        for (topic in topics) {
            if (!topic.completed) continue
            topic.revisionDates.forEachIndexed { idx, date ->
                val diff = diffDaysISO(todayIso, date)
                if (diff in -14..horizonDays) {
                    val bucket = result.getOrPut(date) { mutableListOf() }
                    bucket.add(
                        RevisionCalendarEntry(
                            date = date,
                            topicId = topic.id,
                            subjectId = topic.subjectId,
                            chapter = topic.chapter,
                            revisionPass = topic.revisionLevel + idx + 1,
                            isOverdue = diff < 0
                        )
                    )
                }
            }
        }
        return result.toSortedMap()
    }
}
