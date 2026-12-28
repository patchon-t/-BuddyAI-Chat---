// ตรวจและซ่อมรูปแบบคำตอบของบัดดี้ ให้ทุกส่วนเป็น *การกระทำ* "คำพูด" หรือ [บรรทัดสถานะ] เสมอ

const SAFETY = /1323/;

// อักษรของภาษาอื่นที่โมเดลบางตัวหลุดพูดออกมา (จีน ญี่ปุ่น เกาหลี รัสเซีย อาหรับ ฮินดี ฮีบรู ลาว เขมร พม่า)
// ไม่รวมอักษรอังกฤษ เพราะคนไทยใช้คำทับศัพท์และชื่อเฉพาะเป็นปกติ
const FOREIGN_CHARS = '\\u0400-\\u04ff\\u0590-\\u05ff\\u0600-\\u06ff\\u0900-\\u097f\\u0e80-\\u0eff\\u1000-\\u109f\\u1100-\\u11ff\\u1780-\\u17ff' +
  '\\u3000-\\u303f\\u3040-\\u30ff\\u3130-\\u318f\\u3400-\\u4dbf\\u4e00-\\u9fff\\uac00-\\ud7af\\uf900-\\ufaff\\uff00-\\uffef';
const FOREIGN = new RegExp(`[${FOREIGN_CHARS}]`);
const FOREIGN_RUN = new RegExp(`[${FOREIGN_CHARS}]+(?:[ \\t]*[${FOREIGN_CHARS}]+)*`, 'g');

export function hasForeignScript(text) {
  return FOREIGN.test(String(text || ''));
}

// ผู้สร้างตั้งใจให้บัดดี้พูดภาษาอื่น (เช่น เขียนนิสัยหรือข้อความแรกเป็นภาษาญี่ปุ่น) ก็ไม่ต้องตัดทิ้ง
export function allowsForeign(buddy) {
  const b = buddy || {};
  return hasForeignScript([b.personality, b.publicInfo, b.firstMessage, b.systemPrompt, b.speech?.style, b.speech?.self, b.speech?.you].join(' '));
}

