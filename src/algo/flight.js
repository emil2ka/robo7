/**
 * @fileoverview Полёт точечного БПЛА (3 вида управления) и оптика/координаты оператора (гл. 4 «Пульт оператора»).
 * Чистый ES-модуль без DOM и Three.js; детерминированный ГПСЧ (Mulberry32), без Math.random.
 *
 * 1) createFlightSim(params) — модель точечного БПЛА:
 *    - airspeedMps: 25 (м/с)
 *    - windSpeedMps: 0..10 (м/с), windDirRad (по умолчанию π/2 — боковой ветер)
 *    - start: [0, 0], waypoints: 3 точки маршрута (по умолчанию [[260, 0], [520, 140], [780, 40]])
 *    - mode: 'uncontrolled' | 'remote' | 'auto'
 *      - 'uncontrolled': курс фиксирован на старте, обратной связи нет, ветер уносит
 *      - 'remote': дистанционный с задержкой радиоканала delayS (0.1 / 0.5 / 1.5 с);
 *        поддерживает ручную команду step(userTurnCmd) и автопилот-ученик (autoOperator=true) для автопоказа;
 *        при 1,5 с возникает раскачка (PIO, K·τ > π/2)
 *      - 'auto': ПИД по курсу (Kp=1.2, Ki=0.05, Kd=0.3) + ведение по линии маршрута; компенсирует ветер
 *    - dt: 0.05 (с), seed: 42
 *
 *    Поля state:
 *    - mode, feedbackSource ('none' | 'human' | 'program'), delayS
 *    - x, y, heading, course, vx, vy, speedGround, windVec: [wx, wy]
 *    - route, waypoints, waypointIndex, waypointsReached
 *    - deviationM (м), meanDeviationM (м), maxDeviationM (м), rmsDeviationM (м)
 *    - oscillations (число перекладок/раскачек), trail: Array<[x, y]>, time (с), steps, done
 *
 * 2) optics — расчёты камеры, критерия Джонсона и точности координат:
 *    - computeGSD(altitudeM, fovDeg, sensorPx=1920) → м/пикс
 *    - computeJohnson({ altitudeM, fovDeg, target='tank', targetSizeM, sensorPx=1920 }) →
 *      { gsdM, cycles, pixelsOnTarget, detected, recognized, identified, stage, stageRu, renderPx }
 *      (танк 3,5 м, грузовик 2,5 м, РЛС 4,0 м; пороги 1 / 4 / 6,4 цикла)
 *    - computeCoordError({ altitudeM, depressionDeg, angleErrorDeg=0.5, hasRangefinder=false }) →
 *      { errorM, errorWithoutLrfM, errorWithLrfM, slantRangeM, groundRangeM }
 *      (без дальномера H·δε/sin²ε; с лазерным дальномером — единицы метров)
 *
 * Единицы: метры (м), м/с, секунды (с), градусы (°), радианы (рад), циклы (пар линий).
 *
 * Что упрощено: 2D точечный БПЛА без крена, подъёмной силы и порывов ветра; плоская земля для формулы координат.
 */

export const DEFAULT_AIRSPEED_MPS = 25;
export const DEFAULT_PID = Object.freeze({ kp: 1.2, ki: 0.05, kd: 0.3 });
export const DEFAULT_WAYPOINTS = Object.freeze([
  [260, 0],
  [520, 140],
  [780, 40],
]);

export const TARGET_SIZES_M = Object.freeze({
  tank: 3.5,
  truck: 2.5,
  radar: 4.0,
});

export const JOHNSON_THRESHOLDS = Object.freeze({
  detect: 1.0,
  recognize: 4.0,
  identify: 6.4,
});

export const SIMPLIFICATION =
  '2D точечный БПЛА на постоянной высоте (без крена и аэродинамики), ровный ветер и плоская земля в расчёте координат.';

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

