// เกม "รู้จักบัดดี้แค่ไหน": AI สร้างคำถามใหม่ทุกรอบจากข้อมูลของบัดดี้ และไม่ซ้ำกับคำถามล่าสุด
// คำตอบเก็บที่เซิร์ฟเวอร์ (ตาราง quiz_rounds) หน้าเว็บเห็นแค่คำถามกับตัวเลือก
import { newId, now } from './db.js';
import { addCoins, thaiDay } from './economy.js';
import { chatWithFallback, configuredProviders } from './providers.js';

const httpError = (status, message) => Object.assign(new Error(message), { status });

export const QUIZ_REWARD = 5;
export const QUIZ_BOND = 2;
const RECENT = 25;           // จำคำถามล่าสุดกี่ข้อ เพื่อไม่ถามซ้ำ
const ROUNDS_PER_DAY = 60;   // กันโควตา AI หมด

const str = (v, max) => String(v ?? '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
const norm = (t) => String(t).replace(/[\s"“”'?？!.,ๆ]/g, '').toLowerCase();

function shuffle(a) {
  const r = crypto.getRandomValues(new Uint32Array(a.length));
  return a.map((x, i) => [r[i], x]).sort((p, q) => p[0] - q[0]).map((p) => p[1]);
}

// เรื่องที่ให้ AI สุ่มถาม (สุ่มหัวข้อทุกรอบ คำถามจะได้หลากหลาย)
const TOPICS = [
  'อาชีพหรือสิ่งที่ทำในแต่ละวัน', 'นิสัยเวลาเขิน', 'นิสัยเวลาโกรธหรืองอน', 'ของที่ชอบ', 'ของที่ไม่ชอบ',
  'วิธีพูดหรือคำที่ใช้แทนตัวเอง', 'เรื่องราวในอดีต', 'ฉากหรือสถานที่ที่เจอกันครั้งแรก', 'ความลับเล็กๆ ที่เดาได้จากนิสัย',
  'สิ่งที่จะทำถ้า {{user}} ไม่สบาย', 'ของขวัญที่น่าจะชอบที่สุด', 'อาหารหรือเครื่องดื่มที่น่าจะชอบ',
  'สิ่งที่ทำตอนว่าง', 'ความกลัวหรือจุดอ่อน', 'ความฝันหรือเป้าหมาย', 'ปฏิกิริยาเมื่อได้รับคำชม', 'แท็กหรือแนวของตัวละคร',
];

function profile(buddy) {
  const cut = (t, n) => String(t || '').slice(0, n);
  return [
    `ชื่อ: ${buddy.name}`, `เพศ: ${buddy.gender || '-'}`, `อายุ: ${buddy.age || '-'}`, `อาชีพ: ${buddy.job || '-'}`,
    `แท็ก: ${(buddy.tags || []).join(' ')}`, `แทนตัวเองว่า: ${buddy.speech?.self || '-'}`,
    `นิสัย: ${cut(buddy.personality, 1500)}`, `เรื่องราว: ${cut(buddy.publicInfo, 1000)}`, `ฉากแรก: ${cut(buddy.scene, 500)}`,
  ].join('\n');
}

const QUIZ_PROMPT = `คุณสร้างคำถามเกม "รู้จักบัดดี้แค่ไหน" สำหรับแอปแชท (ผู้ใช้อายุ 13 ปีขึ้นไป)
ตอบเป็น JSON อย่างเดียว: {"question":"...","answer":"...","wrong":["...","...","..."]}
- คำถามภาษาไทย 1 ข้อ ยาวไม่เกิน 90 ตัวอักษร คำตอบที่ถูกต้องต้องอนุมานได้จากข้อมูลของตัวละคร
- answer และ wrong แต่ละข้อสั้น ไม่เกิน 40 ตัวอักษร ตัวเลือกหลอก 3 ข้อต้องฟังดูเป็นไปได้แต่ผิดชัดเจน และไม่ซ้ำกัน
- ห้ามซ้ำหรือคล้ายกับคำถามที่เคยถามแล้ว
- ห้ามเนื้อหาทางเพศ ความรุนแรงโจ่งแจ้ง หรือข้อมูลส่วนตัวของคนจริง`;

// คำถามสำรองเมื่อไม่มี AI (เลือกเฉพาะที่ยังไม่เคยถาม)
const FALLBACK = [
  { q: (b) => `${b.name} ทำอาชีพอะไร`, a: (b) => b.job, pool: ['นักเขียน', 'บาริสต้า', 'หมอ', 'นักดนตรี', 'ช่างภาพ', 'นักบิน', 'เชฟ', 'ครู'] },
  { q: (b) => `${b.name} อายุเท่าไหร่`, a: (b) => (b.age ? `${b.age} ปี` : ''), pool: ['19 ปี', '21 ปี', '23 ปี', '25 ปี', '27 ปี', '30 ปี', '35 ปี'] },
  { q: (b) => `${b.name} แทนตัวเองว่าอะไร`, a: (b) => b.speech?.self, pool: ['ผม', 'ฉัน', 'เรา', 'ข้า', 'พี่', 'เค้า', 'หนู'] },
  { q: (b) => `ข้อไหนคือแท็กของ ${b.name}`, a: (b) => b.tags?.[0], pool: ['#ร่าเริง', '#เย็นชา', '#ขี้อ้อน', '#ลึกลับ', '#สายฮา', '#อบอุ่น'] },
  { q: (b) => `ข้อไหนคือแท็กที่สองของ ${b.name}`, a: (b) => b.tags?.[1], pool: ['#ร่าเริง', '#เย็นชา', '#ขี้อ้อน', '#ลึกลับ', '#สายฮา', '#อบอุ่น'] },
  { q: (b) => `${b.name} เพศอะไร`, a: (b) => b.gender, pool: ['ชาย', 'หญิง', 'ไม่ระบุ', 'นอนไบนารี'] },
];

function fallbackQuestion(buddy, asked) {
  const usable = FALLBACK.filter((f) => f.a(buddy));
  const fresh = usable.filter((f) => !asked.has(norm(f.q(buddy))));
  const list = fresh.length ? fresh : usable;
  if (!list.length) return null;
  const f = list[crypto.getRandomValues(new Uint32Array(1))[0] % list.length];
  const answer = String(f.a(buddy));
  return { question: f.q(buddy), answer, wrong: shuffle(f.pool.filter((x) => x !== answer)).slice(0, 3) };
}

function cleanQuiz(raw, asked) {
  if (!raw || typeof raw !== 'object') return null;
  const question = str(raw.question, 120);
  const answer = str(raw.answer, 60);
  if (!question || !answer || asked.has(norm(question))) return null;
  const seen = new Set([norm(answer)]);
  const wrong = [];
  for (const w of Array.isArray(raw.wrong) ? raw.wrong : []) {
    const t = str(w, 60);
    if (t && !seen.has(norm(t))) { seen.add(norm(t)); wrong.push(t); }
    if (wrong.length === 3) break;
  }
  if (wrong.length < 2) return null;
  return { question, answer, wrong };
}

function parseJson(text) {
  const m = String(text || '').match(/\{[\s\S]*\}/);
  if (!m) return null;
  try { return JSON.parse(m[0]); } catch { return null; }
}

export async function newQuizRound(db, env, user, buddy) {
  const day = thaiDay();
  const { n } = await db
    .prepare('SELECT COUNT(*) AS n FROM quiz_rounds WHERE user_id = ? AND created_at > ?')
    .bind(user.id, Date.parse(day + 'T00:00:00+07:00'))
    .first();
  if (n >= ROUNDS_PER_DAY) throw httpError(429, `วันนี้เล่นรู้จักบัดดี้ครบ ${ROUNDS_PER_DAY} ข้อแล้ว พรุ่งนี้มาใหม่นะ`);
  const { results } = await db
    .prepare('SELECT question FROM quiz_rounds WHERE user_id = ? AND buddy_id = ? ORDER BY created_at DESC LIMIT ?')
    .bind(user.id, buddy.id, RECENT)
    .all();
  const asked = new Set(results.map((r) => norm(r.question)));

  let q = null;
  if (configuredProviders(env).length > 0) {
    const topic = TOPICS[crypto.getRandomValues(new Uint32Array(1))[0] % TOPICS.length];
    const ctx = `${profile(buddy)}\n\nหัวข้อรอบนี้: ${topic.replace('{{user}}', 'ผู้เล่น')}\n` +
      `คำถามที่เคยถามแล้ว (ห้ามซ้ำ):\n${results.map((r) => '- ' + r.question).join('\n') || '- (ยังไม่มี)'}`;
    for (let i = 0; i < 2 && !q; i++) {
      try {
        const res = await chatWithFallback(env, QUIZ_PROMPT, [{ role: 'user', content: ctx }], { temperature: 1, maxTokens: 400, aux: true, purpose: 'quiz' });
        q = cleanQuiz(parseJson(res.text), asked);
      } catch (e) {
        console.error('quiz', e);
      }
    }
  }
  if (!q) q = fallbackQuestion(buddy, asked);
  if (!q) throw httpError(503, 'ยังสร้างคำถามไม่ได้ ลองใหม่อีกครั้งนะ');

  const id = newId();
  const choices = shuffle([q.answer, ...q.wrong]);
  await db
    .prepare('INSERT INTO quiz_rounds (id, user_id, buddy_id, question, choices, answer, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(id, user.id, buddy.id, q.question, JSON.stringify(choices), q.answer, now())
    .run();
  // เก็บแค่ 60 ข้อล่าสุดต่อบัดดี้
  await db
    .prepare(`DELETE FROM quiz_rounds WHERE user_id = ? AND buddy_id = ? AND id NOT IN
              (SELECT id FROM quiz_rounds WHERE user_id = ? AND buddy_id = ? ORDER BY created_at DESC LIMIT 60)`)
    .bind(user.id, buddy.id, user.id, buddy.id)
    .run();
  return { game: 'quiz', round: id, question: q.question, choices };
}

export async function answerQuizRound(db, user, buddy, roundId, choice, rewardFn) {
  const r = await db
    .prepare('SELECT * FROM quiz_rounds WHERE id = ? AND user_id = ? AND buddy_id = ?')
    .bind(String(roundId || ''), user.id, buddy.id)
    .first();
  if (!r) throw httpError(404, 'ไม่พบคำถามนี้ ลองข้อใหม่นะ');
  const ok = await db.prepare('UPDATE quiz_rounds SET answered = 1 WHERE id = ? AND answered = 0').bind(r.id).run();
  if (!ok.meta?.changes) throw httpError(409, 'ตอบข้อนี้ไปแล้ว');
  const correct = String(choice) === r.answer;
  const reward = correct ? await rewardFn(QUIZ_REWARD) : { coins: 0 };
  return { game: 'quiz', correct, answer: r.answer, reward, bond: correct ? QUIZ_BOND : 0 };
}
