package app.buddyai.ui

import app.buddyai.Tab
import app.buddyai.Board
import app.buddyai.Badge
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.layout.layout
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.animation.core.animateIntAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Image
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
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.itemsIndexed
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import app.buddyai.AppState
import app.buddyai.Buddy
import app.buddyai.Reviews
import app.buddyai.Screen
import app.buddyai.compact
import app.buddyai.grouped
import app.buddyai.obj
import app.buddyai.res.Res
import app.buddyai.res.logo
import kotlin.math.roundToInt
import kotlinx.coroutines.delay
import org.jetbrains.compose.resources.painterResource

private val SORTS = listOf("all" to "ทั้งหมด", "hot" to "ยอดนิยม", "new" to "มาใหม่", "bond" to "สนิทที่สุด", "award" to "ได้รางวัล", "liked" to "ถูกใจ")

private fun pick(list: List<Buddy>, sort: String, query: String): List<Buddy> {
    val q = query.trim().removePrefix("#").lowercase()
    val found = if (q.isEmpty()) list else list.filter { b ->
        (listOf(b.name, b.job, b.tagline, b.creator, b.creatorName) + b.tags).any { it.lowercase().contains(q) }
    }
    return when (sort) {
        "hot" -> found.sortedByDescending { it.chats }
        "new" -> found.filter { it.userMade }.sortedByDescending { it.updatedAt }
        "award" -> found.filter { it.badge != null }.sortedByDescending { it.chats }
        "bond" -> found.filter { (it.bond?.points ?: 0) > 0 }.sortedByDescending { it.bond?.points ?: 0 }
        "liked" -> found.filter { it.likes > 0 }.sortedByDescending { it.likes }
        else -> found
    }
}

