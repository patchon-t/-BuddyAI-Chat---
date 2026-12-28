package app.buddyai.chat

import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.net.Uri
import android.util.AtomicFile
import androidx.browser.customtabs.CustomTabsIntent
import androidx.core.net.toUri
import androidx.exifinterface.media.ExifInterface
import app.buddyai.Platform
import app.buddyai.Storage
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.ByteArrayOutputStream
import java.io.File
import java.security.MessageDigest
import java.security.SecureRandom

/** ไฟล์ในที่ส่วนตัวของแอป ไม่ถูกสำรองขึ้นคลาวด์ */
class FileStorage(context: Context) : Storage {
    private val dir = File(context.noBackupFilesDir, "buddy").apply { mkdirs() }
    private fun file(key: String) = File(dir, key.replace(Regex("[^A-Za-z0-9_-]"), "_"))
    override fun read(key: String): String? = file(key).takeIf { it.exists() }?.let { runCatching { AtomicFile(it).readFully().decodeToString() }.getOrNull() }
    override fun write(key: String, value: String) {
        // เขียนทีละไฟล์แบบสมบูรณ์: ปิดเครื่องกลางคันแล้วของเดิมไม่พัง · พื้นที่เต็มก็แค่ไม่ได้เก็บ
        val f = AtomicFile(file(key))
        val out = runCatching { f.startWrite() }.getOrNull() ?: return
        try { out.write(value.encodeToByteArray()); f.finishWrite(out) } catch (e: java.io.IOException) { f.failWrite(out) }
    }
    override fun remove(key: String) = AtomicFile(file(key)).delete()
    override fun keys() = dir.list()?.toList().orEmpty()
}

class AndroidPlatform(private val context: Context) : Platform {
    var activity: MainActivity? = null; private set
    private var openPicker: (() -> Unit)? = null
    private var pick: CompletableDeferred<Uri?>? = null

    fun attach(a: MainActivity, picker: () -> Unit) { activity = a; openPicker = picker }
    fun detach(a: MainActivity) { if (activity === a) { activity = null; openPicker = null } }

    override val storage = FileStorage(context)
    override val ads = AdMobAds(context.getString(R.string.admob_app_id)) { activity }
    override fun sha256(data: ByteArray): ByteArray = MessageDigest.getInstance("SHA-256").digest(data)
    override fun randomBytes(size: Int) = ByteArray(size).also(SecureRandom()::nextBytes)

    override fun openUrl(url: String) {
        val from = activity ?: return
        val uri = url.toUri()
        try {
            if (uri.scheme == "https" || uri.scheme == "http") CustomTabsIntent.Builder().setShowTitle(true).build().launchUrl(from, uri)
            else from.startActivity(Intent(Intent.ACTION_VIEW, uri))
        } catch (e: ActivityNotFoundException) { (from.application as BuddyApplication).state.say("ไม่พบแอปเบราว์เซอร์ในเครื่อง") }
    }

    override fun share(text: String) {
        val send = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text)
        activity?.startActivity(Intent.createChooser(send, null))
    }
    override fun copy(text: String) = context.getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newPlainText("Buddy Chat AI", text))
    override fun exitApp() { activity?.finish() }

    override suspend fun pickImage(maxSide: Int): ByteArray? {
        val open = openPicker ?: return null
        pick?.complete(null)
        val wait = CompletableDeferred<Uri?>().also { pick = it }
        open()
        val uri = wait.await() ?: return null
        return withContext(Dispatchers.IO) { runCatching { shrink(uri, maxSide) }.getOrNull() }
            ?: null.also { (context as BuddyApplication).state.say("เปิดรูปนี้ไม่ได้ ลองรูปอื่น") }
    }
    fun picked(uri: Uri?) { pick?.complete(uri); pick = null }

    /** หมุนให้ถูกทิศ ย่อ แล้วบีบเป็น JPEG ไม่เกิน 400 KB (ข้อมูลที่ถ่าย เช่น พิกัด หลุดไปด้วย) */
    private fun shrink(uri: Uri, maxSide: Int): ByteArray? {
        val resolver = context.contentResolver
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        resolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, bounds) }
        val side = maxOf(bounds.outWidth, bounds.outHeight)
        if (side <= 0) return null
        val options = BitmapFactory.Options().apply { inSampleSize = generateSequence(1) { it * 2 }.takeWhile { side / it >= maxSide }.lastOrNull() ?: 1 }
        val raw = resolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, options) } ?: return null
        val turn = resolver.openInputStream(uri)?.use { runCatching { ExifInterface(it).rotationDegrees }.getOrDefault(0) } ?: 0
        var scale = (maxSide.toFloat() / maxOf(raw.width, raw.height)).coerceAtMost(1f)
        repeat(4) {
            val matrix = Matrix().apply { postScale(scale, scale); postRotate(turn.toFloat()) }
            val turned = Bitmap.createBitmap(raw, 0, 0, raw.width, raw.height, matrix, true)
            // JPEG ไม่มีความโปร่งใส: รองพื้นขาว
            val flat = Bitmap.createBitmap(turned.width, turned.height, Bitmap.Config.ARGB_8888)
            Canvas(flat).apply { drawColor(Color.WHITE); drawBitmap(turned, 0f, 0f, null) }
            for (quality in intArrayOf(86, 76, 64)) {
                val out = ByteArrayOutputStream()
                flat.compress(Bitmap.CompressFormat.JPEG, quality, out)
                if (out.size() <= 400_000) return out.toByteArray()
            }
            scale *= .75f
        }
        return null
    }
}
