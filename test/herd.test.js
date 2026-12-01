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

test('глухарь: на заре токует, пока «точит» — глух; щёлкает — слышит', () => {
  const h = new Herd('lek', 5.2);
  const G = h.groups.find((g) => g.id === 'glukhar');
  const bird = G.mem[0];
  run(h, 20, 5.2);
  assert.equal(G.act, 'lek');
  assert.ok(h.events.some((e) => e.t === 'lek' && e.ph === 1), 'поёт: щелчки и «точение»');
  assert.equal(bird.st, ST.bugle);
  // охотник идёт (шумит) в 30 м: на «точении» — ни тревоги, на щелчках — тревога растёт
  const probe = (phase) => {
    const k = new Herd('lek', 5.2);
    const B = k.groups.find((g) => g.id === 'glukhar').mem[0];
    for (let i = 0; i < 400 && !(B.song && B.song.ph === phase && B.song.t > 2.4); i++) k.step(0.05, i * 0.05, 5.2, [], WX, { x: 1, z: 0, k: 0.2 });
    assert.equal(B.song.ph, phase);
    const p = [{ id: 1, x: B.x + 30, z: B.z, noise: 0.62, vis: 1, scent: 0 }];
    for (let i = 0; i < 40; i++) k.step(0.05, 30 + i * 0.05, 5.2, p, WX, { x: 1, z: 0, k: 0.2 });
    return B.alarm;
  };
  assert.equal(probe(1), 0, 'на «точении» шагов не слышит');
  assert.ok(probe(0) > 0.05, 'на щелчках шаги слышит');
  // днём тока нет
  const d = new Herd('lek', 12);
  assert.notEqual(d.groups.find((g) => g.id === 'glukhar').act, 'lek');
});

test('заяц: лежит до последнего, срывается из-под ног и уходит петлями', () => {
  const at = (dist, noise) => {
    const h = new Herd('hare', 13);
    const G = h.groups.find((g) => g.id === 'hareA');
    const H = G.mem[0];
    run(h, 5, 13);
    const p = [{ id: 1, x: H.x + dist, z: H.z, noise, vis: 0.6, scent: 0 }];
    run(h, 6, 13, p, { x: 0, z: 1, k: 0.1 }, 5);
    return { G, H, h };
  };
  assert.equal(at(25, 0.22).G.mode !== 'flee', true, 'крадущегося в 25 м подпускает');
  const r = at(10, 0.22);
  assert.equal(r.G.mode, 'flee', 'в 10 м срывается');
  assert.ok(r.h.events.some((e) => e.t === 'flee' && e.sp === 'hare'));
});

