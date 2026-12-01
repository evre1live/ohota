// Доска на кордоне: слева — свои лучшие трофеи по видам (журнал), справа — рекорды долины (сервер, client/records.js).
// Один холст 1280×640 на деревянном щите с козырьком; перерисовывается, когда меняется журнал или приходят рекорды.
import * as THREE from 'three';
import { ANIMALS, RARITY } from '../shared/data.js';
import { landOf } from '../shared/lands.js';
import { LOC_ID, LOC } from './loc/id.js';

// на доске — звери этой локации (у кряжа их десять, у пади — восемь), в порядке общего списка
const HERE = new Set(landOf(LOC_ID).HERDS.flatMap((h) => h.list));
const SPECIES = ANIMALS.filter((a) => HERE.has(a.id)).slice(0, 10);
import { medalOf } from '../shared/logic.js';
import { animalIcon } from './icons.js';
import { cordonAt, groundH } from './terrain.js';

const W = 1280, H = 640;
const MEDAL_C = ['', '#c98a4b', '#cfd6dc', '#f2c14e'];
const DISP = '"Oswald","Arial Narrow","Roboto Condensed",sans-serif';
const BODY = '"Onest",system-ui,sans-serif';
const kg = (w) => (w >= 100 ? Math.round(w) : Math.round(w * 10) / 10).toString().replace('.', ',') + ' кг';

