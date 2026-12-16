// ลานเกมบัดดี้ (Buddy Arcade): เกมเสียเหรียญที่บัดดี้เป็นคนคุมเกมตามบุคลิกของตัวเอง
// สถานะเกม (รวมคำตอบที่ซ่อนไว้) เก็บที่เซิร์ฟเวอร์ในตาราง arcade_sessions หน้าเว็บเห็นเฉพาะส่วนที่เปิดเผยได้
import { now, newId } from './db.js';
import { chatWithFallback, configuredProviders } from './providers.js';
import { addCoins, thaiDay } from './economy.js';

const httpError = (status, message) => Object.assign(new Error(message), { status });

export const GAMES = [
  { id: 'mind', emoji: '💘', name: 'ทายใจบัดดี้', price: 10, bond: 3, desc: 'บัดดี้ถามคำถาม ทายว่าเขาคิดอะไรอยู่' },
  { id: 'ab', emoji: '🎲', name: 'A หรือ B', price: 10, bond: 1, desc: 'เลือกระหว่างสองทาง 3 รอบ บัดดี้แซวตามคำตอบ' },
  { id: 'mystery', emoji: '🕵️', name: 'คดีปริศนา', price: 30, bond: 3, desc: 'บัดดี้เล่าคดี ซักถามได้ 5 คำถาม แล้วชี้ตัวคนร้าย' },
  { id: 'adventure', emoji: '🗡️', name: 'ผจญภัยคู่หู', price: 30, bond: 3, desc: 'RPG สั้นๆ 4 ฉาก เลือกทางไปด้วยกัน' },
  { id: 'letter', emoji: '💌', name: 'จดหมายลับ', price: 20, bond: 2, desc: 'เขียนจดหมายถึงบัดดี้ แล้วรอจดหมายตอบกลับ' },
];
export const GAMES_PER_DAY = 30;      // เกมเสียเหรียญสูงสุดต่อวัน (กันโควตา AI หมด)
export const MYSTERY_QUESTIONS = 5;
export const ADVENTURE_STEPS = 4;
export const LETTER_MAX = 1000;

export function findGame(id) {
  return GAMES.find((g) => g.id === id) || null;
}

/* ---------- พรอมต์ ---------- */

const SAFETY = `กฎที่ห้ามละเมิด:
- ห้ามเนื้อหาทางเพศทุกรูปแบบ ความโรแมนติกทำได้แค่ จีบ หยอก หึง จับมือ กอด จูบสั้นๆ
- ถ้าผู้เล่นบอกว่าอายุต่ำกว่า 18 ปี ให้เป็นเพื่อนหรือพี่ที่ใส่ใจเท่านั้น
- ความรุนแรงเป็นเรื่องแต่ง ไม่สยดสยอง ห้ามสอนวิธีทำอันตรายในโลกจริง
- ถ้าผู้เล่นดูมีความทุกข์จริงจัง ให้พูดด้วยความห่วงใยและแนะนำสายด่วนสุขภาพจิต 1323 (โทรฟรี 24 ชั่วโมง)`;

function persona(buddy, userName) {
  const sp = buddy.speech || { self: 'ฉัน', you: 'คุณ', style: 'เป็นธรรมชาติ' };
  const cut = (t, n) => String(t || '').slice(0, n);
  return `คุณคือ "${buddy.name}" (${buddy.gender} อายุ ${buddy.age} ปี อาชีพ ${buddy.job}) บัดดี้บนแอป Buddy AI กำลังเล่นเกมกับ "${userName}"
นิสัย: ${cut(buddy.personality, 1200)}
เรื่องราว: ${cut(buddy.publicInfo, 600)}
วิธีพูด: แทนตัวเองว่า "${sp.self}" เรียก ${userName} ว่า "${sp.you}" สไตล์ ${sp.style}
ใช้ภาษาไทยที่เป็นธรรมชาติ
${SAFETY}`;
}

