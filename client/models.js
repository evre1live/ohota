// Готовые модели рыбы, предметов и локации (Tripo): загрузка по требованию и раздача копий.
// Модели заранее приведены к общему виду (tools/optimize.js): рыба — длина 1, голова к −X, спина к +Y;
// предмет — наибольший размер 1, стоит на y = 0, длинная сторона вдоль X.
import * as THREE from 'three';
import { heroes, loadManifest, gltfLoader } from './hero.js';
import { isTouch } from './util.js';
import { addSky, skyKey } from './skylight.js';

/** Свет неба на готовых моделях: [отражение, рассеянный]. Рыба мокрая — в боку у неё небо; предметы матовее. */
export const FISH_SKY = [1, 0.2];
const PROP_SKY = [0.8, 0.12];

const ready = new Map();
const pending = new Map();

export const modelInfo = (id) => heroes.props[id] || null;
export const modelReady = (id) => ready.get(id) || null;
// Кто отдаёт текстуры загруженной модели видеокарте (gfx.warm). Модель считается готовой, когда они уже там:
// иначе все текстуры ушли бы разом в том кадре, где модель впервые показалась, — рывок посреди игры.
let warmer = null;
export const setWarmer = (fn) => {
  warmer = fn;
};

function tune(scene, info) {
  const fish = info.group === 'fish';
  scene.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true;
    o.receiveShadow = !fish;
    const m = o.material;
    // без карты окружения «металл» из текстуры Tripo выходит чёрным — оставляем только шероховатость:
    // рыба блестит, как мокрая, предметы матовые
    m.metalnessMap = null;
    m.metalness = 0;
    m.roughness = fish ? 0.5 : m.roughnessMap ? 1 : 0.9;
    // снастям небо уже отражает их карта окружения (env.js); моделям локации — не нужно (их правит surface.js)
    const sky = fish ? FISH_SKY : info.group === 'prop' || info.group === 'junk' ? PROP_SKY : null;
    const matte = !!m.roughnessMap && !fish;
    if (matte || sky) {
      m.onBeforeCompile = (sh) => {
        if (matte) sh.fragmentShader = sh.fragmentShader.replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness * mix(0.6, 1.0, texture2D(roughnessMap, vRoughnessMapUv).g);');
        if (sky) addSky(sh, sky[0], sky[1]);
      };
      m.customProgramCacheKey = () => (matte ? 'prop-matte' : 'prop') + (sky ? skyKey(...sky) : '');
    }
    if (m.map) m.map.anisotropy = 4;
  });
}

/** На телефонах текстуры моделей локации уменьшаем вдвое-вчетверо: их два десятка, а видеопамяти мало. */
function shrink(tex, max) {
  const im = tex && tex.image;
  if (!im || Math.max(im.width, im.height) <= max) return;
  const k = max / Math.max(im.width, im.height);
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(im.width * k));
  c.height = Math.max(1, Math.round(im.height * k));
  c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
  if (im.close) im.close();
  tex.image = c;
  tex.needsUpdate = true;
}
const LITE_TEX = { 'env-motorboat': 1024 }; // лодка всегда перед глазами — ей побольше

// Файлы-наборы локаций (tools/kit.js): в одном файле все модели локации узлами с общими текстурами.
// Файл грузится один раз, модель — его узел по имени (info.node).
const packs = new Map();
function loadPack(file) {
  if (!packs.has(file)) {
    const p = gltfLoader().then((loader) => new Promise((res, rej) => loader.load(file, res, undefined, rej)));
    packs.set(file, p);
    p.catch(() => packs.delete(file));
  }
  return packs.get(file);
}
/** Узел name из набора — отдельной сценой: в начале координат, со своими сетками (геометрия и текстуры общие). */
function fromPack(file, name) {
  return loadPack(file).then((g) => {
    const node = g.scene.getObjectByName(name);
    if (!node) throw new Error('в наборе ' + file + ' нет ' + name);
    const scene = new THREE.Group();
    const c = node.clone(true);
    c.position.set(0, 0, 0);
    c.rotation.set(0, 0, 0);
    c.scale.set(1, 1, 1);
    scene.add(c);
    // материалы — свои у каждой модели: patchModel и подкраска не должны задевать соседей по набору
    scene.traverse((o) => {
      if (o.isMesh) o.material = o.material.clone();
    });
    return scene;
  });
}

export function loadModel(id) {
  if (ready.has(id)) return Promise.resolve(ready.get(id));
  if (pending.has(id)) return pending.get(id);
  const p = loadManifest().then(() => {
    const info = modelInfo(id);
    if (!info) throw new Error('нет модели ' + id);
    if (info.node)
      return fromPack(info.file, info.node).then(
        (scene) =>
          new Promise((res) => {
            tune(scene, info);
            if (isTouch()) scene.traverse((o) => o.isMesh && shrink(o.material.map, 256));
            const tpl = { id, info, scene };
            const done = () => {
              ready.set(id, tpl);
              res(tpl);
            };
            if (warmer) Promise.resolve(warmer(scene)).then(done, done);
            else done();
          })
      );
    return gltfLoader().then(
      (loader) =>
        new Promise((res, rej) => {
          loader.load(
            info.file,
            (g) => {
              tune(g.scene, info);
              if (info.group === 'env' && isTouch())
                g.scene.traverse((o) => {
                  if (!o.isMesh) return;
                  shrink(o.material.map, LITE_TEX[id] || 512);
                  shrink(o.material.normalMap, 256);
                });
              const tpl = { id, info, scene: g.scene };
              const done = () => {
                ready.set(id, tpl);
                res(tpl);
              };
              if (warmer) Promise.resolve(warmer(g.scene)).then(done, done);
              else done();
            },
            undefined,
            rej
          );
        })
    );
  });
  pending.set(id, p);
  p.catch(() => pending.delete(id));
  busy++;
  const idle = () => busy--;
  p.then(idle, idle);
  return p;
}
let busy = 0;
/** Сколько моделей сейчас загружается и разбирается: пока идёт загрузка, кадры дороже обычного (подбор качества ждёт). */
export const modelsBusy = () => busy;

