/**
 * mcl.js — «Где я?»: локализация по ГОТОВОЙ карте фильтром частиц.
 * Робота «уронили» в неизвестную точку руин; 200 частиц рассыпаны по всей карте и по всем направлениям.
 *
 * createMcl({world, seed=1, particles=200, maxScans=10, move=1})
 *   step() — одна фаза: 'move' (робот и частицы проехали 1 м) → 'scan' (лидар; каждая частица
 *            сравнивает скан с картой и получает вес) → 'resample' (слабые отсеяны, сильные размножены).
 *            Первый скан — без движения. Фаза 'scan' занимает несколько шагов (по 60 частиц).
 *   Состояние: phase (какая фаза следующая), scans — сколько сканов сделано,
 *     x, y, th, w [particles] — частицы (м, рад, вес, сумма 1); truth {x,y,th} — где робот на самом деле;
 *     mean {x,y,th} — оценка (центр самого тяжёлого скопления); share — доля частиц ближе 0,5 м к mean;
 *     spread — разброс частиц, м; err — промах оценки, м; scan — последний скан лидара;
 *     converged — share ≥ 0,9; convergedAt — номер скана (0 — ещё нет); done; stopOnConverge=true.
 */
import { makeRng, wrap, compose } from './ruins.js';
import { scan as lidarScan } from './lidar.js';
export const SIMPLIFIED = 'Новая частица подбирает направление и точку рядом по скану (24 + 8 примерок), на первых сканах часть частиц бросают заново: наугад 200 частиц на весь квартал не хватило бы.';
const BEAMS = 24, HEADINGS = 24, SIG = 0.25, CAP = 1.0;
const TRUST = [3, 4, 5, 6], FRESH = 0.7; // сколько независимых замеров «весит» скан (по номеру); наибольшая доля новых частиц

