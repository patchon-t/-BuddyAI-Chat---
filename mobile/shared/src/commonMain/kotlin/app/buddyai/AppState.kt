package app.buddyai

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import io.ktor.http.Url
import io.ktor.http.encodeURLQueryComponent
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlin.io.encoding.Base64
import kotlin.time.Clock

enum class Tab { Home, Chats, Lab, Profile }

sealed interface Screen {
    data class Buddy(val id: String) : Screen
    data class Room(val id: String) : Screen
    data class Editor(val id: String?) : Screen
    data object Settings : Screen
    data object CoinLog : Screen
}

class LevelInfo(val icon: String, val name: String, val desc: String)
val LEVELS = listOf(
    LevelInfo("drop", "หวานละมุน", "อบอุ่น อ่อนโยน สบายใจ"),
    LevelInfo("flame", "เผ็ดร้อน", "หยอก แซว หึง ดราม่า"),
    LevelInfo("wind", "พายุอารมณ์", "ความลับ หักมุม อารมณ์แรง"),
    LevelInfo("bolt", "โซนอันตราย", "ระทึกสุดขั้ว มืดหม่น ลุ้นตลอด"),
)

/** สถานะทั้งหมดของแอป อยู่นอกหน้าจอ จึงไม่หายตอนหมุนเครื่องหรือปรับขนาดหน้าต่าง */
class AppState(val platform: Platform, val api: Api, val scope: CoroutineScope) {
    private val storage = platform.storage

    var gateOpen by mutableStateOf(storage.read(GATE) == null); private set
    var me by mutableStateOf<User?>(null); private set
    var server by mutableStateOf(ServerStatus()); private set
    var buddies by mutableStateOf<List<Buddy>>(emptyList()); private set
    var chats by mutableStateOf<List<Chat>>(emptyList()); private set
    var news by mutableStateOf<List<Announcement>>(emptyList()); private set
    val levels = mutableStateMapOf<String, Int>()
    /** รู้แล้วว่าแต่ละบัดดี้ตั้งระดับไว้เท่าไหร่: ก่อนหน้านี้ยังไม่ถามระดับซ้ำ */
    var levelsLoaded by mutableStateOf(false); private set
    var personas by mutableStateOf<Personas?>(null); private set
    var shortcuts by mutableStateOf(Shortcuts()); private set
    var loading by mutableStateOf(false); private set
    var loadError by mutableStateOf<String?>(null); private set
    var profile by mutableStateOf<Profile?>(null); private set

    var tab by mutableStateOf(Tab.Home); private set
    val stack = mutableStateListOf<Screen>()
    var room by mutableStateOf<RoomState?>(null); private set

    var toast by mutableStateOf<String?>(null); private set
    var sheet by mutableStateOf<(@Composable () -> Unit)?>(null)
    var confirm by mutableStateOf<Confirm?>(null)
    /** ฟอร์มที่กรอกค้างไว้: ถามก่อนย้อนกลับ */
    var guardBack: (() -> Boolean)? = null
    var authOpen by mutableStateOf(false)
    var authError by mutableStateOf<String?>(null)
    private var afterLogin: (() -> Unit)? = null
    private var toastJob: Job? = null

    class Confirm(val title: String, val text: String, val action: String, val danger: Boolean = false, val onOk: () -> Unit)

    val now get() = Clock.System.now().toEpochMilliseconds()

    /* ---------- เริ่มแอป ---------- */

    init {
        // แสดงของที่เก็บไว้ในเครื่องก่อน แล้วค่อยถามเซิร์ฟเวอร์
        me = cached<User>("me")
        buddies = cached<Buddies>("buddies")?.buddies.orEmpty()
        chats = cached<Chats>("chats")?.chats.orEmpty()
        refresh()
    }

    fun acceptGate() { storage.write(GATE, "1"); gateOpen = false }

