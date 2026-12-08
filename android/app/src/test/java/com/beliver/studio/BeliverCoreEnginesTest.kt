package com.beliver.studio

import com.beliver.studio.data.SeedData
import com.beliver.studio.engine.BackupEngine
import com.beliver.studio.engine.DashboardEngine
import com.beliver.studio.engine.GeminiEngine
import com.beliver.studio.engine.GeminiErrorCategory
import com.beliver.studio.engine.ResolvedRuleSource
import com.beliver.studio.engine.SchedulerEngine
import com.beliver.studio.model.BackupModuleSelection
import com.beliver.studio.model.BackupRestoreMode
import com.beliver.studio.model.DailyTimeBudget
import com.beliver.studio.model.FlashcardItem
import com.beliver.studio.model.RevisionConfidence
import com.beliver.studio.model.RevisionHorizonMode
import com.beliver.studio.model.RevisionRuleBundle
import com.beliver.studio.model.RevisionScheduleConfig
import com.beliver.studio.model.StudyLogDay
import com.beliver.studio.model.SyllabusTopic
import com.beliver.studio.model.Weightage
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test

class BeliverCoreEnginesTest {

    @Test
    fun schedulerResolvesFourTierRulePrecedence() {
        val bundle = RevisionRuleBundle(
            id = "b1",
            name = "Intensive",
            intervals = listOf(1, 2, 5),
            horizonMode = RevisionHorizonMode.UNTIL_EXAM,
            tailIntervalDays = 10
        )
        val config = RevisionScheduleConfig(
            defaultIntervals = listOf(1, 3, 7, 15),
            subjectIntervals = mapOf("sub-1" to listOf(2, 6, 14)),
            bundles = listOf(bundle)
        )

        val topicCustom = SyllabusTopic(
            id = "t1",
            subjectId = "sub-1",
            chapter = "Custom",
            customRevisionIntervals = listOf(1, 4),
            revisionBundleId = "b1"
        )
        val r1 = SchedulerEngine.resolveRevisionRuleForTopic(topicCustom, config)
        assertEquals(ResolvedRuleSource.TOPIC, r1.source)
        assertEquals(listOf(1, 4), r1.intervals)

        val topicBundle = SyllabusTopic(id = "t2", subjectId = "sub-1", chapter = "Bundle", revisionBundleId = "b1")
        val r2 = SchedulerEngine.resolveRevisionRuleForTopic(topicBundle, config)
        assertEquals(ResolvedRuleSource.BUNDLE, r2.source)
        assertEquals(listOf(1, 2, 5), r2.intervals)

        val topicSubject = SyllabusTopic(id = "t3", subjectId = "sub-1", chapter = "Subject")
        val r3 = SchedulerEngine.resolveRevisionRuleForTopic(topicSubject, config)
        assertEquals(ResolvedRuleSource.SUBJECT, r3.source)
        assertEquals(listOf(2, 6, 14), r3.intervals)

        val topicGlobal = SyllabusTopic(id = "t4", subjectId = "sub-other", chapter = "Global")
        val r4 = SchedulerEngine.resolveRevisionRuleForTopic(topicGlobal, config)
        assertEquals(ResolvedRuleSource.GLOBAL, r4.source)
        assertEquals(listOf(1, 3, 7, 15), r4.intervals)
    }

    @Test
    fun schedulerEnforcesDailyCapAndOverdueRebalance() {
        val today = "2026-05-10"
        val seed = SeedData.createSeedDataset(today)
        val tightConfig = seed.scheduleConfig.copy(maxRevisionsPerDay = 1)

        val overdueTopics = listOf(
            SyllabusTopic(
                id = "o1",
                subjectId = "sub-acc",
                chapter = "Cat B Overdue",
                weightage = Weightage.B,
                completed = true,
                completionDate = "2026-05-01",
                revisionDates = listOf("2026-05-05")
            ),
            SyllabusTopic(
                id = "o2",
                subjectId = "sub-acc",
                chapter = "Cat A Overdue",
                weightage = Weightage.A,
                completed = true,
                completionDate = "2026-05-01",
                revisionDates = listOf("2026-05-06")
            )
        )

        val rebalanced = SchedulerEngine.rebalanceOverdueTopics(overdueTopics, seed.subjects, tightConfig, today)
        val catA = rebalanced.first { it.id == "o2" }
        val catB = rebalanced.first { it.id == "o1" }
        assertEquals(today, catA.revisionDates.first())
        assertEquals("2026-05-11", catB.revisionDates.first())
    }

