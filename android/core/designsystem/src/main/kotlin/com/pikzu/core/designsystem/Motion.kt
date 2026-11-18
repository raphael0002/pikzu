package com.pikzu.core.designsystem

import androidx.compose.foundation.background
import androidx.compose.animation.AnimatedVisibilityScope
import androidx.compose.animation.SharedTransitionScope
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.FiniteAnimationSpec
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.VisibilityThreshold
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.border
import androidx.compose.runtime.Composable
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import dev.chrisbanes.haze.HazeInputScale
import dev.chrisbanes.haze.HazeState
import dev.chrisbanes.haze.HazeStyle
import dev.chrisbanes.haze.HazeTint
import dev.chrisbanes.haze.hazeEffect

/*
 * Pikzu motion. One vocabulary for every screen change:
 *  - Tab ↔ tab: fade-through (fast, no movement — tabs are peers).
 *  - Page push/pop: shared X axis (small slide + fade), reversed on back.
 *  - Sheet (checkout, sell, sign-in): slides up from the bottom, back down on pop.
 *  - Morph: a tile grows into its page (shared bounds) and shrinks back into the tile on pop.
 * Exits are ~60 % of enters. The system "remove animations" setting scales every Compose animation
 * to zero on its own, so reduced motion needs no extra code.
 */

enum class RouteKind { Tab, Page, Sheet, Morph }

enum class NavMotion { FadeThrough, SharedAxis, SlideUp, Morph }

/**
 * The motion for a navigation from [from] to [to]. The top screen owns the motion: the one arriving
 * on a push, the one leaving on a pop.
 */
fun navMotion(from: RouteKind, to: RouteKind, pop: Boolean): NavMotion {
    val top = if (pop) from else to
    return when {
        from == RouteKind.Tab && to == RouteKind.Tab -> NavMotion.FadeThrough
        top == RouteKind.Sheet -> NavMotion.SlideUp
        top == RouteKind.Morph -> NavMotion.Morph
        else -> NavMotion.SharedAxis
    }
}

object PikzuMotion {
    /** Material emphasized decelerate / accelerate. */
    val EnterEasing = CubicBezierEasing(0.05f, 0.7f, 0.1f, 1f)
    val ExitEasing = CubicBezierEasing(0.3f, 0f, 0.8f, 0.15f)

    fun <T> fadeIn(delay: Int = 0): FiniteAnimationSpec<T> = tween(210, delayMillis = delay, easing = EnterEasing)
    fun <T> fadeOut(): FiniteAnimationSpec<T> = tween(110, easing = ExitEasing)

    /** Critically damped, quick: slides that settle without wobble and can be interrupted. */
    val slide = spring(dampingRatio = Spring.DampingRatioNoBouncy, stiffness = 520f, visibilityThreshold = IntOffset(1, 1))
    val sheetIn = spring(dampingRatio = 0.92f, stiffness = 360f, visibilityThreshold = IntOffset(1, 1))
    val sheetOut = tween<IntOffset>(240, easing = ExitEasing)

    /** Page push: the new page slides fully over the old one (no cross-fade, so nothing flashes). */
    val pageIn = spring(dampingRatio = Spring.DampingRatioNoBouncy, stiffness = 420f, visibilityThreshold = IntOffset(1, 1))
    val pageOut = tween<IntOffset>(280, easing = CubicBezierEasing(0.2f, 0f, 0f, 1f))

    /** Nested pages: forward 240 ms decelerating, back 200 ms (exits faster than enters). */
    val navIn = tween<IntOffset>(240, easing = EnterEasing)
    val navBack = tween<IntOffset>(200, easing = CubicBezierEasing(0.3f, 0f, 0.2f, 1f))
    val navFadeIn = tween<Float>(200, easing = EnterEasing)
    val navFadeBack = tween<Float>(170)

    /** Back-gesture transitions are scrubbed by the finger; after release they finish in this time. */
    const val NAV_BACK_MS = 300

