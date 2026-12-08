package com.beliver.studio

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import com.beliver.studio.model.WorkspaceSection
import com.beliver.studio.ui.components.BeliverApp
import com.beliver.studio.viewmodel.StudyViewModel

class MainActivity : ComponentActivity() {

    private val studyViewModel: StudyViewModel by viewModels()

    override fun onCreate(savedInstanceState: Bundle?) {
        installSplashScreen()
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        handleDeepLinkIntent(intent)

        setContent {
            BeliverApp(viewModel = studyViewModel)
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handleDeepLinkIntent(intent)
    }

    private fun handleDeepLinkIntent(intent: Intent?) {
        val uri = intent?.data ?: return
        if (uri.scheme == "beliver") {
            val target = uri.host?.takeIf { it.isNotBlank() }
                ?: uri.pathSegments.firstOrNull()
            if (!target.isNullOrBlank()) {
                studyViewModel.navigateTo(WorkspaceSection.fromId(target))
            }
        }
    }
}
