// Звук игры: записи (сделаны в ElevenLabs, обработаны tools/sounds.py) и синтез в браузере.
//
// Записи лежат в public/audio: четыре отдельных файла (всплеск, поплавок на воде, трещотка катушки, обрыв лески),
// общая дорожка коротких звуков sfx.webm (шаги, поклёвка, подсечка, монеты, щелчки…) и петли loop-*.webm
// (море, дождь, ветер, сверчки, мотор, водопад, костёр). Где в дорожке лежит какой звук и откуда докуда крутить
// петлю, записано в sounds.json — он попадает в сборку. Записи догружаются после первого нажатия, петли — когда
// впервые понадобятся. Пока записи нет (не успела, браузер не умеет её читать, её нет в этой сборке) — играет
// синтез: каждый звук сначала пробует запись и только потом синтезирует. Сигналы игроку — поклёвка, опасность,
// удача — остаются синтезом: они в тон музыке, которую сочиняет сама игра (music.js).
// Записанная музыка (tools/music.py, music.json) звучит поверх сочинённой в особые минуты: заставка на главном экране,
// бой с чудищем, гигантом или легендой, фанфары трофея и аккорд легенды. Сочинённая на это время затихает.
import { settings } from './profile.js';
import { Music } from './music.js';
import SOUNDS from '../public/audio/sounds.json';
import MUSIC from '../public/audio/music.json';

const SFX = SOUNDS.sfx || {}; // имя → [[начало, длина], …] в общей дорожке; несколько пар — варианты одного звука
// звуки, что нужны не везде (голоса чудищ, крики птиц и зверей), лежат в своих дорожках: имя → дорожка sfx-<дорожка>.webm
const TAPES = SOUNDS.tapes || {};
const LOOPS = SOUNDS.loops || {}; // имя → { file, start, end }
const SAMPLES = { splash: 'audio/splash.webm' };
if (Object.keys(SFX).length) SAMPLES.sfx = 'audio/sfx.webm';
const rnd = (a, b) => a + Math.random() * (b - a);
const THUD_HARD = 0.3; // удар лодки сильнее этого — «столкновение», слабее — глухой толчок
const THUD_AGAIN = 2.5; // секунд после удара следующие считаются «всё ещё упираемся» и звучат глухо
const THUD_GAP = 1.1; // …и не чаще, чем раз в столько секунд
export const MOTOR_FAR = 70; // с какого расстояния слышен мотор чужой лодки, м
// где в записи трещотки начинаются отдельные щелчки (секунды) — из неё же берутся одиночные щелчки подмотки
const REEL_CLICKS = [0.021, 0.064, 0.107, 0.16, 0.213, 0.267, 0.32, 0.373, 0.416, 0.48, 0.565, 0.629, 0.704];

