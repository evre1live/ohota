// Отрисовка: рендерер, пост-обработка (свечение, цветокоррекция), уровни качества.
//
// «Высокое» качество устроено так, чтобы встроенная графика ноутбука держала 60 кадров:
//   0) через кадр — отражение мира в воде: сцена глазами зеркальной камеры в буфер половинного размера;
//   1) сцена — один раз в буфер с запасом яркости и сглаживанием;
//   2) свечение — цепочка маленьких буферов (от четверти экрана и мельче);
//   3) затенение в углах — два прохода в половину разрешения по глубине сцены;
//   4) один проход на экран: сцена × затенение + свечение, цвет, виньетка, тональная кривая.
// Каждый лишний проход во весь экран на таких видеокартах стоит дорого, поэтому он ровно один.
import * as THREE from 'three';
import { yieldNow } from './perf.js';
import { surfaceU, detail } from './surface.js';
import { PAL } from './palette.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

// Тональная кривая — своя, одна на все уровни качества: насыщенность → «подошва» и контраст по яркости → оттенок теней
// и светов → сжатие светов. Числа — из палитры (palette.js).
// Стандартная «нейтральная» кривая three.js вычитает из каждого канала одно и то же число (до 0,04): у насыщенных цветов
// наименьший канал уходит в ноль (трава становится кислотной, кожа — оранжевой), а тёмные краски моделей — в чёрное
// и меняют оттенок (чёрное худи выходило коричневым). Здесь то же самое делается по яркости: цвет темнеет, оттенок остаётся.
// Для подбора: ?tone=насыщенность,контраст,подошва — поверх палитры
const toneQ = (typeof location !== 'undefined' ? new URLSearchParams(location.search).get('tone') || '' : '').split(',').map(Number);
export const TONE = {};
const TONE_BASE = THREE.ShaderChunk.tonemapping_pars_fragment;
const f3 = (v) => `vec3( ${v.map((x) => x.toFixed(3)).join(', ')} )`;
/** Вписать тональную кривую палитры в шейдеры. Действует на всё, что будет собрано после вызова. */
export function setTone() {
  const P = PAL.tone;
  Object.assign(TONE, { sat: toneQ[0] || P.sat, vib: P.vib || 0, con: toneQ[1] || P.con, toe: Number.isFinite(toneQ[2]) && toneQ.length > 2 ? toneQ[2] : P.toe, sh: P.sh || [1, 1, 1], hi: P.hi || [1, 1, 1] });
  const T = TONE;
  const split = [...T.sh, ...T.hi].some((v) => Math.abs(v - 1) > 1e-4);
  THREE.ShaderChunk.tonemapping_pars_fragment = TONE_BASE.replace(
    'vec3 CustomToneMapping( vec3 color ) { return color; }',
    /* glsl */ `vec3 CustomToneMapping( vec3 color ) {
	const vec3 W = vec3( 0.2126, 0.7152, 0.0722 );
	color *= toneMappingExposure;
	float l = dot( color, W );
	${
    T.vib
      ? `// «живость»: блёклым цветам насыщенности добавляется больше, чем уже ярким
	float mx = max( color.r, max( color.g, color.b ) );
	float sat = ${T.sat.toFixed(3)} + ${T.vib.toFixed(3)} * ( 1.0 - ( mx - min( color.r, min( color.g, color.b ) ) ) / max( mx, 1e-4 ) );
	color = max( mix( vec3( l ), color, sat ), 0.0 );`
      : `color = max( mix( vec3( l ), color, ${T.sat.toFixed(3)} ), 0.0 );`
  }
	l = max( dot( color, W ), 1e-5 );
	float toe = l < 0.08 ? l - 6.25 * l * l : 0.04;
	float l2 = max( l - ${T.toe.toFixed(3)} * toe, 0.0 );
	l2 = 0.18 * pow( l2 / 0.18, ${T.con.toFixed(3)} );
	color *= l2 / l;
	${
    split
      ? `// тени уходят в один оттенок, света — в другой; яркость при этом та же
	vec3 tint = mix( ${f3(T.sh)}, ${f3(T.hi)}, smoothstep( 0.03, 0.55, l2 ) );
	color *= tint / dot( tint, W );`
      : ''
  }
	const float StartCompression = 0.8 - 0.04;
	const float Desaturation = 0.15;
	float peak = max( color.r, max( color.g, color.b ) );
	if ( peak < StartCompression ) return color;
	float d = 1. - StartCompression;
	float newPeak = 1. - d * d / ( peak + d - StartCompression );
	color *= newPeak / peak;
	float g = 1. - 1. / ( Desaturation * ( peak - newPeak ) + 1. );
	return mix( color, vec3( newPeak ), g );
}`
  );
}
setTone();

// Край карты теней. Тени считаются в квадрате вокруг игрока (world.js); за его пределами их нет вовсе, и на земле была
// видна прямая граница «здесь тени есть, а здесь уже нет». Теперь к краю квадрата тень плавно сходит на нет.
{
  const C = THREE.ShaderChunk;
  const mark = ') * 0.2;';
  if (C.shadowmap_pars_fragment.includes(mark))
    C.shadowmap_pars_fragment = C.shadowmap_pars_fragment.replace(
      mark,
      mark + '\n\t\t\t\tvec2 shEdge = abs( shadowCoord.xy - 0.5 ) * 2.0;\n\t\t\t\tshadow = mix( shadow, 1.0, smoothstep( 0.84, 1.0, max( shEdge.x, shEdge.y ) ) );'
    );
}

const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
// яркие места сцены → четверть разрешения (4 выборки накрывают блок 4×4 точки)
const PRE = `uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uThreshold; varying vec2 vUv;
  vec3 pick(vec2 o){ vec3 c = texture2D(tSrc, vUv + uTexel * o).rgb;
    // «Не число» в кадре (сбой в шейдере какого-нибудь материала на незнакомом железе) в свечение не идёт: размытие
    // разносило его по соседям, и вокруг чёрной точки расплывался белый ореол. Сравнение с «не числом» всегда ложно.
    if (!(abs(c.r) + abs(c.g) + abs(c.b) < 1e6)) c = vec3(0.0);
    c = clamp(c, vec3(0.0), vec3(12.0));
    return c * smoothstep(uThreshold, uThreshold + 0.12, dot(c, vec3(0.2126, 0.7152, 0.0722))); }
  void main(){ gl_FragColor = vec4((pick(vec2(-1.0, -1.0)) + pick(vec2(1.0, -1.0)) + pick(vec2(-1.0, 1.0)) + pick(vec2(1.0, 1.0))) * 0.25, 1.0); }`;
// уменьшение вдвое с размытием
const DOWN = `uniform sampler2D tSrc; uniform vec2 uTexel; varying vec2 vUv;
  void main(){ vec3 s = texture2D(tSrc, vUv).rgb * 4.0;
    s += texture2D(tSrc, vUv + uTexel * vec2(-1.0, -1.0)).rgb + texture2D(tSrc, vUv + uTexel * vec2(1.0, -1.0)).rgb;
    s += texture2D(tSrc, vUv + uTexel * vec2(-1.0, 1.0)).rgb + texture2D(tSrc, vUv + uTexel * vec2(1.0, 1.0)).rgb;
    gl_FragColor = vec4(s * 0.125, 1.0); }`;
// увеличение вдвое с размытием + слой того же размера
const UP = `uniform sampler2D tSrc; uniform sampler2D tAdd; uniform vec2 uTexel; varying vec2 vUv;
  void main(){ vec2 o = uTexel * 0.5;
    vec3 s = texture2D(tSrc, vUv + vec2(-2.0 * o.x, 0.0)).rgb + texture2D(tSrc, vUv + vec2(2.0 * o.x, 0.0)).rgb;
    s += texture2D(tSrc, vUv + vec2(0.0, -2.0 * o.y)).rgb + texture2D(tSrc, vUv + vec2(0.0, 2.0 * o.y)).rgb;
    s += (texture2D(tSrc, vUv + vec2(-o.x, o.y)).rgb + texture2D(tSrc, vUv + o).rgb + texture2D(tSrc, vUv - o).rgb + texture2D(tSrc, vUv + vec2(o.x, -o.y)).rgb) * 2.0;
    gl_FragColor = vec4(texture2D(tAdd, vUv).rgb + s / 12.0, 1.0); }`;
