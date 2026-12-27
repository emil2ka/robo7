/**
 * @fileoverview Групповое поведение в природе и обществе: Boids, муравьиный след гнездо–корм и футбол 11 игроков (гл. 6 «Рой», экран 3).
 * Чистый ES-модуль без DOM и Three.js; детерминированный ГПСЧ (Mulberry32), без Math.random.
 *
 * 1) createBoids(params):
 *    - count=45, widthM=36, heightM=26, dt=0.05, seed=42
 *    - Параметры правил: rSep=1.5 м (wSep=1.5), rAli=5.0 м (wAli=1.0), rCoh=5.0 м (wCoh=1.0)
 *    - Отключаемые правила: separation=true, alignment=true, cohesion=true (можно менять на лету через setRules())
 *    - Поля state: x, y, vx, vy (Float32Array), rules, metrics { polarization, meanNearestDist, avgNeighbors }, steps, time, done
 *
 * 2) createAntForaging(params):
 *    - antCount=70, cols=64, rows=44, cellM=0.5 (32×22 м), rho=0.012, seed=42, maxSteps=600
 *    - Гнездо слева, корм справа; два феромонных поля: homePheromone и foodPheromone (Float32Array)
 *    - Поля state: antX, antY, antAngle (Float32Array), antCarrying (Uint8Array),
 *      homePheromone, foodPheromone (Float32Array), nest, food, foodDelivered, trailStrength, steps, done
 *
 * 3) createFootball(params):
 *    - 11 игроков команды (1 ВР + 4 ЗАЩ + 4 ПЗ + 2 НАП) + 11 соперников + мяч на поле 100×64 м
 *    - Комбинированное управление: тренер задаёт общую тактику setTactic('defense'|'balanced'|'attack'),
 *      а игроки принимают местные решения (отбор ближайшим, пас открытому, дриблинг, локальная дистанция)
 *    - Поля state: players (11), opponents (11), ball, tactic, stats { passes, shots, teamAvgX, minTeammateDist, coachOrders }, time, done
 *
 * Единицы: метры (м), секунды (с), м/с, радианы (рад).
 *
 * Что упрощено: 2D-движение частиц/точек с локальными правилами без аэродинамики птиц, физики мяча и выносливости.
 */

export const BOIDS_DEFAULTS = Object.freeze({
  rSep: 1.5,
  rAli: 5.0,
  rCoh: 5.0,
  wSep: 1.5,
  wAli: 1.0,
  wCoh: 1.0,
});

export const SIMPLIFICATION =
  '2D-модели с простыми локальными правилами: без аэродинамики птиц, запаха ветра у муравьёв и физики отскока мяча.';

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

function wrapDelta(d, size) {
  if (d > size * 0.5) return d - size;
  if (d < -size * 0.5) return d + size;
  return d;
}

function wrapPos(v, size) {
  let r = v % size;
  if (r < 0) r += size;
  return r;
}

