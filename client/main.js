// ОХОТА — клиент. Сцена, игрок, охота, сеть, голос и интерфейс.
import * as THREE from 'three';
import { Gfx, QUALITIES } from './gfx.js';
import { PAL, usePalette } from './palette.js';
import { loadManifest, loadHero, heroes, fpLook, heroEye, heroRim } from './hero.js';
import { setWarmer, modelsBusy } from './models.js';
import { setEnvLight } from './env.js';
import { World, drawMinimap } from './world.js';
import { Character } from './character.js';
import { ViewModel } from './viewmodel.js';
import { Input, Player } from './player.js';
import { Hunt, sideName } from './hunt.js';
import { Fx } from './fx.js';
import { Ripples } from './ripples.js';
import { Remote } from './remote.js';
import { Net } from './net.js';
import { createVoice } from './voice.js';
import { Audio2 } from './audio.js';
import './huntaudio.js';
import { UI } from './ui.js';
import { loadProfile, saveProfile, saveProfileNow, lockProfile, hooks as profileHooks, settings, saveSettings, session } from './profile.js';
import { Cloud } from './cloud.js';
import { S, FLAG, markColor } from './proto.js';
import { MAP_VIEW, FALLS, CAMPFIRE, SPAWNS, CORDON, HAS, cordonAt, groundH, MEADOW, LAKE, riverD, lakeD, blocksAt, canWalk, slopeAt, SPRING, iceK } from './terrain.js';
import { SITES } from './scenery.js';
import { LOC_ID, LOC } from './loc/id.js';
import { LOC_BY_ID, DEFAULT_LOC } from '../shared/locations.js';
import { landOf } from '../shared/lands.js';
import { ITEMS, ANIMALS, ANIMAL_BY_ID, clockHours, fmtCoins } from '../shared/data.js';
import { levelInfo, marketState, weatherAt, WEATHER, newProfile, exportSave, importSave, buy as buyItem, equip as equipItem, sell as sellBag, chainEvent, chainStep, setChainLoc, questEvent, syncQuests, questDay, questText, ammoRelief, hashStr, ROLES } from '../shared/logic.js';
import { $, esc, clamp, damp, isTouch } from './util.js';
import { Perf, isSoftware, newTuner, tuneStep, longShare, pickQuality, scaleFor, newRiser, riseStep, TARGET_MS, UP_WORK_MS, UP_MS, FIT_MS, yieldNow } from './perf.js';
import { PadNav } from './padnav.js';
import { glyphHtml } from './glyphs.js';

// Значки кнопок на сенсорном экране (линии, 24×24)
const tic = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const TOUCH_IC = {
  fire: tic('<path d="M9.500 20.500v-9c0-3 1-5.800 2.500-7.800 1.500 2 2.500 4.800 2.500 7.800v9z"/><path d="M8 20.500h8M9.500 13h5"/>'),
  aim: tic('<circle cx="12" cy="12" r="7"/><path d="M12 2.500v5M12 16.500v5M2.500 12h5M16.500 12h5"/><circle cx="12" cy="12" r=".9" fill="currentColor"/>'),
  bino: tic('<circle cx="7" cy="15.500" r="3.800"/><circle cx="17" cy="15.500" r="3.800"/><path d="M4 13.500 6.500 5h3.200l.8 7.500M20 13.500 17.500 5h-3.200l-.8 7.500M10.500 14h3"/>'),
  pin: tic('<path d="M12 21s-6.200-6.300-6.200-11a6.200 6.200 0 1 1 12.400 0c0 4.700-6.200 11-6.200 11z"/><circle cx="12" cy="10" r="2.200"/>'),
  horn: tic('<path d="M3.500 10.500v3l4 1.200L20 20V4L7.500 9.300z"/><path d="M7.500 9.300v5.400"/>'),
  reload: tic('<path d="M19.500 12a7.500 7.500 0 1 1-2.200-5.300"/><path d="M19.800 3.800v5h-5"/>'),
  breath: tic('<path d="M3 9h10.500a2.800 2.800 0 1 0-2.800-2.800"/><path d="M3 15h13.500a2.800 2.800 0 1 1-2.800 2.800"/><path d="M3 12h7"/>'),
  crouch: tic('<circle cx="11" cy="4.800" r="2.100"/><path d="M11 7.500 9.300 13.500h5.200l1.500 6.500"/><path d="M9.300 13.500 6.500 20M11 8.800l4.200 2.200"/>'),
  stand: tic('<circle cx="12" cy="4.300" r="2.100"/><path d="M12 7v7.500M12 14.500 9.200 21M12 14.500l2.800 6.500M8 10.200h8"/>'),
  jump: tic('<path d="M12 18V5M6.500 10.500 12 5l5.500 5.500M5 21h14"/>'),
  drive: tic('<path d="M4 9.200v5.600h3l5 4.200V5L7 9.200z"/><path d="M16 9.300a3.800 3.800 0 0 1 0 5.400M18.700 6.700a7.600 7.600 0 0 1 0 10.600"/>')
};
import { surfaceU } from './surface.js';
import { initCache, wakeServer } from './offline.js';
import { itemIcon, animalIcon, modelShot } from './icons.js';
import { Board } from './board.js';
import { recs, syncRecords, onRecords } from './records.js';

setChainLoc(LOC_ID); // первая охота: свои цели у каждой локации (shared/logic.js)

const MENU_HOUR = 18.2; // который час на главном экране: золотой час над долиной
const TITLE_A = 3.4; // с какой стороны смотрим на кордон на главном экране (угол дуги, рад)
const CALIB_V = 4; // версия правил подбора качества: сменились пороги — запомненный итог не годится (4 — долгий разгон видеокарты)
const v3 = new THREE.Vector3();
const v4 = new THREE.Vector3();
const VENDOR = LOC.vendor || ['Тихо в долине. Самое время.'];

function setUrl(u) {
  try {
    history.replaceState(null, '', u);
  } catch {
    /* страница открыта из файла — адрес не трогаем */
  }
}
const roomUrl = (code = '') => {
  const q = new URLSearchParams(location.search);
  q.delete('room');
  if (code) q.set('room', code);
  const s = q.toString();
  return s ? '?' + s : location.pathname;
};

