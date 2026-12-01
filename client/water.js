// Вода бухты: бирюзовая на мели, синяя на глубине, с бликами, сеткой света и пеной у берега.
import * as THREE from 'three';
import { groundH, BOUNDS, WORLD, BACKWATER, SEA, HAS } from './terrain.js';
import { surfaceU } from './surface.js';
import { LOC_ID } from './loc/id.js';

// три волны: направление (x, z), частота, высота, скорость
const WAVES = [
  [0.8, 0.6, 0.22, 0.09, 0.9],
  [-0.4, 0.92, 0.45, 0.05, 1.3],
  [0.95, -0.3, 0.9, 0.022, 1.9]
];
// Зыбь открытого моря: за пределами бухты к мелким волнам прибавляются две длинные (33 и 20 метров от гребня до гребня).
// Лодку и поплавок на них заметно качает; в бухте зыби нет, у берегов островов она гаснет вместе с остальными волнами.
// В открытом океане («Синий простор») зыбь длиннее и выше: три волны по 48, 30 и 20 метров от гребня до гребня.
const OCEAN = LOC_ID === 'blue';
const SWELL = OCEAN
  ? [
      [0.86, 0.51, 0.13, 0.42, 0.86],
      [-0.35, 0.94, 0.21, 0.22, 1.12],
      [0.62, -0.78, 0.31, 0.12, 1.48]
    ]
  : [
      [0.86, 0.51, 0.19, 0.3, 1.02],
      [-0.35, 0.94, 0.31, 0.16, 1.45]
    ];
// Гребень зыби острее и выше, ложбина площе и мельче — как у настоящей волны, а не у синусоиды: к синусу прибавлена
// вторая гармоника (SWELL_Q — её доля). Одна и та же формула — в шейдере воды и в waveH: лодка и поплавок идут по той
// же волне, что видна на экране.
const SWELL_Q = OCEAN ? 0.2 : 0.14;
const SWELL_A = SWELL.reduce((s, w) => s + w[3], 0) * (1 + SWELL_Q);
// где начинается зыбь: от середины бухты (SEA) — ноль до SWELL_R0 метров и в полную силу с SWELL_R1
const SWELL_R0 = SEA.r - 25;
const SWELL_R1 = SEA.r + 70;
/** Сила зыби: 0 — штиль, около 0,75 — ясный день, 1,35 — дождь с ветром. Ставит мир по погоде (world.js). */
export const sea = { k: 0.75 };
/** Насколько точка в открытом море: 0 — бухта, 1 — море. */
export const seaK = (x, z) => {
  const t = Math.max(0, Math.min(1, (Math.hypot(x - SEA.x, z - SEA.z) - SWELL_R0) / (SWELL_R1 - SWELL_R0)));
  return t * t * (3 - 2 * t);
};
// у берега и в заводи волна гаснет
export const waveAmp = (x, z) => {
  const t = Math.max(0, Math.min(1, (-groundH(x, z) - 0.4) / 5.6));
  return 0.12 + 0.88 * t * t * (3 - 2 * t);
};
/** Высота воды в точке: мелкие волны везде, в открытом море — ещё и зыбь. */
export function waveH(x, z, t) {
  let h = 0;
  for (const [dx, dz, k, a, w] of WAVES) h += a * Math.sin((x * dx + z * dz) * k + t * w);
  const s = seaK(x, z) * sea.k;
  if (s > 0.001)
    for (const [dx, dz, k, a, w] of SWELL) {
      const ph = (x * dx + z * dz) * k + t * w;
      h += s * a * (Math.sin(ph) - SWELL_Q * Math.cos(2 * ph));
    }
  return h * waveAmp(x, z);
}
/** Наибольшая высота зыби в точке (без мелких волн) — на столько вода здесь поднимается и опускается. */
export const swellMax = (x, z) => seaK(x, z) * sea.k * SWELL_A;

function tileNoise(x, y, period) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const h = (a, b) => {
    a = ((a % period) + period) % period;
    b = ((b % period) + period) % period;
    let n = Math.imul(a, 374761393) ^ Math.imul(b, 668265263);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  };
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  return h(ix, iy) * (1 - u) * (1 - v) + h(ix + 1, iy) * u * (1 - v) + h(ix, iy + 1) * (1 - u) * v + h(ix + 1, iy + 1) * u * v;
}
function normalTexture(size = 256) {
  const hgt = new Float32Array(size * size);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      let s = 0;
      let amp = 1;
      for (const p of [4, 8, 16, 32]) {
        s += amp * tileNoise((x / size) * p, (y / size) * p, p);
        amp *= 0.55;
      }
      hgt[y * size + x] = s;
    }
  const data = new Uint8Array(size * size * 4);
  const at = (x, y) => hgt[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * 3.2;
      const dy = (at(x, y + 1) - at(x, y - 1)) * 3.2;
      const l = Math.hypot(dx, dy, 1);
      const i = (y * size + x) * 4;
      data[i] = (-dx / l) * 127 + 128;
      data[i + 1] = (-dy / l) * 127 + 128;
      data[i + 2] = (1 / l) * 255;
      data[i + 3] = 255;
    }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}
