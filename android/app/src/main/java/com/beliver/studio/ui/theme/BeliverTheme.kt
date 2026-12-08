package com.beliver.studio.ui.theme

import android.app.Activity
import androidx.compose.material3.ColorScheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.SideEffect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp
import androidx.core.view.WindowCompat
import com.beliver.studio.model.ThemeCatalogId

data class BeliverPaletteSpec(
    val id: ThemeCatalogId,
    val background: Color,
    val surface: Color,
    val surfaceVariant: Color,
    val primary: Color,
    val secondary: Color,
    val onBackground: Color,
    val onSurfaceVariant: Color,
    val outline: Color
)

object BeliverPalettes {
    val all: List<BeliverPaletteSpec> = listOf(
        BeliverPaletteSpec(
            id = ThemeCatalogId.LIGHT,
            background = Color(0xFFF1F5F9),
            surface = Color(0xFFFFFFFF),
            surfaceVariant = Color(0xFFE2E8F0),
            primary = Color(0xFF4F46E5),
            secondary = Color(0xFF10B981),
            onBackground = Color(0xFF0F172A),
            onSurfaceVariant = Color(0xFF475569),
            outline = Color(0xFFCBD5E1)
        ),
        BeliverPaletteSpec(
            id = ThemeCatalogId.OBSIDIAN,
            background = Color(0xFF0B0F19),
            surface = Color(0xFF111827),
            surfaceVariant = Color(0xFF1E293B),
            primary = Color(0xFF6366F1),
            secondary = Color(0xFF10B981),
            onBackground = Color(0xFFF8FAFC),
            onSurfaceVariant = Color(0xFF94A3B8),
            outline = Color(0xFF334155)
        ),
        BeliverPaletteSpec(
            id = ThemeCatalogId.MIDNIGHT,
            background = Color(0xFF050814),
            surface = Color(0xFF0B1124),
            surfaceVariant = Color(0xFF13203F),
            primary = Color(0xFF06B6D4),
            secondary = Color(0xFF34D399),
            onBackground = Color(0xFFF0F9FF),
            onSurfaceVariant = Color(0xFF93C5FD),
            outline = Color(0xFF1E3A5F)
        ),
        BeliverPaletteSpec(
            id = ThemeCatalogId.FOREST,
            background = Color(0xFF06120E),
            surface = Color(0xFF0B1F18),
            surfaceVariant = Color(0xFF133328),
            primary = Color(0xFF10B981),
            secondary = Color(0xFF38BDF8),
            onBackground = Color(0xFFECFDF5),
            onSurfaceVariant = Color(0xFFA7F3D0),
            outline = Color(0xFF1F4E3E)
        ),
        BeliverPaletteSpec(
            id = ThemeCatalogId.NORD,
            background = Color(0xFF1D222D),
            surface = Color(0xFF242936),
            surfaceVariant = Color(0xFF2E3440),
            primary = Color(0xFF5E81AC),
            secondary = Color(0xFF88C0D0),
            onBackground = Color(0xFFECEFF4),
            onSurfaceVariant = Color(0xFFD8DEE9),
            outline = Color(0xFF434C5E)
        ),
        BeliverPaletteSpec(
            id = ThemeCatalogId.SEPIA,
            background = Color(0xFFEFE9DC),
            surface = Color(0xFFFAF6EE),
            surfaceVariant = Color(0xFFE7DFCF),
            primary = Color(0xFFB45309),
            secondary = Color(0xFF047857),
            onBackground = Color(0xFF1C1917),
            onSurfaceVariant = Color(0xFF57534E),
            outline = Color(0xFFD6CEC0)
        ),
        BeliverPaletteSpec(
            id = ThemeCatalogId.AMETHYST,
            background = Color(0xFF0E0718),
            surface = Color(0xFF170D28),
            surfaceVariant = Color(0xFF24153D),
            primary = Color(0xFF9333EA),
            secondary = Color(0xFF22D3EE),
            onBackground = Color(0xFFFAF5FF),
            onSurfaceVariant = Color(0xFFD8B4FE),
            outline = Color(0xFF3B1E66)
        ),
        BeliverPaletteSpec(
            id = ThemeCatalogId.CRIMSON,
            background = Color(0xFF11080B),
            surface = Color(0xFF1C0D13),
            surfaceVariant = Color(0xFF2E151F),
            primary = Color(0xFFE11D48),
            secondary = Color(0xFFF59E0B),
            onBackground = Color(0xFFFFF1F2),
            onSurfaceVariant = Color(0xFFFDA4AF),
            outline = Color(0xFF4C1D2E)
        )
    )

