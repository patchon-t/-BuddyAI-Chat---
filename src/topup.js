// เติมเหรียญบัดดี้ผ่านพร้อมเพย์
// 1) ผู้ใช้เลือกแพ็ก → ได้ QR พร้อมเพย์ตามยอดที่ต้องโอน
// 2) โอนเสร็จอัปโหลดรูปสลิป → ส่งให้บริการตรวจสลิป (SLIP_VERIFY_KEY) เช็กยอด ผู้รับ เวลา และเลขอ้างอิงซ้ำ
// 3) ผ่าน = เติมเหรียญ (และสิทธิ์ Amazing) ทันที / ตรวจอัตโนมัติไม่ได้ = รอแอดมินกดยืนยัน
import { newId, now } from './db.js';
import { getWallet, logCoins } from './economy.js';
import { promptPayTarget, qrSvg } from './donate.js';
import { getPerks, grantModelStmt, grantPerksStmt } from './perks.js';
import { premiumProviders } from './providers.js';
import { getSettings } from './settings.js';

const httpError = (status, message, code) => Object.assign(new Error(message), { status, code });
const HOUR = 60 * 60 * 1000;

export const TOPUP_PACKS = [
  { id: 'p100', coins: 100, price: 49 },
  { id: 'p200', coins: 200, price: 99, modelDays: 7 },   // แถมโมเดลที่ดีขึ้น 7 วัน
  { id: 'p400', coins: 400, price: 199, perkDays: 14 },
  { id: 'p800', coins: 800, price: 349, perkDays: 28 },
];
export const FIRST_DISCOUNT = 0.5;       // ซื้อครั้งแรกลด 50%
const ORDER_TTL = 24 * HOUR;             // ส่งสลิปได้ภายใน 24 ชม. หลังสร้างรายการ
const ORDERS_PER_DAY = 15;               // กันสร้างรายการรัวๆ
const SLIP_EARLY_MS = 2 * 60 * 1000;     // เผื่อนาฬิกาธนาคารต่างกันเล็กน้อย
const SLIP_MAX_BYTES = 1.5 * 1024 * 1024;
const DEFAULT_VERIFY_URL = 'https://developer.easyslip.com/api/v1/verify';

const baht = (satang) => (satang / 100).toLocaleString('en-US', { minimumFractionDigits: satang % 100 ? 2 : 0, maximumFractionDigits: 2 });

export function topupConfig(env) {
  if (!promptPayTarget(env)) return null;
  return { mode: env.SLIP_VERIFY_KEY ? 'auto' : 'manual', premiumModel: premiumConfigured(env) };
}

export function premiumConfigured(env) {
  return premiumProviders(env).length > 0;
}

// วันใช้โมเดลพิเศษที่แพ็กนี้ให้: ทุกแพ็กที่จ่ายเงินได้อย่างน้อย paidModelDays วัน (แอดมินตั้งได้ 0 = ใช้ตามแพ็กเดิม)
// แพ็กที่มีสิทธิ์ Amazing ได้โมเดลพิเศษอยู่แล้วตลอดช่วงสิทธิ์
export function packModelDays(p, paidModelDays = 0) {
  const base = p.modelDays || 0;
  if ((p.perkDays || 0) >= paidModelDays) return base;
  return Math.max(base, paidModelDays);
}

function packView(p, first, paidModelDays) {
  const amount = Math.round(p.price * 100 * (first ? 1 - FIRST_DISCOUNT : 1));
  return { id: p.id, coins: p.coins, price: p.price, pay: amount / 100, perkDays: p.perkDays || 0, modelDays: packModelDays(p, paidModelDays) };
}

function orderView(o) {
  return {
    id: o.id, pack: o.pack, coins: o.coins, amount: o.amount / 100, firstDiscount: !!o.first_discount,
    status: o.status, note: o.note, createdAt: o.created_at, paidAt: o.paid_at || null,
    expiresAt: o.created_at + ORDER_TTL,
  };
}

