package com.beliver.studio.ui.screens

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectDragGestures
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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.ArrowBack
import androidx.compose.material.icons.rounded.DeleteSweep
import androidx.compose.material.icons.rounded.Undo
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.unit.dp
import com.beliver.studio.model.A4PaperTemplate
import com.beliver.studio.model.A4PaperTint
import com.beliver.studio.model.A4Point
import com.beliver.studio.model.A4Stroke
import com.beliver.studio.model.A4Tool
import com.beliver.studio.viewmodel.StudyUiState
import com.beliver.studio.viewmodel.StudyViewModel
import java.util.UUID
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.min
import kotlin.math.sin

private val INK_PALETTE = listOf(
    0xFF0F172A, // Ink Black
    0xFF4F46E5, // Indigo
    0xFF10B981, // Emerald
    0xFFE11D48, // Rose
    0xFFF59E0B, // Amber
    0xFF06B6D4  // Cyan
)

@Composable
fun A4DraftingStudioPane(
    noteId: String,
    title: String,
    uiState: StudyUiState,
    viewModel: StudyViewModel,
    onBack: (() -> Unit)? = null
) {
    val sheet = uiState.study.a4Sheets.firstOrNull { it.noteId == noteId }
        ?: remember(noteId) { viewModel.getOrCreateA4Sheet(noteId, title) }

    var activePageIndex by remember(noteId, sheet.pages.size) {
        mutableIntStateOf(sheet.activePageIndex.coerceIn(0, (sheet.pages.size - 1).coerceAtLeast(0)))
    }
    val page = sheet.pages.getOrElse(activePageIndex) { sheet.pages.first() }

    var activeTool by remember { mutableStateOf(A4Tool.PEN) }
    var activeColorHex by remember { mutableLongStateOf(INK_PALETTE[0]) }
    var strokeWidth by remember { mutableFloatStateOf(5f) }
    val draftPoints = remember { mutableStateListOf<A4Point>() }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
    ) {
        // Top drafting bar
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(MaterialTheme.colorScheme.surface)
                .padding(horizontal = 10.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                if (onBack != null) {
                    IconButton(onClick = onBack) {
                        Icon(Icons.Rounded.ArrowBack, contentDescription = "Back to Notes")
                    }
                }
                Column {
                    Text(title, style = MaterialTheme.typography.titleMedium)
                    Text(
                        "Page ${activePageIndex + 1} of ${sheet.pages.size} · ${page.template.label}",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }
            Row(verticalAlignment = Alignment.CenterVertically) {
                IconButton(onClick = { viewModel.undoA4Stroke(noteId, activePageIndex) }) {
                    Icon(Icons.Rounded.Undo, contentDescription = "Undo")
                }
                IconButton(onClick = { viewModel.clearA4Page(noteId, activePageIndex) }) {
                    Icon(Icons.Rounded.DeleteSweep, contentDescription = "Clear Page", tint = MaterialTheme.colorScheme.error)
                }
                OutlinedButton(
                    onClick = {
                        viewModel.addA4Page(noteId)
                        activePageIndex = sheet.pages.size
                    },
                    contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp),
                    shape = RoundedCornerShape(10.dp)
                ) {
                    Icon(Icons.Rounded.Add, contentDescription = null, modifier = Modifier.size(14.dp))
                    Text("Page", style = MaterialTheme.typography.labelSmall)
                }
            }
        }

        // Tool, Color, & Template Strip
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.4f))
                .padding(horizontal = 12.dp, vertical = 6.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                A4Tool.entries.forEach { tool ->
                    FilterChip(
                        selected = activeTool == tool,
                        onClick = { activeTool = tool },
                        label = { Text(tool.label, style = MaterialTheme.typography.labelSmall) }
                    )
                }
            }

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                INK_PALETTE.forEach { hex ->
                    Box(
                        modifier = Modifier
                            .size(24.dp)
                            .clip(CircleShape)
                            .background(Color(hex))
                            .border(
                                width = if (activeColorHex == hex) 2.5.dp else 1.dp,
                                color = if (activeColorHex == hex) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outline,
                                shape = CircleShape
                            )
                            .clickable { activeColorHex = hex }
                    )
                }
                Spacer(Modifier.width(4.dp))
                listOf(3f to "S", 6f to "M", 12f to "L").forEach { (w, lbl) ->
                    FilterChip(
                        selected = strokeWidth == w,
                        onClick = { strokeWidth = w },
                        label = { Text(lbl, style = MaterialTheme.typography.labelSmall) }
                    )
                }
                Spacer(Modifier.width(4.dp))
                A4PaperTemplate.entries.forEach { tpl ->
                    FilterChip(
                        selected = page.template == tpl,
                        onClick = { viewModel.updateA4PageStyle(noteId, activePageIndex, template = tpl) },
                        label = { Text(tpl.label, style = MaterialTheme.typography.labelSmall) }
                    )
                }
                A4PaperTint.entries.forEach { tint ->
                    FilterChip(
                        selected = page.tint == tint,
                        onClick = { viewModel.updateA4PageStyle(noteId, activePageIndex, tint = tint) },
                        label = { Text(tint.label, style = MaterialTheme.typography.labelSmall) }
                    )
                }
            }
        }

        // Interactive Native Compose Drawing Surface
        Box(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth()
                .padding(12.dp)
                .clip(RoundedCornerShape(16.dp))
                .border(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.5f), RoundedCornerShape(16.dp))
                .background(Color(page.tint.backgroundHex))
        ) {
            Canvas(
                modifier = Modifier
                    .fillMaxSize()
                    .pointerInput(noteId, activePageIndex, activeTool, activeColorHex, strokeWidth, page.tint) {
                        detectDragGestures(
                            onDragStart = { offset ->
                                draftPoints.clear()
                                draftPoints.add(A4Point(offset.x, offset.y))
                            },
                            onDrag = { change, _ ->
                                change.consume()
                                draftPoints.add(A4Point(change.position.x, change.position.y))
                            },
                            onDragEnd = {
                                if (draftPoints.size >= 2) {
                                    val strokeColor = if (activeTool == A4Tool.ERASER) {
                                        page.tint.backgroundHex
                                    } else {
                                        activeColorHex
                                    }
                                    val opacity = if (activeTool == A4Tool.HIGHLIGHTER) 0.34f else 1f
                                    val finalWidth = when (activeTool) {
                                        A4Tool.HIGHLIGHTER -> strokeWidth * 3.2f
                                        A4Tool.ERASER -> strokeWidth * 3.5f
                                        else -> strokeWidth
                                    }
                                    viewModel.addA4Stroke(
                                        noteId = noteId,
                                        pageIndex = activePageIndex,
                                        stroke = A4Stroke(
                                            id = "stk-${UUID.randomUUID().toString().take(8)}",
                                            tool = activeTool,
                                            colorHex = strokeColor,
                                            width = finalWidth,
                                            opacity = opacity,
                                            points = draftPoints.toList()
                                        )
                                    )
                                }
                                draftPoints.clear()
                            }
                        )
                    }
            ) {
                drawPaperTemplate(page.template, page.tint)
                page.strokes.forEach { stroke ->
                    drawA4Stroke(stroke)
                }
                if (draftPoints.size >= 2) {
                    drawA4Stroke(
                        A4Stroke(
                            id = "draft",
                            tool = activeTool,
                            colorHex = if (activeTool == A4Tool.ERASER) page.tint.backgroundHex else activeColorHex,
                            width = when (activeTool) {
                                A4Tool.HIGHLIGHTER -> strokeWidth * 3.2f
                                A4Tool.ERASER -> strokeWidth * 3.5f
                                else -> strokeWidth
                            },
                            opacity = if (activeTool == A4Tool.HIGHLIGHTER) 0.34f else 1f,
                            points = draftPoints.toList()
                        )
                    )
                }
            }
        }

        // Page Strip Footer
        if (sheet.pages.size > 1) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState())
                    .padding(horizontal = 12.dp, vertical = 6.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                sheet.pages.indices.forEach { idx ->
                    FilterChip(
                        selected = idx == activePageIndex,
                        onClick = { activePageIndex = idx },
                        label = { Text("Page ${idx + 1}") }
                    )
                }
            }
        }
    }
}

