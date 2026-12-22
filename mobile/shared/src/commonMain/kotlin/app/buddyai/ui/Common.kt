package app.buddyai.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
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
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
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

val LocalApp = compositionLocalOf<AppState> { error("no app") }
val app @Composable get() = LocalApp.current

@Composable
fun Ico(name: String, modifier: Modifier = Modifier, label: String? = null, tint: Color = palette.ink2, size: Dp = 22.dp, filled: Boolean = false) =
    Icon(icon(name, filled), label, modifier.size(size), tint)

@Composable
fun IconBtn(name: String, label: String, modifier: Modifier = Modifier, tint: Color = palette.ink2, enabled: Boolean = true, onClick: () -> Unit) =
    IconButton(onClick, modifier, enabled) { Ico(name, label = label, tint = if (enabled) tint else tint.copy(alpha = .4f)) }

@Composable
fun PrimaryBtn(text: String, modifier: Modifier = Modifier, icon: String? = null, enabled: Boolean = true, busy: Boolean = false, onClick: () -> Unit) =
    Button(onClick, modifier.heightIn(min = 48.dp), enabled && !busy, contentPadding = PaddingValues(horizontal = 18.dp, vertical = 10.dp)) {
        if (busy) CircularProgressIndicator(Modifier.size(18.dp), strokeWidth = 2.dp, color = palette.muted)
        else if (icon != null) Ico(icon, tint = if (enabled) palette.onAccent else palette.muted, size = 20.dp)
        if (busy || icon != null) Spacer(Modifier.size(8.dp))
        Text(text, textAlign = TextAlign.Center)
    }

@Composable
fun GhostBtn(text: String, modifier: Modifier = Modifier, icon: String? = null, enabled: Boolean = true, danger: Boolean = false, onClick: () -> Unit) {
    val color = if (danger) palette.bad else palette.ink
    OutlinedButton(
        onClick, modifier.heightIn(min = 48.dp), enabled, border = BorderStroke(1.dp, palette.line2),
        colors = ButtonDefaults.outlinedButtonColors(contentColor = color), contentPadding = PaddingValues(horizontal = 16.dp, vertical = 10.dp),
    ) {
        if (icon != null) { Ico(icon, tint = color.copy(alpha = if (enabled) 1f else .4f), size = 20.dp); Spacer(Modifier.size(8.dp)) }
        Text(text, textAlign = TextAlign.Center)
    }
}

@Composable
fun Heading(text: String, modifier: Modifier = Modifier) =
    Text(text, modifier.semantics { heading() }, style = MaterialTheme.typography.titleMedium, color = palette.ink)

@Composable
fun Hint(text: String, modifier: Modifier = Modifier, align: TextAlign = TextAlign.Start) =
    Text(text, modifier, style = MaterialTheme.typography.bodySmall, color = palette.muted, textAlign = align)

@Composable
fun Panel(modifier: Modifier = Modifier, content: @Composable ColumnScope.() -> Unit) = Column(
    modifier.fillMaxWidth().clip(MaterialTheme.shapes.large).background(palette.paper2).border(1.dp, palette.line, MaterialTheme.shapes.large).padding(16.dp),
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

@Composable
fun Chip(text: String, selected: Boolean = false, icon: String? = null, modifier: Modifier = Modifier, enabled: Boolean = true, onClick: () -> Unit) = Row(
    modifier.heightIn(min = 40.dp).clip(CircleShape).background(if (selected) palette.accent.copy(alpha = .22f) else palette.card)
        .border(1.dp, if (selected) palette.accent else palette.line, CircleShape).clickable(enabled, onClick = onClick).padding(horizontal = 14.dp, vertical = 8.dp),
    Arrangement.spacedBy(6.dp), Alignment.CenterVertically,
) {
    if (icon != null) Ico(icon, size = 17.dp, tint = if (selected) palette.accent else palette.ink2)
    Text(text, style = MaterialTheme.typography.labelMedium, color = if (selected) palette.ink else palette.ink2, maxLines = 1)
}

@Composable
fun Tag(text: String, color: Color = palette.ink2) = Text(
    text, Modifier.clip(CircleShape).background(palette.card).padding(horizontal = 10.dp, vertical = 4.dp),
    style = MaterialTheme.typography.labelSmall, color = color, maxLines = 1, overflow = TextOverflow.Ellipsis,
)

/** รูปบัดดี้ ถ้าไม่มีรูปหรือโหลดไม่ได้ เห็นอีโมจิบนสีประจำตัว */
@Composable
fun BuddyArt(b: Buddy?, modifier: Modifier = Modifier, shape: Shape = CircleShape, emojiSize: Int = 24, url: String? = b?.avatarUrl) {
    val colors = b?.colors.orEmpty().mapNotNull { parseColor(it) }.map { Color(it) }.takeIf { it.size >= 2 } ?: listOf(palette.card, palette.line2)
    Box(modifier.clip(shape).background(Brush.linearGradient(colors)), Alignment.Center) {
        Text(b?.emoji ?: "✨", Modifier.clearAndSetSemantics {}, fontSize = emojiSize.sp)
        if (url != null) AsyncImage(app.api.imageUrl(url), null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop)
    }
}

@Composable
fun FaceArt(emoji: String, url: String?, modifier: Modifier = Modifier, emojiSize: Int = 22) =
    Box(modifier.clip(CircleShape).background(palette.card), Alignment.Center) {
        Text(emoji, Modifier.clearAndSetSemantics {}, fontSize = emojiSize.sp)
        if (url != null) AsyncImage(app.api.imageUrl(url), null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop)
    }

@Composable
fun TopBar(title: String, back: Boolean = false, actions: @Composable RowScope.() -> Unit = {}) {
    val app = app
    Row(
        Modifier.fillMaxWidth().padding(start = if (back) 4.dp else size.edge, end = 4.dp).heightIn(min = if (size.tight) 48.dp else 60.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (back) IconBtn("back", "ย้อนกลับ") { app.back() }
        Text(title, Modifier.weight(1f).semantics { heading() }, style = MaterialTheme.typography.titleLarge, color = palette.ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
        actions()
    }
}

/** หน้าเลื่อนได้ เนื้อหาไม่กว้างเกินไปบนแท็บเล็ต */
@Composable
fun ScrollPage(max: Dp = 640.dp, content: @Composable ColumnScope.() -> Unit) = Box(Modifier.fillMaxSize(), Alignment.TopCenter) {
    Column(
        Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = size.edge).padding(top = 4.dp, bottom = 28.dp),
        Arrangement.spacedBy(14.dp), Alignment.CenterHorizontally,
    ) { Column(Modifier.widthIn(max = max).fillMaxWidth(), Arrangement.spacedBy(14.dp), content = content) }
}

@Composable
fun Empty(icon: String, title: String, text: String, modifier: Modifier = Modifier, action: (@Composable () -> Unit)? = null) = Column(
    modifier.fillMaxWidth().padding(horizontal = 24.dp, vertical = if (size.tight) 16.dp else 48.dp), Arrangement.spacedBy(8.dp), Alignment.CenterHorizontally,
) {
    Ico(icon, size = 34.dp, tint = palette.accent)
    Text(title, style = MaterialTheme.typography.titleMedium, textAlign = TextAlign.Center)
    Hint(text, Modifier.widthIn(max = 380.dp), TextAlign.Center)
    if (action != null) { Spacer(Modifier.size(6.dp)); action() }
}

@Composable
fun BoxScope.Spinner() = CircularProgressIndicator(Modifier.align(Alignment.Center).size(32.dp), strokeWidth = 3.dp)
