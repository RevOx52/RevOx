package com.revox.messenger

import android.content.Context
import android.util.Base64
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import java.security.SecureRandom

data class GoogleSignInResult(
    val idToken: String,
    val nonce: String
)

object GoogleSignInManager {

    suspend fun signIn(context: Context): GoogleSignInResult {
        val clientId = BuildConfig.GOOGLE_WEB_CLIENT_ID

        if (clientId.isBlank()) {
            throw Exception("Google Sign-In пока не настроен")
        }

        val nonceBytes = ByteArray(32)
        SecureRandom().nextBytes(nonceBytes)

        val nonce = Base64.encodeToString(
            nonceBytes,
            Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING
        )

        val googleOption = GetSignInWithGoogleOption.Builder(clientId)
            .setNonce(nonce)
            .build()

        val request = GetCredentialRequest.Builder()
            .addCredentialOption(googleOption)
            .build()

        val credentialManager = CredentialManager.create(context)
        val response = credentialManager.getCredential(
            context = context,
            request = request
        )

        val credential = response.credential

        if (
            credential is CustomCredential &&
            credential.type == GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL
        ) {
            val googleCredential =
                GoogleIdTokenCredential.createFrom(credential.data)

            val idToken = googleCredential.idToken

            if (idToken.isBlank()) {
                throw Exception("Google не вернул токен")
            }

            return GoogleSignInResult(
                idToken = idToken,
                nonce = nonce
            )
        }

        throw Exception("Не удалось получить Google ID")
    }
}
