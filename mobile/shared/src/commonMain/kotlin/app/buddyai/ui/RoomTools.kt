package app.buddyai.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.unit.dp
import app.buddyai.AppState
import app.buddyai.BondLevel
import app.buddyai.BondLevels
import app.buddyai.Peek
import app.buddyai.PeekBox
import app.buddyai.PeekDone
import app.buddyai.RoomState
import app.buddyai.Shortcut
import app.buddyai.grouped
import app.buddyai.obj
import app.buddyai.shortTime

// แผ่นเครื่องมือในห้องแชท: ความสนิท คำสั่งลัด กระเป๋าบัดดี้ และรายงานปัญหา

@Composable
fun BondSheet(room: RoomState) {
    val app = app
    val now = room.bond ?: return
    var levels by remember { mutableStateOf<List<BondLevel>>(emptyList()) }
    LaunchedEffect(Unit) { app.run { levels = app.api.get<BondLevels>("/api/progress/info").bondLevels } }
    SheetTitle("ความสนิทกับ ${room.buddy?.name.orEmpty()} ${now.points}")
    Hint("คุยอย่างใส่ใจ ความสนิทจะเพิ่มขึ้น ถ้ากวนหรือพูดแรง ความสัมพันธ์จะลดลง บัดดี้จะเปลี่ยนท่าทีตามระดับ")
    if (levels.isEmpty()) return SkeletonRows()
    Column {
        levels.forEach { l ->
            val on = l.id == now.id
            Row(Modifier.fillMaxWidth().background(if (on) palette.accent.copy(alpha = .16f) else Color.Transparent, MaterialTheme.shapes.small).padding(horizontal = 10.dp, vertical = 9.dp), Arrangement.spacedBy(10.dp), Alignment.CenterVertically) {
                Meter(l.at)
                Column(Modifier.weight(1f)) { Text(l.name, style = MaterialTheme.typography.titleSmall, color = if (on) palette.accent else palette.ink); Hint(l.desc) }
                Text(if (l.at > 0) "+${l.at}" else "${l.at}", style = MaterialTheme.typography.labelMedium, color = palette.muted)
            }
        }
    }
}

/* ---------- คำสั่งลัด ---------- */

@Composable
fun ShortcutSheet(room: RoomState) {
    val app = app
    val list = app.shortcuts.shortcuts
    SheetTitle("คำสั่งลัด")
    if (list.isEmpty()) Hint("ยังไม่มีคำสั่งลัด สร้างข้อความที่ใช้บ่อยไว้ แล้วกดปุ่มในห้องแชทได้เลย ข้อความจะต่อท้ายสิ่งที่พิมพ์ไว้")
    val shape = RoundedCornerShape(14.dp)
    list.forEach { x ->
        Column(Modifier.fillMaxWidth().tap(shape) { app.sheet = null; room.useShortcut(x) }.background(palette.field).border(1.dp, palette.line2, shape).padding(horizontal = 14.dp, vertical = 10.dp)) {
            Text(x.name, style = MaterialTheme.typography.titleSmall, color = palette.accent)
            Hint(app.fill(x.text, room.buddy?.name.orEmpty()))
        }
    }
    if (list.isEmpty()) PrimaryBtn("สร้างคำสั่งลัด", Modifier.fillMaxWidth(), "plus") { app.sheet = { ShortcutEditor() } }
    else GhostBtn("จัดการคำสั่งลัด", Modifier.fillMaxWidth(), "pen") { app.sheet = { ShortcutEditor() } }
}

@Composable
fun ShortcutEditor() { SheetTitle("คำสั่งลัดของฉัน"); ShortcutForm() }

