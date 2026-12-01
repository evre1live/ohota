import test from 'node:test';
import assert from 'node:assert/strict';
import { ANIMALS, ANIMAL_BY_ID, RIFLES, ITEMS, CATS, HIT_ZONES, clockHours, dayPart } from '../shared/data.js';
import {
  newProfile, fixProfile, exportSave, importSave, kitStats, rollAnimal, shotResult, makeTrophy, trophyScore, medalOf, trophyValue, marketState, xpFor, levelInfo,
  buy, equip, addTrophy, bagFull, recordKill, recordAssist, recordDeed, sell, ammoRelief, weatherAt, windAt, CHAIN, chainStep, chainEvent, makeQuests, questText, questEvent, syncQuests, antlerPoints
} from '../shared/logic.js';

test('звери и снаряжение: данные согласованы', () => {
  assert.equal(ANIMALS.length, 12);
  for (const a of ANIMALS) {
    assert.ok(a.w[1] > a.w[0] && a.run > a.trot && a.trot > a.walk, a.id);
    assert.ok(['maral', 'hind', 'roe', 'wolf', 'fox', 'hare', 'grouse', 'bear', 'boar', 'moose', 'lynx'].includes(a.model), a.id);
    assert.ok(a.sight > 0 && a.hear > 0 && a.nose > 0 && a.calm > 0);
  }
  // карабины дорожают вместе с убойностью и оптикой; первый — даром
  assert.equal(RIFLES[0].price, 0);
  for (let i = 1; i < RIFLES.length; i++) assert.ok(RIFLES[i].price > RIFLES[i - 1].price && RIFLES[i].zoom >= RIFLES[i - 1].zoom);
  for (const c of CATS) for (const it of c.items) assert.equal(ITEMS[it.id].cat, c.key);
});

test('выстрел: по лопатке и в шею — чисто, в ногу — подранок', () => {
  const r1 = RIFLES[0];
  const heart = shotResult('heart', r1, 'maral', 80);
  assert.ok(heart.fatal && heart.clean && !heart.drop);
  const neck = shotResult('neck', r1, 'maral', 80);
  assert.ok(neck.fatal && neck.drop && neck.clean);
  const leg = shotResult('leg', r1, 'maral', 80);
  assert.ok(!leg.fatal && !leg.drop && leg.dmg < 0.4);
  const body = shotResult('body', r1, 'maral', 80);
  assert.ok(!body.fatal, 'в корпус из берданки марал уходит подранком');
  // магнум кладёт марала и попаданием в корпус; пуля слабеет с расстоянием
  assert.ok(shotResult('body', RIFLES[5], 'roe', 50).fatal);
  assert.ok(shotResult('heart', r1, 'maral', 300).dmg < heart.dmg);
  assert.ok(shotResult('heart', r1, 'king', 80).dmg < heart.dmg, 'Царь-марал крепче');
  for (const z of Object.keys(HIT_ZONES)) assert.ok(shotResult(z, r1, 'fox', 10).dmg > 0);
});

test('трофей: вес, оценка, медаль и цена', () => {
  const big = rollAnimal('maral', 0.999, 0.99);
  const small = rollAnimal('maral', 0.05, 0.05);
  assert.ok(big.w > small.w && big.q > small.q);
  assert.ok(big.w <= ANIMAL_BY_ID.maral.w[1] && small.w >= ANIMAL_BY_ID.maral.w[0]);
  assert.ok(antlerPoints('maral', 1) > antlerPoints('maral', 0));
  assert.equal(antlerPoints('roe', 1), 0);
  const tb = makeTrophy({ sp: 'maral', ...big }, { zone: 'heart', dist: 140, clean: true }, 'Финч');
  const ts = makeTrophy({ sp: 'maral', ...small }, { zone: 'body', dist: 40, clean: false }, 'Финч');
  assert.ok(tb.score > ts.score && tb.medal >= 2 && ts.medal === 0);
  assert.equal(medalOf(trophyScore('maral', big.w, big.q)), tb.medal);
  assert.ok(trophyValue(tb) > trophyValue(ts) * 2);
  const m = marketState('room', 0);
  assert.equal(m.hot.length, 2);
  assert.deepEqual(marketState('room', 599).hot, m.hot);
  const hot = { ...ts, sp: m.hot[0] };
  hot.w = ANIMAL_BY_ID[hot.sp].w[0];
  assert.ok(trophyValue(hot, m) > trophyValue(hot, null));
  assert.ok(xpFor(tb) > xpFor(ts));
  assert.ok(trophyValue(makeTrophy({ sp: 'king', w: 400, q: 0.8 }, { zone: 'heart', dist: 100, clean: true })) > 5000);
});

