// ผู้ให้บริการ AI ทั้งหมด — API key อ่านจาก secrets ของ Cloudflare เท่านั้น ไม่เคยส่งไปหน้าเว็บ
export const PROVIDERS = [
  { id: 'gemini',     name: 'Google Gemini', key: 'GEMINI_API_KEY',     type: 'gemini', model: 'gemini-2.5-flash' },
  { id: 'groq',       name: 'Groq',          key: 'GROQ_API_KEY',       type: 'openai', base: 'https://api.groq.com/openai/v1', model: 'openai/gpt-oss-120b' },
  // สายฟรีใช้ gpt-oss-120b ตัวเดียวกับที่เคยตอบจาก Groq (รุ่นฟรีของ OpenRouter) ส่วนสายเติมได้ GLM 5.3 ผ่าน PREMIUM_MODELS
  { id: 'openrouter', name: 'OpenRouter',    key: 'OPENROUTER_API_KEY', type: 'openai', base: 'https://openrouter.ai/api/v1', model: 'openai/gpt-oss-120b:free' },
  { id: 'cerebras',   name: 'Cerebras',      key: 'CEREBRAS_API_KEY',   type: 'openai', base: 'https://api.cerebras.ai/v1', model: 'llama-3.3-70b' },
  { id: 'mistral',    name: 'Mistral',       key: 'MISTRAL_API_KEY',    type: 'openai', base: 'https://api.mistral.ai/v1', model: 'mistral-small-latest' },
  { id: 'openai',     name: 'OpenAI',        key: 'OPENAI_API_KEY',     type: 'openai', base: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
  { id: 'deepseek',   name: 'DeepSeek',      key: 'DEEPSEEK_API_KEY',   type: 'openai', base: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
  { id: 'custom',     name: 'Custom',        key: 'CUSTOM_API_KEY',     type: 'openai' },
  // ตัวสำรองสุดท้าย: AI ของ Cloudflare เอง ไม่ต้องมี key (ใช้ binding "AI" ใน wrangler.toml)
  // แผนฟรีได้ 10,000 neuron/วัน (ราว 150–300 คำตอบ) ใช้ครบแล้วแค่ใช้ไม่ได้จนเที่ยงคืน UTC ไม่มีค่าใช้จ่าย
  // ปิดได้ด้วยตัวแปร WORKERS_AI = "off"
  { id: 'workersai',  name: 'Cloudflare Workers AI', key: '', type: 'workersai', model: '@cf/google/gemma-4-26b-a4b-it' },
];

// โมเดลของ Workers AI ที่ลองตามลำดับ (ถูก → แพง: gemma-4 ราว $0.10/$0.30 ต่อล้าน token, sea-lion เก่งภาษาไทยแต่แพงกว่า 3 เท่า)
const WORKERS_AI_MODELS = ['@cf/google/gemma-4-26b-a4b-it', '@cf/aisingapore/gemma-sea-lion-v4-27b-it', '@cf/qwen/qwen3-30b-a3b-fp8'];

const TIMEOUT_MS = 30000; // ใช้ตอนถามรายชื่อโมเดล

// โมเดลที่หาเจอเองตอนโมเดลเดิมถูกยกเลิก (จำไว้ตลอดที่ Worker ยังทำงานอยู่)
const discovered = new Map();

// ไม่เอาโมเดลที่ไม่ใช่แชท เช่น แปลงเสียง ตรวจเนื้อหา ฝังเวกเตอร์ สร้างรูป
const NOT_CHAT = /whisper|tts|speech|audio|guard|safeguard|embed|moderation|image|vision-only|transcrib|orpheus|playai|compound|rerank|aqa|imagen|veo|live/i;

// ลำดับโมเดลที่อยากได้ (บนสุดก่อน) สำหรับเจ้าแบบ OpenAI-compatible
const CHAT_PREFS = [/gpt-oss-120b/, /llama-4-maverick/, /kimi-k2/, /qwen3?.*-(235|72|32|27)b/, /llama-3\.3-70b/, /deepseek/, /70b/, /gpt-oss/, /mistral-(medium|small)/, /gpt-4o-mini|gpt-4\.1-mini|gpt-5-mini/];

// คืนรายชื่อเจ้าที่ตั้ง key ไว้แล้ว เรียงตาม PROVIDER_ORDER (ถ้ามี)
// งานเสริม (aux) เรียงตาม AUX_PROVIDER_ORDER ถ้าตั้งไว้ เช่น ให้ Groq ทำงานเบื้องหลังก่อน
// เพื่อเก็บโควตาฟรีรายวันของ OpenRouter (ราว 50 ครั้งต่อบัญชี) ไว้ตอบแชทจริง
// key สำรองของเจ้าเดียวกัน: GROQ_API_KEY_2, GROQ_API_KEY_3 … (สูงสุด 5 อัน)
export const MAX_KEYS = 5;
export function configuredProviders(env, { aux = false } = {}) {
  const list = PROVIDERS.flatMap((p) => {
    const upper = p.id.toUpperCase();
    if (p.type === 'workersai') {
      const off = /^(off|0|false|no)$/i.test(String(env.WORKERS_AI || '').trim());
      return env.AI && typeof env.AI.run === 'function' && !off
        ? [{ ...p, keyNo: 1, slot: 'workersai#1', apiKey: 'binding', binding: env.AI, model: env[`${upper}_MODEL`] || p.model }]
        : [];
    }
    const keys = [];
    for (let n = 1; n <= MAX_KEYS; n++) {
      const k = String(env[n === 1 ? p.key : `${p.key}_${n}`] || '').trim();
      if (k && !keys.some((x) => x.k === k)) keys.push({ k, n });
    }
    return keys.map(({ k, n }) => ({
      ...p,
      name: n === 1 ? p.name : `${p.name} #${n}`,
      keyNo: n,
      slot: `${p.id}#${n}`,
      apiKey: k,
      base: env[`${upper}_BASE_URL`] || p.base,
      model: env[`${upper}_MODEL`] || p.model,
    }));
  }).filter((p) => p.apiKey && p.model && (p.type !== 'openai' || p.base));

  const order = ((aux && env.AUX_PROVIDER_ORDER) || env.PROVIDER_ORDER || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!order.length) return list;
  const rank = (id) => (order.indexOf(id) === -1 ? 999 : order.indexOf(id));
  return list.sort((a, b) => rank(a.id) - rank(b.id));
}

// โมเดลที่ดีขึ้นสำหรับผู้ที่มีสิทธิ์ Amazing: PREMIUM_MODELS="openrouter:z-ai/glm-5.3:free,gemini:gemini-2.5-pro"
// ลองตามลำดับนี้ก่อน ถ้าใช้ไม่ได้ค่อยกลับไปใช้โมเดลปกติ
export function premiumProviders(env) {
  const base = configuredProviders(env);
  return String(env.PREMIUM_MODELS || '').split(',').map((x) => x.trim()).filter(Boolean).map((entry) => {
    const i = entry.indexOf(':');
    if (i < 1) return [];
    const id = entry.slice(0, i).trim();
    const model = entry.slice(i + 1).trim();
    return model ? base.filter((b) => b.id === id).map((p) => ({ ...p, model, premium: true })) : [];
  }).flat();
}

// ---------- ลำดับการลอง ----------
// ลองทีละเจ้า ถ้าเจ้าแรกล่ม/เกินโควตา ข้ามไปเจ้าถัดไปอัตโนมัติ
// ถ้าข้อความยาวเกินที่เจ้านั้นรับได้ (เช่น Groq ฟรีจำกัด 8,000 token/นาที) จะตัดประวัติเก่าออกแล้วลองเจ้าเดิมใหม่
// โมเดลสำรองในเจ้าเดียวกัน: Groq/Gemini แยกโควตาต่อวันตามโมเดล ถ้าตัวหนึ่งเต็มก็ยังใช้ตัวอื่นต่อได้
// ตั้งเองได้ด้วย <เจ้า>_FALLBACK_MODELS="model-a,model-b" (ใส่ค่าว่าง = ใช้โมเดลหลักตัวเดียว)
// Groq ปิด llama-3.3-70b, llama-4-scout และ llama-3.1-8b สำหรับบัญชีฟรีตั้งแต่ ส.ค. 2026
// Groq ฟรี (ธ.ค. 2026): แต่ละโมเดลได้ 100 ครั้ง/วัน และ 200,000 token/วัน
// เรียงจากตัวที่เขียนไทยและเล่นบทได้ดีสุด ไปตัวที่เล็กสุด (gpt-oss-20b ตัวเล็ก ภาษาแข็งและหลุดบทง่าย จึงไว้ท้ายสุด)
const DEFAULT_FALLBACKS = {
  groq: ['openai/gpt-oss-120b', 'qwen/qwen3.8-27b', 'openai/gpt-oss-20b'],
  // Gemini ฟรี: 2.5-flash ได้ราว 20 ครั้ง/วัน ส่วน 3.1-flash-lite ได้ราว 500 ครั้ง/วัน
  gemini: ['gemini-2.5-flash', 'gemini-3.1-flash-lite', 'gemini-2.5-flash-lite'],
  // OpenRouter ฟรี: โควตารวมราว 50 ครั้ง/วันต่อบัญชี (1,000 ถ้าเคยเติมเครดิต $10) โมเดลฟรีเปลี่ยนบ่อย ตัวไหนหายไประบบข้ามเอง
  // ไม่ใส่ z-ai/glm-5.3:free ไว้ที่นี่ เพราะเป็นโมเดลของสายเติม (PREMIUM_MODELS) สายฟรีจะได้ไม่ได้โมเดลเดียวกัน
  openrouter: ['openai/gpt-oss-120b:free', 'nvidia/nemotron-3-ultra-550b-a55b:free', 'nvidia/nemotron-3.5-super-vl:free'],
  workersai: WORKERS_AI_MODELS,
};

// งานเสริม (aux) เช่น ให้แต้มความสัมพันธ์ สรุปความจำ ซ่อมรูปแบบ: ใช้โมเดลเล็กก่อน
// โควตาของโมเดลตัวดีจะได้เหลือไว้ตอบแชทจริง
function modelChain(env, p, aux = false) {
  const first = (!p.premium && discovered.get(p.id)) || p.model;
  if (p.premium) return [first];
  const raw = env[`${p.id.toUpperCase()}_FALLBACK_MODELS`];
  const extra = raw != null ? String(raw).split(',').map((s) => s.trim()).filter(Boolean) : DEFAULT_FALLBACKS[p.id] || [];
  const chain = [...new Set([first, ...extra])].filter((m) => !(missing.get(`${p.id}:${m}`) > Date.now()));
  return aux && chain.length > 1 ? [...chain].reverse() : chain;
}

// โมเดลที่เพิ่งเต็มโควตา/ล่ม: ข้ามไปเลยจนกว่าจะครบเวลาที่เจ้าบอก (ไม่ต้องเสียเวลายิงไปโดนปฏิเสธซ้ำ)
// เก็บในหน่วยความจำของ Worker (หายเมื่อ Worker ตื่นใหม่ ซึ่งก็แค่ลองใหม่ครั้งเดียวแล้วจำอีกรอบ)
const cooldown = new Map();   // `${slot}:${model}` -> เวลาที่ใช้ได้อีก
const blocked = new Map();    // เจ้าทั้งเจ้าใช้ไม่ได้ชั่วคราว เช่น OpenRouter ฟรีครบโควตาต่อวัน: id -> เวลา
const missing = new Map();    // โมเดลที่เจ้าบอกว่าไม่มีแล้ว: `${id}:${model}` -> เวลาที่ลองใหม่

// งบต่อการเรียกหนึ่งครั้ง: Workers ฟรีเรียกเว็บภายนอกได้ 50 ครั้งต่อคำขอ (บริการของ Cloudflare เอง 1,000 ครั้ง)
// คำขอส่งแชทหนึ่งครั้งอาจเรียก AI หลายรอบ (ตอบ + ขอใหม่ถ้าหลุดบท + ซ่อมรูปแบบ + ให้แต้ม + สรุปความจำ)
// จึงแบ่งงบ: ตอบแชท 12 ครั้ง งานเสริม 4 ครั้ง รวมแย่สุดไม่เกิน ~40
const BUDGET = { main: 12, aux: 4 };
const WORKERS_AI_BUDGET = 6;
// เวลารวมต่อการเรียก: หน้าเว็บรอคำตอบนานสุด 50 วินาที ต้องจบก่อนนั้น
const DEADLINE_MS = { main: 38000, aux: 15000 };
const CALL_TIMEOUT_MS = 25000;
// ถ้าทุกตัวติดพักแต่ตัวที่ใกล้ใช้ได้สุดรออีกไม่เกินเท่านี้ (เช่น Groq บอก "try again in 2.5s") รอแล้วลองอีกรอบ
const MAX_WAIT_MS = 8000;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// จัดกลุ่มเจ้าเดียวกันที่มีหลาย key ไว้ด้วยกัน (เรียงติดกันอยู่แล้วจาก configuredProviders)
function groupByProvider(list) {
  const groups = [];
  for (const p of list) {
    const tag = (p.premium ? `premium:${p.model}:` : '') + p.id;
    const last = groups[groups.length - 1];
    if (last && last.tag === tag) last.items.push(p);
    else groups.push({ tag, items: [p] });
  }
  return groups.map((g) => g.items);
}

export async function chatWithFallback(env, system, messages, opts = {}) {
  const aux = !!opts.aux;
  const regular = configuredProviders(env, { aux });
  let providers = opts.premium ? [...premiumProviders(env), ...regular] : regular;
  // งานเสริมมีทางสำรองของตัวเองอยู่แล้ว (ให้แต้มด้วยกฎง่ายๆ ซ่อมรูปแบบเอง ฯลฯ) ไม่ใช้ Workers AI
  // เก็บ neuron ฟรีรายวันไว้ตอบแชทจริงอย่างเดียว
  if (aux && !opts.lastResort && providers.some((p) => !isInternal(p))) providers = providers.filter((p) => !isInternal(p));
  const run = {
    deadline: Date.now() + (opts.deadlineMs ?? (aux ? DEADLINE_MS.aux : DEADLINE_MS.main)),
    budget: opts.budget ?? (aux ? BUDGET.aux : BUDGET.main),
    external: 0,
    internal: 0,
    fails: [],        // ทุกครั้งที่โมเดลล้ม เก็บลง log
    skipped: 0,       // โมเดลที่ข้ามเพราะยังพักอยู่
    soonest: 0,       // เวลาที่โมเดลที่พักอยู่ตัวแรกจะกลับมาใช้ได้
    budgetHit: false,
    stopped: '',
  };
  let result = null;
  for (let pass = 0; pass < 2 && !result && !run.stopped; pass++) {
    if (pass === 1) {
      const wait = run.soonest - Date.now();
      if (!(wait > 0 && wait <= MAX_WAIT_MS && Date.now() + wait + 4000 < run.deadline)) break;
      await sleep(wait + 200);
      run.soonest = 0;
    }
    result = await onePass(env, providers, system, messages, opts, run);
  }
  await logFailures(env, run, result, opts).catch((e) => console.error('ai log', e));
  if (result) return { ...result, fellBack: run.fails.length > 0 };

  const err = new Error(providers.length
    ? 'บัดดี้ยังตอบไม่ได้ตอนนี้ (AI ทุกตัวคิวเต็ม) รอสักครู่แล้วกด "ลองอีกครั้ง" นะ'
    : 'ยังไม่ได้ตั้งค่า AI');
  err.status = 502;
  err.code = providers.length ? 'ai_busy' : 'ai_missing';
  err.retryAfter = Math.min(60, Math.max(5, Math.ceil(((run.soonest || Date.now()) - Date.now()) / 1000)));
  err.details = run.fails;
  throw err;
}

async function onePass(env, providers, system, messages, opts, run) {
  for (const group of groupByProvider(providers)) {
    const id = group[0].id;
    if (blocked.get(id) > Date.now()) { run.skipped++; noteSoonest(run, blocked.get(id)); continue; }
    // โมเดลเดียวกันลองครบทุก key ก่อน แล้วค่อยลดไปโมเดลถัดไป คำตอบจะได้คุณภาพเท่าเดิมนานที่สุด
    const dead = new Set();
    for (const model of modelChain(env, group[0], opts.aux)) {
      const live = group.filter((p) => {
        if (dead.has(p.slot)) return false;
        const until = cooldown.get(`${p.slot}:${model}`);
        if (until > Date.now()) { run.skipped++; noteSoonest(run, until); return false; }
        return true;
      });
      for (const [i, p] of live.entries()) {
        if (dead.has(p.slot) || blocked.get(id) > Date.now()) continue;
        const room = hasRoom(p, run);
        if (room === 'deadline') { run.stopped = 'deadline'; return null; }
        if (room === 'budget') { run.budgetHit = true; break; }
        // ข้อความยาวเกินลิมิตต่อนาทีของ key นี้: ถ้ายังมี key อื่นให้สลับไปใช้ key นั้นด้วยข้อความเต็มก่อน
        // ค่อยตัดประวัติแชทให้สั้นลงที่ key สุดท้าย
        const r = await tryModel(p, model, system, messages, opts, run, i < live.length - 1);
        if (r) return r;
        if (r === null) dead.add(p.slot); // key ผิดหรือใช้ไม่ได้: ไม่ต้องลองโมเดลอื่นกับ key นี้
        if (run.stopped) return null;
      }
      if (dead.size === group.length || blocked.get(id) > Date.now() || (run.budgetHit && !isInternal(group[0]))) break;
    }
  }
  return null;
}

const isInternal = (p) => p.type === 'workersai';

// ยังเรียกได้อีกไหม: 'ok' | 'budget' (งบเรียกเว็บภายนอกหมด แต่ Workers AI ยังได้) | 'deadline'
function hasRoom(p, run) {
  if (run.deadline - Date.now() < 4000) return 'deadline';
  if (isInternal(p)) return run.internal < WORKERS_AI_BUDGET ? 'ok' : 'budget';
  return run.external < run.budget ? 'ok' : 'budget';
}

function noteSoonest(run, t) {
  if (t && (!run.soonest || t < run.soonest)) run.soonest = t;
}

// คืนผลลัพธ์ถ้าสำเร็จ, false = ลองโมเดลถัดไปของเจ้าเดิม, null = ข้าม key นี้
async function tryModel(p, model, system, messages, opts, run, canSwitchKey = false) {
  let msgs = messages;
  let o = opts;
  for (let attempt = 0; attempt < 4; attempt++) {
    if (attempt > 0 && hasRoom(p, run) !== 'ok') return false;
    try {
      let text;
      try {
        text = await callProvider(p, model, system, msgs, o, run);
      } catch (e) {
        if (!e.modelMissing || p.premium || model !== p.model || isInternal(p) || hasRoom(p, run) !== 'ok') throw e;
        // โมเดลหลักถูกยกเลิกแล้ว: ถามรายชื่อโมเดลจากเจ้านั้น แล้วเลือกตัวที่ยังใช้ได้
        record(run, p, model, e, 'model_missing', 0);
        run.external++;
        const next = await discoverModel(p, model);
        if (!next || hasRoom(p, run) !== 'ok') throw e;
        discovered.set(p.id, next);
        model = next;
        text = await callProvider(p, model, system, msgs, o, run);
      }
      if (text && text.trim()) return { text: text.trim(), provider: p.id, model, premium: !!p.premium, trimmed: messages.length - msgs.length };
      record(run, p, model, { message: 'ตอบกลับว่างเปล่า' }, 'empty', 0);
      return false;
    } catch (e) {
      if (e.tooLarge && canSwitchKey) {
        record(run, p, model, e, 'too_large', 0);
        return false;
      }
      const smaller = e.tooLarge ? shrink(msgs, o, e) : null;
      if (smaller) { msgs = smaller.messages; o = smaller.opts; continue; }
      return handleFailure(p, model, e, run);
    }
  }
  record(run, p, model, { message: 'ข้อความยาวเกินลิมิต ตัดประวัติแล้วก็ยังไม่พอ' }, 'too_large', 0);
  return false;
}

// แยกชนิดความผิดพลาด แล้วตัดสินว่าจะพักโมเดล/key/เจ้านี้นานแค่ไหน
function handleFailure(p, model, e, run) {
  const detail = `${e.detail || ''} ${e.message || ''}`;
  const key = `${p.slot}:${model}`;
  const until = (ms) => Date.now() + ms;

  if (e.subrequestLimit) {
    // Cloudflare ไม่ให้เรียกเว็บภายนอกเพิ่มในคำขอนี้แล้ว: ไปใช้ Workers AI ที่เหลือแทน
    record(run, p, model, e, 'subrequest_limit', 0);
    run.budgetHit = true;
    run.external = Infinity;
    return null;
  }
  if (e.status === 429 || e.quota) {
    const daily = isDailyLimit(p, detail);
    const ms = e.retryAfterMs || retryAfterMs(detail) || (daily ? 30 * 60 * 1000 : 60 * 1000);
    record(run, p, model, e, daily ? 'daily_limit' : 'rate_limit', ms);
    noteSoonest(run, until(ms));
    // OpenRouter นับโควตาฟรีรวมทั้งบัญชี เปลี่ยนโมเดลก็ไม่ช่วย: พักทั้งเจ้า
    if (p.id === 'openrouter' && daily) { blocked.set(p.id, until(ms)); return null; }
    // Workers AI ใช้ neuron ฟรีรายวันครบ: พักทั้งเจ้าจนเที่ยงคืน UTC
    if (isInternal(p) && daily) { blocked.set(p.id, until(ms)); return null; }
    cooldown.set(key, until(ms));
    return false;
  }
  if (e.status === 401 || e.status === 403) {
    record(run, p, model, e, 'auth', 0);
    return null;
  }
  if (e.status === 402) {
    // เครดิตหมด (OpenRouter): พักทั้งเจ้า 1 ชั่วโมง
    record(run, p, model, e, 'no_credit', 3600000);
    blocked.set(p.id, until(3600000));
    return null;
  }
  if (e.modelMissing) {
    record(run, p, model, e, 'model_missing', 0);
    missing.set(`${p.id}:${model}`, until(6 * 3600000));
    return false;
  }
  if (e.name === 'TimeoutError' || e.name === 'AbortError' || e.timeout) {
    record(run, p, model, e, 'timeout', 30000);
    cooldown.set(key, until(30000));
    return false;
  }
  if (!e.status || e.status >= 500 || e.status === 498) {
    // เซิร์ฟเวอร์ของเจ้านั้นล่ม/คิวเต็ม/เชื่อมต่อไม่ได้: พักโมเดลนี้สั้นๆ แล้วลองโมเดลถัดไป (เดิมข้ามทั้งเจ้า)
    record(run, p, model, e, e.status ? 'server_error' : 'network', 20000);
    cooldown.set(key, until(20000));
    noteSoonest(run, until(20000));
    return false;
  }
  // 400 อื่นๆ: โมเดลนี้รับคำขอแบบนี้ไม่ได้ ลองโมเดลถัดไป
  record(run, p, model, e, 'bad_request', 0);
  return false;
}

function isDailyLimit(p, detail) {
  if (isInternal(p)) return /neuron|daily|4006/i.test(detail);
  return /per day|\(RPD\)|\(TPD\)|daily|free-models-per-day|PerDay|per_day/i.test(detail);
}

function retryAfterMs(detail) {
  const s = String(detail || '');
  const m = /try again in\s*(?:(\d+)h)?\s*(?:(\d+)m(?!s))?\s*(?:([\d.]+)s)?\s*(?:([\d.]+)ms)?/i.exec(s);
  if (m && (m[1] || m[2] || m[3] || m[4])) {
    return Math.ceil(((+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0)) * 1000 + (+m[4] || 0));
  }
  // Gemini: "retryDelay": "37s"
  const g = /"retryDelay"\s*:\s*"([\d.]+)s"/.exec(s);
  if (g) return Math.ceil(+g[1] * 1000);
  return 0;
}

// จดว่าโมเดลไหนล้มเพราะอะไร (ไม่เก็บ key) แล้วค่อยเขียนลง console และ D1 ทีเดียวตอนจบ
function record(run, p, model, e, kind, ms) {
  run.fails.push({
    provider: p.id,
    key: p.keyNo || 1,
    model: String(model || '').slice(0, 120),
    status: Number(e.status) || 0,
    kind,
    retryAfter: Math.round((ms || 0) / 1000),
    detail: cleanDetail(e.detail || e.message),
  });
}

// ตัดข้อความ error ให้สั้น และลบไอดีบัญชีของเจ้า AI ออก
function cleanDetail(s) {
  return String(s || '')
    .replace(/org_[a-z0-9]+/gi, 'org_…')
    .replace(/(sk|gsk|key)[-_][A-Za-z0-9_-]{8,}/g, '$1-…')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 300);
}

const LOG_MAX_ROWS = 10;
const LOG_KEEP_DAYS = 14;

// เก็บ log ลงตาราง ai_failures (เขียนเป็น batch เดียวต่อการเรียก และเฉพาะตอนมีตัวล้ม)
async function logFailures(env, run, result, opts) {
  if (!run.fails.length && result) return;
  const purpose = String(opts.purpose || (opts.aux ? 'aux' : 'chat')).slice(0, 20);
  const served = result ? `${result.provider} ${result.model}` : '';
  for (const f of run.fails) console.warn('AI call failed', JSON.stringify({ ...f, purpose }));
  if (!result) {
    console.error('AI providers failed:', JSON.stringify({ purpose, fails: run.fails.length, skipped: run.skipped, budgetHit: run.budgetHit, stopped: run.stopped }));
  }
  const db = env.DB;
  if (!db) return;
  const t = Date.now();
  const rows = run.fails.slice(-LOG_MAX_ROWS).map((f) =>
    db.prepare(
      `INSERT INTO ai_failures (created_at, purpose, provider, key_no, model, status, kind, retry_after, detail, served_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(t, purpose, f.provider, f.key, f.model, f.status, f.kind, f.retryAfter, f.detail, served),
  );
  if (!result) {
    // ผู้ใช้ได้เห็นข้อความ error: เก็บแถวสรุปไว้ด้วย
    const why = [`ล้ม ${run.fails.length}`, `ข้ามเพราะพักอยู่ ${run.skipped}`, run.budgetHit ? 'งบเรียกหมด' : '', run.stopped === 'deadline' ? 'หมดเวลา' : '']
      .filter(Boolean).join(', ');
    rows.push(db.prepare(
      `INSERT INTO ai_failures (created_at, purpose, provider, key_no, model, status, kind, retry_after, detail, served_by)
       VALUES (?, ?, '-', 0, '-', 0, 'all_failed', 0, ?, '')`,
    ).bind(t, purpose, why));
  }
  if (Math.random() < 0.02) {
    rows.push(db.prepare('DELETE FROM ai_failures WHERE created_at < ?').bind(t - LOG_KEEP_DAYS * 86400000));
  }
  if (rows.length) await db.batch(rows);
}

// สรุป log สำหรับหน้าแอดมิน
export async function aiFailureReport(db, hours = 24) {
  const since = Date.now() - Math.min(Math.max(Number(hours) || 24, 1), 24 * LOG_KEEP_DAYS) * 3600000;
  const [summary, recent, totals] = await Promise.all([
    db.prepare(
      `SELECT provider, model, kind, COUNT(*) AS n, MAX(created_at) AS last
       FROM ai_failures WHERE created_at > ? GROUP BY provider, model, kind ORDER BY n DESC LIMIT 40`,
    ).bind(since).all(),
    db.prepare(
      `SELECT created_at, purpose, provider, key_no, model, status, kind, retry_after, detail, served_by
       FROM ai_failures WHERE created_at > ? ORDER BY id DESC LIMIT 60`,
    ).bind(since).all(),
    db.prepare(
      `SELECT SUM(kind = 'all_failed' AND purpose = 'chat') AS user_errors,
              SUM(kind = 'all_failed') AS all_failed,
              SUM(kind != 'all_failed') AS model_failures,
              COUNT(DISTINCT CASE WHEN served_by != '' THEN created_at END) AS rescued
       FROM ai_failures WHERE created_at > ?`,
    ).bind(since).first(),
  ]);
  return {
    since,
    totals: {
      userErrors: totals?.user_errors || 0,
      allFailed: totals?.all_failed || 0,
      modelFailures: totals?.model_failures || 0,
      rescued: totals?.rescued || 0,
    },
    summary: summary.results,
    recent: recent.results,
  };
}

// ประมาณจำนวน token แบบเผื่อไว้ (ภาษาไทยกิน token เยอะ ราว 1 token ต่อ 1–2 ตัวอักษร)
// ความ "สุ่ม" ของคำพูดบัดดี้ ใช้ค่าเดียวกันทั้งแชทและเกม ตั้งเองได้ด้วย env CHAT_TEMPERATURE (0–2)
export const CHAT_TEMPERATURE = 0.7;
export function chatTemperature(env) {
  const raw = String(env?.CHAT_TEMPERATURE ?? '').trim();
  const t = Number(raw);
  return raw && t >= 0 && t <= 2 ? t : CHAT_TEMPERATURE;
}

export function estimateTokens(text) {
  const s = String(text || '');
  const thai = (s.match(/[\u0E00-\u0E7F]/g) || []).length;
  return Math.ceil(thai / 1.5 + (s.length - thai) / 3.5) + 4;
}

// ตัดข้อความเก่าออก (เก็บข้อความล่าสุดไว้เสมอ) และลดที่เผื่อคำตอบลง
function shrink(messages, opts, e) {
  const maxTokens = opts.maxTokens ?? 2048;
  const nextMax = Math.max(700, Math.round(maxTokens * 0.6));
  // ถ้าเจ้าบอกตัวเลขมา ("Limit 8000, Requested 8137") ตัดให้พอดีเลย ไม่งั้นตัดครึ่งหนึ่ง
  let cut;
  if (e.limit && e.requested) {
    let over = e.requested - e.limit + 300 - (maxTokens - nextMax);
    cut = 0;
    while (over > 0 && cut < messages.length - 1) over -= estimateTokens(messages[cut++].content);
  } else {
    cut = Math.ceil((messages.length - 1) / 2);
  }
  if (cut <= 0 && nextMax === maxTokens) return null;
  if (cut >= messages.length) cut = messages.length - 1;
  let rest = messages.slice(Math.max(0, cut));
  // บางเจ้าต้องให้ข้อความแรก (หลัง system) เป็นของผู้ใช้
  while (rest.length > 1 && rest[0].role !== 'user') rest = rest.slice(1);
  if (rest.length === messages.length && nextMax === maxTokens) return null;
  return { messages: rest, opts: { ...opts, maxTokens: nextMax } };
}

export function activeModel(p) {
  return discovered.get(p.id) || p.model;
}

// run = งบของการเรียกครั้งนี้ (นับจำนวนครั้งและเวลาที่เหลือ) ไม่ส่งมาก็ใช้ค่าปกติ
async function callProvider(p, model, system, messages, opts, run) {
  const left = run ? run.deadline - Date.now() : CALL_TIMEOUT_MS;
  const timeout = Math.max(3000, Math.min(CALL_TIMEOUT_MS, left - 1000));
  if (run) {
    if (isInternal(p)) run.internal++;
    else run.external++;
  }
  try {
    if (p.type === 'workersai') return await callWorkersAI(p, model, system, messages, opts, timeout);
    return p.type === 'gemini'
      ? await callGemini(p, model, system, messages, opts, timeout)
      : await callOpenAICompatible(p, model, system, messages, opts, timeout);
  } catch (e) {
    // Cloudflare: เรียกเว็บภายนอกครบโควตาต่อคำขอแล้ว
    if (/too many subrequests/i.test(String(e?.message || ''))) e.subrequestLimit = true;
    throw e;
  }
}

async function callWorkersAI(p, model, system, messages, opts, timeout) {
  const msgs = [{ role: 'system', content: system }, ...messages];
  // บางโมเดลต้องให้ข้อความแรกหลัง system เป็นของผู้ใช้
  if (msgs[1] && msgs[1].role !== 'user') msgs.splice(1, 0, { role: 'user', content: '(เริ่มเรื่อง)' });
  let timer;
  try {
    const out = await Promise.race([
      p.binding.run(model, {
        messages: msgs,
        temperature: opts.temperature ?? 0.9,
        max_tokens: opts.maxTokens ?? 2048,
      }),
      new Promise((_, rej) => { timer = setTimeout(() => rej(Object.assign(new Error('timeout'), { name: 'TimeoutError' })), timeout); }),
    ]);
    const text = typeof out === 'string' ? out
      : typeof out?.response === 'string' ? out.response
      : out?.choices?.[0]?.message?.content || out?.output_text || '';
    // qwen3 ใส่ความคิดไว้ใน <think>…</think> ตัดทิ้ง
    return String(text).replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/^[\s\S]*<\/think>/i, '').trim();
  } catch (e) {
    if (e.name === 'TimeoutError') throw e;
    const msg = String(e?.message || e);
    const err = new Error(msg.slice(0, 300));
    err.detail = msg.slice(0, 600);
    if (/neuron|daily free allocation|4006/i.test(msg)) {
      // ใช้ neuron ฟรีของวันครบแล้ว: ใช้ได้อีกทีเที่ยงคืน UTC (7 โมงเช้าไทย)
      err.quota = true;
      const next = new Date(); next.setUTCHours(24, 0, 0, 0);
      err.retryAfterMs = next - Date.now() + 60000;
    } else if (/3040|capacity|overloaded|rate limit|too many requests|429/i.test(msg)) {
      err.quota = true;
    } else if (/5007|no such model|model not found|invalid model|not a valid model/i.test(msg)) {
      err.modelMissing = true;
    }
    if (/too many subrequests/i.test(msg)) err.subrequestLimit = true;
    throw err;
  }
}

async function discoverModel(p, failedModel) {
  try {
    if (p.type === 'gemini') {
      const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', {
        headers: { 'x-goog-api-key': p.apiKey },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!res.ok) return null;
      const ids = ((await res.json()).models || [])
        .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
        .map((m) => m.name.replace(/^models\//, ''))
        .filter((id) => /^gemini-/.test(id) && !NOT_CHAT.test(id) && id !== failedModel);
      const version = (id) => parseFloat((id.match(/gemini-(\d+(?:\.\d+)?)/) || [])[1] || 0);
      const rank = (id) =>
        (/-flash$/.test(id) ? 0 : /-flash-lite$/.test(id) ? 1 : /-flash/.test(id) ? 2 : /-pro$/.test(id) ? 3 : 4) +
        (/preview|exp/.test(id) ? 5 : 0);
      ids.sort((a, b) => rank(a) - rank(b) || version(b) - version(a));
      return ids[0] || null;
    }

    const res = await fetch(p.base.replace(/\/$/, '') + '/models', {
      headers: { Authorization: `Bearer ${p.apiKey}` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) return null;
    let ids = ((await res.json()).data || [])
      .filter((m) => m && m.id && m.active !== false)
      .map((m) => m.id)
      .filter((id) => !NOT_CHAT.test(id) && id !== failedModel);
    if (p.id === 'openrouter') {
      const free = ids.filter((id) => id.endsWith(':free'));
      if (free.length) ids = free;
    }
    for (const pref of CHAT_PREFS) {
      const hit = ids.find((id) => pref.test(id));
      if (hit) return hit;
    }
    return ids[0] || null;
  } catch {
    return null;
  }
}

async function callGemini(p, model, system, messages, opts, timeout = CALL_TIMEOUT_MS) {
  const contents = [];
  for (const m of messages) {
    const role = m.role === 'assistant' ? 'model' : 'user';
    const last = contents[contents.length - 1];
    if (last && last.role === role) last.parts[0].text += '\n\n' + m.content;
    else contents.push({ role, parts: [{ text: m.content }] });
  }
  if (!contents.length || contents[0].role !== 'user') {
    contents.unshift({ role: 'user', parts: [{ text: '(เริ่มเรื่อง)' }] });
  }
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': p.apiKey },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents,
      generationConfig: { temperature: opts.temperature ?? 0.9, maxOutputTokens: opts.maxTokens ?? 2048 },
    }),
    signal: AbortSignal.timeout(timeout),
  });
  if (!res.ok) throw await httpFailure(res);
  const data = await res.json();
  const parts = data?.candidates?.[0]?.content?.parts || [];
  return parts.map((x) => x.text || '').join('');
}

async function callOpenAICompatible(p, model, system, messages, opts, timeout = CALL_TIMEOUT_MS) {
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${p.apiKey}` };
  if (p.id === 'openrouter') headers['X-Title'] = 'Buddy AI';
  const res = await fetch(p.base.replace(/\/$/, '') + '/chat/completions', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model,
      messages: [{ role: 'system', content: system }, ...messages],
      temperature: opts.temperature ?? 0.9,
      max_tokens: opts.maxTokens ?? 2048,
      // โมเดลที่ "คิดก่อนตอบ" (gpt-oss) นับ token ที่ใช้คิดด้วย: ให้คิดน้อยๆ พอ ประหยัดโควตามาก
      // OpenRouter ใช้ช่อง reasoning ของตัวเอง (และไม่ส่งข้อความที่คิดกลับมา)
      ...(/gpt-oss/.test(model) ? (p.id === 'openrouter' ? { reasoning: { effort: 'low', exclude: true } } : { reasoning_effort: 'low' }) : {}),
    }),
    signal: AbortSignal.timeout(timeout),
  });
  if (!res.ok) throw await httpFailure(res);
  const data = await res.json();
  return data?.choices?.[0]?.message?.content || '';
}