private fun DrawScope.drawPaperTemplate(template: A4PaperTemplate, tint: A4PaperTint) {
    val lineColor = if (tint == A4PaperTint.DARK) {
        Color.White.copy(alpha = 0.12f)
    } else {
        Color(0xFF64748B).copy(alpha = 0.22f)
    }
    when (template) {
        A4PaperTemplate.BLANK -> Unit
        A4PaperTemplate.RULED, A4PaperTemplate.WIDE_RULED -> {
            val step = if (template == A4PaperTemplate.WIDE_RULED) 72f else 52f
            var y = step
            while (y < size.height) {
                drawLine(lineColor, Offset(0f, y), Offset(size.width, y), strokeWidth = 1.5f)
                y += step
            }
        }
        A4PaperTemplate.GRID, A4PaperTemplate.FINE_GRID -> {
            val step = if (template == A4PaperTemplate.FINE_GRID) 32f else 56f
            var x = step
            while (x < size.width) {
                drawLine(lineColor, Offset(x, 0f), Offset(x, size.height), strokeWidth = 1f)
                x += step
            }
            var y = step
            while (y < size.height) {
                drawLine(lineColor, Offset(0f, y), Offset(size.width, y), strokeWidth = 1f)
                y += step
            }
        }
        A4PaperTemplate.DOT_GRID -> {
            val step = 44f
            var y = step
            while (y < size.height) {
                var x = step
                while (x < size.width) {
                    drawCircle(lineColor.copy(alpha = 0.45f), radius = 2.5f, center = Offset(x, y))
                    x += step
                }
                y += step
            }
        }
        A4PaperTemplate.CORNELL -> {
            val cueX = size.width * 0.26f
            val summaryY = size.height * 0.82f
            val headerY = 96f
            drawLine(Color(0xFFE11D48).copy(alpha = 0.4f), Offset(cueX, headerY), Offset(cueX, summaryY), strokeWidth = 2.5f)
            drawLine(Color(0xFF4F46E5).copy(alpha = 0.4f), Offset(0f, headerY), Offset(size.width, headerY), strokeWidth = 2.5f)
            drawLine(Color(0xFF4F46E5).copy(alpha = 0.4f), Offset(0f, summaryY), Offset(size.width, summaryY), strokeWidth = 2.5f)
            var y = headerY + 52f
            while (y < summaryY) {
                drawLine(lineColor, Offset(cueX, y), Offset(size.width, y), strokeWidth = 1.2f)
                y += 52f
            }
        }
        A4PaperTemplate.ISOMETRIC -> {
            val step = 64f
            var x = -size.height
            while (x < size.width + size.height) {
                drawLine(lineColor, Offset(x, 0f), Offset(x + size.height * 0.58f, size.height), strokeWidth = 1f)
                drawLine(lineColor, Offset(x, size.height), Offset(x + size.height * 0.58f, 0f), strokeWidth = 1f)
                x += step
            }
        }
    }
}

