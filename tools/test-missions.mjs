#!/usr/bin/env node
/**
 * Педагогические и технические тесты для src/algo/missions.js
 * (гл. 6, экран 4: трубопровод, градиент 1/r²+шум, три пеленгатора ±3°, змейка t ∝ 1/N).
 */
import assert from 'node:assert/strict';
import {
  createPipelineMission,
  createGradientMission,
  createTriangulationMission,
  createLawnmowerMission,
} from '../src/algo/missions.js';

const SEEDS = [1, 7, 42, 101];

console.log('=== TEST src/algo/missions.js ===');

// 1. Трубопровод: N=5 БПЛА делят линию 1000 м по 200 м; потеря БПЛА #2 → соседи #1 и #3 расширяют участки до 300 м, разрыв = 0 м
{
  const pipe = createPipelineMission({ uavCount: 5, lengthM: 1000, seed: 42 });
  assert.equal(pipe.state.coverageGapM, 0);
  assert.equal(pipe.state.maxSegmentM, 200);
  for (let i = 0; i < 20; i++) pipe.step();
  pipe.failUav(2); // теряем средний БПЛА
  assert.equal(pipe.state.activeCount, 4);
  assert.equal(pipe.state.coverageGapM, 0, 'Neighbors must close the gap completely (0 m)');
  assert.equal(pipe.state.uavs[1].segEnd - pipe.state.uavs[1].segStart, 300, 'Left neighbor must expand from 200m to 300m');
  assert.equal(pipe.state.uavs[3].segEnd - pipe.state.uavs[3].segStart, 300, 'Right neighbor must expand from 200m to 300m');
  assert.equal(pipe.state.uavs[0].segEnd - pipe.state.uavs[0].segStart, 200, 'Non-adjacent UAV 0 stays 200m');
  pipe.failUav(0); // теряем крайний БПЛА → сосед #1 забирает его участок
  assert.equal(pipe.state.activeCount, 3);
  assert.equal(pipe.state.coverageGapM, 0, 'End neighbor must absorb end segment');
  pipe.run();
  console.log(`[Трубопровод 1000 м] 5 БПЛА (по 200 м) → потеря #2: соседи по 300 м, разрыв=${pipe.state.coverageGapM} м, ср.период=${pipe.state.meanRevisitS.toFixed(1)} с`);
}

// 2. Градиент источника 1/r² + шум: группа находит и окружает источник на нескольких seed
{
  for (const seed of SEEDS) {
    const grad = createGradientMission({ seed, noiseStd: 0.35, maxSteps: 420 }).run();
    assert.ok(grad.estErrorM < 7.0, `Source localization error too large on seed=${seed}: ${grad.estErrorM.toFixed(2)}m`);
    assert.ok(Math.abs(grad.meanDistToSource - grad.standoffM) < 4.5, `Robots must converge to standoff ring on seed=${seed}, meanDist=${grad.meanDistToSource.toFixed(1)}m`);
    assert.equal(grad.surrounded, true, `Group must surround the source on seed=${seed} (span=${grad.angularSpanDeg.toFixed(0)}°)`);
    if (seed === 42) {
      console.log(`[Градиент 1/r²+шум, seed=42] ср.дистанция=${grad.meanDistToSource.toFixed(1)} м (кольцо ${grad.standoffM} м), охват=${grad.angularSpanDeg.toFixed(0)}°, ошибка оценки=${grad.estErrorM.toFixed(1)} м`);
    }
  }
}

