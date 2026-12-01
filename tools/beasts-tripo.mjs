globalThis.self = globalThis;
// Звери из Tripo → public/models/fauna/<id>.glb и записи в fauna.json.
//   node tools/beasts-tripo.mjs [bear] [boar] [moose] [lynx] [maral] [hind] [roe] [fox] [wolf] [hare] [grouse]   (без имён — все)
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
const { dedup, prune, resample, meshopt, weld, simplify } = await import('@gltf-transform/functions');
const { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier } = await import('meshoptimizer');
await MeshoptEncoder.ready;
await MeshoptDecoder.ready;
await MeshoptSimplifier.ready;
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
  lynx: { len: 1.1, walk: 1.0, stride: 1.3, foot: '1_Left_Limb_3', head: ['Head_0', 'Head_1'], grazeH: [-0.7, -0.35], tail: ['bone_22', 'bone_23'], fwd: 'auto' },
  // ── этап 8: остальные звери ──
  // neck — кости шеи над передними ногами (их поворот не трогает ноги): у оленей голова до земли тянется шеей;
  // neckH — насколько опустить шею в кормёжке; bugle — насколько поднять голову в рёве (вой у волка);
  // spar — схватка рогами (гон марала); legs — ноги по костям: задаются, если скелет Tripo подписал их не так
  // (у марала одна передняя нога осталась без имени, задняя названа передней — походка Tripo двигала три ноги);
  // тогда походка строится здесь (gait: 'proc'). crouch — лёжка (заяц жмётся к земле); bound — бег скачками.
  maral: {
    len: 2.4, walk: 1.25, head: ['Head_0', 'Head_1'], neck: ['Spine_4', 'Spine_5'], neckH: -0.42, grazeH: [-0.55, -0.4], tail: ['bone_35', 'bone_36'], fwd: 'legs',
    legs: {
      FL: ['bone_20', 'bone_21', 'bone_22', 'bone_23', 'bone_24'], FR: ['bone_5', '0_Right_Limb_0', '0_Right_Limb_1', '0_Right_Limb_2', '0_Right_Limb_3'],
      HL: ['1_Left_Limb_0', '1_Left_Limb_1', '1_Left_Limb_2', '1_Left_Limb_3', '1_Left_Limb_4'], HR: ['0_Left_Limb_0', '0_Left_Limb_1', '0_Left_Limb_2', '0_Left_Limb_3', '0_Left_Limb_4']
    },
    gait: 'proc', bugle: 0.62, spar: true
  },
  hind: { len: 2.2, walk: 1.2, stride: 1.3, foot: '1_Left_Limb_3', head: ['Head_0', 'Head_1'], neck: ['Spine_2'], neckH: -0.5, grazeH: [-0.5, -0.35], tail: ['bone_22'], ears: ['bone_6', 'bone_7'], fwd: 'auto' },
  roe: { len: 1.2, walk: 1.1, stride: 1.3, foot: '1_Left_Limb_3', head: ['Head_1', 'Head_2'], neck: ['Head_0'], neckH: -0.55, grazeH: [-0.45, -0.3], tail: [], fwd: 'auto' },
  wolf: { len: 1.75, walk: 1.5, stride: 1.3, foot: '1_Left_Limb_4', head: ['Head_0', 'Head_1'], grazeH: [-0.75, -0.3], tail: ['bone_17', 'Tail_0', 'Tail_1'], fwd: 'auto', bugle: 0.85 },
  hare: {
    len: 0.6, walk: 0.9, stride: 1.2, foot: '1_Left_Limb_2', head: ['Head_0', 'Head_1'], grazeH: [-0.5, -0.3], tail: [], fwd: 'auto', crouch: true, bound: true,
    legs: { FL: ['bone_7', 'bone_8', '0_Left_Limb_0', '0_Left_Limb_1', '0_Left_Limb_2'], FR: ['Spine_3', 'Spine_4', '0_Right_Limb_0', '0_Right_Limb_1'], HL: ['1_Left_Limb_0', '1_Left_Limb_1', '1_Left_Limb_2'], HR: ['1_Right_Limb_0', '1_Right_Limb_1', '1_Right_Limb_2'] }
  },
  // лиса: второй скелет Tripo вышел хуже первого (передние ноги на кости головы, задних одна), берётся первый
  // (art/tripo/raw/beast-fox-v1-walk.glb): три ноги целы, правой задней достраиваются кости (mirror); шаг — свой
  fox: {
    len: 0.8, walk: 1.3, amp: 0.5, src: 'v1-walk', head: ['Head_0', 'Head_1'], grazeH: [-0.8, -0.35], tail: ['Tail_0', 'Tail_1'], fwd: 'legs', gait: 'proc',
    mirror: { from: ['bone_21', 'bone_22', 'bone_23', 'bone_24'], top: 'bone_26', names: ['HR_1', 'HR_2', 'HR_3'] },
    legs: { FL: ['bone_9', 'bone_10', 'bone_11'], FR: ['bone_13', 'bone_14', 'bone_15'], HL: ['bone_21', 'bone_22', 'bone_23', 'bone_24'], HR: ['bone_26', 'HR_1', 'HR_2', 'HR_3'] },
    bugle: 0.5
  },
  // глухарь — скелет птицы (rig_type avian): две ноги, по кости на крыло и хвост; движения строятся здесь все
  grouse: {
    kind: 'bird', fwd: 'bird', len: 0.78, walk: 0.6, src: 'rig', head: ['Head_0', 'Head_1'], neck: ['Spine_1', 'Spine_2'], body: 'Spine_0',
    legs: { L: ['bone_3', '0_Left_Limb_0', '0_Left_Limb_1', '0_Left_Limb_2'], R: ['bone_7', '0_Right_Limb_0', '0_Right_Limb_1', '0_Right_Limb_2'] },
    wings: { L: 'bone_17', R: 'bone_18' }, tail: ['bone_1'], wingSkin: true
  }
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

