globalThis.self = globalThis;
// Медведь, кабан, лось и рысь из Tripo → public/models/fauna/<id>.glb и записи в fauna.json.
//   node tools/beasts-tripo.mjs [bear] [boar] [moose] [lynx]        (без имён — все)
// Исходник — модель Tripo со скелетом четвероногого и его походкой: art/tripo/raw/beast-<id>-walk.glb (вне репозитория;
// делается так: node tools/tripo.mjs concept|model|rig|anim beast-<id>, описания — art/models.json).
// Здесь модель приводится к виду остальных зверей:
//  - окрас: базовая текстура Tripo переносится в цвет вершин — общий материал шкуры (client/coat.js), без нового шейдера;
//  - нос смотрит в +Z, размеры в метрах (длина — len), земля — y = 0;
//  - походка Tripo растягивается по времени так, чтобы на шаге зверя лапы не скользили по земле;
//  - остальные движения (стойка, осмотр, кормёжка, водопой, бег, смерть) у Tripo для четвероногих не продаются —
//    они строятся здесь: повороты костей вокруг осей модели (вперёд, вверх, вбок), бег — из походки, быстрее и шире.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const T = path.join(ROOT, 'node_modules/three');
const THREE = await import(path.join(T, 'build/three.module.js'));
const { GLTFLoader } = await import(path.join(T, 'examples/jsm/loaders/GLTFLoader.js'));
const { GLTFExporter } = await import(path.join(T, 'examples/jsm/exporters/GLTFExporter.js'));
globalThis.FileReader = class {
  readAsArrayBuffer(b) { b.arrayBuffer().then((r) => ((this.result = r), this.onloadend && this.onloadend())); }
  readAsDataURL(b) { b.arrayBuffer().then((r) => ((this.result = 'data:application/octet-stream;base64,' + Buffer.from(r).toString('base64')), this.onloadend && this.onloadend())); }
};
const sharp = (await import('sharp')).default;
const { NodeIO } = await import('@gltf-transform/core');
const { ALL_EXTENSIONS } = await import('@gltf-transform/extensions');
const { dedup, prune, resample, meshopt } = await import('@gltf-transform/functions');
const { MeshoptEncoder, MeshoptDecoder } = await import('meshoptimizer');
await MeshoptEncoder.ready;
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });

// len — длина зверя от носа до хвоста, м (у модели Tripo — 1); walk — скорость шага, м/с (как в shared/data.js);
// foot — по какой кости мерить скольжение лап; head — кости головы (шея и голова), их и поворачиваем;
// grazeH — насколько опустить голову к земле (рад); tail — хвост (машет в стойке); stride — во сколько раз шире шаг Tripo
// fwd: 'auto' — куда смотрит модель, считается по скелету (от задних лап к передним): у медведя и кабана Tripo отдал
// модель носом в +X, а лось и рысь лежат в файле так, как их нарисовал образец — носом в +Z и вполоборота
const BEASTS = {
  bear: { len: 2.0, walk: 1.0, stride: 1.4, foot: '0_Left_Limb_3', head: ['Head_0', 'Head_1'], grazeH: [-0.75, -0.3], tail: [] },
  boar: { len: 1.5, walk: 0.9, stride: 1.4, foot: '0_Left_Limb_4', head: ['Head_0'], grazeH: [-0.95], tail: ['Tail_0', 'Tail_1'], ears: ['bone_7', 'bone_8'] },
  moose: {
    len: 2.8, walk: 1.3, stride: 1.35, foot: '0_Left_Limb_4', head: ['Head_0', 'Head_1'], grazeH: [-0.6, -0.3], tail: ['bone_29', 'bone_30'], fwd: 'auto',
    // у лося Tripo нарисовал белый «зайчий» хвост: у настоящего он короткий и тёмный, как спина
    fixTail: (mesh, F, lo, hi) => {
      const pos = mesh.geometry.attributes.position, col = mesh.geometry.attributes.color;
      if (!col) return;
      const p = new THREE.Vector3();
      let n = 0;
      for (let i = 0; i < pos.count; i++) {
        p.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
        if (p.dot(F) > lo + 0.09 * (hi - lo) || p.y < 0.5) continue;
        const l = 0.2126 * col.getX(i) + 0.7152 * col.getY(i) + 0.0722 * col.getZ(i);
        if (l < 0.12) continue;
        col.setXYZ(i, 0.034, 0.022, 0.016);
        n++;
      }
      console.log(`  хвост: перекрашено ${n} вершин`);
    }
  },
  lynx: { len: 1.1, walk: 1.0, stride: 1.3, foot: '1_Left_Limb_3', head: ['Head_0', 'Head_1'], grazeH: [-0.7, -0.35], tail: ['bone_22', 'bone_23'], fwd: 'auto' }
};

