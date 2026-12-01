// Сервер: отряд по коду, положения, события, чат, общее стадо (снимки, выстрел, трофей), возвращение после обрыва.
import test from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { createServer } from '../server/index.js';
import { ANIMALS } from '../shared/data.js';

function client(port) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
  const got = [];
  const waiters = [];
  ws.on('message', (raw, isBinary) => {
    if (isBinary) return;
    const m = JSON.parse(String(raw));
    got.push(m);
    for (const w of [...waiters]) if (w.fn(m)) {
      waiters.splice(waiters.indexOf(w), 1);
      w.resolve(m);
    }
  });
  return {
    ws, got,
    open: () => new Promise((r) => ws.once('open', r)),
    send: (m) => ws.send(JSON.stringify(m)),
    wait: (t, pred = () => true, ms = 4000) => new Promise((resolve, reject) => {
      const hit = got.find((m) => m.t === t && pred(m));
      if (hit) return resolve(hit);
      const w = { fn: (m) => m.t === t && pred(m), resolve };
      waiters.push(w);
      setTimeout(() => reject(new Error('нет сообщения ' + t)), ms);
    }),
    close: () => new Promise((r) => (ws.once('close', r), ws.close()))
  };
}
const st = (x, z, o = {}) => [x, 4, z, 0, 0, o.speed || 0, 0, o.flags || 0, 100, o.noise ?? 0, o.vis ?? 30, o.scent ?? 20];

test('отряд: вход по коду, положения, события, чат, возвращение', async () => {
  const srv = createServer({ log: () => {} });
  await new Promise((r) => srv.server.listen(0, r));
  const port = srv.server.address().port;
  assert.equal((await fetch(`http://127.0.0.1:${port}/health`).then((r) => r.json())).ok, true);
  const page = await fetch(`http://127.0.0.1:${port}/`).then((r) => r.text());
  assert.match(page, /Охота/);

  const a = client(port), b = client(port);
  await Promise.all([a.open(), b.open()]);
  a.send({ t: 'create', card: { name: 'Финч', look: { hero: 'hero-finn' }, rifle: 'rifle2', lvl: 3 } });
  const ja = await a.wait('joined');
  assert.match(ja.code, /^[A-Z2-9]{4}$/);
  assert.equal(ja.host, ja.id);
  assert.equal(ja.loc, 'ridge');
  b.send({ t: 'join', code: 'ZZZZ', card: { name: 'Мосс' } });
  assert.equal((await b.wait('error')).code, 'NO_ROOM');
  b.send({ t: 'join', code: ja.code.toLowerCase(), card: { name: 'Мосс<b>', look: {}, rifle: 'rifle1' } });
  const jb = await b.wait('joined');
  assert.equal(jb.seed, ja.seed);
  assert.equal(jb.players[0].card.name, 'Финч');
  assert.equal(jb.players[0].card.rifle, 'rifle2');
  assert.notEqual(jb.slot, ja.slot);
  assert.equal((await a.wait('in')).p.card.name, 'Моссb');

  // положения видят те, кто в долине; мусор вместо положения не проходит
  a.send({ t: 'mode', m: 'world' });
  await b.wait('mode', (m) => m.id === ja.id && m.m === 'world');
  a.send({ t: 'st', s: st(-166, 141) });
  const sts = await b.wait('sts');
  assert.deepEqual(sts.a[0], [ja.id, st(-166, 141)]);
  a.send({ t: 'st', s: [1, 'x'] });
  a.send({ t: 'st', s: new Array(40).fill(1) });
  // события и чат; неизвестные события не разносятся
  a.send({ t: 'ev', k: 'ping', d: { x: 1, z: 2, text: 'Сюда', kind: 'here' } });
  assert.equal((await b.wait('ev')).d.text, 'Сюда');
  a.send({ t: 'ev', k: 'catch', d: { sp: 'karp' } });
  a.send({ t: 'chat', text: '  привет <i>  ' });
  assert.equal((await b.wait('chat')).text, 'привет <i>');
  assert.ok(!b.got.some((m) => m.t === 'ev' && m.k === 'catch'));
  // карточка
  b.send({ t: 'card', card: { name: 'Мосс', look: { hero: 'hero-kai' }, rifle: 'rifle3', pack: 'pack2' } });
  assert.equal((await a.wait('card')).card.rifle, 'rifle3');
  // обрыв связи и возвращение на своё место по жетону
  await b.close();
  assert.equal((await a.wait('out')).why, 'lost');
  const b2 = client(port);
  await b2.open();
  b2.send({ t: 'join', code: ja.code, token: jb.token, card: { name: 'Мосс' } });
  const jb2 = await b2.wait('joined');
  assert.equal(jb2.id, jb.id);
  assert.equal(jb2.slot, jb.slot);
  assert.equal((await a.wait('in', (m) => m.back)).p.id, jb.id);
  b2.send({ t: 'leave' });
  await a.wait('out', (m) => m.why === 'left');
  await Promise.all([a.close(), b2.close()]);
  srv.close();
});

