package app.buddyai.ui

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.AnimatedVisibilityScope
import androidx.compose.animation.ExperimentalSharedTransitionApi
import androidx.compose.animation.SharedTransitionScope
import androidx.compose.animation.SizeTransform
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.keyframes
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.draggable
import androidx.compose.foundation.gestures.rememberDraggableState
import androidx.compose.foundation.interaction.InteractionSource
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.nestedscroll.NestedScrollConnection
import androidx.compose.ui.input.nestedscroll.NestedScrollSource
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.Velocity
import androidx.compose.ui.unit.dp
import app.buddyai.res.Res
import app.buddyai.res.logo
import org.jetbrains.compose.resources.painterResource
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.roundToInt
import kotlin.math.sin
import kotlin.random.Random

// การเคลื่อนไหวทั้งหมดของแอปอยู่ที่นี่ จังหวะเดียวกับเว็บ (rise, up, bump, rel-float, boot ใน public/style.css)
// ผู้ใช้ปิดภาพเคลื่อนไหวในตั้งค่า Android: Compose ข้ามไปเฟรมสุดท้ายให้เอง จึงไม่ต้องเช็กแยก

/** เส้นโค้งเดียวกับแผ่นเมนูของเว็บ */
val EaseUp = CubicBezierEasing(.2f, .8f, .3f, 1f)
fun <T> bouncy(stiffness: Float = 420f) = spring<T>(dampingRatio = .58f, stiffness = stiffness)

/** ระยะล่างที่เนื้อหาต้องเว้นให้แถบเมนูลอย */
val LocalDock = compositionLocalOf { 0.dp }

/** รูปบัดดี้ลอยจากการ์ดไปหน้าบัดดี้ */
@OptIn(ExperimentalSharedTransitionApi::class)
class Flight(val shared: SharedTransitionScope, val page: AnimatedVisibilityScope, /** แท็บที่กดมา: กันรูปลอยข้ามแท็บ */ val from: String, /** กำลังปัดกลับ: ทั้งหน้าเลื่อนตามนิ้ว รูปจึงไม่ลอยแยก */ val still: Boolean = false)
val LocalFlight = compositionLocalOf<Flight?> { null }

@OptIn(ExperimentalSharedTransitionApi::class)
@Composable
fun Modifier.fly(id: String): Modifier {
    val f = LocalFlight.current ?: return this
    return with(f.shared) { this@fly.sharedElement(rememberSharedContentState(if (f.still) "still-${f.page.hashCode()}-$id" else "${f.from}-$id"), f.page, boundsTransform = { _, _ -> spring(.86f, 380f) }) }
}

/** ของที่ต้องอยู่เหนือรูปที่กำลังลอย (เงาไล่สี ปุ่ม) จางเข้าออกพร้อมหน้า */
@OptIn(ExperimentalSharedTransitionApi::class)
@Composable
fun Modifier.overFlight(): Modifier {
    val f = LocalFlight.current ?: return this
    if (f.still) return this
    return with(f.shared) { with(f.page) { this@overFlight.renderInSharedTransitionScopeOverlay(zIndexInOverlay = 1f).animateEnterExit(fadeIn(tween(300)), fadeOut(tween(120))) } }
}

/** ยุบลงนิดเมื่อกด แล้วเด้งกลับ */
@Composable
fun Modifier.press(source: InteractionSource, to: Float = .96f): Modifier {
    val down by source.collectIsPressedAsState()
    val s by animateFloatAsState(if (down) to else 1f, bouncy(700f))
    return graphicsLayer { scaleX = s; scaleY = s }
}

/** กดได้ มีแรงเด้ง */
@Composable
fun Modifier.tap(shape: Shape, enabled: Boolean = true, label: String? = null, to: Float = .97f, onClick: () -> Unit): Modifier {
    val source = remember { MutableInteractionSource() }
    return press(source, to).clip(shape).clickable(source, androidx.compose.material3.ripple(), enabled, label, onClick = onClick)
}

/** เลื่อนขึ้นพร้อมจางเข้า เล่นครั้งเดียวตอนโผล่ */
@Composable
fun Modifier.rise(index: Int = 0, play: Boolean = true, key: Any? = null, distance: Dp = 14.dp): Modifier {
    val on = remember(key) { play }
    val t = remember(key) { Animatable(if (on) 0f else 1f) }
    LaunchedEffect(key) { if (on) t.animateTo(1f, tween(320, index.coerceIn(0, 8) * 38, EaseUp)) }
    return graphicsLayer { alpha = t.value; translationY = (1 - t.value) * distance.toPx() }
}

/** กระตุกโตแล้วกลับ ทุกครั้งที่ค่าเปลี่ยน (ไม่เล่นตอนโผล่ครั้งแรก) */
@Composable
fun Modifier.bump(value: Any?, peak: Float = 1.18f): Modifier {
    val s = remember { Animatable(1f) }
    val first = remember { mutableStateOf(true) }
    LaunchedEffect(value) {
        if (first.value) first.value = false
        else s.animateTo(1f, keyframes { durationMillis = 460; .72f at 60; peak at 230 })
    }
    return graphicsLayer { scaleX = s.value; scaleY = s.value }
}

