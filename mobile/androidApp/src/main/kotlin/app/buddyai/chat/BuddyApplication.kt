package app.buddyai.chat

import android.app.Application
import app.buddyai.Api
import app.buddyai.AppState
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob

/** สถานะแอปอยู่ที่นี่ ไม่ใช่ใน Activity: หมุนจอหรือเปลี่ยนขนาดหน้าต่างแล้วไม่เริ่มใหม่ */
class BuddyApplication : Application() {
    lateinit var platform: AndroidPlatform private set
    val state by lazy { AppState(platform, Api(platform.storage), CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)) }

    override fun onCreate() {
        super.onCreate()
        platform = AndroidPlatform(this)
    }
}
