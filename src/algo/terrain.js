/**
 * @fileoverview Обучение стоимости местности по примеру (гл. 5 «Маршрут», идея DARPA/CMU Crusher MMP).
 * Чистый ES-модуль без DOM и Three.js; детерминированный ГПСЧ (Mulberry32), без Math.random.
 *
 * 5 типов грунта (id 0..4):
 * 0 — road   (дорога / твёрдый грунт)
 * 1 — steppe (степь / трава)
 * 2 — sand   (песок / рыхлый грунт)
 * 3 — mud    (грязь / болото)
 * 4 — rock   (камни / валуны)
 *
 * Алгоритм: субградиентное обучение максимального зазора (Maximum Margin Planning / IRL).
 * Ученик задаёт пример пути по раскрашенной карте → считается доля каждого грунта на пути →
 * на каждом шаге A* строит маршрут по текущим весам, веса грунтов, по которым A* пошёл «лишнего»,
 * увеличиваются, а предпочитаемых учеником — уменьшаются. Затем A* строит похожие маршруты
 * между любыми новыми точками.
 *
 * Параметры createTerrainLearner(params):
 * - map: объект из createTerrainMap({ cols=96, rows=64, cellM=0.5, seed })
 * - demoPath: Array<[x, y]> (м) — путь-пример ученика
 * - lr: скорость обучения (по умолчанию 3.0)
 * - maxIters: число итераций (по умолчанию 40)
 * - seed: целое число (для детерминизма)
 *
 * Поля состояния (state):
 * - weights: Float32Array(5) (текущие веса грунтов, нормированы min=1)
 * - bestWeights: Float32Array(5) (лучшие найденные веса)
 * - demoExposure: Float32Array(5) (метры по каждому типу грунта в примере ученика)
 * - modelExposure: Float32Array(5) (метры по каждому типу грунта в текущем A*)
 * - modelPath: Array<[x, y]> (м), bestPath: Array<[x, y]> (м), demoPath: Array<[x, y]> (м)
 * - iteration, maxIters, loss, bestLoss, similarity (0..1), done
 *
 * Единицы: метры (м), безразмерные веса стоимости (>= 1.0).
 *
 * Что упрощено: 5 дискретных типов грунта на 2D-сетке 0,5 м и линейная функция стоимости (без уклона и вязкости).
 */

export const TERRAIN_TYPES = Object.freeze([
  { id: 0, key: 'road', nameRu: 'дорога', defaultCost: 1.0 },
  { id: 1, key: 'steppe', nameRu: 'степь', defaultCost: 1.8 },
  { id: 2, key: 'sand', nameRu: 'песок', defaultCost: 3.2 },
  { id: 3, key: 'mud', nameRu: 'грязь', defaultCost: 6.0 },
  { id: 4, key: 'rock', nameRu: 'валуны', defaultCost: 9.5 },
]);

export const NUM_TERRAIN_TYPES = 5;

export const SIMPLIFICATION =
  '5 типов грунта на 2D-сетке 0,5 м и линейная стоимость; у настоящего Crusher — 3D-лидар, камеры и нелинейные признаки.';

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

// 2D плавный детерминированный шум
function makeNoise2D(seed) {
  const rng = createRng(seed);
  const perm = new Uint8Array(512);
  const p = new Uint8Array(256);
  for (let i = 0; i < 256; i++) p[i] = i;
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = p[i];
    p[i] = p[j];
    p[j] = tmp;
  }
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];

  function hash(ix, iy) {
    return perm[(perm[ix & 255] + iy) & 255] / 255;
  }
  function fade(t) {
    return t * t * (3 - 2 * t);
  }
  return function noise(x, y) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = fade(x - ix);
    const fy = fade(y - iy);
    const a = hash(ix, iy);
    const b = hash(ix + 1, iy);
    const c = hash(ix, iy + 1);
    const d = hash(ix + 1, iy + 1);
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
  };
}

/**
 * Генерирует карту местности с 5 типами грунта (Uint8Array).
 * Дорога делает дугу сверху, по прямой между стартом и целью лежат грязь и валуны,
 * снизу — песок и степь, что позволяет ярко учить разные стили езды.
 */
