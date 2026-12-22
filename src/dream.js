// ข้อมูลของ "โหมดเหมือนฝัน": รายชื่อฉาก ค่าที่ AI เลือกได้ในแต่ละรอบ และการตรวจคำตอบของ AI
// ฉากและค่าต่างๆ ต้องตรงกับที่ public/dream3d.js (ฉาก 3D) และ style.css (ภาพนิ่ง) วาดได้
// ทุกรอบ AI ส่ง JSON กลับมาว่าจะอยู่ฉากไหน เวลาไหน อากาศแบบไหน บัดดี้ยืนตรงไหน ตัวเล็กใหญ่แค่ไหน ท่าไหน พูดอะไร
// ค่าที่ไม่อยู่ในรายการจะถูกแทนด้วยค่าเดิมของรอบก่อน (หรือค่าตั้งต้นของฉาก) หน้าเว็บจึงไม่พังเพราะ AI ตอบเพี้ยน

// ฉากที่ไปได้ · outdoor: ฉากกลางแจ้ง (ท้องฟ้าเปลี่ยนตามเวลา) · time/weather: ค่าตั้งต้นของฉาก
export const DREAM_SCENES = [
  { id: 'walk', name: 'สวนสาธารณะ', desc: 'สวนสาธารณะ มีทางเดิน ต้นไม้ และเสาไฟ', outdoor: true, time: 'sunset' },
  { id: 'eat', name: 'ร้านอาหาร', desc: 'ร้านอาหารบรรยากาศอบอุ่น โต๊ะสำหรับสองคน', outdoor: false, time: 'night' },
  { id: 'cafe', name: 'คาเฟ่', desc: 'คาเฟ่เงียบๆ มีหน้าต่างบานใหญ่และต้นไม้', outdoor: false, time: 'day' },
  { id: 'cook', name: 'ครัวในบ้าน', desc: 'ครัวในบ้าน มีเคาน์เตอร์และเตา', outdoor: false, time: 'day' },
  { id: 'hug', name: 'ห้องนั่งเล่น', desc: 'ห้องนั่งเล่นมีโซฟาและโคมไฟ', outdoor: false, time: 'night' },
  { id: 'stars', name: 'ดาดฟ้า', desc: 'ดาดฟ้าตึก มองเห็นเมืองและท้องฟ้า', outdoor: true, time: 'night' },
  { id: 'movie', name: 'โรงหนัง', desc: 'โรงหนัง มีจอใหญ่และเก้าอี้สีแดง', outdoor: false, time: 'night' },
  { id: 'rain', name: 'ถนนในเมือง', desc: 'ถนนในเมือง มีตึกและเสาไฟริมทาง', outdoor: true, time: 'night', weather: 'rain' },
  { id: 'beach', name: 'ชายหาด', desc: 'ชายหาด ทรายขาว น้ำทะเล และต้นมะพร้าว', outdoor: true, time: 'sunset' },
  { id: 'camp', name: 'ลานกางเต็นท์', desc: 'ลานกางเต็นท์ในป่า มีกองไฟและเต็นท์', outdoor: true, time: 'night' },
  { id: 'classroom', name: 'ห้องเรียน', desc: 'ห้องเรียน มีกระดานดำ โต๊ะเรียน และหน้าต่าง', outdoor: false, time: 'day' },
  { id: 'library', name: 'ห้องสมุด', desc: 'ห้องสมุด มีชั้นหนังสือสูงและโต๊ะอ่านหนังสือ', outdoor: false, time: 'day' },
  { id: 'market', name: 'ตลาดนัดกลางคืน', desc: 'ตลาดนัดกลางคืน มีร้านแผงลอยและไฟประดับ', outdoor: true, time: 'night' },
  { id: 'carnival', name: 'สวนสนุก', desc: 'สวนสนุก มีชิงช้าสวรรค์และไฟระยิบระยับ', outdoor: true, time: 'night' },
  { id: 'aquarium', name: 'อะควาเรียม', desc: 'อุโมงค์อะควาเรียม มีปลาว่ายรอบตัว', outdoor: false, time: 'day' },
  { id: 'snow', name: 'เมืองหิมะ', desc: 'เมืองเล็กๆ ที่หิมะตก มีบ้านไม้และต้นสน', outdoor: true, time: 'night', weather: 'snow' },
  { id: 'flowers', name: 'ทุ่งดอกไม้', desc: 'ทุ่งดอกไม้กว้าง มีเนินเขาไกลๆ', outdoor: true, time: 'day' },
  { id: 'sakura', name: 'สวนซากุระ', desc: 'สวนซากุระ กลีบดอกไม้ร่วงโปรยปราย', outdoor: true, time: 'day' },
  { id: 'river', name: 'ริมแม่น้ำ', desc: 'ริมแม่น้ำ มีสะพานและโคมไฟลอยน้ำ', outdoor: true, time: 'night' },
  { id: 'station', name: 'สถานีรถไฟ', desc: 'ชานชาลาสถานีรถไฟ มีม้านั่งและรางรถไฟ', outdoor: true, time: 'sunset' },
  { id: 'mountain', name: 'จุดชมวิวบนภูเขา', desc: 'จุดชมวิวบนยอดเขา มองเห็นทะเลหมอก', outdoor: true, time: 'day' },
  { id: 'store', name: 'ร้านสะดวกซื้อ', desc: 'ร้านสะดวกซื้อ มีชั้นวางของและตู้แช่', outdoor: false, time: 'night' },
  { id: 'gamecenter', name: 'ร้านเกมตู้', desc: 'ร้านเกมตู้ มีตู้เกมไฟกะพริบและตู้คีบตุ๊กตา', outdoor: false, time: 'night' },
];

