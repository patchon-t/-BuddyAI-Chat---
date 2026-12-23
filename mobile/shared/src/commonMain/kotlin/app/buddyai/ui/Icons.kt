package app.buddyai.ui

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.unit.dp

// ไอคอนเส้นชุดเดียวกับเว็บ (sprite ใน public/index.html)
private val PATHS = mapOf(
    "home" to listOf("M3.5 10.5 12 3.5l8.5 7", "M5.5 9v11.5h13V9", "M10 20.5v-6h4v6"),
    "chat" to listOf("M4 5.5h16v10.5H9.5L4 20z", "M8 9.5h8M8 12.5h5"),
    "flask" to listOf("M9 3.5h6", "M10 3.5v6L4.6 18.8a1.5 1.5 0 0 0 1.3 2.2h12.2a1.5 1.5 0 0 0 1.3-2.2L14 9.5v-6", "M7.2 15h9.6"),
    "sliders" to listOf("M4 6.5h9M17 6.5h3M4 12h3M11 12h9M4 17.5h11M19 17.5h1", "M13 6.5a2 2 0 1 0 4 0a2 2 0 1 0 -4 0z", "M7 12a2 2 0 1 0 4 0a2 2 0 1 0 -4 0z", "M15 17.5a2 2 0 1 0 4 0a2 2 0 1 0 -4 0z"),
    "search" to listOf("M4.5 11a6.5 6.5 0 1 0 13 0a6.5 6.5 0 1 0 -13 0z", "m20 20-4.4-4.4"),
    "back" to listOf("m14.5 5-7 7 7 7"),
    "close" to listOf("M6 6l12 12M18 6 6 18"),
    "info" to listOf("M3.5 12a8.5 8.5 0 1 0 17 0a8.5 8.5 0 1 0 -17 0z", "M12 11v5.5M12 7.8v.01"),
    "gift" to listOf("M3.5 8h17v4.5h-17v-4.5z", "M5 12.5v8h14v-8M12 8v12.5", "M12 8c-1.6-3.6-5.5-4-5.5-1.7C6.5 8 9.6 8 12 8zm0 0c1.6-3.6 5.5-4 5.5-1.7C17.5 8 14.4 8 12 8z"),
    "send" to listOf("M4.5 12h14", "m13 6 6 6-6 6"),
    "heart" to listOf("M12 20s-7.8-4.6-7.8-10.3A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.8 2.5C19.8 15.4 12 20 12 20z"),
    "star" to listOf("m12 3.8 2.5 5.1 5.6.8-4 4 .9 5.6-5-2.6-5 2.6.9-5.6-4-4 5.6-.8z"),
    "crown" to listOf("M4 18.5h16", "M4.5 16 3.5 7.5l4.7 3.6L12 5l3.8 6.1 4.7-3.6-1 8.5z"),
    "seal" to listOf("m12 3 2.2 1.6 2.7-.1.9 2.6 2.2 1.6-.8 2.6.8 2.6-2.2 1.6-.9 2.6-2.7-.1L12 21l-2.2-1.6-2.7.1-.9-2.6L4 15.3l.8-2.6L4 10.1l2.2-1.6.9-2.6 2.7.1z", "m8.8 12.2 2.2 2.2 4.3-4.4"),
    "lock" to listOf("M6.5 10.5h11a1.5 1.5 0 0 1 1.5 1.5v7a1.5 1.5 0 0 1 -1.5 1.5h-11a1.5 1.5 0 0 1 -1.5 -1.5v-7a1.5 1.5 0 0 1 1.5 -1.5z", "M8 10.5V8a4 4 0 0 1 8 0v2.5"),
    "eye" to listOf("M2.8 12S6.3 6 12 6s9.2 6 9.2 6-3.5 6-9.2 6-9.2-6-9.2-6z", "M9.4 12a2.6 2.6 0 1 0 5.2 0a2.6 2.6 0 1 0 -5.2 0z"),
    "eye-off" to listOf("M3.5 3.5l17 17", "M10.3 6.2A9 9 0 0 1 12 6c5.7 0 9.2 6 9.2 6a15 15 0 0 1-2.7 3.3M6.6 7.7C4.2 9.3 2.8 12 2.8 12s3.5 6 9.2 6a8.7 8.7 0 0 0 4-1"),
    "trophy" to listOf("M8 4h8v5a4 4 0 0 1-8 0z", "M8 6H5a3 3 0 0 0 3 4.2M16 6h3a3 3 0 0 1-3 4.2", "M12 13v4M8.5 20.5h7M10 17h4v3.5h-4z"),
    "flame" to listOf("M12 21c-3.8 0-6.5-2.6-6.5-6.1 0-3.7 3-5.7 3.4-9.4 2.3 1.4 3.6 3.4 3.7 5.4 1-.9 1.8-2.3 1.9-3.9 2.4 1.9 4 4.5 4 7.9 0 3.5-2.7 6.1-6.5 6.1z"),
    "spark" to listOf("M12 3.5c.6 4.7 2.3 6.4 7 7-4.7.6-6.4 2.3-7 7-.6-4.7-2.3-6.4-7-7 4.7-.6 6.4-2.3 7-7z", "M19 17.5v3M17.5 19h3"),
    "plus" to listOf("M12 5v14M5 12h14"),
    "pen" to listOf("M4.5 19.5h4L19 9a2.1 2.1 0 0 0-3-3L5.5 16.5z", "m14.5 7.5 2.9 2.9"),
    "flag" to listOf("M5.5 21V4", "M5.5 4.5h11.5l-2.2 4 2.2 4H5.5"),
    "link" to listOf("M10 14a4 4 0 0 0 5.7 0l3-3A4 4 0 0 0 13 5.3l-1 1", "M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"),
    "trash" to listOf("M4.5 7h15M10 11v6M14 11v6", "m6.5 7 .8 13.5h9.4L17.5 7M9.5 7V4h5v3"),
    "play" to listOf("M6 5h12a3 3 0 0 1 3 3v8a3 3 0 0 1 -3 3h-12a3 3 0 0 1 -3 -3v-8a3 3 0 0 1 3 -3z", "M10 9.2v5.6l4.6-2.8z"),
    "coin" to listOf("M3.5 12a8.5 8.5 0 1 0 17 0a8.5 8.5 0 1 0 -17 0z", "M7 12a5 5 0 1 0 10 0a5 5 0 1 0 -10 0z", "M12 9.5v5"),
    "user" to listOf("M8.2 8.5a3.8 3.8 0 1 0 7.6 0a3.8 3.8 0 1 0 -7.6 0z", "M4.5 20.5a7.5 7.5 0 0 1 15 0"),
    "ticket" to listOf("M3.5 6.5h17v3.7a1.8 1.8 0 0 0 0 3.6v3.7h-17v-3.7a1.8 1.8 0 0 0 0-3.6z", "M14.5 6.5v11"),
    "clock" to listOf("M3.5 12a8.5 8.5 0 1 0 17 0a8.5 8.5 0 1 0 -17 0z", "M12 7.5V12l3 2"),
    "history" to listOf("M3.8 12a8.2 8.2 0 1 0 2.6-6L3.8 8.5", "M3.8 3.8v4.7h4.7", "M12 8v4.2l2.8 1.8"),
    "check" to listOf("m5 12.5 4.5 4.5L19 7.5"),
    "bulb" to listOf("M9.5 18h5M10.3 21h3.4", "M12 3a6 6 0 0 0-3.6 10.8c.7.5 1.1 1.3 1.1 2.2h5c0-.9.4-1.7 1.1-2.2A6 6 0 0 0 12 3z"),
    "image" to listOf("M4.5 4.5h15a1 1 0 0 1 1 1v13a1 1 0 0 1 -1 1h-15a1 1 0 0 1 -1 -1v-13a1 1 0 0 1 1 -1z", "M7.2 10a1.8 1.8 0 1 0 3.6 0a1.8 1.8 0 1 0 -3.6 0z", "m20.5 15.5-4.8-4.8-9.2 8.8"),
    "globe" to listOf("M3.5 12a8.5 8.5 0 1 0 17 0a8.5 8.5 0 1 0 -17 0z", "M3.5 12h17M12 3.5c2.4 2.4 3.6 5.2 3.6 8.5s-1.2 6.1-3.6 8.5c-2.4-2.4-3.6-5.2-3.6-8.5S9.6 5.9 12 3.5z"),
    "drop" to listOf("M12 3.5s6 6.4 6 10.8a6 6 0 0 1-12 0c0-4.4 6-10.8 6-10.8z", "M9.3 14.5a2.8 2.8 0 0 0 2.4 2.8"),
    "wind" to listOf("M3.5 8.5h10.3a2.8 2.8 0 1 0-2.6-3.8", "M3.5 12h14.8a2.8 2.8 0 1 1-2.6 3.8", "M3.5 15.5h7"),
    "bolt" to listOf("M13.5 3 5.5 13.5h5.8L10.5 21l8-10.5h-5.8z"),
    "megaphone" to listOf("M4 10v4h3l8 4.5v-13L7 10z", "M7 14l1.2 5h2.6L9.8 14.6M18.5 9.5a3.5 3.5 0 0 1 0 5"),
    "logout" to listOf("M14 4.5H5v15h9", "M10.5 12h10M17 8.5l3.5 3.5-3.5 3.5"),
    "save" to listOf("M5 4.5h11.5l2.5 2.5v12.5H5z", "M8 4.5v4.5h7V4.5M8 19.5v-5.5h8v5.5"),
    "refresh" to listOf("M19.5 11.5a7.5 7.5 0 1 1-2.2-5.3", "M19.5 4.5v4.5H15"),
    "book" to listOf("M12 6.5C10 5 7 4.5 3.5 5v13.5c3.5-.5 6.5 0 8.5 1.5 2-1.5 5-2 8.5-1.5V5C17 4.5 14 5 12 6.5z", "M12 6.5V20"),
    "arrow-up" to listOf("M12 19.5v-15M6.5 10 12 4.5l5.5 5.5"),
    "layers" to listOf("m12 3.5 8.5 4.5-8.5 4.5L3.5 8z", "m3.5 12.5 8.5 4.5 8.5-4.5", "m3.5 16.5 8.5 4 8.5-4"),
    "command" to listOf("M7 4.5h10a3.5 3.5 0 0 1 3.5 3.5v8a3.5 3.5 0 0 1 -3.5 3.5h-10a3.5 3.5 0 0 1 -3.5 -3.5v-8a3.5 3.5 0 0 1 3.5 -3.5z", "m10.5 8.5-3 7M12.5 15.5h4"),
    "wallet" to listOf("M4.5 7.5v10a2 2 0 0 0 2 2h12a1 1 0 0 0 1-1v-3", "M19.5 11.5v-3a1 1 0 0 0-1-1h-12a2 2 0 0 1 0-4h10v4", "M15.5 11.5h5v4h-5a2 2 0 0 1 0-4z"),
    "bug" to listOf("M12 8a4.5 4.5 0 0 1 4.5 4.5v3a4.5 4.5 0 0 1 -9 0v-3a4.5 4.5 0 0 1 4.5 -4.5z", "M9.5 8a2.5 2.5 0 0 1 5 0M12 12v8M7.5 13H4M20 13h-3.5M7.8 17.5 5 19.5M16.2 17.5l2.8 2M7.8 9.5 5.5 7.5M16.2 9.5l2.3-2"),
    "asterisk" to listOf("M12 4.5v15M5.5 8.2l13 7.6M18.5 8.2l-13 7.6"),
    "quote" to listOf("M6 7.5h4.5V12c0 3-1.5 4.7-4 5.5M13.5 7.5H18V12c0 3-1.5 4.7-4 5.5"),
    "more" to listOf("M12 5.5h.01M12 12h.01M12 18.5h.01"),
)

private val cache = mutableMapOf<String, ImageVector>()

fun icon(name: String, filled: Boolean = false): ImageVector = cache.getOrPut(if (filled) "$name*" else name) {
    val ink = SolidColor(Color.White)
    ImageVector.Builder(name, 24.dp, 24.dp, 24f, 24f).apply {
        for (d in PATHS.getValue(name)) addPath(
            PathParser().parsePathString(d).toNodes(), fill = if (filled) ink else null, stroke = ink,
            strokeLineWidth = if (name == "more") 2.6f else 1.7f, strokeLineCap = StrokeCap.Round, strokeLineJoin = StrokeJoin.Round,
        )
    }.build()
}
