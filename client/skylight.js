// Свет неба на предметах: небо этого часа отражается в рыбе, героях, лодке и мокрых досках и подкрашивает их тени.
//
// Карты окружения здесь нет. Небо в игре — формула (зенит, горизонт, зарево вокруг солнца, см. world.js), и для
// отражения берётся та же формула, размытая по шероховатости материала. Это десяток действий на точку вместо выборок
// из текстуры: работает на любой ступени качества, меняется вместе с небом каждый кадр, и пересчитывать ничего не нужно
// (готовая «карта окружения» three.js стоила бы сотни миллисекунд на каждое обновление).
// Само солнце в отражение не входит: его блик даёт направленный свет.
import * as THREE from 'three';

/** Числа неба на этот кадр — общие для всех материалов; ставит мир (world.js, setClock). */
export const skyU = {
  uSkyZen: { value: new THREE.Color(0.02, 0.2, 0.8) },
  uSkyHor: { value: new THREE.Color(0.4, 0.8, 1) },
  uSkyGnd: { value: new THREE.Color(0.1, 0.2, 0.2) }, // что отражается снизу: вода и земля
  uSkySun: { value: new THREE.Vector3(0, 1, 0) },
  uSkyGlow: { value: new THREE.Color(0, 0, 0) } // зарево вокруг солнца (луны): цвет и сила
};

const PARS = /* glsl */ `
uniform vec3 uSkyZen, uSkyHor, uSkyGnd, uSkySun, uSkyGlow;
// небо в направлении d; r — шероховатость: у зеркала виден горизонт и узкое зарево, у матового — средний цвет неба
vec3 skyEnv(vec3 d, float r) {
  float soft = mix(0.05, 0.85, r);
  float up = smoothstep(-soft, soft, d.y);
  float y = max(d.y, 0.0);
  vec3 sky = mix(uSkyHor, uSkyZen, mix(sqrt(y), 0.42, r * r));
  sky += uSkyHor * 0.06 * exp(-y * 11.0) * (1.0 - r);
  float sd = max(dot(d, uSkySun), 0.0);
  sky += uSkyGlow * pow(sd, mix(40.0, 1.6, sqrt(r))) * mix(1.0, 0.3, r);
  return mix(uSkyGnd, sky, up);
}
`;
const f = (v) => v.toFixed(3);
/**
 * Вписать свет неба в шейдер стандартного материала (вызывать из onBeforeCompile).
 * spec — доля зеркального отражения, diff — доля рассеянного света (сверх общего света неба: у героев и рыбы он чуть
 * поднимает тени и красит их в цвет неба). В ключ сборки шейдера добавляйте skyKey(spec, diff).
 */
export function addSky(sh, spec = 1, diff = 0) {
  Object.assign(sh.uniforms, skyU);
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', '#include <common>\n' + PARS)
    .replace(
      '#include <lights_fragment_maps>',
      /* glsl */ `#include <lights_fragment_maps>
      {
        vec3 skyR = inverseTransformDirection(reflect(-geometryViewDir, geometryNormal), viewMatrix);
        radiance += skyEnv(skyR, material.roughness) * ${f(spec)};
        ${diff > 0 ? `iblIrradiance += PI * skyEnv(inverseTransformDirection(geometryNormal, viewMatrix), 1.0) * ${f(diff)};` : ''}
      }`
    );
}
export const skyKey = (spec = 1, diff = 0) => `|sky${f(spec)},${f(diff)}`;
/** Материалу без своей доработки шейдера — только свет неба. */
export function withSky(material, spec = 1, diff = 0) {
  material.onBeforeCompile = (sh) => addSky(sh, spec, diff);
  material.customProgramCacheKey = () => 'sky' + skyKey(spec, diff);
  material.needsUpdate = true;
  return material;
}
