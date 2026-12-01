// Трава и цветы вблизи: пучки травинок и луговые цветы вокруг игрока.
//
// Рисованная текстура даёт лугу рисунок, но вблизи земля всё равно плоская. Пучки добавляют объём там, где игрок
// стоит и ходит: на берегу, на острове с маяком, на дюне Пальмового острова. Места выбираются один раз (где трава,
// не тропа, не настил и не обрыв), а рисуются только ближайшие — двумя вызовами отрисовки на всё:
// один меш на пучки, один на цветы, в них подкладываются копии из ближних клеток.
import * as THREE from 'three';
import { fbm2, TAU } from './util.js';
import { groundH, deckAt, blocksAt, valleyD, MEADOW } from './terrain.js';
import { surfaceU } from './surface.js';

const CELL = 12; // размер клетки, по которым разложены места
const _c = new THREE.Color();
const FLOWERS = ['#a77bff', '#8f63f2', '#f08bd0', '#ffffff', '#ffd23f', '#b99cff'].map((h) => new THREE.Color(h));
// свечи люпина и иван-чая: высокие, видны издалека — по ним луг читается как цветущий, а не как зелёный ковёр
const SPIKES = ['#7d5cf0', '#9a6cff', '#5f6ff2', '#e06fc0', '#c95ad6', '#f3ecff'].map((h) => new THREE.Color(h));
const STRAW = new THREE.Color('#cfae62'); // выгоревшая осенняя трава
const RUST = new THREE.Color('#b8632c'); // рыжая осока
const STEP = 0.6; // шаг между пучками
const NEAR = 17; // ближе — пучок из семи травинок, дальше — из трёх (их оттуда не сосчитать, а вершин вдвое меньше)

