// รับบริจาคผ่านพร้อมเพย์: สร้าง QR ตามมาตรฐาน EMVCo/Thai QR Payment
// เปิดใช้เมื่อแอดมินตั้งค่า PROMPTPAY_ID (เบอร์โทร 10 หลัก หรือ e-Wallet ID 15 หลัก) ใน Cloudflare
import qrcode from 'qrcode-generator';

const httpError = (status, message) => Object.assign(new Error(message), { status });

export const DONATE_AMOUNTS = [20, 50, 100];
const MAX_AMOUNT = 10000;

// แปลงค่าที่ตั้งไว้ให้อยู่ในรูปแบบของพร้อมเพย์ (null = ไม่ได้ตั้งหรือรูปแบบผิด)
export function promptPayTarget(env) {
  const raw = String(env.PROMPTPAY_ID || '').replace(/[\s-]/g, '');
  if (/^0\d{9}$/.test(raw)) return { tag: '01', value: ('0066' + raw.slice(1)).padStart(13, '0') }; // เบอร์โทร
  if (/^\d{15}$/.test(raw)) return { tag: '03', value: raw };                                       // e-Wallet
  return null;
}

export function donateConfig(env) {
  return promptPayTarget(env) ? { amounts: DONATE_AMOUNTS, max: MAX_AMOUNT } : null;
}

const field = (id, value) => id + String(value.length).padStart(2, '0') + value;

// CRC-16/CCITT-FALSE ตามที่ Thai QR กำหนด
export function crc16(s) {
  let crc = 0xffff;
  for (let i = 0; i < s.length; i++) {
    crc ^= s.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

export function promptPayPayload(target, amount) {
  let p = field('00', '01') + field('01', amount ? '12' : '11');
  p += field('29', field('00', 'A000000677010111') + field(target.tag, target.value));
  p += field('58', 'TH') + field('53', '764') + (amount ? field('54', amount.toFixed(2)) : '');
  p += '6304';
  return p + crc16(p);
}

export function parseAmount(v) {
  if (v === undefined || v === null || v === '' || v === '0') return 0;
  if (!/^\d{1,5}(\.\d{1,2})?$/.test(String(v))) throw httpError(400, 'จำนวนเงินไม่ถูกต้อง');
  const n = Number(v);
  if (n < 1 || n > MAX_AMOUNT) throw httpError(400, `จำนวนเงินต้องอยู่ระหว่าง 1–${MAX_AMOUNT.toLocaleString()} บาท`);
  return n;
}

// คืนรูป QR เป็น SVG (สีดำบนพื้นขาว เพื่อให้แอปธนาคารสแกนได้แน่นอน)
export function qrSvg(target, amount) {
  const qr = qrcode(0, 'M');
  qr.addData(promptPayPayload(target, amount));
  qr.make();
  const n = qr.getModuleCount();
  const pad = 4;
  let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) d += `M${x + pad} ${y + pad}h1v1h-1z`;
  const size = n + pad * 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges"><rect width="${size}" height="${size}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}

export function donateQrSvg(env, amountParam) {
  const target = promptPayTarget(env);
  if (!target) throw httpError(404, 'ยังไม่เปิดรับบริจาค');
  return qrSvg(target, parseAmount(amountParam));
}
