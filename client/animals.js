// Звери в мире: готовые модели со скелетом и движениями (Quaternius, CC0), их место и занятие — из модели стада
// (shared/herd.js: в комнате её ведёт сервер, в одиночной охоте — сама игра). Здесь же — попадание пули
// (зоны: лопатка, шея, голова, корпус, ноги) и следы на земле.
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { gltfLoader, addRim } from './hero.js';
import { groundH, riverD, lakeD } from './terrain.js';
import { ANIMALS, ANIMAL_BY_ID } from '../shared/data.js';
import { ST, AF } from '../shared/herd.js';
import { clamp, damp, angDiff, canvasTex, TAU } from './util.js';

// какое движение у какого занятия: [клип, скорость клипа (0 — по скорости хода), насколько поднята голова]
const CLIP = {
  [ST.graze]: ['eat', 1, 0], [ST.walk]: ['walk', 0, 0], [ST.idle]: ['idle', 1, 0], [ST.alert]: ['look', 0.55, 0.5], [ST.flee]: ['run', 0, 0.1],
  [ST.trot]: ['run', 0, 0], [ST.drink]: ['low', 1, 0], [ST.rest]: ['idle', 0.7, 0], [ST.dead]: ['death', 1, 0], [ST.limp]: ['run', 0, 0],
  [ST.attack]: ['run', 0, 0], [ST.dying]: ['death', 1, 0], [ST.bugle]: ['look', 0.4, 1]
};
// окрас: множители цвета материалов модели — у косули шкура рыжее и светлее, Царь-марал — светлый, с золотыми рогами
const COAT = {
  maral: { all: [1.0, 0.92, 0.84] },
  maralka: { all: [1.08, 0.98, 0.86] },
  roe: { all: [1.3, 1.02, 0.74] },
  fox: { all: [1.12, 0.96, 0.9] },
  wolf: { all: [0.92, 0.94, 1.0] },
  king: { all: [1.62, 1.5, 1.28], horns: [1.9, 1.5, 0.7] }
};
const templates = new Map(); // модель → Promise<{ scene, clips, info }>
let faunaInfo = null;
export function loadTemplate(model) {
  if (!templates.has(model))
    templates.set(
      model,
      (faunaInfo ||= fetch('models/fauna/fauna.json').then((r) => r.json()))
        .then((info) => gltfLoader().then((loader) => new Promise((ok, fail) => loader.load(info[model].file, (g) => ok({ scene: g.scene, clips: g.animations, info: info[model] }), undefined, fail))))
    );
  return templates.get(model);
}
const mats = new Map(); // вид + имя материала → материал
export function coatMaterial(sp, src) {
  const key = sp + ':' + src.name;
  let m = mats.get(key);
  if (!m) {
    m = src.clone();
    const coat = COAT[sp] || COAT.maral;
    const horn = /^Material\.001$|horn/i.test(src.name) && coat.horns; // у оленя рога — отдельный материал
    const k = horn || coat.all;
    m.color.setRGB(m.color.r * k[0], m.color.g * k[1], m.color.b * k[2]);
    m.roughness = 0.88;
    m.metalness = 0;
    m.onBeforeCompile = (sh) => addRim(sh);
    m.customProgramCacheKey = () => 'beast';
    mats.set(key, m);
  }
  return m;
}

const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const X = new THREE.Vector3(1, 0, 0);

