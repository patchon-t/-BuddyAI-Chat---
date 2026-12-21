// ฉาก 3D ของ "โหมดเหมือนฝัน" (โหลดเฉพาะตอนเปิดโหมดนี้ หน้าอื่นไม่ต้องโหลด three.js)
// - มีโมเดล VRM ที่แอดมินตรวจแล้ว: บัดดี้ยืนในฉาก หายใจ กะพริบตา มองผู้เล่น ขยับปากตอนพูด เปลี่ยนสีหน้าตามอารมณ์
// - ยังไม่มีโมเดล: ใช้รูปปกของบัดดี้ตั้งเป็นภาพในฉากแทน
// ทุกรอบ AI บอกว่าอยู่ฉากไหน เวลาไหน อากาศแบบไหน โทนแสงแบบไหน บัดดี้ยืนซ้าย/กลาง/ขวา ตัวเล็ก/กลาง/ใหญ่ (setLook)
// ย้ายฉาก: สร้างเฉพาะฉากใหม่ใน renderer เดิม ตัวละครไม่ต้องโหลดใหม่
// ฉากทำจากรูปทรงง่ายๆ ไม่มีเงา ไม่มีไฟจุดหลายดวง เพื่อให้มือถือรุ่นเก่ายังลื่น
// รายชื่อฉากต้องตรงกับ DREAM_SCENES ใน src/dream.js
import { THREE, GLTFLoader, VRMLoaderPlugin, VRMUtils } from './vendor/three-vrm.js';

/* ---------- ชุดเครื่องมือสร้างฉาก ---------- */
// วัสดุสีเดียวกันใช้ร่วมกัน (เก็บไว้ใช้ซ้ำตอนเปิดฉากครั้งถัดไป ไม่ต้องลบทิ้ง)
const matCache = new Map();
const sharedMats = new Set();
function mat(color, emissive = 0) {
  const key = `${color}|${emissive}`;
  if (!matCache.has(key)) {
    const m = new THREE.MeshLambertMaterial({ color, emissive: emissive ? color : 0x000000, emissiveIntensity: emissive });
    matCache.set(key, m);
    sharedMats.add(m);
  }
  return matCache.get(key);
}
function box(g, w, h, d, color, x, y, z, emissive = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color, emissive));
  m.position.set(x, y, z);
  g.add(m);
  return m;
}
function cyl(g, rt, rb, h, color, x, y, z, seg = 10, emissive = 0) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat(color, emissive));
  m.position.set(x, y, z);
  g.add(m);
  return m;
}
function ball(g, r, color, x, y, z, emissive = 0) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 8), mat(color, emissive));
  m.position.set(x, y, z);
  g.add(m);
  return m;
}
function cone(g, r, h, color, x, y, z, seg = 7, emissive = 0) {
  const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, seg), mat(color, emissive));
  m.position.set(x, y, z);
  g.add(m);
  return m;
}
let glowTex = null;
function glowTexture() {
  if (!glowTex) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const x2 = c.getContext('2d');
    const gr = x2.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.35, 'rgba(255,255,255,.45)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    x2.fillStyle = gr;
    x2.fillRect(0, 0, 64, 64);
    glowTex = new THREE.CanvasTexture(c);
  }
  return glowTex;
}
function glow(g, color, size, x, y, z, opacity = 0.8) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false }));
  s.scale.set(size, size, 1);
  s.position.set(x, y, z);
  g.add(s);
  return s;
}
function ground(g, color, size = 40) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), mat(color));
  m.rotation.x = -Math.PI / 2;
  g.add(m);
  return m;
}
function water(g, color, x, z, w, d, y = 0.02) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat(color, 0.15));
  m.rotation.x = -Math.PI / 2;
  m.position.set(x, y, z);
  g.add(m);
  return m;
}
function tree(g, x, z, s = 1, leaf = 0x24563d) {
  cyl(g, 0.08 * s, 0.12 * s, 1.2 * s, 0x4a3426, x, 0.6 * s, z, 6);
  cone(g, 0.7 * s, 1.8 * s, leaf, x, 1.9 * s, z);
}
function lamp(g, x, z, color = 0xffd27a) {
  cyl(g, 0.04, 0.05, 2.6, 0x2b2b33, x, 1.3, z, 6);
  ball(g, 0.14, color, x, 2.65, z, 1);
  glow(g, color, 1.6, x, 2.65, z, 0.7);
}
// กำแพงห้องด้านหลัง + พื้น สำหรับฉากในร่ม
function room(g, wall, floor, w = 9, d = 7) {
  ground(g, floor, Math.max(w, d) * 2);
  box(g, w, 3.4, 0.1, wall, 0, 1.7, -d / 2);
  box(g, 0.1, 3.4, d, wall, -w / 2, 1.7, 0);
  box(g, 0.1, 3.4, d, wall, w / 2, 1.7, 0);
}
function windowGlow(g, x, y, z, w, h, color) {
  box(g, w, h, 0.05, color, x, y, z, 0.9);
  box(g, w + 0.12, 0.06, 0.08, 0x3a2a20, x, y + h / 2, z + 0.02);
  box(g, w + 0.12, 0.06, 0.08, 0x3a2a20, x, y - h / 2, z + 0.02);
}
// สีหน้าต่างตามเวลา (ฉากในร่ม)
const WIN = { day: 0xcfe7ff, sunset: 0xf4b48a, night: 0x23395e };
const winColor = (look) => WIN[look.time] || WIN.day;
// ตึกไกลๆ มีหน้าต่างไฟเปิด
function buildings(g, list, color = 0x10162c, lit = 0xffd88a) {
  list.forEach(([x, z, w, h]) => {
    box(g, w, h, 2, color, x, h / 2 - 0.2, z);
    for (let i = 0; i < 4; i++) box(g, 0.2, 0.25, 0.02, lit, x - w / 3 + Math.random() * (w * 0.66), 0.6 + Math.random() * h * 0.7, z + 1.01, 0.9);
  });
}
// ดวงอาทิตย์ / พระจันทร์ บนท้องฟ้า (ฉากกลางแจ้ง)
function skyBody(g, look, x = 5, y = 6, z = -20) {
  if (look.weather !== 'clear') return;
  if (look.time === 'night') { ball(g, 0.6, 0xf4f1e0, x, y, z, 1); glow(g, 0xe9ecff, 5, x, y, z, 0.5); }
  else if (look.time === 'sunset') { ball(g, 1.1, 0xffb070, x, 1.2, z, 1); glow(g, 0xff9a5a, 9, x, 1.2, z, 0.6); }
  else glow(g, 0xfff6d8, 7, x, y + 3, z, 0.55);
}
const rand = (a, b) => a + Math.random() * (b - a);

/* ---------- เวลาและโทนแสง ---------- */
// ฉากกลางแจ้งใช้ท้องฟ้าและแสงตามเวลา ฉากในร่มใช้สีของห้องเอง (กลางคืนหรี่ลงเล็กน้อย)
const TIMES = {
  day: { sky: [0x5aa0e6, 0xd6ecfa], fog: 0xcfe0ee, amb: [0xffffff, 0x6a7a60, 1.35], sun: [0xfff4e0, 1.15, [-3, 6, 3]] },
  sunset: { sky: [0x2a2453, 0xf09a8a], fog: 0xc98a8f, amb: [0xffe0d0, 0x4a3a60, 1.15], sun: [0xffc9a0, 1.1, [-3, 4, 2]] },
  night: { sky: [0x050816, 0x1b2a58], fog: 0x0b1230, amb: [0xb8c8ff, 0x0b0f20, 0.95], sun: [0xc9d6ff, 0.6, [0, 5, 4]] },
};
const TONES = { warm: 0xffc890, cool: 0x9cc4ff, dreamy: 0xf2b8e8 };

