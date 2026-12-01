// Природа и постройки локации. «Рябиновый кряж»: осенний лес по долине и склонам, валуны и скалы, кордон егеря,
// мост через Рябинку и дозорная вышка на отроге. «Таёжная падь» (HAS.taiga): зимняя тайга — ельник и кедры, голые
// берёзы, сухостой в гари, ерник и ивняк, Каменные столбы на сопке, зимовье с поленницей и лабаз у солонца.
// Рельеф и места берутся из модуля страницы (terrain.js), поэтому сруб, вышка и россыпь камней — общие.
//
// Деревья, кусты и камни — записи в ENV (envmodels.js): по ним встают готовые модели набора (kit.js).
// Лес на дальних склонах — дешёвые «ёлочки» и комки листвы одним куском; мост и вышка — доски и брёвна из кода
// с рисованной фактурой дерева (surface.js).
import * as THREE from 'three';
import { Batch, M, G, BATCH_MAT } from '../batch.js';
import { ENV } from '../envmodels.js';
import { farSpruce, farCrown } from '../flora.js';
import { rng, sstep, TAU, fbm2, shade } from '../util.js';
import { spot01 } from '../scatter.js';
import {
  CORDON, MEADOW, LAKE, FORD, BRIDGE, TOWER, POOL, FALL, DECK_Y, RIVER, CAMPFIRE, HAS, LOOKOUT, STOLBY, LICK, BURN, SPRING,
  groundH, valleyD, lakeD, riverD, riverW, fordK, trailD, woodK, burnK, iceK, slopeAt, addBlock, addBox, cordonAt
} from '../terrain.js';

const flat = (x, z, k = 0.62) => slopeAt(x, z, 1.2) < k;
/** Камни, вокруг которых на воде кольца пены: [x, z, поперечник]. */
export const FOAM_ROCKS = [];
/** Постройки, о которых знает игра: откуда поднимаются на вышку, где прилавок егеря. */
export const SITES = { ladder: null, stall: null, vendor: null, sign: null };

// ── зимняя тайга: ельник и кедры, голые берёзы, сухостой в гари, ерник по поляне и ивняк по берегам ──
function buildTaigaForest() {
  const r = rng(702110);
  const F = ENV.flora;
  let n = 0;
  const trunk = (x, z, s, k) => addBlock(x, z, Math.max(0.24, s * k));
  for (let i = 0; i < 90000 && n < 2300; i++) {
    const x = -286 + r() * 572;
    const z = -292 + r() * 560;
    const dv = valleyD(x, z);
    if (dv > 16) continue;
    const wd = woodK(x, z);
    const bk = burnK(x, z);
    // в гари — сухостой стоит редко, но стоит; на ерник и по берегам — редкие берёзки и ёлочки
    const snagHere = bk > 0.3 && r() < 0.14 * bk;
    const lone = !snagHere && wd < 0.05 && r() < 0.01;
    if (!snagHere && !lone && r() > wd * 0.46) continue;
    const y = groundH(x, z);
    if (y < 0.9 || iceK(x, z) > 0.05 || !flat(x, z, 0.8)) continue;
    const u = r();
    const big = 0.85 + r() * 0.5;
    const ry = spot01(x, z, 3) * TAU;
    if (snagHere) {
      if (u < 0.72) F['env-oak'].push({ x, y: y - 0.2, z, s: (7 + r() * 6) * big, ry }), trunk(x, z, 8 * big, 0.03);
      else F['env-birch'].push({ x, y: y - 0.15, z, s: (4 + r() * 3) * big, ry }), trunk(x, z, 5 * big, 0.03);
    } else if (lone) {
      if (u < 0.6) F['env-birch'].push({ x, y: y - 0.15, z, s: 8 * big, ry }), trunk(x, z, 8 * big, 0.03);
      else F['env-pine'].push({ x, y: y - 0.25, z, s: (5 + r() * 4) * big, ry }), trunk(x, z, 7 * big, 0.027);
    } else {
      // ельник у стен и пятнами по дну, кедры на увалах, берёзы — по опушкам и в распадках
      const edge = wd < 0.55;
      if (u < (edge ? 0.5 : 0.66)) F['env-pine'].push({ x, y: y - 0.25, z, s: (12 + r() * 8) * big, ry }), trunk(x, z, 15 * big, 0.027);
      else if (u < (edge ? 0.68 : 0.88)) F['env-palm'].push({ x, y: y - 0.25, z, s: (14 + r() * 6) * big, ry }), trunk(x, z, 15 * big, 0.027);
      else if (u < 0.96) F['env-birch'].push({ x, y: y - 0.15, z, s: (9 + r() * 4) * big, ry }), trunk(x, z, 10 * big, 0.028);
      else F['env-oak'].push({ x, y: y - 0.2, z, s: (8 + r() * 5) * big, ry }), trunk(x, z, 9 * big, 0.03);
    }
    n++;
  }
  // ерник и ивняк: кусты по поляне, по берегам Студёной и озера, у солонца
  let b = 0;
  for (let i = 0; i < 60000 && b < 900; i++) {
    const x = -280 + r() * 560;
    const z = -286 + r() * 548;
    if (valleyD(x, z) > 4) continue;
    const dm = Math.hypot(x - MEADOW.x, z - MEADOW.z);
    const shore = Math.min(riverD(x, z) - riverW(x, z), -lakeD(x, z));
    const yern = dm < MEADOW.r * 0.95 && r() < 0.32 * (0.6 + 0.6 * fbm2(x * 0.05, z * 0.05, 2));
    const byWater = shore > 1.5 && shore < 9 && r() < 0.3;
    const edge = woodK(x, z) > 0.04 && woodK(x, z) < 0.5 && r() < 0.12;
    if (!yern && !byWater && !edge) continue;
    if (trailD(x, z) < 2.6 || Math.hypot(x - CORDON.x, z - CORDON.z) < CORDON.r + 3) continue;
    const y = groundH(x, z);
    if (y < 0.5 || iceK(x, z) > 0.05 || !flat(x, z, 0.7)) continue;
    F['env-bush'].push({ x, y: y - 0.1, z, s: (yern ? 1.3 : 2.0) + r() * (yern ? 1.2 : 1.8), ry: r() * TAU });
    b++;
  }
  return n + b;
}

