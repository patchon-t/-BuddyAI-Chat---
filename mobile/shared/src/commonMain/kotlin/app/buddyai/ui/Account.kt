package app.buddyai.ui

import androidx.compose.animation.core.animateIntAsState
import androidx.compose.animation.core.tween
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
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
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
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.dp
import app.buddyai.Account
import app.buddyai.Accounts
import app.buddyai.AdStatus
import app.buddyai.AppState
import app.buddyai.CoinHistory
import app.buddyai.CoinItem
import app.buddyai.Invite
import app.buddyai.LEVELS
import app.buddyai.Persona
import app.buddyai.Personas
import app.buddyai.Profile
import app.buddyai.Screen
import app.buddyai.Shop
import app.buddyai.Wallet
import app.buddyai.compact
import app.buddyai.grouped
import app.buddyai.obj
import app.buddyai.shortTime
import kotlinx.serialization.Serializable

@Composable
private fun PasswordField(value: String, onChange: (String) -> Unit, label: String, hint: String? = null) {
    var see by remember { mutableStateOf(false) }
    Field(value, onChange, label, max = 128, hint = hint, keyboard = KeyboardOptions(keyboardType = KeyboardType.Password, autoCorrectEnabled = false),
        visual = if (see) VisualTransformation.None else PasswordVisualTransformation(),
        trailing = { IconBtn(if (see) "eye-off" else "eye", if (see) "ซ่อนรหัสผ่าน" else "แสดงรหัสผ่าน") { see = !see } })
}