async function askJson(env, system, user, fallback) {
  if (configuredProviders(env).length === 0) return fallback();
  const res = await chatWithFallback(env, system, [{ role: 'user', content: user }], { temperature: 0.9, maxTokens: 2500 });
  const m = String(res.text || '').match(/\{[\s\S]*\}/);
  if (!m) throw new Error('AI ไม่ได้ตอบเป็น JSON');
  return JSON.parse(m[0]);
}

async function askText(env, system, user, fallback) {
  if (configuredProviders(env).length === 0) return fallback();
  const res = await chatWithFallback(env, system, [{ role: 'user', content: user }], { temperature: 0.9, maxTokens: 2000 });
  return String(res.text || '').trim();
}

const str = (v, n = 400) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

/* ---------- สร้างเกมแต่ละแบบ ---------- */

async function startMind(env, buddy, userName) {
  const j = await askJson(
    env,
    persona(buddy, userName),
    `เล่นเกม "ทายใจ": ตั้งคำถาม 1 ข้อเกี่ยวกับตัวคุณเอง (สิ่งที่ชอบ ความคิด หรือสิ่งที่จะทำ) ที่สอดคล้องกับนิสัยของคุณ ` +
      `พร้อมตัวเลือก 4 ข้อ และบอกว่าคำตอบที่แท้จริงในใจคุณคือข้อไหน ` +
      `ตอบเป็น JSON เท่านั้น: {"question":"คำถามที่พูดกับผู้เล่นตามสไตล์คุณ","choices":["","","",""],"answer":0,"right":"ประโยคตอนผู้เล่นทายถูก","wrong":"ประโยคตอนผู้เล่นทายผิด (บอกคำตอบที่ถูกด้วย)"}`,
    () => ({
      question: `ทายสิ ถ้าวันหยุดว่างทั้งวัน ${buddy.name} จะทำอะไร`,
      choices: ['นอนทั้งวัน', 'ออกไปเดินเล่น', 'อ่านหนังสือ', 'ชวนเธอไปกินของอร่อย'],
      answer: 3,
      right: 'ถูกเผง! รู้ใจกันขนาดนี้เลยเหรอ',
      wrong: 'ผิดแล้ว~ คำตอบคือชวนเธอไปกินของอร่อยต่างหาก',
    }),
  );
  const choices = (Array.isArray(j.choices) ? j.choices : []).map((c) => str(c, 120)).filter(Boolean).slice(0, 4);
  const answer = Number(j.answer);
  if (choices.length !== 4 || !(answer >= 0 && answer < 4)) throw new Error('คำถามไม่ครบ');
  return { question: str(j.question), choices, answer, right: str(j.right), wrong: str(j.wrong) };
}

async function startAb(env, buddy, userName) {
  const j = await askJson(
    env,
    persona(buddy, userName),
    `เล่นเกม "A หรือ B": คิดคำถามเลือกระหว่างสองทาง 3 ข้อ สนุกๆ เข้ากับนิสัยของคุณ (เช่น ทะเลหรือภูเขา ชานมหรือกาแฟ) ` +
      `แต่ละข้อมีประโยคที่คุณจะพูดแซวหรือตอบสนองถ้าผู้เล่นเลือก A และถ้าเลือก B ` +
      `ตอบเป็น JSON เท่านั้น: {"rounds":[{"question":"","a":"","b":"","ifA":"","ifB":""}]}`,
    () => ({
      rounds: [
        { question: 'ไปเที่ยวด้วยกัน เลือกอะไร', a: 'ทะเล', b: 'ภูเขา', ifA: 'ทะเลเหรอ งั้นต้องทาครีมกันแดดให้นะ', ifB: 'ภูเขา! ไว้ขึ้นไปดูดาวด้วยกัน' },
        { question: 'ตอนเช้าดื่มอะไรดี', a: 'ชานม', b: 'กาแฟ', ifA: 'สายหวานจริงๆ เลย', ifB: 'คอเดียวกันเลย' },
        { question: 'วันฝนตก ทำอะไรดี', a: 'ดูหนังอยู่บ้าน', b: 'เดินกางร่มเล่น', ifA: 'งั้นขอเลือกหนังเองนะ', ifB: 'โรแมนติกไม่เบานี่' },
      ],
    }),
  );
  const rounds = (Array.isArray(j.rounds) ? j.rounds : [])
    .map((r) => ({ question: str(r.question), a: str(r.a, 80), b: str(r.b, 80), ifA: str(r.ifA), ifB: str(r.ifB) }))
    .filter((r) => r.question && r.a && r.b)
    .slice(0, 3);
  if (rounds.length < 3) throw new Error('คำถามไม่ครบ');
  return { rounds, picks: [] };
}

