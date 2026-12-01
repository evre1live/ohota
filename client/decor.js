// Скальные выходы и мелочь природы из готовых моделей — по самому рельефу, а не по списку мест.
//
// Где земля каменная (крутой склон или «каменные» вершины сетки — то, что surface.js рисует текстурой камня),
// встают глыбы-утёсы: они закрывают рисованный камень настоящим объёмом. Чем круче и выше склон, тем крупнее глыба.
// Там, где уже стоят утёсы и камни мира (ENV.rocks, скалы у водопадов), новых не ставим.
// По тем же данным сетки — пучки травы на лугах, папоротник под соснами, рогоз у воды, цветущие кусты, галька на
// пляжах и плиты на каменистой кромке. Всё складывается в ENV.decor: { id, x, y — низ, z, s | w,h,d, ry, rx, rz }
// и встаёт россыпью копий (envmodels.js).
import { ENV } from './envmodels.js';
import { LOC_ID } from './loc/id.js';
import { groundH, FALLS, deckAt, ARCH, HAS, SPAWN, BACKWATER, WORLD, DECKS, valleyD } from './terrain.js';
import { spot01 } from './scatter.js';

// какие глыбы закрывают склоны на этой локации: [модель, доля]
const CRAG = {
  keys: [['env-coral', 1]]
}[LOC_ID] || [['env-cliff2', 1], ['env-cliff1', 1]]; // одна порода — два вида глыб из одной серии: пласты и уступы
// мелочь: что растёт на этой локации и как густо (доля клеток, где встанет)
const FLORA = {
  bay: { grass: 0.22, fern: 0, flowers: 0.05, reeds: 0.5, pebbles: 0.16, shore: 0.4 },
  lake: { grass: 0.26, fern: 0.4, flowers: 0.04, reeds: 0.55, pebbles: 0.18, shore: 0.4 },
  keys: { grass: 0.16, fern: 0, flowers: 0.07, reeds: 0, pebbles: 0.07, shore: 0 },
  blue: { grass: 0.2, fern: 0.3, flowers: 0.02, reeds: 0, pebbles: 0.14, shore: 0.45 },
  cascade: { grass: 0.16, fern: 0.6, flowers: 0.06, reeds: 0.25, pebbles: 0.07, shore: 0.3 },
  mangrove: { grass: 0.12, fern: 0.55, flowers: 0.05, reeds: 0.3, pebbles: 0.03, shore: 0.2 },
  marina: { grass: 0.14, fern: 0, flowers: 0.08, reeds: 0, pebbles: 0.04, shore: 0 },
  ridge: { grass: 0.16, fern: 0.5, flowers: 0.05, reeds: 0.5, pebbles: 0.2, shore: 0.35 },
  // зима: зелени и тростника нет, лёд — не галечный пляж; остаются камни по берегам
  taiga: { grass: 0, fern: 0, flowers: 0, reeds: 0, pebbles: 0, shore: 0.25 }
}[LOC_ID] || { grass: 0.2, fern: 0, flowers: 0.03, reeds: 0, pebbles: 0.1, shore: 0.3 };

