// Звуки охоты: выстрел с эхом по долине, затвор, манок и рёв марала, волчий вой, топот стада, шлепок пули, шаги.
// Каждый звук сначала пробует запись из дорожки охоты (public/audio/sfx-hunt.webm, собирается tools/sounds.mjs
// из tools/sounds-hunt.json), и только если записи нет — синтезирует: шум и тоны через фильтры. Имена записей:
//   есть — step_grass, step_stone, step_snow (шаги), hit_flesh (пуля в тушу; глуше и ниже — туша падает),
//          hit_ground, hit_tree, hit_stone (пуля в землю, ствол, камень);
//   ElevenLabs — shot, shot_tail (эхо), shot_far, bolt_open, bolt_close, round_in, dry_fire, bugle, bugle_king,
//          call_bugle, howl, hooves, growl, bark_deer (лай оленухи; у него синтеза нет);
//          и вторая партия: bear_growl, boar_grunt, boar_alarm, moose_grunt, branches (треск сучьев), lynx_hiss,
//          lek_click и lek_whet (ток глухаря), flush (взлёт), antler_clash, fox_bark, paws (бег на мягких лапах),
//          equip, rustle, drive_shout (крик загонщика), ice_sing, owl, raven, step_ice, step_water.
// Если дорожка ещё грузится или браузер её не прочёл, звучит синтез.
// Фон леса (утро, день, вечер) и шум реки — петли loop-forest_*.webm и loop-river.webm (audio.js, main.js).
// Добавляется к звуку игры (audio.js).
import { Audio2 } from './audio.js';

const rnd = (a, b) => a + Math.random() * (b - a);
const clamp1 = (x) => Math.max(-1, Math.min(1, x));
const A = Audio2.prototype;

/** Шум через фильтр с собственной огибающей: f0 → f1 за dur, пик через attack. */
A.nz = function (dest, { dur = 0.3, type = 'lowpass', f0 = 800, f1 = 200, q = 0.7, vol = 0.3, attack = 0.004, delay = 0, hold = 0 }) {
  const c = this.ctx;
  const t = c.currentTime + delay;
  const s = this.src();
  const f = c.createBiquadFilter();
  f.type = type;
  f.Q.value = q;
  f.frequency.setValueAtTime(f0, t);
  f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + attack);
  if (hold) g.gain.setValueAtTime(vol, t + attack + hold);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f);
  f.connect(g);
  g.connect(dest || this.sfx);
  s.start(t, Math.random());
  s.stop(t + dur + 0.05);
};
/** Голос: тон с изгибом высоты по точкам [[время, Гц], …] и громкости [[время, громкость], …]; через полосовой фильтр. */
A.voice = function (dest, { type = 'sawtooth', pitch, amp, vib = 0, vibHz = 6, band = 1200, q = 1.2, delay = 0, harm = 0 }) {
  const c = this.ctx;
  const t = c.currentTime + delay;
  const end = amp[amp.length - 1][0];
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  for (const [at, v] of amp) g.gain.linearRampToValueAtTime(Math.max(0.0001, v), t + at);
  const f = c.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = band;
  f.Q.value = q;
  const mk = (mul, lvl) => {
    const o = c.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(pitch[0][1] * mul, t);
    for (const [at, hz] of pitch) o.frequency.exponentialRampToValueAtTime(hz * mul, t + Math.max(0.001, at));
    if (vib) {
      const l = c.createOscillator();
      l.frequency.value = vibHz;
      const lg = c.createGain();
      lg.gain.value = vib * mul;
      l.connect(lg);
      lg.connect(o.frequency);
      l.start(t);
      l.stop(t + end + 0.1);
    }
    const og = c.createGain();
    og.gain.value = lvl;
    o.connect(og);
    og.connect(f);
    o.start(t);
    o.stop(t + end + 0.1);
  };
  mk(1, 1);
  if (harm) mk(2.01, harm);
  f.connect(g);
  g.connect(dest || this.sfx);
  // полоса идёт вслед за высотой голоса
  f.frequency.setValueAtTime(Math.max(300, pitch[0][1] * 1.6), t);
  for (const [at, hz] of pitch) f.frequency.exponentialRampToValueAtTime(Math.max(300, hz * 1.6), t + Math.max(0.001, at));
};

