package com.beliver.studio.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.Bookmark
import androidx.compose.material.icons.rounded.BookmarkBorder
import androidx.compose.material.icons.rounded.Flip
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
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
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateMapOf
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
import com.beliver.studio.model.MindMapNode
import com.beliver.studio.model.ResourceKind
import com.beliver.studio.model.StudyToolKind
import com.beliver.studio.viewmodel.StudyUiState
import com.beliver.studio.viewmodel.StudyViewModel

@Composable
fun StudyStudioScreen(
    uiState: StudyUiState,
    viewModel: StudyViewModel
) {
    var activeTab by remember { mutableStateOf("flashcards") } // flashcards, mcq, tools, exam

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(MaterialTheme.colorScheme.surface)
                .horizontalScroll(rememberScrollState())
                .padding(horizontal = 12.dp, vertical = 8.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            listOf(
                "flashcards" to "Flashcards",
                "mcq" to "MCQ Arena",
                "tools" to "AI Tools",
                "exam" to "Exam Studio Pro"
            ).forEach { (id, label) ->
                FilterChip(
                    selected = activeTab == id,
                    onClick = { activeTab = id },
                    label = { Text(label) }
                )
            }
        }

        when (activeTab) {
            "flashcards" -> FlashcardStudioPane(uiState, viewModel)
            "mcq" -> McqArenaPane(uiState, viewModel)
            "tools" -> StudyToolsStudioPane(uiState, viewModel)
            else -> ExamStudioProPane(uiState, viewModel)
        }
    }
}

@Composable
fun FlashcardStudioPane(uiState: StudyUiState, viewModel: StudyViewModel) {
    val decks = uiState.study.flashcards
    var selectedDeckId by remember(decks.size) { mutableStateOf(decks.firstOrNull()?.id.orEmpty()) }
    val deck = decks.firstOrNull { it.id == selectedDeckId } ?: decks.firstOrNull()
    var cardIndex by remember(deck?.id) { mutableIntStateOf(0) }
    var flipped by remember(deck?.id, cardIndex) { mutableStateOf(false) }
    var showAiDeckDialog by remember { mutableStateOf(false) }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text("Active Recall Flashcards (SM-2)", style = MaterialTheme.typography.titleMedium)
                Button(
                    onClick = { showAiDeckDialog = true },
                    contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp),
                    shape = RoundedCornerShape(10.dp)
                ) {
                    Icon(Icons.Rounded.AutoAwesome, contentDescription = null, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(4.dp))
                    Text("AI Deck")
                }
            }
        }

        item {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                decks.forEach { d ->
                    FilterChip(
                        selected = d.id == deck?.id,
                        onClick = { selectedDeckId = d.id },
                        label = { Text("${d.title} (${d.cards.size})", maxLines = 1, overflow = TextOverflow.Ellipsis) }
                    )
                }
            }
        }

        if (deck != null && deck.cards.isNotEmpty()) {
            val safeIdx = cardIndex.coerceIn(0, deck.cards.lastIndex)
            val card = deck.cards[safeIdx]

            item {
                Card(
                    shape = RoundedCornerShape(22.dp),
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                    modifier = Modifier
                        .fillMaxWidth()
                        .border(1.5.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.4f), RoundedCornerShape(22.dp))
                        .clickable { flipped = !flipped }
                ) {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(20.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(
                                text = card.keyConceptTag ?: "CARD ${safeIdx + 1}/${deck.cards.size}",
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.primary
                            )
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                                Icon(Icons.Rounded.Flip, contentDescription = null, modifier = Modifier.size(15.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
                                Text(
                                    if (flipped) "ANSWER" else "TAP TO REVEAL",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                        }

                        Text(
                            text = if (flipped) card.answer else card.question,
                            style = MaterialTheme.typography.titleLarge
                        )

                        if (flipped && !card.examTip.isNullOrBlank()) {
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(12.dp))
                                    .background(MaterialTheme.colorScheme.secondaryContainer)
                                    .padding(12.dp)
                            ) {
                                Text(
                                    "Examiner Tip: ${card.examTip}",
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = MaterialTheme.colorScheme.onSecondaryContainer
                                )
                            }
                        }

                        Text(
                            "Next Due: ${card.nextDueDate.ifBlank { "Today" }} · Ease ${card.easeFactor} · Reps ${card.repetitions}",
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                }
            }

            item {
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.fillMaxWidth()) {
                    listOf(
                        0 to ("Again" to Color(0xFFE11D48)),
                        3 to ("Hard" to Color(0xFFF59E0B)),
                        4 to ("Good" to MaterialTheme.colorScheme.primary),
                        5 to ("Easy" to Color(0xFF10B981))
                    ).forEach { (q, meta) ->
                        Button(
                            onClick = {
                                viewModel.rateFlashcard(deck.id, card.id, q)
                                flipped = false
                                cardIndex = (safeIdx + 1) % deck.cards.size
                            },
                            colors = ButtonDefaults.buttonColors(containerColor = meta.second),
                            contentPadding = PaddingValues(horizontal = 6.dp, vertical = 10.dp),
                            shape = RoundedCornerShape(12.dp),
                            modifier = Modifier.weight(1f)
                        ) {
                            Text(meta.first, style = MaterialTheme.typography.labelMedium)
                        }
                    }
                }
            }
        }
    }

    if (showAiDeckDialog) {
        var topic by remember { mutableStateOf("") }
        var source by remember { mutableStateOf("") }
        AlertDialog(
            onDismissRequest = { showAiDeckDialog = false },
            title = { Text("Generate AI Flashcards") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(value = topic, onValueChange = { topic = it }, label = { Text("Topic / Chapter") }, singleLine = true)
                    OutlinedTextField(value = source, onValueChange = { source = it }, label = { Text("Optional Source Excerpt") }, minLines = 3)
                }
            },
            confirmButton = {
                Button(
                    enabled = !uiState.aiBusy && topic.isNotBlank(),
                    onClick = {
                        viewModel.generateAiFlashcards(topic, uiState.study.subjects.firstOrNull()?.id.orEmpty(), source)
                        showAiDeckDialog = false
                    }
                ) { Text("Generate") }
            },
            dismissButton = { TextButton(onClick = { showAiDeckDialog = false }) { Text("Cancel") } }
        )
    }
}

