// ОХОТА — звери долины: стада, распорядок дня, чутьё, бегство, раны, следы. Чистая модель без отрисовки:
// в комнате её ведёт сервер (у всех охотников звери общие), в одиночной охоте — браузер игрока.
//
// Стадо живёт вокруг своей «точки сбора»: по распорядку дня она переходит с места на место (пастбище, водопой,
// укрытие), а звери держатся вокруг неё — пасутся, поднимают головы, бредут. Каждый зверь слушает, смотрит и чует:
// шум шагов, движение на открытом месте и запах по ветру копят тревогу; насторожился один — насторожится стадо,
// вспугнут один — срывается всё стадо и уходит лесом. Путь ищется по сетке проходимости долины (глубокую реку звери
// обходят через брод).
import { clamp, rng, hashStr, angDiff, TAU } from './noise.js';
import { ANIMALS, ANIMAL_BY_ID, RIFLES, CALLS } from './data.js';
import { rollAnimal, shotResult, makeTrophy, DRIVE_R, DRIVE_KEEP } from './logic.js';
import { landOf } from './lands.js';

/** Что делает зверь (по этому числу браузер выбирает движение модели). */
export const ST = { graze: 0, walk: 1, idle: 2, alert: 3, flee: 4, trot: 5, drink: 6, rest: 7, dead: 8, limp: 9, attack: 10, dying: 11, bugle: 12, spar: 13 };
export const SP_INDEX = Object.fromEntries(ANIMALS.map((a, i) => [a.id, i]));
/** Флажки зверя в снимке. */
export const AF = { wounded: 1, called: 2, blood: 4 };
const GUN_FLEE = 260; // выстрел срывает с места всё зверьё в этом радиусе, м
const GUN_HEAR = 420; // дальше — только настораживает
const SOUND = 340; // скорость звука, м/с: выстрел доходит до зверя не сразу
const TRACK_MAX = 900;
const TRACK_LIFE = 30 * 60; // след держится полчаса
const CARCASS_LIFE = 12 * 60;

// ── сетка проходимости ──
const NC = 5;
const NX0 = -290, NZ0 = -290;
const NW = 117, NH = 115;
// у каждой локации своя сетка: считается один раз, когда на локации появляется первое стадо
const NAVS = new Map();
/** Сетка проходимости и укрытий локации (id — 'ridge', 'taiga'; по умолчанию — кряж). */
export function navOf(id = 'ridge') {
  const L = landOf(id);
  let N = NAVS.get(L);
  if (N) return N;
  const ok = new Uint8Array(NW * NH);
  const cover = new Float32Array(NW * NH);
  for (let j = 0; j < NH; j++)
    for (let i = 0; i < NW; i++) {
      const x = NX0 + i * NC, z = NZ0 + j * NC;
      const h = L.groundH(x, z);
      ok[j * NW + i] = L.valleyD(x, z) < 0 && h > -0.5 && L.slopeAt(x, z, 1.5) < 0.72 && !(L.navBlock && L.navBlock(x, z)) ? 1 : 0;
      cover[j * NW + i] = L.woodK(x, z);
    }
  N = { ok, cover };
  NAVS.set(L, N);
  return N;
}
const ci = (x) => clamp(Math.round((x - NX0) / NC), 0, NW - 1);
const cj = (z) => clamp(Math.round((z - NZ0) / NC), 0, NH - 1);
/** Может ли зверь стоять в точке. N — сетка локации (navOf). */
export function walkable(x, z, N = navOf()) {
  return N.ok[cj(z) * NW + ci(x)] === 1;
}
export const coverAt = (x, z, N = navOf()) => N.cover[cj(z) * NW + ci(x)];
/** Ближайшая проходимая точка к (x, z). */
function snap(x, z, N = navOf()) {
  const i0 = ci(x), j0 = cj(z);
  if (N.ok[j0 * NW + i0]) return [x, z];
  for (let r = 1; r < 14; r++)
    for (let dj = -r; dj <= r; dj++)
      for (let di = -r; di <= r; di++) {
        if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue;
        const i = i0 + di, j = j0 + dj;
        if (i >= 0 && j >= 0 && i < NW && j < NH && N.ok[j * NW + i]) return [NX0 + i * NC, NZ0 + j * NC];
      }
  return [x, z];
}
/** Путь по сетке (A*): список точек [x, z] от старта до цели или null. wood — насколько путь любит лес (бегство). */
export function findPath(x0, z0, x1, z1, wood = 0, N = navOf()) {
  [x0, z0] = snap(x0, z0, N);
  [x1, z1] = snap(x1, z1, N);
  const s = cj(z0) * NW + ci(x0);
  const e = cj(z1) * NW + ci(x1);
  if (s === e) return [[x1, z1]];
  const g = new Float32Array(NW * NH).fill(1e9);
  const from = new Int32Array(NW * NH).fill(-1);
  const closed = new Uint8Array(NW * NH);
  const heap = [];
  const push = (k, f) => {
    heap.push([f, k]);
    let i = heap.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heap[p][0] <= heap[i][0]) break;
      [heap[p], heap[i]] = [heap[i], heap[p]];
      i = p;
    }
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1, r = l + 1;
        let m = i;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i], heap[m]];
        i = m;
      }
    }
    return top[1];
  };
  const ei = e % NW, ej = (e / NW) | 0;
  g[s] = 0;
  push(s, 0);
  let found = false;
  for (let guard = 0; heap.length && guard < 30000; guard++) {
    const k = pop();
    if (closed[k]) continue;
    closed[k] = 1;
    if (k === e) {
      found = true;
      break;
    }
    const i = k % NW, j = (k / NW) | 0;
    for (let dj = -1; dj <= 1; dj++)
      for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const a = i + di, b = j + dj;
        if (a < 0 || b < 0 || a >= NW || b >= NH) continue;
        const n = b * NW + a;
        if (!N.ok[n] || closed[n]) continue;
        if (di && dj && (!N.ok[j * NW + a] || !N.ok[b * NW + i])) continue; // углы не срезаем
        const step = (di && dj ? 1.414 : 1) * (1 + wood * (1 - N.cover[n]));
        const ng = g[k] + step;
        if (ng < g[n]) {
          g[n] = ng;
          from[n] = k;
          push(n, ng + Math.hypot(a - ei, b - ej));
        }
      }
  }
  if (!found) return null;
  const out = [];
  for (let k = e; k !== s && k >= 0; k = from[k]) out.push([NX0 + (k % NW) * NC, NZ0 + ((k / NW) | 0) * NC]);
  out.reverse();
  out[out.length - 1] = [x1, z1];
  // каждую вторую точку можно пропустить: соседние клетки почти на одной прямой
  return out.filter((_, i) => i % 2 === 1 || i === out.length - 1);
}

