package app.buddyai.ui

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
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
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import app.buddyai.AppState
import app.buddyai.Tab
import app.buddyai.shortTime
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
        var refreshing by remember { mutableStateOf(false) }
        PullToRefreshBox(refreshing, { refreshing = true; app.run { try { app.loadChats() } finally { refreshing = false } } }, Modifier.fillMaxSize()) {
            LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(start = size.edge, end = size.edge, top = 4.dp, bottom = 16.dp + LocalDock.current), verticalArrangement = Arrangement.spacedBy(10.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                itemsIndexed(app.chats, key = { _, c -> c.id }) { i, c ->
                    val b = app.buddy(c.buddyId)
                    val name = b?.name ?: "บัดดี้ที่ถูกลบ"
                    val on = c.id == selected
                    val source = remember { MutableInteractionSource() }
                    val shape = RoundedCornerShape(20.dp)
                    Row(
                        Modifier.animateItem().rise(i, !entered).widthIn(max = 720.dp).fillMaxWidth().press(source, .975f).clip(shape)
                            .background(if (on) palette.accent.copy(alpha = .16f).compositeOver(palette.card) else palette.card).border(1.dp, if (on) palette.accent else palette.line, shape)
                            .combinedClickable(source, ripple(), onLongClickLabel = "ลบแชท", onLongClick = { askDelete(app, c.id, name) }) { app.openRoom(c.id) }
                            .padding(horizontal = 12.dp, vertical = 11.dp),
                        Arrangement.spacedBy(12.dp), Alignment.CenterVertically,
                    ) {
                        BuddyArt(b, Modifier.border(2.dp, palette.accent.copy(alpha = .3f), CircleShape).padding(3.dp).size(48.dp))
                        Column(Modifier.weight(1f)) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Text(name, Modifier.weight(1f), style = MaterialTheme.typography.titleMedium.mali(), maxLines = 1, overflow = TextOverflow.Ellipsis)
                                Text(shortTime(c.updatedAt, app.now), style = MaterialTheme.typography.labelSmall, color = palette.muted)
                            }
                            Text(app.fill(c.preview, name), style = MaterialTheme.typography.bodySmall, color = palette.muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                    }
                }
                item {
                    if (app.chats.isEmpty()) Empty("chat", "ยังไม่มีแชท", "เลือกบัดดี้ที่ถูกใจแล้วทักไปได้เลย") { PrimaryBtn("ไปลานบัดดี้") { app.go(Tab.Home) } }
                    else Box(Modifier.padding(16.dp)) { Hint("แตะค้างที่แชทเพื่อลบ") }
                }
            }
        }
    }
}

fun askDelete(app: AppState, id: String, name: String) {
    app.confirm = AppState.Confirm("ลบแชทกับ $name", "ข้อความทั้งหมดในแชทนี้จะหายไป และเอากลับมาไม่ได้", "ลบแชท", true) { app.deleteChat(id) }
}