// сетка света: границы ячеек Вороного, бесшовная
function causticTexture(size = 256, cells = 7) {
  const pts = [];
  let seed = 7;
  const r = () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 4294967296);
  for (let i = 0; i < cells * cells; i++) pts.push([r(), r()]);
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const px = (x / size) * cells;
      const py = (y / size) * cells;
      const cx = Math.floor(px);
      const cy = Math.floor(py);
      let f1 = 9;
      let f2 = 9;
      for (let j = -1; j <= 1; j++)
        for (let i = -1; i <= 1; i++) {
          const gx = cx + i;
          const gy = cy + j;
          const p = pts[(((gy % cells) + cells) % cells) * cells + (((gx % cells) + cells) % cells)];
          const d = Math.hypot(gx + p[0] - px, gy + p[1] - py);
          if (d < f1) {
            f2 = f1;
            f1 = d;
          } else if (d < f2) f2 = d;
        }
      // Свет собирается на границах ячеек: яркая жилка и мягкое свечение вокруг неё. Жилка толще и мягче прежней:
      // тонкие белые линии читались царапинами на воде, а не игрой света.
      const e = f2 - f1;
      const core = Math.pow(Math.max(0, 1 - e / 0.2), 2.2);
      const glow = Math.exp(-e * 6.5) * 0.42;
      const v = Math.min(1, core * 0.78 + glow) * 255;
      const i4 = (y * size + x) * 4;
      data[i4] = data[i4 + 1] = data[i4 + 2] = v;
      data[i4 + 3] = 255;
    }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}
// карта глубин: по ней вода знает, где мель, где берег
/** Карта глубин участка B: по ней вода знает, где мель, берег и пена. floor(x, z) — высота дна и суши. */
function depthTexture(B, w, h, floor = groundH) {
  const data = new Uint8Array(w * h * 4);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const x = B.x0 + ((i + 0.5) / w) * (B.x1 - B.x0);
      const z = B.z0 + ((j + 0.5) / h) * (B.z1 - B.z0);
      const d = Math.max(0, Math.min(16, -floor(x, z)));
      const k = (j * w + i) * 4;
      data[k] = data[k + 1] = data[k + 2] = Math.sqrt(d / 16) * 255;
      data[k + 3] = 255;
    }
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.needsUpdate = true;
  return t;
}
// всё море и дальние острова за его краем — грубее: шаг около 2,5 м
const SEA_B = { x0: WORLD.x0 - 60, x1: WORLD.x1 + 60, z0: WORLD.z0 - 60, z1: WORLD.z1 + 60 };
const FAR = SEA_B; // дальних островов в долине нет: грубая карта глубин — та же долина с запасом
const farFloor = groundH;
const boundsVec = (B) => new THREE.Vector4(B.x0, B.z0, 1 / (B.x1 - B.x0), 1 / (B.z1 - B.z0));
// глубина в точке: в бухте — по подробной карте, дальше — по грубой, у границы плавный переход
const DEPTH_GLSL = /* glsl */ `
uniform sampler2D uDepth, uDepthFar;
uniform vec4 uBounds, uBoundsFar;
float depthAt(vec2 p) {
  vec2 uv = (p - uBounds.xy) * uBounds.zw;
  vec2 e = min(uv, 1.0 - uv) / uBounds.zw;
  float w = clamp(min(e.x, e.y) / 8.0, 0.0, 1.0);
  float far = texture2D(uDepthFar, (p - uBoundsFar.xy) * uBoundsFar.zw).r;
  float near = texture2D(uDepth, clamp(uv, 0.0, 1.0)).r;
  return mix(far, near, w);
}`;

const waveGLSL = WAVES.map(([dx, dz, k, a, w], i) => `
  { float ph = dot(p, vec2(${dx.toFixed(3)}, ${dz.toFixed(3)})) * ${k.toFixed(3)} + uTime * ${w.toFixed(3)};
    h += ${a.toFixed(4)} * sin(ph); g += vec2(${dx.toFixed(3)}, ${dz.toFixed(3)}) * (${(a * k).toFixed(5)} * cos(ph)); }`).join('');
