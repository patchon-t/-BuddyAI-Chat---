package app.buddyai.ui

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.displayCutout
import androidx.compose.foundation.layout.systemBars
import androidx.compose.foundation.layout.union
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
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
import androidx.compose.runtime.getValue
import androidx.compose.runtime.movableContentOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import app.buddyai.AppState
import app.buddyai.Screen
import app.buddyai.SystemBack
import app.buddyai.Tab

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
                val sheet = state.sheet
                if (sheet != null) SheetHost({ state.sheet = null }) { sheet() }
                if (state.authOpen) SheetHost({ state.authOpen = false }) { AuthSheet() }
                state.confirm?.let { c ->
                    AlertDialog(
                        { state.confirm = null }, title = { Text(c.title) }, text = { Text(c.text) }, containerColor = palette.card,
                        confirmButton = { TextButton({ state.confirm = null; c.onOk() }) { Text(c.action, color = if (c.danger) palette.bad else palette.accent) } },
                        dismissButton = { TextButton({ state.confirm = null }) { Text("ยกเลิก") } },
                    )
                }
                Toast(state.toast)
                if (state.gateOpen) Gate()
            } }
        }
    }
}

@Composable
private fun Content(top: Screen?) {
    val size = size
    // จอกว้าง: รายการแชทอยู่ซ้าย ห้องแชทอยู่ขวา เห็นพร้อมกัน
    val split = size.expanded && (top is Screen.Room || (top == null && app.tab == Tab.Chats && app.chats.isNotEmpty()))
    when {
        split -> Row(Modifier.fillMaxSize()) {
            Box(Modifier.width(if (size.width >= 1100.dp) 360.dp else 300.dp).fillMaxHeight()) { ChatsScreen(selected = app.room?.id) }
            Box(Modifier.width(1.dp).fillMaxHeight().background(palette.line))
            Box(Modifier.weight(1f)) {
                val room = app.room
                if (top is Screen.Room && room != null) RoomScreen(room, showBack = false)
                else Empty("chat", "เลือกแชทที่อยากคุยต่อ", "แตะแชทจากรายการด้านซ้าย หรือไปหาบัดดี้ใหม่ที่ลานบัดดี้", Modifier.align(Alignment.Center))
            }
        }
        top == null -> when (app.tab) {
            Tab.Home -> HomeScreen()
            Tab.Chats -> ChatsScreen()
            Tab.Lab -> LabScreen()
            Tab.Profile -> ProfileScreen()
        }
        top is Screen.Buddy -> BuddyScreen(top.id)
        top is Screen.Room -> app.room?.let { RoomScreen(it, showBack = true) }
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
    val inner = remember { movableContentOf { Content(screen) } }
    if (size.compact) Column(Modifier.fillMaxSize()) {
        Box(Modifier.weight(1f).fillMaxWidth()) { inner() }
        // อยู่ในห้องแชทหรือฟอร์ม: ให้พื้นที่กับเนื้อหาและแป้นพิมพ์
        if (top == null) Row(Modifier.fillMaxWidth().background(palette.paper2).selectableRow().padding(horizontal = 6.dp, vertical = 5.dp)) {
            Tab.entries.forEach { NavItem(it, Modifier.weight(1f)) }
        }
    } else Row(Modifier.fillMaxSize()) {
        Column(
            Modifier.fillMaxHeight().width(if (size.tight) 72.dp else 92.dp).background(palette.paper2).selectableRow().verticalScroll(rememberScrollState()).padding(6.dp),
            Arrangement.spacedBy(if (size.tight) 2.dp else 10.dp), Alignment.CenterHorizontally,
        ) { Tab.entries.forEach { NavItem(it, Modifier.fillMaxWidth()) } }
        Box(Modifier.weight(1f)) { inner() }
    }
}

private fun Modifier.selectableRow() = selectableGroup()

@Composable
private fun NavItem(tab: Tab, modifier: Modifier) {
    val app = app
    val on = tab == if (app.stack.lastOrNull() is Screen.Room) Tab.Chats else app.tab
    val (name, ico) = when (tab) {
        Tab.Home -> "ลานบัดดี้" to "home"
        Tab.Chats -> "แชท" to "chat"
        Tab.Lab -> "ปั้นบัดดี้" to "flask"
        Tab.Profile -> "โปรไฟล์" to "user"
    }
    Column(
        modifier.clip(MaterialTheme.shapes.medium).selectable(on, role = Role.Tab) { app.go(tab) }.heightIn(min = 52.dp).padding(vertical = 6.dp),
        Arrangement.Center, Alignment.CenterHorizontally,
    ) {
        Ico(ico, tint = if (on) palette.accent else palette.muted, size = 23.dp)
        Text(name, style = MaterialTheme.typography.labelSmall, color = if (on) palette.ink else palette.muted, maxLines = 1)
    }
}

/** แผ่นเมนู: มือถือขึ้นจากล่าง จอกว้างอยู่กลางจอ */
@Composable
fun SheetHost(onClose: () -> Unit, content: @Composable () -> Unit) {
    val compact = size.compact
    val quiet = Modifier.clickable(MutableInteractionSource(), null, onClick = onClose)
    Box(
        // เงาคลุมถึงใต้แถบระบบด้วย
        Modifier.fillMaxSize().drawBehind { val more = 400.dp.toPx(); drawRect(Color.Black.copy(alpha = .62f), Offset(-more, -more), androidx.compose.ui.geometry.Size(size.width + more * 2, size.height + more * 2)) }.then(quiet),
         if (compact) Alignment.BottomCenter else Alignment.Center) {
        val shape = if (compact) RoundedCornerShape(topStart = 24.dp, topEnd = 24.dp) else MaterialTheme.shapes.extraLarge
        Box(
            Modifier.padding(top = 20.dp, bottom = if (compact) 0.dp else 20.dp).widthIn(max = 520.dp).fillMaxWidth().clip(shape).background(palette.card)
                .border(1.dp, palette.line, shape).clickable(MutableInteractionSource(), null) {},
        ) {
            Column(Modifier.verticalScroll(rememberScrollState()).padding(horizontal = 20.dp).padding(top = 20.dp, bottom = 24.dp), Arrangement.spacedBy(12.dp)) { content() }
        }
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
    AnimatedVisibility(text != null, enter = fadeIn(), exit = fadeOut()) {
        Text(
            text.orEmpty(), Modifier.widthIn(max = 460.dp).clip(MaterialTheme.shapes.medium).background(palette.ink).padding(horizontal = 18.dp, vertical = 12.dp)
                .semantics { liveRegion = LiveRegionMode.Polite },
            color = palette.paper, style = MaterialTheme.typography.bodyMedium, textAlign = TextAlign.Center,
        )
    }
}

@Composable
private fun Gate() {
    val app = app
    Box(Modifier.fillMaxSize().background(palette.paper).clickable(MutableInteractionSource(), null) {}, Alignment.Center) {
        Column(Modifier.widthIn(max = 460.dp).verticalScroll(rememberScrollState()).padding(24.dp), Arrangement.spacedBy(14.dp)) {
            Box(Modifier.size(56.dp).border(2.dp, palette.accent, CircleShape), Alignment.Center) { Text("18+", style = MaterialTheme.typography.titleMedium, color = palette.accent) }
            Text("ก่อนเข้าสู่ Buddy AI", style = MaterialTheme.typography.headlineSmall)
            listOf(
                "บัดดี้ทุกตัวเป็น AI และเป็นตัวละครสมมติ ไม่ใช่คนจริง",
                "บางระดับการคุยมีดราม่าและความระทึกขวัญ เหมาะกับผู้ใช้อายุ 18 ปีขึ้นไป",
                "แอปนี้มีเนื้อหาทางเพศ สำหรับผู้ใช้อายุ 18 ปีขึ้นไปเท่านั้น",
                "ถ้ารู้สึกไม่ไหวจริงๆ คุยกับคนจริงได้ที่สายด่วนสุขภาพจิต 1323 (ฟรี 24 ชม.)",
            ).forEach { Text(it, color = palette.ink2) }
            PrimaryBtn("ฉันอายุ 18 ปีขึ้นไป เข้าสู่แอป", Modifier.fillMaxWidth()) { app.acceptGate() }
        }
    }
}
