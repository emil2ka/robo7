import assert from 'node:assert/strict';
import { makeRuins, MAT } from '../src/algo/ruins.js';
for (const seed of [1, 2, 3, 4, 5]) {
  const w = makeRuins({ seed });
  let min = 9; for (const p of w.route) min = Math.min(min, w.clearance(p.x, p.y));
  console.log(`seed ${seed}: кольцо ${w.routeLength.toFixed(2)} м, стен ${w.walls.length}, минимальный просвет ${min.toFixed(2)} м`);
  assert(Math.abs(w.routeLength - 60) < 1.5); assert(min > 0.9);
  assert.deepEqual(makeRuins({ seed }).walls, w.walls);
  assert.deepEqual([...new Set(w.walls.map(q => q.mat))].sort(), ['brick', 'glass', 'rubber']);
  const a = w.poseAt(0), b = w.poseAt(w.routeLength); assert(Math.hypot(a.x - b.x, a.y - b.y) < 1e-6);
}
const w = makeRuins();
const g = w.cast(-3.7, -7, -Math.PI / 2, 20); assert.equal(g.mat, 'glass'); assert(Math.abs(g.d - 2.4) < 1e-6);
const t = w.cast(-3.7, -7, -Math.PI / 2, 20, MAT.glass); assert(!t || t.d > 2.4);
console.log('test-ruins: OK');
