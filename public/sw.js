// ตัวช่วยของเบราว์เซอร์ ทำหน้าที่เดียว: เปิดเว็บแล้วเซิร์ฟเวอร์ไม่ตอบเลย (หรือเน็ตหลุด) ให้เห็น offline.html ที่ลองต่อใหม่เอง
// แทนหน้า error ของเบราว์เซอร์ · ไม่เก็บไฟล์ของแอปและไม่ยุ่งกับ /api จึงไม่มีทางได้แอปรุ่นเก่าค้าง
// แก้ offline.html เมื่อไร ให้เพิ่มเลขรุ่นตรงนี้ด้วย เครื่องผู้เล่นถึงจะเก็บหน้าใหม่
const CACHE = 'buddyai-offline-1';
const PAGE = '/offline.html';

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const res = await fetch(PAGE, { cache: 'reload' });
    if (!res.ok) throw new Error(`offline page ${res.status}`);
    // สร้างคำตอบใหม่ เพราะเบราว์เซอร์ไม่ยอมใช้คำตอบที่ผ่านการเปลี่ยนที่อยู่ (/offline.html ไป /offline) มาเปิดเป็นหน้าเว็บ
    const page = new Response(await res.text(), { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
    await (await caches.open(CACHE)).put(PAGE, page);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('buddyai-offline-') && k !== CACHE) await caches.delete(k);
    // ให้เบราว์เซอร์ขอหน้าเว็บไปพร้อมกับปลุกตัวช่วยนี้ การเปิดเว็บปกติจะได้ไม่ช้าลง
    // หน้าอื่นที่ตัวช่วยนี้ไม่ได้ตอบเองจะถูกขอสองครั้ง: เส้นทางที่ทำงานซ้ำไม่ได้ต้องข้ามคำขอล่วงหน้า (ดู isPreload ใน src/google.js)
    await self.registration.navigationPreload?.enable();
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.mode !== 'navigate' || e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname !== '/' && url.pathname !== '/index.html') return;
  e.respondWith(openPage(e));
});

async function openPage(e) {
  let res = null;
  try {
    res = (await e.preloadResponse) || (await fetch(e.request));
    if (res.status < 500) return res;
  } catch { /* ติดต่อเซิร์ฟเวอร์ไม่ได้ */ }
  return (await caches.match(PAGE)) || res || Response.error();
}
