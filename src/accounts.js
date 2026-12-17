// หลายบัญชีในเครื่องเดียว: session ของบัญชีอื่นที่เคยเข้าไว้เก็บในคุกกี้ HttpOnly อีกตัว (bai_accounts)
// หน้าเว็บอ่าน token ไม่ได้ สลับบัญชีผ่าน API เท่านั้น
import { readToken, sessionCookie, clearCookie, tokenUser, dropSession } from './auth.js';

export const MAX_ACCOUNTS = 5;            // รวมบัญชีที่ใช้อยู่
const STASH = 'bai_accounts';
const DAYS = 30;
const TOKEN_RE = /^[A-Za-z0-9_-]{20,100}$/;

const httpError = (status, message) => Object.assign(new Error(message), { status });

function secure(request) {
  return new URL(request.url).protocol === 'https:' ? '; Secure' : '';
}

export function readStash(request) {
  const m = (request.headers.get('Cookie') || '').match(new RegExp(`(?:^|;\\s*)${STASH}=([^;]*)`));
  if (!m) return [];
  return [...new Set(m[1].split('.').filter((t) => TOKEN_RE.test(t)))].slice(0, MAX_ACCOUNTS);
}

export function stashCookie(tokens, request) {
  const list = [...new Set(tokens.filter((t) => TOKEN_RE.test(t)))].slice(0, MAX_ACCOUNTS - 1);
  return list.length
    ? `${STASH}=${list.join('.')}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${DAYS * 86400}${secure(request)}`
    : `${STASH}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure(request)}`;
}

// บัญชีทั้งหมดที่ใช้ได้ (session ยังไม่หมดอายุ) พร้อม token ที่ทำความสะอาดแล้ว
async function resolve(db, request) {
  const cur = readToken(request);
  const curUser = cur ? await tokenUser(db, cur) : null;
  const others = [];
  const seen = new Set(curUser ? [curUser.id] : []);
  for (const t of readStash(request)) {
    if (t === cur) continue;
    const u = await tokenUser(db, t);
    if (!u || seen.has(u.id)) continue;
    seen.add(u.id);
    others.push({ token: t, user: u });
  }
  return { cur: curUser ? { token: cur, user: curUser } : null, others };
}

// id ของทุกบัญชีที่เคยเข้าไว้ในเครื่องนี้ (ใช้กันเชิญตัวเอง / ปั๊มยอดคนคุยด้วยบัญชีสำรองในเครื่องเดียวกัน)
export async function deviceUserIds(db, request) {
  const { cur, others } = await resolve(db, request);
  return new Set([...(cur ? [cur.user.id] : []), ...others.map((o) => o.user.id)]);
}

const view = (u, current) => ({
  username: u.username, displayName: u.public_name || u.display_name, emoji: u.emoji || '🙂',
  avatarUrl: u.avatar ? `/api/images/${u.avatar}` : null, current,
});

export async function listAccounts(db, request) {
  const { cur, others } = await resolve(db, request);
  const accounts = [...(cur ? [view(cur.user, true)] : []), ...others.map((o) => view(o.user, false))];
  return { accounts, max: MAX_ACCOUNTS, cookies: [stashCookie(others.map((o) => o.token), request)] };
}

// เข้าสู่ระบบบัญชีใหม่: บัญชีเดิมที่ยังใช้อยู่ย้ายไปเก็บไว้สลับกลับได้
export async function cookiesForLogin(db, request, newToken, newUserId) {
  const { cur, others } = await resolve(db, request);
  const keep = [...(cur && cur.user.id !== newUserId ? [cur] : []), ...others.filter((o) => o.user.id !== newUserId)];
  return [sessionCookie(newToken, request), stashCookie(keep.map((o) => o.token), request)];
}

// "เพิ่มบัญชี": เก็บบัญชีปัจจุบันไว้ แล้วเปิดหน้าเข้าสู่ระบบใหม่
export async function addAccount(db, request) {
  const { cur, others } = await resolve(db, request);
  if (!cur) throw httpError(400, 'ยังไม่ได้เข้าสู่ระบบ');
  if (others.length + 1 >= MAX_ACCOUNTS) throw httpError(400, `เข้าไว้ได้สูงสุด ${MAX_ACCOUNTS} บัญชี ลบบัญชีที่ไม่ใช้ออกก่อนนะ`);
  return [clearCookie(request), stashCookie([cur.token, ...others.map((o) => o.token)], request)];
}

export async function switchAccount(db, request, username) {
  const { cur, others } = await resolve(db, request);
  const target = others.find((o) => o.user.username.toLowerCase() === String(username || '').toLowerCase());
  if (!target) throw httpError(404, 'ไม่พบบัญชีนี้ในเครื่อง ลองเข้าสู่ระบบใหม่');
  const rest = [...(cur ? [cur] : []), ...others.filter((o) => o !== target)];
  return { userId: target.user.id, cookies: [sessionCookie(target.token, request), stashCookie(rest.map((o) => o.token), request)] };
}

// เอาบัญชีที่เก็บไว้ออกจากเครื่อง (ออกจากระบบบัญชีนั้น)
export async function removeAccount(db, request, username) {
  const { others } = await resolve(db, request);
  const target = others.find((o) => o.user.username.toLowerCase() === String(username || '').toLowerCase());
  if (target) await dropSession(db, target.token);
  return [stashCookie(others.filter((o) => o !== target).map((o) => o.token), request)];
}

// ออกจากระบบ: บัญชีปัจจุบันออก ถ้ามีบัญชีอื่นในเครื่อง สลับไปบัญชีถัดไปให้เลย (all = ออกทุกบัญชี)
export async function logoutCookies(db, request, all) {
  const { cur, others } = await resolve(db, request);
  if (cur) await dropSession(db, cur.token);
  if (all) {
    for (const o of others) await dropSession(db, o.token);
    return { next: null, cookies: [clearCookie(request), stashCookie([], request)] };
  }
  const [next, ...rest] = others;
  if (!next) return { next: null, cookies: [clearCookie(request), stashCookie([], request)] };
  return { next: next.user.id, cookies: [sessionCookie(next.token, request), stashCookie(rest.map((o) => o.token), request)] };
}

export function jsonWithCookies(data, cookies, status = 200) {
  const headers = new Headers({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  for (const c of cookies) headers.append('Set-Cookie', c);
  return new Response(JSON.stringify(data), { status, headers });
}