/** Один зверь в мире. */
class Beast {
  constructor(scene, row) {
    this.id = row[0];
    this.a = ANIMALS[row[1]];
    this.sp = this.a.id;
    this.group = new THREE.Group();
    this.group.visible = false;
    scene.add(this.group);
    this.x = row[2];
    this.z = row[3];
    this.yaw = row[4];
    this.tx = this.x;
    this.tz = this.z;
    this.tyaw = this.yaw;
    this.st = row[5];
    this.v = row[6];
    this.fl = row[7];
    this.w = row[8];
    this.q = row[9] / 100;
    this.y = groundH(this.x, this.z);
    this.pitch = 0;
    this.lift = 0;
    this.ready = false;
    this.cur = null;
    this.seen = 0; // сколько секунд игрок держал зверя в бинокле
    this.known = false; // узнан в бинокль
    this.far = 0;
    loadTemplate(this.a.model).then((tpl) => this.build(tpl)).catch((e) => {
      window.__beastErr = String((e && e.stack) || e).slice(0, 600);
      console.warn('зверь', this.sp, e);
    });
  }
  build(tpl) {
    const o = cloneSkinned(tpl.scene);
    const k = this.a.k;
    o.scale.setScalar(k);
    const skels = [];
    this.meshes = [];
    o.traverse((c) => {
      if (!c.isMesh) return;
      c.material = coatMaterial(this.sp, c.material);
      c.castShadow = true;
      c.receiveShadow = false;
      c.frustumCulled = false; // границы скелетной сетки считаются по стойке: бегущий зверь из них выходит (отсекает cull)
      this.meshes.push(c);
      if (!c.isSkinnedMesh) return;
      // Зверь собран из 4–7 частей, и копия модели выдаёт каждой свой скелет — одинаковый. Тогда и кости считаются, и
      // текстура костей уходит в видеокарту на каждую часть отдельно: на стадо — 135 раз за кадр. Оставляем один на зверя.
      const sk = c.skeleton;
      const same = skels.find((q) => q.bones.length === sk.bones.length && q.bones.every((b, i) => b === sk.bones[i]) && q.boneInverses.every((m, i) => m.equals(sk.boneInverses[i])));
      if (same) c.bind(same, c.bindMatrix);
      else skels.push(sk);
    });
    this.group.add(o);
    this.model = o;
    this.mixer = new THREE.AnimationMixer(o);
    this.actions = {};
    for (const c of tpl.clips) {
      const act = this.mixer.clipAction(c);
      if (c.name === 'death') {
        act.setLoop(THREE.LoopOnce, 1);
        act.clampWhenFinished = true;
      }
      this.actions[c.name] = act;
    }
    this.neck = ['Neck1', 'Neck2', 'Neck3', 'Head'].map((n) => o.getObjectByName(n)).filter(Boolean);
    this.ready = true;
    this.group.visible = true;
    this.play(this.st, true);
    if (this.st === ST.dead) {
      // вошли в мир, когда зверь уже лежит: сразу конец движения
      const d = this.actions.death;
      if (d) d.time = d.getClip().duration;
      this.mixer.update(0.001);
    }
  }
  play(st, now = false) {
    const [name] = CLIP[st] || CLIP[ST.idle];
    const next = this.actions[name] || this.actions.idle;
    if (!next || next === this.cur) return;
    next.reset();
    next.play();
    if (this.cur) {
      if (now) this.cur.stop();
      else this.cur.crossFadeTo(next, name === 'death' ? 0.12 : name === 'run' ? 0.18 : 0.4, false);
    }
    this.cur = next;
  }
  set(row) {
    this.tx = row[2];
    this.tz = row[3];
    this.tyaw = row[4];
    if (row[5] !== this.st && this.ready) this.play(row[5]);
    this.st = row[5];
    this.v = row[6];
    this.fl = row[7];
  }
  update(dt, cam, fx = 0, fz = 0) {
    // между снимками зверь идёт своим курсом; к новому снимку подтягивается плавно
    if (this.v > 0.05 && this.st !== ST.dead && this.st !== ST.dying) {
      this.tx += Math.sin(this.tyaw) * this.v * dt;
      this.tz += Math.cos(this.tyaw) * this.v * dt;
    }
    const k = 1 - Math.exp(-9 * dt);
    this.x += (this.tx - this.x) * k;
    this.z += (this.tz - this.z) * k;
    this.yaw += angDiff(this.yaw, this.tyaw) * (1 - Math.exp(-7 * dt));
    const gy = Math.max(groundH(this.x, this.z), -0.55);
    this.y = damp(this.y, gy, 12, dt);
    this.far = Math.hypot(this.x - cam.position.x, this.z - cam.position.z);
    if (!this.ready) return;
    // по склону зверь идёт, наклонив корпус
    const L = this.a.L * 0.5;
    const fwd = groundH(this.x + Math.sin(this.yaw) * L, this.z + Math.cos(this.yaw) * L);
    const back = groundH(this.x - Math.sin(this.yaw) * L, this.z - Math.cos(this.yaw) * L);
    this.pitch = damp(this.pitch, this.st === ST.dead ? 0 : clamp(Math.atan2(back - fwd, 2 * L), -0.5, 0.5), 6, dt);
    const g = this.group;
    g.position.set(this.x, this.y, this.z);
    g.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
    const [name, rate, lift] = CLIP[this.st] || CLIP[ST.idle];
    if (this.cur) {
      let ts = rate;
      if (!rate) ts = name === 'run' ? clamp(this.v / (this.a.run * 0.9), 0.45, 1.25) * (this.st === ST.limp ? 0.8 : 1) : clamp(this.v / this.a.walk, 0.5, 1.8);
      this.cur.timeScale = ts;
    }
    // вдали и за спиной движения считаем реже: зверей два десятка, а скелет — полсотни костей
    this.skip = (this.skip || 0) + dt;
    // (fx, fz) — куда смотрит камера: зверь за спиной не виден вовсе
    const ahead = this.far < 14 || ((this.x - cam.position.x) * fx + (this.z - cam.position.z) * fz) / this.far > 0.1;
    const every = !ahead ? 0.25 : this.far > 220 ? 0.1 : this.far > 110 ? 0.05 : 0;
    if (this.skip >= every) {
      this.mixer.update(this.skip);
      this.skip = 0;
      this.lift = damp(this.lift, lift, 3, dt + every);
      if (this.lift > 0.01 && this.neck.length) {
        // насторожился или ревёт: шея поднята, голова вперёд
        const a = -0.2 * this.lift;
        for (let i = 0; i < this.neck.length - 1; i++) this.neck[i].quaternion.multiply(_q.setFromAxisAngle(X, a));
        this.neck[this.neck.length - 1].quaternion.multiply(_q.setFromAxisAngle(X, 0.42 * this.lift));
      }
    }
    const cast = this.far < 70;
    if (cast !== this.cast) {
      this.cast = cast;
      for (const m of this.meshes) m.castShadow = cast;
    }
    // В отражение попадают только те, кто у воды и недалеко: остальных зеркальная камера не видит (слой 1 — только
    // главная камера). Раньше в кадре с отражением всё стадо рисовалось второй раз, где бы оно ни было.
    this.waterT = (this.waterT || 0) - dt;
    if (this.waterT <= 0) {
      this.waterT = 0.4 + (this.id % 7) * 0.03;
      const water = this.far < 170 && (riverD(this.x, this.z) < 70 || lakeD(this.x, this.z) > -70);
      if (water !== this.water) {
        this.water = water;
        for (const m of this.meshes) m.layers.set(water ? 0 : 1);
      }
    }
  }
  /**
   * Рисовать ли зверя в этом кадре: P — шесть плоскостей пирамиды видимости (нормали внутрь). Запас — на тень (на закате
   * она вдесятеро длиннее зверя; тень дают только ближние), а у воды — на отражение: зверь над верхним краем кадра
   * может отражаться в воде, которая в кадре.
   */
  cull(P) {
    if (!this.ready) return;
    const r = this.a.L + (this.water ? 12 : this.cast ? 10 : 2);
    const cy = this.y + this.a.H * 0.6;
    let seen = true;
    for (let i = 0; i < 24 && seen; i += 4) seen = P[i] * this.x + P[i + 1] * cy + P[i + 2] * this.z + P[i + 3] >= -r;
    if (this.group.visible !== seen) this.group.visible = seen;
  }
  /** Где у зверя голова (для метки над ним), м над землёй. */
  get top() {
    return this.st === ST.dead ? this.a.H * 0.6 : this.a.H * (this.a.horns ? 1.75 : 1.4);
  }
  dispose(scene) {
    scene.remove(this.group);
    if (this.mixer) this.mixer.stopAllAction();
  }
}

