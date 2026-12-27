/**
 * fabmap.js — упрощённый FabMap: узнавание места по «визуальным словам».
 * Место — 300–500 точек-признаков в 3D (м), каждая — одно из 60 слов. Камера видит их с вероятностью 0,6.
 * Счёт = сумма idf-весов слов, общих для кадров A и B. Порог «новое место» = лучший счёт кадра B
 * среди ЧУЖИХ снимков обучающего набора (40 мест) × запас осторожности MARGIN = 1,15. Узнал, если счёт выше порога.
 *
 * WORDS: [{id, kind, name, group}] ×60; group: 'common' | 'static' | 'dynamic' | 'rare'
 * SCENARIOS: [{id, title}] — pixels, changed, twins, indoor, night, miss
 * createFabmap({seed=1, scenario='pixels', train=40, pixels=true}) → step(): phase 'train' (4 снимка за шаг) →
 *   'frames' (съёмка A и B) → 'match' (одно слово за шаг, счёт растёт) → 'threshold' (4 чужих снимка за шаг) →
 *   'pixels' (только сценарий pixels) → 'done'. run() — сразу.
 *   Состояние — оно же результат:
 *     idf: Float64Array 60;  df — в скольких обучающих снимках есть слово
 *     A, B: { features: [{u, v, word, depth, matched, pair, point}], place, camera, objects }
 *       u, v — 0..1 на снимке (v вниз); matched — есть пара по слову; pair — номер признака на другом снимке;
 *       point — номер точки места (−1 — ложный признак или точка на машине/плакате/прохожем)
 *     commonPct — % общих слов: пары / (все признаки A и B без повторов), 0..100
 *     words: [{word, a, b, idf, common}] — слова обоих кадров;  score, threshold, confidence = score/threshold
 *     recognized (вердикт), samePlace (правда), outcome: 'узнал' | 'пропуск' | 'верно отверг' | 'ложное узнавание'
 *     gps: {inSky, visible} — спутники над горизонтом и видимые камере-антенне (крыша закрывает)
 *     pixel: {w, h, a, b, diff (Float32 0..1), changedPct, limit, recognized} — попиксельное сравнение
 * makePlace(rng, {type, words, rareShare}) → {type, half, height, length, points: {n, x, y, z, word}} — точки для 3D-улицы:
 *   улица вдоль z (0…length), фасады x = ±half, y вверх.
 * pixelDiff(a, b, w, h) — то же сравнение для любых двух серых кадров (0..1), например настоящих рендеров.
 * lessonSeed(scenario, k=0) → k-й seed, на котором исход совпал с замыслом сценария (LESSON). Исход по-прежнему считает
 *   алгоритм; для кнопки «новый случай» можно брать и любой seed подряд — тогда изредка исход будет другим.
 * evaluate({seed, places}) → {recall, falseAccepts, same, other} — статистика на многих местах.
 */
import { makeRng } from './ruins.js';
export const SIMPLIFIED = 'Без дерева Чоу — Лю: слова считаются независимыми, взаимное положение признаков не проверяется.';
const KINDS = [
  ['common', [['угол окна', 4], ['подоконник', 2], ['дверь', 2], ['кирпичная кладка', 2]]],
  ['static', [['фонарь', 2], ['решётка', 2], ['водосток', 2], ['балкон', 2], ['провода', 2]]],
  ['dynamic', [['колесо', 2], ['кузов', 2], ['афиша', 1], ['прохожий', 1]]],
  ['rare', [['вывеска', 8], ['часы', 4], ['арка', 4], ['рисунок на стене', 7], ['табличка', 5], ['башенка', 3], ['вентиль', 3]]],
];
export const WORDS = KINDS.flatMap(([group, l]) => l.flatMap(([name, n]) => Array.from({ length: n }, (_, k) => ({ kind: name, name: `${name} ${k + 1}`, group })))).map((w, id) => ({ id, ...w }));
export const SCENARIOS = [
  { id: 'pixels', title: 'Пиксели против признаков' }, { id: 'changed', title: 'Сцена изменилась' }, { id: 'twins', title: 'Ловушка похожести' },
  { id: 'indoor', title: 'Помещение' }, { id: 'night', title: 'Ночь' }, { id: 'miss', title: 'Пропуск: дождь и другой ракурс' },
];
export const DETECT = 0.6, MARGIN = 1.15;
const group = g => WORDS.filter(w => w.group === g).map(w => w.id), G = { common: group('common'), static: group('static'), dynamic: group('dynamic'), rare: group('rare') };
const HFOV = 70 * Math.PI / 180, ASPECT = 16 / 9, NEAR = 3, FAR = 24, DEG = Math.PI / 180;
const pick = (rng, list, k) => { const a = [...list]; for (let i = 0; i < k; i++) { const j = i + rng.int(a.length - i); [a[i], a[j]] = [a[j], a[i]]; } return a.slice(0, k); };

