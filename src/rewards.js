// รางวัลเหรียญแบบใหม่: รางวัลครีเอเตอร์ (มีคนคุยครบ) เชิญเพื่อน และบัตรของขวัญ (โค้ดที่แอดมินตั้ง)
// ค่าทั้งหมดปรับได้จากแผงแอดมิน (src/settings.js)
import { now } from './db.js';
import { addCoins, thaiDay } from './economy.js';
import { getSettings } from './settings.js';

const httpError = (status, message) => Object.assign(new Error(message), { status });
const DAY = 86400000;
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // ไม่มี 0 O 1 I ที่อ่านสับสน
export const REDEEM_FAILS_PER_DAY = 10;

export const normCode = (v) => String(v || '').trim().toUpperCase().replace(/\s+/g, '');

/* ---------- รางวัลครีเอเตอร์ (แคมเปญ) ---------- */

// "คน" = คนที่เปิดแชทใหม่คุยกับบัดดี้ (นับเมื่อส่งข้อความแรก คนละครั้งต่อบัดดี้ ไม่นับผู้ปั้นเอง
// และบัญชีในเครื่องเดียวกับผู้ปั้น) ผู้ปั้นได้ 3 ส่วน (ค่าทั้งหมดปรับได้ใน src/settings.js / แผงแอดมิน):
//   1. รางวัลต้อนรับ: มีคนคุยครบ 50 คน ได้ 50 เหรียญ (ครั้งเดียว)
//   2. อัตราปกติ: 3 คน = 1 เหรียญ (300 คน = 100 เหรียญ)
//   3. โปรช่วงแรก: คนที่เข้ามาในช่วงโปร นับคนละ 1 เหรียญ (แทนอัตราปกติ ไม่ได้ซ้อนกัน)
// จ่ายเฉพาะบัดดี้ที่เผยแพร่อยู่และแอดมินตรวจผ่านแล้ว (คนที่คุยก่อนผ่านการตรวจยังนับ พออนุมัติจ่ายที่ค้างทันที)
// ตัวนับเก็บใน creator_earnings แถวเดียวต่อบัดดี้ จะได้ไม่ต้องนับ buddy_chatters ทั้งหมดทุกข้อความ

let campaignStart = 0;
const hasEarnings = new Set(); // บัดดี้ที่รู้แล้วว่ามีแถว creator_earnings (ลดการอ่านฐานข้อมูล)

// วันเริ่มแคมเปญ: บันทึกครั้งแรกที่โค้ดนี้ทำงาน (ใช้เป็นวันเริ่มโปร ถ้าแอดมินไม่ได้ตั้งวันเอง)
async function getCampaignStart(db) {
  if (campaignStart) return campaignStart;
  await db.prepare("INSERT OR IGNORE INTO settings (key, value) VALUES ('creator_campaign_start', ?)").bind(String(now())).run();
  const row = await db.prepare("SELECT value FROM settings WHERE key = 'creator_campaign_start'").first();
  campaignStart = Number(row?.value) || now();
  return campaignStart;
}

export async function creatorPromoWindow(db, s) {
  const start = s.creatorPromoStart || (await getCampaignStart(db));
  return { start, end: start + s.creatorPromoDays * DAY, coins: s.creatorPromoCoins };
}

const inPromo = (w, t) => w.coins > 0 && t >= w.start && t < w.end;

// สร้างแถวตัวนับของบัดดี้ครั้งแรก: นับคนที่เคยคุยอยู่แล้ว และนับเหรียญที่จ่ายจากขั้นรางวัลแบบเดิมเป็น "จ่ายแล้ว"
// (มีแถวอยู่แล้ว เงื่อนไข NOT EXISTS ทำให้ไม่นับซ้ำ)
function initEarningsStmt(db, buddyId, creatorId, w) {
  return db
    .prepare(`INSERT OR IGNORE INTO creator_earnings (buddy_id, creator_id, people, promo_people, paid_coins, bonus_level, updated_at)
              SELECT ?, ?, COUNT(*), COUNT(CASE WHEN created_at >= ? AND created_at < ? THEN 1 END),
                (SELECT COALESCE(SUM(coins), 0) FROM creator_rewards WHERE buddy_id = ?),
                (SELECT COALESCE(MAX(milestone), 0) FROM creator_rewards WHERE buddy_id = ?), ?
              FROM buddy_chatters WHERE buddy_id = ? AND NOT EXISTS (SELECT 1 FROM creator_earnings WHERE buddy_id = ?)`)
    .bind(buddyId, creatorId, w.coins > 0 ? w.start : 0, w.coins > 0 ? w.end : 0, buddyId, buddyId, now(), buddyId, buddyId);
}

