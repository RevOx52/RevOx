package com.revox.messenger

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import androidx.core.content.ContextCompat

object ContactsAccess {
    const val PERMISSION = Manifest.permission.READ_CONTACTS

    fun isGranted(context: Context): Boolean =
        ContextCompat.checkSelfPermission(
            context,
            PERMISSION
        ) == PackageManager.PERMISSION_GRANTED
}
