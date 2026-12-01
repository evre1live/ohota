// Шкура зверя. Модели набора (Quaternius, CC0) — гранёные, из 4–7 одноцветных частей, рога оленя — отдельная жёсткая
// деталь на кости головы. Здесь из шаблона модели для каждого вида собирается ОДНА сетка со скелетом:
//  · нормали сглажены (кроме острых рёбер) — зверь перестаёт быть «бумажным»;
//  · окрас написан по вершинам: тёмная грива и ноги, светлое «зеркало», тёмный хребет, светлое брюхо, белые концы
//    рогов — вместо трёх-четырёх плоских заливок;
//  · рога привязаны к кости головы и входят в ту же сетку.
// Один зверь — один вызов отрисовки вместо 4–7 (на стадо в кадре — до сотни вызовов меньше), один материал на всех.
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { addRim } from './hero.js';

const C = (hex) => new THREE.Color(hex); // цвет записан как на экране (sRGB), в расчёт идёт линейный
const sm = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const _c = new THREE.Color();
const mix = (out, col, k) => out.lerp(col, Math.min(1, Math.max(0, k)));

// Палитры. u — вдоль тела (0 — хвост, 1 — нос), v — высота (0 — копыта, 1 — макушка без рогов), s — от оси в бок (0…1).
// part: fur — шерсть, light — светлая шерсть модели (брюхо, горло, изнанка ног), dark — нос и уши, hoof, horn, eye, white.
const PAL = {
  maral: { body: C('#a8794a'), back: C('#7d5632'), mane: C('#4a2f1c'), leg: C('#3f2a1b'), belly: C('#5a3d26'), rump: C('#e3c89a'), horn: C('#6b4a2c'), tip: C('#e9dcc0'), muzzle: C('#2a1c14') },
  maralka: { body: C('#b98a58'), back: C('#8c6238'), mane: C('#7a5330'), leg: C('#5c3f27'), belly: C('#d9bd92'), rump: C('#ecd7ae'), muzzle: C('#2e1f16') },
  roe: { body: C('#b8743a'), back: C('#93582a'), mane: C('#a86a36'), leg: C('#9a6234'), belly: C('#e2c7a0'), rump: C('#f6efe2'), muzzle: C('#1e1612') },
  king: { body: C('#ead9b8'), back: C('#cdb489'), mane: C('#b9966a'), leg: C('#a98a66'), belly: C('#f3e8d0'), rump: C('#fff8e8'), horn: C('#b8862c'), tip: C('#ffe9a8'), muzzle: C('#3a2a1e') }
};
const BLACK = C('#0d0b0a');
const HOOF = C('#1c1512');
const WHITE = C('#e9e4dc');

/** Окрас оленьих (марал, маралуха, косуля, Царь-марал). */
function paintDeer(P, out, u, v, s, part, src) {
  if (part === 'eye') return out.copy(BLACK);
  if (part === 'white') return out.copy(WHITE);
  if (part === 'hoof') return out.copy(HOOF);
  if (part === 'horn') {
    // рога темнее у розетки, к концам отростков светлеют (v здесь — высота от основания рогов)
    out.copy(P.horn || HOOF);
    return mix(out, P.tip || WHITE, sm(0.55, 1, v) * 0.9);
  }
  if (part === 'dark') return out.copy(P.muzzle);
  // шерсть: бока — основной тон, хребет темнее
  out.copy(P.body);
  mix(out, P.back, sm(0.62, 0.8, v) * sm(0.1, 0.3, u) * (1 - sm(0.72, 0.9, u)) * 0.85);
  // светлая шерсть модели: брюхо, горло, изнанка ног
  if (part === 'light') mix(out, P.belly, 0.85);
  // ноги темнеют к копытам
  mix(out, P.leg, (1 - sm(0.12, 0.44, v)) * 0.92);
  // шея и голова — грива
  mix(out, P.mane, sm(0.5, 0.8, u + (v - 0.6) * 0.25) * sm(0.36, 0.56, v) * (part === 'light' ? 0.6 : 1));
  // «зеркало» — светлое пятно вокруг хвоста
  mix(out, P.rump, (1 - sm(0.035, 0.15, u)) * sm(0.46, 0.58, v) * (1 - sm(0.8, 0.95, v)));
  // морда темнее к носу
  mix(out, P.muzzle, sm(0.93, 1.0, u) * 0.6);
  return out;
}
/** Лисица и волк: цвета модели остаются, добавляются переходы — тёмный хребет, светлый низ, тёмные «чулки». */
function paintPred(out, u, v, s, part, src, sp) {
  out.copy(src);
  if (part === 'eye' || part === 'dark') return out;
  const back = sm(0.6, 0.85, v) * sm(0.12, 0.3, u) * (1 - sm(0.8, 0.95, u));
  // У волка «светлая» часть модели — это почти вся шкура (бока, шея, ноги), а основная, вдвое темнее, — хребет и
  // голова. Сглаженный, он выходил почти чёрным; при общем ×1,7 — кремовым, полярным. Хребет светлее, бока темнее.
  if (sp === 'wolf') out.multiplyScalar(part === 'light' ? 0.78 : 1.12);
  out.multiplyScalar(1 - back * (sp === 'wolf' ? 0.5 : 0.24)); // тёмный «чепрак» по хребту
  if (part === 'fur') out.multiplyScalar(1 + (1 - sm(0.2, 0.55, v)) * (sp === 'wolf' ? 0.3 : 0.0)); // у волка ноги светлее
  if (sp === 'fox') {
    // рыжий теплее на боках, кончик хвоста белый
    mix(out, WHITE, (1 - sm(0.02, 0.1, u)) * 0.9);
    if (part === 'fur') out.multiply(_c.setRGB(1.12, 0.98, 0.86));
  } else out.multiply(_c.setRGB(1.04, 0.98, 0.9)); // серо-бурый, а не синеватый
  return out;
}
const PART = [
  [/^Material\.011$|eye_black|eyes_black|^black$/i, 'eye'],
  [/eye_white/i, 'white'],
  [/hoov/i, 'hoof'],
  [/^Material\.010$|main_dark|nose|grey/i, 'dark'],
  [/^Material\.003$|light/i, 'light']
];
const partOf = (name, rigid) => {
  if (rigid) return 'horn';
  if (/^Material\.001$/.test(name)) return 'hoof'; // у оленя копыта и рога — один материал; рога — жёсткая деталь
  for (const [re, p] of PART) if (re.test(name)) return p;
  return 'fur';
};

