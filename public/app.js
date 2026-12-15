// Buddy AI — หน้าเว็บ (เฟส 1)
const LEVELS = {
  1: { ico: '🍬', name: 'หวานละมุน', desc: 'อบอุ่น อ่อนโยน สบายใจ' },
  2: { ico: '🔥', name: 'เผ็ดร้อน', desc: 'หยอก แซว หึง ดราม่า' },
  3: { ico: '🌪️', name: 'พายุอารมณ์', desc: 'ความลับ หักมุม อารมณ์แรง' },
  4: { ico: '☠️', name: 'โซนอันตราย', desc: 'ระทึกสุดขั้ว มืดหม่น ลุ้นตลอด' },
};
const STORE_KEY = 'buddyai:v1';

const $ = (sel) => document.querySelector(sel);
const state = loadState();
let buddies = [];
let current = null;   // บัดดี้ที่กำลังคุย
let sending = false;

/* ---------- เก็บข้อมูลในเครื่อง ---------- */
function loadState() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE_KEY));
    if (s && typeof s === 'object') return { userName: '', level: 1, chats: {}, seenGate: false, ...s };
  } catch {}
  return { userName: '', level: 1, chats: {}, seenGate: false };
}
function save() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); }
  catch { toast('พื้นที่เก็บข้อมูลในเครื่องเต็ม'); }
}

/* ---------- ตัวช่วย ---------- */
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const userName = () => state.userName.trim() || 'เพื่อน';
function fillVars(text, charName) {
  return String(text || '').replace(/\{\{\s*(user|char|buddy)\s*\}\}/gi, (_, v) =>
    v.toLowerCase() === 'user' ? userName() : charName,
  );
}

