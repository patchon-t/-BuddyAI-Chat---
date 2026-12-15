import { BUDDIES, findBuddy } from './buddies.js';
import { LEVELS, buildSystemPrompt, fillVars } from './prompt.js';
import { activeModel, chatWithFallback, configuredProviders } from './providers.js';

const MAX_HISTORY = 30;      // ส่งให้ AI เฉพาะข้อความล่าสุด (เฟส 4 จะเพิ่มระบบสรุปความจำ)
const MAX_MESSAGE_LEN = 2000;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      try {
        return await handleApi(request, env, url);
      } catch (e) {
        return json({ error: e.message || 'เซิร์ฟเวอร์ผิดพลาด' }, e.status || 500);
      }
    }
    return env.ASSETS.fetch(request);
  },
};

async function handleApi(request, env, url) {
  const path = url.pathname;

  if (path === '/api/buddies' && request.method === 'GET') {
    return json({ buddies: BUDDIES });
  }

  if (path === '/api/status' && request.method === 'GET') {
    const providers = configuredProviders(env).map((p) => ({ id: p.id, name: p.name, model: activeModel(p) }));
    return json({ providers, demo: providers.length === 0, levels: LEVELS });
  }

  if (path === '/api/chat' && request.method === 'POST') {
    const body = await request.json().catch(() => null);
    if (!body) throw httpError(400, 'ข้อมูลที่ส่งมาไม่ถูกต้อง');

    const buddy = findBuddy(body.buddyId);
    if (!buddy) throw httpError(404, 'ไม่พบบัดดี้ตัวนี้');

    const userName = cleanName(body.userName);
    const level = LEVELS[body.level] ? Number(body.level) : 1;
    const messages = cleanMessages(body.messages);
    if (!messages.length || messages[messages.length - 1].role !== 'user') {
      throw httpError(400, 'ต้องมีข้อความของผู้ใช้เป็นข้อความล่าสุด');
    }

    const recent = messages.slice(-MAX_HISTORY);
    // ใส่ข้อความแรกของบัดดี้ไว้เสมอ เพื่อให้ AI จำจุดเริ่มเรื่องได้แม้แชทยาว
    const opening = { role: 'assistant', content: fillVars(buddy.firstMessage, userName, buddy.name) };
    const history = messages.length > MAX_HISTORY ? [opening, ...recent] : recent;

    if (configuredProviders(env).length === 0) {
      return json({ reply: demoReply(buddy, userName, level), provider: 'demo', model: 'demo' });
    }

    const system = buildSystemPrompt(buddy, userName, level);
    const result = await chatWithFallback(env, system, history);
    return json({ reply: cleanReply(result.text, buddy.name), provider: result.provider, model: result.model });
  }

  throw httpError(404, 'ไม่พบ API นี้');
}

function cleanName(name) {
  const s = String(name || '').replace(/[{}]/g, '').trim().slice(0, 40);
  return s || 'เพื่อน';
}

function cleanMessages(list) {
  if (!Array.isArray(list)) return [];
  return list
    .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
    .map((m) => ({ role: m.role, content: m.content.slice(0, MAX_MESSAGE_LEN) }))
    .filter((m) => m.content.trim());
}

// ตัดชื่อตัวละครที่บางโมเดลชอบใส่นำหน้า เช่น "ธาม: ..."
function cleanReply(text, charName) {
  return text.replace(new RegExp(`^\\s*\\**${escapeRe(charName)}\\**\\s*[:：]\\s*`), '').trim();
}

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// โหมดเดโม: ยังไม่ได้ตั้ง API key — ตอบตัวอย่างเพื่อให้ทดสอบหน้าตาแอปได้
function demoReply(buddy, userName, level) {
  const lines = {
    1: `"${userName}... ดีใจนะที่มาคุยด้วย"`,
    2: `"หึ... คิดว่าพูดแบบนั้นแล้วผมจะใจอ่อนเหรอ ${userName}"`,
    3: `"มีเรื่องหนึ่งที่ฉันยังไม่เคยบอกเธอ ${userName}... แต่คืนนี้อาจถึงเวลาแล้ว"`,
    4: `"เงียบก่อน ${userName}... ได้ยินเสียงนั่นไหม มีคนตามเรามา"`,
  };
  return (
    `*${buddy.name} เอียงคอมองคุณครู่หนึ่ง แล้วยิ้มมุมปาก*\n` +
    `${lines[level]}\n` +
    `*(โหมดเดโม: แอดมินยังไม่ได้ตั้ง API key บัดดี้จึงตอบได้แค่ข้อความตัวอย่าง)*`
  );
}

function httpError(status, message) {
  const e = new Error(message);
  e.status = status;
  return e;
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}
