// Снаряжение охотника — модели строятся в коде: карабин (ложа из ореха, воронёная сталь, затвор; у старших — оптика),
// бинокль, манок-труба, рюкзак. Одни и те же модели — в руках от первого лица и у друзей в мире.
//
// Оси карабина: ствол смотрит в −Z, верх — +Y, право — +X; начало координат — шейка приклада (там правая кисть).
import * as THREE from 'three';
import { loft } from './shapes.js';
import { withSky } from './skylight.js';
import { canvasTex, shade, rng } from './util.js';
import { RIFLES, OPTICS, CALLS, PACKS } from '../shared/data.js';

const byId = (list, id) => list.find((x) => x.id === id) || list[0];
const texCache = new Map();
/** Дерево ложи: продольные волокна и редкие свили. */
function woodTex(color) {
  if (texCache.has(color)) return texCache.get(color);
  const t = canvasTex(128, 512, (g) => {
    g.fillStyle = color;
    g.fillRect(0, 0, 128, 512);
    const r = rng(77 + color.charCodeAt(2) * 13);
    for (let i = 0; i < 150; i++) {
      const x = r() * 128;
      const w = 0.6 + r() * 2.4;
      g.strokeStyle = r() < 0.6 ? shade(color, -0.1 - r() * 0.24) : shade(color, 0.08 + r() * 0.16);
      g.globalAlpha = 0.16 + r() * 0.34;
      g.lineWidth = w;
      g.beginPath();
      let px = x;
      g.moveTo(px, 0);
      for (let y = 0; y <= 512; y += 32) {
        px += (r() - 0.5) * 5;
        g.lineTo(px, y);
      }
      g.stroke();
    }
    g.globalAlpha = 1;
  }, { repeat: true });
  t.anisotropy = 8;
  texCache.set(color, t);
  return t;
}
const matCache = new Map();
function woodMat(color) {
  const key = 'w' + color;
  if (!matCache.has(key)) matCache.set(key, withSky(new THREE.MeshStandardMaterial({ map: woodTex(color), roughness: 0.46, metalness: 0 }), 0.34, 0.1));
  return matCache.get(key);
}
function steelMat(color, rough = 0.36, sky = 0.95) {
  const key = 's' + color + rough + (sky === 0.95 ? '' : '/' + sky);
  if (!matCache.has(key)) matCache.set(key, withSky(new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0.82 }), sky, 0.1));
  return matCache.get(key);
}
function plainMat(color, rough = 0.8, metal = 0) {
  const key = 'p' + color + rough + metal;
  if (!matCache.has(key)) matCache.set(key, withSky(new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal }), 0.25, 0.1));
  return matCache.get(key);
}
const GLASS = withSky(new THREE.MeshStandardMaterial({ color: '#14324a', roughness: 0.08, metalness: 0.9 }), 1.5, 0);
const add = (parent, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = false;
  m.receiveShadow = false;
  parent.add(m);
  return m;
};
/** Цилиндр вдоль Z от z0 до z1 (z0 > z1: от приклада к дулу) с радиусами r0 → r1. */
const zCyl = (r0, r1, z0, z1, seg = 14) => {
  const g = new THREE.CylinderGeometry(r1, r0, Math.abs(z0 - z1), seg);
  g.rotateX(-Math.PI / 2);
  g.translate(0, 0, (z0 + z1) / 2);
  return g;
};
/** Тело вдоль оси Z: сечения [z, полуширина, полувысота, сдвиг по высоте]. */
const zLoft = (sections, seg = 18, pow = 2.5) => {
  const g = loft(sections.map(([z, w, h, y = 0]) => [-z, w, h, 0, y]).sort((a, b) => a[0] - b[0]), seg, pow);
  g.rotateX(-Math.PI / 2);
  return g;
};

const BORE_Y = 0.03; // ось ствола над шейкой приклада
/**
 * Карабин. Возвращает { group, bolt — затвор (двигается при перезарядке), muzzle — где дуло, eye — где глаз у прицела,
 * scope — кратность оптики, grip, fore — где кисти (в осях карабина) }.
 */