async function knowsEarnings(db, buddyId) {
  if (hasEarnings.has(buddyId)) return true;
  const row = await db.prepare('SELECT 1 FROM creator_earnings WHERE buddy_id = ?').bind(buddyId).first();
  if (row) hasEarnings.add(buddyId);
  return !!row;
}

async function ensureEarnings(db, buddy, w) {
  if (await knowsEarnings(db, buddy.id)) return;
  await initEarningsStmt(db, buddy.id, buddy.creatorId, w).run();
  hasEarnings.add(buddy.id);
}

export async function recordChatter(db, buddy, userId, deviceIds) {
  if (!buddy?.userMade || !buddy.creatorId || buddy.creatorId === userId) return null;
  if (deviceIds?.has(buddy.creatorId)) return null;
  const insert = db
    .prepare('INSERT OR IGNORE INTO buddy_chatters (buddy_id, user_id, created_at) VALUES (?, ?, ?)')
    .bind(buddy.id, userId, now());
  let r;
  if (await knowsEarnings(db, buddy.id)) {
    r = await insert.run();
  } else {
    // สร้างตัวนับพร้อมกับบันทึกคนนี้ในธุรกรรมเดียว: ตัวนับนับเฉพาะคนก่อนหน้า แล้วค่อยบวกคนนี้ด้านล่าง
    const w = await creatorPromoWindow(db, await getSettings(db));
    r = (await db.batch([initEarningsStmt(db, buddy.id, buddy.creatorId, w), insert]))[1];
    hasEarnings.add(buddy.id);
  }
  if (!r.meta?.changes) return null;
  const s = await getSettings(db);
  const t = now();
  const promo = inPromo(await creatorPromoWindow(db, s), t) ? 1 : 0;
  await db
    .prepare('UPDATE creator_earnings SET people = people + 1, promo_people = promo_people + ?, updated_at = ? WHERE buddy_id = ?')
    .bind(promo, t, buddy.id)
    .run();
  return payCreatorRewards(db, buddy);
}

// เหรียญทั้งหมดที่บัดดี้ตัวนี้ควรได้ตามตัวนับตอนนี้
export function creatorEntitlement(s, e) {
  const people = e?.people || 0;
  const promoPeople = Math.min(e?.promo_people || 0, people);
  const bonusTiers = s.creatorBonuses.filter((m) => people >= m.people);
  const bonus = bonusTiers.reduce((sum, m) => sum + m.coins, 0);
  const rate = s.creatorRatePeople > 0 ? Math.floor(((people - promoPeople) * s.creatorRateCoins) / s.creatorRatePeople) : 0;
  const promo = promoPeople * s.creatorPromoCoins;
  return { people, promoPeople, bonus, rate, promo, total: bonus + rate + promo, bonusLevel: bonusTiers.at(-1)?.people || 0 };
}

