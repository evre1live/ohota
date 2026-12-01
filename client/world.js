// Мир «Рябинового кряжа»: рельеф, небо, облака, свет по времени суток — и сборка всего остального.
import * as THREE from 'three';
import { clamp, lerp, sstep, damp, fbm2, canvasTex, rng, TAU, isTouch } from './util.js';
import { groundH, MAP_VIEW, DECKS, HAS, CORDON, TOWER, LAKE, RIVER, TRAILS, BRIDGE, SPRING, cordonAt, trailD, valleyD, woodK, iceK, burnK } from './terrain.js';
import { LOC } from './loc/id.js';
import { ridgeTint, buildRidgeTerrain } from './loc/ridge-world.js';
import { taigaTint, buildTaigaTerrain } from './loc/taiga-world.js';
import { buildMist } from './mist.js';
import { createWater, createFoamRings, sea } from './water.js';
import { buildScenery, FOAM_SPOTS } from './scenery.js';
import { collectDecor } from './decor.js';
import { patchSurface, surfaceU, detailTexture, loadPaint, detail } from './surface.js';
import { ENV } from './envmodels.js';
import { GrassField } from './grass.js';
import { Flags, SunRays } from './flags.js';
import { Rain, Snow } from './weather.js';
import { PAL } from './palette.js';
import { NightFx } from './nightfx.js';
import { skyU } from './skylight.js';

// ключевые часы суток (цвета неба, солнца, воды) — в палитре: palette.js
const cur = { h: 0, sunI: 0, hemiI: 0, stars: 0, glit: 0, exp: 1 };
for (const k of ['zen', 'hor', 'sun', 'hemiS', 'hemiG', 'fog', 'wS', 'wD', 'cloud']) cur[k] = new THREE.Color();
const _ov = new THREE.Color();
const _c1 = new THREE.Color();
function sampleKeys(h) {
  h = ((h % 24) + 24) % 24;
  const KEYS = PAL.keys;
  let i = 0;
  while (i < KEYS.length - 2 && KEYS[i + 1].h <= h) i++;
  const a = KEYS[i];
  const b = KEYS[i + 1];
  const t = clamp((h - a.h) / (b.h - a.h), 0, 1);
  for (const k of ['zen', 'hor', 'sun', 'hemiS', 'hemiG', 'fog', 'wS', 'wD', 'cloud']) cur[k].lerpColors(a[k], b[k], t);
  for (const k of ['sunI', 'hemiI', 'stars', 'glit', 'exp']) cur[k] = lerp(a[k], b[k], t);
  return cur;
}
/**
 * Где солнце в час h: встаёт в 5:00, садится в 21:00. У горизонта оно идёт медленнее, чем в зените (SUN_SLOW): низкий
 * боковой свет с длинными тенями держится дольше — в 19:00 солнце на 14° над горизонтом, а не на 21°, как при ровном ходе.
 */
const SUN_SLOW = 0.35;
export function sunDirection(h, out) {
  const u = (h - 5) / 16;
  const phi = (u - (SUN_SLOW / TAU) * Math.sin(TAU * u)) * Math.PI;
  return out.set(Math.cos(phi), Math.sin(phi) * 0.95, 0.42 * Math.sin(phi) + 0.28).normalize();
}
// Луна встаёт на востоке, когда садится солнце (21:00), идёт невысоко над морем на севере и к рассвету (5:00) садится
// на западе: с причала она видна над водой, и лунная дорожка тянется к ногам. Днём её не видно — она ждёт у горизонта.
const MOON = new THREE.Vector3(0, 0.29, -0.96).normalize();
export function moonDirection(h, out) {
  const hh = ((h % 24) + 24) % 24;
  const u = hh >= 21 ? (hh - 21) / 8 : hh < 5 ? (hh + 3) / 8 : hh < 13 ? 1 : 0;
  const phi = u * Math.PI;
  const [low, arc] = LOC.moon || [0.11, 0.13]; // над морем луна идёт низко; в горах — выше хребта
  return out.set(Math.cos(phi) * 0.82, low + arc * Math.sin(phi), -(0.38 + 0.42 * Math.sin(phi))).normalize();
}