@Composable
fun AuthSheet() {
    val app = app
    var register by rememberSaveable { mutableStateOf(false) }
    var username by rememberSaveable { mutableStateOf("") }
    var name by rememberSaveable { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    SheetTitle(if (register) "สมัครสมาชิก" else "เข้าสู่ระบบ")
    if (app.server.googleLogin) {
        GhostBtn("เข้าสู่ระบบด้วย Google", Modifier.fillMaxWidth(), "globe") { app.googleSignIn() }
        Hint("เบราว์เซอร์จะเปิดขึ้นมา เลือกบัญชีแล้วกลับเข้าแอปเอง")
    }
    Field(username, { username = it }, "ชื่อผู้ใช้", max = 20, hint = if (register) "ภาษาอังกฤษ ตัวเลข หรือ _ ยาว 3–20 ตัว" else null, keyboard = KeyboardOptions(keyboardType = KeyboardType.Ascii, autoCorrectEnabled = false))
    if (register) Field(name, { name = it }, "ชื่อของคุณในเรื่อง", max = 40, hint = "บัดดี้จะเรียกคุณด้วยชื่อนี้")
    PasswordField(password, { password = it }, "รหัสผ่าน", if (register) "อย่างน้อย 8 ตัวอักษร" else null)
    app.authError?.let { Text(it, color = palette.bad, style = MaterialTheme.typography.bodySmall) }
    PrimaryBtn(if (register) "สมัครและเริ่มคุย" else "เข้าสู่ระบบ", Modifier.fillMaxWidth(), enabled = username.isNotBlank() && password.isNotEmpty() && (!register || name.isNotBlank()), busy = busy) {
        busy = true; app.authError = null
        app.run(onError = { busy = false; app.authError = it.message }) { app.signIn(register, username, password, name); busy = false }
    }
    GhostBtn(if (register) "มีบัญชีแล้ว เข้าสู่ระบบ" else "ยังไม่มีบัญชี สมัครสมาชิก", Modifier.fillMaxWidth()) { register = !register; app.authError = null }
}

/* ---------- เหรียญ ---------- */

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun CoinSheet() {
    val app = app
    val w = app.me?.wallet ?: return
    var shop by remember { mutableStateOf<Shop?>(null) }
    var ad by remember { mutableStateOf<AdStatus?>(null) }
    val ads = app.server.admob?.takeIf { app.platform.ads != null }
    LaunchedEffect(Unit) {
        app.run { shop = app.api.get<Shop>("/api/shop") }
        if (ads != null) app.run(onError = {}) { ad = app.api.get<AdStatus>("/api/ads/status") }
    }
    val coins by animateIntAsState(w.coins, tween(900))
    var party by remember { mutableIntStateOf(0) }
    val was = remember { w.checkedIn }
    LaunchedEffect(w.checkedIn) { if (w.checkedIn && !was) party++ }
    Box { SheetTitle("${coins.grouped()} เหรียญ"); Burst(party, Modifier.matchParentSize()) }
    Hint("เช็กอินทุกวันรับเหรียญ ยิ่งต่อเนื่องยิ่งได้เยอะ ขาดวันเดียวเริ่มนับใหม่ ใช้เหรียญซื้อของขวัญให้บัดดี้ได้")
    val rewards = shop?.checkinRewards.orEmpty()
    if (rewards.isNotEmpty()) {
        val done = if (w.streak == 0) 0 else (w.streak - 1) % rewards.size + 1
        val passed = if (!w.checkedIn && done == rewards.size) 0 else done
        FlowRow(Modifier.fillMaxWidth(), Arrangement.spacedBy(6.dp), Arrangement.spacedBy(6.dp)) {
            rewards.forEachIndexed { i, coins ->
                val next = i == passed && !w.checkedIn
                Column(
                    Modifier.rise(i).bump(i < passed).widthIn(min = 58.dp).clip(MaterialTheme.shapes.small).background(if (i < passed) palette.accent.copy(alpha = .22f) else palette.paper2)
                        .border(1.dp, if (next) palette.accent else palette.line, MaterialTheme.shapes.small).padding(vertical = 7.dp, horizontal = 8.dp), horizontalAlignment = Alignment.CenterHorizontally,
                ) { Hint("วัน ${i + 1}"); Text(if (i < passed) "✓" else "$coins", style = MaterialTheme.typography.labelLarge, color = if (i < passed) palette.accent else palette.ochre) }
            }
        }
    }
    PrimaryBtn(if (w.checkedIn) "วันนี้เช็กอินแล้ว" else "เช็กอินวันนี้", Modifier.fillMaxWidth(), enabled = !w.checkedIn) { app.checkIn() }
    val a = ad
    if (ads != null && a != null) Row(Modifier.fillMaxWidth().clip(MaterialTheme.shapes.medium).background(palette.paper2).padding(14.dp), Arrangement.spacedBy(12.dp), Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            Text("ดูโฆษณารับ ${ads.reward} เหรียญ", style = MaterialTheme.typography.titleSmall)
            Hint(if (a.left > 0) "วันนี้ดูแล้ว ${a.used} จาก ${ads.perDay} ครั้ง ดูให้จบจึงได้เหรียญ" else "วันนี้ครบแล้ว พรุ่งนี้มาดูใหม่ได้")
        }
        PrimaryBtn(if (a.left > 0) "ดู" else "ครบแล้ว", icon = if (a.left > 0) "play" else null, enabled = a.left > 0, busy = app.adBusy) { app.watchAd { ad = it } }
    }
    Column {
        MenuRow("ticket", "เชิญเพื่อน / ใส่โค้ด") { app.sheet = { InviteSheet() } }
        MenuRow("history", "ประวัติเหรียญ") { app.push(Screen.CoinLog) }
    }
}

@Serializable private data class InviteBox(val invite: Invite = Invite())
@Serializable private data class Redeemed(val kind: String = "", val coins: Int = 0, val inviterNeeds: Int = 0, val wallet: Wallet? = null)