// ตัดคำภาษาอื่นที่หลุดมาออก และลบบรรทัดที่เหลือแต่เครื่องหมายเปล่า
export function stripForeign(text) {
  const out = [];
  for (const line of String(text || '').split('\n')) {
    if (!hasForeignScript(line)) { out.push(line); continue; }   // บรรทัดว่าง (เว้นย่อหน้า) คงไว้ตามเดิม
    const l = line
      .replace(FOREIGN_RUN, '\u0001')
      .replace(/(["*])[ \t]*\u0001[ \t]*/g, '$1')
      .replace(/[ \t]*\u0001[ \t]*(["*])/g, '$1')
      .replace(/[ \t]*\u0001[ \t]*/g, ' ')
      .replace(/\*\s*\*/g, '').replace(/"\s*"/g, '').trim();
    if (/[\p{L}\p{N}]/u.test(l)) out.push(l);
  }
  return out.join('\n');
}

// ปรับเครื่องหมายต่างๆ ให้เป็นแบบเดียวกัน และตัดสิ่งที่โมเดลชอบใส่เกินมา
export function normalize(text, charName) {
  let t = String(text || '');
  t = t.replace(/<think>[\s\S]*?<\/think>/gi, '');                 // ความคิดของโมเดลบางรุ่น
  t = t.replace(/[“”„‟«»]/g, '"').replace(/[‘’]/g, "'");
  t = t.replace(/[【［]/g, '[').replace(/[】］]/g, ']');
  t = t.replace(/\*\*\*([^*]+)\*\*\*/g, '*$1*').replace(/\*\*([^*]+)\*\*/g, '*$1*');
  t = t.replace(/(^|\s)_([^_\n]+)_(?=\s|$)/g, '$1*$2*');
  t = t.replace(/^\s{0,3}#{1,6}\s+/gm, '').replace(/^\s*[-•]\s+/gm, '');
  const name = escapeRe(charName);
  t = t.replace(new RegExp(`^\\s*\\*{0,2}${name}\\*{0,2}\\s*[:：]\\s*`, 'gm'), '');
  t = t.replace(/^\s*\((?:OOC|ooc|นอกบท)[^)]*\)\s*$/gm, '');
  return t
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .join('\n');
}

// แยกบรรทัดเป็นชิ้น: action / quote / status / plain
function tokenize(line) {
  const out = [];
  const re = /\*[^*]+\*|"[^"]*"|\[[^\]\n]+\]/g;
  let last = 0;
  let m;
  while ((m = re.exec(line))) {
    if (m.index > last) out.push({ type: 'plain', text: line.slice(last, m.index) });
    out.push({ type: m[0][0] === '*' ? 'action' : m[0][0] === '[' ? 'status' : 'quote', text: m[0] });
    last = re.lastIndex;
  }
  if (last < line.length) out.push({ type: 'plain', text: line.slice(last) });
  return out;
}

// ข้อความนอกเครื่องหมายที่มีตัวอักษรจริง (ไม่ใช่แค่ช่องว่างหรือจุด)
const meaningful = (s) => /[\p{L}\p{N}]/u.test(s);

export function check(text) {
  const lines = text.split('\n').filter(Boolean);
  let actions = 0;
  let stray = 0;
  for (const line of lines) {
    for (const tok of tokenize(line)) {
      if (tok.type === 'action') actions++;
      if (tok.type === 'plain' && meaningful(tok.text)) stray++;
    }
  }
  const unbalanced = (text.match(/\*/g) || []).length % 2 === 1 || (text.match(/"/g) || []).length % 2 === 1;
  return {
    ok: lines.length > 0 && actions > 0 && stray === 0 && !unbalanced, actions, stray, unbalanced,
    // เพี้ยนเล็กน้อย (มีการกระทำอยู่แล้ว แค่ลืมปิดเครื่องหมายหรือหลุดไม่เกิน 2 จุด): ซ่อมเองได้ทันที ไม่ต้องเรียก AI อีกรอบ
    minor: actions > 0 && stray <= 2,
  };
}

// แท็กค่าความสัมพันธ์ที่ AI ใส่ไว้บรรทัดแรก เช่น [rel +3] ดึงออกจากข้อความแล้วคืนเป็นตัวเลข (±REL_MAX)
export const REL_MAX = 5;
const REL_LINE = /^[ \t]*\[\s*(?:rel|relationship|ความสัมพันธ์)\s*[:：]?\s*([+-]?\s*\d+)\s*\][ \t]*$/gim;
export function extractRel(text) {
  let rel = null;
  const out = String(text || '').replace(REL_LINE, (_, n) => {
    if (rel === null) rel = Math.max(-REL_MAX, Math.min(REL_MAX, Number(n.replace(/\s/g, '')) || 0));
    return '';
  });
  return { rel, text: out.split('\n').filter((l) => l.trim()).join('\n') };
}
export const relTag = (n) => (n ? `[rel ${n > 0 ? '+' : ''}${n}]\n` : '');

export const isSafetyMessage = (text) => SAFETY.test(text);

// คำตอบที่หลุดบท: พูดเหมือน AI หรือผู้ช่วย
const OOC = /(ในฐานะ\s*(?:AI|เอไอ|ผู้ช่วย|โมเดล|ปัญญาประดิษฐ์)|โมเดลภาษา|language model|as an ai|I'?m an AI|(?:ฉัน|ผม|ข้า)เป็น(?:แค่|เพียง)?\s*(?:AI|เอไอ|ปัญญาประดิษฐ์|ผู้ช่วย)|ผู้ช่วย AI|AI assistant)/i;
export const isOutOfCharacter = (text) => OOC.test(text);

// บัดดี้ข้ามเวลาเอง เช่น "— เช้าวันต่อมา —" (ใช้ตรวจเฉพาะเมื่อผู้เล่นไม่ได้ขอข้ามเวลา)
const TIME_SKIP = /(เช้าวัน(?:ต่อมา|รุ่งขึ้น|ใหม่)|รุ่งเช้า|วันรุ่งขึ้น|วันต่อมา|คืนต่อมา|(?:หลาย|ไม่กี่|สอง|สาม)\s*(?:ชั่วโมง|วัน|สัปดาห์)(?:ต่อมา|ผ่านไป)|เวลาผ่านไป|—\s*[^—\n]{0,20}ต่อมา\s*—)/;
const ASK_SKIP = /(ข้าม|ตัด|ต่อมา|พรุ่งนี้|เช้า|คืนนี้|ตื่น|นอน|ฝันดี|ราตรี|เจอกันใหม่|บ๊ายบาย|บาย)/;
export const isUnwantedTimeSkip = (reply, userText) => TIME_SKIP.test(reply) && !ASK_SKIP.test(String(userText || ''));

// สั้นเกินไป: ขอใหม่ทำให้ผู้เล่นรอเพิ่มเท่าตัว จึงขอใหม่เฉพาะที่สั้นจนคุยต่อไม่ได้จริงๆ (เดิมต่ำกว่า 4 บรรทัดก็ขอใหม่)
export const isTooShort = (text) => {
  const lines = text.split('\n').filter(Boolean);
  return lines.length < 2 || text.length < 80;
};

// ภาษาอื่นหลุดมาแค่คำเดียวสั้นๆ: ตัดทิ้งได้เลย ไม่ต้องขอคำตอบใหม่ทั้งก้อน
export const foreignCount = (text) => (String(text || '').match(new RegExp(FOREIGN, 'g')) || []).length;
export const FOREIGN_SLIP = 4;

// ซ่อมแบบไม่ต้องเรียก AI (ใช้เมื่อเรียกซ่อมแล้วยังไม่ผ่าน)
const NARRATION_START = /^(เขา|เธอ|ร่าง|เสียง|มือ|สายตา|ดวงตา|ใบหน้า|แสง|ลม|ฝน|ประตู|ห้อง|รอยยิ้ม|ทันใดนั้น|จู่ๆ|ครู่หนึ่ง|หลังจาก|ขณะ|พลาง)/;

export function forceFormat(text, charName) {
  const name = new RegExp(`^${escapeRe(charName)}`);
  let t = text;
  // ปิดเครื่องหมายที่ค้าง
  if ((t.match(/\*/g) || []).length % 2 === 1) t = t.replace(/\*(?=[^*]*$)/, '');
  if ((t.match(/"/g) || []).length % 2 === 1) t = t.replace(/"(?=[^"]*$)/, '');

  const lines = t.split('\n').filter(Boolean).map((line) => {
    const toks = tokenize(line);
    const hasQuote = toks.some((x) => x.type === 'quote');
    return toks
      .map((tok) => {
        if (tok.type !== 'plain' || !meaningful(tok.text)) return tok.text;
        const s = tok.text.trim();
        const narration = name.test(s) || NARRATION_START.test(s);
        return narration || hasQuote ? ` *${s}* ` : ` "${s}" `;
      })
      .join('')
      .replace(/\s{2,}/g, ' ')
      .trim();
  });

  if (!lines.some((l) => /\*[^*]+\*/.test(l))) {
    lines.splice(/^\[[^\]]+\]$/.test(lines[0] || '') ? 1 : 0, 0, `*${charName}นิ่งไปครู่หนึ่ง*`);
  }
  return lines.join('\n');
}

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// ตัดบรรทัดตัดฉากแบบ "*— เช้าวันต่อมา —*" ทิ้ง (ใช้เมื่อขอใหม่แล้วยังข้ามเวลาอยู่)
export function stripTimeSkip(text) {
  const out = text
    .split('\n')
    .filter((l) => !(/^\*?\s*[—–-]{1,3}[^*"]{0,40}[—–-]{1,3}\s*\*?$/.test(l.trim()) && TIME_SKIP.test(l)))
    .join('\n');
  return out.trim() || text;
}

// การกระทำ *...* ต้องเป็นบุคคลที่สาม: สรรพนามแทนตัวบัดดี้/ผู้ใช้ที่หลุดเข้ามา (กู มึง ข้า เอ็ง ฉัน ...)
// เปลี่ยนเป็นชื่อบัดดี้และชื่อผู้ใช้ ส่วนคำพูด "..." คงสรรพนามเดิมไว้
// ตัดคำภาษาไทยก่อน จะได้ไม่ไปเปลี่ยนคำอื่นที่ขึ้นต้นเหมือนกัน เช่น ข้าง ข้าว ข้าม กูเกิล
const SELF_PRONOUNS = ['กู', 'ข้า', 'ฉัน', 'ชั้น', 'ข้าพเจ้า', 'อั๊ว', 'กระผม'];
const YOU_PRONOUNS = ['มึง', 'เอ็ง', 'ลื้อ', 'แก'];
// คำที่เป็นได้ทั้งสรรพนามและคำอื่น (ผม = เส้นผม, เขา/เธอ = บุคคลที่สาม) ห้ามเปลี่ยนเอง
const AMBIGUOUS = new Set(['ผม', 'เรา', 'เขา', 'เธอ', 'หนู', 'เค้า', 'ตัวเอง', 'นาย', 'เจ้า', 'พี่', 'น้อง']);
const segmenter = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter('th', { granularity: 'word' }) : null;

export function thirdPersonActions(text, charName, userName, speech = {}) {
  if (!charName || !userName) return text;
  const self = new Set(SELF_PRONOUNS);
  const you = new Set(YOU_PRONOUNS);
  if (speech.self && !AMBIGUOUS.has(speech.self.trim())) self.add(speech.self.trim());
  if (speech.you && !AMBIGUOUS.has(speech.you.trim())) you.add(speech.you.trim());
  return String(text || '').replace(/\*[^*\n]+\*/g, (act) => {
    if (!segmenter) {
      return act.replace(/กู(?!เกิ)/g, charName).replace(/มึง/g, userName).replace(/เอ็ง/g, userName);
    }
    const parts = [...segmenter.segment(act)].map((x) => x.segment);
    return parts
      .map((w, i) => {
        if (self.has(w) && !(w === 'กู' && /^เกิ/.test(parts[i + 1] || ''))) return charName;
        if (you.has(w)) return userName;
        return w;
      })
      .join('');
  });
}

// บรรทัดสถานะที่ผู้สร้างบัดดี้กำหนด เช่น [วัน | เวลา | สถานที่] ต้องอยู่บรรทัดแรกของทุกคำตอบ
const STATUS_ONLY = /^\[[^\]\n]+\]$/;
const isRelTag = (l) => /^\[\s*(?:rel|relationship|ความสัมพันธ์)\b/i.test(l);
const isStatus = (l) => STATUS_ONLY.test(l) && !isRelTag(l);

// บรรทัดสถานะของข้อความ (ถ้ามี) เช่นจากคำตอบก่อนหน้า
export function statusLineOf(text) {
  const first = String(text || '').trim().split('\n')[0]?.trim() || '';
  return isStatus(first) ? first : '';
}

// แบบที่ผู้สร้างกรอก ทำให้เป็น [ ... ] บรรทัดเดียวเสมอ
export function statusTemplate(raw) {
  const t = String(raw || '').replace(/\s*\n\s*/g, ' ').trim().replace(/^\[+|\]+$/g, '').trim();
  return t ? `[${t}]` : '';
}

// โมเดลลืมบรรทัดสถานะ: ย้ายขึ้นบรรทัดแรกถ้าอยู่ผิดที่ ไม่งั้นใช้สถานะล่าสุดของเรื่อง (หรือแบบที่ผู้สร้างกำหนด)
export function ensureStatusLine(text, fallback) {
  const lines = String(text || '').split('\n').map((l) => l.trim()).filter(Boolean);
  if (lines.length && isStatus(lines[0])) return lines.join('\n');
  // สถานะติดอยู่หน้าบรรทัดแรก เช่น "[เช้า | บ้าน] *ยิ้ม*"
  const inline = /^(\[[^\]\n]+\])\s*(\S.*)$/.exec(lines[0] || '');
  if (inline && isStatus(inline[1])) return [inline[1], inline[2], ...lines.slice(1)].join('\n');
  const at = lines.findIndex(isStatus);
  if (at > 0) return [lines[at], ...lines.filter((_, i) => i !== at)].join('\n');
  return fallback ? [fallback, ...lines].join('\n') : lines.join('\n');
}

// ลูกน้ำที่โมเดลบางตัวชอบใส่คั่นกลางประโยคไทยเหมือนภาษาอังกฤษ (ภาษาไทยเว้นวรรคแทน)
// คงไว้: ตัวเลข 1,000 ข้อความที่ไม่ใช่ภาษาไทยทั้งสองข้าง ลิงก์ โค้ดใน `...` และวงเล็บเหลี่ยมต้นบรรทัด (บรรทัดสถานะ)
// ดูแค่ตัวอักษรที่อยู่ติดลูกน้ำ ผลของต้นบรรทัดจึงไม่เปลี่ยนเมื่อมีข้อความต่อท้าย ใช้กับคำตอบที่กำลังทยอยพิมพ์ได้
const COMMA_RUN = /[ \t]*,(?:[ \t]*,)*[ \t]*/g;
const KEEP_COMMAS = /^\s*\[[^\]]*\]?|(?:https?:\/\/|www\.)\S*[^\s,]|`[^`]*`?/gi;
const THAI = /[\u0e01-\u0e3a\u0e40-\u0e4f]/;
const LEFT_EDGE = /([^\s"'*€)\].…!?~%])[\s"'*€)\].…!?~%]*$/u;
const RIGHT_EDGE = /^[\s"'*€([.…]*([^\s"'*€([.…])/u;

function tidyLine(line) {
  if (!line.includes(',')) return line;
  const keep = [...line.matchAll(KEEP_COMMAS)].map((m) => [m.index, m.index + m[0].length]);
  return line.replace(COMMA_RUN, (run, at) => {
    const comma = at + run.indexOf(',');
    if (keep.some(([a, b]) => comma >= a && comma < b)) return run;
    const before = line.slice(0, at);
    const after = line.slice(at + run.length);
    if (run === ',' && /\p{Nd}$/u.test(before) && /^\p{Nd}/u.test(after)) return run;
    if (!THAI.test(LEFT_EDGE.exec(before)?.[1] || '') && !THAI.test(RIGHT_EDGE.exec(after)?.[1] || '')) return run;
    if (!before.trim() || !after.trim()) return '';
    // ติดเครื่องหมายคำพูดหรือดอกจัน: ถ้าเพิ่งเปิดหรือกำลังจะปิด ไม่ต้องเหลือช่องว่างไว้ข้างใน
    const inside = (mark) => (before.split(mark).length - 1) % 2 === 1;
    const l = before.slice(-1);
    const r = after[0];
    if (/["*]/.test(l) && inside(l)) return '';
    if (/["*]/.test(r) && inside(r)) return '';
    if (/[)\].…!?~]/.test(r)) return '';
    return ' ';
  });
}

const FENCE = /^\s*```/;
export function tidyCommas(text) {
  const t = String(text ?? '');
  if (!t.includes(',')) return t;
  let code = false;
  return t.split('\n').map((line) => {
    if (FENCE.test(line)) { code = !code; return line; }
    return code ? line : tidyLine(line);
  }).join('\n');
}

// แบบเดียวกันสำหรับคำตอบที่กำลังทยอยพิมพ์: รับข้อความทีละส่วน คืนส่วนที่ส่งให้ผู้เล่นได้แล้ว
// ท้ายข้อความที่ยังตัดสินไม่ได้ (ช่องว่าง หรือลูกน้ำที่ยังไม่รู้ว่าตามด้วยอะไร) เก็บไว้ก่อนจนกว่าส่วนถัดไปจะมา
const UNDECIDED = /[ \t]*(?:,[\s,"'*€([.…]*)?$/;
export function commaStream() {
  let line = '';
  let sent = 0;
  let code = false;
  return (text) => {
    const parts = String(text || '').split('\n');
    let out = '';
    parts.forEach((part, i) => {
      line += part;
      const ended = i < parts.length - 1;
      const fence = FENCE.test(line);
      const ready = ended ? line : line.slice(0, UNDECIDED.exec(line).index);
      const shown = code || fence ? ready : tidyLine(ready);
      out += shown.slice(sent) + (ended ? '\n' : '');
      sent = shown.length;
      if (!ended) return;
      if (fence) code = !code;
      line = '';
      sent = 0;
    });
    return out;
  };
}
