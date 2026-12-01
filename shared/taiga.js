// ОХОТА — рельеф «Таёжной пади»: зимняя таёжная долина. Чистая математика без зависимостей от браузера:
// по ней строится мир у игрока (client/loc/taiga.js) и ходят звери на сервере (shared/herd.js).
//
// Оси те же, что у кряжа: x — на восток, z — на юг (север — в сторону −z), метры. Зима: река Студёная и Ледяное
// озеро скованы льдом — лёд лежит на высоте ICE_Y, по нему ходят и звери, и охотники. Не замерзает только Тёплый
// ключ у истока реки: там парит открытая вода, к ней ходят на водопой. Река вытекает из озера на северо-западе,
// пересекает падь и уходит в ущелье на юге. Зимовье — на западном берегу, солонец с лабазом — на восточном,
// Каменные столбы — на сопке на северо-востоке, гарь — на юго-востоке, ерник (лосиная поляна) — посреди западного берега.
import { clamp, lerp, sstep, fbm2 } from './noise.js';

const NOWHERE = 1e5;
/** Долина — неровный овал; за его краем склоны уходят в горы. */
export const VALLEY = { x: 0, z: 0, a: 266, b: 250 };
/** Зимовье: сруб с навесом, поленница, стол. ry — куда смотрит фасад (на северо-восток, к зимнику). */
export const CORDON = { x: -152, z: 146, y: 0, r: 20, ry: -0.72 };
/** Точка двора зимовья: f — метры вперёд от середины сруба (куда смотрит фасад), s — вправо (если стоять к срубу спиной). */
export const cordonAt = (f, s = 0) => {
  const fx = -Math.sin(CORDON.ry), fz = -Math.cos(CORDON.ry);
  return [CORDON.x + fx * f - fz * s, CORDON.z + fz * f + fx * s];
};
/** Ерник — заснеженная поляна с карликовой берёзой и ивняком: здесь кормятся лоси. */
export const MEADOW = { x: -80, z: 16, r: 66 };
/** Ледяное озеро на северо-западе. */
export const LAKE = { x: -118, z: -152, r: 46 };
/** Сопка с Каменными столбами на северо-востоке: пологая макушка, на ней — гранитные останцы (taiga-nature.js). */
export const LOOKOUT = { x: 128, z: -176, top: 13, r: 52 };
/** Столбы: [x, z, ширина, высота] — где стоят и какого размера (модели и преграды ставит taiga-nature.js). */
export const STOLBY = [
  [116, -170, 9, 24],
  [136, -186, 7.5, 19],
  [108, -194, 6, 15],
  [148, -164, 5.5, 12],
  [126, -206, 8, 20],
  [96, -172, 4.5, 9]
];
/** Ледовая переправа: здесь зимник переходит реку. */
export const FORD = { x: 16, z: 50, r: 12 };
/** Высота льда на реке и озере: по нему ходят. */
export const ICE_Y = 0.22;
/** Мостов нет: настилов тоже. */
export const DECK_Y = 2.0;
export const BRIDGE = { x0: NOWHERE, x1: NOWHERE + 1, z0: NOWHERE, z1: NOWHERE + 1 };
export const POOL = { x: NOWHERE, z: NOWHERE, r: 1 };
export const FALL = { x: NOWHERE, z: NOWHERE, top: 0 };
/** Тёплый ключ: полынья у истока реки — открытая вода, над ней пар. */
export const SPRING = { x: -50, z: -116, r: 6 };
/** Солонец: вытоптанная прогалина, куда лоси и косули ходят лизать соль. */
export const LICK = { x: 140, z: -26, r: 10 };
/** Гарь: старый пожар, сухостой и валежник. */
export const BURN = { x: 152, z: 148, r: 78 };
/** Насколько глубоко можно зайти в воду пешком, м. */
export const WADE = 0.62;
export const WADE_HUNTER = 1.15;
export const STEEP = 0.86;
export const STEEP_HUNTER = 1.0;

