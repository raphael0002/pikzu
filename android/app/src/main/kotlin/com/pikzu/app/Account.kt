package com.pikzu.app

import com.pikzu.core.designsystem.ResendCode
import com.pikzu.core.designsystem.OtpCodeField
import com.pikzu.core.designsystem.PasswordField
import com.pikzu.core.designsystem.PikzuSymbol
import com.pikzu.core.designsystem.PikzuWordmark
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.imePadding
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Badge
import androidx.compose.material3.BadgedBox
import androidx.compose.material3.FilledTonalIconButton
import com.pikzu.core.designsystem.DashboardSkeleton
import androidx.compose.material.icons.rounded.Share
import com.pikzu.core.designsystem.ShareContent
import com.pikzu.core.designsystem.ShareSheet
import androidx.compose.foundation.layout.width
import androidx.compose.material.icons.rounded.Edit
import androidx.compose.material3.AlertDialog
import com.pikzu.feature.checkout.openCustomTab
import androidx.compose.material.icons.rounded.SupportAgent
import androidx.compose.material.icons.rounded.PrivacyTip
import androidx.compose.material.icons.rounded.Gavel
import androidx.compose.material.icons.automirrored.rounded.HelpOutline
import com.pikzu.core.designsystem.BackButton
import android.widget.Toast
import com.pikzu.core.designsystem.rememberPhotoPicker
import com.pikzu.core.designsystem.CropSpec
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.material3.LoadingIndicator
import androidx.compose.material.icons.rounded.PhotoCamera
import kotlinx.coroutines.withContext
import kotlinx.coroutines.Dispatchers
import android.net.Uri
import com.pikzu.core.network.cldSized
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.compose.rememberLauncherForActivityResult
import com.pikzu.core.designsystem.rememberConfirmer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.IntrinsicSize
import com.pikzu.feature.feed.FeedPrefs
import androidx.compose.material.icons.rounded.DataSaverOn
import androidx.compose.ui.semantics.Role
import androidx.compose.foundation.selection.toggleable
import androidx.compose.material3.Switch
import android.app.Application
import android.content.Context
import androidx.compose.animation.AnimatedContent
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.Chat
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowRight
import androidx.compose.material.icons.automirrored.rounded.Logout
import androidx.compose.material.icons.automirrored.rounded.ReceiptLong
import androidx.compose.material.icons.rounded.AccountCircle
import androidx.compose.material.icons.rounded.Favorite
import androidx.compose.material.icons.rounded.LocalShipping
import androidx.compose.material.icons.rounded.Notifications
import androidx.compose.material.icons.rounded.NotificationsNone
import androidx.compose.material.icons.rounded.Payments
import androidx.compose.material.icons.rounded.Shield
import androidx.compose.material.icons.rounded.Storefront
import androidx.compose.material.icons.rounded.Verified
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.GetCredentialException
import androidx.credentials.exceptions.NoCredentialException
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import com.pikzu.core.designsystem.Avatar
import com.pikzu.core.designsystem.EmptyState
import com.pikzu.core.designsystem.ErrorText
import com.pikzu.core.designsystem.FloatingNavClearance
import com.pikzu.core.designsystem.IconTile
import com.pikzu.core.designsystem.Loading
import com.pikzu.core.designsystem.MutedText
import com.pikzu.core.designsystem.PageHeader
import com.pikzu.core.designsystem.Pikzu
import com.pikzu.core.designsystem.PikzuButton
import com.pikzu.core.designsystem.PikzuButtonStyle
import com.pikzu.core.designsystem.PikzuCard
import com.pikzu.core.designsystem.ScreenColumn
import com.pikzu.core.designsystem.StatCard
import com.pikzu.core.designsystem.expressiveClickable
import com.pikzu.core.designsystem.prismGlow
import com.pikzu.core.designsystem.relativeTime
import com.pikzu.core.network.ApiException
import com.pikzu.core.network.AppNotification
import com.pikzu.core.network.Me
import com.pikzu.core.network.PikzuApi
import com.pikzu.core.network.apiCall
import com.pikzu.core.network.needsSignIn
import com.pikzu.core.network.userMessage
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.launch
import org.koin.compose.viewmodel.koinViewModel

