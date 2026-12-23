@file:OptIn(ExperimentalTestApi::class)

package app.buddyai

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.requiredSize
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.toAwtImage
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.captureToImage
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTextReplacement
import androidx.compose.ui.test.runDesktopComposeUiTest
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import app.buddyai.ui.BuddyApp
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.runBlocking
import java.awt.Color
import java.awt.GradientPaint
import java.awt.image.BufferedImage
import java.io.ByteArrayOutputStream
import java.io.File
import java.net.ServerSocket
import java.net.URI
import java.security.MessageDigest
import java.util.Base64
import java.util.concurrent.ConcurrentHashMap
import javax.imageio.ImageIO
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertTrue

/** ใช้แอปจริงกับเซิร์ฟเวอร์ทดสอบของ repo นี้ (โหมดเดโม ไม่ต้องมีคีย์) · ภาพหน้าจออยู่ที่ build/screens */
class FlowTest {
    private class MemoryStorage : Storage {
        val map = ConcurrentHashMap<String, String>()
        override fun read(key: String) = map[key]
        override fun write(key: String, value: String) { map[key] = value }
        override fun remove(key: String) { map.remove(key) }
        override fun keys() = map.keys.toList()
    }
    private class TestPlatform(override val storage: MemoryStorage = MemoryStorage()) : Platform {
        var opened = ""
        override val ads = object : RewardedAds { override suspend fun show(unit: String, userId: String, token: String) = AdResult.Closed }
        override fun sha256(data: ByteArray): ByteArray = MessageDigest.getInstance("SHA-256").digest(data)
        override fun randomBytes(size: Int) = ByteArray(size) { it.toByte() }
        override fun openUrl(url: String) { opened = url }
        override fun share(text: String) = Unit
        override fun copy(text: String) = Unit
        override suspend fun pickImage(maxSide: Int): ByteArray? = null
        override fun exitApp() = Unit
    }