export const DREAM_TIMES = ['day', 'sunset', 'night'];
export const DREAM_WEATHERS = ['clear', 'rain', 'snow'];
export const DREAM_TONES = ['normal', 'warm', 'cool', 'dreamy'];
export const DREAM_POSITIONS = ['left', 'center', 'right'];
export const DREAM_SIZES = ['small', 'medium', 'large'];
// อารมณ์และท่าทางที่ฉาก 3D / รูป 2D แสดงได้
export const DREAM_MOODS = ['normal', 'happy', 'shy', 'sulky', 'sad', 'surprised'];
export const DREAM_ACTIONS = ['idle', 'wave', 'nod', 'lookaway', 'lean', 'cheer', 'bow', 'shake', 'turn'];

// เหรียญ: ค่าเข้า (ราคาเกม) รวมการตอบ DREAM_FREE_TURNS ครั้งแรก หลังจากนั้นตอบครั้งละ DREAM_TURN_COST เหรียญ
// (100 เหรียญ = 49 บาท ตอบต่ออีก 5 ครั้งราว 5 บาท · ดูโฆษณา 1 ครั้งได้ 5 เหรียญ = ตอบต่อได้อีกราว 2 ครั้ง)
export const DREAM_FREE_TURNS = 5;
export const DREAM_TURN_COST = 2;
// กันแถวในฐานข้อมูลโตไม่สิ้นสุด: ฝันหนึ่งรอบตอบได้สูงสุดเท่านี้ (เกินแล้วให้เริ่มฝันใหม่)
export const DREAM_MAX_TURNS = 300;
export const DREAM_KEEP_STEPS = 40;     // เก็บช่วงเต็มๆ ไว้ในเกมไม่เกินเท่านี้ ที่เก่ากว่าย่อเป็นบรรทัดสั้นๆ
export const DREAM_RECAP_MAX = 24;      // บรรทัดย่อของช่วงเก่าที่เก็บไว้
export const DREAM_PROMPT_STEPS = 8;    // ส่งช่วงล่าสุดแบบเต็มให้ AI เท่านี้
export const DREAM_VIEW_HISTORY = 30;   // ย้อนอ่านในหน้าเว็บได้ไม่เกินเท่านี้ช่วง
export const DREAM_REPLY_MAX = 200;

export const findDreamScene = (id) => DREAM_SCENES.find((s) => s.id === id) || null;

// ราคาของการตอบครั้งถัดไป (ครั้งที่ turnsDone + 1)
export function dreamTurnCost(turnsDone) {
  return turnsDone < DREAM_FREE_TURNS ? 0 : DREAM_TURN_COST;
}

const low = (v) => String(v ?? '').trim().toLowerCase();
const oneOf = (v, list, def) => (list.includes(low(v)) ? low(v) : def);

// AI บางตัวตอบชื่อฉากเป็นภาษาไทย หรือใส่คำเกินมา: เทียบกับ id และชื่อฉาก
function matchScene(v) {
  const t = low(v);
  if (!t) return null;
  const byId = DREAM_SCENES.find((s) => s.id === t);
  if (byId) return byId.id;
  const byName = DREAM_SCENES.find((s) => t.includes(s.name.toLowerCase()) || s.name.toLowerCase().includes(t));
  return byName ? byName.id : null;
}