async function httpFailure(res) {
  let detail = '';
  try { detail = (await res.text()).slice(0, 600); } catch {}
  let msg = `HTTP ${res.status} ${detail}`;
  if (res.status === 429) msg = 'เกินโควตา (429)';
  else if (res.status === 401 || res.status === 403) msg = `key ไม่ถูกต้องหรือไม่มีสิทธิ์ (${res.status})`;
  const err = new Error(msg);
  err.status = res.status;
  err.detail = detail;
  // เวลาที่เจ้าบอกให้รอ: header retry-after (วินาที) หรือ x-ratelimit-reset ของ OpenRouter (เวลา ms)
  const ra = Number(res.headers.get('retry-after'));
  if (ra > 0) err.retryAfterMs = Math.ceil(ra * 1000);
  const reset = Number(res.headers.get('x-ratelimit-reset'));
  if (!err.retryAfterMs && reset > Date.now()) err.retryAfterMs = reset - Date.now();
  // ข้อความยาวเกินที่เจ้านั้นรับได้: 413, หรือ 400/429 ที่บอกว่า context/request ใหญ่เกิน
  err.tooLarge = res.status === 413 ||
    ((res.status === 400 || res.status === 429) && /too large|context.length|maximum context|reduce (the length|your message)|too many tokens|token limit/i.test(detail));
  const lr = /Limit\s*(\d+),\s*Requested\s*(\d+)/i.exec(detail);
  if (lr) { err.limit = +lr[1]; err.requested = +lr[2]; }
  err.modelMissing =
    (res.status === 404 || res.status === 400) &&
    /model_not_found|does not exist|not found|decommissioned|deprecated|no longer supported|is not supported for generateContent/i.test(detail);
  return err;
}
