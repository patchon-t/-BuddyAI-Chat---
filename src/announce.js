// ประกาศจากผู้พัฒนา: ประกาศได้เฉพาะแอดมิน แสดงให้ทุกคนบนเว็บเห็น (รวมคนที่ยังไม่ล็อกอิน)

import { newId, now } from './db.js';

export const ANN_STYLES = ['info', 'event', 'update', 'warning'];
export const ANN_MODES = ['banner', 'popup'];
export const ANN_LIMITS = { title: 80, body: 1000, linkLabel: 30, link: 300, maxHours: 24 * 30 };
const MAX_ACTIVE = 3;

function bad(message) {
  const e = new Error(message);
  e.status = 400;
  return e;
}

const view = (r) => ({
  id: r.id, title: r.title, body: r.body, style: r.style, mode: r.mode,
  link: r.link_url || null, linkLabel: r.link_label || null,
  active: !!r.active, createdAt: r.created_at, expiresAt: r.expires_at || null, author: r.author,
});

// ลิงก์ได้แค่ https:// หรือหน้าในเว็บนี้ (/...) กันลิงก์ javascript: และอื่นๆ
function cleanLink(v) {
  const s = String(v || '').trim();
  if (!s) return '';
  if (s.length > ANN_LIMITS.link) throw bad('ลิงก์ยาวเกินไป');
  if (/^\/(?!\/)/.test(s)) return s;
  try {
    const u = new URL(s);
    if (u.protocol === 'https:') return u.href;
  } catch {}
  throw bad('ลิงก์ต้องขึ้นต้นด้วย https:// หรือ / (หน้าในเว็บนี้)');
}

export async function listActive(db) {
  const { results } = await db.prepare(
    `SELECT * FROM announcements WHERE active = 1 AND (expires_at IS NULL OR expires_at > ?)
     ORDER BY created_at DESC LIMIT ?`,
  ).bind(now(), MAX_ACTIVE).all();
  return results.map(view);
}

export async function listAll(db) {
  const { results } = await db.prepare('SELECT * FROM announcements ORDER BY created_at DESC LIMIT 30').all();
  const t = now();
  return results.map((r) => ({ ...view(r), live: !!r.active && (!r.expires_at || r.expires_at > t) }));
}

export async function createAnnouncement(db, user, body) {
  const title = String(body.title || '').trim();
  const text = String(body.body || '').trim();
  if (!title) throw bad('ใส่หัวข้อประกาศก่อน');
  if (title.length > ANN_LIMITS.title) throw bad(`หัวข้อยาวได้ไม่เกิน ${ANN_LIMITS.title} ตัวอักษร`);
  if (text.length > ANN_LIMITS.body) throw bad(`เนื้อหายาวได้ไม่เกิน ${ANN_LIMITS.body} ตัวอักษร`);
  const style = ANN_STYLES.includes(body.style) ? body.style : 'info';
  const mode = ANN_MODES.includes(body.mode) ? body.mode : 'banner';
  const link = cleanLink(body.link);
  const linkLabel = link ? (String(body.linkLabel || '').trim().slice(0, ANN_LIMITS.linkLabel) || 'ดูเพิ่มเติม') : '';
  const hours = Math.max(0, Math.min(ANN_LIMITS.maxHours, Math.round(Number(body.hours) || 0)));
  const t = now();
  const id = newId();
  await db.prepare(
    `INSERT INTO announcements (id, title, body, style, mode, link_url, link_label, active, created_at, expires_at, author)
     VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`,
  ).bind(id, title, text, style, mode, link, linkLabel, t, hours ? t + hours * 3600000 : null, user.username).run();
  return view(await db.prepare('SELECT * FROM announcements WHERE id = ?').bind(id).first());
}

export async function setAnnouncementActive(db, id, active) {
  const r = await db.prepare('UPDATE announcements SET active = ? WHERE id = ?').bind(active ? 1 : 0, id).run();
  if (!r.meta?.changes) { const e = new Error('ไม่พบประกาศนี้'); e.status = 404; throw e; }
}

export async function deleteAnnouncement(db, id) {
  await db.prepare('DELETE FROM announcements WHERE id = ?').bind(id).run();
}
