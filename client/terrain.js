// Рельеф локации: высота земли и дна, настилы, где можно ходить. Сам рельеф живёт в модуле локации (loc/ridge.js —
// «Рябиновый кряж», loc/taiga.js — «Таёжная падь»; математика общая с сервером: shared/<id>.js); здесь он отдаётся под именами, которые спрашивает
// остальная игра. Чего на локации нет (моря, причалов, маяка), стоит далеко за краем мира и выключено флагами HAS.
import * as ridge from './loc/ridge.js';
import * as taiga from './loc/taiga.js';
import { LOC_ID } from './loc/id.js';

const T = LOC_ID === 'taiga' ? taiga : ridge;

export const HAS = T.HAS;
export const DECK_Y = T.DECK_Y;
export const ISLAND = T.ISLAND;
export const ARCH = T.ARCH;
export const ARCH_LEGS = T.ARCH_LEGS;
export const BACKWATER = T.BACKWATER;
export const REEF = T.REEF;
export const CAPE = T.CAPE;
export const MARKET = T.MARKET;
export const SPAWN = T.SPAWN;
export const BOUNDS = T.BOUNDS;
export const WORLD = T.WORLD;
export const PALM = T.PALM;
export const WRECK = T.WRECK;
export const SEA = T.SEA;
export const MAP_VIEW = T.MAP_VIEW;
export const SKERRIES = T.SKERRIES;
export const DECKS = T.DECKS;
export const BOXES = T.BOXES;
export const CIRCLES = T.CIRCLES;
export const shoreZ = T.shoreZ;
export const islandR = T.islandR;
export const COTTAGE = T.COTTAGE;
export const cottageUV = T.cottageUV;
export const capeDist = T.capeDist;
export const palmR = T.palmR;
export const groundH = T.groundH;
export const FALLS = T.FALLS;
export const LIGHTHOUSE = T.LIGHTHOUSE;
export const CAMPFIRE = T.CAMPFIRE;
export const deckAt = T.deckAt;
export const standY = T.standY;
export const WADE = T.WADE;
export const blocksAt = T.blocksAt;
export const canStand = T.canStand;
export const canWalk = T.canWalk;
export const MOORINGS = T.MOORINGS;
export const RENT_DESK = T.RENT_DESK;
export const BUOYS = T.BUOYS;
export const MARKS = T.MARKS;
/** Суда, что стоят на воде (траулер, ялики у причалов — critters.js): круги { x, z, r }, через них лодке не пройти. */
export const SAIL_EXTRA = [];
export const canSail = (x, z) => T.canSail(x, z) && (!SAIL_EXTRA.length || !SAIL_EXTRA.some((c) => (x - c.x) ** 2 + (z - c.z) ** 2 < c.r * c.r));
export const inRocks = T.inRocks;
export const spotAt = T.spotAt;
export const SCHOOL_HOMES = T.SCHOOL_HOMES;
export const SEA_HOMES = T.SEA_HOMES;
/** Дорога дельфинов: замкнутая петля по открытому морю (на озере — за краем мира). */
export const DOLPHIN_WAY = T.DOLPHIN_WAY;
/** Где кружат чайки: [x, высота, z, радиус] — если у локации свои места (иначе — как в бухте). */
export const GULL_SPOTS = T.GULL_SPOTS || null;
/** Дорога китов: петля по океану (только у локаций, где киты есть). */
export const WHALE_WAY = T.WHALE_WAY || null;
/** Части мира: подписи в углу экрана (ключ → [название, что там ловится]) и в какой из них точка. */
export const AREAS = T.AREAS;
export const { VALLEY, CORDON, MEADOW, LAKE, LOOKOUT, FORD, BRIDGE, TOWER, POOL, FALL, RIVER, TRAILS, PLACES, SPAWNS, addBlock, addBox, cordonAt, slopeAt, valleyD, lakeD, riverD, riverW, fordK, trailD, woodK, placeAt } = T;
export const areaAt = T.areaAt;
/** Зимняя локация: лёд на реке и озере (их нет — у кряжа). */
export const ICE_Y = T.ICE_Y ?? null;
export const iceK = T.iceK || (() => 0);
export const burnK = T.burnK || (() => 0);
export const SPRING = T.SPRING || null;
export const LICK = T.LICK || null;
export const BURN = T.BURN || null;
export const STOLBY = T.STOLBY || [];
