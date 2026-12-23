package app.buddyai.ui

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.buddyai.AppState
import app.buddyai.Buddy
import app.buddyai.parseColor
import coil3.compose.AsyncImage
import coil3.compose.LocalPlatformContext
import coil3.request.ImageRequest
import coil3.request.crossfade

val LocalApp = compositionLocalOf<AppState> { error("no app") }
val app @Composable get() = LocalApp.current

@Composable
fun Ico(name: String, modifier: Modifier = Modifier, label: String? = null, tint: Color = palette.ink2, size: Dp = 22.dp, filled: Boolean = false) =
    Icon(icon(name, filled), label, modifier.size(size), tint)

@Composable
fun IconBtn(name: String, label: String, modifier: Modifier = Modifier, tint: Color = palette.ink2, enabled: Boolean = true, onClick: () -> Unit) =
    IconButton(onClick, modifier, enabled) { Ico(name, label = label, tint = if (enabled) tint else tint.copy(alpha = .4f)) }

@Composable
fun PrimaryBtn(text: String, modifier: Modifier = Modifier, icon: String? = null, enabled: Boolean = true, busy: Boolean = false, onClick: () -> Unit) {
    val source = remember { MutableInteractionSource() }
    val on = enabled && !busy
    val glow by animateDpAsState(if (on) 10.dp else 0.dp)
    Button(
        onClick, modifier.heightIn(min = 48.dp).press(source).shadow(glow, CircleShape, clip = false, ambientColor = palette.accent, spotColor = palette.accent), on,
        contentPadding = PaddingValues(horizontal = 20.dp, vertical = 10.dp), interactionSource = source,
    ) {
        if (busy) CircularProgressIndicator(Modifier.size(18.dp), strokeWidth = 2.dp, color = palette.muted)
        else if (icon != null) Ico(icon, tint = if (enabled) palette.onAccent else palette.muted, size = 20.dp)
        if (busy || icon != null) Spacer(Modifier.size(8.dp))
        Text(text, textAlign = TextAlign.Center)
    }
}

@Composable
fun GhostBtn(text: String, modifier: Modifier = Modifier, icon: String? = null, enabled: Boolean = true, danger: Boolean = false, onClick: () -> Unit) {
    val color = if (danger) palette.bad else palette.ink
    val source = remember { MutableInteractionSource() }
    OutlinedButton(
        onClick, modifier.heightIn(min = 48.dp).press(source), enabled, border = BorderStroke(1.dp, palette.line2),
        colors = ButtonDefaults.outlinedButtonColors(containerColor = palette.card, contentColor = color, disabledContainerColor = palette.card.copy(alpha = .5f)),
        contentPadding = PaddingValues(horizontal = 16.dp, vertical = 10.dp), interactionSource = source,
    ) {
        if (icon != null) { Ico(icon, tint = color.copy(alpha = if (enabled) 1f else .4f), size = 20.dp); Spacer(Modifier.size(8.dp)) }
        Text(text, textAlign = TextAlign.Center)
    }
}

@Composable
fun Heading(text: String, modifier: Modifier = Modifier) = Row(modifier, Arrangement.spacedBy(9.dp), Alignment.CenterVertically) {
    Box(Modifier.size(5.dp, 18.dp).background(palette.accent, CircleShape))
    Text(text, Modifier.semantics { heading() }, style = MaterialTheme.typography.titleMedium, color = palette.ink)
}

/** หัวข้อในแผง มีไอคอนนำแบบเว็บ */
@Composable
fun Label(icon: String, text: String, note: String? = null, modifier: Modifier = Modifier) = Row(modifier, Arrangement.spacedBy(8.dp), Alignment.CenterVertically) {
    Ico(icon, tint = palette.accent, size = 18.dp)
    Column { Text(text, Modifier.semantics { heading() }, style = MaterialTheme.typography.titleSmall, color = palette.ink); if (note != null) Hint(note) }
}

/** หัวข้อใหญ่ของหน้า */
@Composable
fun Section(text: String, modifier: Modifier = Modifier) = Text(text, modifier.semantics { heading() }, style = MaterialTheme.typography.headlineSmall, color = palette.ink)

/** ป้ายข้อมูลเล็กๆ: ยอดแชท ถูกใจ ความสนิท */
@Composable
fun StatChip(text: String, icon: String? = null, gold: Boolean = false, lead: (@Composable () -> Unit)? = null) = Row(
    Modifier.background(if (gold) palette.ochre.copy(alpha = .15f) else palette.paper2, CircleShape).padding(horizontal = 11.dp, vertical = 5.dp), Arrangement.spacedBy(5.dp), Alignment.CenterVertically,
) {
    if (icon != null) Ico(icon, size = 14.dp, tint = if (gold) palette.ochre else palette.ink2)
    lead?.invoke()
    Text(text, style = MaterialTheme.typography.labelSmall, color = if (gold) palette.ochre else palette.ink2, maxLines = 1)
}

