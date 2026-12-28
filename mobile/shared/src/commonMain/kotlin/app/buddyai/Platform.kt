package app.buddyai

import androidx.compose.runtime.Composable

/** ที่เก็บข้อมูลส่วนตัวของแอปในเครื่อง (แอปอื่นอ่านไม่ได้) */
interface Storage {
    fun read(key: String): String?
    fun write(key: String, value: String)
    fun remove(key: String)
    fun keys(): List<String>
}

enum class AdResult { Earned, Closed, NoAd }

/** โฆษณาแลกเหรียญ: แต่ละระบบใช้ SDK ของตัวเอง */
interface RewardedAds {
    /** App ID ที่ฝังมากับแอป บอกเซิร์ฟเวอร์เพื่อให้ได้หน่วยโฆษณาของบัญชีเดียวกัน (ไม่ตรง = ได้โฆษณาทดสอบ) */
    val appId: String get() = ""
    suspend fun show(unit: String, userId: String, token: String): AdResult
}

/** ทุกอย่างที่ Android กับ iOS ทำไม่เหมือนกัน รวมไว้ที่เดียว ส่วนอื่นของแอปใช้โค้ดร่วมกันทั้งหมด */
interface Platform {
    val storage: Storage
    val ads: RewardedAds?
    fun sha256(data: ByteArray): ByteArray
    fun randomBytes(size: Int): ByteArray
    fun openUrl(url: String)
    fun share(text: String)
    fun copy(text: String)
    /** ให้ผู้ใช้เลือกรูป แล้วย่อเป็น JPEG ไม่เกิน 400 KB · null = ยกเลิก */
    suspend fun pickImage(maxSide: Int): ByteArray?
    fun exitApp()
}

/** ปุ่มหรือท่าย้อนกลับของระบบ */
@Composable
expect fun SystemBack(enabled: Boolean, onBack: () -> Unit)