export function createMcl({ world, seed = 1, particles = 200, maxScans = 10, move = 1, stopOnConverge = true }) {
  const rng = makeRng(seed), N = particles, f = () => new Float32Array(N), B = world.bounds;
  let s0 = rng.u() * world.routeLength, x2 = f(), y2 = f(), t2 = f(), fresh = new Uint8Array(N).fill(1), part = 0;
  const lw = new Float64Array(N);
  const st = {
    phase: 'scan', scans: 0, x: f(), y: f(), th: f(), w: f().fill(1 / N), truth: world.poseAt(s0), mean: { x: 0, y: 0, th: 0 },
    share: 0, spread: 0, err: 0, scan: null, converged: false, convergedAt: 0, done: false,
    step() {
      if (st.done) return st;
      if (st.phase === 'move') moveAll(); else if (st.phase === 'scan') weigh(); else resample();
      estimate();
      return st;
    },
    run() { while (!st.done) st.step(); return st; },
  };
  const scatter = i => { do { st.x[i] = B.x0 + 3 + rng.u() * (B.x1 - B.x0 - 6); st.y[i] = B.y0 + 3 + rng.u() * (B.y1 - B.y0 - 6); } while (world.distance(st.x[i], st.y[i]) < 0.3); st.th[i] = (rng.u() * 2 - 1) * Math.PI; };
  for (let i = 0; i < N; i++) scatter(i);
  const cost = (x, y, th) => { // насколько точки скана промахиваются мимо стен карты
    const q = st.scan, c = Math.cos(th), s = Math.sin(th); let e = 0, m = 0;
    for (let k = 0; k < 360; k += 360 / BEAMS) if (q.r[k]) { const d = Math.min(CAP, world.distance(x + c * q.px[k] - s * q.py[k], y + s * q.px[k] + c * q.py[k])); e += d * d; m++; }
    return m ? e / m : CAP * CAP;
  };
  function moveAll() {
    const before = st.truth; s0 += move; st.truth = world.poseAt(s0);
    const c = Math.cos(before.th), s = Math.sin(before.th), dx = st.truth.x - before.x, dy = st.truth.y - before.y;
    const d = { x: c * dx + s * dy, y: -s * dx + c * dy, th: wrap(st.truth.th - before.th) };
    for (let i = 0; i < N; i++) {
      const p = compose({ x: st.x[i], y: st.y[i], th: st.th[i] }, { x: d.x + 0.05 * rng.n(), y: d.y + 0.03 * rng.n(), th: d.th + 0.03 * rng.n() });
      st.x[i] = p.x; st.y[i] = p.y; st.th[i] = p.th;
    }
    st.phase = 'scan';
  }
  function weigh() {
    if (!part) { st.scan = lidarScan(world, st.truth, rng); st.scans++; }
    // вес смягчён: лучи не независимы, и сначала скану верят осторожно, чтобы не отсеять верную догадку
    const k = TRUST[Math.min(3, st.scans - 1)] / (2 * SIG * SIG); const end = Math.min(N, part + 60);
    for (let i = part; i < end; i++) {
      if (fresh[i]) {
        const g = new Float32Array(HEADINGS), t0 = st.th[i]; let sum = 0;
        for (let h = 0; h < HEADINGS; h++) sum += g[h] = Math.exp(-k * cost(st.x[i], st.y[i], t0 + h * 2 * Math.PI / HEADINGS));
        let u = rng.u() * sum, h = 0; while (h < HEADINGS - 1 && (u -= g[h]) > 0) h++;
        st.th[i] = wrap(t0 + h * 2 * Math.PI / HEADINGS); fresh[i] = 0;
        let e = cost(st.x[i], st.y[i], st.th[i]);
        for (let q = 0; q < 8; q++) { // новичок делает 8 примерок рядом и остаётся там, где скан лучше лёг на карту
          const x = st.x[i] + 0.35 * rng.n(), y = st.y[i] + 0.35 * rng.n(), t = st.th[i] + 0.1 * rng.n(), v = cost(x, y, t);
          if (v < e) { e = v; st.x[i] = x; st.y[i] = y; st.th[i] = wrap(t); }
        }
        lw[i] = Math.log(st.w[i] + 1e-30) - k * e;
      } else lw[i] = Math.log(st.w[i] + 1e-30) - k * cost(st.x[i], st.y[i], st.th[i]);
    }
    part = end < N ? end : 0; if (part) return; // за один шаг — 60 частиц, чтобы кадр не дёргался
    let best = -1e9, sum = 0; for (let i = 0; i < N; i++) best = Math.max(best, lw[i]);
    for (let i = 0; i < N; i++) sum += st.w[i] = Math.exp(lw[i] - best);
    for (let i = 0; i < N; i++) st.w[i] /= sum;
    st.phase = 'resample';
  }
  function resample() {
    // чем больше веса уже собралось в одном месте, тем меньше новых догадок бросаем (первые два скана — всегда)
    let near = 0; for (let i = 0; i < N; i++) if ((st.x[i] - st.mean.x) ** 2 + (st.y[i] - st.mean.y) ** 2 < 0.25) near += st.w[i];
    const lost = st.scans < 3 ? 1 : near > 0.85 ? 0 : 1 - near, keep = N - Math.round(N * FRESH * lost); let c = st.w[0], j = 0; const u0 = rng.u() / keep;
    const jit = Math.max(0.05, 0.4 / st.scans); // сначала копии разлетаются шире, потом плотнее
    for (let i = 0; i < keep; i++) {
      while (u0 + i / keep > c && j < N - 1) c += st.w[++j];
      x2[i] = st.x[j] + jit * rng.n(); y2[i] = st.y[j] + jit * rng.n(); t2[i] = wrap(st.th[j] + 0.3 * jit * rng.n());
    }
    [st.x, x2] = [x2, st.x]; [st.y, y2] = [y2, st.y]; [st.th, t2] = [t2, st.th]; st.w.fill(1 / N);
    for (let i = keep; i < N; i++) { scatter(i); fresh[i] = 1; }
    st.phase = 'move';
    estimate();
    if (st.share >= 0.9 && !st.converged) { st.converged = true; st.convergedAt = st.scans; }
    st.done = (st.converged && stopOnConverge) || st.scans >= maxScans;
  }
  function estimate() {
    let bi = 0, bm = -1;
    for (let i = 0; i < N; i++) { let m = 0; for (let j = 0; j < N; j++) { const dx = st.x[i] - st.x[j], dy = st.y[i] - st.y[j]; if (dx * dx + dy * dy < 0.25) m += st.w[j]; } if (m > bm) { bm = m; bi = i; } }
    let x = 0, y = 0, c = 0, s = 0;
    for (let j = 0; j < N; j++) if (Math.hypot(st.x[bi] - st.x[j], st.y[bi] - st.y[j]) < 0.5) { x += st.w[j] * st.x[j]; y += st.w[j] * st.y[j]; c += st.w[j] * Math.cos(st.th[j]); s += st.w[j] * Math.sin(st.th[j]); }
    st.mean = { x: x / bm, y: y / bm, th: Math.atan2(s, c) };
    let n = 0, v = 0; for (let j = 0; j < N; j++) { const d = (st.x[j] - st.mean.x) ** 2 + (st.y[j] - st.mean.y) ** 2; if (d < 0.25) n++; v += d; }
    st.share = n / N; st.spread = Math.sqrt(v / N); st.err = Math.hypot(st.mean.x - st.truth.x, st.mean.y - st.truth.y);
  }
  estimate();
  return st;
}