    fun refresh() {
        if (loading) return
        loading = true
        scope.launch {
            try {
                val status = async { runCatching { api.get<ServerStatus>("/api/status?admob=${platform.ads?.appId.orEmpty().encodeURLQueryComponent()}") }.getOrNull() }
                val ann = async { runCatching { api.get<Announcements>("/api/announcements").announcements }.getOrNull() }
                loadMe()
                loadBuddies()
                if (me != null) loadMine()
                status.await()?.let { server = it }
                ann.await()?.let { list -> news = list.filter { it.id !in hiddenNews() } }
                loadError = null
            } catch (e: ApiError) {
                loadError = e.message
            } finally { loading = false }
        }
    }

    private var meAsk = 0
    private suspend fun loadMe() {
        val ask = ++meAsk
        val user = AppJson.parseToJsonElement(api.text("GET", "/api/me")).jsonObject["user"]
        if (ask != meAsk) return // มีคำขอที่ใหม่กว่า (เช่น เพิ่งล็อกอินเสร็จ) คำตอบนี้เก่าไปแล้ว
        val next = if (user is JsonObject) AppJson.decodeFromString<User>(user.toString()) else null
        if (next?.id != me?.id) forgetCache()
        me = next
        next?.let { cache("me", it) }
    }

    private suspend fun loadBuddies() {
        val res = api.get<Buddies>("/api/buddies")
        buddies = res.buddies
        cache("buddies", res)
    }

    private suspend fun loadMine() {
        loadChats()
        val res = AppJson.parseToJsonElement(api.text("GET", "/api/buddy-levels")).jsonObject["levels"]?.jsonObject.orEmpty()
        levels.clear()
        res.forEach { (k, v) -> v.jsonPrimitive.contentOrNull?.toIntOrNull()?.let { levels[k] = it } }
        levelsLoaded = true
        loadExtras()
        loadProfile()
    }

    /** ตัวตนและคำสั่งลัด ใช้ที่แถบปุ่มในห้องแชท โหลดไม่ได้ก็ยังคุยได้ */
    private suspend fun loadExtras() = coroutineScope {
        val p = async { runCatching { api.get<Personas>("/api/personas") }.getOrNull() }
        val s = async { runCatching { api.get<Shortcuts>("/api/shortcuts") }.getOrNull() }
        p.await()?.let { personas = it }
        s.await()?.let { shortcuts = it }
    }
    /** คำตอบหลังแก้ตัวตนไม่มีจำนวนสูงสุดมาด้วย ใช้ค่าเดิม */
    fun showPersonas(p: Personas) { personas = p.copy(max = personas?.max ?: 3) }
    suspend fun loadShortcuts() { shortcuts = api.get("/api/shortcuts") }

    suspend fun loadChats() {
        val res = api.get<Chats>("/api/chats")
        chats = res.chats
        cache("chats", res)
        // แชทที่ลบจากที่อื่นแล้ว ไม่เก็บสำเนาไว้ (เซิร์ฟเวอร์ส่งมาไม่เกิน 100 แชท ถ้าครบ อาจมีแชทเก่ากว่านั้นอีก)
        if (res.chats.size < 100) {
            val keep = res.chats.map { CACHE + "chat_" + it.id }.toSet()
            storage.keys().filter { it.startsWith(CACHE + "chat_") && it !in keep }.forEach(storage::remove)
        }
    }

    suspend fun loadProfile() {
        val name = me?.username ?: return
        profile = api.get<ProfileBox>("/api/users/$name").profile
    }
    @kotlinx.serialization.Serializable private data class ProfileBox(val profile: Profile)

    /* ---------- สำเนาในเครื่อง ---------- */

    internal inline fun <reified T> cached(key: String): T? =
        readCache(key)?.let { runCatching { AppJson.decodeFromString<T>(it) }.getOrNull() }
    internal inline fun <reified T> cache(key: String, value: T) = writeCache(key, AppJson.encodeToString(value))
    @PublishedApi internal fun readCache(key: String) = storage.read(CACHE + key)
    @PublishedApi internal fun writeCache(key: String, value: String) = storage.write(CACHE + key, value)
    internal fun dropCache(key: String) = storage.remove(CACHE + key)

    /** เปลี่ยนบัญชีหรือออกจากระบบ: ลบข้อมูลของคนเดิมออกจากเครื่อง */
    private fun forgetCache() {
        storage.keys().filter { it.startsWith(CACHE) }.forEach(storage::remove)
        chats = emptyList(); levels.clear(); levelsLoaded = false; personas = null; shortcuts = Shortcuts(); profile = null; room?.close(); room = null
        stack.removeAll { it is Screen.Room || it is Screen.Editor || it is Screen.CoinLog }
    }