/** Выстрел: хлопок, низкий удар и долгое эхо по долине. r — карабин (чем мощнее — тем ниже и громче). */
A.shot = function (r) {
  if (!this.ctx) return;
  const p = r ? r.power : 1;
  const out = this.via(1, 0, 0);
  this.duck(0.35, 1.4);
  // запись: калибр крупнее — ниже; эхо — своей записью, а нет её — синтезом
  if (this.one('shot', { vol: 1, rate: rnd(0.97, 1.03) / Math.pow(p, 0.25) })) {
    if (!this.one('shot_tail', { vol: 0.75, rate: rnd(0.96, 1.04), delay: 0.04 })) this.shotEcho(out);
    return;
  }
  this.nz(out, { dur: 0.11, type: 'highpass', f0: 1800, f1: 600, vol: 0.9, attack: 0.001 });
  this.nz(out, { dur: 0.32, type: 'lowpass', f0: 5200 / p, f1: 300, q: 0.4, vol: 0.85, attack: 0.002 });
  this.tone(150 / p, 0.26, 'sine', 0.7, 38, 0, out);
  this.tone(92 / p, 0.34, 'triangle', 0.4, 30, 0.01, out);
  this.shotEcho(out);
};
/** Эхо выстрела: горы возвращают его дважды и долго катят по долине. */
A.shotEcho = function (out) {
  this.nz(out, { dur: 1.9, type: 'lowpass', f0: 1500, f1: 160, q: 0.3, vol: 0.2, attack: 0.07, delay: 0.09 });
  this.nz(this.via(0.5, -0.6, 900), { dur: 1.5, type: 'bandpass', f0: 700, f1: 240, q: 0.5, vol: 0.32, attack: 0.05, delay: 0.42 });
  this.nz(this.via(0.42, 0.65, 700), { dur: 1.9, type: 'bandpass', f0: 520, f1: 180, q: 0.5, vol: 0.3, attack: 0.08, delay: 0.86 });
  this.nz(this.via(0.3, 0.1, 500), { dur: 2.2, type: 'lowpass', f0: 420, f1: 120, q: 0.4, vol: 0.3, attack: 0.2, delay: 1.3 });
};
/** Чужой выстрел: vol — насколько слышен, pan — с какой стороны, delay — когда долетит звук. */
A.shotFar = function (vol, pan, delay = 0) {
  if (!this.ctx || vol < 0.02) return;
  if (this.one('shot_far', { vol, pan, delay, lp: 600 + 5000 * vol * vol, rate: rnd(0.95, 1.05) })) return;
  const out = this.via(vol, pan, 600 + 5000 * vol * vol);
  this.nz(out, { dur: 0.3, type: 'lowpass', f0: 3000, f1: 250, q: 0.4, vol: 0.8, attack: 0.002, delay });
  this.tone(120, 0.3, 'sine', 0.5, 36, delay, out);
  this.nz(out, { dur: 2.0, type: 'lowpass', f0: 900, f1: 140, q: 0.3, vol: 0.3, attack: 0.1, delay: delay + 0.2 });
};
A.dry = function () {
  if (!this.ctx || this.one('dry_fire', { vol: 0.6 })) return;
  this.nz(null, { dur: 0.03, type: 'bandpass', f0: 3200, f1: 2200, q: 3, vol: 0.2, attack: 0.001 });
  this.tone(1800, 0.02, 'square', 0.03);
};
/** Затвор: рукоять вверх и назад. */
A.boltOpen = function () {
  if (!this.ctx || this.one('bolt_open', { vol: 0.7, rate: rnd(0.97, 1.03) })) return;
  this.nz(null, { dur: 0.045, type: 'bandpass', f0: 2600, f1: 1700, q: 4, vol: 0.34, attack: 0.001 });
  this.tone(2100, 0.03, 'square', 0.035);
  this.nz(null, { dur: 0.12, type: 'bandpass', f0: 1200, f1: 2400, q: 2.5, vol: 0.2, attack: 0.02, delay: 0.07 });
  this.nz(null, { dur: 0.04, type: 'bandpass', f0: 1900, f1: 1300, q: 4, vol: 0.3, attack: 0.001, delay: 0.19 });
};
/** Затвор: вперёд и рукоять вниз. */
A.boltClose = function () {
  if (!this.ctx || this.one('bolt_close', { vol: 0.75, rate: rnd(0.97, 1.03) })) return;
  this.nz(null, { dur: 0.11, type: 'bandpass', f0: 2300, f1: 1100, q: 2.5, vol: 0.2, attack: 0.02 });
  this.nz(null, { dur: 0.05, type: 'bandpass', f0: 2900, f1: 1800, q: 4, vol: 0.38, attack: 0.001, delay: 0.11 });
  this.tone(1500, 0.035, 'square', 0.04, null, 0.11);
  this.nz(null, { dur: 0.06, type: 'lowpass', f0: 500, f1: 200, q: 1, vol: 0.2, attack: 0.002, delay: 0.115 });
};
/** Патрон в магазин. */
A.round = function () {
  if (!this.ctx || this.one('round_in', { vol: 0.55, rate: rnd(0.95, 1.06) })) return;
  this.nz(null, { dur: 0.035, type: 'bandpass', f0: 3600, f1: 2400, q: 5, vol: 0.2, attack: 0.001 });
  this.tone(2900, 0.05, 'sine', 0.035, 2300);
  this.nz(null, { dur: 0.05, type: 'lowpass', f0: 700, f1: 300, q: 1, vol: 0.12, attack: 0.002, delay: 0.03 });
};
/** Сменили предмет в руках: шорох ремня и ткани. */
A.equip = function () {
  if (!this.ctx || this.one('equip', { vol: 0.55, rate: rnd(0.95, 1.06) })) return;
  this.nz(null, { dur: 0.16, type: 'bandpass', f0: 900, f1: 2200, q: 0.8, vol: 0.09, attack: 0.03 });
  this.nz(null, { dur: 0.05, type: 'bandpass', f0: 1700, f1: 1200, q: 3, vol: 0.1, attack: 0.002, delay: 0.13 });
};
/** Шорох: присели к следу, сняли рюкзак. */
A.rustle = function () {
  if (!this.ctx || this.one('rustle', { vol: 0.5, rate: rnd(0.9, 1.1) })) return;
  this.nz(null, { dur: 0.22, type: 'bandpass', f0: 1400, f1: 3200, q: 0.6, vol: 0.07, attack: 0.05 });
};
/** Пуля попала в зверя: глухой шлепок, слышен с опозданием. */
A.thump = function (vol, pan = 0, delay = 0) {
  if (!this.ctx) return;
  if (this.one('hit_flesh', { vol: Math.min(1, vol), rate: rnd(0.92, 1.06), delay, pan, lp: 700 + 3300 * vol })) return;
  const out = this.via(vol, pan, 1400);
  this.nz(out, { dur: 0.12, type: 'lowpass', f0: 900, f1: 180, q: 1, vol: 0.9, attack: 0.002, delay });
  this.tone(110, 0.12, 'sine', 0.55, 60, delay, out);
};
/** Зверь упал: глухой удар туши о землю. big — крупный зверь (ниже и громче). */
A.fall = function (vol, pan = 0, big = true) {
  if (!this.ctx || vol < 0.03) return;
  if (this.one('hit_flesh', { vol: vol * (big ? 0.95 : 0.6), rate: big ? rnd(0.55, 0.64) : rnd(0.76, 0.86), pan, lp: 450 + 1800 * vol })) return;
  this.nz(this.via(vol, pan, 600), { dur: 0.3, type: 'lowpass', f0: 400, f1: 90, q: 0.9, vol: 0.6, attack: 0.004 });
};
/** Пуля ушла в землю, камень, воду или дерево. */
A.impact = function (what, vol, delay = 0) {
  if (!this.ctx) return;
  const name = what === 'tree' ? 'hit_tree' : what === 'stone' ? 'hit_stone' : what === 'ground' ? 'hit_ground' : null;
  const side = rnd(-0.3, 0.3);
  if (name && this.one(name, { vol: vol * 0.75, rate: rnd(0.9, 1.1), delay, pan: side, lp: 1200 + 6000 * vol })) {
    // рикошет: от камня — часто, от земли — изредка
    if (what !== 'tree' && Math.random() < (what === 'stone' ? 0.5 : 0.18)) this.tone(rnd(2400, 3200), 0.5, 'sine', 0.05, 900, delay + 0.03, this.via(vol * 0.7, side, 0));
    return;
  }
  const out = this.via(vol * 0.7, rnd(-0.3, 0.3), 2600);
  if (what === 'tree') {
    this.nz(out, { dur: 0.07, type: 'bandpass', f0: 1500, f1: 700, q: 2, vol: 0.7, attack: 0.001, delay });
    this.tone(320, 0.08, 'triangle', 0.3, 180, delay, out);
  } else if (what === 'water') this.nz(out, { dur: 0.3, type: 'bandpass', f0: 2600, f1: 900, q: 0.8, vol: 0.5, attack: 0.01, delay });
  else {
    this.nz(out, { dur: 0.16, type: 'lowpass', f0: 1100, f1: 240, q: 0.8, vol: 0.7, attack: 0.002, delay });
    // рикошет: изредка пуля уходит с визгом
    if (Math.random() < 0.25) this.tone(rnd(2400, 3200), 0.5, 'sine', 0.05, 900, delay + 0.03, out);
  }
};
/**
 * Рёв марала на гону: высокий протяжный «свист», в конце — низкие хрипы. vol — насколько слышен, pan — сторона,
 * king — Царь-марал (ниже и дольше), dist — расстояние: издали голос глуше и приходит позже.
 */