/**
 * Крылья птицы. Скелет Tripo для птицы дал по кости на крыло, но вершины сложенного крыла держат корпус и таз
 * (кости крыла — меньше десятой доли веса): крыло не раскрыть. Здесь вершины крыла — бурые перья на боку — отдаются
 * кости крыла (к краю бока — сильнее, у спины — мягко), а сама кость переезжает к плечу: вокруг плеча крыло
 * разворачивается из-под бока и бьёт.
 */
function wingSkin(B, bones, mesh) {
  const wp = (b) => b.getWorldPosition(V(0, 0, 0));
  const f = wp(bones[B.head[0]]).sub(wp(bones[B.tail[0]]));
  f.y = 0;
  f.normalize();
  const right = f.clone().cross(V(0, 1, 0)).normalize();
  const c = wp(bones[B.body]);
  const geo = mesh.geometry, si = geo.attributes.skinIndex, sw = geo.attributes.skinWeight, col = geo.attributes.color;
  const P = [];
  const p = V(0, 0, 0);
  let half = 0, top = 0;
  for (let i = 0; i < si.count; i++) {
    mesh.getVertexPosition(i, p);
    P[i] = p.clone().applyMatrix4(mesh.matrixWorld);
    half = Math.max(half, Math.abs(P[i].clone().sub(c).dot(right)));
    top = Math.max(top, P[i].y);
  }
  const sk = mesh.skeleton;
  for (const [sideName, sign] of [['L', -1], ['R', 1]]) {
    const bone = bones[B.wings[sideName]], bi = sk.bones.indexOf(bone);
    const pick = [];
    for (let i = 0; i < si.count; i++) {
      const d = P[i].clone().sub(c);
      const side = d.dot(right) * sign;
      const h = P[i].y / top;
      if (side < 0.42 * half || h < 0.18 || h > 0.62) continue;
      // бурое перо крыла: красный заметно больше синего (корпус — сине-чёрный, грудь — зелёная)
      const r = col.getX(i), g = col.getY(i), bl = col.getZ(i);
      const lum = 0.2126 * r + 0.7152 * g + 0.0722 * bl;
      const brown = r > bl * 1.35 && r > g * 1.05 && lum > 0.008;
      const white = lum > 0.25; // белые пятна на крыле
      if (!brown && !white) continue;
      pick.push([i, Math.min(1, Math.max(0, (side / half - 0.42) / 0.25))]);
    }
    if (!pick.length) continue;
    // плечо: передний верхний край крыла, ближе к корпусу
    const fw = pick.map(([i]) => P[i].clone().sub(c).dot(f)).sort((a, b) => a - b);
    const up = pick.map(([i]) => P[i].y).sort((a, b) => a - b);
    const sd = pick.reduce((s, [i]) => s + P[i].clone().sub(c).dot(right), 0) / pick.length;
    const sh = c.clone().add(f.clone().multiplyScalar(fw[Math.floor(fw.length * 0.9)])).add(right.clone().multiplyScalar(sd * 0.6));
    sh.y = up[Math.floor(up.length * 0.82)];
    bone.position.copy(bone.parent.worldToLocal(sh));
    bone.updateMatrixWorld(true);
    sk.boneInverses[bi].copy(bone.matrixWorld).invert();
    for (const [i, w] of pick) {
      const ws = [0, 1, 2, 3].map((k) => [si.getComponent(i, k), sw.getComponent(i, k) * (1 - w)]);
      const has = ws.find((x) => x[0] === bi);
      if (has) has[1] += w;
      else {
        ws.sort((a, b) => a[1] - b[1]);
        ws[0] = [bi, w];
      }
      ws.forEach(([b, x], k) => (si.setComponent(i, k, b), sw.setComponent(i, k, x)));
    }
    console.log(`  крыло ${sideName}: ${pick.length} вершин, плечо ${sh.toArray().map((v) => v.toFixed(3)).join(' ')}`);
    if (process.env.DBG) console.log(`   c=${c.toArray().map((v) => v.toFixed(3))} f=${f.toArray().map((v) => v.toFixed(2))} right=${right.toArray().map((v) => v.toFixed(2))} sd=${sd.toFixed(3)} fw=${fw[0].toFixed(3)}..${fw[fw.length - 1].toFixed(3)} half=${half.toFixed(3)} кость=${wp(bone).toArray().map((v) => v.toFixed(3))}`);
  }
  si.needsUpdate = sw.needsUpdate = true;
}