/**
 * Зоны попадания в осях зверя (z — вперёд, y — вверх, метры): шары и «колбаски» между двумя точками.
 * Голова и шея — по занятию: у пасущегося зверя голова у земли.
 */
function zonesOf(b) {
  const H = b.a.H, L = b.a.L;
  const low = b.st === ST.graze || b.st === ST.drink;
  const run = b.st === ST.flee || b.st === ST.limp || b.st === ST.trot;
  const head = low ? [0, 0.22 * H, 0.66 * L] : run ? [0, 1.12 * H, 0.66 * L] : [0, 1.3 * H, 0.56 * L];
  return {
    head: { a: head, r: 0.11 * H + 0.03 },
    neck: { a: [0, 0.86 * H, 0.36 * L], b: head, r: 0.1 * H + 0.02 },
    heart: { a: [0, 0.6 * H, 0.2 * L], r: 0.105 * L + 0.045 },
    body: { a: [0, 0.74 * H, -0.36 * L], b: [0, 0.74 * H, 0.3 * L], r: 0.2 * H + 0.03 },
    legs: [[0.26 * L, 1], [-0.34 * L, 1]].map(([z]) => ({ a: [0, 0.02, z], b: [0, 0.55 * H, z], r: 0.085 * H + 0.03 }))
  };
}
/** Луч (o, d — в осях зверя) против шара или «колбаски»: расстояние до входа или −1. */
function hitCapsule(o, d, c, maxT) {
  const a = c.a, b = c.b || c.a;
  // ближайшее сближение луча с отрезком: шагаем по лучу грубо, потом уточняем
  const ax = a[0], ay = a[1], az = a[2];
  const ux = b[0] - ax, uy = b[1] - ay, uz = b[2] - az;
  const uu = ux * ux + uy * uy + uz * uz;
  const dist2 = (t) => {
    const px = o.x + d.x * t - ax, py = o.y + d.y * t - ay, pz = o.z + d.z * t - az;
    const s = uu > 1e-9 ? clamp((px * ux + py * uy + pz * uz) / uu, 0, 1) : 0;
    return (px - ux * s) ** 2 + (py - uy * s) ** 2 + (pz - uz * s) ** 2;
  };
  // зверь небольшой: достаточно пройти отрезок луча рядом с ним с шагом в полрадиуса
  const mid = clamp(-(o.x * d.x + (o.y - ay) * d.y + (o.z - az) * d.z), 0, maxT);
  const span = Math.sqrt(uu) + c.r * 2 + 0.5;
  const t0 = Math.max(0, mid - span), t1 = Math.min(maxT, mid + span);
  const r2 = c.r * c.r;
  const step = Math.max(0.03, c.r * 0.4);
  for (let t = t0; t <= t1; t += step) if (dist2(t) <= r2) return t;
  return -1;
}

