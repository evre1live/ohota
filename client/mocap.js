// Движения героев, записанные с людей: жесты, танцы, приветствие, «оглядеться» (этап 36).
//
// Клипы лежат одним файлом (public/models/mocap.json, собирает tools/mocap.js) и не привязаны к герою: в них
// повороты суставов «куклы» — тех же, через которые игра ставит героям все позы (client/hero.js). Поэтому один клип
// подходит всем девяти героям. Файл подгружается при первой надобности; пока его нет, герой делает жест по-старому.
import * as THREE from 'three';

/** Жест → клип и сколько секунд он длится. dance — три разных танца по очереди. */
export const EMOTES = {
  wave: { clip: 'greet_01', dur: 3.4 },
  thumb: { clip: 'clap', dur: 3.6 }, // «класс!» — теперь аплодисменты
  cheer: { clip: 'cheer', dur: 4 },
  dance: { clips: ['dance_01', 'dance_02', 'dance_03'], dur: 7.9 },
  win: { clip: 'victory_celebration', dur: 5.4 },
  sad: { clip: 'frustrated_01', dur: 3.4 }
};
/** Сколько длится жест (и у себя, и у друзей — одно число). */
export const emoteDur = (k) => (EMOTES[k] ? EMOTES[k].dur : 2.6);
/** Клип жеста; n — который по счёту танец. */
export const emoteClip = (k, n = 0) => {
  const e = EMOTES[k];
  return e ? e.clip || e.clips[((n % e.clips.length) + e.clips.length) % e.clips.length] : null;
};
/** Чем герой занят, пока просто стоит: оглядывается, переминается, разминается. */
export const IDLES = ['look_around', 'standing_relax', 'warm_up', 'look_around'];

const lib = { ready: false, failed: false, fps: 20, keys: [], clips: {} };
let loading = null;
const unpack = (b64) => {
  const s = atob(b64);
  const u = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
  return new Int16Array(u.buffer);
};
/** Начать загрузку клипов (можно звать сколько угодно раз). */
export function wantMocap(url = 'models/mocap.json') {
  if (loading || lib.ready || lib.failed || typeof fetch !== 'function') return loading;
  loading = fetch(url)
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
    .then((j) => {
      lib.fps = j.fps;
      lib.keys = j.keys;
      for (const [name, c] of Object.entries(j.clips)) lib.clips[name] = { n: c.n, loop: !!c.loop, dur: (c.n - 1) / j.fps, q: unpack(c.q), hip: unpack(c.hip) };
      lib.ready = true;
    })
    .catch(() => {
      lib.failed = true; // без клипов жесты остаются прежними — из кода
    });
  return loading;
}
export const mocapReady = (name) => lib.ready && !!lib.clips[name];
export const mocapDur = (name) => (lib.clips[name] ? lib.clips[name].dur : 0);

const _a = new THREE.Quaternion();
const _b = new THREE.Quaternion();
/**
 * Поза клипа в момент t: out[сустав] — поворот сустава куклы (в осях героя), hip — сдвиг таза в долях его высоты.
 * → false, если клипа нет.
 */
export function sampleMocap(name, t, out, hip) {
  const c = lib.clips[name];
  if (!c) return false;
  const last = c.n - 1;
  let f = t * lib.fps;
  if (c.loop) f = ((f % last) + last) % last;
  else f = Math.max(0, Math.min(last - 1e-4, f));
  const i = Math.floor(f);
  const k = f - i;
  const K = lib.keys.length;
  for (let j = 0; j < K; j++) {
    const o0 = (i * K + j) * 4;
    const o1 = o0 + K * 4;
    _a.set(c.q[o0], c.q[o0 + 1], c.q[o0 + 2], c.q[o0 + 3]);
    _b.set(c.q[o1], c.q[o1 + 1], c.q[o1 + 2], c.q[o1 + 3]);
    (out[lib.keys[j]] ||= new THREE.Quaternion()).copy(_a).slerp(_b, k).normalize();
  }
  const h0 = i * 3;
  hip.set(c.hip[h0] + (c.hip[h0 + 3] - c.hip[h0]) * k, c.hip[h0 + 1] + (c.hip[h0 + 4] - c.hip[h0 + 1]) * k, c.hip[h0 + 2] + (c.hip[h0 + 5] - c.hip[h0 + 2]) * k).multiplyScalar(1e-4);
  return true;
}