/** รายการและฟอร์มเพิ่ม/แก้ ใช้ทั้งในห้องแชทและหน้าตั้งค่า */
@Composable
fun ShortcutForm() {
    val app = app
    var editing by remember { mutableStateOf<Shortcut?>(null) }
    var name by remember { mutableStateOf("") }
    var text by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    fun edit(x: Shortcut?) { editing = x; name = x?.name.orEmpty(); text = x?.text.orEmpty() }
    fun change(done: () -> Unit = {}, block: suspend () -> Unit) {
        busy = true
        app.run(onError = { busy = false; app.say(it.message.orEmpty()) }) { block(); app.loadShortcuts(); busy = false; done() }
    }
    val list = app.shortcuts.shortcuts
    if (list.isEmpty()) Hint("ยังไม่มีคำสั่งลัด")
    list.forEach { x ->
        Row(Modifier.fillMaxWidth().background(palette.field, RoundedCornerShape(12.dp)).padding(start = 12.dp, top = 4.dp, bottom = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) { Text(x.name, style = MaterialTheme.typography.titleSmall, color = palette.accent); Hint(x.text) }
            IconBtn("pen", "แก้ไข ${x.name}") { edit(x) }
            IconBtn("trash", "ลบ ${x.name}", tint = palette.bad) {
                app.confirm = AppState.Confirm("ลบคำสั่งลัด ${x.name}", "ปุ่มนี้จะหายจากห้องแชท", "ลบ", true) { change({ if (editing?.id == x.id) edit(null) }) { app.api.text("DELETE", "/api/shortcuts/${x.id}") } }
            }
        }
    }
    Field(name, { name = it }, "ชื่อปุ่ม เช่น กอด", max = 20)
    Field(text, { text = it }, "ข้อความ", max = 1000, lines = 2, hint = "{{user}} = ชื่อคุณ {{char}} = ชื่อบัดดี้")
    PrimaryBtn(if (editing != null) "บันทึกการแก้ไข" else "เพิ่มคำสั่งลัด", Modifier.fillMaxWidth(), enabled = name.isNotBlank() && text.isNotBlank(), busy = busy) {
        val id = editing?.id
        change({ edit(null) }) { app.api.text(if (id == null) "POST" else "PUT", "/api/shortcuts" + (id?.let { "/$it" } ?: ""), obj("name" to name, "text" to text)) }
    }
    if (editing != null) GhostBtn("ยกเลิกการแก้ไข", Modifier.fillMaxWidth()) { edit(null) }
    else if (list.isEmpty() && app.shortcuts.examples.isNotEmpty()) GhostBtn("เพิ่มตัวอย่างให้หน่อย", Modifier.fillMaxWidth(), enabled = !busy) {
        change { app.shortcuts.examples.forEach { app.api.text("POST", "/api/shortcuts", obj("name" to it.name, "text" to it.text)) } }
    }
}

/* ---------- กระเป๋าตังค์บัดดี้ ---------- */

private fun baht(n: Int) = "฿${n.grouped()}"

@Composable
fun PeekSheet(room: RoomState) {
    val app = app
    val name = room.buddy?.name.orEmpty()
    val path = "/api/chats/${room.id}/wallet"
    var box by remember { mutableStateOf<PeekBox?>(null) }
    var shown by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) { app.run(onError = { app.sheet = null; app.say(it.message.orEmpty()) }) { box = app.api.get<PeekBox>(path) } }
    SheetTitle("กระเป๋าตังค์ของ $name")
    val d = box ?: return SkeletonRows()
    val price = if (d.freeLeft > 0) "Amazing ฟรี เหลือ ${d.freeLeft} ครั้งวันนี้" else "${d.cost} เหรียญ"
    val p = d.history.find { it.id == shown } ?: d.history.firstOrNull()
    if (p == null) Hint("อยากรู้ไหมว่า $name มีเงินเก็บเท่าไหร่ โอนให้ใครบ้าง? ส่องได้เลย ทุกครั้งที่ส่องจะเก็บไว้ให้ดูย้อนหลังฟรี") else PeekCard(p)
    PrimaryBtn(if (p == null) "ส่องกระเป๋า ($price)" else "ส่องใหม่ ($price)", Modifier.fillMaxWidth(), "eye", busy = busy) {
        busy = true
        app.run(onError = { busy = false; app.say(it.message.orEmpty()) }) {
            val r = app.api.send<PeekDone>("POST", path)
            box = PeekBox(listOf(r.peek) + d.history, r.status.cost, r.status.freeLeft); shown = r.peek.id
            app.setWallet(r.wallet); busy = false
        }
    }
    if (d.history.size > 1) {
        Label("history", "ประวัติการส่อง", "ดูย้อนหลังฟรี")
        d.history.forEach { x ->
            val shape = RoundedCornerShape(12.dp)
            Row(Modifier.fillMaxWidth().tap(shape) { shown = x.id }.background(palette.field).border(1.dp, if (x.id == p?.id) palette.accent else palette.line, shape).padding(horizontal = 12.dp, vertical = 10.dp)) {
                Text(shortTime(x.createdAt, app.now), Modifier.weight(1f), style = MaterialTheme.typography.labelMedium, color = palette.ink2)
                Text(baht(x.balance), style = MaterialTheme.typography.labelMedium)
            }
        }
    }
    Hint("ข้อมูลทั้งหมดเป็นเรื่องแต่งของตัวละคร ไม่ใช่เงินจริง")
}