@Composable
fun InviteSheet() {
    val app = app
    var info by remember { mutableStateOf<Invite?>(null) }
    var code by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) { app.run { info = app.api.get<InviteBox>("/api/invite").invite } }
    SheetTitle("เชิญเพื่อน / ใส่โค้ด")
    info?.let { i ->
        Hint("ให้เพื่อนที่เพิ่งสมัครใส่รหัสของคุณ เมื่อเพื่อนคุยครบ ${i.activeMessages} ข้อความ รับคนละ ${i.reward} เหรียญ")
        Row(Modifier.fillMaxWidth().clip(MaterialTheme.shapes.medium).background(palette.paper2).padding(start = 16.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(i.code, Modifier.weight(1f), style = MaterialTheme.typography.titleLarge, color = palette.accent)
            IconBtn("layers", "คัดลอกรหัสเชิญ") { app.platform.copy(i.code); app.say("คัดลอกรหัสแล้ว") }
            IconBtn("link", "แชร์รหัสเชิญ") { app.platform.share("มาคุยกับบัดดี้ใน Buddy AI ด้วยกัน ใส่รหัสเชิญ ${i.code} รับ ${i.reward} เหรียญ\n${app.api.base}/?invite=${i.code}") }
        }
        Hint("เพื่อนที่มาแล้ว ${i.joined} คน ได้รับ ${i.earned.grouped()} เหรียญ")
    }
    Field(code, { code = it }, "รหัสเชิญหรือโค้ดบัตรของขวัญ", max = 32, keyboard = KeyboardOptions(keyboardType = KeyboardType.Ascii, autoCorrectEnabled = false))
    PrimaryBtn("ใช้โค้ด", Modifier.fillMaxWidth(), enabled = code.isNotBlank(), busy = busy) {
        busy = true
        app.run(onError = { busy = false; app.say(it.message.orEmpty()) }) {
            val r = app.api.send<Redeemed>("POST", "/api/redeem", obj("code" to code.trim()))
            app.setWallet(r.wallet); busy = false; code = ""
            app.say(if (r.kind == "invite") "รับ ${r.coins} เหรียญแล้ว คุยครบ ${r.inviterNeeds} ข้อความ เพื่อนที่เชิญจะได้ด้วย" else "รับ ${r.coins} เหรียญแล้ว")
        }
    }
}

@Composable
fun CoinLogScreen() {
    val app = app
    var kind by rememberSaveable { mutableStateOf("") }
    var log by remember { mutableStateOf(CoinHistory()) }
    var items by remember { mutableStateOf<List<CoinItem>?>(null) }
    LaunchedEffect(kind) { items = null; app.run { log = app.api.get<CoinHistory>("/api/wallet/history?kind=$kind"); items = log.items } }
    Column(Modifier.fillMaxSize()) {
        TopBar("ประวัติเหรียญ", back = true)
        LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(horizontal = size.edge), horizontalAlignment = Alignment.CenterHorizontally) {
            item {
                Column(Modifier.widthIn(max = 640.dp).fillMaxWidth().padding(bottom = 8.dp), Arrangement.spacedBy(10.dp)) {
                    Hint("ได้รับทั้งหมด ${log.totals.got.grouped()} · ใช้ไป ${log.totals.spent.grouped()}")
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) { listOf("" to "ทั้งหมด", "in" to "ได้รับ", "out" to "ใช้ไป").forEach { (id, name) -> Chip(name, kind == id) { kind = id } } }
                }
            }
            items(items.orEmpty(), key = { it.id }) {
                Row(Modifier.widthIn(max = 640.dp).fillMaxWidth().padding(vertical = 10.dp), Arrangement.spacedBy(12.dp), Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) { Text(it.reason); Hint(shortTime(it.createdAt, app.now)) }
                    Text((if (it.amount > 0) "+" else "") + it.amount.grouped(), style = MaterialTheme.typography.titleMedium, color = if (it.amount > 0) palette.ok else palette.ink2)
                }
            }
            item {
                if (items == null) Box(Modifier.fillMaxWidth().padding(40.dp)) { SkeletonRows(4) }
                else if (items!!.isEmpty()) Empty("coin", "ยังไม่มีรายการ", "เช็กอินวันนี้เพื่อรับเหรียญแรก")
                else if (log.more) GhostBtn("ดูเพิ่ม", Modifier.padding(vertical = 14.dp)) {
                    app.run { val more = app.api.get<CoinHistory>("/api/wallet/history?kind=$kind&before=${items!!.last().id}"); log = more; items = items.orEmpty() + more.items }
                }
            }
        }
    }
}