const geos = new Map(); // вид → геометрия шкуры
const _v = new THREE.Vector3();
const _m = new THREE.Matrix4();
/**
 * Геометрия шкуры для вида sp по шаблону модели (сцена после загрузчика, в исходной стойке).
 * Скелет у копии зверя свой; геометрия — общая на вид.
 */
export function coatGeometry(sp, tpl) {
  if (geos.has(sp)) return geos.get(sp);
  const scene = tpl.scene;
  scene.updateMatrixWorld(true);
  const skinned = [], rigid = [];
  scene.traverse((o) => o.isSkinnedMesh ? skinned.push(o) : o.isMesh && rigid.push(o));
  const base = skinned[0];
  const bones = base.skeleton.bones;
  const P = [], R = [], COL = [], SI = [], SW = [], KIND = [], SRC = []; // место в стойке привязки, место в мире, …
  const add = (mesh, isRigid) => {
    const g = mesh.geometry;
    const pos = g.attributes.position, idx = g.index;
    const part = partOf(mesh.material.name || '', isRigid);
    let toBind = null, bone = 0;
    if (isRigid) {
      // жёсткая деталь на кости: вершины переводим в стойку привязки основной сетки и целиком отдаём этой кости
      let b = mesh.parent;
      while (b && !b.isBone) b = b.parent;
      bone = Math.max(0, bones.indexOf(b));
      toBind = new THREE.Matrix4().copy(base.matrixWorld).multiply(base.bindMatrixInverse).multiply(bones[bone].matrixWorld).multiply(base.skeleton.boneInverses[bone]).multiply(base.bindMatrix).invert();
    }
    const n = idx ? idx.count : pos.count;
    const si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
    for (let k = 0; k < n; k++) {
      const i = idx ? idx.getX(k) : k;
      if (isRigid) {
        _v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
        R.push(_v.x, _v.y, _v.z);
        _v.applyMatrix4(toBind);
        P.push(_v.x, _v.y, _v.z);
        SI.push(bone, 0, 0, 0);
        SW.push(1, 0, 0, 0);
      } else {
        _v.fromBufferAttribute(pos, i);
        P.push(_v.x, _v.y, _v.z);
        mesh.getVertexPosition(i, _v).applyMatrix4(mesh.matrixWorld);
        R.push(_v.x, _v.y, _v.z);
        SI.push(si.getX(i), si.getY(i), si.getZ(i), si.getW(i));
        SW.push(sw.getX(i), sw.getY(i), sw.getZ(i), sw.getW(i));
      }
      KIND.push(part);
      SRC.push(mesh.material.color);
    }
  };
  for (const m of skinned) add(m, false);
  for (const m of rigid) add(m, true);
  const N = KIND.length;
  // границы тела (без рогов) и рогов — в мире, по исходной стойке
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], hlo = [1e9, 1e9, 1e9], hhi = [-1e9, -1e9, -1e9];
  for (let i = 0; i < N; i++) {
    const a = KIND[i] === 'horn' ? [hlo, hhi] : [lo, hi];
    for (let k = 0; k < 3; k++) {
      a[0][k] = Math.min(a[0][k], R[i * 3 + k]);
      a[1][k] = Math.max(a[1][k], R[i * 3 + k]);
    }
  }
  const col = new THREE.Color();
  const pal = PAL[sp];
  for (let i = 0; i < N; i++) {
    const part = KIND[i];
    const x = R[i * 3], y = R[i * 3 + 1], z = R[i * 3 + 2];
    const u = (z - lo[2]) / (hi[2] - lo[2]);
    const v = part === 'horn' ? (y - hlo[1]) / Math.max(1e-6, hhi[1] - hlo[1]) : (y - lo[1]) / (hi[1] - lo[1]);
    const s = Math.abs(x) / Math.max(1e-6, hi[0]);
    if (pal) paintDeer(pal, col, u, v, s, part, SRC[i]);
    else paintPred(col, u, v, s, part, SRC[i], sp);
    COL.push(col.r, col.g, col.b);
  }
  // Нормали: у каждой вершины складываются нормали всех граней, сходящихся в этой точке, кроме тех, что отвёрнуты
  // от её собственной грани круче чем на 62° (острые рёбра — копыта, уши, концы рогов — остаются острыми).
  const NORM = new Float32Array(N * 3);
  const faceN = new Float32Array((N / 3) * 3), faceA = new Float32Array(N / 3);
  const at = new Map();
  const key = (i) => Math.round(P[i * 3] * 4000) + ',' + Math.round(P[i * 3 + 1] * 4000) + ',' + Math.round(P[i * 3 + 2] * 4000);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let f = 0; f < N / 3; f++) {
    a.fromArray(P, f * 9);
    b.fromArray(P, f * 9 + 3);
    c.fromArray(P, f * 9 + 6);
    b.sub(a);
    c.sub(a);
    b.cross(c);
    const area = b.length();
    faceA[f] = area;
    if (area > 0) b.multiplyScalar(1 / area);
    faceN[f * 3] = b.x;
    faceN[f * 3 + 1] = b.y;
    faceN[f * 3 + 2] = b.z;
    for (let k = 0; k < 3; k++) {
      const q = key(f * 3 + k);
      let l = at.get(q);
      if (!l) at.set(q, (l = []));
      l.push(f);
    }
  }
  const COS = Math.cos((62 * Math.PI) / 180);
  for (let i = 0; i < N; i++) {
    const f = (i / 3) | 0;
    const nx = faceN[f * 3], ny = faceN[f * 3 + 1], nz = faceN[f * 3 + 2];
    let sx = 0, sy = 0, sz = 0;
    for (const g of at.get(key(i))) {
      const gx = faceN[g * 3], gy = faceN[g * 3 + 1], gz = faceN[g * 3 + 2];
      if (gx * nx + gy * ny + gz * nz < COS) continue;
      sx += gx * faceA[g];
      sy += gy * faceA[g];
      sz += gz * faceA[g];
    }
    const l = Math.hypot(sx, sy, sz) || 1;
    NORM[i * 3] = sx / l;
    NORM[i * 3 + 1] = sy / l;
    NORM[i * 3 + 2] = sz / l;
  }
  let geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(NORM, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(COL, 3));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(SI, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(SW, 4));
  geo = mergeVertices(geo, 1e-4); // одинаковые вершины соседних граней — в одну: скелету считать впятеро меньше
  geo.computeBoundingSphere();
  geo.userData.coat = { sp, parts: skinned.length + rigid.length, tris: N / 3, verts: geo.attributes.position.count };
  geos.set(sp, geo);
  return geo;
}

