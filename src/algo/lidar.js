/**
 * lidar.js — круговой лидар: 360 лучей через 1°, 10 Гц, 20 м, σ = 2 см.
 *
 * createLidar({world, pose:{x,y,th}, seed=1, smoke=[], raysPerStep=6, range=20, sigma=0.02})
 *   → { r, status, px, py, beams, i, done, step(), run(), setPose(p), counts() }
 *   r[k]      — измеренная дальность, м (0 — ответа нет)
 *   status[k] — ECHO.none | wall | glass | rubber | smoke
 *   glassD[k] — расстояние до стекла, сквозь которое прошёл луч (0 — стекла не было)
 *   px, py    — точки в системе робота, м;  i — сколько лучей уже послано
 * smoke: [{x,y,r,k}] — клубы дыма: центр, радиус (м), плотность k (1/м, по умолчанию 0.5).
 * scan(world, pose, rng, opts) → {r,status,glassD,px,py} — весь оборот сразу.
 * pulse(d) → {tNs, d} — время импульса туда-обратно и дальность, пересчитанная из него.
 */
import { MAT, makeRng } from './ruins.js';
export const SIMPLIFIED = 'За один оборот робот считается неподвижным; стекло пропускает луч всегда, чёрная резина не отвечает никогда.';
export const ECHO = { none: 0, wall: 1, glass: 2, rubber: 3, smoke: 4 };
export const RAYS = 360, HZ = 10, RANGE = 20, SIGMA = 0.02, C = 299792458;

export function pulse(d) { const tNs = 2 * d / C * 1e9; return { tNs, d: C * tNs * 1e-9 / 2 }; }

function ray(world, pose, k, rng, o, out) {
  const a = pose.th + k * Math.PI / 180, dx = Math.cos(a), dy = Math.sin(a);
  const first = world.castD(pose.x, pose.y, a, o.range, 0);
  const throughGlass = first >= 0 && world.walls[world.lastHit].mat === 'glass';
  out.glassD[k] = throughGlass ? first : 0;
  let d = throughGlass ? world.castD(pose.x, pose.y, a, o.range, MAT.glass) : first;
  let st = d < 0 ? ECHO.none : world.walls[world.lastHit].mat === 'rubber' ? ECHO.rubber : throughGlass ? ECHO.glass : ECHO.wall;
  const wallD = d < 0 ? o.range : d;
  for (const s of o.smoke) { // вероятность отражения растёт с толщиной дыма: p = 1 − e^(−kL)
    const mx = s.x - pose.x, my = s.y - pose.y, b = mx * dx + my * dy, h = s.r * s.r - (mx * mx + my * my - b * b);
    if (h <= 0) continue;
    const t0 = Math.max(0.05, b - Math.sqrt(h)), t1 = Math.min(wallD, b + Math.sqrt(h));
    if (t1 <= t0) continue;
    const hit = t0 - Math.log(1 - rng.u()) / (s.k ?? 0.5);
    if (hit < t1 && (st !== ECHO.smoke || hit < d)) { d = hit; st = ECHO.smoke; }
  }
  const noise = o.sigma * rng.n(), ok = st !== ECHO.none && st !== ECHO.rubber;
  const r = ok ? Math.max(0.01, d + noise) : 0, l = k * Math.PI / 180;
  out.r[k] = r; out.status[k] = st; out.px[k] = r * Math.cos(l); out.py[k] = r * Math.sin(l);
}
const blank = () => ({ r: new Float32Array(RAYS), status: new Uint8Array(RAYS), glassD: new Float32Array(RAYS), px: new Float32Array(RAYS), py: new Float32Array(RAYS) });
const opts = ({ range = RANGE, sigma = SIGMA, smoke = [] } = {}) => ({ range, sigma, smoke });

export function scan(world, pose, rng, options) {
  const out = blank(), o = opts(options);
  for (let k = 0; k < RAYS; k++) ray(world, pose, k, rng, o, out);
  return out;
}

export function createLidar({ world, pose, seed = 1, raysPerStep = 6, ...rest }) {
  const rng = makeRng(seed), o = opts(rest), st = blank();
  Object.assign(st, {
    beams: RAYS, i: 0, done: false, pose: { ...pose },
    step() {
      if (st.done) return st;
      const end = Math.min(RAYS, st.i + raysPerStep);
      while (st.i < end) ray(world, st.pose, st.i++, rng, o, st);
      st.done = st.i >= RAYS;
      return st;
    },
    run() { while (!st.done) st.step(); return st; },
    /** Новый оборот из новой позы. */
    setPose(p) { st.pose = { ...p }; st.i = 0; st.done = false; st.r.fill(0); st.status.fill(0); st.glassD.fill(0); st.px.fill(0); st.py.fill(0); return st; },
    counts() { const c = { none: 0, wall: 0, glass: 0, rubber: 0, smoke: 0 }, names = Object.keys(ECHO); for (let k = 0; k < st.i; k++) c[names[st.status[k]]]++; return c; },
  });
  return st;
}
