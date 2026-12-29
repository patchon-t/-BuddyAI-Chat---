package app.buddyai.ui

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.EnterTransition
import androidx.compose.animation.ExperimentalSharedTransitionApi
import androidx.compose.animation.SharedTransitionLayout
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.SeekableTransitionState
import androidx.compose.animation.core.animate
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.rememberTransition
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.slideOutVertically
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.draggable
import androidx.compose.foundation.gestures.rememberDraggableState
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsDraggedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.displayCutout
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.systemBars
import androidx.compose.foundation.layout.union
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.movableContentOf
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import app.buddyai.AppState
import app.buddyai.RoomState
import app.buddyai.Screen
import app.buddyai.SystemBack
import app.buddyai.Tab
import app.buddyai.res.Res
import app.buddyai.res.logo
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.painterResource

@Composable
fun BuddyApp(state: AppState) {
    val top = state.stack.lastOrNull()
    val level = state.room?.takeIf { top is Screen.Room }?.buddy?.let { state.levelOf(it.id) } ?: state.me?.level ?: 1
    val density = LocalDensity.current
    BuddyTheme(level) {
        BoxWithConstraints(Modifier.fillMaxSize().background(palette.paper).windowInsetsPadding(WindowInsets.systemBars.union(WindowInsets.displayCutout))) {
            // แบบหน้าจอดูจากหน้าต่างเต็ม แป้นพิมพ์เด้งขึ้นมาแล้วแบบจึงไม่สลับไปมา
            // คิดจาก density ตรงๆ: ย้ายไปจออื่นที่ความละเอียดต่างกันแล้วขนาดต้องเปลี่ยนตาม แม้จำนวนพิกเซลเท่าเดิม
            val full = with(density) { DpSize(constraints.maxWidth.toDp(), constraints.maxHeight.toDp()) }
            BoxWithConstraints(Modifier.fillMaxSize().imePadding()) { CompositionLocalProvider(LocalApp provides state, LocalSize provides Size(full.width, full.height, with(density) { constraints.maxHeight.toDp() }), LocalContentColor provides palette.ink) {
                SystemBack(state.canGoBack) { state.back() }
                Shell(top)
                SheetHost(state.sheet, { state.sheet = null }) { it() }
                SheetHost(Unit.takeIf { state.authOpen }, { state.authOpen = false }) { AuthSheet() }
                state.confirm?.let { c ->
                    AlertDialog(
                        { state.confirm = null }, title = { Text(c.title) }, text = { Text(c.text) }, containerColor = palette.card,
                        confirmButton = { TextButton({ state.confirm = null; c.onOk() }) { Text(c.action, color = if (c.danger) palette.bad else palette.accent) } },
                        dismissButton = { TextButton({ state.confirm = null }) { Text("ยกเลิก") } },
                    )
                }
                Toast(state.toast)
                // เปิดครั้งแรกยังไม่มีข้อมูลในเครื่อง: รอพร้อมภาพเคลื่อนไหวแทนหน้าว่าง
                AnimatedVisibility(state.loading && state.buddies.isEmpty() && state.loadError == null, enter = EnterTransition.None, exit = fadeOut(tween(380)) + scaleOut(tween(380), 1.06f)) { Boot() }
                AnimatedVisibility(state.gateOpen, enter = EnterTransition.None, exit = fadeOut(tween(300)) + scaleOut(tween(300), 1.04f)) { Gate() }
            } }
        }
    }
}

/** หน้าที่กำลังแสดง เก็บของที่หน้านั้นใช้ไว้ด้วย หน้าเดิมจึงยังวาดได้ครบระหว่างเลื่อนออก */
private class Place(val screen: Screen?, val tab: Tab, val room: RoomState?, val split: Boolean, val depth: Int) {
    val key = when { split -> "split"; screen == null -> "tabs"; screen is Screen.Room -> "room-${room?.id}"; else -> screen.toString() }
}

/** ใช้เทียบว่าต้องเล่นภาพเคลื่อนไหวไหม: หน้าเดียวกัน = ไม่ต้อง แม้ของข้างในเปลี่ยน (เช่น สลับเมนู) */
private class Stop(val at: Place) {
    override fun equals(other: Any?) = other is Stop && other.at.key == at.key
    override fun hashCode() = at.key.hashCode()
}

