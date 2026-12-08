package com.beliver.studio.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.horizontalScroll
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
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.ArrowDownward
import androidx.compose.material.icons.rounded.ArrowUpward
import androidx.compose.material.icons.rounded.CalendarMonth
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material.icons.rounded.RadioButtonUnchecked
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Tune
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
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
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.beliver.studio.engine.DashboardEngine
import com.beliver.studio.engine.SchedulerEngine
import com.beliver.studio.model.Difficulty
import com.beliver.studio.model.RevisionHorizonMode
import com.beliver.studio.model.SubjectColorTheme
import com.beliver.studio.model.SyllabusTopic
import com.beliver.studio.model.Weightage
import com.beliver.studio.viewmodel.StudyUiState
import com.beliver.studio.viewmodel.StudyViewModel

@Composable
fun SyllabusScreen(
    uiState: StudyUiState,
    viewModel: StudyViewModel
) {
    val study = uiState.study
    val today = remember { SchedulerEngine.formatLocalDateISO() }
    var selectedSubjectId by remember { mutableStateOf("all") }
    var selectedWeightage by remember { mutableStateOf<Weightage?>(null) }
    var showTimeline by remember { mutableStateOf(false) }
    var showAddSubject by remember { mutableStateOf(false) }
    var showAddTopic by remember { mutableStateOf(false) }
    var showRuleEngine by remember { mutableStateOf(false) }
    var revisionTopic by remember { mutableStateOf<SyllabusTopic?>(null) }

    val filteredTopics = remember(study.topics, selectedSubjectId, selectedWeightage) {
        study.topics.filter { t ->
            (selectedSubjectId == "all" || t.subjectId == selectedSubjectId) &&
                (selectedWeightage == null || t.weightage == selectedWeightage)
        }
    }

    val timeline = remember(study.topics, today) {
        SchedulerEngine.buildExtendedRevisionCalendarTimeline(study.topics, today, horizonDays = 30)
    }

    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        // Header Controls
        item {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column {
                        Text("Syllabus Matrix", style = MaterialTheme.typography.titleLarge)
                        Text(
                            "${study.topics.count { it.completed }}/${study.topics.size} chapters mastered",
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        IconButton(onClick = { showTimeline = !showTimeline }) {
                            Icon(
                                Icons.Rounded.CalendarMonth,
                                contentDescription = "Toggle Timeline",
                                tint = if (showTimeline) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                        IconButton(onClick = { showRuleEngine = true }) {
                            Icon(Icons.Rounded.Tune, contentDescription = "Revision Rules")
                        }
                        Button(
                            onClick = { showAddTopic = true },
                            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp),
                            shape = RoundedCornerShape(12.dp)
                        ) {
                            Icon(Icons.Rounded.Add, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(4.dp))
                            Text("Topic")
                        }
                    }
                }

                // Subject Filter Row
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    FilterChip(
                        selected = selectedSubjectId == "all",
                        onClick = { selectedSubjectId = "all" },
                        label = { Text("All Subjects") }
                    )
                    study.subjects.forEach { sub ->
                        FilterChip(
                            selected = selectedSubjectId == sub.id,
                            onClick = { selectedSubjectId = sub.id },
                            leadingIcon = {
                                Box(
                                    modifier = Modifier
                                        .size(8.dp)
                                        .clip(CircleShape)
                                        .background(Color(sub.colorTheme.hex))
                                )
                            },
                            label = { Text(sub.code) }
                        )
                    }
                    OutlinedButton(
                        onClick = { showAddSubject = true },
                        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 0.dp),
                        shape = RoundedCornerShape(10.dp)
                    ) {
                        Icon(Icons.Rounded.Add, contentDescription = null, modifier = Modifier.size(15.dp))
                        Text("Subject", style = MaterialTheme.typography.labelSmall)
                    }
                }

                // Weightage Chips + Catch-up
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        Weightage.entries.forEach { w ->
                            FilterChip(
                                selected = selectedWeightage == w,
                                onClick = { selectedWeightage = if (selectedWeightage == w) null else w },
                                label = { Text("Cat ${w.name}", style = MaterialTheme.typography.labelSmall) }
                            )
                        }
                    }
                    TextButton(onClick = { viewModel.rebalanceOverdueRevisions() }) {
                        Icon(Icons.Rounded.Refresh, contentDescription = null, modifier = Modifier.size(15.dp))
                        Spacer(Modifier.width(4.dp))
                        Text("Rebalance")
                    }
                }
            }
        }

        if (showTimeline) {
            item {
                Card(
                    shape = RoundedCornerShape(18.dp),
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                    modifier = Modifier
                        .fillMaxWidth()
                        .border(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.4f), RoundedCornerShape(18.dp))
                ) {
                    Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text("30-Day Spaced Revision Timeline", style = MaterialTheme.typography.titleMedium)
                        if (timeline.isEmpty()) {
                            Text(
                                "Complete any topic to auto-schedule its Ebbinghaus revision milestones here.",
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        } else {
                            timeline.entries.take(14).forEach { (date, entries) ->
                                Column(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clip(RoundedCornerShape(12.dp))
                                        .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.45f))
                                        .padding(10.dp),
                                    verticalArrangement = Arrangement.spacedBy(4.dp)
                                ) {
                                    Text(
                                        text = if (date == today) "$date · TODAY (${entries.size})" else "$date (${entries.size})",
                                        style = MaterialTheme.typography.labelMedium,
                                        color = if (entries.any { it.isOverdue }) Color(0xFFF59E0B) else MaterialTheme.colorScheme.primary
                                    )
                                    entries.forEach { e ->
                                        Text(
                                            text = "• ${e.chapter} (Pass #${e.revisionPass})",
                                            style = MaterialTheme.typography.bodyMedium,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        // Topic Cards
        items(filteredTopics, key = { it.id }) { topic ->
            val subject = study.subjects.firstOrNull { it.id == topic.subjectId }
            val nextRev = topic.revisionDates.firstOrNull()
            val isOverdue = nextRev != null && SchedulerEngine.diffDaysISO(today, nextRev) < 0
            val ruleLabel = DashboardEngine.describeTopicRuleShort(topic, study.scheduleConfig)

            Card(
                shape = RoundedCornerShape(16.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                modifier = Modifier
                    .fillMaxWidth()
                    .border(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.4f), RoundedCornerShape(16.dp))
            ) {
                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        IconButton(onClick = { viewModel.toggleTopicCompletion(topic.id) }) {
                            Icon(
                                imageVector = if (topic.completed) Icons.Rounded.CheckCircle else Icons.Rounded.RadioButtonUnchecked,
                                contentDescription = "Toggle complete",
                                tint = if (topic.completed) MaterialTheme.colorScheme.secondary else MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                topic.chapter,
                                style = MaterialTheme.typography.titleMedium,
                                maxLines = 2,
                                overflow = TextOverflow.Ellipsis
                            )
                            Text(
                                "${subject?.code ?: "SUB"} · ${topic.unit} · ${topic.hours}h · Cat ${topic.weightage.name} · ${topic.difficulty.label}",
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                    }

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column {
                            Text(
                                text = ruleLabel,
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.primary
                            )
                            if (topic.completed && nextRev != null) {
                                Text(
                                    text = if (isOverdue) "Overdue since $nextRev (Pass #${topic.revisionLevel + 1})" else "Next Rev: $nextRev (Pass #${topic.revisionLevel + 1})",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = if (isOverdue) Color(0xFFF59E0B) else MaterialTheme.colorScheme.secondary
                                )
                            }
                        }
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            if (topic.completed) {
                                OutlinedButton(
                                    onClick = { revisionTopic = topic },
                                    contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp),
                                    shape = RoundedCornerShape(10.dp)
                                ) {
                                    Text("Log Rev", style = MaterialTheme.typography.labelSmall)
                                }
                            }
                            IconButton(onClick = { viewModel.moveTopic(topic.subjectId, topic.id, -1) }) {
                                Icon(Icons.Rounded.ArrowUpward, contentDescription = "Move Up", modifier = Modifier.size(18.dp))
                            }
                            IconButton(onClick = { viewModel.moveTopic(topic.subjectId, topic.id, 1) }) {
                                Icon(Icons.Rounded.ArrowDownward, contentDescription = "Move Down", modifier = Modifier.size(18.dp))
                            }
                            IconButton(onClick = { viewModel.deleteTopic(topic.id) }) {
                                Icon(Icons.Rounded.Delete, contentDescription = "Delete", modifier = Modifier.size(18.dp), tint = MaterialTheme.colorScheme.error)
                            }
                        }
                    }
                }
            }
        }
    }

    // Add Subject Dialog
    if (showAddSubject) {
        var name by remember { mutableStateOf("") }
        var code by remember { mutableStateOf("") }
        var examDate by remember { mutableStateOf(study.scheduleConfig.examCutoffDate) }
        var color by remember { mutableStateOf(SubjectColorTheme.INDIGO) }

        AlertDialog(
            onDismissRequest = { showAddSubject = false },
            title = { Text("Add Subject") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    OutlinedTextField(value = name, onValueChange = { name = it }, label = { Text("Subject Name") }, singleLine = true)
                    OutlinedTextField(value = code, onValueChange = { code = it }, label = { Text("Short Code (e.g. P5 · AUDIT)") }, singleLine = true)
                    OutlinedTextField(value = examDate, onValueChange = { examDate = it }, label = { Text("Exam Date (YYYY-MM-DD)") }, singleLine = true)
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        SubjectColorTheme.entries.take(6).forEach { theme ->
                            Box(
                                modifier = Modifier
                                    .size(26.dp)
                                    .clip(CircleShape)
                                    .background(Color(theme.hex))
                                    .border(
                                        width = if (color == theme) 3.dp else 0.dp,
                                        color = MaterialTheme.colorScheme.onSurface,
                                        shape = CircleShape
                                    )
                                    .padding(2.dp)
                            ) {
                                TextButton(onClick = { color = theme }, modifier = Modifier.fillMaxSize()) {}
                            }
                        }
                    }
                }
            },
            confirmButton = {
                Button(onClick = {
                    viewModel.addSubject(name, code, examDate, color)
                    showAddSubject = false
                }) { Text("Save") }
            },
            dismissButton = { TextButton(onClick = { showAddSubject = false }) { Text("Cancel") } }
        )
    }

    // Add Topic Dialog
    if (showAddTopic) {
        var chapter by remember { mutableStateOf("") }
        var unit by remember { mutableStateOf("Core Unit") }
        var hoursText by remember { mutableStateOf("3.5") }
        var subjectId by remember { mutableStateOf(if (selectedSubjectId != "all") selectedSubjectId else study.subjects.firstOrNull()?.id.orEmpty()) }
        var weightage by remember { mutableStateOf(Weightage.A) }
        var difficulty by remember { mutableStateOf(Difficulty.MEDIUM) }

        AlertDialog(
            onDismissRequest = { showAddTopic = false },
            title = { Text("Add Syllabus Topic") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Row(modifier = Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        study.subjects.forEach { s ->
                            FilterChip(
                                selected = subjectId == s.id,
                                onClick = { subjectId = s.id },
                                label = { Text(s.code, style = MaterialTheme.typography.labelSmall) }
                            )
                        }
                    }
                    OutlinedTextField(value = chapter, onValueChange = { chapter = it }, label = { Text("Chapter / Topic Name") }, singleLine = true)
                    OutlinedTextField(value = unit, onValueChange = { unit = it }, label = { Text("Unit / Module") }, singleLine = true)
                    OutlinedTextField(value = hoursText, onValueChange = { hoursText = it }, label = { Text("Estimated Hours") }, singleLine = true)
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        Weightage.entries.forEach { w ->
                            FilterChip(selected = weightage == w, onClick = { weightage = w }, label = { Text("Cat ${w.name}") })
                        }
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        Difficulty.entries.forEach { d ->
                            FilterChip(selected = difficulty == d, onClick = { difficulty = d }, label = { Text(d.label) })
                        }
                    }
                }
            },
            confirmButton = {
                Button(onClick = {
                    viewModel.addTopic(
                        subjectId = subjectId,
                        unit = unit,
                        chapter = chapter,
                        hours = hoursText.toDoubleOrNull() ?: 3.0,
                        weightage = weightage,
                        difficulty = difficulty,
                        assignedDate = today
                    )
                    showAddTopic = false
                }) { Text("Add Topic") }
            },
            dismissButton = { TextButton(onClick = { showAddTopic = false }) { Text("Cancel") } }
        )
    }

    // Revision Rule Engine Dialog
    if (showRuleEngine) {
        val cfg = study.scheduleConfig
        var intervalsText by remember { mutableStateOf(cfg.defaultIntervals.joinToString(", ")) }
        var maxCapText by remember { mutableStateOf(cfg.maxRevisionsPerDay.toString()) }
        var tailText by remember { mutableStateOf(cfg.defaultTailIntervalDays.toString()) }
        var horizon by remember { mutableStateOf(cfg.defaultHorizonMode) }

        AlertDialog(
            onDismissRequest = { showRuleEngine = false },
            title = { Text("Spaced Repetition Rules") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    OutlinedTextField(
                        value = intervalsText,
                        onValueChange = { intervalsText = it },
                        label = { Text("Global Intervals (days, comma-separated)") },
                        singleLine = true
                    )
                    OutlinedTextField(
                        value = maxCapText,
                        onValueChange = { maxCapText = it },
                        label = { Text("Max Revisions Per Day Cap") },
                        singleLine = true
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        RevisionHorizonMode.entries.forEach { mode ->
                            FilterChip(
                                selected = horizon == mode,
                                onClick = { horizon = mode },
                                label = { Text(mode.label, style = MaterialTheme.typography.labelSmall) }
                            )
                        }
                    }
                    if (horizon == RevisionHorizonMode.UNTIL_EXAM) {
                        OutlinedTextField(
                            value = tailText,
                            onValueChange = { tailText = it },
                            label = { Text("Repeat Every N Days Until Exam") },
                            singleLine = true
                        )
                    }
                }
            },
            confirmButton = {
                Button(onClick = {
                    val parsed = intervalsText.split(",").mapNotNull { it.trim().toIntOrNull() }
                    viewModel.updateScheduleRules(
                        defaultIntervals = parsed,
                        maxPerDay = maxCapText.toIntOrNull() ?: 6,
                        horizonMode = horizon,
                        tailIntervalDays = tailText.toIntOrNull() ?: 15
                    )
                    showRuleEngine = false
                }) { Text("Apply Rules") }
            },
            dismissButton = { TextButton(onClick = { showRuleEngine = false }) { Text("Cancel") } }
        )
    }

    revisionTopic?.let { topic ->
        ConfidenceRevisionDialog(
            topic = topic,
            onDismiss = { revisionTopic = null },
            onLog = { conf ->
                viewModel.logRevisionConfidence(topic.id, conf)
                revisionTopic = null
            },
            onSnooze = { days ->
                viewModel.snoozeTopicRevision(topic.id, days)
                revisionTopic = null
            }
        )
    }
}
