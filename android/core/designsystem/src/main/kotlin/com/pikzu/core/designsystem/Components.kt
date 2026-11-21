package com.pikzu.core.designsystem

import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.ui.draw.alpha
import androidx.compose.material.icons.automirrored.rounded.MenuBook
import androidx.compose.material.icons.rounded.ChildCare
import androidx.compose.material.icons.rounded.SportsSoccer
import androidx.compose.material.icons.rounded.Watch
import androidx.compose.material.icons.rounded.Spa
import androidx.compose.material.icons.rounded.Chair
import androidx.compose.material.icons.rounded.Headphones
import androidx.compose.animation.scaleOut
import androidx.compose.animation.scaleIn
import androidx.compose.material.icons.rounded.Close
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowForward
import androidx.compose.material.icons.automirrored.rounded.DirectionsRun
import androidx.compose.material.icons.rounded.Category
import androidx.compose.material.icons.rounded.Checkroom
import androidx.compose.material.icons.rounded.PhoneAndroid
import androidx.compose.material.icons.rounded.ErrorOutline
import androidx.compose.material.icons.rounded.Favorite
import androidx.compose.material.icons.rounded.FavoriteBorder
import androidx.compose.material.icons.rounded.NorthEast
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Verified
import androidx.compose.material.icons.rounded.VerifiedUser
import androidx.compose.material.icons.rounded.Videocam
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LoadingIndicator
import androidx.compose.material3.MaterialShapes
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.ripple
import androidx.compose.material3.toShape
import androidx.compose.runtime.Composable
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.currentStateAsState
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil3.compose.AsyncImage

// ---- motion ---------------------------------------------------------------------------------

/** Expressive press feedback: the element springs down while pressed and overshoots back. */
@Composable
fun Modifier.pressScale(interaction: MutableInteractionSource, pressed: Float = 0.94f): Modifier {
    val isPressed by interaction.collectIsPressedAsState()
    val scale by animateFloatAsState(
        if (isPressed) pressed else 1f,
        MaterialTheme.motionScheme.fastSpatialSpec(),
        label = "press",
    )
    return graphicsLayer {
        scaleX = scale
        scaleY = scale
    }
}

/** Clickable with ripple + spring press scale; the default tap target for cards and tiles. */
@Composable
fun Modifier.expressiveClickable(enabled: Boolean = true, onClick: () -> Unit): Modifier {
    val interaction = remember { MutableInteractionSource() }
    return pressScale(interaction).clickable(interaction, ripple(), enabled = enabled, onClick = onClick)
}

/**
 * True while this screen is resumed: on top and the app in front. Tabs stay composed while hidden
 * (instant switching), so looping decoration checks this and stops drawing frames off screen.
 */
@Composable
fun screenResumed(): Boolean =
    LocalLifecycleOwner.current.lifecycle.currentStateAsState().value.isAtLeast(Lifecycle.State.RESUMED)

/** Skeleton shimmer for loading placeholders. */
@Composable
fun Modifier.shimmer(): Modifier {
    val base = MaterialTheme.colorScheme.surfaceContainerHigh
    val shine = MaterialTheme.colorScheme.surfaceContainerLowest
    if (!screenResumed()) return background(base)
    val x by rememberInfiniteTransition(label = "shimmer").animateFloat(
        -400f,
        1400f,
        infiniteRepeatable(tween(1300, easing = LinearEasing)),
        label = "shimmerX",
    )
    return drawBehind {
        drawRect(Brush.linearGradient(listOf(base, shine, base), start = Offset(x, 0f), end = Offset(x + 400f, size.height)))
    }
}

/** Soft prism light behind brand headers (sign-in, profile, shop cover). */
fun Modifier.prismGlow(alpha: Float = 0.45f): Modifier = drawBehind {
    val r = size.maxDimension * 0.6f
    fun glow(color: Color, at: Offset) = drawCircle(Brush.radialGradient(listOf(color, Color.Transparent), at, r), r, at)
    glow(PikzuTokens.PrismLilac.copy(alpha), Offset(0f, 0f))
    glow(PikzuTokens.PrismPink.copy(alpha), Offset(size.width, size.height * 0.2f))
    glow(PikzuTokens.PrismSky.copy(alpha * 0.8f), Offset(size.width * 0.4f, size.height))
}

