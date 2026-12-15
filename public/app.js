// Buddy AI — หน้าเว็บ (เฟส 2: บัญชีผู้ใช้ + แชทเก็บบนเซิร์ฟเวอร์)
const LEVELS = {
  1: { ico: '🍬', name: 'หวานละมุน', desc: 'อบอุ่น อ่อนโยน สบายใจ' },
  2: { ico: '🔥', name: 'เผ็ดร้อน', desc: 'หยอก แซว หึง ดราม่า' },
  3: { ico: '🌪️', name: 'พายุอารมณ์', desc: 'ความลับ หักมุม อารมณ์แรง' },
  4: { ico: '☠️', name: 'โซนอันตราย', desc: 'ระทึกสุดขั้ว มืดหม่น ลุ้นตลอด' },
};
const LOCAL_KEY = 'buddyai:v2';

const $ = (sel) => document.querySelector(sel);
const local = loadLocal();
let me = null;          // ผู้ใช้ที่ล็อกอินอยู่
let buddies = [];
let chats = [];         // รายการแชทของฉัน (ไม่มีข้อความ)
let current = null;     // { buddy, chat }
let sending = false;
let afterLogin = null;  // งานที่รอทำหลังล็อกอิน
let authMode = 'login';
let googleLogin = false;
let googleMissing = [];

/* ---------- ข้อมูลในเครื่อง (แค่สถานะหน้าแจ้งเตือน) ---------- */
function loadLocal() {
  try { return { seenGate: false, ...JSON.parse(localStorage.getItem(LOCAL_KEY)) }; }
  catch { return { seenGate: false }; }
}
function saveLocal() {
  try { localStorage.setItem(LOCAL_KEY, JSON.stringify(local)); } catch {}
}