@Composable
fun McqArenaPane(uiState: StudyUiState, viewModel: StudyViewModel) {
    val decks = uiState.study.mcqs
    var selectedDeckId by remember(decks.size) { mutableStateOf(decks.firstOrNull()?.id.orEmpty()) }
    val deck = decks.firstOrNull { it.id == selectedDeckId } ?: decks.firstOrNull()
    var showAiDialog by remember { mutableStateOf(false) }

    val attempted = deck?.questions?.count { it.selectedOption != null } ?: 0
    val correct = deck?.questions?.count { it.selectedOption == it.correctAnswer } ?: 0

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column {
                    Text("MCQ & Caselet Arena", style = MaterialTheme.typography.titleMedium)
                    Text("Score: $correct / $attempted attempted", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.secondary)
                }
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    if (deck != null) {
                        IconButton(onClick = { viewModel.resetMcqDeck(deck.id) }) {
                            Icon(Icons.Rounded.Refresh, contentDescription = "Reset")
                        }
                    }
                    Button(
                        onClick = { showAiDialog = true },
                        contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp),
                        shape = RoundedCornerShape(10.dp)
                    ) {
                        Icon(Icons.Rounded.AutoAwesome, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(4.dp))
                        Text("AI Caselets")
                    }
                }
            }
        }

        if (deck != null) {
            items(deck.questions, key = { it.id }) { q ->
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
                            verticalAlignment = Alignment.Top
                        ) {
                            if (q.caseScenario.isNotBlank()) {
                                Text(
                                    q.caseScenario,
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    modifier = Modifier.weight(1f)
                                )
                            } else {
                                Spacer(Modifier.weight(1f))
                            }
                            IconButton(onClick = { viewModel.toggleMcqBookmark(deck.id, q.id) }) {
                                Icon(
                                    if (q.bookmarked) Icons.Rounded.Bookmark else Icons.Rounded.BookmarkBorder,
                                    contentDescription = "Bookmark",
                                    tint = if (q.bookmarked) Color(0xFFF59E0B) else MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                        }

                        Text(q.question, style = MaterialTheme.typography.titleMedium)

                        q.options.forEach { opt ->
                            val isSelected = q.selectedOption == opt
                            val isCorrect = opt == q.correctAnswer
                            val bg = when {
                                q.selectedOption == null -> MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.45f)
                                isCorrect -> Color(0xFF10B981).copy(alpha = 0.22f)
                                isSelected && !isCorrect -> Color(0xFFE11D48).copy(alpha = 0.22f)
                                else -> MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.35f)
                            }
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(12.dp))
                                    .background(bg)
                                    .clickable { viewModel.selectMcqAnswer(deck.id, q.id, opt) }
                                    .padding(12.dp)
                            ) {
                                Text(opt, style = MaterialTheme.typography.bodyMedium)
                            }
                        }

                        if (q.selectedOption != null && q.explanation.isNotBlank()) {
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(12.dp))
                                    .background(MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.45f))
                                    .padding(12.dp)
                            ) {
                                Text("Explanation: ${q.explanation}", style = MaterialTheme.typography.bodyMedium)
                            }
                        }
                    }
                }
            }
        }
    }

    if (showAiDialog) {
        var topic by remember { mutableStateOf("") }
        var source by remember { mutableStateOf("") }
        AlertDialog(
            onDismissRequest = { showAiDialog = false },
            title = { Text("Generate AI Caselet MCQs") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(value = topic, onValueChange = { topic = it }, label = { Text("Topic / Provision") }, singleLine = true)
                    OutlinedTextField(value = source, onValueChange = { source = it }, label = { Text("Optional Source Text") }, minLines = 3)
                }
            },
            confirmButton = {
                Button(
                    enabled = !uiState.aiBusy && topic.isNotBlank(),
                    onClick = {
                        viewModel.generateAiMcqs(topic, uiState.study.subjects.firstOrNull()?.id.orEmpty(), source)
                        showAiDialog = false
                    }
                ) { Text("Generate") }
            },
            dismissButton = { TextButton(onClick = { showAiDialog = false }) { Text("Cancel") } }
        )
    }
}