/**
 * Достроить ногу зеркалом. Скелет Tripo у лисы вышел без правой задней ноги: на её месте одна кость у таза
 * (top), и вся нога висит на ней — не сгибается. Здесь появляются недостающие кости — зеркало костей левой
 * задней ноги (from) через срединную плоскость тела, — а вершинам правой ноги (тем, что держит top) достаются
 * веса ближайших зеркальных вершин левой: from[0] → top, from[k] → новая кость k.
 */
function mirrorLeg({ from, top, names }, bones, mesh) {
  const wp = (b) => b.getWorldPosition(V(0, 0, 0));
  const a = wp(bones[from[0]]), t = wp(bones[top]);
  const n = t.clone().sub(a);
  n.y = 0;
  n.normalize();
  const c = a.clone().add(t).multiplyScalar(0.5);
  const mir = (p) => p.clone().sub(n.clone().multiplyScalar(2 * p.clone().sub(c).dot(n)));
  const made = [];
  let parent = bones[top];
  for (let k = 1; k < from.length; k++) {
    const b = new THREE.Bone();
    b.name = names[k - 1];
    parent.updateMatrixWorld(true);
    b.position.copy(parent.worldToLocal(mir(wp(bones[from[k]]))));
    parent.add(b);
    b.updateMatrixWorld(true);
    bones[b.name] = b;
    made.push(b);
    parent = b;
  }
  const sk = mesh.skeleton;
  const list = [...sk.bones, ...made];
  const inv = [...sk.boneInverses, ...made.map((b) => b.matrixWorld.clone().invert())];
  const idx = (name) => list.indexOf(bones[name]);
  const map = new Map(from.map((f, k) => [idx(f), k ? list.length - made.length + k - 1 : idx(top)]));
  const geo = mesh.geometry, si = geo.attributes.skinIndex, sw = geo.attributes.skinWeight;
  const P = [], src = [], dst = [];
  const p = V(0, 0, 0);
  const lead = (i) => { let m = 0; for (let j = 1; j < 4; j++) if (sw.getComponent(i, j) > sw.getComponent(i, m)) m = j; return si.getComponent(i, m); };
  const topI = idx(top), fromI = new Set(from.map(idx));
  for (let i = 0; i < si.count; i++) {
    mesh.getVertexPosition(i, p);
    P[i] = p.clone().applyMatrix4(mesh.matrixWorld);
    const l = lead(i);
    if (l === topI) dst.push(i);
    else if (fromI.has(l)) src.push(i);
  }
  for (const i of dst) {
    const q = mir(P[i]);
    let best = -1, bd = Infinity;
    for (const j of src) {
      const d = P[j].distanceToSquared(q);
      if (d < bd) (bd = d), (best = j);
    }
    for (let k = 0; k < 4; k++) {
      const s0 = si.getComponent(best, k);
      si.setComponent(i, k, map.has(s0) ? map.get(s0) : s0);
      sw.setComponent(i, k, sw.getComponent(best, k));
    }
  }
  si.needsUpdate = sw.needsUpdate = true;
  mesh.bind(new THREE.Skeleton(list, inv), mesh.bindMatrix);
  console.log(`  достроена нога: ${names.join(', ')} — ${dst.length} вершин взяли веса зеркальных (${src.length})`);
}
// оси модели: x — вперёд (нос), y — вверх, z — вправо. У медведя и кабана это оси файла Tripo; у лося и рыси — свои (fwd)
let AX = { x: V(1, 0, 0), y: V(0, 1, 0), z: V(0, 0, 1) };
const Q = (axis, a) => new THREE.Quaternion().setFromAxisAngle(AX[axis], a);

