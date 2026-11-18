import java.util.Properties

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.compose)
    alias(libs.plugins.kotlin.serialization)
    alias(libs.plugins.androidx.baselineprofile)
}

// Firebase (FCM) config is per-environment and kept out of git; builds without it simply skip push.
if (file("google-services.json").exists()) apply(plugin = libs.plugins.google.services.get().pluginId)

// Per-machine values live in gitignored local.properties (or -P flags in CI).
val local = Properties().apply { rootProject.file("local.properties").takeIf { it.exists() }?.inputStream()?.use(::load) }
fun setting(name: String): String = (providers.gradleProperty(name).orNull ?: local.getProperty(name) ?: "").trim()

android {
    namespace = "com.pikzu.app"
    compileSdk = 37

    defaultConfig {
        applicationId = "com.pikzu.app"
        minSdk = 26
        targetSdk = 37
        versionCode = 1
        versionName = "0.1.0"
        // The *web* OAuth client: Google issues ID tokens for it, and the API verifies that audience.
        val googleClientId = setting("pikzu.googleWebClientId")
        require(googleClientId.isEmpty() || Regex("[0-9]+-[a-z0-9]+\\.apps\\.googleusercontent\\.com").matches(googleClientId)) {
            "pikzu.googleWebClientId is not a Google OAuth client id"
        }
        buildConfigField("String", "GOOGLE_WEB_CLIENT_ID", "\"$googleClientId\"")
        // Crash reporting is off unless a Sentry DSN is configured (local.properties or CI).
        val sentryDsn = setting("pikzu.sentryDsn")
        require(sentryDsn.isEmpty() || Regex("https://[A-Za-z0-9]+@[A-Za-z0-9.-]+/[0-9]+").matches(sentryDsn)) { "pikzu.sentryDsn is not a Sentry DSN" }
        buildConfigField("String", "SENTRY_DSN", "\"$sentryDsn\"")
        // Cleartext to localhost is only for a local http API (adb reverse); an https API gets
        // the strict config with no cleartext exceptions.
        val apiUrl = (local.getProperty("pikzu.apiUrl") ?: providers.gradleProperty("pikzu.apiUrl").get()).trim()
        manifestPlaceholders["networkSecurityConfig"] =
            if (apiUrl.startsWith("https://")) "@xml/network_security_config_strict" else "@xml/network_security_config"
    }

    // Release signing from the environment (CI secrets). Without a keystore the release build is unsigned.
    val keystore = providers.environmentVariable("PIKZU_KEYSTORE").orNull
    signingConfigs {
        if (keystore != null) {
            create("release") {
                storeFile = file(keystore)
                storePassword = providers.environmentVariable("PIKZU_KEYSTORE_PASSWORD").get()
                keyAlias = providers.environmentVariable("PIKZU_KEY_ALIAS").get()
                keyPassword = providers.environmentVariable("PIKZU_KEY_PASSWORD").get()
            }
        }
    }

    buildTypes {
        release {
            // No store key (local device testing): sign with the debug key so the optimized, R8'd
            // build can be installed and profiled. Play rejects debug-signed uploads, so this can't ship.
            signingConfig = signingConfigs.getByName(if (keystore != null) "release" else "debug")
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }

    lint {
        abortOnError = true
        checkReleaseBuilds = true
        // Version freshness is tracked separately, not by failing builds.
        disable += setOf("GradleDependency", "NewerVersionAvailable", "AndroidGradlePluginVersion", "OldTargetApi")
        // Outdated check: FCM 25.1+ registers by installation id via onRegistered, not onNewToken.
        disable += "MissingFirebaseInstanceTokenRefresh"
    }
}

dependencies {
    baselineProfile(project(":baselineprofile"))
    implementation(libs.sentry.android.core)
    // Installs the Compose/library baseline profiles on sideloaded builds: AOT-compiled hot paths.
    implementation(libs.profileinstaller)
    implementation(project(":core:designsystem"))
    implementation(project(":core:network"))
    implementation(project(":core:media"))
    implementation(project(":feature:feed"))
    implementation(project(":feature:discover"))
    implementation(project(":feature:sell"))
    implementation(project(":feature:checkout"))
    implementation(project(":feature:orders"))
    implementation(project(":feature:chat"))

    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.activity.compose)
    implementation(libs.androidx.lifecycle.viewmodel.compose)
    implementation(libs.androidx.lifecycle.runtime.compose)
    implementation(libs.androidx.navigation.compose)
    implementation(libs.koin.android)
    implementation(libs.koin.androidx.compose)
    implementation(libs.coil.compose)
    implementation(libs.coil.network)
    implementation(libs.androidx.credentials)
    implementation(libs.androidx.credentials.play.services)
    implementation(libs.googleid)
    implementation(platform(libs.firebase.bom))
    implementation(libs.firebase.messaging)
    implementation(libs.play.app.update)
    implementation(libs.androidx.core.splashscreen)

    debugImplementation(libs.androidx.compose.ui.test.manifest)
}
