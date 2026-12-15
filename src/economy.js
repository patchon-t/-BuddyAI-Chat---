// เฟส 5: เหรียญบัดดี้ (🪙) — เช็กอินรายวัน ของขวัญให้บัดดี้ และ Buddy Arcade
import { now } from './db.js';
import { BUDDIES } from './buddies.js';

const httpError = (status, message) => Object.assign(new Error(message), { status });

// วันตามเวลาประเทศไทย (UTC+7) เช่น "2026-12-16"
export function thaiDay(t = now()) {
  return new Date(t + 7 * 3600 * 1000).toISOString().slice(0, 10);
}
function prevDay(day) {
  return new Date(Date.parse(day + 'T00:00:00Z') - 86400000).toISOString().slice(0, 10);
}

/* ---------- กระเป๋าเหรียญ ---------- */

export async function getWallet(db, userId) {
  const w = await db.prepare('SELECT coins, checkin_day, streak FROM wallets WHERE user_id = ?').bind(userId).first();
  const today = thaiDay();
  const coins = w?.coins || 0;
  const checkedIn = w?.checkin_day === today;
  // ถ้าเมื่อวานไม่ได้เช็กอิน สตรีคเริ่มใหม่
  const alive = w && (w.checkin_day === today || w.checkin_day === prevDay(today));
  return { coins, checkedIn, streak: alive ? w.streak : 0, today };
}

// เปลี่ยนจำนวนเหรียญ (ติดลบไม่ได้) — คืนยอดใหม่
export async function addCoins(db, userId, amount) {
  if (amount < 0) {
    const r = await db
      .prepare('UPDATE wallets SET coins = coins + ? WHERE user_id = ? AND coins >= ?')
      .bind(amount, userId, -amount)
      .run();
    if (!r.meta?.changes) throw httpError(402, 'เหรียญไม่พอ ลองเช็กอินหรือเล่น Arcade เพื่อรับเหรียญเพิ่มนะ');
  } else {
    await db
      .prepare(
        `INSERT INTO wallets (user_id, coins, checkin_day, streak) VALUES (?, ?, '', 0)
         ON CONFLICT(user_id) DO UPDATE SET coins = coins + excluded.coins`,
      )
      .bind(userId, amount)
      .run();
  }
  return (await getWallet(db, userId)).coins;
}

/* ---------- เช็กอินรายวัน ---------- */

// วันที่ 1–7 ของสตรีค (วนใหม่หลังวันที่ 7)
export const CHECKIN_REWARDS = [10, 15, 20, 25, 30, 35, 70];

export async function checkIn(db, userId) {
  const w = await getWallet(db, userId);
  if (w.checkedIn) throw httpError(409, 'วันนี้เช็กอินไปแล้ว พรุ่งนี้มาใหม่นะ');
  const streak = w.streak + 1;
  const reward = CHECKIN_REWARDS[(streak - 1) % CHECKIN_REWARDS.length];
  await db
    .prepare(
      `INSERT INTO wallets (user_id, coins, checkin_day, streak) VALUES (?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET coins = coins + excluded.coins, checkin_day = excluded.checkin_day, streak = excluded.streak`,
    )
    .bind(userId, reward, w.today, streak)
    .run();
  return { reward, streak, coins: w.coins + reward };
}

/* ---------- ของขวัญให้บัดดี้ ---------- */

export const GIFTS = [
  { id: 'flower', emoji: '🌹', name: 'ดอกไม้', price: 10, bond: 1 },
  { id: 'cake', emoji: '🍰', name: 'เค้กชิ้นโปรด', price: 20, bond: 2 },
  { id: 'gift', emoji: '🎁', name: 'ของขวัญพิเศษ', price: 40, bond: 3 },
];
export const GIFTS_PER_DAY = 5; // ต่อบัดดี้ต่อวัน

export function findGift(id) {
  return GIFTS.find((g) => g.id === id) || null;
}

// นับของขวัญวันนี้จากตาราง gift_log แล้วหักเหรียญ
export async function buyGift(db, userId, buddyId, gift) {
  const day = thaiDay();
  const row = await db.prepare('SELECT n FROM gift_log WHERE user_id = ? AND buddy_id = ? AND day = ?').bind(userId, buddyId, day).first();
  if ((row?.n || 0) >= GIFTS_PER_DAY) throw httpError(429, `วันนี้ให้ของขวัญบัดดี้ตัวนี้ครบ ${GIFTS_PER_DAY} ครั้งแล้ว`);
  const coins = await addCoins(db, userId, -gift.price);
  await db
    .prepare(
      `INSERT INTO gift_log (user_id, buddy_id, day, n) VALUES (?, ?, ?, 1)
       ON CONFLICT(user_id, buddy_id, day) DO UPDATE SET n = n + 1`,
    )
    .bind(userId, buddyId, day)
    .run();
  return coins;
}