const pick = (list, u) => {
  const total = list.reduce((s, [, w]) => s + w, 0);
  let v = u * total;
  for (const [id, w] of list) {
    if (v < w) return id;
    v -= w;
  }
  return list[list.length - 1][0];
};
// У базы — наоборот, гуще всего: это то, что игрок видит всё время (этап 37). В радиусе BASE_R от лавки зелень
// встаёт по частой сетке: кайма вдоль настилов (высокие кусты и крупные листья), дальше — трава, цветы и
// папоротник; на песке — галька, валуны и коряга у воды; на мели — рогоз (на островках — кораллы). У каждой
// локации свой набор — лёгкие модели из наборов (kit.js: сотни треугольников, а не тысячи) и немного подробных.
// plants: [модель, доля, размер от, до, где: 'e' — только кайма у настилов, 'f' — только поодаль, '' — везде].
// green/sand/wet — доля мест, где что-то встанет; drift — коряги на песке; shade — деревья у настила (их тень
// ложится на доски): [модель набора, рост в метрах] — породы локации, но отдельной россыпью: все деревья базы
// рисуются одним куском (в общем лесу каждое подняло бы вблизи свой кусок сетки — десятки лишних вызовов отрисовки).
const BASE_R = 27;
const BASE = {
  bay: {
    green: 0.5, sand: 0.14, wet: 0,
    plants: [['kit-tallgrass', 4, 0.55, 0.85, ''], ['kit-drygrass', 3, 0.7, 1.1, ''], ['kit-lavender', 3, 0.7, 1.05, ''], ['kit-agave', 1.6, 0.8, 1.2, ''], ['kit-hedgef', 1.6, 1.7, 2.4, 'e'], ['kit-oleander', 1.0, 1.5, 2.1, 'e']],
    water: null, drift: 2, shade: [['kit-olive1', 8.6], ['kit-btree1', 9.2]]
  },
  lake: {
    green: 0.56, sand: 0.16, wet: 0.34,
    plants: [['kit-fern', 4, 1.0, 1.7, ''], ['kit-tallgrass', 3.5, 0.6, 0.95, ''], ['kit-clover', 2.5, 0.38, 0.55, 'f'], ['kit-lupine', 2.4, 0.8, 1.2, ''], ['kit-hosta', 1.6, 0.8, 1.2, 'e'], ['kit-mushroom', 0.7, 0.28, 0.42, 'f']],
    water: 'env-reeds', drift: 2, shade: [['kit-pine2', 10.5], ['kit-birch1', 9]]
  },
  keys: {
    green: 0.5, sand: 0.13, wet: 0.42,
    plants: [['kit-plant1', 3, 1.0, 1.8, ''], ['kit-tallgrass', 3, 0.55, 0.85, 'f'], ['kit-agave', 2, 0.8, 1.25, ''], ['kit-hosta', 1.6, 0.8, 1.2, ''], ['kit-bushf', 2.2, 1.3, 1.9, 'e'], ['kit-primrose', 1.2, 0.55, 0.8, 'f']],
    water: 'env-coral', drift: 2, shade: [['kit-palm1', 8.4], ['kit-palm1', 7.4]]
  },
  blue: {
    green: 0.52, sand: 0.11, wet: 0,
    plants: [['kit-fern', 3.5, 1.0, 1.6, ''], ['kit-tallgrass', 3.5, 0.6, 0.9, ''], ['kit-clover', 2.2, 0.38, 0.55, 'f'], ['kit-hosta', 2, 0.8, 1.25, ''], ['kit-lupine', 2, 0.8, 1.15, '']],
    water: null, drift: 2, shade: [['kit-maple', 6.2], ['kit-pine1', 10]]
  },
  cascade: {
    green: 0.66, sand: 0.14, wet: 0.3,
    plants: [['kit-fern', 4, 1.2, 2.0, ''], ['kit-plant1', 3, 1.2, 2.2, ''], ['kit-hosta', 2.2, 0.9, 1.4, ''], ['kit-jplant7', 2, 0.9, 1.4, 'f'], ['kit-heliconia', 2, 1.5, 2.2, 'e'], ['kit-tallgrass', 1.4, 0.6, 0.95, 'f']],
    water: 'env-reeds', drift: 1, shade: [['kit-jtree1', 11], ['kit-palm2', 8.2]]
  },
  mangrove: {
    green: 0.62, sand: 0.14, wet: 0.36,
    plants: [['kit-fern', 4, 1.2, 1.9, ''], ['kit-plant1', 2.2, 1.1, 2.0, ''], ['kit-hosta', 2, 0.9, 1.4, ''], ['kit-jplant7', 1.6, 0.9, 1.4, 'f'], ['kit-tallgrass', 2, 0.6, 0.95, ''], ['kit-heliconia', 1.4, 1.5, 2.1, 'e']],
    water: 'env-reeds', drift: 2, shade: [['kit-mtwist1', 9.5], ['kit-palm1', 8.2]]
  },
  marina: {
    green: 0.5, sand: 0.1, wet: 0,
    plants: [['kit-bushf', 2.6, 1.3, 1.9, 'e'], ['kit-plant1', 2, 1.0, 1.7, ''], ['kit-agave', 2.4, 0.8, 1.25, ''], ['kit-hedgef', 1.6, 1.7, 2.4, 'e'], ['kit-tallgrass', 2, 0.55, 0.8, 'f'], ['kit-primrose', 1.6, 0.55, 0.8, 'f']],
    water: null, drift: 0, shade: [['kit-palm1', 8.4], ['kit-palm1', 7.6]]
  },
  taiga: { green: 0, sand: 0, wet: 0, plants: [], water: null, drift: 0, shade: [] },
  ridge: {
    green: 0.5, sand: 0.1, wet: 0,
    plants: [['kit-fern', 3, 1.0, 1.6, ''], ['kit-tallgrass', 4, 0.6, 0.95, ''], ['kit-lupine', 2.6, 0.8, 1.25, ''], ['kit-lupinep', 1.2, 0.8, 1.15, 'f'], ['kit-yarrow', 1.4, 0.6, 0.9, 'f'], ['kit-rowan', 1.0, 1.5, 2.2, 'e'], ['kit-toadstool', 0.6, 0.3, 0.45, 'f']],
    water: null, drift: 0, shade: [['kit-birch1', 9.5], ['kit-larch1', 12]]
  }
}[LOC_ID] || { green: 0.4, sand: 0.25, wet: 0, plants: [['kit-tallgrass', 1, 0.6, 0.9, '']], water: null, drift: 0, shade: [] };
// Где у настила базы встать дереву: места общие для всех баз (настил, лавка и пирс у них одинаковые), годится ли
// место — решает рельеф локации. Сначала те, чья тень в середине дня ложится на доски (солнце с юга).
// где на мели у настила встать мангру (протока): по бокам базы — у восточного края настила и у мостков к западной
// площадке; перед настилом и у пирса чисто — оттуда забрасывают
const WADE_AT = [[9.8, 2.0], [-16.6, 4.4], [-25.5, 13.4], [11.8, 6.2], [-24.5, 4.4]];
const SHADE_AT = [[-10.4, 20.2], [9.6, 18.4], [-1.2, 21.4], [11.2, 9.4], [-18.6, 14.6], [3.6, 23.6], [-16.2, 20.6]];
const CELL = 4.5; // клетка скальных выходов, м
const SMALL = 5; // клетка мелочи, м