@Composable
fun HomeScreen() {
    val app = app
    var query by rememberSaveable { mutableStateOf("") }
    var sort by rememberSaveable { mutableStateOf("all") }
    val shown = remember(app.buddies, sort, query) { pick(app.buddies.filter { it.status != "draft" }, sort, query) }
    // การ์ดทยอยขึ้นเฉพาะครั้งแรก กลับมาหน้านี้อีกจะไม่เล่นซ้ำ
    var entered by rememberSaveable { mutableStateOf(false) }
    LaunchedEffect(shown.isNotEmpty()) { if (shown.isNotEmpty()) { delay(800); entered = true } }
    PullToRefreshBox(app.loading && app.buddies.isNotEmpty(), app::refresh, Modifier.fillMaxSize()) {
        val gap = if (size.compact) 12.dp else 16.dp
        LazyVerticalGrid(
            GridCells.Adaptive(if (size.width < 360.dp) 132.dp else if (size.compact) 152.dp else 176.dp), Modifier.fillMaxSize(),
            contentPadding = PaddingValues(start = size.edge, end = size.edge, bottom = 24.dp + LocalDock.current), horizontalArrangement = Arrangement.spacedBy(gap), verticalArrangement = Arrangement.spacedBy(gap),
        ) {
            item(span = { GridItemSpan(maxLineSpan) }, key = "top") {
                Column(Modifier.padding(top = if (size.tight) 8.dp else 14.dp), Arrangement.spacedBy(14.dp)) {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                        Image(painterResource(Res.drawable.logo), null, Modifier.size(if (size.tight) 34.dp else 44.dp).clip(RoundedCornerShape(11.dp)))
                        Column(Modifier.weight(1f).padding(start = 4.dp)) {
                            // จอมือถือมีที่เหลือข้างโลโก้น้อย แบ่งชื่อเป็นสองบรรทัดให้เห็นครบ
                            Text(
                                buildAnnotatedString { append(if (size.compact) "Buddy\nChat " else "Buddy Chat "); withStyle(SpanStyle(color = Color(0xFFFF6B4A))) { append("AI") } },
                                style = when {
                                    size.compact -> MaterialTheme.typography.titleLarge.copy(fontSize = 17.sp, lineHeight = 21.sp)
                                    size.tight -> MaterialTheme.typography.titleLarge
                                    else -> MaterialTheme.typography.headlineMedium
                                },
                                maxLines = if (size.compact) 2 else 1, overflow = TextOverflow.Ellipsis,
                            )
                            if (!size.compact && !size.tight) Text("เพื่อนคู่หูคู่ใจทุกเวลา", style = MaterialTheme.typography.labelSmall, color = palette.muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                        val me = app.me
                        if (me == null) GhostBtn("เข้าสู่ระบบ") { app.askLogin() }
                        else {
                            CoinChip(me.wallet?.coins ?: 0, me.wallet?.checkedIn == false) { app.sheet = { CoinSheet() } }
                            if (size.width >= 360.dp) Text(
                                "@${me.username}", Modifier.widthIn(max = 124.dp).tap(CircleShape, label = "เปิดโปรไฟล์", to = .94f) { app.go(Tab.Profile) }.background(palette.card).border(1.dp, palette.line, CircleShape).padding(horizontal = 13.dp, vertical = 8.dp),
                                style = MaterialTheme.typography.labelMedium, maxLines = 1, overflow = TextOverflow.Ellipsis,
                            )
                        }
                    }
                    app.news.forEach { NewsCard(it.id, it.title, it.body, it.link, it.linkLabel) }
                    if (app.server.demo) Text(
                        "โหมดเดโม: แอดมินยังไม่ได้ตั้ง API key บัดดี้จะตอบได้แค่ข้อความตัวอย่าง",
                        Modifier.fillMaxWidth().background(palette.ochre.copy(alpha = .12f).compositeOver(palette.card), RoundedCornerShape(14.dp)).border(1.dp, palette.ochre.copy(alpha = .45f), RoundedCornerShape(14.dp)).padding(horizontal = 14.dp, vertical = 10.dp),
                        style = MaterialTheme.typography.bodySmall, color = palette.ink2,
                    )
                    SearchBox(query, { query = it }, "ค้นหาบัดดี้ หรือชื่อผู้ใช้…")
                    FlowRow(Modifier.padding(top = 6.dp), Arrangement.spacedBy(10.dp), itemVerticalAlignment = Alignment.CenterVertically) { Section("ลานบัดดี้"); Hint("เลือกคนที่อยากคุยด้วยวันนี้") }
                    LazyRow(Modifier.bleed(size.edge), horizontalArrangement = Arrangement.spacedBy(8.dp), contentPadding = PaddingValues(horizontal = size.edge)) {
                        items(SORTS.filter { it.first != "bond" || app.me != null }) { (id, name) -> Chip(name, sort == id, solid = true) { sort = id } }
                        item { Chip("อันดับประจำสัปดาห์", icon = "trophy") { app.sheet = { BoardSheet() } } }
                    }
                }
            }
            itemsIndexed(shown, key = { _, b -> b.id }) { i, b -> BuddyCard(b, Modifier.animateItem(fadeInSpec = null, fadeOutSpec = null).rise(i, !entered)) { app.push(Screen.Buddy(b.id)) } }
            if (shown.isEmpty()) item(span = { GridItemSpan(maxLineSpan) }, key = "empty") {
                val error = app.loadError
                when {
                    app.buddies.isEmpty() && error != null -> Empty("globe", "โหลดบัดดี้ไม่ได้", error) { PrimaryBtn("ลองใหม่", icon = "refresh") { app.refresh() } }
                    app.buddies.isEmpty() && app.loading -> Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) { repeat(2) { Skeleton(Modifier.weight(1f).aspectRatio(.62f), MaterialTheme.shapes.large) } }
                    query.isNotBlank() -> Empty("search", "ไม่พบบัดดี้ที่ค้นหา", "ลองคำที่สั้นลง หรือค้นด้วยแท็ก")
                    sort == "award" -> Empty("trophy", "ยังไม่มีบัดดี้ที่ได้รางวัล", "บัดดี้ที่มีคนคุยเยอะจะมาอยู่ตรงนี้")
                    sort == "bond" -> Empty("heart", "ยังไม่สนิทกับบัดดี้ตัวไหน", "ลองทักไปคุยดูสิ")
                    else -> Empty("home", "ยังไม่มีบัดดี้ในหมวดนี้", "เลือกหมวดอื่น หรือปั้นบัดดี้ตัวแรกของคุณ")
                }
            }
        }
    }
}

