package com.pikzu.core.designsystem

import androidx.compose.material3.LocalRippleConfiguration
import androidx.compose.ui.Modifier
import androidx.compose.ui.node.DelegatableNode
import androidx.compose.foundation.interaction.InteractionSource
import androidx.compose.foundation.IndicationNodeFactory
import androidx.compose.foundation.LocalIndication
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.ColorScheme
import androidx.compose.material3.MaterialExpressiveTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.MotionScheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Surface
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.ExperimentalTextApi
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontVariation
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp

/*
 * Pikzu Expressive — Material 3 Expressive with the Pikzu brand:
 *  - Ink + Marigold carry every action (Marigold = Tihar's flower, the one warm accent).
 *  - The prism gradient (lilac → pink → sky) is reserved for brand moments: proof codes,
 *    verified rings, onboarding. Never for body UI.
 *  - Green means money is protected/released; amber in progress; red a dispute.
 *  - Light for browsing, dark for video; the theme follows the system.
 */

@OptIn(ExperimentalTextApi::class)
private fun rethink(weight: Int) = Font(
    R.font.rethink_sans,
    FontWeight(weight),
    variationSettings = FontVariation.Settings(FontVariation.weight(weight)),
)

/** Rethink Sans (OFL, variable): geometric but warm; ExtraBold headlines carry the brand. */
val RethinkSans = FontFamily(rethink(400), rethink(500), rethink(600), rethink(700), rethink(800))

private fun style(size: Int, line: Int, weight: Int, tracking: Double = 0.0) = TextStyle(
    fontFamily = RethinkSans,
    fontWeight = FontWeight(weight),
    fontSize = size.sp,
    lineHeight = line.sp,
    letterSpacing = tracking.em,
)

private val PikzuTypography = Typography(
    displayLarge = style(56, 60, 800, -0.03),
    displayMedium = style(44, 50, 800, -0.025),
    displaySmall = style(36, 42, 800, -0.02),
    headlineLarge = style(32, 38, 800, -0.02),
    headlineMedium = style(28, 34, 700, -0.015),
    headlineSmall = style(24, 30, 700, -0.01),
    titleLarge = style(20, 26, 700, -0.005),
    titleMedium = style(17, 24, 600),
    titleSmall = style(15, 20, 600),
    bodyLarge = style(16, 24, 400),
    bodyMedium = style(15, 22, 400),
    bodySmall = style(13, 18, 400),
    labelLarge = style(15, 20, 600),
    labelMedium = style(13, 16, 600),
    labelSmall = style(11, 14, 600, 0.02),
)

private val PikzuShapes = Shapes(
    extraSmall = RoundedCornerShape(8.dp),
    small = RoundedCornerShape(12.dp),
    medium = RoundedCornerShape(20.dp),
    large = RoundedCornerShape(PikzuTokens.RadiusCard),
    extraLarge = RoundedCornerShape(PikzuTokens.RadiusSheet),
)

private val LightColors = lightColorScheme(
    primary = PikzuTokens.Ink,
    onPrimary = Color.White,
    primaryContainer = PikzuTokens.Accent,
    onPrimaryContainer = PikzuTokens.Ink,
    secondary = PikzuTokens.PrismViolet,
    onSecondary = Color.White,
    secondaryContainer = Color(0xFFECE7FF),
    onSecondaryContainer = Color(0xFF2D1F73),
    tertiary = PikzuTokens.LightProtected,
    onTertiary = Color.White,
    tertiaryContainer = Color(0xFFD1FADF),
    onTertiaryContainer = Color(0xFF054F31),
    background = PikzuTokens.LightBg,
    onBackground = PikzuTokens.LightText,
    surface = PikzuTokens.LightBg,
    onSurface = PikzuTokens.LightText,
    surfaceVariant = PikzuTokens.LightSurface2,
    onSurfaceVariant = PikzuTokens.LightTextMuted,
    surfaceContainerLowest = PikzuTokens.LightSurface,
    surfaceContainerLow = Color(0xFFFBFAF8),
    surfaceContainer = PikzuTokens.LightSurface2,
    surfaceContainerHigh = PikzuTokens.LightSurface3,
    surfaceContainerHighest = PikzuTokens.LightBorder,
    outline = Color(0xFFB4B2AB),
    outlineVariant = PikzuTokens.LightBorder,
    error = PikzuTokens.LightDanger,
    onError = Color.White,
    errorContainer = Color(0xFFFEE4E2),
    onErrorContainer = Color(0xFF7A271A),
    inverseSurface = PikzuTokens.Ink,
    inverseOnSurface = PikzuTokens.Text,
    inversePrimary = PikzuTokens.Accent,
    scrim = Color.Black,
)