// зимой у рельефа своя программа: лёд вместо песка (surface.js, ICE_TERRAIN) — на странице она одна, лишней нет
const TERRAIN_MAT = patchSurface(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96 }), { terrain: true, ice: !!HAS.taiga });
/** Краски земли — у локации свои (loc/ridge-world.js, loc/taiga-world.js). */
const groundTint = HAS.taiga ? taigaTint : ridgeTint;
const _w = [0, 0, 1, 0];
/** Цвет земли в точке и сколько там травы (0…1) — для пучков травы (grass.js). На склонах, где проступает камень, травы нет. */
function grassTint(x, z, c) {
  const e = 0.7;
  const dx = groundH(x + e, z) - groundH(x - e, z);
  const dz = groundH(x, z + e) - groundH(x, z - e);
  const ny = (2 * e) / Math.hypot(dx, 2 * e, dz);
  if (ny < 0.78) return 0;
  groundTint(c, x, groundH(x, z), z, ny, _w);
  // зимой из-под снега торчит сухая трава: соломенная, а не цвета снега под ней
  if (HAS.taiga) c.setRGB(0.62 + 0.1 * fbm2(x * 0.3, z * 0.3, 2), 0.52 + 0.06 * fbm2(x * 0.3 + 5, z * 0.3, 2), 0.32);
  return _w[0];
}
const _gc = new THREE.Color();
/** Что за земля в точке: высота, уклон (ny) и доли травы, камня, песка и тропы — для зелени у базы (decor.js). */
function groundAt(x, z) {
  const e = 0.7;
  const y = groundH(x, z);
  const dx = groundH(x + e, z) - groundH(x - e, z);
  const dz = groundH(x, z + e) - groundH(x, z - e);
  const ny = (2 * e) / Math.hypot(dx, 2 * e, dz);
  groundTint(_gc, x, y, z, ny, _w);
  return { y, ny, wg: _w[0], wr: _w[1], ws: _w[2], wp: _w[3] };
}
/** Кусок рельефа: сетка по groundH с цветом по вершинам. */
function buildGround(x0, x1, z0, z1, nx, nz) {
  const geo = new THREE.PlaneGeometry(x1 - x0, z1 - z0, nx, nz);
  geo.rotateX(-Math.PI / 2);
  geo.translate((x0 + x1) / 2, 0, (z0 + z1) / 2);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, groundH(p.getX(i), p.getZ(i)));
  geo.deleteAttribute('uv');
  geo.computeVertexNormals();
  const n = geo.attributes.normal;
  const colors = new Float32Array(p.count * 3);
  const ground = new Float32Array(p.count * 4);
  const c = new THREE.Color();
  const w = [0, 0, 1, 0];
  for (let i = 0; i < p.count; i++) {
    groundTint(c, p.getX(i), p.getY(i), p.getZ(i), n.getY(i), w);
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
    ground.set(w, i * 4);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('aGround', new THREE.BufferAttribute(ground, 4));
  const m = new THREE.Mesh(geo, TERRAIN_MAT);
  m.receiveShadow = true;
  m.userData.grid = { x0, x1, z0, z1, nx, nz };
  return m;
}
/**
 * Тень-пятно под каждым деревом и кустом — прямо в цвете земли. У дальних деревьев настоящей тени нет,
 * и без пятна они «висят» над лугом, как наклейки; с пятном стоят на земле, а трава под кронами темнее, как и должна.
 */
