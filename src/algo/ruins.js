/**
 * ruins.js — карта руин/квартала (вид сверху), одна на всю главу 8.
 * Единицы: метры, радианы; x вправо, y вверх, угол против часовой стрелки от оси x.
 *
 * makeRuins({seed=1, rubble=10}) → {
 *   walls: [{x1,y1,x2,y2,h,mat}]   mat: 'brick' | 'glass' | 'rubber' (по ним же выдавливаются 3D-стены)
 *   bounds: {x0,y0,x1,y1}, route: [{x,y}] (кольцо, шаг ROUTE_STEP), routeLength,
 *   landmarks: [{x,y}] ×10 (ориентиры для EKF и FastSLAM),
 *   poseAt(s, offset=0) → {x,y,th}   точка маршрута, offset — сдвиг влево от оси пути
 *   cast(x,y,a,max=20,skip) → {d,mat,i} | null   skip — битовая маска MAT (напр. MAT.glass)
 *   castD(x,y,a,max,skip) → d или -1, номер стены в world.lastHit (без выделения памяти)
 *   distance(x,y) → расстояние до ближайшей стены, которую видит лидар (поле 0,2 м, билинейно)
 *   distanceExact(x,y) → то же, но точно (медленнее; для оценки размытости карты)
 *   clearance(x,y) → точное расстояние до любой стены }
 * seed меняет только мелкие обломки; стены и маршрут постоянны.
 */
export const SIMPLIFIED = 'Плоская карта: стены — отрезки, пол ровный, люди и машины по карте не движутся.';
export const MAT = { brick: 1, glass: 2, rubber: 4 };
export const ROUTE_STEP = 0.05;
export const wrap = a => { a = (a + Math.PI) % (2 * Math.PI); return (a < 0 ? a + 2 * Math.PI : a) - Math.PI; };

/** Свой ГПСЧ: u() — [0,1), n() — нормальное N(0,1), int(k) — 0..k-1. */
export function makeRng(seed = 1) {
  let s = Math.imul((seed | 0) ^ 0x9e3779b9, 0x85ebca6b) >>> 0;
  const u = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  u(); u();
  const n = () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u());
  return { u, n, int: k => Math.floor(u() * k) };
}

/** Поза b, заданная в системе a, → общая система. */
export const compose = (a, b) => {
  const c = Math.cos(a.th), s = Math.sin(a.th);
  return { x: a.x + c * b.x - s * b.y, y: a.y + s * b.x + c * b.y, th: wrap(a.th + b.th) };
};
/** Поза b глазами позы a. */
export const between = (a, b) => {
  const c = Math.cos(a.th), s = Math.sin(a.th), dx = b.x - a.x, dy = b.y - a.y;
  return { x: c * dx + s * dy, y: -s * dx + c * dy, th: wrap(b.th - a.th) };
};

