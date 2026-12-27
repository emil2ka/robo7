import assert from 'node:assert/strict';
import { createFabmap, evaluate, renderGray, pixelDiff, WORDS, SCENARIOS, LESSON, lessonSeed } from '../src/algo/fabmap.js';
assert.equal(WORDS.length, 60);
const S = 100, want = LESSON, avg = a => a.reduce((x, y) => x + y, 0) / a.length, T = [], bad = [];
const row = (n, r) => console.log(`${n.padEnd(20)} признаков ${r.A.features.length}/${r.B.features.length}, общих ${r.commonPct.toFixed(0)} %, счёт ${r.score.toFixed(2)}, порог ${r.threshold.toFixed(2)}, уверенность ${r.confidence.toFixed(2)} → ${r.outcome}; GPS ${r.gps.visible}/${r.gps.inSky}` + (r.pixel ? `; пиксели: изменилось ${r.pixel.changedPct.toFixed(0)} % → ${r.pixel.recognized ? 'узнал' : 'не узнал'}` : ''));
for (const { id } of SCENARIOS) {
  const R = [];
  for (let seed = 1; seed <= S; seed++) {
    const r = createFabmap({ seed, scenario: id }); while (!r.done) { const t = performance.now(); r.step(); T.push(performance.now() - t); }
    R.push(r); if (r.outcome !== want[id]) bad.push(`${id}/${seed}`);
    assert(r.A.place.points.n >= 300 && r.A.place.points.n <= 500);
    assert.equal(r.A.features.filter(f => f.matched).length, r.B.features.filter(f => f.matched).length);
    for (const f of r.A.features) { assert(f.u >= 0 && f.u <= 1 && f.v >= 0 && f.v <= 1); if (f.matched) assert.equal(r.B.features[f.pair].word, f.word); }
  }
  const s0 = lessonSeed(id), first = R[s0 - 1]; row(`${id}, seed ${s0}`, first);
  const good = R.filter(r => r.outcome === want[id]).length, pc = R.map(r => r.commonPct);
  console.log(`   ×${S}: «${want[id]}» в ${good}; общих в среднем ${avg(pc).toFixed(0)} % (${Math.min(...pc).toFixed(0)}–${Math.max(...pc).toFixed(0)}); счёт ${avg(R.map(r => r.score)).toFixed(1)} при пороге ${avg(R.map(r => r.threshold)).toFixed(1)}`);
  assert(good >= (id === 'changed' ? 0.6 : 0.85) * S, id); assert.equal(first.outcome, want[id]);
  if (id === 'pixels') { assert(R.every(r => !r.pixel.recognized)); const im = renderGray(R[0].A); assert(pixelDiff(im, renderGray(R[0].A), 128, 72).recognized); }
  if (id === 'indoor') assert(R.every(r => r.gps.visible === 0));
  if (id === 'twins') R.twins = avg(pc); if (id === 'changed') assert(avg(pc) < 20);
}
console.log('сиды, где исход другой:', bad.join(' ') || 'нет');
const E = [1, 2, 3, 4, 5].map(seed => evaluate({ seed })); console.log(`100 мест × 5: узнано ${(100 * avg(E.map(e => e.recall))).toFixed(0)} %, ложных ${E.reduce((s, e) => s + e.falseAccepts, 0)} из ${E.reduce((s, e) => s + e.other, 0)}`);
T.sort((a, b) => a - b); console.log(`шаг: медиана ${T[T.length >> 1].toFixed(2)} мс, 99 % ${T[Math.floor(T.length * .99)].toFixed(1)} мс`);
for (const { id } of SCENARIOS) { const s = [0, 1, 2, 3].map(k => lessonSeed(id, k)); console.log(`lessonSeed ${id}:`, s.join(' ')); assert.equal(createFabmap({ seed: s[3], scenario: id }).run().outcome, LESSON[id]); }
console.log('test-fabmap: OK');