    @Test
    fun confidenceRevisionAndSm2ProgressAccurately() {
        val today = "2026-05-10"
        val seed = SeedData.createSeedDataset(today)
        val topic = seed.topics.first { it.id == "top-as21" }

        val mastered = SchedulerEngine.logTopicRevisionWithConfidence(
            topic = topic,
            confidence = RevisionConfidence.MASTERED,
            allTopics = seed.topics,
            subjects = seed.subjects,
            config = seed.scheduleConfig,
            todayIso = today
        )
        assertEquals(topic.revisionLevel + 1, mastered.revisionLevel)
        assertEquals(1, mastered.revisionHistory.size)

        val card = FlashcardItem(id = "c1", question = "Q", answer = "A", nextDueDate = today)
        val afterGood = SchedulerEngine.computeNextFlashcardReview(card, quality = 4, todayIso = today)
        assertEquals(1, afterGood.repetitions)
        assertEquals("2026-05-11", afterGood.nextDueDate)

        val afterAgain = SchedulerEngine.computeNextFlashcardReview(afterGood, quality = 0, todayIso = "2026-05-11")
        assertEquals(0, afterAgain.repetitions)
        assertEquals(1, afterAgain.intervalDays)
    }

    @Test
    fun dashboardComputesReadinessHeatmapAnd24HourAutoFit() {
        val today = "2026-05-10"
        val seed = SeedData.createSeedDataset(today)
        val readiness = DashboardEngine.computeReadinessScore(seed.topics, seed.flashcards, today)
        assertTrue(readiness.score in 0..100)

        val logs = mapOf(
            "2026-05-08" to StudyLogDay("2026-05-08", minutes = 90),
            "2026-05-09" to StudyLogDay("2026-05-09", minutes = 150),
            "2026-05-10" to StudyLogDay("2026-05-10", minutes = 60)
        )
        val heat = DashboardEngine.buildConsistencyHeatmap(logs, today)
        assertEquals(3, heat.currentStreak)
        assertEquals(3, heat.activeDays14)

        val fitted = DashboardEngine.autoFitTimeBudget(
            DailyTimeBudget(sleepHours = 7.0, mealsAndChoresHours = 2.0, lecturesHours = 8.0, selfStudyHours = 8.0, revisionHours = 4.0, bufferHours = 2.0)
        )
        assertEquals(24.0, DashboardEngine.totalBudgetHours(fitted), 0.1)
    }

    @Test
    fun geminiEngineNormalizesSlotsFallbackChainAndErrorClassification() {
        val keys = GeminiEngine.normalizeGeminiKeys(listOf("k1", " ", "k3"))
        assertEquals(5, keys.size)
        val order = GeminiEngine.resolveKeyCandidateOrder(keys, activeIndex = 2)
        assertEquals(listOf(2 to "k3", 0 to "k1"), order)

        val chain = GeminiEngine.resolveModelFallbackChain("gemini-4-neon")
        assertEquals("gemini-4-neon", chain.first())
        assertTrue("gemini-4-hydrogen" in chain)

        assertEquals("MEDIUM", GeminiEngine.resolveCompatibleThinkingLevel("gemini-3.1-flash-lite", "XHIGH"))
        assertEquals(GeminiErrorCategory.INVALID_KEY, GeminiEngine.classifyGeminiError(403, "API key not valid"))
        assertEquals(GeminiErrorCategory.QUOTA_EXCEEDED, GeminiEngine.classifyGeminiError(429, "Quota exhausted"))
    }

    @Test
    fun backupEngineRoundTripsPlainAndAes256EncryptedArchives() {
        val seed = SeedData.createSeedDataset("2026-05-10")
        val plainJson = BackupEngine.serializeArchiveV2(seed)
        val inspected = BackupEngine.inspectBackupPayload(plainJson)
        assertFalse(inspected.encrypted)
        assertEquals(true, inspected.checksumValid)
        assertNotNull(inspected.state)

        val encrypted = BackupEngine.encryptArchiveV2(seed, "RankerVault2026!")
        val unlocked = BackupEngine.decryptArchiveV2(encrypted, "RankerVault2026!")
        assertNotNull(unlocked.state)
        assertEquals(seed.topics.size, unlocked.state?.topics?.size)

        var failed = false
        try {
            BackupEngine.decryptArchiveV2(encrypted, "WrongPass")
        } catch (_: IllegalArgumentException) {
            failed = true
        }
        assertTrue(failed)

        val merged = BackupEngine.mergeStudyStates(
            current = seed,
            incoming = seed.copy(notes = emptyList()),
            mode = BackupRestoreMode.REPLACE,
            modules = BackupModuleSelection(syllabus = false, notes = true, flashcards = false, mcqs = false, resources = false, preferences = false)
        )
        assertEquals(0, merged.notes.size)
        assertEquals(seed.topics.size, merged.topics.size)
    }
}