@Composable
private fun StudyToolsStudioPane(uiState: StudyUiState, viewModel: StudyViewModel) {
    val artifacts = uiState.study.resources.filter { it.kind == ResourceKind.STUDY_TOOL && it.studyToolPayload != null }
    var topic by remember { mutableStateOf("") }
    var source by remember { mutableStateOf("") }
    var selectedTool by remember { mutableStateOf(StudyToolKind.CHEATSHEET) }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        item {
            Card(
                shape = RoundedCornerShape(18.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                modifier = Modifier
                    .fillMaxWidth()
                    .border(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.4f), RoundedCornerShape(18.dp))
            ) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text("AI Study Artifact Generator", style = MaterialTheme.typography.titleMedium)
                    Row(
                        modifier = Modifier.horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        StudyToolKind.entries.forEach { k ->
                            FilterChip(selected = selectedTool == k, onClick = { selectedTool = k }, label = { Text(k.label) })
                        }
                    }
                    OutlinedTextField(value = topic, onValueChange = { topic = it }, label = { Text("Topic or Chapter") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                    OutlinedTextField(value = source, onValueChange = { source = it }, label = { Text("Optional Grounding Notes") }, minLines = 2, modifier = Modifier.fillMaxWidth())
                    Button(
                        enabled = !uiState.aiBusy && topic.isNotBlank(),
                        onClick = {
                            viewModel.generateAiStudyTool(selectedTool, topic, uiState.study.subjects.firstOrNull()?.id.orEmpty(), source)
                            topic = ""
                        },
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Icon(Icons.Rounded.AutoAwesome, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(6.dp))
                        Text(if (uiState.aiBusy) "Synthesizing..." else "Generate ${selectedTool.label}")
                    }
                }
            }
        }

        items(artifacts, key = { it.id }) { res ->
            val payload = res.studyToolPayload!!
            Card(
                shape = RoundedCornerShape(16.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                modifier = Modifier
                    .fillMaxWidth()
                    .border(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.4f), RoundedCornerShape(16.dp))
            ) {
                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(res.title, style = MaterialTheme.typography.titleMedium)
                    if (payload.summary.isNotBlank()) {
                        Text(payload.summary, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    payload.cheatSheetSections.forEach { s ->
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(10.dp))
                                .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.45f))
                                .padding(10.dp),
                            verticalArrangement = Arrangement.spacedBy(4.dp)
                        ) {
                            Text(s.heading, style = MaterialTheme.typography.titleMedium)
                            if (s.formulaOrRule.isNotBlank()) Text(s.formulaOrRule, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.primary)
                            s.points.forEach { Text("• $it", style = MaterialTheme.typography.bodyMedium) }
                            if (s.trapAlert.isNotBlank()) Text("Trap: ${s.trapAlert}", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.error)
                        }
                    }
                    payload.slides.forEachIndexed { i, sl ->
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(10.dp))
                                .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.45f))
                                .padding(10.dp)
                        ) {
                            Text("Slide ${i + 1}: ${sl.title}", style = MaterialTheme.typography.titleMedium)
                            sl.bullets.forEach { Text("• $it", style = MaterialTheme.typography.bodyMedium) }
                        }
                    }
                    payload.mindMapRoot?.let { root ->
                        MindMapTreeNodeView(root, depth = 0)
                    }
                    payload.quizItems.forEachIndexed { i, qi ->
                        Text("${i + 1}. ${qi.prompt}", style = MaterialTheme.typography.labelMedium)
                    }
                }
            }
        }
    }
}