// ส่วนลดครั้งแรก: ยังไม่เคยมีรายการที่จ่ายแล้วหรือกำลังรอตรวจ
async function firstEligible(db, userId) {
  const r = await db
    .prepare("SELECT 1 FROM topup_orders WHERE user_id = ? AND status IN ('paid', 'review') LIMIT 1")
    .bind(userId)
    .first();
  return !r;
}

async function expireOld(db, userId) {
  await db
    .prepare("UPDATE topup_orders SET status = 'expired' WHERE user_id = ? AND status = 'pending' AND created_at < ?")
    .bind(userId, now() - ORDER_TTL)
    .run();
}

export async function topupInfo(db, env, userId) {
  const cfg = topupConfig(env);
  if (!cfg) return { enabled: false };
  const settings = await getSettings(db);
  await expireOld(db, userId);
  const first = await firstEligible(db, userId);
  const { results } = await db
    .prepare('SELECT * FROM topup_orders WHERE user_id = ? ORDER BY created_at DESC LIMIT 12')
    .bind(userId)
    .all();
  const pending = results.find((o) => o.status === 'pending');
  return {
    enabled: true,
    mode: cfg.mode,
    premiumModel: cfg.premiumModel,
    firstDiscount: first,
    discountPercent: Math.round(FIRST_DISCOUNT * 100),
    packs: TOPUP_PACKS.map((p) => packView(p, first, cfg.premiumModel ? (settings.paidModelDays || 0) : 0)),
    pending: pending ? orderView(pending) : null,
    orders: results.filter((o) => o.status !== 'expired' || o.trans_ref).map(orderView),
    perks: await getPerks(db, userId),
  };
}

export async function createOrder(db, env, user, body) {
  if (!topupConfig(env)) throw httpError(404, 'ยังไม่เปิดระบบเติมเหรียญ');
  if (body.guardian !== true) throw httpError(400, 'ต้องยืนยันก่อนว่าได้รับอนุญาตจากผู้ปกครองแล้ว (ถ้าอายุต่ำกว่า 18 ปี)');
  const pack = TOPUP_PACKS.find((p) => p.id === body.pack);
  if (!pack) throw httpError(400, 'ไม่มีแพ็กนี้');
  const { n } = await db
    .prepare('SELECT COUNT(*) AS n FROM topup_orders WHERE user_id = ? AND created_at > ?')
    .bind(user.id, now() - 24 * HOUR)
    .first();
  if (n >= ORDERS_PER_DAY) throw httpError(429, 'สร้างรายการเติมเหรียญวันนี้ครบแล้ว ใช้รายการเดิมหรือรอพรุ่งนี้นะ');
  const first = await firstEligible(db, user.id);
  const amount = Math.round(pack.price * 100 * (first ? 1 - FIRST_DISCOUNT : 1));
  const id = newId();
  // มีรายการรอโอนได้ทีละ 1 รายการ: รายการเก่าที่ยังไม่โอนถูกยกเลิก
  await db.batch([
    db.prepare("UPDATE topup_orders SET status = 'expired' WHERE user_id = ? AND status = 'pending'").bind(user.id),
    db.prepare('INSERT INTO topup_orders (id, user_id, pack, coins, amount, first_discount, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(id, user.id, pack.id, pack.coins, amount, first ? 1 : 0, 'pending', now()),
  ]);
  return orderView(await loadOrder(db, id));
}

async function loadOrder(db, id) {
  return db.prepare('SELECT * FROM topup_orders WHERE id = ?').bind(id).first();
}

async function ownOrder(db, user, id) {
  const o = await loadOrder(db, id);
  if (!o || o.user_id !== user.id) throw httpError(404, 'ไม่พบรายการนี้');
  return o;
}

export async function orderQr(db, env, user, id) {
  const o = await ownOrder(db, user, id);
  const target = promptPayTarget(env);
  if (!target) throw httpError(404, 'ยังไม่เปิดระบบเติมเหรียญ');
  return qrSvg(target, o.amount / 100);
}

export async function cancelOrder(db, user, id) {
  const o = await ownOrder(db, user, id);
  if (o.status !== 'pending') throw httpError(409, 'ยกเลิกรายการนี้ไม่ได้แล้ว');
  await db.prepare("UPDATE topup_orders SET status = 'expired' WHERE id = ? AND status = 'pending'").bind(id).run();
}

/* ---------- ตรวจสลิป ---------- */

function decodeSlip(dataUrl) {
  const m = String(dataUrl || '').match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!m) throw httpError(400, 'อัปโหลดได้เฉพาะรูปสลิป (JPG, PNG หรือ WebP)');
  const size = Math.floor((m[2].length * 3) / 4);
  if (size > SLIP_MAX_BYTES) throw httpError(400, 'รูปสลิปใหญ่เกินไป');
  return { mime: m[1], b64: m[2] };
}

