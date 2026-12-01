// Звери, собранные кодом: заяц-беляк и глухарь → public/models/fauna/<id>.glb и записи в fauna.json.
//   node tools/beasts.mjs
// Готовых бесплатных моделей с движениями для них нет (наборы Quaternius и Kenney проверены на этапе 5), поэтому
// модель строится здесь: скелет, части тела из сплюснутых сфер и конусов с окрасом по вершинам, движения —
// ключевые кадры поворотов костей. Метры, нос смотрит в +Z, земля — y = 0 (как у моделей Quaternius после k).
// Игра принимает их как обычных зверей; baked: true в fauna.json говорит шкуре не перекрашивать (client/coat.js).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const T = path.join(ROOT, 'node_modules/three');
const THREE = await import(path.join(T, 'build/three.module.js'));
const { mergeGeometries } = await import(path.join(T, 'examples/jsm/utils/BufferGeometryUtils.js'));
const { GLTFExporter } = await import(path.join(T, 'examples/jsm/exporters/GLTFExporter.js'));
// GLTFExporter в режиме binary читает Blob через FileReader — в Node его нет
globalThis.FileReader = class {
  readAsArrayBuffer(b) { b.arrayBuffer().then((r) => ((this.result = r), this.onloadend && this.onloadend())); }
  readAsDataURL(b) { b.arrayBuffer().then((r) => ((this.result = 'data:application/octet-stream;base64,' + Buffer.from(r).toString('base64')), this.onloadend && this.onloadend())); }
};

const C = (hex) => new THREE.Color(hex);
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const E = (x, y, z) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'XYZ'));

