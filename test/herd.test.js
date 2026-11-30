import test from 'node:test';
import assert from 'node:assert/strict';
import { Herd, ST, walkable } from '../shared/herd.js';
import { clockHours, ANIMAL_BY_ID } from '../shared/data.js';
import { HERDS } from '../shared/ridge.js';

const WX = { hear: 1, sight: 1, nose: 1 };
const run = (h, sec, hour, players = [], wind = { x: 1, z: 0, k: 0.2 }, t0 = 0) => {
  for (let t = 0; t < sec; t += 0.2) h.step(0.2, t0 + t, typeof hour === 'function' ? hour(t0 + t) : hour, players, WX, wind);
};

test('стадо: одно зерно — одни и те же звери', () => {
  const a = new Herd('room-1', 6.4), b = new Herd('room-1', 6.4), c = new Herd('room-2', 6.4);
  assert.deepEqual(a.snap(), b.snap());
  assert.notDeepEqual(a.snap(), c.snap());
  assert.equal(a.list.length, HERDS.reduce((s, g) => s + g.list.length, 0));
  assert.ok(a.tracks.length > 100, 'к приходу охотника следы уже есть');
  for (const an of a.list) assert.ok(an.gone || walkable(an.x, an.z));
  // Царь-марал на заре в долине, днём его нет
  assert.equal(a.groups.find((g) => g.id === 'king').gone, false);
  assert.equal(new Herd('room-1', 13).groups.find((g) => g.id === 'king').gone, true);
});

test('стадо: сутки без охотников — никто не застрял, следы и рёв есть', () => {
  const h = new Herd('day', 6.4);
  run(h, 48 * 60, (t) => clockHours(t, 6.4));
  for (const an of h.list) if (!an.gone) assert.ok(walkable(an.x, an.z), `${an.sp} стоит на проходимом месте`);
  assert.ok(h.tracks.length >= 300);
  assert.ok(h.events.some((e) => e.t === 'bugle'), 'быки ревут на заре и под вечер');
  assert.ok(!h.events.some((e) => e.t === 'flee'), 'без охотников никто не срывается');
  // снимок: по строке на зверя, числа конечные
  for (const row of h.snap()) for (const v of row) assert.ok(Number.isFinite(v));
});

test('стадо: шаги слышит, крадущегося подпускает ближе', () => {
  const near = (h, G, p) => Math.min(...G.mem.map((m) => Math.hypot(m.x - p.x, m.z - p.z)));
  const approach = (speed, noise, vis) => {
    const h = new Herd('stalk', 6.4);
    const G = h.groups[0];
    // заходим с подветренной стороны: ветер несёт запах от стада к охотнику
    const p = { id: 1, x: G.ax, z: G.az + 130, noise, vis, scent: 1 };
    for (let t = 0; t < 400; t += 0.2) {
      const d = Math.hypot(G.ax - p.x, G.az - p.z);
      p.x += ((G.ax - p.x) / d) * speed * 0.2;
      p.z += ((G.az - p.z) / d) * speed * 0.2;
      h.step(0.2, t, 6.4, [p], WX, { x: 0, z: 1, k: 0.2 });
      if (G.mode === 'flee') return near(h, G, p);
      if (near(h, G, p) < 8) return 8;
    }
    return 0;
  };
  const walk = approach(3.9, 0.62, 1);
  const sneak = approach(1.7, 0.22, 0.6);
  assert.ok(walk > 45, `идущего в рост замечают издали (${walk.toFixed(0)} м)`);
  assert.ok(sneak < walk - 10, `крадущегося подпускают ближе (${sneak.toFixed(0)} против ${walk.toFixed(0)} м)`);
  // по ветру зверь чует издали, даже если охотник стоит не шелохнувшись
  const h = new Herd('scent', 6.4);
  const G = h.groups[0];
  const still = { id: 1, x: G.ax - 60, z: G.az, noise: 0, vis: 0.2, scent: 1 };
  run(h, 40, 6.4, [still], { x: 1, z: 0, k: 0.4 }); // ветер дует от охотника к стаду
  assert.equal(G.mode, 'flee', 'запах по ветру поднимает стадо');
  const h2 = new Herd('scent', 6.4);
  run(h2, 40, 6.4, [{ ...still }], { x: -1, z: 0, k: 0.4 }); // ветер от стада к охотнику
  assert.notEqual(h2.groups[0].mode, 'flee', 'с подветренной стороны неподвижного охотника не чуют');
});

test('стадо: срывается, когда грохот дошёл до самого дальнего — пуля успевает к каждому', () => {
  const h = new Herd('shot', 6.4);
  run(h, 1, 6.4); // охотника нет: стадо спокойно
  const live = (G) => G.mem.filter((m) => !m.gone && m.st !== ST.dead);
  // самое растянутое стадо; стрелок — в 12 м от крайнего зверя, по другую сторону от остальных
  let G = null, a = null, b = null, span = 0;
  for (const g of h.groups) for (const m of live(g)) for (const o of live(g)) {
    const d = Math.hypot(m.x - o.x, m.z - o.z);
    if (d > span) (span = d), (G = g), (a = m), (b = o);
  }
  assert.ok(span > 10, 'есть стадо, растянутое больше чем на десять метров');
  const x = a.x + ((a.x - b.x) / span) * 12, z = a.z + ((a.z - b.z) / span) * 12;
  const far = Math.max(...live(G).map((m) => Math.hypot(m.x - x, m.z - z)));
  assert.ok(far / 340 > 12 / 340 + 0.02, 'ближний и дальний слышат выстрел в заметно разное время');
  const T0 = 1.003;
  h.shot(x, z, T0);
  let fled = null;
  for (let T = T0 + 0.01; fled == null && T < T0 + 1; T += 0.01) {
    h.step(0.01, T, 6.4, [], WX, { x: 1, z: 0, k: 0.2 });
    if (G.mode === 'flee') fled = T - T0;
  }
  assert.ok(fled != null, 'стадо сорвалось');
  assert.ok(fled >= far / 340 - 1e-9, `не раньше, чем звук дошёл до дальнего (${far.toFixed(0)} м): ${fled.toFixed(3)} с`);
  assert.ok(fled < far / 340 + 0.011, 'и на первом же шаге после этого');
});