/* ---------- ฉาก ---------- */
// outdoor: ใช้ท้องฟ้าตามเวลา · fog: [ใกล้, ไกล] · ฉากในร่มมี sky / fogColor / amb / sun ของตัวเอง
// fx(look): อนุภาคประจำฉาก · build(g, look): สร้างของในฉาก คืนฟังก์ชันขยับ (dt, t) ได้
const SCENES = {
  walk: {
    outdoor: true, time: 'sunset', fog: [6, 26], fx: (l) => (l.time === 'day' ? null : 'fireflies'),
    build(g) {
      ground(g, 0x4f7a4a);
      box(g, 1.6, 0.02, 30, 0xc9b39a, 0, 0.01, -8);
      [[-2.2, -2], [2.3, -3.5], [-2.4, -7], [2.5, -9]].forEach(([x, z]) => lamp(g, x, z));
      [[-4, -4, 1.2], [4.5, -6, 1.4], [-5, -10, 1.6], [5, -12, 1.3], [-3.6, 1, 1], [4, 0.5, 1.1]].forEach(([x, z, s]) => tree(g, x, z, s));
    },
  },
  eat: {
    time: 'night', sky: [0x3b2418, 0x6b3b22], fogColor: 0x4a2c1e, fog: [7, 18], amb: [0xffe2c0, 0x3a2418, 1.3], sun: [0xffcf99, 0.8, [1, 4, 3]], fx: () => 'dust',
    build(g, look) {
      room(g, 0x7a4b32, 0x3e2a20);
      box(g, 1.6, 0.06, 0.9, 0x5a3a28, 0, 0.75, 0.9);
      cyl(g, 0.05, 0.05, 0.75, 0x2c1e16, 0, 0.37, 0.9, 6);
      [-0.4, 0.4].forEach((x) => { cyl(g, 0.2, 0.2, 0.02, 0xf4efe6, x, 0.79, 0.9, 16); ball(g, 0.09, 0xd9822b, x, 0.83, 0.9); });
      [-1.6, 0, 1.6].forEach((x) => { cyl(g, 0.01, 0.01, 0.9, 0x1d1d1d, x, 2.9, -0.8, 4); ball(g, 0.16, 0xffc77a, x, 2.4, -0.8, 1); glow(g, 0xffb35c, 1.5, x, 2.4, -0.8, 0.6); });
      windowGlow(g, -2.5, 1.8, -3.4, 1.6, 1.1, winColor(look));
      windowGlow(g, 2.5, 1.8, -3.4, 1.6, 1.1, winColor(look));
    },
  },
  cafe: {
    time: 'day', sky: [0xf3e2cf, 0xd9b99b], fogColor: 0xe8d2bb, fog: [7, 20], amb: [0xfff6ea, 0x9a8070, 1.5], sun: [0xfff1d6, 1.0, [-2, 5, 4]], fx: () => 'dust',
    build(g, look) {
      room(g, 0xe8dccb, 0xa77c58);
      windowGlow(g, 0, 1.9, -3.44, 3.6, 1.6, winColor(look));
      box(g, 3.8, 0.08, 0.3, 0x8a6446, 0, 1.08, -3.3);
      cyl(g, 0.35, 0.35, 0.04, 0xffffff, 0.9, 0.74, 0.9, 18);
      cyl(g, 0.04, 0.05, 0.72, 0x333333, 0.9, 0.36, 0.9, 6);
      cyl(g, 0.05, 0.04, 0.1, 0xfafafa, 0.8, 0.81, 0.85, 10);
      cyl(g, 0.05, 0.04, 0.1, 0xfafafa, 1.0, 0.81, 0.95, 10);
      [[-3.6, -2.6], [3.6, -2.4]].forEach(([x, z]) => { cyl(g, 0.22, 0.18, 0.45, 0xb46b3f, x, 0.22, z, 10); ball(g, 0.45, 0x3f7a4a, x, 0.8, z); });
      [-1.5, 1.5].forEach((x) => { ball(g, 0.12, 0xfff0c8, x, 2.6, -1.5, 1); glow(g, 0xffe2a8, 1.2, x, 2.6, -1.5, 0.5); });
    },
  },
  cook: {
    time: 'day', sky: [0xf6efe6, 0xe5d6c4], fogColor: 0xeadccc, fog: [7, 18], amb: [0xffffff, 0x8f8070, 1.5], sun: [0xfff7e8, 1.0, [2, 5, 3]], fx: () => 'dust',
    build(g, look) {
      room(g, 0xf0ebe3, 0xbfa58a);
      box(g, 6, 0.9, 0.7, 0xd8d2c8, 0, 0.45, -3.0);
      box(g, 6, 0.05, 0.75, 0x6f6a64, 0, 0.92, -3.0);
      box(g, 6, 0.8, 0.4, 0xc7b39c, 0, 2.4, -3.25);
      cyl(g, 0.25, 0.22, 0.25, 0x9aa4ad, -0.8, 1.07, -2.9, 14);
      cyl(g, 0.3, 0.3, 0.03, 0x333333, 0.8, 0.96, -2.9, 14);
      ball(g, 0.1, 0xe24a3b, 1.8, 1.0, -2.9);
      ball(g, 0.1, 0x7cc04b, 2.05, 1.0, -2.85);
      windowGlow(g, -2.2, 1.9, -3.44, 1.2, 0.9, winColor(look));
    },
  },
  hug: {
    time: 'night', sky: [0x1d2340, 0x5a4a78], fogColor: 0x3d3557, fog: [6, 18], amb: [0xffe6d8, 0x2a2440, 1.1], sun: [0xffcfa8, 0.9, [-2, 3, 3]], fx: () => 'fireflies',
    build(g, look) {
      room(g, 0x4b4068, 0x5c4a45);
      box(g, 2.4, 0.45, 0.9, 0x8e6b8f, 0, 0.3, -1.6);
      box(g, 2.4, 0.7, 0.25, 0x8e6b8f, 0, 0.75, -2.0);
      box(g, 0.25, 0.6, 0.9, 0x8e6b8f, -1.2, 0.5, -1.6);
      box(g, 0.25, 0.6, 0.9, 0x8e6b8f, 1.2, 0.5, -1.6);
      ball(g, 0.18, 0xfff0d0, -2.6, 1.2, -2.6, 1);
      glow(g, 0xffcf8f, 2.0, -2.6, 1.2, -2.6, 0.6);
      windowGlow(g, 2.2, 1.9, -3.44, 1.4, 1.2, winColor(look));
    },
  },
  stars: {
    outdoor: true, time: 'night', fog: [10, 40], fx: () => null,
    build(g, look) {
      ground(g, 0x2a2f3d);
      box(g, 8, 0.9, 0.08, 0x5b6275, 0, 0.45, -2.6);
      for (let x = -4; x <= 4; x += 0.8) cyl(g, 0.02, 0.02, 0.9, 0x8a91a6, x, 0.45, -2.6, 4);
      box(g, 8, 0.05, 0.08, 0xa0a8bd, 0, 0.92, -2.6);
      skyBody(g, look, 5, 7, -18);
      buildings(g, [[-6, -10, 2, 4], [-3, -14, 2.5, 6], [3, -12, 3, 5], [7, -16, 2, 7]]);
    },
  },
  movie: {
    time: 'night', sky: [0x07070c, 0x141420], fogColor: 0x0a0a12, fog: [6, 20], amb: [0x9ab0ff, 0x05050a, 0.75], sun: [0xbfd0ff, 0.9, [0, 3, -4]], fx: () => 'dust',
    build(g) {
      room(g, 0x1a1626, 0x24141e, 12, 10);
      box(g, 7, 3.2, 0.05, 0xbcd2ff, 0, 2.3, -4.9, 1);
      glow(g, 0x9fb8ff, 9, 0, 2.3, -4.6, 0.25);
      for (let r = 0; r < 3; r++) {
        for (let x = -4; x <= 4; x += 0.9) {
          if (Math.abs(x) < 0.5 && r === 0) continue;
          box(g, 0.75, 0.5, 0.6, 0x7a1f2b, x, 0.25, -1.2 - r * 1.2);
          box(g, 0.75, 0.6, 0.12, 0x6a1a25, x, 0.75, -1.45 - r * 1.2);
        }
      }
    },
  },
  rain: {
    outdoor: true, time: 'night', weather: 'rain', fog: [4, 18], fx: () => null,
    build(g) {
      ground(g, 0x2b313c);
      box(g, 30, 0.02, 2.2, 0x3a414d, 0, 0.012, -2.5);
      [[-3, -4], [3, -6], [-3.5, -10]].forEach(([x, z]) => lamp(g, x, z, 0xffe2a0));
      buildings(g, [[-6, -9, 3, 5], [0, -13, 4, 7], [6, -10, 3, 6]], 0x222a38, 0xffc977);
    },
  },
  beach: {
    outdoor: true, time: 'sunset', fog: [10, 40], fx: (l) => (l.time === 'night' ? 'fireflies' : null),
    build(g, look) {
      ground(g, 0xe3cf9e, 60);
      const sea = water(g, look.time === 'night' ? 0x16294a : 0x2f78a8, 0, -14, 80, 22, 0.03);
      box(g, 80, 0.02, 0.6, 0xf4f1ea, 0, 0.035, -3.1, 0.3);
      skyBody(g, look, 3, 5, -26);
      [[-3.2, -1.5, 0.15], [3.6, -2.4, -0.2], [-4.8, -4, 0.1]].forEach(([x, z, tilt]) => {
        const trunk = cyl(g, 0.07, 0.11, 2.6, 0x7a5a3a, x, 1.3, z, 6);
        trunk.rotation.z = tilt;
        const topX = x - Math.sin(tilt) * 1.3;
        for (let i = 0; i < 5; i++) {
          const a = i * 1.26;
          const leaf = box(g, 1.3, 0.04, 0.32, 0x3f8a45, topX + Math.cos(a) * 0.55, 2.55, z - Math.sin(a) * 0.55);
          leaf.rotation.y = a;
          leaf.rotation.z = -0.35;
        }
      });
      let t = 0;
      return (dt) => { t += dt; sea.position.y = 0.03 + Math.sin(t * 0.8) * 0.015; };
    },
  },
  camp: {
    outdoor: true, time: 'night', fog: [5, 22], fx: (l) => (l.time === 'day' ? null : 'fireflies'),
    build(g) {
      ground(g, 0x2f3f2a);
      const tent = cone(g, 1.1, 1.3, 0xc9784a, -1.9, 0.65, -2.2, 4);
      tent.rotation.y = Math.PI / 4;
      box(g, 0.4, 0.7, 0.02, 0x3a2418, -1.9, 0.35, -1.42);
      [0, 1.05, 2.1].forEach((a) => { const l = cyl(g, 0.05, 0.05, 0.6, 0x5a3a22, 1.3, 0.06, -0.9, 6); l.rotation.z = Math.PI / 2; l.rotation.y = a; });
      const fire = ball(g, 0.16, 0xff8a2a, 1.3, 0.2, -0.9, 1);
      const fireGlow = glow(g, 0xff9a3a, 2.4, 1.3, 0.4, -0.9, 0.8);
      [[-4, -5, 1.4], [4.2, -6, 1.6], [-5.5, -10, 1.8], [5, -11, 1.5], [0, -13, 2], [-3, -14, 1.7], [3, -15, 1.9]].forEach(([x, z, s]) => tree(g, x, z, s, 0x1f4030));
      let t = 0;
      return (dt) => { t += dt; const k = 0.85 + Math.sin(t * 9) * 0.08 + Math.sin(t * 23) * 0.05; fire.scale.setScalar(k); fireGlow.material.opacity = 0.65 * k; };
    },
  },
  classroom: {
    time: 'day', sky: [0xf1ead8, 0xd9ccb0], fogColor: 0xe6dcc4, fog: [7, 20], amb: [0xffffff, 0x8f8670, 1.45], sun: [0xfff5e0, 1.0, [-3, 5, 3]], fx: () => 'dust',
    build(g, look) {
      room(g, 0xe9e2c9, 0x9c7b55);
      box(g, 3.2, 1.3, 0.05, 0x2e4a3a, 0, 1.75, -3.42);
      box(g, 3.3, 0.06, 0.12, 0x8a6a48, 0, 1.08, -3.38);
      for (let i = 0; i < 3; i++) box(g, 0.05, 1.2, 1.2, winColor(look), -4.44, 1.9, -2.4 + i * 1.6, 0.9);
      for (let r = 0; r < 2; r++) {
        for (const x of [-2.2, 2.2]) {
          box(g, 0.9, 0.05, 0.6, 0xc9a26e, x, 0.72, -1.2 - r * 1.3);
          box(g, 0.05, 0.7, 0.5, 0x6a6a6a, x - 0.4, 0.36, -1.2 - r * 1.3);
          box(g, 0.05, 0.7, 0.5, 0x6a6a6a, x + 0.4, 0.36, -1.2 - r * 1.3);
        }
      }
      ball(g, 0.2, 0xf4f4f4, 0, 3.05, -3.38);
    },
  },
  library: {
    time: 'day', sky: [0x4a3424, 0x2e1f15], fogColor: 0x3a2a1e, fog: [6, 18], amb: [0xffe6c8, 0x3a2a1e, 1.3], sun: [0xffe0b0, 0.8, [1, 5, 3]], fx: () => 'dust',
    build(g) {
      room(g, 0x6b4a33, 0x5a3e2b, 10, 8);
      const books = [0x8a2f2f, 0x2f5a8a, 0x3f7a4a, 0xc9a24a, 0x6a3f7a, 0xd9d0c0, 0x2f6a6a];
      [[-3, -3.7], [0, -3.7], [3, -3.7]].forEach(([x, z]) => {
        box(g, 2.6, 3, 0.5, 0x4a3122, x, 1.5, z);
        for (let r = 0; r < 3; r++) {
          for (let i = 0; i < 7; i++) box(g, 0.26, 0.6, 0.05, books[(i + r * 3) % books.length], x - 1.05 + i * 0.35, 0.6 + r * 0.9, z + 0.27);
        }
      });
      box(g, 2.2, 0.06, 1, 0x6a4a30, -1.8, 0.78, -0.6);
      ball(g, 0.1, 0xfff0c8, -1.4, 1.1, -0.6, 1);
      glow(g, 0xffd890, 1.4, -1.4, 1.1, -0.6, 0.6);
    },
  },
  market: {
    outdoor: true, time: 'night', fog: [5, 24], fx: () => null,
    build(g) {
      ground(g, 0x2a2a30);
      const roofs = [0xd94b4b, 0x3f7ad9, 0xe3a63a, 0x4bb07a, 0xd95ba8];
      for (let i = 0; i < 5; i++) {
        for (const side of [-1, 1]) {
          const x = side * 2.4;
          const z = -1 - i * 2.2;
          box(g, 1.6, 0.8, 1, 0x6a5242, x, 0.4, z);
          const roof = box(g, 1.9, 0.06, 1.4, roofs[(i + (side > 0 ? 2 : 0)) % roofs.length], x, 2.05, z);
          roof.rotation.z = side * 0.18;
          cyl(g, 0.03, 0.03, 2, 0x333333, x - side * 0.8, 1, z + 0.6, 4);
          ball(g, 0.08, 0xffd27a, x, 1.7, z + 0.4, 1);
          glow(g, 0xffc060, 1.2, x, 1.7, z + 0.4, 0.55);
        }
      }
      // ไฟประดับขึงข้ามทาง
      for (let k = 0; k < 3; k++) {
        for (let i = 0; i <= 10; i++) {
          ball(g, 0.04, [0xffe08a, 0xff9ab0, 0x9ad8ff][(i + k) % 3], -2.4 + i * 0.48, 2.5 - Math.sin((i / 10) * Math.PI) * 0.35, -2 - k * 3.5, 1);
        }
      }
    },
  },
  carnival: {
    outdoor: true, time: 'night', fog: [8, 36], fx: () => null,
    build(g) {
      ground(g, 0x3a3550);
      const wheel = new THREE.Group();
      wheel.position.set(2.2, 4.2, -9);
      g.add(wheel);
      wheel.add(new THREE.Mesh(new THREE.TorusGeometry(3.4, 0.06, 6, 40), mat(0xff7ad0, 0.9)));
      const cabins = [];
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        const spoke = box(wheel, 0.05, 3.4, 0.05, 0xd0d0e0, Math.cos(a) * 1.7, Math.sin(a) * 1.7, 0);
        spoke.rotation.z = a + Math.PI / 2;
        cabins.push(box(wheel, 0.45, 0.45, 0.45, [0xffd060, 0x60d0ff, 0xff7070][i % 3], Math.cos(a) * 3.4, Math.sin(a) * 3.4 - 0.3, 0, 0.4));
      }
      ball(wheel, 0.25, 0xffffff, 0, 0, 0, 1);
      box(g, 0.12, 4.6, 0.12, 0x9aa0b8, 1.1, 2.1, -9).rotation.z = -0.25;
      box(g, 0.12, 4.6, 0.12, 0x9aa0b8, 3.3, 2.1, -9).rotation.z = 0.25;
      glow(g, 0xff9ae0, 8, 2.2, 4.2, -9.4, 0.25);
      [[-2.6, -3], [-2.8, -7], [3.4, -3.5]].forEach(([x, z]) => lamp(g, x, z, 0xfff0b0));
      cone(g, 1.4, 1, 0xd94b6a, -3, 2.6, -8, 12);
      cyl(g, 1.4, 1.4, 1.5, 0xf2e0c0, -3, 1.4, -8, 12);
      return (dt) => { wheel.rotation.z += dt * 0.12; cabins.forEach((c) => { c.rotation.z = -wheel.rotation.z; }); };
    },
  },
  aquarium: {
    time: 'day', sky: [0x0a2a4a, 0x0d4a7a], fogColor: 0x0b3355, fog: [4, 16], amb: [0x9ad8ff, 0x0a1a2a, 1.25], sun: [0x8ad0ff, 0.8, [0, 5, 2]], fx: () => 'bubbles',
    build(g) {
      ground(g, 0x1b2b3a);
      const tunnel = new THREE.Mesh(new THREE.CylinderGeometry(3, 3, 26, 20, 1, true, -Math.PI / 2, Math.PI),
        new THREE.MeshLambertMaterial({ color: 0x2a8fd0, emissive: 0x0f4a80, emissiveIntensity: 0.6, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false }));
      tunnel.rotation.x = Math.PI / 2;
      tunnel.position.set(0, 0, -6);
      g.add(tunnel);
      const fish = [];
      for (let i = 0; i < 12; i++) {
        const f = cone(g, 0.08, 0.3, [0xffa040, 0xffe060, 0x60e0ff, 0xff70a0][i % 4], 0, 0, 0, 5, 0.3);
        f.rotation.z = Math.PI / 2;
        f.userData = { r: rand(1.6, 2.8), y: rand(0.8, 2.6), z: rand(-12, -1.5), s: rand(0.3, 0.8) * (i % 2 ? 1 : -1), p: rand(0, 6) };
        fish.push(f);
      }
      let t = 0;
      return (dt) => {
        t += dt;
        fish.forEach((f) => {
          const u = f.userData;
          f.position.set(Math.sin(t * u.s + u.p) * u.r, u.y + Math.sin(t * 1.3 + u.p) * 0.1, u.z);
          f.rotation.z = Math.cos(t * u.s + u.p) * u.s > 0 ? -Math.PI / 2 : Math.PI / 2;
        });
      };
    },
  },
  snow: {
    outdoor: true, time: 'night', weather: 'snow', fog: [5, 24], fx: () => null,
    build(g) {
      ground(g, 0xe8eef5);
      [[-4, -4, 1.2], [4.2, -5, 1.4], [-5, -9, 1.6], [5.5, -10, 1.4], [-2, -12, 1.5]].forEach(([x, z, s]) => {
        tree(g, x, z, s, 0x2c4a3c);
        cone(g, 0.35 * s, 0.5 * s, 0xf4f8ff, x, 2.6 * s, z);
      });
      [[-2.6, -6], [2.4, -7.5], [0, -11]].forEach(([x, z]) => {
        box(g, 2, 1.6, 1.8, 0x7a4f35, x, 0.8, z);
        cone(g, 1.7, 1, 0xf4f8ff, x, 2.1, z, 4).rotation.y = Math.PI / 4;
        box(g, 0.45, 0.4, 0.02, 0xffc977, x - 0.5, 0.9, z + 0.91, 0.9);
        box(g, 0.45, 0.4, 0.02, 0xffc977, x + 0.5, 0.9, z + 0.91, 0.9);
      });
      lamp(g, -1.8, -2.5, 0xffd8a0);
    },
  },
  flowers: {
    outdoor: true, time: 'day', fog: [8, 34], fx: (l) => (l.time === 'night' ? 'fireflies' : 'petals'),
    build(g) {
      ground(g, 0x6f9a4a, 60);
      const n = 260;
      const inst = new THREE.InstancedMesh(new THREE.SphereGeometry(0.06, 6, 4), new THREE.MeshLambertMaterial({ color: 0xffffff }), n);
      const cols = [0xff7aa0, 0xffd34a, 0xffffff, 0xb07aff, 0xff8a4a].map((c) => new THREE.Color(c));
      const d = new THREE.Object3D();
      for (let i = 0; i < n; i++) {
        d.position.set(rand(-7, 7), 0.12, rand(-14, 1.2));
        // เว้นที่ตรงที่บัดดี้ยืน
        if (Math.abs(d.position.x) < 0.7 && d.position.z > -1.5) d.position.x += 1.4 * Math.sign(d.position.x || 1);
        d.updateMatrix();
        inst.setMatrixAt(i, d.matrix);
        inst.setColorAt(i, cols[i % cols.length]);
      }
      g.add(inst);
      [[-10, -22, 8], [4, -26, 10], [16, -24, 7]].forEach(([x, z, r]) => { ball(g, r, 0x5a8a45, x, -r * 0.25, z).scale.y = 0.5; });
      tree(g, -4, -6, 1.5, 0x3f7a40);
    },
  },
  sakura: {
    outdoor: true, time: 'day', fog: [7, 30], fx: () => 'petals',
    build(g) {
      ground(g, 0x7a9a5a);
      box(g, 1.6, 0.02, 30, 0xc9b39a, 0, 0.01, -8);
      [[-2.6, -2.5], [2.8, -4], [-3, -7], [3.2, -9], [-2.6, -12]].forEach(([x, z], i) => {
        cyl(g, 0.1, 0.16, 1.6, 0x4a3026, x, 0.8, z, 6);
        [[0, 2, 0, 0.9], [0.5, 1.8, 0.3, 0.7], [-0.5, 1.9, -0.2, 0.7], [0.1, 2.4, -0.3, 0.6]].forEach(([dx, y, dz, r]) => ball(g, r, i % 2 ? 0xf7b8cf : 0xf3a5c0, x + dx, y, z + dz));
      });
      box(g, 1.6, 0.08, 0.4, 0x7a5a3a, -1.6, 0.45, -1.2);
    },
  },
  river: {
    outdoor: true, time: 'night', fog: [6, 30], fx: () => null,
    build(g, look) {
      ground(g, 0x2f4a3a);
      water(g, look.time === 'day' ? 0x3a78a0 : 0x1f3550, 0, -10, 60, 16, 0.03);
      box(g, 12, 0.06, 0.06, 0x5a4a3a, 0, 0.9, -1.8);
      for (let x = -6; x <= 6; x += 1) cyl(g, 0.03, 0.03, 0.9, 0x5a4a3a, x, 0.45, -1.8, 4);
      // สะพานโค้งไกลๆ
      for (let i = 0; i <= 12; i++) box(g, 0.9, 0.2, 1.2, 0x8a7a6a, -5 + i * 0.85, 0.4 + Math.sin((i / 12) * Math.PI) * 1.6, -14);
      [[-5, -14], [5.2, -14]].forEach(([x, z]) => lamp(g, x, z, 0xffd090));
      const lanterns = [];
      for (let i = 0; i < 14; i++) {
        const l = box(g, 0.18, 0.14, 0.18, 0xffb050, rand(-6, 6), 0.1, rand(-12, -3), 1);
        l.userData = { p: rand(0, 6), v: rand(0.05, 0.15) };
        lanterns.push(l);
      }
      buildings(g, [[-8, -22, 3, 6], [-2, -24, 4, 8], [6, -23, 3, 5]]);
      let t = 0;
      return (dt) => { t += dt; lanterns.forEach((l) => { l.position.y = 0.1 + Math.sin(t * 1.2 + l.userData.p) * 0.03; l.position.x += dt * l.userData.v; if (l.position.x > 7) l.position.x = -7; }); };
    },
  },
  station: {
    outdoor: true, time: 'sunset', fog: [8, 34], fx: () => null,
    build(g) {
      ground(g, 0x3a3a3a);
      box(g, 30, 0.02, 3.2, 0x8a8a8a, 0, 0.01, 0.6);
      box(g, 30, 0.02, 0.18, 0xe8c840, 0, 0.02, -0.9);
      box(g, 30, 0.5, 0.3, 0x6a6a6a, 0, -0.24, -1.05);
      [-1.9, -3.1].forEach((z) => { box(g, 30, 0.06, 0.08, 0x6a6a72, 0, -0.42, z); });
      [-3, 3].forEach((x) => cyl(g, 0.08, 0.08, 3.4, 0x5a5a62, x, 1.7, 1.6, 6));
      box(g, 10, 0.12, 2.2, 0x6a6a72, 0, 3.4, 1.2);
      box(g, 1.6, 0.08, 0.45, 0x7a5a3a, 2.2, 0.45, 1.6);
      box(g, 1.2, 0.4, 0.06, 0x2a4a8a, -1.8, 2.6, 1.6, 0.5);
      // รถไฟจอดไกลๆ
      box(g, 9, 1.6, 1.4, 0xd8d8d8, -6, 0.5, -5.5);
      for (let i = 0; i < 5; i++) box(g, 0.8, 0.45, 0.02, 0xbfe0ff, -9.5 + i * 1.7, 0.75, -4.79, 0.5);
    },
  },
  mountain: {
    outdoor: true, time: 'day', fog: [12, 50], fx: () => null,
    build(g) {
      ground(g, 0x5d6a58, 14);
      box(g, 6, 0.06, 0.08, 0x7a5a3a, 0, 0.9, -2.2);
      for (let x = -3; x <= 3; x += 1) cyl(g, 0.04, 0.04, 0.9, 0x6a4a2a, x, 0.45, -2.2, 5);
      const mist = new THREE.Mesh(new THREE.PlaneGeometry(120, 60), new THREE.MeshLambertMaterial({ color: 0xf2f4fa, emissive: 0x8890a0, emissiveIntensity: 0.4, transparent: true, opacity: 0.85 }));
      mist.rotation.x = -Math.PI / 2;
      mist.position.set(0, -0.6, -34);
      g.add(mist);
      [[-14, -30, 6, 9], [-4, -38, 8, 12], [10, -34, 7, 10], [22, -40, 9, 13]].forEach(([x, z, r, h]) => cone(g, r, h, 0x4a5a6a, x, h / 2 - 1.5, z, 6));
      tree(g, -3.4, -1, 1.2, 0x2f5a3a);
      let t = 0;
      return (dt) => { t += dt; mist.position.x = Math.sin(t * 0.05) * 3; };
    },
  },
  store: {
    time: 'night', sky: [0xf4f6f8, 0xdfe4ea], fogColor: 0xe8ecf0, fog: [7, 20], amb: [0xffffff, 0x9aa0a8, 1.6], sun: [0xffffff, 0.9, [0, 6, 2]], fx: () => null,
    build(g) {
      room(g, 0xf2f2f2, 0xd9d9d9);
      const goods = [0xe24a3b, 0x3f7ad9, 0xffd34a, 0x4bb07a, 0xff8a4a, 0xb07aff];
      [-2.4, 2.4].forEach((x) => {
        box(g, 0.7, 1.6, 4, 0xbfc4ca, x, 0.8, -1.4);
        for (let r = 0; r < 3; r++) {
          for (let i = 0; i < 6; i++) box(g, 0.06, 0.28, 0.5, goods[(i + r) % goods.length], x - Math.sign(x) * 0.38, 0.45 + r * 0.5, -3.1 + i * 0.65);
        }
      });
      for (let i = 0; i < 3; i++) box(g, 1.1, 2.2, 0.05, 0xcfeaff, -1.2 + i * 1.2, 1.2, -3.42, 0.7);
      box(g, 1.6, 1, 0.6, 0x3a8a5a, 3.4, 0.5, 1.8);
      for (let i = -1; i <= 1; i++) box(g, 2.2, 0.06, 0.4, 0xffffff, i * 2.6, 3.3, -1, 1);
    },
  },
  gamecenter: {
    time: 'night', sky: [0x0c0a18, 0x1a1430], fogColor: 0x120e22, fog: [5, 18], amb: [0xc0a0ff, 0x0a0812, 0.85], sun: [0xd0b0ff, 0.6, [0, 4, 3]], fx: () => 'sparkle',
    build(g) {
      room(g, 0x161424, 0x231b33, 10, 8);
      const screens = [0xff5aa0, 0x5ad0ff, 0x9aff6a, 0xffd04a, 0xb07aff];
      const lit = [];
      for (let i = 0; i < 5; i++) {
        const x = -3.2 + i * 1.6;
        box(g, 1, 1.9, 0.8, 0x2a2440, x, 0.95, -3.2);
        lit.push(box(g, 0.7, 0.55, 0.02, screens[i], x, 1.35, -2.79, 1));
        glow(g, screens[i], 1.4, x, 1.4, -2.7, 0.35);
      }
      // ตู้คีบตุ๊กตา
      box(g, 1, 0.8, 1, 0xff7ab0, 3.2, 0.4, -0.6);
      const glass = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.1, 0.95), new THREE.MeshLambertMaterial({ color: 0xcfe6ff, transparent: true, opacity: 0.25, depthWrite: false }));
      glass.position.set(3.2, 1.35, -0.6);
      g.add(glass);
      [[0.2, 0.15], [-0.2, -0.1], [0, -0.25]].forEach(([dx, dz], i) => ball(g, 0.13, [0xffd0a0, 0xa0d8ff, 0xffa0c0][i], 3.2 + dx, 0.93, -0.6 + dz));
      let t = 0;
      return (dt) => { t += dt; lit.forEach((s, i) => { s.visible = Math.sin(t * 3 + i * 1.7) > -0.85; }); };
    },
  },
};
export const SCENE_IDS = Object.keys(SCENES);

