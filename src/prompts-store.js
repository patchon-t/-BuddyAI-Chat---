// System Prompt ที่แก้ได้จากหน้าเว็บ
// - ผู้พัฒนา (ชื่อผู้ใช้อยู่ใน ADMIN_USERNAMES) แก้ได้ทั้ง prompt หลักและ prompt ของบัดดี้ทุกตัว
// - ผู้สร้างบัดดี้แก้ได้เฉพาะบัดดี้ของตัวเอง (บัดดี้ที่ผู้ใช้สร้างจะมาในเฟส Buddy Lab)
// กฎความปลอดภัยไม่ได้เก็บที่นี่ และแก้จากหน้าเว็บไม่ได้
import { now } from './db.js';

export const MAX_PROMPT_LEN = 8000;

export function isAdmin(env, user) {
  if (!user) return false;
  const list = String(env.ADMIN_USERNAMES || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return list.includes(String(user.username).toLowerCase());
}

// ใครแก้ prompt ของบัดดี้ตัวนี้ได้บ้าง
export function canEditBuddy(env, user, buddy) {
  if (isAdmin(env, user)) return true;
  return !!(buddy?.creatorId && user && buddy.creatorId === user.id);
}

export async function loadPrompts(db, buddyId) {
  const { results } = await db
    .prepare('SELECT scope, text FROM prompts WHERE scope IN (?, ?)')
    .bind('global', `buddy:${buddyId}`)
    .all();
  const out = { global: '', buddy: '' };
  for (const r of results) out[r.scope === 'global' ? 'global' : 'buddy'] = r.text;
  return out;
}

export async function listPrompts(db) {
  const { results } = await db.prepare('SELECT scope, text, updated_at FROM prompts').all();
  return results;
}

export async function savePrompt(db, scope, text, userId) {
  const clean = String(text ?? '').replace(/\r\n/g, '\n').trim();
  if (clean.length > MAX_PROMPT_LEN) {
    const e = new Error(`System Prompt ยาวได้ไม่เกิน ${MAX_PROMPT_LEN} ตัวอักษร`);
    e.status = 400;
    throw e;
  }
  if (!clean) {
    await db.prepare('DELETE FROM prompts WHERE scope = ?').bind(scope).run();
    return '';
  }
  await db
    .prepare(
      `INSERT INTO prompts (scope, text, updated_by, updated_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(scope) DO UPDATE SET text = excluded.text, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
    )
    .bind(scope, clean, userId, now())
    .run();
  return clean;
}