// [материал, высота, x, y, x, y, …] — ломаные
const LAYOUT = [
  // внешний контур квартала: разрушенные фасады с нишами и проломами
  ['brick', 4.5, -13, -9.6, -10.5, -9.6, -10.5, -11.2, -8, -11.2, -8, -9.4, -5.2, -9.4],
  ['glass', 2.8, -5.2, -9.4, -2.2, -9.4],
  ['brick', 3.6, -2.2, -9.4, -0.6, -9.4, -0.6, -12.4, 2.4, -12.4, 2.4, -9.1, 5.1, -9.1],
  ['brick', 5.2, 6.6, -9.1, 9.2, -9.1, 9.2, -10.3, 13.2, -10.3, 13.2, -6.2, 12.4, -6.2, 12.4, -2.8],
  ['glass', 2.8, 12.4, -2.8, 12.4, -0.4],
  ['brick', 3.2, 12.4, -0.4, 12.4, 1.2, 15.4, 1.2, 15.4, 3.6, 12.6, 3.6, 12.6, 6.1],
  ['brick', 6.0, 13.4, 7.4, 13.4, 10.2, 8.3, 10.2, 8.3, 9.1, 5.4, 9.1],
  ['brick', 2.4, 4.0, 9.1, 4.0, 11.8, 0.4, 11.8, 0.4, 9.7, -3.1, 9.7],
  ['brick', 4.8, -4.4, 9.7, -7.7, 9.7, -7.7, 8.8, -10.2, 8.8, -10.2, 10.4, -13.6, 10.4, -13.6, 5.2],
  ['brick', 3.4, -12.6, 4.1, -12.6, 0.3, -15.1, 0.3, -15.1, -2.6, -12.7, -2.6, -12.7, -5.5],
  ['brick', 2.2, -13.0, -6.7, -13.0, -9.6],
  // комнаты за витринами: их видно только сквозь стекло
  ['brick', 3.0, -5.2, -9.4, -5.2, -12.2, -2.2, -12.2, -2.2, -9.4], ['brick', 3.0, 12.4, -2.8, 15.2, -2.8, 15.2, -0.4, 12.4, -0.4],
  // центральное здание с проломами
  ['brick', 5.5, -6.9, -4.3, -3.4, -4.3], ['brick', 3.0, -2.1, -4.3, 1.7, -4.3, 1.7, -1.9],
  ['brick', 4.2, 3.1, -4.0, 7.2, -4.0, 7.2, -0.7], ['brick', 2.6, 7.2, 0.8, 7.2, 4.1, 5.0, 4.1],
  ['brick', 5.0, 3.6, 4.5, -0.9, 4.5, -0.9, 2.0], ['brick', 3.8, -2.3, 4.5, -6.4, 4.5, -6.4, 1.6, -7.3, 1.6],
  ['brick', 2.0, -7.3, 0.2, -7.3, -2.7, -6.9, -4.3], ['brick', 2.8, -4.1, -1.2, -1.6, 0.1],
  ['brick', 3.1, 3.4, 0.9, 5.2, 0.9],
  // штабели чёрных покрышек
  ['rubber', 1.1, 10.9, -8.6, 11.9, -8.6, 11.9, -7.7, 10.9, -7.7, 10.9, -8.6],
  ['rubber', 1.1, -11.9, 7.0, -11.1, 7.6, -11.6, 8.4, -12.4, 7.8, -11.9, 7.0],
];
const WAY = [[-9.6, -6.6], [-5, -7], [0, -6.7], [5, -6.6], [8.9, -6.5], [9.9, -3], [9.7, 1], [9.9, 4.6],
  [7.4, 6.7], [2.5, 6.9], [-2.5, 7.1], [-7, 6.7], [-9.7, 5], [-9.9, 1], [-10, -3]].map(p => p.map(v => v * 0.9536)); // масштаб: длина кольца 60 м
const LANDMARKS = [[-8, -9.4], [-0.6, -9.4], [5.1, -9.1], [12.4, -6.2], [12.4, 1.2], [8.3, 9.1], [0.4, 9.7],
  [-7.7, 8.8], [-12.6, 4.1], [-12.7, -2.6]];

function buildRoute() { // замкнутый Кэтмулл — Ром, затем равный шаг по длине
  const raw = [], n = WAY.length;
  for (let i = 0; i < n; i++) {
    const [p, q, r, t] = [-1, 0, 1, 2].map(k => WAY[(i + k + n) % n]);
    for (let j = 0; j < 60; j++) {
      const u = j / 60, f = k => 0.5 * (2 * q[k] + (r[k] - p[k]) * u + (2 * p[k] - 5 * q[k] + 4 * r[k] - t[k]) * u * u + (3 * q[k] - p[k] - 3 * r[k] + t[k]) * u ** 3);
      raw.push([f(0), f(1)]);
    }
  }
  raw.push(raw[0]);
  const acc = [0];
  for (let i = 1; i < raw.length; i++) acc.push(acc[i - 1] + Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1]));
  const L = acc[acc.length - 1], m = Math.round(L / ROUTE_STEP), out = [];
  for (let k = 0, i = 1; k < m; k++) {
    const s = k * L / m;
    while (acc[i] < s) i++;
    const u = (s - acc[i - 1]) / (acc[i] - acc[i - 1]);
    out.push({ x: raw[i - 1][0] + u * (raw[i][0] - raw[i - 1][0]), y: raw[i - 1][1] + u * (raw[i][1] - raw[i - 1][1]) });
  }
  return { route: out, L };
}

