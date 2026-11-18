package com.pikzu.baselineprofile

import androidx.benchmark.macro.junit4.BaselineProfileRule
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.uiautomator.By
import androidx.test.uiautomator.Until
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

/**
 * The journeys every user takes first: cold start, skipping onboarding, scrolling the feed,
 * then Explore. Their code is compiled ahead of time from the first launch.
 */
@RunWith(AndroidJUnit4::class)
class BaselineProfileGenerator {
    @get:Rule
    val rule = BaselineProfileRule()

    @Test
    fun startupFeedAndExplore() = rule.collect(packageName = "com.pikzu.app", includeInStartupProfile = true) {
        pressHome()
        startActivityAndWait()
        val d = device
        // First run: skip interests and the tour if they show.
        d.wait(Until.findObject(By.text("Skip")), 4_000)?.click()
        d.wait(Until.findObject(By.text("Skip tour")), 6_000)?.click()
        d.waitForIdle()
        val w = d.displayWidth
        val h = d.displayHeight
        repeat(4) {
            d.swipe(w / 2, h * 3 / 4, w / 2, h / 4, 12)
            d.waitForIdle()
        }
        d.findObject(By.desc("Explore"))?.click()
        d.waitForIdle()
        repeat(3) {
            d.swipe(w / 2, h * 3 / 4, w / 2, h / 4, 20)
            d.waitForIdle()
        }
    }
}
