// Руки и снаряжение от первого лица: карабин, бинокль, манок. Живут в пространстве камеры (+X вправо, +Y вверх, −Z вперёд).
// Руки — те же, что у выбранного героя (fparms.js); пока модель героя не загрузилась — простые рукавицы.
import * as THREE from 'three';
import { buildRifle, buildBino, buildCall } from './guns.js';
import { heroTemplate } from './hero.js';
import { FpArms } from './fparms.js';
import { withSky } from './skylight.js';
import { damp, clamp, lerp } from './util.js';

const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const v3 = new THREE.Vector3();
const v4 = new THREE.Vector3();
const q1 = new THREE.Quaternion();
const e1 = new THREE.Euler(0, 0, 0, 'YXZ');
const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
/** Поза предмета в кадре: место, поворот (рыскание, тангаж, крен). */
const P = (x, y, z, yaw = 0, pitch = 0, roll = 0) => ({ x, y, z, yaw, pitch, roll });
const mix = (a, b, k, out) => {
  for (const key in a) out[key] = a[key] + (b[key] - a[key]) * k;
  return out;
};
// карабин: у бедра, на бегу (стволом вверх-влево), убран под кадр
const HIP = P(0.165, -0.17, -0.47, 0.09, 0.045, -0.07);
const RUN = P(0.12, -0.25, -0.42, 0.62, 0.4, -0.32);
const DOWN = P(0.24, -0.66, -0.25, 0.3, -0.5, -0.2);
const BOLT = P(0.185, -0.2, -0.37, 0.16, 0.1, 0.42); // передёргиваем затвор: карабин довёрнут затвором к себе
const LOAD = P(0.16, -0.25, -0.36, 0.22, 0.26, 0.62); // заряжаем: ствол вверх, окно к себе
const BINO_REST = P(0.12, -0.27, -0.34, 0.22, -0.5, 0.0);
const BINO_UP = P(0.0, -0.035, -0.115, 0, 0, 0);
const CALL_REST = P(0.21, -0.25, -0.33, 0.42, 0.55, 0.0);
const CALL_UP = P(0.045, -0.115, -0.19, 0.12, 0.34, 0.0);
const ELBOW_R = new THREE.Vector3(0.45, -0.66, 0.02);
const ELBOW_L = new THREE.Vector3(-0.3, -0.7, -0.08);

