#!/usr/bin/env node
/**
 * Педагогические и технические тесты для src/algo/nature.js
 * (гл. 6, экран 3: boids, муравьиный след гнездо–корм, футбол 11 игроков).
 */
import assert from 'node:assert/strict';
import {
  BOIDS_DEFAULTS,
  createBoids,
  createAntForaging,
  createFootball,
} from '../src/algo/nature.js';

const SEEDS = [1, 7, 42, 101];

console.log('=== TEST src/algo/nature.js ===');

// 1. Boids: точные параметры (r=1.5/5/5 м, веса 1.5/1/1) и проверяемый эффект отключения правил
assert.equal(BOIDS_DEFAULTS.rSep, 1.5);
assert.equal(BOIDS_DEFAULTS.rAli, 5.0);
assert.equal(BOIDS_DEFAULTS.rCoh, 5.0);
assert.equal(BOIDS_DEFAULTS.wSep, 1.5);
assert.equal(BOIDS_DEFAULTS.wAli, 1.0);
assert.equal(BOIDS_DEFAULTS.wCoh, 1.0);

{
  let sumPolAll = 0;
  let sumPolNoAli = 0;
  let sumDistAll = 0;
  let sumDistNoSep = 0;
  let sumNeighAll = 0;
  let sumNeighNoCoh = 0;

  for (const seed of SEEDS) {
    const bAll = createBoids({ seed, maxSteps: 300 }).run();
    const bNoAli = createBoids({ seed, alignment: false, maxSteps: 300 }).run();
    const bNoSep = createBoids({ seed, separation: false, maxSteps: 300 }).run();
    const bNoCoh = createBoids({ seed, cohesion: false, maxSteps: 300 }).run();

    sumPolAll += bAll.metrics.polarization;
    sumPolNoAli += bNoAli.metrics.polarization;
    sumDistAll += bAll.metrics.meanNearestDist;
    sumDistNoSep += bNoSep.metrics.meanNearestDist;
    sumNeighAll += bAll.metrics.avgNeighbors;
    sumNeighNoCoh += bNoCoh.metrics.avgNeighbors;
  }

  const polAll = sumPolAll / SEEDS.length;
  const polNoAli = sumPolNoAli / SEEDS.length;
  const distAll = sumDistAll / SEEDS.length;
  const distNoSep = sumDistNoSep / SEEDS.length;
  const neighAll = sumNeighAll / SEEDS.length;
  const neighNoCoh = sumNeighNoCoh / SEEDS.length;

  assert.ok(polAll > polNoAli + 0.15, `Alignment ON (${polAll.toFixed(2)}) must polarize flock vs OFF (${polNoAli.toFixed(2)})`);
  assert.ok(distAll > distNoSep * 1.4, `Separation ON (${distAll.toFixed(2)}м) must keep larger spacing vs OFF (${distNoSep.toFixed(2)}м)`);
  assert.ok(neighAll > neighNoCoh * 1.2, `Cohesion ON (${neighAll.toFixed(1)}) must keep more neighbors vs OFF (${neighNoCoh.toFixed(1)})`);

  // Проверка детерминизма и переключения правил на лету
  const d1 = createBoids({ seed: 42, maxSteps: 50 });
  const d2 = createBoids({ seed: 42, maxSteps: 50 });
  d1.setRules({ alignment: false });
  d2.setRules({ alignment: false });
  assert.deepEqual(d1.run().x, d2.run().x);

  console.log('[Boids, r=1,5/5/5 м, веса 1,5/1/1, среднее по 4 seed]:');
  console.log(`  Все 3 правила:     поляризация=${polAll.toFixed(2)}, мин.дист=${distAll.toFixed(2)} м, соседей=${neighAll.toFixed(1)}`);
  console.log(`  Без выравнивания:  поляризация=${polNoAli.toFixed(2)}`);
  console.log(`  Без разделения:    мин.дист=${distNoSep.toFixed(2)} м (слипание)`);
  console.log(`  Без сплочения:     соседей=${neighNoCoh.toFixed(1)} (рассеивание)`);
}