// ============================================================================
// 1. BOIDS (r = 1.5 / 5 / 5 м, веса = 1.5 / 1 / 1, отключаемые правила)
// ============================================================================
export function createBoids(params = {}) {
  const {
    count = 45,
    widthM = 36,
    heightM = 26,
    speedMps = 4.5,
    maxAccel = 9.0,
    rSep = BOIDS_DEFAULTS.rSep,
    rAli = BOIDS_DEFAULTS.rAli,
    rCoh = BOIDS_DEFAULTS.rCoh,
    wSep = BOIDS_DEFAULTS.wSep,
    wAli = BOIDS_DEFAULTS.wAli,
    wCoh = BOIDS_DEFAULTS.wCoh,
    separation = true,
    alignment = true,
    cohesion = true,
    dt = 0.05,
    maxSteps = 400,
    seed = 42,
  } = params;

  const rng = createRng(seed);
  const x = new Float32Array(count);
  const y = new Float32Array(count);
  const vx = new Float32Array(count);
  const vy = new Float32Array(count);
  const ax = new Float32Array(count);
  const ay = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    x[i] = rng() * widthM;
    y[i] = rng() * heightM;
    const ang = rng() * Math.PI * 2;
    vx[i] = Math.cos(ang) * speedMps;
    vy[i] = Math.sin(ang) * speedMps;
  }

  const rules = {
    separation,
    alignment,
    cohesion,
    rSep,
    rAli,
    rCoh,
    wSep,
    wAli,
    wCoh,
  };

  const state = {
    count,
    widthM,
    heightM,
    x,
    y,
    vx,
    vy,
    rules,
    metrics: {
      polarization: 0,
      meanNearestDist: 0,
      avgNeighbors: 0,
    },
    steps: 0,
    time: 0,
    done: false,
  };

  function computeMetrics() {
    let sumVx = 0;
    let sumVy = 0;
    let sumNearest = 0;
    let sumNeighbors = 0;
    const neighR2 = rules.rCoh * rules.rCoh;

    for (let i = 0; i < count; i++) {
      const spd = Math.hypot(vx[i], vy[i]) || 1;
      sumVx += vx[i] / spd;
      sumVy += vy[i] / spd;

      let minD2 = Infinity;
      let neigh = 0;
      for (let j = 0; j < count; j++) {
        if (i === j) continue;
        const dx = wrapDelta(x[j] - x[i], widthM);
        const dy = wrapDelta(y[j] - y[i], heightM);
        const d2 = dx * dx + dy * dy;
        if (d2 < minD2) minD2 = d2;
        if (d2 <= neighR2) neigh++;
      }
      sumNearest += Math.sqrt(minD2);
      sumNeighbors += neigh;
    }

    state.metrics.polarization = Math.hypot(sumVx, sumVy) / count;
    state.metrics.meanNearestDist = sumNearest / count;
    state.metrics.avgNeighbors = sumNeighbors / count;
  }

  computeMetrics();

  function setRules(patch) {
    Object.assign(rules, patch);
  }

  function step() {
    if (state.done) return state;

    const rSep2 = rules.rSep * rules.rSep;
    const rAli2 = rules.rAli * rules.rAli;
    const rCoh2 = rules.rCoh * rules.rCoh;

    for (let i = 0; i < count; i++) {
      let sepX = 0, sepY = 0, sepN = 0;
      let aliX = 0, aliY = 0, aliN = 0;
      let cohX = 0, cohY = 0, cohN = 0;

      const xi = x[i];
      const yi = y[i];

      for (let j = 0; j < count; j++) {
        if (i === j) continue;
        const dx = wrapDelta(x[j] - xi, widthM);
        const dy = wrapDelta(y[j] - yi, heightM);
        const d2 = dx * dx + dy * dy;
        if (d2 < 1e-8) continue;

        if (rules.separation && d2 < rSep2) {
          const d = Math.sqrt(d2);
          // Сильное обратное отталкивание внутри 1,5 м
          const w = (rules.rSep - d) / (d + 0.08);
          sepX -= (dx / d) * w;
          sepY -= (dy / d) * w;
          sepN++;
        }
        if (rules.alignment && d2 < rAli2) {
          aliX += vx[j];
          aliY += vy[j];
          aliN++;
        }
        if (rules.cohesion && d2 < rCoh2) {
          cohX += dx;
          cohY += dy;
          cohN++;
        }
      }

      let fx = 0;
      let fy = 0;

      if (sepN > 0) {
        const sLen = Math.hypot(sepX, sepY) || 1;
        fx += (sepX / sLen) * speedMps * rules.wSep * 1.8;
        fy += (sepY / sLen) * speedMps * rules.wSep * 1.8;
      }
      if (aliN > 0) {
        const avgVx = aliX / aliN;
        const avgVy = aliY / aliN;
        const aLen = Math.hypot(avgVx, avgVy) || 1;
        fx += ((avgVx / aLen) * speedMps - vx[i]) * rules.wAli * 1.25;
        fy += ((avgVy / aLen) * speedMps - vy[i]) * rules.wAli * 1.25;
      }
      if (cohN > 0) {
        const cx = cohX / cohN;
        const cy = cohY / cohN;
        const cLen = Math.hypot(cx, cy) || 1;
        fx += ((cx / cLen) * speedMps - vx[i]) * rules.wCoh * 0.85;
        fy += ((cy / cLen) * speedMps - vy[i]) * rules.wCoh * 0.85;
      }

      const fMag = Math.hypot(fx, fy);
      if (fMag > maxAccel) {
        fx = (fx / fMag) * maxAccel;
        fy = (fy / fMag) * maxAccel;
      }
      ax[i] = fx;
      ay[i] = fy;
    }

    for (let i = 0; i < count; i++) {
      let nvx = vx[i] + ax[i] * dt;
      let nvy = vy[i] + ay[i] * dt;
      const spd = Math.hypot(nvx, nvy) || 1;
      nvx = (nvx / spd) * speedMps;
      nvy = (nvy / spd) * speedMps;
      vx[i] = nvx;
      vy[i] = nvy;
      x[i] = wrapPos(x[i] + nvx * dt, widthM);
      y[i] = wrapPos(y[i] + nvy * dt, heightM);
    }

    state.steps++;
    state.time += dt;
    computeMetrics();

    if (state.steps >= maxSteps) {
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
    setRules,
    get done() { return state.done; },
    state,
  };
}

