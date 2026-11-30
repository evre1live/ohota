import test from 'node:test';
import assert from 'node:assert/strict';
import { newTuner, tuneStep, TARGET_MS, BAD_K, UP_WORK_MS, longShare, scaleFor } from '../client/perf.js';

test('автоподбор: цель — 60 кадров в секунду', () => {
  assert.ok(TARGET_MS < 17.5 && TARGET_MS * BAD_K < 19.5, 'ход в 50 кадров в секунду уже считается плохим');
  assert.ok(UP_WORK_MS < 14, 'разрешение поднимаем только с запасом до 16,7 мс');
  // 50 кадров в секунду (20 мс): через два окна — разрешение вниз
  const st = newTuner();
  const q = { scale: 1, floor: 0.62, canDrop: false, drs: true, refl: 0, jit: 0 };
  assert.equal(tuneStep(st, 20, q), null);
  const out = tuneStep(st, 20, q);
  assert.ok(out && out.scale < 1 && out.scale >= 0.75, JSON.stringify(out));
  // ровные 60 — ничего не трогаем, пока разрешение полное
  const st2 = newTuner();
  for (let i = 0; i < 40; i++) assert.equal(tuneStep(st2, 16.7, q), null);
  // отражения дешевеют раньше разрешения
  const st3 = newTuner();
  tuneStep(st3, 21, { ...q, refl: 2 });
  assert.deepEqual(tuneStep(st3, 21, { ...q, refl: 2 }), { refl: 1 });
  // на нижней границе разрешения и без права менять ступень — оставляем как есть
  const st4 = newTuner();
  for (let i = 0; i < 6; i++) assert.equal(tuneStep(st4, 25, { ...q, scale: 0.62 }), null);
});

test('автоподбор: неровный ход считается по долгим кадрам, разрешение — по цене кадра', () => {
  const even = new Array(30).fill(16.7);
  assert.equal(longShare(even), 0);
  const jerky = even.slice();
  for (const i of [3, 11, 19, 27]) jerky[i] = 33.4;
  assert.ok(longShare(jerky) > 0.085);
  assert.equal(scaleFor(10, 'high'), 1);
  assert.ok(scaleFor(16, 'high') < 0.9 && scaleFor(16, 'high') >= 0.62);
});
