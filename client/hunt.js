// Охота: что в руках (карабин, бинокль, манок), выстрел и полёт пули, следы, отметки для друзей, добыча трофея.
// Звери — модель стада (shared/herd.js): в одиночной охоте её ведёт сама игра, в общей комнате — сервер.
import * as THREE from 'three';
import { Animals, ST } from './animals.js';
import { Herd, AF } from '../shared/herd.js';
import { ANIMALS, ANIMAL_BY_ID, HIT_ZONES, TRACK_NAMES, RARITY, fmtKg } from '../shared/data.js';
import { kitStats, makeTrophy, addTrophy, bagFull, recordKill, recordAssist, recordDeed, recordDrive, chainEvent, questEvent, trophyValue, antlerPoints, MEDALS, windAt, levelInfo, DRIVE_COOL, orderText } from '../shared/logic.js';
import { LOC_ID } from './loc/id.js';
/** Где база охотника (в подсказках): «на кордоне» у кряжа, «в зимовье» в пади. */
const HOME_AT = LOC_ID === 'taiga' ? 'в зимовье' : 'на кордоне';
import { groundH, blocksAt, deckAt, placeAt, PLACES } from './terrain.js';
import { SITES } from './scenery.js';
import { saveProfile, settings } from './profile.js';
import { TOOL, FLAG, markColor } from './proto.js';
import { clamp, damp, esc } from './util.js';

export const TOOLS = ['rifle', 'bino', 'call'];
export const TOOL_NAME = { rifle: 'Карабин', bino: 'Бинокль', call: 'Манок' };
const WINDS = ['север', 'северо-восток', 'восток', 'юго-восток', 'юг', 'юго-запад', 'запад', 'северо-запад'];
/** Сторона света по смещению (север — −Z, восток — +X). */
export const sideName = (dx, dz) => WINDS[((Math.round(Math.atan2(dx, -dz) / (Math.PI / 4)) % 8) + 8) % 8];
const STATE_WORD = { [ST.graze]: 'пасётся', [ST.walk]: 'идёт', [ST.idle]: 'стоит', [ST.alert]: 'насторожился', [ST.flee]: 'уходит', [ST.trot]: 'идёт рысью', [ST.drink]: 'пьёт', [ST.rest]: 'отдыхает', [ST.dead]: 'добыт', [ST.limp]: 'ранен, уходит', [ST.attack]: 'нападает', [ST.dying]: 'падает', [ST.bugle]: 'ревёт', [ST.spar]: 'бьётся рогами' };
const G = 9.81;
const ZERO = 100; // на какой дальности пристрелян карабин, м
const HOLD = 4.2; // на сколько секунд хватает задержанного дыхания
const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const v3 = new THREE.Vector3();

export class Hunt {
  constructor(game) {
    this.g = game;
    this.animals = new Animals(game.scene);
    this.herd = null; // своя модель стада — только в одиночной охоте
    this.acc = 0;
    this.seq = 0;
    this.tool = 'rifle';
    this.mag = 0;
    this.bolt = -1; // передёргиваем затвор: 0…1
    this.load = -1; // заряжаем: 0…1
    this.aiming = false;
    this.aimLock = false;
    this.using = false; // бинокль у глаз
    this.blow = -1; // трубим в манок: 0…1
    this.callAt = -99;
    this.breath = HOLD;
    this.holding = false;
    this.bullets = [];
    this.tracers = [];
    this.pings = []; // отметки: { id, x, y, z, text, color, until, beast — номер зверя, by }
    this.pingSeq = 0;
    this.touched = new Set(); // звери, к добыче которых мы причастны (попали или отметили)
    this.driveAt = -99; // когда последний раз стучали (загон)
    this.driveSaid = new Map(); // кто из отряда гонит — в ленту не чаще раза в 20 с
    this.order = null; // заказ егеря отряду: { …с сервера, t0 — когда пришёл }
    this.hp = 100;
    this.hurtAt = -99;
    this.down = 0;
    this.eHold = 0;
    this.eWhat = null;
    this.target = null; // зверь в бинокле
    this.wheel = false;
    this.wheelSel = 'rifle';
    this.place = '';
    this.swayT = Math.random() * 10;
    this.sway = { x: 0, y: 0 };
    this.overlay = { scope: 0, bino: 0, k: 0 };
    this.wind = { x: 1, z: 0, k: 0.2 };
    this.T = 0;
    this.lastShotAt = -99;
    this.stats = { fired: 0 };
    this.buildTracers();
    this.buildFlash();
  }
  get kit() {
    return kitStats(this.g.profile);
  }

  // ───── начало и конец охоты ─────
  start() {
    const g = this.g;
    this.animals.clear();
    this.herd = g.solo ? new Herd(g.seed, g.hours ?? 6.4, LOC_ID) : null;
    this.seq = 0;
    this.acc = 0;
    this.hp = 100;
    this.down = 0;
    this.pings = [];
    this.touched.clear();
    this.bullets.length = 0;
    this.bolt = this.load = this.blow = -1;
    this.aiming = this.using = false;
    this.refreshGear(true);
    if (this.herd) {
      this.animals.sync(this.herd.snap());
      this.animals.addTracks(this.herd.tracksAfter(0));
      this.seq = this.herd.trackSeq;
    }
  }
  stop() {
    this.herd = null;
    this.animals.clear();
    this.pings = [];
  }
  /** Снаряжение сменилось (лавка, загрузка сохранения): модели в руках и магазин. */
  refreshGear(full = false) {
    const p = this.g.profile;
    const kit = this.kit;
    this.g.vm.setGear(p.equip);
    if (full || this.rifleId !== kit.rifle.id) this.mag = Math.min(kit.rifle.mag, p.ammo);
    this.mag = Math.min(this.mag, p.ammo, kit.rifle.mag);
    this.rifleId = kit.rifle.id;
    this.hud();
  }
  hud() {
    const p = this.g.profile;
    const kit = this.kit;
    this.g.ui.hotbar({ tool: this.tool, mag: this.mag, cap: kit.rifle.mag, ammo: Math.max(0, p.ammo - this.mag), cool: Math.max(0, this.callAt + kit.call.cool - this.T), coolMax: kit.call.cool, rifle: kit.rifle, optic: kit.optic, call: kit.call });
  }
  equip(tool) {
    if (tool === this.tool || this.bolt >= 0 || this.load >= 0 || this.blow >= 0) return;
    this.tool = tool;
    this.aiming = this.using = this.aimLock = false;
    this.g.vm.equip(tool);
    this.g.audio.equip();
    this.hud();
  }

  // ───── сеть ─────
  /** Снимок стада с сервера. */
  onHerd(m) {
    if (this.herd) return;
    this.animals.sync(m.a);
    if (m.tr && m.tr.length) this.animals.addTracks(m.tr);
    if (m.ev) for (const e of m.ev) this.onEvent(e);
  }
  send(a, d) {
    if (!this.g.solo) this.g.net.send({ t: 'hunt', a, ...d });
  }

