// Интерфейс «Охоты»: экран охоты (отряд, цель, компас, карта, здоровье, снаряжение), главный экран и панели.
import { ANIMALS, ANIMAL_BY_ID, CATS, ITEMS, RARITY, HIT_ZONES, TRACK_NAMES, MAX_PLAYERS, fmtKg, fmtCoins, fmtClock, dayPart, DAY_PARTS } from '../shared/data.js';
import { LOC } from './loc/id.js';
import { LOCATIONS } from '../shared/locations.js';
import { levelInfo, kitStats, rifleBars, chainStep, CHAIN, questText, questCount, questReward, trophyValue, bagValue, priceOf, MEDALS, WEATHER, antlerPoints, ROLES, ROLE_NAME, orderText, orderCount, medalOf } from '../shared/logic.js';
import { itemIcon, animalIcon, faceIcon, iconHooks } from './icons.js';
import { heroes } from './hero.js';
import { markColor } from './proto.js';
import { MAP_VIEW, PLACES, TRAILS, CORDON, TOWER } from './terrain.js';
import { settings, saveSettings } from './profile.js';
import { showCode, agoText, plural } from '../shared/cloud.js';
import { TOOL_NAME } from './hunt.js';
import { $, $$, el, esc, clamp } from './util.js';
import { glyphHtml } from './glyphs.js';

// на телефоне подсказка действия — кнопка: вместо клавиши значок касания
const TAP = '<span class="tap"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 11.500V5.500a1.500 1.500 0 0 1 3 0v5.500"/><path d="M12 10V8.500a1.500 1.500 0 0 1 3 0V11"/><path d="M15 10.500a1.500 1.500 0 0 1 3 0V15a6 6 0 0 1-6 6h-.6a6 6 0 0 1-4.900-2.600l-2.300-3.300a1.500 1.500 0 0 1 2.400-1.800L9 15"/></svg></span>';
/** iPhone и iPad в Safari, игра не с экрана «Домой»: полного экрана там иначе нет. */
const iosHint = () => /iPhone|iPad|iPod/i.test(navigator.userAgent) && !navigator.standalone && !matchMedia('(display-mode: standalone)').matches;
const svg = (vb, d, fill = true) => `<svg viewBox="${vb}" ${fill ? 'fill="currentColor"' : 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"'}>${d}</svg>`;
const ANTL = 'M32 60c-5 0-8-4-8-9 0-4 2-6 2-9-6-2-11-6-13-12-1-3-1-5-1-8l-5-6c-2-2 1-5 3-3l4 4c1-4 1-8-1-12-1-3 3-4 4-2 2 5 3 10 2 15 0 5 1 9 5 12 0-5-1-9-3-14-1-3 3-4 4-1 2 5 3 11 3 16 1 1 2 1 4 1s3 0 4-1c0-5 1-11 3-16 1-3 5-2 4 1-2 5-3 9-3 14 4-3 5-7 5-12-1-5 0-10 2-15 1-2 5-1 4 2-2 4-2 8-1 12l4-4c2-2 5 1 3 3l-5 6c0 3 0 5-1 8-2 6-7 10-13 12 0 3 2 5 2 9 0 5-3 9-8 9z';
const I = {
  person: svg('0 0 24 24', '<circle cx="12" cy="8" r="4.3"/><path d="M3.4 21.5c.6-5.2 4-7.9 8.6-7.9s8 2.7 8.6 7.9z"/>'),
  heart: svg('0 0 24 24', '<path d="M12 21.2S3.3 15.7 3.3 9.5A4.7 4.7 0 0 1 12 6.8a4.7 4.7 0 0 1 8.7 2.7c0 6.2-8.7 11.7-8.7 11.7z"/>'),
  antl: svg('0 0 64 64', `<path d="${ANTL}"/>`),
  rifle: svg('0 0 64 28', '<path d="M2.5 24.5l2.2-7.2c.3-1 1-1.6 2-1.8l11.2-2.4c2-.5 3.8-1.2 5.6-2l.9-.4 16.2-2.7 20.6-4.4c.9-.2 1.5.2 1.6.9.1.6-.3 1.1-1 1.300L41.600 10.300 28.800 12.800c-1 .2-1.700.800-2 1.700l-.800 2.300c-.3.800-.900 1.300-1.700 1.400l-2.600.4c-.6.100-1-.3-1-.9v-2.200l-6.700 1.600c-1 .3-1.800 1-2.100 2l-2 5.700c-.3.900-1.100 1.400-2 1.300l-4.400-.400c-.800-.100-1.300-.600-1-1.200z"/><path d="M27.500 5.700l11.800-2.200c.9-.2 1.700.3 1.800 1.100.2.800-.4 1.500-1.200 1.700L28.100 8.500c-.9.200-1.700-.3-1.800-1.100-.2-.800.300-1.500 1.200-1.700z"/>'),
  bino: svg('0 0 64 36', '<path fill-rule="evenodd" d="M15.500 3h7.200c1.200 0 2.200.8 2.500 2l2 8.300h9.600l2-8.300c.3-1.200 1.300-2 2.500-2h7.200c1.100 0 2 .7 2.400 1.700L56.500 19c1.200 1.900 1.900 4.100 1.900 6.500C58.400 31.800 53.300 35 47 35s-11.400-3.200-11.400-9.500c0-.5 0-1 .1-1.500h-7.400c.1.500.1 1 .1 1.500C28.400 31.800 23.300 35 17 35S5.600 31.800 5.600 25.500c0-2.400.7-4.600 1.900-6.500L13.100 4.700c.4-1 1.300-1.700 2.400-1.700zM17 19a6.500 6.500 0 1 0 0 13 6.500 6.500 0 0 0 0-13zm30 0a6.500 6.500 0 1 0 0 13 6.500 6.500 0 0 0 0-13z"/>'),
  call: svg('0 0 64 32', '<path d="M5.200 22.800l3.500-5.300c.5-.8 1.300-1.300 2.200-1.500L38.500 8.200c3.300-.9 6.700 1 7.600 4.300l1.300 4.700c.9 3.300-1 6.700-4.300 7.600L15.600 32.300c-.9.3-1.900.1-2.700-.4l-5.800-3.800c-1.800-1.200-2.600-3.600-1.900-5.300z" transform="translate(0 -4)"/><path d="M52 6.500c2.400 3.500 3.100 7.800 2 11.900M57.500 2.500c3.800 5.600 4.900 12.500 3.100 19" fill="none" stroke="currentColor" stroke-width="2.600" stroke-linecap="round"/>'),
  pin: svg('0 0 24 30', '<path d="M12 29S3 19.300 3 12a9 9 0 0 1 18 0c0 7.300-9 17-9 17z"/><circle cx="12" cy="12" r="3.400" fill="#102c25"/>'),
  chev: svg('0 0 24 18', '<path d="M2.500 2.500h5.300L12 8.300l4.200-5.800h5.300L12 15.500z"/>'),
  dia: svg('0 0 24 24', '<path d="M12 2l10 10-10 10L2 12z"/>'),
  hoof: svg('0 0 24 24', '<path d="M7.500 3c2.300 2.700 3.400 6 3.200 9.900-.1 2.600-1.100 4.600-3.200 4.600S4 15.300 4.200 12.500C4.400 9 5.500 5.800 7.500 3zm9 0c2 2.800 3.100 6 3.300 9.500.200 2.800-1.200 5-3.300 5s-3.100-2-3.200-4.600C13.100 9 14.200 5.700 16.500 3z"/><circle cx="6.200" cy="21" r="1.500"/><circle cx="17.800" cy="21" r="1.500"/>'),
  coin: svg('0 0 24 24', '<circle cx="12" cy="12" r="9.500"/><path d="M12 6.500v11M9 9.300c0-1.500 1.300-2.300 3-2.300s3 .9 3 2.200c0 3.200-6 1.700-6 5 0 1.400 1.300 2.300 3 2.300s3-.9 3-2.300" fill="none" stroke="#102c25" stroke-width="1.800" stroke-linecap="round"/>'),
  pack: svg('0 0 24 24', '<path d="M8.500 4.500a3.500 3.500 0 0 1 7 0V6c2.400.6 4 2.700 4 5.300V19a3 3 0 0 1-3 3h-9a3 3 0 0 1-3-3v-7.700C4.500 8.700 6.100 6.600 8.500 6zm2 1.200h3V4.500a1.500 1.500 0 0 0-3 0zM8 13.500v3.800h8v-3.800z" fill-rule="evenodd"/>'),
  mic: svg('0 0 24 24', '<rect x="9" y="2.500" width="6" height="11.500" rx="3"/><path d="M5.500 11.500a6.500 6.500 0 0 0 13 0M12 18v3.500" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'),
  sun: svg('0 0 24 24', '<circle cx="12" cy="12" r="4.500"/><path d="M12 2.500v2.500M12 19v2.500M2.500 12H5M19 12h2.500M5.300 5.300L7 7M17 17l1.700 1.700M5.300 18.700L7 17M17 7l1.700-1.700" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'),
  moon: svg('0 0 24 24', '<path d="M20 14.500A8.500 8.500 0 0 1 9.500 4a8.500 8.500 0 1 0 10.500 10.500z"/>'),
  cloud: svg('0 0 24 24', '<path d="M7 18.500a4.500 4.500 0 0 1-.6-9 5.500 5.500 0 0 1 10.700 1.200A4 4 0 0 1 17 18.500z"/>'),
  rain: svg('0 0 24 24', '<path d="M7 14.500a4.500 4.500 0 0 1-.6-9 5.500 5.500 0 0 1 10.700 1.200A4 4 0 0 1 17 14.500z"/><path d="M8 17.500l-1 3.500M12.500 17.500l-1 3.500M17 17.500l-1 3.500" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'),
  fog: svg('0 0 24 24', '<path d="M3 8h14M6 12h15M3 16h13M8 20h11" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round"/>'),
  snow: svg('0 0 24 24', '<path d="M7 13.500a4.500 4.500 0 0 1-.6-9 5.500 5.500 0 0 1 10.700 1.200A4 4 0 0 1 17 13.500z"/><circle cx="8" cy="17.300" r="1.300"/><circle cx="12.500" cy="19.300" r="1.300"/><circle cx="17" cy="17.300" r="1.300"/><circle cx="10" cy="21.800" r="1.100"/><circle cx="15" cy="21.800" r="1.100"/>'),
  arrow: svg('0 0 24 24', '<path d="M12 2.500l6.500 9h-4.200V21h-4.600v-9.500H5.500z"/>'),
  target: svg('0 0 24 24', '<circle cx="12" cy="12" r="8.500"/><circle cx="12" cy="12" r="3"/><path d="M12 1.500v5M12 17.500v5M1.500 12h5M17.500 12h5"/>', false),
  x: svg('0 0 24 24', '<path d="M6 6l12 12M18 6L6 18"/>', false)
};
const ic = (n, cls = '') => `<span class="ic ${cls}">${I[n] || ''}</span>`;
const coin = (n) => `${ic('coin', 'coin')}${fmtCoins(n)}`;
const GOAL_ICON = { reach: 'pin', track: 'hoof', spot: 'bino', call: 'call', hunt: 'antl', sell: 'coin' };
const WX_ICON = { clear: 'sun', cloudy: 'cloud', rain: 'rain', fog: 'fog', snow: 'snow', blizzard: 'snow' };
const SILH = 'filter:brightness(0) invert(.93) sepia(.25)';
const mmss = (sec) => `${Math.floor(Math.max(0, sec) / 60)}:${String(Math.floor(Math.max(0, sec) % 60)).padStart(2, '0')}`;
const zoneWord = (z) => (HIT_ZONES[z] ? HIT_ZONES[z].name.toLowerCase() : '');
const TOOL_ICON = { rifle: 'rifle', bino: 'bino', call: 'call' };

