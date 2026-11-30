// Леса и россыпи камней из готовых моделей: одна модель — сотни копий одним вызовом отрисовки.
//
// Копии режутся на куски по сетке: кусок, которого нет в кадре, не рисуется. Внутри куска каждая копия рисуется
// либо подробной моделью (рядом с камерой, с тенью), либо грубой дальней (<id>.lod.glb, без тени). Кто какой —
// решается по расстоянию до камеры, с запасом, чтобы на границе не мигало; пересчёт — когда камера сдвинулась.
import * as THREE from 'three';
import { loadModel, loadLod } from './models.js';
import { patchModel, detail } from './surface.js';

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _sp = new THREE.Sphere();
const KEEP = 6; // подробная копия остаётся подробной ещё столько метров за границей
const STEP = 2; // пересчитываем, когда камера ушла на столько метров
// На «низком» качестве (телефоны) дальние куски леса реже: дальше THIN_AT метров рисуется только доля THIN_KEEP копий
const THIN_AT = 240;
const THIN_LOW = 95; // «низкое»: с этого расстояния лес прорежен
const THIN_MID = 190; // «среднее»
const THIN_KEEP = 0.55;
// Отражение в воде — вторая отрисовка сцены, и по замеру на Apple M4 две трети её цены — лес: в отражение идут
// только куски не дальше этого от камеры (дальний лес в зеркале воды — полоска в пару точек высотой).
const REFL_FAR = 150;
export const MIRROR_LAYER = 2; // слой, который видит только зеркальная камера (gfx.js, mirrorState)

/** Псевдослучайное число 0…1 по месту: у одной и той же точки всегда одно и то же. */
export function spot01(x, z, k = 0) {
  const v = Math.sin(x * 12.9898 + z * 78.233 + k * 37.719) * 43758.5453;
  return v - Math.floor(v);
}

/** Плавный шум 0…1 с шагом cell метров — пятна тона по лесу. */
function patch01(x, z, cell, k) {
  const fx = x / cell;
  const fz = z / cell;
  const ix = Math.floor(fx);
  const iz = Math.floor(fz);
  const tx = fx - ix;
  const tz = fz - iz;
  const sx = tx * tx * (3 - 2 * tx);
  const sz = tz * tz * (3 - 2 * tz);
  const a = spot01(ix, iz, k);
  const b = spot01(ix + 1, iz, k);
  const c = spot01(ix, iz + 1, k);
  const d = spot01(ix + 1, iz + 1, k);
  return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz;
}

function meshesOf(scene) {
  const out = [];
  scene.updateMatrixWorld(true);
  scene.traverse((o) => o.isMesh && out.push(o));
  return out;
}