A.bugle = function (vol, pan = 0, king = false, dist = 0) {
  if (!this.ctx || vol < 0.02) return;
  const k = king ? 0.78 : rnd(0.94, 1.08);
  const delay = Math.min(1.5, dist / 340);
  const lp = 900 + 6500 * vol * vol;
  if (king && this.one('bugle_king', { vol: Math.min(1, vol * 1.3), pan, delay, lp })) return;
  if (this.one('bugle', { vol: Math.min(1, vol * 1.3), pan, delay, lp, rate: king ? 0.82 : k })) return;
  const out = this.via(Math.min(1, vol * 1.3), pan, 900 + 6500 * vol * vol);
  const L = king ? 3.1 : 2.5;
  this.voice(out, {
    type: 'sawtooth', band: 1500, q: 1.6, harm: 0.35, vib: 14, vibHz: 5.5, delay,
    pitch: [[0, 260 * k], [0.35, 620 * k], [0.8, 1280 * k], [L * 0.62, 1420 * k], [L * 0.86, 1050 * k], [L, 520 * k]],
    amp: [[0.05, 0.05], [0.4, 0.2], [0.9, 0.34], [L * 0.7, 0.3], [L * 0.92, 0.16], [L, 0.0001]]
  });
  this.nz(out, { dur: L, type: 'bandpass', f0: 1800 * k, f1: 1400 * k, q: 3, vol: 0.05, attack: 0.5, delay });
  // хрипы после рёва
  for (let i = 0; i < (king ? 4 : 3); i++) {
    const at = delay + L + 0.12 + i * 0.3;
    this.voice(out, { type: 'sawtooth', band: 420, q: 1, delay: at, pitch: [[0, 190 * k], [0.16, 120 * k]], amp: [[0.02, 0.28], [0.1, 0.2], [0.2, 0.0001]] });
    this.nz(out, { dur: 0.2, type: 'lowpass', f0: 500, f1: 200, q: 1, vol: 0.12, attack: 0.02, delay: at });
  }
};
/** Манок в руках охотника: тот же голос, грубее и ближе. c — манок (чем лучше — тем чище). */
A.call = function (c) {
  if (!this.ctx) return;
  const clean = c ? c.charm : 0.5;
  const k = 0.9 + 0.1 * clean;
  this.duck(0.6, 2.4);
  if (this.one('call_bugle', { vol: 0.8, rate: k })) return;
  const out = this.via(0.8, 0, 0);
  this.voice(out, {
    type: 'sawtooth', band: 1300, q: 1.1 + clean, harm: 0.5 - 0.3 * clean, vib: 22 - 12 * clean, vibHz: 6.5,
    pitch: [[0, 240 * k], [0.4, 560 * k], [0.95, 1180 * k], [1.7, 1300 * k], [2.2, 900 * k], [2.5, 420 * k]],
    amp: [[0.06, 0.08], [0.5, 0.26], [1.0, 0.36], [1.9, 0.32], [2.3, 0.14], [2.55, 0.0001]]
  });
  this.nz(out, { dur: 2.5, type: 'bandpass', f0: 1500, f1: 1100, q: 1.5, vol: 0.1 - 0.05 * clean, attack: 0.3 });
  // эхо от склона
  this.voice(this.via(0.22, rnd(-0.7, 0.7), 1100), {
    type: 'triangle', band: 1000, q: 1, delay: 0.75,
    pitch: [[0, 240 * k], [0.4, 560 * k], [0.95, 1180 * k], [1.7, 1300 * k], [2.2, 900 * k], [2.5, 420 * k]],
    amp: [[0.06, 0.05], [1.0, 0.24], [1.9, 0.2], [2.55, 0.0001]]
  });
};
/** Волчий вой: вдалеке, долго, с завыванием. solo — один голос (иначе стая подхватывает своими голосами). */
A.howl = function (vol, pan = 0, solo = true) {
  if (!this.ctx || vol < 0.02) return;
  const k = rnd(0.88, 1.1);
  if (this.one('howl', { vol, pan, lp: 700 + 3000 * vol, rate: k })) {
    // второй волк подхватывает
    if (!solo && Math.random() < 0.6) this.one('howl', { vol: vol * 0.6, pan: clamp1(-pan * 0.5 + rnd(-0.3, 0.3)), lp: 900, rate: k * rnd(1.04, 1.12), delay: rnd(0.8, 1.6) });
    return;
  }
  const out = this.via(vol, pan, 700 + 3000 * vol);
  const L = rnd(2.8, 3.8);
  this.voice(out, {
    type: 'triangle', band: 700, q: 1.4, harm: 0.25, vib: 5, vibHz: 4.5,
    pitch: [[0, 300 * k], [0.5, 470 * k], [L * 0.6, 520 * k], [L * 0.85, 450 * k], [L, 330 * k]],
    amp: [[0.2, 0.12], [0.6, 0.34], [L * 0.7, 0.3], [L, 0.0001]]
  });
  // второй волк подхватывает
  if (!solo && Math.random() < 0.6) this.voice(this.via(vol * 0.6, -pan * 0.5 + rnd(-0.3, 0.3), 900), {
    type: 'triangle', band: 800, q: 1.4, vib: 6, vibHz: 5, delay: rnd(0.8, 1.6),
    pitch: [[0, 340 * k], [0.5, 560 * k], [2.2, 600 * k], [2.9, 380 * k]],
    amp: [[0.2, 0.1], [0.7, 0.28], [2.2, 0.24], [2.9, 0.0001]]
  });
};
/**
 * Ток глухаря: ph 0 — щелчки («тэк… тэк… тэк-тэк-тэктэк»), ph 1 — «точение» (сухое скирканье, dur секунд).
 * vol — насколько слышно, pan — сторона, delay — сколько идёт звук. Синтез: сухие щелчки и шорох в высоких.
 */
