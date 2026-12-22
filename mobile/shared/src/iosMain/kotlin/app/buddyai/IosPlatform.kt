@file:OptIn(ExperimentalForeignApi::class, BetaInteropApi::class)

package app.buddyai

import androidx.compose.ui.window.ComposeUIViewController
import app.buddyai.ui.BuddyApp
import kotlinx.cinterop.BetaInteropApi
import kotlinx.cinterop.ExperimentalForeignApi
import kotlinx.cinterop.addressOf
import kotlinx.cinterop.convert
import kotlinx.cinterop.usePinned
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import platform.CoreCrypto.CC_SHA256
import platform.Foundation.NSApplicationSupportDirectory
import platform.Foundation.NSFileManager
import platform.Foundation.NSSearchPathForDirectoriesInDomains
import platform.Foundation.NSString
import platform.Foundation.NSURL
import platform.Foundation.NSURLIsExcludedFromBackupKey
import platform.Foundation.NSUTF8StringEncoding
import platform.Foundation.NSUserDomainMask
import platform.Foundation.create
import platform.Foundation.stringWithContentsOfFile
import platform.Foundation.writeToFile
import platform.Security.SecRandomCopyBytes
import platform.Security.kSecRandomDefault
import platform.UIKit.UIActivityViewController
import platform.UIKit.UIApplication
import platform.UIKit.UIPasteboard
import platform.UIKit.UIViewController
import platform.UIKit.popoverPresentationController

/** โครงสำหรับ iOS: ใช้งานได้ทุกอย่างยกเว้นเลือกรูปกับโฆษณา ซึ่งต้องต่อกับ PHPicker และ AdMob ตอนสร้างแอปบน Mac */
class IosPlatform : Platform {
    override val storage = object : Storage {
        private val files = NSFileManager.defaultManager
        private val dir = (NSSearchPathForDirectoriesInDomains(NSApplicationSupportDirectory, NSUserDomainMask, true).first() as String) + "/buddy"
        init {
            files.createDirectoryAtPath(dir, true, null, null)
            NSURL.fileURLWithPath(dir).setResourceValue(true, NSURLIsExcludedFromBackupKey, null)
        }
        private fun path(key: String) = "$dir/" + key.replace(Regex("[^A-Za-z0-9_-]"), "_")
        override fun read(key: String): String? = NSString.stringWithContentsOfFile(path(key), NSUTF8StringEncoding, null)
        override fun write(key: String, value: String) { NSString.create(string = value).writeToFile(path(key), true, NSUTF8StringEncoding, null) }
        override fun remove(key: String) { files.removeItemAtPath(path(key), null) }
        override fun keys() = files.contentsOfDirectoryAtPath(dir, null).orEmpty().map { it.toString() }
    }
    override val ads: RewardedAds? = null
    private var root: UIViewController? = null

    override fun sha256(data: ByteArray): ByteArray {
        val out = UByteArray(32)
        val input = if (data.isEmpty()) ByteArray(1) else data
        input.usePinned { i -> out.usePinned { o -> CC_SHA256(i.addressOf(0), data.size.convert(), o.addressOf(0)) } }
        return out.asByteArray()
    }
    override fun randomBytes(size: Int): ByteArray {
        val out = ByteArray(size)
        check(out.usePinned { SecRandomCopyBytes(kSecRandomDefault, size.convert(), it.addressOf(0)) } == 0)
        return out
    }
    override fun openUrl(url: String) { NSURL.URLWithString(url)?.let { UIApplication.sharedApplication.openURL(it, emptyMap<Any?, Any>(), null) } }
    override fun share(text: String) {
        val sheet = UIActivityViewController(listOf(text), null)
        // iPad แสดงแผ่นแชร์เป็นป๊อปอัป ต้องมีจุดยึด ไม่งั้นแอปปิดตัว
        sheet.popoverPresentationController?.sourceView = root?.view
        root?.presentViewController(sheet, true, null)
    }
    override fun copy(text: String) { UIPasteboard.generalPasteboard.string = text }
    override suspend fun pickImage(maxSide: Int): ByteArray? = null
    override fun exitApp() = Unit

    private val state by lazy { AppState(this, Api(storage), CoroutineScope(SupervisorJob() + Dispatchers.Main)) }

    /** เรียกจาก Swift: `IosPlatform().viewController()` */
    fun viewController(): UIViewController = ComposeUIViewController { BuddyApp(state) }.also { root = it }

    /** เรียกจาก onOpenURL ตอนกลับจากล็อกอิน Google */
    fun onLink(url: String) = state.onLink(url)
}
