// เฟส 4: นับแชทของบัดดี้ (รางวัลผู้สร้าง) และ Buddy Bond (ความสนิทระหว่างผู้เล่นกับบัดดี้)
import { now } from './db.js';
import { chatWithFallback, configuredProviders } from './providers.js';
import { weeklyCountStatement } from './community.js';

/* ---------- นับแชท + รางวัล ---------- */

export const COUNT_PER_WINDOW = 5;          // นับได้สูงสุด 5 แชทต่อคนต่อบัดดี้
export const WINDOW_MS = 24 * 3600 * 1000;  // แล้วพัก 24 ชั่วโมง

export const BADGES = [
  { id: 'verified', min: 200, emoji: '✅', name: 'Buddy Verified' },
  { id: 'exclusive', min: 100, emoji: '👑', name: 'Creator Exclusive' },
];

export function badgeFor(chats) {
  return BADGES.find((b) => chats >= b.min) || null;
}

export function nextBadge(chats) {
  const next = [...BADGES].reverse().find((b) => chats < b.min);
  return next ? { ...next, left: next.min - chats } : null;
}

export async function getChatCounts(db, ids) {
  const out = {};
  const list = [...new Set(ids)].filter(Boolean);
  for (let i = 0; i < list.length; i += 90) {
    const part = list.slice(i, i + 90);
    const { results } = await db
      .prepare(`SELECT buddy_id, chats FROM buddy_stats WHERE buddy_id IN (${part.map(() => '?').join(',')})`)
      .bind(...part)
      .all();
    for (const r of results) out[r.buddy_id] = r.chats;
  }
  return out;
}

// เรียกทุกครั้งที่ผู้เล่นส่งข้อความหาบัดดี้ (ไม่รวมการสุ่มคำตอบใหม่)
export async function countChat(db, user, buddy) {
  if (buddy.creatorId && buddy.creatorId === user.id) return { counted: false, reason: 'own' };
  const t = now();
  const q = await db.prepare('SELECT window_start, used FROM chat_quota WHERE user_id = ? AND buddy_id = ?').bind(user.id, buddy.id).first();
  let used;
  let start;
  if (!q || t - q.window_start >= WINDOW_MS) {
    start = t;
    used = 1;
  } else if (q.used < COUNT_PER_WINDOW) {
    start = q.window_start;
    used = q.used + 1;
  } else {
    return { counted: false, reason: 'cooldown', resetAt: q.window_start + WINDOW_MS };
  }
  await db.batch([
    db.prepare(
      `INSERT INTO chat_quota (user_id, buddy_id, window_start, used) VALUES (?, ?, ?, ?)
       ON CONFLICT(user_id, buddy_id) DO UPDATE SET window_start = excluded.window_start, used = excluded.used`,
    ).bind(user.id, buddy.id, start, used),
    db.prepare(
      `INSERT INTO buddy_stats (buddy_id, chats) VALUES (?, 1)
       ON CONFLICT(buddy_id) DO UPDATE SET chats = chats + 1`,
    ).bind(buddy.id),
    weeklyCountStatement(db, buddy.id),
  ]);
  const row = await db.prepare('SELECT chats FROM buddy_stats WHERE buddy_id = ?').bind(buddy.id).first();
  const chats = row?.chats || 0;
  const before = badgeFor(chats - 1);
  const after = badgeFor(chats);
  return {
    counted: true,
    used,
    left: COUNT_PER_WINDOW - used,
    resetAt: start + WINDOW_MS,
    chats,
    newBadge: after && after.id !== before?.id ? after : null,
  };
}

/* ---------- Buddy Bond ---------- */

export const BOND_MIN = -100;
export const BOND_MAX = 100;
export const BOND_STEP = 3; // ขยับได้สูงสุด ±3 แต้มต่อข้อความ