class AccountViewModel(private val app: Application, private val api: PikzuApi) : AndroidViewModel(app) {
    var me by mutableStateOf<Me?>(null)
        private set
    var uploadingPhoto by mutableStateOf(false)
        private set

    /** Profile photo (already cropped to a square JPEG): upload to Cloudinary, save, show at once. */
    /** Edit profile: new display name (2-60 characters). */
    fun rename(name: String, onDone: () -> Unit) = act {
        api.setName(name.trim())
        me = me?.copy(name = name.trim())
        onDone()
    }

    fun setPhoto(bytes: ByteArray) {
        uploadingPhoto = true
        viewModelScope.launch {
            apiCall {
                val url = api.uploadPhoto(bytes, "avatar")
                api.setProfilePhoto(url)
                me = me?.copy(image = url)
            }
            uploadingPhoto = false
        }
    }
    var loading by mutableStateOf(true)
        private set
    var busy by mutableStateOf(false)
        private set
    var error by mutableStateOf<String?>(null)
        private set
    var notice by mutableStateOf<String?>(null)
        private set

    /** Profile dashboard numbers (case study: buyer profile shows purchases and saved items). */
    var openOrders by mutableIntStateOf(0)
        private set
    var savedCount by mutableIntStateOf(0)
        private set
    var unread by mutableIntStateOf(0)
        private set

    fun load() {
        viewModelScope.launch {
            apiCall {
                coroutineScope {
                    me = api.me()
                    val orders = async { runCatching { api.orders(false).count { it.state !in setOf("RELEASED", "REFUNDED", "CANCELLED") } }.getOrDefault(0) }
                    val saved = async { runCatching { api.savedListings().size }.getOrDefault(0) }
                    val notes = async { runCatching { api.notifications().count { it.readAt == null } }.getOrDefault(0) }
                    openOrders = orders.await()
                    savedCount = saved.await()
                    unread = notes.await()
                }
            }.onFailure { me = null }
            loading = false
        }
    }

    /** Email waiting for its 6-digit verification code (sign-up, or sign-in before verifying). */
    var verifying by mutableStateOf<String?>(null)
        private set
    /** Email whose password is being reset with a code. */
    var resetting by mutableStateOf<String?>(null)
        private set

    fun signIn(email: String, password: String, onDone: () -> Unit) = act {
        try {
            api.signInEmail(email.trim(), password)
            signedIn(onDone)
        } catch (e: ApiException) {
            // Not verified yet: the API has just emailed a fresh code.
            if (e.code == "EMAIL_NOT_VERIFIED") {
                verifying = email.trim()
                notice = "Enter the 6-digit code we sent to ${email.trim()}."
            } else {
                throw e
            }
        }
    }

    fun signUp(name: String, email: String, password: String) = act {
        api.signUpEmail(name.trim(), email.trim(), password)
        verifying = email.trim()
        notice = "We sent a 6-digit code to ${email.trim()}."
    }

    fun verifyCode(code: String, onDone: () -> Unit) = act {
        val email = verifying ?: return@act
        api.verifyEmailOtp(email, code)
        verifying = null
        signedIn(onDone)
    }

    fun resendCode() = act {
        verifying?.let { api.sendVerificationOtp(it) }
        notice = "New code sent. It expires in 10 minutes."
    }

    fun startReset(email: String) = act {
        api.requestPasswordResetOtp(email.trim())
        resetting = email.trim()
        notice = "If ${email.trim()} has an account, a 6-digit code is on its way."
    }

    fun resetPassword(code: String, password: String, done: () -> Unit) = act {
        val email = resetting ?: return@act
        api.resetPasswordOtp(email, code, password)
        resetting = null
        notice = "Password changed. Sign in with your new password."
        done()
    }

    fun changePassword(current: String, new: String, done: () -> Unit) = act {
        api.changePassword(current, new)
        notice = "Password changed. Your other devices were signed out."
        done()
    }

    fun signOutOthers() = act {
        val others = api.revokeOtherSessions()
        notice = when (others) {
            0 -> "No other devices were signed in."
            1 -> "Signed out of 1 other device."
            else -> "Signed out of $others other devices."
        }
    }

    fun deleteAccount(password: String, confirm: String, done: () -> Unit) = act {
        api.deleteAccount(password, confirm)
        done()
        me = null
        notice = "Your account will be deleted in 30 days. Sign in any time before then to reactivate it."
    }