// แปลงผลจากบริการตรวจสลิป (รูปแบบ EasySlip) ให้เป็นค่าที่ใช้ต่อ — อ่านแบบเผื่อชื่อช่องต่างกันเล็กน้อย
export function readSlipResult(j) {
  const d = j?.data || j || {};
  const amt = typeof d.amount === 'object' ? (d.amount?.amount ?? d.amount?.local?.amount) : d.amount;
  const rec = d.receiver || {};
  const acc = rec.account || {};
  return {
    transRef: String(d.transRef || d.transactionId || d.ref || '').trim(),
    amount: Number(amt),
    date: Date.parse(d.date || d.transDate || d.transTimestamp || ''),
    receiverAccounts: [acc.proxy?.account, acc.bank?.account, rec.proxy?.account, rec.account?.value, rec.accountNumber]
      .filter((x) => typeof x === 'string' && x),
    receiverNames: [acc.name?.th, acc.name?.en, rec.displayName, rec.name]
      .filter((x) => typeof x === 'string' && x),
  };
}

const normName = (s) => String(s || '').toLowerCase()
  .replace(/^(นาย|นางสาว|น\.ส\.|นาง|mr\.?|mrs\.?|ms\.?|miss)\s*/i, '').replace(/[\s.]/g, '');

// เทียบผู้รับในสลิปกับพร้อมเพย์ของเว็บ: 'ok' | 'no' | 'unknown'
export function receiverCheck(env, slip) {
  const own = [String(env.PROMPTPAY_ID || ''), String(env.TOPUP_RECEIVER_ACCOUNT || '')]
    .map((s) => s.replace(/\D/g, '')).filter((s) => s.length >= 4);
  let seen = false;
  for (const a of slip.receiverAccounts) {
    const digits = a.replace(/\D/g, '');
    if (digits.length < 3) continue;
    seen = true;
    if (own.some((o) => o.slice(-Math.min(4, digits.length)) === digits.slice(-Math.min(4, digits.length)))) return 'ok';
  }
  const firstWord = String(env.TOPUP_RECEIVER_NAME || '').trim().split(/\s+/)
    .filter((w) => w && !/^(นาย|นาง|นางสาว|mr\.?|mrs\.?|ms\.?|miss)$/i.test(w))[0];
  const want = normName(firstWord || '');
  if (want) {
    for (const n of slip.receiverNames) {
      seen = true;
      if (normName(n).includes(want)) return 'ok';
    }
  }
  return seen ? 'no' : 'unknown';
}

