package com.revox.nativeapp

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.revox.nativeapp.ui.theme.RevOxColors

enum class AuthStage {
    EMAIL,
    CODE,
    PROFILE
}

@Composable
fun EmailAuthScreen(
    stage: AuthStage,
    email: String,
    code: String,
    firstName: String,
    lastName: String,
    username: String,
    message: String,
    loading: Boolean,
    onEmail: (String) -> Unit,
    onCode: (String) -> Unit,
    onFirstName: (String) -> Unit,
    onLastName: (String) -> Unit,
    onUsername: (String) -> Unit,
    onSubmit: () -> Unit,
    onGoogleSignIn: () -> Unit,
    onBack: () -> Unit
) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .imePadding()
            .padding(horizontal = 26.dp),
        horizontalAlignment = Alignment.Start,
        verticalArrangement = Arrangement.Center
    ) {
        Box(
            modifier = Modifier
                .size(66.dp)
                .clip(RoundedCornerShape(22.dp))
                .background(RevOxColors.SurfaceElevated),
            contentAlignment = Alignment.Center
        ) {
            Text(
                "R",
                color = RevOxColors.Accent,
                fontSize = 36.sp
            )
        }

        Spacer(Modifier.height(30.dp))

        Text(
            when (stage) {
                AuthStage.EMAIL -> "Вход в RevOx"
                AuthStage.CODE -> "Проверь почту"
                AuthStage.PROFILE -> "Создать профиль"
            },
            color = RevOxColors.Primary,
            fontSize = 29.sp,
            fontWeight = FontWeight.SemiBold
        )

        Spacer(Modifier.height(8.dp))

        Text(
            when (stage) {
                AuthStage.EMAIL -> "Войди или создай аккаунт по электронной почте."
                AuthStage.CODE -> "Мы отправили шестизначный код на $email"
                AuthStage.PROFILE -> "Email подтверждён. Осталось заполнить профиль."
            },
            color = RevOxColors.Secondary,
            fontSize = 13.sp,
            lineHeight = 19.sp
        )

        Spacer(Modifier.height(30.dp))

        when (stage) {
            AuthStage.EMAIL -> {
                AuthField(
                    label = "Электронная почта",
                    value = email,
                    placeholder = "name@example.com",
                    keyboardType = KeyboardType.Email,
                    onValueChange = onEmail
                )
            }

            AuthStage.CODE -> {
                AuthField(
                    label = "Код подтверждения",
                    value = code,
                    placeholder = "000000",
                    keyboardType = KeyboardType.Number,
                    onValueChange = {
                        onCode(it.filter(Char::isDigit).take(6))
                    }
                )
            }

            AuthStage.PROFILE -> {
                AuthField(
                    label = "Имя",
                    value = firstName,
                    placeholder = "Твоё имя",
                    onValueChange = onFirstName
                )

                Spacer(Modifier.height(15.dp))

                AuthField(
                    label = "Фамилия (необязательно)",
                    value = lastName,
                    placeholder = "Фамилия",
                    onValueChange = onLastName
                )

                Spacer(Modifier.height(15.dp))

                AuthField(
                    label = "Username (обязательно)",
                    value = username,
                    placeholder = "username",
                    onValueChange = onUsername
                )
            }
        }

        if (message.isNotBlank()) {
            Spacer(Modifier.height(14.dp))
            Text(
                message,
                color = RevOxColors.Accent,
                fontSize = 12.sp,
                lineHeight = 18.sp
            )
        }

        Spacer(Modifier.height(24.dp))

        Button(
            onClick = onSubmit,
            enabled = !loading,
            modifier = Modifier
                .fillMaxWidth()
                .height(54.dp),
            shape = RoundedCornerShape(16.dp),
            colors = ButtonDefaults.buttonColors(
                containerColor = RevOxColors.Accent,
                contentColor = RevOxColors.Background
            )
        ) {
            Text(
                when {
                    loading -> "Подождите..."
                    stage == AuthStage.EMAIL -> "Получить код"
                    stage == AuthStage.CODE -> "Подтвердить"
                    else -> "Создать аккаунт"
                },
                fontWeight = FontWeight.SemiBold
            )
        }

        if (stage == AuthStage.EMAIL) {
            Spacer(Modifier.height(12.dp))

            Text(
                "или",
                modifier = Modifier.fillMaxWidth(),
                color = RevOxColors.Muted,
                fontSize = 12.sp,
                textAlign = androidx.compose.ui.text.style.TextAlign.Center
            )

            Spacer(Modifier.height(12.dp))

            OutlinedButton(
                onClick = onGoogleSignIn,
                enabled = !loading,
                modifier = Modifier
                    .fillMaxWidth()
                    .height(54.dp),
                shape = RoundedCornerShape(16.dp)
            ) {
                Text(
                    "Продолжить с Google",
                    color = RevOxColors.Primary,
                    fontWeight = FontWeight.SemiBold
                )
            }
        }

        if (stage != AuthStage.EMAIL) {
            Spacer(Modifier.height(8.dp))

            TextButton(
                onClick = onBack,
                modifier = Modifier.fillMaxWidth()
            ) {
                Text(
                    "Назад",
                    color = RevOxColors.Secondary
                )
            }
        }

        Spacer(Modifier.height(24.dp))

        Text(
            "RevOx · Общение без лишнего.",
            color = RevOxColors.Muted,
            fontSize = 11.sp
        )
    }
}

@Composable
private fun AuthField(
    label: String,
    value: String,
    placeholder: String,
    keyboardType: KeyboardType = KeyboardType.Text,
    onValueChange: (String) -> Unit
) {
    Text(
        label,
        color = RevOxColors.Secondary,
        fontSize = 12.sp
    )

    Spacer(Modifier.height(8.dp))

    OutlinedTextField(
        value = value,
        onValueChange = onValueChange,
        modifier = Modifier.fillMaxWidth(),
        placeholder = {
            Text(placeholder)
        },
        singleLine = true,
        shape = RoundedCornerShape(16.dp),
        keyboardOptions = KeyboardOptions(
            keyboardType = keyboardType
        ),
        colors = OutlinedTextFieldDefaults.colors(
            focusedBorderColor = RevOxColors.Accent,
            unfocusedBorderColor = RevOxColors.Border,
            focusedTextColor = RevOxColors.Primary,
            unfocusedTextColor = RevOxColors.Primary,
            cursorColor = RevOxColors.Accent,
            focusedPlaceholderColor = RevOxColors.Muted,
            unfocusedPlaceholderColor = RevOxColors.Muted,
            focusedContainerColor = RevOxColors.Surface,
            unfocusedContainerColor = RevOxColors.Surface
        )
    )
}