/** До какой высоты место уже закрыто утёсом или камнем мира (или скалой у водопада); −∞ — ничем. */
function coverTop(x, z, pad) {
  let top = -Infinity;
  for (const id in ENV.rocks)
    for (const r of ENV.rocks[id]) {
      const R = Math.max(r.w, r.d) * 0.5 + pad;
      if ((r.x - x) ** 2 + (r.z - z) ** 2 < R * R) top = Math.max(top, r.y + r.h);
    }
  for (const p of ENV.singles) {
    if (!p.rock || !p.fit) continue;
    const R = Math.max(p.fit[0], p.fit[2]) * 0.5 + pad;
    if ((p.x - x) ** 2 + (p.z - z) ** 2 < R * R) top = Math.max(top, p.y + p.fit[1]);
  }
  return top;
}
const covered = (x, z, pad) => coverTop(x, z, pad) > -Infinity;
/** Где падает вода (сама струя и речка над ней) и где стоит арка — туда ни глыб, ни травы. */
function busy(x, z, pad = 0) {
  for (const f of FALLS) {
    const dx = x - f.x;
    const dz = z - f.z;
    const along = dx * f.nx + dz * f.nz; // + — к воде
    const lat = Math.abs(-dx * f.nz + dz * f.nx);
    if (along > -14 - pad && along < 12 + pad && lat < (f.w || 1.25) * 1.5 + 1.6 + pad) return true;
  }
  if (HAS.arch && (ARCH.x - x) ** 2 + (ARCH.z - z) ** 2 < (ARCH.w * 0.6) ** 2) return true;
  return !!deckAt(x, z, -1.5);
}