@Composable
fun Hint(text: String, modifier: Modifier = Modifier, align: TextAlign = TextAlign.Start) =
    Text(text, modifier, style = MaterialTheme.typography.bodySmall, color = palette.muted, textAlign = align)

@Composable
fun Panel(modifier: Modifier = Modifier, content: @Composable ColumnScope.() -> Unit) = Column(
    modifier.fillMaxWidth().clip(MaterialTheme.shapes.large).background(palette.card).border(1.dp, palette.line, MaterialTheme.shapes.large).padding(16.dp),
    Arrangement.spacedBy(10.dp), content = content,
)

@Composable
fun Field(
    value: String, onChange: (String) -> Unit, label: String, modifier: Modifier = Modifier, max: Int = Int.MAX_VALUE, lines: Int = 1, hint: String? = null,
    keyboard: KeyboardOptions = KeyboardOptions.Default, visual: VisualTransformation = VisualTransformation.None, trailing: (@Composable () -> Unit)? = null, error: Boolean = false,
) = OutlinedTextField(
    value, { onChange(it.take(max)) }, modifier.fillMaxWidth(), label = { Text(label) }, singleLine = lines == 1, minLines = lines, maxLines = if (lines == 1) 1 else 14,
    supportingText = when {
        lines > 1 && max < Int.MAX_VALUE -> { { Text("${hint?.let { "$it · " }.orEmpty()}${value.length}/$max") } }
        hint != null -> { { Text(hint) } }
        else -> null
    },
    keyboardOptions = keyboard, visualTransformation = visual, trailingIcon = trailing, isError = error, shape = MaterialTheme.shapes.medium,
    colors = OutlinedTextFieldDefaults.colors(
        unfocusedContainerColor = palette.field, focusedContainerColor = palette.field, unfocusedBorderColor = palette.line2, focusedBorderColor = palette.accent,
    ),
)

/** solid = ตัวที่เลือกเป็นสีทึบแบบแถบหมวดของเว็บ */
@Composable
fun Chip(text: String, selected: Boolean = false, icon: String? = null, modifier: Modifier = Modifier, enabled: Boolean = true, solid: Boolean = false, onClick: () -> Unit) {
    val bg by animateColorAsState(if (!selected) palette.card else if (solid) palette.accent else palette.accent.copy(alpha = .22f).compositeOver(palette.card), tween(180))
    val line by animateColorAsState(if (selected) palette.accent else palette.line, tween(180))
    val ink by animateColorAsState(if (!selected) palette.ink2 else if (solid) palette.onAccent else palette.ink, tween(180))
    Row(
        modifier.heightIn(min = 40.dp).graphicsLayer { alpha = if (enabled) 1f else .5f }.tap(CircleShape, enabled, to = .94f, onClick = onClick).background(bg)
            .border(1.dp, line, CircleShape).padding(horizontal = 15.dp, vertical = 8.dp),
        Arrangement.spacedBy(6.dp), Alignment.CenterVertically,
    ) {
        if (icon != null) Ico(icon, size = 17.dp, tint = if (solid && selected) palette.onAccent else palette.accent)
        Text(text, style = MaterialTheme.typography.labelMedium, color = ink, maxLines = 1)
    }
}

@Composable
fun Tag(text: String, color: Color = palette.accent) = Text(
    text, Modifier.clip(CircleShape).background(palette.accent.copy(alpha = .16f)).padding(horizontal = 11.dp, vertical = 4.dp),
    style = MaterialTheme.typography.labelSmall, color = color, maxLines = 1, overflow = TextOverflow.Ellipsis,
)

/** มาตรความสนิท 5 ขีดแบบเดียวกับเว็บ */
@Composable
fun Meter(points: Int) = Row(Modifier.clearAndSetSemantics {}, Arrangement.spacedBy(2.dp), Alignment.Bottom) {
    val on = meterOn(points)
    repeat(5) { i -> Box(Modifier.size(4.dp, (5 + i).dp).background(if (i >= on) palette.line2 else if (points < 0) palette.ink2 else palette.accent, CircleShape)) }
}