A.lek = function (ph, dur, vol, pan = 0, delay = 0) {
  if (!this.ctx || vol < 0.03) return;
  // запись: щелчки, переходящие в дробь и «хлопок»; «точение» — сухой скрежет
  if (this.one(ph === 0 ? 'lek_click' : 'lek_whet', { vol: Math.min(1, vol), pan, delay, lp: 1800 + 7000 * vol, rate: rnd(0.96, 1.04) })) return;
  const out = this.via(vol, pan, 1800 + 7000 * vol);
  if (ph === 0) {
    // щелчки: сначала редкие, к концу чаще — переходят в дробь
    let t = delay;
    for (let i = 0; i < 12; i++) {
      t += i < 4 ? rnd(0.6, 0.9) : i < 8 ? rnd(0.3, 0.45) : rnd(0.12, 0.2);
      if (t > delay + dur) break;
      this.nz(out, { dur: 0.025, type: 'bandpass', f0: 2300, f1: 1500, q: 6, vol: 0.55, attack: 0.001, delay: t });
      this.tone(1700, 0.018, 'square', 0.04, 1200, t, out);
    }
  } else {
    // «точение»: быстрые сухие шорохи, как нож о брусок
    for (let t = 0; t < dur; t += rnd(0.05, 0.075)) this.nz(out, { dur: 0.045, type: 'bandpass', f0: rnd(4200, 5600), f1: 3200, q: 2.5, vol: 0.22, attack: 0.004, delay: delay + t });
  }
};
/** Быки бьются рогами: сухой удар, второй — следом, и скрежет рогов. delay — звук идёт 340 м/с. */
A.clash = function (vol, pan = 0, delay = 0) {
  if (!this.ctx || vol < 0.03) return;
  const lp = 1100 + 6500 * vol * vol;
  if (this.one('antler_clash', { vol: Math.min(1, vol), rate: rnd(0.92, 1.06), pan, delay, lp })) return;
  if (!this.one('hit_tree', { vol: Math.min(1, vol * 0.95), rate: rnd(0.6, 0.76), pan, delay, lp })) {
    const out = this.via(vol, pan, lp);
    this.nz(out, { dur: 0.06, type: 'bandpass', f0: 1700, f1: 900, q: 2.5, vol: 0.8, attack: 0.001, delay });
    this.tone(260, 0.07, 'triangle', 0.35, 170, delay, out);
  }
  const out = this.via(vol * 0.6, pan, lp);
  const t2 = delay + rnd(0.08, 0.15);
  this.nz(out, { dur: 0.05, type: 'bandpass', f0: rnd(1900, 2400), f1: 1100, q: 3, vol: 0.55, attack: 0.001, delay: t2 });
  this.nz(out, { dur: rnd(0.25, 0.45), type: 'bandpass', f0: 2800, f1: 1500, q: 1.2, vol: 0.1, attack: 0.03, delay: t2 + 0.04 });
};
/**
 * Загонщик: стук палки по стволу (запись удара по дереву, по-разному высоко) и протяжный крик «ай-ай!».
 * mine — стучим сами: громко, по центру и без задержки.
 */
