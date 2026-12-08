package com.beliver.studio.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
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
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.ArrowBack
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.Brush
import androidx.compose.material.icons.rounded.History
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.PushPin
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Star
import androidx.compose.material.icons.rounded.Stop
import androidx.compose.material.icons.rounded.VolumeUp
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
import androidx.compose.runtime.collectAsState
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
import com.beliver.studio.model.NoteReviewStage
import com.beliver.studio.model.PaperStyle
import com.beliver.studio.viewmodel.StudyUiState
import com.beliver.studio.viewmodel.StudyViewModel

@Composable
fun NotesScreen(
    uiState: StudyUiState,
    viewModel: StudyViewModel
) {
    val study = uiState.study
    var activeNoteId by remember { mutableStateOf<String?>(null) }
    var openA4ForNoteId by remember { mutableStateOf<String?>(null) }
    var search by remember { mutableStateOf("") }
    var filterMode by remember { mutableStateOf("active") } // active, starred, archived
    var showAiGenDialog by remember { mutableStateOf(false) }

    val isSpeaking by viewModel.ttsController.isSpeaking.collectAsState()
    val speechRate by viewModel.ttsController.speechRate.collectAsState()

    // Full-screen A4 Drafting Studio for selected note
    if (openA4ForNoteId != null) {
        val note = study.notes.firstOrNull { it.id == openA4ForNoteId }
        A4DraftingStudioPane(
            noteId = openA4ForNoteId!!,
            title = note?.title ?: "A4 Drafting Sheet",
            uiState = uiState,
            viewModel = viewModel,
            onBack = { openA4ForNoteId = null }
        )
        return
    }

    // Full-screen Rich Note Editor
    val editingNote = activeNoteId?.let { id -> study.notes.firstOrNull { it.id == id } }
    if (editingNote != null) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .background(MaterialTheme.colorScheme.background)
        ) {
            // Editor Top Controls
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(MaterialTheme.colorScheme.surface)
                    .padding(horizontal = 8.dp, vertical = 6.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    IconButton(onClick = {
                        viewModel.ttsController.stop()
                        activeNoteId = null
                    }) {
                        Icon(Icons.Rounded.ArrowBack, contentDescription = "Back to Notes")
                    }
                    Text("Smart Note", style = MaterialTheme.typography.titleMedium)
                }
                Row(verticalAlignment = Alignment.CenterVertically) {
                    IconButton(onClick = { viewModel.updateNote(editingNote.id, starred = !editingNote.starred) }) {
                        Icon(
                            Icons.Rounded.Star,
                            contentDescription = "Star",
                            tint = if (editingNote.starred) Color(0xFFF59E0B) else MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                    IconButton(onClick = { viewModel.saveNoteSnapshot(editingNote.id) }) {
                        Icon(Icons.Rounded.History, contentDescription = "Save Snapshot")
                    }
                    OutlinedButton(
                        onClick = { openA4ForNoteId = editingNote.id },
                        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp),
                        shape = RoundedCornerShape(10.dp)
                    ) {
                        Icon(Icons.Rounded.Brush, contentDescription = null, modifier = Modifier.size(15.dp))
                        Spacer(Modifier.width(4.dp))
                        Text("A4 Sheet", style = MaterialTheme.typography.labelSmall)
                    }
                }
            }

            // Native Android TTS Playback Control Bar
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.5f))
                    .padding(horizontal = 12.dp, vertical = 6.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Icon(Icons.Rounded.VolumeUp, contentDescription = null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(18.dp))
                    Text("Audio Revision TTS", style = MaterialTheme.typography.labelMedium)
                }
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    listOf(0.85f to "0.85x", 1.0f to "1.0x", 1.35f to "1.35x").forEach { (rate, lbl) ->
                        FilterChip(
                            selected = speechRate == rate,
                            onClick = { viewModel.ttsController.setRate(rate) },
                            label = { Text(lbl, style = MaterialTheme.typography.labelSmall) }
                        )
                    }
                    IconButton(onClick = {
                        if (isSpeaking) viewModel.ttsController.stop()
                        else viewModel.ttsController.speak("${editingNote.title}. ${editingNote.plainText}")
                    }) {
                        Icon(
                            imageVector = if (isSpeaking) Icons.Rounded.Stop else Icons.Rounded.PlayArrow,
                            contentDescription = "Play or Stop TTS",
                            tint = MaterialTheme.colorScheme.primary
                        )
                    }
                }
            }

            // Paper Style & Review Stage Strip
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState())
                    .padding(horizontal = 12.dp, vertical = 6.dp),
                horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                FilterChip(
                    selected = true,
                    onClick = {
                        val nextStage = when (editingNote.reviewStage) {
                            NoteReviewStage.UNREAD -> NoteReviewStage.REVISED
                            NoteReviewStage.REVISED -> NoteReviewStage.MASTERED
                            NoteReviewStage.MASTERED -> NoteReviewStage.UNREAD
                        }
                        viewModel.updateNote(editingNote.id, reviewStage = nextStage)
                    },
                    label = { Text("Stage: ${editingNote.reviewStage.label}", style = MaterialTheme.typography.labelSmall) }
                )
                PaperStyle.entries.forEach { style ->
                    FilterChip(
                        selected = editingNote.paperStyle == style,
                        onClick = { viewModel.updateNote(editingNote.id, paperStyle = style) },
                        label = { Text(style.label, style = MaterialTheme.typography.labelSmall) }
                    )
                }
            }

            // Note Title & Content Editor
            Column(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth()
                    .padding(14.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                OutlinedTextField(
                    value = editingNote.title,
                    onValueChange = { viewModel.updateNote(editingNote.id, title = it) },
                    label = { Text("Note Title") },
                    singleLine = true,
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.fillMaxWidth()
                )
                OutlinedTextField(
                    value = editingNote.plainText,
                    onValueChange = { viewModel.updateNote(editingNote.id, plainText = it) },
                    label = { Text("Study Notes (${editingNote.paperStyle.label})") },
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxWidth()
                )
                if (editingNote.snapshots.isNotEmpty()) {
                    Text(
                        "${editingNote.snapshots.size} saved version snapshots on device",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }
        }
        return
    }

    // Notes Library List View
    val filteredNotes = remember(study.notes, search, filterMode) {
        study.notes.filter { n ->
            val matchesBucket = when (filterMode) {
                "starred" -> !n.trashed && n.starred
                "archived" -> !n.trashed && n.archived
                else -> !n.trashed && !n.archived
            }
            val matchesQuery = search.isBlank() ||
                n.title.contains(search, ignoreCase = true) ||
                n.plainText.contains(search, ignoreCase = true)
            matchesBucket && matchesQuery
        }.sortedWith(compareByDescending<com.beliver.studio.model.StudyNote> { it.pinned }.thenByDescending { it.updatedAt })
    }

    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        item {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column {
                        Text("Smart Notes & A4 Studio", style = MaterialTheme.typography.titleLarge)
                        Text(
                            "${study.notes.count { !it.trashed }} active notes · ${study.a4Sheets.size} A4 drafting sheets",
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        OutlinedButton(
                            onClick = { showAiGenDialog = true },
                            contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp),
                            shape = RoundedCornerShape(12.dp)
                        ) {
                            Icon(Icons.Rounded.AutoAwesome, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(4.dp))
                            Text("AI Note")
                        }
                        Button(
                            onClick = {
                                val newId = viewModel.addNote("New Study Note", "", study.subjects.firstOrNull()?.id.orEmpty())
                                activeNoteId = newId
                            },
                            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp),
                            shape = RoundedCornerShape(12.dp)
                        ) {
                            Icon(Icons.Rounded.Add, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(4.dp))
                            Text("New")
                        }
                    }
                }

                OutlinedTextField(
                    value = search,
                    onValueChange = { search = it },
                    leadingIcon = { Icon(Icons.Rounded.Search, contentDescription = null) },
                    placeholder = { Text("Search notes, section numbers, mnemonics...") },
                    singleLine = true,
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.fillMaxWidth()
                )

                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    listOf("active" to "Active", "starred" to "Starred", "archived" to "Archived").forEach { (k, lbl) ->
                        FilterChip(selected = filterMode == k, onClick = { filterMode = k }, label = { Text(lbl) })
                    }
                }
            }
        }

        items(filteredNotes, key = { it.id }) { note ->
            val subject = study.subjects.firstOrNull { it.id == note.subjectId }
            Card(
                shape = RoundedCornerShape(16.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                modifier = Modifier
                    .fillMaxWidth()
                    .border(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.4f), RoundedCornerShape(16.dp))
                    .clickable { activeNoteId = note.id }
            ) {
                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            note.title,
                            style = MaterialTheme.typography.titleMedium,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.weight(1f)
                        )
                        Row {
                            IconButton(onClick = { viewModel.updateNote(note.id, pinned = !note.pinned) }) {
                                Icon(
                                    Icons.Rounded.PushPin,
                                    contentDescription = "Pin",
                                    modifier = Modifier.size(18.dp),
                                    tint = if (note.pinned) MaterialTheme.colorScheme.secondary else MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                            IconButton(onClick = { openA4ForNoteId = note.id }) {
                                Icon(
                                    Icons.Rounded.Brush,
                                    contentDescription = "Open A4 Sheet",
                                    modifier = Modifier.size(18.dp),
                                    tint = MaterialTheme.colorScheme.primary
                                )
                            }
                        }
                    }
                    Text(
                        note.plainText.ifBlank { "Tap to write or launch A4 Drafting Sheet..." },
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 3,
                        overflow = TextOverflow.Ellipsis
                    )
                    Text(
                        "${subject?.code ?: "GENERAL"} · ${note.paperStyle.label} · ${note.reviewStage.label}",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.primary
                    )
                }
            }
        }
    }

    if (showAiGenDialog) {
        var topicTitle by remember { mutableStateOf("") }
        var extraContext by remember { mutableStateOf("") }
        var subjectId by remember { mutableStateOf(study.subjects.firstOrNull()?.id.orEmpty()) }

        AlertDialog(
            onDismissRequest = { showAiGenDialog = false },
            title = { Text("AI Master Notes Architect") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    OutlinedTextField(value = topicTitle, onValueChange = { topicTitle = it }, label = { Text("Topic / Standard / Section") }, singleLine = true)
                    OutlinedTextField(value = extraContext, onValueChange = { extraContext = it }, label = { Text("Optional Source Text or Focus Areas") }, minLines = 3)
                }
            },
            confirmButton = {
                Button(
                    enabled = !uiState.aiBusy && topicTitle.isNotBlank(),
                    onClick = {
                        viewModel.generateAiMasterNote(topicTitle, subjectId, extraContext)
                        showAiGenDialog = false
                    }
                ) { Text(if (uiState.aiBusy) "Generating..." else "Generate Note") }
            },
            dismissButton = { TextButton(onClick = { showAiGenDialog = false }) { Text("Cancel") } }
        )
    }
}
