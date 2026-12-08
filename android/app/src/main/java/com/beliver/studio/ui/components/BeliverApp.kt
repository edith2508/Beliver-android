package com.beliver.studio.ui.components

import android.app.Activity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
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
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.Backup
import androidx.compose.material.icons.rounded.CenterFocusStrong
import androidx.compose.material.icons.rounded.Dashboard
import androidx.compose.material.icons.rounded.Description
import androidx.compose.material.icons.rounded.Folder
import androidx.compose.material.icons.rounded.Key
import androidx.compose.material.icons.rounded.ListAlt
import androidx.compose.material.icons.rounded.MoreVert
import androidx.compose.material.icons.rounded.Palette
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.School
import androidx.compose.material.icons.rounded.Send
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material.icons.rounded.SpaceDashboard
import androidx.compose.material.icons.rounded.Timer
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.beliver.studio.R
import com.beliver.studio.engine.BackupEngine
import com.beliver.studio.engine.GeminiEngine
import com.beliver.studio.model.BackupModuleSelection
import com.beliver.studio.model.BackupRestoreMode
import com.beliver.studio.model.PomodoroSettings
import com.beliver.studio.model.ThemeCatalogId
import com.beliver.studio.model.WorkspaceSection
import com.beliver.studio.ui.screens.CanvasStudyScreen
import com.beliver.studio.ui.screens.NotesScreen
import com.beliver.studio.ui.screens.ResourceLibraryScreen
import com.beliver.studio.ui.screens.StudyStudioScreen
import com.beliver.studio.ui.screens.SyllabusScreen
import com.beliver.studio.ui.screens.TodayBriefScreen
import com.beliver.studio.ui.theme.BeliverPalettes
import com.beliver.studio.ui.theme.BeliverTheme
import com.beliver.studio.viewmodel.StudyUiState
import com.beliver.studio.viewmodel.StudyViewModel

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun BeliverApp(viewModel: StudyViewModel) {
    val uiState by viewModel.uiState.collectAsState()
    val context = LocalContext.current
    val snackbarHostState = remember { SnackbarHostState() }

    var showAiSheet by remember { mutableStateOf(false) }
    var showPomodoroDialog by remember { mutableStateOf(false) }
    var showToolsMenu by remember { mutableStateOf(false) }
    var showThemeDialog by remember { mutableStateOf(false) }
    var showGeminiVaultDialog by remember { mutableStateOf(false) }
    var showSettingsDialog by remember { mutableStateOf(false) }
    var showBackupDialog by remember { mutableStateOf(false) }
    var lastBackPressMs by remember { mutableLongStateOf(0L) }

    LaunchedEffect(uiState.toastMessage) {
        uiState.toastMessage?.let { msg ->
            snackbarHostState.showSnackbar(msg)
            viewModel.clearToast()
        }
    }

    // Native Android Hardware Back Priority Chain
    BackHandler {
        when {
            showAiSheet -> showAiSheet = false
            showPomodoroDialog -> showPomodoroDialog = false
            showToolsMenu -> showToolsMenu = false
            showThemeDialog -> showThemeDialog = false
            showGeminiVaultDialog -> showGeminiVaultDialog = false
            showSettingsDialog -> showSettingsDialog = false
            showBackupDialog -> showBackupDialog = false
            viewModel.popSectionHistory() -> Unit
            uiState.study.preferences.androidPrefs.doubleBackToExit -> {
                val now = System.currentTimeMillis()
                if (now - lastBackPressMs < 2000L) {
                    (context as? Activity)?.finish()
                } else {
                    lastBackPressMs = now
                    viewModel.showToast("Press back again to exit BELIVER")
                }
            }
            else -> (context as? Activity)?.finish()
        }
    }

    BeliverTheme(
        themeId = uiState.study.preferences.themeId,
        statusBarSyncEnabled = uiState.study.preferences.androidPrefs.statusBarSyncEnabled
    ) {
        val focusMode = uiState.study.preferences.focusMode
        val pomMins = uiState.pomodoro.secondsRemaining / 60
        val pomSecs = uiState.pomodoro.secondsRemaining % 60
        val pomText = "%02d:%02d".format(pomMins, pomSecs)

        Scaffold(
            snackbarHost = { SnackbarHost(snackbarHostState) },
            topBar = {
                TopAppBar(
                    colors = TopAppBarDefaults.topAppBarColors(
                        containerColor = MaterialTheme.colorScheme.surface,
                        titleContentColor = MaterialTheme.colorScheme.onSurface
                    ),
                    title = {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            Image(
                                painter = painterResource(id = R.drawable.beliver_logo),
                                contentDescription = "BELIVER Logo",
                                contentScale = ContentScale.Crop,
                                modifier = Modifier
                                    .size(34.dp)
                                    .clip(RoundedCornerShape(10.dp))
                            )
                            Column {
                                Text(
                                    text = "BELIVER",
                                    style = MaterialTheme.typography.titleMedium,
                                    fontWeight = FontWeight.ExtraBold
                                )
                                Text(
                                    text = uiState.activeSection.label,
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                            }
                        }
                    },
                    actions = {
                        // Live Pomodoro Pill
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            modifier = Modifier
                                .clip(RoundedCornerShape(10.dp))
                                .background(
                                    if (uiState.pomodoro.isRunning) MaterialTheme.colorScheme.secondaryContainer
                                    else MaterialTheme.colorScheme.surfaceVariant
                                )
                                .clickable { showPomodoroDialog = true }
                                .padding(horizontal = 8.dp, vertical = 5.dp)
                        ) {
                            Icon(
                                Icons.Rounded.Timer,
                                contentDescription = "Pomodoro",
                                modifier = Modifier.size(15.dp),
                                tint = if (uiState.pomodoro.isRunning) MaterialTheme.colorScheme.secondary else MaterialTheme.colorScheme.onSurface
                            )
                            Spacer(Modifier.width(4.dp))
                            Text(pomText, style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.Bold)
                        }
                        IconButton(onClick = { showAiSheet = true }) {
                            Icon(Icons.Rounded.AutoAwesome, contentDescription = "AI Coach", tint = MaterialTheme.colorScheme.primary)
                        }
                        IconButton(onClick = { viewModel.toggleFocusMode() }) {
                            Icon(
                                Icons.Rounded.CenterFocusStrong,
                                contentDescription = "Focus Mode",
                                tint = if (focusMode) MaterialTheme.colorScheme.secondary else MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                        IconButton(onClick = { showToolsMenu = true }) {
                            Icon(Icons.Rounded.MoreVert, contentDescription = "Studio Menu")
                        }
                    }
                )
            },
            bottomBar = {
                if (!focusMode) {
                    NavigationBar(containerColor = MaterialTheme.colorScheme.surface) {
                        val navItems = listOf(
                            WorkspaceSection.BRIEF to Icons.Rounded.Dashboard,
                            WorkspaceSection.SYLLABUS to Icons.Rounded.ListAlt,
                            WorkspaceSection.RESOURCES to Icons.Rounded.Folder,
                            WorkspaceSection.CANVAS to Icons.Rounded.SpaceDashboard,
                            WorkspaceSection.NOTES to Icons.Rounded.Description,
                            WorkspaceSection.PRACTICE to Icons.Rounded.School
                        )
                        navItems.forEach { (section, icon) ->
                            NavigationBarItem(
                                selected = uiState.activeSection == section,
                                onClick = { viewModel.navigateTo(section) },
                                icon = { Icon(icon, contentDescription = section.label) },
                                label = { Text(section.shortLabel, style = MaterialTheme.typography.labelSmall, maxLines = 1) }
                            )
                        }
                    }
                }
            }
        ) { innerPadding ->
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(innerPadding)
            ) {
                when (uiState.activeSection) {
                    WorkspaceSection.BRIEF -> TodayBriefScreen(uiState, viewModel)
                    WorkspaceSection.SYLLABUS -> SyllabusScreen(uiState, viewModel)
                    WorkspaceSection.RESOURCES -> ResourceLibraryScreen(uiState, viewModel)
                    WorkspaceSection.CANVAS -> CanvasStudyScreen(uiState, viewModel)
                    WorkspaceSection.NOTES -> NotesScreen(uiState, viewModel)
                    WorkspaceSection.PRACTICE -> StudyStudioScreen(uiState, viewModel)
                }
            }
        }

        // --- Studio Tools Menu Dialog ---
        if (showToolsMenu) {
            AlertDialog(
                onDismissRequest = { showToolsMenu = false },
                title = { Text("BELIVER Studio Controls") },
                text = {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        MenuActionRow(Icons.Rounded.Palette, "Theme Studio (8 Palettes)") {
                            showToolsMenu = false
                            showThemeDialog = true
                        }
                        MenuActionRow(Icons.Rounded.Key, "5-Slot Gemini API Vault") {
                            showToolsMenu = false
                            showGeminiVaultDialog = true
                        }
                        MenuActionRow(Icons.Rounded.Backup, "Backup & Encrypted Restore Vault") {
                            showToolsMenu = false
                            showBackupDialog = true
                        }
                        MenuActionRow(Icons.Rounded.Settings, "Study & Native Android Settings") {
                            showToolsMenu = false
                            showSettingsDialog = true
                        }
                    }
                },
                confirmButton = { TextButton(onClick = { showToolsMenu = false }) { Text("Close") } }
            )
        }

        // --- Contextual AI Coach Dialog ---
        if (showAiSheet) {
            ContextualAiDialog(uiState = uiState, viewModel = viewModel, onDismiss = { showAiSheet = false })
        }

        // --- Pomodoro Focus Studio Dialog ---
        if (showPomodoroDialog) {
            PomodoroStudioDialog(uiState = uiState, viewModel = viewModel, onDismiss = { showPomodoroDialog = false })
        }

        // --- Theme Studio Dialog ---
        if (showThemeDialog) {
            AlertDialog(
                onDismissRequest = { showThemeDialog = false },
                title = { Text("Theme Studio") },
                text = {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        ThemeCatalogId.entries.forEach { themeId ->
                            val pal = BeliverPalettes.forId(themeId)
                            val active = uiState.study.preferences.themeId == themeId
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(12.dp))
                                    .background(if (active) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.45f))
                                    .clickable {
                                        viewModel.setTheme(themeId)
                                        showThemeDialog = false
                                    }
                                    .padding(10.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp)
                            ) {
                                Box(modifier = Modifier.size(22.dp).clip(CircleShape).background(pal.background).border(2.dp, pal.primary, CircleShape))
                                Text(themeId.displayName, style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f))
                                Text(if (themeId.isDark) "Dark" else "Light", style = MaterialTheme.typography.labelSmall)
                            }
                        }
                    }
                },
                confirmButton = { TextButton(onClick = { showThemeDialog = false }) { Text("Done") } }
            )
        }

        // --- 5-Slot Gemini API Vault Dialog ---
        if (showGeminiVaultDialog) {
            GeminiVaultDialog(uiState = uiState, viewModel = viewModel, onDismiss = { showGeminiVaultDialog = false })
        }

        // --- Study & Android Preferences Dialog ---
        if (showSettingsDialog) {
            StudyAndAndroidSettingsDialog(uiState = uiState, viewModel = viewModel, onDismiss = { showSettingsDialog = false })
        }

        // --- Backup & Encrypted Restore Vault Dialog ---
        if (showBackupDialog) {
            BackupVaultDialog(uiState = uiState, viewModel = viewModel, onDismiss = { showBackupDialog = false })
        }
    }
}