async function build(id) {
  const B = BEASTS[id];
  const glb = await bakeColors(path.join(ROOT, `art/tripo/raw/beast-${id}-${B.src || 'walk'}.glb`));
  const gltf = await new Promise((ok, no) => new GLTFLoader().parse(glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength), '', ok, no));
  const scene = gltf.scene;
  scene.updateMatrixWorld(true);
  const bones = {};
  scene.traverse((o) => o.isBone && (bones[o.name.replace(/^tripo/, '')] = o));
  const mesh = scene.getObjectByProperty('isSkinnedMesh', true);
  const rootBone = bones.Root;
  if (B.mirror) mirrorLeg(B.mirror, bones, mesh);
  if (B.wingSkin) wingSkin(B, bones, mesh);
  // куда смотрит модель: от середины задних лап к середине передних (в плоскости земли)
  AX = { x: V(1, 0, 0), y: V(0, 1, 0), z: V(0, 0, 1) };
  const footOf = (chain) => bones[chain[chain.length - 1]].getWorldPosition(V(0, 0, 0));
  if (B.fwd === 'legs' || B.kind === 'bird') {
    // вперёд — от задних лап к передним (ноги заданы в legs) или, у птицы, от хвоста к голове
    const f = B.kind === 'bird'
      ? bones[B.head[0]].getWorldPosition(V(0, 0, 0)).sub(bones[B.tail[0]].getWorldPosition(V(0, 0, 0)))
      : footOf(B.legs.FL).add(footOf(B.legs.FR)).sub(footOf(B.legs.HL)).sub(footOf(B.legs.HR));
    f.y = 0;
    f.normalize();
    AX = { x: f, y: V(0, 1, 0), z: f.clone().cross(V(0, 1, 0)).normalize() };
  } else if (B.fwd === 'auto') {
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
  const scale = B.fwd ? B.len / (hi - lo) : B.len;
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
  // Шаг, собранный по костям ног (legs): каждая нога долю шага duty стоит на земле и идёт назад, потом поднимается
  // (сгибаются колено и путо) и выносится вперёд; order — доля шага, с которой нога начинает. Повороты — вокруг оси
  // «вбок» модели: плюс выносит лапу вперёд. Передняя нога складывается назад (knee), задняя — скакательным
  // суставом вперёд-вверх (hock). Корпус дважды за шаг чуть приседает (bob, единицы модели).
  const ease = (x) => x * x * (3 - 2 * x);
  const gaitClip = (name, dur, legs, o) => {
    const times = [];
    for (let i = 0; i <= Math.round(dur * 30); i++) times.push(i / 30);
    const tracks = [];
    const put = (k, f) => {
      if (!bones[k]) throw new Error(`${id}: нет кости ${k}`);
      const vals = [];
      for (const t of times) vals.push(...turned(k, f(t)).toArray());
      tracks.push(new THREE.QuaternionKeyframeTrack(`${bones[k].name}.quaternion`, times, vals));
    };
    for (const [leg, chain] of Object.entries(legs)) {
      const off = o.order[leg] || 0;
      const front = leg[0] === 'F';
      const n = chain.length;
      const top = chain[0];
      const mid = chain[Math.min(n - 1, Math.max(1, Math.round((n - 1) * 0.4)))];
      const low = chain[Math.min(n - 1, Math.max(2, Math.round((n - 1) * 0.75)))];
      const ph = (t) => (((t / dur + off) % 1) + 1) % 1;
      const sw = (p) => (p - o.duty) / (1 - o.duty);
      const hip = (t) => { const p = ph(t); return p < o.duty ? o.amp * (1 - (2 * p) / o.duty) : o.amp * (-1 + 2 * ease(sw(p))); };
      const up = (t) => { const p = ph(t); return p < o.duty ? 0 : Math.sin(Math.PI * sw(p)); };
      const [k1, k2] = front ? o.knee : o.hock;
      // нога в покое стоит наискось (у оленя задняя лапа позади тазобедренного сустава) — мах строится вокруг
      // отвеса: иначе на опоре лапа шла бы по дуге вверх и отрывалась от земли
      const d = bones[chain[n - 1]].getWorldPosition(V(0, 0, 0)).sub(bones[top].getWorldPosition(V(0, 0, 0)));
      const slant = Math.atan2(d.dot(F), -d.y);
      put(top, (t) => Q('z', -0.85 * slant + (o.lean || 0) * (front ? 1 : -1) + hip(t)));
      if (mid !== top) put(mid, (t) => Q('z', k1 * up(t)));
      if (low !== mid && low !== top) put(low, (t) => Q('z', k2 * up(t)));
    }
    if (o.pitch) put('Root', (t) => Q('z', o.pitch * Math.sin((t / dur) * Math.PI * 2 + (o.pitchPh || 0))));
    if (o.headBob) put(B.head[0], (t) => Q('z', o.headBob * Math.sin((t / dur) * Math.PI * 4)));
    const pv = [];
    for (const t of times) pv.push(REST.Root.p.x, REST.Root.p.y - o.bob * (0.5 + 0.5 * Math.cos((t / dur) * Math.PI * (o.bobN || 4))), REST.Root.p.z);
    tracks.push(new THREE.VectorKeyframeTrack(`${rootBone.name}.position`, times, pv));
    const c = new THREE.AnimationClip(name, dur, tracks);
    // опора первой ноги (её мерят на скольжение) известна заранее — середина её доли duty
    c.userData = { stance: [0.06 * dur, (o.duty - 0.06) * dur] };
    return c;
  };
  const bird = B.kind === 'bird';
  let walk;
  if (bird) walk = gaitClip('walk', 0.8, B.legs, { order: { L: 0, R: 0.5 }, duty: 0.6, amp: 0.42, knee: [0, 0], hock: [-0.5, 0.9], bob: 0.012, headBob: 0.09 });
  else if (B.gait === 'proc') walk = gaitClip('walk', 1.0, B.legs, { order: { HL: 0, FL: 0.25, HR: 0.5, FR: 0.75 }, duty: 0.62, amp: B.amp || 0.34, knee: [0.35, -1.25], hock: [-0.7, 1.2], bob: 0.007, headBob: 0.03 });
  else {
    walk = gltf.animations[0];
    walk.name = 'walk';
    for (const tr of walk.tracks) {
      const key = tr.name.replace(/\.quaternion$/, '').replace(/^tripo/, '');
      if (!tr.name.endsWith('.quaternion') || !/Limb/.test(key)) continue;
      const v = Float32Array.from(tr.values);
      const q = new THREE.Quaternion();
      for (let i = 0; i < v.length; i += 4) widen(q.fromArray(v, i), key, B.stride).toArray(v, i);
      tr.values = v;
    }
  }
  const mixer = new THREE.AnimationMixer(scene);
  mixer.clipAction(walk).play();
  const foot = bones[B.foot || (bird ? B.legs.L : B.legs.HL).slice(-1)[0]];
  const S = [];
  for (let t = 0; t <= walk.duration + 1e-6; t += 1 / 60) {
    mixer.setTime(t);
    scene.updateMatrixWorld(true);
    const p = foot.getWorldPosition(new THREE.Vector3());
    S.push([t, p.dot(F), p.y]);
  }
  mixer.stopAllAction();
  const ymin = Math.min(...S.map((s) => s[2]));
  if (process.env.DBG) for (let i = 0; i < S.length; i += Math.max(1, Math.round(S.length / 24))) console.log(`  t=${S[i][0].toFixed(2)} вперёд=${S[i][1].toFixed(3)} высота=${(S[i][2] - ymin).toFixed(3)}`);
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
  let vFoot = back / Math.max(1e-6, backT); // единиц модели в секунду, клип — в своём темпе
  const st = walk.userData && walk.userData.stance;
  if (st) {
    // шаг собран здесь: скорость лапы на опоре — по известной доле опоры, без поиска «лапа на земле»
    const at = (t) => S.reduce((b, s) => (Math.abs(s[0] - t) < Math.abs(b[0] - t) ? s : b));
    vFoot = (at(st[0])[1] - at(st[1])[1]) / (st[1] - st[0]);
  }
  const k = (vFoot * scale) / B.walk; // во сколько раз растянуть клип, чтобы на шаге зверя лапа не скользила
  // у всех треков клипа один и тот же массив времён (так его отдаёт GLTFLoader) — каждому свою копию
  for (const tr of walk.tracks) tr.times = Float32Array.from(tr.times, (t) => t * k);
  walk.resetDuration();
  // сколько полных шагов в клипе: наибольшее n, при котором лапа через D/n повторяет своё место
  let cycles = 1;
  for (let n = st ? 1 : 4; n > 1; n--) {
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
  const NECK = B.neck || [];
  const clips = [walk];
  // направление «вперёд» в осях родителя корня: сдвиг корпуса вперёд-назад (схватка)
  const fwdLocal = (() => {
    const par = rootBone.parent;
    const p0 = rootBone.getWorldPosition(V(0, 0, 0));
    const a = par.worldToLocal(p0.clone()), b = par.worldToLocal(p0.clone().add(F.clone().multiplyScalar(0.1)));
    return b.sub(a).multiplyScalar(10);
  })();
  if (bird) {
    // ── глухарь ──
    const [wl, wr] = [B.wings.L, B.wings.R];
    const tl = B.tail[0];
    const s3 = loop(3), s3b = (t) => Math.sin((t / 3) * Math.PI * 2 + 1.3);
    clips.push(clip('idle', 3, { [h0]: (t) => mul(Q('y', 0.35 * s3b(t)), Q('z', 0.05 * s3(t))), [B.body]: (t) => Q('z', 0.015 * s3(t)), [tl]: (t) => Q('y', 0.06 * s3b(t)) }));
    clips.push(clip('look', 3, { [NECK[1]]: () => Q('z', 0.22), [h0]: (t) => mul(Q('y', 0.55 * loop(3)(t)), Q('z', 0.12)) }));
    // кормёжка: клюёт — шея вниз рывками
    {
      const d = 2, peck = (t) => Math.pow(Math.max(0, Math.sin((t / d) * Math.PI * 8)), 6);
      clips.push(clip('eat', d, { [NECK[0]]: () => Q('z', -0.35), [NECK[1]]: (t) => Q('z', -0.45 - 0.25 * peck(t)), [h0]: (t) => Q('z', -0.3 - 0.35 * peck(t)), [B.body]: () => Q('z', -0.12) }));
    }
    clips.push(clip('low', 3, { [NECK[0]]: () => Q('z', -0.25), [h0]: () => Q('z', -0.35), [B.body]: () => Q('z', -0.06) }, () => [0, -0.04, 0]));
    // бег: чаще и шире, крылья чуть приподняты
    {
      const r = gaitClip('run', 0.46, B.legs, { order: { L: 0, R: 0.5 }, duty: 0.45, amp: 0.6, knee: [0, 0], hock: [-0.7, 1.2], bob: 0.02, headBob: 0.06 });
      const dur = r.duration, times = r.tracks[0].times;
      const wing = (k, sgn) => {
        const vals = [];
        for (const t of times) vals.push(...turned(k, Q('x', sgn * (0.35 + 0.15 * Math.sin((t / dur) * Math.PI * 4)))).toArray());
        return new THREE.QuaternionKeyframeTrack(`${bones[k].name}.quaternion`, times, vals);
      };
      r.tracks.push(wing(wl, 1), wing(wr, -1));
      clips.push(r);
    }
    // полёт: сложенное крыло разворачивается вбок (поворот вокруг вертикали) и бьёт (вокруг оси «вперёд»);
    // ноги поджаты, корпус вытянут, хвост чуть приподнят
    {
      const d = 0.32, flap = (t) => Math.sin((t / d) * Math.PI * 2);
      const spec = {
        [wl]: (t) => mul(Q('x', 0.25 + 0.75 * flap(t)), Q('y', -1.25)),
        [wr]: (t) => mul(Q('x', -0.25 - 0.75 * flap(t)), Q('y', 1.25)),
        [B.legs.L[0]]: () => Q('z', -1.1), [B.legs.R[0]]: () => Q('z', -1.1),
        [B.legs.L[2]]: () => Q('z', 1.3), [B.legs.R[2]]: () => Q('z', 1.3),
        [NECK[0]]: () => Q('z', -0.2), [tl]: () => Q('z', -0.25), [B.body]: (t) => Q('z', -0.06 + 0.03 * flap(t))
      };
      clips.push(clip('fly', d, spec, (t) => [0, 0.03 * flap(t), 0]));
    }
    // ток: шея вытянута, клюв вверх, хвост поднят, крылья приспущены; щелчки — кивки, «точение» — дрожь головы
    {
      const d = 4;
      const nod = (t) => (t < 2.5 ? 0.08 * Math.pow(Math.max(0, Math.sin((t / 0.5) * Math.PI)), 4) : 0.05 * Math.sin(t * 60));
      clips.push(clip('sing', d, {
        [NECK[0]]: () => Q('z', 0.3), [NECK[1]]: () => Q('z', 0.35), [h0]: (t) => Q('z', 0.45 + nod(t)),
        [tl]: () => Q('z', -1.15), [wl]: () => mul(Q('x', -0.35), Q('y', -0.25)), [wr]: () => mul(Q('x', 0.35), Q('y', 0.25)), [B.body]: () => Q('z', 0.12)
      }));
    }
  } else {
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
    for (const n of NECK) spec[n] = () => Q('z', 0.08);
    if (B.ears) B.ears.forEach((e, i) => (spec[e] = () => Q('x', (i ? 1 : -1) * 0.18)));
    clips.push(clip('look', 3.33, spec));
  }
  // кормёжка: голова у земли, обнюхивает и роет (кабан — пятачком вперёд-назад); у оленей тянется шея
  {
    const d = 3, s = loop(d, 3), s1 = loop(d);
    const spec = { [h0]: (t) => mul(Q('y', 0.18 * s1(t)), Q('z', B.grazeH[0] + 0.08 * s(t))) };
    if (h1) spec[h1] = (t) => Q('z', B.grazeH[1] + 0.06 * s(t));
    for (const n of NECK) spec[n] = () => Q('z', B.neckH);
    for (const tl of B.tail) spec[tl] = (t) => Q('y', 0.35 * s1(t));
    clips.push(clip('eat', d, spec));
  }
  if (B.crouch) {
    // лёжка: заяц прижался к земле — корпус ниже, передние лапы вытянуты вперёд, уши (голова) прижаты
    const L = B.legs;
    const spec = { [h0]: () => Q('z', -0.25), [h1]: () => Q('z', -0.2), Root: () => Q('z', -0.06) };
    for (const leg of ['FL', 'FR']) {
      spec[L[leg][0]] = () => Q('z', 0.45);
      spec[L[leg][Math.min(L[leg].length - 1, 2)]] = () => Q('z', -0.55);
    }
    for (const leg of ['HL', 'HR']) spec[L[leg][0]] = () => Q('z', -0.25);
    clips.push(clip('low', 3, spec, () => [0, -0.07, 0]));
  } else {
    // водопой: голова ещё ниже, лакает
    const d = 3.33, s = loop(d, 5);
    const spec = { [h0]: (t) => Q('z', B.grazeH[0] - 0.12 + 0.04 * s(t)) };
    if (h1) spec[h1] = (t) => Q('z', B.grazeH[1] - 0.05 + 0.05 * s(t));
    for (const n of NECK) spec[n] = () => Q('z', B.neckH - 0.06);
    clips.push(clip('low', d, spec));
  }
  if (B.bugle) {
    // рёв марала, вой волка: голова вскинута, шея вытянута вверх, в голосе — дрожь
    const d = 3, tr = (t) => 0.025 * Math.sin(t * 34) * Math.min(1, t / 0.4) * Math.min(1, (d - t) / 0.4);
    const spec = { [h0]: (t) => Q('z', B.bugle * 0.75 + tr(t)) };
    if (h1) spec[h1] = () => Q('z', B.bugle * 0.35);
    for (const n of NECK) spec[n] = () => Q('z', B.bugle * 0.4);
    for (const tl of B.tail) spec[tl] = () => Q('z', -0.15);
    clips.push(clip('bugle', d, spec));
  }
  if (B.spar) {
    // схватка: голова опущена, рога вперёд, корпус толкает рывками, передние ноги упираются
    const d = 1.6, push = (t) => Math.max(0, Math.sin((t / d) * Math.PI * 2));
    const spec = { [h0]: (t) => Q('z', -0.5 - 0.08 * push(t)), [h1]: () => Q('z', -0.3) };
    for (const n of NECK) spec[n] = () => Q('z', -0.18);
    for (const leg of ['FL', 'FR']) spec[B.legs[leg][0]] = (t) => Q('z', 0.18 + 0.05 * push(t));
    for (const leg of ['HL', 'HR']) spec[B.legs[leg][0]] = (t) => Q('z', -0.2 - 0.06 * push(t));
    clips.push(clip('attack', d, spec, (t) => fwdLocal.clone().multiplyScalar(0.025 * push(t) - 0.01).toArray()));
  }
  if (B.bound) {
    // бег скачками: передние лапы почти вместе, задние — вместе, корпус качается вверх-вниз (у зайца)
    clips.push(gaitClip('run', 0.4, B.legs, { order: { FL: 0, FR: 0.06, HL: 0.5, HR: 0.55 }, duty: 0.35, amp: 0.55, knee: [0.3, -0.9], hock: [-0.6, 1.0], bob: 0.03, bobN: 2, pitch: 0.12, pitchPh: 1.2 }));
  } else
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
  }
  // смерть: валится на бок (птица — тоже) (вокруг оси «вперёд»), корпус приподнят ровно настолько, чтобы не уйти в землю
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
    if (B.legs && !bird) for (const [leg, ch] of Object.entries(B.legs)) spec[ch[1]] = (t) => Q('z', (leg[0] === 'F' ? -0.35 : 0.3) * ease(t));
    else for (const kname of Object.keys(bones)) if (/^[01]_(Left|Right)_Limb_1$/.test(kname)) spec[kname] = (t) => Q('z', (kname[0] === '0' ? -0.35 : 0.3) * ease(t));
    clips.push(clip('death', dur, spec, (t) => [0, lift * ease(t), 0]));
  }

  // нос в +Z, метры: модель Tripo смотрит в +X и длиной 1
  const wrap = new THREE.Group();
  wrap.name = id;
  wrap.rotation.y = B.fwd ? -Math.atan2(F.x, F.z) : -Math.PI / 2;
  wrap.scale.setScalar(scale);
  wrap.add(scene);
  wrap.updateMatrixWorld(true);
  // повёрнутая модель: рамка по самим вершинам (рамка повёрнутой рамки шире зверя)
  const box = new THREE.Box3().setFromObject(wrap, !!B.fwd);
  const zones = measureZones(B, bones, mesh, wrap, clips, bird, box.max.z - box.min.z);
  const out = await new Promise((ok, no) => new GLTFExporter().parse(wrap, ok, no, { binary: true, animations: clips }));
  const doc = await io.readBinary(new Uint8Array(out));
  await doc.transform(dedup(), prune(), resample(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  const packed = await io.writeBinary(doc);
  const file = `models/fauna/${id}.glb`;
  fs.writeFileSync(path.join(ROOT, 'public', file), Buffer.from(packed));
  // Облегчённая копия для телефона: треугольников втрое меньше (форма, окрас по вершинам и веса костей у оставшихся
  // вершин — те же). На экране телефона зверь мелкий, а скелет считается для каждой вершины, и в тени — ещё раз.
  const ldoc = await io.readBinary(new Uint8Array(out));
  await ldoc.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio: 0.33, error: 0.004 }), dedup(), prune(), resample(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  const lite = `models/fauna/${id}.lite.glb`;
  const lpacked = await io.writeBinary(ldoc);
  fs.writeFileSync(path.join(ROOT, 'public', lite), Buffer.from(lpacked));
  const ltris = ldoc.getRoot().listMeshes()[0].listPrimitives()[0].getIndices().getCount() / 3;
  console.log(`${file}: ${(packed.byteLength / 1024).toFixed(0)} КБ, ${mesh.geometry.index.count / 3} треугольников (на телефоне ${ltris}, ${(lpacked.byteLength / 1024).toFixed(0)} КБ), ${Object.keys(bones).length} костей, движения: ${clips.map((c) => `${c.name} ${c.duration.toFixed(2)}`).join(', ')}; размер ${box.getSize(V()).toArray().map((v) => v.toFixed(2)).join('×')} м`);
  return {
    file, lite, lo: box.min.toArray().map((v) => +v.toFixed(3)), hi: box.max.toArray().map((v) => +v.toFixed(3)),
    clips: Object.fromEntries(clips.map((c) => [c.name, +c.duration.toFixed(2)])), mats: ['Coat'], baked: true, zones
  };
}

