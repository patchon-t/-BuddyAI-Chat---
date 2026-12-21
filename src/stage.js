// ตัวละครสำหรับ "โหมดเหมือนฝัน"
// เจ้าของบัดดี้ส่งรูปตัวละคร (รูปอ้างอิงว่าอยากให้บัดดี้หน้าตาแบบไหน) เป็นคำขอ → แอดมินปั้นตัว 3D เอง (เช่น VRoid Studio)
// แล้วอัปโหลดไฟล์ VRM ในหน้าแอดมิน → บัดดี้ได้ติ๊กถูกสีฟ้าและเดินในฉาก 3D ได้ ระหว่างรอ โหมดเหมือนฝันใช้รูปปกแทน
//
// ที่เก็บไฟล์โมเดล: ถ้าผูก R2 bucket ชื่อ MODELS ไว้ใน wrangler.toml จะเก็บใน R2
// ถ้าไม่ได้ผูก จะแบ่งไฟล์เป็นท่อน เก็บใน D1 (ตาราง stage_model_parts) ใช้ได้ทันทีไม่ต้องตั้งค่าอะไร
// แต่ D1 แผนฟรีจุได้ 500 MB ต่อฐานข้อมูล จึงจำกัดขนาดไฟล์ และลบไฟล์เก่าทิ้งเมื่อมีไฟล์ใหม่
import { newId, now } from './db.js';
import { isAdmin } from './prompts-store.js';

export const MAX_MODEL_BYTES = 8 * 1024 * 1024;
const PART_BYTES = 1_500_000;              // ขนาดท่อนปกติตอนอัปโหลด
const MAX_PART_BYTES = 1_900_000;          // ท่อนแรกใหญ่ได้ถึงนี้ (ต้องมีข้อมูล JSON ของ VRM ครบ) D1 รับแถวละไม่เกิน 2 MB
export const MAX_REQUEST_IMAGES = 6;
const REQUEST_NOTE_MAX = 500;
const IMG_RE = /^[a-f0-9]{24}$/;
const BUDDY_RE = /^[a-z0-9_]{2,40}$/;

const httpError = (status, message) => Object.assign(new Error(message), { status });
const imgUrl = (id) => (id ? `/api/images/${id}` : null);

/* ---------- อ่านไฟล์ VRM ---------- */

// ไฟล์ VRM คือ glTF แบบไบนารี (GLB): ตรวจหัวไฟล์ แล้วอ่านส่วน JSON เพื่อดูว่าเป็น VRM จริงและดูสิทธิ์การใช้งานที่ผู้ทำโมเดลตั้งไว้
export function readVrm(bytes) {
  if (bytes.byteLength < 20) throw httpError(400, 'ไฟล์เล็กเกินไป ไม่ใช่ไฟล์ VRM');
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (v.getUint32(0, true) !== 0x46546c67) throw httpError(400, 'ไม่ใช่ไฟล์ VRM (ต้องส่งออกจาก VRoid Studio หรือโปรแกรมที่ส่งออกเป็น .vrm)');
  if (v.getUint32(4, true) !== 2) throw httpError(400, 'ไฟล์ VRM รุ่นนี้ยังไม่รองรับ');
  const jsonLen = v.getUint32(12, true);
  if (v.getUint32(16, true) !== 0x4e4f534a || 20 + jsonLen > bytes.byteLength) throw httpError(400, 'ไฟล์ VRM เสียหรือไม่ครบ');
  let gltf;
  try {
    gltf = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + jsonLen)));
  } catch {
    throw httpError(400, 'อ่านข้อมูลในไฟล์ VRM ไม่ได้');
  }
  const used = gltf.extensionsUsed || [];
  const ext = gltf.extensions || {};
  if (ext.VRMC_vrm || used.includes('VRMC_vrm')) {
    const m = ext.VRMC_vrm?.meta || {};
    return {
      version: '1.0',
      meta: {
        title: String(m.name || '').slice(0, 80),
        author: (Array.isArray(m.authors) ? m.authors.join(', ') : '').slice(0, 80),
        // ใครใช้ตัวละครนี้ได้: onlyAuthor / onlySeparatelyLicensedPerson / everyone
        who: String(m.avatarPermission || ''),
        sexual: m.allowExcessivelySexualUsage ? 'อนุญาต' : 'ไม่อนุญาต',
        commercial: String(m.commercialUsage || ''),
        license: String(m.licenseUrl || '').slice(0, 200),
      },
    };
  }
  if (ext.VRM || used.includes('VRM')) {
    const m = ext.VRM?.meta || {};
    return {
      version: '0.x',
      meta: {
        title: String(m.title || '').slice(0, 80),
        author: String(m.author || '').slice(0, 80),
        // OnlyAuthor / ExplicitlyLicensedPerson / Everyone
        who: String(m.allowedUserName || ''),
        sexual: m.sexualUssageName === 'Allow' ? 'อนุญาต' : 'ไม่อนุญาต',
        commercial: String(m.commercialUssageName || ''),
        license: String(m.licenseName || m.otherLicenseUrl || '').slice(0, 200),
      },
    };
  }
  throw httpError(400, 'ไฟล์นี้เป็นโมเดล 3D แต่ไม่ใช่ VRM (ต้องมีโครงกระดูกและหน้าตาแบบ VRM)');
}