test('общее стадо: снимки, следы, выстрел, трофей', async () => {
  const srv = createServer({ log: () => {} });
  await new Promise((r) => srv.server.listen(0, r));
  const port = srv.server.address().port;
  const a = client(port), b = client(port);
  await Promise.all([a.open(), b.open()]);
  a.send({ t: 'create', card: { name: 'Финч', rifle: 'rifle5' } });
  const ja = await a.wait('joined');
  b.send({ t: 'join', code: ja.code, card: { name: 'Мосс' } });
  const jb = await b.wait('joined');
  // пока в долине никого — стада нет
  assert.equal(srv.rooms.get(ja.code).herd, null);
  a.send({ t: 'mode', m: 'world' });
  b.send({ t: 'mode', m: 'world' });
  a.send({ t: 'st', s: st(-166, 141) });
  b.send({ t: 'st', s: st(-160, 145) });
  const h1 = await a.wait('herd');
  const h2 = await b.wait('herd');
  assert.ok(h1.a.length >= 20 && h1.a.length === h2.a.length, 'оба видят одних и тех же зверей');
  assert.ok(h1.tr.length > 50, 'вошедший получает следы долины');
  for (const row of h1.a) {
    assert.equal(row.length, 10);
    assert.ok(ANIMALS[row[1]]);
  }
  // следы досылаются по частям и без повторов
  await a.wait('herd', (m) => m.tr.length > 0 && m !== h1);
  const seen = new Set();
  for (const m of a.got.filter((x) => x.t === 'herd')) for (const t of m.tr) {
    assert.ok(!seen.has(t.i), 'след не приходит дважды');
    seen.add(t.i);
  }
  // стреляет Финч: попадание в шею из магнума кладёт маралуху на месте
  const herd = srv.rooms.get(ja.code).herd;
  const doe = herd.list.find((x) => x.sp === 'maralka' && !x.gone);
  a.send({ t: 'st', s: st(doe.x + 60, doe.z) });
  await new Promise((r) => setTimeout(r, 150));
  a.send({ t: 'hunt', a: 'shot' });
  a.send({ t: 'hunt', a: 'hit', id: doe.id, zone: 'neck', dist: 60, rifle: 'rifle1' });
  const hit = await b.wait('herd', (m) => m.ev.some((e) => e.t === 'hit' && e.id === doe.id));
  assert.equal(hit.ev.find((e) => e.t === 'hit').by, ja.id);
  await b.wait('herd', (m) => m.ev.some((e) => e.t === 'die' && e.id === doe.id), 6000);
  assert.ok(b.got.some((m) => m.t === 'herd' && m.ev.some((e) => e.t === 'flee')), 'стадо сорвалось от выстрела');
  // издали трофей не взять; чужой — первую минуту тоже
  a.send({ t: 'hunt', a: 'take', id: doe.id });
  assert.equal((await a.wait('took')).tr, null);
  b.send({ t: 'st', s: st(doe.x + 1, doe.z + 1) });
  await new Promise((r) => setTimeout(r, 150));
  b.send({ t: 'hunt', a: 'take', id: doe.id });
  assert.equal((await b.wait('took')).tr, null, 'первую минуту трофей — за стрелком');
  a.got.length = 0;
  a.send({ t: 'st', s: st(doe.x + 1, doe.z) });
  await new Promise((r) => setTimeout(r, 150));
  a.send({ t: 'hunt', a: 'take', id: doe.id });
  const took = await a.wait('took');
  assert.equal(took.tr.sp, 'maralka');
  assert.equal(took.tr.zone, 'neck');
  assert.equal(took.tr.by, 'Финч');
  assert.equal(took.tr.killer, ja.id);
  assert.ok(took.tr.clean && took.tr.w > 100);
  await b.wait('herd', (m) => m.ev.some((e) => e.t === 'gone' && e.id === doe.id));
  // манок слышат быки
  a.send({ t: 'hunt', a: 'call' });
  // чужие команды и мусор сервер переживает
  a.send({ t: 'hunt', a: 'hit', id: 'x', zone: 'tail', dist: -5 });
  a.send({ t: 'hunt', a: 'boom' });
  a.send({ t: 'nonsense' });
  assert.equal((await a.wait('error')).code, 'UNKNOWN');
  assert.ok(jb.id !== ja.id);
  await Promise.all([a.close(), b.close()]);
  srv.close();
});

