package app.buddyai.chat

import android.content.Intent
import android.graphics.Color
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts.PickVisualMedia
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import app.buddyai.ui.BuddyApp

class MainActivity : ComponentActivity() {
    private val app get() = application as BuddyApplication
    private val picker = registerForActivityResult(PickVisualMedia()) { app.platform.picked(it) }

    override fun onCreate(savedInstanceState: Bundle?) {
        installSplashScreen()
        // แอปเป็นธีมมืดเสมอ: ไอคอนแถบระบบเป็นสีสว่าง
        enableEdgeToEdge(SystemBarStyle.dark(Color.TRANSPARENT), SystemBarStyle.dark(Color.TRANSPARENT))
        super.onCreate(savedInstanceState)
        app.platform.attach(this) { picker.launch(PickVisualMediaRequest(PickVisualMedia.ImageOnly)) }
        setContent { BuddyApp(app.state) }
        if (savedInstanceState == null) link(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        link(intent)
    }

    private fun link(intent: Intent?) { intent?.dataString?.let(app.state::onLink) }

    override fun onDestroy() {
        app.platform.detach(this)
        super.onDestroy()
    }
}