const smooth = (pts, n = 8) => {
  // сглаженная ломаная (Катмулл — Ром): по n отрезков на звено
  const out = [];
  const P = (i) => pts[clamp(i, 0, pts.length - 1)];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2);
    for (let k = 0; k < n; k++) {
      const t = k / n, t2 = t * t, t3 = t2 * t;
      out.push([
        0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
        0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3)
      ]);
    }
  }
  out.push(pts[pts.length - 1].slice());
  return out;
};
/** Русло Студёной: из Ледяного озера через падь в южное ущелье. */
export const RIVER_PTS = [[-86, -142], [-64, -128], [-46, -112], [-30, -88], [-14, -56], [0, -20], [8, 16], [16, 50], [32, 86], [50, 122], [60, 162], [56, 204], [62, 246], [70, 292]];
export const RIVER = smooth(RIVER_PTS, 8);
/** Тропы: зимник — от зимовья через ледовую переправу к солонцу; к столбам; к озеру; в гарь; на ерник. */
export const TRAILS = {
  main: [[-144, 138], [-124, 120], [-96, 102], [-64, 86], [-30, 68], [-4, 56], [16, 50], [40, 40], [70, 22], [98, 2], [118, -14], [130, -30]],
  stolby: [[130, -30], [140, -62], [140, -100], [132, -134], [124, -152]],
  lake: [[-124, 120], [-152, 92], [-170, 44], [-172, -8], [-160, -58], [-142, -96], [-128, -108]],
  burn: [[70, 22], [92, 58], [112, 98], [134, 128]],
  meadow: [[-96, 102], [-92, 66], [-86, 30]]
};
const TRAIL_LINES = Object.values(TRAILS).map((t) => smooth(t, 6));

// ── поля расстояний: считаются при первом обращении (на чужой локации — никогда) ──
const F = { x0: -330, z0: -330, x1: 330, z1: 330, cell: 2 };
const FW = Math.round((F.x1 - F.x0) / F.cell) + 1;
const FH = Math.round((F.z1 - F.z0) / F.cell) + 1;
function segD(x, z, a, b) {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1), 0, 1);
  return [Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t), t];
}
function field(fn) {
  const a = new Float32Array(FW * FH);
  for (let j = 0; j < FH; j++) for (let i = 0; i < FW; i++) a[j * FW + i] = fn(F.x0 + i * F.cell, F.z0 + j * F.cell);
  return a;
}
function sample(a, x, z) {
  const fx = clamp((x - F.x0) / F.cell, 0, FW - 1.001);
  const fz = clamp((z - F.z0) / F.cell, 0, FH - 1.001);
  const i = Math.floor(fx), j = Math.floor(fz);
  const u = fx - i, v = fz - j;
  const k = j * FW + i;
  return (a[k] * (1 - u) + a[k + 1] * u) * (1 - v) + (a[k + FW] * (1 - u) + a[k + FW + 1] * u) * v;
}
const lineD = (line) => (x, z) => {
  let best = 1e9;
  for (let i = 0; i < line.length - 1; i++) {
    const d = segD(x, z, line[i], line[i + 1])[0];
    if (d < best) best = d;
  }
  return best;
};
let RIVER_F = null;
let TRAIL_D = null;
let TRAIL_H = null;
/** Метры до середины русла. */
export const riverD = (x, z) => (RIVER_F || prep(), sample(RIVER_F, x, z));
/** Полуширина реки: подо льдом она шире у переправы и у истока. */
export const riverW = (x, z) => 6.2 + 2.2 * fbm2(x * 0.029 + 6, z * 0.029 + 1, 2) + 3.5 * fordK(x, z);
/** Насколько точка — ледовая переправа. */
export function fordK(x, z) {
  return Math.exp(-((x - FORD.x) ** 2 + (z - FORD.z) ** 2) / (FORD.r * FORD.r * 0.9));
}

