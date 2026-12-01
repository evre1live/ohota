// ОХОТА — рельеф «Рябинового кряжа»: осенняя горная долина. Чистая математика без зависимостей от браузера:
// по ней строится мир у игрока (client/loc/ridge.js) и ходят звери на сервере (shared/herd.js).
//
// Оси: x — на восток, z — на юг (север — в сторону −z), метры. Вода везде на уровне y = 0: река течёт с севера,
// от водопада под скальной стеной, через всю долину на юг и впадает в Зеркальное озеро. Западный берег — кордон
// егеря и Маралья падь (большая поляна), восточный — скальный отрог с дозорной вышкой и Волчий лог.
// Через реку — мост на тропе и Каменный брод севернее.
import { clamp, lerp, sstep, fbm2, TAU } from './noise.js';

/** Долина — неровный овал; за его краем склоны уходят в горы. */
export const VALLEY = { x: 0, z: 0, a: 262, b: 246 };
/** Кордон егеря: сруб с крыльцом, лавка, стол с картой. ry — куда смотрит фасад (на северо-восток, к тропе). */
export const CORDON = { x: -174, z: 150, y: 0, r: 20, ry: -0.72 };
/** Точка двора кордона: f — метры вперёд от середины сруба (куда смотрит фасад), s — вправо (если стоять к срубу спиной). */
export const cordonAt = (f, s = 0) => {
  const fx = -Math.sin(CORDON.ry), fz = -Math.cos(CORDON.ry);
  return [CORDON.x + fx * f - fz * s, CORDON.z + fz * f + fx * s];
};
/** Маралья падь — большая поляна на западном берегу. */
export const MEADOW = { x: -112, z: -50, r: 80 };
/** Зеркальное озеро на юге долины. */
export const LAKE = { x: 36, z: 190, r: 43 };
/** Скальный отрог с дозорной вышкой на восточном берегу. */
export const LOOKOUT = { x: 158, z: -82, top: 25, r: 44 };
/** Каменный брод: мель с валунами, по которой переходят и звери, и охотники. */
export const FORD = { x: 31, z: -52, r: 17 };
/** Мост: настил поперёк реки (вдоль оси x) на высоте DECK_Y. */
export const DECK_Y = 2.0;
export const BRIDGE = { x0: -38.5, x1: -9.5, z0: 64.6, z1: 67.4 };
/** Омут под водопадом и сам водопад: кромка стены (z) и её высота. */
export const POOL = { x: 66, z: -250, r: 15 };
export const FALL = { x: 66, z: -266.5, top: 31 };
/** Насколько глубоко можно зайти в воду пешком, м. */
export const WADE = 0.62; // зверь входит в воду по колено
export const WADE_HUNTER = 1.15; // охотник — по пояс
export const STEEP = 0.86; // склон круче этого (тангенс; 40°) не одолеть зверю
export const STEEP_HUNTER = 1.0; // охотник лезет чуть круче (45°), только медленно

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
/** Русло реки: от водопада на севере до озера. */
export const RIVER_PTS = [[66, -258], [68, -214], [74, -170], [56, -118], [34, -62], [22, -18], [-2, 22], [-22, 48], [-24, 66], [-28, 88], [-40, 116], [-22, 146], [8, 166], [30, 182]];
export const RIVER = smooth(RIVER_PTS, 8);
/** Тропы: главная — от кордона через мост к вышке; к пади; к озеру; от пади к броду. */
export const TRAILS = {
  main: [[-166, 141], [-146, 124], [-118, 108], [-86, 90], [-58, 74], [-38.5, 66], [-9.5, 66], [12, 58], [40, 36], [70, 8], [98, -22], [124, -44], [150, -52], [172, -66], [174, -86], [162, -92]],
  meadow: [[-86, 90], [-94, 58], [-104, 22], [-110, -14], [-112, -44]],
  lake: [[-146, 124], [-120, 150], [-84, 172], [-44, 186], [-14, 196]],
  ford: [[-104, 22], [-66, -8], [-22, -38], [14, -50], [31, -52], [52, -54], [80, -40], [98, -22]]
};
const TRAIL_LINES = Object.values(TRAILS).map((t) => smooth(t, 6));

