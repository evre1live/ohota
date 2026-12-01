// Охотник от первого лица: ввод (клавиатура, мышь, геймпад, сенсор), ходьба по долине, шаг крадучись, вышка, камера.
import * as THREE from 'three';
import { canWalk, blocksAt, standY, deckAt, groundH, SPAWN } from './terrain.js';
import { clamp, damp } from './util.js';
import { settings } from './profile.js';
import { padKind } from './glyphs.js';

// Кнопки геймпада в игре (стандартная раскладка): что они нажимают. A, RB и L3 — особые, см. poll().
// B — присесть, X — зарядить, Y — стук загонщика, LB — отметка, View — карта, Menu — привал,
// крестовина: вверх — карабин, вправо — бинокль, вниз — манок, влево — рюкзак; R3 — журнал.
const PAD_GAME = { 7: 'Primary', 1: 'KeyC', 2: 'KeyR', 3: 'KeyH', 4: 'KeyQ', 8: 'Tab', 9: 'Escape', 11: 'KeyJ', 12: 'Digit1', 15: 'Digit2', 13: 'Digit3', 14: 'KeyI' };

/** Единый ввод: что нажато и куда смотрим — независимо от устройства. */
export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.lookDX = 0;
    this.lookDY = 0;
    this.primary = false;
    this.secondary = false; // правая кнопка мыши удерживается (прицел)
    this.wheel = 0; // колесо мыши за кадр: +1 — на себя
    this.pressed = new Set(); // события «нажато в этом кадре»
    this.locked = false;
    this.lockedAt = 0;
    // запасной режим: браузер не даёт захватить мышь (игра встроена в чужую страницу) — смотрим движением мыши, у краёв экрана камера доворачивается
    this.free = false;
    this.everLocked = false;
    this.lockFails = 0;
    this.failAt = 0;
    this.mouse = { x: 0.5, y: 0.5, in: false };
    this.onFree = () => {};
    this.enabled = false; // игра принимает управление (не открыто меню)
    this.touch = { on: false, mx: 0, mz: 0, primary: false, run: false, aim: false }; // run: стик отведён до упора
    // run: бег включён нажатием на левый стик, пока идём; held — клавиши, которые геймпад держит нажатыми
    // (A — «E» у следа и туши, RB — колесо, L3 в прицеле — дыхание); kind — 'xbox' или 'ps' (подписи кнопок)
    this.pad = { on: false, last: [], run: false, kind: 'xbox', held: new Set(), use: false, navDir: '', navT: 0 };
    this.device = 'kb';
    this.onPadKey = () => {}; // кнопка геймпада в игре — как нажатие клавиши: меню, карта, присесть, рюкзак
    this.onPadNav = () => {}; // геймпад в меню: 'up' | 'down' | 'left' | 'right' | 'ok' | 'back' | 'menu' | 'map' | 'tabL' | 'tabR' | 'tabL2' | 'tabR2'
    this.canUse = () => false; // есть ли рядом дело для A (след, туша, егерь, вышка); нет — A прыжок
    this.aimNow = () => false; // целимся ли: тогда L3 задерживает дыхание, а не включает бег
    this.onLockChange = () => {};
    this.typing = () => false;

    addEventListener('keydown', (e) => {
      if (this.typing()) return;
      if (e.code === 'Tab' || e.code === 'Space') e.preventDefault();
      if (!e.repeat) {
        this.keys.add(e.code);
        // пока открыто меню, клавиши достаются ему, а не игре
        if (this.enabled) this.pressed.add(e.code);
      }
      this.device = 'kb';
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => {
      this.keys.clear();
      this.primary = this.secondary = false;
    });
    canvas.addEventListener('mousedown', (e) => {
      if (!this.enabled) return;
      if (!this.locked && !this.free && !this.touch.on) return this.lock();
      if (e.button === 0) {
        this.primary = true;
        this.pressed.add('Primary');
      } else if (e.button === 2) {
        this.secondary = true;
        this.pressed.add('Secondary');
      } else if (e.button === 1) {
        e.preventDefault();
        this.pressed.add('Middle');
      }
    });
    addEventListener('mouseup', (e) => {
      if (e.button === 0) this.primary = false;
      else if (e.button === 2) this.secondary = false;
    });
    canvas.addEventListener('wheel', (e) => {
      if (this.enabled) this.wheel += Math.sign(e.deltaY);
    }, { passive: true });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('mousemove', (e) => {
      if (this.free) {
        this.mouse.x = e.clientX / innerWidth;
        this.mouse.y = e.clientY / innerHeight;
        this.mouse.in = true;
        if (!this.enabled) return;
      } else if (!this.locked) return;
      this.lookDX += e.movementX;
      this.lookDY += e.movementY;
    });
    document.addEventListener('mouseleave', () => (this.mouse.in = false));
    document.addEventListener('pointerlockerror', () => this.lockFailed());
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === canvas;
      if (this.locked) {
        this.lockedAt = performance.now();
        this.everLocked = true;
      } else this.primary = this.secondary = false;
      // мышь захватилась, когда уже открыто меню, — сразу отпускаем
      if (this.locked && !this.enabled) return document.exitPointerLock();
      this.onLockChange(this.locked);
    });
  }
  lock() {
    if (this.touch.on || this.locked || this.free || !this.enabled) return;
    this.lockedAt = performance.now();
    try {
      const p = this.canvas.requestPointerLock();
      if (p && p.catch) p.catch(() => this.lockFailed());
    } catch {
      this.lockFailed();
    }
  }
  /** Мышь захватить не дали. Если так было с самого начала и дважды — играем без захвата. */
  lockFailed() {
    const now = performance.now();
    if (this.everLocked || this.free || now - this.failAt < 300) return;
    this.failAt = now;
    if (++this.lockFails < 2) return;
    this.free = true;
    this.canvas.style.cursor = 'crosshair';
    this.onFree();
  }
  /** Управление у игрока: мышь захвачена или работает запасной режим. */
  get grab() {
    return this.locked || this.free;
  }
  unlock() {
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
  }
  hit(code) {
    return this.pressed.has(code);
  }
  /** Опрос геймпада и сведение осей. Вызывать раз в кадр до чтения; dt — длительность кадра, с. */
  poll(dt = 1 / 60) {
    const gp = navigator.getGamepads ? [...navigator.getGamepads()].find((g) => g && g.connected) : null;
    this.pad.on = !!gp;
    this.pad.held.clear();
    let mx = 0;
    let mz = 0;
    let steer = 0;
    if (this.enabled) {
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) mz += 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) mz -= 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) mx += 1;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) mx -= 1;
      steer = mx;
    }
    let primary = this.primary || this.touch.primary;
    if (this.free && this.enabled && this.mouse.in) {
      // курсор у края — камера продолжает поворачиваться
      this.lookDX += (this.mouse.x < 0.07 ? -1 : this.mouse.x > 0.93 ? 1 : 0) * 11;
      this.lookDY += (this.mouse.y < 0.06 ? -1 : this.mouse.y > 0.94 ? 1 : 0) * 6;
    }
    if (this.touch.on) {
      mx += this.touch.mx;
      mz += this.touch.mz;
      steer += this.touch.mx;
    }
    if (gp) {
      const P = this.pad;
      P.kind = padKind(gp.id);
      const dz = (v) => (Math.abs(v) < 0.18 ? 0 : v);
      const ax = dz(gp.axes[0] || 0);
      const ay = dz(gp.axes[1] || 0);
      const now = [];
      const edge = [];
      for (let i = 0; i < 16; i++) {
        now[i] = !!(gp.buttons[i] && gp.buttons[i].pressed);
        edge[i] = now[i] && !P.last[i];
        P.last[i] = now[i];
        if (edge[i]) this.device = 'pad';
      }
      if (Math.abs(ax) + Math.abs(ay) > 0.3 || Math.abs(dz(gp.axes[2] || 0)) + Math.abs(dz(gp.axes[3] || 0)) > 0.3) this.device = 'pad';
      if (this.enabled) {
        mx += ax;
        mz -= ay;
        steer += ax;
        // Взгляд: кривая с квадратом — точнее у середины хода стика; и одинаково быстро при любой частоте кадров
        // (раньше сдвиг шёл за кадр — на экране 120 Гц камера крутилась вдвое быстрее).
        const k = Math.min(3, dt * 60);
        const rx = dz(gp.axes[2] || 0), ry = dz(gp.axes[3] || 0);
        this.lookDX += rx * Math.abs(rx) * 16 * k;
        this.lookDY += ry * Math.abs(ry) * 11 * k;
        for (const i in PAD_GAME) {
          if (!edge[i]) continue;
          this.pressed.add(PAD_GAME[i]);
          this.onPadKey(PAD_GAME[i]);
        }
        if (now[7]) primary = true;
        // A: рядом след, туша, егерь или вышка — «E» (держать, пока нажата), иначе прыжок
        if (edge[0]) P.use = this.canUse();
        if (!now[0]) P.use = false;
        if (P.use) {
          P.held.add('KeyE');
          if (edge[0]) this.pressed.add('KeyE');
        } else if (edge[0]) this.pressed.add('Space');
        if (now[5]) P.held.add('KeyG'); // RB держим — колесо снаряжения
        // L3: в прицеле — задержать дыхание (пока нажат), иначе бег — до остановки
        if (this.aimNow()) {
          if (now[10]) P.held.add('ShiftLeft');
        } else if (edge[10]) P.run = !P.run;
        if (Math.abs(ax) + Math.abs(ay) < 0.2) P.run = false;
      } else {
        // Меню: крестовина и левый стик (с повтором, если держать), A — нажать, B — назад, плечи — вкладки
        P.run = false;
        const dir = now[12] ? 'up' : now[13] ? 'down' : now[14] ? 'left' : now[15] ? 'right'
          : Math.abs(ay) > 0.55 && Math.abs(ay) >= Math.abs(ax) ? (ay < 0 ? 'up' : 'down') : Math.abs(ax) > 0.55 ? (ax < 0 ? 'left' : 'right') : '';
        const t = performance.now();
        if (!dir) P.navDir = '';
        else if (dir !== P.navDir) {
          P.navDir = dir;
          P.navT = t + 380;
          this.onPadNav(dir);
        } else if (t >= P.navT) {
          P.navT = t + 110;
          this.onPadNav(dir);
        }
        const NAV = { 0: 'ok', 1: 'back', 9: 'menu', 8: 'map', 4: 'tabL', 5: 'tabR', 6: 'tabL2', 7: 'tabR2' };
        for (const i in NAV) if (edge[i]) this.onPadNav(NAV[i]);
      }
    }
    this.moveX = clamp(mx, -1, 1);
    this.moveZ = clamp(mz, -1, 1);
    this.steer = Math.abs(steer) > 0.35 ? Math.sign(steer) : 0;
    this.hold = this.enabled && primary;
    this.aim = this.enabled && (this.secondary || this.touch.aim || (gp && !!(gp.buttons[6] && gp.buttons[6].pressed)));
    this.down = (code) => this.enabled && (this.keys.has(code) || this.pad.held.has(code));
    this.sprint = this.enabled && (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || (this.touch.on && this.touch.run) || (this.pad.on && this.pad.run));
  }
  endFrame() {
    this.pressed.clear();
    this.wheel = 0;
    this.lookDX = 0;
    this.lookDY = 0;
  }
}