/** แสงวิ่งผ่านระหว่างรอโหลด */
@Composable
fun Skeleton(modifier: Modifier, shape: Shape = MaterialTheme.shapes.medium) {
    val x by rememberInfiniteTransition().animateFloat(-1f, 2f, infiniteRepeatable(tween(1300, easing = LinearEasing)))
    val base = palette.paper2; val light = palette.line
    Box(modifier.clip(shape).drawBehind {
        drawRect(Brush.linearGradient(listOf(base, light, base), Offset(size.width * x, 0f), Offset(size.width * (x + .8f), size.height)))
    })
}

@Composable
fun SkeletonRows(n: Int = 3) = Column(Modifier.fillMaxWidth(), Arrangement.spacedBy(10.dp)) { repeat(n) { Skeleton(Modifier.fillMaxWidth().height(60.dp)) } }

/** จุดสามจุดระหว่างบัดดี้พิมพ์ */
@Composable
fun TypingDots() {
    val t = rememberInfiniteTransition()
    Row(Modifier.padding(vertical = 8.dp, horizontal = 2.dp), Arrangement.spacedBy(5.dp)) {
        repeat(3) { i ->
            val v by t.animateFloat(0f, 0f, infiniteRepeatable(keyframes { durationMillis = 1200; 0f at i * 160; 1f at i * 160 + 260; 0f at i * 160 + 560 }))
            Box(Modifier.size(7.dp).graphicsLayer { alpha = .35f + v * .65f; translationY = -v * 4.dp.toPx() }.background(palette.ink2, CircleShape))
        }
    }
}

/** หน้าโหลดแบบเดียวกับเว็บ: โลโก้ลอย มีวงหมุนสามวง */
@Composable
fun Boot(modifier: Modifier = Modifier) = Column(
    modifier.fillMaxSize().background(Brush.verticalGradient(listOf(palette.paper2, palette.paper))), Arrangement.spacedBy(26.dp, Alignment.CenterVertically), Alignment.CenterHorizontally,
) {
    val t = rememberInfiniteTransition()
    @Composable fun turn(ms: Int, back: Boolean = false) = t.animateFloat(0f, if (back) -360f else 360f, infiniteRepeatable(tween(ms, easing = LinearEasing)))
    val a by turn(1100); val b by turn(1600, true); val c by turn(2400)
    val bob by t.animateFloat(0f, 1f, infiniteRepeatable(tween(800, easing = FastOutSlowInEasing), RepeatMode.Reverse))
    val accent = palette.accent; val ochre = palette.ochre
    Box(Modifier.size(148.dp).drawBehind {
        fun ring(inset: Dp, angle: Float, color: Color) {
            val i = inset.toPx()
            rotate(angle) { drawArc(color, -135f, 90f, false, Offset(i, i), androidx.compose.ui.geometry.Size(size.width - i * 2, size.height - i * 2), style = Stroke(3.dp.toPx(), cap = StrokeCap.Round)) }
        }
        ring(8.dp, a, accent); ring(20.dp, b, ochre); ring(1.dp, c, accent.copy(alpha = .4f))
    }, Alignment.Center) {
        Image(painterResource(Res.drawable.logo), null, Modifier.size(76.dp).graphicsLayer { translationY = -bob * 6.dp.toPx(); scaleX = 1 + bob * .03f; scaleY = scaleX }.clip(RoundedCornerShape(24.dp)))
    }
    Text("กำลังพาบัดดี้มาหาคุณ", style = MaterialTheme.typography.titleMedium.copy(fontFamily = LocalDisplayFont.current), color = palette.ink2)
}

/** เศษกระดาษพุ่งออกจากกลาง เล่นทุกครั้งที่ shots เพิ่ม */
@Composable
fun Burst(shots: Int, modifier: Modifier = Modifier) {
    val t = remember { Animatable(1f) }
    LaunchedEffect(shots) { if (shots > 0) { t.snapTo(0f); t.animateTo(1f, tween(1100, easing = LinearEasing)) } }
    val colors = listOf(palette.accent, palette.ochre, palette.ok, Color(0xFF9D91FF))
    val bits = remember(shots) { val r = Random(shots); List(34) { floatArrayOf(r.nextFloat() * 2 * PI.toFloat(), .35f + r.nextFloat() * .65f, r.nextFloat() * 360f, 3f + r.nextFloat() * 4f) } }
    if (t.value < 1f) Canvas(modifier.clearAndSetSemantics {}) {
        val p = t.value; val out = 1 - (1 - p) * (1 - p) * (1 - p)
        bits.forEachIndexed { i, (angle, power, spin, side) ->
            val x = center.x + cos(angle) * power * size.width * .5f * out
            val y = center.y + sin(angle) * power * 130.dp.toPx() * out + 170.dp.toPx() * p * p
            rotate(spin + p * 420f, Offset(x, y)) {
                drawRect(colors[i % colors.size], Offset(x, y), androidx.compose.ui.geometry.Size(side.dp.toPx(), side.dp.toPx() * .6f), alpha = (1.6f - p * 1.6f).coerceIn(0f, 1f))
            }
        }
    }
}