// Мягкое затенение в углах — по буферу глубины, в половину разрешения. Для каждой точки восемь проб вокруг (в радиусе
// метра в мире): чем больше соседей «нависает» над поверхностью, тем темнее. Нормаль берётся из самой глубины.
// uProj: tg половины угла обзора по x и по y, ближняя и дальняя плоскости.
const AO = `uniform sampler2D tDepth; uniform vec2 uTexel; uniform vec4 uProj; uniform vec2 uRS; varying vec2 vUv;
  float viewZ(vec2 uv){ float d = texture2D(tDepth, uv).x; return uProj.z * uProj.w / (uProj.w - d * (uProj.w - uProj.z)); }
  vec3 posAt(vec2 uv){ float z = viewZ(uv); return vec3((uv * 2.0 - 1.0) * uProj.xy * z, -z); }
  void main(){
    float z0 = viewZ(vUv);
    if (z0 > 80.0) { gl_FragColor = vec4(1.0, 1.0, 0.0, 1.0); return; }
    vec3 p = vec3((vUv * 2.0 - 1.0) * uProj.xy * z0, -z0);
    vec3 a1 = posAt(vUv + vec2(uTexel.x, 0.0)) - p; vec3 a2 = p - posAt(vUv - vec2(uTexel.x, 0.0));
    vec3 b1 = posAt(vUv + vec2(0.0, uTexel.y)) - p; vec3 b2 = p - posAt(vUv - vec2(0.0, uTexel.y));
    vec3 n = normalize(cross(abs(a1.z) < abs(a2.z) ? a1 : a2, abs(b1.z) < abs(b2.z) ? b1 : b2));
    float R = uRS.x;
    float rs = min(R / z0, 0.16);
    float ang = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853;
    float occ = 0.0;
    for (int i = 0; i < 8; i++) {
      float fi = float(i);
      float a = ang + fi * 2.39996;
      vec3 q = posAt(vUv + vec2(cos(a), sin(a)) * ((fi + 0.5) / 8.0) * rs * 0.5 / uProj.xy) - p;
      float d2 = dot(q, q);
      occ += max(dot(n, q) * inversesqrt(d2 + 1e-5) - 0.14, 0.0) * (1.0 - smoothstep(R * R * 0.5, R * R * 2.2, d2));
    }
    float ao = 1.0 - occ * uRS.y;
    gl_FragColor = vec4(mix(clamp(ao, 0.0, 1.0), 1.0, smoothstep(40.0, 80.0, z0)), z0 / 80.0, 0.0, 1.0); }`;
// размытие затенения: соседи с другой глубины (за краем предмета) не подмешиваются
const AOBLUR = `uniform sampler2D tSrc; uniform vec2 uTexel; varying vec2 vUv;
  void main(){ vec2 c = texture2D(tSrc, vUv).rg; float s = c.r; float w = 1.0;
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { if (i == 0 && j == 0) continue;
      vec2 t = texture2D(tSrc, vUv + uTexel * vec2(float(i), float(j)) * 1.5).rg;
      float k = 1.0 - smoothstep(0.0, 0.012 + c.g * 0.06, abs(t.g - c.g)); s += t.r * k; w += k; }
    gl_FragColor = vec4(s / w, c.g, 0.0, 1.0); }`;
// Лучи солнца: от каждой точки идём к солнцу по экрану и считаем, сколько на пути открытого неба (глубина — «бесконечность»)
// рядом с солнцем. Где солнце выглядывает из-за скалы, кроны или флажков, остаются светлые полосы — лучи.
// Четверть разрешения, шаг сдвинут шумом (полос не видно), на экран попадает через размытую выборку.
const RAYS = `uniform sampler2D tDepth; uniform vec2 uSun; uniform float uAspect; varying vec2 vUv;
  void main(){
    vec2 st = (uSun - vUv) * (0.92 / 22.0);
    float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    vec2 p = vUv + st * n;
    float acc = 0.0; float w = 1.0; float ws = 0.0;
    for (int i = 0; i < 22; i++) {
      vec2 q = (p - uSun) * vec2(uAspect, 1.0);
      acc += step(0.99995, texture2D(tDepth, p).x) * exp(-dot(q, q) * 7.0) * w;
      ws += w; w *= 0.965; p += st;
    }
    gl_FragColor = vec4(vec3(acc / ws), 1.0); }`;
// Размытие фона (глубина резкости): когда рыба в руках, всё дальнее мягко расплывается, а рыба, руки и удилище остаются
// резкими. Половина кадра, 16 выборок по кругу; в размытие идут только дальние точки (ближе uFocus.x — нет), иначе
// вокруг рыбы расплывался бы ореол её же цвета.
const DOF = `uniform sampler2D tScene; uniform sampler2D tDepth; uniform vec2 uPx; uniform vec4 uProj; uniform vec3 uFocus; varying vec2 vUv;
  float viewZ(vec2 uv){ float d = texture2D(tDepth, uv).x; return uProj.z * uProj.w / (uProj.w - d * (uProj.w - uProj.z)); }
  void main(){
    vec3 s = vec3(0.0); float w = 0.0;
    float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2832;
    for (int i = 0; i < 16; i++) {
      float fi = float(i);
      float a = fi * 2.39996 + n;
      vec2 uv = vUv + vec2(cos(a), sin(a)) * sqrt((fi + 0.5) / 16.0) * uFocus.z * uPx;
      float k = smoothstep(uFocus.x * 0.75, uFocus.x * 1.4, viewZ(uv));
      vec3 c = texture2D(tScene, uv).rgb;
      if (!(abs(c.r) + abs(c.g) + abs(c.b) < 1e6)) k = 0.0;
      s += max(c, vec3(0.0)) * k; w += k;
    }
    gl_FragColor = w > 0.001 ? vec4(s / w, 1.0) : vec4(max(texture2D(tScene, vUv).rgb, vec3(0.0)), 1.0); }`;