// ค่าฉากของรอบก่อน (หรือค่าตั้งต้นของฉากเริ่มต้น) ใช้แทนค่าที่ AI ตอบเพี้ยน
export function sceneDefaults(sceneId) {
  const sc = findDreamScene(sceneId) || DREAM_SCENES[0];
  return { scene: sc.id, time: sc.time || 'day', weather: sc.weather || 'clear', tone: 'normal', pos: 'center', size: 'medium' };
}

// ตรวจคำตอบของ AI ทีละช่อง prev คือค่าฉากของรอบก่อน
export function normalizeBeat(j, prev) {
  const p = { ...sceneDefaults(prev?.scene), ...(prev || {}) };
  const scene = matchScene(j?.scene) || p.scene;
  const changed = scene !== p.scene;
  const base = changed ? { ...sceneDefaults(scene), time: p.time } : p;
  // ย้ายฉาก: ถ้า AI ไม่ได้บอกอากาศ ใช้อากาศตั้งต้นของฉากใหม่ (หิมะไม่ตามไปทะเล)
  const sc = findDreamScene(scene);
  let weather = oneOf(j?.weather, DREAM_WEATHERS, changed ? (sc.weather || 'clear') : base.weather);
  if (!sc.outdoor && weather !== 'clear') weather = 'clear';   // ในร่มไม่มีฝน/หิมะตกใส่
  return {
    scene,
    time: oneOf(j?.time, DREAM_TIMES, base.time),
    weather,
    tone: oneOf(j?.tone, DREAM_TONES, changed ? 'normal' : base.tone),
    pos: oneOf(j?.pos ?? j?.position, DREAM_POSITIONS, changed ? 'center' : base.pos),
    size: oneOf(j?.size, DREAM_SIZES, changed ? 'medium' : base.size),
    mood: oneOf(j?.mood, DREAM_MOODS, 'normal'),
    action: oneOf(j?.action ?? j?.pose, DREAM_ACTIONS, 'idle'),
  };
}

// คำอธิบายรูปแบบคำตอบสำหรับ AI
export function dreamFormatGuide(buddyName, userName) {
  const scenes = DREAM_SCENES.map((s) => `${s.id} = ${s.desc}`).join('\n');
  return `ฉากที่มีให้ไป (ใช้ได้เฉพาะ id เหล่านี้):
${scenes}
ค่าที่ต้องตอบทุกรอบ:
- "scene": id ฉากที่เรื่องอยู่ตอนนี้ จะอยู่ที่เดิมหรือย้ายไปฉากอื่นก็ได้ตามเรื่อง หรือตามที่ ${userName} ชวนไป ถ้า ${userName} อยากไปที่ที่ไม่มีในรายการ ให้เลือกฉากที่ใกล้เคียงที่สุด
- "time": ${DREAM_TIMES.join(' / ')} (กลางวัน / เย็น / กลางคืน)
- "weather": ${DREAM_WEATHERS.join(' / ')} (ฉากในร่มใช้ clear)
- "tone": ${DREAM_TONES.join(' / ')} (โทนแสง: ปกติ / อบอุ่น / เย็นๆ / ฟุ้งเหมือนฝัน)
- "pos": ${DREAM_POSITIONS.join(' / ')} (${buddyName}ยืนซ้าย กลาง หรือขวาของภาพ)
- "size": ${DREAM_SIZES.join(' / ')} (${buddyName}อยู่ไกล ตัวเล็ก / ระยะปกติ / ใกล้มาก ตัวใหญ่เต็มจอ)
- "mood": ${DREAM_MOODS.join(' / ')}
- "action": ${DREAM_ACTIONS.join(' / ')} (ยืนเฉย โบกมือ พยักหน้า เบือนหน้า โน้มตัวเข้าหา ชูมือดีใจ โค้ง ส่ายหน้า หันหลังให้)
- "narration": คำบรรยายใต้ภาพ 2-3 ประโยค เล่าสิ่งที่ ${userName} เห็น ได้ยิน และรู้สึก เรียกผู้เล่นว่า "คุณ" บรรยายท่าทางและสีหน้าของ${buddyName} ถ้าย้ายฉากให้เล่าการเดินทางสั้นๆ (ห้ามใส่คำพูดของ${buddyName}ในส่วนนี้)
- "say": คำพูดของ${buddyName} 1-2 ประโยค ด้วยน้ำเสียงและสรรพนามแบบในแชท ไม่ต้องใส่เครื่องหมายคำพูด
- "choices": ทางเลือก 3 ทางว่า ${userName} จะทำหรือพูดอะไรต่อ (สั้นๆ ไม่เกิน 40 ตัวอักษร) อย่างน้อย 1 ทางเป็นการชวนไปที่อื่น`;
}
