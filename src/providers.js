// ผู้ให้บริการ AI ทั้งหมด — API key อ่านจาก secrets ของ Cloudflare เท่านั้น ไม่เคยส่งไปหน้าเว็บ
export const PROVIDERS = [
  { id: 'gemini',     name: 'Google Gemini', key: 'GEMINI_API_KEY',     type: 'gemini', model: 'gemini-2.5-flash' },
  { id: 'groq',       name: 'Groq',          key: 'GROQ_API_KEY',       type: 'openai', base: 'https://api.groq.com/openai/v1', model: 'openai/gpt-oss-120b' },
  { id: 'openrouter', name: 'OpenRouter',    key: 'OPENROUTER_API_KEY', type: 'openai', base: 'https://openrouter.ai/api/v1', model: 'meta-llama/llama-3.3-70b-instruct:free' },
  { id: 'cerebras',   name: 'Cerebras',      key: 'CEREBRAS_API_KEY',   type: 'openai', base: 'https://api.cerebras.ai/v1', model: 'llama-3.3-70b' },
  { id: 'mistral',    name: 'Mistral',       key: 'MISTRAL_API_KEY',    type: 'openai', base: 'https://api.mistral.ai/v1', model: 'mistral-small-latest' },
  { id: 'openai',     name: 'OpenAI',        key: 'OPENAI_API_KEY',     type: 'openai', base: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
  { id: 'deepseek',   name: 'DeepSeek',      key: 'DEEPSEEK_API_KEY',   type: 'openai', base: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
  { id: 'custom',     name: 'Custom',        key: 'CUSTOM_API_KEY',     type: 'openai' },
];

const TIMEOUT_MS = 30000;

// โมเดลที่หาเจอเองตอนโมเดลเดิมถูกยกเลิก (จำไว้ตลอดที่ Worker ยังทำงานอยู่)
const discovered = new Map();

// ไม่เอาโมเดลที่ไม่ใช่แชท เช่น แปลงเสียง ตรวจเนื้อหา ฝังเวกเตอร์ สร้างรูป
const NOT_CHAT = /whisper|tts|speech|audio|guard|safeguard|embed|moderation|image|vision-only|transcrib|orpheus|playai|compound|rerank|aqa|imagen|veo|live/i;

// ลำดับโมเดลที่อยากได้ (บนสุดก่อน) สำหรับเจ้าแบบ OpenAI-compatible
const CHAT_PREFS = [/gpt-oss-120b/, /llama-4-maverick/, /kimi-k2/, /qwen3?.*-(235|72|32|27)b/, /llama-3\.3-70b/, /deepseek/, /70b/, /gpt-oss/, /mistral-(medium|small)/, /gpt-4o-mini|gpt-4\.1-mini|gpt-5-mini/];

// คืนรายชื่อเจ้าที่ตั้ง key ไว้แล้ว เรียงตาม PROVIDER_ORDER (ถ้ามี)
// key สำรองของเจ้าเดียวกัน: GROQ_API_KEY_2, GROQ_API_KEY_3 … (สูงสุด 5 อัน)
export const MAX_KEYS = 5;
export function configuredProviders(env) {
  const list = PROVIDERS.flatMap((p) => {
    const upper = p.id.toUpperCase();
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
  }).filter((p) => p.apiKey && p.model && (p.type === 'gemini' || p.base));

  const order = (env.PROVIDER_ORDER || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!order.length) return list;
  const rank = (id) => (order.indexOf(id) === -1 ? 999 : order.indexOf(id));
  return list.sort((a, b) => rank(a.id) - rank(b.id));
}

// โมเดลที่ดีขึ้นสำหรับผู้ที่มีสิทธิ์ Amazing: PREMIUM_MODELS="groq:openai/gpt-oss-120b,gemini:gemini-2.5-pro"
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

// ลองทีละเจ้า ถ้าเจ้าแรกล่ม/เกินโควตา ข้ามไปเจ้าถัดไปอัตโนมัติ
// ถ้าข้อความยาวเกินที่เจ้านั้นรับได้ (เช่น Groq ฟรีจำกัด 8,000 token/นาที) จะตัดประวัติเก่าออกแล้วลองเจ้าเดิมใหม่
// โมเดลสำรองในเจ้าเดียวกัน: Groq แยกโควตาต่อวันตามโมเดล ถ้าตัวหนึ่งเต็มก็ยังใช้ตัวอื่นต่อได้
// ตั้งเองได้ด้วย <เจ้า>_FALLBACK_MODELS="model-a,model-b"
// Groq ปิด llama-3.3-70b, llama-4-scout และ llama-3.1-8b สำหรับบัญชีฟรีตั้งแต่ ส.ค. 2026
// เรียงจากตัวที่เขียนไทยและเล่นบทได้ดีสุด ไปตัวที่เล็กสุด (gpt-oss-20b ตัวเล็ก ภาษาแข็งและหลุดบทง่าย จึงไว้ท้ายสุด)
const DEFAULT_FALLBACKS = {
  groq: ['openai/gpt-oss-120b', 'qwen/qwen3.8-27b', 'openai/gpt-oss-20b'],
};
function modelChain(env, p) {
  const first = (!p.premium && discovered.get(p.id)) || p.model;
  if (p.premium) return [first];
  const raw = env[`${p.id.toUpperCase()}_FALLBACK_MODELS`];
  const extra = raw != null ? String(raw).split(',').map((s) => s.trim()).filter(Boolean) : DEFAULT_FALLBACKS[p.id] || [];
  return [...new Set([first, ...extra])];
}

// โมเดลที่เพิ่งเต็มโควตา: ข้ามไปเลยจนกว่าจะครบเวลาที่เจ้าบอก (ไม่ต้องเสียเวลายิงไปโดนปฏิเสธซ้ำ)
const cooldown = new Map();
function retryAfterMs(e) {
  const m = /try again in\s*(?:(\d+)h)?\s*(?:(\d+)m)?\s*(?:([\d.]+)s)?/i.exec(e.detail || '');
  if (m && (m[1] || m[2] || m[3])) return ((+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0)) * 1000;
  return 60 * 1000;
}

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
  const providers = opts.premium ? [...premiumProviders(env), ...configuredProviders(env)] : configuredProviders(env);
  const errors = [];
  for (const group of groupByProvider(providers)) {
    // โมเดลเดียวกันลองครบทุก key ก่อน แล้วค่อยลดไปโมเดลถัดไป คำตอบจะได้คุณภาพเท่าเดิมนานที่สุด
    const dead = new Set();
    let tried = false;
    for (const model of modelChain(env, group[0])) {
      const live = group.filter((p) => !dead.has(p.slot) && !(cooldown.get(`${p.slot}:${model}`) > Date.now()));
      for (const [i, p] of live.entries()) {
        if (dead.has(p.slot)) continue;
        tried = true;
        // ข้อความยาวเกินลิมิตต่อนาทีของ key นี้: ถ้ายังมี key อื่นให้สลับไปใช้ key นั้นด้วยข้อความเต็มก่อน
        // ค่อยตัดประวัติแชทให้สั้นลงที่ key สุดท้าย
        const r = await tryModel(p, model, system, messages, opts, errors, i < live.length - 1);
        if (r) return r;
        if (r === null) dead.add(p.slot); // key ผิดหรือใช้ไม่ได้: ไม่ต้องลองโมเดลอื่นกับ key นี้
      }
      if (dead.size === group.length) break;
    }
    if (!tried) errors.push(`${group[0].name}: ทุกโมเดลเต็มโควตาชั่วคราว`);
  }
  // รายละเอียด (อาจมีไอดีบัญชีของเจ้า AI) เก็บใน log ฝั่งเซิร์ฟเวอร์เท่านั้น ไม่ส่งให้ผู้ใช้เห็น
  console.error('AI providers failed:', errors.join(' | '));
  const err = new Error(providers.length
    ? 'บัดดี้ตอบไม่ได้ชั่วคราว (AI ไม่ว่างหรือเกินโควตา) รอสักครู่แล้วลองใหม่อีกครั้งนะ'
    : 'ยังไม่ได้ตั้งค่า AI');
  err.status = 502;
  err.details = errors;
  throw err;
}

// คืนผลลัพธ์ถ้าสำเร็จ, false = ลองโมเดลถัดไปของเจ้าเดิม, null = ข้ามเจ้านี้
async function tryModel(p, model, system, messages, opts, errors, canSwitchKey = false) {
  let msgs = messages;
  let o = opts;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      let text;
      try {
        text = await callProvider(p, model, system, msgs, o);
      } catch (e) {
        if (!e.modelMissing || p.premium || model !== p.model) throw e;
        // โมเดลหลักถูกยกเลิกแล้ว: ถามรายชื่อโมเดลจากเจ้านั้น แล้วเลือกตัวที่ยังใช้ได้
        const next = await discoverModel(p, model);
        if (!next) throw e;
        discovered.set(p.id, next);
        model = next;
        text = await callProvider(p, model, system, msgs, o);
      }
      if (text && text.trim()) return { text: text.trim(), provider: p.id, model, premium: !!p.premium, trimmed: messages.length - msgs.length };
      errors.push(`${p.name} ${model}: ตอบกลับว่างเปล่า`);
      return false;
    } catch (e) {
      if (e.tooLarge && canSwitchKey) {
        errors.push(`${p.name} ${model}: ข้อความยาวเกินลิมิตของ key นี้ สลับไป key ถัดไป`);
        return false;
      }
      const smaller = e.tooLarge ? shrink(msgs, o, e) : null;
      if (smaller) { msgs = smaller.messages; o = smaller.opts; continue; }
      errors.push(`${p.name} ${model}: ${e.message}`);
      if (e.status === 429) { cooldown.set(`${p.slot}:${model}`, Date.now() + retryAfterMs(e)); return false; }
      if (e.modelMissing) return false;
      return null;
    }
  }
  return false;
}

// ประมาณจำนวน token แบบเผื่อไว้ (ภาษาไทยกิน token เยอะ ราว 1 token ต่อ 1–2 ตัวอักษร)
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

function callProvider(p, model, system, messages, opts) {
  return p.type === 'gemini'
    ? callGemini(p, model, system, messages, opts)
    : callOpenAICompatible(p, model, system, messages, opts);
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

async function callGemini(p, model, system, messages, opts) {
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
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw await httpFailure(res);
  const data = await res.json();
  const parts = data?.candidates?.[0]?.content?.parts || [];
  return parts.map((x) => x.text || '').join('');
}

async function callOpenAICompatible(p, model, system, messages, opts) {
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
      ...(/gpt-oss/.test(model) ? { reasoning_effort: 'low' } : {}),
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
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
