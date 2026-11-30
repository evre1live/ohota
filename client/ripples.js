// Живая рябь: круги на воде от поплавка, всплесков, лодки и дождя — настоящие волны, а не наклейки.
//
// Вокруг игрока лежит квадрат воды SPAN × SPAN метров; его высота хранится в маленькой текстуре и каждый шаг
// пересчитывается по волновому уравнению: всплеск вдавливает воду, от него расходятся и гаснут кольца, встречаются
// и проходят друг сквозь друга. Вода (water.js) читает из этой текстуры уклон — и отражение, блики и цвет на кругах
// ломаются так же, как на остальной ряби.
// Поле привязано к миру, а не к камере: когда игрок уходит, оно переезжает за ним на целое число точек и сдвигает
// уже бегущие волны.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

export const RIPPLE_SPAN = 56; // метров по стороне
const MAX = 12; // всплесков за один шаг
const STEP_DT = 1 / 60;
const SNAP = 16; // поле переезжает шагами в столько точек

const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
// r — высота сейчас, g — высота шаг назад
const STEP = /* glsl */ `
precision highp float;
uniform sampler2D tPrev;
uniform vec2 uTexel, uShift;
uniform vec4 uDrop[${MAX}];
uniform int uDrops;
uniform float uSpeed, uDamp;
varying vec2 vUv;
void main() {
  vec2 uv = vUv + uShift;
  vec2 s = texture2D(tPrev, uv).rg;
  float l = texture2D(tPrev, uv - vec2(uTexel.x, 0.0)).r;
  float r = texture2D(tPrev, uv + vec2(uTexel.x, 0.0)).r;
  float d = texture2D(tPrev, uv - vec2(0.0, uTexel.y)).r;
  float u = texture2D(tPrev, uv + vec2(0.0, uTexel.y)).r;
  // волновое уравнение: вода тянется к среднему соседей и помнит, куда шла; uDamp понемногу гасит волну
  float h = (2.0 * s.r - s.g + uSpeed * (l + r + d + u - 4.0 * s.r)) * uDamp;
  // после переезда поля за его прежним краем волн ещё не было
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) { h = 0.0; s.r = 0.0; }
  // у края поле глушит волну: иначе она отражалась бы от невидимой стенки
  vec2 e = min(vUv, 1.0 - vUv);
  float edge = smoothstep(0.0, 0.07, min(e.x, e.y));
  h *= edge;
  for (int i = 0; i < ${MAX}; i++) {
    if (i >= uDrops) break;
    vec4 q = uDrop[i];
    float k = distance(vUv, q.xy) / q.z;
    if (k < 1.0) h -= q.w * (0.5 + 0.5 * cos(k * 3.14159265)) * edge;
  }
  gl_FragColor = vec4(clamp(h, -0.5, 0.5), s.r * edge, 0.0, 1.0);
}`;

