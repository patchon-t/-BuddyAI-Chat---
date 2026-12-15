// ผู้ให้บริการ AI ทั้งหมด — API key อ่านจาก secrets ของ Cloudflare เท่านั้น ไม่เคยส่งไปหน้าเว็บ
export const PROVIDERS = [
  { id: 'gemini',     name: 'Google Gemini', key: 'GEMINI_API_KEY',     type: 'gemini', model: 'gemini-2.5-flash' },
  { id: 'groq',       name: 'Groq',          key: 'GROQ_API_KEY',       type: 'openai', base: 'https://api.groq.com/openai/v1', model: 'llama-3.3-70b-versatile' },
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
const CHAT_PREFS = [/gpt-oss-120b/, /llama-4-maverick/, /kimi-k2/, /qwen3?.*-(235|72|32)b/, /llama-3\.3-70b/, /deepseek/, /70b/, /gpt-oss/, /mistral-(medium|small)/, /gpt-4o-mini|gpt-4\.1-mini|gpt-5-mini/];

// คืนรายชื่อเจ้าที่ตั้ง key ไว้แล้ว เรียงตาม PROVIDER_ORDER (ถ้ามี)
export function configuredProviders(env) {
  const list = PROVIDERS.map((p) => {
    const upper = p.id.toUpperCase();
    return {
      ...p,
      apiKey: env[p.key],
      base: env[`${upper}_BASE_URL`] || p.base,
      model: env[`${upper}_MODEL`] || p.model,
    };
  }).filter((p) => p.apiKey && p.model && (p.type === 'gemini' || p.base));

  const order = (env.PROVIDER_ORDER || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!order.length) return list;
  const rank = (id) => (order.indexOf(id) === -1 ? 999 : order.indexOf(id));
  return list.sort((a, b) => rank(a.id) - rank(b.id));
}

// ลองทีละเจ้า ถ้าเจ้าแรกล่ม/เกินโควตา ข้ามไปเจ้าถัดไปอัตโนมัติ
export async function chatWithFallback(env, system, messages, opts = {}) {
  const providers = configuredProviders(env);
  const errors = [];
  for (const p of providers) {
    let model = discovered.get(p.id) || p.model;
    try {
      let text;
      try {
        text = await callProvider(p, model, system, messages, opts);
      } catch (e) {
        if (!e.modelMissing) throw e;
        // โมเดลเดิมถูกยกเลิกแล้ว: ถามรายชื่อโมเดลจากเจ้านั้น แล้วเลือกตัวที่ยังใช้ได้
        const next = await discoverModel(p, model);
        if (!next) throw e;
        discovered.set(p.id, next);
        model = next;
        text = await callProvider(p, model, system, messages, opts);
      }
      if (text && text.trim()) return { text: text.trim(), provider: p.id, model };
      errors.push(`${p.name}: ตอบกลับว่างเปล่า`);
    } catch (e) {
      errors.push(`${p.name}: ${e.message}`);
    }
  }
  const err = new Error('AI ทุกเจ้าตอบไม่ได้ตอนนี้ — ' + errors.join(' | '));
  err.status = 502;
  throw err;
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
      max_tokens: opts.maxTokens ?? 1024,
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw await httpFailure(res);
  const data = await res.json();
  return data?.choices?.[0]?.message?.content || '';
}

async function httpFailure(res) {
  let detail = '';
  try { detail = (await res.text()).slice(0, 300); } catch {}
  let msg = `HTTP ${res.status} ${detail}`;
  if (res.status === 429) msg = 'เกินโควตา (429)';
  else if (res.status === 401 || res.status === 403) msg = `key ไม่ถูกต้องหรือไม่มีสิทธิ์ (${res.status})`;
  const err = new Error(msg);
  err.status = res.status;
  err.modelMissing =
    (res.status === 404 || res.status === 400) &&
    /model_not_found|does not exist|not found|decommissioned|deprecated|no longer supported|is not supported for generateContent/i.test(detail);
  return err;
}