// จ่ายส่วนที่ยังค้าง (force = จ่ายแม้ยังไม่ถึงยอดขั้นต่ำ เช่น ตอนแอดมินอนุมัติ)
export async function payCreatorRewards(db, buddy, { force = false } = {}) {
  if (!buddy?.userMade || buddy.visibility !== 'public' || buddy.status !== 'active' || !buddy.reviewed) return null;
  const s = await getSettings(db);
  await ensureEarnings(db, buddy, await creatorPromoWindow(db, s));
  const e = await db.prepare('SELECT * FROM creator_earnings WHERE buddy_id = ?').bind(buddy.id).first();
  if (!e) return null;
  const ent = creatorEntitlement(s, e);
  const owed = ent.total - e.paid_coins;
  const welcome = ent.bonusLevel > e.bonus_level;
  if (owed < 1 || (!force && !welcome && owed < s.creatorPayoutMin)) return null;
  // จ่ายแบบกันชนกัน: ถ้ามีคำขออื่นจ่ายไปก่อน (paid_coins เปลี่ยน) ไม่จ่ายซ้ำ
  const r = await db
    .prepare('UPDATE creator_earnings SET paid_coins = paid_coins + ?, bonus_level = MAX(bonus_level, ?), updated_at = ? WHERE buddy_id = ? AND paid_coins = ?')
    .bind(owed, ent.bonusLevel, now(), buddy.id, e.paid_coins)
    .run();
  if (!r.meta?.changes) return null;
  const why = welcome ? `รางวัลต้อนรับครีเอเตอร์: ${buddy.name} มีคนคุยครบ ${ent.bonusLevel.toLocaleString()} คน` : `รางวัลครีเอเตอร์: ${buddy.name} มีคนคุย ${ent.people.toLocaleString()} คน`;
  await addCoins(db, buddy.creatorId, owed, why.slice(0, 120));
  return [{ people: ent.people, coins: owed, welcome }];
}

// ตัวนับของบัดดี้ของผู้ปั้น (แสดงในการ์ด Buddy Lab) สร้างแถวให้บัดดี้ที่ยังไม่มี
export async function creatorStats(db, ids, creatorId) {
  const made = ids.filter((id) => id.startsWith('b_'));
  if (!made.length) return {};
  const s = await getSettings(db);
  const w = await creatorPromoWindow(db, s);
  const marks = made.map(() => '?').join(',');
  let { results } = await db.prepare(`SELECT * FROM creator_earnings WHERE buddy_id IN (${marks})`).bind(...made).all();
  const missing = made.filter((id) => !results.some((r) => r.buddy_id === id));
  if (missing.length) {
    await db.batch(missing.map((id) => initEarningsStmt(db, id, creatorId, w)));
    ({ results } = await db.prepare(`SELECT * FROM creator_earnings WHERE buddy_id IN (${marks})`).bind(...made).all());
  }
  return Object.fromEntries(results.map((r) => { hasEarnings.add(r.buddy_id); return [r.buddy_id, r]; }));
}

// สิ่งที่ผู้ปั้นเห็นในการ์ด: คนคุย ได้แล้ว ค้างจ่าย รางวัลต้อนรับขั้นถัดไป และโปรที่กำลังเปิด
export function creatorRewardView(s, w, e) {
  const ent = creatorEntitlement(s, e);
  const next = s.creatorBonuses.find((m) => m.people > ent.people);
  const t = now();
  return {
    people: ent.people,
    earned: e?.paid_coins || 0,
    pending: Math.max(0, ent.total - (e?.paid_coins || 0)),
    payoutMin: s.creatorPayoutMin,
    nextBonus: next ? { people: next.people, coins: next.coins, left: next.people - ent.people } : null,
    rate: s.creatorRatePeople > 0 && s.creatorRateCoins > 0 ? { people: s.creatorRatePeople, coins: s.creatorRateCoins } : null,
    promo: inPromo(w, t) ? { coins: w.coins, until: w.end } : null,
  };
}

/* ---------- เชิญเพื่อน ---------- */

function randomCode(len = 6) {
  const bytes = crypto.getRandomValues(new Uint8Array(len));
  return [...bytes].map((b) => CODE_CHARS[b % CODE_CHARS.length]).join('');
}

export async function inviteCodeOf(db, userId) {
  const row = await db.prepare('SELECT code FROM invite_codes WHERE user_id = ?').bind(userId).first();
  if (row) return row.code;
  for (let i = 0; i < 5; i++) {
    const code = randomCode();
    const taken = await db.prepare('SELECT 1 FROM gift_codes WHERE code = ?').bind(code).first();
    if (taken) continue;
    const r = await db.prepare('INSERT OR IGNORE INTO invite_codes (user_id, code) VALUES (?, ?)').bind(userId, code).run();
    if (r.meta?.changes) return code;
    const again = await db.prepare('SELECT code FROM invite_codes WHERE user_id = ?').bind(userId).first();
    if (again) return again.code;
  }
  throw httpError(500, 'สร้างรหัสเชิญไม่สำเร็จ ลองใหม่อีกครั้ง');
}