export function buildRifle(id) {
  const r = byId(RIFLES, id);
  const g = new THREE.Group();
  const wood = woodMat(r.wood);
  const steel = steelMat(r.metal);
  const dark = steelMat(shade(r.metal, -0.35), 0.5);
  const gold = r.id === 'rifle6';
  // ложа: затыльник, гребень, шейка (её обхватывает кисть), цевьё
  const stock = zLoft([
    [0.365, 0.0195, 0.056, -0.072], [0.33, 0.0215, 0.06, -0.07], [0.24, 0.023, 0.054, -0.058], [0.15, 0.0225, 0.043, -0.04], [0.085, 0.0195, 0.03, -0.02],
    [0.03, 0.0185, 0.026, -0.008], [-0.02, 0.022, 0.03, -0.006], [-0.07, 0.0245, 0.031, -0.004], [-0.2, 0.025, 0.027, -0.002], [-0.34, 0.023, 0.023, 0.002], [-0.43, 0.019, 0.018, 0.006], [-0.445, 0.012, 0.011, 0.008]
  ]);
  add(g, stock, wood);
  // рукоять шейки чуть выступает вниз — «пистолетная»
  add(g, zLoft([[0.06, 0.0165, 0.02, -0.036], [0.02, 0.018, 0.026, -0.034], [-0.015, 0.016, 0.018, -0.03]], 12), wood);
  // затыльник
  add(g, zLoft([[0.378, 0.0185, 0.054, -0.072], [0.364, 0.0205, 0.057, -0.072]], 14), plainMat(gold ? '#2a1a12' : '#1d1b1a', 0.9));
  // ствольная коробка и ствол
  // коробка — матовая: глаз в прицеле смотрит вдоль неё, и воронёная сталь под таким углом слепила бы небом
  add(g, zCyl(0.0172, 0.0172, 0.075, -0.125, 16), steelMat(shade(r.metal, -0.18), 0.66, 0.3), 0, BORE_Y);
  add(g, zCyl(0.0125, 0.0125, 0.105, 0.075, 12), dark, 0, BORE_Y); // задок затвора
  const heavy = r.id === 'rifle4' || r.id === 'rifle5';
  const bl = r.id === 'rifle1' ? -0.86 : heavy ? -0.8 : -0.76;
  add(g, zCyl(heavy ? 0.0125 : 0.0112, heavy ? 0.0098 : 0.0078, -0.125, bl, 14), steel, 0, BORE_Y);
  add(g, zCyl(heavy ? 0.0108 : 0.009, heavy ? 0.0108 : 0.009, bl + 0.012, bl - 0.004, 12), dark, 0, BORE_Y); // дульный срез
  add(g, new THREE.CircleGeometry(0.0048, 10), plainMat('#050505', 1), 0, BORE_Y, bl - 0.0045, 0, Math.PI, 0);
  // окно выброса гильз и магазин
  add(g, new THREE.BoxGeometry(0.012, 0.012, 0.062), plainMat('#0b0b0c', 0.7), 0.0125, BORE_Y + 0.006, -0.04);
  add(g, new THREE.BoxGeometry(0.03, 0.012, 0.085), dark, 0, -0.037, -0.075);
  // спусковая скоба и крючок
  const guard = new THREE.TorusGeometry(0.026, 0.0028, 6, 14, Math.PI);
  add(g, guard, dark, 0, -0.033, -0.005, 0, Math.PI / 2, Math.PI);
  add(g, new THREE.BoxGeometry(0.004, 0.02, 0.006), dark, 0, -0.043, -0.002, 0.35, 0, 0);
  // ложевое кольцо и антабки
  add(g, zCyl(0.0265, 0.0255, -0.33, -0.35, 14), steel, 0, 0.008).scale.set(1, 1.08, 1);
  add(g, new THREE.TorusGeometry(0.009, 0.0022, 5, 10), dark, 0, -0.03, -0.36, 0, Math.PI / 2, 0);
  add(g, new THREE.TorusGeometry(0.009, 0.0022, 5, 10), dark, 0, -0.112, 0.3, 0, Math.PI / 2, 0);
  // затвор: стебель с рукоятью-шариком. Перезарядка: рукоять вверх, затвор назад — и обратно
  const bolt = new THREE.Group();
  bolt.position.set(0, BORE_Y, 0.03);
  const handle = new THREE.Group();
  add(handle, new THREE.CylinderGeometry(0.0042, 0.0048, 0.05, 8), steel, 0.03, -0.012, 0, 0, 0, Math.PI / 2 + 0.45);
  add(handle, new THREE.SphereGeometry(0.0105, 12, 10), steel, 0.054, -0.024, 0);
  bolt.add(handle);
  add(bolt, zCyl(0.0118, 0.0118, 0.045, -0.02, 12), steelMat(shade(r.metal, 0.5), 0.22));
  g.add(bolt);
  // прицел: открытый (мушка и целик) или оптика
  let eye;
  if (!r.scope) {
    // открытый прицел: мушка на высоком основании и целик-планка с прорезью — линия прицеливания выше коробки
    const top = BORE_Y + 0.041;
    add(g, new THREE.BoxGeometry(0.011, 0.02, 0.03), dark, 0, BORE_Y + 0.017, bl + 0.035);
    add(g, new THREE.BoxGeometry(0.0024, 0.016, 0.012), dark, 0, top - 0.008, bl + 0.035);
    add(g, new THREE.BoxGeometry(0.02, 0.02, 0.034), dark, 0, BORE_Y + 0.021, -0.2);
    for (const s of [-1, 1]) add(g, new THREE.BoxGeometry(0.0072, 0.012, 0.006), dark, s * 0.0068, top - 0.004, -0.186);
    // глаз — сразу за целиком: приклад и кисть остаются за кадром, в прицеле видны прорезь, ствол и мушка
    eye = new THREE.Vector3(0, top - 0.0015, 0.045);
  } else {
    const big = r.scope >= 3 ? 0.027 : r.scope === 2 ? 0.0225 : 0.0175;
    const sy = BORE_Y + 0.036 + big * 0.42;
    const sc = new THREE.Group();
    sc.position.y = sy;
    const body = steelMat(gold ? '#b08a3c' : '#17181b', 0.42);
    add(sc, zCyl(0.0128, 0.0128, 0.05, -0.17, 14), body);
    add(sc, zCyl(0.0128, big, -0.17, -0.225, 16), body);
    add(sc, zCyl(big, big, -0.225, -0.285, 16), body);
    add(sc, zCyl(0.0165, 0.0128, 0.115, 0.05, 14), body);
    add(sc, zCyl(0.0175, 0.0175, 0.135, 0.115, 14), plainMat('#101113', 0.85));
    add(sc, new THREE.CircleGeometry(big * 0.9, 18), GLASS, 0, 0, -0.283, 0, Math.PI, 0);
    add(sc, new THREE.CircleGeometry(0.0135, 14), GLASS, 0, 0, 0.134);
    // барабанчики поправок и кольца крепления
    add(sc, new THREE.CylinderGeometry(0.0085, 0.0085, 0.018, 10), body, 0, 0.018, -0.06);
    add(sc, new THREE.CylinderGeometry(0.0085, 0.0085, 0.018, 10), body, 0.018, 0, -0.06, 0, 0, Math.PI / 2);
    for (const z of [0.0, -0.12]) {
      add(sc, zCyl(0.0155, 0.0155, z + 0.009, z - 0.009, 12), steel);
      add(sc, new THREE.BoxGeometry(0.014, sy - BORE_Y - 0.012, 0.016), steel, 0, -(sy - BORE_Y) / 2, z);
    }
    g.add(sc);
    eye = new THREE.Vector3(0, sy, 0.21);
  }
  if (gold) {
    // гравировка: золотые накладки на коробке
    add(g, new THREE.BoxGeometry(0.0362, 0.014, 0.07), steelMat('#d9b25a', 0.3), 0, BORE_Y - 0.002, -0.02);
  }
  g.traverse((o) => o.isMesh && (o.frustumCulled = false));
  return { group: g, bolt, handle, muzzle: new THREE.Vector3(0, BORE_Y, bl), eye, scope: r.scope ? r.zoom : 0, grip: new THREE.Vector3(0, -0.012, 0.045), fore: new THREE.Vector3(0, -0.012, -0.27), def: r };
}

