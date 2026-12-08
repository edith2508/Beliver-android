package com.beliver.studio

import android.app.Application
import com.beliver.studio.service.AndroidPlatformServices

class BeliverApplication : Application() {
    override fun onCreate() {
        super.onCreate()
        AndroidPlatformServices.ensureNotificationChannel(this)
    }
}