class Rig {
  constructor() { this.bones = {}; this.list = []; this.parts = []; }
  /** Кость: имя, родитель, положение относительно родителя. */
  bone(name, parent, x, y, z) {
    const b = new THREE.Bone();
    b.name = name;
    b.position.set(x, y, z);
    if (parent) this.bones[parent].add(b);
    this.bones[name] = b;
    this.list.push(b);
    return b;
  }
  /**
   * Часть тела: geo — геометрия в мировых координатах позы покоя; bone — кость; blend — { bone, axis, a, b }:
   * вес второй кости растёт от a к b по оси (плавный сгиб в суставе); paint(p, n) — цвет вершины.
   */
  part(geo, bone, paint, blend = null) {
    const g = geo; // с индексом: нормали части гладкие (у сферы — свои), как у остальных зверей после coat.js
    if (g.attributes.uv) g.deleteAttribute('uv');
    const n = g.attributes.position.count;
    const col = new Float32Array(n * 3), si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
    const p = new THREE.Vector3(), nn = new THREE.Vector3(), c = new THREE.Color();
    const i0 = this.list.findIndex((b) => b.name === bone);
    const i1 = blend ? this.list.findIndex((b) => b.name === blend.bone) : -1;
    for (let i = 0; i < n; i++) {
      p.fromBufferAttribute(g.attributes.position, i);
      nn.fromBufferAttribute(g.attributes.normal, i);
      c.copy(paint(p, nn));
      col.set([c.r, c.g, c.b], i * 3);
      const w = blend ? sm(blend.a, blend.b, p[blend.axis]) : 0;
      si.set([i0, Math.max(0, i1), 0, 0], i * 4);
      sw.set([1 - w, w, 0, 0], i * 4);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
    this.parts.push(g);
  }
  /** Сплюснутая сфера с центром (x,y,z), полуосями (rx,ry,rz) и наклоном (ax вокруг X, ay, az). */
  ell(x, y, z, rx, ry, rz, ax = 0, ay = 0, az = 0, seg = 10) {
    const g = new THREE.SphereGeometry(1, seg, Math.max(6, Math.round(seg * 0.75)));
    g.scale(rx, ry, rz);
    g.applyQuaternion(E(ax, ay, az));
    g.translate(x, y, z);
    return g;
  }
  build(name) {
    const root = this.list[0];
    root.updateMatrixWorld(true);
    const geo = mergeGeometries(this.parts, false);
    const mat = new THREE.MeshStandardMaterial({ name: 'Coat', vertexColors: true, roughness: 0.9, metalness: 0 });
    const mesh = new THREE.SkinnedMesh(geo, mat);
    mesh.name = name;
    mesh.add(root);
    mesh.bind(new THREE.Skeleton(this.list));
    const scene = new THREE.Group();
    scene.name = name;
    scene.add(mesh);
    return scene;
  }
}

/** Движение: name, длина, кадры { кость: [[t, [x,y,z]], …] } — повороты (рад) относительно позы покоя; pos — смещения корня. */
function clip(rig, name, dur, rot, pos = {}, scl = {}) {
  const tracks = [];
  for (const [bn, keys] of Object.entries(rot)) {
    const b = rig.bones[bn];
    const base = b.quaternion.clone();
    const times = [], vals = [];
    for (const [t, [x, y, z]] of keys) {
      const q = base.clone().multiply(E(x, y, z));
      times.push(t);
      vals.push(q.x, q.y, q.z, q.w);
    }
    tracks.push(new THREE.QuaternionKeyframeTrack(bn + '.quaternion', times, vals));
  }
  for (const [bn, keys] of Object.entries(pos)) {
    const b = rig.bones[bn];
    const times = [], vals = [];
    for (const [t, [x, y, z]] of keys) (times.push(t), vals.push(b.position.x + x, b.position.y + y, b.position.z + z));
    tracks.push(new THREE.VectorKeyframeTrack(bn + '.position', times, vals));
  }
  for (const [bn, keys] of Object.entries(scl)) {
    const times = [], vals = [];
    for (const [t, [x, y, z]] of keys) (times.push(t), vals.push(x, y, z));
    tracks.push(new THREE.VectorKeyframeTrack(bn + '.scale', times, vals));
  }
  return new THREE.AnimationClip(name, dur, tracks);
}
/** Колебание: кадры одного цикла по фазам 0…1 (последний = первому — петля без шва). */
const cyc = (dur, n, f) => Array.from({ length: n + 1 }, (_, i) => [+(dur * i / n).toFixed(4), f((i % n) / n * Math.PI * 2)]);

// ───────────── заяц-беляк (осенний мех: серо-бурый, брюхо светлое, кончики ушей чёрные) ─────────────
function hare() {
  const r = new Rig();
  r.bone('Hips', null, 0, 0.17, -0.1);
  r.bone('Spine', 'Hips', 0, 0.015, 0.1);
  r.bone('Chest', 'Spine', 0, 0.005, 0.1);
  r.bone('Neck', 'Chest', 0, 0.05, 0.07);
  r.bone('Head', 'Neck', 0, 0.045, 0.04);
  r.bone('EarL', 'Head', 0.022, 0.035, -0.015);
  r.bone('EarR', 'Head', -0.022, 0.035, -0.015);
  r.bone('Tail', 'Hips', 0, 0.035, -0.11);
  for (const [s, k] of [['L', 1], ['R', -1]]) {
    r.bone('Thigh' + s, 'Hips', 0.055 * k, -0.01, -0.01);
    r.bone('Shin' + s, 'Thigh' + s, 0, -0.07, 0.05);
    r.bone('Foot' + s, 'Shin' + s, 0, -0.07, -0.035);
    r.bone('Arm' + s, 'Chest', 0.038 * k, -0.05, 0.02);
    r.bone('Paw' + s, 'Arm' + s, 0, -0.1, 0.012);
  }
  const fur = C('#a08a70'), back = C('#6c5a46'), belly = C('#e6ddcf'), leg = C('#b4a58f'), tip = C('#16120f'), black = C('#0b0a09'), nose = C('#5e4540'), white = C('#f3efe8');
  const coat = (cy) => (p) => fur.clone().lerp(back, sm(cy + 0.02, cy + 0.08, p.y) * 0.8).lerp(belly, sm(cy - 0.01, cy - 0.07, p.y) * 0.9);
  r.part(r.ell(0, 0.195, -0.04, 0.082, 0.092, 0.2, 0.12, 0, 0, 14), 'Hips', coat(0.19), { bone: 'Chest', axis: 'z', a: -0.06, b: 0.1 });
  r.part(r.ell(0, 0.2, -0.11, 0.088, 0.085, 0.1, 0, 0, 0, 10), 'Hips', coat(0.2)); // круп
  r.part(r.ell(0, 0.245, 0.165, 0.045, 0.055, 0.055, -0.5), 'Neck', coat(0.245));
  r.part(r.ell(0, 0.284, 0.228, 0.05, 0.054, 0.074, 0.15), 'Head', coat(0.27));
  r.part(r.ell(0, 0.268, 0.283, 0.028, 0.028, 0.03), 'Head', (p) => fur.clone().lerp(belly, 0.35));
  r.part(r.ell(0, 0.272, 0.31, 0.008, 0.007, 0.006, 0, 0, 0, 6), 'Head', () => nose);
  for (const k of [1, -1]) {
    r.part(r.ell(0.033 * k, 0.293, 0.248, 0.011, 0.012, 0.011, 0, 0, 0, 6), 'Head', () => black);
    // ухо: длинное, отведено назад; кончик чёрный
    r.part(r.ell(0.027 * k, 0.39, 0.21, 0.016, 0.085, 0.027, -0.25, 0, -0.1 * k, 8), k > 0 ? 'EarL' : 'EarR', (p) => fur.clone().lerp(belly, 0.15).lerp(tip, sm(0.44, 0.46, p.y)));
    r.part(r.ell(0.06 * k, 0.15, -0.1, 0.046, 0.085, 0.09, 0.25), k > 0 ? 'ThighL' : 'ThighR', coat(0.15));
    r.part(r.ell(0.062 * k, 0.075, -0.065, 0.026, 0.058, 0.032, 0.45), k > 0 ? 'ShinL' : 'ShinR', () => leg);
    r.part(r.ell(0.06 * k, 0.018, -0.07, 0.02, 0.014, 0.058), k > 0 ? 'FootL' : 'FootR', () => leg.clone().lerp(belly, 0.5));
    r.part(r.ell(0.042 * k, 0.15, 0.115, 0.032, 0.05, 0.036, -0.1), k > 0 ? 'ArmL' : 'ArmR', coat(0.15)); // плечо
    r.part(r.ell(0.042 * k, 0.085, 0.13, 0.022, 0.07, 0.024, -0.05), k > 0 ? 'ArmL' : 'ArmR', () => leg);
    r.part(r.ell(0.038 * k, 0.022, 0.15, 0.018, 0.013, 0.028), k > 0 ? 'PawL' : 'PawR', () => leg.clone().lerp(belly, 0.5));
  }
  r.part(r.ell(0, 0.215, -0.225, 0.03, 0.03, 0.028, 0, 0, 0, 8), 'Tail', () => white);
  const s = r.build('hare');
  const ears = (a) => ({ EarL: a, EarR: a });
  const clips = [
    clip(r, 'idle', 3, {
      Neck: [[0, [0, 0, 0]], [1.2, [0, 0.25, 0]], [2.2, [0, -0.15, 0]], [3, [0, 0, 0]]],
      ...Object.fromEntries(Object.entries(ears(null)).map(([k]) => [k, [[0, [0, 0, 0]], [1.3, [0, 0, 0]], [1.45, [0.35, 0, 0]], [1.6, [0, 0, 0]], [3, [0, 0, 0]]]]))
    }, { Hips: [[0, [0, -0.02, 0]], [1.5, [0, -0.015, 0]], [3, [0, -0.02, 0]]] }),
    clip(r, 'look', 3, { Spine: [[0, [-0.55, 0, 0]], [3, [-0.55, 0, 0]]], Neck: [[0, [-0.2, 0, 0]], [1.4, [-0.2, 0.3, 0]], [3, [-0.2, 0, 0]]], EarL: [[0, [-0.15, 0, 0]], [3, [-0.15, 0, 0]]], EarR: [[0, [-0.15, 0, 0]], [3, [-0.15, 0, 0]]], ArmL: [[0, [0.5, 0, 0]], [3, [0.5, 0, 0]]], ArmR: [[0, [0.5, 0, 0]], [3, [0.5, 0, 0]]] },
      { Hips: [[0, [0, 0.0, -0.02]], [3, [0, 0.0, -0.02]]] }),
    clip(r, 'eat', 2.4, { Neck: cyc(2.4, 8, (a) => [0.55 + 0.06 * Math.sin(a * 4), 0, 0]), Head: cyc(2.4, 8, (a) => [0.15 + 0.08 * Math.sin(a * 8), 0, 0]) }, { Hips: [[0, [0, -0.02, 0]], [2.4, [0, -0.02, 0]]] }),
    clip(r, 'low', 3, { Neck: [[0, [0.25, 0, 0]], [3, [0.25, 0, 0]]], EarL: [[0, [1.15, 0, 0.1]], [3, [1.15, 0, 0.1]]], EarR: [[0, [1.15, 0, -0.1]], [3, [1.15, 0, -0.1]]] }, { Hips: [[0, [0, -0.05, 0]], [3, [0, -0.05, 0]]] }),
    // шаг — неспешные прыжки: задние ноги толкают, спина выгибается
    clip(r, 'walk', 0.6, {
      Spine: cyc(0.6, 8, (a) => [0.12 * Math.sin(a), 0, 0]),
      ThighL: cyc(0.6, 8, (a) => [-0.55 * Math.sin(a), 0, 0]), ThighR: cyc(0.6, 8, (a) => [-0.55 * Math.sin(a + 0.25), 0, 0]),
      ShinL: cyc(0.6, 8, (a) => [0.4 * Math.max(0, Math.sin(a)), 0, 0]), ShinR: cyc(0.6, 8, (a) => [0.4 * Math.max(0, Math.sin(a + 0.25)), 0, 0]),
      ArmL: cyc(0.6, 8, (a) => [0.5 * Math.sin(a + Math.PI), 0, 0]), ArmR: cyc(0.6, 8, (a) => [0.5 * Math.sin(a + Math.PI + 0.3), 0, 0]),
      Neck: cyc(0.6, 8, (a) => [0.08 * Math.sin(a + 1), 0, 0])
    }, { Hips: cyc(0.6, 8, (a) => [0, 0.03 * Math.max(0, Math.sin(a)), 0]) }),
    // бег — длинные скачки: тело вытягивается и собирается, уши прижаты
    clip(r, 'run', 0.4, {
      Spine: cyc(0.4, 8, (a) => [0.32 * Math.sin(a), 0, 0]), Chest: cyc(0.4, 8, (a) => [0.15 * Math.sin(a + 0.5), 0, 0]),
      ThighL: cyc(0.4, 8, (a) => [-1.05 * Math.sin(a), 0, 0]), ThighR: cyc(0.4, 8, (a) => [-1.05 * Math.sin(a + 0.15), 0, 0]),
      ShinL: cyc(0.4, 8, (a) => [0.7 * Math.max(0, Math.sin(a)), 0, 0]), ShinR: cyc(0.4, 8, (a) => [0.7 * Math.max(0, Math.sin(a + 0.15)), 0, 0]),
      ArmL: cyc(0.4, 8, (a) => [0.95 * Math.sin(a + Math.PI), 0, 0]), ArmR: cyc(0.4, 8, (a) => [0.95 * Math.sin(a + Math.PI + 0.2), 0, 0]),
      EarL: [[0, [1.0, 0, 0]], [0.4, [1.0, 0, 0]]], EarR: [[0, [1.0, 0, 0]], [0.4, [1.0, 0, 0]]]
    }, { Hips: cyc(0.4, 8, (a) => [0, 0.07 * Math.max(0, Math.sin(a)), 0]) }),
    clip(r, 'death', 1.0, { Hips: [[0, [0, 0, 0]], [0.35, [0, 0, 0.9]], [0.7, [0, 0, 1.5]], [1, [0, 0, 1.45]]], Neck: [[0, [0, 0, 0]], [1, [0.3, 0, 0.3]]], EarL: [[0, [0, 0, 0]], [1, [1.0, 0, 0]]], EarR: [[0, [0, 0, 0]], [1, [1.0, 0, 0]]], ThighL: [[0, [0, 0, 0]], [1, [-0.8, 0, 0]]], ArmL: [[0, [0, 0, 0]], [1, [0.7, 0, 0]]] },
      { Hips: [[0, [0, 0, 0]], [0.6, [0, -0.06, 0]], [1, [0, -0.08, 0]]] })
  ];
  return { scene: s, clips };
}

// ───────────── глухарь (петух: тёмно-серый, бурые крылья, зелёный отлив груди, красные брови, светлый клюв) ─────────────
function grouse() {
  const r = new Rig();
  r.bone('Body', null, 0, 0.3, 0);
  r.bone('Neck', 'Body', 0, 0.09, 0.12);
  r.bone('Head', 'Neck', 0, 0.1, 0.035);
  r.bone('Tail', 'Body', 0, 0.03, -0.17);
  for (const [s, k] of [['L', 1], ['R', -1]]) {
    r.bone('Wing' + s, 'Body', 0.1 * k, 0.06, 0.06);
    r.bone('WingTip' + s, 'Wing' + s, 0.0, -0.06, -0.16);
    r.bone('Leg' + s, 'Body', 0.045 * k, -0.11, 0.0);
    r.bone('Foot' + s, 'Leg' + s, 0, -0.17, 0.015);
  }
  const slate = C('#4d5157'), dark = C('#2b2d31'), breast = C('#2b6a4c'), wing = C('#7a5f40'), wing2 = C('#5a4630'), red = C('#e2262c'), beak = C('#efe6cf'), black = C('#070707'), grey = C('#7d7f82'), spot = C('#f1eee8');
  r.part(r.ell(0, 0.3, 0, 0.125, 0.13, 0.21, 0.12, 0, 0, 12), 'Body', (p, n) => slate.clone().lerp(breast, sm(0.05, 0.2, p.z) * sm(0.36, 0.24, p.y) * 0.9).lerp(dark, sm(0.3, 0.2, p.y) * 0.5));
  r.part(r.ell(0, 0.43, 0.135, 0.055, 0.095, 0.06, -0.3), 'Neck', (p) => slate.clone().lerp(breast, sm(0.45, 0.38, p.y) * 0.7), { bone: 'Head', axis: 'y', a: 0.47, b: 0.51 });
  // «борода» под клювом
  r.part(r.ell(0, 0.47, 0.19, 0.022, 0.03, 0.02, 0.5, 0, 0, 6), 'Head', () => dark);
  r.part(r.ell(0, 0.515, 0.16, 0.048, 0.048, 0.058, 0.1), 'Head', () => slate);
  r.part((() => { const g = new THREE.ConeGeometry(0.02, 0.055, 7); g.rotateX(Math.PI / 2); g.translate(0, 0.505, 0.235); return g; })(), 'Head', () => beak);
  for (const k of [1, -1]) {
    r.part(r.ell(0.037 * k, 0.532, 0.18, 0.017, 0.012, 0.027, 0, 0, 0.2 * k, 7), 'Head', () => red); // бровь
    r.part(r.ell(0.04 * k, 0.518, 0.188, 0.008, 0.008, 0.008, 0, 0, 0, 5), 'Head', () => black);
    // крыло: сложено вдоль бока; бурое, с белым пятном у плеча
    r.part(r.ell(0.115 * k, 0.32, 0.0, 0.03, 0.085, 0.16, 0.18, 0, 0, 10), k > 0 ? 'WingL' : 'WingR', (p) => wing.clone().lerp(spot, sm(0.37, 0.39, p.y) * sm(0.06, 0.09, p.z)).lerp(wing2, sm(0.3, 0.25, p.y) * 0.5));
    r.part(r.ell(0.112 * k, 0.29, -0.15, 0.022, 0.06, 0.12, 0.35, 0, 0, 8), k > 0 ? 'WingTipL' : 'WingTipR', () => wing2);
    r.part(r.ell(0.045 * k, 0.17, 0.005, 0.034, 0.075, 0.04, 0.1, 0, 0, 7), k > 0 ? 'LegL' : 'LegR', () => dark);
    r.part(r.ell(0.045 * k, 0.07, 0.012, 0.013, 0.058, 0.014, 0, 0, 0, 6), k > 0 ? 'LegL' : 'LegR', () => grey); // цевка, оперённая сверху
    r.part(r.ell(0.045 * k, 0.015, 0.035, 0.018, 0.011, 0.05, 0, 0, 0, 6), k > 0 ? 'FootL' : 'FootR', () => grey);
  }
  // хвост — веер: в покое сложен (узкий, вниз-назад), на току поднят и раскрыт (масштаб по X)
  const fan = new THREE.CircleGeometry(0.2, 12, Math.PI, Math.PI);
  fan.rotateX(-Math.PI / 2 - 0.25);
  fan.rotateZ(Math.PI);
  fan.translate(0, 0.33, -0.17);
  // изнанка, чтобы веер был виден с обеих сторон: та же пластина с обратным порядком вершин и нормалями
  const fanBack = fan.clone();
  const ia = fanBack.index.array;
  for (let i = 0; i < ia.length; i += 3) [ia[i + 1], ia[i + 2]] = [ia[i + 2], ia[i + 1]];
  const na = fanBack.attributes.normal;
  for (let i = 0; i < na.count; i++) na.setXYZ(i, -na.getX(i), -na.getY(i), -na.getZ(i));
  for (const g of [fan, fanBack]) {
    r.part(g, 'Tail', (p) => {
      const d = Math.hypot(p.x, p.z + 0.17);
      return dark.clone().lerp(spot, sm(0.16, 0.19, d) * (Math.abs(Math.sin(Math.atan2(p.x, -(p.z + 0.17)) * 7)) > 0.6 ? 0.85 : 0.2));
    });
  }
  const s = r.build('grouse');
  const tailFold = [0.42, 1, 1], tailOpen = [1.05, 1, 1];
  const clips = [
    clip(r, 'idle', 3, { Neck: [[0, [0, 0, 0]], [1.0, [0, 0.4, 0]], [2.0, [0, -0.3, 0]], [3, [0, 0, 0]]], Tail: [[0, [0.15, 0, 0]], [3, [0.15, 0, 0]]] }, {}, { Tail: [[0, tailFold], [3, tailFold]] }),
    clip(r, 'look', 3, { Neck: [[0, [-0.35, 0, 0]], [1.5, [-0.35, 0.35, 0]], [3, [-0.35, 0, 0]]], Head: [[0, [0.15, 0, 0]], [3, [0.15, 0, 0]]], Tail: [[0, [0.15, 0, 0]], [3, [0.15, 0, 0]]] }, {}, { Tail: [[0, tailFold], [3, tailFold]] }),
    clip(r, 'eat', 2, { Neck: cyc(2, 8, (a) => [0.75 + 0.25 * Math.sin(a * 2), 0, 0]), Head: cyc(2, 8, (a) => [0.3 + 0.2 * Math.sin(a * 4), 0, 0]), Body: [[0, [0.2, 0, 0]], [2, [0.2, 0, 0]]] }, {}, { Tail: [[0, tailFold], [2, tailFold]] }),
    clip(r, 'low', 3, { Body: [[0, [0.05, 0, 0]], [3, [0.05, 0, 0]]], Neck: [[0, [0.5, 0, 0]], [3, [0.5, 0, 0]]] }, { Body: [[0, [0, -0.08, 0]], [3, [0, -0.08, 0]]] }, { Tail: [[0, tailFold], [3, tailFold]] }),
    clip(r, 'walk', 0.8, {
      Body: cyc(0.8, 8, (a) => [0, 0, 0.06 * Math.sin(a)]), Neck: cyc(0.8, 8, (a) => [0.12 * Math.sin(a * 2), 0, 0]),
      LegL: cyc(0.8, 8, (a) => [0.55 * Math.sin(a), 0, 0]), LegR: cyc(0.8, 8, (a) => [-0.55 * Math.sin(a), 0, 0])
    }, { Body: cyc(0.8, 8, (a) => [0, 0.012 * Math.abs(Math.sin(a)), 0]) }, { Tail: [[0, tailFold], [0.8, tailFold]] }),
    clip(r, 'run', 0.46, {
      Body: cyc(0.46, 8, (a) => [0.25, 0, 0.08 * Math.sin(a)]), Neck: cyc(0.46, 8, (a) => [-0.2 + 0.1 * Math.sin(a * 2), 0, 0]),
      LegL: cyc(0.46, 8, (a) => [0.8 * Math.sin(a), 0, 0]), LegR: cyc(0.46, 8, (a) => [-0.8 * Math.sin(a), 0, 0]),
      WingL: cyc(0.46, 8, (a) => [0, 0, 0.3 + 0.2 * Math.sin(a * 2)]), WingR: cyc(0.46, 8, (a) => [0, 0, -0.3 - 0.2 * Math.sin(a * 2)])
    }, {}, { Tail: [[0, tailFold], [0.46, tailFold]] }),
    // полёт: крылья раскрыты и бьют часто, ноги поджаты, хвост приоткрыт
    clip(r, 'fly', 0.32, {
      WingL: cyc(0.32, 8, (a) => [0, 0, 1.15 + 0.6 * Math.sin(a)]), WingR: cyc(0.32, 8, (a) => [0, 0, -1.15 - 0.6 * Math.sin(a)]),
      WingTipL: cyc(0.32, 8, (a) => [0.9, 0, 0.35 * Math.sin(a - 0.6)]), WingTipR: cyc(0.32, 8, (a) => [0.9, 0, -0.35 * Math.sin(a - 0.6)]),
      LegL: [[0, [-1.2, 0, 0]], [0.32, [-1.2, 0, 0]]], LegR: [[0, [-1.2, 0, 0]], [0.32, [-1.2, 0, 0]]],
      Neck: [[0, [-0.25, 0, 0]], [0.32, [-0.25, 0, 0]]], Body: cyc(0.32, 8, (a) => [-0.05 + 0.03 * Math.sin(a), 0, 0])
    }, {}, { Tail: [[0, [0.7, 1, 1]], [0.32, [0.7, 1, 1]]] }),
    // ток: хвост веером вверх, шея вытянута, клюв вверх, крылья приспущены; щелчки — кивки, «точение» — дрожь
    clip(r, 'sing', 4, {
      Tail: [[0, [-1.25, 0, 0]], [4, [-1.25, 0, 0]]],
      Neck: [[0, [-0.55, 0, 0]], [0.5, [-0.45, 0, 0]], [1.0, [-0.55, 0, 0]], [1.5, [-0.45, 0, 0]], [2.0, [-0.55, 0, 0]], [2.3, [-0.5, 0, 0]], [2.6, [-0.65, 0, 0]], [4, [-0.55, 0, 0]]],
      Head: cyc(4, 16, (a) => [-0.45 + (a > Math.PI * 1.25 ? 0.06 * Math.sin(a * 24) : 0.08 * Math.sin(a * 4)), 0, 0]),
      WingL: [[0, [0, 0, -0.25]], [4, [0, 0, -0.25]]], WingR: [[0, [0, 0, 0.25]], [4, [0, 0, 0.25]]],
      Body: [[0, [-0.12, 0, 0]], [4, [-0.12, 0, 0]]]
    }, {}, { Tail: [[0, tailOpen], [4, tailOpen]] }),
    clip(r, 'death', 1.0, { Body: [[0, [0, 0, 0]], [0.4, [0.3, 0, 0.9]], [1, [0.2, 0, 1.45]]], WingL: [[0, [0, 0, 0]], [1, [0, 0, 1.2]]], Neck: [[0, [0, 0, 0]], [1, [0.6, 0, 0.4]]] },
      { Body: [[0, [0, 0, 0]], [1, [0, -0.17, 0]]] }, { Tail: [[0, tailFold], [1, [0.7, 1, 1]]] })
  ];
  return { scene: s, clips };
}

const { NodeIO } = await import('@gltf-transform/core');
const { ALL_EXTENSIONS } = await import('@gltf-transform/extensions');
const { dedup, prune, resample, meshopt } = await import('@gltf-transform/functions');
const { MeshoptEncoder } = await import('meshoptimizer');
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const OUT = path.join(ROOT, 'public/models/fauna');
const infoPath = path.join(OUT, 'fauna.json');
const info = JSON.parse(fs.readFileSync(infoPath, 'utf8'));
for (const [id, make] of [['hare', hare], ['grouse', grouse]]) {
  const { scene, clips } = make();
  scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(scene);
  const glb = await new Promise((ok, no) => new GLTFExporter().parse(scene, ok, no, { binary: true, animations: clips }));
  const file = `models/fauna/${id}.glb`;
  // сжатие, как у моделей Quaternius (tools/animals.js): прорежённые ключи движений и meshopt
  const doc = await io.readBinary(new Uint8Array(glb));
  await doc.transform(dedup(), prune(), resample(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  const packed = await io.writeBinary(doc);
  fs.writeFileSync(path.join(ROOT, 'public', file), Buffer.from(packed));
  info[id] = {
    file, lo: box.min.toArray().map((v) => +v.toFixed(3)), hi: box.max.toArray().map((v) => +v.toFixed(3)),
    clips: Object.fromEntries(clips.map((c) => [c.name, +c.duration.toFixed(2)])), mats: ['Coat'], baked: true
  };
  let tris = 0;
  scene.traverse((o) => o.isMesh && (tris += o.geometry.attributes.position.count / 3));
  console.log(`${file}: ${(packed.byteLength / 1024).toFixed(0)} КБ (было ${(glb.byteLength / 1024).toFixed(0)}), ${tris} треугольников, движения: ${clips.map((c) => c.name).join(' ')}, размер ${box.getSize(new THREE.Vector3()).toArray().map((v) => v.toFixed(2)).join('×')} м`);
}
fs.writeFileSync(infoPath, JSON.stringify(info));
