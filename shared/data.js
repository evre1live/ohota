// ОХОТА — игровые данные: звери, оружие и снаряжение, часы долины. Общие для браузера, сервера и тестов.

export const RARITY = [
  { key: 'common', name: 'Обычный', color: '#dbe4ee', mult: 1 },
  { key: 'uncommon', name: 'Необычный', color: '#a3e635', mult: 0.45 },
  { key: 'rare', name: 'Редкий', color: '#38bdf8', mult: 0.16 },
  { key: 'epic', name: 'Эпический', color: '#c084fc', mult: 0.05 },
  { key: 'legend', name: 'Легендарный', color: '#fbbf24', mult: 0.012 }
];
export const DAY_PARTS = { dawn: 'Рассвет', day: 'День', dusk: 'Закат', night: 'Ночь' };

/**
 * Звери. w — вес, кг [от, до]; H — высота в холке, L — длина тела, м (по ним считаются зоны попадания);
 * model, k — готовая модель и её масштаб; walk, trot, run — скорости, м/с; sight, hear, nose — на каком расстоянии
 * зверь замечает охотника глазами, ушами и носом при ровных условиях, м; calm — как быстро успокаивается (доля в секунду);
 * flee — на сколько метров уходит, когда вспугнут; tough — насколько держит рану (1 — как марал);
 * price — цена трофея у егеря при среднем весе; xp — опыт; track — след: [вид отпечатка, длина шага, м];
 * herd — сколько их держится вместе [от, до]; horns — есть ли рога (от них оценка трофея);
 * call — идёт ли на манок; predator — хищник (воет, нападает); fierce — с какого расстояния бросается на охотника,
 * м (раненый — всегда, здоровый — если застать врасплох; wounded — только раненый); maul — урон охотнику при броске.
 * hide — лежит, затаившись, и срывается, только когда охотник ближе стольких метров; zig — уходит петлями;
 * bird — птица: вспугнутая, улетает по прямой над чем угодно; lek — часы тока [с, до] (на заре поёт на поляне,
 * а пока «точит» — глух). Новые виды — в конце списка: по номеру вида в списке зверь идёт в сетевом снимке.
 */
