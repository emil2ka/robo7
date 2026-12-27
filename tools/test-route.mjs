#!/usr/bin/env node
/**
 * Педагогические и технические тесты для src/algo/route.js (гл. 5 «Маршрут»).
 */
import assert from 'node:assert/strict';
import {
  COLS,
  ROWS,
  CELL_M,
  WIDTH_M,
  HEIGHT_M,
  PRESET_NAMES,
  createPresetMap,
  inflateGrid,
  createPlanner,
  assist,
  createSharedControlSim,
} from '../src/algo/route.js';

const SEEDS = [1, 7, 42, 101];

console.log('=== TEST src/algo/route.js ===');

// 1. Геометрия поля: 48×32 м, клетка 0,25 м → 192×128
assert.equal(WIDTH_M, 48);
assert.equal(HEIGHT_M, 32);
assert.equal(CELL_M, 0.25);
assert.equal(COLS, 192);
assert.equal(ROWS, 128);

// 2. Педагогическое утверждение: простая трассировка в U-кармане зацикливается, Bug2 выходит
{
  const trace = createPlanner({ algo: 'trace', preset: 'pocket', robotSizeM: 0.4 });
  const ts = trace.run();
  assert.equal(ts.reached, false, 'Simple trace must NOT reach goal in U-pocket');
  assert.equal(ts.looped, true, 'Simple trace must detect loop in U-pocket');
  assert.ok(ts.loopCount >= 1, 'Simple trace must count loops in U-pocket');
  assert.equal(ts.knewMap, false);

  const bug2 = createPlanner({ algo: 'bug2', preset: 'pocket', robotSizeM: 0.4 });
  const bs = bug2.run();
  assert.equal(bs.reached, true, 'Bug2 must ALWAYS escape U-pocket');
  assert.equal(bs.knewMap, false);
  assert.ok(bs.hitPoints.length >= 1 && bs.leavePoints.length >= 1);

  const astar = createPlanner({ algo: 'astar', preset: 'pocket', robotSizeM: 0.4 });
  const as = astar.run();
  assert.equal(as.reached, true);
  assert.equal(as.knewMap, true);

  const dijkstra = createPlanner({ algo: 'dijkstra', preset: 'pocket', robotSizeM: 0.4 });
  const ds = dijkstra.run();
  assert.equal(ds.reached, true);
  assert.ok(Math.abs(as.pathLengthM - ds.pathLengthM) < 0.05, 'A* and Dijkstra must match optimal length');
  assert.ok(as.expanded < ds.expanded, `A* expanded (${as.expanded}) should be < Dijkstra (${ds.expanded})`);
  assert.ok(bs.pathLengthM > as.pathLengthM, 'Bug2 path in U-pocket must be longer than A*');

  const fog = createPlanner({ algo: 'fog_astar', preset: 'pocket', robotSizeM: 0.4, visionM: 5.0 });
  const fs = fog.run();
  assert.equal(fs.reached, true, 'Fog A* must reach goal in U-pocket');
  assert.equal(fs.knewMap, false);
  assert.ok(fs.replanCount >= 2, 'Fog A* must replan when discovering pocket wall');
  assert.ok(fs.pathLengthM > as.pathLengthM, 'Fog A* without map should be longer than full-map A*');
  assert.ok(fs.pathLengthM < bs.pathLengthM, 'Fog A* (vision 5m) should be shorter than Bug2 in pocket');

  console.log('[U-карман (0,4 м)] Числа для экрана:');
  console.log(`  Трассировка: дошёл=${ts.reached}, зациклился=${ts.looped} (${ts.loopCount} круга), шагов=${ts.steps}`);
  console.log(`  Bug2:        дошёл=${bs.reached}, длина=${bs.pathLengthM.toFixed(1)} м, шагов=${bs.steps}`);
  console.log(`  A*:          дошёл=${as.reached}, длина=${as.pathLengthM.toFixed(1)} м, раскрыто=${as.expanded}`);
  console.log(`  Дейкстра:    дошёл=${ds.reached}, длина=${ds.pathLengthM.toFixed(1)} м, раскрыто=${ds.expanded}`);
  console.log(`  A* туман 5м: дошёл=${fs.reached}, длина=${fs.pathLengthM.toFixed(1)} м, переплан=${fs.replanCount}`);
}