export function createTerrainMap({
  cols = 96,
  rows = 64,
  cellM = 0.5,
  seed = 42,
  preset = 'crusher',
} = {}) {
  const terrain = new Uint8Array(cols * rows);
  const widthM = cols * cellM;
  const heightM = rows * cellM;
  const noise1 = makeNoise2D(seed * 31 + 7);
  const noise2 = makeNoise2D(seed * 97 + 13);

  for (let r = 0; r < rows; r++) {
    const y = (r + 0.5) * cellM;
    for (let c = 0; c < cols; c++) {
      const x = (c + 0.5) * cellM;
      const n = noise1(x * 0.09, y * 0.09) * 0.65 + noise2(x * 0.2, y * 0.2) * 0.35;

      // Базовый грунт — степь (1) или песок (2) в нижней части
      let t = 1;
      if (y > heightM * 0.62 + (n - 0.5) * 6) {
        t = 2; // песок
      }

      // Центральная зона: болото/грязь (3) и гряда валунов (4) прямо на кратчайшем отрезке
      const dMud = Math.hypot((x - widthM * 0.42) / 9.5, (y - heightM * 0.52) / 6.2);
      if (dMud < 0.88 + (n - 0.5) * 0.28) {
        t = 3; // грязь
      }
      const dRock = Math.hypot((x - widthM * 0.64) / 7.5, (y - heightM * 0.48) / 7.0);
      if (dRock < 0.85 + (n - 0.5) * 0.26) {
        t = 4; // валуны
      }
      // Вторая гряда камней в нижней-правой области
      const dRock2 = Math.hypot((x - widthM * 0.30) / 5.5, (y - heightM * 0.78) / 4.5);
      if (dRock2 < 0.82 + (n - 0.5) * 0.2) {
        t = 4;
      }

      // Изогнутая дорога (0) по верхней дуге + ответвление через центр-низ
      const roadY = heightM * 0.5 - Math.sin((x / widthM) * Math.PI) * (heightM * 0.34);
      if (Math.abs(y - roadY) <= 1.35) {
        t = 0;
      }

      terrain[r * cols + c] = t;
    }
  }

  return {
    terrain,
    cols,
    rows,
    cellM,
    widthM,
    heightM,
    preset,
    defaultStart: [3.5, heightM * 0.5],
    defaultGoal: [widthM - 3.5, heightM * 0.5],
  };
}

// --- Бинарная мин-куча ---
class MinHeap {
  constructor(cap = 2048) {
    this.ids = new Int32Array(cap);
    this.keys = new Float32Array(cap);
    this.size = 0;
  }
  reset() {
    this.size = 0;
  }
  push(id, key) {
    if (this.size >= this.ids.length) {
      const n = this.ids.length * 2;
      const ni = new Int32Array(n);
      const nk = new Float32Array(n);
      ni.set(this.ids);
      nk.set(this.keys);
      this.ids = ni;
      this.keys = nk;
    }
    let i = this.size++;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.keys[p] <= key) break;
      this.ids[i] = this.ids[p];
      this.keys[i] = this.keys[p];
      i = p;
    }
    this.ids[i] = id;
    this.keys[i] = key;
  }
  pop() {
    if (this.size === 0) return -1;
    const top = this.ids[0];
    const lastId = this.ids[--this.size];
    const lastKey = this.keys[this.size];
    if (this.size > 0) {
      let i = 0;
      const half = this.size >> 1;
      while (i < half) {
        let child = (i << 1) + 1;
        const r = child + 1;
        if (r < this.size && this.keys[r] < this.keys[child]) child = r;
        if (lastKey <= this.keys[child]) break;
        this.ids[i] = this.ids[child];
        this.keys[i] = this.keys[child];
        i = child;
      }
      this.ids[i] = lastId;
      this.keys[i] = lastKey;
    }
    return top;
  }
}

const DX8 = new Int8Array([1, 0, -1, 0, 1, -1, -1, 1]);
const DY8 = new Int8Array([0, 1, 0, -1, 1, 1, -1, -1]);
const DLEN8 = new Float32Array([1, 1, 1, 1, Math.SQRT2, Math.SQRT2, Math.SQRT2, Math.SQRT2]);
const OCTILE_K = Math.SQRT2 - 1;

function clampCell(map, xM, yM) {
  const c = Math.max(0, Math.min(map.cols - 1, Math.floor(xM / map.cellM)));
  const r = Math.max(0, Math.min(map.rows - 1, Math.floor(yM / map.cellM)));
  return [c, r];
}

/**
 * Подсчитывает длину (в метрах), пройденную путём по каждому из 5 типов грунта.
 */
export function measureTerrainExposure(map, path) {
  const exposure = new Float32Array(NUM_TERRAIN_TYPES);
  let totalLengthM = 0;
  if (!path || path.length < 2) return { exposure, totalLengthM: 0 };

  const stepM = map.cellM * 0.5;
  for (let i = 1; i < path.length; i++) {
    const x0 = path[i - 1][0];
    const y0 = path[i - 1][1];
    const x1 = path[i][0];
    const y1 = path[i][1];
    const segLen = Math.hypot(x1 - x0, y1 - y0);
    if (segLen < 1e-6) continue;
    const samples = Math.max(1, Math.ceil(segLen / stepM));
    const ds = segLen / samples;
    for (let s = 0; s < samples; s++) {
      const t = (s + 0.5) / samples;
      const xm = x0 + (x1 - x0) * t;
      const ym = y0 + (y1 - y0) * t;
      const [c, r] = clampCell(map, xm, ym);
      const type = map.terrain[r * map.cols + c];
      exposure[type] += ds;
    }
    totalLengthM += segLen;
  }
  return { exposure, totalLengthM };
}

