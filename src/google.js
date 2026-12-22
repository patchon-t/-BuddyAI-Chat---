// เข้าสู่ระบบด้วย Google (OAuth 2.0 + PKCE)
// ต้องตั้งค่า GOOGLE_CLIENT_ID และ GOOGLE_CLIENT_SECRET (แบบ Secret) ใน Cloudflare
import { newId, now } from './db.js';
import { createSession } from './auth.js';
import { cookiesForLogin } from './accounts.js';

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const STATE_COOKIE = 'bai_oauth';
const APP_LINK = 'app.buddyai.chat://login'; // ต้องตรงกับ intent-filter ใน mobile/androidApp
const APP_CODE_MS = 5 * 60 * 1000;
const CHALLENGE_RE = /^[A-Za-z0-9_-]{43}$/;

// ตัดช่องว่าง/ขึ้นบรรทัดใหม่ที่ติดมาตอนวางค่าใน Cloudflare เพราะ Google จะถือว่าเป็นคนละรหัส
const clean = (v) => String(v || '').trim();
const clientId = (env) => clean(env.GOOGLE_CLIENT_ID);
const clientSecret = (env) => clean(env.GOOGLE_CLIENT_SECRET);

export const googleEnabled = (env) => !!(clientId(env) && clientSecret(env));
// ชื่อค่าที่ยังขาด (บอกแค่ชื่อ ไม่เปิดเผยค่า)
export const googleMissing = (env) =>
  ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'].filter((k) => !clean(env[k]));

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

const readState = (request) => {
  const m = (request.headers.get('Cookie') || '').match(new RegExp(`(?:^|;\\s*)${STATE_COOKIE}=([^;]+)`));
  return m ? m[1].split('.') : [];
};

const fail = (request, message) => {
  const cookies = [stateCookie('', request, 0)];
  if (readState(request)[2]) return backToApp({ error: message }, cookies);
  return redirect(`/?login_error=${encodeURIComponent(message)}`, cookies);
};

// หน้าคั่นในเบราว์เซอร์: พากลับเข้าแอปเอง ถ้าเบราว์เซอร์ไม่ยอมเปิดให้ มีปุ่มให้กด
function backToApp(params, cookies) {
  const link = `${APP_LINK}?${new URLSearchParams(params)}`.replace(/&/g, '&amp;');
  const headers = new Headers({
    'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; frame-ancestors 'none'",
  });
  for (const c of cookies) headers.append('Set-Cookie', c);
  return new Response(`<!DOCTYPE html><html lang="th"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Buddy AI</title>
<style>body{margin:0;min-height:100vh;display:grid;place-content:center;justify-items:center;gap:18px;background:#12142a;color:#eef0ff;font:16px/1.7 system-ui,sans-serif}a{padding:12px 28px;border-radius:999px;background:#ff6b4a;color:#fff;text-decoration:none;font-weight:600}</style>
<div>กำลังพากลับเข้าแอป Buddy AI</div><a id="go" href="${link}">กลับเข้าแอป</a><script>location.replace(document.getElementById('go').href)</script></html>`, { headers });
}

const sha256url = async (text) => b64url(await crypto.subtle.digest('SHA-256', enc.encode(text)));

// แอปนำรหัสจากหน้าคั่นมาแลก session · verifier อยู่ในแอปที่เริ่มล็อกอินเท่านั้น แอปอื่นที่ดักลิงก์ได้ก็ใช้รหัสไม่ได้
export async function redeemAppLogin(db, body) {
  const code = String(body?.code || '');
  const verifier = String(body?.verifier || '');
  const row = code.length <= 100 && code
    ? await db.prepare('DELETE FROM app_logins WHERE code_hash = ? RETURNING user_id, challenge, expires_at').bind(await sha256url(code)).first()
    : null;
  if (!row || row.expires_at < now() || verifier.length > 200 || (await sha256url(verifier)) !== row.challenge) {
    throw Object.assign(new Error('การเข้าสู่ระบบหมดเวลา ลองใหม่อีกครั้ง'), { status: 401 });
  }
  return row.user_id;
}

// ข้อความตามสาเหตุที่ Google แจ้ง: ค่าที่ตั้งไว้ผิด ลองใหม่กี่ครั้งก็ไม่หาย ต้องให้ผู้ดูแลแก้
function tokenError(reason) {
  if (reason === 'invalid_grant') return 'การเข้าสู่ระบบหมดเวลา ลองใหม่อีกครั้ง';
  if (reason === 'invalid_client' || reason === 'unauthorized_client') {
    return `ระบบล็อกอิน Google ตั้งค่าไม่ถูกต้อง ผู้ดูแลต้องใส่ GOOGLE_CLIENT_SECRET ใหม่ (${reason})`;
  }
  return `Google ไม่ยืนยันการเข้าสู่ระบบ ลองใหม่อีกครั้ง (${reason})`;
}

