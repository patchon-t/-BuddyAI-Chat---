// โฆษณาแลกเหรียญในแอปมือถือ (Google AdMob แบบ Rewarded)
// แอปขอ token → โหลดโฆษณาโดยแนบ token ไว้ใน custom_data → ดูจบแล้ว Google เรียก /api/ads/ssv ของเราโดยตรง (SSV)
// เซิร์ฟเวอร์ตรวจลายเซ็นของ Google ก่อนให้เหรียญ แอปจึงโกหกว่าดูจบเองไม่ได้
//   ADMOB_REWARDED_UNIT = "ca-app-pub-xxx/yyy"  หน่วยโฆษณาจริง
//   ไม่ตั้ง = ใช้โฆษณาทดสอบของ Google (ไม่มีรายได้ และ Google ไม่เรียก SSV จึงให้เหรียญหลังรอครบเวลาเหมือนบนเว็บ)
//   "off" = ปิดโฆษณาในแอป
// แอปบอก App ID ที่ฝังมาตอนสร้าง (รุ่นเก่าไม่บอก) ถ้าไม่ใช่บัญชี AdMob เดียวกับหน่วยโฆษณาจริง จะได้โฆษณาทดสอบต่อไป
import { AD_DAILY_CAP, AD_REWARD, grantVerifiedAd } from './ads.js';

const TEST_UNIT = 'ca-app-pub-3940256099942544/5224354917'; // หน่วยทดสอบสาธารณะของ Google สำหรับ Android
const KEYS_URL = 'https://www.gstatic.com/admob/reward/verifier-keys.json';
const KEYS_TTL = 12 * 60 * 60 * 1000; // Google ให้เก็บคีย์ไว้ได้ไม่เกิน 24 ชม.
const KEYS_RETRY = 60 * 1000;

const accountOf = (id) => String(id || '').match(/^ca-app-pub-\d{10,20}(?=[~/])/)?.[0] || '';

function unitConfig(env) {
  const unit = String(env.ADMOB_REWARDED_UNIT || '').trim();
  if (unit.toLowerCase() === 'off') return null;
  const real = /^ca-app-pub-\d{10,20}\/\d{6,20}$/.test(unit) && unit !== TEST_UNIT;
  // ใส่ค่ามาแต่ผิดรูปแบบ: ปิดไว้ ดีกว่าเงียบๆ ไปใช้โฆษณาทดสอบ
  if (unit && !real && unit !== TEST_UNIT) return null;
  return { mode: 'admob', unit: real ? unit : TEST_UNIT, test: !real, reward: AD_REWARD, perDay: AD_DAILY_CAP };
}

// appId = App ID ที่ฝังในแอปที่ถามมา: ต้องเป็นบัญชีเดียวกับหน่วยจริง ไม่งั้นให้หน่วยทดสอบ ผู้เล่นรุ่นเก่าจึงยังดูและได้เหรียญเหมือนเดิม
export function admobConfig(env, appId) {
  const cfg = unitConfig(env);
  if (!cfg || cfg.test || accountOf(appId) === accountOf(cfg.unit)) return cfg;
  return { ...cfg, unit: TEST_UNIT, test: true };
}

// โฆษณาที่แอปกำลังจะเปิดเป็นหน่วยจริงไหม (ถ้าใช่ เหรียญต้องรอ Google ยืนยัน)
export function isRealUnit(env, unit) {
  const cfg = unitConfig(env);
  return !!cfg && !cfg.test && unit === cfg.unit;
}

let keyCache = null; // { at, keys: Map(keyId → CryptoKey) }
async function loadKeys() {
  const res = await fetch(KEYS_URL);
  if (!res.ok) throw new Error(`admob keys ${res.status}`);
  const keys = new Map();
  for (const k of (await res.json()).keys || []) {
    const der = Uint8Array.from(atob(k.base64), (c) => c.charCodeAt(0));
    keys.set(String(k.keyId), await crypto.subtle.importKey('spki', der, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']));
  }
  keyCache = { at: Date.now(), keys };
}
async function verifierKey(id) {
  const age = keyCache ? Date.now() - keyCache.at : Infinity;
  // คีย์หมุนเปลี่ยนได้: เจอเลขที่ไม่รู้จักให้โหลดใหม่ แต่ไม่ถี่เกินนาทีละครั้ง
  if (age > KEYS_TTL || (!keyCache.keys.has(id) && age > KEYS_RETRY)) await loadKeys();
  return keyCache.keys.get(id) || null;
}

const fromB64url = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

// ลายเซ็นของ Google เป็นแบบ DER ส่วน WebCrypto ใช้ r||s ยาว 64 ไบต์
export function derToRaw(der) {
  let i = 0;
  const need = (b) => { if (der[i++] !== b) throw new Error('bad der'); };
  need(0x30);
  if (der[i++] !== der.length - 2) throw new Error('bad der');
  const out = new Uint8Array(64);
  for (const end of [32, 64]) {
    need(0x02);
    const len = der[i++];
    let n = der.subarray(i, i + len);
    if (!len || n.length !== len) throw new Error('bad der');
    i += len;
    while (n.length > 1 && n[0] === 0) n = n.subarray(1);
    if (n.length > 32) throw new Error('bad der');
    out.set(n, end - n.length);
  }
  if (i !== der.length) throw new Error('bad der');
  return out;
}

// signature กับ key_id เป็นสองตัวสุดท้ายเสมอ ข้อความที่เซ็นคือทุกอย่างก่อน "&signature="
export async function verifySsv(search) {
  const query = search.replace(/^\?/, '');
  const cut = query.indexOf('&signature=');
  if (cut < 1) return null;
  const tail = new URLSearchParams(query.slice(cut + 1));
  if ([...tail.keys()].join() !== 'signature,key_id') return null;
  let sig;
  try { sig = derToRaw(fromB64url(tail.get('signature'))); } catch { return null; }
  const key = await verifierKey(tail.get('key_id'));
  if (!key) return null;
  const signed = query.slice(0, cut);
  const texts = [signed];
  try { const plain = decodeURIComponent(signed); if (plain !== signed) texts.push(plain); } catch { /* ใช้แบบดิบอย่างเดียว */ }
  for (const t of texts) {
    if (await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, sig, new TextEncoder().encode(t))) return new URLSearchParams(signed);
  }
  return null;
}

// GET /api/ads/ssv — Google เรียกเองหลังผู้ใช้ดูจบ (ไม่มีคุกกี้ เชื่อได้จากลายเซ็นเท่านั้น)
export async function handleSsv(db, env, url) {
  const params = await verifySsv(url.search);
  if (!params) return new Response('bad signature', { status: 403 });
  const cfg = unitConfig(env);
  // ลายเซ็นถูกแต่ไม่ใช่หน่วยโฆษณาของเรา หรือเป็นการกดทดสอบ URL ในหน้า AdMob: ตอบรับ แต่ไม่ให้เหรียญ
  if (cfg && !cfg.test && params.get('ad_unit') === cfg.unit.split('/')[1]) await grantVerifiedAd(db, params.get('custom_data'));
  return new Response('ok', { headers: { 'Cache-Control': 'no-store' } });
}