    /* ---------- ข้อความสั้นและงานที่อาจพลาด ---------- */

    fun say(text: String) {
        toastJob?.cancel()
        toast = text
        toastJob = scope.launch { delay(3200); toast = null }
    }

    fun run(onError: ((ApiError) -> Unit)? = null, block: suspend () -> Unit): Job = scope.launch {
        try { block() } catch (e: CancellationException) { throw e } catch (e: ApiError) {
            // 401 แบบอื่น (เช่น ใส่รหัสผ่านเดิมผิด) ไม่ใช่การหลุดจากระบบ
            if (e.status == 401 && e.message == "กรุณาเข้าสู่ระบบก่อน" && me != null) { forgetCache(); me = null; askLogin() }
            if (onError != null) onError(e) else say(e.message.orEmpty())
        }
    }

    /* ---------- เปลี่ยนหน้า ---------- */

    fun go(next: Tab) { leave { stack.clear(); closeRoom(); tab = next } }
    /** ปัดเปลี่ยนเมนู: หน้าเลื่อนตามนิ้วไปแล้ว แค่จำว่าอยู่เมนูไหน */
    fun swipeTo(next: Tab) { if (stack.isEmpty()) tab = next }
    fun push(screen: Screen) { sheet = null; if (stack.lastOrNull() != screen) stack.add(screen) }
    private fun leave(then: () -> Unit) {
        if (guardBack?.invoke() == true) confirm = Confirm("ยังไม่ได้บันทึก", "ถ้าออกตอนนี้ สิ่งที่แก้ไว้จะหายไป", "ออกโดยไม่บันทึก", true) { guardBack = null; then() }
        else then()
    }
    private fun closeRoom() { room?.close(); room = null }

    val canGoBack get() = gateOpen || confirm != null || sheet != null || authOpen || stack.isNotEmpty() || tab != Tab.Home
    fun back() {
        when {
            gateOpen -> platform.exitApp()
            confirm != null -> confirm = null
            authOpen -> authOpen = false
            sheet != null -> sheet = null
            stack.isNotEmpty() -> leave { if (stack.removeLastOrNull() is Screen.Room) closeRoom() }
            tab != Tab.Home -> tab = Tab.Home
        }
    }

    fun openRoom(chatId: String) {
        if (room?.id != chatId) { closeRoom(); room = RoomState(this, chatId) }
        stack.removeAll { it is Screen.Room }
        push(Screen.Room(chatId))
    }

    fun startChat(buddyId: String) = needLogin {
        run {
            val res = api.send<ChatPage>("POST", "/api/chats", obj("buddyId" to buddyId))
            cache("chat_${res.chat.id}", res.copy(buddy = buddy(buddyId)))
            chats = listOf(res.chat.copy(messages = emptyList())) + chats
            openRoom(res.chat.id)
        }
    }

    fun deleteChat(id: String) = run {
        val buddyId = chats.find { it.id == id }?.buddyId
        api.text("DELETE", "/api/chats/$id")
        dropCache("chat_$id")
        chats = chats.filter { it.id != id }
        // ลบแชทที่กำลังเปิดอยู่: ไปแชทถัดไปกับบัดดี้ตัวเดิม ไม่มีแล้วค่อยออกจากห้อง
        if (room?.id == id) {
            sheet = null
            val next = chats.find { it.buddyId == buddyId }
            if (next != null) openRoom(next.id) else { stack.removeAll { it is Screen.Room }; closeRoom() }
        } else if (chats.none { it.buddyId == buddyId }) sheet = null
        say("ลบแชทแล้ว")
    }

    internal fun touchChat(chat: Chat) { chats = listOf(chat.copy(messages = emptyList())) + chats.filter { it.id != chat.id } }