const hourIn = (h, a, b) => (a <= b ? h >= a && h < b : h >= a || h < b);
/** Строка распорядка на этот час. */
/** Точка на линии, пройденной стаей: s метров назад от точки сбора по её следу. */
function trailAt(G, s) {
  const t = G.trail;
  let px = G.ax, pz = G.az;
  for (let i = t.length - 2; i >= 0; i -= 2) {
    const d = Math.hypot(t[i] - px, t[i + 1] - pz);
    if (d >= s) {
      const k = s / (d || 1);
      return [px + (t[i] - px) * k, pz + (t[i + 1] - pz) * k];
    }
    s -= d;
    px = t[i];
    pz = t[i + 1];
  }
  return [px, pz];
}
function planAt(day, hour) {
  let cur = day[day.length - 1];
  for (const d of day) if (hour >= d[0]) cur = d;
  return cur;
}

export class Herd {
  /**
   * seed — зерно комнаты (у всех в комнате звери одни и те же); hour — который час в долине в момент создания.
   * Перед первым показом модель «проживает» несколько минут: звери расходятся по местам и оставляют следы.
   */
  constructor(seed, hour = 6.4, loc = 'ridge') {
    // рельеф и звери локации: сетка проходимости, места и распорядок стад
    this.loc = loc;
    this.land = landOf(loc);
    this.N = navOf(loc);
    this.r = rng(hashStr(String(seed) + ':herd'));
    this.T = 0;
    this.heard = []; // выстрелы, которые ещё «летят» до зверей: { an, x, z, at, flee }
    this.hour = hour;
    this.list = []; // все звери
    this.byId = new Map();
    this.groups = [];
    this.tracks = [];
    this.trackSeq = 0;
    this.events = [];
    this.nextId = 1;
    this.players = [];
    this.wind = { x: 1, z: 0, k: 0.2 };
    this.wx = { hear: 1, sight: 1, nose: 1 };
    for (const def of this.land.HERDS) {
      const plan = planAt(def.day, hour);
      const [hx, hz, hr] = this.land.HAUNTS[plan[1]];
      const G = { id: def.id, def, mem: [], ax: hx, az: hz, haunt: plan[1], act: plan[2], mode: 'stay', path: null, pi: 0, speed: 0, calmT: 0, roamT: 10 + this.r() * 20, gone: false, alarmAt: null, hr };
      this.groups.push(G);
      for (const sp of def.list) this.spawn(G, sp);
      if (def.only && !def.only.some(([a, b]) => hourIn(hour, a, b))) this.setGone(G, true);
    }
    for (let i = 0; i < 500; i++) this.step(0.6, i * 0.6 - 300, hour, [], this.wx, this.wind);
    this.events.length = 0;
  }

  spawn(G, sp) {
    const a = ANIMAL_BY_ID[sp];
    const st = rollAnimal(sp, this.r(), this.r());
    const ang = this.r() * TAU;
    const d = Math.sqrt(this.r()) * G.def.r;
    let x = G.ax + Math.cos(ang) * d;
    let z = G.az + Math.sin(ang) * d;
    if (!walkable(x, z, this.N)) [x, z] = snap(x, z, this.N);
    const an = {
      id: this.nextId++, sp, g: G, a, w: st.w, q: st.q, x, z, yaw: this.r() * TAU, v: 0, st: ST.graze, t: this.r() * 8,
      ox: Math.cos(ang) * d, oz: Math.sin(ang) * d, alarm: 0, hp: 1, bleed: 0, limp: false, dieAt: 0, deadAt: 0, hit: null, killer: 0,
      threat: null, called: null, senseT: this.r() * 0.3, stepAcc: 0, gone: false, path: null, pi: 0, shots: 0, respawnAt: 0
    };
    this.list.push(an);
    this.byId.set(an.id, an);
    G.mem.push(an);
    return an;
  }
  setGone(G, gone) {
    G.gone = gone;
    for (const an of G.mem) an.gone = gone;
  }

  /** След на земле: место, куда шёл, чей, когда. blood — кровь раненого. */
  track(an, blood = false) {
    this.tracks.push({ i: ++this.trackSeq, x: Math.round(an.x * 10) / 10, z: Math.round(an.z * 10) / 10, yaw: Math.round(an.yaw * 100) / 100, sp: an.sp, g: an.g.id, t: Math.round(this.T), b: blood ? 1 : 0 });
    if (this.tracks.length > TRACK_MAX) this.tracks.splice(0, this.tracks.length - TRACK_MAX);
  }
  tracksAfter(seq) {
    return this.tracks.filter((t) => t.i > seq);
  }