/** Метры за край долины: больше нуля — уже склон гор, меньше — дно долины. */
export function valleyD(x, z) {
  const dx = x - VALLEY.x, dz = z - VALLEY.z;
  const th = Math.atan2(dz, dx);
  const R = 1 + 0.05 * Math.sin(3 * th + 2.1) + 0.05 * Math.sin(4 * th + 0.4) + 0.03 * Math.sin(7 * th + 3.3) + 0.02 * Math.sin(11 * th + 0.9);
  return (Math.hypot(dx / VALLEY.a, dz / VALLEY.b) / R - 1) * 254;
}
/** Берег озера: метры до кромки (больше нуля — лёд). */
export function lakeD(x, z) {
  const dx = x - LAKE.x, dz = z - LAKE.z;
  const th = Math.atan2(dz, dx);
  return LAKE.r * (1 + 0.12 * Math.sin(3 * th + 1.7) + 0.08 * Math.sin(5 * th + 0.3) + 0.04 * Math.sin(8 * th + 2.5)) - Math.hypot(dx, dz);
}

/** Сопка столбов: круглая пологая макушка, склоны крутеют книзу. */
function hillH(x, z) {
  const d = Math.hypot(x - LOOKOUT.x, (z - LOOKOUT.z) * 0.92);
  if (d > LOOKOUT.r * 1.6) return 0;
  const n = fbm2(x * 0.04 + 17, z * 0.04 + 2, 3);
  const k = sstep(LOOKOUT.r * (1.45 + 0.2 * n), LOOKOUT.r * 0.25, d);
  return LOOKOUT.top * k * (0.85 + 0.3 * n);
}

/** Земля без льда, троп и построек: увалы пади, ерник, сопка, горы. */
function landH(x, z) {
  const dv = valleyD(x, z);
  let h = 3.6 + 6.4 * (fbm2(x * 0.0095 + 41, z * 0.0095 + 3, 3) - 0.5) + 1.6 * (fbm2(x * 0.043 + 5, z * 0.043 + 8, 2) - 0.5);
  h += -z * 0.009;
  // низины не опускаются до льда: в пади нет случайных луж — только река и озеро
  if (h < 1.9) h = 1.9 + 0.22 * (h - 1.9);
  // ерник: ровная заболоченная низина
  const dm = Math.hypot(x - MEADOW.x, z - MEADOW.z);
  const km = sstep(MEADOW.r + 30, MEADOW.r - 22, dm);
  if (km > 0) h = lerp(h, 3.1 - z * 0.009 + 0.9 * (fbm2(x * 0.03 + 3, z * 0.03 + 9, 2) - 0.5), 0.82 * km);
  // солонец — ровная прогалина
  const dl = Math.hypot(x - LICK.x, z - LICK.z);
  if (dl < LICK.r + 16) h = lerp(h, 4.2 + 0.4 * (fbm2(x * 0.08, z * 0.08 + 5, 2) - 0.5), sstep(LICK.r + 16, LICK.r - 2, dl));
  // увалы у стен долины: тайга поднимается к скалам
  h += 15 * Math.pow(sstep(-84, 2, dv), 1.6) * (0.55 + 0.75 * fbm2(x * 0.018 + 13, z * 0.018 + 1, 2));
  h += hillH(x, z);
  if (dv > -12) {
    // стена долины и горы за ней: на севере выше, хребты острее
    const north = sstep(0.1, 0.75, -(z - VALLEY.z) / (Math.hypot(x - VALLEY.x, z - VALLEY.z) || 1));
    const wall = fbm2(x * 0.016 + 22, z * 0.016 + 40, 3);
    h += (18 + 38 * north) * sstep(-12, 36 + 16 * wall, dv) * (0.6 + 0.6 * wall);
    const m = fbm2(x * 0.0048 + 9, z * 0.0048 + 2, 3);
    h += 66 * sstep(26, 300, dv) * (0.3 + 1.25 * m);
    const rg = 1 - Math.abs(2 * fbm2(x * 0.0071 + 3, z * 0.0071 + 30, 3) - 1);
    h += (104 + 64 * north) * sstep(110, 470, dv) * rg * rg * rg * (0.35 + 1.1 * m);
  }
  return h;
}

