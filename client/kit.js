// Свой облик у каждой локации: какие модели из наборов (tools/kit.js, art/kit.json) встают на места,
// которые процедурный мир отметил в ENV. Одна запись процедурного мира («здесь сосна ростом 9 м») становится
// одной из нескольких моделей набора — по месту, всегда одной и той же (spot01), чтобы лес не был из клонов.
//
// use — модели и их доли; k — поправка роста (модели приведены к наибольшему размеру 1); opt — как рисовать
// (как у Scatter.add). Если хоть одной модели нет (набор не собран, пробная версия) — остаётся прежняя модель.
import { LOC_ID } from './loc/id.js';

const G = (k) => ({ r: k, g: k, b: k });
/**
 * Камни локации из готовых подробных моделей. small — валуны (env-rock1), tall — глыбы и столбы (env-rock2, env-rock3).
 * fit: каждому месту — та модель, которую под его размеры придётся растягивать меньше всего (среди близких — по доле).
 */
// Цвет и яркость у всех камней общие — камень локации (stone.js), здесь только какие модели где стоят.
const rocks = (small, tall) => ({
  'env-rock1': { use: small, fit: true, opt: { cell: 104, near: 60, vary: 0.2, rock: true } },
  'env-rock2': { use: tall, fit: true, opt: { cell: 400, near: 1e5, vary: 0.15, rock: true } },
  'env-rock3': { use: tall, fit: true, opt: { cell: 400, near: 1e5, vary: 0.15, rock: true } }
});

const SWAP = {
  // Рябиновый кряж — осенняя тайга: тёмные ели, золотые лиственницы и берёзы, оранжевые осины, красные клёны,
  // рябина и жёлтый кустарник в подлеске, окатанные серые валуны
  ridge: {
    'env-pine': { use: [['kit-spruce1', 1], ['kit-spruce3', 1], ['kit-spruce4', 0.8]], k: 1.0, opt: { cell: 200, near: 42, sway: 0.008, vary: 0.4, tint: { r: 0.9, g: 0.98, b: 0.96 } } },
    'env-palm': { use: [['kit-larch1', 1], ['kit-larch2', 1]], k: 1.0, opt: { cell: 200, near: 42, sway: 0.009, vary: 0.3 } },
    'env-birch': { use: [['kit-birch1', 1], ['kit-birch4', 1], ['kit-aspen3', 0.7]], k: 1.0, opt: { cell: 200, near: 42, sway: 0.014, vary: 0.3 } },
    'env-oak': { use: [['kit-aspen1', 1], ['kit-aspen2', 1], ['kit-maple1', 0.8]], k: 1.0, opt: { cell: 200, near: 42, sway: 0.012, vary: 0.35 } },
    'env-bush': { use: [['kit-rowan', 1], ['kit-bushy', 0.9], ['kit-bushg', 0.7]], k: 1.0, opt: { cell: 200, sway: 0.006, near: 24, far: 190, vary: 0.35 } },
    ...rocks([['kit-rock1', 1], ['kit-rock2', 1], ['kit-rock3', 1], ['env-rock1', 0.7], ['env-granite', 0.5]], [['env-seastack', 1], ['env-rock1', 0.6], ['kit-rock3', 0.5]])
  },
  // Таёжная падь — зима: тёмные ели и кедры под снегом, голые берёзы, сухостой в гари, ерник и ивняк в подлеске;
  // снег на ветвях и камнях кладёт шейдер (surface.js, uSnow)
  taiga: {
    'env-pine': { use: [['tk-spruce1', 1], ['tk-spruce3', 1], ['tk-spruce4', 0.8], ['tk-spruce5', 0.7]], k: 1.0, opt: { cell: 200, near: 42, sway: 0.006, vary: 0.35, tint: { r: 0.92, g: 0.98, b: 1.0 } } },
    'env-palm': { use: [['tk-pine1', 1], ['tk-pine3', 1]], k: 1.0, opt: { cell: 200, near: 42, sway: 0.007, vary: 0.3 } },
    'env-birch': { use: [['tk-birch1', 1], ['tk-birch2', 1], ['tk-birch3', 0.45]], k: 1.0, opt: { cell: 200, near: 42, sway: 0.008, vary: 0.3 } },
    'env-oak': { use: [['tk-snag1', 1], ['tk-snag2', 1], ['tk-snag3', 0.8], ['tk-snag4', 0.8]], k: 1.0, opt: { cell: 200, near: 42, sway: 0.004, vary: 0.3 } },
    'env-bush': { use: [['tk-shrub1', 1], ['tk-shrub2', 1]], k: 1.0, opt: { cell: 200, sway: 0.004, near: 24, far: 190, vary: 0.35 } },
    ...rocks([['tk-rock1', 1], ['tk-rock2', 1], ['tk-rock3', 1], ['env-rock1', 0.7], ['env-granite', 0.5]], [['env-seastack', 1], ['env-rock1', 0.6], ['tk-rock3', 0.5]])
  }
};