test('профиль: лавка, рюкзак, журнал, продажа', () => {
  const p = newProfile();
  assert.equal(kitStats(p).rifle.id, 'rifle1');
  assert.equal(buy(p, 'rifle2').ok, false, 'на «Тайгу» сначала надо заработать');
  p.coins = 5000;
  assert.equal(buy(p, 'rifle2').ok, true);
  assert.equal(p.equip.rifle, 'rifle2');
  assert.equal(buy(p, 'rifle2').ok, false);
  assert.equal(equip(p, 'rifle1').ok, true);
  assert.equal(equip(p, 'rifle6').ok, false);
  const ammo = p.ammo;
  assert.equal(buy(p, 'ammo').ok, true);
  assert.equal(p.ammo, ammo + 10);
  assert.equal(buy(p, 'boots').ok, true);
  assert.ok(kitStats(p).quiet < 1);
  // рюкзак на два трофея
  const tr = (sp, zone = 'heart') => makeTrophy({ sp, ...rollAnimal(sp, 0.5, 0.5) }, { zone, dist: 90, clean: zone === 'heart' }, 'Финч');
  assert.ok(addTrophy(p, tr('maral')));
  assert.ok(addTrophy(p, tr('roe')));
  assert.ok(bagFull(p));
  assert.equal(addTrophy(p, tr('fox')), false);
  const k = recordKill(p, p.bag[0]);
  assert.ok(k.first && k.xp > 0);
  assert.equal(p.journal.maral.n, 1);
  assert.equal(recordKill(p, tr('maral')).first, false);
  assert.ok(recordAssist(p, tr('wolf')).xp > 0);
  assert.equal(recordDeed(p, 'spot', 'fox'), 6);
  assert.equal(recordDeed(p, 'spot', 'maral'), 0, 'знакомого зверя высматривать — не заслуга');
  const coins = p.coins;
  const s = sell(p, -1, marketState('x', 0));
  assert.ok(s.ok && s.n === 2 && p.coins === coins + s.total && p.bag.length === 0);
  assert.equal(sell(p, -1, null).ok, false);
  // без патронов и без денег егерь выручит
  p.ammo = 0;
  p.coins = 3;
  assert.equal(ammoRelief(p), 5);
  assert.equal(ammoRelief(p), 0);
  assert.ok(levelInfo(p.xp).lvl >= 1);
});

test('сохранение: файл туда и обратно, починка повреждённого', () => {
  const p = newProfile();
  p.name = 'Мосс';
  p.xp = 900;
  p.coins = 1234;
  p.bag.push(makeTrophy({ sp: 'roe', w: 30, q: 0.4 }, { zone: 'neck', dist: 60, clean: true }, 'Мосс'));
  const r = importSave(exportSave(p, 5));
  assert.ok(r.ok);
  assert.equal(r.profile.coins, 1234);
  assert.equal(r.profile.bag.length, 1);
  assert.equal(r.name, 'Мосс');
  assert.equal(importSave('{}').ok, false);
  assert.equal(importSave('не json').ok, false);
  const bad = fixProfile({ coins: -5, xp: 'x', equip: { rifle: 'rifle6' }, bag: [{ sp: 'dragon', w: 3 }, null], ammo: 1e9, stats: null });
  assert.equal(bad.coins, 0);
  assert.equal(bad.equip.rifle, 'rifle1', 'некупленный карабин в руки не попадает');
  assert.equal(bad.bag.length, 0);
  assert.ok(bad.ammo <= 999 && bad.stats.kills === 0);
});

test('первая охота: цепочка целей и задания дня', () => {
  const p = newProfile();
  assert.equal(chainStep(p).id, 'reach');
  assert.equal(chainEvent(p, { t: 'track' }), null, 'раньше времени шаг не закрыть');
  assert.equal(chainEvent(p, { t: 'place', id: 'meadow' }).id, 'reach');
  assert.equal(chainEvent(p, { t: 'track' }).id, 'track');
  assert.equal(chainEvent(p, { t: 'spot', sp: 'roe' }), null);
  assert.equal(chainEvent(p, { t: 'spot', sp: 'maral' }).id, 'spot');
  assert.equal(chainEvent(p, { t: 'call', heard: 1 }).id, 'call');
  assert.equal(chainEvent(p, { t: 'kill', sp: 'maral' }).id, 'hunt');
  assert.equal(chainEvent(p, { t: 'sell' }).id, 'sell');
  assert.equal(chainStep(p), null);
  assert.ok(p.coins > 60 + CHAIN.reduce((s, c) => s + c.coins, 0) - 1);
  // добыл марала, не дойдя до этого шага, — цепочка догоняет
  const q = newProfile();
  assert.ok(chainEvent(q, { t: 'kill', sp: 'maral' }).skipped);
  assert.equal(chainStep(q).id, 'sell');
  // задания: у всех в этот день одинаковые, награды начисляются
  const a = makeQuests(100, 1), b = makeQuests(100, 1);
  assert.deepEqual(a, b);
  assert.equal(a.length, 3);
  for (const x of a) assert.ok(questText(x).length > 3);
  assert.equal(syncQuests(p, 100), true);
  assert.equal(syncQuests(p, 100), false);
  const tr = makeTrophy({ sp: 'maral', w: 330, q: 0.95 }, { zone: 'heart', dist: 260, clean: true }, 'x');
  let coins = p.coins, done = 0;
  for (let i = 0; i < 12; i++) {
    for (const ev of [{ t: 'kill', tr }, { t: 'kill', tr: { ...tr, sp: 'roe', w: 30 } }, { t: 'kill', tr: { ...tr, sp: 'fox', w: 7 } }, { t: 'kill', tr: { ...tr, sp: 'wolf', w: 50 } }, { t: 'sell', total: 900 }, { t: 'track' }, { t: 'mark' }, { t: 'spot' }, { t: 'call' }]) done += questEvent(p, ev).done.length;
  }
  assert.equal(done, 3);
  assert.ok(p.quests.bonus && p.coins > coins);
});

