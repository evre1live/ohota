// Друзья в долине: герой с карабином (или биноклем, манком) в руках и рюкзаком за спиной — по данным с сервера.
import * as THREE from 'three';
import { Character } from './character.js';
import { buildRifle, buildBino, buildCall, buildPack } from './guns.js';
import { emoteDur } from './mocap.js';
import { S, FLAG, TOOL_ID } from './proto.js';
import { angDiff, lerp, clamp } from './util.js';

const DELAY = 0.14;
// Позы рук охотника (углы суставов куклы, character.js): карабин у груди, у плеча, бинокль у глаз, манок у губ.
export const POSES = {
  carry: { aRx: -0.25, aRz: 0.05, eR: -1.25, rod: 2.02, aLx: -0.85, aLz: -0.55, eL: -0.95 },
  aim: { aRx: -1.32, aRz: 0.1, eR: -1.55, rod: 2.87, aLx: -1.42, aLz: -0.4, eL: -0.35 },
  bino: { aRx: -1.2, aRz: 0.42, eR: -2.0, rod: 3.6, aLx: -1.2, aLz: -0.42, eL: -2.0 },
  binoRest: { aRx: -0.6, aRz: 0.25, eR: -1.7, rod: 2.65, aLx: -0.6, aLz: -0.25, eL: -1.7 },
  call: { aRx: -1.1, aRz: 0.36, eR: -1.95, rod: 3.2 },
  callRest: { aRx: -0.2, aRz: -0.1, eR: -0.9, rod: 1.7 }
};
// Как лежит предмет в кисти героя. Гнездо j.rod: +Y — «вдоль удилища» (сюда смотрит ствол), −Z — верх предмета.
const HOLD = {
  rifle: { p: [0, -0.01, 0.01], r: [Math.PI / 2, 0, Math.PI] },
  bino: { p: [0.04, 0.03, 0.0], r: [Math.PI / 2, 0, Math.PI] },
  call: { p: [0, 0.02, 0], r: [Math.PI / 2, 0, Math.PI] }
};