export async function inviteInfo(db, user) {
  const s = await getSettings(db);
  const [code, me, used, stats] = await Promise.all([
    inviteCodeOf(db, user.id),
    db.prepare('SELECT created_at FROM users WHERE id = ?').bind(user.id).first(),
    db.prepare('SELECT inviter_id FROM invite_uses WHERE invitee_id = ?').bind(user.id).first(),
    db.prepare(`SELECT COUNT(*) AS joined, SUM(inviter_paid) AS paid, SUM(CASE WHEN inviter_paid = 1 THEN reward ELSE 0 END) AS coins
                FROM invite_uses WHERE inviter_id = ?`).bind(user.id).first(),
  ]);
  const canRedeem = !used && me && now() - me.created_at <= s.inviteWindowDays * DAY;
  return {
    code,
    reward: s.inviteReward,
    activeMessages: s.inviteActiveMessages,
    windowDays: s.inviteWindowDays,
    dailyMax: s.inviteDailyMax,
    joined: stats?.joined || 0,
    rewarded: stats?.paid || 0,
    earned: stats?.coins || 0,
    canRedeem: !!canRedeem,
    usedInvite: !!used,
  };
}

// ผู้ใช้ใหม่ใส่รหัสเชิญ: ได้เหรียญทันที คนเชิญได้เมื่อเพื่อนคุยครบตามที่ตั้งไว้ (กันสมัครบัญชีปลอมมาปั๊ม)
// คืน null เมื่อไม่ใช่รหัสเชิญ
export async function redeemInvite(db, user, code, deviceIds) {
  const owner = await db.prepare('SELECT user_id FROM invite_codes WHERE code = ?').bind(code).first();
  if (!owner) return null;
  const s = await getSettings(db);
  if (s.inviteReward <= 0) throw httpError(400, 'ตอนนี้ปิดระบบเชิญเพื่อนอยู่');
  if (owner.user_id === user.id) throw httpError(400, 'ใช้รหัสเชิญของตัวเองไม่ได้ ส่งให้เพื่อนใช้นะ');
  if (deviceIds?.has(owner.user_id)) throw httpError(400, 'ใช้รหัสเชิญจากบัญชีที่อยู่ในเครื่องเดียวกันไม่ได้');
  const me = await db.prepare('SELECT created_at FROM users WHERE id = ?').bind(user.id).first();
  if (!me || now() - me.created_at > s.inviteWindowDays * DAY) {
    throw httpError(400, `รหัสเชิญใช้ได้เฉพาะบัญชีที่สมัครไม่เกิน ${s.inviteWindowDays} วัน`);
  }
  const used = await db.prepare('SELECT 1 FROM invite_uses WHERE invitee_id = ?').bind(user.id).first();
  if (used) throw httpError(409, 'บัญชีนี้ใส่รหัสเชิญไปแล้ว ใส่ได้ครั้งเดียว');
  const day = thaiDay();
  if (s.inviteDailyMax > 0) {
    const today = await db.prepare('SELECT COUNT(*) AS n FROM invite_uses WHERE inviter_id = ? AND day = ?').bind(owner.user_id, day).first();
    if ((today?.n || 0) >= s.inviteDailyMax) throw httpError(429, 'รหัสเชิญนี้มีคนใช้ครบจำนวนของวันนี้แล้ว ลองใหม่พรุ่งนี้นะ');
  }
  const r = await db
    .prepare('INSERT OR IGNORE INTO invite_uses (invitee_id, inviter_id, reward, inviter_paid, day, created_at) VALUES (?, ?, ?, 0, ?, ?)')
    .bind(user.id, owner.user_id, s.inviteReward, day, now())
    .run();
  if (!r.meta?.changes) throw httpError(409, 'บัญชีนี้ใส่รหัสเชิญไปแล้ว ใส่ได้ครั้งเดียว');
  const inviter = await db.prepare('SELECT username FROM users WHERE id = ?').bind(owner.user_id).first();
  await addCoins(db, user.id, s.inviteReward, `ใส่รหัสเชิญจาก @${inviter?.username || 'เพื่อน'}`);
  if (s.inviteActiveMessages <= 0) await payInviter(db, user.id);
  return { kind: 'invite', coins: s.inviteReward, from: inviter?.username || '', inviterNeeds: s.inviteActiveMessages };
}

