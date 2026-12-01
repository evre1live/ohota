import test from 'node:test';
import assert from 'node:assert/strict';
import {
  groundH, canStand, canWalk, PLACES, SPAWNS, HAUNTS, HERDS, CORDON, LAKE, FORD, SPRING, ICE_Y, STOLBY, TOWER, RIVER, iceK, placeAt, valleyD, BOUNDS
} from '../shared/taiga.js';
import { Herd, findPath, walkable, navOf } from '../shared/herd.js';
import { ANIMAL_BY_ID } from '../shared/data.js';
import { weatherAt } from '../shared/logic.js';
import { locOf } from '../shared/locations.js';

const N = navOf('taiga');

test('падь: зимовье, лёд и полынья', () => {
  for (const [x, z] of SPAWNS) assert.ok(canWalk(x, z), `у зимовья можно стоять: ${x},${z}`);
  assert.ok(Math.abs(groundH(CORDON.x, CORDON.z) - CORDON.y) < 0.3, 'двор зимовья ровный');
  // лёд на реке и озере ровный и держит
  for (const [x, z] of [[FORD.x, FORD.z], [LAKE.x, LAKE.z], RIVER[40], RIVER[70]]) {
    assert.ok(Math.abs(groundH(x, z) - ICE_Y) < 0.05, `лёд в ${x | 0},${z | 0}`);
    assert.ok(iceK(x, z) > 0.9 && canStand(x, z), 'по льду ходят');
  }
  // у Тёплого ключа — полынья: ни зверю, ни охотнику туда нельзя
  assert.ok(groundH(SPRING.x, SPRING.z) < -1 && !canWalk(SPRING.x, SPRING.z));
  assert.ok(iceK(SPRING.x, SPRING.z) < 0.1, 'над полыньёй льда нет');
  // столбы — преграда; лабаз стоит на ровном
  for (const [x, z] of STOLBY) assert.ok(!canWalk(x, z), 'сквозь столб не пройти');
  assert.ok(Math.abs(groundH(TOWER.x, TOWER.z) - TOWER.y) < 0.6);
  assert.ok(!canStand(BOUNDS.x0 + 5, 0) && valleyD(0, 0) < 0);
});

test('падь: от зимовья можно дойти до каждого места', () => {
  const C = 2, M = 320;
  const seen = new Uint8Array(M * M);
  const id = (x, z) => Math.round((z + 320) / C) * M + Math.round((x + 320) / C);
  const [sx, sz] = SPAWNS[0];
  const queue = [[Math.round(sx / C) * C, Math.round(sz / C) * C]];
  seen[id(queue[0][0], queue[0][1])] = 1;
  for (let i = 0; i < queue.length; i++) {
    const [x, z] = queue[i];
    for (const [dx, dz] of [[C, 0], [-C, 0], [0, C], [0, -C]]) {
      const nx = x + dx, nz = z + dz;
      if (Math.abs(nx) > 310 || Math.abs(nz) > 310 || seen[id(nx, nz)] || !canStand(nx, nz)) continue;
      seen[id(nx, nz)] = 1;
      queue.push([nx, nz]);
    }
  }
  assert.ok(queue.length * C * C > 150000, `падь большая: ${((queue.length * C * C) / 10000).toFixed(1)} га`);
  for (const pl of PLACES) {
    assert.equal(placeAt(pl.x, pl.z).id, pl.id);
    let ok = false;
    for (let dx = -24; dx <= 24 && !ok; dx += C) for (let dz = -24; dz <= 24 && !ok; dz += C) ok = !!seen[id(Math.round(pl.x / C) * C + dx, Math.round(pl.z / C) * C + dz)];
    assert.ok(ok, `до места «${pl.name}» можно дойти от зимовья`);
  }
});

test('падь: звери, места и распорядок', () => {
  for (const [k, [x, z, r]] of Object.entries(HAUNTS)) {
    assert.ok(walkable(x, z, N), `место «${k}» проходимо`);
    assert.ok(r > 3);
  }
  const ids = new Set();
  for (const h of HERDS) {
    assert.ok(!ids.has(h.id));
    ids.add(h.id);
    for (const sp of h.list) assert.ok(ANIMAL_BY_ID[sp], sp);
    let prev = -1;
    for (const [hour, haunt, act] of h.day) {
      assert.ok(hour > prev && hour < 24, `${h.id}: часы по порядку`);
      prev = hour;
      assert.ok(HAUNTS[haunt], `${h.id}: место ${haunt}`);
      assert.ok(['graze', 'drink', 'rest', 'roam'].includes(act), `${h.id}: занятие ${act}`);
    }
  }
  // лоси переходят реку по льду: путь с ерника на солонец есть
  const p = findPath(HAUNTS.meadowC[0], HAUNTS.meadowC[1], HAUNTS.lick[0], HAUNTS.lick[1], 0, N);
  assert.ok(p && p.length > 5);
  // стадо пади: лоси и рысь на месте, все на проходимой земле
  const h = new Herd('taiga-1', 6.4, 'taiga');
  const sp = new Set(h.list.map((a) => a.sp));
  assert.ok(sp.has('moose') && sp.has('lynx') && !sp.has('maral'));
  for (const an of h.list) if (!an.gone) assert.ok(walkable(an.x, an.z, N), `${an.sp} стоит на проходимом месте`);
  for (let i = 0; i < 300; i++) h.step(0.5, 400 + i * 0.5, 7, [], h.wx, h.wind);
  for (const an of h.list) if (!an.gone) assert.ok(walkable(an.x, an.z, N), `${an.sp} не ушёл за край`);
});

test('падь: зимняя погода — без дождя, с метелью', () => {
  const odds = locOf('taiga').wx.odds;
  const kinds = new Set();
  for (let t = 0; t < 600 * 60; t += 300) kinds.add(weatherAt('taiga-wx', t, null, odds).kind);
  assert.ok(!kinds.has('rain'), 'зимой дождя нет');
  assert.ok(kinds.has('snow') || kinds.has('blizzard'));
});