class Game {
  constructor() {
    const q = new URLSearchParams(location.search);
    this.params = q;
    this.urlCode = (q.get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
    this.offline = !!window.OHOTA_OFFLINE; // пробная версия без сервера: только одиночная охота
    this.profile = loadProfile();
    // сохранение на сервере: прогресс уходит туда вслед за каждым сохранением в браузере (client/cloud.js)
    this.cloud = new Cloud({
      enabled: !this.offline,
      profile: () => {
        const { fresh, ...rest } = this.profile;
        return rest;
      },
      apply: (save, sum, asked) => this.cloudApply(save, sum, asked),
      changed: () => this.cloudChanged(),
      notify: (kind) => this.cloudNotify(kind)
    });
    profileHooks.saved = () => this.cloud.touch();
    this.canvas = $('#view');
    const touch = isTouch();
    document.body.classList.toggle('touch', touch);
    this.auto = settings.quality === 'auto';
    // на «авто» начинаем с того, что подобрали на этой машине в прошлый раз (calibrate), а не с «высокого»
    const was = this.auto && settings.autoQ && settings.autoQ.v === CALIB_V && QUALITIES.includes(settings.autoQ.tier) ? settings.autoQ : null;
    // ступень, с которой начнёт замер (calibrate): выбор прошлого замера, если автоподбор на ходу его потом снизил
    const wasTier = was && QUALITIES.indexOf(was.cal) > QUALITIES.indexOf(was.tier) ? was.cal : was && was.tier;
    this.gfx = new Gfx(this.canvas, q.get('q') || (this.auto ? (was ? wasTier : touch ? 'medium' : 'high') : settings.quality));
    setWarmer((root) => this.gfx.warm(root)); // текстуры загруженных моделей — видеокарте заранее и по одной (gfx.warm)
    this.perf = new Perf(this.gfx.renderer);
    this.tuner = newTuner();
    this.perfOn = false;
    this.calib = null;
    this.world = new World();
    this.scene = this.world.scene;
    // доска на кордоне: свои трофеи и рекорды долины
    this.board = new Board(this.scene);
    this.board.draw(this.profile, recs);
    onRecords((r) => {
      this.board.draw(this.profile, r);
      if (this.ui && this.ui.panel === 'journal') this.ui.rerender();
    });
    this.camera = new THREE.PerspectiveCamera(settings.fov, this.gfx.w / Math.max(1, this.gfx.h), 0.07, 3400);
    this.camera.rotation.order = 'YXZ';
    this.camera.layers.enable(1); // слой 1 — мелочь, которой нет в отражении воды
    this.scene.add(this.camera);
    this.input = new Input(this.canvas);
    this.input.touch.on = touch;
    this.player = new Player(this.camera);
    this.vm = new ViewModel(this.camera);
    this.vm.setGear(this.profile.equip);
    this.vm.setLook(fpLook(this.profile.look));
    this.vm.setVisible(false);
    // вода отражает мир; сама вода, руки с карабином, трава и дождь в отражение не попадают
    const W = this.world;
    this.gfx.setReflection(W.water.uniforms, [W.water.mesh, W.rings, this.vm.root, ...W.grass.meshes, W.rain.mesh, W.rays.mesh, W.nightfx.wakeMesh, ...(W.scenery.fauna.under || [])].filter(Boolean), W.water.mesh);
    this.fauna = W.scenery.fauna;
    // погода: общая для комнаты, считается из её зерна и часов; ?w=rain|fog|cloudy|clear — насильно (для проверок)
    this.forceWx = WEATHER[q.get('w')] ? q.get('w') : null;
    this.weather = weatherAt('title', 0);
    this.frameNo = 0;
    this.fx = new Fx(this.scene);
    // живая рябь: круги от шагов по воде, пуль и дождя (ripples.js)
    this.ripples = new Ripples(this.gfx.renderer, touch ? 128 : 256).bind(W.water.uniforms);
    this.fx.field = this.ripples;
    this.audio = new Audio2();
    this.audio.wantTapes(['hunt']); // шаги, удары пули, а со временем выстрел и голоса зверей — грузятся с первым звуком
    // звук места: лес у реки — птицы днём, сверчки ночью, гагары на озере на заре
    // forest — записанный лес по часам (утро, день, вечер; audio.js), пока его нет — синтезированные птицы
    // зимой лес молчит: ни птиц, ни сверчков — ветер в ельнике (winter, запись), «поющий» на морозе лёд, днём ворон;
    // ночью в обеих долинах ухает филин
    this.audio.site = LOC.wx.snow
      ? { surf: 0, gulls: false, birds: false, forest: 0, winter: 1, crickets: 0, beds: {}, loons: false, ice: true, owls: true, ravens: true }
      : { surf: 0.12, gulls: false, birds: 'forest', forest: 1, beds: { lake: [0.3, 0.14, 0.4] }, loons: true, owls: true };
    this.audio.setMusicStyle('pine');
    // шаги: трава, галька у воды, доски моста, вода по колено
    this.player.onStep = (land) => {
      const p = this.player;
      if (p.wade > 0.05) {
        this.audio.wade(0.3 + p.wade * 0.5, land ? 0.45 : 0.2);
        this.fx.ripple(p.x, p.z, 0.6 + p.wade, 0.9);
        if (this.fauna.scare) this.fauna.scare(p.x, p.z, 2.8);
      } else this.audio.footstep(p.onDeck || p.perch ? 'wood' : p.wade > 0.12 ? 'water' : iceK(p.x, p.z) > 0.5 ? 'ice' : this.world.snowy > 0.35 ? 'snow' : groundH(p.x, p.z) < 0.5 ? 'stone' : 'grass', land, p.crouch);
    };
    this.state = 'title';
    this.solo = false;
    this.code = '';
    this.seed = 'title';
    this.t0 = Date.now();
    this.players = new Map();
    this.me = { id: 0, slot: 0 };
    this.hostId = 0;
    this.sendT = 0;
    this.frameMs = 16;
    this.fixedHour = q.has('h') ? Number(q.get('h')) : null;
    // для автопроверок: ускорение времени и игра без отрисовки
    this.timeScale = Number(q.get('ts')) || 1;
    this.noRender = q.has('norender');
    this.hours = LOC.start ?? 6.4;
    this.ui = new UI(this);
    this.hunt = new Hunt(this);
    // карта долины рисуется несколько сотен миллисекунд — готовим её чуть позже, не в первый кадр
    setTimeout(() => (this.ui.mapBase = drawMinimap(1160, 1080, MAP_VIEW)), q.has('norender') ? 0 : 1800);
    // егерь за прилавком на кордоне
    this.vendor = new Character({ hero: '' }, { puppet: true });
    this.vendor.group.visible = false;
    this.scene.add(this.vendor.group);
    /** Для подбора палитры на ходу (palette.js): сменить набор цветов и тональную кривую. */
    this.setPalette = (id) => {
      usePalette(id);
      this.gfx.retone();
      return PAL.id;
    };
    this.itemIcon = itemIcon; // значки — для проверок и листов (tools, test)
    this.terrain = { groundH, blocksAt, canWalk, slopeAt, riverD, lakeD, cordonAt }; // правила местности — для проверок
    this.animalIcon = animalIcon;
    this.modelShot = modelShot;
    heroes.onLoad = () => {
      this.vm.setLook(fpLook(this.profile.look));
      this.ui.rerender();
    };
    // герои: список приходит отдельным файлом; у кого герой не выбран — тому достаётся случайный, сменить можно на главном экране
    loadManifest().then(() => {
      if (heroes.byId.has('npc-vendor')) {
        this.vendor.setLook({ hero: 'npc-vendor' });
        this.vendor.group.visible = true;
      }
      const p = this.profile;
      const list = heroes.list.filter((h) => !/^npc-/.test(h.id));
      if (!list.length) return;
      if (!list.some((h) => h.id === (p.look && p.look.hero))) {
        p.look = { hero: list[Math.floor(Math.random() * list.length)].id };
        saveProfile(p);
      }
      loadHero(p.look.hero).then(() => this.vm.setLook(fpLook(p.look)), () => {});
      this.player.eye = heroEye(p.look);
      this.ui.rerender();
    });
    {
      const V = SITES.vendor;
      if (V) {
        this.vendor.group.position.set(V.x, V.y, V.z);
        this.vendor.group.rotation.y = V.ry;
      }
    }
    this.net = new Net(this.netHandlers());
    this.net.getCard = () => this.card();
    this.voice = createVoice({
      send: (m) => this.net.send(m), sendBinary: (b) => this.net.sendBin(b), audioCtx: () => (this.audio.start(), this.audio.ctx),
      onChange: (k) => this.voiceChanged(k), onError: (m) => this.ui.toast(m, 'bad', 5000), getVolume: (vid) => this.voiceVolume(vid)
    });
    this.input.typing = () => this.ui.chatOpen || (document.activeElement && /INPUT|SELECT/.test(document.activeElement.tagName));
    // Геймпад: кнопки в игре нажимают то же, что клавиши (привал, карта, присесть, рюкзак, журнал); в меню и на
    // главном экране крестовина водит рамку по кнопкам (padnav.js). Мышь шевельнулась — рамка прячется.
    this.nav = new PadNav();
    this.input.onPadKey = (code) => this.onKey({ code, repeat: false, pad: true, preventDefault() {} });
    this.input.onPadNav = (a) => this.padNav(a);
    this.input.canUse = () => this.state === 'world' && !!this.hunt.eWhat;
    this.input.aimNow = () => !!this.hunt.aiming;
    addEventListener('mousemove', (e) => {
      if (this.input.device === 'pad' && (Math.abs(e.movementX) + Math.abs(e.movementY) > 2 || !this.input.locked)) this.input.device = 'kb';
    }, { passive: true });
    // подъём ступени качества на ходу (perf.js, riseStep): замеры цены кадра раз в 5 с
    this.riser = newRiser();
    this.input.onFree = () => this.ui.toast('Мышь захватить не удалось — смотрите движением мыши: у краёв экрана камера доворачивается', '', 6500);
    this.input.onLockChange = (locked) => {
      // Esc в игре — привал. Но если захват мыши сорвался сразу после закрытия меню, паузу не навязываем
      if (!locked && this.state === 'world' && !this.ui.panel && !this.ui.chatOpen && !this.input.touch.on && performance.now() - this.input.lockedAt > 700) this.ui.openPanel('pause');
    };
    addEventListener('keydown', (e) => this.onKey(e));
    addEventListener('pointerdown', () => this.audio.start(), { passive: true });
    addEventListener('beforeunload', () => saveProfile(this.profile));
    if (touch) this.bindTouch();
    this.applySettings();
    this.ui.refreshHud();
    this.ui.showTitle();
    this.last = performance.now();
    // кэш игры на устройстве и сервер: из кэша игра открывается раньше, чем проснётся сервер
    this.serverUp = null;
    initCache(this);
    wakeServer((ok) => {
      if (this.serverUp === ok) return;
      this.serverUp = ok;
      const el = $('#srvNote');
      if (el) el.classList.toggle('hidden', ok || this.state !== 'title');
      if (ok) this.cloud.start();
    });
    this.boot();
  }

  // ───── время, егерь ─────
  nowSec() {
    return ((this.solo || !this.net.room ? Date.now() : this.net.now()) - this.t0) / 1000;
  }
  market() {
    const t = Math.max(0, this.nowSec());
    if (!this._m || this._m.period !== Math.floor(t / 600) || this._mseed !== this.seed) {
      this._m = marketState(this.seed, t);
      this._mseed = this.seed;
      if (this._mSaid && this.state === 'world') this.ui.feed(`Егерь: сегодня в цене <b>${this._m.hot.map((id) => ANIMAL_BY_ID[id].name.toLowerCase()).join(' и ')}</b>`);
      this._mSaid = true;
    }
    this._m.nextIn = 600 - (t % 600);
    return this._m;
  }
  vendorLine() {
    return VENDOR[Math.floor(this.nowSec() / 40) % VENDOR.length];
  }

  // ───── отряд ─────
  card() {
    const p = this.profile;
    return { name: p.name || 'Охотник', look: p.look, rifle: p.equip.rifle, optic: p.equip.optic, call: p.equip.call, pack: p.equip.pack, lvl: levelInfo(p.xp).lvl, role: p.role || '' };
  }
  sendCard() {
    if (!this.solo && this.net.room) this.net.send({ t: 'card', card: this.card() });
  }
  /** Роль в отряде: '' — свободная охота, 'drive' — загонщик, 'stand' — стрелок на номере. */
  setRole(role) {
    const p = this.profile;
    if (!ROLES.includes(role) || p.role === role) return;
    p.role = role;
    saveProfile(p);
    this.sendCard();
    this.squadChanged();
    this.audio.ui();
    const say = { drive: 'Загонщик: H — стучать и гнать зверя на товарищей. Добытый ими зверь из загона — и ваш', stand: 'Стрелок на номере: стоите неподвижно — зверь замечает вас позже. Ждите, пока загонщики выгонят', '': 'Свободная охота' };
    this.ui.toast(say[role], 'gold', 5200);
  }
  setName(name) {
    this.profile.name = name.slice(0, 16);
    saveProfile(this.profile);
  }
  setHero(id) {
    const p = this.profile;
    if (!heroes.byId.has(id)) return;
    p.look = { hero: id };
    saveProfile(p);
    this.audio.ui();
    loadHero(id).then(() => {
      if (p.look.hero !== id) return;
      this.vm.setLook(fpLook(p.look));
      this.player.eye = heroEye(p.look);
    }, () => {});
    this.sendCard();
    this.ui.rerender();
  }
  /** На телефоне с Android раскрываем игру на весь экран и кладём его на бок. Вызывать из обработчика нажатия. */
  goFullscreen() {
    if (!this.input.touch.on || document.fullscreenElement || !/Android/i.test(navigator.userAgent)) return;
    try {
      const el = document.documentElement;
      const p = el.requestFullscreen && el.requestFullscreen({ navigationUI: 'hide' });
      if (p && p.then) p.then(() => screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape').catch(() => {})).catch(() => {});
    } catch {
      /* не дали — играем в окне */
    }
  }
  startSolo() {
    this.goFullscreen();
    this.audio.start();
    this.solo = true;
    this.code = '';
    this.seed = 'solo' + Math.floor(Math.random() * 1e9);
    this.t0 = Date.now();
    this.me = { id: 1, slot: 0 };
    this.hostId = 1;
    this.enterWorld();
  }
  createRoom() {
    this.goFullscreen();
    this.audio.start();
    this.solo = false;
    this.net.create(LOC_ID);
    this.ui.toast('Собираю отряд…');
  }
  joinRoom(code) {
    this.goFullscreen();
    this.audio.start();
    this.solo = false;
    const s = session.get();
    this.net.join(code, s && s.code === code ? s.token : undefined);
    this.ui.toast('Ищу отряд…');
  }
  netHandlers() {
    return {
      joined: (m, back) => {
        // отряд охотится на другой локации: открываем страницу её мира и входим заново (жетон входа — в сессии)
        if (m.loc && m.loc !== LOC_ID && LOC_BY_ID[m.loc]) {
          session.set({ code: m.code, token: m.token, at: Date.now() });
          const q = new URLSearchParams(location.search);
          if (m.loc === DEFAULT_LOC) q.delete('loc');
          else q.set('loc', m.loc);
          q.set('room', m.code);
          q.set('go', '1');
          this.ui.toast(`Отряд охотится: ${LOC_BY_ID[m.loc].name}. ${LOC_BY_ID[m.loc].say.build}`, 'gold', 4000);
          setTimeout(() => location.assign('?' + q.toString()), 200);
          return;
        }
        this.code = m.code;
        this.seed = m.seed;
        this.t0 = m.t0;
        this.me = { id: m.id, slot: m.slot };
        this.hostId = m.host;
        for (const p of this.players.values()) p.remote.dispose();
        this.players.clear();
        for (const p of m.players) this.addPlayer(p);
        setUrl(roomUrl(m.code));
        this.urlCode = m.code;
        if (back) {
          this.ui.toast('Связь вернулась', 'good');
          this.net.send({ t: 'mode', m: 'world' });
          this.voice.reconnected();
        } else {
          this.enterWorld();
          if (m.players.length === 0) this.ui.toast(`Отряд собран. Код: ${m.code} — ссылка в меню (Esc)`, 'gold', 6000);
        }
        this.squadChanged();
      },
      in: (m) => {
        const had = this.players.has(m.p.id);
        this.addPlayer(m.p);
        if (!m.back && !had) {
          this.ui.feed(`<b>${esc(m.p.card.name)}</b> ${LOC.say.enter}`);
          this.audio.tone(660, 0.12, 'triangle', 0.1);
          this.audio.tone(880, 0.16, 'triangle', 0.1, null, 0.1);
        }
        this.squadChanged();
      },
      out: (m) => {
        const p = this.players.get(m.id);
        if (!p) return;
        this.ui.feed(`<b>${esc(p.card.name)}</b> ${m.why === 'lost' ? 'потерял связь' : 'ушёл с тропы'}`);
        p.remote.dispose();
        this.players.delete(m.id);
        this.squadChanged();
      },
      card: (m) => {
        const p = this.players.get(m.id);
        if (!p) return;
        p.card = m.card;
        p.remote.setCard(m.card);
        this.squadChanged();
      },
      mode: (m) => {
        const p = this.players.get(m.id);
        if (p) p.mode = m.m;
      },
      host: (m) => {
        this.hostId = m.id;
      },
      sts: (m) => {
        const now = performance.now() / 1000;
        for (const [id, st] of m.a) {
          const p = this.players.get(id);
          if (p) {
            p.st = st;
            p.remote.push(st, now);
          }
        }
      },
      ev: (m) => this.onRemoteEvent(m),
      herd: (m) => this.hunt.onHerd(m),
      took: (m) => this.hunt.gotTrophy(m.tr || null, m.id),
      order: (m) => this.hunt.onOrder(m),
      record: (m) => this.hunt.onRecord(m),
      chat: (m) => {
        const mine = m.id === this.me.id;
        const p = this.players.get(m.id);
        const name = mine ? this.profile.name : p ? p.card.name : '?';
        this.ui.feed(`<b>${esc(name)}:</b> ${esc(m.text)}`, 'chat');
        if (p) p.remote.bubble(m.text, 6);
        if (!mine) this.audio.tone(900, 0.06, 'sine', 0.08);
      },
      error: (m) => {
        if (m.req === 'vjoin') return this.voice.joinError(m.message);
        if (m.req === 'join' || m.req === 'create' || m.code === 'REPLACED' || m.code === 'NET') {
          // отряда больше нет (в нём давно никого не было) или связь не вернуть — на главный экран, прогресс цел
          const was = this.state !== 'title';
          this.voice.leave(true);
          for (const p of this.players.values()) p.remote.dispose();
          this.players.clear();
          this.backToTitle(was && m.code === 'NO_ROOM' ? 'Отряд разошёлся — соберите новый. Трофеи и снаряжение сохранены.' : m.message);
        } else this.ui.toast(m.message, 'bad', 4000);
      },
      // n — какая это попытка вернуться подряд: говорим сразу и потом изредка, а не на каждую
      down: (n, restart) => {
        if (n % 5) return;
        this.ui.toast(restart ? 'Сервер обновляется — через минуту вернёмся в тот же отряд' : 'Связь пропала — пробую вернуться', 'bad', 5000);
      },
      voice: (m) => this.voice.handle(m),
      bin: (b) => this.voice.handleBinary(b)
    };
  }
  addPlayer(p) {
    const old = this.players.get(p.id);
    if (old) old.remote.dispose();
    this.players.set(p.id, { id: p.id, slot: p.slot, card: p.card, mode: p.mode, st: p.st, remote: new Remote(this.scene, p) });
  }
  /** Список отряда: я и друзья — имя, здоровье, голос, расстояние. */
  roster() {
    const v = this.voice.state;
    const voiceOf = (id) => v.roster.find((r) => r.pid === id);
    const pl = this.player;
    const list = [{ id: this.me.id, slot: this.me.slot, name: this.profile.name || 'Охотник', look: this.profile.look, me: true, hp: this.hunt.hp, voice: v.joined, muted: v.muted, talk: v.selfSpeaking, role: this.solo ? '' : this.profile.role }];
    for (const p of this.players.values()) {
      const vr = voiceOf(p.id);
      const st = p.st;
      list.push({
        id: p.id, slot: p.slot, name: p.card.name, look: p.card.look, hp: st ? st[S.HP] ?? 100 : 100, away: p.mode !== 'world' || !st, role: p.card.role || '',
        dist: st ? Math.hypot(st[S.X] - pl.x, st[S.Z] - pl.z) : null, voice: !!vr, muted: vr ? vr.muted : true, talk: vr ? this.voice.isSpeaking(vr.vid) : false
      });
    }
    return list.sort((a, b) => a.slot - b.slot);
  }
  squadChanged() {
    this.ui.setSquad(this.roster());
  }
  voiceChanged(kind) {
    if (kind === 'speaking') return this.squadChanged();
    const v = this.voice.state;
    const chip = $('#voiceChip');
    chip.classList.toggle('hidden', this.solo || this.state !== 'world');
    chip.classList.toggle('off', !v.joined || v.muted);
    $('#voiceTxt').textContent = v.joining ? 'Подключаю…' : !v.joined ? 'Включить голос · V' : v.muted ? 'Микрофон выключен · V' : 'Голос включён · V';
    this.squadChanged();
  }
  voiceVolume(vid) {
    let vol = settings.voiceVol;
    if (settings.near && this.state === 'world') {
      const p = this.players.get(this.voice.pidOf(vid));
      if (p && p.st) vol *= clamp(1.25 - Math.hypot(p.st[S.X] - this.player.x, p.st[S.Z] - this.player.z) / 60, 0.1, 1);
    }
    return vol;
  }
  async toggleVoice() {
    if (this.solo) return;
    this.audio.start();
    const v = this.voice.state;
    if (v.joining) return;
    if (!v.joined) {
      const r = await this.voice.join();
      if (r.ok) {
        this.ui.toast('Голос включён — отряд вас слышит', 'good');
        if (settings.ptt) this.voice.setMuted(true);
      }
    } else {
      this.voice.setMuted(!v.muted);
      this.ui.toast(v.muted ? 'Микрофон выключен' : 'Микрофон включён', v.muted ? '' : 'good', 1400);
    }
  }
  /** Сменить место охоты: мир строится один раз на страницу — открываем её заново с ?loc= (у кряжа — без него). */
  goLoc(id) {
    if (id === LOC_ID || !LOC_BY_ID[id]) return;
    saveProfile(this.profile);
    const q = new URLSearchParams(location.search);
    q.delete('room');
    q.delete('go');
    if (id === DEFAULT_LOC) q.delete('loc');
    else q.set('loc', id);
    const s = q.toString();
    this.ui.toast(`${LOC_BY_ID[id].say.build}`, 'gold', 4000);
    setTimeout(() => location.assign(s ? '?' + s : location.pathname), 120);
  }
  copyLink() {
    const url = `${location.origin}/${roomUrl(this.code).replace(/^\//, '')}`;
    const done = () => this.ui.toast(`Ссылка скопирована: ${url}`, 'good', 3500);
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(done, () => this.ui.toast(url, '', 8000));
    else this.ui.toast(url, '', 8000);
  }
  sendChat(text) {
    if (this.solo) return this.ui.feed(`<b>${esc(this.profile.name)}:</b> ${esc(text)}`, 'chat');
    this.net.send({ t: 'chat', text });
  }

  // ───── переходы ─────
  /** Сменился вид (главный экран ↔ долина): первые секунды новое впервые попадает в кадр — по ним о скорости не судим. */
  settle() {
    this.tuner.bad = this.tuner.good = 0;
    this.tuner.hold = Math.max(this.tuner.hold, 4);
    this.tunePlan = null;
  }
  spawnPoint() {
    const sp = SPAWNS[this.me.slot % SPAWNS.length];
    // лицом от избы — к тропе и долине
    const a = cordonAt(0, 0), b = cordonAt(10, 0);
    return { x: sp[0], z: sp[1], yaw: Math.atan2(-(b[0] - a[0]), -(b[1] - a[1])) };
  }
  recs() {
    return recs;
  }
  /** Рекорды долины: свои лучшие — на сервер, таблицу — к себе (не чаще раза в минуту, если не force). */
  records(force = false) {
    if (!force && performance.now() - (this.recAt || -1e9) < 60000) return;
    this.recAt = performance.now();
    syncRecords(this.profile);
  }
  /** Экран телефона не гаснет, пока идёт охота (в бинокль можно смотреть минутами, не касаясь экрана). */
  wake(on) {
    this.wakeOn = on;
    if (!this.input.touch.on || !navigator.wakeLock) return;
    if (!on) {
      if (this.wakeL) this.wakeL.release().catch(() => {});
      this.wakeL = null;
      return;
    }
    if (this.wakeL || document.hidden) return;
    navigator.wakeLock.request('screen').then((l) => {
      this.wakeL = l;
      l.addEventListener('release', () => {
        if (this.wakeL === l) this.wakeL = null;
      });
      if (!this.wakeOn) this.wake(false);
    }, () => {});
  }
  enterWorld() {
    this.audio.start();
    this.wake(true);
    this.records(true);
    this.ui.dip(); // главный экран стоит в золотом часе, долина — в своём: смену света прячем
    this.state = 'world';
    this.settle();
    const sp = this.spawnPoint();
    this.player.place(sp.x, sp.z, sp.yaw);
    this.player.crouch = false;
    this.player.eye = heroEye(this.profile.look);
    this.hours = this.fixedHour != null ? this.fixedHour : clockHours(Math.max(0, this.nowSec()), LOC.start ?? 6.4, LOC.dayShare);
    this.ui.panel = null;
    this.ui.hideScreen();
    this.ui.hudShow(true);
    this.vm.setVisible(true);
    this.hunt.start();
    this.syncQuests();
    this.ui.refreshHud();
    this.ui.health(this.hunt.hp);
    this.squadChanged();
    this.voiceChanged();
    this.market();
    this.wxKind = null;
    this.placeSeen = this.placeSeen || new Set(['cordon']);
    if (!this.solo) this.net.send({ t: 'mode', m: 'world' });
    // егерь выручит патронами, если охотник совсем пуст
    const got = ammoRelief(this.profile);
    if (got) {
      this.ui.toast(`Егерь выручил: ${got} патронов в долг`, 'good', 4200);
      this.hunt.refreshGear(true);
      saveProfile(this.profile);
    }
    if (!this.profile.seenIntro) {
      this.profile.seenIntro = true;
      saveProfile(this.profile);
      this.ui.openPanel('help', { first: true });
    } else {
      this.input.enabled = true;
      this.input.lock();
    }
  }
  leaveRoom() {
    this.voice.leave(true);
    if (!this.solo) this.net.leave();
    for (const p of this.players.values()) p.remote.dispose();
    this.players.clear();
    this.solo = false;
    setUrl(roomUrl());
    this.urlCode = '';
    this.backToTitle('');
  }
  backToTitle(err) {
    this.state = 'title';
    this.wake(false);
    this.hunt.stop();
    this.vm.setVisible(false);
    this.input.enabled = false;
    this.input.unlock();
    this.ui.hudShow(false);
    this.ui.setMarks([]);
    this.ui.panel = null;
    this.ui.fadeIn();
    this.ui.showTitle(err);
    $('#voiceChip').classList.add('hidden');
  }
  onPanel(name) {
    if (name === 'map') this.mapOpenAt = performance.now();
  }
  /** Вышка: подняться на площадку или спуститься к подножию. */
  climb(up) {
    const L = SITES.ladder;
    const pl = this.player;
    this.ui.dip();
    this.audio.footstep('wood', true, false);
    if (up) {
      pl.perch = L;
      pl.x = L.px;
      pl.z = L.pz;
      pl.y = L.top + 0.11;
      pl.crouch = false;
      if (!this.towerSaid) {
        this.towerSaid = true;
        this.ui.toast(HAS.taiga ? 'С лабаза солонец как на ладони — и запах сюда не доносит. Сидите тихо, бинокль — клавиша 2' : 'С вышки долина как на ладони — и запах сюда не доносит. Бинокль — клавиша 2', 'gold', 5200);
      }
      this.progress({ t: 'climb' });
    } else {
      pl.perch = null;
      pl.x = L.x;
      pl.z = L.z + 1.2;
      pl.y = groundH(pl.x, pl.z);
    }
  }
  /** Очнулись на кордоне (после волков). */
  respawn() {
    const sp = this.spawnPoint();
    this.player.place(sp.x, sp.z, sp.yaw);
    this.player.crouch = false;
    this.ui.fadeIn();
    this.ui.refreshHud();
    saveProfile(this.profile);
  }
  onPlace(pc) {
    this.ui.place(pc.name);
    const done = chainEvent(this.profile, { t: 'place', id: pc.id });
    if (done) this.chainDone(done);
    if (!this.placeSeen.has(pc.id)) {
      this.placeSeen.add(pc.id);
      if (pc.hint && settings.hints !== false) this.ui.toast(pc.hint, 'gold', 5200);
    }
  }
  chainDone(s) {
    this.audio.jingle();
    this.ui.goal(s);
    this.ui.toast(`Цель достигнута: +${s.coins} монет, +${s.xp} опыта`, 'good', 3200);
    clearTimeout(this.goalT);
    this.goalT = setTimeout(() => {
      // первая охота пройдена — дальше задания егеря на день
      if (!chainStep(this.profile)) {
        this.syncQuests();
        this.ui.toast('Первая охота позади! Егерь даёт задания на день — они в рюкзаке (I)', 'gold', 6000);
      }
      this.ui.refreshHud();
    }, 2600);
    saveProfile(this.profile);
  }
  /**
   * Событие охоты → цель первой охоты и задания дня. ev — как у chainEvent и questEvent; xp — опыт, уже начисленный
   * за само событие (для подписи); levelUp — уровень, если он вырос.
   */
  progress(ev, xp = 0, levelUp = 0) {
    const p = this.profile;
    const before = levelInfo(p.xp - 0).lvl;
    const done = chainEvent(p, ev);
    if (done && !done.skipped) this.chainDone(done);
    if (!chainStep(p)) {
      const r = questEvent(p, ev);
      for (const q of r.done) {
        this.ui.toast(`Задание выполнено: ${questText(q)}`, 'gold', 4200);
        this.audio.jingle();
      }
      if (r.bonus) this.ui.toast(`Все задания дня: премия ${fmtCoins(r.bonus)} монет`, 'gold', 5200);
      if (r.levelUp) levelUp = r.levelUp;
    }
    const after = levelInfo(p.xp).lvl;
    if (levelUp || after > before) this.levelUp(Math.max(levelUp, after));
    saveProfile(p);
    this.ui.refreshHud();
    void xp;
  }
  levelUp(lvl) {
    if (this.lvlSaid === lvl) return;
    this.lvlSaid = lvl;
    this.audio.level();
    this.ui.banner(`Уровень ${lvl} · ${levelInfo(this.profile.xp).title}`, 'good', 3200);
    this.sendCard();
  }
  syncQuests() {
    if (chainStep(this.profile)) return false;
    const got = syncQuests(this.profile, questDay(Date.now(), new Date().getTimezoneOffset()));
    if (got) saveProfile(this.profile);
    return got;
  }

  // ───── егерь: лавка и трофеи ─────
  buy(id) {
    const r = buyItem(this.profile, id);
    if (!r.ok) {
      this.audio.error();
      return this.ui.toast(r.error, 'bad');
    }
    this.audio.buy();
    this.afterGear();
    this.ui.toast(`Куплено: ${ITEMS[id].name}`, 'good');
  }
  equip(id) {
    const r = equipItem(this.profile, id);
    if (!r.ok) return this.ui.toast(r.error, 'bad');
    this.audio.equip();
    this.afterGear();
  }
  afterGear() {
    saveProfile(this.profile);
    this.hunt.refreshGear();
    this.sendCard();
    this.ui.refreshHud();
    this.ui.rerender();
  }
  sell(index) {
    const p = this.profile;
    const r = sellBag(p, index, this.market());
    if (!r.ok) return this.ui.toast(r.error, 'bad');
    this.audio.coin(Math.min(6, 1 + r.n));
    this.ui.toast(`Сдано трофеев: ${r.n} — ${fmtCoins(r.total)} монет`, 'gold', 3200);
    this.progress({ t: 'sell', total: r.total });
    this.ui.rerender();
  }

  // ───── сохранение ─────
  saveToFile() {
    const p = this.profile;
    const text = exportSave(p, Date.now());
    const d = new Date();
    const who = String(p.name || '').replace(/[^\p{L}\p{N}_-]+/gu, '') || 'save';
    const name = `ohota-${who}-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.json`;
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    this.ui.toast(`Файл сохранения скачан: ${name}`, 'good', 3600);
    return { name, text };
  }
  async loadFromFile(file) {
    if (!this.solo && this.state !== 'title') return this.ui.toast('Загрузить сохранение можно в одиночной охоте или с главного экрана', 'bad', 4200);
    let text = '';
    try {
      if (file.size > 2e6) throw new Error('big');
      text = await file.text();
    } catch {
      this.audio.error();
      return this.ui.toast('Файл не читается', 'bad');
    }
    const r = importSave(text);
    if (!r.ok) {
      this.audio.error();
      return this.ui.toast(r.why, 'bad', 4200);
    }
    this.pendingSave = r;
    if (this.ui.panel === 'save') this.ui.renderSave();
  }
  /** Заменить прогресс загруженным сохранением: пишем сразу и открываем игру заново — так всё встаёт на места. */
  applySave() {
    const r = this.pendingSave;
    if (!r) return;
    this.pendingSave = null;
    const look = r.profile.look || this.profile.look;
    saveProfileNow({ ...r.profile, look });
    lockProfile();
    this.cloud.touch({ force: true });
    this.cloud.hold();
    this.ui.toast('Сохранение загружено — открываем игру заново', 'good', 2000);
    if (!this.noReload) setTimeout(() => location.reload(), 700);
  }
  /** Принять сохранение с сервера: с другого устройства (само) или по коду (asked — игрок сам попросил). */
  cloudApply(save, sum, asked) {
    if (!this.hunt || !this.ui) return false; // игра ещё собирается
    const r = importSave(exportSave(save, 0));
    if (!r.ok) {
      this.ui.toast('Сохранение с сервера не читается — оставляем то, что на этом устройстве', 'bad', 6000);
      return true;
    }
    const p = this.profile;
    const look = r.profile.look && r.profile.look.hero ? r.profile.look : p.look;
    for (const k of Object.keys(p)) delete p[k];
    Object.assign(p, r.profile, { look });
    saveProfileNow(p);
    this.vm.setLook(fpLook(look));
    this.player.eye = heroEye(look);
    this.hunt.refreshGear(true);
    this.sendCard();
    if (this.state !== 'title') {
      this.syncQuests();
      this.squadChanged();
    }
    this.ui.refreshHud();
    this.ui.rerender();
    this.ui.toast(`${asked ? 'Сохранение загружено' : 'Прогресс обновлён — вы играли на другом устройстве'}: ${r.name || 'Охотник'}, уровень ${r.lvl}`, 'good', 5000);
    return true;
  }
  cloudChanged() {
    const ui = this.ui;
    if (!ui) return;
    if (ui.panel === 'save' && ui.saveKey !== ui.saveShape()) ui.renderSave();
    else if (ui.panel === 'save' || ui.panel === 'settings') {
      const line = $('#saveLine');
      if (line) line.textContent = ui.saveLine();
    }
  }
  cloudNotify(kind) {
    if (kind === 'clash' && this.ui) this.ui.toast('Сохранение на сервере и на этом устройстве разошлись. Откройте «Настройки → Сохранение и перенос» и выберите, какое оставить', 'bad', 9000);
  }
  async cloudLookup(text) {
    this.pendingCode = null;
    const r = await this.cloud.lookup(text);
    if (!r.ok) {
      this.audio.error();
      const why = { BAD_CODE: 'В коде сохранения 16 букв и цифр — проверьте, всё ли набрано', SAME: 'Это код этого же устройства — прогресс уже здесь', NO_SAVE: 'Под таким кодом сохранения нет', NET: 'Нет связи с сервером' }[r.code] || 'Не получилось — попробуйте ещё раз';
      return this.ui.toast(why, 'bad', 4600);
    }
    this.pendingCode = r;
    if (this.ui.panel === 'save') this.ui.renderSave();
  }
  cloudAdopt() {
    const r = this.pendingCode;
    if (!r) return;
    this.pendingCode = null;
    if (!this.cloud.adopt(r)) return this.ui.toast('Сейчас загрузить не получится — попробуйте чуть позже', 'bad', 4200);
    if (this.ui.panel === 'save') this.ui.renderSave();
  }
  resetProgress() {
    const name = this.profile.name;
    const look = this.profile.look;
    for (const k of Object.keys(this.profile)) delete this.profile[k];
    Object.assign(this.profile, newProfile(), { name, look, seenIntro: true });
    saveProfile(this.profile);
    this.cloud.touch({ force: true }); // игрок сам стёр прогресс — на сервере он тоже обнуляется
    this.hunt.refreshGear(true);
    this.sendCard();
    this.ui.refreshHud();
    this.ui.closePanel();
    this.ui.toast('Начинаем с чистого листа', 'good');
  }
  /**
   * Сменить ступень качества без замирания: у ступени свои шейдеры — сначала собираем их в фоне, потом переключаем
   * и сразу показываем всё спрятанное (rewarm). then — что сделать вместе с переключением.
   */
  switchTier(tier, then = () => {}) {
    const g = this.gfx;
    this.tierWant = tier;
    if (g.quality === tier) return then();
    if (!this.prepared || this.noRender) {
      g.setQuality(tier);
      return then();
    }
    this.tierBusy = true;
    g.shaders(this.scene, this.camera, tier).then(() => {
      this.tierBusy = false;
      if (this.tierWant !== tier) return; // пока собирали, выбрали другую
      g.setQuality(tier);
      then();
      this.rewarm();
      if (this.ui.panel === 'settings') this.ui.rerender();
    });
  }
  applySettings() {
    if (!this.player.fovTo) {
      this.camera.fov = settings.fov;
      this.camera.updateProjectionMatrix();
    }
    this.audio.applyVolume();
    const auto = settings.quality === 'auto';
    if (!this.params.get('q')) {
      if (!auto) {
        const full = this.auto || settings.drs === false; // выбрали качество сами — разрешение полное
        this.gfx.setSharp(false);
        this.switchTier(settings.quality, () => full && this.gfx.setScale(1));
      } else if (!this.auto && !this.booting) {
        // вернулись на «авто»: берём то, что подобрано для этой видеокарты
        const a = settings.autoQ;
        if (a && a.gpu === this.perf.gpu && QUALITIES.includes(a.tier)) this.switchTier(a.tier, () => (this.gfx.setSharp(!!a.sharp && a.v === CALIB_V), this.gfx.setScale(a.scale || 1)));
      }
    }
    this.auto = auto;
    this.tuner = this.freshTuner();
    if (this.perfOn !== !!settings.fps) this.togglePerf(!!settings.fps);
    if (this.ui) {
      this.ui.hintKey = '';
      if (this.state === 'world') this.ui.goal();
    }
  }

  // ───── события отряда ─────
  ev(k, d) {
    if (!this.solo) this.net.send({ t: 'ev', k, d });
  }
  rumble(ms, strong) {
    const gp = navigator.getGamepads ? [...navigator.getGamepads()].find((g) => g && g.vibrationActuator) : null;
    if (gp) gp.vibrationActuator.playEffect('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: strong * 0.6 }).catch(() => {});
    else if (navigator.vibrate && this.input.touch.on) navigator.vibrate(ms);
  }
  onRemoteEvent(m) {
    const p = this.players.get(m.id);
    if (!p) return;
    const d = m.d || {};
    const pl = this.player;
    const st = p.st;
    const dist = st ? Math.hypot(st[S.X] - pl.x, st[S.Z] - pl.z) : 999;
    const pan = st && dist > 0.1 ? clamp(((st[S.X] - pl.x) * Math.cos(pl.yaw) - (st[S.Z] - pl.z) * Math.sin(pl.yaw)) / dist, -1, 1) : 0;
    if (m.k === 'ping') this.hunt.onPing(d, p);
    else if (m.k === 'shot') this.audio.shotFar(clamp(1.15 - dist / 700, 0.04, 1), pan, Math.min(2, dist / 340));
    else if (m.k === 'call') {
      if (dist < 420) this.audio.bugle(clamp(1 - dist / 420, 0.05, 1) * 0.8, pan, false, dist);
    } else if (m.k === 'trophy') this.hunt.onFriendTrophy(d, p);
    else p.remote.event(m.k, d);
  }

  // ───── клавиши ─────
  onKey(e) {
    const ui = this.ui;
    if (e.code === 'F3') {
      e.preventDefault();
      return this.togglePerf();
    }
    if (ui.chatOpen) {
      if (e.code === 'Escape') {
        this.input.lockedAt = performance.now(); // Esc заодно отпускает мышь — привал из-за этого не открываем
        ui.chat(false);
      }
      return;
    }
    const act = document.activeElement;
    if (act && act.tagName === 'INPUT' && act.type !== 'range') {
      if (e.code === 'Enter' && act.id === 'cloudcode') {
        const b = $('[data-a="cloudlink"]');
        if (b) b.click();
        return;
      }
      if (e.code === 'Enter' && this.state === 'title' && !ui.panel) {
        const b = act.id === 'code' ? $('[data-a="join"]') : $('[data-a="solo"]');
        if (b) b.click();
      }
      if (!(e.code === 'Escape' && ui.panel)) return;
      act.blur();
    }
    if (e.code === 'KeyV' && this.state === 'world' && !e.repeat) {
      if (settings.ptt && this.voice.state.joined) this.voice.setMuted(false);
      else this.toggleVoice();
      return;
    }
    if (ui.panel) {
      if (e.code === 'Escape' || (e.code === 'Tab' && ui.panel === 'map') || (e.code === 'KeyI' && ui.panel === 'bag') || (e.code === 'KeyJ' && ui.panel === 'journal') || (e.code === 'KeyM' && ui.panel === 'map')) {
        e.preventDefault();
        // карта открывается и закрывается одной клавишей: не закрывать её тем же нажатием, что открыло
        if (ui.panel === 'map' && performance.now() - (this.mapOpenAt || 0) < 250) return;
        if (ui.panel !== 'pause' && this.state === 'world' && ui.popts && ui.popts.from === 'pause') return ui.openPanel('pause');
        return ui.closePanel();
      }
      if (e.code === 'Enter') return ui.doAction();
      return;
    }
    if (this.state !== 'world' || e.repeat) return;
    if (e.code === 'Tab' || e.code === 'KeyM') {
      e.preventDefault();
      ui.openPanel('map');
    } else if (e.code === 'KeyI') ui.openPanel('bag');
    else if (e.code === 'KeyJ') ui.openPanel('journal');
    else if (e.code === 'Enter') ui.chat(true);
    else if (e.code === 'Escape') ui.openPanel('pause');
    else if (e.code === 'KeyC') this.player.crouch = this.player.perch ? false : !this.player.crouch;
  }
  /** Подписи кнопок под устройство: клавиатура или геймпад (Xbox, PlayStation). На телефоне подсказок нет — там кнопки. */
  glyph(action) {
    const i = this.input;
    return glyphHtml(action, i.device === 'pad' ? 'pad' : 'kb', i.pad.kind);
  }
  hints() {
    if (settings.hints === false) return '';
    const h = this.hunt;
    const k = (action, text) => `<span>${this.glyph(action)}${text}</span>`;
    const out = [];
    if (h.tool === 'rifle') {
      out.push(k('aim', 'прицел'), k('fire', 'выстрел'));
      if (h.aiming) out.push(k('breath', 'дыхание'));
      else out.push(k('reload', 'зарядить'));
    } else if (h.tool === 'bino') {
      out.push(k('aim', 'смотреть'));
      if (h.overlay.bino) out.push(k('mark', 'отметить зверя'));
    } else out.push(k('fire', 'трубить'));
    if (!h.aiming && !h.overlay.bino) out.push(k('crouch', this.player.crouch ? 'встать' : 'красться'), k('mark', 'отметка'), k('wheel', 'снаряжение'), k('map', 'карта'));
    // загонщику — главное его дело
    if (!this.solo && this.profile.role === 'drive' && !h.aiming) out.unshift(k('drive', 'гнать зверя'));
    return out.join('');
  }
  /** Геймпад в меню (Input.onPadNav): рамка по кнопкам, A — нажать, B и Menu — назад, View — закрыть карту, плечи — вкладки. */
  padNav(a) {
    const N = this.nav;
    N.show(true);
    if (a === 'up' || a === 'down' || a === 'left' || a === 'right') return N.move(a);
    if (a === 'ok') return N.ok();
    if (a === 'tabL' || a === 'tabR') return N.tab(a === 'tabR' ? 1 : -1);
    if (a === 'tabL2' || a === 'tabR2') return N.tab(a === 'tabR2' ? 1 : -1, true);
    const key = (code) => this.onKey({ code, repeat: false, pad: true, preventDefault() {} });
    if (a === 'back' || a === 'menu') {
      if (document.activeElement && document.activeElement.tagName === 'INPUT') document.activeElement.blur();
      if (this.ui.panel || this.ui.chatOpen) key('Escape');
    } else if (a === 'map' && this.ui.panel === 'map') key('Tab');
  }
  /**
   * Сенсорное управление. Слева — плавающий стик: где коснулись, там и встал; до упора — бег. Справа — взгляд
   * (вести пальцем по экрану) и кнопки у большого пальца: огонь, прицел или бинокль, зарядить, дыхание (в прицеле),
   * присесть, прыжок, метка, стук (загонщику). Снаряжение — касанием по поясу, карта — по мини-карте; подсказка
   * действия («Осмотреть след», «Забрать трофей») сама стала кнопкой: коснуться или держать.
   */
  bindTouch() {
    const t = this.input.touch;
    const I = this.input;
    $('#touch').classList.remove('hidden');
    for (const [id, ic] of [['#tReload', 'reload'], ['#tBreath', 'breath'], ['#tJump', 'jump'], ['#tPing', 'pin'], ['#tDrive', 'drive']]) $(id).firstElementChild.innerHTML = TOUCH_IC[ic];
    const stick = $('#stick');
    const knob = stick.firstElementChild;
    let sid = null, lid = null, lx = 0, ly = 0, cx = 0, cy = 0;
    const press = (el, down, up = () => {}) => {
      el.addEventListener('touchstart', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.audio.start();
        I.device = 'touch';
        down(e);
      }, { passive: false });
      const end = (e) => {
        e.preventDefault();
        up(e);
      };
      el.addEventListener('touchend', end, { passive: false });
      el.addEventListener('touchcancel', end, { passive: false });
    };
    const stickAt = (tc) => {
      const R = stick.offsetWidth / 2;
      let dx = (tc.clientX - cx) / (R * 0.82);
      let dy = (tc.clientY - cy) / (R * 0.82);
      const m = Math.hypot(dx, dy);
      if (m > 1) {
        dx /= m;
        dy /= m;
      }
      t.mx = dx;
      t.mz = -dy;
      t.run = m > 1.08; // палец ушёл за край круга — бег
      stick.classList.toggle('run', t.run);
      knob.style.transform = `translate(${(dx * 82).toFixed(1)}%,${(dy * 82).toFixed(1)}%)`;
    };
    const stickOff = () => {
      sid = null;
      t.mx = t.mz = 0;
      t.run = false;
      knob.style.transform = '';
      stick.classList.remove('on', 'run');
      stick.style.left = stick.style.top = '';
    };
    // плавающий стик: основание встаёт под палец (целиком на экране)
    const zone = $('#tZone');
    zone.addEventListener('touchstart', (e) => {
      e.preventDefault();
      this.audio.start();
      I.device = 'touch';
      if (sid != null) return;
      const tc = e.changedTouches[0];
      sid = tc.identifier;
      const R = stick.offsetWidth / 2;
      cx = clamp(tc.clientX, R + 8, innerWidth * 0.42);
      cy = clamp(tc.clientY, R + 8, innerHeight - R - 8);
      stick.style.left = `${cx - R}px`;
      stick.style.top = `${cy - R}px`;
      stick.classList.add('on');
      stickAt(tc);
    }, { passive: false });
    addEventListener('touchmove', (e) => {
      for (const tc of e.changedTouches) {
        if (tc.identifier === sid) stickAt(tc);
        else if (tc.identifier === lid) {
          I.lookDX += (tc.clientX - lx) * 2.2;
          I.lookDY += (tc.clientY - ly) * 2.2;
          lx = tc.clientX;
          ly = tc.clientY;
        }
      }
    }, { passive: true });
    const lift = (e) => {
      for (const tc of e.changedTouches) {
        if (tc.identifier === sid) stickOff();
        else if (tc.identifier === lid) lid = null;
      }
    };
    addEventListener('touchend', lift, { passive: true });
    addEventListener('touchcancel', lift, { passive: true });
    // взгляд: палец на свободном месте экрана
    this.canvas.addEventListener('touchstart', (e) => {
      I.device = 'touch';
      const tc = e.changedTouches[0];
      if (lid == null) {
        lid = tc.identifier;
        lx = tc.clientX;
        ly = tc.clientY;
      }
    }, { passive: true });
    // огонь: у карабина — выстрел, у бинокля — поднять к глазам, а в бинокль — отметить зверя; у манка — трубить
    press($('#tFire'), () => {
      const h = this.hunt;
      if (h.tool === 'bino') {
        if (h.overlay.bino) I.pressed.add('KeyQ');
        else t.aim = true;
        return;
      }
      t.primary = true;
      I.pressed.add('Primary');
    }, () => (t.primary = false));
    press($('#tAim'), () => (t.aim = !t.aim));
    press($('#tReload'), () => I.pressed.add('KeyR'));
    press($('#tBreath'), () => I.keys.add('ShiftLeft'), () => I.keys.delete('ShiftLeft'));
    press($('#tCrouch'), () => (this.player.crouch = this.player.perch ? false : !this.player.crouch));
    press($('#tJump'), () => I.pressed.add('Space'));
    press($('#tPing'), () => I.pressed.add('KeyQ'));
    press($('#tDrive'), () => I.pressed.add('KeyH'));
    press($('#tMenu'), () => (this.ui.panel ? this.ui.closePanel() : this.state === 'world' && this.ui.openPanel('pause')));
    // подсказка действия — кнопка: коснуться (егерь, вышка) или держать (след, трофей)
    press($('#prompt'), () => {
      I.keys.add('KeyE');
      I.pressed.add('KeyE');
    }, () => I.keys.delete('KeyE'));
    // пояс: касание по ячейке — взять в руки
    press($('#hotbar'), (e) => {
      const slot = e.target.closest('.slot');
      const n = slot ? [...slot.parentElement.children].indexOf(slot) : -1;
      if (n >= 0) I.pressed.add('Digit' + (n + 1));
    });
    // мини-карта — большая карта
    $('.mapbox').addEventListener('click', () => {
      if (this.state === 'world' && !this.ui.panel) this.ui.openPanel('map');
    });
  }
  /** Кнопки на экране под то, что в руках и что делаем (раз в кадр, перерисовка — только при перемене). */
  touchFrame() {
    const t = this.input.touch;
    const h = this.hunt;
    const playing = this.state === 'world' && !this.ui.panel && !this.ui.chatOpen;
    if (playing !== this.tPlaying) {
      this.tPlaying = playing;
      document.body.classList.toggle('playing', playing);
      if (!playing) {
        // меню открылось посреди касания — ничего не «залипает»
        t.primary = false;
        this.input.keys.delete('KeyE');
        this.input.keys.delete('ShiftLeft');
      }
    }
    if (!playing) return;
    if (h.tool !== this.tTool) {
      this.tTool = h.tool;
      t.aim = false;
    }
    const drive = !this.solo && this.profile.role === 'drive';
    const bino = h.tool === 'bino' && !!h.overlay.bino;
    const key = `${h.tool}|${t.aim ? 1 : 0}|${h.aiming ? 1 : 0}|${bino ? 1 : 0}|${this.player.crouch ? 1 : 0}|${drive ? 1 : 0}`;
    if (key === this.tKey) return;
    this.tKey = key;
    const ic = TOUCH_IC;
    const btn = (id, icon, text) => ($(id).innerHTML = `<span class="ti">${icon}</span><b>${text}</b>`);
    if (h.tool === 'rifle') btn('#tFire', ic.fire, 'Огонь');
    else if (h.tool === 'bino') btn('#tFire', bino ? ic.pin : ic.bino, bino ? 'Отметить' : 'Смотреть');
    else btn('#tFire', ic.horn, 'Трубить');
    $('#tFire').classList.toggle('alt', h.tool !== 'rifle');
    const aim = $('#tAim');
    aim.classList.toggle('hidden', h.tool === 'call');
    aim.classList.toggle('on', !!t.aim);
    btn('#tAim', h.tool === 'bino' ? ic.bino : ic.aim, h.tool === 'bino' ? (t.aim ? 'Опустить' : 'Бинокль') : t.aim ? 'Опустить' : 'Прицел');
    $('#tReload').classList.toggle('hidden', h.tool !== 'rifle' || h.aiming);
    $('#tBreath').classList.toggle('hidden', !h.aiming);
    $('#tCrouch').classList.toggle('on', this.player.crouch);
    btn('#tCrouch', this.player.crouch ? ic.stand : ic.crouch, this.player.crouch ? 'Встать' : 'Красться');
    $('#tDrive').classList.toggle('hidden', !drive);
    $('#tPing').classList.toggle('hidden', h.aiming || bino);
    $('#tJump').classList.toggle('hidden', h.aiming || bino);
  }

  // ───── кадр ─────
  frame(now) {
    if (!this.manual) requestAnimationFrame((t) => this.frame(t)); // при замерах кадры идут по команде, а не по часам экрана
    const frameT0 = performance.now();
    const rawMs = now - this.last;
    const dt = Math.max(0, Math.min(0.1, rawMs / 1000)) * this.timeScale;
    this.last = now;
    const veil = this.gfx.quality !== 'low';
    if (veil !== this.veilOn) document.body.classList.toggle('veil', (this.veilOn = veil));
    if (this.scaleNext) {
      // Разрешение меняем здесь, до отрисовки: смена размера стирает холст
      const k = this.scaleNext;
      this.scaleNext = 0;
      if (this.gfx.setScale(k)) this.saveAuto();
    }
    if (this.gfx.resize()) {
      this.camera.aspect = this.gfx.w / this.gfx.h;
      this.camera.updateProjectionMatrix();
    }
    const i = this.input;
    i.poll(dt / (this.timeScale || 1));
    // рамка геймпада — в меню и на главном экране, пока играют геймпадом
    const navOn = i.device === 'pad' && !i.enabled;
    this.nav.show(navOn);
    if (navOn && !(this.nav.cur && this.nav.cur.isConnected)) this.nav.restore();
    if (i.touch.on) this.touchFrame();
    this.frameNo++;
    const pnow = performance.now() / 1000;
    const T = this.nowSec();
    const world = this.state === 'world';
    // Главный экран — всегда в золотой час; часы долины идут своим чередом (смену света прикрывает затемнение)
    this.hours = this.fixedHour != null ? this.fixedHour : world ? clockHours(Math.max(0, T), LOC.start ?? 6.4, LOC.dayShare) : MENU_HOUR + 0.1 * Math.sin(now * 0.00002);
    const wx = (this.weather = world ? weatherAt(this.seed, Math.max(0, T), this.forceWx, LOC.wx.odds) : weatherAt('title', 0, this.forceWx));
    this.world.setWeather(wx, this.wxSeed === this.seed ? dt : 0);
    this.wxSeed = this.seed;
    // метель — снег с сильным ветром (у снегопада ветер 0,35, у метели 1)
    const bliz = (wx.snow || 0) * Math.max(0, Math.min(1, (wx.wind - 0.55) / 0.4));
    this.audio.rain(wx.rain, LOC.wx.snow ? Math.min(1, wx.wind + 0.32) : wx.wind, bliz);
    // в снегопад лес затихает почти как в дождь: птицы молчат, снег глушит
    this.audio.wet = Math.max(wx.rain, (wx.snow || 0) * 0.7);
    this.world.setClock(this.hours);
    heroRim.uRimCol.value.copy(this.world.rim);
    heroRim.uRimDir.value.copy(this.world.lightDir).transformDirection(this.camera.matrixWorldInverse);
    this.fx.setLight(1 - this.world.night);
    setEnvLight(0.22 + 0.78 * (1 - this.world.night));
    this.audio.night = this.world.night;
    this.audio.hours = this.hours;
    this.audio.musicScene({ menu: !world, fight: false });
    const tw = world ? T : now / 1000;
    const cam = this.camera;
    const ui = this.ui;
    const pl = this.player;
    const h = this.hunt;

    if (world) {
      const free = !ui.panel && !ui.chatOpen && i.enabled;
      // по нажатию: голос, пока держат V
      if (settings.ptt && this.voice.state.joined && !this.voice.state.muted && !i.keys.has('KeyV')) this.voice.setMuted(true);
      // звуки мест: водопад и костёр на кордоне — слышны вблизи, с той стороны, где они есть
      {
        const hear = (name, x, z, far, vol) => {
          const dx = x - pl.x, dz = z - pl.z;
          const d = Math.hypot(dx, dz);
          this.audio.place(name, d, far, vol, d > 0.01 ? (dx * Math.cos(pl.yaw) - dz * Math.sin(pl.yaw)) / d : 0);
        };
        if (FALLS.length) hear('waterfall', FALLS[0].bx ?? FALLS[0].x, FALLS[0].bz ?? FALLS[0].z, 90, 0.6);
        if (CAMPFIRE) hear('fire', CAMPFIRE.x, CAMPFIRE.z, 18, 0.5);
        // Тёплый ключ (тайга): бурлит и парит — слышно метров за сорок
        if (SPRING) hear('spring', SPRING.x, SPRING.z, 42, 0.45);
        // река: слышна метров за семьдесят пять, с той стороны, где русло (направление — против роста расстояния до него)
        const rd = riverD(pl.x, pl.z);
        if (rd < 80) {
          const gx = riverD(pl.x + 1.5, pl.z) - riverD(pl.x - 1.5, pl.z), gz = riverD(pl.x, pl.z + 1.5) - riverD(pl.x, pl.z - 1.5);
          const gl = Math.hypot(gx, gz) || 1;
          hear('river', pl.x - (gx / gl) * rd, pl.z - (gz / gl) * rd, 75, 0.5);
        } else this.audio.place('river', 1e3, 75, 0);
      }
      h.update(dt, T, this.hours, i, free);
      pl.update(dt, i, free && !h.down);
      // качание ствола и бинокля — сама линия прицеливания: камера чуть гуляет
      if (h.sway.x || h.sway.y) {
        cam.rotation.y += h.sway.x;
        cam.rotation.x += h.sway.y;
      }
      cam.updateMatrixWorld();
      this.vm.update(dt, h.view(i));
      // ── экран охоты ──
      ui.setHints(this.hints());
      ui.clock(this.hours);
      const wind = h.wind;
      // ветер: куда дует — относительно взгляда (стрелка под картой) и риской на компасе
      const windAz = Math.atan2(wind.x, -wind.z);
      ui.env(wx, windAz + pl.yaw, this.world.night);
      const cmarks = [{ a: windAz, color: '#3fe0d0', kind: 'wind' }];
      for (const q of h.pings) cmarks.push({ a: Math.atan2(q.x - pl.x, -(q.z - pl.z)), color: q.kind === 'trophy' ? '#ffcf4a' : q.kind === 'beast' ? '#ff5a4d' : '#ff8a2a', kind: 'ping' });
      ui.compass(pl.yaw, cmarks);
      if (this.frameNo % 2 === 0) {
        const mates = [];
        for (const p of this.players.values()) if (p.mode === 'world' && p.st) mates.push({ x: p.st[S.X], z: p.st[S.Z], slot: p.slot });
        const pins = h.pings.map((q) => ({ x: q.x, z: q.z, kind: q.kind, color: q.kind === 'trophy' ? '#ffcf4a' : q.kind === 'beast' ? '#ff5a4d' : '#ff8a2a' }));
        if (SITES.vendor && this.profile.bag.length) pins.push({ x: SITES.vendor.x, z: SITES.vendor.z, kind: 'vendor', color: '#f3eccf' });
        ui.minimap(pl, mates, pins);
      }
      // оптика, бинокль и прицел
      const ov = h.overlay;
      ui.overlay(ov.scope || ov.bino ? { ...ov, rifle: ov.scope ? h.kit.rifle : null, fov: (cam.fov * Math.PI) / 180, zoomId: ov.bino ? h.kit.optic.id : '' } : null);
      $('#cross').className = ov.scope || ov.bino || !free ? 'off' : h.aiming ? 'iron' : '';
      // зверь в бинокле: рамка и подпись
      const ti = ov.bino ? h.targetInfo() : null;
      if (ti) {
        v3.set(ti.x, ti.y, ti.z).project(cam);
        const pxm = this.gfx.h / 2 / (ti.dist * Math.tan((cam.fov * Math.PI) / 360));
        ui.target(ti, { x: (v3.x * 0.5 + 0.5) * this.gfx.w, y: (-v3.y * 0.5 + 0.5) * this.gfx.h, w: clamp(ti.size * 1.5 * pxm, 60, this.gfx.w * 0.6), h: clamp(ti.size * 1.15 * pxm, 52, this.gfx.h * 0.6) });
      } else ui.target(null);
      // рассылка своего состояния
      this.sendT -= dt;
      if (this.sendT <= 0 && !this.solo && this.net.open) {
        this.sendT = 1 / 12;
        const n = h.net();
        this.net.send({ t: 'st', s: [Math.round(pl.x * 100) / 100, Math.round((pl.y + pl.jump) * 100) / 100, Math.round(pl.z * 100) / 100, Math.round(pl.yaw * 1000) / 1000, Math.round(pl.pitch * 100) / 100, Math.round(pl.speed * 10) / 10, ...n] });
      }
    } else this.titleCamera(now / 1000);

    // друзья и отметки в мире
    const marks = [];
    const W = this.gfx.w, H = this.gfx.h;
    const place = (x, y, z, m) => {
      v3.set(x, y, z);
      const d = v3.distanceTo(cam.position);
      v3.project(cam);
      const behind = v3.z > 1;
      let sx = (v3.x * 0.5 + 0.5) * W, sy = (-v3.y * 0.5 + 0.5) * H;
      if (behind) {
        sx = W - sx;
        sy = H * 0.9;
      }
      const edge = behind || sx < 40 || sx > W - 40 || sy < 70 || sy > H - 40;
      m.x = clamp(sx, 60, W - 60);
      m.y = clamp(sy, 90, H - 60);
      m.edge = edge;
      m.sub = d > 12 ? `${Math.round(d)} м` : '';
      return d;
    };
    for (const p of this.players.values()) {
      const r = p.remote;
      const vid = this.voice.vidOf(p.id);
      r.talk = vid != null ? this.voice.level(vid) : 0;
      r.update(dt, pnow, world && p.mode === 'world' && !!p.st);
      if (world && r.char.group.visible) {
        r.head(v4);
        const m = { id: 'p' + p.id, kind: 'mate', text: p.card.name, color: markColor(p.slot) };
        const d = place(v4.x, v4.y + 0.12, v4.z, m);
        m.scale = clamp(1.2 - d / 120, 0.72, 1.1);
        if (r.sayT > 0) m.sub = r.say.slice(0, 40);
        marks.push(m);
      }
    }
    if (world && !h.overlay.scope) {
      for (const q of h.pings) {
        const m = { id: 'q' + q.id, kind: q.kind, text: q.mine ? q.text : `${q.name ? q.name + ' — ' : ''}${q.text}`, color: q.kind === 'trophy' ? '#ffcf4a' : q.kind === 'beast' ? '#ff5a4d' : '#ff8a2a' };
        const d = place(q.x, q.y + (q.kind === 'beast' ? 0.25 : 1.4), q.z, m);
        m.scale = clamp(1.15 - d / 260, 0.7, 1.05);
        marks.push(m);
      }
    }
    if (world) ui.setMarks(marks);
    // отряд, погода, место, задания — пару раз в секунду
    if (world && (this.slowT = (this.slowT || 0) - dt) <= 0) {
      this.slowT = 0.3;
      this.squadChanged();
      this.market();
      if (wx.kind !== this.wxKind) {
        const w = WEATHER[wx.kind];
        if (this.wxKind) ui.feed({ clear: 'Распогодилось — снова солнце', cloudy: 'Небо затянуло: зверь выходит охотнее', rain: 'Пошёл дождь: шаги не слышны, но и видно хуже', fog: LOC.wx.snow ? 'Лёг морозный туман: зверь подпускает ближе' : 'Лёг туман: зверь подпускает ближе', snow: LOC.wx.snow ? 'Пошёл снег: свежие следы видны издалека, старые заметает' : 'Пошёл снег: шаги тише, свежие следы видны издалека', blizzard: 'Метель: зверь не слышит шагов — но и вы его не увидите' }[wx.kind] || w.name);
        this.wxKind = wx.kind;
      }
      if ((this.questT = (this.questT || 0) + 1) % 200 === 0 && this.syncQuests()) ui.toast('Новый день — новые задания егеря (I)', 'gold', 4000);
      if (ui.panel === 'map') ui.drawBigMap();
    }
    {
      // егерь замечает охотника: провожает взглядом
      const v = this.vendor;
      if (v.group.visible) {
        const vp = v.group.position;
        const d = Math.hypot(pl.x - vp.x, pl.z - vp.z);
        const want = world && d < 11 && d > 0.8 ? clamp(Math.atan2(pl.x - vp.x, pl.z - vp.z) - v.group.rotation.y, -1.2, 1.2) : 0;
        this.vendorHead = damp(this.vendorHead || 0, Math.atan2(Math.sin(want), Math.cos(want)), 4, dt);
        if (d < 90 || !world) v.update(dt, { mode: 'idle', talk: ui.panel === 'trade' ? 0.3 : 0, headYaw: clamp(this.vendorHead, -1.1, 1.1) });
      }
    }
    if (this.camOverride) {
      cam.position.set(...this.camOverride.p);
      cam.lookAt(...this.camOverride.t);
      cam.fov = this.camOverride.fov || 60;
      cam.updateProjectionMatrix();
    }
    {
      // рыба в реке и озере, бабочки днём и светляки ночью (fauna.js)
      const wu = this.world.water.uniforms;
      const schools = this.world.scenery.schools;
      const seed = hashStr(this.seed);
      schools.update(seed, Math.max(0, T));
      this.fauna.update(dt, tw, Math.max(0, T), seed, cam, { light: wu.uLight.value, night: this.world.night, rain: this.world.wx.rain, sun: clamp(wu.uGlitter.value, 0, 1), sunCol: wu.uSunCol.value, water: wu.uShallow.value, fx: this.fx }, schools.centers);
    }
    {
      // отражение мира в воде рисуем, только когда вода рядом: у реки и озера. С вышки и из леса его не разглядеть,
      // а стоит оно второй отрисовки всей долины
      const c = cam.position;
      const rd = riverD(c.x, c.z), ld = lakeD(c.x, c.z);
      this.gfx.reflGate = c.y < 15 && (rd < 50 || ld > -70) ? 1 : 0;
      // кадр под собой (преломление, мягкая кромка, пена у камней) вода читает не дальше 90 м: когда до воды больше,
      // копию буфера не снимаем — на видеокартах Apple она стоила пять миллисекунд в каждом кадре, где видна вода
      this.gfx.wsceneGate = rd < 106 || ld > -94 ? 1 : 0;
    }
    this.gfx.atmo = this.world.atmo; // воздух и лучи солнца — в итоговый проход (gfx.js)
    this.gfx.dof = 0;
    this.world.postRays = this.gfx.quality === 'high' && this.gfx.canPost && this.gfx.air;
    // трава и кусты раздвигаются под ногами
    surfaceU.uFoot.value.set(pl.x, pl.y + 0.25, pl.z, world && !pl.perch ? 1 : 0);
    this.world.update(dt, tw, cam);
    this.fx.update(dt, tw);
    {
      const R = this.ripples;
      const rain = this.world.wx.rain;
      if (rain > 0.05) for (let k = Math.random() < rain * 0.9 ? 2 : 1; k > 0; k--) R.drop(cam.position.x + (Math.random() - 0.5) * 40, cam.position.z + (Math.random() - 0.5) * 40, 0.24, 0.006 + 0.008 * rain);
      if (rain > 0.6 && world) this.gfx.wet(0.13 * rain);
      R.update(dt, cam.position.x, cam.position.z);
    }
    if (!this.noRender || window.__render) {
      window.__render = false;
      this.hunt.animals.cull(cam); // зверей вне кадра не рисуем: камера к этому мигу уже стоит на месте
      this.gfx.render(this.scene, cam, this.world.exposure);
      window.__rendered = (window.__rendered || 0) + 1;
    }
    i.endFrame();
    window.__frames = (window.__frames || 0) + 1;
    this.frameMs = this.frameMs * 0.95 + rawMs * 0.05;
    const drawn = this.gfx.drawn;
    this.gfx.drawn = false;
    if (!this.manual) {
      this.perf.push(rawMs);
      if (this.tunePlan) {
        // Прежде чем упрощать картинку, проверяем, что кадры долгие из-за неё: ждём видеокарту и смотрим цену кадра
        const plan = this.tunePlan;
        const gl = this.gfx.renderer.getContext();
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, (this.px1 = this.px1 || new Uint8Array(4)));
        plan.work = Math.max(plan.work, performance.now() - frameT0);
        // три кадра подряд: в них попадает и кадр с отражением воды (оно снимается раз в три кадра)
        if (++plan.n >= 3) {
          this.tunePlan = null;
          this.lastWork = plan.work;
          if (plan.up) {
            // вверх — только при настоящем запасе; нет его — выше нынешнего пока не пробуем, и чем дальше, тем реже
            if (plan.work < UP_WORK_MS) this.applyTune(plan.out);
            else {
              this.tuner.ceil = this.gfx.scale;
              this.tuner.wait = Math.min(240, this.tuner.wait * 2);
              this.tuner.good = 0;
            }
          } else if (plan.work > TARGET_MS * 0.6 && plan.work * 2.2 > plan.avg) this.applyTune(plan.out);
          // Кадр сам по себе недорог, а приходят кадры редко — их сдерживает браузер (окно заслонено или свёрнуто
          // не до конца: встроенный браузер Claude так рисует 16 кадров в секунду при цене кадра 10 мс). Упрощать
          // картинку тут бесполезно: 01.12.2026 автоподбор так увёл Apple M4 с «высокого» на «среднее» за полминуты.
          else this.tuner.hold = 20;
        }
      }
      // Замер для подъёма ступени: раз в 5 с ровного хода — три кадра с ожиданием видеокарты (как проверка перед
      // шагом вниз). Пока целимся или смотрим в бинокль, ступень не меняем — замер пропускаем.
      if (this.probe) {
        const gl = this.gfx.renderer.getContext();
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, (this.px1 = this.px1 || new Uint8Array(4)));
        this.probe.work = Math.max(this.probe.work, performance.now() - frameT0);
        if (++this.probe.n >= 3) {
          const w = this.probe.work;
          this.probe = null;
          const busy = this.state === 'world' && (this.hunt.aiming || !!this.hunt.overlay.bino);
          const next = !busy && !this.tierBusy && !this.tunePlan && !document.hidden ? riseStep(this.riser, w, this.gfx.quality, this.topTier()) : null;
          if (next) this.tierUp(next);
          // запаса нет и близко — следующий замер не через 5 с, а через полминуты: ожидание видеокарты само стоит
          // кадру пары миллисекунд, и на машине без запаса частые замеры давали бы лишние долгие кадры
          else if (w > (UP_MS[this.gfx.quality] || 0) * 1.4) this.probeT = -25000;
        }
      } else if (this.auto && !this.params.get('q') && !this.noRender && !this.tunePlan && !this.booting && this.gfx.quality !== this.topTier() && !this.riser.tried[this.gfx.quality]) {
        // замеры — только пока есть куда подниматься: на верхней ступени (и после неудачной попытки) их нет вовсе
        this.probeT = (this.probeT || 0) + Math.min(rawMs, 100);
        if (this.probeT > 5000 && this.tuner.hold === 0 && this.tuner.bad === 0) {
          this.probeT = 0;
          this.probe = { n: 0, work: 0 };
        }
      }
      this.tune(rawMs);
      if (this.perfOn && (this.perfT = (this.perfT || 0) + rawMs) > 500) {
        this.perfT = 0;
        this.ui.perfBox(this.perfLine());
      }
    }
    // Страховка: кадр был нарисован, а после этого холст стёрли (сменили его размер) — рисуем заново
    if (drawn && this.gfx.wiped) this.gfx.render(this.scene, cam, this.world.exposure);
  }
  /** Главный экран: камера медленно ходит по дуге вокруг двора кордона — изба, костёр, тропа и долина в золотом свете. */
  titleCamera(t) {
    const cam = this.camera;
    const a = this.titleA ?? TITLE_A + Math.sin(t * 0.03) * 0.42; // titleA — для подбора вида в проверках
    const c = cordonAt(12, 1);
    const R = 25 + Math.sin(t * 0.021) * 2;
    const x = c[0] + Math.sin(a) * R, z = c[1] + Math.cos(a) * R;
    cam.position.set(x, Math.max(groundH(x, z), CORDON.y) + 2.9 + Math.sin(t * 0.027) * 0.4, z);
    cam.lookAt(c[0], CORDON.y + 3.4, c[1]);
    if (Math.abs(cam.fov - 52) > 0.01) {
      cam.fov = 52;
      cam.updateProjectionMatrix();
    }
  }