async function callVerify(env, slip) {
  const bytes = Uint8Array.from(atob(slip.b64), (c) => c.charCodeAt(0));
  const form = new FormData();
  form.append('file', new Blob([bytes], { type: slip.mime }), 'slip.' + slip.mime.split('/')[1]);
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 20000);
  try {
    const res = await fetch(env.SLIP_VERIFY_URL || DEFAULT_VERIFY_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.SLIP_VERIFY_KEY}` },
      body: form,
      signal: ctl.signal,
    });
    const j = await res.json().catch(() => ({}));
    return { ok: res.ok && (j.status === undefined || j.status === 200), status: res.status, body: j };
  } catch (e) {
    return { ok: false, status: 0, body: { message: e.name === 'AbortError' ? 'timeout' : 'network' } };
  } finally {
    clearTimeout(timer);
  }
}

// สลิปที่อ่านไม่ได้ = ผู้ใช้ส่งรูปผิด / อย่างอื่น (โควตาหมด key ผิด ล่ม) = ส่งให้แอดมินตรวจแทน
const SLIP_BAD = /invalid_payload|invalid_image|image_size_too_large|qrcode_not_found|slip_not_found|invalid_slip/i;

async function toReview(db, o, slip, note) {
  await db
    .prepare("UPDATE topup_orders SET status = 'review', slip = ?, note = ? WHERE id = ? AND status = 'pending'")
    .bind(`data:${slip.mime};base64,${slip.b64}`, note.slice(0, 200), o.id)
    .run();
}

export async function submitSlip(db, env, user, id, dataUrl) {
  if (!topupConfig(env)) throw httpError(404, 'ยังไม่เปิดระบบเติมเหรียญ');
  const o = await ownOrder(db, user, id);
  if (o.status === 'paid') throw httpError(409, 'รายการนี้เติมเหรียญไปแล้ว');
  if (o.status === 'review') throw httpError(409, 'ส่งสลิปแล้ว กำลังรอแอดมินตรวจ');
  if (o.status !== 'pending' || o.created_at < now() - ORDER_TTL) throw httpError(410, 'รายการนี้หมดอายุแล้ว สร้างรายการใหม่ได้เลย');
  const slip = decodeSlip(dataUrl);

  // ไม่มีบริการตรวจสลิป: เก็บสลิปไว้ให้แอดมินกดยืนยันเอง
  if (!env.SLIP_VERIFY_KEY) {
    await toReview(db, o, slip, 'รอแอดมินตรวจสลิป');
    return { result: 'review', order: orderView(await loadOrder(db, id)) };
  }

  const r = await callVerify(env, slip);
  if (!r.ok) {
    const msg = String(r.body?.message || r.body?.error || '');
    if (SLIP_BAD.test(msg)) throw httpError(400, 'อ่านสลิปไม่ได้ ใช้รูปสลิปจากแอปธนาคารที่เห็น QR ชัดๆ แล้วลองใหม่', 'slip_unreadable');
    if (/duplicate/i.test(msg)) throw httpError(409, 'สลิปนี้ถูกใช้ไปแล้ว', 'slip_used');
    console.error('slip verify failed', r.status, msg);
    await toReview(db, o, slip, 'ระบบตรวจสลิปอัตโนมัติไม่ตอบ รอแอดมินตรวจ');
    return { result: 'review', order: orderView(await loadOrder(db, id)) };
  }

  const s = readSlipResult(r.body);
  if (!s.transRef) {
    await toReview(db, o, slip, 'อ่านเลขอ้างอิงในสลิปไม่ได้ รอแอดมินตรวจ');
    return { result: 'review', order: orderView(await loadOrder(db, id)) };
  }
  const used = await db.prepare('SELECT 1 FROM topup_orders WHERE trans_ref = ?').bind(s.transRef).first();
  if (used) throw httpError(409, 'สลิปนี้ถูกใช้ไปแล้ว', 'slip_used');
  if (Number.isFinite(s.date) && s.date < o.created_at - SLIP_EARLY_MS) {
    throw httpError(400, 'สลิปนี้โอนก่อนสร้างรายการ ต้องโอนตาม QR ของรายการนี้', 'slip_old');
  }
  // ผู้รับไม่ตรงหรือยืนยันไม่ได้: ไม่ปฏิเสธทันที (ธนาคารบางแห่งปิดเลขบัญชีบางส่วน) ให้แอดมินดูอีกที
  const who = receiverCheck(env, s);
  const paid = Math.round(s.amount * 100);
  if (paid < o.amount) {
    throw httpError(400, `ยอดในสลิป ${baht(paid)} บาท น้อยกว่ายอดที่ต้องโอน ${baht(o.amount)} บาท`, 'slip_amount');
  }
  if (paid > o.amount || who !== 'ok') {
    await toReview(db, o, slip, paid > o.amount
      ? `โอนมา ${baht(paid)} บาท มากกว่ายอด ${baht(o.amount)} บาท รอแอดมินตรวจ`
      : who === 'no' ? 'ผู้รับเงินในสลิปไม่ตรงกับพร้อมเพย์ของเว็บ รอแอดมินตรวจ' : 'ยืนยันผู้รับเงินอัตโนมัติไม่ได้ รอแอดมินตรวจ');
    // จองเลขอ้างอิงไว้ไม่ให้สลิปเดิมถูกใช้กับรายการอื่น
    await db.prepare('UPDATE topup_orders SET trans_ref = ? WHERE id = ?').bind(s.transRef, o.id).run().catch(() => {});
    return { result: 'review', order: orderView(await loadOrder(db, id)) };
  }
  await creditOrder(db, o, s.transRef, 'auto');
  return { result: 'paid', order: orderView(await loadOrder(db, id)), wallet: await getWallet(db, user.id), perks: await getPerks(db, user.id) };
}

// จ่ายสำเร็จ: ล็อกรายการก่อน (กันเติมซ้ำ) แล้วค่อยเติมเหรียญ + สิทธิ์
async function creditOrder(db, o, transRef, by) {
  let claim;
  try {
    claim = await db
      .prepare("UPDATE topup_orders SET status = 'paid', trans_ref = COALESCE(?, trans_ref), paid_at = ?, slip = '', note = ? WHERE id = ? AND status IN ('pending', 'review')")
      .bind(transRef, now(), by === 'auto' ? 'ตรวจสลิปผ่านอัตโนมัติ' : by === 'test' ? 'ทดสอบโดยแอดมิน (ไม่ใช้เงินจริง)' : 'แอดมินยืนยันแล้ว', o.id)
      .run();
  } catch (e) {
    if (/UNIQUE/i.test(String(e.message))) throw httpError(409, 'สลิปนี้ถูกใช้ไปแล้ว', 'slip_used');
    throw e;
  }
  if (!claim.meta?.changes) throw httpError(409, 'รายการนี้ถูกดำเนินการไปแล้ว');
  const pack = TOPUP_PACKS.find((p) => p.id === o.pack);
  const stmts = [
    db.prepare(`INSERT INTO wallets (user_id, coins, checkin_day, streak) VALUES (?, ?, '', 0)
                ON CONFLICT(user_id) DO UPDATE SET coins = coins + excluded.coins`).bind(o.user_id, o.coins),
  ];
  if (pack?.perkDays) stmts.push(grantPerksStmt(db, o.user_id, pack.perkDays));
  const modelDays = pack ? packModelDays(pack, (await getSettings(db)).paidModelDays || 0) : 0;
  if (modelDays) stmts.push(grantModelStmt(db, o.user_id, modelDays));
  try {
    await db.batch(stmts);
  } catch (e) {
    await db.prepare("UPDATE topup_orders SET status = ?, paid_at = NULL WHERE id = ?").bind(o.status, o.id).run();
    throw e;
  }
  await logCoins(db, o.user_id, o.coins, `${by === 'test' ? '[ทดสอบ] ' : ''}เติมเหรียญ ${o.coins} เหรียญ (${baht(o.amount)} บาท)`);
}

/* ---------- แอดมิน ---------- */

export async function adminTopups(db, status) {
  const st = ['review', 'paid', 'rejected', 'pending'].includes(status) ? status : 'review';
  const { results } = await db
    .prepare(`SELECT o.*, u.username FROM topup_orders o JOIN users u ON u.id = o.user_id WHERE o.status = ? ORDER BY o.created_at DESC LIMIT 50`)
    .bind(st)
    .all();
  return results.map((o) => ({ ...orderView(o), username: o.username, slip: o.slip || null, transRef: o.trans_ref || '' }));
}

export async function adminDecide(db, id, action, note) {
  const o = await loadOrder(db, id);
  if (!o) throw httpError(404, 'ไม่พบรายการนี้');
  if (o.status !== 'review') throw httpError(409, 'รายการนี้ไม่ได้รอตรวจแล้ว');
  if (action === 'approve') {
    await creditOrder(db, o, null, 'admin');
  } else if (action === 'reject') {
    await db
      .prepare("UPDATE topup_orders SET status = 'rejected', slip = '', note = ? WHERE id = ? AND status = 'review'")
      .bind(String(note || 'สลิปไม่ถูกต้อง').slice(0, 200), id)
      .run();
  } else {
    throw httpError(400, 'คำสั่งไม่ถูกต้อง');
  }
  return orderView(await loadOrder(db, id));
}

/* ---------- เครื่องมือทดสอบของแอดมิน ---------- */

// จ่ายรายการของตัวเองแบบทดสอบ (ไม่ใช้เงินจริง) เพื่อดูว่าเหรียญ + สิทธิ์เข้าครบไหม
export async function testPayOrder(db, user, id) {
  const o = await ownOrder(db, user, id);
  if (o.status !== 'pending' && o.status !== 'review') throw httpError(409, 'รายการนี้ดำเนินการไปแล้ว');
  await creditOrder(db, o, null, 'test');
  return { result: 'paid', test: true, order: orderView(await loadOrder(db, id)), wallet: await getWallet(db, user.id), perks: await getPerks(db, user.id) };
}

// ทดสอบบริการตรวจสลิป: ส่งรูปสลิปไปตรวจแล้วคืนผลดิบ ไม่เติมเหรียญ ไม่บันทึกอะไร
export async function testSlip(db, env, dataUrl) {
  const out = {
    configured: !!env.SLIP_VERIFY_KEY,
    url: env.SLIP_VERIFY_URL || DEFAULT_VERIFY_URL,
    promptpay: !!promptPayTarget(env),
    receiverName: !!env.TOPUP_RECEIVER_NAME,
    receiverAccount: !!env.TOPUP_RECEIVER_ACCOUNT,
  };
  if (!out.configured) return { ...out, ok: false, verdict: 'ยังไม่ได้ตั้ง SLIP_VERIFY_KEY ใน Cloudflare (ตอนนี้สลิปทุกใบจะไปรอแอดมินตรวจ)' };
  const slip = decodeSlip(dataUrl);
  const r = await callVerify(env, slip);
  const msg = String(r.body?.message || r.body?.error || '');
  out.httpStatus = r.status;
  out.ok = r.ok;
  out.message = msg;
  if (!r.ok) {
    out.verdict = r.status === 401 || r.status === 403 || /unauthorized|access_denied|application/i.test(msg)
      ? 'คีย์ไม่ถูกต้องหรือแอปในบริการตรวจสลิปยังไม่เปิดใช้'
      : /quota/i.test(msg) ? 'โควตาตรวจสลิปของเดือนนี้หมดแล้ว'
      : SLIP_BAD.test(msg) ? 'เชื่อมต่อได้ แต่อ่านรูปนี้ไม่ได้ (ลองรูปสลิปจริงจากแอปธนาคาร)'
      : r.status === 0 ? 'ติดต่อบริการตรวจสลิปไม่ได้ (เช็ก SLIP_VERIFY_URL)'
      : 'บริการตรวจสลิปตอบกลับเป็นข้อผิดพลาด';
    return out;
  }
  const s = readSlipResult(r.body);
  const used = s.transRef ? !!(await db.prepare('SELECT 1 FROM topup_orders WHERE trans_ref = ?').bind(s.transRef).first()) : false;
  out.slip = {
    transRef: s.transRef, amount: s.amount, date: Number.isFinite(s.date) ? s.date : null,
    receiverAccounts: s.receiverAccounts, receiverNames: s.receiverNames,
  };
  out.receiver = receiverCheck(env, s);
  out.used = used;
  out.verdict = !s.transRef ? 'เชื่อมต่อได้ แต่อ่านเลขอ้างอิงไม่ได้ (รูปแบบข้อมูลอาจไม่ตรง)'
    : out.receiver === 'ok' ? 'ใช้งานได้ ผู้รับตรงกับพร้อมเพย์ของเว็บ'
    : out.receiver === 'no' ? 'ใช้งานได้ แต่ผู้รับในสลิปนี้ไม่ตรงกับพร้อมเพย์ของเว็บ (สลิปแบบนี้จะไปรอแอดมินตรวจ)'
    : 'ใช้งานได้ แต่ยืนยันผู้รับไม่ได้ ลองตั้ง TOPUP_RECEIVER_NAME';
  return out;
}