export const WALK = 3.9; // шаг, м/с
export const RUN = 7.2; // бег, м/с
export const SNEAK = 1.75; // крадучись, м/с

/** Охотник: положение, взгляд, ходьба. */
export class Player {
  constructor(camera) {
    this.camera = camera;
    this.x = SPAWN.x;
    this.z = SPAWN.z;
    this.y = standY(this.x, this.z);
    this.yaw = 0;
    this.pitch = -0.06;
    this.speed = 0;
    this.jump = 0;
    this.vy = 0;
    this.wade = 0; // глубина воды под ногами, м
    this.walk = 0;
    this.eye = 1.62;
    this.eyeNow = 1.62;
    this.onStep = () => {};
    this.shake = 0;
    this.run = 0; // 0 — шаг, 1 — бег (плавно)
    this.crouch = false; // идём крадучись
    this.crouchK = 0;
    this.perch = null; // стоим на вышке: { x, z, top, half, cab } — площадка вокруг будки
    this.fovTo = 0; // поле зрения по вертикали, если смотрим в прицел или бинокль (0 — обычное)
    this.fovK = 12; // как быстро оно меняется
    this.kick = 0; // отдача: взгляд подбрасывает и возвращает
    this.kickV = 0;
    this.slow = 1; // медленнее идём с поднятым карабином
    this.sit = false;
  }
  place(x, z, yaw = 0) {
    this.x = x;
    this.z = z;
    this.perch = null;
    this.y = standY(x, z);
    this.yaw = yaw;
    this.pitch = -0.06;
    this.jump = this.vy = 0;
  }
  /** Можно ли стоять в точке: на вышке — только на галерее вокруг будки. */
  can(x, z, skip = null) {
    const p = this.perch;
    if (!p) return canWalk(x, z, skip);
    const d = Math.max(Math.abs(x - p.x), Math.abs(z - p.z));
    return d <= p.half && d >= p.cab;
  }
  update(dt, input, canMove) {
    // в прицеле и бинокле мышь «тяжелее» — ровно во столько раз, во сколько сужено поле зрения
    const zoom = Math.tan((this.camera.fov * Math.PI) / 360) / Math.tan((settings.fov * Math.PI) / 360);
    const sens = 0.0022 * settings.sens * Math.min(1, zoom);
    this.yaw -= input.lookDX * sens;
    this.pitch = clamp(this.pitch - input.lookDY * sens * (settings.invertY ? -1 : 1), -1.45, 1.45);
    // отдача: подбросило — плавно вернулось
    if (this.kick !== 0 || this.kickV !== 0) {
      this.kickV += (-this.kick * 60 - this.kickV * 11) * dt;
      this.kick += this.kickV * dt;
      if (Math.abs(this.kick) < 1e-4 && Math.abs(this.kickV) < 1e-3) this.kick = this.kickV = 0;
    }
    let mx = canMove ? input.moveX : 0;
    let mz = canMove ? input.moveZ : 0;
    const len = Math.hypot(mx, mz);
    if (len > 1) {
      mx /= len;
      mz /= len;
    }
    // Вода: реку можно перейти вброд где угодно. По щиколотку — почти как по земле, по колено — шагом, по пояс —
    // еле-еле; бежать и красться в воде нельзя.
    this.wade = this.perch || this.onDeck ? 0 : Math.max(0, -groundH(this.x, this.z));
    if (this.wade > 0.42 && this.crouch) this.crouch = false;
    // бежим только вперёд и вбок; пятясь, крадучись и с карабином у плеча — шагом
    const running = input.sprint && !this.crouch && this.slow > 0.9 && !this.perch && mz > 0.3 && len > 0.5 && this.wade < 0.3;
    let max = (this.crouch ? SNEAK : running ? RUN : WALK * this.slow) * (1 - Math.min(0.6, this.wade * 0.62));
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    if (len > 0.01 && !this.perch && !this.onDeck) {
      // в гору по крутому склону — медленнее (до половины шага)
      const ux = (mx * cos - mz * sin) / len, uz = (-mx * sin - mz * cos) / len;
      const rise = (groundH(this.x + ux * 0.7, this.z + uz * 0.7) - groundH(this.x, this.z)) / 0.7;
      if (rise > 0.45) max *= 1 - Math.min(0.5, (rise - 0.45) * 1.1);
    }
    this.run = damp(this.run, running && canMove ? 1 : 0, 7, dt);
    this.crouchK = damp(this.crouchK, this.crouch ? 1 : 0, 9, dt);
    const vx = (mx * cos - mz * sin) * max;
    const vz = (-mx * sin - mz * cos) * max;
    let moved = false;
    if (len > 0.01) {
      // шаг целиком; упёрлись — доходим вплотную к преграде (деление пополам), остаток шага скользим вдоль неё
      const x0 = this.x;
      const z0 = this.z;
      const step = (ax, az) => {
        if (this.can(this.x + ax, this.z + az)) {
          this.x += ax;
          this.z += az;
          return 1;
        }
        // Стоим внутри преграды: она появилась уже после нас — догрузилась модель избы, поленницы, указателя.
        // Пока не вышли, эта преграда не считается (иначе охотник застрял бы на месте); вышли — обратно не войти.
        const inside = this.perch ? null : blocksAt(this.x, this.z);
        if (inside) {
          if (!canWalk(this.x + ax, this.z + az, inside)) return 0;
          this.x += ax;
          this.z += az;
          return 1;
        }
        let lo = 0;
        let hi = 1;
        for (let i = 0; i < 5; i++) {
          const k = (lo + hi) * 0.5;
          if (this.can(this.x + ax * k, this.z + az * k)) lo = k;
          else hi = k;
        }
        this.x += ax * lo;
        this.z += az * lo;
        return lo;
      };
      const dx = vx * dt;
      const dz = vz * dt;
      const tx = this.x + dx;
      const tz = this.z + dz;
      const k = step(dx, dz);
      if (k < 1) {
        const r = 1 - k;
        const dl = Math.hypot(dx, dz) || 1;
        // Круглая преграда (ствол, валун) — обходим по касательной, а не упираемся: в лоб идём в ту сторону, куда
        // уже начали обходить (иначе на оси преграды охотника дёргало бы влево-вправо). Преграду ищем в той точке,
        // куда не пустило: вскользь она задевает путь краем, и проба «чуть впереди» её не находила.
        const hit = this.perch ? null : blocksAt(tx, tz);
        const c = hit && hit.find((b) => b.r);
        let slid = false;
        if (c) {
          let ox = this.x - c.x, oz = this.z - c.z;
          const ol = Math.hypot(ox, oz) || 1;
          ox /= ol;
          oz /= ol;
          const dot = (-oz * dx + ox * dz) / dl;
          if (Math.abs(dot) > 0.2 || !this.slideSide) this.slideSide = dot >= 0 ? 1 : -1;
          const L = dl * r * 0.9;
          slid = step(-oz * this.slideSide * L + ox * 0.004, ox * this.slideSide * L + oz * 0.004) > 0.5;
        }
        if (!slid) {
          if (Math.abs(dx) > 1e-6) step(dx * r, 0);
          if (Math.abs(dz) > 1e-6) step(0, dz * r);
        }
      } else this.slideSide = 0;
      moved = Math.hypot(this.x - x0, this.z - z0) > Math.hypot(dx, dz) * 0.2;
    }
    this.speed = damp(this.speed, moved ? Math.hypot(vx, vz) : 0, 12, dt);
    const ground = this.perch ? this.perch.top + 0.11 : standY(this.x, this.z);
    this.y = damp(this.y, ground, ground > this.y ? 16 : 11, dt);
    if (input.hit('Space') && this.jump <= 0.001 && canMove && !this.crouch && !this.perch) this.vy = 3.4;
    if (this.vy !== 0 || this.jump > 0) {
      this.jump += this.vy * dt;
      this.vy -= 10.5 * dt;
      if (this.jump <= 0) {
        this.jump = 0;
        this.vy = 0;
        this.onStep(true);
      }
    }
    if (this.speed > 0.4 && this.jump === 0) {
      const before = Math.floor(this.walk / Math.PI);
      this.walk += dt * (4.6 + (this.speed / 2.4) * 5.2);
      if (Math.floor(this.walk / Math.PI) !== before) this.onStep(false);
    }
    this.eyeNow = damp(this.eyeNow, this.eye * (1 - 0.4 * this.crouchK), 9, dt);
    const calm = this.fovTo ? 0.3 : 1; // в прицеле голову не качает
    const bob = this.speed > 0.4 ? Math.abs(Math.cos(this.walk)) * (0.035 + 0.03 * this.run) * Math.min(1, this.speed / 3) * calm : 0;
    this.shake = Math.max(0, this.shake - dt * 3);
    const sh = this.shake * 0.012;
    this.camera.position.set(this.x + (Math.random() - 0.5) * sh, this.y + this.eyeNow + this.jump - bob + (Math.random() - 0.5) * sh, this.z);
    this.camera.rotation.set(clamp(this.pitch + this.kick, -1.5, 1.5), this.yaw, 0, 'YXZ');
    // на бегу поле зрения чуть шире — скорость чувствуется; в прицеле и бинокле — узкое
    const fov = this.fovTo || settings.fov + 7 * this.run * Math.min(1, this.speed / RUN);
    const next = damp(this.camera.fov, fov, this.fovK, dt);
    if (Math.abs(this.camera.fov - next) > 0.004) {
      this.camera.fov = Math.abs(next - fov) < 0.02 ? fov : next;
      this.camera.updateProjectionMatrix();
    }
  }
  get onDeck() {
    return !this.perch && !!deckAt(this.x, this.z, -0.05);
  }
  /** Куда смотрит охотник (единичный вектор, с учётом отдачи). */
  aimDir(out) {
    return this.camera.getWorldDirection(out);
  }
}
