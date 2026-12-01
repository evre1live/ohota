// Подписи кнопок под устройство, которым играют: клавиатура с мышью, геймпад (Xbox или PlayStation), сенсорный экран.
// Чистая логика без страницы — её проверяет npm test (test/glyphs.test.js).

/** Действия игры и их клавиши. */
export const KB = {
  fire: 'ЛКМ', aim: 'ПКМ', breath: 'Shift', run: 'Shift', reload: 'R', use: 'E', mark: 'Q', crouch: 'C', jump: 'Пробел',
  wheel: 'G', map: 'Tab', drive: 'H', menu: 'Esc', bag: 'I', journal: 'J', rifle: '1', bino: '2', call: '3', back: 'Esc', ok: 'Enter'
};
// Стандартная раскладка геймпада (Gamepad API): 0 A, 1 B, 2 X, 3 Y, 4 LB, 5 RB, 6 LT, 7 RT, 8 View, 9 Menu, 10 L3, 11 R3,
// 12–15 — крестовина вверх, вниз, влево, вправо. У PlayStation те же номера: ✕ ○ □ △, L1 R1, L2 R2, Create, Options.
export const PAD_BTN = {
  fire: 7, aim: 6, breath: 10, run: 10, reload: 2, use: 0, jump: 0, mark: 4, crouch: 1, wheel: 5, map: 8, drive: 3, menu: 9,
  bag: 14, journal: 11, rifle: 12, bino: 15, call: 13, back: 1, ok: 0
};
const XBOX = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'L3', 'R3', '▲', '▼', '◀', '▶'];
const PS = ['✕', '○', '□', '△', 'L1', 'R1', 'L2', 'R2', 'Create', 'Options', 'L3', 'R3', '▲', '▼', '◀', '▶'];
// цвет лицевых кнопок: у Xbox — по буквам, у PlayStation — по значкам
const XBOX_CLS = ['ga', 'gb', 'gx', 'gy'];
const PS_CLS = ['pcross', 'pcircle', 'psquare', 'ptri'];

/** Чей геймпад по его имени в Gamepad API: 'ps' — Sony (DualShock, DualSense), иначе 'xbox'. */
export function padKind(id = '') {
  // у Sony код производителя 054c (DualShock 4 в Chrome называется просто «Wireless Controller»)
  return !/xbox|045e/i.test(id) && /054c|dualsense|dualshock|playstation|\bps[345]\b/i.test(id) ? 'ps' : 'xbox';
}
/** Подпись кнопки геймпада по её номеру. */
export function padLabel(i, kind = 'xbox') {
  return (kind === 'ps' ? PS : XBOX)[i] || '?';
}
/**
 * Значок действия: { t — текст, c — класс оформления } для клавиатуры (dev 'kb') или геймпада ('pad').
 * Сенсорному экрану клавиши не нужны — там кнопки на экране; для него — null.
 */
export function glyphOf(action, dev = 'kb', kind = 'xbox') {
  if (dev === 'touch') return null;
  if (dev === 'pad') {
    const i = PAD_BTN[action];
    if (i == null) return null;
    const face = i <= 3 ? (kind === 'ps' ? PS_CLS : XBOX_CLS)[i] : i === 6 || i === 7 ? 'gtrig' : i === 4 || i === 5 ? 'gsh' : i >= 12 ? 'gdp' : 'gsys';
    return { t: padLabel(i, kind), c: 'gp ' + face };
  }
  const t = KB[action];
  return t ? { t, c: '' } : null;
}
/** Разметка значка: <kbd> с классом геймпада или пустая строка. */
export function glyphHtml(action, dev = 'kb', kind = 'xbox') {
  const g = glyphOf(action, dev, kind);
  return g ? `<kbd${g.c ? ` class="${g.c}"` : ''}>${g.t}</kbd>` : '';
}