// ── лес долины ──
function buildForest() {
  if (HAS.taiga) return buildTaigaForest();
  const r = rng(301130);
  const F = ENV.flora;
  let n = 0;
  const trunk = (x, z, s, k) => addBlock(x, z, Math.max(0.24, s * k));
  for (let i = 0; i < 90000 && n < 2150; i++) {
    const x = -286 + r() * 572;
    const z = -292 + r() * 560;
    const dv = valleyD(x, z);
    if (dv > 16) continue;
    const wd = woodK(x, z);
    // на поляне и по берегам — редкие одиночные деревья: берёзы и лиственницы
    const lone = wd < 0.05 && r() < 0.012;
    if (!lone && r() > wd * 0.44) continue;
    const y = groundH(x, z);
    if (y < 0.9 || !flat(x, z, 0.8)) continue;
    // ельник у стен долины и пятнами по дну; остальное — берёза, осина и клён
    const conifer = dv > -42 || fbm2(x * 0.008 + 70, z * 0.008 + 3, 2) > 0.5;
    const u = r();
    const big = 0.85 + r() * 0.5;
    const ry = spot01(x, z, 3) * TAU;
    if (lone) {
      if (u < 0.55) F['env-birch'].push({ x, y: y - 0.15, z, s: 9.5 * big, ry }), trunk(x, z, 9.5 * big, 0.028);
      else F['env-palm'].push({ x, y: y - 0.2, z, s: 13 * big, ry }), trunk(x, z, 13 * big, 0.026);
    } else if (conifer) {
      if (u < 0.74) F['env-pine'].push({ x, y: y - 0.25, z, s: (11 + r() * 7) * big, ry }), trunk(x, z, 14 * big, 0.027);
      else if (u < 0.9) F['env-palm'].push({ x, y: y - 0.25, z, s: (11 + r() * 5) * big, ry }), trunk(x, z, 13 * big, 0.026);
      else F['env-birch'].push({ x, y: y - 0.15, z, s: (8 + r() * 3) * big, ry }), trunk(x, z, 9 * big, 0.027);
    } else {
      if (u < 0.46) F['env-birch'].push({ x, y: y - 0.15, z, s: (8 + r() * 4) * big, ry }), trunk(x, z, 10 * big, 0.027);
      else if (u < 0.8) F['env-oak'].push({ x, y: y - 0.2, z, s: (7.5 + r() * 4) * big, ry }), trunk(x, z, 9 * big, 0.036);
      else if (u < 0.92) F['env-pine'].push({ x, y: y - 0.25, z, s: (10 + r() * 6) * big, ry }), trunk(x, z, 13 * big, 0.027);
      else F['env-palm'].push({ x, y: y - 0.25, z, s: (10 + r() * 5) * big, ry }), trunk(x, z, 12 * big, 0.026);
    }
    n++;
  }
  // подлесок: рябина и кусты по опушкам, вдоль троп и у воды
  let b = 0;
  for (let i = 0; i < 40000 && b < 620; i++) {
    const x = -280 + r() * 560;
    const z = -286 + r() * 548;
    if (valleyD(x, z) > 4) continue;
    const wd = woodK(x, z);
    const td = trailD(x, z);
    const edge = wd > 0.04 && wd < 0.6; // опушка
    const byTrail = td > 2.6 && td < 7;
    const byWater = riverD(x, z) - riverW(x, z) > 1.5 && riverD(x, z) - riverW(x, z) < 7;
    if (!(edge && r() < 0.5) && !(byTrail && r() < 0.25) && !(byWater && r() < 0.2) && !(wd > 0.6 && r() < 0.05)) continue;
    const y = groundH(x, z);
    if (y < 0.7 || !flat(x, z, 0.7)) continue;
    F['env-bush'].push({ x, y: y - 0.05, z, s: 1.3 + r() * 1.5, ry: r() * TAU });
    b++;
  }
  return n + b;
}

