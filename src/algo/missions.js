/**
 * @fileoverview 4 сценария применения групп роботов (гл. 6 «Рой», экран 4 «Где нужны группы»).
 * Чистый ES-модуль без DOM и Three.js; детерминированный ГПСЧ (Mulberry32), без Math.random.
 *
 * 1) createPipelineMission(params) — мониторинг трубопровода / границы:
 *    - N БПЛА делят линию длиной lengthM (1000 м) на равные участки.
 *    - failUav(id): при потере БПЛА ближайшие соседи расширяют свои участки, закрывая разрыв.
 *    - state: uavs, polyline, lengthM, activeCount, coverageGapM, maxSegmentM, meanRevisitS, time, done
 *
 * 2) createGradientMission(params) — поиск и окружение очага (пожар / радиация):
 *    - Поле интенсивности I(r) = I0 / (r² + r0²) + N(0, noiseStd) (1/r² + шум).
 *    - Группа из N роботов оценивает градиент совместно, выходит к источнику и окружает его на безопасном радиусе standoffM.
 *    - state: robots, source, estimatedSource, estErrorM, meanDistToSource, surrounded, time, done
 *
 * 3) createTriangulationMission(params) — пеленгация источника радиосигнала:
 *    - 3+ пеленгатора с ошибкой пеленга ±3° (bearingErrorDeg=3).
 *    - Вычисляет попарные пересечения лучей → треугольник ошибок (triangle, triangleAreaM2),
 *      конусы ±3° и МНК-оценку координат (estimatedPos, fixErrorM).
 *    - Экспортирует также чистую функцию solveTriangulation(stations, bearingsRad).
 *
 * 4) createLawnmowerMission(params) — картографирование «змейкой»:
 *    - N БПЛА делят прямоугольник widthM×heightM на N полос, каждый летит «змейкой» с шириной захвата swathM.
 *    - Время полного покрытия обратно пропорционально N (t ∝ 1/N).
 *    - state: uavs, coverageGrid (Uint8Array), coverageCols, coverageRows, coveragePct, elapsedS, totalDistanceM, done
 *
 * Единицы: метры (м), м², секунды (с), м/с, градусы (°) и радианы (рад).
 *
 * Что упрощено: 2D-геометрия на плоскости, точечные БПЛА с мгновенным разворотом и изотропная модель 1/r² без рельефа.
 */

export const SIMPLIFICATION =
  '2D-плоскость, точечные аппараты без радиуса виража, изотропный спад 1/r² и гауссов шум пеленга без переотражений.';

// --- Детерминированный ГПСЧ (Mulberry32 + Box-Muller) ---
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

function createGaussian(rng) {
  let spare = null;
  return function nextGaussian() {
    if (spare !== null) {
      const v = spare;
      spare = null;
      return v;
    }
    let u = 0;
    let v = 0;
    while (u <= 1e-12) u = rng();
    v = rng();
    const mag = Math.sqrt(-2.0 * Math.log(u));
    spare = mag * Math.sin(2.0 * Math.PI * v);
    return mag * Math.cos(2.0 * Math.PI * v);
  };
}

