package app.buddyai

import kotlin.test.Test
import kotlin.test.assertEquals

class FormatTest {
    @Test fun relationTag() {
        assertEquals(3 to "สวัสดี", splitRel("[rel +3]\nสวัสดี"))
        assertEquals(-2 to "*เมิน*", splitRel("[rel -2] *เมิน*"))
        assertEquals(0 to "[📅 วันนี้]\nดี", splitRel("[📅 วันนี้]\nดี"))
        // แท็กที่มาไม่ครบต้องไม่กะพริบบนจอ
        listOf("[", "[re", "[rel", "[rel +").forEach { assertEquals("", liveText(it)) }
        assertEquals("[📅", liveText("[📅"))
    }

    @Test fun richText() {
        val r = parseRich("[📅 จันทร์ | 📍 บ้าน]\n*ยิ้ม* มาแล้วเหรอ €คิดถึง€")
        assertEquals(listOf("📅 จันทร์", "📍 บ้าน"), r.status)
        assertEquals(listOf(Piece("ยิ้ม", Kind.Act), Piece(" มาแล้วเหรอ ", Kind.Say), Piece("คิดถึง", Kind.Say, true)), r.pieces)
        assertEquals(listOf(Piece("ไป ", Kind.Say), Piece("เดินเข้า", Kind.Act)), parseRich("ไป *เดินเข้า", live = true).pieces)
        assertEquals(listOf(Piece("หวัดดี", Kind.Say, true)), parseRich("\"หวัดดี\"", mine = true).pieces)
    }

    @Test fun variablesAndNumbers() {
        assertEquals("มะลิ รัก แพร", fillVars("{{Char}} รัก {{ user }}", "แพร", "มะลิ"))
        assertEquals("1,234,567", 1234567.grouped())
        assertEquals("-1,000", (-1000).grouped())
        assertEquals("12K", compact(12_345))
        assertEquals("1.2M", compact(1_250_000))
    }

    @Test fun thaiTime() {
        val now = 1_798_000_000_000 // 23 ธ.ค. 2026 11:26 เวลาไทย
        assertEquals("11:26", shortTime(now, now))
        assertEquals("เมื่อวาน", shortTime(now - 86_400_000, now))
        assertEquals("29 ก.พ.", shortTime(1_709_172_000_000, now))
        assertEquals("1 ม.ค.", shortTime(1_767_200_400_000, now))
    }

    @Test fun base64ForGoogleLogin() {
        assertEquals("", base64Url(byteArrayOf()))
        assertEquals("_-8", base64Url(byteArrayOf(-1, -17)))
        assertEquals("AQID", base64Url(byteArrayOf(1, 2, 3)))
        assertEquals(43, base64Url(ByteArray(32)).length)
    }
}
