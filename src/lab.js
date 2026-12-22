// Buddy Lab — ทุกคนปั้นบัดดี้เองได้
// เก็บบัดดี้ในตาราง buddies (ข้อมูลทั้งหมดอยู่ในคอลัมน์ data แบบ JSON) และรูปในตาราง images
import { BUDDIES, findBuddy } from './buddies.js';
import { newId, now } from './db.js';
import { isAdmin } from './prompts-store.js';
import { getSettings } from './settings.js';

export const MAX_BUDDIES_PER_USER = 20;
export const MAX_IMAGES_PER_USER = 80;
export const MAX_IMAGE_BYTES = 400 * 1024;
export const HIDE_AFTER_REPORTS = 5;
const IMAGE_TYPES = ['image/webp', 'image/jpeg', 'image/png'];
const ID_RE = /^b_[a-f0-9]{24}$/;
const IMG_RE = /^[a-f0-9]{24}$/;

const COLORS = [
  ['#1f2937', '#4b5563'], ['#4c1d95', '#be185d'], ['#0f766e', '#0284c7'],
  ['#7c2d12', '#ea580c'], ['#1e3a8a', '#6d28d9'], ['#831843', '#f472b6'],
];

const httpError = (status, message) => Object.assign(new Error(message), { status });

/* ---------- ตรวจข้อมูลจากฟอร์ม ---------- */
const LIMITS = {
  name: [1, 40], job: [1, 60], gender: [1, 20], tagline: [0, 150], creatorNote: [0, 500],
  publicInfo: [1, 3000], personality: [1, 15000], scene: [0, 1000], firstMessage: [1, 2000],
  speechSelf: [0, 12], speechYou: [0, 12], speechStyle: [0, 600], statusLine: [0, 200], systemPrompt: [0, 8000],
};
const LABELS = {
  name: 'ชื่อบัดดี้', job: 'อาชีพ', gender: 'เพศ', tagline: 'คำโปรย', creatorNote: 'โน้ตจากผู้ปั้น',
  publicInfo: 'ข้อมูลสาธารณะ', personality: 'นิสัยใจคอ', scene: 'ฉากเปิด', firstMessage: 'ข้อความแรก',
  speechSelf: 'สรรพนามแทนตัวเอง', speechYou: 'สรรพนามเรียกผู้เล่น', speechStyle: 'สไตล์การพูด', statusLine: 'บรรทัดสถานะ', systemPrompt: 'System Prompt',
};

const clean = (v) => String(v ?? '').replace(/\r\n/g, '\n').replace(/[<>]/g, '').trim();

export const MAX_SIDE_CHARACTERS = 5;
const SIDE_LIMITS = { name: 40, relation: 60, detail: 500 };

// ตัวละครเสริม: คนรอบตัวบัดดี้หลัก (เพื่อน ศัตรู ครอบครัว) ที่ AI ใส่เข้ามาในเรื่องได้
function validateSideCharacters(list) {
  const out = [];
  for (const c of Array.isArray(list) ? list : []) {
    const name = clean(c?.name);
    const relation = clean(c?.relation);
    const detail = clean(c?.detail);
    if (!name && !relation && !detail) continue;
    if (!name) throw httpError(400, 'ตัวละครเสริมทุกตัวต้องมีชื่อ');
    for (const [k, v] of Object.entries({ name, relation, detail })) {
      if (v.length > SIDE_LIMITS[k]) throw httpError(400, `ตัวละครเสริม ${name}: ข้อมูลยาวเกินไป`);
    }
    if (c?.age !== undefined && c?.age !== '' && c?.age !== null) {
      const age = Number(c.age);
      if (!Number.isInteger(age) || age < 1 || age > 999) throw httpError(400, `ตัวละครเสริม ${name}: อายุต้องเป็นตัวเลข`);
      out.push({ name, relation, detail, age });
    } else {
      out.push({ name, relation, detail });
    }
  }
  if (out.length > MAX_SIDE_CHARACTERS) throw httpError(400, `ใส่ตัวละครเสริมได้สูงสุด ${MAX_SIDE_CHARACTERS} ตัว`);
  return out;
}