// ============================================================================
// 1. ТРУБОПРОВОД / ГРАНИЦА (N БПЛА делят линию, потеря одного → соседи расширяют участки)
// ============================================================================
export function createPipelineMission(params = {}) {
  const {
    uavCount = 5,
    lengthM = 1000,
    speedMps = 25,
    dt = 0.2,
    maxTimeS = 120,
    seed = 42,
  } = params;

  const rng = createRng(seed);
  // Плавная трасса трубопровода для 2D-карты (арка длины lengthM)
  const polySamples = 40;
  const polyline = [];
  for (let i = 0; i <= polySamples; i++) {
    const frac = i / polySamples;
    const x = frac * lengthM;
    const y = 220 + Math.sin(frac * Math.PI * 2) * 75 + Math.cos(frac * Math.PI * 3) * 20;
    polyline.push([x, y]);
  }

  function posAlongPipe(sM) {
    const frac = Math.max(0, Math.min(1, sM / lengthM));
    const idxF = frac * polySamples;
    const i0 = Math.min(polySamples - 1, Math.floor(idxF));
    const t = idxF - i0;
    const x = polyline[i0][0] + (polyline[i0 + 1][0] - polyline[i0][0]) * t;
    const y = polyline[i0][1] + (polyline[i0 + 1][1] - polyline[i0][1]) * t;
    return [x, y];
  }

  const segLen = lengthM / uavCount;
  const uavs = [];
  for (let i = 0; i < uavCount; i++) {
    const segStart = i * segLen;
    const segEnd = (i + 1) * segLen;
    const s = segStart + (0.2 + rng() * 0.6) * segLen;
    const [x, y] = posAlongPipe(s);
    uavs.push({
      id: i,
      alive: true,
      s,
      dir: i % 2 === 0 ? 1 : -1,
      segStart,
      segEnd,
      x,
      y,
      expandedByFail: false,
    });
  }

  const state = {
    lengthM,
    polyline,
    uavs,
    activeCount: uavCount,
    coverageGapM: 0,
    maxSegmentM: segLen,
    meanRevisitS: (2 * segLen) / speedMps,
    time: 0,
    steps: 0,
    done: false,
  };

  function recomputeCoverageMetrics() {
    const active = uavs.filter((u) => u.alive).sort((a, b) => a.segStart - b.segStart);
    state.activeCount = active.length;
    if (active.length === 0) {
      state.coverageGapM = lengthM;
      state.maxSegmentM = 0;
      state.meanRevisitS = Infinity;
      return;
    }
    let gap = Math.max(0, active[0].segStart);
    let maxSeg = active[0].segEnd - active[0].segStart;
    let sumSeg = maxSeg;
    for (let i = 1; i < active.length; i++) {
      const g = Math.max(0, active[i].segStart - active[i - 1].segEnd);
      gap += g;
      const len = active[i].segEnd - active[i].segStart;
      if (len > maxSeg) maxSeg = len;
      sumSeg += len;
    }
    gap += Math.max(0, lengthM - active[active.length - 1].segEnd);
    state.coverageGapM = gap;
    state.maxSegmentM = maxSeg;
    state.meanRevisitS = (2 * (sumSeg / active.length)) / speedMps;
  }

  /**
   * Потеря БПЛА id → ближайшие живые соседи расширяют свои участки на его полосу.
   */
  function failUav(id) {
    const dead = uavs[id];
    if (!dead || !dead.alive) return;
    dead.alive = false;
    const deadStart = dead.segStart;
    const deadEnd = dead.segEnd;
    dead.segStart = dead.s;
    dead.segEnd = dead.s;

    // Ищем ближайшего живого соседа слева и справа по линии
    let leftN = null;
    let rightN = null;
    for (let i = 0; i < uavs.length; i++) {
      const u = uavs[i];
      if (!u.alive) continue;
      if (u.segEnd <= deadStart + 1e-6) {
        if (!leftN || u.segEnd > leftN.segEnd) leftN = u;
      } else if (u.segStart >= deadEnd - 1e-6) {
        if (!rightN || u.segStart < rightN.segStart) rightN = u;
      }
    }

    if (leftN && rightN) {
      const mid = 0.5 * (deadStart + deadEnd);
      leftN.segEnd = mid;
      leftN.expandedByFail = true;
      rightN.segStart = mid;
      rightN.expandedByFail = true;
    } else if (leftN) {
      leftN.segEnd = deadEnd;
      leftN.expandedByFail = true;
    } else if (rightN) {
      rightN.segStart = deadStart;
      rightN.expandedByFail = true;
    }

    recomputeCoverageMetrics();
  }

  function step() {
    if (state.done) return state;

    for (let i = 0; i < uavs.length; i++) {
      const u = uavs[i];
      if (!u.alive) continue;
      u.s += u.dir * speedMps * dt;
      if (u.s >= u.segEnd) {
        u.s = u.segEnd;
        u.dir = -1;
      } else if (u.s <= u.segStart) {
        u.s = u.segStart;
        u.dir = 1;
      }
      const [x, y] = posAlongPipe(u.s);
      u.x = x;
      u.y = y;
    }

    state.time += dt;
    state.steps++;
    if (state.time >= maxTimeS) state.done = true;
    return state;
  }

  function run() {
    while (!state.done) step();
    return state;
  }

  return {
    step,
    run,
    failUav,
    get done() { return state.done; },
    state,
  };
}