export class UI {
  constructor(game) {
    this.g = game;
    this.screen = $('#screen');
    this.hud = $('#hud');
    this.panel = null;
    this.view = '';
    this.chatOpen = false;
    this.marks = new Map();
    this.shop = { cat: 'rifle', id: null };
    this.trade = 'sell';
    this.jtab = 'beasts';
    this.hotKey = '';
    this.hintKey = '';
    this.scopeKey = '';
    this.squadKey = '';
    this.cmp = $('#compass').getContext('2d');
    this.mm = $('#minimap').getContext('2d');
    this.mapBase = null;
    document.addEventListener('click', (e) => this.onClick(e));
    document.addEventListener('input', (e) => this.onInput(e));
    $('#chat').addEventListener('submit', (e) => {
      e.preventDefault();
      const t = $('#chatIn').value.trim();
      if (t) this.g.sendChat(t);
      this.chat(false);
    });
    // на телефоне клавиатуру прячут касанием мимо поля — тогда и чат закрывается
    $('#chatIn').addEventListener('blur', () => {
      if (this.chatOpen && this.g.input.touch.on) setTimeout(() => this.chatOpen && this.chat(false), 120);
    });
    iconHooks.ready = () => {
      // значки зверей дорисовались: обновить то, где они показаны
      if (this.panel === 'journal' || this.panel === 'trade' || this.panel === 'bag') this.rerender();
      if (this.g.board) this.g.board.redraw();
      this.targetKey = '';
      // карточка трофея уже на экране с пустой картинкой — подставить готовую
      const pic = $('#trophy').querySelector('img[data-sp]');
      if (pic) pic.src = animalIcon(pic.dataset.sp);
    };
    addEventListener('resize', () => (this.scopeKey = ''));
  }

