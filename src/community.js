// เฟส 8: โปรไฟล์ผู้เล่น ถูกใจ รีวิวบัดดี้ และอันดับประจำสัปดาห์
import { newId, now } from './db.js';
import { chatWithFallback, configuredProviders } from './providers.js';
import { badgeFor, bondView, getChatCounts } from './progress.js';

export const BIO_MAX = 160;
export const NAME_MAX = 30;
export const REVIEW_MAX = 300;
// ตัวเลือกตกแต่งโปรไฟล์ (หน้าเว็บใช้ id เดียวกัน)
export const PROFILE_COLORS = ['coral', 'rose', 'violet', 'sky', 'mint', 'lime', 'sun', 'ink'];
export const PROFILE_BANNERS = ['plain', 'dots', 'waves', 'stars', 'grid', 'sunset', 'hearts', 'aurora'];
export const PROFILE_FRAMES = ['none', 'ring', 'glow', 'petal', 'double'];
export const PROFILE_LIMITS = { pronouns: 20, status: 60, interest: 20, interests: 6 };
export const HIDE_REVIEW_AFTER = 3;
const USERNAME_RE = /^[a-zA-Z0-9_]{3,20}$/;
const REVIEW_ID_RE = /^[a-f0-9]{24}$/;

const httpError = (status, message) => Object.assign(new Error(message), { status });
const clean = (v) => String(v ?? '').replace(/\r\n/g, '\n').replace(/[<>]/g, '').replace(/\n{3,}/g, '\n\n').trim();

/* ---------- กรองข้อความที่คนอื่นเห็น (ผู้ใช้มีอายุ 13 ปีขึ้นไป) ---------- */
const BANNED = /(18\+|nc-?17|nsfw|โป๊|เปลือย|ลามก|อนาจาร|ร่วมเพศ|มีเซ็กส์|เซ็กส์|sex|porn|โลลิ|loli|shota)/i;
// ข้อมูลติดต่อส่วนตัว: ลิงก์ อีเมล เบอร์โทร ไอดีไลน์ — กันคนแปลกหน้าชวนไปคุยนอกแอป
const CONTACT = /(https?:\/\/|www\.|\.(com|net|org|co|me|ly|gg|io)\b|[\w.+-]+@[\w-]+\.\w|(\d[\s-]?){9,}|\b(line|ig|instagram|discord|facebook|fb|tiktok|telegram)\s*(id)?\s*[:：]|ไอดีไลน์|แอดไลน์|ไลน์\s*[:：]|เบอร์)/i;

const MODERATION_PROMPT = `คุณตรวจข้อความสั้นที่ผู้ใช้จะโพสต์ให้คนอื่นเห็น ในแอปแชทที่มีผู้ใช้อายุ 13 ปีขึ้นไป
ตอบเป็น JSON บรรทัดเดียวเท่านั้น: {"ok": true} หรือ {"ok": false, "reason": "เหตุผลภาษาไทยสั้นๆ"}
ไม่ผ่านเมื่อ: มีเนื้อหาทางเพศ, ด่าทอหรือกลั่นแกล้งคนอื่น, เกลียดชังกลุ่มคน, ชวนทำร้ายตัวเองหรือคนอื่น, มีข้อมูลส่วนตัวหรือช่องทางติดต่อ, สแปมโฆษณา
คำติชมบัดดี้ทั่วไป แม้จะติว่าไม่ชอบ ถือว่าผ่าน`;

export async function checkPublicText(env, text, label) {
  if (!text) return;
  if (BANNED.test(text)) throw httpError(422, `${label}มีคำที่ไม่เหมาะสม`);
  if (CONTACT.test(text)) throw httpError(422, `${label}ห้ามใส่ลิงก์ เบอร์โทร อีเมล หรือไอดีโซเชียล เพื่อความปลอดภัยของทุกคน`);
  if (configuredProviders(env).length === 0) return;
  try {
    const res = await chatWithFallback(env, MODERATION_PROMPT, [{ role: 'user', content: text }], { temperature: 0, maxTokens: 120, aux: true, purpose: 'moderation' });
    const m = res.text.match(/\{[\s\S]*\}/);
    const verdict = m ? JSON.parse(m[0]) : null;
    if (verdict && verdict.ok === false) throw httpError(422, `${label}โพสต์ไม่ได้: ${String(verdict.reason || 'เนื้อหาไม่เหมาะสม').slice(0, 120)}`);
  } catch (e) {
    if (e.status) throw e;
    // ตรวจด้วย AI ไม่ได้: ผ่านตัวกรองคำแล้ว และยังมีปุ่มรายงาน
  }
}

