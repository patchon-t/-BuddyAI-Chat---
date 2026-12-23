package app.buddyai

import kotlin.math.abs

private val VARS = Regex("""\{\{\s*(user|char|buddy)\s*\}\}""", RegexOption.IGNORE_CASE)
fun fillVars(text: String, user: String, char: String) =
    VARS.replace(text) { if (it.groupValues[1].lowercase() == "user") user else char }

private val REL = Regex("""^\s*\[rel\s*([+-]?\d+)\][ \t]*\n?""", RegexOption.IGNORE_CASE)
private val REL_PARTIAL = Regex("""^\s*\[(r(e(l[^\]\n]*)?)?)?$""", RegexOption.IGNORE_CASE)

/** บรรทัดแรก [rel ±N] ของคำตอบ = ความสัมพันธ์ที่เปลี่ยน แยกออกจากข้อความ */
fun splitRel(content: String): Pair<Int, String> {
    val m = REL.find(content) ?: return 0 to content
    return (m.groupValues[1].removePrefix("+").toIntOrNull() ?: 0) to content.substring(m.range.last + 1)
}

/** ระหว่างที่คำตอบกำลังไหลมา แท็กอาจมาแค่ครึ่งเดียว ยังไม่ต้องแสดง */
fun liveText(raw: String) = if (REL_PARTIAL.matches(raw)) "" else splitRel(raw).second

enum class Kind { Say, Act }
data class Piece(val text: String, val kind: Kind, val emphasis: Boolean = false)
data class Rich(val status: List<String>, val pieces: List<Piece>)

private val STATUS = Regex("""^\s*\[([^\]\n]+)\][ \t]*\n?""")
private val ACTION = Regex("""\*([^*]+)\*""")
private val EMPH = Regex("""€([^€\n]+)€""")
private val EMPH_MINE = Regex("""€([^€\n]+)€|["“]([^"“”\n]+)["”]""")

/** [สถานะ] บรรทัดแรก · *การกระทำ* · ที่เหลือเป็นคำพูด (กติกาเดียวกับหน้าเว็บ) */
fun parseRich(source: String, mine: Boolean = false, live: Boolean = false): Rich {
    var text = source.trim()
    var status = emptyList<String>()
    STATUS.find(text)?.let { m ->
        status = m.groupValues[1].split('|').map { it.trim() }.filter { it.isNotEmpty() }
        text = text.substring(m.range.last + 1)
    }
    val out = mutableListOf<Piece>()
    fun add(t: String, kind: Kind) {
        var at = 0
        for (m in (if (mine) EMPH_MINE else EMPH).findAll(t)) {
            if (m.range.first > at) out += Piece(t.substring(at, m.range.first), kind)
            out += Piece(m.groupValues.drop(1).first { it.isNotEmpty() }, kind, true)
            at = m.range.last + 1
        }
        if (at < t.length) out += Piece(t.substring(at), kind)
    }
    var at = 0
    for (m in ACTION.findAll(text)) {
        if (m.range.first > at) add(text.substring(at, m.range.first), Kind.Say)
        add(m.groupValues[1].trim(), Kind.Act)
        at = m.range.last + 1
    }
    if (at < text.length) {
        val rest = text.substring(at)
        val open = rest.indexOf('*')
        // ดอกจันที่ยังไม่ปิดเพราะกำลังพิมพ์อยู่: แสดงเป็นการกระทำไปก่อน
        if (live && open >= 0) {
            if (open > 0) add(rest.substring(0, open), Kind.Say)
            if (open + 1 < rest.length) add(rest.substring(open + 1), Kind.Act)
        } else add(rest, Kind.Say)
    }
    return Rich(status, out)
}

fun Int.grouped(): String {
    val s = abs(this).toString().reversed().chunked(3).joinToString(",").reversed()
    return if (this < 0) "-$s" else s
}

fun compact(n: Int) = when {
    n >= 1_000_000 -> "${n / 1_000_000}.${n % 1_000_000 / 100_000}M"
    n >= 10_000 -> "${n / 1000}K"
    else -> n.grouped()
}

private const val DAY = 86_400_000L
private const val THAI = 7 * 3_600_000L
private val MONTHS = listOf("ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค.")

/** เวลาไทยแบบสั้น: วันนี้แสดงเวลา เมื่อวาน หรือวันที่ */
fun shortTime(at: Long, now: Long): String {
    if (at <= 0) return ""
    val local = at + THAI
    val day = local / DAY
    val today = (now + THAI) / DAY
    val minutes = (local % DAY / 60_000).toInt()
    val clock = "${(minutes / 60).toString().padStart(2, '0')}:${(minutes % 60).toString().padStart(2, '0')}"
    if (day == today) return clock
    if (day == today - 1) return "เมื่อวาน"
    val (_, month, d) = thaiDay(day)
    return "$d ${MONTHS[month - 1]}"
}

/** แปลงเลขวันเป็น ปี เดือน วัน (ปฏิทินเกรกอเรียน) */
private fun thaiDay(day: Long): Triple<Int, Int, Int> {
    val z = day + 719_468
    val era = z / 146_097
    val doe = z - era * 146_097
    val yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365
    val doy = doe - (365 * yoe + yoe / 4 - yoe / 100)
    val mp = (5 * doy + 2) / 153
    val month = (if (mp < 10) mp + 3 else mp - 9).toInt()
    return Triple((yoe + era * 400 + if (month <= 2) 1 else 0).toInt(), month, (doy - (153 * mp + 2) / 5 + 1).toInt())
}

/** วันที่แบบ 23 ธ.ค. 69 */
fun thaiDate(at: Long): String {
    val (y, m, d) = thaiDay((at + THAI) / DAY)
    return "$d ${MONTHS[m - 1]} ${((y + 543) % 100).toString().padStart(2, '0')}"
}

/** ผ่านมานานเท่าไหร่ คำเดียวกับหน้าเว็บ */
fun timeAgo(at: Long, now: Long): String {
    val m = (now - at) / 60_000
    return when { at <= 0 -> ""; m < 1 -> "เมื่อกี้"; m < 60 -> "$m นาที"; m < 1440 -> "${m / 60} ชม."; else -> "${m / 1440} วัน" }
}

fun parseColor(hex: String): Long? = hex.removePrefix("#").takeIf { it.length == 6 }?.toLongOrNull(16)?.let { 0xFF000000 or it }

private const val B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"
fun base64Url(data: ByteArray): String = buildString {
    var i = 0
    while (i < data.size) {
        val left = data.size - i
        val n = (data[i].toInt() and 255 shl 16) or
            ((if (left > 1) data[i + 1].toInt() and 255 else 0) shl 8) or (if (left > 2) data[i + 2].toInt() and 255 else 0)
        append(B64[n shr 18 and 63]); append(B64[n shr 12 and 63])
        if (left > 1) append(B64[n shr 6 and 63])
        if (left > 2) append(B64[n and 63])
        i += 3
    }
}