/** Отпечатки: четыре вида следа и капля крови на одной картинке. */
function printsTexture() {
  return canvasTex(384, 64, (g) => {
    g.clearRect(0, 0, 384, 64);
    // примятая влажная земля под следом: мягкое пятно
    const mud = g.createRadialGradient(352, 32, 2, 352, 32, 31);
    mud.addColorStop(0, 'rgba(255,255,255,0.95)');
    mud.addColorStop(0.55, 'rgba(255,255,255,0.6)');
    mud.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = mud;
    g.fillRect(320, 0, 64, 64);
    const drop = (cx, cy, w, h, rot) => {
      g.save();
      g.translate(cx, cy);
      g.rotate(rot);
      g.beginPath();
      g.moveTo(0, -h);
      g.bezierCurveTo(w, -h * 0.5, w * 0.9, h * 0.8, 0, h);
      g.bezierCurveTo(-w * 0.9, h * 0.8, -w, -h * 0.5, 0, -h);
      g.fill();
      g.restore();
    };
    g.fillStyle = '#fff';
    // раздвоенное копыто (марал): две капли остриём вперёд
    drop(24, 32, 9, 24, -0.1);
    drop(41, 32, 9, 24, 0.1);
    // мелкое копытце (косуля)
    drop(90, 34, 6, 16, -0.12);
    drop(102, 34, 6, 16, 0.12);
    // огромное копыто (Царь-марал): шире, с отпечатками «пальцев» позади
    drop(150, 28, 11, 26, -0.12);
    drop(171, 28, 11, 26, 0.12);
    g.beginPath();
    g.arc(148, 58, 4, 0, TAU);
    g.arc(173, 58, 4, 0, TAU);
    g.fill();
    // лапа: подушка и четыре пальца с когтями
    g.beginPath();
    g.ellipse(224, 42, 12, 10, 0, 0, TAU);
    g.fill();
    for (const [dx, dy] of [[-13, -8], [-5, -17], [5, -17], [13, -8]]) {
      g.beginPath();
      g.ellipse(224 + dx, 30 + dy + 8, 4.6, 6.5, dx * 0.03, 0, TAU);
      g.fill();
    }
    // кровь: клякса
    g.beginPath();
    g.arc(288, 32, 9, 0, TAU);
    g.arc(298, 40, 5, 0, TAU);
    g.arc(279, 24, 4, 0, TAU);
    g.arc(296, 22, 3, 0, TAU);
    g.fill();
  });
}
const PRINT_UV = { hoof: 0, hoofS: 1, hoofL: 2, paw: 3, blood: 4, mud: 5 };
const PRINT_SIZE = { hoof: 0.2, hoofS: 0.11, hoofL: 0.27, paw: 0.14, blood: 0.18 };
const TRACK_VERT = /* glsl */ `
attribute vec4 aInfo; // вид отпечатка, свежесть 0…1, подсветка, кровь
varying vec2 vUv; varying vec3 vInfo;
#include <common>
#include <fog_pars_vertex>
void main() {
  vUv = vec2((uv.x + aInfo.x) / 6.0, uv.y);
  vInfo = aInfo.yzw;
  vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const TRACK_FRAG = /* glsl */ `
