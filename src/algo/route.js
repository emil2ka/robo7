/**
 * @fileoverview Алгоритмы планирования траектории и разделяемого управления (гл. 5 «Маршрут»).
 * Чистый ES-модуль без DOM и Three.js; детерминированный ГПСЧ (Mulberry32), без Math.random.
 *
 * Поле: 48×32 м, клетка 0,25 м (192×128). Диагональное движение через угол препятствия запрещено.
 *
 * Параметры createPlanner(params):
 * - algo: 'random' | 'trace' | 'bug2' | 'astar' | 'dijkstra' | 'fog_astar' | 'aco'
 * - preset: 'convex' | 'pocket' | 'spiral' | 'ledge' | 'maze' | 'narrow' (или готовая grid Uint8Array(192*128))
 * - robotSizeM: 0.4 | 1.0 | 1.6 (диаметр робота, м; расширяет препятствия)
 * - start: [x, y] (м), goal: [x, y] (м)
 * - seed: целое число (по умолчанию 42)
 * - maxSteps: лимит шагов (для random по умолчанию 3000)
 * - visionM: радиус видимости для fog_astar (по умолчанию 5 м)
 * - antCount: число муравьёв для aco (по умолчанию 30), rho=0.1, alpha=1, beta=2
 *
 * Поля состояния (state):
 * - algo, termRu, done, reached, knewMap
 * - path: Array<[x, y]> (м), pathLengthM (м), steps, expanded, loopCount, looped, replanCount
 * - pos: [x, y] (м), start: [x, y] (м), goal: [x, y] (м)
 * - baseGrid: Uint8Array(192*128), grid: Uint8Array(192*128) (расширенная)
 * - cellState: Uint8Array(192*128) (0 не посещена, 1 открытый, 2 закрытый, 3 путь)
 * - knownGrid: Uint8Array(192*128) (для fog_astar: 0 неизвестно, 1 свободно, 2 препятствие)
 * - pheromone: Float32Array(192*128) (для aco)
 * - ants: Float32Array(antCount*2) (м, для aco)
 * - mLine, hitPoints, leavePoints (для bug2); loopPath (для trace)
 *
 * Разделяемое управление:
 * - assist(state, command, opts) → { command, correction, result, rays, rayAngles, minDistM, imminentCollision }
 *   15 лучей в секторе ±60° на дальность 4 м.
 *
 * Единицы: метры (м), радианы (рад), м/с.
 *
 * Что упрощено: 2D-сетка 0,25 м, точечный/круговой робот с известными координатами без скольжения и динамики.
 */

export const WIDTH_M = 48;
export const HEIGHT_M = 32;
export const CELL_M = 0.25;
export const COLS = 192; // 48 / 0.25
export const ROWS = 128; // 32 / 0.25
export const CELL_COUNT = COLS * ROWS; // 24576

export const ROBOT_SIZES_M = Object.freeze([0.4, 1.0, 1.6]);

export const SIMPLIFICATION =
  '2D-сетка 0,25 м, круговой робот без динамики; здесь робот точно знает, где он (в жизни это не так — гл. 8).';

export const ALGO_META = Object.freeze({
  random: {
    id: 'random',
    termRu: 'случайное направление',
    scienceRu: 'случайное блуждание с обходом',
    group: 'avoid',
    knewMap: false,
  },
  trace: {
    id: 'trace',
    termRu: 'трассировка вокруг препятствий',
    scienceRu: 'простой обход контура (Bug0)',
    group: 'avoid',
    knewMap: false,
  },
  bug2: {
    id: 'bug2',
    termRu: 'надёжная трассировка',
    scienceRu: 'Bug2',
    group: 'avoid',
    knewMap: false,
  },
  astar: {
    id: 'astar',
    termRu: 'поиск по графу (A*)',
    scienceRu: 'A* (8-связность, октильная эвристика)',
    group: 'graph',
    knewMap: true,
  },
  dijkstra: {
    id: 'dijkstra',
    termRu: 'поиск по графу (Дейкстра)',
    scienceRu: 'алгоритм Дейкстры',
    group: 'graph',
    knewMap: true,
  },
  fog_astar: {
    id: 'fog_astar',
    termRu: 'A* с туманом войны',
    scienceRu: 'повторный A* (идея D* Lite), видимость 5 м',
    group: 'graph',
    knewMap: false,
  },
  aco: {
    id: 'aco',
    termRu: 'интеллектуальный (муравьиный)',
    scienceRu: 'Ant Colony Optimization (30 муравьёв, ρ=0,1, α=1, β=2)',
    group: 'intelligent',
    knewMap: true,
  },
});

export const PRESET_NAMES = Object.freeze([
  'convex',
  'pocket',
  'spiral',
  'ledge',
  'maze',
  'narrow',
]);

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

// --- Координаты сетка ↔ метры ---
export function metersToCell(xM, yM) {
  const cx = Math.max(0, Math.min(COLS - 1, Math.floor(xM / CELL_M)));
  const cy = Math.max(0, Math.min(ROWS - 1, Math.floor(yM / CELL_M)));
  return [cx, cy];
}

export function cellToMeters(cx, cy) {
  return [(cx + 0.5) * CELL_M, (cy + 0.5) * CELL_M];
}

function idx(cx, cy) {
  return cy * COLS + cx;
}

function inBounds(cx, cy) {
  return cx >= 0 && cx < COLS && cy >= 0 && cy < ROWS;
}

// --- Построение карт-пресетов ---
function fillRectM(grid, x0, y0, x1, y1, val = 1) {
  const c0 = Math.max(0, Math.floor(x0 / CELL_M));
  const r0 = Math.max(0, Math.floor(y0 / CELL_M));
  const c1 = Math.min(COLS - 1, Math.ceil(x1 / CELL_M) - 1);
  const r1 = Math.min(ROWS - 1, Math.ceil(y1 / CELL_M) - 1);
  for (let r = r0; r <= r1; r++) {
    const rowOff = r * COLS;
    for (let c = c0; c <= c1; c++) {
      grid[rowOff + c] = val;
    }
  }
}

export function paintCircleM(grid, xM, yM, radiusM, val = 1) {
  const c0 = Math.max(0, Math.floor((xM - radiusM) / CELL_M));
  const r0 = Math.max(0, Math.floor((yM - radiusM) / CELL_M));
  const c1 = Math.min(COLS - 1, Math.ceil((xM + radiusM) / CELL_M));
  const r1 = Math.min(ROWS - 1, Math.ceil((yM + radiusM) / CELL_M));
  const r2 = radiusM * radiusM;
  for (let r = r0; r <= r1; r++) {
    const ym = (r + 0.5) * CELL_M;
    const dy = ym - yM;
    const rowOff = r * COLS;
    for (let c = c0; c <= c1; c++) {
      const xm = (c + 0.5) * CELL_M;
      const dx = xm - xM;
      if (dx * dx + dy * dy <= r2) grid[rowOff + c] = val;
    }
  }
}

/**
 * Создаёт карту препятствий по имени пресета.
 * Возвращает { grid: Uint8Array(192*128), start: [x, y], goal: [x, y], preset, narrowGapM? }.
 */