/**
 * Зоны попадания по самой модели (метры, оси зверя: y — вверх, z — вперёд; в игре умножаются на k вида).
 * Раньше зоны строились по росту и длине вида (H, L) под пропорции моделей набора — у моделей Tripo голова
 * оказывалась на полметра впереди своей зоны, и выстрел в голову не засчитывался никуда. Здесь:
 *  · голова — середина черепа (вершины, которые держат кости головы, без рогов и ушей) в стойке, в кормёжке и на бегу;
 *  · шея — от основания шеи к голове; сердце — за плечом, на 0,62 высоты плеча; корпус — от таза к плечам;
 *  · ноги — под плечами и тазом.
 */
function measureZones(B, bones, mesh, wrap, clips, bird, bodyLen) {
  const W = (o) => o.getWorldPosition(V(0, 0, 0));
  const r3 = (v) => +v.toFixed(3);
  const yz = (v) => [r3(v.y), r3(v.z)];
  // кости головы — все из B.head и дальние Head_*; у кого-то череп держит Head_0 (маралуха), у кого-то Head_1
  const headBones = new Set([...B.head, 'Head_2', 'Head_3', 'Head_4'].filter((k) => bones[k]).map((k) => bones[k]));
  const hb = bones[B.head[1] || B.head[0]];
  const geo = mesh.geometry, si = geo.attributes.skinIndex, sw = geo.attributes.skinWeight;
  const mixer = new THREE.AnimationMixer(wrap);
  const pose = (name) => {
    mixer.stopAllAction();
    const c = clips.find((x) => x.name === name);
    if (c) mixer.clipAction(c).play();
    mixer.setTime(0);
    wrap.updateMatrixWorld(true);
  };
  pose('idle');
  // череп: вершины, где главная кость — кость головы
  const p = V(0, 0, 0);
  const pts = [];
  for (let i = 0; i < si.count; i++) {
    let m = 0;
    for (let k = 1; k < 4; k++) if (sw.getComponent(i, k) > sw.getComponent(i, m)) m = k;
    if (!headBones.has(mesh.skeleton.bones[si.getComponent(i, m)])) continue;
    mesh.getVertexPosition(i, p);
    pts.push(p.clone().applyMatrix4(mesh.matrixWorld));
  }
  // череп — ближняя к кости головы половина этих вершин и не выше неё на ладонь: без рогов, ушей и низа шеи
  const hp = W(hb);
  const near = pts.filter((v) => v.y < hp.y + 0.12 * (hp.y || 1)).sort((u, v) => u.distanceTo(hp) - v.distanceTo(hp));
  const skull = near.slice(0, Math.max(8, Math.floor(near.length * 0.55)));
  const cen = skull.reduce((a, v) => a.add(v), V(0, 0, 0)).multiplyScalar(1 / Math.max(1, skull.length));
  const ds = skull.map((v) => v.distanceTo(cen)).sort((a, b) => a - b);
  const headR = ds.length ? ds[Math.floor(ds.length * 0.85)] : 0.1;
  const rest = hb.matrixWorld.clone().invert();
  const local = cen.clone().applyMatrix4(rest);
  const headAt = (name) => {
    pose(name);
    if (process.env.DBG) console.log(`   ${name}: кость головы ${W(hb).toArray().map((v) => v.toFixed(2))}, череп ${local.clone().applyMatrix4(hb.matrixWorld).toArray().map((v) => v.toFixed(2))}`);
    return local.clone().applyMatrix4(hb.matrixWorld);
  };
  const head = { idle: yz(headAt('idle')), low: yz(headAt(bird ? 'eat' : 'eat')), run: yz(headAt(bird ? 'run' : 'run')), r: r3(headR) };
  pose('idle');
  // плечи и таз
  const top = (k) => bones[k];
  let fl, fr, hl, hr;
  if (bird) [fl, fr, hl, hr] = [top(B.wings.L), top(B.wings.R), top(B.legs.L[0]), top(B.legs.R[0])];
  else if (B.legs) [fl, fr, hl, hr] = ['FL', 'FR', 'HL', 'HR'].map((k) => top(B.legs[k][0]));
  else {
    const up = (k) => (bones[k] && bones[k].parent && /^bone_/.test(bones[k].parent.name.replace(/^tripo/, '')) ? bones[k].parent : bones[k]);
    [fl, fr, hl, hr] = ['0_Left_Limb_0', '0_Right_Limb_0', '1_Left_Limb_0', '1_Right_Limb_0'].map(up);
  }
  const S = W(fl).add(W(fr)).multiplyScalar(0.5), Hp = W(hl).add(W(hr)).multiplyScalar(0.5);
  const len = Math.abs(S.z - Hp.z) || 0.5;
  const neckBase = W(bones[(B.neck && B.neck[0]) || B.head[0]]);
  // сердце и лёгкие — за плечом, на высоте локтя и выше; шар того же размера, что был у моделей набора
  // (0,105 длины зверя + 4,5 см): «по лопатке» — чистый выстрел, как и обещает справка
  const heart = [r3(S.y * 0.66), r3(S.z - 0.06 * len), r3(bird ? 0.3 * S.y : 0.105 * bodyLen + 0.045)];
  const bodyR = 0.24 * Math.min(S.y, Hp.y) + 0.02;
  // у птицы корпус — от основания хвоста к плечам
  const tb = bird ? W(bones[B.tail[0]]) : null;
  const body = bird
    ? [[r3(tb.y), r3(tb.z)], [r3(S.y * 0.9), r3(S.z)], r3(0.42 * S.y)]
    : [[r3(Math.min(Hp.y, S.y) * 0.82), r3(Hp.z - 0.1 * len)], [r3(S.y * 0.82), r3(S.z + 0.08 * len)], r3(bodyR)];
  const legs = [r3(S.z), r3(Hp.z), r3(0.09 * S.y + 0.02), r3(0.55 * S.y)];
  const neck = [r3(neckBase.y), r3(neckBase.z), r3(Math.max(0.06, headR * 0.75))];
  mixer.stopAllAction();
  mixer.setTime(0);
  wrap.updateMatrixWorld(true);
  return { head, neck, heart, body, legs };
}

const infoPath = path.join(ROOT, 'public/models/fauna/fauna.json');
const info = JSON.parse(fs.readFileSync(infoPath, 'utf8'));
const ids = process.argv.slice(2).filter((a) => BEASTS[a]);
for (const id of ids.length ? ids : Object.keys(BEASTS)) info[id] = await build(id);
fs.writeFileSync(infoPath, JSON.stringify(info));
