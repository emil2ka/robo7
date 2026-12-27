import assert from 'node:assert/strict';
import { makeRuins } from '../src/algo/ruins.js';
import { createEkf } from '../src/algo/ekf.js';
const w = makeRuins(), avg = a => a.reduce((x, y) => x + y, 0) / a.length, f = v => v.toFixed(2), T = [], E = [], O = [], M = [], S = 20; const drop = [], rob = []; let inside = 0, all = 0;
for (let seed = 1; seed <= S; seed++) {
  const e = createEkf({ world: w, seed }); let big = null, es = 0, os = 0;
  while (!e.done) {
    const t = performance.now(); e.step(); T.push(performance.now() - t); es += e.err; os += e.errOdom;
    if (e.loop && !big) big = e.loop;
    const n = 23, a = e.P[0], b = e.P[1], c = e.P[n + 1], D = a * c - b * b, dx = e.mu[0] - e.truth.x, dy = e.mu[1] - e.truth.y;
    if (e.k > 1) { all++; inside += (dx * dx * c - 2 * dx * dy * b + dy * dy * a) / D < 5.991; }
  }
  E.push(es / e.K); O.push(os / e.K); M.push(e.mapErr);
  assert(big, 'повторная встреча случилась'); assert.equal(e.seen.reduce((a, b) => a + b), 10);
  for (let i = 0; i <= 10; i++) if (big.before[i]) assert(big.after[i] <= big.before[i] + 1e-9, 'эллипс не растёт');
  const r = [...big.before].map((b, i) => big.after[i] / b); const sum = a => a.reduce((x, y) => x + y, 0); drop.push(sum(big.after) / sum(big.before)); rob.push([big.before[0], big.after[0]]);
  assert(drop.at(-1) < 0.4, 'суммарная неуверенность падает разом'); for (let i = 0; i <= 10; i++) if (big.before[i] > 1) assert(r[i] < 0.9, 'сжимаются все неуверенные эллипсы, не только увиденный');
  if (seed <= 3) console.log(`seed ${seed}: встреча с ориентиром ${big.id} на ${(big.k / 2).toFixed(0)} м; площади эллипсов стали, % от прежних: робот ${(r[0] * 100).toFixed(0)}; ориентиры ${r.slice(1).map(q => (q * 100).toFixed(0)).join(' ')}`);
}
console.log(`в среднем: эллипс робота ${f(avg(rob.map(q => q[0])))} → ${f(avg(rob.map(q => q[1])))} м², сумма всех эллипсов — ${(100 * avg(drop)).toFixed(0)} % от прежней`);
T.sort((a, b) => a - b);
console.log(`EKF: ошибка позы ${f(avg(E))} м (одометрия ${f(avg(O))} м), карта ${f(avg(M))} м; истина внутри эллипса 95 % в ${(100 * inside / all).toFixed(0)} % шагов; шаг ${f(T[T.length >> 1])} мс`);
assert(avg(E) < 0.6 * avg(O)); assert(avg(M) < 0.6); assert(inside / all > 0.8);
console.log('test-ekf: OK');
