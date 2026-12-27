#!/usr/bin/env node
/**
 * Педагогические и технические тесты для src/algo/swarm.js (гл. 6 «Рой»).
 */
import assert from 'node:assert/strict';
import {
  DEFAULT_ROBOTS,
  DEFAULT_POINTS,
  DEFAULT_RADIO_M,
  SINGLE_ENERGY_POINTS,
  createSwarmSim,
  createRuleUpdateAnim,
} from '../src/algo/swarm.js';

const SEEDS = [1, 7, 42, 101];

console.log('=== TEST src/algo/swarm.js ===');
assert.equal(DEFAULT_ROBOTS, 8);
assert.equal(DEFAULT_POINTS, 16);
assert.equal(DEFAULT_RADIO_M, 25);
assert.equal(SINGLE_ENERGY_POINTS, 6);

// 1. Один робот (энергия на 6 точек) не справляется с 16 точками; группа из 8 — справляется
for (const seed of SEEDS) {
  const single = createSwarmSim({ mode: 'single', seed }).run();
  assert.equal(single.stats.completed, 6, `Single robot must complete exactly 6 points (seed=${seed})`);
  assert.equal(single.stats.lost, 10, `Single robot must leave 10 points lost (seed=${seed})`);
  assert.equal(single.stalled, true);

  const cent = createSwarmSim({ mode: 'centralized', seed }).run();
  assert.equal(cent.stats.completed, 16, `Centralized 8 robots must complete all 16 points (seed=${seed})`);
  assert.equal(cent.stats.lost, 0);
  assert.equal(cent.stats.duplicated, 0);

  const decent = createSwarmSim({ mode: 'decentralized', seed }).run();
  assert.equal(decent.stats.completed, 16, `Decentralized 8 robots must complete all 16 points (seed=${seed})`);
  assert.equal(decent.stats.lost, 0);

  const comb = createSwarmSim({ mode: 'combined', seed }).run();
  assert.equal(comb.stats.completed, 16, `Combined 8 robots must complete all 16 points (seed=${seed})`);
  assert.equal(comb.stats.lost, 0);

  if (seed === 42) {
    console.log('[Штатная работа, 16 точек, R=25 м, seed=42]:');
    console.log(`  Один робот (энергия 6): выполнено=${single.stats.completed}/16, потеряно=${single.stats.lost}, время=${single.stats.time.toFixed(1)} с`);
    console.log(`  Централизованное:       выполнено=${cent.stats.completed}/16, время=${cent.stats.time.toFixed(1)} с, сообщений=${cent.stats.messages}, дублей=${cent.stats.duplicated}`);
    console.log(`  Децентрализованное:     выполнено=${decent.stats.completed}/16, время=${decent.stats.time.toFixed(1)} с, сообщений=${decent.stats.messages}, дублей=${decent.stats.duplicated}`);
    console.log(`  Комбинированное:        выполнено=${comb.stats.completed}/16, время=${comb.stats.time.toFixed(1)} с, сообщений=${comb.stats.messages}, дублей=${comb.stats.duplicated}`);
  }
}

// 2. Отказ центра: централизованное — роботы доезжают ТОЛЬКО текущую точку и встают;
//    комбинированное — переходит на аукцион и доводит до 16/16!
for (const seed of SEEDS) {
  const cent = createSwarmSim({ mode: 'centralized', seed });
  // Сразу после старта (t = 0.2 с) выводим центральное устройство из строя
  for (let i = 0; i < 2; i++) cent.step();
  const doneAtFail = cent.state.stats.completed;
  const activeAtFail = cent.state.robots.filter((r) => r.alive && r.targetId !== -1).length;
  cent.failCenter();
  const cs = cent.run();
  assert.equal(
    cs.stats.completed,
    doneAtFail + activeAtFail,
    `Centralized after center failure must finish ONLY current targets (${doneAtFail}+${activeAtFail}), got ${cs.stats.completed}`
  );
  assert.ok(cs.stats.completed <= 8, `Expected <= 8 completed, got ${cs.stats.completed}`);
  assert.equal(cs.stats.lost, 16 - cs.stats.completed);
  assert.equal(cs.stalled, true);

  const comb = createSwarmSim({ mode: 'combined', seed });
  for (let i = 0; i < 2; i++) comb.step();
  comb.failCenter();
  const ms = comb.run();
  assert.equal(ms.activeControl, 'decentralized', 'Combined must fall back to decentralized auction');
  assert.equal(ms.stats.completed, 16, `Combined after center failure must still complete all 16 points (seed=${seed})`);
  assert.equal(ms.stats.lost, 0);

  if (seed === 42) {
    console.log('[Отказ центрального устройства управления (t=0.2 с), seed=42]:');
    console.log(`  Централизованное: выполнено=${cs.stats.completed}/16, потеряно=${cs.stats.lost} (доехали текущую и встали)`);
    console.log(`  Комбинированное:  выполнено=${ms.stats.completed}/16, потеряно=${ms.stats.lost}, время=${ms.stats.time.toFixed(1)} с (перешли на аукцион)`);
  }
}