@Composable
fun SearchBox(value: String, onChange: (String) -> Unit, hint: String) = OutlinedTextField(
    value, onChange, Modifier.fillMaxWidth(), placeholder = { Text(hint, maxLines = 1, overflow = TextOverflow.Ellipsis) }, singleLine = true, shape = CircleShape,
    leadingIcon = { Ico("search", tint = palette.muted, size = 20.dp) },
    trailingIcon = if (value.isEmpty()) null else { { IconBtn("close", "ล้างคำค้นหา") { onChange("") } } },
    colors = OutlinedTextFieldDefaults.colors(unfocusedContainerColor = palette.card, focusedContainerColor = palette.card, unfocusedBorderColor = palette.line),
)

/** ให้แถวเลื่อนได้จนสุดขอบจอ */
private fun Modifier.bleed(edge: Dp) = layout { m, c ->
    val e = edge.roundToPx()
    val p = m.measure(c.copy(minWidth = c.maxWidth + e * 2, maxWidth = c.maxWidth + e * 2))
    layout(c.maxWidth, p.height) { p.place(-e, 0) }
}

@Composable
private fun BoardSheet() {
    val app = app
    var board by remember { mutableStateOf<Board?>(null) }
    LaunchedEffect(Unit) { app.run(onError = { app.sheet = null; app.say(it.message.orEmpty()) }) { board = app.api.get<Board>("/api/leaderboard") } }
    SheetTitle("อันดับประจำสัปดาห์")
    Hint("นับจากแชทที่ได้คะแนนในสัปดาห์นี้ รีเซ็ตทุกวันจันทร์")
    val r = board ?: return SkeletonRows(4)
    fun open(id: String) { if (app.buddy(id) != null) app.push(Screen.Buddy(id)) else app.say("บัดดี้ตัวนี้เปิดดูไม่ได้") }
    Label("flame", "บัดดี้มาแรง")
    if (r.buddies.isEmpty()) Hint("สัปดาห์นี้ยังไม่มีแชท ไปทักบัดดี้กันเลย")
    r.buddies.forEachIndexed { i, b -> Rank(i, "${b.emoji} ${b.name}", b.creatorName.ifBlank { "@${b.creator}" }, "${b.chats.grouped()} แชท") { open(b.id) } }
    Label("flask", "นักปั้นยอดนิยม")
    if (r.creators.isEmpty()) Hint("ยังไม่มีนักปั้นติดอันดับ ปั้นบัดดี้แล้วเผยแพร่ที่ Buddy Lab")
    r.creators.forEachIndexed { i, c -> Rank(i, "${c.emoji} ${c.name.ifBlank { "@${c.username}" }}", "${c.buddies} บัดดี้", "${c.chats.grouped()} แชท") }
    Label("heart", "ถูกใจมากที่สุด (ตลอดกาล)")
    if (r.liked.isEmpty()) Hint("ยังไม่มีใครกดถูกใจ")
    r.liked.forEachIndexed { i, b -> Rank(i, "${b.emoji} ${b.name}", null, "${b.likes.grouped()} ถูกใจ") { open(b.id) } }
}

@Composable
private fun Rank(i: Int, name: String, sub: String?, value: String, onClick: (() -> Unit)? = null) = Row(
    Modifier.fillMaxWidth().tap(RoundedCornerShape(16.dp), onClick != null) { onClick?.invoke() }.background(palette.field).border(1.dp, palette.line, RoundedCornerShape(16.dp)).padding(horizontal = 12.dp, vertical = 9.dp),
    Arrangement.spacedBy(12.dp), Alignment.CenterVertically,
) {
    Box(Modifier.size(28.dp).background(if (i < 3) palette.accent else Color.Transparent, CircleShape), Alignment.Center) { Text("${i + 1}", style = MaterialTheme.typography.labelMedium, color = if (i < 3) palette.onAccent else palette.muted) }
    Column(Modifier.weight(1f)) { Text(name, maxLines = 1, overflow = TextOverflow.Ellipsis); if (sub != null) Hint(sub) }
    Text(value, style = MaterialTheme.typography.labelSmall, color = palette.muted)
}