@Composable
private fun PeekCard(p: Peek) = Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
    val app = app
    val dark = lerp(palette.accent, Color.Black, .18f)
    Column(Modifier.fillMaxWidth().background(Brush.linearGradient(listOf(dark, lerp(dark, Color(0xFF6A4CFF), .55f))), RoundedCornerShape(18.dp)).padding(horizontal = 16.dp, vertical = 14.dp)) {
        Text("ยอดเงินคงเหลือ", style = MaterialTheme.typography.labelSmall, color = Color.White)
        Text(baht(p.balance), style = MaterialTheme.typography.displayLarge, color = Color.White)
        Text("ส่องเมื่อ ${shortTime(p.createdAt, app.now)}", style = MaterialTheme.typography.labelSmall, color = Color.White)
    }
    if (p.note.isNotBlank()) Text("“${p.note}”", style = MaterialTheme.typography.bodySmall, color = palette.ink2, fontStyle = FontStyle.Italic)
    p.items.forEach { x ->
        val into = x.dir == "in"
        val tone = if (into) palette.ok else palette.bad
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(30.dp).background(tone.copy(alpha = .16f), RoundedCornerShape(10.dp)), Alignment.Center) { Text(if (into) "+" else "−", color = tone, style = MaterialTheme.typography.labelLarge) }
            Column(Modifier.weight(1f)) {
                Text((if (into) "รับจาก " else "โอนให้ ") + x.who, style = MaterialTheme.typography.titleSmall)
                Hint(listOf(x.memo, x.`when`).filter { it.isNotBlank() }.joinToString(" · "))
            }
            Text((if (into) "+" else "−") + baht(x.amount), color = tone, style = MaterialTheme.typography.labelLarge)
        }
    }
}

/* ---------- รายงานปัญหา ---------- */

@Composable
fun BugSheet(room: RoomState? = null) {
    val app = app
    val at = size
    var text by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    SheetTitle("รายงานปัญหา")
    Hint("เกิดอะไรขึ้น ทำอะไรอยู่ตอนนั้น ยิ่งละเอียดยิ่งแก้ได้เร็ว จะแนบหน้าที่เปิด บัดดี้ที่คุย และขนาดจอไปให้ด้วย ไม่แนบข้อความในแชท")
    Field(text, { text = it }, "เจอปัญหาอะไร", max = 1500, lines = 4)
    PrimaryBtn("ส่งรายงาน", Modifier.fillMaxWidth(), "bug", enabled = text.trim().length >= 5, busy = busy) {
        busy = true
        app.run(onError = { busy = false; app.say(it.message.orEmpty()) }) {
            val context = obj("view" to if (room != null) "app-chat" else "app-settings", "buddy" to room?.buddy?.id.orEmpty(), "chat" to room?.id.orEmpty(), "ua" to "BuddyAI app", "screen" to "${at.width.value.toInt()}x${at.height.value.toInt()}")
            app.api.text("POST", "/api/bugs", obj("text" to text, "context" to context))
            app.sheet = null; app.say("ส่งรายงานแล้ว ขอบคุณที่ช่วยกันนะ")
        }
    }
}
