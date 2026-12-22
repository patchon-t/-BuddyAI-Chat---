# ไลบรารีที่ใช้มีกฎของตัวเองมาในแพ็กเกจแล้ว ที่เหลือคือคลาสฝั่งเซิร์ฟเวอร์ที่ Ktor อ้างถึงแต่ Android ไม่มี
-dontwarn org.slf4j.**
-dontwarn java.lang.management.**

# ไลบรารีโฆษณาใช้ WorkManager รุ่นที่สร้างฐานข้อมูลด้วยชื่อคลาส ถ้าตัดตัวสร้างทิ้ง แอปจะปิดตัวตั้งแต่เปิด
-keep class * extends androidx.room.RoomDatabase { <init>(); }
