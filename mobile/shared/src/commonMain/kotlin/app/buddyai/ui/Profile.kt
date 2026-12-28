package app.buddyai.ui

import androidx.compose.animation.core.animateIntAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import app.buddyai.Profile
import app.buddyai.ProfileBond
import app.buddyai.Screen
import app.buddyai.Tab
import app.buddyai.User
import app.buddyai.grouped
import app.buddyai.obj
import app.buddyai.thaiDate

/* ของตกแต่งโปรไฟล์ ชื่อและสีชุดเดียวกับเว็บ (PF_COLORS ใน public/app.js) */
private class Tint(val name: String, val a: Color, val b: Color)
private val COLORS = mapOf(
    "coral" to Tint("ปะการัง", Color(0xFFFF6B4A), Color(0xFFFFB199)), "rose" to Tint("กุหลาบ", Color(0xFFE8457A), Color(0xFFFFA3C2)),
    "violet" to Tint("ม่วง", Color(0xFF7C5CFF), Color(0xFFC3B2FF)), "sky" to Tint("ฟ้า", Color(0xFF2F8FE8), Color(0xFF9FD3FF)),
    "mint" to Tint("มิ้นต์", Color(0xFF1FAE8A), Color(0xFF9FF0D6)), "lime" to Tint("มะนาว", Color(0xFF7DBB1F), Color(0xFFD9F59A)),
    "sun" to Tint("ทานตะวัน", Color(0xFFF2A516), Color(0xFFFFE08A)), "ink" to Tint("หมึก", Color(0xFF39406B), Color(0xFF8A93C9)),
)
private val BANNERS = listOf("plain" to "เรียบ", "dots" to "จุด", "waves" to "คลื่น", "stars" to "ดาว", "grid" to "ตาราง", "sunset" to "พระอาทิตย์ตก", "hearts" to "หัวใจ", "aurora" to "แสงเหนือ")
private val FRAMES = listOf("none" to "ไม่มี", "ring" to "วงแหวน", "glow" to "เรืองแสง", "petal" to "กลีบดอก", "double" to "สองชั้น")
private fun tint(id: String) = COLORS[id] ?: COLORS.getValue("coral")

private fun DrawScope.banner(kind: String, a: Color, b: Color) {
    val flat = Brush.linearGradient(listOf(a, b), Offset.Zero, Offset(size.width, size.height))
    fun each(step: Float, draw: (Float, Float) -> Unit) { var y = step / 2; while (y < size.height + step) { var x = step / 2; while (x < size.width + step) { draw(x, y); x += step }; y += step } }
    val white = Color.White
    when (kind) {
        "dots" -> { drawRect(flat); each(16.dp.toPx()) { x, y -> drawCircle(white.copy(alpha = .35f), 2.dp.toPx(), Offset(x, y)) } }
        "hearts" -> { drawRect(flat); each(26.dp.toPx()) { x, y -> drawCircle(white.copy(alpha = .3f), 3.dp.toPx(), Offset(x - 4.dp.toPx(), y)); drawCircle(white.copy(alpha = .3f), 3.dp.toPx(), Offset(x + 4.dp.toPx(), y)) } }
        "grid" -> {
            drawRect(flat); val s = 18.dp.toPx()
            var x = 0f; while (x < size.width) { drawLine(white.copy(alpha = .18f), Offset(x, 0f), Offset(x, size.height), 1.dp.toPx()); x += s }
            var y = 0f; while (y < size.height) { drawLine(white.copy(alpha = .18f), Offset(0f, y), Offset(size.width, y), 1.dp.toPx()); y += s }
        }
        "waves" -> { drawRect(flat); each(22.dp.toPx()) { x, y -> drawArc(white.copy(alpha = .22f), 200f, 140f, false, Offset(x * 2 - 22.dp.toPx(), y), androidx.compose.ui.geometry.Size(44.dp.toPx(), 26.dp.toPx()), style = Stroke(2.dp.toPx())) } }
        "stars" -> {
            drawRect(Brush.linearGradient(listOf(Color(0xFF141A3A), a), Offset.Zero, Offset(size.width * .4f, size.height * 1.4f)))
            each(46.dp.toPx()) { x, y -> val d = 1.dp.toPx(); drawCircle(white, 1.5f * d, Offset(x - 14 * d, y - 9 * d)); drawCircle(white, d, Offset(x + 9 * d, y - 13 * d)); drawCircle(white, 2 * d, Offset(x - 2 * d, y + 9 * d)) }
        }
        "sunset" -> { drawRect(Brush.verticalGradient(0f to b, .7f to a, 1f to Color(0xFF3B2A5A))); drawCircle(Color(0xFFFFE29A), size.height * .42f, Offset(size.width * .75f, size.height * 1.05f)) }
        "aurora" -> {
            drawRect(Brush.linearGradient(listOf(Color(0xFF1B2148), a), Offset.Zero, Offset(size.width * .4f, size.height * 1.4f)))
            drawRect(Brush.radialGradient(listOf(lerp(b, white, .1f), Color.Transparent), Offset(size.width * .2f, 0f), size.width * .5f))
            drawRect(Brush.radialGradient(listOf(Color(0xFF5EE7C4), Color.Transparent), Offset(size.width * .8f, size.height), size.width * .45f))
        }
        else -> drawRect(flat)
    }
}