/**
 * Взвешенный 8-связный A* по карте местности с заданными весами 5 типов грунта.
 */
export function planTerrainPath(map, weights, start, goal, scratch = null) {
  const { cols, rows, cellM, terrain } = map;
  const n = cols * rows;
  const [sc, sr] = clampCell(map, start[0], start[1]);
  const [gc, gr] = clampCell(map, goal[0], goal[1]);
  const sIdx = sr * cols + sc;
  const gIdx = gr * cols + gc;

  let minW = Infinity;
  for (let i = 0; i < NUM_TERRAIN_TYPES; i++) {
    if (weights[i] < minW) minW = weights[i];
  }
  if (!(minW > 0)) minW = 1.0;

  const gScore = scratch?.gScore || new Float32Array(n);
  const parent = scratch?.parent || new Int32Array(n);
  const closed = scratch?.closed || new Uint8Array(n);
  const heap = scratch?.heap || new MinHeap(2048);

  gScore.fill(Infinity);
  parent.fill(-1);
  closed.fill(0);
  heap.reset();

  const hAt = (c, r) => {
    const dx = Math.abs(c - gc);
    const dy = Math.abs(r - gr);
    const mn = dx < dy ? dx : dy;
    const mx = dx > dy ? dx : dy;
    return (mx + OCTILE_K * mn) * cellM * minW;
  };

  gScore[sIdx] = 0;
  heap.push(sIdx, hAt(sc, sr));
  let expanded = 0;

  while (heap.size > 0) {
    const cur = heap.pop();
    if (closed[cur]) continue;
    closed[cur] = 1;
    expanded++;

    if (cur === gIdx) {
      const cells = [];
      let p = cur;
      while (p !== -1) {
        cells.push(p);
        if (p === sIdx) break;
        p = parent[p];
      }
      cells.reverse();
      const path = new Array(cells.length);
      for (let i = 0; i < cells.length; i++) {
        const ci = cells[i];
        const cc = ci % cols;
        const cr = (ci - cc) / cols;
        path[i] = [(cc + 0.5) * cellM, (cr + 0.5) * cellM];
      }
      const { exposure, totalLengthM } = measureTerrainExposure(map, path);
      return {
        path,
        pathLengthM: totalLengthM,
        totalCost: gScore[gIdx],
        terrainExposure: exposure,
        expanded,
        reached: true,
      };
    }

    const cx = cur % cols;
    const cy = (cur - cx) / cols;
    const wCur = weights[terrain[cur]];
    const baseG = gScore[cur];

    for (let d = 0; d < 8; d++) {
      const nx = cx + DX8[d];
      const ny = cy + DY8[d];
      if (nx < 0 || nx >= cols || ny < 0 || ny >= rows) continue;
      const ni = ny * cols + nx;
      if (closed[ni]) continue;
      const wNext = weights[terrain[ni]];
      const stepCost = DLEN8[d] * cellM * 0.5 * (wCur + wNext);
      const ng = baseG + stepCost;
      if (ng < gScore[ni]) {
        gScore[ni] = ng;
        parent[ni] = cur;
        heap.push(ni, ng + hAt(nx, ny));
      }
    }
  }

  return {
    path: [],
    pathLengthM: 0,
    totalCost: Infinity,
    terrainExposure: new Float32Array(NUM_TERRAIN_TYPES),
    expanded,
    reached: false,
  };
}

/**
 * Вычисляет пространственное сходство двух путей (0..1):
 * 1 — совпадают полностью, 0 — далеко друг от друга (среднее расстояние >= 10 м).
 */
export function computePathSimilarity(pathA, pathB) {
  if (!pathA.length || !pathB.length) return 0;
  const meanMinDist = (from, to) => {
    const stride = Math.max(1, Math.floor(from.length / 40));
    let sum = 0;
    let cnt = 0;
    for (let i = 0; i < from.length; i += stride) {
      const ax = from[i][0];
      const ay = from[i][1];
      let best = Infinity;
      for (let j = 0; j < to.length; j++) {
        const d = Math.hypot(ax - to[j][0], ay - to[j][1]);
        if (d < best) best = d;
      }
      sum += best;
      cnt++;
    }
    return sum / Math.max(1, cnt);
  };
  const avgDist = 0.5 * (meanMinDist(pathA, pathB) + meanMinDist(pathB, pathA));
  return Math.max(0, Math.min(1, 1 - avgDist / 10.0));
}