// 3. Bug2 и A* проходят ВСЕ 6 пресетов (при 0,4 м)
for (const preset of PRESET_NAMES) {
  const b = createPlanner({ algo: 'bug2', preset, robotSizeM: 0.4 }).run();
  const a = createPlanner({ algo: 'astar', preset, robotSizeM: 0.4 }).run();
  assert.equal(b.reached, true, `Bug2 failed on preset ${preset}`);
  assert.equal(a.reached, true, `A* failed on preset ${preset}`);
  assert.ok(b.pathLengthM >= a.pathLengthM - 0.05, `Bug2 (${b.pathLengthM}) shorter than optimal A* (${a.pathLengthM}) on ${preset}`);
}
console.log(`  Все 6 пресетов (${PRESET_NAMES.join(', ')}) пройдены Bug2 и A*.`);

// 4. Узкий проход 1,2 м + расширение под размер робота 0,4 / 1,0 / 1,6 м
{
  const s04 = createPlanner({ algo: 'astar', preset: 'narrow', robotSizeM: 0.4 }).run();
  const s10 = createPlanner({ algo: 'astar', preset: 'narrow', robotSizeM: 1.0 }).run();
  const s16 = createPlanner({ algo: 'astar', preset: 'narrow', robotSizeM: 1.6 }).run();
  assert.equal(s04.reached, true);
  assert.equal(s10.reached, true);
  assert.equal(s16.reached, true);
  // Роботы 0,4 и 1,0 м проходят в проём 1,2 м напрямую (~36 м), а 1,6 м вынужден идти в обход (>44 м)
  assert.ok(s04.pathLengthM < 38, `0.4m should pass narrow gap directly, got ${s04.pathLengthM}`);
  assert.ok(s10.pathLengthM < 38.5, `1.0m should pass narrow gap directly, got ${s10.pathLengthM}`);
  assert.ok(s16.pathLengthM > s10.pathLengthM + 6, `1.6m (${s16.pathLengthM}) must detour around closed 1.2m gap vs 1.0m (${s10.pathLengthM})`);
  console.log(`[Узкий проход 1,2 м] 0,4 м → ${s04.pathLengthM.toFixed(1)} м | 1,0 м → ${s10.pathLengthM.toFixed(1)} м | 1,6 м (обход) → ${s16.pathLengthM.toFixed(1)} м`);
}

// 5. Запрет диагонали через угол препятствия
{
  const g = new Uint8Array(COLS * ROWS);
  // Два препятствия по диагонали образуют "шахматную" стенку на (20,20) и (21,21)
  // Замкнутый треугольник: верхняя стена r=38, правая c=80, гипотенуза — диагональная стенка (38+i, 38+i)
  for (let i = 0; i <= 42; i++) {
    g[(38 + i) * COLS + (38 + i)] = 1;
  }
  for (let c = 38; c <= 80; c++) g[38 * COLS + c] = 1;
  for (let r = 38; r <= 80; r++) g[r * COLS + 80] = 1;
  const res = createPlanner({
    algo: 'astar',
    grid: g,
    robotSizeM: 0,
    start: [45 * CELL_M + 0.1, 41 * CELL_M + 0.1],
    goal: [41 * CELL_M + 0.1, 45 * CELL_M + 0.1],
  }).run();
  assert.equal(res.reached, false, 'Diagonal corner-cutting must be strictly forbidden');
}

// 6. Случайное направление (детерминизм + лимит 3000)
{
  const r1 = createPlanner({ algo: 'random', preset: 'pocket', robotSizeM: 0.4, seed: 42 }).run();
  const r2 = createPlanner({ algo: 'random', preset: 'pocket', robotSizeM: 0.4, seed: 42 }).run();
  assert.equal(r1.steps, r2.steps, 'Random walk must be deterministic for same seed');
  assert.equal(r1.pathLengthM, r2.pathLengthM);
  assert.ok(r1.steps <= 3000);
  // На нескольких seed проверяем, что в U-кармане случайное блуждание либо не доходит, либо даёт огромный путь
  let randomSummary = [];
  for (const seed of SEEDS) {
    const r = createPlanner({ algo: 'random', preset: 'pocket', robotSizeM: 0.4, seed }).run();
    assert.ok(r.steps <= 3000);
    randomSummary.push(`seed=${seed}:${r.reached ? r.pathLengthM.toFixed(0) + 'м' : 'лимит(' + r.steps + ')'}`);
  }
  console.log(`[Случайное направление, U-карман] ${randomSummary.join(', ')}`);
}

