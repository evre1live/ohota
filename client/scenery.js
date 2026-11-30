// Окружение «Рябинового кряжа»: природа и постройки (loc/ridge-nature.js), водопад, живность в воде и над лугом,
// готовые модели на местах заготовок (envmodels.js). Мир игры (world.js) спрашивает отсюда то же, что спрашивал
// у прежнего окружения «Рыбака»: ночь, солнце, обновление раз в кадр.
import * as THREE from 'three';
import { syncThin } from './batch.js';
import { upgradeEnv, envNight, envState } from './envmodels.js';
import { rng, sstep, TAU } from './util.js';
import { SCHOOL_HOMES, CAMPFIRE, CORDON, groundH } from './terrain.js';
import { buildRidgeNature, FOAM_ROCKS, SITES } from './loc/ridge-nature.js';
import { buildFalls } from './falls.js';
import { Fauna } from './fauna.js';
import { cullSmall, smallState } from './smalls.js';

/** Где на воде расходятся кольца пены: валуны в реке и опоры моста — [x, z, поперечник]. */
export const FOAM_SPOTS = FOAM_ROCKS;
export { SITES };

const _v3 = new THREE.Vector3();

/** Рыба в воде: тени стаек в омутах реки и в озере (их видно с берега). */
function buildSchools(fauna) {
  const PER = 9;
  const N = 6;
  const centers = [];
  for (let i = 0; i < N; i++) centers.push({ x: 0, z: 0, on: 0, sea: false });
  return {
    centers,
    sea: [],
    /** seed — число комнаты, t — секунды общих часов */
    update(seed, t) {
      const period = 240;
      const k = Math.floor(t / period);
      const ph = (t - k * period) / period;
      const fade = Math.min(1, ph * 12, (1 - ph) * 12);
      for (let i = 0; i < N; i++) {
        const rr = rng((seed ^ Math.imul(k + 1, 2654435761) ^ Math.imul(i + 1, 40503)) >>> 0);
        const home = SCHOOL_HOMES[(i + Math.floor(rr() * 2)) % SCHOOL_HOMES.length];
        const a = rr() * TAU;
        const c = centers[i];
        c.x = home[0] + Math.sin(t / 37 + a) * 2.5;
        c.z = home[1] + Math.cos(t / 43 + a * 2) * 2.5;
        c.on = fade;
        const deep = Math.max(0.3, -groundH(c.x, c.z));
        for (let j = 0; j < PER; j++) {
          const sp = 0.5 + rr() * 0.35;
          const ang = (j / PER) * TAU + t * sp * (i % 2 ? 1 : -1) + rr() * 0.8;
          const rad = 0.9 + rr() * 1.3 + Math.sin(t * 0.7 + j) * 0.2;
          const y = -Math.min(deep * 0.6, 0.3 + rr() * 0.25);
          const s = (0.6 + rr() * 0.5) * (0.001 + c.on) * (deep > 0.5 ? 1 : 0.001);
          fauna.schoolFish(i * PER + j, c.x + Math.cos(ang) * rad, y, c.z + Math.sin(ang) * rad, ang + (i % 2 ? Math.PI / 2 : -Math.PI / 2), s);
        }
      }
    },
    isHot: () => false
  };
}

export function buildScenery(scene, nfx = null) {
  const built = buildRidgeNature(scene);
  const falls = buildFalls(scene);
  const sunAt = new THREE.Vector3(0, 1, 0);
  let sunK = 0;
  const fauna = new Fauna(scene, FOAM_SPOTS);
  const schools = buildSchools(fauna);
  if (nfx) {
    // тёплые отсветы окон сруба и костра — на воде их нет, но свечение в сумерках остаётся
    nfx.wake({ x: CAMPFIRE.x, y: groundH(CAMPFIRE.x, CAMPFIRE.z) + 0.6, z: CAMPFIRE.z }, '#ff9a3c', 0.9, 1.6);
    nfx.wake({ x: CORDON.x, y: CORDON.y + 2.2, z: CORDON.z }, '#ffc56b', 0.5, 2.6);
  }
  const env = upgradeEnv(scene);
  // птиц и зверей у воды, которые были в «Рыбаке», здесь нет: зверей ведёт своя система (hunt/animals.js)
  const critters = { onSound: null, setNight() {}, update() {}, stats: () => ({}) };
  return {
    critters,
    built,
    cityState: () => null,
    /** Для проверок: какие готовые модели локации уже стоят и сколько в них треугольников. */
    envState: () => ({ ...envState(), ...env.scatter.stats() }),
    env,
    setBoard() {},
    nightfx: nfx,
    schools,
    fauna,
    lampLights: [],
    smallState,
    propsState: () => ({ fallback: false }),
    gullsReady: () => true,
    set onGull(fn) {},
    strayProps: () => [],
    /** night: 0 днём … 1 ночью; light — общая яркость дня */
    setNight(night, light) {
      falls.uLight.value = 0.14 + 0.86 * light;
      envNight(night);
    },
    /** Где солнце и видно ли его (0 — ночь, дождь или туман): для радуги в пыли водопада. */
    setSun(dir, k) {
      sunAt.copy(dir);
      sunK = k;
    },
    update(dt, t, camera) {
      syncThin();
      if (camera) {
        env.update(camera, t);
        cullSmall(camera);
      }
      falls.uTime.value = t;
      // радуга видна, когда солнце за спиной у смотрящего, а пыль — перед ним
      if (camera && falls.list.length) {
        camera.getWorldDirection(_v3);
        falls.uRain.value = sunK * sstep(0.05, 0.45, -(_v3.x * sunAt.x + _v3.y * sunAt.y + _v3.z * sunAt.z));
      }
    }
  };
}