private val PETAL = RoundedCornerShape(topStartPercent = 44, topEndPercent = 56, bottomEndPercent = 45, bottomStartPercent = 55)

/** รูปโปรไฟล์พร้อมกรอบที่เลือก */
@Composable
private fun Framed(p: Profile, modifier: Modifier = Modifier, side: Int = 70, emoji: Int = 38) {
    val t = tint(p.color)
    val shape = if (p.frame == "petal") PETAL else CircleShape
    val frame = when (p.frame) {
        "ring", "petal" -> Modifier.border(3.dp, t.a, shape).padding(3.dp)
        "glow" -> Modifier.shadow(16.dp, shape, ambientColor = t.a, spotColor = t.a).border(2.dp, t.b, shape).padding(2.dp)
        "double" -> Modifier.border(2.dp, t.b, shape).padding(2.dp).background(palette.card, shape).padding(3.dp).border(3.dp, t.a, shape).padding(3.dp)
        else -> Modifier
    }
    Box(modifier.then(frame).background(palette.card, shape).padding(3.dp)) { FaceArt(p.emoji, p.avatarUrl, Modifier.size(side.dp).clip(shape), emoji) }
}

@Composable
private fun Hero(p: Profile) = Box(Modifier.fillMaxWidth().height(172.dp)) {
    val t = tint(p.color)
    Box(Modifier.fillMaxWidth().height(128.dp).clip(RoundedCornerShape(18.dp)).drawBehind { banner(p.banner, t.a, t.b) }) { if (p.coverUrl != null) Photo(p.coverUrl, null, Modifier.fillMaxSize()) }
    Framed(p, Modifier.align(Alignment.BottomStart).offset(x = 16.dp, y = (-6).dp))
    if (p.status.isNotBlank()) Text(
        p.status, Modifier.align(Alignment.BottomStart).padding(start = 108.dp, bottom = 4.dp).background(palette.field, RoundedCornerShape(12.dp, 12.dp, 12.dp, 4.dp)).border(1.dp, palette.line, RoundedCornerShape(12.dp, 12.dp, 12.dp, 4.dp)).padding(horizontal = 10.dp, vertical = 5.dp),
        style = MaterialTheme.typography.labelSmall, maxLines = 1, overflow = TextOverflow.Ellipsis,
    )
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ProfileScreen() {
    val app = app
    Column(Modifier.fillMaxSize()) {
        TopBar("โปรไฟล์") { IconBtn("sliders", "การตั้งค่า", tint = palette.ink) { app.push(Screen.Settings) } }
        val me = app.me ?: return@Column Empty("user", "ยังไม่ได้เข้าสู่ระบบ", "เข้าสู่ระบบเพื่อมีโปรไฟล์ของตัวเอง เก็บ Buddy Coin และปั้นบัดดี้") { PrimaryBtn("เข้าสู่ระบบ / สมัครสมาชิก") { app.askLogin() } }
        LaunchedEffect(me.id) { app.run(onError = {}) { app.loadProfile() } }
        ScrollPage(if (size.width >= 700.dp) 860.dp else 640.dp) {
            ProfileCard(me, app.profile)
            CoinPanel(me)
            app.profile?.bonds?.takeIf { it.isNotEmpty() }?.let { BondsPanel(it, app.profile?.showBonds == true) }
            MyBuddies()
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun ProfileCard(me: User, saved: Profile?) = Panel {
    val app = app
    val p = saved ?: Profile(username = me.username)
    Hero(p)
    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), itemVerticalAlignment = Alignment.CenterVertically) {
        Text(p.name.ifBlank { "@${me.username}" }, style = MaterialTheme.typography.titleMedium)
        if (p.pronouns.isNotBlank()) Tag(p.pronouns)
        Hint("@${me.username}")
    }
    if (p.bio.isNotBlank()) Text(p.bio, color = palette.ink2)
    if (p.interests.isNotEmpty()) FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) { p.interests.forEach { Tag("#$it") } }
    if (p.joinedAt > 0) Hint("เข้าร่วมเมื่อ ${thaiDate(p.joinedAt)}")
    if (saved != null) FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        StatChip("${p.stats.buddies} บัดดี้สาธารณะ", "flask"); StatChip("${p.stats.chats.grouped()} แชท", "chat")
        StatChip("${p.stats.likes.grouped()} ถูกใจ", "heart"); StatChip("${p.stats.reviews} รีวิวที่เขียน", "star")
        if (p.stats.awards > 0) StatChip("${p.stats.awards} บัดดี้ได้รางวัล", "crown", gold = true)
    }
    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        GhostBtn("แก้ไขโปรไฟล์", icon = "pen", enabled = saved != null) { app.sheet = { ProfileSheet(p) } }
        GhostBtn("แชร์โปรไฟล์", icon = "link") { app.platform.share("@${me.username} บน Buddy Chat AI\n${app.api.base}/?user=${me.username}") }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun CoinPanel(me: User) {
    val app = app
    val w = me.wallet ?: return
    val coins by animateIntAsState(w.coins, tween(900))
    Panel {
        Label("coin", "Buddy Coin")
        FlowRow(Modifier.fillMaxWidth(), Arrangement.SpaceBetween, Arrangement.spacedBy(6.dp), itemVerticalAlignment = Alignment.CenterVertically) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(coins.grouped(), Modifier.alignByBaseline(), style = MaterialTheme.typography.displayLarge); Text("เหรียญ", Modifier.alignByBaseline(), style = MaterialTheme.typography.bodySmall, color = palette.muted)
            }
            FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                StatChip("เช็กอินต่อเนื่อง ${w.streak} วัน", "flame")
                if (me.perks?.active == true) StatChip("Amazing เหลือ ${me.perks.daysLeft} วัน", "spark", gold = true)
            }
        }
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            if (w.checkedIn) GhostBtn("เช็กอินวันนี้แล้ว", icon = "gift") { app.sheet = { CoinSheet() } } else PrimaryBtn("เช็กอินรับเหรียญ", icon = "gift") { app.sheet = { CoinSheet() } }
            GhostBtn("ประวัติเหรียญ", icon = "history") { app.push(Screen.CoinLog) }
        }
    }
}