@Composable
private fun MenuActionRow(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    label: String,
    onClick: () -> Unit
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.5f))
            .clickable(onClick = onClick)
            .padding(12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        Icon(icon, contentDescription = null, tint = MaterialTheme.colorScheme.primary)
        Text(label, style = MaterialTheme.typography.titleMedium)
    }
}

@Composable
private fun ContextualAiDialog(
    uiState: StudyUiState,
    viewModel: StudyViewModel,
    onDismiss: () -> Unit
) {
    var input by remember { mutableStateOf("") }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("BELIVER AI Ranker Coach") },
        text = {
            Column(modifier = Modifier.height(360.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                LazyColumn(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    if (uiState.chatMessages.isEmpty()) {
                        item {
                            Text(
                                "Ask about any chapter, overdue revision strategy, section exceptions, or exam presentation tips.",
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                    }
                    items(uiState.chatMessages, key = { it.id }) { msg ->
                        val isUser = msg.role == "user"
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(12.dp))
                                .background(
                                    if (isUser) MaterialTheme.colorScheme.primaryContainer
                                    else MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.55f)
                                )
                                .padding(10.dp)
                        ) {
                            Text(msg.content, style = MaterialTheme.typography.bodyMedium)
                        }
                    }
                }
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    OutlinedTextField(
                        value = input,
                        onValueChange = { input = it },
                        placeholder = { Text("Ask BELIVER Coach...") },
                        singleLine = true,
                        modifier = Modifier.weight(1f)
                    )
                    IconButton(
                        enabled = !uiState.aiBusy && input.isNotBlank(),
                        onClick = {
                            viewModel.sendContextualAiChat(input)
                            input = ""
                        }
                    ) {
                        Icon(Icons.Rounded.Send, contentDescription = "Send")
                    }
                }
            }
        },
        confirmButton = { TextButton(onClick = onDismiss) { Text("Close") } }
    )
}