// «Мех»: мелкая рябь тона по шкуре (в стойке привязки — рисунок не плывёт при движении) и мягкий свет по краям.
let coatMat = null;
/** Материал шкуры — один на всех зверей; цвет приходит по вершинам. */
export function coatMaterial() {
  if (coatMat) return coatMat;
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0 });
  m.name = 'coat';
  m.onBeforeCompile = (sh) => {
    addRim(sh);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFur;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFur = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vFur;
float furH(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float furN(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(furH(i), furH(i + vec3(1,0,0)), f.x), mix(furH(i + vec3(0,1,0)), furH(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(furH(i + vec3(0,0,1)), furH(i + vec3(1,0,1)), f.x), mix(furH(i + vec3(0,1,1)), furH(i + vec3(1,1,1)), f.x), f.y), f.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{ // шерсть: крупные пятна тона и мелкие штрихи вдоль тела
  float fur = furN(vFur * vec3(26.0, 26.0, 9.0)) * 0.6 + furN(vFur * vec3(90.0, 90.0, 22.0)) * 0.4;
  diffuseColor.rgb *= 0.86 + 0.28 * fur;
}`)
      .replace('#include <opaque_fragment>', `{ // мягкий свет по краю силуэта — шерсть «светится» против неба
  float fz = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 2.4);
  outgoingLight += diffuseColor.rgb * uRimCol * fz * 0.55;
}
#include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'coat';
  coatMat = m;
  return m;
}

/** Копию модели (cloneSkinned) превратить в зверя с одной сеткой: вернуть её; прочие части убрать. */
export function dressBeast(o, sp, tpl) {
  const all = [];
  o.traverse((c) => c.isMesh && all.push(c));
  const main = all.find((c) => c.isSkinnedMesh);
  for (const c of all) if (c !== main) c.parent.remove(c);
  // звери, собранные кодом (tools/beasts.mjs: заяц, глухарь), приходят уже одной сеткой с окрасом по вершинам
  if (!(tpl.info && tpl.info.baked)) main.geometry = coatGeometry(sp, tpl);
  main.material = coatMaterial();
  return main;
}