function wrapAngle(a) {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

// Подписанное поперечное отклонение от отрезка A→B (слева положительное, справа отрицательное)
// и продольная координата along (в метрах)
function legProjection(ax, ay, bx, by, px, py) {
  const dx = bx - ax;
  const dy = by - ay;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const rx = px - ax;
  const ry = py - ay;
  const along = rx * ux + ry * uy;
  // Cross track error: правая нормаль (uy, -ux) или левая (-uy, ux)
  // Пусть cte > 0 означает, что БПЛА смещён в сторону +Y от направления A→B (влево в правой СК, вниз на экране)
  const cte = -rx * uy + ry * ux;
  const segT = clamp(along / len, 0, 1);
  const nearX = ax + dx * segT;
  const nearY = ay + dy * segT;
  const distToSeg = Math.hypot(px - nearX, py - nearY);
  return { along, len, legAngle: Math.atan2(dy, dx), cte, distToSeg };
}

// Минимальное расстояние от точки до всего ломаного маршрута
function routeDistanceM(route, px, py) {
  let best = Infinity;
  for (let i = 0; i < route.length - 1; i++) {
    const p = legProjection(route[i][0], route[i][1], route[i + 1][0], route[i + 1][1], px, py);
    if (p.distToSeg < best) best = p.distToSeg;
  }
  return best;
}

/**
 * Пошаговый симулятор полёта БПЛА (25 м/с, ветер 0–10 м/с, 3 точки маршрута).
 */
export function createFlightSim(params = {}) {
  const {
    mode = 'auto', // 'uncontrolled' | 'remote' | 'auto'
    airspeedMps = DEFAULT_AIRSPEED_MPS,
    windSpeedMps = 6.0,
    windDirRad = Math.PI * 0.5, // по умолчанию боковой ветер
    start = [0, 0],
    waypoints: rawWps = DEFAULT_WAYPOINTS,
    delayS = 0.1, // для 'remote': 0.1 / 0.5 / 1.5 с
    autoOperator = true, // встроенный автопилот-ученик для автопоказа в 'remote'
    kp = DEFAULT_PID.kp,
    ki = DEFAULT_PID.ki,
    kd = DEFAULT_PID.kd,
    maxTurnRate = 0.95, // рад/с (~54°/с)
    dt = 0.05,
    maxTimeS = 46,
    seed = 42,
  } = params;

  const rng = createRng(seed);
  const waypoints = rawWps.map((p) => [p[0], p[1]]);
  const route = [[start[0], start[1]], ...waypoints];

  const clampedWind = clamp(windSpeedMps, 0, 10);
  const windX = Math.cos(windDirRad) * clampedWind;
  const windY = Math.sin(windDirRad) * clampedWind;

  const initHeading = Math.atan2(waypoints[0][1] - start[1], waypoints[0][0] - start[0]);
  const initVx = Math.cos(initHeading) * airspeedMps + windX;
  const initVy = Math.sin(initHeading) * airspeedMps + windY;

  // Очередь задержки для дистанционного канала (телеметрия + команда = суммарная задержка delayS)
  const delaySteps = Math.max(0, Math.round(delayS / dt));
  const stateQueue = [];
  for (let i = 0; i <= delaySteps; i++) {
    stateQueue.push({
      x: start[0],
      y: start[1],
      heading: initHeading,
      course: Math.atan2(initVy, initVx),
      wpIdx: 0,
    });
  }

  // Внутренние переменные ПИД
  let pidIntegral = 0;
  let pidPrevErr = 0;
  let prevOmegaSign = 0;
  let devSum = 0;
  let devSqSum = 0;
  let devCount = 0;

  const feedbackSource = mode === 'uncontrolled' ? 'none' : mode === 'remote' ? 'human' : 'program';

  const state = {
    mode,
    feedbackSource,
    airspeedMps,
    windSpeedMps: clampedWind,
    windDirRad,
    windVec: [windX, windY],
    delayS: mode === 'remote' ? delayS : 0,
    pid: { kp, ki, kd },
    start: [start[0], start[1]],
    waypoints,
    route,
    x: start[0],
    y: start[1],
    heading: initHeading,
    course: Math.atan2(initVy, initVx),
    vx: initVx,
    vy: initVy,
    speedGround: Math.hypot(initVx, initVy),
    turnRate: 0,
    waypointIndex: 0,
    waypointsReached: 0,
    deviationM: 0,
    meanDeviationM: 0,
    maxDeviationM: 0,
    rmsDeviationM: 0,
    oscillations: 0,
    trail: [[start[0], start[1]]],
    time: 0,
    steps: 0,
    done: false,
  };

  function advanceWaypointIfNeeded(px, py) {
    if (state.waypointIndex >= waypoints.length) return;
    const legA = route[state.waypointIndex];
    const legB = route[state.waypointIndex + 1];
    const proj = legProjection(legA[0], legA[1], legB[0], legB[1], px, py);
    const distToWp = Math.hypot(legB[0] - px, legB[1] - py);
    if (distToWp <= 22 || proj.along >= proj.len - 8) {
      if (distToWp <= 38) state.waypointsReached++;
      state.waypointIndex++;
    }
  }

  /**
   * Один шаг симуляции.
   * @param {number|null} [userTurnCmd] - для mode='remote' и autoOperator=false: команда поворота в [-1, 1] (норм.) или рад/с.
   */
  function step(userTurnCmd = null) {
    if (state.done) return state;

    const legIdx = Math.min(state.waypointIndex, waypoints.length - 1);
    const legA = route[legIdx];
    const legB = route[legIdx + 1];

    let omega = 0;

    if (mode === 'uncontrolled') {
      // Неуправляемый: курс фиксирован на старте, обратной связи нет
      omega = 0;
    } else if (mode === 'remote') {
      // Дистанционный: оператор видит устаревшую телеметрию с задержкой delayS
      const delayed = stateQueue.shift();
      const dLegIdx = Math.min(delayed.wpIdx, waypoints.length - 1);
      const dA = route[dLegIdx];
      const dB = route[dLegIdx + 1];

      if (userTurnCmd !== null && !autoOperator) {
        omega = clamp(userTurnCmd * maxTurnRate, -maxTurnRate, maxTurnRate);
      } else {
        // Автопилот-ученик: человек видит запаздывающее положение и курс носа (без точного
        // расчёта угла сноса ветром и без дифференциального демпфирования):
        // при 0,1 с — ведёт уверенно, при 0,5 с — заметное рыскание, при 1,5 с (K·τ > π/2) — раскачка (PIO)!
        const proj = legProjection(dA[0], dA[1], dB[0], dB[1], delayed.x, delayed.y);
        const lookahead = 40;
        const desiredHeading = proj.legAngle - Math.atan2(proj.cte, lookahead);
        const err = wrapAngle(desiredHeading - delayed.heading);
        const humanNoise = (rng() - 0.5) * 0.08;
        omega = clamp(1.55 * err + humanNoise, -maxTurnRate, maxTurnRate);
      }
    } else {
      // Автоматический: ПИД по курсу (Kp≈1.2, Ki≈0.05, Kd≈0.3) + ведение по линии маршрута
      const proj = legProjection(legA[0], legA[1], legB[0], legB[1], state.x, state.y);
      const lookahead = 42;
      const desiredCourse = proj.legAngle - Math.atan2(proj.cte, lookahead);
      const err = wrapAngle(desiredCourse - state.course);
      pidIntegral = clamp(pidIntegral + err * dt, -3.0, 3.0);
      const deriv = state.steps > 0 ? wrapAngle(err - pidPrevErr) / dt : 0;
      pidPrevErr = err;
      omega = clamp(kp * err + ki * pidIntegral + kd * deriv, -maxTurnRate, maxTurnRate);
    }

    // Детектор перекладок/раскачки (значимая смена знака угловой скорости)
    if (Math.abs(omega) > 0.28) {
      const sign = omega > 0 ? 1 : -1;
      if (prevOmegaSign !== 0 && sign !== prevOmegaSign) {
        state.oscillations++;
      }
      prevOmegaSign = sign;
    }

    // Интегрируем кинематику БПЛА + ветер
    state.turnRate = omega;
    state.heading = wrapAngle(state.heading + omega * dt);
    state.vx = Math.cos(state.heading) * airspeedMps + windX;
    state.vy = Math.sin(state.heading) * airspeedMps + windY;
    state.speedGround = Math.hypot(state.vx, state.vy);
    state.course = Math.atan2(state.vy, state.vx);
    state.x += state.vx * dt;
    state.y += state.vy * dt;

    // Отслеживание прохода точек маршрута
    if (mode !== 'uncontrolled') {
      advanceWaypointIfNeeded(state.x, state.y);
    } else {
      // Для неуправляемого проверяем близость к точкам (если ветра нет, он пройдёт 1-ю точку)
      if (state.waypointIndex < waypoints.length) {
        const wp = waypoints[state.waypointIndex];
        if (Math.hypot(wp[0] - state.x, wp[1] - state.y) <= 22) {
          state.waypointsReached++;
          state.waypointIndex++;
        }
      }
    }

    // Сохраняем новое состояние в буфер задержки радиоканала
    stateQueue.push({
      x: state.x,
      y: state.y,
      heading: state.heading,
      course: state.course,
      wpIdx: state.waypointIndex,
    });

    // Вычисляем отклонение от маршрута в метрах
    const devM = routeDistanceM(route, state.x, state.y);
    state.deviationM = devM;
    devSum += devM;
    devSqSum += devM * devM;
    devCount++;
    state.meanDeviationM = devSum / devCount;
    state.rmsDeviationM = Math.sqrt(devSqSum / devCount);
    if (devM > state.maxDeviationM) state.maxDeviationM = devM;

    if (state.steps % 2 === 0) {
      state.trail.push([state.x, state.y]);
    }

    state.time += dt;
    state.steps++;

    const lastWp = waypoints[waypoints.length - 1];
    const reachedEnd = state.waypointIndex >= waypoints.length;
    const passedX = state.x >= lastWp[0] + 40;
    if (reachedEnd || passedX || state.time >= maxTimeS) {
      state.trail.push([state.x, state.y]);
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
    get done() { return state.done; },
    state,
  };
}

// ============================================================================
// ОПТИКА: GSD, ЦИКЛЫ ДЖОНСОНА, ОШИБКА КООРДИНАТ (С ДАЛЬНОМЕРОМ И БЕЗ)
// ============================================================================

/**
 * Пространственное разрешение на местности (Ground Sample Distance, м/пикс):
 * GSD ≈ 2 · H · tan(FOV / 2) / sensorPx
 */
export function computeGSD(altitudeM, fovDeg, sensorPx = 1920) {
  const halfFovRad = ((fovDeg * Math.PI) / 180) * 0.5;
  return (2 * altitudeM * Math.tan(halfFovRad)) / sensorPx;
}

/**
 * Критерий Джонсона (50% вероятность):
 * N = (критический размер / GSD) / 2
 * Пороги: обнаружение >= 1, распознавание >= 4, опознавание >= 6,4 цикла.
 */
export function computeJohnson({
  altitudeM = 1000,
  fovDeg = 60,
  target = 'tank',
  targetSizeM = null,
  sensorPx = 1920,
} = {}) {
  const sizeM = targetSizeM ?? TARGET_SIZES_M[target] ?? 3.5;
  const gsdM = computeGSD(altitudeM, fovDeg, sensorPx);
  const pixelsOnTarget = sizeM / gsdM;
  const cycles = pixelsOnTarget / 2;

  const detected = cycles >= JOHNSON_THRESHOLDS.detect;
  const recognized = cycles >= JOHNSON_THRESHOLDS.recognize;
  const identified = cycles >= JOHNSON_THRESHOLDS.identify;

  let stage = 'none';
  let stageRu = 'не видно';
  if (identified) {
    stage = 'identified';
    stageRu = 'опознан';
  } else if (recognized) {
    stage = 'recognized';
    stageRu = 'распознан';
  } else if (detected) {
    stage = 'detected';
    stageRu = 'обнаружен';
  }

  return {
    altitudeM,
    fovDeg,
    target,
    targetSizeM: sizeM,
    sensorPx,
    gsdM,
    cycles,
    pixelsOnTarget,
    renderPx: Math.max(1, Math.round(pixelsOnTarget)),
    detected,
    recognized,
    identified,
    stage,
    stageRu,
  };
}

/**
 * Ошибка определения координат цели по перекрестию камеры:
 * - Без дальномера: ΔR ≈ H · δε / sin²(ε)
 * - С лазерным дальномером: наклонная дальность D измеряется напрямую (±1,5 м),
 *   исчезает усиление 1/sin²(ε), ошибка падает до единиц метров.
 */
export function computeCoordError({
  altitudeM = 1000,
  depressionDeg = 30,
  angleErrorDeg = 0.5,
  hasRangefinder = false,
  rangefinderErrorM = 1.5,
  gpsErrorM = 2.0,
} = {}) {
  const epsRad = clamp(depressionDeg, 3, 89) * (Math.PI / 180);
  const dEpsRad = (angleErrorDeg * Math.PI) / 180;
  const sinEps = Math.sin(epsRad);
  const cosEps = Math.cos(epsRad);

  const slantRangeM = altitudeM / sinEps;
  const groundRangeM = altitudeM / Math.tan(epsRad);

  // Точная формула без дальномера: H · δε / sin²ε
  const errorWithoutLrfM = (altitudeM * dEpsRad) / (sinEps * sinEps);

  // С лазерным дальномером и стабилизированным подвесом (δθ_подвеса ≈ 0,12°, δD ≈ 1,5 м, GPS ≈ 2 м)
  const gimbalAngleErrRad = Math.min(dEpsRad, (0.12 * Math.PI) / 180);
  const errorWithLrfM = Math.hypot(
    rangefinderErrorM * cosEps,
    altitudeM * gimbalAngleErrRad,
    gpsErrorM
  );

  return {
    altitudeM,
    depressionDeg,
    angleErrorDeg,
    hasRangefinder,
    slantRangeM,
    groundRangeM,
    errorWithoutLrfM,
    errorWithLrfM,
    errorM: hasRangefinder ? errorWithLrfM : errorWithoutLrfM,
  };
}

export const optics = Object.freeze({
  TARGET_SIZES_M,
  JOHNSON_THRESHOLDS,
  computeGSD,
  computeJohnson,
  computeCoordError,
});