/** หน้าที่จะเจอเมื่อปัดกลับ · null = ปัดกลับไม่ได้ (ฟอร์มที่อาจกรอกค้าง) */
private fun behind(app: AppState, now: Place): Place? {
    if (now.split || now.screen == null || now.screen is Screen.Editor) return null
    val screen = app.stack.getOrNull(app.stack.size - 2)
    return Place(screen, now.tab, app.room.takeIf { screen is Screen.Room }, false, now.depth - 1)
}

/** ปัดขวาเพื่อกลับ: นิ้วเป็นคนกรอภาพเคลื่อนไหวระหว่างสองหน้า ปล่อยแล้วเล่นต่อจนจบ หรือกรอกลับถ้ายังไปไม่ไกล */
private class PullBack(private val turn: SeekableTransitionState<Stop>, private val scope: CoroutineScope) {
    /** หน้าที่กำลังปัดไปหา · null = ไม่ได้ปัด */
    var aim by mutableStateOf<Stop?>(null); private set
    var width = 1
    private var x by mutableFloatStateOf(0f)
    private var held = false
    private var leaving = false
    private var follow: Job? = null
    private var settling: Job? = null

    fun start(to: Stop?) {
        // หน้าก่อนยังเลื่อนไม่จบ: ปล่อยให้จบก่อน ปัดครั้งนี้ไม่นับ
        if (leaving || aim == null && (to == null || turn.currentState != turn.targetState)) return
        settling?.cancel(); follow?.cancel()
        if (aim == null) { x = 0f; aim = to }
        val page = aim ?: return
        held = true
        follow = scope.launch { snapshotFlow { x }.collectLatest { turn.seekTo((it / width).coerceIn(0f, 1f), page) } }
    }

    fun move(by: Float) { if (held) x = (x + by).coerceIn(0f, width.toFloat()) }

    /** speed 1 = เร็วพอจะนับว่าสะบัด */
    fun stop(speed: Float, under: Stop?, back: () -> Unit) {
        if (!held) return
        held = false
        val page = aim ?: return
        leaving = under == page && (speed > 1f || x > width * .35f && speed > -1f)
        settling = scope.launch {
            // หยุดตามนิ้วให้เรียบร้อยก่อน ไม่อย่างนั้นสองงานแย่งกันกรอ
            if (leaving) { follow?.cancelAndJoin(); back(); turn.animateTo(page, tween(220, easing = EaseUp)) }
            else { animate(x, 0f, animationSpec = tween(200, easing = EaseUp)) { v, _ -> x = v }; follow?.cancelAndJoin(); turn.snapTo(turn.currentState) }
            leaving = false; aim = null
        }
    }
}