  // ───── события стада ─────
  onEvent(e) {
    const g = this.g;
    const pl = g.player;
    const dist = (x, z) => Math.hypot(x - pl.x, z - pl.z);
    const pan = (x, z) => {
      const d = dist(x, z) || 1;
      return clamp(((x - pl.x) * Math.cos(pl.yaw) - (z - pl.z) * Math.sin(pl.yaw)) / d, -1, 1);
    };
    if (e.t === 'bugle') {
      const d = dist(e.x, e.z);
      if (d < 520) g.audio.bugle(clamp(1 - d / 520, 0.05, 1), pan(e.x, e.z), e.sp === 'king', d);
      if (e.by && e.by === g.me.id) {
        // бык отозвался на наш манок
        const first = recordDeed(g.profile, 'call');
        g.ui.toast(`Бык отозвался: ${sideName(e.x - pl.x, e.z - pl.z)}, ${Math.round(d / 10) * 10} м`, 'gold', 4200);
        g.progress({ t: 'call', heard: 1 }, first);
      }
    } else if (e.t === 'lek') {
      // ток: слышно метров за двести пятьдесят; первый раз — подсказка, как подходить
      const d = dist(e.x, e.z);
      if (d < 260) g.audio.lek(e.ph, e.d || 3, clamp(1 - d / 260, 0.05, 1) * 0.9, pan(e.x, e.z), Math.min(0.8, d / 340));
      if (e.ph === 1 && d < 220 && !this.lekSaid) {
        this.lekSaid = true;
        g.ui.toast('Токует глухарь. Пока он «точит» — три секунды сухого шороха, — он глух: делайте два-три шага и замирайте', 'gold', 7000);
      }
    } else if (e.t === 'howl') {
      // каждый волк стаи воет своим событием (ch — подхватил): «второй волк» в звуке не нужен
      const d = dist(e.x, e.z);
      if (d < 600) g.audio.howl(clamp(1 - d / 600, 0.05, 1) * 0.8, pan(e.x, e.z), true);
    } else if (e.t === 'drive') {
      // стук загонщика слышно метров за двести; свой — уже прозвучал при нажатии
      const d = dist(e.x, e.z);
      if (e.id !== g.me.id && d < 220) g.audio.drive(clamp(1 - d / 220, 0.06, 1), pan(e.x, e.z), Math.min(0.6, d / 340));
      const p = e.id !== g.me.id && g.players.get(e.id);
      if (p && this.T - (this.driveSaid.get(e.id) || -99) > 20) {
        this.driveSaid.set(e.id, this.T);
        g.ui.feed(`<b>${esc(p.card.name)}</b> гонит зверя: ${sideName(e.x - pl.x, e.z - pl.z)}, ${Math.round(d / 10) * 10} м`);
      }
    } else if (e.t === 'spar') {
      // быки бьются рогами: сухой стук слышно метров за триста; первый раз — подсказка
      const d = dist(e.x, e.z);
      if (e.ph === 1 && d < 330) g.audio.clash(clamp(1 - d / 330, 0.05, 1), pan(e.x, e.z), Math.min(1, d / 340));
      if (e.ph === 0 && d < 300 && !this.sparSaid) {
        this.sparSaid = true;
        g.ui.toast(`Быки сошлись рогами — ${sideName(e.x - pl.x, e.z - pl.z)}, ${Math.round(d / 10) * 10} м. Пока бьются, мало что слышат и видят`, 'gold', 6000);
      }
    } else if (e.t === 'flee') {
      const d = dist(e.x, e.z);
      // глухарь срывается с треском крыльев, заяц — почти без звука (шорох), волк, лиса и медведь — мягкими лапами,
      // копытные — топот
      if (e.sp === 'grouse') {
        if (d < 160) g.audio.flush(clamp(1 - d / 160, 0.08, 1), pan(e.x, e.z), d / 340);
      } else if (e.sp === 'hare') {
        if (d < 40) g.audio.rustle();
      } else if (e.sp === 'lynx') {
        // рысь уходит бесшумно: вблизи — шипение и шорох
        if (d < 45) g.audio.lynx(clamp(1 - d / 45, 0.1, 1), pan(e.x, e.z));
      } else if (e.sp === 'wolf' || e.sp === 'fox' || e.sp === 'bear') {
        if (d < 100) g.audio.paws(clamp(1 - d / 100, 0.1, 1), pan(e.x, e.z), e.n || 1, e.sp === 'bear');
      } else if (d < 130) g.audio.hooves(clamp(1 - d / 130, 0.1, 1), pan(e.x, e.z), e.n || 1);
      // лиса, срываясь, тявкает
      if (e.sp === 'fox' && d < 200 && Math.random() < 0.6) g.audio.fox(clamp(1 - d / 200, 0.05, 1), pan(e.x, e.z), d);
      // лось, срываясь, хрипит и ломится через подрост — слышно далеко
      if (e.sp === 'moose' && d < 260) g.audio.moose(clamp(1 - d / 260, 0.05, 1), pan(e.x, e.z), d / 340, d < 150);
      // медведь, уходя, рыкнет; кабаны тревожно ухают
      if (e.sp === 'bear' && d < 220) g.audio.bear(clamp(1 - d / 220, 0.05, 1), pan(e.x, e.z), d / 340);
      if (e.sp === 'boar' && d < 160) g.audio.grunt(clamp(1 - d / 160, 0.05, 1), pan(e.x, e.z), 2, true, d / 340);
      // олени, срываясь, лают — эту тревогу слышно дальше топота
      if (d < 260 && (e.sp === 'maral' || e.sp === 'maralka' || e.sp === 'roe' || e.sp === 'king') && Math.random() < 0.7) g.audio.bark(clamp(1 - d / 260, 0.05, 1), pan(e.x, e.z), e.sp === 'roe', d);
      if (d < 90 && this.T - (this.fleeSaid || -99) > 12 && this.T - this.lastShotAt > 4) {
        this.fleeSaid = this.T;
        g.ui.toast(`${ANIMAL_BY_ID[e.sp].name}: вас заметили — ${e.n > 1 ? 'стадо уходит' : 'зверь уходит'}`, '', 2600);
      }
    } else if (e.t === 'hit') {
      const d = dist(e.x, e.z);
      if (e.by === g.me.id) this.touched.add(e.id);
      // шлепок пули слышен с опозданием — звук идёт 340 м/с
      if (d < 400) g.audio.thump(clamp(1.1 - d / 400, 0.1, 1), pan(e.x, e.z), e.by === g.me.id ? d / 340 : 0);
    } else if (e.t === 'die') {
      // туша оседает на землю: глухой удар (слышно метров на сто пятьдесят)
      const d = dist(e.x, e.z);
      if (d < 150) g.audio.fall(clamp(1 - d / 150, 0.05, 1), pan(e.x, e.z), (ANIMAL_BY_ID[e.sp] || {}).L > 1);
      if (e.drv && e.drv === g.me.id && e.by !== g.me.id) {
        // наш загон: зверя добыл товарищ — загонщику четверть цены и треть опыта
        const a = ANIMAL_BY_ID[e.sp];
        const shooter = g.players.get(e.by);
        const r = recordDrive(g.profile, e.sp, e.w);
        g.ui.feed(`Загон удался: <b>${esc(shooter ? shooter.card.name : 'товарищ')}</b> добыл зверя — ${a ? a.name.toLowerCase() : ''}`, 'gold');
        g.ui.toast(`Загон: +${r.coins} монет, +${r.xp} опыта`, 'good', 3400);
        if (r.levelUp) g.levelUp(r.levelUp);
        saveProfile(g.profile);
        g.ui.refreshHud();
      }
      if (e.by === g.me.id) {
        const a = ANIMAL_BY_ID[e.sp];
        g.ui.banner(`${a.name} добыт`, a.rar >= 4 ? 'legend' : 'good', 2600);
        g.audio.kill(a.rar);
        this.ping({ x: e.x, z: e.z, text: 'Трофей', kind: 'trophy', sec: 240, beast: e.id, local: true });
      }
    } else if (e.t === 'bite') {
      if (e.p === g.me.id) this.hurt(e.dmg, e.sp);
    }
  }
  /**
   * Голоса зверей поблизости, которых нет в событиях стада (лиса — тявкает в сумерках и ночью): кабаны, роя землю, похрюкивают (слышно метров за семьдесят —
   * так их и находят в сумерках), медведь на кормёжке изредка ворчит. Раз в полсекунды — один случай на всю округу.
   */
  voices(dt) {
    this.voiceT = (this.voiceT || 0) - dt;
    if (this.voiceT > 0) return;
    this.voiceT = 0.5;
    const pl = this.g.player;
    for (const b of this.animals.map.values()) {
      // лиса подаёт голос только в сумерках и ночью
      const fox = b.sp === 'fox' && (this.g.hours < 6.5 || this.g.hours > 19.5);
      if (b.sp !== 'boar' && b.sp !== 'bear' && !fox) continue;
      if (b.st !== ST.graze && b.st !== ST.walk && b.st !== ST.idle) continue;
      const d = Math.hypot(b.x - pl.x, b.z - pl.z);
      const R = b.sp === 'boar' ? 70 : fox ? 170 : 90;
      if (d > R || Math.random() > (b.sp === 'boar' ? 0.06 : fox ? 0.008 : 0.012)) continue;
      const pan = clamp(((b.x - pl.x) * Math.cos(pl.yaw) - (b.z - pl.z) * Math.sin(pl.yaw)) / (d || 1), -1, 1);
      if (b.sp === 'boar') this.g.audio.grunt(clamp(1 - d / R, 0.05, 1) * 0.7, pan, 2 + Math.floor(Math.random() * 3));
      else if (fox) this.g.audio.fox(clamp(1 - d / R, 0.05, 1) * 0.7, pan, d);
      else this.g.audio.bear(clamp(1 - d / R, 0.05, 1) * 0.6, pan);
      break;
    }
  }
  hurt(dmg, sp) {
    const g = this.g;
    this.hp = Math.max(0, this.hp - dmg);
    this.hurtAt = this.T;
    g.player.shake = 1.4;
    g.ui.hurt(1);
    g.audio.bite(sp);
    g.ui.health(this.hp);
    if (this.hp <= 0 && !this.down) {
      // волки одолели: приходим в себя на кордоне, трофеи из рюкзака растащены
      this.down = 3.2;
      const lost = g.profile.bag.length;
      g.profile.stats.lost += lost;
      g.profile.bag = [];
      saveProfile(g.profile);
      g.ui.blackout(lost ? `Волки одолели. Вы очнулись ${HOME_AT} — трофеи из рюкзака пропали: ${lost}` : `Волки одолели. Вы очнулись ${HOME_AT}`);
    }
  }