// ขั้นที่ 1: ส่งผู้ใช้ไปหน้าเลือกบัญชีของ Google
export async function startGoogleLogin(request, env) {
  if (!googleEnabled(env)) return fail(request, 'ยังไม่ได้เปิดการเข้าสู่ระบบด้วย Google');
  const state = randomToken(16);
  const verifier = randomToken(32);
  const challenge = b64url(await crypto.subtle.digest('SHA-256', enc.encode(verifier)));
  // เปิดจากแอปมือถือ: จำ challenge ของแอปไว้ แล้วขากลับส่งเข้าแอปแทนการล็อกอินในเบราว์เซอร์
  const app = new URL(request.url).searchParams.get('app') || '';
  const appPart = CHALLENGE_RE.test(app) ? `.${app}` : '';
  const params = new URLSearchParams({
    client_id: clientId(env),
    redirect_uri: redirectUri(request),
    response_type: 'code',
    scope: 'openid profile',
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    prompt: 'select_account',
  });
  return redirect(`${AUTH_URL}?${params}`, [stateCookie(`${state}.${verifier}${appPart}`, request, 600)]);
}

const SETUP_ERROR = 'การเข้าสู่ระบบด้วย Google ยังตั้งค่าไม่ถูกต้อง โปรดแจ้งผู้ดูแล';
// วิธีแก้ของผู้ดูแลแต่ละรหัสอยู่ใน README หัวข้อเข้าสู่ระบบด้วย Google
const TOKEN_ERRORS = {
  invalid_client: `${SETUP_ERROR} (invalid_client)`,
  unauthorized_client: `${SETUP_ERROR} (unauthorized_client)`,
  redirect_uri_mismatch: `${SETUP_ERROR} (redirect_uri_mismatch)`,
  invalid_grant: 'การเข้าสู่ระบบหมดเวลาหรือถูกใช้ไปแล้ว ลองใหม่อีกครั้ง (invalid_grant)',
  network: 'ติดต่อ Google ไม่ได้ชั่วคราว ลองใหม่อีกครั้ง',
};

// แลก code เป็น id_token · ถ้าไม่สำเร็จคืนรหัสข้อผิดพลาดแทน
async function exchangeCode(request, env, code, verifier) {
  try {
    const res = await fetch(TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: setting(env, 'GOOGLE_CLIENT_ID'),
        client_secret: setting(env, 'GOOGLE_CLIENT_SECRET'),
        redirect_uri: redirectUri(request),
        grant_type: 'authorization_code',
        code_verifier: verifier,
      }),
    });
    const body = await res.json().catch(() => ({}));
    if (res.ok) return { idToken: body.id_token };
    if (res.status >= 500) return { error: 'network' };
    return { error: /^[a-z_]{1,40}$/.test(body.error) ? body.error : `http_${res.status}` };
  } catch {
    return { error: 'network' };
  }
}

// ขั้นที่ 2: Google ส่งผู้ใช้กลับมาพร้อม code → แลก token → สร้าง/หาบัญชี → ล็อกอิน
export async function finishGoogleLogin(request, env, db) {
  if (!googleEnabled(env)) return fail(request, 'ยังไม่ได้เปิดการเข้าสู่ระบบด้วย Google');
  const url = new URL(request.url);
  if (url.searchParams.get('error')) return fail(request, 'ยกเลิกการเข้าสู่ระบบด้วย Google');

  const [savedState, verifier, appChallenge] = readState(request);
  const code = url.searchParams.get('code');
  if (!savedState || !verifier || !code || url.searchParams.get('state') !== savedState) {
    return fail(request, 'การเข้าสู่ระบบหมดเวลา ลองใหม่อีกครั้ง');
  }

  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: clientId(env),
      client_secret: clientSecret(env),
      redirect_uri: redirectUri(request),
      grant_type: 'authorization_code',
      code_verifier: verifier,
    }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    const reason = String(err.error || `http_${res.status}`).replace(/[^a-z0-9_]/gi, '').slice(0, 40);
    console.error('google token exchange failed:', res.status, reason, err.error_description || '');
    return fail(request, tokenError(reason));
  }
  const { id_token: idToken } = await res.json();

  // id_token ได้มาจาก Google โดยตรงผ่าน HTTPS จึงอ่านข้อมูลได้เลย แต่ยังตรวจค่าที่สำคัญ
  const claims = decodeJwt(idToken);
  const validIssuer = claims && (claims.iss === 'https://accounts.google.com' || claims.iss === 'accounts.google.com');
  if (!validIssuer || claims.aud !== clientId(env) || !claims.sub || claims.exp * 1000 < now()) {
    return fail(request, 'ข้อมูลจาก Google ไม่ถูกต้อง');
  }

  const userId = await findOrCreateGoogleUser(db, claims);
  if (appChallenge) {
    const loginCode = randomToken(32);
    await db.batch([
      db.prepare('DELETE FROM app_logins WHERE expires_at < ?').bind(now()),
      db.prepare('INSERT INTO app_logins (code_hash, user_id, challenge, expires_at) VALUES (?, ?, ?, ?)')
        .bind(await sha256url(loginCode), userId, appChallenge, now() + APP_CODE_MS),
    ]);
    return backToApp({ code: loginCode }, [stateCookie('', request, 0)]);
  }
  const token = await createSession(db, userId);
  return redirect('/?login=google', [...(await cookiesForLogin(db, request, token, userId)), stateCookie('', request, 0)]);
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