// итог: сцена (с затенением в углах) + свечение → воздух и лучи → виньетка → тональная кривая (в ней же насыщенность и контраст) и цветовое пространство экрана
const FINAL = `uniform sampler2D tScene; uniform sampler2D tBloom; uniform sampler2D tAO; uniform sampler2D tDepth; uniform sampler2D tRays;
  uniform float uBloom, uVig, uAO, uCamY; uniform vec4 uProj, uMist; uniform vec3 uCamR, uCamU, uCamF, uSunDir, uHaze, uRayCol, uAtm; uniform vec2 uRayT, uPx, uLens; uniform sampler2D tDof; uniform vec3 uDof; uniform float uAA; varying vec2 vUv;
  // Капли на «стекле» — после всплеска у самого лица, удара носа катера в волну и в ливень. Каждая капля — маленькая
  // линза: картинка в ней стянута к середине, по верхней кромке блик. Экран разбит на клетки двух размеров, в клетке
  // одна капля со своим порогом: чем слабее эффект (uLens.x), тем меньше капель; гаснут по одной, съёживаясь.
  vec3 lensDrops(vec2 uv){
    vec3 o = vec3(0.0); float asp = uPx.y / uPx.x;
    for (int i = 0; i < 2; i++) {
      float sc = i == 0 ? 3.1 : 5.3;
      vec2 q = vec2(uv.x * asp, uv.y + uLens.y * (i == 0 ? 0.004 : 0.007)) * sc + float(i) * 13.7;
      vec2 id = floor(q);
      vec3 h = fract(sin(vec3(dot(id, vec2(127.1, 311.7)), dot(id, vec2(269.5, 183.3)), dot(id, vec2(419.2, 371.9)))) * 43758.5453);
      float live = uLens.x * 0.36 - h.z;
      if (live <= 0.0) continue;
      float r = (0.07 + 0.16 * h.x * h.y) * smoothstep(0.0, 0.07, live);
      vec2 d = fract(q) - 0.5 - (h.xy - 0.5) * (0.9 - 2.0 * r);
      float l = length(d); float k = l / max(r, 1e-4);
      if (k < 1.0) {
        o.xy -= d / max(l, 1e-4) * k * k * (r / sc) * 0.6 * vec2(1.0 / asp, 1.0);
        o.z += smoothstep(0.5, 0.92, k) * (1.0 - smoothstep(0.92, 1.0, k)) * (0.35 + 0.65 * max(d.y / max(l, 1e-4), 0.0));
      }
    }
    return o; }
  // Точка кадра; «не число» и бесконечность отдаются как −1 (сравнение с «не числом» всегда ложно). Просто
  // отрицательный цвет — не сбой: тёмная вода в ложбине ряби уходит чуть ниже нуля, это ноль.
  vec3 sane(vec2 uv){ vec3 c = texture2D(tScene, uv).rgb; return abs(c.r) + abs(c.g) + abs(c.b) < 1e6 ? max(c, vec3(0.0)) : vec3(-1.0); }
  // Сглаживание кромок (FXAA) — когда буфер сцены без проб на точку (uAA): по яркости соседей находим кромку и
  // смешиваем точки вдоль неё. Считаем в «сжатой» яркости, иначе блик на воде перевешивал бы всех соседей.
  vec3 aaT(vec3 c){ c = max(c, vec3(0.0)); return c / (1.0 + max(c.r, max(c.g, c.b))); }
  float aaL(vec3 c){ return dot(c, vec3(0.299, 0.587, 0.114)); }
  vec3 fxaa(vec2 uv, vec3 cM){
    vec3 m = aaT(cM);
    vec3 nw = aaT(texture2D(tScene, uv + uPx * vec2(-1.0, -1.0)).rgb);
    vec3 ne = aaT(texture2D(tScene, uv + uPx * vec2(1.0, -1.0)).rgb);
    vec3 sw = aaT(texture2D(tScene, uv + uPx * vec2(-1.0, 1.0)).rgb);
    vec3 se = aaT(texture2D(tScene, uv + uPx * vec2(1.0, 1.0)).rgb);
    float lM = aaL(m), lNW = aaL(nw), lNE = aaL(ne), lSW = aaL(sw), lSE = aaL(se);
    float lMin = min(lM, min(min(lNW, lNE), min(lSW, lSE)));
    float lMax = max(lM, max(max(lNW, lNE), max(lSW, lSE)));
    if (lMax - lMin < max(0.02, lMax * 0.11)) return cM; // ровное место — оставляем как есть (и резким)
    vec2 dir = vec2(-((lNW + lNE) - (lSW + lSE)), (lNW + lSW) - (lNE + lSE));
    float red = max((lNW + lNE + lSW + lSE) * 0.03125, 1.0 / 128.0);
    dir = clamp(dir / (min(abs(dir.x), abs(dir.y)) + red), -8.0, 8.0) * uPx;
    vec3 a = 0.5 * (aaT(texture2D(tScene, uv + dir * (1.0 / 3.0 - 0.5)).rgb) + aaT(texture2D(tScene, uv + dir * (2.0 / 3.0 - 0.5)).rgb));
    vec3 b = a * 0.5 + 0.25 * (aaT(texture2D(tScene, uv - dir * 0.5).rgb) + aaT(texture2D(tScene, uv + dir * 0.5).rgb));
    float lB = aaL(b);
    vec3 o = lB < lMin || lB > lMax ? a : b;
    o = o / max(1.0 - max(o.r, max(o.g, o.b)), 1e-3);
    return o.r >= 0.0 && o.r < 1e6 ? o : cM; }
  void main(){ vec2 uv = vUv; float rim = 0.0;
    if (uLens.x > 0.004) { vec3 L = lensDrops(vUv); uv = clamp(vUv + L.xy, 0.001, 0.999); rim = L.z; }
    vec3 c = sane(uv);
    // Битая точка (сбой в шейдере какого-нибудь материала) на экран чёрной не выходит: берёт цвет целых соседей —
    // ближайших, а если бит целый пятачок, то тех, что за его краем (до шести точек в каждую сторону).
    if (c.r < 0.0) {
      vec3 s = vec3(0.0); float n = 0.0; vec3 q;
      for (int k = 1; k <= 6; k++) {
        if (n > 0.5) break;
        vec2 d = uPx * float(k);
        q = sane(uv + vec2(d.x, 0.0)); if (q.r >= 0.0) { s += q; n += 1.0; }
        q = sane(uv - vec2(d.x, 0.0)); if (q.r >= 0.0) { s += q; n += 1.0; }
        q = sane(uv + vec2(0.0, d.y)); if (q.r >= 0.0) { s += q; n += 1.0; }
        q = sane(uv - vec2(0.0, d.y)); if (q.r >= 0.0) { s += q; n += 1.0; }
      }
      c = n > 0.0 ? s / n : vec3(0.0);
    } else if (uAA > 0.5) c = fxaa(uv, c);
    float dz = texture2D(tDepth, vUv).x;
    // глубина резкости: дальнее — из размытой копии кадра
    if (uDof.x > 0.004) {
      float zf = uProj.z * uProj.w / (uProj.w - dz * (uProj.w - uProj.z));
      c = mix(c, texture2D(tDof, uv).rgb, uDof.x * smoothstep(uDof.y, uDof.z, zf));
    }
    c = c * mix(1.0, texture2D(tAO, uv).r, uAO) + texture2D(tBloom, uv).rgb * uBloom;
    c += (c * 0.16 + 0.015) * rim; // блик по кромке капли
    // Воздух. Чем дальше предмет, тем больше между ним и глазом воздуха: в сторону солнца он светится (дальние острова
    // и берег тонут в тёплом свете), а над водой стелется дымка — у подножия островов её больше, чем у вершин.
    if (dz < 0.99995 && uAtm.x > 0.0) {
      float z = uProj.z * uProj.w / (uProj.w - dz * (uProj.w - uProj.z));
      vec3 ray = uCamF + (vUv.x * 2.0 - 1.0) * uProj.x * uCamR + (vUv.y * 2.0 - 1.0) * uProj.y * uCamU;
      float dist = z * length(ray);
      vec3 rd = normalize(ray);
      float sd = max(dot(rd, uSunDir), 0.0);
      c += uHaze * (1.0 - exp(-dist * uAtm.x)) * (0.05 + 0.95 * sd * sd * sd);
      float low = exp(-max(uCamY + rd.y * dist, 0.0) * uAtm.y) * (1.0 - exp(-dist * uAtm.z));
      c = mix(c, uMist.rgb, low * uMist.a);
      // Лучи солнца (четверть кадра → четыре выборки вокруг точки): ложатся на то, что заслоняет небо рядом с солнцем, —
      // кромку холма, кроны, флажки; само небо они не высветляют. Светится воздух между глазом и предметом, поэтому
      // на руках и на досках под ногами лучей почти нет.
      if (uRayCol.r + uRayCol.g + uRayCol.b > 0.0) {
        float r = texture2D(tRays, vUv + uRayT * vec2(0.5, 0.5)).r + texture2D(tRays, vUv + uRayT * vec2(-0.5, 0.5)).r + texture2D(tRays, vUv + uRayT * vec2(0.5, -0.5)).r + texture2D(tRays, vUv - uRayT * vec2(0.5, 0.5)).r;
        c += uRayCol * r * 0.25 * (1.0 - exp(-dist * 0.035));
      }
    }
    c *= 1.0 - uVig * smoothstep(0.42, 0.95, distance(vUv, vec2(0.5)));
    gl_FragColor = vec4(c, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    // едва заметный шум: без него на небе видны полосы
    float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    gl_FragColor.rgb += (n - 0.5) / 255.0; }`;

