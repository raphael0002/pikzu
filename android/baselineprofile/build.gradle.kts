// Generates the app's Baseline Profile on a connected phone:
//   ./gradlew :app:generateReleaseBaselineProfile
// The profile lands in app/src/release/generated/baselineProfiles and ships in the APK, so
// startup, the feed and Explore run precompiled from the first launch (less jank).
plugins {
    alias(libs.plugins.android.test)
    alias(libs.plugins.androidx.baselineprofile)
}

android {
    namespace = "com.pikzu.baselineprofile"
    compileSdk = 37
    defaultConfig {
        minSdk = 28
        targetSdk = 37
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }
    targetProjectPath = ":app"
}

baselineProfile {
    useConnectedDevices = true
}

dependencies {
    implementation(libs.androidx.test.junit)
    implementation(libs.uiautomator)
    implementation(libs.benchmark.macro.junit4)
}
