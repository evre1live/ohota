// «Рябиновый кряж»: краски земли и дна, раскладка кусков рельефа. Сам рельеф — shared/ridge.js; сетку по нему
// строит world.js (buildGround), сюда приходят только её цвета.
import * as THREE from 'three';
import { sstep, fbm2 } from '../util.js';
import { BOUNDS, CORDON, MEADOW, LAKE, FORD, valleyD, lakeD, riverD, riverW, trailD, woodK, fordK } from './ridge.js';

const C = (hex) => new THREE.Color(hex);
// осенняя долина: трава выгорела до соломы и охры, под лесом — палый лист, у воды — тёплая галька и рыжая глина
const pebble = C('#b9ae98');
const pebbleWet = C('#8d8676');
const mud = C('#9c5f3c'); // глина у брода и у моста: на ней хорошо видны следы
const mudWet = C('#7a4830');
const bedRiver = C('#a8b79c'); // дно реки — светлая галька: вода над ней бирюзовая и прозрачная
const bedDeep = C('#4f6f6a');
const grassA = C('#86a544'); // оливковая зелень
const grassB = C('#bcab50'); // солома (золотистая, а не лимонная: в полдень жёлто-зелёный луг выходил кислотным)
const grassC = C('#789a3a');
const meadowGold = C('#ccb450');
const leafFloor = C('#9a6a2c'); // палый лист под берёзами и осинами
const spruceFloor = C('#4f5f32'); // мох и хвоя под ельником
const alpine = C('#a39a58');
const rockA = C('#8c8088'); // камень долины: тёплый серый с сиреневым — как на скалах в закатном свете
const rockB = C('#b39c94');
const rockC = C('#6f6874');
const rockHi = C('#c2b4b0');
const snow = C('#f4f6fb');
const path = C('#b98455');

/**
 * Цвет земли в точке. ny — насколько склон пологий (1 — ровно).
 * w — что это за поверхность, для рисованных текстур (surface.js): [трава, камень, песок, тропа].
 */
