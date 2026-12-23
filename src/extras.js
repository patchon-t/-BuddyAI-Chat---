// คำสั่งลัดของผู้ใช้ และรายงานปัญหา (บั๊ก)
import { newId, now } from './db.js';
import { thaiDay } from './economy.js';

const httpError = (status, message) => Object.assign(new Error(message), { status });
const clean = (v) => String(v ?? '').replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();

/* ---------- คำสั่งลัด ---------- */
export const SHORTCUT_MAX = 30;
export const SHORTCUT_TEXT_MAX = 1000;
const NAME_RE = /^[\p{L}\p{M}\p{N}_-]+(?: [\p{L}\p{M}\p{N}_-]+)*$/u;
const SC_ID_RE = /^[a-f0-9]{24}$/;

// ตัวอย่างให้กดเพิ่มทีเดียว (แก้ภายหลังได้)
export const SHORTCUT_EXAMPLES = [
  { name: 'ทัก', text: 'สวัสดี {{char}} วันนี้เป็นยังไงบ้าง' },
  { name: 'กอด', text: '*เดินเข้าไปกอด {{char}} เบาๆ*' },
  { name: 'ฝันดี', text: '*ยิ้มให้* ฝันดีนะ {{char}} พรุ่งนี้คุยกันใหม่' },
];

function validShortcut(body) {
  const name = clean(body?.name).replace(/^\/+/, '').replace(/\s+/g, ' ').trim();
  const text = clean(body?.text);
  if (name.length > 20 || !NAME_RE.test(name)) throw httpError(400, 'ชื่อปุ่มคำสั่งลัดใช้ตัวอักษร ตัวเลข เว้นวรรค _ หรือ - ได้ 1–20 ตัว');
  if (!text) throw httpError(400, 'ใส่ข้อความของคำสั่งลัดด้วย');
  if (text.length > SHORTCUT_TEXT_MAX) throw httpError(400, `ข้อความยาวได้ไม่เกิน ${SHORTCUT_TEXT_MAX} ตัวอักษร`);
  return { name, text };
}

export async function listShortcuts(db, userId) {
  const { results } = await db
    .prepare('SELECT id, name, text FROM shortcuts WHERE user_id = ? ORDER BY name COLLATE NOCASE')
    .bind(userId)
    .all();
  return results;
}

async function nameTaken(db, userId, name, exceptId = '') {
  const row = await db
    .prepare('SELECT id FROM shortcuts WHERE user_id = ? AND lower(name) = lower(?) AND id != ?')
    .bind(userId, name, exceptId)
    .first();
  return !!row;
}

export async function createShortcut(db, userId, body) {
  const { name, text } = validShortcut(body);
  const { n } = await db.prepare('SELECT COUNT(*) AS n FROM shortcuts WHERE user_id = ?').bind(userId).first();
  if (n >= SHORTCUT_MAX) throw httpError(400, `สร้างคำสั่งลัดได้สูงสุด ${SHORTCUT_MAX} อัน`);
  if (await nameTaken(db, userId, name)) throw httpError(409, `มีคำสั่งลัด "${name}" อยู่แล้ว`);
  const id = newId();
  await db
    .prepare('INSERT INTO shortcuts (id, user_id, name, text, created_at) VALUES (?, ?, ?, ?, ?)')
    .bind(id, userId, name, text, now())
    .run();
  return { id, name, text };
}

export async function updateShortcut(db, userId, id, body) {
  if (!SC_ID_RE.test(String(id || ''))) throw httpError(404, 'ไม่พบคำสั่งลัดนี้');
  const { name, text } = validShortcut(body);
  if (await nameTaken(db, userId, name, id)) throw httpError(409, `มีคำสั่งลัด "${name}" อยู่แล้ว`);
  const r = await db
    .prepare('UPDATE shortcuts SET name = ?, text = ? WHERE id = ? AND user_id = ?')
    .bind(name, text, id, userId)
    .run();
  if (!r.meta?.changes) throw httpError(404, 'ไม่พบคำสั่งลัดนี้');
  return { id, name, text };
}

export async function deleteShortcut(db, userId, id) {
  if (!SC_ID_RE.test(String(id || ''))) throw httpError(404, 'ไม่พบคำสั่งลัดนี้');
  await db.prepare('DELETE FROM shortcuts WHERE id = ? AND user_id = ?').bind(id, userId).run();
}

/* ---------- รายงานปัญหา ---------- */
export const BUG_TEXT_MAX = 1500;
export const BUGS_PER_DAY = 10;