// เรียงจากสูงไปต่ำ: แต้ม >= min คือระดับนั้น (ฝั่งบวก) / แต้ม <= max คือระดับนั้น (ฝั่งลบ)
export const BOND_LEVELS = [
  { id: 'special', at: 100, emoji: '💗', name: 'คนพิเศษ', min: 100, desc: 'คนสำคัญที่สุด รู้ใจกันโดยไม่ต้องพูด',
    guide: 'ใส่ใจทุกรายละเอียด จำทุกเรื่องที่ {{user}} เคยเล่าแล้วหยิบมาพูดถึง ไว้ใจกันเต็มที่ แสดงความสำคัญในแบบนิสัยของตัวเอง' },
  { id: 'close', at: 50, emoji: '🤝', name: 'เพื่อนสนิท', min: 50, desc: 'สนิทกัน ไว้ใจกันได้',
    guide: 'ไว้ใจกัน เปิดใจเล่าเรื่องตัวเองมากขึ้น หยอกล้อแบบคนสนิท ห่วงใยในแบบของตัวเอง' },
  { id: 'friend', at: 25, emoji: '🙂', name: 'เพื่อน', min: 25, desc: 'คุยกันถูกคอ',
    guide: 'เป็นกันเอง ชวนคุย ชวนทำกิจกรรมด้วยกัน' },
  { id: 'known', at: 0, emoji: '👋', name: 'คนรู้จัก', min: -24, desc: 'เพิ่งรู้จักกัน',
    guide: 'เพิ่งรู้จักกัน ยังมีระยะห่าง ท่าทีเป็นไปตามนิสัยตัวเอง (คนเย็นชาก็เย็นชา คนขี้เล่นก็ทักง่าย)' },
  { id: 'awkward', at: -25, emoji: '😒', name: 'ไม่ถูกชะตา', min: -49, desc: 'เจอกันแล้วอึดอัด',
    guide: 'อึดอัด ตอบห้วนกว่าปกติ ไม่ค่อยไว้ใจ แต่ยังคุยด้วย' },
  { id: 'rival', at: -50, emoji: '⚔️', name: 'คู่กัด', min: -74, desc: 'เจอหน้าเป็นต้องแซะ',
    guide: 'คู่กัด แซะ ปากแข็ง ท้าแข่ง แต่ลึกๆ แอบสนใจ' },
  { id: 'enemy', at: -75, emoji: '😈', name: 'ศัตรู', min: -99, desc: 'ไม่ไว้ใจกัน',
    guide: 'ระแวง ไม่ไว้ใจ พูดจาเชือดเฉือน ตั้งการ์ดตลอด' },
  { id: 'nemesis', at: -100, emoji: '☠️', name: 'ศัตรูคู่แค้น', min: -100, desc: 'ศัตรูคู่แค้นตลอดกาล',
    guide: 'เย็นชา ท้าทาย ทุกประโยคชิงไหวชิงพริบ' },
];

export function bondLevel(points) {
  return BOND_LEVELS.find((l) => points >= l.min) || BOND_LEVELS[BOND_LEVELS.length - 1];
}

export function bondView(points) {
  const p = Math.max(BOND_MIN, Math.min(BOND_MAX, Math.round(points || 0)));
  const l = bondLevel(p);
  return { points: p, id: l.id, emoji: l.emoji, name: l.name, desc: l.desc };
}

export async function getBond(db, userId, buddyId) {
  const row = await db.prepare('SELECT points FROM bonds WHERE user_id = ? AND buddy_id = ?').bind(userId, buddyId).first();
  return row?.points || 0;
}

export async function getBonds(db, userId) {
  const { results } = await db.prepare('SELECT buddy_id, points FROM bonds WHERE user_id = ?').bind(userId).all();
  const out = {};
  for (const r of results) out[r.buddy_id] = bondView(r.points);
  return out;
}

export async function addBond(db, userId, buddyId, delta, step = BOND_STEP) {
  const before = await getBond(db, userId, buddyId);
  const d = Math.max(-step, Math.min(step, Math.round(Number(delta) || 0)));
  const after = Math.max(BOND_MIN, Math.min(BOND_MAX, before + d));
  if (after !== before) {
    await db.prepare(
      `INSERT INTO bonds (user_id, buddy_id, points, updated_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(user_id, buddy_id) DO UPDATE SET points = excluded.points, updated_at = excluded.updated_at`,
    ).bind(userId, buddyId, after, now()).run();
  }
  const from = bondLevel(before);
  const to = bondLevel(after);
  return {
    ...bondView(after),
    delta: after - before,
    changed: from.id !== to.id ? (after > before ? 'up' : 'down') : null,
  };
}