/** แผ่นเมนู: มือถือขึ้นจากล่าง ปัดลงเพื่อปิดได้ จอกว้างอยู่กลางจอ · value = null คือปิด (ยังเห็นของเดิมจนเลื่อนลงจบ) */
@Composable
fun <T : Any> SheetHost(value: T?, onClose: () -> Unit, content: @Composable (T) -> Unit) {
    var last by remember { mutableStateOf(value) }
    if (value != null) last = value
    val compact = size.compact
    val open = value != null
    AnimatedVisibility(open, enter = fadeIn(tween(180)), exit = fadeOut(tween(200))) {
        val page = this
        val quiet = Modifier.clickable(MutableInteractionSource(), null, onClick = onClose)
        var drag by remember { mutableFloatStateOf(0f) }
        var held by remember { mutableStateOf(false) }
        // ปัดปิดแล้วเปิดใหม่ก่อนเลื่อนลงจบ: กลับมาที่ตำแหน่งปกติ
        LaunchedEffect(open) { if (open) drag = 0f }
        val close by rememberUpdatedState(onClose)
        fun release(speed: Float) { held = false; if (drag > 240f || speed > 1600f) close() else drag = 0f }
        // เนื้อหาอยู่บนสุดแล้วยังลากลงต่อ = ดึงทั้งแผ่นลง ไม่ต้องจับที่ขีดด้านบน
        val pull = remember {
            object : NestedScrollConnection {
                override fun onPreScroll(available: Offset, source: NestedScrollSource): Offset {
                    if (drag <= 0f || available.y >= 0f) return Offset.Zero
                    val used = maxOf(available.y, -drag)
                    drag += used
                    return Offset(0f, used)
                }
                override fun onPostScroll(consumed: Offset, available: Offset, source: NestedScrollSource): Offset {
                    if (source != NestedScrollSource.UserInput || available.y <= 0f) return Offset.Zero
                    held = true; drag += available.y
                    return Offset(0f, available.y)
                }
                override suspend fun onPreFling(available: Velocity): Velocity {
                    if (!held) return Velocity.Zero
                    val pulling = drag > 0f
                    release(available.y)
                    return if (pulling) available else Velocity.Zero
                }
            }
        }
        val y by animateFloatAsState(drag, if (held) spring(stiffness = Spring.StiffnessHigh) else bouncy())
        Box(
            // เงาคลุมถึงใต้แถบระบบด้วย
            Modifier.fillMaxSize().drawBehind { val more = 400.dp.toPx(); drawRect(Color(0xFF05060F).copy(alpha = .68f), Offset(-more, -more), androidx.compose.ui.geometry.Size(size.width + more * 2, size.height + more * 2)) }.then(quiet),
            if (compact) Alignment.BottomCenter else Alignment.Center,
        ) {
            val shape = if (compact) RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp) else RoundedCornerShape(28.dp)
            val move = with(page) {
                if (compact) Modifier.animateEnterExit(slideInVertically(tween(300, easing = EaseUp)) { it / 2 }, slideOutVertically(tween(200)) { it / 2 })
                else Modifier.animateEnterExit(scaleIn(tween(240, easing = EaseUp), .92f), scaleOut(tween(180), .95f))
            }
            Box(
                Modifier.padding(top = 20.dp, bottom = if (compact) 0.dp else 20.dp).then(move).offset { IntOffset(0, y.roundToInt()) }.widthIn(max = 520.dp).fillMaxWidth().clip(shape).background(palette.card)
                    .border(1.dp, palette.line, shape).clickable(MutableInteractionSource(), null) {},
            ) {
                Column(if (compact) Modifier.nestedScroll(pull) else Modifier) {
                    if (compact) Box(
                        Modifier.fillMaxWidth().draggable(
                            rememberDraggableState { drag = (drag + it).coerceAtLeast(0f) }, Orientation.Vertical,
                            onDragStarted = { held = true }, onDragStopped = { v -> release(v) },
                        ).padding(top = 10.dp, bottom = 6.dp), Alignment.Center,
                    ) { Box(Modifier.size(40.dp, 4.dp).background(palette.line2, CircleShape)) }
                    // เปลี่ยนจากเมนูหนึ่งไปอีกเมนู: แผ่นเดิมปรับความสูงเอง ไม่เด้งขึ้นใหม่
                    AnimatedContent(last, transitionSpec = { fadeIn(tween(200, 60)) togetherWith fadeOut(tween(90)) using SizeTransform { _, _ -> tween(260, easing = EaseUp) } }) { now ->
                        Column(Modifier.verticalScroll(rememberScrollState()).padding(horizontal = 20.dp).padding(top = if (compact) 6.dp else 20.dp, bottom = 24.dp), Arrangement.spacedBy(12.dp)) { now?.let { content(it) } }
                    }
                }
                // กำลังเลื่อนปิด: กันแตะซ้ำ
                if (!open) Box(Modifier.matchParentSize().clickable(MutableInteractionSource(), null) {})
            }
        }
    }
}
