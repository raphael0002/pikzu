package com.pikzu.app

import android.widget.Toast
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AddAPhoto
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.HourglassTop
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.Verified
import androidx.compose.material.icons.rounded.WarningAmber
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.pikzu.core.designsystem.BackButton
import com.pikzu.core.designsystem.CropSpec
import com.pikzu.core.designsystem.ErrorText
import com.pikzu.core.designsystem.MutedText
import com.pikzu.core.designsystem.PageHeader
import com.pikzu.core.designsystem.Pikzu
import com.pikzu.core.designsystem.PikzuButton
import com.pikzu.core.designsystem.PikzuCard
import com.pikzu.core.designsystem.ScreenColumn
import com.pikzu.core.designsystem.expressiveClickable
import com.pikzu.core.designsystem.rememberPhotoPicker
import com.pikzu.core.network.KycStatusResponse
import com.pikzu.core.network.PikzuApi
import com.pikzu.core.network.apiCall
import com.pikzu.core.network.userMessage
import com.pikzu.feature.sell.DropdownField
import kotlinx.coroutines.launch
import org.koin.compose.viewmodel.koinViewModel

/** ID types the API accepts, with the labels sellers know. */
val ID_TYPES = listOf(
    "citizenship" to "Citizenship certificate",
    "national_id" to "National ID card",
    "passport" to "Passport",
    "driving_license" to "Driving licence",
)

class VerificationViewModel(private val api: PikzuApi) : ViewModel() {
    var status by mutableStateOf<KycStatusResponse?>(null)
        private set
    var busy by mutableStateOf(false)
        private set
    var error by mutableStateOf<String?>(null)
        private set

    fun load() = viewModelScope.launch {
        apiCall { api.kycStatus() }.onSuccess { status = it }.onFailure { error = it.userMessage() }
    }

    /** Uploads the photos privately, then submits; the status becomes "pending". */
    fun submit(name: String, idType: String, idNumber: String, photos: List<ByteArray>) = viewModelScope.launch {
        busy = true
        error = null
        apiCall {
            val keys = photos.map { api.uploadKycDocument(it) }
            api.submitKyc(name.trim(), idType, idNumber.trim(), keys)
        }.onSuccess { load() }.onFailure { error = it.userMessage() }
        busy = false
    }
}

/**
 * Seller verification (KYC): what it means, what it unlocks, and the short form to get it.
 * ID photos go straight to private storage, only staff can open them, and they're encrypted.
 */
@Composable
fun VerificationScreen(onBack: () -> Unit, viewModel: VerificationViewModel = koinViewModel()) {
    LaunchedEffect(Unit) { viewModel.load() }
    val status = viewModel.status?.status ?: "none"
    ScreenColumn(Modifier.statusBarsPadding()) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            BackButton(onBack)
            PageHeader("Verification", subtitle = "Show buyers a real, checked seller")
        }
        StatusCard(status, viewModel.status?.note)
        PikzuCard {
            Text("What you get", style = MaterialTheme.typography.titleMedium)
            Benefit(Icons.Rounded.Verified, "A verified badge", "On your shop and every item. Buyers trust it.")
            Benefit(Icons.Rounded.CheckCircle, "Sell phones and items over Rs 15,000", "These need a verified seller.")
            Benefit(Icons.Rounded.Lock, "Faster, safer payouts", "Verified shops get payouts with fewer checks.")
        }
        if (status == "none" || status == "rejected") {
            KycForm(viewModel)
        }
        ErrorText(viewModel.error)
    }
}

@Composable
private fun StatusCard(status: String, note: String?) {
    val (icon, title, body) = when (status) {
        "verified" -> Triple(Icons.Rounded.Verified, "You're verified", "Your shop shows the verified badge.")
        "pending" -> Triple(Icons.Rounded.HourglassTop, "In review", "We check documents within 2 working days and tell you here.")
        "rejected" -> Triple(Icons.Rounded.WarningAmber, "Not approved", note ?: "Please send clearer photos of your ID.")
        else -> Triple(Icons.Rounded.Lock, "Not verified yet", "Takes 2 minutes: your legal name, ID number and a photo of your ID.")
    }
    val tint = when (status) {
        "verified" -> Pikzu.colors.protectedMoney
        "rejected" -> MaterialTheme.colorScheme.error
        else -> MaterialTheme.colorScheme.primary
    }
    PikzuCard {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
            Box(Modifier.size(48.dp).clip(CircleShape).background(tint.copy(alpha = 0.16f)), contentAlignment = Alignment.Center) {
                Icon(icon, null, Modifier.size(26.dp), tint = tint)
            }
            Column(Modifier.weight(1f)) {
                Text(title, style = MaterialTheme.typography.titleMedium)
                MutedText(body)
            }
        }
    }
}

@Composable
private fun Benefit(icon: ImageVector, title: String, body: String) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        Icon(icon, null, Modifier.size(22.dp), tint = MaterialTheme.colorScheme.primary)
        Column(Modifier.weight(1f)) {
            Text(title, style = MaterialTheme.typography.titleSmall)
            MutedText(body)
        }
    }
}

@Composable
private fun KycForm(viewModel: VerificationViewModel) {
    val context = LocalContext.current
    var name by remember { mutableStateOf("") }
    var idType by remember { mutableStateOf("citizenship") }
    var idNumber by remember { mutableStateOf("") }
    var photos by remember { mutableStateOf(listOf<ByteArray>()) }
    val pick = rememberPhotoPicker(
        CropSpec.Whole,
        maxItems = 2,
        onPhoto = { bytes -> if (photos.size < 4) photos = photos + bytes },
        onError = { Toast.makeText(context, it, Toast.LENGTH_LONG).show() },
    )
    val ready = name.trim().length >= 3 && idNumber.trim().length >= 4 && photos.isNotEmpty()
    PikzuCard {
        Text("Verify your identity", style = MaterialTheme.typography.titleMedium)
        MutedText("Use the name and number exactly as they appear on your ID.")
        OutlinedTextField(name, { name = it.take(100) }, Modifier.fillMaxWidth(), label = { Text("Legal name") }, singleLine = true)
        DropdownField("ID type", ID_TYPES.first { it.first == idType }.second, ID_TYPES) { idType = it }
        OutlinedTextField(idNumber, { idNumber = it.take(30) }, Modifier.fillMaxWidth(), label = { Text("ID number") }, singleLine = true)
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            repeat(2) { i ->
                Box(
                    Modifier.weight(1f).aspectRatio(1.5f).clip(MaterialTheme.shapes.medium)
                        .background(MaterialTheme.colorScheme.surfaceContainerHigh).expressiveClickable { pick() },
                    contentAlignment = Alignment.Center,
                ) {
                    if (i < photos.size) {
                        Icon(Icons.Rounded.CheckCircle, "Photo added", Modifier.size(32.dp), tint = Pikzu.colors.protectedMoney)
                    } else {
                        Column(horizontalAlignment = Alignment.CenterHorizontally) {
                            Icon(Icons.Rounded.AddAPhoto, null, Modifier.size(28.dp))
                            MutedText(if (i == 0) "Front" else "Back")
                        }
                    }
                }
            }
        }
        MutedText("Only Pikzu staff can see your documents. They're stored encrypted and never shown to buyers.")
        PikzuButton(
            "Submit for review",
            { viewModel.submit(name, idType, idNumber, photos) },
            enabled = ready && !viewModel.busy,
            loading = viewModel.busy,
        )
    }
}
