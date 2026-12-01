import test from 'node:test';
import assert from 'node:assert/strict';
import { newTuner, tuneStep, TARGET_MS, BAD_K, UP_WORK_MS, MEH_N, JIT_OK, JIT_BAD, longShare, scaleFor, pickQuality } from '../client/perf.js';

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

test('автоподбор: «почти ровно» секунды подряд — тоже рывки, а случайный долгий кадр — нет', () => {
  const q = { scale: 0.87, floor: 0.62, canDrop: true, drs: true, refl: 1, jit: 0 };
  // два пропущенных кадра из тридцати в каждом окне: по отдельности не «плохо»
  const two = new Array(30).fill(16.7);
  two[7] = two[21] = 33.4;
  const jit = longShare(two);
  const avg = two.reduce((a, b) => a + b, 0) / two.length;
  assert.ok(jit > JIT_OK && jit <= JIT_BAD && avg < TARGET_MS * BAD_K, `окно между «ровно» и «плохо»: ${jit.toFixed(3)}, ${avg.toFixed(1)} мс`);
  const st = newTuner(0.87);
  let out = null, n = 0;
  while (!out && n < 40) (out = tuneStep(st, avg, { ...q, jit })), n++;
  assert.deepEqual(out, { refl: 0 }, 'сначала дешевеют отражения');
  assert.equal(n, MEH_N, 'через MEH_N окон (четыре секунды), не раньше');
  // без отражений — следом разрешение, а ступень качества из-за такого хода не трогаем
  const st2 = newTuner(0.87);
  out = null;
  for (let i = 0; i < 40 && !out; i++) out = tuneStep(st2, avg, { ...q, refl: 0, jit });
  assert.ok(out && out.scale < 0.87 && !out.drop, JSON.stringify(out));
  const st3 = newTuner(0.62);
  for (let i = 0; i < 60; i++) assert.equal(tuneStep(st3, avg, { ...q, scale: 0.62, refl: 0, jit }), null, 'на нижней границе — оставляем');
  // один долгий кадр из тридцати раз в несколько секунд — случайность: ничего не меняем
  const one = new Array(30).fill(16.7);
  one[5] = 33.4;
  const st4 = newTuner(0.87);
  for (let i = 0; i < 200; i++) {
    const w = i % 5 === 0 ? one : new Array(30).fill(16.7);
    assert.equal(tuneStep(st4, w.reduce((a, b) => a + b, 0) / 30, { ...q, jit: longShare(w) }), null);
  }
  // чередование «почти ровно» и «ровно» не накапливается: ровное окно снимает два
  const st5 = newTuner(0.87);
  for (let i = 0; i < 200; i++) assert.equal(tuneStep(st5, i % 2 ? avg : 16.7, { ...q, jit: i % 2 ? jit : 0 }), null);
});

test('автоподбор: выше замеренного при загрузке разрешение не поднимается', () => {
  const q = { scale: 0.87, floor: 0.62, canDrop: true, drs: true, refl: 1, jit: 0 };
  // замер дал 0,87 — сколько бы ни шло ровно, выше не предлагаем
  const st = newTuner(0.87);
  for (let i = 0; i < 400; i++) assert.equal(tuneStep(st, 15, q), null);
  // просело — опустили; полегчало — возвращаем, но только до 0,87
  const st2 = newTuner(0.87);
  let scale = 0.87, refl = 0;
  for (let i = 0; i < 6; i++) {
    const out = tuneStep(st2, 21, { ...q, scale, refl });
    if (out && out.scale) scale = out.scale;
  }
  assert.ok(scale < 0.8, 'разрешение опущено: ' + scale);
  for (let i = 0; i < 2000; i++) {
    const out = tuneStep(st2, 15, { ...q, scale, refl });
    if (out && out.scale) scale = out.scale;
  }
  assert.ok(scale > 0.8 && scale <= 0.87, 'вернулось, но не выше потолка: ' + scale);
  // без замера (качество выбрано вручную) потолка нет
  const st3 = newTuner();
  let s3 = 0.7;
  for (let i = 0; i < 2000; i++) {
    const out = tuneStep(st3, 15, { ...q, scale: s3, refl: 0 });
    if (out && out.scale) s3 = out.scale;
  }
  assert.equal(s3, 1);
});

// замер по сценарию: что вернёт cost(tier, refl) при первом, втором… вызове
const scripted = (table) => {
  const calls = [];
  const seen = {};
  const cost = async (tier, r) => {
    const key = tier + (tier === 'high' ? r : '');
    const list = table[key];
    const i = (seen[key] = (seen[key] ?? -1) + 1);
    calls.push(key);
    return list[Math.min(i, list.length - 1)];
  };
  return { cost, calls };
};