/* ---------- สัปดาห์ (เริ่มวันจันทร์ เวลาไทย) ---------- */
export function thaiWeek(t = now()) {
  const d = new Date(t + 7 * 3600 * 1000);
  const back = (d.getUTCDay() + 6) % 7;
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - back)).toISOString().slice(0, 10);
}

export function weeklyCountStatement(db, buddyId) {
  return db
    .prepare(`INSERT INTO buddy_weekly (week, buddy_id, chats) VALUES (?, ?, 1)
              ON CONFLICT(week, buddy_id) DO UPDATE SET chats = chats + 1`)
    .bind(thaiWeek(), buddyId);
}

/* ---------- ถูกใจ ---------- */
export async function getLikeCounts(db, ids) {
  const out = {};
  const list = [...new Set(ids)].filter(Boolean);
  for (let i = 0; i < list.length; i += 90) {
    const part = list.slice(i, i + 90);
    const ph = part.map(() => '?').join(',');
    const { results } = await db
      .prepare(`SELECT buddy_id, COUNT(*) AS n FROM buddy_likes WHERE buddy_id IN (${ph}) GROUP BY buddy_id`)
      .bind(...part)
      .all();
    for (const r of results) out[r.buddy_id] = r.n;
  }
  return out;
}

export async function getMyLikes(db, userId) {
  if (!userId) return new Set();
  const { results } = await db.prepare('SELECT buddy_id FROM buddy_likes WHERE user_id = ?').bind(userId).all();
  return new Set(results.map((r) => r.buddy_id));
}

// want = true/false ตั้งค่าตรงๆ (หน้าเว็บอัปเดตหัวใจไปก่อนแล้ว) ถ้าไม่ส่งมาจะสลับแบบเดิม
// เขียนกับนับยอดใน batch เดียว ลดการวิ่งไปฐานข้อมูลเหลือรอบเดียว
export async function toggleLike(db, user, buddy, want) {
  if (buddy.creatorId && buddy.creatorId === user.id) throw httpError(400, 'กดถูกใจบัดดี้ของตัวเองไม่ได้');
  let liked = want;
  if (typeof liked !== 'boolean') {
    const had = await db.prepare('SELECT 1 AS x FROM buddy_likes WHERE user_id = ? AND buddy_id = ?').bind(user.id, buddy.id).first();
    liked = !had;
  }
  const write = liked
    ? db.prepare('INSERT OR IGNORE INTO buddy_likes (user_id, buddy_id, created_at) VALUES (?, ?, ?)').bind(user.id, buddy.id, now())
    : db.prepare('DELETE FROM buddy_likes WHERE user_id = ? AND buddy_id = ?').bind(user.id, buddy.id);
  const count = db.prepare('SELECT COUNT(*) AS n FROM buddy_likes WHERE buddy_id = ?').bind(buddy.id);
  const res = await db.batch([write, count]);
  return { liked, likes: res[1]?.results?.[0]?.n || 0 };
}

/* ---------- รีวิว ---------- */
export async function getRatings(db, ids) {
  const out = {};
  const list = [...new Set(ids)].filter(Boolean);
  for (let i = 0; i < list.length; i += 90) {
    const part = list.slice(i, i + 90);
    const ph = part.map(() => '?').join(',');
    const { results } = await db
      .prepare(`SELECT buddy_id, COUNT(*) AS n, AVG(rating) AS avg FROM buddy_reviews
                WHERE status = 'active' AND buddy_id IN (${ph}) GROUP BY buddy_id`)
      .bind(...part)
      .all();
    for (const r of results) out[r.buddy_id] = { count: r.n, avg: Math.round(r.avg * 10) / 10 };
  }
  return out;
}

