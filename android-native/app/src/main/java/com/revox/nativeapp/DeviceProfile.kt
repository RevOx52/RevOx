package com.revox.nativeapp

import android.os.Build

enum class PerformanceTier { LITE, FULL }

data class DeviceProfile(
    val androidApi: Int,
    val tier: PerformanceTier,
    val defaultBackgroundBlur: Int,
    val defaultGlassBlur: Int,
    val defaultAnimation: Int
) {
    companion object {
        fun detect(): DeviceProfile {
            val api = Build.VERSION.SDK_INT
            return if (api <= Build.VERSION_CODES.Q) {
                DeviceProfile(api, PerformanceTier.LITE, 10, 15, 25)
            } else {
                DeviceProfile(api, PerformanceTier.FULL, 100, 100, 100)
            }
        }
    }
}