test('подбор при загрузке: один неудачный замер не уводит на ступень ниже', async () => {
  // обычная загрузка на M4: «высокое» с полными отражениями укладывается с первого замера
  let s = scripted({ high2: [15.9] });
  let res = await pickQuality({ start: { tier: 'high' }, top: 'high', refl: 2, cost: s.cost });
  assert.deepEqual([res.tier, res.refl, res.ms], ['high', 2, 15.9]);
  assert.deepEqual(s.calls, ['high2']);
  // та самая загрузка с помехой: 17,3 → 26,7 → 24,4 (лёгкое дороже тяжёлого); на повторе помеха ушла
  s = scripted({ high2: [17.3, 15.9], high1: [26.7], high0: [24.4], medium: [10] });
  res = await pickQuality({ start: { tier: 'high' }, top: 'high', refl: 2, cost: s.cost });
  assert.deepEqual([res.tier, res.refl, res.ms], ['high', 2, 15.9], JSON.stringify(res.log));
  assert.ok(!s.calls.includes('medium'), 'до «среднего» дело не дошло');
  assert.ok(res.log.some((l) => /повтор/.test(l[0])), 'повтор виден в журнале подбора');
  // помеха не ушла и на повторе, но лёгкий вариант не может быть дороже тяжёлого: остаёмся на «высоком» без отражений
  s = scripted({ high2: [17.3, 17.4], high1: [26.7, 25], high0: [24.4, 23], medium: [10] });
  res = await pickQuality({ start: { tier: 'high' }, top: 'high', refl: 2, cost: s.cost });
  assert.deepEqual([res.tier, res.refl, res.ms], ['high', 0, 17.3], JSON.stringify(res.log));
  // отражения в четверть укладываются честно, без помех — повтор не нужен
  s = scripted({ high2: [17.5], high1: [15.5] });
  res = await pickQuality({ start: { tier: 'high' }, top: 'high', refl: 2, cost: s.cost });
  assert.deepEqual([res.tier, res.refl, s.calls.length], ['high', 1, 2]);
});

test('подбор при загрузке: слабая машина уходит на ступень ниже, но только после второго мнения', async () => {
  const s = scripted({ high2: [31, 30], high1: [29, 29], high0: [27, 28], medium: [14], low: [9] });
  const res = await pickQuality({ start: { tier: 'high' }, top: 'high', refl: 2, cost: s.cost });
  assert.equal(res.tier, 'medium');
  assert.equal(s.calls.filter((k) => k.startsWith('high')).length, 6, 'лестница «высокого» пройдена дважды: ' + s.calls.join(' '));
  // в прошлый раз подобрано «среднее», запаса нет — «высокое» даже не пробуем
  const s2 = scripted({ medium: [14] });
  const res2 = await pickQuality({ start: { tier: 'medium' }, top: 'high', refl: 2, cost: s2.cost });
  assert.deepEqual([res2.tier, s2.calls.join(' ')], ['medium', 'medium']);
  // запас большой — пробуем «высокое» и берём его
  const s3 = scripted({ medium: [6], high2: [14] });
  const res3 = await pickQuality({ start: { tier: 'medium' }, top: 'high', refl: 2, cost: s3.cost });
  assert.deepEqual([res3.tier, res3.refl], ['high', 2]);
});

test('подъём ступени на ходу: минута с большим запасом — ступень выше, попытка одна', async () => {
  const { newRiser, riseStep, RISE_N, UP_MS } = await import('../client/perf.js');
  const st = newRiser();
  // мало замеров — рано
  for (let i = 0; i < RISE_N - 1; i++) assert.equal(riseStep(st, 5, 'medium'), null);
  assert.equal(riseStep(st, 5, 'medium'), 'high');
  // на «среднем» второй раз за заход не пробуем, даже с тем же запасом
  for (let i = 0; i < RISE_N * 2; i++) assert.equal(riseStep(st, 5, 'medium'), null);
  // с «низкого» — своя попытка
  let got = null;
  for (let i = 0; i < RISE_N; i++) got = riseStep(st, 4, 'low') || got;
  assert.equal(got, 'medium');
  // запаса нет (тяжёлые кадры дороже порога) — не поднимаемся
  const st2 = newRiser();
  for (let i = 0; i < RISE_N * 2; i++) assert.equal(riseStep(st2, i % 4 === 0 ? 6 : UP_MS.medium + 1, 'medium'), null);
  // выше потолка не идём, и с верхней ступени — некуда
  const st3 = newRiser();
  for (let i = 0; i < RISE_N * 2; i++) assert.equal(riseStep(st3, 3, 'medium', 'medium'), null);
  for (let i = 0; i < RISE_N * 2; i++) assert.equal(riseStep(st3, 3, 'high'), null);
});