function shadeUnderTrees(terrain) {
  const CROWN = { 'env-pine': 0.2, 'env-oak': 0.36, 'env-birch': 0.28, 'env-bush': 0.55, 'env-palm': 0.2 }; // радиус кроны в долях высоты
  for (const m of terrain.children) {
    const g = m.userData.grid;
    if (!g) continue;
    const col = m.geometry.attributes.color;
    const k = new Float32Array(col.count).fill(1);
    const dx = (g.x1 - g.x0) / g.nx;
    const dz = (g.z1 - g.z0) / g.nz;
    for (const id in CROWN)
      for (const t of ENV.flora[id] || []) {
        if (t.x < g.x0 || t.x > g.x1 || t.z < g.z0 || t.z > g.z1) continue;
        const R = Math.max(1.6, CROWN[id] * t.s * 1.3);
        const i0 = Math.max(0, Math.floor((t.x - R - g.x0) / dx));
        const i1 = Math.min(g.nx, Math.ceil((t.x + R - g.x0) / dx));
        const j0 = Math.max(0, Math.floor((t.z - R - g.z0) / dz));
        const j1 = Math.min(g.nz, Math.ceil((t.z + R - g.z0) / dz));
        for (let j = j0; j <= j1; j++)
          for (let i = i0; i <= i1; i++) {
            const d = Math.hypot(g.x0 + i * dx - t.x, g.z0 + j * dz - t.z) / R;
            if (d >= 1) continue;
            const v = 1 - (id === 'env-bush' ? 0.2 : 0.3) * (1 - d * d) ** 1.5;
            const n = j * (g.nx + 1) + i;
            if (v < k[n]) k[n] = v;
          }
      }
    for (let i = 0; i < col.count; i++) if (k[i] < 1) col.setXYZ(i, col.getX(i) * k[i], col.getY(i) * k[i], col.getZ(i) * k[i]);
    col.needsUpdate = true;
  }
}
const SKY_VERT = /* glsl */ `varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }`;
const SKY_FRAG = /* glsl */ `
uniform vec3 uZen, uHor, uSunDir, uSunCol, uMoonDir, uFogC; uniform float uStars, uTime, uCover, uFogK; uniform sampler2D uDet; varying vec3 vDir;
float hash(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
void main(){
  vec3 d = normalize(vDir);
  float y = max(d.y, 0.0);
  vec3 c = mix(uHor, uZen, pow(y, 0.5));
  c = mix(c, uHor * 1.06, exp(-y * 11.0) * 0.6);
  float sd = max(dot(d, uSunDir), 0.0);
  float up = smoothstep(-0.06, 0.03, uSunDir.y);
  // за сплошными облаками диска не видно — только светлое пятно там, где солнце
  c += uSunCol * ((smoothstep(0.9994, 0.9997, sd) * 9.0 + pow(sd, 220.0) * 0.9) * (1.0 - uCover) * (1.0 - uCover) + pow(sd, 9.0) * 0.16 * (1.0 - 0.6 * uCover)) * up;
  // перистые облака высоко в небе: тонкие вытянутые полосы, подсвеченные у солнца
  if (d.y > 0.02) {
    vec2 cu = d.xz / (d.y + 0.18);
    float w1 = texture2D(uDet, cu * vec2(0.05, 0.11) + uTime * vec2(0.0011, 0.0004)).r;
    float w2 = texture2D(uDet, cu * vec2(0.13, 0.31) - uTime * vec2(0.0007, 0.0002)).a;
    float cir = smoothstep(0.5, 0.78, w1 * 0.62 + w2 * 0.5) * smoothstep(0.02, 0.3, d.y) * (0.5 + 0.5 * w2);
    vec3 cc = mix(uHor, vec3(1.0), 0.75) + uSunCol * pow(sd, 6.0) * 0.5 * up;
    c = mix(c, cc, cir * 0.42 * (1.0 - 0.75 * uStars) * (1.0 - uCover));
    // пасмурно: небо затянуто — серый слой с тёмными и светлыми разводами, которые медленно плывут
    if (uCover > 0.002) {
      float l1 = texture2D(uDet, cu * 0.021 + uTime * vec2(0.0019, 0.0008)).r;
      float l2 = texture2D(uDet, cu * 0.058 - uTime * vec2(0.0013, 0.0005)).a;
      float lay = 0.74 + 0.5 * (l1 * 0.62 + l2 * 0.38);
      c *= mix(1.0, lay, uCover * smoothstep(0.02, 0.22, d.y));
    }
  }
  // месяц: диск с тенью сбоку, тесный ореол и широкое мягкое свечение вокруг
  float md = max(dot(d, uMoonDir), 0.0);
  float moon = pow(md, 900.0) * 0.3 + pow(md, 70.0) * 0.13;
  if (md > 0.995) {
    vec3 mr = normalize(cross(vec3(0.0, 1.0, 0.0), uMoonDir));
    vec2 q = vec2(dot(d, mr), dot(d, cross(uMoonDir, mr))) / 0.046;
    float disc = 1.0 - smoothstep(0.9, 1.0, length(q));
    moon += disc * mix(0.06, 1.0, smoothstep(0.84, 0.97, length(q - vec2(0.44, 0.2)))) * 2.1;
  }
  c += vec3(0.86, 0.92, 1.0) * moon * uStars * (1.0 - uCover);
  // звёзды: мелкие — россыпью, крупные — редкие, мерцают каждая в своём ритме
  vec3 gp = d * 330.0; vec3 g = floor(gp);
  float sh = hash(g);
  float st = step(0.9945, sh) * smoothstep(0.42, 0.08, length(fract(gp) - 0.5)) * (0.6 + 0.4 * sin(uTime * 2.0 + hash(g + 3.0) * 30.0)) * (0.7 + 260.0 * max(sh - 0.9965, 0.0));
  c += mix(vec3(0.82, 0.88, 1.0), vec3(1.0, 0.93, 0.82), hash(g + 7.0)) * st * uStars * smoothstep(0.02, 0.25, d.y) * (1.0 - uCover);
  if (d.y < 0.0) c = mix(c, uHor * 0.9, min(1.0, -d.y * 6.0));
  // туман: у горизонта небо тонет в нём целиком, над головой — наполовину
  c = mix(c, uFogC, uFogK * mix(0.96, 0.5, smoothstep(0.0, 0.75, max(d.y, 0.0))));
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/**
 * Кучевое облако с объёмом: купол из шаров, свет слева-сверху, холодная тень снизу, плоское дно.
 * Высота купола считается в массив, из неё — нормали и свет; так облако выглядит лепным, а не плоским пятном.
 */
function cloudTexture(seed) {
  const W = 512;
  const H = 256;
  return canvasTex(W, H, (g) => {
    const r = rng(seed);
    const base = H - 52;
    const puffs = [];
    const n = 15 + Math.floor(r() * 9);
    for (let i = 0; i < n; i++) {
      const t = r();
      const k = Math.sin(t * Math.PI);
      const rad = 22 + k * (28 + r() * 36) + r() * 10;
      puffs.push([70 + t * (W - 140), base - rad * (0.3 + r() * 0.5) - k * r() * 50, rad]);
    }
    const hf = new Float32Array(W * H);
    for (const [px, py, pr] of puffs) {
      const x0 = Math.max(0, Math.floor(px - pr));
      const x1 = Math.min(W - 1, Math.ceil(px + pr));
      const y0 = Math.max(0, Math.floor(py - pr));
      const y1 = Math.min(base, Math.ceil(py + pr));
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) {
          const q = pr * pr - (x - px) * (x - px) - (y - py) * (y - py);
          if (q <= 0) continue;
          const v = Math.sqrt(q) * (0.9 + 0.2 * fbm2(x * 0.045 + seed, y * 0.045, 2));
          if (v > hf[y * W + x]) hf[y * W + x] = v;
        }
    }
    const img = g.createImageData(W, H);
    const d = img.data;
    for (let y = 2; y < H - 2; y++)
      for (let x = 2; x < W - 2; x++) {
        const h = hf[y * W + x];
        if (h <= 0) continue;
        let nx = -(hf[y * W + x + 2] - hf[y * W + x - 2]) / 4;
        let ny = -(hf[(y + 2) * W + x] - hf[(y - 2) * W + x]) / 4;
        const l = Math.hypot(nx, ny, 1);
        nx /= l;
        ny /= l;
        const lit = clamp(nx * -0.5 + ny * -0.66 + 0.56 / l, 0, 1);
        const up = clamp((base - y) / 80, 0, 1);
        const v = (0.42 + 0.58 * lit) * (0.66 + 0.34 * up);
        const k4 = (y * W + x) * 4;
        // свет — чуть тёплый белый, тень — голубовато-серая
        d[k4] = 255 * (0.56 + 0.44 * v);
        d[k4 + 1] = 255 * (0.64 + 0.36 * v);
        d[k4 + 2] = 255 * (0.78 + 0.22 * v);
        d[k4 + 3] = 255 * clamp(h / 9, 0, 1) * clamp((base - y) / 6, 0, 1);
      }
    g.putImageData(img, 0, 0);
    // лёгкая дымка по краям: тот же рисунок, размытый, под низ
    g.globalCompositeOperation = 'destination-over';
    g.globalAlpha = 0.55;
    g.filter = 'blur(7px)';
    g.drawImage(g.canvas, 0, 0);
    g.filter = 'none';
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
  });
}

export class World {
  constructor() {
    const scene = (this.scene = new THREE.Scene());
    scene.fog = new THREE.Fog('#a9dcff', 170, 1700);
    this.terrain = (HAS.taiga ? buildTaigaTerrain : buildRidgeTerrain)(buildGround);
    scene.add(this.terrain);
    this.water = createWater();
    scene.add(this.water.mesh);
    // фактура поверхностей и свет на дне — общие для рельефа и всех построек
    surfaceU.uDet.value = detailTexture(isTouch() ? 512 : 1024);
    this.paint = loadPaint({ lite: isTouch(), offline: !!window.OHOTA_OFFLINE });
    surfaceU.uCaust.value = this.water.uniforms.uCaustic.value;

    this.skyU = {
      uZen: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color() },
      uMoonDir: { value: MOON.clone() }, uStars: { value: 0 }, uTime: { value: 0 }, uDet: surfaceU.uDet,
      uCover: { value: 0 }, uFogK: { value: 0 }, uFogC: { value: new THREE.Color() }
    };
    const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), new THREE.ShaderMaterial({ uniforms: this.skyU, vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false }));
    sky.frustumCulled = false;
    sky.renderOrder = -10;
    scene.add(sky);
    this.sky = sky;

    // облака в два кольца: ближние крупные и дальние у горизонта, плывут с разной скоростью
    this.clouds = new THREE.Group();
    this.cloudsFar = new THREE.Group();
    this.cloudMat = [];
    this.cloudList = [];
    const cr = rng(77);
    const texs = [1, 2, 3, 4, 5].map((n) => cloudTexture(n));
    const N1 = 9;
    const N2 = 12;
    for (let i = 0; i < N1 + N2; i++) {
      const far = i >= N1;
      const map = texs[i % texs.length].clone(); // у каждого облака свой разворот рисунка: свет — со стороны солнца
      map.needsUpdate = true;
      const mat = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, fog: false, opacity: far ? 0.9 : 0.97 });
      mat.userData.op = mat.opacity;
      const a = (i / (far ? N2 : N1)) * TAU + cr() * 0.4;
      const dist = far ? 1500 + cr() * 300 : 820 + cr() * 420;
      const w = far ? 300 + cr() * 260 : 400 + cr() * 380;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w * 0.5), mat);
      m.position.set(Math.cos(a) * dist, far ? 100 + cr() * 110 : 200 + cr() * 330, Math.sin(a) * dist);
      m.lookAt(0, m.position.y * 0.35, 0);
      m.renderOrder = far ? -6 : -5;
      (far ? this.cloudsFar : this.clouds).add(m);
      this.cloudMat.push(mat);
      this.cloudList.push(m);
    }
    scene.add(this.cloudsFar, this.clouds);

    this.hemi = new THREE.HemisphereLight('#d6ecff', '#c4a873', 1);
    scene.add(this.hemi);
    const sun = (this.sun = new THREE.DirectionalLight('#fff6e6', 3));
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera;
    sc.left = sc.bottom = -44;
    sc.right = sc.top = 44;
    sc.near = 1;
    sc.far = 260;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.05;
    sun.shadow.radius = 1.6; // край тени мягче: полутень шириной в ладонь, а не в палец
    scene.add(sun, sun.target);

    // ночные огни: лампочки гирлянд, светлячки, дорожки света на воде — их расставляет окружение
    this.nightfx = new NightFx(scene, this.water.uniforms);
    this.scenery = buildScenery(scene, this.nightfx);
    // глыбы на каменных склонах и мелочь природы — по готовой сетке рельефа; встают вместе с камнями (envmodels.js)
    this.decor = collectDecor(this.terrain, groundAt);
    this.nightfx.build();
    shadeUnderTrees(this.terrain);
    // на телефоне буферы меньше: травы столько же, сколько было до густого луга (≈75 тыс. треугольников), дальний край ближе
    this.grass = new GrassField(scene, grassTint, isTouch() ? { max: 2000, maxFar: 1800, maxFlowers: 500, maxSpikes: 250 } : {});
    this.seabed = { mesh: null, kelp: null }; // дна с водорослями здесь нет (река мелкая, галька — рисунком)
    this.reef = null;
    // флаги на шестах показывают ветер: у кордона и на вышке
    const [fx0, fz0] = cordonAt(18.5, -7.5);
    this.flags = new Flags(scene, [
      { x: fx0, z: fz0, y: groundH(fx0, fz0), h: 5.2, len: 1.7, wide: 1.0, cols: ['#e2562a', '#f4e6c8', '#e2562a'] },
      { x: TOWER.x + 2.6, z: TOWER.z - 2.6, y: TOWER.y + TOWER.h + 0.2, h: 3.4, len: 1.3, wide: 0.8, cols: ['#ffd60a', '#1f3b2a'], pennant: true }
    ]);
    this.rays = new SunRays(scene);
    // утренний туман лежит на дне долины: над рекой и озером гуще, на поляне — клочьями; из трубы сруба идёт дым
    const [cx, cz] = cordonAt(-0.3, 2.7);
    this.mist = buildMist(scene, surfaceU.uDet, {
      area: { x: -14, z: 6, a: 196, b: 190 },
      layers: [[0.5, 1], [1.0, 1.01], [1.6, 1.02], [2.3, 1.03], [3.1, 1.04]],
      smokeAt: [cx, CORDON.y + 6.5, cz],
      steamAt: SPRING ? [SPRING.x, 0.3, SPRING.z] : null
    });
    this.fireflies = null;
    this.rings = FOAM_SPOTS.length ? createFoamRings(FOAM_SPOTS, this.water.uniforms) : null;
    if (this.rings) scene.add(this.rings);
    this.sunDir = new THREE.Vector3(0, 1, 0);
    this.rim = new THREE.Color(0, 0, 0); // кромочный свет героев: цвет и сила на этот час (hero.js)
    this.night = 0;
    this.hours = 12;
    this.exposure = 1;
    // погода: насколько затянуто небо, дождь, туман, ветер (0…1) — меняются плавно
    this.wx = { cover: 0, rain: 0, snow: 0, fog: 0, wind: 0.2 };
    this.wet = 0;
    this.snowy = 0; // сколько снега лежит: копится, пока идёт снег, тает медленно
    this.rain = new Rain(scene);
    this.snowfall = new Snow(scene);
    // Воздух и лучи солнца для итогового прохода «высокого» качества (gfx.js): свечение воздуха в сторону солнца,
    // дымка над водой, лучи из-за скал и крон. postRays — лучи считает итоговый проход (ставит игра).
    this.atmo = { sunDir: new THREE.Vector3(0, 1, 0), rayCol: new THREE.Color(), rays: 0, haze: new THREE.Color(), mist: new THREE.Color(), mistK: 0, hazeL: 1 / 650, mistH: 1 / 7, mistL: 1 / 900 };
    this.postRays = false;
    this.setClock(12);
  }

  /** Погода: w — { cover, rain, fog, wind } от 0 до 1. Значения подтягиваются плавно; dt = 0 — поставить сразу. */
  setWeather(w, dt = 0) {
    const c = this.wx;
    for (const k of ['cover', 'rain', 'snow', 'fog', 'wind']) c[k] = dt > 0 ? damp(c[k], w[k] || 0, 0.9, dt) : w[k] || 0;
    // доски и камни намокают за четверть минуты, а сохнут больше минуты
    this.wet = dt > 0 ? damp(this.wet, c.rain, c.rain > this.wet ? 0.07 : 0.014, dt) : c.rain;
    // снег ложится за полторы-две минуты и тает минут пять (а дождь смывает его быстрее)
    this.snowy = dt > 0 ? damp(this.snowy, c.snow, c.snow > this.snowy ? 0.028 : 0.006 + 0.03 * c.rain, dt) : c.snow;
    // зимняя локация: снег лежит всегда
    if (LOC.wx && LOC.wx.snow) this.snowy = Math.max(this.snowy, LOC.wx.snow);
  }

  /** Утренняя дымка локации в этот час: 0…k (LOC.wx.mist в shared/locations.js). */
  mistAt(h) {
    const m = LOC.wx && LOC.wx.mist;
    if (!m) return 0;
    return m.k * sstep(m.from, m.from + 1, h) * (1 - sstep(m.to - 1.4, m.to, h));
  }
  /** Освещение на заданный час суток. */
  setClock(h) {
    this.hours = h;
    const k = sampleKeys(h);
    const kStars = k.stars; // «ночь» — по часам, а не по тому, видны ли звёзды сквозь облака
    const dayLight = h >= 5 && h < 21;
    sunDirection(h, this.sunDir);
    moonDirection(h, MOON);
    const dir = dayLight ? this.sunDir : MOON;
    // низкое светило светит слабее: солнце у горизонта, луна — пока не поднялась над островами
    const fadeLow = dayLight ? sstep(0.0, 0.12, this.sunDir.y) : sstep(0.03, 0.2, MOON.y);
    // Погода. Пасмурное небо — серое с синевой, яркость берём от неба этого часа; солнце за облаками светит вполсилы,
    // блики на воде и сетка света на дне гаснут; туман и дождь съедают даль.
    const W = this.wx;
    const cov = W.cover;
    // утренняя дымка локации складывается с погодой: над озером до девятого часа стоит туман
    const mist = this.mistAt(h);
    const fogK = Math.max(W.fog, mist);
    const lum = k.hor.r * 0.3 + k.hor.g * 0.5 + k.hor.b * 0.2;
    _ov.setRGB(lum * 0.72, lum * 0.77, lum * 0.84);
    if (cov > 0.001 || fogK > 0.001) {
      k.zen.lerp(_c1.copy(_ov).multiplyScalar(0.66), cov * 0.93);
      k.hor.lerp(_ov, cov * 0.88);
      k.fog.lerp(_c1.copy(_ov).multiplyScalar(1 + 0.12 * fogK), Math.max(cov * 0.88, fogK));
      k.sun.lerp(_c1.copy(_ov).multiplyScalar(1.25), cov * 0.55);
      k.hemiS.lerp(_ov, cov * 0.6);
      k.cloud.lerp(_c1.copy(_ov).multiplyScalar(0.92), cov * 0.85);
      _c1.setRGB(lum * 0.42, lum * 0.52, lum * 0.56);
      // вода под серым небом и в тумане теряет бирюзу
      const wk = Math.min(0.78, cov * 0.62 + fogK * 0.3);
      k.wS.lerp(_c1, wk);
      k.wD.lerp(_c1.multiplyScalar(0.62), wk * 0.9);
      k.sunI *= 1 - 0.62 * cov;
      k.hemiI *= 1 - 0.1 * cov + 0.06 * fogK;
      k.glit *= 1 - 0.86 * cov;
      k.stars *= 1 - 0.95 * Math.max(cov, fogK);
      k.exp *= 1 - 0.07 * W.rain;
      // снег вокруг светлый — свет мягче, но ярче отражён от земли
      k.exp *= 1 - 0.05 * (W.snow || 0) + 0.04 * this.snowy;
    }
    this.sun.color.copy(k.sun);
    this.sun.intensity = k.sunI * (0.25 + 0.75 * fadeLow);
    this.lightDir = dir;
    // кромочный свет героев: в полдень едва заметен, при низком солнце — тёплая кайма, ночью — холодная от луны
    const lowSun = dayLight ? 1 - sstep(0.22, 0.6, this.sunDir.y) : 1;
    this.rim.copy(k.sun).multiplyScalar((dayLight ? 0.3 + 0.42 * lowSun : 0.44) * (1 - 0.6 * cov) * (1 - 0.7 * fogK) * (0.3 + 0.7 * fadeLow));
    this.hemi.color.copy(k.hemiS);
    this.hemi.groundColor.copy(k.hemiG);
    this.hemi.intensity = k.hemiI;
    this.scene.fog.color.copy(k.fog);
    // даль: ясно — 1,7 км; пасмурно чуть ближе; дождь — полкилометра; туман — полторы сотни метров
    const fk = fogK * fogK * (3 - 2 * fogK);
    const sn = W.snow || 0;
    this.scene.fog.near = lerp(lerp(lerp(PAL.fog.near, 30, W.rain), 24, sn), 3, fk);
    this.scene.fog.far = lerp(lerp(lerp(PAL.fog.far - 350 * cov, 560, W.rain), 420, sn), 150, fk);
    const s = this.skyU;
    s.uZen.value.copy(k.zen);
    s.uHor.value.copy(k.hor);
    s.uSunDir.value.copy(this.sunDir);
    s.uSunCol.value.copy(k.sun);
    s.uMoonDir.value.copy(MOON);
    s.uStars.value = k.stars;
    s.uCover.value = cov;
    s.uFogK.value = fogK;
    s.uFogC.value.copy(k.fog);
    {
      // свет неба на предметах (skylight.js): то же небо, что над головой, — в отражениях рыбы, героев и мокрых досок.
      // Снизу отражается вода пополам с землёй; зарево вокруг солнца тем сильнее, чем оно ниже.
      const lit = clamp(0.2 + k.sunI / 3.6, 0, 1);
      skyU.uSkyZen.value.copy(k.zen).lerp(k.fog, fogK * 0.5);
      skyU.uSkyHor.value.copy(k.hor).lerp(k.fog, fogK * 0.9);
      skyU.uSkyGnd.value.copy(k.wS).lerp(k.hemiG, 0.35).multiplyScalar(0.42 * lit);
      skyU.uSkySun.value.copy(dir);
      skyU.uSkyGlow.value.copy(k.sun).multiplyScalar((dayLight ? 0.3 + 0.9 * lowSun : 0.2) * (1 - 0.8 * cov) * (1 - 0.7 * fogK) * (0.3 + 0.7 * fadeLow));
    }
    const w = this.water.uniforms;
    w.uRain.value = W.rain;
    w.uLight.value = clamp(k.sunI / 2.7, 0, 1);
    w.uShallow.value.copy(k.wS);
    w.uDeep.value.copy(k.wD);
    w.uSkyZen.value.copy(k.zen);
    w.uSkyHor.value.copy(k.hor);
    w.uSunDir.value.copy(dir);
    w.uSunCol.value.copy(k.sun);
    w.uFogCol.value.copy(k.fog);
    w.uGlitter.value = k.glit;
    {
      // лунная дорожка ярче, чем дал бы ночной свет сам по себе: и блики, и мягкая полоса света под луной до горизонта
      const nk = clamp(kStars * 1.15, 0, 1);
      const [sharp, soft] = PAL.water.moonPath || [4, 42];
      w.uPath.value.set(lerp(1, sharp, nk), lerp(1, soft, nk));
    }
    const PW = PAL.water;
    w.uWat.value.set(PW.clear, PW.pathMin, PW.fres, PW.net);
    w.uWat2.value.set(PW.deepAt, PW.netDeep, PW.netTint, PW.seaDeep);
    w.uSurfD.value.set(...(PW.surf || [1.0, 2.3]));
    w.uEdge.value = PW.edge ?? 1;
    surfaceU.uBed.value.set(PW.bedNet, PW.bedTint, PW.bedFog, PW.bedDeep);
    surfaceU.uSunC.value.copy(k.sun);
    surfaceU.uWaterS.value.copy(k.wS);
    surfaceU.uWaterD.value.copy(k.wD);
    // сетку света на дне рисует высокое солнце: к закату она гаснет вместе с ним (ночью — слабая, от луны)
    surfaceU.uCaustK.value = k.glit * (dayLight ? Math.max(0.1, sstep(0.05, 0.32, this.sunDir.y)) : 0.35);
    surfaceU.uLeaf.value = clamp(k.sunI / 3, 0, 1) * (0.1 + 0.16 * lowSun) * (1 - 0.5 * cov) * (dayLight ? 1 : 0.4);
    surfaceU.uWet.value = this.wet;
    surfaceU.uSnow.value = this.snowy;
    surfaceU.uWetSky.value.copy(k.hor);
    w.uFogNear.value = this.scene.fog.near;
    w.uFogFar.value = this.scene.fog.far;
    // зыбь в открытом море — по ветру: в ясный день пологая, в дождь лодку качает всерьёз. Одно число и для картинки,
    // и для лодки с поплавком (waveH)
    sea.k = 0.55 + W.wind;
    w.uSwell.value = sea.k;
    w.uWind.value = W.wind;
    surfaceU.uGust.value = 0.8 + 1.7 * W.wind; // кроны и трава: в тихую погоду едва качаются, в дождь гнутся порывами
    for (const m of this.cloudMat) {
      m.color.copy(k.cloud);
      m.opacity = m.userData.op * (1 - 0.45 * cov) * (1 - fogK);
    }
    // рисунок облака отражаем так, чтобы светлый бок смотрел на солнце (или луну)
    for (const c of this.cloudList) {
      c.updateWorldMatrix(true, false);
      const e = c.matrixWorld.elements; // первый столбец — «вправо» у облака
      const flip = e[0] * dir.x + e[2] * dir.z > 0;
      const map = c.material.map;
      map.repeat.x = flip ? -1 : 1;
      map.offset.x = flip ? 1 : 0;
    }
    surfaceU.uCloudK.value = (dayLight ? 1 : 0.35) * (1 - cov); // под сплошными облаками отдельных теней нет
    this.night = clamp(kStars * 1.15, 0, 1);
    this.exposure = k.exp;
    this.scenery.setNight(this.night, 1 - this.night);
    this.scenery.setSun(this.sunDir, dayLight ? (1 - W.rain) * (1 - fogK) * sstep(0.05, 0.3, this.sunDir.y) : 0);
    if (this.mist) this.mist.set(Math.min(1, mist * 3.8 + W.fog * 0.6) * (1 - 0.5 * W.rain), _c1.copy(k.fog).lerp(_ov.setRGB(1, 1, 1), 0.5));
    this.nightfx.setNight(this.night * (1 - 0.7 * fogK)); // в тумане огни тонут
    {
      // воздух: к солнцу он светится тем сильнее, чем оно ниже; дымка над водой гуще утром и под вечер, в туман
      // и в дождь даль и так закрыта — там её почти нет
      const A = this.atmo;
      A.sunDir.copy(dir);
      A.haze.copy(k.sun).multiplyScalar((dayLight ? 0.03 + 0.17 * lowSun : 0.02) * (1 - 0.7 * cov) * (1 - fogK) * (0.25 + 0.75 * fadeLow));
      A.mist.copy(k.fog).lerp(_c1.copy(k.hor), 0.35);
      const edge = dayLight ? Math.max(1 - sstep(6.5, 10, h), sstep(16.5, 19.5, h)) : 0.55;
      A.mistK = (0.05 + 0.11 * edge + 0.3 * mist) * (1 - 0.6 * W.rain) * (1 - fk);
    }
  }

  update(dt, t, camera) {
    this.grass.setRange(detail.grass);
    this.grass.update(camera);
    // цветы и кипрей под снегом не цветут: прячем, пока снег лежит (с запасом, чтобы не мигали на границе)
    for (const fl of [this.grass.flowers, this.grass.spikes]) if (fl && (fl.visible ? this.snowy > 0.45 : this.snowy < 0.35)) fl.visible = !fl.visible;
    this.flags.update(t, this.wx.wind);
    {
      // лучи — только когда солнце низко: на рассвете и на закате; в пасмурную погоду и в тумане их нет
      const y = this.sunDir.y;
      const day = this.hours >= 5 && this.hours < 21;
      const low = day ? sstep(0.005, 0.07, y) * (1 - sstep(0.2, 0.42, y)) : 0;
      const rk = low * 0.55 * (1 - this.wx.cover * 0.85) * (1 - this.wx.fog);
      this.rays.on = detail.rays;
      // на «высоком» лучи считает итоговый проход — по тому, что на самом деле заслоняет солнце; нарисованный веер
      // (он расходится от солнца, даже когда оно целиком за холмом) там не нужен, он остаётся «среднему»
      // (вполсилы: с этапа 33 солнце дольше стоит низко, и веер в полную силу закрывал бы полкадра по полчаса)
      this.rays.update(camera, this.sunDir, this.sun.color, this.postRays ? 0 : rk * 0.45, t);
      this.atmo.rays = rk * 2.6;
      this.atmo.rayCol.copy(this.sun.color);
    }
    this.water.uniforms.uTime.value = t;
    this.water.follow(camera);
    this.nightfx.update();
    if (this.mist) this.mist.update(t);
    if (this.fireflies) this.fireflies.update(t, this.night, this.hours, camera);
    surfaceU.uTimeS.value = t;
    this.skyU.uTime.value = t;
    this.sky.position.copy(camera.position);
    this.sky.scale.setScalar(2500);
    this.clouds.rotation.y = t * 0.0019;
    this.clouds.position.set(camera.position.x, 0, camera.position.z);
    this.cloudsFar.rotation.y = t * 0.0008;
    this.cloudsFar.position.set(camera.position.x, 0, camera.position.z);
    // тени следуют за игроком, шагом в 2 метра — чтобы не «плыли»
    const tx = Math.round(camera.position.x / 2) * 2;
    const tz = Math.round((camera.position.z - 8) / 2) * 2;
    this.sun.target.position.set(tx, 0, tz);
    this.sun.position.set(tx + this.lightDir.x * 120, this.lightDir.y * 120, tz + this.lightDir.z * 120);
    this.scenery.update(dt, t, camera);
    this.rain.update(t, camera, this.wx.rain, this.wx.wind, 1 - this.night);
    this.snowfall.update(t, camera, this.wx.snow, this.wx.wind, 1 - this.night * 0.8);
  }
}

export const SEA_VIEW = MAP_VIEW; // моря нет — карта одна

const mix = (a, b, t) => a + (b - a) * t;
/**
 * Карта долины: вид сверху, рисуется один раз. view — какой прямоугольник мира показать.
 * Нарисована как на макетах: тёплая зелень с горизонталями, охра полян, бирюзовая река, тропы пунктиром.
 */
export function drawMinimap(w = 512, h = 276, view = MAP_VIEW) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  const img = g.createImageData(w, h);
  const { x0, x1, z0, z1 } = view;
  const px = (x1 - x0) / w; // метров в точке
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const x = x0 + ((i + 0.5) / w) * (x1 - x0);
      const z = z0 + ((j + 0.5) / h) * (z1 - z0);
      const hh = groundH(x, z);
      const k = (j * w + i) * 4;
      const n = fbm2(x * 0.06, z * 0.06, 2);
      let r, gg, b;
      const winter = !!HAS.taiga;
      if (hh < -0.1) {
        const t = sstep(-0.1, -4, hh);
        r = mix(96, 44, t), gg = mix(204, 150, t), b = mix(196, 168, t);
        if (winter) (r = 52), (gg = 86), (b = 98); // полынья
      } else if (winter && iceK(x, z) > 0.5) {
        // лёд реки и озера — голубой
        (r = 168 + n * 14), (gg = 200 + n * 12), (b = 222 + n * 8);
      } else {
        const e = Math.max(1.5, px);
        const hx = groundH(x + e, z) - hh;
        const hz = groundH(x, z + e) - hh;
        const steep = Math.hypot(hx, hz) / e;
        const lit = clamp(1 - (hx * 0.9 - hz * 0.55) / e * 0.5, 0.62, 1.3);
        const wd = woodK(x, z);
        const dv = valleyD(x, z);
        if (hh > 120) (r = 236), (gg = 238), (b = 244);
        else if (steep > 0.9 || hh > 70) (r = 150 + n * 20), (gg = 138 + n * 18), (b = 146 + n * 18);
        else if (winter) {
          // зима: поляны белые, тайга — тёмная хвоя на снегу, гарь — серая
          r = mix(232, 70, wd) + n * 10;
          gg = mix(238, 98, wd) + n * 10;
          b = mix(246, 88, wd) + n * 8;
          const bk = burnK(x, z);
          if (bk > 0.05) (r = mix(r, 150, 0.45 * bk)), (gg = mix(gg, 148, 0.45 * bk)), (b = mix(b, 150, 0.45 * bk));
          if (dv > 0) (r = mix(r, 92, 0.45)), (gg = mix(gg, 112, 0.45)), (b = mix(b, 112, 0.45));
        } else {
          // поляны — тёплая охра с зеленью, лес — тёмная зелень, склоны — оливковые
          r = mix(118, 54, wd) + n * 14;
          gg = mix(150, 96, wd) + n * 14;
          b = mix(64, 50, wd) + n * 8;
          if (dv > 0) (r = mix(r, 70, 0.5)), (gg = mix(gg, 92, 0.5)), (b = mix(b, 58, 0.5));
        }
        r *= lit, gg *= lit, b *= lit;
        // горизонтали — тонкими светлыми линиями, как на макете карты
        const step = hh < 30 ? 4 : 12;
        const f = hh / step - Math.floor(hh / step);
        const line = Math.min(f, 1 - f) * step / Math.max(0.08, steep * px);
        if (line < 0.75) winter ? ((r = mix(r, 150, 0.22)), (gg = mix(gg, 168, 0.22)), (b = mix(b, 190, 0.22))) : ((r = mix(r, 215, 0.26)), (gg = mix(gg, 222, 0.26)), (b = mix(b, 160, 0.26)));
        const td = trailD(x, z);
        if (td < Math.max(1.4, px * 0.9)) winter ? ((r = 176), (gg = 140), (b = 98)) : ((r = 240), (gg = 212), (b = 150));
      }
      img.data[k] = r;
      img.data[k + 1] = gg;
      img.data[k + 2] = b;
      img.data[k + 3] = 255;
    }
  g.putImageData(img, 0, 0);
  const X = (x) => ((x - x0) / (x1 - x0)) * w;
  const Z = (z) => ((z - z0) / (z1 - z0)) * h;
  // мост (зимой его нет — переправа по льду)
  g.strokeStyle = HAS.taiga ? 'rgba(0,0,0,0)' : '#5b3d22';
  g.lineWidth = Math.max(2, 3.2 / px);
  g.beginPath();
  g.moveTo(X(BRIDGE.x0), Z((BRIDGE.z0 + BRIDGE.z1) / 2));
  g.lineTo(X(BRIDGE.x1), Z((BRIDGE.z0 + BRIDGE.z1) / 2));
  g.stroke();
  // сруб кордона и вышка
  const house = (x, z, s, roof) => {
    g.fillStyle = '#6b4226';
    g.fillRect(X(x) - s, Z(z) - s * 0.6, s * 2, s * 1.4);
    g.fillStyle = roof;
    g.beginPath();
    g.moveTo(X(x) - s * 1.3, Z(z) - s * 0.5);
    g.lineTo(X(x), Z(z) - s * 1.7);
    g.lineTo(X(x) + s * 1.3, Z(z) - s * 0.5);
    g.closePath();
    g.fill();
  };
  const s = Math.max(2.4, 5 / px);
  house(CORDON.x, CORDON.z, s, '#8a4a32');
  house(TOWER.x, TOWER.z, s * 0.75, '#7c4a33');
  void DECKS, void LAKE, void RIVER, void TRAILS, void HAS, void LOC;
  return c;
}