    fun forId(id: ThemeCatalogId): BeliverPaletteSpec =
        all.firstOrNull { it.id == id } ?: all[1]
}

private val BeliverTypography = Typography(
    headlineMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.ExtraBold,
        fontSize = 24.sp,
        lineHeight = 30.sp,
        letterSpacing = (-0.4).sp
    ),
    titleLarge = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Bold,
        fontSize = 19.sp,
        lineHeight = 25.sp
    ),
    titleMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.SemiBold,
        fontSize = 15.sp,
        lineHeight = 21.sp
    ),
    bodyMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Normal,
        fontSize = 14.sp,
        lineHeight = 20.sp
    ),
    labelMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.SemiBold,
        fontSize = 12.sp,
        lineHeight = 16.sp
    ),
    labelSmall = TextStyle(
        fontFamily = FontFamily.Monospace,
        fontWeight = FontWeight.Medium,
        fontSize = 11.sp,
        lineHeight = 14.sp
    )
)

@Composable
fun BeliverTheme(
    themeId: ThemeCatalogId,
    statusBarSyncEnabled: Boolean = true,
    content: @Composable () -> Unit
) {
    val palette = BeliverPalettes.forId(themeId)
    val isDark = themeId.isDark

    val colorScheme: ColorScheme = if (isDark) {
        darkColorScheme(
            primary = palette.primary,
            onPrimary = Color.White,
            primaryContainer = palette.primary.copy(alpha = 0.22f),
            onPrimaryContainer = palette.onBackground,
            secondary = palette.secondary,
            onSecondary = Color(0xFF042F2E),
            secondaryContainer = palette.secondary.copy(alpha = 0.20f),
            onSecondaryContainer = palette.onBackground,
            background = palette.background,
            onBackground = palette.onBackground,
            surface = palette.surface,
            onSurface = palette.onBackground,
            surfaceVariant = palette.surfaceVariant,
            onSurfaceVariant = palette.onSurfaceVariant,
            outline = palette.outline,
            error = Color(0xFFFB7185),
            onError = Color(0xFF4C0519)
        )
    } else {
        lightColorScheme(
            primary = palette.primary,
            onPrimary = Color.White,
            primaryContainer = palette.primary.copy(alpha = 0.14f),
            onPrimaryContainer = palette.primary,
            secondary = palette.secondary,
            onSecondary = Color.White,
            secondaryContainer = palette.secondary.copy(alpha = 0.14f),
            onSecondaryContainer = palette.secondary,
            background = palette.background,
            onBackground = palette.onBackground,
            surface = palette.surface,
            onSurface = palette.onBackground,
            surfaceVariant = palette.surfaceVariant,
            onSurfaceVariant = palette.onSurfaceVariant,
            outline = palette.outline,
            error = Color(0xFFE11D48),
            onError = Color.White
        )
    }

    val view = LocalView.current
    if (!view.isInEditMode && statusBarSyncEnabled) {
        SideEffect {
            val window = (view.context as? Activity)?.window
            if (window != null) {
                val controller = WindowCompat.getInsetsController(window, view)
                controller.isAppearanceLightStatusBars = !isDark
                controller.isAppearanceLightNavigationBars = !isDark
            }
        }
    }

    MaterialTheme(
        colorScheme = colorScheme,
        typography = BeliverTypography,
        content = content
    )
}