/* ---------- места ---------- */
export function makePlace(rng, { type = 'street', words, rareShare = 0.28 } = {}) {
  const indoor = type === 'indoor', half = indoor ? 2 : 6, height = indoor ? 3 : 9, length = 60;
  const n = indoor ? 300 + rng.int(60) : 400 + rng.int(100), P = { n, x: new Float32Array(n), y: new Float32Array(n), z: new Float32Array(n), word: new Uint8Array(n) };
  // словарь места: частые слова есть почти везде, редкие у каждого места свои
  const W = words ?? { common: pick(rng, G.common, 9), static: pick(rng, G.static, 7), rare: pick(rng, G.rare, 6) };
  for (let i = 0; i < n; i++) {
    const u = rng.u(), g = u < rareShare ? 'rare' : u < rareShare + (1 - rareShare) * 0.25 ? 'static' : 'common', w = W[g][rng.int(W[g].length)];
    P.word[i] = w; P.z[i] = rng.u() * length; P.x[i] = (rng.u() < 0.5 ? -1 : 1) * half;
    // окна и двери — внизу и рядами, редкие приметы (вывески, башенки, рисунки) — выше
    P.y[i] = g === 'rare' ? height * (0.55 + 0.4 * rng.u()) : g === 'common' ? height * (0.1 + 0.25 * rng.int(4) + 0.02 * rng.u()) : height * (0.08 + 0.85 * rng.u());
  }
  return { type, half, height, length, points: P, words: W };
}
const box = (kind, x0, x1, y1, z0, z1, words, n) => ({ kind, x0, x1, y0: 0, y1, z0, z1, words, n });
/** Предметы, которые приезжают и уезжают: {kind, x0,x1,y0,y1,z0,z1 (м), words, n}. */
const D = (name, k) => WORDS.find(w => w.kind === name && w.name.endsWith(' ' + k)).id;
const car = (x, z, k = 1) => box('машина', x - 0.9, x + 0.9, 1.5, z, z + 4.2, [D('колесо', k), D('кузов', k)], 9);
const truck = (x, z, k = 2) => box('грузовик', x - 1.25, x + 1.25, 3.2, z, z + 7, [D('колесо', k), D('кузов', k)], 45);
const person = (x, z) => box('прохожий', x - 0.25, x + 0.25, 1.75, z, z + 0.4, [D('прохожий', 1)], 4);
const poster = (side, half, z, h = 3) => box('афиша', side < 0 ? -half : half - 0.15, side < 0 ? -half + 0.15 : half, 1 + h, z, z + 5, [D('афиша', 1)], 34);

