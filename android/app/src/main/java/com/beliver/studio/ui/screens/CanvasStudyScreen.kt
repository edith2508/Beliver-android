package com.beliver.studio.ui.screens

import android.annotation.SuppressLint
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.webkit.WebViewClient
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
import androidx.compose.foundation.layout.fillMaxHeight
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
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material.icons.rounded.Flag
import androidx.compose.material.icons.rounded.RadioButtonUnchecked
import androidx.compose.material.icons.rounded.Splitscreen
import androidx.compose.material.icons.rounded.StickyNote2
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
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import com.beliver.studio.model.CanvasTab
import com.beliver.studio.model.CanvasTabKind
import com.beliver.studio.viewmodel.StudyUiState
import com.beliver.studio.viewmodel.StudyViewModel

@Composable
fun CanvasStudyScreen(
    uiState: StudyUiState,
    viewModel: StudyViewModel
) {
    val ws = uiState.study.canvasWorkspace
    var subMode by remember { mutableStateOf("stage") } // stage, quests, board
    var showLaunchDialog by remember { mutableStateOf(false) }
    var showAddStickyDialog by remember { mutableStateOf(false) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
    ) {
        // Canvas Workspace Bar
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(MaterialTheme.colorScheme.surface)
                .padding(horizontal = 12.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                FilterChip(selected = subMode == "stage", onClick = { subMode = "stage" }, label = { Text("Stage (${ws.tabs.size})") })
                FilterChip(selected = subMode == "quests", onClick = { subMode = "quests" }, label = { Text("Quests") })
                FilterChip(selected = subMode == "board", onClick = { subMode = "board" }, label = { Text("Board") })
            }
            Row(verticalAlignment = Alignment.CenterVertically) {
                if (subMode == "stage" && ws.tabs.size >= 2) {
                    IconButton(onClick = { viewModel.toggleCanvasSplitMode() }) {
                        Icon(
                            Icons.Rounded.Splitscreen,
                            contentDescription = "Toggle Split View",
                            tint = if (ws.splitMode) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                }
                IconButton(onClick = {
                    if (subMode == "board") showAddStickyDialog = true else showLaunchDialog = true
                }) {
                    Icon(Icons.Rounded.Add, contentDescription = "Open Pane or Add Sticky")
                }
            }
        }

        when (subMode) {
            "quests" -> {
                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(16.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    items(ws.quests, key = { it.id }) { quest ->
                        val done = quest.steps.count { it.completed }
                        Card(
                            shape = RoundedCornerShape(16.dp),
                            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                            modifier = Modifier
                                .fillMaxWidth()
                                .border(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.4f), RoundedCornerShape(16.dp))
                        ) {
                            Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    Icon(Icons.Rounded.Flag, contentDescription = null, tint = MaterialTheme.colorScheme.secondary)
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(quest.title, style = MaterialTheme.typography.titleMedium)
                                        Text("$done/${quest.steps.size} steps completed", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                    }
                                }
                                quest.steps.forEach { step ->
                                    Row(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .clip(RoundedCornerShape(10.dp))
                                            .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.45f))
                                            .clickable {
                                                viewModel.openCanvasTab(step.title, step.targetKind, step.entityId, subjectId = quest.subjectId)
                                                subMode = "stage"
                                            }
                                            .padding(8.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                                    ) {
                                        IconButton(
                                            onClick = { viewModel.toggleQuestStep(quest.id, step.id) },
                                            modifier = Modifier.size(30.dp)
                                        ) {
                                            Icon(
                                                imageVector = if (step.completed) Icons.Rounded.CheckCircle else Icons.Rounded.RadioButtonUnchecked,
                                                contentDescription = "Complete Step",
                                                tint = if (step.completed) MaterialTheme.colorScheme.secondary else MaterialTheme.colorScheme.onSurfaceVariant
                                            )
                                        }
                                        Column(modifier = Modifier.weight(1f)) {
                                            Text(step.title, style = MaterialTheme.typography.bodyMedium)
                                            Text("${step.targetKind.label} · ${step.durationMins}m", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }

            "board" -> {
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
                            Text("Spatial Concept Board", style = MaterialTheme.typography.titleMedium)
                            Button(onClick = { showAddStickyDialog = true }, shape = RoundedCornerShape(10.dp)) {
                                Icon(Icons.Rounded.StickyNote2, contentDescription = null, modifier = Modifier.size(16.dp))
                                Spacer(Modifier.width(4.dp))
                                Text("Add Sticky")
                            }
                        }
                    }
                    items(ws.stickies, key = { it.id }) { sticky ->
                        Card(
                            shape = RoundedCornerShape(16.dp),
                            colors = CardDefaults.cardColors(containerColor = Color(sticky.colorHex)),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Text(sticky.title, style = MaterialTheme.typography.titleMedium, color = Color(0xFF0F172A))
                                    IconButton(onClick = { viewModel.deleteSpatialSticky(sticky.id) }) {
                                        Icon(Icons.Rounded.Delete, contentDescription = "Delete", tint = Color(0xFF334155))
                                    }
                                }
                                Text(sticky.body, style = MaterialTheme.typography.bodyMedium, color = Color(0xFF1E293B))
                            }
                        }
                    }
                }
            }

            else -> {
                // Tab Strip
                if (ws.tabs.isNotEmpty()) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .horizontalScroll(rememberScrollState())
                            .padding(horizontal = 10.dp, vertical = 6.dp),
                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        ws.tabs.forEach { tab ->
                            val isActive = tab.id == ws.activeTabId
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                modifier = Modifier
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(
                                        if (isActive) MaterialTheme.colorScheme.primaryContainer
                                        else MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.55f)
                                    )
                                    .clickable { viewModel.setActiveCanvasTab(tab.id) }
                                    .padding(start = 10.dp, end = 4.dp, top = 4.dp, bottom = 4.dp)
                            ) {
                                Text(
                                    tab.title,
                                    style = MaterialTheme.typography.labelMedium,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                    color = if (isActive) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurface
                                )
                                IconButton(
                                    onClick = { viewModel.closeCanvasTab(tab.id) },
                                    modifier = Modifier.size(24.dp)
                                ) {
                                    Icon(Icons.Rounded.Close, contentDescription = "Close Tab", modifier = Modifier.size(14.dp))
                                }
                            }
                        }
                    }
                }

                val primaryTab = ws.tabs.firstOrNull { it.id == ws.activeTabId } ?: ws.tabs.firstOrNull()
                val secondaryTab = ws.tabs.firstOrNull { it.id == ws.secondaryTabId && it.id != primaryTab?.id }

                if (primaryTab == null) {
                    Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                        Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            Text("Canvas Launchpad", style = MaterialTheme.typography.titleLarge)
                            Text("Open any Note, A4 Sheet, Video, or Deck side by side.", color = MaterialTheme.colorScheme.onSurfaceVariant)
                            Button(onClick = { showLaunchDialog = true }) { Text("Open Study Pane") }
                        }
                    }
                } else if (ws.splitMode && secondaryTab != null) {
                    Column(modifier = Modifier.fillMaxSize()) {
                        Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
                            CanvasPaneRenderer(primaryTab, uiState, viewModel)
                        }
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(3.dp)
                                .background(MaterialTheme.colorScheme.primary)
                        )
                        Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
                            CanvasPaneRenderer(secondaryTab, uiState, viewModel)
                        }
                    }
                } else {
                    Box(modifier = Modifier.fillMaxSize()) {
                        CanvasPaneRenderer(primaryTab, uiState, viewModel)
                    }
                }
            }
        }
    }

    if (showLaunchDialog) {
        AlertDialog(
            onDismissRequest = { showLaunchDialog = false },
            title = { Text("Open in Canvas Studies") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    uiState.study.notes.filter { !it.trashed }.take(3).forEach { n ->
                        OutlinedButton(
                            onClick = {
                                viewModel.openCanvasTab(n.title, CanvasTabKind.NOTE, n.id, subjectId = n.subjectId)
                                showLaunchDialog = false
                            },
                            modifier = Modifier.fillMaxWidth()
                        ) { Text("Note: ${n.title}", maxLines = 1, overflow = TextOverflow.Ellipsis) }
                    }
                    uiState.study.resources.take(3).forEach { r ->
                        OutlinedButton(
                            onClick = {
                                val kind = if (r.kind.name == "YOUTUBE") CanvasTabKind.YOUTUBE else CanvasTabKind.RESOURCE
                                viewModel.openCanvasTab(r.title, kind, r.id, url = r.url, subjectId = r.subjectId)
                                showLaunchDialog = false
                            },
                            modifier = Modifier.fillMaxWidth()
                        ) { Text("${r.kind.label}: ${r.title}", maxLines = 1, overflow = TextOverflow.Ellipsis) }
                    }
                    uiState.study.flashcards.take(2).forEach { fc ->
                        OutlinedButton(
                            onClick = {
                                viewModel.openCanvasTab(fc.title, CanvasTabKind.FLASHCARDS, fc.id, subjectId = fc.subjectId)
                                showLaunchDialog = false
                            },
                            modifier = Modifier.fillMaxWidth()
                        ) { Text("Flashcards: ${fc.title}", maxLines = 1, overflow = TextOverflow.Ellipsis) }
                    }
                }
            },
            confirmButton = { TextButton(onClick = { showLaunchDialog = false }) { Text("Close") } }
        )
    }

    if (showAddStickyDialog) {
        var title by remember { mutableStateOf("") }
        var body by remember { mutableStateOf("") }
        var color by remember { mutableLongStateOf(0xFFFEF08A) }

        AlertDialog(
            onDismissRequest = { showAddStickyDialog = false },
            title = { Text("Pin Spatial Sticky") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(value = title, onValueChange = { title = it }, label = { Text("Headline") }, singleLine = true)
                    OutlinedTextField(value = body, onValueChange = { body = it }, label = { Text("Key Concept / Formula") }, minLines = 3)
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        listOf(0xFFFEF08A to "Yellow", 0xFFBBF7D0 to "Mint", 0xFFBAE6FD to "Sky", 0xFFFECDD3 to "Rose").forEach { (hex, lbl) ->
                            FilterChip(selected = color == hex, onClick = { color = hex }, label = { Text(lbl) })
                        }
                    }
                }
            },
            confirmButton = {
                Button(onClick = {
                    viewModel.addSpatialSticky(title, body, color)
                    showAddStickyDialog = false
                }) { Text("Pin") }
            },
            dismissButton = { TextButton(onClick = { showAddStickyDialog = false }) { Text("Cancel") } }
        )
    }
}