    fun reactivate() = act {
        api.reactivateAccount()
        me = api.me()
    }

    fun cancelCodes() {
        verifying = null
        resetting = null
        error = null
        notice = null
    }

    fun signInWithGoogle(idToken: String, onDone: () -> Unit) = act {
        api.signInGoogle(idToken)
        signedIn(onDone)
    }

    fun signOut() = act {
        api.signOut()
        me = null
    }

    fun fail(message: String) {
        error = message
    }

    private suspend fun signedIn(onDone: () -> Unit) {
        me = api.me()
        PushService.registerCurrentToken(app)
        onDone()
    }

    private fun act(block: suspend () -> Unit) {
        busy = true
        error = null
        notice = null
        viewModelScope.launch {
            apiCall { block() }.onFailure {
                error = when ((it as? ApiException)?.code) {
                    "INVALID_OTP" -> "That code isn't right. Check the email and try again."
                    "OTP_EXPIRED" -> "That code has expired. Tap Resend code."
                    "TOO_MANY_ATTEMPTS" -> "Too many wrong codes. Tap Resend code for a new one."
                    else -> it.userMessage()
                }
            }
            busy = false
        }
    }
}

/** Thrown by [googleIdToken] with a message fit to show the user. */
class GoogleSignInException(message: String) : Exception(message)

/** Google sign-in via Credential Manager; returns the ID token, or null when the user backs out. */
suspend fun googleIdToken(context: Context): String? {
    val option = GetSignInWithGoogleOption.Builder(BuildConfig.GOOGLE_WEB_CLIENT_ID).build()
    return try {
        val result = CredentialManager.create(context).getCredential(context, GetCredentialRequest(listOf(option)))
        val credential = result.credential
        if (credential is CustomCredential && credential.type == GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL) {
            GoogleIdTokenCredential.createFrom(credential.data).idToken
        } else {
            null
        }
    } catch (_: GetCredentialCancellationException) {
        null
    } catch (e: NoCredentialException) {
        android.util.Log.w("PikzuGoogle", "No credential", e)
        throw GoogleSignInException("No Google account on this phone. Add one in Settings, or use email.")
    } catch (e: GetCredentialException) {
        // Usually the Android OAuth client (package + SHA-1) is missing in Google Cloud.
        android.util.Log.w("PikzuGoogle", "Google sign-in failed: ${e.type}", e)
        throw GoogleSignInException(GOOGLE_UNAVAILABLE)
    }
}

private const val GOOGLE_UNAVAILABLE = "Google sign-in is unavailable on this device. Use email instead."