@Composable
private fun PomodoroStudioDialog(
    uiState: StudyUiState,
    viewModel: StudyViewModel,
    onDismiss: () -> Unit
) {
    val pom = uiState.pomodoro
    val settings = uiState.study.preferences.pomodoro
    val timeStr = "%02d:%02d".format(pom.secondsRemaining / 60, pom.secondsRemaining % 60)

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(if (pom.isBreak) "Recovery Break Timer" else "Deep Focus Sprint") },
        text = {
            Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(12.dp), modifier = Modifier.fillMaxWidth()) {
                Text(timeStr, style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.ExtraBold, color = MaterialTheme.colorScheme.primary)
                Text("Sprints completed today: ${pom.completedSprintsToday}", style = MaterialTheme.typography.labelSmall)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Button(onClick = { viewModel.togglePomodoro() }) {
                        Icon(Icons.Rounded.PlayArrow, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(4.dp))
                        Text(if (pom.isRunning) "Pause" else "Start")
                    }
                    OutlinedButton(onClick = { viewModel.resetPomodoro(false) }) { Text("Reset Focus") }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    listOf(25 to 5, 50 to 10, 90 to 15).forEach { (f, b) ->
                        FilterChip(
                            selected = settings.focusMinutes == f,
                            onClick = { viewModel.updatePomodoroSettings(PomodoroSettings(focusMinutes = f, shortBreakMinutes = b)) },
                            label = { Text("${f}/${b}m") }
                        )
                    }
                }
            }
        },
        confirmButton = { TextButton(onClick = onDismiss) { Text("Done") } }
    )
}

