package app.buddyai

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.serialization.json.JsonObject

/** ห้องแชทที่เปิดอยู่ 1 ห้อง */
class RoomState(private val app: AppState, val id: String) {
    private val path = "/api/chats/$id"

    var chat by mutableStateOf<Chat?>(null); private set
    var buddy by mutableStateOf<Buddy?>(null); private set
    var bond by mutableStateOf<Bond?>(null); private set
    var draft by mutableStateOf("")
    /** กำลังรอคำตอบ · live = ข้อความที่ไหลมาแล้ว */
    var sending by mutableStateOf(false); private set
    var live by mutableStateOf(""); private set
    /** คำตอบเดิมที่กำลังถูกแทนที่ ซ่อนไว้ระหว่างรอ */
    var replacing by mutableStateOf<Long?>(null); private set
    var error by mutableStateOf<String?>(null); private set
    var loadingMore by mutableStateOf(false); private set
    var special by mutableStateOf(false)
    var editing by mutableStateOf<Message?>(null)
    var selected by mutableStateOf<Set<Long>>(emptySet())
    private var closed = false
    private var job: Job? = null

    init {
        app.cached<ChatPage>("chat_$id")?.let { show(it) }
        if (buddy == null) buddy = app.chats.find { it.id == id }?.let { app.buddy(it.buddyId) }
        reload()
    }

    private fun show(p: ChatPage) { chat = p.chat; p.buddy?.let { buddy = it }; p.bond?.let { bond = it } }
    private fun save() { chat?.let { app.cache("chat_$id", ChatPage(it.copy(messages = it.messages.takeLast(100), hasMore = it.hasMore || it.messages.size > 100), buddy, bond)) } }

    fun reload() = app.run(onError = { if (chat == null) error = it.message else if (!it.offline) app.say(it.message.orEmpty()) }) {
        val page = app.api.get<ChatPage>(path)
        if (!closed && !sending) { error = null; show(page); save() }
    }

    fun loadMore() {
        val c = chat ?: return
        val first = c.messages.firstOrNull { it.id > 0 } ?: return
        if (!c.hasMore || loadingMore || sending) return
        loadingMore = true
        app.run(onError = { loadingMore = false; if (!it.offline) app.say(it.message.orEmpty()) }) {
            val page = app.api.get<MessagePage>("$path/messages?before=${first.id}")
            val now = chat
            // แชทเปลี่ยนไประหว่างรอ (เช่น ลบข้อความ): ทิ้งผลนี้
            if (now?.messages?.firstOrNull()?.id == first.id) chat = now.copy(messages = page.messages + now.messages, hasMore = page.hasMore)
            loadingMore = false
        }
    }

    /** หน้าใหม่จากเซิร์ฟเวอร์มีแค่ข้อความล่าสุด ต่อกับข้อความเก่าที่เลื่อนขึ้นไปโหลดไว้แล้ว */
    private fun merge(fresh: Chat) {
        val first = fresh.messages.firstOrNull()?.id ?: 0
        val older = chat?.messages.orEmpty().filter { it.id in 1 until first }
        chat = if (older.isEmpty() || !fresh.hasMore) fresh else fresh.copy(messages = older + fresh.messages, hasMore = chat?.hasMore ?: false)
        app.touchChat(fresh)
        save()
    }

    private fun reply(verb: String, url: String, body: JsonObject, optimistic: String? = null, replace: Long? = null, restore: String? = null, original: Chat? = null) {
        if (sending) return
        val before = original ?: chat ?: return
        val lastId = before.messages.lastOrNull { it.id > 0 }?.id ?: 0
        sending = true; live = ""; error = null; replacing = replace
        if (optimistic != null) chat = before.copy(messages = before.messages + Message(-1, "user", optimistic, app.now))
        val extra = if (special && app.me?.special?.free != true) mapOf("special" to true) else emptyMap()
        val full = JsonObject(body + obj(*extra.toList().toTypedArray()))
        job = app.run(onError = { e -> failed(e, before, lastId, restore) }) {
            val out = app.api.stream(verb, url, full) { if (!closed) live = it }
            finished(out)
        }
    }

    private fun finished(out: Reply) {
        merge(out.chat)
        out.bond?.let { b ->
            bond = b
            buddy?.id?.let { id -> app.patchBuddy(id) { it.copy(bond = b) } }
            if (b.changed == "up") app.say("สนิทกันขึ้นเป็น ${b.name}") else if (b.changed == "down") app.say("ความสัมพันธ์ลดลงเป็น ${b.name}")
        }
        app.setWallet(out.wallet)
        if (out.special?.used == false && !out.special.free) app.say("โมเดลพิเศษไม่ว่างตอนนี้ ตอบด้วยโมเดลปกติแทน ไม่เสียเหรียญ")
        stop()
    }