// แปลสิทธิ์การใช้ตัวละครให้แอดมินอ่านง่าย
export function whoCanUse(who) {
  const w = String(who || '').toLowerCase();
  if (w === 'everyone') return 'ทุกคนใช้ได้';
  if (w === 'onlyauthor') return 'เฉพาะผู้ทำโมเดลเท่านั้น';
  if (w.includes('license')) return 'เฉพาะคนที่ได้รับอนุญาต';
  return who || 'ไม่ได้ระบุ';
}

/* ---------- เก็บ / อ่านไฟล์โมเดล ---------- */
// ไฟล์ถูกแบ่งเป็นท่อน (ท่อนละไม่เกิน ~1.9 MB) ทั้งตอนอัปโหลดและตอนโหลดไปเล่น
// แต่ละคำขอจึงใช้แรงเครื่องน้อย (Workers แผนฟรีให้เวลา CPU ต่อคำขอน้อยมาก) และ D1 รับแถวละไม่เกิน 2 MB
const partKey = (id, idx) => `models/${id}/${idx}`;
const asBytes = (v) => (v instanceof Uint8Array ? v : v instanceof ArrayBuffer ? new Uint8Array(v) : Uint8Array.from(v || []));

async function putPart(env, db, id, idx, bytes) {
  if (env.MODELS) {
    await env.MODELS.put(partKey(id, idx), bytes);
    await db.prepare('INSERT OR REPLACE INTO stage_model_parts (model_id, idx, data, size) VALUES (?, ?, ?, ?)').bind(id, idx, new Uint8Array(0), bytes.byteLength).run();
    return;
  }
  await db.prepare('INSERT OR REPLACE INTO stage_model_parts (model_id, idx, data, size) VALUES (?, ?, ?, ?)').bind(id, idx, bytes, bytes.byteLength).run();
}

async function readPart(env, db, m, idx) {
  if (m.storage === 'r2') {
    const obj = env.MODELS ? await env.MODELS.get(partKey(m.id, idx)) : null;
    return obj ? new Uint8Array(await obj.arrayBuffer()) : null;
  }
  const row = await db.prepare('SELECT data FROM stage_model_parts WHERE model_id = ? AND idx = ?').bind(m.id, idx).first();
  return row ? asBytes(row.data) : null;
}

async function dropModel(env, db, id) {
  if (!id) return;
  const m = await db.prepare('SELECT storage, parts FROM stage_models WHERE id = ?').bind(id).first();
  if (m?.storage === 'r2' && env.MODELS) {
    await Promise.all(Array.from({ length: m.parts }, (_, i) => env.MODELS.delete(partKey(id, i)).catch(() => {})));
  }
  await db.batch([
    db.prepare('DELETE FROM stage_model_parts WHERE model_id = ?').bind(id),
    db.prepare('DELETE FROM stage_models WHERE id = ?').bind(id),
  ]);
}