/** Frosted pill for text over video: readable on any frame without a real blur pass. */
fun Modifier.glass(shape: Shape = CircleShape): Modifier =
    clip(shape).background(Color.Black.copy(alpha = 0.42f)).border(1.dp, Color.White.copy(alpha = 0.14f), shape)

// ---- buttons --------------------------------------------------------------------------------

enum class PikzuButtonStyle { Primary, Marigold, Tonal, Outline }

/**
 * The one button. Shapes morph on press (Material 3 Expressive); `loading` swaps the label for
 * the expressive loading indicator without changing the button's size.
 */
@Composable
fun PikzuButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    style: PikzuButtonStyle = PikzuButtonStyle.Primary,
    enabled: Boolean = true,
    loading: Boolean = false,
    icon: ImageVector? = null,
    fillWidth: Boolean = true,
) {
    val scheme = MaterialTheme.colorScheme
    val (container, content) = when (style) {
        PikzuButtonStyle.Primary -> scheme.primary to scheme.onPrimary
        PikzuButtonStyle.Marigold -> Pikzu.colors.marigold to Pikzu.colors.onMarigold
        PikzuButtonStyle.Tonal -> scheme.surfaceContainerHigh to scheme.onSurface
        PikzuButtonStyle.Outline -> Color.Transparent to scheme.onSurface
    }
    Button(
        onClick = onClick,
        shapes = ButtonDefaults.shapes(),
        modifier = (if (fillWidth) modifier.fillMaxWidth() else modifier).heightIn(min = 56.dp),
        enabled = enabled && !loading,
        colors = ButtonDefaults.buttonColors(
            containerColor = container,
            contentColor = content,
            disabledContainerColor = if (loading) container else scheme.surfaceContainerHigh,
            disabledContentColor = if (loading) content else scheme.onSurfaceVariant.copy(alpha = 0.6f),
        ),
        border = if (style == PikzuButtonStyle.Outline) BorderStroke(1.5.dp, scheme.outlineVariant) else null,
        contentPadding = PaddingValues(horizontal = 24.dp, vertical = 14.dp),
    ) {
        AnimatedContent(loading, label = "buttonLoading") { busy ->
            if (busy) {
                LoadingIndicator(Modifier.size(28.dp), color = content)
            } else {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    if (icon != null) Icon(icon, contentDescription = null, modifier = Modifier.size(20.dp))
                    Text(text, style = MaterialTheme.typography.labelLarge, maxLines = 1)
                }
            }
        }
    }
}

/** Kept for existing call sites: a full-width primary (ink) button. */
@Composable
fun PrimaryButton(text: String, onClick: () -> Unit, modifier: Modifier = Modifier, enabled: Boolean = true) =
    PikzuButton(text, onClick, modifier, enabled = enabled)

// ---- layout ---------------------------------------------------------------------------------

/** Space the floating navigation needs at the bottom of scrolling screens. */
val FloatingNavClearance = 120.dp

/** Expressive loading: Material's morphing-shape indicator, centred. */
@Composable
fun Loading(modifier: Modifier = Modifier) {
    Box(modifier.fillMaxSize(), contentAlignment = Alignment.Center) { LoadingIndicator(Modifier.size(56.dp)) }
}

/** Standard scrollable screen body: 20 dp gutters, 16 dp rhythm, clears the floating nav and the keyboard. */
@Composable
fun ScreenColumn(modifier: Modifier = Modifier, content: @Composable ColumnScope.() -> Unit) {
    Column(
        modifier
            .fillMaxSize()
            .imePadding()
            .verticalScroll(rememberScrollState())
            .padding(start = 20.dp, end = 20.dp, top = 8.dp, bottom = FloatingNavClearance),
        verticalArrangement = Arrangement.spacedBy(16.dp),
        content = content,
    )
}

/** Big left-aligned page title (ExtraBold), optional subtitle and trailing actions. */
@Composable
fun PageHeader(
    title: String,
    modifier: Modifier = Modifier,
    subtitle: String? = null,
    actions: @Composable RowScope.() -> Unit = {},
) {
    // Symmetric padding: next to a back button the title sits on the button's centre line.
    Row(modifier.fillMaxWidth().padding(vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            Text(title, style = MaterialTheme.typography.headlineLarge)
            if (subtitle != null) MutedText(subtitle)
        }
        actions()
    }
}

