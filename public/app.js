// Buddy Chat AI — หน้าเว็บ (เฟส 3: Buddy Lab ปั้นบัดดี้เอง)
const LEVELS = {
  1: { ico: 'drop', name: 'หวานละมุน', desc: 'อบอุ่น อ่อนโยน สบายใจ' },
  2: { ico: 'flame', name: 'เผ็ดร้อน', desc: 'หยอก แซว หึง ดราม่า' },
  3: { ico: 'wind', name: 'พายุอารมณ์', desc: 'ความลับ หักมุม อารมณ์แรง' },
  4: { ico: 'bolt', name: 'โซนอันตราย', desc: 'ระทึกสุดขั้ว มืดหม่น ลุ้นตลอด' },
};
const LOCAL_KEY = 'buddyai:v2';

// ไอคอนเส้น (SVG sprite ใน index.html) ใช้แทนอีโมจิในส่วนติดต่อผู้ใช้
const ic = (name, cls = '') => `<svg class="ico${cls ? ' ' + cls : ''}" aria-hidden="true"><use href="#i-${name}"/></svg>`;
const GAME_ICON = { mind: 'heart', ab: 'split', mystery: 'search', adventure: 'compass', letter: 'mail', riddle: 'puzzle', twenty: 'question', story: 'book', together: 'moon', dream: 'spark', rps: 'scissors', quiz: 'bulb' };
const GIFT_ICON = { flower: 'flower', cake: 'cake', gift: 'gift' };
const BADGE_ICON = { verified: 'seal', exclusive: 'crown' };
const RPS_ICON = { rock: 'rock', paper: 'paper', scissors: 'scissors' };
const coin = (n) => `<span class="coin">${ic('coin')}${typeof n === 'number' ? n.toLocaleString() : n}</span>`;
// มาตรวัดความสนิท 5 ขีด แทนอีโมจิระดับความสัมพันธ์
function bondMeter(bond) {
  const p = bond?.points || 0;
  const n = p >= 100 ? 5 : p >= 50 ? 4 : p >= 25 ? 3 : p > -25 ? 2 : p > -75 ? 1 : 0;
  return `<span class="meter ${p < 0 ? 'neg' : ''}" aria-hidden="true">${[0, 1, 2, 3, 4].map((i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}</span>`;
}

const $ = (sel) => document.querySelector(sel);
// error ล่าสุดของหน้าเว็บ (แนบไปกับรายงานปัญหาถ้าผู้ใช้ยอม)
const recentErrors = [];
const noteError = (m) => { recentErrors.push(`${new Date().toISOString().slice(11, 19)} ${String(m).slice(0, 280)}`); if (recentErrors.length > 8) recentErrors.shift(); };
window.addEventListener('error', (e) => noteError(e.message || 'error'));
window.addEventListener('unhandledrejection', (e) => noteError(e.reason?.message || e.reason || 'rejection'));
const local = loadLocal();
let me = null;          // ผู้ใช้ที่ล็อกอินอยู่
let personas = [];      // ตัวตนของผู้เล่น (สูงสุด 3)
const PERSONA_MAX = 3;
let buddies = [];
let chats = [];         // รายการแชทของฉัน (ไม่มีข้อความ)
let current = null;     // { buddy, chat }
let sending = false;
let afterLogin = null;  // งานที่รอทำหลังล็อกอิน
let authMode = 'login';
let googleLogin = false;
let googleMissing = [];
let adsCfg = null;          // ค่าโฆษณาแลกเหรียญจาก /api/status (null = ปิด)
let donateCfg = null;
let topupCfg = null;        // ระบบเติมเหรียญผ่านพร้อมเพย์ (null = ยังไม่ตั้ง PROMPTPAY_ID)       // ค่าสนับสนุนค่า AI ผ่านพร้อมเพย์จาก /api/status (null = ปิด)

/* ---------- ข้อมูลในเครื่อง (แค่สถานะหน้าแจ้งเตือน) ---------- */
function loadLocal() {
  try { return { seenGate: false, ...JSON.parse(localStorage.getItem(LOCAL_KEY)) }; }
  catch { return { seenGate: false }; }
}
function saveLocal() {
  try { localStorage.setItem(LOCAL_KEY, JSON.stringify(local)); } catch {}
}

/* ---------- เรียก API ---------- */
// คำขอที่ค้างนานเกินไปจะถูกยกเลิกเอง แล้วลองใหม่อัตโนมัติ (เฉพาะ GET ที่ส่งซ้ำได้ปลอดภัย)
const API_TIMEOUT = 25000;
// GET ปกติตอบภายในเสี้ยววินาที ถ้าครั้งแรกเงียบเกิน 10 วินาทีมักเป็นเพราะเน็ตมือถือหลุด: ตัดแล้วต่อใหม่เลย ไม่ต้องรอครบ 25 วินาที
const GET_FIRST_TIMEOUT = 10000;

function apiError(status, data) {
  const err = new Error(data.error || `เซิร์ฟเวอร์ตอบกลับ ${status}`);
  err.status = status;
  err.code = data.code || '';
  if (data.retryAfter) err.retryAfter = data.retryAfter;
  return err;
}
function linkError(e) {
  const slow = e.name === 'AbortError';
  return Object.assign(new Error(slow ? 'เซิร์ฟเวอร์ตอบช้าเกินไป' : 'เชื่อมต่อไม่ได้ เช็กอินเทอร์เน็ตแล้วลองใหม่'), { code: slow ? 'timeout' : 'network', status: 0 });
}
function sessionGone(path) {
  if (!me || path.startsWith('/api/auth/')) return;
  setMe(null);
  openAuth('login');
}

// คำขอที่หน้า index.html ส่งไปก่อนแล้ว (ใช้ได้ครั้งเดียว)
function takeEarly(path, method) {
  const p = method === 'GET' ? window.__early?.[path] : null;
  if (p) delete window.__early[path];
  return p;
}

/* ---------- สถานะการเชื่อมต่อ: บอกผู้เล่นว่าเกิดอะไรขึ้น แล้วต่อให้เอง ---------- */
const CONN_TEXT = {
  offline: 'อินเทอร์เน็ตหลุดอยู่ กลับมาเมื่อไรจะต่อให้เอง',
  down: 'ยังติดต่อเซิร์ฟเวอร์ไม่ได้ กำลังลองใหม่ให้เอง',
  updating: 'กำลังอัปเดตเซิร์ฟเวอร์ รอสักครู่ เดี๋ยวไปต่อให้เอง',
  fresh: 'แอปมีเวอร์ชันใหม่แล้ว',
};
const CONN_WAITS = [2, 4, 8, 15, 30];
const conn = { kind: '', polls: 0, timer: 0, checking: false, version: 0, newer: 0, skipped: 0 };

function showConn(kind) {
  conn.kind = kind;
  let el = $('#conn-note');
  if (!kind) { el?.remove(); return; }
  if (!el) {
    el = document.createElement('div');
    el.id = 'conn-note';
    el.setAttribute('role', 'status');
    document.body.append(el);
    el.addEventListener('click', (e) => {
      const act = e.target.closest('[data-conn]')?.dataset.conn;
      if (act === 'reload') { saveDraft(); saveBoot(); location.reload(); }
      if (act === 'later') { conn.skipped = conn.newer; showConn(''); }
    });
  }
  el.className = `conn-note${kind === 'fresh' ? ' is-new' : ''}`;
  el.innerHTML = `<i class="conn-dot"></i><span>${CONN_TEXT[kind]}</span>${kind === 'fresh' ? '<button type="button" data-conn="reload">เปิดเลย</button><button type="button" class="conn-later" data-conn="later">ไว้ก่อน</button>' : ''}`;
}

// คำขอพลาดเพราะติดต่อไม่ได้: ถามเซิร์ฟเวอร์ตรงๆ ก่อนว่าล่มจริงไหม ถ้าแค่สะดุดครั้งเดียวไม่ต้องรบกวนผู้เล่น
async function checkConn() {
  if (conn.checking) return;
  conn.checking = true;
  clearTimeout(conn.timer);
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 8000);
  let kind = '';
  try {
    const res = await fetch('/api/health', { cache: 'no-store', credentials: 'same-origin', signal: ctl.signal });
    if (!res.ok && res.status !== 404) kind = (await res.json().catch(() => ({}))).code === 'updating' ? 'updating' : 'down';
    noteVersion(res);
  } catch { kind = navigator.onLine === false ? 'offline' : 'down'; }
  clearTimeout(t);
  conn.checking = false;
  const was = conn.kind && conn.kind !== 'fresh';
  if (kind) {
    if (conn.kind !== kind) showConn(kind);
    conn.timer = setTimeout(checkConn, CONN_WAITS[Math.min(conn.polls++, CONN_WAITS.length - 1)] * 1000);
    return;
  }
  conn.polls = 0;
  if (was) { showConn(''); toast('กลับมาเชื่อมต่อแล้ว'); backOnline(); }
}
// ต่อได้แล้ว: เติมข้อมูลที่ค้างอยู่ โดยไม่เปลี่ยนหน้าและไม่แตะข้อความที่พิมพ์ไว้
function backOnline() {
  if (bootStale) refreshBoot();
  if (currentView === 'chat' && current && !sending) refreshCurrentChat();
}
const isDown = (e) => e.code === 'network' || e.code === 'timeout' || e.code === 'db_busy' || (!e.code && (e.status === 429 || e.status >= 502));
function noteDown(e) { if (isDown(e) && conn.kind !== 'offline' && conn.kind !== 'down') checkConn(); }

// เซิร์ฟเวอร์บอกเลขรุ่นมากับทุกคำตอบ: ใหม่กว่าตอนเปิดหน้านี้ = มีอัปเดตระหว่างที่เปิดค้างไว้
function noteVersion(res) {
  const v = Number(res.headers?.get('X-App-Version')) || 0;
  if (!v) return;
  if (!conn.version) { conn.version = v; return; }
  if (v > conn.version && v > conn.newer) conn.newer = v;
  // ไม่ชวนรีเฟรชตอนกำลังกรอกฟอร์มหรือเปิดหน้าต่างอยู่ จะได้ไม่เสียของที่ยังไม่บันทึก
  const calm = ['home', 'chats', 'chat'].includes(currentView) && !sending && !document.body.classList.contains('dream-open') && !document.querySelector('.modal:not([hidden])');
  if (conn.newer > conn.skipped && !conn.kind && calm) showConn('fresh');
}

// เซิร์ฟเวอร์ตอบว่า "กำลังอัปเดต" ก่อนเริ่มทำคำขอเสมอ จึงส่งซ้ำได้ทุกแบบโดยไม่มีอะไรเกิดซ้อน
async function throughUpdate(run) {
  for (let i = 0; ; i++) {
    try {
      const r = await run();
      if (conn.kind === 'updating' && !conn.checking) checkConn();
      return r;
    } catch (e) {
      if (e.code !== 'updating' || i >= 6) { noteDown(e); throw e; }
      const bootText = $('#boot .boot-text');
      if (bootText) bootText.textContent = 'กำลังอัปเดตเซิร์ฟเวอร์ รอสักครู่นะ…';
      if (!conn.kind || conn.kind === 'fresh') { showConn('updating'); conn.timer = setTimeout(checkConn, 5000); }
      await new Promise((r) => setTimeout(r, Math.min(6, (e.retryAfter || 2) + i) * 1000));
    }
  }
}
const api = (path, opts) => throughUpdate(() => apiOnce(path, opts));
const replyApi = (path, opts) => throughUpdate(() => replyOnce(path, opts));

async function apiOnce(path, { method = 'GET', body, timeout, retries } = {}) {
  const tries = retries ?? (method === 'GET' ? 2 : 0);
  let res;
  for (let attempt = 0; ; attempt++) {
    const ctl = new AbortController();
    const limit = timeout || (method === 'GET' && attempt === 0 && tries > 0 ? GET_FIRST_TIMEOUT : API_TIMEOUT);
    const early = attempt === 0 ? takeEarly(path, method) : null;
    let timer;
    try {
      if (early) {
        res = await Promise.race([early, new Promise((_, rej) => { timer = setTimeout(() => rej(Object.assign(new Error('timeout'), { name: 'AbortError' })), limit); })]);
      } else timer = setTimeout(() => ctl.abort(), limit);
      if (!early) res = await fetch(path, {
        method,
        headers: body ? { 'Content-Type': 'application/json' } : {},
        body: body ? JSON.stringify(body) : undefined,
        credentials: 'same-origin',
        signal: ctl.signal,
      });
      clearTimeout(timer);
      // เซิร์ฟเวอร์กำลัง deploy หรือสะดุดชั่วคราว: GET ลองใหม่ได้
      if (res.status >= 502 && res.status <= 504 && attempt < tries) throw Object.assign(new Error('busy'), { transient: true });
      break;
    } catch (e) {
      clearTimeout(timer);
      if (attempt < tries) { await new Promise((r) => setTimeout(r, 800 * (attempt + 1))); continue; }
      if (e.transient) break;
      throw linkError(e);
    }
  }
  noteVersion(res);
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) sessionGone(path);
  if (!res.ok) throw apiError(res.status, data);
  return data;
}

// ขอคำตอบจากบัดดี้แบบสตรีม: ข้อความทยอยขึ้นระหว่างที่ AI พิมพ์ แล้วจบด้วยข้อมูลชุดเดียวกับ api() ปกติ
// เซิร์ฟเวอร์ส่งสัญญาณทุก 5 วินาที ถ้าเงียบเกินนี้แปลว่าเน็ตหลุดแล้ว (เดิมต้องรอ 50 วินาทีถึงจะรู้)
const STREAM_SILENCE = 16000;
const CAN_STREAM = typeof ReadableStream === 'function' && 'body' in Response.prototype;
async function replyOnce(path, { method = 'POST', body } = {}) {
  const chatId = current?.chat.id;
  const ctl = new AbortController();
  let timer;
  const alive = () => { clearTimeout(timer); timer = setTimeout(() => ctl.abort(), CAN_STREAM ? STREAM_SILENCE : 50000); };
  alive();
  setLive('', chatId);
  try {
    let res;
    try {
      res = await fetch(path, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...body, stream: CAN_STREAM }),
        credentials: 'same-origin',
        signal: ctl.signal,
      });
      noteVersion(res);
      if (!res.ok || !/event-stream/i.test(res.headers.get('Content-Type') || '') || !res.body) {
        const data = await res.json().catch(() => ({}));
        if (res.status === 401) sessionGone(path);
        if (!res.ok) throw apiError(res.status, data);
        return data;
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      let text = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        alive();
        buf += dec.decode(value, { stream: true });
        const events = buf.split('\n\n');
        buf = events.pop();
        for (const ev of events) {
          const type = /^event: (\w+)$/m.exec(ev)?.[1];
          if (!type) continue;
          const data = JSON.parse(/^data: (.*)$/m.exec(ev)?.[1] || '{}');
          if (type === 'delta') { text += data.text; setLive(text, chatId); }
          else if (type === 'reset') { text = ''; setLive('', chatId); }
          else if (type === 'done') return data;
          else if (type === 'error') throw apiError(data.status || 500, data);
        }
      }
      throw new Error('stream ended'); // จบโดยไม่มีคำตอบฉบับจริง = การเชื่อมต่อขาด
    } catch (e) {
      throw e.status ? e : linkError(e);
    }
  } finally {
    clearTimeout(timer);
  }
}

// ข้อความที่บัดดี้กำลังพิมพ์ แสดงในฟอง #live-reply (อัปเดตไม่เกินเฟรมละครั้ง)
const live = { text: '', chatId: null, frame: 0 };
function setLive(text, chatId) {
  live.text = text;
  live.chatId = chatId;
  if (!live.frame) live.frame = requestAnimationFrame(() => { live.frame = 0; paintLive(); });
}
// คำตอบที่ยังพิมพ์ไม่จบ: ซ่อนบรรทัดคะแนน [rel ±N] และบรรทัดในวงเล็บที่ยังมาไม่ครบ แล้วปิดเครื่องหมาย * ที่ค้างให้ชั่วคราว
function livePreview(raw) {
  let t = String(raw || '').replace(/[“”„]/g, '"').replace(/\*\*+/g, '*');
  t = t.replace(/^[ \t]*\[\s*(?:rel|relationship|ความสัมพันธ์)[^\]\n]*\][ \t]*\n?/gim, '').trimStart();
  if (/^\[[^\]\n]*$/.test(t)) return '';
  t = t.replace(/\n\s*\[[^\]\n]*$/, '').replace(/\n{2,}/g, '\n').replace(/\s*\*\s*$/, (m, at, all) => ((all.match(/\*/g) || []).length % 2 ? '' : m));
  return (t.match(/\*/g) || []).length % 2 ? `${t}*` : t;
}
// ผู้เล่นเลือกได้ว่าจะรอคำตอบครบแล้วขึ้นทีเดียว (ค่าเริ่มต้น) หรือดูข้อความทยอยขึ้น
// ต่างกันแค่การแสดงผล: เซิร์ฟเวอร์ยังส่งมาทีละส่วนเหมือนกัน จะได้รู้เร็วว่าเน็ตหลุดหรือโมเดลค้างทั้งสองแบบ
const REPLY_MODES = {
  whole: { ico: 'chat', name: 'รอครบแล้วขึ้นทีเดียว', desc: 'เห็นบัดดี้กำลังพิมพ์ แล้วคำตอบขึ้นมาทั้งหมดพร้อมกัน' },
  live: { ico: 'spark', name: 'ทยอยขึ้นแบบเรียลไทม์', desc: 'เริ่มอ่านได้เลยระหว่างที่บัดดี้กำลังพิมพ์' },
};
const replyMode = () => (local.replyMode === 'live' ? 'live' : 'whole');
function renderReplyMode() {
  $('#reply-mode').innerHTML = Object.entries(REPLY_MODES).map(([id, m]) => `
    <button class="level-opt" role="radio" aria-checked="${id === replyMode()}" data-reply-mode="${id}" type="button">
      <span class="ico">${ic(m.ico)}</span>
      <span><b>${m.name}</b><span class="d">${m.desc}</span></span>
    </button>`).join('');
}

function paintLive() {
  const el = $('#live-reply');
  if (!el || current?.chat.id !== live.chatId) return;
  const shown = livePreview(live.text);
  if (replyMode() === 'whole') {
    const now = shown ? 'whole' : '';
    if ((el.dataset.typed || '') === now) return;
    el.innerHTML = TYPING_DOTS + (now ? '<small class="typing-note">กำลังพิมพ์คำตอบ…</small>' : '');
    el.dataset.typed = now;
    return;
  }
  if (!shown) {
    if (el.dataset.typed) { el.innerHTML = TYPING_DOTS; delete el.dataset.typed; }
    return;
  }
  el.dataset.typed = '1';
  const sc = $('#chat-scroll');
  const follow = sc.scrollHeight - sc.scrollTop - sc.clientHeight < 140; // เลื่อนขึ้นไปอ่านของเก่าอยู่: ไม่ดึงจอลงมา
  el.innerHTML = rich(fillVars(shown, current.buddy.name));
  if (follow) sc.scrollTop = sc.scrollHeight;
}

/* ---------- ตัวช่วย ---------- */
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const userName = () => personas.find((p) => p.active)?.name || me?.displayName || 'คุณ';
function fillVars(text, charName) {
  return String(text || '').replace(/\{\{\s*(user|char|buddy)\s*\}\}/gi, (_, v) =>
    v.toLowerCase() === 'user' ? userName() : charName,
  );
}

// [บรรทัดสถานะ] บรรทัดแรกเป็นแถบเล็ก *การกระทำ* เป็นตัวเอียง ส่วนที่เหลือเป็นคำพูด
function rich(text, mine = false) {
  let t = String(text || '');
  let head = '';
  const m = t.match(/^\s*\[([^\]\n]+)\][ \t]*\n?/);
  if (m) {
    const parts = m[1].split('|').map((x) => x.trim()).filter(Boolean);
    head = `<span class="status-line">${parts.map((x) => `<span>${esc(x)}</span>`).join('')}</span>`;
    t = t.slice(m[0].length);
  }
  // ตัวเน้น: ข้อความของผู้ใช้ที่อยู่ใน "..." หรือ “...” / ของบัดดี้ใช้ €...€ (ข้อความเก่าที่ใช้ € ยังแสดงเหมือนเดิม)
  const emph = (h) => {
    let out = h.replace(/€([^€\n]+)€/g, '<mark class="emph">$1</mark>');
    if (mine) out = out.replace(/(?:&quot;|“)([^\n]+?)(?:&quot;|”)/g, '<mark class="emph">$1</mark>');
    return out;
  };
  return head + t
    .split(/(\*[^*]+\*)/g)
    .filter((p) => p !== '')
    .map((p) => (/^\*[^*]+\*$/.test(p)
      ? `<span class="act">${emph(esc(p.slice(1, -1).trim()))}</span>`
      : `<span class="say">${emph(esc(p))}</span>`))
    .join('')
    .replace(/\n/g, '<br>');
}

// แท็ก [rel ±N] บรรทัดแรกของคำตอบบัดดี้ = ค่าความสัมพันธ์ที่เปลี่ยน แสดงเป็นป้ายแทน
function splitRel(content) {
  const m = String(content || '').match(/^\s*\[rel\s*([+-]?\d+)\][ \t]*\n?/i);
  return m ? { rel: Number(m[1]), text: content.slice(m[0].length) } : { rel: 0, text: content };
}

let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), 2600);
}

function timeAgo(ts) {
  const m = Math.floor((Date.now() - ts) / 60000);
  if (m < 1) return 'เมื่อกี้';
  if (m < 60) return `${m} นาที`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} ชม.`;
  return `${Math.floor(h / 24)} วัน`;
}

/* ---------- รูปบัดดี้ (ภาพวาดชั่วคราว จนกว่าเฟส 3 จะอัปโหลดรูปได้) ---------- */
function portrait(b, id = 'p') {
  if (b.avatarUrl) return `<img class="pimg" src="${esc(b.avatarUrl)}" alt="${esc(b.name)}" loading="lazy" decoding="async">`;
  const [c1, c2] = b.colors;
  const gid = `g-${b.id}-${id}`;
  const hair = b.gender === 'หญิง'
    ? `<path d="M58 98c0-30 18-50 42-50s42 20 42 50v62c-8 4-16 6-22 6V112H80v54c-6 0-14-2-22-6z" fill="#0d0a10" opacity=".85"/>`
    : `<path d="M64 92c0-24 16-40 36-40s36 16 36 40c-6-10-18-16-36-16s-30 6-36 16z" fill="#0d0a10" opacity=".85"/>`;
  return `<svg viewBox="0 0 200 266" preserveAspectRatio="xMidYMin slice" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${esc(b.name)}">
    <defs><linearGradient id="${gid}" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs>
    <rect width="200" height="266" fill="url(#${gid})"/>
    <circle cx="160" cy="40" r="70" fill="#fff" opacity=".06"/>
    <path d="M30 266c4-50 34-74 70-74s66 24 70 74z" fill="#000" opacity=".45"/>
    <rect x="88" y="150" width="24" height="30" rx="10" fill="#000" opacity=".45"/>
    <ellipse cx="100" cy="112" rx="34" ry="40" fill="#000" opacity=".45"/>
    ${hair}
    <text x="100" y="246" text-anchor="middle" font-size="26">${b.emoji}</text>
  </svg>`;
}

function sceneArt(b, item, i) {
  const caption = typeof item === 'string' ? item : item.caption || '';
  if (item.url) return `<figure><img class="pimg" src="${esc(item.url)}" alt="${esc(caption)}" loading="lazy">${caption ? `<figcaption>${esc(caption)}</figcaption>` : ''}</figure>`;
  const [c1, c2] = b.colors;
  const gid = `s-${b.id}-${i}`;
  return `<figure><svg viewBox="0 0 100 100" preserveAspectRatio="none" width="100%" height="100%">
      <defs><linearGradient id="${gid}" gradientTransform="rotate(${[0, 60, 120][i % 3]} .5 .5)">
        <stop offset="0" stop-color="${c2}"/><stop offset="1" stop-color="${c1}"/></linearGradient></defs>
      <rect width="100" height="100" fill="url(#${gid})"/>
      <circle cx="${25 + i * 25}" cy="30" r="18" fill="#fff" opacity=".08"/>
    </svg><figcaption>${esc(caption)}</figcaption></figure>`;
}

/* ---------- จำตำแหน่งไว้ รีเฟรชแล้วกลับมาที่เดิม ---------- */
const NAV_KEY = 'buddyai:nav';
function readNav() {
  try { return JSON.parse(sessionStorage.getItem(NAV_KEY)) || {}; } catch { return {}; }
}
function saveNav(patch) {
  try { sessionStorage.setItem(NAV_KEY, JSON.stringify({ ...readNav(), ...patch })); } catch {}
}
let navTimer = 0;
function saveScrollSoon() {
  clearTimeout(navTimer);
  navTimer = setTimeout(() => {
    if (currentView === 'chat') {
      const sc = $('#chat-scroll');
      saveNav({ chatScroll: sc.scrollTop, chatAtBottom: sc.scrollHeight - sc.scrollTop - sc.clientHeight < 80 });
    } else saveNav({ y: window.scrollY });
  }, 250);
}
function saveDraft() {
  if (!current) return;
  const drafts = readNav().drafts || {};
  const v = $('#input').value;
  if (v) drafts[current.chat.id] = v.slice(0, 2000); else delete drafts[current.chat.id];
  saveNav({ drafts });
}

// เปิดเว็บใหม่ (หรือรีเฟรช): กลับไปหน้าเดิม แชทเดิม และตำแหน่งเดิม
async function restoreNav() {
  const params = new URLSearchParams(location.search);
  if (params.has('buddy') || params.has('user') || params.has('login')) return;
  const nav = readNav();
  if (nav.view === 'chat' && nav.chatId && me) {
    await openChat(nav.chatId, { quiet: true });
    if (currentView === 'chat') {
      const sc = $('#chat-scroll');
      requestAnimationFrame(() => { sc.scrollTop = nav.chatAtBottom === false ? nav.chatScroll || 0 : sc.scrollHeight; });
    }
    return;
  }
  if (['chats', 'lab', 'profile', 'settings', 'editor', 'wizard'].includes(nav.view) && me) {
    show(nav.view === 'editor' || nav.view === 'wizard' ? 'lab' : nav.view);
    if (nav.y) setTimeout(() => window.scrollTo(0, nav.y), 120);
  }
}

/* ---------- การนำทาง ---------- */
let currentView = 'home';
let swipe = null; // การปัดเปลี่ยนหน้า (swipe.js)
// หน้าใหม่เลื่อนเข้ามาจากทางเดียวกับที่ปัดไป: เมนูเรียงซ้ายไปขวา ส่วนหน้าย่อยอยู่ทางขวาของหน้าที่เปิดมา
const VIEW_ORDER = { home: 0, chats: 1, chat: 1.5, lab: 2, profile: 3, settings: 3.5 };
function show(view) {
  if ((view === 'chats' || view === 'lab' || view === 'wizard') && !me) return openAuth('login', () => show(view));
  swipe?.stop();
  if (view !== 'chat') stopPicking({ render: false });
  const side = Math.sign(VIEW_ORDER[view] - VIEW_ORDER[currentView]); // 0 หรือ NaN = ใช้ภาพเคลื่อนไหวเดิม
  const moved = view !== currentView;
  currentView = view;
  closeTray();
  document.querySelectorAll('.view').forEach((v) => {
    const on = v.id === `view-${view}`;
    v.classList.toggle('active', on);
    if (!moved) return;
    v.classList.remove('swiped-in');
    v.classList.toggle('from-right', on && side > 0 && view !== 'chat');
    v.classList.toggle('from-left', on && side < 0);
  });
  document.body.classList.toggle('in-chat', view === 'chat');
  if (view === 'chats') loadChatList();
  if (view === 'settings') { renderSettings(); loadBugs(); loadInvite(); loadSettingsPanels(); }
  if (view === 'profile') { renderProfilePage(); loadMyProfile(); loadProfileStats(); }
  if (view === 'lab') renderLab();
  saveNav({ view, y: 0, ...(view === 'chat' ? {} : { chatId: null }) });
  const navView = view === 'editor' || view === 'wizard' ? 'lab' : view === 'settings' ? 'profile' : view;
  document.querySelectorAll('[data-nav]').forEach((b) => b.classList.toggle('active', b.dataset.nav === navView));
  window.scrollTo(0, 0);
}

function level() { return me?.level || 1; }

function applyLevel() {
  const lv = LEVELS[level()];
  document.body.dataset.level = level();
  document.querySelectorAll('[data-level-pill]').forEach((el) => (el.innerHTML = `${ic(lv.ico)}${lv.name}`));
}

let promptPanelFor = undefined;
let buddiesLoaded = false;
function setMe(user) {
  me = user;
  $('#user-chip').textContent = me ? `@${me.username}` : 'เข้าสู่ระบบ';
  $('#user-chip').classList.toggle('amazing', !!me?.perks?.active);
  applyTheme();
  renderWallet();
  renderSpecialChip();
  applyLevel();
  renderSettings();
  renderProfilePage();
  loadBuddyLevels();
  // โหลดช่อง System Prompt ใหม่เมื่อเปลี่ยนบัญชี
  if ((me?.id ?? null) !== promptPanelFor) {
    promptPanelFor = me?.id ?? null;
    if (currentView === 'settings') { loadSettingsPanels(); loadBugs(); loadInvite(); }
    loadPersonas();
    loadShortcuts();
    if (buddiesLoaded) refreshBuddies();
    profileStats = null;
    closePfEdit({ force: true });
    if (currentView === 'profile') { loadMyProfile(); loadProfileStats(); }
  }
}

// แผงผู้พัฒนาและ System Prompt อยู่ในหน้าตั้งค่าหน้าเดียว: โหลดตอนเปิดหน้านั้น ไม่ต้องโหลดทุกครั้งที่เปิดแอป
let settingsPanelsFor;
function loadSettingsPanels() {
  if (settingsPanelsFor === (me?.id ?? null)) return;
  settingsPanelsFor = me?.id ?? null;
  loadPromptPanel();
  loadReports();
  loadAdminStats();
  loadAnnAdmin();
}

/* ---------- หลายบัญชีในเครื่องเดียว ---------- */
let accounts = [];
let accountsMax = 5;
async function loadAccounts() {
  try {
    const r = await api('/api/accounts', { retries: 1 });
    accounts = r.accounts || [];
    accountsMax = r.max || 5;
  } catch { accounts = []; }
  renderAccounts();
}

function accAvatar(a) {
  return `<span class="acc-av">${a.avatarUrl ? `<img src="${esc(a.avatarUrl)}" alt="">` : esc(a.emoji)}</span>`;
}

function accRow(a, withRemove) {
  return `<div class="acc-row${a.current ? ' on' : ''}">
    <button class="acc-main" type="button" ${a.current ? 'disabled' : `data-acc-switch="${esc(a.username)}"`}>
      ${accAvatar(a)}<span><b>${esc(a.displayName)}</b><small>@${esc(a.username)}${a.current ? ' · ใช้อยู่' : ' · แตะเพื่อสลับ'}</small></span></button>
    ${withRemove && !a.current ? `<button class="icon-btn" type="button" data-acc-remove="${esc(a.username)}" aria-label="เอา @${esc(a.username)} ออกจากเครื่องนี้">${ic('close')}</button>` : ''}
  </div>`;
}

function renderAccounts() {
  const others = accounts.filter((a) => !a.current);
  if ($('#acc-list')) $('#acc-list').innerHTML = accounts.map((a) => accRow(a, true)).join('');
  if ($('#acc-add')) $('#acc-add').hidden = accounts.length >= accountsMax;
  if ($('#logout-all')) $('#logout-all').hidden = others.length === 0;
  const guest = $('#guest-accounts');
  if (guest) {
    guest.hidden = !!me || !others.length;
    guest.innerHTML = others.length ? `<div class="field-label">บัญชีในเครื่องนี้</div>${others.map((a) => accRow(a, true)).join('')}` : '';
  }
  const auth = $('#auth-accounts');
  if (auth) {
    auth.hidden = !!me || !others.length;
    auth.innerHTML = others.length ? `<div class="field-label">กลับไปใช้บัญชีที่เข้าไว้</div>${others.map((a) => accRow(a, false)).join('')}<div class="divider"><span>หรือเข้าบัญชีอื่น</span></div>` : '';
  }
}

// สลับบัญชีแล้วโหลดหน้าใหม่ทั้งหมด (แชท เหรียญ ตัวตน เป็นของบัญชีใหม่)
async function switchAccount(username) {
  try {
    await api('/api/accounts/switch', { method: 'POST', body: { username } });
    clearBoot();
    saveNav({ view: 'home', chatId: null, y: 0 });
    location.reload();
  } catch (e) { toast(e.message); loadAccounts(); }
}

async function addAccount() {
  if (accounts.length >= accountsMax) return toast(`เข้าไว้ได้สูงสุด ${accountsMax} บัญชี`);
  try {
    await api('/api/accounts/add', { method: 'POST' });
    clearBoot();
    setMe(null);
    chats = [];
    await loadAccounts();
    show('home');
    openAuth('login');
  } catch (e) { toast(e.message); }
}

async function removeSavedAccount(username) {
  if (!confirm(`เอา @${username} ออกจากเครื่องนี้? (ต้องเข้าสู่ระบบใหม่ถ้าจะใช้อีก)`)) return;
  try { await api('/api/accounts/remove', { method: 'POST', body: { username } }); } catch (e) { toast(e.message); }
  loadAccounts();
}

async function doLogout(all = false) {
  if (all && !confirm('ออกจากระบบทุกบัญชีในเครื่องนี้?')) return;
  let r = {};
  clearChatCaches(all);
  clearBoot();
  try { r = await api('/api/auth/logout', { method: 'POST', body: { all } }); } catch {}
  if (r.user) {
    // ยังมีบัญชีอื่นในเครื่อง: สลับไปใช้บัญชีถัดไปเลย
    saveNav({ view: 'home', chatId: null, y: 0 });
    toast(`ออกจากระบบแล้ว สลับไปใช้ @${r.user.username}`);
    setTimeout(() => location.reload(), 600);
    return;
  }
  setMe(null);
  chats = [];
  show('home');
  loadAccounts();
  toast('ออกจากระบบแล้ว');
}

/* ---------- เข้าสู่ระบบ / สมัครสมาชิก ---------- */
function openAuth(mode = 'login', next = null) {
  afterLogin = next;
  setAuthMode(mode);
  $('#auth-error').hidden = true;
  $('#auth').hidden = false;
  renderAccounts();
  $('#auth-form').username.focus();
}
function closeAuth() { $('#auth').hidden = true; afterLogin = null; }

function setAuthMode(mode) {
  authMode = mode;
  document.querySelectorAll('[data-tab]').forEach((t) => t.setAttribute('aria-selected', String(t.dataset.tab === mode)));
  const reg = mode === 'register';
  document.querySelectorAll('[data-register-only]').forEach((el) => (el.hidden = !reg));
  $('#auth-form').password.autocomplete = reg ? 'new-password' : 'current-password';
  $('#auth-form').password.placeholder = reg ? 'รหัสผ่าน (อย่างน้อย 8 ตัว)' : 'รหัสผ่าน';
  $('#auth-submit').textContent = reg ? 'สมัครสมาชิก' : 'เข้าสู่ระบบ';
}

async function submitAuth(e) {
  e.preventDefault();
  const f = e.currentTarget;
  const body = { username: f.username.value.trim(), password: f.password.value };
  if (authMode === 'register') body.displayName = f.displayName.value.trim();
  const invite = authMode === 'register' ? (f.invite.value.trim() || localStorage.getItem(INVITE_KEY) || '') : '';
  const btn = $('#auth-submit');
  btn.disabled = true;
  try {
    const { user } = await api(`/api/auth/${authMode}`, { method: 'POST', body });
    setMe(user);
    f.reset();
    const next = afterLogin;
    closeAuth();
    toast(authMode === 'register' ? `ยินดีต้อนรับ ${user.displayName}` : `ยินดีต้อนรับกลับ ${user.displayName}`);
    loadAccounts();
    if (invite) await useStoredInvite(invite);
    await refreshChats();
    if (next) next();
  } catch (err) {
    $('#auth-error').textContent = err.message;
    $('#auth-error').hidden = false;
  } finally {
    btn.disabled = false;
  }
}

/* ---------- ลานบัดดี้ ---------- */
function cardBadge(b) {
  if (b.mine && b.status === 'draft') return `<span class="badge">${ic('pen')}แบบร่าง</span>`;
  if (b.mine && b.hasDraft) return `<span class="badge">${ic('pen')}มีแบบร่าง</span>`;
  if (b.status === 'hidden') return `<span class="badge">${ic('eye-off')}ถูกซ่อน</span>`;
  if (b.mine && b.status === 'pending') return `<span class="badge">${ic('clock')}รอแอดมินตรวจ</span>`;
  if (b.mine && b.visibility === 'public' && b.status === 'active' && !b.reviewed) return `<span class="badge">${ic('clock')}รอตรวจ</span>`;
  if (b.mine && b.status === 'rejected') return `<span class="badge">${ic('eye-off')}ไม่ผ่านการตรวจ</span>`;
  if (b.mine && b.visibility !== 'public') return `<span class="badge">${ic('lock')}ส่วนตัว</span>`;
  if (b.mine) return `<span class="badge">${ic('flask')}ของฉัน</span>`;
  return '';
}

function awardHtml(b) {
  if (!b.badge) return '';
  return `<span class="award ${b.badge.id}">${ic(BADGE_ICON[b.badge.id] || 'star')}${esc(b.badge.name)}</span>`;
}

function bondChip(bond) {
  if (!bond || !bond.points) return '';
  return `<span class="bondchip">${bondMeter(bond)}${esc(bond.name)}</span>`;
}

// เฟส 6: เรียงลานบัดดี้
let sortMode = 'all';
function sortBuddies(list, mode) {
  const by = (f) => [...list].sort((a, b) => f(b) - f(a));
  if (mode === 'hot') return by((b) => b.chats || 0);
  if (mode === 'new') return by((b) => b.createdAt || b.updatedAt || 0).filter((b) => b.userMade);
  if (mode === 'bond') return by((b) => b.bond?.points || 0).filter((b) => (b.bond?.points || 0) > 0);
  if (mode === 'award') return by((b) => b.chats || 0).filter((b) => b.badge);
  if (mode === 'liked') return by((b) => b.likes || 0).filter((b) => b.likes > 0);
  return list;
}

const cardHtml = (b) => `<button class="card" data-buddy="${b.id}" type="button">
        <div class="card-img">${portrait(b, 'card')}<span class="age">${b.age} ปี</span>${cardBadge(b)}${awardHtml(b)}</div>
        <div class="card-body">
          <div class="card-name">${esc(b.name)}${vBadge(b, true)}</div>
          <div class="card-job">${esc(b.job)}</div>
          <div class="card-tagline">${esc(fillVars(b.tagline, b.name))}</div>
          <div class="card-stats"><span>${ic('chat')}${(b.chats || 0).toLocaleString()}</span>${b.likes ? `<span>${ic('heart')}${b.likes.toLocaleString()}</span>` : ''}${b.rating ? `<span>${ic('star')}${b.rating.avg}</span>` : ''}${bondChip(b.bond)}</div>
        </div>
      </button>`;

// วาดการ์ดใหม่เฉพาะใบที่ข้อมูลเปลี่ยน (เช่น กดถูกใจ คุยแล้วความสนิทขึ้น) ไม่ล้างทั้งหน้า
// รูปจึงไม่ต้องโหลดใหม่และการ์ดไม่กระพริบ แอนิเมชันเลื่อนขึ้นเล่นเฉพาะตอนสลับหมวด
let gridKey = '';
const gridCache = new Map();
function renderGrid({ animate = false } = {}) {
  const grid = $('#buddy-grid');
  const q = $('#search').value.trim().toLowerCase();
  let list = buddies.filter((b) => b.status !== 'draft').filter((b) => !q || [b.name, b.job, b.tagline, ...b.tags].join(' ').toLowerCase().includes(q));
  list = sortBuddies(list, sortMode);
  const key = list.map((b) => b.id).join(',');
  const htmls = list.map(cardHtml);
  if (list.length && key === gridKey && grid.children.length === list.length) {
    list.forEach((b, i) => {
      if (gridCache.get(b.id) === htmls[i]) return;
      gridCache.set(b.id, htmls[i]);
      const t = document.createElement('template');
      t.innerHTML = htmls[i];
      grid.children[i].replaceWith(t.content.firstElementChild);
    });
    return;
  }
  gridKey = key;
  gridCache.clear();
  list.forEach((b, i) => gridCache.set(b.id, htmls[i]));
  grid.classList.toggle('anim', animate);
  const emptyMsg = { bond: 'ยังไม่สนิทกับบัดดี้ตัวไหน ลองทักไปคุยดูสิ', award: 'ยังไม่มีบัดดี้ที่ได้รางวัล มาช่วยกันคุยกันเถอะ', new: 'ยังไม่มีบัดดี้ที่ปั้นใหม่ ไปปั้นที่ Buddy Lab ได้เลย', liked: 'ยังไม่มีใครกดถูกใจ กดหัวใจในหน้าบัดดี้ที่ชอบได้เลย' }[sortMode];
  grid.innerHTML = list.length ? htmls.join('') : `<p class="empty">${q ? 'ไม่พบบัดดี้ที่ค้นหา' : emptyMsg || 'ยังไม่มีบัดดี้'}</p>`;
  if (!list.length) gridKey = '';
}

/* ---------- หน้าต่างแนะนำบัดดี้ ---------- */
const latestChatFor = (buddyId) => chats.find((c) => c.buddyId === buddyId);

function openBuddy(id) {
  const b = buddies.find((x) => x.id === id) || (current?.buddy.id === id ? current.buddy : null);
  if (!b) return;
  $('#bm-hero').innerHTML = portrait(b, 'hero');
  $('#bm-name').innerHTML = esc(b.name) + vBadge(b);
  $('#bm-meta').textContent = `${b.gender} · ${b.age} ปี · ${b.job}`;
  $('#bm-tagline').textContent = fillVars(b.tagline, b.name);
  $('#bm-tags').innerHTML = b.tags.map((t) => `<span class="tag">${esc(t)}</span>`).join('');
  $('#bm-stats').innerHTML =
    `<span class="stat-chip">${ic('chat')}${(b.chats || 0).toLocaleString()} แชท</span>` +
    (b.badge ? `<span class="stat-chip ${b.badge.id === 'verified' ? 'green' : 'gold'}">${ic(BADGE_ICON[b.badge.id] || 'star')}${esc(b.badge.name)}</span>` : '') +
    (b.bond ? `<span class="stat-chip">${bondMeter(b.bond)}${esc(b.bond.name)} · ${b.bond.points}</span>` : '');
  $('#bm-gallery').innerHTML = b.gallery.map((c, i) => sceneArt(b, c, i)).join('');
  $('#bm-gallery').previousElementSibling.hidden = b.gallery.length === 0;
  $('#bm-info').textContent = fillVars(b.publicInfo, b.name);
  $('#bm-note').textContent = fillVars(b.creatorNote, b.name);
  $('#bm-creator').innerHTML = b.userMade
    ? `ปั้นโดย <button class="link" type="button" data-profile="${esc(b.creator)}">${whoName({ username: b.creator, name: b.creatorName })}</button>`
    : `ปั้นโดย @${esc(b.creator)}`;
  $('#bm-start').dataset.id = b.id;
  renderSocial(b);
  loadReviews(b.id);
  const badge = cardBadge(b).replace(/<[^>]+>/g, '');
  $('#bm-badge').textContent = badge;
  $('#bm-badge').hidden = !badge;
  $('#bm-edit').hidden = !b.mine;
  $('#bm-edit').dataset.id = b.id;
  $('#bm-stage').hidden = !(b.mine && b.userMade);
  $('#bm-stage').dataset.id = b.id;
  $('#bm-stage-admin').hidden = !me?.isAdmin;
  $('#bm-stage-admin').dataset.id = b.id;
  $('#bm-report').hidden = !b.userMade || b.mine;
  $('#bm-report').dataset.id = b.id;
  // เปิดจากในห้องแชทของบัดดี้ตัวนี้: ปุ่ม "กลับไปที่แชท" แค่ปิดหน้านี้ ข้อความที่พิมพ์ค้างและตำแหน่งเลื่อนอยู่ครบ
  const fromChat = currentView === 'chat' && current?.buddy.id === b.id ? current.chat : null;
  const prev = fromChat || latestChatFor(b.id);
  $('#bm-continue').hidden = !prev;
  $('#bm-continue').dataset.chat = prev ? prev.id : '';
  $('#bm-continue').textContent = fromChat ? 'กลับไปที่แชท' : 'คุยต่อ';
  $('#bm-continue').className = `btn ${prev ? 'btn-primary' : 'btn-ghost'}`;
  $('#bm-start').className = `btn ${prev ? 'btn-ghost' : 'btn-primary'}`;
  $('#bm-start').textContent = prev ? 'เริ่มแชทใหม่' : 'ทักบัดดี้ (เริ่มแชท)';
  $('#bm-start').dataset.id = b.id;
  $('#bm-share').dataset.id = b.id;
  $('#bm-share').hidden = b.userMade && b.visibility !== 'public';
  $('#buddy-modal').hidden = false;
}
function closeModal() { $('#buddy-modal').hidden = true; }

/* ---------- เฟส 8: ถูกใจ รีวิว โปรไฟล์ อันดับ ---------- */
const stars = (n) => '★'.repeat(n) + '☆'.repeat(5 - n);
const thaiDate = (t) => new Date(t).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit', timeZone: 'Asia/Bangkok' });
let reviewState = null;

function renderSocial(b, pop = false) {
  if ($('#bm-start').dataset.id !== b.id) return;
  $('#bm-social').innerHTML =
    `<button class="btn btn-ghost like-btn ${b.liked ? 'on' : ''}${pop && b.liked ? ' pop' : ''}" type="button" data-like="${b.id}" aria-pressed="${!!b.liked}" ${b.mine ? 'disabled' : ''}>
       ${ic('heart', b.liked ? 'fill' : '')}ถูกใจ ${(b.likes || 0).toLocaleString()}</button>` +
    (b.rating ? `<span class="stat-chip">${ic('star', 'fill')}${b.rating.avg} · ${b.rating.count} รีวิว</span>` : '');
}

// ถูกใจแบบทันใจ: หัวใจเปลี่ยนทันทีที่กด แล้วค่อยบันทึกเบื้องหลัง
// กดรัวๆ ได้ ระบบจะส่งเฉพาะสถานะล่าสุด ถ้าบันทึกไม่สำเร็จจะคืนค่าเดิมให้
const likeSync = new Map();
function toggleLike(id) {
  if (!me) return openAuth('login', () => toggleLike(id));
  const b = buddies.find((x) => x.id === id);
  if (!b || b.mine) return;
  const st = likeSync.get(id) || { busy: false, saved: { liked: !!b.liked, likes: b.likes || 0 } };
  likeSync.set(id, st);
  b.liked = !b.liked;
  b.likes = Math.max(0, (b.likes || 0) + (b.liked ? 1 : -1));
  renderSocial(b, true);
  renderGrid();
  pushLike(id, st);
}
async function pushLike(id, st) {
  if (st.busy) return;
  const b = buddies.find((x) => x.id === id);
  if (!b || b.liked === st.saved.liked) return;
  st.busy = true;
  const want = b.liked;
  try {
    const r = await api(`/api/buddies/${id}/like`, { method: 'POST', body: { like: want }, timeout: 12000, retries: 1 });
    st.saved = { liked: r.liked, likes: r.likes };
    if (b.liked === want) { b.likes = r.likes; renderSocial(b); renderGrid(); }
  } catch (e) {
    b.liked = st.saved.liked; b.likes = st.saved.likes;
    renderSocial(b); renderGrid();
    toast(e.message || 'บันทึกถูกใจไม่สำเร็จ ลองใหม่อีกครั้ง');
  } finally {
    st.busy = false;
  }
  pushLike(id, st);
}

async function loadReviews(id) {
  const box = $('#bm-reviews');
  box.innerHTML = '<p class="muted">กำลังโหลดรีวิว…</p>';
  try {
    const r = await api(`/api/buddies/${id}/reviews`);
    if ($('#bm-start').dataset.id !== id) return;
    reviewState = { ...r, buddyId: id, pick: r.reviews.find((x) => x.mine)?.rating || 0 };
    renderReviews();
  } catch (e) {
    box.innerHTML = `<p class="muted">${esc(e.message)}</p>`;
  }
}

function renderReviews() {
  const r = reviewState;
  const mine = r.reviews.find((x) => x.mine);
  const note = { login: 'เข้าสู่ระบบแล้วคุยกับบัดดี้ก่อน จึงจะรีวิวได้', chat: 'ทักคุยกับบัดดี้ก่อน จึงจะรีวิวได้', own: '' }[r.reason] || '';
  const form = r.canReview ? `
    <div class="review-form">
      <div class="star-pick" role="radiogroup" aria-label="ให้ดาว">${[1, 2, 3, 4, 5].map((n) =>
        `<button type="button" data-star="${n}" class="${n <= r.pick ? 'on' : ''}" aria-label="${n} ดาว">★</button>`).join('')}</div>
      <textarea id="review-text" class="input" rows="2" maxlength="${r.reviewMax}" placeholder="เล่าให้คนอื่นฟังหน่อย บัดดี้ตัวนี้เป็นยังไง (ไม่บังคับ)">${esc(mine?.text || '')}</textarea>
      <button class="btn btn-primary" type="button" data-review-submit>${mine ? 'แก้รีวิวของฉัน' : 'ส่งรีวิว'}</button>
    </div>` : note ? `<p class="muted small-note">${note}</p>` : '';
  const list = r.reviews.map((v) => `
    <div class="review ${v.hidden ? 'is-hidden' : ''}">
      <div class="review-top">
        <button class="link" type="button" data-profile="${esc(v.user.username)}">${esc(v.user.emoji)} ${whoName(v.user)}</button>
        <span class="review-stars">${stars(v.rating)}</span>
        <span class="muted">${thaiDate(v.updatedAt)}</span>
      </div>
      ${v.text ? `<div class="review-text">${esc(v.text)}</div>` : ''}
      ${v.hidden ? '<div class="muted small-note">ถูกซ่อนจากการรายงาน รอผู้พัฒนาตรวจ (เห็นเฉพาะคุณ)</div>' : ''}
      <div class="review-acts">
        ${v.canDelete ? `<button class="link" type="button" data-review-del="${v.id}">${ic('trash')}ลบ</button>` : ''}
        ${me && !v.mine ? `<button class="link" type="button" data-review-report="${v.id}">${ic('flag')}รายงาน</button>` : ''}
      </div>
    </div>`).join('');
  $('#bm-reviews').innerHTML =
    `<p class="muted small-note">${r.rating.count ? `เฉลี่ย <b class="num">${r.rating.avg}</b>/5 จาก ${r.rating.count} รีวิว` : 'ยังไม่มีรีวิว มาเป็นคนแรกกัน'}</p>${form}${list}`;
}

async function submitReview() {
  const r = reviewState;
  if (!r.pick) return toast('เลือกดาวก่อนนะ');
  try {
    const out = await api(`/api/buddies/${r.buddyId}/reviews`, { method: 'POST', body: { rating: r.pick, text: $('#review-text').value } });
    reviewState = { ...out, buddyId: r.buddyId, pick: r.pick };
    renderReviews();
    const b = buddies.find((x) => x.id === r.buddyId);
    if (b) { b.rating = out.rating.count ? out.rating : null; renderSocial(b); renderGrid(); }
    toast('ขอบคุณสำหรับรีวิว');
  } catch (e) {
    toast(e.message);
  }
}

async function deleteReview(id) {
  if (!confirm('ลบรีวิวนี้?')) return;
  try {
    await api(`/api/reviews/${id}`, { method: 'DELETE' });
    toast('ลบรีวิวแล้ว');
    loadReviews(reviewState.buddyId);
    refreshBuddies();
  } catch (e) {
    toast(e.message);
  }
}

async function reportReview(id) {
  const reason = prompt('รายงานรีวิวนี้เพราะอะไร? (เช่น คำหยาบ สแปม ข้อมูลส่วนตัว)');
  if (reason === null) return;
  try {
    await api(`/api/reviews/${id}/report`, { method: 'POST', body: { reason } });
    toast('ส่งรายงานแล้ว ขอบคุณที่ช่วยดูแลชุมชน');
  } catch (e) {
    toast(e.message);
  }
}

function miniBuddy(b, extra = '') {
  return `<button class="mini-buddy" type="button" data-open-buddy="${b.id}">
    <span class="mini-ico">${b.avatarUrl ? `<img src="${esc(b.avatarUrl)}" alt="">` : esc(b.emoji)}</span>
    <span class="mini-main"><b>${esc(b.name)}</b><small>${extra}</small></span></button>`;
}

// ชื่อที่แสดง (ถ้ามี) ตามด้วย @username ตัวเล็ก
function whoName(u) {
  return (u.name ? `${esc(u.name)} <small class="handle">@${esc(u.username)}</small>` : `@${esc(u.username)}`) + amazingTag(u);
}

// แท็กพิเศษบนชื่อของคนที่มีสิทธิ์ Amazing (จากแพ็กเติมเหรียญ 199 บาทขึ้นไป)
function amazingTag(u) {
  return u?.amazing ? `<span class="amz-tag" title="สมาชิก Amazing">${ic('spark')}Amazing</span>` : '';
}

const THEME_NAMES = { galaxy: 'กาแล็กซี', sakura: 'ซากุระ', gold: 'ทองคำ', ocean: 'มหาสมุทร' };
function applyTheme() {
  const t = me?.perks?.active ? me.perks.theme || '' : '';
  if (t) document.body.dataset.theme = t;
  else delete document.body.dataset.theme;
}

// ค้นหาผู้ใช้จากชื่อที่แสดง หรือ @username (ไปพร้อมกับค้นหาบัดดี้ในหน้าแรก)
let userSearchTimer;
let userSearchSeq = 0;
function searchUsersSoon() {
  clearTimeout(userSearchTimer);
  const q = $('#search').value.trim();
  const box = $('#user-results');
  if (!q) { box.hidden = true; box.innerHTML = ''; return; }
  userSearchTimer = setTimeout(async () => {
    const seq = ++userSearchSeq;
    try {
      const { users } = await api(`/api/users/search?q=${encodeURIComponent(q)}`);
      if (seq !== userSearchSeq || $('#search').value.trim() !== q) return;
      box.hidden = !users.length;
      box.innerHTML = users.length ? `<div class="field-label">${ic('user')}ผู้ใช้</div>
        <div class="user-chips">${users.map((u) => `<button class="user-result" type="button" data-profile="${esc(u.username)}">
          <span class="ue">${u.avatarUrl ? `<img src="${esc(u.avatarUrl)}" alt="">` : esc(u.emoji)}</span><span><b>${esc(u.name || '@' + u.username)}${amazingTag(u)}</b>${u.name ? `<small>@${esc(u.username)}</small>` : ''}</span></button>`).join('')}</div>` : '';
    } catch { box.hidden = true; }
  }, 300);
}

async function openProfile(username) {
  try {
    const { profile: p } = await api(`/api/users/${encodeURIComponent(username)}`);
    const s = p.stats;
    openInfoSheet(
      `${esc(p.name || '@' + p.username)}${amazingTag(p)}${p.pronouns ? ` <span class="pf-pron">${esc(p.pronouns)}</span>` : ''}`,
      `${profileHero(p)}
       <p class="muted small-note">${p.name ? `@${esc(p.username)} · ` : ''}เข้าร่วมเมื่อ ${thaiDate(p.joinedAt)}</p>
       ${p.bio ? `<p class="prose">${esc(p.bio)}</p>` : ''}
       ${p.interests?.length ? `<div class="pf-tags">${p.interests.map((t) => `<span>#${esc(t)}</span>`).join('')}</div>` : ''}
       ${p.favBuddy ? `<div class="field-label" style="margin-top:12px">${ic('heart')}บัดดี้ตัวโปรด</div><div class="mini-list">${miniBuddy(p.favBuddy, esc(p.favBuddy.job || ''))}</div>` : ''}
       <div class="bm-stats">
         <span class="stat-chip">${ic('flask')}${s.buddies} บัดดี้</span><span class="stat-chip">${ic('chat')}${s.chats.toLocaleString()} แชท</span>
         <span class="stat-chip">${ic('heart')}${s.likes.toLocaleString()} ถูกใจ</span><span class="stat-chip">${ic('star')}${s.reviews} รีวิวที่เขียน</span>
         ${s.awards ? `<span class="stat-chip gold">${ic('crown')}${s.awards} บัดดี้ได้รางวัล</span>` : ''}
       </div>
       <div class="field-label" style="margin-top:14px">${ic('flask')}บัดดี้ที่ปั้น</div>
       <div class="mini-list">${p.buddies.length ? p.buddies.map((b) => miniBuddy(b,
         `${b.visibility !== 'public' ? 'ส่วนตัว · ' : ''}${b.chats} แชท · ${b.likes} ถูกใจ${b.rating ? ` · ${b.rating.avg} ดาว` : ''}${b.badge ? ` · ${esc(b.badge.name)}` : ''}`)).join('')
         : '<p class="muted small-note">ยังไม่มีบัดดี้สาธารณะ</p>'}</div>
       ${p.bonds?.length ? `<div class="field-label" style="margin-top:14px">${ic('heart')}บัดดี้ที่สนิทที่สุด${p.isMe && !p.showBonds ? ' <small>(เห็นเฉพาะคุณ)</small>' : ''}</div>
         <div class="mini-list">${p.bonds.map((b) => miniBuddy(b, `${bondMeter(b.bond)}${esc(b.bond.name)} · ${b.bond.points}`)).join('')}</div>` : ''}
       <div class="row-btns" style="margin-top:14px">
         <button class="btn btn-ghost" type="button" data-share-profile="${esc(p.username)}">${ic('link')}แชร์โปรไฟล์</button>
         ${p.isMe ? `<button class="btn btn-ghost" type="button" data-edit-profile>${ic('pen')}แก้โปรไฟล์</button>` : ''}
       </div>`,
    );
  } catch (e) {
    toast(e.message);
  }
}

async function openBoard() {
  try {
    const r = await api('/api/leaderboard');
    const medal = (i) => `<b class="rank-no ${i < 3 ? 'top' : ''}">${String(i + 1).padStart(2, '0')}</b>`;
    const empty = (t) => `<p class="muted small-note">${t}</p>`;
    openInfoSheet(
      'อันดับประจำสัปดาห์',
      `<p class="hint">นับจากแชทที่ได้คะแนนตั้งแต่วันจันทร์ที่ ${thaiDate(r.week + 'T00:00:00+07:00')} · รีเซ็ตทุกวันจันทร์</p>
       <div class="field-label">${ic('flame')}บัดดี้มาแรง</div>
       <div class="rank-list">${r.buddies.length ? r.buddies.map((b, i) => `
         <button class="rank" type="button" data-open-buddy="${b.id}"><span class="pos">${medal(i)}</span>
           <span class="who">${esc(b.emoji)} ${esc(b.name)} <small>${esc(b.creatorName || '@' + b.creator)}</small></span><span class="val">${b.chats} แชท</span></button>`).join('')
         : empty('สัปดาห์นี้ยังไม่มีแชท ไปทักบัดดี้กันเลย')}</div>
       <div class="field-label" style="margin-top:14px">${ic('flask')}นักปั้นยอดนิยม</div>
       <div class="rank-list">${r.creators.length ? r.creators.map((c, i) => `
         <button class="rank" type="button" data-profile="${esc(c.username)}"><span class="pos">${medal(i)}</span>
           <span class="who">${esc(c.emoji)} ${whoName(c)} <small>${c.buddies} บัดดี้</small></span><span class="val">${c.chats} แชท</span></button>`).join('')
         : empty('ยังไม่มีนักปั้นติดอันดับ ปั้นบัดดี้แล้วเผยแพร่ที่ Buddy Lab')}</div>
       <div class="field-label" style="margin-top:14px">${ic('heart')}ถูกใจมากที่สุด (ตลอดกาล)</div>
       <div class="rank-list">${r.liked.length ? r.liked.map((b, i) => `
         <button class="rank" type="button" data-open-buddy="${b.id}"><span class="pos">${medal(i)}</span>
           <span class="who">${esc(b.emoji)} ${esc(b.name)}</span><span class="val">${b.likes} ถูกใจ</span></button>`).join('')
         : empty('ยังไม่มีใครกดถูกใจ')}</div>`,
    );
  } catch (e) {
    toast(e.message);
  }
}

async function shareLink(url, title) {
  try {
    if (navigator.share) return await navigator.share({ title, url });
    await navigator.clipboard.writeText(url);
    toast('คัดลอกลิงก์แล้ว');
  } catch (e) {
    if (e?.name !== 'AbortError') prompt('คัดลอกลิงก์นี้', url);
  }
}

// ตัวเลือกตกแต่งโปรไฟล์ (id ตรงกับฝั่งเซิร์ฟเวอร์)
const PF_COLORS = { coral: ['#ff6b4a', '#ffb199'], rose: ['#e8457a', '#ffa3c2'], violet: ['#7c5cff', '#c3b2ff'], sky: ['#2f8fe8', '#9fd3ff'],
  mint: ['#1fae8a', '#9ff0d6'], lime: ['#7dbb1f', '#d9f59a'], sun: ['#f2a516', '#ffe08a'], ink: ['#39406b', '#8a93c9'] };
const PF_COLOR_NAMES = { coral: 'ปะการัง', rose: 'กุหลาบ', violet: 'ม่วง', sky: 'ฟ้า', mint: 'มิ้นต์', lime: 'มะนาว', sun: 'ทานตะวัน', ink: 'หมึก' };
const PF_BANNERS = { plain: 'เรียบ', dots: 'จุด', waves: 'คลื่น', stars: 'ดาว', grid: 'ตาราง', sunset: 'พระอาทิตย์ตก', hearts: 'หัวใจ', aurora: 'แสงเหนือ' };
const PF_FRAMES = { none: 'ไม่มี', ring: 'วงแหวน', glow: 'เรืองแสง', petal: 'กลีบดอก', double: 'สองชั้น' };
let pfDraft = {};

function profileBannerStyle(color) {
  const [a, b] = PF_COLORS[color] || PF_COLORS.coral;
  return `--pf-a:${a};--pf-b:${b}`;
}

function profileAvatar(p, cls = '') {
  return `<span class="pf-av frame-${esc(p.frame || 'none')} ${cls}">${p.avatarUrl ? `<img src="${esc(p.avatarUrl)}" alt="">` : `<span>${esc(p.emoji || '🙂')}</span>`}</span>`;
}

function profileHero(p) {
  const cover = p.coverUrl ? `;--pf-cover:url('${esc(p.coverUrl)}')` : '';
  return `<div class="pf-hero banner-${esc(p.banner || 'plain')}${p.coverUrl ? ' has-cover' : ''}" style="${profileBannerStyle(p.color)}${cover}">
    ${profileAvatar(p)}
    ${p.status ? `<span class="pf-status">${esc(p.status)}</span>` : ''}
  </div>`;
}

function renderPfPreview() {
  const boxes = [$('#pf-preview'), $('#pf-edit-preview')].filter(Boolean);
  if (!boxes.length || !me) return;
  const p = { ...pfDraft, emoji: $('#pf-emoji').value || '🙂', status: $('#pf-status').value.trim() };
  const name = $('#pf-name').value.trim() || '@' + me.username;
  const tags = $('#pf-interests').value.split(/[,\n]/).map((t) => t.trim().replace(/^#/, '')).filter(Boolean).slice(0, 6);
  const bio = $('#pf-bio').value.trim();
  const html = `${profileHero(p)}
    <div class="pf-id"><b>${esc(name)}</b>${amazingTag({ amazing: !!me.perks?.active })}${$('#pf-pronouns').value.trim() ? `<span class="pf-pron">${esc($('#pf-pronouns').value.trim())}</span>` : ''}<small>@${esc(me.username)}</small></div>
    ${bio ? `<p class="prose pfp-bio">${esc(bio)}</p>` : ''}
    ${tags.length ? `<div class="pf-tags">${tags.map((t) => `<span>#${esc(t)}</span>`).join('')}</div>` : ''}
    ${profileStats?.joinedAt ? `<p class="muted small-note pfp-joined">เข้าร่วมเมื่อ ${thaiDate(profileStats.joinedAt)}</p>` : ''}`;
  boxes.forEach((box) => { box.innerHTML = html; });
  $('#pf-dirty').hidden = !pfSaved || pfSnapshot() === pfSaved;
}

// เทียบกับค่าที่บันทึกไว้ เพื่อเตือนว่ายังไม่ได้กดบันทึก
let pfSaved = '';
function pfSnapshot() {
  const f = ['#pf-name', '#pf-emoji', '#pf-username', '#pf-bio', '#pf-pronouns', '#pf-status', '#pf-interests', '#pf-fav'].map((id) => $(id).value);
  return JSON.stringify([pfDraft.avatar || '', pfDraft.cover || '', pfDraft.color, pfDraft.banner, pfDraft.frame, $('#pf-bonds').checked, ...f]);
}

function renderPfEditor() {
  $('#pf-colors').innerHTML = Object.entries(PF_COLORS).map(([k, [a, b]]) =>
    `<button type="button" role="radio" aria-checked="${pfDraft.color === k}" data-pf="${k}" title="${PF_COLOR_NAMES[k]}" aria-label="${PF_COLOR_NAMES[k]}" style="--a:${a};--b:${b}"></button>`).join('');
  $('#pf-banners').innerHTML = Object.entries(PF_BANNERS).map(([k, n]) =>
    `<button type="button" role="radio" aria-checked="${pfDraft.banner === k}" data-pf="${k}"><span class="bn banner-${k}" style="${profileBannerStyle(pfDraft.color)}"></span>${n}</button>`).join('');
  $('#pf-frames').innerHTML = Object.entries(PF_FRAMES).map(([k, n]) =>
    `<button type="button" role="radio" aria-checked="${pfDraft.frame === k}" data-pf="${k}" style="${profileBannerStyle(pfDraft.color)}">${profileAvatar({ ...pfDraft, frame: k, emoji: $('#pf-emoji').value || '🙂' }, 'mini')}${n}</button>`).join('');
  $('#pf-avatar-clear').hidden = !pfDraft.avatarUrl;
  $('#pf-cover-clear').hidden = !pfDraft.coverUrl;
  renderPfPreview();
}

function renderPfFav(sel) {
  const list = buddies.filter((b) => b.visibility !== 'private' || b.mine);
  $('#pf-fav').innerHTML = `<option value="">— ไม่เลือก —</option>` +
    list.map((b) => `<option value="${esc(b.id)}" ${b.id === sel ? 'selected' : ''}>${esc(b.name)}</option>`).join('');
}

async function uploadAvatar(e) {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return;
  try {
    const up = await uploadImage(file, 384, { kind: 'avatar' });
    if (!up) return;
    const { image, url } = up;
    pfDraft.avatar = image;
    pfDraft.avatarUrl = url;
    renderPfEditor();
    toast('ได้รูปแล้ว กดบันทึกโปรไฟล์เพื่อใช้รูปนี้');
  } catch (err) { toast(err.message); }
}

async function uploadCover(e) {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return;
  try {
    const up = await uploadImage(file, 1280, { kind: 'cover', busy: 'กำลังอัปโหลดรูปปก…' });
    if (!up) return;
    const { image, url } = up;
    pfDraft.cover = image;
    pfDraft.coverUrl = url;
    renderPfEditor();
    toast('ได้รูปปกแล้ว กดบันทึกโปรไฟล์เพื่อใช้รูปนี้');
  } catch (err) { toast(err.message); }
}

async function loadMyProfile() {
  if (!me) return;
  $('#pf-username').value = me.username;
  try {
    const { profile } = await api('/api/me/profile');
    $('#pf-emoji').value = profile.emoji;
    $('#pf-name').value = profile.name || '';
    $('#pf-bio').value = profile.bio;
    $('#pf-bonds').checked = profile.showBonds;
    $('#pf-pronouns').value = profile.pronouns || '';
    $('#pf-status').value = profile.status || '';
    $('#pf-interests').value = (profile.interests || []).join(', ');
    pfDraft = { avatar: profile.avatarId || '', avatarUrl: profile.avatarUrl, cover: profile.coverId || '', coverUrl: profile.coverUrl,
      color: profile.color, banner: profile.banner, frame: profile.frame };
    renderPfFav(profile.favBuddy);
    pfSaved = pfSnapshot();
    renderPfEditor();
  } catch {}
}

/* ---------- หน้าโปรไฟล์ของฉัน (แทนปุ่มตั้งค่าเดิม · ตั้งค่าอยู่ปุ่มเล็กมุมขวาบน) ---------- */
let profileStats = null;   // จาก /api/users/:username (สถิติ วันที่เข้าร่วม บัดดี้ที่สนิท)

function renderProfilePage() {
  if (!$('#view-profile')) return;
  $('#profile-guest').hidden = !!me;
  $('#profile-user').hidden = !me;
  if (!me) return;
  renderPfPreview();
  renderProfileCoins();
  renderProfileBuddies();
  renderProfileStats();
}

async function loadProfileStats() {
  if (!me) return;
  const who = me.id;
  try {
    const { profile } = await api(`/api/users/${encodeURIComponent(me.username)}`);
    if (me?.id !== who) return;
    profileStats = profile;
  } catch { return; }
  renderProfileStats();
  renderPfPreview();
}

function renderProfileStats() {
  const p = profileStats;
  const box = $('#pfp-stats');
  if (!box) return;
  if (!p) { box.innerHTML = ''; $('#pfp-bonds-panel').hidden = true; return; }
  const s = p.stats;
  box.innerHTML = `<span class="stat-chip">${ic('flask')}${s.buddies} บัดดี้สาธารณะ</span><span class="stat-chip">${ic('chat')}${s.chats.toLocaleString()} แชท</span>
    <span class="stat-chip">${ic('heart')}${s.likes.toLocaleString()} ถูกใจ</span><span class="stat-chip">${ic('star')}${s.reviews} รีวิวที่เขียน</span>
    ${s.awards ? `<span class="stat-chip gold">${ic('crown')}${s.awards} บัดดี้ได้รางวัล</span>` : ''}`;
  const bonds = p.bonds || [];
  $('#pfp-bonds-panel').hidden = !bonds.length;
  $('#pfp-bonds-note').textContent = p.showBonds ? '(คนอื่นเห็นด้วย)' : '(เห็นเฉพาะคุณ · เปิดให้คนอื่นเห็นได้ที่ข้อมูลโปรไฟล์)';
  $('#pfp-bonds').innerHTML = bonds.map((b) => miniBuddy(b, `${bondMeter(b.bond)}${esc(b.bond.name)} · ${b.bond.points}`)).join('');
}

function renderProfileCoins() {
  const box = $('#pfp-coins');
  if (!box || !me) return;
  const w = me.wallet;
  if (!w) { box.innerHTML = `<div class="field-label">${ic('coin')}Buddy Coin</div><p class="muted small-note">กำลังโหลด…</p>`; return; }
  box.innerHTML = `<div class="pfp-coin-top">
      <div><div class="field-label" style="margin-bottom:4px">${ic('coin')}Buddy Coin</div>
        <div class="pfp-coin-num num">${w.coins.toLocaleString()} <small>เหรียญ</small></div></div>
      <div class="pfp-coin-side">
        <span class="stat-chip">${ic('flame')}เช็กอินต่อเนื่อง ${w.streak} วัน</span>
        ${me.perks?.active ? `<span class="stat-chip gold">${ic('spark')}Amazing เหลือ ${me.perks.daysLeft} วัน</span>` : ''}
      </div>
    </div>
    <div class="row-btns pfp-coin-btns">
      <button class="btn ${w.checkedIn ? 'btn-ghost' : 'btn-primary'}" type="button" data-pfp-checkin>${ic('gift')}${w.checkedIn ? 'เช็กอินวันนี้แล้ว' : 'เช็กอินรับเหรียญ'}</button>
      <button class="btn btn-ghost" type="button" data-pfp-history>${ic('history')}ประวัติเหรียญ</button>
      ${topupCfg ? `<button class="btn btn-ghost" type="button" data-topup>${ic('coin')}เติมเหรียญ</button>` : ''}
    </div>`;
}

function renderProfileBuddies() {
  const box = $('#pfp-buddies');
  if (!box || !me) return;
  const mine = buddies.filter((b) => b.mine);
  $('#pfp-buddy-count').textContent = mine.length ? `(${mine.length} ตัว)` : '';
  // การ์ดแนวตั้งแบบเดียวกับหน้าแรก (ปั้นไว้กี่ตัวก็โชว์เท่านั้น)
  box.innerHTML = mine.length
    ? mine.map(cardHtml).join('')
    : '<p class="empty">ยังไม่ได้ปั้นบัดดี้เลย กด "ปั้นเพิ่ม" เพื่อปั้นตัวแรกที่ Buddy Lab</p>';
}

function openMyBuddy(id) {
  const b = buddies.find((x) => x.id === id);
  if (!b || b.status === 'draft' || b.status === 'pending' || b.status === 'hidden' || b.status === 'rejected') return openEditor(id);
  openBuddy(id);
}

// ป๊อปอัพแก้ไขโปรไฟล์ (ของตกแต่ง + ข้อมูลโปรไฟล์)
function openPfEdit() {
  if (!me) return openAuth('login');
  $('#pf-edit-modal').hidden = false;
  $('#pf-edit-modal .sheet-body').scrollTop = 0;
  renderPfPreview();
}

function closePfEdit({ force = false } = {}) {
  const modal = $('#pf-edit-modal');
  if (!modal || modal.hidden) return;
  const dirty = !!pfSaved && pfSnapshot() !== pfSaved;
  if (dirty && !force && !confirm('ยังไม่ได้บันทึกโปรไฟล์ ปิดแล้วทิ้งสิ่งที่แก้ไว้ไหม?')) return;
  modal.hidden = true;
  if (dirty && !force) loadMyProfile();   // ทิ้งของที่ยังไม่บันทึก กลับไปเป็นแบบที่บันทึกไว้
}

async function saveMyProfile() {
  const btn = $('#pf-save');
  btn.disabled = true;
  try {
    const username = $('#pf-username').value.trim();
    if (username && username !== me.username) {
      const { user } = await api('/api/me', { method: 'PATCH', body: { username } });
      setMe({ ...me, ...user });
    }
    await api('/api/me/profile', { method: 'PATCH', body: {
      name: $('#pf-name').value, emoji: $('#pf-emoji').value, bio: $('#pf-bio').value, showBonds: $('#pf-bonds').checked,
      avatar: pfDraft.avatar || '', cover: pfDraft.cover || '', color: pfDraft.color, banner: pfDraft.banner, frame: pfDraft.frame,
      pronouns: $('#pf-pronouns').value, status: $('#pf-status').value, interests: $('#pf-interests').value, favBuddy: $('#pf-fav').value,
    } });
    loadAccounts();
    toast('บันทึกโปรไฟล์แล้ว');
    loadMyProfile();
    loadProfileStats();
    refreshBuddies();
    closePfEdit({ force: true });
  } catch (e) {
    toast(e.message);
  } finally {
    btn.disabled = false;
  }
}

/* ---------- ห้องแชท ---------- */
async function startNewChat(buddyId) {
  if (!me) return openAuth('register', () => startNewChat(buddyId));
  try {
    const { chat } = await api('/api/chats', { method: 'POST', body: { buddyId } });
    chats.unshift(chat);
    enterChat(chat);
  } catch (e) {
    toast(e.message);
  }
}

/* ---------- แคชแชทในเครื่อง: เปิดแชทเดิมได้ทันที แล้วค่อยเช็กข้อความใหม่จากเซิร์ฟเวอร์ ---------- */
const CHAT_CACHE_MAX = 12;   // จำไว้กี่แชทล่าสุด
const CACHE_MSGS = 40;       // ต่อแชทเก็บข้อความล่าสุดเท่านี้
const chatCacheKey = () => (me ? `buddyai:cc:${me.id}` : '');
function readChatCaches() {
  try { return JSON.parse(localStorage.getItem(chatCacheKey()) || '{}') || {}; } catch { return {}; }
}
function readChatCache(chatId) {
  return chatCacheKey() ? readChatCaches()[chatId] || null : null;
}
let cacheTimer = 0;
function cacheCurrentChat() {
  clearTimeout(cacheTimer);
  cacheTimer = setTimeout(() => {
    const key = chatCacheKey();
    if (!key || !current || current.chat.loading) return;
    const { chat, buddy } = current;
    const msgs = chat.messages.filter((m) => m.id != null);
    if (!msgs.length) return;
    const all = readChatCaches();
    all[chat.id] = {
      t: Date.now(),
      bond: current.bond || null,
      buddy: buddies.some((b) => b.id === buddy.id) ? null : buddy,
      chat: { ...chat, messages: msgs.slice(-CACHE_MSGS), hasMore: chat.hasMore || msgs.length > CACHE_MSGS },
    };
    const keep = Object.entries(all).sort((a, b) => b[1].t - a[1].t).slice(0, CHAT_CACHE_MAX);
    try { localStorage.setItem(key, JSON.stringify(Object.fromEntries(keep))); } catch { /* เครื่องเต็ม: ไม่เป็นไร */ }
  }, 400);
}
function dropChatCache(chatId) {
  const key = chatCacheKey();
  if (!key) return;
  const all = readChatCaches();
  delete all[chatId];
  try { localStorage.setItem(key, JSON.stringify(all)); } catch {}
}
function clearChatCaches(allUsers = false) {
  try {
    for (const k of Object.keys(localStorage)) {
      if (k.startsWith('buddyai:cc:') && (allUsers || k === chatCacheKey())) localStorage.removeItem(k);
    }
  } catch {}
}

// เอาข้อความหน้าล่าสุดจากเซิร์ฟเวอร์มาต่อกับข้อความเก่าที่โหลดไว้แล้ว (เลื่อนขึ้นไปดูแล้วไม่หาย)
function mergeChat(prev, fresh) {
  if (!prev || prev.id !== fresh.id || !fresh.hasMore) return fresh;
  const first = fresh.messages.find((m) => m.id != null)?.id;
  if (first == null) return fresh;
  const older = prev.messages.filter((m) => m.id != null && m.id < first);
  if (!older.length) return fresh;
  return { ...fresh, messages: [...older, ...fresh.messages], hasMore: prev.hasMore };
}

let openSeq = 0;
async function openChat(chatId, { quiet = false } = {}) {
  if (!me) return openAuth('login', () => openChat(chatId));
  const seq = ++openSeq;
  const cached = readChatCache(chatId);
  const row = chats.find((c) => c.id === chatId);
  const buddyId = cached?.chat.buddyId || row?.buddyId;
  const known = buddies.find((x) => x.id === buddyId) || cached?.buddy || null;
  // เปิดห้องแชททันที: มีแคชก็โชว์ข้อความเดิมเลย ไม่มีก็โชว์กรอบกำลังโหลด
  let entered = false;
  if (known && cached) { enterChat(cached.chat, known, cached.bond); entered = true; }
  else if (known && row) { enterChat({ ...row, messages: [], hasMore: false, loading: true }, known); entered = true; }
  try {
    const { chat, buddy, bond } = await api(`/api/chats/${chatId}`);
    if (seq !== openSeq) return; // ระหว่างรอ ผู้ใช้เปิดแชทอื่นไปแล้ว
    if (!entered) return enterChat(chat, buddy, bond);
    if (!current || current.chat.id !== chatId || sending) return;
    const before = lastServerId(current.chat.messages);
    const wasLoading = current.chat.loading;
    current.chat = mergeChat(current.chat, chat);
    if (bond) { current.bond = bond; renderBond(bond); }
    if (wasLoading || lastServerId(chat.messages) !== before) renderMessages();
    else cacheCurrentChat();
  } catch (e) {
    if (seq !== openSeq) return;
    if (entered && cached) return; // ออฟไลน์/เซิร์ฟเวอร์ช้า: ใช้ข้อความในเครื่องไปก่อน
    if (e.status === 404) dropChatCache(chatId);
    if (entered && current?.chat.id === chatId) { current = null; show('chats'); }
    if (quiet) saveNav({ view: 'home', chatId: null });
    else toast(e.message);
  }
}

// เลื่อนขึ้นไปบนสุด: โหลดข้อความเก่าเพิ่มทีละหน้า
let loadingOlder = false;
async function loadOlder() {
  const chat = current?.chat;
  if (!chat || !chat.hasMore || chat.loading || loadingOlder || editingMsg >= 0) return;
  const first = chat.messages.find((m) => m.id != null);
  if (!first) return;
  loadingOlder = true;
  $('#older-loader')?.classList.add('on');
  try {
    const r = await api(`/api/chats/${chat.id}/messages?before=${first.id}&limit=40`);
    if (current?.chat.id !== chat.id) return;
    const sc = $('#chat-scroll');
    const fromBottom = sc.scrollHeight - sc.scrollTop;
    current.chat.messages = [...r.messages, ...current.chat.messages];
    current.chat.hasMore = r.hasMore;
    if (selectedMsg >= 0) selectedMsg += r.messages.length;
    renderMessages('', { keepScroll: true });
    sc.scrollTop = sc.scrollHeight - fromBottom;
  } catch (e) {
    toast(e.message);
  } finally {
    loadingOlder = false;
    $('#older-loader')?.classList.remove('on');
  }
}

function enterChat(chat, fallback = null, bond = null) {
  const buddy = buddies.find((x) => x.id === chat.buddyId) || fallback;
  if (!buddy) return toast('ไม่พบบัดดี้ตัวนี้');
  stopPicking({ render: false });
  current = { buddy, chat, bond: bond || null };
  hideReplyOpts();
  renderBond(bond || buddy.bond || { points: 0, emoji: '👋', name: 'คนรู้จัก' });
  closeModal();
  $('#chat-avatar').innerHTML = portrait(buddy, 'head');
  $('#chat-name').textContent = buddy.name;
  const sc = $('#chat-scroll');
  sc.classList.toggle('has-bg', !!buddy.backgroundUrl);
  sc.style.backgroundImage = buddy.backgroundUrl
    ? `linear-gradient(color-mix(in srgb, var(--paper) 55%, transparent), color-mix(in srgb, var(--paper) 80%, transparent)), url("${buddy.backgroundUrl}")`
    : '';
  show('chat');
  saveNav({ chatId: chat.id });
  // ออกไปดูหน้าอื่นแล้วกลับเข้ามาระหว่างบัดดี้กำลังพิมพ์: เห็นข้อความที่กำลังพิมพ์ต่อ
  const typing = sending && live.chatId === chat.id;
  renderMessages(typing ? typingHtml() : '');
  if (typing) paintLive();
  renderChatLevel();
  renderQuickShortcuts();
  const draft = readNav().drafts?.[chat.id];
  $('#input').value = draft || '';
  autosize();
  $('#input').focus();
  maybeAskLevel();
}

let selectedMsg = -1;   // ข้อความที่เปิดเมนูกดค้างไว้ (ไม่เลื่อนจอระหว่างนั้น)
let editingMsg = -1;    // ข้อความที่กำลังแก้
let picking = null;     // โหมดเลือกหลายข้อความ: Set ของ id ข้อความที่เลือกไว้ (null = ไม่ได้เลือก)
const MAX_PICK = 200;   // ลบพร้อมกันได้ครั้งละไม่เกินเท่านี้ (ตรงกับฝั่งเซิร์ฟเวอร์)

function editorHtml(m) {
  const text = m.role === 'assistant' ? splitRel(m.content).text : m.content;
  const isUser = m.role === 'user';
  return `<form class="msg-edit" data-edit-form>
    <textarea class="input" rows="5" maxlength="${isUser ? 2000 : 6000}">${esc(text)}</textarea>
    <div class="msg-edit-row">
      <button type="button" class="btn btn-ghost" data-edit-cancel>ยกเลิก</button>
      <button type="submit" class="btn${isUser ? ' btn-ghost' : ' btn-primary'}" data-edit-save>บันทึก</button>
      ${isUser ? `<button type="button" class="btn btn-primary" data-edit-resend>${ic('refresh')}บันทึกแล้วให้ตอบใหม่</button>` : ''}
    </div>
    ${isUser ? '<p class="hint">"บันทึกแล้วให้ตอบใหม่" จะลบข้อความที่อยู่หลังจากนี้ แล้วให้บัดดี้ตอบใหม่จากข้อความที่แก้</p>' : ''}
  </form>`;
}

// วงกลมติ๊กเลือกหน้าข้อความ (เฉพาะตอนอยู่ในโหมดเลือกหลายข้อความ)
function pickCls(m) {
  if (!picking) return '';
  if (m.id == null) return ' no-pick';
  return picking.has(m.id) ? ' picked' : '';
}
function pickAttr(m) {
  return picking && m.id != null ? ` data-pick="${m.id}" role="checkbox" aria-checked="${picking.has(m.id)}"` : '';
}
function pickBox(m) {
  return picking && m.id != null ? `<span class="msg-pick" aria-hidden="true">${ic('check')}</span>` : '';
}

// รูปโปรไฟล์ข้างข้อความบัดดี้ แตะแล้วเปิดหน้าแนะนำตัวละคร (เต็มจอ) ทับห้องแชทไว้ ปิดแล้วกลับมาที่เดิม
const avButton = (buddy) =>
  `<button type="button" class="av" data-buddy-preview aria-label="ดูหน้าตัวละคร ${esc(buddy.name)}">${portrait(buddy, 'av')}</button>`;

function renderMessages(extraHtml = '', { keepScroll = false } = {}) {
  const { buddy, chat } = current;
  const av = avButton(buddy);
  if (chat.loading) {
    const skelAv = `<div class="av">${portrait(buddy, 'av')}</div>`;
    $('#chat-messages').innerHTML = `<div class="msg-skel" aria-label="กำลังโหลดข้อความ">
      <div class="msg bot">${skelAv}<div class="skel-bubble"></div></div>
      <div class="msg user"><div class="skel-bubble short"></div></div>
      <div class="msg bot">${skelAv}<div class="skel-bubble"></div></div></div>`;
    return;
  }
  const msgs = chat.messages;
  const lastIdx = msgs.length - 1;
  // ยังมีข้อความเก่ากว่านี้: วงหมุนด้านบน (เลื่อนขึ้นไปจะโหลดเพิ่มเอง) ไม่มีแล้วค่อยโชว์ฉากเปิด
  let html = chat.hasMore
    ? `<button type="button" class="older-loader${loadingOlder ? ' on' : ''}" id="older-loader" data-load-older><span class="spin"></span><span class="lbl">ดูข้อความก่อนหน้า</span></button>`
    : buddy.scene ? `<div class="scene"><span class="scene-label">ฉากเปิด</span>${esc(fillVars(buddy.scene, buddy.name))}</div>` : '';
  msgs.forEach((m, i) => {
    const canEdit = !sending && !picking && m.id != null;
    const editing = canEdit && i === editingMsg;
    if (m.role === 'assistant') {
      const { rel, text } = splitRel(m.content);
      const chip = rel ? `<span class="rel-chip ${rel > 0 ? 'up' : 'down'}${i === lastIdx ? ' new' : ''}">${ic('heart')}ความสัมพันธ์ ${rel > 0 ? '+' : ''}${rel}</span>` : '';
      const body = editing ? editorHtml(m) : `<div class="bubble" data-msg="${i}">${rich(fillVars(text, buddy.name))}</div>`;
      html += `<div class="msg bot${editing ? ' editing' : ''}${pickCls(m)}"${pickAttr(m)}>${pickBox(m)}${av}<div class="msg-col">${chip}${body}</div></div>`;
      if (editing) return;
      if (i === lastIdx && !sending && !picking) {
        // "เล่าต่อ" กดได้ทุกคำตอบล่าสุด รวมคำทักแรก ส่วนตอบใหม่ใช้ได้หลังผู้เล่นคุยแล้ว
        html += `<div class="msg-tools">
          <button type="button" class="go-on" data-act="continue" title="ให้บัดดี้ดำเนินเรื่องต่อโดยไม่ต้องพิมพ์">${ic('send')}เล่าต่อ</button>
          ${i > 0 ? `<button type="button" data-act="regen" data-style="again">${ic('refresh')}ตอบใหม่</button>
          <button type="button" data-act="regen" data-style="character">${ic('user')}ให้ตรงคาแรคเตอร์</button>
          <button type="button" data-act="regen" data-style="better">${ic('spark')}ตอบให้ดีกว่านี้</button>
          ${canEdit ? `<button type="button" data-act="edit" data-i="${i}">${ic('pen')}แก้ไข</button>` : ''}` : ''}
        </div>`;
      }
    } else {
      html += editing
        ? `<div class="msg user editing">${editorHtml(m)}</div>`
        : `<div class="msg user${pickCls(m)}"${pickAttr(m)}><div class="bubble" data-msg="${i}">${rich(m.content, true)}</div>${pickBox(m)}</div>`;
    }
  });
  $('#chat-messages').innerHTML = html + extraHtml;
  if (!sending) cacheCurrentChat();
  const ta = $('#chat-messages [data-edit-form] textarea');
  if (ta) { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); return; }
  if (selectedMsg >= 0 || picking || keepScroll) return; // แตะเลือกข้อความ / โหลดของเก่า: ไม่เลื่อนจอ
  const sc = $('#chat-scroll');
  sc.scrollTop = sc.scrollHeight;
}

/* ---------- กดค้างที่ข้อความ: สั่น + เมนูคัดลอก/แก้ไข ---------- */
const LONG_PRESS_MS = 450;

function haptic(ms = 12) {
  // Android/Chrome สั่นได้ ส่วน iPhone (Safari) ยังไม่รองรับ Vibration API จึงใช้แอนิเมชันแทน
  try { navigator.vibrate?.(ms); } catch { /* ไม่รองรับ */ }
}

function msgPlainText(m) {
  const text = m.role === 'assistant' ? fillVars(splitRel(m.content).text, current.buddy.name) : m.content;
  return text.trim();
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;opacity:0;top:0;left:0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
  }
}

async function reportMessage(m) {
  const chatId = current?.chat.id;
  const reason = prompt('รายงานข้อความนี้ของ AI เพราะอะไร? (เช่น เนื้อหาทางเพศ รุนแรง ดูหมิ่น)');
  if (reason === null || !chatId) return;
  try {
    await api(`/api/chats/${chatId}/report`, { method: 'POST', body: { messageId: m.id, reason } });
    toast('ส่งรายงานแล้ว ขอบคุณที่ช่วยดูแลกัน');
  } catch (e) { toast(e.message); }
}

function closeMsgMenu() {
  const menu = $('#msg-menu');
  if (menu) menu.parentNode.removeChild(menu);
  document.querySelectorAll('#chat-messages .bubble.pressed').forEach((b) => b.classList.toggle('pressed', false));
  selectedMsg = -1;
}

function openMsgMenu(bubble, x, y) {
  closeMsgMenu();
  const i = Number(bubble.dataset.msg);
  const m = current?.chat.messages[i];
  if (!m || sending) return;
  selectedMsg = i;
  bubble.classList.add('pressed');
  const menu = document.createElement('div');
  menu.id = 'msg-menu';
  menu.className = 'msg-menu';
  menu.setAttribute('role', 'menu');
  menu.innerHTML = `
    <button type="button" role="menuitem" data-menu="copy">${ic('doc')}คัดลอก</button>
    ${m.id != null ? `<button type="button" role="menuitem" data-menu="edit">${ic('pen')}แก้ไข</button>
      <button type="button" role="menuitem" data-menu="pick">${ic('check')}เลือก</button>
      ${m.role === 'assistant' ? `<button type="button" role="menuitem" data-menu="report">${ic('flag')}รายงาน</button>` : ''}
      <button type="button" role="menuitem" data-menu="delete" class="danger-text">${ic('trash')}ลบ</button>` : ''}`;
  menu.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-menu]');
    if (!b) return;
    const act = b.dataset.menu;
    if (act === 'copy') {
      await copyText(msgPlainText(m));
      haptic(8);
      toast('คัดลอกข้อความแล้ว');
    }
    closeMsgMenu();
    if (act === 'edit') { editingMsg = i; renderMessages(); }
    if (act === 'delete') deleteMessage(m);
    if (act === 'report') reportMessage(m);
    if (act === 'pick') startPicking(m);
  });
  document.body.appendChild(menu);
  // วางเมนูเหนือข้อความใกล้จุดที่กด แต่ไม่ให้ล้นจอ
  const r = bubble.getBoundingClientRect();
  const mw = menu.offsetWidth;
  const mh = menu.offsetHeight;
  const left = Math.min(Math.max(8, (x ?? r.left + r.width / 2) - mw / 2), innerWidth - mw - 8);
  let top = r.top - mh - 8;
  if (top < 8) top = Math.min(r.bottom + 8, innerHeight - mh - 8);
  menu.style.left = `${left}px`;
  menu.style.top = `${top}px`;
}

function bindLongPress() {
  const box = $('#chat-messages');
  let timer = 0;
  let start = null;
  let fired = false;
  const cancel = () => {
    clearTimeout(timer);
    timer = 0;
    box.querySelector('.bubble.holding')?.classList.toggle('holding', false);
  };
  box.addEventListener('pointerdown', (e) => {
    const bubble = e.target.closest('[data-msg]');
    if (!bubble || sending || picking || (e.pointerType === 'mouse' && e.button !== 0)) return;
    fired = false;
    start = { x: e.clientX, y: e.clientY };
    bubble.classList.add('holding');
    timer = setTimeout(() => {
      fired = true;
      bubble.classList.toggle('holding', false);
      haptic(15);
      openMsgMenu(bubble, start.x, start.y);
    }, LONG_PRESS_MS);
  });
  box.addEventListener('pointermove', (e) => {
    if (timer && start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 10) cancel();
  });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach((ev) => box.addEventListener(ev, cancel));
  $('#chat-scroll').addEventListener('scroll', () => { cancel(); if (!fired) closeMsgMenu(); }, { passive: true });
  // คลิกขวา (คอม) หรือเมนูระบบของมือถือ = เปิดเมนูเดียวกัน
  box.addEventListener('contextmenu', (e) => {
    const bubble = e.target.closest('[data-msg]');
    if (!bubble) return;
    e.preventDefault();
    if (!fired && !picking) openMsgMenu(bubble, e.clientX, e.clientY);
  });
  // กันคลิกที่ตามหลังการกดค้าง
  box.addEventListener('click', (e) => { if (fired) { e.stopPropagation(); fired = false; } }, true);
  document.addEventListener('pointerdown', (e) => {
    if ($('#msg-menu') && !e.target.closest('#msg-menu') && !e.target.closest('[data-msg]')) closeMsgMenu();
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMsgMenu(); });
}

async function deleteMessage(m) {
  if (!current || sending || m.id == null) return;
  if (current.chat.messages.length <= 1) return toast('ลบข้อความสุดท้ายของแชทไม่ได้ ถ้าไม่อยากเก็บไว้ ลบทั้งแชทแทนได้');
  if (!confirm('ลบข้อความนี้ไหม? ลบแล้วกู้คืนไม่ได้')) return;
  try {
    const data = await api(`/api/chats/${current.chat.id}/messages/${m.id}`, { method: 'DELETE' });
    current.chat.messages = current.chat.messages.filter((x) => x !== m);
    current.chat = mergeChat(current.chat, data.chat);
    const row = chats.find((c) => c.id === data.chat.id);
    if (row) row.preview = data.chat.preview;
    editingMsg = -1;
    selectedMsg = -1;
    renderMessages();
    haptic(8);
    toast('ลบข้อความแล้ว');
  } catch (e) {
    toast(e.message);
  }
}

/* ---------- เลือกหลายข้อความแล้วลบพร้อมกัน ---------- */
function startPicking(m) {
  if (!current || sending || m?.id == null) return;
  picking = new Set([m.id]);
  editingMsg = -1;
  selectedMsg = -1;
  hideReplyOpts();
  closeTray();
  $('#input').blur();
  $('#view-chat').classList.add('picking');
  $('#select-bar').hidden = false;
  renderMessages('', { keepScroll: true });
  updatePickBar();
}

function stopPicking({ render = true } = {}) {
  if (!picking) return;
  picking = null;
  $('#view-chat').classList.remove('picking');
  $('#select-bar').hidden = true;
  if (render && current) renderMessages('', { keepScroll: true });
}

function updatePickBar() {
  const n = picking?.size || 0;
  $('#select-count').textContent = n ? `เลือกแล้ว ${n} ข้อความ` : 'แตะข้อความที่จะลบ';
  const del = $('#select-delete');
  del.disabled = !n;
  del.lastChild.textContent = n ? `ลบ ${n}` : 'ลบ';
}

// แตะข้อความ: เลือก/เลิกเลือก (เปลี่ยนแค่ class ไม่วาดใหม่ทั้งแชท จอจะได้ไม่เด้ง)
function togglePick(row) {
  const id = Number(row.dataset.pick);
  if (picking.has(id)) picking.delete(id);
  else if (picking.size >= MAX_PICK) return toast(`เลือกได้ครั้งละไม่เกิน ${MAX_PICK} ข้อความ`);
  else picking.add(id);
  const on = picking.has(id);
  row.classList.toggle('picked', on);
  row.setAttribute('aria-checked', String(on));
  haptic(6);
  updatePickBar();
}

async function deletePicked() {
  if (!current || !picking?.size || sending) return;
  const ids = [...picking];
  const saved = current.chat.messages.filter((x) => x.id != null);
  if (!current.chat.hasMore && saved.every((x) => picking.has(x.id))) {
    return toast('ลบทุกข้อความในแชทไม่ได้ ต้องเหลืออย่างน้อย 1 ข้อความ ถ้าไม่อยากเก็บไว้ ลบทั้งแชทแทนได้');
  }
  if (!confirm(`ลบ ${ids.length} ข้อความที่เลือกไหม? ลบแล้วกู้คืนไม่ได้`)) return;
  const btn = $('#select-delete');
  btn.disabled = true;
  try {
    const chatId = current.chat.id;
    const data = await api(`/api/chats/${chatId}/messages/delete`, { method: 'POST', body: { ids } });
    if (!current || current.chat.id !== chatId) return;
    const gone = new Set(ids);
    current.chat.messages = current.chat.messages.filter((x) => !gone.has(x.id));
    current.chat = mergeChat(current.chat, data.chat);
    const row = chats.find((c) => c.id === data.chat.id);
    if (row) row.preview = data.chat.preview;
    stopPicking({ render: false });
    renderMessages('', { keepScroll: true });
    haptic(8);
    toast(`ลบ ${data.deleted || ids.length} ข้อความแล้ว`);
  } catch (e) {
    btn.disabled = false;
    toast(e.message);
  }
}

async function saveEdit(resend) {
  const m = current?.chat.messages[editingMsg];
  const ta = $('#chat-messages [data-edit-form] textarea');
  if (!m || !ta || sending) return;
  const text = ta.value.trim();
  if (!text) return toast('ข้อความว่างเปล่า');
  const later = current.chat.messages.length - 1 - editingMsg;
  if (resend && later > 0 && !confirm(`ข้อความหลังจากนี้ ${later} ข้อความจะถูกลบ แล้วบัดดี้จะตอบใหม่ ต่อเลยไหม?`)) return;
  const url = `/api/chats/${current.chat.id}/messages/${m.id}`;
  editingMsg = -1;
  selectedMsg = -1;
  if (resend) {
    current.chat.messages = current.chat.messages.slice(0, current.chat.messages.indexOf(m) + 1);
    m.content = text;
    return runReply(() => replyApi(url, { method: 'PUT', body: { text, resend: true, ...specialBody() } }));
  }
  try {
    const data = await api(url, { method: 'PUT', body: { text } });
    m.content = text;
    current.chat = mergeChat(current.chat, data.chat);
    const row = chats.find((c) => c.id === data.chat.id);
    if (row) row.preview = data.chat.preview;
    renderMessages();
    toast('แก้ข้อความแล้ว');
  } catch (e) {
    toast(e.message);
    renderMessages();
  }
}

const TYPING_DOTS = '<span class="typing"><i></i><i></i><i></i></span>';
function typingHtml(note = '') {
  return `<div class="msg bot">${avButton(current.buddy)}
    <div class="bubble" id="live-reply">${TYPING_DOTS}${note ? `<small class="typing-note">${esc(note)}</small>` : ''}</div></div>`;
}

const lastServerId = (msgs) => msgs.reduce((m, x) => (x.id != null && x.id > m ? x.id : m), 0);

// เน็ตหลุดอยู่: รอจนกลับมา (ไม่เกินเวลาที่ให้)
function whenOnline(maxMs) {
  if (navigator.onLine !== false) return Promise.resolve();
  return new Promise((r) => {
    const t = setTimeout(done, maxMs);
    function done() { clearTimeout(t); window.removeEventListener('online', done); r(); }
    window.addEventListener('online', done);
  });
}

// ดึงแชทจากเซิร์ฟเวอร์ซ้ำเรื่อยๆ จนกว่าคำตอบใหม่จะมา (ใช้ตอนคำขอค้างหรือเน็ตหลุด)
// sentText = true: ถ้าเช็กได้ 2 รอบแล้วข้อความของเรายังไม่ถึงเซิร์ฟเวอร์ แปลว่าหายกลางทาง เลิกรอแล้วส่งใหม่ได้เลย
async function resyncChat(chatId, sinceId, { maxMs = 45000, sentText = false } = {}) {
  const until = Date.now() + maxMs;
  let last = null;
  let absent = 0;
  for (let round = 0; Date.now() < until; round++) {
    await new Promise((r) => setTimeout(r, round ? 2500 : 1000));
    await whenOnline(until - Date.now());
    try {
      last = await api(`/api/chats/${chatId}`, { timeout: 12000, retries: 0 });
      const msgs = last.chat.messages;
      const newest = msgs[msgs.length - 1];
      if (newest && newest.role === 'assistant' && (newest.id || 0) > sinceId) return { done: true, data: last };
      if (sentText && lastServerId(msgs) <= sinceId && ++absent >= 2) return { done: false, missing: true, data: last };
    } catch { /* เน็ตยังไม่กลับ ลองรอบถัดไป */ }
  }
  return { done: false, data: last };
}

// ห้องที่เปิดอยู่วาดไว้ตอนอีกห้องกำลังรอคำตอบ ปุ่ม "เล่าต่อ/ตอบใหม่" จึงยังไม่ขึ้น: วาดใหม่ให้ครบ
function refreshOpenRoom() {
  if (current && editingMsg < 0) renderMessages('', { keepScroll: true });
}

function noteChatRow(chat) {
  const row = chats.find((c) => c.id === chat?.id);
  if (row) { row.preview = chat.preview; row.updatedAt = chat.updatedAt; }
}

function applyReply(data) {
  current.chat = mergeChat(current.chat, data.chat);
  if (data.bond) onBond(data.bond);
  if (data.count) onCount(data.count);
  onSpecialResult(data);
  noteChatRow(data.chat);
}

// AI ทุกตัวคิวเต็มชั่วคราว: รอตามเวลาที่เซิร์ฟเวอร์บอกแล้วลองให้เองเงียบๆ (ผู้ใช้เห็นแค่บัดดี้กำลังพิมพ์)
const AI_BUSY_AUTO_RETRIES = 2;

// again = คำขอที่ใช้ตอนลองใหม่อัตโนมัติ (ส่งข้อความ: ข้อความถึงเซิร์ฟเวอร์แล้ว จึงขอให้ตอบใหม่แทนการส่งซ้ำ)
async function runReply(request, { text = null, autoRegen = true, retry = 'retry', again = null, busyTries = 0, resent = false } = {}) {
  sending = true;
  $('#send').disabled = true;
  const chatId = current.chat.id;
  const sinceId = lastServerId(current.chat.messages);
  renderMessages(typingHtml(busyTries ? 'บัดดี้กำลังเรียบเรียงคำตอบ อีกแป๊บนะ…' : ''));
  try {
    const data = await request();
    sending = false;
    // ระหว่างรอ ผู้เล่นเปิดแชทอื่นไปแล้ว: คำตอบอยู่ในเซิร์ฟเวอร์แล้ว อัปเดตแค่รายการแชท ไม่ทับห้องที่เปิดอยู่
    if (current?.chat.id !== chatId) { noteChatRow(data.chat); refreshOpenRoom(); return; }
    applyReply(data);
    renderMessages();
  } catch (e) {
    if (current?.chat.id !== chatId) { sending = false; refreshOpenRoom(); return; }
    if (e.code === 'ai_busy' && busyTries < AI_BUSY_AUTO_RETRIES && current?.chat.id === chatId) {
      const wait = Math.min(20, Math.max(4, Number(e.retryAfter) || 6));
      renderMessages(typingHtml('บัดดี้กำลังเรียบเรียงคำตอบ อีกแป๊บนะ…'));
      await new Promise((r) => setTimeout(r, wait * 1000));
      if (current?.chat.id === chatId) {
        runReply(again || request, { text, autoRegen, retry, again, busyTries: busyTries + 1 });
        return;
      }
      sending = false;
      return;
    }
    if (e.code === 'timeout' || e.code === 'network') {
      // คำขอค้าง: ไม่ต้องรีเฟรชเอง ระบบดึงคำตอบล่าสุดให้อัตโนมัติ
      renderMessages(typingHtml('การเชื่อมต่อช้า กำลังดึงคำตอบล่าสุดให้อัตโนมัติ…'));
      const r = await resyncChat(chatId, sinceId, { sentText: !!text });
      if (current?.chat.id !== chatId) { sending = false; $('#send').disabled = false; return; }
      if (r.done) {
        applyReply(r.data);
        sending = false;
        renderMessages();
        $('#send').disabled = false;
        return;
      }
      // ข้อความหายกลางทาง ไม่ถึงเซิร์ฟเวอร์: ส่งให้ใหม่เองหนึ่งครั้ง
      if (r.missing && !resent) { runReply(request, { text, autoRegen, retry, again, resent: true }); return; }
      const msgs = r.data?.chat.messages || [];
      const newest = msgs[msgs.length - 1];
      if (r.data) current.chat = mergeChat(current.chat, r.data.chat);
      sending = false;
      $('#send').disabled = false;
      // ข้อความของเราถึงเซิร์ฟเวอร์แล้วแต่บัดดี้ยังไม่ตอบ: ให้ตอบใหม่เองหนึ่งครั้ง
      if (newest?.role === 'user' && (newest.id || 0) > sinceId && autoRegen) {
        runReply(() => replyApi(`/api/chats/${chatId}/regenerate`, { body: { style: 'again', ...specialBody() } }), { autoRegen: false });
        return;
      }
      // ข้อความไม่ถึงเซิร์ฟเวอร์: คืนข้อความไว้ในช่องพิมพ์ ส่งใหม่ได้ทันที
      if (text && !(newest?.role === 'user' && (newest.id || 0) > sinceId)) {
        const input = $('#input');
        if (!input.value.trim()) { input.value = text; autosize(); saveDraft(); }
      }
      renderMessages(`<div class="msg error"><div class="bubble">ยังติดต่อบัดดี้ไม่ได้ ${text ? 'ข้อความยังอยู่ในช่องพิมพ์ กดส่งใหม่ได้เลย' : 'ลองอีกครั้งนะ'}</div></div>
        ${text ? '' : `<div class="msg-tools"><button type="button" data-act="${retry}">ลองอีกครั้ง</button></div>`}`);
      return;
    }
    sending = false;
    if (e.code === 'special_coins' || e.code === 'special_paid_only') {
      // ยังไม่ได้ส่งอะไรถึงเซิร์ฟเวอร์: เอาข้อความกลับคืนช่องพิมพ์ ปิดโมเดลพิเศษ แล้วส่งใหม่ได้เลย
      const last = current.chat.messages[current.chat.messages.length - 1];
      if (text && last?.role === 'user' && last.id == null) {
        current.chat.messages.pop();
        const input = $('#input');
        if (!input.value.trim()) { input.value = text; autosize(); saveDraft(); }
      }
      localStorage.setItem(SPECIAL_KEY, '0');
      renderSpecialChip();
      renderMessages();
      const again = text ? 'ข้อความยังอยู่ในช่องพิมพ์ กดส่งได้เลย' : 'กดอีกครั้งได้เลย';
      return toast(e.code === 'special_coins'
        ? `เหรียญไม่พอใช้โมเดลพิเศษ (${me?.special?.cost || ''} เหรียญต่อคำตอบ) ปิดให้แล้ว ${again}`
        : `${e.message} ปิดโมเดลพิเศษให้แล้ว ${again}`);
    }
    renderMessages(`<div class="msg error"><div class="bubble">ส่งไม่สำเร็จ: ${esc(e.message)}</div></div>
      <div class="msg-tools"><button type="button" data-act="${retry}">ลองอีกครั้ง</button></div>`);
  } finally {
    if (!sending) $('#send').disabled = false;
  }
}

function sendMessage(e) {
  e.preventDefault();
  if (sending || !current) return;
  if (current.chat.loading) return toast('กำลังโหลดแชท รอสักครู่นะ');
  const input = $('#input');
  const text = input.value.trim();
  if (!text) return;
  input.value = '';
  saveDraft();
  hideReplyOpts();
  closeTray();
  autosize();
  // แสดงข้อความของเราทันที ระหว่างรอบัดดี้ตอบ
  current.chat.messages.push({ role: 'user', content: text });
  const chatId = current.chat.id;
  runReply(() => replyApi(`/api/chats/${chatId}/messages`, { body: { text, ...specialBody() } }), {
    text,
    again: () => replyApi(`/api/chats/${chatId}/regenerate`, { body: { style: 'again', ...specialBody() } }),
  });
}

/* ---------- เฟส 4: Buddy Bond + ยอดแชท ---------- */
function renderBond(bond, bump = false) {
  const bar = $('#rel-bar');
  if (!bond) { bar.hidden = true; return; }
  const p = Math.max(-100, Math.min(100, Math.round(bond.points || 0)));
  const pos = (p + 100) / 2; // 0–100%
  const fill = $('#rel-fill');
  fill.className = `rel-fill ${p >= 0 ? 'pos' : 'neg'}`;
  fill.style.left = `${Math.min(50, pos)}%`;
  fill.style.width = `${Math.abs(pos - 50)}%`;
  const thumb = $('#rel-thumb');
  thumb.style.left = `${pos}%`;
  thumb.classList.toggle('neg', p < 0);
  $('#rel-num').textContent = p > 0 ? `+${p}` : String(p);
  $('#rel-name').textContent = bond.name || '';
  bar.hidden = false;
  if (bump) {
    bar.classList.remove('bump'); void bar.offsetWidth; bar.classList.add('bump');
    if (bond.delta) {
      const d = $('#rel-delta');
      d.textContent = bond.delta > 0 ? `+${bond.delta}` : String(bond.delta);
      d.className = `rel-delta ${bond.delta > 0 ? 'up' : 'down'}`;
      d.style.left = `${pos}%`;
      void d.offsetWidth;
      d.classList.add('show');
    }
  }
}

function onBond(bond) {
  const b = buddies.find((x) => x.id === current.buddy.id);
  if (b) b.bond = bond;
  current.buddy.bond = bond;
  current.bond = bond;
  renderBond(bond, !!bond.delta);
  renderGrid();
  if (bond.changed === 'up') toast(`ความสนิทเพิ่มขึ้น — ตอนนี้เป็น${bond.name}`);
  if (bond.changed === 'down') toast(`ความสัมพันธ์เปลี่ยนไป — ตอนนี้เป็น${bond.name}`);
}

function onCount(count) {
  if (!count.counted) return;
  const b = buddies.find((x) => x.id === current.buddy.id);
  if (b) { b.chats = count.chats; if (count.newBadge) b.badge = count.newBadge; }
  renderGrid();
  if (count.newBadge) toast(`${current.buddy.name} ได้รับ ${count.newBadge.name} แล้ว! ขอบคุณที่ช่วยกันคุยนะ`);
}

let bondInfo = null;
async function showBondInfo() {
  if (!current) return;
  try { bondInfo = bondInfo || await api('/api/progress/info'); } catch (e) { return toast(e.message); }
  const now = current.buddy.bond || { id: 'known', points: 0 };
  openInfoSheet(
    `ความสนิทกับ ${esc(current.buddy.name)} <span class="num">${now.points}</span>`,
    `<p class="hint">คุยอย่างใส่ใจ ความสนิทจะเพิ่มขึ้น ถ้ากวนหรือพูดแรง ความสัมพันธ์จะลดลง บัดดี้จะเปลี่ยนท่าทีตามระดับ</p>
     <table class="bond-table">${bondInfo.bondLevels.map((l) => `
       <tr class="${l.id === now.id ? 'now' : ''}"><td>${bondMeter({ points: l.at })}</td><td>${esc(l.name)}</td><td>${l.at > 0 ? '+' + l.at : l.at}</td><td>${esc(l.desc)}</td></tr>`).join('')}
     </table>`,
  );
}

function openInfoSheet(title, html) {
  $('#info-title').innerHTML = title;
  $('#info-body').innerHTML = html;
  $('#info-modal').hidden = false;
}

// ใช้ได้ทั้ง "ตอบใหม่" และ "ลองอีกครั้ง" (ข้อความของเราถูกบันทึกไว้แล้ว)
function regenerate(style = 'again') {
  if (sending || !current) return;
  const msgs = current.chat.messages;
  // ซ่อนคำตอบเดิมระหว่างรอ (ฝั่งเซิร์ฟเวอร์ลบให้หลังได้คำตอบใหม่ ถ้าพลาด คำตอบเดิมยังอยู่)
  const old = msgs[msgs.length - 1]?.role === 'assistant' ? msgs.pop() : null;
  editingMsg = -1;
  selectedMsg = -1;
  runReply(() => replyApi(`/api/chats/${current.chat.id}/regenerate`, { body: { style, ...specialBody() } }).catch((e) => {
    if (old) msgs.push(old);
    throw e;
  }));
}

// ปุ่ม "เล่าต่อ": ให้บัดดี้ดำเนินเรื่องต่อโดยไม่ต้องพิมพ์ (ไม่มีข้อความของเราโผล่ในแชท)
function continueStory() {
  if (sending || !current) return;
  if (current.chat.loading) return toast('กำลังโหลดแชท รอสักครู่นะ');
  editingMsg = -1;
  selectedMsg = -1;
  hideReplyOpts();
  closeTray();
  runReply(() => replyApi(`/api/chats/${current.chat.id}/continue`, { body: { ...specialBody() } }), { autoRegen: false, retry: 'continue' });
}

// ปุ่ม " ใส่ตัวเน้น
// ใส่เครื่องหมายครอบข้อความ: ไม่ได้เลือกคำ จะเว้นวรรคต่อท้ายข้อความเดิมให้แล้ววางเคอร์เซอร์ไว้ตรงกลาง
function wrapMark(mark) {
  const input = $('#input');
  const { selectionStart: s, selectionEnd: en, value } = input;
  const picked = value.slice(s, en);
  const pad = !picked && s > 0 && !/\s/.test(value[s - 1]) ? ' ' : '';
  input.value = value.slice(0, s) + pad + `${mark}${picked}${mark}` + value.slice(en);
  const pos = picked ? en + 2 : s + pad.length + 1;
  input.setSelectionRange(pos, pos);
  input.focus();
  autosize();
  saveDraft();
}
function insertEmphasis() { wrapMark('"'); }
function insertAction() { wrapMark('*'); }

/* ---------- ตัวลัดใต้ช่องข้อความในหน้าสร้างบัดดี้ ----------
   แตะครั้งเดียวใส่ได้เลยตรงเคอร์เซอร์: เครื่องหมายครอบ (มีคำที่เลือกไว้ก็ครอบคำนั้น ไม่มีก็ใส่คู่แล้ววางเคอร์เซอร์ไว้ตรงกลาง)
   หรือแทรกชื่อ {{user}} {{char}} */
const INS_CHIPS = {
  act: ['*', '*', '*การกระทำ*'],
  say: ['"', '"', '"คำพูด"'],
  emph: ['€', '€', '€ตัวเน้น€'],
  user: ['{{user}}', '', '{{user}}'],
  char: ['{{char}}', '', '{{char}}'],
};
const INS_FULL = ['act', 'say', 'emph', 'user', 'char'];
const INS_BASIC = ['act', 'user', 'char'];
function insChips(keys = INS_BASIC) {
  return `<div class="ins-row" role="toolbar" aria-label="ตัวลัด">${keys.map((k) => `<button class="ins" type="button" data-ins="${k}">${esc(INS_CHIPS[k][2])}</button>`).join('')}</div>`;
}
function insertInto(ta, key) {
  const [open, close] = INS_CHIPS[key];
  const { selectionStart: s, selectionEnd: e, value } = ta;
  const picked = value.slice(s, e);
  const text = close ? open + picked + close : open;
  if (value.length - picked.length + text.length > ta.maxLength && ta.maxLength > 0) return toast('ข้อความยาวเต็มช่องแล้ว');
  ta.focus();
  ta.setRangeText(text, s, e, 'end');
  // ไม่ได้เลือกคำ: วางเคอร์เซอร์ไว้ระหว่างเครื่องหมายคู่ พิมพ์ต่อได้ทันที
  if (close && !picked) { const pos = s + open.length; ta.setSelectionRange(pos, pos); }
  ta.dispatchEvent(new Event('input', { bubbles: true }));
}
function bindInsChips() {
  // กดค้างที่ปุ่มแล้วช่องพิมพ์ไม่หลุดโฟกัส คีย์บอร์ดมือถือจึงไม่ปิดลง
  document.addEventListener('pointerdown', (e) => { if (e.target.closest('[data-ins]')) e.preventDefault(); });
  document.addEventListener('mousedown', (e) => { if (e.target.closest('[data-ins]')) e.preventDefault(); });
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-ins]');
    if (!b) return;
    const ta = b.closest('.ins-row')?.previousElementSibling;
    if (ta && (ta.tagName === 'TEXTAREA' || ta.tagName === 'INPUT')) insertInto(ta, b.dataset.ins);
  });
  // ฟอร์มแบบละเอียด: ข้อความแรกแสดงเหมือนแชท จึงมีครบทุกตัว
  // ช่องที่คนอื่นเห็นเป็นตัวหนังสือธรรมดา (* กับ € จะขึ้นตามที่พิมพ์) มีแค่ชื่อ ช่องที่ส่งให้ AI มีการกระทำกับชื่อ
  const NAMES = ['user', 'char'];
  const KEYS = { firstMessage: INS_FULL, scene: NAMES, publicInfo: NAMES, creatorNote: NAMES };
  for (const name of ['publicInfo', 'personality', 'scene', 'firstMessage', 'creatorNote', 'systemPrompt']) {
    $('#lab-form').elements[name]?.insertAdjacentHTML('afterend', insChips(KEYS[name]));
  }
}

function autosize() {
  const t = $('#input');
  t.style.height = 'auto';
  t.style.height = Math.min(t.scrollHeight, 140) + 'px';
}

/* ---------- แชทของฉัน ---------- */
async function refreshChats() {
  if (!me) { chats = []; return; }
  try { chats = (await api('/api/chats')).chats; } catch (e) { if (e.status === 401) chats = []; } // เน็ตหรือเซิร์ฟเวอร์สะดุด: ใช้รายการเดิมไปก่อน
}

async function loadChatList() {
  // มีรายการอยู่แล้ว: โชว์ทันที แล้วค่อยอัปเดตเมื่อได้ของใหม่
  if (chats.length) renderChatList();
  else $('#chat-list').innerHTML = '<p class="loading">กำลังโหลด…</p>';
  await refreshChats();
  renderChatList();
}

function renderChatList() {
  // 1 แถวต่อบัดดี้ 1 ตัว (แชทเรียงจากล่าสุดอยู่แล้ว แถวแรกของแต่ละบัดดี้คือแชทล่าสุด)
  const groups = new Map();
  for (const c of chats) {
    const b = buddies.find((x) => x.id === c.buddyId);
    if (!b) continue;
    if (!groups.has(b.id)) groups.set(b.id, { b, latest: c, count: 0 });
    groups.get(b.id).count++;
  }
  const rows = [...groups.values()];
  $('#chat-list').innerHTML = rows.length
    ? rows.map(({ b, latest, count }) => `<button class="chat-row" data-open="${latest.id}" type="button">
          <div class="mini">${portrait(b, 'row')}</div>
          <div class="txt"><div class="name">${esc(b.name)}${count > 1 ? ` <span class="thread-count">${count} แชท</span>` : ''}</div>
            <div class="last">${esc(fillVars(latest.preview, b.name))}</div></div>
          <time>${timeAgo(latest.updatedAt)}</time></button>`).join('')
    : '<p class="empty">ยังไม่มีแชท ไปทักบัดดี้ที่ลานบัดดี้ได้เลย</p>';
}

// สลับแชทกับบัดดี้ตัวเดิม / เริ่มแชทใหม่ / ลบแชท (เปิดจากปุ่มสลับแชทในห้องแชท)
async function openThreads() {
  if (!current) return;
  await refreshChats();
  const b = current.buddy;
  const list = chats.filter((c) => c.buddyId === b.id);
  openInfoSheet(
    `แชทกับ ${esc(b.name)}`,
    `<p class="hint">แชททุกเรื่องกับ ${esc(b.name)} อยู่ที่นี่ แต่ละแชทเป็นเรื่องแยกกัน ความสนิทและสิ่งที่ ${esc(b.name)} จำเกี่ยวกับคุณใช้ร่วมกันทุกแชท</p>
     <button class="btn btn-primary block" type="button" data-thread-new>${ic('plus')}เริ่มแชทใหม่กับ ${esc(b.name)}</button>
     <button class="btn btn-ghost block mem-open" type="button" data-memory-open>${ic('book')}สิ่งที่ ${esc(b.name)} จำได้</button>
     <div class="thread-list">${list.map((c, i) => `
       <div class="thread ${c.id === current.chat.id ? 'now' : ''}">
         <button class="thread-main" type="button" data-thread-open="${c.id}">
           <b>แชทที่ ${list.length - i}${c.id === current.chat.id ? ' · กำลังคุยอยู่' : ''}</b>
           <span class="last">${esc(fillVars(c.preview, b.name))}</span>
           <small>${timeAgo(c.updatedAt)}</small>
         </button>
         <button class="icon-btn" type="button" data-thread-del="${c.id}" aria-label="ลบแชทนี้" title="ลบแชทนี้">${ic('trash')}</button>
       </div>`).join('')}</div>`,
  );
}

// ความจำของบัดดี้: ดูสิ่งที่บัดดี้จำเกี่ยวกับเรา (ใช้ทุกแชท) และเรื่องราวในแชทนี้ สั่งลืมทีละข้อหรือทั้งหมดได้
async function openMemory() {
  if (!current) return;
  const b = current.buddy;
  let m;
  try {
    m = await api(`/api/chats/${current.chat.id}/memory`);
  } catch (e) {
    return toast(e.message);
  }
  const facts = String(m.facts || '').split('\n').map((l) => l.trim()).filter(Boolean);
  const story = String(m.story || '').split('\n').map((l) => l.trim()).filter(Boolean);
  const item = (l) => esc(l.replace(/^-\s*/, ''));
  openInfoSheet(
    `สิ่งที่ ${esc(b.name)} จำได้`,
    `<p class="hint">${esc(b.name)} จดเรื่องสำคัญไว้เองระหว่างคุย (ทุกๆ 2–3 รอบ) จะได้ไม่ลืมและไม่ถามซ้ำ ความจำเกี่ยวกับ ${esc(m.player)} ใช้ร่วมกันทุกแชทกับ ${esc(b.name)} และไม่มีใครเห็นนอกจากคุณ</p>
     <div class="field-label">${ic('user')}เกี่ยวกับ ${esc(m.player)}</div>
     ${facts.length
       ? `<div class="mem-list">${facts.map((l) => `<div class="mem-item"><span>${item(l)}</span>
           <button class="icon-btn" type="button" data-memory-forget="${esc(l)}" aria-label="ให้ลืมข้อนี้" title="ให้ลืมข้อนี้">${ic('trash')}</button></div>`).join('')}</div>
          <button class="btn btn-ghost block" type="button" data-memory-forget-all>${ic('trash')}ให้ ${esc(b.name)} ลืมเรื่องของคุณทั้งหมด</button>`
       : `<p class="hint">ยังไม่ได้จดอะไร คุยกันอีกสักพักแล้ว ${esc(b.name)} จะเริ่มจำเอง</p>`}
     <div class="field-label" style="margin-top:16px">${ic('book')}เรื่องราวในแชทนี้</div>
     ${story.length
       ? `<div class="mem-list">${story.map((l) => `<div class="mem-item"><span>${item(l)}</span></div>`).join('')}</div>`
       : '<p class="hint">ยังไม่ได้จด</p>'}`,
  );
}

async function forgetMemory(line) {
  const name = current?.buddy?.name || 'บัดดี้';
  if (!line && !confirm(`ให้ ${name} ลืมทุกอย่างที่จดไว้เกี่ยวกับคุณ? (ข้อความในแชทยังอยู่)`)) return;
  try {
    await api(`/api/chats/${current.chat.id}/memory/forget`, { method: 'POST', body: line ? { line } : {} });
    toast(line ? `${name} ลืมข้อนั้นแล้ว` : `${name} ลืมเรื่องของคุณแล้ว`);
    openMemory();
  } catch (e) {
    toast(e.message);
  }
}

async function deleteThread(id) {
  if (!confirm('ลบแชทนี้ถาวร? ข้อความในแชทนี้จะหายทั้งหมด (ความสนิทไม่หาย)')) return;
  try {
    await api(`/api/chats/${id}`, { method: 'DELETE' });
    dropChatCache(id);
    chats = chats.filter((c) => c.id !== id);
    if (current && current.chat.id === id) {
      const next = chats.find((c) => c.buddyId === current.buddy.id);
      $('#info-modal').hidden = true;
      if (next) await openChat(next.id);
      else show('chats');
    } else {
      openThreads();
    }
    toast('ลบแชทแล้ว');
  } catch (e) {
    toast(e.message);
  }
}


/* ---------- Buddy Lab ---------- */
let editing = null;       // id ของบัดดี้ที่กำลังแก้ (null = ปั้นใหม่)
let labImages = [];       // [{ image, url, caption }]
let labAvatar = null;     // id ของรูปหลัก
let labBg = null;         // { image, url }

async function refreshBuddies() {
  try { buddies = (await api('/api/buddies')).buddies || []; } catch {}
  renderGrid();
  renderProfileBuddies();
}

function renderLab() {
  const mine = buddies.filter((b) => b.mine);
  $('#lab-list').innerHTML = mine.length
    ? mine.map((b) => `
      <button class="card" data-edit="${b.id}" type="button">
        <div class="card-img">${portrait(b, 'lab')}<span class="age">${b.age} ปี</span>${cardBadge(b)}</div>
        <div class="card-body"><div class="card-name">${esc(b.name)}</div><div class="card-job">${ic('pen')}แตะเพื่อแก้ไข</div>${b.status === 'draft' ? '' : labProgress(b)}${labCreatorLine(b)}</div>
      </button>`).join('')
    : '<p class="empty">ยังไม่มีบัดดี้ที่คุณปั้น กด "ปั้นบัดดี้ใหม่" ได้เลย</p>';
}

function labProgress(b) {
  const chats = b.chats || 0;
  if (!b.next) return `<div class="progress-line">${chats.toLocaleString()} แชท · ได้รางวัลครบแล้ว</div>`;
  const pct = Math.round((chats / b.next.min) * 100);
  return `<div class="progress-line">${chats.toLocaleString()} / ${b.next.min} แชท → ${esc(b.next.name)}
    <div class="track"><i style="width:${pct}%"></i></div></div>`;
}

async function openEditor(id = null, { full = false } = {}) {
  if (!me) return openAuth('login', () => openEditor(id, { full }));
  // ปั้นใหม่: เริ่มจากขั้นตอนง่ายก่อน (กด "แบบละเอียด" ได้ทุกเมื่อ)
  if (!id && !full) return startWizard();
  const f = $('#lab-form');
  f.reset();
  editing = id;
  labImages = [];
  labAvatar = null;
  labBg = null;
  labSides = [];
  setDraftNote(null);
  $('#lab-error').hidden = true;
  $('#editor-title').textContent = id ? 'แก้ไขบัดดี้' : 'ปั้นบัดดี้ใหม่';
  $('#lab-delete').hidden = !id;
  if (id) {
    try {
      const { buddy: d } = await api(`/api/lab/buddies/${id}`);
      for (const k of ['name', 'emoji', 'gender', 'age', 'job', 'tagline', 'speechSelf', 'speechYou', 'speechStyle', 'statusLine',
        'publicInfo', 'personality', 'scene', 'firstMessage', 'creatorNote', 'systemPrompt']) {
        if (f.elements[k]) f.elements[k].value = d[k] ?? '';
      }
      f.elements.tags.value = (d.tags || []).join(' ');
      f.querySelector(`[name=visibility][value=${d.visibility}]`).checked = true;
      labImages = (d.gallery || []).map((g) => ({ image: g.image, url: g.url, caption: g.caption || '' }));
      labAvatar = d.avatar;
      if (d.avatar && !labImages.some((g) => g.image === d.avatar)) labImages.unshift({ image: d.avatar, url: d.avatarUrl, caption: '' });
      if (d.background) labBg = { image: d.background, url: d.backgroundUrl };
      labSides = (d.sideCharacters || []).map((c) => ({ ...c }));
      setDraftNote(d);
      if (d.status === 'hidden') showLabError('บัดดี้ตัวนี้ถูกซ่อนเพราะมีคนรายงาน ผู้พัฒนาจะตรวจสอบ');
      if (d.status === 'pending') showLabError(`รอแอดมินตรวจอยู่ ยังไม่ขึ้นลานบัดดี้ (${d.reviewNote || 'รอตรวจ'})`);
      if (d.status === 'rejected') showLabError(`${d.reviewNote || 'แอดมินไม่อนุมัติ'} — แก้ไขข้อมูลแล้วบันทึกใหม่ได้`);
    } catch (e) {
      return toast(e.message);
    }
  } else {
    f.elements.age.value = 25;
  }
  closeModal();
  renderLabImages();
  renderSides();
  updateLabCounters();
  show('editor');
}

function renderLabImages() {
  if (!labAvatar && labImages.length) labAvatar = labImages[0].image;
  $('#lab-gallery').innerHTML = labImages.map((g, i) => `
    <div class="lab-shot ${g.image === labAvatar ? 'main' : ''}">
      <img src="${esc(g.url)}" alt="">
      <div class="tools">
        <button type="button" data-star="${i}" title="ตั้งเป็นรูปหลัก" aria-label="ตั้งเป็นรูปหลัก">${ic('star', g.image === labAvatar ? 'fill' : '')}</button>
        <button type="button" data-remove="${i}" title="ลบรูป" aria-label="ลบรูป">${ic('close')}</button>
      </div>
      <input data-caption="${i}" maxlength="60" placeholder="คำบรรยายรูป" value="${esc(g.caption)}">
    </div>`).join('');
  $('#lab-bg').innerHTML = labBg ? `<img src="${esc(labBg.url)}" alt="พื้นหลังแชท">` : '';
  $('#remove-bg').hidden = !labBg;
}

function setLabCounter(el) {
  const ta = $('#lab-form').elements[el.dataset.count];
  if (!ta) return;
  const text = `${ta.value.length.toLocaleString()} / ${Number(ta.maxLength).toLocaleString()}`;
  if (el.textContent !== text) el.textContent = text;
}
function updateLabCounters() {
  document.querySelectorAll('#lab-form [data-count]').forEach(setLabCounter);
}
// ตอนพิมพ์: อัปเดตแค่ตัวนับของช่องที่กำลังพิมพ์ และรวมเป็นครั้งเดียวต่อเฟรม
// (เดิมอ่านค่าทุกช่องแล้วเขียนตัวนับทุกตัวทุกครั้งที่กดแป้น ทำให้มือถือหน่วง)
const labCountQueue = new Set();
let labCountFrame = 0;
function queueLabCounter(name) {
  if (!name) return;
  labCountQueue.add(name);
  if (labCountFrame) return;
  labCountFrame = requestAnimationFrame(() => {
    labCountFrame = 0;
    for (const n of labCountQueue) {
      const el = document.querySelector(`#lab-form [data-count="${n}"]`);
      if (el) setLabCounter(el);
    }
    labCountQueue.clear();
  });
}

/* ---------- แก้รูปก่อนอัปโหลด: ครอป หมุน ซูม กลับรูป ----------
   ทุกจุดที่อัปโหลดรูปจะเปิดหน้านี้ก่อน รูปที่ส่งขึ้นเซิร์ฟเวอร์คือรูปที่ครอปแล้วเท่านั้น
   สัดส่วนตามที่แอปแสดงจริง: โปรไฟล์ 1:1 (วงกลม) ปก 3:1 บัดดี้ 3:4 (การ์ด) พื้นหลังเลือกได้ */
const CROP_KINDS = {
  avatar: { title: 'ครอปรูปโปรไฟล์', ratios: [[1, '1:1']], round: true },
  cover: { title: 'ครอปรูปปก', ratios: [[3, '3:1']] },
  buddy: { title: 'ครอปรูปบัดดี้', ratios: [[3 / 4, '3:4']] },
  bg: { title: 'ครอปพื้นหลังแชท', ratios: [[9 / 16, 'แนวตั้ง 9:16'], [3 / 4, '3:4'], [16 / 9, 'แนวนอน 16:9']] },
};
const CROP_MAX_ZOOM = 5;
let crop = null;

async function loadCropImage(file) {
  let img;
  try { img = await createImageBitmap(file); }
  catch {
    img = await new Promise((res, rej) => {
      const el = new Image();
      const url = URL.createObjectURL(file);
      el.onload = () => { URL.revokeObjectURL(url); res(el); };
      el.onerror = () => { URL.revokeObjectURL(url); rej(new Error('เปิดรูปนี้ไม่ได้ ลองใช้ไฟล์ JPG หรือ PNG')); };
      el.src = url;
    });
  }
  const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
  if (!w || !h) throw new Error('เปิดรูปนี้ไม่ได้ ลองใช้ไฟล์ JPG หรือ PNG');
  // รูปย่อสำหรับลากดูในหน้าจอ (ลื่นกว่า) ส่วนรูปจริงใช้ตอนกดใช้รูปนี้
  let prev = img;
  const big = Math.max(w, h);
  if (big > 1600) {
    const k = 1600 / big;
    prev = document.createElement('canvas');
    prev.width = Math.round(w * k);
    prev.height = Math.round(h * k);
    prev.getContext('2d').drawImage(img, 0, 0, prev.width, prev.height);
  }
  return { img, prev, w, h };
}

// เปิดหน้าแก้รูป คืนค่าเป็น canvas ที่ครอปแล้ว หรือ null ถ้ากดยกเลิก
async function openCropper(file, kind, maxSide, note = '') {
  const conf = CROP_KINDS[kind];
  const src = await loadCropImage(file);
  if (crop) finishCrop(null);
  return new Promise((resolve) => {
    crop = { ...src, conf, maxSide, ratio: conf.ratios[0][0], rot: 0, fh: false, fv: false, zoom: 1, ox: 0, oy: 0, sw: 0, sh: 0, pts: new Map(), resolve };
    $('#crop-title').textContent = conf.title;
    $('#crop-modal .crop-hint').textContent = (note ? note + ' · ' : '') + 'ลากรูปเพื่อเลื่อน ถ่างนิ้วหรือหมุนล้อเมาส์เพื่อซูม';
    const tabs = $('#crop-ratios');
    tabs.hidden = conf.ratios.length < 2;
    tabs.innerHTML = conf.ratios.map(([r, label], i) => `<button type="button" role="tab" data-ratio="${i}" aria-selected="${i === 0}">${label}</button>`).join('');
    $('#crop-stage').classList.toggle('round', !!conf.round);
    $('#crop-zoom').value = 1;
    $('#crop-modal').hidden = false;
    layoutCrop();
    $('#crop-stage').focus({ preventScroll: true });
  });
}

function finishCrop(result) {
  if (!crop) return;
  const { resolve } = crop;
  crop = null;
  $('#crop-modal').hidden = true;
  $('#crop-stage').classList.remove('dragging');
  resolve(result);
}

// ขนาดรูปหลังหมุน (หมุน 90/270 องศา กว้างกับสูงสลับกัน)
const cropDims = () => (crop.rot % 2 ? [crop.h, crop.w] : [crop.w, crop.h]);
const cropBase = (cw, ch) => { const [W, H] = cropDims(); return Math.max(cw / W, ch / H); };

function layoutCrop() {
  if (!crop) return;
  const wrap = $('#crop-modal .crop-wrap');
  const maxW = wrap.clientWidth || 320;
  const maxH = Math.min(window.innerHeight * 0.5, 460);
  let sw = Math.min(maxW, maxH * crop.ratio);
  let sh = sw / crop.ratio;
  sw = Math.round(sw); sh = Math.round(sh);
  const stage = $('#crop-stage');
  stage.style.width = sw + 'px';
  stage.style.height = sh + 'px';
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const cv = $('#crop-canvas');
  cv.width = Math.round(sw * dpr);
  cv.height = Math.round(sh * dpr);
  crop.sw = sw; crop.sh = sh;
  clampCrop();
  drawCrop();
}

// ไม่ให้เลื่อนจนเห็นขอบว่างในกรอบ
function clampCrop() {
  const [W, H] = cropDims();
  const s = cropBase(crop.sw, crop.sh) * crop.zoom;
  const mx = Math.max(0, (W * s - crop.sw) / 2) / crop.sw;
  const my = Math.max(0, (H * s - crop.sh) / 2) / crop.sh;
  crop.ox = Math.min(mx, Math.max(-mx, crop.ox));
  crop.oy = Math.min(my, Math.max(-my, crop.oy));
}

function paintCrop(ctx, cw, ch, img) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, cw, ch);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  const s = cropBase(cw, ch) * crop.zoom;
  ctx.translate(cw / 2 + crop.ox * cw, ch / 2 + crop.oy * ch);
  ctx.scale(crop.fh ? -1 : 1, crop.fv ? -1 : 1);
  ctx.rotate(crop.rot * Math.PI / 2);
  ctx.drawImage(img, -crop.w * s / 2, -crop.h * s / 2, crop.w * s, crop.h * s);
}

let cropFrame = 0;
function drawCrop() {
  if (cropFrame) return;
  cropFrame = requestAnimationFrame(() => {
    cropFrame = 0;
    if (!crop) return;
    const cv = $('#crop-canvas');
    paintCrop(cv.getContext('2d'), cv.width, cv.height, crop.prev);
  });
}

// ซูมโดยให้จุด (px, py) ในกรอบอยู่ที่เดิม (นับจากกลางกรอบ หน่วยพิกเซลจอ)
function zoomCropAt(px, py, z) {
  z = Math.min(CROP_MAX_ZOOM, Math.max(1, z));
  const r = z / crop.zoom;
  crop.ox = (px - (px - crop.ox * crop.sw) * r) / crop.sw;
  crop.oy = (py - (py - crop.oy * crop.sh) * r) / crop.sh;
  crop.zoom = z;
  $('#crop-zoom').value = z;
  clampCrop();
  drawCrop();
}

function panCrop(dx, dy) {
  crop.ox += dx / crop.sw;
  crop.oy += dy / crop.sh;
  clampCrop();
  drawCrop();
}

function cropAction(act) {
  if (!crop) return;
  if (act === 'rot-l' || act === 'rot-r') {
    // หมุนตามที่เห็นบนจอเสมอ แม้กลับรูปอยู่
    const d = (act === 'rot-r' ? 1 : -1) * (crop.fh !== crop.fv ? -1 : 1);
    crop.rot = (crop.rot + d + 4) % 4;
    crop.ox = 0; crop.oy = 0;
  } else if (act === 'flip-h') { crop.fh = !crop.fh; crop.ox = -crop.ox; }
  else if (act === 'flip-v') { crop.fv = !crop.fv; crop.oy = -crop.oy; }
  else if (act === 'reset') {
    Object.assign(crop, { rot: 0, fh: false, fv: false, zoom: 1, ox: 0, oy: 0 });
    $('#crop-zoom').value = 1;
  }
  clampCrop();
  drawCrop();
}

// วาดรูปจริงตามกรอบที่เลือก ไม่ขยายเกินความละเอียดของรูปต้นฉบับ
function renderCropOutput() {
  const s = cropBase(crop.sw, crop.sh) * crop.zoom;
  const vw = crop.sw / s, vh = crop.sh / s;
  const f = Math.min(1, crop.maxSide / Math.max(vw, vh));
  const out = document.createElement('canvas');
  out.width = Math.max(1, Math.round(vw * f));
  out.height = Math.max(1, Math.round(vh * f));
  paintCrop(out.getContext('2d'), out.width, out.height, crop.img);
  return out;
}

function bindCropper() {
  const stage = $('#crop-stage');
  stage.tabIndex = 0;
  stage.setAttribute('aria-label', 'พื้นที่ครอปรูป ใช้ลูกศรเลื่อน และ + หรือ - เพื่อซูม');
  const local = (e) => { const r = stage.getBoundingClientRect(); return [e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2]; };
  stage.addEventListener('pointerdown', (e) => {
    if (!crop) return;
    stage.setPointerCapture(e.pointerId);
    crop.pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    stage.classList.add('dragging');
  });
  stage.addEventListener('pointermove', (e) => {
    if (!crop || !crop.pts.has(e.pointerId)) return;
    const pts = crop.pts;
    if (pts.size === 1) {
      const p = pts.get(e.pointerId);
      panCrop(e.clientX - p.x, e.clientY - p.y);
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      return;
    }
    const [a, b] = [...pts.values()];
    const before = { mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) };
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const [c, d] = [...pts.values()];
    const after = { mx: (c.x + d.x) / 2, my: (c.y + d.y) / 2, d: Math.hypot(c.x - d.x, c.y - d.y) };
    panCrop(after.mx - before.mx, after.my - before.my);
    if (before.d > 0) {
      const [px, py] = local({ clientX: after.mx, clientY: after.my });
      zoomCropAt(px, py, crop.zoom * (after.d / before.d));
    }
  });
  const up = (e) => {
    if (!crop) return;
    crop.pts.delete(e.pointerId);
    if (!crop.pts.size) stage.classList.remove('dragging');
  };
  stage.addEventListener('pointerup', up);
  stage.addEventListener('pointercancel', up);
  stage.addEventListener('wheel', (e) => {
    if (!crop) return;
    e.preventDefault();
    const [px, py] = local(e);
    zoomCropAt(px, py, crop.zoom * Math.exp(-e.deltaY * 0.0015));
  }, { passive: false });
  stage.addEventListener('keydown', (e) => {
    if (!crop) return;
    const step = 12;
    const moves = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
    if (moves[e.key]) { e.preventDefault(); panCrop(...moves[e.key]); }
    else if (e.key === '+' || e.key === '=') { e.preventDefault(); zoomCropAt(0, 0, crop.zoom * 1.1); }
    else if (e.key === '-') { e.preventDefault(); zoomCropAt(0, 0, crop.zoom / 1.1); }
  });
  $('#crop-zoom').addEventListener('input', (e) => { if (crop) zoomCropAt(0, 0, Number(e.target.value)); });
  $('#crop-modal').addEventListener('click', (e) => {
    const t = e.target.closest('[data-crop], [data-crop-cancel], [data-ratio], #crop-ok');
    if (!t || !crop) return;
    if (t.id === 'crop-ok') return finishCrop(renderCropOutput());
    if (t.dataset.cropCancel !== undefined) return finishCrop(null);
    if (t.dataset.ratio !== undefined) {
      crop.ratio = crop.conf.ratios[Number(t.dataset.ratio)][0];
      $('#crop-ratios').querySelectorAll('button').forEach((b) => b.setAttribute('aria-selected', String(b === t)));
      crop.ox = 0; crop.oy = 0;
      return layoutCrop();
    }
    cropAction(t.dataset.crop);
  });
  // Esc ปิดเฉพาะหน้าแก้รูป ไม่ไปปิดหน้าต่างที่อยู่ข้างหลัง
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !crop) return;
    e.stopPropagation();
    finishCrop(null);
  }, true);
  window.addEventListener('resize', () => { if (crop) layoutCrop(); });
}

function canvasToDataUrl(canvas) {
  for (const q of [0.85, 0.75, 0.6, 0.45]) {
    let url = canvas.toDataURL('image/webp', q);
    if (!url.startsWith('data:image/webp')) url = canvas.toDataURL('image/jpeg', q);
    if (url.length * 0.75 < 380 * 1024) return url;
  }
  throw new Error('รูปใหญ่เกินไป ลองใช้รูปที่เล็กลง');
}

// ย่อรูปในเครื่องก่อนอัปโหลด (ด้านยาวสุดไม่เกิน maxSide) แล้วแปลงเป็น WebP
async function shrinkImage(file, maxSide) {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height);
  return canvasToDataUrl(canvas);
}

// kind = ชนิดรูป (avatar, cover, buddy, bg) จะเปิดหน้าแก้รูปก่อน คืนค่า null ถ้าผู้ใช้กดยกเลิก
async function uploadImage(file, maxSide, { kind, note, busy = 'กำลังอัปโหลดรูป…' } = {}) {
  if (!file.type.startsWith('image/')) throw new Error('เลือกได้เฉพาะไฟล์รูป');
  let dataUrl;
  if (kind) {
    const canvas = await openCropper(file, kind, maxSide, note);
    if (!canvas) return null;
    dataUrl = canvasToDataUrl(canvas);
  } else {
    dataUrl = await shrinkImage(file, maxSide);
  }
  if (busy) toast(busy);
  const { id, url } = await api('/api/images', { method: 'POST', body: { dataUrl } });
  return { image: id, url };
}

async function addImages(files) {
  const list = [...files];
  for (const [i, file] of list.entries()) {
    if (labImages.length >= 6) { toast('ใส่รูปได้สูงสุด 6 รูป'); break; }
    try {
      const note = list.length > 1 ? `รูปที่ ${i + 1} จาก ${list.length} (กดยกเลิกเพื่อข้ามรูปนี้)` : '';
      const up = await uploadImage(file, 768, { kind: 'buddy', note });
      if (!up) continue;
      labImages.push({ ...up, caption: '' });
      renderLabImages();
    } catch (e) {
      toast(e.message);
    }
  }
}

function showLabError(msg) {
  $('#lab-error').textContent = msg;
  $('#lab-error').hidden = false;
}

function saveBuddy(e) {
  e.preventDefault();
  return submitBuddy();
}

async function submitBuddy({ draft = false, fromWizard = false } = {}) {
  const f = $('#lab-form');
  const v = (k) => f.elements[k].value;
  const body = {
    name: v('name'), emoji: v('emoji'), gender: v('gender'), age: draft && v('age') === '' ? null : Number(v('age')), job: v('job'),
    tags: v('tags'), tagline: v('tagline'), speechSelf: v('speechSelf'), speechYou: v('speechYou'),
    speechStyle: v('speechStyle'), statusLine: v('statusLine'), publicInfo: v('publicInfo'), personality: v('personality'), scene: v('scene'),
    firstMessage: v('firstMessage'), creatorNote: v('creatorNote'), systemPrompt: v('systemPrompt'),
    visibility: f.querySelector('[name=visibility]:checked').value,
    avatar: labAvatar,
    background: labBg?.image || null,
    gallery: labImages.map((g) => ({ image: g.image, caption: g.caption })),
    sideCharacters: labSides.map((c) => ({ name: (c.name || '').trim(), relation: (c.relation || '').trim(), detail: (c.detail || '').trim(), age: c.age === '' || c.age == null ? null : Number(c.age) }))
      .filter((c) => c.name || c.relation || c.detail),
    draft,
  };
  if (draft) return saveLabDraft(body, fromWizard);
  const btn = $('#lab-save');
  btn.disabled = true;
  btn.textContent = body.visibility === 'public' ? '⏳ กำลังเผยแพร่…' : '⏳ กำลังบันทึก…';
  $('#lab-error').hidden = true;
  try {
    const { buddy, status } = editing
      ? await api(`/api/lab/buddies/${editing}`, { method: 'PUT', body })
      : await api('/api/lab/buddies', { method: 'POST', body });
    await refreshBuddies();
    toast(status === 'pending' ? `บันทึก ${buddy.name} แล้ว รอแอดมินตรวจก่อนขึ้นลานบัดดี้ ระหว่างรอคุยเองได้`
      : status === 'hidden' ? `บันทึก ${buddy.name} แล้ว (ยังถูกซ่อนอยู่จนกว่าผู้พัฒนาจะตรวจ)`
      : body.visibility === 'public' && !buddy.reviewed ? `เผยแพร่ ${buddy.name} แล้ว แอดมินจะตรวจอีกที ผ่านแล้วถึงนับรางวัลครีเอเตอร์`
      : body.visibility === 'public' ? `เผยแพร่ ${buddy.name} แล้ว` : `บันทึก ${buddy.name} แล้ว`);
    wiz = null;
    show('lab');
    if (!editing) showIdCard(buddy, status);
    else openBuddy(buddy.id);
  } catch (err) {
    if (currentView === 'wizard') show('editor');
    showLabError(err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = 'บันทึกบัดดี้';
  }
}

// บันทึกแบบร่าง: ไม่ต้องกรอกครบ และไม่ขึ้นลานบัดดี้ (บัดดี้ที่เผยแพร่แล้ว คนอื่นยังคุยกับเวอร์ชันเดิม)
async function saveLabDraft(body, fromWizard) {
  const btn = $('#lab-draft');
  btn.disabled = true;
  $('#lab-error').hidden = true;
  try {
    const { buddy, status } = editing
      ? await api(`/api/lab/buddies/${editing}`, { method: 'PUT', body })
      : await api('/api/lab/buddies', { method: 'POST', body });
    editing = buddy.id;
    $('#lab-delete').hidden = false;
    $('#editor-title').textContent = 'แก้ไขบัดดี้';
    setDraftNote(status === 'draft' ? { isDraft: true } : { hasDraft: true });
    await refreshBuddies();
    toast(status === 'draft' ? `บันทึกแบบร่าง ${buddy.name} แล้ว กลับมาแก้ต่อได้ที่ Buddy Lab` : `บันทึกแบบร่างแล้ว คนอื่นยังเห็น ${buddy.name} เวอร์ชันเดิมจนกว่าคุณจะกดบันทึกบัดดี้`);
    if (fromWizard) { wiz = null; show('lab'); }
  } catch (err) {
    if (currentView === 'wizard') show('editor');
    showLabError(err.message);
  } finally {
    btn.disabled = false;
  }
}

async function removeBuddy() {
  if (!editing || !confirm('ลบบัดดี้ตัวนี้ถาวร? แชทที่คุยกับบัดดี้ตัวนี้จะเปิดไม่ได้อีก')) return;
  try {
    await api(`/api/lab/buddies/${editing}`, { method: 'DELETE' });
    await refreshBuddies();
    toast('ลบบัดดี้แล้ว');
    show('lab');
  } catch (e) {
    toast(e.message);
  }
}

async function reportBuddy(id) {
  if (!me) return openAuth('login', () => reportBuddy(id));
  const reason = prompt('รายงานบัดดี้ตัวนี้เพราะอะไร? (เช่น เนื้อหาทางเพศ เนื้อหารุนแรง แอบอ้างคนจริง)');
  if (reason === null) return;
  try {
    await api(`/api/buddies/${id}/report`, { method: 'POST', body: { reason } });
    toast('ส่งรายงานแล้ว ขอบคุณที่ช่วยดูแลชุมชน');
  } catch (e) {
    toast(e.message);
  }
}

/* ---------- คิวตรวจบัดดี้ (แอดมิน) ---------- */
function renderPendingBuddies(list) {
  $('#pending-count').textContent = list.length ? `(${list.length})` : '';
  const field = (label, v) => (v ? `<div class="pend-field"><b>${label}</b><p>${esc(v)}</p></div>` : '');
  $('#pending-list').innerHTML = list.length
    ? list.map((b) => `<div class="report-row pend-row">
        <div class="pend-head">
          ${b.avatarUrl ? `<img src="${b.avatarUrl}" alt="">` : `<span class="pend-emoji">${esc(b.emoji || '')}</span>`}
          <span><b>${esc(b.name)}</b> โดย @${esc(b.creator || '?')}<br><small class="muted">${esc(b.gender)} · ${esc(String(b.age))} ปี · ${esc(b.job)}</small></span>
        </div>
        <div class="why">${b.status === 'pending' ? `พักไว้ ยังไม่ขึ้นลาน: ${esc(b.note || '-')}` : 'ขึ้นลานบัดดี้อยู่ ยังไม่ผ่านการตรวจ'} · คนคุย ${b.people.toLocaleString()} คน</div>
        <details><summary>อ่านข้อมูลบัดดี้ทั้งหมด</summary>
          ${field('คำโปรย', b.tagline)}${field('แท็ก', b.tags.join(' '))}${field('ข้อมูลที่ทุกคนเห็น', b.publicInfo)}
          ${field('นิสัยและเบื้องหลัง', b.personality)}${field('ฉากเริ่มต้น', b.scene)}${field('ข้อความแรก', b.firstMessage)}
          ${field('วิธีพูด', b.speechStyle)}${field('บรรทัดสถานะ', b.statusLine)}${field('โน้ตจากผู้ปั้น', b.creatorNote)}
          ${field('System prompt ของบัดดี้', b.systemPrompt)}
          ${b.gallery.length ? `<div class="pend-gallery">${b.gallery.map((g) => `<figure><img src="${g.url}" alt=""><figcaption>${esc(g.caption)}</figcaption></figure>`).join('')}</div>` : ''}
        </details>
        <div class="row-btns">
          <button class="btn btn-primary" type="button" data-pend="active" data-id="${b.id}">ผ่านการตรวจ</button>
          <button class="btn btn-ghost danger-text" type="button" data-pend="rejected" data-id="${b.id}">ไม่ผ่าน (เอาลงจากลาน)</button>
        </div></div>`).join('')
    : '<p class="muted" style="margin:0">ไม่มีบัดดี้รอตรวจ</p>';
}

async function decidePending(btn) {
  const status = btn.dataset.pend;
  let note = '';
  if (status === 'rejected') {
    note = prompt('เหตุผลที่ไม่อนุมัติ (ผู้ปั้นจะเห็นข้อความนี้)', '');
    if (note === null) return;
  } else if (!confirm('ให้บัดดี้ตัวนี้ผ่านการตรวจ? ผู้ปั้นจะเริ่มได้รางวัลครีเอเตอร์ และบัดดี้ขึ้นอันดับได้')) return;
  try {
    const { paid = [] } = await api(`/api/admin/buddies/${btn.dataset.id}/status`, { method: 'POST', body: { status, note } });
    const coins = paid.reduce((s, m) => s + m.coins, 0);
    toast(status === 'active' ? `ผ่านการตรวจแล้ว${coins ? ` จ่ายรางวัลครีเอเตอร์ที่ค้างอยู่ ${coins} เหรียญ` : ''}` : 'ไม่ผ่านแล้ว บัดดี้ลงจากลาน ผู้ปั้นจะเห็นเหตุผล');
    loadReports();
    refreshBuddies();
  } catch (e) {
    toast(e.message);
  }
}

/* ---------- รายงาน (ผู้พัฒนา) ---------- */
async function loadReports() {
  const panel = $('#reports-panel');
  if (!me?.isAdmin) { panel.hidden = true; return; }
  panel.hidden = false;
  try {
    const { reports, reviews = [], pending = [], stages = [] } = await api('/api/admin/reports');
    renderPendingBuddies(pending);
    renderStageRequests(stages);
    $('#review-reports-list').innerHTML = reviews.length
      ? reviews.map((r) => `<div class="report-row">
          @${esc(r.username)} ${stars(r.rating)} บน ${esc(r.buddyId)} · ${r.reportCount} รายงาน · ${r.status === 'hidden' ? 'ซ่อนอยู่' : 'แสดงอยู่'}
          <div>${esc(r.text) || '<i class="muted">(ไม่มีข้อความ)</i>'}</div>
          <div class="why">${esc(r.reasons)}</div>
          <div class="row-btns">
            <button class="btn btn-ghost" type="button" data-review-restore="${r.id}">คืนสถานะ (ล้างรายงาน)</button>
            <button class="btn btn-ghost danger-text" type="button" data-review-admin-del="${r.id}">ลบรีวิว</button>
          </div></div>`).join('')
      : '<p class="muted" style="margin:0">ยังไม่มีรีวิวที่ถูกรายงาน</p>';
    $('#reports-list').innerHTML = reports.length
      ? reports.map((r) => `<div class="report-row">
          <b>${esc(r.name)}</b> โดย @${esc(r.creator || '?')} · ${r.reportCount} รายงาน · ${r.status === 'hidden' ? 'ซ่อนอยู่' : 'แสดงอยู่'}
          <div class="why">${esc(r.reasons)}</div>
          <div class="row-btns">
            ${r.status === 'hidden'
              ? `<button class="btn btn-ghost" type="button" data-set-status="active" data-id="${r.id}">คืนสถานะ (ล้างรายงาน)</button>`
              : `<button class="btn btn-ghost danger-text" type="button" data-set-status="hidden" data-id="${r.id}">ซ่อนบัดดี้</button>`}
          </div></div>`).join('')
      : '<p class="muted" style="margin:0">ยังไม่มีรายงาน</p>';
  } catch (e) {
    $('#reports-list').textContent = e.message;
  }
}

/* ---------- โหมดเหมือนฝัน: เจอบัดดี้ในฉาก 3D / 2D ---------- */
// ตัวละคร: ตัว 3D (VRM) ที่แอดมินทำให้ > รูปปกของบัดดี้ > ภาพเงา
// ภาพ: ฉาก 3D ในเบราว์เซอร์ (โหลด three.js เฉพาะตอนเปิดโหมดนี้) หรือภาพนิ่งสำหรับเครื่องที่เปิด 3D ไม่ไหว
const DREAM_PREF_KEY = 'dreamView';          // auto | 3d | still
let dream = null;                             // { session, stage, view, look, preview, busy }

let webglOk = null;
function canRun3d() {
  if (webglOk === null) {
    try {
      const c = document.createElement('canvas');
      const gl = c.getContext('webgl2') || c.getContext('webgl');
      webglOk = !!gl;
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
    } catch {
      webglOk = false;
    }
  }
  if (!webglOk) return false;
  if (navigator.deviceMemory && navigator.deviceMemory <= 2) return false;
  if (navigator.connection?.saveData) return false;
  return true;
}
function dreamPref() {
  try { return localStorage.getItem(DREAM_PREF_KEY) || 'auto'; } catch { return 'auto'; }
}
function wantDream3d() {
  const p = dreamPref();
  if (p === 'still') return false;
  if (p === '3d') return true;
  return canRun3d();
}

// รูปที่ใช้แทนตัวละคร (2D) ตอนยังไม่มีตัว 3D: รูปปกของบัดดี้
function dreamImage(buddy) {
  return buddy?.avatarUrl ? { url: buddy.avatarUrl, cutout: false } : null;
}

const isVerified3d = (b) => !!(b && (b.verified3d ?? buddies.find((x) => x.id === b.id)?.verified3d));
const vBadge = (b, small = false) => (isVerified3d(b)
  ? `<span class="v3d${small ? ' sm' : ''}" title="ตัวละคร 3D ผ่านการตรวจของแอดมินแล้ว" aria-label="ตัวละคร 3D ผ่านการตรวจแล้ว">${ic('check')}</span>` : '');

function openDreamShell(title) {
  const root = $('#dream');
  $('#dream-title').innerHTML = title;
  $('#dream-step').textContent = '';
  $('#dream-panel').innerHTML = `<div class="dream-text"><span class="typing"><i></i><i></i><i></i></span> กำลังพาไปในฝัน…</div>`;
  $('#dream-view').innerHTML = '<div class="dream-loading"></div>';
  $('#dream-view').className = 'dream-view';
  root.hidden = false;
  document.body.classList.add('dream-open');
}

function closeDream() {
  if (!dream) { $('#dream').hidden = true; return; }
  try { dream.view?.dispose?.(); } catch { /* ข้าม */ }
  const s = dream.session;
  dream = null;
  $('#dream').hidden = true;
  $('#dream-view').innerHTML = '';
  document.body.classList.remove('dream-open');
  // กลับไปหน้าลานเกม: แสดงผลของรอบนี้
  if (s && $('#game-area') && !$('#info-modal').hidden) {
    gameSession = s;
    gameArea(renderSession(s));
  }
}

// ภาพนิ่ง: พื้นหลังไล่สีตามฉาก + รูปตัวละคร (ไม่ใช้ WebGL) · ฉาก เวลา อากาศ ตำแหน่ง ขนาด ใช้ class ของ CSS
const LOOK_KEYS = ['scene', 'time', 'weather', 'tone', 'pos', 'size'];
function mountStill(look, buddy, stage) {
  const host = $('#dream-view');
  const img = dreamImage(buddy, stage);
  host.innerHTML = `<div class="still-fx"></div><div class="still-tint"></div>${img
    ? `<img class="still-char ${img.cutout ? 'cut' : 'soft'}" src="${esc(img.url)}" alt="${esc(buddy?.name || '')}">`
    : `<div class="still-char ghost">${esc(buddy?.emoji || '')}</div>`}`;
  let cur = { scene: 'walk', ...look };
  const paint = () => {
    host.className = `dream-view still scene-${cur.scene || 'walk'} t-${cur.time || 'day'} w-${cur.weather || 'clear'} tone-${cur.tone || 'normal'}`;
    const el = host.querySelector('.still-char');
    if (el) { el.dataset.pos = cur.pos || 'center'; el.dataset.size = cur.size || 'medium'; }
  };
  paint();
  return {
    kind: 'still',
    get look() { return cur; },
    setLook(next = {}) {
      const moved = next.scene && next.scene !== cur.scene;
      for (const k of LOOK_KEYS) if (next[k]) cur[k] = next[k];
      paint();
      return { moved };
    },
    setMood(mood, action) {
      const el = host.querySelector('.still-char');
      if (!el) return;
      el.dataset.mood = mood;
      el.classList.remove('pop', 'nod', 'shake');
      void el.offsetWidth;
      el.classList.add(action === 'nod' || action === 'bow' ? 'nod' : action === 'shake' ? 'shake' : 'pop');
      setTimeout(() => el.classList.remove('nod', 'shake'), 1200);
    },
    dispose() { host.innerHTML = ''; },
  };
}

// เปิดฉาก: ลอง 3D ก่อน (ถ้าเครื่องไหว) โหลดโมเดลไม่ได้ใช้รูป 2D ในฉาก 3D เปิด 3D ไม่ได้เลยใช้ภาพนิ่ง
async function mountDreamView(look, buddy, stage) {
  const host = $('#dream-view');
  if (!wantDream3d()) return mountStill(look, buddy, stage);
  host.className = 'dream-view';
  host.innerHTML = `<div class="dream-loading"><span>กำลังสร้างฉาก…</span><i class="dream-bar"><b id="dream-bar"></b></i></div>`;
  let mod;
  try {
    mod = await import('./dream3d.js');
  } catch (e) {
    console.warn('dream3d', e);
    toast('โหลดฉาก 3D ไม่ได้ ใช้ภาพนิ่งแทน');
    return mountStill(look, buddy, stage);
  }
  const img = dreamImage(buddy, stage);
  const base = { look };
  const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
  const clearHost = () => { host.querySelectorAll('canvas').forEach((c) => c.remove()); };
  if (stage?.model) {
    try {
      const buf = await withTimeout(fetchModel(stage.model, (p) => {
        const bar = $('#dream-bar');
        if (bar) bar.style.width = `${Math.round(p * 100)}%`;
      }), 60000);
      const v = await withTimeout(mod.createDreamStage(host, { ...base, modelBuffer: buf }), 30000);
      host.querySelector('.dream-loading')?.remove();
      return v;
    } catch (e) {
      console.warn('dream vrm', e);
      clearHost();
      toast('โหลดตัวละคร 3D ไม่ทัน ใช้รูปแทนไปก่อน');
    }
  }
  try {
    const v = await withTimeout(mod.createDreamStage(host, { ...base, imageUrl: img?.url || null, cutout: !!img?.cutout }), 20000);
    host.querySelector('.dream-loading')?.remove();
    return v;
  } catch (e) {
    console.warn('dream card', e);
    clearHost();
    return mountStill(look, buddy, stage);
  }
}

// โหลดไฟล์ VRM ทีละท่อน (ครั้งละ 3 ท่อน) แล้วต่อกัน · เก็บไว้ในหน่วยความจำ เปิดซ้ำไม่ต้องโหลดใหม่
const modelCache = new Map();
async function fetchModel(model, onProgress) {
  if (modelCache.has(model.base)) return modelCache.get(model.base);
  const parts = new Array(model.parts);
  let done = 0;
  let next = 0;
  async function worker() {
    while (next < model.parts) {
      const i = next++;
      const res = await fetch(`${model.base}/${i}`, { credentials: 'same-origin' });
      if (!res.ok) throw new Error(`model part ${i}: ${res.status}`);
      parts[i] = new Uint8Array(await res.arrayBuffer());
      done += parts[i].byteLength;
      onProgress?.(Math.min(1, done / model.size));
    }
  }
  await Promise.all([worker(), worker(), worker()]);
  const out = new Uint8Array(parts.reduce((n, p) => n + p.byteLength, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.byteLength; }
  if (modelCache.size >= 2) modelCache.delete(modelCache.keys().next().value);
  modelCache.set(model.base, out.buffer);
  return out.buffer;
}

async function loadDreamStage(buddyId) {
  try {
    return (await api(`/api/buddies/${encodeURIComponent(buddyId)}/stage`)).stage;
  } catch {
    return null;
  }
}

function dreamBuddy() {
  return dream?.buddy || current?.buddy;
}

// เริ่มรอบใหม่: เปิดฉากไปพร้อมกับให้บัดดี้คิดช่วงแรก (ผู้เล่นไม่ต้องรอสองต่อ)
async function startDream(sceneId) {
  if (gameBusy || !current) return;
  gameBusy = true;
  const buddy = current.buddy;
  openDreamShell(`${ic('spark')}โหมดเหมือนฝัน กับ ${esc(buddy.name)} ${vBadge(buddy, true)}`);
  dream = { buddy, session: null, view: null, look: { scene: sceneId } };
  const my = dream;
  const startP = api('/api/arcade/start', { method: 'POST', body: { buddyId: buddy.id, game: 'dream', scene: sceneId, activity: sceneId }, timeout: 90000 });
  // สร้างฉากไปพร้อมกัน ถ้าปิดฉากก่อนสร้างเสร็จ ทิ้งฉากนั้นไป
  const mountP = loadDreamStage(buddy.id).then(async (stage) => {
    if (dream !== my) return null;
    my.stage = stage;
    const v = await mountDreamView(my.look, buddy, stage);
    if (dream !== my) { v?.dispose?.(); return null; }
    my.view = v;
    return v;
  });
  try {
    const r = await startP;
    if (r.wallet) setWallet(r.wallet);
    if (dream !== my) return;
    my.session = r.session;
    renderDreamPanel(r.session);
    await mountP;
    // ผู้เล่นอาจตอบไปแล้วระหว่างรอฉาก: ใช้รอบล่าสุด และไม่วาดแผงคำบรรยายทับ
    if (dream === my) dreamApply(my.session);
  } catch (e) {
    toast(e.message);
    if (dream === my) closeDream();
  } finally {
    gameBusy = false;
  }
}

// ช่วงที่กำลังแสดง (ล่าสุด)
const dreamBeat = (s) => s && (s.ending || s.current || s.history[s.history.length - 1]) || null;
const beatLook = (b) => (b ? Object.fromEntries(LOOK_KEYS.filter((k) => b[k]).map((k) => [k, b[k]])) : {});

// เปิดรอบที่เล่นค้างไว้ / ดูรอบที่จบแล้วอีกครั้ง
async function openDreamSession(s) {
  const buddy = current?.buddy;
  if (!buddy) return;
  openDreamShell(`${ic('spark')}โหมดเหมือนฝัน กับ ${esc(buddy.name)} ${vBadge(buddy, true)}`);
  dream = { buddy, session: s, view: null, look: { scene: s.activity, ...beatLook(dreamBeat(s)) } };
  const my = dream;
  my.stage = await loadDreamStage(buddy.id);
  if (dream !== my) return;
  my.view = await mountDreamView(my.look, buddy, my.stage);
  if (dream !== my) { my.view?.dispose?.(); return; }
  showDreamSession(s);
}

// วาดฉากตามค่าที่ AI เลือกในช่วงล่าสุด: ย้ายฉากมีภาพจางสั้นๆ แล้วเปลี่ยนท่าทาง
function dreamApply(s) {
  const beat = dreamBeat(s);
  if (!beat || !dream) return;
  dream.look = { ...dream.look, ...beatLook(beat) };
  const v = dream.view;
  if (!v) return;
  const moving = beat.scene && v.look?.scene && beat.scene !== v.look.scene;
  const go = () => {
    v.setLook?.(beatLook(beat));
    v.setMood?.(beat.mood, beat.action, (beat.say || '').length);
  };
  if (!moving) return go();
  const host = $('#dream-view');
  host.classList.add('dream-fade');
  setTimeout(() => {
    if (dream?.view !== v) return;
    go();
    host.classList.remove('dream-fade');
  }, 320);
}

function showDreamSession(s) {
  if (!dream) return;
  dream.session = s;
  dreamApply(s);
  renderDreamPanel(s);
}

function renderDreamPanel(s, busy = false) {
  const b = dreamBuddy();
  const name = esc(b?.name || '');
  const dis = busy ? 'disabled' : '';
  const beat = dreamBeat(s);
  $('#dream-step').textContent = s.done ? 'ตื่นแล้ว' : `${beat?.sceneName || ''}${s.turns ? ` · คุยไป ${s.turns} ครั้ง` : ''}`;
  const beatHtml = (x) => `<p class="dream-narr">${rich(x.narration)}</p>${x.say ? `<p class="dream-say"><b>${name}</b> ${esc(x.say)}</p>` : ''}`;
  const from = s.historyFrom || 1;
  const past = s.history.length
    ? `<details class="dream-past"><summary>${ic('history')}ย้อนอ่าน (${s.history.length})</summary>${s.history.map((h, i) =>
      `<div class="dream-past-row"><small>ช่วงที่ ${from + i}${h.sceneName ? ` · ${esc(h.sceneName)}` : ''}</small>${beatHtml(h)}<p class="dream-me">คุณ: ${esc(h.reply)}</p></div>`).join('')}</details>`
    : '';
  let html = '';
  if (s.current) {
    const cost = s.turnCost ? `ตอบครั้งนี้ใช้ ${coin(s.turnCost)}` : `ตอบฟรีอีก ${s.freeLeft ?? 0} ครั้ง`;
    html = `${past}<div class="dream-text">${beatHtml(s.current)}</div>
      <div class="dream-choices">${s.current.choices.map((c, i) => `<button class="pick" type="button" data-dream-choice="${i}" ${dis}>${esc(c)}</button>`).join('')}</div>
      <form class="dream-reply" id="dream-reply">
        <input class="input" id="dream-text" maxlength="${s.replyMax || 200}" placeholder="หรือพิมพ์ตอบ${name}เอง หรือชวนไปที่อื่น…" autocomplete="off" ${dis}>
        <button class="btn btn-primary" type="submit" ${dis} aria-label="ส่ง">${ic('send')}</button>
      </form>
      <div class="dream-meta"><span>${cost}</span><button class="btn btn-ghost btn-sm" type="button" data-dream-end ${dis}>${ic('moon')}ตื่นจากฝัน</button></div>`;
  } else if (s.ending) {
    html = `${past}<div class="dream-text">${beatHtml(s.ending)}</div>
      <div class="dream-end"><b>${ic('heart')}ตื่นจากฝันแล้ว</b>
        <div class="row-btns"><button class="btn btn-ghost" type="button" data-dream-close>กลับไปลานเกม</button></div></div>`;
  }
  if (busy) html += `<div class="dream-wait"><span class="typing"><i></i><i></i><i></i></span> ${name}กำลังคิด…</div>`;
  $('#dream-panel').innerHTML = html;
  $('#dream-panel').scrollTop = $('#dream-panel').scrollHeight;
}

async function dreamPlay(payload) {
  if (!dream?.session || dream.busy || dream.preview) return;
  const s = dream.session;
  if (payload.end && !confirm(`ตื่นจากฝันตอนนี้เลยไหม? ${dreamBuddy()?.name || 'บัดดี้'}จะบอกลาก่อนจบ (ไม่เสียเหรียญ)`)) return;
  dream.busy = true;
  renderDreamPanel(s, true);
  try {
    const r = await api(`/api/arcade/play/${s.id}`, { method: 'POST', body: payload, timeout: 90000 });
    if (r.wallet) setWallet(r.wallet);
    if (r.bond) onBond(r.bond);
    if (dream?.session?.id === s.id) showDreamSession(r.session);
  } catch (e) {
    toast(e.message);
    if (dream?.session?.id === s.id) renderDreamPanel(s);
  } finally {
    if (dream) dream.busy = false;
  }
}

function toggleDreamView() {
  if (!dream || dream.busy) return;
  const was3d = dream.view && dream.view.kind !== 'still';
  try { localStorage.setItem(DREAM_PREF_KEY, was3d ? 'still' : '3d'); } catch { /* ข้าม */ }
  if (!was3d && !canRun3d()) toast('เครื่องนี้อาจเปิด 3D ได้ไม่ลื่น ถ้ากระตุกกดกลับเป็นภาพนิ่งได้');
  const my = dream;
  try { my.view?.dispose?.(); } catch { /* ข้าม */ }
  my.view = null;
  mountDreamView(my.look, my.buddy, my.stage).then((v) => {
    if (dream !== my) { v?.dispose?.(); return; }
    my.view = v;
    if (my.preview) return v.setMood('happy', 'wave', 20);
    if (my.session) showDreamSession(my.session);
  });
}

// ดูตัวอย่างตัวละครในฉาก (เจ้าของบัดดี้ / แอดมินใช้ตรวจโมเดลที่รอตรวจ) ไม่เสียเหรียญ ไม่เรียก AI
async function previewDream({ name, model = null, avatarUrl = null, activity = 'walk' }) {
  openDreamShell(`${ic('eye')}ตัวอย่าง: ${esc(name)}`);
  const buddy = { name, avatarUrl, emoji: '' };
  const stage = { model };
  dream = { buddy, stage, preview: true, look: { scene: activity }, session: null };
  const my = dream;
  const moods = [['normal', 'ปกติ', 'idle'], ['happy', 'ยิ้ม', 'wave'], ['shy', 'เขิน', 'idle'], ['sulky', 'งอน', 'lookaway'], ['sad', 'เศร้า', 'idle'], ['surprised', 'ตกใจ', 'nod']];
  const scenes = arcadeDream.scenes.length ? arcadeDream.scenes : [{ id: 'walk', name: 'สวนสาธารณะ' }];
  $('#dream-panel').innerHTML = `<p class="hint">ลองกดดูสีหน้าและท่าทาง · ตัวอย่างนี้ไม่เสียเหรียญ</p>
    <div class="dream-choices tight">${moods.map(([m, label, act]) => `<button class="pick" type="button" data-dream-mood="${m}" data-act="${act}">${label}</button>`).join('')}</div>
    <div class="field-label" style="margin-top:10px">ลองฉากอื่น</div>
    <div class="dream-choices tight">${scenes.map((a) => `<button class="pick" type="button" data-dream-scene="${esc(a.id)}">${esc(a.name)}</button>`).join('')}</div>`;
  my.view = await mountDreamView(my.look, buddy, stage);
  if (dream !== my) { my.view?.dispose?.(); return; }
  my.view.setMood('happy', 'wave', 20);
}

function previewScene(sceneId) {
  if (!dream?.preview) return;
  dream.look = { scene: sceneId };
  dream.view?.setLook?.({ scene: sceneId });
  dream.view?.setMood?.('happy', 'idle', 10);
}

/* ---------- ส่งรูปตัวละครให้แอดมินทำตัว 3D (เจ้าของบัดดี้) ---------- */
let stageEdit = null;   // { buddy, stage, images: [{id, url}], note }
const REQ_STATUS = {
  waiting: ['clock', 'รอแอดมินรับทำ', 'pending'],
  making: ['pen', 'แอดมินกำลังทำตัว 3D', 'pending'],
  done: ['check', 'ทำตัว 3D เสร็จแล้ว', 'approved'],
  rejected: ['x-circle', 'แอดมินไม่รับทำ', 'rejected'],
};
const reqBadge = (st) => (REQ_STATUS[st] ? `<span class="badge st-${REQ_STATUS[st][2]}">${ic(REQ_STATUS[st][0])}${REQ_STATUS[st][1]}</span>` : '');
const mb = (n) => `${(n / 1024 / 1024).toFixed(1)} MB`;

async function openStageEditor(id) {
  const b = buddies.find((x) => x.id === id);
  if (!b) return;
  try {
    const { stage } = await api(`/api/lab/buddies/${id}/stage`);
    stageEdit = { buddy: b, stage, images: stage.request.images.slice(), note: stage.request.note };
  } catch (e) {
    return toast(e.message);
  }
  closeModal();
  renderStageEditor();
}

function renderStageEditor() {
  const { buddy: b, stage: st, images } = stageEdit;
  const r = st.request;
  const sent = ['waiting', 'making'].includes(r.status);
  openInfoSheet(`${ic('spark')}ตัว 3D ของ ${esc(b.name)}`, `
    <p class="hint">อยากให้ ${esc(b.name)} เดินในฉาก 3D ของโหมดเหมือนฝัน ส่งรูปตัวละครให้แอดมินก่อน แอดมินจะปั้นตัว 3D ให้ทีละตัว
      ทำเสร็จแล้วบัดดี้จะได้ติ๊กถูกสีฟ้า ระหว่างรอ โหมดเหมือนฝันใช้รูปปกของบัดดี้แทน</p>
    ${r.status ? `<p>${reqBadge(r.status)}</p>` : ''}
    ${r.status === 'rejected' && r.reply ? `<p class="hint" style="color:var(--bad)">${esc(r.reply)}</p>` : ''}
    ${st.model ? `<div class="stage-file"><span>${vBadge({ verified3d: true }, true)} ${esc(b.name)} มีตัว 3D แล้ว</span>
        <button class="btn btn-ghost" type="button" data-stage-preview>${ic('eye')}ดูตัวอย่าง</button></div>
      <p class="hint">อยากให้แก้หน้าตา ส่งรูปใหม่ได้ แอดมินจะทำให้ใหม่</p>` : ''}
    <div class="field-label">${ic('image')}รูปตัวละคร (${images.length}/${st.maxImages})</div>
    <p class="hint">รูปที่บอกว่าอยากให้ ${esc(b.name)} หน้าตาแบบไหน เช่น หน้าตรง เต็มตัว ด้านข้าง ชุดที่ใส่ ยิ่งชัดยิ่งทำได้ใกล้เคียง</p>
    <div class="pose-grid">${images.map((img, i) => `
      <div class="pose-slot"><a class="pose-pick" href="${esc(img.url)}" target="_blank" rel="noopener"><img src="${esc(img.url)}" alt="รูปที่ ${i + 1}"></a>
        <button class="link danger-text" type="button" data-req-remove="${i}">เอาออก</button></div>`).join('')}
      ${images.length < st.maxImages ? `<div class="pose-slot"><label class="pose-pick"><span>${ic('plus')}</span>
        <input type="file" accept="image/*" multiple id="req-file" hidden></label><small>เพิ่มรูป</small></div>` : ''}
    </div>
    <div class="field-label" style="margin-top:12px">${ic('pen')}บอกแอดมินเพิ่ม (ไม่บังคับ)</div>
    <textarea class="input" id="req-note" rows="3" maxlength="${st.noteMax}" placeholder="เช่น ผมสีดำยาวประบ่า ตาสีเทา ใส่เสื้อเชิ้ตขาว สูงกว่าผู้เล่นนิดหน่อย">${esc(stageEdit.note || '')}</textarea>
    <label class="check-row"><input type="checkbox" id="req-own"> รูปเหล่านี้เป็นตัวละครที่ฉันสร้างหรือมีสิทธิ์ใช้ ไม่ใช่รูปคนจริง และตัวละครเป็นผู้ใหญ่</label>
    <div class="row-btns">
      <button class="btn btn-primary" type="button" data-req-send>${ic('send')}${sent ? 'อัปเดตรูปที่ส่งไว้' : 'ส่งรูปให้แอดมิน'}</button>
      ${sent ? '<button class="btn btn-ghost danger-text" type="button" data-req-cancel>ยกเลิกคำขอ</button>' : ''}
    </div>`);
  $('#req-file')?.addEventListener('change', (e) => { const files = [...e.target.files]; e.target.value = ''; addRequestImages(files); });
  $('#req-note').addEventListener('input', (e) => { stageEdit.note = e.target.value; });
}

async function addRequestImages(files) {
  for (const file of files) {
    if (stageEdit.images.length >= stageEdit.stage.maxImages) { toast(`ส่งรูปได้ไม่เกิน ${stageEdit.stage.maxImages} รูป`); break; }
    try {
      const up = await uploadImage(file, 1024);
      if (up) stageEdit.images.push({ id: up.image, url: up.url });
    } catch (e) {
      toast(e.message);
    }
  }
  renderStageEditor();
}

async function sendStageRequest() {
  if (!stageEdit.images.length) return toast('เพิ่มรูปตัวละครอย่างน้อย 1 รูป');
  if (!$('#req-own').checked) return toast('ติ๊กยืนยันก่อนว่ามีสิทธิ์ใช้รูปเหล่านี้');
  try {
    const { stage } = await api(`/api/lab/buddies/${stageEdit.buddy.id}/stage/request`, {
      method: 'PUT', body: { images: stageEdit.images.map((x) => x.id), note: $('#req-note').value },
    });
    stageEdit.stage = stage;
    toast('ส่งรูปให้แอดมินแล้ว ทำเสร็จเมื่อไร บัดดี้จะได้ติ๊กฟ้า');
    renderStageEditor();
  } catch (e) {
    toast(e.message);
  }
}

async function cancelStageRequest() {
  if (!confirm('ยกเลิกคำขอทำตัว 3D?')) return;
  try {
    stageEdit.stage = (await api(`/api/lab/buddies/${stageEdit.buddy.id}/stage/request`, { method: 'DELETE' })).stage;
    renderStageEditor();
  } catch (e) {
    toast(e.message);
  }
}

/* ---------- แอดมิน: คำขอทำตัว 3D และอัปโหลดไฟล์ VRM ---------- */
let stageRequests = [];
let adminStage = null;   // { id, name, avatarUrl, stage }

function renderStageRequests(list) {
  stageRequests = list;
  $('#stage-count').textContent = list.length ? `(${list.length})` : '';
  $('#stage-list').innerHTML = list.length
    ? list.map((r) => `<div class="report-row pend-row">
        <div class="pend-head">${r.avatarUrl ? `<img src="${esc(r.avatarUrl)}" alt="">` : ''}
          <span><b>${esc(r.name)}</b> โดย @${esc(r.owner || '?')}<br><small class="muted">${reqBadge(r.status)} ${r.hasModel ? '· มีตัว 3D อยู่แล้ว (ขอทำใหม่)' : ''} · ส่งเมื่อ ${timeAgo(r.requestedAt)}</small></span></div>
        <div class="pend-gallery">${r.images.map((img) => `<a href="${esc(img.url)}" target="_blank" rel="noopener"><img src="${esc(img.url)}" alt=""></a>`).join('')}</div>
        ${r.note ? `<div class="pend-field"><b>เจ้าของบอกไว้</b><p>${esc(r.note)}</p></div>` : ''}
        <div class="row-btns">
          ${r.status === 'waiting' ? `<button class="btn btn-ghost" type="button" data-req-making="${esc(r.buddyId)}">${ic('pen')}รับทำ</button>` : ''}
          <button class="btn btn-primary" type="button" data-admin-stage="${esc(r.buddyId)}">${ic('image')}อัปโหลดตัว 3D</button>
          <button class="btn btn-ghost danger-text" type="button" data-req-reject="${esc(r.buddyId)}">ไม่รับทำ</button>
        </div></div>`).join('')
    : '<p class="muted" style="margin:0">ไม่มีคำขอรอทำ</p>';
}

async function setStageRequest(id, action) {
  let note = '';
  if (action === 'reject') {
    note = prompt('เหตุผลที่ไม่รับทำ (เจ้าของบัดดี้จะเห็นข้อความนี้)', 'รูปไม่ชัด ขอรูปหน้าตรงและเต็มตัว');
    if (note === null) return;
  }
  try {
    await api(`/api/admin/stage/${id}/request`, { method: 'POST', body: { action, note } });
    toast(action === 'making' ? 'รับทำแล้ว เจ้าของจะเห็นว่าแอดมินกำลังทำ' : 'แจ้งเจ้าของแล้ว');
    loadReports();
  } catch (e) {
    toast(e.message);
  }
}

async function openAdminStage(id, name, avatarUrl) {
  try {
    const { stage } = await api(`/api/admin/stage/${encodeURIComponent(id)}`);
    adminStage = { id, name, avatarUrl, stage };
  } catch (e) {
    return toast(e.message);
  }
  closeModal();
  renderAdminStage();
}

function renderAdminStage() {
  const { name, stage: st } = adminStage;
  const m = st.model;
  const meta = m?.meta || {};
  openInfoSheet(`${ic('spark')}ตัว 3D ของ ${esc(name)} (แอดมิน)`, `
    ${st.request.images.length ? `<div class="field-label">${ic('image')}รูปที่เจ้าของส่งมา ${reqBadge(st.request.status)}</div>
      <div class="pend-gallery">${st.request.images.map((img) => `<a href="${esc(img.url)}" target="_blank" rel="noopener"><img src="${esc(img.url)}" alt=""></a>`).join('')}</div>
      ${st.request.note ? `<p class="hint">${esc(st.request.note)}</p>` : ''}` : ''}
    <div class="field-label" style="margin-top:12px">${ic('user')}ตัว 3D ที่ใช้อยู่</div>
    ${m ? `<div class="stage-file"><span>${ic('doc')}${esc(m.name || 'โมเดล.vrm')} · ${mb(m.size)}${meta.version ? ` · VRM ${esc(meta.version)}` : ''}${meta.title ? ` · ${esc(meta.title)}` : ''}</span>
        <div class="row-btns">
          <button class="btn btn-ghost" type="button" data-admin-preview>${ic('eye')}ดูตัวอย่าง</button>
          <button class="btn btn-ghost danger-text" type="button" data-admin-del-model>${ic('trash')}ลบ</button>
        </div></div>` : '<p class="hint">ยังไม่มี</p>'}
    <p class="hint">ปั้นด้วย VRoid Studio ตามรูปที่เจ้าของส่งมา แล้ว Export เป็น VRM (ตั้งเท็กซ์เจอร์ 1024 ไฟล์ไม่เกิน ${mb(st.maxModelBytes)})
      อัปโหลดแล้วใช้ได้ทันที บัดดี้ได้ติ๊กฟ้า และคำขอของเจ้าของเปลี่ยนเป็นทำเสร็จแล้ว</p>
    <label class="btn btn-primary block" id="admin-model-label">${ic('image')}${m ? 'อัปโหลดไฟล์ VRM ใหม่แทนตัวเดิม' : 'อัปโหลดไฟล์ VRM'}<input type="file" id="admin-model-file" accept=".vrm" hidden></label>`);
  $('#admin-model-file').addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) uploadAdminModel(f); });
}

// ส่งไฟล์ VRM เป็นท่อน: ท่อนแรกต้องมีหัวไฟล์และข้อมูล JSON ของ VRM ครบ (เซิร์ฟเวอร์ใช้ตรวจว่าเป็น VRM)
async function uploadAdminModel(file) {
  const st = adminStage.stage;
  if (!/\.vrm$/i.test(file.name)) return toast('เลือกได้เฉพาะไฟล์ .vrm');
  if (file.size > st.maxModelBytes) return toast(`ไฟล์ใหญ่เกิน ${mb(st.maxModelBytes)} ลองลดขนาดเท็กซ์เจอร์ตอนส่งออกจาก VRoid Studio`);
  const head = new DataView(await file.slice(0, 20).arrayBuffer());
  if (head.byteLength < 20 || head.getUint32(0, true) !== 0x46546c67) return toast('ไฟล์นี้ไม่ใช่ VRM');
  const first = Math.max(st.partBytes, 20 + head.getUint32(12, true));
  if (first > st.maxPartBytes) return toast('ไฟล์นี้มีข้อมูลโครงสร้างใหญ่เกินไป ลองส่งออกจาก VRoid Studio ใหม่');
  const cuts = [[0, Math.min(first, file.size)]];
  for (let at = cuts[0][1]; at < file.size; at += st.partBytes) cuts.push([at, Math.min(at + st.partBytes, file.size)]);
  const label = $('#admin-model-label');
  label.classList.add('busy');
  const base = `/api/admin/stage/${encodeURIComponent(adminStage.id)}/model`;
  try {
    const { uploadId } = await api(base, { method: 'POST', body: { size: file.size, parts: cuts.length, name: file.name } });
    for (const [i, [a, b]] of cuts.entries()) {
      toast(`กำลังอัปโหลดตัว 3D… ${Math.round((i / cuts.length) * 100)}%`);
      let res;
      for (let attempt = 0; attempt < 3; attempt++) {
        res = await fetch(`${base}/${uploadId}/${i}`, { method: 'PUT', headers: { 'Content-Type': 'application/octet-stream' }, body: file.slice(a, b), credentials: 'same-origin' }).catch(() => null);
        if (res && (res.ok || res.status < 500)) break;
        await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
      }
      if (!res?.ok) throw new Error((await res?.json().catch(() => ({})))?.error || 'อัปโหลดไม่สำเร็จ ลองใหม่อีกครั้ง');
    }
    adminStage.stage = (await api(`${base}/${uploadId}/done`, { method: 'POST', body: {} })).stage;
    modelCache.clear();
    toast(`${adminStage.name} มีตัว 3D แล้ว ได้ติ๊กฟ้า`);
    renderAdminStage();
    refreshBuddies();
  } catch (e) {
    toast(e.message);
    label.classList.remove('busy');
  }
}

async function deleteAdminModel() {
  if (!confirm(`ลบตัว 3D ของ ${adminStage.name}? (ติ๊กฟ้าจะหายด้วย)`)) return;
  try {
    adminStage.stage = (await api(`/api/admin/stage/${encodeURIComponent(adminStage.id)}/model`, { method: 'DELETE' })).stage;
    renderAdminStage();
    refreshBuddies();
  } catch (e) {
    toast(e.message);
  }
}

function bindDream() {
  $('#dream-close').addEventListener('click', closeDream);
  $('#dream-quality').addEventListener('click', toggleDreamView);
  $('#dream-panel').addEventListener('click', (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    if (t.dataset.dreamChoice !== undefined) dreamPlay({ choice: Number(t.dataset.dreamChoice) });
    else if (t.dataset.dreamEnd !== undefined) dreamPlay({ end: true });
    else if (t.dataset.dreamClose !== undefined) closeDream();
    else if (t.dataset.dreamMood) dream?.view?.setMood(t.dataset.dreamMood, t.dataset.act, 16);
    else if (t.dataset.dreamScene) previewScene(t.dataset.dreamScene);
  });
  $('#dream-panel').addEventListener('submit', (e) => {
    e.preventDefault();
    const v = $('#dream-text')?.value.trim();
    if (!v) return toast('พิมพ์ก่อนนะ');
    dreamPlay({ text: v });
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#dream').hidden) closeDream(); });
  $('#bm-stage').addEventListener('click', (e) => openStageEditor(e.currentTarget.dataset.id));
  $('#bm-stage-admin').addEventListener('click', (e) => {
    const b = buddies.find((x) => x.id === e.currentTarget.dataset.id);
    if (b) openAdminStage(b.id, b.name, b.avatarUrl);
  });
  $('#info-body').addEventListener('click', (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    if (stageEdit) {
      if (t.dataset.stagePreview !== undefined) previewDream({ name: stageEdit.buddy.name, model: stageEdit.stage.model, avatarUrl: stageEdit.buddy.avatarUrl });
      else if (t.dataset.reqRemove !== undefined) { stageEdit.images.splice(Number(t.dataset.reqRemove), 1); renderStageEditor(); }
      else if (t.dataset.reqSend !== undefined) sendStageRequest();
      else if (t.dataset.reqCancel !== undefined) cancelStageRequest();
    }
    if (adminStage) {
      if (t.dataset.adminPreview !== undefined) previewDream({ name: adminStage.name, model: adminStage.stage.model, avatarUrl: adminStage.avatarUrl });
      else if (t.dataset.adminDelModel !== undefined) deleteAdminModel();
    }
  });
  $('#stage-list').addEventListener('click', (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    if (t.dataset.reqMaking) setStageRequest(t.dataset.reqMaking, 'making');
    else if (t.dataset.reqReject) setStageRequest(t.dataset.reqReject, 'reject');
    else if (t.dataset.adminStage) {
      const r = stageRequests.find((x) => x.buddyId === t.dataset.adminStage);
      if (r) openAdminStage(r.buddyId, r.name, r.avatarUrl);
    }
  });
}

/* ---------- เฟส 5: เหรียญ เช็กอิน ของขวัญ Arcade ---------- */
let shop = null;
async function getShop() {
  shop = shop || await api('/api/shop');
  return shop;
}

function setWallet(w) {
  if (!me || !w) return;
  me.wallet = w;
  renderWallet();
}

function renderWallet() {
  const el = $('#coin-chip');
  if (!me?.wallet) { el.hidden = true; return; }
  el.hidden = false;
  el.innerHTML = `${ic('coin')}${me.wallet.coins.toLocaleString()}`;
  el.classList.toggle('ready', !me.wallet.checkedIn);
  renderProfileCoins();
}

async function openCheckin() {
  if (!me) return openAuth('login', openCheckin);
  let s, ad = null;
  try {
    [s, ad] = await Promise.all([getShop(), adsCfg ? api('/api/ads/status').catch(() => null) : null]);
  } catch (e) { return toast(e.message); }
  const w = me.wallet;
  // วันในรอบ 7 วันที่ได้เช็กอินไปแล้ว
  const doneInCycle = w.streak === 0 ? 0 : ((w.streak - 1) % 7) + 1;
  const todayIdx = w.checkedIn ? doneInCycle - 1 : doneInCycle % 7;
  const days = s.checkinRewards.map((r, i) => {
    const done = w.checkedIn ? i < doneInCycle : i < doneInCycle && doneInCycle < 7;
    return `<div class="${done ? 'done' : ''} ${i === todayIdx ? 'today' : ''}">วัน ${i + 1}<b>${ic(i === 6 ? 'gift' : 'coin')}${r}</b></div>`;
  }).join('');
  openInfoSheet(
    `เหรียญบัดดี้ <span class="num">${w.coins.toLocaleString()}</span>`,
    `<p class="hint">เช็กอินทุกวันรับเหรียญ ยิ่งต่อเนื่องยิ่งได้เยอะ (วันที่ 7 ได้โบนัส) ขาดวันเดียวสตรีคเริ่มใหม่
     · ใช้เหรียญซื้อของขวัญให้บัดดี้ (ปุ่มของขวัญในห้องแชท) · ได้เหรียญเพิ่มจากลานเกม</p>
     <div class="streak">${days}</div>
     <p class="muted" style="text-align:center;margin:0 0 10px">สตรีคตอนนี้ <b class="num">${w.streak}</b> วัน</p>
     <button class="btn btn-primary block" id="do-checkin" type="button" ${w.checkedIn ? 'disabled' : ''}>
       ${w.checkedIn ? 'วันนี้เช็กอินแล้ว พรุ่งนี้มาใหม่นะ' : 'เช็กอินวันนี้'}</button>
     ${adsCfg && ad ? adOfferHtml(ad, 'checkin') : ''}
     ${topupCfg ? `<button class="btn topup-cta block" type="button" data-topup style="margin-top:10px">${ic('coin')}เติมเหรียญผ่านพร้อมเพย์${me.perks?.active ? ` <span class="amz-tag">${ic('spark')}Amazing ${me.perks.daysLeft} วัน</span>` : ''}</button>` : ''}
     <button class="btn btn-ghost block" type="button" data-open-invite style="margin-top:10px">${ic('ticket')}เชิญเพื่อน / ใส่โค้ดบัตรของขวัญ</button>
     <button class="btn btn-ghost block" type="button" data-coin-history style="margin-top:10px">${ic('history')}ประวัติเหรียญ (ได้รับ / ใช้ไป)</button>`,
  );
}

/* ---------- บริจาคผ่านพร้อมเพย์ ---------- */

let donateAmount = 0;
function setupDonate() {
  const panel = $('#donate-panel');
  $('#support-cta').hidden = !donateCfg;
  if (!donateCfg) { panel.hidden = true; return; }
  panel.hidden = false;
  $('#support-cta').addEventListener('click', openSupport);
  donateAmount = donateCfg.amounts[1] || donateCfg.amounts[0] || 0;
  const opts = [...donateCfg.amounts, 0];
  $('#donate-amounts').innerHTML = opts.map((a) =>
    `<button type="button" role="radio" data-donate="${a}">${a ? `${a} บาท` : 'ใส่เองในแอป'}</button>`).join('');
  $('#donate-amounts').addEventListener('click', (e) => {
    const b = e.target.closest('[data-donate]');
    if (!b) return;
    donateAmount = Number(b.dataset.donate);
    renderDonate();
  });
  $('#donate-save').addEventListener('click', saveDonateQr);
  renderDonate();
}

// จากหน้าหลัก: ไปหน้าตั้งค่าแล้วเลื่อนไปที่กล่องสนับสนุน
function openSupport() {
  show('settings');
  const panel = $('#donate-panel');
  requestAnimationFrame(() => {
    panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
    panel.classList.remove('flash');
    void panel.offsetWidth;
    panel.classList.add('flash');
  });
}

function renderDonate() {
  document.querySelectorAll('#donate-amounts [data-donate]').forEach((b) => {
    const on = Number(b.dataset.donate) === donateAmount;
    b.classList.toggle('active', on);
    b.setAttribute('aria-checked', on ? 'true' : 'false');
  });
  $('#donate-qr').src = `/api/donate/qr${donateAmount ? `?amount=${donateAmount}` : ''}`;
  $('#donate-caption').textContent = donateAmount ? `พร้อมเพย์ · ${donateAmount} บาท` : 'พร้อมเพย์ · ใส่จำนวนเงินเองในแอปธนาคาร';
}

// แปลง SVG เป็น PNG เพราะแอปธนาคารอ่าน QR จากรูปในเครื่องได้แค่ PNG/JPG
async function saveDonateQr() {
  try {
    const svg = await (await fetch($('#donate-qr').src)).text();
    const img = new Image();
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    await img.decode();
    const c = document.createElement('canvas');
    c.width = 720; c.height = 720;
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = false;
    g.drawImage(img, 0, 0, 720, 720);
    const a = document.createElement('a');
    a.href = c.toDataURL('image/png');
    a.download = `buddyai-promptpay${donateAmount ? '-' + donateAmount : ''}.png`;
    document.body.appendChild(a);
    a.click();
    a.parentNode.removeChild(a);
    toast('บันทึกรูป QR แล้ว เปิดแอปธนาคารแล้วเลือกสแกนจากรูปได้เลย');
  } catch {
    toast('บันทึกรูปไม่ได้ ลองกดค้างที่รูป QR แล้วเลือกบันทึกรูปแทนนะ');
  }
}

/* ---------- แอปมือถือรุ่น 1.0 (แบบครอบเว็บ) ---------- */
// แอปรุ่น 2 ขึ้นไปใน mobile/ เป็นเนทีฟ ไม่เปิดเว็บนี้แล้ว ส่วนนี้เหลือไว้ให้เครื่องที่ยังลงรุ่น 1.0 อยู่เท่านั้น
// รุ่น 1.0 เปิดเว็บนี้ใน WebView และเพิ่มคำว่า BuddyAIApp ใน user agent · ปลั๊กอินของแอปอยู่ที่ Capacitor.Plugins
const appPlugins = /\bBuddyAIApp\//.test(navigator.userAgent) ? window.Capacitor?.Plugins : null;
const inApp = !!appPlugins?.AdMob;
const APP_LOGIN_KEY = 'bai_app_login';

const toB64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

// Google ไม่ให้ล็อกอินใน WebView: เปิดเบราว์เซอร์ของเครื่อง แล้วรับรหัสใช้ครั้งเดียวกลับมาทางลิงก์ app.buddyai.chat://login
async function appGoogleLogin() {
  const verifier = toB64url(crypto.getRandomValues(new Uint8Array(32)));
  const challenge = toB64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  localStorage.setItem(APP_LOGIN_KEY, verifier);
  await appPlugins.Browser.open({ url: `${location.origin}/api/auth/google?app=${challenge}` });
}

async function onAppLink(link) {
  const verifier = localStorage.getItem(APP_LOGIN_KEY);
  if (!verifier || !/^app\.buddyai\.chat:\/\/login\?/.test(link || '')) return; // ไม่ได้เริ่มล็อกอินจากแอปนี้ หรือใช้ลิงก์นี้ไปแล้ว
  localStorage.removeItem(APP_LOGIN_KEY);
  appPlugins.Browser.close().catch(() => {});
  const q = new URLSearchParams(link.slice(link.indexOf('?')));
  if (q.get('error') || !q.get('code')) return openAuthWithError(q.get('error') || 'เข้าสู่ระบบไม่สำเร็จ ลองใหม่อีกครั้ง');
  try {
    await api('/api/auth/app-login', { method: 'POST', body: { code: q.get('code'), verifier } });
    location.replace('/?login=google');
  } catch (e) { openAuthWithError(e.message); }
}

// ปุ่มย้อนกลับของ Android: ปิดหน้าต่างบนสุดก่อน แล้วถอยทีละหน้า อยู่หน้าแรกแล้วจึงออกจากแอป
function onAppBack() {
  if (adBusy) return;
  if (document.body.classList.contains('dream-open')) return closeDream();
  const open = [...document.querySelectorAll('.modal:not([hidden])')].pop();
  if (open) {
    const x = open.querySelector('[data-close], [data-close-info], [data-close-auth], [data-close-pfedit], [data-close-bug], [data-close-idcard]');
    return x ? x.click() : appPlugins.App.exitApp();
  }
  if (currentView === 'chat') return show('chats');
  if (currentView !== 'home') return show('home');
  appPlugins.App.exitApp();
}

function bindApp() {
  if (!inApp) return;
  appPlugins.App.addListener('backButton', onAppBack);
  appPlugins.App.addListener('appUrlOpen', (e) => onAppLink(e?.url));
  // แอปถูกปิดไประหว่างล็อกอินในเบราว์เซอร์: ลิงก์เป็นตัวเปิดแอปขึ้นมาใหม่
  appPlugins.App.getLaunchUrl().then((r) => onAppLink(r?.url)).catch(() => {});
}

/* AdMob: โหลดโฆษณาหลังกดปุ่ม เพราะต้องแนบ token ของการดูครั้งนี้ไปให้ Google ส่งกลับมายืนยันกับเซิร์ฟเวอร์ */
let admobReady = null;
function setupAdmob() {
  admobReady ||= (async () => {
    const { AdMob } = appPlugins;
    // ผู้เล่นมีทั้งวัยรุ่นและผู้ใหญ่ จึงรับเฉพาะโฆษณาที่เหมาะกับวัยรุ่น
    await AdMob.initialize({ maxAdContentRating: 'Teen' });
    try {
      const c = await AdMob.requestConsentInfo(); // บางประเทศต้องถามความยินยอมก่อน
      if (c.status === 'REQUIRED' && c.isConsentFormAvailable) await AdMob.showConsentForm();
    } catch (e) { console.warn('consent', e); }
  })().catch((e) => { admobReady = null; throw e; });
  return admobReady;
}

async function watchAdmob() {
  const { AdMob } = appPlugins;
  const cur = { mode: 'admob', granted: false, startedAt: 0, token: null, subs: [] };
  adBusy = true;
  adCurrent = cur;
  refreshAdOffer();
  const on = async (name, fn) => { cur.subs.push(await AdMob.addListener(name, (e) => { if (adCurrent === cur) fn(e); })); };
  try {
    await setupAdmob();
    await on('onRewardedVideoAdReward', () => { cur.granted = true; });
    await on('onRewardedVideoAdDismissed', () => finishAd());
    await on('onRewardedVideoAdFailedToShow', () => finishAd('เปิดโฆษณาไม่สำเร็จ ลองใหม่อีกครั้งนะ'));
    const { token } = await api('/api/ads/start', { method: 'POST', body: { via: 'admob' } });
    cur.token = token;
    cur.startedAt = Date.now();
    await AdMob.prepareRewardVideoAd({ adId: adsCfg.unit, isTesting: !!adsCfg.test, ssv: { userId: me.id, customData: token } });
    // showRewardVideoAd ตอบกลับเฉพาะตอนได้รางวัล ถ้าปิดก่อนจบจะรู้จากเหตุการณ์ Dismissed จึงไม่รอที่นี่
    AdMob.showRewardVideoAd({ adId: adsCfg.unit }).catch((e) => { console.warn('ad show', e); if (adCurrent === cur) finishAd('เปิดโฆษณาไม่สำเร็จ ลองใหม่อีกครั้งนะ'); });
  } catch (e) {
    console.warn('admob', e);
    if (adCurrent === cur) finishAd(e.status ? e.message : 'ตอนนี้ยังไม่มีโฆษณา ลองใหม่ทีหลังนะ');
  }
}

// รอ Google ยืนยันกับเซิร์ฟเวอร์ ปกติไม่กี่วินาที ถ้านานกว่านี้เหรียญจะเข้าเองทีหลัง
async function claimAdReward(token) {
  for (let i = 0; ; i++) {
    try { return await api('/api/ads/claim', { method: 'POST', body: { token } }); } catch (e) {
      if (e.code !== 'ad_pending' || i >= 7) throw e;
      await new Promise((r) => setTimeout(r, 2500));
    }
  }
}

/* ---------- ดูโฆษณาแลกเหรียญ (Rewarded) ---------- */
// ดูได้วันละ adsCfg.perDay ครั้ง ได้ครั้งละ adsCfg.reward เหรียญ (5 ครั้ง × 5 เหรียญ = 25 เหรียญ)
// โหมด adsense ใช้ Ad Placement API ของ AdSense (adBreak แบบ reward) ผ่านสคริปต์ AdSense ที่อยู่ใน <head> แล้ว
// โหมด gpt ใช้ Google Ad Manager (ต้องมี ad unit แบบ Rewarded)

let adStat = null;   // { used, left } ล่าสุดของผู้ใช้คนนี้
let adHost = null;   // ชีตที่แสดงปุ่มอยู่: 'checkin' หรือ 'topup' ใช้วาดใหม่หลังดูจบ
let adBusy = false;

function adOfferHtml(ad, host) {
  adStat = ad;
  adHost = host;
  const { perDay, reward } = adsCfg;
  const left = ad.left;
  const sense = adsCfg.mode === 'adsense';
  // เตรียมโฆษณาไว้ก่อน (ถ้ารอบก่อนหาไม่เจอ รอให้ผู้ใช้กดหาใหม่เอง ไม่วนหาเรื่อย ๆ)
  if (sense && left > 0 && !adBusy && !adPrep.failed) prepareAdsenseReward();
  const waiting = sense && left > 0 && !adBusy && !adPrep.ready;
  let label = 'ดูเลย';
  if (left <= 0) label = 'ครบแล้ว';
  else if (adBusy) label = 'กำลังเล่น…';
  else if (waiting) label = adPrep.failed ? 'หาโฆษณาใหม่' : 'กำลังหาโฆษณา…';
  const enabled = left > 0 && !adBusy && (!waiting || adPrep.failed);
  const dots = Array.from({ length: perDay }, (_, i) => `<i class="${i < ad.used ? 'on' : ''}"></i>`).join('');
  return `<div class="ad-offer">
    <div><b>${ic('play')}ดูโฆษณา ${perDay} ครั้ง รับ ${(perDay * reward).toLocaleString()} เหรียญ</b>
      <span class="ad-dots" role="img" aria-label="วันนี้ดูแล้ว ${ad.used} จาก ${perDay} ครั้ง">${dots}</span>
      <small>${left > 0 ? `ได้ครั้งละ ${reward} เหรียญ · ดูให้จบจึงได้เหรียญ` : 'วันนี้ครบแล้ว พรุ่งนี้มาดูใหม่ได้'}${waiting && adPrep.failed ? ' · ตอนนี้ยังไม่มีโฆษณา' : ''}</small></div>
    <button class="btn btn-primary" id="watch-ad" type="button" ${enabled ? '' : 'disabled'}>${label}</button>
  </div>`;
}

// วาดกล่องโฆษณาใหม่ในชีตที่เปิดอยู่ (ไม่ต้องปิดเปิดชีต)
function refreshAdOffer() {
  const box = $('#info-body .ad-offer');
  if (box && adStat && adsCfg) box.outerHTML = adOfferHtml(adStat, adHost);
}

// หลังดูจบ: วาดชีตเดิมใหม่ให้ตัวเลขเหรียญตรง
function refreshAdHost() {
  if (!$('#watch-ad')) return;
  if (adHost === 'topup' && topupData) renderTopupPacks();
  else openCheckin();
}

/* AdSense · Ad Placement API: ต้องเรียก adBreak ไว้ก่อน แล้วเล่นโฆษณาตอนผู้ใช้กดปุ่ม (showAdFn ต้องถูกเรียกจากการกดโดยตรง) */
const adPrep = { pending: false, ready: false, failed: false, show: null, run: null, timer: 0 };
let adsenseSetUp = false;
function adsenseQ(o) { (window.adsbygoogle = window.adsbygoogle || []).push(o); }

function prepareAdsenseReward() {
  if (adPrep.pending || adPrep.ready) return;
  if (!adsenseSetUp) { adsenseSetUp = true; adsenseQ({ preloadAdBreaks: 'on', sound: 'on' }); }
  const run = { viewed: false, shown: false };
  Object.assign(adPrep, { pending: true, ready: false, failed: false, show: null, run });
  clearTimeout(adPrep.timer);
  // หาโฆษณาไม่เจอในเวลาที่กำหนด (เช่น บัญชียังไม่เปิดโฆษณาแบบนี้ หรือมีตัวบล็อกโฆษณา) ให้กดหาใหม่ได้
  adPrep.timer = setTimeout(() => {
    if (adPrep.run === run && !adPrep.ready) { adPrep.pending = false; adPrep.failed = true; adPrep.run = null; refreshAdOffer(); }
  }, 12000);
  adsenseQ({
    type: 'reward',
    name: 'buddy-coins',
    beforeReward: (showAdFn) => {
      if (adPrep.run !== run) return;
      clearTimeout(adPrep.timer);
      Object.assign(adPrep, { pending: false, ready: true, failed: false, show: showAdFn });
      refreshAdOffer();
    },
    adViewed: () => { run.viewed = true; },
    adDismissed: () => {},
    adBreakDone: (info) => {
      if (info?.breakStatus === 'viewed') run.viewed = true;
      if (adPrep.run === run) { clearTimeout(adPrep.timer); Object.assign(adPrep, { pending: false, ready: false, show: null, run: null }); }
      if (run.shown) finishAd(run.viewed ? null : 'ต้องดูโฆษณาให้จบถึงจะได้เหรียญนะ');
      else { adPrep.failed = true; refreshAdOffer(); }
    },
  });
}

function watchAd() {
  if (adBusy || !adsCfg) return;
  if (adsCfg.mode === 'admob') return watchAdmob();
  if (adsCfg.mode === 'adsense') return watchAdsense();
  return watchGpt();
}

function watchAdsense() {
  if (!adPrep.ready || !adPrep.show) {
    adPrep.failed = false;
    prepareAdsenseReward();
    return refreshAdOffer();
  }
  const run = adPrep.run;
  const show = adPrep.show;
  run.shown = true;
  adBusy = true;
  const cur = { mode: 'adsense', run, startedAt: Date.now(), token: null };
  cur.tokenP = api('/api/ads/start', { method: 'POST' });
  cur.tokenP.catch(() => {}); // ข้อผิดพลาดแจ้งตอนรับเหรียญ (finishAd)
  adCurrent = cur;
  show(); // เล่นโฆษณาทันทีในจังหวะที่ผู้ใช้กด
  refreshAdOffer();
}

/* Google Ad Manager (GPT) */
let gptReady = null;
function loadGpt() {
  if (gptReady) return gptReady;
  gptReady = new Promise((resolve, reject) => {
    window.googletag = window.googletag || { cmd: [] };
    const sc = document.createElement('script');
    sc.src = 'https://securepubads.g.doubleclick.net/tag/js/gpt.js';
    sc.async = true;
    sc.crossOrigin = 'anonymous';
    sc.onload = () => resolve(window.googletag);
    sc.onerror = () => { gptReady = null; reject(new Error('โหลดโฆษณาไม่ได้ (อาจถูกตัวบล็อกโฆษณากันไว้)')); };
    document.head.appendChild(sc);
  });
  return gptReady;
}

// ฟังเหตุการณ์ของ GPT ครั้งเดียว แล้วส่งต่อให้โฆษณาที่กำลังเล่นอยู่
let adCurrent = null;
let gptHooked = false;
function hookGpt(gt) {
  if (gptHooked) return;
  gptHooked = true;
  const pub = gt.pubads();
  const mine = (e) => adCurrent && e.slot === adCurrent.slot;
  pub.addEventListener('rewardedSlotReady', (e) => { if (mine(e)) { adCurrent.ready = true; e.makeRewardedVisible(); } });
  pub.addEventListener('rewardedSlotGranted', (e) => { if (mine(e)) adCurrent.granted = true; });
  pub.addEventListener('rewardedSlotClosed', (e) => { if (mine(e)) finishAd(); });
  pub.addEventListener('slotRenderEnded', (e) => { if (mine(e) && e.isEmpty) finishAd('ตอนนี้ยังไม่มีโฆษณา ลองใหม่ทีหลังนะ'); });
  gt.enableServices();
}

async function watchGpt() {
  adBusy = true;
  const btn = $('#watch-ad');
  if (btn) { btn.disabled = true; btn.textContent = 'กำลังโหลด…'; }
  try {
    const start = await api('/api/ads/start', { method: 'POST' });
    const gt = await loadGpt();
    gt.cmd.push(() => {
      hookGpt(gt);
      const slot = gt.defineOutOfPageSlot(adsCfg.unit, gt.enums.OutOfPageFormat.REWARDED);
      if (!slot) return finishAd('อุปกรณ์หรือเบราว์เซอร์นี้ยังดูโฆษณาแลกเหรียญไม่ได้');
      slot.addService(gt.pubads());
      adCurrent = { mode: 'gpt', slot, token: start.token, startedAt: Date.now(), granted: false, ready: false };
      // ถ้าโหลดนานเกินไปให้ยกเลิก
      adCurrent.timer = setTimeout(() => { if (adCurrent && !adCurrent.ready) finishAd('ตอนนี้ยังไม่มีโฆษณา ลองใหม่ทีหลังนะ'); }, 15000);
      gt.display(slot);
    });
  } catch (e) {
    adBusy = false;
    toast(e.message);
    refreshAdHost();
  }
}

async function finishAd(msg) {
  const cur = adCurrent;
  adCurrent = null;
  if (!cur) return;
  clearTimeout(cur.timer);
  for (const s of cur.subs || []) s?.remove?.();
  if (cur.mode === 'gpt') { try { window.googletag.destroySlots([cur.slot]); } catch {} }
  const granted = cur.mode === 'adsense' ? cur.run.viewed : cur.granted;
  if (granted) {
    try {
      const token = cur.token || (await cur.tokenP).token;
      // เซิร์ฟเวอร์ให้เหรียญหลังเริ่มไปแล้วอย่างน้อย 15 วิ
      const wait = cur.mode === 'admob' && !adsCfg.test ? 0 : 15500 - (Date.now() - cur.startedAt);
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      const out = await claimAdReward(token);
      setWallet(out.wallet);
      if (typeof out.left === 'number') adStat = { used: out.used, left: out.left };
      toast(out.left > 0
        ? `ขอบคุณที่ดูโฆษณา +${out.reward} เหรียญ · ดูอีก ${out.left} ครั้ง รับเพิ่มอีก ${out.left * out.reward} เหรียญ`
        : `ขอบคุณที่ดูโฆษณา +${out.reward} เหรียญ · วันนี้ดูครบแล้ว`);
    } catch (e) { toast(e.message); }
  } else {
    toast(msg || 'ต้องดูโฆษณาให้จบถึงจะได้เหรียญนะ');
  }
  adBusy = false;
  refreshAdHost();
}

async function doCheckin() {
  try {
    const out = await api('/api/checkin', { method: 'POST' });
    setWallet(out.wallet);
    toast(`เช็กอินสำเร็จ +${out.reward} เหรียญ · สตรีค ${out.streak} วัน`);
    openCheckin();
  } catch (e) {
    toast(e.message);
  }
}

async function openGifts() {
  if (!current) return;
  let s;
  try { s = await getShop(); } catch (e) { return toast(e.message); }
  openInfoSheet(
    `ให้ของขวัญ ${esc(current.buddy.name)}`,
    `<p class="hint">มีอยู่ ${coin(me.wallet.coins)} · ของขวัญเพิ่มความสนิท และ ${esc(current.buddy.name)} จะตอบรับในเรื่อง (วันละ ${s.giftsPerDay} ครั้งต่อบัดดี้)</p>
     <div class="pick-grid">${s.gifts.map((g) => `
       <button class="pick" type="button" data-gift="${g.id}" ${me.wallet.coins < g.price ? 'disabled style="opacity:.45"' : ''}>
         <span class="big">${ic(GIFT_ICON[g.id] || 'gift')}</span>${esc(g.name)}<small>${coin(g.price)} · ความสนิท +${g.bond}</small></button>`).join('')}
     </div>`,
  );
}

function sendGift(id) {
  if (sending || !current) return;
  const g = shop.gifts.find((x) => x.id === id);
  $('#info-modal').hidden = true;
  current.chat.messages.push({ role: 'user', content: `*ยื่น${g.emoji} ${g.name}ให้ ${current.buddy.name}*` });
  runReply(async () => {
    const out = await replyApi(`/api/chats/${current.chat.id}/gift`, { body: { item: id } });
    setWallet(out.wallet);
    return out;
  });
}

let arcadeGames = null;
let arcadeActivities = [];
let arcadeDream = { scenes: [], freeTurns: 5, turnCost: 2 };   // ฉากของโหมดเหมือนฝัน (จากเซิร์ฟเวอร์)
let gameSession = null;
let gameBusy = false;

async function openArcade() {
  if (!current) return;
  let hist = { sessions: [], stats: { total: { played: 0, won: 0 }, byGame: {} } };
  try {
    const [g, h] = await Promise.all([
      arcadeGames ? { games: arcadeGames, activities: arcadeActivities, dreamScenes: arcadeDream.scenes, dreamFreeTurns: arcadeDream.freeTurns, dreamTurnCost: arcadeDream.turnCost } : api('/api/arcade/games'),
      api(`/api/arcade/sessions?buddyId=${encodeURIComponent(current.buddy.id)}`).catch(() => hist),
    ]);
    arcadeGames = g.games;
    arcadeActivities = g.activities || [];
    arcadeDream = { scenes: g.dreamScenes?.length ? g.dreamScenes : arcadeActivities, freeTurns: g.dreamFreeTurns ?? 5, turnCost: g.dreamTurnCost ?? 2 };
    hist = h;
  } catch (e) { return toast(e.message); }
  gameSession = null;
  const coins = me?.wallet?.coins ?? 0;
  const { total, byGame } = hist.stats;
  const playing = hist.sessions.filter((x) => x.status === 'playing');
  const ended = hist.sessions.filter((x) => x.status !== 'playing');
  const resultIcon = { won: ic('trophy'), lost: ic('x-circle'), playing: ic('clock') };
  const row = (x) => `<button class="hist-row" type="button" data-resume="${x.id}">
      <span>${ic(GAME_ICON[x.game] || 'dice')}${esc(x.name)}</span><small>${resultIcon[x.status] || ''}${timeAgo(x.updatedAt)}</small></button>`;
  openInfoSheet(
    `ลานเกมกับ ${esc(current.buddy.name)}`,
    `<p class="hint">มีอยู่ ${coin(coins)} · ${esc(current.buddy.name)} คุมเกมตามบุคลิกของตัวเอง เล่นจบหรือชนะได้ความสนิทเพิ่ม
       ${total.played ? `<br>เล่นด้วยกันแล้ว ${total.played} เกม · ชนะ ${total.won} เกม` : ''}</p>
     ${playing.length ? `<div class="field-label">${ic('clock')}เกมที่ยังเล่นค้างไว้</div><div class="hist-list">${playing.map(row).join('')}</div>` : ''}
     <div class="field-label">${ic('ticket')}เกมหลัก (ใช้เหรียญ)</div>
     <div class="pick-grid two">${arcadeGames.map((g) => {
       const st = byGame[g.id];
       return `
       <button class="pick" type="button" data-start="${g.id}" ${coins < g.price ? 'disabled style="opacity:.45"' : ''}>
         <span class="big">${ic(GAME_ICON[g.id] || 'dice')}</span>${esc(g.name)}<small>${esc(g.desc)}</small><small>${coin(g.price)} · ความสนิท +${g.bond}</small>
         ${st ? `<small class="pick-stat">เล่น ${st.played} · ชนะ ${st.won}</small>` : ''}</button>`;
     }).join('')}
     </div>
     <div class="field-label">${ic('coin')}เกมหาเหรียญ (ฟรี ได้เหรียญสูงสุดวันละ 20 ครั้ง)</div>
     <div class="pick-grid two">
       <button class="pick" type="button" data-game="rps"><span class="big">${ic('scissors')}</span>เป่ายิ้งฉุบ<small>ชนะ +3 เหรียญ · ความสนิท +1</small></button>
       <button class="pick" type="button" data-game="quiz"><span class="big">${ic('bulb')}</span>รู้จักบัดดี้แค่ไหน<small>ถูก +5 เหรียญ · ความสนิท +2</small></button>
     </div>
     ${ended.length ? `<details class="hist"><summary>${ic('history')}ประวัติเกมกับ ${esc(current.buddy.name)} (${ended.length})</summary>
       <div class="hist-list">${ended.map(row).join('')}</div></details>` : ''}
     <div id="game-area"></div>`,
  );
}

async function resumeGame(id) {
  runGame(async () => {
    const r = await api(`/api/arcade/session/${id}`);
    return { session: r.session, wallet: me?.wallet };
  });
}

const inputRow = (id, key, placeholder, label, max, dis) => `<div class="ask-row">
    <input id="${id}" class="input" maxlength="${max}" placeholder="${placeholder}" data-enter ${dis}>
    <button class="btn btn-primary" type="button" data-gsend="${key}" data-from="${id}" ${dis}>${label}</button></div>`;

function gameArea(html) {
  const el = $('#game-area');
  el.innerHTML = html;
  el.scrollIntoView({ block: 'start' });
}

const thinking = () => `<div class="game-result"><span class="typing"><i></i><i></i><i></i></span> ${esc(current.buddy.name)} กำลังคิด…</div>`;

function startPaidGame(id) {
  const g = arcadeGames.find((x) => x.id === id);
  if (id === 'letter') {
    return gameArea(`<div class="game-box"><div class="game-title">${ic(GAME_ICON[g.id] || 'dice')}${esc(g.name)} <small>${coin(g.price)}</small></div>
      <p class="hint">เขียนอะไรก็ได้ถึง ${esc(current.buddy.name)} แล้วรอจดหมายตอบกลับ</p>
      <textarea id="letter-text" class="input" rows="5" maxlength="1000" placeholder="ถึง ${esc(current.buddy.name)}…"></textarea>
      <button class="btn btn-primary block" type="button" data-send-letter style="margin-top:8px">${ic('mail')}ส่งจดหมาย · ${g.price} เหรียญ</button></div>`);
  }
  if (id === 'dream') {
    return gameArea(`<div class="game-box"><div class="game-title">${ic(GAME_ICON[g.id] || 'dice')}${esc(g.name)} <small>${coin(g.price)}</small></div>
      <p class="hint">ไปเจอ ${esc(current.buddy.name)} ในฉากจริง คุยต่อได้เรื่อยๆ และพากันไปที่ไหนก็ได้ ตอบฟรี ${arcadeDream.freeTurns} ครั้งแรก ต่อจากนั้นครั้งละ ${coin(arcadeDream.turnCost)} ${isVerified3d(current.buddy) ? `· ${esc(current.buddy.name)} มีตัวละคร 3D ${vBadge(current.buddy, true)}` : '· ใช้รูปของบัดดี้ในฉาก'}</p>
      <div class="field-label">เริ่มฝันที่ไหนดี</div>
      <div class="pick-grid two">${arcadeDream.scenes.map((a) => `<button class="pick" type="button" data-dream="${esc(a.id)}">${esc(a.name)}</button>`).join('')}</div></div>`);
  }
  if (id === 'together') {
    return gameArea(`<div class="game-box"><div class="game-title">${ic(GAME_ICON[g.id] || 'dice')}${esc(g.name)} <small>${coin(g.price)}</small></div>
      <p class="hint">วันนี้อยากไปไหนกับ ${esc(current.buddy.name)} ดี</p>
      <div class="pick-grid two">${arcadeActivities.map((a) => `<button class="pick" type="button" data-together="${esc(a.id)}">${esc(a.name)}</button>`).join('')}</div></div>`);
  }
  runGame(() => api('/api/arcade/start', { method: 'POST', body: { buddyId: current.buddy.id, game: id } }));
}

async function runGame(request) {
  if (gameBusy) return;
  gameBusy = true;
  const prev = gameSession;
  gameArea((prev ? renderSession(prev, true) : '') + thinking());
  try {
    const r = await request();
    gameSession = r.session;
    if (r.wallet) setWallet(r.wallet);
    if (r.bond) onBond(r.bond);
    gameArea(renderSession(r.session));
  } catch (e) {
    toast(e.message);
    gameArea(prev ? renderSession(prev) : '');
  } finally {
    gameBusy = false;
  }
}

function playTurn(payload) {
  if (!gameSession) return;
  runGame(() => api(`/api/arcade/play/${gameSession.id}`, { method: 'POST', body: payload }));
}

const bubble = (text) => `<div class="game-line"><b>${esc(current.buddy.name)}:</b> ${rich(text)}</div>`;

function renderSession(s, locked = false) {
  const dis = locked || s.done ? 'disabled' : '';
  const title = `<div class="game-title">${ic(GAME_ICON[s.game] || 'dice')}${esc(s.name)}</div>`;
  const endBox = (msg) => `<div class="game-result"><b>${msg}</b></div>
    <button class="btn btn-ghost block" type="button" data-start="${s.game}">เล่นอีกรอบ</button>`;
  let html = '';
  if (s.game === 'mind') {
    html = bubble(s.question) + `<div class="pick-grid two">${s.choices.map((c, i) => {
      const cls = s.done ? (i === s.answer ? 'right' : i === s.pick ? 'wrong' : '') : '';
      return `<button class="pick ${cls}" type="button" data-gplay='{"choice":${i}}' ${dis}>${esc(c)}</button>`;
    }).join('')}</div>`;
    if (s.done) html += bubble(s.line) + endBox(s.status === 'won' ? 'ทายถูก! รู้ใจกันจริงๆ' : 'ยังไม่ใช่ ลองใหม่นะ');
  } else if (s.game === 'ab') {
    html = s.history.map((h, i) => `<div class="game-note">รอบ ${i + 1}: ${esc(h.question)} → <b>${esc(h.pick)}</b></div>${bubble(h.line)}`).join('');
    if (s.current) {
      html += `<div class="game-note">รอบ ${s.round}/${s.total}</div>${bubble(s.current.question)}
        <div class="pick-grid two">
          <button class="pick" type="button" data-gplay='{"pick":"a"}' ${dis}><span class="big">A</span>${esc(s.current.a)}</button>
          <button class="pick" type="button" data-gplay='{"pick":"b"}' ${dis}><span class="big">B</span>${esc(s.current.b)}</button></div>`;
    }
    if (s.done) html += endBox('เล่นครบ 3 รอบแล้ว');
  } else if (s.game === 'mystery') {
    html = `<div class="game-note case">${ic('folder')}<b>${esc(s.title)}</b></div>${bubble(s.story)}
      <div class="suspects">${s.suspects.map((x, i) => {
        const cls = s.done ? (i === s.culprit ? 'right' : i === s.accused ? 'wrong' : '') : '';
        return `<div class="suspect ${cls}"><b>${i + 1}. ${esc(x.name)}</b><small>${esc(x.desc)}</small>
          ${s.done ? '' : `<button class="btn btn-ghost" type="button" data-gplay='{"accuse":${i}}' ${dis}>${ic('target')}ชี้ตัวคนนี้</button>`}</div>`;
      }).join('')}</div>
      ${s.qa.map((x) => `<div class="game-note">${ic('question')}${esc(x.q)}</div>${bubble(x.a)}`).join('')}`;
    if (!s.done && s.questionsLeft > 0) {
      html += `<div class="ask-row"><input id="mystery-q" class="input" maxlength="300" placeholder="ถามเบาะแส (เหลือ ${s.questionsLeft} คำถาม)" ${dis}>
        <button class="btn btn-primary" type="button" data-ask ${dis}>ถาม</button></div>`;
    } else if (!s.done) {
      html += '<p class="hint">ใช้คำถามครบแล้ว ชี้ตัวคนร้ายได้เลย</p>';
    }
    if (s.done) html += bubble(`เฉลย: ${s.truth}`) + endBox(s.status === 'won' ? 'ไขคดีสำเร็จ!' : 'จับผิดคนซะแล้ว คนร้ายลอยนวล…');
  } else if (s.game === 'adventure') {
    html = `<div class="game-note">ภารกิจ: ${esc(s.theme)}</div>` +
      s.history.map((h, i) => `<div class="game-note">ฉาก ${i + 1}</div>${bubble(h.scene)}<div class="game-note">→ เลือก: <b>${esc(h.pick)}</b></div>`).join('');
    if (s.current) {
      html += `<div class="game-note">ฉาก ${s.step}/${s.total}</div>${bubble(s.current.scene)}
        <div class="pick-grid one">${s.current.choices.map((c, i) => `<button class="pick" type="button" data-gplay='{"choice":${i}}' ${dis}>${esc(c)}</button>`).join('')}</div>`;
    }
    if (s.done) html += `<div class="game-note">${ic('flag')}ตอนจบ</div>${bubble(s.ending)}` + endBox('จบการผจญภัย');
  } else if (s.game === 'together') {
    html = `<div class="game-note">${ic('moon')}${esc(s.activityName)}</div>` +
      s.history.map((h, i) => `<div class="game-note">ช่วงที่ ${i + 1}</div>${bubble(h.scene)}<div class="game-note">→ คุณ: <b>${esc(h.pick)}</b></div>`).join('');
    if (s.current) {
      html += `<div class="game-note">ช่วงที่ ${s.step}/${s.total}</div>${bubble(s.current.scene)}
        <div class="pick-grid one">${s.current.choices.map((c, i) => `<button class="pick" type="button" data-gplay='{"choice":${i}}' ${dis}>${esc(c)}</button>`).join('')}</div>`;
    }
    if (s.done) html += `<div class="game-note">${ic('heart')}ก่อนแยกกัน</div>${bubble(s.ending)}` + endBox('วันนี้ได้ใช้เวลาด้วยกันแล้ว');
  } else if (s.game === 'dream') {
    html = `<div class="game-note">${ic('spark')}เริ่มที่${esc(s.activityName)} · ${s.done ? 'ตื่นแล้ว' : `คุยไป ${s.turns ?? 0} ครั้ง`}</div>` +
      (s.done && s.ending ? `<div class="game-line">${rich(s.ending.narration)}</div>${bubble(s.ending.say)}` : '') +
      `<button class="btn ${s.done ? 'btn-ghost' : 'btn-primary'} block" type="button" data-dream-open="${s.id}" ${dis}>${ic('spark')}${s.done ? 'ย้อนดูฝันนี้' : 'เข้าไปในฝันต่อ'}</button>`;
    if (s.done) html += endBox('ตื่นจากฝันแล้ว');
  } else if (s.game === 'riddle') {
    html = bubble(s.riddle) +
      s.hints.map((h, i) => `<div class="game-note">${ic('bulb')}คำใบ้ ${i + 1}: ${esc(h)}</div>`).join('') +
      s.guesses.map((g) => `<div class="game-note">${ic(g.ok ? 'check' : 'close', g.ok ? 'ok' : 'bad')}ทายว่า <b>${esc(g.text)}</b></div>`).join('');
    if (!s.done) html += inputRow('riddle-guess', 'guess', `พิมพ์คำตอบ (ทายได้อีก ${s.guessesLeft} ครั้ง)`, 'ทาย', 100, dis);
    else html += bubble(s.line) + `<div class="game-note">เฉลย: <b>${esc(s.answer)}</b></div>` + endBox(s.status === 'won' ? 'ไขปริศนาได้!' : 'ยอมแพ้ปริศนานี้ไปก่อน');
  } else if (s.game === 'twenty') {
    html = `<div class="game-note">หมวด: <b>${esc(s.category)}</b></div>${bubble(s.intro)}` +
      s.qa.map((x, i) => `<div class="game-note">${ic('question')}${i + 1}. ${esc(x.q)}</div>${bubble(`${x.a}${x.line ? ' · ' + x.line : ''}`)}`).join('') +
      s.guesses.map((g) => `<div class="game-note">${ic(g.ok ? 'check' : 'close', g.ok ? 'ok' : 'bad')}ทายว่า <b>${esc(g.text)}</b></div>`).join('');
    if (!s.done) {
      if (s.questionsLeft > 0) html += inputRow('twenty-q', 'ask', `ถามใช่/ไม่ใช่ (เหลือ ${s.questionsLeft} ข้อ)`, 'ถาม', 200, dis);
      html += inputRow('twenty-guess', 'guess', `ทายคำตอบ (เหลือ ${s.guessesLeft} ครั้ง)`, 'ทาย', 100, dis);
    } else {
      html += bubble(s.line) + `<div class="game-note">คำตอบ: <b>${esc(s.answer)}</b></div>` + endBox(s.status === 'won' ? 'ทายถูก!' : 'ครั้งหน้าเอาใหม่นะ');
    }
  } else if (s.game === 'story') {
    html = `<div class="game-note">ธีม: ${esc(s.theme)}</div>${bubble(s.opening)}` +
      s.turns.map((t, i) => `<div class="story-line mine"><small>ท่อนที่ ${i + 1} ของคุณ</small>${esc(t.user)}</div>${t.buddy ? bubble(t.buddy) : ''}`).join('');
    if (!s.done) {
      html += `<div class="game-note">ถึงตาคุณแต่งต่อ (ท่อนที่ ${s.turn}/${s.total}${s.turn === s.total ? ' · ท่อนสุดท้าย บัดดี้จะปิดเรื่องให้' : ''})</div>
        <textarea id="story-line" class="input" rows="2" maxlength="${s.lineMax}" placeholder="แต่งต่ออีก 1–2 ประโยค" ${dis}></textarea>
        <button class="btn btn-primary block" type="button" data-gsend="line" data-from="story-line" style="margin-top:8px" ${dis}>${ic('pen')}ส่งท่อนนี้</button>`;
    } else {
      html += `<div class="game-note">${ic('flag')}ตอนจบ</div>${bubble(s.ending)}` + endBox('นิทานเรื่องนี้จบแล้ว');
    }
  } else if (s.game === 'letter') {
    html = `<div class="letter mine"><div class="game-note">จดหมายของคุณ</div>${esc(s.letter)}</div>
      <div class="letter"><div class="game-note">${ic('mail')}จดหมายตอบจาก ${esc(current.buddy.name)}</div>${esc(s.reply)}</div>` + endBox('ได้รับจดหมายแล้ว');
  }
  return `<div class="game-box">${title}${html}</div>`;
}

function showRps() {
  $('#game-area').innerHTML = `<p class="field-label" style="text-align:center">เลือกเลย! ${esc(current.buddy.name)} พร้อมแล้ว</p>
    <div class="pick-grid">
      <button class="pick" type="button" data-rps="rock"><span class="big">${ic('rock')}</span>ค้อน</button>
      <button class="pick" type="button" data-rps="paper"><span class="big">${ic('paper')}</span>กระดาษ</button>
      <button class="pick" type="button" data-rps="scissors"><span class="big">${ic('scissors')}</span>กรรไกร</button>
    </div><div id="rps-result"></div>`;
}

async function playRps(pick) {
  try {
    const r = await api('/api/arcade/rps', { method: 'POST', body: { buddyId: current.buddy.id, pick } });
    afterGame(r);
    const msg = { win: `ชนะ! ${r.reward.coins ? `+${r.reward.coins} เหรียญ` : '(วันนี้รับเหรียญครบแล้ว)'}`, lose: `${esc(current.buddy.name)} ชนะ ลองอีกที`, draw: 'เสมอ! อีกตา' }[r.result];
    $('#rps-result').innerHTML = `<div class="game-result"><div class="vs"><span>${ic(RPS_ICON[r.pick])}<small>คุณ</small></span><em>vs</em><span>${ic(RPS_ICON[r.buddyPick])}<small>${esc(current.buddy.name)}</small></span></div><b>${msg}</b></div>`;
  } catch (e) {
    toast(e.message);
  }
}

async function showQuiz() {
  try {
    $('#game-area').innerHTML = '<div class="game-loading"><span class="typing"><i></i><i></i><i></i></span>บัดดี้กำลังคิดคำถามใหม่…</div>';
    const q = await api(`/api/arcade/quiz?buddyId=${encodeURIComponent(current.buddy.id)}`, { timeout: 40000, retries: 0 });
    $('#game-area').innerHTML = `<p class="field-label" style="text-align:center">${esc(q.question)}</p>
      <div class="pick-grid two">${q.choices.map((c) => `<button class="pick" type="button" data-quiz="${esc(c)}" data-round="${q.round}">${esc(c)}</button>`).join('')}</div>
      <div id="quiz-result"></div>`;
  } catch (e) {
    toast(e.message);
  }
}

async function answerQuiz(btn) {
  document.querySelectorAll('[data-quiz]').forEach((b) => (b.disabled = true));
  try {
    const r = await api('/api/arcade/quiz', { method: 'POST', body: { buddyId: current.buddy.id, round: btn.dataset.round, choice: btn.dataset.quiz } });
    afterGame(r);
    document.querySelectorAll('[data-quiz]').forEach((b) => {
      if (b.dataset.quiz === r.answer) b.classList.add('right');
      else if (b === btn) b.classList.add('wrong');
    });
    $('#quiz-result').innerHTML = `<div class="game-result"><b>${r.correct
      ? `ถูกต้อง! รู้ใจกันจริงๆ ${r.reward.coins ? `+${r.reward.coins} เหรียญ` : ''}`
      : `ยังไม่ใช่ คำตอบคือ "${esc(r.answer)}"`}</b></div>
      <button class="btn btn-ghost block" type="button" data-game="quiz">ข้อต่อไป ›</button>`;
  } catch (e) {
    toast(e.message);
  }
}

function afterGame(r) {
  setWallet(r.wallet);
  if (r.bond) onBond(r.bond);
}

/* ---------- ตัวตนของผู้เล่น ---------- */
async function loadPersonas() {
  personas = [];
  if (me) {
    try { personas = (await api('/api/personas')).personas; } catch { /* ใช้ชื่อบัญชีไปก่อน */ }
  }
  renderPersonas();
}

function setPersonas(list) {
  personas = list;
  renderPersonas();
  if (current) renderMessages();
}

function personaMeta(p) {
  return [p.gender, p.age ? `${p.age} ปี` : ''].filter(Boolean).join(' · ');
}

function personaListHtml() {
  const active = personas.find((p) => p.active);
  const rows = personas.map((p) => `<div class="persona-row ${p.active ? 'on' : ''}">
      <button class="persona-pick" type="button" data-persona-use="${p.id}" aria-pressed="${p.active}">
        <span class="persona-dot"></span>
        <span><b>${esc(p.name)}</b><small>${esc(personaMeta(p) || 'ยังไม่ได้ใส่เพศ/อายุ')}</small>
          ${p.appearance || p.personality ? `<small class="persona-desc">${esc([p.appearance, p.personality].filter(Boolean).join(' · '))}</small>` : ''}</span>
      </button>
      <div class="persona-tools">
        <button class="icon-btn" type="button" data-persona-edit="${p.id}" aria-label="แก้ไข ${esc(p.name)}">${ic('pen')}</button>
        <button class="icon-btn" type="button" data-persona-del="${p.id}" aria-label="ลบ ${esc(p.name)}">${ic('trash')}</button>
      </div></div>`).join('');
  return `<div class="persona-list">
    <div class="persona-row ${active ? '' : 'on'}">
      <button class="persona-pick" type="button" data-persona-use="" aria-pressed="${!active}">
        <span class="persona-dot"></span>
        <span><b>ไม่ใช้ตัวตน</b><small>บัดดี้เรียกคุณว่า "${esc(me?.displayName || 'คุณ')}"</small></span>
      </button></div>
    ${rows}
    ${personas.length < PERSONA_MAX ? `<button class="btn btn-ghost block" type="button" data-persona-new>${ic('plus')}สร้างตัวตนใหม่ (${personas.length}/${PERSONA_MAX})</button>` : `<p class="hint">ครบ ${PERSONA_MAX} ตัวแล้ว ลบตัวเก่าก่อนถึงจะสร้างใหม่ได้</p>`}
  </div>`;
}

function renderPersonas() {
  $('#persona-panel').hidden = !me;
  if (me) $('#persona-list').innerHTML = personaListHtml();
  const chip = $('#persona-chip');
  const active = personas.find((p) => p.active);
  chip.innerHTML = `${ic('user')}เล่นเป็น <b>${esc(active?.name || me?.displayName || 'คุณ')}</b>`;
  chip.parentElement.hidden = !me;
  if (!$('#info-modal').hidden && $('#info-body .persona-list')) $('#info-body').innerHTML = personaListHtml();
}

function openPersonaSwitcher() {
  openInfoSheet('สลับตัวตน', personaListHtml());
}

function openPersonaEditor(id = null) {
  const p = personas.find((x) => x.id === id) || { name: '', gender: '', age: '', appearance: '', personality: '', about: '' };
  openInfoSheet(id ? 'แก้ไขตัวตน' : 'สร้างตัวตนใหม่', `<form id="persona-form" data-id="${id || ''}" autocomplete="off">
    <p class="hint">บอกบัดดี้ว่าคุณเป็นใคร บัดดี้จะทักทายและคุยให้เข้ากับตัวตนนี้</p>
    <label class="field-label" for="ps-name">ชื่อ *</label>
    <input class="input" id="ps-name" name="name" maxlength="30" required value="${esc(p.name)}" placeholder="เช่น มิว">
    <div class="two">
      <div><label class="field-label" for="ps-gender">เพศ</label><input class="input" id="ps-gender" name="gender" maxlength="20" value="${esc(p.gender)}" placeholder="เช่น หญิง / ชาย / ไม่ระบุ"></div>
      <div><label class="field-label" for="ps-age">อายุ</label><input class="input" id="ps-age" name="age" type="number" min="10" max="99" value="${esc(p.age ?? '')}" placeholder="ไม่บังคับ"></div>
    </div>
    <label class="field-label" for="ps-appearance">รูปลักษณ์</label>
    <textarea class="input" id="ps-appearance" name="appearance" rows="2" maxlength="500" placeholder="เช่น ผมสั้นสีน้ำตาล ใส่แว่น ชอบใส่ฮู้ดตัวใหญ่">${esc(p.appearance)}</textarea>
    <label class="field-label" for="ps-personality">นิสัย</label>
    <textarea class="input" id="ps-personality" name="personality" rows="2" maxlength="500" placeholder="เช่น ขี้อาย แต่ถ้าสนิทแล้วจะพูดเยอะ ชอบแมว">${esc(p.personality)}</textarea>
    <label class="field-label" for="ps-about">เรื่องราว / อื่นๆ</label>
    <textarea class="input" id="ps-about" name="about" rows="3" maxlength="1000" placeholder="เช่น เป็นนักศึกษาปี 2 เพิ่งย้ายมาอยู่คอนโดใกล้ร้านกาแฟ">${esc(p.about)}</textarea>
    <button class="btn btn-primary block" type="submit" style="margin-top:12px">${ic('check')}บันทึกตัวตน</button>
  </form>`);
}

async function savePersona(form) {
  const body = Object.fromEntries(['name', 'gender', 'age', 'appearance', 'personality', 'about'].map((k) => [k, form.elements[k].value.trim()]));
  const id = form.dataset.id;
  try {
    const r = await api(id ? `/api/personas/${id}` : '/api/personas', { method: id ? 'PUT' : 'POST', body });
    setPersonas(r.personas);
    toast(id ? 'บันทึกตัวตนแล้ว' : `สร้างตัวตน ${body.name} แล้ว`);
    openInfoSheet('ตัวตนของฉัน', personaListHtml());
  } catch (e) { toast(e.message); }
}

async function personaAction(t) {
  try {
    if (t.dataset.personaUse !== undefined) {
      const r = await api('/api/personas/active', { method: 'POST', body: { id: t.dataset.personaUse || null } });
      setPersonas(r.personas);
      toast(`ตอนนี้เล่นเป็น ${userName()}`);
    } else if (t.dataset.personaEdit) openPersonaEditor(t.dataset.personaEdit);
    else if (t.dataset.personaNew !== undefined) openPersonaEditor();
    else if (t.dataset.personaDel) {
      const p = personas.find((x) => x.id === t.dataset.personaDel);
      if (!confirm(`ลบตัวตน "${p?.name}" ถาวร?`)) return;
      setPersonas((await api(`/api/personas/${t.dataset.personaDel}`, { method: 'DELETE' })).personas);
    }
  } catch (e) { toast(e.message); }
}

/* ---------- ประกาศจากผู้พัฒนา ---------- */
let announcements = [];
const ANN_STYLE = {
  info: { ico: 'megaphone', label: 'ประกาศ' },
  event: { ico: 'star', label: 'กิจกรรม' },
  update: { ico: 'spark', label: 'อัปเดตใหม่' },
  warning: { ico: 'bolt', label: 'แจ้งเตือนสำคัญ' },
};
const safeLink = (u) => (/^https:\/\//i.test(u) || /^\/(?!\/)/.test(u) ? u : '');

function annCard(a, { close = false } = {}) {
  const st = ANN_STYLE[a.style] || ANN_STYLE.info;
  const link = safeLink(a.link || '');
  const ext = /^https:/i.test(link);
  return `<div class="ann ann-${esc(a.style)}" data-ann="${esc(a.id || '')}">
    <div class="ann-head">${ic(st.ico)}<span class="ann-kind">${st.label}จากผู้พัฒนา</span>
      ${close ? `<button class="icon-btn ann-x" type="button" data-ann-hide="${esc(a.id)}" aria-label="ซ่อนประกาศ">${ic('close')}</button>` : ''}</div>
    <b class="ann-title">${esc(a.title)}</b>
    ${a.body ? `<p class="ann-body">${esc(a.body).replace(/\n/g, '<br>')}</p>` : ''}
    ${link ? `<a class="btn btn-primary ann-link" href="${esc(link)}"${ext ? ' target="_blank" rel="noopener noreferrer"' : ''}>${esc(a.linkLabel || 'ดูเพิ่มเติม')}</a>` : ''}
  </div>`;
}

function renderAnnBanners() {
  const hidden = local.annHidden || [];
  $('#ann-banners').innerHTML = announcements
    .filter((a) => a.mode === 'banner' && !hidden.includes(a.id))
    .map((a) => annCard(a, { close: true })).join('');
}

// หน้าต่างเด้ง: แสดงครั้งเดียวต่อเครื่อง และรอให้หน้าแจ้งเตือนแรกเข้า/หน้าต่างอื่นปิดก่อน
function showAnnPopup() {
  if (!$('#gate').hidden || !$('#info-modal').hidden) return;
  const seen = local.annSeen || [];
  const a = announcements.find((x) => x.mode === 'popup' && !seen.includes(x.id));
  if (!a) return;
  local.annSeen = [...seen, a.id].slice(-50);
  saveLocal();
  openInfoSheet(esc(a.title), annCard({ ...a, title: '' }).replace('<b class="ann-title"></b>', ''));
}

async function loadAnnouncements(notify = false) {
  try {
    const { announcements: list } = await api('/api/announcements');
    const known = new Set(announcements.map((a) => a.id));
    const fresh = list.filter((a) => !known.has(a.id) && a.mode === 'banner');
    announcements = list;
    renderAnnBanners();
    showAnnPopup();
    if (notify && fresh.length) toast(`ประกาศใหม่จากผู้พัฒนา: ${fresh[0].title}`);
  } catch {
    // ประกาศโหลดไม่ได้ก็ใช้เว็บต่อได้ตามปกติ
  }
}

function annFormData() {
  const f = $('#ann-form');
  return Object.fromEntries(['title', 'body', 'style', 'mode', 'link', 'linkLabel', 'hours'].map((k) => [k, f.elements[k].value.trim()]));
}

function renderAnnPreview() {
  const d = annFormData();
  $('#ann-preview').innerHTML = annCard({ ...d, title: d.title || 'หัวข้อประกาศ' });
}

async function loadAnnAdmin() {
  const panel = $('#ann-panel');
  if (!me?.isAdmin) { panel.hidden = true; return; }
  panel.hidden = false;
  renderAnnPreview();
  try {
    const { announcements: list } = await api('/api/admin/announcements');
    $('#ann-list').innerHTML = list.map((a) => `<div class="ann-row">
      <div><b>${esc(a.title)}</b><small>${(ANN_STYLE[a.style] || ANN_STYLE.info).label} · ${a.mode === 'popup' ? 'หน้าต่างเด้ง' : 'แถบ'} · ${timeAgo(a.createdAt)} · @${esc(a.author)}
        · <span class="${a.live ? 'ok' : 'muted'}">${a.live ? 'กำลังแสดง' : 'ปิดแล้ว'}</span></small></div>
      <div class="ann-row-actions">
        ${a.live ? `<button class="btn btn-ghost" type="button" data-ann-end="${a.id}">ปิดประกาศ</button>` : ''}
        <button class="btn btn-ghost danger-text" type="button" data-ann-del="${a.id}">ลบ</button></div>
    </div>`).join('') || '<p class="muted">ยังไม่เคยประกาศ</p>';
  } catch (e) {
    $('#ann-list').textContent = e.message;
  }
}

async function loadAdminStats() {
  const panel = $('#admin-panel');
  if (!me?.isAdmin) { panel.hidden = true; return; }
  panel.hidden = false;
  loadCoinAdmin();
  loadTopupAdmin();
  loadRewardsAdmin();
  loadAiLog();
  try {
    const s = await api('/api/admin/stats');
    $('#admin-stats').innerHTML = `
      <div class="stat-grid">
        <div><b>${s.users}</b>ผู้ใช้ทั้งหมด</div>
        <div><b>${s.newUsers}</b>สมัครใหม่ 24 ชม.</div>
        <div><b>${s.activeUsers24h}</b>คนคุย 24 ชม.</div>
        <div><b>${s.messages24h}</b>ข้อความ 24 ชม.</div>
        <div><b>${s.buddies}</b>บัดดี้ที่ปั้น</div>
        <div><b>${s.publicBuddies}</b>สาธารณะ</div>
      </div>
      <div class="field-label">${ic('trophy')}บัดดี้ยอดแชทสูงสุด</div>
      <ol class="admin-list">${s.top.map((b) => `<li>${esc(b.emoji)} ${esc(b.name)} · ${b.chats} แชท ${b.badge ? '· ' + esc(b.badge.name) : ''}</li>`).join('') || '<li class="muted">ยังไม่มี</li>'}</ol>
      <div class="field-label">🆕 สมาชิกล่าสุด</div>
      <ol class="admin-list">${s.recentUsers.map((u) => `<li>@${esc(u.username)} (${esc(u.displayName)}) · ${timeAgo(u.createdAt)} · ${u.coins} เหรียญ</li>`).join('')}</ol>`;
  } catch (e) {
    $('#admin-stats').textContent = e.message;
  }
}

/* ---------- แอดมิน: log ว่าโมเดล AI ตัวไหนล้มเพราะอะไร ---------- */
const AI_FAIL_KIND = {
  daily_limit: 'โควตารายวันหมด',
  rate_limit: 'เกินโควตาต่อนาที',
  server_error: 'เซิร์ฟเวอร์ AI ล่ม/คิวเต็ม',
  timeout: 'ตอบช้าเกินเวลา',
  network: 'เชื่อมต่อไม่ได้',
  auth: 'key ผิด/ไม่มีสิทธิ์',
  no_credit: 'เครดิตหมด',
  model_missing: 'ไม่มีโมเดลนี้แล้ว',
  too_large: 'ข้อความยาวเกิน',
  slow_start: 'เริ่มตอบช้าเกินไป สลับไปตัวอื่น',
  empty: 'ตอบกลับว่างเปล่า',
  bad_request: 'คำขอไม่ถูกต้อง',
  subrequest_limit: 'Cloudflare: เรียกเว็บภายนอกครบโควตาต่อคำขอ',
  all_failed: 'ผู้ใช้เห็นข้อความ error',
};
const AI_PURPOSE = { chat: 'ตอบแชท', retry: 'ขอใหม่(หลุดบท)', repair: 'ซ่อมรูปแบบ', score: 'ให้แต้ม', memory: 'สรุปความจำ', moderation: 'ตรวจเนื้อหา', quiz: 'ควิซ', aux: 'งานเสริม' };

async function loadAiLog() {
  const box = $('#ai-log');
  if (!box || !me?.isAdmin) return;
  try {
    const d = await api('/api/admin/ai-log?hours=24');
    const kind = (k) => esc(AI_FAIL_KIND[k] || k);
    box.innerHTML = `
      <div class="stat-grid">
        <div><b>${d.totals.userErrors}</b>ครั้งที่ผู้ใช้เห็น error 24 ชม.</div>
        <div><b>${d.totals.rescued}</b>ครั้งที่ตัวสำรองช่วยไว้</div>
        <div><b>${d.totals.modelFailures}</b>โมเดลล้มทั้งหมด</div>
      </div>
      <p class="muted small-note">AI ที่ตั้งไว้ (ลองตามลำดับ): ${d.providers.map((p) => esc(`${p.name} (${p.model})`)).join(' → ') || 'ยังไม่ได้ตั้ง'}</p>
      ${d.db ? `<p class="muted small-note">ฐานข้อมูล: ไป-กลับ ${d.db.ms} มิลลิวินาที${d.db.region ? ` · ฐานข้อมูลอยู่ ${esc(d.db.region)}` : ''}${d.db.colo ? ` · เซิร์ฟเวอร์อยู่ ${esc(d.db.colo)}` : ''}</p>` : ''}
      <ol class="admin-list">${d.summary.map((r) => `<li><b>${r.n}</b> × ${esc(r.provider)} ${esc(r.model)} · ${kind(r.kind)} · ล่าสุด ${timeAgo(r.last)}</li>`).join('') || '<li class="muted">24 ชม. ที่ผ่านมาไม่มีโมเดลล้ม</li>'}</ol>
      <details><summary class="muted">รายละเอียดล่าสุด ${d.recent.length} รายการ</summary>
        <div class="coin-admin-log">${d.recent.map((r) => `<div>${timeAgo(r.created_at)} · ${esc(AI_PURPOSE[r.purpose] || r.purpose)} · ${esc(r.provider)}${r.key_no > 1 ? ' #' + r.key_no : ''} ${esc(r.model)} · ${kind(r.kind)}${r.status ? ' (' + r.status + ')' : ''}${r.retry_after ? ' · รอ ' + r.retry_after + ' วิ' : ''}${r.served_by ? ' · ตอบได้ด้วย ' + esc(r.served_by) : ''}<br><small class="muted">${esc(r.detail)}</small></div>`).join('')}</div>
      </details>`;
  } catch (e) {
    box.textContent = e.message;
  }
}

/* ---------- แอดมิน: จัดการเหรียญ ---------- */
const COIN_ACTION_NAME = { give: 'ให้', take: 'ยึด', set: 'ตั้งยอด' };
let coinSearchTimer = 0;

async function loadCoinAdmin(q = $('#coin-admin-search').value) {
  if (!me?.isAdmin) return;
  try {
    const d = await api(`/api/admin/wallets${q ? `?q=${encodeURIComponent(q)}` : ''}`);
    renderCoinAdmin(d.users, d.log);
  } catch (e) {
    $('#coin-admin-list').textContent = e.message;
  }
}

function renderCoinAdmin(users, log) {
  if (users) {
    $('#coin-admin-list').innerHTML = users.map((u) => `
      <button type="button" class="coin-admin-row" data-coin-user="${esc(u.username)}">
        <span>@${esc(u.username)} <small>${esc(u.displayName)}</small></span>
        <b class="num">${ic('coin')}${u.coins.toLocaleString()}</b>
      </button>`).join('') || '<p class="muted">ไม่พบผู้ใช้</p>';
  }
  if (log) {
    $('#coin-admin-log').innerHTML = log.map((l) => `
      <div class="coin-log-row"><span><b>@${esc(l.admin || '?')}</b>
        ${l.action === 'give' ? `ให้ ${l.amount.toLocaleString()} เหรียญแก่` : l.action === 'take' ? `ยึด ${l.amount.toLocaleString()} เหรียญจาก` : 'ตั้งยอดเหรียญของ'} <b>@${esc(l.target || '?')}</b>
        ${l.reason ? `<small>· ${esc(l.reason)}</small>` : ''}</span>
        <small class="num">${l.before.toLocaleString()} → ${l.after.toLocaleString()} · ${timeAgo(l.createdAt)}</small></div>`).join('')
      || '<p class="muted">ยังไม่มีบันทึก</p>';
  }
}

async function submitCoinAdmin(action) {
  const username = $('#coin-admin-user').value.trim().replace(/^@/, '');
  const amount = Number($('#coin-admin-amount').value);
  const reason = $('#coin-admin-reason').value.trim();
  if (!username) return toast('ใส่ชื่อผู้ใช้ก่อน');
  if (!Number.isInteger(amount) || amount < (action === 'set' ? 0 : 1)) return toast('ใส่จำนวนเหรียญเป็นจำนวนเต็ม');
  const what = action === 'give' ? `ให้ ${amount.toLocaleString()} เหรียญแก่ @${username}`
    : action === 'take' ? `ยึด ${amount.toLocaleString()} เหรียญจาก @${username}`
      : `ตั้งยอดเหรียญของ @${username} เป็น ${amount.toLocaleString()}`;
  if (!confirm(`${what} ใช่ไหม?`)) return;
  try {
    const r = await api('/api/admin/coins', { method: 'POST', body: { username, action, amount, reason } });
    toast(`${COIN_ACTION_NAME[action]}แล้ว · @${r.username} มี ${r.after.toLocaleString()} เหรียญ`);
    $('#coin-admin-amount').value = '';
    $('#coin-admin-reason').value = '';
    renderCoinAdmin(null, r.log);
    loadCoinAdmin();
    if (r.username.toLowerCase() === me.username.toLowerCase()) {
      const m = await api('/api/me').catch(() => null);
      if (m?.user?.wallet) setWallet(m.user.wallet);
    }
  } catch (e) {
    toast(e.message);
  }
}

function bindCoinAdmin() {
  let action = 'give';
  $('#coin-admin-form').addEventListener('click', (e) => {
    const b = e.target.closest('[data-coin-action]');
    if (b) action = b.dataset.coinAction;
  });
  $('#coin-admin-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const b = e.submitter?.closest?.('[data-coin-action]');
    submitCoinAdmin(b ? b.dataset.coinAction : action);
  });
  $('#coin-admin-search').addEventListener('input', (e) => {
    clearTimeout(coinSearchTimer);
    coinSearchTimer = setTimeout(() => loadCoinAdmin(e.target.value.trim()), 250);
  });
  $('#coin-admin-list').addEventListener('click', (e) => {
    const row = e.target.closest('[data-coin-user]');
    if (!row) return;
    $('#coin-admin-user').value = '@' + row.dataset.coinUser;
    $('#coin-admin-amount').focus();
  });
}

/* ---------- ตั้งค่า ---------- */
function renderSettings() {
  $('#settings-guest').hidden = !!me;
  $('#settings-user').hidden = !me;
  if (!me) return;
  $('#acc-username').textContent = me.username;
  $('#acc-google').hidden = !me.hasGoogle;
  // บัญชี Google ที่ยังไม่มีรหัสผ่าน: ตั้งรหัสใหม่ได้โดยไม่ต้องใส่รหัสเดิม
  const pw = $('#pw-form');
  pw.oldPassword.hidden = !me.hasPassword;
  pw.oldPassword.required = me.hasPassword;
  $('#pw-title').textContent = me.hasPassword ? 'เปลี่ยนรหัสผ่าน' : 'ตั้งรหัสผ่าน (ใช้เข้าสู่ระบบด้วยชื่อผู้ใช้ได้ด้วย)';
  $('#user-name').value = me.displayName;
  renderReplyMode();
  $('#level-options').innerHTML = Object.entries(LEVELS).map(([id, lv]) => `
    <button class="level-opt" role="radio" aria-checked="${Number(id) === level()}" data-level="${id}" type="button">
      <span class="ico">${ic(lv.ico)}</span>
      <span><b>ระดับ ${id === '4' ? 'สูงสุด' : id} · ${lv.name}</b><span class="d">${lv.desc}</span></span>
    </button>`).join('');
}

/* ---------- System Prompt (ผู้พัฒนา / ผู้สร้างบัดดี้) ---------- */
let promptData = null;

async function loadPromptPanel() {
  const panel = $('#prompt-panel');
  if (!me) { panel.hidden = true; return; }
  try {
    promptData = await api('/api/prompts');
  } catch {
    promptData = null;
    panel.hidden = true; // ไม่ใช่ผู้พัฒนาหรือผู้สร้าง
    return;
  }
  panel.hidden = false;
  const max = promptData.maxLength;
  $('#prompt-global-box').hidden = !promptData.global;
  $('#prompt-global').maxLength = max;
  $('#prompt-buddy').maxLength = max;
  if (promptData.global) $('#prompt-global').value = promptData.global.text;
  const sel = $('#prompt-buddy-select');
  const current = sel.value;
  sel.innerHTML = promptData.buddies.map((b) => `<option value="${esc(b.id)}">${b.emoji || ''} ${esc(b.name)}</option>`).join('');
  if (current && promptData.buddies.some((b) => b.id === current)) sel.value = current;
  showBuddyPrompt();
}

function showBuddyPrompt() {
  const b = promptData?.buddies.find((x) => x.id === $('#prompt-buddy-select').value);
  $('#prompt-buddy').value = b ? b.text : '';
  $('#prompt-preview-text').textContent = 'กดเปิดเพื่อโหลด...';
  $('.prompt-preview').open = false;
  updateCounters();
}

function updateCounters() {
  for (const el of document.querySelectorAll('[data-count-for]')) {
    const ta = document.getElementById(el.dataset.countFor);
    el.textContent = `${ta.value.length.toLocaleString()} / ${(promptData?.maxLength || 0).toLocaleString()}`;
  }
}

async function savePromptText(body, okMsg) {
  try {
    await api('/api/prompts', { method: 'PUT', body });
    toast(okMsg);
    await loadPromptPanel();
  } catch (e) {
    toast(e.message);
  }
}

async function updateMe(patch, okMsg) {
  try {
    const { user } = await api('/api/me', { method: 'PATCH', body: patch });
    setMe({ ...me, ...user });
    toast(okMsg);
  } catch (e) {
    toast(e.message);
    renderSettings();
  }
}

/* ---------- เริ่มทำงาน ---------- */
// ตอนพิมพ์ในช่องข้อความ ซ่อนแถบเมนูล่าง (คีย์บอร์ดบังอยู่แล้ว) ให้มือถือไม่ต้องวาดแถบลอยทับฟอร์มทุกครั้งที่พิมพ์
// ชื่อคลาสต้องเป็น is-typing ไม่ใช่ typing: .typing เป็นสไตล์จุดกำลังพิมพ์ในแชท (inline-flex) ถ้าใส่ที่ body ทั้งหน้าจะเปลี่ยนเลย์เอาต์
const NOT_TYPING = new Set(['checkbox', 'radio', 'file', 'range', 'color', 'button', 'submit', 'reset']);
function isTypingField(el) {
  if (!el) return false;
  if (el.tagName === 'TEXTAREA') return true;
  return el.tagName === 'INPUT' && !NOT_TYPING.has(el.type);
}
function bindTypingMode() {
  document.addEventListener('focusin', (e) => {
    if (isTypingField(e.target)) document.body.classList.add('is-typing');
  });
  document.addEventListener('focusout', () => {
    setTimeout(() => {
      if (!isTypingField(document.activeElement)) document.body.classList.remove('is-typing');
    }, 0);
  });
}

function bindEvents() {
  bindTypingMode();
  bindInsChips();
  $('#prompt-buddy-select').addEventListener('change', showBuddyPrompt);
  $('#prompt-global').addEventListener('input', updateCounters);
  $('#prompt-buddy').addEventListener('input', updateCounters);
  $('#save-global').addEventListener('click', () =>
    savePromptText({ scope: 'global', text: $('#prompt-global').value }, 'บันทึก Prompt หลักแล้ว'));
  $('#save-buddy-prompt').addEventListener('click', () =>
    savePromptText({ scope: 'buddy', buddyId: $('#prompt-buddy-select').value, text: $('#prompt-buddy').value }, 'บันทึก Prompt ของบัดดี้แล้ว'));
  $('.prompt-preview').addEventListener('toggle', async (e) => {
    if (!e.target.open) return;
    const pre = $('#prompt-preview-text');
    pre.textContent = 'กำลังโหลด...';
    try {
      const { prompt } = await api(`/api/prompts/preview?buddyId=${encodeURIComponent($('#prompt-buddy-select').value)}`);
      pre.textContent = prompt;
    } catch (err) {
      pre.textContent = err.message;
    }
  });
  bindNewFeatures();
  $('#lab-new').addEventListener('click', () => openEditor());
  $('#lab-list').addEventListener('click', (e) => {
    const c = e.target.closest('[data-edit]');
    if (c) openEditor(c.dataset.edit);
  });
  $('#editor-back').addEventListener('click', () => show('lab'));
  $('#lab-form').addEventListener('submit', saveBuddy);
  $('#lab-form').addEventListener('click', (e) => {
    const b = e.target.closest('[data-status-preset]');
    if (b) $('#f-statusLine').value = b.dataset.statusPreset;
  });
  $('#lab-form').addEventListener('input', (e) => {
    if (e.target.dataset.caption !== undefined) labImages[Number(e.target.dataset.caption)].caption = e.target.value;
    else queueLabCounter(e.target.name);
  });
  $('#lab-gallery').addEventListener('click', (e) => {
    const star = e.target.closest('[data-star]');
    const rm = e.target.closest('[data-remove]');
    if (star) labAvatar = labImages[Number(star.dataset.star)].image;
    if (rm) {
      const [gone] = labImages.splice(Number(rm.dataset.remove), 1);
      if (gone.image === labAvatar) labAvatar = null;
    }
    if (star || rm) renderLabImages();
  });
  $('#add-image').addEventListener('change', async (e) => { await addImages(e.target.files); e.target.value = ''; });
  $('#add-bg').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      const up = await uploadImage(file, 1280, { kind: 'bg', busy: 'กำลังอัปโหลดพื้นหลัง…' });
      if (!up) return;
      labBg = up;
      renderLabImages();
    } catch (err) {
      toast(err.message);
    }
  });
  $('#remove-bg').addEventListener('click', () => { labBg = null; renderLabImages(); });
  $('#lab-delete').addEventListener('click', removeBuddy);
  $('#bm-edit').addEventListener('click', (e) => openEditor(e.currentTarget.dataset.id));
  $('#bm-report').addEventListener('click', (e) => reportBuddy(e.currentTarget.dataset.id));
  $('#pending-list').addEventListener('click', (e) => {
    const b = e.target.closest('[data-pend]');
    if (b) decidePending(b);
  });
  $('#reports-list').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-set-status]');
    if (!b) return;
    try {
      await api(`/api/admin/buddies/${b.dataset.id}/status`, { method: 'POST', body: { status: b.dataset.setStatus } });
      toast(b.dataset.setStatus === 'hidden' ? 'ซ่อนบัดดี้แล้ว' : 'คืนสถานะบัดดี้แล้ว');
      loadReports();
      refreshBuddies();
    } catch (err) {
      toast(err.message);
    }
  });
  $('#bottom-nav').addEventListener('click', (e) => {
    const b = e.target.closest('[data-nav]');
    if (b) show(b.dataset.nav);
  });
  $('#user-chip').addEventListener('click', () => (me ? show('profile') : openAuth('login')));
  // หน้าโปรไฟล์: ปุ่มตั้งค่าเล็กๆ มุมขวาบน + ปุ่มต่างๆ ในหน้า
  $('#open-settings').addEventListener('click', () => show('settings'));
  $('#settings-back').addEventListener('click', () => show('profile'));
  $('#pfp-edit').addEventListener('click', openPfEdit);
  $('#pf-edit-modal').addEventListener('click', (e) => { if (e.target.closest('[data-close-pfedit]')) closePfEdit(); });
  $('#pfp-share').addEventListener('click', () => me && shareLink(`${location.origin}/?user=${encodeURIComponent(me.username)}`, `@${me.username} บน Buddy Chat AI`));
  $('#pfp-lab').addEventListener('click', () => show('lab'));
  $('#pfp-buddies').addEventListener('click', (e) => {
    const b = e.target.closest('[data-buddy]');
    if (b) openMyBuddy(b.dataset.buddy);
  });
  $('#pfp-bonds').addEventListener('click', (e) => {
    const b = e.target.closest('[data-open-buddy]');
    if (!b) return;
    if (!buddies.some((x) => x.id === b.dataset.openBuddy)) return toast('บัดดี้ตัวนี้เปิดดูไม่ได้');
    openBuddy(b.dataset.openBuddy);
  });
  $('#pfp-coins').addEventListener('click', (e) => {
    if (e.target.closest('[data-pfp-checkin]')) openCheckin();
    else if (e.target.closest('[data-pfp-history]')) openCoinHistory('all');
  });
  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-open-auth]')) openAuth('login');
    if (e.target.closest('[data-close-auth]')) closeAuth();
  });
  document.querySelectorAll('[data-tab]').forEach((t) => t.addEventListener('click', () => setAuthMode(t.dataset.tab)));
  $('#auth-form').addEventListener('submit', submitAuth);

  $('#search').addEventListener('input', () => { renderGrid(); searchUsersSoon(); });
  $('#user-results').addEventListener('click', (e) => {
    const b = e.target.closest('[data-profile]');
    if (b) openProfile(b.dataset.profile);
  });
  $('#sort-tabs').addEventListener('click', (e) => {
    if (e.target.closest('[data-board]')) return openBoard();
    const t = e.target.closest('[data-sort]');
    if (!t) return;
    sortMode = t.dataset.sort;
    document.querySelectorAll('#sort-tabs [data-sort]').forEach((x) => x.classList.toggle('active', x === t));
    renderGrid({ animate: true });
  });
  $('#bm-share').addEventListener('click', (e) => shareBuddy(e.currentTarget.dataset.id));
  $('#buddy-grid').addEventListener('click', (e) => {
    const c = e.target.closest('[data-buddy]');
    if (c) openBuddy(c.dataset.buddy);
  });
  $('#chat-list').addEventListener('click', (e) => {
    const r = e.target.closest('[data-open]');
    if (r) openChat(r.dataset.open);
  });
  $('#buddy-modal').addEventListener('click', (e) => {
    if (e.target.closest('[data-close]')) return closeModal();
    const t = e.target.closest('[data-like],[data-star],[data-review-submit],[data-review-del],[data-review-report],[data-profile]');
    if (!t) return;
    if (t.dataset.like) toggleLike(t.dataset.like);
    else if (t.dataset.star) { reviewState.pick = Number(t.dataset.star); document.querySelectorAll('[data-star]').forEach((s) => s.classList.toggle('on', Number(s.dataset.star) <= reviewState.pick)); }
    else if (t.dataset.reviewSubmit !== undefined) submitReview();
    else if (t.dataset.reviewDel) deleteReview(t.dataset.reviewDel);
    else if (t.dataset.reviewReport) reportReview(t.dataset.reviewReport);
    else if (t.dataset.profile) openProfile(t.dataset.profile);
  });
  $('#pf-save').addEventListener('click', saveMyProfile);
  $('#pf-view').addEventListener('click', () => me && openProfile(me.username));
  $('#review-reports-list').addEventListener('click', async (e) => {
    const t = e.target.closest('[data-review-restore],[data-review-admin-del]');
    if (!t) return;
    try {
      if (t.dataset.reviewRestore) await api(`/api/reviews/${t.dataset.reviewRestore}/restore`, { method: 'POST', body: {} });
      else if (confirm('ลบรีวิวนี้ถาวร?')) await api(`/api/reviews/${t.dataset.reviewAdminDel}`, { method: 'DELETE' });
      else return;
      toast('เรียบร้อย');
      loadReports();
    } catch (err) {
      toast(err.message);
    }
  });
  $('#bm-start').addEventListener('click', (e) => startNewChat(e.currentTarget.dataset.id));
  $('#bm-continue').addEventListener('click', (e) => {
    const id = e.currentTarget.dataset.chat;
    if (currentView === 'chat' && current?.chat.id === id) return closeModal();
    openChat(id);
  });
  $('#chat-back').addEventListener('click', () => show('chats'));
  $('#chat-info').addEventListener('click', () => openBuddy(current.buddy.id));
  $('#chat-bond').addEventListener('click', showBondInfo);
  $('#coin-chip').addEventListener('click', openCheckin);
  bindCoinAdmin();
  $('#chat-gift').addEventListener('click', openGifts);
  $('#chat-threads').addEventListener('click', openThreads);
  $('#chat-arcade').addEventListener('click', openArcade);
  bindDream();
  $('#info-body').addEventListener('click', (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    if (t.id === 'do-checkin') doCheckin();
    else if (t.dataset.openInvite !== undefined) openInvitePanel();
    else if (t.id === 'watch-ad') watchAd();
    else if (t.dataset.gift) sendGift(t.dataset.gift);
    else if (t.dataset.profile) openProfile(t.dataset.profile);
    else if (t.dataset.threadOpen) {
      $('#info-modal').hidden = true;
      if (t.dataset.threadOpen !== current?.chat.id) openChat(t.dataset.threadOpen);
    } else if (t.dataset.threadNew !== undefined) { $('#info-modal').hidden = true; startNewChat(current.buddy.id); }
    else if (t.dataset.threadDel) deleteThread(t.dataset.threadDel);
    else if (t.dataset.memoryOpen !== undefined) openMemory();
    else if (t.dataset.memoryForget !== undefined) forgetMemory(t.dataset.memoryForget);
    else if (t.dataset.memoryForgetAll !== undefined) forgetMemory('');
    else if (t.dataset.openBuddy) {
      if (!buddies.some((b) => b.id === t.dataset.openBuddy)) return toast('บัดดี้ตัวนี้เปิดดูไม่ได้');
      $('#info-modal').hidden = true;
      openBuddy(t.dataset.openBuddy);
    } else if (t.dataset.shareProfile) shareLink(`${location.origin}/?user=${encodeURIComponent(t.dataset.shareProfile)}`, `@${t.dataset.shareProfile} บน Buddy Chat AI`);
    else if (t.dataset.editProfile !== undefined) { $('#info-modal').hidden = true; closeModal(); show('profile'); openPfEdit(); }
    else if (t.dataset.resume) resumeGame(t.dataset.resume);
    else if (t.dataset.gsend) {
      const v = $(`#${t.dataset.from}`)?.value.trim();
      if (!v) return toast('พิมพ์ก่อนนะ');
      playTurn({ [t.dataset.gsend]: v });
    } else if (t.dataset.start) startPaidGame(t.dataset.start);
    else if (t.dataset.dream) startDream(t.dataset.dream);
    else if (t.dataset.dreamOpen) {
      if (gameSession?.id === t.dataset.dreamOpen) openDreamSession(gameSession);
    }
    else if (t.dataset.together) runGame(() => api('/api/arcade/start', { method: 'POST', body: { buddyId: current.buddy.id, game: 'together', activity: t.dataset.together } }));
    else if (t.dataset.gplay) playTurn(JSON.parse(t.dataset.gplay));
    else if (t.dataset.ask !== undefined) {
      const q = $('#mystery-q').value.trim();
      if (q) playTurn({ ask: q });
    } else if (t.dataset.sendLetter !== undefined) {
      const letter = $('#letter-text').value.trim();
      if (letter.length < 5) return toast('เขียนจดหมายอย่างน้อยสักหน่อยนะ');
      runGame(() => api('/api/arcade/start', { method: 'POST', body: { buddyId: current.buddy.id, game: 'letter', letter } }));
    }
    else if (t.dataset.game === 'rps') showRps();
    else if (t.dataset.game === 'quiz') showQuiz();
    else if (t.dataset.rps) playRps(t.dataset.rps);
    else if (t.dataset.quiz !== undefined) answerQuiz(t);
  });
  $('#info-body').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.id === 'mystery-q') { e.preventDefault(); document.querySelector('[data-ask]')?.click(); }
    if (e.key === 'Enter' && e.target.matches('input[data-enter]') && !e.isComposing) { e.preventDefault(); e.target.nextElementSibling?.click(); }
  });
  $('#info-modal').addEventListener('click', (e) => {
    if (e.target.closest('[data-close-info]') || e.target === e.currentTarget) $('#info-modal').hidden = true;
  });
  $('#composer').addEventListener('submit', sendMessage);
  bindUiPack();
  $('#insert-action').addEventListener('click', insertAction);
  $('#input').addEventListener('input', autosize);
  $('#input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && matchMedia('(pointer: fine)').matches) sendMessage(e);
  });
  $('#insert-emph').addEventListener('click', insertEmphasis);
  $('#chat-messages').addEventListener('click', (e) => {
    if (picking) {
      const row = e.target.closest('[data-pick]');
      if (row) { e.preventDefault(); togglePick(row); }
      return;
    }
    if (e.target.closest('[data-buddy-preview]')) { if (current) openBuddy(current.buddy.id); return; }
    if (e.target.closest('[data-edit-cancel]')) { editingMsg = -1; renderMessages(); return; }
    if (e.target.closest('[data-edit-resend]')) { saveEdit(true); return; }
    if (e.target.closest('[data-edit-form]')) return;
    const b = e.target.closest('[data-act]');
    if (b) {
      if (b.dataset.act === 'edit') { editingMsg = Number(b.dataset.i); selectedMsg = -1; renderMessages(); return; }
      if (b.dataset.act === 'retry') { regenerate(); return; }
      if (b.dataset.act === 'continue') { continueStory(); return; }
      regenerate(b.dataset.style || 'again');
      return;
    }
  });
  bindLongPress();
  $('#select-cancel').addEventListener('click', () => stopPicking());
  $('#select-delete').addEventListener('click', deletePicked);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && picking) stopPicking(); });
  $('#chat-messages').addEventListener('submit', (e) => {
    if (!e.target.matches('[data-edit-form]')) return;
    e.preventDefault();
    saveEdit(false);
  });
  $('#chat-messages').addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && editingMsg >= 0) { editingMsg = -1; renderMessages(); }
  });

  $('#user-name').addEventListener('change', (e) => {
    const v = e.target.value.replace(/[{}<>]/g, '').trim();
    if (!v) { e.target.value = me.displayName; return; }
    updateMe({ displayName: v }, 'บันทึกชื่อแล้ว');
  });
  $('#reply-mode').addEventListener('click', (e) => {
    const o = e.target.closest('[data-reply-mode]');
    if (!o || o.dataset.replyMode === replyMode()) return;
    local.replyMode = o.dataset.replyMode;
    saveLocal();
    renderReplyMode();
    toast(`เลือก "${REPLY_MODES[replyMode()].name}" แล้ว`);
  });
  $('#level-options').addEventListener('click', (e) => {
    const o = e.target.closest('[data-level]');
    if (!o) return;
    const lv = Number(o.dataset.level);
    updateMe({ level: lv }, `เปลี่ยนเป็นระดับ ${LEVELS[lv].name}`);
  });
  $('#pw-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.currentTarget;
    try {
      await api('/api/me/password', { method: 'POST', body: { oldPassword: f.oldPassword.value, newPassword: f.newPassword.value } });
      f.reset();
      setMe(null);
      chats = [];
      show('home');
      toast('เปลี่ยนรหัสผ่านแล้ว กรุณาเข้าสู่ระบบใหม่');
      openAuth('login');
    } catch (err) {
      toast(err.message);
    }
  });
  $('#logout').addEventListener('click', () => doLogout(false));
  $('#logout-all').addEventListener('click', () => doLogout(true));
  $('#acc-add').addEventListener('click', addAccount);
  document.addEventListener('click', (e) => {
    const sw = e.target.closest('[data-acc-switch]');
    if (sw) { closeAuth(); switchAccount(sw.dataset.accSwitch); return; }
    const rm = e.target.closest('[data-acc-remove]');
    if (rm) removeSavedAccount(rm.dataset.accRemove);
  });
  // โปรไฟล์: ตกแต่ง
  $('#pf-avatar-btn').addEventListener('click', () => $('#pf-avatar-file').click());
  $('#pf-avatar-file').addEventListener('change', uploadAvatar);
  $('#pf-avatar-clear').addEventListener('click', () => { pfDraft.avatar = ''; pfDraft.avatarUrl = null; renderPfEditor(); });
  $('#pf-cover-btn').addEventListener('click', () => $('#pf-cover-file').click());
  $('#pf-cover-file').addEventListener('change', uploadCover);
  $('#pf-cover-clear').addEventListener('click', () => { pfDraft.cover = ''; pfDraft.coverUrl = null; renderPfEditor(); });
  for (const [box, key] of [['#pf-colors', 'color'], ['#pf-banners', 'banner'], ['#pf-frames', 'frame']]) {
    $(box).addEventListener('click', (e) => {
      const o = e.target.closest('[data-pf]');
      if (!o) return;
      pfDraft[key] = o.dataset.pf;
      renderPfEditor();
    });
  }
  for (const id of ['#pf-name', '#pf-emoji', '#pf-username', '#pf-pronouns', '#pf-status', '#pf-interests', '#pf-bio']) $(id).addEventListener('input', renderPfPreview);
  for (const id of ['#pf-fav', '#pf-bonds']) $(id).addEventListener('change', renderPfPreview);

  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-persona-use],[data-persona-edit],[data-persona-new],[data-persona-del]');
    if (t) personaAction(t);
  });
  document.addEventListener('submit', (e) => {
    if (e.target.id !== 'persona-form') return;
    e.preventDefault();
    savePersona(e.target);
  });
  $('#persona-chip').addEventListener('click', openPersonaSwitcher);
  $('#ann-banners').addEventListener('click', (e) => {
    const b = e.target.closest('[data-ann-hide]');
    if (!b) return;
    local.annHidden = [...(local.annHidden || []), b.dataset.annHide].slice(-50);
    saveLocal();
    renderAnnBanners();
  });
  $('#ann-form').addEventListener('input', renderAnnPreview);
  $('#ann-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const d = annFormData();
    if (!confirm(`ประกาศ "${d.title}" ให้ทุกคนบนเว็บเห็นเลยไหม?`)) return;
    try {
      const { announcement } = await api('/api/admin/announcements', { method: 'POST', body: d });
      // คนประกาศไม่ต้องเห็นหน้าต่างเด้งของตัวเอง
      local.annSeen = [...(local.annSeen || []), announcement.id].slice(-50);
      saveLocal();
      e.target.reset();
      toast('ประกาศแล้ว ทุกคนจะเห็นภายในไม่กี่นาที');
      loadAnnAdmin();
      loadAnnouncements();
    } catch (err) { toast(err.message); }
  });
  $('#ann-list').addEventListener('click', async (e) => {
    const end = e.target.closest('[data-ann-end]');
    const del = e.target.closest('[data-ann-del]');
    try {
      if (end) await api(`/api/admin/announcements/${end.dataset.annEnd}`, { method: 'POST', body: { active: false } });
      else if (del) {
        if (!confirm('ลบประกาศนี้ถาวร?')) return;
        await api(`/api/admin/announcements/${del.dataset.annDel}`, { method: 'DELETE' });
      } else return;
      loadAnnAdmin();
      loadAnnouncements();
    } catch (err) { toast(err.message); }
  });

  $('#gate-ok').addEventListener('click', () => {
    local.seenGate = true;
    saveLocal();
    $('#gate').hidden = true;
    if (pendingBuddy) { openBuddy(pendingBuddy); pendingBuddy = null; }
    if (pendingProfile) { openProfile(pendingProfile); pendingProfile = null; }
    showAnnPopup();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (!$('#pf-edit-modal').hidden && $('#info-modal').hidden) closePfEdit();
    closeModal();
    if (!$('#auth').hidden) closeAuth();
  });
}

/* ---------- หน้าโหลด ---------- */
function waitForImages(root, maxMs) {
  const imgs = [...(root?.querySelectorAll('img') || [])].filter((i) => !i.complete);
  if (!imgs.length) return Promise.resolve();
  return Promise.race([
    Promise.all(imgs.map((i) => new Promise((r) => { i.addEventListener('load', r, { once: true }); i.addEventListener('error', r, { once: true }); }))),
    new Promise((r) => setTimeout(r, maxMs)),
  ]);
}
function hideBoot() {
  if (window.__boot?.failed) return; // style.css ไม่มา: หน้าแจ้งเตือนกำลังโหลดใหม่ให้อยู่
  window.__boot?.done();
  const b = $('#boot');
  if (!b || b.classList.contains('done')) return;
  b.classList.add('done');
  setTimeout(() => b.remove(), 300);
}

/* ---------- ปุ่ม + ---------- */
function toggleTray(open) {
  const tray = $('#plus-tray');
  const on = open ?? tray.hidden;
  tray.hidden = !on;
  $('#plus-btn').setAttribute('aria-expanded', String(on));
  if (on) loadSuggestStatus();
}
function closeTray() {
  const tray = $('#plus-tray');
  if (tray && !tray.hidden) toggleTray(false);
}

/* ---------- คำสั่งลัด ---------- */
let shortcuts = [];
let scExamples = [];
let scMax = 30;
let scEditing = null;

async function loadShortcuts() {
  if (!me) { shortcuts = []; renderShortcutPanel(); return; }
  try {
    const r = await api('/api/shortcuts');
    shortcuts = r.shortcuts || [];
    scExamples = r.examples || [];
    scMax = r.max || 30;
  } catch { shortcuts = []; }
  renderShortcutPanel();
}

const scFill = (text) => fillVars(text, current?.buddy?.name || '{{char}}');

// กดปุ่มคำสั่งลัด: ข้อความต่อท้ายสิ่งที่พิมพ์ไว้ทันที (ไม่ต้องพิมพ์ /)
function useShortcut(sc) {
  if (!sc) return;
  const input = $('#input');
  const add = scFill(sc.text);
  const cur = input.value.replace(/\s+$/, '');
  input.value = cur ? `${cur} ${add}` : add;
  closeTray();
  autosize();
  saveDraft();
  input.focus();
  input.setSelectionRange(input.value.length, input.value.length);
}

function renderQuickShortcuts() {
  const box = $('#qb-shortcuts');
  if (!box) return;
  box.innerHTML = shortcuts.map((s) =>
    `<button class="qb" type="button" data-qb="${s.id}" title="${esc(scFill(s.text))}">${esc(s.name)}</button>`).join('');
}

function openShortcutPicker() {
  closeTray();
  if (!me) return openAuth('login');
  openInfoSheet(
    `${ic('command')}คำสั่งลัด`,
    shortcuts.length
      ? `<div class="sc-pick">${shortcuts.map((s) => `<button type="button" class="sc-chip" data-sc="${s.id}" style="max-width:none"><b>${esc(s.name)}</b><span style="max-width:none;white-space:normal">${esc(scFill(s.text))}</span></button>`).join('')}</div>
         <button class="btn btn-ghost block" type="button" data-sc-manage style="margin-top:12px">จัดการคำสั่งลัด</button>`
      : `<p class="hint">ยังไม่มีคำสั่งลัด สร้างข้อความที่ใช้บ่อยไว้ แล้วกดปุ่มในห้องแชทได้เลย ข้อความจะต่อท้ายสิ่งที่พิมพ์ไว้</p>
         <button class="btn btn-primary block" type="button" data-sc-manage>สร้างคำสั่งลัด</button>`,
  );
}

function manageShortcuts() {
  $('#info-modal').hidden = true;
  show('settings');
  const p = $('#shortcut-panel');
  setTimeout(() => { p.scrollIntoView({ behavior: 'smooth', block: 'start' }); $('#sc-name').focus({ preventScroll: true }); }, 60);
}

function renderShortcutPanel() {
  const list = $('#sc-list');
  if (!list) return;
  list.innerHTML = shortcuts.length
    ? shortcuts.map((s) => `<div class="sc-row"><div><b>${esc(s.name)}</b><p>${esc(s.text)}</p></div>
        <div class="row-btns"><button class="icon-btn" type="button" data-sc-edit="${s.id}" aria-label="แก้ไข ${esc(s.name)}">${ic('pen')}</button>
        <button class="icon-btn danger-text" type="button" data-sc-del="${s.id}" aria-label="ลบ ${esc(s.name)}">${ic('trash')}</button></div></div>`).join('')
    : '<p class="muted" style="margin:0">ยังไม่มีคำสั่งลัด</p>';
  renderQuickShortcuts();
  $('#sc-examples').hidden = shortcuts.length > 0 || !scExamples.length;
  $('#sc-save').textContent = scEditing ? 'บันทึกการแก้ไข' : 'เพิ่มคำสั่งลัด';
  $('#sc-cancel').hidden = !scEditing;
}

async function saveShortcut(e) {
  e.preventDefault();
  const body = { name: $('#sc-name').value, text: $('#sc-text').value };
  try {
    if (scEditing) await api(`/api/shortcuts/${scEditing}`, { method: 'PUT', body });
    else await api('/api/shortcuts', { method: 'POST', body });
    toast(scEditing ? 'แก้คำสั่งลัดแล้ว' : `เพิ่มปุ่ม "${body.name.replace(/^\/+/, '').trim()}" แล้ว`);
    scEditing = null;
    $('#sc-form').reset();
    await loadShortcuts();
  } catch (err) {
    toast(err.message);
  }
}

async function addShortcutExamples() {
  try {
    for (const ex of scExamples) await api('/api/shortcuts', { method: 'POST', body: ex }).catch(() => {});
    await loadShortcuts();
    toast('เพิ่มตัวอย่างแล้ว ลองพิมพ์ / ในช่องแชทดูนะ');
  } catch (err) { toast(err.message); }
}

/* ---------- รายงานปัญหา ---------- */
function openBug() {
  closeTray();
  if (!me) return openAuth('login', openBug);
  $('#bug-error').hidden = true;
  $('#bug-modal').hidden = false;
  $('#bug-text').focus();
}

async function sendBug(e) {
  e.preventDefault();
  const btn = $('#bug-send');
  const body = { text: $('#bug-text').value };
  if ($('#bug-ctx').checked) {
    body.context = {
      view: currentView, buddy: current?.buddy?.id || '', chat: current?.chat?.id || '',
      ua: navigator.userAgent, screen: `${innerWidth}x${innerHeight}`, errors: recentErrors,
    };
  }
  btn.disabled = true;
  try {
    await api('/api/bugs', { method: 'POST', body });
    $('#bug-modal').hidden = true;
    $('#bug-text').value = '';
    toast('ส่งรายงานแล้ว ขอบคุณที่ช่วยกันนะ');
  } catch (err) {
    $('#bug-error').textContent = err.message;
    $('#bug-error').hidden = false;
  } finally {
    btn.disabled = false;
  }
}

async function loadBugs() {
  if (!me?.isAdmin) return;
  try { renderBugs((await api('/api/admin/bugs')).bugs); } catch (e) { $('#bug-list').textContent = e.message; }
}

function renderBugs(list) {
  const open = list.filter((b) => b.status === 'open').length;
  $('#bug-count').textContent = open ? `(${open})` : '';
  $('#bug-list').innerHTML = list.length
    ? list.map((b) => {
      const c = b.context || {};
      const ctx = [c.view && `หน้า ${c.view}`, c.buddy && `บัดดี้ ${c.buddy}`, c.screen, c.ua].filter(Boolean).join(' · ');
      return `<div class="report-row bug-row ${b.status}">
        @${esc(b.username || '?')} · ${new Date(b.createdAt).toLocaleString('th-TH')} ${b.status === 'done' ? '· แก้แล้ว' : ''}
        <div style="white-space:pre-wrap">${c.kind === 'message' ? '<b>รายงานข้อความ AI:</b> ' : ''}${esc(b.text)}</div>
        ${c.message ? `<div class="ctx" style="white-space:pre-wrap">“${esc(c.message)}”</div>` : ''}
        ${ctx ? `<div class="ctx">${esc(ctx)}</div>` : ''}
        ${(c.errors || []).length ? `<div class="ctx">error: ${esc(c.errors.join(' | '))}</div>` : ''}
        <div class="row-btns">
          <button class="btn btn-ghost" type="button" data-bug="${b.id}" data-bug-status="${b.status === 'open' ? 'done' : 'open'}">${b.status === 'open' ? 'ทำเครื่องหมายว่าแก้แล้ว' : 'เปิดใหม่'}</button>
          <button class="btn btn-ghost danger-text" type="button" data-bug="${b.id}" data-bug-del>ลบ</button>
        </div></div>`;
    }).join('')
    : '<p class="muted" style="margin:0">ยังไม่มีรายงานปัญหา</p>';
}

/* ---------- บัตรประจำตัวบัดดี้ ---------- */
function buddyIdNumber(id) {
  const hex = String(id).replace(/^b_/, '');
  const digits = [...hex].map((c) => parseInt(c, 16) % 10).join('').slice(0, 12);
  return `BD-${digits.slice(0, 4)}-${digits.slice(4, 8)}-${digits.slice(8, 12)}`;
}

function showIdCard(b, status) {
  const today = new Date().toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' });
  $('#idcard-stage').innerHTML = `<div class="idcard-tilt" id="idcard-tilt"><div class="idcard">
    <div class="idc-head"><img src="logo-128.webp" alt=""><b>บัตรประจำตัวบัดดี้</b><small>BUDDY ID</small></div>
    <div class="idc-holo"></div>
    <div class="idc-body">
      <div class="idc-photo">${portrait(b, 'idc')}</div>
      <div class="idc-info">
        <div class="idc-name">${esc(b.name)}</div>
        <span><i>เพศ / อายุ</i>${esc(b.gender || '-')} · ${esc(String(b.age ?? '-'))} ปี</span>
        <span><i>อาชีพ</i>${esc(b.job || '-')}</span>
        <span><i>ผู้ปั้น</i>@${esc(me?.username || '')}</span>
        <span><i>ออกบัตร</i>${esc(today)}</span>
        <span><i>เลขบัตร</i><b class="idc-no">${buddyIdNumber(b.id)}</b></span>
      </div>
    </div>
    <div class="idc-foot"><div class="idc-bar"></div><div class="idc-stamp">${status === 'pending' ? 'รอตรวจ' : 'ปั้นสำเร็จ'}</div></div>
  </div></div>`;
  const note = $('#idcard-note');
  note.hidden = status !== 'pending';
  note.textContent = 'บัดดี้ตัวนี้รอแอดมินตรวจก่อนขึ้นลานบัดดี้ ระหว่างนี้คุยเองได้เลย';
  $('#idcard-open').dataset.id = b.id;
  $('#idcard-modal').hidden = false;
  // ประกายระยิบระยับรอบบัตร
  const card = $('#idcard-stage .idcard');
  for (let i = 0; i < 9; i++) {
    const s = document.createElement('span');
    s.className = 'idc-spark';
    s.style.left = `${Math.random() * 100}%`;
    s.style.top = `${Math.random() * 100}%`;
    s.style.animationDelay = `${0.9 + Math.random() * 0.8}s`;
    card.appendChild(s);
  }
  if (navigator.vibrate) navigator.vibrate([12, 60, 18]);
}

function tiltIdCard(e) {
  const t = $('#idcard-tilt');
  if (!t) return;
  const r = t.getBoundingClientRect();
  const x = ((e.clientX - r.left) / r.width - 0.5) * 2;
  const y = ((e.clientY - r.top) / r.height - 0.5) * 2;
  t.style.setProperty('--ry', `${Math.max(-1, Math.min(1, x)) * 14}deg`);
  t.style.setProperty('--rx', `${Math.max(-1, Math.min(1, -y)) * 12}deg`);
}

function closeIdCard() { $('#idcard-modal').hidden = true; }

/* ---------- ช่วยคิดคำตอบ (3 แบบ) ---------- */
let suggestInfo = null;
const suggestLabel = (s) => (s && s.freeLeft > 0 ? `${s.amazing ? 'Amazing · ' : ''}ฟรี ${s.freeLeft}/${s.freePerDay}` : `${s?.cost ?? 10} เหรียญ`);

async function loadSuggestStatus() {
  if (!current || !me) return;
  try {
    suggestInfo = await api(`/api/chats/${current.chat.id}/suggest`);
    $('#suggest-cost').textContent = suggestLabel(suggestInfo);
  } catch {}
}

function hideReplyOpts() { const b = $('#reply-opts'); if (b) { b.hidden = true; b.innerHTML = ''; } }

async function askSuggest() {
  closeTray();
  if (!current) return;
  if (!suggestInfo) await loadSuggestStatus();
  const paid = !(suggestInfo?.freeLeft > 0);
  if (paid && !confirm(`ใช้ ${suggestInfo?.cost ?? 10} เหรียญ ให้ AI ช่วยคิดคำตอบ 3 แบบ?`)) return;
  const box = $('#reply-opts');
  box.innerHTML = `<div class="reply-head">${ic('spark')}กำลังคิดคำตอบให้…</div><div class="reply-skel"></div><div class="reply-skel"></div><div class="reply-skel"></div>`;
  box.hidden = false;
  try {
    const r = await api(`/api/chats/${current.chat.id}/suggest`, { method: 'POST' });
    suggestInfo = r.status;
    $('#suggest-cost').textContent = suggestLabel(suggestInfo);
    if (r.wallet) setWallet(r.wallet);
    const note = r.charged ? `ใช้ไป ${r.charged} เหรียญ` : `ฟรี เหลือ ${r.status.freeLeft} ครั้งวันนี้`;
    box.innerHTML = `<div class="reply-head">${ic('spark')}แตะเพื่อใส่ในช่องพิมพ์ · ${esc(note)}
        <button class="icon-btn" type="button" data-reply-close aria-label="ปิด">${ic('close')}</button></div>
      ${r.options.map((o, i) => `<button class="reply-opt" type="button" data-reply="${i}">${o.tone ? `<span class="tone">${esc(o.tone)}</span>` : ''}<span>${rich(o.text, true)}</span></button>`).join('')}`;
    box.dataset.opts = JSON.stringify(r.options.map((o) => o.text));
  } catch (e) {
    hideReplyOpts();
    toast(e.message);
  }
}

function pickReply(i) {
  const list = JSON.parse($('#reply-opts').dataset.opts || '[]');
  if (!list[i]) return;
  const input = $('#input');
  input.value = list[i];
  hideReplyOpts();
  autosize();
  input.focus();
  input.setSelectionRange(input.value.length, input.value.length);
}

/* ---------- กระเป๋าตังค์บัดดี้ ---------- */
let walletData = null;
const baht = (n) => `฿${Number(n || 0).toLocaleString('th-TH')}`;

function walletCard(p) {
  return `<div class="wcard">
    <div class="wbal"><small>ยอดเงินคงเหลือ</small><b>${baht(p.balance)}</b><span>ส่องเมื่อ ${new Date(p.createdAt).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' })}</span></div>
    ${p.note ? `<p class="wnote">"${esc(p.note)}"</p>` : ''}
    <ul class="wtx">${(p.items || []).map((x) => `<li class="${x.dir}">
      <span class="wdir">${x.dir === 'in' ? '+' : '−'}</span>
      <div><b>${x.dir === 'in' ? 'รับจาก' : 'โอนให้'} ${esc(x.who)}</b><small>${esc([x.memo, x.when].filter(Boolean).join(' · '))}</small></div>
      <em>${x.dir === 'in' ? '+' : '−'}${baht(x.amount)}</em></li>`).join('')}</ul>
  </div>`;
}

const peekLabel = () => (walletData.freeLeft > 0 ? `Amazing ฟรี เหลือ ${walletData.freeLeft} ครั้งวันนี้` : `${walletData.cost} เหรียญ`);

function renderWalletSheet(showId) {
  const name = esc(current.buddy.name);
  const h = walletData.history;
  const shown = h.find((x) => x.id === showId) || h[0];
  const body = shown
    ? `${walletCard(shown)}
       <button class="btn btn-primary block" type="button" data-wallet-peek style="margin-top:12px">${ic('eye')}ส่องใหม่ (${peekLabel()})</button>
       ${h.length > 1 ? `<div class="field-label" style="margin-top:14px">${ic('history')}ประวัติการส่อง <small>(ดูย้อนหลังฟรี)</small></div>
         <div class="whist">${h.map((x) => `<button type="button" data-wallet-show="${x.id}" class="${x.id === shown.id ? 'on' : ''}">
           <span>${new Date(x.createdAt).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' })}</span><b>${baht(x.balance)}</b></button>`).join('')}</div>` : ''}`
    : `<p class="hint">อยากรู้ไหมว่า ${name} มีเงินเก็บเท่าไหร่ โอนให้ใครบ้าง? ส่องได้เลย ทุกครั้งที่ส่องจะเก็บไว้ให้ดูย้อนหลังฟรี</p>
       <button class="btn btn-primary block" type="button" data-wallet-peek>${ic('eye')}ส่องกระเป๋า (${peekLabel()})</button>`;
  openInfoSheet(`${ic('wallet')}กระเป๋าตังค์ของ ${name}`, `${body}<p class="wfine" style="margin-top:10px">ข้อมูลทั้งหมดเป็นเรื่องแต่งของตัวละคร ไม่ใช่เงินจริง</p>`);
}

async function openBuddyWallet() {
  closeTray();
  if (!current) return;
  openInfoSheet(`${ic('wallet')}กระเป๋าตังค์ของ ${esc(current.buddy.name)}`, '<div class="reply-skel"></div><div class="reply-skel" style="margin-top:8px"></div>');
  try {
    walletData = await api(`/api/chats/${current.chat.id}/wallet`);
    renderWalletSheet();
  } catch (e) {
    $('#info-modal').hidden = true;
    toast(e.message);
  }
}

async function peekBuddyWallet(btn) {
  if (!(walletData.freeLeft > 0) && !confirm(`ใช้ ${walletData.cost} เหรียญ ส่องกระเป๋าตังค์ของ ${current.buddy.name}?`)) return;
  btn.disabled = true;
  btn.innerHTML = `${ic('eye')}กำลังส่อง…`;
  try {
    const r = await api(`/api/chats/${current.chat.id}/wallet`, { method: 'POST' });
    if (r.wallet) setWallet(r.wallet);
    walletData.history.unshift(r.peek);
    if (r.status) Object.assign(walletData, r.status);
    renderWalletSheet(r.peek.id);
  } catch (e) {
    toast(e.message);
    btn.disabled = false;
    btn.innerHTML = `${ic('eye')}ลองอีกครั้ง`;
  }
}

/* ---------- เติมเหรียญผ่านพร้อมเพย์ + สิทธิ์ Amazing ---------- */
let topupData = null;
let topupPick = '';
const thb = (n) => Number(n).toLocaleString('th-TH', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
const TOPUP_STATUS = { pending: 'รอโอน', review: 'รอแอดมินตรวจ', paid: 'เติมแล้ว', rejected: 'ไม่ผ่าน', expired: 'ยกเลิก/หมดอายุ' };

function perkList(p, cfg) {
  const items = [
    cfg.premiumModel ? 'บัดดี้ตอบด้วยโมเดล AI ที่ดีขึ้น' : null,
    `ตัวช่วยหาคำตอบฟรี (วันละ ${cfg.perkDaily?.suggest ?? 30} ครั้ง)`,
    `ส่องกระเป๋าตังค์บัดดี้ฟรี (วันละ ${cfg.perkDaily?.peek ?? 20} ครั้ง)`,
    'แท็ก Amazing บนชื่อ',
    'ธีมพิเศษ 4 แบบ',
  ].filter(Boolean);
  return `<div class="perk-box"><b>${ic('spark')}แถมสิทธิ์ Amazing ${p.perkDays} วัน${p.perkDays >= 28 ? ' (2 เท่า)' : ''}</b>
    <ul>${items.map((t) => `<li>${ic('check')}${t}</li>`).join('')}</ul></div>`;
}

async function openTopup() {
  if (!me) return openAuth('login', openTopup);
  if (!topupCfg) return toast('ยังไม่เปิดระบบเติมเหรียญ');
  openInfoSheet(`${ic('coin')}เติมเหรียญบัดดี้`, '<div class="reply-skel"></div><div class="reply-skel" style="margin-top:8px"></div>');
  try {
    let ad;
    [topupData, ad] = await Promise.all([api('/api/topup'), adsCfg ? api('/api/ads/status').catch(() => null) : null]);
    if (ad) adStat = ad;
  } catch (e) {
    $('#info-modal').hidden = true;
    return toast(e.message);
  }
  if (!topupData.enabled) { $('#info-modal').hidden = true; return toast('ยังไม่เปิดระบบเติมเหรียญ'); }
  if (topupData.wallet) { me.wallet = topupData.wallet; renderWallet(); }
  if (topupData.perks) { me.perks = topupData.perks; applyTheme(); }
  if (topupData.pending) return renderTopupOrder(topupData.pending);
  renderTopupPacks();
}

function renderTopupPacks() {
  const d = topupData;
  const perk = d.perks?.active
    ? `<div class="amz-status">${ic('spark')}<div><b>คุณเป็น Amazing</b><small>เหลืออีก ${d.perks.daysLeft} วัน · ซื้อแพ็ก 199 / 349 บาทเพิ่มเพื่อต่ออายุ</small></div></div>
       <div class="field-label">${ic('drop')}ธีมพิเศษ</div>
       <div class="theme-pick" role="radiogroup">${['', ...d.themes].map((t) => `<button type="button" role="radio" aria-checked="${(d.perks.theme || '') === t}" data-theme-pick="${t}" class="tp-${t || 'none'}"><span></span>${t ? THEME_NAMES[t] : 'ปกติ'}</button>`).join('')}</div>`
    : '';
  const cards = d.packs.map((p) => `
    <button type="button" class="pack ${p.perkDays ? 'has-perk' : ''} ${topupPick === p.id ? 'on' : ''}" data-topup-pack="${p.id}" aria-pressed="${topupPick === p.id}">
      <span class="pack-coins">${ic('coin')}<b>${p.coins.toLocaleString()}</b> เหรียญ</span>
      <span class="pack-price">${p.pay !== p.price ? `<s>${thb(p.price)} บาท</s>` : ''}<b>${thb(p.pay)}</b> บาท</span>
      ${p.perkDays ? `<span class="pack-perk">${ic('spark')}Amazing ${p.perkDays} วัน</span>` : ''}
      ${p.modelDays && d.premiumModel ? `<span class="pack-perk model">${ic('bolt')}โมเดลที่ดีขึ้น ${p.modelDays} วัน</span>` : ''}
    </button>`).join('');
  const picked = d.packs.find((p) => p.id === topupPick);
  openInfoSheet(`${ic('coin')}เติมเหรียญบัดดี้ <span class="num">${(me.wallet?.coins ?? 0).toLocaleString()}</span>`, `
    ${perk}
    ${adsCfg && adStat ? adOfferHtml(adStat, 'topup') : ''}
    ${d.firstDiscount ? `<div class="first-deal">${ic('gift')}<b>ซื้อครั้งแรกลด ${d.discountPercent}%</b> ทุกแพ็ก</div>` : ''}
    <div class="pack-grid">${cards}</div>
    ${picked?.perkDays ? perkList(picked, { ...d, perkDaily: d.perkDaily }) : ''}
    ${picked?.modelDays && d.premiumModel ? `<div class="perk-box"><b>${ic('bolt')}แถมโมเดลที่ดีขึ้น ${picked.modelDays} วัน</b>
      <ul><li>${ic('check')}บัดดี้ตอบด้วยโมเดล AI ที่ฉลาดกว่า (ถ้าโมเดลนั้นไม่ว่าง จะใช้โมเดลปกติแทนอัตโนมัติ)</li></ul></div>` : ''}
    ${d.perks?.model && !d.perks?.active && d.premiumModel ? `<div class="amz-status">${ic('bolt')}<div><b>ใช้โมเดลที่ดีขึ้นอยู่</b><small>เหลืออีก ${d.perks.modelDaysLeft} วัน</small></div></div>` : ''}
    <label class="check-row guardian"><input type="checkbox" id="topup-guardian"> <span>ฉันอายุ 18 ปีขึ้นไป หรือ<b>ได้รับอนุญาตจากผู้ปกครอง</b>ให้ซื้อแล้ว</span></label>
    <button class="btn btn-primary block" type="button" data-topup-go ${picked ? '' : 'disabled'}>${ic('arrow-up')}${picked ? `จ่าย ${thb(picked.pay)} บาท ผ่านพร้อมเพย์` : 'เลือกแพ็กก่อน'}</button>
    <p class="wfine">${d.mode === 'auto' ? 'ระบบตรวจสลิปอัตโนมัติ เหรียญเข้าทันทีหลังอัปโหลดสลิป' : 'แอดมินตรวจสลิปแล้วเติมเหรียญให้ (ปกติภายใน 24 ชม.)'}
      · เหรียญใช้ได้ในเว็บนี้เท่านั้น แลกคืนเป็นเงินไม่ได้ · มีปัญหาแจ้งได้ที่ "รายงานปัญหา"</p>
    ${topupHistory()}`);
}

function topupHistory() {
  const list = (topupData.orders || []).filter((o) => o.status !== 'pending');
  if (!list.length) return '';
  return `<div class="field-label" style="margin-top:14px">${ic('history')}ประวัติการเติม</div>
    <div class="topup-hist">${list.map((o) => `<div class="th-row st-${o.status}">
      <span><b>${o.coins.toLocaleString()} เหรียญ</b><small>${new Date(o.createdAt).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' })}${o.note && o.status !== 'paid' ? ` · ${esc(o.note)}` : ''}</small></span>
      <span class="th-amt">${thb(o.amount)} บาท<em>${TOPUP_STATUS[o.status] || o.status}</em></span></div>`).join('')}</div>`;
}

function renderTopupOrder(o) {
  const review = o.status === 'review';
  openInfoSheet(`${ic('coin')}จ่ายผ่านพร้อมเพย์`, review ? `
    <div class="topup-wait">${ic('clock')}<b>ได้รับสลิปแล้ว กำลังรอแอดมินตรวจ</b><small>${esc(o.note || '')}</small></div>
    <button class="btn btn-ghost block" type="button" data-topup-back>${ic('back')}กลับไปหน้าแพ็ก</button>` : `
    <div class="pay-amt"><small>โอนยอดนี้ (ต้องตรงทุกสตางค์)</small><b>${thb(o.amount)} <span>บาท</span></b>
      <em>${o.coins.toLocaleString()} เหรียญ${o.firstDiscount ? ' · ลดครั้งแรก 50%' : ''}</em></div>
    <div class="pay-qr"><img src="/api/topup/orders/${o.id}/qr" alt="QR พร้อมเพย์ ${thb(o.amount)} บาท" width="220" height="220"></div>
    <ol class="pay-steps">
      <li>สแกน QR ด้วยแอปธนาคาร (หรือกด "บันทึก QR" แล้วเลือกรูปในแอปธนาคาร)</li>
      <li>โอนเสร็จแล้ว อัปโหลดรูปสลิปที่นี่ ${topupData?.mode === 'auto' ? 'เหรียญเข้าทันที' : 'แอดมินจะตรวจแล้วเติมให้'}</li>
    </ol>
    <div class="row-btns">
      <button class="btn btn-ghost" type="button" data-qr-save="${o.id}">${ic('save')}บันทึก QR</button>
      <label class="btn btn-primary" id="slip-label">${ic('image')}อัปโหลดสลิป<input type="file" id="slip-file" accept="image/*" hidden></label>
    </div>
    <p class="wfine">ใช้ได้ถึง ${new Date(o.expiresAt).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' })} · สลิป 1 ใบใช้ได้ครั้งเดียว</p>
    ${me?.isAdmin ? `<button class="btn btn-ghost block" type="button" data-topup-testpay="${o.id}">${ic('spark')}ทดสอบจ่าย (แอดมิน · ไม่ใช้เงินจริง)</button>` : ''}
    <button class="btn btn-ghost block danger-text" type="button" data-topup-cancel="${o.id}">ยกเลิกรายการนี้ / เปลี่ยนแพ็ก</button>`);
  $('#info-body').dataset.order = o.id;
}

function renderTopupDone(r) {
  me.wallet = r.wallet || me.wallet;
  if (r.perks) me.perks = r.perks;
  setMe(me);
  const pk = r.perks?.active ? `<p class="hint">${ic('spark')}สิทธิ์ Amazing ใช้ได้อีก ${r.perks.daysLeft} วัน เลือกธีมพิเศษได้ที่หน้าเติมเหรียญ</p>`
    : r.perks?.model && topupCfg?.premiumModel ? `<p class="hint">${ic('bolt')}ใช้โมเดลที่ดีขึ้นได้อีก ${r.perks.modelDaysLeft} วัน</p>` : '';
  openInfoSheet(`${ic('check')}เติมเหรียญสำเร็จ`, `
    <div class="topup-done">${ic('coin')}<b>+${r.order.coins.toLocaleString()}</b><small>ยอดเหรียญตอนนี้ ${(me.wallet?.coins ?? 0).toLocaleString()} เหรียญ</small></div>
    ${pk}
    <button class="btn btn-primary block" type="button" data-topup-back>ตกลง</button>`);
}

// รูปสลิป: ย่อให้ไม่ใหญ่เกินแต่ยังอ่าน QR บนสลิปได้
async function slipDataUrl(file) {
  if (!file.type.startsWith('image/')) throw new Error('เลือกได้เฉพาะรูปสลิป');
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * scale);
  c.height = Math.round(bmp.height * scale);
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(bmp, 0, 0, c.width, c.height);
  for (const q of [0.92, 0.85, 0.75]) {
    const url = c.toDataURL('image/jpeg', q);
    if (url.length * 0.75 < 1.4 * 1024 * 1024) return url;
  }
  throw new Error('รูปสลิปใหญ่เกินไป');
}

async function uploadSlip(input) {
  const file = input.files?.[0];
  input.value = '';
  const id = $('#info-body').dataset.order;
  if (!file || !id) return;
  const label = $('#slip-label');
  label.classList.add('busy');
  toast(topupData?.mode === 'auto' ? 'กำลังตรวจสลิป…' : 'กำลังส่งสลิป…');
  try {
    const r = await api(`/api/topup/orders/${id}/slip`, { method: 'POST', body: { dataUrl: await slipDataUrl(file) }, timeout: 40000 });
    if (r.result === 'paid') return renderTopupDone(r);
    topupData = await api('/api/topup');
    renderTopupOrder(r.order);
  } catch (e) {
    toast(e.message);
  } finally {
    label?.classList.remove('busy');
  }
}

async function saveQr(id) {
  try {
    const img = new Image();
    img.src = `/api/topup/orders/${id}/qr`;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = c.height = 720;
    const g = c.getContext('2d');
    g.fillStyle = '#fff';
    g.fillRect(0, 0, 720, 720);
    g.imageSmoothingEnabled = false;
    g.drawImage(img, 0, 0, 720, 720);
    const a = document.createElement('a');
    a.href = c.toDataURL('image/png');
    a.download = `buddyai-promptpay-${id.slice(0, 6)}.png`;
    a.click();
    toast('บันทึกรูป QR แล้ว เปิดแอปธนาคารแล้วเลือก "สแกนจากรูป"');
  } catch { toast('บันทึก QR ไม่สำเร็จ ลองแคปหน้าจอแทนนะ'); }
}

async function pickTheme(t) {
  try {
    const r = await api('/api/perks/theme', { method: 'POST', body: { theme: t } });
    me.perks = r.perks;
    topupData.perks = r.perks;
    applyTheme();
    renderTopupPacks();
  } catch (e) { toast(e.message); }
}

function handleTopupClick(e) {
  const t = e.target;
  if (t.closest('[data-topup]')) { openTopup(); return true; }
  const pk = t.closest('[data-topup-pack]');
  if (pk) { topupPick = pk.dataset.topupPack; const g = $('#topup-guardian')?.checked; renderTopupPacks(); if (g) $('#topup-guardian').checked = true; return true; }
  if (t.closest('[data-topup-go]')) {
    if (!$('#topup-guardian')?.checked) { toast('ติ๊กยืนยันเรื่องอายุ / ผู้ปกครองก่อนนะ'); return true; }
    const btn = t.closest('[data-topup-go]');
    btn.disabled = true;
    api('/api/topup/orders', { method: 'POST', body: { pack: topupPick, guardian: true } })
      .then((r) => renderTopupOrder(r.order))
      .catch((err) => { toast(err.message); btn.disabled = false; });
    return true;
  }
  const cancel = t.closest('[data-topup-cancel]');
  if (cancel) {
    api(`/api/topup/orders/${cancel.dataset.topupCancel}/cancel`, { method: 'POST' }).catch(() => {}).finally(openTopup);
    return true;
  }
  if (t.closest('[data-topup-back]')) { openTopup(); return true; }
  const tp = t.closest('[data-topup-testpay]');
  if (tp) {
    if (!confirm('ทดสอบจ่ายรายการนี้โดยไม่ใช้เงินจริง? (เหรียญและสิทธิ์จะเข้าเหมือนจ่ายจริง ประวัติจะมีป้าย [ทดสอบ])')) return true;
    tp.disabled = true;
    api(`/api/topup/orders/${tp.dataset.topupTestpay}/test-pay`, { method: 'POST' })
      .then(renderTopupDone)
      .catch((err) => { toast(err.message); tp.disabled = false; });
    return true;
  }
  const q = t.closest('[data-qr-save]');
  if (q) { saveQr(q.dataset.qrSave); return true; }
  const th = t.closest('[data-theme-pick]');
  if (th) { pickTheme(th.dataset.themePick); return true; }
  return false;
}

/* แอดมิน: ตรวจสลิปที่ระบบยืนยันเองไม่ได้ */
let topupAdminTab = 'review';
async function loadTopupAdmin(tab = topupAdminTab) {
  topupAdminTab = tab;
  const box = $('#topup-admin-list');
  if (!box || !me?.isAdmin) return;
  document.querySelectorAll('[data-tadm]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tadm === tab)));
  try {
    const { orders } = await api(`/api/admin/topups?status=${tab}`);
    if (tab === 'review') $('#topup-admin-count').textContent = orders.length ? `(${orders.length})` : '';
    box.innerHTML = orders.length ? orders.map((o) => `<div class="report-row topup-adm">
      <div><b>@${esc(o.username)}</b> · ${o.coins.toLocaleString()} เหรียญ · <b>${thb(o.amount)} บาท</b>${o.firstDiscount ? ' (ลดครั้งแรก)' : ''}
        <small class="muted">${new Date(o.createdAt).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' })}${o.transRef ? ` · อ้างอิง ${esc(o.transRef)}` : ''}${o.note ? ` · ${esc(o.note)}` : ''}</small></div>
      ${o.slip ? `<img class="slip-thumb" src="${esc(o.slip)}" alt="สลิป (แตะเพื่อขยาย)" data-slip-zoom>` : ''}
      ${tab === 'review' ? `<div class="row-btns"><button class="btn btn-primary" type="button" data-tadm-ok="${o.id}">${ic('check')}ยืนยัน เติมเหรียญ</button>
        <button class="btn danger-text" type="button" data-tadm-no="${o.id}">${ic('x-circle')}ปฏิเสธ</button></div>` : ''}
    </div>`).join('') : '<p class="muted small-note">ไม่มีรายการ</p>';
  } catch (e) { box.innerHTML = `<p class="muted small-note">${esc(e.message)}</p>`; }
}

async function decideTopup(id, action) {
  let note = '';
  if (action === 'approve' && !confirm('เช็กในแอปธนาคารแล้วว่าเงินเข้าจริงและยอดตรง?')) return;
  if (action === 'reject') { note = prompt('เหตุผลที่ไม่ผ่าน (ผู้ใช้จะเห็น)', 'สลิปไม่ถูกต้อง'); if (note === null) return; }
  try {
    await api(`/api/admin/topups/${id}`, { method: 'POST', body: { action, note } });
    toast(action === 'approve' ? 'เติมเหรียญให้แล้ว' : 'ปฏิเสธแล้ว');
    loadTopupAdmin();
  } catch (e) { toast(e.message); }
}

async function adminSetPerks(e) {
  e.preventDefault();
  const username = $('#perk-admin-user').value.trim().replace(/^@/, '') || me.username;
  const [kind, n] = $('#perk-admin-days').value.split(':');
  const days = Number(n);
  try {
    const r = await api('/api/admin/perks', { method: 'POST', body: { username, days, kind } });
    toast(kind === 'model'
      ? (r.perks.model ? `@${r.username} ใช้โมเดลที่ดีขึ้นได้ ${r.perks.modelDaysLeft} วัน` : `ยกเลิกโมเดลที่ดีขึ้นของ @${r.username} แล้ว`)
      : r.perks.active ? `@${r.username} เป็น Amazing แล้ว (เหลือ ${r.perks.daysLeft} วัน)` : `ยกเลิกสิทธิ์ Amazing ของ @${r.username} แล้ว`);
    if (r.username === me.username) {
      const { user } = await api('/api/me');
      setMe(user);
    }
  } catch (err) { toast(err.message); }
}

async function adminSlipTest(input) {
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  const box = $('#slip-test-result');
  box.innerHTML = '<div class="reply-skel"></div>';
  try {
    const r = await api('/api/admin/slip-test', { method: 'POST', body: { dataUrl: await slipDataUrl(file) }, timeout: 40000 });
    const row = (k, v) => `<tr><th>${k}</th><td>${v}</td></tr>`;
    const yes = (b) => (b ? 'ตั้งแล้ว' : '<span class="muted">ยังไม่ตั้ง</span>');
    const rc = { ok: '✓ ตรง', no: '✗ ไม่ตรง', unknown: '? ยืนยันไม่ได้' };
    box.innerHTML = `<div class="slip-test ${r.ok && r.receiver === 'ok' ? 'good' : 'warn'}"><b>${esc(r.verdict || '')}</b>
      <table>${row('SLIP_VERIFY_KEY', yes(r.configured))}${row('PROMPTPAY_ID', yes(r.promptpay))}${row('TOPUP_RECEIVER_NAME', yes(r.receiverName))}
      ${r.configured ? row('endpoint', esc(r.url)) + row('HTTP', esc(String(r.httpStatus ?? '-'))) + (r.message ? row('ข้อความ', esc(r.message)) : '') : ''}
      ${r.slip ? row('เลขอ้างอิง', esc(r.slip.transRef || '-')) + row('ยอด', `${esc(String(r.slip.amount))} บาท`)
        + row('เวลาโอน', r.slip.date ? new Date(r.slip.date).toLocaleString('th-TH') : '-')
        + row('ผู้รับ', esc([...r.slip.receiverNames, ...r.slip.receiverAccounts].join(' · ') || '-'))
        + row('ผู้รับตรงไหม', rc[r.receiver] || '-') + row('สลิปเคยใช้แล้ว', r.used ? 'ใช่' : 'ยัง') : ''}</table></div>`;
  } catch (err) {
    box.innerHTML = `<p class="muted small-note">${esc(err.message)}</p>`;
  }
}

function bindTopup() {
  $('#perk-admin-form')?.addEventListener('submit', adminSetPerks);
  document.addEventListener('click', (e) => {
    if (e.target.closest('#info-modal')) return;     // ในชีตจัดการโดย info-modal handler
    if (e.target.closest('[data-topup]')) openTopup();
    const tab = e.target.closest('[data-tadm]');
    if (tab) loadTopupAdmin(tab.dataset.tadm);
    const ok = e.target.closest('[data-tadm-ok]');
    if (ok) decideTopup(ok.dataset.tadmOk, 'approve');
    const z = e.target.closest('[data-slip-zoom]');
    if (z) z.classList.toggle('big');
    const no = e.target.closest('[data-tadm-no]');
    if (no) decideTopup(no.dataset.tadmNo, 'reject');
  });
  document.addEventListener('change', (e) => {
    if (e.target.id === 'slip-file') uploadSlip(e.target);
    if (e.target.id === 'slip-test-file') adminSlipTest(e.target);
  });
}

function bindUiPack() {
  bindTopup();
  $('#tool-suggest').addEventListener('click', askSuggest);
  $('#tool-wallet').addEventListener('click', openBuddyWallet);
  $('#reply-opts').addEventListener('click', (e) => {
    if (e.target.closest('[data-reply-close]')) return hideReplyOpts();
    const b = e.target.closest('[data-reply]');
    if (b) pickReply(Number(b.dataset.reply));
  });
  $('#info-modal').addEventListener('click', (e) => {
    const peek = e.target.closest('[data-wallet-peek]');
    if (peek) return peekBuddyWallet(peek);
    const s = e.target.closest('[data-wallet-show]');
    if (s) renderWalletSheet(s.dataset.walletShow);
  });
  $('#plus-btn').addEventListener('click', (e) => { e.stopPropagation(); toggleTray(); });
  document.addEventListener('click', (e) => {
    if (!e.target.closest('#plus-tray, #plus-btn')) closeTray();
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeTray(); });
  $('#insert-action').addEventListener('click', closeTray);
  $('#insert-emph').addEventListener('click', closeTray);
  $('#tool-shortcuts').addEventListener('click', openShortcutPicker);
  $('#tool-bug').addEventListener('click', openBug);
  $('#input').addEventListener('input', saveDraft);
  $('#quick-row').addEventListener('click', (e) => {
    const b = e.target.closest('[data-qb]');
    if (b) useShortcut(shortcuts.find((s) => s.id === b.dataset.qb));
  });
  initQuickRowScroll();
  $('#qb-manage').addEventListener('click', () => { if (!me) return openAuth('login'); manageShortcuts(); });
  $('#chat-level').addEventListener('click', () => openLevelPicker());
  $('#chat-scroll').addEventListener('scroll', saveScrollSoon, { passive: true });
  // เลื่อนขึ้นใกล้บนสุด: โหลดข้อความเก่าต่อเอง (หรือแตะปุ่มด้านบนก็ได้)
  $('#chat-scroll').addEventListener('scroll', (e) => { if (e.currentTarget.scrollTop < 160) loadOlder(); }, { passive: true });
  $('#chat-messages').addEventListener('click', (e) => { if (e.target.closest('[data-load-older]')) loadOlder(); });
  window.addEventListener('scroll', saveScrollSoon, { passive: true });
  // กลับมาที่แท็บหลังจากหายไปนาน: ดึงแชทล่าสุดให้เอง ไม่ต้องรีเฟรช
  window.addEventListener('offline', checkConn);
  window.addEventListener('online', () => { if (conn.kind) checkConn(); });
  let hiddenAt = 0;
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && conn.kind && conn.kind !== 'fresh') checkConn();
    if (document.hidden) { hiddenAt = Date.now(); return; }
    if (hiddenAt && Date.now() - hiddenAt > 30000 && currentView === 'chat' && current && !sending) refreshCurrentChat();
  });
  $('#info-modal').addEventListener('click', (e) => {
    const lv = e.target.closest('[data-buddy-level]');
    if (lv) return setBuddyLevel(lv.dataset.buddyLevel);
    if (e.target.closest('[data-coin-history]')) return openCoinHistory('all');
    if (handleTopupClick(e)) return;
    const tab = e.target.closest('[data-coin-tab]');
    if (tab) return openCoinHistory(tab.dataset.coinTab);
    if (e.target.closest('[data-coin-more]')) return openCoinHistory(coinTab, true);
    const b = e.target.closest('[data-sc], [data-sc-manage]');
    if (!b) return;
    if (b.dataset.sc) { $('#info-modal').hidden = true; useShortcut(shortcuts.find((s) => s.id === b.dataset.sc)); }
    else manageShortcuts();
  });
  $('#rel-bar').addEventListener('click', showBondInfo);
  $('#sc-form').addEventListener('submit', saveShortcut);
  $('#sc-cancel').addEventListener('click', () => { scEditing = null; $('#sc-form').reset(); renderShortcutPanel(); });
  $('#sc-examples').addEventListener('click', addShortcutExamples);
  $('#sc-list').addEventListener('click', async (e) => {
    const ed = e.target.closest('[data-sc-edit]');
    const del = e.target.closest('[data-sc-del]');
    if (ed) {
      const s = shortcuts.find((x) => x.id === ed.dataset.scEdit);
      scEditing = s.id;
      $('#sc-name').value = s.name;
      $('#sc-text').value = s.text;
      renderShortcutPanel();
      $('#sc-name').focus();
    }
    if (del) {
      const s = shortcuts.find((x) => x.id === del.dataset.scDel);
      if (!confirm(`ลบคำสั่งลัด "${s.name}"?`)) return;
      try { await api(`/api/shortcuts/${s.id}`, { method: 'DELETE' }); await loadShortcuts(); } catch (err) { toast(err.message); }
    }
  });
  $('#open-bug').addEventListener('click', openBug);
  $('#bug-form').addEventListener('submit', sendBug);
  $('#bug-modal').addEventListener('click', (e) => { if (e.target.closest('[data-close-bug]')) $('#bug-modal').hidden = true; });
  $('#bug-list').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-bug]');
    if (!b) return;
    if (b.dataset.bugDel !== undefined && !confirm('ลบรายงานนี้?')) return;
    try {
      const r = b.dataset.bugDel !== undefined
        ? await api(`/api/admin/bugs/${b.dataset.bug}`, { method: 'DELETE' })
        : await api(`/api/admin/bugs/${b.dataset.bug}`, { method: 'POST', body: { status: b.dataset.bugStatus } });
      renderBugs(r.bugs);
    } catch (err) { toast(err.message); }
  });
  $('#idcard-modal').addEventListener('click', (e) => { if (e.target.closest('[data-close-idcard]')) closeIdCard(); });
  $('#idcard-open').addEventListener('click', (e) => { closeIdCard(); openBuddy(e.currentTarget.dataset.id); });
  $('#idcard-stage').addEventListener('pointermove', tiltIdCard);
  $('#idcard-stage').addEventListener('pointerleave', () => { const t = $('#idcard-tilt'); if (t) { t.style.setProperty('--rx', '0deg'); t.style.setProperty('--ry', '0deg'); } });
}

/* ---------- ระดับการคุยแยกตามบัดดี้ ---------- */
let buddyLevels = {};
let levelsLoaded = false;
async function loadBuddyLevels() {
  if (!me) { buddyLevels = {}; levelsLoaded = false; return; }
  try { buddyLevels = (await api('/api/buddy-levels')).levels || {}; levelsLoaded = true; } catch { buddyLevels = {}; }
  renderChatLevel();
}
const levelOf = (buddyId) => buddyLevels[buddyId] || level();

function renderChatLevel() {
  const el = $('#chat-level');
  if (!el) return;
  el.hidden = !me || !current;
  if (el.hidden) return;
  const id = levelOf(current.buddy.id);
  const lv = LEVELS[id];
  el.innerHTML = `${ic(lv.ico)}<b>${lv.name}</b>`;
  el.title = `ระดับการคุยกับ ${current.buddy.name}${buddyLevels[current.buddy.id] ? '' : ' (ค่าเริ่มต้นของบัญชี)'}`;
  document.querySelectorAll('.chat-head [data-level-pill]').forEach((p) => (p.innerHTML = `${ic(lv.ico)}${lv.name}`));
}

function openLevelPicker(first = false) {
  if (!me || !current) return;
  const b = current.buddy;
  const now = levelOf(b.id);
  const own = !!buddyLevels[b.id];
  openInfoSheet(
    `${ic('sliders')}ระดับการคุยกับ ${esc(b.name)}`,
    `<p class="hint">${first ? `เลือกบรรยากาศการคุยกับ ${esc(b.name)} ก่อนเริ่มนะ ` : ''}ตั้งแยกได้ทุกบัดดี้ ไม่กระทบตัวอื่น เปลี่ยนได้ตลอดที่ปุ่มข้าง "เล่นเป็น"</p>
     <div class="level-options">${Object.entries(LEVELS).map(([id, lv]) => `
       <button class="level-opt" role="radio" aria-checked="${own ? Number(id) === now : false}" data-buddy-level="${id}" type="button">
         <span class="ico">${ic(lv.ico)}</span>
         <span><b>ระดับ ${id === '4' ? 'สูงสุด' : id} · ${lv.name}</b><span class="d">${lv.desc}</span></span>
       </button>`).join('')}</div>
     <button class="btn btn-ghost block" type="button" data-buddy-level="default" style="margin-top:10px">
       ใช้ค่าเริ่มต้นของบัญชี (${LEVELS[level()].name})${own ? '' : ' · ตอนนี้ใช้อยู่'}</button>`,
  );
}

async function setBuddyLevel(val) {
  if (!current) return;
  const b = current.buddy;
  try {
    const r = await api(`/api/buddies/${b.id}/level`, { method: 'PUT', body: { level: val === 'default' ? null : Number(val) } });
    if (r.own) buddyLevels[b.id] = r.level; else delete buddyLevels[b.id];
    markLevelAsked(b.id);
    $('#info-modal').hidden = true;
    renderChatLevel();
    toast(`คุยกับ ${b.name} แบบ${LEVELS[levelOf(b.id)].name}`);
  } catch (e) { toast(e.message); }
}

function markLevelAsked(id) {
  const asked = new Set(local.levelAsked || []);
  asked.add(id);
  local.levelAsked = [...asked].slice(-300);
  saveLocal();
}

// เข้าห้องแชทกับบัดดี้ที่ยังไม่เคยเลือกระดับ: ถามก่อนหนึ่งครั้ง
function maybeAskLevel() {
  if (!me || !current || !levelsLoaded) return;
  const id = current.buddy.id;
  if (buddyLevels[id] || (local.levelAsked || []).includes(id)) return;
  markLevelAsked(id);
  openLevelPicker(true);
}

async function refreshCurrentChat() {
  if (!current) return;
  try {
    const { chat, bond } = await api(`/api/chats/${current.chat.id}`, { retries: 1 });
    if (!current || current.chat.id !== chat.id || sending) return;
    const before = lastServerId(current.chat.messages);
    current.chat = mergeChat(current.chat, chat);
    if (bond) { current.bond = bond; renderBond(bond); }
    if (lastServerId(chat.messages) !== before) renderMessages();
  } catch { /* เงียบไว้ */ }
}

/* ---------- ประวัติเหรียญ ---------- */
let coinTab = 'all';
let coinItems = [];
let coinMore = false;
const COIN_TABS = { all: 'ทั้งหมด', in: 'ได้รับ', out: 'ใช้ไป' };

function coinDate(t) {
  const d = new Date(t);
  return d.toLocaleDateString('th-TH', { day: 'numeric', month: 'short' }) + ' ' + d.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });
}

async function openCoinHistory(tab = coinTab, more = false) {
  if (!me) return openAuth('login');
  coinTab = tab;
  try {
    const before = more && coinItems.length ? coinItems[coinItems.length - 1].id : '';
    const r = await api(`/api/wallet/history?kind=${tab}${before ? `&before=${before}` : ''}`);
    coinItems = more ? [...coinItems, ...r.items] : r.items;
    coinMore = r.more;
    if (r.wallet) setWallet(r.wallet);
    openInfoSheet(
      `${ic('history')}ประวัติเหรียญ <span class="num">${(me.wallet?.coins || 0).toLocaleString()}</span>`,
      `<div class="coin-sum"><div class="in"><small>ได้รับทั้งหมด</small><b>+${r.totals.got.toLocaleString()}</b></div>
         <div class="out"><small>ใช้ไปทั้งหมด</small><b>${r.totals.spent ? "-" : ""}${r.totals.spent.toLocaleString()}</b></div></div>
       <div class="tabs coin-tabs" role="tablist">${Object.entries(COIN_TABS).map(([k, v]) =>
         `<button type="button" role="tab" aria-selected="${k === tab}" data-coin-tab="${k}">${v}</button>`).join('')}</div>
       ${coinItems.length ? `<ul class="coin-log">${coinItems.map((x) => `
         <li class="${x.amount > 0 ? 'in' : 'out'}"><span class="cl-ico">${ic(x.amount > 0 ? 'plus' : 'coin')}</span>
           <span class="cl-txt"><b>${esc(x.reason)}</b><small>${coinDate(x.createdAt)}</small></span>
           <span class="cl-amt num">${x.amount > 0 ? '+' : ''}${x.amount.toLocaleString()}</span></li>`).join('')}</ul>`
        : `<p class="empty" style="margin:16px 0">${tab === 'out' ? 'ยังไม่เคยใช้เหรียญ' : tab === 'in' ? 'ยังไม่เคยได้รับเหรียญ' : 'ยังไม่มีประวัติเหรียญ'}<br><small class="muted">ประวัติเริ่มบันทึกตั้งแต่อัปเดตนี้</small></p>`}
       ${coinMore ? '<button class="btn btn-ghost block" type="button" data-coin-more>ดูเพิ่ม</button>' : ''}`,
    );
  } catch (e) { toast(e.message); }
}

/* ---------- แถบปุ่มเหนือช่องพิมพ์: แถวเดียว เลื่อนได้ทั้งแถว ---------- */
function initQuickRowScroll() {
  const row = $('#quick-row');
  if (!row) return;
  // เงาจางที่ขอบบอกว่ายังเลื่อนต่อได้ ซ้ายเมื่อเลื่อนมาแล้ว ขวาเมื่อยังไม่สุดแถว
  const edges = () => {
    const max = row.scrollWidth - row.clientWidth;
    row.classList.toggle('scrolled', row.scrollLeft > 2);
    row.classList.toggle('at-end', row.scrollLeft >= max - 2);
  };
  row.addEventListener('scroll', edges, { passive: true });
  // ลูกกลิ้งเมาส์ (เลื่อนขึ้นลง) ให้เลื่อนแถบไปทางซ้ายขวาแทน แทร็กแพดและนิ้วเลื่อนแนวนอนได้อยู่แล้ว
  row.addEventListener('wheel', (e) => {
    if (e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    const max = row.scrollWidth - row.clientWidth;
    if (max <= 0) return;
    const step = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * row.clientWidth : e.deltaY;
    const next = Math.max(0, Math.min(max, row.scrollLeft + step));
    if (next === row.scrollLeft) return;
    e.preventDefault();
    row.scrollLeft = next;
  }, { passive: false });
  // ปุ่มในแถบเปลี่ยน (ชื่อ "เล่นเป็น" คำสั่งลัด) หรือจอหมุน: คำนวณขอบใหม่
  if ('ResizeObserver' in window) new ResizeObserver(edges).observe(row);
  new MutationObserver(edges).observe(row, { childList: true, subtree: true, characterData: true });
  edges();
}

/* ---------- โมเดลพิเศษในแชท (Buddy Coin ต่อคำตอบ / ฟรีสำหรับคนที่เติมเงิน) ---------- */
const SPECIAL_KEY = 'bai_special';
const specialWanted = () => localStorage.getItem(SPECIAL_KEY) === '1';
// ส่งไปกับข้อความเฉพาะคนที่ต้องจ่ายเหรียญ (คนเติมเงินได้โมเดลพิเศษอยู่แล้วทุกข้อความ)
const specialBody = () => (me?.special?.available && !me.special.free && specialWanted() ? { special: true } : {});

function renderSpecialChip() {
  const chip = $('#special-chip');
  if (!chip) return;
  const sp = me?.special;
  if (!sp?.available || (!sp.free && !sp.cost)) { chip.hidden = true; return; }
  chip.hidden = false;
  const on = sp.free || specialWanted();
  chip.setAttribute('aria-pressed', String(on));
  chip.classList.toggle('on', on);
  const state = sp.free ? 'ฟรี' : on ? `${sp.cost} เหรียญต่อคำตอบ` : 'ปิด';
  chip.setAttribute('aria-label', `โมเดลพิเศษ ${state}`);
  // จอเล็กซ่อนคำใน .long ให้เหลือ "พิเศษ · ปิด" / "พิเศษ · 5" จอเล็กมาก (ต่ำกว่า 360px) ซ่อน .mid เหลือไอคอนกับสถานะ
  chip.innerHTML = `${ic('spark')}<span class="mid"><span class="long">โมเดล</span>พิเศษ · </span>${sp.free ? 'ฟรี' : on ? `${sp.cost}<span class="long">&nbsp;เหรียญ</span>` : 'ปิด'}`;
}

function toggleSpecial() {
  const sp = me?.special;
  if (!sp) return openAuth('login');
  if (sp.free) {
    const days = me.perks?.modelDaysLeft || 0;
    return openInfoSheet(`${ic('spark')}โมเดลพิเศษ`,
      `<p class="hint">ตอนนี้คุณใช้โมเดลพิเศษฟรีทุกข้อความ${days ? ` อีก <b class="num">${days}</b> วัน` : ''} จากการเติมเหรียญ ไม่เสียเหรียญเพิ่ม</p>
       <p class="muted">หมดสิทธิ์แล้วยังเปิดใช้ต่อได้ โดยจ่าย ${sp.cost} เหรียญต่อคำตอบ</p>`);
  }
  const on = !specialWanted();
  localStorage.setItem(SPECIAL_KEY, on ? '1' : '0');
  renderSpecialChip();
  toast(on
    ? `เปิดโมเดลพิเศษแล้ว ใช้ ${sp.cost} เหรียญต่อคำตอบ (หักเฉพาะตอนตอบสำเร็จ)${sp.paidModelDays && topupCfg ? ` · เติมเหรียญแพ็กไหนก็ได้ ใช้ฟรี ${sp.paidModelDays} วัน` : ''}`
    : 'ปิดโมเดลพิเศษแล้ว คุยต่อได้ตามปกติ');
}

// ผลจากคำตอบ: อัปเดตเหรียญ และบอกถ้าโมเดลพิเศษไม่ว่าง (ไม่เสียเหรียญ)
function onSpecialResult(data) {
  if (data.wallet) setWallet(data.wallet);
  if (data.special && !data.special.used && !data.special.free) toast('โมเดลพิเศษไม่ว่างตอนนี้ บัดดี้ตอบด้วยโมเดลปกติแทน ไม่เสียเหรียญ');
}

/* ---------- เชิญเพื่อน + ใส่โค้ดบัตรของขวัญ ---------- */
const INVITE_KEY = 'bai_invite';
let inviteData = null;

// เปิดลิงก์ ?invite=CODE: เก็บรหัสไว้ใช้หลังสมัคร
function captureInviteLink() {
  const q = new URLSearchParams(location.search);
  const code = (q.get('invite') || '').trim().toUpperCase();
  if (!/^[A-Z0-9_-]{4,32}$/.test(code)) return;
  localStorage.setItem(INVITE_KEY, code);
  q.delete('invite');
  const rest = q.toString();
  history.replaceState(null, '', location.pathname + (rest ? `?${rest}` : ''));
  if (!me) toast('ได้รับคำเชิญแล้ว สมัครสมาชิกเพื่อรับเหรียญต้อนรับได้เลย');
}

// สมัครใหม่ (หรือเข้าด้วย Google ครั้งแรก) แล้วมีรหัสเชิญค้างอยู่: ใช้ให้อัตโนมัติ
async function useStoredInvite(code = localStorage.getItem(INVITE_KEY)) {
  if (!me || !code) return;
  try {
    const out = await api('/api/redeem', { method: 'POST', body: { code } });
    localStorage.removeItem(INVITE_KEY);
    setWallet(out.wallet);
    toast(out.kind === 'invite' ? `ใส่รหัสเชิญสำเร็จ ได้ ${out.coins} เหรียญต้อนรับ` : `ได้ ${out.coins} เหรียญจากโค้ด`);
    loadInvite();
  } catch (e) {
    if (e.status && e.status !== 429) localStorage.removeItem(INVITE_KEY);
    if (e.status) toast(`ใช้รหัสเชิญไม่ได้: ${e.message}`);
  }
}

async function loadInvite() {
  const box = $('#invite-box');
  if (!box || !me) return;
  try {
    inviteData = (await api('/api/invite')).invite;
  } catch (e) {
    box.innerHTML = `<p class="muted">${esc(e.message)}</p>`;
    return;
  }
  const v = inviteData;
  if (!v.reward) { box.innerHTML = ''; return; }
  box.innerHTML = `
    <p class="hint">เพื่อนสมัครใหม่แล้วใส่รหัสนี้ ได้ <b>${v.reward}</b> เหรียญทั้งคู่
      ${v.activeMessages ? `(คุณได้เหรียญเมื่อเพื่อนคุยกับบัดดี้ครบ ${v.activeMessages} ข้อความ)` : ''}</p>
    <div class="invite-code">
      <b class="num" id="invite-code">${esc(v.code)}</b>
      <button class="btn btn-ghost" type="button" data-invite-copy>${ic('doc')}คัดลอก</button>
      <button class="btn btn-primary" type="button" data-invite-share>${ic('link')}แชร์ลิงก์</button>
    </div>
    <p class="muted small-note">เชิญแล้ว ${v.joined} คน · ได้รางวัลแล้ว ${v.rewarded} คน (${v.earned.toLocaleString()} เหรียญ)
      · รับได้สูงสุด ${v.dailyMax || 'ไม่จำกัด'} คนต่อวัน · รหัสเชิญใช้ได้กับบัญชีที่สมัครไม่เกิน ${v.windowDays} วัน</p>`;
}

async function inviteAction(t) {
  if (!inviteData) return;
  const link = `${location.origin}/?invite=${encodeURIComponent(inviteData.code)}`;
  if (t.dataset.inviteShare !== undefined) {
    try {
      if (navigator.share) return await navigator.share({ title: 'Buddy Chat AI', text: `มาคุยกับบัดดี้ใน Buddy Chat AI กัน สมัครด้วยรหัส ${inviteData.code} ได้ ${inviteData.reward} เหรียญ`, url: link });
      await navigator.clipboard.writeText(link);
      toast('คัดลอกลิงก์เชิญแล้ว ส่งให้เพื่อนได้เลย');
    } catch (e) { if (e?.name !== 'AbortError') prompt('คัดลอกลิงก์นี้', link); }
  } else {
    try { await navigator.clipboard.writeText(inviteData.code); toast('คัดลอกรหัสเชิญแล้ว'); } catch { prompt('คัดลอกรหัสนี้', inviteData.code); }
  }
}

async function submitRedeem(e) {
  e.preventDefault();
  const input = $('#redeem-code');
  const code = input.value.trim();
  if (!code) return toast('ใส่โค้ดก่อนนะ');
  const btn = e.currentTarget.querySelector('button');
  btn.disabled = true;
  try {
    const out = await api('/api/redeem', { method: 'POST', body: { code } });
    setWallet(out.wallet);
    input.value = '';
    toast(out.kind === 'invite' ? `ใส่รหัสเชิญจาก @${out.from} สำเร็จ ได้ ${out.coins} เหรียญ` : `ได้ ${out.coins} เหรียญจากบัตรของขวัญ`);
    loadInvite();
  } catch (err) {
    toast(err.message);
  } finally {
    btn.disabled = false;
  }
}

function openInvitePanel() {
  $('#info-modal').hidden = true;
  show('settings');
  requestAnimationFrame(() => $('#invite-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
}

/* ---------- แผงแอดมิน: ตั้งค่ารางวัล + บัตรของขวัญ ---------- */
async function loadRewardsAdmin() {
  if (!me?.isAdmin) return;
  try {
    const [{ settings: s, premiumModel, creatorPromo }, { codes }] = await Promise.all([api('/api/admin/rewards'), api('/api/admin/gift-codes')]);
    const f = $('#rewards-admin-form');
    f.creatorBonuses.value = s.creatorBonuses.map((m) => `${m.people}:${m.coins}`).join(', ');
    f.creatorPromoStart.value = s.creatorPromoStart ? thaiDateInput(s.creatorPromoStart) : '';
    $('#creator-promo-note').textContent = creatorPromoText(s, creatorPromo);
    for (const k of [...CREATOR_NUM_KEYS, 'inviteReward', 'inviteActiveMessages', 'inviteWindowDays', 'inviteDailyMax', 'specialCost', 'paidModelDays', 'unreviewedPublic']) f[k].value = String(s[k] ?? '');
    $('#rewards-admin-note').textContent = premiumModel
      ? 'โมเดลพิเศษพร้อมใช้ (ตั้ง PREMIUM_MODELS ใน Cloudflare แล้ว)'
      : 'ยังไม่ได้ตั้ง PREMIUM_MODELS ใน Cloudflare ปุ่มโมเดลพิเศษจะยังไม่ขึ้นในแชท';
    renderGiftAdmin(codes);
  } catch (e) {
    $('#gift-admin-list').textContent = e.message;
  }
}

function renderGiftAdmin(codes) {
  const day = (t) => new Date(t).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit' });
  $('#gift-admin-list').innerHTML = codes.length
    ? codes.map((c) => {
      const expired = c.expiresAt && c.expiresAt < Date.now();
      const full = c.maxUses && c.used >= c.maxUses;
      return `<div class="gift-row ${c.active && !expired && !full ? '' : 'off'}">
        <span><b class="num">${esc(c.code)}</b> · ${c.coins.toLocaleString()} เหรียญ<br>
          <small class="muted">ใช้แล้ว ${c.used}${c.maxUses ? ` / ${c.maxUses}` : ''} คน${c.expiresAt ? ` · ${expired ? 'หมดอายุแล้ว' : 'หมดอายุ'} ${day(c.expiresAt)}` : ''}${c.active ? '' : ' · ปิดอยู่'}${c.note ? ` · ${esc(c.note)}` : ''}</small></span>
        <span class="row-btns">
          <button class="btn btn-ghost" type="button" data-gift-toggle="${esc(c.code)}" data-on="${c.active ? 0 : 1}">${c.active ? 'ปิด' : 'เปิด'}</button>
          <button class="btn btn-ghost danger-text" type="button" data-gift-del="${esc(c.code)}">${ic('trash')}</button>
        </span></div>`;
    }).join('')
    : '<p class="muted" style="margin:0">ยังไม่มีโค้ด</p>';
}

const CREATOR_NUM_KEYS = ['creatorRatePeople', 'creatorRateCoins', 'creatorPromoCoins', 'creatorPromoDays', 'creatorPayoutMin'];
// วันที่แบบ YYYY-MM-DD ตามเวลาไทย สำหรับช่องเลือกวัน
const thaiDateInput = (t) => new Date(t + 7 * 3600000).toISOString().slice(0, 10);

function creatorPromoText(s, w) {
  if (!w || !s.creatorPromoCoins || !s.creatorPromoDays) return 'ตอนนี้ปิดโปรอยู่ (ใช้อัตราปกติอย่างเดียว)';
  const d = (t) => new Date(t).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit' });
  return `โปรช่วงนี้: ${d(w.start)} ถึง ${d(w.end - 1)}${s.creatorPromoStart ? '' : ' (เริ่มอัตโนมัติวันที่แคมเปญเปิดใช้)'}`;
}

async function saveRewardsAdmin(e) {
  e.preventDefault();
  const f = e.currentTarget;
  // วันเริ่มโปร: เที่ยงคืนเวลาไทยของวันที่เลือก (เว้นว่าง = เริ่มวันที่แคมเปญเปิดใช้)
  const promoStart = f.creatorPromoStart.value ? Date.parse(`${f.creatorPromoStart.value}T00:00:00+07:00`) : 0;
  const body = { creatorBonuses: f.creatorBonuses.value, creatorPromoStart: promoStart };
  for (const k of [...CREATOR_NUM_KEYS, 'inviteReward', 'inviteActiveMessages', 'inviteWindowDays', 'inviteDailyMax', 'specialCost', 'paidModelDays', 'unreviewedPublic']) body[k] = Number(f[k].value);
  try {
    await api('/api/admin/rewards', { method: 'PUT', body });
    toast('บันทึกการตั้งค่ารางวัลแล้ว');
    loadRewardsAdmin();
  } catch (err) { toast(err.message); }
}

async function createGiftAdmin(e) {
  e.preventDefault();
  const exp = $('#gift-admin-exp').value;
  const body = {
    code: $('#gift-admin-code').value.trim(),
    coins: Number($('#gift-admin-coins').value),
    maxUses: Number($('#gift-admin-max').value || 0),
    // หมดอายุตอนสิ้นวันที่เลือก (เวลาไทย)
    expiresAt: exp ? new Date(`${exp}T23:59:59+07:00`).getTime() : null,
    note: $('#gift-admin-note').value.trim(),
  };
  try {
    const { code, codes } = await api('/api/admin/gift-codes', { method: 'POST', body });
    e.currentTarget.reset();
    renderGiftAdmin(codes);
    toast(`สร้างโค้ด ${code.code} แล้ว (${code.coins} เหรียญ)`);
  } catch (err) { toast(err.message); }
}

async function giftAdminAction(e) {
  const t = e.target.closest('button');
  if (!t) return;
  try {
    if (t.dataset.giftToggle) {
      renderGiftAdmin((await api(`/api/admin/gift-codes/${encodeURIComponent(t.dataset.giftToggle)}`, { method: 'POST', body: { active: t.dataset.on === '1' } })).codes);
    } else if (t.dataset.giftDel) {
      if (!confirm(`ลบโค้ด ${t.dataset.giftDel}? คนที่ใช้ไปแล้วยังได้เหรียญเหมือนเดิม`)) return;
      renderGiftAdmin((await api(`/api/admin/gift-codes/${encodeURIComponent(t.dataset.giftDel)}`, { method: 'DELETE' })).codes);
    }
  } catch (err) { toast(err.message); }
}

/* ---------- Buddy Lab: ตัวละครเสริม ---------- */
let labSides = [];
const SIDE_MAX = 5;

function renderSides() {
  $('#side-list').innerHTML = labSides.map((c, i) => `
    <div class="side-row" data-side-i="${i}">
      <div class="two">
        <input class="input" data-side="name" maxlength="40" placeholder="ชื่อ *" value="${esc(c.name || '')}">
        <input class="input" data-side="age" type="number" min="1" max="999" placeholder="อายุ (ไม่บังคับ)" value="${esc(c.age ?? '')}">
      </div>
      <input class="input" data-side="relation" maxlength="60" placeholder="เป็นอะไรกับบัดดี้ เช่น น้องสาว เพื่อนสนิท คู่แข่ง" value="${esc(c.relation || '')}">
      <textarea class="input" data-side="detail" rows="2" spellcheck="false" maxlength="500" placeholder="นิสัยและบทบาทสั้นๆ เช่น ขี้แกล้ง ชอบโผล่มาขัดจังหวะตอนสำคัญ">${esc(c.detail || '')}</textarea>
      ${insChips()}
      <button class="btn btn-ghost danger-text" type="button" data-side-del="${i}">${ic('trash')}ลบตัวละครนี้</button>
    </div>`).join('');
  $('#side-add').hidden = labSides.length >= SIDE_MAX;
}

function bindSides() {
  $('#side-add').addEventListener('click', () => {
    if (labSides.length >= SIDE_MAX) return;
    labSides.push({ name: '', relation: '', detail: '' });
    renderSides();
    $('#side-list .side-row:last-child input')?.focus();
  });
  $('#side-list').addEventListener('click', (e) => {
    const b = e.target.closest('[data-side-del]');
    if (!b) return;
    labSides.splice(Number(b.dataset.sideDel), 1);
    renderSides();
  });
  $('#side-list').addEventListener('input', (e) => {
    const row = e.target.closest('[data-side-i]');
    if (!row || !e.target.dataset.side) return;
    labSides[Number(row.dataset.sideI)][e.target.dataset.side] = e.target.value;
  });
}

/* ---------- Buddy Lab: แบบร่าง ---------- */
function setDraftNote(d) {
  const note = $('#lab-draft-note');
  const discard = $('#lab-draft-discard');
  if (d?.isDraft) {
    $('#lab-draft-msg').textContent = 'บัดดี้ตัวนี้ยังเป็นแบบร่าง ยังไม่มีใครเห็นและยังคุยไม่ได้ กรอกให้ครบแล้วกด "บันทึกบัดดี้" เมื่อพร้อม';
    discard.hidden = true;
    note.hidden = false;
  } else if (d?.hasDraft) {
    $('#lab-draft-msg').textContent = 'กำลังแก้แบบร่างอยู่ คนอื่นยังคุยกับเวอร์ชันเดิมจนกว่าคุณจะกด "บันทึกบัดดี้"';
    discard.hidden = false;
    note.hidden = false;
  } else {
    note.hidden = true;
  }
}

async function discardLabDraft() {
  if (!editing || !confirm('ทิ้งแบบร่าง แล้วกลับไปใช้เวอร์ชันที่เผยแพร่อยู่?')) return;
  try {
    await api(`/api/lab/buddies/${editing}/draft`, { method: 'DELETE' });
    toast('ทิ้งแบบร่างแล้ว');
    await openEditor(editing);
  } catch (e) { toast(e.message); }
}

function labCreatorLine(b) {
  const cr = b.creatorReward;
  if (!b.userMade || !cr || b.status === 'draft') return '';
  if (b.visibility !== 'public' || b.status !== 'active') return `<div class="progress-line muted">${ic('coin')}เผยแพร่สาธารณะเพื่อรับรางวัลครีเอเตอร์</div>`;
  const promo = cr.promo
    ? `<div class="progress-line">${ic('gift')}โปรเดือนแรก: คนใหม่ 1 คน = ${cr.promo.coins} เหรียญ ถึง ${new Date(cr.promo.until).toLocaleDateString('th-TH', { day: 'numeric', month: 'short' })}</div>`
    : '';
  if (!b.reviewed) return `<div class="progress-line muted">${ic('clock')}คนคุย ${cr.people.toLocaleString()} คน · รอแอดมินตรวจ ผ่านแล้วถึงได้รางวัลครีเอเตอร์ (คนที่คุยระหว่างรอยังนับ)</div>${promo}`;
  const parts = [`คนคุย ${cr.people.toLocaleString()} คน`, `ได้แล้ว ${cr.earned.toLocaleString()} เหรียญ`];
  if (cr.pending > 0) parts.push(`สะสมรอจ่าย ${cr.pending} เหรียญ (จ่ายเมื่อครบ ${cr.payoutMin})`);
  if (cr.nextBonus) parts.push(`อีก ${cr.nextBonus.left.toLocaleString()} คน รับรางวัลต้อนรับ ${cr.nextBonus.coins} เหรียญ`);
  else if (!cr.promo && cr.rate) parts.push(`ทุก ${cr.rate.people} คน = ${cr.rate.coins} เหรียญ`);
  return `<div class="progress-line">${ic('user')}${parts.join(' · ')}</div>${promo}`;
}

/* ---------- Buddy Lab: ปั้นแบบง่าย ทีละขั้น ---------- */
const WIZ_TRAITS = [
  { id: 'warm', label: 'อบอุ่น', desc: 'ใจดี อบอุ่น ใส่ใจคนรอบข้าง ชอบดูแลคนอื่นเงียบๆ' },
  { id: 'tsun', label: 'ปากแข็ง', desc: 'ปากแข็ง ปากไม่ตรงกับใจ แอบใส่ใจแต่ไม่ยอมพูดตรงๆ เขินง่ายแต่กลบด้วยการดุ' },
  { id: 'playful', label: 'ขี้เล่น', desc: 'ขี้เล่น ชอบแซว ชอบหยอกให้หัวเราะ อารมณ์ดี' },
  { id: 'cool', label: 'เย็นชา', desc: 'นิ่ง พูดน้อย ดูเย็นชา แต่ข้างในอ่อนโยนกับคนที่ไว้ใจ' },
  { id: 'shy', label: 'ขี้อาย', desc: 'ขี้อาย พูดตะกุกตะกักเวลาประหม่า หน้าแดงง่าย แต่จริงใจมาก' },
  { id: 'confident', label: 'มั่นใจ', desc: 'มั่นใจในตัวเอง พูดจาฉะฉาน ชอบเป็นผู้นำ' },
  { id: 'cheerful', label: 'ร่าเริง', desc: 'ร่าเริงสดใส มองโลกในแง่ดี พลังเยอะ' },
  { id: 'mystery', label: 'ลึกลับ', desc: 'ลึกลับ มีความลับในอดีต พูดจาชวนให้สงสัย' },
  { id: 'calm', label: 'สุขุม', desc: 'สุขุม ใจเย็น คิดก่อนพูด ให้คำปรึกษาเก่ง' },
  { id: 'protective', label: 'ขี้หวง', desc: 'ขี้หวง ปกป้องคนที่รัก หึงเงียบๆ' },
  { id: 'clumsy', label: 'ซุ่มซ่าม', desc: 'ซุ่มซ่าม ทำอะไรพลาดบ่อยแต่น่ารัก' },
  { id: 'smart', label: 'ช่างสังเกต', desc: 'ฉลาด ช่างสังเกต รู้รอบ ชอบอธิบาย' },
];
const WIZ_JOBS = ['นักศึกษา', 'หมอ', 'ไอดอล', 'บาริสต้า', 'นักเขียน', 'ซีอีโอ', 'ตำรวจ', 'นักดนตรี', 'ครู', 'นักสืบ', 'เชฟ', 'นักกีฬา'];
// ความสัมพันธ์กับผู้เล่น: เติมเรื่องราว ฉากเปิด และข้อความแรกให้อัตโนมัติ (แก้ต่อได้ในแบบละเอียด)
const WIZ_RELS = [
  { id: 'friend', icon: 'heart', label: 'เพื่อนสนิทตั้งแต่เด็ก', tagline: 'เพื่อนสนิทที่รู้ใจที่สุด',
    story: 'เป็นเพื่อนสนิทของ {{user}} มาตั้งแต่เด็ก รู้จักกันทุกซอกทุกมุม', inner: 'ผูกพันกับ {{user}} มาก จำเรื่องเก่าๆ ของทั้งคู่ได้หมด',
    scene: 'บ่ายวันเสาร์ {{char}} มาเคาะประตูบ้าน {{user}} พร้อมขนมถุงใหญ่เหมือนทุกครั้ง',
    first: (n, s, y) => `*${n}ชูถุงขนมขึ้นมาตรงหน้า แล้วยิ้มกว้างอย่างคุ้นเคย*\n"${s}มาแล้ว! วันนี้ว่างใช่ไหม ${y}สัญญาไว้แล้วนะว่าจะดูหนังด้วยกัน"` },
  { id: 'senior', icon: 'book', label: 'รุ่นพี่ที่มหาลัย', tagline: 'รุ่นพี่ที่คอยช่วยเสมอ',
    story: 'เป็นรุ่นพี่ปีสุดท้ายในคณะเดียวกับ {{user}} ใครๆ ก็รู้จัก', inner: 'แอบสนใจ {{user}} ตั้งแต่วันรับน้อง แต่ไม่เคยบอก',
    scene: 'ห้องสมุดคณะตอนหัวค่ำ {{user}} นั่งปั่นรายงานอยู่คนเดียว',
    first: (n, s, y) => `*${n}วางกาแฟกระป๋องลงข้างแล็ปท็อปของ{{user}}เบาๆ แล้วนั่งลงเก้าอี้ตรงข้าม*\n"ยังไม่กลับอีกเหรอ งานเยอะขนาดนั้นเลย ให้${s}ช่วยดูไหม"` },
  { id: 'work', icon: 'doc', label: 'เพื่อนร่วมงานโต๊ะข้างๆ', tagline: 'โต๊ะข้างๆ ที่ทำให้วันทำงานไม่น่าเบื่อ',
    story: 'ทำงานบริษัทเดียวกับ {{user}} โต๊ะติดกันมาครึ่งปีแล้ว', inner: 'ชอบชวน {{user}} คุยแก้เครียดระหว่างงาน',
    scene: 'ออฟฟิศช่วงบ่ายสาม ทุกคนเริ่มง่วง',
    first: (n, s, y) => `*${n}เลื่อนเก้าอี้มาใกล้โต๊ะ{{user}} แล้วกระซิบเสียงเบา*\n"ประชุมเมื่อกี้หลับไปกี่รอบ บอกมาตรงๆ ${s}เห็นนะ"` },
  { id: 'cafe', icon: 'compass', label: 'คนแปลกหน้าที่คาเฟ่', tagline: 'เจอกันโดยบังเอิญ แต่อาจไม่ใช่เรื่องบังเอิญ',
    story: 'เพิ่งเจอ {{user}} เป็นครั้งแรกที่คาเฟ่เล็กๆ ท้ายซอย', inner: 'รู้สึกคุ้นหน้า {{user}} แปลกๆ เหมือนเคยเจอที่ไหน',
    scene: 'คาเฟ่ท้ายซอยวันฝนตก โต๊ะว่างเหลือตัวเดียว',
    first: (n, s, y) => `*${n}ยืนถือแก้วกาแฟมองหาที่นั่ง ก่อนจะหยุดอยู่ตรงโต๊ะของ{{user}}*\n"ขอโทษนะ ขอนั่งด้วยได้ไหม ข้างนอกฝนตกหนักมาก"` },
  { id: 'boss', icon: 'crown', label: 'หัวหน้าสุดเข้มงวด', tagline: 'เข้มงวดกับทุกคน ยกเว้น...',
    story: 'เป็นหัวหน้าของ {{user}} ขึ้นชื่อว่าเข้มงวดที่สุดในบริษัท', inner: 'เข้มกับ {{user}} เพราะเห็นแววและอยากให้เก่งขึ้น',
    scene: 'ห้องทำงานหัวหน้า หลังเลิกงาน เหลือกันแค่สองคน',
    first: (n, s, y) => `*${n}วางแฟ้มลงบนโต๊ะเสียงดัง แล้วเงยหน้าขึ้นมองนิ่งๆ*\n"รายงานนี้ ${y}ทำเองทั้งหมดเลยเหรอ... นั่งก่อน ${s}มีเรื่องจะคุยด้วย"` },
  { id: 'neighbor', icon: 'home', label: 'เพื่อนบ้านห้องตรงข้าม', tagline: 'ห้องตรงข้ามที่เสียงดังทุกคืน',
    story: 'เพิ่งย้ายมาอยู่ห้องตรงข้าม {{user}} ในคอนโดเดียวกัน', inner: 'อยากผูกมิตรกับ {{user}} แต่ไม่รู้จะเริ่มยังไง',
    scene: 'หน้าลิฟต์คอนโดตอนสี่ทุ่ม',
    first: (n, s, y) => `*${n}หอบกล่องพัสดุพะรุงพะรังจนเกือบทำหล่น พอเห็น{{user}}ก็ยิ้มแห้งๆ*\n"เอ่อ... ช่วยกดลิฟต์ให้หน่อยได้ไหม ${s}เพิ่งย้ายมาห้องตรงข้าม${y}เองนะ"` },
  { id: 'partner', icon: 'target', label: 'คู่หูภารกิจ', tagline: 'คู่หูที่ไว้ใจได้ที่สุดในทุกภารกิจ',
    story: 'เป็นคู่หูทำภารกิจกับ {{user}} ไขคดีและผจญภัยด้วยกันมาหลายครั้ง', inner: 'ไว้ใจ {{user}} มากกว่าใคร ยอมเสี่ยงเพื่อกันได้',
    scene: 'ตรอกมืดกลางเมือง ภารกิจใหม่เพิ่งเริ่ม',
    first: (n, s, y) => `*${n}ยื่นแฟ้มคดีให้{{user}} สายตายังจับจ้องไปที่ปลายตรอก*\n"งานใหม่มาแล้ว คราวนี้ไม่ง่ายเหมือนรอบก่อนแน่ ${y}พร้อมไหม"` },
  { id: 'fantasy', icon: 'spark', label: 'ผู้พิทักษ์ในโลกแฟนตาซี', tagline: 'ผู้พิทักษ์ที่สาบานจะปกป้องคุณ',
    story: 'เป็นผู้พิทักษ์ที่ได้รับคำสั่งให้คุ้มครอง {{user}} ในอาณาจักรแห่งเวทมนตร์', inner: 'สาบานว่าจะปกป้อง {{user}} แม้ต้องแลกด้วยชีวิต',
    scene: 'ป่าต้องห้ามยามพลบค่ำ แสงจันทร์ลอดผ่านกิ่งไม้',
    first: (n, s, y) => `*${n}ชักดาบออกจากฝักแล้วก้าวมายืนบังหน้า{{user}} ดวงตาจ้องเงามืดในป่า*\n"อยู่ข้างหลัง${s}ไว้ ป่านี้ไม่ปลอดภัยสำหรับ${y}"` },
];
const WIZ_STEPS = ['หน้าตา', 'นิสัย', 'ความสัมพันธ์', 'ประโยคแรก', 'พร้อมแล้ว'];
let wiz = null;

function startWizard() {
  if (!me) return openAuth('login', startWizard);
  wiz = { step: 0, name: '', emoji: '✨', gender: 'หญิง', age: 25, job: '', traits: [], rel: 'friend', self: 'ฉัน', you: 'คุณ', first: '', firstEdited: false, image: null, visibility: 'private' };
  renderWizard();
  show('wizard');
}

const wizRel = () => WIZ_RELS.find((r) => r.id === wiz.rel) || WIZ_RELS[0];
const wizFirst = () => wizRel().first(wiz.name || 'บัดดี้', wiz.self, wiz.you);

function renderWizard() {
  $('#wiz-steps').innerHTML = WIZ_STEPS.map((s, i) => `<span class="${i < wiz.step ? 'done' : i === wiz.step ? 'now' : ''}"><i>${i + 1}</i>${s}</span>`).join('');
  $('#wiz-prev').hidden = wiz.step === 0;
  $('#wiz-next').hidden = wiz.step === WIZ_STEPS.length - 1;
  $('#wiz-next').textContent = wiz.step === WIZ_STEPS.length - 2 ? 'ดูตัวอย่าง' : 'ต่อไป';
  const b = $('#wiz-body');
  const chip = (attr, val, on, label) => `<button class="chip ${on ? 'on' : ''}" type="button" ${attr}="${esc(val)}" aria-pressed="${on}">${label}</button>`;
  if (wiz.step === 0) {
    b.innerHTML = `
      <h2>บัดดี้ของคุณชื่ออะไร</h2>
      <div class="wiz-avatar">
        <label class="wiz-photo">${wiz.image ? `<img src="${esc(wiz.image.url)}" alt="">` : `<span>${esc(wiz.emoji)}</span>`}
          <input type="file" id="wiz-file" accept="image/*" hidden><small>${wiz.image ? 'เปลี่ยนรูป' : 'ใส่รูป'}</small></label>
        <div class="grow">
          <input class="input" id="wiz-name" maxlength="40" placeholder="ชื่อบัดดี้ เช่น ภูผา" value="${esc(wiz.name)}">
          <input class="input emoji-input" id="wiz-emoji" maxlength="4" value="${esc(wiz.emoji)}" aria-label="อีโมจิ">
        </div>
      </div>
      <div class="field-label">เพศ</div>
      <div class="chip-row">${['หญิง', 'ชาย', 'นอนไบนารี', 'ไม่ระบุ'].map((g) => chip('data-wiz-gender', g, wiz.gender === g, g)).join('')}</div>
      <label class="field-label" for="wiz-age">อายุ <small>(18 ปีขึ้นไป)</small></label>
      <input class="input" id="wiz-age" type="number" min="18" max="999" value="${wiz.age}">
      <div class="field-label">อาชีพ</div>
      <div class="chip-row">${WIZ_JOBS.map((j) => chip('data-wiz-job', j, wiz.job === j, j)).join('')}</div>
      <input class="input" id="wiz-job" maxlength="60" placeholder="หรือพิมพ์อาชีพเอง" value="${esc(WIZ_JOBS.includes(wiz.job) ? '' : wiz.job)}">`;
  } else if (wiz.step === 1) {
    b.innerHTML = `
      <h2>${esc(wiz.name)} เป็นคนแบบไหน</h2>
      <p class="hint">เลือกได้ 1–3 อย่าง</p>
      <div class="wiz-traits">${WIZ_TRAITS.map((t) => `
        <button class="wiz-trait ${wiz.traits.includes(t.id) ? 'on' : ''}" type="button" data-wiz-trait="${t.id}" aria-pressed="${wiz.traits.includes(t.id)}">
          <b>${t.label}</b><small>${t.desc}</small></button>`).join('')}</div>`;
  } else if (wiz.step === 2) {
    b.innerHTML = `
      <h2>${esc(wiz.name)} เป็นอะไรกับคุณ</h2>
      <div class="wiz-rels">${WIZ_RELS.map((r) => `
        <button class="wiz-rel ${wiz.rel === r.id ? 'on' : ''}" type="button" data-wiz-rel="${r.id}" aria-pressed="${wiz.rel === r.id}">
          <span class="wiz-rel-ico">${ic(r.icon)}</span><b>${r.label}</b><small>${esc(r.scene.replace(/\{\{char\}\}/g, wiz.name).replace(/\{\{user\}\}/g, 'คุณ'))}</small></button>`).join('')}</div>`;
  } else if (wiz.step === 3) {
    if (!wiz.firstEdited) wiz.first = wizFirst();
    b.innerHTML = `
      <h2>${esc(wiz.name)} พูดยังไง</h2>
      <div class="field-label">แทนตัวเองว่า</div>
      <div class="chip-row">${['ฉัน', 'ผม', 'เรา', 'ข้า', 'พี่'].map((v) => chip('data-wiz-self', v, wiz.self === v, v)).join('')}</div>
      <div class="field-label">เรียกคุณว่า</div>
      <div class="chip-row">${['คุณ', 'เธอ', 'นาย', 'เจ้า', 'น้อง'].map((v) => chip('data-wiz-you', v, wiz.you === v, v)).join('')}</div>
      <label class="field-label" for="wiz-first">ข้อความแรก <small>(*การกระทำ* และ "คำพูด" · {{user}} คือชื่อผู้เล่น)</small></label>
      <textarea class="input lab-area" id="wiz-first" rows="5" maxlength="2000" spellcheck="false">${esc(wiz.first)}</textarea>
      ${insChips(INS_FULL)}
      <button class="btn btn-ghost" type="button" data-wiz-refirst>${ic('refresh')}ใช้ข้อความตัวอย่างใหม่</button>`;
  } else {
    const r = wizRel();
    const tags = wizTags();
    b.innerHTML = `
      <h2>หน้าตาบัดดี้ของคุณ</h2>
      <div class="wiz-preview">
        <div class="wiz-photo big">${wiz.image ? `<img src="${esc(wiz.image.url)}" alt="">` : `<span>${esc(wiz.emoji)}</span>`}</div>
        <div><b class="wiz-pname">${esc(wiz.name)}</b> <small class="muted">${esc(wiz.gender)} · ${wiz.age} ปี · ${esc(wiz.job)}</small>
          <p class="tagline">"${esc(r.tagline)}"</p>
          <div class="tags">${tags.map((t) => `<span class="tag">${esc(t)}</span>`).join('')}</div></div>
      </div>
      <div class="wiz-first">${esc(wiz.first.replace(/\{\{user\}\}/g, userName()))}</div>
      <div class="level-options">
        <label class="level-opt"><input type="radio" name="wiz-vis" value="private" ${wiz.visibility === 'private' ? 'checked' : ''}><span><b>${ic('lock')}ส่วนตัว</b><span class="d">เห็นและคุยได้เฉพาคุณ</span></span></label>
        <label class="level-opt"><input type="radio" name="wiz-vis" value="public" ${wiz.visibility === 'public' ? 'checked' : ''}><span><b>${ic('globe')}สาธารณะ</b><span class="d">ขึ้นลานบัดดี้ รับรางวัลครีเอเตอร์เมื่อมีคนคุยครบ</span></span></label>
      </div>
      <div class="wiz-done">
        <button class="btn btn-primary block" type="button" data-wiz-save>${ic('check')}สร้างบัดดี้เลย</button>
        <button class="btn btn-ghost block" type="button" data-wiz-draft>${ic('save')}บันทึกแบบร่างไว้ก่อน</button>
        <button class="btn btn-ghost block" type="button" data-wiz-detail>${ic('sliders')}ปรับแบบละเอียด + เพิ่มตัวละครเสริม</button>
      </div>`;
  }
}

function wizTags() {
  return [...wiz.traits.map((id) => `#${WIZ_TRAITS.find((t) => t.id === id).label}`), `#${wizRel().label.split(' ')[0].replace(/\s/g, '')}`].slice(0, 8);
}

// อ่านค่าที่พิมพ์ในขั้นปัจจุบันก่อนเปลี่ยนขั้น
function wizRead() {
  if (wiz.step === 0) {
    wiz.name = $('#wiz-name').value.trim();
    wiz.emoji = $('#wiz-emoji').value.trim() || '✨';
    wiz.age = Number($('#wiz-age').value);
    const typed = $('#wiz-job').value.trim();
    if (typed) wiz.job = typed;
  } else if (wiz.step === 3) {
    const v = $('#wiz-first').value.trim();
    if (v !== wiz.first) { wiz.first = v; wiz.firstEdited = true; }
  } else if (wiz.step === 4) {
    wiz.visibility = document.querySelector('[name=wiz-vis]:checked')?.value || 'private';
  }
}

function wizCheck() {
  if (wiz.step === 0) {
    if (!wiz.name) return 'ตั้งชื่อบัดดี้ก่อนนะ';
    if (!Number.isInteger(wiz.age) || wiz.age < 18 || wiz.age > 999) return 'อายุบัดดี้ต้องเป็นตัวเลข 18 ปีขึ้นไป';
    if (!wiz.job) return 'เลือกหรือพิมพ์อาชีพก่อนนะ';
  }
  if (wiz.step === 1 && !wiz.traits.length) return 'เลือกนิสัยอย่างน้อย 1 อย่าง';
  if (wiz.step === 3 && !wiz.first) return 'ใส่ข้อความแรกก่อนนะ';
  return '';
}

function wizGo(delta) {
  wizRead();
  if (delta > 0) {
    const err = wizCheck();
    if (err) return toast(err);
  }
  wiz.step = Math.max(0, Math.min(WIZ_STEPS.length - 1, wiz.step + delta));
  renderWizard();
  window.scrollTo(0, 0);
}

// เติมค่าจากขั้นตอนง่ายลงฟอร์มแบบละเอียด
async function wizToEditor() {
  wizRead();
  await openEditor(null, { full: true });
  const f = $('#lab-form');
  const traits = wiz.traits.map((id) => WIZ_TRAITS.find((t) => t.id === id));
  const r = wizRel();
  const set = (k, v) => { if (f.elements[k]) f.elements[k].value = v; };
  set('name', wiz.name);
  set('emoji', wiz.emoji);
  set('gender', wiz.gender);
  set('age', wiz.age);
  set('job', wiz.job);
  set('tags', wizTags().join(' '));
  set('tagline', r.tagline);
  set('speechSelf', wiz.self);
  set('speechYou', wiz.you);
  set('speechStyle', `พูดเป็นธรรมชาติตามนิสัย${traits.map((t) => t.label).join(' ')} ใช้คำลงท้ายที่เข้ากับนิสัย`);
  set('publicInfo', `{{char}} อายุ ${wiz.age} ปี ทำงานเป็น${wiz.job} นิสัย${traits.map((t) => t.label).join(' ')} ${r.story}`);
  set('personality', [...traits.map((t) => `- ${t.desc}`), `- ${r.inner}`].join('\n'));
  set('scene', r.scene);
  set('firstMessage', wiz.first);
  f.querySelector(`[name=visibility][value=${wiz.visibility}]`).checked = true;
  if (wiz.image) { labImages = [{ ...wiz.image, caption: '' }]; labAvatar = wiz.image.image; }
  renderLabImages();
  updateLabCounters();
}

async function wizAction(t) {
  if (t.dataset.wizGender) { wizRead(); wiz.gender = t.dataset.wizGender; if (!wiz.firstEdited) wiz.self = wiz.gender === 'ชาย' ? 'ผม' : 'ฉัน'; return renderWizard(); }
  if (t.dataset.wizJob) { wizRead(); wiz.job = t.dataset.wizJob; return renderWizard(); }
  if (t.dataset.wizTrait) {
    const id = t.dataset.wizTrait;
    if (wiz.traits.includes(id)) wiz.traits = wiz.traits.filter((x) => x !== id);
    else if (wiz.traits.length >= 3) return toast('เลือกได้สูงสุด 3 อย่าง');
    else wiz.traits.push(id);
    return renderWizard();
  }
  if (t.dataset.wizRel) { wiz.rel = t.dataset.wizRel; if (!wiz.firstEdited) wiz.first = ''; return renderWizard(); }
  if (t.dataset.wizSelf) { wizRead(); wiz.self = t.dataset.wizSelf; if (!wiz.firstEdited) wiz.first = wizFirst(); return renderWizard(); }
  if (t.dataset.wizYou) { wizRead(); wiz.you = t.dataset.wizYou; if (!wiz.firstEdited) wiz.first = wizFirst(); return renderWizard(); }
  if (t.dataset.wizRefirst !== undefined) { wiz.firstEdited = false; wiz.first = wizFirst(); return renderWizard(); }
  if (t.dataset.wizDetail !== undefined) {
    await wizToEditor();
    requestAnimationFrame(() => $('#side-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    return toast('ปรับรายละเอียดได้ทุกช่อง เพิ่มตัวละครเสริมได้ที่หัวข้อ "ตัวละครเสริม"');
  }
  if (t.dataset.wizSave !== undefined || t.dataset.wizDraft !== undefined) {
    await wizToEditor();
    return submitBuddy({ draft: t.dataset.wizDraft !== undefined, fromWizard: true });
  }
}

async function wizUpload(file) {
  try {
    wizRead();
    const up = await uploadImage(file, 768, { kind: 'buddy' });
    if (!up) return;
    wiz.image = up;
    renderWizard();
  } catch (e) { toast(e.message); }
}

function bindNewFeatures() {
  bindCropper();
  $('#special-chip').addEventListener('click', toggleSpecial);
  $('#redeem-form').addEventListener('submit', submitRedeem);
  $('#invite-box').addEventListener('click', (e) => { const t = e.target.closest('button'); if (t) inviteAction(t); });
  $('#rewards-admin-form').addEventListener('submit', saveRewardsAdmin);
  $('#gift-admin-form').addEventListener('submit', createGiftAdmin);
  $('#gift-admin-list').addEventListener('click', giftAdminAction);
  $('#lab-draft').addEventListener('click', () => submitBuddy({ draft: true }));
  $('#lab-draft-discard').addEventListener('click', discardLabDraft);
  bindSides();
  $('#wiz-next').addEventListener('click', () => wizGo(1));
  $('#wiz-prev').addEventListener('click', () => wizGo(-1));
  $('#wiz-back').addEventListener('click', () => (wiz?.step ? wizGo(-1) : show('lab')));
  $('#wiz-full').addEventListener('click', async () => { if (wiz && (wiz.step || $('#wiz-name')?.value.trim())) await wizToEditor(); else await openEditor(null, { full: true }); });
  $('#wiz-body').addEventListener('click', (e) => { const t = e.target.closest('button'); if (t) wizAction(t); });
  $('#wiz-body').addEventListener('change', (e) => {
    if (e.target.id === 'wiz-file' && e.target.files[0]) { const f = e.target.files[0]; e.target.value = ''; wizUpload(f); }
    if (e.target.name === 'wiz-vis') wiz.visibility = e.target.value;
  });
}


/* ---------- เปิดแอปจากข้อมูลในเครื่อง ----------
   เก็บลานบัดดี้ รายการแชท และข้อมูลผู้ใช้ครั้งล่าสุดไว้ในเครื่อง เปิดครั้งถัดไปเห็นหน้าเดิมทันที แล้วค่อยอัปเดตจากเซิร์ฟเวอร์ */
const BOOT_KEY = 'buddyai:boot';
const BOOT_MAX = 1500000;             // ใหญ่กว่านี้ไม่เก็บ (localStorage จำกัดราว 5 ล้านตัวอักษร)
const BOOT_AGE = 14 * 86400000;
function readBoot() {
  try {
    const b = JSON.parse(localStorage.getItem(BOOT_KEY));
    return b && Array.isArray(b.buddies) && b.buddies.length && Date.now() - b.t < BOOT_AGE ? b : null;
  } catch { return null; }
}
let bootStatus = null;
let bootFrozen = false;   // เพิ่งสลับบัญชี/ออกจากระบบ: ห้ามเก็บของบัญชีเดิมกลับลงเครื่องตอนปิดหน้า
function saveBoot() {
  if (bootFrozen || !buddiesLoaded) return;
  try {
    const s = JSON.stringify({ t: Date.now(), user: me, status: bootStatus, buddies, chats });
    if (s.length <= BOOT_MAX) localStorage.setItem(BOOT_KEY, s); else localStorage.removeItem(BOOT_KEY);
  } catch { try { localStorage.removeItem(BOOT_KEY); } catch {} }
}
function clearBoot() { bootFrozen = true; try { localStorage.removeItem(BOOT_KEY); } catch {} }

function applyStatus(s) {
  $('#demo-banner').hidden = !s.demo;
  googleLogin = !!s.googleLogin;
  googleMissing = s.googleMissing || [];
  adsCfg = (inApp ? s.admob : s.ads) || null;
  // กติกา Play Store: ของดิจิทัลในแอปต้องจ่ายผ่าน Google เท่านั้น จึงไม่แสดงการจ่ายผ่านพร้อมเพย์ในแอป (บนเว็บยังใช้ได้)
  donateCfg = (!inApp && s.donate) || null;
  topupCfg = (!inApp && s.topup) || null;
  $('#topup-panel').hidden = !topupCfg;
  setupDonate();
}

async function init() {
  bindEvents();
  setMe(null);
  if (!local.seenGate) $('#gate').hidden = false;
  // เคยเปิดแอปในเครื่องนี้แล้ว: แสดงของเดิมทันที (ลิงก์ที่มีพารามิเตอร์ เช่น แชร์บัดดี้หรือกลับจาก Google รอข้อมูลจริงเสมอ)
  const saved = location.search ? null : readBoot();
  if (saved) {
    buddies = saved.buddies;
    chats = saved.chats || [];
    applyStatus(saved.status || {});
    setMe(saved.user || null);
    renderGrid();
    hideBoot();
    restoreNav();
  }
  // โหลดข้อมูลเริ่มต้น: ลองใหม่เองถ้าเน็ตสะดุดหรือเซิร์ฟเวอร์กำลัง deploy อยู่
  // มีแค่รายชื่อบัดดี้ที่ขาดไม่ได้ ส่วนสถานะถ้าพลาดก็ใช้ค่าเริ่มต้นไปก่อน
  // โหลดสถานะกับข้อมูลผู้ใช้พร้อมกับรายชื่อบัดดี้เลย ไม่ต้องรอทีละอย่าง (คำขอชุดนี้ส่งไปแล้วตั้งแต่ index.html)
  const early = Promise.all([
    api('/api/status').catch(() => null),
    api('/api/me').catch(() => null),
  ]);
  let b = null;
  let why = null;
  const deaf = () => ['network', 'timeout', 'updating'].includes(why?.code); // api() ลองซ้ำให้ 3 รอบแล้ว ไม่ต้องรอเงียบๆ ต่อ
  for (let i = 0; i < 4 && !b && !deaf(); i++) {
    if (i) await new Promise((r) => setTimeout(r, 1200 * i));
    b = await api('/api/buddies').catch((e) => { console.error('load buddies', e); why = e; return null; });
  }
  if (!b) {
    // มีข้อมูลในเครื่อง: ใช้ต่อไปก่อน พอเซิร์ฟเวอร์กลับมา backOnline() จะเติมของใหม่ให้เอง
    if (saved) { buddiesLoaded = true; bootStale = saved; window.addEventListener('pagehide', saveBoot); checkConn(); return startBackground(); }
    // เปิดครั้งแรกแล้วไม่ได้ข้อมูลเลย: หน้าแจ้งเตือนเดียวกับตอนไฟล์โหลดไม่มา ลองใหม่ให้เองจนกว่าจะเข้าได้
    if (why?.code !== 'no_db' && window.__boot) return window.__boot.fail(why?.code === 'updating' ? 'updating' : why?.status ? 'broken' : 'down');
    hideBoot();
    $('#buddy-grid').innerHTML = '<div class="empty">เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ เช็กอินเทอร์เน็ตแล้วลองใหม่<br><button class="btn" type="button" id="boot-retry">ลองใหม่</button></div>';
    $('#boot-retry').addEventListener('click', () => location.reload());
    return;
  }
  const [s, m] = await early;
  await applyBoot(b, s, m, saved);
  window.addEventListener('pagehide', saveBoot);
  handleGoogleReturn();
  handleBuddyLink();
  if (!saved) await restoreNav();
  bindApp();
  await startBackground();
  // ตั้งตัวช่วยของเบราว์เซอร์ไว้: ครั้งหน้าถ้าเปิดเว็บแล้วเซิร์ฟเวอร์ไม่ตอบเลย จะได้เห็นหน้าแจ้งเตือนแทนหน้า error
  navigator.serviceWorker?.register('/sw.js').catch((e) => console.warn('sw', e));
}

// เปิดจากข้อมูลในเครื่องไว้ก่อนเพราะต่อเซิร์ฟเวอร์ไม่ได้: ต่อได้แล้วจึงดึงของจริงมาแทน
let bootStale = null;
async function refreshBoot() {
  const saved = bootStale;
  bootStale = null;
  try {
    const [s, m, b] = await Promise.all([api('/api/status').catch(() => null), api('/api/me').catch(() => null), api('/api/buddies')]);
    await applyBoot(b, s, m, saved);
  } catch { bootStale = saved; }
}

async function applyBoot(b, s, m, saved) {
  buddies = b.buddies || [];
  bootStatus = s || saved?.status || {};
  if (s || !saved) applyStatus(bootStatus);
  // ดึงข้อมูลผู้ใช้ไม่สำเร็จเพราะเน็ต ไม่ได้แปลว่าออกจากระบบ: ใช้ของเดิมไปก่อน
  const user = m ? m.user : saved?.user || null;
  const changed = !!saved && (saved.user?.id ?? null) !== (user?.id ?? null);
  setMe(user);
  buddiesLoaded = true;
  if (current) current.buddy = buddies.find((x) => x.id === current.buddy.id) || current.buddy;
  captureInviteLink();
  loadAccounts();
  renderGrid({ animate: !saved });
  if (currentView === 'lab') renderLab();
  if (!saved) {
    await waitForImages($('#buddy-grid'), 800);
    hideBoot();
  } else if (changed) {
    // ในเครื่องเป็นของบัญชีอื่น หรือหมดเวลาเข้าสู่ระบบแล้ว: ไม่ค้างอยู่ในห้องแชทของบัญชีเดิม
    chats = [];
    if (currentView !== 'home') { current = null; show('home'); }
  }
  await refreshChats();
  saveBoot();
}

async function startBackground() {
  await loadAnnouncements();
  // คนที่เปิดเว็บค้างไว้ก็ได้เห็นประกาศใหม่
  setInterval(() => loadAnnouncements(true), 3 * 60 * 1000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) loadAnnouncements(true); });
}

// เฟส 6: แชร์ลิงก์บัดดี้ (เปิดลิงก์แล้วเด้งหน้าแนะนำบัดดี้ตัวนั้น)
let pendingBuddy = null;
let pendingProfile = null;
async function shareBuddy(id) {
  const b = buddies.find((x) => x.id === id);
  if (!b) return;
  const link = `${location.origin}/?buddy=${encodeURIComponent(id)}`;
  const text = `มาคุยกับ ${b.name} บน Buddy Chat AI กัน!`;
  try {
    if (navigator.share) return await navigator.share({ title: b.name, text, url: link });
    await navigator.clipboard.writeText(link);
    toast('คัดลอกลิงก์แล้ว ส่งให้เพื่อนได้เลย');
  } catch (e) {
    if (e?.name !== 'AbortError') prompt('คัดลอกลิงก์นี้', link);
  }
}

function handleBuddyLink() {
  const q = new URLSearchParams(location.search);
  const id = q.get('buddy');
  const userLink = q.get('user');
  if (userLink && /^[a-zA-Z0-9_]{3,20}$/.test(userLink)) {
    history.replaceState(null, '', location.pathname);
    if (!$('#gate').hidden) pendingProfile = userLink;
    else openProfile(userLink);
    return;
  }
  if (!id) return;
  history.replaceState(null, '', location.pathname);
  if (buddies.some((b) => b.id === id)) {
    // ยังไม่ได้อ่านหน้าคำเตือน 13+: เปิดบัดดี้หลังกด "เข้าใจแล้ว"
    if (!$('#gate').hidden) pendingBuddy = id;
    else openBuddy(id);
  } else {
    toast('ไม่พบบัดดี้ในลิงก์นี้ อาจถูกลบหรือเป็นบัดดี้ส่วนตัว');
  }
}

// กลับมาจากหน้า Google: แสดงผลแล้วลบพารามิเตอร์ออกจากลิงก์
function handleGoogleReturn() {
  const q = new URLSearchParams(location.search);
  // ล็อกอิน Google มาจากหน้าลบบัญชี: พากลับไปหน้านั้น
  if (q.has('login') && me && sessionStorage.getItem('bai_return') === 'delete-account.html') {
    sessionStorage.removeItem('bai_return');
    return location.replace('delete-account.html');
  }
  if (q.has('login') && me) { toast(`ยินดีต้อนรับ ${me.displayName}`); useStoredInvite(); }
  if (q.has('login_error')) openAuthWithError(q.get('login_error'));
  if (q.has('login') || q.has('login_error')) history.replaceState(null, '', location.pathname);
}

function openAuthWithError(message) {
  openAuth('login');
  $('#auth-error').textContent = message;
  $('#auth-error').hidden = false;
}

// ปุ่ม Google แสดงตลอด ถ้าเซิร์ฟเวอร์ยังตั้งค่าไม่ครบ บอกให้ชัดว่าขาดอะไร
$('#google-login').addEventListener('click', (e) => {
  if (googleLogin && inApp) { e.preventDefault(); appGoogleLogin().catch(() => openAuthWithError('เปิดหน้าเข้าสู่ระบบไม่ได้ ลองใหม่อีกครั้ง')); return; }
  if (googleLogin) return;
  e.preventDefault();
  const what = googleMissing.length ? ` (ยังไม่มี ${googleMissing.join(' และ ')})` : '';
  $('#auth-error').textContent = `การเข้าสู่ระบบด้วย Google ยังไม่พร้อม: ผู้ดูแลเว็บต้องใส่ค่า Google ใน Cloudflare ก่อน${what} ระหว่างนี้ใช้ชื่อผู้ใช้และรหัสผ่านไปก่อนได้`;
  $('#auth-error').hidden = false;
});

// ปัดเปลี่ยนหน้า ปัดกลับ และปัดปิดหน้าต่าง: เฉพาะเครื่องที่มีจอสัมผัส โหลดไม่ได้ก็ยังใช้ปุ่มได้ตามเดิม
if (navigator.maxTouchPoints > 0 || 'ontouchstart' in window) {
  import('./swipe.js').then(({ setupSwipe }) => {
    swipe = setupSwipe({
      view: () => currentView,
      show,
      loggedIn: () => !!me,
      // ในห้องแชท: กำลังเลือก แก้ หรือเปิดเมนูข้อความอยู่ ไม่ให้ปัดออก
      busy: () => !!picking || !!$('#msg-menu') || !!document.querySelector('#view-chat.active .msg-edit'),
      // วาดหน้าที่จะโผล่จากข้อมูลที่มีในเครื่อง ยังไม่ถามเซิร์ฟเวอร์จนกว่าจะเปลี่ยนหน้าจริง
      prepare(view) {
        if (view === 'chats') { if (chats.length) renderChatList(); else if (!$('#chat-list').innerHTML) $('#chat-list').innerHTML = '<p class="loading">กำลังโหลด…</p>'; }
        if (view === 'lab') renderLab();
        if (view === 'profile') renderProfilePage();
      },
      asksFirst: (modal) => modal.id === 'pf-edit-modal' && !!pfSaved && pfSnapshot() !== pfSaved,
      closeModal: (modal) => modal.querySelector('.modal-backdrop').click(),
    });
  }).catch((e) => console.warn('swipe', e));
}

init().catch((e) => {
  console.error('init', e);
  if ($('#boot')) window.__boot?.fail('broken'); // หน้าเว็บกับ app.js อาจเป็นคนละรุ่นกันช่วงเพิ่งอัปเดต
});