// Скалы и утёсы, у которых нет замены, перекрашиваются под геологию места: в бухте тёплый известняк,
// на островках — светлый коралловый камень, на озере — холодный гранит, в океане — бурый базальт.
const kitOff = () => {
  try {
    return !!globalThis.location && new URLSearchParams(globalThis.location.search).get('kit') === '0';
  } catch {
    return false;
  }
};

// Одиночные модели: на озере вместо белого домика с красной крышей (он же стоит у маяка в бухте) — сруб
// с террасой, тёмной черепицей и каменной трубой. glows — окна фасада в долях модели (замеры по tools/kit.js).
// Таёжная падь: те же сруб и утварь двора, только из своего набора (models/kit/taiga.glb) — файл кряжа не грузится
const SINGLES = {
  taiga: Object.fromEntries(['cabin', 'stall', 'bench', 'barrel', 'crate', 'rack', 'table', 'stool', 'bag', 'lantern', 'bucket', 'pegs', 'chest'].map((n) => ['kit-' + n, { id: 'tk-' + n }]))
};
/** Одиночная модель с учётом замены на этой локации. */
export function kitSingle(p) {
  const t = !kitOff() && SINGLES[LOC_ID];
  return t && t[p.id] ? { ...p, ...t[p.id] } : p;
}
/** Где у заменённого дома труба: [вдоль дома, высота, поперёк] в метрах при размере s, или null. */
export function kitChimney(id) {
  const t = !kitOff() && SINGLES[LOC_ID];
  const o = t && t[id];
  return o && o.smoke ? o.smoke.map((v) => v * o.s) : null;
}

/** Замена для модели id на этой локации или null. Выключить все замены — ?kit=0 (для сравнения «было / стало»). */
export function kitSwap(id) {
  if (kitOff()) return null;
  const t = SWAP[LOC_ID];
  return (t && t[id]) || null;
}

/** Как на этой локации рисуется модель набора vid (подкраска, качание, поправка роста k) — по таблице замен; {} — если её там нет. */
export function kitLook(vid) {
  const t = SWAP[LOC_ID] || {};
  for (const sw of Object.values(t)) {
    const u = sw.use.find(([id]) => id === vid);
    if (u) return { ...sw.opt, ...(u[2] || {}), k: (sw.k || 1) * ((u[2] && u[2].k) || 1) };
  }
  return {};
}

/** Делит записи между моделями замены по долям: у каждого места своя модель, и всегда одна и та же. */
export function splitItems(sw, items, pick) {
  const total = sw.use.reduce((s, [, w]) => s + w, 0);
  const out = new Map(sw.use.map(([id]) => [id, []]));
  for (const it of items) {
    let u = pick(it) * total;
    let id = sw.use[sw.use.length - 1][0];
    for (const [vid, w] of sw.use) {
      if (u < w) {
        id = vid;
        break;
      }
      u -= w;
    }
    out.get(id).push(it);
  }
  return out;
}

/**
 * Делит камни между моделями замены по форме: каждому месту {w, h, d} — модель, которую придётся растягивать
 * меньше всего; среди почти одинаково подходящих — по долям (у места всегда одна и та же). size(id) — размеры модели.
 */
export function fitItems(sw, items, size, pick) {
  const out = new Map(sw.use.map(([id]) => [id, []]));
  for (const it of items) {
    const cost = sw.use.map(([id]) => {
      const s = size(id);
      const a = it.w / s[0];
      const b = it.h / s[1];
      const c = it.d / s[2];
      return Math.abs(Math.log(a / b)) + Math.abs(Math.log(c / b)) + Math.abs(Math.log(a / c)) * 0.5;
    });
    const best = Math.min(...cost);
    const ok = sw.use.filter((_, i) => cost[i] <= best + 0.3);
    const total = ok.reduce((t, [, w]) => t + w, 0);
    let u = pick(it) * total;
    let id = ok[ok.length - 1][0];
    for (const [vid, w] of ok) {
      if (u < w) {
        id = vid;
        break;
      }
      u -= w;
    }
    out.get(id).push(it);
  }
  return out;
}
