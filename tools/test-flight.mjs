#!/usr/bin/env node
/**
 * Педагогические и технические тесты для src/algo/flight.js
 * (гл. 4 «Пульт оператора»: 3 вида управления БПЛА + оптика Джонсона + ошибка координат).
 */
import assert from 'node:assert/strict';
import {
  DEFAULT_AIRSPEED_MPS,
  DEFAULT_PID,
  createFlightSim,
  computeGSD,
  computeJohnson,
  computeCoordError,
  optics,
} from '../src/algo/flight.js';

const SEEDS = [1, 7, 42, 101];

console.log('=== TEST src/algo/flight.js ===');
assert.equal(DEFAULT_AIRSPEED_MPS, 25);
assert.equal(DEFAULT_PID.kp, 1.2);
assert.equal(DEFAULT_PID.ki, 0.05);
assert.equal(DEFAULT_PID.kd, 0.3);

// 1. Три вида управления при боковом ветре 6 м/с (и проверка до 10 м/с)
{
  const unc = createFlightSim({ mode: 'uncontrolled', windSpeedMps: 6, seed: 42 }).run();
  const rem01 = createFlightSim({ mode: 'remote', delayS: 0.1, windSpeedMps: 6, seed: 42 }).run();
  const rem05 = createFlightSim({ mode: 'remote', delayS: 0.5, windSpeedMps: 6, seed: 42 }).run();
  const rem15 = createFlightSim({ mode: 'remote', delayS: 1.5, windSpeedMps: 6, seed: 42 }).run();
  const auto6 = createFlightSim({ mode: 'auto', windSpeedMps: 6, seed: 42 }).run();
  const auto10 = createFlightSim({ mode: 'auto', windSpeedMps: 10, seed: 42 }).run();

  // Неуправляемый сносит ветром далеко от маршрута
  assert.equal(unc.feedbackSource, 'none');
  assert.ok(unc.maxDeviationM > 100, `Uncontrolled UAV must drift far in 6 m/s crosswind, got ${unc.maxDeviationM.toFixed(1)}m`);

  // Автоматический (ПИД Kp=1.2, Ki=0.05, Kd=0.3) компенсирует ветер и держит маршрут
  assert.equal(auto6.feedbackSource, 'program');
  assert.equal(auto6.waypointsReached, 3, 'Auto UAV must reach all 3 waypoints in 6 m/s wind');
  assert.ok(auto6.meanDeviationM < 8, `Auto UAV mean deviation too high: ${auto6.meanDeviationM.toFixed(1)}m`);
  assert.equal(auto10.waypointsReached, 3, 'Auto UAV must reach all 3 waypoints even in 10 m/s wind');
  assert.ok(auto10.meanDeviationM < 12, `Auto UAV 10 m/s wind mean deviation too high: ${auto10.meanDeviationM.toFixed(1)}m`);

  // Дистанционный: задержка 0,1 с — стабильно; при 1,5 с — раскачка!
  assert.equal(rem01.feedbackSource, 'human');
  assert.ok(auto6.meanDeviationM < rem01.meanDeviationM, `Auto PID (${auto6.meanDeviationM.toFixed(1)}m) must hold track tighter than remote 0.1s (${rem01.meanDeviationM.toFixed(1)}m) in crosswind`);
  assert.ok(rem01.meanDeviationM < 12, `Remote 0.1s delay should track reasonably, got ${rem01.meanDeviationM.toFixed(1)}m`);
  assert.ok(rem15.oscillations >= 5, `Remote 1.5s delay must show oscillation («раскачка»), got ${rem15.oscillations} reversals`);
  assert.ok(rem15.maxDeviationM > rem01.maxDeviationM * 2.0, `Remote 1.5s max deviation (${rem15.maxDeviationM.toFixed(1)}m) must be >> 0.1s (${rem01.maxDeviationM.toFixed(1)}m)`);
  assert.ok(rem15.meanDeviationM > rem05.meanDeviationM, `Remote 1.5s mean dev (${rem15.meanDeviationM.toFixed(1)}m) must exceed 0.5s (${rem05.meanDeviationM.toFixed(1)}m)`);

  console.log('[Полёт БПЛА 25 м/с, ветер 6 м/с, 3 точки, seed=42]:');
  console.log(`  Неуправляемый:        ср.откл=${unc.meanDeviationM.toFixed(1)} м, макс=${unc.maxDeviationM.toFixed(1)} м, точек=${unc.waypointsReached}/3`);
  console.log(`  Дистанционный 0,1 с:  ср.откл=${rem01.meanDeviationM.toFixed(1)} м, макс=${rem01.maxDeviationM.toFixed(1)} м, перекладок=${rem01.oscillations}, точек=${rem01.waypointsReached}/3`);
  console.log(`  Дистанционный 0,5 с:  ср.откл=${rem05.meanDeviationM.toFixed(1)} м, макс=${rem05.maxDeviationM.toFixed(1)} м, перекладок=${rem05.oscillations}, точек=${rem05.waypointsReached}/3`);
  console.log(`  Дистанционный 1,5 с:  ср.откл=${rem15.meanDeviationM.toFixed(1)} м, макс=${rem15.maxDeviationM.toFixed(1)} м, перекладок=${rem15.oscillations} (РАСКАЧКА)`);
  console.log(`  Автоматический (ПИД): ср.откл=${auto6.meanDeviationM.toFixed(1)} м, макс=${auto6.maxDeviationM.toFixed(1)} м, точек=${auto6.waypointsReached}/3 (при ветре 10 м/с: ср=${auto10.meanDeviationM.toFixed(1)} м, точек=${auto10.waypointsReached}/3)`);
}

