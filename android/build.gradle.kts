import com.android.build.api.dsl.LibraryExtension
import org.jetbrains.kotlin.gradle.dsl.KotlinAndroidProjectExtension

plugins {
    alias(libs.plugins.android.application) apply false
    alias(libs.plugins.android.library) apply false
    alias(libs.plugins.kotlin.compose) apply false
    alias(libs.plugins.kotlin.serialization) apply false
    alias(libs.plugins.google.services) apply false
    alias(libs.plugins.android.test) apply false
    alias(libs.plugins.androidx.baselineprofile) apply false
}

// Shared Android settings for every library module; :app sets its own.
subprojects {
    plugins.withId("com.android.library") {
        extensions.configure<LibraryExtension> {
            namespace = "com.pikzu." + path.removePrefix(":").replace(':', '.')
            compileSdk = 37
            defaultConfig {
                minSdk = 26
                testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
            }
            compileOptions {
                sourceCompatibility = JavaVersion.VERSION_17
                targetCompatibility = JavaVersion.VERSION_17
            }
            buildFeatures { compose = true }
            lint { abortOnError = true }
        }
    }

    // Material 3 Expressive components are still annotated experimental in 1.5; opt in once, everywhere.
    plugins.withId("org.jetbrains.kotlin.plugin.compose") {
        extensions.findByType(KotlinAndroidProjectExtension::class.java)?.compilerOptions {
            optIn.addAll(
                "androidx.compose.material3.ExperimentalMaterial3ExpressiveApi",
                "androidx.compose.material3.ExperimentalMaterial3Api",
                "androidx.compose.animation.ExperimentalSharedTransitionApi",
            )
        }
    }
}
