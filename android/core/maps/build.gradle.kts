plugins {
    alias(libs.plugins.android.library)
    alias(libs.plugins.kotlin.compose)
}

dependencies {
    api(project(":core:designsystem"))
    api(libs.maplibre)
    implementation(libs.androidx.lifecycle.runtime.compose)
}