@Composable
private fun MindMapTreeNodeView(node: MindMapNode, depth: Int) {
    Column(modifier = Modifier.padding(start = (depth * 14).dp, top = 4.dp)) {
        Text(
            text = if (depth == 0) node.label else "↳ ${node.label}",
            style = if (depth == 0) MaterialTheme.typography.titleMedium else MaterialTheme.typography.labelMedium,
            color = if (depth == 0) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurface
        )
        if (node.summary.isNotBlank()) {
            Text(node.summary, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        node.children.forEach { child -> MindMapTreeNodeView(child, depth + 1) }
    }
}

@Composable
private fun ExamStudioProPane(uiState: StudyUiState, viewModel: StudyViewModel) {
    val subjects = uiState.study.subjects
    var selectedSubjectId by remember(subjects.size) { mutableStateOf(subjects.firstOrNull()?.id.orEmpty()) }
    var marks by remember { mutableIntStateOf(40) }
    val answers = remember(uiState.activeExamPaper?.id) { mutableStateMapOf<String, String>() }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        item {
            Card(
                shape = RoundedCornerShape(18.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                modifier = Modifier
                    .fillMaxWidth()
                    .border(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.4f), RoundedCornerShape(18.dp))
            ) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text("Exam Studio Pro · Mock Paper & Rubric Grader", style = MaterialTheme.typography.titleMedium)
                    Row(modifier = Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        subjects.forEach { s ->
                            FilterChip(selected = selectedSubjectId == s.id, onClick = { selectedSubjectId = s.id }, label = { Text(s.code) })
                        }
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        listOf(25, 40, 100).forEach { m ->
                            FilterChip(selected = marks == m, onClick = { marks = m }, label = { Text("$m Marks") })
                        }
                    }
                    Button(
                        enabled = !uiState.aiBusy,
                        onClick = { viewModel.synthesizeMockExam(selectedSubjectId, marks = marks, durationMins = marks * 2) },
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Icon(Icons.Rounded.AutoAwesome, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(6.dp))
                        Text(if (uiState.aiBusy) "Synthesizing Paper..." else "Stage 1: Synthesize Mock Paper")
                    }
                }
            }
        }

        uiState.activeExamPaper?.let { paper ->
            item {
                Text("${paper.title} (${paper.totalMarks} Marks · ${paper.durationMinutes} mins)", style = MaterialTheme.typography.titleMedium)
            }
            items(paper.questions, key = { it.id }) { q ->
                Card(
                    shape = RoundedCornerShape(16.dp),
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text("${q.number} (${q.marks} Marks)", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.primary)
                        Text(q.prompt, style = MaterialTheme.typography.bodyMedium)
                        OutlinedTextField(
                            value = answers[q.id].orEmpty(),
                            onValueChange = { answers[q.id] = it },
                            label = { Text("Write your exam answer & working notes") },
                            minLines = 4,
                            modifier = Modifier.fillMaxWidth()
                        )
                    }
                }
            }
            item {
                Button(
                    enabled = !uiState.aiBusy,
                    onClick = { viewModel.evaluateMockExam(answers.toMap()) },
                    colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.secondary),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text(if (uiState.aiBusy) "Chief Examiner Grading..." else "Stage 2: Submit for Step-Wise AI Evaluation")
                }
            }
        }

        uiState.activeExamEvaluation?.let { eval ->
            item {
                Card(
                    shape = RoundedCornerShape(18.dp),
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.45f)),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text(
                            "Evaluation Score: ${eval.totalScore}/${eval.totalMarks} (${eval.percentage}%)",
                            style = MaterialTheme.typography.titleLarge,
                            fontWeight = FontWeight.ExtraBold
                        )
                        Text(eval.rankerVerdict, style = MaterialTheme.typography.bodyMedium)
                        eval.questionFeedback.forEach { fb ->
                            Text("• ${fb.questionId}: ${fb.score}/${fb.maxMarks} — ${fb.feedback}", style = MaterialTheme.typography.bodyMedium)
                        }
                    }
                }
            }
        }
    }
}