export function ridgeTint(c, x, y, z, ny, w) {
  const n1 = fbm2(x * 0.11, z * 0.11, 3);
  const n2 = fbm2(x * 0.5 + 9, z * 0.5 + 4, 2);
  w[0] = w[1] = w[3] = 0;
  w[2] = 1;
  const fk = fordK(x, z);
  if (y < -0.1) {
    // дно: галька в реке, у брода — рыжая глина, в озере — от светлой отмели к тёмной глубине
    c.lerpColors(bedRiver, bedDeep, sstep(-0.7, -5, y));
    if (fk > 0.05) c.lerp(mudWet, 0.45 * Math.min(1, fk * 1.4));
    if (ny < 0.8) {
      const k = Math.min(0.8, (0.8 - ny) * 2.2);
      c.lerp(rockA, k);
      w[1] = k;
      w[2] = 1 - k;
    }
    c.multiplyScalar(0.92 + n2 * 0.14);
    return;
  }
  const dv = valleyD(x, z);
  // в горах сетка грубая: мелкий шум на ней рябит — там краски меняются по крупным пятнам
  const hi = sstep(46, 74, y);
  const big = fbm2(x * 0.019 + 4, z * 0.019 + 6, 3);
  const snowLine = 128 + big * 46;
  if (y > snowLine - 16 && ny > 0.42) {
    const k = sstep(snowLine - 16, snowLine + 6, y + (big - 0.5) * 20) * sstep(0.42, 0.62, ny);
    if (k > 0.02) {
      c.lerpColors(rockA, rockHi, 0.6).multiplyScalar(0.9 + big * 0.14);
      c.lerp(snow, k);
      w[1] = 1 - k;
      w[2] = k;
      return;
    }
  }
  if (ny < 0.62 || (y > 62 && ny < 0.84) || y > snowLine - 22) {
    // скала: пласты разного тона идут по высоте — стены долины слоистые
    const band = 0.5 + 0.5 * Math.sin(y * 0.42 + big * 7 + n1 * 1.6 * (1 - hi));
    c.lerpColors(rockA, rockB, band);
    c.lerp(rockC, 0.5 * sstep(0.6, 0.9, 0.5 + 0.5 * Math.sin(y * 0.17 + big * 4)));
    c.multiplyScalar(0.86 + (n1 * (1 - hi) + big * hi) * 0.24);
    c.lerp(rockHi, 0.45 * sstep(70, 150, y));
    w[1] = 1;
    w[2] = 0;
    return;
  }
  const rd = riverD(x, z) - riverW(x, z); // метры от кромки реки
  const ld = -lakeD(x, z); // метры от кромки озера
  const shore = Math.min(rd, ld);
  if (y < 0.5 + n1 * 0.35 && shore < 4) {
    // кромка воды: галька, у брода и моста — глина
    const clay = Math.max(fk, Math.exp(-((x + 24) ** 2 + (z - 66) ** 2) / 500));
    c.lerpColors(pebble, pebbleWet, sstep(0.45, -0.1, y));
    if (clay > 0.08) c.lerp(y < 0.2 ? mudWet : mud, Math.min(0.85, clay * 1.3));
    c.multiplyScalar(0.94 + n2 * 0.1);
    return;
  }
  // трава
  const dm = Math.hypot(x - MEADOW.x, z - MEADOW.z);
  const mead = sstep(MEADOW.r + 14, MEADOW.r - 18, dm);
  const n1h = n1 * (1 - hi) + big * hi;
  c.lerpColors(grassA, grassB, sstep(0.3, 0.72, n1h));
  c.lerp(grassC, sstep(0.55, 0.9, n2) * 0.45 * (1 - hi));
  if (mead > 0.01) c.lerp(meadowGold, 0.5 * mead * (0.55 + 0.45 * fbm2(x * 0.04 + 2, z * 0.04, 2)));
  // под лесом: в ельнике — мох и хвоя, под лиственными — палый лист
  const wd = woodK(x, z);
  if (wd > 0.02) {
    const conifer = fbm2(x * 0.008 + 70, z * 0.008 + 3, 2) > 0.5 ? 1 : 0;
    const floor = dv > -40 || conifer ? spruceFloor : leafFloor;
    c.lerp(floor, 0.74 * wd * (0.7 + 0.3 * n2));
  }
  // выше леса — сухие луга
  c.lerp(alpine, 0.7 * sstep(54, 88, y));
  w[0] = 1;
  w[2] = 0;
  const td = trailD(x, z);
  if (td < 3.4) {
    // тропа: утоптанная земля, по краям — трава
    const k = 0.9 * Math.exp(-((td / 1.25) ** 2)) * (0.72 + 0.28 * n2);
    c.lerp(path, k);
    w[3] = k;
    w[0] = 1 - k;
  }
  // двор кордона вытоптан
  const dc = Math.hypot(x - CORDON.x, z - CORDON.z);
  if (dc < CORDON.r) {
    const k = 0.7 * sstep(CORDON.r, CORDON.r - 9, dc) * (0.6 + 0.4 * n2);
    c.lerp(path, k);
    w[3] = Math.max(w[3], k);
    w[0] = 1 - w[3];
  }
  if (shore < 3.4) {
    const k = sstep(3.4, 1.2, shore) * 0.8;
    c.lerp(fk > 0.2 ? mud : pebble, k);
    w[2] = k;
    w[0] *= 1 - k;
    w[3] *= 1 - k;
  }
}

/**
 * Рельеф долины: подробный кусок (всё, где ходят) и грубые — горы до горизонта.
 * buildGround(x0, x1, z0, z1, nx, nz) — сетка по groundH с красками (world.js).
 */
export function buildRidgeTerrain(buildGround) {
  const g = new THREE.Group();
  // долина: клетка 1,7 м — по ней ходят, на ней берега реки и тропы
  const V = { x0: -282, x1: 282, z0: -292, z1: 262 };
  g.add(buildGround(V.x0, V.x1, V.z0, V.z1, Math.round((V.x1 - V.x0) / 1.7), Math.round((V.z1 - V.z0) / 1.7)));
  const FAR = 900;
  const lap = 10;
  const strip = (ax, bx, az, bz, cell = 13) => {
    const m = buildGround(ax, bx, az, bz, Math.max(2, Math.round((bx - ax) / cell)), Math.max(2, Math.round((bz - az) / cell)));
    m.position.y = -1.2;
    m.name = 'mountains';
    m.receiveShadow = false;
    g.add(m);
  };
  strip(-FAR, FAR, -FAR, V.z0 + lap, 9); // север: стена с водопадом и главные вершины — сетка мельче
  strip(-FAR, FAR, V.z1 - lap, FAR * 0.8); // юг
  strip(-FAR, V.x0 + lap, V.z0 + lap, V.z1 - lap, 11); // запад
  strip(V.x1 - lap, FAR, V.z0 + lap, V.z1 - lap, 11); // восток
  return g;
}
export { BOUNDS, LAKE, FORD };
