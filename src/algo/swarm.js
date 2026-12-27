/**
 * @fileoverview Групповое управление роботами: один против группы, 3 способа управления и анимация смены правила (гл. 6 «Рой»).
 * Чистый ES-модуль без DOM и Three.js; детерминированный ГПСЧ (Mulberry32), без Math.random.
 *
 * Сценарий: поле 90×64 м, 8 роботов (или 1 с энергией на 6 точек в режиме 'single'),
 * 16 точек осмотра, радиус связи R = 25 м (настраивается).
 *
 * Режимы createSwarmSim(params):
 * - mode: 'single' | 'centralized' | 'decentralized' | 'combined'
 * - robotCount: 8 (для 'single' принудительно 1)
 * - pointCount: 16
 * - radioRangeM: 25 (м)
 * - singleEnergyPoints: 6 (запас энергии одиночного робота в точках)
 * - robotSpeedMps: 6.0 (м/с)
 * - dt: 0.1 (с)
 * - seed: целое число (по умолчанию 42)
 *
 * Интерактивные события на объекте симуляции:
 * - failCenter() — вывести из строя центральное устройство управления
 * - failRobot(id) — вывести из строя робота id
 * - cutLink(i, j) / restoreLinks() — обрыв/восстановление ребра связи
 * - setRadioRange(rM) — изменить радиус связи R (м)
 *
 * Поля состояния (state):
 * - mode, activeControl ('centralized' | 'decentralized' | 'single'), done, stalled
 * - widthM, heightM, radioRangeM
 * - center: { x, y, alive }
 * - robots: Array<{ id, x, y, vx, vy, heading, alive, status, targetId, energy, maxEnergy, visitedCount }>
 * - points: Array<{ id, x, y, status, assignedTo, visits }>
 * - links: Array<[from, to, kind]> ('center' | 'peer')
 * - pulses: Array<{ fromX, fromY, toX, toY, progress, kind }>
 * - stats: { completed, time, messages, lost, duplicated }
 *
 * Анимация смены правила: createRuleUpdateAnim({ mode, robotCount=8 }) → { step(), run(), done, state }
 * Показывает обновление в 1 месте (центр) против 8 роботов по одному (децентрализованное).
 *
 * Единицы: метры (м), секунды (с), м/с, штуки (точки, сообщения).
 *
 * Что упрощено: 2D-поле без препятствий, мгновенные радиопакеты внутри радиуса R и идеальная локализация роботов.
 */

export const FIELD_W_M = 90;
export const FIELD_H_M = 64;
export const DEFAULT_ROBOTS = 8;
export const DEFAULT_POINTS = 16;
export const DEFAULT_RADIO_M = 25;
export const SINGLE_ENERGY_POINTS = 6;

export const SIMPLIFICATION =
  '2D-поле без препятствий, идеальная локализация и круговая зона связи радиуса R (в реальности рельеф и помехи искажают связь).';

