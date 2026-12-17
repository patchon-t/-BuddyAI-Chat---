// ค่าที่แอดมินปรับเองได้จากหน้าเว็บ (ไม่ต้อง deploy ใหม่): รางวัลครีเอเตอร์ เชิญเพื่อน โมเดลพิเศษ และการตรวจบัดดี้
// เก็บเป็น JSON แถวเดียวในตาราง settings (key = 'rewards') ค่าที่ไม่ได้ตั้งใช้ค่าเริ่มต้นด้านล่าง

const httpError = (status, message) => Object.assign(new Error(message), { status });

export const DEFAULT_SETTINGS = {
  // รางวัลครีเอเตอร์ (แคมเปญใหม่) นับ "คน" = คนที่เปิดแชทใหม่คุยกับบัดดี้ (ไม่ซ้ำ ไม่นับผู้ปั้น)
  // รางวัลต้อนรับ: มีคนคุยครบกี่คน → ได้กี่เหรียญ (จ่ายครั้งเดียวต่อขั้น)
  creatorBonuses: [{ people: 50, coins: 50 }],
  // อัตราปกติ: ทุก ๆ creatorRatePeople คน ได้ creatorRateCoins เหรียญ (3 คน = 1 เหรียญ → 300 คน = 100 เหรียญ, 0 = ปิด)
  creatorRatePeople: 3,
  creatorRateCoins: 1,
  // โปรช่วงแรก: คนที่เข้ามาคุยในช่วงโปร นับคนละกี่เหรียญ (แทนอัตราปกติ, 0 = ปิดโปร)
  creatorPromoCoins: 1,
  creatorPromoDays: 30,      // โปรยาวกี่วัน
  creatorPromoStart: 0,      // วันเริ่มโปร (เวลา ms) 0 = เริ่มตอนแคมเปญเปิดใช้ครั้งแรก
  // จ่ายเข้ากระเป๋าผู้ปั้นเมื่อสะสมครบกี่เหรียญ (กันประวัติเหรียญรก)
  creatorPayoutMin: 10,
  // เชิญเพื่อน: ได้ทั้งคนเชิญและคนถูกเชิญ
  inviteReward: 50,
  inviteActiveMessages: 5,   // คนเชิญได้เหรียญเมื่อเพื่อนคุยครบกี่ข้อความ (0 = ได้ทันที)
  inviteWindowDays: 7,       // บัญชีที่สมัครไม่เกินกี่วันถึงใส่รหัสเชิญได้
  inviteDailyMax: 10,        // คนเชิญได้รางวัลสูงสุดกี่คนต่อวัน
  // โมเดลพิเศษ: คนที่ไม่มีสิทธิ์จ่ายเงิน ใช้เหรียญต่อคำตอบ (0 = ปิด ให้ใช้เฉพาะคนจ่ายเงิน)
  specialCost: 3,
  // เติมเงินแพ็กไหนก็ได้ ได้ใช้โมเดลพิเศษฟรีอย่างน้อยกี่วัน (0 = ใช้ตามแพ็กเดิม)
  paidModelDays: 7,
  // บัดดี้ที่ยังไม่ผ่านการตรวจของแอดมิน ขึ้นลานบัดดี้ให้คนอื่นคุยได้เลยไหม (1 = ได้, 0 = เห็นแค่ผู้ปั้นจนกว่าจะผ่าน)
  unreviewedPublic: 1,
};

const LIMITS = {
  creatorRatePeople: [0, 100000],
  creatorRateCoins: [0, 100000],
  creatorPromoCoins: [0, 1000],
  creatorPromoDays: [0, 365],
  creatorPromoStart: [0, 4102444800000],
  creatorPayoutMin: [1, 10000],
  inviteReward: [0, 10000],
  inviteActiveMessages: [0, 500],
  inviteWindowDays: [1, 365],
  inviteDailyMax: [0, 1000],
  specialCost: [0, 1000],
  paidModelDays: [0, 365],
  unreviewedPublic: [0, 1],
};

let cache = null;
let cacheAt = 0;
const TTL = 30 * 1000;

export async function getSettings(db) {
  if (cache && Date.now() - cacheAt < TTL) return cache;
  const row = await db.prepare("SELECT value FROM settings WHERE key = 'rewards'").first();
  let saved = {};
  try { saved = row ? JSON.parse(row.value) : {}; } catch { saved = {}; }
  // ขั้นรางวัลแบบเดิม (100/500/1000 คน) เลิกใช้แล้ว ไม่ให้ค่าที่บันทึกไว้ทับรางวัลต้อนรับแบบใหม่
  delete saved.creatorMilestones;
  cache = { ...DEFAULT_SETTINGS, ...saved };
  cacheAt = Date.now();
  return cache;
}

// แปลงข้อความ "100:50, 500:150" เป็นรายการขั้นรางวัล
export function parseMilestones(input) {
  const list = Array.isArray(input)
    ? input
    : String(input || '').split(/[,\n]/).map((s) => s.trim()).filter(Boolean).map((s) => {
      const m = s.match(/^(\d+)\s*[:=]\s*(\d+)$/);
      if (!m) throw httpError(400, `รูปแบบขั้นรางวัลไม่ถูกต้อง: "${s}" (ใช้ คน:เหรียญ เช่น 100:50)`);
      return { people: Number(m[1]), coins: Number(m[2]) };
    });
  const out = list
    .map((x) => ({ people: Math.round(Number(x.people)), coins: Math.round(Number(x.coins)) }))
    .filter((x) => x.people >= 1 && x.people <= 10000000 && x.coins >= 1 && x.coins <= 100000);
  if (out.length > 10) throw httpError(400, 'ตั้งขั้นรางวัลได้สูงสุด 10 ขั้น');
  const seen = new Set();
  return out.sort((a, b) => a.people - b.people).filter((x) => !seen.has(x.people) && seen.add(x.people));
}

export async function saveSettings(db, body) {
  const cur = await getSettings(db);
  const next = { ...cur };
  for (const [key, [min, max]] of Object.entries(LIMITS)) {
    if (body?.[key] === undefined) continue;
    const n = Number(body[key]);
    if (!Number.isInteger(n) || n < min || n > max) throw httpError(400, `ค่า ${key} ต้องเป็นจำนวนเต็ม ${min}–${max}`);
    next[key] = n;
  }
  if (body?.creatorBonuses !== undefined) next.creatorBonuses = parseMilestones(body.creatorBonuses);
  delete next.creatorMilestones;
  await db
    .prepare("INSERT INTO settings (key, value) VALUES ('rewards', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
    .bind(JSON.stringify(next))
    .run();
  cache = next;
  cacheAt = Date.now();
  return next;
}