// ค่าฉากที่ใช้จริง (ค่าที่ไม่รู้จักใช้ค่าตั้งต้นของฉาก) · ตรงกับ normalizeBeat ใน src/dream.js
export function resolveLook(look = {}) {
  const id = SCENES[look.scene] ? look.scene : 'walk';
  const sc = SCENES[id];
  const pick = (v, list, def) => (list.includes(v) ? v : def);
  let weather = pick(look.weather, ['clear', 'rain', 'snow'], sc.weather || 'clear');
  if (!sc.outdoor) weather = 'clear';
  return {
    scene: id,
    time: pick(look.time, ['day', 'sunset', 'night'], sc.time || 'day'),
    weather,
    tone: pick(look.tone, ['normal', 'warm', 'cool', 'dreamy'], 'normal'),
    pos: pick(look.pos, ['left', 'center', 'right'], 'center'),
    size: pick(look.size, ['small', 'medium', 'large'], 'medium'),
  };
}

function skyDome(top, bottom) {
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: { top: { value: new THREE.Color(top) }, bottom: { value: new THREE.Color(bottom) } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'uniform vec3 top; uniform vec3 bottom; varying vec3 vP; void main(){ float h = clamp(vP.y*0.9+0.35,0.0,1.0); gl_FragColor = vec4(mix(bottom, top, h),1.0); }',
  });
  return new THREE.Mesh(new THREE.SphereGeometry(60, 24, 12), m);
}

