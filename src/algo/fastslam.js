/**
 * fastslam.js — FastSLAM 1.0: фильтр частиц, где у каждой частицы свой путь и своя карта
 * (10 маленьких фильтров Калмана 2×2). Данные — та же поездка, что у EKF (makeLandmarkRun).
 *
 * createFastSlam({run} | {world, seed, laps, range}, particles=100 (20–300), pfSeed=seed)
 *   step() — 0,5 м пути: у каждой частицы своё случайное движение, вес по замерам, при neff < N/2 — передискретизация.
 *   Состояние: k, K; N; x, y, th, w [N]; best — номер самой тяжёлой частицы; pose — взвешенное среднее;
 *     lm: Float64Array N×10×5 [x, y, Pxx, Pxy, Pyy], seen: Uint8Array N×10;
 *     neff — эффективное число частиц; resampled — была ли передискретизация на этом шаге, resamples — всего;
 *     alive — сколько РАЗНЫХ частиц, живших 20 м назад, ещё имеют потомков: мера разнообразия;
 *     err, meanErr — ошибка позы сейчас и средняя по пути, м; mapErr — промах карты лучшей частицы, м; done.
 *   path(i, out) → число точек [x,y,…] пути частицы i с самого старта (общие предки видны как общий хвост).
 *   landmarkEllipse(i, id) → [x, y, a, b, угол] 95 %.
 */
import { makeRng, wrap } from './ruins.js';
import { makeLandmarkRun, ellipse, SR, SB, S_D, S_TH } from './ekf.js';
export const SIMPLIFIED = 'Робот всегда знает, какой ориентир видит; величина шума одометрии ему известна точно.';
const AGO = 40;

