// ตัวละครสำหรับ "โหมดเหมือนฝัน": เจ้าของบัดดี้ส่งโมเดล 3D (ไฟล์ VRM) และ/หรือรูปท่าทาง 2D (พื้นหลังใส)
// แอดมินตรวจทีละตัว ผ่านแล้วถึงใช้ในโหมดเหมือนฝัน บัดดี้ที่โมเดล 3D ผ่านการตรวจจะได้ติ๊กถูกสีฟ้า
//
// ที่เก็บไฟล์โมเดล: ถ้าผูก R2 bucket ชื่อ MODELS ไว้ใน wrangler.toml จะเก็บใน R2
// ถ้าไม่ได้ผูก จะแบ่งไฟล์เป็นท่อนละ ~1.4 MB เก็บใน D1 (ตาราง stage_model_parts) ใช้ได้ทันทีไม่ต้องตั้งค่าอะไร
// แต่ D1 แผนฟรีจุได้ 500 MB ต่อฐานข้อมูล จึงจำกัดขนาดไฟล์และลบไฟล์ที่ไม่ผ่านการตรวจทิ้ง
import { newId, now } from './db.js';
import { isAdmin } from './prompts-store.js';

export const MAX_MODEL_BYTES = 8 * 1024 * 1024;
const PART_BYTES = 1_500_000;              // ขนาดท่อนปกติตอนอัปโหลด
const MAX_PART_BYTES = 1_900_000;          // ท่อนแรกใหญ่ได้ถึงนี้ (ต้องมีข้อมูล JSON ของ VRM ครบ) D1 รับแถวละไม่เกิน 2 MB
export const POSE_KEYS = ['normal', 'happy', 'shy', 'sulky'];
export const POSE_NAMES = { normal: 'ปกติ', happy: 'ยิ้ม', shy: 'เขิน', sulky: 'งอน' };
const IMG_RE = /^[a-f0-9]{24}$/;
const BUDDY_RE = /^b_[a-f0-9]{24}$/;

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

function parsePoses(text) {
  try {
    const p = JSON.parse(text || '{}');
    return Object.fromEntries(POSE_KEYS.filter((k) => IMG_RE.test(p[k] || '')).map((k) => [k, p[k]]));
  } catch {
    return {};
  }
}

const poseUrls = (p) => Object.fromEntries(Object.entries(p).map(([k, id]) => [k, imgUrl(id)]));

async function modelRow(db, id) {
  return id ? db.prepare('SELECT * FROM stage_models WHERE id = ? AND ready = 1').bind(id).first() : null;
}

// ส่วนที่โหมดเหมือนฝันใช้ (เฉพาะที่ผ่านการตรวจแล้ว)
export async function publicStage(db, row) {
  if (!row) return { model: null, poses: null, verified3d: false };
  const m = row.model_status === 'approved' ? await modelRow(db, row.model_id) : null;
  const poses = row.poses_status === 'approved' ? parsePoses(row.poses) : {};
  return { model: modelInfo(m), poses: Object.keys(poses).length ? poseUrls(poses) : null, verified3d: !!m };
}

export async function getPublicStage(db, buddyId) {
  if (!BUDDY_RE.test(String(buddyId || ''))) return publicStage(db, null);
  return publicStage(db, await stageRow(db, buddyId));
}

// บัดดี้ที่ได้ติ๊กฟ้า (โมเดล 3D ผ่านการตรวจ) ใช้ติดป้ายบนการ์ดในลานบัดดี้
export async function verified3dIds(db) {
  const { results } = await db.prepare("SELECT buddy_id FROM buddy_stage WHERE model_status = 'approved' AND model_id IS NOT NULL").all();
  return new Set(results.map((r) => r.buddy_id));
}

const parseMeta = (text) => { try { return JSON.parse(text || '{}'); } catch { return {}; } };

// ส่วนที่เจ้าของบัดดี้เห็น (รวมสถานะรอตรวจ / ไม่ผ่าน)
export async function getOwnerStage(db, buddyId) {
  const row = await stageRow(db, buddyId);
  const m = await modelRow(db, row?.model_id);
  const meta = parseMeta(row?.model_meta);
  let model = null;
  if (m) model = { ...modelInfo(m), status: row.model_status, note: row.model_note || '', name: row.model_name || '', meta };
  else if (row?.model_status === 'rejected') model = { status: 'rejected', note: row.model_note || '', name: row.model_name || '', meta, size: 0, parts: 0 };
  const ids = parsePoses(row?.poses);
  return {
    model,
    poses: { images: poseUrls(ids), ids, status: row?.poses_status || '', note: row?.poses_note || '' },
    maxModelBytes: MAX_MODEL_BYTES,
    partBytes: PART_BYTES,
    maxPartBytes: MAX_PART_BYTES,
    poseKeys: POSE_KEYS,
    poseNames: POSE_NAMES,
  };
}