test('гон: бык отвечает сопернику, идёт к нему, сходятся рогами — в схватке глуше; побеждённый уходит', () => {
  const h = new Herd('rut', 5.6);
  const [A, B] = h.list.filter((m) => m.sp === 'maral');
  assert.notEqual(A.g, B.g, 'быки из разных стад');
  run(h, 2, 5.6);
  // перекличка: на рёв A бык B отзывается своим голосом
  B.voiceAt = h.T + 0.1;
  B.voiceQ = { to: A.id, n: 1 };
  h.events.length = 0;
  run(h, 1, 5.6, [], undefined, 2);
  assert.ok(h.events.some((e) => e.t === 'bugle' && e.id === B.id && e.re === A.id), 'B ответил A');
  // B идёт на голос и сходится с A
  B.called = { x: A.x, z: A.z, by: 0, until: h.T + 200, stopR: 9, answerAt: 0, path: null, pi: 0, rival: A.id };
  let t = 3;
  for (; t < 240 && !A.spar; t += 0.2) h.step(0.2, t, 5.6, [], WX, { x: 1, z: 0, k: 0.2 });
  assert.ok(A.spar && A.spar === B.spar, 'сошлись');
  const ev = [];
  let spar = 0, near = 0;
  // охотник идёт в 45 м с подветренной стороны: обычно бык его услышал бы
  const p = () => [{ id: 7, x: A.x + 45, z: A.z, noise: 1, vis: 0.5, scent: 0 }];
  for (let k = 0; k < 60; k++, t += 0.2) {
    h.step(0.2, t, 5.6, k < 15 ? p() : [], WX, { x: 1, z: 0, k: 0.2 });
    ev.push(...h.events.splice(0));
    if (A.st === ST.spar && B.st === ST.spar) spar++;
    if (Math.hypot(A.x - B.x, A.z - B.z) < 4) near++;
  }
  assert.ok(spar > 10 && near > 10, 'стоят лоб в лоб и бьются');
  assert.ok(A.alarm < 0.25, `в схватке шагов в 45 м не слышит (тревога ${A.alarm.toFixed(2)})`);
  assert.ok(ev.some((e) => e.t === 'spar' && e.ph === 1), 'стук рогов');
  // без схватки тот же охотник слышен
  const c = new Herd('rut', 5.6);
  const C = c.list.find((m) => m.sp === 'maral');
  run(c, 2, 5.6);
  for (let k = 0; k < 15; k++) c.step(0.2, 2 + k * 0.2, 5.6, [{ id: 7, x: C.x + 45, z: C.z, noise: 1, vis: 0.5, scent: 0 }], WX, { x: 1, z: 0, k: 0.2 });
  assert.ok(C.alarm > 0.3, 'без схватки бык настораживается');
  // исход: победитель ревёт, побеждённый молча уходит метров на семьдесят
  for (; t < 300 && A.spar; t += 0.2) {
    h.step(0.2, t, 5.6, [], WX, { x: 1, z: 0, k: 0.2 });
    ev.push(...h.events.splice(0));
  }
  const end = ev.find((e) => e.t === 'spar' && e.ph === 2);
  assert.ok(end && end.w, 'схватка кончилась победой');
  const win = end.w === A.id ? A : B, lose = win === A ? B : A;
  assert.ok(lose.called && lose.called.quiet, 'побеждённый уходит');
  run(h, 30, 5.6, [], undefined, t);
  assert.ok(Math.hypot(lose.x - win.x, lose.z - win.z) > 40, 'и ушёл');
  assert.ok(ev.some((e) => e.t === 'bugle' && e.id === win.id), 'победитель проревел');
});

test('волки: в пути идут цепочкой, след в след; вой подхватывает стая', () => {
  const h = new Herd('pack', 20.2);
  const G = h.groups.find((g) => g.id === 'pack');
  // расстояние от точки до линии, которую прошла стая
  const off = (m) => {
    const tr = [...G.trail, G.ax, G.az];
    let best = Infinity;
    for (let i = 0; i + 3 < tr.length; i += 2) {
      const ax = tr[i], az = tr[i + 1], bx = tr[i + 2], bz = tr[i + 3];
      const L2 = (bx - ax) ** 2 + (bz - az) ** 2 || 1;
      const k = Math.max(0, Math.min(1, ((m.x - ax) * (bx - ax) + (m.z - az) * (bz - az)) / L2));
      best = Math.min(best, Math.hypot(m.x - ax - k * (bx - ax), m.z - az - k * (bz - az)));
    }
    return best;
  };
  let samples = 0, inline = 0, gaps = 0;
  for (let t = 0; t < 900; t += 0.2) {
    h.step(0.2, t, 20.2, [], WX, { x: 1, z: 0, k: 0.2 });
    if (G.mode !== 'go' || !G.trail || G.trail.length < 30 || Math.round(t * 5) % 10) continue;
    samples++;
    const [w0, w1, w2] = G.mem;
    if (off(w1) < 2.5 && off(w2) < 2.5) inline++;
    const d1 = Math.hypot(w1.x - w0.x, w1.z - w0.z), d2 = Math.hypot(w2.x - w1.x, w2.z - w1.z);
    if (d1 > 2 && d1 < 9 && d2 > 2 && d2 < 9) gaps++;
  }
  assert.ok(samples > 20, `стая ходит (${samples})`);
  assert.ok(inline / samples > 0.7, `идут по одной линии (${inline}/${samples})`);
  assert.ok(gaps / samples > 0.6, `друг за другом (${gaps}/${samples})`);
  // ночью: завыл один — следом воют остальные, каждый со своего места
  const n = new Herd('howl', 23);
  const ev = [];
  for (let t = 0; t < 1500 && !ev.some((e) => e.ch); t += 0.2) {
    n.step(0.2, t, 23, [], WX, { x: 1, z: 0, k: 0.2 });
    ev.push(...n.events.splice(0).filter((e) => e.t === 'howl'));
  }
  const first = ev.find((e) => !e.ch), next = ev.find((e) => e.ch);
  assert.ok(first && next && next.id !== first.id, 'вой подхватили');
});

