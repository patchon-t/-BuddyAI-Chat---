@file:OptIn(ExperimentalTestApi::class)

package app.buddyai

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.requiredSize
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.toAwtImage
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.captureToImage
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.hasScrollToNodeAction
import androidx.compose.ui.test.performScrollToNode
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
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.runDesktopComposeUiTest
import androidx.compose.ui.test.swipe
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
    private fun ComposeUiTest.see(text: String) = try { waitUntil("เห็น \"$text\"", 15_000) { onAllNodesWithText(text, substring = true).fetchSemanticsNodes().isNotEmpty() } } catch (e: Throwable) { runCatching { shot("fail") }; throw e }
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
        tap("ทักบัดดี้ (เริ่มแชท)")
        tap("ยังไม่มีบัญชี สมัครสมาชิก")
        type("ชื่อผู้ใช้", "tester_1"); type("ชื่อของคุณในเรื่อง", "แพร"); type("รหัสผ่าน", "longpassword")
        shot("register")
        onNodeWithText("สมัครและเริ่มคุย").performScrollTo().performClick()
        waitUntil("เข้าห้องแชท", 15_000) { state.room?.chat != null }
        val room = state.room!!
        // บัดดี้ที่ยังไม่เคยเลือกระดับ: ถามก่อนหนึ่งครั้ง
        see("ใช้ค่าเริ่มต้นของบัญชี"); shot("level-first"); onNodeWithText("ระดับ 1 · หวานละมุน").performClick()
        waitUntil("ตั้งระดับ", 10_000) { state.levels[b.id] == 1 && state.sheet == null }

        // ส่งข้อความ ได้คำตอบแบบไหล ลบแท็กความสัมพันธ์ออก และบัดดี้เรียกชื่อผู้เล่น
        type("พิมพ์ข้อความ…", "*โบกมือ* \"สวัสดี\" วันนี้เป็นไงบ้าง")
        icon("ส่งข้อความ")
        waitUntil("ได้คำตอบ", 30_000) { !room.sending && room.chat!!.messages.size == 3 }
        assertEquals(null, room.error)
        assertTrue(room.chat!!.messages.last().role != "user")
        assertEquals(0, onAllNodesWithText("[rel", substring = true).fetchSemanticsNodes().size)
        everySize("room")

        // ถาดเครื่องมือกางและหุบได้
        icon("เครื่องมือ"); see("ช่วยคิดคำตอบ"); see("ฟรี 3/3"); shot("tools")
        icon("ปิดเครื่องมือ"); waitUntil("ถาดหุบ", 5_000) { onAllNodesWithText("ช่วยคิดคำตอบ").fetchSemanticsNodes().isEmpty() }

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

        onNodeWithText("หวานละมุน").performClick(); see("ตั้งแยกได้ทุกบัดดี้"); shot("level"); onNodeWithText("ระดับ 3 · พายุอารมณ์").performClick()
        waitUntil("เปลี่ยนระดับ", 10_000) { state.levelOf(b.id) == 3 && state.sheet == null }
        icon("ให้ของขวัญ"); see("ความสนิท +"); shot("gift"); runOnIdle { state.back() }
        onNodeWithContentDescription("ความสัมพันธ์", substring = true).performClick(); see("ศัตรูคู่แค้น"); shot("bond"); runOnIdle { state.back() }

        // ปุ่มลัด: ใส่ดอกจันคู่แล้วพิมพ์ต่อตรงกลางได้เลย
        onNodeWithText("การกระทำ").performClick(); waitUntil("ใส่ดอกจัน", 5_000) { room.draft == "**" }
        onNode(hasSetTextAction()).performTextInput("ยิ้ม"); waitForIdle(); assertEquals("*ยิ้ม*", room.draft)
        runOnIdle { room.draft = "" }

        // คำสั่งลัด: เพิ่มแล้วเป็นปุ่มเหนือช่องพิมพ์
        icon("เครื่องมือ"); tap("คำสั่งลัด"); waitForIdle(); tap("สร้างคำสั่งลัด")
        type("ชื่อปุ่ม เช่น กอด", "กอด"); type("ข้อความ", "*กอด {{char}}*")
        onNodeWithText("เพิ่มคำสั่งลัด").performScrollTo().performClick()
        waitUntil("มีคำสั่งลัด", 10_000) { state.shortcuts.shortcuts.size == 1 }; shot("shortcuts")
        runOnIdle { state.back(); room.useShortcut(state.shortcuts.shortcuts[0]) }
        assertEquals("*กอด ${b.name}*", room.draft); shot("quick"); runOnIdle { room.draft = "" }

        // กระเป๋าบัดดี้: มีเหรียญไม่พอบอกตรงๆ
        icon("เครื่องมือ"); tap("กระเป๋าบัดดี้"); see("ส่องกระเป๋า"); onNodeWithText("ส่องกระเป๋า (", substring = true).performClick()
        see("ต้องใช้"); shot("peek"); runOnIdle { state.back() }
        icon("เครื่องมือ"); tap("รายงานปัญหา"); type("เจอปัญหาอะไร", "ทดสอบส่งรายงาน"); shot("bug"); tap("ส่งรายงาน")
        waitUntil("ส่งแล้ว", 10_000) { state.sheet == null }
        onNodeWithText("เล่นเป็น", substring = true).performClick(); see("ไม่ใช้ตัวตน"); shot("persona-switch"); runOnIdle { state.back() }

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
        manyThreads(state, b, room.id)
        runOnIdle { state.go(Tab.Home) }
        onNodeWithContentDescription("เหรียญ", substring = true).performClick()
        see("ดูโฆษณารับ"); everySize("coins")
        val coins = state.me!!.wallet!!.coins
        tap("เช็กอินวันนี้")
        waitUntil("เช็กอินแล้ว", 10_000) { state.me!!.wallet!!.checkedIn }
        assertTrue(state.me!!.wallet!!.coins > coins)
        see("วันนี้เช็กอินแล้ว")
        runOnIdle { state.push(Screen.CoinLog) }; see("ได้รับทั้งหมด"); shot("coin-log"); runOnIdle { state.back() }

        runOnIdle { state.go(Tab.Profile) }; see("บัดดี้ที่ฉันปั้น"); everySize("profile")
        tap("แก้ไขโปรไฟล์"); see("ลายปก"); shot("profile-edit")
        onNodeWithContentDescription("สีม่วง").performScrollTo().performClick(); onNodeWithText("แสงเหนือ").performScrollTo().performClick(); onNodeWithText("เรืองแสง").performScrollTo().performClick()
        onNodeWithText("บันทึก").performScrollTo().performClick()
        waitUntil("บันทึกโปรไฟล์", 10_000) { state.sheet == null && state.profile!!.run { color == "violet" && banner == "aurora" && frame == "glow" } }; shot("profile-aurora")
        icon("การตั้งค่า"); see("ตัวตนของฉัน"); onNodeWithText("เพิ่มตัวตน").performScrollTo().performClick()
        type("ชื่อ", "ลิน"); onNodeWithText("บันทึก").performScrollTo().performClick()
        see("ลิน")
        see("บัญชีในเครื่องนี้"); everySize("settings"); runOnIdle { state.back() }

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
        runOnIdle { state.go(Tab.Lab) }; see("บัดดี้ของฉัน"); everySize("lab")
        runOnIdle { state.go(Tab.Home) }; everySize("home"); onNodeWithText("ลานบัดดี้", useUnmergedTree = true)
        runOnIdle { state.go(Tab.Lab) }

        // มีเหรียญแล้ว: ส่องกระเป๋าได้จริง หักเหรียญครั้งเดียว และเก็บไว้ในประวัติ
        runOnIdle { state.openRoom(state.chats.first().id) }; waitUntil("เปิดห้อง", 10_000) { state.room?.chat != null }
        icon("เครื่องมือ"); tap("กระเป๋าบัดดี้"); see("ส่องกระเป๋า (10 เหรียญ)"); tap("ส่องกระเป๋า (10 เหรียญ)")
        see("ยอดเงินคงเหลือ"); see("ส่องใหม่ (10 เหรียญ)"); shot("peek-done"); assertEquals(coins, state.me!!.wallet!!.coins)
        runOnIdle { state.back() }; runOnIdle { state.back() }

        // แท็บเล็ต: รายการกับห้องแชทอยู่คู่กัน
        window = SIZES.last().second
        runOnIdle { state.go(Tab.Chats) }; see("เลือกแชทที่อยากคุยต่อ"); shot("tablet-pick")

        // ออกจากระบบ: สำเนาแชทต้องไม่เหลือในเครื่อง
        runOnIdle { state.signOut() }
        waitUntil("ออกจากระบบ", 10_000) { state.me == null && state.chats.isEmpty() }
        assertTrue(platform.storage.keys().none { it.startsWith(AppState.CACHE + "chat") || it == AppState.CACHE + "me" })
    }

    /** หลายแชทกับบัดดี้ตัวเดียวรวมเป็นแถวเดียว สลับและลบทีละแชทได้จากแผ่นแชททั้งหมด */
    private fun ComposeUiTest.manyThreads(state: AppState, b: Buddy, first: String) {
        val other = state.buddies.first { it.id != b.id }
        for (id in listOf(b.id, b.id, other.id)) { val n = state.chats.size; runOnIdle { state.startChat(id) }; waitUntil("เริ่มแชท", 15_000) { state.chats.size == n + 1 && state.room?.chat != null } }
        waitUntil("ถามระดับของบัดดี้ใหม่", 10_000) { state.sheet != null }
        see("เลือกบรรยากาศ"); onNodeWithText("ใช้ค่าเริ่มต้นของบัญชี", substring = true).performScrollTo().performClick()
        waitUntil("ใช้ค่าเริ่มต้น", 5_000) { state.sheet == null && other.id !in state.levels }

        runOnIdle { state.go(Tab.Chats) }
        see("3 แชท"); assertEquals(1, onAllNodesWithText(b.name).fetchSemanticsNodes().size); assertEquals(1, onAllNodesWithText(other.name).fetchSemanticsNodes().size)
        everySize("chats")
        val latest = state.chats.first { it.buddyId == b.id }.id
        tap(b.name); waitUntil("เปิดแชทล่าสุด", 10_000) { state.room?.id == latest && state.room?.chat != null }
        icon("แชททั้งหมดกับบัดดี้ตัวนี้"); see("แชทที่ 3 · กำลังคุยอยู่"); everySize("threads")
        tap("แชทที่ 1"); waitUntil("สลับไปแชทแรก", 10_000) { state.room?.id == first && state.sheet == null }
        // ลบแชทที่เปิดอยู่: ไปแชทถัดไปกับบัดดี้ตัวเดิม
        icon("แชททั้งหมดกับบัดดี้ตัวนี้"); icon("ลบแชทที่ 1"); tap("ลบแชท")
        waitUntil("ลบแล้วไปแชทถัดไป", 10_000) { state.room?.id == latest && state.chats.count { it.buddyId == b.id } == 2 }
        icon("แชททั้งหมดกับบัดดี้ตัวนี้"); tap("สิ่งที่ ${b.name} จำได้"); see("เรื่องราวในแชทนี้"); runOnIdle { state.back() }
        runOnIdle { state.go(Tab.Chats) }; see("2 แชท")
        runOnIdle { state.go(Tab.Home) }
        see("เลือกคนที่อยากคุยด้วยวันนี้"); waitForIdle()
        onAllNodes(hasScrollToNodeAction()).onLast().performScrollToNode(hasText("อันดับประจำสัปดาห์"))
        tap("อันดับประจำสัปดาห์"); see("บัดดี้มาแรง"); shot("board"); runOnIdle { state.back() }
    }

    /** ปัดด้วยนิ้ว ตำแหน่งเป็นสัดส่วนของหน้าต่าง */
    private fun ComposeUiTest.drag(x1: Float, y1: Float, x2: Float, y2: Float, ms: Long = 250) {
        onNodeWithTag("window").performTouchInput { swipe(Offset(width * x1, height * y1), Offset(width * x2, height * y2), ms) }
        waitForIdle()
    }
    /** ลากค้างไว้แล้วถ่ายภาพ ก่อนปล่อยนิ้ว */
    private fun ComposeUiTest.dragShot(name: String, x1: Float, y1: Float, x2: Float, y2: Float) {
        onNodeWithTag("window").performTouchInput { down(Offset(width * x1, height * y1)); for (i in 1..12) moveTo(Offset(width * (x1 + (x2 - x1) * i / 12), height * (y1 + (y2 - y1) * i / 12)), 16) }
        shot(name)
        onNodeWithTag("window").performTouchInput { up() }
        waitForIdle()
    }

    @Test fun swipes() = runDesktopComposeUiTest(800, 1290) {
        val platform = TestPlatform()
        val state = AppState(platform, Api(platform.storage, base = base), scope)
        window = SIZES[1].second
        open(state)
        runOnIdle { state.acceptGate(); state.run { state.signIn(true, "swiper", "longpassword", "ฟ้า") } }
        waitUntil("พร้อม", 15_000) { state.me != null && state.buddies.size == PEOPLE.size && !state.loading }
        see(state.buddies.first().name)

        // เมนูหลัก: หน้าเลื่อนตามนิ้ว สุดท้ายแล้วไม่ไปต่อ ลากสั้นๆ แล้วเด้งกลับ
        dragShot("swipe-tabs", .85f, .6f, .3f, .6f); assertEquals(Tab.Chats, state.tab)
        drag(.6f, .6f, .45f, .6f, 900); assertEquals(Tab.Chats, state.tab)
        drag(.85f, .6f, .2f, .6f); assertEquals(Tab.Lab, state.tab)
        drag(.85f, .6f, .2f, .6f); assertEquals(Tab.Profile, state.tab); see("บัดดี้ที่ฉันปั้น")
        drag(.85f, .6f, .2f, .6f); assertEquals(Tab.Profile, state.tab)
        drag(.2f, .6f, .85f, .6f); assertEquals(Tab.Lab, state.tab)
        // แตะเมนูทีละปุ่มแล้วหน้าตามไปด้วย และแตะรัวๆ ไปจบที่ปุ่มสุดท้าย
        for ((tab, text) in listOf(Tab.Chats to "ยังไม่มีแชท", Tab.Home to "เลือกคนที่อยากคุยด้วยวันนี้", Tab.Profile to "บัดดี้ที่ฉันปั้น", Tab.Lab to "บัดดี้ของฉัน", Tab.Home to "เลือกคนที่อยากคุยด้วยวันนี้")) { runOnIdle { state.go(tab) }; see(text) }
        runOnIdle { state.go(Tab.Lab) }; waitForIdle()
        runOnUiThread { state.go(Tab.Profile) }; mainClock.advanceTimeBy(80); runOnUiThread { state.go(Tab.Home) }; waitForIdle()
        assertEquals(Tab.Home, state.tab); see("เลือกคนที่อยากคุยด้วยวันนี้")
        // เลื่อนขึ้นลง และแถบที่เลื่อนข้างได้ ไม่เปลี่ยนเมนู
        drag(.5f, .8f, .52f, .4f); assertEquals(Tab.Home, state.tab)
        drag(.5f, .3f, .52f, .8f); assertEquals(Tab.Home, state.tab)
        onNodeWithText("ยอดนิยม").performTouchInput { swipe(center, center - Offset(220f, 0f), 250) }; waitForIdle(); assertEquals(Tab.Home, state.tab)

        // หน้าบัดดี้: ลากสั้นๆ อยู่ที่เดิม ลากไกลกลับหน้าเดิม
        val b = state.buddies.first()
        runOnIdle { state.push(Screen.Buddy(b.id)) }; see("รีวิวจากผู้เล่น")
        drag(.3f, .6f, .45f, .6f, 900); assertEquals(1, state.stack.size); see("รีวิวจากผู้เล่น")
        dragShot("swipe-buddy", .2f, .6f, .75f, .6f)
        assertTrue(state.stack.isEmpty()); assertEquals(Tab.Home, state.tab); see("เลือกคนที่อยากคุยด้วยวันนี้")
        assertEquals(0, onAllNodesWithText("รีวิวจากผู้เล่น").fetchSemanticsNodes().size)
        // ปัดกลับแล้วเปิดใหม่ได้ตามปกติ และปุ่มกลับยังใช้ได้
        runOnIdle { state.push(Screen.Buddy(b.id)) }; see("รีวิวจากผู้เล่น"); icon("ย้อนกลับ"); waitForIdle(); assertTrue(state.stack.isEmpty())

        // แผ่นเมนู: ดึงลงจากตรงไหนของแผ่นก็ปิด ดึงนิดเดียวเด้งกลับ
        runOnIdle { state.startChat(b.id) }
        waitUntil("เข้าห้องและถามระดับ", 15_000) { state.room?.chat != null && state.sheet != null }; see("ใช้ค่าเริ่มต้นของบัญชี")
        drag(.5f, .8f, .5f, .85f, 600); assertNotNull(state.sheet)
        dragShot("swipe-sheet", .5f, .7f, .5f, .92f); assertEquals(null, state.sheet)

        // ห้องแชท: กำลังเลือกข้อความอยู่ปัดไม่ออก ปกติปัดแล้วกลับไปรายการ
        val room = state.room!!
        runOnIdle { room.selected = setOf(room.chat!!.messages.first().id) }; drag(.2f, .4f, .85f, .4f); assertEquals(1, state.stack.size)
        runOnIdle { room.selected = emptySet() }; waitForIdle()
        dragShot("swipe-room", .2f, .4f, .75f, .4f); assertTrue(state.stack.isEmpty()); assertEquals(null, state.room)

        // ห้องแชทที่เปิดจากหน้าบัดดี้: กลับทีละชั้น
        runOnIdle { state.push(Screen.Buddy(b.id)); state.openRoom(state.chats.first().id) }; waitUntil("เปิดห้อง", 10_000) { state.room?.chat != null }; waitForIdle()
        drag(.2f, .4f, .85f, .4f); assertEquals(listOf<Screen>(Screen.Buddy(b.id)), state.stack.toList()); see("รีวิวจากผู้เล่น")
        drag(.2f, .6f, .85f, .6f); assertTrue(state.stack.isEmpty())

        runOnIdle { state.go(Tab.Profile); state.push(Screen.Settings) }; see("บัญชีในเครื่องนี้")
        drag(.2f, .6f, .85f, .6f); assertTrue(state.stack.isEmpty()); assertEquals(Tab.Profile, state.tab); see("บัดดี้ที่ฉันปั้น")
        // ฟอร์มปั้นบัดดี้ปัดกลับไม่ได้ กันของที่กรอกค้างหาย
        runOnIdle { state.go(Tab.Lab); state.push(Screen.Editor(null)) }; see("ชื่อบัดดี้ *")
        drag(.2f, .6f, .85f, .6f); assertEquals(1, state.stack.size)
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
