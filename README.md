# 🤝 Buddy AI — เพื่อนคู่หูคู่ใจทุกเวลา

แชทบอทบัดดี้ AI ที่ตอบเป็น *การกระทำ* + "คำพูด" รองรับ AI หลายเจ้า และสลับเจ้าอัตโนมัติเมื่อเจ้าหนึ่งล่ม

## ✅ เฟส 2 (เวอร์ชันนี้)
- สมัครสมาชิก / เข้าสู่ระบบ / ออกจากระบบ / เปลี่ยนรหัสผ่าน
- เข้าสู่ระบบด้วย Google (ปุ่มขึ้นเมื่อตั้งค่า Google แล้ว ดูหัวข้อด้านล่าง)
  (รหัสผ่านเข้ารหัสด้วย PBKDF2, ใส่รหัสผิด 5 ครั้งล็อก 15 นาที)
- แชทเก็บในฐานข้อมูล D1 เปิดเครื่องไหนก็เห็นแชทเดิม
- ชื่อในเรื่อง (`{{user}}`) และระดับการคุยเก็บในบัญชี
- จำกัดข้อความต่อผู้ใช้ 300 ข้อความ / 24 ชม. (เปลี่ยนได้ด้วยตัวแปร `DAILY_MESSAGE_LIMIT`)
- บัดดี้ตอบตามรูปแบบ *การกระทำ* + "คำพูด" เสมอ: ถ้าหลุดรูปแบบ ระบบให้ AI จัดใหม่ 1 ครั้ง แล้วซ่อมเองถ้ายังไม่ผ่าน
- บัดดี้แต่ละตัวมีสรรพนามตายตัว (เช่น ธาม = ผม/คุณ, ภพ = ข้า/เจ้า) ไม่สลับไปมา
- หาโมเดลใหม่อัตโนมัติเมื่อโมเดลเดิมถูกยกเลิก

## ✅ เฟส 1
- ลานบัดดี้ + หน้าต่างแนะนำบัดดี้ (รูป, รูปประกอบ, เรื่องราว, โน้ตจากผู้ปั้น)
- ทักบัดดี้ → ฉากเปิด → คำทักแรก → คุยต่อได้
- ผู้เล่นพิมพ์ `*การกระทำ*` และพิมพ์คำพูดเฉยๆ ได้ (มีปุ่ม ✱ ช่วยแทรก)
- `{{user}}` / `{{char}}` / `{{buddy}}` แทนชื่อให้อัตโนมัติ
- ระดับการคุย 4 ระดับ ผู้ใช้ตั้งเองในหน้าการตั้งค่า (ธีมเปลี่ยนตามระดับ)
- AI หลายเจ้า: Gemini, Groq, OpenRouter, Cerebras, Mistral, OpenAI, DeepSeek, Custom
- API key อยู่ฝั่งเซิร์ฟเวอร์เท่านั้น ผู้ใช้มองไม่เห็น
- ปุ่ม ↻ ตอบใหม่ และ ลองอีกครั้ง เมื่อส่งไม่สำเร็จ
- หน้าแจ้งเตือน 13+ ก่อนเข้าแอป
- ยังไม่มี API key ก็เปิดดูได้ (โหมดเดโม)


## 🔐 เปิดการเข้าสู่ระบบด้วย Google
1. ไปที่ console.cloud.google.com → สร้างโปรเจกต์ (ชื่ออะไรก็ได้)
2. **APIs & Services → OAuth consent screen**: เลือก External, ใส่ชื่อแอป Buddy AI และอีเมลติดต่อ แล้วกด **Publish app**
3. **APIs & Services → Credentials → Create Credentials → OAuth client ID**
   - Application type: **Web application**
   - Authorized redirect URIs: `https://<ชื่อ worker>.<ชื่อบัญชี>.workers.dev/api/auth/google/callback`
4. Client ID ใส่ไว้ใน `wrangler.toml` แล้ว (ไม่ใช่ความลับ)
5. Client secret ใส่ใน Cloudflare (Settings → Variables and Secrets) แบบ **Secret** ชื่อ `GOOGLE_CLIENT_SECRET` ห้ามใส่ในโค้ดหรือส่งในแชท

แอปขอข้อมูลจาก Google แค่ชื่อและรหัสบัญชี (ไม่เก็บอีเมล)

## 🛠️ แก้ System Prompt จากหน้าเว็บ
- System Prompt ทั้งหมดสร้างที่ `src/prompt.js` (ฟังก์ชัน `buildSystemPrompt`) จากข้อมูลบัดดี้ใน `src/buddies.js`
- เพิ่มคำสั่งเองได้จากหน้า **ตั้งค่า → 🛠️ System Prompt** (เก็บในตาราง `prompts` ของ D1)
  - **Prompt หลัก** ใช้กับบัดดี้ทุกตัว — แก้ได้เฉพาะผู้พัฒนา
  - **Prompt ของบัดดี้** — ผู้พัฒนาแก้ได้ทุกตัว ผู้สร้างบัดดี้แก้ได้เฉพาะตัวของตัวเอง (เมื่อมี Buddy Lab)
  - กด "ดู System Prompt ฉบับเต็ม" เพื่อดูสิ่งที่ส่งให้ AI จริง