@Composable
fun SignInScreen(onDone: () -> Unit, onBack: () -> Unit = onDone, viewModel: AccountViewModel = koinViewModel()) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var creating by remember { mutableStateOf(false) }
    var forgot by remember { mutableStateOf(false) }
    var name by remember { mutableStateOf("") }
    var email by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var code by remember { mutableStateOf("") }
    val verifying = viewModel.verifying
    val resetting = viewModel.resetting
    ScreenColumn(Modifier.statusBarsPadding()) {
        BackButton({
            when {
                verifying != null || resetting != null || forgot -> {
                    viewModel.cancelCodes()
                    forgot = false
                    code = ""
                }
                else -> onBack()
            }
        })
        when {
            verifying != null -> CodeStep(
                title = "Verify your email",
                body = "Enter the 6-digit code we sent to $verifying. It expires in 10 minutes.",
                code = code,
                onCode = { code = it },
                onComplete = { viewModel.verifyCode(it, onDone) },
                onResend = viewModel::resendCode,
                viewModel = viewModel,
                action = "Verify",
            )
            resetting != null -> {
                CodeStep(
                    title = "Choose a new password",
                    body = "Enter the 6-digit code we sent to $resetting, then your new password.",
                    code = code,
                    onCode = { code = it },
                    onComplete = {},
                    onResend = { viewModel.startReset(resetting) },
                    viewModel = viewModel,
                    action = null,
                )
                PasswordField(password, { password = it }, "New password", supporting = "At least 10 characters")
                PikzuButton(
                    "Save new password",
                    {
                        viewModel.resetPassword(code, password) {
                            forgot = false
                            code = ""
                            password = ""
                        }
                    },
                    enabled = code.length == 6 && password.length >= 10 && !viewModel.busy,
                    loading = viewModel.busy,
                )
            }
            forgot -> {
                Text("Reset your password", style = MaterialTheme.typography.headlineSmall)
                MutedText("Enter your account email. We'll send a 6-digit code.")
                OutlinedTextField(
                    email,
                    { email = it },
                    label = { Text("Email") },
                    singleLine = true,
                    shape = MaterialTheme.shapes.medium,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email, imeAction = ImeAction.Done),
                    modifier = Modifier.fillMaxWidth(),
                )
                ErrorText(viewModel.error)
                PikzuButton("Send code", { viewModel.startReset(email) }, enabled = email.contains('@') && !viewModel.busy, loading = viewModel.busy)
            }
            else -> {
                // Brand hero.
                Box(
                    Modifier.fillMaxWidth().clip(MaterialTheme.shapes.extraLarge)
                        .background(MaterialTheme.colorScheme.surfaceContainerLowest).prismGlow(0.7f).padding(24.dp),
                ) {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        PikzuWordmark(height = 44.dp)
                        Text("Shop what you can see.", style = MaterialTheme.typography.titleLarge)
                        MutedText("Every item filmed by its seller. Your money held until it arrives as shown.")
                    }
                }
                AnimatedContent(creating, label = "mode") { isCreating ->
                    Text(if (isCreating) "Create your account" else "Welcome back", style = MaterialTheme.typography.headlineSmall)
                }
                if (BuildConfig.GOOGLE_WEB_CLIENT_ID.isNotEmpty()) {
                    PikzuButton(
                        "Continue with Google",
                        onClick = {
                            scope.launch {
                                runCatching { googleIdToken(context) }
                                    .onSuccess { token -> if (token != null) viewModel.signInWithGoogle(token, onDone) }
                                    .onFailure { viewModel.fail((it as? GoogleSignInException)?.message ?: GOOGLE_UNAVAILABLE) }
                            }
                        },
                        style = PikzuButtonStyle.Outline,
                        icon = Icons.Rounded.AccountCircle,
                        enabled = !viewModel.busy,
                    )
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        HorizontalDivider(Modifier.weight(1f), color = MaterialTheme.colorScheme.outlineVariant)
                        MutedText("  or with email  ")
                        HorizontalDivider(Modifier.weight(1f), color = MaterialTheme.colorScheme.outlineVariant)
                    }
                }
                if (creating) {
                    OutlinedTextField(name, { name = it.take(60) }, label = { Text("Your name") }, singleLine = true, shape = MaterialTheme.shapes.medium, modifier = Modifier.fillMaxWidth())
                }
                OutlinedTextField(
                    email,
                    { email = it },
                    label = { Text("Email") },
                    singleLine = true,
                    shape = MaterialTheme.shapes.medium,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email, imeAction = ImeAction.Next),
                    modifier = Modifier.fillMaxWidth(),
                )
                val minLength = if (creating) 10 else 1
                PasswordField(
                    password,
                    { password = it },
                    label = "Password",
                    supporting = if (creating) "At least 10 characters. A short phrase is easiest." else null,
                    onDone = {
                        if (email.contains('@') && password.length >= minLength) {
                            if (creating) viewModel.signUp(name, email, password) else viewModel.signIn(email, password, onDone)
                        }
                    },
                )
                if (!creating) {
                    TextButton(onClick = {
                        viewModel.cancelCodes()
                        forgot = true
                    }) { Text("Forgot password?") }
                }
                ErrorText(viewModel.error)
                viewModel.notice?.let { Text(it, color = Pikzu.colors.protectedMoney, style = MaterialTheme.typography.bodyMedium) }
                PikzuButton(
                    text = if (creating) "Create account" else "Sign in",
                    loading = viewModel.busy,
                    enabled = email.contains('@') && password.length >= minLength && (!creating || name.isNotBlank()),
                    onClick = { if (creating) viewModel.signUp(name, email, password) else viewModel.signIn(email, password, onDone) },
                )
                TextButton(onClick = { creating = !creating }, modifier = Modifier.fillMaxWidth()) {
                    Text(if (creating) "Have an account? Sign in" else "New to Pikzu? Create an account")
                }
            }
        }
    }
}