test('отряд: роли, загон, заказ егеря и рекорды долины', async () => {
  // часы сервера идут как обычно, но их можно перевести вперёд (clock.off)
  const clock = { off: 0, get t() { return Date.now() + this.off; } };
  const srv = createServer({ log: () => {}, now: () => clock.t });
  await new Promise((r) => srv.server.listen(0, r));
  const port = srv.server.address().port;
  const a = client(port), b = client(port);
  await Promise.all([a.open(), b.open()]);
  try {
    await squad(srv, port, a, b, clock);
  } finally {
    a.ws.terminate();
    b.ws.terminate();
    srv.close();
  }
});
async function squad(srv, port, a, b, clock) {
  a.send({ t: 'create', card: { name: 'Финч', rifle: 'rifle5', role: 'stand' } });
  const ja = await a.wait('joined');
  b.send({ t: 'join', code: ja.code, card: { name: 'Мосс', role: 'boss' } });
  await b.wait('joined');
  // роль — на карточке; чужая роль не проходит
  b.send({ t: 'card', card: { name: 'Мосс', role: 'drive' } });
  assert.equal((await a.wait('card')).card.role, 'drive');
  const room = srv.rooms.get(ja.code);
  assert.equal(room.players.get(ja.id).card.role, 'stand');
  a.send({ t: 'mode', m: 'world' });
  b.send({ t: 'mode', m: 'world' });
  a.send({ t: 'st', s: st(-166, 141) });
  b.send({ t: 'st', s: st(-160, 145) });
  await a.wait('herd');
  // через 20 секунд после того, как отряд вышел в долину, егерь даёт заказ
  clock.off += 21000;
  const o = await a.wait('order', (m) => m.fresh);
  assert.ok(o.o.k && o.o.n >= 1 && o.o.left > 0 && o.o.coins > 0);
  await b.wait('order');
  // загонщик стучит: все в комнате слышат загон (второй стук подряд сервер не пускает)
  b.send({ t: 'hunt', a: 'drive' });
  b.send({ t: 'hunt', a: 'drive' });
  await a.wait('herd', (m) => m.ev.some((e) => e.t === 'drive'));
  await new Promise((r) => setTimeout(r, 400));
  const drives = a.got.filter((m) => m.t === 'herd').flatMap((m) => m.ev).filter((e) => e.t === 'drive');
  assert.equal(drives.length, 1);
  // заказ на килограммы: трофей Финча его закрывает, обоим — «выполнено», в рекорды — первое место
  room.order = { id: 99, k: 'kg', n: 50, c: 0, coins: 200, xp: 100, min: 20, until: clock.t + 600000 };
  const doe = room.herd.list.find((x) => x.sp === 'maralka' && !x.gone);
  a.send({ t: 'st', s: st(doe.x + 60, doe.z) });
  await new Promise((r) => setTimeout(r, 150));
  a.send({ t: 'hunt', a: 'hit', id: doe.id, zone: 'neck', dist: 60, rifle: 'rifle1' });
  await a.wait('herd', (m) => m.ev.some((e) => e.t === 'die' && e.id === doe.id), 6000);
  a.send({ t: 'st', s: st(doe.x + 1, doe.z) });
  await new Promise((r) => setTimeout(r, 150));
  a.send({ t: 'hunt', a: 'take', id: doe.id });
  assert.equal((await a.wait('took')).tr.sp, 'maralka');
  const done = await b.wait('order', (m) => m.o.id === 99 && m.o.done);
  assert.equal(done.o.coins, 200);
  const rec = await b.wait('record');
  assert.equal(rec.sp, 'maralka');
  assert.equal(rec.place, 1);
  // рекорды по HTTP: прислать свои лучшие и получить таблицу; невозможное отсеивается
  const post = await fetch(`http://127.0.0.1:${port}/records`, { method: 'POST', body: JSON.stringify({ name: 'Кай', list: [{ sp: 'bear', w: 300, score: 70, medal: 2 }, { sp: 'bear', w: 9999, score: 99 }, { sp: 'zzz', w: 1, score: 1 }] }) });
  const j = await post.json();
  assert.equal(j.list.bear.length, 1);
  assert.equal(j.list.bear[0].name, 'Кай');
  assert.equal(j.list.maralka[0].name, 'Финч');
  const get = await (await fetch(`http://127.0.0.1:${port}/records`)).json();
  assert.deepEqual(get.list, j.list);
  // время вышло — заказ сорван, новый — через минуту
  room.order = { id: 100, k: 'sp', sp: 'bear', n: 1, c: 0, coins: 500, xp: 300, min: 30, until: clock.t + 1000 };
  clock.off += 2000;
  assert.ok((await a.wait('order', (m) => m.o.id === 100 && m.o.fail)));
  assert.equal(room.order, null);
}