  // ── команды охотников ──
  /**
   * Выстрел: грохот слышит вся долина — но не сразу. Звук идёт 340 м/с, пуля вдвое быстрее: зверь срывается, когда
   * выстрел до него докатился (heard разбирает step). Раньше стадо бросалось бежать в тот же миг, ещё до прилёта
   * пули, и точный выстрел с полусотни метров уходил в бок или мимо.
   * Стадо срывается разом (flee — на всю группу), поэтому и слышит разом: когда грохот дошёл до самого дальнего из
   * своих. Иначе ближний к стрелку зверь поднимал бы стадо раньше, чем пуля долетит до дальнего.
   * T — миг выстрела по часам долины. Его передаёт тот, кто стрелял: this.T — время прошлого шага стада, оно
   * отстаёт на долю шага (0,1 с), а на тридцати метрах это уже весь путь звука.
   */
  shot(x, z, T = this.T) {
    const far = new Map(); // стадо → расстояние до самого дальнего, кто слышит
    const hear = [];
    for (const an of this.list) {
      if (an.st === ST.dead || an.gone) continue;
      const d = Math.hypot(an.x - x, an.z - z);
      if (d >= GUN_HEAR) continue;
      hear.push(an, d);
      if (d > (far.get(an.g) || 0)) far.set(an.g, d);
    }
    for (let i = 0; i < hear.length; i += 2) this.heard.push({ an: hear[i], x, z, at: T + far.get(hear[i].g) / SOUND, flee: hear[i + 1] < GUN_FLEE });
  }
  /** Докатившиеся выстрелы: ближние звери срываются, дальние настораживаются. */
  hearShots(T) {
    let keep = 0;
    for (let i = 0; i < this.heard.length; i++) {
      const h = this.heard[i];
      if (T < h.at) {
        this.heard[keep++] = h;
        continue;
      }
      const an = h.an;
      if (an.st === ST.dead || an.gone) continue;
      if (h.flee) this.scare(an, h.x, h.z, 1.3);
      else {
        an.alarm = Math.max(an.alarm, 0.7);
        an.threat = { x: h.x, z: h.z };
      }
    }
    this.heard.length = keep;
  }
  /**
   * Попадание. zone — куда; rifleId — из чего; dist — с какого расстояния; by — id стрелка, name — его имя.
   * Возвращает { ok, drop, fatal, clean, dmg } или { ok: false }.
   */
  hit(id, zone, rifleId, dist, by, name = '') {
    const an = this.byId.get(id);
    if (!an || an.st === ST.dead || an.gone) return { ok: false };
    const rifle = RIFLES.find((r) => r.id === rifleId) || RIFLES[0];
    const res = shotResult(zone, rifle, an.sp, dist);
    an.shots++;
    an.hp -= res.dmg;
    const fatal = res.fatal || an.hp <= 0;
    // трофей оценивается по первому смертельному попаданию; добивание портит «чистый выстрел»
    if (!an.hit || (fatal && !an.hit.fatal)) an.hit = { zone, dist, clean: res.clean && an.shots === 1, fatal, by, name };
    an.hit.shots = an.shots;
    if (fatal && !an.killer) an.killer = by;
    this.events.push({ t: 'hit', id: an.id, zone, by, drop: res.drop ? 1 : 0, fatal: fatal ? 1 : 0, x: an.x, z: an.z });
    if (res.drop || an.hp <= -0.4) this.kill(an, 0.1);
    else {
      if (fatal) an.dieAt = this.T + clamp(7 * (1.25 - res.dmg), 1.2, 8);
      else an.bleed = Math.max(an.bleed, 0.0035 + 0.011 * res.dmg);
      if (zone === 'leg') an.limp = true;
      an.called = null;
      const shooter = this.players.find((p) => p.id === by);
      this.scare(an, shooter ? shooter.x : an.x + 1, shooter ? shooter.z : an.z, 1.3);
    }
    return { ok: true, ...res, fatal };
  }
  kill(an, delay = 0) {
    if (an.spar) this.endSpar(an.spar, null);
    an.st = ST.dying;
    an.t = 1.4 + delay;
    an.v = 0;
    an.dieAt = 0;
    an.called = null;
  }
  /** Забрать трофей. Возвращает трофей или null. Первую минуту зверь — за стрелком. */
  take(id, by, name = '') {
    const an = this.byId.get(id);
    if (!an || an.st !== ST.dead || an.gone) return null;
    if (an.killer && an.killer !== by && this.T - an.deadAt < 60 && this.players.some((p) => p.id === an.killer)) return null;
    const tr = makeTrophy({ sp: an.sp, w: an.w, q: an.q }, an.hit || { zone: 'body', dist: 0, clean: false }, (an.hit && an.hit.name) || name);
    tr.killer = an.killer;
    tr.drv = an.drv ?? this.driver(an);
    this.remove(an);
    return tr;
  }
  remove(an) {
    an.gone = true;
    an.st = ST.dead;
    an.respawnAt = this.T + 360 + this.r() * 240;
    this.events.push({ t: 'gone', id: an.id });
  }
  /**
   * Загонщик стучит палкой по стволам и кричит: звери в DRIVE_R метрах уходят от него — каждое стадо своей дорогой
   * (подальше от шума, в лес погуще). Ближние срываются сразу, дальние настораживаются и уходят, когда стук ближе.
   * Добытый потом зверь — «из загона» (driver): загонщику доля, отряду — заказ «взять загоном».
   */
  drive(x, z, by) {
    let n = 0;
    for (const an of this.list) {
      if (an.gone || an.st === ST.dead || an.st === ST.dying || an.st === ST.attack) continue;
      const d = Math.hypot(an.x - x, an.z - z);
      if (d > DRIVE_R) continue;
      an.drive = { by, T: this.T };
      an.called = null;
      if (an.spar) this.endSpar(an.spar, null);
      if (d < DRIVE_R * 0.75) this.scare(an, x, z, 1.1);
      else {
        an.alarm = Math.max(an.alarm, 0.75);
        an.threat = { x, z };
      }
      n++;
    }
    this.events.push({ t: 'drive', id: by, x: Math.round(x), z: Math.round(z), n });
    return n;
  }
  /** Кто выгнал зверя загоном (id загонщика), если с тех пор прошло не больше DRIVE_KEEP секунд и добыл его другой. */
  driver(an) {
    const d = an.drive;
    return d && this.T - d.T <= DRIVE_KEEP && d.by !== an.killer ? d.by : 0;
  }
  /** Манок: голос быка-соперника из точки (x, z). Возвращает, сколько быков услышали. */
  call(x, z, callId, by) {
    const c = CALLS.find((k) => k.id === callId) || CALLS[0];
    let heard = 0;
    for (const an of this.list) {
      if (!an.a.call || an.st === ST.dead || an.st === ST.dying || an.gone || an.hp < 1) continue;
      const d = Math.hypot(an.x - x, an.z - z);
      if (d > c.reach) continue;
      heard++;
      if (an.alarm > 0.5) continue; // настороженный бык на голос не идёт
      if (an.called) {
        // зовут снова: подходит ближе; если звать в упор — заподозрит неладное
        an.called.x = x;
        an.called.z = z;
        an.called.until = this.T + 70;
        an.called.stopR = Math.max(24, an.called.stopR - 12);
        if (d < 55) an.alarm += 0.28;
        continue;
      }
      const charm = c.charm * (an.sp === 'king' ? (c.perk === 'king' ? 0.75 : 0.35) : 1);
      if (this.r() > charm) continue;
      an.called = { x, z, by, until: this.T + 90, stopR: 38 + this.r() * 26, answerAt: this.T + 1.5 + this.r() * 3, path: null, pi: 0 };
    }
    return heard;
  }
  /** Вспугнуть зверя (и его стадо) от точки (x, z). */
  scare(an, x, z, level = 1) {
    an.alarm = Math.max(an.alarm, level);
    an.threat = { x, z };
    const G = an.g;
    if (G.mode !== 'flee' || this.T - (G.fleeAt || -99) > 6) this.flee(G, x, z, an);
  }
  flee(G, x, z, from) {
    const live = G.mem.filter((m) => m.st !== ST.dead && m.st !== ST.dying && !m.gone);
    if (!live.length) return;
    const a0 = from || live[0];
    // прочь от угрозы, на свою дистанцию; из нескольких направлений берём то, где лес гуще и путь есть
    const base = Math.atan2(a0.z - z, a0.x - x);
    const dist = a0.a.flee * (0.8 + this.r() * 0.4);
    let best = null;
    for (const da of [0, 0.5, -0.5, 1.0, -1.0, 1.6, -1.6]) {
      for (const k of [1, 0.7, 0.45]) {
        const tx = a0.x + Math.cos(base + da) * dist * k;
        const tz = a0.z + Math.sin(base + da) * dist * k;
        if (!walkable(tx, tz, this.N)) continue;
        const score = k * 1.2 - Math.abs(da) * 0.35 + coverAt(tx, tz, this.N) * 0.5;
        if (!best || score > best.s) best = { s: score, x: tx, z: tz };
      }
      if (best && Math.abs(da) > 0.5 && best.s > 1.2) break;
    }
    if (!best) return;
    const path = a0.a.bird ? [[best.x, best.z]] : findPath(G.ax, G.az, best.x, best.z, 0.8, this.N) || [[best.x, best.z]];
    const again = G.mode === 'flee';
    G.mode = 'flee';
    G.path = path;
    G.pi = 0;
    G.fleeAt = this.T;
    G.calmT = 50 + this.r() * 50;
    for (const m of live) {
      m.alarm = Math.max(m.alarm, 1);
      m.threat = { x, z };
      if (m !== from) m.called = null;
    }
    if (!again) this.events.push({ t: 'flee', g: G.id, sp: a0.sp, n: live.length, x: Math.round(a0.x), z: Math.round(a0.z) });
  }