// --- Детерминированный ГПСЧ (Mulberry32) ---
export function createRng(seed = 42) {
  let a = (seed >>> 0) || 1;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function linkKey(i, j) {
  return i < j ? `${i}:${j}` : `${j}:${i}`;
}

/**
 * Создаёт пошаговую симуляцию группы роботов.
 */
export function createSwarmSim(params = {}) {
  const {
    mode = 'centralized',
    robotCount: reqRobots = DEFAULT_ROBOTS,
    pointCount = DEFAULT_POINTS,
    radioRangeM: initRadioM = DEFAULT_RADIO_M,
    singleEnergyPoints = SINGLE_ENERGY_POINTS,
    robotSpeedMps = 6.5,
    dt = 0.1,
    maxTimeS = 140,
    seed = 42,
  } = params;

  const rng = createRng(seed);
  const robotCount = mode === 'single' ? 1 : reqRobots;
  const center = {
    x: FIELD_W_M * 0.5,
    y: FIELD_H_M * 0.5,
    alive: mode === 'centralized' || mode === 'combined',
  };

  // Размещаем 8 роботов по компактной дуге/решётке вокруг центра,
  // чтобы при R=25 м граф связи изначально был связным (каждый сосед ~15–20 м)
  const robots = [];
  if (robotCount === 1) {
    robots.push({
      id: 0,
      x: FIELD_W_M * 0.5,
      y: FIELD_H_M * 0.5,
      vx: 0,
      vy: 0,
      heading: 0,
      alive: true,
      status: 'idle', // 'idle' | 'moving' | 'stopped' | 'dead' | 'depleted'
      targetId: -1,
      energy: singleEnergyPoints,
      maxEnergy: singleEnergyPoints,
      visitedCount: 0,
      localDone: new Uint8Array(pointCount),
      localAssigned: new Int16Array(pointCount).fill(-1),
    });
  } else {
    for (let i = 0; i < robotCount; i++) {
      const angle = (i / robotCount) * Math.PI * 2 + (rng() - 0.5) * 0.15;
      const rad = 14 + (i % 2) * 5 + (rng() - 0.5) * 2;
      robots.push({
        id: i,
        x: Math.max(8, Math.min(FIELD_W_M - 8, center.x + Math.cos(angle) * rad)),
        y: Math.max(8, Math.min(FIELD_H_M - 8, center.y + Math.sin(angle) * rad)),
        vx: 0,
        vy: 0,
        heading: angle,
        alive: true,
        status: 'idle',
        targetId: -1,
        energy: pointCount + 4,
        maxEnergy: pointCount + 4,
        visitedCount: 0,
        localDone: new Uint8Array(pointCount),
        localAssigned: new Int16Array(pointCount).fill(-1),
      });
    }
  }

  // Генерируем 16 точек осмотра равномерно-стратифицированно по полю 4×4 + шум,
  // чтобы точки охватывали всю зону, а не сбивались в один угол
  const points = [];
  const gridCols = 4;
  const gridRows = Math.ceil(pointCount / gridCols);
  const padX = 7;
  const padY = 6;
  const cellW = (FIELD_W_M - padX * 2) / gridCols;
  const cellH = (FIELD_H_M - padY * 2) / gridRows;
  for (let i = 0; i < pointCount; i++) {
    const gc = i % gridCols;
    const gr = Math.floor(i / gridCols);
    const px = padX + (gc + 0.2 + rng() * 0.6) * cellW;
    const py = padY + (gr + 0.2 + rng() * 0.6) * cellH;
    points.push({
      id: i,
      x: px,
      y: py,
      status: 'pending', // 'pending' | 'assigned' | 'done'
      assignedTo: -1,
      visits: 0,
      visitedBy: [],
    });
  }

  const cutLinks = new Set();
  let radioRangeM = initRadioM;
  let activeControl = mode; // в 'combined' после failCenter переходит в 'decentralized'
  let auctionTimer = 0;
  const AUCTION_PERIOD = 0.4;

  const state = {
    mode,
    activeControl,
    done: false,
    stalled: false,
    widthM: FIELD_W_M,
    heightM: FIELD_H_M,
    radioRangeM,
    center,
    robots,
    points,
    links: [],
    pulses: [],
    stats: {
      completed: 0,
      time: 0,
      messages: 0,
      lost: 0,
      duplicated: 0,
    },
  };

  function emitPulse(fromX, fromY, toX, toY, kind = 'msg') {
    if (state.pulses.length < 48) {
      state.pulses.push({ fromX, fromY, toX, toY, progress: 0, kind });
    }
  }

  function isPeerConnected(a, b) {
    if (!a.alive || !b.alive || a.id === b.id) return false;
    if (cutLinks.has(linkKey(a.id, b.id))) return false;
    return Math.hypot(a.x - b.x, a.y - b.y) <= radioRangeM;
  }

  function rebuildLinks() {
    const links = [];
    if (activeControl === 'centralized' || (activeControl === 'combined' && center.alive)) {
      if (center.alive) {
        for (let i = 0; i < robots.length; i++) {
          if (robots[i].alive) links.push([-1, i, 'center']);
        }
      }
    }
    if (activeControl === 'decentralized' || activeControl === 'combined') {
      for (let i = 0; i < robots.length; i++) {
        for (let j = i + 1; j < robots.length; j++) {
          if (isPeerConnected(robots[i], robots[j])) {
            links.push([i, j, 'peer']);
          }
        }
      }
    }
    state.links = links;
  }

  // Находим связные компоненты графа соседей (для честного локального аукциона по соседям)
  function getConnectedComponents() {
    const visited = new Uint8Array(robots.length);
    const comps = [];
    for (let i = 0; i < robots.length; i++) {
      if (!robots[i].alive || visited[i]) continue;
      const comp = [];
      const q = [i];
      visited[i] = 1;
      while (q.length > 0) {
        const u = q.shift();
        comp.push(u);
        for (let v = 0; v < robots.length; v++) {
          if (!visited[v] && isPeerConnected(robots[u], robots[v])) {
            visited[v] = 1;
            q.push(v);
          }
        }
      }
      comps.push(comp);
    }
    return comps;
  }

  // Жадное централизованное распределение: ближайшая свободная пара (свободный робот, неназначенная точка)
  function runCentralizedAssign() {
    if (!center.alive) return;

    // Снимаем назначения с погибших роботов
    for (let p = 0; p < points.length; p++) {
      const pt = points[p];
      if (pt.status === 'assigned') {
        const r = robots[pt.assignedTo];
        if (!r || !r.alive) {
          pt.status = 'pending';
          pt.assignedTo = -1;
        }
      }
    }

    // Пока есть свободные живые роботы и неназначенные точки — назначаем жадно по расстоянию
    while (true) {
      let bestR = -1;
      let bestP = -1;
      let bestD = Infinity;
      for (let i = 0; i < robots.length; i++) {
        const r = robots[i];
        if (!r.alive || r.targetId !== -1 || r.energy <= 0) continue;
        for (let p = 0; p < points.length; p++) {
          const pt = points[p];
          if (pt.status !== 'pending') continue;
          const d = Math.hypot(pt.x - r.x, pt.y - r.y);
          if (d < bestD) {
            bestD = d;
            bestR = i;
            bestP = p;
          }
        }
      }
      if (bestR === -1) break;
      const r = robots[bestR];
      const pt = points[bestP];
      r.targetId = bestP;
      r.status = 'moving';
      pt.status = 'assigned';
      pt.assignedTo = bestR;
      state.stats.messages += 2; // запрос телеметрии + приказ от центра
      emitPulse(center.x, center.y, r.x, r.y, 'order');
    }
  }

  // Одиночный робот выбирает ближайшую точку, пока есть энергия
  function runSingleAssign() {
    const r = robots[0];
    if (!r.alive || r.targetId !== -1) return;
    if (r.energy <= 0) {
      r.status = 'depleted';
      return;
    }
    let bestP = -1;
    let bestD = Infinity;
    for (let p = 0; p < points.length; p++) {
      if (points[p].status === 'done') continue;
      const d = Math.hypot(points[p].x - r.x, points[p].y - r.y);
      if (d < bestD) {
        bestD = d;
        bestP = p;
      }
    }
    if (bestP !== -1) {
      r.targetId = bestP;
      r.status = 'moving';
      points[bestP].status = 'assigned';
      points[bestP].assignedTo = 0;
    }
  }

  // Децентрализованный аукцион по соседям (внутри каждой связной компоненты)
  function runDecentralizedAuction() {
    const comps = getConnectedComponents();

    // Подсчёт обмена сообщениями по активным рёбрам (gossip/аукцион)
    for (let i = 0; i < robots.length; i++) {
      for (let j = i + 1; j < robots.length; j++) {
        if (isPeerConnected(robots[i], robots[j])) {
          state.stats.messages += 1;
          emitPulse(robots[i].x, robots[i].y, robots[j].x, robots[j].y, 'bid');
        }
      }
    }

    for (let c = 0; c < comps.length; c++) {
      const comp = comps[c];
      // 1. Синхронизируем знания о выполненных точках внутри связной компоненты
      const compDone = new Uint8Array(pointCount);
      for (let k = 0; k < comp.length; k++) {
        const r = robots[comp[k]];
        for (let p = 0; p < pointCount; p++) {
          if (r.localDone[p]) compDone[p] = 1;
        }
      }
      for (let k = 0; k < comp.length; k++) {
        const r = robots[comp[k]];
        r.localDone.set(compDone);
        // Если цель робота уже известна компоненте как выполненная — сбрасываем
        if (r.targetId !== -1 && compDone[r.targetId]) {
          r.targetId = -1;
          r.status = 'idle';
        }
      }

      // 2. Текущие активные цели живых роботов этой компоненты
      const claimed = new Uint8Array(pointCount);
      for (let k = 0; k < comp.length; k++) {
        const r = robots[comp[k]];
        if (r.targetId !== -1) claimed[r.targetId] = 1;
      }

      // 3. Аукцион: свободные роботы делают ставки (цена = расстояние) на все точки,
      //    которые НЕ выполнены по локальному знанию компоненты и не заняты живым соседом в компоненте!
      //    Если сеть распалась на 2 компоненты, другая компонента не знает про чужие цели и выполненные точки →
      //    обе компоненты могут выиграть одну и ту же точку (дублирование!).
      while (true) {
        let bestR = -1;
        let bestP = -1;
        let bestBid = Infinity;
        for (let k = 0; k < comp.length; k++) {
          const r = robots[comp[k]];
          if (r.targetId !== -1 || r.energy <= 0) continue;
          for (let p = 0; p < pointCount; p++) {
            if (compDone[p] || claimed[p]) continue;
            const bid = Math.hypot(points[p].x - r.x, points[p].y - r.y);
            if (bid < bestBid) {
              bestBid = bid;
              bestR = comp[k];
              bestP = p;
            }
          }
        }
        if (bestR === -1) break;
        const winner = robots[bestR];
        winner.targetId = bestP;
        winner.status = 'moving';
        claimed[bestP] = 1;
        if (points[bestP].status === 'pending') {
          points[bestP].status = 'assigned';
          points[bestP].assignedTo = bestR;
        }
        // Доп. сообщение о победе в аукционе
        if (comp.length > 1) state.stats.messages += comp.length - 1;
      }
    }
  }

  function syncGlobalKnowledgeToPeers() {
    // При переключении combined → decentralized роботы уже знают о ранее выполненных точках
    for (let i = 0; i < robots.length; i++) {
      const r = robots[i];
      for (let p = 0; p < pointCount; p++) {
        if (points[p].status === 'done') r.localDone[p] = 1;
      }
    }
  }

  // --- Интерактивные управляющие воздействия ---
  function failCenter() {
    if (!center.alive) return;
    center.alive = false;
    if (mode === 'combined') {
      // Комбинированное управление: при отказе центра включается децентрализованный аукцион!
      syncGlobalKnowledgeToPeers();
      activeControl = 'decentralized';
      state.activeControl = activeControl;
      auctionTimer = AUCTION_PERIOD;
    }
    rebuildLinks();
  }

  function failRobot(id) {
    const r = robots[id];
    if (!r || !r.alive) return;
    r.alive = false;
    r.status = 'dead';
    r.vx = 0;
    r.vy = 0;
    const lostPt = r.targetId;
    r.targetId = -1;
    if (lostPt !== -1 && points[lostPt].status === 'assigned' && points[lostPt].assignedTo === id) {
      points[lostPt].status = 'pending';
      points[lostPt].assignedTo = -1;
    }
    auctionTimer = AUCTION_PERIOD;
    rebuildLinks();
  }

  function cutLink(i, j) {
    cutLinks.add(linkKey(i, j));
    rebuildLinks();
  }

  function restoreLinks() {
    cutLinks.clear();
    rebuildLinks();
  }

  function setRadioRange(rM) {
    radioRangeM = Math.max(0, rM);
    state.radioRangeM = radioRangeM;
    rebuildLinks();
  }

  // Первичная раздача задач
  rebuildLinks();
  if (mode === 'single') {
    runSingleAssign();
  } else if (mode === 'centralized' || mode === 'combined') {
    runCentralizedAssign();
  } else {
    runDecentralizedAuction();
  }

  function updateLostCount() {
    let remaining = 0;
    for (let p = 0; p < pointCount; p++) {
      if (points[p].status !== 'done') remaining++;
    }
    state.stats.lost = remaining;
  }

  function step() {
    if (state.done) return state;

    state.stats.time += dt;
    auctionTimer += dt;

    // Обновляем визуальные импульсы
    for (let i = state.pulses.length - 1; i >= 0; i--) {
      state.pulses[i].progress += dt * 2.5;
      if (state.pulses[i].progress >= 1) state.pulses.splice(i, 1);
    }

    // Движение роботов
    let anyMoving = false;
    for (let i = 0; i < robots.length; i++) {
      const r = robots[i];
      if (!r.alive) continue;
      if (r.targetId === -1) {
        r.vx = 0;
        r.vy = 0;
        if (mode === 'centralized' && !center.alive) {
          r.status = 'stopped';
        } else if (r.energy <= 0) {
          r.status = 'depleted';
        } else {
          r.status = 'idle';
        }
        continue;
      }

      const pt = points[r.targetId];
      const dx = pt.x - r.x;
      const dy = pt.y - r.y;
      const dist = Math.hypot(dx, dy);

      // Локальное уклонение между роботами (в комбинированном и децентрализованном режимах)
      let sepX = 0;
      let sepY = 0;
      if (mode === 'combined' || mode === 'decentralized') {
        for (let j = 0; j < robots.length; j++) {
          if (i === j || !robots[j].alive) continue;
          const ox = r.x - robots[j].x;
          const oy = r.y - robots[j].y;
          const od = Math.hypot(ox, oy);
          if (od > 1e-4 && od < 3.2) {
            const push = (3.2 - od) / 3.2;
            sepX += (ox / od) * push * 2.2;
            sepY += (oy / od) * push * 2.2;
          }
        }
      }

      const stepDist = robotSpeedMps * dt;
      if (dist <= stepDist + 0.5) {
        // Прибыли в точку осмотра
        r.x = pt.x;
        r.y = pt.y;
        r.vx = 0;
        r.vy = 0;
        r.energy = Math.max(0, r.energy - 1);
        r.visitedCount++;
        r.localDone[pt.id] = 1;

        if (pt.visits === 0) {
          pt.status = 'done';
          pt.assignedTo = -1;
          state.stats.completed++;
        } else {
          // Повторный визит в уже выполненную точку → дублирование!
          state.stats.duplicated++;
        }
        pt.visits++;
        pt.visitedBy.push(r.id);

        if (activeControl === 'centralized' && center.alive) {
          state.stats.messages += 1; // доклад центру о выполнении
          emitPulse(r.x, r.y, center.x, center.y, 'done');
        } else if (activeControl === 'combined' && center.alive) {
          state.stats.messages += 1;
          emitPulse(r.x, r.y, center.x, center.y, 'done');
        }

        r.targetId = -1;
        r.status = (mode === 'centralized' && !center.alive)
          ? 'stopped'
          : r.energy <= 0
            ? 'depleted'
            : 'idle';
      } else {
        const dirX = dx / dist;
        const dirY = dy / dist;
        const mvX = dirX * robotSpeedMps + sepX;
        const mvY = dirY * robotSpeedMps + sepY;
        const mvLen = Math.hypot(mvX, mvY) || 1;
        const spd = Math.min(robotSpeedMps, mvLen);
        r.vx = (mvX / mvLen) * spd;
        r.vy = (mvY / mvLen) * spd;
        r.x = Math.max(1, Math.min(FIELD_W_M - 1, r.x + r.vx * dt));
        r.y = Math.max(1, Math.min(FIELD_H_M - 1, r.y + r.vy * dt));
        r.heading = Math.atan2(r.vy, r.vx);
        r.status = 'moving';
        anyMoving = true;
      }
    }

    // Назначение новых целей
    if (mode === 'single') {
      runSingleAssign();
    } else if (activeControl === 'centralized' || (activeControl === 'combined' && center.alive)) {
      if (center.alive) runCentralizedAssign();
    } else if (activeControl === 'decentralized') {
      if (auctionTimer >= AUCTION_PERIOD) {
        auctionTimer = 0;
        runDecentralizedAuction();
      }
    }

    rebuildLinks();

    // Проверка завершения или остановки
    let stillMoving = anyMoving;
    for (let i = 0; i < robots.length; i++) {
      if (robots[i].alive && robots[i].targetId !== -1) {
        stillMoving = true;
        break;
      }
    }

    // В децентрализованном режиме при разрыве связи робот может ещё доезжать дублирующую точку;
    // заканчиваем, когда ВСЕ живые роботы завершили свои локальные списки или всё выполнено
    let allLocalDone = true;
    for (let i = 0; i < robots.length; i++) {
      if (!robots[i].alive || robots[i].energy <= 0) continue;
      if (activeControl === 'decentralized') {
        for (let p = 0; p < pointCount; p++) {
          if (!robots[i].localDone[p]) {
            allLocalDone = false;
            break;
          }
        }
      }
    }

    const allGlobalDone = state.stats.completed >= pointCount;

    if (mode === 'single') {
      if (allGlobalDone || (!stillMoving && robots[0].energy <= 0)) {
        updateLostCount();
        state.stalled = !allGlobalDone;
        state.done = true;
      }
    } else if (mode === 'centralized') {
      if (allGlobalDone) {
        state.stats.lost = 0;
        state.done = true;
      } else if (!center.alive && !stillMoving) {
        // Центр выведен из строя → роботы доехали текущую точку и встали!
        updateLostCount();
        state.stalled = true;
        state.done = true;
      }
    } else {
      // decentralized / combined
      const aliveCount = robots.filter((r) => r.alive && r.energy > 0).length;
      if (aliveCount === 0) {
        updateLostCount();
        state.stalled = !allGlobalDone;
        state.done = true;
      } else if (activeControl === 'combined' && allGlobalDone) {
        state.stats.lost = 0;
        state.done = true;
      } else if (activeControl === 'decentralized' && allGlobalDone && !stillMoving && allLocalDone) {
        state.stats.lost = 0;
        state.done = true;
      }
    }

    if (state.stats.time >= maxTimeS) {
      updateLostCount();
      state.done = true;
    }

    return state;
  }

  function run() {
    while (!state.done) step();
    return state;
  }

  return {
    step,
    run,
    failCenter,
    failRobot,
    cutLink,
    restoreLinks,
    setRadioRange,
    get done() { return state.done; },
    state,
  };
}

/**
 * Анимация «Сменить правило взаимодействия»: 1 место (центр) против 8 роботов по одному.
 * Иллюстрирует учебник [уч. 133]: в децентрализованной системе сложнее менять алгоритмы.
 */
export function createRuleUpdateAnim({
  mode = 'decentralized',
  robotCount = DEFAULT_ROBOTS,
  updateDurationPerNodeS = 0.6,
  dt = 0.05,
} = {}) {
  const isCentral = mode === 'centralized';
  const isCombined = mode === 'combined';
  const nodesToUpdate = isCentral ? 1 : isCombined ? 1 : robotCount;

  const versions = new Uint8Array(robotCount); // 0 = старое правило, 1 = новое правило
  const state = {
    mode,
    robotCount,
    nodesToUpdate,
    centerVersion: 0,
    robotVersions: versions,
    updatingIndex: isCentral || isCombined ? -1 : 0, // -1 = центр, 0..N-1 = конкретный робот
    nodeProgress: 0, // 0..1 для текущего узла
    updatedCount: 0,
    elapsedS: 0,
    mixedVersionTimeS: 0, // сколько времени в группе одновременно работали старое и новое правила
    done: false,
  };

  function step() {
    if (state.done) return state;
    state.elapsedS += dt;
    state.nodeProgress += dt / updateDurationPerNodeS;

    // Есть ли рассогласование версий среди роботов
    let hasOld = false;
    let hasNew = false;
    for (let i = 0; i < robotCount; i++) {
      if (versions[i] === 0) hasOld = true;
      else hasNew = true;
    }
    if (hasOld && hasNew) {
      state.mixedVersionTimeS += dt;
    }

    if (state.nodeProgress >= 1) {
      state.nodeProgress = 0;
      if (isCentral || isCombined) {
        state.centerVersion = 1;
        versions.fill(1);
        state.updatedCount = 1;
        state.done = true;
      } else {
        versions[state.updatingIndex] = 1;
        state.updatedCount++;
        state.updatingIndex++;
        if (state.updatingIndex >= robotCount) {
          state.done = true;
        }
      }
    }
    return state;
  }

  function run() {
    while (!state.done) step();
    return state;
  }

  return {
    step,
    run,
    get done() { return state.done; },
    state,
  };
}
