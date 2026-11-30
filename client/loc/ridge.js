// Рельеф «Рябинового кряжа» для браузера: сама математика — общая с сервером (shared/ridge.js), здесь — то, что
// нужно миру игры под привычными именами (их спрашивают world.js, water.js, envmodels.js и другие).
// Моря, маяка, арки, причалов и лодок на этой локации нет: такие места стоят далеко за краем мира.
import * as R from '../../shared/ridge.js';

export const HAS = { island: false, lighthouse: false, cottage: false, arch: false, reef: false, cape: false, palm: false, wreck: false, skerries: false, sea: false, farIsles: false, mountains: true, cabin: false, islet: false, gulls: false, ridge: true };

export const DECK_Y = R.DECK_Y;
export const WADE = R.WADE;
const NOWHERE = 1e5;
export const ISLAND = { x: NOWHERE, z: NOWHERE };
export const ARCH = { x: NOWHERE, z: NOWHERE, ry: 0, leg: 1, block: 1, w: 1, h: 1, d: 1 };
export const ARCH_LEGS = [];
export const REEF = { x: NOWHERE, z: NOWHERE };
export const CAPE = { ax: NOWHERE, az: NOWHERE, bx: NOWHERE + 1, bz: NOWHERE, r: 1 };
export const PALM = { x: NOWHERE, z: NOWHERE, rx: 1, rz: 1 };
export const WRECK = { x: NOWHERE, z: NOWHERE, r: 1 };
export const SKERRIES = [];
export const LIGHTHOUSE = { x: NOWHERE, z: NOWHERE };
export const COTTAGE = { x: NOWHERE, z: NOWHERE, s: 8.5, ry: 0, y: 0, pad: [1, 1, 1] };
export const cottageUV = (x, z) => [x - COTTAGE.x, z - COTTAGE.z];
export const islandR = () => 1;
export const capeDist = () => NOWHERE;
export const palmR = () => NOWHERE;
export const BACKWATER = { x: NOWHERE, z: NOWHERE, r: 1 };
export const shoreZ = () => NOWHERE;

export const { VALLEY, CORDON, MEADOW, LAKE, LOOKOUT, FORD, BRIDGE, TOWER, POOL, FALL, RIVER, RIVER_PTS, TRAILS, PLACES, SPAWNS } = R;
export const { groundH, deckAt, standY, blocksAt, canStand, canWalk, addBlock, addBox, cordonAt, slopeAt, valleyD, lakeD, riverD, riverW, fordK, trailD, woodK, placeAt } = R;
export const DECKS = R.DECKS;
export const BOXES = R.BOXES;
export const CIRCLES = R.CIRCLES;

/** Где сдают трофеи: прилавок егеря на крыльце сруба. */
const [mx, mz] = R.cordonAt(8.4, 7.6);
export const MARKET = { x: mx, z: mz, r: 3.6 };
export const SPAWN = { x: SPAWNS[0][0], z: SPAWNS[0][1] };
export const BOUNDS = R.BOUNDS;
export const WORLD = { x0: -290, x1: 290, z0: -290, z1: 280 };
export const SEA = { x: 0, z: 0, r: 1e4 }; // «открытого моря» нет: зыби не бывает
export const MAP_VIEW = R.MAP_VIEW;
/** Костёр во дворе кордона (звук и свет). */
const [fx, fz] = R.cordonAt(15.5, -6.5);
export const CAMPFIRE = { x: fx, z: fz };

/** Водопад Серебряная нить: падает с северной стены в омут. n — от скалы к воде. */
export const FALLS = [{ x: FALL.x, z: FALL.z - 1.2, nx: 0, nz: 1, bx: FALL.x, bz: FALL.z + 5, top: FALL.top, w: 2.6, spray: 11 }];

// лодок здесь нет
export const MOORINGS = [];
export const RENT_DESK = { x: NOWHERE, z: NOWHERE, r: 1 };
export const BUOYS = [];
export const MARKS = [];
export const canSail = () => false;
/** Камни в воде: валуны брода и порогов — мелочь туда не ставится. */
export function inRocks(x, z) {
  return fordK(x, z) > 0.35 && riverD(x, z) < riverW(x, z);
}
/** Что за место в воде: глубина и «зона» (для живности в воде). null — не вода. */
export function spotAt(x, z) {
  const depth = -groundH(x, z);
  if (depth < 0.25) return null;
  return { depth, zone: lakeD(x, z) > 0 ? (depth < 2.5 ? 'shallow' : 'mid') : 'shallow', pier: false };
}
/** Где в воде стоит рыба (тени под водой): озеро и омуты реки. */
export const SCHOOL_HOMES = [[LAKE.x - 8, LAKE.z - 6], [LAKE.x + 12, LAKE.z + 8], [LAKE.x, LAKE.z + 16], [POOL.x, POOL.z], [-26, 80], [-34, 112]];
export const SEA_HOMES = [];
export const DOLPHIN_WAY = [[NOWHERE, NOWHERE], [NOWHERE + 60, NOWHERE], [NOWHERE + 60, NOWHERE + 60], [NOWHERE, NOWHERE + 60]];

/** Части долины: подписи в углу экрана и подсказка при первом заходе. */
export const AREAS = { ridge: ['РЯБИНОВЫЙ КРЯЖ', ''], ...Object.fromEntries(PLACES.map((p) => [p.id, [p.name.toUpperCase(), p.hint]])) };
export function areaAt(x, z) {
  const p = placeAt(x, z);
  return p ? p.id : 'ridge';
}