/** A code step: heading, explanation, six boxes, errors, resend with cooldown, optional button. */
@Composable
private fun CodeStep(
    title: String,
    body: String,
    code: String,
    onCode: (String) -> Unit,
    onComplete: (String) -> Unit,
    onResend: () -> Unit,
    viewModel: AccountViewModel,
    action: String?,
) {
    Text(title, style = MaterialTheme.typography.headlineSmall)
    MutedText(body)
    OtpCodeField(code, onCode, onComplete, isError = viewModel.error != null)
    ErrorText(viewModel.error)
    viewModel.notice?.let { Text(it, color = Pikzu.colors.protectedMoney, style = MaterialTheme.typography.bodyMedium) }
    if (action != null) {
        PikzuButton(action, { onComplete(code) }, enabled = code.length == 6 && !viewModel.busy, loading = viewModel.busy)
    }
    ResendCode(onResend)
    MutedText("Pikzu staff will never ask you for this code.")
}

/** "You": the buyer/seller hub (case study: buyer profile + switch to selling). */
@Composable
fun ProfileScreen(
    onSignIn: () -> Unit,
    onOrders: () -> Unit,
    onSaved: () -> Unit,
    onNotifications: () -> Unit,
    onInbox: () -> Unit,
    onSellerHub: () -> Unit,
    onShop: (String) -> Unit,
    onSell: () -> Unit,
    refreshSignal: Int = 0,
    onHelpDesk: () -> Unit = {},
    viewModel: AccountViewModel = koinViewModel(),
) {
    LaunchedEffect(refreshSignal) { viewModel.load() }
    val me = viewModel.me
    when {
        viewModel.loading -> DashboardSkeleton()
        me == null -> ScreenColumn(Modifier.statusBarsPadding()) {
            PageHeader("You")
            Box(
                Modifier.fillMaxWidth().clip(MaterialTheme.shapes.extraLarge)
                    .background(MaterialTheme.colorScheme.surfaceContainerLowest).prismGlow(0.7f).padding(24.dp),
            ) {
                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    PikzuSymbol(size = 40.dp)
                    Text("Buy and sell with confidence", style = MaterialTheme.typography.headlineSmall)
                    MutedText("Sign in to save items, chat with sellers, track orders and open your own shop.")
                    PikzuButton("Sign in", onSignIn)
                }
            }
            PikzuCard {
                MenuRow(Icons.Rounded.Shield, "Pikzu Protection", "Money held until you confirm the item")
                MenuRow(Icons.Rounded.Verified, "Real videos", "Every item shown as it really is, filmed by its seller")
            }
        }
        me.deletionScheduledFor != null -> ReactivateScreen(me.deletionScheduledFor!!, viewModel)
        else -> ScreenColumn(Modifier.statusBarsPadding()) {
            var editing by remember { mutableStateOf(false) }
            val context = LocalContext.current
            val pickPhoto = rememberPhotoPicker(CropSpec.Avatar, onPhoto = viewModel::setPhoto, onError = { Toast.makeText(context, it, Toast.LENGTH_LONG).show() })
            if (editing) EditProfileSheet(me.name, me.email, me.image, viewModel, onPhoto = pickPhoto, onDismiss = { editing = false })
            // Profile header: photo, name and email on one aligned row; one clear action underneath.
            PikzuCard(Modifier.padding(top = 8.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                    ProfilePhoto(me.name, me.image, ring = me.seller != null, size = 64.dp, uploading = viewModel.uploadingPhoto, onClick = pickPhoto)
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Text(me.name, style = MaterialTheme.typography.titleLarge, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text(
                            me.email,
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    FilledTonalIconButton(onClick = onNotifications) {
                        BadgedBox(badge = { if (viewModel.unread > 0) Badge() }) {
                            Icon(if (viewModel.unread > 0) Icons.Rounded.Notifications else Icons.Rounded.NotificationsNone, "Notifications")
                        }
                    }
                }
                PikzuButton("Edit profile", { editing = true }, style = PikzuButtonStyle.Tonal, icon = Icons.Rounded.Edit)
            }
            // Same height side by side, whatever the label length.
            Row(Modifier.height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                StatCard("In progress", viewModel.openOrders.toString(), Modifier.weight(1f).fillMaxHeight(), highlighted = viewModel.openOrders > 0, onClick = onOrders)
                StatCard("Saved", viewModel.savedCount.toString(), Modifier.weight(1f).fillMaxHeight(), onClick = onSaved)
            }

            val seller = me.seller
            if (seller != null) {
                PikzuCard {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        IconTile(Icons.Rounded.Storefront, container = Pikzu.colors.marigold, tint = Pikzu.colors.onMarigold)
                        Column(Modifier.weight(1f)) {
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                                Text("@${seller.handle}", style = MaterialTheme.typography.titleMedium)
                                if (seller.kycStatus == "approved") Icon(Icons.Rounded.Verified, null, Modifier.size(18.dp), tint = MaterialTheme.colorScheme.secondary)
                            }
                            MutedText(verificationLabel(seller.kycStatus) + if (seller.isPro) " · Pro" else "")
                        }
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        PikzuButton("Seller hub", onSellerHub, Modifier.weight(1f))
                        PikzuButton("View shop", { onShop(seller.handle) }, Modifier.weight(1f), style = PikzuButtonStyle.Tonal)
                        var sharingShop by remember { mutableStateOf(false) }
                        IconButton(onClick = { sharingShop = true }) { Icon(Icons.Rounded.Share, "Share my shop") }
                        if (sharingShop) {
                            ShareSheet(
                                ShareContent(me.name, "@${seller.handle} on Pikzu", com.pikzu.core.network.shopLink(seller.handle), cldSized(me.image, 320)),
                                onDismiss = { sharingShop = false },
                            )
                        }
                    }
                }
            } else {
                Box(
                    Modifier.fillMaxWidth().clip(MaterialTheme.shapes.large)
                        .background(MaterialTheme.colorScheme.surfaceContainerLowest).prismGlow(0.55f).padding(18.dp),
                ) {
                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text("Turn your closet into cash", style = MaterialTheme.typography.titleLarge)
                        MutedText("Film an item in 15 seconds. Pikzu handles payment and delivery.")
                        PikzuButton("Start selling", onSell, style = PikzuButtonStyle.Marigold, fillWidth = false)
                    }
                }
            }

            PikzuCard {
                MenuRow(Icons.AutoMirrored.Rounded.ReceiptLong, "Orders", "Track, confirm or claim", onOrders)
                MenuRow(Icons.Rounded.Favorite, "Saved", "Items you're watching", onSaved)
                MenuRow(Icons.AutoMirrored.Rounded.Chat, "Messages", "Chats with sellers and buyers", onInbox)
                MenuRow(Icons.Rounded.Notifications, "Notifications", if (viewModel.unread > 0) "${viewModel.unread} new" else "All caught up", onNotifications)
            }
            PikzuCard {
                MenuRow(
                    Icons.Rounded.Payments,
                    "Cash on delivery",
                    if (me.buyer.codEligible) "Available on eligible orders" else "Paused after refused deliveries",
                )
                MenuRow(Icons.Rounded.LocalShipping, "Completed orders", me.buyer.completedOrders.toString())
            }
            PikzuCard { DataSaverRow() }
            AccountSecurityCard(viewModel, hasPassword = me.hasPassword)
            PikzuCard {
                val web = LocalContext.current
                fun open(path: String) = openCustomTab(web, com.pikzu.core.network.BuildConfig.WEB_URL.trimEnd('/') + path)
                MenuRow(Icons.Rounded.SupportAgent, "Help desk", "Ask our team; replies within a day") { onHelpDesk() }
                MenuRow(Icons.Rounded.Gavel, "Terms of use", "The rules for buying and selling") { open("/terms") }
                MenuRow(Icons.Rounded.PrivacyTip, "Privacy policy", "What we collect and why") { open("/privacy") }
                MenuRow(Icons.AutoMirrored.Rounded.HelpOutline, "About Pikzu", "Company details, fees and formal complaints") { open("/about") }
            }
            val confirm = rememberConfirmer()
            PikzuButton(
                "Sign out",
                {
                    confirm.ask(
                        "Sign out of Pikzu?",
                        "Your orders, chats and saved items stay safe. You'll need to sign in again to buy or sell.",
                        "Sign out",
                        danger = true,
                        icon = Icons.AutoMirrored.Rounded.Logout,
                        action = viewModel::signOut,
                    )
                },
                style = PikzuButtonStyle.Outline,
                icon = Icons.AutoMirrored.Rounded.Logout,
                loading = viewModel.busy,
            )
            // Brand footer: wordmark and version.
            Column(Modifier.fillMaxWidth().padding(top = 8.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(4.dp)) {
                PikzuWordmark(height = 22.dp, tint = MaterialTheme.colorScheme.onSurfaceVariant)
                MutedText("Version ${BuildConfig.VERSION_NAME} · Made in Nepal")
            }
            confirm.Host()
        }
    }
}