// ส่งไฟล์โมเดลทีละท่อน: ที่ผ่านการตรวจแล้วเปิดได้ทุกคนและให้ Cloudflare เก็บแคชไว้ (ไม่ต้องอ่านฐานข้อมูลซ้ำ)
// ที่ยังไม่ผ่าน เปิดได้เฉพาะเจ้าของกับแอดมิน
export async function serveModelPart(env, db, user, id, idx, request, bg) {
  const none = () => new Response('Not found', { status: 404 });
  if (!IMG_RE.test(id) || !(idx >= 0)) return none();
  const m = await db.prepare('SELECT * FROM stage_models WHERE id = ? AND ready = 1').bind(id).first();
  if (!m || idx >= m.parts) return none();
  const st = await db.prepare('SELECT model_id, model_status FROM buddy_stage WHERE buddy_id = ?').bind(m.buddy_id).first();
  const approved = st?.model_id === id && st.model_status === 'approved';
  if (!approved && !(user && (user.id === m.owner_id || isAdmin(env, user)))) return none();

  const cache = approved && typeof caches !== 'undefined' ? caches.default : null;
  const key = cache ? new Request(new URL(`/api/stage-models/${id}/${idx}`, request.url).toString()) : null;
  if (cache) {
    const hit = await cache.match(key);
    if (hit) return hit;
  }
  const bytes = await readPart(env, db, m, idx);
  if (!bytes) return none();
  const res = new Response(bytes, {
    headers: {
      'Content-Type': 'application/octet-stream',
      'Cache-Control': approved ? 'public, max-age=31536000, immutable' : 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
  if (cache) {
    const saving = cache.put(key, res.clone()).catch(() => {});
    if (bg) bg(saving); else await saving;
  }
  return res;
}

// ข้อมูลที่หน้าเว็บใช้โหลดโมเดล: ดาวน์โหลดทุกท่อนแล้วต่อกันเป็นไฟล์เดียว
const modelInfo = (m) => (m ? { base: `/api/stage-models/${m.id}`, parts: m.parts, size: m.size } : null);

/* ---------- ข้อมูลตัวละครของบัดดี้ ---------- */

async function stageRow(db, buddyId) {
  return db.prepare('SELECT * FROM buddy_stage WHERE buddy_id = ?').bind(buddyId).first();
}

async function modelRow(db, id) {
  return id ? db.prepare('SELECT * FROM stage_models WHERE id = ? AND ready = 1').bind(id).first() : null;
}

function parseImages(text) {
  try {
    const list = JSON.parse(text || '[]');
    return (Array.isArray(list) ? list : []).filter((id) => IMG_RE.test(id)).slice(0, MAX_REQUEST_IMAGES);
  } catch {
    return [];
  }
}
const parseMeta = (text) => { try { return JSON.parse(text || '{}'); } catch { return {}; } };

// ส่วนที่โหมดเหมือนฝันใช้: มีตัว 3D ที่แอดมินทำให้แล้วหรือยัง
export async function publicStage(db, row) {
  const m = row?.model_status === 'approved' ? await modelRow(db, row.model_id) : null;
  return { model: modelInfo(m), verified3d: !!m };
}

export async function getPublicStage(db, buddyId) {
  if (!BUDDY_RE.test(String(buddyId || ''))) return publicStage(db, null);
  return publicStage(db, await stageRow(db, buddyId));
}

// บัดดี้ที่ได้ติ๊กฟ้า (มีตัว 3D ที่แอดมินทำให้แล้ว) ใช้ติดป้ายบนการ์ดในลานบัดดี้
export async function verified3dIds(db) {
  const { results } = await db.prepare("SELECT buddy_id FROM buddy_stage WHERE model_status = 'approved' AND model_id IS NOT NULL").all();
  return new Set(results.map((r) => r.buddy_id));
}

// สถานะคำขอ: '' ยังไม่ส่ง · waiting รอแอดมิน · making แอดมินกำลังทำ · done ทำเสร็จแล้ว · rejected แอดมินไม่รับทำ
function requestView(row) {
  const ids = parseImages(row?.request_images);
  return {
    status: row?.request_status || '',
    images: ids.map((id) => ({ id, url: imgUrl(id) })),
    note: row?.request_note || '',
    reply: row?.request_reply || '',
    requestedAt: row?.requested_at || 0,
  };
}

async function modelView(db, row) {
  const m = row?.model_status === 'approved' ? await modelRow(db, row.model_id) : null;
  return m ? { ...modelInfo(m), name: row.model_name || '', meta: parseMeta(row.model_meta) } : null;
}

// ส่วนที่เจ้าของบัดดี้เห็น
export async function getOwnerStage(db, buddyId) {
  const row = await stageRow(db, buddyId);
  return { request: requestView(row), model: await modelView(db, row), maxImages: MAX_REQUEST_IMAGES, noteMax: REQUEST_NOTE_MAX };
}

// ส่วนที่แอดมินเห็น (ใช้ตอนอัปโหลด / เปลี่ยน / ลบตัว 3D ของบัดดี้ตัวไหนก็ได้ รวมบัดดี้ของระบบ)
export async function getAdminStage(db, buddyId) {
  const row = await stageRow(db, buddyId);
  return {
    request: requestView(row), model: await modelView(db, row),
    maxModelBytes: MAX_MODEL_BYTES, partBytes: PART_BYTES, maxPartBytes: MAX_PART_BYTES,
  };
}

async function ensureRow(db, buddyId, ownerId) {
  await db.prepare('INSERT OR IGNORE INTO buddy_stage (buddy_id, owner_id, updated_at) VALUES (?, ?, ?)').bind(buddyId, ownerId || '', now()).run();
}

/* ---------- คำขอของเจ้าของบัดดี้: ส่งรูปตัวละครให้แอดมินทำตัว 3D ---------- */

export async function saveRequest(db, user, buddyId, body) {
  const ids = (Array.isArray(body?.images) ? body.images : []).map(String);
  if (!ids.length) throw httpError(400, 'ส่งรูปตัวละครอย่างน้อย 1 รูป');
  if (ids.length > MAX_REQUEST_IMAGES) throw httpError(400, `ส่งรูปได้ไม่เกิน ${MAX_REQUEST_IMAGES} รูป`);
  for (const id of ids) {
    if (!IMG_RE.test(id)) throw httpError(400, 'รูปไม่ถูกต้อง');
    const img = await db.prepare('SELECT owner_id FROM images WHERE id = ?').bind(id).first();
    if (!img || img.owner_id !== user.id) throw httpError(400, 'ใช้ได้เฉพาะรูปที่คุณอัปโหลดเอง');
  }
  const note = String(body?.note || '').replace(/[<>]/g, '').trim().slice(0, REQUEST_NOTE_MAX);
  await ensureRow(db, buddyId, user.id);
  const row = await stageRow(db, buddyId);
  // แอดมินกำลังทำอยู่: แก้รูปได้ แต่สถานะยังเป็นกำลังทำ
  const status = row?.request_status === 'making' ? 'making' : 'waiting';
  await db.prepare(`UPDATE buddy_stage SET request_images = ?, request_note = ?, request_status = ?, request_reply = '',
                    requested_at = ?, updated_at = ? WHERE buddy_id = ?`)
    .bind(JSON.stringify(ids), note, status, now(), now(), buddyId).run();
  return getOwnerStage(db, buddyId);
}

export async function cancelRequest(db, buddyId) {
  const row = await stageRow(db, buddyId);
  if (row && ['waiting', 'making', 'rejected'].includes(row.request_status)) {
    await db.prepare("UPDATE buddy_stage SET request_status = ?, request_reply = '', updated_at = ? WHERE buddy_id = ?")
      .bind(row.model_id ? 'done' : '', now(), buddyId).run();
  }
  return getOwnerStage(db, buddyId);
}

/* ---------- แอดมิน: คิวคำขอ และอัปโหลดไฟล์ VRM ทีละท่อน ---------- */

export async function listStageRequests(db) {
  const { results } = await db
    .prepare(`SELECT s.*, b.data AS buddy_data, u.username AS owner FROM buddy_stage s
              LEFT JOIN buddies b ON b.id = s.buddy_id LEFT JOIN users u ON u.id = s.owner_id
              WHERE s.request_status IN ('waiting', 'making') ORDER BY s.requested_at ASC LIMIT 50`)
    .all();
  return results.map((r) => {
    let d = {};
    try { d = JSON.parse(r.buddy_data || '{}'); } catch { /* ข้าม */ }
    return {
      buddyId: r.buddy_id,
      name: d.name || r.buddy_id,
      avatarUrl: imgUrl(d.avatar),
      owner: r.owner || '',
      hasModel: r.model_status === 'approved' && !!r.model_id,
      ...requestView(r),
    };
  });
}

// action = 'making' (รับทำ) | 'reject' (ไม่รับทำ พร้อมเหตุผลให้เจ้าของเห็น)
export async function setRequestStatus(db, buddyId, action, note) {
  const row = await stageRow(db, buddyId);
  if (!row || !['waiting', 'making'].includes(row.request_status)) throw httpError(404, 'ไม่พบคำขอนี้');
  if (action === 'making') {
    await db.prepare("UPDATE buddy_stage SET request_status = 'making', updated_at = ? WHERE buddy_id = ?").bind(now(), buddyId).run();
  } else if (action === 'reject') {
    const text = String(note || '').replace(/[<>]/g, '').trim().slice(0, 300);
    await db.prepare("UPDATE buddy_stage SET request_status = 'rejected', request_reply = ?, updated_at = ? WHERE buddy_id = ?")
      .bind(text, now(), buddyId).run();
  } else {
    throw httpError(400, 'ข้อมูลไม่ถูกต้อง');
  }
  return { ok: true };
}

// 1) เริ่ม: บอกขนาดไฟล์และจำนวนท่อน  2) ส่งทีละท่อน (ท่อนแรกต้องมีหัวไฟล์และข้อมูล JSON ครบ ใช้ตรวจว่าเป็น VRM)
// 3) จบ: ตรวจว่าครบทุกท่อน แล้วใช้ตัวนี้ทันที (แอดมินทำเอง ไม่ต้องตรวจซ้ำ) คำขอของเจ้าของเปลี่ยนเป็นเสร็จแล้ว
const tooBig = () => httpError(413, `ไฟล์ใหญ่เกิน ${MAX_MODEL_BYTES / 1024 / 1024} MB ลองลดขนาดเท็กซ์เจอร์ตอนส่งออกจาก VRoid Studio`);

export async function beginModelUpload(env, db, user, buddyId, body) {
  const size = Number(body?.size);
  const parts = Number(body?.parts);
  if (!(size > 0) || !Number.isInteger(parts) || parts < 1) throw httpError(400, 'ข้อมูลไฟล์ไม่ถูกต้อง');
  if (size > MAX_MODEL_BYTES) throw tooBig();
  if (parts > Math.ceil(MAX_MODEL_BYTES / PART_BYTES) + 1) throw httpError(400, 'แบ่งไฟล์ไม่ถูกต้อง');
  const name = String(body?.name || '').replace(/[^\p{L}\p{N} ._-]/gu, '').slice(0, 80);
  // ล้างการอัปโหลดที่ค้างไว้ไม่จบของบัดดี้ตัวนี้
  const { results: stale } = await db.prepare('SELECT id FROM stage_models WHERE buddy_id = ? AND ready = 0').bind(buddyId).all();
  for (const r of stale) await dropModel(env, db, r.id);
  const id = newId();
  await db.prepare('INSERT INTO stage_models (id, buddy_id, owner_id, size, parts, storage, name, ready, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)')
    .bind(id, buddyId, user.id, size, parts, env.MODELS ? 'r2' : 'd1', name, now()).run();
  return { uploadId: id };
}

async function uploadingRow(db, buddyId, uploadId) {
  if (!IMG_RE.test(String(uploadId || ''))) throw httpError(404, 'ไม่พบการอัปโหลดนี้');
  const m = await db.prepare('SELECT * FROM stage_models WHERE id = ? AND buddy_id = ? AND ready = 0').bind(uploadId, buddyId).first();
  if (!m) throw httpError(404, 'ไม่พบการอัปโหลดนี้ ลองเลือกไฟล์ใหม่อีกครั้ง');
  return m;
}

export async function putModelPart(env, db, buddyId, uploadId, idx, request) {
  const m = await uploadingRow(db, buddyId, uploadId);
  if (!Number.isInteger(idx) || idx < 0 || idx >= m.parts) throw httpError(400, 'ท่อนไฟล์ไม่ถูกต้อง');
  if (Number(request.headers.get('Content-Length') || 0) > MAX_PART_BYTES) throw httpError(413, 'ท่อนไฟล์ใหญ่เกินไป');
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (!bytes.byteLength || bytes.byteLength > MAX_PART_BYTES) throw httpError(413, 'ท่อนไฟล์ใหญ่เกินไป');
  if (idx === 0) {
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (bytes.byteLength >= 12 && v.getUint32(0, true) === 0x46546c67 && v.getUint32(8, true) !== m.size) throw httpError(400, 'ขนาดไฟล์ไม่ตรงกับในหัวไฟล์');
    const { version, meta } = readVrm(bytes);
    await db.prepare('UPDATE stage_models SET meta = ? WHERE id = ?').bind(JSON.stringify({ version, ...meta }), m.id).run();
  }
  await putPart(env, db, m.id, idx, bytes);
  return { ok: true };
}

export async function finishModelUpload(env, db, buddyId, uploadId, ownerId) {
  const m = await uploadingRow(db, buddyId, uploadId);
  const sum = await db.prepare('SELECT COUNT(*) AS n, COALESCE(SUM(size), 0) AS bytes FROM stage_model_parts WHERE model_id = ?').bind(m.id).first();
  if (sum.n !== m.parts || sum.bytes !== m.size) throw httpError(400, 'ไฟล์ส่งมาไม่ครบ ลองอัปโหลดใหม่อีกครั้ง');
  if (!m.meta) throw httpError(400, 'ไม่ใช่ไฟล์ VRM');
  await ensureRow(db, buddyId, ownerId);
  const old = await stageRow(db, buddyId);
  await db.batch([
    db.prepare('UPDATE stage_models SET ready = 1 WHERE id = ?').bind(m.id),
    db.prepare(`UPDATE buddy_stage SET model_id = ?, model_status = 'approved', model_note = '', model_size = ?, model_name = ?,
                model_meta = ?, request_status = CASE WHEN request_status = '' THEN '' ELSE 'done' END, request_reply = '', updated_at = ? WHERE buddy_id = ?`)
      .bind(m.id, m.size, m.name || '', m.meta, now(), buddyId),
  ]);
  if (old?.model_id && old.model_id !== m.id) await dropModel(env, db, old.model_id);
  return getAdminStage(db, buddyId);
}

export async function removeModel(env, db, buddyId) {
  const old = await stageRow(db, buddyId);
  if (!old) return getAdminStage(db, buddyId);
  await db.prepare(`UPDATE buddy_stage SET model_id = NULL, model_status = '', model_note = '', model_size = 0, model_name = '', model_meta = '{}',
                    request_status = CASE WHEN request_status = 'done' THEN '' ELSE request_status END, updated_at = ? WHERE buddy_id = ?`)
    .bind(now(), buddyId).run();
  await dropModel(env, db, old.model_id);
  return getAdminStage(db, buddyId);
}

export async function deleteStage(env, db, buddyId) {
  const { results } = await db.prepare('SELECT id FROM stage_models WHERE buddy_id = ?').bind(buddyId).all();
  for (const r of results) await dropModel(env, db, r.id);
  await db.prepare('DELETE FROM buddy_stage WHERE buddy_id = ?').bind(buddyId).run();
}