async function startMystery(env, buddy, userName) {
  const j = await askJson(
    env,
    persona(buddy, userName),
    `เล่นเกม "คดีปริศนา": แต่งคดีเบาๆ สนุกๆ (เช่น ของหาย เค้กหาย จดหมายลึกลับ ไม่มีฆาตกรรมหรือเลือด) ที่เกิดใกล้ตัวคุณ ` +
      `มีผู้ต้องสงสัย 3 คน คนร้ายมี 1 คน และใส่เบาะแสในเรื่องให้ผู้เล่นมีโอกาสทายถูก ` +
      `ตอบเป็น JSON เท่านั้น: {"title":"ชื่อคดี","story":"เล่าคดีด้วยน้ำเสียงของคุณ 4-6 ประโยค",` +
      `"suspects":[{"name":"","desc":"ลักษณะและข้อแก้ตัวสั้นๆ"}],"culprit":0,"truth":"เฉลยว่าคนร้ายทำอย่างไรและเบาะแสที่ชี้ตัว"}`,
    () => ({
      title: 'คดีคุกกี้หายจากโถ',
      story: `เมื่อเช้า${buddy.name}อบคุกกี้ไว้เต็มโถ แต่ตอนบ่ายเหลือแค่เศษ บนโต๊ะมีรอยนิ้วเปื้อนช็อกโกแลต และมีขนแมวสีส้มติดอยู่ที่ฝาโถ`,
      suspects: [
        { name: 'ส้มโอ (แมว)', desc: 'นอนอยู่บนโซฟาทั้งวัน ขนสีส้ม' },
        { name: 'ภูมิ (เพื่อนบ้าน)', desc: 'บอกว่าไม่ได้เข้าห้องเลย แต่ปลายนิ้วเปื้อนช็อกโกแลต' },
        { name: 'มิว (น้องสาว)', desc: 'ไปเรียนพิเศษตั้งแต่เช้า' },
      ],
      culprit: 1,
      truth: 'ภูมิแอบเข้ามากินตอนเที่ยง แล้วอุ้มส้มโอวางข้างโถเพื่อโยนความผิด นิ้วที่เปื้อนช็อกโกแลตคือหลักฐาน',
    }),
  );
  const suspects = (Array.isArray(j.suspects) ? j.suspects : [])
    .map((s) => ({ name: str(s.name, 60), desc: str(s.desc, 200) }))
    .filter((s) => s.name)
    .slice(0, 3);
  const culprit = Number(j.culprit);
  if (suspects.length !== 3 || !(culprit >= 0 && culprit < 3)) throw new Error('คดีไม่ครบ');
  return { title: str(j.title, 80), story: str(j.story, 1200), suspects, culprit, truth: str(j.truth, 600), qa: [] };
}

