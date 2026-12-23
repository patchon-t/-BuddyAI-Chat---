package app.buddyai.ui

import androidx.compose.animation.AnimatedContent
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.unit.sp
import app.buddyai.Bond
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.interaction.MutableInteractionSource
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
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.semantics.clearAndSetSemantics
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
import app.buddyai.SystemBack
import app.buddyai.liveText
import app.buddyai.obj
import app.buddyai.parseRich
import app.buddyai.splitRel
import kotlinx.coroutines.launch

@Composable
fun RoomScreen(room: RoomState, showBack: Boolean) {
    val app = app
    val b = room.buddy
    Box(Modifier.fillMaxSize()) {
        if (b?.backgroundUrl != null) {
            Photo(b.backgroundUrl, null, Modifier.fillMaxSize())
            Box(Modifier.fillMaxSize().background(palette.paper.copy(alpha = .72f)))
        }
        if (b != null && app.levelOf(b.id) == 4) Vignette()
        Column(Modifier.fillMaxSize()) {
            AnimatedContent(room.selected.isEmpty(), transitionSpec = { fadeIn(tween(160)) togetherWith fadeOut(tween(100)) }) { if (it) RoomHead(room, showBack) else SelectHead(room) }
            // แถวนี้ซ่อนเมื่อที่เหลือน้อย ข้อความสำคัญกว่า
            if (size.visible >= 480.dp) room.bond?.let { BondBar(it) { app.sheet = { BondSheet(room) } } }
            when {
                room.chat == null && room.error != null -> Empty("globe", "เปิดแชทไม่ได้", room.error.orEmpty(), Modifier.weight(1f)) { PrimaryBtn("ลองใหม่", icon = "refresh") { room.reload() } }
                room.chat == null -> Column(Modifier.weight(1f).fillMaxWidth().padding(size.edge), Arrangement.spacedBy(14.dp, Alignment.Bottom)) { Skeleton(Modifier.fillMaxWidth(.7f).height(84.dp)); Skeleton(Modifier.align(Alignment.End).fillMaxWidth(.45f).height(46.dp)); Skeleton(Modifier.fillMaxWidth(.8f).height(110.dp)) }
                else -> Messages(room, Modifier.weight(1f))
            }
            Composer(room)
        }
    }
    LaunchedEffect(room.id, b?.id, room.chat != null, app.levelsLoaded) {
        if (b != null && room.chat != null && app.me != null && app.sheet == null && app.askLevelOnce(b.id)) app.sheet = { LevelSheet(b.id, first = true) }
    }
    SheetHost(room.editing, { room.editing = null }) { EditSheet(room, it) }
}

/** ขอบแดงเต้นช้าๆ ของโซนอันตราย */
@Composable
private fun Vignette() {
    val a by rememberInfiniteTransition().animateFloat(.35f, 1f, infiniteRepeatable(tween(2000, easing = FastOutSlowInEasing), RepeatMode.Reverse))
    val red = palette.accent
    Box(Modifier.fillMaxSize().graphicsLayer { alpha = a }.drawBehind { drawRect(Brush.radialGradient(.55f to Color.Transparent, 1f to red.copy(alpha = .26f), center = center, radius = size.maxDimension * .62f)) })
}

