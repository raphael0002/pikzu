import java.util.Properties

plugins {
    alias(libs.plugins.android.library)
    alias(libs.plugins.kotlin.serialization)
}

android {
    buildFeatures {
        compose = false
        buildConfig = true
    }
    defaultConfig {
        // Per-machine override in gitignored local.properties (a USB phone uses http://localhost:4000
        // with `adb reverse tcp:4000 tcp:4000`); otherwise gradle.properties' emulator default.
        val local = Properties().apply { rootProject.file("local.properties").takeIf { it.exists() }?.inputStream()?.use(::load) }
        val apiUrl = (local.getProperty("pikzu.apiUrl") ?: providers.gradleProperty("pikzu.apiUrl").get()).trim().trimEnd('/')
        // Spliced into generated Java: accept only a plain http(s) origin.
        require(Regex("https?://[A-Za-z0-9.-]+(:[0-9]+)?").matches(apiUrl)) { "pikzu.apiUrl must be an http(s) origin" }
        buildConfigField("String", "API_URL", "\"$apiUrl\"")
        // Public web origin for share links (/@shop/slug); must be reachable from other phones.
        val webUrl = (local.getProperty("pikzu.webUrl") ?: providers.gradleProperty("pikzu.webUrl").get()).trim().trimEnd('/')
        require(Regex("https?://[A-Za-z0-9.-]+(:[0-9]+)?").matches(webUrl)) { "pikzu.webUrl must be an http(s) origin" }
        buildConfigField("String", "WEB_URL", "\"$webUrl\"")
    }
}

dependencies {
    api(libs.kotlinx.serialization.json)
    api(libs.kotlinx.coroutines.android)
    implementation(libs.ktor.client.okhttp)
    implementation(libs.ktor.client.content.negotiation)
    implementation(libs.ktor.serialization.json)
    api(libs.androidx.datastore.preferences)
}