@Composable
private fun BondsPanel(bonds: List<ProfileBond>, public: Boolean) = Panel {
    val app = app
    Label("heart", "บัดดี้ที่สนิทที่สุด", if (public) "คนอื่นเห็นด้วย" else "เห็นเฉพาะคุณ เปิดให้คนอื่นเห็นได้ที่แก้ไขโปรไฟล์")
    bonds.forEach { x ->
        val b = app.buddy(x.id)
        val shape = RoundedCornerShape(16.dp)
        Row(Modifier.fillMaxWidth().tap(shape, b != null) { app.push(Screen.Buddy(x.id)) }.background(palette.field).border(1.dp, palette.line, shape).padding(horizontal = 12.dp, vertical = 9.dp), Arrangement.spacedBy(12.dp), Alignment.CenterVertically) {
            if (b != null) BuddyArt(b, Modifier.size(36.dp), emojiSize = 17) else FaceArt(x.emoji, null, Modifier.size(36.dp), 17)
            Column {
                Text(x.name, style = MaterialTheme.typography.titleSmall)
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) { Meter(x.bond.points); Hint("${x.bond.name} · ${x.bond.points}") }
            }
        }
    }
}

@Composable
private fun MyBuddies() {
    val app = app
    val mine = app.buddies.filter { it.mine }
    Row(Modifier.fillMaxWidth().padding(top = 8.dp), verticalAlignment = Alignment.CenterVertically) {
        Label("flask", "บัดดี้ที่ฉันปั้น" + if (mine.isEmpty()) "" else " (${mine.size} ตัว)", modifier = Modifier.weight(1f))
        GhostBtn("ปั้นเพิ่ม", icon = "plus") { app.go(Tab.Lab) }
    }
    if (mine.isEmpty()) Hint("ยังไม่ได้ปั้นบัดดี้เลย กด “ปั้นเพิ่ม” เพื่อปั้นตัวแรกที่ Buddy Lab", Modifier.fillMaxWidth().padding(vertical = 32.dp), androidx.compose.ui.text.style.TextAlign.Center)
    else {
        // การ์ดขนาดเดียวกับหน้าลาน แถวละกี่ใบตามความกว้างจอ
        val per = ((minOf(size.width, 860.dp) - size.edge * 2) / 170.dp).toInt().coerceAtLeast(2)
        mine.chunked(per).forEach { row ->
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                row.forEach { b -> BuddyCard(b, Modifier.weight(1f)) { app.push(if (b.status == "draft") Screen.Editor(b.id) else Screen.Buddy(b.id)) } }
                repeat(per - row.size) { Spacer(Modifier.weight(1f)) }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun ProfileSheet(old: Profile) {
    val app = app
    var p by remember { mutableStateOf(old) }
    var tags by remember { mutableStateOf(old.interests.joinToString(", ")) }
    var avatar by remember { mutableStateOf<String?>(null) }
    var cover by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    SheetTitle("แก้ไขโปรไฟล์")
    Hero(p)
    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        GhostBtn("รูปโปรไฟล์", icon = "image") { app.run { app.upload(512)?.let { avatar = it.id; p = p.copy(avatarUrl = it.url) } } }
        if (p.avatarUrl != null) IconBtn("trash", "ลบรูปโปรไฟล์") { avatar = ""; p = p.copy(avatarUrl = null) }
        GhostBtn("รูปปก", icon = "image") { app.run { app.upload(1280)?.let { cover = it.id; p = p.copy(coverUrl = it.url) } } }
        if (p.coverUrl != null) IconBtn("trash", "ลบรูปปก") { cover = ""; p = p.copy(coverUrl = null) }
    }
    Heading("สี")
    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        COLORS.forEach { (id, t) ->
            Box(Modifier.semantics { contentDescription = "สี${t.name}" + if (p.color == id) " เลือกอยู่" else "" }.tap(CircleShape, to = .88f) { p = p.copy(color = id) }.border(2.dp, if (p.color == id) palette.ink else Color.Transparent, CircleShape).padding(4.dp).size(36.dp).background(Brush.linearGradient(listOf(t.a, t.b)), CircleShape))
        }
    }
    Heading("ลายปก")
    if (p.coverUrl != null) Hint("ตอนนี้ใช้รูปปกอยู่ ลายจะเห็นเมื่อลบรูปปก")
    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        val t = tint(p.color)
        BANNERS.forEach { (id, name) -> Pick(name, p.banner == id, { p = p.copy(banner = id) }) { Box(Modifier.size(66.dp, 26.dp).clip(RoundedCornerShape(8.dp)).drawBehind { banner(id, t.a, t.b) }) } }
    }
    Heading("กรอบรูป")
    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        FRAMES.forEach { (id, name) -> Pick(name, p.frame == id, { p = p.copy(frame = id) }) { Box(Modifier.size(66.dp, 48.dp), Alignment.Center) { Framed(p.copy(frame = id), side = 26, emoji = 15) } } }
    }
    Heading("ข้อมูล")
    Field(p.name, { p = p.copy(name = it) }, "ชื่อที่แสดง", max = 30)
    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        Field(p.emoji, { p = p.copy(emoji = it) }, "อีโมจิ", Modifier.weight(1f), max = 8)
        Field(p.pronouns, { p = p.copy(pronouns = it) }, "คำเรียกแทนตัว", Modifier.weight(1.4f), max = 20)
    }
    Field(p.status, { p = p.copy(status = it) }, "สเตตัส", max = 60)
    Field(p.bio, { p = p.copy(bio = it) }, "แนะนำตัว", max = 160, lines = 3)
    Field(tags, { tags = it }, "ความสนใจ คั่นด้วยจุลภาค", max = 140, hint = "สูงสุด 6 อย่าง")
    Row(verticalAlignment = Alignment.CenterVertically) {
        Text("ให้คนอื่นเห็นบัดดี้ที่สนิทที่สุด", Modifier.weight(1f)); Spacer(Modifier.width(12.dp))
        Switch(p.showBonds, { p = p.copy(showBonds = it) })
    }
    PrimaryBtn("บันทึก", Modifier.fillMaxWidth(), busy = busy) {
        busy = true
        app.run(onError = { busy = false; app.say(it.message.orEmpty()) }) {
            val body = mutableListOf<Pair<String, Any?>>(
                "name" to p.name, "emoji" to p.emoji, "status" to p.status, "bio" to p.bio, "pronouns" to p.pronouns, "color" to p.color, "banner" to p.banner, "frame" to p.frame,
                "showBonds" to p.showBonds, "interests" to tags.split(',', '\n').map { it.trim().removePrefix("#") }.filter { it.isNotEmpty() }.take(6),
            )
            avatar?.let { body += "avatar" to it }
            cover?.let { body += "cover" to it }
            app.api.text("PATCH", "/api/me/profile", obj(*body.toTypedArray()))
            app.loadProfile(); app.sheet = null; app.say("บันทึกแล้ว")
        }
    }
}

@Composable
private fun Pick(name: String, on: Boolean, onClick: () -> Unit, art: @Composable () -> Unit) = Column(
    Modifier.tap(RoundedCornerShape(12.dp), to = .94f, onClick = onClick).background(if (on) palette.accent.copy(alpha = .16f) else palette.field).border(1.dp, if (on) palette.accent else palette.line, RoundedCornerShape(12.dp)).widthIn(min = 78.dp).padding(6.dp),
    Arrangement.spacedBy(4.dp), Alignment.CenterHorizontally,
) { art(); Text(name, style = MaterialTheme.typography.labelSmall, color = if (on) palette.ink else palette.muted, maxLines = 1) }