/* ---------- โปรไฟล์ ---------- */

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ProfileScreen() {
    val app = app
    Column(Modifier.fillMaxSize()) {
        TopBar("โปรไฟล์") { IconBtn("sliders", "การตั้งค่า") { app.push(Screen.Settings) } }
        val me = app.me ?: return@Column Empty("user", "ยังไม่ได้เข้าสู่ระบบ", "เข้าสู่ระบบเพื่อเก็บแชท เหรียญ และปั้นบัดดี้ของตัวเอง") { PrimaryBtn("เข้าสู่ระบบ") { app.askLogin() } }
        LaunchedEffect(me.id) { app.run(onError = {}) { app.loadProfile() } }
        val p = app.profile
        ScrollPage(if (size.width >= 700.dp) 860.dp else 640.dp) {
            Row(horizontalArrangement = Arrangement.spacedBy(16.dp), verticalAlignment = Alignment.CenterVertically) {
                FaceArt(p?.emoji ?: "🙂", p?.avatarUrl, Modifier.size(if (size.tight) 60.dp else 78.dp), 36)
                Column(Modifier.weight(1f)) {
                    Text(p?.name?.ifBlank { null } ?: me.displayName, style = MaterialTheme.typography.titleLarge)
                    Hint("@${me.username}" + if (me.perks?.active == true) " · Amazing ${me.perks.daysLeft} วัน" else "")
                    if (!p?.status.isNullOrBlank()) Text(p.status, color = palette.ink2, style = MaterialTheme.typography.bodySmall)
                }
            }
            if (!p?.bio.isNullOrBlank()) Text(p.bio, color = palette.ink2)
            me.wallet?.let { WalletCard(it) }
            FlowRow(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                GhostBtn("แก้โปรไฟล์", icon = "pen", enabled = p != null) { p?.let { app.sheet = { ProfileSheet(it) } } }
            }
            if (p != null) Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(8.dp)) {
                listOf("ปั้นบัดดี้" to "${p.stats.buddies}", "คนคุย" to compact(p.stats.chats), "ถูกใจ" to compact(p.stats.likes), "รีวิว" to "${p.stats.reviews}").forEachIndexed { i, (label, n) ->
                    Column(Modifier.rise(i).weight(1f).background(palette.card, MaterialTheme.shapes.small).border(1.dp, palette.line, MaterialTheme.shapes.small).padding(vertical = 10.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                        Text(n, style = MaterialTheme.typography.titleMedium.mali()); Text(label, style = MaterialTheme.typography.labelSmall, color = palette.muted, maxLines = 1)
                    }
                }
            }
            PersonaPanel()
            p?.bonds?.takeIf { it.isNotEmpty() }?.let { bonds ->
                Heading("บัดดี้ที่สนิทที่สุด")
                Column { bonds.forEach { b -> MenuRow("heart", "${b.emoji} ${b.name}", "${b.bond.emoji} ${b.bond.name} ${b.bond.points}") { app.push(Screen.Buddy(b.id)) } } }
            }
            Panel {
                Heading("ช่วยเหลือ")
                Hint("ถ้ารู้สึกไม่ไหวจริงๆ คุยกับคนจริงได้ที่สายด่วนสุขภาพจิต 1323 ฟรีตลอด 24 ชั่วโมง")
                MenuRow("lock", "นโยบายความเป็นส่วนตัว") { app.platform.openUrl("${app.api.base}/privacy") }
            }
        }
    }
}

/** กระเป๋าเหรียญ การ์ดไล่สีแบบเดียวกับเว็บ */
@Composable
private fun WalletCard(w: Wallet) {
    val app = app
    val coins by animateIntAsState(w.coins, tween(900))
    val dark = lerp(palette.accent, Color.Black, .22f)
    Row(
        Modifier.rise().fillMaxWidth().tap(MaterialTheme.shapes.medium) { app.sheet = { CoinSheet() } }.background(Brush.linearGradient(listOf(dark, lerp(dark, Color(0xFF6A4CFF), .62f)))).padding(18.dp),
        Arrangement.spacedBy(12.dp), Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f)) {
            Text("กระเป๋าเหรียญ", style = MaterialTheme.typography.labelMedium, color = Color.White)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                Ico("coin", tint = Color(0xFFFFE08A), size = 26.dp)
                Text(coins.grouped(), style = MaterialTheme.typography.displaySmall, color = Color.White)
            }
        }
        Text(if (w.checkedIn) "ดูเหรียญ" else "เช็กอิน", Modifier.background(Color.White, CircleShape).padding(horizontal = 16.dp, vertical = 9.dp), style = MaterialTheme.typography.labelLarge, color = dark)
    }
}