  /**
   * Шаг модели. T — секунды комнаты, hour — час в долине, players — охотники в мире:
   * [{ id, x, z, noise — шум 0…1,5, vis — заметность 0…1,5, scent — запах 0…1,5 }], wx — погода (hear, sight, nose), wind — ветер.
   */
  step(dt, T, hour, players, wx, wind) {
    this.T = T;
    if (this.heard.length) this.hearShots(T);
    this.hour = hour;
    this.players = players;
    this.wx = wx || this.wx;
    this.wind = wind || this.wind;
    const dark = hourIn(hour, 21.3, 4.6) ? 0.45 : hourIn(hour, 20.4, 5.4) ? 0.7 : 1;
    for (const G of this.groups) this.stepGroup(G, dt, hour);
    for (const an of this.list) {
      if (an.respawnAt && T > an.respawnAt) this.respawn(an);
      if (an.gone) continue;
      this.stepAnimal(an, dt, players, dark);
    }
    // старые следы и туши убираются
    if (this.tracks.length && T - this.tracks[0].t > TRACK_LIFE) this.tracks.shift();
  }
  respawn(an) {
    const G = an.g;
    const i = this.list.indexOf(an);
    if (i >= 0) this.list.splice(i, 1);
    this.byId.delete(an.id);
    G.mem.splice(G.mem.indexOf(an), 1);
    const n = this.spawn(G, an.sp);
    if (G.gone) n.gone = true;
    this.events.push({ t: 'spawn', id: n.id });
  }

  stepGroup(G, dt, hour) {
    const def = G.def;
    if (def.only) {
      const here = def.only.some(([a, b]) => hourIn(hour, a, b));
      if (here === G.gone) {
        // легендарный зверь приходит и уходит незаметно — когда на него никто не смотрит и он не ранен
        const busy = G.mem.some((m) => m.st === ST.dead || m.st === ST.dying || m.hp < 1 || m.alarm > 0.3);
        if (!busy) {
          this.setGone(G, !here);
          if (here) {
            const plan = planAt(def.day, hour);
            [G.ax, G.az] = this.land.HAUNTS[plan[1]];
            G.haunt = plan[1];
            G.act = plan[2];
            G.mode = 'stay';
            for (const m of G.mem) [m.x, m.z] = snap(G.ax + m.ox, G.az + m.oz, this.N);
          }
        }
      }
      if (G.gone) return;
    }
    const live = G.mem.filter((m) => m.st !== ST.dead && m.st !== ST.dying && !m.gone);
    if (!live.length) return;
    const slow = Math.min(...live.map((m) => (m.limp ? m.a.run * 0.4 : m.a.run)));
    if (G.mode === 'flee') {
      this.advance(G, slow * 0.82, dt);
      if (!G.path) {
        G.mode = 'stay';
        G.act = 'rest';
        G.wary = this.T + G.calmT;
      }
      return;
    }
    if (G.wary && this.T < G.wary) return; // после бегства стоят и слушают
    G.wary = 0;
    const plan = planAt(def.day, hour);
    if (G.mode === 'stay') {
      if (plan[1] !== G.haunt) {
        const [hx, hz, hr] = this.land.HAUNTS[plan[1]];
        const a = this.r() * TAU, d = Math.sqrt(this.r()) * hr * 0.6;
        const path = findPath(G.ax, G.az, hx + Math.cos(a) * d, hz + Math.sin(a) * d, 0.25, this.N);
        G.haunt = plan[1];
        G.hr = hr;
        if (path) {
          G.mode = 'go';
          G.path = path;
          G.pi = 0;
          G.next = plan[2];
        } else G.act = plan[2];
      } else {
        G.act = plan[2];
        // на месте стадо понемногу смещается; лиса и волки бродят шире и чаще
        G.roamT -= dt;
        if (G.roamT <= 0) {
          const roam = G.act === 'roam';
          G.roamT = roam ? 14 + this.r() * 22 : 40 + this.r() * 70;
          if (G.act !== 'rest' || roam) {
            const [hx, hz, hr] = this.land.HAUNTS[G.haunt];
            const a = this.r() * TAU, d = Math.sqrt(this.r()) * hr * (roam ? 1.3 : 0.8);
            const tx = hx + Math.cos(a) * d, tz = hz + Math.sin(a) * d;
            if (walkable(tx, tz, this.N)) {
              const path = findPath(G.ax, G.az, tx, tz, 0, this.N);
              if (path && path.length < 26) {
                G.mode = 'go';
                G.path = path;
                G.pi = 0;
                G.next = G.act;
              }
            }
          }
        }
      }
    } else if (G.mode === 'go') {
      const sp = live[0].a;
      this.advance(G, G.next === 'roam' ? sp.walk * 1.25 : sp.walk * 0.92, dt);
      if (!G.path) {
        G.mode = 'stay';
        G.act = G.next || plan[2];
      }
    }
  }
  /** Точка сбора идёт по своему пути. */
  advance(G, speed, dt) {
    let left = speed * dt;
    while (G.path && left > 0) {
      const p = G.path[G.pi];
      const dx = p[0] - G.ax, dz = p[1] - G.az;
      const d = Math.hypot(dx, dz);
      if (d <= left) {
        G.ax = p[0];
        G.az = p[1];
        left -= d;
        if (++G.pi >= G.path.length) G.path = null;
      } else {
        G.ax += (dx / d) * left;
        G.az += (dz / d) * left;
        G.hx = dx / d;
        G.hz = dz / d;
        left = 0;
      }
    }
    G.speed = speed;
    // стая идёт след в след: помним, где прошла точка сбора (по метру), — каждый волк идёт по этой линии
    if (G.def.file) {
      const t = (G.trail ||= []);
      const n = t.length;
      if (!n || Math.hypot(G.ax - t[n - 2], G.az - t[n - 1]) > 1) {
        t.push(G.ax, G.az);
        if (t.length > 80) t.splice(0, 2);
      }
    }
  }