/** รูปจากเซิร์ฟเวอร์ จางเข้าเมื่อโหลดเสร็จ · รูปที่เคยโหลดแล้วเห็นทันทีแม้ขนาดต่างกัน */
@Composable
fun Photo(url: String?, label: String?, modifier: Modifier = Modifier, scale: ContentScale = ContentScale.Crop) {
    val full = app.api.imageUrl(url)
    val context = LocalPlatformContext.current
    val request = remember(full, context) { ImageRequest.Builder(context).data(full).memoryCacheKey(full).placeholderMemoryCacheKey(full).crossfade(220).build() }
    AsyncImage(request, label, modifier, contentScale = scale)
}

/** รูปบัดดี้ ถ้าไม่มีรูปหรือโหลดไม่ได้ เห็นอีโมจิบนสีประจำตัว */
@Composable
fun BuddyArt(b: Buddy?, modifier: Modifier = Modifier, shape: Shape = CircleShape, emojiSize: Int = 24, url: String? = b?.avatarUrl) {
    val colors = b?.colors.orEmpty().mapNotNull { parseColor(it) }.map { Color(it) }.takeIf { it.size >= 2 } ?: listOf(palette.card, palette.line2)
    Box(modifier.clip(shape).background(Brush.linearGradient(colors)), Alignment.Center) {
        Text(b?.emoji ?: "✨", Modifier.clearAndSetSemantics {}, fontSize = emojiSize.sp)
        if (url != null) Photo(url, null, Modifier.fillMaxSize())
    }
}

@Composable
fun FaceArt(emoji: String, url: String?, modifier: Modifier = Modifier, emojiSize: Int = 22) =
    Box(modifier.clip(CircleShape).background(palette.card), Alignment.Center) {
        Text(emoji, Modifier.clearAndSetSemantics {}, fontSize = emojiSize.sp)
        if (url != null) Photo(url, null, Modifier.fillMaxSize())
    }

@Composable
fun TopBar(title: String, back: Boolean = false, actions: @Composable RowScope.() -> Unit = {}) {
    val app = app
    Row(
        Modifier.fillMaxWidth().padding(start = if (back) 4.dp else size.edge, end = 4.dp).heightIn(min = if (size.tight) 48.dp else if (back) 60.dp else 70.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (back) IconBtn("back", "ย้อนกลับ") { app.back() }
        Text(title, Modifier.weight(1f).semantics { heading() }, style = if (back) MaterialTheme.typography.titleLarge else MaterialTheme.typography.headlineMedium, color = palette.ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
        actions()
    }
}

/** หน้าเลื่อนได้ เนื้อหาไม่กว้างเกินไปบนแท็บเล็ต */
@Composable
fun ScrollPage(max: Dp = 640.dp, content: @Composable ColumnScope.() -> Unit) = Box(Modifier.fillMaxSize(), Alignment.TopCenter) {
    Column(
        Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = size.edge).padding(top = 4.dp, bottom = 28.dp + LocalDock.current),
        Arrangement.spacedBy(14.dp), Alignment.CenterHorizontally,
    ) { Column(Modifier.widthIn(max = max).fillMaxWidth(), Arrangement.spacedBy(14.dp), content = content) }
}

@Composable
fun Empty(icon: String, title: String, text: String, modifier: Modifier = Modifier, action: (@Composable () -> Unit)? = null) = Column(
    modifier.fillMaxWidth().padding(horizontal = 24.dp, vertical = if (size.tight) 16.dp else 48.dp), Arrangement.spacedBy(8.dp), Alignment.CenterHorizontally,
) {
    Box(Modifier.rise().size(72.dp).background(palette.accent.copy(alpha = .16f), CircleShape), Alignment.Center) { Ico(icon, size = 32.dp, tint = palette.accent) }
    Spacer(Modifier.size(2.dp))
    Text(title, style = MaterialTheme.typography.titleMedium, textAlign = TextAlign.Center)
    Hint(text, Modifier.widthIn(max = 380.dp), TextAlign.Center)
    if (action != null) { Spacer(Modifier.size(6.dp)); action() }
}

@Composable
fun BoxScope.Spinner() = CircularProgressIndicator(Modifier.align(Alignment.Center).size(32.dp), strokeWidth = 3.dp)

private fun meterOn(p: Int) = when { p >= 100 -> 5; p >= 50 -> 4; p >= 25 -> 3; p > -25 -> 2; p > -75 -> 1; else -> 0 }

/** ชื่อบัดดี้และหัวข้อเล็กใช้ฟอนต์ Mali */
@Composable
fun TextStyle.mali() = copy(fontFamily = LocalDisplayFont.current, fontWeight = FontWeight.Bold)
