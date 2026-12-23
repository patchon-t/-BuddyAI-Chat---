// ฐานข้อมูล D1 — สร้างตารางเองอัตโนมัติครั้งแรกที่ Worker ทำงาน (ไม่ต้องรัน migration)

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    display_name TEXT NOT NULL,
    pass_hash TEXT NOT NULL,
    pass_salt TEXT NOT NULL,
    level INTEGER NOT NULL DEFAULT 1,
    failed_logins INTEGER NOT NULL DEFAULT 0,
    locked_until INTEGER NOT NULL DEFAULT 0,
    google_sub TEXT,
    created_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    expires_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id)`,
  `CREATE TABLE IF NOT EXISTS chats (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    buddy_id TEXT NOT NULL,
    preview TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_chats_user ON chats(user_id, updated_at DESC)`,
  `CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    chat_id TEXT NOT NULL,
    role TEXT NOT NULL,
    content TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_messages_chat ON messages(chat_id, id)`,
  `CREATE INDEX IF NOT EXISTS idx_messages_time ON messages(created_at)`,
  // log ทุกครั้งที่โมเดล AI ล้ม (เก็บ 14 วัน) ดูได้ที่หน้าแอดมิน: ใช้หาสาเหตุที่บัดดี้ตอบไม่ได้
  `CREATE TABLE IF NOT EXISTS ai_failures (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    created_at INTEGER NOT NULL,
    purpose TEXT NOT NULL DEFAULT '',
    provider TEXT NOT NULL,
    key_no INTEGER NOT NULL DEFAULT 1,
    model TEXT NOT NULL DEFAULT '',
    status INTEGER NOT NULL DEFAULT 0,
    kind TEXT NOT NULL,
    retry_after INTEGER NOT NULL DEFAULT 0,
    detail TEXT NOT NULL DEFAULT '',
    served_by TEXT NOT NULL DEFAULT ''
  )`,
  `CREATE INDEX IF NOT EXISTS idx_ai_failures_time ON ai_failures(created_at)`,
  // เจ้า/โมเดล AI ที่พักอยู่ (โควตาหมด ถูกยกเลิก ช้าเกินไป) ให้ Worker ทุกตัวรู้ร่วมกัน: k = 'b:เจ้า' 'c:เจ้า#key:โมเดล' 'm:เจ้า:โมเดล'
  `CREATE TABLE IF NOT EXISTS ai_state (
    k TEXT PRIMARY KEY,
    until INTEGER NOT NULL
  )`,
  // System Prompt ที่แก้จากหน้าเว็บ: scope = 'global' (ผู้พัฒนา) หรือ 'buddy:<id>' (ผู้สร้างบัดดี้)
  `CREATE TABLE IF NOT EXISTS prompts (
    scope TEXT PRIMARY KEY,
    text TEXT NOT NULL,
    updated_by TEXT NOT NULL,
    updated_at INTEGER NOT NULL
  )`,
  // Buddy Lab: บัดดี้ที่ผู้ใช้ปั้นเอง
  `CREATE TABLE IF NOT EXISTS buddies (
    id TEXT PRIMARY KEY,
    creator_id TEXT NOT NULL,
    data TEXT NOT NULL,
    visibility TEXT NOT NULL DEFAULT 'private',
    status TEXT NOT NULL DEFAULT 'active',
    report_count INTEGER NOT NULL DEFAULT 0,
    review_note TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_buddies_creator ON buddies(creator_id)`,
  `CREATE INDEX IF NOT EXISTS idx_buddies_public ON buddies(visibility, status, updated_at DESC)`,
  `CREATE TABLE IF NOT EXISTS images (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL,
    mime TEXT NOT NULL,
    data TEXT NOT NULL,
    size INTEGER NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_images_owner ON images(owner_id)`,
  `CREATE TABLE IF NOT EXISTS reports (
    buddy_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    reason TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (buddy_id, user_id)
  )`,
  // เฟส 4: ยอดแชทของบัดดี้ / โควตานับแชทต่อคนต่อบัดดี้ / ความสนิท
  `CREATE TABLE IF NOT EXISTS buddy_stats (
    buddy_id TEXT PRIMARY KEY,
    chats INTEGER NOT NULL DEFAULT 0
  )`,
  `CREATE TABLE IF NOT EXISTS chat_quota (
    user_id TEXT NOT NULL,
    buddy_id TEXT NOT NULL,
    window_start INTEGER NOT NULL,
    used INTEGER NOT NULL,
    PRIMARY KEY (user_id, buddy_id)
  )`,
  `CREATE TABLE IF NOT EXISTS bonds (
    user_id TEXT NOT NULL,
    buddy_id TEXT NOT NULL,
    points INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, buddy_id)
  )`,
  // เฟส 5: เหรียญ เช็กอิน ของขวัญ Arcade และความจำระยะยาว
  `CREATE TABLE IF NOT EXISTS wallets (
    user_id TEXT PRIMARY KEY,
    coins INTEGER NOT NULL DEFAULT 0,
    checkin_day TEXT NOT NULL DEFAULT '',
    streak INTEGER NOT NULL DEFAULT 0
  )`,
  // คำสั่งลัดของผู้ใช้ (/ชื่อ → ข้อความ)
  `CREATE TABLE IF NOT EXISTS shortcuts (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    name TEXT NOT NULL,
    text TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_shortcuts_user ON shortcuts(user_id)`,
  // ส่องกระเป๋าตังค์บัดดี้ (เก็บทุกครั้งไว้ดูย้อนหลังฟรี)
  `CREATE TABLE IF NOT EXISTS wallet_peeks (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    buddy_id TEXT NOT NULL,
    chat_id TEXT NOT NULL,
    data TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_wallet_peeks ON wallet_peeks(user_id, buddy_id, created_at DESC)`,
  // การใช้ "ช่วยคิดคำตอบ" (นับสิทธิ์ฟรีต่อวัน)
  `CREATE TABLE IF NOT EXISTS suggest_uses (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    day TEXT NOT NULL,
    free INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_suggest_uses ON suggest_uses(user_id, day)`,
  // รายงานปัญหาจากผู้ใช้
  `CREATE TABLE IF NOT EXISTS bug_reports (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    text TEXT NOT NULL,
    context TEXT NOT NULL DEFAULT '{}',
    status TEXT NOT NULL DEFAULT 'open',
    day TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_bugs_user_day ON bug_reports(user_id, day)`,
  `CREATE TABLE IF NOT EXISTS coin_admin_log (
    id TEXT PRIMARY KEY,
    admin_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    action TEXT NOT NULL,
    amount INTEGER NOT NULL,
    before INTEGER NOT NULL,
    after INTEGER NOT NULL,
    reason TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS ad_rewards (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    day TEXT NOT NULL,
    started_at INTEGER NOT NULL,
    claimed_at INTEGER
  )`,
  `CREATE INDEX IF NOT EXISTS idx_ad_rewards_user_day ON ad_rewards(user_id, day)`,
  // รหัสใช้ครั้งเดียวสำหรับพาผู้ใช้กลับเข้าแอปมือถือหลังล็อกอิน Google ในเบราว์เซอร์
  `CREATE TABLE IF NOT EXISTS app_logins (
    code_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    challenge TEXT NOT NULL,
    expires_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS gift_log (
    user_id TEXT NOT NULL,
    buddy_id TEXT NOT NULL,
    day TEXT NOT NULL,
    n INTEGER NOT NULL,
    PRIMARY KEY (user_id, buddy_id, day)
  )`,
  `CREATE TABLE IF NOT EXISTS arcade_log (
    user_id TEXT NOT NULL,
    day TEXT NOT NULL,
    plays INTEGER NOT NULL,
    PRIMARY KEY (user_id, day)
  )`,
  `CREATE TABLE IF NOT EXISTS arcade_sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    buddy_id TEXT NOT NULL,
    game TEXT NOT NULL,
    day TEXT NOT NULL,
    state TEXT NOT NULL,
    status TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_arcade_user_day ON arcade_sessions(user_id, day)`,
  // เฟส 8: โปรไฟล์ ถูกใจ รีวิว และยอดแชทรายสัปดาห์ (อันดับ)
  `CREATE TABLE IF NOT EXISTS profiles (
    user_id TEXT PRIMARY KEY,
    bio TEXT NOT NULL DEFAULT '',
    emoji TEXT NOT NULL DEFAULT '🙂',
    show_bonds INTEGER NOT NULL DEFAULT 0,
    public_name TEXT NOT NULL DEFAULT '',
    updated_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS buddy_likes (
    user_id TEXT NOT NULL,
    buddy_id TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, buddy_id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_likes_buddy ON buddy_likes(buddy_id)`,
  `CREATE TABLE IF NOT EXISTS buddy_reviews (
    id TEXT PRIMARY KEY,
    buddy_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    rating INTEGER NOT NULL,
    text TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'active',
    report_count INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    UNIQUE (buddy_id, user_id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_reviews_buddy ON buddy_reviews(buddy_id, updated_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_reviews_user ON buddy_reviews(user_id)`,
  `CREATE TABLE IF NOT EXISTS review_reports (
    review_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    reason TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (review_id, user_id)
  )`,
  `CREATE TABLE IF NOT EXISTS buddy_weekly (
    week TEXT NOT NULL,
    buddy_id TEXT NOT NULL,
    chats INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (week, buddy_id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_weekly_week ON buddy_weekly(week, chats DESC)`,
  `CREATE TABLE IF NOT EXISTS personas (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    name TEXT NOT NULL,
    gender TEXT NOT NULL DEFAULT '',
    age INTEGER,
    appearance TEXT NOT NULL DEFAULT '',
    personality TEXT NOT NULL DEFAULT '',
    about TEXT NOT NULL DEFAULT '',
    active INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_personas_user ON personas(user_id)`,
  `CREATE TABLE IF NOT EXISTS announcements (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    style TEXT NOT NULL,
    mode TEXT NOT NULL,
    link_url TEXT NOT NULL DEFAULT '',
    link_label TEXT NOT NULL DEFAULT '',
    active INTEGER NOT NULL DEFAULT 1,
    created_at INTEGER NOT NULL,
    expires_at INTEGER,
    author TEXT NOT NULL
  )`,
  // ประวัติเหรียญ: ทุกครั้งที่ได้หรือใช้เหรียญ (amount บวก = ได้รับ, ลบ = ใช้)
  `CREATE TABLE IF NOT EXISTS coin_ledger (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL,
    amount INTEGER NOT NULL,
    reason TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_coin_ledger ON coin_ledger(user_id, id DESC)`,
  // ระดับการคุยแยกตามบัดดี้ (ไม่มีแถว = ใช้ระดับหลักของบัญชี)
  `CREATE TABLE IF NOT EXISTS buddy_levels (
    user_id TEXT NOT NULL,
    buddy_id TEXT NOT NULL,
    level INTEGER NOT NULL,
    PRIMARY KEY (user_id, buddy_id)
  )`,
  // คำถามเกม "รู้จักบัดดี้แค่ไหน" ที่ AI สร้าง (เก็บไว้ตรวจคำตอบและกันคำถามซ้ำ)
  `CREATE TABLE IF NOT EXISTS quiz_rounds (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    buddy_id TEXT NOT NULL,
    question TEXT NOT NULL,
    choices TEXT NOT NULL,
    answer TEXT NOT NULL,
    answered INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_quiz_rounds ON quiz_rounds(user_id, buddy_id, created_at DESC)`,
  // เติมเหรียญผ่านพร้อมเพย์: 1 แถว = 1 รายการสั่งซื้อ (trans_ref = เลขอ้างอิงในสลิป ใช้ซ้ำไม่ได้)
  `CREATE TABLE IF NOT EXISTS topup_orders (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    pack TEXT NOT NULL,
    coins INTEGER NOT NULL,
    amount INTEGER NOT NULL,
    first_discount INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'pending',
    trans_ref TEXT UNIQUE,
    slip TEXT NOT NULL DEFAULT '',
    note TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL,
    paid_at INTEGER
  )`,
  `CREATE INDEX IF NOT EXISTS idx_topup_user ON topup_orders(user_id, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_topup_status ON topup_orders(status, created_at DESC)`,
  // สิทธิพิเศษจากแพ็กเติมเงิน (Amazing): ใช้ได้ถึงเวลา until
  `CREATE TABLE IF NOT EXISTS perks (
    user_id TEXT PRIMARY KEY,
    until INTEGER NOT NULL,
    theme TEXT NOT NULL DEFAULT ''
  )`,
  // ความจำต่อแชท: summary = เรื่องราวในแชทนี้, upto = id ข้อความล่าสุดที่จดแล้ว
  // state = JSON { facts, persona, snapshots } ใช้ย้อนความจำเมื่อผู้เล่นแก้หรือลบข้อความที่จดไปแล้ว
  `CREATE TABLE IF NOT EXISTS chat_memory (
    chat_id TEXT PRIMARY KEY,
    summary TEXT NOT NULL,
    upto INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    state TEXT NOT NULL DEFAULT '{}'
  )`,
  // สิ่งที่บัดดี้รู้เกี่ยวกับผู้เล่น ใช้ร่วมกันทุกแชทกับบัดดี้ตัวนั้น แยกตามตัวตน (persona_id = '' ถ้าไม่ได้ใช้ตัวตน)
  `CREATE TABLE IF NOT EXISTS buddy_memory (
    user_id TEXT NOT NULL,
    buddy_id TEXT NOT NULL,
    persona_id TEXT NOT NULL DEFAULT '',
    facts TEXT NOT NULL,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, buddy_id, persona_id)
  )`,
  // แก่นนิสัยของบัดดี้ที่ AI ย่อไว้ ใส่ทุกข้อความแชท (src = hash ของข้อมูลตั้งต้น ผู้สร้างแก้แล้วย่อใหม่)
  `CREATE TABLE IF NOT EXISTS buddy_core (
    buddy_id TEXT PRIMARY KEY,
    src TEXT NOT NULL,
    core TEXT NOT NULL,
    updated_at INTEGER NOT NULL
  )`,
  // ค่าที่แอดมินตั้งจากหน้าเว็บ (รางวัลครีเอเตอร์ เชิญเพื่อน โมเดลพิเศษ)
  `CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  )`,
  // คนที่เคยเริ่มคุยกับบัดดี้ (นับคนไม่ซ้ำ ไม่รวมผู้ปั้น) ใช้ให้รางวัลครีเอเตอร์ ลบแชทแล้วก็ยังนับ
  `CREATE TABLE IF NOT EXISTS buddy_chatters (
    buddy_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (buddy_id, user_id)
  )`,
  // รางวัลครีเอเตอร์ที่จ่ายไปแล้ว (1 ขั้นต่อบัดดี้จ่ายครั้งเดียว)
  `CREATE TABLE IF NOT EXISTS creator_rewards (
    buddy_id TEXT NOT NULL,
    milestone INTEGER NOT NULL,
    creator_id TEXT NOT NULL,
    coins INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (buddy_id, milestone)
  )`,
  // รางวัลครีเอเตอร์แบบแคมเปญ: ตัวนับคนคุยต่อบัดดี้ (ไม่ต้องนับทั้งตารางทุกครั้ง) และเหรียญที่จ่ายไปแล้ว
  // paid_coins รวมรางวัลขั้นแบบเดิมที่เคยจ่ายแล้วด้วย จะได้ไม่จ่ายซ้ำ
  `CREATE TABLE IF NOT EXISTS creator_earnings (
    buddy_id TEXT PRIMARY KEY,
    creator_id TEXT NOT NULL,
    people INTEGER NOT NULL DEFAULT 0,
    promo_people INTEGER NOT NULL DEFAULT 0,
    paid_coins INTEGER NOT NULL DEFAULT 0,
    bonus_level INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL
  )`,
  // รหัสเชิญของแต่ละคน และการใช้รหัส (คนถูกเชิญใช้ได้ครั้งเดียวต่อบัญชี)
  `CREATE TABLE IF NOT EXISTS invite_codes (
    user_id TEXT PRIMARY KEY,
    code TEXT NOT NULL UNIQUE
  )`,
  `CREATE TABLE IF NOT EXISTS invite_uses (
    invitee_id TEXT PRIMARY KEY,
    inviter_id TEXT NOT NULL,
    reward INTEGER NOT NULL,
    inviter_paid INTEGER NOT NULL DEFAULT 0,
    day TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    paid_at INTEGER
  )`,
  `CREATE INDEX IF NOT EXISTS idx_invite_inviter ON invite_uses(inviter_id, created_at DESC)`,
  // บัตรของขวัญ: แอดมินตั้งโค้ดและจำนวนเหรียญเอง
  `CREATE TABLE IF NOT EXISTS gift_codes (
    code TEXT PRIMARY KEY,
    coins INTEGER NOT NULL,
    max_uses INTEGER NOT NULL DEFAULT 0,
    used INTEGER NOT NULL DEFAULT 0,
    expires_at INTEGER,
    active INTEGER NOT NULL DEFAULT 1,
    note TEXT NOT NULL DEFAULT '',
    created_by TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS gift_code_uses (
    code TEXT NOT NULL,
    user_id TEXT NOT NULL,
    coins INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (code, user_id)
  )`,
  // ใส่โค้ดผิด (กันเดาโค้ดรัวๆ)
  `CREATE TABLE IF NOT EXISTS redeem_fails (
    user_id TEXT NOT NULL,
    day TEXT NOT NULL,
    n INTEGER NOT NULL,
    PRIMARY KEY (user_id, day)
  )`,
  // โหมดเหมือนฝัน: คำขอของเจ้าของบัดดี้ (รูปตัวละครที่ส่งให้แอดมินทำตัว 3D) และตัว 3D (VRM) ที่แอดมินอัปโหลด
  `CREATE TABLE IF NOT EXISTS buddy_stage (
    buddy_id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL,
    model_id TEXT,
    model_status TEXT NOT NULL DEFAULT '',
    model_note TEXT NOT NULL DEFAULT '',
    model_size INTEGER NOT NULL DEFAULT 0,
    model_name TEXT NOT NULL DEFAULT '',
    model_meta TEXT NOT NULL DEFAULT '{}',
    request_images TEXT NOT NULL DEFAULT '[]',
    request_note TEXT NOT NULL DEFAULT '',
    request_status TEXT NOT NULL DEFAULT '',
    request_reply TEXT NOT NULL DEFAULT '',
    requested_at INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL
  )`,
  // ไฟล์ VRM แบ่งเป็นท่อนละไม่เกิน ~1.9 MB (ready = 0 คืออัปโหลดยังไม่ครบ) · ถ้าผูก R2 ชื่อ MODELS ไว้ ตัวไฟล์อยู่ใน R2
  `CREATE TABLE IF NOT EXISTS stage_models (
    id TEXT PRIMARY KEY,
    buddy_id TEXT NOT NULL,
    owner_id TEXT NOT NULL,
    size INTEGER NOT NULL,
    parts INTEGER NOT NULL DEFAULT 0,
    storage TEXT NOT NULL DEFAULT 'd1',
    name TEXT NOT NULL DEFAULT '',
    meta TEXT NOT NULL DEFAULT '',
    ready INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_stage_models_buddy ON stage_models(buddy_id)`,
  `CREATE TABLE IF NOT EXISTS stage_model_parts (
    model_id TEXT NOT NULL,
    idx INTEGER NOT NULL,
    data BLOB NOT NULL,
    size INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (model_id, idx)
  )`,
];

// คอลัมน์ที่เพิ่มให้ฐานข้อมูลเก่า
const COLUMNS = [
  'ALTER TABLE users ADD COLUMN google_sub TEXT',
  "ALTER TABLE profiles ADD COLUMN public_name TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE buddies ADD COLUMN review_note TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE profiles ADD COLUMN avatar_id TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE profiles ADD COLUMN extra TEXT NOT NULL DEFAULT '{}'",
  'ALTER TABLE perks ADD COLUMN model_until INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE wallet_peeks ADD COLUMN free INTEGER NOT NULL DEFAULT 0',
  // แบบร่างการแก้ไขของบัดดี้ที่เผยแพร่แล้ว (ตัวจริงยังเหมือนเดิมจนกว่าจะกดเผยแพร่)
  "ALTER TABLE buddies ADD COLUMN draft TEXT NOT NULL DEFAULT ''",
  // เวลาที่แอดมินตรวจผ่าน (0 = ยังไม่ผ่านการตรวจ ยังไม่ได้รางวัลครีเอเตอร์)
  'ALTER TABLE buddies ADD COLUMN reviewed_at INTEGER NOT NULL DEFAULT 0',
  // ความจำแบบใหม่: เก็บสำเนาไว้ย้อนกลับ
  "ALTER TABLE chat_memory ADD COLUMN state TEXT NOT NULL DEFAULT '{}'",
  // โฆษณาจากแอปมือถือ ('admob') ต้องรอ Google ยืนยันก่อนให้เหรียญ
  "ALTER TABLE ad_rewards ADD COLUMN via TEXT NOT NULL DEFAULT ''",
];

// รุ่นของฐานข้อมูล คำนวณจากคำสั่งด้านบนเอง: แก้หรือเพิ่มตาราง/คอลัมน์เมื่อไร รุ่นเปลี่ยนเอง แล้วระบบสร้างให้ใหม่หลัง deploy
function schemaVersion() {
  const text = [...SCHEMA, ...COLUMNS].join('\n');
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return `${(h >>> 0).toString(16)}-${text.length}`;
}

// ทุกตารางที่มีคอลัมน์ user_id (อ่านจากโครงด้านบน ตารางที่เพิ่มทีหลังจึงถูกลบตามบัญชีด้วยเสมอ)
export const USER_TABLES = SCHEMA.filter((s) => /\n\s+user_id TEXT/.test(s)).map((s) => s.match(/TABLE IF NOT EXISTS (\w+)/)[1]);

let ready = null;

// ลบบัดดี้เดโมเดิม 6 ตัวและข้อมูลทั้งหมดที่ผูกกับตัวเหล่านั้น (ทำซ้ำได้ ไม่มีผลถ้าลบไปแล้ว)
const DEMO_IDS = ['tham', 'ploysai', 'ken', 'lalin', 'akin', 'phop'];
const DEMO_TABLES = ['reports', 'buddy_stats', 'chat_quota', 'bonds', 'wallet_peeks', 'gift_log', 'arcade_sessions',
  'buddy_likes', 'buddy_reviews', 'buddy_weekly', 'buddy_levels', 'quiz_rounds'];

async function removeDemoBuddies(db) {
  const marks = DEMO_IDS.map(() => '?').join(', ');
  const has = await db.prepare(`SELECT 1 FROM chats WHERE buddy_id IN (${marks}) LIMIT 1`).bind(...DEMO_IDS).first();
  const hasBond = await db.prepare(`SELECT 1 FROM bonds WHERE buddy_id IN (${marks}) LIMIT 1`).bind(...DEMO_IDS).first();
  if (!has && !hasBond) return;
  const chatSel = `SELECT id FROM chats WHERE buddy_id IN (${marks})`;
  const stmts = [
    db.prepare(`DELETE FROM messages WHERE chat_id IN (${chatSel})`).bind(...DEMO_IDS),
    db.prepare(`DELETE FROM chat_memory WHERE chat_id IN (${chatSel})`).bind(...DEMO_IDS),
    db.prepare(`DELETE FROM chats WHERE buddy_id IN (${marks})`).bind(...DEMO_IDS),
    db.prepare(`DELETE FROM prompts WHERE scope IN (${marks})`).bind(...DEMO_IDS.map((id) => `buddy:${id}`)),
  ];
  for (const t of DEMO_TABLES) {
    stmts.push(db.prepare(`DELETE FROM ${t} WHERE buddy_id IN (${marks})`).bind(...DEMO_IDS));
  }
  await db.batch(stmts);
}

// ครั้งแรกหลังอัปเดต: นับคนที่เคยคุยกับบัดดี้จากแชทที่มีอยู่แล้ว (ทำครั้งเดียว)
async function backfillChatters(db) {
  const done = await db.prepare("SELECT 1 FROM settings WHERE key = 'chatters_backfilled'").first();
  if (done) return;
  await db.batch([
    db.prepare(`INSERT OR IGNORE INTO buddy_chatters (buddy_id, user_id, created_at)
                SELECT c.buddy_id, c.user_id, MIN(c.created_at) FROM chats c JOIN buddies b ON b.id = c.buddy_id
                WHERE c.user_id != b.creator_id
                  AND EXISTS (SELECT 1 FROM messages m WHERE m.chat_id = c.id AND m.role = 'user')
                GROUP BY c.buddy_id, c.user_id`),
    db.prepare("INSERT OR IGNORE INTO settings (key, value) VALUES ('chatters_backfilled', '1')"),
  ]);
}

// ครั้งแรกหลังเปลี่ยนมาให้แอดมินตรวจ: บัดดี้ที่ขึ้นลานอยู่แล้ว (ผ่านการตรวจแบบเดิมมาแล้ว) ถือว่าผ่านการตรวจ
// ผู้ปั้นเดิมจะได้ไม่เสียรางวัลครีเอเตอร์ และคิวตรวจของแอดมินเริ่มจากบัดดี้ใหม่เท่านั้น (ทำครั้งเดียว)
async function backfillReviewed(db) {
  const done = await db.prepare("SELECT 1 FROM settings WHERE key = 'reviewed_backfilled'").first();
  if (done) return;
  await db.batch([
    db.prepare("UPDATE buddies SET reviewed_at = updated_at WHERE reviewed_at = 0 AND visibility = 'public' AND status = 'active'"),
    db.prepare("INSERT OR IGNORE INTO settings (key, value) VALUES ('reviewed_backfilled', '1')"),
  ]);
}

// D1 สะดุดชั่วคราว (ฐานข้อมูลย้ายเครื่อง รีเซ็ต หรือคิวแน่น): ลองใหม่แล้วมักผ่าน ไม่ใช่คำสั่งผิด
// ข้อความตามรายการใน https://developers.cloudflare.com/d1/observability/debug-d1
export function isTransientDb(e) {
  const m = `${e?.message || ''} ${e?.cause?.message || ''}`;
  return /DB is overloaded|object to be reset|DB reset because|Network connection lost|Replica disconnected|Cannot resolve D1 DB|D1_ERROR: internal error|database is locked/i.test(m);
}
// ใช้กับงานที่ทำซ้ำได้โดยไม่เกิดผลซ้อนเท่านั้น
async function retryDb(run, waits = [200, 700]) {
  for (let i = 0; ; i++) {
    try { return await run(); } catch (e) {
      if (i >= waits.length || !isTransientDb(e)) throw e;
      await new Promise((r) => setTimeout(r, waits[i] * (0.75 + Math.random() / 2)));
    }
  }
}

export function ensureSchema(db) {
  if (!db) {
    const e = new Error('ยังไม่ได้เชื่อมฐานข้อมูล (D1 binding "DB")');
    e.status = 503;
    e.code = 'no_db';
    throw e;
  }
  if (!ready) {
    let updating = false;
    ready = (async () => {
      // ฐานข้อมูลเป็นรุ่นล่าสุดอยู่แล้ว: เช็กรอบเดียวแล้วใช้งานได้เลย (เดิม Worker ที่เพิ่งตื่นต้องสร้างตารางซ้ำทุกครั้ง 7 รอบ)
      const version = schemaVersion();
      const cur = await retryDb(() => db.prepare("SELECT value FROM settings WHERE key = 'schema_version'").first())
        .catch((e) => { if (isTransientDb(e)) throw e; return null; }); // ยังไม่มีตาราง = ฐานข้อมูลใหม่
      if (cur?.value === version) return;
      updating = true;
      await retryDb(() => upgrade(db, version));
    })().catch((err) => {
      ready = null;
      if (!updating || !isTransientDb(err)) throw err;
      // เพิ่ง deploy รุ่นที่แก้ตาราง แล้วปรับฐานข้อมูลยังไม่เสร็จ: บอกหน้าเว็บตรงๆ ว่ากำลังอัปเดต
      // เช็กก่อนทำคำขอใดๆ หน้าเว็บจึงส่งคำขอเดิมซ้ำได้โดยไม่มีอะไรซ้อน
      console.error('schema upgrade', err);
      throw Object.assign(new Error('กำลังอัปเดตเซิร์ฟเวอร์ รอสักครู่นะ'), { status: 503, code: 'updating', retryAfter: 2, cause: err });
    });
  }
  return ready;
}

// ปรับฐานข้อมูลให้เป็นรุ่นล่าสุด (ทำซ้ำได้ทุกขั้น)
async function upgrade(db, version) {
  await db.batch(SCHEMA.map((sql) => db.prepare(sql)));
  // เพิ่มคอลัมน์ให้ฐานข้อมูลเก่า (มีอยู่แล้วจะ error ซึ่งไม่เป็นไร) ยิงพร้อมกันเพื่อให้เปิดเว็บครั้งแรกเร็วขึ้น
  let complete = true;
  await Promise.all(COLUMNS.map((sql) => db.prepare(sql).run().catch((e) => { if (!/duplicate column/i.test(String(e?.message))) complete = false; })));
  await db.prepare('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_google ON users(google_sub)').run();
  await removeDemoBuddies(db);
  await backfillChatters(db);
  await backfillReviewed(db);
  // เพิ่มคอลัมน์ไม่สำเร็จเพราะฐานข้อมูลสะดุด: ยังไม่จดรุ่น รอบหน้าจะลองใหม่เอง
  if (complete) await db.prepare("INSERT INTO settings (key, value) VALUES ('schema_version', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(version).run();
}

// รวมคำสั่งอ่านที่เรียกพร้อมกัน (ใน Promise.all เดียวกัน) ให้วิ่งไปฐานข้อมูลรอบเดียวด้วย batch
// ใช้ฟังก์ชันเดิมได้เลย แค่ส่ง batchReads(db) แทน db · ใช้กับคำสั่งอ่านเท่านั้น
export function batchReads(db) {
  let queue = [];
  const flush = async () => {
    const q = queue;
    queue = [];
    if (q.length === 1) { q[0].stmt.all().then(q[0].ok, q[0].fail); return; }
    try {
      const out = await db.batch(q.map((x) => x.stmt));
      q.forEach((x, i) => x.ok(out[i]));
    } catch {
      // มีคำสั่งหนึ่งพลาด ทั้งชุดจะพลาดหมด: แยกยิงทีละคำสั่ง ตัวที่ปกติจะได้ไม่พลาดตาม
      for (const x of q) x.stmt.all().then(x.ok, x.fail);
    }
  };
  const run = (stmt) => new Promise((ok, fail) => {
    queue.push({ stmt, ok, fail });
    if (queue.length === 1) Promise.resolve().then(flush);
  });
  const wrap = (stmt) => ({
    bind: (...args) => wrap(stmt.bind(...args)),
    all: () => run(stmt),
    first: async () => (await run(stmt)).results[0] ?? null,
  });
  return { prepare: (sql) => wrap(db.prepare(sql)) };
}

export const now = () => Date.now();

export function newId() {
  const b = crypto.getRandomValues(new Uint8Array(12));
  return [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
}