export class Ripples {
  /** renderer — тот же, что рисует игру; size — точек по стороне (256 — 22 см на точку). */
  constructor(renderer, size = 256) {
    this.r = renderer;
    this.n = size;
    // буферу нужна половинная точность: без неё волна «квантуется» и не гаснет до нуля
    this.ok = renderer.capabilities.isWebGL2 !== false && (renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float'));
    this.uniforms = { uRip: { value: null }, uRipO: { value: new THREE.Vector4(0, 0, 1 / RIPPLE_SPAN, 1 / size) }, uRipK: { value: 0 } };
    this.power = 1; // общая сила ряби (игра может приглушить)
    this.queue = [];
    this.acc = 0;
    this.cx = 0; // середина поля в мире
    this.cz = 0;
    this.shift = new THREE.Vector2();
    if (!this.ok) return;
    const opt = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping };
    this.a = new THREE.WebGLRenderTarget(size, size, opt);
    this.b = new THREE.WebGLRenderTarget(size, size, opt);
    this.drops = Array.from({ length: MAX }, () => new THREE.Vector4());
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: STEP, depthTest: false, depthWrite: false,
      uniforms: {
        tPrev: { value: null }, uTexel: { value: new THREE.Vector2(1 / size, 1 / size) }, uShift: { value: new THREE.Vector2() },
        uDrop: { value: this.drops }, uDrops: { value: 0 },
        // скорость круга — около 1,7 м/с при шаге 1/60 с; через три секунды от него остаётся половина
        uSpeed: { value: 0.016 * (size / 256) * (size / 256) }, uDamp: { value: 0.9962 }
      }
    });
    this.quad = new FullScreenQuad(this.mat);
    this.uniforms.uRip.value = this.a.texture;
    this.uniforms.uRipK.value = 1;
    this.fresh = true;
  }
  /** Отдать поле воде: water — её униформы (в них уже есть uRip, uRipO, uRipK — см. water.js). */
  bind(water) {
    const u = this.uniforms;
    this.uniforms = { uRip: water.uRip, uRipO: water.uRipO, uRipK: water.uRipK };
    this.uniforms.uRip.value = u.uRip.value;
    this.uniforms.uRipO.value.copy(u.uRipO.value);
    this.uniforms.uRipK.value = this.ok ? 1 : 0;
    return this;
  }
  /** Всплеск в точке (x, z): radius — радиус вмятины в метрах, power — её глубина в метрах (у поплавка — миллиметры). */
  drop(x, z, radius = 0.35, power = 0.03) {
    if (!this.ok || this.queue.length > 64) return;
    this.queue.push(x, z, radius, power);
  }
  /** Шаг поля. (camX, camZ) — где игрок: поле держится вокруг него. Вызывать раз в кадр до отрисовки сцены. */
  update(dt, camX, camZ) {
    if (!this.ok) return;
    const r = this.r;
    const cell = RIPPLE_SPAN / this.n;
    // переезд: целое число точек, шагами по SNAP — тогда бегущие волны сдвигаются без размытия
    const snap = cell * SNAP;
    const nx = Math.round(camX / snap) * snap;
    const nz = Math.round(camZ / snap) * snap;
    if (this.fresh) {
      this.cx = nx;
      this.cz = nz;
      this.fresh = false;
    }
    if (nx !== this.cx || nz !== this.cz) {
      this.shift.set((nx - this.cx) / RIPPLE_SPAN, (nz - this.cz) / RIPPLE_SPAN);
      this.cx = nx;
      this.cz = nz;
    }
    this.acc = Math.min(this.acc + dt, STEP_DT * 3);
    if (this.acc < STEP_DT) return;
    const keepT = r.getRenderTarget();
    const keepAuto = r.autoClear;
    r.autoClear = false;
    const U = this.mat.uniforms;
    const x0 = this.cx - RIPPLE_SPAN / 2;
    const z0 = this.cz - RIPPLE_SPAN / 2;
    while (this.acc >= STEP_DT) {
      this.acc -= STEP_DT;
      // всплески — в первый шаг кадра
      let n = 0;
      while (this.queue.length && n < MAX) {
        const [x, z, rad, pow] = this.queue.splice(0, 4);
        const u = (x - x0) / RIPPLE_SPAN;
        const v = (z - z0) / RIPPLE_SPAN;
        if (u < 0.02 || u > 0.98 || v < 0.02 || v > 0.98) continue;
        this.drops[n++].set(u, v, Math.max(rad, cell * 1.6) / RIPPLE_SPAN, pow);
      }
      U.uDrops.value = n;
      U.uShift.value.copy(this.shift);
      this.shift.set(0, 0);
      U.tPrev.value = this.a.texture;
      r.setRenderTarget(this.b);
      this.quad.render(r);
      const t = this.a;
      this.a = this.b;
      this.b = t;
    }
    this.queue.length = 0; // что не вошло в поле — пропало
    r.setRenderTarget(keepT);
    r.autoClear = keepAuto;
    this.uniforms.uRip.value = this.a.texture;
    this.uniforms.uRipO.value.set(x0, z0, 1 / RIPPLE_SPAN, 1 / this.n);
  }
  dispose() {
    if (!this.ok) return;
    this.a.dispose();
    this.b.dispose();
    this.mat.dispose();
    this.quad.dispose();
  }
}