// ── лес на склонах: до него сотни метров, поэтому дерево — три конуса или комок листвы ──
function buildSlopes(scene) {
  const B = new Batch();
  B.far = true;
  const r = rng(301131);
  // зимой: тёмный ельник, серо-бурые голые лиственницы и сизые берёзовые колки (снег на них кладёт шейдер)
  const winter = !!HAS.taiga;
  const GOLD = winter ? ['#6f6559', '#7a6e60', '#66605a'] : ['#e0a22a', '#d98f1f', '#f0b93a'];
  const FIRE = winter ? ['#8c8882', '#9a948c', '#827d78'] : ['#d9662a', '#e08a2a', '#c94f2a', '#f0b23a', '#e6c23f'];
  const SPRUCE = winter ? ['#24503a', '#204a35', '#2a573f'] : undefined;
  let n = 0;
  for (let i = 0; i < 90000 && n < 5200; i++) {
    const x = -560 + r() * 1120;
    const z = -600 + r() * 1100;
    const dv = valleyD(x, z);
    if (dv < 10 || dv > 330) continue;
    const y = groundH(x, z);
    const line = 78 + 30 * fbm2(x * 0.011 + 8, z * 0.011 + 2, 2); // граница леса гуляет по высоте
    if (y > line || y < 2) continue;
    if (Math.abs(groundH(x + 3, z) - y) > 4.4 || Math.abs(groundH(x, z + 3) - y) > 4.4) continue; // на скале лес не растёт
    if (r() > 0.94 - 0.5 * sstep(line - 26, line, y)) continue;
    const S = dv > 130 && spot01(x, z, 7) > 0.55 ? B.thin : B;
    const h = (9.5 + r() * 8) * (1 - 0.3 * sstep(line - 30, line, y));
    const u = r();
    // выше — ельник, ниже и по распадкам — золото лиственниц и пёстрые берёзы с осинами
    const low = 1 - sstep(20, 62, y);
    if (u < (winter ? 0.66 : 0.5) + 0.3 * (1 - low)) farSpruce(S, { x, y: y - 0.4, z, h }, r, -0.16 + r() * 0.12, SPRUCE);
    else if (u < 0.78) farSpruce(S, { x, y: y - 0.4, z, h: h * 0.95 }, r, r() * 0.1, GOLD);
    else if (Math.abs(groundH(x + 3, z) - y) < 2.2 && Math.abs(groundH(x, z + 3) - y) < 2.2) farCrown(S, { x, y: y - 0.5, z, h: h * 0.62 }, r, FIRE);
    else farSpruce(S, { x, y: y - 0.4, z, h: h * 0.9 }, r, r() * 0.1, GOLD);
    n++;
  }
  const m = B.build(BATCH_MAT, false);
  m.name = winter ? 'taiga-far-forest' : 'ridge-far-forest';
  scene.add(m);
  return n;
}

// ── камни тайги: валуны по берегам (вмёрзшие в лёд — у кромки), Каменные столбы с осыпью, валуны по пади ──
function buildTaigaStones() {
  const r = rng(702112);
  const rock = (as, x, y, z, w, h, d, tilt = true) => ENV.rocks[as].push({ x, y, z, w, h, d, ry: spot01(x, z, 4) * TAU, tilt });
  // Каменные столбы: гранитные останцы — высокие модели (fit подбирает «столб»), у подножия — осыпь
  for (const [x, z, w, h] of STOLBY) {
    const g = groundH(x, z);
    rock('env-rock3', x, g - h * 0.06, z, w, h, w * (0.85 + r() * 0.3), false);
    for (let k = 0; k < 9; k++) {
      const a = r() * TAU, d = w * (0.55 + r() * 0.9);
      const px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
      const s = 0.6 + r() * r() * 2.6;
      rock('env-rock1', px, groundH(px, pz) - s * 0.3, pz, s * 1.35, s * 0.8, s * 1.15);
      if (s > 1.3) addBlock(px, pz, s * 0.5);
    }
  }
  // глыбы по склонам сопки
  for (let i = 0; i < 40; i++) {
    const a = r() * TAU, d = 14 + r() * LOOKOUT.r;
    const x = LOOKOUT.x + Math.cos(a) * d, z = LOOKOUT.z + Math.sin(a) * d;
    if (trailD(x, z) < 4 || STOLBY.some(([sx, sz, w]) => Math.hypot(x - sx, z - sz) < w)) continue;
    const s = 1.2 + r() * 2.4;
    rock('env-rock1', x, groundH(x, z) - s * 0.3, z, s * 1.35, s * (0.75 + r() * 0.3), s * 1.15);
    addBlock(x, z, s * 0.5);
  }
  // берега реки и озера: валуны на кромке и вмёрзшие в лёд у берега
  for (let i = 3; i < RIVER.length - 2; i += 1) {
    const [cx, cz] = RIVER[i];
    for (let k = 0; k < 2; k++) {
      if (r() < 0.5) continue;
      const side = r() < 0.5 ? -1 : 1;
      const [nx, nz] = RIVER[i + 1];
      const tl = Math.hypot(nx - cx, nz - cz) || 1;
      const px = -(nz - cz) / tl, pz = (nx - cx) / tl;
      const off = side * (riverW(cx, cz) * (1.08 + r() * 0.5));
      const x = cx + px * off + (r() - 0.5) * 4, z = cz + pz * off + (r() - 0.5) * 4;
      if (Math.hypot(x - SPRING.x, z - SPRING.z) < SPRING.r + 2) continue;
      const s = 0.5 + r() * r() * 2.0;
      rock('env-rock1', x, groundH(x, z) - s * 0.32, z, s * 1.35, s * 0.8, s * 1.1);
      if (s > 1.2) addBlock(x, z, s * 0.5);
    }
  }
  for (let i = 0; i < 46; i++) {
    const a = r() * TAU;
    const x = LAKE.x + Math.cos(a) * LAKE.r * (0.96 + r() * 0.2), z = LAKE.z + Math.sin(a) * LAKE.r * (0.96 + r() * 0.2);
    const ld = lakeD(x, z);
    if (ld > -0.5 || ld < -6) continue; // на лёд камни не кладём — только на берег
    const s = 0.5 + r() * r() * 2.2;
    rock('env-rock1', x, groundH(x, z) - s * 0.28, z, s * 1.3, s * 0.8, s * 1.1);
    if (s > 1.3) addBlock(x, z, s * 0.5);
  }
  // у Тёплого ключа — тёмные мокрые камни вокруг полыньи
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU + r() * 0.4, d = SPRING.r + 0.6 + r() * 2.2;
    const x = SPRING.x + Math.cos(a) * d, z = SPRING.z + Math.sin(a) * d;
    const s = 0.5 + r() * 1.1;
    rock('env-rock1', x, groundH(x, z) - s * 0.3, z, s * 1.4, s * 0.7, s * 1.2);
  }
  // валуны по пади
  for (let i = 0, n = 0; i < 6000 && n < 150; i++) {
    const x = -270 + r() * 540, z = -270 + r() * 520;
    if (valleyD(x, z) > 2 || trailD(x, z) < 3.2 || iceK(x, z) > 0.05) continue;
    if (Math.hypot(x - CORDON.x, z - CORDON.z) < CORDON.r + 4 || Math.hypot(x - LICK.x, z - LICK.z) < LICK.r + 4) continue;
    const g = groundH(x, z);
    if (g < 0.8 || !flat(x, z, 0.8)) continue;
    const s = 0.6 + r() * r() * 2.6;
    rock('env-rock1', x, g - s * 0.3, z, s * 1.35, s * 0.8, s * 1.15);
    if (s > 1.1) addBlock(x, z, s * 0.52);
    n++;
  }
}