@Composable
fun CoinChip(coins: Int, dot: Boolean, onClick: () -> Unit) {
    val shown by animateIntAsState(coins, tween(800))
    Box {
        Row(
            Modifier.bump(coins).tap(CircleShape, to = .94f, onClick = onClick).background(palette.card).border(1.dp, palette.line, CircleShape).padding(horizontal = 12.dp, vertical = 8.dp)
                .semantics { contentDescription = "เหรียญ $coins${if (dot) " วันนี้ยังไม่ได้เช็กอิน" else ""}" },
            Arrangement.spacedBy(7.dp), Alignment.CenterVertically,
        ) {
            Ico("coin", tint = palette.ochre, size = 17.dp)
            Text(shown.grouped(), style = MaterialTheme.typography.labelMedium)
        }
        if (dot) Box(Modifier.align(Alignment.TopEnd).size(12.dp).background(palette.paper, CircleShape).padding(2.dp).background(palette.accent, CircleShape))
    }
}

@Composable
private fun NewsCard(id: String, title: String, body: String, link: String?, linkLabel: String?) {
    val app = app
    Row(Modifier.rise().fillMaxWidth().clip(MaterialTheme.shapes.medium).background(palette.accent.copy(alpha = .14f)).border(1.dp, palette.accent.copy(alpha = .35f), MaterialTheme.shapes.medium).padding(start = 14.dp, top = 4.dp, bottom = 12.dp)) {
        Column(Modifier.weight(1f).padding(top = 8.dp), Arrangement.spacedBy(4.dp)) {
            Text(title, style = MaterialTheme.typography.titleSmall)
            if (body.isNotBlank()) Text(body, style = MaterialTheme.typography.bodySmall, color = palette.ink2)
            if (link != null) Text(linkLabel ?: "ดูเพิ่มเติม", Modifier.clickable { app.platform.openUrl(if (link.startsWith("/")) app.api.base + link else link) }.padding(vertical = 8.dp), style = MaterialTheme.typography.labelMedium, color = palette.accent)
        }
        IconBtn("close", "ปิดประกาศ $title") { app.hideNews(id) }
    }
}