uniform sampler2D uMap; uniform float uTime; uniform float uLight;
varying vec2 vUv; varying vec3 vInfo;
#include <common>
#include <fog_pars_fragment>
void main() {
  float m = texture2D(uMap, vUv).a;
  if (m < 0.08) discard;
  // след — вдавленная влажная земля: темнее вокруг; кровь — тёмно-красная; прочитанный след светится
  vec3 col = mix(vec3(0.1, 0.062, 0.045), vec3(0.42, 0.03, 0.02), vInfo.z) * uLight;
  float soft = step(1.5, vInfo.z); // пятно земли под следом (vInfo.z = 2)
  col = mix(col, vec3(0.2, 0.135, 0.09) * uLight, soft);
  float a = m * mix(0.5, 0.92, vInfo.x) * mix(1.0, 0.42, soft);
  float glow = vInfo.y * (0.6 + 0.4 * sin(uTime * 3.0));
  col = mix(col, vec3(0.75, 1.0, 0.25), glow * 0.85);
  a = max(a, m * glow * 0.9);
  gl_FragColor = vec4(col, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

export class Animals {
  constructor(scene) {
    this.scene = scene;
    this.map = new Map();
    this.tracks = []; // все известные следы: { i, x, z, yaw, sp, g, t, b }
    this.trackSeq = 0;
    this.glow = null; // прочитанный след: { g — чьё стадо, from — с какого времени, until }
    this.T = 0;
    this.buildTracks();
    // модели всех видов грузим сразу: шейдеры соберутся за заставкой
    this.loaded = Promise.all([...new Set(ANIMALS.map((a) => a.model))].map((m) => loadTemplate(m).catch(() => null)));
  }
  buildTracks() {
    const N = 900;
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.rotateX(-Math.PI / 2);
    this.trackU = { uMap: { value: printsTexture() }, uTime: { value: 0 }, uLight: { value: 1 }, ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog) };
    const mat = new THREE.ShaderMaterial({ uniforms: this.trackU, vertexShader: TRACK_VERT, fragmentShader: TRACK_FRAG, transparent: true, depthWrite: false, fog: true, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    const m = new THREE.InstancedMesh(geo, mat, N);
    m.geometry.setAttribute('aInfo', new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4));
    m.count = 0;
    m.frustumCulled = false;
    m.renderOrder = 1;
    m.layers.set(1); // в отражении воды следов нет
    this.prints = m;
    this.printAt = { x: 1e9, z: 1e9, n: -1 };
    this.scene.add(m);
  }

  /** Снимок стада (строки модели): создаём новых, двигаем знакомых, убираем пропавших. */
  sync(rows) {
    const seen = new Set();
    for (const r of rows) {
      seen.add(r[0]);
      let b = this.map.get(r[0]);
      if (!b) this.map.set(r[0], (b = new Beast(this.scene, r)));
      else b.set(r);
    }
    for (const [id, b] of this.map)
      if (!seen.has(id)) {
        b.dispose(this.scene);
        this.map.delete(id);
      }
  }
  addTracks(list) {
    for (const t of list) {
      if (t.i <= this.trackSeq) continue;
      this.trackSeq = t.i;
      this.tracks.push(t);
    }
    if (this.tracks.length > 900) this.tracks.splice(0, this.tracks.length - 900);
    this.printAt.n = -1;
  }
  clear() {
    for (const b of this.map.values()) b.dispose(this.scene);
    this.map.clear();
    this.tracks = [];
    this.trackSeq = 0;
    this.glow = null;
    this.printAt.n = -1;
  }

  update(dt, T, cam, light = 1) {
    this.T = T;
    cam.getWorldDirection(_v);
    const fl = Math.hypot(_v.x, _v.z) || 1;
    const fx = _v.x / fl, fz = _v.z / fl;
    for (const b of this.map.values()) b.update(dt, cam, fx, fz);
    this.trackU.uTime.value = T;
    this.trackU.uLight.value = 0.35 + 0.65 * light;
    if (this.glow && T > this.glow.until) {
      this.glow = null;
      this.printAt.n = -1;
    }
    // отпечатки раскладываем заново, когда игрок отошёл на несколько метров или пришли новые следы
    const p = cam.position;
    if (this.printAt.n !== this.tracks.length || Math.hypot(p.x - this.printAt.x, p.z - this.printAt.z) > 4) this.layPrints(p.x, p.z);
  }
  /**
   * Кого рисовать в этом кадре. Своих границ у скелетной сетки нет, и все звери долины уходили в видеокарту каждый
   * кадр, даже те, что за спиной: два с лишним десятка зверей — полторы сотни вызовов отрисовки, а с тенью и отражением
   * — до трёхсот. На Apple M4 это стоило 2,5–5 мс кадра. Зовётся перед отрисовкой, когда камера уже стоит на месте.
   */
  cull(cam) {
    cam.updateMatrixWorld();
    const e = _m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).elements;
    const P = this.planes || (this.planes = new Float32Array(24));
    // слева, справа, снизу, сверху, дальняя, ближняя
    const put = (i, a, b, c, d) => {
      const l = Math.hypot(a, b, c) || 1;
      P[i] = a / l;
      P[i + 1] = b / l;
      P[i + 2] = c / l;
      P[i + 3] = d / l;
    };
    put(0, e[3] + e[0], e[7] + e[4], e[11] + e[8], e[15] + e[12]);
    put(4, e[3] - e[0], e[7] - e[4], e[11] - e[8], e[15] - e[12]);
    put(8, e[3] + e[1], e[7] + e[5], e[11] + e[9], e[15] + e[13]);
    put(12, e[3] - e[1], e[7] - e[5], e[11] - e[9], e[15] - e[13]);
    put(16, e[3] - e[2], e[7] - e[6], e[11] - e[10], e[15] - e[14]);
    put(20, e[3] + e[2], e[7] + e[6], e[11] + e[10], e[15] + e[14]);
    for (const b of this.map.values()) b.cull(P);
  }
  /** Ближние следы → отпечатки на земле: по четыре-шесть в ряд, левый-правый. */
  layPrints(px, pz) {
    this.printAt = { x: px, z: pz, n: this.tracks.length };
    const m = this.prints;
    const info = m.geometry.attributes.aInfo;
    const M = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    const e = new THREE.Euler();
    const max = m.instanceMatrix.count;
    let n = 0;
    const R = 62;
    for (let k = this.tracks.length - 1; k >= 0 && n < max - 8; k--) {
      const t = this.tracks[k];
      const d2 = (t.x - px) ** 2 + (t.z - pz) ** 2;
      const lit = this.glow && this.glow.g === t.g && t.t >= this.glow.from - 2 ? 1 : 0;
      if (d2 > (lit ? 150 * 150 : R * R)) continue;
      const a = ANIMAL_BY_ID[t.sp];
      const age = this.T - t.t;
      const fresh = clamp(1 - age / 1500, 0.08, 1);
      const kind = a.track[0];
      const stride = a.track[1];
      const size = PRINT_SIZE[kind] * (lit ? 1.5 : 1);
      const fx = Math.sin(t.yaw), fz = Math.cos(t.yaw);
      const rows = t.b ? 3 : 5;
      // под цепочкой отпечатков — примятая земля: след видно и в траве
      {
        const y = groundH(t.x, t.z);
        if (y > 0.02 && n < max) {
          e.set(0, t.yaw, 0);
          M.compose(_v.set(t.x, y + 0.018, t.z), q.setFromEuler(e), s.set(a.H * 0.42 + 0.22, 1, stride * 2.3 + 0.3));
          m.setMatrixAt(n, M);
          info.setXYZW(n, PRINT_UV.mud, fresh, lit, 2);
          n++;
        }
      }
      for (let i = 0; i < rows && n < max; i++) {
        const side = (i % 2 ? 1 : -1) * a.H * 0.09;
        const along = (i - rows / 2) * stride * 0.5;
        const x = t.x + fx * along + fz * side;
        const z = t.z + fz * along - fx * side;
        const y = groundH(x, z);
        if (y < -0.02) continue; // в воде следов не видно
        const blood = t.b && i === 1;
        e.set(0, t.yaw + Math.PI + (i % 2 ? 0.12 : -0.12), 0);
        const sz = blood ? PRINT_SIZE.blood * (0.7 + ((t.i * 7 + i) % 5) * 0.15) : size;
        M.compose(_v.set(x, y + 0.03, z), q.setFromEuler(e), s.set(sz * (blood ? 1 : kind === 'paw' ? 1 : 1.25), 1, sz * (blood ? 1 : 1.5)));
        m.setMatrixAt(n, M);
        info.setXYZW(n, blood ? PRINT_UV.blood : PRINT_UV[kind], blood ? 1 : fresh, lit, blood ? 1 : 0);
        n++;
      }
    }
    m.count = n;
    m.instanceMatrix.needsUpdate = true;
    info.needsUpdate = true;
  }
  /** Ближайший к точке след (не дальше r метров) или null. */
  trackNear(x, z, r = 2.2) {
    let best = null, bd = r * r;
    for (let k = this.tracks.length - 1; k >= 0; k--) {
      const t = this.tracks[k];
      const d = (t.x - x) ** 2 + (t.z - z) ** 2;
      if (d < bd && groundH(t.x, t.z) > 0) {
        bd = d;
        best = t;
      }
    }
    return best;
  }
  /** Прочитали след: подсветить следы этого стада с этого места и дальше. */
  follow(t, sec = 90) {
    this.glow = { g: t.g, from: t.t, until: this.T + sec };
    this.printAt.n = -1;
  }

  /**
   * Куда попадёт пуля на отрезке от o на длину len в сторону d (единичный вектор): ближайший живой зверь и зона.
   * Возвращает { b — зверь, zone, t — расстояние вдоль отрезка, point } или null.
   */
  raycast(o, d, len) {
    let best = null;
    const lo = new THREE.Vector3();
    const ld = new THREE.Vector3();
    for (const b of this.map.values()) {
      if (b.st === ST.dead || !b.ready) continue;
      // грубо: отрезок проходит рядом со зверем?
      const rx = b.x - o.x, ry = b.y + b.a.H * 0.7 - o.y, rz = b.z - o.z;
      const tc = clamp(rx * d.x + ry * d.y + rz * d.z, 0, len);
      const R = b.a.L * 0.9 + 0.4;
      if ((o.x + d.x * tc - b.x) ** 2 + (o.y + d.y * tc - b.y - b.a.H * 0.7) ** 2 + (o.z + d.z * tc - b.z) ** 2 > R * R) continue;
      // в оси зверя: сдвиг и поворот вокруг вертикали
      const c = Math.cos(-b.yaw), s = Math.sin(-b.yaw);
      const ox = o.x - b.x, oz = o.z - b.z;
      lo.set(ox * c + oz * s, o.y - b.y, -ox * s + oz * c);
      ld.set(d.x * c + d.z * s, d.y, -d.x * s + d.z * c);
      const Z = zonesOf(b);
      let zone = null, t = -1;
      // Зону ищем по всему пути пули сквозь зверя, а не только до конца её шага за этот кадр: иначе пуля, вошедшая
      // в корпус у самого конца шага, «не доставала» до сердца и засчитывалась в корпус. Попадание в этом кадре —
      // если до входа она успела долететь (t ≤ len).
      const reach = len + b.a.L * 2 + 1;
      const tHead = hitCapsule(lo, ld, Z.head, reach);
      const tNeck = hitCapsule(lo, ld, Z.neck, reach);
      const tBody = hitCapsule(lo, ld, Z.body, reach);
      const tHeart = hitCapsule(lo, ld, Z.heart, reach);
      if (tHead >= 0) (zone = 'head'), (t = tHead);
      if (tNeck >= 0 && (t < 0 || tNeck < t - 0.05)) (zone = 'neck'), (t = tNeck);
      if (tBody >= 0 && (t < 0 || tBody < t)) (zone = tHeart >= 0 ? 'heart' : 'body'), (t = tBody);
      else if (tHeart >= 0 && t < 0) (zone = 'heart'), (t = tHeart);
      if (t < 0) for (const leg of Z.legs) {
        const tl = hitCapsule(lo, ld, leg, reach);
        if (tl >= 0 && (t < 0 || tl < t)) (zone = 'leg'), (t = tl);
      }
      if (t >= 0 && t <= len && (!best || t < best.t)) best = { b, zone, t };
    }
    if (best) best.point = new THREE.Vector3(o.x + d.x * best.t, o.y + d.y * best.t, o.z + d.z * best.t);
    return best;
  }
  /**
   * Зверь, на которого смотрят: ближе всех к оси взгляда, в пределах угла (радианы) и дальности.
   * Возвращает { b, ang, dist } или null.
   */
  aimed(cam, maxAng, maxDist) {
    const o = cam.position;
    cam.getWorldDirection(_v);
    let best = null;
    for (const b of this.map.values()) {
      if (!b.ready) continue;
      const dx = b.x - o.x, dy = b.y + b.a.H * 0.75 - o.y, dz = b.z - o.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist > maxDist || dist < 0.5) continue;
      const ang = Math.acos(clamp((dx * _v.x + dy * _v.y + dz * _v.z) / dist, -1, 1));
      // крупного зверя вблизи можно держать не точно по центру
      const lim = maxAng + Math.atan2(b.a.L * 0.5, dist);
      if (ang < lim && (!best || ang < best.ang)) best = { b, ang, dist };
    }
    return best;
  }
  /** Ближайшая туша не дальше r метров. */
  carcassNear(x, z, r = 2.8) {
    let best = null, bd = r;
    for (const b of this.map.values()) {
      if (b.st !== ST.dead) continue;
      const d = Math.hypot(b.x - x, b.z - z);
      if (d < bd) {
        bd = d;
        best = b;
      }
    }
    return best;
  }
  stats() {
    const n = { all: this.map.size, ready: 0, dead: 0 };
    for (const b of this.map.values()) {
      if (b.ready) n.ready++;
      if (b.st === ST.dead) n.dead++;
    }
    return { ...n, tracks: this.tracks.length, prints: this.prints.count };
  }
}
export { ST, AF };
