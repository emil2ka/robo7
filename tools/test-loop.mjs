import assert from 'node:assert/strict';
import { makeRuins } from '../src/algo/ruins.js';
import { createLoop, createPoseGraph } from '../src/algo/loop.js';
const w = makeRuins(), avg = a => a.reduce((x, y) => x + y, 0) / a.length, f = v => v.toFixed(2);
{ // решатель: квадрат 1×1 с испорченным началом обязан сойтись к точному ответу
  const P = new Float64Array([0, 0, 0, 1.3, .2, 1.2, 1.4, 1.3, 2.7, -.3, .8, -1.2]), q = { x: 1, y: 0, th: Math.PI / 2, st: .1, sr: .1 };
  const g = createPoseGraph(P, [0, 1, 2, 3].map(i => ({ ...q, i, j: (i + 1) % 4 }))); for (let k = 0; k < 15; k++) g.iterate();
  assert(g.chi2() < 1e-12); assert(Math.hypot(P[6] - 1, P[7] - 1) < 1e-6);
}
const R = { none: [], recognize: [], false: [], online: [] }; let slow = {}, wrong = 0, loops = 0, tries = 0;
for (let seed = 1; seed <= 10; seed++) for (const m of Object.keys(R)) {
  const L = createLoop({ world: w, seed, mode: m === 'online' ? 'recognize' : m, when: m === 'online' ? 'online' : 'end' });
  while (!L.done) { const ph = L.phase, t = performance.now(); L.step(); (slow[ph] ??= []).push(performance.now() - t); }
  const p = L.perLap, r = { lap1: L.errLog[p], lap2: Math.hypot(L.odom[6 * p] - L.truth[6 * p], L.odom[6 * p + 1] - L.truth[6 * p + 1]), od: L.error('odom'), e: L.error('est'), bo: L.blur('odom'), b: L.blur('est'), L };
  R[m].push(r);
  if (m === 'recognize') { tries += L.attempts; for (const g of L.edges) if (g.kind === 'loop') { loops++; if (Math.hypot(L.truth[g.i * 3] - L.truth[g.j * 3], L.truth[g.i * 3 + 1] - L.truth[g.j * 3 + 1]) > 1.5) wrong++; } }
}
for (const [m, r] of Object.entries(R)) console.log(`${m.padEnd(9)} средняя ошибка пути: одометрия ${f(avg(r.map(q => q.od.mean)))} → итог ${f(avg(r.map(q => q.e.mean)))} м (худ. ${f(Math.max(...r.map(q => q.e.mean)))}); стены: ${(100 * avg(r.map(q => q.bo))).toFixed(0)} → ${(100 * avg(r.map(q => q.b))).toFixed(1)} см`);
console.log(`одометрия, средняя ошибка: круг 1 → круг 2`, R.none.map(q => { const p = q.L.perLap, e = (a, b) => { let s = 0; for (let i = a; i < b; i++) s += q.L.errLog[i]; return s / (b - a); }; q.m1 = e(0, p); q.m2 = e(p, 2 * p); return f(q.m1) + '→' + f(q.m2); }).join('  '));
console.log(`узнано мест ${loops} из ${tries} попыток, неверных ${wrong}`);
for (const [k, v] of Object.entries(slow)) { v.sort((a, b) => a - b); console.log(`шаг ${k}: медиана ${f(v[v.length >> 1])} мс, 95 % ${f(v[Math.floor(v.length * .95)])} мс`); }
const D = R.recognize[0], F = R.false[0]; console.log('seed 1, энергия по итерациям:', D.L.chi2Log.map(v => Math.round(v)).join(' '));
console.log(`seed 1: одометрия ${f(D.od.mean)} м, с узнаванием ${f(D.e.mean)} м, ложное ${f(F.e.mean)} м; ложная пара ${F.L.match.j}–${F.L.match.i}, совпало точек ${(F.L.match.inliers * 100).toFixed(0)} %; верные ≥ ${(100 * Math.min(...D.L.edges.filter(e => e.kind === 'loop').map(e => e.inliers))).toFixed(0)} %`);
for (let i = 0; i < 10; i++) {
  const n = R.none[i], r = R.recognize[i], x = R.false[i];
  assert(n.m2 > n.m1, 'второй круг без узнавания: ошибка растёт'); assert(Math.abs(n.e.mean - n.od.mean) < 1e-9);
  assert(r.e.mean < 0.3 * r.od.mean, 'узнавание исправляет путь'); assert(r.b < 0.35 * r.bo, 'стены защёлкиваются');
  assert(x.b > 2 * r.b && x.e.mean > 3 * r.e.mean, 'ложное узнавание хуже верного'); assert(x.b > x.bo, 'ложное ребро ломает карту сильнее одометрии');
  assert(R.online[i].e.mean < 0.3 * r.od.mean); assert(r.L.N >= 120);
}
assert.equal(wrong, 0);
const B = createLoop({ world: w, seed: 3, mode: 'none' }).run(), before = B.error().mean; B.recognize().run(); assert(B.error().mean < .3 * before);
const good = B.error().mean; B.injectFalse().run(); console.log(`кнопки подряд: ${f(before)} → узнал ${f(good)} → ложное ${f(B.error().mean)} м`); assert(B.error().mean > good);
console.log('test-loop: OK');
