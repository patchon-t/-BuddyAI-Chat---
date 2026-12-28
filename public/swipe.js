// การปัดด้วยนิ้ว: หน้าจอเลื่อนตามนิ้ว ปล่อยแล้วไปต่อหรือเด้งกลับเอง
//   เมนูหลัก      ปัดซ้ายขวา = เปลี่ยนเมนู
//   ห้องแชท ตั้งค่า  ปัดขวา    = กลับ
//   หน้าต่าง (.can-swipe)  ปัดลง = ปิด · หน้าบัดดี้ปัดขวาปิดได้ด้วย
// ไฟล์นี้โหลดแยกจาก app.js ถ้าโหลดไม่ได้ แอปยังใช้ปุ่มเดิมได้ครบ

const TABS = ['home', 'chats', 'lab', 'profile'];
const GUEST_TABS = ['home', 'profile'];              // ยังไม่ล็อกอิน: ข้ามเมนูที่ต้องล็อกอิน ปัดแล้วหน้าล็อกอินจะได้ไม่เด้ง
const BACK = { chat: 'chats', settings: 'profile' }; // หน้าที่ปัดขวาเพื่อกลับ
const LOCK = 8;       // ขยับเกินเท่านี้ (px) จึงตัดสินว่าปัดไปทางไหน
const EASE = 'cubic-bezier(.2,.8,.3,1)';