// ── камни ──
function buildStones() {
  if (HAS.taiga) return buildTaigaStones();
  const r = rng(301132);
  const rock = (as, x, y, z, w, h, d, tilt = true) => ENV.rocks[as].push({ x, y, z, w, h, d, ry: spot01(x, z, 4) * TAU, tilt });
  // вдоль реки: окатанные валуны на кромке и в воде
  for (let i = 3; i < RIVER.length - 2; i += 1) {
    const [cx, cz] = RIVER[i];
    for (let k = 0; k < 3; k++) {
      if (r() < 0.45) continue;
      const side = r() < 0.5 ? -1 : 1;
      const [nx, nz] = RIVER[i + 1];
      const tl = Math.hypot(nx - cx, nz - cz) || 1;
      const px = -(nz - cz) / tl, pz = (nx - cx) / tl;
      const w0 = riverW(cx, cz);
      const off = side * (w0 * (0.55 + r() * 0.7));
      const x = cx + px * off + (r() - 0.5) * 4;
      const z = cz + pz * off + (r() - 0.5) * 4;
      if (z > BRIDGE.z0 - 4 && z < BRIDGE.z1 + 4) continue; // под мостом чисто
      if (lakeD(x, z) > -2) continue;
      const g = groundH(x, z);
      const s = 0.5 + r() * r() * 2.2;
      rock('env-rock1', x, Math.max(g, -0.5) - s * 0.28, z, s * 1.35, s * 0.85, s * 1.1);
      if (g < -0.15 && s > 0.7) FOAM_ROCKS.push([x, z, s * 0.34]);
      if (s > 1.2) addBlock(x, z, s * 0.5);
    }
  }
  // Каменный брод: плоские камни цепочкой через мель и россыпь вокруг
  for (let i = 0; i < 46; i++) {
    const a = r() * TAU;
    const d = Math.sqrt(r()) * FORD.r * 1.1;
    const x = FORD.x + Math.cos(a) * d;
    const z = FORD.z + Math.sin(a) * d * 0.8;
    const g = groundH(x, z);
    if (g > 0.4 || g < -0.6) continue;
    const s = 0.5 + r() * 1.1;
    rock('env-rock1', x, g - s * 0.2, z, s * 1.5, s * 0.55, s * 1.2, false);
    if (g < -0.1) FOAM_ROCKS.push([x, z, s * 0.36]);
  }
  // омут под водопадом: глыбы под стеной
  for (let i = 0; i < 26; i++) {
    const a = Math.PI * (0.92 + r() * 1.16);
    const d = POOL.r * (0.78 + r() * 0.5);
    const x = POOL.x + Math.cos(a) * d;
    const z = POOL.z + Math.sin(a) * d * 0.9;
    if (Math.abs(x - FALL.x) < 5 && z < FALL.z + 9) continue; // струю не загораживаем
    const g = groundH(x, z);
    const s = 1.2 + r() * 2.6;
    rock('env-rock1', x, Math.max(g, -1.2) - s * 0.3, z, s * 1.3, s * (0.75 + r() * 0.35), s * 1.1);
    if (g < -0.1) FOAM_ROCKS.push([x, z, s * 0.3]);
    if (g > -0.6) addBlock(x, z, s * 0.48);
  }
  // берег озера
  for (let i = 0; i < 60; i++) {
    const a = r() * TAU;
    const x = LAKE.x + Math.cos(a) * LAKE.r * (0.96 + r() * 0.2);
    const z = LAKE.z + Math.sin(a) * LAKE.r * (0.96 + r() * 0.2);
    const ld = lakeD(x, z);
    if (ld > 3 || ld < -5) continue;
    const g = groundH(x, z);
    const s = 0.5 + r() * r() * 2.4;
    rock('env-rock1', x, Math.max(g, -0.5) - s * 0.26, z, s * 1.3, s * 0.8, s * 1.1);
    if (g < -0.12 && s > 0.8) FOAM_ROCKS.push([x, z, s * 0.32]);
    if (s > 1.3) addBlock(x, z, s * 0.5);
  }
  // валуны по долине: на поляне — редкие приметные, в лесу — замшелые
  for (let i = 0, n = 0; i < 6000 && n < 190; i++) {
    const x = -270 + r() * 540;
    const z = -270 + r() * 520;
    if (valleyD(x, z) > 2 || trailD(x, z) < 3.2) continue;
    if (Math.hypot(x - CORDON.x, z - CORDON.z) < CORDON.r + 4) continue;
    const g = groundH(x, z);
    if (g < 0.8 || !flat(x, z, 0.8)) continue;
    const inMeadow = Math.hypot(x - MEADOW.x, z - MEADOW.z) < MEADOW.r;
    if (inMeadow && r() > 0.25) continue;
    const s = 0.6 + r() * r() * 2.8;
    const tall = s > 2.3 && r() < 0.5;
    rock('env-rock1', x, g - s * 0.3, z, s * 1.35, s * (tall ? 1.05 : 0.8), s * 1.15);
    if (s > 1.1) addBlock(x, z, s * 0.52);
    n++;
  }
  // отрог с вышкой: скальные столбы и глыбы по бровке
  for (let i = 0; i < 34; i++) {
    const a = r() * TAU;
    const d = 12 + r() * 30;
    const x = TOWER.x + Math.cos(a) * d * 1.3;
    const z = TOWER.z + Math.sin(a) * d;
    if (trailD(x, z) < 4) continue;
    const g = groundH(x, z);
    if (g < TOWER.y - 20) continue;
    const s = 1.4 + r() * 2.4;
    rock('env-rock1', x, g - s * 0.3, z, s * 1.35, s * (0.75 + r() * 0.3), s * 1.15);
    addBlock(x, z, s * 0.52);
  }
}

