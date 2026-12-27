import assert from 'node:assert/strict';
import { makeRuins } from '../src/algo/ruins.js';
import { createMcl } from '../src/algo/mcl.js';
const w = makeRuins(), S = 60, hist = {}; let ok = 0, in36 = 0, worst = 0, T = [], errs = [];
for (let seed = 1; seed <= S; seed++) {
  const m = createMcl({ world: w, seed }), log = [];
  while (!m.done) { const t = performance.now(); m.step(); T.push(performance.now() - t); if (m.phase === 'move') log.push(`${m.scans}: разброс ${m.spread.toFixed(1)} м, вместе ${(m.share * 100).toFixed(0)} %, промах ${m.err.toFixed(2)} м`); }
  const good = m.converged && m.err < 0.4; ok += good; in36 += good && m.convergedAt >= 3 && m.convergedAt <= 6; hist[good ? m.convergedAt : 'мимо'] = (hist[good ? m.convergedAt : 'мимо'] ?? 0) + 1; if (good) errs.push(m.err);
  if (seed <= 3) console.log(`seed ${seed}\n  ` + log.join('\n  '));
}
T.sort((a, b) => a - b);
console.log(`верно нашли себя ${ok}/${S}, из них за 3–6 сканов ${in36}; по числу сканов:`, hist, `средний промах ${(100 * errs.reduce((a, b) => a + b) / errs.length).toFixed(0)} см; шаг макс. ${T.at(-1).toFixed(1)} мс, медиана ${T[T.length >> 1].toFixed(2)}`);
assert(ok >= 0.9 * S); assert(in36 >= 0.85 * S);
console.log('test-mcl: OK');