/* ---------- เรียก API ---------- */
async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(path, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
    credentials: 'same-origin',
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && me && !path.startsWith('/api/auth/')) {
    setMe(null);
    openAuth('login');
  }
  if (!res.ok) {
    const err = new Error(data.error || `เซิร์ฟเวอร์ตอบกลับ ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return data;
}

/* ---------- ตัวช่วย ---------- */
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const userName = () => me?.displayName || 'คุณ';
function fillVars(text, charName) {
  return String(text || '').replace(/\{\{\s*(user|char|buddy)\s*\}\}/gi, (_, v) =>
    v.toLowerCase() === 'user' ? userName() : charName,
  );
}

// *การกระทำ* เป็นตัวเอียง ส่วนที่เหลือเป็นคำพูด
function rich(text) {
  return text
    .split(/(\*[^*]+\*)/g)
    .filter((p) => p !== '')
    .map((p) => (/^\*[^*]+\*$/.test(p)
      ? `<span class="act">${esc(p.slice(1, -1).trim())}</span>`
      : `<span class="say">${esc(p)}</span>`))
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
  const hair = b.gender === 'หญิง'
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
  return `<figure><svg viewBox="0 0 100 100" preserveAspectRatio="none" width="100%" height="100%">
      <defs><linearGradient id="${gid}" gradientTransform="rotate(${[0, 60, 120][i % 3]} .5 .5)">
        <stop offset="0" stop-color="${c2}"/><stop offset="1" stop-color="${c1}"/></linearGradient></defs>
      <rect width="100" height="100" fill="url(#${gid})"/>
      <circle cx="${25 + i * 25}" cy="30" r="18" fill="#fff" opacity=".08"/>
    </svg><figcaption>${esc(caption)}</figcaption></figure>`;
}

/* ---------- การนำทาง ---------- */
function show(view) {
  if ((view === 'chats') && !me) return openAuth('login', () => show(view));
  document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v.id === `view-${view}`));
  document.querySelectorAll('[data-nav]').forEach((b) => b.classList.toggle('active', b.dataset.nav === view));
  document.body.classList.toggle('in-chat', view === 'chat');
  if (view === 'chats') loadChatList();
  if (view === 'settings') renderSettings();
  window.scrollTo(0, 0);
}

function level() { return me?.level || 1; }

function applyLevel() {
  const lv = LEVELS[level()];
  document.body.dataset.level = level();
  document.querySelectorAll('[data-level-pill]').forEach((el) => (el.textContent = `${lv.ico} ${lv.name}`));
}

let promptPanelFor = undefined;
function setMe(user) {
  me = user;
  $('#user-chip').textContent = me ? `@${me.username}` : 'เข้าสู่ระบบ';
  applyLevel();
  renderSettings();
  // โหลดช่อง System Prompt ใหม่เมื่อเปลี่ยนบัญชี
  if ((me?.id ?? null) !== promptPanelFor) {
    promptPanelFor = me?.id ?? null;
    loadPromptPanel();
  }
}

/* ---------- เข้าสู่ระบบ / สมัครสมาชิก ---------- */
function openAuth(mode = 'login', next = null) {
  afterLogin = next;
  setAuthMode(mode);
  $('#auth-error').hidden = true;
  $('#auth').hidden = false;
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
  const btn = $('#auth-submit');
  btn.disabled = true;
  try {
    const { user } = await api(`/api/auth/${authMode}`, { method: 'POST', body });
    setMe(user);
    f.reset();
    const next = afterLogin;
    closeAuth();
    toast(authMode === 'register' ? `ยินดีต้อนรับ ${user.displayName} 🎉` : `ยินดีต้อนรับกลับ ${user.displayName}`);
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
function renderGrid() {
  const q = $('#search').value.trim().toLowerCase();
  const list = buddies.filter((b) => !q || [b.name, b.job, b.tagline, ...b.tags].join(' ').toLowerCase().includes(q));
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
const latestChatFor = (buddyId) => chats.find((c) => c.buddyId === buddyId);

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
  const prev = latestChatFor(b.id);
  $('#bm-continue').hidden = !prev;
  $('#bm-continue').dataset.chat = prev ? prev.id : '';
  $('#bm-start').dataset.id = b.id;
  $('#buddy-modal').hidden = false;
}
function closeModal() { $('#buddy-modal').hidden = true; }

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

async function openChat(chatId) {
  if (!me) return openAuth('login', () => openChat(chatId));
  try {
    const { chat } = await api(`/api/chats/${chatId}`);
    enterChat(chat);
  } catch (e) {
    toast(e.message);
  }
}

function enterChat(chat) {
  const buddy = buddies.find((x) => x.id === chat.buddyId);
  if (!buddy) return toast('ไม่พบบัดดี้ตัวนี้');
  current = { buddy, chat };
  closeModal();
  $('#chat-avatar').innerHTML = portrait(buddy, 'head');
  $('#chat-name').textContent = buddy.name;
  show('chat');
  renderMessages();
  $('#input').focus();
}

function renderMessages(extraHtml = '') {
  const { buddy, chat } = current;
  const av = `<div class="av">${portrait(buddy, 'av')}</div>`;
  const msgs = chat.messages;
  const lastIdx = msgs.length - 1;
  let html = `<div class="scene"><span class="scene-label">ฉากเปิด</span>${esc(fillVars(buddy.scene, buddy.name))}</div>`;
  msgs.forEach((m, i) => {
    if (m.role === 'assistant') {
      html += `<div class="msg bot">${av}<div class="bubble">${rich(fillVars(m.content, buddy.name))}</div></div>`;
      if (i === lastIdx && i > 0 && !sending) {
        html += `<div class="msg-tools"><button type="button" data-act="regen">↻ ตอบใหม่</button></div>`;
      }
    } else {
      html += `<div class="msg user"><div class="bubble">${rich(m.content)}</div></div>`;
    }
  });
  $('#chat-messages').innerHTML = html + extraHtml;
  const sc = $('#chat-scroll');
  sc.scrollTop = sc.scrollHeight;
}

function typingHtml() {
  return `<div class="msg bot"><div class="av">${portrait(current.buddy, 'av')}</div>
    <div class="bubble"><span class="typing"><i></i><i></i><i></i></span></div></div>`;
}

async function runReply(request) {
  sending = true;
  $('#send').disabled = true;
  renderMessages(typingHtml());
  try {
    const data = await request();
    current.chat = data.chat;
    const row = chats.find((c) => c.id === data.chat.id);
    if (row) { row.preview = data.chat.preview; row.updatedAt = data.chat.updatedAt; }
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
  if (sending || !current) return;
  const input = $('#input');
  const text = input.value.trim();
  if (!text) return;
  input.value = '';
  autosize();
  // แสดงข้อความของเราทันที ระหว่างรอบัดดี้ตอบ
  current.chat.messages.push({ role: 'user', content: text });
  runReply(() => api(`/api/chats/${current.chat.id}/messages`, { method: 'POST', body: { text } }));
}

// ใช้ได้ทั้ง "ตอบใหม่" และ "ลองอีกครั้ง" (ข้อความของเราถูกบันทึกไว้แล้ว)
function regenerate() {
  if (sending || !current) return;
  const msgs = current.chat.messages;
  if (msgs[msgs.length - 1]?.role === 'assistant') msgs.pop();
  runReply(() => api(`/api/chats/${current.chat.id}/regenerate`, { method: 'POST' }));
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
async function refreshChats() {
  if (!me) { chats = []; return; }
  try { chats = (await api('/api/chats')).chats; } catch { chats = []; }
}

async function loadChatList() {
  $('#chat-list').innerHTML = '<p class="loading">กำลังโหลด…</p>';
  await refreshChats();
  const rows = chats.map((c) => ({ c, b: buddies.find((x) => x.id === c.buddyId) })).filter((r) => r.b);
  $('#chat-list').innerHTML = rows.length
    ? rows.map(({ b, c }) => `<button class="chat-row" data-open="${c.id}" type="button">
          <div class="mini">${portrait(b, 'row')}</div>
          <div class="txt"><div class="name">${esc(b.name)}</div><div class="last">${esc(fillVars(c.preview, b.name))}</div></div>
          <time>${timeAgo(c.updatedAt)}</time></button>`).join('')
    : '<p class="empty">ยังไม่มีแชท ไปทักบัดดี้ที่ลานบัดดี้ได้เลย</p>';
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
  $('#level-options').innerHTML = Object.entries(LEVELS).map(([id, lv]) => `
    <button class="level-opt" role="radio" aria-checked="${Number(id) === level()}" data-level="${id}" type="button">
      <span class="ico">${lv.ico}</span>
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
    setMe(user);
    toast(okMsg);
  } catch (e) {
    toast(e.message);
    renderSettings();
  }
}