@OptIn(ExperimentalSharedTransitionApi::class)
@Composable
private fun Pages(top: Screen?) {
    val app = app
    val size = size
    // จอกว้าง: รายการแชทอยู่ซ้าย ห้องแชทอยู่ขวา เห็นพร้อมกัน
    val split = size.expanded && (top is Screen.Room || (top == null && app.tab == Tab.Chats && app.chats.isNotEmpty()))
    val saved = rememberSaveableStateHolder()
    val now = remember(top, app.tab, app.room, split, app.stack.size) { Place(top, app.tab, app.room, split, app.stack.size) }
    val latest by rememberUpdatedState(now)
    val choosing = app.room?.selected?.isNotEmpty() == true
    val behind = remember(top, app.tab, app.room, split, app.stack.size, size.compact, choosing) { if (size.compact && !choosing) behind(app, now) else null }
    val under by rememberUpdatedState(behind)

    val turn = remember { SeekableTransitionState(Stop(now)) }
    val stop = Stop(now)
    val scope = rememberCoroutineScope()
    val pull = remember { PullBack(turn, scope) }
    val pulled = pull.aim != null
    val fling = with(LocalDensity.current) { 500.dp.toPx() }
    LaunchedEffect(now.key, pulled) { if (!pulled && (turn.currentState != stop || turn.targetState != stop)) turn.animateTo(stop) }
    val swipe = Modifier.onSizeChanged { pull.width = it.width.coerceAtLeast(1) }.draggable(
        rememberDraggableState(pull::move), Orientation.Horizontal, enabled = pulled || behind != null,
        onDragStarted = { pull.start(under?.let(::Stop)) }, onDragStopped = { speed -> pull.stop(speed / fling, under?.let(::Stop), app::back) },
    )
    SharedTransitionLayout(Modifier.fillMaxSize().then(swipe)) {
        rememberTransition(turn).AnimatedContent(
            Modifier.fillMaxSize(), contentKey = { it.at.key },
            transitionSpec = {
                val a = initialState.at; val b = targetState.at
                val move = when {
                    // ปัดกลับ: เลื่อนเท่าระยะนิ้วพอดี จึงใช้ความเร็วคงที่และเวลาเท่ากันทุกส่วน
                    pulled -> slideInHorizontally(tween(300, easing = LinearEasing)) { -it / 4 } + fadeIn(tween(300, easing = LinearEasing), .45f) togetherWith slideOutHorizontally(tween(300, easing = LinearEasing)) { it }
                    // รูปบัดดี้ลอยไปเอง หน้าที่เหลือแค่จางสลับ
                    a.screen is Screen.Buddy && b.screen == null || a.screen == null && b.screen is Screen.Buddy -> fadeIn(tween(260)) togetherWith fadeOut(tween(200))
                    b.depth > a.depth -> slideInHorizontally(tween(300, easing = EaseUp)) { it / 5 } + fadeIn(tween(220)) togetherWith slideOutHorizontally(tween(300, easing = EaseUp)) { -it / 12 } + fadeOut(tween(160))
                    b.depth < a.depth -> slideInHorizontally(tween(300, easing = EaseUp)) { -it / 12 } + fadeIn(tween(220)) togetherWith slideOutHorizontally(tween(260, easing = EaseUp)) { it / 5 } + fadeOut(tween(160))
                    else -> slideInVertically(tween(260, easing = EaseUp)) { it / 28 } + fadeIn(tween(220)) togetherWith fadeOut(tween(110))
                }
                // หน้าที่กำลังถูกปัดออกอยู่บนหน้าก่อนหน้า
                move.apply { targetContentZIndex = b.depth.toFloat() } using null
            },
        ) { seen ->
            val at = if (seen.at.key == latest.key) latest else seen.at
            CompositionLocalProvider(
                LocalFlight provides Flight(this@SharedTransitionLayout, this@AnimatedContent, at.tab.name, still = pulled),
                LocalDock provides if (size.compact && at.screen == null) 88.dp else 0.dp,
            ) {
                // กลับมาหน้าเดิมแล้วยังอยู่ตำแหน่งที่เลื่อนค้างไว้
                if (at.screen == null && !at.split) saved.SaveableStateProvider(at.key) { Tabs(at) }
                else Box(Modifier.fillMaxSize().background(palette.paper)) { Page(at) }
            }
        }
    }
}

/** เมนูหลักเรียงข้างกัน ปัดซ้ายขวาเพื่อสลับ */
@Composable
private fun Tabs(at: Place) {
    val app = app
    val flight = LocalFlight.current
    val pager = rememberPagerState(at.tab.ordinal) { Tab.entries.size }
    val held by pager.interactionSource.collectIsDraggedAsState()
    val arriving = remember { booleanArrayOf(true) }
    LaunchedEffect(at.tab) {
        val to = at.tab.ordinal
        if (arriving[0]) { arriving[0] = false; if (pager.currentPage != to) pager.scrollToPage(to) }
        else if (pager.targetPage != to) pager.animateScrollToPage(to, animationSpec = tween(300, easing = EaseUp))
    }
    // แถบเมนูเปลี่ยนตามหน้าที่นิ้วพาไป เฉพาะที่เลื่อนด้วยนิ้ว ถ้าแตะปุ่มเมนูแทรกเข้ามาให้ไปตามปุ่ม
    LaunchedEffect(pager) {
        var led: Tab? = null
        snapshotFlow { Triple(held, pager.isScrollInProgress, pager.targetPage) }.collect { (finger, moving, page) ->
            if (finger && led == null) led = app.tab
            if (led == null) return@collect
            if (app.tab != led) { led = null; return@collect }
            val tab = Tab.entries[if (moving) page else pager.currentPage]
            app.swipeTo(tab)
            led = tab.takeIf { finger || moving }
        }
    }
    HorizontalPager(pager, Modifier.fillMaxSize(), key = { Tab.entries[it].name }, userScrollEnabled = !size.expanded && size.visible > size.height - 100.dp) { i ->
        val tab = Tab.entries[i]
        CompositionLocalProvider(LocalFlight provides flight?.let { Flight(it.shared, it.page, tab.name, it.still) }) {
            when (tab) {
                Tab.Home -> HomeScreen()
                Tab.Chats -> ChatsScreen()
                Tab.Lab -> LabScreen()
                Tab.Profile -> ProfileScreen()
            }
        }
    }
}

