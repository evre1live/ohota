// Просмотр мира без игры: только рельеф, природа, свет и вода — для снимков с заданных точек.
//   сборка: npx esbuild tools/dev/worldview.js --bundle --format=iife --outfile=public/dev.js
//   страница: /dev.html?q=high&h=7  (в консоли — OHOTA: world, camera, gfx)
import * as THREE from 'three';
import { Gfx } from '../../client/gfx.js';
import { World } from '../../client/world.js';
import { surfaceU } from '../../client/surface.js';
import { heroRim } from '../../client/hero.js';
import { setEnvLight } from '../../client/env.js';
import { groundH, SPAWN } from '../../client/terrain.js';

const q = new URLSearchParams(location.search);
const canvas = document.querySelector('#view');
const gfx = new Gfx(canvas, q.get('q') || 'high');
const world = new World();
const camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.07, 3400);
camera.rotation.order = 'YXZ';
camera.layers.enable(1);
world.scene.add(camera);
gfx.setReflection(world.water.uniforms, [world.water.mesh, world.rings, world.grass.tufts, world.grass.flowers, world.rain.mesh].filter(Boolean));
const g = (window.OHOTA = { gfx, world, scene: world.scene, camera, manual: false, state: 'title', profile: {}, hours: Number(q.get('h') || 7), nowSec: () => performance.now() / 1000, groundH });
camera.position.set(SPAWN.x, groundH(SPAWN.x, SPAWN.z) + 1.65, SPAWN.z);
camera.lookAt(SPAWN.x + 30, 6, SPAWN.z - 40);
const wx = { clear: { cover: 0, rain: 0, fog: 0, wind: 0.2 }, cloudy: { cover: 0.85, rain: 0, fog: 0, wind: 0.35 }, rain: { cover: 1, rain: 1, fog: 0.1, wind: 0.6 }, fog: { cover: 0.5, rain: 0, fog: 1, wind: 0.1 } }[q.get('w') || 'clear'];
let last = performance.now();
g.frame = (now = performance.now()) => {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (gfx.resize()) {
    camera.aspect = gfx.w / gfx.h;
    camera.updateProjectionMatrix();
  }
  const t = g.nowSec();
  world.setWeather(wx, 0);
  world.setClock(g.forceHour ?? g.hours);
  heroRim.uRimCol.value.copy(world.rim);
  heroRim.uRimDir.value.copy(world.lightDir).transformDirection(camera.matrixWorldInverse);
  setEnvLight(0.22 + 0.78 * (1 - world.night));
  const sc = world.scenery;
  sc.schools.update(12345, t);
  const wu = world.water.uniforms;
  sc.fauna.update(dt, t, t, 12345, camera, { light: wu.uLight.value, night: world.night, rain: world.wx.rain, sun: Math.min(1, wu.uGlitter.value), sunCol: wu.uSunCol.value, water: wu.uShallow.value }, sc.schools.centers);
  gfx.atmo = world.atmo;
  world.postRays = gfx.quality === 'high' && gfx.canPost && gfx.air;
  surfaceU.uFoot.value.set(camera.position.x, camera.position.y - 1.4, camera.position.z, 0);
  world.update(dt, t, camera);
  if (!g.manual) gfx.render(world.scene, camera, world.exposure);
  window.__frames = (window.__frames || 0) + 1;
  if (!g.manual) requestAnimationFrame(g.frame);
};
g.ready = () => { const e = sc0().envState(); return e.trees && e.rocks; };
const sc0 = () => world.scenery;
requestAnimationFrame(g.frame);