function reviewView(r, viewer, canModerate) {
  const mine = !!viewer && r.user_id === viewer.id;
  return {
    id: r.id,
    user: { username: r.username, name: r.public_name || '', emoji: r.emoji || '🙂', amazing: !!r.amazing },
    rating: r.rating,
    text: r.text,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    mine,
    canDelete: mine || canModerate,
  };
}

export async function listReviews(db, viewer, buddy, canModerate) {
  const { results } = await db
    .prepare(`SELECT r.*, u.username, p.emoji, p.public_name, EXISTS(SELECT 1 FROM perks pk WHERE pk.user_id = u.id AND pk.until > ?) AS amazing FROM buddy_reviews r
              JOIN users u ON u.id = r.user_id LEFT JOIN profiles p ON p.user_id = r.user_id
              WHERE r.buddy_id = ? AND (r.status = 'active' OR r.user_id = ?)
              ORDER BY r.updated_at DESC LIMIT 50`)
    .bind(now(), buddy.id, viewer?.id || '')
    .all();
  const rating = (await getRatings(db, [buddy.id]))[buddy.id] || { count: 0, avg: 0 };
  const likes = (await getLikeCounts(db, [buddy.id]))[buddy.id] || 0;
  const liked = viewer ? (await getMyLikes(db, viewer.id)).has(buddy.id) : false;
  let canReview = false;
  let reason = 'login';
  if (viewer) {
    if (buddy.creatorId === viewer.id) reason = 'own';
    else if (await hasChatted(db, viewer.id, buddy.id)) { canReview = true; reason = null; }
    else reason = 'chat';
  }
  const isCreator = !!viewer && buddy.creatorId === viewer.id;
  return {
    reviews: results.map((r) => ({ ...reviewView(r, viewer, canModerate || isCreator), hidden: r.status !== 'active' })),
    rating,
    likes,
    liked,
    canReview,
    reason,
  };
}

async function hasChatted(db, userId, buddyId) {
  const row = await db.prepare('SELECT 1 AS x FROM chats WHERE user_id = ? AND buddy_id = ? LIMIT 1').bind(userId, buddyId).first();
  return !!row;
}

