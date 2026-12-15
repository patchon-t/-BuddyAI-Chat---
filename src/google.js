// เข้าสู่ระบบด้วย Google (OAuth 2.0 + PKCE)
// ต้องตั้งค่า GOOGLE_CLIENT_ID และ GOOGLE_CLIENT_SECRET (แบบ Secret) ใน Cloudflare
import { newId, now } from './db.js';
import { createSession, sessionCookie } from './auth.js';

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const STATE_COOKIE = 'bai_oauth';

export const googleEnabled = (env) => !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
// ชื่อค่าที่ยังขาด (บอกแค่ชื่อ ไม่เปิดเผยค่า)
export const googleMissing = (env) =>
  ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'].filter((k) => !env[k]);

const enc = new TextEncoder();
const b64url = (buf) =>
  btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const randomToken = (n = 32) => b64url(crypto.getRandomValues(new Uint8Array(n)));

function redirectUri(request) {
  return `${new URL(request.url).origin}/api/auth/google/callback`;
}

function redirect(location, cookies = []) {
  const headers = new Headers({ Location: location, 'Cache-Control': 'no-store' });
  for (const c of cookies) headers.append('Set-Cookie', c);
  return new Response(null, { status: 302, headers });
}

function stateCookie(value, request, maxAge) {
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  return `${STATE_COOKIE}=${value}; Path=/api/auth/google; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

const fail = (request, message) =>
  redirect(`/?login_error=${encodeURIComponent(message)}`, [stateCookie('', request, 0)]);

// ขั้นที่ 1: ส่งผู้ใช้ไปหน้าเลือกบัญชีของ Google
export async function startGoogleLogin(request, env) {
  if (!googleEnabled(env)) return fail(request, 'ยังไม่ได้เปิดการเข้าสู่ระบบด้วย Google');
  const state = randomToken(16);
  const verifier = randomToken(32);
  const challenge = b64url(await crypto.subtle.digest('SHA-256', enc.encode(verifier)));
  const params = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: redirectUri(request),
    response_type: 'code',
    scope: 'openid profile',
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    prompt: 'select_account',
  });
  return redirect(`${AUTH_URL}?${params}`, [stateCookie(`${state}.${verifier}`, request, 600)]);
}

// ขั้นที่ 2: Google ส่งผู้ใช้กลับมาพร้อม code → แลก token → สร้าง/หาบัญชี → ล็อกอิน
export async function finishGoogleLogin(request, env, db) {
  if (!googleEnabled(env)) return fail(request, 'ยังไม่ได้เปิดการเข้าสู่ระบบด้วย Google');
  const url = new URL(request.url);
  if (url.searchParams.get('error')) return fail(request, 'ยกเลิกการเข้าสู่ระบบด้วย Google');

  const cookie = (request.headers.get('Cookie') || '').match(new RegExp(`(?:^|;\\s*)${STATE_COOKIE}=([^;]+)`));
  const [savedState, verifier] = cookie ? cookie[1].split('.') : [];
  const code = url.searchParams.get('code');
  if (!savedState || !verifier || !code || url.searchParams.get('state') !== savedState) {
    return fail(request, 'การเข้าสู่ระบบหมดเวลา ลองใหม่อีกครั้ง');
  }

  try {
    return await exchangeAndLogin(request, env, db, code, verifier);
  } catch (e) {
    // บอกสาเหตุสั้นๆ เพื่อแก้ปัญหาได้ (ไม่มีข้อมูลลับ)
    console.error('google login', e);
    return fail(request, `เข้าสู่ระบบด้วย Google ไม่สำเร็จ (${String(e?.message || e).slice(0, 120)})`);
  }
}

async function exchangeAndLogin(request, env, db, code, verifier) {
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      redirect_uri: redirectUri(request),
      grant_type: 'authorization_code',
      code_verifier: verifier,
    }),
  });
  if (!res.ok) {
    const info = await res.json().catch(() => ({}));
    console.error('google token', res.status, info.error, info.error_description);
    return fail(request, `Google ไม่ยืนยันการเข้าสู่ระบบ (${info.error || res.status}) ลองใหม่อีกครั้ง`);
  }
  const { id_token: idToken } = await res.json();

  // id_token ได้มาจาก Google โดยตรงผ่าน HTTPS จึงอ่านข้อมูลได้เลย แต่ยังตรวจค่าที่สำคัญ
  const claims = decodeJwt(idToken);
  const validIssuer = claims && (claims.iss === 'https://accounts.google.com' || claims.iss === 'accounts.google.com');
  if (!validIssuer || claims.aud !== env.GOOGLE_CLIENT_ID || !claims.sub || claims.exp * 1000 < now()) {
    return fail(request, 'ข้อมูลจาก Google ไม่ถูกต้อง');
  }

  const userId = await findOrCreateGoogleUser(db, claims);
  const token = await createSession(db, userId);
  return redirect('/?login=google', [sessionCookie(token, request), stateCookie('', request, 0)]);
}

function decodeJwt(jwt) {
  try {
    const part = String(jwt).split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const bytes = Uint8Array.from(atob(part), (c) => c.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
}

async function findOrCreateGoogleUser(db, claims) {
  const existing = await db.prepare('SELECT id FROM users WHERE google_sub = ?').bind(claims.sub).first();
  if (existing) return existing.id;

  const displayName = String(claims.given_name || claims.name || 'เพื่อนใหม่').replace(/[{}<>]/g, '').trim().slice(0, 40) || 'เพื่อนใหม่';
  const base = String(claims.given_name || claims.name || 'buddy').toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 12) || 'buddy';
  const id = newId();
  for (let i = 0; i < 5; i++) {
    const username = `${base}_${Math.floor(1000 + Math.random() * 9000)}`;
    const taken = await db.prepare('SELECT 1 FROM users WHERE username = ?').bind(username).first();
    if (taken) continue;
    await db
      .prepare(
        `INSERT INTO users (id, username, display_name, pass_hash, pass_salt, google_sub, created_at)
         VALUES (?, ?, ?, '', '', ?, ?)`,
      )
      .bind(id, username, displayName, claims.sub, now())
      .run();
    return id;
  }
  throw new Error('สร้างชื่อผู้ใช้ไม่สำเร็จ');
}