    /** The page underneath dims a little while it is covered (never fades to the background). */
    const val COVERED_ALPHA = 0.55f
    val bounds = spring<Rect>(dampingRatio = 0.9f, stiffness = 380f, visibilityThreshold = Rect.VisibilityThreshold)
}

// ---- shared elements --------------------------------------------------------------------------

/** Provided by the app around its NavHost; null in previews and tests. */
val LocalSharedTransitionScope = staticCompositionLocalOf<SharedTransitionScope?> { null }

/** The destination's AnimatedVisibilityScope (the `composable {}` receiver). */
val LocalNavAnimatedScope = compositionLocalOf<AnimatedVisibilityScope?> { null }

/**
 * Container transform: the element with this [key] on the previous screen grows into this one and
 * shrinks back on pop. No-op without a key or outside the shared layout.
 */
@Composable
fun Modifier.sharedContainer(key: String?, shape: Shape = RectangleShape): Modifier {
    val shared = LocalSharedTransitionScope.current
    val scope = LocalNavAnimatedScope.current
    if (key == null || shared == null || scope == null) return this
    return with(shared) {
        this@sharedContainer.sharedBounds(
            sharedContentState = rememberSharedContentState(key),
            animatedVisibilityScope = scope,
            boundsTransform = { _, _ -> PikzuMotion.bounds },
            // Lay the page out once at full size and scale it: no per-frame relayout of heavy pages.
            resizeMode = SharedTransitionScope.ResizeMode.scaleToBounds(ContentScale.FillWidth, Alignment.TopCenter),
            clipInOverlayDuringTransition = OverlayClip(shape),
        )
    }
}

// ---- materials --------------------------------------------------------------------------------

/**
 * Frosted glass (Windows Acrylic / One UI blur): the content behind is heavily blurred so only
 * its colours and light come through, washed with a dark smoky tint, lit by a soft diagonal
 * sheen from the top-left, and edged with a thin bright rim. Frosted, never clear glass.
 * Below Android 12 there is no backdrop blur, so the tint goes near-solid.
 */
fun Modifier.acrylic(state: HazeState, dark: Boolean, shape: Shape): Modifier {
    val base = if (dark) PikzuTokens.Acrylic else PikzuTokens.LightAcrylic
    val edge = if (dark) Color.White else PikzuTokens.Ink
    return clip(shape)
        .hazeEffect(
            state,
            HazeStyle(
                backgroundColor = base,
                tints = listOf(
                    // Smoky body (One UI blur): dark enough for white icons, light enough that what is
                    // behind shows through as soft colour and shape.
                    HazeTint(base.copy(alpha = if (dark) 0.46f else 0.60f)),
                    // Faint milky frost so the blur reads as glass rather than a dark hole.
                    HazeTint(Color.White.copy(alpha = if (dark) 0.06f else 0.22f)),
                ),
                blurRadius = 36.dp,
                noiseFactor = 0.05f,
                fallbackTint = HazeTint(base.copy(alpha = 0.96f)),
            ),
        ) {
            // Blur a third-resolution copy: same look under a 36 dp blur, far cheaper over video.
            inputScale = HazeInputScale.Fixed(0.33f)
        }
        // Light catching the glass: brighter at the top-left, fading to nothing.
        .background(
            Brush.linearGradient(
                0f to Color.White.copy(alpha = if (dark) 0.10f else 0.30f),
                0.45f to Color.White.copy(alpha = if (dark) 0.02f else 0.06f),
                1f to Color.Transparent,
            ),
            shape,
        )
        // Thin rim, brightest along the top edge like the reference glass card.
        .border(
            1.dp,
            Brush.verticalGradient(listOf(edge.copy(alpha = if (dark) 0.26f else 0.14f), edge.copy(alpha = if (dark) 0.08f else 0.05f))),
            shape,
        )
}