// зыбь: sk — её сила в точке (0 в бухте), hs — высота, gs — уклон. Те же числа, что в waveH.
const swellGLSL = `
  float sk = uSwell * smoothstep(${SWELL_R0.toFixed(1)}, ${SWELL_R1.toFixed(1)}, distance(p, vec2(${SEA.x.toFixed(1)}, ${SEA.z.toFixed(1)})));
  float hs = 0.0; vec2 gs = vec2(0.0);
  if (sk > 0.001) {${SWELL.map(([dx, dz, k, a, w]) => `
    { float ph = dot(p, vec2(${dx.toFixed(3)}, ${dz.toFixed(3)})) * ${k.toFixed(3)} + uTime * ${w.toFixed(3)};
      hs += ${a.toFixed(4)} * (sin(ph) - ${SWELL_Q.toFixed(3)} * cos(2.0 * ph)); gs += vec2(${dx.toFixed(3)}, ${dz.toFixed(3)}) * (${(a * k).toFixed(5)} * (cos(ph) + ${(2 * SWELL_Q).toFixed(3)} * sin(2.0 * ph))); }`).join('')}
  }`;

const VERT = /* glsl */ `
uniform float uTime, uSwell;
${DEPTH_GLSL}
varying vec3 vWorld;
varying float vAmp;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vec2 p = wp.xz; float h = 0.0; vec2 g = vec2(0.0);
  ${waveGLSL}
  ${swellGLSL}
  float dv = depthAt(p);
  float t = clamp((dv * dv * 16.0 - 0.4) / 5.6, 0.0, 1.0);
  vAmp = 0.12 + 0.88 * t * t * (3.0 - 2.0 * t);
  // вдали сетка воды редкая и длинную волну не передаёт — там зыбь остаётся только в свете (уклон считает фрагментный шейдер)
  float nearK = 1.0 - smoothstep(110.0, 240.0, distance(cameraPosition.xz, p));
  wp.y += (h + hs * sk * nearK) * vAmp;
  vWorld = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const FRAG = /* glsl */ `
