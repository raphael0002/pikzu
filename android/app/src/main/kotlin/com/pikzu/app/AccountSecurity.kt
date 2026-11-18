package com.pikzu.app

import com.pikzu.core.designsystem.Pikzu
import com.pikzu.core.designsystem.rememberConfirmer
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.Logout
import androidx.compose.material.icons.rounded.DeleteForever
import androidx.compose.material.icons.rounded.Devices
import androidx.compose.material.icons.rounded.Key
import androidx.compose.material.icons.rounded.Restore
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.pikzu.core.designsystem.ErrorText
import com.pikzu.core.designsystem.MutedText
import com.pikzu.core.designsystem.PasswordField
import com.pikzu.core.designsystem.PikzuButton
import com.pikzu.core.designsystem.PikzuButtonStyle
import com.pikzu.core.designsystem.PikzuCard
import com.pikzu.core.designsystem.PikzuSymbol
import com.pikzu.core.designsystem.ScreenColumn
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter

private val LONG_DATE = DateTimeFormatter.ofPattern("d MMMM yyyy").withZone(ZoneId.systemDefault())

/** "Account & security": change password, sign out other devices, delete account. */
@Composable
fun AccountSecurityCard(viewModel: AccountViewModel, hasPassword: Boolean) {
    var sheet by remember { mutableStateOf<String?>(null) }
    val confirm = rememberConfirmer()
    PikzuCard {
        Text("Account & security", style = MaterialTheme.typography.titleMedium)
        if (hasPassword) MenuRow(Icons.Rounded.Key, "Change password", "Signs out your other devices") { sheet = "password" }
        MenuRow(Icons.Rounded.Devices, "Sign out other devices", "Keeps you signed in here") {
            confirm.ask(
                "Sign out other devices?",
                "Every other phone, tablet and browser signed in to your account is signed out. This phone stays signed in.",
                "Sign out others",
                icon = Icons.Rounded.Devices,
            ) { viewModel.signOutOthers() }
        }
        MenuRow(Icons.Rounded.DeleteForever, "Delete account", "30 days to change your mind") { sheet = "delete" }
        // Result of the last action (the profile screen shows no other feedback).
        if (sheet == null) {
            viewModel.notice?.let { Text(it, color = Pikzu.colors.protectedMoney, style = MaterialTheme.typography.bodyMedium) }
            ErrorText(viewModel.error)
        }
    }
    confirm.Host()
    when (sheet) {
        "password" -> ChangePasswordSheet(viewModel) { sheet = null }
        "delete" -> DeleteAccountSheet(viewModel, hasPassword) { sheet = null }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun ChangePasswordSheet(viewModel: AccountViewModel, onDismiss: () -> Unit) {
    var current by remember { mutableStateOf("") }
    var next by remember { mutableStateOf("") }
    ModalBottomSheet(onDismissRequest = onDismiss, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)) {
        Column(
            Modifier.fillMaxWidth().padding(horizontal = 24.dp).padding(bottom = 24.dp).navigationBarsPadding().imePadding(),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Text("Change password", style = MaterialTheme.typography.titleLarge)
            PasswordField(current, { current = it }, "Current password")
            PasswordField(next, { next = it }, "New password", supporting = "At least 10 characters", isError = next.isNotEmpty() && next.length < 10)
            ErrorText(viewModel.error)
            PikzuButton(
                "Save",
                { viewModel.changePassword(current, next, onDismiss) },
                enabled = current.isNotEmpty() && next.length >= 10 && next != current && !viewModel.busy,
                loading = viewModel.busy,
            )
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun DeleteAccountSheet(viewModel: AccountViewModel, hasPassword: Boolean, onDismiss: () -> Unit) {
    var password by remember { mutableStateOf("") }
    var confirm by remember { mutableStateOf("") }
    ModalBottomSheet(onDismissRequest = onDismiss, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)) {
        Column(
            Modifier.fillMaxWidth().padding(horizontal = 24.dp).padding(bottom = 24.dp).navigationBarsPadding().imePadding(),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text("Delete your account?", style = MaterialTheme.typography.titleLarge)
            MutedText("You'll be signed out everywhere and your shop's items are hidden right away.")
            MutedText("You have 30 days to change your mind: sign in and tap Reactivate.")
            MutedText("After 30 days your profile, shop, photos and chats are removed for good. Order and payment records are kept as the law requires, under \"Deleted user\".")
            MutedText("Orders still in progress need to finish first.")
            if (hasPassword) PasswordField(password, { password = it }, "Your password")
            OutlinedTextField(
                confirm,
                { confirm = it.take(10) },
                Modifier.fillMaxWidth(),
                label = { Text("Type DELETE to confirm") },
                singleLine = true,
                shape = MaterialTheme.shapes.medium,
            )
            ErrorText(viewModel.error)
            PikzuButton(
                "Delete my account",
                { viewModel.deleteAccount(password, confirm, onDismiss) },
                style = PikzuButtonStyle.Outline,
                icon = Icons.Rounded.DeleteForever,
                enabled = confirm.trim().equals("DELETE", ignoreCase = true) && (!hasPassword || password.isNotEmpty()) && !viewModel.busy,
                loading = viewModel.busy,
            )
            PikzuButton("Keep my account", onDismiss, style = PikzuButtonStyle.Tonal)
        }
    }
}

/** Signed in while a deletion is pending: reactivate (restores everything) or sign out. */
@Composable
fun ReactivateScreen(scheduledFor: String, viewModel: AccountViewModel) {
    val date = runCatching { LONG_DATE.format(Instant.parse(scheduledFor)) }.getOrDefault("soon")
    ScreenColumn(Modifier.statusBarsPadding()) {
        PikzuSymbol(size = 48.dp)
        Text("Welcome back", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
        MutedText("Your account is scheduled to be deleted on $date. Reactivate it to keep your profile, shop, items and chats.")
        ErrorText(viewModel.error)
        PikzuButton("Reactivate my account", { viewModel.reactivate() }, icon = Icons.Rounded.Restore, loading = viewModel.busy)
        PikzuButton("Sign out", { viewModel.signOut() }, style = PikzuButtonStyle.Tonal, icon = Icons.AutoMirrored.Rounded.Logout)
    }
}
