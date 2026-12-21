// ฉาก 3D ของ "โหมดเหมือนฝัน" (โหลดเฉพาะตอนเปิดโหมดนี้ หน้าอื่นไม่ต้องโหลด three.js)
// - มีโมเดล VRM ที่แอดมินตรวจแล้ว: บัดดี้ยืนในฉาก หายใจ กะพริบตา มองผู้เล่น ขยับปากตอนพูด เปลี่ยนสีหน้าตามอารมณ์
// - ไม่มีโมเดล: ใช้รูปท่าทาง 2D (หรือรูปปก) ตั้งเป็นภาพในฉากแทน
// ฉากทำจากรูปทรงง่ายๆ ไม่มีเงา ไม่มีไฟจุดหลายดวง เพื่อให้มือถือรุ่นเก่ายังลื่น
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
let glowTex = null;
function glow(g, color, size, x, y, z, opacity = 0.8) {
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
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false }));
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
function tree(g, x, z, s = 1) {
  cyl(g, 0.08 * s, 0.12 * s, 1.2 * s, 0x4a3426, x, 0.6 * s, z, 6);
  const c = new THREE.Mesh(new THREE.ConeGeometry(0.7 * s, 1.8 * s, 7), mat(0x24563d));
  c.position.set(x, 1.9 * s, z);
  g.add(c);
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

/* ---------- ฉากตามกิจกรรม ---------- */
// sky: สีบน สีล่าง · fog · light: ความสว่างและสีไฟ · fx: อนุภาคลอย (fireflies / dust / stars / rain / petals)
const SCENES = {
  walk: {
    sky: [0x2a2453, 0xf09a8a], fog: [0xc98a8f, 6, 26], amb: [0xffe0d0, 0x4a3a60, 1.15], sun: [0xffc9a0, 1.1, [-3, 4, 2]], fx: 'fireflies',
    build(g) {
      ground(g, 0x4f7a4a);
      box(g, 1.6, 0.02, 30, 0xc9b39a, 0, 0.01, -8);
      [[-2.2, -2], [2.3, -3.5], [-2.4, -7], [2.5, -9]].forEach(([x, z]) => lamp(g, x, z));
      [[-4, -4, 1.2], [4.5, -6, 1.4], [-5, -10, 1.6], [5, -12, 1.3], [-3.6, 1, 1], [4, 0.5, 1.1]].forEach(([x, z, s]) => tree(g, x, z, s));
    },
  },
  eat: {
    sky: [0x3b2418, 0x6b3b22], fog: [0x4a2c1e, 7, 18], amb: [0xffe2c0, 0x3a2418, 1.3], sun: [0xffcf99, 0.8, [1, 4, 3]], fx: 'dust',
    build(g) {
      room(g, 0x7a4b32, 0x3e2a20);
      box(g, 1.6, 0.06, 0.9, 0x5a3a28, 0, 0.75, 0.9);
      cyl(g, 0.05, 0.05, 0.75, 0x2c1e16, 0, 0.37, 0.9, 6);
      [-0.4, 0.4].forEach((x) => { cyl(g, 0.2, 0.2, 0.02, 0xf4efe6, x, 0.79, 0.9, 16); ball(g, 0.09, 0xd9822b, x, 0.83, 0.9); });
      [-1.6, 0, 1.6].forEach((x) => { cyl(g, 0.01, 0.01, 0.9, 0x1d1d1d, x, 2.9, -0.8, 4); ball(g, 0.16, 0xffc77a, x, 2.4, -0.8, 1); glow(g, 0xffb35c, 1.5, x, 2.4, -0.8, 0.6); });
      windowGlow(g, -2.5, 1.8, -3.4, 1.6, 1.1, 0x23395e);
      windowGlow(g, 2.5, 1.8, -3.4, 1.6, 1.1, 0x23395e);
    },
  },
  cafe: {
    sky: [0xf3e2cf, 0xd9b99b], fog: [0xe8d2bb, 7, 20], amb: [0xfff6ea, 0x9a8070, 1.5], sun: [0xfff1d6, 1.0, [-2, 5, 4]], fx: 'dust',
    build(g) {
      room(g, 0xe8dccb, 0xa77c58);
      windowGlow(g, 0, 1.9, -3.44, 3.6, 1.6, 0xcfe7ff);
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
    sky: [0xf6efe6, 0xe5d6c4], fog: [0xeadccc, 7, 18], amb: [0xffffff, 0x8f8070, 1.5], sun: [0xfff7e8, 1.0, [2, 5, 3]], fx: 'dust',
    build(g) {
      room(g, 0xf0ebe3, 0xbfa58a);
      box(g, 6, 0.9, 0.7, 0xd8d2c8, 0, 0.45, -3.0);
      box(g, 6, 0.05, 0.75, 0x6f6a64, 0, 0.92, -3.0);
      box(g, 6, 0.8, 0.4, 0xc7b39c, 0, 2.4, -3.25);
      cyl(g, 0.25, 0.22, 0.25, 0x9aa4ad, -0.8, 1.07, -2.9, 14);
      cyl(g, 0.3, 0.3, 0.03, 0x333333, 0.8, 0.96, -2.9, 14);
      ball(g, 0.1, 0xe24a3b, 1.8, 1.0, -2.9);
      ball(g, 0.1, 0x7cc04b, 2.05, 1.0, -2.85);
      windowGlow(g, -2.2, 1.9, -3.44, 1.2, 0.9, 0xd8ecff);
    },
  },
  hug: {
    sky: [0x1d2340, 0x5a4a78], fog: [0x3d3557, 6, 18], amb: [0xffe6d8, 0x2a2440, 1.1], sun: [0xffcfa8, 0.9, [-2, 3, 3]], fx: 'fireflies',
    build(g) {
      room(g, 0x4b4068, 0x5c4a45);
      box(g, 2.4, 0.45, 0.9, 0x8e6b8f, 0, 0.3, -1.6);
      box(g, 2.4, 0.7, 0.25, 0x8e6b8f, 0, 0.75, -2.0);
      box(g, 0.25, 0.6, 0.9, 0x8e6b8f, -1.2, 0.5, -1.6);
      box(g, 0.25, 0.6, 0.9, 0x8e6b8f, 1.2, 0.5, -1.6);
      ball(g, 0.18, 0xfff0d0, -2.6, 1.2, -2.6, 1);
      glow(g, 0xffcf8f, 2.0, -2.6, 1.2, -2.6, 0.6);
      windowGlow(g, 2.2, 1.9, -3.44, 1.4, 1.2, 0x2b3c6e);
    },
  },
  stars: {
    sky: [0x050816, 0x1b2a58], fog: [0x0b1230, 10, 40], amb: [0xb8c8ff, 0x0b0f20, 0.9], sun: [0xc9d6ff, 0.6, [0, 5, 4]], fx: 'stars',
    build(g) {
      ground(g, 0x2a2f3d);
      box(g, 8, 0.9, 0.08, 0x5b6275, 0, 0.45, -2.6);
      for (let x = -4; x <= 4; x += 0.8) cyl(g, 0.02, 0.02, 0.9, 0x8a91a6, x, 0.45, -2.6, 4);
      box(g, 8, 0.05, 0.08, 0xa0a8bd, 0, 0.92, -2.6);
      ball(g, 0.6, 0xf4f1e0, 5, 7, -18, 1);
      glow(g, 0xe9ecff, 5, 5, 7, -18, 0.5);
      [[-6, -10, 2, 4], [-3, -14, 2.5, 6], [3, -12, 3, 5], [7, -16, 2, 7]].forEach(([x, z, w, h]) => {
        box(g, w, h, 2, 0x10162c, x, h / 2 - 1.5, z);
        for (let i = 0; i < 4; i++) box(g, 0.2, 0.25, 0.02, 0xffd88a, x - w / 3 + Math.random() * (w * 0.66), Math.random() * h * 0.6, z + 1.01, 0.9);
      });
    },
  },
  movie: {
    sky: [0x07070c, 0x141420], fog: [0x0a0a12, 6, 20], amb: [0x9ab0ff, 0x05050a, 0.75], sun: [0xbfd0ff, 0.9, [0, 3, -4]], fx: 'dust',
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
    sky: [0x1a2230, 0x3d4a5e], fog: [0x37404f, 4, 18], amb: [0xd2dcf0, 0x1a1f2a, 1.0], sun: [0xc0d0ef, 0.6, [-2, 4, 2]], fx: 'rain',
    build(g) {
      ground(g, 0x2b313c);
      box(g, 30, 0.02, 2.2, 0x3a414d, 0, 0.012, -2.5);
      [[-3, -4], [3, -6], [-3.5, -10]].forEach(([x, z]) => lamp(g, x, z, 0xffe2a0));
      [[-6, -9, 3, 5], [0, -13, 4, 7], [6, -10, 3, 6]].forEach(([x, z, w, h]) => {
        box(g, w, h, 2, 0x222a38, x, h / 2, z);
        for (let i = 0; i < 5; i++) box(g, 0.3, 0.35, 0.02, 0xffc977, x - w / 3 + Math.random() * (w * 0.66), 0.8 + Math.random() * h * 0.7, z + 1.01, 0.8);
      });
      // ร่มคันเดียวกันที่บัดดี้กางอยู่
      const umb = new THREE.Mesh(new THREE.ConeGeometry(0.75, 0.35, 10, 1, true), new THREE.MeshLambertMaterial({ color: 0x3b6fb6, side: THREE.DoubleSide }));
      umb.position.set(0.25, 2.05, 0.2);
      g.add(umb);
      cyl(g, 0.012, 0.012, 1.0, 0x222222, 0.25, 1.5, 0.2, 4);
    },
  },
};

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
function particles(kind, scene) {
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
    const lines = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0xaabbd8, transparent: true, opacity: 0.45 }));
    scene.add(lines);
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
  const conf = {
    fireflies: { n: 40, color: 0xffe9a0, size: 0.06, spread: [8, 2.5, 6], y0: 0.3, speed: 0.15 },
    dust: { n: 50, color: 0xfff3dd, size: 0.025, spread: [6, 2.6, 4], y0: 0.4, speed: 0.05 },
    stars: { n: 380, color: 0xffffff, size: 0.12, spread: [80, 25, 10], y0: 4, speed: 0, far: true },
  }[kind];
  if (!conf) return () => {};
  const pos = new Float32Array(conf.n * 3);
  for (let i = 0; i < conf.n; i++) {
    pos[i * 3] = (Math.random() - 0.5) * conf.spread[0];
    pos[i * 3 + 1] = conf.y0 + Math.random() * conf.spread[1];
    pos[i * 3 + 2] = conf.far ? -25 - Math.random() * conf.spread[2] : 1 - Math.random() * conf.spread[2];
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const m = new THREE.PointsMaterial({ color: conf.color, size: conf.size, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending, map: glowTexture() });
  const pts = new THREE.Points(geo, m);
  scene.add(pts);
  const seeds = Array.from({ length: conf.n }, () => Math.random() * 10);
  let t = 0;
  return (dt) => {
    t += dt;
    if (kind === 'stars') { m.opacity = 0.75 + Math.sin(t * 1.3) * 0.15; return; }
    const a = geo.attributes.position.array;
    for (let i = 0; i < conf.n; i++) {
      a[i * 3] += Math.sin(t * 0.6 + seeds[i]) * conf.speed * dt;
      a[i * 3 + 1] += Math.cos(t * 0.5 + seeds[i] * 2) * conf.speed * dt;
    }
    geo.attributes.position.needsUpdate = true;
    if (kind === 'fireflies') m.opacity = 0.6 + Math.sin(t * 2.1) * 0.3;
  };
}
function glowTexture() {
  if (!glowTex) glow(new THREE.Group(), 0xffffff, 1, 0, 0, 0);
  return glowTex;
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

const lerp = (a, b, k) => a + (b - a) * k;

/* ---------- สร้างฉาก ---------- */
// opts: { activity, modelBuffer (ไฟล์ VRM ที่โหลดมาแล้ว), imageUrl, cutout, poses }
export async function createDreamStage(host, opts) {
  const conf = SCENES[opts.activity] || SCENES.walk;
  const ratio = Math.min(window.devicePixelRatio || 1, 1.5);
  const renderer = new THREE.WebGLRenderer({ antialias: ratio < 1.5, alpha: false, powerPreference: 'low-power' });
  renderer.setPixelRatio(ratio);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(conf.fog[0], conf.fog[1], conf.fog[2]);
  scene.add(skyDome(conf.sky[0], conf.sky[1]));
  scene.add(new THREE.HemisphereLight(conf.amb[0], conf.amb[1], conf.amb[2]));
  const sun = new THREE.DirectionalLight(conf.sun[0], conf.sun[1]);
  sun.position.set(...conf.sun[2]);
  scene.add(sun);
  const env = new THREE.Group();
  conf.build(env);
  scene.add(env);
  const fx = particles(conf.fx, scene);

  const camera = new THREE.PerspectiveCamera(38, 1, 0.05, 120);
  let eye = 1.45;
  let look = 1.3;
  let dist = 2.1;

  let vrm = null;
  let card = null;
  const state = { mood: 'normal', action: 'idle', actionT: 0, talkUntil: 0, blinkAt: 2, face: {}, head: [0, 0], bounce: 0 };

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
    scene.add(vrm.scene);
    // แขนลงข้างลำตัว (โมเดลเริ่มต้นท่ากางแขน)
    const bone = (n) => vrm.humanoid.getNormalizedBoneNode(n);
    vrm.update(0);
    const head = bone('head');
    const hp = new THREE.Vector3();
    head.getWorldPosition(hp);
    eye = hp.y + 0.02;
    look = hp.y - 0.12;
    dist = Math.max(1.4, hp.y * 1.15);
    if (vrm.lookAt) vrm.lookAt.target = camera;
    state.bone = bone;
    // VRM 0.x ถูกหมุนกลับ 180 องศาให้หันหน้าเข้ากล้อง แกน X กับ Z ของกระดูกจึงกลับด้าน
    state.flip = vrm.meta?.metaVersion === '0' ? -1 : 1;
  } else if (opts.imageUrl) {
    const { tex, aspect } = await cardTexture(opts.imageUrl, opts.cutout);
    const h = 1.75;
    card = new THREE.Mesh(new THREE.PlaneGeometry(h * aspect, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
    card.position.set(0, h / 2 + 0.02, 0);
    scene.add(card);
    glow(scene, 0xfff4e0, 3.2, 0, 1.0, -0.2, 0.25);
    state.cardH = h;
    // ถอยกล้องให้เห็นรูปทั้งใบ
    eye = 1.05;
    look = 0.95;
    dist = 2.45;
    state.textures = { current: tex };
  }
  camera.position.set(0, eye, dist);
  camera.lookAt(0, look, 0);

  // ---- ปรับขนาดตามพื้นที่ ----
  function resize() {
    const w = host.clientWidth || 1;
    const h = host.clientHeight || 1;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // จอแนวตั้งแคบ: ถอยกล้องให้เห็นตัวละครครบ
    camera.position.z = dist * (camera.aspect < 0.8 ? 1.25 : 1);
    camera.updateProjectionMatrix();
  }
  resize();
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
    fx(dt);
    // กล้องลอยช้าๆ เหมือนฝัน
    camera.position.x = Math.sin(t * 0.25) * 0.06;
    camera.position.y = eye + Math.sin(t * 0.4) * 0.02;
    camera.lookAt(0, look, 0);
    if (vrm) animateVrm(dt);
    else if (card) animateCard(dt);
    renderer.render(scene, camera);
  }

  function animateVrm(dt) {
    const b = state.bone;
    const em = vrm.expressionManager;
    // สีหน้า
    const target = MOOD_FACE[state.mood] || {};
    for (const f of FACES) {
      state.face[f] = lerp(state.face[f] || 0, target[f] || 0, Math.min(1, dt * 4));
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
    if (state.action === 'wave' && a < 2.2) {
      const up = Math.min(1, a * 4) * Math.min(1, (2.2 - a) * 4);
      rArmZ = lerp(1.2, -0.15, up);
      rForeZ = lerp(0.15, -1.3 + Math.sin(a * 11) * 0.35, up);
    } else if (state.action === 'nod' && a < 1.4) {
      headX += Math.sin(a * 9) * 0.18 * (1 - a / 1.4);
    } else if (state.action === 'lookaway' && a < 2.4) {
      headY += 0.5 * Math.min(1, a * 3) * Math.min(1, (2.4 - a) * 3);
    } else if (state.action === 'lean' && a < 2.6) {
      spineX += 0.14 * Math.min(1, a * 3) * Math.min(1, (2.6 - a) * 3);
    }
    if (state.mood === 'surprised' && a < 0.6) spineX -= 0.08 * Math.sin((a / 0.6) * Math.PI);
    const f = state.flip;
    b('leftUpperArm').rotation.z = -1.2 * f;
    b('leftLowerArm').rotation.z = -0.15 * f;
    b('rightUpperArm').rotation.z = rArmZ * f;
    b('rightLowerArm').rotation.z = rForeZ * f;
    b('spine').rotation.x = spineX * f;
    b('hips').rotation.y = Math.sin(t * 0.5) * 0.04;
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
    if (a < 0.5) { y += Math.sin((a / 0.5) * Math.PI) * 0.06; }
    if (state.mood === 'shy') rz = 0.04;
    if (state.mood === 'sulky') rz = -0.03;
    if (state.mood === 'sad') y -= 0.03;
    if (state.action === 'nod' && a < 1.2) y += Math.sin(a * 10) * 0.02 * (1 - a / 1.2);
    if (t < state.talkUntil) s += Math.abs(Math.sin(t * 9)) * 0.006;
    card.position.y = y;
    card.rotation.z = lerp(card.rotation.z, rz, dt * 3);
    card.scale.setScalar(s);
  }

  frame();

  return {
    kind: vrm ? '3d' : 'card',
    // เปลี่ยนอารมณ์ ท่าทาง และขยับปากตามความยาวของคำพูด
    async setMood(mood, action, sayLength = 0) {
      state.mood = MOOD_FACE[mood] ? mood : 'normal';
      state.action = action || 'idle';
      state.actionT = 0;
      state.talkUntil = t + Math.min(6, 0.6 + sayLength * 0.06);
      if (card && opts.poses) {
        const key = { happy: 'happy', shy: 'shy', sulky: 'sulky', sad: 'sulky' }[state.mood] || 'normal';
        const url = opts.poses[key] || opts.poses.normal;
        if (url && url !== state.poseUrl) {
          state.poseUrl = url;
          try {
            const { tex } = await cardTexture(url, true);
            const old = card.material.map;
            card.material.map = tex;
            card.material.needsUpdate = true;
            old?.dispose();
          } catch { /* ใช้รูปเดิมต่อ */ }
        }
      }
    },
    dispose() {
      stopped = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      if (vrm) VRMUtils.deepDispose(vrm.scene);
      scene.traverse((o) => {
        o.geometry?.dispose?.();
        if (o.material && !sharedMats.has(o.material) && o.material.map !== glowTex) {
          o.material.map?.dispose?.();
          o.material.dispose?.();
        }
      });
      renderer.dispose();
      renderer.forceContextLoss?.();
      renderer.domElement.remove();
    },
  };
}