function hash2(ix, iz, seed) {
  let h = (Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(seed, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * Пучок: травинки веером, каждая — клин из трёх треугольников; высота пучка 1. only — какие из семи травинок взять:
 * дальний пучок — три из тех же семи (шире), так что на границе ближних и дальних пучок не «перескакивает».
 */
function tuftGeometry(only = null, wide = 1) {
  const pos = [];
  const col = [];
  const tint = [];
  const BLADES = 7;
  for (let i = 0; i < BLADES; i++) {
    if (only && !only.includes(i)) continue;
    const a = (i / BLADES) * TAU + (i % 2) * 0.5;
    const lean = 0.22 + 0.5 * ((i * 0.618) % 1); // насколько травинка отклонена наружу
    const h = 0.62 + 0.38 * ((i * 0.37 + 0.2) % 1);
    const w = 0.085 * wide;
    const dx = Math.cos(a);
    const dz = Math.sin(a);
    const px = -dz;
    const pz = dx; // поперёк травинки
    const at = (t, side) => {
      const out = lean * t * t * h + 0.06;
      const ww = w * (1 - t * 0.85) * side;
      return [dx * out + px * ww, t * h, dz * out + pz * ww];
    };
    const quad = [at(0, -1), at(0, 1), at(0.55, -1), at(0.55, 1), at(1, 0)];
    const shade = [0.66, 0.66, 0.93, 0.93, 1.12];
    for (const k of [0, 1, 2, 2, 1, 3, 2, 3, 4]) {
      pos.push(...quad[k]);
      col.push(shade[k], shade[k], shade[k] * 0.92);
      tint.push(1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aTint', new THREE.Float32BufferAttribute(tint, 1));
  // свет — как у земли под пучком: нормаль у всех вершин смотрит вверх, иначе травинки пестрят тёмными изнанками
  g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  return g;
}
/** Цветок: стебель, венчик из шести лепестков, серединка; высота 1. Лепестки красятся цветом копии, остальное — своим. */
function flowerGeometry() {
  const pos = [];
  const col = [];
  const tint = [];
  const tri = (a, b, c, color, t) => {
    pos.push(...a, ...b, ...c);
    for (let i = 0; i < 3; i++) {
      col.push(...color);
      tint.push(t);
    }
  };
  const STEM = [0.36, 0.62, 0.24];
  for (const [dx, dz] of [[1, 0], [0, 1]]) {
    const w = 0.035;
    tri([-dx * w, 0, -dz * w], [dx * w, 0, dz * w], [0.04, 0.86, 0.02], STEM, 0);
  }
  // пара листьев у основания
  tri([0, 0.05, 0], [0.22, 0.2, 0.05], [0.1, 0.3, -0.06], STEM, 0);
  tri([0, 0.05, 0], [-0.2, 0.22, -0.04], [-0.08, 0.3, 0.07], STEM, 0);
  const cy = 0.88;
  const R = 0.3;
  for (let i = 0; i < 6; i++) {
    const a0 = (i / 6) * TAU;
    const a1 = ((i + 0.5) / 6) * TAU;
    const a2 = ((i + 1) / 6) * TAU;
    const p0 = [0.04 + Math.cos(a0) * R * 0.3, cy, 0.02 + Math.sin(a0) * R * 0.3];
    const p1 = [0.04 + Math.cos(a1) * R, cy + 0.08, 0.02 + Math.sin(a1) * R];
    const p2 = [0.04 + Math.cos(a2) * R * 0.3, cy, 0.02 + Math.sin(a2) * R * 0.3];
    tri(p0, p1, p2, [1, 1, 1], 1);
    tri([0.04, cy + 0.03, 0.02], p0, p2, [1.0, 0.82, 0.2], 0);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aTint', new THREE.Float32BufferAttribute(tint, 1));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  return g;
}

/** Свеча люпина: стебель, пальчатые листья у основания и четыре яруса лепестков, сужающихся кверху; высота 1. */
function spikeGeometry() {
  const pos = [];
  const col = [];
  const tint = [];
  const tri = (a, b, c, color, t) => {
    pos.push(...a, ...b, ...c);
    for (let i = 0; i < 3; i++) {
      col.push(...color);
      tint.push(t);
    }
  };
  const STEM = [0.3, 0.55, 0.22];
  for (const [dx, dz] of [[1, 0], [0, 1]]) tri([-dx * 0.03, 0, -dz * 0.03], [dx * 0.03, 0, dz * 0.03], [0, 0.6, 0], STEM, 0);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU + 0.3;
    tri([0, 0.12, 0], [Math.cos(a) * 0.3, 0.26, Math.sin(a) * 0.3], [Math.cos(a + 0.5) * 0.2, 0.2, Math.sin(a + 0.5) * 0.2], [0.3, 0.6, 0.24], 0);
  }
  // соцветие: ярусы-воронки, каждый — шесть лепестков; нижние шире и темнее
  const TIERS = 5;
  for (let k = 0; k < TIERS; k++) {
    const y0 = 0.42 + (k / TIERS) * 0.56;
    const r = 0.15 * (1 - (k / TIERS) * 0.72);
    const sh = 0.78 + 0.3 * (k / (TIERS - 1));
    for (let i = 0; i < 6; i++) {
      const a0 = ((i + (k % 2) * 0.5) / 6) * TAU;
      const a1 = a0 + TAU / 6;
      tri([0, y0 + 0.13, 0], [Math.cos(a0) * r, y0, Math.sin(a0) * r], [Math.cos(a1) * r, y0, Math.sin(a1) * r], [sh, sh, sh], 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aTint', new THREE.Float32BufferAttribute(tint, 1));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  return g;
}

/** Материал травинок: качаются на ветру, у края видимости плавно уходят в землю. */
export function grassMaterial(U) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTimeS = surfaceU.uTimeS;
    sh.uniforms.uGust = surfaceU.uGust;
    sh.uniforms.uFoot = surfaceU.uFoot;
    sh.uniforms.uCloudK = surfaceU.uCloudK;
    sh.uniforms.uDet = surfaceU.uDet;
    sh.uniforms.uSnow = surfaceU.uSnow;
    sh.uniforms.uFar = U.uFar;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTimeS, uFar, uGust, uSnow;\nuniform vec4 uFoot;\nattribute float aTint;\nvarying vec3 vWp;\nvarying float vH;')
      .replace(
        '#include <color_vertex>',
        `#include <color_vertex>
        #ifdef USE_INSTANCING_COLOR
          vColor.rgb = mix(color.rgb, vColor.rgb, aTint);
        #endif`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        {
          vec4 o = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          float far = distance(o.xyz, cameraPosition);
          transformed *= 1.0 - smoothstep(uFar * 0.68, uFar * 0.97, far);
          float ph = o.x * 0.9 + o.z * 0.7;
          float h = position.y;
          vH = h;
          // снег: пучок уходит в него на ладонь — низкая трава скрыта, высокая торчит поверх
          transformed.y -= uSnow * 0.13 / max(length(instanceMatrix[1].xyz), 0.2);
          // порыв идёт по лугу волной (та же, что клонит кроны — surface.js); сила — по погоде
          float gust = uGust * (0.7 + 0.6 * sin(uTimeS * 0.42 - o.x * 0.05 - o.z * 0.035));
          float a = (sin(uTimeS * 1.7 + ph) + 0.5 * sin(uTimeS * 3.9 + ph * 1.9) + 0.9 * (gust - 1.0)) * 0.11 * h * h * (0.6 + 0.4 * gust);
          transformed.x += a;
          transformed.z += a * 0.55;
          // под ногами трава раздвигается: пучок клонится от ступней целиком и приминается
          mat4 im = modelMatrix * instanceMatrix;
          if (uFoot.w > 0.0) {
            float sI = length(im[0].xyz);
            vec3 dO = vec3(o.x - uFoot.x, 0.0, o.z - uFoot.z);
            float dist = length(dO);
            float kF = (1.0 - smoothstep(0.15, 0.75, dist)) * uFoot.w * step(abs(o.y - uFoot.y), 1.5);
            if (kF > 0.001) {
              float hw = h * sI;
              vec3 dW = dO / (dist + 0.25) * (kF * hw * 0.7) - vec3(0.0, kF * hw * 0.45, 0.0);
              transformed += vec3(dot(im[0].xyz, dW), dot(im[1].xyz, dW), dot(im[2].xyz, dW)) / (sI * sI);
            }
          }
          vWp = (im * vec4(transformed, 1.0)).xyz;
        }`
      );
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uDet;\nuniform float uTimeS, uCloudK, uSnow;\nvarying vec3 vWp;\nvarying float vH;')
      // снег: присыпает траву — сильнее верхушки, пятнами
      .replace('#include <color_fragment>', '#include <color_fragment>\nif (uSnow > 0.01) { float sn = texture2D(uDet, vWp.xz * 0.19).g; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.89, 0.94), clamp(uSnow * (0.35 + 0.65 * smoothstep(0.1, 0.9, vH)) * smoothstep(0.25, 0.6, sn * 0.7 + uSnow * 0.55), 0.0, 0.85)); }')
      // изнанка травинки освещена так же, как лицо
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(vNormal);')
      // тени облаков — те же, что плывут по земле
      .replace('#include <opaque_fragment>', 'outgoingLight *= 1.0 - uCloudK * 0.2 * smoothstep(0.5, 0.68, texture2D(uDet, vWp.xz * 0.0019 + uTimeS * vec2(0.0021, 0.0012)).r);\n#include <opaque_fragment>');
  };
  m.customProgramCacheKey = () => 'grass4';
  return m;
}

export class GrassField {
  /**
   * tint(x, z, out) — цвет травы в точке (и сколько там травы, 0…1 — возвращает число): из world.js, чтобы пучки были
   * того же оттенка, что земля под ними.
   */
  constructor(scene, tint, { max = 4200, maxFar = 15000, maxFlowers = 1800, maxSpikes = 1400 } = {}) {
    this.cells = new Map(); // "ix,iz" → { tufts: Float32Array (x, y, z, размер, поворот, r, g, b), flowers: …, spikes: … }
    this.far = 0;
    this.last = null;
    this.U = { uFar: { value: 44 } };
    this.count = { tufts: 0, flowers: 0 };
    const mat = grassMaterial(this.U);
    this.tufts = new THREE.InstancedMesh(tuftGeometry(), mat, max);
    this.tuftsFar = new THREE.InstancedMesh(tuftGeometry([0, 2, 5], 1.7), mat, maxFar);
    this.flowers = new THREE.InstancedMesh(flowerGeometry(), mat, maxFlowers);
    this.spikes = new THREE.InstancedMesh(spikeGeometry(), mat, maxSpikes);
    this.meshes = [this.tufts, this.tuftsFar, this.flowers, this.spikes];
    for (const m of this.meshes) {
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(m.instanceMatrix.count * 3), 3);
      m.instanceColor.setUsage(THREE.DynamicDrawUsage);
      m.count = 0;
      m.frustumCulled = false; // копии лежат вокруг камеры — всегда в кадре
      m.receiveShadow = true;
      m.castShadow = false;
      m.visible = false;
      scene.add(m);
    }
    this.tint = tint;
    this.total = { tufts: 0, flowers: 0 };
  }
  /**
   * Места в клетке: частая сетка со сдвигами, пучки растут куртинами, цветы — полянами одного цвета.
   * Считается, когда к клетке впервые подошли (долина большая: посадить её всю сразу — секунды простоя), и запоминается.
   */
  cell(cx, cz) {
    const key = cx + ',' + cz;
    let out = this.cells.get(key);
    if (out) return out;
    const c = _c;
    const tufts = [];
    const flowers = [];
    const spikes = [];
    const x0 = cx * CELL, z0 = cz * CELL;
    if (valleyD(x0 + CELL / 2, z0 + CELL / 2) < 26)
      for (let iz = Math.ceil(z0 / STEP); iz * STEP < z0 + CELL; iz++)
        for (let ix = Math.ceil(x0 / STEP); ix * STEP < x0 + CELL; ix++) {
          const x = (ix + hash2(ix, iz, 1)) * STEP;
          const z = (iz + hash2(ix, iz, 2)) * STEP;
          if (x < x0 || x >= x0 + CELL || z < z0 || z >= z0 + CELL) continue;
          const clump = fbm2(x * 0.16 + 3, z * 0.16 + 8, 2);
          const r = hash2(ix, iz, 3);
          // на Маральей пади трава гуще и выше, цветов — целые поля
          const mead = Math.max(0, 1 - Math.hypot(x - MEADOW.x, z - MEADOW.z) / (MEADOW.r + 10));
          if (r > 0.42 + 0.2 * mead + 1.3 * Math.max(0, clump - 0.3)) continue; // куртины: где-то густо, где-то почти пусто
          if (deckAt(x, z, 0.3) || blocksAt(x, z)) continue;
          const g = this.tint(x, z, c);
          if (g < 0.72) continue;
          const y = groundH(x, z);
          const k = 0.9 + hash2(ix, iz, 4) * 0.24;
          const patch = fbm2(x * 0.07 + 40, z * 0.07 + 11, 2);
          if (hash2(ix, iz, 5) < 0.02 + 0.22 * Math.max(0, patch - 0.56) * 4 + (mead > 0.05 ? 0.2 * Math.max(0, patch - 0.38) * 3 : 0)) {
            // цветок: у поляны свой цвет — люпины лиловые и розовые, тысячелистник белый, пижма жёлтая
            const drift = fbm2(x * 0.045 + 7, z * 0.045 + 19, 2);
            if (hash2(ix, iz, 8) < 0.34 + 0.2 * mead) {
              // свечи растут куртинами одного цвета, вперемешку с соседним
              const sc = SPIKES[(Math.floor(drift * 2.6 * SPIKES.length) + (hash2(ix, iz, 9) < 0.25 ? 1 : 0)) % SPIKES.length];
              spikes.push(x, y - 0.02, z, 0.5 + hash2(ix, iz, 6) * 0.42, hash2(ix, iz, 7) * TAU, sc.r, sc.g, sc.b);
            } else {
              const fc = FLOWERS[Math.floor(drift * 2.2 * FLOWERS.length) % FLOWERS.length];
              flowers.push(x, y, z, 0.3 + hash2(ix, iz, 6) * 0.26, hash2(ix, iz, 7) * TAU, fc.r, fc.g, fc.b);
            }
          } else {
            // осень: часть травы выгорела до соломы (пятнами), кое-где рыжая осока; высокие пучки — всегда сухие
            const dryN = fbm2(x * 0.09 + 21, z * 0.09 + 5, 2);
            const tall = hash2(ix, iz, 10) < 0.1 + 0.1 * mead;
            const dry = tall ? 0.75 : Math.max(0, Math.min(1, (dryN - 0.42) * 3.2)) * (0.45 + 0.55 * hash2(ix, iz, 11));
            c.lerp(STRAW, dry * 0.52);
            if (hash2(ix, iz, 12) < 0.05) c.lerp(RUST, 0.5);
            const size = Math.min(1.05, (0.3 + 0.3 * hash2(ix, iz, 6)) * (0.75 + 0.6 * clump) * (1 + 0.3 * mead) * (tall ? 1.55 : 1));
            tufts.push(x, y - 0.02, z, size, hash2(ix, iz, 7) * TAU, c.r * k, c.g * k * 1.03, c.b * k);
          }
        }
    out = { tufts: new Float32Array(tufts), flowers: new Float32Array(flowers), spikes: new Float32Array(spikes), x: x0 + CELL / 2, z: z0 + CELL / 2 };
    this.cells.set(key, out);
    this.total.tufts += tufts.length / 8;
    this.total.flowers += flowers.length / 8;
    return out;
  }
  /** far — на каком расстоянии от камеры растёт трава (0 — выключена: «низкое» качество). */
  setRange(far) {
    if (far === this.far) return;
    this.far = far;
    this.U.uFar.value = far || 1;
    this.last = null;
    for (const m of this.meshes) m.visible = far > 0;
  }
  /**
   * Каждый кадр. Работа разбита так, чтобы на ходу не было рывков:
   *   — места в новых клетках считаются заранее, понемногу за кадр (кольцо клеток вокруг видимой травы), а не разом
   *     в тот миг, когда к ним подошли: расчёт клетки — шум, высоты и преграды на двести точек;
   *   — буфер копий пересобирается раз в три метра пути и только из готовых клеток; матрица пучка — поворот вокруг
   *     вертикали и размер, она пишется напрямую, без кватернионов.
   */
  update(camera) {
    if (!this.far) return;
    const p = camera.position;
    const R = this.far + 3; // запас на шаг обновления
    const moved = this.last ? Math.hypot(p.x - this.last.x, p.z - this.last.z) : 1e9;
    // первый показ, смена дальности, перенос игрока — сажаем всё сразу (это прикрыто затемнением)
    const jump = moved > 30;
    const c0 = Math.floor((p.x - R - CELL) / CELL), c1 = Math.floor((p.x + R + CELL) / CELL);
    const d0 = Math.floor((p.z - R - CELL) / CELL), d1 = Math.floor((p.z + R + CELL) / CELL);
    let fresh = false;
    {
      // ближние недостающие клетки — первыми
      const t0 = performance.now();
      let best = null, bd = 1e9, left = jump ? 1e9 : 1; // на ходу — по одной клетке за кадр
      for (;;) {
        best = null;
        bd = 1e9;
        for (let iz = d0; iz <= d1; iz++)
          for (let ix = c0; ix <= c1; ix++) {
            if (this.cells.has(ix + ',' + iz)) continue;
            const d = Math.hypot((ix + 0.5) * CELL - p.x, (iz + 0.5) * CELL - p.z);
            if (d < bd) {
              bd = d;
              best = [ix, iz];
            }
          }
        if (!best) break;
        this.cell(best[0], best[1]);
        if (bd < R + CELL * 0.75) fresh = true; // клетка в видимой зоне — буфер надо пересобрать
        if (--left <= 0 || (!jump && performance.now() - t0 > 1.5)) break;
      }
    }
    if (!fresh && moved < 3) return;
    this.last = { x: p.x, z: p.z };
    const R2 = R * R;
    // Клетки — от ближних к дальним. Если буфер кончится (на телефоне он меньше), трава оборвётся кругом вдали;
    // при обходе по сетке она обрывалась с одного боку — проплешиной у самых ног.
    const order = [];
    for (let iz = d0; iz <= d1; iz++)
      for (let ix = c0; ix <= c1; ix++) {
        const cell = this.cells.get(ix + ',' + iz);
        if (!cell) continue; // ещё не посажена — появится через кадр-другой
        const d = Math.hypot((ix + 0.5) * CELL - p.x, (iz + 0.5) * CELL - p.z);
        if (d < R + CELL * 0.75) order.push({ d, cell });
      }
    order.sort((a, b) => a.d - b.d);
    // near — ближний меш, far — дальний (для пучков: за NEAR метров пучок проще); split — где между ними граница
    const fill = (near, far, kind, wide, split) => {
      const S2 = split * split;
      const M = [near, far || near];
      const n = [0, 0];
      for (const { cell } of order) {
          const a = cell[kind];
          for (let i = 0; i < a.length; i += 8) {
            const dx = a[i] - p.x, dz = a[i + 2] - p.z;
            const d2 = dx * dx + dz * dz;
            if (d2 > R2) continue;
            const w = far && d2 > S2 ? 1 : 0;
            const mesh = M[w];
            const k = far ? n[w] : n[0];
            if (k >= mesh.instanceMatrix.count) continue;
            const to = mesh.instanceMatrix.array, col = mesh.instanceColor.array;
            // высокий пучок — выше, но не шире: иначе метровые травинки выходят лопухами в ладонь шириной
            const sy = a[i + 3], sx = Math.min(sy, 0.6) * wide;
            const c = Math.cos(a[i + 4]) * sx, s = Math.sin(a[i + 4]) * sx;
            const o = k * 16;
            to[o] = c; to[o + 1] = 0; to[o + 2] = -s; to[o + 3] = 0;
            to[o + 4] = 0; to[o + 5] = sy; to[o + 6] = 0; to[o + 7] = 0;
            to[o + 8] = s; to[o + 9] = 0; to[o + 10] = c; to[o + 11] = 0;
            to[o + 12] = a[i]; to[o + 13] = a[i + 1]; to[o + 14] = a[i + 2]; to[o + 15] = 1;
            col[k * 3] = a[i + 5];
            col[k * 3 + 1] = a[i + 6];
            col[k * 3 + 2] = a[i + 7];
            n[far ? w : 0]++;
          }
        }
      for (const [mesh, cnt] of far ? [[near, n[0]], [far, n[1]]] : [[near, n[0]]]) {
        mesh.count = cnt;
        // видеокарте — только занятая часть буфера
        for (const [attr, size] of [[mesh.instanceMatrix, 16], [mesh.instanceColor, 3]]) {
          attr.clearUpdateRanges();
          attr.addUpdateRange(0, Math.max(1, cnt) * size);
          attr.needsUpdate = true;
        }
      }
      return n[0] + n[1];
    };
    this.count.tufts = fill(this.tufts, this.tuftsFar, 'tufts', 1.45, NEAR);
    this.count.flowers = fill(this.flowers, null, 'flowers', 1, 0) + fill(this.spikes, null, 'spikes', 1, 0);
    // долина большая: клетки далеко за спиной забываем, иначе память растёт весь поход
    if (this.cells.size > 520)
      for (const [key, c] of this.cells) {
        if (Math.hypot(c.x - p.x, c.z - p.z) > R + 130) this.cells.delete(key);
      }
  }
  stats() {
    return { tufts: this.count.tufts, flowers: this.count.flowers, planted: this.total.tufts, plantedFlowers: this.total.flowers };
  }
}