@Composable
private fun GeminiVaultDialog(
    uiState: StudyUiState,
    viewModel: StudyViewModel,
    onDismiss: () -> Unit
) {
    val prefs = uiState.study.preferences
    val keys = remember { mutableStateListOf<String>().apply { addAll(GeminiEngine.normalizeGeminiKeys(prefs.geminiKeys)) } }
    var activeIdx by remember { mutableIntStateOf(prefs.activeGeminiKeyIndex) }
    var selectedModel by remember { mutableStateOf(prefs.geminiModel) }
    var thinking by remember { mutableStateOf(prefs.geminiThinkingLevel) }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("5-Slot Gemini Key & Model Vault") },
        text = {
            LazyColumn(modifier = Modifier.height(380.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                item { Text("Stored encrypted on device via Android Keystore.", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant) }
                items(GeminiEngine.KEY_SLOT_COUNT) { idx ->
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        FilterChip(selected = activeIdx == idx, onClick = { activeIdx = idx }, label = { Text("#${idx + 1}") })
                        OutlinedTextField(
                            value = keys[idx],
                            onValueChange = { keys[idx] = it },
                            label = { Text("Gemini API Key Slot ${idx + 1}") },
                            visualTransformation = PasswordVisualTransformation(),
                            singleLine = true,
                            modifier = Modifier.weight(1f)
                        )
                    }
                }
                item {
                    Text("Primary Model (Auto-Fallback Chain)", style = MaterialTheme.typography.labelMedium)
                }
                items(GeminiEngine.MODEL_CATALOG) { model ->
                    FilterChip(
                        selected = selectedModel == model.id,
                        onClick = { selectedModel = model.id },
                        label = { Text("${model.label} · ${model.tier}") }
                    )
                }
                item {
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        listOf("MINIMAL", "LOW", "MEDIUM", "HIGH").forEach { lvl ->
                            FilterChip(selected = thinking == lvl, onClick = { thinking = lvl }, label = { Text(lvl, style = MaterialTheme.typography.labelSmall) })
                        }
                    }
                }
            }
        },
        confirmButton = {
            Button(onClick = {
                viewModel.saveGeminiConfig(keys.toList(), activeIdx, selectedModel, thinking)
                onDismiss()
            }) { Text("Save Vault") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } }
    )
}