test('часы, погода и ветер: одинаковы у всех в комнате', () => {
  assert.ok(Math.abs(clockHours(0, 6.4) - 6.4) < 1e-6);
  const h = clockHours(48 * 60, 6.4);
  assert.ok(Math.abs(h - 6.4) < 0.01, 'сутки долины — 48 минут');
  assert.equal(dayPart(6), 'dawn');
  assert.equal(dayPart(13), 'day');
  assert.equal(dayPart(23.5), 'night');
  assert.equal(weatherAt('seed', 10).kind, 'clear');
  assert.deepEqual(weatherAt('seed', 4000), weatherAt('seed', 4000));
  const kinds = new Set();
  for (let t = 0; t < 300 * 60; t += 300) kinds.add(weatherAt('seed', t).kind);
  assert.ok(kinds.size >= 3);
  const w = windAt('seed', 100, 0.3);
  assert.ok(Math.abs(Math.hypot(w.x, w.z) - 1) < 1e-6 && w.k === 0.3);
  assert.deepEqual(windAt('seed', 100, 0.3), w);
});

test('отряд: заказы егеря и рекорды долины', async () => {
  const L = await import('../shared/logic.js');
  // заказы одного отряда разные и повторяемые по зерну; каждый с текстом и наградой
  const a = [0, 1, 2, 3, 4, 5].map((i) => L.makeOrder('room-1', i));
  assert.deepEqual(a, [0, 1, 2, 3, 4, 5].map((i) => L.makeOrder('room-1', i)));
  for (const o of a) assert.ok(L.orderText(o) && o.coins > 0 && o.xp > 0 && o.min >= 15);
  const o = { id: 1, k: 'sp', sp: 'boar', n: 2, c: 0, min: 20 };
  assert.equal(L.orderEvent(o, { sp: 'roe', w: 30 }), false);
  assert.equal(L.orderEvent(o, { sp: 'boar', w: 120 }), true);
  assert.ok(!o.done);
  L.orderEvent(o, { sp: 'boar', w: 90 });
  assert.ok(o.done && o.c === 2);
  const d = { id: 2, k: 'drive', n: 1, c: 0 };
  L.orderEvent(d, { sp: 'roe', w: 30, drv: 0 });
  assert.ok(!d.done);
  L.orderEvent(d, { sp: 'roe', w: 30, drv: 5 });
  assert.ok(d.done);
  // рекорды: три лучших по виду, охотник — один раз, невозможное не берётся
  const rec = {};
  assert.equal(L.addRecord(rec, { sp: 'maral', name: 'Финч', w: 280, score: 60, medal: 1 }), 1);
  assert.equal(L.addRecord(rec, { sp: 'maral', name: 'Мосс', w: 300, score: 70, medal: 2 }), 1);
  assert.equal(L.addRecord(rec, { sp: 'maral', name: 'Финч', w: 270, score: 50 }), 0, 'хуже своего — не пишется');
  assert.equal(L.addRecord(rec, { sp: 'maral', name: 'Финч', w: 320, score: 75 }), 1, 'лучше своего — вместо него');
  assert.equal(rec.maral.length, 2);
  assert.equal(L.addRecord(rec, { sp: 'maral', name: 'Кай', w: 9000, score: 99 }), 0, 'вес вне вида');
  assert.equal(L.addRecord(rec, { sp: 'nope', name: 'Кай', w: 10, score: 10 }), 0);
  for (const nm of ['А', 'Б', 'В']) L.addRecord(rec, { sp: 'maral', name: nm, w: 250, score: 40 });
  assert.equal(rec.maral.length, L.RECORDS_TOP);
  assert.equal(rec.maral[0].name, 'Финч');
});