async function ensureRow(db, buddyId, ownerId) {
  await db.prepare('INSERT OR IGNORE INTO buddy_stage (buddy_id, owner_id, updated_at) VALUES (?, ?, ?)').bind(buddyId, ownerId, now()).run();
}

/* ---------- อัปโหลดไฟล์ VRM ทีละท่อน ---------- */
// 1) เริ่ม: บอกขนาดไฟล์และจำนวนท่อน  2) ส่งทีละท่อน (ท่อนแรกต้องมีหัวไฟล์และข้อมูล JSON ครบ ใช้ตรวจว่าเป็น VRM)
// 3) จบ: ตรวจว่าครบทุกท่อน แล้วเข้าคิวให้แอดมินตรวจ (ระหว่างรอ โหมดเหมือนฝันใช้แบบ 2D)
const tooBig = () => httpError(413, `ไฟล์ใหญ่เกิน ${MAX_MODEL_BYTES / 1024 / 1024} MB ลองลดขนาดเท็กซ์เจอร์ตอนส่งออกจาก VRoid Studio`);

export async function beginModelUpload(env, db, user, buddyId, body) {
  const size = Number(body?.size);
  const parts = Number(body?.parts);
  if (!(size > 0) || !Number.isInteger(parts) || parts < 1) throw httpError(400, 'ข้อมูลไฟล์ไม่ถูกต้อง');
  if (size > MAX_MODEL_BYTES) throw tooBig();
  if (parts > Math.ceil(MAX_MODEL_BYTES / PART_BYTES) + 1) throw httpError(400, 'แบ่งไฟล์ไม่ถูกต้อง');
  let name = String(body?.name || '');
  name = name.replace(/[^\p{L}\p{N} ._-]/gu, '').slice(0, 80);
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

export async function finishModelUpload(env, db, user, buddyId, uploadId) {
  const m = await uploadingRow(db, buddyId, uploadId);
  const sum = await db.prepare('SELECT COUNT(*) AS n, COALESCE(SUM(size), 0) AS bytes FROM stage_model_parts WHERE model_id = ?').bind(m.id).first();
  if (sum.n !== m.parts || sum.bytes !== m.size) throw httpError(400, 'ไฟล์ส่งมาไม่ครบ ลองอัปโหลดใหม่อีกครั้ง');
  if (!m.meta) throw httpError(400, 'ไม่ใช่ไฟล์ VRM');
  await ensureRow(db, buddyId, user.id);
  const old = await stageRow(db, buddyId);
  await db.batch([
    db.prepare('UPDATE stage_models SET ready = 1 WHERE id = ?').bind(m.id),
    db.prepare(`UPDATE buddy_stage SET model_id = ?, model_status = 'pending', model_note = '', model_size = ?, model_name = ?,
                model_meta = ?, updated_at = ? WHERE buddy_id = ?`).bind(m.id, m.size, m.name || '', m.meta, now(), buddyId),
  ]);
  if (old?.model_id && old.model_id !== m.id) await dropModel(env, db, old.model_id);
  return getOwnerStage(db, buddyId);
}

export async function removeModel(env, db, buddyId) {
  const old = await stageRow(db, buddyId);
  if (!old) return getOwnerStage(db, buddyId);
  await db.prepare("UPDATE buddy_stage SET model_id = NULL, model_status = '', model_note = '', model_size = 0, model_name = '', model_meta = '{}', updated_at = ? WHERE buddy_id = ?")
    .bind(now(), buddyId).run();
  await dropModel(env, db, old.model_id);
  return getOwnerStage(db, buddyId);
}

// เจ้าของตั้งรูปท่าทาง 2D (รูปที่อัปโหลดไว้แล้ว ต้องเป็นรูปของตัวเอง) แล้วเข้าคิวตรวจ
export async function savePoses(db, user, buddyId, poses) {
  const picked = {};
  for (const k of POSE_KEYS) {
    const id = poses?.[k];
    if (!id) continue;
    if (!IMG_RE.test(id)) throw httpError(400, 'รูปไม่ถูกต้อง');
    const img = await db.prepare('SELECT owner_id FROM images WHERE id = ?').bind(id).first();
    if (!img || img.owner_id !== user.id) throw httpError(400, 'ใช้ได้เฉพาะรูปที่คุณอัปโหลดเอง');
    picked[k] = id;
  }
  if (Object.keys(picked).length && !picked.normal) throw httpError(400, 'ต้องมีรูปท่าปกติอย่างน้อย 1 รูป');
  await ensureRow(db, buddyId, user.id);
  const empty = !Object.keys(picked).length;
  await db.prepare('UPDATE buddy_stage SET poses = ?, poses_status = ?, poses_note = ?, updated_at = ? WHERE buddy_id = ?')
    .bind(JSON.stringify(picked), empty ? '' : 'pending', '', now(), buddyId).run();
  return getOwnerStage(db, buddyId);
}

export async function deleteStage(env, db, buddyId) {
  const { results } = await db.prepare('SELECT id FROM stage_models WHERE buddy_id = ?').bind(buddyId).all();
  for (const r of results) await dropModel(env, db, r.id);
  await db.prepare('DELETE FROM buddy_stage WHERE buddy_id = ?').bind(buddyId).run();
}

/* ---------- คิวตรวจของแอดมิน ---------- */

export async function listPendingStages(db) {
  const { results } = await db
    .prepare(`SELECT s.*, b.data AS buddy_data, u.username AS owner, m.parts AS parts FROM buddy_stage s
              JOIN buddies b ON b.id = s.buddy_id LEFT JOIN users u ON u.id = s.owner_id
              LEFT JOIN stage_models m ON m.id = s.model_id AND m.ready = 1
              WHERE s.model_status = 'pending' OR s.poses_status = 'pending' ORDER BY s.updated_at ASC LIMIT 50`)
    .all();
  return results.map((r) => {
    let d = {};
    try { d = JSON.parse(r.buddy_data); } catch { /* ข้าม */ }
    let meta = {};
    try { meta = JSON.parse(r.model_meta || '{}'); } catch { /* ข้าม */ }
    return {
      buddyId: r.buddy_id,
      name: d.name || r.buddy_id,
      avatarUrl: imgUrl(d.avatar),
      owner: r.owner || '',
      model: r.model_status === 'pending' && r.model_id && r.parts
        ? { base: `/api/stage-models/${r.model_id}`, parts: r.parts, size: r.model_size, name: r.model_name, meta: { ...meta, whoText: whoCanUse(meta.who) } }
        : null,
      poses: r.poses_status === 'pending' ? poseUrls(parsePoses(r.poses)) : null,
      poseNames: POSE_NAMES,
      updatedAt: r.updated_at,
    };
  });
}

// part = 'model' | 'poses' · status = 'approved' | 'rejected'
export async function reviewStage(env, db, buddyId, part, status, note) {
  if (!['model', 'poses'].includes(part) || !['approved', 'rejected'].includes(status)) throw httpError(400, 'ข้อมูลไม่ถูกต้อง');
  const row = await stageRow(db, buddyId);
  if (!row) throw httpError(404, 'ไม่พบตัวละครที่รอตรวจ');
  const text = String(note || '').replace(/[<>]/g, '').trim().slice(0, 300);
  if (part === 'model') {
    if (!row.model_id) throw httpError(400, 'ไม่มีโมเดลรอตรวจ');
    if (status === 'rejected') {
      // ไม่ผ่าน: ลบไฟล์ทิ้งเลยเพื่อประหยัดที่เก็บ เหลือแค่เหตุผลให้เจ้าของเห็น
      await db.prepare("UPDATE buddy_stage SET model_id = NULL, model_status = 'rejected', model_note = ?, model_size = 0, updated_at = ? WHERE buddy_id = ?")
        .bind(text, now(), buddyId).run();
      await dropModel(env, db, row.model_id);
    } else {
      await db.prepare("UPDATE buddy_stage SET model_status = 'approved', model_note = '', updated_at = ? WHERE buddy_id = ?").bind(now(), buddyId).run();
    }
  } else {
    await db.prepare('UPDATE buddy_stage SET poses_status = ?, poses_note = ?, updated_at = ? WHERE buddy_id = ?')
      .bind(status, status === 'rejected' ? text : '', now(), buddyId).run();
  }
  return { ok: true };
}