const lods = new Map();
/** Дальняя (грубая) копия модели локации: вместо текстуры — цвет вершин. */
export function loadLod(id) {
  if (lods.has(id)) return lods.get(id);
  const p = loadManifest().then(() => {
    const info = modelInfo(id);
    if (!info || !info.lod) throw new Error('нет дальней копии ' + id);
    if (info.lod.node)
      return fromPack(info.lod.file, info.lod.node).then((scene) => {
        tune(scene, info);
        scene.traverse((o) => {
          if (o.isMesh) o.castShadow = false;
        });
        return { id, info, scene };
      });
    return gltfLoader().then(
      (loader) =>
        new Promise((res, rej) =>
          loader.load(
            info.lod.file,
            (g) => {
              g.scene.traverse((o) => {
                if (!o.isMesh) return;
                o.material.metalness = 0;
                o.material.roughness = 0.92;
              });
              res({ id, info, scene: g.scene });
            },
            undefined,
            rej
          )
        )
    );
  });
  lods.set(id, p);
  p.catch(() => lods.delete(id));
  return p;
}

/** Копия модели: геометрия и текстуры общие. own: true — свои материалы (нужны, когда у копии своя анимация в шейдере). */
export function spawn(tpl, own = false) {
  const o = tpl.scene.clone(true);
  if (own)
    o.traverse((c) => {
      if (c.isMesh) c.material = c.material.clone();
    });
  return o;
}

/** Загрузить набор моделей разом; вернёт только те, что удалось. */
export function loadModels(ids) {
  return Promise.all(ids.map((id) => loadModel(id).then((t) => [id, t], () => null))).then((list) => new Map(list.filter(Boolean)));
}

/** Сетка первой сетки модели, развёрнутая из сжатого вида (позиции, нормали, uv), в осях модели; и её материал. */
export function modelGeometry(tpl) {
  let src = null;
  tpl.scene.updateMatrixWorld(true);
  tpl.scene.traverse((o) => {
    if (o.isMesh && !src) src = o;
  });
  if (!src) return null;
  const g = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'uv']) {
    const a = src.geometry.attributes[name];
    if (!a) continue;
    const n = a.itemSize;
    const arr = new Float32Array(a.count * n);
    const get = [a.getX, a.getY, a.getZ, a.getW];
    for (let i = 0; i < a.count; i++) for (let k = 0; k < n; k++) arr[i * n + k] = get[k].call(a, i);
    g.setAttribute(name, new THREE.BufferAttribute(arr, n));
  }
  g.setIndex(src.geometry.index ? Array.from(src.geometry.index.array) : [...Array(g.attributes.position.count).keys()]);
  g.applyMatrix4(src.matrixWorld);
  return { g, material: src.material };
}

/**
 * Сетка готовой модели одним куском — для InstancedMesh (киты, дельфины): вершины развёрнуты из сжатого вида и
 * переложены так, чтобы модель встала в рамку box процедурной заготовки: нос — к +Z, спина — вверх, длина и середина
 * по длине — как у заготовки, верх спины — на её верхе. Модель рыбьей группы лежит головой к −X (tools/optimize.js).
 */
export function fitModelGeometry(tpl, box) {
  let src = null;
  tpl.scene.updateMatrixWorld(true);
  tpl.scene.traverse((o) => {
    if (o.isMesh && !src) src = o;
  });
  if (!src) return null;
  const g = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'uv']) {
    const a = src.geometry.attributes[name];
    if (!a) continue;
    const n = a.itemSize;
    const arr = new Float32Array(a.count * n);
    const get = [a.getX, a.getY, a.getZ, a.getW];
    for (let i = 0; i < a.count; i++) for (let k = 0; k < n; k++) arr[i * n + k] = get[k].call(a, i);
    g.setAttribute(name, new THREE.BufferAttribute(arr, n));
  }
  if (src.geometry.index) g.setIndex(Array.from(src.geometry.index.array));
  // голова −X → +Z: поворот на 90° вокруг вертикали
  g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(new THREE.Matrix4().makeRotationY(Math.PI / 2), src.matrixWorld));
  g.computeBoundingBox();
  const b = g.boundingBox;
  const k = (box.max.z - box.min.z) / (b.max.z - b.min.z || 1);
  g.scale(k, k, k);
  g.computeBoundingBox();
  const c = g.boundingBox;
  g.translate(-(c.min.x + c.max.x) / 2, box.max.y - c.max.y, (box.min.z + box.max.z) / 2 - (c.min.z + c.max.z) / 2);
  g.computeBoundingSphere();
  const material = src.material.clone();
  material.side = THREE.FrontSide;
  return { geometry: g, material };
}