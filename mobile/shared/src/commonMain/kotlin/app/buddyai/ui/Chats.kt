package app.buddyai.ui

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.material3.ripple
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import app.buddyai.AppState
import app.buddyai.Tab
import app.buddyai.timeAgo
import kotlinx.coroutines.delay

@OptIn(ExperimentalFoundationApi::class)
@Composable
fun ChatsScreen(selected: String? = null) {
    val app = app
    Column(Modifier.fillMaxSize()) {
        TopBar("แชทของฉัน")
        if (app.me == null) return@Column Empty("chat", "แชทของคุณจะอยู่ตรงนี้", "เข้าสู่ระบบเพื่อคุยกับบัดดี้ และกลับมาคุยต่อได้ทุกเครื่อง") { PrimaryBtn("เข้าสู่ระบบ") { app.askLogin() } }
        LaunchedEffect(app.me?.id) { app.run(onError = {}) { app.loadChats() } }
        var entered by rememberSaveable { mutableStateOf(false) }
        LaunchedEffect(app.chats.isNotEmpty()) { if (app.chats.isNotEmpty()) { delay(800); entered = true } }
        val groups = remember(app.chats) { app.chats.groupBy { it.buddyId }.values.toList() }
        var refreshing by remember { mutableStateOf(false) }
        PullToRefreshBox(refreshing, { refreshing = true; app.run { try { app.loadChats() } finally { refreshing = false } } }, Modifier.fillMaxSize()) {
            LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(start = size.edge, end = size.edge, top = 4.dp, bottom = 16.dp + LocalDock.current), verticalArrangement = Arrangement.spacedBy(10.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                // หนึ่งแถวต่อหนึ่งบัดดี้ แชทเรียงใหม่สุดก่อนอยู่แล้ว ตัวแรกของกลุ่มจึงเป็นแชทล่าสุด
                itemsIndexed(groups, key = { _, g -> g.first().buddyId }) { i, g ->
                    val c = g.first()
                    val b = app.buddy(c.buddyId)
                    val name = b?.name ?: "บัดดี้ที่ถูกลบ"
                    val on = g.any { it.id == selected }
                    val source = remember { MutableInteractionSource() }
                    val shape = RoundedCornerShape(20.dp)
                    Row(
                        Modifier.animateItem().rise(i, !entered).widthIn(max = 720.dp).fillMaxWidth().press(source, .975f).clip(shape)
                            .background(if (on) palette.accent.copy(alpha = .16f).compositeOver(palette.card) else palette.card).border(1.dp, if (on) palette.accent else palette.line, shape)
                            .combinedClickable(source, ripple(), onLongClickLabel = "ดูแชททั้งหมดกับ $name", onLongClick = { app.sheet = { ThreadsSheet(c.buddyId, selected) } }) { app.openRoom(c.id) }
                            .padding(horizontal = 14.dp, vertical = 12.dp),
                        Arrangement.spacedBy(14.dp), Alignment.CenterVertically,
                    ) {
                        BuddyArt(b, Modifier.border(2.dp, palette.accent.copy(alpha = .16f), CircleShape).padding(4.dp).size(50.dp))
                        Column(Modifier.weight(1f)) {
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                                Text(name, Modifier.weight(1f, false), style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                if (g.size > 1) Text("${g.size} แชท", Modifier.background(palette.accent.copy(alpha = .16f), CircleShape).padding(horizontal = 7.dp, vertical = 1.dp), style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.SemiBold, color = palette.accent, maxLines = 1)
                            }
                            Text(app.fill(c.preview, name), style = MaterialTheme.typography.bodySmall, color = palette.muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                        Text(timeAgo(c.updatedAt, app.now), Modifier.align(Alignment.Top).padding(top = 5.dp), style = MaterialTheme.typography.labelSmall, color = palette.muted)
                    }
                }
                if (groups.isEmpty()) item { Empty("chat", "ยังไม่มีแชท", "ไปทักบัดดี้ที่ลานบัดดี้ได้เลย") { PrimaryBtn("ไปลานบัดดี้") { app.go(Tab.Home) } } }
            }
        }
    }
}

/** ทุกแชทกับบัดดี้ตัวเดียว: เริ่มใหม่ สลับ หรือลบทีละแชท */
@Composable
fun ThreadsSheet(buddyId: String, current: String?) {
    val app = app
    val b = app.buddy(buddyId)
    val name = b?.name ?: "บัดดี้ที่ถูกลบ"
    val list = app.chats.filter { it.buddyId == buddyId }
    SheetTitle("แชทกับ $name")
    if (b != null) {
        Hint("แชททุกเรื่องกับ $name อยู่ที่นี่ แต่ละแชทเป็นเรื่องแยกกัน ความสนิทและสิ่งที่ $name จำเกี่ยวกับคุณใช้ร่วมกันทุกแชท")
        PrimaryBtn("เริ่มแชทใหม่กับ $name", Modifier.fillMaxWidth(), "plus") { app.sheet = null; app.startChat(buddyId) }
        val memoryOf = current ?: list.firstOrNull()?.id
        if (memoryOf != null) GhostBtn("สิ่งที่ $name จำได้", Modifier.fillMaxWidth(), "book") { app.sheet = { MemorySheet(memoryOf) } }
    } else Hint("บัดดี้ตัวนี้ไม่อยู่แล้ว ลบแชทที่ไม่ต้องการได้ที่นี่")
    list.forEachIndexed { i, c ->
        val on = c.id == current
        val title = "แชทที่ ${list.size - i}"
        val shape = RoundedCornerShape(16.dp)
        Row(horizontalArrangement = Arrangement.spacedBy(4.dp), verticalAlignment = Alignment.CenterVertically) {
            Column(
                Modifier.weight(1f).tap(shape) { app.sheet = null; if (!on) app.openRoom(c.id) }.background(if (on) palette.accent.copy(alpha = .16f) else palette.field)
                    .border(1.dp, if (on) palette.accent else palette.line, shape).padding(horizontal = 14.dp, vertical = 10.dp),
                Arrangement.spacedBy(1.dp),
            ) {
                Text(title + if (on) " · กำลังคุยอยู่" else "", style = MaterialTheme.typography.titleSmall)
                Text(app.fill(c.preview, name), style = MaterialTheme.typography.bodySmall, color = palette.muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text(timeAgo(c.updatedAt, app.now), style = MaterialTheme.typography.labelSmall, color = palette.muted)
            }
            IconBtn("trash", "ลบ$title", tint = palette.muted) { askDelete(app, c.id, title) }
        }
    }
}

fun askDelete(app: AppState, id: String, title: String) {
    app.confirm = AppState.Confirm("ลบ$title", "ข้อความในแชทนี้จะหายทั้งหมดและเอากลับมาไม่ได้ ความสนิทไม่หาย", "ลบแชท", true) { app.deleteChat(id) }
}