export function createFastSlam({ run, particles = 100, pfSeed, ...opt }) {
  const R = run ?? makeLandmarkRun(opt), N = particles, L = R.landmarks.length, rng = makeRng((pfSeed ?? opt.seed ?? 1) + 50021), f = () => new Float64Array(N);
  let lm2 = new Float64Array(N * L * 5), seen2 = new Uint8Array(N * L), x2 = f(), y2 = f(), t2 = f();
  const lw = f(), hist = [], idx = new Int16Array(N), mark = new Uint8Array(N); let errSum = 0;
  const st = {
    k: 0, K: R.K, trip: R, N, x: f().fill(R.start.x), y: f().fill(R.start.y), th: f().fill(R.start.th), w: f().fill(1 / N), best: 0, pose: { ...R.start }, truth: { ...R.start },
    lm: new Float64Array(N * L * 5), seen: new Uint8Array(N * L), neff: N, resampled: false, resamples: 0, alive: N, err: 0, meanErr: 0, mapErr: 0, done: false,
    step() {
      if (st.done) return st;
      const k = st.k, { d, dth } = R.u[k];
      if (k) for (let i = 0; i < N; i++) {
        const a = dth + S_TH * rng.n(), b = d + S_D * rng.n(), m = st.th[i] + a / 2;
        st.x[i] += b * Math.cos(m); st.y[i] += b * Math.sin(m); st.th[i] = wrap(st.th[i] + a);
      }
      let top = -Infinity;
      for (let i = 0; i < N; i++) { lw[i] = Math.log(st.w[i] + 1e-300); for (const z of R.z[k]) lw[i] += observe(i, z); if (lw[i] > top) { top = lw[i]; st.best = i; } }
      let sum = 0, sq = 0; for (let i = 0; i < N; i++) sum += st.w[i] = Math.exp(lw[i] - top);
      let x = 0, y = 0, c = 0, s = 0;
      for (let i = 0; i < N; i++) { const w = st.w[i] /= sum; sq += w * w; x += w * st.x[i]; y += w * st.y[i]; c += w * Math.cos(st.th[i]); s += w * Math.sin(st.th[i]); }
      st.pose = { x, y, th: Math.atan2(s, c) }; st.neff = 1 / sq;
      st.truth = { x: R.truth[3 * k], y: R.truth[3 * k + 1], th: R.truth[3 * k + 2] };
      st.err = Math.hypot(x - st.truth.x, y - st.truth.y); errSum += st.err; st.meanErr = errSum / (k + 1);
      let e = 0, m = 0; for (let j = 0; j < L; j++) { const o = (st.best * L + j) * 5; if (st.seen[st.best * L + j]) { e += Math.hypot(st.lm[o] - R.landmarks[j].x, st.lm[o + 1] - R.landmarks[j].y); m++; } }
      st.mapErr = m ? e / m : 0;
      const h = { x: Float32Array.from(st.x), y: Float32Array.from(st.y), up: null }; // up[i] — от какой частицы этого шага произошла i-я после отсева
      hist.push(h); st.resampled = st.neff < N / 2; if (st.resampled) resample(h);
      let now = 0; idx.forEach((_, i) => { idx[i] = i; }); mark.fill(0);
      for (let q = k; q >= Math.max(0, k - AGO); q--) if (hist[q].up) for (let i = 0; i < N; i++) idx[i] = hist[q].up[idx[i]];
      for (let i = 0; i < N; i++) if (!mark[idx[i]]) { mark[idx[i]] = 1; now++; } st.alive = now;
      st.done = ++st.k >= R.K;
      return st;
    },
    run() { while (!st.done) st.step(); return st; },
    path(i, out) { for (let q = hist.length - 1; q >= 0; q--) { if (hist[q].up) i = hist[q].up[i]; out[2 * q] = hist[q].x[i]; out[2 * q + 1] = hist[q].y[i]; } return hist.length; },
    landmarkEllipse(i, id) { const o = (i * L + id) * 5, l = st.lm; return [l[o], l[o + 1], ...ellipse(l[o + 2], l[o + 3], l[o + 4])]; },
  };
  function observe(i, { id, r, b }) { // обновляет ориентир частицы и возвращает логарифм правдоподобия
    const s = i * L + id, o = s * 5, l = st.lm;
    if (!st.seen[s]) {
      const a = st.th[i] + b, c = Math.cos(a), q = Math.sin(a), u = SR * SR, v = r * r * SB * SB; st.seen[s] = 1;
      l[o] = st.x[i] + r * c; l[o + 1] = st.y[i] + r * q; l[o + 2] = c * c * u + q * q * v; l[o + 3] = c * q * (u - v); l[o + 4] = q * q * u + c * c * v;
      return 0;
    }
    const dx = l[o] - st.x[i], dy = l[o + 1] - st.y[i], q = dx * dx + dy * dy, d = Math.sqrt(q), a = dx / d, e = dy / d, g = -dy / q, h = dx / q;
    const A = l[o + 2], B = l[o + 3], C = l[o + 4], p00 = A * a + B * e, p10 = B * a + C * e, p01 = A * g + B * h, p11 = B * g + C * h;
    const s00 = a * p00 + e * p10 + SR * SR, s01 = a * p01 + e * p11, s11 = g * p01 + h * p11 + SB * SB, D = s00 * s11 - s01 * s01;
    const v0 = r - d, v1 = wrap(b - Math.atan2(dy, dx) + st.th[i]);
    const k00 = (p00 * s11 - p01 * s01) / D, k01 = (p01 * s00 - p00 * s01) / D, k10 = (p10 * s11 - p11 * s01) / D, k11 = (p11 * s00 - p10 * s01) / D;
    l[o] += k00 * v0 + k01 * v1; l[o + 1] += k10 * v0 + k11 * v1;
    l[o + 2] = A - k00 * p00 - k01 * p01; l[o + 3] = B - k00 * p10 - k01 * p11; l[o + 4] = C - k10 * p10 - k11 * p11;
    return -0.5 * ((v0 * v0 * s11 - 2 * v0 * v1 * s01 + v1 * v1 * s00) / D + Math.log(D));
  }
  function resample(h) {
    const u = rng.u() / N, up = h.up = new Int16Array(N); let c = st.w[0], j = 0, best = 0;
    for (let i = 0; i < N; i++) {
      while (u + i / N > c && j < N - 1) c += st.w[++j];
      up[i] = j; if (j === st.best) best = i; x2[i] = st.x[j]; y2[i] = st.y[j]; t2[i] = st.th[j];
      lm2.set(st.lm.subarray(j * L * 5, (j + 1) * L * 5), i * L * 5); seen2.set(st.seen.subarray(j * L, (j + 1) * L), i * L);
    }
    [st.x, x2] = [x2, st.x]; [st.y, y2] = [y2, st.y]; [st.th, t2] = [t2, st.th]; [st.lm, lm2] = [lm2, st.lm]; [st.seen, seen2] = [seen2, st.seen];
    st.w.fill(1 / N); st.best = best; st.resamples++;
  }
  return st;
}
