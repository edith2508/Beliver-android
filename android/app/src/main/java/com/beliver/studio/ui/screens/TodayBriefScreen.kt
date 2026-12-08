package com.beliver.studio.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AutoFixHigh
import androidx.compose.material.icons.rounded.Bolt
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.LocalFireDepartment
import androidx.compose.material.icons.rounded.NoteAdd
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Schedule
import androidx.compose.material.icons.rounded.Warning
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Slider
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.beliver.studio.engine.DashboardEngine
import com.beliver.studio.engine.SchedulerEngine
import com.beliver.studio.model.CanvasTabKind
import com.beliver.studio.model.RevisionConfidence
import com.beliver.studio.model.SyllabusTopic
import com.beliver.studio.model.WorkspaceSection
import com.beliver.studio.viewmodel.StudyUiState
import com.beliver.studio.viewmodel.StudyViewModel
import kotlin.math.max
import kotlin.math.roundToInt

@Composable
fun TodayBriefScreen(
    uiState: StudyUiState,
    viewModel: StudyViewModel
) {
    val study = uiState.study
    val today = remember { SchedulerEngine.formatLocalDateISO() }
    val telemetry = remember(study.topics, today) {
        DashboardEngine.computeSyllabusTelemetry(study.topics, today)
    }
    val readiness = remember(study.topics, study.flashcards, today) {
        DashboardEngine.computeReadinessScore(study.topics, study.flashcards, today)
    }
    val brief = remember(study.topics, today) {
        SchedulerEngine.buildDailyBrief(study.topics, today)
    }
    val heatmap = remember(study.preferences.studyLogDates, today) {
        DashboardEngine.buildConsistencyHeatmap(study.preferences.studyLogDates, today)
    }
    val daysToExam = remember(study.scheduleConfig.examCutoffDate, today) {
        if (study.scheduleConfig.examCutoffDate.isBlank()) null
        else max(0, SchedulerEngine.diffDaysISO(today, study.scheduleConfig.examCutoffDate))
    }

    var radarFilter by remember { mutableStateOf("all") } // all, overdue, today, fresh
    var selectedTopicForRevision by remember { mutableStateOf<SyllabusTopic?>(null) }

    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        // 1. Executive Ranker Command Banner
        item {
            Card(
                shape = RoundedCornerShape(20.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                modifier = Modifier
                    .fillMaxWidth()
                    .border(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.45f), RoundedCornerShape(20.dp))
            ) {
                Column(modifier = Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.Top
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = "STRATEGIC BRIEF · $today",
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.primary
                            )
                            Spacer(Modifier.height(4.dp))
                            Text(
                                text = study.preferences.targetExam,
                                style = MaterialTheme.typography.titleLarge,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                            Text(
                                text = "${readiness.label} · ${heatmap.currentStreak}-day study streak",
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                        Column(
                            horizontalAlignment = Alignment.End,
                            modifier = Modifier
                                .clip(RoundedCornerShape(14.dp))
                                .background(MaterialTheme.colorScheme.primaryContainer)
                                .padding(horizontal = 12.dp, vertical = 8.dp)
                        ) {
                            Text(
                                text = if (daysToExam != null) "${daysToExam}d" else "SET",
                                style = MaterialTheme.typography.headlineMedium,
                                color = MaterialTheme.colorScheme.primary
                            )
                            Text(
                                text = "TO EXAM",
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                    }

                    // Readiness Bar
                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Text("Exam Readiness Index", style = MaterialTheme.typography.labelMedium)
                            Text(
                                "${readiness.score}%",
                                style = MaterialTheme.typography.labelMedium,
                                color = MaterialTheme.colorScheme.secondary
                            )
                        }
                        LinearProgressIndicator(
                            progress = { readiness.score / 100f },
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(8.dp)
                                .clip(RoundedCornerShape(4.dp)),
                            color = MaterialTheme.colorScheme.secondary,
                            trackColor = MaterialTheme.colorScheme.surfaceVariant
                        )
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Text(
                                "Syllabus ${readiness.syllabusComponent}%",
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                            Text(
                                "Revisions ${readiness.revisionComponent}%",
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                            Text(
                                "Recall ${readiness.flashcardComponent}%",
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                    }

                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                        Button(
                            onClick = { viewModel.logStudyPulse(30) },
                            modifier = Modifier.weight(1f),
                            shape = RoundedCornerShape(12.dp)
                        ) {
                            Icon(Icons.Rounded.Bolt, contentDescription = null, modifier = Modifier.size(18.dp))
                            Spacer(Modifier.width(6.dp))
                            Text("+30m Pulse")
                        }
                        OutlinedButton(
                            onClick = { viewModel.navigateTo(WorkspaceSection.SYLLABUS) },
                            modifier = Modifier.weight(1f),
                            shape = RoundedCornerShape(12.dp)
                        ) {
                            Text("Open Syllabus")
                        }
                    }
                }
            }
        }

        // 2. 4-Card KPI Grid (2x2)
        item {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                    BriefKpiCard(
                        title = "Syllabus Done",
                        value = "${telemetry.completedTopics}/${telemetry.totalTopics}",
                        sub = "${telemetry.completionPercent}% · ${telemetry.remainingHours}h left",
                        accent = MaterialTheme.colorScheme.primary,
                        modifier = Modifier.weight(1f)
                    )
                    BriefKpiCard(
                        title = "Cat-A Yield",
                        value = "${telemetry.catACompleted}/${telemetry.catATotal}",
                        sub = "High-weight chapters",
                        accent = MaterialTheme.colorScheme.secondary,
                        modifier = Modifier.weight(1f)
                    )
                }
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                    BriefKpiCard(
                        title = "Revisions Due",
                        value = "${brief.dueTodayRevisions.size + brief.overdueRevisions.size}",
                        sub = if (brief.overdueRevisions.isNotEmpty()) "${brief.overdueRevisions.size} overdue" else "All on track",
                        accent = if (brief.overdueRevisions.isNotEmpty()) Color(0xFFF59E0B) else MaterialTheme.colorScheme.secondary,
                        modifier = Modifier.weight(1f)
                    )
                    BriefKpiCard(
                        title = "14d Study Time",
                        value = "${(heatmap.totalMinutes14 / 60.0 * 10).roundToInt() / 10.0}h",
                        sub = "${heatmap.activeDays14}/14 active days",
                        accent = Color(0xFF06B6D4),
                        modifier = Modifier.weight(1f)
                    )
                }
            }
        }

        // 3. Priority Action Radar
        item {
            Card(
                shape = RoundedCornerShape(18.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                modifier = Modifier
                    .fillMaxWidth()
                    .border(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.4f), RoundedCornerShape(18.dp))
            ) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column {
                            Text("Priority Action Radar", style = MaterialTheme.typography.titleMedium)
                            Text(
                                "${brief.totalDailyLoadCount} actions scheduled today",
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                        if (brief.overdueRevisions.isNotEmpty()) {
                            TextButton(onClick = { viewModel.rebalanceOverdueRevisions() }) {
                                Icon(Icons.Rounded.Refresh, contentDescription = null, modifier = Modifier.size(16.dp))
                                Spacer(Modifier.width(4.dp))
                                Text("Catch-Up")
                            }
                        }
                    }

                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        listOf(
                            "all" to "All (${brief.totalDailyLoadCount})",
                            "overdue" to "Overdue (${brief.overdueRevisions.size})",
                            "today" to "Today (${brief.dueTodayRevisions.size})",
                            "fresh" to "Fresh (${brief.scheduledFreshTopics.size})"
                        ).forEach { (key, label) ->
                            FilterChip(
                                selected = radarFilter == key,
                                onClick = { radarFilter = key },
                                label = { Text(label, style = MaterialTheme.typography.labelSmall) }
                            )
                        }
                    }

                    val displayed = when (radarFilter) {
                        "overdue" -> brief.overdueRevisions
                        "today" -> brief.dueTodayRevisions
                        "fresh" -> brief.scheduledFreshTopics
                        else -> (brief.overdueRevisions + brief.dueTodayRevisions + brief.scheduledFreshTopics).distinctBy { it.id }
                    }

                    if (displayed.isEmpty()) {
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(12.dp))
                                .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.5f))
                                .padding(16.dp),
                            contentAlignment = Alignment.Center
                        ) {
                            Text(
                                "Radar clear! Log a sprint or advance a fresh chapter in Syllabus Matrix.",
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                    } else {
                        displayed.forEach { topic ->
                            val subject = study.subjects.firstOrNull { it.id == topic.subjectId }
                            val isOverdue = topic.completed && topic.revisionDates.any { SchedulerEngine.diffDaysISO(today, it) < 0 }
                            val isRevision = topic.completed
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(14.dp))
                                    .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.45f))
                                    .padding(12.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp)
                            ) {
                                Box(
                                    modifier = Modifier
                                        .size(10.dp)
                                        .clip(CircleShape)
                                        .background(Color(subject?.colorTheme?.hex ?: 0xFF6366F1))
                                )
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        topic.chapter,
                                        style = MaterialTheme.typography.titleMedium,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                    Text(
                                        "${subject?.code ?: "SYLLABUS"} · Cat ${topic.weightage.name} · ${if (isOverdue) "Overdue Rev" else if (isRevision) "Rev Pass #${topic.revisionLevel + 1}" else "Fresh ${topic.hours}h"}",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = if (isOverdue) Color(0xFFF59E0B) else MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                }
                                if (isRevision) {
                                    Button(
                                        onClick = { selectedTopicForRevision = topic },
                                        contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp),
                                        shape = RoundedCornerShape(10.dp)
                                    ) {
                                        Text("Revise", style = MaterialTheme.typography.labelMedium)
                                    }
                                } else {
                                    OutlinedButton(
                                        onClick = { viewModel.toggleTopicCompletion(topic.id) },
                                        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp),
                                        shape = RoundedCornerShape(10.dp)
                                    ) {
                                        Icon(Icons.Rounded.CheckCircle, contentDescription = null, modifier = Modifier.size(15.dp))
                                        Spacer(Modifier.width(4.dp))
                                        Text("Done", style = MaterialTheme.typography.labelMedium)
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        // 4. 14-Day Consistency Heatmap
        item {
            Card(
                shape = RoundedCornerShape(18.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                modifier = Modifier
                    .fillMaxWidth()
                    .border(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.4f), RoundedCornerShape(18.dp))
            ) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            Icon(Icons.Rounded.LocalFireDepartment, contentDescription = null, tint = Color(0xFFF59E0B))
                            Text("14-Day Consistency Heatmap", style = MaterialTheme.typography.titleMedium)
                        }
                        Text(
                            "Best ${heatmap.longestStreak}d",
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.secondary
                        )
                    }

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(4.dp)
                    ) {
                        heatmap.days.forEach { cell ->
                            val cellColor = when (cell.intensity) {
                                0 -> MaterialTheme.colorScheme.surfaceVariant
                                1 -> MaterialTheme.colorScheme.secondary.copy(alpha = 0.28f)
                                2 -> MaterialTheme.colorScheme.secondary.copy(alpha = 0.52f)
                                3 -> MaterialTheme.colorScheme.secondary.copy(alpha = 0.78f)
                                else -> MaterialTheme.colorScheme.secondary
                            }
                            Column(
                                modifier = Modifier.weight(1f),
                                horizontalAlignment = Alignment.CenterHorizontally
                            ) {
                                Box(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .height(26.dp)
                                        .clip(RoundedCornerShape(6.dp))
                                        .background(cellColor)
                                )
                                Spacer(Modifier.height(3.dp))
                                Text(
                                    cell.date.takeLast(2),
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                        }
                    }
                }
            }
        }

        // 5. Daily 24-Hour Time-Block Allocator
        item {
            val budget = study.preferences.dailyTimeBudget
            val totalHours = DashboardEngine.totalBudgetHours(budget)
            Card(
                shape = RoundedCornerShape(18.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                modifier = Modifier
                    .fillMaxWidth()
                    .border(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.4f), RoundedCornerShape(18.dp))
            ) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            Icon(Icons.Rounded.Schedule, contentDescription = null, tint = MaterialTheme.colorScheme.primary)
                            Text("Daily Time-Block Allocator", style = MaterialTheme.typography.titleMedium)
                        }
                        TextButton(onClick = { viewModel.autoFitDailyTimeBudget() }) {
                            Icon(Icons.Rounded.AutoFixHigh, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(4.dp))
                            Text("Auto-Fit 24h")
                        }
                    }
                    Text(
                        text = "Allocated: ${totalHours}h / 24.0h · Self-Study + Revision: ${budget.selfStudyHours + budget.revisionHours}h",
                        style = MaterialTheme.typography.labelSmall,
                        color = if (totalHours > 24.1) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.secondary
                    )
                    BudgetSliderRow("Sleep", budget.sleepHours, 4f..11f) {
                        viewModel.updateDailyTimeBudget(budget.copy(sleepHours = it))
                    }
                    BudgetSliderRow("Self-Study Deep Work", budget.selfStudyHours, 0f..12f) {
                        viewModel.updateDailyTimeBudget(budget.copy(selfStudyHours = it))
                    }
                    BudgetSliderRow("Spaced Revision", budget.revisionHours, 0f..8f) {
                        viewModel.updateDailyTimeBudget(budget.copy(revisionHours = it))
                    }
                    BudgetSliderRow("Lectures / Classes", budget.lecturesHours, 0f..10f) {
                        viewModel.updateDailyTimeBudget(budget.copy(lecturesHours = it))
                    }
                }
            }
        }

        // 6. Pinned Quick Scratchpad
        item {
            Card(
                shape = RoundedCornerShape(18.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                modifier = Modifier
                    .fillMaxWidth()
                    .border(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.4f), RoundedCornerShape(18.dp))
            ) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text("Pinned Scratchpad", style = MaterialTheme.typography.titleMedium)
                        Row {
                            TextButton(onClick = { viewModel.sendScratchpadToNote() }) {
                                Icon(Icons.Rounded.NoteAdd, contentDescription = null, modifier = Modifier.size(16.dp))
                                Spacer(Modifier.width(4.dp))
                                Text("To Note")
                            }
                            TextButton(onClick = { viewModel.updateScratchpad("") }) {
                                Text("Clear")
                            }
                        }
                    }
                    OutlinedTextField(
                        value = study.preferences.scratchpad,
                        onValueChange = { viewModel.updateScratchpad(it) },
                        placeholder = { Text("Capture quick formulas, section numbers, or sprint goals...") },
                        minLines = 3,
                        maxLines = 6,
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(12.dp)
                    )
                }
            }
        }

        // 7. Quick-Resume Vault
        item {
            Card(
                shape = RoundedCornerShape(18.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                modifier = Modifier
                    .fillMaxWidth()
                    .border(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.4f), RoundedCornerShape(18.dp))
            ) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text("Quick-Resume Vault", style = MaterialTheme.typography.titleMedium)
                    val topNote = study.notes.firstOrNull { !it.trashed }
                    val topDeck = study.flashcards.firstOrNull()
                    if (topNote != null) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(12.dp))
                                .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.45f))
                                .clickable {
                                    viewModel.openCanvasTab(topNote.title, CanvasTabKind.NOTE, topNote.id, subjectId = topNote.subjectId)
                                }
                                .padding(12.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(topNote.title, style = MaterialTheme.typography.titleMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                Text("Smart Note · Open in Canvas", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                            Icon(Icons.Rounded.PlayArrow, contentDescription = null, tint = MaterialTheme.colorScheme.primary)
                        }
                    }
                    if (topDeck != null) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(12.dp))
                                .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.45f))
                                .clickable { viewModel.navigateTo(WorkspaceSection.PRACTICE) }
                                .padding(12.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(topDeck.title, style = MaterialTheme.typography.titleMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                Text("${topDeck.cards.size} Flashcards · Study Studio", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                            Icon(Icons.Rounded.PlayArrow, contentDescription = null, tint = MaterialTheme.colorScheme.secondary)
                        }
                    }
                }
            }
        }
    }

    // Confidence Revision Dialog
    selectedTopicForRevision?.let { topic ->
        ConfidenceRevisionDialog(
            topic = topic,
            onDismiss = { selectedTopicForRevision = null },
            onLog = { confidence ->
                viewModel.logRevisionConfidence(topic.id, confidence)
                selectedTopicForRevision = null
            },
            onSnooze = { days ->
                viewModel.snoozeTopicRevision(topic.id, days)
                selectedTopicForRevision = null
            }
        )
    }
}

