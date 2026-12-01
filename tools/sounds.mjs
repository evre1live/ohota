// Дорожка звуков охоты: записи из tools/sound-src → public/audio/sfx-<дорожка>.webm + записи в public/audio/sounds.json.
//
//   node tools/sounds.mjs [tools/sounds-hunt.json]
//
// Каждая запись: в моно 48 кГц, тишина в начале и в конце срезается, громкость приводится к пику manifest.peak (дБ),
// длинный хвост обрезается до maxDur с затуханием. Записи кладутся в одну дорожку через паузу gap; в sounds.json
// у звука name — список [начало, длина] (несколько — варианты одного звука, игра берёт случайный), а tapes[name] —
// имя дорожки: так её находит Audio2.one (client/audio.js), и дорожка грузится, только когда она нужна.
// Нужен ffmpeg с libopus.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const manPath = path.resolve(process.argv[2] || path.join(root, 'tools/sounds-hunt.json'));
const man = JSON.parse(fs.readFileSync(manPath, 'utf8'));
const SR = 48000;
const srcDir = path.join(root, 'tools/sound-src');
const gap = man.gap ?? 0.1;

/** Запись → моно, 48 кГц, без тишины по краям; Float32Array. */
function load(file, s) {
  const thr = s.trimDb ?? -48;
  const af = [
    `silenceremove=start_periods=1:start_threshold=${thr}dB:start_silence=0.004`,
    'areverse',
    `silenceremove=start_periods=1:start_threshold=${thr - 6}dB:start_silence=0.02`,
    'areverse'
  ];
  if (s.hp) af.unshift(`highpass=f=${s.hp}`);
  if (s.lp) af.unshift(`lowpass=f=${s.lp}`);
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', path.join(srcDir, file), '-ac', '1', '-ar', String(SR), '-af', af.join(','), '-f', 'f32le', '-'], { maxBuffer: 1 << 28 });
  return new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4).slice();
}

const parts = [];
const map = {};
let at = 0.05; // как в общей дорожке: первый звук не с нуля
const lead = new Float32Array(Math.round(at * SR));
parts.push(lead);
for (const s of man.sounds) {
  map[s.name] = [];
  for (const file of s.files) {
    let x = load(file, s);
    if (s.start) x = x.subarray(Math.round(s.start * SR));
    // pre: начать за столько секунд до самого громкого места (щелчок затвора должен звучать сразу, а не через треть секунды)
    if (s.pre != null) {
      let pi = 0;
      for (let i = 1; i < x.length; i++) if (Math.abs(x[i]) > Math.abs(x[pi])) pi = i;
      const from = Math.max(0, pi - Math.round(s.pre * SR));
      x = x.subarray(from);
      const f = Math.min(from, Math.round(0.004 * SR)); // мягкий вход
      for (let i = 0; i < f; i++) x[i] *= i / f;
    }
    if (s.maxDur && x.length > s.maxDur * SR) {
      x = x.slice(0, Math.round(s.maxDur * SR));
      const f = Math.round((s.fade ?? 0.05) * SR);
      for (let i = 0; i < f; i++) x[x.length - 1 - i] *= i / f;
    }
    // пик → manifest: целевой уровень (дБ); у каждого звука свой, чтобы игра не подбирала громкость на ходу
    let pk = 0;
    for (const v of x) pk = Math.max(pk, Math.abs(v));
    const k = pk > 0 ? Math.pow(10, (s.peak ?? -3) / 20) / pk : 1;
    for (let i = 0; i < x.length; i++) x[i] *= k;
    // короткое затухание в конце, чтобы срез не щёлкал
    const f = Math.min(x.length, Math.round(0.006 * SR));
    for (let i = 0; i < f; i++) x[x.length - 1 - i] *= i / f;
    const dur = x.length / SR;
    map[s.name].push([+at.toFixed(3), +dur.toFixed(3)]);
    parts.push(x, new Float32Array(Math.round(gap * SR)));
    at += dur + gap;
  }
}
const total = parts.reduce((n, p) => n + p.length, 0);
const all = new Float32Array(total);
let o = 0;
for (const p of parts) (all.set(p, o), (o += p.length));
const out = path.join(root, man.out || `public/audio/sfx-${man.tape}.webm`);
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'f32le', '-ar', String(SR), '-ac', '1', '-i', '-', '-c:a', 'libopus', '-b:a', String(man.kbps || 64) + 'k', '-application', 'audio', out], { input: Buffer.from(all.buffer) });