  // ───── экран охоты ─────
  hudShow(v) {
    this.hud.classList.toggle('hidden', !v);
    if (!v) {
      this.prompt(null);
      this.wheel(null);
      this.overlay(null);
      this.target(null);
    }
  }
  refreshHud() {
    const g = this.g;
    const p = g.profile;
    const kit = kitStats(p);
    const lv = levelInfo(p.xp);
    const full = p.bag.length >= kit.pack.cap;
    $('#purse').innerHTML = `<span>${coin(p.coins)}</span><span class="${full ? 'full' : ''}">${ic('pack')}${p.bag.length} / ${kit.pack.cap}</span><span title="${esc(lv.title)}">УР. ${lv.lvl}</span>`;
    this.goal();
  }
  /** Цель под списком отряда: шаг первой охоты, а когда она пройдена — задания егеря на день. */
  goal(flash = null) {
    const p = this.g.profile;
    const s = flash || chainStep(p);
    const box = $('#goal');
    const qbox = $('#quests');
    if (s) {
      box.classList.remove('hidden');
      box.classList.toggle('done', !!flash);
      box.innerHTML = `<span class="gi">${I[s.icon || GOAL_ICON[s.id]] || I.antl}</span><div><div class="gt">${esc(s.text)}</div>${flash ? `<div class="gs">Готово: +${s.coins} монет, +${s.xp} опыта</div>` : settings.hints !== false && s.hint ? `<div class="gs">${esc(s.hint)}</div>` : ''}</div>`;
      qbox.classList.add('hidden');
      return;
    }
    box.classList.add('hidden');
    const qs = p.quests && p.quests.list;
    if (!qs) return qbox.classList.add('hidden');
    qbox.classList.remove('hidden');
    qbox.innerHTML = qs.map((q) => `<div class="q ${q.done ? 'done' : ''}"><i></i>${esc(questText(q))}<small>${esc(questCount(q))}</small></div>`).join('');
  }
  /** Заказ егеря отряду: текст, счёт и сколько осталось. o — заказ с сервера или null; left — секунд до конца. */
  order(o, left = 0) {
    const box = $('#order');
    if (!box) return;
    if (!o) {
      box.classList.add('hidden');
      this.orderKey = '';
      return;
    }
    const tail = o.done ? 'выполнено' : o.fail ? 'не успели' : `${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}`;
    const key = `${o.id}|${o.c}|${tail}`;
    if (key === this.orderKey) return;
    this.orderKey = key;
    box.classList.remove('hidden');
    box.classList.toggle('done', !!o.done);
    box.classList.toggle('fail', !!o.fail);
    box.innerHTML = `<span class="oi">${I.antl}</span><span>Заказ: ${esc(orderText(o))}<small>${esc(orderCount(o))}</small></span><b>${tail}</b>`;
  }
  /** Отряд: [{ id, slot, name, look, me, hp, talk, voice, muted, dist, away }]. */
  setSquad(list) {
    const key = list.map((r) => `${r.id}|${r.name}|${Math.round(r.hp / 4)}|${r.talk ? 1 : 0}|${r.voice ? 1 : 0}|${r.muted ? 1 : 0}|${r.away ? 1 : 0}|${r.dist == null ? '' : Math.round(r.dist / 10)}|${r.look && r.look.hero}|${r.role || ''}`).join(';');
    if (key === this.squadKey) return;
    this.squadKey = key;
    $('#squad').innerHTML = list.map((r) => {
      const c = markColor(r.slot);
      const face = faceIcon(r.look);
      return `<div class="sq ${r.hp < 35 ? 'low' : ''} ${r.away ? 'out' : ''} ${r.talk ? 'talk' : ''}"><span class="av" style="color:${c}">${I.person}${face ? `<img src="${face}" alt="">` : ''}</span><span class="nm">${esc(r.name)}${r.role ? `<span class="role">${r.role === 'drive' ? 'загонщик' : 'на номере'}</span>` : ''}</span><span class="hp"><i style="width:${clamp(r.hp, 0, 100)}%"></i></span>${r.voice ? `<span class="mic" style="${r.muted ? 'opacity:.35' : ''}">${I.mic}</span>` : ''}${r.dist != null && !r.me ? `<span class="far">${Math.round(r.dist)} м</span>` : ''}</div>`;
    }).join('');
  }
  setHints(html) {
    if (html === this.hintKey) return;
    this.hintKey = html;
    $('#hints').innerHTML = html;
  }
  toast(text, cls = '', ms = 2600) {
    const box = $('#toasts');
    // то же сообщение подряд не дублируем
    const last = box.lastElementChild;
    if (last && last.textContent === text && !last.classList.contains('out')) return;
    const t = el('div', `toast ${cls}`, esc(text));
    box.append(t);
    while (box.children.length > 3) box.firstElementChild.remove();
    setTimeout(() => t.classList.add('out'), ms);
    setTimeout(() => t.remove(), ms + 450);
  }
  feed(html, cls = '') {
    const box = $('#feed');
    const d = el('div', cls, html);
    box.append(d);
    while (box.children.length > 5) box.firstElementChild.remove();
    setTimeout(() => d.classList.add('out'), 7000);
    setTimeout(() => d.remove(), 7700);
  }
  banner(text, cls = '', ms = 2200) {
    const b = $('#banner');
    clearTimeout(this.bannerT);
    if (!text) return b.classList.add('hidden');
    b.className = cls;
    b.textContent = text;
    this.bannerT = setTimeout(() => b.classList.add('hidden'), ms);
  }
  place(name) {
    const b = $('#place');
    clearTimeout(this.placeT);
    b.textContent = name;
    b.classList.remove('hidden');
    requestAnimationFrame(() => b.classList.add('on'));
    this.placeT = setTimeout(() => b.classList.remove('on'), 3600);
  }
  /** Подсказка действия: { key, text, k — доля удержания (−1 — просто нажать) } или null. */
  prompt(o) {
    const b = $('#prompt');
    if (!o) {
      if (this.promptKey) b.classList.add('hidden');
      this.promptKey = '';
      return;
    }
    const kb = this.g.input.touch.on ? TAP : this.g.glyph('use') || `<kbd>${o.key}</kbd>`;
    const key = kb + o.text;
    if (key !== this.promptKey) {
      this.promptKey = key;
      b.classList.remove('hidden');
      b.innerHTML = `<span class="key"><svg viewBox="0 0 36 36"><circle class="tr" cx="18" cy="18" r="15.500"/><circle class="pr" cx="18" cy="18" r="15.500" stroke-dasharray="97.400" stroke-dashoffset="97.400"/></svg>${kb}</span><span>${esc(o.text)}</span>`;
      this.promptRing = b.querySelector('.pr');
      b.querySelector('.tr').style.display = o.k < 0 ? 'none' : '';
    }
    if (this.promptRing) this.promptRing.setAttribute('stroke-dashoffset', (97.4 * (1 - clamp(o.k, 0, 1))).toFixed(1));
  }
  /** Что рассказал след: { title, lines, color }. */
  readout(o) {
    const b = $('#readout');
    clearTimeout(this.readT);
    b.classList.remove('hidden');
    b.innerHTML = `<h3 style="color:${o.color || 'var(--cream)'}">${esc(o.title)}</h3>${o.lines.map((l, i) => `<p class="${i ? '' : 'm'}">${esc(l)}</p>`).join('')}`;
    this.readT = setTimeout(() => b.classList.add('hidden'), 5200);
  }
  /** Снаряжение в руках: { tool, mag, cap, ammo, cool, coolMax, rifle, optic, call }. */
  hotbar(o) {
    const key = `${o.tool}|${o.mag}|${o.ammo}|${Math.ceil(o.cool)}|${o.rifle.id}|${o.optic.id}|${o.call.id}`;
    if (key === this.hotKey) return;
    this.hotKey = key;
    // значки — силуэты того, что в руках на самом деле (карабин с оптикой или без, бинокль, манок)
    const idOf = { rifle: o.rifle.id, bino: o.optic.id, call: o.call.id };
    const slot = (n, tool, extra = '') => `<div class="slot ${o.tool === tool ? 'on' : ''}"><span class="n">${n}</span><span class="si">${tool === 'bino' ? I.bino : `<img src="${itemIcon(idOf[tool])}" alt="" style="${SILH}">`}</span>${extra}</div>`;
    const am = `<span class="am ${o.mag + o.ammo === 0 ? 'zero' : ''}">${o.mag}<small> / ${o.ammo}</small></span>`;
    const cd = o.cool > 0 ? `<span class="cd" style="transform:scaleX(${clamp(o.cool / o.coolMax, 0, 1).toFixed(2)})"></span>` : '';
    $('#hotbar').innerHTML = slot(1, 'rifle', am) + slot(2, 'bino') + slot(3, 'call', cd);
  }
  /** Колесо выбора: { sel } или null. */
  wheel(o) {
    const b = $('#wheel');
    if (!o) {
      if (this.wheelKey) b.classList.add('hidden');
      this.wheelKey = '';
      return;
    }
    if (o.sel === this.wheelKey) return;
    this.wheelKey = o.sel;
    b.classList.remove('hidden');
    const eq = this.g.profile.equip;
    // сектор круга от угла a0 до a1 (градусы по часовой стрелке от «вверх»)
    const sec = (a0, a1) => {
      const pt = (a, r) => `${(50 + r * Math.sin((a * Math.PI) / 180)).toFixed(2)} ${(50 - r * Math.cos((a * Math.PI) / 180)).toFixed(2)}`;
      return `M${pt(a0, 15.5)}L${pt(a0, 49)}A49 49 0 0 1 ${pt(a1, 49)}L${pt(a1, 15.5)}A15.500 15.500 0 0 0 ${pt(a0, 15.5)}Z`;
    };
    // значки — кремовые силуэты, как в поясе; бинокль рисованный: его силуэт с модели не читается
    const item = (tool, id, x, y) => `<div class="wi w-${tool}" style="left:${x}%;top:${y}%;transform:translate(-50%,-50%)">${tool === 'bino' ? I.bino : `<img src="${itemIcon(id)}" alt="" style="${SILH}">`}</div>`;
    b.innerHTML = `<svg viewBox="0 0 100 100"><path class="sec ${o.sel === 'rifle' ? 'on' : ''}" d="${sec(240, 360)}"/><path class="sec ${o.sel === 'bino' ? 'on' : ''}" d="${sec(0, 120)}"/><path class="sec ${o.sel === 'call' ? 'on' : ''}" d="${sec(120, 240)}"/><circle class="hub" cx="50" cy="50" r="15.500"/></svg>
      ${item('rifle', eq.rifle, 22, 35)}${item('bino', eq.optic, 78, 35)}${item('call', eq.call, 50, 82)}
      <div class="wl">${TOOL_NAME[o.sel]}</div><div class="wk">Отпустите ${this.g.glyph('wheel')} — взять в руки</div>`;
  }
  health(hp) {
    const b = $('#health');
    b.querySelector('i').style.width = clamp(hp, 0, 100) + '%';
    b.querySelector('b').textContent = Math.round(hp);
    b.classList.toggle('low', hp < 35);
  }
  hurt() {
    const b = $('#hurt');
    b.classList.add('on');
    clearTimeout(this.hurtT);
    this.hurtT = setTimeout(() => b.classList.remove('on'), 120);
  }
  /** Экран гаснет с надписью (без сознания) и светлеет, когда игра вернёт охотника на кордон. */
  blackout(text) {
    const f = $('#fade');
    f.classList.remove('dip');
    f.textContent = text;
    f.classList.add('on');
  }
  fadeIn() {
    const f = $('#fade');
    f.classList.remove('on');
    setTimeout(() => (f.textContent = ''), 600);
  }
  /** Короткое затемнение: смена света при входе в долину. */
  dip() {
    const f = $('#fade');
    f.textContent = '';
    f.classList.add('dip', 'on');
    setTimeout(() => f.classList.remove('on'), 260);
  }
  hitMark(zone) {
    const b = $('#hitmark');
    b.className = zone;
    void b.offsetWidth;
    clearTimeout(this.hitT);
    this.hitT = setTimeout(() => b.classList.add('hidden'), 400);
  }
  /**
   * Оптика и бинокль: чёрная рамка с окном. o: { scope — кратность оптики (0 — нет), bino — кратность бинокля,
   * hold, breath, night, rifle — карабин (для меток поправки), fov — поле зрения сейчас, рад } или null.
   */
  overlay(o) {
    const b = $('#scope');
    const mode = o && o.scope ? 'scope' : o && o.bino ? 'bino' : '';
    const br = $('#breath');
    if (!mode) {
      if (this.scopeMode) b.classList.add('hidden');
      this.scopeMode = '';
      br.classList.add('hidden');
      return;
    }
    const W = innerWidth, H = innerHeight;
    const key = `${mode}|${W}|${H}|${o.rifle ? o.rifle.id : ''}|${o.zoomId || ''}|${this.g.input.device}`;
    if (key !== this.scopeKey || mode !== this.scopeMode) {
      this.scopeKey = key;
      this.scopeMode = mode;
      b.classList.remove('hidden');
      b.innerHTML = mode === 'scope' ? this.scopeSvg(W, H, o) : this.binoSvg(W, H, o);
    }
    b.classList.toggle('night', !!o.night);
    // запас дыхания виден, пока целимся в оптику
    br.classList.toggle('hidden', mode !== 'scope' || o.breath > 0.98);
    br.classList.toggle('hold', !!o.hold);
    br.firstElementChild.style.transform = `scaleX(${clamp(o.breath, 0, 1).toFixed(2)})`;
  }
  scopeSvg(W, H, o) {
    const R = Math.min(H * 0.46, W * 0.33);
    const cx = W / 2, cy = H / 2;
    const r = o.rifle;
    // метки поправки: насколько ниже середины ляжет пуля на 200 и 300 метрах (карабин пристрелян на 100)
    const fov = o.fov || 0.2;
    let ticks = '';
    if (r) {
      const up = (0.5 * 9.81 * (100 / r.v) ** 2) / 100;
      let last = cy;
      for (const d of [200, 300, 400, 500]) {
        const tf = d / (r.v * (1 - 0.19 * (d / r.v))); // с поправкой на торможение пули
        const ang = (0.5 * 9.81 * tf * tf) / d - up;
        const y = cy + (ang / fov) * H;
        // метка слишком близко к перекрестию или к соседней только пачкает сетку — на малой кратности остаются дальние
        if (y - last < 13 || y > cy + R * 0.8) continue;
        last = y;
        ticks += `<path d="M${cx - 9} ${y}H${cx + 9}" stroke="#0b0b0b" stroke-width="1.6"/><text x="${cx + 15}" y="${y + 4}" font-size="12" fill="#0b0b0b" font-family="Oswald,sans-serif">${d}</text>`;
      }
    }
    return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><defs><radialGradient id="sg" cx="${cx}" cy="${cy}" r="${R}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset=".88" stop-color="#000" stop-opacity="0"/><stop offset=".965" stop-color="#000" stop-opacity=".82"/><stop offset="1" stop-color="#000"/></radialGradient>
      <mask id="sm"><rect width="${W}" height="${H}" fill="#fff"/><circle cx="${cx}" cy="${cy}" r="${R}" fill="#000"/></mask></defs>
      <rect width="${W}" height="${H}" fill="#020303" mask="url(#sm)"/><circle cx="${cx}" cy="${cy}" r="${R}" fill="url(#sg)"/>
      <g stroke="#0b0b0b" fill="none"><path d="M${cx - R} ${cy}H${cx - R * 0.3}M${cx + R * 0.3} ${cy}H${cx + R}M${cx} ${cy + R * 0.3}V${cy + R}" stroke-width="5"/><path d="M${cx - R * 0.3} ${cy}H${cx - 7}M${cx + 7} ${cy}H${cx + R * 0.3}M${cx} ${cy - R}V${cy - 7}M${cx} ${cy + 7}V${cy + R * 0.3}" stroke-width="1.400"/><circle cx="${cx}" cy="${cy}" r="1.500" fill="#0b0b0b"/>${ticks}</g></svg>
      <div class="lbl">${o.scope}×${this.g.input.touch.on ? ' · «Дыхание» — задержать' : ` · ${this.g.glyph('breath')} задержать дыхание`}</div>`;
  }
  binoSvg(W, H, o) {
    const R = Math.min(H * 0.47, W * 0.285);
    const dx = R * 0.74;
    const cx = W / 2, cy = H / 2;
    return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><defs><filter id="bf" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="${(R * 0.035).toFixed(1)}"/></filter>
      <mask id="bm"><rect width="${W}" height="${H}" fill="#fff"/><g filter="url(#bf)"><circle cx="${cx - dx}" cy="${cy}" r="${R}" fill="#000"/><circle cx="${cx + dx}" cy="${cy}" r="${R}" fill="#000"/></g></mask></defs>
      <rect width="${W}" height="${H}" fill="#030404" mask="url(#bm)"/></svg><div class="lbl">${o.bino}×</div>`;
  }
  /**
   * Зверь в бинокле: рамка и подпись. info — из Hunt.targetInfo(), s — { x, y, w, h } на экране (пиксели); null — убрать.
   */
  target(info, s) {
    const b = $('#target');
    if (!info) {
      if (this.targetKey) b.classList.add('hidden');
      this.targetKey = '';
      return;
    }
    const key = `${info.id}|${info.known ? 1 : 0}|${info.name || ''}|${info.state || ''}|${info.range ? Math.round(info.range / 5) : ''}|${info.rate || ''}|${info.wounded ? 1 : 0}|${this.g.input.device}`;
    if (key !== this.targetKey) {
      this.targetKey = key;
      b.classList.remove('hidden');
      const call = info.known
        ? `<div class="call"><div class="ci"><img src="${animalIcon(ANIMALS.find((a) => a.name === info.name).id)}" alt=""></div><div class="cb"><div class="cn" style="color:${info.color}">${esc(info.name)}</div>
            <div class="cs ${info.alert ? 'al' : ''}">${[info.state, info.wounded ? 'ранен' : '', info.range ? `${info.range} м` : '', info.rate || ''].filter(Boolean).map(esc).join(' · ')}</div>
            <div class="cq">${this.g.input.touch.on ? 'Кнопка «Отметить» — ' : this.g.glyph('mark')}${this.g.input.touch.on ? (this.g.solo ? 'на карту' : 'для отряда') : this.g.solo ? 'Отметить' : 'Отметить для отряда'}</div></div></div>`
        : `<div class="call"><div class="cb"><div class="cs">Кто это? Держите бинокль на звере…</div><div class="scan"><i></i></div></div></div>`;
      b.innerHTML = `<div class="br ${info.known ? 'id' : ''}"><i></i><i></i><i></i><i></i></div>${call}`;
      this.tBr = b.querySelector('.br');
      this.tCall = b.querySelector('.call');
      this.tScan = b.querySelector('.scan i');
    }
    if (this.tScan) this.tScan.style.width = Math.round(info.k * 100) + '%';
    this.tBr.style.width = s.w + 'px';
    this.tBr.style.height = s.h + 'px';
    this.tBr.style.transform = `translate(${(s.x - s.w / 2).toFixed(1)}px,${(s.y - s.h / 2).toFixed(1)}px)`;
    const right = s.x + s.w / 2 + 18 + this.tCall.offsetWidth < innerWidth - 20;
    this.tCall.style.transform = `translate(${(right ? s.x + s.w / 2 + 18 : s.x - s.w / 2 - 18 - this.tCall.offsetWidth).toFixed(1)}px,${(s.y - this.tCall.offsetHeight / 2).toFixed(1)}px)`;
  }
  /**
   * Отметки в мире: [{ id, kind: 'here'|'beast'|'trophy'|'mate', x, y — место на экране, text, sub, color, edge — за краем, scale }].
   */
  setMarks(list) {
    const box = $('#marks');
    const seen = new Set();
    for (const m of list) {
      seen.add(m.id);
      let e = this.marks.get(m.id);
      const key = `${m.kind}|${m.text}|${m.sub || ''}|${m.color}`;
      if (!e) {
        e = { el: el('div', 'mk'), key: '' };
        box.append(e.el);
        this.marks.set(m.id, e);
      }
      if (e.key !== key) {
        e.key = key;
        e.el.className = `mk ${m.kind}`;
        const pin = m.kind === 'mate' ? I.chev : m.kind === 'beast' ? I.dia : m.kind === 'trophy' ? I.antl : I.pin;
        e.el.innerHTML = `<div class="bub">${m.text ? `<b style="color:${m.kind === 'mate' ? m.color : 'inherit'}">${esc(m.text)}</b>` : ''}${m.sub ? `<small>${esc(m.sub)}</small>` : ''}</div><span class="pin" style="color:${m.color}">${pin}</span>`;
      }
      e.el.classList.toggle('edge', !!m.edge);
      e.el.style.transform = `translate(${m.x.toFixed(1)}px,${m.y.toFixed(1)}px) translate(-50%,-100%) scale(${(m.scale || 1).toFixed(2)})`;
    }
    for (const [id, e] of this.marks)
      if (!seen.has(id)) {
        e.el.remove();
        this.marks.delete(id);
      }
  }
  /** Карточка трофея. info: { xp, levelUp, first, record, value, mine, hot }. */
  trophy(tr, info) {
    const b = $('#trophy');
    clearTimeout(this.trophyT);
    if (!tr) return b.classList.add('hidden');
    const a = ANIMAL_BY_ID[tr.sp];
    b.className = `m${tr.medal || 0}`;
    const tags = [
      `<span class="tag">${fmtKg(tr.w)}</span>`,
      tr.pts ? `<span class="tag">${tr.pts} ${plural(tr.pts, 'отросток', 'отростка', 'отростков')}</span>` : '',
      `<span class="tag ${tr.clean ? 'gd' : ''}">${zoneWord(tr.zone)} · ${tr.dist} м</span>`,
      tr.clean ? '<span class="tag gd">чистый выстрел</span>' : '',
      tr.medal ? `<span class="tag gold">${MEDALS[tr.medal]} · ${tr.score}</span>` : `<span class="tag">оценка ${tr.score}</span>`
    ].join('');
    b.innerHTML = `<div class="th">${info.first ? 'Первый трофей вида' : info.record ? 'Новый рекорд' : info.mine ? 'Трофей в рюкзаке' : 'Трофей отряда'}</div><h2 style="color:${RARITY[a.rar].color}">${a.name}</h2>
      <img src="${animalIcon(tr.sp)}" data-sp="${tr.sp}" alt=""><div class="row">${tags}</div>
      <div class="big"><span class="y">${coin(info.value)}</span>${info.hot ? ' <small class="o">в цене ×1,5</small>' : ''} &nbsp;·&nbsp; <span class="g">+${info.xp} опыта</span></div>
      <div class="ft">Сдайте трофей егерю ${LOC.id === 'taiga' ? 'в зимовье' : 'на кордоне'} — монеты за него получите там</div>`;
    this.trophyT = setTimeout(() => b.classList.add('hidden'), 7500);
  }
  clock(h) {
    const t = fmtClock(h);
    if (t === this.clockKey) return;
    this.clockKey = t;
    $('#clock').textContent = `${t} · ${DAY_PARTS[dayPart(h)]}`;
  }
  /** Погода и ветер: rel — куда дует ветер относительно взгляда (рад, 0 — от нас вперёд). */
  env(wx, rel, night) {
    const k = `${wx.kind}|${night > 0.5 ? 1 : 0}`;
    if (k !== this.wxKey) {
      this.wxKey = k;
      const icn = wx.kind === 'clear' && night > 0.5 ? 'moon' : WX_ICON[wx.kind];
      $('#wxIcon').innerHTML = `<span class="ic" title="${WEATHER[wx.kind].name}">${I[icn]}</span>`;
    }
    const w = $('#wind');
    if (!w.firstElementChild) w.innerHTML = `${I.arrow}<span>ветер</span>`;
    w.firstElementChild.style.transform = `rotate(${rel.toFixed(2)}rad)`;
  }
  /** Компас: yaw — куда смотрим; marks — [{ a — азимут (рад, 0 — север, по часовой), color, kind }]. */
  compass(yaw, marks = []) {
    const c = this.cmp;
    const W = 760, H = 72;
    c.clearRect(0, 0, W, H);
    const head = -yaw; // азимут взгляда: 0 — север (−Z), растёт по часовой
    const span = 1.9; // сколько радиан видно на ленте
    const px = (a) => {
      let d = a - head;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      return W / 2 + (d / span) * W;
    };
    c.textAlign = 'center';
    c.lineCap = 'round';
    c.shadowColor = 'rgba(0,0,0,.6)';
    c.shadowBlur = 3;
    const names = ['С', 'СВ', 'В', 'ЮВ', 'Ю', 'ЮЗ', 'З', 'СЗ'];
    const base = 50;
    c.strokeStyle = '#f3eccf';
    c.fillStyle = '#f3eccf';
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      const x = px(a);
      if (x < 12 || x > W - 12) continue;
      const fade = clamp(1 - Math.abs(x - W / 2) / (W / 2), 0, 1);
      c.globalAlpha = Math.min(1, fade * 3);
      if (i % 6 === 0) {
        const big = i % 12 === 0;
        c.font = `${big ? '600 34px' : '500 21px'} Oswald, sans-serif`;
        c.fillText(names[i / 6], x, base + (big ? 6 : 2));
      } else {
        // полоска между буквами и риски на ней
        c.lineWidth = i % 2 === 0 ? 2.6 : 1.8;
        c.beginPath();
        c.moveTo(x, base - (i % 2 === 0 ? 14 : 9));
        c.lineTo(x, base);
        c.stroke();
      }
      // базовая линия до следующей отметки (у букв — разрыв)
      const x2 = px(((i + 1) / 48) * Math.PI * 2);
      if (x2 > x && x2 < W - 12) {
        const g0 = i % 6 === 0 ? (i % 12 === 0 ? 20 : 17) : 0, g1 = (i + 1) % 6 === 0 ? ((i + 1) % 12 === 0 ? 20 : 17) : 0;
        if (x2 - g1 > x + g0) {
          c.lineWidth = 1.8;
          c.beginPath();
          c.moveTo(x + g0, base);
          c.lineTo(x2 - g1, base);
          c.stroke();
        }
      }
    }
    for (const m of marks) {
      const x = px(m.a);
      if (x < 16 || x > W - 16) continue;
      c.globalAlpha = 1;
      c.fillStyle = m.color;
      c.beginPath();
      if (m.kind === 'wind') {
        c.moveTo(x, 70);
        c.lineTo(x - 6, 60);
        c.lineTo(x + 6, 60);
      } else {
        c.moveTo(x, 59);
        c.lineTo(x - 7, 70);
        c.lineTo(x + 7, 70);
      }
      c.fill();
    }
    // риска посередине
    c.globalAlpha = 1;
    c.fillStyle = '#f3eccf';
    c.beginPath();
    c.moveTo(W / 2, 17);
    c.lineTo(W / 2 - 9, 3);
    c.lineTo(W / 2 + 9, 3);
    c.fill();
    c.shadowBlur = 0;
  }
  /**
   * Карта в углу: окно вокруг охотника, север сверху. me — { x, z, yaw }; mates — [{ x, z, slot }];
   * pins — [{ x, z, color, kind }].
   */
  minimap(me, mates, pins) {
    const c = this.mm;
    const S = 360;
    const R = 150; // метров от края до края окна — 2R
    c.fillStyle = '#35603c';
    c.fillRect(0, 0, S, S);
    const base = this.mapBase;
    const V = MAP_VIEW;
    if (base) {
      const kx = base.width / (V.x1 - V.x0), kz = base.height / (V.z1 - V.z0);
      c.imageSmoothingQuality = 'high';
      c.drawImage(base, (me.x - R - V.x0) * kx, (me.z - R - V.z0) * kz, 2 * R * kx, 2 * R * kz, 0, 0, S, S);
    }
    const P = (x, z) => [((x - me.x) / (2 * R) + 0.5) * S, ((z - me.z) / (2 * R) + 0.5) * S];
    const dot = (x, z, color, r = 8) => {
      let [px, py] = P(x, z);
      // за краем окна — метка на краю
      const far = px < 12 || py < 12 || px > S - 12 || py > S - 12;
      px = clamp(px, 12, S - 12);
      py = clamp(py, 12, S - 12);
      c.beginPath();
      c.arc(px, py, far ? r * 0.72 : r, 0, 7);
      c.fillStyle = color;
      c.fill();
      c.lineWidth = 3;
      c.strokeStyle = far ? 'rgba(16,44,37,.6)' : '#102c25';
      c.stroke();
    };
    for (const p of pins) dot(p.x, p.z, p.color, p.kind === 'here' ? 9 : 7);
    for (const m of mates) dot(m.x, m.z, markColor(m.slot), 9);
    // сам охотник: стрелка по взгляду
    c.save();
    c.translate(S / 2, S / 2);
    c.rotate(-me.yaw);
    c.beginPath();
    c.moveTo(0, -15);
    c.lineTo(11, 12);
    c.lineTo(0, 6);
    c.lineTo(-11, 12);
    c.closePath();
    c.fillStyle = '#f3eccf';
    c.fill();
    c.lineWidth = 3.5;
    c.strokeStyle = '#102c25';
    c.stroke();
    c.restore();
  }
  chat(open) {
    this.chatOpen = open;
    $('#chat').classList.toggle('hidden', !open);
    const inp = $('#chatIn');
    if (open) {
      this.g.input.enabled = false;
      this.g.input.unlock();
      inp.value = '';
      inp.focus();
    } else {
      inp.blur();
      if (this.g.state === 'world' && !this.panel) {
        this.g.input.enabled = true;
        this.g.input.lock();
      }
    }
  }
  perfBox(html) {
    const b = $('#perf');
    b.classList.toggle('hidden', !html);
    if (html) b.innerHTML = html;
  }

  // ───── главный экран ─────
  hideScreen() {
    this.screen.innerHTML = '';
    this.screen.className = '';
    this.view = '';
  }
  showTitle(err = '') {
    const g = this.g;
    const p = g.profile;
    this.view = 'title';
    this.panel = null;
    this.screen.className = '';
    const lv = levelInfo(p.xp);
    const hs = heroes.list.filter((h) => !/^npc-/.test(h.id));
    const typed = ($('#name') || {}).value;
    const code = ($('#code') || {}).value || g.urlCode || '';
    this.screen.innerHTML = `<div class="title">
      <div><div class="logo"><span class="antl"></span><div>ОХОТА<small>${esc(LOC.name.toUpperCase())} · ОХОТА С ДРУЗЬЯМИ</small></div></div></div>
      <div class="tcol"><div class="tg">
        ${err ? `<div class="terr">${esc(err)}</div>` : ''}
        ${p.xp > 0 ? `<div class="tstat"><span>Уровень ${lv.lvl} · ${esc(lv.title)}</span><span class="y">${coin(p.coins)}</span><span>Трофеев: ${p.stats.kills}</span></div>` : ''}
        <div class="lbl">Имя охотника</div>
        <input class="tx" id="name" maxlength="16" placeholder="Как вас зовут?" value="${esc(typed ?? p.name ?? '')}" autocomplete="off" spellcheck="false">
        ${hs.length ? `<div class="lbl">Герой</div><div class="heroes">${hs.map((h) => `<button class="hero ${p.look && p.look.hero === h.id ? 'on' : ''}" data-a="hero" data-id="${h.id}" title="${esc(h.name)}" style="background-image:url(${h.face || ''})"></button>`).join('')}</div>` : ''}
        </div><div class="tg"><div class="lbl">Место охоты</div>
        <div class="locs">${LOCATIONS.map((l) => `<button class="locb ${l.id === LOC.id ? 'on' : ''}" data-a="loc" data-id="${l.id}" style="background-image:linear-gradient(180deg,rgba(8,14,12,.05),rgba(8,14,12,.78)),url(img/loc-${l.id}.jpg)"><b>${esc(l.name)}</b><span>${esc(l.sub)}</span></button>`).join('')}</div>
        <button class="btn pri" data-a="solo">Одиночная охота</button>
        ${g.offline ? '' : `<div class="row"><button class="btn" data-a="create">Собрать отряд</button></div>
        <div class="row"><input class="tx code" id="code" maxlength="4" placeholder="КОД" value="${esc(code)}" autocomplete="off" spellcheck="false"><button class="btn" data-a="join">Войти по коду</button></div>`}
        <div class="tfoot"><button class="btn sm" data-a="open" data-p="settings">Настройки</button><button class="btn sm" data-a="open" data-p="help">Как играть</button><button class="btn sm" data-a="open" data-p="journal">Журнал</button></div>
        <div class="tnote ${g.serverUp === false ? '' : 'hidden'}" id="srvNote">Сервер просыпается — общий отряд будет доступен через минуту. Одиночная охота работает уже сейчас.</div>
        ${iosHint() ? '<div class="tnote">На iPhone игра откроется на весь экран, если добавить её на экран «Домой»: «Поделиться» → «На экран „Домой“».</div>' : ''}
      </div></div></div>`;
  }

  // ───── панели ─────
  openPanel(name, opts = {}) {
    const g = this.g;
    const was = this.panel;
    this.panel = name;
    this.popts = opts;
    this.screen.className = 'veil';
    g.input.enabled = false;
    g.input.unlock();
    if (name === 'trade') {
      this.trade = opts.tab || (g.profile.bag.length ? 'sell' : 'shop');
      g.audio.page();
    } else if (name === 'journal' || name === 'help' || name === 'bag') g.audio.page();
    else g.audio.ui();
    this.rerender();
    g.onPanel(name, was);
  }
  closePanel() {
    const g = this.g;
    const was = this.panel;
    this.panel = null;
    this.popts = null;
    if (g.state === 'title') this.showTitle();
    else {
      this.hideScreen();
      if (g.state === 'world') {
        g.input.enabled = true;
        g.input.lock();
      }
    }
    g.onPanel(null, was);
  }
  rerender() {
    const r = { pause: 'renderPause', trade: 'renderTrade', bag: 'renderBag', journal: 'renderJournal', settings: 'renderSettings', help: 'renderHelp', map: 'renderMap', save: 'renderSave' }[this.panel];
    if (r) this[r]();
    else if (this.view === 'title') this.showTitle();
  }
  frame(title, body, { cls = '', head = '', foot = '' } = {}) {
    this.screen.innerHTML = `<div class="panel ${cls}"><div class="ph"><h2>${title}</h2>${head}<button class="x" data-a="close" aria-label="Закрыть">✕</button></div><div class="pb">${body}</div>${foot ? `<div class="pf">${foot}</div>` : ''}</div>`;
  }
  renderPause() {
    const g = this.g;
    const role = g.profile.role || '';
    const knock = g.input.touch.on ? 'кнопкой «Стук»' : g.glyph('drive');
    const roles = g.solo ? '' : `<div class="tnote">Роль в отряде: загонщики стучат (${knock}) и гонят зверя на стрелков; стрелок на номере стоит тихо — зверь замечает его позже. Зверь из загона засчитывается и загонщику.</div><div class="roles">${ROLES.map((r) => `<button class="btn sm ${r === role ? 'on' : ''}" data-a="role" data-p="${r}">${ROLE_NAME[r]}</button>`).join('')}</div>`;
    const room = g.solo ? '' : `<div class="code"><span>Код отряда</span><b>${esc(g.code)}</b><span style="flex:1"></span><button class="btn sm" data-a="copy">Скопировать ссылку</button></div><div class="tnote">Отправьте ссылку друзьям — они появятся ${LOC.id === 'taiga' ? 'у зимовья' : 'на кордоне'}. В отряде до ${MAX_PLAYERS} охотников.</div>${roles}`;
    this.frame('Привал', `<div class="pause">${room}
      <button class="btn pri" data-a="close">Продолжить охоту</button>
      ${g.solo || !g.input.touch.on ? '' : '<button class="btn" data-a="chatopen">Написать отряду</button>'}
      <button class="btn" data-a="open" data-p="map">Карта долины</button>
      <button class="btn" data-a="open" data-p="bag">Рюкзак и снаряжение</button>
      <button class="btn" data-a="open" data-p="journal">Журнал охотника</button>
      <button class="btn" data-a="open" data-p="settings">Настройки</button>
      <button class="btn" data-a="open" data-p="help">Как играть</button>
      <button class="btn warn" data-a="leave">${g.solo ? 'Закончить охоту' : 'Покинуть отряд'}</button></div>`, { cls: 'narrow' });
  }
  /** Егерь: сдать трофеи и купить снаряжение. */
  renderTrade() {
    const g = this.g;
    const p = g.profile;
    const m = g.market();
    const kit = kitStats(p);
    const tabs = `<div class="tabs"><button class="tab ${this.trade === 'sell' ? 'on' : ''}" data-a="trade" data-p="sell">Трофеи${p.bag.length ? `<b>${p.bag.length}</b>` : ''}</button><button class="tab ${this.trade === 'shop' ? 'on' : ''}" data-a="trade" data-p="shop">Снаряжение</button></div>`;
    const head = `${tabs}<span class="coins">${coin(p.coins)}</span>`;
    const hot = m.hot.map((id) => ANIMAL_BY_ID[id].name.toLowerCase()).join(' и ');
    if (this.trade === 'sell') {
      const rows = p.bag.map((t, i) => {
        const a = ANIMAL_BY_ID[t.sp];
        const v = trophyValue(t, m, kit);
        return `<div class="trow"><img src="${animalIcon(t.sp)}" alt=""><div class="tn"><b style="color:${RARITY[a.rar].color}">${t.medal ? `<i class="medal m${t.medal}"></i>` : ''}${a.name}${m.hot.includes(t.sp) ? '<span class="hot">в цене</span>' : ''}</b><span>${fmtKg(t.w)}${t.pts ? ` · ${t.pts} отр.` : ''} · ${zoneWord(t.zone)}, ${t.dist} м${t.clean ? ' · чистый выстрел' : ''} · оценка ${t.score}</span></div><span class="tv">${coin(v)}</span><button class="btn sm" data-a="sell" data-i="${i}">Сдать</button></div>`;
      }).join('');
      const total = bagValue(p, m);
      this.frame('Егерь', `<div class="say"><img src="${(heroes.byId.get('npc-vendor') || {}).face || ''}" alt=""><div>${esc(g.vendorLine())}<br><span class="m">Сегодня в цене: <b class="o">${hot}</b> — плачу в полтора раза больше. Сменится через ${mmss(m.nextIn)}.</span></div></div>
        ${rows || '<div class="empty">Рюкзак пуст. Добудьте зверя, заберите трофей (клавиша E у туши) и приносите сюда.</div>'}`, {
        head, foot: `<span class="sp">Рюкзак: ${p.bag.length} из ${kit.pack.cap}</span>${p.bag.length ? `<button class="btn pri" data-a="sell" data-i="-1">Сдать всё — ${fmtCoins(total)}</button>` : ''}`
      });
      return;
    }
    const cat = CATS.find((c) => c.key === this.shop.cat) || CATS[0];
    const cur = cat.items.find((it) => it.id === this.shop.id) || cat.items.find((it) => p.equip[cat.slot] === it.id) || cat.items[0];
    this.shop.id = cur.id;
    const catTabs = `<div class="tabs" style="margin-bottom:.9em">${CATS.map((c) => `<button class="tab ${c.key === cat.key ? 'on' : ''}" data-a="cat" data-p="${c.key}">${c.name}</button>`).join('')}</div>`;
    const cards = cat.items.map((it) => {
      const own = cat.count ? false : !!p.owned[it.id];
      const eq = cat.slot && p.equip[cat.slot] === it.id;
      return `<div class="card ${it.id === cur.id ? 'on' : ''}" data-a="item" data-id="${it.id}"><img src="${itemIcon(it.id)}" alt=""><div class="nm">${esc(it.name)}</div><div class="pr ${eq ? 'eq' : own ? 'own' : ''}">${eq ? 'в руках' : own ? 'куплено' : coin(priceOf(it.id))}</div></div>`;
    }).join('');
    this.frame('Егерь', `${catTabs}<div class="cols"><div class="list">${cards}</div>${this.itemDetail(cur, cat)}</div>`, { head });
  }
  itemDetail(it, cat) {
    const p = this.g.profile;
    const own = cat.count ? false : !!p.owned[it.id];
    const eq = cat.slot && p.equip[cat.slot] === it.id;
    const price = priceOf(it.id);
    let stats = '';
    if (cat.key === 'rifle') {
      const b = rifleBars(it);
      const row = (n, v) => `<span>${n}</span><div class="b"><i style="width:${Math.round(v * 100)}%"></i></div>`;
      stats = `<div class="bars">${row('Убойность', b.power)}${row('Устойчивость', b.steady)}${row('Прицел', b.zoom)}${row('Скорострельность', b.rate)}</div><div class="kv"><span>магазин: ${it.mag}</span><span>${it.scope ? `оптика ${it.zoom}×` : 'открытый прицел'}</span><span>пуля ${it.v} м/с</span></div>`;
    } else if (cat.key === 'optic') stats = `<div class="kv"><span>${it.zoom}×</span>${it.range ? '<span>дальномер</span>' : ''}${it.rate ? '<span>оценка трофея</span>' : ''}${it.night ? '<span>видит в сумерках</span>' : ''}</div>`;
    else if (cat.key === 'call') stats = `<div class="kv"><span>слышно на ${it.reach} м</span><span>идут на голос: ${Math.round(it.charm * 100)}%</span><span>пауза ${it.cool} с</span></div>`;
    else if (cat.key === 'pack') stats = `<div class="kv"><span>трофеев: ${it.cap}</span></div>`;
    else if (cat.key === 'ammo') stats = `<div class="kv"><span>в пачке: ${it.pack}</span><span>у вас: ${p.ammo}</span></div>`;
    const btn = eq
      ? '<button class="btn" disabled>В руках</button>'
      : own
        ? cat.slot ? `<button class="btn pri" data-a="equip" data-id="${it.id}">Взять</button>` : '<button class="btn" disabled>Куплено</button>'
        : `<button class="btn pri" data-a="buy" data-id="${it.id}" ${p.coins < price ? 'disabled' : ''}>Купить — ${fmtCoins(price)}</button>`;
    return `<div class="det"><img src="${itemIcon(it.id)}" alt=""><h3>${esc(it.name)}</h3><p>${esc(it.desc)}</p>${stats}<div style="display:flex;gap:.6em;align-items:center;margin-top:.8em">${btn}${!own && !eq && p.coins < price ? `<span class="m" style="font:400 1.05em var(--body)">не хватает ${fmtCoins(price - p.coins)}</span>` : ''}</div></div>`;
  }
  /** Рюкзак: трофеи и снаряжение, которое уже куплено. */
  renderBag() {
    const g = this.g;
    const p = g.profile;
    const m = g.market();
    const kit = kitStats(p);
    const lv = levelInfo(p.xp);
    const rows = p.bag.map((t) => {
      const a = ANIMAL_BY_ID[t.sp];
      return `<div class="trow"><img src="${animalIcon(t.sp)}" alt=""><div class="tn"><b style="color:${RARITY[a.rar].color}">${t.medal ? `<i class="medal m${t.medal}"></i>` : ''}${a.name}</b><span>${fmtKg(t.w)}${t.pts ? ` · ${t.pts} отр.` : ''} · ${zoneWord(t.zone)}, ${t.dist} м · оценка ${t.score}</span></div><span class="tv">${coin(trophyValue(t, m, kit))}</span></div>`;
    }).join('');
    const gear = CATS.filter((c) => c.slot).map((c) => {
      const owned = c.items.filter((it) => p.owned[it.id]);
      return `<div class="lbl" style="font:500 1.1em var(--disp);letter-spacing:.14em;text-transform:uppercase;color:var(--mut);margin:.8em 0 .4em">${c.name}</div><div class="list">${owned.map((it) => `<div class="card ${p.equip[c.slot] === it.id ? 'on' : ''}" data-a="equip" data-id="${it.id}"><img src="${itemIcon(it.id)}" alt=""><div class="nm">${esc(it.name)}</div><div class="pr ${p.equip[c.slot] === it.id ? 'eq' : 'own'}">${p.equip[c.slot] === it.id ? 'в руках' : 'взять'}</div></div>`).join('')}</div>`;
    }).join('');
    const extras = CATS.find((c) => c.key === 'extra').items.filter((it) => p.owned[it.id]).map((it) => `<span>${esc(it.name)}</span>`).join('');
    const qs = p.quests && p.quests.list && !chainStep(p)
      ? `<div class="lbl" style="font:500 1.1em var(--disp);letter-spacing:.14em;text-transform:uppercase;color:var(--mut);margin:.8em 0 .4em">Задания егеря на сегодня</div>${p.quests.list.map((q) => {
          const r = questReward(q, lv.lvl);
          return `<div class="qrow ${q.done ? 'done' : ''}"><span>${esc(questText(q))} <small>${esc(questCount(q))}</small></span><b>${coin(r.coins)}</b></div>`;
        }).join('')}`
      : '';
    this.frame('Рюкзак', `<div class="lvl"><div class="n">${lv.lvl}</div><div class="t"><b>${esc(lv.title)}</b> <span class="m">· ${fmtCoins(lv.cur)} / ${fmtCoins(lv.need)} опыта</span><div class="xb"><i style="width:${Math.round((lv.cur / lv.need) * 100)}%"></i></div></div><span class="coins" style="font:600 1.7em var(--disp);color:var(--gold)">${coin(p.coins)}</span></div>
      <div class="cols"><div><div class="lbl" style="font:500 1.1em var(--disp);letter-spacing:.14em;text-transform:uppercase;color:var(--mut);margin:0 0 .4em">Трофеи: ${p.bag.length} из ${kit.pack.cap}</div>${rows || '<div class="empty">Пока пусто</div>'}${qs}</div>
      <div><div class="kv"><span>патронов: ${p.ammo}</span>${extras}</div>${gear}</div></div>`, { cls: '' });
  }
  renderJournal() {
    const g = this.g;
    const p = g.profile;
    const st = p.stats;
    const tabs = `<div class="tabs"><button class="tab ${this.jtab === 'beasts' ? 'on' : ''}" data-a="jtab" data-p="beasts">Звери</button><button class="tab ${this.jtab === 'records' ? 'on' : ''}" data-a="jtab" data-p="records">Рекорды долины</button><button class="tab ${this.jtab === 'stats' ? 'on' : ''}" data-a="jtab" data-p="stats">Итоги</button></div>`;
    if (this.jtab === 'records') {
      const R = g.recs();
      const MC = ['', '#c98a4b', '#cfd6dc', '#f2c14e'];
      const rows = !R.ok
        ? '<div class="tnote">Нет связи с сервером — рекорды появятся, когда он ответит. Ваши лучшие трофеи уйдут туда сами.</div>'
        : ANIMALS.map((a) => {
            const list = R.list[a.id] || [];
            const cells = list.length
              ? list.map((r, i) => `<span class="rc ${r.name === p.name ? 'me' : ''}">${i + 1}. ${esc(r.name)} — ${fmtKg(r.w)}, оценка ${r.score}${r.medal ? ` <i style="display:inline-block;width:.7em;height:.7em;border-radius:50%;background:${MC[r.medal]}"></i>` : ''}</span>`).join('')
              : '<span class="o">ещё никто</span>';
            return `<div class="srow" style="align-items:flex-start"><span style="color:${RARITY[a.rar].color};min-width:9em">${a.name}</span><b class="val" style="display:flex;flex-direction:column;gap:.15em;text-align:right;font-weight:500">${cells}</b></div>`;
          }).join('');
      this.frame('Журнал охотника', `<div class="tnote">Три лучших трофея каждого вида у охотников этого сервера. Сервер на бесплатном плане засыпает, и рекорды собираются заново — из лучших трофеев, которые присылает игра каждого охотника.</div>${rows}`, { head: tabs, cls: 'mid' });
      return;
    }
    if (this.jtab === 'stats') {
      const acc = st.shots ? Math.round((st.hits / st.shots) * 100) : 0;
      const rows = [['Добыто зверей', st.kills], ['Чистых выстрелов', st.clean], ['Самый дальний выстрел', `${st.far} м`], ['Выстрелов', st.shots], ['Меткость', `${acc}%`], ['Медальных трофеев', st.medals], ['Легенд', st.legends], ['Прочитано следов', st.tracks], ['Высмотрено в бинокль', st.spotted], ['Отмечено для отряда', st.marks], ['Подманено быков', st.calls], ['Помощь отряду', st.assists], ['Сдано трофеев', st.sold], ['Заработано монет', fmtCoins(st.earned)], ['Заданий егеря', st.quests]];
      this.frame('Журнал охотника', rows.map(([n, v]) => `<div class="srow"><span>${n}</span><b class="val">${v}</b></div>`).join(''), { head: tabs, cls: 'mid' });
      return;
    }
    const cards = ANIMALS.map((a) => {
      const j = p.journal[a.id];
      const known = j && (j.n || j.seen);
      const got = j && j.n;
      return `<div class="jc ${known ? '' : 'un'}"><img src="${animalIcon(a.id)}" alt=""><h4 style="color:${known ? RARITY[a.rar].color : 'var(--dim)'}">${known ? a.name : '???'}</h4>
        <p>${known ? esc(a.about) : 'Высмотрите зверя в бинокль или добудьте — и он появится в журнале.'}</p>
        ${known ? `<div class="kv"><span>${TRACK_NAMES[a.track[0]]}</span><span>${a.w[0]}–${a.w[1]} кг</span>${got ? `<span class="g">добыто: ${j.n}</span><span>лучший: ${fmtKg(j.best)}</span><span>оценка: ${j.score}</span>${j.far ? `<span>с ${j.far} м</span>` : ''}` : '<span class="o">ещё не добыт</span>'}</div>` : ''}</div>`;
    }).join('');
    this.frame('Журнал охотника', `<div class="jgrid">${cards}</div>`, { head: tabs });
  }
  renderSettings() {
    const g = this.g;
    const s = settings;
    const seg = (key, opts) => `<span class="seg">${opts.map(([v, n]) => `<button class="${String(s[key]) === String(v) ? 'on' : ''}" data-a="set" data-k="${key}" data-v="${v}">${n}</button>`).join('')}</span>`;
    const rng = (key, min, max, step, fmt = (v) => Math.round(v * 100) + '%') => `<input type="range" min="${min}" max="${max}" step="${step}" value="${s[key]}" data-k="${key}"><span class="val" id="v-${key}">${fmt(s[key])}</span>`;
    const q = g.gfx.quality;
    const qn = { low: 'низкое', medium: 'среднее', high: 'высокое' }[q];
    this.frame('Настройки', `
      <div class="srow"><span>Графика<small>${s.quality === 'auto' ? `авто: подобрано «${qn}» под ваш компьютер` : 'выбрано вручную'}</small></span>${seg('quality', [['auto', 'Авто'], ['low', 'Низкая'], ['medium', 'Средняя'], ['high', 'Высокая']])}</div>
      <div class="srow"><span>Поле зрения</span>${rng('fov', 55, 85, 1, (v) => Math.round(v) + '°')}</div>
      <div class="srow"><span>${g.input.touch.on ? 'Чувствительность обзора' : g.input.device === 'pad' ? 'Чувствительность взгляда' : 'Чувствительность мыши'}</span>${rng('sens', 0.3, 2.5, 0.05, (v) => Number(v).toFixed(2))}</div>
      <div class="srow"><span>Инверсия по вертикали</span>${seg('invertY', [[false, 'Нет'], [true, 'Да']])}</div>
      ${g.input.touch.on ? '' : `<div class="srow"><span>Прицел<small>${g.input.device === 'pad' ? 'левый курок' : 'правая кнопка мыши'}</small></span>${seg('aimToggle', [[false, 'Удерживать'], [true, 'Переключать']])}</div>`}
      <div class="srow"><span>Общая громкость</span>${rng('master', 0, 1, 0.01)}</div>
      <div class="srow"><span>Звуки</span>${rng('sfx', 0, 1, 0.01)}</div>
      <div class="srow"><span>Природа</span>${rng('amb', 0, 1, 0.01)}</div>
      <div class="srow"><span>Музыка</span>${rng('music', 0, 1, 0.01)}</div>
      <div class="srow"><span>Голоса друзей</span>${rng('voiceVol', 0, 1.5, 0.01)}</div>
      <div class="srow"><span>Микрофон<small>клавиша V</small></span>${seg('ptt', [[false, 'Всегда включён'], [true, 'По нажатию']])}</div>
      <div class="srow"><span>Голос слышен только рядом</span>${seg('near', [[false, 'Нет'], [true, 'Да']])}</div>
      <div class="srow"><span>Подсказки к целям и клавишам</span>${seg('hints', [[true, 'Да'], [false, 'Нет']])}</div>
      <div class="srow"><span>Счётчик кадров<small>клавиша F3</small></span>${seg('fps', [[false, 'Нет'], [true, 'Да']])}</div>`, {
      cls: 'mid', foot: `<span class="sp" id="saveLine">${esc(this.saveLine())}</span><button class="btn sm" data-a="open" data-p="save">Сохранение и перенос</button><button class="btn pri sm" data-a="back">Готово</button>`
    });
  }
  saveLine() {
    const c = this.g.cloud;
    return {
      none: 'Прогресс хранится в этом браузере.', off: 'Прогресс — только в этом браузере: сохранение на сервере выключено.', wake: 'Прогресс в браузере. Сервер просыпается…',
      nodb: 'Прогресс в браузере: сервер сейчас сохранений не принимает.', net: 'Прогресс в браузере. Нет связи с сервером — отправим позже.', busy: 'Прогресс в браузере. Сервер занят — отправим чуть позже.',
      clash: 'Сохранения на сервере и на устройстве разошлись — выберите, какое оставить.', empty: 'Прогресс в браузере, а после первого трофея — ещё и на сервере.',
      pending: `Сохранено на сервере ${agoText(c.s.at)}, новое уйдёт через несколько секунд.`, ok: `Сохранено в браузере и на сервере ${agoText(c.s.at)}.`
    }[c.state] || '';
  }
  saveShape() {
    const c = this.g.cloud;
    return `${c.state === 'none'}|${!!c.clash}|${c.s.on}|${c.code}`;
  }
  renderSave() {
    const g = this.g;
    const c = g.cloud;
    this.saveKey = this.saveShape();
    const typed = ($('#cloudcode') || {}).value || '';
    const code = showCode(c.code);
    const found = g.pendingCode;
    const pick = g.pendingSave;
    const server = c.state === 'none' ? '' : `
      <div class="srow"><span>Хранить прогресс на сервере<small id="cloudNote">${c.s.on ? 'прогресс откроется на любом устройстве по коду' : 'выключено'}</small></span><span class="seg"><button class="${c.s.on ? 'on' : ''}" data-a="cloudtog" data-v="1">Да</button><button class="${c.s.on ? '' : 'on'}" data-a="cloudtog" data-v="0">Нет</button></span></div>
      ${c.clash ? `<div class="terr" style="margin:.6em 0">Сохранения разошлись: на сервере — ${esc(c.clash.sum.name)}, уровень ${c.clash.sum.lvl} (${agoText(c.clash.at)}). <div style="display:flex;gap:.5em;margin-top:.5em"><button class="btn sm" data-a="cloudserver">Взять с сервера</button><button class="btn sm" data-a="cloudmine">Оставить с этого устройства</button></div></div>` : ''}
      ${c.s.on ? `<div class="srow"><span>Код сохранения<small>запишите и никому не показывайте: с ним прогресс откроется где угодно</small></span><b class="val" style="letter-spacing:.08em">${this.codeShown ? code : code.slice(0, 4) + '-••••-••••-' + code.slice(-4)}</b><button class="btn sm" data-a="cloudshow">${this.codeShown ? 'Скрыть' : 'Показать'}</button><button class="btn sm" data-a="cloudcopy">Копировать</button></div>` : ''}
      <div class="srow"><span>Код с другого устройства</span><input class="tx" id="cloudcode" maxlength="24" placeholder="XXXX-XXXX-XXXX-XXXX" style="font-size:1.1em;width:15em" autocomplete="off" spellcheck="false" value="${esc(found ? showCode(found.code) : typed)}"><button class="btn sm ${found ? 'warn' : ''}" data-a="cloudlink" ${found ? 'data-sure="1"' : ''}>${found ? `Заменить прогресс: ${esc(found.sum.name)}, ур. ${found.sum.lvl}?` : 'Загрузить'}</button></div>`;
    this.frame('Сохранение', `<p class="tnote" id="saveLine" style="margin:0 0 .6em">${esc(this.saveLine())}</p>${server}
      <div class="srow"><span>Файл сохранения<small>запасная копия прогресса одним файлом</small></span><button class="btn sm" data-a="savefile">Скачать</button><button class="btn sm ${pick ? 'warn' : ''}" data-a="loadfile" ${pick ? 'data-sure="1"' : ''}>${pick ? `Заменить прогресс: ${esc(pick.name || 'Охотник')}, ур. ${pick.lvl}?` : 'Загрузить'}</button></div>
      <div class="srow"><span>Начать заново<small>стереть монеты, снаряжение и журнал</small></span><button class="btn sm warn" data-a="reset">Стереть прогресс</button></div>
      <input type="file" id="savein" accept=".json,application/json" hidden>`, { cls: 'mid', foot: '<button class="btn pri sm" data-a="open" data-p="settings">Готово</button>' });
    $('#savein').addEventListener('change', (e) => {
      const f = e.target.files && e.target.files[0];
      if (f) g.loadFromFile(f);
    });
  }
  renderHelp() {
    const first = this.popts && this.popts.first;
    const k = (key, text) => `<kbd>${key}</kbd><span>${text}</span>`;
    const W = LOC.id === 'taiga';
    // клавиши в тексте — под устройство: на телефоне вместо них названия кнопок на экране
    const T = this.g.input.touch.on;
    const pad = this.g.input.device === 'pad';
    const G = (a) => this.g.glyph(a);
    this.frame(first ? (W ? 'Добро пожаловать в зимовье' : 'Добро пожаловать на кордон') : 'Как играть', `<div class="help">
      <h3>Охота — это терпение</h3>
      <ol><li>${W ? 'Идите по зимнику к <b>ернику</b> и <b>солонцу</b> и читайте <b>следы</b> на снегу' : 'Идите по тропе к <b>Маральей пади</b> и ищите <b>следы</b>'}: у следа ${T ? 'держите подсказку «Осмотреть след»' : `удерживайте ${G('use')}`} — узнаете, кто прошёл, давно ли и куда.</li>
      <li>Заметив зверя, возьмите <b>бинокль</b> (${T ? 'касание по поясу внизу' : G('bino')}): подержите его на звере — узнаете вид; ${T ? '«Отметить»' : G('mark')} — отметить для отряда.</li>
      <li>Зверь <b>слышит шаги, видит движение и чует запах по ветру</b>. Идите крадучись (${T ? 'кнопка «Красться»' : G('crouch')}), заходите так, чтобы ветер дул от зверя к вам (стрелка «ветер» под картой).</li>
      ${W ? `<li>На <b>лабазе</b> у солонца (${T ? 'подсказка у лестницы' : `${G('use')} у лестницы`}) вас не учуют и не увидят: лоси и косули выходят к соли на заре и в сумерках.</li>` : `<li><b>Манок</b> (${T ? 'касание по поясу' : G('call')}) подзывает быков: марал отзовётся рёвом и выйдет на голос.</li>`}
      <li>Цельтесь (${T ? 'кнопка «Прицел»' : pad ? G('aim') : '<b>правая кнопка</b>'}) <b>по лопатке или в шею</b> — это чистый выстрел. ${T ? '«Дыхание»' : G('breath')} — задержать дыхание. На дальних дистанциях берите выше.</li>
      <li>Заберите трофей (${T ? 'подсказка у туши' : `${G('use')} у туши`}) и несите <b>егерю ${W ? 'в зимовье' : 'на кордон'}</b>: за монеты там покупают карабины, оптику, манки и рюкзаки.</li></ol>
      ${this.controlsHelp(k)}
      <h3>Отряд</h3>
      <p>В меню привала (${T ? 'кнопка ☰' : G('menu')}) выберите роль. <b>Загонщики</b> заходят за зверя и стучат (${T ? 'кнопка «Стук»' : G('drive')}): звери в восьмидесяти метрах уходят прочь — на <b>стрелков на номерах</b>, которые стоят не шевелясь (так зверь замечает их позже). Зверь, добытый из загона, засчитывается и загонщику — четверть цены и треть опыта. Когда в долине двое и больше, егерь даёт <b>общий заказ</b> с часами: награда каждому, кто в долине. Лучшие трофеи попадают в <b>рекорды долины</b> — они на доске у прилавка и в журнале.</p>
      <h3>Погода</h3>
      <p>Погода меняется сама. <b>Дождь</b> глушит шаги, но и видно хуже; в <b>тумане</b> зверь подпускает ближе; под тучами выходит охотнее. <b>Снег</b> глушит лес и шаги, а свежие следы на нём видны издалека — зато снегопад заметает старые.</p>
      ${W ? `<h3>Лёд</h3>
      <p>Студёная и Ледяное озеро скованы льдом — лёд держит и охотника, и зверя, по нему ходят напрямик. Не замерзает только <b>Тёплый ключ</b> у истока: там полынья, к ней звери ходят на водопой.</p>` : `<h3>Река</h3>
      <p>Рябинку можно перейти вброд в любом месте — по пояс, медленно и с плеском: зверь слышит издалека. Тише и быстрее — по мосту или через <b>Каменный брод</b>, где вода по щиколотку; там же переходит реку стадо. В озеро и в омут под водопадом зайти можно только по пояс.</p>`}
      <h3>Звери ${W ? 'пади' : 'долины'}</h3>
      ${W ? `<p><b>Лоси</b> на заре и в сумерках кормятся на ернике и ходят на солонец, днём лежат в ельнике. Видят плохо, но слышат и чуют лучше всех — раненый лось может развернуться и броситься. <b>Рысь</b> днём лежит у Каменных столбов, в сумерках уходит в гарь за зайцами — увидеть её уже удача. Беляк зимой белый, волчья стая днём лежит в Волчьей балке, кабаны роют снег у Тёплого ключа. В <b>метель</b> зверь не слышит шагов — но и вы его не увидите.</p>` : `<p>Маралы и маралухи пасутся в пади на заре и под вечер, днём уходят в лес и к водопою у брода. Косули держатся опушек, лиса мышкует в лугах, волки выходят в сумерках — раненый волк может броситься. Заяц лежит в траве до последнего, глухарь на заре токует в бору — подходите, пока он «точит». На гону быки перекликаются и сходятся рогами: в схватке они почти не слышат. <b>Медведь</b> кормится в Северо-восточном бору и чует лучше всех — раненый или застигнутый вплотную бросается; <b>кабаны</b> ночью роют луг у Северного бора, раненый кабан тоже бросается. <b>Царь-марал</b> появляется только на рассвете и на закате.</p>`}</div>`, {
      cls: 'mid', foot: `<button class="btn pri" data-a="${first ? 'close' : 'back'}">${first ? 'В долину' : 'Понятно'}</button>`
    });
  }
  /** Управление в справке: клавиатура, геймпад и телефон — первым то, чем играют сейчас. */
  controlsHelp(k) {
    const g = this.g;
    const kind = g.input.pad.kind;
    const pk = (actions, text) => `<span class="pk">${actions.map((a) => glyphHtml(a, 'pad', kind)).join('')}</span><span>${text}</span>`;
    const kb = `<h3>Клавиатура и мышь</h3>
      <div class="keys">${k('W A S D', 'идти')}${k('Shift', 'бежать · в прицеле — задержать дыхание')}${k('C', 'красться')}${k('Пробел', 'прыжок')}
      ${k('1 2 3', 'карабин, бинокль, манок')}${k('G', 'колесо выбора (удерживать)')}${k('ЛКМ', 'выстрел · трубить в манок')}${k('ПКМ', 'прицел · бинокль к глазам')}
      ${k('R', 'перезарядить')}${k('E', 'осмотреть след, забрать трофей, егерь, вышка')}${k('Q', 'отметка для отряда')}${k('H', 'стучать и гнать зверя (загон)')}${k('Tab', 'карта долины')}
      ${k('I', 'рюкзак')}${k('J', 'журнал')}${k('Enter', 'чат')}${k('V', 'голос')}${k('Esc', 'привал (меню)')}${k('F3', 'счётчик кадров')}</div>`;
    const pad = `<h3>Геймпад</h3>
      <div class="keys">${k('Левый стик', 'идти · нажать — бежать, в прицеле — задержать дыхание')}${k('Правый стик', 'смотреть')}${pk(['aim'], 'прицел · бинокль к глазам')}${pk(['fire'], 'выстрел · трубить в манок')}
      ${pk(['use'], 'след, трофей, егерь, вышка (держать) · прыжок')}${pk(['reload'], 'перезарядить')}${pk(['crouch'], 'красться')}${pk(['mark'], 'отметка для отряда')}${pk(['drive'], 'стук загонщика')}
      ${pk(['wheel'], 'колесо выбора (держать)')}${pk(['rifle', 'bino', 'call'], 'карабин, бинокль, манок')}${pk(['bag'], 'рюкзак')}${pk(['journal'], 'журнал')}${pk(['map'], 'карта')}${pk(['menu'], 'привал')}</div>
      <p>В меню крестовина водит рамку по кнопкам, ${glyphHtml('ok', 'pad', kind)} — выбрать, ${glyphHtml('back', 'pad', kind)} — назад, плечи — вкладки.</p>`;
    const touch = `<h3>Телефон</h3>
      <p>Играйте, положив телефон на бок. Слева — стик: где коснётесь, там он и встанет; отведите палец за край круга — побежите. Справа ведите пальцем по экрану — смотреть. У большого пальца: <b>огонь</b>, <b>прицел</b> (у бинокля — «Бинокль», в бинокль огонь становится «Отметить»), <b>зарядить</b>, <b>дыхание</b> (в прицеле), <b>красться</b>, <b>прыжок</b>, <b>метка</b>, у загонщика — <b>стук</b>. Снаряжение — касанием по поясу внизу, большая карта — по мини-карте, привал — кнопка ☰. Подсказка «Осмотреть след» или «Забрать трофей» сама стала кнопкой: коснитесь её или держите.</p>`;
    const dev = g.input.touch.on ? 'touch' : g.input.device;
    return dev === 'touch' ? touch + kb + pad : dev === 'pad' ? pad + kb + touch : kb + pad + touch;
  }
  /** Карта долины: места, тропы, отряд, отметки. Щелчок по карте — отметка «сюда». */
  renderMap() {
    const g = this.g;
    const squad = g.roster().map((r) => `<div class="sq ${r.hp < 35 ? 'low' : ''}"><span class="av" style="color:${markColor(r.slot)}">${I.person}</span><span class="nm">${esc(r.name)}</span><span class="hp"><i style="width:${clamp(r.hp, 0, 100)}%"></i></span></div>`).join('');
    const note = LOC.id === 'taiga' ? 'Лоси — на ернике и у солонца на заре и в сумерках, днём лежат в ельнике. С лабаза солонец как на ладони.' : 'Маралы — в пади на заре и под вечер, днём у брода и в лесу. С вышки долина как на ладони.';
    const dev = g.input.touch.on ? 'touch' : g.input.device;
    const keys = dev === 'touch' ? '<span>Коснитесь карты — отметка «сюда»</span>' : dev === 'pad' ? `<span>${g.glyph('back')} Закрыть</span>` : '<span><kbd>ЛКМ</kbd> Отметка «сюда»</span><span><kbd>Tab</kbd> Закрыть</span>';
    this.frame(esc(LOC.name), `<div class="mapwrap"><div class="mapside">${squad}<div class="tnote" style="margin-top:.6em">${note}</div></div><div class="bigmap" data-a="mapclick"><canvas id="bigmap" width="1160" height="1080"></canvas></div></div>`, {
      foot: `<span class="mapkeys">${keys}</span><span class="sp"></span>`
    });
    this.drawBigMap();
  }
  drawBigMap() {
    const cv = $('#bigmap');
    if (!cv) return;
    const g = this.g;
    const c = cv.getContext('2d');
    const W = cv.width, H = cv.height;
    const V = MAP_VIEW;
    const base = this.mapBase;
    c.fillStyle = '#35603c';
    c.fillRect(0, 0, W, H);
    if (base) {
      c.imageSmoothingQuality = 'high';
      c.drawImage(base, 0, 0, W, H);
    }
    const P = (x, z) => [((x - V.x0) / (V.x1 - V.x0)) * W, ((z - V.z0) / (V.z1 - V.z0)) * H];
    // названия мест
    c.textAlign = 'center';
    c.lineJoin = 'round';
    for (const pl of PLACES) {
      const [x, y] = P(pl.x, pl.z);
      c.font = '600 27px Oswald, sans-serif';
      c.lineWidth = 6;
      c.strokeStyle = 'rgba(12,34,28,.85)';
      c.strokeText(pl.name.toUpperCase(), x, y - 16);
      c.fillStyle = '#f3eccf';
      c.fillText(pl.name.toUpperCase(), x, y - 16);
    }
    const dot = (x, z, color, r = 11) => {
      const [px, py] = P(x, z);
      c.beginPath();
      c.arc(px, py, r, 0, 7);
      c.fillStyle = color;
      c.fill();
      c.lineWidth = 4;
      c.strokeStyle = '#102c25';
      c.stroke();
    };
    for (const q of g.hunt.pings) dot(q.x, q.z, q.kind === 'trophy' ? '#ffcf4a' : '#ff8a2a', 10);
    for (const p of g.players.values()) if (p.st) dot(p.st[0], p.st[2], markColor(p.slot), 12);
    // сам охотник
    const pl = g.player;
    const [mx, my] = P(pl.x, pl.z);
    c.save();
    c.translate(mx, my);
    c.rotate(-pl.yaw);
    c.beginPath();
    c.moveTo(0, -20);
    c.lineTo(14, 15);
    c.lineTo(0, 8);
    c.lineTo(-14, 15);
    c.closePath();
    c.fillStyle = markColor(g.me.slot);
    c.fill();
    c.lineWidth = 4.5;
    c.strokeStyle = '#102c25';
    c.stroke();
    c.restore();
  }

  // ───── нажатия ─────
  onClick(e) {
    const t = e.target.closest('[data-a]');
    if (!t) return;
    const g = this.g;
    const a = t.dataset.a;
    const p = g.profile;
    const name = () => {
      const v = (($('#name') || {}).value || '').trim();
      if (v) g.setName(v);
      return p.name;
    };
    const needName = () => {
      if (name()) return true;
      this.toast('Сначала назовитесь — имя увидят друзья', 'bad');
      const inp = $('#name');
      if (inp) inp.focus();
      return false;
    };
    g.audio.start();
    switch (a) {
      case 'solo': if (needName()) g.startSolo(); break;
      case 'create': if (needName()) g.createRoom(); break;
      case 'join': {
        const code = (($('#code') || {}).value || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
        if (code.length !== 4) return this.toast('В коде отряда четыре знака', 'bad');
        if (needName()) g.joinRoom(code);
        break;
      }
      case 'hero': name(); g.setHero(t.dataset.id); break;
      case 'loc': name(); g.goLoc(t.dataset.id); break;
      case 'open': name(); this.openPanel(t.dataset.p, { from: this.panel }); break;
      case 'close': this.closePanel(); break;
      case 'chatopen': this.closePanel(); this.chat(true); break;
      case 'back': if (g.state === 'world' && this.popts && this.popts.from === 'pause') this.openPanel('pause'); else this.closePanel(); break;
      case 'leave': this.panel = null; g.leaveRoom(); break;
      case 'copy': g.copyLink(); break;
      case 'role': g.setRole(t.dataset.p || ''); this.rerender(); break;
      case 'voice': g.toggleVoice(); break;
      case 'trade': this.trade = t.dataset.p; g.audio.ui(); this.rerender(); break;
      case 'cat': this.shop.cat = t.dataset.p; this.shop.id = null; g.audio.ui(); this.rerender(); break;
      case 'item': this.shop.id = t.dataset.id; g.audio.ui(); this.rerender(); break;
      case 'jtab': this.jtab = t.dataset.p; if (this.jtab === 'records') g.records(); g.audio.ui(); this.rerender(); break;
      case 'buy': g.buy(t.dataset.id); break;
      case 'equip': g.equip(t.dataset.id); break;
      case 'sell': g.sell(Number(t.dataset.i)); break;
      case 'set': {
        const k = t.dataset.k;
        const v = t.dataset.v;
        settings[k] = v === 'true' ? true : v === 'false' ? false : v;
        saveSettings();
        g.applySettings();
        g.audio.ui();
        this.rerender();
        break;
      }
      case 'mapclick': {
        const cv = $('#bigmap');
        const r = cv.getBoundingClientRect();
        const V = MAP_VIEW;
        const x = V.x0 + ((e.clientX - r.left) / r.width) * (V.x1 - V.x0);
        const z = V.z0 + ((e.clientY - r.top) / r.height) * (V.z1 - V.z0);
        g.hunt.ping({ x, z, text: 'Сюда', kind: 'here', sec: 60 });
        this.drawBigMap();
        break;
      }
      case 'savefile': g.saveToFile(); break;
      case 'loadfile': if (t.dataset.sure) g.applySave(); else $('#savein').click(); break;
      case 'reset': if (t.dataset.sure) g.resetProgress(); else { t.dataset.sure = '1'; t.textContent = 'Точно стереть? Нажмите ещё раз'; } break;
      case 'cloudtog': g.cloud.setOn(t.dataset.v === '1').then(() => this.panel === 'save' && this.renderSave()); break;
      case 'cloudshow': this.codeShown = !this.codeShown; this.renderSave(); break;
      case 'cloudcopy': navigator.clipboard && navigator.clipboard.writeText(showCode(g.cloud.code)).then(() => this.toast('Код сохранения скопирован', 'good')); break;
      case 'cloudlink': if (t.dataset.sure) g.cloudAdopt(); else g.cloudLookup(($('#cloudcode') || {}).value || ''); break;
      case 'cloudserver': g.cloud.keepServer(); break;
      case 'cloudmine': g.cloud.keepMine(); break;
      default: break;
    }
  }
  onInput(e) {
    const t = e.target;
    if (t.type === 'range' && t.dataset.k) {
      const k = t.dataset.k;
      settings[k] = Number(t.value);
      saveSettings();
      this.g.applySettings();
      const v = $('#v-' + k);
      if (v) v.textContent = k === 'fov' ? Math.round(settings[k]) + '°' : k === 'sens' ? Number(settings[k]).toFixed(2) : Math.round(settings[k] * 100) + '%';
    } else if (t.id === 'name') this.g.setName(t.value.trim());
    else if (t.id === 'code') t.value = t.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
  }
  /** Enter / E на открытой панели: главное действие. */
  doAction() {
    const b = this.screen.querySelector('.btn.pri:not([disabled])');
    if (b) b.click();
  }
}
export { CHAIN, CORDON, TOWER, TRAILS, antlerPoints, $$ };
