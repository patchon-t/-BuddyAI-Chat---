// ดูโฆษณาแลกเหรียญ (Rewarded Ads)
// ใช้ได้ 2 แบบ:
//   - AdSense: ใช้โค้ด AdSense ตัวเดียวกับที่ใส่ไว้ในหน้าเว็บ ผ่าน Ad Placement API (adBreak แบบ reward)
//     เปิดด้วยตัวแปร ADS_REWARDED = "adsense" (ต้องมี ADS_PUBLISHER_ID ด้วย)
//   - Google Ad Manager: ใส่ ADS_REWARDED_UNIT เป็นรหัส ad unit แบบ Rewarded (เช่น /1234/buddy_rewarded)
// ผู้ใช้กดดูเอง → ขอ token จากเซิร์ฟเวอร์ → ดูจบแล้วส่ง token กลับมารับเหรียญ
// เว็บไม่มีระบบให้ Google ยืนยันกับเซิร์ฟเวอร์โดยตรง จึงกันโกงด้วย token ใช้ครั้งเดียว + ต้องรอเวลาขั้นต่ำ + จำกัดต่อวัน
import { newId, now } from './db.js';
import { addCoins, thaiDay } from './economy.js';

const httpError = (status, message) => Object.assign(new Error(message), { status });

// ดูครบ 5 ครั้งต่อวัน ได้ทั้งหมด 25 เหรียญ (ได้ทีละ 5 เหรียญทุกครั้งที่ดูจบ ไม่ต้องรอครบ 5 ครั้ง)
export const AD_REWARD = 5;         // เหรียญต่อการดู 1 ครั้ง
export const AD_DAILY_CAP = 5;      // ครั้งต่อวัน (นับเฉพาะที่รับเหรียญแล้ว) รีเซ็ตเที่ยงคืนเวลาไทย
export const MIN_WATCH_MS = 15000;  // ต้องผ่านไปอย่างน้อยเท่านี้หลังเริ่ม ถึงจะรับเหรียญได้
const TOKEN_TTL_MS = 30 * 60 * 1000;
const VERIFY_TTL_MS = 24 * 60 * 60 * 1000; // Google อาจแจ้งช้า จึงเก็บ token ของโฆษณาในแอปไว้นานกว่า ไม่งั้นดูจบแล้วแต่ไม่ได้เหรียญ

// ค่าที่หน้าเว็บต้องใช้ (null = ยังไม่ได้ตั้งค่า ปุ่มจะไม่แสดง)
export function adsConfig(env) {
  const publisher = String(env.ADS_PUBLISHER_ID || '').trim();
  if (!/^pub-\d{6,20}$/.test(publisher)) return null;
  const base = { publisher, reward: AD_REWARD, perDay: AD_DAILY_CAP };
  const unit = String(env.ADS_REWARDED_UNIT || '').trim();
  if (/^\/\d+(\/[\w.-]+)+$/.test(unit)) return { ...base, mode: 'gpt', unit };
  if (String(env.ADS_REWARDED || '').trim().toLowerCase() === 'adsense') return { ...base, mode: 'adsense' };
  return null;
}

// ไฟล์ ads.txt ที่ Google ใช้ยืนยันว่าเว็บนี้เป็นของเจ้าของบัญชีโฆษณา
// ใช้แค่ ADS_PUBLISHER_ID ก็พอ (ต้องมีตั้งแต่ตอนสมัคร AdSense ก่อนจะได้ ad unit)
export function adsTxt(env) {
  const publisher = String(env.ADS_PUBLISHER_ID || '').trim();
  if (!/^pub-\d{6,20}$/.test(publisher)) return null;
  return `google.com, ${publisher}, DIRECT, f08c47fec0942fa0\n`;
}

async function claimedToday(db, userId, day) {
  const r = await db
    .prepare('SELECT COUNT(*) AS n FROM ad_rewards WHERE user_id = ? AND day = ? AND claimed_at IS NOT NULL')
    .bind(userId, day)
    .first();
  return r?.n || 0;
}

export async function adStatus(db, userId) {
  const used = await claimedToday(db, userId, thaiDay());
  return { used, left: Math.max(0, AD_DAILY_CAP - used) };
}