@Composable
private fun BriefKpiCard(
    title: String,
    value: String,
    sub: String,
    accent: Color,
    modifier: Modifier = Modifier
) {
    Card(
        shape = RoundedCornerShape(16.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        modifier = modifier.border(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.4f), RoundedCornerShape(16.dp))
    ) {
        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(title, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Text(value, style = MaterialTheme.typography.headlineMedium, color = accent, fontWeight = FontWeight.ExtraBold)
            Text(sub, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}

@Composable
private fun BudgetSliderRow(
    label: String,
    hours: Double,
    range: ClosedFloatingPointRange<Float>,
    onChange: (Double) -> Unit
) {
    Column {
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Text(label, style = MaterialTheme.typography.labelMedium)
            Text("${hours}h", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.primary)
        }
        Slider(
            value = hours.toFloat().coerceIn(range.start, range.endInclusive),
            onValueChange = { raw ->
                val snapped = (raw * 2f).roundToInt() / 2.0
                onChange(snapped)
            },
            valueRange = range
        )
    }
}

@Composable
fun ConfidenceRevisionDialog(
    topic: SyllabusTopic,
    onDismiss: () -> Unit,
    onLog: (RevisionConfidence) -> Unit,
    onSnooze: (Int) -> Unit
) {
    androidx.compose.material3.AlertDialog(
        onDismissRequest = onDismiss,
        icon = { Icon(Icons.Rounded.Warning, contentDescription = null) },
        title = { Text("Log Revision Confidence") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(topic.chapter, style = MaterialTheme.typography.titleMedium)
                Text(
                    "Choose recall confidence to adapt your Ebbinghaus spacing intervals:",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                Button(
                    onClick = { onLog(RevisionConfidence.STRUGGLED) },
                    colors = ButtonDefaults.buttonColors(containerColor = Color(0xFFE11D48)),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text("Struggled · Reset Aggressive Intervals")
                }
                Button(
                    onClick = { onLog(RevisionConfidence.GOOD) },
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text("Good Recall · Keep Standard Cadence")
                }
                Button(
                    onClick = { onLog(RevisionConfidence.MASTERED) },
                    colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF10B981)),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text("Mastered · Stretch Intervals +30%")
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                    OutlinedButton(onClick = { onSnooze(1) }, modifier = Modifier.weight(1f)) {
                        Text("Snooze +1d")
                    }
                    OutlinedButton(onClick = { onSnooze(3) }, modifier = Modifier.weight(1f)) {
                        Text("Snooze +3d")
                    }
                }
            }
        },
        confirmButton = {},
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("Cancel") }
        }
    )
}
