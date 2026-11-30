// Готовит зверей из набора Quaternius «Ultimate Animated Animal Pack» (CC0): модель со скелетом и движениями →
// public/models/fauna/<id>.glb. Сырые файлы — art/kit/raw (вне репозитория; откуда взяты — art/kit.json, sources.an).
//   node tools/animals.js
// Оставляем только нужные движения, пережимаем (meshopt) и записываем размеры в public/models/fauna/fauna.json.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, resample, meshopt, weld, normals } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RAW = path.join(ROOT, 'art/kit/raw/q/quaternius-animated-animals/3D/characters');
const OUT = path.join(ROOT, 'public/models/fauna');
fs.mkdirSync(OUT, { recursive: true });
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
// какие движения нужны игре и под какими именами
const KEEP = { Walk: 'walk', Gallop: 'run', Idle: 'idle', Idle_2: 'look', Idle_Headlow: 'low', Idle_2_HeadLow: 'low', Eating: 'eat', Death: 'death', Attack: 'attack', Attack_Headbutt: 'attack', Idle_HitReact1: 'hit', Gallop_Jump: 'jump' };
const info = {};
for (const [id, file] of [['stag', 'Stag'], ['deer', 'Deer'], ['wolf', 'Wolf'], ['fox', 'Fox']]) {
  const doc = await io.read(path.join(RAW, file + '.gltf'));
  const root = doc.getRoot();
  const clips = {};
  for (const a of root.listAnimations()) {
    const name = KEEP[a.getName()];
    if (!name || clips[name]) {
      a.dispose();
      continue;
    }
    a.setName(name);
    let len = 0;
    for (const s of a.listSamplers()) len = Math.max(len, s.getInput().getMax([])[0]);
    clips[name] = +len.toFixed(2);
  }
  for (const m of root.listMaterials()) m.setMetallicFactor(0).setRoughnessFactor(0.92);
  // размеры в стойке: по вершинам (в единицах модели)
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], v = [0, 0, 0];
  for (const mesh of root.listMeshes())
    for (const p of mesh.listPrimitives()) {
      if (!p.getAttribute('JOINTS_0')) continue;
      const pos = p.getAttribute('POSITION');
      for (let i = 0; i < pos.getCount(); i++) {
        pos.getElement(i, v);
        for (let k = 0; k < 3; k++) {
          lo[k] = Math.min(lo[k], v[k]);
          hi[k] = Math.max(hi[k], v[k]);
        }
      }
    }
  // модели набора гранёные (нормали по граням): склеиваем вершины и считаем нормали заново — шкура гладкая, свет мягкий
  await doc.transform(dedup(), weld(), normals({ overwrite: true }), prune(), resample(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  const out = path.join(OUT, id + '.glb');
  await io.write(out, doc);
  info[id] = { file: `models/fauna/${id}.glb`, lo: lo.map((x) => +x.toFixed(2)), hi: hi.map((x) => +x.toFixed(2)), clips, mats: root.listMaterials().map((m) => m.getName()) };
  console.log(id.padEnd(5), Math.round(fs.statSync(out).size / 1024), 'КБ', JSON.stringify(clips), 'размер', info[id].lo, info[id].hi);
}
fs.writeFileSync(path.join(OUT, 'fauna.json'), JSON.stringify(info));