precision highp float;
uniform float uTime, uGlitter, uFogNear, uFogFar, uSwell, uWind;
uniform vec2 uPath; // во сколько раз усилить дорожку от светила: сами блики и широкое мягкое пятно вокруг них (ночью — лунная дорожка)
uniform vec4 uWat; // из палитры: прозрачность толщи, наименьший «косинус взгляда» для неё, сила отражения неба, сетка света на поверхности
uniform vec2 uSurfD;
uniform float uEdge; // насколько бела кромка воды у берега (в манграх берег — корни и ил, пены почти нет) // до какой глубины идут пенные валы прибоя: [начинают таять, пропали]. В лагуне с садами у самой поверхности — мельче, иначе пена обводит каждый коралловый бугор
uniform vec4 uWat2; // до какой глубины вода бирюзовая; насколько сетка света гаснет над глубиной; насколько она в цвет воды, а не солнца; насколько темнее и синее открытое море
uniform sampler2D uNormal, uCaustic, uDet;
uniform float uCloudK;
${DEPTH_GLSL}
uniform vec3 uShallow, uDeep, uSkyZen, uSkyHor, uSunDir, uSunCol, uFogCol;
uniform sampler2D uRefl;
uniform mat4 uReflM;
uniform float uReflK;
uniform vec3 uCalm;
uniform float uRain, uLight;
uniform sampler2D uRip; // живая рябь вокруг игрока (ripples.js): r — высота воды в метрах
uniform vec4 uRipO; // угол поля в мире (x, z), 1 / сторона поля, 1 / точек по стороне
uniform float uRipK;
uniform sampler2D tScene, tSceneD; // кадр, нарисованный до воды: цвет и глубина (gfx.js, только на «высоком»)
uniform vec4 uSceneR; // 1 / ширина и 1 / высота кадра, ближняя и дальняя плоскости камеры
uniform float uSceneK;
float viewZ(float d) { return uSceneR.z * uSceneR.w / (uSceneR.w - d * (uSceneR.w - uSceneR.z)); }
varying vec3 vWorld;
varying float vAmp;
float ss(float a, float b, float x) { float t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
// Дождь на воде: круги от капель. Вода разбита на ячейки двух размеров; в каждой капля падает в своё место
// и в свой момент, от неё расходится и тает кольцо.
float rainRings(vec2 p, float t) {
  float s = 0.0;
  for (int i = 0; i < 2; i++) {
    float sc = i == 0 ? 1.9 : 3.3;
    vec2 q = p * sc + float(i) * 17.3;
    vec2 c = floor(q);
    vec2 hh = fract(sin(vec2(dot(c, vec2(127.1, 311.7)), dot(c, vec2(269.5, 183.3)))) * 43758.5453);
    float ph = fract(t * (0.85 + hh.x * 0.5) + hh.y * 7.0);
    float r = length(fract(q) - 0.5 - (hh - 0.5) * 0.44);
    s += (1.0 - smoothstep(0.0, 0.045, abs(r - ph * 0.4))) * (1.0 - ph) * (1.0 - ph);
  }
  return s;
}
void main() {
  vec2 p = vWorld.xz; float h = 0.0; vec2 g = vec2(0.0);
  ${waveGLSL}
  ${swellGLSL}
  g = (g + gs * sk) * vAmp;
  // круги от поплавка, всплесков, лодки и капель дождя: уклон воды из поля ряби
  float rip = 0.0; float ripV = 0.0;
  vec2 rq = (p - uRipO.xy) * uRipO.z;
  if (uRipK > 0.0 && rq.x > 0.0 && rq.x < 1.0 && rq.y > 0.0 && rq.y < 1.0) {
    vec2 rr0 = texture2D(uRip, rq).rg; // высота сейчас и шаг назад
    rip = rr0.r; ripV = rr0.r - rr0.g;
    g += vec2(texture2D(uRip, rq + vec2(uRipO.w, 0.0)).r - rip, texture2D(uRip, rq + vec2(0.0, uRipO.w)).r - rip) * (uRipO.z / uRipO.w) * uRipK;
  }
  float open = sk * vAmp; // насколько здесь открытое море с зыбью: 0 — бухта и берега
  float dv = depthAt(p);
  float depth = dv * dv * 16.0;
  vec3 n1 = texture2D(uNormal, p * 0.045 + uTime * vec2(0.012, 0.008)).xyz * 2.0 - 1.0;
  vec3 n2 = texture2D(uNormal, p * 0.13 + uTime * vec2(-0.017, 0.012)).xyz * 2.0 - 1.0;
  float dist = length(cameraPosition - vWorld);
  float calm = 1.0 / (1.0 + dist * 0.012);
  // в открытом море рябь крупнее: гладкой как зеркало воды там не бывает
  float chop = 0.2 * calm * (1.0 + 1.3 * open);
  vec3 N = normalize(vec3(-g.x - (n1.x + n2.x * 0.7) * chop, 1.0, -g.y - (n1.y + n2.y * 0.7) * chop));
  vec3 V = normalize(cameraPosition - vWorld);
  float ndv = max(dot(N, V), 0.0);
  float fres = 0.025 + 0.975 * pow(max(1.0 - ndv, 0.0), 5.0);

  // Кадр под водой (на «высоком»): сколько воды на луче взгляда до первого предмета. По карте глубин вода знала
  // только про дно — сваи, борта, камни и всё, что у самой поверхности, тонуло в ней сразу от кромки.
  // Только вблизи (до 90 м): дальше толщу всё равно задаёт карта глубин, а у дальнего края воды глубина точки под
  // сглаживанием выходит за дальнюю плоскость — расстояние по ней получалось отрицательным, а цвет — «не числом».
  float thick = 1e3; float seen = 0.0; float zw = 1.0; vec2 suv = vec2(0.0);
  if (uSceneK > 0.5 && dist < 90.0) {
    suv = gl_FragCoord.xy * uSceneR.xy;
    zw = viewZ(clamp(gl_FragCoord.z, 0.0, 1.0));
    float zs = viewZ(clamp(texture2D(tSceneD, suv).x, 0.0, 1.0));
    // в этой точке экрана предмет ближе воды (край руки, удилища, сваи): про подводное здесь ничего не известно
    if (zs > zw * 0.9995) { seen = 1.0; thick = clamp((zs - zw) * dist / zw, 0.0, 1e3); }
  }
  float nearK = seen * (1.0 - ss(9.0, 24.0, dist)); // кромки считаем только вблизи: вдали глубина кадра слишком груба

  // толща воды: чем длиннее путь взгляда сквозь неё, тем плотнее цвет; на мели и при взгляде сверху вниз видно дно
  float path = depth / max(ndv, uWat.y);
  float objK = 0.0; // насколько здесь под водой не дно, а предмет ближе дна: свая, камень, борт
  if (seen > 0.5) {
    float farK = ss(40.0, 80.0, dist); // к 80 м толща — снова только по карте глубин
    objK = ss(0.15, 0.6, 1.0 - thick / max(path, 1e-3)) * (1.0 - farK);
    path = min(path, thick + 1e3 * farK);
  }
  float body = 1.0 - exp(-path * uWat.x);
  vec3 c = mix(uShallow, uDeep, ss(1.0, uWat2.x, depth));
  c = mix(uShallow * 1.1 + vec3(0.04, 0.06, 0.04), c, ss(0.0, 2.2, depth));
  // открытое море темнее и синее бухты: под лодкой — глубина
  c = mix(c, uDeep * vec3(0.62, 0.8, 1.0), uWat2.w * min(open, 1.0) * ss(8.0, 14.0, depth));

  // сетка света на поверхности — как на мелководье в ясный день
  vec2 warp = (texture2D(uNormal, p * 0.012 + uTime * 0.003).xy - 0.5) * 0.32;
  float c1 = texture2D(uCaustic, p * 0.075 + uTime * vec2(0.011, 0.007) + n1.xy * 0.035 + warp).r;
  float c2 = texture2D(uCaustic, p * 0.11 - uTime * vec2(0.009, 0.013) + n2.xy * 0.03 - warp * 1.3).r;
  // сетка света — то, что видно на светлом дне сквозь воду: над глубиной её нет
  float net = max(c1 * 0.75, c2 * 0.55) * (1.0 - min(1.0, uWat2.y * 1.2) * ss(2.0, 7.5, depth)) * (1.0 - 0.7 * min(open, 1.0));
  // сетку света на поверхности рисует высокое солнце: к закату (и под луной) она гаснет — блики на воде остаются
  // Вдали сетка гаснет быстро: на всей глади озера она читалась как дно бассейна — там воду рисуют отражение и блики.
  c += mix(uSunCol, uSunCol * (uShallow * 1.5 + 0.25), uWat2.z) * net * uWat.w * uGlitter * ss(0.06, 0.34, uSunDir.y) * (0.35 + 0.65 * body) * 0.62 / (1.0 + dist * 0.06);

  vec3 R = reflect(-V, N);
  vec3 sky = mix(uSkyHor, uSkyZen, pow(max(R.y, 0.0), 0.55));
  if (uReflK > 0.001) {
    // отражение мира: точка воды → место в буфере, снятом зеркальной камерой; рябь сдвигает выборку
    vec4 rc = uReflM * vec4(vWorld.x, 0.0, vWorld.z, 1.0);
    // Отражение не зеркало: рябь его дробит и размывает. Уклон воды вдоль взгляда сдвигает отражение сильнее, чем
    // поперёк, — оно вытягивается к смотрящему дорожками (огни марины, солнце, скалы); на зыби ломается на полосы.
    vec2 vd = normalize(V.xz + vec2(1e-5));
    float rk = (0.11 * calm + 0.02) * (1.0 + 2.2 * min(open, 1.0));
    vec2 nr = N.xz / (1.0 + 3.0 * length(N.xz)); // крутой склон (круг от всплеска) сдвигает отражение не беспредельно
    vec2 roff = vec2(dot(nr, vec2(-vd.y, vd.x)), dot(nr, vd) * 2.4) * rk;
    vec2 ruv = rc.xy / max(rc.w, 1e-4);
    vec3 r1 = texture2D(uRefl, clamp(ruv + roff, 0.003, 0.997)).rgb;
    vec3 r2 = texture2D(uRefl, clamp(ruv + roff * 2.3 + vec2(0.0, 0.004), 0.003, 0.997)).rgb;
    sky = mix(sky, mix(r1, r2, 0.42), uReflK);
  }
  c = mix(c, sky, fres * uWat.z);
  // вблизи вода не ровная заливка: на гранях мелкой ряби она то светлее, то темнее
  c *= 1.0 + (n1.x * 0.6 + n2.y * 0.45) * 0.085 / (1.0 + dist * 0.07);
  // гребень круга светлее, ложбина темнее: круги видны и там, где отражать нечего (и на ступенях без отражений)
  // Светлее и темнее — там, где вода сейчас движется (гребень идёт вверх, ложбина вниз), а не там, где она просто
  // ниже: за кругом вода ещё долго чуть вдавлена, и по одной высоте внутри круга лежало ровное тёмное пятно.
  c = max(c + (uSkyHor * 0.5 + 0.25) * clamp(ripV * 70.0 + rip * 2.5, -0.14, 0.26) * (0.35 + 0.65 * uLight) * uRipK, vec3(0.0));
  if (uRain > 0.02) {
    // круги светлые, как небо; вдали сливаются в рябь и гаснут
    float rr = rainRings(p, uTime) * uRain * (1.0 - ss(22.0, 55.0, dist));
    c = mix(c, uSkyHor * 1.15, min(1.0, rr * 0.5));
  }
  ${OCEAN ? `
  // Океан: солнце просвечивает сквозь гребни зыби — макушка волны с подветренной от солнца стороны светится
  // бирюзой, ложбины между волнами темнее и синее. Так зыбь видна издалека, даже без пены.
  {
    float cr = hs / ${SWELL_A.toFixed(3)};
    float back = pow(max(dot(-V, normalize(vec3(uSunDir.x, 0.25, uSunDir.z))), 0.0), 2.0) * ss(0.02, 0.25, uSunDir.y + 0.1);
    float lift = ss(0.1, 0.95, cr) * open;
    c = mix(c, c * vec3(0.62, 0.7, 0.86), ss(0.0, -0.8, cr) * open * 0.55);
    c += vec3(0.05, 0.32, 0.3) * lift * (0.25 + 0.75 * back) * uLight * (1.0 - fres);
  }` : ''}
  float rs = max(dot(R, uSunDir), 0.0);
  c += uSunCol * (pow(rs, 380.0) * 3.0 * uPath.x + pow(rs, 28.0) * 0.1 * uPath.y) * uGlitter;

  // Барашки: на гребнях зыби вода срывается в пену. Пена лежит вдоль гребня рваной полосой: где ей быть, решают
  // крупные пятна шума (uDet; рисунок крупный, чтобы не расплывался вдали), которые медленно сносит ветром, —
  // гребень проходит, полоса вспыхивает и тает. В тихую погоду барашки редкие, на ветру — по всему морю.
  float caps = 0.0;
  if (open > 0.02) {
    float crest = hs / ${SWELL_A.toFixed(3)}; // −1…1: впадина … гребень
    vec4 blot = texture2D(uDet, p * 0.0062 + uTime * vec2(0.0011, 0.0007)); // где вдоль гребня есть пена: пятна в десятки метров
    vec4 clot = texture2D(uDet, p * 0.047 - uTime * vec2(0.004, 0.0025)); // сами клочья: от полуметра до двух
    float tuft = ss(${OCEAN ? '0.44' : '0.5'} - 0.06 * uWind, ${OCEAN ? '0.5' : '0.56'} - 0.06 * uWind, blot.r * 0.6 + blot.a * 0.4);
    float lace = ss(0.47, 0.55, clot.r * 0.65 + clot.a * 0.35);
    // пена — только у самой макушки гребня: узкая рваная полоса, а не половина волны. Чем сильнее ветер, тем ниже порог
    float top = ${OCEAN ? '0.82' : '0.9'} - 0.3 * uWind; // в океане барашки чаще
    caps = ss(top, top + 0.08, crest + (clot.a - 0.5) * 0.16) * tuft * lace * min(open, 1.0) * (1.0 - 0.6 * ss(180.0, 520.0, dist));
  }
  // Прибой. Кромка воды «дышит»: волна накатывает на берег и отходит (тем же ходом темнеет мокрый песок — surface.js).
  // С глубины к берегу идут пенные валы: резкий передний край, за ним тающий след; на мели вал рассыпается в кружево.
  float swash = sin(uTime * 0.9 + p.x * 0.35 + n1.y * 2.0);
  float lap = 0.1 + 0.07 * swash;
  float edge = (1.0 - ss(0.0, lap + 0.1, depth + n1.x * 0.07)) * uEdge;
  float ph = fract(depth * 0.95 + uTime * 0.17 + n2.x * 0.16 + n1.y * 0.1);
  float crest = ss(0.0, 0.035, ph) * pow(1.0 - ph, 6.0);
  float lace = ss(0.45, 0.85, n1.z * 0.45 + c1 * 0.8 + c2 * 0.35);
  // в тихой заводи прибоя нет: туда волна с моря не доходит
  float surf = ss(uCalm.z, uCalm.z + 12.0, distance(p, uCalm.xy));
  // На крутом берегу (скала, обрыв) валу негде сложиться: там он шёл по линии глубины тонкой ниткой — убираем.
  // Крутизна дна — насколько глубина меняется на метр, по соседним точкам кадра.
  float slope = length(vec2(dFdx(depth), dFdy(depth))) / max(length(vec2(dFdx(p.x), dFdy(p.x))) + length(vec2(dFdx(p.y), dFdy(p.y))), 1e-4) * 1.6;
  float gentle = 1.0 - ss(0.3, 0.75, slope);
  float band = crest * mix(1.0, lace, ss(0.03, 0.3, ph)) * ss(0.05, 0.2, depth) * (1.0 - ss(uSurfD.x, uSurfD.y, depth)) * surf * gentle;
  // у самого берега после наката остаётся тонкое кружево пены — узкой полоской, без молочной каши на мели
  float wash = lace * (1.0 - ss(0.0, 0.13, depth)) * (0.5 + 0.4 * swash) * surf;
  // пена там, где вода упирается в предмет: борт лодки, камень, буй (у свай свои кольца — createFoamRings)
  float contact = (1.0 - ss(0.02, 0.2, thick)) * ss(0.35, 0.8, depth) * nearK * (0.3 + 0.7 * lace) * (0.75 + 0.25 * swash) * uEdge * 0.6;
  float foam = clamp(edge + band + wash * 0.35 + caps * 0.85 + contact, 0.0, 1.0) * step(0.004, dv);
  // пена не светится сама: в сумерках, под тучами и в тумане она сереет вместе со всем миром
  vec3 foamCol = mix(vec3(1.0), uSkyHor, 0.25) * (0.35 + 0.65 * clamp(uGlitter + 0.25, 0.0, 1.0)) * mix(0.5, 1.0, uLight);
  // барашки под тучами не белые, а в тон воде: серая пена на серой воде смотрелась песчаной отмелью
  c = mix(c, mix(foamCol, mix(c, foamCol, 0.5), caps * (1.0 - uLight)), foam * 0.85);

  float alpha = max(max(body, 0.1), max(fres * 0.92, foam));
  // вдали вода сплошная: дна всё равно не разглядеть. Чем выше камера, тем дальше видно дно (с высоты взгляд идёт
  // сквозь воду почти отвесно) — с причала и из лодки всё как раньше, а на снимке сверху лагуна прозрачна
  float hi = max(cameraPosition.y - 4.0, 0.0);
  alpha = max(alpha, ss(70.0 + 2.4 * hi, 170.0 + 4.5 * hi, dist));
  c *= 1.0 - uCloudK * 0.2 * ss(0.5, 0.68, texture2D(uDet, p * 0.0019 + uTime * vec2(0.0021, 0.0012)).r); // тени облаков
  float fog = ss(uFogNear, uFogFar, dist);
  c = mix(c, uFogCol, fog);
  if (seen > 0.5) {
    // мягкая кромка: у предмета и у берега вода сходит на нет, а не режет их ровной линией
    alpha *= mix(1.0, ss(0.0, 0.045, thick), nearK);
    // преломление: всё, что под водой, дрожит вместе с рябью. Если сдвинутая точка попала на предмет над водой — не сдвигаем
    vec2 off = N.xz * (min(thick, 2.0) * 0.22 / max(dist, 1.0));
    off.x *= uSceneR.x / uSceneR.y;
    vec2 buv = clamp(suv + off, 0.002, 0.998);
    if (viewZ(clamp(texture2D(tSceneD, buv).x, 0.0, 1.0)) < zw) buv = suv;
    vec3 und = texture2D(tScene, buv).rgb;
    // до предмета под водой свет идёт сквозь толщу: чем глубже, тем предмет темнее и синее (красное вода съедает
    // первым). Только для того, что ближе дна: само дно уже окрашено толщей по карте глубин
    und *= mix(vec3(1.0), exp(-thick * max(V.y, 0.0) * vec3(0.55, 0.24, 0.15)), objK);
    gl_FragColor = vec4(mix(und, c, alpha), 1.0);
  } else gl_FragColor = vec4(c, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function createWater() {
  // сетка густая в середине бухты и редкая к горизонту
  const n = 170;
  const pos = new Float32Array((n + 1) * (n + 1) * 3);
  const idx = [];
  const map = (u) => 190 * u + 1700 * u * u * u * u * u;
  for (let j = 0; j <= n; j++)
    for (let i = 0; i <= n; i++) {
      const k = (j * (n + 1) + i) * 3;
      pos[k] = map((i / n) * 2 - 1);
      pos[k + 1] = 0;
      pos[k + 2] = map((j / n) * 2 - 1);
    }
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const a = j * (n + 1) + i;
      idx.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2);
    }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setIndex(idx);
  const uniforms = {
    uTime: { value: 0 }, uGlitter: { value: 1 }, uPath: { value: new THREE.Vector2(1, 1) }, uFogNear: { value: 150 }, uFogFar: { value: 1400 },
    uWat: { value: new THREE.Vector4(0.16, 0.18, 0.8, 0.27) }, uWat2: { value: new THREE.Vector4(14, 0.55, 0, 0.45) }, uSurfD: { value: new THREE.Vector2(1.0, 2.3) }, uEdge: { value: 1 }, // прозрачность воды, отражение неба и сетка света — из палитры (palette.js)
    uDepth: { value: depthTexture(BOUNDS, 400, 400) }, uDepthFar: { value: depthTexture(FAR, Math.round((FAR.x1 - FAR.x0) / 2.5), Math.round((FAR.z1 - FAR.z0) / 2.5), farFloor) },
    uNormal: { value: normalTexture() }, uCaustic: { value: causticTexture() }, uDet: surfaceU.uDet, uCloudK: surfaceU.uCloudK,
    uBounds: { value: boundsVec(BOUNDS) }, uBoundsFar: { value: boundsVec(FAR) },
    uShallow: { value: new THREE.Color('#35e0d4') }, uDeep: { value: new THREE.Color('#1273c4') },
    uSkyZen: { value: new THREE.Color('#1f7fe0') }, uSkyHor: { value: new THREE.Color('#a6dcff') },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color('#fff4e0') }, uFogCol: { value: new THREE.Color('#a6dcff') },
    // отражение мира (gfx.js): буфер, матрица «точка мира → место в буфере», сила (0 — отражается только небо)
    uRefl: { value: null }, uReflM: { value: new THREE.Matrix4() }, uReflK: { value: 0 },
    // тихая заводь: прибоя в ней нет. На озере (где моря нет) тихо везде: пенных валов у берега не бывает, только кромка
    uCalm: { value: HAS.sea ? new THREE.Vector3(BACKWATER.x, BACKWATER.z, BACKWATER.r) : new THREE.Vector3(SEA.x, SEA.z, 1e4) },
    uRain: { value: 0 }, // дождь: круги на воде
    uLight: { value: 1 }, // сколько света от солнца: 1 — ясный день
    uSwell: { value: sea.k }, // сила зыби в открытом море — та же, что у waveH (sea.k)
    uWind: { value: 0.2 }, // ветер 0…1: сколько барашков
    // живая рябь (ripples.js): пока поля нет, сила — ноль
    uRip: { value: null }, uRipO: { value: new THREE.Vector4(0, 0, 1 / 56, 1 / 256) }, uRipK: { value: 0 },
    // кадр под водой (gfx.js waterScene): пока его нет, сила — ноль
    tScene: { value: null }, tSceneD: { value: null }, uSceneR: { value: new THREE.Vector4(1, 1, 0.07, 3400) }, uSceneK: { value: 0 }
  };
  const material = new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false });
  const m = new THREE.Mesh(geo, material);
  m.position.set(5, 0, -40);
  m.frustumCulled = false;
  m.renderOrder = 2;
  // густая середина сетки следует за камерой (шагами в одну ячейку): волны под лодкой настоящие и далеко от бухты
  const CELL = (190 * 2) / n;
  const follow = (cam) => m.position.set(Math.round(cam.position.x / CELL) * CELL, 0, Math.round(cam.position.z / CELL) * CELL);
  return { mesh: m, uniforms, follow };
}