    fun buddy(id: String) = buddies.find { it.id == id } ?: profile?.buddies?.find { it.id == id }
    fun patchBuddy(id: String, change: (Buddy) -> Buddy) { buddies = buddies.map { if (it.id == id) change(it) else it } }
    fun setWallet(w: Wallet?) { if (w != null) me = me?.copy(wallet = w) }
    fun levelOf(buddyId: String) = (levels[buddyId] ?: me?.level ?: 1).coerceIn(1, 4)
    fun fill(text: String, char: String) = fillVars(text, me?.displayName?.ifEmpty { null } ?: "คุณ", char)

    /** level = null คือกลับไปใช้ค่าเริ่มต้นของบัญชี (เฉพาะเมื่อตั้งให้บัดดี้) */
    fun setLevel(buddyId: String?, level: Int?) = run {
        if (buddyId != null && level == null) {
            api.text("PUT", "/api/buddies/$buddyId/level", obj("level" to null)); levels.remove(buddyId)
        } else if (level == null) return@run
        else if (buddyId == null) {
            api.text("PATCH", "/api/me", obj("level" to level)); me = me?.copy(level = level)
        } else {
            api.text("PUT", "/api/buddies/$buddyId/level", obj("level" to level)); levels[buddyId] = level
        }
    }

    /** เข้าห้องของบัดดี้ที่ยังไม่เคยเลือกระดับ: ถามก่อนหนึ่งครั้ง */
    fun askLevelOnce(buddyId: String): Boolean {
        val asked = storage.read(ASKED)?.split(',').orEmpty()
        if (!levelsLoaded || buddyId in levels || buddyId in asked) return false
        storage.write(ASKED, (asked.takeLast(299) + buddyId).joinToString(","))
        return true
    }

    private fun hiddenNews() = storage.read(NEWS)?.split(',').orEmpty()
    fun hideNews(id: String) { storage.write(NEWS, (hiddenNews().takeLast(30) + id).joinToString(",")); news = news.filter { it.id != id } }

    /* ---------- บัญชี ---------- */

    fun askLogin(then: (() -> Unit)? = null) { afterLogin = then; authError = null; sheet = null; authOpen = true }
    fun needLogin(then: () -> Unit) { if (me != null) then() else askLogin(then) }

    suspend fun signIn(register: Boolean, username: String, password: String, name: String) {
        api.text("POST", if (register) "/api/auth/register" else "/api/auth/login",
            obj("username" to username.trim(), "password" to password, "displayName" to name.trim()))
        signedIn()
    }

    private suspend fun signedIn() {
        loadMe()
        authOpen = false
        val next = afterLogin; afterLogin = null
        next?.invoke()
        say("สวัสดี ${me?.displayName.orEmpty()}")
        runCatching { loadBuddies(); loadMine() }
    }

    /** Google เปิดในเบราว์เซอร์ของเครื่อง แล้วกลับเข้าแอปทาง app.buddyai.chat://login พร้อมรหัสใช้ครั้งเดียว */
    fun googleSignIn() {
        val verifier = base64Url(platform.randomBytes(32))
        storage.write(VERIFIER, verifier)
        authError = null
        platform.openUrl("${api.base}/api/auth/google?app=${base64Url(platform.sha256(verifier.encodeToByteArray()))}")
    }

    fun onLink(link: String) {
        val verifier = storage.read(VERIFIER) ?: return
        if (!link.startsWith("app.buddyai.chat://login")) return
        storage.remove(VERIFIER)
        val query = Url("https://x/?" + link.substringAfter('?', "")).parameters
        val code = query["code"]
        if (code == null) { authOpen = true; authError = query["error"] ?: "เข้าสู่ระบบไม่สำเร็จ ลองใหม่อีกครั้ง"; return }
        run(onError = { authOpen = true; authError = it.message }) {
            api.text("POST", "/api/auth/app-login", obj("code" to code, "verifier" to verifier))
            signedIn()
        }
    }