test('медведь и кабан: раненый бросается и бьёт; здоровый кабан уходит, медведь, застигнутый врасплох, — как повезёт', () => {
  const charge = (seed, sp, hour, wounded) => {
    const h = new Herd(seed, hour);
    const B = h.list.find((m) => m.sp === sp);
    run(h, 3, hour);
    if (wounded) B.hp = 0.7;
    const p = [{ id: 9, x: B.x + 10, z: B.z, noise: 1, vis: 1, scent: 0 }];
    const ev = [];
    let attacked = false;
    for (let t = 3; t < 12; t += 0.1) {
      h.step(0.1, t, hour, p, WX, { x: 1, z: 0, k: 0.2 });
      if (B.st === ST.attack) attacked = true;
      ev.push(...h.events.splice(0));
    }
    return { attacked, bite: ev.find((e) => e.t === 'bite'), fled: B.g.mode === 'flee' || ev.some((e) => e.t === 'flee') };
  };
  const bear = charge('bear', 'bear', 12, true);
  assert.ok(bear.attacked && bear.bite && bear.bite.dmg === 55 && bear.bite.sp === 'bear', 'раненый медведь бросается');
  const boar = charge('boar', 'boar', 2, true);
  assert.ok(boar.attacked && boar.bite && boar.bite.dmg === 34, 'раненый кабан бросается');
  const calm = charge('boar', 'boar', 2, false);
  assert.ok(!calm.attacked && calm.fled, 'здоровый кабан уходит');
  // здоровый медведь, застигнутый в десяти метрах: в одних комнатах бросается, в других уходит
  const seeds = ['b1', 'b2', 'b3', 'b4', 'b5', 'b6', 'b7', 'b8'].map((s) => charge(s, 'bear', 12, false));
  assert.ok(seeds.some((r) => r.attacked) && seeds.some((r) => !r.attacked && r.fled), 'медведь — то бросается, то уходит');
});

test('загон: стук гонит зверей прочь от загонщика; добытый — «из загона», загонщику доля', async () => {
  const { recordDrive, newProfile } = await import('../shared/logic.js');
  const h = new Herd('drive', 8);
  const G = h.groups.find((g) => g.id === 'padj');
  run(h, 3, 8);
  const c0 = G.mem.reduce((s, m) => [s[0] + m.x, s[1] + m.z], [0, 0]).map((v) => v / G.mem.length);
  // загонщик в 50 м к востоку от стада
  const dx = c0[0] + 50, dz = c0[1];
  const n = h.drive(dx, dz, 7);
  assert.ok(n >= G.mem.length, 'стук слышат все звери стада');
  assert.ok(h.events.some((e) => e.t === 'drive' && e.id === 7));
  run(h, 12, 8, [], undefined, 3);
  const c1 = G.mem.reduce((s, m) => [s[0] + m.x, s[1] + m.z], [0, 0]).map((v) => v / G.mem.length);
  assert.ok(Math.hypot(c1[0] - dx, c1[1] - dz) > Math.hypot(c0[0] - dx, c0[1] - dz) + 20, 'стадо ушло от загонщика');
  // стрелок 8 бьёт маралуху из загона: в событии смерти и в трофее — загонщик 7
  const doe = G.mem.find((m) => m.sp === 'maralka');
  h.hit(doe.id, 'neck', 'rifle5', 60, 8, 'Финч');
  h.events.length = 0;
  run(h, 3, 8, [], undefined, 15);
  const die = h.events.find((e) => e.t === 'die' && e.id === doe.id);
  assert.equal(die && die.drv, 7);
  const tr = h.take(doe.id, 8, 'Финч');
  assert.equal(tr.drv, 7);
  // свой загон — не «чужой»: добыл сам загонщик — доли нет
  const doe2 = G.mem.find((m) => m.sp === 'maralka' && m !== doe && m.st !== ST.dead);
  h.hit(doe2.id, 'neck', 'rifle5', 60, 7, 'Мосс');
  run(h, 3, 8, [], undefined, 18);
  assert.equal(h.take(doe2.id, 7, 'Мосс').drv, 0);
  const p = newProfile();
  const r = recordDrive(p, 'maralka', 190);
  assert.ok(r.coins > 0 && r.xp > 0 && p.coins === newProfile().coins + r.coins && p.stats.drives === 1);
});