test('стадо: выстрел, попадание, трофей', () => {
  const h = new Herd('shot', 6.4);
  h.events.length = 0;
  const bull = h.groups[0].mem[0];
  const me = [{ id: 7, x: bull.x + 80, z: bull.z, noise: 0, vis: 0.3, scent: 0.2 }];
  h.players = me;
  h.shot(me[0].x, me[0].z);
  // звук идёт 340 м/с: в первый миг (пуля уже долетела) стадо ещё стоит, через полсекунды — срывается
  assert.notEqual(h.groups[0].mode, 'flee', 'до прихода звука стадо стоит: пуля быстрее грохота');
  run(h, 0.5, 6.4, me);
  assert.equal(h.groups[0].mode, 'flee', 'грохот срывает стадо');
  // миг выстрела задаёт стрелок, а не прошлый шаг стада: иначе при редких шагах звук «приходил» бы заранее
  const late = new Herd('shot', 6.4);
  run(late, 0.2, 6.4, me); // стадо шагнуло в 0 и 0,2 с
  late.shot(me[0].x, me[0].z, 3); // а выстрел — на третьей секунде
  late.step(0.2, 3.1, 6.4, me, WX, { x: 1, z: 0, k: 0.2 });
  assert.notEqual(late.groups[0].mode, 'flee', 'через 0,1 с после выстрела звук до стада в 80 м ещё не дошёл');
  late.step(0.2, 3.3, 6.4, me, WX, { x: 1, z: 0, k: 0.2 });
  assert.equal(late.groups[0].mode, 'flee', 'через 0,3 с — дошёл');
  const calm = new Herd('shot', 6.4); // те же шаги без выстрела: стадо сорвал именно грохот, а не вид охотника
  run(calm, 0.2, 6.4, me);
  for (const t of [3.1, 3.3]) calm.step(0.2, t, 6.4, me, WX, { x: 1, z: 0, k: 0.2 });
  assert.notEqual(calm.groups[0].mode, 'flee');
  assert.equal(h.hit(99999, 'heart', 'rifle1', 80, 7, 'Финч').ok, false);
  const r = h.hit(bull.id, 'heart', 'rifle1', 80, 7, 'Финч');
  assert.ok(r.ok && r.fatal && r.clean);
  assert.equal(h.take(bull.id, 7, 'Финч'), null, 'живого зверя не забрать');
  run(h, 12, 6.4, me);
  assert.equal(bull.st, ST.dead, 'после выстрела по лопатке бык пробегает немного и ложится');
  assert.ok(h.events.some((e) => e.t === 'die' && e.by === 7));
  assert.equal(h.take(bull.id, 8, 'Мосс'), null, 'первую минуту трофей — за стрелком');
  const tr = h.take(bull.id, 7, 'Финч');
  assert.ok(tr && tr.sp === 'maral' && tr.zone === 'heart' && tr.clean && tr.dist === 80 && tr.by === 'Финч');
  assert.equal(h.take(bull.id, 7, 'Финч'), null, 'дважды один трофей не взять');
  assert.ok(!h.snap().some((row) => row[0] === bull.id), 'туша убрана');
  // подранок: попадание в ногу — уходит, хромая, и оставляет кровь
  const doe = h.groups[0].mem[1];
  const seq = h.trackSeq;
  assert.equal(h.hit(doe.id, 'leg', 'rifle1', 60, 7, 'Финч').fatal, false);
  run(h, 8, 6.4, me, undefined, 20);
  assert.equal(doe.st, ST.limp);
  assert.ok(h.tracksAfter(seq).some((t) => t.b === 1 && t.sp === doe.sp), 'кровавый след');
  // зверь возвращается в долину спустя время
  run(h, 620, 6.4, [], undefined, 40);
  assert.ok(h.groups[0].mem.some((m) => m.sp === 'maral' && !m.gone && m.st !== ST.dead), 'новый бык пришёл в стадо');
});

test('стадо: бык идёт на манок', () => {
  let came = 0, answered = 0;
  for (let i = 0; i < 6; i++) {
    const h = new Herd('call-' + i, 6.4);
    h.events.length = 0;
    const bull = h.groups[0].mem[0];
    assert.ok(ANIMAL_BY_ID[bull.sp].call);
    const me = [{ id: 3, x: bull.x + 110, z: bull.z + 40, noise: 0, vis: 0.2, scent: 0.2 }];
    const d0 = Math.hypot(bull.x - me[0].x, bull.z - me[0].z);
    const heard = h.call(me[0].x, me[0].z, 'call3', 3);
    assert.ok(heard >= 1, 'в ста метрах манок слышно');
    run(h, 70, 6.4, me, { x: 0, z: 1, k: 0.1 });
    if (h.events.some((e) => e.t === 'bugle' && e.by === 3)) answered++;
    if (Math.hypot(bull.x - me[0].x, bull.z - me[0].z) < d0 - 30) came++;
  }
  assert.ok(answered >= 3, `на манок мастера бык отзывается (${answered} из 6)`);
  assert.ok(came >= 3, `и выходит на голос (${came} из 6)`);
  // далеко — не слышит
  const h = new Herd('far', 6.4);
  const b = h.groups[0].mem[0];
  assert.equal(h.call(b.x + 900, b.z, 'call1', 3), 0);
});
