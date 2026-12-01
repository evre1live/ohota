// Геймпад в меню: крестовина и левый стик водят рамку по кнопкам, A — нажать, B — назад, LB/RB и LT/RT — вкладки.
// Работает на главном экране и в любой панели; рамка видна, только пока играют геймпадом.
import { $, $$ } from './util.js';

const SEL = 'button, [data-a], input, select';

const visible = (el) => {
  if (el.disabled || el.closest('.hidden')) return false;
  const r = el.getBoundingClientRect();
  if (r.width < 3 || r.height < 3) return false;
  const s = getComputedStyle(el);
  return s.visibility !== 'hidden' && s.display !== 'none' && s.pointerEvents !== 'none';
};
// по чему узнать ту же кнопку после того, как панель перерисовалась
const keyOf = (el) => [el.id, el.dataset.a, el.dataset.id, el.dataset.p, el.dataset.k, el.dataset.v, el.textContent.trim().slice(0, 24)].join('|');

export class PadNav {
  constructor() {
    this.cur = null;
    this.curKey = '';
    this.on = false; // рамка показана
  }
  /** Что можно выбрать сейчас: кнопки открытой панели, а без неё — главного экрана. */
  items() {
    const scope = $('#screen .panel') || $('#screen .title') || $('#screen');
    if (!scope) return [];
    return $$(SEL, scope).filter(visible);
  }
  /** Показать или спрятать рамку (играют не геймпадом — прячем). */
  show(on) {
    if (on === this.on) return;
    this.on = on;
    if (!on && this.cur) this.cur.classList.remove('padf');
    if (on) this.restore();
  }
  focus(el) {
    if (this.cur && this.cur !== el) this.cur.classList.remove('padf');
    this.cur = el;
    if (!el) return;
    this.curKey = keyOf(el);
    el.classList.add('padf');
    // поле ввода и ползунок получают настоящий фокус (ввод с экранной клавиатуры приставки, стрелки ползунка)
    if (el.tagName === 'INPUT' || el.tagName === 'SELECT') el.focus({ preventScroll: true });
    else if (document.activeElement && document.activeElement !== document.body && document.activeElement.tagName === 'INPUT') document.activeElement.blur();
    el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  /** Панель перерисовалась — вернуть рамку на ту же кнопку, а нет её — на главную. */
  restore() {
    if (!this.on) return;
    // другая панель (или главный экран) — «та же кнопка» из прошлой не в счёт: начинаем с главной
    const h = $('#screen .panel h2');
    const sid = h ? h.textContent : $('#screen .title') ? 'title' : '';
    if (sid !== this.sid) {
      this.sid = sid;
      this.curKey = '';
      if (this.cur) this.cur.classList.remove('padf');
      this.cur = null;
    }
    if (this.cur && this.cur.isConnected && visible(this.cur)) return this.cur.classList.add('padf');
    const items = this.items();
    if (!items.length) return (this.cur = null);
    const same = items.find((el) => keyOf(el) === this.curKey);
    this.focus(same || this.first(items));
  }
  first(items) {
    return items.find((el) => el.classList.contains('pri')) || items.find((el) => el.classList.contains('on') && !el.closest('.tabs, .seg')) || items[0];
  }
  /** Сдвинуть рамку: dir — 'up' | 'down' | 'left' | 'right'. */
  move(dir) {
    const items = this.items();
    if (!items.length) return;
    const cur = this.cur && this.cur.isConnected && items.includes(this.cur) ? this.cur : null;
    if (!cur) return this.focus(this.first(items));
    if (cur.type === 'range' && (dir === 'left' || dir === 'right')) return this.nudge(cur, dir === 'right' ? 1 : -1);
    const a = cur.getBoundingClientRect();
    const ax = a.left + a.width / 2, ay = a.top + a.height / 2;
    const side = dir === 'left' || dir === 'right';
    // Сначала — то, что целиком лежит в ту сторону (как пространственная навигация браузеров): ближний край,
    // зазор поперёк и смещение середин. Ничего нет (кнопка во всю ширину строки) — ищем по серединам.
    let best = null, bs = Infinity;
    for (const el of items) {
      if (el === cur) continue;
      const r = el.getBoundingClientRect();
      const along = dir === 'left' ? a.left - r.right : dir === 'right' ? r.left - a.right : dir === 'up' ? a.top - r.bottom : r.top - a.bottom;
      if (along < -2) continue;
      const across = side ? Math.max(0, r.top - a.bottom, a.top - r.bottom) : Math.max(0, r.left - a.right, a.left - r.right);
      const off = side ? Math.abs(r.top + r.height / 2 - ay) : Math.abs(r.left + r.width / 2 - ax);
      const sc = Math.max(0, along) + across * 3 + off * 0.3;
      if (sc < bs) {
        bs = sc;
        best = el;
      }
    }
    if (!best) {
      for (const el of items) {
        if (el === cur) continue;
        const r = el.getBoundingClientRect();
        const dx = r.left + r.width / 2 - ax, dy = r.top + r.height / 2 - ay;
        const along = dir === 'right' ? dx : dir === 'left' ? -dx : dir === 'down' ? dy : -dy;
        if (along < 4) continue;
        const sc = along + (side ? Math.abs(dy) : Math.abs(dx)) * 2.4;
        if (sc < bs) {
          bs = sc;
          best = el;
        }
      }
    }
    if (best) this.focus(best);
  }
  nudge(el, d) {
    const st = +el.step || 1;
    const v = Math.min(+el.max, Math.max(+el.min, +el.value + d * st * Math.max(1, Math.round((+el.max - +el.min) / st / 20))));
    if (v === +el.value) return;
    el.value = String(v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }
  /** A: нажать выбранное. */
  ok() {
    const el = this.cur && this.cur.isConnected ? this.cur : null;
    if (!el) return this.restore();
    if (el.tagName === 'INPUT' && el.type !== 'range') return el.focus();
    el.click();
    // нажатие часто перерисовывает панель: рамку вернём на ту же кнопку
    requestAnimationFrame(() => this.restore());
  }
  /** Вкладки: d = ±1; first — верхний ряд вкладок (LT/RT), иначе ряд с рамкой или нижний (LB/RB). */
  tab(d, first = false) {
    const scope = $('#screen .panel');
    if (!scope) return;
    const rows = $$('.tabs', scope).filter(visible);
    if (!rows.length) return;
    const row = first ? rows[0] : (this.cur && rows.find((r) => r.contains(this.cur))) || rows[rows.length - 1];
    const tabs = $$('.tab', row).filter(visible);
    const at = tabs.findIndex((t) => t.classList.contains('on'));
    const next = tabs[(Math.max(0, at) + d + tabs.length) % tabs.length];
    if (!next || next === tabs[at]) return;
    const wasIn = this.cur && row.contains(this.cur);
    next.click();
    requestAnimationFrame(() => {
      if (wasIn) this.curKey = keyOf(next);
      this.restore();
    });
  }
}
