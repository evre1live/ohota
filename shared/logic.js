// ОХОТА — правила: выстрел и трофей, цены егеря, опыт и звания, сохранение, погода, цепочка первой охоты
// и задания дня. Общие для браузера, сервера и тестов.
import { ANIMALS, ANIMAL_BY_ID, HIT_ZONES, ITEMS, RIFLES, OPTICS, CALLS, PACKS, MARKET_PERIOD } from './data.js';
import { DEFAULT_LOC } from './locations.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const plural = (n, a, b, c) => (n % 10 === 1 && n % 100 !== 11 ? a : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? b : c);
export function mulberry32(a) {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// ───── снаряжение ─────
const byId = (list, id) => list.find((x) => x.id === id) || list[0];
/** Что у охотника в руках и на себе: карабин, бинокль, манок, рюкзак и поправки от вещей. */
export function kitStats(p) {
  const rifle = byId(RIFLES, p.equip.rifle);
  const optic = byId(OPTICS, p.equip.optic);
  const call = byId(CALLS, p.equip.call);
  const pack = byId(PACKS, p.equip.pack);
  const o = p.owned || {};
  return {
    rifle, optic, call, pack,
    quiet: o.boots ? ITEMS.boots.quiet : 1, // во сколько раз ближе слышны шаги
    nose: o.scent ? ITEMS.scent.nose : 1, // во сколько раз ближе чует зверь
    hide: o.cloak ? ITEMS.cloak.hide : 1, // во сколько раз ближе замечает глазами
    priceK: o.knife ? ITEMS.knife.price_k : 1,
    trackK: o.knife ? ITEMS.knife.track : 1, // во сколько раз быстрее читается след
    lamp: !!o.lamp
  };
}
/** Шкалы карабина для карточки в лавке: 0…1. */
export const rifleBars = (r) => ({
  power: clamp((r.power - 0.8) / 0.9, 0.05, 1), steady: clamp(1.08 - r.sway, 0.05, 1), zoom: clamp(r.zoom / 10, 0.1, 1), rate: clamp(1.25 - r.bolt / 2.4, 0.05, 1)
});

// ───── зверь и выстрел ─────
/**
 * Каков зверь: вес и «стать» (q: 0…1 — насколько хорош трофей; у рогачей от неё число отростков). u, v — случайные 0…1.
 * Крупные экземпляры редки: распределение прижато к нижней трети.
 */
export function rollAnimal(sp, u, v) {
  const a = ANIMAL_BY_ID[sp];
  const q = Math.pow(u, 1.7) * 0.85 + v * 0.15;
  const w = a.w[0] + (a.w[1] - a.w[0]) * clamp(q * 0.8 + v * 0.2, 0, 1);
  return { w: Math.round(w * 10) / 10, q: Math.round(q * 1000) / 1000 };
}
/** Сколько отростков на рогах (у марала — до шестнадцати, у Царь-марала — до двадцати двух). */
export function antlerPoints(sp, q) {
  const a = ANIMAL_BY_ID[sp];
  if (!a || !a.horns) return 0;
  return sp === 'king' ? 16 + 2 * Math.round(q * 3) : 6 + 2 * Math.round(q * 5);
}
/**
 * Чем кончилось попадание. zone — куда (HIT_ZONES), rifle — из чего, sp — в кого, dist — с какого расстояния, м.
 * Возвращает { dmg — доля «жизни», drop — лёг на месте, fatal — рана смертельная (ляжет, пробежав немного),
 * clean — чистый выстрел }.
 */
export function shotResult(zone, rifle, sp, dist = 0) {
  const z = HIT_ZONES[zone] || HIT_ZONES.body;
  const a = ANIMAL_BY_ID[sp];
  // пуля теряет силу с расстоянием: на трёхстах метрах — на четверть слабее
  const fall = 1 - 0.25 * clamp(dist / 300, 0, 1.4);
  const dmg = (z.k * rifle.power * fall) / a.tough;
  // по лопатке и в шею — рана смертельная при любом калибре; в корпус — только если пуля сильна для этого зверя
  return { dmg: Math.round(dmg * 100) / 100, drop: z.drop || dmg >= 1.45, fatal: z.clean || z.drop || dmg >= 1, clean: z.clean };
}
/** Оценка трофея 0…100: у рогачей — по рогам и весу, у остальных — по весу. */
export function trophyScore(sp, w, q) {
  const a = ANIMAL_BY_ID[sp];
  const kw = clamp((w - a.w[0]) / (a.w[1] - a.w[0]), 0, 1);
  return Math.round(100 * (a.horns ? 0.7 * q + 0.3 * kw : kw));
}
export const MEDALS = ['', 'бронза', 'серебро', 'золото'];
/** Медаль трофея: 0 — нет, 1 — бронза, 2 — серебро, 3 — золото. */
export const medalOf = (score) => (score >= 82 ? 3 : score >= 62 ? 2 : score >= 40 ? 1 : 0);
/**
 * Трофей из добытого зверя. an — { sp, w, q }, hit — { zone, dist, clean }, by — имя стрелка.
 */
export function makeTrophy(an, hit, by = '') {
  const score = trophyScore(an.sp, an.w, an.q);
  return {
    sp: an.sp, w: an.w, q: an.q, pts: antlerPoints(an.sp, an.q), score, medal: medalOf(score),
    zone: hit.zone || 'body', dist: Math.round(hit.dist || 0), clean: !!hit.clean, shots: hit.shots || 1, by
  };
}

// ───── егерь: какой трофей в цене ─────
export function marketState(seed, tSec, loc = DEFAULT_LOC) {
  void loc;
  const period = Math.floor(Math.max(0, tSec) / MARKET_PERIOD);
  const r = mulberry32(hashStr(seed + ':m:' + period));
  const pool = ANIMALS.filter((a) => a.rar < 4).map((a) => a.id);
  const hot = [];
  while (hot.length < 2) {
    const id = pool[Math.floor(r() * pool.length)];
    if (!hot.includes(id)) hot.push(id);
  }
  return { period, hot, hotK: 1.5 };
}
/** Сколько егерь даст за трофей: вес, оценка, чистый выстрел, «в цене» сегодня, нож следопыта. */
export function trophyValue(t, market = null, kit = null) {
  const a = ANIMAL_BY_ID[t.sp];
  if (!a) return 0;
  const kw = 0.7 + 0.6 * clamp((t.w - a.w[0]) / (a.w[1] - a.w[0]), 0, 1);
  const ks = 1 + (a.horns ? 1.4 : 0.5) * Math.pow(t.score / 100, 1.5);
  const kc = t.clean ? 1.25 : t.zone === 'body' || t.zone === 'leg' ? 0.85 : 1;
  const hot = market && market.hot.includes(t.sp) ? market.hotK : 1;
  return Math.max(5, Math.round((a.price * kw * ks * kc * hot * (kit ? kit.priceK : 1)) / 5) * 5);
}
/** Опыт за трофей. */
export function xpFor(t) {
  const a = ANIMAL_BY_ID[t.sp];
  if (!a) return 0;
  return Math.round(a.xp * (1 + 0.5 * (t.medal || 0) / 3) * (t.clean ? 1.25 : 1) * (t.dist >= 150 ? 1.15 : 1));
}
export const assistXp = (t) => Math.max(3, Math.round(xpFor(t) * 0.25));

// ───── уровни и звания ─────
const TITLES = ['Новичок', 'Новичок', 'Загонщик', 'Загонщик', 'Охотник', 'Охотник', 'Следопыт', 'Следопыт', 'Стрелок', 'Стрелок', 'Промысловик', 'Промысловик', 'Егерь', 'Егерь', 'Зверобой', 'Зверобой', 'Таёжник', 'Таёжник', 'Мастер', 'Мастер'];
export function levelInfo(xp) {
  let lvl = 1;
  let need = 60;
  let left = xp;
  while (left >= need && lvl < 99) {
    left -= need;
    lvl++;
    need = Math.round(60 * Math.pow(lvl, 1.45));
  }
  return { lvl, cur: left, need, title: titleOf(lvl) };
}
const HIGH_TITLES = [[20, 'Гроза кряжа'], [25, 'Хозяин тайги'], [30, 'Соколиный глаз'], [40, 'Легенда долины'], [50, 'Таёжный царь'], [70, 'Живая легенда']];
export function titleOf(lvl) {
  let t = TITLES[Math.min(TITLES.length - 1, Math.max(1, lvl) - 1)];
  for (const [from, name] of HIGH_TITLES) if (lvl >= from) t = name;
  return t;
}

// ───── сохранение ─────
export const PROFILE_VERSION = 1;
export const START_AMMO = 20;
export function newProfile() {
  return {
    v: PROFILE_VERSION,
    name: '',
    look: null,
    coins: 60,
    xp: 0,
    owned: { rifle1: 1, bino1: 1, call1: 1, pack1: 1 },
    equip: { rifle: 'rifle1', optic: 'bino1', call: 'call1', pack: 'pack1' },
    ammo: START_AMMO,
    bag: [], // трофеи в рюкзаке: несём егерю
    journal: {}, // по видам: { n — добыто, best — лучший вес, score — лучшая оценка, clean — чистых выстрелов, far — самый дальний, seen — замечен в бинокль }
    stats: { shots: 0, hits: 0, kills: 0, clean: 0, far: 0, tracks: 0, spotted: 0, marks: 0, calls: 0, sold: 0, earned: 0, lost: 0, quests: 0, assists: 0, legends: 0, medals: 0, drives: 0, orders: 0 },
    role: '', // роль в отряде: '' — свободная охота, 'drive' — загонщик, 'stand' — стрелок на номере
    seenIntro: false,
    chain: 0, // шаг первой охоты (CHAIN)
    quests: null // задания на день: появляются, когда первая охота пройдена
  };
}
/** Подлатать сохранение из старой версии или с повреждениями. */
export function fixProfile(p) {
  const d = newProfile();
  if (!p || typeof p !== 'object') return d;
  for (const k of Object.keys(d)) if (p[k] === undefined || p[k] === null) p[k] = d[k];
  for (const k of ['owned', 'equip', 'journal', 'stats']) if (typeof p[k] !== 'object' || Array.isArray(p[k])) p[k] = d[k];
  for (const k of Object.keys(d.owned)) p.owned[k] = 1;
  for (const k of Object.keys(d.equip)) if (!ITEMS[p.equip[k]] || !p.owned[p.equip[k]]) p.equip[k] = d.equip[k];
  for (const k of Object.keys(d.stats)) p.stats[k] = Math.max(0, Math.round(Number(p.stats[k]) || 0));
  if (!Array.isArray(p.bag)) p.bag = [];
  p.bag = p.bag.filter((t) => t && ANIMAL_BY_ID[t.sp] && t.w > 0).slice(0, 12);
  p.coins = Math.max(0, Math.round(Number(p.coins) || 0));
  p.xp = Math.max(0, Math.round(Number(p.xp) || 0));
  p.ammo = Math.max(0, Math.min(999, Math.round(Number(p.ammo) || 0)));
  p.chain = Math.max(0, Math.min(CHAIN.length, Math.round(Number(p.chain) || 0)));
  if (!ROLES.includes(p.role)) p.role = '';
  if (!validQuests(p.quests)) p.quests = null;
  p.v = PROFILE_VERSION;
  return p;
}
export const SAVE_KIND = 'ohota-save';
/** Текст файла сохранения. at — когда сделано (мс), для подписи. */
export function exportSave(p, at = 0) {
  const { fresh, ...profile } = p;
  return JSON.stringify({ kind: SAVE_KIND, v: PROFILE_VERSION, at, name: String(p.name || ''), lvl: levelInfo(p.xp).lvl, profile });
}
/** Разобрать файл сохранения: { ok, profile, name, lvl, at } или { ok: false, why }. */
export function importSave(text) {
  let d;
  try {
    d = JSON.parse(String(text));
  } catch {
    return { ok: false, why: 'Это не файл сохранения «Охоты»' };
  }
  if (!d || d.kind !== SAVE_KIND || !d.profile || typeof d.profile !== 'object' || Array.isArray(d.profile)) return { ok: false, why: 'Это не файл сохранения «Охоты»' };
  if (Number(d.v) > PROFILE_VERSION) return { ok: false, why: 'Файл сделан в более новой версии игры — обновите страницу и попробуйте снова' };
  let profile;
  try {
    profile = fixProfile(JSON.parse(JSON.stringify(d.profile)));
  } catch {
    return { ok: false, why: 'Файл сохранения повреждён' };
  }
  profile.name = String(profile.name || '').slice(0, 16);
  return { ok: true, profile, name: profile.name, lvl: levelInfo(profile.xp).lvl, at: Number(d.at) || 0 };
}

// ───── лавка ─────
export const owns = (p, id) => {
  const it = ITEMS[id];
  if (!it) return false;
  return it.count ? p.ammo > 0 : !!p.owned[id];
};
export function priceOf(id) {
  const it = ITEMS[id];
  if (!it) return 0;
  return it.count ? it.price * it.pack : it.price;
}
export function buy(p, id) {
  const it = ITEMS[id];
  if (!it) return { ok: false, error: 'Такого товара нет' };
  if (!it.count && p.owned[id]) return { ok: false, error: 'Уже куплено' };
  if (it.count && p.ammo >= 990) return { ok: false, error: 'Больше патронов не унести' };
  const price = priceOf(id);
  if (p.coins < price) return { ok: false, error: `Не хватает ${price - p.coins} ${plural(price - p.coins, 'монеты', 'монет', 'монет')}` };
  p.coins -= price;
  if (it.count) p.ammo += it.pack;
  else {
    p.owned[id] = 1;
    if (it.slot) p.equip[it.slot] = id;
  }
  return { ok: true, price };
}
export function equip(p, id) {
  const it = ITEMS[id];
  if (!it || !it.slot) return { ok: false, error: 'Это нельзя взять в руки' };
  if (!p.owned[id]) return { ok: false, error: 'Сначала купите это у егеря' };
  p.equip[it.slot] = id;
  return { ok: true };
}

// ───── рюкзак и журнал ─────
export const bagFull = (p) => p.bag.length >= kitStats(p).pack.cap;
/** Трофей — в рюкзак. Возвращает false, если места нет. */
export function addTrophy(p, t) {
  if (bagFull(p)) return false;
  p.bag.push(t);
  return true;
}
/** Запись в журнал и счётчики: добыт зверь. Возвращает { xp, levelUp, first, record }. */
export function recordKill(p, t) {
  const j = (p.journal[t.sp] = p.journal[t.sp] || { n: 0, best: 0, score: 0, clean: 0, far: 0, seen: 1 });
  const first = !j.n;
  const record = t.w > (j.best || 0) && !first;
  j.n = (j.n || 0) + 1;
  j.best = Math.max(j.best || 0, t.w);
  if (t.score >= (j.score || 0)) j.bw = t.w; // вес трофея с лучшей оценкой — для рекордов долины
  j.score = Math.max(j.score || 0, t.score);
  j.far = Math.max(j.far || 0, t.dist);
  if (t.clean) j.clean = (j.clean || 0) + 1;
  j.seen = 1;
  const st = p.stats;
  st.kills++;
  if (t.clean) st.clean++;
  st.far = Math.max(st.far, t.dist);
  if (t.medal) st.medals++;
  if (ANIMAL_BY_ID[t.sp].rar >= 4) st.legends++;
  const before = levelInfo(p.xp).lvl;
  const xp = Math.round(xpFor(t) * (first ? 1.5 : 1));
  p.xp += xp;
  const after = levelInfo(p.xp).lvl;
  return { xp, levelUp: after > before ? after : 0, first, record };
}
/** Помог другу добыть зверя (отметил или был рядом): четверть опыта. */
export function recordAssist(p, t) {
  const before = levelInfo(p.xp).lvl;
  const xp = assistXp(t);
  p.xp += xp;
  p.stats.assists++;
  const after = levelInfo(p.xp).lvl;
  return { xp, levelUp: after > before ? after : 0 };
}
/** Мелкие заслуги следопыта: прочитал след, высмотрел зверя, отметил его друзьям. Возвращает опыт. */
export function recordDeed(p, kind, sp = null) {
  const XP = { track: 4, spot: 6, mark: 2, call: 5 };
  const st = p.stats;
  if (kind === 'track') st.tracks++;
  else if (kind === 'spot') {
    st.spotted++;
    const j = (p.journal[sp] = p.journal[sp] || { n: 0, best: 0, score: 0, clean: 0, far: 0, seen: 0 });
    if (j.seen && j.n) return 0; // знакомого зверя высматривать — не заслуга
    j.seen = 1;
  } else if (kind === 'mark') st.marks++;
  else if (kind === 'call') st.calls++;
  const xp = XP[kind] || 0;
  p.xp += xp;
  return xp;
}
/** Продать трофей егерю. index — место в рюкзаке; -1 — все разом. */
export function sell(p, index, market) {
  const kit = kitStats(p);
  const list = index < 0 ? p.bag.slice() : p.bag[index] ? [p.bag[index]] : [];
  if (!list.length) return { ok: false, error: 'Рюкзак пуст' };
  let total = 0;
  for (const t of list) total += trophyValue(t, market, kit);
  if (index < 0) p.bag = [];
  else p.bag.splice(index, 1);
  p.coins += total;
  p.stats.sold += list.length;
  p.stats.earned += total;
  return { ok: true, total, n: list.length };
}
export function bagValue(p, market) {
  const kit = kitStats(p);
  return p.bag.reduce((s, t) => s + trophyValue(t, market, kit), 0);
}
/** Егерь даёт горсть патронов в долг, если охотник остался совсем без них и без денег. */
export function ammoRelief(p) {
  if (p.ammo > 0 || p.coins >= priceOf('ammo')) return 0;
  p.ammo = 5;
  return 5;
}

// ───── погода ─────
// stir — насколько оживлён зверь (в дождь лежит в ельнике, в туман и под пасмурным небом выходит охотнее);
// hear, sight, nose — во сколько раз дальше или ближе зверь слышит, видит и чует
export const WEATHER = {
  clear: { name: 'Ясно', bite: 1, hear: 1, sight: 1, nose: 1, cover: 0, rain: 0, fog: 0, wind: 0.2, note: '' },
  cloudy: { name: 'Пасмурно', bite: 1.1, hear: 1, sight: 0.9, nose: 1.05, cover: 0.8, rain: 0, fog: 0.1, wind: 0.5, note: 'зверь выходит охотнее' },
  rain: { name: 'Дождь', bite: 0.85, hear: 0.6, sight: 0.75, nose: 0.7, cover: 1, rain: 1, fog: 0.3, wind: 0.8, note: 'шаги не слышны' },
  fog: { name: 'Туман', bite: 1.15, hear: 1.1, sight: 0.45, nose: 0.9, cover: 0.5, rain: 0, fog: 1, wind: 0.05, note: 'зверь подпускает ближе' },
  // первый снег: глушит шаги, следы на нём видны издалека и свежие (старые заметает)
  snow: { name: 'Снег', bite: 1.05, hear: 0.75, sight: 0.7, nose: 0.85, cover: 0.9, rain: 0, snow: 1, fog: 0.35, wind: 0.35, note: 'следы видны издалека' },
  // метель (только зимой): снег несёт ветром — зверь не слышит и не видит, но и охотник тоже
  blizzard: { name: 'Метель', bite: 0.9, hear: 0.55, sight: 0.45, nose: 0.65, cover: 1, rain: 0, snow: 1, fog: 0.75, wind: 1, note: 'зверь не слышит шагов' }
};
export const WEATHER_PERIOD = 300; // погода держится пять минут…
export const WEATHER_FADE = 50; // …и за последние 50 секунд плавно переходит в следующую
const WEATHER_ODDS = [['clear', 0.44], ['cloudy', 0.22], ['rain', 0.13], ['fog', 0.11], ['snow', 0.1]];
/** Вид погоды в этот промежуток. odds — свои доли у локации (shared/locations.js, wx.odds): зимой нет дождя. */
export function weatherKind(seed, period, odds = WEATHER_ODDS) {
  if (period <= 0) return 'clear'; // долина встречает солнцем
  let r = mulberry32(hashStr(seed + ':w:' + period))();
  for (const [k, w] of odds) {
    r -= w;
    if (r < 0) return k;
  }
  return 'clear';
}
/** Погода в момент tSec от начала комнаты. force — вид погоды насильно (для проверок и снимков). */
export function weatherAt(seed, tSec, force = null, odds = WEATHER_ODDS) {
  const t = Math.max(0, tSec);
  const period = Math.floor(t / WEATHER_PERIOD);
  const into = t - period * WEATHER_PERIOD;
  const a = WEATHER[force] ? force : weatherKind(seed, period, odds || WEATHER_ODDS);
  const b = WEATHER[force] ? force : weatherKind(seed, period + 1, odds || WEATHER_ODDS);
  let k = clamp((into - (WEATHER_PERIOD - WEATHER_FADE)) / WEATHER_FADE, 0, 1);
  k = k * k * (3 - 2 * k);
  const A = WEATHER[a];
  const B = WEATHER[b];
  const mix = (key) => (A[key] || 0) + ((B[key] || 0) - (A[key] || 0)) * k;
  return {
    kind: k < 0.5 ? a : b, from: a, to: b, k, cover: mix('cover'), rain: mix('rain'), snow: mix('snow'), fog: mix('fog'), wind: mix('wind'), bite: mix('bite'),
    hear: mix('hear'), sight: mix('sight'), nose: mix('nose'), nextIn: WEATHER_PERIOD - into
  };
}
/**
 * Ветер долины: куда дует (единичный вектор) и с какой силой 0…1. Направление одно на комнату, меняется медленно
 * (раз в восемь минут доворачивает); его показывают флаги и дым, по нему зверь чует охотника.
 */
export function windAt(seed, tSec, strength = 0.2) {
  const P = 480;
  const t = Math.max(0, tSec);
  const i = Math.floor(t / P);
  const ang = (k) => mulberry32(hashStr(seed + ':wind:' + k))() * Math.PI * 2;
  const a0 = ang(i);
  let d = ang(i + 1) - a0;
  d = Math.atan2(Math.sin(d), Math.cos(d)) * 0.5; // доворачивает не больше чем на четверть круга
  let k = (t - i * P) / P;
  k = k * k * (3 - 2 * k);
  const a = a0 + d * k;
  return { x: Math.cos(a), z: Math.sin(a), k: strength };
}

// ───── первая охота: цепочка целей, которая учит игре (плашка под списком команды) ─────
export const CHAIN = [
  { id: 'reach', text: 'Дойдите до Маральей пади', hint: 'Тропа от кордона: у развилки — налево, вдоль реки', coins: 20, xp: 15 },
  { id: 'track', text: 'Найдите след', hint: 'Свежие следы — на тропе и у воды. Подойдите и удерживайте E', coins: 20, xp: 15 },
  { id: 'spot', text: 'Высмотрите марала в бинокль', hint: 'Клавиша 2 — бинокль. Наведите на зверя и подождите', coins: 30, xp: 20 },
  { id: 'call', text: 'Подманите быка манком', hint: 'Клавиша 3 — манок. Встаньте так, чтобы ветер дул от зверя к вам', coins: 30, xp: 25 },
  { id: 'hunt', text: 'Добудьте марала', hint: 'Клавиша 1 — карабин, правая кнопка — прицел. Бейте по лопатке', coins: 80, xp: 40 },
  { id: 'sell', text: 'Сдайте трофей егерю', hint: 'Егерь ждёт за прилавком на кордоне', coins: 150, xp: 40 }
];
// Та же первая охота в Таёжной пади: шаги те же (номер шага в профиле общий), цели — свои: лось вместо марала,
// а вместо манка (на лося его нет) — подняться на лабаз у солонца
export const CHAIN_TAIGA = [
  { id: 'reach', text: 'Дойдите до ерника', hint: 'Зимник от зимовья: у первой развилки — налево, к поляне', coins: 20, xp: 15 },
  { id: 'track', text: 'Найдите след', hint: 'На снегу следы видно издалека. Подойдите и удерживайте E', coins: 20, xp: 15 },
  { id: 'spot', text: 'Высмотрите лося в бинокль', hint: 'Клавиша 2 — бинокль. Лоси кормятся на ернике и у солонца на заре и в сумерках', coins: 30, xp: 20 },
  { id: 'call', icon: 'pin', text: 'Поднимитесь на лабаз у солонца', hint: 'Лабаз — за ледовой переправой, у солонца. E у лестницы — подняться', coins: 30, xp: 25 },
  { id: 'hunt', text: 'Добудьте лося', hint: 'Клавиша 1 — карабин, правая кнопка — прицел. Бейте по лопатке', coins: 80, xp: 40 },
  { id: 'sell', text: 'Сдайте трофей егерю', hint: 'Егерь ждёт за прилавком у крыльца зимовья', coins: 150, xp: 40 }
];
const CHAINS = { ridge: CHAIN, taiga: CHAIN_TAIGA };
// чей трофей — «главный зверь» первой охоты на локации
const CHAIN_GAME = { ridge: ['maral', 'king'], taiga: ['moose'] };
let chainLoc = 'ridge';
/** На какой локации идёт первая охота (её цели и подсказки) — ставит игра при загрузке страницы. */
export const setChainLoc = (loc) => {
  chainLoc = CHAINS[loc] ? loc : 'ridge';
};
/** Текущая цель первой охоты или null, если она пройдена. */
export const chainStep = (p) => CHAINS[chainLoc][p.chain] || null;
/**
 * Событие игры → цепочка. Возвращает шаг, который закрыт этим событием (награда уже начислена), или null.
 * ev: { t: 'place', id } | { t: 'track' } | { t: 'spot', sp } | { t: 'call', heard } | { t: 'kill', sp } | { t: 'sell' }.
 */
export function chainEvent(p, ev) {
  const s = chainStep(p);
  if (!s) return null;
  const game = CHAIN_GAME[chainLoc];
  const ok =
    (s.id === 'reach' && ev.t === 'place' && ev.id === 'meadow') ||
    (s.id === 'track' && ev.t === 'track') ||
    (s.id === 'spot' && ev.t === 'spot' && game.includes(ev.sp)) ||
    (s.id === 'call' && (chainLoc === 'taiga' ? ev.t === 'climb' : ev.t === 'call' && ev.heard)) ||
    (s.id === 'hunt' && ev.t === 'kill' && game.includes(ev.sp)) ||
    (s.id === 'sell' && ev.t === 'sell');
  // добыл главного зверя раньше, чем дошёл до этого шага, — цепочка догоняет
  if (!ok && ev.t === 'kill' && game.includes(ev.sp) && p.chain < 4) {
    p.chain = 5;
    return { ...CHAINS[chainLoc][4], skipped: true };
  }
  if (!ok) return null;
  p.chain++;
  p.coins += s.coins;
  p.xp += s.xp;
  return s;
}

// ───── задания егеря на день ─────
// Три задания: лёгкое, среднее и трудное. Виды заданий у всех в этот день одинаковые (зерно — номер дня), числа
// подстраиваются под уровень. За каждое — монеты и опыт, за все три — премия.
const num = (v) => String(Math.round(v * 10) / 10).replace('.', ',');
const beastWord = (n) => plural(n, 'зверя', 'зверей', 'зверей');
// что бывает на каждой ступени трудности: [вид задания, сколько нужно (или список на выбор)]
// виды в заданиях — те, что водятся и на кряже, и в тайге: задания дня общие для всех локаций
const Q_POOL = [
  [['kill', 1], ['sp', ['roe', 'fox', 'hare']], ['tracks', 4], ['mark', 3], ['sell', 150], ['spot', 3]],
  [['kill', 3], ['sp', ['roe', 'fox', 'boar']], ['clean', 2], ['far', 120], ['kg', 300], ['sell', 500], ['kinds', 3]],
  [['kill', 5], ['sp', ['wolf', 'boar']], ['clean', 4], ['far', 200], ['kg', 700], ['sell', 1200], ['medal', 1], ['kinds', 4]]
];
const Q_REWARD = [{ coins: 60, xp: 40 }, { coins: 160, xp: 90 }, { coins: 380, xp: 180 }];
export const QUEST_BONUS = 150; // премия за все три задания дня (растёт с уровнем, как и награды)
const lvlK = (lvl, step, max) => Math.min(max, 1 + step * (Math.max(1, lvl) - 1));
/** Номер дня по местному времени игрока — задания меняются в полночь. */
export const questDay = (ms, tzOffsetMin = 0) => Math.floor((ms - tzOffsetMin * 60000) / 86400000);
export function makeQuests(day, lvl = 1, loc = DEFAULT_LOC) {
  void loc;
  const rng = mulberry32(hashStr('quests:' + day));
  const used = new Set();
  const list = [];
  for (let tier = 0; tier < 3; tier++) {
    const pool = Q_POOL[tier].filter(([k]) => !used.has(k));
    const [k, spec] = pool[Math.floor(rng() * pool.length)];
    used.add(k);
    const q = { k, tier, n: 1, c: 0, done: false };
    const pick = rng();
    if (k === 'sp') {
      q.a = spec[Math.floor(pick * spec.length)];
      q.n = q.a === 'maral' || q.a === 'wolf' || q.a === 'boar' ? 1 + (tier > 1 ? 1 : 0) : 2 + tier;
    } else if (k === 'kg') q.n = Math.round((spec * lvlK(lvl, 0.12, 3)) / 10) * 10;
    else if (k === 'sell') q.n = Math.round((spec * lvlK(lvl, 0.3, 10)) / 10) * 10;
    else q.n = spec;
    if (k === 'kinds') q.s = [];
    list.push(q);
  }
  return list;
}
export const questHere = () => true;
export function questText(q) {
  const n = q.n;
  switch (q.k) {
    case 'kill': return n > 1 ? `Добыть ${n} ${beastWord(n)}` : 'Добыть зверя';
    case 'kinds': return `Добыть зверей ${n} разных видов`;
    case 'sp': return `Добыть: ${(ANIMAL_BY_ID[q.a] || { name: '?' }).name.toLowerCase()}${n > 1 ? ` — ${n} шт.` : ''}`;
    case 'clean': return n > 1 ? `Сделать ${n} чистых выстрела: по лопатке или в шею` : 'Сделать чистый выстрел';
    case 'far': return `Добыть зверя с ${n} метров или дальше`;
    case 'kg': return `Добыть ${n} кг трофеев`;
    case 'sell': return `Сдать егерю трофеев на ${n} монет`;
    case 'tracks': return `Прочитать ${n} ${plural(n, 'след', 'следа', 'следов')}`;
    case 'mark': return `Отметить ${n} ${beastWord(n)} в бинокль`;
    case 'spot': return `Высмотреть в бинокль ${n} ${beastWord(n)}`;
    case 'call': return `Подманить манком ${n} ${plural(n, 'быка', 'быков', 'быков')}`;
    case 'medal': return 'Добыть медальный трофей';
    default: return '';
  }
}
/** Сколько сделано — строкой: «3 / 5», «120 / 300 кг», «пока 140 м». */
export function questCount(q) {
  if (q.done) return 'готово';
  if (q.k === 'kg') return `${num(q.c)} / ${num(q.n)} кг`;
  if (q.k === 'far') return q.c ? `пока ${Math.round(q.c)} м` : '';
  if (q.n === 1) return '';
  return `${Math.floor(q.c)} / ${q.n}`;
}
export function questReward(q, lvl = 1) {
  const r = Q_REWARD[q.tier] || Q_REWARD[0];
  return { coins: Math.round((r.coins * lvlK(lvl, 0.15, 6)) / 5) * 5, xp: Math.round(r.xp * lvlK(lvl, 0.1, 4)) };
}
function validQuests(qs) {
  return !!qs && typeof qs === 'object' && Number.isFinite(qs.day) && Array.isArray(qs.list) && qs.list.length === 3 &&
    qs.list.every((q) => q && typeof q.k === 'string' && Number.isFinite(q.n) && Number.isFinite(q.c) && (q.k !== 'kinds' || Array.isArray(q.s)));
}
/** Задания на сегодня: если день сменился (или заданий ещё нет) — выдаём новые. Возвращает true, если выдали. */
export function syncQuests(p, day, loc = DEFAULT_LOC) {
  if (validQuests(p.quests) && p.quests.day === day) return false;
  p.quests = { day, list: makeQuests(day, levelInfo(p.xp).lvl, loc), bonus: false };
  return true;
}
/**
 * Событие игры → продвижение заданий. ev: { t: 'kill', tr — трофей } | { t: 'sell', total } | { t: 'track' } |
 * { t: 'mark' } | { t: 'spot' } | { t: 'call' }. Награды начисляются сразу.
 * Возвращает { done: [задания, закрытые этим событием], coins, xp, bonus, levelUp }.
 */
export function questEvent(p, ev) {
  const out = { done: [], coins: 0, xp: 0, bonus: 0, levelUp: 0 };
  const qs = p.quests;
  if (!validQuests(qs)) return out;
  const tr = ev.tr;
  const before = levelInfo(p.xp).lvl;
  for (const q of qs.list) {
    if (q.done) continue;
    if (ev.t === 'kill' && tr) {
      if (q.k === 'kill') q.c++;
      else if (q.k === 'kinds') {
        if (!q.s.includes(tr.sp)) q.s.push(tr.sp);
        q.c = q.s.length;
      } else if (q.k === 'sp') q.c += tr.sp === q.a || (q.a === 'maral' && tr.sp === 'king') ? 1 : 0;
      else if (q.k === 'clean') q.c += tr.clean ? 1 : 0;
      else if (q.k === 'far') q.c = Math.max(q.c, tr.dist);
      else if (q.k === 'kg') q.c = Math.round((q.c + tr.w) * 10) / 10;
      else if (q.k === 'medal') q.c += tr.medal ? 1 : 0;
    } else if (ev.t === 'sell' && q.k === 'sell') q.c += Math.max(0, Math.round(ev.total) || 0);
    else if (ev.t === 'track' && q.k === 'tracks') q.c++;
    else if (ev.t === 'mark' && q.k === 'mark') q.c++;
    else if (ev.t === 'spot' && q.k === 'spot') q.c++;
    else if (ev.t === 'call' && q.k === 'call') q.c++;
    if (q.c >= q.n) {
      q.done = true;
      const r = questReward(q, levelInfo(p.xp).lvl);
      p.coins += r.coins;
      p.xp += r.xp;
      p.stats.quests = (p.stats.quests || 0) + 1;
      out.coins += r.coins;
      out.xp += r.xp;
      out.done.push(q);
    }
  }
  if (out.done.length && !qs.bonus && qs.list.every((q) => q.done)) {
    qs.bonus = true;
    out.bonus = Math.round((QUEST_BONUS * lvlK(levelInfo(p.xp).lvl, 0.15, 6)) / 5) * 5;
    p.coins += out.bonus;
  }
  const after = levelInfo(p.xp).lvl;
  if (after > before) out.levelUp = after;
  return out;
}

// ───── отряд: роли, загон, заказы егеря, рекорды долины ─────
/** Роли в отряде: свободная охота, загонщик (стучит и гонит зверя), стрелок на номере (стоит тихо, ждёт). */
export const ROLES = ['', 'drive', 'stand'];
export const ROLE_NAME = { '': 'Свободная охота', drive: 'Загонщик', stand: 'Стрелок на номере' };
export const DRIVE_R = 80; // на сколько метров слышен стук загонщика: дальше звери не срываются
export const DRIVE_COOL = 5; // как часто можно стучать, с
export const DRIVE_KEEP = 240; // сколько секунд после загона добытый зверь считается «из загона»
/** Загонщику — доля за зверя, которого добыл товарищ: четверть цены и треть опыта. Возвращает { coins, xp, levelUp }. */
export function recordDrive(p, sp, w) {
  const a = ANIMAL_BY_ID[sp];
  if (!a) return { coins: 0, xp: 0, levelUp: 0 };
  const before = levelInfo(p.xp).lvl;
  const avg = (a.w[0] + a.w[1]) / 2;
  const coins = Math.max(10, Math.round((a.price * Math.min(1.6, (w || avg) / avg) * 0.25) / 5) * 5);
  const xp = Math.max(5, Math.round(a.xp * 0.33));
  p.coins += coins;
  p.xp += xp;
  p.stats.drives = (p.stats.drives || 0) + 1;
  const after = levelInfo(p.xp).lvl;
  return { coins, xp, levelUp: after > before ? after : 0 };
}

// Заказ егеря отряду: одна общая цель на всех, с часами. Засчитывается любой трофей, взятый кем-то из отряда;
// награда — каждому, кто в это время в долине. Заказы выдаёт сервер комнаты (server/index.js), по зерну комнаты.
// какие звери бывают в заказах на каждой локации: [вид, сколько, минут на заказ]
const O_SP = {
  ridge: [['maralka', 2, 18], ['roe', 2, 18], ['boar', 2, 22], ['maral', 1, 20], ['wolf', 1, 22], ['hare', 2, 16], ['fox', 1, 18], ['grouse', 1, 20], ['bear', 1, 30]],
  taiga: [['roe', 2, 18], ['boar', 2, 22], ['moose', 1, 24], ['wolf', 1, 22], ['hare', 2, 16], ['fox', 1, 18], ['grouse', 1, 20], ['lynx', 1, 30]]
};
const O_KINDS = ['sp', 'sp', 'drive', 'kg', 'kinds', 'clean', 'sp', 'drive'];
export function makeOrder(seed, n, loc = 'ridge') {
  const r = mulberry32(hashStr(`order:${seed}:${n}`));
  const k = O_KINDS[Math.floor(r() * O_KINDS.length)];
  const o = { id: n, k, n: 1, c: 0, min: 20 };
  if (k === 'sp') {
    const list = O_SP[loc] || O_SP.ridge;
    const [sp, cnt, min] = list[Math.floor(r() * list.length)];
    Object.assign(o, { sp, n: cnt, min });
  } else if (k === 'drive') Object.assign(o, { n: 1 + Math.floor(r() * 2), min: 25 });
  else if (k === 'kg') Object.assign(o, { n: [300, 400, 500][Math.floor(r() * 3)], min: 25 });
  else if (k === 'kinds') Object.assign(o, { n: 3, s: [], min: 25 });
  else if (k === 'clean') Object.assign(o, { n: 2, min: 20 });
  // награда — по трудности: медведь и загон дороже
  const hard = o.sp === 'bear' || o.sp === 'lynx' ? 3 : o.sp === 'moose' ? 2 : o.k === 'drive' ? 1.5 + 0.5 * (o.n - 1) : o.k === 'kg' ? o.n / 250 : o.sp === 'maral' || o.sp === 'wolf' || o.sp === 'grouse' ? 1.6 : 1.2;
  o.coins = Math.round((180 * hard) / 10) * 10;
  o.xp = Math.round(90 * hard);
  return o;
}
export function orderText(o) {
  if (!o) return '';
  const n = o.n;
  switch (o.k) {
    case 'sp': {
      const a = ANIMAL_BY_ID[o.sp] || { name: '?' };
      return n > 1 ? `Добыть отрядом: ${a.name.toLowerCase()} — ${n} шт.` : `Добыть отрядом: ${a.name.toLowerCase()}`;
    }
    case 'drive': return n > 1 ? `Взять загоном ${n} ${plural(n, 'зверя', 'зверей', 'зверей')}` : 'Взять зверя загоном';
    case 'kg': return `Добыть отрядом ${n} кг`;
    case 'kinds': return `Добыть отрядом зверей ${n} разных видов`;
    case 'clean': return `Отряду — ${n} чистых выстрела: по лопатке или в шею`;
    default: return '';
  }
}
export const orderCount = (o) => (!o ? '' : o.k === 'kg' ? `${Math.round(o.c)} / ${o.n} кг` : o.n > 1 ? `${o.c} / ${o.n}` : '');
/** Трофей отряда → заказ. Возвращает true, если счёт изменился (и, может быть, заказ выполнен: o.done). */
export function orderEvent(o, tr) {
  if (!o || o.done || o.fail || !tr) return false;
  const was = o.c;
  if (o.k === 'sp') o.c += tr.sp === o.sp || (o.sp === 'maral' && tr.sp === 'king') ? 1 : 0;
  else if (o.k === 'drive') o.c += tr.drv ? 1 : 0;
  else if (o.k === 'kg') o.c = Math.round((o.c + (tr.w || 0)) * 10) / 10;
  else if (o.k === 'kinds') {
    if (!o.s.includes(tr.sp)) o.s.push(tr.sp);
    o.c = o.s.length;
  } else if (o.k === 'clean') o.c += tr.clean ? 1 : 0;
  if (o.c >= o.n) o.done = true;
  return o.c !== was;
}

// Рекорды долины: по каждому виду — три лучших трофея (по оценке, при равной — по весу).
export const RECORDS_TOP = 3;
/** Трофей годится в рекорды? Отсекает невозможное (вес вне вида, оценка вне 0…100). */
export function recordOk(r) {
  const a = r && ANIMAL_BY_ID[r.sp];
  if (!a) return false;
  const w = Number(r.w), s = Number(r.score);
  return Number.isFinite(w) && Number.isFinite(s) && w >= a.w[0] * 0.9 && w <= a.w[1] * 1.15 && s >= 0 && s <= 100 && typeof r.name === 'string' && r.name.trim().length > 0;
}
/**
 * Записать трофей в рекорды (list — { sp: [{ name, w, score, medal, at }] }). Один охотник — одно место в виде:
 * его лучший. Возвращает место (1…3), если трофей попал в рекорды, иначе 0.
 */
export function addRecord(list, r, at = 0) {
  if (!recordOk(r)) return 0;
  const name = String(r.name).replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 16);
  const row = { name, w: Math.round(Number(r.w) * 10) / 10, score: Math.round(Number(r.score)), medal: Math.max(0, Math.min(3, Number(r.medal) | 0)), at };
  const cur = (list[r.sp] ||= []);
  const better = (a, b) => a.score - b.score || a.w - b.w;
  const mine = cur.findIndex((x) => x.name === name);
  if (mine >= 0) {
    if (better(row, cur[mine]) <= 0) return 0;
    cur.splice(mine, 1);
  }
  cur.push(row);
  cur.sort((a, b) => better(b, a));
  if (cur.length > RECORDS_TOP) cur.length = RECORDS_TOP;
  const place = cur.indexOf(row) + 1;
  return place;
}
