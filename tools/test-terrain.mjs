#!/usr/bin/env node
/**
 * Педагогические и технические тесты для src/algo/terrain.js
 * (гл. 5, бонус «обучение стоимости местности по примеру, как у Crusher»).
 */
import assert from 'node:assert/strict';
import {
  TERRAIN_TYPES,
  NUM_TERRAIN_TYPES,
  createTerrainMap,
  planTerrainPath,
  createTerrainLearner,
  computePathSimilarity,
} from '../src/algo/terrain.js';

const SEEDS = [1, 7, 42, 99];

console.log('=== TEST src/algo/terrain.js ===');
assert.equal(TERRAIN_TYPES.length, 5);
assert.equal(NUM_TERRAIN_TYPES, 5);

// 1. Педагогическое утверждение: ученик ведёт по дороге (избегая грязи и валунов) →
//    модель выучивает низкий вес дороги и высокие веса грязи/валунов → A* повторяет стиль и обобщает на новую пару точек!
for (const seed of SEEDS) {
  const map = createTerrainMap({ seed });
  const trueRoadPrefs = new Float32Array([1.0, 2.5, 4.5, 10.0, 14.0]);
  const demo = planTerrainPath(map, trueRoadPrefs, map.defaultStart, map.defaultGoal);
  assert.equal(demo.reached, true);

  // Сначала наивный A* (равные веса [1,1,1,1,1]) идёт напрямик через грязь и валуны
  const naive = planTerrainPath(map, new Float32Array([1, 1, 1, 1, 1]), map.defaultStart, map.defaultGoal);
  const naiveBadM = naive.terrainExposure[3] + naive.terrainExposure[4]; // грязь + валуны
  const demoBadM = demo.terrainExposure[3] + demo.terrainExposure[4];
  assert.ok(naiveBadM > demoBadM + 8, `Expected naive path to cut through mud/rock (seed=${seed})`);

  const learner = createTerrainLearner({ map, demoPath: demo.path, seed });
  const t0 = performance.now();
  let steps = 0;
  while (!learner.done) {
    learner.step();
    steps++;
  }
  const avgMs = (performance.now() - t0) / Math.max(1, steps);
  assert.ok(avgMs < 6, `terrain step() too slow: ${avgMs.toFixed(2)} ms`);

  const s = learner.state;
  const learned = planTerrainPath(map, s.bestWeights, map.defaultStart, map.defaultGoal);
  const learnedBadM = learned.terrainExposure[3] + learned.terrainExposure[4];
  const sim = computePathSimilarity(demo.path, learned.path);

  assert.ok(s.bestWeights[0] < s.bestWeights[3], `Road weight (${s.bestWeights[0]}) must be < mud (${s.bestWeights[3]})`);
  assert.ok(s.bestWeights[0] < s.bestWeights[4], `Road weight (${s.bestWeights[0]}) must be < rock (${s.bestWeights[4]})`);
  assert.ok(learnedBadM < naiveBadM * 0.35, `Learned path must avoid mud/rock: learned=${learnedBadM.toFixed(1)} vs naive=${naiveBadM.toFixed(1)}`);
  assert.ok(sim > 0.72, `Learned path similarity (${sim.toFixed(2)}) too low on seed=${seed}`);

  // Проверка обобщения: новая пара точек (start2 → goal2)
  const start2 = [8, map.heightM * 0.45];
  const goal2 = [map.widthM - 8, map.heightM * 0.55];
  const naive2 = planTerrainPath(map, new Float32Array([1, 1, 1, 1, 1]), start2, goal2);
  const gen2 = planTerrainPath(map, s.bestWeights, start2, goal2);
  assert.ok(
    gen2.terrainExposure[3] + gen2.terrainExposure[4] < (naive2.terrainExposure[3] + naive2.terrainExposure[4]) * 0.5,
    `Learned weights must generalize to new start→goal (seed=${seed})`
  );

  if (seed === 42) {
    const wStr = Array.from(s.bestWeights).map((v, i) => `${TERRAIN_TYPES[i].nameRu}=${v.toFixed(2)}`).join(', ');
    console.log(`[seed=42, пример «по дороге»] итераций=${s.iteration}, сходство=${(sim * 100).toFixed(0)}%, ${avgMs.toFixed(2)} мс/шаг`);
    console.log(`  Веса: ${wStr}`);
    console.log(`  Грязь+валуны: наивный A*=${naiveBadM.toFixed(1)} м → обученный A*=${learnedBadM.toFixed(1)} м (обобщение: ${(naive2.terrainExposure[3] + naive2.terrainExposure[4]).toFixed(1)} → ${(gen2.terrainExposure[3] + gen2.terrainExposure[4]).toFixed(1)} м)`);
  }
}

// 2. Противоположный стиль: если ученик сознательно едет напрямик (вездеход не боится грязи),
//    обученная модель НЕ выдумывает объезд по дороге
{
  const map = createTerrainMap({ seed: 42 });
  const straightDemo = planTerrainPath(map, new Float32Array([1, 1, 1, 1, 1]), map.defaultStart, map.defaultGoal);
  const learner = createTerrainLearner({ map, demoPath: straightDemo.path, seed: 42 });
  const s = learner.run();
  assert.ok(s.bestSimilarity > 0.9, 'Straight-line demo must reproduce straight path');
  console.log(`[пример «напрямик»] сходство=${(s.bestSimilarity * 100).toFixed(0)}%, длина=${s.modelPath.length} точек`);
}

// 3. Детерминизм
{
  const m1 = createTerrainMap({ seed: 17 });
  const m2 = createTerrainMap({ seed: 17 });
  assert.deepEqual(m1.terrain, m2.terrain);
  const demo = planTerrainPath(m1, new Float32Array([1, 2, 4, 9, 12]), m1.defaultStart, m1.defaultGoal).path;
  const r1 = createTerrainLearner({ map: m1, demoPath: demo, seed: 17 }).run();
  const r2 = createTerrainLearner({ map: m2, demoPath: demo, seed: 17 }).run();
  assert.deepEqual(r1.bestWeights, r2.bestWeights);
}

console.log('ALL terrain.js TESTS PASSED!');