// ── постройки из досок и брёвен ──
const WOOD = '#9c6c40';
const WOOD_D = '#7d5330';
const WOOD_L = '#b8854f';
/** Брус между двумя точками: сечение t × t. */
function beam(B, a, b, t, color = WOOD) {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  const len = Math.hypot(dx, dy, dz);
  const ry = Math.atan2(-dz, dx);
  const rz = Math.atan2(dy, Math.hypot(dx, dz));
  B.add(G.box(), color, M((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, len, t, t, 0, ry, rz), { mat: 1 });
}

function buildBridge(B) {
  const { x0, x1, z0, z1 } = BRIDGE;
  const zc = (z0 + z1) / 2;
  const Y = DECK_Y;
  const r = rng(301133);
  // настил: доски поперёк хода
  for (let x = x0 + 0.13; x < x1; x += 0.27) {
    const c = shade(['#a8794a', '#9a6c40', '#b38655', '#8f6238'][Math.floor(r() * 4)], (r() - 0.5) * 0.08);
    B.add(G.plank('z'), c, M(x, Y - 0.05 + (r() - 0.5) * 0.012, zc, 0.25, 0.1, z1 - z0 + 0.3 + (r() - 0.5) * 0.12, 0, (r() - 0.5) * 0.012, 0), { mat: 1 });
  }
  // прогоны под настилом
  for (const dz of [-1.05, 0, 1.05]) beam(B, [x0 - 0.4, Y - 0.24, zc + dz], [x1 + 0.4, Y - 0.24, zc + dz], 0.22, WOOD_D);
  // опоры: парами, вбиты в дно; между ними — крестовины
  const piers = [];
  for (let x = x0 + 2.2; x <= x1 - 2; x += 4.1) piers.push(x);
  for (const x of piers) {
    for (const s of [-1, 1]) {
      const z = zc + s * 1.5;
      const bot = Math.min(groundH(x, z), 0) - 1.2;
      B.add(G.cyl(8, 0.9, 1.05), WOOD_D, M(x, (Y + 0.95 + bot) / 2, z, 0.26, Y + 0.95 - bot, 0.26), { mat: 1, grad: [0.72, 1.02] });
      if (groundH(x, z) < -0.15) FOAM_ROCKS.push([x, z, 0.2]);
    }
    beam(B, [x, Y - 0.5, zc - 1.5], [x, Y - 0.5, zc + 1.5], 0.16, WOOD_D);
    beam(B, [x, Y - 0.36, zc - 1.5], [x, 0.25, zc + 1.5], 0.1, WOOD_D);
    beam(B, [x, 0.25, zc - 1.5], [x, Y - 0.36, zc + 1.5], 0.1, WOOD_D);
  }
  // перила: стойки — верхушки опор, два ряда жердей и косые подкосы
  for (const s of [-1, 1]) {
    const z = zc + s * 1.5;
    const xs = [x0 + 0.1, ...piers, x1 - 0.1];
    for (const x of [x0 + 0.1, x1 - 0.1]) B.add(G.cyl(8, 0.9, 1), WOOD_D, M(x, Y + 0.42, z, 0.2, 1.06, 0.2), { mat: 1 });
    for (let i = 0; i < xs.length - 1; i++) {
      beam(B, [xs[i], Y + 0.86, z], [xs[i + 1], Y + 0.86, z], 0.11, WOOD_L);
      beam(B, [xs[i], Y + 0.46, z], [xs[i + 1], Y + 0.46, z], 0.08, WOOD);
      const mid = (xs[i] + xs[i + 1]) / 2;
      beam(B, [xs[i] + 0.1, Y + 0.05, z], [mid, Y + 0.46, z], 0.06, WOOD);
      beam(B, [mid, Y + 0.46, z], [xs[i + 1] - 0.1, Y + 0.05, z], 0.06, WOOD);
    }
  }
  // перила — преграда: с моста в реку не шагнуть (настил и так кончается, но рядом берег)
}

function buildTower(B, scene) {
  const { x, z, y, h, half } = TOWER;
  const top = y + h;
  const legs = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  const sp = 0.42; // ноги вышки расходятся книзу
  const foot = (lx, lz, yy) => [x + lx * (half + sp * (1 - (yy - y) / h)), yy, z + lz * (half + sp * (1 - (yy - y) / h))];
  // каменные тумбы под ногами
  for (const [lx, lz] of legs) {
    const f = foot(lx, lz, y);
    B.add(G.cyl(8, 0.86, 1), '#8f8a86', M(f[0], groundH(f[0], f[2]) + 0.1, f[2], 0.9, 1.1, 0.9), { mat: 2, soft: true });
    addBlock(f[0], f[2], 0.42);
    beam(B, [f[0], y + 0.4, f[2]], foot(lx, lz, top), 0.3, WOOD_D);
  }
  // пояса и раскосы на трёх ярусах
  const tiers = [y + 0.7, y + h * 0.36, y + h * 0.7, top - 0.2];
  for (let i = 0; i < tiers.length; i++) {
    for (let k = 0; k < 4; k++) {
      const a = legs[k], b = legs[(k + 1) % 4];
      beam(B, foot(a[0], a[1], tiers[i]), foot(b[0], b[1], tiers[i]), 0.16, WOOD);
      if (i < tiers.length - 1) {
        beam(B, foot(a[0], a[1], tiers[i]), foot(b[0], b[1], tiers[i + 1]), 0.11, WOOD);
        beam(B, foot(b[0], b[1], tiers[i]), foot(a[0], a[1], tiers[i + 1]), 0.11, WOOD);
      }
    }
  }
  // площадка с галереей
  const P = half + 0.75;
  const r = rng(301134);
  for (let dx = -P + 0.14; dx < P; dx += 0.28) B.add(G.plank('z'), shade('#a8794a', (r() - 0.5) * 0.12), M(x + dx, top + 0.06, z, 0.26, 0.1, P * 2, 0, 0, 0), { mat: 1 });
  for (const s of [-1, 1]) {
    beam(B, [x - P, top - 0.06, z + s * (P - 0.1)], [x + P, top - 0.06, z + s * (P - 0.1)], 0.2, WOOD_D);
    beam(B, [x + s * (P - 0.1), top - 0.06, z - P], [x + s * (P - 0.1), top - 0.06, z + P], 0.2, WOOD_D);
  }
  // перила галереи (со стороны лестницы — проём)
  const rail = (ax, az, bx, bz) => {
    beam(B, [ax, top + 1.02, az], [bx, top + 1.02, bz], 0.1, WOOD_L);
    beam(B, [ax, top + 0.58, az], [bx, top + 0.58, bz], 0.07, WOOD);
    const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / 1.25));
    for (let i = 0; i <= n; i++) B.add(G.box(), WOOD_D, M(ax + ((bx - ax) * i) / n, top + 0.56, az + ((bz - az) * i) / n, 0.1, 1.0, 0.1), { mat: 1 });
  };
  rail(x - P, z - P, x + P, z - P);
  rail(x + P, z - P, x + P, z + P);
  rail(x - P, z - P, x - P, z + P);
  rail(x - P, z + P, x - 0.55, z + P);
  rail(x + 0.55, z + P, x + P, z + P);
  // будка наблюдателя: стойки, обвязка, ставни, шатровая крыша с флюгером
  const C = 1.5;
  const wallTop = top + 2.25;
  for (const [lx, lz] of legs) B.add(G.box(), WOOD_D, M(x + lx * C, top + 1.18, z + lz * C, 0.16, 2.3, 0.16), { mat: 1 });
  for (const s of [-1, 1]) {
    for (const yy of [top + 0.16, top + 0.98, wallTop]) {
      beam(B, [x - C, yy, z + s * C], [x + C, yy, z + s * C], 0.13, WOOD);
      beam(B, [x + s * C, yy, z - C], [x + s * C, yy, z + C], 0.13, WOOD);
    }
    // глухая обшивка под окнами
    B.add(G.box(), '#a37446', M(x, top + 0.57, z + s * C, C * 2, 0.74, 0.06), { mat: 1 });
    B.add(G.box(), '#a37446', M(x + s * C, top + 0.57, z, 0.06, 0.74, C * 2), { mat: 1 });
  }
  const roof = new THREE.ConeGeometry(1, 1, 4, 1);
  roof.rotateY(Math.PI / 4);
  B.add(roof, '#7c4a33', M(x, wallTop + 0.78, z, 2.75, 1.5, 2.75), { mat: 7, grad: [0.8, 1.05] });
  B.add(G.cyl(6), '#3b3a3a', M(x, wallTop + 1.9, z, 0.05, 1.0, 0.05), { mat: 0 });
  B.add(G.box(), '#3b3a3a', M(x + 0.18, wallTop + 2.2, z, 0.5, 0.14, 0.03, 0, 0.6, 0), { mat: 0 });
  // лестница-стремянка с юга (к тропе): две тетивы и перекладины
  const lz = z + P + 0.05;
  const base = [x, groundH(x, lz + 2.3) + 0.05, lz + 2.3];
  for (const s of [-1, 1]) beam(B, [x + s * 0.34, base[1], base[2]], [x + s * 0.34, top + 1.1, lz], 0.1, WOOD_D);
  for (let i = 1; i < 24; i++) {
    const k = i / 24;
    beam(B, [x - 0.34, base[1] + (top - base[1]) * k, base[2] + (lz - base[2]) * k], [x + 0.34, base[1] + (top - base[1]) * k, base[2] + (lz - base[2]) * k], 0.06, WOOD_L);
  }
  SITES.ladder = { x, z: lz + 2.9, top, px: x, pz: z + P - 0.5, half: P - 0.3, cab: C + 0.25 };
  // ночью в будке горит фонарь
  ENV.singles.push({ id: 'kit-lantern', x: x - C + 0.2, y: top + 1.55, z: z - C + 0.3, s: 0.55, ry: 0.8, glows: [[0, 0.3, 0, 1.6]] });
  void scene;
}