/* ---------- Buddy Arcade ---------- */

export const ARCADE_REWARD_PER_DAY = 20; // ได้เหรียญจากการชนะสูงสุด 20 ครั้งต่อวัน

async function arcadeReward(db, userId, coins) {
  const day = thaiDay();
  const row = await db.prepare('SELECT plays FROM arcade_log WHERE user_id = ? AND day = ?').bind(userId, day).first();
  const plays = row?.plays || 0;
  if (plays >= ARCADE_REWARD_PER_DAY) return { coins: 0, left: 0 };
  await db
    .prepare(
      `INSERT INTO arcade_log (user_id, day, plays) VALUES (?, ?, 1)
       ON CONFLICT(user_id, day) DO UPDATE SET plays = plays + 1`,
    )
    .bind(userId, day)
    .run();
  await addCoins(db, userId, coins);
  return { coins, left: ARCADE_REWARD_PER_DAY - plays - 1 };
}

// เป่ายิ้งฉุบกับบัดดี้
const RPS = { rock: '✊', paper: '✋', scissors: '✌️' };
const BEATS = { rock: 'scissors', paper: 'rock', scissors: 'paper' };

export async function playRps(db, userId, pick) {
  if (!RPS[pick]) throw httpError(400, 'เลือก ค้อน กระดาษ หรือกรรไกร');
  const keys = Object.keys(RPS);
  const buddyPick = keys[crypto.getRandomValues(new Uint32Array(1))[0] % 3];
  const result = pick === buddyPick ? 'draw' : BEATS[pick] === buddyPick ? 'win' : 'lose';
  const reward = result === 'win' ? await arcadeReward(db, userId, 3) : { coins: 0 };
  return { game: 'rps', pick, buddyPick, emoji: RPS[pick], buddyEmoji: RPS[buddyPick], result, reward, bond: result === 'win' ? 1 : 0 };
}

// ทายใจบัดดี้: คำถามจากข้อมูลจริงของบัดดี้ ตัวเลือกหลอกมาจากบัดดี้ตัวอื่น
const QUIZ = [
  { field: 'job', q: (b) => `${b.name} ทำอาชีพอะไร`, get: (b) => b.job },
  { field: 'age', q: (b) => `${b.name} อายุเท่าไหร่`, get: (b) => `${b.age} ปี` },
  { field: 'self', q: (b) => `${b.name} แทนตัวเองว่าอะไร`, get: (b) => b.speech?.self },
  { field: 'tag', q: (b) => `ข้อไหนคือแท็กของ ${b.name}`, get: (b) => b.tags?.[0] },
];
const POOL = {
  job: ['นักเขียน', 'บาริสต้า', 'หมอ', 'นักดนตรี', 'ช่างภาพ', 'นักบิน', 'เชฟ', 'ครู', 'นักสืบ', 'โปรแกรมเมอร์'],
  age: ['19 ปี', '21 ปี', '23 ปี', '25 ปี', '27 ปี', '30 ปี', '35 ปี', '120 ปี'],
  self: ['ผม', 'ฉัน', 'เรา', 'ข้า', 'พี่', 'เค้า', 'หนู', 'อั๊ว'],
  tag: ['#ร่าเริง', '#เย็นชา', '#ขี้อ้อน', '#ลึกลับ', '#สายฮา', '#นักสู้', '#อบอุ่น', '#ขี้หึง'],
};

function shuffle(a) {
  const r = crypto.getRandomValues(new Uint32Array(a.length));
  return a.map((x, i) => [r[i], x]).sort((p, q) => p[0] - q[0]).map((p) => p[1]);
}

export function quizQuestion(buddy) {
  const usable = QUIZ.filter((x) => x.get(buddy));
  const item = usable[crypto.getRandomValues(new Uint32Array(1))[0] % usable.length];
  const answer = String(item.get(buddy));
  const others = BUDDIES.map((b) => item.get(b)).filter(Boolean).map(String);
  const wrong = shuffle([...new Set([...others, ...POOL[item.field]])].filter((x) => x !== answer)).slice(0, 3);
  return { game: 'quiz', field: item.field, question: item.q(buddy), choices: shuffle([answer, ...wrong]) };
}

export async function answerQuiz(db, userId, buddy, field, choice) {
  const item = QUIZ.find((x) => x.field === field);
  if (!item || !item.get(buddy)) throw httpError(400, 'ไม่พบคำถามนี้');
  const answer = String(item.get(buddy));
  const correct = String(choice) === answer;
  const reward = correct ? await arcadeReward(db, userId, 5) : { coins: 0 };
  return { game: 'quiz', correct, answer, reward, bond: correct ? 2 : 0 };
}
