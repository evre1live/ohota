// Значки: маленький отдельный рендерер рисует 3D-модель в картинку — карабины, бинокли, манки, рюкзаки, звери,
// портреты героев. Остальное (патроны, мелочи) — рисованные значки.
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { heroes, heroOf, heroTemplate, loadHero } from './hero.js';
import { Character } from './character.js';
import { buildRifle, buildBino, buildCall, buildPack } from './guns.js';
import { loadTemplate, coatMaterial } from './animals.js';
import { ITEMS, ANIMAL_BY_ID } from '../shared/data.js';

const SIZE = 384;
let renderer = null;
let scene = null;
const ortho = new THREE.OrthographicCamera(-0.6, 0.6, 0.6, -0.6, 0.01, 40);
const persp = new THREE.PerspectiveCamera(26, 1, 0.02, 20);
const cache = new Map();
const box = new THREE.Box3();
const v = new THREE.Vector3();
const sz = new THREE.Vector3();
export const iconHooks = { ready: () => {} }; // значок зверя дорисовался (модель загрузилась) — перерисовать экран

function setup() {
  if (renderer) return;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(SIZE, SIZE, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0x000000, 0);
  scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight('#fff6e0', '#6f7f6a', 2.1));
  const key = new THREE.DirectionalLight('#fff0d8', 3.2);
  key.position.set(-1.2, 2, 2.4);
  scene.add(key);
  const rim = new THREE.DirectionalLight('#ffd9a0', 1.5);
  rim.position.set(2, 1, -2);
  scene.add(rim);
}
let crop = null;
/** Снимок: рисуем и обрезаем по содержимому (с небольшим полем) — значок занимает всю картинку. */
function shoot(obj, cam, tight = true) {
  scene.add(obj);
  renderer.render(scene, cam);
  scene.remove(obj);
  if (!tight) return renderer.domElement.toDataURL('image/png');
  crop = crop || document.createElement('canvas');
  crop.width = crop.height = SIZE;
  const g = crop.getContext('2d', { willReadFrequently: true });
  g.clearRect(0, 0, SIZE, SIZE);
  g.drawImage(renderer.domElement, 0, 0);
  const d = g.getImageData(0, 0, SIZE, SIZE).data;
  let x0 = SIZE, y0 = SIZE, x1 = -1, y1 = -1;
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++)
      if (d[(y * SIZE + x) * 4 + 3] > 12) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  if (x1 < 0) return renderer.domElement.toDataURL('image/png');
  const pad = 4;
  x0 = Math.max(0, x0 - pad);
  y0 = Math.max(0, y0 - pad);
  x1 = Math.min(SIZE - 1, x1 + pad);
  y1 = Math.min(SIZE - 1, y1 + pad);
  const out = document.createElement('canvas');
  out.width = x1 - x0 + 1;
  out.height = y1 - y0 + 1;
  out.getContext('2d').drawImage(crop, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
  return out.toDataURL('image/png');
}
function frame(obj, pad = 1.1) {
  box.setFromObject(obj);
  box.getCenter(v);
  box.getSize(sz);
  const h = (Math.max(sz.x, sz.y) / 2) * pad || 0.5;
  ortho.left = -h;
  ortho.right = h;
  ortho.top = h;
  ortho.bottom = -h;
  ortho.position.set(v.x, v.y, v.z + 12);
  ortho.lookAt(v);
  ortho.updateProjectionMatrix();
  return ortho;
}
const BLANK = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw=='; // прозрачная точка
const S = (d, extra = '') => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none" stroke="#f3eccf" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"${extra}>${d}</svg>`)}`;
// рисованные значки мелочей
const DRAWN = {
  ammo: S('<path d="M14 50V28c0-8 3-14 6-18 3 4 6 10 6 18v22zM32 50V28c0-8 3-14 6-18 3 4 6 10 6 18v22zM14 42h12M32 42h12" fill="#d8a640" stroke="#5a3d12"/><path d="M48 52V36c0-6 2-10 4-13 2 3 4 7 4 13v16z" fill="#d8a640" stroke="#5a3d12"/>'),
  boots: S('<path d="M22 8h16v26l14 8c4 2 4 10 0 10H18c-3 0-4-2-4-5V34l8-4z" fill="#8a5a33" stroke="#3a2412"/><path d="M14 46h40" stroke="#3a2412"/>'),
  scent: S('<path d="M24 22h16v6l6 10v14c0 3-2 4-5 4H23c-3 0-5-1-5-4V38l6-10z" fill="#5f8a3a" stroke="#22331a"/><path d="M26 14h12v8H26z" fill="#c9b48a" stroke="#3a2412"/><path d="M26 40c4-4 8-4 12 0" stroke="#f3eccf"/>'),
  cloak: S('<path d="M32 8c6 0 10 4 10 10l10 34H12l10-34c0-6 4-10 10-10z" fill="#b5732a" stroke="#3a2412"/><path d="M24 30l6 4-4 6 8 4M40 28l-4 6 6 4" stroke="#6d8a2a"/>'),
  knife: S('<path d="M10 54l8-8 26-30c4-4 10-6 12-6 0 4-2 10-6 14L22 50z" fill="#d5dbe0" stroke="#30363c"/><path d="M10 54l8-8 6 6-8 8z" fill="#7c4a2a" stroke="#3a2412"/>'),
  lamp: S('<circle cx="32" cy="30" r="13" fill="#ffe08a" stroke="#5a4a12"/><path d="M12 30h7M45 30h7M20 46h24M32 6v6M16 14l5 5M48 14l-5 5" stroke="#f3eccf"/>')
};