@Composable
private fun ProfileSheet(p: Profile) {
    val app = app
    var name by remember { mutableStateOf(p.name) }
    var emoji by remember { mutableStateOf(p.emoji) }
    var status by remember { mutableStateOf(p.status) }
    var bio by remember { mutableStateOf(p.bio) }
    var avatar by remember { mutableStateOf<String?>(null) }
    var url by remember { mutableStateOf(p.avatarUrl) }
    var busy by remember { mutableStateOf(false) }
    SheetTitle("แก้โปรไฟล์")
    Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
        FaceArt(emoji, url, Modifier.size(64.dp), 30)
        GhostBtn("เปลี่ยนรูป", icon = "image") { app.run { app.upload(512)?.let { avatar = it.id; url = it.url } } }
        if (url != null) IconBtn("trash", "ลบรูปโปรไฟล์") { avatar = ""; url = null }
    }
    Field(name, { name = it }, "ชื่อที่แสดง", max = 30)
    Field(emoji, { emoji = it }, "อีโมจิ", max = 8)
    Field(status, { status = it }, "สเตตัส", max = 60)
    Field(bio, { bio = it }, "แนะนำตัว", max = 160, lines = 3)
    PrimaryBtn("บันทึก", Modifier.fillMaxWidth(), busy = busy) {
        busy = true
        app.run(onError = { busy = false; app.say(it.message.orEmpty()) }) {
            val body = mutableListOf<Pair<String, Any?>>("name" to name, "emoji" to emoji, "status" to status, "bio" to bio)
            avatar?.let { body += "avatar" to it }
            app.api.text("PATCH", "/api/me/profile", obj(*body.toTypedArray()))
            app.loadProfile(); app.sheet = null; app.say("บันทึกแล้ว")
        }
    }
}

/* ---------- ตัวตนของผู้เล่น ---------- */

@Composable
private fun PersonaPanel() {
    val app = app
    var data by remember { mutableStateOf<Personas?>(null) }
    LaunchedEffect(app.me?.id) { app.run(onError = {}) { data = app.api.get<Personas>("/api/personas") } }
    val d = data ?: return
    fun show(p: Personas) { data = p.copy(max = d.max) }
    fun use(id: String?) = app.run { show(app.api.send<Personas>("POST", "/api/personas/active", obj("id" to id))) }
    Panel {
        Heading("ตัวตนของฉัน")
        Hint("บัดดี้จะรู้จักคุณตามตัวตนที่เลือก")
        PersonaRow("ไม่ใช้ตัวตน", "ใช้ชื่อ ${app.me?.displayName.orEmpty()}", d.personas.none { it.active }, null) { use(null) }
        d.personas.forEach { x -> PersonaRow(x.name, listOfNotNull(x.gender.ifBlank { null }, x.age?.let { "$it ปี" }).joinToString(" · ").ifBlank { "ไม่ได้ระบุรายละเอียด" }, x.active, { app.sheet = { PersonaSheet(x, ::show) } }) { use(x.id) } }
        if (d.personas.size < d.max) GhostBtn("เพิ่มตัวตน", icon = "plus") { app.sheet = { PersonaSheet(Persona(), ::show) } }
    }
}

