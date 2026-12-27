/**
 * loop.js — экран «Петля» и графовый SLAM: узлы-позы через 1 м, рёбра одометрии («пружинки»),
 * рёбра замыкания петли, Гаусс — Ньютон по шагам.
 *
 * createLoop({world, seed=1, laps=2, mode='recognize', when='end', diffPct=0.4, slipPct=1.5,
 *             iterations=30, closeEvery=3, offset=0.25})
 *   mode: 'none' — второй круг без узнавания; 'recognize' — с узнаванием; 'false' — ложное узнавание.
 *   when: 'end' — узнавать после второго круга (карта «защёлкивается» разом); 'online' — по ходу круга.
 *   step(): phase 'drive' — 1 м пути и один скан; 'match' — одна попытка совместить сканы;
 *           'optimize' — одна итерация графа; 'done'. run() — до конца.
 *   На готовом прогоне (phase 'done') можно нажать кнопку: recognize() или injectFalse() — и снова step().
 *   Состояние:
 *     n — узлов проехано, N — всего, perLap — узлов на круг, spacing — м между узлами
 *     truth, odom, est — Float64Array [x,y,th, x,y,th, …] (м, рад)
 *     edges: [{i,j,x,y,th,kind,inliers}]  kind: 'odom' | 'loop' (бирюзовое) | 'false' (красное)
 *     match: {i, j, inliers, rms, ok, from, to} — последняя попытка (from/to — поза до и после совмещения)
 *     iter, chi2 (энергия «пружин»), chi2Log — по итерациям
 *     errOdom, errNow — ошибка текущей позы, м; errLog — ошибка на каждом узле в момент проезда
 *   error(which) → {mean, max, last} м; blur(which) → средний промах точек мимо стен, м;
 *   cloud(which, out, stride=2) → число точек; out — Float32Array [x,y,…], which: 'truth'|'odom'|'est'
 *     (хватит 2·N·180 при stride=2).
 * createPoseGraph(poses, edges) → { iterate(alpha) → chi2, chi2() } — сам решатель.
 * matchScans(ref, cur, guess) → {x,y,th,inliers,rms}; scanSignature, compareSignatures — поиск похожего места.
 * Узнавание честное: место ищется по форме скана, истинная поза алгоритму не передаётся.
 */
import { makeRng, wrap, compose, between } from './ruins.js';
import { scan } from './lidar.js';
import { makeDrive, wheelPath } from './odometry.js';
export const SIMPLIFIED = '2D-модель; реальные системы 3D и используют инерциальные датчики. Ложное ребро выбрано нарочно: самое похожее чужое место, проверка совпадения отключена.';