export const ANIMALS = [
  {
    id: 'maral', name: 'Марал', rar: 1, w: [240, 340], H: 1.5, L: 2.3, model: 'stag', k: 0.5,
    walk: 1.25, trot: 4.6, run: 12.5, sight: 150, hear: 70, nose: 95, calm: 0.035, flee: 240, tough: 1, price: 380, xp: 110,
    track: ['hoof', 1.1], herd: [1, 1], horns: true, call: true,
    about: 'Бык с ветвистыми рогами. Держится у стада, на заре выходит в падь. Осенью идёт на голос соперника — на манок.'
  },
  {
    id: 'maralka', name: 'Маралуха', rar: 0, w: [150, 220], H: 1.3, L: 2.0, model: 'deer', k: 0.46,
    walk: 1.2, trot: 4.4, run: 12, sight: 160, hear: 75, nose: 100, calm: 0.03, flee: 240, tough: 0.85, price: 150, xp: 55,
    track: ['hoof', 1.0], herd: [3, 5], horns: false, call: false,
    about: 'Самка марала. Сторожит стадо: первой поднимает голову и первой срывается с места.'
  },
  {
    id: 'roe', name: 'Косуля', rar: 0, w: [22, 36], H: 0.75, L: 1.15, model: 'deer', k: 0.27,
    walk: 1.1, trot: 4.2, run: 13.5, sight: 130, hear: 80, nose: 80, calm: 0.04, flee: 200, tough: 0.5, price: 90, xp: 40,
    track: ['hoofS', 0.6], herd: [1, 3], horns: false, call: false,
    about: 'Мелкий осторожный олень опушек. Замирает, слушает — и уходит высокими прыжками.'
  },
  {
    id: 'fox', name: 'Лисица', rar: 1, w: [5, 9], H: 0.4, L: 0.75, model: 'fox', k: 0.2,
    walk: 1.3, trot: 3.6, run: 11.5, sight: 110, hear: 90, nose: 70, calm: 0.05, flee: 170, tough: 0.3, price: 130, xp: 50,
    track: ['paw', 0.35], herd: [1, 1], horns: false, call: false,
    about: 'Мышкует на лугу и вдоль троп. Небольшая цель: бить надо точно.'
  },
  {
    id: 'wolf', name: 'Волк', rar: 2, w: [38, 60], H: 0.8, L: 1.25, model: 'wolf', k: 0.36,
    walk: 1.5, trot: 4.8, run: 14.5, sight: 170, hear: 95, nose: 130, calm: 0.02, flee: 300, tough: 0.8, price: 420, xp: 150,
    track: ['paw', 0.7], herd: [2, 3], horns: false, call: false, predator: true, fierce: 11, maul: 28,
    about: 'Стая держится в Волчьем логу и выходит в сумерках. Чует охотника дальше всех. Раненый или загнанный — бросается.'
  },
  {
    id: 'king', name: 'Царь-марал', rar: 4, w: [360, 430], H: 1.72, L: 2.6, model: 'stag', k: 0.58,
    walk: 1.2, trot: 4.8, run: 13.5, sight: 190, hear: 85, nose: 120, calm: 0.015, flee: 330, tough: 1.35, price: 6000, xp: 1400,
    track: ['hoofL', 1.25], herd: [1, 1], horns: true, call: true,
    about: 'Старый бык со светлой шкурой и рогами, как корона. Выходит на заре к озеру и в дальний край пади. Ошибок не прощает.'
  },
  {
    id: 'hare', name: 'Заяц-беляк', rar: 0, w: [3, 5.5], H: 0.3, L: 0.55, model: 'hare', k: 1,
    walk: 0.9, trot: 3.2, run: 13, sight: 70, hear: 60, nose: 35, calm: 0.06, flee: 130, tough: 0.22, price: 60, xp: 25,
    track: ['hare', 0.9], herd: [1, 1], horns: false, call: false, hide: 14, zig: true,
    about: 'Лежит в траве на опушке и подпускает вплотную — а потом срывается из-под ног и уходит петлями. Бить его на скачке трудно.'
  },
  {
    id: 'grouse', name: 'Глухарь', rar: 2, w: [3.6, 6.4], H: 0.45, L: 0.8, model: 'grouse', k: 1,
    walk: 0.6, trot: 1.8, run: 15, sight: 95, hear: 85, nose: 20, calm: 0.03, flee: 150, tough: 0.3, price: 540, xp: 230,
    track: ['bird', 0.3], herd: [1, 1], horns: false, call: false, bird: true, lek: [4.3, 7.8],
    about: 'Самый крупный лесной петух. На заре токует на поляне в Северном бору: щёлкает, а потом «точит» — эти три секунды он глух, и к нему можно сделать два-три шага. Вспугнутый, с треском уходит над лесом.'
  },
  {
    id: 'bear', name: 'Бурый медведь', rar: 3, w: [140, 360], H: 1.15, L: 2.0, model: 'bear', k: 1,
    walk: 1.0, trot: 3.4, run: 11.5, sight: 70, hear: 95, nose: 190, calm: 0.03, flee: 220, tough: 1.7, price: 1500, xp: 560,
    track: ['bear', 1.3], herd: [1, 1], horns: false, call: false, fierce: 16, maul: 55,
    about: 'Хозяин тайги. Видит плохо, зато слышит и чует лучше всех в долине — подходить только против ветра. Осенью на заре и под вечер кормится в Северо-восточном бору, днём лежит в глуши. Подранок и застигнутый врасплох бросаются.'
  },
  {
    id: 'boar', name: 'Кабан', rar: 1, w: [70, 190], H: 0.85, L: 1.5, model: 'boar', k: 1,
    walk: 0.9, trot: 3.2, run: 11, sight: 60, hear: 90, nose: 170, calm: 0.04, flee: 180, tough: 1.15, price: 420, xp: 170,
    track: ['boar', 0.8], herd: [2, 3], horns: false, call: false, fierce: 12, maul: 34, wounded: true,
    about: 'Держатся небольшим стадом: ночью и на заре роют землю на лугу у Северного бора, днём лежат в чаще. Видят плохо, чуют отлично. Раненый кабан бросается на охотника, если подойти близко.'
  },
  {
    id: 'moose', name: 'Лось', rar: 2, w: [360, 560], H: 1.95, L: 2.8, model: 'moose', k: 1,
    walk: 1.3, trot: 5, run: 14, sight: 80, hear: 120, nose: 160, calm: 0.03, flee: 260, tough: 1.8, price: 1300, xp: 520,
    track: ['moose', 1.5], herd: [1, 2], horns: true, call: false, fierce: 9, maul: 40, wounded: true,
    about: 'Сохатый — самый крупный зверь тайги. Видит плохо, зато слышит и чует издалека. На заре и в сумерках ходит на солонец и на ерник, днём лежит в ельнике. Раненый может развернуться и броситься.'
  },
  {
    id: 'lynx', name: 'Рысь', rar: 3, w: [16, 30], H: 0.65, L: 1.05, model: 'lynx', k: 1,
    walk: 1.0, trot: 3.6, run: 13, sight: 170, hear: 130, nose: 60, calm: 0.02, flee: 230, tough: 0.55, price: 950, xp: 400,
    track: ['lynx', 0.6], herd: [1, 1], horns: false, call: false,
    about: 'Скрытная кошка тайги: видит и слышит лучше всех. Днём лежит у Каменных столбов, в сумерках и ночью ходит по гари за зайцами. Увидеть её — уже удача.'
  }
];
export const ANIMAL_BY_ID = Object.fromEntries(ANIMALS.map((a) => [a.id, a]));
/** Виды отпечатков: название для подсказки. */
export const TRACK_NAMES = { moose: 'лосиное копыто: крупное, вытянутое, глубоко в снегу', lynx: 'рысья лапа: круглая, крупная, без когтей — след в след', bear: 'медвежья лапа: широкая пятка и пять когтей', boar: 'кабанье копыто: раздвоенное, сзади — отпечатки боковых пальцев', hare: 'заячий след: длинные задние лапы впереди передних', bird: 'птичий «крестик» в три пальца', hoof: 'раздвоенное копыто', hoofS: 'мелкое острое копытце', hoofL: 'огромное копыто', paw: 'след лапы с когтями' };