    private val repo = generateSequence(File("").absoluteFile) { it.parentFile }.first { File(it, "scripts/dev-server.mjs").exists() }
    private val db = File.createTempFile("buddy", ".sqlite").also { it.delete() }
    private val port = ServerSocket(0).use { it.localPort }
    private val base = "http://localhost:$port"
    private val server = ProcessBuilder("node", "scripts/dev-server.mjs").directory(repo)
        .apply { environment() += mapOf("PORT" to "$port", "DEV_DB" to db.path, "ADS_PUBLISHER_ID" to "ca-pub-0000000000000000") }
        .redirectErrorStream(true).redirectOutput(File.createTempFile("buddy-server", ".log")).start()
    // เธรดเดียวแยกจากเธรดทดสอบ ซึ่งบล็อกอยู่ใน waitUntil
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default.limitedParallelism(1))
    private var window by mutableStateOf(DpSize(360.dp, 740.dp))

    init {
        val end = System.currentTimeMillis() + 20_000
        while (runCatching { URI("$base/api/health").toURL().readText() }.isFailure) {
            check(server.isAlive && System.currentTimeMillis() < end) { "เซิร์ฟเวอร์ทดสอบไม่ขึ้น" }
            Thread.sleep(200)
        }
        seed()
    }

    /** ฐานข้อมูลใหม่ว่างเปล่า: ให้ผู้ปั้นคนหนึ่งเผยแพร่บัดดี้ไว้ก่อน */
    private fun seed() = runBlocking {
        val api = Api(MemoryStorage(), base = base)
        api.text("POST", "/api/auth/register", obj("username" to "maker", "password" to "longpassword", "displayName" to "ผู้ปั้น"))
        PEOPLE.forEachIndexed { i, (name, job, tagline) ->
            val image = api.send<AppState.Uploaded>("POST", "/api/images", obj("dataUrl" to picture(i))).id.takeIf { i % 3 != 2 }
            val form = BuddyForm(name = name, job = job, tagline = tagline, age = 22 + i, tags = listOf("อบอุ่น", "ชีวิตประจำวัน", "โรแมนติก").take(1 + i % 3), emoji = listOf("🌧️", "🎸", "🍵")[i % 3],
                publicInfo = "$name ทำงานเป็น$job ชอบคุยกับลูกค้าประจำอย่าง {{user}} หลังร้านปิด", personality = "ใจดี ขี้เล่น", scene = "ร้านเล็กๆ ริมถนน ฝนเพิ่งหยุดตก", firstMessage = "*เงยหน้าจากเคาน์เตอร์แล้วยิ้มให้* มาแล้วเหรอ {{user}} วันนี้ฝนตกหนักเลยนะ นั่งพักก่อนสิ",
                visibility = "public", avatar = image, background = image.takeIf { i == 0 }, gallery = listOfNotNull(image?.let { ImageRef(it) }))
            api.text("POST", "/api/lab/buddies", AppJson.encodeToJsonElement(BuddyForm.serializer(), form))
        }
    }

    private fun picture(i: Int): String {
        val img = BufferedImage(480, 600, BufferedImage.TYPE_INT_RGB)
        img.createGraphics().apply {
            paint = GradientPaint(0f, 0f, Color.getHSBColor(i * .17f, .5f, .75f), 480f, 600f, Color.getHSBColor(i * .17f + .2f, .7f, .35f)); fillRect(0, 0, 480, 600)
            color = Color.getHSBColor(i * .17f, .25f, .95f); fillOval(150, 130, 180, 200); fillOval(70, 350, 340, 400)
        }
        val out = ByteArrayOutputStream().also { ImageIO.write(img, "jpg", it) }
        return "data:image/jpeg;base64," + Base64.getEncoder().encodeToString(out.toByteArray())
    }

    @AfterTest fun stop() { scope.cancel(); server.destroy(); server.waitFor(); File(db.parent).listFiles { f -> f.name.startsWith(db.name) }?.forEach { it.delete() } }

    private fun ComposeUiTest.open(state: AppState) = setContent {
        CompositionLocalProvider(LocalDensity provides Density(1.5f)) { Box(Modifier.requiredSize(window).testTag("window")) { BuddyApp(state) } }
    }
    private fun ComposeUiTest.see(text: String) = waitUntil("เห็น \"$text\"", 15_000) { onAllNodesWithText(text, substring = true).fetchSemanticsNodes().isNotEmpty() }
    private fun ComposeUiTest.tap(text: String) { see(text); onAllNodesWithText(text).onFirst().performClick() }
    private fun ComposeUiTest.icon(label: String) = onNodeWithContentDescription(label).performClick()
    private fun ComposeUiTest.type(label: String, text: String) = onNode(hasSetTextAction() and hasText(label)).performTextInput(text)
    private fun ComposeUiTest.shot(name: String) {
        waitForIdle()
        val out = File(repo, "mobile/shared/build/screens/$name.png").apply { parentFile.mkdirs() }
        ImageIO.write(onNodeWithTag("window").captureToImage().toAwtImage(), "png", out)
    }
    /** หน้าเดียวกันบนจอทุกแบบ */
    private fun ComposeUiTest.everySize(name: String) {
        for ((tag, s) in SIZES) { window = s; shot("$name-$tag") }
        window = SIZES[1].second; waitForIdle()
    }

    @Test fun wholeApp() = runDesktopComposeUiTest(1920, 1290) {
        val platform = TestPlatform()
        var state = AppState(platform, Api(platform.storage, base = base), scope)
        open(state)
        shot("gate")
        tap("ฉันอายุ 18 ปีขึ้นไป เข้าสู่แอป")
        waitUntil("บัดดี้โหลด", 15_000) { state.buddies.size == PEOPLE.size && !state.loading }
        everySize("home-guest")

        // แตะทักโดยยังไม่ล็อกอิน → สมัคร → กลับมาเปิดแชทให้เอง
        val b = state.buddies.first()
        tap(b.name)
        see("รีวิวจากผู้เล่น")
        everySize("buddy")
        tap("ทัก ${b.name}")
        tap("ยังไม่มีบัญชี สมัครสมาชิก")
        type("ชื่อผู้ใช้", "tester_1"); type("ชื่อของคุณในเรื่อง", "แพร"); type("รหัสผ่าน", "longpassword")
        shot("register")
        onNodeWithText("สมัครและเริ่มคุย").performScrollTo().performClick()
        waitUntil("เข้าห้องแชท", 15_000) { state.room?.chat != null }
        val room = state.room!!

        // ส่งข้อความ ได้คำตอบแบบไหล ลบแท็กความสัมพันธ์ออก และบัดดี้เรียกชื่อผู้เล่น
        type("พิมพ์ข้อความ", "*โบกมือ* \"สวัสดี\" วันนี้เป็นไงบ้าง")
        icon("ส่งข้อความ")
        waitUntil("ได้คำตอบ", 30_000) { !room.sending && room.chat!!.messages.size == 3 }
        assertEquals(null, room.error)
        assertTrue(room.chat!!.messages.last().role != "user")
        assertEquals(0, onAllNodesWithText("[rel", substring = true).fetchSemanticsNodes().size)
        everySize("room")

        // ถาดเครื่องมือกางและหุบได้
        icon("เครื่องมือ"); see("คิดคำตอบ"); shot("tools")
        icon("ปิดเครื่องมือ"); waitUntil("ถาดหุบ", 5_000) { onAllNodesWithText("คิดคำตอบ").fetchSemanticsNodes().isEmpty() }

        tap("ตอบใหม่")
        waitUntil("ตอบใหม่เสร็จ", 30_000) { !room.sending }
        assertEquals(3, room.chat!!.messages.size)
        tap("เล่าต่อ")
        waitUntil("เล่าต่อเสร็จ", 30_000) { !room.sending && room.chat!!.messages.size == 4 }

        // แก้ข้อความตัวเองแล้วให้ตอบใหม่: ข้อความหลังจากนั้นหายไป
        runOnIdle { room.editing = room.chat!!.messages[1] }
        shot("edit")
        runOnIdle { room.saveEdit("ฝนตกแล้ว", true) }
        waitUntil("แก้แล้วตอบใหม่เสร็จ", 30_000) { !room.sending && room.chat!!.messages.size == 3 }
        assertEquals("ฝนตกแล้ว", room.chat!!.messages[1].content)
        assertEquals(null, room.error)

        icon("เมนูแชท"); shot("room-menu")
        tap("ระดับการคุย"); tap("พายุอารมณ์")
        waitUntil("เปลี่ยนระดับ", 10_000) { state.levelOf(b.id) == 3 }
        icon("ให้ของขวัญ"); see("ความสนิท"); shot("gift"); runOnIdle { state.back() }
        icon("เมนูแชท"); tap("สิ่งที่บัดดี้จำได้"); see("เรื่องราวในแชทนี้"); runOnIdle { state.back() }

        // รายงานข้อความของ AI
        val bad = room.chat!!.messages.last { !it.mine }.id
        runOnIdle { room.selected = setOf(bad) }; shot("select")
        icon("รายงานข้อความ AI"); see("ทีมงานจะเข้ามาตรวจ")
        type("เหตุผล", "ไม่เหมาะสม"); shot("report-message"); tap("ส่งรายงาน")
        waitUntil("ส่งรายงาน", 10_000) { state.sheet == null }; see("ส่งรายงานแล้ว")

        // ลบข้อความล่าสุด
        runOnIdle { room.selected = setOf(room.chat!!.messages.last().id); room.deleteSelected() }
        waitUntil("ลบแล้ว", 10_000) { room.chat!!.messages.size == 2 && room.selected.isEmpty() }
        see("ให้ ${b.name} ตอบ"); shot("waiting")

        // สำเนาแชทอยู่ในเครื่อง: เปิดแอปใหม่ตอนไม่มีเน็ตก็ยังอ่านได้
        val offline = AppState(TestPlatform(MemoryStorage().apply { map.putAll(platform.storage.map) }), Api(MemoryStorage(), base = "http://localhost:1"), scope)
        assertEquals("tester_1", offline.me?.username)
        assertEquals(2, RoomState(offline, room.id).chat?.messages?.size)

        // กลับหน้าหลัก: รายการแชท เหรียญ โปรไฟล์
        runOnIdle { state.back() }; runOnIdle { state.back() }
        assertTrue(state.stack.isEmpty())
        runOnIdle { state.go(Tab.Chats) }
        see("แตะค้างที่แชทเพื่อลบ"); everySize("chats")
        runOnIdle { state.go(Tab.Home) }
        onNodeWithContentDescription("เหรียญ", substring = true).performClick()
        see("ดูโฆษณารับ"); everySize("coins")
        val coins = state.me!!.wallet!!.coins
        tap("เช็กอินวันนี้")
        waitUntil("เช็กอินแล้ว", 10_000) { state.me!!.wallet!!.checkedIn }
        assertTrue(state.me!!.wallet!!.coins > coins)
        see("วันนี้เช็กอินแล้ว")
        runOnIdle { state.push(Screen.CoinLog) }; see("ได้รับทั้งหมด"); shot("coin-log"); runOnIdle { state.back() }

        runOnIdle { state.go(Tab.Profile) }; see("ตัวตนของฉัน"); everySize("profile")
        onNodeWithText("เพิ่มตัวตน").performScrollTo().performClick()
        type("ชื่อ", "ลิน"); onNodeWithText("บันทึก").performScrollTo().performClick()
        see("ลิน")
        icon("การตั้งค่า"); see("บัญชีในเครื่องนี้"); everySize("settings"); runOnIdle { state.back() }

        // ปั้นบัดดี้: เก็บแบบร่าง เปิดแก้ต่อ แล้วบันทึกจริง
        runOnIdle { state.go(Tab.Lab) }; tap("ปั้นบัดดี้ใหม่")
        type("ชื่อบัดดี้ *", "มะลิทดสอบ")
        everySize("editor")
        runOnIdle { state.back() }; see("ยังไม่ได้บันทึก"); tap("ยกเลิก")
        onNodeWithText("เก็บเป็นแบบร่าง").performScrollTo().performClick()
        waitUntil("เก็บแบบร่าง", 15_000) { state.buddies.any { it.mine && it.status == "draft" } }
        tap("มะลิทดสอบ")
        waitUntil("เปิดแบบร่าง", 10_000) { onAllNodesWithText("อายุ *").fetchSemanticsNodes().isNotEmpty() }
        type("อายุ *", "25"); type("อาชีพ *", "นักเขียน"); type("ข้อมูลสาธารณะ *", "ทดสอบ"); type("นิสัยใจคอ *", "ใจดี"); type("ข้อความแรก *", "*ยิ้ม* สวัสดี {{user}}")
        onNodeWithText("บันทึกบัดดี้").performScrollTo().performClick()
        waitUntil("บันทึกจริง", 15_000) { state.buddies.any { it.mine && it.status != "draft" && it.age == 25 } }
        runOnIdle { state.go(Tab.Lab) }; shot("lab")

        // แท็บเล็ต: รายการกับห้องแชทอยู่คู่กัน
        window = SIZES.last().second
        runOnIdle { state.go(Tab.Chats) }; see("เลือกแชทที่อยากคุยต่อ"); shot("tablet-pick")

        // ออกจากระบบ: สำเนาแชทต้องไม่เหลือในเครื่อง
        runOnIdle { state.signOut() }
        waitUntil("ออกจากระบบ", 10_000) { state.me == null && state.chats.isEmpty() }
        assertTrue(platform.storage.keys().none { it.startsWith(AppState.CACHE + "chat") || it == AppState.CACHE + "me" })
    }

    @Test fun deleteAccount() = runDesktopComposeUiTest(800, 1290) {
        val platform = TestPlatform()
        val state = AppState(platform, Api(platform.storage, base = base), scope)
        open(state)
        runOnIdle { state.acceptGate(); state.run { state.signIn(true, "leaver", "longpassword", "ฝน") } }
        waitUntil("สมัครแล้ว", 15_000) { state.me?.username == "leaver" }
        runOnIdle { state.go(Tab.Profile); state.push(Screen.Settings) }
        onNodeWithText("ลบบัญชีถาวร").performScrollTo().performClick()
        see("กู้คืนไม่ได้"); shot("delete-account")
        // รหัสผิด: บัญชียังอยู่และบอกเหตุผล
        type("รหัสผ่านของบัญชีนี้", "wrongpassword")
        onAllNodesWithText("ลบบัญชีถาวร").onLast().performScrollTo().performClick()
        see("รหัสผ่านไม่ถูกต้อง"); shot("delete-account-wrong")
        assertEquals("leaver", state.me?.username)
        onNode(hasSetTextAction() and hasText("รหัสผ่านของบัญชีนี้")).performTextReplacement("longpassword")
        onAllNodesWithText("ลบบัญชีถาวร").onLast().performScrollTo().performClick()
        waitUntil("ลบแล้ว", 10_000) { state.me == null }
        assertTrue(state.stack.isEmpty() && state.sheet == null)
        assertTrue(platform.storage.keys().none { it == AppState.CACHE + "me" })
        // เข้าด้วยบัญชีเดิมไม่ได้แล้ว
        runOnIdle { state.run(onError = { state.authError = it.message }) { state.signIn(false, "leaver", "longpassword", "") } }
        waitUntil("เข้าไม่ได้", 10_000) { state.authError != null }
    }

    @Test fun googleLoginAndErrors() = runDesktopComposeUiTest(800, 1200) {
        val platform = TestPlatform()
        val state = AppState(platform, Api(platform.storage, base = base), scope)
        open(state)
        runOnIdle { state.acceptGate(); state.googleSignIn() }
        assertTrue(Regex("$base/api/auth/google\\?app=[A-Za-z0-9_-]{43}").matches(platform.opened))
        // รหัสปลอมเข้าไม่ได้ และลิงก์เดิมใช้ซ้ำไม่ได้
        runOnIdle { state.onLink("app.buddyai.chat://login?code=" + "a".repeat(43)) }
        waitUntil("แจ้งว่าเข้าไม่ได้", 10_000) { state.authError != null }
        assertEquals(null, state.me)
        runOnIdle { state.authError = null; state.onLink("app.buddyai.chat://login?error=x") }
        assertEquals(null, state.authError)

        runOnIdle { state.askLogin() }
        type("ชื่อผู้ใช้", "nobody"); type("รหัสผ่าน", "wrongpassword")
        onAllNodesWithText("เข้าสู่ระบบ").fetchSemanticsNodes()
        runOnIdle { state.run(onError = { state.authError = it.message }) { state.signIn(false, "nobody", "wrongpassword", "") } }
        waitUntil("รหัสผิด", 10_000) { state.authError != null }
        assertNotNull(state.authError)
    }

    private companion object {
        val PEOPLE = listOf(
            Triple("มะลิ", "เจ้าของร้านกาแฟ", "ฝนตกทีไร คิดถึงเธอทุกที"), Triple("ภูผา", "มือกีตาร์", "เล่นเพลงนี้ให้ฟังคนแรก"), Triple("ชาเย็น", "พนักงานร้านชา", "หวานน้อยหรือหวานเหมือนเดิม"),
            Triple("ไอริณ", "บรรณาธิการนิยาย", "อ่านใจคนเก่งกว่าอ่านต้นฉบับ"), Triple("ธีร์", "หมอกะดึก", "ดึกแล้วทำไมยังไม่นอน {{user}}"),
        )
        val SIZES = listOf(
            "tiny" to DpSize(320.dp, 568.dp), "phone" to DpSize(393.dp, 851.dp), "landscape" to DpSize(740.dp, 340.dp),
            "tablet" to DpSize(800.dp, 860.dp), "wide" to DpSize(1280.dp, 800.dp),
        )
    }
}