@Composable
fun BuddyCard(b: Buddy, modifier: Modifier = Modifier, onClick: () -> Unit) = Column(
    modifier.fillMaxWidth().tap(MaterialTheme.shapes.large, onClick = onClick).background(palette.card).border(1.dp, palette.line, MaterialTheme.shapes.large).padding(7.dp),
) {
    Box(Modifier.fillMaxWidth().aspectRatio(.75f)) {
        BuddyArt(b, Modifier.fly(b.id).fillMaxSize(), RoundedCornerShape(16.dp), 52)
        val badge = when {
            b.status == "draft" || b.hasDraft -> "แบบร่าง"
            b.visibility == "private" -> "ส่วนตัว"
            else -> null
        }
        Row(Modifier.fillMaxWidth().padding(7.dp), Arrangement.spacedBy(6.dp)) {
            Box(Modifier.weight(1f)) { if (badge != null) OnArt(badge) }
            if (b.age != null) OnArt("${b.age} ปี")
        }
        if (b.badge != null) Row(Modifier.align(Alignment.BottomStart).padding(6.dp).background(palette.card, CircleShape).padding(horizontal = 9.dp, vertical = 2.dp), Arrangement.spacedBy(4.dp), Alignment.CenterVertically) {
            Ico(badgeIcon(b.badge), size = 12.dp, tint = palette.ochre); Text(b.badge.name, style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.Bold, color = palette.ochre, maxLines = 1)
        }
    }
    Column(Modifier.padding(start = 6.dp, end = 6.dp, top = 9.dp, bottom = 4.dp), Arrangement.spacedBy(2.dp)) {
        Text(b.name, style = MaterialTheme.typography.titleMedium.mali().copy(fontSize = 17.sp), maxLines = 1, overflow = TextOverflow.Ellipsis)
        if (b.job.isNotBlank()) Text(b.job, style = MaterialTheme.typography.labelSmall, color = palette.muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
        // จองสองบรรทัดเสมอ การ์ดในแถวเดียวกันจึงสูงเท่ากัน
        Text(app.fill(b.tagline, b.name), style = MaterialTheme.typography.bodySmall, color = palette.ink2, minLines = 2, maxLines = 2, overflow = TextOverflow.Ellipsis)
        Box(Modifier.padding(top = 5.dp, bottom = 3.dp).fillMaxWidth().height(1.dp).background(palette.line))
        Row(Modifier.heightIn(min = 20.dp), Arrangement.spacedBy(10.dp), Alignment.CenterVertically) {
            Stat("chat", compact(b.chats))
            if (b.likes > 0) Stat("heart", compact(b.likes), if (b.liked) palette.accent else palette.muted)
            b.rating?.takeIf { it.count > 0 }?.let { Stat("star", oneDecimal(it.avg)) }
            Spacer(Modifier.weight(1f))
            b.bond?.takeIf { it.points != 0 }?.let { Meter(it.points) }
        }
    }
}

private fun badgeIcon(b: Badge) = when (b.id) { "verified" -> "seal"; "exclusive" -> "crown"; else -> "star" }
private fun oneDecimal(v: Double) = "${(v * 10).roundToInt() / 10.0}"

/** ป้ายเล็กบนรูป */
@Composable
private fun OnArt(text: String) = Text(
    text, Modifier.clip(CircleShape).background(Color(0xFF0B0D1E).copy(alpha = .66f)).padding(horizontal = 9.dp, vertical = 3.dp),
    style = MaterialTheme.typography.labelSmall, color = Color.White, maxLines = 1, overflow = TextOverflow.Ellipsis,
)

@Composable
fun Stat(icon: String, text: String, tint: Color = palette.muted) = Row(horizontalArrangement = Arrangement.spacedBy(4.dp), verticalAlignment = Alignment.CenterVertically) {
    Ico(icon, size = 15.dp, tint = tint)
    Text(text, style = MaterialTheme.typography.labelSmall, color = palette.muted, maxLines = 1)
}

/* ---------- หน้าบัดดี้ ---------- */

@Composable
fun BuddyScreen(id: String) {
    val app = app
    val b = app.buddy(id)
    if (b == null) {
        Column { TopBar("บัดดี้", back = true); Empty("eye-off", "ไม่พบบัดดี้ตัวนี้", "อาจถูกลบหรือเปลี่ยนเป็นส่วนตัวไปแล้ว") }
        return
    }
    var reviews by remember(id) { mutableStateOf<Reviews?>(null) }
    LaunchedEffect(id, app.me?.id) { app.run(onError = {}) { reviews = app.api.get<Reviews>("/api/buddies/$id/reviews") } }
    val wide = size.width >= 700.dp
    if (wide) Column(Modifier.fillMaxSize()) {
        TopBar(b.name, back = true) {
            IconBtn("link", "แชร์บัดดี้") { app.shareBuddy(b) }
            if (b.mine) IconBtn("pen", "แก้ไขบัดดี้") { app.push(Screen.Editor(b.id)) }
            else if (b.userMade) IconBtn("flag", "รายงานบัดดี้") { app.needLogin { app.sheet = { ReportSheet("รายงาน ${b.name}", "/api/buddies/${b.id}/report") } } }
        }
        Row(Modifier.weight(1f).fillMaxWidth(), Arrangement.Center) {
            Column(Modifier.widthIn(max = 340.dp).weight(.42f, false).fillMaxHeight().verticalScroll(rememberScrollState()).padding(start = size.edge, end = 8.dp, bottom = 20.dp), Arrangement.spacedBy(14.dp)) {
                BuddyArt(b, Modifier.fly(b.id).fillMaxWidth().aspectRatio(if (size.tight) 1.3f else .85f), MaterialTheme.shapes.extraLarge, 84)
                StartButtons(b)
            }
            Column(Modifier.widthIn(max = 620.dp).weight(.58f, false).fillMaxHeight().verticalScroll(rememberScrollState()).padding(start = 14.dp, end = size.edge, bottom = 28.dp), Arrangement.spacedBy(16.dp)) {
                BuddyInfo(b, reviews) { reviews = it }
            }
        }
    } else Box(Modifier.fillMaxSize()) {
        val scroll = rememberScrollState()
        val tall = minOf(size.width * 4 / 3, size.height * .62f)
        Column(Modifier.fillMaxSize().background(palette.card)) {
            Column(Modifier.weight(1f).verticalScroll(scroll)) {
                Box(Modifier.fillMaxWidth().height(tall).clipToBounds()) {
                    // รูปเลื่อนช้ากว่าเนื้อหา ดูมีมิติ
                    BuddyArt(b, Modifier.fly(b.id).fillMaxSize().graphicsLayer { translationY = scroll.value * .4f; val s = 1 + scroll.value / 4000f; scaleX = s; scaleY = s }, RectangleShape, 96)
                    Box(Modifier.overFlight().fillMaxSize().background(Brush.verticalGradient(0f to Color(0xFF05060F).copy(alpha = .35f), .22f to Color.Transparent)))
                }
                Column(Modifier.background(palette.card).rise(1).padding(horizontal = size.edge + 4.dp).padding(top = 16.dp, bottom = 24.dp), Arrangement.spacedBy(16.dp)) { BuddyInfo(b, reviews) { reviews = it } }
            }
            Line()
            Box(Modifier.fillMaxWidth().background(palette.card).padding(horizontal = size.edge + 4.dp, vertical = 12.dp)) { StartButtons(b) }
        }
        Row(Modifier.overFlight().fillMaxWidth().padding(10.dp), Arrangement.spacedBy(8.dp)) {
            RoundBtn("back", "ย้อนกลับ") { app.back() }
            Spacer(Modifier.weight(1f))
            RoundBtn("link", "แชร์บัดดี้") { app.shareBuddy(b) }
            if (b.mine) RoundBtn("pen", "แก้ไขบัดดี้") { app.push(Screen.Editor(b.id)) }
            else if (b.userMade) RoundBtn("flag", "รายงานบัดดี้") { app.needLogin { app.sheet = { ReportSheet("รายงาน ${b.name}", "/api/buddies/${b.id}/report") } } }
        }
    }
}

/** ปุ่มกลมลอยบนรูป */
@Composable
private fun RoundBtn(icon: String, label: String, onClick: () -> Unit) = Box(
    Modifier.tap(CircleShape, to = .88f, onClick = onClick).size(46.dp).background(Color(0xFF0B0D1E).copy(alpha = .6f)).semantics { contentDescription = label }, Alignment.Center,
) { Ico(icon, tint = Color.White, size = 22.dp) }

@Composable
private fun StartButtons(b: Buddy) {
    val app = app
    val last = app.chats.firstOrNull { it.buddyId == b.id }
    if (b.status == "draft") return PrimaryBtn("ปั้นต่อให้เสร็จ", Modifier.fillMaxWidth(), "pen") { app.push(Screen.Editor(b.id)) }
    // เปิดหน้านี้จากในห้องแชทของบัดดี้ตัวเดียวกัน: แค่กลับไป ข้อความที่พิมพ์ค้างไว้ยังอยู่
    val inRoom = app.room?.buddy?.id == b.id && app.stack.any { it is Screen.Room }
    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        if (last != null || inRoom) {
            PrimaryBtn(if (inRoom) "กลับไปที่แชท" else "คุยต่อ", Modifier.weight(1f)) { if (inRoom) app.back() else app.openRoom(last!!.id) }
            GhostBtn("เริ่มแชทใหม่", Modifier.weight(1f)) { app.startChat(b.id) }
        } else PrimaryBtn("ทักบัดดี้ (เริ่มแชท)", Modifier.fillMaxWidth()) { app.startChat(b.id) }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun BuddyInfo(b: Buddy, reviews: Reviews?, onReviews: (Reviews) -> Unit) {
    val app = app
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Text(b.name, style = MaterialTheme.typography.displayMedium)
        Hint(listOfNotNull(b.gender.ifBlank { null }, b.age?.let { "$it ปี" }, b.job.ifBlank { null }).joinToString(" · "))
        if (b.tagline.isNotBlank()) Text(app.fill(b.tagline, b.name), Modifier.padding(top = 4.dp), color = palette.ink2, fontStyle = FontStyle.Italic)
    }
    if (b.tags.isNotEmpty()) FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) { b.tags.forEach { Tag("#" + it.removePrefix("#")) } }
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            StatChip("${b.chats.grouped()} แชท", "chat")
            b.badge?.let { StatChip(it.name, badgeIcon(it), gold = true) }
            b.rating?.takeIf { it.count > 0 }?.let { StatChip("${oneDecimal(it.avg)} (${it.count} รีวิว)", "star") }
            b.bond?.takeIf { app.me != null }?.let { StatChip("${it.name} · ${it.points}") { Meter(it.points) } }
        }
        val liked = b.liked
        Row(
            Modifier.bump(liked, 1.12f).graphicsLayer { alpha = if (b.mine) .5f else 1f }.tap(CircleShape, !b.mine) {
                app.needLogin {
                    app.run {
                        val r = app.api.send<Reviews>("POST", "/api/buddies/${b.id}/like", obj("like" to !liked))
                        app.patchBuddy(b.id) { it.copy(liked = r.liked, likes = r.likes) }
                    }
                }
            }.border(1.dp, if (liked) palette.accent else palette.line2, CircleShape).padding(horizontal = 16.dp, vertical = 9.dp),
            Arrangement.spacedBy(7.dp), Alignment.CenterVertically,
        ) { Ico("heart", size = 17.dp, tint = if (liked) palette.accent else palette.ink, filled = liked); Text("ถูกใจ ${b.likes.grouped()}", style = MaterialTheme.typography.labelLarge, color = if (liked) palette.accent else palette.ink) }
    }
    val pics = b.gallery.filter { it.url != null }
    if (pics.size > 1) {
        Heading("รูปประกอบ")
        LazyRow(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            items(pics) { g ->
                Photo(g.url, g.caption.ifBlank { null }, Modifier.tap(MaterialTheme.shapes.medium) {
                    app.sheet = { SheetTitle(g.caption.ifBlank { b.name }); Photo(g.url, g.caption, Modifier.fillMaxWidth().clip(MaterialTheme.shapes.medium), ContentScale.FillWidth) }
                }.size(120.dp, 150.dp).background(palette.card))
            }
        }
    }
    if (b.publicInfo.isNotBlank()) Column(verticalArrangement = Arrangement.spacedBy(6.dp)) { Heading("เรื่องราว"); Text(app.fill(b.publicInfo, b.name), color = palette.ink2) }
    if (b.creatorNote.isNotBlank()) Column(verticalArrangement = Arrangement.spacedBy(6.dp)) { Heading("โน้ตจากผู้ปั้น"); Text(app.fill(b.creatorNote, b.name), color = palette.muted) }
    if (b.creator.isNotBlank()) Hint("ปั้นโดย ${b.creatorName.ifBlank { "@${b.creator}" }}")
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Heading("รีวิวจากผู้เล่น", Modifier.weight(1f))
        if (reviews?.canReview == true) GhostBtn(if (reviews.reviews.any { it.mine }) "แก้รีวิว" else "เขียนรีวิว") { app.sheet = { ReviewSheet(b, reviews, onReviews) } }
    }
    when {
        reviews == null -> SkeletonRows(2)
        reviews.reviews.isEmpty() -> Hint(if (reviews.reason == "chat") "ยังไม่มีรีวิว คุยกับ ${b.name} ก่อน แล้วมาเขียนเป็นคนแรก" else "ยังไม่มีรีวิว")
        else -> reviews.reviews.forEach { r ->
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                FaceArt(r.user.emoji, null, Modifier.size(36.dp), 18)
                Column(Modifier.weight(1f)) {
                    Text(r.user.name.ifBlank { "@${r.user.username}" }, style = MaterialTheme.typography.labelMedium)
                    Text("★".repeat(r.rating.coerceIn(0, 5)) + "☆".repeat(5 - r.rating.coerceIn(0, 5)), Modifier.semantics { contentDescription = "${r.rating} ดาว" }, color = palette.ochre, style = MaterialTheme.typography.labelMedium)
                    if (r.text.isNotBlank()) Text(r.text, style = MaterialTheme.typography.bodySmall, color = palette.ink2)
                }
                if (r.canDelete) IconBtn("trash", "ลบรีวิว") {
                    app.confirm = AppState.Confirm("ลบรีวิวนี้", "ลบแล้วเอากลับมาไม่ได้", "ลบ", true) {
                        app.run { app.api.text("DELETE", "/api/reviews/${r.id}"); onReviews(app.api.get<Reviews>("/api/buddies/${b.id}/reviews")) }
                    }
                } else if (!r.mine) IconBtn("flag", "รายงานรีวิวของ ${r.user.username}") { app.needLogin { app.sheet = { ReportSheet("รายงานรีวิว", "/api/reviews/${r.id}/report") } } }
            }
        }
    }
}

