package com.pikzu.app

import androidx.compose.runtime.saveable.rememberSaveable
import com.pikzu.app.brand.PikzuSplash
import androidx.compose.ui.platform.LocalContext
import com.pikzu.core.network.resolveMediaUrl
import com.pikzu.feature.checkout.openCustomTab
import androidx.compose.runtime.mutableIntStateOf
import com.pikzu.feature.sell.EditListingScreen
import com.pikzu.feature.chat.ChatPickerSheet
import androidx.compose.ui.unit.IntOffset
import androidx.compose.animation.core.LinearEasing
import androidx.activity.BackEventCompat
import com.pikzu.feature.discover.NearbyMapScreen
import com.pikzu.core.designsystem.pressScale
import androidx.compose.foundation.layout.height
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.layout.layout
import androidx.compose.material3.ripple
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import android.view.HapticFeedbackConstants
import android.Manifest
import android.app.Activity
import android.content.Intent
import android.os.Build
import android.os.Bundle
import java.net.URI
import java.net.URLDecoder
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedContentTransitionScope
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.EnterTransition
import androidx.compose.animation.ExitTransition
import androidx.compose.animation.SharedTransitionLayout
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.Chat
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Explore
import androidx.compose.material.icons.rounded.Home
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material3.Badge
import androidx.compose.material3.BadgedBox
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialShapes
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.toShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.ui.draw.blur
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import androidx.core.view.WindowCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleRegistry
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.LifecycleEventObserver
import androidx.compose.runtime.DisposableEffect
import androidx.compose.animation.core.updateTransition
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.EnterExitState
import androidx.compose.animation.AnimatedVisibilityScope
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.repeatOnLifecycle
import androidx.navigation.NavBackStackEntry
import androidx.navigation.NavDestination.Companion.hasRoute
import androidx.navigation.NavGraphBuilder
import androidx.navigation.NavHostController
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import androidx.navigation.toRoute
import com.google.android.play.core.appupdate.AppUpdateManagerFactory
import com.google.android.play.core.appupdate.AppUpdateOptions
import com.google.android.play.core.install.model.AppUpdateType
import com.google.android.play.core.install.model.UpdateAvailability
import com.pikzu.core.designsystem.LocalNavAnimatedScope
import com.pikzu.core.designsystem.LocalSharedTransitionScope
import com.pikzu.core.designsystem.NavMotion
import com.pikzu.core.designsystem.Pikzu
import com.pikzu.core.designsystem.PikzuMotion
import com.pikzu.core.designsystem.PikzuTheme
import com.pikzu.core.designsystem.PikzuTokens
import com.pikzu.core.designsystem.RouteKind
import com.pikzu.core.designsystem.acrylic
import com.pikzu.core.designsystem.expressiveClickable
import com.pikzu.core.designsystem.navMotion
import com.pikzu.core.network.ListingCard
import com.pikzu.core.network.PikzuApi
import com.pikzu.core.network.apiCall
import com.pikzu.core.network.needsSignIn
import com.pikzu.core.network.userMessage
import com.pikzu.feature.chat.ChatLive
import com.pikzu.feature.chat.InboxScreen
import com.pikzu.feature.chat.ThreadScreen
import com.pikzu.feature.checkout.CheckoutScreen
import com.pikzu.feature.discover.ExploreScreen
import com.pikzu.feature.discover.ListingScreen
import com.pikzu.feature.discover.ListingSheet
import com.pikzu.feature.discover.OfferSheet
import com.pikzu.feature.discover.SavedScreen
import com.pikzu.feature.discover.SearchScreen
import com.pikzu.feature.discover.ShopScreen
import com.pikzu.feature.feed.FeedScreen
import com.pikzu.feature.orders.OrderScreen
import com.pikzu.feature.orders.OrdersScreen
import com.pikzu.feature.sell.SellScreen
import kotlinx.coroutines.launch
import kotlinx.serialization.Serializable
import org.koin.compose.koinInject

@Serializable data object FeedRoute
@Serializable data object ExploreRoute
@Serializable data object InboxRoute
@Serializable data object ProfileRoute
@Serializable data object SellRoute
@Serializable data object SignInRoute
@Serializable data object SellerHubRoute
@Serializable data class EditListingRoute(val listingId: String)
@Serializable data object PromotionsRoute
@Serializable data object ArchivedRoute
@Serializable data object VerificationRoute
@Serializable data class HelpDeskRoute(val ticket: String? = null)
@Serializable data object SavedRoute
@Serializable data object NotificationsRoute
@Serializable data object OrdersRoute
@Serializable data object NearbyMapRoute
@Serializable data class SearchRoute(val category: String? = null, val openFilters: Boolean = false, val query: String? = null)
/** [sharedKey] is the tile the page grows out of; null opens it as a sheet. */
@Serializable data class ListingRoute(val listingId: String, val sharedKey: String? = null)
@Serializable data class ShopRoute(val handle: String)
@Serializable data class CheckoutRoute(val listingId: String)
@Serializable data class OrderRoute(val orderId: String)
@Serializable data class ThreadRoute(val conversationId: String)

/** Where an incoming pikzu:// link should land. */
sealed interface DeepLink {
    data class Order(val orderId: String, val paymentResult: String? = null) : DeepLink
    data class Chat(val conversationId: String) : DeepLink
    data class Listing(val listingId: String) : DeepLink
    data class Ticket(val ticketId: String) : DeepLink
    data object Home : DeepLink
}