- กฎความปลอดภัยต่อท้ายเสมอ แก้จากหน้าเว็บไม่ได้ และสำคัญกว่าคำสั่งเพิ่มเติม
- ตั้งผู้พัฒนา: ใน Cloudflare เพิ่ม Variable `ADMIN_USERNAMES` = ชื่อผู้ใช้ของคุณ (หลายคนคั่นด้วย `,`)

## 🗄️ ฐานข้อมูล
ไม่ต้องสร้างเอง: ตอน deploy ครั้งแรก wrangler จะสร้าง D1 ชื่อ `buddyai-db` ให้อัตโนมัติ
และ Worker จะสร้างตารางเองตอนมีคนใช้งานครั้งแรก

## 🧪 ทดสอบในเครื่อง
ต้องมี Node.js 22.5 ขึ้นไป (ใช้ SQLite ของ Node แทน D1 เก็บที่ `.dev-data.sqlite`)

```bash
cp .dev.vars.example .dev.vars   # ใส่ key ของเจ้าที่มี อย่างน้อย 1 เจ้า
npm run dev                      # เปิด http://localhost:8787
```

## 🔑 หา API key ฟรี
| เจ้า | ที่สมัคร | ชื่อตัวแปร |
|---|---|---|
| Google Gemini | aistudio.google.com/apikey | `GEMINI_API_KEY` |
| Groq (เร็วมาก) | console.groq.com/keys | `GROQ_API_KEY` |
| Cerebras (เร็วมาก) | cloud.cerebras.ai | `CEREBRAS_API_KEY` |
| OpenRouter (โมเดล :free) | openrouter.ai/keys | `OPENROUTER_API_KEY` |
| Mistral | console.mistral.ai | `MISTRAL_API_KEY` |

ใส่หลายเจ้าได้ ระบบจะใช้ตามลำดับ `PROVIDER_ORDER` ใน `wrangler.toml` ถ้าเจ้าแรกเกินโควตาจะข้ามไปเจ้าถัดไปเอง
เปลี่ยนโมเดลได้ด้วยตัวแปร `<เจ้า>_MODEL` เช่น `GEMINI_MODEL=gemini-2.5-flash`

## 🚀 ขึ้นเว็บจริงบน Cloudflare (ฟรี)
1. สมัครบัญชีที่ dash.cloudflare.com
2. ติดตั้งและล็อกอิน
   ```bash
   npm install
   npx wrangler login
   ```
3. ใส่ key แบบลับ (ทำทีละเจ้าที่มี)
   ```bash
   npx wrangler secret put GROQ_API_KEY
   npx wrangler secret put GEMINI_API_KEY
   ```
4. อัปโหลดขึ้นเว็บ
   ```bash
   npm run deploy
   ```
   จะได้ลิงก์แบบ `https://buddyai-chat.<ชื่อบัญชี>.workers.dev`

## 📁 โครงสร้าง
```
src/index.js       เซิร์ฟเวอร์ (API: /api/auth/*, /api/me, /api/chats/*, /api/buddies, /api/status)
src/auth.js        สมัคร / ล็อกอิน / session
src/google.js      เข้าสู่ระบบด้วย Google
src/db.js          สร้างตารางในฐานข้อมูล D1
src/format.js      ตรวจและซ่อมรูปแบบ *การกระทำ* + "คำพูด"
src/providers.js   ต่อ AI หลายเจ้า + สลับเจ้าอัตโนมัติ
src/prompt.js      ระดับการคุย + คำสั่งให้ AI (กฎความปลอดภัยอยู่ที่นี่)
src/buddies.js     บัดดี้ตัวอย่าง 6 ตัว
public/            หน้าเว็บ (HTML / CSS / JS)
scripts/dev-server.mjs  เซิร์ฟเวอร์ทดสอบในเครื่อง
```

## 🗺️ เฟสถัดไป
- **เฟส 3** โรงปั้นบัดดี้: ทุกคนสร้างและลงบัดดี้ได้ อัปโหลดรูปไป R2 + ระบบตรวจก่อนลง + ปุ่มรายงาน
- **เฟส 4** นับยอดทัก (5 แชท / 24 ชม.) → 👑 100 แชท / ✅ 200 แชท + ระดับความสนิท
- **เฟส 5** เช็กอินรับเหรียญบัดดี้ + ลานเกม + เพลง + รูปจาก AI + ความจำระยะยาว + แผงแอดมิน