  /**
   * Загрузка за заставкой: модели долины, шейдеры, текстуры и подбор качества. Всё, что иначе случилось бы
   * рывками уже в игре (первая отрисовка предмета — сборка его шейдера и отправка текстур), делается здесь.
   */
  async boot() {
    const el = $('#boot'), fill = $('#bootFill'), txt = $('#bootTxt');
    if (txt) txt.textContent = LOC.say.build;
    const say = (k, text) => {
      if (fill) fill.style.transform = `scaleX(${k.toFixed(3)})`;
      if (txt && text) txt.textContent = text;
    };
    const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
    const quick = (this.noRender || this.offline) && this.params.get('boot') !== 'full';
    this.booting = true;
    try {
      if (!quick) {
        say(0.3, 'Загружаем лес и зверей…');
        const sc = this.world.scenery;
        let beasts = false;
        this.hunt.animals.loaded.then(() => (beasts = true));
        for (let i = 0; i < 120; i++) {
          // не дольше 12 секунд: на медленной сети остальное догрузится уже на главном экране
          const e = sc.envState();
          const got = [e.trees, e.rocks, !sc.propsState || !sc.propsState().fallback, beasts].filter(Boolean).length;
          say(0.3 + 0.3 * (got / 4));
          this.bootWaits = i;
          if (got === 4) break;
          await wait(100);
        }
        // зверей показываем невидимо — их шейдеры соберутся за заставкой
        this.warmHerd();
        if (this.auto && !this.params.get('q') && !settings.autoQ && isSoftware(this.perf.gpu)) this.gfx.setQuality('low');
        say(0.6, 'Готовим видеокарту…');
        this.prepared = true;
        await this.gfx.prepare(this.scene, this.camera, (k) => say(0.6 + 0.26 * k), Object.values(surfaceU).map((u) => u.value));
        if (this.auto && !this.params.get('q')) {
          say(0.86, 'Подбираем качество…');
          const seen = () => !document.hidden && (this.gfx.resize(), this.gfx.w >= 200 && this.gfx.h >= 150);
          for (let i = 0; i < 60 && !seen(); i++) await wait(250);
          if (seen()) {
            this.camera.aspect = this.gfx.w / this.gfx.h;
            this.camera.updateProjectionMatrix();
            // Замер — когда загрузка улеглась: пока модели разбираются, а их текстуры уходят видеокарте, кадры идут
            // вдвое-втрое дольше (на Apple M4 «среднее» намеряло 21,6 мс вместо 8) — и подбор занижал качество.
            for (let i = 0; i < 60 && (modelsBusy() > 0 || this.gfx.warmQ.length > 0); i++) await wait(100);
            await this.calibrate();
          } else {
            const a = settings.autoQ;
            if (a && a.v === CALIB_V && a.gpu === this.perf.gpu) {
              this.gfx.setSharp(!!a.sharp);
              this.gfx.setScale(a.scale || 1);
              if (a.refl != null) this.gfx.setRefl(+a.refl);
            }
            this.tuner = this.freshTuner();
            this.calib = { from: 'skipped' };
          }
        }
        say(0.94, 'Последние штрихи…');
        this.manual = true;
        const one = async () => {
          if (this.noRender) window.__render = true;
          this.frame(performance.now());
          await yieldNow();
        };
        await one();
        this.warmShown = this.warmDraw();
        await yieldNow();
        await one();
        if (this.warmBeasts && this.state === 'title') {
          this.warmBeasts = false;
          this.hunt.animals.clear();
        }
        const gl = this.gfx.renderer.getContext();
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
      } else if (this.auto && !this.params.get('q') && settings.autoQ && settings.autoQ.gpu === this.perf.gpu) {
        this.gfx.setSharp(!!settings.autoQ.sharp && settings.autoQ.v === CALIB_V);
        this.gfx.setScale(settings.autoQ.scale || 1);
        if (settings.autoQ.refl != null && settings.autoQ.v === CALIB_V) this.gfx.setRefl(+settings.autoQ.refl);
        this.tuner = this.freshTuner();
      }
    } catch (e) {
      console.warn('загрузка', e);
    }
    this.booting = false;
    this.prepared = true;
    this.gfx.warmFast = false;
    // картинки зверей — заранее и по одной: карточка трофея и журнал откроются уже с ними. Только после подбора
    // качества: их рисует второй холст на той же видеокарте, и замер кадров от этого завышался.
    // сперва звери этой локации, чужие (для журнала) — потом и реже: их модели качаются только ради значка
    const here = new Set(landOf(LOC_ID).HERDS.flatMap((h) => h.list));
    [...ANIMALS.filter((a) => here.has(a.id)), ...ANIMALS.filter((a) => !here.has(a.id))].forEach((a, i) => setTimeout(() => animalIcon(a.id), 1500 + i * 700 + (here.has(a.id) ? 0 : 12000)));
    // доске у прилавка — тоже только теперь (значки дорисуются и щит перерисуется сам)
    setTimeout(() => {
      this.board.iconsOk = true;
      this.board.redraw();
    }, 1500 + ANIMALS.length * 700);
    say(1);
    if (el) {
      el.classList.add('gone');
      setTimeout(() => el.remove(), 700);
    }
    this.manual = false;
    this.last = performance.now();
    requestAnimationFrame((t) => this.frame(t));
    // пришли по ссылке друга — код отряда уже в поле; зовут в отряд сразу, если имя есть
    if (this.urlCode && this.profile.name && !this.offline && this.params.has('go')) this.joinRoom(this.urlCode);
  }
  /** По одному зверю каждого вида — невидимо в сцене: шейдеры скелетных моделей соберутся за заставкой. */
  warmHerd() {
    // по одному зверю четырёх видов этой локации (чужие модели не качаем): индекс вида — как в снимке стада
    const here = [...new Set(landOf(LOC_ID).HERDS.flatMap((h) => h.list))].map((id) => ANIMALS.findIndex((a) => a.id === id)).filter((i) => i >= 0).slice(0, 4);
    const rows = here.map((sp, i) => [-1 - i, sp, i * 3, 0, 0, 0, 0, 0, ANIMALS[sp].w[0], 50]);
    if (this.state === 'title') this.hunt.animals.sync(rows);
    // убираем их после кадра «первого показа» (warmDraw): прежние 4 секунды истекали раньше — подготовка видеокарты
    // и подбор качества идут дольше, и шейдеры шкуры и её тени собирались уже при входе в долину
    this.warmBeasts = true;
    setTimeout(() => this.state === 'title' && this.warmBeasts && ((this.warmBeasts = false), this.hunt.animals.clear()), 60000);
    // значки снаряжения для пояса: их рисует отдельный маленький холст, и его шейдеры тоже лучше собрать за заставкой
    try {
      const e = this.profile.equip || {};
      for (const id of [e.rifle, e.call, e.optic, e.pack]) if (id) itemIcon(id);
    } catch (e) {
      /* значки нарисуются при входе в долину */
    }
  }
  /**
   * Первый показ — за заставкой: один кадр рисуем так, чтобы в него попало всё, что есть в сцене (без отсечения
   * по полю зрения и с показом спрятанного). Иначе предмет, впервые попавший в кадр, давал бы рывок.
   */
  warmDraw() {
    const uncull = [];
    const show = [];
    this.scene.traverse((o) => {
      if (o.isLight) return;
      if (!o.visible) {
        o.visible = true;
        show.push(o);
      }
      if (o.frustumCulled) {
        o.frustumCulled = false;
        uncull.push(o);
      }
    });
    // отражение в воде и копия кадра для неё — тоже в этот кадр: у кордона воды нет, и их буферы иначе заводились бы
    // рывком при первом выходе к реке
    const G = this.gfx;
    const keep = [G.reflGate, G.reflFade, G.wsceneGate];
    G.reflGate = G.reflFade = G.wsceneGate = 1;
    G.reflOk = false;
    try {
      G.render(this.scene, this.camera, this.world.exposure);
    } catch (e) {
      console.warn('первый показ', e);
    } finally {
      for (const o of uncull) o.frustumCulled = true;
      for (const o of show) o.visible = false;
      [G.reflGate, G.reflFade, G.wsceneGate] = keep;
    }
    return show.length;
  }
  rewarm() {
    if (this.noRender || this.booting) return;
    this.warmDraw();
    this.gfx.render(this.scene, this.camera, this.world.exposure);
  }
  /** Цена кадра, мс: рисуем кадр и ждём, пока видеокарта его закончит. */
  /**
   * settle — сначала гонять кадры, пока цена не перестанет падать. Видеокарта разгоняется не сразу: по замерам на
   * Apple M4 первые десятки кадров после простоя идут в полтора раза дольше установившихся (22 мс против 14), и
   * подбор качества по «холодным» кадрам уводил машину на ступень ниже, чем она тянет.
   */
  async frameCost(n = 8, warm = 3, settle = false) {
    const gl = this.gfx.renderer.getContext();
    const px = new Uint8Array(4);
    const ms = [];
    const manual = this.manual;
    this.manual = true;
    // Кадры идут с шагом экрана 60 Гц, как в игре, а не подряд. На Apple M4 замер «подряд» после простоя то и дело
    // выходил в полтора раза дороже настоящего и держался таким сотни кадров (берег реки: 16 и 23 мс при одном и том же
    // кадре), а с шагом экрана — ровный. Из-за такого замера подбор однажды увёл M4 на «среднее». Ждём без часов
    // страницы (в фоновой вкладке setTimeout срабатывает раз в секунду), остаток — на месте.
    const STEP = 1000 / 60;
    let next = performance.now();
    const one = async () => {
      if (next - performance.now() > 2) await yieldNow();
      while (performance.now() < next) {}
      const t = performance.now();
      if (this.noRender) window.__render = true;
      this.frame(t);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      const d = performance.now() - t;
      next = Math.max(next + STEP, t + d); // не успел к обновлению экрана — следующий сразу
      return d;
    };
    if (settle) {
      // Не меньше 0,8 с отрисовки (по замеру на M4 разгон занимает полсекунды: 17,5 → 15,0 мс), а дальше — пока цена
      // не перестанет падать, но не дольше 2,5 с: за заставкой ещё догружается и собирается разное.
      // settle === 'long' — первый замер после загрузки. Видеокарта Apple M4, «уснувшая» за время загрузки, держит
      // кадр втрое дороже настоящего секунд пять и только потом разом дешевеет (01.12.2026, главный экран на «высоком»:
      // 27,6 → 27,2 → 23,8 → 23,7 → 12,9 → 12,2 мс, по 80 кадров). Короткий разгон этого не застал — подбор ушёл
      // на «среднее» и закрепил его. Поэтому, пока кадр дороже нормы (FIT_MS), гоняем дальше — до 8 с; уложился — сразу дальше.
      const cap = settle === 'long' ? 8000 : 2500;
      const t0 = performance.now();
      let best = Infinity;
      for (;;) {
        const b = [];
        for (let i = 0; i < 6; i++) b.push(await one());
        const m = b.sort((x, y) => x - y)[3];
        const el = performance.now() - t0;
        if (el > cap) break;
        // больше не дешевеет; при долгом разгоне — только если кадр уже укладывается в норму
        if (el > 800 && m > best * 0.96 && (settle !== 'long' || Math.min(best, m) < FIT_MS)) break;
        best = Math.min(best, m);
      }
    }
    for (let i = 0; i < n + warm; i++) {
      const d = await one();
      if (i >= warm) ms.push(d);
    }
    this.manual = manual;
    return ms.sort((a, b) => a - b)[Math.min(ms.length - 1, Math.floor(ms.length * 0.75))];
  }
  /**
   * Подбор качества под машину (на «авто») — при каждой загрузке: меряем цену кадра, начиная с того, что подобрано
   * в прошлый раз; дорого — ступень ниже, большой запас — пробуем ступень выше; потом берём разрешение по цене кадра.
   */
  async calibrate(force = false) {
    const g = this.gfx;
    const gpu = this.perf.gpu;
    const saved = !force && settings.autoQ && settings.autoQ.v === CALIB_V && settings.autoQ.gpu === gpu && QUALITIES.includes(settings.autoQ.tier) ? settings.autoQ : null;
    const top = this.topTier();
    const refl = this.params.get('refl') === '0' ? 0 : 2;
    g.setSharp(false);
    g.setScale(1);
    const set = async (tier, r) => {
      if (g.quality !== tier) {
        await g.shaders(this.scene, this.camera, tier);
        g.setQuality(tier);
      }
      g.setRefl(tier === 'high' ? r : refl);
    };
    // Меряем на самом тяжёлом из обычных видов: берег Рябинки, вдоль реки — вода, лес по обоим берегам. Здесь работают
    // и отражение, и копия кадра для воды (с прежней точки, от опушки, до реки было 66 м: отражение не снималось вовсе,
    // и его цену замер не видел).
    // В тайге — у Тёплого ключа: открытая вода с отражением, пар и ельник вокруг
    const [cx, cz, tx, tz] = LOC_ID === 'taiga' ? [-30, -96, -60, -125] : [-18, 26, 22, -38];
    this.camOverride = { p: [cx, groundH(cx, cz) + 2.2, cz], t: [tx, 1.2, tz], fov: 66 };
    let res;
    try {
      // Начинаем с того, что выбрал прошлый замер (cal), а не автоподбор на ходу: его шаг вниз мог быть случайным
      // (видеокарта не разогналась, браузер сдерживал кадры), а вверх по ступеням он не ходит — качество только убывало бы.
      const was = saved && saved.cal && QUALITIES.indexOf(saved.cal) > QUALITIES.indexOf(saved.tier) ? { tier: saved.cal, refl: saved.calRefl } : saved;
      const start = was ? { tier: was.tier, refl: was.refl === false ? 0 : was.refl === true ? 2 : was.refl } : { tier: top };
      let first = true;
      res = await pickQuality({ start, top, refl, cost: async (tier, r) => (await set(tier, r), this.frameCost(12, 4, first ? ((first = false), 'long') : true)) });
      await set(res.tier, res.refl);
    } finally {
      this.camOverride = null;
    }
    g.setScale(scaleFor(res.ms, res.tier));
    // запас большой (кадр дешевле 8,5 мс) — «высокое» рисует больше точек: на 4K и 5K картинка резче
    g.setSharp(res.tier === 'high' && res.ms < 8.5);
    // top — потолок разрешения на эту загрузку: выше замеренного автоподбор на ходу не поднимает (perf.js, newTuner)
    settings.autoQ = { gpu, tier: res.tier, scale: g.scale, top: g.scale, refl: g.reflLevel, sharp: g.sharp, ms: +res.ms.toFixed(1), v: CALIB_V, t: Date.now(), cal: res.tier, calRefl: g.reflLevel };
    this.tuner = this.freshTuner();
    saveSettings();
    return (this.calib = { ...settings.autoQ, from: 'measured', log: res.log });
  }
  /** Выше какой ступени автоподбор не поднимается: программная отрисовка — «низкое», телефон — «среднее». */
  topTier() {
    return isSoftware(this.perf.gpu) ? 'low' : isTouch() ? 'medium' : 'high';
  }
  /**
   * Ступень выше на ходу (riseStep решил, что запас большой). Шейдеры собираются заранее, картинка меняется разом;
   * разрешение — с 85 %, дальше его поднимет автоподбор. Не потянет — автоподбор вернёт ступень вниз, и больше
   * в этот заход подъёма не будет.
   */
  tierUp(next) {
    const g = this.gfx;
    this.switchTier(next, () => {
      if (!this.auto || this.params.get('q')) return;
      g.setScale(0.85);
      if (next === 'high') g.setRefl(1);
      this.tuner = newTuner();
      if (settings.autoQ) settings.autoQ.top = 1;
      this.saveAuto();
      this.riseLog = (this.riseLog || []).concat(next);
    });
  }
  /** Автоподбор с чистого листа. На «авто» потолок разрешения — из замера при загрузке; выбрал качество сам — потолка нет. */
  freshTuner() {
    const a = settings.autoQ;
    return newTuner(this.auto && a && a.v === CALIB_V && a.gpu === this.perf.gpu && a.top > 0 ? Math.min(1, a.top) : 1);
  }
  /** Автоподбор на ходу: кадры проседают — уменьшаем разрешение, не помогло — картинка проще; полегчало — возвращаем. */
  tune(ms) {
    const g = this.gfx;
    if (this.params.get('q') || this.noRender || this.booting || document.hidden) return;
    const A = (this.tuneAcc = this.tuneAcc || { sum: 0, n: 0, v: new Float32Array(160) });
    // Пауза (вкладка была в фоне, система спала, долгая загрузка): после простоя видеокарта «просыпается» — на Apple M4
    // первые полсекунды кадры идут по 18–40 мс. Это не повод убавлять отражения или разрешение: полторы секунды не в счёт.
    if (ms > 250) {
      A.sum = A.n = 0;
      this.tuneSkip = 90;
      return;
    }
    if (this.tuneSkip > 0) {
      this.tuneSkip--;
      return;
    }
    if (A.n < A.v.length) A.v[A.n] = ms;
    A.sum += ms;
    A.n++;
    if (A.sum < 500) return;
    const avg = A.sum / A.n;
    const jit = longShare(A.v.subarray(0, Math.min(A.n, A.v.length)));
    A.sum = A.n = 0;
    this.lastJit = jit;
    // пока целимся, картинку вверх не меняем: смена разрешения сама даёт рывок
    const busy = this.state === 'world' && (this.hunt.aiming || !!this.hunt.overlay.bino);
    const out = tuneStep(this.tuner, avg, {
      scale: g.scale, floor: g.quality === 'low' ? 0.5 : 0.62, canDrop: this.auto && g.quality !== 'low' && !this.tierBusy && !busy, drs: settings.drs !== false,
      refl: this.auto && g.quality === 'high' && g.canPost ? g.reflLevel : 0, jit, busy
    });
    if (!out) return;
    this.tunePlan = { out, n: 0, work: 0, up: !!(out.scale && out.scale > g.scale), avg };
  }
  applyTune(out) {
    const g = this.gfx;
    if (out.refl != null) g.setRefl(out.refl);
    else if (out.scale) {
      this.scaleNext = out.scale;
      return;
    } else if (!this.tierBusy) {
      const next = g.quality === 'high' ? 'medium' : 'low';
      this.tierBusy = true;
      g.shaders(this.scene, this.camera, next).then(() => {
        this.tierBusy = false;
        if (!this.auto || this.params.get('q')) return;
        g.setQuality(next);
        g.setScale(0.85);
        this.rewarm();
        this.tuner = newTuner(); // потолок разрешения мерили для прежней ступени — на этой его нет
        if (settings.autoQ) settings.autoQ.top = 1;
        this.saveAuto();
      });
      return;
    }
    this.saveAuto();
  }
  saveAuto() {
    if (!this.auto) return;
    const g = this.gfx;
    settings.autoQ = { ...(settings.autoQ || {}), gpu: this.perf.gpu, tier: g.quality, scale: g.scale, refl: g.reflLevel, v: CALIB_V, t: (settings.autoQ && settings.autoQ.t) || Date.now() };
    saveSettings();
  }
  /** Строка для окошка F3. */
  perfLine() {
    const s = this.perf.stats(), g = this.gfx, r = g.renderer, i = r.info.render;
    const qn = { low: 'низкое', medium: 'среднее', high: 'высокое' }[g.quality];
    const aa = g.quality === 'high' && g.post ? (g.post.scene.samples ? ` · MSAA×${g.post.scene.samples}` : ' · FXAA') : '';
    return `${s.fps.toFixed(0)} к/с · ${s.avg.toFixed(1)} мс · худшие ${s.p99.toFixed(0)} мс · неровных ${Math.round((s.long || 0) * 100)} %<br>${qn}${this.auto ? ' (авто)' : ''} · ${r.domElement.width}×${r.domElement.height} (${Math.round(g.scale * 100)} %)${aa}${g.quality === 'high' ? ` · отражения ${g.reflLevel}` : ''}<br>вызовов ${i.calls} · треугольников ${(i.triangles / 1e6).toFixed(2)} млн`;
  }
  togglePerf(on = !this.perfOn) {
    this.perfOn = on;
    settings.fps = on;
    saveSettings();
    this.perf.reset();
    this.ui.perfBox(on ? this.perfLine() : null);
  }
}

// Мир строится одним куском и занимает страницу на несколько секунд: сначала даём браузеру нарисовать заставку.
let started = false;
const start = () => {
  if (started) return;
  started = true;
  window.OHOTA = new Game();
};
if (new URLSearchParams(location.search).has('norender')) start();
else {
  requestAnimationFrame(() => setTimeout(start, 30));
  setTimeout(start, 500); // вкладка открыта в фоне: кадра не будет, строим мир и так
}
export { FLAG, sideName };