/* ---------- เริ่มทำงาน ---------- */
function bindEvents() {
  $('#prompt-buddy-select').addEventListener('change', showBuddyPrompt);
  $('#prompt-global').addEventListener('input', updateCounters);
  $('#prompt-buddy').addEventListener('input', updateCounters);
  $('#save-global').addEventListener('click', () =>
    savePromptText({ scope: 'global', text: $('#prompt-global').value }, 'บันทึก Prompt หลักแล้ว ✅'));
  $('#save-buddy-prompt').addEventListener('click', () =>
    savePromptText({ scope: 'buddy', buddyId: $('#prompt-buddy-select').value, text: $('#prompt-buddy').value }, 'บันทึก Prompt ของบัดดี้แล้ว ✅'));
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
  $('#bottom-nav').addEventListener('click', (e) => {
    const b = e.target.closest('[data-nav]');
    if (b) show(b.dataset.nav);
  });
  $('#user-chip').addEventListener('click', () => (me ? show('settings') : openAuth('login')));
  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-open-auth]')) openAuth('login');
    if (e.target.closest('[data-close-auth]')) closeAuth();
  });
  document.querySelectorAll('[data-tab]').forEach((t) => t.addEventListener('click', () => setAuthMode(t.dataset.tab)));
  $('#auth-form').addEventListener('submit', submitAuth);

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
  $('#bm-continue').addEventListener('click', (e) => openChat(e.currentTarget.dataset.chat));
  $('#chat-back').addEventListener('click', () => show('chats'));
  $('#chat-info').addEventListener('click', () => openBuddy(current.buddy.id));
  $('#composer').addEventListener('submit', sendMessage);
  $('#insert-action').addEventListener('click', insertAction);
  $('#input').addEventListener('input', autosize);
  $('#input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && matchMedia('(pointer: fine)').matches) sendMessage(e);
  });
  $('#chat-messages').addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (b) regenerate();
  });

  $('#user-name').addEventListener('change', (e) => {
    const v = e.target.value.replace(/[{}<>]/g, '').trim();
    if (!v) { e.target.value = me.displayName; return; }
    updateMe({ displayName: v }, 'บันทึกชื่อแล้ว');
  });
  $('#level-options').addEventListener('click', (e) => {
    const o = e.target.closest('[data-level]');
    if (!o) return;
    const lv = Number(o.dataset.level);
    updateMe({ level: lv }, `เปลี่ยนเป็น ${LEVELS[lv].ico} ${LEVELS[lv].name}`);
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
  $('#logout').addEventListener('click', async () => {
    try { await api('/api/auth/logout', { method: 'POST' }); } catch {}
    setMe(null);
    chats = [];
    show('home');
    toast('ออกจากระบบแล้ว');
  });

  $('#gate-ok').addEventListener('click', () => {
    local.seenGate = true;
    saveLocal();
    $('#gate').hidden = true;
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    closeModal();
    if (!$('#auth').hidden) closeAuth();
  });
}

async function init() {
  bindEvents();
  setMe(null);
  if (!local.seenGate) $('#gate').hidden = false;
  try {
    const [b, s, m] = await Promise.all([api('/api/buddies'), api('/api/status'), api('/api/me').catch(() => ({ user: null }))]);
    buddies = b.buddies || [];
    $('#demo-banner').hidden = !s.demo;
    googleLogin = !!s.googleLogin;
    googleMissing = s.googleMissing || [];
    setMe(m.user);
  } catch {
    $('#buddy-grid').innerHTML = '<p class="empty">เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ ลองรีเฟรชอีกครั้ง</p>';
    return;
  }
  renderGrid();
  await refreshChats();
  handleGoogleReturn();
}

// กลับมาจากหน้า Google: แสดงผลแล้วลบพารามิเตอร์ออกจากลิงก์
function handleGoogleReturn() {
  const q = new URLSearchParams(location.search);
  if (q.has('login') && me) toast(`ยินดีต้อนรับ ${me.displayName} 🎉`);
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
  if (googleLogin) return;
  e.preventDefault();
  const what = googleMissing.length ? ` (ยังไม่มี ${googleMissing.join(' และ ')})` : '';
  $('#auth-error').textContent = `การเข้าสู่ระบบด้วย Google ยังไม่พร้อม: ผู้ดูแลเว็บต้องใส่ค่า Google ใน Cloudflare ก่อน${what} ระหว่างนี้ใช้ชื่อผู้ใช้และรหัสผ่านไปก่อนได้`;
  $('#auth-error').hidden = false;
});

init();