/* ---------- съёмка ---------- */
const project = (c, x, y, z) => {
  const dx = x - c.x, dz = z - c.z, s = Math.sin(c.yaw), k = Math.cos(c.yaw), depth = dx * s + dz * k, lat = dx * k - dz * s;
  if (depth < NEAR || depth > FAR) return null;
  const f = 0.5 / Math.tan(HFOV / 2), u = 0.5 + f * lat / depth, v = 0.5 - f * ASPECT * (y - c.y) / depth + (c.pitch ?? 0.16);
  return u > 0.01 && u < 0.99 && v > 0.01 && v < 0.99 ? { u, v, depth } : null;
};
function hitBox(c, dx, dy, dz, b) { // доля луча до предмета или Infinity
  let t0 = 0, t1 = Infinity;
  for (const [o, d, lo, hi] of [[c.x, dx, b.x0, b.x1], [c.y, dy, b.y0, b.y1], [c.z, dz, b.z0, b.z1]]) {
    if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) return Infinity; continue; }
    const a = (lo - o) / d, e = (hi - o) / d; t0 = Math.max(t0, Math.min(a, e)); t1 = Math.min(t1, Math.max(a, e));
  }
  return t0 <= t1 && t0 > 0 ? t0 : Infinity;
}
/** cond: {light 0..1, falseN — ложные признаки (блики, тени), swap — доля слов, спутанных с соседним}. */
function shoot(place, camera, objects, rng, { light = 1, falseN = 0, swap = 0 } = {}) {
  const out = [], P = place.points, p = DETECT * Math.min(1, light);
  const see = (x, y, z, word, point, own) => {
    const q = project(camera, x, y, z); if (!q) return;
    for (const b of objects) if (b !== own && hitBox(camera, x - camera.x, y - camera.y, z - camera.z, b) < 0.995) return;
    if (rng.u() >= p) return;
    if (swap && rng.u() < swap) word = rng.int(WORDS.length);
    out.push({ ...q, word, point, matched: false, pair: -1 });
  };
  for (let i = 0; i < P.n; i++) see(P.x[i], P.y[i], P.z[i], P.word[i], i, null);
  for (const b of objects) for (let k = 0; k < b.n; k++) { // признаки на видимых гранях: торец к камере и бок
    const side = rng.u() < 0.6, x = side ? (b.x0 + b.x1 < 2 * camera.x ? b.x1 : b.x0) : b.x0 + rng.u() * (b.x1 - b.x0);
    see(x, b.y0 + rng.u() * (b.y1 - b.y0), side ? b.z0 + rng.u() * (b.z1 - b.z0) : b.z0, b.words[rng.int(b.words.length)], -1, b);
  }
  for (let k = 0; k < falseN; k++) out.push({ u: 0.02 + 0.96 * rng.u(), v: 0.05 + 0.9 * rng.u(), depth: 10, word: rng.int(WORDS.length), point: -1, matched: false, pair: -1 });
  return { features: out, place, camera, objects };
}
const bag = s => { const c = new Uint16Array(WORDS.length); for (const f of s.features) c[f.word]++; return c; };
const scoreOf = (a, b, idf) => { let s = 0; for (let w = 0; w < idf.length; w++) if (a[w] && b[w]) s += idf[w]; return s; };
function commonPct(a, b) { let m = 0, n = 0; for (let w = 0; w < a.length; w++) { m += Math.min(a[w], b[w]); n += Math.max(a[w], b[w]); } return n ? 100 * m / n : 0; }

function randomObjects(rng, half) {
  const o = [];
  if (rng.u() < 0.9) o.push(car((rng.u() < 0.5 ? -1 : 1) * (half - 1.6), 12 + 14 * rng.u(), 1 + rng.int(2)));
  if (rng.u() < 0.6) o.push(truck((rng.u() < 0.5 ? -1 : 1) * (half - 2), 14 + 10 * rng.u(), 1 + rng.int(2)));
  if (rng.u() < 0.9) o.push(person(2 * rng.u() - 1, 13 + 8 * rng.u()));
  if (rng.u() < 0.75) o.push(poster(rng.u() < 0.5 ? -1 : 1, half, 14 + 8 * rng.u()));
  return o;
}
const eye = (yaw = 0, x = 0, z = 6) => ({ x, y: 1.6, z, yaw: yaw * DEG });
const someTraining = rng => { const type = rng.u() < 0.2 ? 'indoor' : 'street', p = makePlace(rng, { type }); return shoot(p, eye(6 * rng.u() - 3), type === 'indoor' ? [] : randomObjects(rng, p.half), rng); };