  // ───── отметки ─────
  /** Поставить отметку. local — только у себя; иначе её видит весь отряд. */
  ping(o) {
    const g = this.g;
    const id = o.id || `${g.me.id}:${++this.pingSeq}`;
    const y = o.y ?? groundH(o.x, o.z);
    const mine = !o.by || o.by === g.me.id;
    const p = { id, x: o.x, y, z: o.z, text: o.text || 'Сюда', kind: o.kind || 'here', until: this.T + (o.sec || 25), beast: o.beast || 0, by: o.by || g.me.id, name: o.name || '', slot: o.slot ?? g.me.slot, mine };
    this.pings = this.pings.filter((q) => q.id !== id && !(p.beast && q.beast === p.beast && q.kind === p.kind));
    this.pings.push(p);
    if (this.pings.length > 14) this.pings.shift();
    if (!o.local && mine) g.ev('ping', { id, x: Math.round(o.x * 10) / 10, z: Math.round(o.z * 10) / 10, y: Math.round(y * 10) / 10, text: p.text, kind: p.kind, beast: p.beast, sec: o.sec || 25 });
    if (!mine || !o.local) g.audio.ping(mine);
    return p;
  }
  /** Куда смотрит охотник: точка на земле (до 500 м) или null. */
  lookPoint(out, max = 500) {
    const cam = this.g.camera;
    cam.getWorldPosition(v1);
    cam.getWorldDirection(v2);
    let t = 1.5, prev = 0;
    for (let i = 0; i < 90 && t < max; i++) {
      const y = v1.y + v2.y * t;
      const h = Math.max(groundH(v1.x + v2.x * t, v1.z + v2.z * t), 0);
      if (y <= h) {
        let lo = prev, hi = t;
        for (let k = 0; k < 7; k++) {
          const m = (lo + hi) / 2;
          if (v1.y + v2.y * m <= Math.max(groundH(v1.x + v2.x * m, v1.z + v2.z * m), 0)) hi = m;
          else lo = m;
        }
        return out.set(v1.x + v2.x * hi, v1.y + v2.y * hi, v1.z + v2.z * hi);
      }
      prev = t;
      t += 1 + t * 0.06;
    }
    return null;
  }
  doPing() {
    const g = this.g;
    // в бинокль: отметить зверя для отряда
    if (this.tool === 'bino' && this.using && this.target && this.target.b.known) {
      const b = this.target.b;
      const a = b.a;
      this.touched.add(b.id);
      this.ping({ x: b.x, z: b.z, y: b.y + b.top, text: a.name, kind: 'beast', beast: b.id, sec: 60 });
      const xp = recordDeed(g.profile, 'mark');
      g.progress({ t: 'mark' }, xp);
      g.ui.toast(`${a.name} отмечен${g.solo ? '' : ' — отряд видит его'}`, 'good', 2200);
      return;
    }
    if (this.lookPoint(v3)) {
      const pl = placeAt(v3.x, v3.z);
      this.ping({ x: v3.x, z: v3.z, y: v3.y, text: pl ? `Сюда: ${pl.name}` : 'Сюда', kind: 'here', sec: 25 });
    }
  }
  /** Чужая отметка (пришла по сети). */
  onPing(d, from) {
    this.ping({ ...d, by: from.id, name: from.card.name, slot: from.slot, local: true });
    if (d.kind === 'beast' && d.beast) this.g.ui.feed(`<b>${esc(from.card.name)}</b> отметил зверя: ${esc(d.text)}`);
  }