A.drive = function (vol, pan = 0, delay = 0, mine = false) {
  if (!this.ctx || vol < 0.03) return;
  const lp = 900 + 6500 * vol * vol;
  let t = delay;
  for (let i = 0; i < 5; i++) {
    if (!this.one('hit_tree', { vol: vol * (mine ? 0.55 : 0.8), rate: rnd(0.8, 1.25), pan: mine ? rnd(-0.15, 0.15) : pan, delay: t, lp })) {
      const out = this.via(vol * 0.6, pan, lp);
      this.nz(out, { dur: 0.06, type: 'bandpass', f0: 1400, f1: 700, q: 2, vol: 0.7, attack: 0.001, delay: t });
    }
    t += i === 1 ? 0.32 : rnd(0.16, 0.24);
  }
  // крик «эй! эй!» — записью; без неё — два гласных «а-ай» с подъёмом тона
  if (this.one('drive_shout', { vol: vol * (mine ? 0.5 : 0.8), pan: mine ? 0 : pan, delay: t + 0.1, lp, rate: rnd(0.94, 1.06) })) return;
  const out = this.via(vol * (mine ? 0.45 : 0.7), pan, lp);
  const k = rnd(0.9, 1.15);
  for (let j = 0; j < 2; j++) {
    const at = t + 0.12 + j * 0.62;
    this.voice(out, { type: 'sawtooth', band: 900, q: 2.2, harm: 0.3, vib: 8, vibHz: 6, delay: at, pitch: [[0, 260 * k], [0.12, 330 * k], [0.42, 300 * k]], amp: [[0.03, 0.22], [0.3, 0.2], [0.48, 0.0001]] });
    this.voice(out, { type: 'triangle', band: 2400, q: 3, delay: at, pitch: [[0, 780 * k], [0.12, 990 * k], [0.42, 900 * k]], amp: [[0.03, 0.06], [0.3, 0.05], [0.48, 0.0001]] });
  }
};
/** Медведь: низкий рык и фырканье (своя запись; без неё — волчий рык, замедленный) — встревожен или уходит. */
A.bear = function (vol, pan = 0, delay = 0) {
  if (!this.ctx || vol < 0.03) return;
  if (this.one('bear_growl', { vol: Math.min(1, vol * 1.1), rate: rnd(0.92, 1.05), pan, delay, lp: 500 + 3000 * vol })) return;
  if (this.one('growl', { vol: Math.min(1, vol * 1.1), rate: rnd(0.5, 0.58), pan, delay, lp: 500 + 2500 * vol })) return;
  this.voice(this.via(vol, pan, 600 + 1500 * vol), { type: 'sawtooth', band: 380, q: 0.9, vib: 24, vibHz: 20, delay, pitch: [[0, 95], [0.5, 80], [1.1, 60]], amp: [[0.05, 0.35], [0.8, 0.3], [1.1, 0.0001]] });
};
/**
 * Лось: глухое отрывистое «у-у» — тревожный хрип быка (запись лая оленухи на полторы октавы ниже, без верхов);
 * crash — уходя, ломится через подрост: треск сучьев.
 */
