// รวม three.js + GLTFLoader + three-vrm เป็นไฟล์เดียวสำหรับโหมดเหมือนฝัน (public/vendor/three-vrm.js)
// สร้างใหม่ด้วย: npm install แล้ว npm run build:three
export * as THREE from 'three';
export { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
export { VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';