// อนุภาคลอย: ทำให้ภาพดูเหมือนฝัน
function particles(kind, parent) {
  if (kind === 'rain') {
    const n = 260;
    const pos = new Float32Array(n * 6);
    for (let i = 0; i < n; i++) {
      const x = (Math.random() - 0.5) * 10;
      const y = Math.random() * 6;
      const z = -Math.random() * 8 + 1.5;
      pos.set([x, y, z, x - 0.02, y - 0.25, z], i * 6);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    parent.add(new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0xaabbd8, transparent: true, opacity: 0.45 })));
    return (dt) => {
      const a = geo.attributes.position.array;
      for (let i = 0; i < n; i++) {
        const k = i * 6;
        a[k + 1] -= dt * 7; a[k + 4] -= dt * 7;
        if (a[k + 4] < 0) { const y = 6 + Math.random(); a[k + 1] = y; a[k + 4] = y - 0.25; }
      }
      geo.attributes.position.needsUpdate = true;
    };
  }
  // fall: ความเร็วตกลง (ติดลบ = ลอยขึ้น) · sway: แกว่งซ้ายขวา
  const conf = {
    fireflies: { n: 40, color: 0xffe9a0, size: 0.06, spread: [8, 2.5, 6], y0: 0.3, speed: 0.15 },
    dust: { n: 50, color: 0xfff3dd, size: 0.025, spread: [6, 2.6, 4], y0: 0.4, speed: 0.05 },
    stars: { n: 380, color: 0xffffff, size: 0.12, spread: [80, 25, 10], y0: 4, speed: 0, far: true },
    snow: { n: 220, color: 0xffffff, size: 0.05, spread: [10, 6, 9], y0: 0, fall: 0.6, sway: 0.25 },
    petals: { n: 90, color: 0xffb7cf, size: 0.06, spread: [9, 5, 8], y0: 0, fall: 0.35, sway: 0.5 },
    bubbles: { n: 60, color: 0xcfefff, size: 0.05, spread: [6, 4, 8], y0: 0, fall: -0.4, sway: 0.1 },
    sparkle: { n: 50, color: 0xd8b0ff, size: 0.04, spread: [8, 3, 6], y0: 0.3, speed: 0.08 },
    dreamy: { n: 45, color: 0xffc8f0, size: 0.07, spread: [7, 3, 6], y0: 0.3, speed: 0.12 },
  }[kind];
  if (!conf) return () => {};
  const pos = new Float32Array(conf.n * 3);
  for (let i = 0; i < conf.n; i++) {
    pos[i * 3] = (Math.random() - 0.5) * conf.spread[0];
    pos[i * 3 + 1] = conf.y0 + Math.random() * conf.spread[1];
    pos[i * 3 + 2] = conf.far ? -25 - Math.random() * conf.spread[2] : 1.5 - Math.random() * conf.spread[2];
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const soft = kind === 'petals' || kind === 'snow';
  const m = new THREE.PointsMaterial({ color: conf.color, size: conf.size, transparent: true, opacity: 0.85, depthWrite: false, blending: soft ? THREE.NormalBlending : THREE.AdditiveBlending, map: glowTexture() });
  parent.add(new THREE.Points(geo, m));
  const seeds = Array.from({ length: conf.n }, () => Math.random() * 10);
  const top = conf.y0 + conf.spread[1];
  let t = 0;
  return (dt) => {
    t += dt;
    if (kind === 'stars') { m.opacity = 0.75 + Math.sin(t * 1.3) * 0.15; return; }
    const a = geo.attributes.position.array;
    for (let i = 0; i < conf.n; i++) {
      if (conf.fall) {
        a[i * 3] += Math.sin(t * 0.9 + seeds[i]) * conf.sway * dt;
        a[i * 3 + 1] -= conf.fall * dt * (0.7 + (seeds[i] % 1) * 0.6);
        if (conf.fall > 0 && a[i * 3 + 1] < 0) a[i * 3 + 1] = top;
        if (conf.fall < 0 && a[i * 3 + 1] > top) a[i * 3 + 1] = 0;
      } else {
        a[i * 3] += Math.sin(t * 0.6 + seeds[i]) * conf.speed * dt;
        a[i * 3 + 1] += Math.cos(t * 0.5 + seeds[i] * 2) * conf.speed * dt;
      }
    }
    geo.attributes.position.needsUpdate = true;
    if (kind === 'fireflies' || kind === 'sparkle' || kind === 'dreamy') m.opacity = 0.6 + Math.sin(t * 2.1) * 0.3;
  };
}