A.moose = function (vol, pan = 0, delay = 0, crash = false) {
  if (!this.ctx || vol < 0.03) return;
  if (!this.one('moose_grunt', { vol: Math.min(1, vol * 1.1), rate: rnd(0.94, 1.04), pan, delay, lp: 380 + 1400 * vol }) && !this.one('bark_deer', { vol: Math.min(1, vol * 1.15), rate: rnd(0.42, 0.5), pan, delay, lp: 380 + 900 * vol })) {
    this.voice(this.via(vol, pan, 500 + 1200 * vol), { type: 'sawtooth', band: 300, q: 1, vib: 18, vibHz: 16, delay, pitch: [[0, 120], [0.18, 92], [0.42, 70]], amp: [[0.03, 0.45], [0.3, 0.25], [0.45, 0.0001]] });
  }
  // треск сучьев (запись; без неё — удары по дереву выше и тише)
  if (crash) {
    for (let i = 0; i < 3; i++) {
      const o = { vol: vol * rnd(0.5, 0.8), rate: rnd(0.9, 1.15), pan: clamp1(pan + rnd(-0.15, 0.15)), delay: delay + 0.25 + i * rnd(0.3, 0.55), lp: 2600 };
      if (!this.one('branches', o)) this.one('hit_tree', { ...o, vol: vol * rnd(0.35, 0.6), rate: rnd(1.1, 1.5) });
    }
  }
};
/** Рысь: короткое шипение с рыком (рык волка выше и короче); вблизи слышно, как зверь уходит. */
A.lynx = function (vol, pan = 0, delay = 0) {
  if (!this.ctx || vol < 0.03) return;
  if (this.one('lynx_hiss', { vol: Math.min(1, vol), rate: rnd(0.95, 1.06), pan, delay, lp: 1800 + 5000 * vol })) return;
  const out = this.via(vol, pan, 1800 + 4000 * vol);
  this.nz(out, { dur: 0.42, type: 'bandpass', f0: 3600, f1: 2400, q: 0.8, vol: 0.32, attack: 0.02, delay });
  if (!this.one('growl', { vol: vol * 0.7, rate: rnd(1.45, 1.6), pan, delay: delay + 0.12, lp: 3800 })) {
    this.voice(out, { type: 'sawtooth', band: 900, q: 1.2, vib: 30, vibHz: 26, delay: delay + 0.12, pitch: [[0, 260], [0.3, 210]], amp: [[0.02, 0.3], [0.25, 0.18], [0.4, 0.0001]] });
  }
};
/**
 * Лёд «поёт»: на морозе озеро и река трескаются — звонкий нисходящий «пиу» (звук бежит по льду и приходит
 * сначала высоким), под ним глухой удар. Далеко и негромко; vol — сила, pan — сторона.
 */