// แปลงข้อความ: *การกระทำ* เป็นตัวเอียง ส่วนที่เหลือเป็นคำพูด
function rich(text) {
  return text
    .split(/(\*[^*]+\*)/g)
    .filter((p) => p !== '')
    .map((p) => {
      if (/^\*[^*]+\*$/.test(p)) return `<span class="act">${esc(p.slice(1, -1).trim())}</span>`;
      return `<span class="say">${esc(p)}</span>`;
    })
    .join('')
    .replace(/\n/g, '<br>');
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
  const [c1, c2] = b.colors;
  const gid = `g-${b.id}-${id}`;
  const longHair = b.gender === 'หญิง';
  const hair = longHair
    ? `<path d="M58 98c0-30 18-50 42-50s42 20 42 50v62c-8 4-16 6-22 6V112H80v54c-6 0-14-2-22-6z" fill="#0d0a10" opacity=".85"/>`
    : `<path d="M64 92c0-24 16-40 36-40s36 16 36 40c-6-10-18-16-36-16s-30 6-36 16z" fill="#0d0a10" opacity=".85"/>`;
  return `<svg viewBox="0 0 200 266" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${esc(b.name)}">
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

function sceneArt(b, caption, i) {
  const [c1, c2] = b.colors;
  const gid = `s-${b.id}-${i}`;
  const angle = [0, 60, 120][i % 3];
  return `<figure><svg viewBox="0 0 100 100" preserveAspectRatio="none" width="100%" height="100%">
      <defs><linearGradient id="${gid}" gradientTransform="rotate(${angle} .5 .5)">
        <stop offset="0" stop-color="${c2}"/><stop offset="1" stop-color="${c1}"/></linearGradient></defs>
      <rect width="100" height="100" fill="url(#${gid})"/>
      <circle cx="${25 + i * 25}" cy="30" r="18" fill="#fff" opacity=".08"/>
    </svg><figcaption>${esc(caption)}</figcaption></figure>`;
}

/* ---------- การนำทาง ---------- */
function show(view) {
  document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v.id === `view-${view}`));
  document.querySelectorAll('[data-nav]').forEach((b) => b.classList.toggle('active', b.dataset.nav === view));
  document.body.classList.toggle('in-chat', view === 'chat');
  if (view === 'chats') renderChatList();
  window.scrollTo(0, 0);
}

function applyLevel() {
  const lv = LEVELS[state.level] || LEVELS[1];
  document.body.dataset.level = state.level;
  document.querySelectorAll('[data-level-pill]').forEach((el) => (el.textContent = `${lv.ico} ${lv.name}`));
}

/* ---------- ลานบัดดี้ ---------- */
function renderGrid() {
  const q = $('#search').value.trim().toLowerCase();
  const list = buddies.filter((b) =>
    !q || [b.name, b.job, b.tagline, ...b.tags].join(' ').toLowerCase().includes(q),
  );
  $('#buddy-grid').innerHTML = list.length
    ? list.map((b) => `
      <button class="card" data-buddy="${b.id}" type="button">
        <div class="card-img">${portrait(b, 'card')}<span class="age">${b.age} ปี</span></div>
        <div class="card-body">
          <div class="card-name">${esc(b.name)}</div>
          <div class="card-job">${esc(b.job)}</div>
          <div class="card-tagline">${esc(fillVars(b.tagline, b.name))}</div>
        </div>
      </button>`).join('')
    : '<p class="empty">ไม่พบบัดดี้ที่ค้นหา</p>';
}

/* ---------- หน้าต่างแนะนำบัดดี้ ---------- */
function openBuddy(id) {
  const b = buddies.find((x) => x.id === id);
  if (!b) return;
  $('#bm-hero').innerHTML = portrait(b, 'hero');
  $('#bm-name').textContent = b.name;
  $('#bm-meta').textContent = `${b.gender} · ${b.age} ปี · ${b.job}`;
  $('#bm-tagline').textContent = fillVars(b.tagline, b.name);
  $('#bm-tags').innerHTML = b.tags.map((t) => `<span class="tag">${esc(t)}</span>`).join('');
  $('#bm-gallery').innerHTML = b.gallery.map((c, i) => sceneArt(b, c, i)).join('');
  $('#bm-info').textContent = fillVars(b.publicInfo, b.name);
  $('#bm-note').textContent = fillVars(b.creatorNote, b.name);
  $('#bm-creator').textContent = `ปั้นโดย @${b.creator}`;
  const hasChat = !!state.chats[b.id];
  $('#bm-continue').hidden = !hasChat;
  $('#bm-start').dataset.id = b.id;
  $('#bm-continue').dataset.id = b.id;
  $('#buddy-modal').hidden = false;
}
function closeModal() { $('#buddy-modal').hidden = true; }

/* ---------- ห้องแชท ---------- */
function startNewChat(id) {
  const b = buddies.find((x) => x.id === id);
  if (state.chats[id] && state.chats[id].messages.length > 1 &&
      !confirm(`เริ่มแชทใหม่กับ ${b.name}? แชทเดิมจะถูกลบ`)) return;
  state.chats[id] = {
    startedAt: Date.now(),
    updatedAt: Date.now(),
    messages: [{ role: 'assistant', content: b.firstMessage, opening: true }],
  };
  save();
  openChat(id);
}

function openChat(id) {
  current = buddies.find((x) => x.id === id);
  if (!current || !state.chats[id]) return;
  closeModal();
  $('#chat-avatar').innerHTML = portrait(current, 'head');
  $('#chat-name').textContent = current.name;
  show('chat');
  renderMessages();
  $('#input').focus();
}

function renderMessages(extraHtml = '') {
  const chat = state.chats[current.id];
  const av = `<div class="av">${portrait(current, 'av')}</div>`;
  const lastIdx = chat.messages.length - 1;
  let html = `<div class="scene"><span class="scene-label">ฉากเปิด</span>${esc(fillVars(current.scene, current.name))}</div>`;
  chat.messages.forEach((m, i) => {
    const text = m.role === 'assistant' ? fillVars(m.content, current.name) : m.content;
    if (m.role === 'assistant') {
      html += `<div class="msg bot">${av}<div class="bubble">${rich(text)}</div></div>`;
      if (i === lastIdx && !m.opening && !sending) {
        html += `<div class="msg-tools"><button type="button" data-act="regen">↻ ตอบใหม่</button></div>`;
      }
    } else {
      html += `<div class="msg user"><div class="bubble">${rich(text)}</div></div>`;
    }
  });
  $('#chat-messages').innerHTML = html + extraHtml;
  const sc = $('#chat-scroll');
  sc.scrollTop = sc.scrollHeight;
}

async function requestReply() {
  const chat = state.chats[current.id];
  sending = true;
  $('#send').disabled = true;
  const av = `<div class="av">${portrait(current, 'av')}</div>`;
  renderMessages(`<div class="msg bot">${av}<div class="bubble"><span class="typing"><i></i><i></i><i></i></span></div></div>`);

  try {
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        buddyId: current.id,
        userName: userName(),
        level: state.level,
        messages: chat.messages.map((m) => ({
          role: m.role,
          content: m.role === 'assistant' ? fillVars(m.content, current.name) : m.content,
        })),
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `เซิร์ฟเวอร์ตอบกลับ ${res.status}`);
    chat.messages.push({ role: 'assistant', content: data.reply });
    chat.updatedAt = Date.now();
    save();
    sending = false;
    renderMessages();
  } catch (e) {
    sending = false;
    renderMessages(`<div class="msg error"><div class="bubble">ส่งไม่สำเร็จ: ${esc(e.message)}</div></div>
      <div class="msg-tools"><button type="button" data-act="retry">ลองอีกครั้ง</button></div>`);
  } finally {
    $('#send').disabled = false;
  }
}

function sendMessage(e) {
  e.preventDefault();
  if (sending) return;
  const input = $('#input');
  const text = input.value.trim();
  if (!text) return;
  const chat = state.chats[current.id];
  chat.messages.push({ role: 'user', content: text });
  chat.updatedAt = Date.now();
  save();
  input.value = '';
  autosize();
  requestReply();
}

function regenerate() {
  const chat = state.chats[current.id];
  const last = chat.messages[chat.messages.length - 1];
  if (sending || !last || last.role !== 'assistant' || last.opening) return;
  chat.messages.pop();
  save();
  requestReply();
}

function insertAction() {
  const input = $('#input');
  const { selectionStart: s, selectionEnd: en, value } = input;
  const picked = value.slice(s, en);
  input.value = value.slice(0, s) + `*${picked}*` + value.slice(en);
  const pos = picked ? en + 2 : s + 1;
  input.setSelectionRange(pos, pos);
  input.focus();
  autosize();
}

function autosize() {
  const t = $('#input');
  t.style.height = 'auto';
  t.style.height = Math.min(t.scrollHeight, 140) + 'px';
}

/* ---------- แชทของฉัน ---------- */
function renderChatList() {
  const rows = Object.entries(state.chats)
    .map(([id, c]) => ({ b: buddies.find((x) => x.id === id), c }))
    .filter((r) => r.b)
    .sort((a, z) => z.c.updatedAt - a.c.updatedAt);
  $('#chat-list').innerHTML = rows.length
    ? rows.map(({ b, c }) => {
        const last = c.messages[c.messages.length - 1];
        const preview = fillVars(last.content, b.name).replace(/\*/g, '').replace(/\s+/g, ' ');
        return `<button class="chat-row" data-open="${b.id}" type="button">
          <div class="mini">${portrait(b, 'row')}</div>
          <div class="txt"><div class="name">${esc(b.name)}</div><div class="last">${esc(preview)}</div></div>
          <time>${timeAgo(c.updatedAt)}</time></button>`;
      }).join('')
    : '<p class="empty">ยังไม่มีแชท ไปทักบัดดี้ที่ลานบัดดี้ได้เลย</p>';
}

/* ---------- ตั้งค่า ---------- */
function renderSettings() {
  $('#user-name').value = state.userName;
  $('#level-options').innerHTML = Object.entries(LEVELS).map(([id, lv]) => `
    <button class="level-opt" role="radio" aria-checked="${Number(id) === Number(state.level)}" data-level="${id}" type="button">
      <span class="ico">${lv.ico}</span>
      <span><b>ระดับ ${id === '4' ? 'สูงสุด' : id} · ${lv.name}</b><span class="d">${lv.desc}</span></span>
    </button>`).join('');
}

/* ---------- เริ่มทำงาน ---------- */
function bindEvents() {
  $('#bottom-nav').addEventListener('click', (e) => {
    const b = e.target.closest('[data-nav]');
    if (b) show(b.dataset.nav);
  });
  $('#search').addEventListener('input', renderGrid);
  $('#buddy-grid').addEventListener('click', (e) => {
    const c = e.target.closest('[data-buddy]');
    if (c) openBuddy(c.dataset.buddy);
  });
  $('#chat-list').addEventListener('click', (e) => {
    const r = e.target.closest('[data-open]');
    if (r) openChat(r.dataset.open);
  });
  $('#buddy-modal').addEventListener('click', (e) => { if (e.target.closest('[data-close]')) closeModal(); });
  $('#bm-start').addEventListener('click', (e) => startNewChat(e.currentTarget.dataset.id));
  $('#bm-continue').addEventListener('click', (e) => openChat(e.currentTarget.dataset.id));
  $('#chat-back').addEventListener('click', () => show('chats'));
  $('#chat-info').addEventListener('click', () => openBuddy(current.id));
  $('#composer').addEventListener('submit', sendMessage);
  $('#insert-action').addEventListener('click', insertAction);
  $('#input').addEventListener('input', autosize);
  $('#input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && matchMedia('(pointer: fine)').matches) {
      sendMessage(e);
    }
  });
  $('#chat-messages').addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    if (b.dataset.act === 'regen') regenerate();
    if (b.dataset.act === 'retry') requestReply();
  });
  $('#user-name').addEventListener('change', (e) => {
    state.userName = e.target.value.replace(/[{}]/g, '').trim().slice(0, 40);
    e.target.value = state.userName;
    save();
    toast('บันทึกชื่อแล้ว');
  });
  $('#level-options').addEventListener('click', (e) => {
    const o = e.target.closest('[data-level]');
    if (!o) return;
    state.level = Number(o.dataset.level);
    save();
    applyLevel();
    renderSettings();
    toast(`เปลี่ยนเป็น ${LEVELS[state.level].ico} ${LEVELS[state.level].name}`);
  });
  $('#clear-data').addEventListener('click', () => {
    if (!confirm('ลบแชททั้งหมดในเครื่องนี้?')) return;
    state.chats = {};
    save();
    toast('ลบแชททั้งหมดแล้ว');
  });
  $('#gate-ok').addEventListener('click', () => {
    state.seenGate = true;
    save();
    $('#gate').hidden = true;
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });
}

async function init() {
  bindEvents();
  applyLevel();
  renderSettings();
  if (!state.seenGate) $('#gate').hidden = false;
  try {
    const [bRes, sRes] = await Promise.all([fetch('/api/buddies'), fetch('/api/status')]);
    buddies = (await bRes.json()).buddies || [];
    const status = await sRes.json();
    $('#demo-banner').hidden = !status.demo;
  } catch {
    $('#buddy-grid').innerHTML = '<p class="empty">เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ ลองรีเฟรชอีกครั้ง</p>';
    return;
  }
  renderGrid();
}

init();
