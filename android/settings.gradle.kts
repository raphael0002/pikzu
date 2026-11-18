pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}

dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}

rootProject.name = "Pikzu"

include(
    ":app",
    ":core:designsystem",
    ":core:network",
    ":core:media",
    ":core:maps",
    ":feature:feed",
    ":feature:discover",
    ":feature:sell",
    ":feature:checkout",
    ":feature:orders",
    ":feature:chat",
    ":baselineprofile",
)