/** Значок предмета снаряжения. */
export function itemIcon(id) {
  if (DRAWN[id]) return DRAWN[id];
  if (cache.has(id)) return cache.get(id);
  const it = ITEMS[id];
  if (!it) return BLANK;
  setup();
  const g = new THREE.Group();
  if (it.cat === 'rifle') {
    const m = buildRifle(id).group;
    m.rotation.set(0, -Math.PI / 2, 0); // стволом вправо
    g.add(m);
    g.rotation.set(0.1, 0.3, 0.3);
  } else if (it.cat === 'optic') {
    const m = buildBino(id).group;
    m.rotation.set(-0.5, 0, 0);
    g.add(m);
    g.rotation.set(0.5, -0.5, 0);
  } else if (it.cat === 'call') {
    const m = buildCall(id).group;
    m.rotation.set(0, -Math.PI / 2, 0);
    g.add(m);
    g.rotation.set(0.25, 0.5, 0.42);
  } else if (it.cat === 'pack') {
    g.add(buildPack(id).group);
    g.rotation.set(0.12, -0.55, 0);
  } else return BLANK;
  const url = shoot(g, frame(g, 1.08));
  cache.set(id, url);
  return url;
}
/** Значок зверя: модель сбоку. Пока модель грузится — пусто; загрузится — iconHooks.ready(). */
export function animalIcon(sp) {
  const key = 'a:' + sp;
  if (cache.has(key)) return cache.get(key);
  const a = ANIMAL_BY_ID[sp];
  if (!a) return BLANK;
  cache.set(key, BLANK);
  loadTemplate(a.model).then((tpl) => {
    setup();
    const o = cloneSkinned(tpl.scene);
    o.traverse((c) => c.isMesh && ((c.material = coatMaterial(sp, c.material)), (c.frustumCulled = false)));
    const g = new THREE.Group();
    g.add(o);
    g.rotation.set(0.06, -Math.PI / 2 + 0.42, 0); // головой вправо, чуть к зрителю
    g.updateMatrixWorld(true);
    cache.set(key, shoot(g, frame(g, 1.06)));
    iconHooks.ready();
  }, () => {});
  return BLANK;
}
/** Портрет героя: для списка отряда и выбора героя. */
export function faceIcon(look) {
  const id = heroOf(look);
  const info = heroes.byId.get(id);
  if (info && info.face) return info.face;
  if (id && !heroTemplate(id)) {
    loadHero(id).catch(() => {});
    return BLANK;
  }
  if (!id && !heroes.ready) return BLANK;
  const key = 'p:' + id;
  if (cache.has(key)) return cache.get(key);
  const url = faceShot(look);
  cache.set(key, url);
  return url;
}
/** Снимок лица с модели (герой должен быть загружен). */
export function faceShot(look) {
  setup();
  const c = new Character(look);
  c.update(0.016, { mode: 'idle', snap: true });
  c.group.rotation.y = -0.22;
  const head = c.hero ? c.hero.tpl.at.head.y * c.look.height + 0.115 : (0.84 + 0.505 + 0.18) * c.look.height;
  persp.position.set(0, head + 0.04, 1.42);
  persp.lookAt(0, head + 0.035, 0);
  const url = shoot(c.group, persp, false);
  c.dispose();
  return url;
}
/** Снимок произвольной модели — для проверок. */
export function modelShot(obj, rot = [0, 0, 0]) {
  setup();
  const g = new THREE.Group();
  g.add(obj);
  g.rotation.set(rot[0], rot[1], rot[2]);
  return shoot(g, frame(g, 1.06));
}