// для подбора и проверок: ?ao=0…1[,радиус,сила] — затенение в углах, ?refl=0 — без отражений в воде
const urlQ = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new Map();
const aoQ = (urlQ.get('ao') || '').split(',').map(Number);
const AO_K = urlQ.get('ao') != null ? Math.max(0, Math.min(1, aoQ[0] || 0)) : 0.85;
const AO_RS = [aoQ[1] || 1.0, aoQ[2] || 0.45]; // радиус проб в метрах и сила
const REFLECT = urlQ.get('refl') !== '0';
const DOF_ON = urlQ.get('dof') !== '0'; // ?dof=0 — без размытия фона, когда рыба в руках
const LENS = urlQ.get('lens') !== '0'; // ?lens=0 — без капель на «стекле»
const WSCENE = urlQ.get('wscene') !== '0'; // ?wscene=0 — вода не читает кадр под собой (без преломления, мягкой кромки и пены у предметов)
const AIR = urlQ.get('air') !== '0'; // ?air=0 — без воздуха и лучей солнца в итоговом проходе
const RAYS_K = Number(urlQ.get('rays')) || 1; // ?rays=число — лучи солнца во столько раз сильнее (для подбора)
const MSAA_Q = urlQ.get('msaa'); // ?msaa=0|2|4 — для замеров: сглаживание буфером принудительно
const REFL_EVERY = 3; // отражение снимается раз в столько кадров (между ними выборка идёт по матрице снятого кадра)
const REFL_WIDE = 1.12; // отражение снимается с обзором на 12% шире экрана (по тангенсу): запас около 3° на поворот между кадрами
const REFL_TURN = Math.cos((6 * Math.PI) / 180); // развернулись сильнее — снимаем отражение заново, не дожидаясь очереди
const LEVELS = 6; // слоёв свечения: 1/4, 1/8 … 1/128 экрана — самые мелкие дают широкий мягкий ореол
// Сколько точек рисуем на каждой ступени, не больше (надписи и меню от этого не зависят — они поверх, в родном
// разрешении экрана). Раньше потолок был только у «высокого» и стоял на 5,6 млн: на экране 5K (2560×1440 точек
// страницы) «высокое» рисовало 5,6 млн точек, а «среднее» — все 8,3 млн, и было тяжелее «высокого».
// По замеру на Apple M4 каждый миллион точек — около 2 мс кадра; 3,4 млн — это честные 1440p.
const PIXELS = { low: 2.1e6, medium: 2.8e6, high: 3.4e6 };
const SHARP_PIXELS = 5.6e6; // «высокое» на видеокарте с большим запасом (ставит подбор качества — setSharp)
let toneRev = 0; // номер пересборки итогового прохода: другой текст шейдера — значит, его точно соберут заново
const mk = (frag, uniforms) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false });
const TEX_SLOTS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap', 'alphaMap'];
/** На следующем кадре; вкладка в фоне кадров не получает — тогда по таймеру. */
const nextFrame = (fn) => {
  let done = false;
  const go = () => {
    if (done) return;
    done = true;
    fn();
  };
  requestAnimationFrame(go);
  setTimeout(go, 250);
};

