// Шкура зверя. Все звери — модели Tripo (tools/beasts-tripo.mjs): одна сетка со скелетом, окрас базовой текстуры
// перенесён в цвет вершин. Здесь — общий материал шкуры (один на всех зверей: один вызов отрисовки на зверя, ни
// одного нового шейдера) и особый окрас Царь-марала: та же модель марала, но светлая, с золотыми рогами.
import * as THREE from 'three';
import { addRim } from './hero.js';

const C = (hex) => new THREE.Color(hex); // цвет записан как на экране (sRGB), в расчёт идёт линейный
const sm = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const _c = new THREE.Color();

const geos = new Map(); // копии сеток с особым окрасом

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

// Царь-марал — та же модель марала, но шкура светлая, почти белая, а рога золотистые: окрас по вершинам
// пересчитывается один раз (своя копия сетки, у простого марала — прежняя).
const GOLD_FUR = C('#eadbbd'), GOLD_HORN = C('#c8973a'), GOLD_TIP = C('#ffe7a0');
function kingGeometry(src) {
  if (geos.has('king:' + src.uuid)) return geos.get('king:' + src.uuid);
  const geo = src.clone();
  const pos = geo.attributes.position, col = geo.attributes.color;
  if (!geo.boundingBox) geo.computeBoundingBox();
  const lo = geo.boundingBox.min.y, hi = geo.boundingBox.max.y;
  const c = new THREE.Color();
  for (let i = 0; i < col.count; i++) {
    c.setRGB(col.getX(i), col.getY(i), col.getZ(i));
    const lum = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
    if (lum < 0.02) continue; // глаза, нос, копыта — как были
    const v = (pos.getY(i) - lo) / (hi - lo);
    const horn = sm(0.72, 0.8, v);
    const fur = _c.copy(GOLD_FUR).multiplyScalar(0.7 + 0.6 * Math.min(1, lum / 0.25)); // тень шерсти сохраняется
    c.lerp(fur, 0.78 * (1 - horn));
    c.lerp(_c.copy(GOLD_HORN).lerp(GOLD_TIP, sm(0.82, 0.98, v)), 0.85 * horn);
    col.setXYZ(i, c.r, c.g, c.b);
  }
  col.needsUpdate = true;
  geos.set('king:' + src.uuid, geo);
  return geo;
}

/** Копию модели (cloneSkinned) превратить в зверя с одной сеткой: вернуть её; прочие части убрать. */
export function dressBeast(o, sp, tpl) {
  const all = [];
  o.traverse((c) => c.isMesh && all.push(c));
  const main = all.find((c) => c.isSkinnedMesh);
  for (const c of all) if (c !== main) c.parent.remove(c);
  if (sp === 'king') main.geometry = kingGeometry(main.geometry);
  main.material = coatMaterial();
  return main;
}