/** Plan: data-saver mode serves 480p and never preloads the next clip. Applies on the next feed load. */
@Composable
private fun DataSaverRow() {
    val context = LocalContext.current
    var on by remember { mutableStateOf(FeedPrefs.dataSaver(context)) }
    Row(
        Modifier.fillMaxWidth().clip(MaterialTheme.shapes.medium).toggleable(on, role = Role.Switch) {
            on = it
            FeedPrefs.setDataSaver(context, it)
        }.padding(vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        IconTile(Icons.Rounded.DataSaverOn)
        Column(Modifier.weight(1f)) {
            Text("Data saver", style = MaterialTheme.typography.titleSmall)
            MutedText("Lighter 480p clips; the next clip loads only when you swipe")
        }
        Switch(checked = on, onCheckedChange = null)
    }
}

@Composable
internal fun MenuRow(icon: ImageVector, title: String, subtitle: String, onClick: (() -> Unit)? = null) {
    Row(
        Modifier.fillMaxWidth().clip(MaterialTheme.shapes.medium).then(if (onClick != null) Modifier.expressiveClickable(onClick = onClick) else Modifier).padding(vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        IconTile(icon)
        Column(Modifier.weight(1f)) {
            Text(title, style = MaterialTheme.typography.titleSmall)
            MutedText(subtitle)
        }
        if (onClick != null) Icon(Icons.AutoMirrored.Rounded.KeyboardArrowRight, null, tint = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

// ---- notifications --------------------------------------------------------------------------

class NotificationsViewModel(private val api: PikzuApi) : ViewModel() {
    var items by mutableStateOf<List<AppNotification>?>(null)
        private set
    var needsSignIn by mutableStateOf(false)
        private set

    fun load() {
        viewModelScope.launch {
            apiCall { api.notifications() }
                .onSuccess { list ->
                    items = list
                    // Seen = read on the server; the dots stay for this visit so new items stand out.
                    if (list.any { it.readAt == null }) apiCall { api.markAllNotificationsRead() }
                }
                .onFailure { if (it.needsSignIn()) needsSignIn = true else items = emptyList() }
        }
    }
}

private fun notificationIcon(type: String): ImageVector = when {
    type.startsWith("order") -> Icons.Rounded.LocalShipping
    type.startsWith("message") -> Icons.AutoMirrored.Rounded.Chat
    type.startsWith("listing") -> Icons.Rounded.Storefront
    type.startsWith("kyc") -> Icons.Rounded.Verified
    else -> Icons.Rounded.Notifications
}

/** Where a notification opens: order, chat or listing (null = nowhere). */
fun notificationTarget(data: Map<String, String>): DeepLink? = when {
    data["orderId"] != null -> DeepLink.Order(data.getValue("orderId"))
    data["ticketId"] != null -> DeepLink.Ticket(data.getValue("ticketId"))
    data["conversationId"] != null -> DeepLink.Chat(data.getValue("conversationId"))
    data["listingId"] != null -> DeepLink.Listing(data.getValue("listingId"))
    else -> null
}

@Composable
fun NotificationsScreen(onBack: () -> Unit, onOpen: (DeepLink) -> Unit, onSignIn: () -> Unit, viewModel: NotificationsViewModel = koinViewModel()) {
    LaunchedEffect(Unit) { viewModel.load() }
    val items = viewModel.items
    LazyColumn(
        Modifier.fillMaxSize().statusBarsPadding(),
        contentPadding = PaddingValues(start = 20.dp, end = 20.dp, top = 8.dp, bottom = FloatingNavClearance),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        item {
            Row(verticalAlignment = Alignment.CenterVertically) {
                BackButton(onBack)
                PageHeader("Notifications")
            }
        }
        when {
            viewModel.needsSignIn -> item { EmptyState(Icons.Rounded.NotificationsNone, "Sign in for updates", "Order, chat and listing updates show up here.", action = "Sign in", onAction = onSignIn) }
            items == null -> item { Loading(Modifier.padding(top = 48.dp)) }
            items.isEmpty() -> item { EmptyState(Icons.Rounded.NotificationsNone, "You're all caught up", "We'll tell you when an order moves, a seller replies or your listing goes live.") }
            else -> items(items, key = { it.id }) { n ->
                val target = notificationTarget(n.data)
                Row(
                    Modifier.fillMaxWidth().clip(MaterialTheme.shapes.large).background(MaterialTheme.colorScheme.surfaceContainerLowest)
                        .expressiveClickable(enabled = target != null) { target?.let(onOpen) }.padding(14.dp),
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    IconTile(notificationIcon(n.type), container = MaterialTheme.colorScheme.secondaryContainer, tint = MaterialTheme.colorScheme.onSecondaryContainer)
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Text(n.title, style = MaterialTheme.typography.titleSmall)
                        MutedText(n.body)
                        Text(relativeTime(n.createdAt), style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    if (n.readAt == null) Box(Modifier.padding(top = 6.dp).size(10.dp).clip(CircleShape).background(Pikzu.colors.marigold))
                }
            }
        }
        item { Spacer(Modifier.height(8.dp)) }
    }
}

/** Round profile photo with a camera badge; tapping it changes the photo. */
@Composable
private fun ProfilePhoto(name: String, image: String?, ring: Boolean, size: Dp, uploading: Boolean, onClick: () -> Unit) {
    Box(Modifier.semantics { contentDescription = "Change profile photo" }.expressiveClickable(onClick = onClick)) {
        Avatar(name, size = size, ring = ring, imageUrl = cldSized(image, 256))
        Box(
            Modifier.align(Alignment.BottomEnd).size(size * 0.36f).clip(CircleShape)
                .background(MaterialTheme.colorScheme.surfaceContainerLowest).padding(2.dp)
                .clip(CircleShape).background(MaterialTheme.colorScheme.primary),
            contentAlignment = Alignment.Center,
        ) {
            if (uploading) LoadingIndicator(Modifier.size(size * 0.26f), color = MaterialTheme.colorScheme.onPrimary)
            else Icon(Icons.Rounded.PhotoCamera, null, Modifier.size(size * 0.2f), tint = MaterialTheme.colorScheme.onPrimary)
        }
    }
}

/** Edit profile as a bottom sheet: photo, name, save. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun EditProfileSheet(
    currentName: String,
    email: String,
    image: String?,
    viewModel: AccountViewModel,
    onPhoto: () -> Unit,
    onDismiss: () -> Unit,
) {
    var name by remember { mutableStateOf(currentName) }
    val valid = name.trim().length >= 2
    ModalBottomSheet(onDismissRequest = onDismiss, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)) {
        Column(
            Modifier.fillMaxWidth().padding(horizontal = 24.dp).padding(bottom = 24.dp).navigationBarsPadding().imePadding(),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            Text("Edit profile", style = MaterialTheme.typography.titleLarge)
            ProfilePhoto(name.ifBlank { currentName }, image, ring = false, size = 96.dp, uploading = viewModel.uploadingPhoto, onClick = onPhoto)
            TextButton(onClick = onPhoto) { Text("Change photo") }
            OutlinedTextField(
                name,
                { name = it.take(60) },
                Modifier.fillMaxWidth(),
                label = { Text("Name") },
                singleLine = true,
                shape = MaterialTheme.shapes.medium,
                isError = !valid,
                supportingText = { Text(if (valid) "Buyers and sellers see this name" else "At least 2 characters") },
            )
            OutlinedTextField(
                email,
                {},
                Modifier.fillMaxWidth(),
                label = { Text("Email") },
                singleLine = true,
                readOnly = true,
                enabled = false,
                shape = MaterialTheme.shapes.medium,
            )
            ErrorText(viewModel.error)
            PikzuButton(
                "Save",
                { viewModel.rename(name, onDismiss) },
                enabled = valid && name.trim() != currentName && !viewModel.busy,
                loading = viewModel.busy,
            )
        }
    }
}

/** What a seller's verification status means, in plain words. */
fun verificationLabel(kycStatus: String): String = when (kycStatus) {
    "verified" -> "Verified seller"
    "pending" -> "Verification in review"
    "rejected" -> "Verification declined · try again"
    else -> "Not verified yet · tap Verification"
}