/* ---------- кадры сценариев: задана только обстановка, исход считает алгоритм ---------- */
function frames(id, rng) {
  const plain = id === 'twins' ? 0.14 : 0.28; // типовая застройка: своих примет мало
  const p = makePlace(rng, { type: id === 'indoor' ? 'indoor' : 'street', rareShare: plain }), a = eye(0);
  if (id === 'twins') { // вторая улица из тех же типовых деталей (окна, двери, решётки), но со своими приметами
    const left = G.rare.filter(w => !p.words.rare.includes(w)), q = makePlace(rng, { rareShare: plain, words: { ...p.words, rare: pick(rng, left, 6) } });
    return [shoot(p, a, [], rng), shoot(q, a, [], rng), false];
  }
  const A = shoot(p, a, id === 'changed' ? [car(4.3, 13)] : [], rng);
  if (id === 'pixels') return [A, shoot(p, eye(3), [car(1.8, 12)], rng), true];
  if (id === 'changed') return [A, shoot(p, eye(0), [truck(-2.7, 10.2), truck(2.9, 11.5, 2), poster(-1, p.half, 13, 2.8), poster(1, p.half, 19, 2.8), person(-0.7, 11), person(0.9, 10.6)], rng), true];
  if (id === 'indoor') return [A, shoot(p, eye(-3, 0.3, 6.5), [person(-0.6, 12)], rng), true];
  if (id === 'night') return [A, shoot(p, eye(0), [], rng, { light: 0.08, falseN: 9 }), true];
  return [A, shoot(p, eye(38, -2.5, 9), [car(3.6, 14)], rng, { light: 0.6, falseN: 14, swap: 0.35 }), true];
}

/* ---------- попиксельное сравнение ---------- */
const hash = n => { n = Math.imul(n ^ 0x5bd1e995, 0x27d4eb2f); n ^= n >>> 15; n = Math.imul(n, 0x85ebca6b); return ((n ^ (n >>> 13)) >>> 0) / 4294967296; };
/** Серый кадр места 0..1: фасады с кладкой, дорога, небо, предметы и узоры-признаки. */
export function renderGray({ place, camera, objects }, w = 128, h = 72) {
  const img = new Float32Array(w * h), f = 0.5 / Math.tan(HFOV / 2), s = Math.sin(camera.yaw), c = Math.cos(camera.yaw), P = place.points;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const lat = ((i + 0.5) / w - 0.5) / f, up = -((j + 0.5) / h - 0.5 - 0.16) / (f * ASPECT), dx = s + lat * c, dz = c - lat * s;
    let t = 1e9, g = 0.86;
    const tw = dx ? ((dx > 0 ? place.half : -place.half) - camera.x) / dx : 1e9;
    if (tw > 0 && camera.y + tw * up < place.height && camera.y + tw * up > 0) { t = tw; const y = camera.y + tw * up, z = camera.z + tw * dz; g = 0.35 + 0.3 * hash(Math.floor(y / 0.6) * 977 + Math.floor(z / 1.2) * 13 + (dx > 0 ? 7 : 0)); }
    else if (up < 0) { t = -camera.y / up; g = 0.3 + 0.08 * hash(Math.floor((camera.z + t * dz) / 2) + 99); }
    for (const b of objects) { const q = hitBox(camera, dx, up, dz, b); if (q < t) { t = q; g = 0.08 + 0.12 * hash(b.z0 * 100 | 0); } }
    img[j * w + i] = g;
  }
  for (let k = 0; k < P.n; k++) { // признак — узор 3×3, свой у каждого слова
    const q = project(camera, P.x[k], P.y[k], P.z[k]); if (!q) continue;
    if (objects.some(b => hitBox(camera, P.x[k] - camera.x, P.y[k] - camera.y, P.z[k] - camera.z, b) < 1)) continue;
    const r = Math.max(1, Math.round(w * f * 0.45 / q.depth)), ci = Math.round(q.u * w), cj = Math.round(q.v * h);
    for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) { const i = ci + x, j = cj + y; if (i >= 0 && j >= 0 && i < w && j < h) img[j * w + i] = hash(P.word[k] * 31 + Math.floor((x + r) * 3 / (2 * r + 1)) * 3 + Math.floor((y + r) * 3 / (2 * r + 1)) + 500) > 0.5 ? 0.95 : 0.1; }
  }
  return img;
}
export const PIXEL_STEP = 0.12, PIXEL_LIMIT = 20;
/** Пиксель «изменился», если |A−B| > 0,12; место «узнано», если изменилось не больше 20 % пикселей. */
export function pixelDiff(a, b, w, h) {
  const diff = new Float32Array(w * h); let n = 0;
  for (let i = 0; i < diff.length; i++) { diff[i] = Math.abs(a[i] - b[i]); if (diff[i] > PIXEL_STEP) n++; }
  const changedPct = 100 * n / diff.length;
  return { w, h, a, b, diff, changedPct, limit: PIXEL_LIMIT, recognized: changedPct <= PIXEL_LIMIT };
}