export class Remote {
  constructor(scene, p) {
    this.scene = scene;
    this.id = p.id;
    this.slot = p.slot;
    this.mode = p.mode;
    this.card = null;
    this.char = new Character(p.card.look);
    this.char.group.visible = false;
    scene.add(this.char.group);
    this.tools = {};
    this.tool = '';
    this.a = null;
    this.b = null;
    this.emote = null;
    this.emoteT = 0;
    this.say = '';
    this.sayT = 0;
    this.talk = 0;
    this.pack = null;
    this.setCard(p.card);
    if (p.st) this.push(p.st, performance.now() / 1000);
  }
  setCard(card) {
    const old = this.card || {};
    this.card = card;
    if (JSON.stringify(old.look) !== JSON.stringify(card.look)) this.char.setLook(card.look);
    const mk = { rifle: () => buildRifle(card.rifle || 'rifle1').group, bino: () => buildBino(card.optic || 'bino1').group, call: () => buildCall(card.call || 'call1').group };
    const idOf = { rifle: card.rifle, bino: card.optic, call: card.call };
    const oldId = { rifle: old.rifle, bino: old.optic, call: old.call };
    for (const k of Object.keys(mk)) {
      if (this.tools[k] && idOf[k] === oldId[k]) continue;
      if (this.tools[k]) this.tools[k].parent && this.tools[k].parent.remove(this.tools[k]);
      const g = (this.tools[k] = mk[k]());
      g.traverse((o) => o.isMesh && ((o.castShadow = true), (o.frustumCulled = true)));
      if (k === 'bino') g.scale.setScalar(1.45); // издали бинокль у глаз должен читаться
      g.visible = false;
    }
    if (old.pack !== card.pack || !this.pack) {
      if (this.pack && this.pack.parent) this.pack.parent.remove(this.pack);
      this.pack = buildPack(card.pack || 'pack1').group;
    }
    this.tool = '';
  }
  /**
   * Вложить предмет в руку героя (гнездо появляется, когда загрузилась его модель). Бинокль у глаз и манок у губ
   * держатся за голову — так они точно на месте при любом росте героя; бинокль без дела висит на груди.
   */
  hold(tool, use) {
    const J = this.char.j;
    const sock = J && J.rod;
    if (!sock) return;
    const key = tool + (use ? '+' : '');
    // кукла героя пересобирается, когда догрузилась его модель: гнёзда новые — вкладываем заново
    if (this.tool === key && this.sock === sock) return;
    this.tool = key;
    this.sock = sock;
    const put = (g, parent, p, r, vis) => {
      if (g.parent !== parent) parent.add(g);
      g.position.set(p[0], p[1], p[2]);
      g.rotation.set(r[0], r[1], r[2]);
      g.visible = vis;
    };
    put(this.tools.rifle, sock, HOLD.rifle.p, HOLD.rifle.r, tool === 'rifle');
    if (tool === 'bino' && use) put(this.tools.bino, J.head, [0, 0.03, 0.25], [0, Math.PI, 0], true);
    else put(this.tools.bino, J.torso, [0, 0.2, 0.17], [-1.1, Math.PI, 0], tool === 'bino');
    if (tool === 'call' && use) put(this.tools.call, J.head, [0.01, -0.07, 0.2], [0.3, Math.PI, 0], true);
    else put(this.tools.call, sock, HOLD.call.p, HOLD.call.r, tool === 'call');
    // рюкзак — на спину (к корпусу куклы)
    if (J.torso && this.pack.parent !== J.torso) {
      J.torso.add(this.pack);
      this.pack.position.set(0, 0.02, -0.14);
      this.pack.rotation.set(0, Math.PI, 0);
      this.pack.scale.setScalar(0.92);
    }
  }
  push(st, now) {
    this.a = this.b || { t: now - 0.08, s: st };
    this.b = { t: now, s: st };
  }
  event(k, d) {
    if (k === 'emote') {
      this.emote = d.e;
      this.emoteT = emoteDur(d.e);
      this.emoteN = d.n | 0;
    }
  }
  bubble(text, sec = 5) {
    this.say = text;
    this.sayT = sec;
  }
  update(dt, now, visible) {
    const g = this.char.group;
    if (!this.b || !visible) {
      g.visible = false;
      return;
    }
    g.visible = true;
    const a = this.a.s, b = this.b.s;
    const span = Math.max(0.03, this.b.t - this.a.t);
    const k = clamp((now - DELAY - this.a.t) / span, 0, 1.6);
    const L = (i) => lerp(a[i], b[i], k);
    const x = L(S.X), y = L(S.Y), z = L(S.Z);
    const yaw = a[S.YAW] + angDiff(a[S.YAW], b[S.YAW]) * Math.min(1, k);
    const flags = b[S.FLAGS] | 0;
    const crouch = !!(flags & FLAG.crouch);
    const tool = TOOL_ID[b[S.TOOL] | 0] || 'rifle';
    this.hold(tool, !!(flags & FLAG.use));
    g.position.set(x, y, z);
    g.rotation.y = yaw + Math.PI;
    if (this.emoteT > 0) this.emoteT -= dt;
    if (this.sayT > 0) this.sayT -= dt;
    const aim = !!(flags & FLAG.aim);
    const use = !!(flags & FLAG.use);
    const base = tool === 'rifle' ? (aim ? POSES.aim : POSES.carry) : tool === 'bino' ? (use ? POSES.bino : POSES.binoRest) : use ? POSES.call : POSES.callRest;
    const P = (this._P ||= {});
    for (const key in P) delete P[key];
    Object.assign(P, base);
    const sp = b[S.SPEED];
    if (crouch) {
      // крадётся: ноги согнуты, корпус наклонён; на ходу ноги переступают
      this.cw = (this.cw || 0) + dt * (2 + sp * 3.2);
      const s = sp > 0.2 ? Math.sin(this.cw) : 0;
      Object.assign(P, { hy: -0.34, lRx: -0.95 + 0.38 * s, kR: 1.6 - 0.25 * s, lLx: -0.6 - 0.38 * s, kL: 1.75 + 0.25 * s, trx: 0.28 });
    }
    const down = !!(flags & FLAG.down);
    if (down) Object.assign(P, { hy: -0.78, trx: -1.35, lRx: -0.2, lLx: 0.1 });
    this.char.update(dt, {
      speed: crouch ? Math.min(sp, 1.6) : sp, mode: 'hold', pitch: L(S.PITCH), talk: this.talk, P, two: tool !== 'call' || use, crouch: crouch || down,
      emote: this.emoteT > 0 && tool === 'rifle' && !aim ? this.emote : null, emoteAge: emoteDur(this.emote) - this.emoteT, emoteN: this.emoteN
    });
  }
  /** Точка над головой — для метки с именем. */
  head(out) {
    const g = this.char.group;
    return out.set(g.position.x, g.position.y + 1.98 * this.char.look.height, g.position.z);
  }
  dispose() {
    this.scene.remove(this.char.group);
    this.char.dispose();
  }
}
export { THREE };