/** app: { view(), show(view), loggedIn(), busy(), prepare(view), asksFirst(modal), closeModal(modal) } */
export function setupSwipe(app) {
  const root = document.querySelector('.app');
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  // เปิดในเบราว์เซอร์: ขอบจอเป็นท่าย้อนกลับของเครื่อง ไม่แย่ง · เปิดจากไอคอนหน้าจอหลักไม่มีแถบนั้น
  const edge = navigator.standalone || matchMedia('(display-mode: standalone)').matches ? 0 : 20;
  let s = null;        // การปัดที่กำลังทำอยู่
  let eatClick = false; // คลิกที่ตามหลังการปัด ไม่นับเป็นการแตะปุ่ม

  const viewEl = (v) => document.getElementById(`view-${v}`);
  const openModal = () => [...document.querySelectorAll('.modal:not([hidden])')].pop() || null;

  /* ---------- เริ่มแตะ ---------- */

  // แตะบนของที่ต้องลากเองหรือเลื่อนข้างได้ ปล่อยให้ทำงานแบบเดิม
  function grabbed(target, box) {
    if (target.closest('input, textarea, select, canvas, [contenteditable], [data-no-swipe]')) return 'all';
    for (let el = target; el && el !== box; el = el.parentElement) {
      if (el.scrollWidth > el.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(el).overflowX)) return 'x';
    }
    return '';
  }
  // เนื้อหาในหน้าต่างอยู่บนสุดแล้วหรือยัง: ยังไม่ถึงบนสุด การลากลงคือการเลื่อนอ่าน
  function atTop(target, modal) {
    for (let el = target; el && el !== modal; el = el.parentElement) if (el.scrollTop > 0) return false;
    return true;
  }

  function begin(e, plan) {
    const t = e.touches[0];
    const target = e.target;
    s = { ...plan, id: t.identifier, target, x: t.clientX, y: t.clientY, trail: [], locked: '', d: 0 };
    // ผูกกับชิ้นที่แตะโดยตรง: ถ้าชิ้นนั้นถูกวาดใหม่ระหว่างปัด เหตุการณ์ยังมาถึง
    if (!s.modal) target.addEventListener('touchmove', onMove, { passive: true });
    target.addEventListener('touchend', onEnd);
    target.addEventListener('touchcancel', onCancel);
  }
  function unhook() {
    s.target.removeEventListener('touchmove', onMove);
    s.target.removeEventListener('touchend', onEnd);
    s.target.removeEventListener('touchcancel', onCancel);
  }

  document.addEventListener('touchstart', (e) => {
    eatClick = false;
    const t = e.touches[0];
    let at = e.target;
    if (s) {
      if (s.settle) { s.settle(); at = document.elementFromPoint(t.clientX, t.clientY) || at; } // ปัดต่อได้เลย ไม่ต้องรอภาพเคลื่อนไหวจบ
      else if (e.touches.length > 1) return cancel(); // นิ้วที่สอง = ซูม ไม่ใช่ปัด
      else stop();
    }
    if (e.touches.length !== 1 || (window.visualViewport?.scale || 1) > 1.01) return;
    if (document.body.classList.contains('dream-open') || document.getElementById('boot')) return;
    const x = t.clientX;
    const nearEdge = x < edge || x > innerWidth - edge;
    const modal = openModal();
    if (modal) {
      const card = modal.querySelector('.sheet, .gate-card');
      if (!modal.classList.contains('can-swipe') || !card?.contains(at)) return;
      const g = grabbed(at, modal);
      if (g === 'all') return;
      begin(e, { modal, card, down: atTop(at, modal), right: modal.classList.contains('swipe-right') && !g && !nearEdge });
      return;
    }
    const from = app.view();
    const cur = viewEl(from);
    // ที่ว่างใต้หน้าสั้นๆ (เช่น ยังไม่มีแชท) ก็ปัดได้ จึงไม่ได้ดูแค่ว่าแตะโดนตัวหน้า
    const inPage = root.contains(at) || at === document.body || at === document.documentElement;
    if (nearEdge || !cur || !inPage || at.closest('#bottom-nav') || app.busy() || grabbed(at, root)) return;
    // กำลังพิมพ์ในช่องค้นหาหรือฟอร์ม: ไม่เปลี่ยนหน้า (ห้องแชทเก็บข้อความที่พิมพ์ค้างไว้ให้อยู่แล้ว)
    if (from !== 'chat' && document.body.classList.contains('is-typing')) return;
    if (BACK[from]) return begin(e, { cur, from, prev: BACK[from], next: null, over: true });
    const tabs = app.loggedIn() ? TABS : GUEST_TABS;
    const i = tabs.indexOf(from);
    if (i >= 0) begin(e, { cur, from, prev: tabs[i - 1] || null, next: tabs[i + 1] || null });
  }, { passive: true });

  /* ---------- ลาก ---------- */

  function onMove(e) {
    if (!s || s.settle) return;
    const t = [...e.touches].find((p) => p.identifier === s.id);
    if (!t) return;
    let dx = t.clientX - s.x;
    let dy = t.clientY - s.y;
    if (!s.locked) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < LOCK) return;
      const side = Math.abs(dx) > Math.abs(dy);
      if (s.modal) s.locked = side ? (s.right && dx > 0 ? 'x' : '') : (s.down && dy > 0 ? 'y' : '');
      else if (side && !(getSelection()?.toString()) && !app.busy()) s.locked = 'x';
      if (!s.locked) { unhook(); s = null; return; }  // เลื่อนอ่านตามปกติ
      eatClick = true;
      s.x = t.clientX; s.y = t.clientY;               // เริ่มนับจากตรงนี้ หน้าจอจะได้ไม่กระตุก
      dx = dy = 0;
      s.size = s.modal ? (s.locked === 'y' ? s.card.offsetHeight : s.card.offsetWidth) : root.clientWidth;
      if (!s.modal) s.cur.classList.add('swipe-cur');
    }
    if (s.modal && e.cancelable) e.preventDefault();
    const d = s.locked === 'x' ? dx : dy;
    const now = performance.now();
    s.trail.push([now, d]);
    while (s.trail.length > 2 && now - s.trail[0][0] > 90) s.trail.shift();
    if (s.modal) paintModal(Math.max(0, d)); else paintViews(d);
  }
  document.querySelectorAll('.modal.can-swipe').forEach((m) => m.addEventListener('touchmove', onMove, { passive: false }));

  // วางหน้าที่จะไปไว้ข้างๆ (หรือข้างใต้ถ้าเป็นการย้อนกลับ) เฉพาะตอนปัด
  function setPeek(view) {
    if (s.peekView === view) return;
    dropPeek();
    if (!view) return;
    app.prepare(view);
    const el = viewEl(view);
    el.style.top = `${window.scrollY}px`;
    el.classList.add('swipe-peek');
    s.peek = el;
    s.peekView = view;
    if (s.over) {
      s.cur.classList.add('swipe-over');
      if (s.from === 'chat') { document.body.classList.add('swipe-nav'); markNav(view); }
    }
  }
  function dropPeek() {
    if (!s.peek) return;
    s.peek.classList.remove('swipe-peek');
    s.peek.removeAttribute('style');
    s.peek = s.peekView = null;
  }
  const markNav = (view) => document.querySelectorAll('[data-nav]').forEach((b) => b.classList.toggle('active', b.dataset.nav === view));

  function paintViews(d) {
    const view = d > 0 ? s.prev : d < 0 ? s.next : s.peekView;
    setPeek(view);
    // ไม่มีหน้าให้ไป: ขยับหนืดๆ ให้รู้ว่าสุดแล้ว
    if (!view) d = Math.sign(d) * 46 * (1 - Math.exp(-Math.abs(d) / 160));
    s.d = Math.max(-s.size, Math.min(s.size, d));
    place(s.d);
  }
  function place(d) {
    const w = s.size;
    s.cur.style.transform = d ? `translate3d(${d}px,0,0)` : '';
    if (!s.peek) return;
    if (s.over) {
      s.peek.style.transform = `translate3d(${(d / w - 1) * w * 0.25}px,0,0)`;
      s.peek.style.opacity = String(0.45 + 0.55 * (d / w));
    } else s.peek.style.transform = `translate3d(${d + (s.peekView === s.prev ? -w : w)}px,0,0)`;
  }
  function paintModal(d) {
    s.d = d;
    s.card.style.transform = d ? (s.locked === 'x' ? `translate3d(${d}px,0,0)` : `translate3d(0,${d}px,0)`) : '';
    s.modal.querySelector('.modal-backdrop').style.opacity = String(1 - 0.85 * Math.min(1, d / s.size));
  }

  /* ---------- ปล่อยนิ้ว ---------- */

  function onEnd(e) {
    if (!s || s.settle || [...e.touches].some((p) => p.identifier === s.id)) return;
    if (!s.locked) { unhook(); s = null; return; }
    const [t0, d0] = s.trail[0] || [0, 0];
    const [t1, d1] = s.trail[s.trail.length - 1] || [0, 0];
    // หยุดนิ้วค้างก่อนปล่อย = ไม่ได้สะบัด
    const v = performance.now() - t1 > 90 || t1 === t0 ? 0 : (d1 - d0) / (t1 - t0);
    const dir = Math.sign(s.d);
    const far = Math.abs(s.d);
    const ahead = v * dir;
    const flick = ahead > 0.4 && far > 20;
    const need = s.modal && s.locked === 'y' ? Math.min(150, s.size * 0.3) : s.size * 0.35;
    const go = (s.modal || s.peek) && ahead > -0.2 && (flick || far > need);
    release(!!go, Math.abs(v));
  }
  function onCancel() { cancel(); }
  function cancel() {
    if (!s || s.settle) return;
    if (s.locked) release(false, 0); else { unhook(); s = null; }
  }

  function release(go, v) {
    unhook();
    const { modal, card, cur, peek, peekView } = s;
    // ปิดหน้าต่างที่ยังไม่บันทึก: เด้งกลับที่เดิมก่อน แล้วค่อยถาม
    const ask = go && modal && app.asksFirst(modal);
    if (ask) go = false;
    setTimeout(() => { eatClick = false; }, 400);
    const end = go ? Math.sign(s.d) * s.size : 0;
    const ms = still.matches ? 0 : Math.round(Math.max(130, Math.min(280, Math.abs(end - s.d) / Math.max(v, 1.1))));
    const parts = modal ? [card, modal.querySelector('.modal-backdrop')] : [cur, peek].filter(Boolean);
    void root.offsetWidth; // สะบัดเร็วมากจนยังไม่ทันได้วาด: ให้มีจุดเริ่มก่อน จะได้เลื่อนไม่ใช่กระโดด
    parts.forEach((el) => { el.style.transition = `transform ${ms}ms ${EASE}, opacity ${ms}ms ${EASE}`; });
    if (modal) {
      const axis = s.locked;
      card.style.transform = axis === 'x' ? `translate3d(${end}px,0,0)` : `translate3d(0,${end}px,0)`;
      parts[1].style.opacity = go ? '0' : '1';
    } else {
      if (go) { markNav(peekView); if (document.activeElement?.closest?.('#view-chat')) document.activeElement.blur(); }
      place(end);
    }
    let timer = 0;
    s.settle = () => {
      clearTimeout(timer);
      clean();
      if (go && modal) app.closeModal(modal);
      else if (go) { app.show(peekView); viewEl(peekView).classList.add('swiped-in'); }
      else if (ask) app.closeModal(modal);
    };
    if (ms) timer = setTimeout(() => s?.settle?.(), ms + 20); else s.settle();
  }

  // คืนทุกอย่างเป็นปกติ ไม่เหลือสไตล์ค้าง
  function clean() {
    if (!s) return;
    const { modal, card, cur } = s;
    if (modal) [card, modal.querySelector('.modal-backdrop')].forEach((el) => { el.style.transform = el.style.transition = el.style.opacity = ''; });
    else {
      dropPeek();
      cur.style.transform = cur.style.transition = '';
      cur.classList.remove('swipe-cur', 'swipe-over');
      document.body.classList.remove('swipe-nav');
    }
    s = null;
  }
  /** หยุดทันที ใช้ตอนแอปเปลี่ยนหน้าเองระหว่างที่นิ้วยังลากอยู่ */
  function stop() { if (s) { unhook(); clean(); } }

  document.addEventListener('click', (e) => {
    if (!eatClick || !e.isTrusted) return;
    eatClick = false;
    e.preventDefault();
    e.stopPropagation();
  }, true);

  return { stop };
}
