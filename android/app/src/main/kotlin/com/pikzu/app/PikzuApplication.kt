package com.pikzu.app

import com.pikzu.feature.sell.EditListingViewModel
import com.pikzu.feature.discover.NearbyMapViewModel
import coil3.request.crossfade
import coil3.SingletonImageLoader
import coil3.ImageLoader
import android.app.Application
import android.app.NotificationChannel
import android.app.NotificationManager
import com.pikzu.core.network.PikzuApi
import com.pikzu.core.network.Session
import com.pikzu.feature.chat.ChatLive
import com.pikzu.feature.chat.InboxViewModel
import com.pikzu.feature.chat.ThreadViewModel
import com.pikzu.feature.checkout.CheckoutViewModel
import com.pikzu.feature.discover.ExploreViewModel
import com.pikzu.feature.discover.ListingViewModel
import com.pikzu.feature.discover.SavedViewModel
import com.pikzu.feature.discover.SearchViewModel
import com.pikzu.feature.discover.ShopViewModel
import com.pikzu.feature.feed.FeedViewModel
import com.pikzu.feature.orders.OrderViewModel
import com.pikzu.feature.orders.OrdersViewModel
import com.pikzu.feature.sell.SellViewModel
import org.koin.android.ext.koin.androidContext
import org.koin.core.context.startKoin
import org.koin.core.module.dsl.viewModel
import org.koin.core.module.dsl.viewModelOf
import org.koin.dsl.module

val appModule = module {
    single { Session(androidContext()) }
    single { PikzuApi(get()) }
    single { ChatLive(get()) }
    viewModelOf(::FeedViewModel)
    viewModelOf(::SellViewModel)
    viewModelOf(::OrdersViewModel)
    viewModelOf(::InboxViewModel)
    viewModelOf(::AccountViewModel)
    viewModelOf(::SellerHubViewModel)
    viewModelOf(::PromotionsViewModel)
    viewModelOf(::VerificationViewModel)
    viewModelOf(::HelpDeskViewModel)
    viewModelOf(::NotificationsViewModel)
    viewModelOf(::ExploreViewModel)
    viewModelOf(::SavedViewModel)
    viewModelOf(::NearbyMapViewModel)
    viewModel { (category: String?, query: String?) -> SearchViewModel(get(), get(), category, query) }
    viewModel { (listingId: String) -> ListingViewModel(listingId, get()) }
    viewModel { (handle: String) -> ShopViewModel(handle, get()) }
    viewModel { (listingId: String) -> EditListingViewModel(listingId, get()) }
    viewModel { (listingId: String) -> CheckoutViewModel(listingId, get()) }
    viewModel { (orderId: String) -> OrderViewModel(orderId, get(), get()) }
    viewModel { (conversationId: String) -> ThreadViewModel(conversationId, get(), get()) }
}

class PikzuApplication : Application() {
    override fun onCreate() {
        super.onCreate()
        // Crashes and ANRs to Sentry when a DSN is configured; no screenshots or PII.
        if (BuildConfig.SENTRY_DSN.isNotEmpty()) {
            io.sentry.android.core.SentryAndroid.init(this) { o ->
                o.dsn = BuildConfig.SENTRY_DSN
                o.environment = if (BuildConfig.DEBUG) "development" else "production"
                o.release = "com.pikzu.app@${BuildConfig.VERSION_NAME}+${BuildConfig.VERSION_CODE}"
                o.isSendDefaultPii = false
                o.isAttachScreenshot = false
                o.isAttachViewHierarchy = false
            }
        }
        // Every poster and avatar fades in (200 ms) instead of popping; one place for the whole app.
        SingletonImageLoader.setSafe { ImageLoader.Builder(it).crossfade(200).build() }
        startKoin {
            androidContext(this@PikzuApplication)
            modules(appModule)
        }
        getSystemService(NotificationManager::class.java).createNotificationChannel(
            NotificationChannel(PushService.CHANNEL, getString(R.string.notification_channel_orders), NotificationManager.IMPORTANCE_HIGH),
        )
        PushService.registerCurrentToken(this)
    }
}
