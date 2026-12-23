package app.buddyai

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

val AppJson = Json { ignoreUnknownKeys = true; coerceInputValues = true; encodeDefaults = true }

@Serializable data class Wallet(val coins: Int = 0, val checkedIn: Boolean = false, val streak: Int = 0)
@Serializable data class Perks(val active: Boolean = false, val daysLeft: Int = 0)
@Serializable data class Special(val available: Boolean = false, val cost: Int = 0, val free: Boolean = false)

@Serializable data class User(
    val id: String = "", val username: String = "", val displayName: String = "", val level: Int = 1,
    val hasPassword: Boolean = false, val hasGoogle: Boolean = false,
    val wallet: Wallet? = null, val perks: Perks? = null, val special: Special? = null,
)

@Serializable data class Badge(val id: String = "", val emoji: String = "", val name: String = "")
@Serializable data class Bond(
    val id: String = "", val points: Int = 0, val emoji: String = "", val name: String = "", val desc: String = "",
    val delta: Int = 0, val changed: String? = null,
)
@Serializable data class Rating(val count: Int = 0, val avg: Double = 0.0)
@Serializable data class Picture(val url: String? = null, val caption: String = "")

@Serializable data class Buddy(
    val id: String = "", val name: String = "", val age: Int? = null, val gender: String = "", val job: String = "",
    val tags: List<String> = emptyList(), val tagline: String = "", val creatorNote: String = "",
    val emoji: String = "✨", val colors: List<String> = emptyList(),
    val avatarUrl: String? = null, val backgroundUrl: String? = null, val gallery: List<Picture> = emptyList(),
    val publicInfo: String = "", val scene: String = "",
    val creator: String = "", val creatorName: String = "", val userMade: Boolean = false, val mine: Boolean = false,
    val visibility: String = "", val status: String = "active", val hasDraft: Boolean = false, val updatedAt: Long = 0,
    val chats: Int = 0, val badge: Badge? = null, val bond: Bond? = null,
    val likes: Int = 0, val liked: Boolean = false, val rating: Rating? = null, val verified3d: Boolean = false,
)
@Serializable data class Buddies(val buddies: List<Buddy> = emptyList())

@Serializable data class Message(val id: Long = 0, val role: String = "", val content: String = "", val createdAt: Long = 0) {
    val mine get() = role == "user"
}
@Serializable data class Chat(
    val id: String = "", val buddyId: String = "", val preview: String = "", val createdAt: Long = 0, val updatedAt: Long = 0,
    val messages: List<Message> = emptyList(), val hasMore: Boolean = false,
)
@Serializable data class Chats(val chats: List<Chat> = emptyList())
@Serializable data class ChatPage(val chat: Chat = Chat(), val buddy: Buddy? = null, val bond: Bond? = null)
@Serializable data class MessagePage(val messages: List<Message> = emptyList(), val hasMore: Boolean = false)

@Serializable data class SpecialUse(val used: Boolean = false, val charged: Int = 0, val free: Boolean = false)
@Serializable data class Reply(
    val chat: Chat = Chat(), val rel: Int = 0, val bond: Bond? = null, val wallet: Wallet? = null, val special: SpecialUse? = null,
)

@Serializable data class Author(val username: String = "", val name: String = "", val emoji: String = "🙂")
@Serializable data class Review(
    val id: String = "", val user: Author = Author(), val rating: Int = 0, val text: String = "",
    val mine: Boolean = false, val canDelete: Boolean = false, val hidden: Boolean = false,
)
@Serializable data class Reviews(
    val reviews: List<Review> = emptyList(), val rating: Rating = Rating(), val likes: Int = 0, val liked: Boolean = false,
    val canReview: Boolean = false, val reason: String? = null, val reviewMax: Int = 300,
)

@Serializable data class Gift(val id: String = "", val emoji: String = "", val name: String = "", val price: Int = 0, val bond: Int = 0)
@Serializable data class Shop(val gifts: List<Gift> = emptyList(), val giftsPerDay: Int = 0, val checkinRewards: List<Int> = emptyList())
@Serializable data class AdStatus(val used: Int = 0, val left: Int = 0, val token: String = "", val reward: Int = 0, val wallet: Wallet? = null)
@Serializable data class AdConfig(val unit: String = "", val test: Boolean = false, val reward: Int = 0, val perDay: Int = 0)
@Serializable data class ServerStatus(val googleLogin: Boolean = false, val demo: Boolean = false, val admob: AdConfig? = null)

@Serializable data class CoinItem(val id: Long = 0, val amount: Int = 0, val reason: String = "", val createdAt: Long = 0)
@Serializable data class CoinTotals(val got: Int = 0, val spent: Int = 0)
@Serializable data class CoinHistory(val items: List<CoinItem> = emptyList(), val more: Boolean = false, val totals: CoinTotals = CoinTotals())

@Serializable data class Invite(
    val code: String = "", val reward: Int = 0, val activeMessages: Int = 0, val windowDays: Int = 0,
    val joined: Int = 0, val earned: Int = 0,
)