/**
 * Куда пришлась пуля. k — доля «жизни», которую отнимает попадание из карабина с убойностью 1 по зверю с tough 1;
 * drop — зверь ложится сразу; clean — «чистый выстрел» (премия к цене и опыту).
 */
export const HIT_ZONES = {
  heart: { name: 'По лопатке', k: 1.15, drop: false, clean: true },
  head: { name: 'В голову', k: 1.6, drop: true, clean: false },
  neck: { name: 'В шею', k: 1.2, drop: true, clean: true },
  body: { name: 'В корпус', k: 0.5, drop: false, clean: false },
  leg: { name: 'В ногу', k: 0.22, drop: false, clean: false }
};

// ───── снаряжение ─────
/**
 * Карабины. mag — патронов в магазине; bolt — секунд на перезарядку затвором между выстрелами; reload — на полный магазин;
 * zoom — во сколько раз приближает прицел; sway — качание ствола (1 — заметное); power — убойность;
 * v — скорость пули, м/с; kick — отдача; wood, metal — цвета ложи и стали (модель строится в коде).
 */
export const RIFLES = [
  { id: 'rifle1', name: 'Берданка', price: 0, mag: 1, bolt: 2.3, reload: 2.3, zoom: 1.7, sway: 1.0, power: 0.9, v: 620, kick: 1.0, scope: 0, wood: '#8a5a33', metal: '#3b3e44', desc: 'Дедовская однозарядка с открытым прицелом. Бьёт честно, но перезаряжать после каждого выстрела.' },
  { id: 'rifle2', name: 'Карабин «Тайга»', price: 900, mag: 3, bolt: 1.35, reload: 3.0, zoom: 2.6, sway: 0.82, power: 1.0, v: 740, kick: 0.9, scope: 1, wood: '#9a6238', metal: '#34383f', desc: 'Три патрона в магазине и простой прицел 2,5×. Рабочая лошадка кордона.' },
  { id: 'rifle3', name: 'Карабин «Соболь»', price: 4800, mag: 4, bolt: 1.15, reload: 3.0, zoom: 4, sway: 0.68, power: 1.1, v: 800, kick: 0.85, scope: 2, wood: '#7c4a2a', metal: '#2e3238', desc: 'Лёгкий, прикладистый, с оптикой 4×. До двухсот метров — в самый раз.' },
  { id: 'rifle4', name: 'Карабин «Марал-М»', price: 17000, mag: 5, bolt: 1.0, reload: 2.8, zoom: 6, sway: 0.54, power: 1.22, v: 860, kick: 0.8, scope: 2, wood: '#6b3b22', metal: '#262a30', desc: 'Тяжёлый ствол и оптика 6×: ствол почти не гуляет. Под крупного зверя.' },
  { id: 'rifle5', name: '«Кедр-Магнум»', price: 64000, mag: 4, bolt: 1.1, reload: 2.8, zoom: 8, sway: 0.44, power: 1.5, v: 930, kick: 1.15, scope: 3, wood: '#4d2f1f', metal: '#1f2227', desc: 'Магнум-патрон и прицел 8×. Кладёт на месте даже неудачным попаданием. Отдача под стать.' },
  { id: 'rifle6', name: 'Штуцер «Легенда»', price: 260000, mag: 5, bolt: 0.85, reload: 2.4, zoom: 10, sway: 0.34, power: 1.7, v: 980, kick: 0.9, scope: 3, wood: '#3d2416', metal: '#b08a3c', desc: 'Орех, гравировка, золочёная сталь и оптика 10×. Оружие, которое передают внукам.', perk: 'legend' }
];
/** Бинокли. zoom — кратность; range — показывает расстояние до зверя; rate — показывает оценку трофея издали. */
export const OPTICS = [
  { id: 'bino1', name: 'Бинокль 6×', price: 0, zoom: 6, range: false, rate: false, desc: 'Полевой бинокль егеря. В него узнают зверя и отмечают его для друзей.' },
  { id: 'bino2', name: 'Бинокль 8× с дальномером', price: 1400, zoom: 8, range: true, rate: false, desc: 'Показывает расстояние до зверя — видно, достанет ли карабин и куда брать поправку.' },
  { id: 'bino3', name: 'Бинокль 10× «Следопыт»', price: 9500, zoom: 10, range: true, rate: true, desc: 'Светосильная оптика: издали видно, каков трофей — вес и рога.' },
  { id: 'bino4', name: 'Бинокль 12× «Орлан»', price: 42000, zoom: 12, range: true, rate: true, night: true, desc: 'Видит в сумерках как днём. С вышки достаёт до любого края долины.' }
];
/** Манки. reach — с какого расстояния бык слышит и отзывается, м; charm — насколько охотно идёт (0…1); cool — пауза между голосами, с. */
export const CALLS = [
  { id: 'call1', name: 'Берестяной манок', price: 0, reach: 170, charm: 0.5, cool: 14, desc: 'Свёрнутая берёста. Голос простоват: бык отзовётся, но близко подойдёт не каждый.' },
  { id: 'call2', name: 'Труба из рога', price: 2600, reach: 240, charm: 0.72, cool: 12, desc: 'Гудит густо, как настоящий соперник. Слышно через всю падь.' },
  { id: 'call3', name: 'Манок мастера', price: 24000, reach: 320, charm: 0.9, cool: 10, desc: 'Кедровая труба работы старого егеря. На такой голос выходят даже старые осторожные быки.', perk: 'king' }
];
/** Рюкзаки: сколько трофеев унесёшь до кордона. */
export const PACKS = [
  { id: 'pack1', name: 'Котомка', price: 0, cap: 2, desc: 'Два трофея — и пора к егерю.' },
  { id: 'pack2', name: 'Рюкзак охотника', price: 1600, cap: 4, desc: 'Станковый рюкзак: четыре трофея.' },
  { id: 'pack3', name: 'Экспедиционный рюкзак', price: 9000, cap: 6, desc: 'Шесть трофеев: можно не возвращаться полдня.' },
  { id: 'pack4', name: 'Волокуша', price: 46000, cap: 10, desc: 'Сани-волокуша на лямке. Десять трофеев за выход.' }
];
/** Патроны продаются пачками. */
export const AMMO = [{ id: 'ammo', name: 'Патроны', price: 4, pack: 10, desc: 'Пачка в десять патронов. Подходят к любому карабину кордона.' }];
/** Прочее: вещи, которые работают сами. */
export const EXTRAS = [
  { id: 'boots', name: 'Мягкие ичиги', price: 3800, desc: 'Сапоги на мягкой подошве: шаги слышно на треть ближе.', quiet: 0.68 },
  { id: 'scent', name: 'Пихтовый отвар', price: 7200, desc: 'Одежда пахнет хвоей, а не человеком: зверь чует вдвое ближе.', nose: 0.55 },
  { id: 'cloak', name: 'Маскхалат «Осень»', price: 15000, desc: 'Расцветка под палый лист: издали охотника замечают хуже.', hide: 0.72 },
  { id: 'knife', name: 'Нож следопыта', price: 21000, desc: 'Трофей снят чисто — егерь платит на десятую больше. И следы читаются вдвое быстрее.', price_k: 1.1, track: 0.5 },
  { id: 'lamp', name: 'Налобный фонарь', price: 2400, desc: 'Ночью светит под ноги и на тропу (клавиша F).', lamp: true }
];