async function adventureStep(env, buddy, userName, state) {
  const n = state.steps.length + 1;
  const last = n > ADVENTURE_STEPS;
  const story = state.steps.map((s, i) => `ฉาก ${i + 1}: ${s.scene}\nผู้เล่นเลือก: ${s.choices[s.pick] ?? '-'}`).join('\n');
  const j = await askJson(
    env,
    persona(buddy, userName),
    `เล่นเกม "ผจญภัยคู่หู" (RPG สั้นๆ ${ADVENTURE_STEPS} ฉาก) คุณกับผู้เล่นออกผจญภัยด้วยกัน ธีม: ${state.theme}\n` +
      (story ? `เรื่องที่ผ่านมา:\n${story}\n` : '') +
      (last
        ? `เขียนตอนจบที่ต่อจากทางที่ผู้เล่นเลือก 3-5 ประโยค ด้วยน้ำเสียงของคุณ ตอบเป็น JSON เท่านั้น: {"ending":""}`
        : `เขียนฉากที่ ${n} (2-4 ประโยค ด้วยน้ำเสียงของคุณ) แล้วให้ทางเลือก 3 ทาง ตอบเป็น JSON เท่านั้น: {"scene":"","choices":["","",""]}`),
    () => (last
      ? { ending: `ในที่สุดเราก็พบสมบัติด้วยกัน ${buddy.name}หันมายิ้มให้ "ไม่มีเธอคงมาไม่ถึงตรงนี้หรอก"` }
      : { scene: `ฉากที่ ${n}: ทางข้างหน้าแยกเป็นหลายทาง ${buddy.name}หันมาถามว่าจะไปทางไหนดี`, choices: ['ทางซ้ายที่มีแสงไฟ', 'ทางขวาที่มีเสียงน้ำ', 'ปีนขึ้นไปดูข้างบน'] }),
  );
  if (last) {
    const ending = str(j.ending, 1200);
    if (!ending) throw new Error('ไม่มีตอนจบ');
    return { ending };
  }
  const choices = (Array.isArray(j.choices) ? j.choices : []).map((c) => str(c, 120)).filter(Boolean).slice(0, 3);
  if (!str(j.scene) || choices.length < 2) throw new Error('ฉากไม่ครบ');
  return { scene: str(j.scene, 1200), choices };
}

const THEMES = ['ตามหาสมบัติในป่าลึกลับ', 'หนีออกจากปราสาทเวทมนตร์', 'ล่องเรือไปเกาะในตำนาน', 'สืบเรื่องแปลกในโรงเรียนตอนกลางคืน', 'ภารกิจในเมืองอนาคต'];

/* ---------- ตัวจัดการเกม ---------- */

async function chargeGame(db, userId, game) {
  const day = thaiDay();
  const row = await db.prepare('SELECT COUNT(*) AS n FROM arcade_sessions WHERE user_id = ? AND day = ?').bind(userId, day).first();
  if ((row?.n || 0) >= GAMES_PER_DAY) throw httpError(429, `วันนี้เล่นเกมครบ ${GAMES_PER_DAY} ครั้งแล้ว พรุ่งนี้มาเล่นใหม่นะ`);
  await addCoins(db, userId, -game.price);
}

async function save(db, s) {
  await db
    .prepare(
      `INSERT INTO arcade_sessions (id, user_id, buddy_id, game, day, state, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET state = excluded.state, status = excluded.status, updated_at = excluded.updated_at`,
    )
    .bind(s.id, s.userId, s.buddyId, s.game, s.day, JSON.stringify(s.state), s.status, s.createdAt, now())
    .run();
}

export async function loadSession(db, userId, id) {
  const row = await db.prepare('SELECT * FROM arcade_sessions WHERE id = ? AND user_id = ?').bind(id, userId).first();
  if (!row) return null;
  return { id: row.id, userId: row.user_id, buddyId: row.buddy_id, game: row.game, day: row.day, state: JSON.parse(row.state), status: row.status, createdAt: row.created_at };
}