/**
 * Разобрать сетку рельефа (world.js: куски с userData.grid, атрибуты normal и aGround) и разложить ENV.decor.
 * Вызывать после buildScenery: утёсы и камни мира к этому времени уже в ENV.rocks.
 * groundAt(x, z) → { y, ny, wg, ws, wr, wp } — что за земля в точке (world.js): по ней встаёт зелень у базы.
 */
export function collectDecor(terrain, groundAt) {
  const out = (ENV.decor = []);
  const crag = new Map(); // клетка → { n, nr, x, z, nx, ny, nz, y0, y1 }
  const soft = new Map(); // клетка мелочи → лучшие точки по видам
  const keyOf = (x, z, c) => Math.floor(x / c) + ':' + Math.floor(z / c);
  for (const m of terrain.children) {
    const g = m.userData.grid;
    if (!g || (g.x1 - g.x0) / g.nx > 3.2) continue; // грубые куски (горы, дальнее море) — без мелочи
    const p = m.geometry.attributes.position;
    const nA = m.geometry.attributes.normal;
    const wA = m.geometry.attributes.aGround;
    if (!wA) continue;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const y = p.getY(i);
      const z = p.getZ(i);
      const ny = nA.getY(i);
      const wg = wA.getX(i);
      const wr = wA.getY(i);
      const ws = wA.getZ(i);
      const wp = wA.getW(i);
      // ── каменная земля над водой ──
      if (y > 0.35) {
        const k = keyOf(x, z, CELL);
        let c = crag.get(k);
        if (!c) crag.set(k, (c = { n: 0, nr: 0, x: 0, z: 0, nx: 0, ny: 0, nz: 0, y0: 1e9, y1: -1e9 }));
        c.n++;
        if (ny < 0.68 || wr > 0.5) {
          c.nr++;
          c.x += x;
          c.z += z;
          c.nx += nA.getX(i);
          c.ny += ny;
          c.nz += nA.getZ(i);
          c.y0 = Math.min(c.y0, y);
          c.y1 = Math.max(c.y1, y);
        }
      }
      // ── мелочь: в каждой клетке по виду одна точка — та, что подходит лучше ──
      const k2 = keyOf(x, z, SMALL);
      let s = soft.get(k2);
      if (!s) soft.set(k2, (s = {}));
      const best = (kind, score, extra) => {
        if (score <= 0) return;
        const b = s[kind];
        if (!b || score > b.score) s[kind] = { score, x, y, z, ny, ...extra };
      };
      if (y > 0.9 && y < 40 && ny > 0.86 && wg > 0.85 && wp < 0.1) best('grass', wg * ny + spot01(x, z, 21) * 0.3);
      if (y > -0.45 && y < 0.25 && ny > 0.8 && wr < 0.4) best('reeds', 1 - Math.abs(y + 0.1) + spot01(x, z, 22) * 0.3);
      if (y > -0.05 && y < 0.55 && ws > 0.7 && ny > 0.9) best('pebbles', ws + spot01(x, z, 23) * 0.3);
      if (y > -0.4 && y < 0.9 && (wr > 0.5 || ny < 0.8)) best('shore', wr + (1 - ny) + spot01(x, z, 24) * 0.3, { nx: nA.getX(i), nz: nA.getZ(i) });
    }
  }

  // ── скальные выходы ──
  let crags = 0;
  for (const c of crag.values()) {
    if (c.nr < 3 || c.nr < c.n * 0.45) continue;
    const x = c.x / c.nr;
    const z = c.z / c.nr;
    // за краем долины глыбы ставим через одну: это дальний план
    { const vd = valleyD(x, z); if (vd > 44 || (vd > 14 && spot01(x, z, 29) > 0.5)) continue; }
    if (busy(x, z)) continue;
    const hl = Math.hypot(c.nx, c.nz);
    // Отвесная стена — сплошь глыбами. Склон умеренный (камень на нём лишь проступает пятнами) или ровная каменная
    // площадка — редкий валун: сплошной россыпью такой склон превращался в осыпь
    const steep = 1 - c.ny / c.nr;
    // (порог 0,42 в долине «Охоты» одевал глыбами каждый крутой косогор — издали склоны выглядели каменной кладкой)
    const flat = hl < c.ny * 0.25 || steep < (LOC_ID === 'ridge' ? 0.56 : LOC_ID === 'taiga' ? 0.47 : 0.42);
    if (flat && spot01(x, z, 30) > 0.28) continue;
    const ox = flat ? 1 : c.nx / hl; // куда смотрит склон (наружу)
    const oz = flat ? 0 : c.nz / hl;
    const u = spot01(x, z, 31);
    const id = flat ? (LOC_ID === 'keys' ? 'env-coral' : 'env-rock1') : pick(CRAG, u);
    const w = CELL * (flat ? 0.55 + u * 0.4 : 1.55 + spot01(x, z, 32) * 0.45);
    const d = w * 0.72;
    // от подножия (ниже по склону) до бровки (выше): глыба закрывает весь камень клетки и чуть выступает над ним
    const yb = Math.min(groundH(x + ox * d * 0.5, z + oz * d * 0.5), c.y0) - 0.7;
    const yt = Math.max(groundH(x - ox * d * 0.5, z - oz * d * 0.5), c.y1) + 0.35 + w * 0.06;
    // ниже — уже утёс мира: начинаем над ним
    const ct = coverTop(x, z, 0.5);
    if (ct > yt - 0.6) continue;
    const base = flat ? Math.max(groundH(x, z), -0.6) - w * 0.17 : Math.max(yb, -1.6, ct - 1.0);
    const H = flat ? w * 0.5 : Math.max(yt - base, w * 0.45);
    // высокая стена — несколькими глыбами одна над другой: каждая на своей высоте склона, чуть выступает из него
    const levels = flat ? 1 : Math.max(1, Math.ceil(H / (w * 1.15)));
    for (let k = 0; k < levels; k++) {
      const lb = base + (k * H) / levels - (k ? 0.9 : 0);
      const lt = base + ((k + 1) * H) / levels + (k + 1 < levels ? 0.3 : 0);
      let px = x;
      let pz = z;
      if (levels > 1) {
        // точка склона на середине этого яруса: идём от клетки вверх по склону, пока земля не поднимется до неё
        const ym = (lb + lt) / 2;
        let t = -d;
        while (t < d * 5 && groundH(x - ox * t, z - oz * t) < ym) t += 0.3;
        px = x - ox * (t - d * 0.18);
        pz = z - oz * (t - d * 0.18);
      }
      const u2 = spot01(px, pz, 38);
      const kid = k ? pick(CRAG, u2) : id;
      const ry = flat ? spot01(x, z, 33) * Math.PI * 2 : Math.atan2(-ox, -oz) + (spot01(px, pz, 34) < 0.5 ? Math.PI : 0) + (spot01(px, pz, 35) - 0.5) * 0.35;
      // низкая и широкая глыба выходит приплюснутой «шляпкой» — такой делаем её уже
      const lw = Math.min(w * (k ? 0.92 + u2 * 0.2 : 1), Math.max((lt - lb) / 0.55, CELL * 0.9));
      out.push({ id: kid, x: px, y: lb, z: pz, w: lw, h: lt - lb, d: null, ry, rx: (spot01(px, pz, 36) - 0.5) * 0.12, rz: (spot01(px, pz, 37) - 0.5) * 0.12, crag: true });
      crags++;
    }
  }

  // ── мелочь ──
  const near = (x, z) => Math.hypot(x - SPAWN.x, z - SPAWN.z) < 9; // у лавки и пирса — чисто
  const inWorld = (x, z, m) => x > WORLD.x0 - m && x < WORLD.x1 + m && z > WORLD.z0 - m && z < WORLD.z1 + m;
  const pines = [...(ENV.flora['env-pine'] || []), ...(ENV.flora['env-birch'] || [])];
  for (const s of soft.values()) {
    for (const kind in s) {
      const b = s[kind];
      const { x, y, z } = b;
      if (busy(x, z, 1) || near(x, z)) continue;
      const u = spot01(x, z, 41);
      const ry = spot01(x, z, 42) * Math.PI * 2;
      if (kind === 'grass') {
        if (!inWorld(x, z, 70)) continue;
        // под соснами — папоротник, на открытом лугу — трава и изредка цветущий куст
        const tree = FLORA.fern && pines.some((t) => (t.x - x) ** 2 + (t.z - z) ** 2 < 4.5 * 4.5);
        if (tree && u < FLORA.fern) out.push({ id: 'env-fern', x, y: y - 0.05, z, s: 1.1 + spot01(x, z, 43) * 0.7, ry });
        else if (u < FLORA.flowers) out.push({ id: 'env-flowerbush', x, y: y - 0.08, z, s: 1.1 + spot01(x, z, 44) * 0.6, ry });
        else if (u < FLORA.flowers + FLORA.grass) out.push({ id: 'env-grass', x, y: y - 0.04, z, s: 0.75 + spot01(x, z, 45) * 0.55, ry });
      } else if (kind === 'reeds') {
        if (!FLORA.reeds || u > FLORA.reeds * (Math.hypot(x - BACKWATER.x, z - BACKWATER.z) < BACKWATER.r + 8 ? 1.6 : 1)) continue;
        if (covered(x, z, 0.3)) continue;
        out.push({ id: 'env-reeds', x, y: y - 0.1, z, s: 1.5 + spot01(x, z, 46) * 0.8, ry });
      } else if (kind === 'pebbles') {
        if (u > FLORA.pebbles || covered(x, z, 0.3)) continue;
        out.push({ id: 'env-pebbles', x, y: y - 0.05, z, s: 1.3 + spot01(x, z, 47) * 1.1, ry });
      } else if (kind === 'shore') {
        if (u > FLORA.shore || covered(x, z, 0.5)) continue;
        // плита лежит вдоль кромки: длинной стороной по берегу
        const hl = Math.hypot(b.nx, b.nz);
        const r2 = hl > 0.05 ? Math.atan2(-b.nx / hl, -b.nz / hl) : ry;
        out.push({ id: 'env-shore', x, y: Math.min(y, 0.2) - 0.35, z, s: 2.6 + spot01(x, z, 48) * 2.2, ry: r2 });
      }
    }
  }
  // ── у базы: передний план ──
  const n0 = out.length;
  let lush = 0;
  let trees = 0;
  let drift = 0;
  if (groundAt) {
    // вплотную к настилу — 0, в полутора метрах — 1, в трёх — 2, дальше — 3
    const edgeOf = (x, z) => (deckAt(x, z, -0.45) ? 0 : deckAt(x, z, -1.7) ? 1 : deckAt(x, z, -3.4) ? 2 : 3);
    const falls = (x, z) => FALLS.some((f) => Math.abs(-(x - f.x) * f.nz + (z - f.z) * f.nx) < (f.w || 1.25) * 1.5 + 1.6 && (x - f.x) * f.nx + (z - f.z) * f.nz > -14 && (x - f.x) * f.nx + (z - f.z) * f.nz < 12);
    const lists = { e: BASE.plants.filter((p) => p[4] !== 'f'), f: BASE.plants.filter((p) => p[4] !== 'e') };
    const plant = (list, u) => {
      let v = u * list.reduce((t, p) => t + p[1], 0);
      for (const p of list) {
        if (v < p[1]) return p;
        v -= p[1];
      }
      return list[0];
    };
    // ── деревья у настила: кроны над досками, пятнистая тень ──
    const shade = [];
    {
      for (const [ax, az] of BASE.shade.length ? SHADE_AT : []) {
        if (shade.length >= 4) break;
        // место сдвигается к ближайшей годной точке: на земле, не на обрыве, не на настиле, не на тропе
        let best = null;
        for (let k = 0; k < 13 && !best; k++) {
          const x = ax + (k ? Math.cos(k * 2.4) * (0.8 + k * 0.22) : 0);
          const z = az + (k ? Math.sin(k * 2.4) * (0.8 + k * 0.22) : 0);
          const g = groundAt(x, z);
          if (g.y < 0.55 || g.y > 7 || g.ny < 0.8 || g.wp > 0.3 || deckAt(x, z, -1.5) || falls(x, z) || covered(x, z, 0.8)) continue;
          if (Object.values(ENV.flora).some((l) => l.some((t) => t.s > 3 && (t.x - x) ** 2 + (t.z - z) ** 2 < 20))) continue; // там уже растёт
          best = { x, y: g.y, z };
        }
        if (!best || shade.some((t) => (t.x - best.x) ** 2 + (t.z - best.z) ** 2 < 49)) continue;
        const [id, h] = BASE.shade[shade.length % BASE.shade.length];
        shade.push({ ...best, id, h });
      }
      for (const t of shade) {
        out.push({ id: t.id, tree: true, x: t.x, y: t.y - 0.14, z: t.z, s: t.h * (0.9 + spot01(t.x, t.z, 71) * 0.2), ry: spot01(t.x, t.z, 72) * Math.PI * 2 });
        trees++;
      }
    }
    // ── протока: мангры вплотную к базе — на мели по бокам настила, корни-арки у самых свай ──
    // (одной моделью и той же россыпью, что деревья у настила: в общем лесу каждый поднял бы вблизи свой кусок сетки)
    if (LOC_ID === 'mangrove') {
      const wade = [];
      for (const [ax, az] of WADE_AT) {
        if (wade.length >= 2) break;
        let best = null;
        for (let k = 0; k < 9 && !best; k++) {
          const x = ax + (k ? Math.cos(k * 2.4) * (0.7 + k * 0.25) : 0);
          const z = az + (k ? Math.sin(k * 2.4) * (0.7 + k * 0.25) : 0);
          const g = groundAt(x, z);
          if (g.y > 0.2 || g.y < -1.0 || deckAt(x, z, -1.3) || (ENV.flora['env-oak'] || []).some((t) => (t.x - x) ** 2 + (t.z - z) ** 2 < 30)) continue;
          best = { x, y: g.y, z };
        }
        if (!best || wade.some((t) => (t.x - best.x) ** 2 + (t.z - best.z) ** 2 < 49)) continue;
        wade.push(best);
        out.push({ id: 'env-mangrove1', tree: true, x: best.x, y: best.y - 0.2, z: best.z, s: 7.2 + spot01(best.x, best.z, 73) * 1.6, ry: spot01(best.x, best.z, 74) * Math.PI * 2 });
        trees++;
      }
    }
    // ── коряги на песке у воды ──
    const logs = [];
    {
      // годные места — ровный песок у самой воды, не у настила; из них берутся разнесённые, всегда одни и те же
      const cand = [];
      for (let gx = -BASE_R; gx <= BASE_R; gx += 1.6)
        for (let gz = -BASE_R; gz <= BASE_R; gz += 1.6) {
          const x = SPAWN.x + gx;
          const z = SPAWN.z + gz;
          if (gx * gx + gz * gz > BASE_R * BASE_R || gx * gx + gz * gz < 64) continue;
          const g = groundAt(x, z);
          if (g.y < 0.05 || g.y > 0.6 || g.ny < 0.9 || g.ws < 0.6 || deckAt(x, z, -2.4) || falls(x, z) || covered(x, z, 1)) continue;
          cand.push({ x, z, y: g.y, u: spot01(x, z, 80) });
        }
      cand.sort((a, b) => a.u - b.u);
      for (const c of cand) {
        if (logs.length >= BASE.drift) break;
        if (logs.some((l) => (l.x - c.x) ** 2 + (l.z - c.z) ** 2 < 100)) continue;
        logs.push(c);
        // ствол лежит на боку (модель стоит вдоль y): кладём его поворотом вокруг z, комель чуть утоплен в песок
        out.push({ id: 'kit-snag1', x: c.x, y: c.y + 0.16, z: c.z, s: 3.0 + spot01(c.x, c.z, 82) * 1.8, ry: spot01(c.x, c.z, 83) * Math.PI * 2, rz: 1.42 + spot01(c.x, c.z, 84) * 0.12 });
        drift++;
      }
    }
    // ── зелень, галька и водяные растения: по частой сетке со сдвигом ──
    const STEPG = 1.08;
    for (let gx = -BASE_R; gx <= BASE_R; gx += STEPG)
      for (let gz = -BASE_R; gz <= BASE_R; gz += STEPG) {
        const x = SPAWN.x + gx + (spot01(gx, gz, 60) - 0.5) * STEPG * 0.92;
        const z = SPAWN.z + gz + (spot01(gx, gz, 61) - 0.5) * STEPG * 0.92;
        const dS = Math.hypot(x - SPAWN.x, z - SPAWN.z);
        if (dS > BASE_R) continue;
        const edge = edgeOf(x, z);
        if (!edge || falls(x, z)) continue;
        const g = groundAt(x, z);
        const u = spot01(x, z, 64);
        const fade = 1 - Math.max(0, (dS - 17) / (BASE_R - 17)) * 0.85; // к краю зоны редеет: дальше — обычный луг
        const ry = spot01(x, z, 66) * Math.PI * 2;
        const k = spot01(x, z, 67);
        if (g.y > 0.5 && g.ny > 0.78 && g.wg > 0.5 && g.wp < 0.22) {
          // у самого настила — сплошная кайма, дальше — реже
          if (u > BASE.green * fade * (edge === 1 ? 1.6 : edge === 2 ? 1.15 : 0.8)) continue;
          if (shade.some((t) => (t.x - x) ** 2 + (t.z - z) ** 2 < 0.8)) continue; // не в стволе
          const p = plant(edge === 1 ? lists.e : edge === 2 ? BASE.plants : lists.f, spot01(x, z, 65));
          out.push({ id: p[0], x, y: g.y - 0.06, z, s: p[2] + k * (p[3] - p[2]), ry });
        } else if (g.y > 0.08 && g.y < 1.4 && g.ny > 0.85 && g.ws > 0.5 && g.wr < 0.4) {
          if (u > BASE.sand * fade || covered(x, z, 0.3)) continue;
          // на песке: галька, пучки травы, изредка валун (small — своя лёгкая россыпь тех же моделей, envmodels.js)
          const v = spot01(x, z, 65);
          if (v < 0.42) out.push({ id: 'env-pebbles', small: true, x, y: g.y - 0.05, z, s: 1.1 + k * 1.0, ry });
          else if (v < 0.56) out.push({ id: LOC_ID === 'keys' ? 'env-coral' : 'env-rock1', small: true, x, y: g.y - 0.12, z, s: 0.5 + k * 0.7, ry });
          else out.push({ id: 'kit-tallgrass', x, y: g.y - 0.05, z, s: 0.5 + k * 0.35, ry });
        } else if (BASE.water && g.y < -0.1 && g.y > (BASE.water === 'env-coral' ? -2.4 : -0.5) && g.ny > 0.75) {
          // кораллы — подробные: их десятка полтора на всю базу, не больше; рогоз — куртинами, не сплошь
          if (u > BASE.wet * fade * (BASE.water === 'env-coral' ? 0.085 : 0.5) || covered(x, z, 0.3)) continue;
          if (BASE.water === 'env-coral') out.push({ id: 'env-coral', small: true, x, y: g.y - 0.1, z, s: 0.6 + k * 1.0, ry });
          else out.push({ id: 'env-reeds', small: true, x, y: g.y - 0.1, z, s: 1.4 + k * 0.9, ry });
        } else continue;
        lush++;
      }
  }
  // base — что встало у базы (для проверок): [модель, x, z, y]
  return { crags, decor: out.length - crags, lush, trees, drift, base: out.slice(n0).map((d) => [d.id, +d.x.toFixed(2), +d.z.toFixed(2), +d.y.toFixed(2)]) };
}
