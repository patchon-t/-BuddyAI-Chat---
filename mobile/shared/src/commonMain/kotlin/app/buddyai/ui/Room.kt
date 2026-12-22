package app.buddyai.ui

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import app.buddyai.AppState
import app.buddyai.Buddy
import app.buddyai.Gift
import app.buddyai.Kind
import app.buddyai.LEVELS
import app.buddyai.Memory
import app.buddyai.Message
import app.buddyai.RoomState
import app.buddyai.Screen
import app.buddyai.Shop
import app.buddyai.SuggestStatus
import app.buddyai.Suggestions
import app.buddyai.liveText
import app.buddyai.obj
import app.buddyai.parseRich
import app.buddyai.shortTime
import app.buddyai.splitRel
import coil3.compose.AsyncImage
import kotlinx.coroutines.launch

@Composable
fun RoomScreen(room: RoomState, showBack: Boolean) {
    val app = app
    val b = room.buddy
    Box(Modifier.fillMaxSize()) {
        if (b?.backgroundUrl != null) {
            AsyncImage(app.api.imageUrl(b.backgroundUrl), null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop)
            Box(Modifier.fillMaxSize().background(palette.paper.copy(alpha = .72f)))
        }
        Column(Modifier.fillMaxSize()) {
            if (room.selected.isEmpty()) RoomHead(room, showBack) else SelectHead(room)
            when {
                room.chat == null && room.error != null -> Empty("globe", "เปิดแชทไม่ได้", room.error.orEmpty(), Modifier.weight(1f)) { PrimaryBtn("ลองใหม่", icon = "refresh") { room.reload() } }
                room.chat == null -> Box(Modifier.weight(1f).fillMaxWidth()) { Spinner() }
                else -> Messages(room, Modifier.weight(1f))
            }
            Composer(room)
        }
    }
    room.editing?.let { m -> SheetHost({ room.editing = null }) { EditSheet(room, m) } }
}