// Проверка устойчивости эффекта раскачки при 1,5 с на нескольких seed
for (const seed of SEEDS) {
  const r01 = createFlightSim({ mode: 'remote', delayS: 0.1, windSpeedMps: 6, seed }).run();
  const r15 = createFlightSim({ mode: 'remote', delayS: 1.5, windSpeedMps: 6, seed }).run();
  assert.ok(r15.oscillations >= 5 && r15.meanDeviationM > r01.meanDeviationM * 2, `1.5s delay instability failed on seed=${seed}`);
}

// 2. Оптика: критерий Джонсона — точная сверка с цифрами промта!
// Проверка промта: H=1000 м, FOV 60° → танк ≈3 цикла (обнаружен, не распознан); FOV 10° → ≈19 циклов (опознан).
{
  const j60 = computeJohnson({ altitudeM: 1000, fovDeg: 60, target: 'tank' });
  const j10 = computeJohnson({ altitudeM: 1000, fovDeg: 10, target: 'tank' });
  const jRadar = computeJohnson({ altitudeM: 1000, fovDeg: 25, target: 'radar' });
  const jTruck = computeJohnson({ altitudeM: 1000, fovDeg: 60, target: 'truck' });

  assert.ok(Math.abs(j60.cycles - 2.91) < 0.1, `Expected ~2.91 cycles at FOV 60°, got ${j60.cycles}`);
  assert.equal(j60.detected, true);
  assert.equal(j60.recognized, false);
  assert.equal(j60.identified, false);
  assert.equal(j60.stageRu, 'обнаружен');

  assert.ok(Math.abs(j10.cycles - 19.2) < 0.2, `Expected ~19.2 cycles at FOV 10°, got ${j10.cycles}`);
  assert.equal(j10.detected, true);
  assert.equal(j10.recognized, true);
  assert.equal(j10.identified, true);
  assert.equal(j10.stageRu, 'опознан');

  assert.ok(computeGSD(1000, 10) < computeGSD(1000, 60));
  assert.equal(jTruck.targetSizeM, 2.5);
  assert.equal(jRadar.targetSizeM, 4.0);
  assert.ok(optics.computeJohnson === computeJohnson);

  console.log('[Критерий Джонсона, H=1000 м, матрица 1920 px]:');
  console.log(`  Танк (3,5 м), FOV 60°: GSD=${j60.gsdM.toFixed(2)} м/пикс, N=${j60.cycles.toFixed(1)} цикла (${j60.renderPx} px) → ${j60.stageRu}`);
  console.log(`  Танк (3,5 м), FOV 10°: GSD=${j10.gsdM.toFixed(2)} м/пикс, N=${j10.cycles.toFixed(1)} цикла (${j10.renderPx} px) → ${j10.stageRu}`);
}

// 3. Ошибка координат H·δε/sin²ε — точная сверка с цифрами промта!
// Проверка промта: H=1000 м, δε=0,5° — при ε=30° ≈35 м, при ε=60° ≈12 м; с лазерным дальномером — единицы метров.
{
  const e30 = computeCoordError({ altitudeM: 1000, depressionDeg: 30, angleErrorDeg: 0.5, hasRangefinder: false });
  const e60 = computeCoordError({ altitudeM: 1000, depressionDeg: 60, angleErrorDeg: 0.5, hasRangefinder: false });
  const e30Lrf = computeCoordError({ altitudeM: 1000, depressionDeg: 30, angleErrorDeg: 0.5, hasRangefinder: true });
  const e60Lrf = computeCoordError({ altitudeM: 1000, depressionDeg: 60, angleErrorDeg: 0.5, hasRangefinder: true });

  assert.ok(Math.abs(e30.errorM - 34.91) < 0.2, `Expected ~35 m at ε=30°, got ${e30.errorM}`);
  assert.ok(Math.abs(e60.errorM - 11.64) < 0.2, `Expected ~12 m at ε=60°, got ${e60.errorM}`);
  assert.ok(e30Lrf.errorM < 5.0, `With LRF error must drop to single-digit meters (<5m), got ${e30Lrf.errorM}`);
  assert.ok(e60Lrf.errorM < 5.0, `With LRF error must drop to single-digit meters (<5m), got ${e60Lrf.errorM}`);

  console.log('[Ошибка координат, H=1000 м, δε=0,5°]:');
  console.log(`  Без дальномера: ε=30° → ${e30.errorM.toFixed(1)} м | ε=60° → ${e60.errorM.toFixed(1)} м`);
  console.log(`  С дальномером:  ε=30° → ${e30Lrf.errorM.toFixed(1)} м | ε=60° → ${e60Lrf.errorM.toFixed(1)} м`);
}

// 4. Детерминизм и производительность step()
{
  const a1 = createFlightSim({ mode: 'remote', delayS: 1.5, seed: 77 }).run();
  const a2 = createFlightSim({ mode: 'remote', delayS: 1.5, seed: 77 }).run();
  assert.equal(a1.meanDeviationM, a2.meanDeviationM);
  assert.equal(a1.oscillations, a2.oscillations);

  const sim = createFlightSim({ mode: 'auto', seed: 42 });
  const t0 = performance.now();
  let steps = 0;
  while (!sim.done && steps < 200) {
    sim.step();
    steps++;
  }
  const avgMs = (performance.now() - t0) / steps;
  assert.ok(avgMs < 4, `flight step() too slow: ${avgMs.toFixed(3)} ms`);
  console.log(`  [perf] flight auto: ${avgMs.toFixed(3)} ms/step`);
}

console.log('ALL flight.js TESTS PASSED!');
