// ลบบัญชีถาวร: ข้อมูลทุกอย่างที่ผูกกับผู้ใช้หายไปในครั้งเดียว กู้คืนไม่ได้
import { USER_TABLES } from './db.js';
import { login } from './auth.js';
import { isAdmin } from './prompts-store.js';
import { deleteStage } from './stage.js';

const httpError = (status, message) => Object.assign(new Error(message), { status });
const PURGE_IMAGES = 30; // Workers แผนฟรีจำกัดจำนวนคำขอย่อยต่อครั้ง

// ยืนยันว่าเป็นเจ้าของจริง: มีรหัสผ่านต้องใส่รหัส · บัญชี Google ที่ไม่มีรหัส พิมพ์ชื่อผู้ใช้ของตัวเอง
async function confirmOwner(db, user, body) {
  if (!user.has_password) {
    const typed = String(body?.username || '').trim().replace(/^@/, '').toLowerCase();
    if (typed !== user.username.toLowerCase()) throw httpError(400, `พิมพ์ชื่อผู้ใช้ ${user.username} เพื่อยืนยัน`);
    return;
  }
  try {
    await login(db, { username: user.username, password: body?.password }); // ใส่ผิดหลายครั้งถูกพักเหมือนตอนล็อกอิน
  } catch (e) {
    // ไม่ใช้ 401 เพราะหน้าเว็บจะเข้าใจว่าหลุดจากระบบ
    if (e.status === 401) throw httpError(403, 'รหัสผ่านไม่ถูกต้อง');
    throw e;
  }
}

export async function deleteAccount(db, env, user, body, request, bg) {
  // สิทธิ์แอดมินผูกกับชื่อผู้ใช้ ถ้าลบแล้วชื่อว่าง คนอื่นสมัครชื่อนี้จะได้สิทธิ์แอดมินไป
  if (isAdmin(env, user)) throw httpError(400, 'บัญชีแอดมินลบเองไม่ได้ เอาชื่อนี้ออกจาก ADMIN_USERNAMES ก่อน');
  await confirmOwner(db, user, body);

  const id = user.id;
  const [{ results: stages }, { results: images }] = await Promise.all([
    db.prepare(`SELECT buddy_id FROM buddy_stage WHERE owner_id = ?1
                UNION SELECT buddy_id FROM stage_models WHERE owner_id = ?1
                UNION SELECT s.buddy_id FROM buddy_stage s JOIN buddies b ON b.id = s.buddy_id WHERE b.creator_id = ?1`).bind(id).all(),
    db.prepare('SELECT id FROM images WHERE owner_id = ? ORDER BY created_at DESC LIMIT ?').bind(id, PURGE_IMAGES).all(),
  ]);
  for (const s of stages) await deleteStage(env, db, s.buddy_id);

  const run = (sql) => db.prepare(sql).bind(id);
  const myChats = 'SELECT id FROM chats WHERE user_id = ?';
  const myBuddies = 'SELECT id FROM buddies WHERE creator_id = ?';
  await db.batch([
    run(`DELETE FROM messages WHERE chat_id IN (${myChats})`),
    run(`DELETE FROM chat_memory WHERE chat_id IN (${myChats})`),
    run('DELETE FROM review_reports WHERE review_id IN (SELECT id FROM buddy_reviews WHERE user_id = ?)'),
    // บัดดี้ที่ปั้นไว้ รวมตัวที่เผยแพร่ พร้อมสถิติและรีวิวของมัน
    run(`DELETE FROM review_reports WHERE review_id IN (SELECT id FROM buddy_reviews WHERE buddy_id IN (${myBuddies}))`),
    ...['reports', 'buddy_stats', 'buddy_weekly', 'buddy_likes', 'buddy_reviews', 'buddy_core', 'buddy_chatters']
      .map((t) => run(`DELETE FROM ${t} WHERE buddy_id IN (${myBuddies})`)),
    run("DELETE FROM prompts WHERE scope IN (SELECT 'buddy:' || id FROM buddies WHERE creator_id = ?)"),
    ...['creator_rewards', 'creator_earnings', 'buddies'].map((t) => run(`DELETE FROM ${t} WHERE creator_id = ?`)),
    run('DELETE FROM images WHERE owner_id = ?'),
    // คนที่เชิญบัญชีนี้มายังต้องนับโควตาต่อวันได้ จึงตัดแค่ตัวตนออก
    run('DELETE FROM invite_uses WHERE inviter_id = ?'),
    run("UPDATE invite_uses SET invitee_id = 'deleted_' || lower(hex(randomblob(12))) WHERE invitee_id = ?"),
    // รายการที่จ่ายเงินจริงเก็บไว้เป็นหลักฐานและกันสลิปใช้ซ้ำ แต่ตัดรูปสลิป หมายเหตุ และตัวตนออก
    run("DELETE FROM topup_orders WHERE user_id = ? AND status != 'paid' AND trans_ref IS NULL"),
    run("UPDATE topup_orders SET slip = '', note = '', user_id = 'deleted' WHERE user_id = ?"),
    ...USER_TABLES.filter((t) => t !== 'topup_orders').map((t) => run(`DELETE FROM ${t} WHERE user_id = ?`)),
    run('DELETE FROM users WHERE id = ?'),
  ]);

  // รูปถูกแคชไว้ที่ Cloudflare ใกล้ผู้ใช้: ล้างเท่าที่ทำได้
  if (bg && typeof caches !== 'undefined' && caches.default) {
    bg(Promise.allSettled(images.map((i) => caches.default.delete(new URL(`/api/images/${i.id}`, request.url).toString()))));
  }
}
