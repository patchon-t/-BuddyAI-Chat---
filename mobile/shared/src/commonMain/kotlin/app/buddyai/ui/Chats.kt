package app.buddyai.ui

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import app.buddyai.AppState
import app.buddyai.Tab
import app.buddyai.shortTime

@OptIn(ExperimentalFoundationApi::class)
@Composable
fun ChatsScreen(selected: String? = null) {
    val app = app
    Column(Modifier.fillMaxSize()) {
        TopBar("แชทของฉัน")
        if (app.me == null) return@Column Empty("chat", "แชทของคุณจะอยู่ตรงนี้", "เข้าสู่ระบบเพื่อคุยกับบัดดี้ และกลับมาคุยต่อได้ทุกเครื่อง") { PrimaryBtn("เข้าสู่ระบบ") { app.askLogin() } }
        LaunchedEffect(app.me?.id) { app.run(onError = {}) { app.loadChats() } }
        var refreshing by remember { mutableStateOf(false) }
        PullToRefreshBox(refreshing, { refreshing = true; app.run { try { app.loadChats() } finally { refreshing = false } } }, Modifier.fillMaxSize()) {
            LazyColumn(Modifier.fillMaxSize(), horizontalAlignment = Alignment.CenterHorizontally) {
                items(app.chats, key = { it.id }) { c ->
                    val b = app.buddy(c.buddyId)
                    val name = b?.name ?: "บัดดี้ที่ถูกลบ"
                    Row(
                        Modifier.widthIn(max = 720.dp).fillMaxWidth().padding(horizontal = 8.dp).clip(MaterialTheme.shapes.medium)
                            .background(if (c.id == selected) palette.card else palette.paper)
                            .combinedClickable(onLongClickLabel = "ลบแชท", onLongClick = { askDelete(app, c.id, name) }) { app.openRoom(c.id) }
                            .padding(horizontal = (size.edge - 8.dp).coerceAtLeast(6.dp), vertical = 10.dp),
                        Arrangement.spacedBy(12.dp), Alignment.CenterVertically,
                    ) {
                        BuddyArt(b, Modifier.size(52.dp))
                        Column(Modifier.weight(1f)) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Text(name, Modifier.weight(1f), style = MaterialTheme.typography.titleMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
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
