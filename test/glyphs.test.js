// Подписи кнопок: клавиатура, геймпады Xbox и PlayStation, сенсорный экран.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { glyphOf, glyphHtml, padKind, padLabel, PAD_BTN, KB } from '../client/glyphs.js';

test('подписи кнопок под устройство', () => {
  assert.equal(padKind('Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)'), 'xbox');
  assert.equal(padKind('DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)'), 'ps');
  assert.equal(padKind('Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)'), 'ps');
  assert.equal(padKind(''), 'xbox');
  // выстрел — правый курок, прицел — левый, «E» — A (✕), отметка — LB (L1)
  assert.deepEqual(glyphOf('fire', 'pad', 'xbox'), { t: 'RT', c: 'gp gtrig' });
  assert.deepEqual(glyphOf('aim', 'pad', 'ps'), { t: 'L2', c: 'gp gtrig' });
  assert.equal(glyphOf('use', 'pad', 'xbox').t, 'A');
  assert.equal(glyphOf('use', 'pad', 'ps').t, '✕');
  assert.equal(glyphOf('reload', 'pad', 'ps').c, 'gp psquare');
  assert.equal(glyphOf('mark', 'pad', 'ps').t, 'L1');
  assert.equal(glyphOf('fire', 'kb').t, 'ЛКМ');
  assert.equal(glyphOf('fire', 'touch'), null);
  assert.equal(glyphHtml('reload', 'kb'), '<kbd>R</kbd>');
  assert.equal(glyphHtml('drive', 'pad', 'xbox'), '<kbd class="gp gy">Y</kbd>');
  // у каждого действия клавиатуры есть кнопка геймпада, и номера — в пределах стандартной раскладки
  for (const a of Object.keys(KB)) {
    assert.ok(PAD_BTN[a] >= 0 && PAD_BTN[a] <= 15, a);
    assert.notEqual(padLabel(PAD_BTN[a], 'ps'), '?');
  }
});