// ============================================================================
// 2. ПОИСК И ОКРУЖЕНИЕ ИСТОЧНИКА ПО ГРАДИЕНТУ 1/r² + ШУМ
// ============================================================================
export function createGradientMission(params = {}) {
  const {
    robotCount = 6,
    widthM = 100,
    heightM = 100,
    source = [72, 58],
    I0 = 12000,
    r0 = 4.0,
    noiseStd = 0.35,
    standoffM = 9.0,
    speedMps = 5.0,
    dt = 0.15,
    maxSteps = 420,
    seed = 42,
  } = params;

  const rng = createRng(seed);
  const gauss = createGaussian(rng);

  function sampleIntensity(x, y) {
    const r2 = (x - source[0]) ** 2 + (y - source[1]) ** 2;
    const trueVal = I0 / (r2 + r0 * r0);
    return Math.max(0, trueVal + gauss() * noiseStd);
  }

  // Стартуем группой вдалеке от источника (слева-снизу, ~55–65 м от цели)
  const robots = [];
  for (let i = 0; i < robotCount; i++) {
    const rx = 14 + (i % 3) * 8 + (rng() - 0.5) * 3;
    const ry = 18 + Math.floor(i / 3) * 10 + (rng() - 0.5) * 3;
    const val = sampleIntensity(rx, ry);
    robots.push({
      id: i,
      x: rx,
      y: ry,
      prevX: rx,
      prevY: ry,
      heading: 0,
      reading: val,
      smoothReading: val,
      mode: 'search', // 'search' | 'surround'
    });
  }

  // Кольцевой буфер недавних замеров группы для помехоустойчивой оценки градиента
  const history = [];
  const MAX_HIST = 36;

  const state = {
    widthM,
    heightM,
    source: { x: source[0], y: source[1], I0, r0 },
    standoffM,
    noiseStd,
    robots,
    estimatedSource: { x: 22, y: 24 },
    estErrorM: Math.hypot(22 - source[0], 24 - source[1]),
    meanDistToSource: 0,
    angularSpanDeg: 0,
    surrounded: false,
    time: 0,
    steps: 0,
    done: false,
  };

  // Порог интенсивности на границе безопасного окружения standoffM
  const standoffIntensity = I0 / (standoffM * standoffM + r0 * r0);

  function updateMetrics() {
    let sumD = 0;
    const angles = [];
    for (let i = 0; i < robots.length; i++) {
      const r = robots[i];
      const dx = r.x - source[0];
      const dy = r.y - source[1];
      sumD += Math.hypot(dx, dy);
      angles.push(Math.atan2(dy, dx));
    }
    state.meanDistToSource = sumD / robots.length;

    // Угловой охват (360° минус наибольший угловой разрыв между соседями по кругу)
    angles.sort((a, b) => a - b);
    let maxGap = 0;
    for (let i = 1; i < angles.length; i++) {
      const g = angles[i] - angles[i - 1];
      if (g > maxGap) maxGap = g;
    }
    const wrapGap = (angles[0] + Math.PI * 2) - angles[angles.length - 1];
    if (wrapGap > maxGap) maxGap = wrapGap;
    state.angularSpanDeg = ((Math.PI * 2 - maxGap) * 180) / Math.PI;

    const allNearRing = robots.every((r) => {
      const d = Math.hypot(r.x - source[0], r.y - source[1]);
      return Math.abs(d - standoffM) <= 4.0;
    });
    state.surrounded = allNearRing && state.angularSpanDeg >= 230;
    state.estErrorM = Math.hypot(state.estimatedSource.x - source[0], state.estimatedSource.y - source[1]);
  }

  updateMetrics();

  function step() {
    if (state.done) return state;

    // 1. Все роботы делают замер 1/r² + шум
    let sumW = 0;
    let estX = 0;
    let estY = 0;
    let peakVal = -1;
    let peakX = state.estimatedSource.x;
    let peakY = state.estimatedSource.y;

    for (let i = 0; i < robots.length; i++) {
      const r = robots[i];
      const val = sampleIntensity(r.x, r.y);
      r.reading = val;
      r.smoothReading = r.smoothReading * 0.65 + val * 0.35;
      history.push({ x: r.x, y: r.y, v: r.smoothReading });
      if (history.length > MAX_HIST) history.shift();
      if (r.smoothReading > peakVal) {
        peakVal = r.smoothReading;
        peakX = r.x;
        peakY = r.y;
      }
    }

    // Групповая оценка градиента по облаку последних замеров (сглаживает шум!)
    let gx = 0;
    let gy = 0;
    let meanV = 0;
    for (let i = 0; i < history.length; i++) meanV += history[i].v;
    meanV /= Math.max(1, history.length);

    let cx = 0;
    let cy = 0;
    for (let i = 0; i < history.length; i++) {
      cx += history[i].x;
      cy += history[i].y;
    }
    cx /= Math.max(1, history.length);
    cy /= Math.max(1, history.length);

    for (let i = 0; i < history.length; i++) {
      const h = history[i];
      const dv = h.v - meanV;
      gx += (h.x - cx) * dv;
      gy += (h.y - cy) * dv;
      const w = h.v * h.v;
      sumW += w;
      estX += h.x * w;
      estY += h.y * w;
    }

    // Если роботы уже вблизи кольца окружения — уточняем центр источника по окружности
    if (peakVal >= standoffIntensity * 0.72 && sumW > 1e-6) {
      // Взвешенный центр по верхним замерам (когда роботы окружают источник, центр кольца ≈ источник!)
      let ringW = 0;
      let rx = 0;
      let ry = 0;
      for (let i = 0; i < robots.length; i++) {
        const w = Math.pow(robots[i].smoothReading, 2);
        ringW += w;
        rx += robots[i].x * w;
        ry += robots[i].y * w;
      }
      if (ringW > 1e-6) {
        state.estimatedSource.x = state.estimatedSource.x * 0.7 + (rx / ringW) * 0.3;
        state.estimatedSource.y = state.estimatedSource.y * 0.7 + (ry / ringW) * 0.3;
      }
    } else if (Math.hypot(gx, gy) > 1e-5) {
      const gLen = Math.hypot(gx, gy);
      // Проецируем оценку вперёд по градиенту от пиковой точки
      state.estimatedSource.x = Math.max(2, Math.min(widthM - 2, peakX + (gx / gLen) * 8));
      state.estimatedSource.y = Math.max(2, Math.min(heightM - 2, peakY + (gy / gLen) * 8));
    } else if (sumW > 1e-6) {
      state.estimatedSource.x = estX / sumW;
      state.estimatedSource.y = estY / sumW;
    }

    // 2. Движение каждого робота: подъём по градиенту + равномерное окружение на standoffM
    const gLen = Math.hypot(gx, gy);
    const gDirX = gLen > 1e-6 ? gx / gLen : 0;
    const gDirY = gLen > 1e-6 ? gy / gLen : 0;

    for (let i = 0; i < robots.length; i++) {
      const r = robots[i];
      r.prevX = r.x;
      r.prevY = r.y;

      // Оцениваем расстояние до источника только по показанию датчика (1/r²):
      // r_est = sqrt(max(0, I0 / I - r0²))
      const estDist = Math.sqrt(Math.max(0, I0 / Math.max(0.05, r.smoothReading) - r0 * r0));

      let vx = 0;
      let vy = 0;

      // Локальный вектор отталкивания между роботами (сохраняет ширину строя для оценки градиента и окружения!)
      let repX = 0;
      let repY = 0;
      const desiredSep = estDist < standoffM * 1.8 ? (2 * Math.PI * standoffM) / robotCount : 8.5;
      for (let j = 0; j < robots.length; j++) {
        if (i === j) continue;
        const dx = r.x - robots[j].x;
        const dy = r.y - robots[j].y;
        const d = Math.hypot(dx, dy);
        if (d > 1e-4 && d < desiredSep) {
          const push = ((desiredSep - d) / desiredSep) * 3.8;
          repX += (dx / d) * push;
          repY += (dy / d) * push;
        }
      }

      if (estDist <= standoffM * 1.45) {
        r.mode = 'surround';
        // Вектор от оцениваемого центра источника
        const ox = r.x - state.estimatedSource.x;
        const oy = r.y - state.estimatedSource.y;
        const od = Math.hypot(ox, oy) || 1;
        // Радиальная коррекция к кольцу standoffM (используем замер estDist!)
        const radialErr = estDist - standoffM; // >0 слишком далеко, <0 слишком близко
        vx += -(ox / od) * radialErr * 0.9;
        vy += -(oy / od) * radialErr * 0.9;
        // Лёгкое касательное скольжение + отталкивание соседей → равномерное окружение вокруг источника
        const tx = -oy / od;
        const ty = ox / od;
        vx += tx * 1.1 + repX * 1.4;
        vy += ty * 1.1 + repY * 1.4;
      } else {
        r.mode = 'search';
        // Подъём по групповому градиенту + слабая тяга к текущему максимуму + разведение
        const toPeakX = peakX - r.x;
        const toPeakY = peakY - r.y;
        const toPeakD = Math.hypot(toPeakX, toPeakY) || 1;
        vx = gDirX * speedMps * 0.85 + (toPeakX / toPeakD) * speedMps * 0.3 + repX;
        vy = gDirY * speedMps * 0.85 + (toPeakY / toPeakD) * speedMps * 0.3 + repY;
      }

      const vMag = Math.hypot(vx, vy);
      if (vMag > speedMps) {
        vx = (vx / vMag) * speedMps;
        vy = (vy / vMag) * speedMps;
      }
      r.x = Math.max(2, Math.min(widthM - 2, r.x + vx * dt));
      r.y = Math.max(2, Math.min(heightM - 2, r.y + vy * dt));
      if (vMag > 0.1) r.heading = Math.atan2(vy, vx);
    }

    state.time += dt;
    state.steps++;
    updateMetrics();
    if (state.steps >= maxSteps) state.done = true;
    return state;
  }

  function run() {
    while (!state.done) step();
    return state;
  }

  return {
    step,
    run,
    sampleIntensity,
    get done() { return state.done; },
    state,
  };
}

