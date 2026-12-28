# แอป Buddy Chat AI (Android และเตรียมไว้สำหรับ iOS)

แอปเนทีฟเขียนด้วย Kotlin และ Compose Multiplatform ทุกหน้าจอวาดในเครื่อง ไม่ได้เปิดเว็บ
บัญชี แชท เหรียญ และ AI ใช้เซิร์ฟเวอร์เดียวกับเว็บ (`src/`) แชทที่เคยเปิดมีสำเนาในเครื่อง อ่านได้ตอนไม่มีเน็ต

| โฟลเดอร์ | มีอะไร |
| --- | --- |
| `shared/src/commonMain` | หน้าจอและตรรกะทั้งหมด ใช้ร่วมกันทั้ง Android และ iOS |
| `androidApp` | ส่วนของ Android: เลือกรูป เบราว์เซอร์ โฆษณา AdMob ที่เก็บไฟล์ |
| `shared/src/iosMain` | ส่วนของ iOS |
| `shared/src/desktopTest` | ทดสอบทั้งแอปกับเซิร์ฟเวอร์ในเครื่อง |

## ขนาดจอ

ดูจากขนาดหน้าต่างของแอป จึงใช้ได้กับการหมุนจอ แบ่งจอ และจอพับ (`Size` ใน `ui/Theme.kt`)

- กว้างไม่ถึง 600dp: แถบเมนูอยู่ล่าง
- 600dp ขึ้นไป: แถบเมนูอยู่ซ้าย
- 840dp ขึ้นไป: รายการแชทอยู่ข้างห้องแชท
- กว้างไม่ถึง 360dp หรือเตี้ยกว่า 480dp: ลดระยะและย้ายปุ่มเหนือช่องพิมพ์ไปไว้ในถาดเครื่องมือ

## การปัด (เฉพาะมือถือแนวตั้ง ยกเว้นการสลับเมนู)

- ปัดซ้ายขวาที่เมนูหลัก: `Tabs` ใน `ui/App.kt` ใช้ `HorizontalPager` ปิดบนจอที่เห็นรายการกับห้องแชทพร้อมกัน
- ปัดขวาเพื่อกลับ: `PullBack` ใน `ui/App.kt` นิ้วกรอภาพเคลื่อนไหวระหว่างสองหน้า หน้าสร้างบัดดี้ปัดกลับไม่ได้ กันของที่กรอกค้างหาย
- ดึงลงเพื่อปิดแผ่นเมนู: `SheetHost` ใน `ui/Motion.kt`

## สร้างและทดสอบ

ต้องมี JDK 21 และ Android SDK (ตั้ง `ANDROID_HOME`) ส่วนการทดสอบต้องมี Node 22 ขึ้นไป

```bash
cd mobile
./gradlew :androidApp:assembleRelease      # androidApp/build/outputs/apk/release/androidApp-release.apk
./gradlew :shared:desktopTest              # ทดสอบทั้งแอป ภาพทุกขนาดจออยู่ที่ shared/build/screens
```

ถ้าไม่ตั้งกุญแจ APK จะเซ็นด้วยกุญแจทดสอบ ลงเครื่องลองได้แต่ขึ้น Play Store ไม่ได้
กุญแจจริงส่งทาง `BUDDY_KEYSTORE`, `BUDDY_KEYSTORE_PASSWORD`, `BUDDY_KEY_ALIAS`, `BUDDY_KEY_PASSWORD` ห้ามใส่ใน git และต้องเก็บสำรองไว้

### ให้ GitHub สร้าง APK

แท็บ Actions > สร้างแอป Android > Run workflow แล้วโหลดไฟล์จากหัวข้อ Artifacts ท้ายหน้าการรัน (ต้องล็อกอิน GitHub)

ชื่อ `test-key` คือเซ็นด้วยกุญแจทดสอบ ซึ่งเปลี่ยนทุกครั้งที่สร้าง จึงติดตั้งทับแอปเดิมไม่ได้ ต้องลบแอปเก่าก่อน
ถ้าจะใช้กุญแจจริง ให้ใส่ Secret 4 ตัวใน Settings > Secrets and variables > Actions: `BUDDY_KEYSTORE_BASE64` (ไฟล์กุญแจที่แปลงด้วย `base64 -w0`), `BUDDY_KEYSTORE_PASSWORD`, `BUDDY_KEY_ALIAS`, `BUDDY_KEY_PASSWORD`

## เปลี่ยนจากโฆษณาทดสอบเป็นโฆษณาจริง

ระหว่างทดสอบให้ใช้โฆษณาทดสอบเสมอ การกดดูโฆษณาจริงของตัวเองอาจทำให้บัญชี AdMob ถูกระงับ

