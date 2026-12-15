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
    try {
      const text = p.type === 'gemini'
        ? await callGemini(p, system, messages, opts)
        : await callOpenAICompatible(p, system, messages, opts);
      if (text && text.trim()) return { text: text.trim(), provider: p.id, model: p.model };
      errors.push(`${p.name}: ตอบกลับว่างเปล่า`);
    } catch (e) {
      errors.push(`${p.name}: ${e.message}`);
    }
  }
  const err = new Error('AI ทุกเจ้าตอบไม่ได้ตอนนี้ — ' + errors.join(' | '));
  err.status = 502;
  throw err;
}

async function callGemini(p, system, messages, opts) {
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
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(p.model)}:generateContent`;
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
  if (!res.ok) throw new Error(await describeHttpError(res));
  const data = await res.json();
  const parts = data?.candidates?.[0]?.content?.parts || [];
  return parts.map((x) => x.text || '').join('');
}

async function callOpenAICompatible(p, system, messages, opts) {
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${p.apiKey}` };
  if (p.id === 'openrouter') headers['X-Title'] = 'Buddy AI';
  const res = await fetch(p.base.replace(/\/$/, '') + '/chat/completions', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model: p.model,
      messages: [{ role: 'system', content: system }, ...messages],
      temperature: opts.temperature ?? 0.9,
      max_tokens: opts.maxTokens ?? 1024,
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(await describeHttpError(res));
  const data = await res.json();
  return data?.choices?.[0]?.message?.content || '';
}

async function describeHttpError(res) {
  let detail = '';
  try { detail = (await res.text()).slice(0, 200); } catch {}
  if (res.status === 429) return 'เกินโควตา (429)';
  if (res.status === 401 || res.status === 403) return `key ไม่ถูกต้องหรือไม่มีสิทธิ์ (${res.status})`;
  return `HTTP ${res.status} ${detail}`;
}