/* ---------- граф поз: разреженный Гаусс — Ньютон (профильный Холецкий) ---------- */
export function createPoseGraph(P, edges) {
  const n = P.length / 3, m = n * 3, adj = Array.from({ length: n }, () => []);
  for (const e of edges) { adj[e.i].push(e.j); adj[e.j].push(e.i); }
  // порядок Катхилла — Макки: соседи по графу рядом, матрица — узкая лента
  const pos = new Int32Array(n).fill(-1), order = [0]; pos[0] = 0;
  for (let q = 0; order.length < n; q++) {
    if (q >= order.length) { const k = pos.indexOf(-1); pos[k] = order.length; order.push(k); }
    for (const v of [...adj[order[q]]].sort((a, b) => adj[a].length - adj[b].length)) if (pos[v] < 0) { pos[v] = order.length; order.push(v); }
  }
  const first = new Int32Array(m), off = new Int32Array(m); let size = 0;
  for (let v = 0; v < n; v++) {
    let f = pos[v]; for (const u of adj[v]) f = Math.min(f, pos[u]);
    for (let k = 0; k < 3; k++) first[pos[v] * 3 + k] = f * 3;
  }
  for (let r = 0; r < m; r++) { off[r] = size - first[r]; size += r - first[r] + 1; }
  const A = new Float64Array(size), b = new Float64Array(m), Ji = new Float64Array(9), Jj = new Float64Array(9), e = new Float64Array(3), W = new Float64Array(3);
  const residual = g => { // e = R_ijᵀ(R_iᵀ(t_j − t_i) − t_ij)
    const i = g.i * 3, j = g.j * 3, c = Math.cos(P[i + 2]), s = Math.sin(P[i + 2]), cz = Math.cos(g.th), sz = Math.sin(g.th);
    const dx = P[j] - P[i], dy = P[j + 1] - P[i + 1], lx = c * dx + s * dy - g.x, ly = -s * dx + c * dy - g.y;
    e[0] = cz * lx + sz * ly; e[1] = -sz * lx + cz * ly; e[2] = wrap(P[j + 2] - P[i + 2] - g.th);
    W[0] = W[1] = 1 / (g.st * g.st); W[2] = 1 / (g.sr * g.sr);
    const c2 = Math.cos(P[i + 2] + g.th), s2 = Math.sin(P[i + 2] + g.th), qx = -s * dx + c * dy, qy = -c * dx - s * dy;
    Ji.set([-c2, -s2, cz * qx + sz * qy, s2, -c2, -sz * qx + cz * qy, 0, 0, -1]);
    Jj.set([c2, s2, 0, -s2, c2, 0, 0, 0, 1]);
    return W[0] * (e[0] * e[0] + e[1] * e[1]) + W[2] * e[2] * e[2];
  };
  const addBlock = (u, v, U, V) => {
    const r0 = pos[u] * 3, c0 = pos[v] * 3;
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
      if (c0 + c > r0 + r) continue;
      let s = 0; for (let k = 0; k < 3; k++) s += U[k * 3 + r] * W[k] * V[k * 3 + c];
      A[off[r0 + r] + c0 + c] += s;
    }
  };
  const chi2 = () => { let s = 0; for (const g of edges) s += residual(g); return s; };
  return {
    chi2,
    iterate(alpha = 1) {
      A.fill(0); b.fill(0);
      for (const g of edges) {
        residual(g);
        addBlock(g.i, g.i, Ji, Ji); addBlock(g.j, g.j, Jj, Jj);
        if (pos[g.i] > pos[g.j]) addBlock(g.i, g.j, Ji, Jj); else addBlock(g.j, g.i, Jj, Ji);
        for (let r = 0; r < 3; r++) for (let k = 0; k < 3; k++) {
          b[pos[g.i] * 3 + r] -= Ji[k * 3 + r] * W[k] * e[k]; b[pos[g.j] * 3 + r] -= Jj[k * 3 + r] * W[k] * e[k];
        }
      }
      for (let k = 0; k < 3; k++) A[off[k] + k] += 1e9; // нулевой узел закреплён
      for (let r = 0; r < m; r++) {
        const fr = first[r], or = off[r];
        for (let c = fr; c <= r; c++) {
          const oc = off[c]; let s = A[or + c];
          for (let k = Math.max(fr, first[c]); k < c; k++) s -= A[or + k] * A[oc + k];
          A[or + c] = c === r ? Math.sqrt(Math.max(s, 1e-9)) : s / A[oc + c];
        }
        let s = b[r]; for (let k = fr; k < r; k++) s -= A[or + k] * b[k];
        b[r] = s / A[or + r];
      }
      for (let r = m - 1; r >= 0; r--) { b[r] /= A[off[r] + r]; for (let k = first[r]; k < r; k++) b[k] -= A[off[r] + k] * b[r]; }
      for (let v = 1; v < n; v++) for (let k = 0; k < 3; k++) P[v * 3 + k] += alpha * b[pos[v] * 3 + k];
      return chi2();
    },
  };
}