  // ───── выстрел ─────
  canFire() {
    return this.tool === 'rifle' && this.bolt < 0 && this.load < 0 && this.g.vm.raise > 0.95 && this.g.vm.tool === 'rifle';
  }
  fire() {
    const g = this.g;
    const p = g.profile;
    const kit = this.kit;
    if (!this.canFire()) return;
    if (this.mag <= 0) {
      if (p.ammo > 0) return this.reload();
      g.audio.dry();
      if (this.T - (this.dryAt || -9) > 3) {
        this.dryAt = this.T;
        g.ui.toast(`Патронов нет. Купите у егеря ${HOME_AT}`, 'bad', 2800);
      }
      return;
    }
    const r = kit.rifle;
    this.mag--;
    p.ammo--;
    p.stats.shots++;
    this.stats.fired++;
    saveProfile(p);
    const cam = g.camera;
    cam.getWorldPosition(v1);
    cam.getWorldDirection(v2);
    // от бедра пуля идёт куда-то туда; с прицелом — куда смотрим. Карабин пристрелян на сто метров: ствол чуть задран
    const hip = 1 - g.vm.aimK;
    const spread = 0.036 * hip * hip + (g.player.speed > 0.5 ? 0.01 : 0);
    const up = (0.5 * G * (ZERO / r.v) ** 2) / ZERO;
    v2.x += (Math.random() - 0.5) * 2 * spread;
    v2.y += (Math.random() - 0.5) * 2 * spread + up;
    v2.z += (Math.random() - 0.5) * 2 * spread;
    v2.normalize();
    this.bullets.push({ x: v1.x, y: v1.y, z: v1.z, vx: v2.x * r.v, vy: v2.y * r.v, vz: v2.z * r.v, t: 0, ox: v1.x, oy: v1.y, oz: v1.z, rifle: r });
    // дульная вспышка, дым, звук, отдача
    g.vm.fire(r.kick);
    g.player.kickV += 0.55 * r.kick * (0.6 + 0.4 * hip);
    g.player.shake = Math.max(g.player.shake, 0.9 * r.kick);
    g.vm.muzzleWorld(v3);
    this.flash(v3, v2);
    g.audio.shot(r);
    g.rumble(90, 0.9);
    this.lastShotAt = this.T;
    // грохот: зверьё срывается по всей округе
    if (this.herd) this.herd.shot(v1.x, v1.z, this.T);
    else this.send('shot', { x: Math.round(v1.x), z: Math.round(v1.z) });
    g.ev('shot', { x: Math.round(v1.x), z: Math.round(v1.z), r: r.id });
    // следующий патрон: затвор или перезарядка
    if (this.mag > 0) this.bolt = 0;
    else if (p.ammo > 0) this.load = 0;
    this.aimLock = false;
    this.hud();
  }
  reload() {
    const p = this.g.profile;
    const kit = this.kit;
    if (this.tool !== 'rifle' || this.bolt >= 0 || this.load >= 0) return;
    if (this.mag >= Math.min(kit.rifle.mag, p.ammo)) return;
    this.load = 0;
    this.aimLock = false;
    this.g.audio.boltOpen();
  }
  /**
   * Дульная вспышка — одна картинка-спрайт, созданная заранее: её шейдер собирается за заставкой вместе со всеми.
   * Источника света у вспышки нет намеренно. Новый источник в сцене заставляет three.js пересобрать шейдеры ВСЕХ
   * материалов (число источников зашито в шейдер): первый выстрел подвешивал игру на секунды, а потом рывок давал
   * каждый предмет, впервые попавший в кадр. Сам свет от вспышки днём всё равно не виден.
   */
  buildFlash() {
    const tex = new THREE.CanvasTexture(flashCanvas());
    tex.colorSpace = THREE.SRGBColorSpace;
    this.flashM = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    this.flashM.renderOrder = 6;
    this.flashM.visible = false;
    this.flashM.layers.set(1); // в отражении воды вспышки нет
    this.g.scene.add(this.flashM);
  }
  flash(at, dir) {
    const g = this.g;
    this.flashM.position.copy(at).addScaledVector(dir, 0.12);
    this.flashM.scale.setScalar(0.55 + Math.random() * 0.25);
    this.flashM.material.rotation = Math.random() * 6.28;
    this.flashM.visible = true;
    this.flashT = 0.055;
    g.fx.puff(at.x + dir.x * 0.5, at.y + dir.y * 0.5, at.z + dir.z * 0.5, 0.42, 1.1, '#d8d2c6', 0.35);
  }
  buildTracers() {
    // след пули в воздухе: тонкая светлая черта, гаснет за долю секунды
    const N = 6;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 6), 3));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(new Float32Array(N * 2), 1));
    const mat = new THREE.ShaderMaterial({
      vertexShader: 'attribute float aAlpha; varying float vA; void main(){ vA = aAlpha; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying float vA; void main(){ gl_FragColor = vec4(1.0, 0.96, 0.86, vA); }',
      transparent: true, depthWrite: false
    });
    this.tracerMesh = new THREE.LineSegments(geo, mat);
    this.tracerMesh.frustumCulled = false;
    this.tracerMesh.renderOrder = 5;
    this.tracerMesh.layers.set(1);
    this.g.scene.add(this.tracerMesh);
    this.tracerN = N;
    this.tracerI = 0;
    this.tracerLife = new Float32Array(N);
  }
  tracer(x0, y0, z0, x1, y1, z1) {
    const i = this.tracerI++ % this.tracerN;
    const p = this.tracerMesh.geometry.attributes.position;
    p.setXYZ(i * 2, x0, y0, z0);
    p.setXYZ(i * 2 + 1, x1, y1, z1);
    p.needsUpdate = true;
    this.tracerLife[i] = 1;
  }
  stepBullets(dt) {
    const g = this.g;
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i];
      // шаг пули за кадр: прямой отрезок (за кадр она пролетает 10–16 м, кривизной можно пренебречь)
      const sp = Math.hypot(b.vx, b.vy, b.vz);
      const len = sp * dt;
      v1.set(b.x, b.y, b.z);
      v2.set(b.vx / sp, b.vy / sp, b.vz / sp);
      let hitT = len, what = null;
      // земля, вода, стволы
      const n = Math.ceil(len / 1.2);
      for (let k = 1; k <= n; k++) {
        const t = (len * k) / n;
        const x = b.x + v2.x * t, y = b.y + v2.y * t, z = b.z + v2.z * t;
        const h = groundH(x, z);
        if (y <= Math.max(h, 0)) {
          hitT = t;
          // на крутом склоне и у самой воды под пулей камень, а не земля (для звука удара)
          what = h < 0 ? 'water' : h < 0.6 || Math.hypot(groundH(x + 0.6, z) - groundH(x - 0.6, z), groundH(x, z + 0.6) - groundH(x, z - 0.6)) > 1.0 ? 'stone' : 'ground';
          break;
        }
        if (b.t + t / sp > 0.012 && y - h < 6 && blocksAt(x, z)) {
          hitT = t;
          what = 'tree';
          break;
        }
      }
      const hit = this.animals.raycast(v1, v2, hitT);
      if (hit) {
        const dist = Math.hypot(hit.point.x - b.ox, hit.point.y - b.oy, hit.point.z - b.oz);
        this.onHit(hit, dist, b.rifle);
        this.tracer(b.ox, b.oy, b.oz, hit.point.x, hit.point.y, hit.point.z);
        this.bullets.splice(i, 1);
        continue;
      }
      if (what) {
        const x = b.x + v2.x * hitT, y = b.y + v2.y * hitT, z = b.z + v2.z * hitT;
        if (what === 'water') g.fx.splash(x, z, 0.55);
        else g.fx.puff(x, y + 0.1, z, what === 'tree' ? 0.5 : 0.7, 0.8, what === 'tree' ? '#c9a678' : '#b59a78', 0.7);
        const d = Math.hypot(x - g.player.x, z - g.player.z);
        if (d < 120) g.audio.impact(what, clamp(1 - d / 120, 0.05, 1), d / 340);
        this.tracer(b.ox, b.oy, b.oz, x, y, z);
        this.bullets.splice(i, 1);
        continue;
      }
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.z += b.vz * dt;
      b.vy -= G * dt;
      // воздух тормозит пулю: на трёхстах метрах она теряет около шестой части скорости
      const drag = 1 - 0.38 * dt;
      b.vx *= drag;
      b.vy *= drag;
      b.vz *= drag;
      b.t += dt;
      if (b.t > 2.2) {
        this.tracer(b.ox, b.oy, b.oz, b.x, b.y, b.z);
        this.bullets.splice(i, 1);
      }
    }
  }
  onHit(hit, dist, rifle) {
    const g = this.g;
    const b = hit.b;
    const p = g.profile;
    p.stats.hits++;
    p.stats.far = Math.max(p.stats.far, 0);
    this.touched.add(b.id);
    g.fx.puff(hit.point.x, hit.point.y, hit.point.z, 0.34, 0.55, '#b3261e', 0.5);
    g.ui.hitMark(hit.zone);
    let res;
    if (this.herd) {
      res = this.herd.hit(b.id, hit.zone, rifle.id, dist, g.me.id, p.name);
      this.drain();
    } else this.send('hit', { id: b.id, zone: hit.zone, dist: Math.round(dist), rifle: rifle.id });
    const z = HIT_ZONES[hit.zone];
    g.ui.toast(`${z.name} · ${Math.round(dist)} м`, hit.zone === 'heart' || hit.zone === 'neck' ? 'good' : hit.zone === 'leg' ? 'bad' : '', 2200);
    return res;
  }

  // ───── трофей ─────
  /** Забрать добытого зверя. */
  take(b) {
    const g = this.g;
    if (bagFull(g.profile)) {
      g.audio.error();
      return g.ui.toast(`Рюкзак полон — сдайте трофеи егерю ${HOME_AT}`, 'bad', 3200);
    }
    if (this.herd) {
      const tr = this.herd.take(b.id, g.me.id, g.profile.name);
      this.drain();
      if (tr) this.gotTrophy(tr, b.id);
    } else this.send('take', { id: b.id });
  }
  /** Трофей наш (в одиночной охоте — сразу, в комнате — ответ сервера). */
  gotTrophy(tr, beastId) {
    const g = this.g;
    const p = g.profile;
    if (!tr) return g.ui.toast('Этот трофей пока за стрелком — подождите минуту', 'bad', 3000);
    if (!addTrophy(p, tr)) return g.ui.toast('Рюкзак полон', 'bad');
    const mine = !tr.killer || tr.killer === g.me.id;
    const rec = mine ? recordKill(p, tr) : recordAssist(p, tr);
    this.pings = this.pings.filter((q) => q.beast !== beastId);
    const kit = this.kit;
    g.ui.trophy(tr, { ...rec, value: trophyValue(tr, g.market(), kit), mine, hot: g.market().hot.includes(tr.sp) });
    g.audio.trophy(tr.medal, ANIMAL_BY_ID[tr.sp].rar);
    if (mine) g.progress({ t: 'kill', sp: tr.sp, tr }, 0, rec.levelUp);
    else if (rec.levelUp) g.levelUp(rec.levelUp);
    g.ev('trophy', { id: beastId, sp: tr.sp, w: tr.w, score: tr.score, medal: tr.medal, pts: tr.pts, dist: tr.dist, clean: tr.clean ? 1 : 0, by: tr.by });
    saveProfile(p);
    // свой журнал — на доску у кордона, лучшие трофеи — в рекорды долины
    if (mine) {
      g.board.draw(p, g.recs());
      g.records(true);
    }
    g.sendCard();
    g.ui.refreshHud();
  }
  /** Загон: стучим палкой по стволам и кричим — звери вокруг уходят прочь, на стрелков. */
  drive() {
    const g = this.g;
    const left = this.driveAt + DRIVE_COOL - this.T;
    if (left > 0) return;
    this.driveAt = this.T;
    g.audio.drive(1, 0, 0, true);
    const pl = g.player;
    if (this.herd) {
      this.herd.drive(pl.x, pl.z, g.me.id);
      this.drain();
    } else this.send('drive', {});
    if (!this.driveTold) {
      this.driveTold = true;
      g.ui.toast(g.solo ? 'Стук гонит зверей прочь от вас — в отряде так выгоняют зверя на товарищей' : 'Звери в 80 м уходят прочь от вас — гоните их на стрелков', '', 4200);
    }
  }
  /** Заказ егеря отряду: новый, счёт, выполнен (награда — тем, кто в долине) или сорван. */
  onOrder(m) {
    const g = this.g;
    const o = m.o;
    if (!o) return;
    const was = this.order && this.order.id === o.id ? this.order : null;
    this.order = { ...o, t0: this.T };
    if (m.fresh) {
      g.ui.banner('Заказ егеря отряду', 'gold', 2600);
      g.ui.toast(`${orderText(o)} — за ${o.min} мин. Каждому: +${o.coins} монет, +${o.xp} опыта`, 'gold', 6500);
      g.audio.found();
    } else if (o.done && !(was && was.done)) {
      if (g.state === 'world') {
        const p = g.profile;
        const before = levelInfo(p.xp).lvl;
        p.coins += o.coins;
        p.xp += o.xp;
        p.stats.orders = (p.stats.orders || 0) + 1;
        const after = levelInfo(p.xp).lvl;
        g.ui.banner('Заказ егеря выполнен', 'good', 3000);
        g.ui.toast(`Отряду спасибо: +${o.coins} монет, +${o.xp} опыта`, 'good', 4200);
        g.audio.kill(1);
        if (after > before) g.levelUp(after);
        saveProfile(p);
        g.ui.refreshHud();
      }
    } else if (o.fail && !(was && was.fail)) g.ui.toast('Заказ егеря не успели — новый будет через минуту', 'bad', 3800);
    else if (was && o.c > was.c) g.ui.toast(`Заказ: ${orderText(o)} — ${o.k === 'kg' ? Math.round(o.c) + ' / ' + o.n + ' кг' : o.c + ' / ' + o.n}`, '', 2600);
    if (o.done || o.fail) {
      const id = o.id;
      setTimeout(() => {
        if (this.order && this.order.id === id) {
          this.order = null;
          g.ui.order(null);
        }
      }, 8000);
    }
  }
  /** Новый рекорд долины (трофей кого-то из отряда вошёл в тройку по виду). */
  onRecord(m) {
    const g = this.g;
    const a = ANIMAL_BY_ID[m.sp];
    if (!a) return;
    const mine = m.name === g.profile.name;
    g.ui.feed(`Рекорд долины: <b>${esc(m.name)}</b> — ${a.name.toLowerCase()}, ${fmtKg(m.w)}, место ${m.place} из ${m.of}`, 'gold');
    if (mine) g.ui.banner(m.place === 1 ? 'Рекорд долины!' : `В рекордах долины: место ${m.place}`, 'legend', 3200);
    g.records && g.records(true);
  }
  /** Друг забрал трофей: кто помогал (попал, отметил, был рядом) — получает долю опыта. */
  onFriendTrophy(d, from) {
    const g = this.g;
    const a = ANIMAL_BY_ID[d.sp];
    if (!a) return;
    const medal = d.medal ? ` · ${MEDALS[d.medal]}` : '';
    g.ui.feed(`<b>${esc(from.card.name)}</b> взял трофей: <b style="color:${RARITY[a.rar].color}">${a.name}</b>, ${fmtKg(d.w)}${medal}`, 'gold');
    this.pings = this.pings.filter((q) => q.beast !== d.id);
    const st = from.st;
    const near = st && Math.hypot(st[0] - g.player.x, st[2] - g.player.z) < 160;
    if (this.touched.has(d.id) || near) {
      const tr = makeTrophy({ sp: d.sp, w: d.w, q: 0 }, { zone: 'body', dist: d.dist, clean: !!d.clean });
      tr.medal = d.medal | 0;
      const rec = recordAssist(g.profile, tr);
      g.ui.toast(`Помощь отряду: +${rec.xp} опыта`, 'good', 2600);
      if (rec.levelUp) g.levelUp(rec.levelUp);
      saveProfile(g.profile);
      g.ui.refreshHud();
    }
    this.touched.delete(d.id);
  }

  // ───── манок ─────
  call() {
    const g = this.g;
    const kit = this.kit;
    if (this.blow >= 0) return;
    const left = this.callAt + kit.call.cool - this.T;
    if (left > 0) return g.ui.toast(`Манок: подождите ${Math.ceil(left)} с — частый голос зверя пугает`, '', 1800);
    this.blow = 0;
    this.using = true;
    g.audio.call(kit.call);
    g.ev('call', {});
  }
  callDone() {
    const g = this.g;
    const kit = this.kit;
    const pl = g.player;
    this.callAt = this.T;
    let heard = 0;
    if (this.herd) {
      heard = this.herd.call(pl.x, pl.z, kit.call.id, g.me.id);
      this.drain();
    } else this.send('call', { x: Math.round(pl.x), z: Math.round(pl.z), call: kit.call.id });
    if (this.herd && !heard) g.ui.toast('Тишина: быков рядом нет. Попробуйте ближе к пади или на заре', '', 3200);
    this.hud();
  }

  // ───── следы ─────
  readTrack(t) {
    const g = this.g;
    const a = ANIMAL_BY_ID[t.sp];
    const age = Math.max(0, this.T - t.t);
    const fresh = age < 90 ? 'совсем свежий' : age < 420 ? `прошёл ${Math.max(2, Math.round(age / 60))} мин назад` : 'старый, остыл';
    const where = sideName(Math.sin(t.yaw), Math.cos(t.yaw));
    this.animals.follow(t, 120);
    const xp = recordDeed(g.profile, 'track');
    g.ui.readout({ title: t.b ? `Кровь: ${a.name.toLowerCase()} ранен` : `След: ${a.name.toLowerCase()}`, lines: [TRACK_NAMES[a.track[0]], fresh, `ушёл на ${where}`], color: t.b ? '#ff6a5c' : RARITY[a.rar].color });
    g.audio.found();
    g.progress({ t: 'track' }, xp);
  }

  /** События своей модели стада — в игру. */
  drain() {
    const h = this.herd;
    if (!h || !h.events.length) return;
    const ev = h.events.splice(0);
    for (const e of ev) this.onEvent(e);
  }

  // ───── кадр ─────
  /**
   * dt — шаг кадра, T — секунды комнаты, hours — час в долине, i — ввод, free — управление у игрока (не открыто меню).
   */
  update(dt, T, hours, i, free) {
    const g = this.g;
    const pl = g.player;
    const vm = g.vm;
    const kit = this.kit;
    const p = g.profile;
    this.T = T;
    const wx = g.weather;
    const wind = (this.wind = windAt(g.seed, T, wx.wind));
    // без сознания: экран тёмный, потом — кордон
    if (this.down > 0) {
      this.down -= dt;
      if (this.down <= 0) {
        this.down = 0;
        this.hp = 60;
        g.respawn();
        g.ui.health(this.hp);
      }
      free = false;
    }
    // ── что в руках ──
    if (free) {
      if (i.hit('Digit1')) this.equip('rifle');
      else if (i.hit('Digit2')) this.equip('bino');
      else if (i.hit('Digit3')) this.equip('call');
      if (i.wheel && !this.aiming && !this.using) this.equip(TOOLS[(TOOLS.indexOf(this.tool) + (i.wheel > 0 ? 1 : 2)) % 3]);
      // колесо выбора: удерживать G, отвести мышь, отпустить
      const gDown = i.down('KeyG');
      if (gDown && !this.wheel) {
        this.wheel = true;
        this.wheelSel = this.tool;
        this.whX = this.whY = 0;
      } else if (!gDown && this.wheel) {
        this.wheel = false;
        this.equip(this.wheelSel);
      }
      if (this.wheel) {
        this.whX += i.lookDX;
        this.whY += i.lookDY;
        const m = Math.hypot(this.whX, this.whY);
        if (m > 120) {
          this.whX *= 120 / m;
          this.whY *= 120 / m;
        }
        if (m > 34) {
          // секторы колеса: карабин — слева вверху, бинокль — справа вверху, манок — внизу
          const a = Math.atan2(this.whX, -this.whY); // 0 — вверх, по часовой
          this.wheelSel = a >= 0 && a <= 2.094 ? 'bino' : a < 0 && a >= -2.094 ? 'rifle' : 'call';
        }
        i.lookDX = i.lookDY = 0;
      }
    } else if (this.wheel) this.wheel = false;
    g.ui.wheel(this.wheel ? { sel: this.wheelSel } : null);

    const rifle = this.tool === 'rifle';
    const act = free && !this.wheel;
    // прицел: удерживать правую кнопку (или переключать — в настройках)
    if (settings.aimToggle) {
      if (act && i.hit('Secondary')) this.aimLock = !this.aimLock;
    } else this.aimLock = act && i.aim;
    if (!act) this.aimLock = settings.aimToggle ? this.aimLock : false;
    this.aiming = rifle && this.aimLock && this.bolt < 0 && this.load < 0 && pl.run < 0.5;
    if (this.tool === 'bino') this.using = act && (this.aimLock || i.hold);
    else if (this.tool === 'call') this.using = this.blow >= 0;
    else this.using = false;
    // ── карабин ──
    if (rifle && act) {
      if (i.hit('Primary')) this.fire();
      if (i.hit('KeyR')) this.reload();
    }
    if (this.bolt >= 0) {
      const was = this.bolt;
      this.bolt += dt / kit.rifle.bolt;
      if (was < 0.14 && this.bolt >= 0.14) g.audio.boltOpen();
      if (was < 0.58 && this.bolt >= 0.58) g.audio.boltClose();
      if (this.bolt >= 1) this.bolt = -1;
    }
    if (this.load >= 0) {
      const was = this.load;
      this.load += dt / kit.rifle.reload;
      const need = Math.min(kit.rifle.mag, p.ammo) - this.mag;
      // патроны вкладываются по одному, между 30 % и 75 % времени
      for (let k = 0; k < need; k++) {
        const at = 0.3 + (0.45 * (k + 0.5)) / Math.max(1, need);
        if (was < at && this.load >= at) g.audio.round();
      }
      if (was < 0.82 && this.load >= 0.82) g.audio.boltClose();
      if (this.load >= 1) {
        this.load = -1;
        this.mag = Math.min(kit.rifle.mag, p.ammo);
        this.hud();
      }
    }
    // ── манок ──
    if (this.tool === 'call' && act && i.hit('Primary')) this.call();
    if (this.blow >= 0) {
      this.blow += dt / 2.7;
      if (this.blow >= 1) {
        this.blow = -1;
        this.callDone();
      }
    }
    if (this.tool === 'call' && Math.ceil(this.callAt + kit.call.cool - T) !== this.coolShown) {
      this.coolShown = Math.ceil(this.callAt + kit.call.cool - T);
      this.hud();
    }
    // ── дыхание и качание ствола ──
    const wantHold = this.aiming && act && i.down('ShiftLeft') && this.breath > 0.4;
    this.holding = wantHold || (this.holding && this.aiming && i.down('ShiftLeft') && this.breath > 0);
    this.breath = clamp(this.breath + (this.holding ? -dt : dt * 0.55), 0, HOLD);
    this.swayT += dt * (this.holding ? 0.45 : 1) * (this.breath < 0.6 && !this.holding ? 1.7 : 1);
    const zoomed = this.aiming || (this.tool === 'bino' && this.using);
    const A = 0.0034 * (rifle ? kit.rifle.sway : 0.5) * (pl.crouch ? 0.6 : 1) * (pl.perch ? 0.8 : 1) * (this.holding ? 0.22 : 1) * (1 + Math.min(2.2, pl.speed * 1.1)) * (this.breath < 0.6 && !this.holding ? 1.8 : 1);
    const st = this.swayT;
    const sx = zoomed ? A * (Math.sin(st * 0.93) + 0.45 * Math.sin(st * 2.31 + 1.3)) : 0;
    const sy = zoomed ? A * (0.8 * Math.sin(st * 1.37 + 0.6) + 0.4 * Math.sin(st * 2.9)) : 0;
    this.sway.x = damp(this.sway.x, sx, 10, dt);
    this.sway.y = damp(this.sway.y, sy, 10, dt);
    // ── поле зрения: прицел и бинокль ──
    const base = settings.fov;
    const fovFor = (zoom) => (2 * Math.atan(Math.tan((base * Math.PI) / 360) / zoom) * 180) / Math.PI;
    const scopeOn = rifle && this.aiming && vm.aimK > 0.55;
    const binoOn = this.tool === 'bino' && this.using && vm.useK > 0.6;
    pl.fovTo = scopeOn ? fovFor(kit.rifle.zoom) : binoOn ? fovFor(kit.optic.zoom) : rifle && this.aiming ? fovFor(1.25) : 0;
    pl.fovK = scopeOn || binoOn ? 16 : 11;
    pl.slow = this.aiming || (this.tool === 'bino' && this.using) ? 0.5 : this.blow >= 0 ? 0.4 : 1;
    this.overlay.scope = scopeOn && kit.rifle.scope && vm.aimK > 0.86 ? kit.rifle.zoom : 0;
    this.overlay.bino = binoOn && vm.useK > 0.9 ? kit.optic.zoom : 0;
    this.overlay.hold = this.holding ? 1 : 0;
    this.overlay.breath = this.breath / HOLD;
    this.overlay.night = !!kit.optic.night && !!this.overlay.bino;

    // ── звери ──
    const noise = (pl.speed < 0.3 ? 0 : pl.crouch ? 0.22 : pl.speed > 5 ? 1.4 : 0.62) * kit.quiet + (pl.wade > 0.1 && pl.speed > 0.3 ? 0.3 + Math.min(0.5, pl.wade * 0.6) : 0); // вброд — с плеском: по пояс слышно далеко
    // стрелок на номере (роль в отряде) стоит не шевелясь — зверь, которого гонят, замечает его позже
    const stand = !g.solo && g.profile.role === 'stand' && pl.speed < 0.3 && !this.aiming;
    const vis = (pl.crouch ? 0.6 : 1) * (pl.speed < 0.3 ? 0.55 : 1) * kit.hide * (pl.perch ? 0.7 : 1) * (stand ? 0.65 : 1);
    const scent = kit.nose * (pl.perch ? 0.45 : 1) * (stand ? 0.85 : 1);
    this.presence = { noise, vis, scent };
    if (this.herd) {
      this.acc += dt;
      const me = [{ id: g.me.id, x: pl.x, z: pl.z, noise, vis, scent }];
      let n = 0;
      while (this.acc >= 0.1 && n++ < 5) {
        this.acc -= 0.1;
        this.herd.step(0.1, T, hours, this.down > 0 ? [] : me, wx, wind);
      }
      if (n) {
        this.animals.sync(this.herd.snap());
        if (this.herd.trackSeq !== this.seq) {
          this.animals.addTracks(this.herd.tracksAfter(this.seq));
          this.seq = this.herd.trackSeq;
        }
        this.drain();
      }
    }
    this.animals.update(dt, T, g.camera, 1 - g.world.night * 0.75, { lie: g.world.snowy, fall: g.world.wx.snow });
    this.voices(dt);
    this.stepBullets(dt);
    // вспышка и следы пуль гаснут
    if (this.flashT > 0) {
      this.flashT -= dt;
      if (this.flashT <= 0) this.flashM.visible = false;
    }
    {
      const al = this.tracerMesh.geometry.attributes.aAlpha;
      let any = false;
      for (let k = 0; k < this.tracerN; k++) {
        if (this.tracerLife[k] > 0) {
          this.tracerLife[k] = Math.max(0, this.tracerLife[k] - dt * 3.2);
          any = true;
        }
        const a = this.tracerLife[k] * 0.3;
        al.setX(k * 2, 0);
        al.setX(k * 2 + 1, a);
      }
      if (any || this.tracerDirty) al.needsUpdate = true;
      this.tracerDirty = any;
    }
    // ── здоровье ──
    if (this.hp < 100 && T - this.hurtAt > 8 && !this.down) {
      this.hp = Math.min(100, this.hp + dt * 4);
      if (Math.floor(this.hp) !== this.hpShown) g.ui.health((this.hpShown = Math.floor(this.hp)));
    }
    // ── бинокль: кого видим ──
    this.target = null;
    if (this.overlay.bino) {
      const fov = (g.camera.fov * Math.PI) / 180;
      const hit = this.animals.aimed(g.camera, fov * 0.16, 900);
      if (hit) {
        const b = hit.b;
        this.target = hit;
        if (!b.known) {
          b.seen += dt;
          if (b.seen > 0.9) {
            b.known = true;
            const xp = recordDeed(p, 'spot', b.sp);
            g.audio.found();
            g.progress({ t: 'spot', sp: b.sp }, xp);
            saveProfile(p);
          }
        }
      }
    }
    // ── отметка (Q) и загон (H) ──
    if (act && i.hit('KeyQ')) this.doPing();
    if (act && i.hit('KeyH')) this.drive();
    // заказ егеря: часы идут у себя, сервер присылает остаток при каждом изменении
    if (this.order) g.ui.order(this.order, Math.max(0, this.order.left - (T - this.order.t0)));
    this.pings = this.pings.filter((q) => q.until > T);
    // отметка на звере идёт за зверем
    for (const q of this.pings) {
      if (!q.beast) continue;
      const b = this.animals.map.get(q.beast);
      if (!b) {
        if (q.kind === 'beast') q.until = 0;
        continue;
      }
      q.x = b.x;
      q.z = b.z;
      q.y = b.y + b.top;
    }
    // ── что под ногами и рядом: след, трофей, егерь, вышка ──
    this.interact(dt, i, act);
    // ── где мы ──
    this.placeT = (this.placeT || 0) - dt;
    if (this.placeT <= 0) {
      this.placeT = 0.5;
      const pc = placeAt(pl.x, pl.z);
      const id = pc ? pc.id : '';
      if (id !== this.place) {
        this.place = id;
        if (pc) g.onPlace(pc);
      }
    }
  }
  interact(dt, i, act) {
    const g = this.g;
    const pl = g.player;
    const kit = this.kit;
    let what = null;
    if (act && !this.aiming && !(this.tool === 'bino' && this.using) && this.blow < 0) {
      const L = SITES.ladder;
      const V = SITES.vendor;
      const body = this.animals.carcassNear(pl.x, pl.z, 3.2);
      if (pl.perch) {
        if (Math.hypot(pl.x - L.px, pl.z - L.pz) < 1.6) what = { k: 'down', text: 'Спуститься с вышки', hold: 0 };
      } else if (body) what = { k: 'take', b: body, text: `Забрать трофей: ${body.a.name.toLowerCase()}`, hold: 2.2 * kit.trackK + 0.6 };
      else if (V && Math.hypot(pl.x - V.x, pl.z - V.z) < 3.6) what = { k: 'vendor', text: 'Егерь: сдать трофеи и снаряжение', hold: 0 };
      else if (L && Math.hypot(pl.x - L.x, pl.z - L.z) < 2.2) what = { k: 'up', text: 'Подняться на вышку', hold: 0 };
      else {
        const t = this.animals.trackNear(pl.x, pl.z, 2.4);
        if (t && !(this.animals.glow && this.animals.glow.g === t.g && this.animals.glow.from <= t.t + 2 && !t.b)) what = { k: 'track', t, text: t.b ? 'Осмотреть кровь' : 'Осмотреть след', hold: 1.5 * kit.trackK };
      }
    }
    const key = what ? what.k + (what.b ? what.b.id : what.t ? what.t.g : '') : '';
    if (key !== this.eKey) {
      this.eKey = key;
      this.eHold = 0;
    }
    this.eWhat = what;
    if (!what) return g.ui.prompt(null);
    const pressing = i.down('KeyE');
    if (what.hold) {
      this.eHold = pressing ? this.eHold + dt : Math.max(0, this.eHold - dt * 2);
      if (pressing && !this.eTick) g.audio.rustle();
      this.eTick = pressing;
    }
    const done = what.hold ? this.eHold >= what.hold : i.hit('KeyE');
    g.ui.prompt({ key: 'E', text: what.text, k: what.hold ? clamp(this.eHold / what.hold, 0, 1) : -1 });
    if (!done) return;
    this.eHold = 0;
    this.eKey = '';
    if (what.k === 'take') this.take(what.b);
    else if (what.k === 'track') this.readTrack(what.t);
    else if (what.k === 'vendor') g.ui.openPanel('trade');
    else if (what.k === 'up') g.climb(true);
    else if (what.k === 'down') g.climb(false);
  }

  /** Что показать рукам (viewmodel.js). */
  view(i) {
    const pl = this.g.player;
    return {
      aim: this.aiming ? 1 : 0, run: pl.run, speed: pl.speed, crouch: pl.crouch, lookDX: i.lookDX, lookDY: i.lookDY, bolt: this.bolt, load: this.load,
      use: this.using ? 1 : 0, blow: this.blow >= 0 ? 1 : 0, overlay: !!(this.overlay.scope || this.overlay.bino)
    };
  }
  /** Что разослать о себе (proto.js). */
  net() {
    const pl = this.g.player;
    const pr = this.presence || { noise: 0, vis: 1, scent: 1 };
    const flags = (pl.crouch ? FLAG.crouch : 0) | (this.aiming ? FLAG.aim : 0) | (pl.perch ? FLAG.perch : 0) | (this.down ? FLAG.down : 0) | (this.using ? FLAG.use : 0);
    return [TOOL[this.tool], flags, Math.round(this.hp), Math.round(pr.noise * 100), Math.round(pr.vis * 100), Math.round(pr.scent * 100)];
  }
  /** Подпись к зверю в бинокле. */
  targetInfo() {
    const t = this.target;
    if (!t) return null;
    const b = t.b;
    const a = b.a;
    const kit = this.kit;
    const info = { id: b.id, known: b.known, k: clamp(b.seen / 0.9, 0, 1), x: b.x, y: b.y + a.H * 0.62, z: b.z, size: a.L, dist: t.dist };
    if (!b.known) return info;
    info.name = a.name;
    info.color = RARITY[a.rar].color;
    info.state = (b.st === ST.bugle && b.a.predator ? 'воет' : STATE_WORD[b.st]) || '';
    info.alert = b.st === ST.alert || b.st === ST.flee;
    info.wounded = !!(b.fl & AF.wounded);
    if (kit.optic.range) info.range = Math.round(t.dist);
    if (kit.optic.rate) {
      const pts = antlerPoints(b.sp, b.q);
      info.rate = `${fmtKg(b.w)}${pts ? ` · ${pts} отростков` : ''}`;
    }
    return info;
  }
  dispose() {
    this.animals.clear();
  }
}

function flashCanvas() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(255,250,230,1)');
  grd.addColorStop(0.25, 'rgba(255,214,130,0.85)');
  grd.addColorStop(0.6, 'rgba(255,140,50,0.25)');
  grd.addColorStop(1, 'rgba(255,120,40,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  // лучи
  g.translate(64, 64);
  g.fillStyle = 'rgba(255,235,190,0.8)';
  for (let i = 0; i < 6; i++) {
    g.rotate(Math.PI / 3 + (i % 2) * 0.2);
    g.beginPath();
    g.moveTo(0, -5);
    g.lineTo(58 - (i % 2) * 18, 0);
    g.lineTo(0, 5);
    g.fill();
  }
  return c;
}
export { ANIMALS, levelInfo, deckAt, PLACES, markColor };