/** แถบความสัมพันธ์ -100 ถึง 100 เลขเด้งและลอยขึ้นเมื่อเปลี่ยน แตะเพื่อดูว่าแต่ละระดับคืออะไร */
@Composable
private fun BondBar(bond: Bond, onClick: () -> Unit) {
    val points = bond.points
    val at by animateFloatAsState((points.coerceIn(-100, 100) + 100) / 200f, spring(.52f, 170f))
    val start = remember { mutableIntStateOf(points) }
    var delta by remember { mutableIntStateOf(0) }
    val float = remember { Animatable(1f) }
    LaunchedEffect(points) {
        val d = points - start.intValue
        if (d != 0) { start.intValue = points; delta = d; float.snapTo(0f); float.animateTo(1f, tween(1400)) }
    }
    val good = palette.accent; val cold = Color(0xFF6A7CFF); val track = palette.line; val mid = palette.line2
    val tone = if (points < 0) cold else good
    Row(
        Modifier.fillMaxWidth().background(palette.card.copy(alpha = .88f).compositeOver(palette.paper)).clickable(onClickLabel = "ดูรายละเอียดความสนิท", onClick = onClick)
            .semantics(true) { contentDescription = "ความสัมพันธ์ $points จาก 100 ${bond.name}" }.padding(start = 14.dp, end = 14.dp, top = 8.dp, bottom = 6.dp),
        Arrangement.spacedBy(12.dp), Alignment.CenterVertically,
    ) {
        Column(Modifier.widthIn(min = 74.dp).clearAndSetSemantics {}) {
            Text(bond.name, style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.Bold, maxLines = 1)
            Text("ค่าความสัมพันธ์", style = MaterialTheme.typography.labelSmall.copy(fontSize = 11.sp), color = palette.muted, maxLines = 1)
        }
        Column(Modifier.weight(1f).clearAndSetSemantics {}) {
            BoxWithConstraints(Modifier.fillMaxWidth().padding(horizontal = 14.dp).height(22.dp)) {
                val pill = 38.dp
                Box(Modifier.fillMaxSize().drawBehind {
                    val y = center.y; val w = 8.dp.toPx(); val r = w / 2; val x = size.width * at
                    drawLine(track, Offset(r, y), Offset(size.width - r, y), w, StrokeCap.Round)
                    if (points != 0) drawLine(Brush.horizontalGradient(if (points < 0) listOf(tone, tone.copy(alpha = .45f)) else listOf(tone.copy(alpha = .55f), tone), minOf(center.x, x), maxOf(center.x, x) + 1f), Offset(center.x, y), Offset(x.coerceIn(minOf(r, center.x), maxOf(size.width - r, center.x)), y), w, StrokeCap.Round)
                    drawLine(mid, Offset(center.x, y - 7.dp.toPx()), Offset(center.x, y + 7.dp.toPx()), 2.dp.toPx(), StrokeCap.Round)
                })
                val left = maxWidth * at - pill / 2
                Box(Modifier.offset(x = left).bump(points).size(pill, 22.dp).background(palette.card, CircleShape).border(2.dp, tone, CircleShape), Alignment.Center) {
                    Text(if (points > 0) "+$points" else "$points", style = MaterialTheme.typography.labelSmall.copy(fontSize = 11.5.sp, fontWeight = FontWeight.Bold), maxLines = 1, softWrap = false)
                }
                if (delta != 0 && float.value < 1f) Text(
                    if (delta > 0) "+$delta" else "$delta",
                    Modifier.offset(x = left + 8.dp).graphicsLayer { val t = float.value; translationY = (6 - 34 * t).dp.toPx(); alpha = if (t < .15f) t / .15f else 1 - (t - .15f) / .85f; scaleX = 1.2f; scaleY = 1.2f },
                    style = MaterialTheme.typography.labelLarge, color = if (delta > 0) palette.accent else Color(0xFF8B9AFF),
                )
            }
            Row(Modifier.fillMaxWidth().padding(horizontal = 6.dp)) {
                val end = MaterialTheme.typography.labelSmall.copy(fontSize = 10.sp, lineHeight = 13.sp)
                Text("-100", Modifier.weight(1f), style = end, color = palette.muted); Text("+100", style = end, color = palette.muted)
            }
        }
    }
    Line()
}

/** เส้นคั่นบางๆ ระหว่างแถบ */
@Composable
fun Line() = Box(Modifier.fillMaxWidth().height(1.dp).background(palette.line))