private val DarkColors = darkColorScheme(
    primary = PikzuTokens.Text,
    onPrimary = PikzuTokens.Ink,
    primaryContainer = PikzuTokens.Accent,
    onPrimaryContainer = PikzuTokens.Ink,
    secondary = PikzuTokens.PrismLilac,
    onSecondary = Color(0xFF241A5C),
    secondaryContainer = Color(0xFF3A2F7A),
    onSecondaryContainer = Color(0xFFE6E0FF),
    tertiary = PikzuTokens.Protected,
    onTertiary = PikzuTokens.Ink,
    tertiaryContainer = Color(0xFF053321),
    onTertiaryContainer = Color(0xFFA6F4C5),
    background = PikzuTokens.Bg,
    onBackground = PikzuTokens.Text,
    surface = PikzuTokens.Bg,
    onSurface = PikzuTokens.Text,
    surfaceVariant = PikzuTokens.Surface2,
    onSurfaceVariant = PikzuTokens.TextMuted,
    // "Lowest" is the card role here: a step lighter than the canvas so cards read in the dark.
    surfaceContainerLowest = Color(0xFF17171B),
    surfaceContainerLow = PikzuTokens.Surface,
    surfaceContainer = PikzuTokens.Surface2,
    surfaceContainerHigh = PikzuTokens.Surface3,
    surfaceContainerHighest = Color(0xFF33333A),
    outline = Color(0xFF5A5A63),
    outlineVariant = PikzuTokens.Border,
    error = PikzuTokens.Danger,
    onError = Color.White,
    errorContainer = Color(0xFF55160C),
    onErrorContainer = Color(0xFFFECDCA),
    inverseSurface = PikzuTokens.Text,
    inverseOnSurface = PikzuTokens.Ink,
    inversePrimary = PikzuTokens.Ink,
    scrim = Color.Black,
)

/** Brand roles Material's ColorScheme has no slot for. */
@Immutable
data class PikzuColors(
    val marigold: Color,
    val onMarigold: Color,
    val protectedMoney: Color,
    val progress: Color,
    val danger: Color,
    val prism: Brush,
    val isDark: Boolean,
)

private val Prism = Brush.linearGradient(listOf(PikzuTokens.PrismLilac, PikzuTokens.PrismPink, PikzuTokens.PrismSky))

private val LightBrand = PikzuColors(
    marigold = PikzuTokens.Accent,
    onMarigold = PikzuTokens.Ink,
    protectedMoney = PikzuTokens.LightProtected,
    progress = PikzuTokens.LightProgress,
    danger = PikzuTokens.LightDanger,
    prism = Prism,
    isDark = false,
)

private val DarkBrand = LightBrand.copy(
    protectedMoney = PikzuTokens.Protected,
    progress = PikzuTokens.Progress,
    danger = PikzuTokens.Danger,
    isDark = true,
)

private val LocalPikzuColors = staticCompositionLocalOf { LightBrand }

/** `Pikzu.colors.marigold`, `Pikzu.colors.prism`, … alongside MaterialTheme. */
object Pikzu {
    val colors: PikzuColors
        @Composable @ReadOnlyComposable
        get() = LocalPikzuColors.current
}

/**
 * Material 3 Expressive theme: spring-based expressive motion, Rethink Sans, rounded shapes.
 * [darkTheme] defaults to the system; video surfaces force `true`.
 */
@Composable
fun PikzuTheme(darkTheme: Boolean = isSystemInDarkTheme(), content: @Composable () -> Unit) {
    val colors: ColorScheme = if (darkTheme) DarkColors else LightColors
    CompositionLocalProvider(LocalPikzuColors provides if (darkTheme) DarkBrand else LightBrand) {
        MaterialExpressiveTheme(
            colorScheme = colors,
            motionScheme = MotionScheme.expressive(),
            shapes = PikzuShapes,
            typography = PikzuTypography,
        ) {
            // No ripple / pressed overlay anywhere (product decision): presses answer with haptics
            // and each component's own expressive motion instead of a flashing background.
            CompositionLocalProvider(LocalIndication provides NoPressIndication, LocalRippleConfiguration provides null) {
                Surface(color = MaterialTheme.colorScheme.background, content = content)
            }
        }
    }
}

/** "Rs 1,23,456" or "Rs 25.50" with Indian lakh grouping, from integer paisa (matches web formatNpr). */
fun formatNpr(paisa: Long): String {
    val abs = if (paisa < 0) -paisa else paisa
    val rupees = (abs / 100).toString()
    val fraction = abs % 100
    val grouped = if (rupees.length <= 3) {
        rupees
    } else {
        rupees.dropLast(3).reversed().chunked(2).joinToString(",").reversed() + "," + rupees.takeLast(3)
    }
    val decimals = if (fraction == 0L) "" else ".${fraction.toString().padStart(2, '0')}"
    return (if (paisa < 0) "-" else "") + "Rs $grouped$decimals"
}

/** "now", "5m", "3h", "2d", then "12 Nov" — compact times for chat and notifications. */
fun relativeTime(iso: String, nowMs: Long = System.currentTimeMillis()): String {
    val at = runCatching { java.time.Instant.parse(iso) }.getOrNull() ?: return ""
    val minutes = (nowMs - at.toEpochMilli()) / 60_000
    return when {
        minutes < 1 -> "now"
        minutes < 60 -> "${minutes}m"
        minutes < 24 * 60 -> "${minutes / 60}h"
        minutes < 7 * 24 * 60 -> "${minutes / (24 * 60)}d"
        else -> java.time.format.DateTimeFormatter.ofPattern("d MMM").withZone(java.time.ZoneId.systemDefault()).format(at)
    }
}

/** An indication that draws nothing: presses keep their haptics and motion, without an overlay. */
private object NoPressIndication : IndicationNodeFactory {
    override fun create(interactionSource: InteractionSource): DelegatableNode = object : Modifier.Node() {}
    override fun equals(other: Any?) = other === this
    override fun hashCode() = 0
}