A.iceSing = function (vol = 0.3, pan = 0, delay = 0) {
  if (!this.ctx) return;
  if (this.one('ice_sing', { vol: Math.min(1, vol * 1.4), rate: rnd(0.85, 1.15), pan, delay, amb: true, lp: 6000 })) return;
  const out = this.via(vol, pan, 6000);
  const f0 = rnd(1500, 2600);
  this.nz(out, { dur: 0.05, type: 'highpass', f0: 3000, f1: 1800, q: 0.7, vol: 0.18, attack: 0.002, delay });
  this.tone(f0, rnd(0.35, 0.6), 'sine', 0.16, rnd(140, 260), delay, out);
  this.tone(f0 * 1.5, rnd(0.25, 0.4), 'sine', 0.06, rnd(220, 320), delay + 0.01, out);
  // эхо по льду: тот же «пиу» тише и позже
  this.tone(f0 * 0.9, 0.5, 'sine', 0.05, 160, delay + rnd(0.25, 0.4), out);
  this.tone(rnd(55, 75), 0.5, 'sine', 0.22, 35, delay + 0.02, out);
};
/** Кабаны: хрюканье — короткие хриплые толчки (n штук); alarm — тревожное «уф!», громче и резче. */
A.grunt = function (vol, pan = 0, n = 3, alarm = false, delay = 0) {
  if (!this.ctx || vol < 0.03) return;
  if (this.one(alarm ? 'boar_alarm' : 'boar_grunt', { vol: Math.min(1, vol * (alarm ? 1.1 : 1)), rate: rnd(0.92, 1.08), pan, delay, lp: 500 + 2800 * vol })) return;
  const out = this.via(vol, pan, 500 + 2200 * vol);
  let t = delay;
  for (let i = 0; i < n; i++) {
    const p = alarm ? rnd(150, 190) : rnd(95, 125);
    this.voice(out, { type: 'sawtooth', band: alarm ? 700 : 420, q: 1.1, vib: 40, vibHz: 34, delay: t, pitch: [[0, p], [0.12, p * 0.8]], amp: [[0.015, alarm ? 0.5 : 0.3], [0.1, 0.2], [alarm ? 0.22 : 0.16, 0.0001]] });
    this.nz(out, { dur: alarm ? 0.2 : 0.12, type: 'bandpass', f0: alarm ? 900 : 600, f1: 300, q: 1.2, vol: alarm ? 0.3 : 0.18, attack: 0.008, delay: t });
    t += alarm ? rnd(0.25, 0.35) : rnd(0.28, 0.55);
  }
};
/** Глухарь сорвался: тяжёлый треск крыльев и шум перьев. */
A.flush = function (vol, pan = 0, delay = 0) {
  if (!this.ctx || vol < 0.03) return;
  if (this.one('flush', { vol: Math.min(1, vol), rate: rnd(0.94, 1.06), pan, delay, lp: 900 + 6000 * vol })) return;
  const out = this.via(vol, pan, 900 + 6000 * vol);
  for (let i = 0; i < 14; i++) this.nz(out, { dur: 0.07, type: 'bandpass', f0: 900, f1: 420, q: 0.8, vol: 0.5 * (1 - i / 16), attack: 0.004, delay: delay + i * 0.075 });
  this.nz(out, { dur: 0.4, type: 'bandpass', f0: 2400, f1: 1200, q: 0.6, vol: 0.14, attack: 0.02, delay }); // ветки
};
/** Олень лает, срываясь с места: тревога слышна дальше топота. roe — косуля (выше), dist — расстояние. Только запись. */
A.bark = function (vol, pan = 0, roe = false, dist = 0) {
  if (!this.ctx || vol < 0.03) return;
  this.one('bark_deer', { vol: vol * 0.8, pan, delay: Math.min(0.8, dist / 340), lp: 1200 + 6000 * vol * vol, rate: roe ? rnd(1.18, 1.3) : rnd(0.92, 1.04) });
};
/** Лиса тявкает, срываясь или в сумерках; dist — расстояние (звук идёт 340 м/с). Только запись. */
A.fox = function (vol, pan = 0, dist = 0) {
  if (!this.ctx || vol < 0.03) return;
  const o = { vol: vol * 0.8, pan, delay: Math.min(0.8, dist / 340), lp: 1200 + 6000 * vol * vol, rate: rnd(0.94, 1.08) };
  if (this.one('fox_bark', o) && Math.random() < 0.5) this.one('fox_bark', { ...o, vol: o.vol * 0.8, delay: o.delay + rnd(0.35, 0.6), rate: rnd(0.94, 1.08) });
};
/** Бег на мягких лапах (волк, лиса, медведь — ниже): n — сколько зверей; heavy — медведь. */
A.paws = function (vol, pan = 0, n = 1, heavy = false) {
  if (!this.ctx || vol < 0.03) return;
  const o = { vol: vol * Math.min(1, 0.6 + n * 0.1), pan, lp: 500 + 3000 * vol, rate: heavy ? rnd(0.7, 0.8) : rnd(0.92, 1.08) };
  if (this.one('paws', o)) {
    if (n > 1) this.one('paws', { ...o, vol: o.vol * 0.7, delay: rnd(0.15, 0.3), pan: clamp1(pan + rnd(-0.2, 0.2)), rate: rnd(0.9, 1.1) });
    return;
  }
  this.nz(this.via(vol, pan, 2000), { dur: 0.5, type: 'bandpass', f0: 1800, f1: 900, q: 0.6, vol: 0.12, attack: 0.03 });
};
/** Топот стада, сорвавшегося с места: n — сколько зверей. */
A.hooves = function (vol, pan = 0, n = 1) {
  if (!this.ctx || vol < 0.03) return;
  if (this.one('hooves', { vol: vol * Math.min(1, 0.55 + n * 0.12), pan, lp: 500 + 2500 * vol, rate: rnd(0.92, 1.08) })) return;
  const out = this.via(vol, pan, 500 + 1500 * vol);
  const beats = Math.min(26, 8 + n * 5);
  let t = 0;
  for (let i = 0; i < beats; i++) {
    t += rnd(0.045, 0.13);
    const fade = 1 - i / beats;
    this.nz(out, { dur: 0.09, type: 'lowpass', f0: 420, f1: 110, q: 1.2, vol: 0.5 * fade + 0.08, attack: 0.002, delay: t });
  }
  this.nz(out, { dur: 0.5, type: 'bandpass', f0: 2600, f1: 1500, q: 0.6, vol: 0.12, attack: 0.04 }); // треск кустов
};
/** Зверь добыт: низкий удар барабана и тёплый аккорд (ре мажор — в тон музыке). */
A.kill = function (rar = 0) {
  if (!this.ctx) return;
  this.tone(73.4, 0.9, 'sine', 0.5, 55);
  this.nz(null, { dur: 0.25, type: 'lowpass', f0: 300, f1: 80, q: 0.8, vol: 0.4, attack: 0.004 });
  [293.7, 370, 440, ...(rar >= 2 ? [587.3] : [])].forEach((f, i) => this.tone(f, 1.1, 'triangle', 0.09, null, 0.12 + i * 0.07));
};
/** Трофей в рюкзаке: фанфары (запись), у легенды — свой аккорд. */
A.trophy = function (medal = 0, rar = 0) {
  if (!this.ctx) return;
  if (!(rar >= 4 ? this.sting('legend') : medal >= 2 || rar >= 2 ? this.sting('trophy') : false)) {
    [587.3, 740, 880, ...(medal ? [1174.7] : [])].forEach((f, i) => this.tone(f, 0.5, 'triangle', 0.12, null, i * 0.1));
  }
  this.coin(2 + medal);
};
/** Нашли: прочитан след, зверь узнан в бинокль. */
A.found = function () {
  if (!this.ctx) return;
  this.tone(880, 0.16, 'triangle', 0.09);
  this.tone(1174.7, 0.3, 'triangle', 0.09, null, 0.09);
};
/** Отметка: своя — короткая, чужая — двойная, чтобы обернуться. */
A.ping = function (mine) {
  if (!this.ctx) return;
  this.tone(mine ? 1046 : 880, 0.09, 'sine', 0.1);
  this.tone(mine ? 1568 : 1318, 0.22, 'sine', 0.1, null, 0.07);
  if (!mine) this.tone(1318, 0.22, 'sine', 0.07, null, 0.2);
};
/** Волк укусил. */
A.bite = function (sp = 'wolf') {
  if (!this.ctx) return;
  this.duck(0.4, 0.8);
  // медведь — тот же рык, но ниже и тяжелее; кабан — короткий злой визг-хрип и удар клыками
  // лось не рычит: хрип и тяжёлый удар копытом
  if (sp === 'moose') {
    this.nz(null, { dur: 0.3, type: 'lowpass', f0: 700, f1: 150, q: 0.8, vol: 0.55, attack: 0.01 });
    this.tone(55, 0.35, 'sine', 0.6, 30);
    return void this.one('hit_flesh', { vol: 1, rate: 0.7 });
  }
  const big = sp === 'bear', pig = sp === 'boar';
  // свои записи: медведь рычит, кабан визжит, рысь шипит; волк — рык
  const own = big ? 'bear_growl' : pig ? 'boar_alarm' : sp === 'lynx' ? 'lynx_hiss' : null;
  if (own && this.one(own, { vol: 1, rate: rnd(0.95, 1.05) })) return void this.one('hit_flesh', { vol: big ? 0.95 : 0.7, rate: big ? 0.8 : 1.2 });
  if (this.one('growl', { vol: big ? 1 : 0.9, rate: big ? rnd(0.56, 0.64) : pig ? rnd(1.3, 1.45) : 1, lp: pig ? 2600 : 0 }))
    return void this.one('hit_flesh', { vol: big ? 0.95 : 0.7, rate: big ? 0.8 : 1.2 });
  this.voice(null, { type: 'sawtooth', band: 500, q: 0.9, vib: 30, vibHz: 28, pitch: [[0, 160], [0.25, 110], [0.5, 90]], amp: [[0.02, 0.4], [0.3, 0.3], [0.5, 0.0001]] });
  this.nz(null, { dur: 0.16, type: 'lowpass', f0: 900, f1: 200, q: 1, vol: 0.6, attack: 0.002 });
  this.tone(70, 0.3, 'sine', 0.5, 40);
};
/** Шаг по траве, земле, гальке или воде — мягче, чем доски причала. crouch — крадучись: едва слышно. */
A.footstep = function (kind, heavy, quiet) {
  if (!this.ctx) return;
  const v = (heavy ? 1.6 : 1) * (quiet ? 0.3 : 1);
  const side = rnd(-0.12, 0.12);
  if (kind === 'wood') {
    if (this.one(heavy ? 'land' : 'step_wood', { vol: 0.3 * v, rate: rnd(0.93, 1.08), pan: side })) return;
    return this.nz(null, { dur: 0.07, type: 'lowpass', f0: 300, f1: 140, q: 1.5, vol: 0.28 * v });
  }
  if (kind === 'ice' && this.one('step_ice', { vol: 0.32 * v, rate: rnd(0.92, 1.08), pan: side })) return;
  if (kind === 'water') {
    if (this.one('step_water', { vol: 0.4 * v, rate: rnd(0.9, 1.1), pan: side })) return;
    // вброд: плеск у ног и журчание
    this.nz(null, { dur: 0.3, type: 'bandpass', f0: 1500, f1: 450, q: 0.7, vol: 0.17 * v, attack: 0.03 });
    this.nz(null, { dur: 0.22, type: 'highpass', f0: 3800, f1: 2200, q: 0.5, vol: 0.05 * v, attack: 0.01, delay: 0.06 });
    return;
  }
  if (this.one(kind === 'stone' ? 'step_stone' : kind === 'snow' ? 'step_snow' : 'step_grass', { vol: (kind === 'stone' ? 0.34 : 0.3) * v, rate: rnd(0.9, 1.08), pan: side })) return;
  // запасной путь — записи «Рыбака»: шаг по песку и шорох
  if (this.one('step_sand', { vol: (kind === 'stone' ? 0.28 : 0.2) * v, rate: kind === 'stone' ? rnd(1.15, 1.3) : rnd(0.86, 1.02), pan: side })) {
    // по траве и палой листве — ещё и шорох
    if (kind === 'grass') this.nz(this.via(0.5 * v, side, 0), { dur: 0.13, type: 'bandpass', f0: 2600, f1: 4200, q: 0.5, vol: 0.06, attack: 0.02 });
    return;
  }
  this.nz(null, { dur: 0.09, type: 'bandpass', f0: 900, f1: 500, q: 0.7, vol: 0.09 * v });
};
/** Шаг вброд: p — глубина (0,3…0,8), vol — громкость (приземление громче). Запись шага по воде, без неё — всплеск. */
A.wade = function (p, vol = 0.2) {
  if (!this.ctx) return;
  if (this.one('step_water', { vol: Math.min(1, (0.45 + p * 0.6) * vol * 2.2), rate: rnd(0.88, 1.08) / Math.max(0.8, p + 0.4) })) return;
  this.splash(p, vol);
};