private val UUID_PATTERN = Regex("[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}")

/**
 * pikzu://payment?order=…&result=… (wallet return), pikzu://order/{id}, pikzu://chat/{id},
 * pikzu://listing/{id}, pikzu://home. Links are untrusted input (any app can fire them):
 * ids must be UUIDs, everything else is ignored.
 */
fun parseDeepLink(link: String?): DeepLink? {
    val uri = runCatching { URI(link ?: return null) }.getOrNull() ?: return null
    if (uri.scheme != "pikzu") return null
    val query = uri.rawQuery.orEmpty().split('&').mapNotNull {
        val (k, v) = it.split('=', limit = 2).takeIf { p -> p.size == 2 } ?: return@mapNotNull null
        URLDecoder.decode(k, "UTF-8") to URLDecoder.decode(v, "UTF-8")
    }.toMap()
    val id = uri.path.orEmpty().trim('/').takeIf { UUID_PATTERN.matches(it) }
    return when (uri.host) {
        "payment" -> query["order"]?.takeIf { UUID_PATTERN.matches(it) }?.let { DeepLink.Order(it, query["result"]) } ?: DeepLink.Home
        "order" -> id?.let { DeepLink.Order(it) }
        "chat" -> id?.let { DeepLink.Chat(it) }
        "listing" -> id?.let { DeepLink.Listing(it) }
        "ticket" -> id?.let { DeepLink.Ticket(it) }
        "home" -> DeepLink.Home
        else -> null
    }
}

class MainActivity : ComponentActivity() {
    private var pending by mutableStateOf<DeepLink?>(null)