    private suspend fun accountChanged() {
        forgetCache(); stack.clear(); sheet = null; tab = Tab.Home
        me = null
        loadMe(); loadBuddies()
        if (me != null) loadMine()
    }
    fun signOut() = run { api.text("POST", "/api/auth/logout", obj()); accountChanged(); say("ออกจากระบบแล้ว") }
    /** ลบบัญชีถาวร: ยืนยันด้วยรหัสผ่าน หรือชื่อผู้ใช้ถ้าบัญชี Google ยังไม่ได้ตั้งรหัส */
    fun deleteAccount(proof: String, onError: (String) -> Unit) = run(onError = { onError(it.message.orEmpty()) }) {
        api.text("POST", "/api/me/delete", obj((if (me?.hasPassword == true) "password" else "username") to proof))
        accountChanged(); say("ลบบัญชีแล้ว")
    }
    fun switchTo(username: String) = run { api.text("POST", "/api/accounts/switch", obj("username" to username)); accountChanged() }
    fun addAccount() = run { api.text("POST", "/api/accounts/add", obj()); accountChanged(); askLogin() }
    fun changePassword(old: String, new: String, onDone: () -> Unit) = run {
        api.text("POST", "/api/me/password", obj("oldPassword" to old, "newPassword" to new))
        onDone()
        accountChanged()
        askLogin(); say("เปลี่ยนรหัสผ่านแล้ว เข้าสู่ระบบใหม่ด้วยรหัสใหม่")
    }
    fun rename(name: String) = run { api.text("PATCH", "/api/me", obj("displayName" to name)); me = me?.copy(displayName = name.trim()); say("บันทึกแล้ว") }

    /* ---------- รูป ---------- */

    @kotlinx.serialization.Serializable data class Uploaded(val id: String, val url: String)
    suspend fun upload(maxSide: Int): Uploaded? {
        val bytes = platform.pickImage(maxSide) ?: return null
        val data = withContext(Dispatchers.Default) { "data:image/jpeg;base64," + Base64.encode(bytes) }
        return api.send<Uploaded>("POST", "/api/images", obj("dataUrl" to data))
    }

    /* ---------- เหรียญ ---------- */

    fun checkIn() = run {
        val res = AppJson.parseToJsonElement(api.text("POST", "/api/checkin", obj())).jsonObject
        setWallet(res["wallet"]?.let { AppJson.decodeFromString<Wallet>(it.toString()) })
        say("ได้รับ ${res["reward"]?.jsonPrimitive?.contentOrNull} เหรียญ")
    }

    var adBusy by mutableStateOf(false); private set
    fun watchAd(onStatus: (AdStatus) -> Unit) {
        val ads = platform.ads ?: return
        val cfg = server.admob ?: return
        val user = me ?: return
        if (adBusy) return
        adBusy = true
        run {
            try {
                val started = api.send<AdStatus>("POST", "/api/ads/start", obj("via" to "admob", "unit" to cfg.unit))
                val at = now
                when (ads.show(cfg.unit, user.id, started.token)) {
                    AdResult.NoAd -> say("ตอนนี้ยังไม่มีโฆษณา ลองใหม่ทีหลังนะ")
                    AdResult.Closed -> say("ต้องดูโฆษณาให้จบถึงจะได้เหรียญ")
                    AdResult.Earned -> {
                        // โฆษณาทดสอบ: เซิร์ฟเวอร์รับหลังครบ 15 วินาที · โฆษณาจริง: รอ Google ยืนยันกับเซิร์ฟเวอร์
                        if (cfg.test) delay((15_500 - (now - at)).coerceAtLeast(0))
                        val done = claimAd(started.token)
                        setWallet(done.wallet)
                        onStatus(done)
                        say("ได้รับ ${done.reward} เหรียญ")
                    }
                }
            } finally { adBusy = false }
        }
    }

    private suspend fun claimAd(token: String): AdStatus {
        repeat(7) {
            try { return api.send("POST", "/api/ads/claim", obj("token" to token)) } catch (e: ApiError) { if (e.code != "ad_pending") throw e }
            delay(2500)
        }
        return api.send("POST", "/api/ads/claim", obj("token" to token))
    }

    fun shareBuddy(b: Buddy) = platform.share("คุยกับ ${b.name} ใน Buddy Chat AI\n${api.base}/?buddy=${b.id.encodeURLQueryComponent()}")

    companion object {
        private const val GATE = "gate"
        private const val ASKED = "level_asked"
        private const val NEWS = "news_hidden"
        private const val VERIFIER = "login_verifier"
        const val CACHE = "cache_"
    }
}