/** Солонец: вытоптанная прогалина, колода с солью и пара вкопанных пней-«лизунцов». */
function buildLick(B) {
  const r = rng(702114);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + r() * 0.6, d = 1.4 + r() * 3.2;
    const x = LICK.x + Math.cos(a) * d, z = LICK.z + Math.sin(a) * d;
    const g = groundH(x, z);
    B.add(G.cyl(8, 0.9, 1), '#8f6a48', M(x, g + 0.3, z, 0.42, 0.62 + r() * 0.3, 0.42), { mat: 1, grad: [0.75, 1.02] });
    // соль сверху — белёсая корка
    B.add(G.cyl(8), '#e8e4da', M(x, g + 0.64 + r() * 0.05, z, 0.38, 0.06, 0.38), { mat: 0 });
    addBlock(x, z, 0.25);
  }
  // колода-корыто
  B.add(G.box(), '#86623f', M(LICK.x + 2.2, groundH(LICK.x + 2.2, LICK.z - 1.4) + 0.2, LICK.z - 1.4, 2.2, 0.36, 0.5, 0, 0.6, 0), { mat: 1 });
}

function buildCordon(B) {
  const y = CORDON.y;
  const ry = CORDON.ry;
  const put = (id, f, s, size, turn = 0, extra = {}) => {
    const [x, z] = cordonAt(f, s);
    ENV.singles.push({ id, x, y: groundH(x, z) + (extra.lift || 0), z, s: size, ry: ry + turn, ...extra });
    return [x, z];
  };
  // сруб: 10 × 6,3 × 8,6 м; фасад с крыльцом смотрит вдоль f
  ENV.singles.push({
    id: 'kit-cabin', key: 'cottage', x: CORDON.x, y: y - 0.12, z: CORDON.z, s: 10, ry,
    lit: { color: '#ffc56b', k: 2.1 }, glows: [[-0.247, 0.18, -0.27, 3.0], [0.234, 0.18, -0.27, 3.0]], smoke: [0.268, 0.66, 0.174]
  });
  addBox(CORDON.x, CORDON.z, 5.1, 3.5, ry);
  // прилавок егеря — справа от крыльца, под навесом
  const [sx, sz] = put('kit-stall', 6.6, 7.6, 3.3, Math.PI);
  SITES.stall = { x: sx, z: sz };
  const [vx, vz] = cordonAt(5.2, 7.6);
  SITES.vendor = { x: vx, z: vz, y: groundH(vx, vz), ry };
  addBox(sx, sz, 1.4, 0.7, ry);
  // у стены: стойка с ружьями, бочки, ящики, мешки
  put('kit-rack', 4.2, 3.6, 1.9, Math.PI);
  put('kit-barrel', 4.5, -5.6, 1.15);
  put('kit-barrel', 3.9, -6.5, 1.05, 0.7);
  put('kit-crate', 4.6, -7.6, 0.95, 0.3);
  put('kit-bag', 5.6, 5.3, 0.75, 0.4);
  put('kit-chest', 5.0, 9.6, 1.1, Math.PI + 0.2);
  put('kit-bucket', 5.8, -4.4, 0.5, 1.1);
  // стол с картой и табуреты — слева, под берёзой
  const [tx, tz] = put('kit-table', 9.4, -8.4, 2.4, 0.25);
  put('kit-stool', 8.1, -8.0, 0.52, 0.5);
  put('kit-stool', 10.7, -8.9, 0.52, 1.9);
  put('kit-bench', 9.6, -10.1, 2.2, 0.25);
  addBlock(tx, tz, 1.0);
  if (!HAS.taiga) {
    // телега у торца
    const [wx, wz] = put('kit-wagon', -1.5, 10.5, 4.2, 0.35);
    addBlock(wx, wz, 1.5);
  } else {
    // зимой у торца — поленница под навесом из жердей и колода с топором
    const r = rng(702113);
    const [cx, cz] = cordonAt(-0.8, 9.2);
    const g = groundH(cx, cz);
    const fx = -Math.sin(ry), fz = -Math.cos(ry);
    for (let row = 0; row < 6; row++)
      for (let k = 0; k < 15; k++) {
        const along = (k - 7) * 0.24 + (row % 2) * 0.12;
        const x = cx + fx * along, z = cz + fz * along;
        const c = shade(['#b88a5c', '#a87a4e', '#c4986a'][Math.floor(r() * 3)], (r() - 0.5) * 0.1);
        B.add(G.cyl(7), c, M(x, g + 0.14 + row * 0.21, z, 0.22, 1.1 + (r() - 0.5) * 0.12, 0.22, Math.PI / 2, ry + Math.PI / 2, 0), { mat: 1 });
      }
    for (const e of [-1, 1]) B.add(G.box(), WOOD_D, M(cx + fx * e * 1.95, g + 0.9, cz + fz * e * 1.95, 0.12, 1.8, 0.12, 0, ry, 0), { mat: 1 });
    beam(B, [cx - fx * 2.1, g + 1.62, cz - fz * 2.1], [cx + fx * 2.1, g + 1.62, cz + fz * 2.1], 0.1, WOOD_D);
    addBox(cx, cz, 2.0, 0.7, ry);
    const [kx, kz] = cordonAt(3.2, 12.4);
    B.add(G.cyl(9), '#9a7650', M(kx, groundH(kx, kz) + 0.32, kz, 0.62, 0.64, 0.62), { mat: 1 });
    addBlock(kx, kz, 0.35);
  }
  // костёр с брёвнами-лавками
  ENV.singles.push({ id: 'env-campfire', key: 'campfire', x: CAMPFIRE.x, y: groundH(CAMPFIRE.x, CAMPFIRE.z), z: CAMPFIRE.z, s: 1.9, ry: 0.4, fire: [0, 0.16, 0], block: 0.9 });
  for (const a of [0.5, 2.5, 4.4]) {
    const x = CAMPFIRE.x + Math.cos(a) * 2.6, z = CAMPFIRE.z + Math.sin(a) * 2.6;
    B.add(G.cyl(8), WOOD_D, M(x, groundH(x, z) + 0.2, z, 0.42, 1.9, 0.42, Math.PI / 2, -a, 0), { mat: 1 });
  }
  // фонари на столбах у выхода на тропу и у прилавка
  const lamp = (f, s) => {
    const [x, z] = cordonAt(f, s);
    const g = groundH(x, z);
    B.add(G.box(), WOOD_D, M(x, g + 1.5, z, 0.14, 3.0, 0.14), { mat: 1 });
    B.add(G.box(), WOOD_D, M(x + 0.3, g + 2.9, z, 0.7, 0.1, 0.1), { mat: 1 });
    ENV.singles.push({ id: 'kit-lantern', x: x + 0.55, y: g + 2.25, z, s: 0.6, ry: 0.4, glows: [[0, 0.28, 0, 2.2]] });
    addBlock(x, z, 0.16);
  };
  lamp(17.5, 3.2);
  lamp(17.5, -3.2);
  lamp(7.4, 10.4);
  // указатель у выхода на тропу
  const [gx, gz] = cordonAt(19.5, 4.4);
  ENV.singles.push({ id: 'env-signpost', key: 'sign', x: gx, y: groundH(gx, gz), z: gz, s: 2.6, ry: ry + 0.3, block: 0.25 });
  SITES.sign = { x: gx, z: gz };
  // изгородь двора: жерди на столбах полукругом, с проходом к тропе
  const R0 = CORDON.r - 1.5;
  let prev = null;
  for (let a = -2.5; a <= 2.5; a += 0.16) {
    if (Math.abs(a) < 0.34) {
      prev = null; // проход
      continue;
    }
    const x = CORDON.x + -Math.sin(ry + a) * R0;
    const z = CORDON.z + -Math.cos(ry + a) * R0;
    const g = groundH(x, z);
    B.add(G.cyl(6, 0.8, 1), WOOD_D, M(x, g + 0.52, z, 0.13, 1.2, 0.13), { mat: 1 });
    if (prev) for (const hh of [0.42, 0.88]) beam(B, [prev[0], prev[1] + hh, prev[2]], [x, g + hh, z], 0.07, WOOD);
    prev = [x, g, z];
  }
}

/** Вся природа и постройки долины (той локации, что строится на странице). Возвращает меш построек из кода. */
export function buildRidgeNature(scene) {
  const trees = buildForest();
  const far = buildSlopes(scene);
  buildStones();
  const B = new Batch();
  if (!HAS.taiga) buildBridge(B);
  buildTower(B, scene);
  buildCordon(B);
  if (HAS.taiga) buildLick(B);
  const m = B.build();
  m.name = HAS.taiga ? 'taiga-built' : 'ridge-built';
  scene.add(m);
  return { trees, far };
}