// ============================================================================
// 2. МУРАВЬИНЫЙ СЛЕД ГНЕЗДО–КОРМ (двойной феромон)
// ============================================================================
export function createAntForaging(params = {}) {
  const {
    antCount = 70,
    cols = 64,
    rows = 44,
    cellM = 0.5,
    rho = 0.008,
    speedMps = 4.5,
    dt = 0.1,
    maxSteps = 550,
    seed = 42,
  } = params;

  const rng = createRng(seed);
  const widthM = cols * cellM;
  const heightM = rows * cellM;
  const cellCount = cols * rows;

  const nest = { x: widthM * 0.18, y: heightM * 0.5, radiusM: 2.0 };
  const food = { x: widthM * 0.82, y: heightM * 0.5, radiusM: 2.4 };

  const homePheromone = new Float32Array(cellCount);
  const foodPheromone = new Float32Array(cellCount);

  const antX = new Float32Array(antCount);
  const antY = new Float32Array(antCount);
  const antAngle = new Float32Array(antCount);
  const antCarrying = new Uint8Array(antCount); // 0 = ищет корм, 1 = несёт в гнездо
  const antStrength = new Float32Array(antCount);

  for (let i = 0; i < antCount; i++) {
    antX[i] = nest.x + (rng() - 0.5) * 1.4;
    antY[i] = nest.y + (rng() - 0.5) * 1.4;
    antAngle[i] = rng() * Math.PI * 2;
    antCarrying[i] = 0;
    antStrength[i] = 1.0;
  }

  const deliveryTimes = [];

  const state = {
    antCount,
    cols,
    rows,
    cellM,
    widthM,
    heightM,
    nest,
    food,
    antX,
    antY,
    antAngle,
    antCarrying,
    homePheromone,
    foodPheromone,
    foodDelivered: 0,
    deliveryTimes,
    trailStrength: 0,
    steps: 0,
    time: 0,
    done: false,
  };

  function sampleField(field, xm, ym) {
    const c = Math.floor(xm / cellM);
    const r = Math.floor(ym / cellM);
    if (c < 0 || c >= cols || r < 0 || r >= rows) return -1;
    return field[r * cols + c];
  }

  function deposit(field, xm, ym, amount) {
    const c = Math.max(0, Math.min(cols - 1, Math.floor(xm / cellM)));
    const r = Math.max(0, Math.min(rows - 1, Math.floor(ym / cellM)));
    const i = r * cols + c;
    field[i] = Math.min(12.0, field[i] + amount);
  }

  const SENSOR_DIST = 1.4;
  const SENSOR_ANGLE = 0.6; // ~34°

  function step() {
    if (state.done) return state;

    const evap = 1 - rho;
    let sumFoodPher = 0;
    for (let i = 0; i < cellCount; i++) {
      homePheromone[i] *= evap;
      foodPheromone[i] *= evap;
      sumFoodPher += foodPheromone[i];
    }
    state.trailStrength = sumFoodPher;

    for (let i = 0; i < antCount; i++) {
      let x = antX[i];
      let y = antY[i];
      let ang = antAngle[i];
      const carrying = antCarrying[i];

      // Выбираем целевой феромон: ищем корм → нюхаем foodPheromone, несём корм → нюхаем homePheromone
      const senseField = carrying ? homePheromone : foodPheromone;
      const dropField = carrying ? foodPheromone : homePheromone;

      // Откладываем феромон (затухает по мере удаления от источника — градиент!)
      deposit(dropField, x, y, antStrength[i] * (carrying ? 0.55 : 0.25));
      antStrength[i] *= 0.992;

      // Ощупываем 3 антеннами (лево, прямо, право)
      const sL = sampleField(senseField, x + Math.cos(ang - SENSOR_ANGLE) * SENSOR_DIST, y + Math.sin(ang - SENSOR_ANGLE) * SENSOR_DIST);
      const sC = sampleField(senseField, x + Math.cos(ang) * SENSOR_DIST, y + Math.sin(ang) * SENSOR_DIST);
      const sR = sampleField(senseField, x + Math.cos(ang + SENSOR_ANGLE) * SENSOR_DIST, y + Math.sin(ang + SENSOR_ANGLE) * SENSOR_DIST);

      // Если цель совсем рядом (обоняние/зрение на 3,5 м), доворачиваем прямо на неё
      const target = carrying ? nest : food;
      const dTarget = Math.hypot(target.x - x, target.y - y);
      if (dTarget < 4.5) {
        ang = Math.atan2(target.y - y, target.x - x);
      } else if (sC > 0.02 || sL > 0.02 || sR > 0.02) {
        if (sC >= sL && sC >= sR) {
          ang += (rng() - 0.5) * 0.16;
        } else if (sL > sR) {
          ang -= 0.36 + rng() * 0.1;
        } else {
          ang += 0.36 + rng() * 0.1;
        }
      } else {
        // Свободный поиск со случайным блужданием
        ang += (rng() - 0.5) * 0.52;
      }

      let nx = x + Math.cos(ang) * speedMps * dt;
      let ny = y + Math.sin(ang) * speedMps * dt;

      // Мягкое отражение от границ поля
      if (nx < 0.8 || nx > widthM - 0.8) {
        ang = Math.PI - ang;
        nx = Math.max(0.8, Math.min(widthM - 0.8, nx));
      }
      if (ny < 0.8 || ny > heightM - 0.8) {
        ang = -ang;
        ny = Math.max(0.8, Math.min(heightM - 0.8, ny));
      }

      // Проверка достижения корма или гнезда
      if (!carrying && Math.hypot(nx - food.x, ny - food.y) <= food.radiusM) {
        antCarrying[i] = 1;
        antStrength[i] = 1.0;
        ang += Math.PI; // разворот домой
      } else if (carrying && Math.hypot(nx - nest.x, ny - nest.y) <= nest.radiusM) {
        antCarrying[i] = 0;
        antStrength[i] = 1.0;
        state.foodDelivered++;
        deliveryTimes.push(state.time);
        ang += Math.PI; // обратно за кормом
      }

      antX[i] = nx;
      antY[i] = ny;
      antAngle[i] = ang;
    }

    state.steps++;
    state.time += dt;
    if (state.steps >= maxSteps) {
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
// 3. ФУТБОЛ 11 ИГРОКОВ (тренер — центр, игроки — местные решения)
// ============================================================================
const FORMATION_442 = Object.freeze([
  { role: 'GK', bx: 0.06, by: 0.50 },
  { role: 'DF', bx: 0.24, by: 0.16 },
  { role: 'DF', bx: 0.22, by: 0.39 },
  { role: 'DF', bx: 0.22, by: 0.61 },
  { role: 'DF', bx: 0.24, by: 0.84 },
  { role: 'MF', bx: 0.48, by: 0.15 },
  { role: 'MF', bx: 0.45, by: 0.39 },
  { role: 'MF', bx: 0.45, by: 0.61 },
  { role: 'MF', bx: 0.48, by: 0.85 },
  { role: 'FW', bx: 0.68, by: 0.37 },
  { role: 'FW', bx: 0.68, by: 0.63 },
]);

const TACTIC_OFFSETS = Object.freeze({
  defense: { shiftX: -12, pressRadius: 14, passBias: 0.55 },
  balanced: { shiftX: 0, pressRadius: 20, passBias: 0.65 },
  attack: { shiftX: 14, pressRadius: 28, passBias: 0.78 },
});

export function createFootball(params = {}) {
  const {
    widthM = 100,
    heightM = 64,
    tactic: initTactic = 'balanced',
    dt = 0.08,
    maxSteps = 400,
    seed = 42,
  } = params;

  const rng = createRng(seed);
  let tactic = TACTIC_OFFSETS[initTactic] ? initTactic : 'balanced';

  const makeTeam = (side) =>
    FORMATION_442.map((slot, id) => {
      const fx = side === 0 ? slot.bx * widthM : (1 - slot.bx) * widthM;
      const fy = slot.by * heightM;
      return {
        id,
        side,
        role: slot.role,
        baseX: fx,
        baseY: fy,
        homeX: fx,
        homeY: fy,
        x: fx + (rng() - 0.5) * 1.5,
        y: fy + (rng() - 0.5) * 1.5,
        vx: 0,
        vy: 0,
        decision: 'position', // 'chase' | 'dribble' | 'pass' | 'position' | 'keep'
      };
    });

  const players = makeTeam(0);   // наша команда (11 игроков, атакует вправо x -> widthM)
  const opponents = makeTeam(1); // соперник (11 игроков, атакует влево x -> 0)

  const ball = {
    x: widthM * 0.5,
    y: heightM * 0.5,
    vx: (rng() - 0.5) * 4,
    vy: (rng() - 0.5) * 4,
    ownerTeam: -1,
    ownerId: -1,
    kickCooldown: 0,
  };

  const state = {
    widthM,
    heightM,
    players,
    opponents,
    ball,
    tactic,
    stats: {
      passes: 0,
      shots: 0,
      coachOrders: 1,
      teamAvgX: 0,
      minTeammateDist: 0,
    },
    steps: 0,
    time: 0,
    done: false,
  };

  function setTactic(newTactic) {
    if (!TACTIC_OFFSETS[newTactic]) throw new Error(`Unknown tactic: ${newTactic}`);
    tactic = newTactic;
    state.tactic = newTactic;
    state.stats.coachOrders++;
  }

  function updateTeam(team, otherTeam, side, cfg) {
    const attackDir = side === 0 ? 1 : -1;
    const goalX = side === 0 ? widthM : 0;
    const goalY = heightM * 0.5;
    const playerSpeed = 6.8;

    // 1. Определяем ближайшего полевого игрока к мячу (локальное решение без тренера)
    let chaserId = 1;
    let bestD = Infinity;
    for (let i = 1; i < team.length; i++) {
      const d = Math.hypot(ball.x - team[i].x, ball.y - team[i].y);
      if (d < bestD) {
        bestD = d;
        chaserId = i;
      }
    }

    const ballShift = ((ball.x - widthM * 0.5) / widthM) * 18;

    for (let i = 0; i < team.length; i++) {
      const p = team[i];
      if (p.role === 'GK') {
        p.homeX = side === 0 ? 5.5 : widthM - 5.5;
        p.homeY = Math.max(heightM * 0.35, Math.min(heightM * 0.65, ball.y));
        p.decision = 'keep';
      } else {
        const tx = p.baseX + cfg.shiftX * attackDir + ballShift * 0.55;
        p.homeX = Math.max(8, Math.min(widthM - 8, tx));
        p.homeY = Math.max(5, Math.min(heightM - 5, p.baseY + (ball.y - heightM * 0.5) * 0.2));
      }

      let targetX = p.homeX;
      let targetY = p.homeY;

      const distBall = Math.hypot(ball.x - p.x, ball.y - p.y);
      const isChaser = i === chaserId || (p.role === 'GK' && distBall < 11);

      // Если игрок владеет мячом — локальное решение: удар / пас открытому / дриблинг
      if (distBall < 1.8 && ball.kickCooldown <= 0) {
        const distToGoal = Math.hypot(goalX - p.x, goalY - p.y);
        // Проверяем, близко ли защитник соперника
        let nearestOpp = Infinity;
        for (let k = 0; k < otherTeam.length; k++) {
          const od = Math.hypot(otherTeam[k].x - p.x, otherTeam[k].y - p.y);
          if (od < nearestOpp) nearestOpp = od;
        }

        if (distToGoal < 24 && p.role !== 'GK') {
          // Удар по воротам
          const aimY = goalY + (rng() - 0.5) * 6;
          const ang = Math.atan2(aimY - ball.y, goalX - ball.x);
          ball.vx = Math.cos(ang) * 18;
          ball.vy = Math.sin(ang) * 18;
          ball.kickCooldown = 0.45;
          ball.ownerTeam = side;
          ball.ownerId = p.id;
          p.decision = 'pass';
          if (side === 0) state.stats.shots++;
        } else if (nearestOpp < 7.5 || p.role === 'GK' || rng() < cfg.passBias * 0.45) {
          // Ищем открытого партнёра впереди
          let bestMate = -1;
          let bestScore = -Infinity;
          for (let m = 1; m < team.length; m++) {
            if (m === i) continue;
            const mate = team[m];
            const advance = (mate.x - p.x) * attackDir;
            const dMate = Math.hypot(mate.x - p.x, mate.y - p.y);
            if (dMate < 6 || dMate > 38) continue;
            // Свобода партнёра от соперников
            let mateSpace = 20;
            for (let k = 0; k < otherTeam.length; k++) {
              const md = Math.hypot(otherTeam[k].x - mate.x, otherTeam[k].y - mate.y);
              if (md < mateSpace) mateSpace = md;
            }
            const score = advance * 0.7 + mateSpace * 1.1 - dMate * 0.2;
            if (score > bestScore) {
              bestScore = score;
              bestMate = m;
            }
          }
          if (bestMate !== -1) {
            const mate = team[bestMate];
            const ang = Math.atan2(mate.y - ball.y, mate.x - ball.x);
            const kickSpd = Math.min(16, Math.max(9, Math.hypot(mate.x - ball.x, mate.y - ball.y) * 0.7));
            ball.vx = Math.cos(ang) * kickSpd;
            ball.vy = Math.sin(ang) * kickSpd;
            ball.kickCooldown = 0.42;
            ball.ownerTeam = side;
            ball.ownerId = p.id;
            p.decision = 'pass';
            if (side === 0) state.stats.passes++;
          } else {
            // Дриблинг к воротам
            const ang = Math.atan2(goalY - ball.y, goalX - ball.x) + (rng() - 0.5) * 0.25;
            ball.vx = Math.cos(ang) * 9.5;
            ball.vy = Math.sin(ang) * 9.5;
            ball.kickCooldown = 0.25;
            p.decision = 'dribble';
          }
        } else {
          // Дриблинг вперёд
          const ang = Math.atan2(goalY - ball.y, goalX - ball.x) + (rng() - 0.5) * 0.2;
          ball.vx = Math.cos(ang) * 9.0;
          ball.vy = Math.sin(ang) * 9.0;
          ball.kickCooldown = 0.24;
          p.decision = 'dribble';
        }
      } else if (isChaser) {
        targetX = ball.x;
        targetY = ball.y;
        p.decision = 'chase';
      } else if (p.role !== 'GK') {
        p.decision = 'position';
      }

      // Локальное отталкивание от партнёров, чтобы игроки не сбивались в кучу
      let sepX = 0;
      let sepY = 0;
      for (let j = 0; j < team.length; j++) {
        if (i === j) continue;
        const dx = p.x - team[j].x;
        const dy = p.y - team[j].y;
        const d = Math.hypot(dx, dy);
        if (d > 1e-4 && d < 6.5) {
          const push = ((6.5 - d) / 6.5) * 4.2;
          sepX += (dx / d) * push;
          sepY += (dy / d) * push;
        }
      }

      const toX = targetX - p.x;
      const toY = targetY - p.y;
      const toD = Math.hypot(toX, toY);
      let vx = sepX;
      let vy = sepY;
      if (toD > 0.3) {
        const spd = Math.min(playerSpeed, toD * 2.2);
        vx += (toX / toD) * spd;
        vy += (toY / toD) * spd;
      }
      const vMag = Math.hypot(vx, vy);
      if (vMag > playerSpeed) {
        vx = (vx / vMag) * playerSpeed;
        vy = (vy / vMag) * playerSpeed;
      }
      p.vx = vx;
      p.vy = vy;
      p.x = Math.max(2, Math.min(widthM - 2, p.x + vx * dt));
      p.y = Math.max(2, Math.min(heightM - 2, p.y + vy * dt));
    }
  }

  function updateStats() {
    let sumX = 0;
    let minD = Infinity;
    for (let i = 0; i < players.length; i++) {
      sumX += players[i].x;
      for (let j = i + 1; j < players.length; j++) {
        const d = Math.hypot(players[i].x - players[j].x, players[i].y - players[j].y);
        if (d < minD) minD = d;
      }
    }
    state.stats.teamAvgX = sumX / players.length;
    state.stats.minTeammateDist = minD;
  }

  updateStats();

  function step() {
    if (state.done) return state;

    if (ball.kickCooldown > 0) ball.kickCooldown = Math.max(0, ball.kickCooldown - dt);

    updateTeam(players, opponents, 0, TACTIC_OFFSETS[tactic]);
    updateTeam(opponents, players, 1, TACTIC_OFFSETS.balanced);

    // Физика мяча с трением и отскоком от границ поля
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    const drag = Math.pow(0.55, dt);
    ball.vx *= drag;
    ball.vy *= drag;

    if (ball.x < 3 || ball.x > widthM - 3) {
      ball.vx = -ball.vx * 0.7;
      ball.x = Math.max(3, Math.min(widthM - 3, ball.x));
    }
    if (ball.y < 3 || ball.y > heightM - 3) {
      ball.vy = -ball.vy * 0.7;
      ball.y = Math.max(3, Math.min(heightM - 3, ball.y));
    }

    updateStats();
    state.steps++;
    state.time += dt;
    if (state.steps >= maxSteps) {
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
    setTactic,
    get done() { return state.done; },
    state,
  };
}