1. สมัคร [AdMob](https://admob.google.com) ด้วยบัญชี Google เดียวกับ AdSense แล้วกรอกข้อมูลการชำระเงิน (ถ้ายังไม่กรอก โฆษณาจะไม่แสดง)
2. แอป > เพิ่มแอป > Android ถ้ายังไม่ขึ้นร้านให้เลือกว่ายังไม่ได้เผยแพร่ แล้วค่อยลิงก์กับหน้าร้านทีหลัง
3. หน่วยโฆษณา > Rewarded ตั้งรางวัลเป็น 5 (จำนวนเหรียญจริงเซิร์ฟเวอร์กำหนดเองที่ `AD_REWARD`)
4. ในการตั้งค่าขั้นสูงของหน่วยนั้น เปิด Server-side verification ใส่ `https://buddyai-chat.namo2024mntik.workers.dev/api/ads/ssv` กด Verify URL ให้ผ่าน แล้วบันทึก (ทำได้ก่อนใส่รหัสในข้อ 7)
5. การตั้งค่า > Test devices เพิ่มมือถือของตัวเองก่อนลงแอปรุ่นที่ใช้รหัสจริง
6. ใส่ App ID (มีเครื่องหมาย `~`) ที่ `admob_app_id` ใน `androidApp/src/main/res/values/values.xml` เพิ่ม `versionCode` แล้วสร้างแอปใหม่
7. ใส่รหัสหน่วยโฆษณา (มีเครื่องหมาย `/`) ที่ `ADMOB_REWARDED_UNIT` ใน `wrangler.toml` แล้ว deploy

เมื่อใช้หน่วยจริง เหรียญจะเข้าต่อเมื่อ Google เรียก URL ในข้อ 4 เท่านั้น ถ้าลืมตั้ง ผู้เล่นจะไม่ได้เหรียญ
เซิร์ฟเวอร์ให้หน่วยจริงเฉพาะแอปที่ฝัง App ID ของบัญชีเดียวกัน แอปรุ่น 2.3 ลงไปจึงได้โฆษณาทดสอบและได้เหรียญเหมือนเดิมจนกว่าจะอัปเดต
ปิดโฆษณาในแอปชั่วคราวได้ด้วย `ADMOB_REWARDED_UNIT = "off"`

## ก่อนขึ้น Play Store

- `applicationId` (`app.buddyai.chat`) เปลี่ยนไม่ได้หลังขึ้นร้านแล้ว ถ้าจะเปลี่ยน ให้เปลี่ยน `android:scheme` ใน `AndroidManifest.xml`, `APP_LINK` ใน `src/google.js` และ `onLink` ใน `AppState.kt` ด้วย
- ลิงก์ลบบัญชีที่ Play Console ถาม: `https://buddyai-chat.namo2024mntik.workers.dev/delete-account` (ในแอปอยู่ที่ การตั้งค่า > ลบบัญชีถาวร)
- รายงานข้อความ AI ในแอป: กดค้างที่ข้อความแล้วแตะรูปธง ผู้พัฒนาเห็นในแผงแอดมินบนเว็บ
- `/app-ads.txt` ใช้ `ADS_PUBLISHER_ID` ตัวเดียวกับ AdSense ถ้า AdMob อยู่คนละบัญชีต้องแก้ และเว็บไซต์ผู้พัฒนาในร้านต้องเป็นโดเมนเดียวกับไฟล์นี้
- แอปไม่แสดงการเติมเหรียญและสนับสนุนผ่านพร้อมเพย์ เพราะร้านให้ขายของดิจิทัลผ่านระบบของ Google เท่านั้น

## iOS

โค้ดใน `commonMain` และ `iosMain` คอมไพล์สำหรับ iOS ได้แล้ว แต่ยังไม่เคยรันบนเครื่องจริง ที่ต้องทำต่อ

1. ใช้เครื่อง Mac ที่มี Xcode สร้างโปรเจกต์แอป แล้วต่อเฟรมเวิร์ก `Shared` (`./gradlew :shared:linkReleaseFrameworkIosArm64`)
2. หน้าแรกเรียก `IosPlatform().viewController()` และส่งลิงก์จาก `onOpenURL` เข้า `onLink`
3. เพิ่ม URL scheme `app.buddyai.chat` ใน Info.plist
4. ต่อการเลือกรูป (PHPicker) และโฆษณา AdMob ของ iOS ใน `IosPlatform.kt`

## ยังไม่มีในแอป

ลานเกม ห้องความฝัน 3D กระดานอันดับ และแผงแอดมิน ยังใช้ได้บนเว็บ