  stepAnimal(an, dt, players, dark) {
    const a = an.a;
    const G = an.g;
    const T = this.T;
    if (an.st === ST.dead) {
      if (T - an.deadAt > CARCASS_LIFE) this.remove(an);
      return;
    }
    if (an.st === ST.dying) {
      an.t -= dt;
      if (an.t <= 0) {
        an.st = ST.dead;
        an.deadAt = T;
        an.v = 0;
        an.drv = this.driver(an); // загонщик запоминается в миг смерти: трофей могут взять и позже
        this.events.push({ t: 'die', id: an.id, sp: an.sp, by: an.killer, drv: an.drv, w: an.w, x: Math.round(an.x * 10) / 10, z: Math.round(an.z * 10) / 10 });
      }
      return;
    }
    // раны
    if (an.dieAt && T >= an.dieAt) return this.kill(an);
    if (an.bleed > 0) {
      an.hp -= an.bleed * dt;
      if (an.hp <= 0) {
        if (!an.killer && an.hit) an.killer = an.hit.by;
        return this.kill(an);
      }
    }

    // ── чутьё: раз в четверть секунды ──
    an.senseT -= dt;
    if (an.senseT <= 0) {
      const sdt = 0.25;
      an.senseT += sdt;
      let stim = 0;
      for (const p of players) {
        const dx = p.x - an.x, dz = p.z - an.z;
        const d = Math.hypot(dx, dz) || 0.01;
        let s = 0;
        // заяц в лёжке подпускает близко (чует вполовину), глухарь, пока «точит», глух и почти слеп
        // быки, сцепившись рогами, тоже: слух и глаза — вполовину
        const tight = (a.hide && G.mode !== 'flee' ? 0.5 : 1) * (an.spar ? 0.45 : 1);
        // слух: шаги; бег слышно далеко, крадущегося — в упор
        const hr = a.hear * (p.noise || 0) * this.wx.hear * tight * (an.deaf ? 0 : 1);
        if (d < hr) s += 2.6 * (1 - d / hr);
        // зрение: движение на открытом месте; в лесу, в сумерках и пригнувшись охотник заметен хуже
        const sr = a.sight * (p.vis ?? 1) * this.wx.sight * dark * (1 - 0.45 * coverAt(p.x, p.z, this.N)) * (1 - 0.3 * coverAt(an.x, an.z, this.N)) * tight * (an.deaf ? 0.35 : 1);
        // крадущийся или замерший охотник не только виден с меньшего расстояния, но и тревожит слабее
        if (d < sr) s += 0.42 * clamp(p.vis ?? 1, 0.3, 1.5) * Math.pow(1 - d / sr, 1.4) + (d < 22 ? 0.9 * (1 - d / 22) : 0);
        // нюх: запах несёт ветром — зверь чует, если стоит под ветром от охотника (или совсем рядом)
        const down = (-dx * this.wind.x + -dz * this.wind.z) / d; // 1 — зверь точно под ветром
        const nr = a.nose * (p.scent ?? 1) * this.wx.nose * (0.55 + 1.3 * this.wind.k);
        const cone = clamp((down - 0.74) / 0.2, 0, 1);
        if (d < nr * cone) s += 0.55 * (1 - d / (nr * cone)) + 0.14;
        else if (d < 13 * (p.scent ?? 1)) s += 0.8;
        // подошли к лёжке вплотную — заяц срывается из-под ног
        if (a.hide && G.mode !== 'flee' && d < a.hide) s = Math.max(s, 3);
        if (s > 0.02) {
          stim = Math.max(stim, s);
          if (!an.threat || s > (an.threatS || 0) * 0.7) {
            an.threat = { x: p.x, z: p.z, p: p.id };
            an.threatS = s;
          }
        }
      }
      // слабое раздражение (неподвижная фигура вдали) тревогу не копит: зверь привык к долине
      const CALM = 0.06;
      if (stim > CALM) an.alarm = Math.min(1.4, an.alarm + (stim - CALM) * sdt * (an.called ? 0.75 : 1));
      else {
        an.alarm = Math.max(0, an.alarm - a.calm * sdt * (G.mode === 'flee' ? 0.3 : 1));
        an.threatS = 0;
      }
      // тревога передаётся стаду: насторожился один — поднимают головы все
      if (an.alarm > 0.45) for (const m of G.mem) if (m !== an && m.alarm < Math.min(0.7, an.alarm - 0.25) && !m.gone && m.st !== ST.dead) (m.alarm += 0.1), (m.threat = m.threat || an.threat);
      if (an.alarm >= 1 && G.mode !== 'flee' && an.threat) {
        // волк в сумерках, раненый кабан, медведь — раненый или застигнутый врасплох (через раз) — бросаются
        const near = an.threat.p && a.fierce && Math.hypot(an.threat.x - an.x, an.threat.z - an.z) < a.fierce;
        const mad = an.hp < 1 || (!a.wounded && (a.predator ? dark < 1 : this.r() < 0.5));
        if (near && mad && !an.limp && G.mode !== 'flee') {
          an.st = ST.attack;
          an.t = a.predator ? 3.5 : 5;
        } else this.scare(an, an.threat.x, an.threat.z, 1);
      }
    }

    // ── голоса: ответ сопернику на гону, вой стаи следом за первым ──
    if (an.voiceAt && T >= an.voiceAt) this.voice(an);
    // идёт к сопернику: держим его на виду, сблизились — сходятся рогами; ушёл, убит, вспугнут — бросаем
    if (an.called && an.called.rival) {
      const c = an.called, R = this.byId.get(c.rival);
      if (!R || R.gone || R.st === ST.dead || R.st === ST.dying || R.g.mode === 'flee' || R.hp < 1 || R.spar) an.called = null;
      else {
        if (Math.hypot(R.x - c.x, R.z - c.z) > 12) {
          c.x = R.x;
          c.z = R.z;
          c.path = null;
        }
        if (Math.hypot(R.x - an.x, R.z - an.z) < 12 && R.alarm < 0.4 && an.alarm < 0.4) this.startSpar(an, R);
      }
    }
    if (an.spar && (G.mode === 'flee' || an.alarm > 0.5 || an.hp < 1)) this.endSpar(an.spar, null);

    // ── что делать ──
    let tx = an.x, tz = an.z, speed = 0, st = an.st;
    const deaf = an.deaf;
    an.deaf = false;
    if (an.st === ST.attack) {
      const p = players.find((q) => q.id === (an.threat && an.threat.p));
      an.t -= dt;
      if (!p || an.t <= 0) {
        an.st = ST.idle;
        this.scare(an, an.threat.x, an.threat.z, 1.2);
      } else {
        tx = p.x;
        tz = p.z;
        speed = a.run * 0.8;
        if (Math.hypot(p.x - an.x, p.z - an.z) < 1.2 + a.L * 0.3) {
          this.events.push({ t: 'bite', id: an.id, sp: an.sp, p: p.id, dmg: a.maul || 28 });
          an.st = ST.idle;
          this.scare(an, p.x, p.z, 1.3);
        }
      }
    } else if (G.mode === 'flee') {
      // место в бегущем стаде: за точкой сбора, россыпью
      tx = G.ax + an.ox * 0.7;
      tz = G.az + an.oz * 0.7;
      const d = Math.hypot(tx - an.x, tz - an.z);
      speed = (an.limp ? a.run * 0.42 : an.hp < 1 ? a.run * 0.78 : a.run) * clamp(d / 6, 0.5, 1.12);
      st = an.limp || an.hp < 0.999 ? ST.limp : ST.flee;
      if (d < 2 && !G.path) {
        speed = 0;
        st = ST.alert;
      }
    } else if (an.spar) {
      // схватка: стоят лоб в лоб, толкаются; середина гуляет вдоль линии рогов — сильный теснит слабого
      const S = an.spar;
      const first = S.a === an.id;
      if (first) this.stepSpar(S, dt);
      const o = an.spar && this.byId.get(first ? S.b : S.a);
      if (o) {
        const gap = (a.L + o.a.L) * 0.25 + 0.1;
        const ca = Math.sin(S.ang), cz = Math.cos(S.ang), k = first ? -1 : 1;
        tx = S.mx + (S.push + k * gap) * ca;
        tz = S.mz + (S.push + k * gap) * cz;
        const d = Math.hypot(tx - an.x, tz - an.z);
        if (d > 0.9) {
          // подходят шагом — лицом к сопернику, он прямо впереди
          speed = d > 3 ? a.walk * 1.4 : a.walk * 0.8;
          st = ST.walk;
        } else {
          // вплотную — переступают, не поворачиваясь: пятятся под напором и давят сами
          const step = Math.min(d, 0.8 * dt);
          if (d > 0.01) {
            const nx = an.x + ((tx - an.x) / d) * step, nz = an.z + ((tz - an.z) / d) * step;
            if (walkable(nx, nz, this.N)) {
              an.x = nx;
              an.z = nz;
            }
          }
          an.yaw += angDiff(an.yaw, first ? S.ang : S.ang + Math.PI) * (1 - Math.exp(-5 * dt));
          st = ST.spar;
        }
      } else st = ST.alert;
    } else if (an.called) {
      const c = an.called;
      if (c.answerAt && T >= c.answerAt) {
        c.answerAt = 0;
        an.st = ST.bugle;
        an.t = 2.6;
        this.events.push({ t: 'bugle', id: an.id, sp: an.sp, x: Math.round(an.x), z: Math.round(an.z), by: c.by });
      }
      const d = Math.hypot(c.x - an.x, c.z - an.z);
      if (an.st === ST.bugle && an.t > 0) {
        an.t -= dt;
        st = ST.bugle;
      } else if (T > c.until || an.alarm > 0.8) {
        an.called = null;
        st = ST.idle;
      } else if (d > c.stopR) {
        if (!c.path || c.pi >= c.path.length) {
          c.path = findPath(an.x, an.z, c.x, c.z, 0.3, this.N);
          c.pi = 0;
          if (!c.path) an.called = null;
        }
        if (c.path) {
          const p = c.path[c.pi];
          tx = p[0];
          tz = p[1];
          if (Math.hypot(tx - an.x, tz - an.z) < 3) c.pi++;
          speed = d > c.stopR + 40 ? a.trot : a.walk * 1.5;
          st = speed > a.walk * 1.8 ? ST.trot : ST.walk;
        }
      } else {
        // вышел на голос: стоит, высматривает соперника, изредка ревёт
        st = ST.alert;
        an.threat = an.threat && an.threatS > 0.2 ? an.threat : { x: c.x, z: c.z };
        an.t -= dt;
        if (an.t < -14 - this.r() * 20 && !c.quiet) {
          an.st = ST.bugle;
          an.t = 2.6;
          st = ST.bugle;
          this.events.push({ t: 'bugle', id: an.id, sp: an.sp, x: Math.round(an.x), z: Math.round(an.z), by: c.by });
        }
      }
    } else if (an.alarm > 0.4) {
      st = ST.alert; // замер и смотрит на то, что его встревожило
    } else if (a.lek && G.act === 'lek' && G.mode !== 'go') {
      // ток: щёлкает (слышит и видит), потом «точит» 2,6–3,3 с — глух; между песнями — пауза
      const S = (an.song ||= { ph: 2, t: 1 + this.r() * 3 });
      S.t -= dt;
      if (S.t <= 0) {
        S.ph = (S.ph + 1) % 3;
        S.t = S.ph === 0 ? 4 + this.r() * 4 : S.ph === 1 ? 2.6 + this.r() * 0.7 : 0.8 + this.r() * 2.2;
        if (S.ph < 2) this.events.push({ t: 'lek', id: an.id, ph: S.ph, d: Math.round(S.t * 10) / 10, x: Math.round(an.x), z: Math.round(an.z) });
      }
      an.deaf = S.ph === 1 || (deaf && S.t > 2.5);
      tx = G.ax + an.ox * 0.2;
      tz = G.az + an.oz * 0.2;
      const d = Math.hypot(tx - an.x, tz - an.z);
      speed = d > 1 ? a.walk : 0;
      st = speed ? ST.walk : ST.bugle;
    } else if (G.mode === 'go') {
      tx = G.ax + an.ox;
      tz = G.az + an.oz;
      if (G.def.file && G.trail) {
        // волки в пути — цепочкой, след в след: вожак впереди, остальные через четыре метра за ним
        [tx, tz] = trailAt(G, G.mem.indexOf(an) * 4.2);
      }
      const d = Math.hypot(tx - an.x, tz - an.z);
      speed = d > 14 ? a.trot : d > 1.2 ? G.speed * clamp(0.7 + d / 8, 0.7, 1.7) : 0;
      st = speed > a.walk * 2 ? ST.trot : speed > 0.05 ? ST.walk : ST.idle;
    } else {
      // на месте: пасётся, пьёт, стоит; время от времени переходит на новое место у точки сбора
      an.t -= dt;
      const hx = G.ax + an.ox, hz = G.az + an.oz;
      const d = Math.hypot(hx - an.x, hz - an.z);
      if (d > 1.4) {
        tx = hx;
        tz = hz;
        speed = d > 22 ? a.trot : a.walk * (G.act === 'roam' ? 1.2 : 0.8);
        st = speed > a.walk * 2 ? ST.trot : ST.walk;
      } else {
        if (an.t <= 0) {
          const u = this.r();
          if (u < 0.42) {
            // новое место
            const ang = this.r() * TAU;
            const dd = Math.sqrt(this.r()) * G.def.r;
            const nx = G.ax + Math.cos(ang) * dd, nz = G.az + Math.sin(ang) * dd;
            if (walkable(nx, nz, this.N)) {
              an.ox = nx - G.ax;
              an.oz = nz - G.az;
            }
            an.t = 1;
          } else {
            an.pose = G.act === 'rest' ? (u < 0.9 ? ST.rest : ST.idle) : G.act === 'drink' ? (u < 0.85 ? ST.drink : ST.idle) : u < 0.86 ? ST.graze : ST.idle;
            an.t = 5 + this.r() * 14;
            // бык время от времени ревёт сам — на заре и под вечер: по голосу стадо находят издали
            if (a.call && an.sp !== 'king' && (hourIn(this.hour, 5, 9.5) || hourIn(this.hour, 17, 21)) && this.r() < 0.07 && an.alarm < 0.1) {
              an.pose = ST.bugle;
              an.t = 2.6;
              this.events.push({ t: 'bugle', id: an.id, sp: an.sp, x: Math.round(an.x), z: Math.round(an.z), by: 0 });
              this.rivals(an, 0);
            } else if (a.predator && hourIn(this.hour, 19.5, 4.5) && this.r() < 0.035) {
              an.roar = 3.2;
              this.events.push({ t: 'howl', id: an.id, x: Math.round(an.x), z: Math.round(an.z) });
              // стая подхватывает: остальные воют следом, каждый со своего места
              for (const m of G.mem)
                if (m !== an && !m.gone && m.st !== ST.dead && m.st !== ST.dying && !m.voiceAt) {
                  m.voiceAt = T + 0.7 + this.r() * 2.4;
                  m.voiceQ = { howl: 1 };
                }
            }
          }
        }
        st = an.pose ?? ST.graze;
      }
    }

    if (an.roar > 0) {
      an.roar -= dt;
      if (st !== ST.flee && st !== ST.limp && st !== ST.attack && st !== ST.spar && an.alarm < 0.4) {
        st = ST.bugle;
        speed = 0;
      }
    }

    // ── шаг ──
    if (st === ST.alert && an.threat) {
      const want = Math.atan2(an.threat.x - an.x, an.threat.z - an.z);
      an.yaw += angDiff(an.yaw, want) * (1 - Math.exp(-3.5 * dt));
    }
    if (speed > 0.01) {
      const dx = tx - an.x, dz = tz - an.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.05) {
        // заяц на бегу петляет: курс качается от прямой на ±40°
        const zig = a.zig && st === ST.flee ? Math.sin(this.T * 4.2 + an.id * 1.7) * 0.7 : 0;
        const want = Math.atan2(dx, dz) + zig;
        an.yaw += angDiff(an.yaw, want) * (1 - Math.exp(-(speed > a.trot ? 5 : 3.2) * dt));
        const stepLen = Math.min(d, speed * dt);
        const nx = an.x + Math.sin(an.yaw) * stepLen, nz = an.z + Math.cos(an.yaw) * stepLen;
        if (walkable(nx, nz, this.N) || (a.bird && st === ST.flee)) {
          an.x = nx;
          an.z = nz;
          an.stepAcc += stepLen;
        } else if (walkable(an.x + (dx / d) * stepLen, an.z + (dz / d) * stepLen, this.N)) {
          an.x += (dx / d) * stepLen;
          an.z += (dz / d) * stepLen;
          an.stepAcc += stepLen;
        } else {
          // упёрся: своё место в стаде оказалось в воде или на обрыве — берём другое
          an.ox *= 0.5;
          an.oz *= 0.5;
        }
        // следы: чем крупнее зверь, тем реже отпечатки; раненый оставляет кровь
        const every = a.track[1] * 7;
        if (an.stepAcc > every) {
          an.stepAcc = 0;
          this.track(an, an.hp < 0.999);
        }
      } else speed = 0;
    }
    an.v = speed;
    an.st = st;
  }

  // ── гон ──
  /**
   * Бык проревел: соперники в округе (до 700 м) могут отозваться через несколько секунд — так на заре и под вечер
   * по долине идёт перекличка. n — который это голос в перекличке; only — ответить может только он. Царь не отвечает:
   * его выдаёт только манок.
   */
  rivals(an, n = 0, only = null) {
    for (const m of only ? [only] : this.list) {
      if (m === an || !m.a.call || m.sp === 'king' || m.g === an.g || m.gone || m.st === ST.dead || m.st === ST.dying || m.hp < 1) continue;
      if (m.voiceAt || m.spar || m.alarm > 0.3 || m.g.mode === 'flee') continue;
      const d = Math.hypot(m.x - an.x, m.z - an.z);
      if (d > 700 || this.r() > (only ? 0.6 : 0.55) * (1.15 - d / 900)) continue;
      m.voiceAt = this.T + 2.2 + this.r() * 4;
      m.voiceQ = { to: an.id, n: n + 1 };
    }
  }
  /** Отложенный голос: ответ быка на рёв соперника или вой волка следом за стаей. */
  voice(an) {
    const V = an.voiceQ;
    an.voiceAt = 0;
    an.voiceQ = null;
    if (!V || an.gone || an.st === ST.dead || an.st === ST.dying || an.alarm > 0.4 || an.g.mode === 'flee' || an.spar) return;
    if (V.howl) {
      an.roar = 3.2;
      this.events.push({ t: 'howl', id: an.id, x: Math.round(an.x), z: Math.round(an.z), ch: 1 });
      return;
    }
    if (an.hp < 1) return;
    an.roar = 2.6;
    this.events.push({ t: 'bugle', id: an.id, sp: an.sp, x: Math.round(an.x), z: Math.round(an.z), by: 0, re: V.to });
    const R = this.byId.get(V.to);
    if (!R || R.gone || R.st === ST.dead) return;
    // соперник может ответить снова: перекличка до четырёх голосов
    if (V.n < 4) this.rivals(an, V.n, R);
    // бывает, бык не только отвечает, но и идёт на голос — сойтись с соперником (с каждым голосом — охотнее)
    if (!an.called && this.r() < (V.n >= 2 ? 0.45 : 0.25)) an.called = { x: R.x, z: R.z, by: 0, until: this.T + 150, stopR: 9, answerAt: 0, path: null, pi: 0, rival: R.id };
  }
  /** Быки сошлись: схватка на 9–18 секунд. */
  startSpar(a, b) {
    let mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2;
    if (!walkable(mx, mz, this.N)) (mx = a.x), (mz = a.z);
    const S = { a: a.id, b: b.id, mx, mz, ang: Math.atan2(b.x - a.x, b.z - a.z), push: 0, pv: 0, edge: clamp((a.w - b.w) / Math.max(a.w, b.w), -1, 1), until: this.T + 9 + this.r() * 9, clashT: 1.2, done: false };
    for (const m of [a, b]) {
      m.spar = S;
      m.called = null;
      m.voiceAt = 0;
      m.voiceQ = null;
      m.roar = 0;
    }
    this.events.push({ t: 'spar', ph: 0, a: a.id, b: b.id, x: Math.round(mx), z: Math.round(mz) });
  }
  /** Шаг схватки (ведёт первый из пары): толчки, стук рогов, исход. */
  stepSpar(S, dt) {
    const A = this.byId.get(S.a), B = this.byId.get(S.b);
    const bad = (m) => !m || m.spar !== S || m.gone || m.st === ST.dead || m.st === ST.dying || m.hp < 1 || m.alarm > 0.5 || m.g.mode === 'flee';
    if (bad(A) || bad(B)) return this.endSpar(S, null);
    // пока не сошлись вплотную, схватка не идёт: часы стоят, рога не стучат
    if (Math.hypot(A.x - B.x, A.z - B.z) > (A.a.L + B.a.L) * 0.5 + 1.4) {
      S.until += dt;
      return;
    }
    // сильный теснит: середина схватки гуляет вдоль линии рогов, с перевесом в сторону слабого
    S.pv = clamp(S.pv + (this.r() - 0.5 + S.edge * 0.08) * dt * 3, -0.5, 0.5);
    S.push = clamp(S.push + S.pv * dt, -1.6, 1.6);
    S.clashT -= dt;
    if (S.clashT <= 0) {
      S.clashT = 0.55 + this.r() * 1.2;
      this.events.push({ t: 'spar', ph: 1, x: Math.round(S.mx), z: Math.round(S.mz) });
    }
    if (this.T >= S.until) this.endSpar(S, A.w * (0.8 + 0.4 * this.r()) >= B.w * (0.8 + 0.4 * this.r()) ? A : B);
  }
  /** Конец схватки. win — победитель (он ревёт, побеждённый уходит рысью); null — разняли (выстрел, тревога, рана). */
  endSpar(S, win) {
    if (S.done) return;
    S.done = true;
    const A = this.byId.get(S.a), B = this.byId.get(S.b);
    for (const m of [A, B]) if (m && m.spar === S) m.spar = null;
    this.events.push({ t: 'spar', ph: 2, x: Math.round(S.mx), z: Math.round(S.mz), w: win ? win.id : 0 });
    if (!win) return;
    const lose = win === A ? B : A;
    if (lose && lose.st !== ST.dead && lose.st !== ST.dying) {
      // побеждённый уходит метров на семьдесят и молча стоит; потом возвращается к своим
      const base = Math.atan2(lose.x - win.x, lose.z - win.z);
      for (const da of [0, 0.6, -0.6, 1.2, -1.2]) {
        const rx = lose.x + Math.sin(base + da) * 70, rz = lose.z + Math.cos(base + da) * 70;
        if (!walkable(rx, rz, this.N)) continue;
        lose.called = { x: rx, z: rz, by: 0, until: this.T + 40, stopR: 4, answerAt: 0, path: null, pi: 0, quiet: true };
        break;
      }
    }
    win.roar = 2.6;
    this.events.push({ t: 'bugle', id: win.id, sp: win.sp, x: Math.round(win.x), z: Math.round(win.z), by: 0 });
  }

  /** Снимок для сети и отрисовки: [id, вид, x, z, курс, занятие, скорость, флажки, вес, стать×100]. */
  snap() {
    const out = [];
    for (const an of this.list) {
      if (an.gone) continue;
      const fl = (an.hp < 0.999 ? AF.wounded : 0) | (an.called ? AF.called : 0);
      out.push([an.id, SP_INDEX[an.sp], Math.round(an.x * 10) / 10, Math.round(an.z * 10) / 10, Math.round(an.yaw * 100) / 100, an.st, Math.round(an.v * 10) / 10, fl, an.w, Math.round(an.q * 100)]);
    }
    return out;
  }
}