/* ---------- сканы: подпись места и совмещение ---------- */
const BINS = 72;
export function scanSignature(q) { // средняя дальность по секторам 5°, ограничена 12 м
  const s = new Float32Array(BINS);
  for (let b = 0; b < BINS; b++) { let a = 0, c = 0; for (let k = -2; k <= 2; k++) { const r = q.r[(b * 5 + k + 360) % 360]; if (r) { a += Math.min(12, r); c++; } } s[b] = c ? a / c : 12; }
  return s;
}
/** Наименьшее среднее отличие подписей по всем поворотам: {d (м), th — поворот cur относительно ref}. */
export function compareSignatures(ref, cur) {
  let best = 1e9, sh = 0;
  for (let k = 0; k < BINS; k++) {
    let s = 0; const lim = best * BINS;
    for (let b = 0; b < BINS && s < lim; b++) s += Math.abs(ref[(b + k) % BINS] - cur[b]);
    if (s < lim) { best = s / BINS; sh = k; }
  }
  return { d: best, th: wrap(sh * 5 * Math.PI / 180) };
}
/** ICP «точка — линия»: поза скана cur в системе ref. */
export function matchScans(ref, cur, guess = { x: 0, y: 0, th: 0 }, iterations = 25) {
  const p = { ...guess }, nx = new Float32Array(360), ny = new Float32Array(360), ok = new Uint8Array(360);
  for (let k = 0; k < 360; k++) {
    const a = (k + 359) % 360, b = (k + 1) % 360;
    if (!ref.r[k] || !ref.r[a] || !ref.r[b]) continue;
    const dx = ref.px[b] - ref.px[a], dy = ref.py[b] - ref.py[a], l = Math.hypot(dx, dy);
    if (l > 0.12 * ref.r[k] + 0.1) continue;
    nx[k] = -dy / l; ny[k] = dx / l; ok[k] = 1;
  }
  let inl = 0, rms = 0;
  for (let it = 0; it < iterations; it++) {
    const lim = Math.max(0.25, 1.2 * 0.85 ** it), lim2 = lim * lim, c = Math.cos(p.th), s = Math.sin(p.th);
    let a00 = 1e-6, a01 = 0, a02 = 0, a11 = 1e-6, a12 = 0, a22 = 1e-6, b0 = 0, b1 = 0, b2 = 0, total = 0, sq = 0; inl = 0;
    for (let k = 0; k < 360; k += 2) {
      if (!cur.r[k]) continue; total++;
      const rx = c * cur.px[k] - s * cur.py[k], ry = s * cur.px[k] + c * cur.py[k], x = rx + p.x, y = ry + p.y;
      let bd = lim2, j = -1;
      for (let q = 0; q < 360; q++) { const dx = ref.px[q] - x, dy = ref.py[q] - y, d = dx * dx + dy * dy; if (d < bd && ok[q]) { bd = d; j = q; } }
      if (j < 0) continue;
      const e = (x - ref.px[j]) * nx[j] + (y - ref.py[j]) * ny[j], g = rx * ny[j] - ry * nx[j];
      a00 += nx[j] * nx[j]; a01 += nx[j] * ny[j]; a02 += nx[j] * g; a11 += ny[j] * ny[j]; a12 += ny[j] * g; a22 += g * g;
      b0 -= nx[j] * e; b1 -= ny[j] * e; b2 -= g * e;
      if (Math.abs(e) < 0.08) { inl++; sq += e * e; }
    }
    rms = Math.sqrt(sq / Math.max(1, inl)); inl /= Math.max(1, total);
    const C0 = a11 * a22 - a12 * a12, C1 = a02 * a12 - a01 * a22, C2 = a01 * a12 - a02 * a11, D = a00 * C0 + a01 * C1 + a02 * C2;
    if (!(Math.abs(D) > 1e-9)) break;
    const dx = (C0 * b0 + C1 * b1 + C2 * b2) / D;
    const dy = (C1 * b0 + (a00 * a22 - a02 * a02) * b1 + (a01 * a02 - a00 * a12) * b2) / D;
    const dt = (C2 * b0 + (a01 * a02 - a00 * a12) * b1 + (a00 * a11 - a01 * a01) * b2) / D;
    p.x += dx; p.y += dy; p.th = wrap(p.th + dt);
    if (it > 12 && Math.abs(dx) + Math.abs(dy) + Math.abs(dt) < 1e-5) break;
  }
  return { ...p, inliers: inl, rms };
}

