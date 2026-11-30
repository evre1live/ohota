// Готовые модели локации (Tripo): деревья, пальмы, кусты, камни и скалы, маяк, затонувший корабль, хижина,
// будка проката, фонарные столбы, скамейки, кранцы, указатель, чайки, костёр.
//
// Мир по-прежнему собирается кодом (scenery.js, places.js) — это запасной вид: он виден, пока модели грузятся,
// и в пробной версии одним файлом. Процедурный мир оставляет здесь записи «что где стоит» (ENV), а когда
// модели загрузились, они встают на те же места, и процедурные двойники убираются.
import * as THREE from 'three';
import { loadManifest } from './hero.js';
import { modelInfo, loadModel, spawn } from './models.js';
import { Scatter, spot01 } from './scatter.js';
import { patchModel } from './surface.js';
import { small } from './smalls.js';
import { canvasTex, isTouch, TAU } from './util.js';
import { BOXES, CIRCLES, DECK_Y, groundH, HAS, deckAt, BACKWATER } from './terrain.js';
import { kitSwap, splitItems, fitItems, kitSingle, kitLook } from './kit.js';
import { stoneLook } from './stone.js';
import { LOC_ID } from './loc/id.js';

/** Что процедурный мир сообщает о себе. */
export const ENV = {
  // деревья и кусты: { x, y, z, s — высота (у куста — ширина) в метрах, ry }
  flora: { 'env-pine': [], 'env-oak': [], 'env-birch': [], 'env-bush': [], 'env-palm': [] },
  // камни: { x, y — низ, z, w, h, d — размеры, ry, tilt }
  rocks: { 'env-rock1': [], 'env-rock2': [], 'env-rock3': [], 'env-cliff1': [], 'env-cliff2': [] },
  // процедурные меши, которые убираются, когда встают модели
  fallback: { trees: [], palms: [], rocks: [], arch: [], piles: [], lighthouse: [], cottage: [], wreck: [], hut: [], campfire: [], lamps: [], bench: [], sign: [] },
  lamps: [], // фонарные столбы: { x, y, z, side, glass, light }
  docks: [], // сваи причалов: { x, y — низ модели, z, s — высота, ry, rz }
  piles: [], // верхушки высоких свай — на них садятся чайки: [x, y, z]
  // скальные выходы и мелочь природы по рельефу (decor.js): { id, x, y — низ, z, s | w, h, d?, ry, rx?, rz?, crag? }
  decor: [],
  // одиночные модели: { id, key?, x, y, z, s, ry, rx?, rz?, block?, fire?, gain? — во сколько раз высветлить,
  //   lit? — { color, k }: ночью загораются окна (карта свечения модели), glows? — тёплые ореолы: [x, y, z в долях модели, поперечник в метрах],
  //   fit? — [ширина, высота, глубина] в метрах: модель растягивается под них, rock? — скала: вблизи поверх текстуры мелкий рисунок камня }
  singles: [],
  lighthouse: null, // { x, y, z, beam, face }
  signBlock: null
};

const state = { trees: false, palms: false, rocks: false, cliffs: 0, crags: 0, decor: 0, arch: false, piles: 0, singles: 0, lamps: 0, gulls: 0, lighthouse: false, cottage: false, kiosk: false };
/** Для проверок: что уже заменено готовыми моделями; lit — сколько материалов с окнами, которые загораются ночью, glowing — как ярко они горят сейчас. */
export const envState = () => ({ ...state, lit: lits.length, glowing: lits.reduce((m, l) => Math.max(m, l.m.emissiveIntensity), 0) });