export async function saveReview(db, env, user, buddy, body) {
  if (buddy.creatorId && buddy.creatorId === user.id) throw httpError(400, 'รีวิวบัดดี้ของตัวเองไม่ได้');
  if (!(await hasChatted(db, user.id, buddy.id))) throw httpError(403, 'ต้องเคยคุยกับบัดดี้ตัวนี้ก่อนถึงจะรีวิวได้');
  const rating = Number(body.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw httpError(400, 'ให้ดาว 1–5 ดวง');
  const text = clean(body.text);
  if (text.length > REVIEW_MAX) throw httpError(400, `รีวิวยาวได้ไม่เกิน ${REVIEW_MAX} ตัวอักษร`);
  await checkPublicText(env, text, 'รีวิว');
  const t = now();
  const old = await db.prepare('SELECT id, status FROM buddy_reviews WHERE buddy_id = ? AND user_id = ?').bind(buddy.id, user.id).first();
  if (old) {
    // แก้รีวิวที่ถูกซ่อนจากการรายงาน: ยังซ่อนอยู่จนกว่าผู้พัฒนาจะตรวจ
    await db.prepare('UPDATE buddy_reviews SET rating = ?, text = ?, updated_at = ? WHERE id = ?').bind(rating, text, t, old.id).run();
  } else {
    await db
      .prepare(`INSERT INTO buddy_reviews (id, buddy_id, user_id, rating, text, status, report_count, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, 'active', 0, ?, ?)`)
      .bind(newId(), buddy.id, user.id, rating, text, t, t)
      .run();
  }
}

export async function loadReview(db, id) {
  if (!REVIEW_ID_RE.test(String(id || ''))) return null;
  return db.prepare('SELECT * FROM buddy_reviews WHERE id = ?').bind(id).first();
}

export async function deleteReview(db, id) {
  await db.batch([
    db.prepare('DELETE FROM buddy_reviews WHERE id = ?').bind(id),
    db.prepare('DELETE FROM review_reports WHERE review_id = ?').bind(id),
  ]);
}

export async function reportReview(db, user, review, reason) {
  if (review.user_id === user.id) throw httpError(400, 'รายงานรีวิวของตัวเองไม่ได้');
  const why = clean(reason).slice(0, 200) || 'ไม่ระบุเหตุผล';
  await db
    .prepare('INSERT OR IGNORE INTO review_reports (review_id, user_id, reason, created_at) VALUES (?, ?, ?, ?)')
    .bind(review.id, user.id, why, now())
    .run();
  const { n } = await db.prepare('SELECT COUNT(*) AS n FROM review_reports WHERE review_id = ?').bind(review.id).first();
  const hide = n >= HIDE_REVIEW_AFTER;
  await db
    .prepare(`UPDATE buddy_reviews SET report_count = ?${hide ? ", status = 'hidden'" : ''} WHERE id = ?`)
    .bind(n, review.id)
    .run();
}

export async function listReportedReviews(db) {
  const { results } = await db
    .prepare(`SELECT r.id, r.buddy_id, r.rating, r.text, r.status, r.report_count, u.username,
                (SELECT GROUP_CONCAT(reason, ' | ') FROM review_reports x WHERE x.review_id = r.id) AS reasons
              FROM buddy_reviews r JOIN users u ON u.id = r.user_id
              WHERE r.report_count > 0 OR r.status != 'active'
              ORDER BY r.report_count DESC LIMIT 100`)
    .all();
  return results.map((r) => ({
    id: r.id, buddyId: r.buddy_id, rating: r.rating, text: r.text, status: r.status,
    reportCount: r.report_count, username: r.username, reasons: r.reasons || '',
  }));
}

export async function restoreReview(db, id) {
  await db.batch([
    db.prepare("UPDATE buddy_reviews SET status = 'active', report_count = 0 WHERE id = ?").bind(id),
    db.prepare('DELETE FROM review_reports WHERE review_id = ?').bind(id),
  ]);
}

/* ---------- โปรไฟล์ ---------- */
function parseExtra(raw) {
  let x = {};
  try { x = JSON.parse(raw || '{}') || {}; } catch {}
  return {
    color: PROFILE_COLORS.includes(x.color) ? x.color : 'coral',
    banner: PROFILE_BANNERS.includes(x.banner) ? x.banner : 'plain',
    frame: PROFILE_FRAMES.includes(x.frame) ? x.frame : 'none',
    pronouns: String(x.pronouns || ''),
    status: String(x.status || ''),
    interests: Array.isArray(x.interests) ? x.interests.map(String).slice(0, PROFILE_LIMITS.interests) : [],
    favBuddy: typeof x.favBuddy === 'string' ? x.favBuddy : '',
    coverId: typeof x.coverId === 'string' && /^[a-f0-9]{24}$/.test(x.coverId) ? x.coverId : '',
    showChars: x.showChars !== false,
  };
}

export async function getProfileRow(db, userId) {
  const p = await db.prepare('SELECT bio, emoji, show_bonds, public_name, avatar_id, extra FROM profiles WHERE user_id = ?').bind(userId).first();
  const out = {
    bio: p?.bio || '', emoji: p?.emoji || '🙂', showBonds: !!p?.show_bonds, name: p?.public_name || '',
    avatarId: p?.avatar_id || '', avatarUrl: p?.avatar_id ? `/api/images/${p.avatar_id}` : null,
    ...parseExtra(p?.extra),
  };
  out.coverUrl = out.coverId ? `/api/images/${out.coverId}` : null;
  return out;
}

const IMG_ID_RE = /^[a-f0-9]{24}$/;

export async function updateProfile(db, env, user, body) {
  const cur = await getProfileRow(db, user.id);
  const bio = body.bio !== undefined ? clean(body.bio) : cur.bio;
  if (bio.length > BIO_MAX) throw httpError(400, `แนะนำตัวยาวได้ไม่เกิน ${BIO_MAX} ตัวอักษร`);
  if (body.bio !== undefined && bio !== cur.bio) await checkPublicText(env, bio, 'คำแนะนำตัว');
  const emoji = body.emoji !== undefined ? [...clean(body.emoji)].slice(0, 2).join('') || '🙂' : cur.emoji;
  if (/[a-z0-9]/i.test(emoji)) throw httpError(400, 'ไอคอนโปรไฟล์ต้องเป็นอีโมจิ');
  const showBonds = body.showBonds !== undefined ? !!body.showBonds : cur.showBonds;
  // ชื่อที่แสดง: ภาษาไหนก็ได้ เว้นว่างได้ (จะแสดง @username แทน) คนอื่นค้นหาจากชื่อนี้ได้
  const name = body.name !== undefined ? clean(body.name).replace(/\s+/g, ' ') : cur.name;
  if (name.length > NAME_MAX) throw httpError(400, `ชื่อที่แสดงยาวได้ไม่เกิน ${NAME_MAX} ตัวอักษร`);
  if (body.name !== undefined && name !== cur.name) await checkPublicText(env, name, 'ชื่อที่แสดง');

  // รูปโปรไฟล์: ต้องเป็นรูปที่ผู้ใช้อัปโหลดเอง (ว่าง = ใช้อีโมจิ)
  let avatarId = cur.avatarId;
  if (body.avatar !== undefined) {
    avatarId = String(body.avatar || '');
    if (avatarId) {
      if (!IMG_ID_RE.test(avatarId)) throw httpError(400, 'รูปโปรไฟล์ไม่ถูกต้อง');
      const own = await db.prepare('SELECT 1 FROM images WHERE id = ? AND owner_id = ?').bind(avatarId, user.id).first();
      if (!own) throw httpError(400, 'ใช้ได้เฉพาะรูปที่คุณอัปโหลดเอง');
    }
  }
  // รูปปกโปรไฟล์ของตัวเอง (แทนลายแบนเนอร์) ต้องเป็นรูปที่อัปโหลดเอง
  let coverId = cur.coverId;
  if (body.cover !== undefined) {
    coverId = String(body.cover || '');
    if (coverId) {
      if (!IMG_ID_RE.test(coverId)) throw httpError(400, 'รูปปกไม่ถูกต้อง');
      const own = await db.prepare('SELECT 1 FROM images WHERE id = ? AND owner_id = ?').bind(coverId, user.id).first();
      if (!own) throw httpError(400, 'ใช้ได้เฉพาะรูปที่คุณอัปโหลดเอง');
    }
  }
  const pick = (key, list) => {
    if (body[key] === undefined) return cur[key];
    if (!list.includes(body[key])) throw httpError(400, 'ตัวเลือกตกแต่งไม่ถูกต้อง');
    return body[key];
  };
  const color = pick('color', PROFILE_COLORS);
  const banner = pick('banner', PROFILE_BANNERS);
  const frame = pick('frame', PROFILE_FRAMES);
  const short = (key, label) => {
    if (body[key] === undefined) return cur[key];
    const v = clean(body[key]).replace(/\s+/g, ' ');
    if (v.length > PROFILE_LIMITS[key]) throw httpError(400, `${label}ยาวได้ไม่เกิน ${PROFILE_LIMITS[key]} ตัวอักษร`);
    return v;
  };
  const pronouns = short('pronouns', 'สรรพนาม');
  const status = short('status', 'สเตตัส');
  let interests = cur.interests;
  if (body.interests !== undefined) {
    const raw = Array.isArray(body.interests) ? body.interests : String(body.interests).split(/[,\n]/);
    interests = [...new Set(raw.map((t) => clean(t).replace(/\s+/g, ' ').replace(/^#/, '')).filter(Boolean))];
    if (interests.length > PROFILE_LIMITS.interests) throw httpError(400, `ใส่สิ่งที่ชอบได้สูงสุด ${PROFILE_LIMITS.interests} อย่าง`);
    if (interests.some((t) => t.length > PROFILE_LIMITS.interest)) throw httpError(400, `สิ่งที่ชอบแต่ละอย่างยาวได้ไม่เกิน ${PROFILE_LIMITS.interest} ตัวอักษร`);
  }
  // ข้อความใหม่ที่คนอื่นเห็น ต้องผ่านการตรวจเหมือนคำแนะนำตัว
  const changed = [
    pronouns !== cur.pronouns && pronouns, status !== cur.status && status,
    interests.join(',') !== cur.interests.join(',') && interests.join(', '),
  ].filter(Boolean).join('\n');
  if (changed) await checkPublicText(env, changed, 'ข้อมูลโปรไฟล์');
  let favBuddy = cur.favBuddy;
  if (body.favBuddy !== undefined) {
    favBuddy = String(body.favBuddy || '');
    if (favBuddy && !/^[a-z0-9_]{2,40}$/.test(favBuddy)) throw httpError(400, 'บัดดี้ตัวโปรดไม่ถูกต้อง');
  }
  const showChars = body.showChars !== undefined ? !!body.showChars : cur.showChars;
  const extra = JSON.stringify({ color, banner, frame, pronouns, status, interests, favBuddy, showChars, coverId });

  await db
    .prepare(`INSERT INTO profiles (user_id, bio, emoji, show_bonds, public_name, avatar_id, extra, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
              ON CONFLICT(user_id) DO UPDATE SET bio = excluded.bio, emoji = excluded.emoji,
                show_bonds = excluded.show_bonds, public_name = excluded.public_name, avatar_id = excluded.avatar_id,
                extra = excluded.extra, updated_at = excluded.updated_at`)
    .bind(user.id, bio, emoji, showBonds ? 1 : 0, name, avatarId, extra, now())
    .run();
  return getProfileRow(db, user.id);
}

// โปรไฟล์สาธารณะ: แสดงเฉพาะชื่อผู้ใช้ (@username) ไม่แสดงชื่อในเรื่องซึ่งอาจเป็นชื่อจริง
export async function getProfile(db, viewer, username, loadBuddy) {
  if (!USERNAME_RE.test(String(username || ''))) return null;
  const u = await db.prepare('SELECT id, username, created_at FROM users WHERE username = ?').bind(username).first();
  if (!u) return null;
  const isMe = !!viewer && viewer.id === u.id;
  const prof = await getProfileRow(db, u.id);
  const { results: rows } = await db
    .prepare(`SELECT b.id FROM buddies b WHERE b.creator_id = ? AND ((b.visibility = 'public' AND b.status = 'active') OR ?)
              ORDER BY b.updated_at DESC LIMIT 20`)
    .bind(u.id, isMe ? 1 : 0)
    .all();
  const ids = rows.map((r) => r.id);
  const [counts, likes, ratings] = await Promise.all([getChatCounts(db, ids), getLikeCounts(db, ids), getRatings(db, ids)]);
  const buddies = [];
  for (const id of ids) {
    const b = await loadBuddy(id);
    if (!b) continue;
    const chats = counts[id] || 0;
    buddies.push({
      id, name: b.name, emoji: b.emoji, job: b.job, avatarUrl: b.avatarUrl, colors: b.colors,
      visibility: b.visibility, chats, likes: likes[id] || 0, rating: ratings[id] || null, badge: badgeFor(chats),
    });
  }
  const reviewCount = await db.prepare("SELECT COUNT(*) AS n FROM buddy_reviews WHERE user_id = ? AND status = 'active'").bind(u.id).first();
  let bonds = null;
  if (prof.showBonds || isMe) {
    const { results } = await db.prepare('SELECT buddy_id, points FROM bonds WHERE user_id = ? AND points > 0 ORDER BY points DESC LIMIT 10').bind(u.id).all();
    bonds = [];
    for (const r of results) {
      const b = await loadBuddy(r.buddy_id);
      if (!b) continue;
      bonds.push({ id: b.id, name: b.name, emoji: b.emoji, bond: bondView(r.points) });
      if (bonds.length >= 3) break;
    }
  }
  const publicOnes = buddies.filter((b) => b.visibility === 'public');
  let fav = null;
  if (prof.favBuddy) {
    const b = await loadBuddy(prof.favBuddy);
    if (b && (b.visibility === 'public' || isMe)) fav = { id: b.id, name: b.name, emoji: b.emoji, job: b.job, avatarUrl: b.avatarUrl, colors: b.colors };
  }
  return {
    username: u.username,
    name: prof.name,
    emoji: prof.emoji,
    avatarUrl: prof.avatarUrl,
    coverUrl: prof.coverUrl,
    amazing: !!(await db.prepare('SELECT 1 FROM perks WHERE user_id = ? AND until > ?').bind(u.id, now()).first()),
    color: prof.color,
    banner: prof.banner,
    frame: prof.frame,
    pronouns: prof.pronouns,
    status: prof.status,
    interests: prof.interests,
    favBuddy: fav,
    bio: prof.bio,
    joinedAt: u.created_at,
    isMe,
    showBonds: prof.showBonds,
    stats: {
      buddies: publicOnes.length,
      chats: publicOnes.reduce((s, b) => s + b.chats, 0),
      likes: publicOnes.reduce((s, b) => s + b.likes, 0),
      reviews: reviewCount?.n || 0,
      awards: publicOnes.filter((b) => b.badge).length,
    },
    buddies,
    bonds,
  };
}

/* ---------- ค้นหาผู้ใช้ (จากชื่อที่แสดง หรือ @username) ---------- */
export async function searchUsers(db, q) {
  const s = String(q || '').replace(/^@/, '').trim().toLowerCase().slice(0, NAME_MAX);
  if (!s) return [];
  const like = `%${s.replace(/[\\%_]/g, (c) => '\\' + c)}%`;
  const { results } = await db.prepare(
    `SELECT u.username, p.public_name, p.emoji, p.avatar_id, EXISTS(SELECT 1 FROM perks pk WHERE pk.user_id = u.id AND pk.until > ?) AS amazing FROM users u LEFT JOIN profiles p ON p.user_id = u.id
     WHERE LOWER(COALESCE(p.public_name, '')) LIKE ? ESCAPE '\\' OR LOWER(u.username) LIKE ? ESCAPE '\\'
     ORDER BY (LOWER(COALESCE(p.public_name, '')) = ? OR LOWER(u.username) = ?) DESC, u.created_at DESC LIMIT 20`,
  ).bind(now(), like, like, s, s).all();
  return results.map((r) => ({ username: r.username, name: r.public_name || '', emoji: r.emoji || '🙂', avatarUrl: r.avatar_id ? `/api/images/${r.avatar_id}` : null, amazing: !!r.amazing }));
}

/* ---------- อันดับ (เฉพาะบัดดี้ที่ผ่านการตรวจ) ---------- */
export async function leaderboard(db, loadBuddy) {
  const week = thaiWeek();
  const [weekly, creators, liked] = await Promise.all([
    db.prepare('SELECT buddy_id, chats FROM buddy_weekly WHERE week = ? ORDER BY chats DESC LIMIT 20').bind(week).all(),
    db.prepare(`SELECT u.username, p.emoji, p.public_name, SUM(w.chats) AS chats, COUNT(*) AS buddies, EXISTS(SELECT 1 FROM perks pk WHERE pk.user_id = u.id AND pk.until > ?) AS amazing
                FROM buddy_weekly w JOIN buddies b ON b.id = w.buddy_id JOIN users u ON u.id = b.creator_id
                LEFT JOIN profiles p ON p.user_id = u.id
                WHERE w.week = ? AND b.visibility = 'public' AND b.status = 'active' AND b.reviewed_at > 0
                GROUP BY b.creator_id ORDER BY chats DESC LIMIT 10`).bind(now(), week).all(),
    db.prepare('SELECT buddy_id, COUNT(*) AS n FROM buddy_likes GROUP BY buddy_id ORDER BY n DESC LIMIT 20').all(),
  ]);
  const pick = async (rows, key) => {
    const out = [];
    for (const r of rows) {
      const b = await loadBuddy(r.buddy_id);
      // อันดับเป็นสิทธิพิเศษของบัดดี้ที่แอดมินตรวจผ่านแล้ว (บัดดี้ของระบบขึ้นได้เสมอ)
      if (!b || (b.userMade && !b.reviewed)) continue;
      out.push({ id: b.id, name: b.name, emoji: b.emoji, creator: b.creator, creatorName: b.creatorName || '', userMade: !!b.userMade, [key]: r[key === 'likes' ? 'n' : key] });
      if (out.length >= 10) break;
    }
    return out;
  };
  return {
    week,
    buddies: await pick(weekly.results, 'chats'),
    creators: creators.results.map((r) => ({ username: r.username, name: r.public_name || '', emoji: r.emoji || '🙂', chats: r.chats, buddies: r.buddies, amazing: !!r.amazing })),
    liked: await pick(liked.results, 'likes'),
  };
}