// draft = บันทึกแบบร่าง: ต้องมีแค่ชื่อ ช่องอื่นว่างได้ (ยังเผยแพร่และคุยไม่ได้จนกว่าจะกรอกครบ)
export function validateBuddy(body, { draft = false } = {}) {
  const out = {};
  for (const [key, [min, max]] of Object.entries(LIMITS)) {
    const v = clean(body[key]);
    if (v.length < (draft && key !== 'name' ? 0 : min)) throw httpError(400, `กรุณากรอก${LABELS[key]}`);
    if (v.length > max) throw httpError(400, `${LABELS[key]}ยาวได้ไม่เกิน ${max.toLocaleString()} ตัวอักษร`);
    out[key] = v;
  }
  const age = Number(body.age);
  if (draft && (body.age === '' || body.age === null || body.age === undefined)) {
    out.age = null;
  } else if (!Number.isInteger(age) || age < 18 || age > 999) {
    throw httpError(400, 'อายุบัดดี้ต้องเป็นตัวเลข 18 ปีขึ้นไป (บัดดี้ทุกตัวต้องเป็นผู้ใหญ่)');
  } else {
    out.age = age;
  }
  out.sideCharacters = validateSideCharacters(body.sideCharacters);
  out.tags = (Array.isArray(body.tags) ? body.tags : String(body.tags || '').split(/[\s,]+/))
    .map((t) => clean(t).replace(/^#?/, '#'))
    .filter((t) => t.length > 1 && t.length <= 20)
    .slice(0, 8);
  out.avatar = IMG_RE.test(body.avatar || '') ? body.avatar : null;
  out.background = IMG_RE.test(body.background || '') ? body.background : null;
  out.gallery = (Array.isArray(body.gallery) ? body.gallery : [])
    .filter((g) => g && IMG_RE.test(g.image || ''))
    .slice(0, 6)
    .map((g) => ({ image: g.image, caption: clean(g.caption).slice(0, 60) }));
  out.emoji = [...clean(body.emoji)].slice(0, 2).join('') || '✨';
  out.visibility = body.visibility === 'public' ? 'public' : 'private';
  return out;
}

/* ---------- แปลงแถวในฐานข้อมูลเป็นบัดดี้ ---------- */
const imgUrl = (id) => (id ? `/api/images/${id}` : null);

function rowToBuddy(row, creatorName, creatorDisplay = '') {
  const d = JSON.parse(row.data);
  const colors = COLORS[parseInt(row.id.slice(-2), 16) % COLORS.length];
  return {
    id: row.id,
    userMade: true,
    creatorId: row.creator_id,
    creator: creatorName || 'ผู้ปั้นบัดดี้',
    creatorName: creatorDisplay || '',
    visibility: row.visibility,
    status: row.status,
    // ผ่านการตรวจโดยแอดมินแล้วหรือยัง (บัดดี้ที่ยังไม่ผ่าน ยังไม่ได้รางวัลครีเอเตอร์และไม่ขึ้นอันดับ)
    reviewed: !!row.reviewed_at,
    name: d.name,
    age: d.age,
    gender: d.gender,
    job: d.job,
    tags: d.tags || [],
    tagline: d.tagline || '',
    creatorNote: d.creatorNote || '',
    colors,
    emoji: d.emoji || '✨',
    avatarUrl: imgUrl(d.avatar),
    backgroundUrl: imgUrl(d.background),
    gallery: (d.gallery || []).map((g) => ({ url: imgUrl(g.image), caption: g.caption })),
    publicInfo: d.publicInfo,
    personality: d.personality,
    scene: d.scene || '',
    firstMessage: d.firstMessage,
    sideCharacters: d.sideCharacters || [],
    hasDraft: !!row.draft,
    systemPrompt: d.systemPrompt || '',
    speech: {
      self: d.speechSelf || (d.gender === 'หญิง' ? 'ฉัน' : 'ผม'),
      you: d.speechYou || 'คุณ',
      style: d.speechStyle || 'เป็นธรรมชาติตามนิสัย',
      status: d.statusLine || '',
    },
    raw: d,
    updatedAt: row.updated_at,
  };
}

// ข้อมูลที่ส่งให้หน้าเว็บ (ไม่มี system prompt วิธีพูดภายใน และช่องยาวๆ ที่หน้าเว็บไม่ได้ใช้
// ช่องนิสัยยาวได้ถึง 15,000 ตัวอักษรต่อตัว เดิมส่งของทุกตัวไปทุกครั้งที่เปิดแอป)
export function publicBuddy(b, viewer) {
  const { speech, systemPrompt, raw, creatorId, personality, firstMessage, sideCharacters, ...rest } = b;
  return { ...rest, mine: !!(viewer && creatorId && viewer.id === creatorId) };
}

const SELECT = `SELECT b.*, u.username AS creator_name, pr.public_name AS creator_display FROM buddies b
  LEFT JOIN users u ON u.id = b.creator_id LEFT JOIN profiles pr ON pr.user_id = b.creator_id`;

// หาบัดดี้ตาม id พร้อมตรวจสิทธิ์ดู: บัดดี้ส่วนตัวหรือถูกระงับ เห็นได้เฉพาะผู้ปั้นและผู้พัฒนา
export async function getBuddy(db, env, user, id) {
  const builtin = findBuddy(id);
  if (builtin) return builtin;
  if (!ID_RE.test(String(id || ''))) return null;
  return viewableBuddy(db, env, user, await db.prepare(`${SELECT} WHERE b.id = ?`).bind(id).first());
}

// แถวของบัดดี้ในแชทนี้ (อ่านพร้อมกับแชทได้ในรอบเดียว โดยยังไม่รู้ id บัดดี้)
export const chatBuddyRow = (db, chatId) =>
  db.prepare(`${SELECT} WHERE b.id = (SELECT buddy_id FROM chats WHERE id = ?)`).bind(chatId).first();
export async function chatBuddy(db, env, user, id, row) {
  return findBuddy(id) || viewableBuddy(db, env, user, row);
}

async function viewableBuddy(db, env, user, row) {
  if (!row) return null;
  const owner = user && row.creator_id === user.id;
  if (!owner && !isAdmin(env, user) && !(await isPubliclyVisible(db, row))) return null;
  return rowToBuddy(row, row.creator_name, row.creator_display);
}

// บัดดี้ที่คนอื่นเห็นได้: สาธารณะ + เผยแพร่อยู่ และถ้าแอดมินปิด "ให้ขึ้นลานก่อนตรวจ" ต้องผ่านการตรวจแล้วด้วย
export async function publicWhere(db, alias = 'b') {
  const { unreviewedPublic } = await getSettings(db);
  return `(${alias}.visibility = 'public' AND ${alias}.status = 'active'${unreviewedPublic ? '' : ` AND ${alias}.reviewed_at > 0`})`;
}

async function isPubliclyVisible(db, row) {
  if (row.visibility !== 'public' || row.status !== 'active') return false;
  const { unreviewedPublic } = await getSettings(db);
  return !!unreviewedPublic || row.reviewed_at > 0;
}

export async function listBuddies(db, env, user) {
  const { results } = await db
    .prepare(`${SELECT} WHERE ${await publicWhere(db)} OR b.creator_id = ? ORDER BY b.updated_at DESC LIMIT 300`)
    .bind(user?.id || '')
    .all();
  const made = results.map((r) => publicBuddy(rowToBuddy(r, r.creator_name, r.creator_display), user));
  return [...BUDDIES.map((b) => publicBuddy({ ...b, gallery: b.gallery.map((c) => ({ caption: c })) }, user)), ...made];
}

/* ---------- ตรวจเนื้อหาก่อนเผยแพร่ ---------- */
// ไม่ใช้ AI ตรวจแล้ว (AI ตัดสินผิดบ่อยจนเผยแพร่ไม่ได้) บัดดี้สาธารณะขึ้นลานได้ทันที แล้วเข้าคิวให้แอดมินตรวจ
// เหลือแค่ตัวกรองคำที่ชัดเจนมาก: ถ้าเจอ ไม่ปฏิเสธ แต่พักไว้ (pending) ให้แอดมินดูก่อนขึ้นลาน
const BANNED = /(18\+|nc-?17|nsfw|โป๊|เปลือย|ลามก|อนาจาร|ร่วมเพศ|มีเซ็กส์|เซ็กส์|\bsex\b|porn|โลลิ|loli|shota|เด็กประถม|ใต้อายุ|underage)/i;

export function flagBuddy(data) {
  const text = [data.name, data.job, data.tagline, data.tags.join(' '), data.creatorNote, data.publicInfo,
    data.personality, data.scene, data.firstMessage, data.systemPrompt, ...data.gallery.map((g) => g.caption),
    ...(data.sideCharacters || []).map((c) => [c.name, c.relation, c.detail].filter(Boolean).join(' '))]
    .filter(Boolean).join('\n');
  const m = text.match(BANNED);
  return m ? `มีคำที่ต้องให้แอดมินดูก่อน ("${m[0]}")` : null;
}

/* ---------- สร้าง / แก้ / ลบ ---------- */
async function assertImagesOwned(db, userId, data) {
  const ids = [data.avatar, data.background, ...data.gallery.map((g) => g.image)].filter(Boolean);
  for (const id of new Set(ids)) {
    const img = await db.prepare('SELECT owner_id FROM images WHERE id = ?').bind(id).first();
    if (!img || img.owner_id !== userId) throw httpError(400, 'ใช้ได้เฉพาะรูปที่คุณอัปโหลดเอง');
  }
}

// เผยแพร่: บันทึกได้เสมอ บัดดี้สาธารณะขึ้นลานทันที (ยังไม่ผ่านการตรวจ) แล้วรอแอดมินตรวจในแผงแอดมิน
// ถ้าเจอคำต้องห้ามที่ชัดเจน พักไว้ (pending) ไม่ขึ้นลานจนกว่าแอดมินจะอนุมัติ
function checkPublish(data) {
  if (data.visibility !== 'public') return { status: 'active', note: '' };
  const flag = flagBuddy(data);
  return flag ? { status: 'pending', note: flag } : { status: 'active', note: '' };
}

export async function createBuddy(db, env, user, body) {
  const draft = body?.draft === true;
  const data = validateBuddy(body, { draft });
  const { n } = await db.prepare('SELECT COUNT(*) AS n FROM buddies WHERE creator_id = ?').bind(user.id).first();
  if (n >= MAX_BUDDIES_PER_USER) throw httpError(400, `ปั้นบัดดี้ได้สูงสุด ${MAX_BUDDIES_PER_USER} ตัวต่อบัญชี`);
  await assertImagesOwned(db, user.id, data);
  // แบบร่างของบัดดี้ตัวใหม่: เก็บไว้ในสถานะ draft ไม่มีใครเห็นและยังคุยไม่ได้
  const review = draft ? { status: 'draft', note: '' } : checkPublish(data);
  const id = `b_${newId()}`;
  const t = now();
  const { visibility, ...rest } = data;
  await db
    .prepare('INSERT INTO buddies (id, creator_id, data, visibility, status, review_note, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(id, user.id, JSON.stringify(rest), visibility, review.status, review.note, t, t)
    .run();
  return { id, status: review.status, reviewed: false };
}

export async function ownRow(db, env, user, id) {
  if (!ID_RE.test(String(id || ''))) throw httpError(404, 'ไม่พบบัดดี้ตัวนี้');
  const row = await db.prepare('SELECT * FROM buddies WHERE id = ?').bind(id).first();
  if (!row) throw httpError(404, 'ไม่พบบัดดี้ตัวนี้');
  if (row.creator_id !== user.id && !isAdmin(env, user)) throw httpError(403, 'แก้ได้เฉพาะบัดดี้ที่คุณปั้น');
  return row;
}

export async function getEditable(db, env, user, id) {
  const row = await ownRow(db, env, user, id);
  // มีแบบร่างที่ยังไม่เผยแพร่: เปิดแบบร่างขึ้นมาแก้ต่อ (ตัวที่เผยแพร่อยู่ยังเหมือนเดิม)
  let d = JSON.parse(row.data);
  let visibility = row.visibility;
  if (row.draft) {
    try {
      const saved = JSON.parse(row.draft);
      visibility = saved.visibility || visibility;
      delete saved.visibility;
      d = saved;
    } catch { /* แบบร่างเสีย ใช้ตัวที่เผยแพร่อยู่ */ }
  }
  return {
    id: row.id, visibility, status: row.status, reviewNote: row.review_note || '', reportCount: row.report_count, reviewed: !!row.reviewed_at,
    hasDraft: !!row.draft, isDraft: row.status === 'draft', ...d,
    avatarUrl: imgUrl(d.avatar), backgroundUrl: imgUrl(d.background),
    gallery: (d.gallery || []).map((g) => ({ ...g, url: imgUrl(g.image) })),
  };
}

export async function updateBuddy(db, env, user, id, body) {
  const row = await ownRow(db, env, user, id);
  const draft = body?.draft === true;
  const data = validateBuddy(body, { draft });
  await assertImagesOwned(db, row.creator_id, data);
  if (draft) {
    const { visibility, ...rest } = data;
    if (row.status === 'draft') {
      // ยังไม่เคยเผยแพร่: แก้ตัวแบบร่างตรงๆ
      await db.prepare('UPDATE buddies SET data = ?, visibility = ?, updated_at = ? WHERE id = ?')
        .bind(JSON.stringify(rest), visibility, now(), id).run();
    } else {
      // เผยแพร่อยู่แล้ว: เก็บการแก้ไว้เป็นแบบร่าง คนอื่นยังคุยกับตัวเดิมได้ตามปกติ
      await db.prepare('UPDATE buddies SET draft = ? WHERE id = ?').bind(JSON.stringify(data), id).run();
    }
    return { status: row.status, draft: true };
  }
  const review = checkPublish(data);
  // บัดดี้ที่ถูกซ่อนเพราะโดนรายงาน ยังซ่อนอยู่จนกว่าแอดมินจะคืนสถานะ
  let status = row.status === 'hidden' ? 'hidden' : review.status;
  let note = review.note;
  // เคยไม่ผ่านการตรวจ: แก้แล้วยังไม่ขึ้นลานเอง รอแอดมินดูอีกครั้งก่อน
  if (row.status === 'rejected' && data.visibility === 'public' && status === 'active') {
    status = 'pending';
    note = 'แก้ไขหลังไม่ผ่านการตรวจ รอแอดมินดูอีกครั้ง';
  }
  // ผู้ปั้นแก้เนื้อหาแล้วเผยแพร่ใหม่ = ต้องให้แอดมินตรวจอีกรอบ (รางวัลที่ได้ไปแล้วไม่หาย แต่ขั้นถัดไปรอจนกว่าจะผ่าน)
  // แอดมินแก้เองถือว่าตรวจแล้ว
  const keepReview = isAdmin(env, user) && row.creator_id !== user.id && status === 'active';
  const reviewedAt = keepReview ? row.reviewed_at || now() : 0;
  const { visibility, ...rest } = data;
  await db
    .prepare("UPDATE buddies SET data = ?, visibility = ?, status = ?, review_note = ?, reviewed_at = ?, draft = '', updated_at = ? WHERE id = ?")
    .bind(JSON.stringify(rest), visibility, status, note, reviewedAt, now(), id)
    .run();
  return { status, reviewed: !!reviewedAt };
}

// ทิ้งแบบร่าง กลับไปใช้ตัวที่เผยแพร่อยู่
export async function discardDraft(db, env, user, id) {
  const row = await ownRow(db, env, user, id);
  if (row.status === 'draft') throw httpError(400, 'บัดดี้ตัวนี้ยังเป็นแบบร่างทั้งตัว ถ้าไม่ใช้แล้วให้ลบทิ้งแทน');
  await db.prepare("UPDATE buddies SET draft = '' WHERE id = ?").bind(id).run();
}

export async function deleteBuddy(db, env, user, id) {
  await ownRow(db, env, user, id);
  // แชทของผู้เล่นกับบัดดี้ตัวนี้ยังอยู่ แต่จะเปิดไม่ได้ (ขึ้นว่าบัดดี้ถูกลบแล้ว)
  await db.batch([
    db.prepare('DELETE FROM buddies WHERE id = ?').bind(id),
    db.prepare('DELETE FROM reports WHERE buddy_id = ?').bind(id),
  ]);
}

/* ---------- รูปภาพ ---------- */
export async function saveImage(db, user, dataUrl) {
  const m = String(dataUrl || '').match(/^data:(image\/[a-z]+);base64,([A-Za-z0-9+/=]+)$/);
  if (!m || !IMAGE_TYPES.includes(m[1])) throw httpError(400, 'รองรับเฉพาะรูป WebP, JPG หรือ PNG');
  const size = Math.floor((m[2].length * 3) / 4);
  if (size > MAX_IMAGE_BYTES) throw httpError(400, 'รูปใหญ่เกินไป (ไม่เกิน 400 KB หลังย่อ)');
  const { n } = await db.prepare('SELECT COUNT(*) AS n FROM images WHERE owner_id = ?').bind(user.id).first();
  if (n >= MAX_IMAGES_PER_USER) throw httpError(400, `อัปโหลดรูปได้สูงสุด ${MAX_IMAGES_PER_USER} รูปต่อบัญชี`);
  const id = newId();
  await db
    .prepare('INSERT INTO images (id, owner_id, mime, data, size, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(id, user.id, m[1], m[2], size, now())
    .run();
  return { id, url: imgUrl(id) };
}

export async function serveImage(db, id, request = null, bg = null) {
  if (!IMG_RE.test(id)) return new Response('Not found', { status: 404 });
  // รูปไม่เคยเปลี่ยน (id ใหม่ทุกครั้งที่อัปโหลด): เก็บไว้ที่แคชของ Cloudflare ใกล้ผู้เล่น คนถัดไปไม่ต้องรอฐานข้อมูล
  const cache = request && typeof caches !== 'undefined' ? caches.default : null;
  const key = cache ? new Request(new URL(`/api/images/${id}`, request.url).toString()) : null;
  const hit = cache ? await cache.match(key).catch(() => null) : null;
  if (hit) return hit;
  const img = await db.prepare('SELECT mime, data FROM images WHERE id = ?').bind(id).first();
  if (!img) return new Response('Not found', { status: 404 });
  // วนเองเร็วกว่า Uint8Array.from(…, callback) ราว 30 เท่า (รูป 400 KB: 24 ms → 0.8 ms ของ CPU)
  // แผนฟรีของ Workers ให้ CPU 10 ms ต่อคำขอ แบบเดิมรูปใหญ่จึงช้าและอาจโหลดไม่ขึ้น
  const raw = atob(img.data);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  const res = new Response(bytes, {
    headers: {
      'Content-Type': img.mime,
      'Cache-Control': 'public, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
    },
  });
  if (cache) {
    const put = cache.put(key, res.clone()).catch((e) => console.error('image cache', e));
    if (bg) bg(put);
  }
  return res;
}

/* ---------- รายงานบัดดี้ ---------- */
export async function reportBuddy(db, user, id, reason) {
  if (!ID_RE.test(String(id || ''))) throw httpError(400, 'รายงานได้เฉพาะบัดดี้ที่ผู้ใช้ปั้น');
  const row = await db.prepare('SELECT creator_id FROM buddies WHERE id = ?').bind(id).first();
  if (!row) throw httpError(404, 'ไม่พบบัดดี้ตัวนี้');
  if (row.creator_id === user.id) throw httpError(400, 'รายงานบัดดี้ของตัวเองไม่ได้');
  const why = clean(reason).slice(0, 300) || 'ไม่ระบุเหตุผล';
  await db
    .prepare('INSERT OR IGNORE INTO reports (buddy_id, user_id, reason, created_at) VALUES (?, ?, ?, ?)')
    .bind(id, user.id, why, now())
    .run();
  const { n } = await db.prepare('SELECT COUNT(*) AS n FROM reports WHERE buddy_id = ?').bind(id).first();
  // รายงานจากคนต่างกันครบจำนวน: ซ่อนไว้ก่อนจนกว่าผู้พัฒนาจะตรวจ
  const status = n >= HIDE_AFTER_REPORTS ? 'hidden' : null;
  await db
    .prepare(`UPDATE buddies SET report_count = ?${status ? ", status = 'hidden'" : ''} WHERE id = ?`)
    .bind(n, id)
    .run();
}

export async function listReports(db) {
  const { results } = await db
    .prepare(`SELECT b.id, b.data, b.status, b.visibility, b.report_count, u.username AS creator_name,
                (SELECT GROUP_CONCAT(reason, ' | ') FROM reports r WHERE r.buddy_id = b.id) AS reasons
              FROM buddies b LEFT JOIN users u ON u.id = b.creator_id
              WHERE b.report_count > 0 OR b.status = 'hidden'
              ORDER BY b.report_count DESC LIMIT 100`)
    .all();
  return results.map((r) => ({
    id: r.id, name: JSON.parse(r.data).name, creator: r.creator_name, status: r.status,
    visibility: r.visibility, reportCount: r.report_count, reasons: r.reasons || '',
  }));
}

// คิวตรวจบัดดี้: บัดดี้สาธารณะที่ยังไม่ผ่านการตรวจ (ทั้งที่ขึ้นลานอยู่แล้ว และที่พักไว้เพราะเจอคำต้องห้าม)
// ข้อมูลครบทุกช่องให้แอดมินอ่านก่อนตัดสิน เรียงจากที่รอนานที่สุด
export async function listPendingBuddies(db) {
  const { results } = await db
    .prepare(`SELECT b.id, b.data, b.status, b.review_note, b.updated_at, u.username AS creator_name,
                (SELECT COUNT(*) FROM buddy_chatters c WHERE c.buddy_id = b.id) AS people
              FROM buddies b LEFT JOIN users u ON u.id = b.creator_id
              WHERE b.visibility = 'public' AND b.reviewed_at = 0 AND b.status IN ('active', 'pending')
              ORDER BY (b.status = 'pending') DESC, b.updated_at ASC LIMIT 100`)
    .all();
  return results.map((r) => {
    const d = JSON.parse(r.data);
    return {
      id: r.id, creator: r.creator_name, note: r.review_note, updatedAt: r.updated_at, status: r.status, people: r.people || 0,
      name: d.name, emoji: d.emoji, age: d.age, gender: d.gender, job: d.job, tags: d.tags || [],
      tagline: d.tagline || '', creatorNote: d.creatorNote || '', publicInfo: d.publicInfo || '',
      personality: d.personality || '', scene: d.scene || '', firstMessage: d.firstMessage || '',
      systemPrompt: d.systemPrompt || '', speechStyle: d.speechStyle || '', statusLine: d.statusLine || '',
      sideCharacters: d.sideCharacters || [],
      avatarUrl: imgUrl(d.avatar), backgroundUrl: imgUrl(d.background),
      gallery: (d.gallery || []).map((g) => ({ url: imgUrl(g.image), caption: g.caption || '' })),
    };
  });
}

// active = อนุมัติ/คืนสถานะ (ถือว่าแอดมินตรวจแล้ว), hidden = ซ่อน, rejected = ไม่อนุมัติ (ลงจากลาน ผู้ปั้นแก้แล้วเผยแพร่ใหม่ได้)
export async function setBuddyStatus(db, id, status, note) {
  if (!ID_RE.test(String(id || '')) || !['active', 'hidden', 'rejected'].includes(status)) throw httpError(400, 'ข้อมูลไม่ถูกต้อง');
  if (status === 'rejected') {
    const why = clean(note).slice(0, 300);
    await db
      .prepare("UPDATE buddies SET status = 'rejected', reviewed_at = 0, review_note = ? WHERE id = ?")
      .bind(why ? `แอดมินไม่อนุมัติ: ${why}` : 'แอดมินไม่อนุมัติ', id)
      .run();
    return;
  }
  if (status === 'hidden') {
    await db.prepare("UPDATE buddies SET status = 'hidden', review_note = '' WHERE id = ?").bind(id).run();
    return;
  }
  await db.batch([
    db.prepare("UPDATE buddies SET status = 'active', review_note = '', report_count = 0, reviewed_at = ? WHERE id = ?").bind(now(), id),
    db.prepare('DELETE FROM reports WHERE buddy_id = ?').bind(id),
  ]);
}

// โหลดบัดดี้แบบไม่สนสิทธิ์ดู (ใช้หลังแอดมินอนุมัติ เพื่อจ่ายรางวัลครีเอเตอร์ที่ค้างอยู่)
export async function loadBuddyRow(db, id) {
  if (!ID_RE.test(String(id || ''))) return null;
  const row = await db.prepare(`${SELECT} WHERE b.id = ?`).bind(id).first();
  return row ? rowToBuddy(row, row.creator_name, row.creator_display) : null;
}
