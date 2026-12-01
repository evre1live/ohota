// Утренний туман в долине и дым из трубы сруба. (Шейдеры — из «Соснового озера» «Рыбака».)
import * as THREE from 'three';

const MIST_VERT = /* glsl */ `attribute float aW; varying vec3 vW; varying float vWt; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vWt = aW; gl_Position = projectionMatrix * viewMatrix * w; }`;
const MIST_FRAG = /* glsl */ `
uniform sampler2D uDet;
uniform float uTime, uK;
uniform vec3 uCol;
varying vec3 vW;
varying float vWt;
void main() {
  vec2 p = vW.xz;
  vec2 sh = vec2(vW.y * 0.37, vW.y * 0.23); // у каждого слоя свой сдвиг рисунка: клочья не стоят столбом
  float n1 = texture2D(uDet, p * 0.0042 + sh + uTime * vec2(0.0031, 0.0012)).r;
  float n2 = texture2D(uDet, p * 0.011 - sh - uTime * vec2(0.0024, 0.0031)).a;
  // верхние слои — редкие клочья: чем выше слой, тем выше порог, с которого в нём что-то есть
  float body = smoothstep(0.34 + 0.2 * (1.0 - vWt), 0.74 + 0.1 * (1.0 - vWt), n1 * 0.62 + n2 * 0.5);
  float d = length(cameraPosition.xz - p);
  // рядом со смотрящим слой прозрачен: туман виден впереди, над водой, а не стеной перед лицом
  float a = body * uK * smoothstep(7.0, 46.0, d) * (1.0 - smoothstep(300.0, 520.0, d));
  // Плотность убывает с высотой (vWt). С равной плотностью слои издали складывались в ровную светлую полосу с
  // резким верхним краем — «линейкой» поперёк дальнего берега.
  gl_FragColor = vec4(uCol, a * 0.34 * vWt);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
/**
 * Туман над озером: несколько больших полупрозрачных слоёв в метре-трёх над водой, рисунок плывёт.
 * uDet — общая текстура шума (surface.js). Возвращает { set(k, color), update(t) }: k — плотность 0…1.
 */
/**
 * area — { x, z, a, b }: овал, над которым лежит туман; layers — высоты слоёв [y, растяжение];
 * smokeAt — где труба ([x, y, z]) или null.
 */
export function buildMist(scene, uDet, { area, layers = [[0.4, 1], [0.9, 1.03], [1.5, 1.06], [2.2, 1.1], [3.0, 1.14], [4.0, 1.18], [5.2, 1.22], [6.6, 1.26], [8.2, 1.3]], smokeAt = null, steamAt = null } = {}) {
  const smoke = smokeAt ? buildSmoke(scene, smokeAt) : { uCol: { value: new THREE.Color() }, uTime: { value: 0 } };
  // пар над незамерзающей водой: низкий, широкий, медленный (тот же шейдер, что у дыма, — своя программа не нужна)
  const steam = steamAt ? buildSmoke(scene, steamAt, { rise: 3.4, size: 1.7, drift: 0.3, n: 18, a: 0.42 }) : null;
  const uniforms = { uDet, uTime: { value: 0 }, uK: { value: 0 }, uCol: { value: new THREE.Color('#e9f1f4') } };
  const mat = new THREE.ShaderMaterial({ uniforms, vertexShader: MIST_VERT, fragmentShader: MIST_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false });
  const g = new THREE.Group();
  // семь тонких слоёв: вдоль воды каждый виден полоской, вместе они складываются в мягкую дымку без резких линий
  layers.forEach(([y, s], i) => {
    const geo = new THREE.PlaneGeometry(area.a * 2.5 * s, area.b * 2.7 * s);
    // вес слоя: у воды — полный, к верху сходит на нет
    const wt = Math.pow(1 - i / layers.length, 1.7);
    geo.setAttribute('aW', new THREE.Float32BufferAttribute(new Float32Array(geo.attributes.position.count).fill(wt), 1));
    const m = new THREE.Mesh(geo, mat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(area.x, y, area.z);
    m.renderOrder = 4;
    m.frustumCulled = false;
    g.add(m);
  });
  g.name = 'lake-mist';
  scene.add(g);
  return {
    group: g,
    set(k, color) {
      uniforms.uK.value = k;
      g.visible = k > 0.004; // днём слои не рисуются вовсе

      if (color) {
        uniforms.uCol.value.copy(color);
        smoke.uCol.value.copy(color);
        if (steam) steam.uCol.value.copy(color);
      }
    },
    update(t) {
      uniforms.uTime.value = t;
      smoke.uTime.value = t;
      if (steam) steam.uTime.value = t;
    }
  };
}

// ───── дым из трубы избушки: клубы поднимаются, растут и тают, их сносит ветром ─────
const SMOKE_VERT = /* glsl */ `
attribute float aPh;
uniform float uTime, uRise, uSize, uDrift;
uniform vec3 uAt;
varying vec2 vQ;
varying float vA;
void main() {
  float life = fract(uTime * 0.05 + aPh);
  // пар у воды: клуб начинает путь не в одной точке, а по всей полынье
  vec3 at = uAt + vec3(uSize * 1.6 * sin(aPh * 41.0), 0.0, uSize * 1.6 * cos(aPh * 29.0)) * step(1.2, uSize);
  at += vec3(uDrift * (5.5 * life * life) + 0.4 * sin(uTime * 0.7 + aPh * 20.0) * life, uRise * life - uRise * 0.2 * life * life, uDrift * 1.6 * life * life + 0.35 * cos(uTime * 0.6 + aPh * 13.0) * life);
  vec4 mv = viewMatrix * vec4(at, 1.0);
  mv.xy += position.xy * (0.7 + 4.6 * life) * uSize;
  vQ = position.xy;
  vA = smoothstep(0.0, 0.1, life) * pow(1.0 - life, 1.6);
  gl_Position = projectionMatrix * mv;
}`;
const SMOKE_FRAG = /* glsl */ `
uniform vec3 uCol;
uniform float uA;
varying vec2 vQ;
varying float vA;
void main() {
  float r = length(vQ) * 2.0;
  if (r >= 1.0) discard;
  gl_FragColor = vec4(uCol, vA * uA * (1.0 - r * r));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
function buildSmoke(scene, at, { rise = 15, size = 1, drift = 1, n = 14, a = 0.55 } = {}) {
  const N = n;
  const pos = new Float32Array(N * 12);
  const ph = new Float32Array(N * 4);
  const idx = [];
  const Q = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]];
  for (let i = 0; i < N; i++) {
    for (let k = 0; k < 4; k++) {
      pos.set([Q[k][0], Q[k][1], 0], (i * 4 + k) * 3);
      ph[i * 4 + k] = i / N + 0.03 * Math.sin(i * 7.1);
    }
    idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aPh', new THREE.BufferAttribute(ph, 1));
  g.setIndex(idx);
  const uniforms = { uTime: { value: 0 }, uCol: { value: new THREE.Color('#e9f1f4') }, uAt: { value: new THREE.Vector3(...at) }, uRise: { value: rise }, uSize: { value: size }, uDrift: { value: drift }, uA: { value: a } };
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms, vertexShader: SMOKE_VERT, fragmentShader: SMOKE_FRAG, transparent: true, depthWrite: false, fog: false }));
  m.frustumCulled = false;
  m.renderOrder = 4;
  m.name = 'lake-smoke';
  scene.add(m);
  return uniforms;
}