// 2. Муравьиный след гнездо–корм: формирование феромонной тропы и ускорение доставки
{
  let totalEarly = 0;
  let totalLate = 0;
  for (const seed of SEEDS) {
    const ants = createAntForaging({ seed, maxSteps: 600 }).run();
    assert.ok(ants.foodPheromone instanceof Float32Array);
    assert.ok(ants.homePheromone instanceof Float32Array);
    assert.ok(ants.foodDelivered >= 20, `Expected meaningful food deliveries on seed=${seed}, got ${ants.foodDelivered}`);
    assert.ok(ants.trailStrength > 5, `Expected visible pheromone trail on seed=${seed}, got ${ants.trailStrength}`);
    const midTime = ants.time * 0.5;
    const early = ants.deliveryTimes.filter((t) => t <= midTime).length;
    const late = ants.deliveryTimes.filter((t) => t > midTime).length;
    totalEarly += early;
    totalLate += late;
    if (seed === 42) {
      console.log(`[Муравьиный след, seed=42]: доставок=${ants.foodDelivered} (1-я пол.=${early}, 2-я пол.=${late}), сила следа=${ants.trailStrength.toFixed(1)}`);
    }
  }
  assert.ok(totalLate > totalEarly * 1.4, `Pheromone trail must accelerate delivery in 2nd half: early=${totalEarly}, late=${totalLate}`);
}

// 3. Футбол 11 игроков: тренер (центр) меняет расстановку, игроки (местные правила) пасуют и держат дистанцию
{
  const defSim = createFootball({ tactic: 'defense', seed: 42, maxSteps: 220 }).run();
  const atkSim = createFootball({ tactic: 'attack', seed: 42, maxSteps: 220 }).run();
  assert.equal(defSim.players.length, 11, 'Must have 11 players');
  assert.equal(atkSim.players.length, 11);
  assert.ok(atkSim.stats.teamAvgX > defSim.stats.teamAvgX + 12, `Coach 'attack' (${atkSim.stats.teamAvgX.toFixed(1)}м) must push team ahead of 'defense' (${defSim.stats.teamAvgX.toFixed(1)}м)`);
  assert.ok(atkSim.stats.passes >= 5, `Local rules must produce passes, got ${atkSim.stats.passes}`);
  assert.ok(atkSim.stats.minTeammateDist > 1.5, `Local spacing must prevent clumping, minDist=${atkSim.stats.minTeammateDist.toFixed(2)}м`);

  // Проверка смены тактики тренером на лету
  const live = createFootball({ tactic: 'defense', seed: 7, maxSteps: 260 });
  for (let i = 0; i < 120; i++) live.step();
  const xDef = live.state.stats.teamAvgX;
  live.setTactic('attack');
  for (let i = 0; i < 120; i++) live.step();
  const xAtk = live.state.stats.teamAvgX;
  assert.ok(xAtk > xDef + 10, `Live coach tactic switch must shift team forward: ${xDef.toFixed(1)} -> ${xAtk.toFixed(1)}`);

  console.log(`[Футбол 11 игроков, seed=42]: защита avgX=${defSim.stats.teamAvgX.toFixed(1)} м → атака avgX=${atkSim.stats.teamAvgX.toFixed(1)} м, пасов=${atkSim.stats.passes}, мин.дист=${atkSim.stats.minTeammateDist.toFixed(1)} м`);
}

// 4. Производительность step()
{
  for (const [name, sim] of [
    ['boids', createBoids({ seed: 42 })],
    ['antForaging', createAntForaging({ seed: 42 })],
    ['football', createFootball({ seed: 42 })],
  ]) {
    const t0 = performance.now();
    for (let i = 0; i < 100; i++) sim.step();
    const avgMs = (performance.now() - t0) / 100;
    assert.ok(avgMs < 4, `${name} step() too slow: ${avgMs.toFixed(3)} ms`);
    console.log(`  [perf] ${name}: ${avgMs.toFixed(3)} ms/step`);
  }
}

console.log('ALL nature.js TESTS PASSED!');
