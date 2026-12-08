package com.beliver.studio.ui.screens

import android.content.Intent
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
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
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material.icons.rounded.Description
import androidx.compose.material.icons.rounded.FolderOpen
import androidx.compose.material.icons.rounded.Link
import androidx.compose.material.icons.rounded.OpenInNew
import androidx.compose.material.icons.rounded.PlayCircle
import androidx.compose.material.icons.rounded.PushPin
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.SmartToy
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
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.beliver.studio.model.CanvasTabKind
import com.beliver.studio.model.ResourceKind
import com.beliver.studio.model.StudyResource
import com.beliver.studio.viewmodel.StudyUiState
import com.beliver.studio.viewmodel.StudyViewModel

@Composable
fun ResourceLibraryScreen(
    uiState: StudyUiState,
    viewModel: StudyViewModel
) {
    val context = LocalContext.current
    val study = uiState.study
    var searchQuery by remember { mutableStateOf("") }
    var selectedKind by remember { mutableStateOf<ResourceKind?>(null) }
    var showAddDialog by remember { mutableStateOf(false) }
    var inspectResource by remember { mutableStateOf<StudyResource?>(null) }

    val documentPicker = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenDocument()
    ) { uri: Uri? ->
        if (uri != null) {
            runCatching {
                context.contentResolver.takePersistableUriPermission(
                    uri,
                    Intent.FLAG_GRANT_READ_URI_PERMISSION
                )
            }
            val name = uri.lastPathSegment?.substringAfterLast('/') ?: "Local Study Document"
            val kind = when {
                name.endsWith(".pdf", ignoreCase = true) -> ResourceKind.PDF
                name.endsWith(".png", ignoreCase = true) || name.endsWith(".jpg", ignoreCase = true) -> ResourceKind.IMAGE
                else -> ResourceKind.DOC
            }
            viewModel.addResource(
                title = name,
                kind = kind,
                subjectId = study.subjects.firstOrNull()?.id.orEmpty(),
                localUri = uri.toString(),
                tags = listOf("Device File")
            )
        }
    }

    val filtered = remember(study.resources, searchQuery, selectedKind) {
        study.resources
            .filter { r ->
                (selectedKind == null || r.kind == selectedKind) &&
                    (searchQuery.isBlank() || r.title.contains(searchQuery, ignoreCase = true) ||
                        r.tags.any { it.contains(searchQuery, ignoreCase = true) })
            }
            .sortedByDescending { it.pinned }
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
                        Text("Resource Vault", style = MaterialTheme.typography.titleLarge)
                        Text(
                            "${study.resources.size} PDFs, videos, links & AI study artifacts",
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedButton(
                            onClick = { documentPicker.launch(arrayOf("application/pdf", "image/*", "*/*")) },
                            contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp),
                            shape = RoundedCornerShape(12.dp)
                        ) {
                            Icon(Icons.Rounded.FolderOpen, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(4.dp))
                            Text("File")
                        }
                        Button(
                            onClick = { showAddDialog = true },
                            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp),
                            shape = RoundedCornerShape(12.dp)
                        ) {
                            Icon(Icons.Rounded.Add, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(4.dp))
                            Text("Link")
                        }
                    }
                }

                OutlinedTextField(
                    value = searchQuery,
                    onValueChange = { searchQuery = it },
                    leadingIcon = { Icon(Icons.Rounded.Search, contentDescription = null) },
                    placeholder = { Text("Search PDFs, YouTube marathons, cheat sheets...") },
                    singleLine = true,
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.fillMaxWidth()
                )

                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    FilterChip(
                        selected = selectedKind == null,
                        onClick = { selectedKind = null },
                        label = { Text("All") }
                    )
                    ResourceKind.entries.forEach { k ->
                        FilterChip(
                            selected = selectedKind == k,
                            onClick = { selectedKind = if (selectedKind == k) null else k },
                            label = { Text(k.label) }
                        )
                    }
                }
            }
        }

        items(filtered, key = { it.id }) { resource ->
            val subject = study.subjects.firstOrNull { it.id == resource.subjectId }
            val icon = when (resource.kind) {
                ResourceKind.YOUTUBE -> Icons.Rounded.PlayCircle
                ResourceKind.STUDY_TOOL -> Icons.Rounded.SmartToy
                ResourceKind.PDF, ResourceKind.DOC -> Icons.Rounded.Description
                else -> Icons.Rounded.Link
            }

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
                        Icon(icon, contentDescription = null, tint = MaterialTheme.colorScheme.primary)
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                resource.title,
                                style = MaterialTheme.typography.titleMedium,
                                maxLines = 2,
                                overflow = TextOverflow.Ellipsis
                            )
                            Text(
                                "${resource.kind.label} · ${subject?.code ?: "General"} · ${resource.annotations.size} highlights",
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                        IconButton(onClick = { viewModel.toggleResourcePin(resource.id) }) {
                            Icon(
                                Icons.Rounded.PushPin,
                                contentDescription = "Pin",
                                tint = if (resource.pinned) MaterialTheme.colorScheme.secondary else MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                        IconButton(onClick = { viewModel.deleteResource(resource.id) }) {
                            Icon(Icons.Rounded.Delete, contentDescription = "Delete", tint = MaterialTheme.colorScheme.error)
                        }
                    }

                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Button(
                            onClick = {
                                val tabKind = if (resource.kind == ResourceKind.YOUTUBE) CanvasTabKind.YOUTUBE else CanvasTabKind.RESOURCE
                                viewModel.openCanvasTab(
                                    title = resource.title,
                                    kind = tabKind,
                                    entityId = resource.id,
                                    url = resource.url.ifBlank { resource.localUri },
                                    subjectId = resource.subjectId
                                )
                            },
                            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp),
                            shape = RoundedCornerShape(10.dp)
                        ) {
                            Text("Open in Canvas", style = MaterialTheme.typography.labelSmall)
                        }
                        OutlinedButton(
                            onClick = { inspectResource = resource },
                            contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp),
                            shape = RoundedCornerShape(10.dp)
                        ) {
                            Text("Inspect & Notes", style = MaterialTheme.typography.labelSmall)
                        }
                        if (resource.url.isNotBlank() || resource.localUri.isNotBlank()) {
                            IconButton(onClick = {
                                val target = resource.url.ifBlank { resource.localUri }
                                runCatching {
                                    val intent = Intent(Intent.ACTION_VIEW, Uri.parse(target)).apply {
                                        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                                    }
                                    context.startActivity(intent)
                                }.onFailure { viewModel.showToast("No external viewer available") }
                            }) {
                                Icon(Icons.Rounded.OpenInNew, contentDescription = "Open Externally", modifier = Modifier.size(18.dp))
                            }
                        }
                    }
                }
            }
        }
    }

    if (showAddDialog) {
        var title by remember { mutableStateOf("") }
        var url by remember { mutableStateOf("") }
        var kind by remember { mutableStateOf(ResourceKind.YOUTUBE) }
        var subjectId by remember { mutableStateOf(study.subjects.firstOrNull()?.id.orEmpty()) }

        AlertDialog(
            onDismissRequest = { showAddDialog = false },
            title = { Text("Add Study Resource") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Row(modifier = Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        listOf(ResourceKind.YOUTUBE, ResourceKind.DRIVE, ResourceKind.WEB, ResourceKind.PDF).forEach { k ->
                            FilterChip(selected = kind == k, onClick = { kind = k }, label = { Text(k.label) })
                        }
                    }
                    OutlinedTextField(value = title, onValueChange = { title = it }, label = { Text("Resource Title") }, singleLine = true)
                    OutlinedTextField(value = url, onValueChange = { url = it }, label = { Text("URL (YouTube, Drive, PDF, Web)") }, singleLine = true)
                    Row(modifier = Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        study.subjects.forEach { s ->
                            FilterChip(selected = subjectId == s.id, onClick = { subjectId = s.id }, label = { Text(s.code, style = MaterialTheme.typography.labelSmall) })
                        }
                    }
                }
            },
            confirmButton = {
                Button(onClick = {
                    viewModel.addResource(title = title, kind = kind, subjectId = subjectId, url = url)
                    showAddDialog = false
                }) { Text("Save") }
            },
            dismissButton = { TextButton(onClick = { showAddDialog = false }) { Text("Cancel") } }
        )
    }

    inspectResource?.let { res ->
        val fresh = study.resources.firstOrNull { it.id == res.id } ?: res
        var highlightText by remember { mutableStateOf("") }
        var highlightNote by remember { mutableStateOf("") }

        AlertDialog(
            onDismissRequest = { inspectResource = null },
            title = { Text(fresh.title, maxLines = 2, overflow = TextOverflow.Ellipsis) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    fresh.studyToolPayload?.let { tool ->
                        Text(tool.summary, style = MaterialTheme.typography.bodyMedium)
                        tool.cheatSheetSections.forEach { sec ->
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.5f))
                                    .padding(10.dp),
                                verticalArrangement = Arrangement.spacedBy(4.dp)
                            ) {
                                Text(sec.heading, style = MaterialTheme.typography.titleMedium)
                                if (sec.formulaOrRule.isNotBlank()) {
                                    Text(sec.formulaOrRule, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.primary)
                                }
                                sec.points.forEach { pt ->
                                    Text("• $pt", style = MaterialTheme.typography.bodyMedium)
                                }
                                if (sec.trapAlert.isNotBlank()) {
                                    Text("Trap: ${sec.trapAlert}", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.error)
                                }
                            }
                        }
                    }
                    OutlinedTextField(
                        value = highlightText,
                        onValueChange = { highlightText = it },
                        label = { Text("Add Highlight / Key Extract") },
                        singleLine = true
                    )
                    OutlinedTextField(
                        value = highlightNote,
                        onValueChange = { highlightNote = it },
                        label = { Text("Margin Note (optional)") },
                        singleLine = true
                    )
                    Button(
                        onClick = {
                            viewModel.addResourceAnnotation(fresh.id, highlightText, highlightNote)
                            highlightText = ""
                            highlightNote = ""
                        },
                        modifier = Modifier.fillMaxWidth()
                    ) { Text("Save Annotation") }
                    fresh.annotations.take(4).forEach { ann ->
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(8.dp))
                                .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.4f))
                                .padding(8.dp)
                        ) {
                            Text(ann.text, style = MaterialTheme.typography.labelMedium)
                            if (ann.note.isNotBlank()) {
                                Text(ann.note, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                        }
                    }
                }
            },
            confirmButton = { TextButton(onClick = { inspectResource = null }) { Text("Done") } }
        )
    }
}