@Composable
private fun Page(at: Place) {
    val top = at.screen
    when {
        at.split -> Row(Modifier.fillMaxSize()) {
            Box(Modifier.width(if (size.width >= 1100.dp) 360.dp else 300.dp).fillMaxHeight()) { ChatsScreen(selected = at.room?.id) }
            Box(Modifier.width(1.dp).fillMaxHeight().background(palette.line))
            AnimatedContent(at.room.takeIf { top is Screen.Room }, Modifier.weight(1f), { fadeIn(tween(200)) togetherWith fadeOut(tween(120)) using null }, contentKey = { it?.id }) { room ->
                if (room != null) RoomScreen(room, showBack = false)
                else Box(Modifier.fillMaxSize(), Alignment.Center) { Empty("chat", "เลือกแชทที่อยากคุยต่อ", "แตะแชทจากรายการด้านซ้าย หรือไปหาบัดดี้ใหม่ที่ลานบัดดี้") }
            }
        }
        top is Screen.Buddy -> BuddyScreen(top.id)
        top is Screen.Room -> at.room?.let { RoomScreen(it, showBack = true) }
        top is Screen.Editor -> EditorScreen(top.id)
        top is Screen.Settings -> SettingsScreen()
        top is Screen.CoinLog -> CoinLogScreen()
    }
}

@Composable
private fun Shell(top: Screen?) {
    val size = size
    val screen by rememberUpdatedState(top)
    // เมนูย้ายจากล่างไปข้างตอนหมุนจอหรือกางเครื่อง: ย้ายเนื้อหาไปทั้งก้อน สิ่งที่กรอกค้างไว้จึงไม่หาย
    val inner = remember { movableContentOf { Pages(screen) } }
    if (size.compact) Box(Modifier.fillMaxSize()) {
        inner()
        // อยู่ในห้องแชท ฟอร์ม หรือกำลังพิมพ์: ให้พื้นที่กับเนื้อหาและแป้นพิมพ์
        AnimatedVisibility(
            top == null && size.visible > size.height - 100.dp, Modifier.align(Alignment.BottomCenter),
            enter = slideInVertically(bouncy()) { it } + fadeIn(tween(160)), exit = slideOutVertically(tween(200)) { it } + fadeOut(tween(200)),
        ) {
            val shape = RoundedCornerShape(26.dp)
            Row(
                Modifier.padding(horizontal = 12.dp, vertical = 10.dp).widthIn(max = 460.dp).fillMaxWidth().shadow(18.dp, shape).clip(shape).background(palette.card)
                    .border(1.dp, palette.line, shape).selectableGroup().padding(horizontal = 6.dp, vertical = 4.dp),
            ) { Tab.entries.forEach { NavItem(it, Modifier.weight(1f)) } }
        }
    } else Row(Modifier.fillMaxSize()) {
        Column(
            Modifier.fillMaxHeight().width(if (size.tight) 72.dp else 92.dp).background(palette.paper2).selectableGroup().verticalScroll(rememberScrollState()).padding(6.dp),
            Arrangement.spacedBy(if (size.tight) 2.dp else 10.dp), Alignment.CenterHorizontally,
        ) { Tab.entries.forEach { NavItem(it, Modifier.fillMaxWidth()) } }
        Box(Modifier.weight(1f)) { inner() }
    }
}

