// บัดดี้ตัวอย่างของระบบ (เฟส 3 จะย้ายไปเก็บในฐานข้อมูลและให้ทุกคนปั้นเองได้)
// ใช้ {{user}} แทนผู้เล่น และ {{char}} แทนบัดดี้ ได้ทุกช่อง
// บัดดี้เดโมของระบบถูกลบออกแล้ว ทุกตัวมาจาก Buddy Lab (ตาราง buddies)
// id ของบัดดี้เดโมเดิม ใช้ล้างข้อมูลเก่าในฐานข้อมูล
export const REMOVED_DEMO_IDS = ['tham', 'ploysai', 'ken', 'lalin', 'akin', 'phop'];

export const BUDDIES = [];

export function findBuddy(id) {
  return BUDDIES.find((b) => b.id === id) || null;
}