// ── поля расстояний: считаются один раз, дальше — быстрый поиск по сетке ──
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
// Поля расстояний (до реки, до троп) считаются при первом обращении, а не при загрузке модуля: на странице другой
// локации (и в комнатах сервера на другой локации) кряж не нужен, а его поля — полсекунды счёта.
let RIVER_F = null;
let TRAIL_D = null;
let TRAIL_H = null;
/** Метры до середины русла. */
export const riverD = (x, z) => (RIVER_F || prep(), sample(RIVER_F, x, z));
/** Полуширина реки в этом месте: у брода она разливается шире. */
export const riverW = (x, z) => 5.4 + 1.9 * fbm2(x * 0.031 + 2, z * 0.031 + 5, 2) + 4.5 * fordK(x, z) + 0;
/** Насколько точка — «брод»: мелко и широко. */
export function fordK(x, z) {
  return Math.exp(-((x - FORD.x) ** 2 + (z - FORD.z) ** 2) / (FORD.r * FORD.r * 0.9));
}

/** Метры за край долины: больше нуля — уже склон гор, меньше — дно долины. */
export function valleyD(x, z) {
  const dx = x - VALLEY.x, dz = z - VALLEY.z;
  const th = Math.atan2(dz, dx);
  const R = 1 + 0.06 * Math.sin(3 * th + 0.7) + 0.045 * Math.sin(5 * th + 2.2) + 0.03 * Math.sin(8 * th + 4.1) + 0.02 * Math.sin(13 * th + 1.3);
  return (Math.hypot(dx / VALLEY.a, dz / VALLEY.b) / R - 1) * 254;
}
/** Берег озера: метры до кромки (больше нуля — вода). */
export function lakeD(x, z) {
  const dx = x - LAKE.x, dz = z - LAKE.z;
  const th = Math.atan2(dz, dx);
  return LAKE.r * (1 + 0.13 * Math.sin(3 * th + 0.5) + 0.07 * Math.sin(5 * th + 1.9) + 0.04 * Math.sin(9 * th + 3.3)) - Math.hypot(dx, dz);
}

/** Отрог с вышкой: вытянутый с востока скальный мыс с ровной макушкой; к югу и западу обрывается круто. */
function spurH(x, z) {
  const dx = x - LOOKOUT.x, dz = z - LOOKOUT.z;
  // вытянут на восток, к стене долины: там он сливается со склоном
  const ex = dx > 0 ? dx * 0.42 : dx;
  const d = Math.hypot(ex, dz * 1.05);
  if (d > LOOKOUT.r * 1.8) return 0;
  const n = fbm2(x * 0.045 + 13, z * 0.045 + 4, 3);
  const edge = LOOKOUT.r * (0.74 + 0.36 * n);
  // плечо: с макушки — уступом вниз, потом осыпь
  const k = sstep(edge + 13, edge - 9, d);
  return LOOKOUT.top * Math.pow(k, 0.72) * (0.9 + 0.2 * n);
}