@Composable
private fun NavItem(tab: Tab, modifier: Modifier) {
    val app = app
    val on = tab == if (app.stack.lastOrNull() is Screen.Room) Tab.Chats else app.tab
    val (name, ico) = when (tab) {
        Tab.Home -> "ลานบัดดี้" to "home"
        Tab.Chats -> "แชทของฉัน" to "chat"
        Tab.Lab -> "Buddy Lab" to "flask"
        Tab.Profile -> "โปรไฟล์" to "user"
    }
    val source = remember { MutableInteractionSource() }
    val pill by animateFloatAsState(if (on) 1f else 0f, bouncy())
    val tint by animateColorAsState(if (on) palette.accent else palette.muted, tween(200))
    Column(
        modifier.press(source, .92f).clip(MaterialTheme.shapes.medium).selectable(on, source, null, role = Role.Tab) { app.go(tab) }.heightIn(min = 54.dp).padding(vertical = 4.dp),
        Arrangement.spacedBy(1.dp, Alignment.CenterVertically), Alignment.CenterHorizontally,
    ) {
        Box(Modifier.size(48.dp, 30.dp), Alignment.Center) {
            Box(Modifier.fillMaxSize().graphicsLayer { scaleX = .5f + pill * .5f; scaleY = scaleX; alpha = pill.coerceIn(0f, 1f) }.background(palette.accent.copy(alpha = .16f), CircleShape))
            Box(Modifier.graphicsLayer { translationY = -pill * 1.dp.toPx(); scaleX = 1 + pill * .06f; scaleY = scaleX }) { Ico(ico, tint = tint, size = 22.dp) }
        }
        Text(name, style = MaterialTheme.typography.labelSmall, color = tint, fontWeight = if (on) FontWeight.SemiBold else FontWeight.Medium, maxLines = 1, softWrap = false)
    }
}

@Composable
fun SheetTitle(text: String) {
    val app = app
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Text(text, Modifier.weight(1f), style = MaterialTheme.typography.titleLarge)
        IconBtn("close", "ปิด") { if (app.authOpen) app.authOpen = false else app.sheet = null }
    }
}

@Composable
private fun Toast(text: String?) = Box(Modifier.fillMaxSize().padding(horizontal = 20.dp, vertical = 72.dp), Alignment.TopCenter) {
    // เก็บข้อความไว้ให้ยังอ่านได้ระหว่างเลื่อนออก
    var last by remember { mutableStateOf("") }
    if (text != null) last = text
    AnimatedVisibility(text != null, enter = slideInVertically(bouncy()) { -it } + fadeIn(tween(140)) + scaleIn(bouncy(), .9f), exit = slideOutVertically(tween(180)) { -it / 2 } + fadeOut(tween(180))) {
        Text(
            last, Modifier.padding(6.dp).widthIn(max = 460.dp).shadow(12.dp, RoundedCornerShape(24.dp)).background(palette.ink, RoundedCornerShape(24.dp)).padding(horizontal = 20.dp, vertical = 12.dp)
                .semantics { liveRegion = LiveRegionMode.Polite },
            color = palette.paper, style = MaterialTheme.typography.bodyMedium, textAlign = TextAlign.Center,
        )
    }
}

@Composable
private fun Gate() {
    val app = app
    Box(Modifier.fillMaxSize().background(Brush.verticalGradient(listOf(palette.paper2, palette.paper))).clickable(MutableInteractionSource(), null) {}, Alignment.Center) {
        Column(Modifier.widthIn(max = 460.dp).verticalScroll(rememberScrollState()).padding(24.dp), Arrangement.spacedBy(14.dp)) {
            Row(Modifier.rise(0), Arrangement.spacedBy(12.dp), Alignment.CenterVertically) {
                Image(painterResource(Res.drawable.logo), null, Modifier.size(56.dp).clip(RoundedCornerShape(18.dp)))
                Tag("18+")
            }
            Text("ก่อนเข้าสู่ Buddy Chat AI", Modifier.rise(1), style = MaterialTheme.typography.headlineMedium)
            listOf(
                "บัดดี้ทุกตัวเป็น AI และเป็นตัวละครสมมติ ไม่ใช่คนจริง",
                "เรื่องราวมีความโรแมนติก ดราม่า และความระทึกขวัญ สำหรับผู้ใช้อายุ 18 ปีขึ้นไปเท่านั้น",
                "ถ้ารู้สึกไม่ไหวจริงๆ คุยกับคนจริงได้ที่สายด่วนสุขภาพจิต 1323 (ฟรี 24 ชม.)",
            ).forEachIndexed { i, line ->
                Row(Modifier.rise(i + 2), Arrangement.spacedBy(12.dp)) {
                    Box(Modifier.padding(top = 9.dp).size(7.dp).background(palette.accent, CircleShape))
                    Text(line, color = palette.ink2)
                }
            }
            PrimaryBtn("ฉันอายุ 18 ปีขึ้นไป เข้าสู่แอป", Modifier.rise(5).fillMaxWidth()) { app.acceptGate() }
        }
    }
}