const RING_VERT = /* glsl */ `
uniform float uTime, uSwell;
${DEPTH_GLSL}
attribute float aSeed;
varying vec2 vUv;
varying float vSeed;
varying float vDist;
void main() {
  vec4 wp = vec4(position, 1.0);
  vec2 p = wp.xz; float h = 0.0; vec2 g = vec2(0.0);
  ${waveGLSL}
  ${swellGLSL}
  float dv = depthAt(p);
  float t = clamp((dv * dv * 16.0 - 0.4) / 5.6, 0.0, 1.0);
  wp.y += (h + hs * sk) * (0.12 + 0.88 * t * t * (3.0 - 2.0 * t)) + 0.012;
  vUv = uv; vSeed = aSeed;
  vDist = length(cameraPosition - wp.xyz);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const RING_FRAG = /* glsl */ `
precision highp float;
uniform float uTime, uGlitter;
uniform sampler2D uNormal;
uniform vec3 uSkyHor;
varying vec2 vUv;
varying float vSeed;
varying float vDist;
void main() {
  float d = length(vUv); // 1.0 — край сваи
  float n = texture2D(uNormal, vUv * 0.09 + vSeed * 7.0 + uTime * 0.015).x;
  // рваная кромка пены у самой сваи
  float foam = smoothstep(1.7 + n * 0.9, 1.08, d) * smoothstep(0.92, 1.04, d);
  // два расходящихся круга
  float ring = 0.0;
  for (int i = 0; i < 2; i++) {
    float ph = fract(uTime * 0.19 + vSeed + float(i) * 0.5);
    ring += smoothstep(0.2, 0.0, abs(d - (1.25 + ph * 2.7) - n * 0.25)) * (1.0 - ph) * (1.0 - ph);
  }
  float a = clamp(foam * 0.85 + ring * 0.42, 0.0, 1.0) * smoothstep(4.1, 3.3, d) * smoothstep(60.0, 25.0, vDist);
  if (a < 0.01) discard;
  vec3 c = mix(vec3(1.0), uSkyHor, 0.25) * (0.35 + 0.65 * clamp(uGlitter + 0.25, 0.0, 1.0));
  gl_FragColor = vec4(c, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
/** Пена и расходящиеся круги вокруг свай: плоские кольца, которые качаются вместе с водой. spots: [[x, z, радиус], …] */
export function createFoamRings(spots, wU) {
  const n = spots.length;
  const pos = new Float32Array(n * 12);
  const uv = new Float32Array(n * 8);
  const seed = new Float32Array(n * 4);
  const idx = [];
  const Q = [[-1, -1], [-1, 1], [1, 1], [1, -1]];
  spots.forEach(([x, z, r], i) => {
    const K = 4.2;
    Q.forEach(([a, b], k) => {
      pos.set([x + a * r * K, 0, z + b * r * K], (i * 4 + k) * 3);
      uv.set([a * K, b * K], (i * 4 + k) * 2);
      seed[i * 4 + k] = (i * 0.6180339887) % 1;
    });
    idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  geo.setIndex(idx);
  const uniforms = { uTime: wU.uTime, uSwell: wU.uSwell, uDepth: wU.uDepth, uBounds: wU.uBounds, uDepthFar: wU.uDepthFar, uBoundsFar: wU.uBoundsFar, uNormal: wU.uNormal, uGlitter: wU.uGlitter, uSkyHor: wU.uSkyHor };
  const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms, vertexShader: RING_VERT, fragmentShader: RING_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
  m.frustumCulled = false;
  m.renderOrder = 3;
  return m;
}