@Composable
private fun PersonaRow(name: String, sub: String, on: Boolean, onEdit: (() -> Unit)?, onUse: () -> Unit) = Row(
    Modifier.fillMaxWidth().clip(MaterialTheme.shapes.medium).background(if (on) palette.accent.copy(alpha = .2f) else palette.card).clickable(onClick = onUse).padding(start = 14.dp, top = 6.dp, bottom = 6.dp, end = 4.dp),
    Arrangement.spacedBy(10.dp), Alignment.CenterVertically,
) {
    Box(Modifier.size(20.dp).border(2.dp, if (on) palette.accent else palette.muted, CircleShape), Alignment.Center) { if (on) Box(Modifier.size(10.dp).background(palette.accent, CircleShape)) }
    Column(Modifier.weight(1f).padding(vertical = 4.dp)) { Text(name); Hint(sub) }
    if (onEdit != null) IconBtn("pen", "แก้ $name", onClick = onEdit)
}

@Composable
private fun PersonaSheet(p: Persona, onSaved: (Personas) -> Unit) {
    val app = app
    var f by remember { mutableStateOf(p) }
    var busy by remember { mutableStateOf(false) }
    SheetTitle(if (p.id.isEmpty()) "ตัวตนใหม่" else "แก้ตัวตน")
    Field(f.name, { f = f.copy(name = it) }, "ชื่อ", max = 30)
    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        Field(f.gender, { f = f.copy(gender = it) }, "เพศ", Modifier.weight(1f), max = 20)
        Field(f.age?.toString().orEmpty(), { f = f.copy(age = it.filter(Char::isDigit).toIntOrNull()) }, "อายุ", Modifier.weight(1f), max = 2, keyboard = KeyboardOptions(keyboardType = KeyboardType.Number))
    }
    Field(f.appearance, { f = f.copy(appearance = it) }, "รูปลักษณ์", max = 500, lines = 2)
    Field(f.personality, { f = f.copy(personality = it) }, "นิสัย", max = 500, lines = 2)
    Field(f.about, { f = f.copy(about = it) }, "เรื่องราว", max = 1000, lines = 3)
    PrimaryBtn("บันทึก", Modifier.fillMaxWidth(), enabled = f.name.isNotBlank(), busy = busy) {
        busy = true
        app.run(onError = { busy = false; app.say(it.message.orEmpty()) }) {
            val body = obj("name" to f.name, "gender" to f.gender, "age" to f.age, "appearance" to f.appearance, "personality" to f.personality, "about" to f.about)
            onSaved(if (p.id.isEmpty()) app.api.send<Personas>("POST", "/api/personas", body) else app.api.send<Personas>("PUT", "/api/personas/${p.id}", body))
            app.sheet = null
        }
    }
    if (p.id.isNotEmpty()) GhostBtn("ลบตัวตนนี้", Modifier.fillMaxWidth(), "trash", danger = true) {
        app.confirm = AppState.Confirm("ลบตัวตน ${p.name}", "สิ่งที่บัดดี้จำเกี่ยวกับตัวตนนี้จะไม่ถูกใช้อีก", "ลบ", true) { app.run { onSaved(app.api.send<Personas>("DELETE", "/api/personas/${p.id}")); app.sheet = null } }
    }
}

/* ---------- ตั้งค่า ---------- */

