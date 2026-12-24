// คำถามของบัดดี้: ตรวจว่าบัดดี้ตั้งคำถามแนวปรัชญา ปริศนา หรือเกมถามตอบเอง และดูว่าคำตอบที่แล้วถามไปแล้วหรือยัง
// ตรวจเฉพาะในคำพูด "..." และตั้งใจให้จับเฉพาะแบบที่ชัด คำถามปกติในฉาก (เช่น "กินข้าวยัง" "ทายสิว่าซื้ออะไรมา") ต้องไม่โดน

const quotes = (text) => (String(text || '').match(/"[^"]+"/g) || []).map((q) => q.slice(1, -1));

const RIDDLE = [
  /อะไรเอ่ย/,
  /(?:อะไร|สิ่งใด)(?:คือ|เป็น)สิ่งที่(?=.{0,80}(?:คน|มนุษย์|ยิ่ง|แต่|ชีวิต|หัวใจ|ความ))/,
  /(?:อะไร|สิ่งใด)(?:ที่)?ยิ่ง.{1,40}ยิ่ง/,
  /(?:ความหมาย|นิยาม)(?:ที่แท้จริง)?ของ(?:คำว่า\s*)?['‘]?(?:ชีวิต|ความรัก|ความสุข|ความกลัว|อิสรภาพ|การมีชีวิต|การมีอยู่|ตัวตน).{0,20}(?:อะไร|ยังไง|อย่างไร|แบบไหน)/,
  /(?:ชีวิต|ความรัก|ความสุข|ความกลัว|ความเหงา|อิสรภาพ|ตัวตน)(?:ที่แท้จริง|จริง\s?ๆ)?(?:แล้ว)?\s*คืออะไร/,
  /(?:คนเรา|มนุษย์).{0,60}(?:เพื่ออะไร|เพราะอะไร|ทำไม|กันแน่|จริงไหม|จริงหรือ)/,
];
// ตั้งกติกาถามตอบเอง: มีทั้ง "คำถามข้อแรก" และ "ตอบถูก/ผิด" ในคำตอบเดียวกัน
const QUIZ_ASK = /คำถาม(?:แรก|ข้อ(?:แรก|ที่|ต่อไป)|ที่\s*(?:หนึ่ง|สอง|สาม|\d)|ต่อไป)|ข้อ(?:แรก|ต่อไป)\s*(?:คือ|\.\.\.|…)/;
const QUIZ_SCORE = /ตอบ(?:ได้|มา)?\s*(?:ถูก|ผิด)|ทาย(?:ได้)?\s*(?:ถูก|ผิด)/;

export function isRiddleTalk(text) {
  const q = quotes(text);
  if (q.some((s) => RIDDLE.some((re) => re.test(s)))) return true;
  const all = q.join('\n');
  return QUIZ_ASK.test(all) && QUIZ_SCORE.test(all);
}

// คำพูดสุดท้ายของคำตอบเป็นคำถามไหม
const ENDS_ASKING = /(?:[?？]|ไหม|มั้ย|มั๊ย|หรือเปล่า|รึเปล่า|หรือยัง|รึยัง|หรือไม่|อะไร|ทำไม|ยังไง|อย่างไร|ที่ไหน|ตรงไหน|เมื่อไหร่|เมื่อไร|เท่าไหร่)(?:\s|อยู่|ล่ะ|ละ|นะ|ฮะ|ครับ|คะ|ค่ะ|จ๊ะ|วะ|กัน|ดี|แน่|เนี่ย|['’.…!?？~])*$/;
export function endsWithQuestion(text) {
  const last = quotes(text).pop();
  return !!last && ENDS_ASKING.test(last.trim());
}

// มีคนตั้งใจให้คุยแบบนี้: ผู้สร้างเขียนให้ตัวละครชอบปรัชญาหรือปริศนา หรือผู้เล่นขอเล่นเอง
const WANTS = /ปรัชญา|นักปราชญ์|คำถามชวนคิด|คำทาย|(?:ตั้ง|ถาม|ชอบ|ทาย|ไข|เล่น|แก้|ขอ)ปริศนา|ปริศนา(?:มา|หน่อย|สัก)|(?:เล่น|เกม)ทาย|ทายปัญหา|ลับสมอง|ปัญหาเชาวน?์|ถามตอบ|ควิซ|พิธีกรเกมโชว์|สฟิงซ์|\b(?:quiz|riddles?|philosoph\w*)\b/gi;
// "ห้ามถามปรัชญา" "เบื่อปริศนา" ไม่นับว่าอยากได้
const NOT_WANTED = /ห้าม|ไม่|อย่า|เลิก|หยุด|งด|เบื่อ|รำคาญ|เกลียด/;
const COMPLAINT = /ทำไม|อีกแล้ว|เยอะ|ไม่เอา|ไม่ต้อง/;
function wants(text) {
  const t = String(text || '');
  for (const m of t.matchAll(WANTS)) {
    const end = m.index + m[0].length;
    // "ไม่พูดมาก ชอบปริศนา": ขึ้นประโยคใหม่ด้วยกริยา คำปฏิเสธข้างหน้าไม่เกี่ยวกัน
    const fresh = /^(?:ตั้ง|ถาม|ชอบ|ทาย|ไข|เล่น|แก้|ขอ)/.test(m[0]) && /(?:^|\s)$/.test(t.slice(0, m.index));
    const before = fresh ? '' : t.slice(Math.max(0, m.index - 30), m.index).split(/[\n.]/).pop();
    if (!NOT_WANTED.test(before) && !COMPLAINT.test(t.slice(end, end + 25).split('\n')[0])) return true;
  }
  return false;
}

export function riddlesByDesign(buddy, creatorText = '') {
  const b = buddy || {};
  return [b.personality, b.publicInfo, b.job, b.speech?.style, creatorText, ...(b.tags || [])].some(wants);
}

// ผู้สร้างเขียนให้ตัวละครช่างถาม (เช่น ขี้สงสัย ชอบซักไซ้): ถามบ่อยได้ตามนิสัย แต่ยังห้ามปริศนา
const CURIOUS = /(?:ช่าง|ขี้|ชอบ)\s?(?:ถาม|สงสัย|ซักถาม|ซักไซ้)/g;
export function asksByDesign(buddy, creatorText = '') {
  const b = buddy || {};
  return [b.personality, b.speech?.style, creatorText].some((t) => [...String(t || '').matchAll(CURIOUS)]
    .some((m) => !NOT_WANTED.test(String(t).slice(Math.max(0, m.index - 15), m.index))));
}

// ดูข้อความล่าสุดของผู้เล่นไม่กี่ข้อความ เกมที่ผู้เล่นขอจะได้เล่นต่อได้หลายรอบ
export function playerWantsRiddles(history, n = 4) {
  return (history || []).filter((m) => m.role === 'user' && !String(m.content).startsWith('[ระบบ:')).slice(-n).some((m) => wants(m.content));
}