/* ---------- сама петля ---------- */
const MIN_INLIERS = 0.7, MAX_SHIFT = 1.5;
export function createLoop({ world, seed = 1, laps = 2, mode = 'recognize', when = 'end', diffPct = 0.4, slipPct = 1.5, iterations = 30, closeEvery = 3, offset = 0.25 }) {
  const perLap = Math.round(world.routeLength), N = perLap * laps + 1, sub = 10, h = world.routeLength / perLap / sub;
  const rng = makeRng(seed), eye = makeRng(seed + 104729);
  // второй круг чуть в стороне от первого: водитель не повторяет путь до сантиметра
  const at = s => world.poseAt(s, s > world.routeLength ? offset * Math.sin((s - world.routeLength) * 0.21) : 0);
  let last = at(0), graph = null, left = 0, planned = 0, snapped = false, queue = [];
  const drive = makeDrive({ diffPct, slipPct, rng, pose: last }), scans = [], sig = [];
  const get = (a, i) => ({ x: a[i * 3], y: a[i * 3 + 1], th: a[i * 3 + 2] }), put = (a, i, p) => { a[i * 3] = p.x; a[i * 3 + 1] = p.y; a[i * 3 + 2] = p.th; };
  const dist = (a, i, b = st.truth, j = i) => Math.hypot(a[i * 3] - b[j * 3], a[i * 3 + 1] - b[j * 3 + 1]);
  const st = {
    phase: 'drive', done: false, n: 0, N, perLap, spacing: h * sub, truth: new Float64Array(3 * N), odom: new Float64Array(3 * N), est: new Float64Array(3 * N),
    edges: [], match: null, iter: 0, chi2: 0, chi2Log: [], errOdom: 0, errNow: 0, errLog: [], attempts: 0,
    step() {
      if (st.phase === 'drive') driveNode(); else if (st.phase === 'match') tryMatch(); else if (st.phase === 'optimize') optimize();
      if (st.n) { st.errOdom = dist(st.odom, st.n - 1); st.errNow = dist(st.est, st.n - 1); }
      st.done = st.phase === 'done';
      return st;
    },
    run() { while (!st.done) st.step(); return st; },
    recognize() { queue = candidates('loop'); st.phase = queue.length ? 'match' : st.phase; st.done = st.phase === 'done'; return st; },
    injectFalse() { queue = candidates('false'); st.phase = queue.length ? 'match' : st.phase; st.done = st.phase === 'done'; return st; },
    error(which = 'est') { let a = 0, m = 0, e = 0; for (let i = 0; i < st.n; i++) { e = dist(st[which], i); a += e; m = Math.max(m, e); } return { mean: a / Math.max(1, st.n), max: m, last: e }; },
    blur(which = 'est') {
      let a = 0, m = 0; const P = st[which];
      for (let i = 0; i < st.n; i++) { const c = Math.cos(P[i * 3 + 2]), s = Math.sin(P[i * 3 + 2]), q = scans[i]; for (let k = i % 9; k < 360; k += 9) if (q.r[k]) { a += world.distanceExact(P[i * 3] + c * q.px[k] - s * q.py[k], P[i * 3 + 1] + s * q.px[k] + c * q.py[k]); m++; } }
      return m ? a / m : 0;
    },
    cloud(which, out, stride = 2) {
      let o = 0; const P = st[which];
      for (let i = 0; i < st.n; i++) { const c = Math.cos(P[i * 3 + 2]), s = Math.sin(P[i * 3 + 2]), q = scans[i]; for (let k = 0; k < 360; k += stride) if (q.r[k]) { out[o++] = P[i * 3] + c * q.px[k] - s * q.py[k]; out[o++] = P[i * 3 + 1] + s * q.px[k] + c * q.py[k]; } }
      return o / 2;
    },
    scans,
  };
  function driveNode() {
    const i = st.n;
    if (i) for (let k = 1; k <= sub; k++) { const t = at(((i - 1) * sub + k) * h); drive.move(...wheelPath(last, t)); last = t; }
    put(st.truth, i, last); put(st.odom, i, drive.pose);
    if (i) {
      const d = between(get(st.odom, i - 1), drive.pose);
      st.edges.push({ i: i - 1, j: i, ...d, st: 0.03, sr: 0.02, kind: 'odom' });
      put(st.est, i, compose(get(st.est, i - 1), d));
    } else put(st.est, 0, last);
    const q = scan(world, last, eye); scans.push(q); sig.push(scanSignature(q));
    st.n++; st.errLog.push(dist(st.est, i));
    if (mode === 'recognize' && when === 'online' && i >= perLap && (i - perLap) % closeEvery === 0) { queue = [{ i, kind: 'loop' }]; st.phase = 'match'; return; }
    if (st.n >= N) {
      queue = mode === 'none' || (mode === 'recognize' && when === 'online') ? [] : candidates(mode === 'false' ? 'false' : 'loop');
      st.phase = queue.length ? 'match' : 'done';
    }
  }
  function candidates(kind) {
    if (st.n <= perLap) return [];
    if (kind === 'false') return [{ i: Math.min(st.n - 1, perLap + Math.round(perLap * 0.45)), kind }];
    const out = []; for (let i = perLap; i < st.n; i += closeEvery) if (!st.edges.some(e => e.kind === 'loop' && e.j === i)) out.push({ i, kind });
    return out;
  }
  function tryMatch() {
    const { i, kind } = queue.shift(), fake = kind === 'false'; let b = null;
    for (let j = 0; j <= i - perLap * 0.6; j++) {
      if (fake && dist(st.truth, i, st.truth, j) < 8) continue; // только здесь смотрим в истину: нужно заведомо чужое место
      const c = compareSignatures(sig[j], sig[i]); if (!b || c.d < b.d) b = { ...c, j };
    }
    const m = matchScans(scans[b.j], scans[i], { x: 0, y: 0, th: b.th });
    const ok = fake || (m.inliers >= MIN_INLIERS && Math.hypot(m.x, m.y) < MAX_SHIFT);
    st.attempts++;
    st.match = { i, j: b.j, inliers: m.inliers, rms: m.rms, ok, kind, from: get(st.est, i), to: compose(get(st.est, b.j), m) };
    if (ok) { st.edges.push({ i: b.j, j: i, x: m.x, y: m.y, th: m.th, st: 0.03, sr: 0.01, kind, inliers: m.inliers }); graph = null; }
    if (queue.length) return;
    if (!st.edges.some(e => e.kind !== 'odom')) { st.phase = st.n < N ? 'drive' : 'done'; return; }
    if (!ok && when === 'online' && st.n < N) { st.phase = 'drive'; return; }
    planned = left = when === 'online' && snapped ? 4 : iterations; snapped = true; st.iter = 0; st.chi2Log = []; st.phase = 'optimize';
  }
  function optimize() {
    graph ??= createPoseGraph(st.est.subarray(0, 3 * st.n), st.edges);
    if (!st.iter) st.chi2Log.push(graph.chi2());
    // шаг укорочен, чтобы распрямление «пружин» было видно; последние итерации полные
    st.chi2 = graph.iterate(left > 5 ? 0.25 : 1); st.chi2Log.push(st.chi2); st.iter++;
    if (--left <= 0) { graph = null; st.phase = st.n < N ? 'drive' : 'done'; }
  }
  return st;
}