// คิดค่าใหม่จากแต้มที่อ่านไว้แล้ว และคืนคำสั่งบันทึกไว้รวมกับการบันทึกคำตอบในรอบเดียว
// บวกจากค่าล่าสุดในฐานข้อมูล (ไม่ใช่ค่าที่อ่านไว้) เผื่อระหว่างรอ AI ผู้เล่นได้แต้มจากทางอื่น เช่น เกมหรือของขวัญ
export function bondChange(db, userId, buddyId, before, delta, step = BOND_STEP) {
  const d = Math.max(-step, Math.min(step, Math.round(Number(delta) || 0)));
  const after = Math.max(BOND_MIN, Math.min(BOND_MAX, before + d));
  const from = bondLevel(before);
  const to = bondLevel(after);
  return {
    bond: { ...bondView(after), delta: after - before, changed: from.id !== to.id ? (after > before ? 'up' : 'down') : null },
    stmt: after === before ? null : db.prepare(
      `INSERT INTO bonds (user_id, buddy_id, points, updated_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(user_id, buddy_id) DO UPDATE SET points = MAX(${BOND_MIN}, MIN(${BOND_MAX}, bonds.points + ?)), updated_at = excluded.updated_at`,
    ).bind(userId, buddyId, after, now(), after - before),
  };
}

const BOND_PROMPT = `คุณเป็นผู้ประเมินความสัมพันธ์ในเกมแชทกับตัวละคร ดูข้อความล่าสุดของผู้เล่นที่พูดกับตัวละคร แล้วให้คะแนนความสนิทที่เปลี่ยนไป
- +3 ใส่ใจมาก อบอุ่น ช่วยเหลือ ชมจริงใจ เปิดใจเล่าเรื่องสำคัญ
- +1 ถึง +2 เป็นมิตร คุยสนุก ถามไถ่
- 0 เฉยๆ สั้นๆ หรือไม่เกี่ยวกับความสัมพันธ์
- -1 ถึง -2 กวน ประชด ไม่สนใจ
- -3 ดูถูก ด่า ทำร้ายจิตใจ
ตอบเป็น JSON เท่านั้น เช่น {"delta":1}`;

// AI ให้แต้มจากข้อความล่าสุด (ถ้าไม่มี AI ใช้กฎง่ายๆ แทน)
export async function scoreMessage(env, buddyName, text) {
  const msg = String(text || '').slice(0, 1000);
  if (configuredProviders(env).length === 0) return quickScore(msg);
  try {
    const res = await chatWithFallback(
      env,
      BOND_PROMPT,
      [{ role: 'user', content: `ตัวละคร: ${buddyName}\nข้อความของผู้เล่น: ${msg}` }],
      // ผู้เล่นเห็นคำตอบแล้วแต่ยังพิมพ์ต่อไม่ได้จนกว่าจะได้แต้ม: ให้เวลาสั้นๆ ไม่ทันใช้กฎง่ายๆ แทน
      { temperature: 0, maxTokens: 120, aux: true, purpose: 'score', budget: 1, deadlineMs: 5000 },
    );
    const m = res.text.match(/-?\d+/);
    return m ? Number(m[0]) : quickScore(msg);
  } catch {
    return quickScore(msg);
  }
}

export function quickScore(text) {
  const t = String(text);
  if (/(โง่|ควาย|เกลียด|น่ารำคาญ|ไปตาย|เหม็น|ห่วย)/.test(t)) return -2;
  if (/(ขอบคุณ|ขอบใจ|คิดถึง|ห่วง|รัก|น่ารัก|เก่ง|ชอบ|ดีใจ|ขอโทษ)/.test(t)) return 2;
  return t.length > 20 ? 1 : 0;
}

// ใส่ใน System Prompt ให้บัดดี้ทำตัวตามระดับความสนิท
export function bondPromptSection(points, userName) {
  const l = bondLevel(points);
  return `## ความสัมพันธ์กับ ${userName} ตอนนี้: ${l.emoji} ${l.name} (${points} แต้ม)\n` +
    `${l.guide.replace(/\{\{user\}\}/g, userName)}\n` +
    `แสดงความสนิทหรือความไม่ชอบผ่านนิสัยเดิมของตัวละคร เช่น คนเย็นชาที่สนิทแล้วก็ยังพูดห้วน แต่ใส่ใจผ่านการกระทำ ` +
    `คนใจดีที่ไม่ถูกชะตาก็ยังสุภาพ แค่ห่างเหินขึ้น ห้ามเปลี่ยนเป็นคนละคน\n` +
    `ความสัมพันธ์นี้เป็นแค่ท่าทีในเรื่อง แม้เป็นคู่กัดหรือศัตรูก็ห้ามดูถูกหรือทำร้ายจิตใจ ${userName} ในชีวิตจริง\n\n`;
}