export class Audio2 {
  constructor() {
    this.ctx = null;
    this.night = 0;
    this.tension = null;
    /**
     * Звук места (ставит игра по локации): surf — громкость волны у берега (1 — морской прибой), gulls — кричат ли
     * чайки, birds — птицы днём ('forest' — лесные, 'tropic' — тропические), frogs — лягушки ночью, cicadas — цикады
     * под вечер (громкость), clinks — фалы звенят о мачты яхт, crickets — громкость сверчков ночью (по умолчанию 1).
     */
    this.site = { surf: 1, gulls: true, birds: false };
    this.hours = 12;
    this.want = { menu: false, fight: false }; // какая записанная музыка нужна сейчас (см. musicScene)
    this.tapeWant = []; // дорожки звуков этой локации: грузятся сразу после запуска звука
  }
  /** Запуск по первому нажатию — раньше браузер не разрешит. */
  start() {
    if (this.ctx) {
      if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const c = (this.ctx = new AC());
    this.master = c.createGain();
    // предохранитель: несколько громких звуков разом не должны хрипеть
    const lim = c.createDynamicsCompressor();
    lim.threshold.value = -9;
    lim.knee.value = 8;
    lim.ratio.value = 12;
    lim.attack.value = 0.003;
    lim.release.value = 0.2;
    this.master.connect(lim);
    lim.connect(c.destination);
    this.sfx = c.createGain();
    this.sfx.connect(this.master);
    // море, ветер и музыка идут через общий «задний план»: на громком событии он на миг отступает (см. duck)
    this.back = c.createGain();
    this.back.connect(this.master);
    this.amb = c.createGain();
    this.amb.connect(this.back);
    this.mus = c.createGain();
    this.mus.connect(this.back);
    // музыка: сочинённая (proc) и записанная (tracks) идут через общий «пригиб» (mduck) — под фанфары оба отступают
    this.mduck = c.createGain();
    this.mduck.connect(this.mus);
    this.proc = c.createGain();
    this.proc.connect(this.mduck);
    this.tracks = c.createGain();
    this.tracks.connect(this.mduck);
    this.trackBuf = {}; // имя дорожки музыки → обещание записи
    this.trackRaw = {}; // …и сама запись, когда загрузилась (фанфарам ждать некогда)
    this.trk = null; // играющая петля музыки: { name, src, g }
    this.fightN = 0;
    this.titlePick = Math.random() < 0.5 ? 'title1' : 'title2'; // две темы заставки: в каждый заход — одна из них
    this.buf = {};
    this.beds = {}; // петли: имя → { st, buf, src, g, pan, idle }
    this.loopBuf = {}; // записи петель: файл → обещание записи; две петли из одного файла грузят его один раз
    this.lastV = {}; // какой вариант звука играл в прошлый раз — чтобы не повторять подряд
    this.thudFrom = {}; // удары чужих лодок: номер игрока → когда был последний и когда его было слышно
    this.loadSamples();
    const len = c.sampleRate * 2;
    this.noise = c.createBuffer(1, len, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.applyVolume();
    this.startAmbient();
    // музыка расписывается на полсекунды вперёд; вкладка скрыта или громкость на нуле — молчит
    this.music = new Music(c, this.proc);
    if (this.musicStyle) this.music.style(this.musicStyle);
    setInterval(() => {
      if (!document.hidden && c.state === 'running' && settings.music > 0.01) this.music.plan(c.currentTime + 0.6);
      // скрытая вкладка: записанная музыка молчит, как и сочинённая
      this.tracks.gain.setTargetAtTime(document.hidden ? 0 : 1, c.currentTime, 0.3);
    }, 140);
    this.syncTrack();
    // фанфары и аккорд легенды — короткие, их держим наготове
    setTimeout(() => ['trophy', 'legend'].forEach((n) => settings.music > 0.01 && this.loadTrack(n)), 4000);
  }
  applyVolume() {
    if (!this.ctx) return;
    this.master.gain.value = settings.master;
    this.sfx.gain.value = settings.sfx;
    this.amb.gain.value = settings.amb;
    this.mus.gain.value = settings.music;
    this.syncTrack(); // музыку выключили — петля замолкает; включили — снова звучит, что нужно
  }
  /** Настроение музыки: { fight, tension, run, boss, night, rain } — см. music.js. */
  mood(m) {
    if (this.music) this.music.set(m);
  }
  /** Манера музыки локации (music.js, STYLES): ставится и до запуска звука. */
  setMusicStyle(name) {
    this.musicStyle = name;
    if (this.music) this.music.style(name);
  }
  /**
   * Где игрок — какая записанная музыка нужна: menu — главный экран и сбор команды (заставка), fight — бой
   * с чудищем, гигантом или легендой. Бой важнее заставки; ни то ни другое — звучит сочинённая музыка локации.
   */
  musicScene(w) {
    let ch = false;
    for (const k of ['menu', 'fight']) {
      if (w[k] !== undefined && !!w[k] !== this.want[k]) {
        this.want[k] = !!w[k];
        ch = true;
        if (k === 'fight' && w[k]) this.fightN++; // каждый новый бой — другая из двух тем
      }
    }
    if (ch) this.syncTrack();
  }
  /** Дорожка музыки name (music-<name>.webm) → обещание записи (null — нет). */
  loadTrack(name) {
    const m = MUSIC[name];
    if (!m || !this.ctx) return Promise.resolve(null);
    return this.trackBuf[name] || (this.trackBuf[name] = this.fetchBuf('audio/' + m.file).then((b) => (this.trackRaw[name] = b)));
  }
  /** Привести играющую петлю к нужной: старая гаснет за пару секунд, новая нарастает; сочинённая — наоборот. */
  syncTrack() {
    const c = this.ctx;
    if (!c) return;
    const name = settings.music <= 0.01 ? null : this.want.fight ? (this.fightN % 2 ? 'beast2' : 'beast1') : this.want.menu ? this.titlePick : null;
    if ((this.trk && this.trk.name) === name && this.trkWant === name) return;
    this.trkWant = name;
    const t = c.currentTime;
    if (this.trk && this.trk.name !== name) {
      const o = this.trk;
      this.trk = null;
      o.g.gain.cancelScheduledValues(t);
      o.g.gain.setTargetAtTime(0, t, name ? 0.6 : 1.1);
      setTimeout(() => {
        o.src.stop();
        o.g.disconnect();
        // распакованная музыка занимает в памяти десятки мегабайт: не нужна сейчас — отпускаем (файл остаётся в кэше)
        if (this.trkWant !== o.name) {
          delete this.trackBuf[o.name];
          delete this.trackRaw[o.name];
        }
      }, 6000);
    }
    if (!name || !MUSIC[name]) {
      this.proc.gain.cancelScheduledValues(t);
      this.proc.gain.setTargetAtTime(1, t + 0.8, 1.4);
      return;
    }
    if (this.trk) return;
    this.loadTrack(name).then((b) => {
      if (!b || this.trkWant !== name || this.trk) return;
      const m = MUSIC[name];
      const now = c.currentTime;
      const s = c.createBufferSource();
      s.buffer = b;
      s.loop = true;
      s.loopStart = m.start;
      s.loopEnd = m.end;
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(1, now + (this.want.fight ? 0.6 : 2.5));
      s.connect(g);
      g.connect(this.tracks);
      s.start(now);
      this.trk = { name, src: s, g };
      // прежние планы громкости (возврат сочинённой музыки через миг) отменяем — иначе они перебили бы затихание
      this.proc.gain.cancelScheduledValues(now);
      this.proc.gain.setTargetAtTime(0, now, 0.5);
    });
  }
  /**
   * Короткая запись поверх всего: 'trophy' — фанфары трофея, 'legend' — аккорд легенды. Музыка под ней отступает,
   * потом возвращается. Нет записи (не загрузилась, музыка выключена) — false.
   */
  sting(name) {
    const c = this.ctx;
    const m = MUSIC[name];
    if (!c || !m || settings.music <= 0.01) return false;
    const buf = this.trackRaw[name];
    if (!buf) {
      this.loadTrack(name); // в следующий раз будет
      return false;
    }
    const t = c.currentTime + 0.02;
    const s = c.createBufferSource();
    s.buffer = buf;
    s.connect(this.mus);
    s.start(t);
    const d = this.mduck.gain;
    d.cancelScheduledValues(t);
    d.setTargetAtTime(0.15, t, 0.08);
    d.setTargetAtTime(1, t + Math.max(1.5, m.len - 1.8), 1.2);
    return true;
  }
  /** Запись по адресу url → звук, готовый к игре, или null (нет файла, нет сети, браузер не умеет читать). */
  fetchBuf(url) {
    const c = this.ctx;
    // в пробной версии одним файлом записи лежат прямо в странице (window.OHOTA_AUDIO: имя файла без расширения → base64): сети у неё нет
    const inl = typeof window !== 'undefined' && window.OHOTA_AUDIO;
    let bytes;
    if (inl) {
      const b64 = inl[url.replace(/^.*\//, '').replace(/\.webm$/, '')];
      if (!b64) return Promise.resolve(null);
      const bin = atob(b64);
      const u8 = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
      bytes = Promise.resolve(u8.buffer);
    } else bytes = fetch(url).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))));
    return bytes
      .then((ab) => new Promise((ok, no) => {
        const p = c.decodeAudioData(ab, ok, no); // старые браузеры понимают только обратные вызовы
        if (p && p.catch) p.catch(no);
      }))
      .catch(() => null);
  }
  loadSamples() {
    for (const [name, url] of Object.entries(SAMPLES)) {
      this.fetchBuf(url).then((b) => {
        this.buf[name] = b; // null — записи нет, останется синтез
      });
    }
    for (const t of this.tapeWant) this.tape(t);
  }
  /** Дорожка звуков t (sfx-<t>.webm): начать грузить. → запись или undefined, пока не загружена. */
  tape(t) {
    const k = 'tape:' + t;
    if (!(k in this.buf) && this.ctx) {
      this.buf[k] = undefined;
      this.fetchBuf(`audio/sfx-${t}.webm`).then((b) => (this.buf[k] = b));
    }
    return this.buf[k];
  }
  /** Дорожки звуков, нужные этой локации (голоса её чудищ, крики её птиц): грузятся, как только запустится звук. */
  wantTapes(list) {
    this.tapeWant = list.filter((t) => Object.values(TAPES).includes(t));
    if (this.ctx) for (const t of this.tapeWant) this.tape(t);
  }
  /**
   * Короткий звук name из общей дорожки. vol — громкость, rate — скорость (и высота), delay — через сколько, pan — левее (−1)
   * или правее (1), amb — играть как звук окружения (его громкость — ползунок «Море, чайки, ветер»), v — номер варианта,
   * lp — срезать всё выше стольких герц (звук становится глухим), dest — куда играть вместо общего выхода (см. via).
   * Вариантов несколько — берётся случайный, но не тот, что в прошлый раз. Нет записи — false: тогда вызывающий играет синтез.
   */
  one(name, { vol = 1, rate = 1, delay = 0, pan = 0, amb = false, v = -1, lp = 0, dest = null } = {}) {
    const list = SFX[name];
    if (!list || !this.ctx) return false;
    const b = TAPES[name] ? this.tape(TAPES[name]) : this.buf.sfx;
    if (!b) return false;
    let i = v;
    if (i < 0 || i >= list.length) {
      i = Math.floor(Math.random() * list.length);
      if (list.length > 1 && i === this.lastV[name]) i = (i + 1) % list.length;
      this.lastV[name] = i;
    }
    const [at, dur] = list[i];
    const c = this.ctx;
    const s = c.createBufferSource();
    s.buffer = b;
    s.playbackRate.value = rate;
    const g = c.createGain();
    g.gain.value = vol;
    if (lp) {
      const f = c.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = lp;
      f.Q.value = 0.5;
      s.connect(f);
      f.connect(g);
    } else s.connect(g);
    let out = g;
    if (pan && c.createStereoPanner) {
      out = c.createStereoPanner();
      out.pan.value = Math.max(-1, Math.min(1, pan));
      g.connect(out);
    }
    out.connect(dest || (amb ? this.amb : this.sfx));
    s.start(c.currentTime + delay, at, dur);
    return true;
  }
  /**
   * Выход для звука со стороны: vol — громкость, pan — левее (−1) или правее (1), lp — срезать всё выше стольких герц
   * (0 — не срезать). Дальний звук тише и глуше. Всё, что сыграно в этот выход (dest у one, play, tone и burst), звучит как одно целое.
   */
  via(vol = 1, pan = 0, lp = 0) {
    const c = this.ctx;
    const g = c.createGain();
    g.gain.value = vol;
    let out = g;
    if (lp) {
      const f = c.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = lp;
      f.Q.value = 0.5;
      out.connect(f);
      out = f;
    }
    if (pan && c.createStereoPanner) {
      const sp = c.createStereoPanner();
      sp.pan.value = Math.max(-1, Math.min(1, pan));
      out.connect(sp);
      out = sp;
    }
    out.connect(this.sfx);
    return g;
  }
  /**
   * Петля name: vol — громкость (0 — молчит), rate — скорость, pan — левее или правее, sfx — играть как звук рыбалки
   * (иначе — как звук окружения), tc — за сколько секунд громкость дойдёт до заданной. Запись подгружается, когда петля
   * впервые понадобилась. Пока записи нет (или её нет вовсе) — false: тогда вызывающий играет синтез.
   * key — имя второй такой же петли, которая звучит сама по себе (мотор чужой лодки рядом со своим): запись у них общая.
   */
  bed(name, vol, { rate = 1, pan = 0, sfx = false, tc = 0.4, key = name } = {}) {
    const m = LOOPS[name];
    if (!m || !this.ctx) return false;
    const L = this.beds[key] || (this.beds[key] = { st: 0, buf: null, src: null, g: null, pan: null, idle: 0 });
    if (L.st === 0) {
      if (vol <= 0.001) return false;
      L.st = 1;
      (this.loopBuf[m.file] || (this.loopBuf[m.file] = this.fetchBuf('audio/' + m.file))).then((b) => {
        L.buf = b;
        L.st = b ? 2 : 3;
      });
    }
    if (L.st !== 2) return false;
    const c = this.ctx;
    const t = c.currentTime;
    if (!L.src) {
      if (vol <= 0.001) return true;
      const s = c.createBufferSource();
      s.buffer = L.buf;
      s.loop = true;
      s.loopStart = m.start;
      s.loopEnd = m.end;
      const g = c.createGain();
      g.gain.value = 0;
      s.connect(g);
      let out = g;
      if (c.createStereoPanner && m.ch === 1) {
        out = L.pan = c.createStereoPanner();
        g.connect(out);
      }
      out.connect(sfx ? this.sfx : this.amb);
      s.start(0, m.start + Math.random() * (m.end - m.start)); // каждый раз с другого места: начало петли не узнаётся
      L.src = s;
      L.g = g;
      L.idle = 0;
    }
    L.g.gain.setTargetAtTime(vol, t, tc);
    L.src.playbackRate.setTargetAtTime(rate, t, 0.12);
    if (L.pan) L.pan.pan.setTargetAtTime(pan, t, 0.15);
    // давно молчит — убираем источник, чтобы не крутился зря
    L.idle = vol > 0.001 ? 0 : L.idle + 1;
    if (L.idle > 600) {
      L.src.stop();
      L.g.disconnect();
      if (L.pan) L.pan.disconnect();
      L.src = L.g = L.pan = null;
    }
    return true;
  }
  /**
   * Сыграть запись name. vol — громкость, rate — скорость (и высота), at/dur — кусок записи (секунды), delay — через сколько,
   * fin — за сколько секунд звук нарастает (0 — сразу в полную силу), dest — куда играть вместо общего выхода (см. via).
   * Нет записи — false: тогда вызывающий играет синтез.
   */
  play(name, { vol = 1, rate = 1, at = 0, dur = 0, delay = 0, fin = 0, dest = null } = {}) {
    const b = this.ctx && this.buf[name];
    if (!b) return false;
    const c = this.ctx;
    const t = c.currentTime + delay;
    const s = c.createBufferSource();
    s.buffer = b;
    s.playbackRate.value = rate;
    const g = c.createGain();
    g.gain.value = vol;
    s.connect(g);
    g.connect(dest || this.sfx);
    if (fin) {
      // плавное начало: звук нарастает, а не ударяет
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol, t + fin);
    }
    if (dur) {
      g.gain.setValueAtTime(vol, t + (dur * 0.6) / rate);
      g.gain.linearRampToValueAtTime(0.0001, t + dur / rate);
      s.start(t, at, dur);
    } else s.start(t, at);
    return true;
  }
  src(loop = false) {
    const s = this.ctx.createBufferSource();
    s.buffer = this.noise;
    s.loop = loop;
    return s;
  }
  startAmbient() {
    const c = this.ctx;
    // прибой: шум через фильтр, громкость дышит
    const mk = (type, freq, q, gain, lfoHz, depth) => {
      const s = this.src(true);
      const f = c.createBiquadFilter();
      f.type = type;
      f.frequency.value = freq;
      f.Q.value = q;
      const g = c.createGain();
      g.gain.value = gain;
      const lfo = c.createOscillator();
      lfo.frequency.value = lfoHz;
      const lg = c.createGain();
      lg.gain.value = depth;
      lfo.connect(lg);
      lg.connect(g.gain);
      s.connect(f);
      f.connect(g);
      g.connect(this.amb);
      s.start();
      lfo.start();
      return { s, g, lfo, lg };
    };
    const sk = this.site.surf ?? 1;
    let surf = [mk('lowpass', 420, 0.5, 0.2 * sk, 0.09, 0.09 * sk), mk('bandpass', 1300, 0.7, 0.045 * sk, 0.23, 0.035 * sk), mk('bandpass', 260, 0.4, 0.05 * sk, 0.05, 0.03 * sk)];
    const surfVol = () => 0.4 * (this.site.surf ?? 1); // на озере волна тише, чем прибой в бухте
    this.bed('waves', surfVol()); // запись прибоя начинает грузиться сразу
    const loop = () => {
      if (!this.ctx) return;
      const t = c.currentTime;
      // море: как только запись прибоя загрузилась, она сменяет синтез
      if (surf && this.bed('waves', surfVol(), { tc: 1.5 })) {
        const old = surf;
        surf = null;
        for (const n of old) {
          n.g.gain.setTargetAtTime(0, t, 1);
          n.lg.gain.setTargetAtTime(0, t, 1);
        }
        setTimeout(() => old.forEach((n) => (n.s.stop(), n.lfo.stop(), n.g.disconnect())), 6000);
      }
      if (this.site.gulls !== false && this.night < 0.5 && Math.random() < 0.5 * (1 - (this.wet || 0))) this.gull(t);
      // лес у озера: днём поют птицы (в дождь молчат), ночью их сменяют сверчки; в тропиках — свои птицы
      const wet = this.wet || 0;
      // когда звучит записанный лес (site.forest), синтезированных птиц меньше — только изредка поверх
      if (this.site.birds && this.night < 0.35 && Math.random() < 0.8 * (1 - wet) * (this.forestRec ? 0.25 : 1)) (this.site.birds === 'tropic' ? this.tropicBird(t) : this.bird(t));
      // сверчки: ночью — запись, а пока её нет — синтез
      const ck = this.site.crickets ?? 1;
      const crickets = this.bed('crickets', this.night > 0.4 ? 0.075 * ck * this.night * (1 - 0.7 * wet) : 0, { tc: 2.5 });
      if (this.night > 0.4 && !crickets && ck > 0.3) this.cricket(t);
      // протока и джунгли: ночью квакают лягушки, под вечер звенят цикады
      if (this.site.frogs && this.night > 0.3 && Math.random() < 0.55 * (1 - 0.5 * wet)) this.frogs(t);
      if (this.site.cicadas) this.cicadas(this.site.cicadas * this.cicadaK() * (1 - 0.8 * wet));
      // марина: ветер качает фалы, и они звенят о мачты яхт
      if (this.site.clinks && Math.random() < (this.night > 0.4 ? 0.2 : 0.6)) this.clink(t);
      // фон локации (записи): город за мариной, джунгли, мангры, лес у озера, океанская зыбь, лягушки ночью —
      // у каждой своя громкость днём и ночью; в дождь лес и джунгли стихают
      for (const [name, [day, nite, rainK = 0.5]] of Object.entries(this.site.beds || {})) {
        const v = (day + (nite - day) * this.night) * (1 - rainK * wet);
        this.bed(name, Math.max(0, v), { tc: 3 });
      }
      // лес «Охоты» (записи): утро, день и вечер плавно сменяют друг друга по часам долины; ночью — сверчки (выше)
      if (this.site.forest) {
        const h = this.hours ?? 12;
        const bump = (a, b, c, d) => (h <= a || h >= d ? 0 : h < b ? (h - a) / (b - a) : h <= c ? 1 : (d - h) / (d - c));
        const k = this.site.forest * (1 - 0.6 * wet);
        const mo = this.bed('forest_morning', 0.32 * k * bump(4.6, 6.2, 8.6, 10.4), { tc: 4 });
        const dy = this.bed('forest_day', 0.3 * k * bump(8.6, 10.4, 16.2, 18.2), { tc: 4 });
        const ev = this.bed('forest_evening', 0.3 * k * bump(16.2, 18.2, 20.6, 22.2), { tc: 4 });
        this.forestRec = mo || dy || ev;
      }
      // зимний лес (тайга, запись): ветер в ельнике и скрип стволов; ночью тише, в метель его заглушает вой ветра
      if (this.site.winter) this.bed('forest_winter', this.site.winter * (0.32 - 0.1 * this.night) * (1 - 0.7 * (this.blizK || 0)), { tc: 4 });
      // филин — ночью, далеко; ворон — днём над зимней тайгой (записи)
      if (this.site.owls && this.night > 0.5 && Math.random() < 0.012 * (1 - wet)) {
        this.one('owl', { vol: rnd(0.1, 0.24), rate: rnd(0.96, 1.04), pan: rnd(-0.85, 0.85), amb: true, lp: rnd(1800, 3600) });
      }
      if (this.site.ravens && this.night < 0.3 && Math.random() < 0.06 * (1 - wet)) {
        this.one('raven', { vol: rnd(0.08, 0.2), rate: rnd(0.94, 1.06), pan: rnd(-0.85, 0.85), amb: true, lp: rnd(2400, 5200) });
      }
      // зимой лёд на озере и реке «поёт» от мороза — чаще ночью и на заре
      if (this.site.ice && Math.random() < (this.hours < 9 || this.hours > 20 ? 0.22 : 0.07)) this.iceSing(rnd(0.08, 0.26), rnd(-0.9, 0.9));
      // гагары на озере: на рассвете, на закате и ночью — далеко над водой, с эхом
      if (this.site.loons && (this.hours < 8.5 || this.hours > 19) && Math.random() < 0.16 * (1 - wet)) {
        this.one('loon', { vol: rnd(0.14, 0.3), rate: rnd(0.96, 1.04), pan: rnd(-0.85, 0.85), amb: true, lp: rnd(2600, 5200) });
      }
      // гавань: изредка гудит яхта, выходя из марины, или отбивает склянки судовой колокол
      if (this.site.harbor) {
        const r = Math.random();
        if (r < 0.045) this.one('yacht_horn', { vol: rnd(0.16, 0.3), rate: rnd(0.97, 1.03), pan: rnd(-0.7, 0.7), amb: true, lp: rnd(2400, 4200) });
        else if (r < 0.075) this.one('ship_bell', { vol: rnd(0.12, 0.22), rate: rnd(0.98, 1.02), pan: rnd(-0.6, 0.6), amb: true });
      }
      setTimeout(loop, this.night > 0.4 ? 700 + Math.random() * 900 : 3500 + Math.random() * 7000);
    };
    setTimeout(loop, 2500);
  }
  /** Крик чайки из стаи над косяком: vol — громкость, pan — с какой стороны. Только запись. */
  gullAt(vol, pan = 0) {
    if (!this.ctx || vol < 0.01) return;
    this.one('gull', { vol, rate: rnd(0.94, 1.14), pan, amb: true });
  }
  gull(t) {
    const c = this.ctx;
    // запись: один-два крика где-то в стороне, каждый раз чуть другой высоты
    const side = rnd(-0.8, 0.8);
    if (this.one('gull', { vol: rnd(0.1, 0.22), rate: rnd(0.92, 1.1), pan: side, amb: true })) {
      if (Math.random() < 0.45) this.one('gull', { vol: rnd(0.08, 0.16), rate: rnd(0.92, 1.1), pan: side, amb: true, delay: rnd(0.55, 1.1) });
      return;
    }
    const n = 2 + Math.floor(Math.random() * 3);
    const pan = c.createStereoPanner ? c.createStereoPanner() : null;
    if (pan) {
      pan.pan.value = Math.random() * 1.6 - 0.8;
      pan.connect(this.amb);
    }
    for (let i = 0; i < n; i++) {
      const o = c.createOscillator();
      const g = c.createGain();
      const t0 = t + i * 0.32;
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(1500, t0);
      o.frequency.exponentialRampToValueAtTime(2100, t0 + 0.07);
      o.frequency.exponentialRampToValueAtTime(1250, t0 + 0.26);
      const f = c.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = 2000;
      f.Q.value = 3;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.03, t0 + 0.04);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.27);
      o.connect(f);
      f.connect(g);
      g.connect(pan || this.amb);
      o.start(t0);
      o.stop(t0 + 0.3);
    }
  }
  /**
   * Лесная птица — синтез: короткая песенка из чистых тонов где-то в стороне. Три манеры: трель из частых посвистов,
   * «фью-фью-фить» и кукушка вдалеке. Записей для озера нет — и не нужно: чистый тон и есть птичий свист.
   */
  bird(t) {
    const c = this.ctx;
    const out = c.createGain();
    const pan = c.createStereoPanner ? c.createStereoPanner() : null;
    if (pan) {
      pan.pan.value = rnd(-0.9, 0.9);
      out.connect(pan);
      pan.connect(this.amb);
    } else out.connect(this.amb);
    const far = rnd(0.45, 1); // одни птицы ближе, другие дальше
    const note = (t0, f0, f1, dur, vol) => {
      const o = c.createOscillator();
      const g = c.createGain();
      o.frequency.setValueAtTime(f0, t0);
      o.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(vol * far, t0 + Math.min(0.03, dur * 0.3));
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g);
      g.connect(out);
      o.start(t0);
      o.stop(t0 + dur + 0.02);
    };
    const kind = Math.random();
    let len;
    if (kind < 0.14) {
      // кукушка: «ку» повыше, «ку» пониже — раз, другой, третий
      const n = 2 + Math.floor(Math.random() * 4);
      for (let i = 0; i < n; i++) {
        note(t + i * 1.05, 690, 672, 0.2, 0.034);
        note(t + i * 1.05 + 0.32, 548, 532, 0.27, 0.034);
      }
      len = n * 1.05;
    } else if (kind < 0.56) {
      // трель: частые короткие посвисты одной высоты, каждый чуть взлетает
      const f = rnd(3100, 4700);
      const n = 4 + Math.floor(Math.random() * 6);
      const step = rnd(0.07, 0.11);
      for (let i = 0; i < n; i++) note(t + i * step, f * rnd(0.98, 1.02), f * rnd(1.12, 1.24), step * 0.7, 0.013);
      len = n * step;
    } else {
      // «фью-фью-фить»: два-три нисходящих свиста и короткий росчерк вверх
      const f = rnd(2500, 3700);
      const n = 2 + Math.floor(Math.random() * 2);
      for (let i = 0; i < n; i++) note(t + i * 0.26, f * 1.25, f, 0.2, 0.015);
      note(t + n * 0.26, f, f * 1.5, 0.09, 0.013);
      len = n * 0.26 + 0.1;
    }
    setTimeout(() => {
      out.disconnect();
      if (pan) pan.disconnect();
    }, (len + 0.6) * 1000);
  }
  /** Выход для голоса в стороне: панорама и общая громкость окружения. Возвращает [вход, убрать через секунд]. */
  side(spread = 0.9) {
    const c = this.ctx;
    const out = c.createGain();
    const pan = c.createStereoPanner ? c.createStereoPanner() : null;
    if (pan) {
      pan.pan.value = rnd(-spread, spread);
      out.connect(pan);
      pan.connect(this.amb);
    } else out.connect(this.amb);
    return [out, (sec) => setTimeout(() => (out.disconnect(), pan && pan.disconnect()), sec * 1000)];
  }
  /** Тропическая птица — синтез: свист вверх-вниз, флейтовые три ноты, хриплый вскрик попугая или смех-трель. */
  tropicBird(t) {
    const c = this.ctx;
    const [out, done] = this.side();
    const far = rnd(0.4, 1);
    const note = (t0, f0, f1, dur, vol, type = 'sine', bp = 0) => {
      const o = c.createOscillator();
      o.type = type;
      const g = c.createGain();
      o.frequency.setValueAtTime(f0, t0);
      o.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(vol * far, t0 + Math.min(0.03, dur * 0.3));
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      if (bp) {
        const f = c.createBiquadFilter();
        f.type = 'bandpass';
        f.frequency.value = bp;
        f.Q.value = 2.5;
        o.connect(f);
        f.connect(g);
      } else o.connect(g);
      g.connect(out);
      o.start(t0);
      o.stop(t0 + dur + 0.02);
    };
    const kind = Math.random();
    let len;
    if (kind < 0.3) {
      // «уиу-уиить»: свист вверх и вниз, иногда дважды
      const n = Math.random() < 0.4 ? 2 : 1;
      for (let i = 0; i < n; i++) {
        note(t + i * 0.55, 900, 2300, 0.17, 0.02);
        note(t + i * 0.55 + 0.17, 2300, 1100, 0.2, 0.018);
      }
      len = n * 0.55;
    } else if (kind < 0.58) {
      // три флейтовые ноты
      const f = rnd(1500, 2300);
      [1, 1.33, 0.9].forEach((k, i) => note(t + i * 0.17, f * k, f * k * 1.03, 0.14, 0.016));
      len = 0.55;
    } else if (kind < 0.78) {
      // попугай: хриплый вскрик
      note(t, 620, 920, 0.11, 0.035, 'sawtooth', 1500);
      note(t + 0.11, 920, 600, 0.13, 0.03, 'sawtooth', 1400);
      len = 0.3;
    } else {
      // смех-трель: частые ноты всё ниже
      const n = 7 + Math.floor(Math.random() * 5);
      const f = rnd(1300, 1700);
      for (let i = 0; i < n; i++) note(t + i * 0.085, f * (1 - i * 0.035), f * (1 - i * 0.035) * 1.08, 0.06, 0.013);
      len = n * 0.085;
    }
    done(len + 0.6);
  }
  /** Лягушки: «ква» — частые импульсы низкого тона, или басовитый лягушонок-бык; одна-три в стороне. */
  frogs(t) {
    const c = this.ctx;
    const n = 1 + Math.floor(Math.random() * 3);
    for (let k = 0; k < n; k++) {
      const [out, done] = this.side(0.95);
      const far = rnd(0.35, 1) * Math.min(1, this.night * 1.3);
      const t0 = t + rnd(0, 0.9);
      const o = c.createOscillator();
      const f = c.createBiquadFilter();
      f.type = 'bandpass';
      const g = c.createGain();
      g.gain.value = 0;
      let len;
      if (Math.random() < 0.75) {
        // «ква»: 8–14 щелчков подряд, тон чуть падает; иногда повтор
        const f0 = rnd(260, 520);
        o.type = 'triangle';
        o.frequency.setValueAtTime(f0, t0);
        f.frequency.value = f0 * 2.2;
        f.Q.value = 3;
        const pulses = 8 + Math.floor(Math.random() * 7);
        const step = 1 / rnd(28, 42);
        const reps = Math.random() < 0.5 ? 2 : 1;
        for (let r = 0; r < reps; r++)
          for (let i = 0; i < pulses; i++) {
            const tp = t0 + r * (pulses * step + 0.18) + i * step;
            g.gain.setValueAtTime(0, tp);
            g.gain.linearRampToValueAtTime(0.03 * far, tp + step * 0.3);
            g.gain.linearRampToValueAtTime(0, tp + step * 0.9);
          }
        o.frequency.linearRampToValueAtTime(f0 * 0.9, t0 + reps * (pulses * step + 0.18));
        len = reps * (pulses * step + 0.18);
      } else {
        // лягушка-бык: низкое «ру-ум» с дрожью
        o.type = 'sawtooth';
        o.frequency.setValueAtTime(rnd(95, 130), t0);
        f.frequency.value = 260;
        f.Q.value = 1.2;
        const lfo = c.createOscillator();
        lfo.frequency.value = 12;
        const lg = c.createGain();
        lg.gain.value = 0.02 * far;
        lfo.connect(lg);
        lg.connect(g.gain);
        g.gain.setValueAtTime(0, t0);
        g.gain.linearRampToValueAtTime(0.04 * far, t0 + 0.08);
        g.gain.setValueAtTime(0.04 * far, t0 + 0.38);
        g.gain.linearRampToValueAtTime(0, t0 + 0.52);
        lfo.start(t0);
        lfo.stop(t0 + 0.6);
        len = 0.55;
      }
      o.connect(f);
      f.connect(g);
      g.connect(out);
      o.start(t0);
      o.stop(t0 + len + 0.05);
      done(len + 1.6);
    }
  }
  /** Сколько поют цикады: громче всего под вечер, ночью тише, днём едва. */
  cicadaK() {
    const h = this.hours;
    const dusk = h > 16 && h < 22 ? Math.sin(((h - 16) / 6) * Math.PI) : 0;
    return Math.min(1, 0.18 + 0.82 * dusk + 0.35 * this.night);
  }
  /** Цикады: шум в узкой полосе, дрожащий с частотой крыльев, волнами то громче, то тише. level 0…1. */
  cicadas(level) {
    const c = this.ctx;
    if (!this.cic && level > 0.01) {
      const s = this.src(true);
      const f = c.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = 5200;
      f.Q.value = 6;
      const am = c.createGain();
      am.gain.value = 0.55;
      const lfo = c.createOscillator();
      lfo.frequency.value = 52;
      const lg = c.createGain();
      lg.gain.value = 0.45;
      lfo.connect(lg);
      lg.connect(am.gain);
      const sw = c.createGain();
      sw.gain.value = 0.7;
      const slow = c.createOscillator();
      slow.frequency.value = 0.085;
      const sg = c.createGain();
      sg.gain.value = 0.3;
      slow.connect(sg);
      sg.connect(sw.gain);
      const g = c.createGain();
      g.gain.value = 0;
      s.connect(f);
      f.connect(am);
      am.connect(sw);
      sw.connect(g);
      g.connect(this.amb);
      s.start();
      lfo.start();
      slow.start();
      this.cic = { g };
    }
    if (this.cic) this.cic.g.gain.setTargetAtTime(level * 0.05, c.currentTime, 2.5);
  }
  /** Фал звенит о мачту: металлический «дзынь» из нескольких негармоничных призвуков, иногда дважды. */
  clink(t) {
    const c = this.ctx;
    const [out, done] = this.side(0.9);
    const far = rnd(0.3, 1);
    const base = rnd(1400, 2100);
    const hit = (t0, v) => {
      [[1, 1, 0.32], [1.51, 0.5, 0.2], [2.42, 0.35, 0.12], [3.17, 0.2, 0.08]].forEach(([m, k, tau]) => {
        const o = c.createOscillator();
        o.frequency.value = base * m;
        const g = c.createGain();
        g.gain.setValueAtTime(0, t0);
        g.gain.linearRampToValueAtTime(v * k * far, t0 + 0.002);
        g.gain.setTargetAtTime(0, t0 + 0.002, tau);
        o.connect(g);
        g.connect(out);
        o.start(t0);
        o.stop(t0 + tau * 7);
      });
    };
    hit(t, 0.012);
    if (Math.random() < 0.5) hit(t + rnd(0.12, 0.3), 0.008);
    done(3);
  }
  cricket(t) {
    const c = this.ctx;
    for (let i = 0; i < 4; i++) {
      const o = c.createOscillator();
      const g = c.createGain();
      const t0 = t + i * 0.055;
      o.frequency.value = 4300 + Math.random() * 300;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.012 * this.night, t0 + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.04);
      o.connect(g);
      g.connect(this.amb);
      o.start(t0);
      o.stop(t0 + 0.05);
    }
  }
  // короткий тон
  tone(freq, dur, type = 'sine', vol = 0.2, to = null, delay = 0, dest = null) {
    if (!this.ctx) return;
    const c = this.ctx;
    const t = c.currentTime + delay;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(dest || this.sfx);
    o.start(t);
    o.stop(t + dur + 0.02);
  }
  burst(dur, type, f0, f1, vol = 0.3, q = 1, delay = 0, dest = null) {
    if (!this.ctx) return;
    const c = this.ctx;
    const t = c.currentTime + delay;
    const s = this.src();
    const f = c.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f);
    f.connect(g);
    g.connect(dest || this.sfx);
    s.start(t, Math.random());
    s.stop(t + dur + 0.02);
  }
  ui() {
    if (!this.one('ui', { v: 0, vol: 0.3, rate: rnd(0.96, 1.05) })) this.tone(720, 0.05, 'triangle', 0.07);
  }
  /** Открыли журнал, задания, справку — шелест страницы. */
  page() {
    this.one('page', { vol: 0.32, rate: rnd(0.95, 1.08) });
  }
  /** Снимок на открытку. */
  shutter() {
    if (!this.one('shutter', { vol: 0.6 })) this.burst(0.03, 'highpass', 3000, 2000, 0.14);
  }
  cast() {
    if (!this.one('cast', { vol: 0.5, rate: rnd(0.95, 1.06) })) this.burst(0.3, 'bandpass', 500, 2800, 0.22, 1.2);
    this.reelTicks(6, 0.03);
  }
  reelTicks(n, gap) {
    for (let i = 0; i < n; i++) this.tick(i * gap);
  }
  /** Один щелчок катушки: случайный щелчок из записи трещотки, чуть разной высоты. */
  tick(delay = 0) {
    const k = REEL_CLICKS[Math.floor(Math.random() * REEL_CLICKS.length)];
    if (!this.play('reel', { vol: 0.34, rate: 0.9 + Math.random() * 0.24, at: Math.max(0, k - 0.004), dur: 0.042, delay })) this.burst(0.012, 'highpass', 3000, 3000, 0.09, 1, delay);
  }
  /** Трещотка фрикциона: рыба стягивает леску. k — сила от 0 до 1 (0 — тихо). Без записи звука нет. */
  drag(k) {
    if (!this.ctx) return;
    const c = this.ctx;
    if (!this.dragN) {
      const b = this.buf.reel;
      if (!b || k <= 0) return;
      const s = c.createBufferSource();
      s.buffer = b;
      s.loop = true;
      s.loopStart = REEL_CLICKS[0];
      s.loopEnd = REEL_CLICKS[REEL_CLICKS.length - 1];
      const g = c.createGain();
      g.gain.value = 0;
      s.connect(g);
      g.connect(this.sfx);
      s.start(0, s.loopStart);
      this.dragN = { s, g, idle: 0 };
    }
    const d = this.dragN;
    d.g.gain.setTargetAtTime(k * 0.3, c.currentTime, 0.04);
    d.s.playbackRate.setTargetAtTime(0.85 + k * 0.45, c.currentTime, 0.08);
    // долго молчит — убираем источник, чтобы не крутился зря
    d.idle = k > 0 ? 0 : d.idle + 1;
    if (d.idle > 240) {
      d.s.stop();
      this.dragN = null;
    }
  }
  splash(p = 1, vol = 1) {
    // запись всплеска: крупный — ниже и громче, мелкий — выше и тише; каждый раз чуть другой
    const pp = Math.min(1.3, p);
    if (this.play('splash', { vol: (0.2 + 0.55 * pp) * vol, rate: (1.32 - 0.4 * pp) * (0.94 + Math.random() * 0.12) })) {
      if (p > 0.7) this.tone(120, 0.2, 'sine', 0.14 * p * vol, 55);
      return;
    }
    this.burst(0.35 + p * 0.25, 'bandpass', 2200, 500, 0.28 * p * vol, 0.8);
    this.tone(150, 0.16, 'sine', 0.2 * p * vol, 60);
  }
  /** Поплавок или приманка упали на воду. */
  plop() {
    if (!this.play('plop', { vol: 0.75, rate: 0.94 + Math.random() * 0.12 })) this.splash(0.5);
  }
  nibble() {
    if (!this.one('nibble', { vol: 0.42, rate: rnd(0.94, 1.08) })) this.tone(640, 0.05, 'sine', 0.09, 420);
  }
  bite() {
    // сигнал поклёвки — синтез: его надо узнавать сразу; под ним — запись: поплавок ушёл под воду
    this.tone(880, 0.28, 'sine', 0.26);
    this.tone(1320, 0.35, 'sine', 0.2, null, 0.08);
    if (!this.one('bite', { vol: 0.6 })) this.splash(0.5);
  }
  hook() {
    if (this.one('hook', { vol: 0.62, rate: rnd(0.96, 1.05) })) return this.tone(330, 0.12, 'triangle', 0.09, 660);
    this.burst(0.14, 'bandpass', 900, 2600, 0.22, 2);
    this.tone(330, 0.12, 'triangle', 0.16, 660);
  }
  /** Рыба рванула или забилась у поверхности. p — сила от 0 до 1. */
  thrash(p = 0.6) {
    if (!this.one('thrash', { vol: 0.3 + 0.35 * p, rate: rnd(0.92, 1.08) })) this.splash(p);
  }
  /** Рыба вытащена: подсак из воды или, если подсака нет, хвостом по доскам. */
  landed(net) {
    if (net) return this.one('net', { vol: 0.5, rate: rnd(0.96, 1.05) });
    if (this.one('flop', { vol: 0.42 })) this.one('flop', { vol: 0.3, delay: rnd(0.22, 0.34) });
  }
  /** Улов лёг в садок. */
  keep() {
    this.one('keep', { vol: 0.5, rate: rnd(0.96, 1.05) });
  }
  warn() {
    this.tone(554, 0.09, 'square', 0.07); // до-диез: в ре мажоре звучит настороженно, но не фальшиво
    this.tone(554, 0.09, 'square', 0.07, null, 0.13);
  }
  /** Легенда собралась с силами: низкий гул и всплеск. */
  rage() {
    this.play('splash', { vol: 0.85, rate: 0.6 }); // тот же всплеск, но ниже и тяжелее
    this.tone(70, 0.7, 'sawtooth', 0.22, 38);
    this.tone(140, 0.5, 'triangle', 0.16, 60, 0.04);
    this.burst(0.7, 'lowpass', 900, 200, 0.3, 0.7);
  }
  /** Рыба залегла на дно: глухой удар. */
  stuck() {
    this.tone(95, 0.22, 'sine', 0.24, 55);
    this.burst(0.12, 'lowpass', 400, 160, 0.16);
    this.one('bubbles', { vol: 0.36, rate: rnd(0.9, 1.05), delay: 0.08 });
  }
  /** Оторвали от дна. */
  unstuck() {
    this.tone(260, 0.12, 'triangle', 0.14, 520);
    this.splash(0.5);
  }
  /** Леска зашла за камни: скрежет и звон. */
  wrap() {
    if (this.one('scrape', { vol: 0.5, rate: rnd(0.95, 1.08) })) return;
    this.burst(0.22, 'bandpass', 1800, 700, 0.2, 6);
    this.tone(740, 0.2, 'sawtooth', 0.1, 520);
  }
  /** Свеча: короткий сигнал «отпусти». */
  leap() {
    this.tone(980, 0.07, 'square', 0.08);
    this.tone(740, 0.12, 'square', 0.08, null, 0.08);
  }
  snap() {
    if (this.play('snap', { vol: 0.8 })) return this.tone(180, 0.3, 'sine', 0.2, 70, 0.04);
    this.tone(1100, 0.16, 'sawtooth', 0.22, 160);
    this.burst(0.12, 'highpass', 2000, 800, 0.2);
    this.tone(180, 0.3, 'sine', 0.2, 70, 0.05);
  }
  fail() {
    this.tone(330, 0.18, 'triangle', 0.16, 220);
    this.tone(220, 0.3, 'triangle', 0.14, 150, 0.16);
  }
  catch(rar = 0) {
    const notes = [587.3, 740, 880, 1174.7, 1480, 1760, 2349.3]; // ре мажор — в тон музыке
    const n = 3 + Math.min(4, rar);
    for (let i = 0; i < n; i++) this.tone(notes[i], 0.22 + (i === n - 1 ? 0.3 : 0), 'triangle', 0.16, null, i * 0.085);
    if (rar >= 3) for (let i = 0; i < 6; i++) this.tone(2000 + Math.random() * 2000, 0.12, 'sine', 0.05, null, 0.5 + i * 0.07);
  }
  coin(n = 1) {
    for (let i = 0; i < Math.min(5, n); i++) {
      // запись звона монеты: несколько подряд, каждая чуть выше — горсть
      if (this.one('coin', { vol: 0.3, rate: 0.96 + i * 0.05 + Math.random() * 0.04, delay: i * 0.075 })) continue;
      this.tone(1319, 0.07, 'square', 0.06, null, i * 0.07);
      this.tone(1760, 0.16, 'square', 0.06, null, i * 0.07 + 0.05);
    }
  }
  buy() {
    if (this.one('buy', { vol: 0.5 })) return;
    this.tone(660, 0.08, 'triangle', 0.14);
    this.tone(990, 0.2, 'triangle', 0.14, null, 0.08);
    this.burst(0.06, 'highpass', 4000, 4000, 0.1, 1, 0.02);
  }
  /** Задание выполнено: колокольчики. Запись звучит в до мажоре — играем её на тон выше, в ре мажоре, в тон музыке. */
  jingle() {
    this.one('jingle', { vol: 0.34, rate: 1.1225 });
  }
  /** Турнир объявлен: рында. Чуть ниже записи — главный тон приходится на си, в ре мажоре он на месте. */
  bell() {
    if (this.one('bell', { vol: 0.45, rate: 0.956 })) return;
    this.tone(523, 0.12, 'triangle', 0.14);
    this.tone(784, 0.2, 'triangle', 0.14, null, 0.14);
  }
  /** Турнир начался: гудок. Запись настроена на фа-диез (на пятую долю тона выше — опускаем). */
  horn() {
    if (!this.one('horn', { vol: 0.42, rate: 0.9874 })) this.tone(880, 0.3, 'triangle', 0.16);
  }
  /** Лодка покачивается: скрип дерева. */
  creak() {
    this.one('creak', { vol: rnd(0.16, 0.28), rate: rnd(0.9, 1.1), pan: rnd(-0.3, 0.3) });
  }
  level() {
    [587.3, 740, 880, 1174.7, 880, 1174.7, 1480].forEach((f, i) => this.tone(f, 0.2, 'triangle', 0.15, null, i * 0.09)); // ре мажор — в тон музыке
  }
  error() {
    if (!this.one('error', { vol: 0.42 })) this.tone(170, 0.14, 'sawtooth', 0.08);
  }
  step(wood, heavy) {
    if (!this.ctx) return;
    // записи: доски причала и песок, по нескольку разных шагов; heavy — спрыгнул или шагнул в лодку
    const side = rnd(-0.12, 0.12);
    if (wood && heavy && this.one('land', { vol: 0.5, rate: rnd(0.92, 1.06) })) return;
    if (wood && !heavy && this.one('step_wood', { vol: 0.3, rate: rnd(0.93, 1.08), pan: side })) return;
    if (!wood && this.one('step_sand', { vol: heavy ? 0.5 : 0.24, rate: heavy ? rnd(0.78, 0.88) : rnd(0.94, 1.1), pan: side })) return;
    if (wood) {
      this.burst(0.07, 'lowpass', 300, 140, heavy ? 0.5 : 0.28, 1.5);
      this.burst(0.02, 'bandpass', 1500, 900, 0.05, 2);
    } else this.burst(0.09, 'bandpass', 900, 500, heavy ? 0.16 : 0.09, 0.7);
  }
  /**
   * Лодка ударилась о преграду. p — сила удара: 0 — едва задели, 1 — на полном ходу.
   * Сильный удар — один и тяжёлый: запись, под ней низкий толчок, следом брызги и откат волны; море и музыка на миг
   * отступают. Слабый — тот же звук, но глухо и тихо. Если лодку и дальше толкают в ту же преграду, удары подряд —
   * только глухие и редкие: одинаковые громкие удары один за другим слышатся как стук в дверь.
   * Чужая лодка: vol — насколько удар слышен отсюда (1 — мы в ней, меньше — он в стороне: тише и глуше), pan — с какой он
   * стороны, from — чья лодка: удары подряд у каждой считаются отдельно.
   * Возвращает 2 — прозвучал сильный удар, 1 — глухой, 0 — тишина.
   */
  thud(p = 1, { vol = 1, pan = 0, from = 0 } = {}) {
    if (!this.ctx) return 0;
    const t = this.ctx.currentTime;
    const S = from ? this.thudFrom[from] || (this.thudFrom[from] = {}) : this;
    const again = t - (S.thudAt ?? -9) < THUD_AGAIN;
    S.thudAt = t;
    if (again && t - (S.thudHeard ?? -9) < THUD_GAP) return 0; // всё ещё упираемся: толчки слышны не чаще, чем раз в секунду с небольшим
    S.thudHeard = t;
    if (vol <= 0.004) return 0;
    // со стороны: всё вместе тише, глуше и с той стороны, где лодка
    const dest = vol < 0.995 || pan ? this.via(vol, pan, vol < 0.9 ? 600 + 9000 * vol : 0) : null;
    if (p > THUD_HARD && !again) {
      const rec = this.one('bump', { vol: 0.5 + 0.5 * p, rate: 1.04 - 0.12 * p, dest });
      // низкий толчок под записью: маленькие динамики его не передадут, а в наушниках и колонках удар от него «весит»
      this.tone(74 - 14 * p, 0.42, 'sine', (rec ? 0.3 : 0.45) * (0.55 + 0.45 * p), 34, 0.005, dest);
      if (!rec) this.burst(0.2, 'lowpass', 300, 80, 0.6 * p, 1.2, 0, dest);
      // вода — та же запись всплеска. Брызги идут с самого громкого её места и сразу вместе с ударом: гаснут хвостом за ним,
      // а не всплёскивают отдельно. Следом волна откатывается от борта: ниже, медленнее и с плавным началом — без второго «удара».
      if (this.play('splash', { vol: 0.16 + 0.3 * p, rate: rnd(0.74, 0.84), at: 0.14, delay: 0.01, dest })) this.play('splash', { vol: 0.08 + 0.16 * p, rate: rnd(0.54, 0.62), delay: rnd(0.2, 0.28), fin: 0.22, dest });
      else this.burst(0.4, 'bandpass', 1500, 400, 0.14 * p, 0.8, 0.05, dest);
      // чем дальше удар, тем меньше он заслоняет остальное
      if (vol > 0.3) this.duck(1 - (0.28 + 0.24 * p) * vol, 0.5);
      return 2;
    }
    // слабый удар и удары подряд: тот же звук, но глухо и тихо
    const v = (again ? 0.14 : 0.22) + 0.34 * p;
    if (this.one('bump', { vol: v, rate: 0.9, lp: 420 + 600 * p, dest })) return 1;
    this.burst(0.14, 'lowpass', 240, 90, 0.5 * v, 1.2, 0, dest);
    this.tone(95, 0.2, 'sine', 0.3 * v, 48, 0, dest);
    return 1;
  }
  /** Море, ветер и музыка на миг отступают (до доли k) и возвращаются за dur секунд: громкое событие слышно отчётливее. */
  duck(k = 0.6, dur = 0.5) {
    if (!this.ctx) return;
    const g = this.back.gain;
    const t = this.ctx.currentTime;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(k, t + 0.03);
    g.setTargetAtTime(1, t + 0.12, dur / 3);
  }
  /**
   * Мотор чужой лодки неподалёку: k — её ход от 0 (холостой) до 1 (полный), меньше нуля — рядом никого; d — сколько до неё
   * метров, side — левее (−1) или правее (1) от взгляда. Та же запись, что у своего мотора, но звучит сама по себе.
   * Без записи чужой мотор не слышен.
   */
  motorNear(k, d = 0, side = 0) {
    if (!this.ctx) return;
    const a = k < 0 ? 0 : Math.max(0, 1 - d / MOTOR_FAR);
    const kk = Math.max(0, Math.min(1, k));
    const dz = this.motorLoop === 'diesel';
    this.bed(this.motorLoop || 'motor', a * a * (0.3 + 0.45 * kk), { key: 'motor2', rate: dz ? 0.86 + 0.32 * kk : 0.78 + 0.5 * kk, pan: side * Math.min(1, d / 6) * 0.75, sfx: true, tc: 0.25 });
  }
  /** Игрок ушёл из мира — в лобби или в меню: звуки мест и чужих лодок смолкают. */
  hush() {
    if (!this.ctx) return;
    for (const k of ['waterfall', 'fire']) this.bed(k, 0, { tc: 0.3 });
    this.motorNear(-1);
  }
  /** Подвесной мотор: k от 0 (холостой ход) до 1 (полный); k < 0 — заглушить. */
  motor(k) {
    if (!this.ctx) return;
    const c = this.ctx;
    const t = c.currentTime;
    // запись мотора: на холостом ходу — ниже и тише, на полном — выше и громче. Пока её нет — синтез
    // у катера — дизель (motorLoop = 'diesel'): ниже и ровнее, высоту с ходом меняет меньше
    const dz = this.motorLoop === 'diesel';
    const rec = this.bed(this.motorLoop || 'motor', k < 0 ? 0 : 0.3 + 0.45 * k, { key: 'motor', rate: dz ? 0.86 + 0.32 * Math.max(0, k) : 0.78 + 0.5 * Math.max(0, k), sfx: true, tc: 0.15 });
    if (k < 0 || rec) {
      const e = this.eng;
      if (!e) return;
      this.eng = null;
      e.g.gain.setTargetAtTime(0, t, 0.12);
      e.lg.gain.setTargetAtTime(0, t, 0.08);
      e.ng.gain.setTargetAtTime(0, t, 0.12);
      setTimeout(() => {
        for (const n of [e.o, e.o2, e.lfo, e.n]) n.stop();
      }, 700);
      return;
    }
    if (!this.eng) {
      // два генератора через фильтр — гул; громкость дрожит с частотой вспышек — «тарахтение»; шум — вода за кормой
      const o = c.createOscillator();
      o.type = 'sawtooth';
      const o2 = c.createOscillator();
      o2.type = 'square';
      const f = c.createBiquadFilter();
      f.type = 'lowpass';
      f.Q.value = 1.4;
      const g = c.createGain();
      g.gain.value = 0;
      const lfo = c.createOscillator();
      lfo.type = 'square';
      const lg = c.createGain();
      lfo.connect(lg);
      lg.connect(g.gain);
      o.connect(f);
      o2.connect(f);
      f.connect(g);
      g.connect(this.sfx);
      const n = this.src(true);
      const nf = c.createBiquadFilter();
      nf.type = 'bandpass';
      nf.frequency.value = 700;
      nf.Q.value = 0.6;
      const ng = c.createGain();
      ng.gain.value = 0;
      n.connect(nf);
      nf.connect(ng);
      ng.connect(this.sfx);
      for (const x of [o, o2, lfo, n]) x.start();
      this.eng = { o, o2, f, g, lfo, lg, n, ng };
    }
    const e = this.eng;
    const hz = 34 + k * 58;
    e.o.frequency.setTargetAtTime(hz, t, 0.12);
    e.o2.frequency.setTargetAtTime(hz * 0.5, t, 0.12);
    e.lfo.frequency.setTargetAtTime(9 + k * 30, t, 0.12);
    e.f.frequency.setTargetAtTime(240 + k * 820, t, 0.12);
    e.g.gain.setTargetAtTime(0.045 + k * 0.07, t, 0.1);
    e.lg.gain.setTargetAtTime(0.022 + k * 0.012, t, 0.1);
    e.ng.gain.setTargetAtTime(k * k * 0.1, t, 0.15);
  }
  /**
   * Шум дождя: k — сила от 0 до 1 (0 — тихо). Шелест капель и глухой гул под ним; ветер добавляет свист.
   * bliz — метель (0…1): свой записанный вой ветра со снегом, обычный ветер под ним тише.
   */
  rain(k, wind = 0, bliz = 0) {
    if (!this.ctx) return;
    const c = this.ctx;
    const t = c.currentTime;
    // записи: дождь и ветер. Ветер слышен и без дождя, когда дует заметно
    const recRain = this.bed('rain', k < 0.02 ? 0 : k * 0.62, { tc: 0.6 });
    this.blizK = bliz;
    const recBliz = this.bed('blizzard', bliz * 0.62, { tc: 2 });
    const recWind = this.bed('wind', Math.max(0, wind - 0.25) * 0.55 * (recBliz ? 1 - 0.65 * bliz : 1), { tc: 1.5 });
    // гром: в сильный дождь, где-то вдалеке, каждый раз на другом расстоянии. Без записи грома нет
    if (k > 0.55) {
      if (!this.thunderAt) this.thunderAt = t + rnd(8, 30);
      else if (t > this.thunderAt) {
        this.thunderAt = t + rnd(28, 75);
        this.one('thunder', { vol: rnd(0.3, 0.8), rate: rnd(0.82, 1.08), pan: rnd(-0.6, 0.6), amb: true });
      }
    } else this.thunderAt = 0;
    if (recRain) {
      const r = this.rainN;
      if (!r) return;
      // запись дождя загрузилась — синтез уходит (свист ветра остаётся, пока нет записи ветра)
      for (const g of [r.hi, r.mid, r.low]) g.gain.setTargetAtTime(0, t, 0.5);
      r.wind.gain.setTargetAtTime(recWind ? 0 : Math.max(0, wind - 0.3) * 0.05, t, 1.2);
      return;
    }
    if (!this.rainN) {
      if (k < 0.02) return;
      const mk = (type, freq, q) => {
        const s = this.src(true);
        const f = c.createBiquadFilter();
        f.type = type;
        f.frequency.value = freq;
        f.Q.value = q;
        const g = c.createGain();
        g.gain.value = 0;
        s.connect(f);
        f.connect(g);
        g.connect(this.amb);
        s.start(0, Math.random() * 1.5);
        return g;
      };
      this.rainN = { hi: mk('highpass', 2600, 0.4), mid: mk('bandpass', 900, 0.5), low: mk('lowpass', 220, 0.6), wind: mk('bandpass', 520, 2.2) };
    }
    const r = this.rainN;
    r.hi.gain.setTargetAtTime(k * 0.085, t, 0.5);
    r.mid.gain.setTargetAtTime(k * 0.11, t, 0.5);
    r.low.gain.setTargetAtTime(k * 0.14, t, 0.5);
    r.wind.gain.setTargetAtTime(recWind ? 0 : Math.max(0, wind - 0.3) * 0.05, t, 1.2);
  }
  /**
   * Звук места: водопад, костёр. d — расстояние до него, far — откуда он уже слышен, side — левее (−1) или правее (1)
   * от взгляда. Без записи такого звука нет.
   */
  place(name, d, far, vol, side = 0) {
    const k = Math.max(0, 1 - d / far);
    this.bed(name, vol * k * k, { pan: side * Math.min(1, d / 6) * 0.75, tc: 0.3 });
  }
  /** Скрип лески: громче и выше с натяжением. T < 0 — выключить. */
  strain(T) {
    if (!this.ctx) return;
    const c = this.ctx;
    if (T < 0) {
      if (this.tension) {
        this.tension.g.gain.setTargetAtTime(0, c.currentTime, 0.05);
        const o = this.tension.o;
        setTimeout(() => o.stop(), 300);
        this.tension = null;
      }
      return;
    }
    if (!this.tension) {
      const o = c.createOscillator();
      o.type = 'sawtooth';
      const f = c.createBiquadFilter();
      f.type = 'bandpass';
      f.Q.value = 6;
      const g = c.createGain();
      g.gain.value = 0;
      o.connect(f);
      f.connect(g);
      g.connect(this.sfx);
      o.start();
      this.tension = { o, f, g };
    }
    const k = Math.max(0, (T - 0.55) / 0.45);
    // в бою с гигантом, легендой или чудищем тугая леска звенит, а удилище стонет — запись, не чаще раза в 3,5 с
    if (this.bigFight && T > 0.84 && c.currentTime - (this.strainAt || 0) > 3.5) {
      if (this.one('rod_strain', { vol: 0.25 + 0.5 * Math.min(1, (T - 0.84) / 0.12), rate: rnd(0.95, 1.06) })) this.strainAt = c.currentTime;
    }
    this.tension.o.frequency.setTargetAtTime(70 + T * 150, c.currentTime, 0.05);
    this.tension.f.frequency.setTargetAtTime(500 + T * 1600, c.currentTime, 0.05);
    this.tension.g.gain.setTargetAtTime(k * k * 0.11, c.currentTime, 0.05);
  }
}