private fun DrawScope.drawA4Stroke(stroke: A4Stroke) {
    if (stroke.points.size < 2) return
    val color = Color(stroke.colorHex).copy(alpha = stroke.opacity)
    val start = stroke.points.first()
    val end = stroke.points.last()

    when (stroke.tool) {
        A4Tool.LINE -> {
            drawLine(
                color = color,
                start = Offset(start.x, start.y),
                end = Offset(end.x, end.y),
                strokeWidth = stroke.width,
                cap = StrokeCap.Round
            )
        }
        A4Tool.ARROW -> {
            drawLine(color, Offset(start.x, start.y), Offset(end.x, end.y), strokeWidth = stroke.width, cap = StrokeCap.Round)
            val angle = atan2((end.y - start.y).toDouble(), (end.x - start.x).toDouble())
            val headLen = (stroke.width * 4.2f).coerceIn(18f, 44f)
            val p1 = Offset(
                end.x - headLen * cos(angle - 0.52).toFloat(),
                end.y - headLen * sin(angle - 0.52).toFloat()
            )
            val p2 = Offset(
                end.x - headLen * cos(angle + 0.52).toFloat(),
                end.y - headLen * sin(angle + 0.52).toFloat()
            )
            drawLine(color, Offset(end.x, end.y), p1, strokeWidth = stroke.width, cap = StrokeCap.Round)
            drawLine(color, Offset(end.x, end.y), p2, strokeWidth = stroke.width, cap = StrokeCap.Round)
        }
        A4Tool.RECT -> {
            val left = min(start.x, end.x)
            val top = min(start.y, end.y)
            val w = kotlin.math.abs(end.x - start.x)
            val h = kotlin.math.abs(end.y - start.y)
            drawRect(
                color = color,
                topLeft = Offset(left, top),
                size = Size(w, h),
                style = Stroke(width = stroke.width)
            )
        }
        A4Tool.CIRCLE -> {
            val radius = hypot((end.x - start.x).toDouble(), (end.y - start.y).toDouble()).toFloat() / 2f
            val center = Offset((start.x + end.x) / 2f, (start.y + end.y) / 2f)
            drawCircle(
                color = color,
                radius = radius,
                center = center,
                style = Stroke(width = stroke.width)
            )
        }
        else -> {
            val path = Path().apply {
                moveTo(start.x, start.y)
                for (i in 1 until stroke.points.size) {
                    lineTo(stroke.points[i].x, stroke.points[i].y)
                }
            }
            drawPath(
                path = path,
                color = color,
                style = Stroke(width = stroke.width, cap = StrokeCap.Round, join = StrokeJoin.Round)
            )
        }
    }
}
