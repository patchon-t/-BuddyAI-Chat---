package app.buddyai.ui

import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.widthIn
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.unit.sp
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import app.buddyai.AppJson
import app.buddyai.AppState
import app.buddyai.BuddyForm
import app.buddyai.ImageRef
import app.buddyai.Screen
import app.buddyai.SideCharacter
import coil3.compose.AsyncImage
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonObject

@Composable
fun LabScreen() {
    val app = app
    Column(Modifier.fillMaxSize()) {
        TopBar("Buddy Lab")
        if (app.me == null) return@Column Empty("flask", "ปั้นบัดดี้ของคุณเอง", "ใส่รูป นิสัย และเรื่องราว แล้วคุยคนเดียวหรือเผยแพร่ให้ทุกคนมาคุยด้วย") { PrimaryBtn("เข้าสู่ระบบ") { app.askLogin() } }
        val mine = app.buddies.filter { it.mine }
        LazyVerticalGrid(
            GridCells.Adaptive(if (size.compact) 150.dp else 176.dp), Modifier.fillMaxSize(), contentPadding = PaddingValues(start = size.edge, end = size.edge, bottom = 24.dp + LocalDock.current),
            horizontalArrangement = Arrangement.spacedBy(12.dp), verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            item(span = { GridItemSpan(maxLineSpan) }) {
                Column(verticalArrangement = Arrangement.spacedBy(18.dp)) {
                    Column(
                        Modifier.fillMaxWidth().shadow(14.dp, MaterialTheme.shapes.large, ambientColor = palette.accent, spotColor = palette.accent).background(palette.accent, MaterialTheme.shapes.large).padding(18.dp), Arrangement.spacedBy(12.dp),
                    ) {
                        Text("ปั้นบัดดี้ของคุณเอง ใส่รูป นิสัย เรื่องราว แล้วเผยแพร่ให้ทุกคนมาคุยด้วย", style = MaterialTheme.typography.titleMedium.mali().copy(fontSize = 17.sp, lineHeight = 28.sp), color = palette.onAccent)
                        Row(
                            Modifier.widthIn(max = 420.dp).fillMaxWidth().tap(CircleShape) { app.push(Screen.Editor(null)) }.background(palette.card).heightIn(min = 46.dp), Arrangement.spacedBy(8.dp, Alignment.CenterHorizontally), Alignment.CenterVertically,
                        ) { Ico("plus", tint = palette.accent, size = 18.dp); Text("ปั้นบัดดี้ใหม่", style = MaterialTheme.typography.labelLarge, color = palette.accent) }
                    }
                    Section("บัดดี้ของฉัน")
                    if (mine.isEmpty()) Hint("ยังไม่มีบัดดี้ที่คุณปั้น กด “ปั้นบัดดี้ใหม่” ได้เลย", Modifier.fillMaxWidth().padding(vertical = 40.dp), TextAlign.Center)
                }
            }
            items(mine, key = { it.id }) { b -> BuddyCard(b) { app.push(if (b.status == "draft") Screen.Editor(b.id) else Screen.Buddy(b.id)) } }
        }
    }
}

@Serializable private data class FormBox(val buddy: BuddyForm)
@Serializable private data class SavedBuddy(val id: String = "")
@Serializable private data class Saved(val buddy: SavedBuddy = SavedBuddy(), val status: String = "")

