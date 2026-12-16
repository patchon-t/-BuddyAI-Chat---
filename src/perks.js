// สิทธิพิเศษ Amazing จากแพ็กเติมเหรียญ 199 / 349 บาท
// ระหว่างที่ยังไม่หมดอายุ: โมเดลที่ดีขึ้น, ช่วยคิดคำตอบฟรี, ส่องกระเป๋าตังค์ฟรี, แท็ก Amazing บนชื่อ, ธีมพิเศษ
import { now } from './db.js';

const httpError = (status, message) => Object.assign(new Error(message), { status });
const DAY = 24 * 60 * 60 * 1000;

export const PERK_THEMES = ['galaxy', 'sakura', 'gold', 'ocean'];
// ใช้ฟรีได้ไม่จำกัดในความรู้สึกผู้ใช้ แต่มีเพดานต่อวันกันโควตา AI หมด
export const PERK_DAILY = { suggest: 30, peek: 20 };

export async function getPerks(db, userId) {
  const r = await db.prepare('SELECT until, theme, model_until FROM perks WHERE user_id = ?').bind(userId).first();
  const until = r?.until || 0;
  const active = until > now();
  // โมเดลที่ดีขึ้น: ได้จากสิทธิ์ Amazing หรือจากแพ็ก 99 บาท (model_until)
  const modelUntil = Math.max(until, r?.model_until || 0);
  const model = modelUntil > now();
  return {
    active, until: active ? until : 0, daysLeft: active ? Math.ceil((until - now()) / DAY) : 0, theme: active ? (r.theme || '') : '',
    model, modelDaysLeft: model ? Math.ceil((modelUntil - now()) / DAY) : 0,
  };
}

export async function hasPremiumModel(db, userId) {
  if (!userId) return false;
  const r = await db.prepare('SELECT until, model_until FROM perks WHERE user_id = ?').bind(userId).first();
  return Math.max(r?.until || 0, r?.model_until || 0) > now();
}

// สิทธิ์ใช้โมเดลที่ดีขึ้นอย่างเดียว (แพ็ก 99 บาท): ต่อเวลาจากของเดิมถ้ายังไม่หมด
export function grantModelStmt(db, userId, days) {
  const t = now();
  const add = days * DAY;
  return db
    .prepare(`INSERT INTO perks (user_id, until, theme, model_until) VALUES (?, 0, '', ?)
              ON CONFLICT(user_id) DO UPDATE SET model_until = MAX(perks.model_until, ?) + ?`)
    .bind(userId, t + add, t, add);
}

export async function hasPerks(db, userId) {
  if (!userId) return false;
  const r = await db.prepare('SELECT until FROM perks WHERE user_id = ?').bind(userId).first();
  return (r?.until || 0) > now();
}

// ต่ออายุสิทธิ์: ถ้ายังไม่หมดจะบวกต่อจากวันหมดอายุเดิม
export function grantPerksStmt(db, userId, days) {
  const t = now();
  const add = days * DAY;
  return db
    .prepare(`INSERT INTO perks (user_id, until, theme) VALUES (?, ?, '')
              ON CONFLICT(user_id) DO UPDATE SET until = MAX(perks.until, ?) + ?`)
    .bind(userId, t + add, t, add);
}

export async function setPerkTheme(db, userId, theme) {
  const t = String(theme || '');
  if (t && !PERK_THEMES.includes(t)) throw httpError(400, 'ไม่มีธีมนี้');
  if (!(await hasPerks(db, userId))) throw httpError(403, 'ธีมพิเศษใช้ได้เฉพาะตอนที่มีสิทธิ์ Amazing');
  await db.prepare('UPDATE perks SET theme = ? WHERE user_id = ?').bind(t, userId).run();
  return getPerks(db, userId);
}

// ผู้ใช้ที่มีสิทธิ์ Amazing ในรายชื่อที่ให้มา (ไว้ติดแท็กบนชื่อ)
export async function amazingSet(db, userIds) {
  const ids = [...new Set(userIds.filter(Boolean))].slice(0, 100);
  if (!ids.length) return new Set();
  const { results } = await db
    .prepare(`SELECT user_id FROM perks WHERE until > ? AND user_id IN (${ids.map(() => '?').join(',')})`)
    .bind(now(), ...ids)
    .all();
  return new Set(results.map((r) => r.user_id));
}

// แอดมินตั้งสิทธิ์ Amazing ให้ผู้ใช้ (ไว้ทดสอบหรือให้รางวัล): days = 0 คือยกเลิกสิทธิ์
export async function adminSetPerks(db, username, days, kind = 'amazing') {
  const name = String(username || '').trim().replace(/^@/, '');
  const u = await db.prepare('SELECT id, username FROM users WHERE username = ?').bind(name).first();
  if (!u) throw httpError(404, `ไม่พบผู้ใช้ @${name}`);
  const d = Math.round(Number(days));
  if (!Number.isFinite(d) || d < 0 || d > 365) throw httpError(400, 'จำนวนวันต้องอยู่ระหว่าง 0–365');
  if (kind === 'model') {
    if (d === 0) await db.prepare('UPDATE perks SET model_until = 0 WHERE user_id = ?').bind(u.id).run();
    else await grantModelStmt(db, u.id, d).run();
  } else if (d === 0) await db.prepare('UPDATE perks SET until = 0 WHERE user_id = ?').bind(u.id).run();
  else await grantPerksStmt(db, u.id, d).run();
  return { username: u.username, perks: await getPerks(db, u.id) };
}
