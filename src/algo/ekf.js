/**
 * ekf.js — EKF-SLAM (расширенный фильтр Калмана): 10 ориентиров, измерение «дальность — пеленг».
 * σr = 0,1 м, σβ = 2°, видимость 7 м, шаг пути 0,5 м.
 *
 * makeLandmarkRun({world, seed=1, laps=2, range=7}) — поездка, ОДНА И ТА ЖЕ для EKF и FastSLAM:
 *   { K, truth: Float64Array [x,y,th…], u: [{d,dth}] (одометрия с шумом), z: [[{id,r,b}…]…], landmarks, start }
 * createEkf({run} | {world, seed, laps, range}) → step() — 0,5 м пути: предсказание + все замеры.
 *   Состояние: k, K; trip — поездка; pose {x,y,th}; truth {x,y,th}; pathX, pathY [k]; odomX, odomY [k];
 *     mu, P (23 и 23×23 — робот x,y,th и 10 ориентиров x,y); seen[10]; visible: [id…] — видны сейчас;
 *     ellipses: Float64Array 11×5 [x, y, a, b, угол] — эллипсы 95 %: 0 — робот, 1…10 — ориентиры (a = 0 — ещё не виден);
 *     areas [11] — площади эллипсов, м²; err — ошибка позы, м; errOdom; mapErr — средний промах ориентиров, м;
 *     loop — null или {k, id, before, after} — повторная встреча: площади всех эллипсов до и после; done.
 */
import { makeRng, wrap } from './ruins.js';
export const SIMPLIFIED = 'Робот всегда знает, какой ориентир видит, и видит его сквозь стены; одометрия здесь — только случайная ошибка.';
export const SR = 0.1, SB = 2 * Math.PI / 180, STEP = 0.5, S_D = 0.03, S_TH = 0.02, CHI95 = 5.991;

export function makeLandmarkRun({ world, seed = 1, laps = 2, range = 7 }) {
  const rng = makeRng(seed), per = Math.round(world.routeLength / STEP), K = per * laps + 1, h = world.routeLength / per;
  const truth = new Float64Array(3 * K), u = [], z = [];
  for (let k = 0; k < K; k++) {
    const p = world.poseAt(k * h); truth.set([p.x, p.y, p.th], 3 * k);
    if (k) {
      const q = 3 * (k - 1), dth = wrap(p.th - truth[q + 2]), m = truth[q + 2] + dth / 2;
      u.push({ d: (p.x - truth[q]) * Math.cos(m) + (p.y - truth[q + 1]) * Math.sin(m) + S_D * rng.n(), dth: dth + S_TH * rng.n() });
    } else u.push({ d: 0, dth: 0 });
    const seen = [];
    if (k) world.landmarks.forEach((l, id) => { const r = Math.hypot(l.x - p.x, l.y - p.y); if (r < range) seen.push({ id, r: r + SR * rng.n(), b: wrap(Math.atan2(l.y - p.y, l.x - p.x) - p.th + SB * rng.n()) }); });
    z.push(seen);
  }
  return { K, perLap: per, truth, u, z, landmarks: world.landmarks, start: world.poseAt(0) };
}

export function ellipse(a, b, c) { // ковариация [[a,b],[b,c]] → [полуось, полуось, угол] для 95 %
  const m = (a + c) / 2, d = Math.hypot((a - c) / 2, b);
  return [Math.sqrt(CHI95 * Math.max(0, m + d)), Math.sqrt(CHI95 * Math.max(0, m - d)), 0.5 * Math.atan2(2 * b, a - c)];
}