const GREY = (k) => ({ r: k, g: k, b: k });
// как рисуются копии камней: rock — вблизи поверх текстуры мелкий рисунок камня (surface.js)
const ROCK_OPT = {
  'env-rock1': { cell: 104, near: 16, vary: 0.3, tint: GREY(1.25), rock: true },
  'env-rock2': { cell: 400, near: 1e5, vary: 0.2, tint: GREY(1.45), rock: true },
  'env-rock3': { cell: 400, near: 1e5, vary: 0.2, tint: GREY(1.42), rock: true },
  // утёсы закрывают все крутые склоны долины (их больше тысячи), а подробная модель — пять тысяч треугольников:
  // подробны только те, что в нескольких шагах
  'env-cliff1': { cell: 200, near: 12, far: 480, vary: 0.25, tint: GREY(1.0), rock: true },
  'env-cliff2': { cell: 200, near: 12, far: 480, vary: 0.25, tint: GREY(1.15), rock: true }
};
// россыпь по рельефу (decor.js): глыбы на склонах — подробные издалека (их видно с воды), мелочь — только рядом.
// Куски сетки крупные: моделей много, и с мелкими кусками вызовов отрисовки на «низком» становилось больше бюджета
// зелень базы — одним куском сетки на модель: клетка во всю локацию, сдвинутая на полклетки (см. shift в scatter.js)
const ONE = { cell: 8000, shift: 4000 };
const DECOR_OPT = {
  // камень: цвет и яркость — камень локации (stone.js)
  crag: { cell: 200, near: 9, far: 460, vary: 0.25, rock: true }, // подробная скала — пять тысяч треугольников: только та, у которой стоим
  'env-granite': { cell: 220, near: 11, far: 460, vary: 0.25, rock: true },
  'env-coral': { cell: 220, near: 60, vary: 0.2, rock: true },
  'env-shore': { cell: 220, near: 45, vary: 0.25, rock: true },
  // мелочь (minor): на «низком» её нет, как и пучков травы
  'env-pebbles': { far: 85, cell: 220, near: 28, vary: 0.25, shadow: false, minor: true },
  'env-grass': { far: 85, cell: 220, near: 26, vary: 0.35, tint: { r: 0.95, g: 1.05, b: 0.95 }, sat: 0.9, sway: 0.012, shadow: false, minor: true },
  'env-fern': { far: 85, cell: 220, near: 26, vary: 0.35, tint: { r: 0.9, g: 1.0, b: 0.92 }, sat: 0.9, sway: 0.01, shadow: false, minor: true },
  'env-reeds': { far: 85, cell: 220, near: 30, vary: 0.3, sat: 0.9, sway: 0.016, shadow: false, minor: true },
  'env-flowerbush': { far: 85, cell: 220, near: 30, vary: 0.3, tint: GREY(1.15), sway: 0.006, shadow: false, minor: true },
  // зелень у базы (этап 37): лёгкие модели наборов; качаются заметнее — они у самых ног
  ...Object.fromEntries(
    ['kit-tallgrass', 'kit-clover', 'kit-agave', 'kit-hosta', 'kit-primrose', 'kit-hedgef', 'kit-lavender', 'kit-drygrass', 'kit-oleander', 'kit-fern', 'kit-lupine', 'kit-lupinep', 'kit-yarrow', 'kit-reed', 'kit-rowan', 'kit-toadstool', 'kit-daisy', 'kit-bush1', 'kit-plant1', 'kit-bushf', 'kit-hibiscus', 'kit-jplant7', 'kit-heliconia', 'kit-bushl'].map((id) => [
      id,
      // near огромный — дальней копии нет: модели и так по сотне-другой треугольников, а вызовов отрисовки вдвое меньше
      // и в отражении воды их нет (слой 1) — мелочь на берегу в зеркале не разглядеть
      { ...ONE, cell: 96, shift: 0, far: 70, near: 1e5, vary: 0.35, sway: /grass|clover|poppy|lupine|lavender|daisy|fern/.test(id) ? 0.03 : 0.014, shadow: false, minor: true, layer: 1 }
    ])
  ),
  'kit-mushroom': { ...ONE, near: 1e5, vary: 0.2, shadow: false, minor: true, layer: 1 },
  // коряги и дерево-акцент у настила
  'kit-snag1': { ...ONE, near: 40, vary: 0.2, tint: { r: 1.5, g: 1.42, b: 1.3 }, sat: 0.5 },
  // мелкие камни, галька и рогоз у базы («~s» — своя россыпь той же модели): подробные — только в десятке метров,
  // без тени; галька — ещё и без отражения в воде
  'env-coral~s': { ...ONE, near: 15, vary: 0.2, rock: true, shadow: false },
  'env-rock1~s': { ...ONE, near: 15, vary: 0.25, rock: true, shadow: false },
  'env-pebbles~s': { ...ONE, near: 13, vary: 0.25, shadow: false, minor: true, layer: 1 },
  'env-reeds~s': { ...ONE, near: 16, vary: 0.3, sat: 0.9, sway: 0.016, shadow: false, minor: true }
};
const glows = []; // светящиеся пятна фонарей и маяка: { s, k, day }
const lits = []; // материалы с окнами, которые загораются ночью: { m, k }
/** Чайки на сваях: { o, ry, pile, ph, turn, fly } — scenery поднимает их в воздух, когда к ним подходят. */
export const PERCHED = [];
const gulls = PERCHED;
const waders = []; // цапли и пеликаны: { o, ry, ph, turn } — стоят на месте и иногда поворачиваются
const fires = []; // костёр и факелы: { glow, flames, pool, torch }
let night = 0;

// маленькая яркая сердцевина и широкий слабый ореол: с ровным пятном свет выглядит наклейкой
const glowTex = () =>
  canvasTex(64, 64, (g) => {
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,0.95)');
    gr.addColorStop(0.12, 'rgba(255,244,210,0.55)');
    gr.addColorStop(0.35, 'rgba(255,214,150,0.17)');
    gr.addColorStop(0.7, 'rgba(255,190,110,0.04)');
    gr.addColorStop(1, 'rgba(255,180,90,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 64, 64);
  });
// язык пламени: капля, светлая в середине и рыжая по краям (слоями — края выходят мягкими)
const flameTex = () =>
  canvasTex(64, 128, (g) => {
    const N = 7;
    for (let i = 0; i < N; i++) {
      const k = 1 - (i / N) * 0.72; // слой за слоем капля сжимается к основанию
      const a = 0.14 + (i / (N - 1)) * 0.76;
      g.fillStyle = `rgba(255,${Math.round(120 + (i / (N - 1)) * 125)},${Math.round(20 + (i / (N - 1)) * 150)},${a})`;
      g.beginPath();
      g.moveTo(32, 124 - 118 * k);
      g.bezierCurveTo(32 + 30 * k, 124 - 62 * k, 32 + 30 * k, 124, 32, 124);
      g.bezierCurveTo(32 - 30 * k, 124, 32 - 30 * k, 124 - 62 * k, 32, 124 - 118 * k);
      g.fill();
    }
  });