@Composable
fun SectionHeader(title: String, modifier: Modifier = Modifier, action: String? = null, onAction: (() -> Unit)? = null) {
    Row(modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Text(title, style = MaterialTheme.typography.titleLarge, modifier = Modifier.weight(1f))
        if (action != null && onAction != null) {
            TextButton(onClick = onAction) {
                Text(action, style = MaterialTheme.typography.labelLarge)
                Spacer(Modifier.width(4.dp))
                Icon(Icons.AutoMirrored.Rounded.ArrowForward, null, Modifier.size(18.dp))
            }
        }
    }
}

@Composable
fun ErrorText(message: String?) {
    AnimatedVisibility(message != null, enter = expandVertically() + fadeIn(), exit = shrinkVertically() + fadeOut()) {
        Row(
            Modifier
                .fillMaxWidth()
                .clip(MaterialTheme.shapes.medium)
                .background(MaterialTheme.colorScheme.errorContainer)
                .padding(horizontal = 16.dp, vertical = 12.dp),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Icon(Icons.Rounded.ErrorOutline, null, tint = MaterialTheme.colorScheme.onErrorContainer)
            Text(message.orEmpty(), color = MaterialTheme.colorScheme.onErrorContainer, style = MaterialTheme.typography.bodyMedium)
        }
    }
}

@Composable
fun MutedText(text: String, modifier: Modifier = Modifier, textAlign: TextAlign? = null) {
    Text(text, modifier, color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodyMedium, textAlign = textAlign)
}