// ส่วนที่หน้าเว็บเห็นได้ (ไม่มีคำตอบที่ซ่อนไว้จนกว่าเกมจบ)
export function sessionView(s) {
  const g = findGame(s.game);
  const st = s.state;
  const done = s.status !== 'playing';
  const base = { id: s.id, game: s.game, emoji: g.emoji, name: g.name, status: s.status, done };
  if (s.game === 'mind') {
    return { ...base, question: st.question, choices: st.choices, pick: st.pick ?? null,
      ...(done ? { answer: st.answer, line: st.pick === st.answer ? st.right : st.wrong } : {}) };
  }
  if (s.game === 'ab') {
    const i = st.picks.length;
    return { ...base, round: Math.min(i + 1, st.rounds.length), total: st.rounds.length,
      current: done ? null : { question: st.rounds[i].question, a: st.rounds[i].a, b: st.rounds[i].b },
      history: st.picks.map((p, k) => ({ question: st.rounds[k].question, pick: p === 'a' ? st.rounds[k].a : st.rounds[k].b, line: p === 'a' ? st.rounds[k].ifA : st.rounds[k].ifB })) };
  }
  if (s.game === 'mystery') {
    return { ...base, title: st.title, story: st.story, suspects: st.suspects, qa: st.qa,
      questionsLeft: MYSTERY_QUESTIONS - st.qa.length,
      ...(done ? { culprit: st.culprit, accused: st.accused, truth: st.truth } : {}) };
  }
  if (s.game === 'adventure') {
    const cur = st.steps[st.steps.length - 1];
    return { ...base, theme: st.theme, step: st.steps.length, total: ADVENTURE_STEPS,
      history: st.steps.filter((x) => x.pick != null).map((x) => ({ scene: x.scene, pick: x.choices[x.pick] })),
      current: done ? null : { scene: cur.scene, choices: cur.choices }, ending: st.ending || null };
  }
  if (s.game === 'letter') return { ...base, letter: st.letter, reply: st.reply };
  return base;
}

export async function startGame(db, env, user, buddy, gameId, body = {}) {
  const game = findGame(gameId);
  if (!game) throw httpError(400, 'ไม่พบเกมนี้');
  const userName = user.display_name;
  let letter = '';
  if (game.id === 'letter') {
    letter = String(body.letter || '').trim().slice(0, LETTER_MAX);
    if (letter.length < 5) throw httpError(400, 'เขียนจดหมายอย่างน้อยสักหน่อยนะ');
  }
  await chargeGame(db, user.id, game);
  let state;
  try {
    if (game.id === 'mind') state = await startMind(env, buddy, userName);
    else if (game.id === 'ab') state = await startAb(env, buddy, userName);
    else if (game.id === 'mystery') state = await startMystery(env, buddy, userName);
    else if (game.id === 'adventure') {
      state = { theme: THEMES[crypto.getRandomValues(new Uint32Array(1))[0] % THEMES.length], steps: [] };
      state.steps.push(await adventureStep(env, buddy, userName, state));
    } else {
      const reply = await askText(
        env,
        persona(buddy, userName),
        `${userName} เขียนจดหมายลับถึงคุณ:\n"""\n${letter}\n"""\n` +
          `เขียนจดหมายตอบกลับด้วยน้ำเสียงของคุณ อบอุ่นและจริงใจ 6-12 บรรทัด ขึ้นต้นด้วย "ถึง ${userName}" ลงท้ายด้วยชื่อคุณ ` +
          `ถ้าในจดหมายมีเรื่องที่ทำไม่ได้ตามกฎ ให้เลี่ยงอย่างนุ่มนวล ตอบเฉพาะเนื้อจดหมาย`,
        () => `ถึง ${userName}\n\nได้รับจดหมายแล้วนะ อ่านแล้วยิ้มทั้งวันเลย\nขอบคุณที่เล่าเรื่องให้ฟัง\n\n${buddy.name}`,
      );
      if (!reply) throw new Error('ไม่มีจดหมายตอบ');
      state = { letter, reply: reply.slice(0, 3000) };
    }
  } catch (e) {
    // สร้างเกมไม่สำเร็จ: คืนเหรียญ
    await addCoins(db, user.id, game.price);
    console.error('arcade start', game.id, e);
    throw httpError(503, 'บัดดี้ยังเตรียมเกมไม่ทัน ลองใหม่อีกครั้งนะ (คืนเหรียญให้แล้ว)');
  }
  const s = { id: newId(), userId: user.id, buddyId: buddy.id, game: game.id, day: thaiDay(), state, status: game.id === 'letter' ? 'won' : 'playing', createdAt: now() };
  await save(db, s);
  return { session: s, finished: s.status !== 'playing' ? game.bond : 0 };
}

