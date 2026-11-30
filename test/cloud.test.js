// Сохранение на сервере: общие правила и запросы к базе (настоящий Postgres в памяти — PGlite)
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { createServer } from '../server/index.js';
import { createStore } from '../server/store.js';
import { cleanCode, showCode, makeCode, saveSummary, hasProgress, markOf, CODE_ALPHABET } from '../shared/cloud.js';
import { newProfile, recordKill, makeTrophy } from '../shared/logic.js';

const code = () => makeCode((n) => crypto.randomBytes(n));
function hunter(name, kills = []) {
  const p = newProfile();
  p.name = name;
  for (const [sp, w] of kills) recordKill(p, makeTrophy({ sp, w, q: 0.5 }, { zone: 'heart', dist: 80, clean: true }, name));
  return p;
}

test('код сохранения: вид, разбор, случайность', () => {
  const c = code();
  assert.equal(c.length, 16);
  assert.ok([...c].every((ch) => CODE_ALPHABET.includes(ch)));
  assert.notEqual(c, code());
  assert.match(showCode(c), /^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  assert.equal(cleanCode(showCode(c).toLowerCase()), c);
  assert.equal(cleanCode(c.slice(1)), '');
  assert.equal(cleanCode('0' + c.slice(1)), '');
  assert.equal(cleanCode(null), '');
});

test('сводка сохранения: только правдоподобное', () => {
  const p = hunter('  Аня<b>\u0007  ', [['maral', 300], ['maral', 320], ['roe', 30], ['king', 400]]);
  const s = saveSummary(p);
  assert.equal(s.name, 'Аняb');
  assert.equal(s.species, 3);
  assert.equal(s.caught, 4);
  assert.equal(s.legends, 1);
  assert.ok(s.xp > 0 && s.lvl >= 1 && hasProgress(s));
  assert.deepEqual(s.records.find((r) => r.sp === 'maral'), { sp: 'maral', w: 320, n: 2 });
  assert.ok(!hasProgress(saveSummary(newProfile())));
  // зверь тяжелее, чем бывает у вида, и неизвестный вид в сводку не идут
  const bad = hunter('Жулик');
  bad.journal = { maral: { n: 1, best: 9999 }, dragon: { n: 5, best: 10 } };
  assert.equal(saveSummary(bad).species, 0);
  // отметка прогресса меняется от игры, а не от смены снаряжения в руках
  const m = markOf(p);
  p.equip.rifle = 'rifle1';
  assert.equal(markOf(p), m);
  p.coins += 5;
  assert.notEqual(markOf(p), m);
});

test('сервер: сохранить, загрузить по коду, расхождение, стереть', async () => {
  const db = new PGlite();
  const store = createStore((t, p) => db.query(t, p));
  await store.init();
  const srv = createServer({ store, log: () => {} });
  await new Promise((r) => srv.server.listen(0, r));
  const base = `http://127.0.0.1:${srv.server.address().port}`;
  const post = (path, body) => fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then(async (r) => ({ status: r.status, ...(await r.json()) }));
  assert.deepEqual(await fetch(base + '/api/status').then((r) => r.json()), { ok: true, db: true });
  const c = code();
  assert.equal((await post('/api/load', { code: c })).status, 404);
  const p = hunter('Финч', [['maral', 300]]);
  const s1 = await post('/api/save', { code: c, base: 0, at: 1000, save: p });
  assert.ok(s1.ok && s1.rev >= 1);
  const l1 = await post('/api/load', { code: showCode(c).toLowerCase() });
  assert.equal(l1.save.name, 'Финч');
  assert.equal(l1.sum.caught, 1);
  assert.equal(l1.rev, s1.rev);
  // второе устройство пишет со старой отметкой — расхождение; с новой — проходит
  p.coins += 100;
  const clash = await post('/api/save', { code: c, base: 0, at: 2000, save: p });
  assert.equal(clash.status, 409);
  const s2 = await post('/api/save', { code: c, base: s1.rev, at: 2000, save: p });
  assert.ok(s2.ok && s2.rev > s1.rev);
  // мусор не принимается
  assert.equal((await post('/api/save', { code: 'короткий', base: 0, save: p })).status, 400);
  assert.notEqual((await post('/api/save', { code: c, base: s2.rev, save: 'не сохранение' })).status, 200);
  const f = await post('/api/forget', { code: c });
  assert.ok(f.ok && f.gone);
  assert.equal((await post('/api/load', { code: c })).status, 404);
  srv.close();
  await db.close();
});