export class ViewModel {
  constructor(camera) {
    this.camera = camera;
    this.root = new THREE.Group();
    camera.add(this.root);
    this.pivot = new THREE.Group();
    this.root.add(this.pivot);
    this.tools = { rifle: null, bino: null, call: null };
    this.tool = 'rifle';
    this.want = 'rifle';
    this.raise = 1; // 0 — предмет под кадром, 1 — в руках
    this.aimK = 0; // 0 — у бедра, 1 — у плеча (целимся)
    this.useK = 0; // бинокль у глаз, манок у губ
    this.pose = { ...HIP };
    this.kick = 0; // отдача: назад и вверх
    this.kickV = 0;
    this.swayX = 0;
    this.swayY = 0;
    this.t = 0;
    this.walk = 0;
    this.arms = null;
    this.mitts = null;
    this.look = null;
    this.shells = [];
    this.ids = {};
    this.hidden = false;
  }
  setVisible(v) {
    this.shown = v;
    this.root.visible = v && !this.hidden;
  }
  /** Что в руках: модели карабина, бинокля и манка по снаряжению охотника. */
  setGear(equip) {
    const make = { rifle: () => buildRifle(equip.rifle), bino: () => buildBino(equip.optic), call: () => buildCall(equip.call) };
    const idOf = { rifle: equip.rifle, bino: equip.optic, call: equip.call };
    for (const k of Object.keys(make)) {
      if (this.ids[k] === idOf[k] && this.tools[k]) continue;
      if (this.tools[k]) this.pivot.remove(this.tools[k].group);
      this.tools[k] = make[k]();
      this.ids[k] = idOf[k];
      this.tools[k].group.visible = k === this.tool;
      this.pivot.add(this.tools[k].group);
    }
  }
  /** Руки: героя (если его модель загружена) или запасные рукавицы цвета его рукавов. */
  setLook(look) {
    this.look = look;
    if (this.arms) {
      this.root.remove(this.arms.space);
      this.arms = null;
    }
    if (this.mitts) {
      for (const m of this.mitts.all) this.root.remove(m);
      this.mitts = null;
    }
    const tpl = look && look.hero ? heroTemplate(look.hero) : null;
    if (tpl) {
      this.arms = new FpArms(tpl);
      this.arms.space.traverse((o) => o.isMesh && (o.frustumCulled = false));
      this.root.add(this.arms.space);
      return;
    }
    const glove = withSky(new THREE.MeshStandardMaterial({ color: (look && look.gloves && look.gloveC) || '#c9a26a', roughness: 0.85 }), 0.2, 0.1);
    const sleeve = withSky(new THREE.MeshStandardMaterial({ color: (look && look.topC) || '#d9772b', roughness: 0.9 }), 0.2, 0.1);
    const mk = () => {
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 10), glove);
      hand.scale.set(0.9, 0.82, 1.25);
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.05, 0.42, 10), sleeve);
      arm.geometry.translate(0, -0.21, 0);
      for (const m of [hand, arm]) {
        m.frustumCulled = false;
        this.root.add(m);
      }
      return { hand, arm };
    };
    const R = mk(), L = mk();
    this.mitts = { R, L, all: [R.hand, R.arm, L.hand, L.arm] };
  }
  /** Сменить предмет в руках (карабин, бинокль, манок): прежний уходит под кадр, новый поднимается. */
  equip(tool) {
    this.want = tool;
  }
  /** Выстрел: отдача. power — 0…1,5. */
  fire(power = 1) {
    this.kickV += 3.4 * power;
  }
  /** Где дуло (в мире). */
  muzzleWorld(out) {
    const r = this.tools.rifle;
    if (!r) return this.camera.getWorldPosition(out);
    this.camera.updateMatrixWorld();
    this.pivot.updateWorldMatrix(true, false);
    return out.copy(r.muzzle).applyMatrix4(this.pivot.matrixWorld);
  }
  /**
   * st: { aim — целимся (0/1), run — бежим 0…1, speed, crouch, lookDX, lookDY, bolt — передёргиваем затвор (0…1 или −1),
   *       load — заряжаем (0…1 или −1), use — бинокль у глаз или манок у губ (0/1), blow — трубим 0…1, steady — 0…1 (дыхание задержано),
   *       overlay — оптика и бинокль показаны рамкой на экране: модель в это время прячется }
   */
  update(dt, st) {
    this.t += dt;
    const t = this.t;
    // смена предмета
    if (this.want !== this.tool) {
      this.raise = Math.max(0, this.raise - dt * 5.5);
      if (this.raise <= 0) {
        this.tool = this.want;
        for (const k in this.tools) if (this.tools[k]) this.tools[k].group.visible = k === this.tool;
      }
    } else this.raise = Math.min(1, this.raise + dt * 4.2);
    const tool = this.tools[this.tool];
    if (!tool) return;
    const rifle = this.tool === 'rifle';
    const busy = st.bolt >= 0 || st.load >= 0;
    this.aimK = damp(this.aimK, rifle && st.aim && !busy && this.raise > 0.9 && st.run < 0.4 ? 1 : 0, rifle && st.aim ? 13 : 16, dt);
    this.useK = damp(this.useK, !rifle && st.use ? 1 : 0, 9, dt);
    // отдача: пружина
    this.kickV += (-this.kick * 170 - this.kickV * 17) * dt;
    this.kick += this.kickV * dt;
    // инерция: предмет чуть отстаёт от взгляда
    const lag = this.aimK > 0.5 ? 0.25 : 1;
    this.swayX = damp(this.swayX, clamp(-st.lookDX * 0.0009, -0.05, 0.05) * lag, 9, dt);
    this.swayY = damp(this.swayY, clamp(st.lookDY * 0.0009, -0.04, 0.04) * lag, 9, dt);
    const sp = Math.min(1, (st.speed || 0) / 4);
    if (sp > 0.05) this.walk += dt * (5 + sp * 5.5);
    const bobK = sp * (1 - 0.85 * this.aimK) * (st.crouch ? 0.5 : 1);
    const bx = Math.cos(this.walk) * 0.011 * bobK;
    const by = -Math.abs(Math.sin(this.walk)) * 0.012 * bobK + Math.sin(t * 1.6) * 0.0022;

    const p = this.pose;
    let hide = false;
    if (rifle) {
      // цель позы: бедро ↔ бег ↔ затвор/заряжание ↔ прицел
      const ey = tool.eye;
      const ADS = (this._ads ||= P(0, 0, 0));
      ADS.x = 0;
      ADS.y = -ey.y;
      ADS.z = -ey.z;
      ADS.yaw = ADS.pitch = ADS.roll = 0;
      const base = (this._base ||= P(0, 0, 0));
      mix(HIP, RUN, ss(0.3, 1, st.run) * (1 - this.aimK), base);
      const bk = st.bolt >= 0 ? ss(0, 0.16, st.bolt) * (1 - ss(0.84, 1, st.bolt)) : 0;
      const lk = st.load >= 0 ? ss(0, 0.12, st.load) * (1 - ss(0.9, 1, st.load)) : 0;
      this.boltK = damp(this.boltK || 0, bk, 16, dt);
      this.loadK = damp(this.loadK || 0, lk, 12, dt);
      mix(base, BOLT, this.boltK, base);
      mix(base, LOAD, this.loadK, base);
      mix(base, ADS, ss(0, 1, this.aimK), p);
      // у открытого прицела карабин остаётся в кадре; оптика показана рамкой — модель прячем у самого глаза
      hide = !!st.overlay;
      this.animBolt(tool, st, dt);
    } else if (this.tool === 'bino') {
      mix(BINO_REST, BINO_UP, ss(0, 1, this.useK), p);
      hide = !!st.overlay;
    } else {
      mix(CALL_REST, CALL_UP, ss(0, 1, this.useK), p);
      // трубим: труба чуть ходит
      p.pitch += Math.sin(t * 5.2) * 0.02 * (st.blow || 0);
    }
    const low = 1 - ss(0, 1, this.raise);
    const piv = this.pivot;
    piv.position.set(p.x + bx + this.swayX * 0.5 + (DOWN.x - p.x) * low * 0.3, p.y + by + this.swayY * 0.5 + (DOWN.y - p.y) * low + this.kick * 0.012, p.z + this.kick * 0.055 + (DOWN.z - p.z) * low * 0.4);
    e1.set(p.pitch + this.kick * 0.085 + this.swayY * 1.2 + (DOWN.pitch - p.pitch) * low, p.yaw + this.swayX * 1.4, p.roll + bx * 1.6);
    piv.quaternion.setFromEuler(e1);
    this.hidden = hide;
    this.root.visible = !!this.shown && !hide;
    if (hide) return;
    piv.updateMatrix();
    this.hands(tool, st);
    this.stepShells(dt);
  }
  /** Затвор: рукоять вверх — назад — вперёд — вниз; на середине вылетает гильза. */
  animBolt(tool, st, dt) {
    const b = st.bolt >= 0 ? st.bolt : -1;
    const l = st.load >= 0 ? st.load : -1;
    let up = 0, back = 0;
    if (b >= 0) {
      up = ss(0.14, 0.3, b) * (1 - ss(0.74, 0.9, b));
      back = ss(0.3, 0.46, b) * (1 - ss(0.56, 0.72, b));
      if (b > 0.42 && !this.ejected) {
        this.ejected = true;
        this.eject(tool);
      }
    } else this.ejected = false;
    if (l >= 0) {
      up = Math.max(up, ss(0.06, 0.16, l) * (1 - ss(0.86, 0.96, l)));
      back = Math.max(back, ss(0.14, 0.24, l) * (1 - ss(0.78, 0.88, l)));
    }
    tool.handle.rotation.z = up * 1.05;
    tool.bolt.position.z = 0.03 + back * 0.072;
  }
  eject(tool) {
    const geo = (this._shellG ||= new THREE.CylinderGeometry(0.0052, 0.0058, 0.036, 8));
    const mat = (this._shellM ||= withSky(new THREE.MeshStandardMaterial({ color: '#d8a640', roughness: 0.3, metalness: 0.9 }), 1, 0));
    const m = new THREE.Mesh(geo, mat);
    m.frustumCulled = false;
    v1.set(0.014, 0.036, -0.03).applyMatrix4(this.pivot.matrix);
    m.position.copy(v1);
    this.root.add(m);
    this.shells.push({ m, vx: 0.9 + Math.random() * 0.5, vy: 1.3 + Math.random() * 0.4, vz: 0.25 + Math.random() * 0.3, life: 0.8, rx: 9 + Math.random() * 8, rz: 7 + Math.random() * 6 });
  }
  stepShells(dt) {
    for (let i = this.shells.length - 1; i >= 0; i--) {
      const s = this.shells[i];
      s.life -= dt;
      s.vy -= 6.5 * dt;
      s.m.position.x += s.vx * dt;
      s.m.position.y += s.vy * dt;
      s.m.position.z += s.vz * dt;
      s.m.rotation.x += s.rx * dt;
      s.m.rotation.z += s.rz * dt;
      if (s.life <= 0) {
        this.root.remove(s.m);
        this.shells.splice(i, 1);
      }
    }
  }
  /** Кисти на предмете: куда лечь кулакам и куда уходят локти. */
  hands(tool, st) {
    const M = this.pivot.matrix;
    const Q = this.pivot.quaternion;
    const at = (x, y, z, out) => out.set(x, y, z).applyMatrix4(M);
    const dir = (x, y, z, out) => out.set(x, y, z).applyQuaternion(Q).normalize();
    let gR, aR, fR, gL, aL, fL;
    const R = (this._R ||= { g: new THREE.Vector3(), a: new THREE.Vector3(), f: new THREE.Vector3() });
    const L = (this._L ||= { g: new THREE.Vector3(), a: new THREE.Vector3(), f: new THREE.Vector3() });
    if (this.tool === 'rifle') {
      // правая — на шейке приклада; на время перезарядки уходит к рукояти затвора
      const bk = Math.max(this.boltK || 0, (this.loadK || 0) * 0.9);
      at(0.004, -0.03, 0.04, v1);
      const hb = tool.bolt.position;
      at(0.05, hb.y - 0.002 + Math.sin(tool.handle.rotation.z) * 0.03, hb.z + 0.004, v2);
      gR = R.g.copy(v1).lerp(v2, bk);
      aR = dir(0, 0.5, -1, R.a);
      fR = dir(-1, -0.25, 0, R.f);
      // левая — под цевьём
      gL = at(-0.002, -0.034, -0.265, L.g);
      aL = dir(0.25, 0.1, -1, L.a);
      fL = dir(0.9, 0.5, 0, L.f);
    } else if (this.tool === 'bino') {
      gR = at(0.047, -0.012, 0.0, R.g);
      aR = dir(0, 0.2, -1, R.a);
      fR = dir(-1, 0.1, 0, R.f);
      gL = at(-0.047, -0.012, 0.0, L.g);
      aL = dir(0, 0.2, -1, L.a);
      fL = dir(1, 0.1, 0, L.f);
    } else {
      const len = tool.len;
      gR = at(0.0, -0.004, -len * 0.3, R.g);
      aR = dir(0, 0.15, -1, R.a);
      fR = dir(-1, -0.2, 0, R.f);
      // левая поддерживает раструб, когда трубим; иначе опущена за кадр
      at(-0.01, -0.03, -len * 0.82, v1);
      v2.set(-0.34, -0.62, -0.2);
      gL = L.g.copy(v2).lerp(v1, ss(0.2, 1, this.useK));
      aL = dir(0.2, 0.2, -1, L.a);
      fL = dir(0.9, 0.5, 0, L.f);
    }
    if (this.arms) {
      this.arms.arm('R', gR, aR, ELBOW_R, 0, fR);
      this.arms.arm('L', gL, aL, ELBOW_L, 0, fL);
    } else if (this.mitts) {
      const put = (h, g, elbow) => {
        h.hand.position.copy(g);
        h.hand.quaternion.copy(Q);
        h.arm.position.copy(g);
        v3.copy(elbow).sub(g).normalize();
        h.arm.quaternion.setFromUnitVectors(v4.set(0, -1, 0), v3);
      };
      put(this.mitts.R, gR, ELBOW_R);
      put(this.mitts.L, gL, ELBOW_L);
    }
  }
}
export { lerp, q1 };