// via = 'admob' เมื่อโฆษณาตัวนี้ต้องรอ Google ยืนยันก่อนถึงจะให้เหรียญ
export async function startAd(db, userId, via = '') {
  const day = thaiDay();
  if ((await claimedToday(db, userId, day)) >= AD_DAILY_CAP) {
    throw httpError(429, `วันนี้ดูโฆษณารับเหรียญครบ ${AD_DAILY_CAP} ครั้งแล้ว พรุ่งนี้มาใหม่นะ`);
  }
  // ล้าง token เก่าที่ไม่ได้ใช้ของผู้ใช้คนนี้
  await db
    .prepare("DELETE FROM ad_rewards WHERE user_id = ? AND claimed_at IS NULL AND started_at < CASE via WHEN 'admob' THEN ? ELSE ? END")
    .bind(userId, now() - VERIFY_TTL_MS, now() - TOKEN_TTL_MS)
    .run();
  const token = newId();
  await db
    .prepare('INSERT INTO ad_rewards (id, user_id, day, started_at, claimed_at, via) VALUES (?, ?, ?, ?, NULL, ?)')
    .bind(token, userId, day, now(), via)
    .run();
  return { token };
}

export async function claimAd(db, userId, token) {
  if (typeof token !== 'string' || !/^[a-f0-9]{24}$/.test(token)) throw httpError(400, 'ข้อมูลไม่ถูกต้อง');
  const row = await db.prepare('SELECT user_id, day, started_at, claimed_at, via FROM ad_rewards WHERE id = ?').bind(token).first();
  if (!row || row.user_id !== userId) throw httpError(404, 'ไม่พบรายการโฆษณานี้ ลองกดดูใหม่อีกครั้ง');
  // โฆษณาในแอป: เหรียญเข้าตอน Google ยืนยัน (grantVerifiedAd) ตรงนี้แค่บอกแอปว่าเข้าแล้วหรือยัง
  if (row.via === 'admob') {
    if (row.claimed_at) return { reward: AD_REWARD };
    throw Object.assign(httpError(425, 'กำลังรอ Google ยืนยันการดูโฆษณา เหรียญจะเข้าให้เองในอีกสักครู่'), { code: 'ad_pending' });
  }
  if (row.claimed_at) throw httpError(409, 'รับเหรียญจากโฆษณานี้ไปแล้ว');
  const t = now();
  if (t - row.started_at > TOKEN_TTL_MS) throw httpError(410, 'หมดเวลารับเหรียญแล้ว ลองกดดูใหม่อีกครั้ง');
  if (t - row.started_at < MIN_WATCH_MS) throw httpError(425, 'ดูโฆษณาให้จบก่อนนะ แล้วค่อยรับเหรียญ');
  if ((await claimedToday(db, userId, row.day)) >= AD_DAILY_CAP) {
    throw httpError(429, `วันนี้ดูโฆษณารับเหรียญครบ ${AD_DAILY_CAP} ครั้งแล้ว พรุ่งนี้มาใหม่นะ`);
  }
  if (!(await payOnce(db, userId, token))) throw httpError(409, 'รับเหรียญจากโฆษณานี้ไปแล้ว');
  return { reward: AD_REWARD };
}

// เคลมได้ครั้งเดียว: อัปเดตเฉพาะแถวที่ยังไม่ถูกเคลม
async function payOnce(db, userId, token) {
  const r = await db
    .prepare('UPDATE ad_rewards SET claimed_at = ? WHERE id = ? AND user_id = ? AND claimed_at IS NULL')
    .bind(now(), token, userId)
    .run();
  if (!r.meta?.changes) return false;
  await addCoins(db, userId, AD_REWARD, 'ดูโฆษณา');
  return true;
}

// Google ยืนยันแล้วว่าดูจบ (ตรวจลายเซ็นใน admob.js มาก่อนแล้ว) Google อาจเรียกซ้ำ จึงต้องให้เหรียญครั้งเดียวต่อ token
export async function grantVerifiedAd(db, token) {
  if (typeof token !== 'string' || !/^[a-f0-9]{24}$/.test(token)) return false;
  const row = await db.prepare("SELECT user_id, day, claimed_at FROM ad_rewards WHERE id = ? AND via = 'admob'").bind(token).first();
  if (!row || row.claimed_at || (await claimedToday(db, row.user_id, row.day)) >= AD_DAILY_CAP) return false;
  return payOnce(db, row.user_id, token);
}