    /**
     * Ask for the display's fastest mode at the current resolution (120 Hz on the S24 Ultra), so
     * scrolling and animations use every frame the panel offers. The system may still lower it
     * to save power when nothing moves.
     */
    private fun preferHighestRefreshRate() {
        val display = if (Build.VERSION.SDK_INT >= 30) display else @Suppress("DEPRECATION") windowManager.defaultDisplay
        val current = display?.mode ?: return
        val best = display.supportedModes
            .filter { it.physicalWidth == current.physicalWidth && it.physicalHeight == current.physicalHeight }
            .maxByOrNull { it.refreshRate } ?: return
        window.attributes = window.attributes.apply { preferredDisplayModeId = best.modeId }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        installSplashScreen()
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        preferHighestRefreshRate()
        pending = parseDeepLink(intent?.dataString)
        if (Build.VERSION.SDK_INT >= 33) {
            registerForActivityResult(ActivityResultContracts.RequestPermission()) {}.launch(Manifest.permission.POST_NOTIFICATIONS)
        }
        checkForUpdate()
        val coldStart = savedInstanceState == null
        setContent {
            PikzuTheme {
                // The logo animation plays on its own (composing the feed under it dropped frames); the
                // app composes behind its last frame, then the splash fades away.
                var splash by rememberSaveable { mutableStateOf(coldStart) }
                var showApp by rememberSaveable { mutableStateOf(!coldStart) }
                LaunchedEffect(showApp) {
                    if (showApp && splash) {
                        // Let the app lay out and draw its first frames behind the splash first.
                        repeat(3) { androidx.compose.runtime.withFrameNanos { } }
                        splash = false
                    }
                }
                // First run, after the splash: pick interests (full screen), then a hands-on tour on
                // the real feed (swipe, double-tap, hold, buy). 0 = interests, 1 = tour, 2 = done.
                var onboarding by rememberSaveable { mutableStateOf(if (OnboardingPrefs.done(this@MainActivity)) 2 else 0) }
                val api = org.koin.compose.koinInject<com.pikzu.core.network.PikzuApi>()
                LaunchedEffect(Unit) { OnboardingPrefs.sync(this@MainActivity, api) }
                Box(Modifier.fillMaxSize()) {
                    if (!showApp) {
                        // Nothing heavy until the logo animation is done.
                    } else if (onboarding == 0) {
                        InterestsOnboarding(api, this@MainActivity, onDone = { onboarding = 1 })
                    } else {
                        FeedCoachHost(
                            active = onboarding == 1 && !splash,
                            onDone = {
                                OnboardingPrefs.finish(this@MainActivity)
                                onboarding = 2
                            },
                        ) { PikzuApp(pending, onHandled = { pending = null }) }
                    }
                    // eSewa / Khalti inside the app; the wallet's pikzu://payment return is a deep link.
                    com.pikzu.core.designsystem.PaymentHost(onReturn = { pending = parseDeepLink(it) })
                    AnimatedVisibility(splash, enter = EnterTransition.None, exit = fadeOut(tween(320))) {
                        PikzuSplash(onFinished = { showApp = true })
                    }
                }
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        pending = parseDeepLink(intent.dataString)
    }

    /** Play in-app updates: flexible download in the background; Play prompts to restart when ready. */
    private fun checkForUpdate() {
        val manager = AppUpdateManagerFactory.create(this)
        manager.appUpdateInfo.addOnSuccessListener { info ->
            if (info.updateAvailability() == UpdateAvailability.UPDATE_AVAILABLE && info.isUpdateTypeAllowed(AppUpdateType.FLEXIBLE)) {
                manager.startUpdateFlowForResult(info, this, AppUpdateOptions.defaultOptions(AppUpdateType.FLEXIBLE), UPDATE_REQUEST)
            }
        }
    }

    private companion object {
        const val UPDATE_REQUEST = 7001
    }
}

private data class Tab(val route: Any, val label: String, val icon: ImageVector)

private val TABS = listOf(
    Tab(FeedRoute, "Home", Icons.Rounded.Home),
    Tab(ExploreRoute, "Explore", Icons.Rounded.Explore),
    Tab(InboxRoute, "Inbox", Icons.AutoMirrored.Rounded.Chat),
    Tab(ProfileRoute, "You", Icons.Rounded.Person),
)

/** Tab switch: one copy of each tab, state kept, Home at the root. */
private fun NavHostController.openTab(route: Any) = navigate(route) {
    popUpTo(FeedRoute) { saveState = true }
    launchSingleTop = true
    restoreState = true
}

/** How each destination moves (see navMotion): tabs fade, sheets rise, tiles morph, pages slide. */
private fun NavBackStackEntry.kind(): RouteKind {
    val d = destination
    return when {
        TABS.any { d.hasRoute(it.route::class) } -> RouteKind.Tab
        d.hasRoute(ListingRoute::class) -> if (toRoute<ListingRoute>().sharedKey != null) RouteKind.Morph else RouteKind.Sheet
        d.hasRoute(CheckoutRoute::class) || d.hasRoute(SellRoute::class) || d.hasRoute(SignInRoute::class) -> RouteKind.Sheet
        else -> RouteKind.Page
    }
}

/** Container transform length: matches the bounds spring (PikzuMotion.bounds) settling time. */
private const val MORPH_MS = 420

private fun AnimatedContentTransitionScope<NavBackStackEntry>.motion(pop: Boolean) =
    navMotion(initialState.kind(), targetState.kind(), pop)

private val enterMotion: AnimatedContentTransitionScope<NavBackStackEntry>.() -> EnterTransition = {
    when (motion(pop = false)) {
        // Tabs switch instantly (TikTok/Instagram): no cross-fade of two full screens.
        NavMotion.FadeThrough -> EnterTransition.None
        // Nested pages: a short slide + fade (fast, nothing scales from the centre, no black gap).
        NavMotion.SharedAxis -> slideInHorizontally(PikzuMotion.navIn) { it / 5 } + fadeIn(PikzuMotion.navFadeIn)
        NavMotion.SlideUp -> slideInVertically(PikzuMotion.sheetIn) { it }
        // The nav transition must last as long as the shared-bounds spring, or the morph is skipped.
        NavMotion.Morph -> fadeIn(tween(MORPH_MS, easing = PikzuMotion.EnterEasing))
    }
}

private val exitMotion: AnimatedContentTransitionScope<NavBackStackEntry>.() -> ExitTransition = {
    when (motion(pop = false)) {
        NavMotion.FadeThrough -> ExitTransition.None
        NavMotion.SharedAxis -> slideOutHorizontally(PikzuMotion.navIn) { -it / 10 } + fadeOut(PikzuMotion.navFadeIn, targetAlpha = PikzuMotion.COVERED_ALPHA)
        // The screen underneath stays put while the sheet covers it; under a morph it fades away.
        NavMotion.SlideUp -> ExitTransition.KeepUntilTransitionsFinished
        NavMotion.Morph -> fadeOut(tween(MORPH_MS))
    }
}

private val popEnterMotion: AnimatedContentTransitionScope<NavBackStackEntry>.() -> EnterTransition = {
    when (motion(pop = true)) {
        // Tabs switch instantly (TikTok/Instagram): no cross-fade of two full screens.
        NavMotion.FadeThrough -> EnterTransition.None
        NavMotion.SharedAxis -> slideInHorizontally(PikzuMotion.navBack) { -it / 10 } + fadeIn(PikzuMotion.navFadeBack, initialAlpha = PikzuMotion.COVERED_ALPHA)
        NavMotion.SlideUp -> EnterTransition.None
        NavMotion.Morph -> fadeIn(tween(MORPH_MS))
    }
}

private val popExitMotion: AnimatedContentTransitionScope<NavBackStackEntry>.() -> ExitTransition = {
    when (motion(pop = true)) {
        NavMotion.FadeThrough -> ExitTransition.None
        NavMotion.SharedAxis -> slideOutHorizontally(PikzuMotion.navBack) { it / 5 } + fadeOut(PikzuMotion.navFadeBack)
        NavMotion.SlideUp -> slideOutVertically(PikzuMotion.sheetOut) { it }
        NavMotion.Morph -> fadeOut(tween(MORPH_MS, easing = PikzuMotion.ExitEasing)) // shrinks back into the tile
    }
}

/**
 * Back gesture (predictive back): the transition is scrubbed by the finger, so it must be linear
 * and must never scale. Navigation's default here is a scale-down to the centre, which reads as
 * "closing the app". Pages slide away toward the side the swipe started from while the page
 * underneath slides back in; tabs fade, sheets slide down.
 */
private val gestureEase = tween<IntOffset>(PikzuMotion.NAV_BACK_MS, easing = LinearEasing)

private val predictivePopEnterMotion: AnimatedContentTransitionScope<NavBackStackEntry>.(Int) -> EnterTransition = { edge ->
    when (motion(pop = true)) {
        NavMotion.SharedAxis -> slideInHorizontally(gestureEase) { if (edge == BackEventCompat.EDGE_RIGHT) it / 4 else -it / 4 } +
            fadeIn(tween(PikzuMotion.NAV_BACK_MS, easing = LinearEasing), initialAlpha = PikzuMotion.COVERED_ALPHA)
        NavMotion.SlideUp -> EnterTransition.None
        else -> fadeIn(tween(PikzuMotion.NAV_BACK_MS, easing = LinearEasing))
    }
}

private val predictivePopExitMotion: AnimatedContentTransitionScope<NavBackStackEntry>.(Int) -> ExitTransition = { edge ->
    when (motion(pop = true)) {
        NavMotion.SharedAxis -> slideOutHorizontally(gestureEase) { if (edge == BackEventCompat.EDGE_RIGHT) -it else it }
        NavMotion.SlideUp -> slideOutVertically(gestureEase) { it }
        else -> fadeOut(tween(PikzuMotion.NAV_BACK_MS, easing = LinearEasing))
    }
}

/**
 * `composable<T>` that hands its AnimatedVisibilityScope to shared-element modifiers and paints an
 * opaque page: sheets slide over the screen they cover, so no page may be see-through.
 */
private inline fun <reified T : Any> NavGraphBuilder.screen(
    opaque: Boolean = true,
    noinline content: @Composable (NavBackStackEntry) -> Unit,
) = composable<T> { entry ->
    CompositionLocalProvider(LocalNavAnimatedScope provides this) {
        // Morphing pages paint their own background inside the shared container instead.
        Box(Modifier.fillMaxSize().then(if (opaque) Modifier.background(MaterialTheme.colorScheme.background) else Modifier)) { content(entry) }
    }
}

@Composable
fun PikzuApp(pending: DeepLink?, onHandled: () -> Unit) {
    val nav = rememberNavController()
    val entry by nav.currentBackStackEntryAsState()
    val api: PikzuApi = koinInject()
    val scope = rememberCoroutineScope()
    val destination = entry?.destination
    val onFeed = destination?.hasRoute(FeedRoute::class) == true
    val chatLive: ChatLive = koinInject()
    val unread by chatLive.unread.collectAsStateWithLifecycle()
    // One live chat stream while the app is on screen; it reconnects by itself.
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    LaunchedEffect(chatLive) { lifecycle.repeatOnLifecycle(Lifecycle.State.STARTED) { chatLive.run() } }

    // Light status-bar icons over video; theme-appropriate everywhere else.
    val view = LocalView.current
    val dark = isSystemInDarkTheme()
    SideEffect {
        val window = (view.context as? Activity)?.window ?: return@SideEffect
        WindowCompat.getInsetsController(window, view).isAppearanceLightStatusBars = !dark && !onFeed
    }

    fun open(link: DeepLink) {
        when (link) {
            is DeepLink.Order -> nav.navigate(OrderRoute(link.orderId)) { launchSingleTop = true }
            is DeepLink.Chat -> nav.navigate(ThreadRoute(link.conversationId)) { launchSingleTop = true }
            is DeepLink.Listing -> nav.navigate(ListingRoute(link.listingId)) { launchSingleTop = true }
            is DeepLink.Ticket -> nav.navigate(HelpDeskRoute(link.ticketId)) { launchSingleTop = true }
            DeepLink.Home -> nav.openTab(FeedRoute)
        }
    }

    val tabContext = LocalContext.current

    /** Seller pays Rs 100 (eSewa, in a Custom Tab) to boost a live listing for 24 h. */
    fun boost(listingId: String) {
        scope.launch {
            apiCall { api.boost(listingId, "esewa") }
                .onSuccess { com.pikzu.core.designsystem.InAppPayment.open(resolveMediaUrl(it.launchUrl)) }
                .onFailure { com.pikzu.core.designsystem.Toasts.error(it.userMessage()) }
        }
    }

    /** "Ask" on a clip: open (or create) the conversation; sign in first if needed. */
    fun startChat(listingId: String) {
        scope.launch {
            apiCall { api.startConversation(listingId) }
                .onSuccess { nav.navigate(ThreadRoute(it.id)) }
                .onFailure { if (it.needsSignIn()) nav.navigate(SignInRoute) else com.pikzu.core.designsystem.Toasts.error(it.userMessage()) }
        }
    }

    // Details sheet over the feed, and the make-an-offer sheet (feed, sheet or listing page).
    var sheetCard by remember { mutableStateOf<ListingCard?>(null) }
    var offerCard by remember { mutableStateOf<ListingCard?>(null) }
    var chatShare by remember { mutableStateOf<ListingCard?>(null) }
    var feedRefresh by remember { mutableIntStateOf(0) }
    // Re-tapping the tab you're on refreshes it (with the expressive indicator).
    var tabRefresh by remember { mutableStateOf(listOf(0, 0, 0, 0)) }
    var offerBusy by remember { mutableStateOf(false) }
    var offerError by remember { mutableStateOf<String?>(null) }

    fun openOffer(card: ListingCard) {
        offerError = null
        offerCard = card
    }

    fun sendOffer(card: ListingCard, listingIds: List<String>, amountPaisa: Long) {
        offerBusy = true
        offerError = null
        scope.launch {
            apiCall {
                val conversation = api.startConversation(card.id)
                api.makeOffer(conversation.id, listingIds, amountPaisa)
                conversation.id
            }.onSuccess {
                offerCard = null
                nav.navigate(ThreadRoute(it))
            }.onFailure {
                if (it.needsSignIn()) {
                    offerCard = null
                    nav.navigate(SignInRoute)
                } else {
                    offerError = it.userMessage()
                }
            }
            offerBusy = false
        }
    }

    LaunchedEffect(pending) {
        val link = pending ?: return@LaunchedEffect
        open(link)
        if (link is DeepLink.Order) {
            when (link.paymentResult) {
                "success" -> com.pikzu.core.designsystem.Toasts.success("Payment received. Pikzu is holding it until delivery.")
                "failed", "cancelled" -> com.pikzu.core.designsystem.Toasts.error("Payment didn't go through. You can try again from the order.")
            }
        }
        onHandled()
    }

    val selectedTab = TABS.indexOfFirst { destination?.hasRoute(it.route::class) == true }
    val back: () -> Unit = { nav.popBackStack() }
    val signIn: () -> Unit = { nav.navigate(SignInRoute) }
    val openListing: (String, String?) -> Unit = { id, key -> nav.navigate(ListingRoute(id, key)) }
    val openShop: (String) -> Unit = { nav.navigate(ShopRoute(it)) }
    /** Banner / announcement links: "#tag", "category:<slug>", "@handle", https, or a web path. */
    val openLink: (String) -> Unit = { link ->
        when {
            link.startsWith("#") -> nav.navigate(SearchRoute(query = link))
            link.startsWith("category:") -> nav.navigate(SearchRoute(link.removePrefix("category:")))
            link.startsWith("@") -> nav.navigate(ShopRoute(link.removePrefix("@")))
            link.startsWith("/@") -> nav.navigate(ShopRoute(link.removePrefix("/@").substringBefore('/')))
            link.startsWith("https://") -> openCustomTab(tabContext, link)
            link.startsWith("/") && !link.startsWith("//") ->
                openCustomTab(tabContext, com.pikzu.core.network.BuildConfig.WEB_URL.trimEnd('/') + link)
        }
    }

    // The feed lives outside the NavHost. Navigation disposes hidden destinations, so every return
    // to Home rebuilt the pager, the video surface and three clip pages in one frame (the lag).
    // Kept alive here, it is only hidden: not drawn, not touchable, player paused. It shows while
    // the Home entry is on screen, including under a page sliding in or out.
    val visibleEntries by nav.visibleEntries.collectAsStateWithLifecycle()
    fun tabOnTop(route: Any) = destination?.hasRoute(route::class) == true
    // On a tab switch the NavHost keeps both tab entries "visible" for its transition, so both
    // kept tabs were placed at once: the later one (You) drew over the earlier one (Explore) and
    // took its taps. Between tabs only the destination shows (instant, like the system tab bar);
    // under a page sliding in or out (listing, chat…) the tab below stays visible.
    val onTab = selectedTab >= 0
    fun tabShown(route: Any) =
        tabOnTop(route) || (!onTab && visibleEntries.any { it.destination.hasRoute(route::class) })
    val feedShown = tabShown(FeedRoute)

    // Explore, Inbox and You work the same way: composed on first visit, then kept (see KeptTab).

    // Announcement deck up: the whole app blurs behind it (Android 12+; older phones keep the scrim).
    val behindBlur by animateDpAsState(if (AnnouncementOverlay.showing) 14.dp else 0.dp, tween(260), label = "annBlur")
    Box(
        Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .then(if (behindBlur > 0.dp) Modifier.blur(behindBlur) else Modifier),
    ) {
        Box(Modifier.fillMaxSize().graphicsLayer { alpha = if (feedShown) 1f else 0f }) {
            FeedScreen(
                onBuy = { nav.navigate(CheckoutRoute(it)) },
                onMessage = ::startChat,
                onOpenListing = { sheetCard = it },
                onOpenShop = openShop,
                onSearch = { nav.navigate(SearchRoute()) },
                onSignIn = signIn,
                onNearbyMap = { nav.navigate(NearbyMapRoute) },
                onShareToChat = { chatShare = it },
                onTag = { nav.navigate(SearchRoute(query = "#$it")) },
                refreshSignal = feedRefresh,
                visible = feedShown,
            )
            // Pages paint over the feed but don't all consume touches: taps that fall through stop here.
            if (!feedShown) Box(Modifier.fillMaxSize().pointerInput(Unit) {})
        }
        SharedTransitionLayout {
            CompositionLocalProvider(LocalSharedTransitionScope provides this) {
              Box(Modifier.fillMaxSize()) {
                KeptTab(tabShown(ExploreRoute), tabOnTop(ExploreRoute)) {
                    ExploreScreen(
                        onSearch = { nav.navigate(SearchRoute(it)) },
                        onOpenListing = openListing,
                        onNotifications = { nav.navigate(NotificationsRoute) },
                        onFilters = { nav.navigate(SearchRoute(openFilters = true)) },
                        onNearby = { nav.navigate(NearbyMapRoute) },
                        onSignIn = signIn,
                        refreshSignal = tabRefresh[1],
                        onQuery = { nav.navigate(SearchRoute(query = it)) },
                        onLink = openLink,
                    )
                }
                KeptTab(tabShown(InboxRoute), tabOnTop(InboxRoute)) {
                    InboxScreen(onOpen = { nav.navigate(ThreadRoute(it)) }, onSignIn = signIn, refreshSignal = tabRefresh[2])
                }
                KeptTab(tabShown(ProfileRoute), tabOnTop(ProfileRoute)) {
                    ProfileScreen(
                        refreshSignal = tabRefresh[3],
                        onHelpDesk = { nav.navigate(HelpDeskRoute()) },
                        onSignIn = signIn,
                        onOrders = { nav.navigate(OrdersRoute) },
                        onSaved = { nav.navigate(SavedRoute) },
                        onNotifications = { nav.navigate(NotificationsRoute) },
                        onInbox = { nav.openTab(InboxRoute) },
                        onSellerHub = { nav.navigate(SellerHubRoute) },
                        onShop = openShop,
                        onSell = { nav.navigate(SellRoute) },
                    )
                }
                NavHost(
                    nav,
                    startDestination = FeedRoute,
                    modifier = Modifier.fillMaxSize(),
                    enterTransition = enterMotion,
                    exitTransition = exitMotion,
                    popEnterTransition = popEnterMotion,
                    popExitTransition = popExitMotion,
                    predictivePopEnterTransition = predictivePopEnterMotion,
                    predictivePopExitTransition = predictivePopExitMotion,
                ) {
                    // Transparent: the live feed underneath shows through (see above).
                    screen<FeedRoute>(opaque = false) {}
                    screen<NearbyMapRoute> { NearbyMapScreen(onBack = back, onOpenListing = { sheetCard = it }) }
                    // Tabs live outside the NavHost (KeptTab above); these only drive back stack and motion.
                    screen<ExploreRoute>(opaque = false) {}
                    screen<InboxRoute>(opaque = false) {}
                    screen<ProfileRoute>(opaque = false) {}
                    screen<SearchRoute> { e ->
                        val route = e.toRoute<SearchRoute>()
                        SearchScreen(route.category, onBack = back, onOpenListing = openListing, openFilters = route.openFilters, initialQuery = route.query, onOpenShop = openShop)
                    }
                    screen<ListingRoute>(opaque = false) { e ->
                        val route = e.toRoute<ListingRoute>()
                        ListingScreen(
                            route.listingId,
                            sharedKey = route.sharedKey,
                            onBack = back,
                            onBuy = { nav.navigate(CheckoutRoute(it)) },
                            onMessage = ::startChat,
                            onOffer = ::openOffer,
                            onOpenShop = openShop,
                            onSignIn = signIn,
                            onTag = { nav.navigate(SearchRoute(query = "#$it")) },
                            onEdit = { nav.navigate(EditListingRoute(it)) },
                            onOpenSimilar = { nav.navigate(ListingRoute(it)) },
                        )
                    }
                    screen<ShopRoute> { e ->
                        ShopScreen(
                            e.toRoute<ShopRoute>().handle,
                            onBack = back,
                            onOpenListing = openListing,
                            onSignIn = signIn,
                            onMessage = ::startChat,
                            onEdit = { nav.navigate(EditListingRoute(it)) },
                            onManage = { nav.navigate(SellerHubRoute) },
                            onBoost = ::boost,
                        )
                    }
                    screen<SavedRoute> { SavedScreen(onBack = back, onOpenListing = openListing, onSignIn = signIn, onExplore = { nav.openTab(ExploreRoute) }) }
                    screen<NotificationsRoute> { NotificationsScreen(onBack = back, onOpen = ::open, onSignIn = signIn) }
                    screen<OrdersRoute> { OrdersScreen(onOpen = { nav.navigate(OrderRoute(it)) }, onSignIn = signIn, onBack = back) }
                    screen<SellRoute> { SellScreen(onSignIn = signIn, onDone = { nav.openTab(ProfileRoute) }, onBack = back) }
                    screen<SignInRoute> { SignInScreen(onDone = back, onBack = back) }
                    screen<SellerHubRoute> {
                        SellerHubScreen(
                            onBack = back,
                            onShop = { nav.navigate(ShopRoute(it)) },
                            onPromotions = { nav.navigate(PromotionsRoute) },
                            onArchived = { nav.navigate(ArchivedRoute) },
                            onVerification = { nav.navigate(VerificationRoute) },
                        )
                    }
                    screen<VerificationRoute> { VerificationScreen(onBack = back) }
                    screen<HelpDeskRoute> { e -> HelpDeskScreen(onBack = back, openTicket = e.toRoute<HelpDeskRoute>().ticket) }
                    screen<PromotionsRoute> { PromotionsScreen(onBack = back) }
                    screen<ArchivedRoute> { ArchivedScreen(onBack = back) }
                    screen<EditListingRoute> { e -> EditListingScreen(e.toRoute<EditListingRoute>().listingId, onBack = back) }
                    screen<CheckoutRoute> { e ->
                        CheckoutScreen(
                            listingId = e.toRoute<CheckoutRoute>().listingId,
                            onSignIn = signIn,
                            onOrder = { nav.navigateToOrder(it) },
                            onBack = back,
                        )
                    }
                    screen<OrderRoute> { e -> OrderScreen(e.toRoute<OrderRoute>().orderId, onBack = back) }
                    screen<ThreadRoute> { e ->
                        ThreadScreen(
                            e.toRoute<ThreadRoute>().conversationId,
                            onBack = back,
                            onOpenListing = { openListing(it, null) },
                            onBuy = { nav.navigate(CheckoutRoute(it)) },
                        )
                    }
                }
              }
            }
        }

        AnimatedVisibility(
            selectedTab >= 0,
            Modifier.align(Alignment.BottomCenter),
            enter = slideInVertically(PikzuMotion.slide) { it } + fadeIn(PikzuMotion.fadeIn()),
            exit = slideOutVertically(PikzuMotion.sheetOut) { it } + fadeOut(PikzuMotion.fadeOut()),
        ) {
            AcrylicNavBar(
                dark = onFeed || dark,
                selected = selectedTab,
                inboxUnread = unread,
                onTab = {
                    when {
                        it != selectedTab -> nav.openTab(TABS[it].route)
                        it == 0 -> feedRefresh++
                        else -> tabRefresh = tabRefresh.toMutableList().also { list -> list[it] = list[it] + 1 }
                    }
                },
                onSell = { nav.navigate(SellRoute) },
            )
        }
        sheetCard?.let { card ->
            ListingSheet(
                card,
                onDismiss = { sheetCard = null },
                onBuy = { nav.navigate(CheckoutRoute(it)) },
                onMessage = ::startChat,
                onOffer = ::openOffer,
                onOpenShop = openShop,
                onTag = { nav.navigate(SearchRoute(query = "#$it")) },
            )
        }
        chatShare?.let { card ->
            ChatPickerSheet(card, onDismiss = { chatShare = null }, onSent = { conversationId ->
                chatShare = null
                nav.navigate(ThreadRoute(conversationId))
            })
        }
        offerCard?.let { card ->
            OfferSheet(
                card,
                busy = offerBusy,
                error = offerError,
                onDismiss = { offerCard = null },
                onSubmit = { ids, amount -> sendOffer(card, ids, amount) },
            )
        }
        AnnouncementHost(
            api = api,
            quiet = destination?.let { it.hasRoute(CheckoutRoute::class) || it.hasRoute(SignInRoute::class) || it.hasRoute(SellRoute::class) } == true,
            onLink = openLink,
        )
        com.pikzu.core.designsystem.ToastHost(Modifier.align(Alignment.BottomCenter).navigationBarsPadding().padding(bottom = 100.dp))
    }
}

/**
 * A tab screen kept composed after its first visit. Navigation disposes destinations it hides, so
 * every visit used to rebuild the whole screen in one frame (~150 ms on Explore). Hidden here, it
 * is not placed (not drawn, not touchable), and its lifecycle drops to CREATED: lifecycle-aware collectors
 * and loops pause, ON_RESUME refreshes run on return, as they did inside the NavHost.
 *
 * It also stands in for the NavHost's AnimatedVisibilityScope, so its tiles still morph into the
 * listing page (container transform) and back.
 */
@Composable
private fun KeptTab(shown: Boolean, onTop: Boolean, content: @Composable () -> Unit) {
    val visited = remember { mutableStateOf(false) }
    if (shown && !visited.value) visited.value = true
    if (!visited.value) return
    val tx = updateTransition(if (onTop) EnterExitState.Visible else EnterExitState.PostExit, label = "keptTab")
    // Holds the transition open as long as the morph runs (the NavHost side lasts MORPH_MS too).
    tx.animateFloat({ tween(MORPH_MS) }, label = "keptTabHold") { if (it == EnterExitState.Visible) 1f else 0f }
    val scope = remember(tx) { object : AnimatedVisibilityScope { override val transition = tx } }
    val lifecycle = rememberGatedLifecycle(shown)
    // Hidden = measured but not placed: kept composed, but not drawn and not hit-tested, so a
    // hidden tab never swallows touches meant for the one on screen.
    Layout(
        content = { CompositionLocalProvider(LocalNavAnimatedScope provides scope, LocalLifecycleOwner provides lifecycle) { content() } },
        modifier = Modifier.fillMaxSize(),
    ) { measurables, constraints ->
        val placeables = measurables.map { it.measure(constraints) }
        layout(constraints.maxWidth, constraints.maxHeight) { if (shown) placeables.forEach { it.place(0, 0) } }
    }
}

/** The activity's lifecycle, capped at CREATED while [active] is false. */
@Composable
private fun rememberGatedLifecycle(active: Boolean): LifecycleOwner {
    val parent = LocalLifecycleOwner.current
    val owner = remember { GatedLifecycleOwner() }
    DisposableEffect(parent) {
        val observer = LifecycleEventObserver { source, _ -> owner.parent = source.lifecycle.currentState }
        parent.lifecycle.addObserver(observer)
        onDispose { parent.lifecycle.removeObserver(observer) }
    }
    SideEffect { owner.active = active }
    return owner
}

private class GatedLifecycleOwner : LifecycleOwner {
    private val registry = LifecycleRegistry(this)
    override val lifecycle: Lifecycle get() = registry
    var parent = Lifecycle.State.INITIALIZED
        set(value) { field = value; sync() }
    var active = false
        set(value) { field = value; sync() }

    private fun sync() {
        val target = if (active) parent else minOf(parent, Lifecycle.State.CREATED)
        val now = registry.currentState
        // A registry can't come back from DESTROYED, nor be destroyed before it was created.
        if (now == Lifecycle.State.DESTROYED || (now == Lifecycle.State.INITIALIZED && target == Lifecycle.State.DESTROYED)) return
        registry.currentState = target
    }
}

/** Pikzu Graphite (logo kit): reads on video, dark and light pages. */
private val NavBarColor = Color(0xFF1C1C21)

/** Icon-only tab width (24 dp icon + 14 dp each side); the selected tab grows past it. */
private val NavCollapsed = 52.dp

/**
 * Floating solid-graphite navigation, Material 3 Expressive: the selected
 * tab grows into a Marigold pill that reveals its label on a bouncy spring, the others shrink to
 * icons. Widths change in the layout pass and the label fades on the GPU layer, so a switch never
 * recomposes the screen. Dark over the video feed. Sell is the cookie FAB.
 */
@Composable
private fun AcrylicNavBar(dark: Boolean, selected: Int, inboxUnread: Int, onTab: (Int) -> Unit, onSell: () -> Unit) {
    val pill = RoundedCornerShape(percent = 50)
    val fabShape = MaterialShapes.Cookie9Sided.toShape()
    // Solid dark bar on every screen (feed video and light pages alike): white ink, hairline edge.
    val ink = Color.White
    val view = LocalView.current
    Row(
        Modifier
            .navigationBarsPadding()
            .padding(bottom = 4.dp)
            // The bar floats over pages: taps on its padding and the gaps between items must stop
            // here, or they reach the listing scrolled underneath (tile opened by a missed tab tap).
            .pointerInput(Unit) { detectTapGestures { } },
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Row(
            Modifier
                // Own layer, no shadow: the row's width animates on a tab switch and a shadow
                // outline would be rebuilt every frame (that was the stutter).
                .graphicsLayer { shape = pill; clip = true }
                .background(NavBarColor)
                .border(1.dp, Color.White.copy(alpha = 0.08f), pill)
                .padding(6.dp),
            horizontalArrangement = Arrangement.spacedBy(2.dp),
        ) {
            TABS.forEachIndexed { index, tab ->
                NavItem(tab, index == selected, ink, badge = if (tab.route == InboxRoute) inboxUnread else 0) {
                    if (index != selected) view.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK)
                    onTab(index)
                }
            }
        }
        val fabPress = remember { MutableInteractionSource() }
        Box(
            Modifier
                .size(60.dp)
                .pressScale(fabPress, pressed = 0.88f)
                // Shadow on a circle, not the cookie: Skia tessellates concave shadows on the CPU.
                .shadow(14.dp, CircleShape)
                .clip(fabShape)
                .background(Pikzu.colors.marigold)
                .clickable(fabPress, ripple(), onClickLabel = "Sell an item", onClick = onSell),
            contentAlignment = Alignment.Center,
        ) { Icon(Icons.Rounded.Add, contentDescription = "Sell an item", tint = Pikzu.colors.onMarigold, modifier = Modifier.size(30.dp)) }
    }
}

@Composable
private fun NavItem(tab: Tab, selected: Boolean, ink: Color, badge: Int, onClick: () -> Unit) {
    // Expressive: a little overshoot on grow, settles fast (~250 ms), interruptible mid-flight.
    val grow = animateFloatAsState(if (selected) 1f else 0f, spring(dampingRatio = 0.68f, stiffness = 650f), label = "navGrow")
    val content by animateColorAsState(if (selected) Pikzu.colors.onMarigold else ink.copy(alpha = 0.76f), tween(160), label = "navInk")
    val marigold = Pikzu.colors.marigold
    val press = remember { MutableInteractionSource() }
    val density = LocalDensity.current
    val collapsed = with(density) { NavCollapsed.roundToPx() }
    Row(
        Modifier
            .pressScale(press, pressed = 0.9f)
            // Clip, pill, tap target and semantics all wrap the animated width (they come first).
            .clip(RoundedCornerShape(percent = 50))
            .drawBehind { drawRoundRect(marigold.copy(alpha = grow.value.coerceIn(0f, 1f)), cornerRadius = CornerRadius(size.height / 2)) }
            .selectable(selected = selected, interactionSource = press, indication = ripple(), role = Role.Tab, onClick = onClick)
            .semantics { contentDescription = if (badge > 0) "${tab.label}, $badge unread" else tab.label }
            .layout { measurable, constraints ->
                // Measure at natural width, then show a slice of it: 52 dp → full width as it grows.
                val placeable = measurable.measure(constraints.copy(minWidth = 0, maxWidth = Constraints.Infinity))
                val g = grow.value.coerceIn(0f, 1.15f)
                val width = (collapsed + (placeable.width - collapsed) * g).toInt().coerceAtLeast(collapsed)
                layout(width, placeable.height) { placeable.placeRelative(0, 0) }
            }
            .height(52.dp)
            .padding(horizontal = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        BadgedBox(badge = { if (badge > 0) Badge { Text(if (badge > 99) "99+" else badge.toString()) } }) {
            Icon(tab.icon, contentDescription = null, tint = content, modifier = Modifier.size(24.dp))
        }
        Text(
            tab.label,
            color = content,
            style = MaterialTheme.typography.labelLarge,
            maxLines = 1,
            softWrap = false,
            // The tab itself carries its name; the (often hidden) label stays out of accessibility.
            modifier = Modifier.padding(start = 8.dp).clearAndSetSemantics { }.graphicsLayer {
                val g = grow.value.coerceIn(0f, 1f)
                alpha = g
                translationX = (1f - g) * -12.dp.toPx()
            },
        )
    }
}

private fun NavHostController.navigateToOrder(orderId: String) =
    navigate(OrderRoute(orderId)) { popUpTo(FeedRoute) }