/** Friendly empty/zero state: a slowly turning expressive shape, a title, one next step. */
@Composable
fun EmptyState(
    icon: ImageVector,
    title: String,
    body: String,
    modifier: Modifier = Modifier,
    action: String? = null,
    onAction: (() -> Unit)? = null,
) {
    val turn = if (screenResumed()) {
        rememberInfiniteTransition(label = "empty").animateFloat(
            0f,
            360f,
            infiniteRepeatable(tween(24_000, easing = LinearEasing), RepeatMode.Restart),
            label = "emptyTurn",
        ).value
    } else {
        0f
    }
    Column(
        modifier.fillMaxWidth().padding(horizontal = 24.dp, vertical = 32.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Box(contentAlignment = Alignment.Center) {
            Box(
                Modifier
                    .size(120.dp)
                    .rotate(turn)
                    .clip(MaterialShapes.Cookie12Sided.toShape())
                    .background(MaterialTheme.colorScheme.secondaryContainer),
            )
            Icon(icon, null, Modifier.size(48.dp), tint = MaterialTheme.colorScheme.onSecondaryContainer)
        }
        Spacer(Modifier.height(4.dp))
        Text(title, style = MaterialTheme.typography.headlineSmall, textAlign = TextAlign.Center)
        MutedText(body, textAlign = TextAlign.Center)
        if (action != null && onAction != null) {
            Spacer(Modifier.height(4.dp))
            PikzuButton(action, onAction, fillWidth = false)
        }
    }
}

// ---- trust & status -------------------------------------------------------------------------

/** Listing availability, case-study style: outlined pill; colour carries meaning, text says it too. */
@Composable
fun StatusBadge(status: String, modifier: Modifier = Modifier, solid: Boolean = false) {
    val (label, color) = when (status) {
        "active" -> "Available" to Pikzu.colors.protectedMoney
        "reserved" -> "Reserved" to Pikzu.colors.progress
        "sold" -> "Sold" to Pikzu.colors.danger
        "pending_review" -> "In review" to MaterialTheme.colorScheme.secondary
        else -> status.replace('_', ' ').replaceFirstChar(Char::uppercase) to MaterialTheme.colorScheme.onSurfaceVariant
    }
    Text(
        label,
        modifier
            .clip(CircleShape)
            .then(if (solid) Modifier.background(MaterialTheme.colorScheme.surfaceContainerLowest) else Modifier)
            .border(1.5.dp, color, CircleShape)
            .padding(horizontal = 10.dp, vertical = 3.dp),
        color = color,
        style = MaterialTheme.typography.labelMedium,
    )
}

/** "Pikzu Protected": money held until the buyer confirms. */
@Composable
fun TrustChip(modifier: Modifier = Modifier, text: String = "Pikzu Protected", onDark: Boolean = false) {
    val green = if (onDark) PikzuTokens.Protected else Pikzu.colors.protectedMoney
    Row(
        modifier
            .clip(CircleShape)
            .background(if (onDark) Color.Black.copy(alpha = 0.42f) else green.copy(alpha = 0.12f))
            .padding(horizontal = 10.dp, vertical = 5.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(5.dp),
    ) {
        Icon(Icons.Rounded.VerifiedUser, null, Modifier.size(15.dp), tint = green)
        Text(text, style = MaterialTheme.typography.labelMedium, color = if (onDark) Color.White else green)
    }
}

/** The listing's proof code — the anti-scam signal — in the brand prism. */
@Composable
fun ProofBadge(code: String, modifier: Modifier = Modifier, onDark: Boolean = false) {
    val ink = if (onDark) Color.White else MaterialTheme.colorScheme.onSurface
    Row(
        modifier
            .clip(CircleShape)
            .background(if (onDark) Color.Black.copy(alpha = 0.42f) else MaterialTheme.colorScheme.surfaceContainerLowest)
            .border(1.5.dp, Pikzu.colors.prism, CircleShape)
            .padding(horizontal = 10.dp, vertical = 5.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(5.dp),
    ) {
        Icon(Icons.Rounded.Videocam, null, Modifier.size(15.dp), tint = ink)
        Text("Proof $code", style = MaterialTheme.typography.labelMedium, color = ink)
    }
}

@Composable
fun VerifiedBadge(modifier: Modifier = Modifier, size: Dp = 18.dp) {
    Icon(Icons.Rounded.Verified, contentDescription = "Verified seller", modifier = modifier.size(size), tint = MaterialTheme.colorScheme.secondary)
}

private val AVATAR_TINTS = listOf(PikzuTokens.PrismLilac, PikzuTokens.PrismPink, PikzuTokens.PrismSky, PikzuTokens.Accent)

/** Initials avatar in an expressive cookie shape; `ring` adds the prism ring for sellers. */
@Composable
fun Avatar(name: String, modifier: Modifier = Modifier, size: Dp = 44.dp, ring: Boolean = false, imageUrl: String? = null) {
    val initials = name.split(' ', '_', '.', '@').filter { it.isNotBlank() }.take(2).joinToString("") { it.first().uppercase() }.ifEmpty { "?" }
    val tint = AVATAR_TINTS[(name.hashCode() and Int.MAX_VALUE) % AVATAR_TINTS.size]
    val shape = MaterialShapes.Cookie9Sided.toShape()
    Box(
        modifier
            .size(size)
            .then(if (ring) Modifier.clip(shape).background(Pikzu.colors.prism).padding(2.5.dp) else Modifier)
            .clip(shape)
            .background(tint),
        contentAlignment = Alignment.Center,
    ) {
        Text(initials, color = PikzuTokens.Ink, fontWeight = FontWeight.ExtraBold, fontSize = (size.value * 0.34f).sp)
        // The photo (if any) covers the initials once it loads; initials stay as the placeholder.
        if (imageUrl != null) AsyncImage(imageUrl, contentDescription = null, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
    }
}

// ---- commerce -------------------------------------------------------------------------------

/** Heart that pops (overshoot spring) when an item is saved. */
@Composable
fun SaveButton(
    saved: Boolean,
    onToggle: () -> Unit,
    modifier: Modifier = Modifier,
    onDark: Boolean = false,
    iconSize: Dp = 24.dp,
    /** A soft shadow under the heart so it reads on any photo without a backing circle. */
    shadow: Boolean = false,
) {
    val scale = remember { Animatable(1f) }
    LaunchedEffect(saved) {
        if (saved) {
            scale.animateTo(1.35f, spring(stiffness = 1500f))
            scale.animateTo(1f, spring(dampingRatio = 0.35f, stiffness = 400f))
        }
    }
    val tint by animateColorAsState(
        when {
            saved -> Color(0xFFFF4D6D)
            onDark -> Color.White
            else -> MaterialTheme.colorScheme.onSurface
        },
        label = "saveTint",
    )
    val icon = if (saved) Icons.Rounded.Favorite else Icons.Rounded.FavoriteBorder
    IconButton(onClick = onToggle, modifier = modifier) {
        Box(
            Modifier.graphicsLayer {
                scaleX = scale.value
                scaleY = scale.value
            },
        ) {
            if (shadow) Icon(icon, null, Modifier.size(iconSize).offset(y = 1.dp).alpha(0.45f), tint = Color.Black)
            Icon(icon, contentDescription = if (saved) "Remove from saved" else "Save", tint = tint, modifier = Modifier.size(iconSize))
        }
    }
}

/**
 * Listing card, Pinterest-style: the clip's poster carries the card (any [aspectRatio], so a
 * staggered grid can vary heights); price, title and seller sit quietly underneath.
 */
@Composable
fun ListingTile(
    title: String,
    price: String,
    imageUrl: String?,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    subtitle: String? = null,
    status: String = "active",
    saved: Boolean? = null,
    onSave: () -> Unit = {},
    sharedKey: String? = null,
    aspectRatio: Float = 3f / 4f,
    badge: String? = null,
    /** Unique views, shown bottom-left on the media like a video count. */
    views: Int? = null,
) {
    Column(modifier.expressiveClickable(onClick = onClick), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Box(
            Modifier
                .fillMaxWidth()
                .aspectRatio(aspectRatio)
                .sharedContainer(sharedKey, TileShape)
                .clip(TileShape)
                .background(MaterialTheme.colorScheme.surfaceContainerHigh),
        ) {
            AsyncImage(imageUrl, contentDescription = null, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
            Row(Modifier.padding(8.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                if (status != "active") StatusBadge(status, solid = true)
                if (badge != null) {
                    Text(
                        badge,
                        Modifier.glass().padding(horizontal = 9.dp, vertical = 3.dp),
                        color = Color.White,
                        style = MaterialTheme.typography.labelSmall,
                    )
                }
            }
            if (views != null && views > 0) {
                Row(
                    Modifier.align(Alignment.BottomStart).padding(8.dp).glass().padding(horizontal = 8.dp, vertical = 3.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(3.dp),
                ) {
                    Icon(Icons.Rounded.PlayArrow, contentDescription = null, tint = Color.White, modifier = Modifier.size(14.dp))
                    Text(compactCount(views), color = Color.White, style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.Bold)
                }
            }
            if (saved != null) {
                // Just the heart (no backing circle): 40 dp touch target, 22 dp icon, shadow for contrast.
                SaveButton(saved, onSave, Modifier.align(Alignment.TopEnd).padding(2.dp).size(40.dp), onDark = true, iconSize = 22.dp, shadow = true)
            }
        }
        Column(Modifier.padding(horizontal = 4.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(price, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.ExtraBold, maxLines = 1)
            Text(title, style = MaterialTheme.typography.bodyMedium, maxLines = 2, overflow = TextOverflow.Ellipsis)
            if (subtitle != null) {
                Text(subtitle, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
        }
    }
}

private val TileShape = RoundedCornerShape(22.dp)

/** Loading placeholder matching [ListingTile]. */
@Composable
fun ListingTileSkeleton(modifier: Modifier = Modifier) {
    Column(modifier, verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Box(Modifier.fillMaxWidth().aspectRatio(3f / 4f).clip(TileShape).shimmer())
        Box(Modifier.fillMaxWidth(0.4f).height(16.dp).clip(CircleShape).shimmer())
        Box(Modifier.fillMaxWidth(0.8f).height(12.dp).clip(CircleShape).shimmer())
    }
}

/** Dashboard number card (Marigold when it needs attention), with the ↗ affordance. */
@Composable
fun StatCard(label: String, value: String, modifier: Modifier = Modifier, highlighted: Boolean = false, onClick: (() -> Unit)? = null) {
    val container = if (highlighted) Pikzu.colors.marigold else MaterialTheme.colorScheme.surfaceContainerLowest
    val content = if (highlighted) Pikzu.colors.onMarigold else MaterialTheme.colorScheme.onSurface
    Surface(
        color = container,
        contentColor = content,
        shape = MaterialTheme.shapes.large,
        modifier = modifier.then(if (onClick != null) Modifier.expressiveClickable(onClick = onClick) else Modifier),
    ) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.SpaceBetween) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(label, style = MaterialTheme.typography.labelLarge, modifier = Modifier.weight(1f), maxLines = 1, overflow = TextOverflow.Ellipsis)
                if (onClick != null) {
                    Box(Modifier.size(30.dp).clip(CircleShape).background(content.copy(alpha = 0.08f)), contentAlignment = Alignment.Center) {
                        Icon(Icons.Rounded.NorthEast, null, Modifier.size(16.dp))
                    }
                }
            }
            Spacer(Modifier.height(14.dp))
            Text(value, style = MaterialTheme.typography.headlineMedium)
        }
    }
}

/**
 * Pill segmented control with a sliding indicator on the expressive spatial spring, e.g.
 * Buying | Selling or For you | Following.
 */
@Composable
fun SegmentedTabs(options: List<String>, selectedIndex: Int, onSelect: (Int) -> Unit, modifier: Modifier = Modifier, onDark: Boolean = false) {
    val track = if (onDark) Color.Black.copy(alpha = 0.35f) else MaterialTheme.colorScheme.surfaceContainerHigh
    val indicator = if (onDark) Color.White else MaterialTheme.colorScheme.primary
    val selectedText = if (onDark) PikzuTokens.Ink else MaterialTheme.colorScheme.onPrimary
    val idleText = if (onDark) Color.White.copy(alpha = 0.85f) else MaterialTheme.colorScheme.onSurfaceVariant
    BoxWithConstraints(modifier.height(48.dp).clip(CircleShape).background(track).padding(4.dp)) {
        val segment = maxWidth / options.size
        val offset by animateDpAsState(segment * selectedIndex, MaterialTheme.motionScheme.defaultSpatialSpec(), label = "segment")
        Box(Modifier.offset(x = offset).width(segment).fillMaxHeight().clip(CircleShape).background(indicator))
        Row(Modifier.fillMaxSize()) {
            options.forEachIndexed { index, label ->
                val color by animateColorAsState(if (index == selectedIndex) selectedText else idleText, label = "segmentText")
                Box(
                    Modifier.weight(1f).fillMaxHeight().clip(CircleShape).clickable { onSelect(index) },
                    contentAlignment = Alignment.Center,
                ) { Text(label, color = color, style = MaterialTheme.typography.labelLarge, maxLines = 1) }
            }
        }
    }
}

/** Horizontally scrolling filter pills; the selected one turns ink (case-study "All" chip). */
@Composable
fun <K> ChipRow(
    options: List<Pair<K, String>>,
    selected: K?,
    onSelect: (K) -> Unit,
    modifier: Modifier = Modifier,
    contentPadding: PaddingValues = PaddingValues(horizontal = 20.dp),
) {
    LazyRow(modifier, contentPadding = contentPadding, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        items(options, key = { it.first.toString() }) { (key, label) ->
            FilterChip(
                selected = key == selected,
                onClick = { onSelect(key) },
                label = { Text(label, style = MaterialTheme.typography.labelLarge) },
                shape = CircleShape,
                colors = FilterChipDefaults.filterChipColors(
                    containerColor = MaterialTheme.colorScheme.surfaceContainerLowest,
                    labelColor = MaterialTheme.colorScheme.onSurface,
                    selectedContainerColor = MaterialTheme.colorScheme.primary,
                    selectedLabelColor = MaterialTheme.colorScheme.onPrimary,
                ),
                border = FilterChipDefaults.filterChipBorder(
                    enabled = true,
                    selected = key == selected,
                    borderColor = MaterialTheme.colorScheme.outlineVariant,
                    selectedBorderColor = Color.Transparent,
                ),
                modifier = Modifier.height(40.dp),
            )
        }
    }
}

/** Read-only search pill that opens search (Explore, Home). */
@Composable
fun SearchPill(placeholder: String, onClick: () -> Unit, modifier: Modifier = Modifier, trailing: @Composable (() -> Unit)? = null) {
    Row(
        modifier
            .fillMaxWidth()
            .height(SearchHeight)
            .clip(CircleShape)
            .background(MaterialTheme.colorScheme.surfaceContainerLowest)
            .border(1.dp, MaterialTheme.colorScheme.outlineVariant, CircleShape)
            .expressiveClickable(onClick = onClick)
            .padding(start = 18.dp, end = 5.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Icon(Icons.Rounded.Search, null, tint = MaterialTheme.colorScheme.onSurfaceVariant)
        Text(placeholder, Modifier.weight(1f), color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodyLarge, maxLines = 1)
        trailing?.invoke()
    }
}

/** Every search box in the app is this tall (pill on Explore, field on Search). */
val SearchHeight = 52.dp

/**
 * Editable search field, same height and look as [SearchPill]: a plain text field in a pill, so it
 * never grows to Material's 56 dp + label padding.
 */
@Composable
fun SearchField(
    value: String,
    onValueChange: (String) -> Unit,
    placeholder: String,
    modifier: Modifier = Modifier,
    onSearch: () -> Unit = {},
) {
    val ink = MaterialTheme.colorScheme.onSurface
    BasicTextField(
        value = value,
        onValueChange = onValueChange,
        modifier = modifier.height(SearchHeight),
        singleLine = true,
        textStyle = MaterialTheme.typography.bodyLarge.copy(color = ink),
        cursorBrush = SolidColor(ink),
        keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
        keyboardActions = KeyboardActions(onSearch = { onSearch() }),
        decorationBox = { field ->
            Row(
                Modifier
                    .fillMaxSize()
                    .clip(CircleShape)
                    .background(MaterialTheme.colorScheme.surfaceContainerLowest)
                    .border(1.dp, MaterialTheme.colorScheme.outlineVariant, CircleShape)
                    .padding(start = 16.dp, end = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Icon(Icons.Rounded.Search, null, tint = MaterialTheme.colorScheme.onSurfaceVariant)
                Box(Modifier.weight(1f)) {
                    if (value.isEmpty()) {
                        Text(placeholder, color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodyLarge, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                    field()
                }
                AnimatedVisibility(value.isNotEmpty(), enter = fadeIn() + scaleIn(), exit = fadeOut() + scaleOut()) {
                    IconButton(onClick = { onValueChange("") }, modifier = Modifier.size(44.dp)) {
                        Icon(Icons.Rounded.Close, contentDescription = "Clear search", tint = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
            }
        },
    )
}

/** Rounded white card that groups content on the light canvas. */
@Composable
fun PikzuCard(modifier: Modifier = Modifier, onClick: (() -> Unit)? = null, content: @Composable ColumnScope.() -> Unit) {
    Surface(
        color = MaterialTheme.colorScheme.surfaceContainerLowest,
        shape = MaterialTheme.shapes.large,
        modifier = modifier.fillMaxWidth().then(if (onClick != null) Modifier.expressiveClickable(onClick = onClick) else Modifier),
    ) { Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp), content = content) }
}

/** Icon in a soft rounded square, for list rows and menus. */
@Composable
fun IconTile(
    icon: ImageVector,
    modifier: Modifier = Modifier,
    container: Color = MaterialTheme.colorScheme.surfaceContainerHigh,
    tint: Color = MaterialTheme.colorScheme.onSurface,
) {
    Box(modifier.size(44.dp).clip(RoundedCornerShape(14.dp)).background(container), contentAlignment = Alignment.Center) {
        Icon(icon, null, tint = tint, modifier = Modifier.size(22.dp))
    }
}

/** Glyph for a category slug (Explore cards, Sell picker). */
fun categoryIcon(slug: String): ImageVector = when {
    "thrift" in slug || "ethnic" in slug || "fashion" in slug -> Icons.Rounded.Checkroom
    "sneaker" in slug || "shoe" in slug || "street" in slug -> Icons.AutoMirrored.Rounded.DirectionsRun
    "phone" in slug || "laptop" in slug -> Icons.Rounded.PhoneAndroid
    "electronic" in slug || "gadget" in slug -> Icons.Rounded.Headphones
    "home" in slug -> Icons.Rounded.Chair
    "beauty" in slug -> Icons.Rounded.Spa
    "bag" in slug || "accessor" in slug -> Icons.Rounded.Watch
    "sport" in slug -> Icons.Rounded.SportsSoccer
    "kid" in slug || "toy" in slug -> Icons.Rounded.ChildCare
    "book" in slug -> Icons.AutoMirrored.Rounded.MenuBook
    else -> Icons.Rounded.Category
}

/** "12.4k" style counts for the action rail. */
fun compactCount(n: Int): String = when {
    n < 1_000 -> n.toString()
    n < 10_000 -> "%.1fk".format(n / 1_000.0).replace(".0k", "k")
    n < 1_000_000 -> "${n / 1_000}k"
    else -> "%.1fM".format(n / 1_000_000.0).replace(".0M", "M")
}