    private fun stop() { sending = false; live = ""; replacing = null }

    private fun failed(e: ApiError, before: Chat, lastId: Long, restore: String?) {
        if (e.offline) {
            // สายหลุด: เซิร์ฟเวอร์อาจตอบและบันทึกต่อจนเสร็จ รอดูก่อนว่าคำตอบมาถึงหรือยัง
            app.run(onError = { lost(it, before, restore) }) {
                var page: ChatPage? = null
                for (i in 0 until 10) {
                    delay(3000)
                    if (closed) return@run
                    val p = try { app.api.get<ChatPage>(path) } catch (x: ApiError) { if (x.offline) null else throw x } ?: continue
                    page = p
                    val last = p.chat.messages.lastOrNull()
                    if (last != null && last.id > lastId && !last.mine) break
                    if (last != null && last.id == lastId && restore != null && i >= 2) break // ข้อความยังไม่ถึงเซิร์ฟเวอร์
                }
                if (page == null) return@run lost(e, before, restore)
                val last = page.chat.messages.lastOrNull()
                merge(page.chat); page.bond?.let { bond = it }
                if (last == null || last.id <= lastId || last.mine) lost(e, chat ?: before, restore.takeIf { last?.id == lastId }) else stop()
            }
        } else {
            // เหรียญไม่พอหรือใช้โมเดลพิเศษไม่ได้: ปิดให้ กดส่งอีกครั้งจะใช้โมเดลปกติ
            if (e.status == 402 || e.status == 403) special = false
            lost(e, before, restore)
            // ข้อความอาจบันทึกไปแล้วแต่ AI ล่ม: ถามฉบับจริงจากเซิร์ฟเวอร์
            if (e.status >= 500) app.run(onError = {}) {
                val p = app.api.get<ChatPage>(path)
                if (!closed && !sending) { merge(p.chat); if (p.chat.messages.lastOrNull()?.let { it.mine && it.id > lastId } == true) draft = draft.takeIf { it != restore }.orEmpty() }
            }
        }
    }

    private fun lost(e: ApiError, chat: Chat, restore: String?) {
        this.chat = chat
        stop()
        error = e.message
        if (restore != null && draft.isBlank()) draft = restore
    }

    /** ข้อความล่าสุดเป็นของเราและยังไม่มีคำตอบ */
    val waiting get() = !sending && chat?.messages?.lastOrNull()?.mine == true

    fun send() {
        val text = draft.trim()
        if (text.isEmpty() || sending || chat == null) return
        draft = ""
        reply("POST", "$path/messages", obj("text" to text), optimistic = text, restore = text)
    }

    /** ต่อท้ายสิ่งที่พิมพ์ไว้ แล้วให้ผู้เล่นแก้ก่อนส่ง */
    fun useShortcut(x: Shortcut) { draft = (draft.trimEnd() + " " + app.fill(x.text, buddy?.name.orEmpty())).trim().take(2000) }

    fun continueStory() = reply("POST", "$path/continue", obj())
    fun regenerate(style: String = "again") =
        reply("POST", "$path/regenerate", obj("style" to style), replace = chat?.messages?.lastOrNull()?.takeIf { !it.mine }?.id)
    fun give(gift: Gift) = reply("POST", "$path/gift", obj("item" to gift.id), optimistic = "*ยื่น${gift.emoji} ${gift.name}ให้ ${buddy?.name.orEmpty()}*")

    fun saveEdit(text: String, resend: Boolean) {
        val m = editing ?: return
        editing = null
        if (resend) {
            val c = chat ?: return
            val at = c.messages.indexOfFirst { it.id == m.id }
            chat = c.copy(messages = c.messages.take(at + 1).mapIndexed { i, x -> if (i == at) x.copy(content = text) else x })
            reply("PUT", "$path/messages/${m.id}", obj("text" to text, "resend" to true), original = c)
        } else app.run { merge(app.api.send<ChatPage>("PUT", "$path/messages/${m.id}", obj("text" to text)).chat) }
    }

    fun deleteSelected() {
        val ids = selected.filter { it > 0 }
        if (ids.isEmpty()) return
        app.run {
            val out = app.api.send<ChatPage>("POST", "$path/messages/delete", obj("ids" to ids)).chat
            chat = out; app.touchChat(out); save()
            selected = emptySet()
        }
    }

    /** ปิดหน้านี้: คำตอบที่ค้างอยู่ เซิร์ฟเวอร์ทำต่อและบันทึกให้ เปิดใหม่แล้วเห็นเลย */
    fun close() { closed = true; job?.cancel() }
}