@SuppressLint("SetJavaScriptEnabled")
@Composable
private fun CanvasPaneRenderer(
    tab: CanvasTab,
    uiState: StudyUiState,
    viewModel: StudyViewModel
) {
    when (tab.kind) {
        CanvasTabKind.NOTE -> {
            val note = uiState.study.notes.firstOrNull { it.id == tab.entityId }
            if (note != null) {
                Column(modifier = Modifier.fillMaxSize().padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = note.title,
                        onValueChange = { viewModel.updateNote(note.id, title = it) },
                        label = { Text("Note Title") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                    OutlinedTextField(
                        value = note.plainText,
                        onValueChange = { viewModel.updateNote(note.id, plainText = it) },
                        label = { Text("Live Study Note") },
                        modifier = Modifier.weight(1f).fillMaxWidth()
                    )
                }
            }
        }
        CanvasTabKind.A4 -> {
            A4DraftingStudioPane(
                noteId = tab.entityId.ifBlank { "canvas-a4" },
                title = tab.title,
                uiState = uiState,
                viewModel = viewModel
            )
        }
        CanvasTabKind.YOUTUBE, CanvasTabKind.RESOURCE -> {
            val targetUrl = tab.url.ifBlank {
                uiState.study.resources.firstOrNull { it.id == tab.entityId }?.url.orEmpty()
            }
            if (targetUrl.startsWith("http://") || targetUrl.startsWith("https://")) {
                AndroidView(
                    modifier = Modifier.fillMaxSize(),
                    factory = { ctx ->
                        WebView(ctx).apply {
                            settings.javaScriptEnabled = true
                            settings.domStorageEnabled = true
                            webViewClient = WebViewClient()
                            webChromeClient = WebChromeClient()
                            loadUrl(targetUrl)
                        }
                    }
                )
            } else {
                val res = uiState.study.resources.firstOrNull { it.id == tab.entityId }
                Column(modifier = Modifier.fillMaxSize().padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(res?.title ?: tab.title, style = MaterialTheme.typography.titleLarge)
                    res?.studyToolPayload?.let { payload ->
                        Text(payload.summary, style = MaterialTheme.typography.bodyMedium)
                        payload.cheatSheetSections.forEach { sec ->
                            Text("• ${sec.heading}: ${sec.formulaOrRule}", style = MaterialTheme.typography.bodyMedium)
                        }
                    } ?: Text("Attach a web/YouTube URL or inspect local file from Resource Vault.", color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
        }
        CanvasTabKind.FLASHCARDS -> {
            FlashcardStudioPane(uiState = uiState, viewModel = viewModel)
        }
        CanvasTabKind.MCQ -> {
            McqArenaPane(uiState = uiState, viewModel = viewModel)
        }
        CanvasTabKind.BOARD -> {
            Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                Text("Switch to Board tab above to manage Spatial Stickies.")
            }
        }
    }
}