const jsonPath = path.join(root, 'public/audio/sounds.json');
const j = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));

// Петли (фон): запись уже бесшовная (ElevenLabs, loop). Громкость — по средней (rms, дБ), а не по пику: у фона пиков
// нет. До и после петли — запас по 0,25 с из другого её конца: кодек не слышит краёв, а игра крутит [start, end].
const LEAD = 0.25;
for (const L of man.loops || []) {
  const ch = L.ch || 2;
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', path.join(srcDir, L.file), '-ac', String(ch), '-ar', String(SR), '-f', 'f32le', '-'], { maxBuffer: 1 << 28 });
  let x = new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4).slice();
  const n = x.length / ch;
  let ss = 0;
  for (const v of x) ss += v * v;
  const k = Math.pow(10, (L.rms ?? -26) / 20) / Math.sqrt(ss / x.length);
  for (let i = 0; i < x.length; i++) x[i] = Math.max(-0.99, Math.min(0.99, x[i] * k));
  // шов: скачок на стыке конца с началом против обычного шага между соседними отсчётами
  let step = 0;
  for (let i = ch; i < x.length; i++) step += Math.abs(x[i] - x[i - ch]);
  step /= x.length - ch;
  let seam = 0;
  for (let c = 0; c < ch; c++) seam = Math.max(seam, Math.abs(x[c] - x[x.length - ch + c]));
  const m = Math.round(LEAD * SR) * ch;
  const all = new Float32Array(x.length + 2 * m);
  all.set(x.subarray(x.length - m), 0);
  all.set(x, m);
  all.set(x.subarray(0, m), m + x.length);
  const file = `loop-${L.name}.webm`;
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'f32le', '-ar', String(SR), '-ac', String(ch), '-i', '-', '-c:a', 'libopus', '-b:a', String(L.kbps || (ch === 2 ? 64 : 48)) + 'k', '-application', 'audio', path.join(root, 'public/audio', file)], { input: Buffer.from(all.buffer) });
  (j.loops = j.loops || {})[L.name] = { file, start: LEAD, end: +(LEAD + n / SR).toFixed(6), ch };
  const kb = (fs.statSync(path.join(root, 'public/audio', file)).size / 1024).toFixed(0);
  console.log(`public/audio/${file}: ${(n / SR).toFixed(2)} с, ${ch === 2 ? 'стерео' : 'моно'}, ${kb} КБ; шов ${(seam / step).toFixed(2)} обычного шага`);
}
// прежние звуки этой дорожки убираем (их могли переименовать), остальные дорожки не трогаем
for (const [name, t] of Object.entries(j.tapes || {})) if (t === man.tape) (delete j.tapes[name], delete j.sfx[name]);
for (const [name, list] of Object.entries(map)) {
  if (j.sfx[name] && !(j.tapes || {})[name]) throw new Error(`звук ${name} уже есть в общей дорожке`);
  j.sfx[name] = list;
  (j.tapes = j.tapes || {})[name] = man.tape;
}
fs.writeFileSync(jsonPath, JSON.stringify(j));
const kb = (fs.statSync(out).size / 1024).toFixed(0);
console.log(`${path.relative(root, out)}: ${total / SR | 0} с, ${kb} КБ; звуков ${Object.keys(map).length}, записей ${Object.values(map).reduce((n, l) => n + l.length, 0)}`);