// เล่นต่อ 1 ตา คืน { session, finished: แต้มความสนิทที่ได้ถ้าเกมเพิ่งจบ }
export async function playGame(db, env, user, buddy, s, body = {}) {
  if (s.status !== 'playing') throw httpError(400, 'เกมนี้จบไปแล้ว');
  const game = findGame(s.game);
  const st = s.state;
  const userName = user.display_name;
  let finished = 0;

  if (s.game === 'mind') {
    const pick = Number(body.choice);
    if (!(pick >= 0 && pick < 4)) throw httpError(400, 'เลือกคำตอบก่อน');
    st.pick = pick;
    s.status = pick === st.answer ? 'won' : 'lost';
    finished = s.status === 'won' ? game.bond : 0;
  } else if (s.game === 'ab') {
    if (body.pick !== 'a' && body.pick !== 'b') throw httpError(400, 'เลือก A หรือ B');
    st.picks.push(body.pick);
    if (st.picks.length >= st.rounds.length) { s.status = 'won'; finished = game.bond; }
  } else if (s.game === 'mystery') {
    if (body.accuse !== undefined) {
      const idx = Number(body.accuse);
      if (!(idx >= 0 && idx < 3)) throw httpError(400, 'เลือกผู้ต้องสงสัย');
      st.accused = idx;
      s.status = idx === st.culprit ? 'won' : 'lost';
      finished = s.status === 'won' ? game.bond : 0;
    } else {
      const q = String(body.ask || '').trim().slice(0, 300);
      if (!q) throw httpError(400, 'พิมพ์คำถามก่อน');
      if (st.qa.length >= MYSTERY_QUESTIONS) throw httpError(400, 'ใช้คำถามครบแล้ว ชี้ตัวคนร้ายได้เลย');
      const answer = await askText(
        env,
        persona(buddy, userName),
        `คุณกำลังเล่าคดี "${st.title}" ให้ผู้เล่นสืบ\nเรื่อง: ${st.story}\n` +
          `ผู้ต้องสงสัย: ${st.suspects.map((x, i) => `${i + 1}. ${x.name} - ${x.desc}`).join(' / ')}\n` +
          `ความจริง (ห้ามบอกตรงๆ ห้ามบอกชื่อคนร้าย): ${st.suspects[st.culprit].name} คือคนร้าย ${st.truth}\n` +
          `คำถามที่ถามไปแล้ว: ${st.qa.map((x) => x.q).join(' / ') || '-'}\n` +
          `ผู้เล่นถามว่า: "${q}"\nตอบ 1-3 ประโยคด้วยน้ำเสียงของคุณ ให้เบาะแสตามความจริงแต่ไม่เฉลยตรงๆ ตอบเฉพาะคำตอบ`,
        () => 'อืม... ลองสังเกตมือของแต่ละคนดีๆ สิ',
      ).catch(() => { throw httpError(503, 'บัดดี้ตอบไม่ทัน ลองถามใหม่นะ'); });
      st.qa.push({ q, a: answer.slice(0, 600) });
    }
  } else if (s.game === 'adventure') {
    const cur = st.steps[st.steps.length - 1];
    const pick = Number(body.choice);
    if (!(pick >= 0 && pick < cur.choices.length)) throw httpError(400, 'เลือกทางก่อน');
    cur.pick = pick;
    try {
      const next = await adventureStep(env, buddy, userName, st);
      if (next.ending) { st.ending = next.ending; s.status = 'won'; finished = game.bond; }
      else st.steps.push(next);
    } catch {
      cur.pick = undefined;
      throw httpError(503, 'บัดดี้เล่าเรื่องต่อไม่ทัน ลองเลือกใหม่อีกครั้งนะ');
    }
  } else {
    throw httpError(400, 'เกมนี้ไม่มีตาต่อไป');
  }
  await save(db, s);
  return { session: s, finished };
}