@Composable
private fun RoomHead(room: RoomState, showBack: Boolean) {
    val app = app
    val b = room.buddy
    val tight = size.tight
    Column {
        Row(
            Modifier.fillMaxWidth().background(palette.card.copy(alpha = .94f).compositeOver(palette.paper)).padding(start = if (showBack) 2.dp else 14.dp, end = 4.dp).heightIn(min = if (tight) 48.dp else 60.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (showBack) IconBtn("back", "ย้อนกลับ", tint = palette.ink) { app.back() }
            Row(
                Modifier.weight(1f).clip(MaterialTheme.shapes.medium).clickable(b != null, "ดูข้อมูลบัดดี้") { b?.let { app.push(Screen.Buddy(it.id)) } }.padding(vertical = 5.dp),
                Arrangement.spacedBy(8.dp), Alignment.CenterVertically,
            ) {
                BuddyArt(b, Modifier.border(1.dp, palette.line2, CircleShape).padding(1.dp).size(if (tight) 32.dp else 40.dp), emojiSize = 19)
                Text(b?.name.orEmpty(), style = MaterialTheme.typography.titleMedium.copy(fontSize = 17.sp, fontWeight = FontWeight.Bold), maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            if (b != null) IconBtn("layers", "แชททั้งหมดกับบัดดี้ตัวนี้", tint = palette.ink) { app.sheet = { ThreadsSheet(b.id, room.id) } }
            IconBtn("gift", "ให้ของขวัญ", tint = palette.ink, enabled = !room.sending && room.chat != null) { app.sheet = { GiftSheet(room) } }
            if (b != null) IconBtn("info", "ข้อมูลบัดดี้", tint = palette.ink) { app.push(Screen.Buddy(b.id)) }
        }
        Line()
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
            if (!only.mine && only.id > 0) IconBtn("flag", "รายงานข้อความ AI") { app.sheet = { ReportSheet("รายงานข้อความ AI", "/api/chats/${room.id}/report", only.id) }; room.selected = emptySet() }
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
    // ข้อความที่มาหลังเปิดห้องเท่านั้นที่มีภาพเคลื่อนไหว
    val opened = remember(room) { chat.messages.maxOfOrNull { it.id } ?: 0 }
    val shown = remember(chat.messages, room.replacing) { chat.messages.filter { it.id != room.replacing }.asReversed() }
    val away by remember { derivedStateOf { list.firstVisibleItemIndex > 2 } }
    val nearTop by remember { derivedStateOf { (list.layoutInfo.visibleItemsInfo.lastOrNull()?.index ?: 0) >= list.layoutInfo.totalItemsCount - 5 } }
    LaunchedEffect(nearTop, chat.messages.size, room.sending) { if (nearTop) room.loadMore() }
    LaunchedEffect(room.sending) { if (room.sending) list.animateScrollToItem(0) }
    Box(modifier.fillMaxWidth()) {
        // เรียงจากล่างขึ้นบน: ข้อความใหม่ติดขอบล่างเสมอ และเลื่อนตามแป้นพิมพ์เอง
        LazyColumn(Modifier.fillMaxSize(), list, PaddingValues(horizontal = size.edge, vertical = 14.dp), reverseLayout = true, horizontalAlignment = Alignment.CenterHorizontally) {
            item(key = "tail") { Tail(room) }
            itemsIndexed(shown, key = { i, m -> if (m.id > 0) m.id else "new$i" }) { _, m -> Bubble(room, b, m, m.id > opened) }
            item(key = "head") {
                Column(Modifier.widthIn(max = 720.dp).fillMaxWidth().padding(bottom = 12.dp), Arrangement.spacedBy(8.dp), Alignment.CenterHorizontally) {
                    if (chat.hasMore) CircularProgressIndicator(Modifier.size(22.dp), strokeWidth = 2.dp)
                    else if (!b?.scene.isNullOrBlank()) Column(Modifier.fillMaxWidth().clip(MaterialTheme.shapes.medium).background(palette.accent.copy(alpha = .13f).compositeOver(palette.paper)).dashed(palette.accent.copy(alpha = .6f)).padding(16.dp), Arrangement.spacedBy(4.dp)) {
                        Text("ฉากเปิด", style = MaterialTheme.typography.labelMedium, color = palette.accent)
                        Text(app.fill(b.scene, b.name), style = MaterialTheme.typography.bodySmall, color = palette.ink2, fontStyle = FontStyle.Italic)
                    }
                    Hint("ทุกข้อความของบัดดี้สร้างโดย AI เป็นเรื่องแต่ง")
                }
            }
        }
        AnimatedVisibility(away, Modifier.align(Alignment.BottomEnd).padding(14.dp), enter = scaleIn(bouncy()) + fadeIn(), exit = scaleOut() + fadeOut()) {
            Box(
                Modifier.shadow(10.dp, CircleShape).tap(CircleShape, to = .9f) { scope.launch { list.animateScrollToItem(0) } }.size(46.dp).background(palette.card).border(1.dp, palette.line2, CircleShape)
                    .semantics { contentDescription = "ไปข้อความล่าสุด" }, Alignment.Center,
            ) { Ico("arrow-up", tint = palette.accent, size = 20.dp, modifier = Modifier.graphicsLayer { rotationZ = 180f }) }
        }
    }
}

private fun Modifier.dashed(color: Color) = drawBehind {
    drawRoundRect(color, cornerRadius = CornerRadius(18.dp.toPx()), style = Stroke(1.5.dp.toPx() * 2, pathEffect = PathEffect.dashPathEffect(floatArrayOf(7.dp.toPx(), 5.dp.toPx()))))
}

/** ใต้ข้อความล่าสุด: คำตอบที่กำลังไหลมา ข้อผิดพลาด หรือปุ่มเล่าต่อ / ตอบใหม่ */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun Tail(room: RoomState) = Column(Modifier.widthIn(max = 720.dp).fillMaxWidth(), Arrangement.spacedBy(8.dp)) {
    val b = room.buddy
    if (room.sending) {
        val text = liveText(room.live)
        Row(Modifier.rise().padding(vertical = 5.dp), Arrangement.spacedBy(8.dp)) {
            Face(b)
            if (text.isBlank()) Box(Modifier.background(palette.card, THEIRS).border(1.dp, palette.line, THEIRS).padding(horizontal = 14.dp, vertical = 6.dp).semantics { contentDescription = "${b?.name.orEmpty()} กำลังพิมพ์" }) { TypingDots() }
            else RichBubble(app.fill(text, b?.name.orEmpty()), false, true)
        }
        return@Column
    }
    room.error?.let { Text(it, color = palette.bad, style = MaterialTheme.typography.bodySmall) }
    val messages = room.chat?.messages.orEmpty()
    if (room.waiting) return@Column PrimaryBtn("ให้ ${b?.name.orEmpty()} ตอบ", icon = "refresh") { room.regenerate() }
    val last = messages.lastOrNull()
    FlowRow(Modifier.padding(start = if (size.width >= 360.dp) 38.dp else 0.dp, top = 4.dp, bottom = 4.dp), Arrangement.spacedBy(6.dp), Arrangement.spacedBy(6.dp)) {
        Act("เล่าต่อ", "send", true) { room.continueStory() }
        if (messages.size > 1) {
            Act("ตอบใหม่", "refresh") { room.regenerate() }
            Act("ให้ตรงคาแรกเตอร์", "user") { room.regenerate("character") }
            Act("ตอบให้ดีกว่านี้", "spark") { room.regenerate("better") }
            if (last != null && last.id > 0) Act("แก้ไข", "pen") { room.editing = last }
        }
    }
}

/** ปุ่มเล็กใต้คำตอบล่าสุด */
@Composable
private fun Act(text: String, icon: String, main: Boolean = false, onClick: () -> Unit) {
    val tone = if (main) palette.accent else palette.muted
    Row(
        Modifier.tap(CircleShape, to = .94f, onClick = onClick).border(1.dp, if (main) palette.accent else palette.line2, CircleShape).heightIn(min = 32.dp).padding(horizontal = 12.dp),
        Arrangement.spacedBy(5.dp), Alignment.CenterVertically,
    ) { Ico(icon, tint = tone, size = 14.dp); Text(text, style = MaterialTheme.typography.labelSmall, fontWeight = if (main) FontWeight.SemiBold else null, color = tone, maxLines = 1) }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun Bubble(room: RoomState, b: Buddy?, m: Message, fresh: Boolean) {
    val app = app
    val (rel, text) = remember(m.content) { splitRel(m.content) }
    val on = m.id in room.selected
    val toggle = { if (m.id > 0) room.selected = if (on) room.selected - m.id else room.selected + m.id }
    val source = remember { MutableInteractionSource() }
    val mark by animateColorAsState(if (on) palette.accent.copy(alpha = .18f) else Color.Transparent)
    Row(
        Modifier.rise(0, m.id < 0, distance = 26.dp).widthIn(max = 720.dp).fillMaxWidth().press(source, .98f).clip(MaterialTheme.shapes.medium).background(mark)
            .combinedClickable(source, null, enabled = m.id > 0, onClickLabel = if (room.selected.isEmpty()) null else "เลือก", onLongClickLabel = "เลือกข้อความ", onLongClick = toggle) { if (room.selected.isNotEmpty()) toggle() }
            .padding(vertical = 5.dp),
        if (m.mine) Arrangement.End else Arrangement.spacedBy(8.dp),
    ) {
        if (!m.mine) Face(b)
        Column(horizontalAlignment = if (m.mine) Alignment.End else Alignment.Start, verticalArrangement = Arrangement.spacedBy(3.dp)) {
            if (rel != 0) RelChip(rel, fresh)
            RichBubble(if (m.mine) text else app.fill(text, b?.name.orEmpty()), m.mine, false)
        }
    }
}

private val THEIRS = RoundedCornerShape(6.dp, 20.dp, 20.dp, 20.dp)
private val OURS = RoundedCornerShape(20.dp, 6.dp, 20.dp, 20.dp)

/** รูปเล็กข้างข้อความ จอแคบมากไม่แสดงเพื่อเหลือที่ให้ข้อความ */
@Composable
private fun Face(b: Buddy?) { if (size.width >= 360.dp) BuddyArt(b, Modifier.size(30.dp), emojiSize = 15) }

@Composable
private fun RelChip(rel: Int, pop: Boolean) {
    val t = remember { Animatable(if (pop) 0f else 1f) }
    LaunchedEffect(Unit) { t.animateTo(1f, spring(.5f, 260f)) }
    val tone = if (rel > 0) palette.ok else palette.bad
    Row(
        Modifier.graphicsLayer { scaleX = .6f + .4f * t.value; scaleY = scaleX; alpha = t.value.coerceIn(0f, 1f) }.background(tone.copy(alpha = .16f).compositeOver(palette.paper), CircleShape).padding(horizontal = 10.dp, vertical = 4.dp),
        Arrangement.spacedBy(5.dp), Alignment.CenterVertically,
    ) { Ico("heart", tint = tone, size = 13.dp); Text("ความสัมพันธ์ ${if (rel > 0) "+$rel" else "$rel"}", style = MaterialTheme.typography.labelSmall, color = tone) }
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
                    color = when { mine -> if (act) Color.White.copy(alpha = .88f) else Color.White; x.emphasis -> p.ochre; act -> p.muted; else -> p.ink },
                    fontStyle = if (act) FontStyle.Italic else null, fontWeight = if (x.emphasis) FontWeight.Bold else null,
                    background = if (x.emphasis) (if (mine) Color.White else p.ochre).copy(alpha = if (mine) .22f else .14f) else Color.Unspecified,
                )) { append(x.text) }
            }
        }
    }
    val shape = if (mine) OURS else THEIRS
    val fill = if (mine) p.accent else p.card
    BoxWithConstraints {
        Column(
            Modifier.widthIn(max = maxWidth * (if (maxWidth < 500.dp) .9f else .8f)).background(fill, shape).then(if (mine) Modifier else Modifier.border(1.dp, p.line, shape)).padding(horizontal = 16.dp, vertical = 11.dp),
            Arrangement.spacedBy(6.dp),
        ) {
            if (rich.status.isNotEmpty()) FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(5.dp)) { rich.status.forEach { Text(it, Modifier.background(p.accent.copy(alpha = .16f), CircleShape).padding(horizontal = 9.dp, vertical = 3.dp), style = MaterialTheme.typography.labelSmall, color = p.ink2) } }
            Text(body, style = MaterialTheme.typography.bodyMedium)
        }
    }
}