@Serializable data class SuggestStatus(val cost: Int = 0, val freeLeft: Int = 0, val freePerDay: Int = 0)
@Serializable data class SuggestOption(val tone: String = "", val text: String = "")
@Serializable data class Suggestions(val options: List<SuggestOption> = emptyList(), val wallet: Wallet? = null, val status: SuggestStatus = SuggestStatus())
@Serializable data class Memory(val story: String = "", val facts: String = "", val player: String = "")

@Serializable data class Persona(
    val id: String = "", val name: String = "", val gender: String = "", val age: Int? = null,
    val appearance: String = "", val personality: String = "", val about: String = "", val active: Boolean = false,
)
@Serializable data class Personas(val personas: List<Persona> = emptyList(), val max: Int = 3)

@Serializable data class Shortcut(val id: String = "", val name: String = "", val text: String = "")
@Serializable data class Shortcuts(val shortcuts: List<Shortcut> = emptyList(), val examples: List<Shortcut> = emptyList())

/** กระเป๋าตังค์ของบัดดี้ (เรื่องแต่ง ไม่ใช่เงินจริง) */
@Serializable data class PeekItem(val dir: String = "", val who: String = "", val amount: Int = 0, val memo: String = "", val `when`: String = "")
@Serializable data class Peek(val id: String = "", val createdAt: Long = 0, val balance: Int = 0, val note: String = "", val items: List<PeekItem> = emptyList())
@Serializable data class PeekStatus(val cost: Int = 0, val freeLeft: Int = 0)
@Serializable data class PeekBox(val history: List<Peek> = emptyList(), val cost: Int = 0, val freeLeft: Int = 0)
@Serializable data class PeekDone(val peek: Peek = Peek(), val status: PeekStatus = PeekStatus(), val wallet: Wallet? = null)

@Serializable data class BondLevel(val id: String = "", val at: Int = 0, val name: String = "", val desc: String = "")
@Serializable data class BondLevels(val bondLevels: List<BondLevel> = emptyList())

@Serializable data class RankBuddy(val id: String = "", val name: String = "", val emoji: String = "", val creator: String = "", val creatorName: String = "", val chats: Int = 0, val likes: Int = 0)
@Serializable data class RankCreator(val username: String = "", val name: String = "", val emoji: String = "🙂", val chats: Int = 0, val buddies: Int = 0)
@Serializable data class Board(val buddies: List<RankBuddy> = emptyList(), val creators: List<RankCreator> = emptyList(), val liked: List<RankBuddy> = emptyList())

@Serializable data class Announcement(
    val id: String = "", val title: String = "", val body: String = "", val style: String = "info",
    val link: String? = null, val linkLabel: String? = null,
)
@Serializable data class Announcements(val announcements: List<Announcement> = emptyList())

@Serializable data class Account(val username: String = "", val displayName: String = "", val emoji: String = "🙂", val avatarUrl: String? = null, val current: Boolean = false)
@Serializable data class Accounts(val accounts: List<Account> = emptyList(), val max: Int = 5)

@Serializable data class ProfileStats(val buddies: Int = 0, val chats: Int = 0, val likes: Int = 0, val reviews: Int = 0, val awards: Int = 0)
@Serializable data class ProfileBond(val id: String = "", val name: String = "", val emoji: String = "", val bond: Bond = Bond())
@Serializable data class Profile(
    val username: String = "", val name: String = "", val emoji: String = "🙂", val avatarUrl: String? = null,
    val status: String = "", val bio: String = "", val stats: ProfileStats = ProfileStats(),
    val buddies: List<Buddy> = emptyList(), val bonds: List<ProfileBond>? = null,
    val coverUrl: String? = null, val color: String = "coral", val banner: String = "plain", val frame: String = "none",
    val pronouns: String = "", val interests: List<String> = emptyList(), val showBonds: Boolean = false, val joinedAt: Long = 0,
)

@Serializable data class ImageRef(val image: String = "", val caption: String = "", val url: String? = null)
@Serializable data class SideCharacter(val name: String = "", val relation: String = "", val detail: String = "", val age: Int? = null)

/** ฟอร์มปั้นบัดดี้ ชื่อช่องตรงกับที่เซิร์ฟเวอร์ใช้ ช่องที่ส่งไปจะเขียนทับของเดิมทั้งหมด จึงต้องมีครบทุกช่อง */
@Serializable data class BuddyForm(
    val id: String = "", val name: String = "", val emoji: String = "", val gender: String = "หญิง", val age: Int? = null, val job: String = "",
    val tags: List<String> = emptyList(), val tagline: String = "", val creatorNote: String = "",
    val speechSelf: String = "", val speechYou: String = "", val speechStyle: String = "", val statusLine: String = "",
    val publicInfo: String = "", val personality: String = "", val scene: String = "", val firstMessage: String = "", val systemPrompt: String = "",
    val sideCharacters: List<SideCharacter> = emptyList(),
    val avatar: String? = null, val background: String? = null, val backgroundUrl: String? = null,
    val gallery: List<ImageRef> = emptyList(), val visibility: String = "private",
    val status: String = "", val hasDraft: Boolean = false, val isDraft: Boolean = false, val reviewNote: String = "",
)