/* ---------- алгоритм ---------- */
function gpsView(place, camera, rng) { // спутник виден, если луч к нему не упирается в крышу и фасады
  let visible = 0; const inSky = 10;
  for (let k = 0; k < inSky; k++) {
    const az = rng.u() * 2 * Math.PI, el = Math.asin(0.17 + 0.83 * rng.u()), t = place.half / Math.max(1e-6, Math.abs(Math.sin(az)) * Math.cos(el));
    if (place.type !== 'indoor' && camera.y + t * Math.sin(el) > place.height) visible++;
  }
  return { inSky, visible };
}
export function createFabmap({ seed = 1, scenario = 'pixels', train = 40, pixels = true } = {}) {
  if (!SCENARIOS.some(s => s.id === scenario)) throw new Error('Нет сценария ' + scenario);
  const tr = makeRng(seed + 31337), rng = makeRng(seed * 101 + SCENARIOS.findIndex(s => s.id === scenario)), V = WORDS.length, bags = [];
  let a, b, list, wi = 0, ti = 0;
  const st = {
    phase: 'train', done: false, scenario, title: SCENARIOS.find(s => s.id === scenario).title, trained: 0, train, df: new Uint16Array(V), idf: new Float64Array(V),
    A: null, B: null, words: [], commonPct: 0, score: 0, threshold: 0, confidence: 0, recognized: null, samePlace: null, outcome: '', gps: null, pixel: null,
    step() {
      if (st.phase === 'train') {
        for (let k = 0; k < 4 && bags.length < train; k++) { const q = bag(someTraining(tr)); bags.push(q); for (let w = 0; w < V; w++) if (q[w]) st.df[w]++; }
        st.trained = bags.length;
        if (bags.length >= train) { for (let w = 0; w < V; w++) st.idf[w] = Math.log((train + 1) / (st.df[w] + 1)); st.phase = 'frames'; }
      } else if (st.phase === 'frames') {
        [st.A, st.B, st.samePlace] = frames(scenario, rng); a = bag(st.A); b = bag(st.B); st.gps = gpsView(st.B.place, st.B.camera, rng);
        list = WORDS.map(w => w.id).filter(w => a[w] || b[w]).sort((p, q) => st.idf[p] - st.idf[q]); st.phase = 'match';
      } else if (st.phase === 'match') {
        const w = list[wi++], common = a[w] > 0 && b[w] > 0;
        st.words.push({ word: w, a: a[w], b: b[w], idf: st.idf[w], common });
        if (common) { st.score += st.idf[w]; pairUp(w); }
        if (wi >= list.length) { st.commonPct = commonPct(a, b); st.phase = 'threshold'; }
      } else if (st.phase === 'threshold') {
        for (let k = 0; k < 4 && ti < train; k++) st.threshold = Math.max(st.threshold, MARGIN * scoreOf(b, bags[ti++], st.idf));
        if (ti >= train) {
          st.confidence = st.threshold ? st.score / st.threshold : 0; st.recognized = st.score > st.threshold;
          st.outcome = st.recognized ? (st.samePlace ? 'узнал' : 'ложное узнавание') : st.samePlace ? 'пропуск' : 'верно отверг';
          st.phase = pixels && scenario === 'pixels' ? 'pixels' : 'done';
        }
      } else if (st.phase === 'pixels') {
        if (!st.pixel) st.pixel = { a: renderGray(st.A), b: null };
        else if (!st.pixel.b) st.pixel.b = renderGray(st.B);
        else { st.pixel = pixelDiff(st.pixel.a, st.pixel.b, 128, 72); st.phase = 'done'; }
      }
      st.done = st.phase === 'done';
      return st;
    },
    run() { while (!st.done) st.step(); return st; },
  };
  function pairUp(w) { // пары одного слова — ближайшие на снимке; в счёт положение не входит
    const all = []; st.A.features.forEach((p, i) => { if (p.word === w) st.B.features.forEach((q, j) => { if (q.word === w) all.push([Math.hypot(p.u - q.u, p.v - q.v), i, j]); }); });
    for (const [, i, j] of all.sort((x, y) => x[0] - y[0])) { const p = st.A.features[i], q = st.B.features[j]; if (!p.matched && !q.matched) { p.matched = q.matched = true; p.pair = j; q.pair = i; } }
  }
  return st;
}