export function createEkf({ run, ...opt }) {
  const R = run ?? makeLandmarkRun(opt), L = R.landmarks.length, n = 3 + 2 * L, f = () => new Float32Array(R.K);
  const mu = new Float64Array(n), P = new Float64Array(n * n), H = new Float64Array(10), PHt = new Float64Array(2 * n), Kg = new Float64Array(2 * n), T = new Float64Array(n * n);
  const lastSeen = new Int32Array(L).fill(-1), od = { ...R.start };
  mu.set([R.start.x, R.start.y, R.start.th]);
  const st = {
    k: 0, K: R.K, trip: R, mu, P, pose: { ...R.start }, truth: { ...R.start }, pathX: f(), pathY: f(), odomX: f(), odomY: f(), seen: new Uint8Array(L), visible: [],
    ellipses: new Float64Array((L + 1) * 5), areas: new Float64Array(L + 1), err: 0, errOdom: 0, mapErr: 0, loop: null, done: false,
    step() {
      if (st.done) return st;
      const k = st.k; if (k) predict(R.u[k]);
      refresh(); const before = Float64Array.from(st.areas); let back = -1;
      for (const z of R.z[k]) { if (st.seen[z.id] && k - lastSeen[z.id] > 40 && back < 0) back = z.id; update(z); lastSeen[z.id] = k; }
      st.visible = R.z[k].map(z => z.id); refresh();
      st.loop = back < 0 ? null : { k, id: back, before, after: Float64Array.from(st.areas) };
      st.pose = { x: mu[0], y: mu[1], th: mu[2] }; st.truth = { x: R.truth[3 * k], y: R.truth[3 * k + 1], th: R.truth[3 * k + 2] };
      st.pathX[k] = mu[0]; st.pathY[k] = mu[1]; st.odomX[k] = od.x; st.odomY[k] = od.y;
      st.err = Math.hypot(mu[0] - st.truth.x, mu[1] - st.truth.y); st.errOdom = Math.hypot(od.x - st.truth.x, od.y - st.truth.y);
      let e = 0, m = 0; for (let j = 0; j < L; j++) if (st.seen[j]) { e += Math.hypot(mu[3 + 2 * j] - R.landmarks[j].x, mu[4 + 2 * j] - R.landmarks[j].y); m++; }
      st.mapErr = m ? e / m : 0; st.done = ++st.k >= R.K;
      return st;
    },
    run() { while (!st.done) st.step(); return st; },
  };
  function predict({ d, dth }) {
    const om = od.th + dth / 2; od.x += d * Math.cos(om); od.y += d * Math.sin(om); od.th += dth;
    const m = mu[2] + dth / 2, c = Math.cos(m), s = Math.sin(m), gx = -d * s, gy = d * c;
    mu[0] += d * c; mu[1] += d * s; mu[2] = wrap(mu[2] + dth);
    for (let j = 0; j < n; j++) { P[j] += gx * P[2 * n + j]; P[n + j] += gy * P[2 * n + j]; }
    for (let i = 0; i < n; i++) { P[i * n] += gx * P[i * n + 2]; P[i * n + 1] += gy * P[i * n + 2]; }
    const V = [[c, -d * s / 2], [s, d * c / 2], [0, 1]], q = [S_D * S_D, S_TH * S_TH];
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) P[i * n + j] += V[i][0] * q[0] * V[j][0] + V[i][1] * q[1] * V[j][1];
  }
  function update({ id, r, b }) {
    const l = 3 + 2 * id;
    if (!st.seen[id]) { // первая встреча: ставим ориентир, его неуверенность = неуверенность робота + замера
      const a = mu[2] + b, c = Math.cos(a), s = Math.sin(a); st.seen[id] = 1; mu[l] = mu[0] + r * c; mu[l + 1] = mu[1] + r * s;
      const G = [[1, 0, -r * s], [0, 1, r * c]], Z = [[c, -r * s], [s, r * c]], q = [SR * SR, SB * SB];
      for (let i = 0; i < 2; i++) for (let j = 0; j < n; j++) { if (j === l || j === l + 1) continue; const v = G[i][0] * P[j] + G[i][1] * P[n + j] + G[i][2] * P[2 * n + j]; P[(l + i) * n + j] = v; P[j * n + l + i] = v; }
      for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { let v = Z[i][0] * q[0] * Z[j][0] + Z[i][1] * q[1] * Z[j][1]; for (let t = 0; t < 3; t++) v += P[(l + i) * n + t] * G[j][t]; P[(l + i) * n + l + j] = v; }
      return;
    }
    const dx = mu[l] - mu[0], dy = mu[l + 1] - mu[1], q = dx * dx + dy * dy, d = Math.sqrt(q);
    const ix = [0, 1, 2, l, l + 1]; H.set([-dx / d, -dy / d, 0, dx / d, dy / d, dy / q, -dx / q, -1, -dy / q, dx / q]);
    for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) { let v = 0; for (let t = 0; t < 5; t++) v += P[i * n + ix[t]] * H[j * 5 + t]; PHt[i * 2 + j] = v; }
    let s00 = SR * SR, s01 = 0, s11 = SB * SB;
    for (let t = 0; t < 5; t++) { s00 += H[t] * PHt[ix[t] * 2]; s01 += H[t] * PHt[ix[t] * 2 + 1]; s11 += H[5 + t] * PHt[ix[t] * 2 + 1]; }
    const D = s00 * s11 - s01 * s01, v0 = r - d, v1 = wrap(b - Math.atan2(dy, dx) + mu[2]);
    for (let i = 0; i < n; i++) { Kg[2 * i] = (PHt[2 * i] * s11 - PHt[2 * i + 1] * s01) / D; Kg[2 * i + 1] = (PHt[2 * i + 1] * s00 - PHt[2 * i] * s01) / D; mu[i] += Kg[2 * i] * v0 + Kg[2 * i + 1] * v1; }
    mu[2] = wrap(mu[2]);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) T[i * n + j] = P[i * n + j] - Kg[2 * i] * PHt[2 * j] - Kg[2 * i + 1] * PHt[2 * j + 1];
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) P[i * n + j] = (T[i * n + j] + T[j * n + i]) / 2;
  }
  function refresh() {
    for (let e = 0; e <= L; e++) {
      const i = e ? 1 + 2 * e : 0; if (e && !st.seen[e - 1]) continue;
      const [a, b, t] = ellipse(P[i * n + i], P[i * n + i + 1], P[(i + 1) * n + i + 1]);
      st.ellipses.set([mu[i], mu[i + 1], a, b, t], e * 5); st.areas[e] = Math.PI * a * b;
    }
  }
  return st;
}
