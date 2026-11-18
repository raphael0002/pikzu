package com.pikzu.core.designsystem

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

// Skeletons that mirror each screen's real layout, so content lands where the eye already is.

/** A shimmering block. */
@Composable
fun Bone(modifier: Modifier = Modifier, radius: Dp = 12.dp) {
    Box(modifier.clip(RoundedCornerShape(radius)).shimmer())
}

/** A shimmering text line. */
@Composable
fun BoneLine(widthFraction: Float, modifier: Modifier = Modifier, height: Dp = 14.dp) {
    Box(modifier.fillMaxWidth(widthFraction).height(height).clip(CircleShape).shimmer())
}

/** Feed: full-screen clip, rail on the right, caption and price card at the bottom. */
@Composable
fun FeedSkeleton() {
    Box(Modifier.fillMaxSize().background(Color(0xFF111111))) {
        Column(
            Modifier.align(Alignment.CenterEnd).padding(end = 12.dp),
            verticalArrangement = Arrangement.spacedBy(22.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            repeat(4) { Bone(Modifier.size(40.dp), radius = 20.dp) }
        }
        Column(
            Modifier.align(Alignment.BottomStart).fillMaxWidth().navigationBarsPadding().padding(start = 16.dp, end = 72.dp, bottom = 96.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            BoneLine(0.4f)
            BoneLine(0.85f, height = 16.dp)
            BoneLine(0.5f)
            Bone(Modifier.fillMaxWidth().height(56.dp), radius = 20.dp)
        }
    }
}

/** Item page: hero, title, seller row, price card, spec tiles. */
@Composable
fun ListingPageSkeleton() {
    Column(Modifier.fillMaxSize()) {
        Bone(Modifier.fillMaxWidth().aspectRatio(4f / 5f), radius = 0.dp)
        Column(Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
            BoneLine(0.8f, height = 22.dp)
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Bone(Modifier.size(44.dp), radius = 22.dp)
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    BoneLine(0.5f)
                    BoneLine(0.3f, height = 12.dp)
                }
            }
            Bone(Modifier.fillMaxWidth().height(120.dp), radius = 24.dp)
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                repeat(3) { Bone(Modifier.weight(1f).height(64.dp), radius = 18.dp) }
            }
        }
    }
}

/** Shop / profile header: cover, avatar, name, stats, button; then a grid of tiles. */
@Composable
fun ShopSkeleton() {
    Column(Modifier.fillMaxSize().statusBarsPadding().padding(horizontal = 20.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
        Spacer(Modifier.height(56.dp))
        Bone(Modifier.size(88.dp).align(Alignment.CenterHorizontally), radius = 44.dp)
        BoneLine(0.5f, Modifier.align(Alignment.CenterHorizontally), height = 20.dp)
        BoneLine(0.35f, Modifier.align(Alignment.CenterHorizontally))
        Row(Modifier.align(Alignment.CenterHorizontally), horizontalArrangement = Arrangement.spacedBy(28.dp)) {
            repeat(3) { Bone(Modifier.size(width = 48.dp, height = 36.dp)) }
        }
        Bone(Modifier.width(140.dp).height(44.dp).align(Alignment.CenterHorizontally), radius = 22.dp)
        Row(horizontalArrangement = Arrangement.spacedBy(14.dp)) {
            repeat(2) { ListingTileSkeleton(Modifier.weight(1f)) }
        }
    }
}

/** Account / Seller hub: header row, a big card, a row of stat cards, menu rows. */
@Composable
fun DashboardSkeleton() {
    Column(Modifier.fillMaxSize().statusBarsPadding().padding(20.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
            Bone(Modifier.size(64.dp), radius = 32.dp)
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                BoneLine(0.6f, height = 20.dp)
                BoneLine(0.4f)
            }
        }
        Bone(Modifier.fillMaxWidth().height(120.dp), radius = 28.dp)
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            repeat(3) { Bone(Modifier.weight(1f).height(84.dp), radius = 24.dp) }
        }
        repeat(3) { Bone(Modifier.fillMaxWidth().height(64.dp), radius = 20.dp) }
    }
}

/** Inbox / orders / thread: rows with an avatar or thumbnail and two lines. */
@Composable
fun ListRowsSkeleton(rows: Int = 6, modifier: Modifier = Modifier, thumb: Dp = 52.dp) {
    Column(modifier.fillMaxWidth().padding(vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
        repeat(rows) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                Bone(Modifier.size(thumb), radius = thumb / 2)
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    BoneLine(0.55f)
                    BoneLine(0.8f, height = 12.dp)
                }
            }
        }
    }
}

/** Chat thread: alternating bubbles. */
@Composable
fun ThreadSkeleton() {
    Column(Modifier.fillMaxSize().padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp, Alignment.Bottom)) {
        listOf(0.55f to false, 0.7f to true, 0.4f to false, 0.6f to true, 0.5f to false).forEach { (w, mine) ->
            Box(Modifier.fillMaxWidth(), contentAlignment = if (mine) Alignment.CenterEnd else Alignment.CenterStart) {
                Bone(Modifier.fillMaxWidth(w).height(44.dp), radius = 20.dp)
            }
        }
    }
}

/** Forms (checkout, sell, edit): a title and stacked cards with fields. */
@Composable
fun FormSkeleton() {
    Column(Modifier.fillMaxSize().statusBarsPadding().padding(20.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
        Spacer(Modifier.height(48.dp))
        BoneLine(0.5f, height = 26.dp)
        repeat(3) {
            Column(
                Modifier.fillMaxWidth().clip(RoundedCornerShape(24.dp)).background(androidx.compose.material3.MaterialTheme.colorScheme.surfaceContainerLow).padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                BoneLine(0.35f)
                Bone(Modifier.fillMaxWidth().height(52.dp), radius = 14.dp)
                Bone(Modifier.fillMaxWidth().height(52.dp), radius = 14.dp)
            }
        }
    }
}
