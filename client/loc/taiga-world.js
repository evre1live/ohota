// «Таёжная падь»: краски земли и льда, раскладка кусков рельефа. Сам рельеф — shared/taiga.js; сетку по нему
// строит world.js (buildGround), сюда приходят только её цвета.
//
// Зима: почти всё под снегом (снег кладёт и шейдер — surface.js, uSnow), поэтому краски здесь — оттенки снега:
// на открытом — белый с голубизной, в ельнике — серее (хвоя, тень), в гари — с сажей, на зимнике — утоптанный.
// Лёд на реке и озере — доля «песка» в вершинах (w[2]): шейдер рисует его гладким, с трещинами и перемётами
// (ICE_TERRAIN в surface.js). Скалы и столбы — холодный серый гранит.
import * as THREE from 'three';
import { sstep, fbm2 } from '../util.js';
import { BOUNDS, CORDON, MEADOW, LAKE, FORD, LICK, SPRING, valleyD, lakeD, riverD, riverW, trailD, woodK, burnK, iceK } from './taiga.js';

const C = (hex) => new THREE.Color(hex);
const snowOpen = C('#eef2f7');
const snowShade = C('#d4dce6'); // под елями: тень и хвоя
const snowBlue = C('#c7d3e2'); // ложбины
const soot = C('#a9a8a6'); // гарь: сажа и пепел из-под снега
const straw = C('#cbb98a'); // сухая трава ерника — торчит из-под снега
const trodden = C('#cfc3ad'); // зимник: утоптанный, с колеёй
const mudSalt = C('#8d7660'); // солонец: истоптанная солёная глина
const iceA = C('#b6cbd8'); // лёд у берега — светлее
const iceB = C('#8fadc1'); // лёд над глубиной
const bed = C('#3e5651'); // дно полыньи
const rockA = C('#8e9298'); // гранит: холодный серый
const rockB = C('#a9adb3');
const rockC = C('#70757c');
const rockHi = C('#c9ced5');

/**
 * Цвет земли в точке. ny — насколько склон пологий (1 — ровно).
 * w — что это за поверхность, для рисованных текстур (surface.js): [трава, камень, лёд (вместо песка), тропа].
 */
export function taigaTint(c, x, y, z, ny, w) {
  const n1 = fbm2(x * 0.11, z * 0.11, 3);
  const n2 = fbm2(x * 0.5 + 9, z * 0.5 + 4, 2);
  w[0] = w[1] = w[2] = w[3] = 0;
  if (y < -0.1) {
    // полынья у Тёплого ключа: тёмное дно с камнями
    c.copy(bed).multiplyScalar(0.9 + n2 * 0.2);
    w[1] = 0.4;
    return;
  }
  const hi = sstep(46, 74, y);
  const big = fbm2(x * 0.019 + 4, z * 0.019 + 6, 3);
  if (ny < 0.6 || (y > 70 && ny < 0.8)) {
    // скала: пласты гранита, выше — в снежной пыли
    const band = 0.5 + 0.5 * Math.sin(y * 0.38 + big * 6 + n1 * 1.4 * (1 - hi));
    c.lerpColors(rockA, rockB, band);
    c.lerp(rockC, 0.5 * sstep(0.6, 0.9, 0.5 + 0.5 * Math.sin(y * 0.15 + big * 4)));
    c.multiplyScalar(0.86 + (n1 * (1 - hi) + big * hi) * 0.24);
    c.lerp(rockHi, 0.4 * sstep(60, 150, y));
    w[1] = 1;
    return;
  }
  // снег: на открытом — белый с голубизной, в ложбинах синее, под елями серее
  c.copy(snowOpen);
  c.lerp(snowBlue, 0.55 * sstep(0.55, 0.85, big) * (1 - hi) + 0.25 * sstep(0.6, 0.9, n2));
  const wd = woodK(x, z);
  if (wd > 0.02) c.lerp(snowShade, 0.7 * wd * (0.7 + 0.3 * n2));
  const bk = burnK(x, z);
  if (bk > 0.02) c.lerp(soot, 0.45 * bk * sstep(0.35, 0.75, n1));
  // ерник: из-под снега торчит сухая трава (её пучки — grass.js, по доле травы w[0])
  const dm = Math.hypot(x - MEADOW.x, z - MEADOW.z);
  const mead = sstep(MEADOW.r + 10, MEADOW.r - 20, dm);
  if (mead > 0.01) {
    c.lerp(straw, 0.18 * mead * sstep(0.4, 0.7, n1));
    w[0] = 0.45 * mead * (0.6 + 0.4 * n2);
  }
  // редкая сухая трава по опушкам и на увалах
  if (w[0] < 0.1 && wd < 0.3) w[0] = 0.12 * sstep(0.55, 0.8, n1) * (1 - hi);
  // зимник и тропы: утоптанный снег с колеёй
  const td = trailD(x, z);
  if (td < 3.4) {
    const k = 0.85 * Math.exp(-((td / 1.3) ** 2)) * (0.72 + 0.28 * n2);
    c.lerp(trodden, k);
    w[3] = k;
    w[0] *= 1 - k;
  }
  // двор зимовья вытоптан
  const dc = Math.hypot(x - CORDON.x, z - CORDON.z);
  if (dc < CORDON.r) {
    const k = 0.65 * sstep(CORDON.r, CORDON.r - 9, dc) * (0.6 + 0.4 * n2);
    c.lerp(trodden, k);
    w[3] = Math.max(w[3], k);
    w[0] *= 1 - k;
  }
  // солонец: истоптанная солёная глина, снега почти нет
  const dl = Math.hypot(x - LICK.x, z - LICK.z);
  if (dl < LICK.r + 4) {
    const k = sstep(LICK.r + 4, LICK.r - 3, dl + (n1 - 0.5) * 3);
    c.lerp(mudSalt, 0.85 * k);
    w[3] = Math.max(w[3], k);
    w[0] *= 1 - k;
  }
  // у полыньи снег подтаял: тёмная мокрая кромка
  const ds = Math.hypot(x - SPRING.x, z - SPRING.z);
  if (ds < SPRING.r + 4) {
    const k = sstep(SPRING.r + 4, SPRING.r, ds);
    c.lerp(bed, 0.5 * k);
    w[3] = Math.max(w[3], 0.8 * k);
  }
  // лёд: светлый у берега, темнее над глубиной; на переправе — исхожен
  const ik = iceK(x, z);
  if (ik > 0.01) {
    const deep = Math.max(sstep(2, 14, -(riverD(x, z) - riverW(x, z))) * 0.6, sstep(4, LAKE.r * 0.7, lakeD(x, z)));
    const ice = iceA.clone().lerp(iceB, deep * (0.7 + 0.3 * n1));
    c.lerp(ice, ik);
    w[2] = ik;
    w[0] *= 1 - ik;
    w[3] *= 1 - ik;
  }
  void FORD;
}

/**
 * Рельеф пади: подробный кусок (всё, где ходят) и грубые — горы до горизонта.
 * buildGround(x0, x1, z0, z1, nx, nz) — сетка по groundH с красками (world.js).
 */
export function buildTaigaTerrain(buildGround) {
  const g = new THREE.Group();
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
  strip(-FAR, FAR, -FAR, V.z0 + lap, 9);
  strip(-FAR, FAR, V.z1 - lap, FAR * 0.8);
  strip(-FAR, V.x0 + lap, V.z0 + lap, V.z1 - lap, 11);
  strip(V.x1 - lap, FAR, V.z0 + lap, V.z1 - lap, 11);
  return g;
}
export { BOUNDS, LAKE, FORD };
