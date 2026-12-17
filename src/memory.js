// เฟส 5: ความจำระยะยาว — สรุปข้อความเก่าที่หลุดจากหน้าต่าง MAX_HISTORY เก็บไว้ในตาราง chat_memory
import { now } from './db.js';
import { chatWithFallback, configuredProviders } from './providers.js';
import { fillVars } from './prompt.js';

export const MEMORY_BATCH = 12;   // สรุปเมื่อมีข้อความเก่าที่ยังไม่สรุปอย่างน้อยเท่านี้
export const MEMORY_MAX = 1200;   // ความยาวสูงสุดของบันทึกความจำ (ตัวอักษร)

export async function loadMemory(db, chatId) {
  const row = await db.prepare('SELECT summary, upto FROM chat_memory WHERE chat_id = ?').bind(chatId).first();
  return row || { summary: '', upto: 0 };
}

export function memorySection(summary, buddyName, userName) {
  const s = String(summary || '').trim();
  if (!s) return '';
  return `## ความจำของ ${buddyName} เรื่องที่ผ่านมากับ ${userName} (ใช้ต่อเรื่องให้ต่อเนื่อง ห้ามท่องออกมาตรงๆ)\n${s}\n\n`;
}

const SUMMARY_PROMPT = `คุณเป็นผู้จดบันทึกความจำให้ตัวละครในเรื่องแชท อ่านบันทึกเดิมและบทสนทนาใหม่ แล้วเขียนบันทึกความจำฉบับใหม่เป็นภาษาไทย
- จดเฉพาะเรื่องสำคัญ: ข้อมูลที่ผู้เล่นเล่าเกี่ยวกับตัวเอง (ชื่อเล่น สิ่งที่ชอบ เรื่องที่กังวล) เหตุการณ์สำคัญ สัญญาที่ให้กัน และสถานที่ที่เรื่องดำเนินอยู่
- เขียนเป็นข้อสั้นๆ ขึ้นต้นด้วย "- " ไม่เกิน 12 ข้อ รวมไม่เกิน ${MEMORY_MAX} ตัวอักษร
- ห้ามแต่งเพิ่ม ห้ามจดเนื้อหาทางเพศ และห้ามจดข้อมูลส่วนตัวที่อ่อนไหว เช่น เบอร์โทร ที่อยู่ รหัสผ่าน
ตอบกลับเฉพาะบันทึกความจำ`;

// เรียกหลังบันทึกข้อความใหม่: ถ้ามีข้อความเก่าพ้นหน้าต่างพอแล้ว ให้ AI สรุปรวมเข้าไป
export async function updateMemory(db, env, chatId, buddy, userName, windowSize) {
  if (configuredProviders(env).length === 0) return null;
  const mem = await loadMemory(db, chatId);
  // id ของข้อความที่เก่าที่สุดที่ยังอยู่ในหน้าต่าง
  const edge = await db
    .prepare('SELECT id FROM messages WHERE chat_id = ? ORDER BY id DESC LIMIT 1 OFFSET ?')
    .bind(chatId, windowSize - 1)
    .first();
  if (!edge) return null;
  const { results } = await db
    .prepare('SELECT id, role, content FROM messages WHERE chat_id = ? AND id > ? AND id < ? ORDER BY id LIMIT 60')
    .bind(chatId, mem.upto, edge.id)
    .all();
  if (results.length < MEMORY_BATCH) return null;
  const convo = results
    .map((m) => `${m.role === 'user' ? userName : buddy.name}: ${fillVars(m.content, userName, buddy.name).slice(0, 600)}`)
    .join('\n');
  const res = await chatWithFallback(
    env,
    SUMMARY_PROMPT,
    [{ role: 'user', content: `บันทึกเดิม:\n${mem.summary || '(ยังไม่มี)'}\n\nบทสนทนาใหม่:\n${convo}` }],
    { temperature: 0.2, maxTokens: 900, aux: true, purpose: 'memory' },
  );
  const summary = String(res.text || '').trim().slice(0, MEMORY_MAX);
  if (!summary) return null;
  const upto = results[results.length - 1].id;
  await db
    .prepare(
      `INSERT INTO chat_memory (chat_id, summary, upto, updated_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(chat_id) DO UPDATE SET summary = excluded.summary, upto = excluded.upto, updated_at = excluded.updated_at`,
    )
    .bind(chatId, summary, upto, now())
    .run();
  return summary;
}