async function payInviter(db, inviteeId) {
  const row = await db.prepare('SELECT inviter_id, reward FROM invite_uses WHERE invitee_id = ? AND inviter_paid = 0').bind(inviteeId).first();
  if (!row) return;
  const r = await db
    .prepare('UPDATE invite_uses SET inviter_paid = 1, paid_at = ? WHERE invitee_id = ? AND inviter_paid = 0')
    .bind(now(), inviteeId)
    .run();
  if (!r.meta?.changes) return;
  const who = await db.prepare('SELECT username FROM users WHERE id = ?').bind(inviteeId).first();
  await addCoins(db, row.inviter_id, row.reward, `เชิญเพื่อน @${who?.username || ''} สำเร็จ`);
}

// เรียกหลังผู้ใช้ส่งข้อความ: ถ้าเป็นคนที่ถูกเชิญและคุยครบแล้ว จ่ายเหรียญให้คนเชิญ
export async function checkInviteActivity(db, userId) {
  const row = await db.prepare('SELECT 1 FROM invite_uses WHERE invitee_id = ? AND inviter_paid = 0').bind(userId).first();
  if (!row) return;
  const { inviteActiveMessages } = await getSettings(db);
  const n = await db
    .prepare("SELECT COUNT(*) AS n FROM messages m JOIN chats c ON c.id = m.chat_id WHERE c.user_id = ? AND m.role = 'user'")
    .bind(userId)
    .first();
  if ((n?.n || 0) >= inviteActiveMessages) await payInviter(db, userId);
}

/* ---------- บัตรของขวัญ ---------- */

const GIFT_CODE_RE = /^[A-Z0-9_-]{4,32}$/;

function giftView(r) {
  return {
    code: r.code, coins: r.coins, maxUses: r.max_uses, used: r.used, expiresAt: r.expires_at || null,
    active: !!r.active, note: r.note || '', createdAt: r.created_at,
  };
}

export async function listGiftCodes(db) {
  const { results } = await db.prepare('SELECT * FROM gift_codes ORDER BY created_at DESC LIMIT 200').all();
  return results.map(giftView);
}

export async function createGiftCode(db, admin, body) {
  const code = normCode(body?.code) || randomCode(8);
  if (!GIFT_CODE_RE.test(code)) throw httpError(400, 'โค้ดต้องเป็นภาษาอังกฤษ ตัวเลข - หรือ _ ยาว 4–32 ตัว');
  const coins = Number(body?.coins);
  if (!Number.isInteger(coins) || coins < 1 || coins > 100000) throw httpError(400, 'จำนวนเหรียญต้องเป็นจำนวนเต็ม 1–100,000');
  const maxUses = Number(body?.maxUses ?? 0);
  if (!Number.isInteger(maxUses) || maxUses < 0 || maxUses > 1000000) throw httpError(400, 'จำนวนคนที่ใช้ได้ต้องเป็นจำนวนเต็ม (0 = ไม่จำกัด)');
  let expiresAt = null;
  if (body?.expiresAt) {
    expiresAt = Number(body.expiresAt);
    if (!Number.isFinite(expiresAt) || expiresAt <= now()) throw httpError(400, 'วันหมดอายุต้องเป็นวันในอนาคต');
  }
  const note = String(body?.note || '').replace(/[<>]/g, '').trim().slice(0, 100);
  const clash = await db.prepare('SELECT 1 FROM invite_codes WHERE code = ?').bind(code).first();
  if (clash) throw httpError(409, 'โค้ดนี้ซ้ำกับรหัสเชิญของผู้ใช้ ลองตั้งชื่ออื่น');
  const r = await db
    .prepare('INSERT OR IGNORE INTO gift_codes (code, coins, max_uses, used, expires_at, active, note, created_by, created_at) VALUES (?, ?, ?, 0, ?, 1, ?, ?, ?)')
    .bind(code, coins, maxUses, expiresAt, note, admin.id, now())
    .run();
  if (!r.meta?.changes) throw httpError(409, 'มีโค้ดนี้อยู่แล้ว');
  return giftView(await db.prepare('SELECT * FROM gift_codes WHERE code = ?').bind(code).first());
}