export async function createBug(db, user, body) {
  const text = clean(body?.text);
  if (text.length < 5) throw httpError(400, 'เล่าปัญหาสักหน่อยนะ (อย่างน้อย 5 ตัวอักษร)');
  if (text.length > BUG_TEXT_MAX) throw httpError(400, `ยาวได้ไม่เกิน ${BUG_TEXT_MAX} ตัวอักษร`);
  const day = thaiDay();
  const { n } = await db.prepare('SELECT COUNT(*) AS n FROM bug_reports WHERE user_id = ? AND day = ? AND context NOT LIKE \'{"kind":"message"%\'').bind(user.id, day).first();
  if (n >= BUGS_PER_DAY) throw httpError(429, `ส่งรายงานได้วันละ ${BUGS_PER_DAY} ครั้ง ขอบคุณที่ช่วยนะ`);
  // ข้อมูลประกอบที่หน้าเว็บส่งมา (ไม่มีข้อมูลส่วนตัว): หน้าที่เปิดอยู่ บัดดี้ เบราว์เซอร์ error ล่าสุด
  const ctx = body?.context && typeof body.context === 'object' ? body.context : {};
  const context = JSON.stringify({
    view: String(ctx.view || '').slice(0, 40),
    buddy: String(ctx.buddy || '').slice(0, 60),
    chat: String(ctx.chat || '').slice(0, 60),
    ua: String(ctx.ua || '').slice(0, 300),
    screen: String(ctx.screen || '').slice(0, 30),
    errors: (Array.isArray(ctx.errors) ? ctx.errors : []).slice(-5).map((e) => String(e).slice(0, 300)),
  });
  const id = newId();
  await db
    .prepare('INSERT INTO bug_reports (id, user_id, text, context, status, day, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(id, user.id, text, context, 'open', day, now())
    .run();
  return { id };
}

/* ---------- รายงานข้อความของ AI ---------- */
export const MESSAGE_REPORTS_PER_DAY = 30;

// เข้าคิวเดียวกับรายงานปัญหา พร้อมสำเนาข้อความที่ถูกรายงาน (ผู้เล่นอาจลบหรือแก้ทีหลัง)
export async function reportMessage(db, user, chat, body) {
  const m = await db.prepare("SELECT content FROM messages WHERE id = ? AND chat_id = ? AND role = 'assistant'")
    .bind(Number(body?.messageId) || 0, chat.id).first();
  if (!m) throw httpError(404, 'ไม่พบข้อความนี้ หรือไม่ใช่ข้อความของบัดดี้');
  const day = thaiDay();
  const { n } = await db.prepare('SELECT COUNT(*) AS n FROM bug_reports WHERE user_id = ? AND day = ?').bind(user.id, day).first();
  if (n >= MESSAGE_REPORTS_PER_DAY) throw httpError(429, 'วันนี้ส่งรายงานครบแล้ว ขอบคุณที่ช่วยนะ');
  const reason = clean(body?.reason).slice(0, 300) || 'ไม่ระบุเหตุผล';
  const context = JSON.stringify({ kind: 'message', buddy: chat.buddy_id, message: m.content.slice(0, 2000) });
  await db.prepare('INSERT INTO bug_reports (id, user_id, text, context, status, day, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(newId(), user.id, reason, context, 'open', day, now()).run();
  return { ok: true };
}

export async function listBugs(db) {
  const { results } = await db
    .prepare(`SELECT b.id, b.text, b.context, b.status, b.created_at, u.username
              FROM bug_reports b LEFT JOIN users u ON u.id = b.user_id
              ORDER BY (b.status = 'open') DESC, b.created_at DESC LIMIT 100`)
    .all();
  return results.map((r) => {
    let context = {};
    try { context = JSON.parse(r.context || '{}'); } catch {}
    return { id: r.id, text: r.text, status: r.status, createdAt: r.created_at, username: r.username, context };
  });
}

export async function setBugStatus(db, id, status) {
  if (!SC_ID_RE.test(String(id || '')) || !['open', 'done'].includes(status)) throw httpError(400, 'ข้อมูลไม่ถูกต้อง');
  await db.prepare('UPDATE bug_reports SET status = ? WHERE id = ?').bind(status, id).run();
}

export async function deleteBug(db, id) {
  if (!SC_ID_RE.test(String(id || ''))) throw httpError(400, 'ข้อมูลไม่ถูกต้อง');
  await db.prepare('DELETE FROM bug_reports WHERE id = ?').bind(id).run();
}