// 3. Три пеленгатора ±3°: образуется треугольник ошибок; хорошая геометрия (~120°) точнее узкой базы!
{
  let sumAreaGood = 0;
  let sumAreaNarrow = 0;
  let sumErrGood = 0;
  let sumErrNarrow = 0;

  for (const seed of SEEDS) {
    const good = createTriangulationMission({ geometry: 'good', bearingErrorDeg: 3.0, seed });
    const narrow = createTriangulationMission({ geometry: 'narrow', bearingErrorDeg: 3.0, seed });
    assert.ok(good.state.triangle && good.state.triangle.length === 3, 'Must form error triangle');
    assert.ok(good.state.triangleAreaM2 > 0, 'Error triangle must have positive area with ±3° noise');
    for (const deg of good.state.errorsDeg) {
      assert.ok(Math.abs(deg) <= 3.0 + 1e-6, `Bearing error ${deg}° must be within ±3°`);
    }
    sumAreaGood += good.state.triangleAreaM2;
    sumAreaNarrow += narrow.state.triangleAreaM2;
    sumErrGood += good.state.fixErrorM;
    sumErrNarrow += narrow.state.fixErrorM;

    // Многократные замеры уменьшают среднюю ошибку
    const endGood = good.run();
    assert.ok(endGood.averagedErrorM < 25, `Averaged fix error too high on seed=${seed}: ${endGood.averagedErrorM.toFixed(1)}m`);

    if (seed === 42) {
      console.log(`[3 пеленгатора ±3°, seed=42] 120° база: треугольник=${good.state.triangleAreaM2.toFixed(0)} м², ошибка=${good.state.fixErrorM.toFixed(1)} м (усредн.=${endGood.averagedErrorM.toFixed(1)} м)`);
      console.log(`                              узкая база: треугольник=${narrow.state.triangleAreaM2.toFixed(0)} м², ошибка=${narrow.state.fixErrorM.toFixed(1)} м`);
    }
  }

  assert.ok(
    sumAreaNarrow > sumAreaGood * 10,
    `Narrow geometry avg triangle area (${(sumAreaNarrow / SEEDS.length).toFixed(0)}m²) must be >> good geometry (${(sumAreaGood / SEEDS.length).toFixed(0)}m²)`
  );
  assert.ok(
    sumErrNarrow > sumErrGood * 1.5,
    `Narrow geometry avg error (${(sumErrNarrow / SEEDS.length).toFixed(1)}m) must be > good geometry (${(sumErrGood / SEEDS.length).toFixed(1)}m)`
  );
}

// 4. Картографирование «змейкой»: время ∝ 1/N (проверяем N = 1, 2, 4, 8)
{
  const times = {};
  for (const N of [1, 2, 4, 8]) {
    const lm = createLawnmowerMission({ uavCount: N }).run();
    assert.ok(lm.coveragePct >= 99.5, `Lawnmower N=${N} must reach ~100% coverage, got ${lm.coveragePct.toFixed(1)}%`);
    times[N] = lm.elapsedS;
  }
  // Проверяем закон t(N) ≈ t(1) / N с точностью ±10%
  for (const N of [2, 4, 8]) {
    const expected = times[1] / N;
    const relErr = Math.abs(times[N] - expected) / expected;
    assert.ok(relErr < 0.1, `Lawnmower N=${N}: time=${times[N]}s vs t(1)/${N}=${expected}s (err=${(relErr * 100).toFixed(1)}%)`);
  }
  console.log(`[Змейка 400×320 м, захват 20 м] N=1: ${times[1].toFixed(1)} с | N=2: ${times[2].toFixed(1)} с (×${(times[1] / times[2]).toFixed(2)}) | N=4: ${times[4].toFixed(1)} с (×${(times[1] / times[4]).toFixed(2)}) | N=8: ${times[8].toFixed(1)} с (×${(times[1] / times[8]).toFixed(2)})`);
}

// 5. Детерминизм и производительность step()
{
  const g1 = createGradientMission({ seed: 13 }).run();
  const g2 = createGradientMission({ seed: 13 }).run();
  assert.equal(g1.estErrorM, g2.estErrorM, 'Gradient mission must be deterministic');

  for (const [name, sim] of [
    ['pipeline', createPipelineMission({ seed: 42 })],
    ['gradient', createGradientMission({ seed: 42 })],
    ['triangulation', createTriangulationMission({ seed: 42 })],
    ['lawnmower', createLawnmowerMission({ uavCount: 4 })],
  ]) {
    const t0 = performance.now();
    let k = 0;
    while (!sim.done && k < 100) {
      sim.step();
      k++;
    }
    const avgMs = (performance.now() - t0) / Math.max(1, k);
    assert.ok(avgMs < 4, `${name} step() too slow: ${avgMs.toFixed(3)} ms`);
    console.log(`  [perf] ${name}: ${avgMs.toFixed(3)} ms/step`);
  }
}

console.log('ALL missions.js TESTS PASSED!');
