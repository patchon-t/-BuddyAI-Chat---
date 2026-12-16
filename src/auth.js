// บัญชีผู้ใช้: รหัสผ่านเข้ารหัสด้วย PBKDF2 และเก็บ session เป็นค่าแฮชในฐานข้อมูล
import { newId, now } from './db.js';

const COOKIE = 'bai_session';
const SESSION_DAYS = 30;
const PBKDF2_ITERATIONS = 100000; // สูงสุดที่ Cloudflare Workers รองรับ
const MAX_FAILED = 5;
const LOCK_MS = 15 * 60 * 1000;

const enc = new TextEncoder();
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const fromB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function hashPassword(password, saltB64) {
  const salt = saltB64 ? fromB64(saltB64) : crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: PBKDF2_ITERATIONS },
    key,
    256,
  );
  return { hash: b64(bits), salt: b64(salt) };
}

async function sha256(text) {
  return b64(await crypto.subtle.digest('SHA-256', enc.encode(text)));
}

function safeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function httpError(status, message) {
  const e = new Error(message);
  e.status = status;
  return e;
}

export function validateRegistration({ username, password, displayName }) {
  const u = String(username || '').trim();
  const p = String(password || '');
  const d = String(displayName || '').replace(/[{}<>]/g, '').trim();
  if (!/^[a-zA-Z0-9_]{3,20}$/.test(u)) throw httpError(400, 'ชื่อผู้ใช้ต้องเป็นภาษาอังกฤษ ตัวเลข หรือ _ ยาว 3–20 ตัว');
  if (p.length < 8 || p.length > 128) throw httpError(400, 'รหัสผ่านต้องยาว 8–128 ตัวอักษร');
  if (d.length < 1 || d.length > 40) throw httpError(400, 'ชื่อที่ใช้ในเรื่องต้องยาว 1–40 ตัวอักษร');
  return { username: u, password: p, displayName: d };
}

export async function register(db, input) {
  const { username, password, displayName } = validateRegistration(input);
  const exists = await db.prepare('SELECT 1 FROM users WHERE username = ?').bind(username).first();
  if (exists) throw httpError(409, 'ชื่อผู้ใช้นี้มีคนใช้แล้ว');
  const { hash, salt } = await hashPassword(password);
  const id = newId();
  await db
    .prepare('INSERT INTO users (id, username, display_name, pass_hash, pass_salt, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(id, username, displayName, hash, salt, now())
    .run();
  return id;
}

export async function login(db, { username, password }) {
  const u = String(username || '').trim();
  const user = await db.prepare('SELECT * FROM users WHERE username = ?').bind(u).first();
  if (!user) {
    await hashPassword(String(password || ''));   // ใช้เวลาเท่ากัน ไม่ให้เดาได้ว่ามีชื่อนี้ไหม
    throw httpError(401, 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง');
  }
  if (!user.pass_hash) {
    throw httpError(401, 'บัญชีนี้สมัครด้วย Google กรุณากด "เข้าสู่ระบบด้วย Google"');
  }
  if (user.locked_until > now()) {
    const mins = Math.ceil((user.locked_until - now()) / 60000);
    throw httpError(429, `ใส่รหัสผิดหลายครั้ง ลองใหม่ในอีก ${mins} นาที`);
  }
  const { hash } = await hashPassword(String(password || ''), user.pass_salt);
  if (!safeEqual(hash, user.pass_hash)) {
    const failed = user.failed_logins + 1;
    const lock = failed >= MAX_FAILED ? now() + LOCK_MS : 0;
    await db
      .prepare('UPDATE users SET failed_logins = ?, locked_until = ? WHERE id = ?')
      .bind(lock ? 0 : failed, lock, user.id)
      .run();
    throw httpError(401, 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง');
  }
  await db.prepare('UPDATE users SET failed_logins = 0, locked_until = 0 WHERE id = ?').bind(user.id).run();
  return user.id;
}

export async function createSession(db, userId) {
  const token = b64(crypto.getRandomValues(new Uint8Array(32))).replace(/[+/=]/g, (c) => ({ '+': '-', '/': '_', '=': '' }[c]));
  const expires = now() + SESSION_DAYS * 86400000;
  await db.batch([
    db.prepare('DELETE FROM sessions WHERE user_id = ? AND expires_at < ?').bind(userId, now()),
    db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').bind(await sha256(token), userId, expires),
  ]);
  return token;
}

export function sessionCookie(token, request) {
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  return `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}${secure}`;
}

export function clearCookie(request) {
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  return `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`;
}

export function readToken(request) {
  const m = (request.headers.get('Cookie') || '').match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`));
  return m ? m[1] : null;
}

export async function currentUser(db, request) {
  const token = readToken(request);
  if (!token) return null;
  const row = await db
    .prepare(
      `SELECT u.id, u.username, u.display_name, u.level, u.pass_hash != '' AS has_password, u.google_sub IS NOT NULL AS has_google FROM sessions s
       JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?`,
    )
    .bind(await sha256(token), now())
    .first();
  return row || null;
}

// ผู้ใช้ของ token (ใช้กับระบบหลายบัญชี)
export async function tokenUser(db, token) {
  if (!token) return null;
  return db
    .prepare(
      `SELECT u.id, u.username, u.display_name, p.public_name, p.emoji, p.avatar_id AS avatar FROM sessions s
       JOIN users u ON u.id = s.user_id LEFT JOIN profiles p ON p.user_id = u.id WHERE s.token_hash = ? AND s.expires_at > ?`,
    )
    .bind(await sha256(token), now())
    .first();
}

export async function dropSession(db, token) {
  if (token) await db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256(token)).run();
}

export async function logout(db, request) {
  const token = readToken(request);
  if (token) await db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256(token)).run();
}

export async function changePassword(db, userId, oldPassword, newPassword) {
  const user = await db.prepare('SELECT pass_hash, pass_salt FROM users WHERE id = ?').bind(userId).first();
  // บัญชีที่สมัครด้วย Google ยังไม่มีรหัสผ่าน: ตั้งรหัสใหม่ได้เลยโดยไม่ต้องใส่รหัสเดิม
  if (user.pass_hash) {
    const { hash } = await hashPassword(String(oldPassword || ''), user.pass_salt);
    if (!safeEqual(hash, user.pass_hash)) throw httpError(401, 'รหัสผ่านเดิมไม่ถูกต้อง');
  }
  const p = String(newPassword || '');
  if (p.length < 8 || p.length > 128) throw httpError(400, 'รหัสผ่านใหม่ต้องยาว 8–128 ตัวอักษร');
  const next = await hashPassword(p);
  await db.batch([
    db.prepare('UPDATE users SET pass_hash = ?, pass_salt = ? WHERE id = ?').bind(next.hash, next.salt, userId),
    db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(userId),
  ]);
}
