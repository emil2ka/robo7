import assert from 'node:assert/strict';
import { makeRuins } from '../src/algo/ruins.js';
import { makeLandmarkRun, createEkf } from '../src/algo/ekf.js';
import { createFastSlam } from '../src/algo/fastslam.js';
const w = makeRuins(), avg = a => a.reduce((x, y) => x + y, 0) / a.length, f = v => v.toFixed(2), Q = {};
for (const N of [20, 50, 100, 300]) {
  const e = [], m = [], al = [], rs = [], t = [];
  for (let seed = 1; seed <= 24; seed++) {
    const run = makeLandmarkRun({ world: w, seed }), p = createFastSlam({ run, particles: N, pfSeed: seed }); let a = 0;
    while (!p.done) { const q = performance.now(); p.step(); t.push(performance.now() - q); if (p.k > 41) a += p.alive; }
    e.push(p.meanErr); m.push(p.mapErr); al.push(a / (p.K - 41)); rs.push(p.resamples);
    assert(Math.abs(p.w.reduce((a, b) => a + b) - 1) < 1e-9);
    if (seed === 1) { const out = new Float32Array(2 * p.K); assert.equal(p.path(p.best, out), p.K); assert(Math.hypot(out[0] - run.start.x, out[1] - run.start.y) < 1e-3); }
  }
  t.sort((a, b) => a - b); Q[N] = { e: avg(e), m: avg(m), a: avg(al) };
  console.log(`${String(N).padStart(3)} частиц: ошибка пути ${f(avg(e))} м, карта ${f(avg(m))} м, живых «родов» за 20 м — ${avg(al).toFixed(1)}, передискретизаций ${avg(rs).toFixed(0)}, шаг ${f(t[t.length >> 1])} мс (95 % ${f(t[Math.floor(t.length * .95)])})`);
}
const ek = [], od = []; for (let seed = 1; seed <= 24; seed++) { const e = createEkf({ world: w, seed }); let s = 0, o = 0; while (!e.done) { e.step(); s += e.err; o += e.errOdom; } ek.push(s / e.K); od.push(o / e.K); }
console.log(`та же поездка: EKF ${f(avg(ek))} м, одна одометрия ${f(avg(od))} м`);
assert(Q[20].e > Q[100].e && Q[100].e >= Q[300].e * 0.9, 'мало частиц — хуже'); assert(Q[20].a < 3, 'при 20 частицах разнообразие теряется'); assert(Q[20].a < Q[100].a && Q[100].a < Q[300].a);
assert(Q[100].e < 0.7 * avg(od));
console.log('test-fastslam: OK');
