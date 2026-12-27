import assert from 'node:assert/strict';
import { makeRuins } from '../src/algo/ruins.js';
import { createOdometry, MM_PER_TICK } from '../src/algo/odometry.js';
const w = makeRuins(), seeds = [1, 2, 3, 4, 5, 6, 7, 8], avg = a => a.reduce((x, y) => x + y, 0) / a.length;
console.log(`один импульс энкодера = ${MM_PER_TICK.toFixed(3)} мм`);
const T = {};
for (const [d, s] of [[0, 0], [0.5, 0], [1, 0], [2, 0], [0, 2], [0, 5], [1, 2]]) {
  const r = seeds.map(seed => createOdometry({ world: w, seed, diffPct: d, slipPct: s }).run());
  const v = T[d + '/' + s] = { e: avg(r.map(q => q.err)), th: avg(r.map(q => q.errTh)) * 57.3, b: avg(r.map(q => q.blur())), max: avg(r.map(q => { let m = 0; for (let i = 0; i < q.n; i++) m = Math.max(m, Math.hypot(q.odomX[i] - q.truthX[i], q.odomY[i] - q.truthY[i])); return m; })) };
  console.log(`диаметры ${d} %, проскальзывание ${s} %: через круг ${v.e.toFixed(2)} м (макс. ${v.max.toFixed(2)}), угол ${v.th.toFixed(1)}°, стены размазаны на ${(v.b * 100).toFixed(0)} см`);
}
assert(T['0/0'].e < 0.1); assert(T['0/0'].b < 0.05);
assert(T['0.5/0'].th < T['1/0'].th && T['1/0'].th < T['2/0'].th); assert(Math.abs(T['1/0'].th - 0.01 * w.routeLength / 0.5 * 57.3) < 3);
assert(T['0/2'].max < T['0/5'].max); assert(T['1/2'].b > 5 * T['0/0'].b);
const a = createOdometry({ world: w, seed: 1, diffPct: 1, slipPct: 0 }).run(), b = createOdometry({ world: w, seed: 2, diffPct: 1, slipPct: 0 }).run();
assert.equal(a.err, b.err); // систематическая ошибка не зависит от случая
assert.notEqual(createOdometry({ world: w, seed: 1, slipPct: 3 }).run().err, createOdometry({ world: w, seed: 2, slipPct: 3 }).run().err);
console.log('test-odometry: OK');