/**
 * Пошаговый обучатель весов грунтов по пути-примеру ученика (MMP / subgradient IRL).
 */
export function createTerrainLearner({
  map,
  demoPath,
  lr = 4.0,
  maxIters = 40,
  seed = 42,
} = {}) {
  if (!map) throw new Error('terrain learner requires map');
  if (!demoPath || demoPath.length < 2) throw new Error('terrain learner requires demoPath (>= 2 points)');
  void seed; // детерминированный алгоритм без стохастики

  const start = demoPath[0];
  const goal = demoPath[demoPath.length - 1];
  const { exposure: demoExposure, totalLengthM: demoLenM } = measureTerrainExposure(map, demoPath);

  // Доли грунтов в демонстрации
  const demoShares = new Float32Array(NUM_TERRAIN_TYPES);
  for (let t = 0; t < NUM_TERRAIN_TYPES; t++) {
    demoShares[t] = demoLenM > 1e-6 ? demoExposure[t] / demoLenM : 0;
  }

  // Начальные равные веса (модель ещё не знает предпочтений ученика)
  const weights = new Float32Array([1, 1, 1, 1, 1]);
  const bestWeights = new Float32Array([1, 1, 1, 1, 1]);

  // Переиспользуемые буферы для A* (без лишних аллокаций на кадр)
  const n = map.cols * map.rows;
  const scratch = {
    gScore: new Float32Array(n),
    parent: new Int32Array(n),
    closed: new Uint8Array(n),
    heap: new MinHeap(2048),
  };

  const state = {
    weights,
    bestWeights,
    demoExposure,
    modelExposure: new Float32Array(NUM_TERRAIN_TYPES),
    demoPath,
    modelPath: [],
    bestPath: [],
    start,
    goal,
    iteration: 0,
    maxIters,
    loss: Infinity,
    bestLoss: Infinity,
    similarity: 0,
    bestSimilarity: 0,
    done: false,
  };

  function normalizeWeights(w) {
    let minVal = Infinity;
    for (let t = 0; t < NUM_TERRAIN_TYPES; t++) {
      if (w[t] < minVal) minVal = w[t];
    }
    const scale = minVal > 1e-6 ? 1.0 / minVal : 1.0;
    for (let t = 0; t < NUM_TERRAIN_TYPES; t++) {
      w[t] = Math.max(1.0, Math.min(25.0, w[t] * scale));
    }
  }

  function step() {
    if (state.done) return state;

    const plan = planTerrainPath(map, weights, start, goal, scratch);
    state.modelPath = plan.path;
    state.modelExposure.set(plan.terrainExposure);

    // Считаем ошибку по профилю грунтов (L1-разница долей) и пространственное сходство
    let l1Loss = 0;
    const modelLenM = Math.max(1e-6, plan.pathLengthM);
    for (let t = 0; t < NUM_TERRAIN_TYPES; t++) {
      const mShare = plan.terrainExposure[t] / modelLenM;
      l1Loss += Math.abs(mShare - demoShares[t]);
    }
    const sim = computePathSimilarity(demoPath, plan.path);
    const combinedScore = l1Loss + (1 - sim) * 0.5;

    state.loss = l1Loss;
    state.similarity = sim;

    if (combinedScore < state.bestLoss) {
      state.bestLoss = combinedScore;
      state.bestSimilarity = sim;
      bestWeights.set(weights);
      state.bestPath = plan.path;
    }

    // Субградиентный шаг MMP (убывающий шаг обучения)
    const stepLr = lr / Math.sqrt(1 + state.iteration * 0.25);
    for (let t = 0; t < NUM_TERRAIN_TYPES; t++) {
      const diff = (plan.terrainExposure[t] - demoExposure[t]) / Math.max(1, demoLenM);
      // Если модель едет по грунту t чаще ученика (diff > 0) → делаем грунт t дороже
      weights[t] = Math.max(0.4, Math.min(25.0, weights[t] * Math.exp(stepLr * diff)));
    }
    normalizeWeights(weights);

    state.iteration++;
    if (state.iteration >= maxIters || (l1Loss < 0.04 && sim > 0.93)) {
      // Фиксируем лучшие веса в качестве итога
      weights.set(bestWeights);
      const finalPlan = planTerrainPath(map, bestWeights, start, goal, scratch);
      state.modelPath = finalPlan.path;
      state.modelExposure.set(finalPlan.terrainExposure);
      state.similarity = computePathSimilarity(demoPath, finalPlan.path);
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