// 3. Децентрализованное: отказ робота → соседи переразыгрывают его точки и выполняют 16/16
for (const seed of SEEDS) {
  const dec = createSwarmSim({ mode: 'decentralized', seed });
  for (let i = 0; i < 15; i++) dec.step();
  dec.failRobot(0);
  dec.failRobot(3);
  const ds = dec.run();
  assert.equal(ds.stats.completed, 16, `Decentralized must recover after 2 robot failures (seed=${seed})`);
  assert.equal(ds.stats.lost, 0);
  if (seed === 42) {
    console.log(`[Децентрализованное + отказ 2 роботов, seed=42]: выполнено=${ds.stats.completed}/16, время=${ds.stats.time.toFixed(1)} с`);
  }
}

// 4. Децентрализованное: обрыв связи (малый R) → распад сети и дублирование точек!
{
  const decCut = createSwarmSim({ mode: 'decentralized', radioRangeM: 25, seed: 42 });
  // Сразу режем радиус связи до 8 м — роботы распадаются на изолированные кластеры
  decCut.setRadioRange(8);
  const ds = decCut.run();
  assert.equal(ds.stats.completed, 16);
  assert.ok(ds.stats.duplicated > 0, `Network partition must cause duplicated visits, got ${ds.stats.duplicated}`);
  console.log(`[Децентрализованное + обрыв связи R=8 м]: выполнено=${ds.stats.completed}/16, продублировано=${ds.stats.duplicated} визитов`);
}

// 5. Анимация «Сменить правило взаимодействия»: 1 место против 8 роботов
{
  const aCent = createRuleUpdateAnim({ mode: 'centralized', robotCount: 8 }).run();
  const aDec = createRuleUpdateAnim({ mode: 'decentralized', robotCount: 8 }).run();
  assert.equal(aCent.nodesToUpdate, 1);
  assert.equal(aDec.nodesToUpdate, 8);
  assert.ok(aDec.elapsedS > aCent.elapsedS * 6, 'Decentralized rule update must be ~8x slower');
  assert.equal(aCent.mixedVersionTimeS, 0, 'Centralized update has no mixed-version period');
  assert.ok(aDec.mixedVersionTimeS > 2, 'Decentralized update has extended mixed-version period');
  console.log(`[Смена правила 1 против 8] центр: ${aCent.nodesToUpdate} узел, ${aCent.elapsedS.toFixed(1)} с (рассогл. ${aCent.mixedVersionTimeS.toFixed(1)} с) | децентр.: ${aDec.nodesToUpdate} узлов, ${aDec.elapsedS.toFixed(1)} с (рассогл. ${aDec.mixedVersionTimeS.toFixed(1)} с)`);
}

// 6. Детерминизм и производительность step()
{
  const s1 = createSwarmSim({ mode: 'decentralized', seed: 77 }).run();
  const s2 = createSwarmSim({ mode: 'decentralized', seed: 77 }).run();
  assert.deepEqual(s1.stats, s2.stats, 'Swarm sim must be deterministic');

  const perfSim = createSwarmSim({ mode: 'decentralized', seed: 42 });
  const t0 = performance.now();
  let steps = 0;
  while (!perfSim.done && steps < 200) {
    perfSim.step();
    steps++;
  }
  const avgMs = (performance.now() - t0) / steps;
  assert.ok(avgMs < 4, `swarm step() too slow: ${avgMs.toFixed(3)} ms`);
  console.log(`  [perf] swarm decentralized: ${avgMs.toFixed(3)} ms/step`);
}

console.log('ALL swarm.js TESTS PASSED!');