export class Scatter {
  /** lite — слабое устройство (телефон): подробные копии только совсем рядом. */
  constructor(scene, { lite = false } = {}) {
    this.scene = scene;
    this.lite = lite;
    this.chunks = [];
    this.cx = this.cz = 1e9;
    this.k = 0;
  }
  /**
   * Расставить копии модели id. items: [{ x, y, z, s, ry, sx?, sy?, sz?, rx?, rz?, tint? }] — s общий масштаб
   * (модель приведена к наибольшему размеру 1), sx/sy/sz — растяжение по осям поверх него.
   * opts: cell — размер куска сетки, near — до какого расстояния рисовать подробную модель (на «высоком» качестве),
   * shadow — тени, sway — качание кроны, vary — разброс оттенка между копиями (0…1), sat — насыщенность (1 — как в текстуре),
   * rock — скала: вблизи поверх текстуры мелкий рисунок камня, post — цвет после обесцвечивания (камень локации, stone.js),
   * minor — мелочь (трава, галька): на «низком» качестве не рисуется, как и пучки травы.
   * shift — сдвиг сетки кусков, м: границы кусков проходят через начало координат, а база стоит как раз на нём —
   * со сдвигом в полклетки вся её зелень попадает в один кусок (один вызов отрисовки на модель, а не четыре);
   * layer — слой отрисовки: 1 — мелочь, которой нет в отражении воды (зеркальная камера её не рисует);
   * tone — пятна тона (0…1): целые рощи чуть светлее и желтее или темнее и синее соседних — вдали лес не сливается
   * в ровную полосу.
   * Возвращает обещание: готово, когда модели загружены и копии стоят в сцене.
   */
  add(id, items, { cell = 64, near = 55, shadow = true, sway = 0, vary = 0.5, tint = null, sat = 1, rock = false, post = null, minor = false, tone = 0, layer = 0, shift = 0, far = 0 } = {}) {
    if (!items.length) return Promise.resolve(false);
    return Promise.all([loadModel(id), loadLod(id).catch(() => null)]).then(([tpl, lod]) => {
      const src = meshesOf(tpl.scene);
      if (!src.length) return false;
      // общий материал на все копии модели: свой, чтобы не трогать одиночные копии той же модели
      const mats = src.map((m) => patchModel(m.material.clone(), { sway, sat, rock, post }));
      const lodSrc = lod ? meshesOf(lod.scene) : null;
      const lodMats = lodSrc ? lodSrc.map((m) => patchModel(m.material.clone(), { sway, sat, post })) : null;
      const groups = new Map();
      for (const it of items) {
        const key = Math.floor((it.x + shift) / cell) + ':' + Math.floor((it.z + shift) / cell);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(it);
      }
      for (const list of groups.values()) {
        const n = list.length;
        // матрицы всех копий куска — из них набираются и подробные, и дальние
        const table = (meshes) =>
          meshes.map((m) => {
            const a = new Float32Array(n * 16);
            list.forEach((it, i) => {
              const s = it.s || 1;
              _e.set(it.rx || 0, it.ry || 0, it.rz || 0, 'YXZ');
              _m.compose(_p.set(it.x, it.y, it.z), _q.setFromEuler(_e), _s.set(s * (it.sx || 1), s * (it.sy || 1), s * (it.sz || 1))).multiply(m.matrixWorld);
              _m.toArray(a, i * 16);
            });
            return a;
          });
        const col = new Float32Array(n * 3);
        const px = new Float32Array(n);
        const pz = new Float32Array(n);
        const keep = new Uint8Array(n); // остаётся ли копия, когда дальний кусок прорежен
        list.forEach((it, i) => {
          px[i] = it.x;
          pz[i] = it.z;
          keep[i] = spot01(it.x, it.z, 9) < THIN_KEEP ? 1 : 0;
          // оттенок: чуть светлее-темнее и теплее-холоднее — одинаковых деревьев в лесу не бывает
          const a = spot01(it.x, it.z, 1) - 0.5;
          const b = spot01(it.x, it.z, 2) - 0.5;
          const c = [1 + (a * 0.3 + b * 0.12) * vary, 1 + a * 0.3 * vary, 1 + (a * 0.3 - b * 0.16) * vary];
          if (tone) {
            const tn = (patch01(it.x, it.z, 58, 11) * 0.65 + patch01(it.x, it.z, 23, 12) * 0.35 - 0.5) * 2 * tone;
            c[0] *= 1 + tn * 0.24;
            c[1] *= 1 + tn * 0.15;
            c[2] *= 1 - tn * 0.1;
          }
          for (const t of [tint, it.tint]) if (t) (c[0] *= t.r), (c[1] *= t.g), (c[2] *= t.b);
          col.set(c, i * 3);
        });
        const hiM = table(src);
        const loM = lodSrc ? table(lodSrc) : null;
        // шар, в который помещается весь кусок: один на подробные и дальние копии, чтобы не пересчитывать
        const sphere = new THREE.Sphere();
        src.forEach((m, k) => {
          if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
          for (let i = 0; i < n; i++) {
            _sp.copy(m.geometry.boundingSphere).applyMatrix4(_m.fromArray(hiM[k], i * 16));
            if (i === 0 && k === 0) sphere.copy(_sp);
            else sphere.union(_sp);
          }
        });
        sphere.radius += 0.5;
        const build = (meshes, use, cast) =>
          meshes.map((m, k) => {
            const im = new THREE.InstancedMesh(m.geometry, use[k], n);
            im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
            im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
            im.instanceColor.setUsage(THREE.DynamicDrawUsage);
            im.castShadow = cast;
            im.receiveShadow = true;
            if (layer) im.layers.set(layer);
            // куски стоят на месте: матрицу мира не пересчитываем каждый кадр (их в сцене сотни)
            im.matrixAutoUpdate = false;
            im.matrixWorldAutoUpdate = false;
            im.updateMatrix();
            im.updateMatrixWorld(true);
            im.boundingSphere = sphere;
            im.count = 0;
            im.visible = false;
            this.scene.add(im);
            return im;
          });
        const hi = build(src, mats, shadow);
        const lo = lodSrc ? build(lodSrc, lodMats, false) : null;
        // В отражении воды дерево — всегда грубая модель, и только если оно недалеко: у куска с дальними моделями
        // есть третий набор копий, который видит одна зеркальная камера; подробный и дальний наборы она не видит.
        let rf = null;
        if (lo && !layer) {
          rf = build(lodSrc, lodMats, false);
          for (const im of rf) im.layers.set(MIRROR_LAYER);
          for (const im of [...hi, ...lo]) im.layers.set(1);
        }
        this.chunks.push({
          x: sphere.center.x, z: sphere.center.z, r: sphere.radius, n, near, px, pz, col, hiM, loM, keep, thin: false, flora: sway > 0,
          hi, lo, rf, rst: rf ? new Uint8Array(n) : null, rmode: -1,
          state: new Uint8Array(n), mode: -1, nHi: 0, minor, far, layer, refl: true
        });
      }
      this.cx = 1e9; // новые копии — разобрать заново
      return true;
    });
  }
  /** Кто из копий куска рисуется подробно. */
  split(ch, cx, cz, near) {
    if (ch.minor && !detail.grass) {
      // мелочь на «низком» не рисуется
      if (ch.mode !== -2) for (const im of [...ch.hi, ...(ch.lo || [])]) (im.count = 0), (im.visible = false);
      ch.mode = -2;
      ch.nHi = 0;
      return;
    }
    const far = near + KEEP;
    const d = Math.hypot(ch.x - cx, ch.z - cz);
    const n = ch.n;
    const st = ch.state;
    // 1 — весь кусок подробный, 0 — весь дальний, 2 — граница проходит по куску: смотрим каждую копию
    // far — дальше этого копии не рисуются вовсе (мелочь на большой локации): 3 — весь кусок спрятан
    const farD = ch.far || 0;
    // На «низком» и «среднем» качестве дальний лес реже: дальше thinD метров рисуется только часть деревьев (keep).
    // Считаем по каждому дереву, а не по куску: куски здесь большие (вся долина — несколько кусков на породу).
    const thinD = ch.lo && ch.keep && ch.flora ? (detail.lod < 0.5 ? THIN_LOW : detail.lod < 0.9 ? THIN_MID : 0) : 0; // только лес: скалы закрывают склоны без прорех
    let mode = farD && d - ch.r > farD + KEEP ? 3 : farD && d + ch.r > farD ? 2 : !ch.lo || d + ch.r < near ? 1 : d - ch.r > far ? 0 : 2;
    if (thinD && mode === 0 && d + ch.r > thinD) mode = 2;
    const thin = false;
    let changed = ch.mode < 0 || thin !== ch.thin;
    ch.thin = thin;
    if (mode !== 2) {
      if (ch.mode !== mode) {
        st.fill(mode === 3 ? 2 : mode);
        changed = true;
      }
    } else {
      const n2 = near * near;
      const f2 = far * far;
      const h0 = farD * farD;
      const h1 = (farD + KEEP) * (farD + KEEP);
      for (let i = 0; i < n; i++) {
        const d2 = (ch.px[i] - cx) ** 2 + (ch.pz[i] - cz) ** 2;
        let hi = !ch.lo || d2 < (st[i] === 1 ? f2 : n2) ? 1 : 0;
        if (farD && d2 > (st[i] === 2 ? h0 : h1)) hi = 2; // спрятанная копия возвращается чуть ближе, чем пропадает
        else if (thinD && !ch.keep[i] && d2 > (st[i] === 2 ? (thinD - KEEP) ** 2 : thinD * thinD)) hi = 2;
        if (hi !== st[i]) {
          st[i] = hi;
          changed = true;
        }
      }
    }
    ch.mode = mode;
    if (!changed) return;
    const fill = (meshes, tables, want) => {
      let c = 0;
      meshes.forEach((im, k) => {
        const from = tables[k];
        const to = im.instanceMatrix.array;
        const tc = im.instanceColor.array;
        c = 0;
        for (let i = 0; i < n; i++) {
          if (st[i] !== want) continue;
          if (want === 0 && ch.thin && !ch.keep[i]) continue;
          for (let j = 0; j < 16; j++) to[c * 16 + j] = from[i * 16 + j];
          for (let j = 0; j < 3; j++) tc[c * 3 + j] = ch.col[i * 3 + j];
          c++;
        }
        im.count = c;
        im.visible = c > 0;
        im.instanceMatrix.needsUpdate = true;
        im.instanceColor.needsUpdate = true;
      });
      return c;
    };
    ch.nHi = fill(ch.hi, ch.hiM, 1);
    if (ch.lo) fill(ch.lo, ch.loM, 0);
  }
  /** Вызывать каждый кадр: пересчёт идёт, только когда камера сдвинулась или сменилось качество. */
  update(camera) {
    const cx = camera.position.x;
    const cz = camera.position.z;
    const k = detail.lod * (this.lite ? 0.75 : 1);
    if (k === this.k && (cx - this.cx) ** 2 + (cz - this.cz) ** 2 < STEP * STEP) return;
    this.k = k;
    this.cx = cx;
    this.cz = cz;
    for (const ch of this.chunks) {
      this.split(ch, cx, cz, ch.near * k);
      if (ch.layer) continue; // и так не в отражении
      if (ch.rf) {
        this.mirror(ch, cx, cz);
        continue;
      }
      // кусок без дальних моделей (кусты, камни): в отражении — только пока он недалеко
      const refl = Math.hypot(ch.x - cx, ch.z - cz) - ch.r < REFL_FAR;
      if (refl !== ch.refl) {
        ch.refl = refl;
        for (const im of ch.hi) im.layers.set(refl ? 0 : 1);
      }
    }
  }
  /** Какие копии куска видны в отражении воды: грубые модели, и только те, что ближе REFL_FAR. */
  mirror(ch, cx, cz) {
    const d = Math.hypot(ch.x - cx, ch.z - cz);
    const n = ch.n;
    const st = ch.rst;
    let mode = ch.mode === -2 || ch.mode === 3 || d - ch.r > REFL_FAR + KEEP ? 0 : d + ch.r < REFL_FAR ? 1 : 2;
    let changed = false;
    if (mode !== 2) {
      if (ch.rmode !== mode) {
        st.fill(mode);
        changed = true;
      }
    } else {
      const a2 = REFL_FAR * REFL_FAR;
      const b2 = (REFL_FAR + KEEP) * (REFL_FAR + KEEP);
      for (let i = 0; i < n; i++) {
        const d2 = (ch.px[i] - cx) ** 2 + (ch.pz[i] - cz) ** 2;
        const on = d2 < (st[i] ? b2 : a2) ? 1 : 0;
        if (on !== st[i]) {
          st[i] = on;
          changed = true;
        }
      }
    }
    ch.rmode = mode;
    if (!changed) return;
    ch.rf.forEach((im, k) => {
      const from = ch.loM[k];
      const to = im.instanceMatrix.array;
      const tc = im.instanceColor.array;
      let c = 0;
      for (let i = 0; i < n; i++) {
        if (!st[i]) continue;
        for (let j = 0; j < 16; j++) to[c * 16 + j] = from[i * 16 + j];
        for (let j = 0; j < 3; j++) tc[c * 3 + j] = ch.col[i * 3 + j];
        c++;
      }
      im.count = c;
      im.visible = c > 0;
      im.instanceMatrix.needsUpdate = true;
      im.instanceColor.needsUpdate = true;
    });
  }
  /** Сколько треугольников сейчас в подробных и дальних копиях — для отладки. */
  stats() {
    const tris = (list) => list.reduce((s, m) => s + ((m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3) * m.count, 0);
    let hi = 0;
    let lo = 0;
    let nHi = 0;
    let nLo = 0;
    for (const ch of this.chunks) {
      hi += tris(ch.hi);
      nHi += ch.nHi;
      if (ch.lo) {
        lo += tris(ch.lo);
        nLo += ch.n - ch.nHi;
      }
    }
    return { chunks: this.chunks.length, hi: Math.round(hi), lo: Math.round(lo), nHi, nLo };
  }
}
