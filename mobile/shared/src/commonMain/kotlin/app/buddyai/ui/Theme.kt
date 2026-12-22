package app.buddyai.ui

import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontVariation
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.buddyai.res.Res
import app.buddyai.res.anuphan
import org.jetbrains.compose.resources.Font

/** สีเดียวกับเว็บ สีหลักเปลี่ยนตามระดับการคุย */
class Palette(
    val paper: Color = Color(0xFF12142A), val paper2: Color = Color(0xFF1A1D38), val card: Color = Color(0xFF1F2343),
    val field: Color = Color(0xFF181B35), val ink: Color = Color(0xFFEEF0FF), val ink2: Color = Color(0xFFC7CAE8),
    val muted: Color = Color(0xFF9CA1C6), val line: Color = Color(0xFF2D3259), val line2: Color = Color(0xFF3D4373),
    val accent: Color = Color(0xFFFF6B4A), val onAccent: Color = Color(0xFF24100A),
    val ochre: Color = Color(0xFFFFC24D), val ok: Color = Color(0xFF4FD39A), val bad: Color = Color(0xFFFF8080),
)

private val PALETTES = listOf(
    Palette(),
    Palette(accent = Color(0xFFFF8A3D)),
    Palette(accent = Color(0xFF9D91FF), onAccent = Color(0xFF15102E)),
    Palette(
        paper = Color(0xFF170F1C), paper2 = Color(0xFF21142A), card = Color(0xFF2A1832), field = Color(0xFF1D1224),
        line = Color(0xFF3D2547), line2 = Color(0xFF55325F), muted = Color(0xFFB39DBE), accent = Color(0xFFFF6480), onAccent = Color(0xFF2B0710),
    ),
)

val LocalPalette = compositionLocalOf { PALETTES[0] }
val palette @Composable get() = LocalPalette.current

/** ขนาดหน้าต่างจริงของแอป (ไม่ใช่ของเครื่อง) จึงถูกต้องตอนแบ่งจอหรือพับเครื่องด้วย */
class Size(val width: Dp, val height: Dp, /** ความสูงที่เหลือตอนแป้นพิมพ์เปิด */ val visible: Dp = height) {
    /** มือถือแนวตั้ง: แถบเมนูอยู่ล่าง */
    val compact get() = width < 600.dp
    /** แท็บเล็ตแนวนอนหรือจอกว้าง: รายการแชทอยู่ข้างห้องแชท */
    val expanded get() = width >= 840.dp && height >= 480.dp
    /** จอเล็กมาก หรือมือถือแนวนอน: ลดระยะและซ่อนส่วนที่ไม่จำเป็น */
    val tight get() = width < 360.dp || height < 480.dp
    val edge get() = when { width < 360.dp -> 12.dp; compact -> 16.dp; else -> 24.dp }
}
val LocalSize = compositionLocalOf { Size(400.dp, 800.dp) }
val size @Composable get() = LocalSize.current

@Composable
fun BuddyTheme(level: Int, content: @Composable () -> Unit) {
    val p = PALETTES[(level - 1).coerceIn(0, 3)]
    val family = FontFamily(listOf(FontWeight.Normal, FontWeight.Medium, FontWeight.SemiBold, FontWeight.Bold).map {
        Font(Res.font.anuphan, it, variationSettings = FontVariation.Settings(FontVariation.weight(it.weight)))
    })
    fun style(size: Int, line: Int, weight: FontWeight = FontWeight.Normal) =
        TextStyle(fontFamily = family, fontSize = size.sp, lineHeight = line.sp, fontWeight = weight)
    CompositionLocalProvider(LocalPalette provides p) {
        MaterialTheme(
            colorScheme = darkColorScheme(
                primary = p.accent, onPrimary = p.onAccent, primaryContainer = p.accent.copy(alpha = .22f), onPrimaryContainer = p.ink,
                secondary = p.ink2, onSecondary = p.paper, secondaryContainer = p.accent.copy(alpha = .2f), onSecondaryContainer = p.ink,
                background = p.paper, onBackground = p.ink, surface = p.paper, onSurface = p.ink, surfaceVariant = p.card, onSurfaceVariant = p.muted,
                surfaceContainer = p.paper2, surfaceContainerHigh = p.card, surfaceContainerHighest = p.card, surfaceContainerLow = p.paper2, surfaceContainerLowest = p.field,
                outline = p.line2, outlineVariant = p.line, error = p.bad, onError = p.paper,
            ),
            typography = Typography(
                displayLarge = style(30, 40, FontWeight.Bold), displayMedium = style(28, 38, FontWeight.Bold), displaySmall = style(26, 36, FontWeight.Bold),
                headlineLarge = style(26, 36, FontWeight.Bold), headlineMedium = style(24, 34, FontWeight.Bold), headlineSmall = style(22, 32, FontWeight.Bold),
                titleLarge = style(20, 30, FontWeight.Bold), titleMedium = style(16, 25, FontWeight.SemiBold), titleSmall = style(14, 22, FontWeight.SemiBold),
                bodyLarge = style(16, 26), bodyMedium = style(15, 24), bodySmall = style(13, 20),
                labelLarge = style(15, 22, FontWeight.SemiBold), labelMedium = style(13, 18, FontWeight.Medium), labelSmall = style(12, 16, FontWeight.Medium),
            ),
            shapes = Shapes(
                extraSmall = RoundedCornerShape(10.dp), small = RoundedCornerShape(12.dp), medium = RoundedCornerShape(16.dp),
                large = RoundedCornerShape(20.dp), extraLarge = RoundedCornerShape(24.dp),
            ),
            content = content,
        )
    }
}
