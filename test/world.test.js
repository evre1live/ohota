import test from 'node:test';
import assert from 'node:assert/strict';
import { groundH, canStand, standY, deckAt, PLACES, SPAWNS, HAUNTS, HERDS, BRIDGE, DECK_Y, TOWER, CORDON, MEADOW, LAKE, FORD, riverD, valleyD, placeAt, BOUNDS } from '../shared/ridge.js';
import { findPath, walkable } from '../shared/herd.js';
import { ANIMAL_BY_ID } from '../shared/data.js';

test('долина: кордон, мост и брод на месте', () => {
  for (const [x, z] of SPAWNS) assert.ok(canStand(x, z), `у кордона можно стоять: ${x},${z}`);
  assert.ok(Math.abs(groundH(CORDON.x, CORDON.z) - CORDON.y) < 0.3, 'двор кордона ровный');
  // мост: настил над водой
  const bx = (BRIDGE.x0 + BRIDGE.x1) / 2, bz = (BRIDGE.z0 + BRIDGE.z1) / 2;
  assert.ok(deckAt(bx, bz));
  assert.equal(standY(bx, bz), DECK_Y);
  assert.ok(groundH(bx, bz) < 0, 'под мостом река');
  assert.ok(canStand(bx, bz));
  // брод: мелко, можно перейти; выше по течению — глубоко
  assert.ok(groundH(FORD.x, FORD.z) > -0.62 && groundH(FORD.x, FORD.z) < 0.2);
  assert.ok(canStand(FORD.x, FORD.z));
  // озеро глубокое, в середину не зайти
  assert.ok(groundH(LAKE.x, LAKE.z) < -2 && !canStand(LAKE.x, LAKE.z));
  // вышка стоит на скале, падь ровная
  assert.ok(groundH(TOWER.x, TOWER.z) > 20);
  assert.ok(Math.abs(groundH(MEADOW.x, MEADOW.z) - groundH(MEADOW.x + 20, MEADOW.z + 10)) < 2.5);
  // за кряж не уйти
  assert.ok(!canStand(BOUNDS.x0 + 5, 0) && !canStand(0, BOUNDS.z1 - 5));
  assert.ok(valleyD(0, 0) < 0 && valleyD(400, 0) > 0);
  assert.ok(riverD(BRIDGE.x0 + 14, bz) < 8);
});

test('долина: от кордона можно дойти до каждого места', () => {
  // обход по сетке в два метра теми же правилами, по которым ходит охотник (canStand)
  const C = 2, N = 320;
  const seen = new Uint8Array(N * N);
  const id = (x, z) => Math.round((z + 320) / C) * N + Math.round((x + 320) / C);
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
  assert.ok(queue.length * C * C > 150000, `долина большая: ${(queue.length * C * C / 10000).toFixed(1)} га`);
  for (const pl of PLACES) {
    assert.equal(placeAt(pl.x, pl.z).id, pl.id);
    // до самого места или до берега рядом с ним (озеро и водопад — вода)
    let ok = false;
    for (let dx = -24; dx <= 24 && !ok; dx += C) for (let dz = -24; dz <= 24 && !ok; dz += C) ok = !!seen[id(Math.round(pl.x / C) * C + dx, Math.round(pl.z / C) * C + dz)];
    assert.ok(ok, `до места «${pl.name}» можно дойти от кордона`);
  }
  // оба берега реки связаны: и мост, и брод проходимы
  assert.ok(seen[id(120, 30)] && seen[id(-110, -50)]);
  // звери тоже находят дорогу с берега на берег
  assert.ok(findPath(sx, sz, 120, 28));
});

test('звери: места и распорядок', () => {
  for (const [k, [x, z, r]] of Object.entries(HAUNTS)) {
    assert.ok(walkable(x, z), `место «${k}» проходимо`);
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
      assert.ok(['graze', 'drink', 'rest', 'roam'].includes(act));
    }
  }
  // стадо переходит реку бродом или по мосту: путь с пади на восточный берег есть
  const p = findPath(HAUNTS.meadowC[0], HAUNTS.meadowC[1], HAUNTS.gladeE[0], HAUNTS.gladeE[1]);
  assert.ok(p && p.length > 5);
  for (const [x, z] of p) assert.ok(groundH(x, z) > -0.75, 'путь не идёт по глубокой воде');
});
