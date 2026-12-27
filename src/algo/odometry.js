/**
 * odometry.js — одометрия робота с двумя ведущими колёсами.
 * Колёса Ø0,2 м, база 0,5 м, энкодер 1024 имп/об. Робот едет точно по маршруту (это истина),
 * а свой путь считает только по импульсам энкодеров, полагая оба колеса ровно Ø0,2 м.
 *
 * makeDrive({diffPct=0, slipPct=0, rng, pose}) → { pose, ticksL, ticksR, move(dL, dR) }
 *   dL, dR — истинный путь колёс по земле, м. diffPct 0–2: правое колесо больше левого на столько %.
 *   slipPct 0–5: σ проскальзывания каждого колеса, % (новое случайное значение каждые 0,1 м).
 * createOdometry({world, seed=1, diffPct=1, slipPct=2, laps=1, scanEvery=1, offset=0})
 *   step() — 0,1 м пути (при скорости 1 м/с это 0,1 с).
 *   Состояние: n; truthX/Y/Th, odomX/Y/Th [n]; s, total (м); ticksL, ticksR; err (м), errTh (рад);
 *   cloudX, cloudY, cloudN — облако лидара, поставленное по ОДОМЕТРИЧЕСКОЙ позе; blur() — средний
 *   промах точек облака мимо настоящих стен, м; done.
 */
import { makeRng, wrap } from './ruins.js';
import { scan } from './lidar.js';
export const SIMPLIFIED = 'Робот едет ровно по маршруту; проскальзывание — случайное число на каждые 10 см пути.';
export const WHEEL_D = 0.2, BASE = 0.5, TICKS = 1024, DS = 0.1;
export const MM_PER_TICK = Math.PI * WHEEL_D / TICKS * 1000;

export function makeDrive({ diffPct = 0, slipPct = 0, rng, pose = { x: 0, y: 0, th: 0 } }) {
  const DR = WHEEL_D * (1 + diffPct / 200), DL = WHEEL_D * (1 - diffPct / 200), perTick = Math.PI * WHEEL_D / TICKS;
  let turnsL = 0, turnsR = 0, left = 0, kL = 1, kR = 1;
  const d = {
    pose: { ...pose }, ticksL: 0, ticksR: 0,
    move(dL, dR) {
      if (left <= 1e-9) { kL = 1 + slipPct / 100 * rng.n(); kR = 1 + slipPct / 100 * rng.n(); left = DS; }
      left -= Math.abs(dL + dR) / 2;
      turnsL += dL * kL / (Math.PI * DL); turnsR += dR * kR / (Math.PI * DR);
      const tl = Math.floor(turnsL * TICKS), tr = Math.floor(turnsR * TICKS);
      const l = (tl - d.ticksL) * perTick, r = (tr - d.ticksR) * perTick, ds = (l + r) / 2, dth = (r - l) / BASE;
      d.ticksL = tl; d.ticksR = tr;
      const p = d.pose, mid = p.th + dth / 2;
      p.x += ds * Math.cos(mid); p.y += ds * Math.sin(mid); p.th = wrap(p.th + dth);
      return d;
    },
  };
  return d;
}
/** Путь левого и правого колеса между двумя близкими позами. */
export function wheelPath(a, b) {
  const dth = wrap(b.th - a.th), mid = a.th + dth / 2, ds = (b.x - a.x) * Math.cos(mid) + (b.y - a.y) * Math.sin(mid);
  return [ds - dth * BASE / 2, ds + dth * BASE / 2];
}

export function createOdometry({ world, seed = 1, diffPct = 1, slipPct = 2, laps = 1, scanEvery = 1, offset = 0 }) {
  const total = world.routeLength * laps, N = Math.round(total / DS) + 1, h = total / (N - 1);
  const every = scanEvery > 0 ? Math.max(1, Math.round(scanEvery / DS)) : 0;
  const rng = makeRng(seed), eye = makeRng(seed + 7919), f = () => new Float32Array(N);
  let true0 = world.poseAt(0, offset);
  const drive = makeDrive({ diffPct, slipPct, rng, pose: true0 });
  const cap = every ? (Math.floor((N - 1) / every) + 1) * 180 : 0;
  const st = {
    n: 0, truthX: f(), truthY: f(), truthTh: f(), odomX: f(), odomY: f(), odomTh: f(), s: 0, total, ticksL: 0, ticksR: 0,
    err: 0, errTh: 0, cloudX: new Float32Array(cap), cloudY: new Float32Array(cap), cloudN: 0, done: false,
    step() {
      if (st.done) return st;
      const i = st.n;
      st.s = i * h;
      const t = world.poseAt(st.s, offset);
      if (i) drive.move(...wheelPath(true0, t));
      true0 = t;
      const o = drive.pose;
      st.truthX[i] = t.x; st.truthY[i] = t.y; st.truthTh[i] = t.th;
      st.odomX[i] = o.x; st.odomY[i] = o.y; st.odomTh[i] = o.th;
      st.ticksL = drive.ticksL; st.ticksR = drive.ticksR;
      st.err = Math.hypot(o.x - t.x, o.y - t.y); st.errTh = Math.abs(wrap(o.th - t.th));
      if (every && i % every === 0) {
        const q = scan(world, t, eye), c = Math.cos(o.th), s = Math.sin(o.th);
        for (let k = 0; k < 360; k += 2) if (q.r[k]) {
          st.cloudX[st.cloudN] = o.x + c * q.px[k] - s * q.py[k];
          st.cloudY[st.cloudN++] = o.y + s * q.px[k] + c * q.py[k];
        }
      }
      st.done = ++st.n >= N;
      return st;
    },
    run() { while (!st.done) st.step(); return st; },
    blur() { let a = 0, m = 0; for (let k = 0; k < st.cloudN; k += 7, m++) a += world.distanceExact(st.cloudX[k], st.cloudY[k]); return m ? a / m : 0; },
  };
  return st;
}