export function makeRuins({ seed = 1, rubble = 10 } = {}) {
  const rng = makeRng(seed), walls = [], { route, L } = buildRoute(), m = route.length;
  const add = (mat, h, p) => { for (let i = 0; i + 3 < p.length; i += 2) walls.push({ x1: p[i], y1: p[i + 1], x2: p[i + 2], y2: p[i + 3], h, mat }); };
  for (const [mat, h, ...p] of LAYOUT) add(mat, h, p);
  const segDist = (w, x, y) => {
    const ex = w.x2 - w.x1, ey = w.y2 - w.y1;
    const u = Math.max(0, Math.min(1, ((x - w.x1) * ex + (y - w.y1) * ey) / (ex * ex + ey * ey)));
    return Math.hypot(x - w.x1 - u * ex, y - w.y1 - u * ey);
  };
  const clearance = (x, y) => { let d = 1e9; for (const w of walls) d = Math.min(d, segDist(w, x, y)); return d; };
  for (let tries = 0, made = 0; made < rubble && tries < 900; tries++) { // обломки в стороне от пути
    const x = -12 + 24 * rng.u(), y = -9 + 18 * rng.u(), r = 0.18 + 0.3 * rng.u();
    let near = 1e9;
    for (let i = 0; i < m; i += 4) near = Math.min(near, Math.hypot(route[i].x - x, route[i].y - y));
    if (near < 1.4 + r || clearance(x, y) < r + 0.15) continue;
    const k = 3 + rng.int(3), a0 = rng.u() * 6, p = [];
    for (let j = 0; j <= k; j++) { const a = a0 + (j % k) * 2 * Math.PI / k; p.push(x + r * Math.cos(a), y + r * Math.sin(a)); }
    add('brick', 0.4 + 0.5 * rng.u(), p); made++;
  }
  const N = walls.length, S = new Float64Array(N * 4), M = new Uint8Array(N);
  walls.forEach((w, i) => { S.set([w.x1, w.y1, w.x2 - w.x1, w.y2 - w.y1], i * 4); M[i] = MAT[w.mat]; });

  const bounds = { x0: -16, y0: -13, x1: 16, y1: 12.5 };
  const world = {
    walls, bounds, route, routeLength: L, landmarks: LANDMARKS.map(([x, y]) => ({ x, y })), lastHit: -1, clearance,
    castD(x, y, a, max = 20, skip = 0) {
      const dx = Math.cos(a), dy = Math.sin(a); let best = max, hit = -1;
      for (let i = 0, o = 0; i < N; i++, o += 4) {
        if (M[i] & skip) continue;
        const ex = S[o + 2], ey = S[o + 3], den = dx * ey - dy * ex;
        if (den === 0) continue;
        const px = S[o] - x, py = S[o + 1] - y, t = (px * ey - py * ex) / den;
        if (t < 0 || t >= best) continue;
        const u = (px * dy - py * dx) / den;
        if (u >= 0 && u <= 1) { best = t; hit = i; }
      }
      world.lastHit = hit;
      return hit < 0 ? -1 : best;
    },
    cast(x, y, a, max = 20, skip = 0) {
      const d = world.castD(x, y, a, max, skip);
      return d < 0 ? null : { d, mat: walls[world.lastHit].mat, i: world.lastHit };
    },
    poseAt(s, offset = 0) {
      const f = (((s / L) % 1) + 1) % 1 * m, i = Math.floor(f) % m, u = f - Math.floor(f), a = route[i], b = route[(i + 1) % m];
      const p = route[(i - 6 + m) % m], q = route[(i + 6) % m], p1 = route[(i - 5 + m) % m], q1 = route[(i + 7) % m];
      const t0 = Math.atan2(q.y - p.y, q.x - p.x), th = wrap(t0 + u * wrap(Math.atan2(q1.y - p1.y, q1.x - p1.x) - t0));
      return { x: a.x + u * (b.x - a.x) - offset * Math.sin(th), y: a.y + u * (b.y - a.y) + offset * Math.cos(th), th };
    },
  };
  // поле расстояний до видимых лидаром стен (кирпич)
  const g = 0.2, W = Math.round((bounds.x1 - bounds.x0) / g) + 1, H = Math.round((bounds.y1 - bounds.y0) / g) + 1;
  const F = new Float32Array(W * H), vis = walls.filter(w => w.mat === 'brick');
  world.distanceExact = (x, y) => { let d = 1e9; for (const w of vis) { const q = segDist(w, x, y); if (q < d) d = q; } return d; };
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) F[j * W + i] = world.distanceExact(bounds.x0 + i * g, bounds.y0 + j * g);
  world.distance = (x, y) => {
    let u = (x - bounds.x0) / g, v = (y - bounds.y0) / g;
    if (!(u >= 0 && v >= 0 && u < W - 1 && v < H - 1)) return 5;
    const i = u | 0, j = v | 0, k = j * W + i; u -= i; v -= j;
    return (1 - v) * ((1 - u) * F[k] + u * F[k + 1]) + v * ((1 - u) * F[k + W] + u * F[k + W + 1]);
  };
  return world;
}