export const CATS = [
  { key: 'rifle', name: 'Карабины', items: RIFLES, slot: 'rifle' },
  { key: 'optic', name: 'Бинокли', items: OPTICS, slot: 'optic' },
  { key: 'call', name: 'Манки', items: CALLS, slot: 'call' },
  { key: 'pack', name: 'Рюкзаки', items: PACKS, slot: 'pack' },
  { key: 'ammo', name: 'Патроны', items: AMMO, slot: null, count: true },
  { key: 'extra', name: 'Разное', items: EXTRAS, slot: null }
];
export const ITEMS = {};
for (const c of CATS) for (const it of c.items) ITEMS[it.id] = { ...it, cat: c.key, slot: c.slot, count: !!c.count };

// ───── часы долины: игровые сутки идут 48 минут, ночь короче дня ─────
export const DAY_REAL_SEC = 48 * 60;
const DAY_SHARE = 0.78; // доля реального времени на светлую часть (5:00–21:00)
/** Час суток через tSec секунд от начала: startHour — с какого часа начинается, share — доля реального времени на светлую часть. */
export function clockHours(tSec, startHour = 8, share = DAY_SHARE) {
  const off = realFromHour(startHour, share);
  let u = ((tSec / DAY_REAL_SEC + off) % 1 + 1) % 1;
  if (u < share) return 5 + (u / share) * 16;
  return (21 + ((u - share) / (1 - share)) * 8) % 24;
}
function realFromHour(h, share = DAY_SHARE) {
  h = ((h % 24) + 24) % 24;
  if (h >= 5 && h < 21) return ((h - 5) / 16) * share;
  const n = h >= 21 ? h - 21 : h + 3;
  return share + (n / 8) * (1 - share);
}
export function dayPart(h) {
  if (h >= 5 && h < 8) return 'dawn';
  if (h >= 8 && h < 18) return 'day';
  if (h >= 18 && h < 21) return 'dusk';
  return 'night';
}
export const fmtClock = (h) => {
  const hh = Math.floor(h) % 24;
  const mm = Math.floor((h - Math.floor(h)) * 60);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
};

export const MAX_PLAYERS = 8;
export const MARKET_PERIOD = 600; // секунд: раз в 10 минут егерь меняет, какой трофей в цене
export const fmtKg = (w) => (w >= 100 ? String(Math.round(w)) : w >= 10 ? w.toFixed(1) : w.toFixed(2)).replace('.', ',') + ' кг';
export const fmtW = fmtKg;
export const fmtM = (d) => `${Math.round(d)} м`;
export const fmtCoins = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