// ทิ้งของในฉากเก่า (วัสดุที่ใช้ร่วมกันและภาพแสงเรืองเก็บไว้)
function disposeTree(root) {
  root.traverse((o) => {
    o.geometry?.dispose?.();
    if (o.material && !sharedMats.has(o.material)) {
      if (o.material.map && o.material.map !== glowTex) o.material.map.dispose?.();
      o.material.dispose?.();
    }
  });
}

const tint = (c, toward, k) => new THREE.Color(c).lerp(new THREE.Color(toward), k);

// สร้างโลกของฉาก: ท้องฟ้า แสง หมอก ของในฉาก และอนุภาค
export function buildWorld(scene, look) {
  const sc = SCENES[look.scene];
  const T = TIMES[look.time];
  const world = new THREE.Group();
  let sky = sc.outdoor ? T.sky : sc.sky;
  let fogColor = sc.outdoor ? T.fog : sc.fogColor;
  const amb = sc.outdoor ? [...T.amb] : [...sc.amb];
  const sunConf = sc.outdoor ? T.sun : sc.sun;
  if (!sc.outdoor && look.time === 'night') amb[2] *= 0.88;
  if (look.weather !== 'clear' && sc.outdoor) {
    const grey = look.time === 'night' ? 0x1a2230 : 0x8a96a6;
    sky = [tint(sky[0], grey, 0.6), tint(sky[1], grey, 0.6)];
    fogColor = tint(fogColor, grey, 0.5);
    amb[2] *= 0.85;
  }
  let ambColor = new THREE.Color(amb[0]);
  const toneTo = TONES[look.tone];
  if (toneTo) {
    ambColor = tint(amb[0], toneTo, look.tone === 'dreamy' ? 0.35 : 0.3);
    fogColor = tint(fogColor, toneTo, 0.25);
    sky = [tint(sky[0], toneTo, 0.15), tint(sky[1], toneTo, 0.25)];
  }
  scene.fog = new THREE.Fog(fogColor, sc.fog[0], sc.fog[1]);
  world.add(skyDome(sky[0], sky[1]));
  world.add(new THREE.HemisphereLight(ambColor, amb[1], amb[2]));
  const sun = new THREE.DirectionalLight(sunConf[0], sunConf[1]);
  sun.position.set(...sunConf[2]);
  world.add(sun);
  const env = new THREE.Group();
  const update = sc.build(env, look);
  world.add(env);
  // อนุภาค: ของฉาก + อากาศ + ดาว (กลางแจ้งตอนกลางคืนฟ้าใส) + ประกายฝัน
  const kinds = new Set([sc.fx?.(look)]);
  if (sc.outdoor && look.weather === 'rain') kinds.add('rain');
  if (sc.outdoor && look.weather === 'snow') kinds.add('snow');
  if (sc.outdoor && look.time === 'night' && look.weather === 'clear') kinds.add('stars');
  if (look.tone === 'dreamy') kinds.add('dreamy');
  kinds.delete(null);
  kinds.delete(undefined);
  const fx = [...kinds].map((k) => particles(k, world));
  scene.add(world);
  return { group: world, update: typeof update === 'function' ? update : null, fx };
}