@Composable
private fun StudyAndAndroidSettingsDialog(
    uiState: StudyUiState,
    viewModel: StudyViewModel,
    onDismiss: () -> Unit
) {
    val prefs = uiState.study.preferences
    var name by remember { mutableStateOf(prefs.studentName) }
    var exam by remember { mutableStateOf(prefs.targetExam) }
    var cutoff by remember { mutableStateOf(uiState.study.scheduleConfig.examCutoffDate) }
    var hours by remember { mutableStateOf(uiState.study.scheduleConfig.dailyStudyHours.toString()) }
    var androidPrefs by remember { mutableStateOf(prefs.androidPrefs) }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Study & Android Preferences") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(value = name, onValueChange = { name = it }, label = { Text("Student Name") }, singleLine = true)
                OutlinedTextField(value = exam, onValueChange = { exam = it }, label = { Text("Target Exam") }, singleLine = true)
                OutlinedTextField(value = cutoff, onValueChange = { cutoff = it }, label = { Text("Exam Date (YYYY-MM-DD)") }, singleLine = true)
                OutlinedTextField(value = hours, onValueChange = { hours = it }, label = { Text("Daily Study Target Hours") }, singleLine = true)
                SettingToggleRow("Tactile Haptics", androidPrefs.hapticsEnabled) { androidPrefs = androidPrefs.copy(hapticsEnabled = it) }
                SettingToggleRow("Status Bar Theme Sync", androidPrefs.statusBarSyncEnabled) { androidPrefs = androidPrefs.copy(statusBarSyncEnabled = it) }
                SettingToggleRow("Double-Back to Exit", androidPrefs.doubleBackToExit) { androidPrefs = androidPrefs.copy(doubleBackToExit = it) }
                SettingToggleRow("Sprint Notifications", androidPrefs.sprintNotificationsEnabled) { androidPrefs = androidPrefs.copy(sprintNotificationsEnabled = it) }
            }
        },
        confirmButton = {
            Button(onClick = {
                viewModel.updateStudyProfile(name, exam, cutoff, hours.toDoubleOrNull() ?: 8.0)
                viewModel.updateAndroidPrefs(androidPrefs)
                onDismiss()
            }) { Text("Save") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } }
    )
}

@Composable
private fun SettingToggleRow(label: String, checked: Boolean, onChange: (Boolean) -> Unit) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(label, style = MaterialTheme.typography.bodyMedium)
        Switch(checked = checked, onCheckedChange = onChange)
    }
}

@Composable
private fun BackupVaultDialog(
    uiState: StudyUiState,
    viewModel: StudyViewModel,
    onDismiss: () -> Unit
) {
    val context = LocalContext.current
    val counts = remember(uiState.study) { BackupEngine.computeCountsFromState(uiState.study) }
    var passphrase by remember { mutableStateOf("") }
    var restoreMode by remember { mutableStateOf(BackupRestoreMode.MERGE) }

    val importPicker = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenDocument()
    ) { uri ->
        if (uri != null) {
            runCatching {
                context.contentResolver.openInputStream(uri)?.bufferedReader()?.use { it.readText() }
            }.getOrNull()?.let { rawJson ->
                viewModel.importBackupJson(rawJson, passphrase, restoreMode, BackupModuleSelection())
            }
        }
    }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Backup & Encrypted Vault") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    "${counts.subjects} subjects · ${counts.topics} topics · ${counts.notes} notes · ${counts.flashcardCards} flashcards · ${counts.resources} resources",
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                OutlinedTextField(
                    value = passphrase,
                    onValueChange = { passphrase = it },
                    label = { Text("Optional AES-256 Passphrase") },
                    visualTransformation = PasswordVisualTransformation(),
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                    Button(
                        onClick = { viewModel.exportBackupAndShare(passphrase) },
                        modifier = Modifier.weight(1f)
                    ) { Text(if (passphrase.length >= 4) "Export Encrypted" else "Export JSON") }
                    OutlinedButton(
                        onClick = { importPicker.launch(arrayOf("application/json", "*/*")) },
                        modifier = Modifier.weight(1f)
                    ) { Text("Import") }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    FilterChip(selected = restoreMode == BackupRestoreMode.MERGE, onClick = { restoreMode = BackupRestoreMode.MERGE }, label = { Text("Merge Mode") })
                    FilterChip(selected = restoreMode == BackupRestoreMode.REPLACE, onClick = { restoreMode = BackupRestoreMode.REPLACE }, label = { Text("Replace Mode") })
                }
                OutlinedButton(
                    onClick = { viewModel.createManualCheckpoint("Manual Checkpoint") },
                    modifier = Modifier.fillMaxWidth()
                ) { Text("Save Local Room Checkpoint") }

                uiState.checkpoints.take(3).forEach { chk ->
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(10.dp))
                            .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.45f))
                            .padding(8.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(chk.label, style = MaterialTheme.typography.labelMedium, modifier = Modifier.weight(1f), maxLines = 1, overflow = TextOverflow.Ellipsis)
                        TextButton(onClick = { viewModel.restoreFromCheckpoint(chk) }) { Text("Restore") }
                    }
                }
            }
        },
        confirmButton = { TextButton(onClick = onDismiss) { Text("Done") } }
    )
}