@Composable
private fun Composer(room: RoomState) {
    val app = app
    val b = room.buddy
    var tools by remember(room) { mutableStateOf(false) }
    val focus = remember { FocusRequester() }
    // ตำแหน่งเคอร์เซอร์อยู่ที่นี่ ตัวข้อความอยู่ใน room (ที่อื่นใส่ข้อความให้ได้ เช่น คำสั่งลัด เคอร์เซอร์จะไปอยู่ท้าย)
    var last by remember(room) { mutableStateOf(TextFieldValue(room.draft, TextRange(room.draft.length))) }
    val field = if (last.text == room.draft) last else TextFieldValue(room.draft, TextRange(room.draft.length))
    fun set(v: TextFieldValue) { if (v.text.length <= 2000) { last = v; room.draft = v.text } }
    /** ครอบคำที่เลือกไว้ ไม่ได้เลือกก็ใส่คู่แล้ววางเคอร์เซอร์ไว้ตรงกลาง */
    fun wrap(mark: String) {
        val from = field.selection.min; val to = field.selection.max; val t = field.text
        val pad = if (from == to && from > 0 && !t[from - 1].isWhitespace()) " " else ""
        val at = if (from == to) from + pad.length + 1 else to + 2
        set(TextFieldValue(t.substring(0, from) + pad + mark + t.substring(from, to) + mark + t.substring(to), TextRange(at)))
        focus.requestFocus()
    }
    SystemBack(tools) { tools = false }
    val roomy = size.visible >= 420.dp
    Column(Modifier.fillMaxWidth().background(palette.card), horizontalAlignment = Alignment.CenterHorizontally) {
        Line()
        Column(Modifier.widthIn(max = 760.dp).fillMaxWidth()) {
            // ที่เหลือน้อย (มือถือแนวนอน หรือแป้นพิมพ์เปิดบนจอเล็ก): ปุ่มเหล่านี้ย้ายไปอยู่ในถาดเครื่องมือ
            if (roomy) QuickBar(room, ::wrap)
            AnimatedVisibility(tools, enter = expandVertically(tween(240, easing = EaseUp)) + fadeIn(tween(200)), exit = shrinkVertically(tween(180)) + fadeOut(tween(120))) { ToolTray(room, !roomy, ::wrap) { tools = false } }
            Row(Modifier.padding(horizontal = 8.dp, vertical = if (size.tight) 5.dp else 10.dp), verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                val turn by animateFloatAsState(if (tools) 45f else 0f, bouncy())
                Box(
                    Modifier.tap(CircleShape, to = .9f) { tools = !tools }.size(46.dp).semantics { contentDescription = if (tools) "ปิดเครื่องมือ" else "เครื่องมือ" }, Alignment.Center,
                ) { Ico("plus", tint = palette.accent, modifier = Modifier.graphicsLayer { rotationZ = turn }) }
                var focused by remember { mutableStateOf(false) }
                val line by animateColorAsState(if (focused) palette.accent else palette.line2)
                BasicTextField(
                    field, ::set, Modifier.weight(1f).focusRequester(focus).onFocusChanged { focused = it.isFocused }, maxLines = if (size.visible < 420.dp) 2 else 6,
                    textStyle = MaterialTheme.typography.bodyMedium.copy(color = palette.ink), cursorBrush = SolidColor(palette.accent),
                    decorationBox = { inner ->
                        Box(Modifier.heightIn(min = 46.dp).background(palette.field, RoundedCornerShape(24.dp)).border(1.dp, line, RoundedCornerShape(24.dp)).padding(horizontal = 18.dp, vertical = 10.dp), Alignment.CenterStart) {
                            if (field.text.isEmpty()) Text("พิมพ์ข้อความ…", style = MaterialTheme.typography.bodyMedium, color = palette.muted, maxLines = 1)
                            inner()
                        }
                    },
                )
                val free = !room.sending && room.chat != null
                Spacer(Modifier.width(2.dp))
                Box(
                    Modifier.graphicsLayer { alpha = if (free) 1f else .4f }.shadow(if (free) 8.dp else 0.dp, CircleShape, ambientColor = palette.accent, spotColor = palette.accent)
                        .tap(CircleShape, free, "ส่ง", .86f) { tools = false; room.send() }.size(46.dp).background(palette.accent).semantics { contentDescription = "ส่งข้อความ" }, Alignment.Center,
                ) { Ico("arrow-up", tint = palette.onAccent, size = 20.dp, modifier = Modifier.bump(room.draft.isNotBlank())) }
            }
        }
    }
}

