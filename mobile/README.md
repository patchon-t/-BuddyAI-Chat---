# แอป Buddy AI สำหรับ Android

แอปนี้เปิดเว็บจริง (`server.url` ใน `capacitor.config.json`) จึงใช้บัญชี แชท และเหรียญเดียวกับเว็บ
แก้หน้าเว็บแล้ว deploy แอปก็เปลี่ยนตามทันที ต้องสร้างแอปใหม่เฉพาะตอนแก้ไฟล์ในโฟลเดอร์นี้

สิ่งที่ต่างจากเว็บ
- โฆษณาแลกเหรียญใช้ Google AdMob แทน AdSense
- ไม่แสดงการเติมเหรียญและสนับสนุนผ่านพร้อมเพย์ เพราะ Play Store ให้ขายของดิจิทัลผ่านระบบของ Google เท่านั้น
- ล็อกอิน Google เปิดในเบราว์เซอร์ของเครื่อง แล้วกลับเข้าแอปเอง

## สร้าง APK

ต้องมี Node 24 ขึ้นไป, JDK 21 และ Android SDK (ตั้ง `ANDROID_HOME`)

```bash
cd mobile
npm ci
npm run sync
npm run apk     # ได้ไฟล์ที่ android/app/build/outputs/apk/debug/app-debug.apk
```

## เปลี่ยนจากโฆษณาทดสอบเป็นโฆษณาจริง

ระหว่างทดสอบให้ใช้โฆษณาทดสอบเสมอ การกดดูโฆษณาจริงของตัวเองอาจทำให้บัญชี AdMob ถูกระงับ

1. ใน [AdMob](https://admob.google.com) เพิ่มแอป Android แล้วสร้างหน่วยโฆษณาแบบ Rewarded
2. ในหน่วยโฆษณานั้น เปิด Server-side verification และใส่ URL `https://buddyai-chat.namo2024mntik.workers.dev/api/ads/ssv`
3. ใส่ App ID (มีเครื่องหมาย `~`) ที่ `admob_app_id` ใน `android/app/src/main/res/values/strings.xml` แล้วสร้างแอปใหม่
4. ใส่รหัสหน่วยโฆษณา (มีเครื่องหมาย `/`) ที่ `ADMOB_REWARDED_UNIT` ใน `wrangler.toml` แล้ว deploy

เมื่อใช้หน่วยจริง เหรียญจะเข้าต่อเมื่อ Google เรียก URL ในข้อ 2 เท่านั้น ถ้าลืมตั้ง ผู้เล่นจะไม่ได้เหรียญ
ปิดโฆษณาในแอปชั่วคราวได้ด้วย `ADMOB_REWARDED_UNIT = "off"`

## ก่อนขึ้น Play Store

- `applicationId` (`app.buddyai.chat`) เปลี่ยนไม่ได้หลังขึ้นร้านแล้ว ถ้าจะเปลี่ยนให้เปลี่ยนก่อน พร้อมกับ `custom_url_scheme` ใน `strings.xml`, `APP_LINK` ใน `src/google.js` และ `onAppLink` ใน `public/app.js`
- สร้างกุญแจเซ็นแอปของตัวเองและเก็บสำรองไว้ ห้ามใส่ใน git
- ต้องเพิ่มการลบบัญชีจากในแอป (ร้านบังคับ ตอนนี้ยังไม่มี)