/** Бинокль: два ствола, мостик, окуляры. Оси: объективы смотрят в −Z; начало координат — между стволами. */
export function buildBino(id) {
  const o = byId(OPTICS, id);
  const g = new THREE.Group();
  const k = 0.86 + OPTICS.indexOf(o) * 0.07;
  const body = plainMat(o.id === 'bino4' ? '#2c3a2c' : o.id === 'bino3' ? '#3a3026' : '#1f2125', 0.78);
  const trim = steelMat('#3c4046', 0.4);
  for (const s of [-1, 1]) {
    const b = new THREE.Group();
    b.position.x = s * 0.034 * k;
    add(b, zCyl(0.019 * k, 0.025 * k, 0.035, -0.07 * k, 16), body);
    add(b, zCyl(0.026 * k, 0.026 * k, -0.07 * k, -0.092 * k, 16), trim);
    add(b, zCyl(0.016 * k, 0.019 * k, 0.062, 0.035, 14), body);
    add(b, zCyl(0.0185 * k, 0.0185 * k, 0.08, 0.062, 14), plainMat('#0c0c0d', 0.95));
    add(b, new THREE.CircleGeometry(0.0225 * k, 18), GLASS, 0, 0, -0.0915 * k, 0, Math.PI, 0);
    add(b, new THREE.CircleGeometry(0.0125 * k, 12), GLASS, 0, 0, 0.0805);
    g.add(b);
  }
  // мостик и колёсико фокуса
  add(g, new THREE.BoxGeometry(0.05 * k, 0.014, 0.03), body, 0, 0.006, 0.0);
  add(g, new THREE.CylinderGeometry(0.0095, 0.0095, 0.022, 12), trim, 0, 0.014, 0.012, 0, 0, Math.PI / 2);
  g.traverse((m) => m.isMesh && (m.frustumCulled = false));
  return { group: g, def: o };
}

