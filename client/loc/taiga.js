// Рельеф «Таёжной пади» для браузера: сама математика — общая с сервером (shared/taiga.js), здесь — то, что
// нужно миру игры под привычными именами (их спрашивают world.js, water.js, envmodels.js и другие).
// Моря, маяка, арки, причалов и лодок нет; водопада и моста тоже — такие места стоят далеко за краем мира.
import * as R from '../../shared/taiga.js';

export const HAS = { island: false, lighthouse: false, cottage: false, arch: false, reef: false, cape: false, palm: false, wreck: false, skerries: false, sea: false, farIsles: false, mountains: true, cabin: false, islet: false, gulls: false, ridge: true, taiga: true };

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
export const { ICE_Y, SPRING, LICK, BURN, STOLBY, iceK, burnK } = R;
export const DECKS = R.DECKS;
export const BOXES = R.BOXES;
export const CIRCLES = R.CIRCLES;

/** Где сдают трофеи: прилавок у крыльца зимовья. */
const [mx, mz] = R.cordonAt(8.4, 7.6);
export const MARKET = { x: mx, z: mz, r: 3.6 };
export const SPAWN = { x: SPAWNS[0][0], z: SPAWNS[0][1] };
export const BOUNDS = R.BOUNDS;
export const WORLD = { x0: -290, x1: 290, z0: -290, z1: 280 };
export const SEA = { x: 0, z: 0, r: 1e4 };
export const MAP_VIEW = R.MAP_VIEW;
/** Костёр во дворе зимовья (звук и свет). */
const [fx, fz] = R.cordonAt(15.5, -6.5);
export const CAMPFIRE = { x: fx, z: fz };

/** Водопада нет: река подо льдом. */
export const FALLS = [];

export const MOORINGS = [];
export const RENT_DESK = { x: NOWHERE, z: NOWHERE, r: 1 };
export const BUOYS = [];
export const MARKS = [];
export const canSail = () => false;
/** Камни в воде: открытой воды почти нет — только полынья у ключа. */
export function inRocks() {
  return false;
}
/** Что за место в воде: только полынья Тёплого ключа. */
export function spotAt(x, z) {
  const depth = -groundH(x, z);
  if (depth < 0.25) return null;
  return { depth, zone: 'shallow', pier: false };
}
/** Где в воде стоит рыба: подо льдом её не видно, в полынье — пара хариусов. */
export const SCHOOL_HOMES = [[SPRING.x, SPRING.z]];
export const SEA_HOMES = [];
export const DOLPHIN_WAY = [[NOWHERE, NOWHERE], [NOWHERE + 60, NOWHERE], [NOWHERE + 60, NOWHERE + 60], [NOWHERE, NOWHERE + 60]];

/** Части пади: подписи в углу экрана и подсказка при первом заходе. */
export const AREAS = { taiga: ['ТАЁЖНАЯ ПАДЬ', ''], ...Object.fromEntries(PLACES.map((p) => [p.id, [p.name.toUpperCase(), p.hint]])) };
export function areaAt(x, z) {
  const p = placeAt(x, z);
  return p ? p.id : 'taiga';
}