/* ---------- รูป 2D เป็นภาพตั้งในฉาก ---------- */
// รูปปกปกติมีพื้นหลัง: ทำขอบให้จางเป็นวงรี จะได้กลืนกับฉาก · รูปท่าทางที่พื้นหลังใสใช้ได้เลย
async function cardTexture(url, cutout) {
  const img = new Image();
  img.decoding = 'async';
  img.src = url;
  await img.decode();
  const max = 768;
  const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.round(img.naturalWidth * s);
  c.height = Math.round(img.naturalHeight * s);
  const x = c.getContext('2d');
  x.drawImage(img, 0, 0, c.width, c.height);
  if (!cutout) {
    x.globalCompositeOperation = 'destination-in';
    const r = Math.max(c.width, c.height) * 0.62;
    const gr = x.createRadialGradient(c.width / 2, c.height * 0.45, r * 0.45, c.width / 2, c.height * 0.45, r);
    gr.addColorStop(0, 'rgba(0,0,0,1)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = gr;
    x.fillRect(0, 0, c.width, c.height);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return { tex, aspect: c.width / c.height };
}

/* ---------- สีหน้าและท่าทางของโมเดล VRM ---------- */
const MOOD_FACE = {
  normal: { relaxed: 0.15 },
  happy: { happy: 0.75 },
  shy: { happy: 0.35, relaxed: 0.35 },
  sulky: { angry: 0.45 },
  sad: { sad: 0.7 },
  surprised: { surprised: 0.75 },
};
const MOOD_HEAD = { normal: [0, 0], happy: [-0.05, 0], shy: [0.18, -0.25], sulky: [0.05, 0.4], sad: [0.22, 0], surprised: [-0.1, 0] };
const FACES = ['happy', 'angry', 'sad', 'relaxed', 'surprised'];
const POS_X = { left: -1, center: 0, right: 1 };

const lerp = (a, b, k) => a + (b - a) * k;
// ขึ้นลงนุ่มๆ ในช่วงเวลาของท่า (0 → 1 → 0)
const env01 = (a, len, inT = 0.3) => Math.min(1, a / inT) * Math.min(1, Math.max(0, len - a) / inT);

/* ---------- สร้างฉาก ---------- */
// opts: { look: { scene, time, weather, tone, pos, size }, modelBuffer (ไฟล์ VRM ที่โหลดมาแล้ว), imageUrl, cutout (รูปพื้นหลังใส) }
export async function createDreamStage(host, opts) {
  let look = resolveLook(opts.look || { scene: opts.activity });
  const ratio = Math.min(window.devicePixelRatio || 1, 1.5);
  const renderer = new THREE.WebGLRenderer({ antialias: ratio < 1.5, alpha: false, powerPreference: 'low-power' });
  renderer.setPixelRatio(ratio);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  let world = buildWorld(scene, look);

  const camera = new THREE.PerspectiveCamera(38, 1, 0.05, 120);
  // มุมกล้องตามขนาดตัวละคร: small = เห็นทั้งตัวไกลๆ · medium = ระยะปกติ · large = ใกล้หน้า
  let frames = {
    small: { dist: 4.2, eye: 1.0, look: 0.8 },
    medium: { dist: 2.45, eye: 1.05, look: 0.95 },
    large: { dist: 1.35, eye: 1.35, look: 1.3 },
  };

  let vrm = null;
  let card = null;
  const holder = new THREE.Group();   // ตัวละคร + ร่ม (ขยับซ้าย/ขวาทั้งกลุ่ม)
  scene.add(holder);
  const state = { mood: 'normal', action: 'idle', actionT: 0, talkUntil: 0, blinkAt: 2, face: {}, head: [0, 0], turn: 0 };
  let umbrellaY = 2.0;

  // ---- ตัวละคร ----
  if (opts.modelBuffer) {
    const loader = new GLTFLoader();
    loader.register((p) => new VRMLoaderPlugin(p));
    const gltf = await loader.parseAsync(opts.modelBuffer.slice(0), '');
    vrm = gltf.userData.vrm;
    if (!vrm) throw new Error('not a vrm');
    VRMUtils.removeUnnecessaryVertices(gltf.scene);
    if (VRMUtils.combineSkeletons) VRMUtils.combineSkeletons(gltf.scene);
    VRMUtils.rotateVRM0(vrm);
    vrm.scene.traverse((o) => { o.frustumCulled = false; });
    holder.add(vrm.scene);
    const bone = (n) => vrm.humanoid.getNormalizedBoneNode(n);
    vrm.update(0);
    const hp = new THREE.Vector3();
    bone('head').getWorldPosition(hp);
    const d = Math.max(1.4, hp.y * 1.15);
    frames = {
      small: { dist: d * 2.1, eye: hp.y * 0.85, look: hp.y * 0.55 },
      medium: { dist: d, eye: hp.y + 0.02, look: hp.y - 0.12 },
      large: { dist: Math.max(0.75, d * 0.5), eye: hp.y + 0.02, look: hp.y - 0.03 },
    };
    umbrellaY = hp.y + 0.45;
    if (vrm.lookAt) vrm.lookAt.target = camera;
    state.bone = bone;
    // VRM 0.x ถูกหมุนกลับ 180 องศาให้หันหน้าเข้ากล้อง แกน X กับ Z ของกระดูกจึงกลับด้าน
    state.flip = vrm.meta?.metaVersion === '0' ? -1 : 1;
  } else if (opts.imageUrl) {
    const { tex, aspect } = await cardTexture(opts.imageUrl, opts.cutout);
    const h = 1.75;
    card = new THREE.Mesh(new THREE.PlaneGeometry(h * aspect, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
    card.position.set(0, h / 2 + 0.02, 0);
    holder.add(card);
    glow(holder, 0xfff4e0, 3.2, 0, 1.0, -0.2, 0.25);
    state.cardH = h;
  }

  // ร่มคันเดียวกัน: ฉากกลางแจ้งที่ฝนตก
  const umbrella = new THREE.Group();
  const canopy = new THREE.Mesh(new THREE.ConeGeometry(0.75, 0.35, 10, 1, true), new THREE.MeshLambertMaterial({ color: 0x3b6fb6, side: THREE.DoubleSide }));
  canopy.position.set(0.25, umbrellaY, 0.2);
  umbrella.add(canopy);
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.0, 4), mat(0x222222));
  handle.position.set(0.25, umbrellaY - 0.5, 0.2);
  umbrella.add(handle);
  holder.add(umbrella);
  const applyWorldBits = () => { umbrella.visible = !!SCENES[look.scene].outdoor && look.weather === 'rain'; };
  applyWorldBits();

  // ---- กล้อง: ค่อยๆ เลื่อนไปตามมุมที่ AI เลือก ----
  function target() {
    const f = frames[look.size] || frames.medium;
    // จอแนวตั้งแคบ: ถอยกล้องให้เห็นตัวละครครบ
    const dist = f.dist * (camera.aspect < 0.8 ? 1.25 : 1);
    // ครึ่งความกว้างภาพที่ระยะตัวละคร: ขยับตัวละครไปซ้าย/ขวาราว 40% ของครึ่งจอ
    const halfW = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * dist * camera.aspect;
    return { dist, eye: f.eye, look: f.look, x: (POS_X[look.pos] || 0) * halfW * 0.42 };
  }

  // ---- ปรับขนาดตามพื้นที่ ----
  function resize() {
    const w = host.clientWidth || 1;
    const h = host.clientHeight || 1;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  resize();
  const cam = target();
  const ro = new ResizeObserver(resize);
  ro.observe(host);

  // ---- วนวาดภาพ ----
  const clock = new THREE.Clock();
  let raf = 0;
  let t = 0;
  let stopped = false;
  function frame() {
    if (stopped) return;
    raf = requestAnimationFrame(frame);
    if (document.hidden) return;
    const dt = Math.min(clock.getDelta(), 0.05);
    t += dt;
    world.fx.forEach((f) => f(dt));
    world.update?.(dt, t);
    const tg = target();
    const k = Math.min(1, dt * 2.2);
    cam.dist = lerp(cam.dist, tg.dist, k);
    cam.eye = lerp(cam.eye, tg.eye, k);
    cam.look = lerp(cam.look, tg.look, k);
    cam.x = lerp(cam.x, tg.x, k);
    holder.position.x = cam.x;
    // กล้องลอยช้าๆ เหมือนฝัน
    camera.position.set(Math.sin(t * 0.25) * 0.06, cam.eye + Math.sin(t * 0.4) * 0.02, cam.dist);
    camera.lookAt(0, cam.look, 0);
    if (vrm) animateVrm(dt);
    else if (card) animateCard(dt);
    renderer.render(scene, camera);
  }

  function animateVrm(dt) {
    const b = state.bone;
    const em = vrm.expressionManager;
    // สีหน้า
    const tgt = MOOD_FACE[state.mood] || {};
    for (const f of FACES) {
      state.face[f] = lerp(state.face[f] || 0, tgt[f] || 0, Math.min(1, dt * 4));
      em?.setValue(f, state.face[f]);
    }
    // กะพริบตา
    state.blinkAt -= dt;
    let blink = 0;
    if (state.blinkAt < 0.15) blink = Math.sin(Math.max(0, state.blinkAt) / 0.15 * Math.PI);
    if (state.blinkAt < 0) state.blinkAt = 2.5 + Math.random() * 3;
    em?.setValue('blink', state.mood === 'happy' ? 0 : blink);
    // ขยับปากตอนพูด
    em?.setValue('aa', t < state.talkUntil ? 0.15 + Math.abs(Math.sin(t * 13)) * 0.45 : lerp(em.getValue?.('aa') || 0, 0, dt * 8));

    // ท่าทาง
    state.actionT += dt;
    const a = state.actionT;
    const breathe = Math.sin(t * 1.6) * 0.025;
    const [hx, hy] = MOOD_HEAD[state.mood] || [0, 0];
    state.head[0] = lerp(state.head[0], hx, dt * 3);
    state.head[1] = lerp(state.head[1], hy, dt * 3);
    let headX = state.head[0];
    let headY = state.head[1];
    let spineX = breathe;
    let rArmZ = 1.2;
    let rForeZ = 0.15;
    let lArmZ = 1.2;
    let lForeZ = 0.15;
    let turnTo = 0;
    if (state.action === 'wave' && a < 2.2) {
      const up = env01(a, 2.2, 0.25);
      rArmZ = lerp(1.2, -0.15, up);
      rForeZ = lerp(0.15, -1.3 + Math.sin(a * 11) * 0.35, up);
    } else if (state.action === 'nod' && a < 1.4) {
      headX += Math.sin(a * 9) * 0.18 * (1 - a / 1.4);
    } else if (state.action === 'lookaway' && a < 2.4) {
      headY += 0.5 * env01(a, 2.4);
    } else if (state.action === 'lean' && a < 2.6) {
      spineX += 0.14 * env01(a, 2.6);
    } else if (state.action === 'cheer' && a < 2.2) {
      const up = env01(a, 2.2, 0.25);
      rArmZ = lerp(1.2, -0.9 + Math.sin(a * 9) * 0.12, up);
      lArmZ = lerp(1.2, -0.9 - Math.sin(a * 9) * 0.12, up);
      rForeZ = lerp(0.15, -0.25, up);
      lForeZ = rForeZ;
      headX -= 0.12 * up;
    } else if (state.action === 'bow' && a < 2.2) {
      const d = env01(a, 2.2, 0.5);
      spineX += 0.42 * d;
      headX += 0.2 * d;
    } else if (state.action === 'shake' && a < 1.6) {
      headY += Math.sin(a * 11) * 0.28 * (1 - a / 1.6);
    } else if (state.action === 'turn' && a < 3) {
      turnTo = 0.85 * env01(a, 3, 0.6);
      headY -= 0.35 * env01(a, 3, 0.6);
    }
    if (state.mood === 'surprised' && a < 0.6) spineX -= 0.08 * Math.sin((a / 0.6) * Math.PI);
    state.turn = lerp(state.turn, turnTo, Math.min(1, dt * 5));
    const f = state.flip;
    b('leftUpperArm').rotation.z = -lArmZ * f;
    b('leftLowerArm').rotation.z = -lForeZ * f;
    b('rightUpperArm').rotation.z = rArmZ * f;
    b('rightLowerArm').rotation.z = rForeZ * f;
    b('spine').rotation.x = spineX * f;
    b('hips').rotation.y = Math.sin(t * 0.5) * 0.04 + state.turn;
    const neck = b('neck');
    if (neck) { neck.rotation.x = headX * 0.4 * f; neck.rotation.y = headY * 0.4; }
    b('head').rotation.x = headX * 0.6 * f;
    b('head').rotation.y = headY * 0.6;
    vrm.update(dt);
  }

  function animateCard(dt) {
    state.actionT += dt;
    const a = state.actionT;
    let y = state.cardH / 2 + 0.02 + Math.sin(t * 1.4) * 0.015;
    let rz = 0;
    let s = 1 + Math.sin(t * 1.6) * 0.006;
    let sx = 1;
    if (a < 0.5) y += Math.sin((a / 0.5) * Math.PI) * 0.06;
    if (state.mood === 'shy') rz = 0.04;
    if (state.mood === 'sulky') rz = -0.03;
    if (state.mood === 'sad') y -= 0.03;
    if (state.action === 'nod' && a < 1.2) y += Math.sin(a * 10) * 0.02 * (1 - a / 1.2);
    if (state.action === 'cheer' && a < 1.6) y += Math.abs(Math.sin(a * 8)) * 0.07 * (1 - a / 1.6);
    if (state.action === 'bow' && a < 2.2) { y -= 0.05 * env01(a, 2.2, 0.5); s -= 0.02 * env01(a, 2.2, 0.5); }
    if (state.action === 'shake' && a < 1.6) rz += Math.sin(a * 12) * 0.05 * (1 - a / 1.6);
    if (state.action === 'lean' && a < 2.6) s += 0.04 * env01(a, 2.6);
    if ((state.action === 'turn' || state.action === 'lookaway') && a < 3) sx = 1 - 0.25 * env01(a, 3, 0.5);
    if (t < state.talkUntil) s += Math.abs(Math.sin(t * 9)) * 0.006;
    card.position.y = y;
    card.rotation.z = lerp(card.rotation.z, rz, dt * 3);
    card.scale.set(s * sx, s, 1);
  }

  frame();

  return {
    kind: vrm ? '3d' : 'card',
    get look() { return look; },
    // เปลี่ยนฉาก เวลา อากาศ โทน (สร้างฉากใหม่เฉพาะเมื่อจำเป็น) และตำแหน่ง/ขนาดตัวละคร (กล้องค่อยๆ เลื่อน)
    setLook(next = {}) {
      const n = resolveLook({ ...look, ...next });
      const moved = n.scene !== look.scene;
      const rebuild = moved || n.time !== look.time || n.weather !== look.weather || n.tone !== look.tone;
      look = n;
      if (rebuild) {
        scene.remove(world.group);
        disposeTree(world.group);
        world = buildWorld(scene, look);
        applyWorldBits();
      }
      // ย้ายฉาก: ตัดภาพไปที่มุมใหม่ทันที ไม่เลื่อนกล้องข้ามฉาก
      if (moved) Object.assign(cam, target());
      return { rebuilt: rebuild, moved };
    },
    // เปลี่ยนอารมณ์ ท่าทาง และขยับปากตามความยาวของคำพูด
    setMood(mood, action, sayLength = 0) {
      state.mood = MOOD_FACE[mood] ? mood : 'normal';
      state.action = action || 'idle';
      state.actionT = 0;
      state.talkUntil = t + Math.min(6, 0.6 + sayLength * 0.06);
    },
    dispose() {
      stopped = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      if (vrm) VRMUtils.deepDispose(vrm.scene);
      disposeTree(scene);
      renderer.dispose();
      renderer.forceContextLoss?.();
      renderer.domElement.remove();
    },
  };
}