/** Манок: труба (берёста, рог, кедр). Оси: раструб смотрит в −Z, мундштук у начала координат. */
export function buildCall(id) {
  const c = byId(CALLS, id);
  const g = new THREE.Group();
  const i = CALLS.indexOf(c);
  const col = ['#d9c7a0', '#5b4634', '#8a4f2a'][i] || '#d9c7a0';
  const mat = i === 0 ? plainMat(col, 0.85) : woodMat(col);
  const len = [0.34, 0.4, 0.46][i] || 0.34;
  const tubeG = zLoft([[0.0, 0.0085, 0.0085], [-0.03, 0.0105, 0.0105], [-len * 0.6, 0.02, 0.02], [-len * 0.92, 0.036, 0.036], [-len, 0.044, 0.044]], 16, 2);
  add(g, tubeG, mat);
  // раструб внутри тёмный
  add(g, new THREE.CircleGeometry(0.041, 16), plainMat('#1a1410', 1), 0, 0, -len + 0.002, 0, Math.PI, 0);
  // обмотка: кожаные ремешки (у берестяного — берёзовые перехваты)
  const band = plainMat(i === 0 ? '#3a2c22' : i === 1 ? '#c8b48a' : '#d9b25a', i === 2 ? 0.35 : 0.8, i === 2 ? 0.8 : 0);
  for (const t of [0.18, 0.5, 0.8]) {
    const z = -len * t;
    const r = 0.0085 + (0.044 - 0.0085) * Math.pow(t, 1.6) + 0.0012;
    add(g, zCyl(r, r * 1.04, z + 0.006, z - 0.006, 14), band);
  }
  add(g, zCyl(0.0062, 0.0085, 0.018, 0, 10), plainMat('#2a211b', 0.6));
  g.traverse((m) => m.isMesh && (m.frustumCulled = false));
  return { group: g, len, def: c };
}

/** Рюкзак на спину героя (видят друзья): мешок, клапан, скатка, лямки. Оси: спина героя — −Z от рюкзака. */
export function buildPack(id) {
  const p = byId(PACKS, id);
  const g = new THREE.Group();
  const i = PACKS.indexOf(p);
  const k = 1 + i * 0.12;
  const cloth = plainMat(['#8a6b3f', '#5f6b3a', '#6a4a3a', '#4c5b66'][i] || '#8a6b3f', 0.95);
  const leather = plainMat('#4a3324', 0.8);
  const bag = loft([[0, 0.15 * k, 0.085 * k], [0.06, 0.17 * k, 0.105 * k], [0.3 * k, 0.165 * k, 0.11 * k], [0.4 * k, 0.13 * k, 0.085 * k], [0.43 * k, 0.07 * k, 0.05 * k]], 16, 3);
  add(g, bag, cloth, 0, 0, 0.11 * k);
  // клапан с ремнями
  add(g, loft([[0, 0.168 * k, 0.112 * k], [0.09 * k, 0.15 * k, 0.1 * k]], 14, 3, false), leather, 0, 0.32 * k, 0.112 * k);
  for (const s of [-1, 1]) add(g, new THREE.BoxGeometry(0.022, 0.2 * k, 0.008), leather, s * 0.07 * k, 0.25 * k, 0.222 * k);
  // скатка сверху
  const roll = new THREE.CylinderGeometry(0.058 * k, 0.058 * k, 0.36 * k, 12);
  add(g, roll, plainMat(['#b9a886', '#7d8a55', '#a3553a', '#c9c2ad'][i] || '#b9a886', 0.95), 0, 0.47 * k, 0.1 * k, 0, 0, Math.PI / 2);
  for (const s of [-1, 1]) add(g, new THREE.TorusGeometry(0.06 * k, 0.006, 5, 12), leather, s * 0.11 * k, 0.47 * k, 0.1 * k, 0, Math.PI / 2, 0);
  // боковой карман
  add(g, loft([[0, 0.05 * k, 0.04 * k], [0.14 * k, 0.05 * k, 0.04 * k], [0.17 * k, 0.03 * k, 0.025 * k]], 10, 3), cloth, 0.17 * k, 0.04, 0.11 * k);
  g.traverse((m) => {
    if (m.isMesh) m.castShadow = true;
  });
  return { group: g, def: p };
}
