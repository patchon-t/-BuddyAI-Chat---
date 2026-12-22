package app.buddyai

import io.ktor.client.HttpClient
import io.ktor.client.plugins.HttpTimeout
import io.ktor.client.plugins.timeout
import io.ktor.client.request.HttpRequestBuilder
import io.ktor.client.request.header
import io.ktor.client.request.prepareRequest
import io.ktor.client.request.request
import io.ktor.client.request.setBody
import io.ktor.client.request.url
import io.ktor.client.statement.HttpResponse
import io.ktor.client.statement.bodyAsChannel
import io.ktor.client.statement.bodyAsText
import io.ktor.http.HttpMethod
import io.ktor.http.isSuccess
import io.ktor.utils.io.readLine
import kotlinx.coroutines.CancellationException
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

const val SERVER = "https://buddyai-chat.namo2024mntik.workers.dev"

class ApiError(val status: Int, val code: String, message: String) : Exception(message) {
    /** ติดต่อเซิร์ฟเวอร์ไม่ได้เลย (เน็ตหลุด) */
    val offline get() = status == 0
}

fun obj(vararg pairs: Pair<String, Any?>) = JsonObject(pairs.associate { (k, v) -> k to json(v) })
private fun json(v: Any?): JsonElement = when (v) {
    null -> JsonNull
    is JsonElement -> v
    is Boolean -> JsonPrimitive(v)
    is Number -> JsonPrimitive(v)
    is List<*> -> JsonArray(v.map(::json))
    else -> JsonPrimitive(v.toString())
}

class Api(private val storage: Storage, client: HttpClient = HttpClient(), val base: String = SERVER) {
    private val http = client.config {
        expectSuccess = false
        followRedirects = false
        install(HttpTimeout) { connectTimeoutMillis = 15_000; requestTimeoutMillis = 40_000; socketTimeoutMillis = 40_000 }
    }

    // คุกกี้ล็อกอินเก็บในที่ส่วนตัวของแอป
    private val cookies: MutableMap<String, String> =
        storage.read(COOKIES)?.let { runCatching { AppJson.decodeFromString<Map<String, String>>(it) }.getOrNull() }.orEmpty().toMutableMap()

    fun imageUrl(path: String?) = path?.let { if (it.startsWith("/")) base + it else it }

    private fun HttpRequestBuilder.prepare(verb: String, path: String, body: JsonElement?) {
        method = HttpMethod.parse(verb)
        url(base + path)
        header("User-Agent", "BuddyAIApp/2")
        if (cookies.isNotEmpty()) header("Cookie", cookies.entries.joinToString("; ") { "${it.key}=${it.value}" })
        if (body != null) {
            header("Content-Type", "application/json")
            setBody(body.toString())
        }
    }

    private fun keepCookies(res: HttpResponse) {
        val list = res.headers.getAll("Set-Cookie") ?: return
        for (line in list) {
            val pair = line.substringBefore(';')
            val name = pair.substringBefore('=').trim()
            val value = pair.substringAfter('=', "").trim()
            val gone = value.isEmpty() || line.split(';').any { it.trim().equals("Max-Age=0", ignoreCase = true) }
            if (gone) cookies.remove(name) else cookies[name] = value
        }
        storage.write(COOKIES, AppJson.encodeToString(cookies.toMap()))
    }

    private fun failure(status: Int, text: String): ApiError {
        val o = runCatching { AppJson.parseToJsonElement(text).jsonObject }.getOrNull()
        return failure(status, o)
    }
    private fun failure(status: Int, o: JsonObject?) = ApiError(
        status, o?.get("code")?.jsonPrimitive?.contentOrNull.orEmpty(),
        o?.get("error")?.jsonPrimitive?.contentOrNull ?: "เซิร์ฟเวอร์มีปัญหา ลองใหม่อีกครั้ง",
    )

    private suspend fun <T> net(block: suspend () -> T): T = try { block() } catch (e: CancellationException) { throw e } catch (e: ApiError) { throw e } catch (e: Exception) {
        throw ApiError(0, "offline", "ติดต่อเซิร์ฟเวอร์ไม่ได้ เช็กอินเทอร์เน็ตแล้วลองใหม่")
    }

    suspend fun text(verb: String, path: String, body: JsonElement? = null): String = net {
        val res = http.request { prepare(verb, path, body) }
        keepCookies(res)
        val text = res.bodyAsText()
        if (!res.status.isSuccess()) throw failure(res.status.value, text)
        text
    }

    suspend inline fun <reified T> get(path: String): T = decode(text("GET", path))
    suspend inline fun <reified T> send(verb: String, path: String, body: JsonElement = JsonObject(emptyMap())): T = decode(text(verb, path, body))

    /** คำตอบที่แอปรุ่นนี้อ่านไม่ออก ต้องขึ้นเป็นข้อความ ไม่ใช่ทำแอปปิดตัว */
    inline fun <reified T> decode(text: String): T = try { AppJson.decodeFromString<T>(text) } catch (e: IllegalArgumentException) {
        throw ApiError(500, "format", "แอปรุ่นนี้อ่านข้อมูลจากเซิร์ฟเวอร์ไม่ได้ ลองอัปเดตแอป")
    }

    /** คำตอบแบบไหลทีละส่วน: onText ได้ข้อความสะสมทั้งหมดถึงตอนนี้ */
    suspend fun stream(verb: String, path: String, body: JsonObject, onText: (String) -> Unit): Reply = net {
        http.prepareRequest {
            prepare(verb, path, JsonObject(body + ("stream" to JsonPrimitive(true))))
            // เซิร์ฟเวอร์ส่งสัญญาณทุก 5 วินาที เงียบนานกว่านี้แปลว่าสายหลุด
            timeout { requestTimeoutMillis = 240_000; socketTimeoutMillis = 30_000 }
        }.execute { res ->
            keepCookies(res)
            if (!res.status.isSuccess()) throw failure(res.status.value, res.bodyAsText())
            if (res.headers["Content-Type"]?.contains("event-stream") != true) return@execute decode<Reply>(res.bodyAsText())
            val channel = res.bodyAsChannel()
            val text = StringBuilder()
            var event = ""
            var done: Reply? = null
            while (done == null) {
                val line = channel.readLine() ?: break
                if (line.startsWith("event: ")) event = line.substring(7)
                else if (line.startsWith("data: ")) {
                    val data = line.substring(6)
                    when (event) {
                        "delta" -> { text.append(AppJson.parseToJsonElement(data).jsonObject["text"]?.jsonPrimitive?.contentOrNull.orEmpty()); onText(text.toString()) }
                        "reset" -> { text.clear(); onText("") }
                        "done" -> done = decode<Reply>(data)
                        "error" -> { val o = AppJson.parseToJsonElement(data).jsonObject; throw failure(o["status"]?.jsonPrimitive?.intOrNull ?: 500, o) }
                    }
                }
            }
            done ?: throw ApiError(0, "offline", "สายหลุดระหว่างรอคำตอบ")
        }
    }

    companion object { const val COOKIES = "cookies" }
}