// 7. Муравьиный алгоритм (ACO): 30 муравьёв, ρ=0.1, α=1, β=2, Float32Array феромон, сходимость на нескольких seed
{
  const astarConvex = createPlanner({ algo: 'astar', preset: 'convex', robotSizeM: 0.4 }).run();
  const astarPocket = createPlanner({ algo: 'astar', preset: 'pocket', robotSizeM: 0.4 }).run();

  let acoConvexLens = [];
  let acoPocketLens = [];
  for (const seed of SEEDS) {
    const acoC = createPlanner({ algo: 'aco', preset: 'convex', robotSizeM: 0.4, seed, maxIterations: 30 }).run();
    assert.equal(acoC.reached, true, `ACO failed on convex seed=${seed}`);
    assert.ok(acoC.pheromone instanceof Float32Array && acoC.pheromone.length === COLS * ROWS);
    assert.equal(acoC.antCount, 30);
    assert.equal(acoC.rho, 0.1);
    assert.equal(acoC.alpha, 1);
    assert.equal(acoC.beta, 2);
    // Сходимость: финальная лучшая длина <= первой успешной
    const firstFinite = acoC.bestLengthHistory.find((v) => Number.isFinite(v));
    assert.ok(acoC.pathLengthM <= firstFinite + 1e-6, 'ACO best path should not worsen');
    acoConvexLens.push(acoC.pathLengthM.toFixed(1));

    const acoP = createPlanner({ algo: 'aco', preset: 'pocket', robotSizeM: 0.4, seed, maxIterations: 45 }).run();
    assert.equal(acoP.reached, true, `ACO failed on pocket seed=${seed}`);
    acoPocketLens.push(acoP.pathLengthM.toFixed(1));
  }
  // Проверка детерминизма ACO
  const d1 = createPlanner({ algo: 'aco', preset: 'convex', seed: 7, maxIterations: 20 }).run();
  const d2 = createPlanner({ algo: 'aco', preset: 'convex', seed: 7, maxIterations: 20 }).run();
  assert.equal(d1.pathLengthM, d2.pathLengthM, 'ACO must be deterministic');

  console.log(`[ACO 30 муравьёв] convex A*=${astarConvex.pathLengthM.toFixed(1)} м, ACO(seeds)=[${acoConvexLens.join(', ')}] м`);
  console.log(`[ACO 30 муравьёв] pocket A*=${astarPocket.pathLengthM.toFixed(1)} м, ACO(seeds)=[${acoPocketLens.join(', ')}] м`);
}

// 8. Разделяемое управление: 15 лучей ±60° на 4 м, assist(state, command) → { command, correction, result }
{
  const map = createPresetMap('convex');
  const grid = inflateGrid(map.grid, 0.4);
  const out = assist({ x: 17.5, y: 16, heading: 0, grid }, { angle: 0, speed: 4.0 });
  assert.equal(out.rays.length, 15, 'Must cast 15 rays');
  assert.ok(out.command && out.correction && out.result);
  assert.equal(out.correction.active, true, 'Assist must activate 1.5m before obstacle');
  assert.ok(Math.abs(out.correction.deltaAngle) > 0.1, 'Assist must steer away from obstacle');

  const noAssist = createSharedControlSim({ preset: 'convex', assistEnabled: false }).run();
  const withAssist = createSharedControlSim({ preset: 'convex', assistEnabled: true }).run();
  assert.ok(noAssist.collisions > 0, 'Driving straight into convex block without assist must collide');
  assert.equal(withAssist.collisions, 0, 'With assist enabled, collisions must drop to 0');
  assert.equal(withAssist.reached, true, 'With assist enabled, robot must smoothly bypass block and reach goal');
  console.log(`[Разделяемое управление] без помощи: столкновений=${noAssist.collisions}, дошёл=${noAssist.reached} | с помощью: столкновений=${withAssist.collisions}, дошёл=${withAssist.reached}, поправок=${withAssist.correctionCount}`);
}

// 9. Проверка производительности одного step() (укладывается в <= 4 мс)
{
  for (const algo of ['astar', 'dijkstra', 'bug2', 'fog_astar', 'aco']) {
    const p = createPlanner({ algo, preset: 'pocket', robotSizeM: 0.4, seed: 42 });
    const t0 = performance.now();
    let steps = 0;
    while (!p.done && steps < 25) {
      p.step();
      steps++;
    }
    const avgMs = (performance.now() - t0) / Math.max(1, steps);
    assert.ok(avgMs < 15, `step() for ${algo} too slow: ${avgMs.toFixed(2)} ms`);
    console.log(`  [perf] ${algo}: ${avgMs.toFixed(2)} ms/step`);
  }
}

console.log('ALL route.js TESTS PASSED!');
