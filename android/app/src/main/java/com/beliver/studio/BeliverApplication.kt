package com.beliver.studio

import android.app.Application
import android.app.NotificationChannel
import android.app.NotificationManager
import android.os.Build

class BeliverApplication : Application() {

    override fun onCreate() {
        super.onCreate()
        createNotificationChannels()
    }

    private fun createNotificationChannels() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val manager = getSystemService(NotificationManager::class.java) ?: return
            val channel = NotificationChannel(
                STUDY_CHANNEL_ID,
                "BELIVER Study Sprints",
                NotificationManager.IMPORTANCE_HIGH
            ).apply {
                description = "Pomodoro sprint alerts, spaced repetition nudges, and AI exam readiness updates."
                enableVibration(true)
            }
            manager.createNotificationChannel(channel)
        }
    }

    companion object {
        const val STUDY_CHANNEL_ID = "beliver_study_sprints"
    }
}
