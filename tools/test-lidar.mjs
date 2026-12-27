import assert from 'node:assert/strict';
import { makeRuins, makeRng } from '../src/algo/ruins.js';
import { createLidar, scan, pulse, ECHO } from '../src/algo/lidar.js';
const w = makeRuins();
let n = 0, s1 = 0, s2 = 0;
for (let seed = 1; seed <= 8; seed++) {
  const p = w.poseAt(seed * 7), q = scan(w, p, makeRng(seed));
  for (let k = 0; k < 360; k++) if (q.status[k] === ECHO.wall) { const e = q.r[k] - w.castD(p.x, p.y, p.th + k * Math.PI / 180, 20); n++; s1 += e; s2 += e * e; }
}
const sd = Math.sqrt(s2 / n - (s1 / n) ** 2); console.log(`шум дальности: σ=${(sd * 100).toFixed(2)} см на ${n} лучах`);
assert(Math.abs(sd - 0.02) < 0.002);
const L = createLidar({ world: w, pose: { x: -3.7, y: -7, th: 0 } }); let steps = 0; while (!L.done) { L.step(); steps++; }
console.log('у витрины:', L.counts(), 'шагов', steps);
for (let k = 0; k < 360; k++) if (L.status[k] === ECHO.glass) assert(L.glassD[k] > 0 && L.r[k] > L.glassD[k] - 0.08);
assert(L.counts().glass > 40);
const R = createLidar({ world: w, pose: { x: 9.9, y: -6.3, th: 0 } }).run(); console.log('у покрышек:', R.counts());
assert(R.counts().rubber > 15); for (let k = 0; k < 360; k++) if (R.status[k] === ECHO.rubber) assert.equal(R.r[k], 0);
const pose = w.poseAt(10), clean = createLidar({ world: w, pose }).run();
const S = createLidar({ world: w, pose, smoke: [{ x: pose.x + 2.5, y: pose.y, r: 1.5 }] }).run(); console.log('в дыму:', S.counts());
assert.equal(clean.counts().smoke, 0); assert(S.counts().smoke > 15);
for (let k = 0; k < 360; k++) if (S.status[k] === ECHO.smoke && clean.r[k]) assert(S.r[k] < clean.r[k] + 0.15);
for (const d of [3, 10, 20]) console.log(`импульс: ${d} м → ${pulse(d).tNs.toFixed(1)} нс`);
assert(Math.abs(pulse(15).tNs - 100.07) < 0.01);
console.log('test-lidar: OK');