export class Board {
  constructor(scene) {
    // щит — у прилавка, за фонарём, смотрит во двор кордона
    const [x, z] = cordonAt(10.8, 11.6);
    const [lx, lz] = cordonAt(15, 4);
    const g = new THREE.Group();
    g.position.set(x, groundH(x, z) - 0.05, z);
    g.rotation.y = Math.atan2(lx - x, lz - z);
    this.cv = document.createElement('canvas');
    this.cv.width = W;
    this.cv.height = H;
    this.ctx = this.cv.getContext('2d');
    this.tex = new THREE.CanvasTexture(this.cv);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.anisotropy = 4;
    const wood = new THREE.MeshStandardMaterial({ color: 0x5a4130, roughness: 0.92 });
    const face = new THREE.MeshStandardMaterial({ map: this.tex, roughness: 0.95 });
    const box = (w, h, d, px, py, pz) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wood);
      b.position.set(px, py, pz);
      b.castShadow = true;
      b.receiveShadow = true;
      g.add(b);
    };
    box(0.13, 2.6, 0.13, -1.47, 1.3, -0.06);
    box(0.13, 2.6, 0.13, 1.47, 1.3, -0.06);
    box(3.06, 1.6, 0.07, 0, 1.58, -0.05);
    box(3.3, 0.08, 0.55, 0, 2.43, 0.1);
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 1.45), face);
    panel.position.set(0, 1.58, -0.012);
    panel.receiveShadow = true;
    g.add(panel);
    scene.add(g);
    this.group = g;
    this.pics = new Map(); // вид → загруженная картинка значка
    this.last = null;
    // значки рисует второй холст на той же видеокарте: пока идёт загрузка и подбор качества, их не трогаем —
    // иначе замер кадров при подборе вдвое завышен (так и было: «высокое» 34 мс вместо 15, ушли на «среднее»)
    this.iconsOk = false;
  }
  /** Значки зверей рисуются не сразу: дорисовался — щит перерисовывается (зовёт ui, iconHooks.ready). */
  redraw() {
    if (this.last) this.draw(...this.last);
  }
  pic(sp) {
    if (!this.iconsOk) return null;
    const url = animalIcon(sp);
    let p = this.pics.get(sp);
    if (p && p.src === url) return p.complete && p.naturalWidth ? p : null;
    if (!url || url.length < 200) return null; // значок ещё не готов (пустышка)
    p = new Image();
    p.onload = () => this.last && this.draw(...this.last);
    p.src = url;
    this.pics.set(sp, p);
    return null;
  }
  /** profile — свой журнал; recs — рекорды долины { list, ok }. */
  draw(profile, recs) {
    this.last = [profile, recs];
    const c = this.ctx;
    // дерево: тёплый фон, доски, тёмная рамка
    c.fillStyle = '#463324';
    c.fillRect(0, 0, W, H);
    for (let i = 0; i < 8; i++) {
      c.fillStyle = i % 2 ? 'rgba(255,220,170,.035)' : 'rgba(0,0,0,.06)';
      c.fillRect(0, i * 80, W, 80);
    }
    c.strokeStyle = '#1f150d';
    c.lineWidth = 14;
    c.strokeRect(7, 7, W - 14, H - 14);
    c.fillStyle = '#1f150d';
    c.fillRect(W / 2 - 3, 24, 6, H - 48);
    c.textBaseline = 'middle';
    // ── свои трофеи: звери локации, сетка 5 × 2 ──
    c.fillStyle = '#f1e4c8';
    c.font = `600 40px ${DISP}`;
    c.textAlign = 'center';
    c.fillText('МОИ ТРОФЕИ', W / 4, 56);
    const J = profile.journal || {};
    SPECIES.forEach((a, i) => {
      const cx = 30 + (i % 5) * 118 + 59, cy = 110 + Math.floor(i / 5) * 262;
      const j = J[a.id];
      const got = j && j.n;
      c.fillStyle = got ? 'rgba(241,228,200,.09)' : 'rgba(0,0,0,.18)';
      c.fillRect(cx - 55, cy, 110, 246);
      const p = this.pic(a.id);
      if (p) {
        c.globalAlpha = got ? 1 : 0.18;
        c.drawImage(p, cx - 52, cy + 6, 104, 104 * (p.naturalHeight / p.naturalWidth || 0.8));
        c.globalAlpha = 1;
      }
      c.fillStyle = got ? RARITY[a.rar].color : 'rgba(241,228,200,.35)';
      c.font = `500 22px ${DISP}`;
      const nm = a.name.length > 11 ? a.name.split(' ').pop().replace(/^./, (ch) => ch.toUpperCase()) : a.name;
      c.fillText(nm, cx, cy + 128);
      c.fillStyle = '#f1e4c8';
      c.font = `500 26px ${DISP}`;
      c.fillText(got ? kg(j.bw || j.best) : '—', cx, cy + 166);
      if (got) {
        const m = medalOf(j.score || 0);
        c.font = `400 19px ${BODY}`;
        c.fillStyle = 'rgba(241,228,200,.7)';
        c.fillText(`оценка ${j.score || 0}`, cx, cy + 200);
        if (m) {
          c.fillStyle = MEDAL_C[m];
          c.beginPath();
          c.arc(cx, cy + 228, 9, 0, Math.PI * 2);
          c.fill();
        }
      }
    });
    // ── рекорды долины: по виду — первое место ──
    c.textAlign = 'center';
    c.fillStyle = '#f1e4c8';
    c.font = `600 40px ${DISP}`;
    c.fillText((LOC.say.top || 'Рекорды долины').toUpperCase(), (W * 3) / 4, 56);
    const list = (recs && recs.list) || {};
    if (!recs || !recs.ok) {
      c.font = `400 24px ${BODY}`;
      c.fillStyle = 'rgba(241,228,200,.7)';
      c.fillText(LOC_ID === 'taiga' ? 'Нет связи с зимовьем —' : 'Нет связи с кордоном —', (W * 3) / 4, 300);
      c.fillText('рекорды появятся, когда сервер ответит', (W * 3) / 4, 334);
      this.tex.needsUpdate = true;
      return;
    }
    SPECIES.forEach((a, i) => {
      const y = 116 + i * 51;
      const top = (list[a.id] || [])[0];
      c.textAlign = 'left';
      c.font = `500 28px ${DISP}`;
      c.fillStyle = RARITY[a.rar].color;
      c.fillText(a.name, W / 2 + 34, y);
      c.textAlign = 'right';
      if (!top) {
        c.fillStyle = 'rgba(241,228,200,.35)';
        c.font = `400 21px ${BODY}`;
        c.fillText('ещё никто', W - 40, y);
        return;
      }
      c.fillStyle = '#f1e4c8';
      c.font = `500 28px ${DISP}`;
      c.fillText(kg(top.w), W - 74, y);
      c.font = `500 25px ${BODY}`;
      c.fillStyle = '#f1e4c8';
      c.fillText(top.name, W - 200, y);
      if (top.medal) {
        c.fillStyle = MEDAL_C[top.medal];
        c.beginPath();
        c.arc(W - 52, y, 9, 0, Math.PI * 2);
        c.fill();
      }
    });
    this.tex.needsUpdate = true;
  }
}
