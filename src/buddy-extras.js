// ส่องกระเป๋าตังค์บัดดี้ (เรื่องแต่ง) และ ช่วยคิดคำตอบ 3 แบบ
import { newId, now } from './db.js';
import { addCoins, getWallet, thaiDay } from './economy.js';
import { extractRel } from './format.js';
import { getActivePersona } from './personas.js';
import { chatWithFallback, configuredProviders } from './providers.js';
import { PERK_DAILY, hasPerks } from './perks.js';

const httpError = (status, message) => Object.assign(new Error(message), { status });
const DAY = 24 * 60 * 60 * 1000;

export const WALLET_PEEK_COST = 10;
export const SUGGEST_COST = 10;
export const SUGGEST_FREE_PER_DAY = 3;
export const SUGGEST_TRIAL_DAYS = 7;

const SAFE_RULES = `เนื้อหาต้องเหมาะกับผู้ใช้อายุ 13 ปีขึ้นไป: ห้ามเรื่องทางเพศ ยาเสพติด การพนัน อาวุธ หรือสิ่งผิดกฎหมาย
ห้ามใช้ชื่อบุคคลจริงที่มีตัวตน เลขบัญชี เบอร์โทร หรือข้อมูลส่วนตัวจริง`;

const str = (v, max) => String(v ?? '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
const int = (v, min, max) => Math.max(min, Math.min(max, Math.round(Number(String(v).replace(/[^\d.-]/g, '')) || 0)));

function parseJson(text) {
  const m = String(text || '').match(/\{[\s\S]*\}/);
  if (!m) return null;
  try { return JSON.parse(m[0]); } catch { return null; }
}

async function playerNameOf(db, user) {
  return (await getActivePersona(db, user.id))?.name || user.display_name || 'คุณ';
}

async function recentLines(db, chatId, buddyName, userName, n = 8) {
  const { results } = await db
    .prepare('SELECT role, content FROM messages WHERE chat_id = ? ORDER BY id DESC LIMIT ?')
    .bind(chatId, n)
    .all();
  return results.reverse()
    .map((m) => `${m.role === 'user' ? userName : buddyName}: ${extractRel(m.content).text.replace(/\s+/g, ' ').slice(0, 300)}`)
    .join('\n');
}

function profileText(buddy) {
  return [
    `ชื่อ: ${buddy.name} อายุ ${buddy.age} ปี เพศ ${buddy.gender} อาชีพ ${buddy.job}`,
    buddy.publicInfo && `ข้อมูล: ${String(buddy.publicInfo).slice(0, 800)}`,
    buddy.personality && `นิสัย/เบื้องหลัง: ${String(buddy.personality).slice(0, 1500)}`,
  ].filter(Boolean).join('\n');
}

/* ---------- กระเป๋าตังค์บัดดี้ ---------- */
const WALLET_PROMPT = `คุณสร้างข้อมูลกระเป๋าเงินสมมติของตัวละครในเกมแชท (เรื่องแต่งเพื่อความสนุก ไม่ใช่ข้อมูลจริง)
ให้สอดคล้องกับอาชีพ นิสัย ฐานะ และเรื่องราวล่าสุดในแชท บางรายการเกี่ยวกับผู้เล่นได้ เช่น ซื้อของฝาก เลี้ยงข้าว
ผู้รับหรือผู้โอนเป็นคนในเรื่อง คนทั่วไป หรือร้านค้า เช่น แม่ เพื่อนสนิท ร้านกาแฟ ค่าไฟ
${SAFE_RULES}
ตอบเป็น JSON บรรทัดเดียวเท่านั้น รูปแบบ:
{"balance": จำนวนเงินบาท, "note": "ประโยคสั้นๆ ที่ตัวละครพูดถึงกระเป๋าตัวเอง ตามนิสัย", "items": [{"dir": "out" หรือ "in", "who": "ชื่อผู้รับ/ผู้โอน", "amount": จำนวนเงิน, "memo": "บันทึกสั้นๆ", "when": "เช่น เมื่อวาน 19:40"}]}
items มี 4–7 รายการ เรียงจากล่าสุด`;

function cleanWallet(raw) {
  const items = (Array.isArray(raw?.items) ? raw.items : []).slice(0, 8).map((x) => ({
    dir: x?.dir === 'in' ? 'in' : 'out',
    who: str(x?.who, 40) || 'ไม่ระบุ',
    amount: int(x?.amount, 1, 1_000_000),
    memo: str(x?.memo, 80),
    when: str(x?.when, 30),
  }));
  return { balance: int(raw?.balance, 0, 100_000_000), note: str(raw?.note, 160), items };
}

function demoWallet(buddy) {
  return {
    balance: 2480,
    note: `(โหมดเดโม) ${buddy.name} ยังไม่ได้เชื่อม AI เลยมีแค่ข้อมูลตัวอย่าง`,
    items: [
      { dir: 'out', who: 'ร้านกาแฟหัวมุม', amount: 65, memo: 'ลาเต้เย็น', when: 'วันนี้ 08:12' },
      { dir: 'in', who: 'เงินเดือน', amount: 18000, memo: 'เงินเดือนเข้า', when: '3 วันก่อน' },
      { dir: 'out', who: 'แม่', amount: 3000, memo: 'ฝากแม่ใช้', when: '3 วันก่อน' },
      { dir: 'out', who: 'ค่าไฟ', amount: 742, memo: 'บิลเดือนนี้', when: 'สัปดาห์ที่แล้ว' },
    ],
  };
}

export async function walletHistory(db, userId, buddyId) {
  const { results } = await db
    .prepare('SELECT id, data, created_at FROM wallet_peeks WHERE user_id = ? AND buddy_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 20')
    .bind(userId, buddyId)
    .all();
  return results.map((r) => ({ id: r.id, createdAt: r.created_at, ...JSON.parse(r.data) }));
}

// สิทธิ์ Amazing: ส่องกระเป๋าฟรีวันละ PERK_DAILY.peek ครั้ง (นับตามวันไทย)
export async function peekStatus(db, user) {
  const amazing = await hasPerks(db, user.id);
  if (!amazing) return { cost: WALLET_PEEK_COST, amazing: false, freeLeft: 0 };
  const start = Date.parse(thaiDay() + 'T00:00:00+07:00');
  const { n } = await db
    .prepare('SELECT COUNT(*) AS n FROM wallet_peeks WHERE user_id = ? AND created_at >= ? AND free = 1')
    .bind(user.id, start)
    .first();
  return { cost: WALLET_PEEK_COST, amazing: true, freeLeft: Math.max(0, PERK_DAILY.peek - n) };
}

export async function peekWallet(db, env, user, buddy, chatId) {
  const ps = await peekStatus(db, user);
  const free = ps.freeLeft > 0;
  const { coins } = await getWallet(db, user.id);
  if (!free && coins < WALLET_PEEK_COST) throw httpError(402, `ต้องใช้ ${WALLET_PEEK_COST} เหรียญ ตอนนี้มี ${coins} เหรียญ`);
  let data;
  if (configuredProviders(env).length === 0) {
    data = demoWallet(buddy);
  } else {
    const userName = await playerNameOf(db, user);
    const ctx = `${profileText(buddy)}\nชื่อผู้เล่น: ${userName}\n\nแชทล่าสุด:\n${await recentLines(db, chatId, buddy.name, userName)}`;
    let res;
    try {
      res = await chatWithFallback(env, WALLET_PROMPT, [{ role: 'user', content: ctx }], { temperature: 0.9, maxTokens: 700 });
    } catch {
      throw httpError(503, 'ส่องกระเป๋าไม่สำเร็จ AI ไม่ว่าง ลองใหม่อีกครั้ง (ยังไม่หักเหรียญ)');
    }
    const raw = parseJson(res.text);
    if (!raw) throw httpError(503, 'ส่องกระเป๋าไม่สำเร็จ ลองใหม่อีกครั้ง (ยังไม่หักเหรียญ)');
    data = cleanWallet(raw);
    if (!data.items.length) throw httpError(503, 'ส่องกระเป๋าไม่สำเร็จ ลองใหม่อีกครั้ง (ยังไม่หักเหรียญ)');
  }
  const left = free ? coins : await addCoins(db, user.id, -WALLET_PEEK_COST, `ส่องกระเป๋าเงิน ${buddy.name}`);
  const id = newId();
  const t = now();
  await db
    .prepare('INSERT INTO wallet_peeks (id, user_id, buddy_id, chat_id, data, created_at, free) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(id, user.id, buddy.id, chatId, JSON.stringify(data), t, free ? 1 : 0)
    .run();
  return { peek: { id, createdAt: t, ...data }, coins: left, charged: free ? 0 : WALLET_PEEK_COST, status: await peekStatus(db, user) };
}

/* ---------- ช่วยคิดคำตอบ ---------- */
const SUGGEST_PROMPT = (userName, char) => `คุณช่วยผู้เล่นชื่อ ${userName} คิดข้อความตอบ ${char} ในแชทโรลเพลย์
เสนอ 3 แบบที่อารมณ์ต่างกันชัดเจน (เช่น อบอุ่น ขี้เล่น จริงจัง) ต่อจากข้อความล่าสุดของ ${char}
เขียนในมุมของ ${userName}: คำพูดพิมพ์ธรรมดาไม่ต้องมีเครื่องหมายคำพูด ส่วนการกระทำใส่ใน *...*
แต่ละแบบยาว 1–2 ประโยค ห้ามพูดหรือตัดสินใจแทน ${char}
${SAFE_RULES} ความโรแมนติกได้แค่ จีบ หยอก จับมือ กอด
ตอบเป็น JSON บรรทัดเดียวเท่านั้น: {"options": [{"tone": "อารมณ์สั้นๆ", "text": "ข้อความ"}, ...]}`;

export async function suggestStatus(db, user) {
  const row = await db.prepare('SELECT created_at FROM users WHERE id = ?').bind(user.id).first();
  const trialEnds = (row?.created_at || 0) + SUGGEST_TRIAL_DAYS * DAY;
  const inTrial = now() < trialEnds;
  const amazing = await hasPerks(db, user.id);
  const { n } = await db
    .prepare('SELECT COUNT(*) AS n FROM suggest_uses WHERE user_id = ? AND day = ? AND free = 1')
    .bind(user.id, thaiDay())
    .first();
  // สิทธิ์ Amazing ใช้ฟรีได้มากกว่าช่วงทดลอง
  const perDay = amazing ? PERK_DAILY.suggest : SUGGEST_FREE_PER_DAY;
  return {
    cost: SUGGEST_COST,
    freePerDay: perDay,
    inTrial,
    amazing,
    trialDaysLeft: inTrial ? Math.ceil((trialEnds - now()) / DAY) : 0,
    freeLeft: inTrial || amazing ? Math.max(0, perDay - n) : 0,
  };
}

function demoOptions(char) {
  return [
    { tone: 'อบอุ่น', text: `*ยิ้มให้* ดีใจที่ได้คุยกับ ${char} นะ` },
    { tone: 'ขี้เล่น', text: `*เอียงคอ* แล้วถ้าฉันไม่ยอมล่ะ ${char} จะทำยังไง` },
    { tone: 'จริงจัง', text: `เล่าให้ฟังหน่อยสิ ${char} คิดยังไงกับเรื่องนี้` },
  ];
}

export async function suggestReplies(db, env, user, buddy, chatId) {
  const status = await suggestStatus(db, user);
  const free = status.freeLeft > 0;
  if (!free) {
    const { coins } = await getWallet(db, user.id);
    if (coins < SUGGEST_COST) throw httpError(402, `ต้องใช้ ${SUGGEST_COST} เหรียญ ตอนนี้มี ${coins} เหรียญ`);
  }
  const userName = await playerNameOf(db, user);
  let options;
  if (configuredProviders(env).length === 0) {
    options = demoOptions(buddy.name);
  } else {
    const ctx = `ตัวละคร: ${buddy.name} (${buddy.job})\n\nแชทล่าสุด:\n${await recentLines(db, chatId, buddy.name, userName, 10)}`;
    let res;
    try {
      res = await chatWithFallback(env, SUGGEST_PROMPT(userName, buddy.name), [{ role: 'user', content: ctx }], { temperature: 0.95, maxTokens: 500 });
    } catch {
      throw httpError(503, 'คิดคำตอบไม่สำเร็จ AI ไม่ว่าง ลองใหม่อีกครั้ง (ยังไม่หักเหรียญ/สิทธิ์)');
    }
    const raw = parseJson(res.text);
    options = (Array.isArray(raw?.options) ? raw.options : [])
      .map((o) => ({ tone: str(o?.tone, 20), text: String(o?.text ?? '').replace(/[<>]/g, '').trim().slice(0, 400) }))
      .filter((o) => o.text)
      .slice(0, 3);
    if (options.length < 2) throw httpError(503, 'คิดคำตอบไม่สำเร็จ ลองใหม่อีกครั้ง (ยังไม่หักเหรียญ/สิทธิ์)');
  }
  let coins;
  if (!free) coins = await addCoins(db, user.id, -SUGGEST_COST, `ช่วยคิดคำตอบ (คุยกับ ${buddy.name})`);
  await db
    .prepare('INSERT INTO suggest_uses (id, user_id, day, free, created_at) VALUES (?, ?, ?, ?, ?)')
    .bind(newId(), user.id, thaiDay(), free ? 1 : 0, now())
    .run();
  return { options, charged: free ? 0 : SUGGEST_COST, coins, status: await suggestStatus(db, user) };
}