const lin = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));

/** Модель Tripo → GLB без текстур: окрас базовой текстуры перенесён в цвет вершин (COLOR_0). */
async function bakeColors(file) {
  const doc = await io.read(file);
  const root = doc.getRoot();
  const prim = root.listMeshes()[0].listPrimitives()[0];
  const mat = prim.getMaterial();
  const img = mat.getBaseColorTexture().getImage();
  // текстура уменьшается до 512: цвет вершины — среднее по пятну вокруг неё, без шума отдельных шерстинок
  const S = 512;
  const { data } = await sharp(Buffer.from(img)).resize(S, S, { kernel: 'cubic' }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const uv = prim.getAttribute('TEXCOORD_0').getArray();
  const n = uv.length / 2;
  const col = new Float32Array(n * 3);
  const px = (x, y, c) => data[(Math.min(S - 1, Math.max(0, y)) * S + Math.min(S - 1, Math.max(0, x))) * 3 + c];
  for (let i = 0; i < n; i++) {
    const fx = uv[i * 2] * S - 0.5, fy = uv[i * 2 + 1] * S - 0.5;
    const x0 = Math.floor(fx), y0 = Math.floor(fy), ax = fx - x0, ay = fy - y0;
    for (let c = 0; c < 3; c++) {
      const v = (px(x0, y0, c) * (1 - ax) + px(x0 + 1, y0, c) * ax) * (1 - ay) + (px(x0, y0 + 1, c) * (1 - ax) + px(x0 + 1, y0 + 1, c) * ax) * ay;
      col[i * 3 + c] = lin(v / 255);
    }
  }
  const acc = doc.createAccessor().setType('VEC3').setArray(col).setBuffer(root.listBuffers()[0]);
  prim.setAttribute('COLOR_0', acc);
  prim.setAttribute('TEXCOORD_0', null);
  mat.setBaseColorTexture(null).setNormalTexture(null).setMetallicRoughnessTexture(null).setName('Coat');
  for (const t of root.listTextures()) t.dispose();
  return io.writeBinary(doc);
}

const V = (x, y, z) => new THREE.Vector3(x, y, z);
// оси модели: x — вперёд (нос), y — вверх, z — вправо. У медведя и кабана это оси файла Tripo; у лося и рыси — свои (fwd)
let AX = { x: V(1, 0, 0), y: V(0, 1, 0), z: V(0, 0, 1) };
const Q = (axis, a) => new THREE.Quaternion().setFromAxisAngle(AX[axis], a);

async function build(id) {
  const B = BEASTS[id];
  const glb = await bakeColors(path.join(ROOT, `art/tripo/raw/beast-${id}-walk.glb`));
  const gltf = await new Promise((ok, no) => new GLTFLoader().parse(glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength), '', ok, no));
  const scene = gltf.scene;
  scene.updateMatrixWorld(true);
  const bones = {};
  scene.traverse((o) => o.isBone && (bones[o.name.replace(/^tripo/, '')] = o));
  const mesh = scene.getObjectByProperty('isSkinnedMesh', true);
  const rootBone = bones.Root;
  // куда смотрит модель: от середины задних лап к середине передних (в плоскости земли)
  AX = { x: V(1, 0, 0), y: V(0, 1, 0), z: V(0, 0, 1) };
  if (B.fwd === 'auto') {
    const mid = (re) => {
      const v = V(0, 0, 0);
      let n = 0;
      for (const [k, b] of Object.entries(bones)) if (re.test(k)) (v.add(b.getWorldPosition(V(0, 0, 0))), n++);
      return v.multiplyScalar(1 / Math.max(1, n));
    };
    const f = mid(/^0_(Left|Right)_Limb_0$/).sub(mid(/^1_(Left|Right)_Limb_0$/));
    f.y = 0;
    f.normalize();
    AX = { x: f, y: V(0, 1, 0), z: f.clone().cross(V(0, 1, 0)).normalize() };
  }
  const F = AX.x;
  // длина зверя вдоль «вперёд» в единицах модели: под неё подгоняется масштаб (len — в метрах)
  let lo = Infinity, hi = -Infinity;
  {
    const pos = mesh.geometry.attributes.position, p = V(0, 0, 0);
    for (let i = 0; i < pos.count; i++) {
      const d = p.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld).dot(F);
      lo = Math.min(lo, d);
      hi = Math.max(hi, d);
    }
  }
  const scale = B.fwd === 'auto' ? B.len / (hi - lo) : B.len;
  if (B.fixTail) B.fixTail(mesh, F, lo, hi);
  // покой: локальный поворот и место каждой кости, её поворот в осях модели
  const REST = {};
  for (const [k, b] of Object.entries(bones)) REST[k] = { q: b.quaternion.clone(), p: b.position.clone(), W: b.getWorldQuaternion(new THREE.Quaternion()) };
  /** Локальный поворот кости k, повёрнутой вокруг осей модели на R (кватернион в осях модели) — от покоя. */
  const turned = (k, R) => {
    const W = REST[k].W;
    return REST[k].q.clone().multiply(W.clone().invert().multiply(R).multiply(W));
  };

  /** Шире: повороты костей от покоя к позе — в f раз дальше (только кости, которые проходят test). */
  const widen = (q, key, f) => {
    const dq = REST[key].q.clone().invert().multiply(q);
    const ang = 2 * Math.acos(Math.min(1, Math.abs(dq.w)));
    if (ang < 1e-5) return q;
    const ax = V(dq.x, dq.y, dq.z).normalize().multiplyScalar(Math.sign(dq.w) || 1);
    return q.copy(REST[key].q).multiply(new THREE.Quaternion().setFromAxisAngle(ax, ang * f));
  };

  // ── походка Tripo: шаг у неё короткий и частый — ноги ходят шире (×stride); потом — сколько шагов в клипе
  // и с какой скоростью лапа идёт назад, стоя на земле ──
  const walk = gltf.animations[0];
  walk.name = 'walk';
  for (const tr of walk.tracks) {
    const key = tr.name.replace(/\.quaternion$/, '').replace(/^tripo/, '');
    if (!tr.name.endsWith('.quaternion') || !/Limb/.test(key)) continue;
    const v = Float32Array.from(tr.values);
    const q = new THREE.Quaternion();
    for (let i = 0; i < v.length; i += 4) widen(q.fromArray(v, i), key, B.stride).toArray(v, i);
    tr.values = v;
  }
  const mixer = new THREE.AnimationMixer(scene);
  mixer.clipAction(walk).play();
  const foot = bones[B.foot];
  const S = [];
  for (let t = 0; t <= walk.duration + 1e-6; t += 1 / 60) {
    mixer.setTime(t);
    scene.updateMatrixWorld(true);
    const p = foot.getWorldPosition(new THREE.Vector3());
    S.push([t, p.dot(F), p.y]);
  }
  mixer.stopAllAction();
  const ymin = Math.min(...S.map((s) => s[2]));
  let back = 0, backT = 0, steps = 0, was = false;
  for (let i = 1; i < S.length; i++) {
    const on = S[i][2] < ymin + 0.012;
    if (on && !was) steps++;
    was = on;
    if (on && S[i - 1][2] < ymin + 0.012) {
      back += S[i - 1][1] - S[i][1];
      backT += S[i][0] - S[i - 1][0];
    }
  }
  const vFoot = back / Math.max(1e-6, backT); // единиц модели в секунду, клип — в своём темпе
  const k = (vFoot * scale) / B.walk; // во сколько раз растянуть клип, чтобы на шаге зверя лапа не скользила
  // у всех треков клипа один и тот же массив времён (так его отдаёт GLTFLoader) — каждому свою копию
  for (const tr of walk.tracks) tr.times = Float32Array.from(tr.times, (t) => t * k);
  walk.resetDuration();
  // сколько полных шагов в клипе: наибольшее n, при котором лапа через D/n повторяет своё место
  let cycles = 1;
  for (let n = 4; n > 1; n--) {
    const lag = Math.round(S.length / n);
    let err = 0, m = 0;
    for (let i = 0; i + lag < S.length; i++, m++) err += Math.hypot(S[i][1] - S[i + lag][1], S[i][2] - S[i + lag][2]);
    if (process.env.DBG) console.log(`  n=${n}: расхождение ${(err / m).toFixed(4)}`);
    if (m && err / m < 0.004) {
      cycles = n;
      break;
    }
  }
  steps = cycles;
  const cycle = walk.duration / cycles;
  console.log(`${id}: походка — ${steps} шаг(а) за ${(walk.duration / k).toFixed(2)} с, лапа назад ${vFoot.toFixed(3)} ед/с → клип ×${k.toFixed(2)} = ${walk.duration.toFixed(2)} с (шаг ${cycle.toFixed(2)} с)`);

  // ── построение клипа: spec[кость] = t → кватернион в осях модели; pos(t) — сдвиг корня (оси модели) ──
  const FPS = 15;
  const clip = (name, dur, spec, pos = null) => {
    const tracks = [];
    const times = [];
    for (let i = 0; i <= Math.round(dur * FPS); i++) times.push(i / FPS);
    for (const [kname, f] of Object.entries(spec)) {
      if (!bones[kname]) throw new Error(`${id}: нет кости ${kname}`);
      const vals = [];
      for (const t of times) vals.push(...turned(kname, f(t)).toArray());
      tracks.push(new THREE.QuaternionKeyframeTrack(`${bones[kname].name}.quaternion`, times, vals));
    }
    if (pos) {
      const vals = [];
      for (const t of times) {
        const d = pos(t);
        vals.push(REST.Root.p.x + d[0], REST.Root.p.y + d[1], REST.Root.p.z + d[2]);
      }
      tracks.push(new THREE.VectorKeyframeTrack(`${rootBone.name}.position`, times, vals));
    }
    return new THREE.AnimationClip(name, dur, tracks);
  };
  const mul = (...qs) => qs.reduce((a, q) => a.multiply(q), new THREE.Quaternion());
  const loop = (dur, n = 1) => (t) => Math.sin((t / dur) * Math.PI * 2 * n);
  const [h0, h1] = B.head;
  const clips = [walk];

  // стойка: дышит, голова чуть ходит, хвост помахивает
  {
    const s = loop(3), s2 = (t) => Math.sin((t / 3) * Math.PI * 2 + 1.3);
    const spec = { [h0]: (t) => mul(Q('z', 0.04 * s(t)), Q('y', 0.08 * s2(t))), Spine_1: (t) => Q('z', 0.012 * s(t)) };
    if (h1) spec[h1] = (t) => Q('y', 0.06 * s2(t));
    for (const tl of B.tail) spec[tl] = (t) => Q('y', 0.25 * s2(t));
    if (B.ears) B.ears.forEach((e, i) => (spec[e] = (t) => Q('x', (i ? -1 : 1) * 0.15 * Math.max(0, Math.sin((t / 3) * Math.PI * 4 + i)) ** 8)));
    clips.push(clip('idle', 3, spec));
  }
  // осмотр: голова поднята, водит ею по сторонам
  {
    const s = loop(3.33);
    const spec = { [h0]: (t) => mul(Q('y', 0.5 * s(t)), Q('z', 0.16)) };
    if (h1) spec[h1] = (t) => mul(Q('y', 0.2 * s(t)), Q('z', 0.06));
    if (B.ears) B.ears.forEach((e, i) => (spec[e] = () => Q('x', (i ? 1 : -1) * 0.18)));
    clips.push(clip('look', 3.33, spec));
  }
  // кормёжка: голова у земли, обнюхивает и роет (кабан — пятачком вперёд-назад)
  {
    const d = 3, s = loop(d, 3), s1 = loop(d);
    const spec = { [h0]: (t) => mul(Q('y', 0.18 * s1(t)), Q('z', B.grazeH[0] + 0.08 * s(t))) };
    if (h1) spec[h1] = (t) => Q('z', B.grazeH[1] + 0.06 * s(t));
    for (const tl of B.tail) spec[tl] = (t) => Q('y', 0.35 * s1(t));
    clips.push(clip('eat', d, spec));
  }
  // водопой: голова ещё ниже, лакает
  {
    const d = 3.33, s = loop(d, 5);
    const spec = { [h0]: (t) => Q('z', B.grazeH[0] - 0.12 + 0.04 * s(t)) };
    if (h1) spec[h1] = (t) => Q('z', B.grazeH[1] - 0.05 + 0.05 * s(t));
    clips.push(clip('low', d, spec));
  }
  // бег: та же походка, но вдвое чаще, шире (повороты костей ×1,5) и с подскоком корпуса
  {
    const dur = Math.max(0.5, cycle * 0.42);
    const src = walk;
    const grab = (tr, t) => {
      // значение трека в момент t (первый шаг походки растягиваем на весь бег)
      const tt = (t / dur) * cycle;
      const ti = tr.times;
      let i = 0;
      while (i < ti.length - 2 && ti[i + 1] < tt) i++;
      const a = Math.min(1, Math.max(0, (tt - ti[i]) / (ti[i + 1] - ti[i] || 1)));
      const q0 = new THREE.Quaternion().fromArray(tr.values, i * 4), q1 = new THREE.Quaternion().fromArray(tr.values, (i + 1) * 4);
      return q0.slerp(q1, a);
    };
    const tracks = [];
    const times = [];
    for (let i = 0; i <= Math.round(dur * FPS * 2); i++) times.push(i / (FPS * 2));
    for (const tr of src.tracks) {
      if (!tr.name.endsWith('.quaternion')) continue;
      const bname = tr.name.slice(0, -'.quaternion'.length);
      const key = bname.replace(/^tripo/, '');
      const vals = [];
      for (const t of times) {
        // шире походки ещё на четверть
        vals.push(...widen(grab(tr, t), key, 1.25).toArray());
      }
      tracks.push(new THREE.QuaternionKeyframeTrack(tr.name, times, vals));
    }
    // корпус подпрыгивает дважды за шаг, голова опущена
    const up = (t) => 0.035 * Math.abs(Math.sin((t / dur) * Math.PI * 2));
    const pv = [];
    for (const t of times) pv.push(REST.Root.p.x, REST.Root.p.y + up(t), REST.Root.p.z);
    tracks.push(new THREE.VectorKeyframeTrack(`${rootBone.name}.position`, times, pv));
    if (!src.tracks.some((tr) => tr.name === `${bones[h0].name}.quaternion`)) {
      const hv = [];
      for (const t of times) hv.push(...turned(h0, Q('z', -0.12 + 0.05 * Math.sin((t / dur) * Math.PI * 4))).toArray());
      tracks.push(new THREE.QuaternionKeyframeTrack(`${bones[h0].name}.quaternion`, times, hv));
    }
    clips.push(new THREE.AnimationClip('run', dur, tracks));
  }
  // смерть: валится на бок (вокруг оси «вперёд»), корпус приподнят ровно настолько, чтобы не уйти в землю
  {
    const dur = 1.2, roll = 1.42;
    const ease = (t) => { const x = Math.min(1, t / dur); return x * x * (3 - 2 * x); };
    // насколько поднять корень в конце: самая низкая вершина повёрнутой модели — на земле
    const pos = mesh.geometry.attributes.position;
    const piv = rootBone.getWorldPosition(new THREE.Vector3());
    const R = Q('x', roll);
    let low = Infinity;
    const p = new THREE.Vector3();
    for (let i = 0; i < pos.count; i += 3) {
      p.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld).sub(piv).applyQuaternion(R).add(piv);
      low = Math.min(low, p.y);
    }
    const lift = -low + 0.005;
    const spec = {
      Root: (t) => Q('x', roll * ease(t)),
      [h0]: (t) => Q('z', -0.35 * ease(t))
    };
    for (const kname of Object.keys(bones)) if (/^[01]_(Left|Right)_Limb_1$/.test(kname)) spec[kname] = (t) => Q('z', (kname[0] === '0' ? -0.35 : 0.3) * ease(t));
    clips.push(clip('death', dur, spec, (t) => [0, lift * ease(t), 0]));
  }

  // нос в +Z, метры: модель Tripo смотрит в +X и длиной 1
  const wrap = new THREE.Group();
  wrap.name = id;
  wrap.rotation.y = B.fwd === 'auto' ? -Math.atan2(F.x, F.z) : -Math.PI / 2;
  wrap.scale.setScalar(scale);
  wrap.add(scene);
  wrap.updateMatrixWorld(true);
  // повёрнутая модель: рамка по самим вершинам (рамка повёрнутой рамки шире зверя)
  const box = new THREE.Box3().setFromObject(wrap, B.fwd === 'auto');
  const out = await new Promise((ok, no) => new GLTFExporter().parse(wrap, ok, no, { binary: true, animations: clips }));
  const doc = await io.readBinary(new Uint8Array(out));
  await doc.transform(dedup(), prune(), resample(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  const packed = await io.writeBinary(doc);
  const file = `models/fauna/${id}.glb`;
  fs.writeFileSync(path.join(ROOT, 'public', file), Buffer.from(packed));
  console.log(`${file}: ${(packed.byteLength / 1024).toFixed(0)} КБ, ${mesh.geometry.index.count / 3} треугольников, ${Object.keys(bones).length} костей, движения: ${clips.map((c) => `${c.name} ${c.duration.toFixed(2)}`).join(', ')}; размер ${box.getSize(V()).toArray().map((v) => v.toFixed(2)).join('×')} м`);
  return {
    file, lo: box.min.toArray().map((v) => +v.toFixed(3)), hi: box.max.toArray().map((v) => +v.toFixed(3)),
    clips: Object.fromEntries(clips.map((c) => [c.name, +c.duration.toFixed(2)])), mats: ['Coat'], baked: true
  };
}

const infoPath = path.join(ROOT, 'public/models/fauna/fauna.json');
const info = JSON.parse(fs.readFileSync(infoPath, 'utf8'));
const ids = process.argv.slice(2).filter((a) => BEASTS[a]);
for (const id of ids.length ? ids : Object.keys(BEASTS)) info[id] = await build(id);
fs.writeFileSync(infoPath, JSON.stringify(info));
