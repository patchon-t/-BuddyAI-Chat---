// แอดมินจัดการเหรียญของผู้ใช้: ให้ ยึด หรือตั้งยอดใหม่ ทุกครั้งมีบันทึกย้อนหลัง
import { newId, now } from './db.js';
import { logCoins } from './economy.js';

const httpError = (status, message) => Object.assign(new Error(message), { status });

export const COIN_ACTIONS = ['give', 'take', 'set'];
export const MAX_COIN_ADJUST = 1000000;
const REASON_MAX = 120;

async function findUser(db, username) {
  const name = String(username || '').trim().replace(/^@/, '');
  if (!name) throw httpError(400, 'ใส่ชื่อผู้ใช้ก่อน');
  const u = await db.prepare('SELECT id, username, display_name FROM users WHERE username = ?').bind(name).first();
  if (!u) throw httpError(404, `ไม่พบผู้ใช้ @${name}`);
  return u;
}

async function balance(db, userId) {
  const w = await db.prepare('SELECT coins FROM wallets WHERE user_id = ?').bind(userId).first();
  return w?.coins || 0;
}

// รายชื่อผู้ใช้พร้อมยอดเหรียญ (ค้นด้วยชื่อผู้ใช้หรือชื่อที่แสดง)
export async function listWallets(db, q) {
  const term = String(q || '').trim().replace(/^@/, '').slice(0, 40);
  const like = `%${term.replace(/[%_\\]/g, (c) => '\\' + c)}%`;
  const rows = await db
    .prepare(
      `SELECT u.username, u.display_name, COALESCE(w.coins, 0) AS coins
       FROM users u LEFT JOIN wallets w ON w.user_id = u.id
       ${term ? "WHERE u.username LIKE ? ESCAPE '\\' OR u.display_name LIKE ? ESCAPE '\\'" : ''}
       ORDER BY coins DESC, u.created_at DESC LIMIT 30`,
    )
    .bind(...(term ? [like, like] : []))
    .all();
  return rows.results.map((r) => ({ username: r.username, displayName: r.display_name, coins: r.coins }));
}

export async function adjustCoins(db, admin, body) {
  const action = String(body?.action || '');
  if (!COIN_ACTIONS.includes(action)) throw httpError(400, 'เลือกได้แค่ ให้ / ยึด / ตั้งยอด');
  const amount = Number(body?.amount);
  const min = action === 'set' ? 0 : 1;
  if (!Number.isInteger(amount) || amount < min || amount > MAX_COIN_ADJUST) {
    throw httpError(400, `จำนวนเหรียญต้องเป็นจำนวนเต็ม ${min}–${MAX_COIN_ADJUST.toLocaleString()}`);
  }
  const reason = String(body?.reason || '').replace(/\s+/g, ' ').trim().slice(0, REASON_MAX);
  const target = await findUser(db, body?.username);
  const before = await balance(db, target.id);
  // ยึดเกินที่มีไม่ได้ เหลือต่ำสุด 0
  const after = action === 'give' ? before + amount : action === 'take' ? Math.max(0, before - amount) : amount;
  await db.batch([
    db
      .prepare(
        `INSERT INTO wallets (user_id, coins, checkin_day, streak) VALUES (?, ?, '', 0)
         ON CONFLICT(user_id) DO UPDATE SET coins = excluded.coins`,
      )
      .bind(target.id, after),
    db
      .prepare('INSERT INTO coin_admin_log (id, admin_id, user_id, action, amount, before, after, reason, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(newId(), admin.id, target.id, action, amount, before, after, reason, now()),
  ]);
  await logCoins(db, target.id, after - before, `แอดมินปรับเหรียญ${reason ? ': ' + reason : ''}`);
  return { username: target.username, displayName: target.display_name, action, amount, before, after };
}

export async function coinLog(db) {
  const rows = await db
    .prepare(
      `SELECT l.action, l.amount, l.before, l.after, l.reason, l.created_at, a.username AS admin, u.username AS target
       FROM coin_admin_log l LEFT JOIN users a ON a.id = l.admin_id LEFT JOIN users u ON u.id = l.user_id
       ORDER BY l.created_at DESC, l.rowid DESC LIMIT 30`,
    )
    .all();
  return rows.results.map((r) => ({
    action: r.action, amount: r.amount, before: r.before, after: r.after, reason: r.reason,
    createdAt: r.created_at, admin: r.admin, target: r.target,
  }));
}