// ============================================================================
// 3. ТРИ ПЕЛЕНГАТОРА ±3° (ТРЕУГОЛЬНИК ОШИБОК И МНК-ФИКС)
// ============================================================================
function intersectLines(p1, a1, p2, a2) {
  const dx1 = Math.cos(a1);
  const dy1 = Math.sin(a1);
  const dx2 = Math.cos(a2);
  const dy2 = Math.sin(a2);
  const det = dx1 * dy2 - dy1 * dx2;
  if (Math.abs(det) < 1e-6) return null;
  const rx = p2[0] - p1[0];
  const ry = p2[1] - p1[1];
  const t = (rx * dy2 - ry * dx2) / det;
  const u = (rx * dy1 - ry * dx1) / det;
  // Учитываем только пересечения впереди лучей (t > 0, u > 0)
  if (t <= 0 || u <= 0) return null;
  return [p1[0] + t * dx1, p1[1] + t * dy1];
}

function triangleArea(a, b, c) {
  return 0.5 * Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]));
}

/**
 * Чистое решение пеленгации по N >= 2 станциям и измеренным пеленгам (рад).
 * Возвращает пересечения, треугольник ошибок (для 3 пеленгаторов) и МНК-координаты.
 */
export function solveTriangulation(stations, bearingsRad) {
  const n = stations.length;
  // МНК: минимизируем сумму квадратов перпендикулярных расстояний до всех лучей:
  // n_i = (-sin θ_i, cos θ_i), (n_i · p) = n_i · s_i → A p = b
  let a00 = 0, a01 = 0, a11 = 0, b0 = 0, b1 = 0;
  for (let i = 0; i < n; i++) {
    const nx = -Math.sin(bearingsRad[i]);
    const ny = Math.cos(bearingsRad[i]);
    const d = nx * stations[i][0] + ny * stations[i][1];
    a00 += nx * nx;
    a01 += nx * ny;
    a11 += ny * ny;
    b0 += nx * d;
    b1 += ny * d;
  }
  const det = a00 * a11 - a01 * a01;
  let estX = 0;
  let estY = 0;
  let validFix = false;
  if (Math.abs(det) > 1e-8) {
    estX = (a11 * b0 - a01 * b1) / det;
    estY = (-a01 * b0 + a00 * b1) / det;
    validFix = true;
  }

  const intersections = [];
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const pt = intersectLines(stations[i], bearingsRad[i], stations[j], bearingsRad[j]);
      if (pt) intersections.push(pt);
    }
  }

  let triangle = null;
  let triangleAreaM2 = 0;
  let trianglePerimeterM = 0;
  if (intersections.length >= 3) {
    triangle = [intersections[0], intersections[1], intersections[2]];
    triangleAreaM2 = triangleArea(triangle[0], triangle[1], triangle[2]);
    trianglePerimeterM =
      Math.hypot(triangle[1][0] - triangle[0][0], triangle[1][1] - triangle[0][1]) +
      Math.hypot(triangle[2][0] - triangle[1][0], triangle[2][1] - triangle[1][1]) +
      Math.hypot(triangle[0][0] - triangle[2][0], triangle[0][1] - triangle[2][1]);
  }

  return {
    estimatedPos: validFix ? [estX, estY] : null,
    intersections,
    triangle,
    triangleAreaM2,
    trianglePerimeterM,
  };
}