export const QUALITIES = ['low', 'medium', 'high'];
export class Gfx {
  constructor(canvas, quality) {
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', stencil: false }));
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.CustomToneMapping;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    // буферы с запасом яркости умеют не все видеокарты; без них «высокое» рисуется напрямую, без свечения
    this.canPost = r.capabilities.isWebGL2 !== false && (r.extensions.has('EXT_color_buffer_float') || r.extensions.has('EXT_color_buffer_half_float'));
    this.post = null;
    // затенение в углах и отражения в воде можно выключить на ходу — для замеров, во что они обходятся
    this.aoK = AO_K;
    // воздух и лучи солнца на этот кадр — ставит мир (world.js, atmo): куда светит солнце, цвет и сила лучей,
    // свечение воздуха к солнцу, дымка над водой
    this.atmo = null;
    this.air = AIR;
    this.dof = 0; // глубина резкости: 1 — фон размыт (рыба в руках); ставит игра
    this.dofNear = 1.6; // ближе этого всё резкое, м
    this.dofFar = 9; // дальше этого размыто в полную силу
    this._v = new THREE.Vector3();
    this._w = new THREE.Vector3();
    this.reflLevel = REFLECT ? 2 : 0; // отражения в воде: 2 — буфер в полкадра, 1 — в четверть (дешевле), 0 — нет
    this.gpu = '';
    try {
      const gl = r.getContext();
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      this.gpu = String((dbg && gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) || gl.getParameter(gl.RENDERER) || '');
    } catch (e) {
      /* имя видеокарты скрыто — считаем обычной */
    }
    this.sharp = false; // у видеокарты большой запас: «высокое» рисует до SHARP_PIXELS точек (setSharp)
    this.wsceneGate = 1; // вода рядом (ставит игра): только тогда она читает кадр под собой — копия буфера не бесплатна
    r.info.autoReset = false; // счёт вызовов отрисовки — за весь кадр (тени, отражение, сцена), а не за последний проход
    this.scale = 1; // доля от разрешения ступени качества: её уменьшает автоподбор, когда кадры проседают
    this.warmQ = []; // модели, чьи текстуры ждут очереди к видеокарте (warm)
    this.sent = new WeakSet(); // текстуры, уже отданные видеокарте через warm
    this.warmFast = true; // за заставкой текстуры уходят без оглядки на кадры; игра выключает (main.js, boot)
    this.warmed = 0;
    this.quality = null;
    this.w = this.h = 0;
    this.ratio = 0;
    this.drawn = false; // кадр нарисован (ставит render, снимает игра в конце своего кадра)
    this.wiped = false; // холст стёрт сменой размера после отрисовки
    this.setQuality(quality || 'high');
  }
  /** Отражения в воде включены? (уровень — reflLevel, меняется через setRefl) */
  get reflect() {
    return this.reflLevel > 0;
  }
  set reflect(v) {
    this.setRefl(v ? this.reflLevel || 2 : 0);
  }
  /** Уровень отражений: 2 — в полкадра, 1 — в четверть, 0 — выключены. Меняется только буфер отражения — это дёшево. */
  setRefl(level) {
    level = Math.max(0, Math.min(2, level | 0));
    if (level === this.reflLevel) return;
    this.reflLevel = level;
    if (this.post) this.sizeRefl();
  }
  sizeRefl() {
    const p = this.post;
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    const div = this.reflLevel === 1 ? 4 : 2;
    p.refl.setSize(Math.max(2, Math.round(size.x / div)), Math.max(2, Math.round(size.y / div)));
    this.reflOk = false; // буфер отражения очищен — в ближайшем кадре снимаем заново
  }
  setQuality(q) {
    if (!QUALITIES.includes(q)) q = 'high';
    if (q === this.quality) return;
    this.quality = q;
    const r = this.renderer;
    r.shadowMap.enabled = q !== 'low';
    r.shadowMap.needsUpdate = true;
    surfaceU.uDetail.value = q === 'low' ? 0 : 1; // на «низком» — без фактуры дерева и камня: экономим выборки из текстур
    detail.lod = q === 'high' ? 1 : q === 'medium' ? 0.7 : 0.45; // подробные деревья и камни — только вблизи
    detail.grass = q === 'high' ? 44 : q === 'medium' ? 30 : 0; // пучки травы вокруг игрока; на «низком» их нет
    detail.far = q === 'high' ? 170 : q === 'medium' ? 125 : 85; // с какого расстояния видна мелочь размером в метр (ящик, бочка)
    detail.kelp = q === 'high' ? 1 : q === 'medium' ? 0.6 : 0.3; // водоросли на дне: на слабых видеокартах реже
    detail.rays = q !== 'low'; // лучи низкого солнца: на «низком» кадр рисуется без буфера — там их нет
    this.dropPost();
    this.w = 0;
    this.resize();
  }
  /** Сколько точек буфера на одну точку экрана. */
  pixelRatio(w, h) {
    const dpr = window.devicePixelRatio || 1;
    const lim = this.quality === 'low' ? 1 : this.quality === 'medium' ? 1.5 : 2;
    const cap = this.quality === 'high' && this.sharp ? SHARP_PIXELS : PIXELS[this.quality] || PIXELS.high;
    const base = Math.min(dpr, lim, Math.sqrt(cap / Math.max(1, w * h)));
    this.fullPx = w * h * base * base; // точек в кадре при полном разрешении ступени (без поправки автоподбора)
    // мельче 540 строк не рисуем: дальше картинка разваливается (надписи и меню от этого не зависят — они поверх)
    return Math.min(base, Math.max(base * this.scale, 540 / Math.max(1, h)));
  }
  /** Большой запас у видеокарты: «высокое» рисует больше точек (до 5,6 млн). Решает подбор качества по замеру. */
  setSharp(on) {
    on = !!on;
    if (on === this.sharp) return;
    this.sharp = on;
    this.resize();
  }
  /**
   * Сглаживание кромок: сколько проб на точку у буфера сцены (0 — сглаживает итоговый проход, FXAA).
   * Буфер с пробами (MSAA ×4) на видеокартах Apple очень дорог: по замеру на Apple M4 (2560×1440, мост) кадр стоит
   * 23,9 мс с ним и 14,9 мс без него. Видеокарта там «плиточная»: все пробы приходится выгружать в память и собирать
   * обратно, а вода посреди кадра снимает копию буфера — и это делается дважды. На больших кадрах цена та же по сути.
   */
  aaSamples() {
    if (MSAA_Q != null && MSAA_Q !== '') return Math.max(0, Math.min(4, Number(MSAA_Q) | 0));
    // по полному разрешению ступени, а не по нынешнему: автоподбор двигает разрешение, и способ сглаживания не должен
    // от этого скакать туда-сюда
    return /apple/i.test(this.gpu) || (this.fullPx || 0) > 2.7e6 ? 0 : 4;
  }
  /** Разрешение: доля от положенного ступени качества (0,4…1). Меняется шагами не мельче 1,5 %. */
  setScale(k) {
    k = Math.max(0.4, Math.min(1, k));
    if (Math.abs(k - this.scale) < 0.015) return false;
    this.scale = k;
    this.resize();
    return true;
  }
  /**
   * Собрать шейдеры сцены под ступень качества tier, не подвешивая страницу. У «высокого» они свои (сцена рисуется
   * в буфер с запасом яркости, тональная кривая — отдельным проходом), у «низкого» — без теней. Собранное three.js
   * держит по материалу, так что потом ступень (или набор источников света) переключается без рывка.
   * Возвращает обещание: готово, когда видеокарта всё собрала.
   */
  shaders(scene, camera, tier = this.quality) {
    const r = this.renderer;
    const was = r.shadowMap.enabled;
    let done;
    try {
      r.shadowMap.enabled = tier !== 'low';
      if (tier === 'high' && this.canPost) {
        this.ensurePost();
        r.setRenderTarget(this.post.scene);
      }
      done = r.compileAsync(scene, camera); // сама сборка уходит в фон; что именно собирать, решается здесь, сразу
    } finally {
      r.setRenderTarget(null);
      r.shadowMap.enabled = was;
      if (tier === 'high' && this.quality !== 'high') this.dropPost(); // буферы «высокого» нужны были только чтобы назвать шейдеры
    }
    return Promise.race([done, new Promise((ok) => setTimeout(ok, 30000))]).catch(() => {});
  }
  /**
   * Отдать видеокарте текстуры модели заранее. Иначе они уходят все разом в том кадре, где модель впервые показалась
   * (у рыбы их три), и этот кадр выходит долгим — рывок в самом начале вываживания. В игре — по одной текстуре за кадр;
   * за заставкой (warmFast) и в фоновой вкладке спешить можно: сколько успеем за 10 мс, потом уступаем странице.
   * Возвращает обещание: готово, когда все текстуры модели у видеокарты.
   */
  warm(root) {
    const list = [];
    const seen = new Set();
    root.traverse((o) => {
      for (const m of Array.isArray(o.material) ? o.material : o.material ? [o.material] : []) {
        for (const k of TEX_SLOTS) {
          const t = m[k];
          // уже отданные видеокарте не ставим в очередь: у моделей одного набора текстуры общие, и без этого
          // очередь из десятков повторов задерживала текстуры рыбы, которая вот-вот клюнет
          if (t && t.isTexture && !t.isRenderTargetTexture && t.image && (t.image.width || t.image.data) && !seen.has(t) && !this.sent.has(t)) {
            seen.add(t);
            list.push(t);
          }
        }
      }
    });
    if (!list.length) return Promise.resolve(0);
    return new Promise((ok) => {
      this.warmQ.push({ list, ok, n: list.length });
      this.pump();
    });
  }
  pump() {
    if (this.pumping) return;
    this.pumping = true;
    const fast = () => this.warmFast || document.hidden;
    const again = () => (fast() ? yieldNow().then(tick) : nextFrame(tick));
    const tick = () => {
      const t0 = performance.now();
      let again1 = false; // повтор (текстура уже у видеокарты) кадра не стоит — берём следующую сразу
      do {
        const job = this.warmQ[0];
        if (!job) {
          this.pumping = false;
          return;
        }
        const t = job.list.pop();
        again1 = this.sent.has(t);
        try {
          if (!again1) this.renderer.initTexture(t);
          this.sent.add(t);
        } catch (e) {
          /* эта текстура загрузится при первом показе */
        }
        if (!again1) this.warmed++;
        if (!job.list.length) {
          this.warmQ.shift();
          job.ok(job.n);
        }
      } while ((again1 || fast()) && performance.now() - t0 < 10);
      again();
    };
    again();
  }
  /**
   * Перед первым кадром: собрать шейдеры всей сцены (shaders) и отдать текстуры видеокарте — иначе всё это случится
   * рывками уже в игре, когда предмет впервые попадёт в кадр. onStep(доля) — для полосы загрузки.
   */
  async prepare(scene, camera, onStep = () => {}, extra = []) {
    const r = this.renderer;
    await this.shaders(scene, camera);
    onStep(0.5);
    const seen = new Set();
    const take = (t) => {
      if (t && t.isTexture && !t.isRenderTargetTexture && t.image && (t.image.width || t.image.data)) seen.add(t);
    };
    for (const t of extra) take(t);
    scene.traverse((o) => {
      for (const m of Array.isArray(o.material) ? o.material : o.material ? [o.material] : []) {
        for (const k of TEX_SLOTS) take(m[k]);
        if (m.uniforms) for (const u of Object.values(m.uniforms)) take(u && u.value);
      }
    });
    let i = 0;
    for (const t of seen) {
      try {
        r.initTexture(t);
      } catch (e) {
        /* эта текстура загрузится при первом показе */
      }
      if (++i % 6 === 0) {
        onStep(0.5 + (0.5 * i) / seen.size);
        await yieldNow();
      }
    }
    onStep(1);
    return seen.size;
  }
  resize() {
    const cv = this.renderer.domElement;
    let w = cv.clientWidth || window.innerWidth;
    let h = cv.clientHeight || window.innerHeight;
    // Окно без размера (свёрнутая панель, вкладка ещё не показана): буфер нулевого размера видеокарта не принимает
    // («Framebuffer is incomplete»). Прежний размер оставляем как есть и не рисуем, пока окно не появится.
    this.blank = !(w > 0 && h > 0);
    if (this.blank) {
      if (this.w) return false;
      w = 1280; // размера ещё не было вовсе — берём условный, чтобы было из чего считать пропорции
      h = 720;
    }
    const ratio = this.pixelRatio(w, h);
    if (w === this.w && h === this.h && ratio === this.ratio) return false;
    const sized = w !== this.w || h !== this.h;
    this.w = w;
    this.h = h;
    this.ratio = ratio;
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h, false);
    this.wiped = true; // смена размера стирает холст: пока кадр не нарисован заново, показывать нечего (см. конец frame в main.js)
    if (this.post) this.sizePost();
    return sized;
  }
  /**
   * Палитру сменили на ходу: вписать её тональную кривую. На «высоком» кривая живёт в одном шейдере — итоговом проходе,
   * он пересобирается сразу; на остальных ступенях она вшита в шейдеры всех материалов и сменится после перезагрузки.
   */
  retone() {
    setTone();
    const p = this.post;
    if (!p) return;
    const u = p.final.uniforms;
    p.final.dispose();
    p.final = mk(FINAL + `\n// кривая ${++toneRev}`, u);
  }
  dropPost() {
    const p = this.post;
    if (!p) return;
    for (const t of [p.scene, p.wcopy, ...p.down, ...p.up, p.ao, p.aoB, p.refl, p.rays, p.dofT]) t.dispose();
    p.scene.depthTexture.dispose();
    p.wcopy.depthTexture.dispose();
    for (const m of [p.pre, p.downM, p.upM, p.final, p.aoM, p.aoBlurM, p.raysM]) m.dispose();
    p.quad.dispose();
    this.post = null;
    this.reflOk = false;
    if (this.water) {
      this.water.uRefl.value = null;
      this.water.uReflK.value = 0;
    }
  }
  ensurePost() {
    if (this.post) return;
    const half = { type: THREE.HalfFloatType, depthBuffer: false };
    const one = { format: THREE.RGBAFormat, type: THREE.UnsignedByteType, depthBuffer: false };
    const p = (this.post = {
      // сцена со сглаживанием; её глубина нужна затенению в углах
      scene: new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: this.aaSamples(), depthTexture: new THREE.DepthTexture(4, 4, THREE.UnsignedIntType) }),
      // копия кадра для воды, когда буфер сцены без проб: читать и писать одну и ту же текстуру нельзя (resolveScene)
      wcopy: new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthTexture: new THREE.DepthTexture(4, 4, THREE.UnsignedIntType) }),
      ao: new THREE.WebGLRenderTarget(4, 4, one),
      aoB: new THREE.WebGLRenderTarget(4, 4, one),
      aoM: mk(AO, { tDepth: { value: null }, uTexel: { value: new THREE.Vector2() }, uProj: { value: new THREE.Vector4() }, uRS: { value: new THREE.Vector2(AO_RS[0], AO_RS[1]) } }),
      aoBlurM: mk(AOBLUR, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() } }),
      // отражение мира в воде: половина разрешения, без сглаживания
      refl: new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType }),
      down: Array.from({ length: LEVELS }, () => new THREE.WebGLRenderTarget(4, 4, half)),
      up: Array.from({ length: LEVELS - 1 }, () => new THREE.WebGLRenderTarget(4, 4, half)),
      pre: mk(PRE, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uThreshold: { value: 1.0 } }),
      downM: mk(DOWN, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() } }),
      upM: mk(UP, { tSrc: { value: null }, tAdd: { value: null }, uTexel: { value: new THREE.Vector2() } }),
      // лучи солнца: четверть кадра
      rays: new THREE.WebGLRenderTarget(4, 4, one),
      dofT: new THREE.WebGLRenderTarget(4, 4, half),
      dofM: mk(DOF, { tScene: { value: null }, tDepth: { value: null }, uPx: { value: new THREE.Vector2() }, uProj: { value: new THREE.Vector4() }, uFocus: { value: new THREE.Vector3(1.6, 9, 8) } }),
      raysM: mk(RAYS, { tDepth: { value: null }, uSun: { value: new THREE.Vector2() }, uAspect: { value: 1.78 } }),
      final: mk(FINAL, {
        tScene: { value: null }, tBloom: { value: null }, tAO: { value: null }, tDepth: { value: null }, tRays: { value: null },
        uBloom: { value: 0.115 }, uVig: { value: 0.32 }, uAO: { value: AO_K },
        uProj: { value: new THREE.Vector4() }, uCamR: { value: new THREE.Vector3() }, uCamU: { value: new THREE.Vector3() }, uCamF: { value: new THREE.Vector3() }, uCamY: { value: 2 },
        uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uHaze: { value: new THREE.Color(0, 0, 0) }, uMist: { value: new THREE.Vector4(1, 1, 1, 0) }, uAtm: { value: new THREE.Vector3(0, 0, 0) },
        uRayCol: { value: new THREE.Color(0, 0, 0) }, uRayT: { value: new THREE.Vector2() }, uPx: { value: new THREE.Vector2() }, uLens: { value: new THREE.Vector2() }, uAA: { value: 0 }, tDof: { value: null }, uDof: { value: new THREE.Vector3(0, 1.6, 9) }
      }),
      quad: new FullScreenQuad(null)
    });
    p.final.uniforms.tScene.value = p.scene.texture;
    p.final.uniforms.tBloom.value = p.up[0].texture;
    p.final.uniforms.tAO.value = p.aoB.texture;
    p.aoM.uniforms.tDepth.value = p.scene.depthTexture;
    p.raysM.uniforms.tDepth.value = p.scene.depthTexture;
    p.final.uniforms.tDepth.value = p.scene.depthTexture;
    p.final.uniforms.tRays.value = p.rays.texture;
    p.final.uniforms.tDof.value = p.dofT.texture;
    p.dofM.uniforms.tScene.value = p.scene.texture;
    p.dofM.uniforms.tDepth.value = p.scene.depthTexture;
    p.rays.texture.minFilter = p.rays.texture.magFilter = THREE.LinearFilter;
    p.aoBlurM.uniforms.tSrc.value = p.ao.texture;
    for (const t of [p.ao, p.aoB]) t.texture.minFilter = t.texture.magFilter = THREE.LinearFilter;
    this.sizePost();
  }
  sizePost() {
    const p = this.post;
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    // способ сглаживания зависит от размера кадра: сменился — буфер сцены создаётся заново
    const samples = this.aaSamples();
    if (p.scene.samples !== samples) {
      p.scene.samples = samples;
      p.scene.dispose();
    }
    p.final.uniforms.uAA.value = samples ? 0 : 1;
    p.scene.setSize(size.x, size.y);
    if (samples) p.wcopy.setSize(4, 4); // при буфере с пробами копия не нужна — память не держим
    else p.wcopy.setSize(size.x, size.y);
    p.wcopyReady = false;
    const hw = Math.max(2, Math.round(size.x / 2));
    const hh = Math.max(2, Math.round(size.y / 2));
    for (const t of [p.ao, p.aoB, p.dofT]) t.setSize(hw, hh);
    this.sizeRefl();
    p.aoM.uniforms.uTexel.value.set(1 / hw, 1 / hh);
    p.aoBlurM.uniforms.uTexel.value.set(1 / hw, 1 / hh);
    let w = Math.max(2, Math.round(size.x / 4));
    let h = Math.max(2, Math.round(size.y / 4));
    p.rays.setSize(w, h);
    p.final.uniforms.uRayT.value.set(1 / w, 1 / h);
    p.final.uniforms.uPx.value.set(1 / size.x, 1 / size.y);
    for (let i = 0; i < LEVELS; i++) {
      p.down[i].setSize(w, h);
      if (i < LEVELS - 1) p.up[i].setSize(w, h);
      w = Math.max(2, Math.round(w / 2));
      h = Math.max(2, Math.round(h / 2));
    }
  }
  /**
   * Вода отражает мир: water — её униформы (uRefl, uReflM, uReflK), hide — что в отражении рисовать не надо
   * (сама вода, пена, руки с удочкой, трава).
   */
  setReflection(water, hide = [], mesh = null) {
    this.water = water;
    this.reflHide = hide;
    // вода рисуется после всего непрозрачного: перед ней снимаем копию уже готового кадра
    if (mesh) mesh.onBeforeRender = (r, s, camera) => this.waterScene(camera);
  }
  /**
   * Вода читает кадр под собой — только на «высоком». Сцена рисуется в буфер со сглаживанием, а выбирать в шейдере
   * можно лишь из его «проявленной» копии; обычно three.js делает копию в конце кадра. Здесь она снимается ещё и
   * посреди кадра, прямо перед водой: к этому мигу нарисовано всё непрозрачное — дно, сваи, борта, камни. По цвету
   * и глубине этой копии вода знает, сколько её на луче взгляда до первого предмета: предметы у поверхности видны
   * яснее, чем дно, всё подводное дрожит вместе с рябью (преломление), а там, где вода упирается в предмет или
   * берег, кромка мягкая и с пеной. Копия — тем же вызовом, каким three.js делает её сам (blitFramebuffer).
   */
  waterScene(camera) {
    const U = this.water;
    if (!U || !U.uSceneK) return;
    const p = this.post;
    let ok = false;
    if (WSCENE && this.wsceneOk !== false && this.wsceneGate > 0 && p && this.renderer.getRenderTarget() === p.scene) {
      try {
        ok = this.resolveScene();
      } catch (e) {
        this.wsceneOk = false;
      }
    }
    U.uSceneK.value = ok ? 1 : 0;
    if (!ok) return;
    const src = p.scene.samples ? p.scene : p.wcopy;
    U.tScene.value = src.texture;
    U.tSceneD.value = src.depthTexture;
    U.uSceneR.value.set(1 / p.scene.width, 1 / p.scene.height, camera.near, camera.far);
  }
  /** Брызги в лицо: на «стекле» остаются капли (сила 0…1) и сохнут сами. Только на «высоком» — там есть итоговый проход. */
  wet(k) {
    this.lensK = Math.max(this.lensK || 0, Math.min(1, k));
  }
  /** Для проверок (test/water.cjs): крошечный квадрат перед камерой, материал которого выдаёт «не число» (0 / 0). */
  nanProbe(camera) {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(0.005, 0.005),
      new THREE.ShaderMaterial({ uniforms: { z: { value: 0 } }, vertexShader: 'void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'uniform float z; void main(){ gl_FragColor = vec4(vec3(z / z), 1.0); }', depthTest: false, transparent: true })
    );
    m.position.set(0.06, 0.02, -0.5).applyMatrix4(camera.matrixWorld);
    m.quaternion.copy(camera.quaternion);
    m.renderOrder = 50;
    m.frustumCulled = false;
    return m;
  }
  resolveScene() {
    const r = this.renderer;
    const rt = this.post.scene;
    const gl = r.getContext();
    const P = r.properties.get(rt);
    const ms = P.__webglMultisampledFramebuffer;
    const fb = P.__webglFramebuffer;
    if (!fb || Array.isArray(fb)) return (this.wsceneOk = false);
    // Буфер сцены без проб (сглаживание — в итоговом проходе): «проявлять» нечего, но читать текстуру, в которую
    // идёт отрисовка, нельзя — цвет и глубина копируются в соседний буфер тем же вызовом.
    const cf = ms ? null : r.properties.get(this.post.wcopy).__webglFramebuffer;
    if (!ms && (!cf || Array.isArray(cf) || this.post.wcopy.width !== rt.width)) return false; // копия ещё не заведена — в этом кадре без неё
    // самый первый раз проверяем, что копия прошла без ошибки: на незнакомом железе лучше остаться без эффекта, чем с битым кадром
    const first = this.wsceneOk === undefined;
    if (first) for (let i = 0; i < 8 && gl.getError() !== gl.NO_ERROR; i++);
    r.state.bindFramebuffer(gl.READ_FRAMEBUFFER, ms || fb);
    r.state.bindFramebuffer(gl.DRAW_FRAMEBUFFER, ms ? fb : cf);
    gl.blitFramebuffer(0, 0, rt.width, rt.height, 0, 0, rt.width, rt.height, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    r.state.bindFramebuffer(gl.FRAMEBUFFER, ms || fb); // как было: сцена дорисовывается в тот же буфер
    if (first) this.wsceneOk = gl.getError() === gl.NO_ERROR;
    this.wsceneN = (this.wsceneN || 0) + 1;
    return this.wsceneOk;
  }
  /**
   * Отражение: сцена глазами камеры, отражённой в плоскости воды (y = 0), в буфер половинного размера.
   * Математика — как у Reflector из three.js: зеркальная камера, матрица для выборки из буфера и «косая» ближняя
   * плоскость по воде (всё, что под водой, в отражение не попадает). Тени берутся готовые, из основного кадра.
   */
  mirrorState() {
    if (!this.mirror) {
      this.mirror = this.mirrorMake();
      // слой 2 — грубые ближние копии леса специально для отражения (scatter.js, MIRROR_LAYER); слой 1 зеркало не видит
      this.mirror.cam.layers.enable(2);
    }
    return this.mirror;
  }
  mirrorMake() {
    return ({
      cam: new THREE.PerspectiveCamera(), n: new THREE.Vector3(0, 1, 0), v: new THREE.Vector3(), t: new THREE.Vector3(), cw: new THREE.Vector3(),
      rot: new THREE.Matrix4(), plane: new THREE.Plane(), at: new THREE.Vector3(0, -0.06, 0), clip: new THREE.Vector4(), q: new THREE.Vector4(),
      dir: new THREE.Vector3(), pos: new THREE.Vector3(), fwd: new THREE.Vector3(0, 0, -1), clear: new THREE.Color()
    });
  }
  /** Отражение снято из другого места или под другим углом (игрока перенесло, резкий разворот) — ждать своей очереди нельзя. */
  reflectionStale(camera) {
    const M = this.mirrorState();
    M.cw.setFromMatrixPosition(camera.matrixWorld);
    M.dir.set(0, 0, -1).transformDirection(camera.matrixWorld);
    return M.dir.dot(M.fwd) < REFL_TURN || M.cw.distanceToSquared(M.pos) > 2.25;
  }
  renderReflection(scene, camera) {
    const r = this.renderer;
    const p = this.post;
    const M = this.mirrorState();
    const c = M.cam;
    M.cw.setFromMatrixPosition(camera.matrixWorld);
    if (M.cw.y < 0.05) return false; // камера у самой воды или под ней — отражать нечего
    M.v.copy(M.cw).negate().reflect(M.n).negate(); // точка камеры, отражённая в плоскости y = 0
    M.rot.extractRotation(camera.matrixWorld);
    M.dir.set(0, 0, -1).applyMatrix4(M.rot);
    M.t.copy(M.dir).add(M.cw).negate().reflect(M.n).negate();
    M.pos.copy(M.cw); // откуда и куда смотрели, когда снимали отражение: по ним видно, не устарело ли оно
    M.fwd.copy(M.dir);
    c.position.copy(M.v);
    c.up.set(0, 1, 0).applyMatrix4(M.rot).reflect(M.n);
    c.lookAt(M.t);
    c.near = camera.near;
    c.far = camera.far;
    c.updateMatrixWorld();
    // обзор чуть шире, чем у игрока: отражение снимается через кадр, и при повороте головы у края экрана нужен запас
    c.projectionMatrix.copy(camera.projectionMatrix);
    for (const i of [0, 5, 8, 9]) c.projectionMatrix.elements[i] /= REFL_WIDE;
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    const tm = this.water.uReflM.value;
    tm.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    // ближняя плоскость — по воде (чуть ниже, чтобы у кромки не было щели)
    M.plane.setFromNormalAndCoplanarPoint(M.n, M.at).applyMatrix4(c.matrixWorldInverse);
    M.clip.set(M.plane.normal.x, M.plane.normal.y, M.plane.normal.z, M.plane.constant);
    const e = c.projectionMatrix.elements;
    M.q.set((Math.sign(M.clip.x) + e[8]) / e[0], (Math.sign(M.clip.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
    M.clip.multiplyScalar(2 / M.clip.dot(M.q));
    e[2] = M.clip.x;
    e[6] = M.clip.y;
    e[10] = M.clip.z + 1 - 0.003;
    e[14] = M.clip.w;
    const was = this.reflHide.map((o) => o.visible);
    for (const o of this.reflHide) o.visible = false;
    const auto = r.shadowMap.autoUpdate;
    r.shadowMap.autoUpdate = false;
    // Пустое место в отражении — цвета неба у горизонта, а не чёрное: зеркальная камера видит только то, что над водой,
    // и выше линии горизонта в её кадре ничего нет. Ровная вода туда не заглядывает, а крутой склон ряби (круг от
    // всплеска) отражает как раз низ неба — без этого на кругах были чёрные пятна.
    r.getClearColor(M.clear);
    const clearA = r.getClearAlpha();
    r.setClearColor(this.water.uSkyHor.value, 1);
    r.setRenderTarget(p.refl);
    r.render(scene, c);
    r.setClearColor(M.clear, clearA);
    r.shadowMap.autoUpdate = auto;
    this.reflHide.forEach((o, i) => (o.visible = was[i]));
    return true;
  }
  render(scene, camera, exposure = 1) {
    if (this.blank) return; // окно без размера: рисовать некуда (см. resize)
    const r = this.renderer;
    r.info.reset();
    r.toneMappingExposure = exposure;
    this.drawn = true; // в этом кадре на холсте есть картинка…
    this.wiped = false; // …и её пока никто не стёр
    const W = this.water;
    if (this.quality !== 'high' || !this.canPost) {
      if (W) W.uReflK.value = 0;
      return r.render(scene, camera);
    }
    this.ensurePost();
    const p = this.post;
    // 0) отражение в воде — через кадр: мир в нём почти не меняется, а рисовать сцену второй раз дорого.
    // Выборка идёт по матрице того кадра, в котором отражение снято, так что при повороте камеры оно не «плывёт».
    this.frame = (this.frame || 0) + 1;
    camera.updateWorldMatrix(true, false);
    // reflGate (ставит игра): 1 — вода рядом, отражение нужно; 0 — воды в кадре нет или она далеко внизу: второй раз
    // сцену не рисуем. Переход плавный, чтобы отражение не «выключалось» на глазах.
    const gate = this.reflGate ?? 1;
    this.reflFade = (this.reflFade ?? gate) + (gate - (this.reflFade ?? gate)) * 0.07;
    if (Math.abs(this.reflFade - gate) < 0.03) this.reflFade = gate;
    let mirrored = false; // в этом кадре снимали отражение
    if (W && (!this.reflect || this.reflFade <= 0)) {
      W.uReflK.value = 0;
      this.reflOk = false;
    } else if (W) {
      if (this.frame % REFL_EVERY === 0 || !this.reflOk || this.reflectionStale(camera)) {
        this.reflOk = this.renderReflection(scene, camera);
        W.uRefl.value = p.refl.texture;
        mirrored = this.reflOk;
      }
      W.uReflK.value = this.reflOk ? this.reflFade : 0;
    }
    const pass = (mat, target) => {
      p.quad.material = mat;
      r.setRenderTarget(target);
      p.quad.render(r);
    };
    // копию кадра для воды заводим до отрисовки сцены (посреди кадра буферы уже не создать)
    if (!p.scene.samples && !p.wcopyReady && this.wsceneGate > 0) {
      p.wcopyReady = true;
      try {
        r.initRenderTarget(p.wcopy);
      } catch (e) {
        this.wsceneOk = false;
      }
    }
    // 1) сцена. Тени перерисовываются через кадр, а в кадре с отражением — никогда (берутся прошлого кадра): солнце
    // стоит на месте, тень зверя или качающейся кроны на шестидесятую долю секунды позже не заметить, а кадр легче.
    r.setRenderTarget(p.scene);
    const shadowAuto = r.shadowMap.autoUpdate;
    if (this.frame > 4 && (mirrored || this.frame & 1)) r.shadowMap.autoUpdate = false;
    r.render(scene, camera);
    r.shadowMap.autoUpdate = shadowAuto;
    // 2) свечение: яркое → вниз по слоям → обратно вверх, собирая слои
    p.pre.uniforms.tSrc.value = p.scene.texture;
    p.pre.uniforms.uThreshold.value = PAL.post.thr;
    p.pre.uniforms.uTexel.value.set(1 / p.scene.width, 1 / p.scene.height);
    pass(p.pre, p.down[0]);
    for (let i = 1; i < LEVELS; i++) {
      p.downM.uniforms.tSrc.value = p.down[i - 1].texture;
      p.downM.uniforms.uTexel.value.set(1 / p.down[i - 1].width, 1 / p.down[i - 1].height);
      pass(p.downM, p.down[i]);
    }
    let src = p.down[LEVELS - 1];
    for (let i = LEVELS - 2; i >= 0; i--) {
      p.upM.uniforms.tSrc.value = src.texture;
      p.upM.uniforms.tAdd.value = p.down[i].texture;
      p.upM.uniforms.uTexel.value.set(1 / src.width, 1 / src.height);
      pass(p.upM, p.up[i]);
      src = p.up[i];
    }
    // 3) затенение в углах: глубина сцены → половинный буфер → размытие
    p.final.uniforms.uAO.value = this.aoK;
    p.final.uniforms.uBloom.value = PAL.post.bloom;
    p.final.uniforms.uVig.value = PAL.post.vig;
    const e = camera.projectionMatrix.elements;
    if (this.aoK > 0) {
      p.aoM.uniforms.uProj.value.set(1 / e[0], 1 / e[5], camera.near, camera.far);
      pass(p.aoM, p.ao);
      pass(p.aoBlurM, p.aoB);
    }
    // 3б) воздух и лучи солнца
    {
      const A = this.air ? this.atmo : null;
      const u = p.final.uniforms;
      let rays = 0;
      if (A) {
        const m = camera.matrixWorld.elements;
        u.uProj.value.set(1 / e[0], 1 / e[5], camera.near, camera.far);
        u.uCamR.value.set(m[0], m[1], m[2]);
        u.uCamU.value.set(m[4], m[5], m[6]);
        u.uCamF.value.set(-m[8], -m[9], -m[10]);
        u.uCamY.value = m[13];
        u.uSunDir.value.copy(A.sunDir);
        u.uHaze.value.copy(A.haze);
        u.uMist.value.set(A.mist.r, A.mist.g, A.mist.b, A.mistK);
        u.uAtm.value.set(A.hazeL, A.mistH, A.mistL);
        // где солнце на экране; за спиной или далеко за краем кадра лучей нет
        if (A.rays > 0.003) {
          const front = A.sunDir.dot(this._w.set(-m[8], -m[9], -m[10]));
          const v = this._v.copy(A.sunDir).multiplyScalar(1000).add(this._w.set(m[12], m[13], m[14])).project(camera);
          if (front > 0.1 && Math.abs(v.x) < 1.9 && Math.abs(v.y) < 1.7) {
            rays = A.rays * (1 - Math.max(0, Math.abs(v.x) - 1) / 0.9) * (1 - Math.max(0, Math.abs(v.y) - 1) / 0.7) * Math.min(1, (front - 0.1) * 4);
            p.raysM.uniforms.uSun.value.set(v.x * 0.5 + 0.5, v.y * 0.5 + 0.5);
            p.raysM.uniforms.uAspect.value = camera.aspect;
          }
        }
      } else u.uAtm.value.set(0, 0, 0);
      // сила лучей подтягивается плавно: при повороте головы они не вспыхивают и не гаснут разом
      this.rayK = (this.rayK || 0) + (rays - (this.rayK || 0)) * 0.12;
      // в самом первом кадре проход лучей рисуется вхолостую: иначе его шейдер собирался бы на рассвете — рывком посреди игры
      if (!p.raysWarm) {
        p.raysWarm = true;
        pass(p.raysM, p.rays);
      }
      if (this.rayK > 0.004 && A) {
        pass(p.raysM, p.rays);
        u.uRayCol.value.copy(A.rayCol).multiplyScalar(this.rayK * RAYS_K);
      } else u.uRayCol.value.setRGB(0, 0, 0);
    }
    // 3в) глубина резкости: рыба в руках — фон расплывается (сила подтягивается плавно)
    {
      const u = p.final.uniforms;
      const now = performance.now();
      const dt = Math.min(0.1, (now - (this.dofAt || now)) / 1000);
      this.dofAt = now;
      this.dofK = (this.dofK || 0) + ((DOF_ON ? this.dof || 0 : 0) - (this.dofK || 0)) * Math.min(1, dt * 4.5);
      // в самом первом кадре проход рисуется вхолостую: его шейдер не должен собираться посреди игры, на первой рыбе
      if (this.dofK > 0.004 || !p.dofWarm) {
        p.dofWarm = true;
        const D = p.dofM.uniforms;
        D.uProj.value.set(1 / e[0], 1 / e[5], camera.near, camera.far);
        D.uPx.value.set(1 / p.scene.width, 1 / p.scene.height);
        D.uFocus.value.set(this.dofNear, this.dofFar, p.scene.height * 0.0085);
        pass(p.dofM, p.dofT);
      }
      u.uProj.value.set(1 / e[0], 1 / e[5], camera.near, camera.far);
      u.uDof.value.set(this.dofK, this.dofNear, this.dofFar);
    }
    // капли на «стекле» сохнут секунд за пять
    {
      const now = performance.now();
      const dt = Math.min(0.1, (now - (this.lensAt || now)) / 1000);
      this.lensAt = now;
      this.lensK = Math.max(0, (this.lensK || 0) - dt * 0.2);
      p.final.uniforms.uLens.value.set(LENS ? this.lensK : 0, now / 1000);
    }
    // 4) на экран
    pass(p.final, null);
  }
}