@Composable
private fun ReviewSheet(b: Buddy, old: Reviews, onReviews: (Reviews) -> Unit) {
    val app = app
    val mine = old.reviews.find { it.mine }
    var stars by remember { mutableIntStateOf(mine?.rating ?: 0) }
    var text by remember { mutableStateOf(mine?.text.orEmpty()) }
    var busy by remember { mutableStateOf(false) }
    SheetTitle("รีวิว ${b.name}")
    Row { (1..5).forEach { n -> IconBtnStar(n, n <= stars) { stars = n } } }
    Field(text, { text = it }, "เล่าให้คนอื่นฟัง (ไม่บังคับ)", max = old.reviewMax, lines = 3)
    PrimaryBtn("ส่งรีวิว", Modifier.fillMaxWidth(), enabled = stars > 0, busy = busy) {
        busy = true
        app.run(onError = { busy = false; app.say(it.message.orEmpty()) }) {
            onReviews(app.api.send<Reviews>("POST", "/api/buddies/${b.id}/reviews", obj("rating" to stars, "text" to text)))
            app.sheet = null; app.say("ขอบคุณสำหรับรีวิว")
        }
    }
}

@Composable
private fun IconBtnStar(n: Int, on: Boolean, onClick: () -> Unit) = androidx.compose.material3.IconButton(onClick, Modifier.bump(on, 1.35f)) {
    Ico("star", label = "$n ดาว", tint = if (on) palette.ochre else palette.muted, size = 28.dp, filled = on)
}

@Composable
fun ReportSheet(title: String, path: String, messageId: Long? = null) {
    val app = app
    var reason by remember { mutableStateOf("") }
    SheetTitle(title)
    Hint("ทีมงานจะเข้ามาตรวจ บอกเหตุผลสั้นๆ จะช่วยให้ตรวจได้เร็วขึ้น")
    Field(reason, { reason = it }, "เหตุผล", max = 300, lines = 3)
    PrimaryBtn("ส่งรายงาน", Modifier.fillMaxWidth(), enabled = reason.isNotBlank()) { app.run { app.api.text("POST", path, obj("reason" to reason, "messageId" to messageId)); app.sheet = null; app.say("ส่งรายงานแล้ว ขอบคุณที่ช่วยดูแลกัน") } }
}