@Composable
private fun RoomHead(room: RoomState, showBack: Boolean) {
    val app = app
    val b = room.buddy
    val tight = size.tight
    Row(
        Modifier.fillMaxWidth().background(palette.paper2.copy(alpha = .94f)).padding(start = if (showBack) 2.dp else 14.dp, end = 2.dp).heightIn(min = if (tight) 48.dp else 62.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (showBack) IconBtn("back", "ย้อนกลับ") { app.back() }
        Row(
            Modifier.weight(1f).clip(MaterialTheme.shapes.medium).clickable(b != null, "ดูข้อมูลบัดดี้") { b?.let { app.push(Screen.Buddy(it.id)) } }.padding(vertical = 5.dp),
            Arrangement.spacedBy(10.dp), Alignment.CenterVertically,
        ) {
            BuddyArt(b, Modifier.size(if (tight) 34.dp else 42.dp), emojiSize = 20)
            Column {
                Text(b?.name.orEmpty(), style = MaterialTheme.typography.titleMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                val bond = room.bond
                if (bond != null && !tight) Text("${bond.emoji} ${bond.name} ${bond.points}", style = MaterialTheme.typography.labelSmall, color = palette.muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
        }
        IconBtn("gift", "ให้ของขวัญ", enabled = !room.sending && room.chat != null) { app.sheet = { GiftSheet(room) } }
        IconBtn("more", "เมนูแชท") { app.sheet = { RoomMenu(room) } }
    }
}

@Composable
private fun SelectHead(room: RoomState) {
    val app = app
    Row(Modifier.fillMaxWidth().background(palette.card).heightIn(min = 60.dp).padding(horizontal = 2.dp), verticalAlignment = Alignment.CenterVertically) {
        IconBtn("close", "ยกเลิกการเลือก") { room.selected = emptySet() }
        Text("เลือก ${room.selected.size} ข้อความ", Modifier.weight(1f), style = MaterialTheme.typography.titleMedium)
        val only = room.chat?.messages?.singleOrNull { it.id in room.selected }
        if (room.selected.size == 1 && only != null) {
            IconBtn("book", "คัดลอก") { app.platform.copy(app.fill(splitRel(only.content).second, room.buddy?.name.orEmpty())); room.selected = emptySet(); app.say("คัดลอกแล้ว") }
            IconBtn("pen", "แก้ข้อความ", enabled = !room.sending) { room.editing = only; room.selected = emptySet() }
        }
        IconBtn("trash", "ลบข้อความที่เลือก", tint = palette.bad, enabled = !room.sending) {
            app.confirm = AppState.Confirm("ลบ ${room.selected.size} ข้อความ", "ลบแล้วเอากลับมาไม่ได้", "ลบ", true) { room.deleteSelected() }
        }
    }
}

@Composable
private fun Messages(room: RoomState, modifier: Modifier) {
    val app = app
    val chat = room.chat ?: return
    val b = room.buddy
    val list = rememberLazyListState()
    val scope = rememberCoroutineScope()
    val shown = remember(chat.messages, room.replacing) { chat.messages.filter { it.id != room.replacing }.asReversed() }
    val away by remember { derivedStateOf { list.firstVisibleItemIndex > 2 } }
    val nearTop by remember { derivedStateOf { (list.layoutInfo.visibleItemsInfo.lastOrNull()?.index ?: 0) >= list.layoutInfo.totalItemsCount - 5 } }
    LaunchedEffect(nearTop, chat.messages.size, room.sending) { if (nearTop) room.loadMore() }
    LaunchedEffect(room.sending) { if (room.sending) list.animateScrollToItem(0) }
    Box(modifier.fillMaxWidth()) {
        // เรียงจากล่างขึ้นบน: ข้อความใหม่ติดขอบล่างเสมอ และเลื่อนตามแป้นพิมพ์เอง
        LazyColumn(Modifier.fillMaxSize(), list, PaddingValues(horizontal = size.edge, vertical = 14.dp), reverseLayout = true, horizontalAlignment = Alignment.CenterHorizontally) {
            item(key = "tail") { Tail(room) }
            itemsIndexed(shown, key = { i, m -> if (m.id > 0) m.id else "new$i" }) { _, m -> Bubble(room, b, m) }
            item(key = "head") {
                Column(Modifier.widthIn(max = 720.dp).fillMaxWidth().padding(bottom = 12.dp), Arrangement.spacedBy(8.dp), Alignment.CenterHorizontally) {
                    if (chat.hasMore) CircularProgressIndicator(Modifier.size(22.dp), strokeWidth = 2.dp)
                    else if (!b?.scene.isNullOrBlank()) Column(Modifier.fillMaxWidth().clip(MaterialTheme.shapes.medium).background(palette.paper2.copy(alpha = .9f)).padding(14.dp), Arrangement.spacedBy(4.dp)) {
                        Text("ฉากเปิด", style = MaterialTheme.typography.labelMedium, color = palette.accent)
                        Text(app.fill(b.scene, b.name), style = MaterialTheme.typography.bodySmall, color = palette.ink2)
                    }
                    Hint("ทุกข้อความของบัดดี้สร้างโดย AI เป็นเรื่องแต่ง")
                }
            }
        }
        if (away) Box(
            Modifier.align(Alignment.BottomEnd).padding(14.dp).size(46.dp).clip(CircleShape).background(palette.card).clickable { scope.launch { list.animateScrollToItem(0) } }
                .semantics { contentDescription = "ไปข้อความล่าสุด" }, Alignment.Center,
        ) { Text("↓", style = MaterialTheme.typography.titleMedium) }
    }
}

/** ใต้ข้อความล่าสุด: คำตอบที่กำลังไหลมา ข้อผิดพลาด หรือปุ่มเล่าต่อ / ตอบใหม่ */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun Tail(room: RoomState) = Column(Modifier.widthIn(max = 720.dp).fillMaxWidth(), Arrangement.spacedBy(8.dp)) {
    val b = room.buddy
    if (room.sending) {
        val text = liveText(room.live)
        if (text.isBlank()) Row(Modifier.padding(vertical = 10.dp), Arrangement.spacedBy(10.dp), Alignment.CenterVertically) {
            CircularProgressIndicator(Modifier.size(18.dp), strokeWidth = 2.dp)
            Hint("${b?.name.orEmpty()} กำลังพิมพ์")
        } else Row { RichBubble(app.fill(text, b?.name.orEmpty()), false, true) }
        return@Column
    }
    room.error?.let { Text(it, color = palette.bad, style = MaterialTheme.typography.bodySmall) }
    val messages = room.chat?.messages.orEmpty()
    if (room.waiting) return@Column PrimaryBtn("ให้ ${b?.name.orEmpty()} ตอบ", icon = "refresh") { room.regenerate() }
    FlowRow(Modifier.padding(top = 2.dp, bottom = 4.dp), Arrangement.spacedBy(8.dp), Arrangement.spacedBy(8.dp)) {
        Chip("เล่าต่อ", icon = "book") { room.continueStory() }
        if (messages.size > 1) {
            Chip("ตอบใหม่", icon = "refresh") { room.regenerate() }
            Chip("ให้ตรงคาแรกเตอร์", icon = "user") { room.regenerate("character") }
            Chip("ตอบให้ดีกว่านี้", icon = "spark") { room.regenerate("better") }
        }
    }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun Bubble(room: RoomState, b: Buddy?, m: Message) {
    val app = app
    val (rel, text) = remember(m.content) { splitRel(m.content) }
    val on = m.id in room.selected
    val toggle = { if (m.id > 0) room.selected = if (on) room.selected - m.id else room.selected + m.id }
    Row(
        Modifier.widthIn(max = 720.dp).fillMaxWidth().clip(MaterialTheme.shapes.medium).background(if (on) palette.accent.copy(alpha = .18f) else Color.Transparent)
            .combinedClickable(enabled = m.id > 0, onClickLabel = if (room.selected.isEmpty()) null else "เลือก", onLongClickLabel = "เลือกข้อความ", onLongClick = toggle) { if (room.selected.isNotEmpty()) toggle() }
            .padding(vertical = 5.dp),
        if (m.mine) Arrangement.End else Arrangement.Start,
    ) {
        Column(horizontalAlignment = if (m.mine) Alignment.End else Alignment.Start, verticalArrangement = Arrangement.spacedBy(3.dp)) {
            RichBubble(if (m.mine) text else app.fill(text, b?.name.orEmpty()), m.mine, false)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                if (m.createdAt > 0) Text(shortTime(m.createdAt, app.now), style = MaterialTheme.typography.labelSmall, color = palette.muted)
                if (rel != 0) Text("ความสัมพันธ์ ${if (rel > 0) "+$rel" else "$rel"}", style = MaterialTheme.typography.labelSmall, color = if (rel > 0) palette.ok else palette.bad)
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun RichBubble(text: String, mine: Boolean, live: Boolean) {
    val rich = remember(text, mine, live) { parseRich(text, mine, live) }
    val p = palette
    val body: AnnotatedString = remember(rich, p) {
        buildAnnotatedString {
            rich.pieces.forEach { x ->
                val act = x.kind == Kind.Act
                withStyle(SpanStyle(
                    color = when { x.emphasis -> p.ochre; act -> if (mine) p.ink2 else p.muted; else -> p.ink },
                    fontStyle = if (act) FontStyle.Italic else null, fontWeight = if (x.emphasis) FontWeight.SemiBold else null,
                )) { append(x.text) }
            }
        }
    }
    val shape = RoundedCornerShape(18.dp, 18.dp, if (mine) 5.dp else 18.dp, if (mine) 18.dp else 5.dp)
    BoxWithConstraints {
        Column(
            Modifier.widthIn(max = maxWidth * (if (maxWidth < 500.dp) .9f else .8f)).clip(shape).background(if (mine) p.accent.copy(alpha = .3f).compositeOver(p.paper) else p.card).padding(horizontal = 14.dp, vertical = 10.dp),
            Arrangement.spacedBy(6.dp),
        ) {
            if (rich.status.isNotEmpty()) FlowRow(horizontalArrangement = Arrangement.spacedBy(10.dp)) { rich.status.forEach { Text(it, style = MaterialTheme.typography.labelSmall, color = p.accent) } }
            Text(body, style = MaterialTheme.typography.bodyLarge)
        }
    }
}

@Composable
private fun Composer(room: RoomState) {
    val app = app
    val b = room.buddy
    val sp = app.me?.special
    Column(Modifier.fillMaxWidth().background(palette.paper2.copy(alpha = .94f)), horizontalAlignment = Alignment.CenterHorizontally) {
        Column(Modifier.widthIn(max = 760.dp).fillMaxWidth().padding(horizontal = 8.dp, vertical = if (size.tight) 4.dp else 8.dp), Arrangement.spacedBy(6.dp)) {
            // ที่เหลือน้อย (มือถือแนวนอน หรือแป้นพิมพ์เปิดบนจอเล็ก): ปุ่มเหล่านี้อยู่ในเมนูแชทแล้ว
            if (size.visible >= 420.dp) LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp), contentPadding = PaddingValues(horizontal = 4.dp)) {
                item { Chip("ช่วยคิดคำตอบ", icon = "bulb", enabled = !room.sending) { app.sheet = { SuggestSheet(room) } } }
                item { Chip("*การกระทำ*", icon = "pen") { room.draft = room.draft.trimEnd().let { if (it.isEmpty()) "*" else "$it *" } } }
                if (b != null) item { val lv = LEVELS[app.levelOf(b.id) - 1]; Chip(lv.name, icon = lv.icon) { app.sheet = { LevelSheet(b.id) } } }
                if (sp?.available == true && (sp.free || sp.cost > 0)) item {
                    Chip(if (sp.free) "โมเดลพิเศษ ฟรี" else if (room.special) "โมเดลพิเศษ ${sp.cost} เหรียญ" else "โมเดลพิเศษ", sp.free || room.special, "spark") {
                        if (!sp.free) { room.special = !room.special; app.say(if (room.special) "เปิดแล้ว ใช้ ${sp.cost} เหรียญต่อคำตอบ หักเฉพาะตอนตอบสำเร็จ" else "ปิดโมเดลพิเศษแล้ว") }
                    }
                }
            }
            Row(verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                OutlinedTextField(
                    room.draft, { room.draft = it.take(2000) }, Modifier.weight(1f), placeholder = { Text("พิมพ์ข้อความ", maxLines = 1) }, maxLines = if (size.visible < 420.dp) 2 else 6,
                    shape = RoundedCornerShape(24.dp),
                    colors = OutlinedTextFieldDefaults.colors(unfocusedContainerColor = palette.field, focusedContainerColor = palette.field, unfocusedBorderColor = palette.line2),
                )
                val ready = room.draft.isNotBlank() && !room.sending && room.chat != null
                Box(
                    Modifier.padding(bottom = 4.dp).size(48.dp).clip(CircleShape).background(if (ready) palette.accent else palette.card).clickable(ready, "ส่ง") { room.send() }
                        .semantics { contentDescription = "ส่งข้อความ" }, Alignment.Center,
                ) { Ico("arrow-up", tint = if (ready) palette.onAccent else palette.muted) }
            }
        }
    }
}

/* ---------- แผ่นเมนูในห้องแชท ---------- */

@Composable
fun MenuRow(icon: String, title: String, sub: String? = null, danger: Boolean = false, onClick: () -> Unit) = Row(
    Modifier.fillMaxWidth().clip(MaterialTheme.shapes.medium).clickable(onClick = onClick).heightIn(min = 52.dp).padding(horizontal = 6.dp, vertical = 6.dp),
    Arrangement.spacedBy(14.dp), Alignment.CenterVertically,
) {
    Ico(icon, tint = if (danger) palette.bad else palette.accent)
    Column { Text(title, color = if (danger) palette.bad else palette.ink); if (sub != null) Hint(sub) }
}

@Composable
private fun RoomMenu(room: RoomState) {
    val app = app
    val b = room.buddy
    SheetTitle(b?.name ?: "แชท")
    room.bond?.let { Hint("${it.emoji} ${it.name} · ความสัมพันธ์ ${it.points} จาก 100 · ${it.desc}") }
    Column {
        MenuRow("bulb", "ช่วยคิดคำตอบ") { app.sheet = { SuggestSheet(room) } }
        MenuRow("book", "สิ่งที่บัดดี้จำได้") { app.sheet = { MemorySheet(room) } }
        if (b != null) {
            MenuRow(LEVELS[app.levelOf(b.id) - 1].icon, "ระดับการคุย", LEVELS[app.levelOf(b.id) - 1].name) { app.sheet = { LevelSheet(b.id) } }
            MenuRow("info", "ข้อมูลบัดดี้และรีวิว") { app.push(Screen.Buddy(b.id)) }
            MenuRow("plus", "เริ่มแชทใหม่กับ ${b.name}", "แชทนี้ยังเก็บไว้ในรายการ") { app.sheet = null; app.startChat(b.id) }
        }
        MenuRow("trash", "ลบแชทนี้", danger = true) { app.sheet = null; askDelete(app, room.id, b?.name ?: "บัดดี้") }
    }
}

@Composable
fun LevelSheet(buddyId: String?) {
    val app = app
    val now = if (buddyId == null) app.me?.level ?: 1 else app.levelOf(buddyId)
    SheetTitle("ระดับการคุย")
    Hint(if (buddyId == null) "ใช้กับบัดดี้ทุกตัวที่ไม่ได้ตั้งแยกไว้" else "ใช้กับบัดดี้ตัวนี้เท่านั้น มีผลตั้งแต่คำตอบถัดไป")
    LEVELS.forEachIndexed { i, lv ->
        Row(
            Modifier.fillMaxWidth().clip(MaterialTheme.shapes.medium).background(if (now == i + 1) palette.accent.copy(alpha = .22f) else palette.paper2).clickable { app.setLevel(buddyId, i + 1); app.sheet = null }.padding(14.dp),
            Arrangement.spacedBy(14.dp), Alignment.CenterVertically,
        ) {
            Ico(lv.icon, tint = palette.accent)
            Column(Modifier.weight(1f)) { Text(lv.name, style = MaterialTheme.typography.titleSmall); Hint(lv.desc) }
            if (now == i + 1) Ico("check", label = "ใช้อยู่", tint = palette.accent)
        }
    }
}

@Composable
private fun GiftSheet(room: RoomState) {
    val app = app
    var shop by remember { mutableStateOf<Shop?>(null) }
    var chosen by remember { mutableStateOf<Gift?>(null) }
    LaunchedEffect(Unit) { app.run { shop = app.api.get<Shop>("/api/shop") } }
    val coins = app.me?.wallet?.coins ?: 0
    SheetTitle("ให้ของขวัญ")
    Hint("มี $coins เหรียญ" + (shop?.let { " · ให้ได้วันละ ${it.giftsPerDay} ครั้งต่อบัดดี้" }.orEmpty()))
    val s = shop ?: return Box(Modifier.fillMaxWidth().heightIn(min = 90.dp)) { Spinner() }
    s.gifts.forEach { g ->
        Row(
            Modifier.fillMaxWidth().clip(MaterialTheme.shapes.medium).background(if (chosen == g) palette.accent.copy(alpha = .22f) else palette.paper2).clickable(coins >= g.price) { chosen = g }.padding(14.dp),
            Arrangement.spacedBy(12.dp), Alignment.CenterVertically,
        ) {
            Text(g.emoji, style = MaterialTheme.typography.headlineSmall)
            Column(Modifier.weight(1f)) { Text(g.name, color = if (coins >= g.price) palette.ink else palette.muted); Hint("ความสนิท +${g.bond}") }
            Text("${g.price} เหรียญ", style = MaterialTheme.typography.labelMedium, color = if (coins >= g.price) palette.ochre else palette.muted)
        }
    }
    PrimaryBtn(chosen?.let { "ให้${it.name} ${it.price} เหรียญ" } ?: "เลือกของขวัญ", Modifier.fillMaxWidth(), "gift", enabled = chosen != null) { chosen?.let { app.sheet = null; room.give(it) } }
}

@Composable
private fun SuggestSheet(room: RoomState) {
    val app = app
    var status by remember { mutableStateOf<SuggestStatus?>(null) }
    var out by remember { mutableStateOf<Suggestions?>(null) }
    var busy by remember { mutableStateOf(false) }
    val path = "/api/chats/${room.id}/suggest"
    LaunchedEffect(Unit) { app.run { status = app.api.get<SuggestStatus>(path) } }
    SheetTitle("ช่วยคิดคำตอบ")
    val s = status
    Hint(if (s == null) "กำลังตรวจสิทธิ์" else if (s.freeLeft > 0) "วันนี้ใช้ฟรีได้อีก ${s.freeLeft} ครั้ง" else "ใช้ ${s.cost} เหรียญต่อครั้ง")
    out?.options?.forEach { o ->
        Column(Modifier.fillMaxWidth().clip(MaterialTheme.shapes.medium).background(palette.paper2).clickable(onClickLabel = "ใช้คำตอบนี้") { room.draft = o.text; app.sheet = null }.padding(14.dp), Arrangement.spacedBy(3.dp)) {
            Text(o.tone, style = MaterialTheme.typography.labelMedium, color = palette.accent)
            Text(o.text)
        }
    }
    val label = when { s == null || s.freeLeft > 0 -> "ฟรี"; else -> "${s.cost} เหรียญ" }
    PrimaryBtn(if (out == null) "คิดให้ 3 แบบ ($label)" else "คิดใหม่ ($label)", Modifier.fillMaxWidth(), "bulb", enabled = s != null, busy = busy) {
        busy = true
        app.run(onError = { busy = false; app.say(it.message.orEmpty()) }) {
            val r = app.api.send<Suggestions>("POST", path)
            out = r; status = r.status; app.setWallet(r.wallet); busy = false
        }
    }
}

@Composable
private fun MemorySheet(room: RoomState) {
    val app = app
    var mem by remember { mutableStateOf<Memory?>(null) }
    val path = "/api/chats/${room.id}/memory"
    LaunchedEffect(Unit) { app.run { mem = app.api.get<Memory>(path) } }
    SheetTitle("สิ่งที่บัดดี้จำได้")
    val m = mem ?: return Box(Modifier.fillMaxWidth().heightIn(min = 90.dp)) { Spinner() }
    fun forget(line: String?) = app.run { mem = m.copy(facts = app.api.send<Memory>("POST", "$path/forget", if (line == null) obj() else obj("line" to line)).facts) }
    val facts = m.facts.lines().filter { it.isNotBlank() }
    Heading("เกี่ยวกับคุณ")
    if (facts.isEmpty()) Hint("ยังไม่มี คุยกันอีกหน่อย บัดดี้จะเริ่มจำเรื่องของคุณ")
    facts.forEach { line ->
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(line.trim().removePrefix("-").trim(), Modifier.weight(1f), color = palette.ink2)
            IconBtn("close", "ลืมเรื่องนี้") { forget(line) }
        }
    }
    if (facts.isNotEmpty()) GhostBtn("ลืมทั้งหมด", icon = "trash", danger = true) {
        app.confirm = AppState.Confirm("ให้บัดดี้ลืมทุกอย่างเกี่ยวกับคุณ", "มีผลกับทุกแชทกับบัดดี้ตัวนี้ และเอากลับมาไม่ได้", "ลืมทั้งหมด", true) { forget(null) }
    }
    Heading("เรื่องราวในแชทนี้")
    Text(m.story.ifBlank { "ยังไม่มีบทสรุป" }, color = palette.ink2, style = MaterialTheme.typography.bodySmall)
}

@Composable
private fun EditSheet(room: RoomState, m: Message) {
    var text by remember(m.id) { mutableStateOf(splitRel(m.content).second) }
    Row(verticalAlignment = Alignment.CenterVertically) {
        Text("แก้ข้อความ", Modifier.weight(1f), style = MaterialTheme.typography.titleLarge)
        IconBtn("close", "ปิด") { room.editing = null }
    }
    Field(text, { text = it }, if (m.mine) "ข้อความของคุณ" else "คำตอบของบัดดี้", lines = 4)
    PrimaryBtn("บันทึก", Modifier.fillMaxWidth(), enabled = text.isNotBlank()) { room.saveEdit(text.trim(), false) }
    if (m.mine) {
        GhostBtn("บันทึกแล้วให้บัดดี้ตอบใหม่", Modifier.fillMaxWidth(), "refresh", enabled = text.isNotBlank()) { room.saveEdit(text.trim(), true) }
        Hint("ถ้าให้ตอบใหม่ ข้อความหลังจากนี้ทั้งหมดจะถูกลบ")
    }
}