// высота троп: земля под тропой, сглаженная вдоль пути
const TRAIL_PTS = [];
{
  for (const line of TRAIL_LINES) {
    const hs = line.map((p) => landH(p[0], p[1]));
    for (let pass = 0; pass < 2; pass++) for (let i = 1; i < hs.length - 1; i++) hs[i] = (hs[i - 1] + 2 * hs[i] + hs[i + 1]) / 4;
    // у зимовья тропа выходит прямо со двора
    for (let i = 0; i < line.length; i++) hs[i] = lerp(landH(CORDON.x, CORDON.z), hs[i], sstep(CORDON.r - 4, CORDON.r + 22, Math.hypot(line[i][0] - CORDON.x, line[i][1] - CORDON.z)));
    // крутизна тропы не больше 0,3
    for (let i = 1; i < hs.length; i++) hs[i] = Math.min(hs[i], hs[i - 1] + 0.3 * Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
    for (let i = hs.length - 2; i >= 0; i--) hs[i] = Math.min(hs[i], hs[i + 1] + 0.3 * Math.hypot(line[i][0] - line[i + 1][0], line[i][1] - line[i + 1][1]));
    line.forEach((p, i) => TRAIL_PTS.push([p[0], p[1], hs[i]]));
  }
}
const TRAIL_SEGS = [];
{
  let k = 0;
  for (const line of TRAIL_LINES) {
    for (let i = 0; i < line.length - 1; i++) TRAIL_SEGS.push([TRAIL_PTS[k + i], TRAIL_PTS[k + i + 1]]);
    k += line.length;
  }
}
function prep() {
  if (RIVER_F) return;
  RIVER_F = field(lineD(RIVER));
  TRAIL_D = new Float32Array(FW * FH);
  TRAIL_H = new Float32Array(FW * FH);
  for (let j = 0; j < FH; j++)
    for (let i = 0; i < FW; i++) {
      const x = F.x0 + i * F.cell, z = F.z0 + j * F.cell;
      let best = 1e9, bh = 0;
      for (const [a, b] of TRAIL_SEGS) {
        if (Math.abs(x - a[0]) > 40 && Math.abs(x - b[0]) > 40) continue;
        if (Math.abs(z - a[1]) > 40 && Math.abs(z - b[1]) > 40) continue;
        const [d, t] = segD(x, z, a, b);
        if (d < best) {
          best = d;
          bh = a[2] + (b[2] - a[2]) * t;
        }
      }
      TRAIL_D[j * FW + i] = Math.min(best, 60);
      TRAIL_H[j * FW + i] = bh;
    }
}
/** Метры до ближайшей тропы. */
export const trailD = (x, z) => (TRAIL_D || prep(), sample(TRAIL_D, x, z));

CORDON.y = +landH(CORDON.x, CORDON.z).toFixed(2);
/** Лабаз у солонца: помост на столбах, с него солонец как на ладони. */
export const TOWER = { x: 124, z: -42, y: 0, h: 5.2, half: 1.8 };
TOWER.y = +(landH(TOWER.x, TOWER.z) - 0.3).toFixed(2);

/** Ширина берегового откоса, м: пологий, к реке можно спуститься где угодно. */
function bankW(h) {
  return Math.min(46, 6 + 3.4 * Math.max(0, h - ICE_Y));
}
/** Насколько точка — лёд (река или озеро), 0…1. */
export function iceK(x, z) {
  const rd = riverD(x, z) - riverW(x, z);
  return Math.max(sstep(0.6, -1.2, rd), sstep(-0.6, 1.2, lakeD(x, z))) * (1 - sstep(SPRING.r + 2, SPRING.r - 1, Math.hypot(x - SPRING.x, z - SPRING.z)));
}
/** Высота земли (и льда) в точке. */
export function groundH(x, z) {
  if (!RIVER_F) prep();
  let h = landH(x, z);
  // двор зимовья и площадка под лабазом — ровные
  const dc = Math.hypot(x - CORDON.x, z - CORDON.z);
  if (dc < CORDON.r + 12) h = lerp(h, CORDON.y, sstep(CORDON.r + 12, CORDON.r - 2, dc));
  const dt = Math.hypot(x - TOWER.x, z - TOWER.z);
  if (dt < 9) h = lerp(h, TOWER.y, sstep(9, 4, dt));
  // тропа: срезана и подсыпана до своей высоты
  const td = sample(TRAIL_D, x, z);
  if (td < 6.5) h = lerp(h, sample(TRAIL_H, x, z), sstep(6.5, 2.2, td));
  // река подо льдом: ровный лёд, к нему — пологий заснеженный откос
  const rd = sample(RIVER_F, x, z);
  if (rd < 70) {
    const w = riverW(x, z);
    const bank = bankW(h);
    if (rd < w) h = ICE_Y + 0.03 * (fbm2(x * 0.3, z * 0.3, 2) - 0.5);
    else if (rd < w + bank) {
      const k = sstep(w, w + bank, rd);
      h = lerp(ICE_Y, h, k * k * (3 - 2 * k) * 0.6 + k * 0.4);
    }
  }
  // озеро: лёд до самого берега
  const ld = lakeD(x, z);
  if (ld > -16) {
    if (ld > 0) h = ICE_Y + 0.03 * (fbm2(x * 0.3 + 4, z * 0.3, 2) - 0.5);
    else h = Math.min(h, lerp(ICE_Y, h, sstep(0, 16, -ld)));
  }
  // Тёплый ключ: полынья — открытая вода, глубоко
  const sd = Math.hypot(x - SPRING.x, z - SPRING.z);
  if (sd < SPRING.r + 3) h = Math.min(h, lerp(-1.4, h, sstep(SPRING.r - 1.5, SPRING.r + 3, sd + 0.8 * (fbm2(x * 0.5, z * 0.5, 2) - 0.5))));
  return h;
}

// ── настилы и преграды ──
export const DECKS = [];
export const BOXES = [];
export const CIRCLES = [];
/** Преграда-коробка, повёрнутая вокруг вертикали: середина, полуразмеры вдоль своих осей, поворот. */
export function addBox(x, z, hw, hd, ry = 0) {
  const b = { x, z, hw, hd, c: Math.cos(ry), s: Math.sin(ry) };
  BOXES.push(b);
  return b;
}
const inBox = (b, x, z) => {
  if (b.c === undefined) return x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1;
  const dx = x - b.x, dz = z - b.z;
  return Math.abs(dx * b.c - dz * b.s) < b.hw && Math.abs(dx * b.s + dz * b.c) < b.hd;
};
export function deckAt() {
  return null;
}
export const standY = (x, z) => groundH(x, z);
/** Крутизна склона в точке (тангенс). */
export function slopeAt(x, z, e = 0.8) {
  return Math.hypot(groundH(x + e, z) - groundH(x - e, z), groundH(x, z + e) - groundH(x, z - e)) / (2 * e);
}
// стволы деревьев и валуны: круги, разложенные по клеткам
const HASH = new Map();
const HCELL = 6;
const hkey = (x, z) => Math.floor(x / HCELL) * 4096 + Math.floor(z / HCELL);
/** Преграда-круг (ствол, валун, столб): сквозь неё не пройти. */
export function addBlock(x, z, r) {
  const c = { x, z, r };
  for (let i = Math.floor((x - r) / HCELL); i <= Math.floor((x + r) / HCELL); i++)
    for (let j = Math.floor((z - r) / HCELL); j <= Math.floor((z + r) / HCELL); j++) {
      const k = i * 4096 + j;
      if (!HASH.has(k)) HASH.set(k, []);
      HASH.get(k).push(c);
    }
  return c;
}
// столбы стоят и на сервере (звери их обходят), а не только у игрока
for (const [x, z, w] of STOLBY) addBlock(x, z, w * 0.42);
/** Сюда зверю нельзя (для сетки проходимости зверей, shared/herd.js): столбы с запасом. */
export const navBlock = (x, z) => STOLBY.some(([sx, sz, w]) => (x - sx) ** 2 + (z - sz) ** 2 < (w * 0.6 + 2) ** 2);
export function blocksAt(x, z) {
  let out = null;
  for (const b of BOXES) if (inBox(b, x, z)) (out ||= []).push(b);
  for (const c of CIRCLES) if ((x - c.x) ** 2 + (z - c.z) ** 2 < c.r * c.r) (out ||= []).push(c);
  const cell = HASH.get(hkey(x, z));
  if (cell) for (const c of cell) if ((x - c.x) ** 2 + (z - c.z) ** 2 < c.r * c.r) (out ||= []).push(c);
  return out;
}
/**
 * Можно ли стоять в точке: дно долины, склон не круче steep, вода не глубже deep, не внутри преграды.
 * По умолчанию — правила зверя; у охотника свои (canWalk). Лёд держит всех.
 */
export function canStand(x, z, skip = null, deep = WADE, steep = STEEP) {
  for (const b of BOXES) if (inBox(b, x, z) && !(skip && skip.includes(b))) return false;
  for (const c of CIRCLES) if ((x - c.x) ** 2 + (z - c.z) ** 2 < c.r * c.r && !(skip && skip.includes(c))) return false;
  const cell = HASH.get(hkey(x, z));
  if (cell) for (const c of cell) if ((x - c.x) ** 2 + (z - c.z) ** 2 < c.r * c.r && !(skip && skip.includes(c))) return false;
  if (valleyD(x, z) > 9) return false;
  const h = groundH(x, z);
  if (h < -deep) return false;
  return slopeAt(x, z) < steep;
}
/** Может ли здесь идти охотник: в полынью по пояс и по склонам до 45°. */
export const canWalk = (x, z, skip = null) => canStand(x, z, skip, WADE_HUNTER, STEEP_HUNTER);

/** Гарь: насколько точка в старом пожаре (0…1) — там сухостой вместо живого леса. */
export function burnK(x, z) {
  const d = Math.hypot(x - BURN.x, (z - BURN.z) * 1.15);
  return sstep(BURN.r + 14, BURN.r - 18, d + 22 * (fbm2(x * 0.02 + 9, z * 0.02 + 1, 2) - 0.5));
}
// ── лес: где он растёт и насколько густо (0…1) ──
export function woodK(x, z) {
  if (!RIVER_F) prep();
  const dv = valleyD(x, z);
  if (dv > 70) return 0;
  let k = sstep(0.36, 0.54, fbm2(x * 0.0102 + 7, z * 0.0102 + 29, 3));
  k = Math.max(k, sstep(-70, -32, dv)); // у стен долины тайга сплошная
  const dm = Math.hypot(x - MEADOW.x, z - MEADOW.z);
  k *= sstep(MEADOW.r - 14, MEADOW.r + 10, dm + 16 * (fbm2(x * 0.03 + 3, z * 0.03 + 8, 2) - 0.5));
  k *= sstep(CORDON.r + 2, CORDON.r + 16, Math.hypot(x - CORDON.x, z - CORDON.z));
  k *= sstep(3.5, 9, sample(TRAIL_D, x, z));
  k *= sstep(riverW(x, z) + 3, riverW(x, z) + 13, sample(RIVER_F, x, z));
  k *= sstep(-3, -15, lakeD(x, z));
  k *= sstep(LICK.r + 6, LICK.r + 22, Math.hypot(x - LICK.x, z - LICK.z));
  k *= sstep(6, 14, Math.hypot(x - TOWER.x, z - TOWER.z));
  k *= sstep(SPRING.r + 4, SPRING.r + 14, Math.hypot(x - SPRING.x, z - SPRING.z));
  // в гари живого леса мало: редкий подрост; на сопке у столбов — редколесье
  k *= 1 - 0.75 * burnK(x, z);
  k *= 1 - 0.55 * sstep(LOOKOUT.r * 0.9, LOOKOUT.r * 0.35, Math.hypot(x - LOOKOUT.x, z - LOOKOUT.z));
  return k;
}

/** Места пади: подписи на карте и в углу экрана. */
export const PLACES = [
  { id: 'cordon', name: 'Зимовье', x: CORDON.x, z: CORDON.z, r: 34, hint: 'Зимовье охотника: здесь сдают трофеи и берут снаряжение, в печи — огонь' },
  { id: 'meadow', name: 'Ерник', x: MEADOW.x, z: MEADOW.z, r: MEADOW.r + 6, hint: 'Ерник: заснеженная поляна в карликовой берёзе — здесь кормятся лоси' },
  { id: 'ford', name: 'Ледовая переправа', x: FORD.x, z: FORD.z, r: 22, hint: 'Ледовая переправа: зимник идёт по льду Студёной — здесь сходятся все следы' },
  { id: 'lick', name: 'Солонец', x: LICK.x, z: LICK.z, r: 30, hint: 'Солонец: лоси и косули приходят лизать соль на заре и в сумерках. Рядом — лабаз' },
  { id: 'lake', name: 'Ледяное озеро', x: LAKE.x, z: LAKE.z, r: LAKE.r + 22, hint: 'Ледяное озеро: лёд держит, по нему тянутся следы через всю падь' },
  { id: 'spring', name: 'Тёплый ключ', x: SPRING.x, z: SPRING.z, r: 26, hint: 'Тёплый ключ: исток не замерзает и парит — сюда звери ходят на водопой' },
  { id: 'stolby', name: 'Каменные столбы', x: LOOKOUT.x, z: LOOKOUT.z, r: 56, hint: 'Каменные столбы: гранитные останцы на сопке — здесь держится рысь' },
  { id: 'burn', name: 'Гарь', x: BURN.x, z: BURN.z, r: BURN.r, hint: 'Гарь: сухостой старого пожара, зайцы в подросте — и волки за ними' },
  { id: 'ravine', name: 'Волчья балка', x: 18, z: -196, r: 40, hint: 'Волчья балка: глухой распадок под северной стеной — логово стаи' }
];
export function placeAt(x, z) {
  for (const p of PLACES) if ((x - p.x) ** 2 + (z - p.z) ** 2 < p.r * p.r) return p;
  return null;
}

/** Край мира для ходьбы и карты. */
export const BOUNDS = { x0: -300, x1: 300, z0: -300, z1: 290 };
export const MAP_VIEW = { x0: -290, x1: 290, z0: -276, z1: 264 };
/** Где появляются охотники: двор зимовья, полукругом у крыльца. */
export const SPAWNS = [[11, 0], [11.6, 2.6], [11.6, -2.6], [13.6, 1.3], [13.6, -1.3], [13, 4.4], [13, -4.4], [15.6, 0]].map(([f, r]) => cordonAt(f, r));

// ── звери пади: где они бывают и как проходит их день (shared/herd.js) ──
/** Места, куда ходят звери: [x, z, радиус]. */
export const HAUNTS = {
  meadowC: [-80, 16, 30], meadowN: [-92, -34, 22], meadowS: [-64, 66, 20], meadowW: [-138, 10, 18],
  lick: [138, -26, 8], lickE: [168, -36, 14], spring: [-40, -108, 6], springW: [-70, -100, 10],
  ford: [16, 50, 9], riverS: [58, 168, 10], riverN: [-16, -60, 10],
  lakeS: [-106, -98, 12], lakeW: [-176, -150, 14], lakeIce: [-118, -152, 18],
  woodN: [-26, -168, 26], woodNW: [-200, -84, 26], woodW: [-214, 46, 24], woodS: [-86, 206, 22], woodE: [206, 40, 26],
  woodNE: [196, -112, 22], woodSE: [76, 212, 18], woodC: [30, -8, 20], woodCE: [86, -64, 22],
  burnC: [152, 148, 26], burnN: [172, 92, 18], burnW: [100, 128, 18],
  stolby: [104, -154, 12], stolbyE: [154, -176, 10], ravine: [18, -196, 14],
  forms: [-36, 110, 22], formsE: [118, 96, 18], pines: [-160, -10, 16], cordonN: [-128, 92, 16]
};
/**
 * Стада и одиночки — как у кряжа (shared/ridge.js): list — кто в группе; day — распорядок [с какого часа, место, занятие];
 * r — насколько широко держатся, м; only — показывается только в эти часы.
 */
export const HERDS = [
  // лоси: бык и пара с ерника; на заре и в сумерках — солонец, днём лежат в ельнике
  { id: 'sokhaty', list: ['moose'], r: 6,
    day: [[4.8, 'lick', 'graze'], [7.6, 'woodCE', 'graze'], [10.4, 'woodNE', 'rest'], [16.2, 'lickE', 'graze'], [18.4, 'lick', 'graze'], [21.2, 'woodNE', 'rest']] },
  { id: 'yernik', list: ['moose', 'moose'], r: 9,
    day: [[5, 'meadowC', 'graze'], [8.2, 'spring', 'drink'], [9.2, 'meadowN', 'graze'], [11, 'woodNW', 'rest'], [16.4, 'meadowS', 'graze'], [19.2, 'meadowC', 'graze'], [22, 'woodW', 'rest']] },
  { id: 'roeA', list: ['roe', 'roe', 'roe'], r: 8,
    day: [[5, 'lickE', 'graze'], [7, 'lick', 'graze'], [9.6, 'woodCE', 'rest'], [16.8, 'lick', 'graze'], [19, 'burnW', 'graze'], [21.4, 'woodCE', 'rest']] },
  { id: 'roeB', list: ['roe', 'roe'], r: 7,
    day: [[5.2, 'meadowW', 'graze'], [8.6, 'pines', 'graze'], [11, 'woodW', 'rest'], [17, 'meadowW', 'graze'], [20.6, 'woodW', 'rest']] },
  { id: 'foxA', list: ['fox'], r: 5, day: [[4.6, 'meadowS', 'roam'], [8.4, 'forms', 'roam'], [11, 'woodS', 'rest'], [16.4, 'meadowC', 'roam'], [20, 'forms', 'roam'], [23, 'woodS', 'rest']] },
  { id: 'pack', list: ['wolf', 'wolf', 'wolf', 'wolf'], r: 10, file: true,
    day: [[0, 'burnN', 'roam'], [4.2, 'ravine', 'rest'], [17.2, 'woodN', 'roam'], [18.8, 'lakeIce', 'roam'], [20.4, 'riverN', 'roam'], [22.2, 'burnC', 'roam']] },
  // рысь: ночью и в сумерках ходит по гари за зайцами, днём лежит у столбов
  { id: 'rys', list: ['lynx'], r: 4,
    day: [[0, 'formsE', 'roam'], [5.6, 'stolby', 'rest'], [16.6, 'stolbyE', 'roam'], [18.6, 'burnN', 'roam'], [21.6, 'formsE', 'roam']] },
  { id: 'glukhar', list: ['grouse'], r: 3,
    day: [[0, 'pines', 'rest'], [7.6, 'pines', 'graze'], [11, 'woodNW', 'rest'], [15.6, 'pines', 'graze'], [19.6, 'pines', 'rest']] },
  { id: 'hareA', list: ['hare'], r: 9, day: [[0, 'forms', 'rest'], [5, 'meadowS', 'graze'], [8, 'forms', 'rest'], [18, 'meadowS', 'graze'], [22, 'forms', 'rest']] },
  { id: 'hareB', list: ['hare'], r: 9, day: [[0, 'formsE', 'rest'], [5.4, 'burnW', 'graze'], [8.4, 'formsE', 'rest'], [17.6, 'burnW', 'graze'], [22, 'formsE', 'rest']] },
  { id: 'sounder', list: ['boar', 'boar', 'boar'], r: 9,
    day: [[0, 'springW', 'graze'], [5.8, 'woodN', 'rest'], [17.8, 'spring', 'drink'], [18.8, 'springW', 'graze']] }
];