/** Земля без воды, троп и построек: дно долины, поляна, отрог, горы. */
function landH(x, z) {
  const dv = valleyD(x, z);
  let h = 3.4 + 5.2 * (fbm2(x * 0.011 + 5, z * 0.011 + 9, 3) - 0.5) + 1.7 * (fbm2(x * 0.046, z * 0.046 + 3, 2) - 0.5);
  h += -z * 0.011;
  // низины не опускаются до воды: в долине нет случайных луж — только река и озеро
  if (h < 1.9) h = 1.9 + 0.22 * (h - 1.9);
  // Маралья падь: ровнее и чуть ниже окрестного леса — пологая чаша
  const dm = Math.hypot(x - MEADOW.x, z - MEADOW.z);
  const km = sstep(MEADOW.r + 30, MEADOW.r - 24, dm);
  if (km > 0) h = lerp(h, 3.6 - z * 0.011 + 1.1 * (fbm2(x * 0.03 + 7, z * 0.03 + 1, 2) - 0.5), 0.8 * km);
  // холмы у стен долины: лес поднимается к скалам
  h += 13 * Math.pow(sstep(-78, 2, dv), 1.7) * (0.6 + 0.7 * fbm2(x * 0.02 + 3, z * 0.02 + 7, 2));
  const sp = spurH(x, z);
  if (sp > 0) h += sp;
  if (dv > -12) {
    // стена долины и горы за ней: уступ скал, плечи и острые гребни
    const north = sstep(0.1, 0.75, -(z - VALLEY.z) / (Math.hypot(x - VALLEY.x, z - VALLEY.z) || 1));
    const wall = fbm2(x * 0.017 + 40, z * 0.017 + 12, 3);
    h += (20 + 42 * north) * sstep(-12, 34 + 16 * wall, dv) * (0.62 + 0.6 * wall);
    const m = fbm2(x * 0.0046 + 1, z * 0.0046 + 11, 3);
    h += 62 * sstep(26, 300, dv) * (0.3 + 1.25 * m);
    const rg = 1 - Math.abs(2 * fbm2(x * 0.0074 + 20, z * 0.0074 + 5, 3) - 1);
    h += (96 + 70 * north) * sstep(110, 470, dv) * rg * rg * rg * (0.35 + 1.1 * m);
  }
  return h;
}