let _glow = null;
/**
 * Мягкое свечение в точке: ночью — свет фонаря, днём не видно. day — насколько оно заметно и днём (огонь костра).
 * pull — на сколько метров свечение выдвинуто к смотрящему: пятно висит перед фонарём, а не внутри него, иначе
 * стекло и решётка закрывают самую яркую его часть и фонарь выглядит погасшим.
 */
function glow(scene, x, y, z, size, color = '#ffc37a', day = 0, pull = 0) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: (_glow ||= glowTex()), color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  s.position.set(x, y, z);
  s.scale.setScalar(size);
  s.visible = false;
  scene.add(s);
  const rec = { s, k: 1, day, pull, home: pull ? new THREE.Vector3(x, y, z) : null };
  glows.push(rec);
  return rec;
}
/** Свечение фонаря для локаций со своими огнями (хижина на сваях, фонари в ветвях): ночью видно, днём нет. */
export const addGlow = (scene, x, y, z, size, color = '#ffc37a', day = 0) => glow(scene, x, y, z, size, color, day);
/** Материал окна или стекла фонаря: ночью загорается (свечение = ночь × k). */
export function addLit(m, k = 1) {
  lits.push({ m, k });
}
/** Ночь от 0 до 1: зажигает свечение у фонарей, маяка и костра. */
export function envNight(n) {
  night = n;
  for (const g of glows) {
    const o = Math.min(1, Math.max(g.day, n * 1.2)) * g.k;
    g.s.material.opacity = o;
    g.s.visible = o > 0.01;
  }
  for (const l of lits) l.m.emissiveIntensity = n * l.k;
}

/**
 * Живой огонь поверх нарисованного на модели: языки пламени, ореол и пятно света на земле (ночью).
 * at — середина пламени, s — масштаб кострища.
 */