export function createTriangulationMission(params = {}) {
  const {
    widthM = 1000,
    heightM = 1000,
    source = [540, 480],
    geometry = 'good', // 'good' (~120° вокруг цели) | 'narrow' (острые углы — большой треугольник ошибок)
    stations: customStations = null,
    bearingErrorDeg = 3.0,
    maxSteps = 40,
    seed = 42,
  } = params;

  const rng = createRng(seed);
  const errRadMax = (bearingErrorDeg * Math.PI) / 180;

  const stations = customStations
    ? customStations.map((s) => [s[0], s[1]])
    : geometry === 'narrow'
      ? [
          [110, 820],
          [210, 860],
          [320, 840],
        ]
      : [
          [160, 760],
          [520, 120],
          [880, 740],
        ];

  const n = stations.length;
  const trueBearings = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    trueBearings[i] = Math.atan2(source[1] - stations[i][1], source[0] - stations[i][0]);
  }

  // Накопленное среднее пеленгов по шагам (показывает, как многократный замер сужает ошибку)
  const bearingSums = new Float64Array(n);

  const state = {
    widthM,
    heightM,
    source: [source[0], source[1]],
    geometry,
    bearingErrorDeg,
    stations,
    bearingsRad: new Float32Array(n),
    errorsDeg: new Float32Array(n),
    coneMinRad: new Float32Array(n),
    coneMaxRad: new Float32Array(n),
    triangle: null,
    triangleAreaM2: 0,
    trianglePerimeterM: 0,
    estimatedPos: null,
    fixErrorM: Infinity,
    averagedPos: null,
    averagedErrorM: Infinity,
    steps: 0,
    done: false,
  };

  function sampleOnce() {
    for (let i = 0; i < n; i++) {
      // Реальная детерминированная ошибка строго в пределах ±bearingErrorDeg (±3°),
      // невырожденная (с выраженным треугольником ошибок на первом замере)
      const sign = i % 2 === 0 ? 1 : -1;
      const frac = state.steps === 0
        ? sign * (0.55 + rng() * 0.42)
        : (rng() * 2 - 1);
      const errRad = frac * errRadMax;
      const meas = trueBearings[i] + errRad;
      state.bearingsRad[i] = meas;
      state.errorsDeg[i] = (errRad * 180) / Math.PI;
      state.coneMinRad[i] = meas - errRadMax;
      state.coneMaxRad[i] = meas + errRadMax;
      bearingSums[i] += meas;
    }

    const res = solveTriangulation(stations, state.bearingsRad);
    state.triangle = res.triangle;
    state.triangleAreaM2 = res.triangleAreaM2;
    state.trianglePerimeterM = res.trianglePerimeterM;
    state.estimatedPos = res.estimatedPos;
    state.fixErrorM = res.estimatedPos
      ? Math.hypot(res.estimatedPos[0] - source[0], res.estimatedPos[1] - source[1])
      : Infinity;

    state.steps++;
    const avgBearings = new Float32Array(n);
    for (let i = 0; i < n; i++) avgBearings[i] = bearingSums[i] / state.steps;
    const avgRes = solveTriangulation(stations, avgBearings);
    state.averagedPos = avgRes.estimatedPos;
    state.averagedErrorM = avgRes.estimatedPos
      ? Math.hypot(avgRes.estimatedPos[0] - source[0], avgRes.estimatedPos[1] - source[1])
      : Infinity;
  }

  sampleOnce();

  function step() {
    if (state.done) return state;
    sampleOnce();
    if (state.steps >= maxSteps) state.done = true;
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
// 4. КАРТОГРАФИРОВАНИЕ «ЗМЕЙКОЙ» (ВРЕМЯ ∝ 1/N)
// ============================================================================
export function createLawnmowerMission(params = {}) {
  const {
    uavCount = 4,
    widthM = 400,
    heightM = 320,
    swathM = 20,
    speedMps = 20,
    dt = 0.25,
    seed = 42,
  } = params;
  void seed;

  const totalStrips = Math.max(1, Math.ceil(heightM / swathM));
  const coverageCols = Math.ceil(widthM / 10);
  const coverageRows = Math.ceil(heightM / 10);
  const coverageGrid = new Uint8Array(coverageCols * coverageRows);
  const cellW = widthM / coverageCols;
  const cellH = heightM / coverageRows;

  // Делим полосы сканирования поровну между N БПЛА → каждый летит «змейкой» по своей зоне
  const uavs = [];
  for (let i = 0; i < uavCount; i++) {
    const rowStart = Math.floor((i * totalStrips) / uavCount);
    const rowEnd = Math.floor(((i + 1) * totalStrips) / uavCount);
    const waypoints = [];
    for (let r = rowStart; r < rowEnd; r++) {
      const y = Math.min(heightM - swathM * 0.5, (r + 0.5) * swathM);
      const leftToRight = (r - rowStart) % 2 === 0;
      if (leftToRight) {
        waypoints.push([0, y], [widthM, y]);
      } else {
        waypoints.push([widthM, y], [0, y]);
      }
    }
    const startPt = waypoints.length > 0 ? waypoints[0] : [0, 0];
    uavs.push({
      id: i,
      x: startPt[0],
      y: startPt[1],
      heading: 0,
      waypoints,
      wpIndex: 1,
      distanceM: 0,
      finished: waypoints.length <= 1,
    });
  }

  const state = {
    uavCount,
    widthM,
    heightM,
    swathM,
    speedMps,
    uavs,
    coverageGrid,
    coverageCols,
    coverageRows,
    coveredCells: 0,
    coveragePct: 0,
    elapsedS: 0,
    totalDistanceM: 0,
    steps: 0,
    done: false,
  };

  function paintSwath(x, y) {
    const half = swathM * 0.52;
    const c0 = Math.max(0, Math.floor((x - half) / cellW));
    const c1 = Math.min(coverageCols - 1, Math.floor((x + half) / cellW));
    const r0 = Math.max(0, Math.floor((y - half) / cellH));
    const r1 = Math.min(coverageRows - 1, Math.floor((y + half) / cellH));
    for (let r = r0; r <= r1; r++) {
      const off = r * coverageCols;
      for (let c = c0; c <= c1; c++) {
        if (coverageGrid[off + c] === 0) {
          coverageGrid[off + c] = 1;
          state.coveredCells++;
        }
      }
    }
  }

  for (let i = 0; i < uavs.length; i++) {
    paintSwath(uavs[i].x, uavs[i].y);
  }
  state.coveragePct = (state.coveredCells / coverageGrid.length) * 100;

  function step() {
    if (state.done) return state;

    let allFinished = true;
    const stepBudget = speedMps * dt;

    for (let i = 0; i < uavs.length; i++) {
      const u = uavs[i];
      if (u.finished) continue;
      allFinished = false;

      let rem = stepBudget;
      while (rem > 1e-6 && !u.finished) {
        const target = u.waypoints[u.wpIndex];
        const dx = target[0] - u.x;
        const dy = target[1] - u.y;
        const dist = Math.hypot(dx, dy);
        if (dist <= rem) {
          u.x = target[0];
          u.y = target[1];
          u.distanceM += dist;
          state.totalDistanceM += dist;
          rem -= dist;
          paintSwath(u.x, u.y);
          u.wpIndex++;
          if (u.wpIndex >= u.waypoints.length) {
            u.finished = true;
          }
        } else {
          u.heading = Math.atan2(dy, dx);
          u.x += (dx / dist) * rem;
          u.y += (dy / dist) * rem;
          u.distanceM += rem;
          state.totalDistanceM += rem;
          rem = 0;
          paintSwath(u.x, u.y);
        }
      }
    }

    state.elapsedS += dt;
    state.steps++;
    state.coveragePct = (state.coveredCells / coverageGrid.length) * 100;

    if (allFinished || uavs.every((u) => u.finished)) {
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