// высота троп: земля под тропой, сглаженная вдоль пути; у моста — на уровне настила
const TRAIL_PTS = [];
{
  const pin = (p) => Math.abs(p[1] - 66) < 3 && p[0] > BRIDGE.x0 - 14 && p[0] < BRIDGE.x1 + 14;
  for (const line of TRAIL_LINES) {
    const hs = line.map((p) => landH(p[0], p[1]));
    // вода под тропой: тропа туда не опускается (брод — отдельно)
    for (let pass = 0; pass < 2; pass++) for (let i = 1; i < hs.length - 1; i++) hs[i] = (hs[i - 1] + 2 * hs[i] + hs[i + 1]) / 4;
    for (let i = 0; i < line.length; i++) if (pin(line[i])) hs[i] = lerp(DECK_Y, hs[i], sstep(4, 14, Math.min(Math.abs(line[i][0] - BRIDGE.x0), Math.abs(line[i][0] - BRIDGE.x1))));
    // у кордона тропа выходит прямо со двора
    for (let i = 0; i < line.length; i++) hs[i] = lerp(landH(CORDON.x, CORDON.z), hs[i], sstep(CORDON.r - 4, CORDON.r + 22, Math.hypot(line[i][0] - CORDON.x, line[i][1] - CORDON.z)));
    // крутизна тропы не больше 0,3: срезаем подъёмы в обе стороны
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
        // грубый отсев: дальние звенья не считаем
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
/** Площадка вышки на макушке отрога: ровная. */
export const TOWER = { x: 162, z: -93, y: 0, h: 9.5, half: 2.2 };
TOWER.y = +(landH(TOWER.x, TOWER.z) - 0.4).toFixed(2);

/**
 * Ширина берегового откоса, м. По три с лишним метра на метр высоты берега: уклон выходит пологим, и к воде можно
 * спуститься в любом месте (раньше было полтора метра на метр — берега получались круче, чем может идти охотник,
 * и река была непроходима даже на броде: в воду пускала только тропа). У моста берег прежний, крутой: настил
 * лежит на его кромках.
 */
function bankW(h, x, z) {
  const up = Math.max(0, h);
  const bk = sstep(30, 16, Math.hypot(x - (BRIDGE.x0 + BRIDGE.x1) / 2, z - (BRIDGE.z0 + BRIDGE.z1) / 2));
  return lerp(Math.min(48, 6 + 3.3 * up), Math.min(40, 5 + 1.5 * up), bk);
}
/** Высота земли (и дна) в точке. */
export function groundH(x, z) {
  if (!RIVER_F) prep();
  let h = landH(x, z);
  // двор кордона и площадка под вышкой — ровные
  const dc = Math.hypot(x - CORDON.x, z - CORDON.z);
  if (dc < CORDON.r + 12) h = lerp(h, CORDON.y, sstep(CORDON.r + 12, CORDON.r - 2, dc));
  const dt = Math.hypot(x - TOWER.x, z - TOWER.z);
  if (dt < 13) h = lerp(h, TOWER.y, sstep(13, 6, dt));
  // тропа: срезана и подсыпана до своей высоты
  const td = sample(TRAIL_D, x, z);
  if (td < 6.5) h = lerp(h, sample(TRAIL_H, x, z), sstep(6.5, 2.2, td));
  // река
  const rd = sample(RIVER_F, x, z);
  const w0 = rd < 70 ? riverW(x, z) : 0;
  const bank = rd < 70 ? bankW(h, x, z) : 0;
  if (rd < w0 + bank) {
    const w = w0;
    const fk = fordK(x, z);
    // под водопадом — глубокий омут; на броде — по щиколотку; в остальном русле — по пояс: охотник перейдёт вброд
    // где угодно, только медленно (WADE_HUNTER), а зверю глубоко — стадо ходит через брод (WADE)
    const deep = lerp(0.52 + 0.3 * fbm2(x * 0.05 + 8, z * 0.05, 2), 0.24, Math.min(1, fk * 1.25));
    if (rd < w) {
      const q = rd / w;
      h = -0.12 - deep * Math.pow(1 - q * q, 0.8) + 0.1 * (fbm2(x * 0.4, z * 0.4, 2) - 0.5);
    } else {
      // берег: чем выше земля вокруг, тем шире откос — чтобы к воде можно было спуститься
      const k = sstep(w, w + bank, rd);
      h = lerp(-0.12, h, k * k * (3 - 2 * k) * 0.6 + k * 0.4);
    }
  }
  // омут под водопадом и скальная стена, с которой он падает
  const pd = Math.hypot(x - POOL.x, z - POOL.z);
  if (pd < POOL.r + 8) h = Math.min(h, lerp(h, -0.12 - 2.7 * sstep(POOL.r, POOL.r * 0.3, pd), sstep(POOL.r + 8, POOL.r - 1, pd)));
  const fz = z - FALL.z;
  if (fz < 3 && Math.abs(x - FALL.x) < 60) h = Math.max(h, FALL.top * sstep(1.6, -3.6, fz) * sstep(58, 30, Math.abs(x - FALL.x)));
  // озеро
  const ld = lakeD(x, z);
  if (ld > -14) {
    if (ld > 0) h = Math.min(h, -0.12 - 5.6 * Math.pow(sstep(0, LAKE.r * 0.8, ld), 0.9) + 0.25 * (fbm2(x * 0.09, z * 0.09 + 4, 2) - 0.5) * sstep(2, 10, ld));
    else h = Math.min(h, lerp(-0.12, h, sstep(0, 14, -ld)));
  }
  return h;
}

// ── настилы и преграды ──
export const DECKS = [{ id: 'bridge', x0: BRIDGE.x0, x1: BRIDGE.x1, z0: BRIDGE.z0, z1: BRIDGE.z1, along: 'x' }];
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
export function deckAt(x, z, m = 0) {
  for (const d of DECKS) if (x >= d.x0 + m && x <= d.x1 - m && z >= d.z0 + m && z <= d.z1 - m) return d;
  return null;
}
export const standY = (x, z) => (deckAt(x, z, -0.05) ? DECK_Y : groundH(x, z));
/** Крутизна склона в точке (тангенс). */
export function slopeAt(x, z, e = 0.8) {
  return Math.hypot(groundH(x + e, z) - groundH(x - e, z), groundH(x, z + e) - groundH(x, z - e)) / (2 * e);
}
// стволы деревьев и валуны: круги, разложенные по клеткам (их тысячи — искать по списку нельзя)
const HASH = new Map();
const HCELL = 6;
const hkey = (x, z) => Math.floor(x / HCELL) * 4096 + Math.floor(z / HCELL);
/** Преграда-круг (ствол, валун): сквозь неё не пройти. */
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
export function blocksAt(x, z) {
  let out = null;
  for (const b of BOXES) if (inBox(b, x, z)) (out ||= []).push(b);
  for (const c of CIRCLES) if ((x - c.x) ** 2 + (z - c.z) ** 2 < c.r * c.r) (out ||= []).push(c);
  const cell = HASH.get(hkey(x, z));
  if (cell) for (const c of cell) if ((x - c.x) ** 2 + (z - c.z) ** 2 < c.r * c.r) (out ||= []).push(c);
  return out;
}
const EDGE = 0.12;
const onDeck = (x, z) => !!(deckAt(x - EDGE, z - EDGE) && deckAt(x + EDGE, z - EDGE) && deckAt(x - EDGE, z + EDGE) && deckAt(x + EDGE, z + EDGE));
/**
 * Можно ли стоять в точке: дно долины, склон не круче steep, вода не глубже deep, не внутри преграды.
 * По умолчанию — правила зверя (по колено, 40°); у охотника свои (canWalk).
 */
export function canStand(x, z, skip = null, deep = WADE, steep = STEEP) {
  for (const b of BOXES) if (inBox(b, x, z) && !(skip && skip.includes(b))) return false;
  for (const c of CIRCLES) if ((x - c.x) ** 2 + (z - c.z) ** 2 < c.r * c.r && !(skip && skip.includes(c))) return false;
  const cell = HASH.get(hkey(x, z));
  if (cell) for (const c of cell) if ((x - c.x) ** 2 + (z - c.z) ** 2 < c.r * c.r && !(skip && skip.includes(c))) return false;
  if (onDeck(x, z)) return true;
  // у моста с настила не шагнуть в реку: под мостом глубоко
  if (valleyD(x, z) > 9) return false;
  const h = groundH(x, z);
  if (h < -deep) return false;
  return slopeAt(x, z) < steep;
}
/** Может ли здесь идти охотник: вброд по пояс и по склонам до 45°. */
export const canWalk = (x, z, skip = null) => canStand(x, z, skip, WADE_HUNTER, STEEP_HUNTER);

// ── лес: где он растёт и насколько густо (0…1). Нужен и расстановке деревьев, и зверям: в лесу их хуже видно ──
export function woodK(x, z) {
  if (!RIVER_F) prep();
  const dv = valleyD(x, z);
  if (dv > 70) return 0;
  let k = sstep(0.4, 0.58, fbm2(x * 0.0105 + 31, z * 0.0105 + 17, 3));
  k = Math.max(k, sstep(-64, -30, dv)); // у стен долины лес сплошной
  const dm = Math.hypot(x - MEADOW.x, z - MEADOW.z);
  k *= sstep(MEADOW.r - 12, MEADOW.r + 12, dm + 16 * (fbm2(x * 0.03 + 3, z * 0.03 + 8, 2) - 0.5));
  k *= sstep(CORDON.r + 2, CORDON.r + 16, Math.hypot(x - CORDON.x, z - CORDON.z));
  k *= sstep(3.5, 9, sample(TRAIL_D, x, z));
  k *= sstep(riverW(x, z) + 2, riverW(x, z) + 12, sample(RIVER_F, x, z));
  k *= sstep(-3, -15, lakeD(x, z));
  k *= sstep(9, 20, Math.hypot(x - TOWER.x, z - TOWER.z));
  return k;
}

/** Места долины: подписи на карте и в углу экрана. */
export const PLACES = [
  { id: 'cordon', name: 'Кордон', x: CORDON.x, z: CORDON.z, r: 34, hint: 'Кордон егеря: здесь сдают трофеи и берут снаряжение' },
  { id: 'meadow', name: 'Маралья падь', x: MEADOW.x, z: MEADOW.z, r: MEADOW.r + 6, hint: 'Маралья падь: на рассвете и под вечер сюда выходит пастись стадо' },
  { id: 'bridge', name: 'Мост', x: -24, z: 66, r: 20, hint: 'Мост через Рябинку: дальше тропа поднимается к дозорной вышке' },
  { id: 'ford', name: 'Каменный брод', x: FORD.x, z: FORD.z, r: 26, hint: 'Каменный брод: здесь стадо переходит реку — ищите следы на отмели' },
  { id: 'lake', name: 'Зеркальное озеро', x: LAKE.x, z: LAKE.z, r: LAKE.r + 22, hint: 'Зеркальное озеро: к воде на заре приходят маралы и косули' },
  { id: 'tower', name: 'Дозорная вышка', x: TOWER.x, z: TOWER.z, r: 34, hint: 'Дозорная вышка: с неё в бинокль видна вся долина' },
  { id: 'falls', name: 'Водопад', x: 66, z: -226, r: 44, hint: 'Водопад Серебряная нить: под скалой — омут, вокруг — глухой ельник' },
  { id: 'log', name: 'Волчий лог', x: 108, z: 96, r: 62, hint: 'Волчий лог: в сумерках здесь слышен вой' }
];
export function placeAt(x, z) {
  for (const p of PLACES) if ((x - p.x) ** 2 + (z - p.z) ** 2 < p.r * p.r) return p;
  return null;
}

/** Край мира для ходьбы и карты. */
export const BOUNDS = { x0: -300, x1: 300, z0: -300, z1: 290 };
export const MAP_VIEW = { x0: -290, x1: 290, z0: -276, z1: 264 };
/** Где появляются охотники: двор кордона, полукругом у крыльца. */
export const SPAWNS = [[11, 0], [11.6, 2.6], [11.6, -2.6], [13.6, 1.3], [13.6, -1.3], [13, 4.4], [13, -4.4], [15.6, 0]].map(([f, r]) => cordonAt(f, r));

// ── звери долины: где они бывают и как проходит их день (shared/herd.js) ──
/** Места, куда ходят звери: [x, z, радиус]. */
export const HAUNTS = {
  meadowC: [-112, -48, 30], meadowN: [-128, -98, 24], meadowS: [-92, 6, 22], meadowW: [-168, -40, 20],
  fordW: [8, -50, 9], fordE: [54, -54, 9], woodNW: [-178, -128, 26], woodW: [-208, 30, 24], woodN: [-40, -170, 28],
  gladeE: [112, 22, 22], woodE: [176, 60, 26], woodNE: [130, -160, 24], riverN: [38, -128, 10],
  lakeN: [20, 140, 12], lakeW: [-22, 196, 10], lakeE: [92, 176, 12], woodS: [-96, 206, 22], woodSE: [150, 150, 24],
  trailW: [-104, 104, 16], cordonN: [-150, 84, 18], bridgeE: [18, 86, 16], log: [108, 96, 24], logS: [78, 132, 18],
  spurS: [128, -14, 18], fallsS: [50, -198, 14], deepN: [-110, -196, 22],
  // глухариный ток — поляна в Северном бору; заячьи лёжки — опушки у пади и за бродом
  lek: [-52, -150, 5], forms: [-150, -70, 26], formsE: [96, -24, 22],
  // ягодник в Северо-восточном бору (медведь), его лёжка в глуши; кабаньи пороища на лугу у Северного бора
  berry: [95, -172, 12], den: [100, -200, 10], rootN: [-86, -128, 18]
};
/**
 * Стада и одиночки. list — кто в группе; day — распорядок: [с какого часа, место, занятие]
 * (graze — пасутся, drink — пьют, rest — стоят в укрытии, roam — бродят); r — насколько широко держатся, м.
 * only — зверь показывается только в эти часы ([с, до], …), в остальное время его в долине нет.
 */
export const HERDS = [
  { id: 'padj', list: ['maral', 'maralka', 'maralka', 'maralka', 'maralka'], r: 15,
    day: [[4.8, 'meadowC', 'graze'], [9.2, 'fordW', 'drink'], [10.2, 'woodNW', 'rest'], [16.6, 'meadowN', 'graze'], [19.4, 'meadowC', 'graze'], [21.6, 'meadowW', 'rest']] },
  { id: 'brod', list: ['maral', 'maralka', 'maralka', 'maralka'], r: 13,
    day: [[4.6, 'gladeE', 'graze'], [7.6, 'fordE', 'drink'], [8.3, 'meadowS', 'graze'], [11, 'woodW', 'rest'], [17.2, 'meadowS', 'graze'], [18.6, 'fordW', 'drink'], [19.3, 'gladeE', 'graze'], [22, 'woodE', 'rest']] },
  { id: 'bull', list: ['maral'], r: 6,
    day: [[5, 'lakeN', 'drink'], [6.4, 'bridgeE', 'graze'], [10, 'woodSE', 'rest'], [17.5, 'lakeE', 'graze'], [19.6, 'lakeN', 'drink'], [21, 'woodSE', 'rest']] },
  { id: 'roeA', list: ['roe', 'roe'], r: 7,
    day: [[4.8, 'trailW', 'graze'], [8.6, 'cordonN', 'graze'], [11, 'woodW', 'rest'], [17, 'trailW', 'graze'], [20.4, 'woodS', 'rest']] },
  { id: 'roeB', list: ['roe', 'roe', 'roe'], r: 8,
    day: [[5, 'lakeW', 'drink'], [6.2, 'woodS', 'graze'], [11, 'woodS', 'rest'], [16.8, 'lakeW', 'graze'], [20.6, 'woodS', 'rest']] },
  { id: 'roeC', list: ['roe', 'roe'], r: 7,
    day: [[5.2, 'spurS', 'graze'], [9, 'riverN', 'drink'], [10.4, 'woodNE', 'rest'], [17.4, 'spurS', 'graze'], [21, 'woodNE', 'rest']] },
  { id: 'foxA', list: ['fox'], r: 5, day: [[4.6, 'meadowS', 'roam'], [8.4, 'trailW', 'roam'], [11, 'woodW', 'rest'], [16.4, 'meadowC', 'roam'], [20, 'meadowS', 'roam'], [23, 'woodW', 'rest']] },
  { id: 'foxB', list: ['fox'], r: 5, day: [[5, 'bridgeE', 'roam'], [9, 'lakeE', 'roam'], [11.5, 'woodSE', 'rest'], [17, 'gladeE', 'roam'], [21, 'bridgeE', 'roam']] },
  // file — в пути стая идёт цепочкой, след в след
  { id: 'pack', list: ['wolf', 'wolf', 'wolf'], r: 10, file: true,
    day: [[0, 'gladeE', 'roam'], [4.4, 'log', 'rest'], [17.8, 'logS', 'roam'], [19.2, 'lakeE', 'roam'], [20.6, 'bridgeE', 'roam'], [22.4, 'spurS', 'roam']] },
  // lek — токует на поляне (только глухарь); остальное время кормится и сидит в бору
  { id: 'glukhar', list: ['grouse'], r: 3,
    day: [[4.3, 'lek', 'lek'], [7.8, 'woodN', 'graze'], [11, 'woodN', 'rest'], [16, 'deepN', 'graze'], [20.5, 'woodN', 'rest']] },
  { id: 'hareA', list: ['hare'], r: 9, day: [[0, 'forms', 'rest'], [5, 'meadowW', 'graze'], [8, 'forms', 'rest'], [18, 'meadowW', 'graze'], [22, 'forms', 'rest']] },
  { id: 'hareB', list: ['hare'], r: 9, day: [[0, 'formsE', 'rest'], [5.4, 'gladeE', 'graze'], [8.4, 'formsE', 'rest'], [17.6, 'gladeE', 'graze'], [22, 'formsE', 'rest']] },
  // медведь кормится на ягоднике на заре и под вечер, днём и ночью лежит; кабаны роют луг ночью и на заре
  { id: 'bear', list: ['bear'], r: 8,
    day: [[4.6, 'berry', 'graze'], [9.4, 'riverN', 'drink'], [10.4, 'den', 'rest'], [17.2, 'berry', 'graze'], [21.4, 'den', 'rest']] },
  { id: 'sounder', list: ['boar', 'boar', 'boar'], r: 9,
    day: [[0, 'rootN', 'graze'], [5.6, 'woodNW', 'rest'], [18.4, 'fordW', 'drink'], [19.4, 'rootN', 'graze']] },
  { id: 'king', list: ['king'], r: 5, only: [[4.8, 8.6], [18.4, 21.2]],
    day: [[4.8, 'lakeN', 'drink'], [6.2, 'lakeE', 'graze'], [8.6, 'deepN', 'rest'], [18.4, 'meadowN', 'graze'], [21.2, 'deepN', 'rest']] }
];