function makeFire(scene, at, s) {
  const tex = flameTex();
  const flames = [];
  for (const [dx, dz, w, h] of [[0, 0, 0.3, 0.52], [-0.11, 0.05, 0.2, 0.34], [0.1, -0.06, 0.22, 0.4]]) {
    const f = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    f.center.set(0.5, 0.04); // растёт от основания вверх
    f.position.set(at.x + dx * s, at.y - 0.16 * s, at.z + dz * s);
    scene.add(f);
    flames.push({ f, w: w * s, h: h * s, x: f.position.x, ph: dx * 31 + dz * 17 });
  }
  // пятно света на песке: лежит по склону, чтобы край не уходил под землю
  const gy = groundH(at.x, at.z);
  const n = new THREE.Vector3(groundH(at.x - 0.5, at.z) - groundH(at.x + 0.5, at.z), 1, groundH(at.x, at.z - 0.5) - groundH(at.x, at.z + 0.5)).normalize();
  const pool = new THREE.Mesh(new THREE.CircleGeometry(3.4, 28), new THREE.MeshBasicMaterial({ map: (_glow ||= glowTex()), color: '#ffa040', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
  pool.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
  pool.position.set(at.x, gy + 0.04, at.z);
  pool.visible = false;
  scene.add(pool);
  return { glow: glow(scene, at.x, at.y + 0.12 * s, at.z, 1.5 * s, '#ff9a3c', 0.35), flames, pool };
}

/**
 * Факел (на островках вместо фонарей): два языка пламени в чаше на шесте и ореол. Горит с сумерек до рассвета;
 * свет от него даёт тот же источник, что у фонаря (scenery.js, buildLamps). at — основание пламени.
 */
export function addTorch(scene, x, y, z, s = 1) {
  const tex = (_flame ||= flameTex());
  const flames = [];
  for (const [dx, dz, w, h] of [[0, 0, 0.26, 0.5], [0.06, -0.04, 0.17, 0.32]]) {
    const f = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    f.center.set(0.5, 0.04);
    f.position.set(x + dx * s, y, z + dz * s);
    f.visible = false;
    scene.add(f);
    flames.push({ f, w: w * s, h: h * s, x: f.position.x, ph: x * 1.7 + z * 2.3 + dx * 31 });
  }
  const rec = { glow: glow(scene, x, y + 0.18 * s, z, 1.7 * s, '#ff9a3c', 0, 0.2), flames, pool: null, torch: true };
  fires.push(rec);
  return rec;
}
let _flame = null;

/** Надпись на прозрачном фоне — на готовую вывеску или стрелку указателя. Ширина w, высота h (в единицах родителя). */
function label(text, w, h, color = '#fff4d6') {
  const cw = 512;
  const ch = Math.max(32, Math.round((cw * h) / w));
  const tex = canvasTex(cw, ch, (g) => {
    g.clearRect(0, 0, cw, ch);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    let px = Math.round(ch * 0.82);
    const font = (p) => `italic 900 ${p}px "Sofia Sans Extra Condensed", "Arial Narrow", sans-serif`;
    g.font = font(px);
    // длинная надпись ужимается, чтобы поместиться в доску
    const tw = g.measureText(text).width;
    if (tw > cw * 0.94) g.font = font((px = Math.floor((px * cw * 0.94) / tw)));
    g.lineJoin = 'round';
    g.lineWidth = Math.max(3, px * 0.14);
    g.strokeStyle = 'rgba(46,26,10,0.9)';
    g.strokeText(text, cw / 2, ch * 0.54);
    g.fillStyle = color;
    g.fillText(text, cw / 2, ch * 0.54);
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, transparent: true, alphaTest: 0.08, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2 }));
  m.receiveShadow = true;
  return m;
}

/** Готовой модели — тени облаков и подводный цвет (один раз на шаблон: копии делят материал). */
function patched(tpl, opts) {
  if (!tpl.patched) {
    tpl.patched = true;
    tpl.scene.traverse((o) => o.isMesh && patchModel(o.material, opts));
  }
  return tpl;
}
/** Скала-одиночка камнем локации (stone.js): яркость — в цвет материала, тон — в шейдер. */
function stoned(tpl, id) {
  const look = stoneLook(id);
  if (!look || tpl.stoned) return look ? { rock: true, sat: look.sat, post: look.post } : { rock: true };
  tpl.stoned = true;
  tpl.scene.traverse((c) => c.isMesh && c.material.color.multiplyScalar(look.tint.r));
  return { rock: true, sat: look.sat, post: look.post };
}
/** size — наибольший размер в метрах, если предмет мелкий: такой не отражается в воде и не рисуется издали (smalls.js). */
function put(scene, tpl, p, size = 0) {
  const o = spawn(patched(tpl, p.rock ? stoned(tpl, p.id) : undefined));
  if (size) small(o, p.x, p.z, size);
  if (p.fit) {
    const size = modelInfo(p.id).size;
    o.scale.set(p.fit[0] / size[0], p.fit[1] / size[1], p.fit[2] / size[2]);
  } else o.scale.setScalar(p.s);
  o.position.set(p.x, p.y, p.z);
  o.rotation.set(p.rx || 0, p.ry || 0, p.rz || 0, 'YXZ');
  scene.add(o);
  return o;
}
function drop(scene, key) {
  for (const m of ENV.fallback[key]) {
    scene.remove(m);
    if (m.geometry) m.geometry.dispose();
  }
  ENV.fallback[key].length = 0;
}

// ── замеры моделей (tools/dev/measure.mjs, tools/dev/boards.mjs): доли от размера модели ──
const LAMP = { post: -0.097, lantern: 0.108, y: 0.74, h: 3.3 }; // столб смещён от середины модели, фонарь висит на выносе
const TOWER = { h: 17, lamp: 0.855 }; // высота маяка в метрах и где у него фонарь
const KIOSK = { s: 3.3, x: 3.95, z: -6.4, board: { y: 0.895, zf: -0.314, zb: -0.238, w: 0.74, h: 0.125 } };
// доски указателя: середина, угол в плане (от X к Z), длина, с какой стороны остриё. Доски прибиты к столбу
// со стороны −Z модели: оттуда надпись видна целиком, а с изнанки её перекрывает столб — там не пишем.
// Указатель стоит лицом на запад: верхняя стрелка смотрит на север, вдоль пирса, две нижние — на берег.
const ARROWS = [
  { y: 0.51, x: -0.036, z: -0.016, a: 0.32, len: 0.51, tip: -1, text: 'ЛАВКА' },
  { y: 0.67, x: -0.059, z: 0.0, a: -0.46, len: 0.54, tip: -1, text: 'ПЛЯЖ' },
  { y: 0.85, x: 0.046, z: 0.012, a: 0.4, len: 0.58, tip: 1, text: 'ПРОКАТ ЛОДОК' }
];

/**
 * Загружает модели локации и расставляет их вместо процедурных. Возвращает то, что нужно обновлять каждый кадр.
 * Если моделей нет (пробная версия одним файлом) — ничего не делает: мир остаётся процедурным.
 */
export function upgradeEnv(scene) {
  const scatter = new Scatter(scene, { lite: isTouch() });
  // модель есть в списке — или целиком заменена моделями набора долины (kit.js): своего файла у неё тогда может и не быть
  const has = (id) => {
    if (modelInfo(id)) return true;
    const sw = kitSwap(id);
    return !!sw && sw.use.every(([vid]) => !!modelInfo(vid));
  };
  const fail = () => {};
  // замена из набора локации (kit.js): есть, если все её модели собраны
  const swapped = (id) => {
    const sw = kitSwap(id);
    return sw && sw.use.every(([vid]) => has(vid)) ? sw : null;
  };
  /** Деревья и кусты: своей моделью или моделями набора локации. */
  const addFlora = (id, list, opt) => {
    const sw = swapped(id);
    if (!sw) return scatter.add(id, list, opt);
    const parts = splitItems(sw, list, (it) => spot01(it.x, it.z, 7));
    const k = sw.k || 1;
    // у варианта может быть своя настройка (третий элемент: прежняя модель среди новых — со своей подкраской)
    const own = new Map(sw.use.map(([vid, , o]) => [vid, o || {}]));
    return Promise.all(
      [...parts].map(([vid, items]) => {
        const { k: kv = 1, ...o } = own.get(vid);
        const kk = k * kv; // у варианта может быть своя поправка роста
        // куски сетки крупнее обычного: моделей набора несколько на одно место, и с мелкими кусками вызовов отрисовки
        // становится слишком много (на телефоне это дороже треугольников)
        const all = { ...opt, tint: null, sat: 1, ...sw.opt, ...o };
        return scatter.add(vid, kk === 1 ? items : items.map((it) => ({ ...it, s: it.s * kk })), { ...all, cell: Math.max(all.cell || 64, 160) });
      })
    );
  };
  loadManifest().then(() => {
    // ── деревья и кусты: лес целиком меняется, когда загрузились все породы ──
    const trees = ['env-pine', 'env-oak', 'env-birch', 'env-bush'];
    if (trees.every(has)) {
      // подробные — те, чья тень может попасть в кадр (тени рисуются на 44 м вокруг игрока); дальше — грубые копии
      // Листва у моделей темнее, чем мир игры: без высветления тень на сосне выходила чёрной. Текстуры уже
      // высветлены при подготовке (gamma в art/models.json), здесь — общий множитель; оба подобраны по замерам
      // снимков, а не на глаз.
      // множители цвета подобраны под тональную кривую игры (gfx.js): у дуба и куста убавлен красный —
      // стволы были рыжими, а кусты кислотно-жёлтыми рядом с травой
      const opt = {
        'env-pine': { sway: 0.01, tint: { r: 1.28, g: 1.36, b: 1.34 }, sat: 0.92 },
        'env-oak': { sway: 0.012, tint: { r: 1.0, g: 1.1, b: 1.1 }, sat: 0.86 },
        'env-birch': { sway: 0.016, tint: { r: 1.05, g: 1.2, b: 1.15 }, sat: 0.82 },
        // (на Коралловых островках кусты светлее и сочнее: там это тропическая зелень под пальмами, а не подлесок)
        'env-bush': HAS.keys ? { sway: 0.006, near: 22, tint: { r: 0.88, g: 1.14, b: 0.9 }, sat: 0.92 } : { sway: 0.006, near: 22, tint: { r: 0.74, g: 0.94, b: 0.9 }, sat: 0.78 }
      };
      // ждём все породы разом (своей модели или моделей набора), чтобы лес сменился целиком
      const need = (id) => (swapped(id) ? Promise.all(swapped(id).use.map(([v]) => loadModel(v))) : ENV.flora[id].length ? loadModel(id) : null);
      Promise.all(trees.map(need))
        .then(() => Promise.all(trees.map((id) => addFlora(id, ENV.flora[id], { cell: 104, near: 55, vary: 0.55, tone: id === 'env-bush' ? 0.5 : 0.85, ...opt[id] }))))
        .then(() => {
          drop(scene, 'trees');
          state.trees = true;
        }, fail);
    }
    if (has('env-palm'))
      addFlora('env-palm', ENV.flora['env-palm'], { cell: 90, near: 60, sway: 0.02, vary: 0.4, tone: 0.6, tint: GREY(1.1) }).then(() => {
        drop(scene, 'palms');
        state.palms = true;
      }, fail);
    // ── камни: процедурный камень задан размерами, модель растягивается под них ──
    const rocks = ['env-rock1', 'env-rock2', 'env-rock3', 'env-cliff1', 'env-cliff2'];
    let turned = 0; // сколько утёсов встало «боком»
    if (rocks.every(has)) {
      // id — чьи записи, as — какой моделью рисовать (у замены из набора свои размеры)
      const items = (id, list = ENV.rocks[id], as = id) => {
        const size = modelInfo(as).size;
        return list.map((r) => {
          let { w, d, ry } = r;
          if (r.turn) {
            // «боком»: наружу смотрит другая грань той же модели. Только если её не придётся растягивать заметно сильнее обычного
            const fit = (a, b) => Math.max(a, b) / Math.min(a, b);
            if (fit(d / size[0], w / size[2]) < Math.max(1.6, fit(w / size[0], d / size[2]) * 1.2)) {
              [w, d] = [d, w];
              ry += Math.PI / 2;
              turned++;
            }
          }
          return {
            x: r.x, y: r.y, z: r.z, s: 1, sx: w / size[0], sy: r.h / size[1], sz: d / size[2], ry,
            rx: r.tilt ? (spot01(r.x, r.z, 8) - 0.5) * 0.3 : 0, rz: r.tilt ? (spot01(r.x, r.z, 9) - 0.5) * 0.3 : 0
          };
        });
      };
      // ── скальные выходы и мелочь природы (decor.js): встают вместе с камнями, чтобы шейдеры собрались за заставкой.
      // Глыбы той же модели, что утёсы и валуны мира, идут в те же куски сетки: меньше вызовов отрисовки ──
      // ключ россыпи — модель и, для мелочи у базы, пометка «~s» (своя настройка отрисовки той же модели)
      const keyOf = (d) => d.id + (d.small ? '~s' : d.tree ? '~t' : '');
      const decorIds = [...new Set(ENV.decor.map(keyOf))].filter((k) => has(k.split('~')[0]));
      const extra = new Map(
        decorIds.map((id) => {
          const size = modelInfo(id.split('~')[0]).size;
          const list = ENV.decor
            .filter((d) => keyOf(d) === id)
            .map((d) => {
              if (d.s) return { x: d.x, y: d.y, z: d.z, s: d.s, ry: d.ry, rx: d.rx || 0, rz: d.rz || 0 };
              const dd = d.d || (d.w * size[2]) / size[0];
              return { x: d.x, y: d.y, z: d.z, s: 1, sx: d.w / size[0], sy: d.h / size[1], sz: dd / size[2], ry: d.ry, rx: d.rx || 0, rz: d.rz || 0 };
            });
          return [id, list];
        })
      );
      const take = (id) => {
        const list = extra.get(id) || [];
        extra.delete(id);
        return list;
      };
      const addRocks = (id, opt) => {
        const sw = swapped(id);
        if (!sw) {
          const more = take(id);
          return scatter.add(id, [...items(id), ...more], { ...opt, ...stoneLook(id), cell: more.length ? Math.max(opt.cell, 220) : opt.cell });
        }
        const parts = sw.fit ? fitItems(sw, ENV.rocks[id], (vid) => modelInfo(vid).size, (r) => spot01(r.x, r.z, 7)) : splitItems(sw, ENV.rocks[id], (r) => spot01(r.x, r.z, 7));
        const own = new Map(sw.use.map(([vid, , o]) => [vid, o || {}]));
        return Promise.all([...parts].map(([vid, list]) => scatter.add(vid, [...items(id, list, vid), ...(sw.opt && sw.opt.cell > 300 ? [] : take(vid))], { ...opt, tint: null, rock: false, ...sw.opt, ...own.get(vid), ...stoneLook(vid), cell: Math.max((sw.opt && sw.opt.cell) || opt.cell || 64, 220) })));
      };
      const addDecor = () =>
        Promise.all(
          [...extra].map(([id, list]) => {
            const mid = id.split('~')[0];
            if (id.endsWith('~t')) {
              // деревья у настила базы: подкраска и качание — как у этой породы в лесу локации; все — одним куском
              const { k = 1, ...look } = kitLook(mid);
              return scatter.add(mid, k === 1 ? list : list.map((it) => ({ ...it, s: it.s * k })), { near: 60, vary: 0.3, sway: 0.01, ...look, ...ONE });
            }
            const o = DECOR_OPT[id] || DECOR_OPT.crag;
            return scatter.add(mid, list, { ...o, ...stoneLook(mid) });
          })
        ).then(() => {
          state.crags = ENV.decor.filter((d) => d.crag).length;
          state.decor = ENV.decor.length - state.crags;
        });
      Promise.all([...rocks.map((id) => (swapped(id) ? Promise.all(swapped(id).use.map(([v]) => loadModel(v))) : loadModel(id))), ...decorIds.map((id) => loadModel(id.split('~')[0]))])
        // скал в море немного, и они большие — всегда подробные; валуны вдали рисуются грубо.
        // Камень у моделей тёмный, а мир игры светлый — высветляем (и текстуру, и множителем), иначе скалы
        // стоят чёрными столбами
        // утёсы (env-cliff*) — кольцо вокруг острова с маяком и глыбы западного берега: подробные издалека, это главный вид бухты
        .then(() => { const done = rocks.map((id) => addRocks(id, ROCK_OPT[id])); return Promise.all([...done, addDecor()]); })
        .then(() => {
          drop(scene, 'rocks');
          state.rocks = true;
          state.cliffs = ENV.rocks['env-cliff1'].length + ENV.rocks['env-cliff2'].length;
          state.turned = turned;
        }, fail);
    }
    // ── сваи причалов: рядом подробные, дальше — грубые копии ──
    if (has('env-pile'))
      scatter.add('env-pile', ENV.docks, { cell: 72, near: 30, vary: 0.35 }).then(() => {
        drop(scene, 'piles');
        state.piles = ENV.docks.length;
      }, fail);
    // ── одиночные модели на местах процедурных ──
    for (const p0 of ENV.singles) {
      const p = kitSingle(p0); // на этой локации вместо прежней модели может стоять своя (kit.js)
      if (!has(p.id)) continue;
      loadModel(p.id).then((tpl) => {
        if (p.gain && !tpl.gained && !stoneLook(p.id)) {
          tpl.gained = true;
          tpl.scene.traverse((c) => c.isMesh && c.material.color.multiplyScalar(p.gain));
        }
        // мелкие одиночные модели (не фонари: их отражение в воде заметно) — в «мелочь»
        const sz = modelInfo(p.id) && modelInfo(p.id).size ? Math.max(...modelInfo(p.id).size) * (p.s || 1) : 9;
        const o = put(scene, tpl, p, !p.fit && !p.lit && !p.glows && !p.fire && sz < 3.2 ? sz : 0);
        if (p.key) drop(scene, p.key);
        if (p.key && p.key in state) state[p.key] = true;
        if (p.block) CIRCLES.push({ x: p.x, z: p.z, r: p.block });
        if (p.fire) fires.push(makeFire(scene, new THREE.Vector3(...p.fire).multiplyScalar(p.s).applyEuler(o.rotation).add(o.position), p.s));
        if (p.lit)
          o.traverse((c) => {
            if (!c.isMesh || !c.material.emissiveMap) return;
            c.material.emissive.set(p.lit.color);
            lits.push({ m: c.material, k: p.lit.k });
          });
        for (const [gx, gy, gz, size] of p.glows || []) {
          const at = new THREE.Vector3(gx, gy, gz).multiplyScalar(p.s).applyEuler(o.rotation).add(o.position);
          glow(scene, at.x, at.y, at.z, size).k = 0.55;
        }
        if (p.lit || p.glows) envNight(night);
        state.singles++;
      }, fail);
    }
    // ── маяк ──
    if (has('env-lighthouse') && ENV.lighthouse)
      loadModel('env-lighthouse').then((tpl) => {
        const L = ENV.lighthouse;
        const y = L.y - 0.25;
        put(scene, tpl, { x: L.x, y, z: L.z, s: TOWER.h, ry: L.face });
        drop(scene, 'lighthouse');
        // луч и свет — на высоту фонаря готовой башни
        L.beam.position.y = y + TOWER.h * TOWER.lamp;
        glow(scene, L.x, y + TOWER.h * TOWER.lamp, L.z, 9, '#ffe2a0');
        envNight(night);
        state.lighthouse = true;
      }, fail);
    // ── фонарные столбы: модель встаёт столбом на место процедурного, свет — в её фонарь ──
    // готовый фонарный столб — в бухте и на океанском острове: на озере остаются деревянные столбы с фонарём, на островках — факелы
    if (has('env-lamppost') && (LOC_ID === 'bay' || LOC_ID === 'blue'))
      loadModel('env-lamppost').then((tpl) => {
        for (const l of ENV.lamps) {
          const s = LAMP.h;
          put(scene, tpl, { x: l.x - l.side * LAMP.post * s, y: l.y - 0.05, z: l.z, s, ry: l.side > 0 ? 0 : Math.PI });
          const lx = l.x + l.side * (LAMP.lantern - LAMP.post) * s;
          const ly = l.y - 0.05 + LAMP.y * s;
          if (l.glass) l.glass.visible = false;
          if (l.light) l.light.position.set(lx, ly, l.z);
          if (l.wake) Object.assign(l.wake, { x: lx, y: ly }); // дорожка света на воде — от нового места фонаря
          glow(scene, lx, ly, l.z, 1.9, '#ffc37a', 0, 0.3);
          state.lamps++;
        }
        drop(scene, 'lamps');
        envNight(night);
      }, fail);
    else state.lamps = ENV.lamps.length; // свои фонари локации собраны кодом и уже стоят: заставке ждать нечего
    // ── будка проката на своей площадке: с ней столб с доской у пирса не нужен ──
    if (has('env-rental'))
      loadModel('env-rental').then((tpl) => {
        // прилавок с навесом (у модели он на −Z) смотрит на пирс
        const o = put(scene, tpl, { x: KIOSK.x, y: DECK_Y, z: KIOSK.z, s: KIOSK.s, ry: Math.PI / 2 });
        const b = KIOSK.board;
        const front = label('ПРОКАТ ЛОДОК', b.w, b.h);
        front.position.set(0.003, b.y, b.zf);
        front.rotation.y = Math.PI;
        const back = label('ПРОКАТ ЛОДОК', b.w, b.h);
        back.position.set(0.003, b.y, b.zb);
        o.add(front, back);
        drop(scene, 'sign');
        if (ENV.signBlock) ENV.signBlock.r = 0;
        // будка занимает всю площадку, кроме полосы перед прилавком: вплотную к нему (и под навес) не подойти,
        // а обойти будку и оказаться запертым за ней — негде
        BOXES.push({ x0: KIOSK.x - 1.45, x1: 5.8, z0: -8.8, z1: -4.0 });
        state.kiosk = true;
      }, fail);
    // ── указатель у начала пирса: стрелки подписаны с обеих сторон ──
    if (has('env-signpost'))
      loadModel('env-signpost').then((tpl) => {
        const o = put(scene, tpl, { x: 2.75, y: DECK_Y - 0.02, z: 4.8, s: 2.7, ry: Math.PI / 2 });
        for (const a of ARROWS) {
          const t = label(a.text, a.len - 0.17, 0.086);
          // сдвиг от острия к хвосту и на полтолщины доски наружу, к зрителю
          const along = -a.tip * 0.035;
          t.position.set(a.x + Math.cos(a.a) * along + Math.sin(a.a) * 0.036, a.y, a.z + Math.sin(a.a) * along - Math.cos(a.a) * 0.036);
          t.rotation.y = Math.PI - a.a;
          o.add(t);
        }
        CIRCLES.push({ x: 2.75, z: 4.8, r: 0.25 });
        state.singles++;
      }, fail);
    // ── кранцы у причалов: шина висит на верёвке, плоской стороной к воде ──
    if (has('env-fender'))
      loadModel('env-fender').then((tpl) => {
        const s = 1.05;
        // места — по причалам бухты; на других локациях дальних причалов нет: шина висит, только если рядом настил
        const nearDeck = (x, z) => [[0.8, 0], [-0.8, 0], [0, 0.8], [0, -0.8]].some(([dx, dz]) => deckAt(x + dx, z + dz));
        for (const [x, z, ry] of [[1.76, -10.9, Math.PI / 2], [1.76, -13.3, Math.PI / 2], [-17.1, -69.86, 0], [-18.6, -69.86, 0], [211.0, -185.36, 0], [212.4, -185.36, 0]]) {
          if (!nearDeck(x, z)) continue;
          put(scene, tpl, { x, y: DECK_Y + 0.1 - s * 0.988, z, s, ry }, 1.05);
          state.singles++;
        }
      }, fail);
    // ── скамейка на причале у маяка (только там, где этот причал есть) ──
    if (has('env-bench') && deckAt(-17.8, -78.0))
      loadModel('env-bench').then((tpl) => {
        put(scene, tpl, { x: -17.8, y: DECK_Y, z: -78.0, s: 1.62, ry: Math.PI }, 1.62);
        CIRCLES.push({ x: -17.8, z: -78.0, r: 0.65 });
        state.singles++;
      }, fail);
    // ── цапли на мелководье заводи (озеро и Водопадная чаша): стоят в воде по щиколотку и поворачиваются, не взлетают ──
    if ((LOC_ID === 'lake' || LOC_ID === 'cascade' || LOC_ID === 'mangrove') && has('env-heron'))
      loadModel('env-heron').then((tpl) => {
        let n = 0;
        for (let i = 0; i < 48 && n < 3; i++) {
          const a = (i / 48) * TAU * 3 + 0.7;
          const R = BACKWATER.r * (0.55 + ((i * 7) % 11) / 18);
          const x = BACKWATER.x + Math.cos(a) * R;
          const z = BACKWATER.z + Math.sin(a) * R;
          const y = groundH(x, z);
          if (y > -0.34 && y < -0.1 && !waders.some((w) => Math.hypot(w.o.position.x - x, w.o.position.z - z) < 7)) {
            const ry = spot01(x, z, 6) * TAU;
            waders.push({ o: put(scene, tpl, { x, y: y - 0.04, z, s: 1.05, ry }, 1.1), ry, ph: ry * 3, turn: 0 });
            n++;
          }
        }
        state.waders = n;
      }, fail);
    // ── чайки на сваях: сидят и вертят головой. На островках вместо них — пеликаны (не взлетают), на озере чаек нет ──
    const percher = LOC_ID === 'keys' ? 'env-pelican' : LOC_ID === 'lake' || LOC_ID === 'cascade' || LOC_ID === 'mangrove' ? null : 'env-seagull';
    if (percher && has(percher))
      loadModel(percher).then((tpl) => {
        const pel = percher === 'env-pelican';
        for (const [x, z] of pel ? [[6.2, -24.6], [-6.2, -22.2], [-34.9, 9.2], [208.9, -190.2]] : [[6.2, -24.6], [-6.2, -22.2], [1.8, -1.5], [-34.9, 9.2], [-20.2, -74.3], [208.9, -190.2]]) {
          let best = null;
          let bd = 4.5;
          for (const p of ENV.piles) {
            const d = Math.hypot(p[0] - x, p[2] - z);
            if (d < bd && !gulls.some((g) => g.pile === p)) {
              bd = d;
              best = p;
            }
          }
          if (!best) continue;
          const ry = spot01(best[0], best[2], 6) * TAU;
          const o = put(scene, tpl, { x: best[0], y: best[1], z: best[2], s: pel ? 0.78 : 0.5, ry }, pel ? 1 : 0.8);
          (pel ? waders : gulls).push({ o, ry, pile: best, ph: ry * 3, turn: 0 });
          state.gulls++;
        }
      }, fail);
  }, fail);
  let last = 0;
  return {
    scatter,
    update(camera, t = performance.now() / 1000) {
      scatter.update(camera);
      // свечение фонарей держится перед фонарём со стороны смотрящего
      if (night > 0.01)
        for (const g of glows) {
          if (!g.home) continue;
          const p = g.s.position.copy(camera.position).sub(g.home);
          const d = p.length();
          p.multiplyScalar(Math.min(g.pull, d * 0.5) / Math.max(d, 1e-3)).add(g.home);
        }
      // чайка то и дело поворачивается: посмотрела в одну сторону, замерла, потом в другую
      const dt = Math.min(0.1, Math.max(0, t - last));
      last = t;
      for (const g of gulls) {
        const k = Math.sin(t * 0.37 + g.ph) + 0.6 * Math.sin(t * 0.83 + g.ph * 2);
        g.turn += (Math.round(k * 1.2) * 0.42 - g.turn) * Math.min(1, dt * 5);
        g.o.rotation.y = g.ry + g.turn;
      }
      // цапли и пеликаны поворачиваются реже и медленнее чаек
      for (const g of waders) {
        const k = Math.sin(t * 0.13 + g.ph) + 0.5 * Math.sin(t * 0.29 + g.ph * 2);
        g.turn += (Math.round(k) * 0.6 - g.turn) * Math.min(1, dt * 1.6);
        g.o.rotation.y = g.ry + g.turn;
      }
      for (const fire of fires) {
        // огонь дрожит: языки тянутся и опадают вразнобой, свет на песке мигает вместе с ними.
        // Факелы зажигают к вечеру: днём горит только костёр
        const on = fire.torch ? Math.min(1, Math.max(0, (night - 0.04) * 2.2)) : 1;
        const k = 0.78 + 0.22 * Math.sin(t * 9 + fire.flames[0].ph + Math.sin(t * 23 + fire.flames[0].ph) * 1.3);
        for (const fl of fire.flames) {
          fl.f.visible = on > 0.01;
          if (!fl.f.visible) continue;
          if (fire.torch) fl.f.material.opacity = on;
          const a = 0.8 + 0.26 * Math.sin(t * (8.5 + fl.ph * 0.07) + fl.ph) + 0.12 * Math.sin(t * 21 + fl.ph * 3);
          fl.f.scale.set(fl.w * (0.92 + 0.14 * Math.sin(t * 6.3 + fl.ph * 2)), fl.h * a, 1);
          fl.f.position.x = fl.x + Math.sin(t * 4.7 + fl.ph) * 0.02;
        }
        const g = fire.glow;
        g.k = k;
        g.s.material.opacity = Math.min(1, Math.max(g.day, night)) * k * 0.8 * on;
        g.s.visible = g.s.material.opacity > 0.01;
        if (fire.pool) {
          fire.pool.material.opacity = night * (0.34 + 0.2 * k);
          fire.pool.visible = night > 0.03;
        }
      }
    }
  };
}