/** ปุ่มลัดเหนือช่องพิมพ์ แถวเดียวเลื่อนได้: เล่นเป็นใคร ระดับการคุย เครื่องหมาย และคำสั่งลัดของผู้เล่น */
@Composable
private fun QuickBar(room: RoomState, wrap: (String) -> Unit) {
    val app = app
    val me = app.me ?: return
    val b = room.buddy ?: return
    val sp = me.special
    LazyRow(Modifier.fillMaxWidth().padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically, contentPadding = PaddingValues(horizontal = 10.dp)) {
        item {
            val name = app.personas?.personas?.find { it.active }?.name ?: me.displayName
            Quick(buildAnnotatedString { append("เล่นเป็น "); withStyle(SpanStyle(color = palette.ink, fontWeight = FontWeight.Bold)) { append(name) } }, "user", Look.Field) { app.sheet = { PersonaSwitch() } }
        }
        item { val lv = LEVELS[app.levelOf(b.id) - 1]; Quick(AnnotatedString(lv.name, SpanStyle(color = palette.ink, fontWeight = FontWeight.SemiBold)), lv.icon, Look.Field) { app.sheet = { LevelSheet(b.id) } } }
        if (sp?.available == true && (sp.free || sp.cost > 0)) item {
            val on = sp.free || room.special
            Quick(AnnotatedString(if (sp.free) "โมเดลพิเศษ ฟรี" else if (on) "โมเดลพิเศษ ${sp.cost} เหรียญ" else "โมเดลพิเศษ"), "spark", if (on) Look.On else Look.Field) {
                if (!sp.free) { room.special = !room.special; app.say(if (room.special) "เปิดแล้ว ใช้ ${sp.cost} เหรียญต่อคำตอบ หักเฉพาะตอนตอบสำเร็จ" else "ปิดโมเดลพิเศษแล้ว") }
            }
        }
        item { Box(Modifier.size(1.dp, 18.dp).background(palette.line)) }
        item { Quick(AnnotatedString("การกระทำ"), "asterisk", Look.Soft) { wrap("*") } }
        item { Quick(AnnotatedString("ตัวเน้น"), "quote", Look.Soft) { wrap("\"") } }
        items(app.shortcuts.shortcuts, key = { it.id }) { x -> Quick(AnnotatedString(x.name), null, Look.Soft) { room.useShortcut(x) } }
        item { Quick(AnnotatedString("คำสั่งลัด"), "plus", Look.Add) { app.sheet = { ShortcutEditor() } } }
    }
}