export function createPresetMap(preset = 'pocket') {
  const grid = new Uint8Array(CELL_COUNT);
  let start = [5, 16];
  let goal = [43, 16];
  let meta = {};

  switch (preset) {
    case 'convex': {
      // Выпуклый блок прямо на линии старт–цель
      fillRectM(grid, 19, 10, 29, 22, 1);
      break;
    }
    case 'pocket': {
      // U-карман, раскрытый к старту (слева) — классическая ловушка для простой трассировки
      fillRectM(grid, 28, 9, 30, 23, 1);   // задняя стенка
      fillRectM(grid, 15, 9, 30, 10.75, 1); // верхняя стенка
      fillRectM(grid, 15, 21.25, 30, 23, 1); // нижняя стенка
      // Небольшие зацепы внутрь у входа для выраженной ловушки
      fillRectM(grid, 15, 9, 16.75, 13.5, 1);
      fillRectM(grid, 15, 18.5, 16.75, 23, 1);
      start = [5, 16];
      goal = [43, 16];
      break;
    }
    case 'spiral': {
      // Спираль-тупик: старт снаружи, цель за вложенными стенками (или старт внутри спирали)
      // Внешняя коробка с выходом слева-снизу
      fillRectM(grid, 12, 5, 36, 6.5, 1);    // верх
      fillRectM(grid, 34.5, 5, 36, 27, 1);   // право
      fillRectM(grid, 12, 25.5, 36, 27, 1);  // низ
      fillRectM(grid, 12, 5, 13.5, 20, 1);   // левая стенка (выход снизу y=20..25.5)
      // Внутренний виток
      fillRectM(grid, 18, 10.5, 30, 12, 1);   // верхний внутренний
      fillRectM(grid, 18, 10.5, 19.5, 21, 1); // левый внутренний
      fillRectM(grid, 18, 19.5, 28, 21, 1);   // нижний внутренний
      fillRectM(grid, 26.5, 14.5, 28, 21, 1); // внутренний тупик
      start = [23, 16];
      goal = [43, 16];
      break;
    }
    case 'ledge': {
      // Уступ L
      fillRectM(grid, 22, 6, 24.5, 22, 1);
      fillRectM(grid, 13, 19.5, 24.5, 22, 1);
      start = [6, 15];
      goal = [42, 15];
      break;
    }
    case 'maze': {
      // Лабиринт с несколькими коридорами шириной 3–4 м (проходим даже при 1,6 м)
      fillRectM(grid, 11, 0, 12.5, 23, 1);
      fillRectM(grid, 19, 9, 20.5, 32, 1);
      fillRectM(grid, 27, 0, 28.5, 23, 1);
      fillRectM(grid, 35, 9, 36.5, 32, 1);
      // Дополнительный тупиковый аппендикс
      fillRectM(grid, 19, 9, 24, 10.5, 1);
      fillRectM(grid, 28.5, 18, 32.5, 19.5, 1);
      start = [5, 6];
      goal = [43, 26];
      break;
    }
    case 'narrow': {
      // Стена с узким проходом ~1,2 м (5 клеток = 1,25 м) в центре
      // и длинным обходным проходом шириной 4 м вверху (для робота 1,6 м).
      // y = 0..4 м — широкий обход; y = 4..15.25 — стена; y = 15.25..16.50 — проход 1,25 м (5 клеток); y = 16.50..32 — стена.
      fillRectM(grid, 23, 4.0, 25, 15.25, 1);
      fillRectM(grid, 23, 16.5, 25, 32.0, 1);
      start = [6, 16];
      goal = [42, 16];
      meta = { narrowGapM: 1.25, narrowGapCenter: [24, 15.875] };
      break;
    }
    default: {
      throw new Error(`Unknown preset: ${preset}`);
    }
  }

  return { grid, start, goal, preset, ...meta };
}

// --- Расширение препятствий под размер робота (точное расстояние центр-квадрат) ---
const _stencilCache = new Map();

function getInflationStencil(robotSizeM) {
  const key = Math.round(robotSizeM * 1000);
  if (_stencilCache.has(key)) return _stencilCache.get(key);
  const radius = robotSizeM * 0.5;
  const maxCells = Math.ceil(radius / CELL_M) + 1;
  const offsets = [];
  const r2 = (radius - 1e-6) * (radius - 1e-6);
  for (let dy = -maxCells; dy <= maxCells; dy++) {
    const distY = Math.max(0, Math.abs(dy) - 0.5) * CELL_M;
    for (let dx = -maxCells; dx <= maxCells; dx++) {
      const distX = Math.max(0, Math.abs(dx) - 0.5) * CELL_M;
      if (distX * distX + distY * distY < r2) {
        offsets.push(dx, dy);
      }
    }
  }
  const arr = new Int16Array(offsets);
  _stencilCache.set(key, arr);
  return arr;
}

/**
 * Расширяет препятствия сетки под диаметр робота robotSizeM (0.4 / 1.0 / 1.6 м).
 */
export function inflateGrid(baseGrid, robotSizeM = 0.4) {
  if (robotSizeM <= 0) return new Uint8Array(baseGrid);
  const out = new Uint8Array(CELL_COUNT);
  const stencil = getInflationStencil(robotSizeM);
  const sLen = stencil.length;

  for (let r = 0; r < ROWS; r++) {
    const rowOff = r * COLS;
    for (let c = 0; c < COLS; c++) {
      if (baseGrid[rowOff + c] === 0) continue;
      for (let k = 0; k < sLen; k += 2) {
        const nc = c + stencil[k];
        const nr = r + stencil[k + 1];
        if (nc >= 0 && nc < COLS && nr >= 0 && nr < ROWS) {
          out[nr * COLS + nc] = 1;
        }
      }
    }
  }
  return out;
}

// 8-связность с запретом диагонали через угол препятствия
const DIRS8_X = new Int8Array([1, 0, -1, 0, 1, -1, -1, 1]);
const DIRS8_Y = new Int8Array([0, 1, 0, -1, 1, 1, -1, -1]);
const DIRS8_COST = new Float32Array([
  CELL_M, CELL_M, CELL_M, CELL_M,
  CELL_M * Math.SQRT2, CELL_M * Math.SQRT2, CELL_M * Math.SQRT2, CELL_M * Math.SQRT2,
]);

function canStep8(grid, cx, cy, nx, ny) {
  if (!inBounds(nx, ny)) return false;
  if (grid[ny * COLS + nx] !== 0) return false;
  const dx = nx - cx;
  const dy = ny - cy;
  if (dx !== 0 && dy !== 0) {
    // Запрет срезания угла препятствия
    if (grid[cy * COLS + nx] !== 0 || grid[ny * COLS + cx] !== 0) return false;
  }
  return true;
}

export function computePathLengthM(path) {
  let total = 0;
  for (let i = 1; i < path.length; i++) {
    const dx = path[i][0] - path[i - 1][0];
    const dy = path[i][1] - path[i - 1][1];
    total += Math.hypot(dx, dy);
  }
  return total;
}