export async function setGiftCodeActive(db, code, active) {
  const r = await db.prepare('UPDATE gift_codes SET active = ? WHERE code = ?').bind(active ? 1 : 0, normCode(code)).run();
  if (!r.meta?.changes) throw httpError(404, 'ไม่พบโค้ดนี้');
}

export async function deleteGiftCode(db, code) {
  const c = normCode(code);
  await db.batch([
    db.prepare('DELETE FROM gift_codes WHERE code = ?').bind(c),
    db.prepare('DELETE FROM gift_code_uses WHERE code = ?').bind(c),
  ]);
}

// คืน null เมื่อไม่ใช่บัตรของขวัญ
export async function redeemGift(db, user, code) {
  const g = await db.prepare('SELECT * FROM gift_codes WHERE code = ?').bind(code).first();
  if (!g) return null;
  if (!g.active) throw httpError(400, 'โค้ดนี้ปิดใช้งานแล้ว');
  if (g.expires_at && g.expires_at <= now()) throw httpError(400, 'โค้ดนี้หมดอายุแล้ว');
  if (g.max_uses > 0 && g.used >= g.max_uses) throw httpError(400, 'โค้ดนี้มีคนใช้ครบแล้ว');
  const mine = await db
    .prepare('INSERT OR IGNORE INTO gift_code_uses (code, user_id, coins, created_at) VALUES (?, ?, ?, ?)')
    .bind(code, user.id, g.coins, now())
    .run();
  if (!mine.meta?.changes) throw httpError(409, 'คุณใช้โค้ดนี้ไปแล้ว');
  // นับสิทธิ์รวมแบบกันชนกัน: ถ้าเต็มพอดี ยกเลิกสิทธิ์ของคนนี้
  const slot = await db
    .prepare('UPDATE gift_codes SET used = used + 1 WHERE code = ? AND active = 1 AND (max_uses = 0 OR used < max_uses)')
    .bind(code)
    .run();
  if (!slot.meta?.changes) {
    await db.prepare('DELETE FROM gift_code_uses WHERE code = ? AND user_id = ?').bind(code, user.id).run();
    throw httpError(400, 'โค้ดนี้มีคนใช้ครบแล้ว');
  }
  await addCoins(db, user.id, g.coins, `บัตรของขวัญ ${code}`);
  return { kind: 'gift', coins: g.coins };
}

/* ---------- ช่องใส่โค้ดเดียว: ลองบัตรของขวัญก่อน แล้วค่อยรหัสเชิญ ---------- */

export async function redeemCode(db, user, rawCode, deviceIds) {
  const code = normCode(rawCode);
  const day = thaiDay();
  const fails = await db.prepare('SELECT n FROM redeem_fails WHERE user_id = ? AND day = ?').bind(user.id, day).first();
  if ((fails?.n || 0) >= REDEEM_FAILS_PER_DAY) throw httpError(429, 'ใส่โค้ดผิดหลายครั้งแล้ว ลองใหม่พรุ่งนี้นะ');
  if (code.length < 4 || code.length > 32) throw httpError(400, 'กรุณาใส่โค้ด');
  const out = (await redeemGift(db, user, code)) || (await redeemInvite(db, user, code, deviceIds));
  if (out) return out;
  await db
    .prepare('INSERT INTO redeem_fails (user_id, day, n) VALUES (?, ?, 1) ON CONFLICT(user_id, day) DO UPDATE SET n = n + 1')
    .bind(user.id, day)
    .run();
  throw httpError(404, 'ไม่พบโค้ดนี้ ตรวจตัวสะกดอีกครั้งนะ');
}