@Composable
fun SettingsScreen() {
    val app = app
    Column(Modifier.fillMaxSize()) {
        TopBar("การตั้งค่า", back = true)
        val me = app.me
        ScrollPage {
            if (me == null) return@ScrollPage Empty("user", "ยังไม่ได้เข้าสู่ระบบ", "เข้าสู่ระบบเพื่อตั้งชื่อและระดับการคุย") { PrimaryBtn("เข้าสู่ระบบ") { app.askLogin() } }
            Panel {
                var name by remember(me.displayName) { mutableStateOf(me.displayName) }
                Heading("ชื่อของคุณในเรื่อง")
                Field(name, { name = it }, "บัดดี้เรียกคุณว่า", max = 40)
                if (name.isNotBlank() && name != me.displayName) PrimaryBtn("บันทึกชื่อ") { app.rename(name) }
            }
            Panel {
                Heading("ระดับการคุยหลัก")
                val lv = LEVELS[(me.level - 1).coerceIn(0, 3)]
                MenuRow(lv.icon, lv.name, "${lv.desc} · แตะเพื่อเปลี่ยน") { app.sheet = { LevelSheet(null) } }
            }
            AccountsPanel()
            Panel {
                Heading("รหัสผ่าน")
                var old by remember { mutableStateOf("") }
                var next by remember { mutableStateOf("") }
                if (me.hasPassword) PasswordField(old, { old = it }, "รหัสผ่านเดิม") else Hint("บัญชีนี้สมัครด้วย Google ตั้งรหัสผ่านเพิ่มได้เพื่อเข้าด้วยชื่อผู้ใช้")
                PasswordField(next, { next = it }, "รหัสผ่านใหม่", "อย่างน้อย 8 ตัวอักษร")
                GhostBtn("เปลี่ยนรหัสผ่าน", enabled = next.length >= 8 && (old.isNotEmpty() || !me.hasPassword)) { app.changePassword(old, next) { old = ""; next = "" } }
                Hint("เปลี่ยนแล้วทุกเครื่องจะออกจากระบบ")
            }
            GhostBtn("ออกจากระบบ", Modifier.fillMaxWidth(), "logout", danger = true) {
                app.confirm = AppState.Confirm("ออกจากระบบ", "แชทยังอยู่ในบัญชี แต่สำเนาในเครื่องนี้จะถูกลบ", "ออกจากระบบ", true) { app.signOut() }
            }
            GhostBtn("ลบบัญชีถาวร", Modifier.fillMaxWidth(), "trash", danger = true) { app.sheet = { DeleteAccountSheet() } }
        }
    }
}

@Composable
private fun DeleteAccountSheet() {
    val app = app
    val me = app.me ?: return
    var proof by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    SheetTitle("ลบบัญชี @${me.username}")
    Text("ลบทันทีและกู้คืนไม่ได้ แชท ความจำ บัดดี้ที่ปั้นไว้ (รวมตัวที่เผยแพร่แล้ว) รูป รีวิว และเหรียญที่เหลือ จะหายไปทั้งหมด", color = palette.ink2)
    Hint("รายการเติมเหรียญที่จ่ายเงินแล้วยังเก็บไว้เป็นหลักฐาน โดยตัดชื่อบัญชีออก")
    if (me.hasPassword) PasswordField(proof, { proof = it; error = null }, "รหัสผ่านของบัญชีนี้")
    else Field(proof, { proof = it; error = null }, "พิมพ์ ${me.username} เพื่อยืนยัน", max = 20)
    error?.let { Text(it, Modifier.semantics { liveRegion = LiveRegionMode.Polite }, color = palette.bad) }
    val ok = if (me.hasPassword) proof.isNotEmpty() else proof.trim().equals(me.username, ignoreCase = true)
    PrimaryBtn("ลบบัญชีถาวร", Modifier.fillMaxWidth(), enabled = ok, busy = busy) {
        busy = true
        app.deleteAccount(proof) { busy = false; error = it }
    }
    GhostBtn("เก็บบัญชีไว้", Modifier.fillMaxWidth()) { app.sheet = null }
}

@Composable
private fun AccountsPanel() {
    val app = app
    var list by remember { mutableStateOf<List<Account>>(emptyList()) }
    LaunchedEffect(app.me?.id) { app.run(onError = {}) { list = app.api.get<Accounts>("/api/accounts").accounts } }
    Panel {
        Heading("บัญชีในเครื่องนี้")
        list.forEach { a ->
            Row(Modifier.fillMaxWidth().clip(MaterialTheme.shapes.medium).clickable(!a.current, "สลับไปบัญชีนี้") { app.switchTo(a.username) }.padding(6.dp), Arrangement.spacedBy(12.dp), Alignment.CenterVertically) {
                FaceArt(a.emoji, a.avatarUrl, Modifier.size(40.dp), 20)
                Column(Modifier.weight(1f)) { Text(a.displayName); Hint("@${a.username}") }
                if (a.current) Ico("check", label = "ใช้อยู่", tint = palette.accent) else Hint("สลับ")
            }
        }
        if (list.size < 5) GhostBtn("เพิ่มบัญชี", icon = "plus") { app.addAccount() }
    }
}