// --- Бинарная мин-куча без аллокаций объектов ---
class MinHeap {
  constructor(capacity = 4096) {
    this.ids = new Int32Array(capacity);
    this.keys = new Float32Array(capacity);
    this.size = 0;
  }
  reset() {
    this.size = 0;
  }
  push(id, key) {
    if (this.size >= this.ids.length) {
      const nextCap = this.ids.length * 2;
      const nIds = new Int32Array(nextCap);
      const nKeys = new Float32Array(nextCap);
      nIds.set(this.ids);
      nKeys.set(this.keys);
      this.ids = nIds;
      this.keys = nKeys;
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
        const right = child + 1;
        if (right < this.size && this.keys[right] < this.keys[child]) child = right;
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

// --- Вспомогательный синхронный A* (используется и в A*, и в Дейкстре, и в тумане войны) ---
const OCTILE_K = Math.SQRT2 - 1;

function octileH(cx, cy, gx, gy) {
  const dx = Math.abs(cx - gx);
  const dy = Math.abs(cy - gy);
  const mn = dx < dy ? dx : dy;
  const mx = dx > dy ? dx : dy;
  return (mx + OCTILE_K * mn) * CELL_M;
}

function reconstructCells(parent, startIdx, goalIdx) {
  const rev = [];
  let cur = goalIdx;
  let guard = CELL_COUNT + 5;
  while (cur !== -1 && guard-- > 0) {
    rev.push(cur);
    if (cur === startIdx) break;
    cur = parent[cur];
  }
  rev.reverse();
  return rev;
}

// --- 1. A* и Дейкстра (пошаговые) ---
function createGraphSearch(grid, baseGrid, startM, goalM, useHeuristic) {
  const [sx, sy] = metersToCell(startM[0], startM[1]);
  const [gx, gy] = metersToCell(goalM[0], goalM[1]);
  const sIdx = idx(sx, sy);
  const gIdx = idx(gx, gy);

  const gScore = new Float32Array(CELL_COUNT);
  gScore.fill(Infinity);
  const parent = new Int32Array(CELL_COUNT);
  parent.fill(-1);
  const cellState = new Uint8Array(CELL_COUNT); // 0 none, 1 open, 2 closed, 3 path
  const heap = new MinHeap(4096);

  const meta = useHeuristic ? ALGO_META.astar : ALGO_META.dijkstra;
  const state = {
    algo: meta.id,
    termRu: meta.termRu,
    scienceRu: meta.scienceRu,
    done: false,
    reached: false,
    knewMap: true,
    path: [],
    pathLengthM: 0,
    steps: 0,
    expanded: 0,
    loopCount: 0,
    looped: false,
    replanCount: 0,
    pos: cellToMeters(sx, sy),
    start: cellToMeters(sx, sy),
    goal: cellToMeters(gx, gy),
    baseGrid,
    grid,
    cellState,
  };

  if (grid[sIdx] !== 0 || grid[gIdx] !== 0) {
    state.done = true;
    state.reached = false;
  } else {
    gScore[sIdx] = 0;
    cellState[sIdx] = 1;
    heap.push(sIdx, useHeuristic ? octileH(sx, sy, gx, gy) : 0);
  }

  function step(budget = 96) {
    if (state.done) return state;
    let ops = 0;
    while (ops < budget && heap.size > 0) {
      const cur = heap.pop();
      if (cellState[cur] === 2) continue;
      cellState[cur] = 2;
      state.expanded++;
      state.steps++;
      ops++;

      const cx = cur % COLS;
      const cy = (cur - cx) / COLS;
      state.pos = cellToMeters(cx, cy);

      if (cur === gIdx) {
        const cells = reconstructCells(parent, sIdx, gIdx);
        const path = [];
        for (let i = 0; i < cells.length; i++) {
          const ci = cells[i];
          cellState[ci] = 3;
          const px = ci % COLS;
          const py = (ci - px) / COLS;
          path.push(cellToMeters(px, py));
        }
        state.path = path;
        state.pathLengthM = computePathLengthM(path);
        state.reached = true;
        state.done = true;
        return state;
      }

      const baseG = gScore[cur];
      for (let d = 0; d < 8; d++) {
        const nx = cx + DIRS8_X[d];
        const ny = cy + DIRS8_Y[d];
        if (!canStep8(grid, cx, cy, nx, ny)) continue;
        const ni = ny * COLS + nx;
        if (cellState[ni] === 2) continue;
        const ng = baseG + DIRS8_COST[d];
        if (ng < gScore[ni]) {
          gScore[ni] = ng;
          parent[ni] = cur;
          cellState[ni] = 1;
          const f = ng + (useHeuristic ? octileH(nx, ny, gx, gy) : 0);
          heap.push(ni, f);
        }
      }
    }

    if (heap.size === 0 && !state.done) {
      state.done = true;
      state.reached = false;
    }
    return state;
  }

  function run() {
    while (!state.done) step(2048);
    return state;
  }

  return {
    step,
    run,
    get done() { return state.done; },
    state,
  };
}

// --- 2. Случайное направление (лимит 3000 шагов) ---
function createRandomWalk(grid, baseGrid, startM, goalM, seed = 42, maxSteps = 3000) {
  const rng = createRng(seed);
  const [sx, sy] = metersToCell(startM[0], startM[1]);
  const [gx, gy] = metersToCell(goalM[0], goalM[1]);

  let cx = sx;
  let cy = sy;
  let wanderSteps = 0;
  let wanderDx = 0;
  let wanderDy = 0;

  const path = [cellToMeters(cx, cy)];
  const cellState = new Uint8Array(CELL_COUNT);
  cellState[idx(cx, cy)] = 3;

  const state = {
    algo: 'random',
    termRu: ALGO_META.random.termRu,
    scienceRu: ALGO_META.random.scienceRu,
    done: false,
    reached: false,
    knewMap: false,
    path,
    pathLengthM: 0,
    steps: 0,
    expanded: 0,
    loopCount: 0,
    looped: false,
    replanCount: 0,
    pos: path[0],
    start: cellToMeters(sx, sy),
    goal: cellToMeters(gx, gy),
    baseGrid,
    grid,
    cellState,
  };

  if (grid[idx(sx, sy)] !== 0 || grid[idx(gx, gy)] !== 0) {
    state.done = true;
  }

  function pickRandomFreeDir() {
    // Выбираем случайное из доступных 8 направлений
    const valid = [];
    for (let d = 0; d < 8; d++) {
      if (canStep8(grid, cx, cy, cx + DIRS8_X[d], cy + DIRS8_Y[d])) valid.push(d);
    }
    if (valid.length === 0) return null;
    const d = valid[Math.floor(rng() * valid.length)];
    return [DIRS8_X[d], DIRS8_Y[d]];
  }

  function step(budget = 8) {
    if (state.done) return state;
    for (let k = 0; k < budget && !state.done; k++) {
      if (cx === gx && cy === gy) {
        state.reached = true;
        state.done = true;
        break;
      }
      if (state.steps >= maxSteps) {
        state.done = true;
        state.reached = false;
        break;
      }

      let nx = cx;
      let ny = cy;
      let moved = false;

      if (wanderSteps > 0) {
        const tx = cx + wanderDx;
        const ty = cy + wanderDy;
        if (canStep8(grid, cx, cy, tx, ty)) {
          nx = tx;
          ny = ty;
          wanderSteps--;
          moved = true;
        } else {
          wanderSteps = 0;
        }
      }

      if (!moved) {
        // Шаг в направлении цели
        const dgx = Math.sign(gx - cx);
        const dgy = Math.sign(gy - cy);
        if (canStep8(grid, cx, cy, cx + dgx, cy + dgy)) {
          nx = cx + dgx;
          ny = cy + dgy;
          moved = true;
        } else {
          // Упёрлись — выбираем случайное направление на 8..22 шага
          const dir = pickRandomFreeDir();
          if (!dir) {
            state.done = true;
            state.reached = false;
            break;
          }
          wanderDx = dir[0];
          wanderDy = dir[1];
          wanderSteps = 7 + Math.floor(rng() * 16);
          nx = cx + wanderDx;
          ny = cy + wanderDy;
          moved = true;
        }
      }

      if (moved) {
        const stepDist = Math.hypot((nx - cx) * CELL_M, (ny - cy) * CELL_M);
        cx = nx;
        cy = ny;
        const p = cellToMeters(cx, cy);
        path.push(p);
        state.pathLengthM += stepDist;
        state.pos = p;
        state.steps++;
        state.expanded = state.steps;
        cellState[idx(cx, cy)] = 3;
      }
    }
    return state;
  }

  function run() {
    while (!state.done) step(256);
    return state;
  }

  return {
    step,
    run,
    get done() { return state.done; },
    state,
  };
}

// --- 4-связные направления (0:E, 1:S, 2:W, 3:N) для точного обхода контура ---
const C4_X = new Int8Array([1, 0, -1, 0]);
const C4_Y = new Int8Array([0, 1, 0, -1]);

function isFree4(grid, x, y) {
  return inBounds(x, y) && grid[y * COLS + x] === 0;
}

// Суперпокрытие / 4-связная линия Брезенхэма от (x0,y0) до (x1,y1)
function buildMLine4(x0, y0, x1, y1) {
  const cells = [];
  const mask = new Uint8Array(CELL_COUNT);
  let x = x0;
  let y = y0;
  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;

  const pushCell = (cx, cy) => {
    const ci = idx(cx, cy);
    if (!mask[ci]) {
      mask[ci] = 1;
      cells.push(ci);
    }
  };

  pushCell(x, y);
  while (x !== x1 || y !== y1) {
    const e2 = 2 * err;
    if (e2 > -dy && e2 < dx) {
      // Двигаемся строго 4-связно (сначала по доминирующей оси), чтобы линия не имела диагональных разрывов
      if (dx >= dy) {
        x += sx;
        err -= dy;
      } else {
        y += sy;
        err += dx;
      }
    } else if (e2 > -dy) {
      err -= dy;
      x += sx;
    } else {
      err += dx;
      y += sy;
    }
    pushCell(x, y);
  }
  return { cells, mask };
}

// --- 3. Простая трассировка вокруг препятствий (Bug0: в U-кармане зацикливается) ---
function createSimpleTrace(grid, baseGrid, startM, goalM, maxSteps = 4000, maxLoops = 3) {
  const [sx, sy] = metersToCell(startM[0], startM[1]);
  const [gx, gy] = metersToCell(goalM[0], goalM[1]);

  let cx = sx;
  let cy = sy;
  let mode = 0; // 0 = GO_TO_GOAL, 1 = FOLLOW_WALL (wall on right -> CCW / wall on left -> CW)
  let wallDir = 0; // 0..3
  // Запоминаем индекс первого посещения состояния (cell * 8 + mode*4 + dir)
  const visitedStep = new Int32Array(CELL_COUNT * 8);
  visitedStep.fill(-1);
  let cycleAnchor = -1;

  const path = [cellToMeters(cx, cy)];
  const cellState = new Uint8Array(CELL_COUNT);
  cellState[idx(cx, cy)] = 3;

  const state = {
    algo: 'trace',
    termRu: ALGO_META.trace.termRu,
    scienceRu: ALGO_META.trace.scienceRu,
    done: false,
    reached: false,
    knewMap: false,
    path,
    pathLengthM: 0,
    steps: 0,
    expanded: 0,
    loopCount: 0,
    looped: false,
    loopPath: [],
    replanCount: 0,
    pos: path[0],
    start: cellToMeters(sx, sy),
    goal: cellToMeters(gx, gy),
    baseGrid,
    grid,
    cellState,
  };

  if (grid[idx(sx, sy)] !== 0 || grid[idx(gx, gy)] !== 0) {
    state.done = true;
  }

  function goalStepDir4(x, y) {
    const dx = gx - x;
    const dy = gy - y;
    if (Math.abs(dx) >= Math.abs(dy)) {
      return dx > 0 ? 0 : 2;
    }
    return dy > 0 ? 1 : 3;
  }

  function step(budget = 8) {
    if (state.done) return state;

    for (let k = 0; k < budget && !state.done; k++) {
      if (cx === gx && cy === gy) {
        state.reached = true;
        state.done = true;
        break;
      }
      if (state.steps >= maxSteps) {
        state.done = true;
        state.reached = false;
        break;
      }

      const gDir = goalStepDir4(cx, cy);
      const gxNext = cx + C4_X[gDir];
      const gyNext = cy + C4_Y[gDir];
      // Вторичное направление к цели (для выхода из-за препятствия по диагонали к цели)
      const dx = gx - cx;
      const dy = gy - cy;
      let secDir = -1;
      if (dx !== 0 && dy !== 0) {
        secDir = Math.abs(dx) >= Math.abs(dy) ? (dy > 0 ? 1 : 3) : (dx > 0 ? 0 : 2);
      }

      if (mode === 0) {
        if (isFree4(grid, gxNext, gyNext)) {
          cx = gxNext;
          cy = gyNext;
        } else {
          // Упёрлись в препятствие — переходим в простой обход (стена справа → поворачиваем налево)
          mode = 1;
          wallDir = (gDir + 3) % 4; // препятствие справа от wallDir
        }
      }

      if (mode === 1) {
        // Наивное правило Bug0: как только путь прямо к цели свободен — сразу уходим со стены!
        if (isFree4(grid, gxNext, gyNext)) {
          mode = 0;
          cx = gxNext;
          cy = gyNext;
        } else {
          // Обход по правилу правой руки: сначала направо (к стене), прямо, налево, назад
          let moved = false;
          const tryOrder = [(wallDir + 1) % 4, wallDir, (wallDir + 3) % 4, (wallDir + 2) % 4];
          for (let i = 0; i < 4; i++) {
            const d = tryOrder[i];
            const nx = cx + C4_X[d];
            const ny = cy + C4_Y[d];
            if (isFree4(grid, nx, ny)) {
              wallDir = d;
              cx = nx;
              cy = ny;
              moved = true;
              break;
            }
          }
          if (!moved) {
            state.done = true;
            state.reached = false;
            break;
          }
        }
      }

      const prevP = path[path.length - 1];
      const curP = cellToMeters(cx, cy);
      const dist = Math.hypot(curP[0] - prevP[0], curP[1] - prevP[1]);
      if (dist > 0) {
        path.push(curP);
        state.pathLengthM += dist;
        state.pos = curP;
        state.steps++;
        state.expanded = state.steps;
        cellState[idx(cx, cy)] = 3;

        // Детектирование цикла: повторное посещение (клетка, режим, направление)
        const stateKey = idx(cx, cy) * 8 + mode * 4 + wallDir;
        if (visitedStep[stateKey] !== -1) {
          if (cycleAnchor === -1) {
            cycleAnchor = stateKey;
            state.loopCount = 1;
            state.looped = true;
            state.loopPath = path.slice(visitedStep[stateKey]);
          } else if (stateKey === cycleAnchor) {
            state.loopCount++;
            if (state.loopCount >= maxLoops) {
              state.done = true;
              state.reached = false;
              break;
            }
          }
        } else {
          visitedStep[stateKey] = path.length - 1;
        }
      }
      // На всякий случай игнорируем secDir warning
      void secDir;
    }
    return state;
  }

  function run() {
    while (!state.done) step(256);
    return state;
  }

  return {
    step,
    run,
    get done() { return state.done; },
    state,
  };
}

// --- 4. Надёжная трассировка (Bug2: выходит из любого кармана) ---
function createBug2(grid, baseGrid, startM, goalM, maxSteps = 25000) {
  const [sx, sy] = metersToCell(startM[0], startM[1]);
  const [gx, gy] = metersToCell(goalM[0], goalM[1]);

  const mLineData = buildMLine4(sx, sy, gx, gy);
  const mLineCells = mLineData.cells;
  const mLineMask = mLineData.mask;
  // Индекс каждой клетки на M-line для мгновенного шага вдоль линии к цели
  const mLinePos = new Int32Array(CELL_COUNT);
  mLinePos.fill(-1);
  for (let i = 0; i < mLineCells.length; i++) {
    mLinePos[mLineCells[i]] = i;
  }

  let cx = sx;
  let cy = sy;
  let mode = 0; // 0 = GO_ALONG_MLINE, 1 = FOLLOW_WALL
  let wallDir = 0;
  let hitDist = Infinity;
  let hitCellIdx = -1;
  let hitWallDir = -1;
  let wallStepsSinceHit = 0;

  const path = [cellToMeters(cx, cy)];
  const cellState = new Uint8Array(CELL_COUNT);
  cellState[idx(cx, cy)] = 3;

  const state = {
    algo: 'bug2',
    termRu: ALGO_META.bug2.termRu,
    scienceRu: ALGO_META.bug2.scienceRu,
    done: false,
    reached: false,
    knewMap: false,
    path,
    pathLengthM: 0,
    steps: 0,
    expanded: 0,
    loopCount: 0,
    looped: false,
    replanCount: 0,
    pos: path[0],
    start: cellToMeters(sx, sy),
    goal: cellToMeters(gx, gy),
    mLine: [cellToMeters(sx, sy), cellToMeters(gx, gy)],
    hitPoints: [],
    leavePoints: [],
    baseGrid,
    grid,
    cellState,
  };

  if (grid[idx(sx, sy)] !== 0 || grid[idx(gx, gy)] !== 0) {
    state.done = true;
  }

  function distToGoalM(x, y) {
    return Math.hypot((gx - x) * CELL_M, (gy - y) * CELL_M);
  }

  function step(budget = 12) {
    if (state.done) return state;

    for (let k = 0; k < budget && !state.done; k++) {
      if (cx === gx && cy === gy) {
        state.reached = true;
        state.done = true;
        break;
      }
      if (state.steps >= maxSteps) {
        state.done = true;
        state.reached = false;
        break;
      }

      if (mode === 0) {
        const curIdx = idx(cx, cy);
        const posInLine = mLinePos[curIdx];
        let nx, ny, blockedDir;

        if (posInLine >= 0 && posInLine + 1 < mLineCells.length) {
          const nextCell = mLineCells[posInLine + 1];
          nx = nextCell % COLS;
          ny = (nextCell - nx) / COLS;
          const dx = nx - cx;
          const dy = ny - cy;
          blockedDir = dx === 1 ? 0 : dy === 1 ? 1 : dx === -1 ? 2 : 3;
        } else {
          // Фолбэк (если вдруг сошли на 1 клетку)
          const dx = gx - cx;
          const dy = gy - cy;
          blockedDir = Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 0 : 2) : (dy > 0 ? 1 : 3);
          nx = cx + C4_X[blockedDir];
          ny = cy + C4_Y[blockedDir];
        }

        if (isFree4(grid, nx, ny)) {
          cx = nx;
          cy = ny;
        } else {
          // Точка встречи с препятствием (Hit Point)
          mode = 1;
          hitDist = distToGoalM(cx, cy);
          hitCellIdx = curIdx;
          // Препятствие по направлению blockedDir — держим его справа: начинаем движение налево
          wallDir = (blockedDir + 3) % 4;
          hitWallDir = wallDir;
          wallStepsSinceHit = 0;
          state.hitPoints.push(cellToMeters(cx, cy));
        }
      }

      if (mode === 1) {
        // Правило правой руки (стена справа)
        const tryOrder = [(wallDir + 1) % 4, wallDir, (wallDir + 3) % 4, (wallDir + 2) % 4];
        let moved = false;
        for (let i = 0; i < 4; i++) {
          const d = tryOrder[i];
          const nx = cx + C4_X[d];
          const ny = cy + C4_Y[d];
          if (isFree4(grid, nx, ny)) {
            wallDir = d;
            cx = nx;
            cy = ny;
            wallStepsSinceHit++;
            moved = true;
            break;
          }
        }
        if (!moved) {
          state.done = true;
          state.reached = false;
          break;
        }

        const curIdx = idx(cx, cy);
        // Условие выхода Bug2: вернулись на M-line, строго ближе к цели, и следующий шаг по M-line свободен
        if (mLineMask[curIdx]) {
          const curDist = distToGoalM(cx, cy);
          if (curDist < hitDist - 1e-6) {
            const posInLine = mLinePos[curIdx];
            if (curIdx === idx(gx, gy)) {
              mode = 0;
            } else if (posInLine >= 0 && posInLine + 1 < mLineCells.length) {
              const nextCell = mLineCells[posInLine + 1];
              const nx = nextCell % COLS;
              const ny = (nextCell - nx) / COLS;
              if (isFree4(grid, nx, ny)) {
                mode = 0;
                state.leavePoints.push(cellToMeters(cx, cy));
              }
            }
          }
        }

        // Если обошли всё препятствие и вернулись в точку встречи с тем же направлением — цель недостижима
        if (mode === 1 && wallStepsSinceHit > 2 && curIdx === hitCellIdx && wallDir === hitWallDir) {
          state.done = true;
          state.reached = false;
          break;
        }
      }

      const prevP = path[path.length - 1];
      const curP = cellToMeters(cx, cy);
      const dist = Math.hypot(curP[0] - prevP[0], curP[1] - prevP[1]);
      if (dist > 0) {
        path.push(curP);
        state.pathLengthM += dist;
        state.pos = curP;
        state.steps++;
        state.expanded = state.steps;
        cellState[idx(cx, cy)] = 3;
      }
    }
    return state;
  }

  function run() {
    while (!state.done) step(512);
    return state;
  }

  return {
    step,
    run,
    get done() { return state.done; },
    state,
  };
}

// --- 5. A* с туманом войны (видимость 5 м, перепланирование) ---
function createFogAStar(grid, baseGrid, startM, goalM, visionM = 5.0) {
  const [sx, sy] = metersToCell(startM[0], startM[1]);
  const [gx, gy] = metersToCell(goalM[0], goalM[1]);

  // 0 = неизвестно (считается свободным), 1 = известно свободно, 2 = известно препятствие
  const knownGrid = new Uint8Array(CELL_COUNT);
  const cellState = new Uint8Array(CELL_COUNT);
  // Буферы для повторного A* без аллокаций на кадр
  const gScore = new Float32Array(CELL_COUNT);
  const parent = new Int32Array(CELL_COUNT);
  const closedStamp = new Int32Array(CELL_COUNT);
  const openStamp = new Int32Array(CELL_COUNT);
  let stamp = 0;
  const heap = new MinHeap(4096);

  let cx = sx;
  let cy = sy;
  let plannedCells = [];
  let planCursor = 0;

  const path = [cellToMeters(cx, cy)];
  const state = {
    algo: 'fog_astar',
    termRu: ALGO_META.fog_astar.termRu,
    scienceRu: ALGO_META.fog_astar.scienceRu,
    done: false,
    reached: false,
    knewMap: false,
    path,
    pathLengthM: 0,
    steps: 0,
    expanded: 0,
    loopCount: 0,
    looped: false,
    replanCount: 0,
    visionM,
    pos: path[0],
    start: cellToMeters(sx, sy),
    goal: cellToMeters(gx, gy),
    plannedPath: [],
    baseGrid,
    grid,
    knownGrid,
    cellState,
  };

  if (grid[idx(sx, sy)] !== 0 || grid[idx(gx, gy)] !== 0) {
    state.done = true;
  }

  // Лучи видимости в радиусе visionM (без просвечивания сквозь стены)
  const visionCells = Math.ceil(visionM / CELL_M);
  const numRays = 128;
  const rayCos = new Float32Array(numRays);
  const raySin = new Float32Array(numRays);
  for (let i = 0; i < numRays; i++) {
    const a = (i / numRays) * Math.PI * 2;
    rayCos[i] = Math.cos(a);
    raySin[i] = Math.sin(a);
  }

  function reveal(rx, ry) {
    let newlyBlocked = false;
    const r0 = idx(rx, ry);
    knownGrid[r0] = grid[r0] === 0 ? 1 : 2;

    for (let i = 0; i < numRays; i++) {
      const dx = rayCos[i];
      const dy = raySin[i];
      for (let s = 1; s <= visionCells; s++) {
        const tx = Math.round(rx + dx * s);
        const ty = Math.round(ry + dy * s);
        if (!inBounds(tx, ty)) break;
        const ti = ty * COLS + tx;
        const isWall = grid[ti] !== 0;
        const nextVal = isWall ? 2 : 1;
        if (knownGrid[ti] !== nextVal) {
          knownGrid[ti] = nextVal;
          if (isWall) newlyBlocked = true;
        }
        if (isWall) break;
      }
    }
    return newlyBlocked;
  }

  function canStepKnown8(x, y, nx, ny) {
    if (!inBounds(nx, ny)) return false;
    if (knownGrid[ny * COLS + nx] === 2) return false;
    const dx = nx - x;
    const dy = ny - y;
    if (dx !== 0 && dy !== 0) {
      if (knownGrid[y * COLS + nx] === 2 || knownGrid[ny * COLS + x] === 2) return false;
    }
    return true;
  }

  function replan() {
    stamp++;
    heap.reset();
    const sIdx = idx(cx, cy);
    const gIdx = idx(gx, gy);
    gScore[sIdx] = 0;
    parent[sIdx] = -1;
    openStamp[sIdx] = stamp;
    heap.push(sIdx, octileH(cx, cy, gx, gy));
    state.replanCount++;

    while (heap.size > 0) {
      const cur = heap.pop();
      if (closedStamp[cur] === stamp) continue;
      closedStamp[cur] = stamp;
      state.expanded++;

      if (cur === gIdx) {
        plannedCells = reconstructCells(parent, sIdx, gIdx);
        planCursor = 1;
        state.plannedPath = plannedCells.map((ci) => cellToMeters(ci % COLS, (ci - (ci % COLS)) / COLS));
        return true;
      }

      const x = cur % COLS;
      const y = (cur - x) / COLS;
      const baseG = gScore[cur];

      for (let d = 0; d < 8; d++) {
        const nx = x + DIRS8_X[d];
        const ny = y + DIRS8_Y[d];
        if (!canStepKnown8(x, y, nx, ny)) continue;
        const ni = ny * COLS + nx;
        if (closedStamp[ni] === stamp) continue;
        const ng = baseG + DIRS8_COST[d];
        if (openStamp[ni] !== stamp || ng < gScore[ni]) {
          gScore[ni] = ng;
          parent[ni] = cur;
          openStamp[ni] = stamp;
          heap.push(ni, ng + octileH(nx, ny, gx, gy));
        }
      }
    }
    plannedCells = [];
    state.plannedPath = [];
    return false;
  }

  function planStillValid() {
    if (plannedCells.length === 0 || planCursor >= plannedCells.length) return false;
    let px = cx;
    let py = cy;
    for (let i = planCursor; i < plannedCells.length; i++) {
      const ci = plannedCells[i];
      const nx = ci % COLS;
      const ny = (ci - nx) / COLS;
      if (!canStepKnown8(px, py, nx, ny)) return false;
      px = nx;
      py = ny;
    }
    return true;
  }

  if (!state.done) {
    reveal(cx, cy);
    cellState[idx(cx, cy)] = 3;
    if (!replan()) {
      state.done = true;
      state.reached = false;
    }
  }

  function step(budget = 3) {
    if (state.done) return state;

    for (let k = 0; k < budget && !state.done; k++) {
      if (cx === gx && cy === gy) {
        state.reached = true;
        state.done = true;
        break;
      }
      if (state.steps > 10000) {
        state.done = true;
        state.reached = false;
        break;
      }

      reveal(cx, cy);
      if (!planStillValid()) {
        if (!replan()) {
          state.done = true;
          state.reached = false;
          break;
        }
      }

      const nextIdx = plannedCells[planCursor++];
      const nx = nextIdx % COLS;
      const ny = (nextIdx - nx) / COLS;

      // Проверяем фактическую проходимость (вдруг препятствие не успело попасть в луч)
      if (!canStep8(grid, cx, cy, nx, ny)) {
        knownGrid[nextIdx] = 2;
        if (!replan()) {
          state.done = true;
          state.reached = false;
          break;
        }
        continue;
      }

      const stepDist = Math.hypot((nx - cx) * CELL_M, (ny - cy) * CELL_M);
      cx = nx;
      cy = ny;
      const p = cellToMeters(cx, cy);
      path.push(p);
      state.pathLengthM += stepDist;
      state.pos = p;
      state.steps++;
      cellState[idx(cx, cy)] = 3;
    }
    return state;
  }

  function run() {
    while (!state.done) step(16);
    return state;
  }

  return {
    step,
    run,
    get done() { return state.done; },
    state,
  };
}

// --- 6. Муравьиный алгоритм (ACO: 30 муравьёв, ρ=0.1, α=1, β=2; феромон Float32Array) ---
function createACO(
  grid,
  baseGrid,
  startM,
  goalM,
  { seed = 42, antCount = 30, rho = 0.1, alpha = 1, beta = 2, maxIterations = 35 } = {}
) {
  const rng = createRng(seed);
  // Работаем на сетке масштаба 4×4 (48×32, шаг 1,0 м) для быстрого шага <= 2 мс
  // и проецируем феромон в полноразмерный Float32Array(192*128).
  // При этом для узкого прохода проверяем проходимость по исходной inflated grid:
  // крупная клетка свободна, если в ней есть хотя бы одна свободная мелкая клетка (сохраняем проход 1,2 м!).
  const SCALE = 4;
  const cCols = COLS / SCALE; // 48
  const cRows = ROWS / SCALE; // 32
  const cCount = cCols * cRows;
  const cStepM = CELL_M * SCALE; // 1.0 м

  const coarseGrid = new Uint8Array(cCount);
  for (let cr = 0; cr < cRows; cr++) {
    for (let cc = 0; cc < cCols; cc++) {
      let hasFree = false;
      for (let dr = 0; dr < SCALE && !hasFree; dr++) {
        const rr = cr * SCALE + dr;
        const rowOff = rr * COLS;
        for (let dc = 0; dc < SCALE; dc++) {
          if (grid[rowOff + cc * SCALE + dc] === 0) {
            hasFree = true;
            break;
          }
        }
      }
      coarseGrid[cr * cCols + cc] = hasFree ? 0 : 1;
    }
  }

  const csx = Math.max(0, Math.min(cCols - 1, Math.floor(startM[0] / cStepM)));
  const csy = Math.max(0, Math.min(cRows - 1, Math.floor(startM[1] / cStepM)));
  const cgx = Math.max(0, Math.min(cCols - 1, Math.floor(goalM[0] / cStepM)));
  const cgy = Math.max(0, Math.min(cRows - 1, Math.floor(goalM[1] / cStepM)));
  const csIdx = csy * cCols + csx;
  const cgIdx = cgy * cCols + cgx;

  // Эвристика η(cell): 1 / (distToGoal + 1) — только расстояние до цели, без подсказки A*
  const heuristic = new Float32Array(cCount);
  for (let r = 0; r < cRows; r++) {
    for (let c = 0; c < cCols; c++) {
      const d = Math.hypot(cgx - c, cgy - r);
      heuristic[r * cCols + c] = 1 / (d + 0.75);
    }
  }

  const coarsePher = new Float32Array(cCount);
  coarsePher.fill(1.0);
  const pheromone = new Float32Array(CELL_COUNT);
  const ants = new Float32Array(antCount * 2);
  const visitedMark = new Int32Array(cCount);
  let markStamp = 0;

  let bestLengthM = Infinity;
  let bestCells = null;
  let iterHistory = [];
  let iteration = 0;

  const state = {
    algo: 'aco',
    termRu: ALGO_META.aco.termRu,
    scienceRu: ALGO_META.aco.scienceRu,
    done: false,
    reached: false,
    knewMap: true,
    path: [],
    pathLengthM: 0,
    steps: 0,
    expanded: 0,
    iteration: 0,
    maxIterations,
    antCount,
    rho,
    alpha,
    beta,
    loopCount: 0,
    looped: false,
    replanCount: 0,
    bestLengthHistory: iterHistory,
    pos: [(csx + 0.5) * cStepM, (csy + 0.5) * cStepM],
    start: [startM[0], startM[1]],
    goal: [goalM[0], goalM[1]],
    baseGrid,
    grid,
    pheromone,
    ants,
  };

  if (coarseGrid[csIdx] !== 0 || coarseGrid[cgIdx] !== 0) {
    state.done = true;
  }

  function canStepCoarse8(x, y, nx, ny) {
    if (nx < 0 || nx >= cCols || ny < 0 || ny >= cRows) return false;
    if (coarseGrid[ny * cCols + nx] !== 0) return false;
    const dx = nx - x;
    const dy = ny - y;
    if (dx !== 0 && dy !== 0) {
      if (coarseGrid[y * cCols + nx] !== 0 || coarseGrid[ny * cCols + x] !== 0) return false;
    }
    return true;
  }

  // Удаление петель из пути муравья (стандартный приём в grid-ACO)
  function eraseLoops(rawCells) {
    const posInOut = new Int32Array(cCount);
    posInOut.fill(-1);
    const out = [];
    for (let i = 0; i < rawCells.length; i++) {
      const c = rawCells[i];
      const prev = posInOut[c];
      if (prev !== -1) {
        while (out.length > prev + 1) {
          posInOut[out.pop()] = -1;
        }
      } else {
        posInOut[c] = out.length;
        out.push(c);
      }
    }
    return out;
  }

  function runSingleAnt(antIdx, maxAntSteps = 320) {
    markStamp++;
    let x = csx;
    let y = csy;
    let prevDx = Math.sign(cgx - csx);
    let prevDy = Math.sign(cgy - csy);
    const raw = [csIdx];
    visitedMark[csIdx] = markStamp;

    const candX = new Int16Array(8);
    const candY = new Int16Array(8);
    const candW = new Float64Array(8);

    for (let s = 0; s < maxAntSteps; s++) {
      if (x === cgx && y === cgy) {
        ants[antIdx * 2] = (x + 0.5) * cStepM;
        ants[antIdx * 2 + 1] = (y + 0.5) * cStepM;
        const clean = eraseLoops(raw);
        let lenM = 0;
        for (let i = 1; i < clean.length; i++) {
          const ax = clean[i - 1] % cCols;
          const ay = (clean[i - 1] - ax) / cCols;
          const bx = clean[i] % cCols;
          const by = (clean[i] - bx) / cCols;
          lenM += Math.hypot(bx - ax, by - ay) * cStepM;
        }
        return { reached: true, cells: clean, lengthM: lenM };
      }

      let count = 0;
      let unvisitedCount = 0;
      let totalW = 0;

      // Собираем доступных соседей; если есть непосещённые, предпочитаем их
      for (let d = 0; d < 8; d++) {
        const nx = x + DIRS8_X[d];
        const ny = y + DIRS8_Y[d];
        if (!canStepCoarse8(x, y, nx, ny)) continue;
        const ni = ny * cCols + nx;
        const isUnvisited = visitedMark[ni] !== markStamp;
        if (isUnvisited) unvisitedCount++;
        candX[count] = nx;
        candY[count] = ny;
        count++;
      }
      if (count === 0) break;

      for (let i = 0; i < count; i++) {
        const nx = candX[i];
        const ny = candY[i];
        const ni = ny * cCols + nx;
        const isUnvisited = visitedMark[ni] !== markStamp;
        if (unvisitedCount > 0 && !isUnvisited) {
          candW[i] = 0;
          continue;
        }
        const tau = coarsePher[ni];
        const dx = nx - x;
        const dy = ny - y;
        const stepLen = (dx !== 0 && dy !== 0) ? Math.SQRT2 : 1.0;
        const dCur = Math.hypot(cgx - x, cgy - y);
        const dNext = Math.hypot(cgx - nx, cgy - ny);
        const progress = (dCur - dNext) / stepLen; // [-1..1]
        // Локальная эвристика η: прогресс к цели + близость к цели (без знания графа)
        const eta = Math.max(0.05, (0.6 + 0.55 * progress) * (1 / (0.15 * dNext + 1)));
        const dot = dx * prevDx + dy * prevDy;
        const inertia = dot > 0 ? 1.25 : dot === 0 ? 0.95 : 0.6;
        const w = Math.pow(tau, alpha) * Math.pow(eta, beta) * inertia;
        candW[i] = w;
        totalW += w;
      }

      let pick = 0;
      if (totalW > 0) {
        let r = rng() * totalW;
        for (let i = 0; i < count; i++) {
          r -= candW[i];
          if (r <= 0) {
            pick = i;
            break;
          }
        }
      } else {
        pick = Math.floor(rng() * count);
      }

      const nx = candX[pick];
      const ny = candY[pick];
      prevDx = nx - x;
      prevDy = ny - y;
      x = nx;
      y = ny;
      const ni = y * cCols + x;
      visitedMark[ni] = markStamp;
      raw.push(ni);
      state.expanded++;
    }

    ants[antIdx * 2] = (x + 0.5) * cStepM;
    ants[antIdx * 2 + 1] = (y + 0.5) * cStepM;
    return { reached: false, cells: null, lengthM: Infinity };
  }

  function syncPheromoneFine() {
    // Проецируем феромон на Float32Array(192*128)
    for (let cr = 0; cr < cRows; cr++) {
      for (let cc = 0; cc < cCols; cc++) {
        const val = coarsePher[cr * cCols + cc];
        const rBase = cr * SCALE;
        const cBase = cc * SCALE;
        for (let dr = 0; dr < SCALE; dr++) {
          const rowOff = (rBase + dr) * COLS + cBase;
          for (let dc = 0; dc < SCALE; dc++) {
            pheromone[rowOff + dc] = grid[rowOff + dc] === 0 ? val : 0;
          }
        }
      }
    }
  }

  function step() {
    if (state.done) return state;

    const successes = [];
    for (let a = 0; a < antCount; a++) {
      const res = runSingleAnt(a);
      if (res.reached) {
        successes.push(res);
        if (res.lengthM < bestLengthM) {
          bestLengthM = res.lengthM;
          bestCells = res.cells;
        }
      }
    }

    // Испарение феромона: τ ← (1 - ρ) · τ
    const evap = 1 - rho;
    for (let i = 0; i < cCount; i++) {
      coarsePher[i] = Math.max(0.05, coarsePher[i] * evap);
    }

    // Отложение феромона успешными муравьями: Δτ = Q / L
    const Q = 45.0;
    for (let s = 0; s < successes.length; s++) {
      const dep = Q / successes[s].lengthM;
      const cells = successes[s].cells;
      for (let i = 0; i < cells.length; i++) {
        coarsePher[cells[i]] = Math.min(50, coarsePher[cells[i]] + dep);
      }
    }
    // Элитное подкрепление лучшей тропы (ускоряет сходимость к короткому пути)
    if (bestCells) {
      const eliteDep = (Q * 1.5) / bestLengthM;
      for (let i = 0; i < bestCells.length; i++) {
        coarsePher[bestCells[i]] = Math.min(50, coarsePher[bestCells[i]] + eliteDep);
      }
    }

    syncPheromoneFine();

    iteration++;
    state.iteration = iteration;
    state.steps = iteration;
    if (bestCells) {
      const p = bestCells.map((ci) => [
        ((ci % cCols) + 0.5) * cStepM,
        (((ci - (ci % cCols)) / cCols) + 0.5) * cStepM,
      ]);
      state.path = p;
      state.pathLengthM = computePathLengthM(p);
      state.reached = true;
      state.pos = p[p.length - 1];
      iterHistory.push(state.pathLengthM);
    } else {
      iterHistory.push(Infinity);
    }

    if (iteration >= maxIterations) {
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

/**
 * Фабрика пошагового планировщика маршрута.
 */
export function createPlanner(params = {}) {
  const {
    algo = 'astar',
    preset = 'pocket',
    grid: customBaseGrid = null,
    robotSizeM = 0.4,
    start: customStart = null,
    goal: customGoal = null,
    seed = 42,
    maxSteps,
    visionM = 5.0,
    antCount = 30,
    rho = 0.1,
    alpha = 1,
    beta = 2,
    maxIterations = 35,
  } = params;

  const mapData = customBaseGrid
    ? { grid: customBaseGrid, start: customStart || [5, 16], goal: customGoal || [43, 16] }
    : createPresetMap(preset);

  const baseGrid = mapData.grid;
  const start = customStart || mapData.start;
  const goal = customGoal || mapData.goal;
  const inflated = inflateGrid(baseGrid, robotSizeM);

  switch (algo) {
    case 'random':
      return createRandomWalk(inflated, baseGrid, start, goal, seed, maxSteps ?? 3000);
    case 'trace':
      return createSimpleTrace(inflated, baseGrid, start, goal, maxSteps ?? 4000);
    case 'bug2':
      return createBug2(inflated, baseGrid, start, goal, maxSteps ?? 25000);
    case 'astar':
      return createGraphSearch(inflated, baseGrid, start, goal, true);
    case 'dijkstra':
      return createGraphSearch(inflated, baseGrid, start, goal, false);
    case 'fog_astar':
      return createFogAStar(inflated, baseGrid, start, goal, visionM);
    case 'aco':
      return createACO(inflated, baseGrid, start, goal, {
        seed,
        antCount,
        rho,
        alpha,
        beta,
        maxIterations,
      });
    default:
      throw new Error(`Unknown route algorithm: ${algo}`);
  }
}

// --- 7. Разделяемое управление: 15 лучей ±60° на 4 м ---
function wrapAngle(a) {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

/**
 * Точный луч по сетке (Amanatides-Woo DDA) до препятствия или maxRangeM.
 */
export function castRayM(grid, xM, yM, angleRad, maxRangeM = 4.0) {
  const dx = Math.cos(angleRad);
  const dy = Math.sin(angleRad);
  let cx = Math.floor(xM / CELL_M);
  let cy = Math.floor(yM / CELL_M);
  if (!inBounds(cx, cy) || grid[cy * COLS + cx] !== 0) return 0;

  const stepX = dx >= 0 ? 1 : -1;
  const stepY = dy >= 0 ? 1 : -1;
  const tDeltaX = dx !== 0 ? Math.abs(CELL_M / dx) : Infinity;
  const tDeltaY = dy !== 0 ? Math.abs(CELL_M / dy) : Infinity;

  const nextBoundX = (cx + (stepX > 0 ? 1 : 0)) * CELL_M;
  const nextBoundY = (cy + (stepY > 0 ? 1 : 0)) * CELL_M;
  let tMaxX = dx !== 0 ? (nextBoundX - xM) / dx : Infinity;
  let tMaxY = dy !== 0 ? (nextBoundY - yM) / dy : Infinity;

  let t = 0;
  while (t < maxRangeM) {
    if (tMaxX < tMaxY) {
      t = tMaxX;
      tMaxX += tDeltaX;
      cx += stepX;
    } else {
      t = tMaxY;
      tMaxY += tDeltaY;
      cy += stepY;
    }
    if (t >= maxRangeM) return maxRangeM;
    if (!inBounds(cx, cy) || grid[cy * COLS + cx] !== 0) {
      return Math.max(0, t);
    }
  }
  return maxRangeM;
}

/**
 * Разделяемое управление: 15 лучей ±60° на 4 м, поправка курса робота.
 *
 * @param {object} state - { x, y, heading, grid } (x, y в метрах, heading в рад, grid — Uint8Array(192*128))
 * @param {object} command - { vx, vy } ИЛИ { speed, angle } ИЛИ { throttle, steer }
 * @param {object} [opts] - { rayCount=15, halfFovDeg=60, rangeM=4.0, maxSpeed=4.0, enabled=true }
 * @returns {{ command: object, correction: object, result: object, rays: Float32Array, rayAngles: Float32Array, minDistM: number, imminentCollision: boolean }}
 */
export function assist(state, command, opts = {}) {
  const {
    rayCount = 15,
    halfFovDeg = 60,
    rangeM = 4.0,
    maxSpeed = 4.0,
    enabled = true,
  } = opts;

  const { x, y, heading = 0, grid } = state;

  // Нормализуем команду оператора в вектор (cmdVx, cmdVy)
  let cmdVx = 0;
  let cmdVy = 0;
  if (command && typeof command.vx === 'number' && typeof command.vy === 'number') {
    cmdVx = command.vx;
    cmdVy = command.vy;
  } else if (command && typeof command.angle === 'number') {
    const spd = command.speed ?? maxSpeed;
    cmdVx = Math.cos(command.angle) * spd;
    cmdVy = Math.sin(command.angle) * spd;
  } else if (command) {
    const spd = (command.throttle ?? 0) * maxSpeed;
    const ang = heading + (command.steer ?? 0);
    cmdVx = Math.cos(ang) * spd;
    cmdVy = Math.sin(ang) * spd;
  }

  const cmdSpeed = Math.hypot(cmdVx, cmdVy);
  const cmdAngle = cmdSpeed > 1e-6 ? Math.atan2(cmdVy, cmdVx) : heading;

  const rays = new Float32Array(rayCount);
  const rayAngles = new Float32Array(rayCount);
  const halfFovRad = (halfFovDeg * Math.PI) / 180;
  // 15 лучей ±60° направлены по курсу робота (лидар на корпусе)
  const centerAngle = heading;

  let minDistM = rangeM;
  for (let i = 0; i < rayCount; i++) {
    const frac = rayCount > 1 ? i / (rayCount - 1) : 0.5;
    const relAngle = -halfFovRad + frac * (2 * halfFovRad);
    const worldAngle = wrapAngle(centerAngle + relAngle);
    rayAngles[i] = worldAngle;
    const d = grid ? castRayM(grid, x, y, worldAngle, rangeM) : rangeM;
    rays[i] = d;
    if (d < minDistM) minDistM = d;
  }

  const cmdObj = { vx: cmdVx, vy: cmdVy, angle: cmdAngle, speed: cmdSpeed };

  if (!enabled || cmdSpeed < 1e-6 || !grid) {
    return {
      command: cmdObj,
      correction: { vx: 0, vy: 0, deltaAngle: 0, active: false },
      result: { ...cmdObj },
      rays,
      rayAngles,
      minDistM,
      imminentCollision: minDistM < 0.45,
    };
  }

  // Проверяем свободу в направлении команды оператора и в переднем секторе (±25°)
  const cmdClear = castRayM(grid, x, y, cmdAngle, rangeM);
  let forwardMin = cmdClear;
  for (let i = 0; i < rayCount; i++) {
    const relCmd = Math.abs(wrapAngle(rayAngles[i] - cmdAngle));
    if (relCmd <= (24 * Math.PI) / 180 && rays[i] < forwardMin) {
      forwardMin = rays[i];
    }
  }

  let resAngle = cmdAngle;
  let resSpeed = cmdSpeed;
  let active = false;

  if (forwardMin < rangeM * 0.8) {
    active = true;
    // Ищем самый свободный безопасный луч с учётом команды оператора и инерции текущего курса
    let bestRayIdx = Math.floor(rayCount / 2);
    let bestScore = -Infinity;
    for (let i = 0; i < rayCount; i++) {
      const dLeft = i > 0 ? rays[i - 1] : rays[i];
      const dRight = i < rayCount - 1 ? rays[i + 1] : rays[i];
      const clear = Math.min(rays[i], (dLeft + rays[i] + dRight) / 3);
      const diffCmd = Math.abs(wrapAngle(rayAngles[i] - cmdAngle));
      const diffHead = Math.abs(wrapAngle(rayAngles[i] - heading));
      const score = clear * 1.4 - 0.55 * diffCmd - 0.5 * diffHead;
      if (score > bestScore) {
        bestScore = score;
        bestRayIdx = i;
      }
    }

    const half = Math.floor(rayCount / 2);
    let leftClear = 0;
    let rightClear = 0;
    for (let i = 0; i < half; i++) leftClear += rays[i];
    for (let i = half + 1; i < rayCount; i++) rightClear += rays[i];
    const curSide = wrapAngle(heading - cmdAngle);
    const preferRight = Math.abs(curSide) > 0.15
      ? curSide > 0
      : rightClear >= leftClear;

    const bestAngle = rayAngles[bestRayIdx];
    const bestClear = rays[bestRayIdx];
    const urgency = Math.min(1, (rangeM * 0.8 - forwardMin) / (rangeM * 0.8));

    if (bestClear > 1.4) {
      let targetAngle = bestAngle;
      // При почти лобовой симметрии к стене выбираем устойчивую сторону обхода
      if (Math.abs(wrapAngle(bestAngle - cmdAngle)) < 0.2 && forwardMin < 2.2) {
        targetAngle = wrapAngle(cmdAngle + (preferRight ? 1 : -1) * halfFovRad * 0.85);
      }
      const delta = wrapAngle(targetAngle - cmdAngle);
      resAngle = wrapAngle(cmdAngle + delta * (0.65 + 0.35 * urgency));
      resSpeed = cmdSpeed * (forwardMin < 1.0 ? Math.max(0.55, forwardMin / 1.0) : 1.0);
    } else {
      // Впереди сплошная стена — уводим плавно вдоль касательной, сохраняя выбранную сторону
      const turnSign = preferRight ? 1 : -1;
      resAngle = wrapAngle(heading + turnSign * (Math.PI * 0.38));
      resSpeed = cmdSpeed * (minDistM < 0.45 ? 0.45 : 0.75);
    }

    // Финальная страховка: если выбранный курс ведёт вплотную к стене (< 0.45 м), отворачиваем до первого безопасного луча
    if (castRayM(grid, x, y, resAngle, 1.0) < 0.45) {
      const turnSign = preferRight ? 1 : -1;
      for (let stepDeg = 15; stepDeg <= 150; stepDeg += 15) {
        const cand = wrapAngle(resAngle + turnSign * ((stepDeg * Math.PI) / 180));
        if (castRayM(grid, x, y, cand, 1.2) >= 0.9) {
          resAngle = cand;
          break;
        }
      }
    }
  }

  const resVx = Math.cos(resAngle) * resSpeed;
  const resVy = Math.sin(resAngle) * resSpeed;
  const corrVx = resVx - cmdVx;
  const corrVy = resVy - cmdVy;
  const deltaAngle = wrapAngle(resAngle - cmdAngle);

  return {
    command: cmdObj,
    correction: {
      vx: corrVx,
      vy: corrVy,
      deltaAngle,
      active: active && Math.hypot(corrVx, corrVy) > 1e-3,
    },
    result: {
      vx: resVx,
      vy: resVy,
      angle: resAngle,
      speed: resSpeed,
    },
    rays,
    rayAngles,
    minDistM,
    imminentCollision: forwardMin < 0.55,
  };
}

/**
 * Пошаговый симулятор разделяемого управления для демонстрации и проверки столкновений.
 */
export function createSharedControlSim({
  preset = 'convex',
  grid: customBaseGrid = null,
  robotSizeM = 0.4,
  start: customStart = null,
  goal: customGoal = null,
  assistEnabled = true,
  speedMps = 4.0,
  dt = 0.05,
  maxSteps = 450,
} = {}) {
  const mapData = customBaseGrid
    ? { grid: customBaseGrid, start: customStart || [5, 16], goal: customGoal || [43, 16] }
    : createPresetMap(preset);

  const baseGrid = mapData.grid;
  const grid = inflateGrid(baseGrid, robotSizeM);
  const start = customStart || mapData.start;
  const goal = customGoal || mapData.goal;

  const state = {
    x: start[0],
    y: start[1],
    heading: Math.atan2(goal[1] - start[1], goal[0] - start[0]),
    grid,
    baseGrid,
    start,
    goal,
    assistEnabled,
    done: false,
    reached: false,
    steps: 0,
    collisions: 0,
    correctionCount: 0,
    path: [[start[0], start[1]]],
    lastAssist: null,
  };

  function step(operatorCommand = null) {
    if (state.done) return state;

    const toGoalAngle = Math.atan2(goal[1] - state.y, goal[0] - state.x);
    const cmd = operatorCommand || { angle: toGoalAngle, speed: speedMps };
    const out = assist(state, cmd, { enabled: state.assistEnabled, maxSpeed: speedMps });
    state.lastAssist = out;
    if (out.correction.active) state.correctionCount++;

    const nx = state.x + out.result.vx * dt;
    const ny = state.y + out.result.vy * dt;
    const [ncx, ncy] = metersToCell(nx, ny);

    if (!inBounds(ncx, ncy) || grid[ncy * COLS + ncx] !== 0) {
      state.collisions++;
    } else {
      state.x = nx;
      state.y = ny;
      if (out.result.speed > 1e-3) state.heading = out.result.angle;
      state.path.push([state.x, state.y]);
    }

    state.steps++;
    if (Math.hypot(goal[0] - state.x, goal[1] - state.y) <= 1.0) {
      state.reached = true;
      state.done = true;
    } else if (state.steps >= maxSteps) {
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