private enum class Look { Field, Soft, On, Add }

@Composable
private fun Quick(text: AnnotatedString, icon: String?, look: Look, onClick: () -> Unit) {
    val soft = palette.accent.copy(alpha = .16f)
    Row(
        Modifier.tap(CircleShape, to = .94f, onClick = onClick).background(when (look) { Look.Field -> palette.field; Look.Add -> Color.Transparent; else -> soft })
            .border(1.dp, when (look) { Look.Soft -> Color.Transparent; Look.On -> palette.accent; else -> palette.line }, CircleShape).heightIn(min = 34.dp).widthIn(max = 190.dp).padding(horizontal = 12.dp),
        Arrangement.spacedBy(5.dp), Alignment.CenterVertically,
    ) {
        if (icon != null) Ico(icon, size = 14.dp, tint = if (look == Look.Add) palette.muted else palette.accent)
        Text(text, style = MaterialTheme.typography.labelMedium, color = when (look) { Look.Soft, Look.On -> palette.ink; Look.Add -> palette.muted; else -> palette.ink2 }, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

private class Tool(val icon: String, val name: String, val cost: String? = null, val enabled: Boolean = true, val go: () -> Unit)

/** ถาดเครื่องมือ: กางจากปุ่มบวก ไอคอนทยอยเด้งขึ้น */
@Composable
private fun ToolTray(room: RoomState, small: Boolean, wrap: (String) -> Unit, close: () -> Unit) {
    val app = app
    val b = room.buddy
    val free = !room.sending && room.chat != null
    var suggest by remember(room) { mutableStateOf<SuggestStatus?>(null) }
    LaunchedEffect(room) { app.run(onError = {}) { suggest = app.api.get<SuggestStatus>("/api/chats/${room.id}/suggest") } }
    val cost = suggest?.let { if (it.freeLeft > 0) "ฟรี ${it.freeLeft}/${it.freePerDay}" else "${it.cost} เหรียญ" } ?: " "
    val tools = listOfNotNull(
        Tool("command", "คำสั่งลัด") { app.sheet = { ShortcutSheet(room) } },
        Tool("spark", "ช่วยคิดคำตอบ", cost, free) { app.sheet = { SuggestSheet(room) } },
        Tool("wallet", "กระเป๋าบัดดี้", "10 เหรียญ", room.chat != null) { app.sheet = { PeekSheet(room) } },
        Tool("bug", "รายงานปัญหา") { app.sheet = { BugSheet(room) } },
        if (small) Tool("asterisk", "การกระทำ") { wrap("*") } else null,
        if (small) Tool("quote", "ตัวเน้น") { wrap("\"") } else null,
        if (small) Tool("user", "เล่นเป็น") { app.sheet = { PersonaSwitch() } } else null,
        if (small && b != null) Tool(LEVELS[app.levelOf(b.id) - 1].icon, "ระดับ") { app.sheet = { LevelSheet(b.id) } } else null,
    )
    @Composable fun tile(i: Int, t: Tool, m: Modifier) = Column(
        m.rise(i).graphicsLayer { alpha = if (t.enabled) 1f else .4f }.tap(MaterialTheme.shapes.small, t.enabled, to = .9f) { close(); t.go() }.padding(vertical = 8.dp), Arrangement.spacedBy(4.dp), Alignment.CenterHorizontally,
    ) {
        Box(Modifier.size(44.dp).background(palette.accent.copy(alpha = .16f), RoundedCornerShape(15.dp)), Alignment.Center) { Ico(t.icon, tint = palette.accent, size = 22.dp) }
        Text(t.name, style = MaterialTheme.typography.labelSmall, color = palette.ink2, maxLines = 1, overflow = TextOverflow.Ellipsis)
        if (t.cost != null) Text(t.cost, style = MaterialTheme.typography.labelSmall.copy(fontSize = 10.5.sp, lineHeight = 13.sp), color = palette.muted, maxLines = 1)
    }
    Column(Modifier.padding(top = 8.dp)) {
        if (!small) { Line(); Row(Modifier.padding(horizontal = 8.dp).padding(top = 6.dp)) { tools.forEachIndexed { i, t -> tile(i, t, Modifier.weight(1f)) } }; Line() }
        else LazyRow { itemsIndexed(tools) { i, t -> tile(i, t, Modifier.width(88.dp)) } }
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

/** first = ถามก่อนเริ่มคุยครั้งแรก */
@Composable
fun LevelSheet(buddyId: String?, first: Boolean = false) {
    val app = app
    val b = buddyId?.let { app.buddy(it) }
    val own = buddyId == null || buddyId in app.levels
    val now = if (buddyId == null) app.me?.level ?: 1 else app.levelOf(buddyId)
    SheetTitle(if (b != null) "ระดับการคุยกับ ${b.name}" else "ระดับการคุย")
    Hint(
        if (buddyId == null) "ใช้กับบัดดี้ทุกตัวที่ไม่ได้ตั้งแยกไว้"
        else (if (first) "เลือกบรรยากาศการคุยกับ ${b?.name.orEmpty()} ก่อนเริ่มนะ " else "") + "ตั้งแยกได้ทุกบัดดี้ ไม่กระทบตัวอื่น เปลี่ยนได้ตลอดที่ปุ่มข้าง “เล่นเป็น”",
    )
    LEVELS.forEachIndexed { i, lv ->
        val on = own && now == i + 1
        val shape = RoundedCornerShape(14.dp)
        Row(
            Modifier.fillMaxWidth().tap(shape) { app.setLevel(buddyId, i + 1); app.sheet = null }.background(if (on) palette.accent.copy(alpha = .16f) else palette.field).border(1.dp, if (on) palette.accent else palette.line, shape).padding(horizontal = 14.dp, vertical = 12.dp),
            Arrangement.spacedBy(12.dp), Alignment.CenterVertically,
        ) {
            Box(Modifier.size(34.dp).background(palette.accent.copy(alpha = .16f), CircleShape), Alignment.Center) { Ico(lv.icon, tint = palette.accent, size = 18.dp) }
            Column(Modifier.weight(1f)) { Text("ระดับ ${if (i == 3) "สูงสุด" else "${i + 1}"} · ${lv.name}", style = MaterialTheme.typography.titleSmall); Hint(lv.desc) }
            if (on) Ico("check", label = "ใช้อยู่", tint = palette.accent)
        }
    }
    if (buddyId != null) GhostBtn("ใช้ค่าเริ่มต้นของบัญชี (${LEVELS[((app.me?.level ?: 1) - 1).coerceIn(0, 3)].name})" + if (own) "" else " · ใช้อยู่", Modifier.fillMaxWidth()) { app.setLevel(buddyId, null); app.sheet = null }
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
    val s = shop ?: return SkeletonRows()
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
fun MemorySheet(chatId: String) {
    val app = app
    var mem by remember { mutableStateOf<Memory?>(null) }
    val path = "/api/chats/$chatId/memory"
    LaunchedEffect(Unit) { app.run { mem = app.api.get<Memory>(path) } }
    SheetTitle("สิ่งที่บัดดี้จำได้")
    val m = mem ?: return SkeletonRows()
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