private val STATUS_PRESETS = listOf(
    "วัน เวลา สถานที่" to "[📅 วัน | 🕒 เวลา | 📍 สถานที่]",
    "สถานที่ อากาศ อารมณ์" to "[📍 สถานที่ | 🌤 อากาศ | 💭 อารมณ์ของ {{char}}]",
    "ความคิดในใจ" to "[💭 ความคิดในใจของ {{char}}]",
    "ไม่ใช้" to "",
)

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun EditorScreen(id: String?) {
    val app = app
    var form by remember(id) { mutableStateOf(if (id == null) BuddyForm() else null) }
    var original by remember(id) { mutableStateOf(BuddyForm()) }
    var error by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    var tags by remember(id) { mutableStateOf("") }
    fun open(f: BuddyForm) { form = f; original = f; tags = f.tags.joinToString(" ") }
    LaunchedEffect(id) { if (id != null) app.run(onError = { error = it.message }) { open(app.api.get<FormBox>("/api/lab/buddies/$id").buddy) } }
    DisposableEffect(id) {
        app.guardBack = { form.let { it != null && (it != original || tags != original.tags.joinToString(" ")) } }
        onDispose { app.guardBack = null }
    }
    Column(Modifier.fillMaxSize()) {
        TopBar(if (id == null) "ปั้นบัดดี้ใหม่" else "แก้ไขบัดดี้", back = true)
        val f = form ?: return@Column if (error != null) Empty("globe", "เปิดฟอร์มไม่ได้", error!!) else Box(Modifier.fillMaxSize()) { Spinner() }
        fun set(change: BuddyForm.() -> BuddyForm) { form = form?.change() }
        fun save(draft: Boolean) {
            busy = true; error = null
            app.run(onError = { busy = false; error = it.message }) {
                val out = form!!.copy(tags = tags.split(Regex("[\\s,]+")).filter { it.isNotBlank() })
                val body = JsonObject(AppJson.encodeToJsonElement(BuddyForm.serializer(), out).jsonObject + ("draft" to JsonPrimitive(draft)))
                val r = if (id == null) app.api.send<Saved>("POST", "/api/lab/buddies", body) else app.api.send<Saved>("PUT", "/api/lab/buddies/$id", body)
                app.guardBack = null
                busy = false
                app.stack.removeAll { it is Screen.Editor }
                if (!draft) { app.stack.removeAll { it is Screen.Buddy } }
                app.refresh()
                if (!draft && app.buddy(r.buddy.id) != null) app.push(Screen.Buddy(r.buddy.id))
                app.say(when { draft -> "บันทึกแบบร่างแล้ว ยังไม่มีใครเห็น"; r.status == "pending" -> "บันทึกแล้ว รอแอดมินตรวจก่อนขึ้นลาน"; else -> "บันทึกบัดดี้แล้ว" })
            }
        }
        ScrollPage(720.dp) {
            if (f.isDraft) Hint("ตัวนี้ยังเป็นแบบร่าง ยังไม่มีใครเห็นหรือคุยได้")
            else if (f.hasDraft) Panel {
                Text("กำลังแก้แบบร่างที่ยังไม่เผยแพร่ คนอื่นยังคุยกับตัวเดิมอยู่")
                GhostBtn("ทิ้งแบบร่าง ใช้ตัวที่เผยแพร่อยู่") { app.confirm = AppState.Confirm("ทิ้งแบบร่าง", "สิ่งที่แก้ไว้ในแบบร่างจะหายไป", "ทิ้ง", true) { app.run { open(app.api.send<FormBox>("DELETE", "/api/lab/buddies/$id/draft").buddy) } } }
            }
            if (f.reviewNote.isNotBlank()) Text("จากแอดมิน: ${f.reviewNote}", color = palette.ochre)
            Panel {
                Heading("รูปบัดดี้")
                Hint("สูงสุด 6 รูป แตะรูปเพื่อใช้เป็นรูปหลัก")
                LazyRow(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    items(f.gallery, key = { it.image }) { g ->
                        val main = f.avatar == g.image
                        Box(Modifier.size(104.dp, 132.dp).clip(MaterialTheme.shapes.medium).background(palette.card).border(if (main) 3.dp else 1.dp, if (main) palette.accent else palette.line, MaterialTheme.shapes.medium).clickable(onClickLabel = "ใช้เป็นรูปหลัก") { set { copy(avatar = g.image) } }) {
                            AsyncImage(app.api.imageUrl(g.url ?: "/api/images/${g.image}"), if (main) "รูปหลัก" else "รูปบัดดี้", Modifier.fillMaxSize(), contentScale = ContentScale.Crop)
                            Box(Modifier.align(Alignment.TopEnd).padding(4.dp).clip(MaterialTheme.shapes.small).background(palette.paper.copy(alpha = .8f))) {
                                IconBtn("trash", "ลบรูปนี้") { set { val left = gallery.filter { it.image != g.image }; copy(gallery = left, avatar = if (main) left.firstOrNull()?.image else avatar) } }
                            }
                        }
                    }
                }
                if (f.gallery.size < 6) GhostBtn("เพิ่มรูป", icon = "image") { app.run { app.upload(1024)?.let { up -> set { copy(gallery = gallery + ImageRef(up.id, "", up.url), avatar = avatar ?: up.id) } } } }
            }
            Panel {
                Heading("ข้อมูลพื้นฐาน")
                Field(f.name, { set { copy(name = it) } }, "ชื่อบัดดี้ *", max = 40)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) { listOf("หญิง", "ชาย", "นอนไบนารี", "ไม่ระบุ").forEach { g -> Chip(g, f.gender == g) { set { copy(gender = g) } } } }
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Field(f.age?.toString().orEmpty(), { set { copy(age = it.filter(Char::isDigit).toIntOrNull()) } }, "อายุ *", Modifier.weight(1f), max = 3, hint = "18 ปีขึ้นไป", keyboard = KeyboardOptions(keyboardType = KeyboardType.Number))
                    Field(f.emoji, { set { copy(emoji = it) } }, "อีโมจิ", Modifier.weight(1f), max = 8)
                }
                Field(f.job, { set { copy(job = it) } }, "อาชีพ *", max = 60)
                Field(tags, { tags = it }, "แท็ก", hint = "คั่นด้วยเว้นวรรค สูงสุด 8 แท็ก")
                Field(f.tagline, { set { copy(tagline = it) } }, "คำโปรย", max = 150)
            }
            Panel {
                Heading("เรื่องราว")
                Hint("ใช้ {{user}} แทนผู้เล่น และ {{char}} แทนบัดดี้")
                Field(f.publicInfo, { set { copy(publicInfo = it) } }, "ข้อมูลสาธารณะ *", max = 3000, lines = 4, hint = "ทุกคนเห็น")
                Field(f.personality, { set { copy(personality = it) } }, "นิสัยใจคอ *", max = 15000, lines = 5, hint = "ผู้เล่นไม่เห็น")
                Field(f.scene, { set { copy(scene = it) } }, "ฉากเปิด", max = 1000, lines = 3)
                Field(f.firstMessage, { set { copy(firstMessage = it) } }, "ข้อความแรก *", max = 2000, lines = 4, hint = "*การกระทำ* และ \"คำพูด\"")
                Field(f.creatorNote, { set { copy(creatorNote = it) } }, "โน้ตจากผู้ปั้น", max = 500, lines = 2)
            }
            Panel {
                Heading("วิธีพูด")
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Field(f.speechSelf, { set { copy(speechSelf = it) } }, "แทนตัวเองว่า", Modifier.weight(1f), max = 12)
                    Field(f.speechYou, { set { copy(speechYou = it) } }, "เรียกผู้เล่นว่า", Modifier.weight(1f), max = 12)
                }
                Field(f.speechStyle, { set { copy(speechStyle = it) } }, "สไตล์การพูด", max = 600, lines = 3)
                Field(f.statusLine, { set { copy(statusLine = it) } }, "บรรทัดสถานะ", max = 200, hint = "ขึ้นก่อนทุกคำตอบ ไม่ใส่ก็ได้")
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) { STATUS_PRESETS.forEach { (name, v) -> Chip(name, f.statusLine == v) { set { copy(statusLine = v) } } } }
            }
            Panel {
                Heading("ตัวละครเสริม")
                Hint("คนรอบตัวบัดดี้ เช่น เพื่อนสนิทหรือคู่แข่ง สูงสุด 5 ตัว")
                f.sideCharacters.forEachIndexed { i, c ->
                    fun edit(x: SideCharacter) = set { copy(sideCharacters = sideCharacters.mapIndexed { j, y -> if (i == j) x else y }) }
                    Column(Modifier.fillMaxWidth().clip(MaterialTheme.shapes.medium).background(palette.card).padding(12.dp), Arrangement.spacedBy(8.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text("ตัวที่ ${i + 1}", Modifier.weight(1f), style = MaterialTheme.typography.titleSmall)
                            IconBtn("trash", "ลบตัวละครเสริมตัวที่ ${i + 1}") { set { copy(sideCharacters = sideCharacters.filterIndexed { j, _ -> j != i }) } }
                        }
                        Field(c.name, { edit(c.copy(name = it)) }, "ชื่อ", max = 40)
                        Field(c.relation, { edit(c.copy(relation = it)) }, "ความสัมพันธ์", max = 60)
                        Field(c.age?.toString().orEmpty(), { edit(c.copy(age = it.filter(Char::isDigit).toIntOrNull())) }, "อายุ (ไม่บังคับ)", max = 3, keyboard = KeyboardOptions(keyboardType = KeyboardType.Number))
                        Field(c.detail, { edit(c.copy(detail = it)) }, "รายละเอียด", max = 500, lines = 2)
                    }
                }
                if (f.sideCharacters.size < 5) GhostBtn("เพิ่มตัวละครเสริม", icon = "plus") { set { copy(sideCharacters = sideCharacters + SideCharacter()) } }
            }
            Panel {
                Heading("พื้นหลังห้องแชท")
                if (f.background != null) AsyncImage(app.api.imageUrl(f.backgroundUrl ?: "/api/images/${f.background}"), "พื้นหลังห้องแชท", Modifier.fillMaxWidth().aspectRatio(1.8f).clip(MaterialTheme.shapes.medium).background(palette.card), contentScale = ContentScale.Crop)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    GhostBtn(if (f.background == null) "เลือกรูป" else "เปลี่ยนรูป", icon = "image") { app.run { app.upload(1280)?.let { up -> set { copy(background = up.id, backgroundUrl = up.url) } } } }
                    if (f.background != null) GhostBtn("ลบพื้นหลัง", icon = "trash", danger = true) { set { copy(background = null, backgroundUrl = null) } }
                }
            }
            Panel {
                Heading("คำสั่งเพิ่มให้ AI")
                Field(f.systemPrompt, { set { copy(systemPrompt = it) } }, "System Prompt", max = 8000, lines = 3, hint = "ไม่ใส่ก็ได้")
            }
            Panel {
                Heading("ใครเห็นบัดดี้ตัวนี้")
                listOf(Triple("private", "ส่วนตัว", "เห็นและคุยได้เฉพาะคุณ"), Triple("public", "สาธารณะ", "ขึ้นลานบัดดี้ให้ทุกคนคุยได้ แอดมินเข้ามาตรวจได้")).forEach { (v, name, sub) ->
                    Row(
                        Modifier.fillMaxWidth().clip(MaterialTheme.shapes.medium).background(if (f.visibility == v) palette.accent.copy(alpha = .2f) else palette.card).clickable { set { copy(visibility = v) } }.padding(14.dp),
                        Arrangement.spacedBy(12.dp), Alignment.CenterVertically,
                    ) {
                        Ico(if (v == "public") "globe" else "lock", tint = palette.accent)
                        Column(Modifier.weight(1f)) { Text(name); Hint(sub) }
                        if (f.visibility == v) Ico("check", label = "เลือกอยู่", tint = palette.accent)
                    }
                }
            }
            error?.let { Text(it, color = palette.bad) }
            FlowRow(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                PrimaryBtn("บันทึกบัดดี้", icon = "save", enabled = f.name.isNotBlank(), busy = busy) { save(false) }
                GhostBtn("เก็บเป็นแบบร่าง", enabled = f.name.isNotBlank() && !busy) { save(true) }
            }
            if (id != null) GhostBtn("ลบบัดดี้ตัวนี้", icon = "trash", danger = true) {
                app.confirm = AppState.Confirm("ลบ ${original.name}", "ลบแล้วทุกคนจะเปิดแชทกับบัดดี้ตัวนี้ไม่ได้อีก และเอากลับมาไม่ได้", "ลบบัดดี้", true) {
                    app.run { app.api.text("DELETE", "/api/lab/buddies/$id"); app.guardBack = null; app.stack.clear(); app.refresh(); app.say("ลบบัดดี้แล้ว") }
                }
            }
        }
    }
}