export const LESSON = { pixels: 'узнал', changed: 'узнал', twins: 'верно отверг', indoor: 'узнал', night: 'пропуск', miss: 'пропуск' };
export function lessonSeed(scenario, k = 0) {
  for (let seed = 1; ; seed++) if (createFabmap({ seed, scenario, pixels: false }).run().outcome === LESSON[scenario] && k-- === 0) return seed;
}

/** Много мест подряд: узнаёт ли своё место (новый проезд, машины другие) и не путает ли с чужим. */
export function evaluate({ seed = 1, places = 100, train = 40 } = {}) {
  const rng = makeRng(seed + 777), bags = []; const df = new Uint16Array(WORDS.length);
  for (let k = 0; k < train; k++) { const q = bag(someTraining(rng)); bags.push(q); q.forEach((c, w) => { if (c) df[w]++; }); }
  const idf = Float64Array.from(df, d => Math.log((train + 1) / (d + 1))), first = [], again = [];
  for (let k = 0; k < places; k++) {
    const p = makePlace(rng), bad = rng.u() < 0.5; // половина проездов — в плохих условиях: другой ракурс, дождь
    first.push(bag(shoot(p, eye(0), randomObjects(rng, 6), rng)));
    again.push(bag(shoot(p, eye(bad ? 20 + 20 * rng.u() : 6 * rng.u() - 3, 0, bad ? 9 : 6), randomObjects(rng, 6), rng, bad ? { light: 0.7, falseN: 10, swap: 0.3 } : {})));
  }
  let hit = 0, falseAccepts = 0, other = 0;
  again.forEach((b, i) => { const t = MARGIN * Math.max(...bags.map(q => scoreOf(b, q, idf))); first.forEach((a, j) => { const y = scoreOf(a, b, idf) > t; if (i === j) hit += y; else { other++; falseAccepts += y; } }); });
  return { recall: hit / places, falseAccepts, same: places, other };
}
