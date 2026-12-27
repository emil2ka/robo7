import * as T from 'three'
import { landscape } from '../core/landscape.js'
import { makeRig } from '../core/rig.js'
import {
  HUMAN, ROBOT, TRUTH, OK, BAD, V, clamp, lerp, ease, smooth,
  material, add, batch, contact, glow, puffs, ribbon, beam, ring, sign, ruler, damp, angleTo, marks, canvasTexture
} from '../core/kit.js'
import { DICT } from '../core/facts.js'
import { makeSunkar } from '../machines/sunkar.js'
import { makeSapsan, makeCatapult, makeParachute } from '../machines/sapsan.js'
import { makeMannequin, makeShield, makeDummyTank, makeDummyTruck, makeDummyRadar, makeCommandPost } from '../machines/people.js'
import { makeKzScout } from '../machines/kzscout.js'
import { makeArgo } from '../machines/argo.js'

const PI = Math.PI, TAU = PI * 2, RAD = PI / 180
const roadX = z => 14 + 6.5 * Math.sin(z * 0.032) + 2.8 * Math.cos(z * 0.017)

// Рельеф рассветной степи: ровная стартовая площадка у (0,0), дорога, гребень для ретрансляции и дальние холмы
function steppeHeight(x, z) {
  const rPad = Math.hypot(x, z)
  const padFlat = smooth(rPad, 7, 18)
  const dxRoad = Math.abs(x - roadX(z))
  const roadFlat = smooth(dxRoad, 2.2, 8.5)
  const base = (0.08 * Math.sin(x * 0.14 + z * 0.09) + 0.06 * Math.cos(x * 0.07 - z * 0.12)) * padFlat
  // Степной гребень между КП и вынесенным пунктом (для задачи «Ретрансляция» и топосъёмки)
  const dRidge = Math.hypot((x + 24) * 0.72, (z + 46) * 0.52)
  const ridge = 7.4 * Math.exp(-(dRidge * dRidge) / 310)
  // Мягкий склон на востоке
  const dEast = Math.hypot((x - 58) * 0.55, (z + 32) * 0.45)
  const eastHill = 4.6 * Math.exp(-(dEast * dEast) / 520)
  // Пологие степные сопки у горизонта (широкий простор казахстанской степи)
  const rim = Math.max(0, rPad - 96) * 0.042 * (1 + 0.4 * Math.sin(x * 0.04 + z * 0.035))
  return base + (ridge + eastHill) * roadFlat * padFlat + rim
}

// 5 щитов-меток вдоль дороги и степной долины
const SHIELD_COORDS = [
  [roadX(-12) - 4.2, -12, '1'],
  [roadX(-32) + 4.8, -32, '2'],
  [roadX(-54) - 4.6, -54, '3'],
  [-18, -66, '4'],
  [27, -44, '5']
]

const DICT_P1 = DICT.filter(d => d[3] === 1)

// Текстуры облачной дымки (рассветная перистые/слоистые облака без сторонних файлов)
function makeCloudDeck(scene) {
  const tex = canvasTexture(256, 128, (g, w, h) => {
    const drawPuff = (cx, cy, rx, ry, a) => {
      g.save(); g.translate(cx, cy); g.scale(1, ry / rx)
      const gr = g.createRadialGradient(0, 0, rx * 0.1, 0, 0, rx)
      gr.addColorStop(0, `rgba(255,228,198,${a})`)
      gr.addColorStop(0.55, `rgba(232,188,154,${a * 0.55})`)
      gr.addColorStop(1, 'rgba(200,165,140,0)')
      g.fillStyle = gr; g.fillRect(-rx, -rx, rx * 2, rx * 2)
      g.restore()
    }
    drawPuff(128, 64, 92, 40, 0.48)
    drawPuff(82, 68, 58, 28, 0.40)
    drawPuff(176, 62, 62, 30, 0.38)
    drawPuff(126, 48, 56, 22, 0.34)
  })
  const geo = new T.PlaneGeometry(1, 1).rotateX(-PI / 2)
  const mat = new T.MeshBasicMaterial({
    map: tex, transparent: true, opacity: 0.44, depthWrite: false, side: T.DoubleSide, fog: true
  })
  const N = 26
  const mesh = new T.InstancedMesh(geo, mat, N)
  const dummy = new T.Object3D(), base = []
  let seed = 31415
  const rnd = () => ((seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296)
  for (let i = 0; i < N; i++) {
    const x = (rnd() - 0.5) * 300, z = (rnd() - 0.5) * 300 - 30
    const y = 36 + rnd() * 22
    const sx = 28 + rnd() * 44, sz = 16 + rnd() * 24, ry = rnd() * TAU
    base.push({ x, y, z, sx, sz, ry, spd: 0.5 + rnd() * 0.7 })
    dummy.position.set(x, y, z); dummy.rotation.set(0, ry, 0); dummy.scale.set(sx, 1, sz)
    dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix)
  }
  mesh.frustumCulled = false
  mesh.renderOrder = 1
  scene.add(mesh)
  return {
    mesh,
    update(t, q) {
      mesh.count = q === 0 ? 12 : q === 1 ? 20 : N
      for (let i = 0; i < mesh.count; i++) {
        const b = base[i]
        const x = ((b.x + t * b.spd + 160) % 320) - 160
        dummy.position.set(x, b.y, b.z); dummy.rotation.set(0, b.ry, 0); dummy.scale.set(b.sx, 1, b.sz)
        dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix)
      }
      mesh.instanceMatrix.needsUpdate = true
    }
  }
}

// Компактный пульт-кейс оператора и полевая антенна (1 draw call через batch, без оранжевого/бирюзового!)
function makeFieldStation(parent, x, y, z) {
  const g = new T.Group(); g.position.set(x, y, z); parent.add(g)
  const b = batch()
  const caseMat = material(0x3a3f38, 0.25, 0.72)
  const darkMat = material(0x202326, 0.4, 0.55)
  const aluMat = material(0x8c9296, 0.72, 0.34)
  // Складной столик и защитный кейс-ноутбук
  for (const sx of [-0.32, 0.32]) for (const sz of [-0.22, 0.22]) {
    b.bar(aluMat, V(sx, 0, sz), V(sx * 0.85, 0.76, sz * 0.85), 0.014, 6)
  }
  b.box(caseMat, 0, 0.78, 0, 0.74, 0.05, 0.52, 0.01)
  b.box(darkMat, 0, 0.84, 0.02, 0.46, 0.07, 0.34, 0.012)
  // Открытая крышка-экран
  b.box(darkMat, 0, 1.01, -0.14, 0.44, 0.28, 0.025, 0.008)
  // Тренога направленной антенны рядом
  b.bar(aluMat, V(0.75, 0, -0.35), V(0.95, 1.05, -0.15), 0.016, 6)
  b.bar(aluMat, V(1.15, 0, -0.35), V(0.95, 1.05, -0.15), 0.016, 6)
  b.bar(aluMat, V(0.95, 0, 0.12), V(0.95, 1.05, -0.15), 0.016, 6)
  b.cyl(aluMat, 0.95, 1.55, -0.15, 0.018, 1.25, 8)
  b.box(caseMat, 0.95, 2.22, -0.15, 0.38, 0.24, 0.06, 0.012)
  b.done(g, true)
  const tip = new T.Object3D(); tip.position.set(0.95, 2.25, -0.15); g.add(tip)
  return { root: g, antennaTip: tip }
}

// Проекция конуса камеры БПЛА (4 тонких луча + рамка на земле)
function makeCameraCone(parent) {
  const g = new T.Group(); parent.add(g)
  const pos = new Float32Array(8 * 3 * 2) // 4 боковых ребра + 4 стороны рамки
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.BufferAttribute(pos, 3))
  const mat = new T.LineBasicMaterial({ color: ROBOT, transparent: true, opacity: 0.78, depthWrite: false, toneMapped: false })
  const lines = new T.LineSegments(geo, mat); lines.frustumCulled = false; lines.renderOrder = 4
  g.add(lines)
  const fillGeo = new T.PlaneGeometry(1, 1).rotateX(-PI / 2)
  const fillMat = new T.MeshBasicMaterial({ color: ROBOT, transparent: true, opacity: 0.14, depthWrite: false, side: T.DoubleSide, toneMapped: false })
  const fill = new T.Mesh(fillGeo, fillMat); fill.renderOrder = 3; g.add(fill)
  const c0 = V(), c1 = V(), c2 = V(), c3 = V()
  return {
    root: g,
    set(uavPos, targetX, targetZ, halfW, halfD, yaw, hFn, op = 0.78) {
      g.visible = true
      mat.opacity = op; fillMat.opacity = op * 0.19
      const cs = Math.cos(yaw), sn = Math.sin(yaw)
      const pt = (v, lx, lz) => {
        const wx = targetX + lx * cs + lz * sn
        const wz = targetZ - lx * sn + lz * cs
        v.set(wx, hFn(wx, wz) + 0.12, wz)
      }
      pt(c0, -halfW, -halfD); pt(c1, halfW, -halfD); pt(c2, halfW, halfD); pt(c3, -halfW, halfD)
      const segs = [[uavPos, c0], [uavPos, c1], [uavPos, c2], [uavPos, c3], [c0, c1], [c1, c2], [c2, c3], [c3, c0]]
      let k = 0
      for (const [a, b] of segs) {
        pos[k++] = a.x; pos[k++] = a.y; pos[k++] = a.z
        pos[k++] = b.x; pos[k++] = b.y; pos[k++] = b.z
      }
      geo.attributes.position.needsUpdate = true
      fill.position.set(targetX, hFn(targetX, targetZ) + 0.1, targetZ)
      fill.rotation.y = yaw
      fill.scale.set(halfW * 2, 1, halfD * 2)
    },
    hide() { g.visible = false }
  }
}

// Набор отпечатков аэроснимков на земле (переиспользуемые плашки, 0 аллокаций в update)
function makeFootprints(parent, max = 10) {
  const geo = new T.PlaneGeometry(1, 1).rotateX(-PI / 2)
  const edgeGeo = new T.EdgesGeometry(geo)
  const items = []
  for (let i = 0; i < max; i++) {
    const g = new T.Group(); g.visible = false; parent.add(g)
    const fMat = new T.MeshBasicMaterial({ color: ROBOT, transparent: true, opacity: 0.22, depthWrite: false, side: T.DoubleSide, toneMapped: false })
    const eMat = new T.LineBasicMaterial({ color: ROBOT, transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false })
    const m = new T.Mesh(geo, fMat); m.renderOrder = 2; g.add(m)
    const e = new T.LineSegments(edgeGeo, eMat); e.renderOrder = 3; g.add(e)
    items.push({ g, fMat, eMat, flash: 0 })
  }
  let count = 0
  return {
    clear() { count = 0; for (const it of items) it.g.visible = false },
    stamp(x, z, w, d, yaw, hFn, col = ROBOT) {
      const it = items[count % max]; count++
      it.g.visible = true
      it.g.position.set(x, hFn(x, z) + 0.14 + (count % max) * 0.008, z)
      it.g.rotation.y = yaw
      it.g.scale.set(w, 1, d)
      it.fMat.color.setHex(col); it.eMat.color.setHex(col)
      it.flash = 1
    },
    update(dt) {
      for (const it of items) {
        if (!it.g.visible) continue
        if (it.flash > 0) it.flash = Math.max(0, it.flash - dt * 2.4)
        it.fMat.opacity = 0.16 + it.flash * 0.42
        it.eMat.opacity = 0.72 + it.flash * 0.28
      }
    },
    get count() { return Math.min(count, max) }
  }
}

export async function makeSkyWorld(env) {
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(48, innerWidth / innerHeight, 0.04, 540)

  // Рассветная степь Казахстана с дорогой колонны
  const roadExpr = 'smoothstep(1.6,3.4,abs(p.x-(14.+6.5*sin(p.y*.032)+2.8*cos(p.y*.017)))+big*.6)'
  const land = await landscape(env, scene, {
    time: 'dawn',
    size: 220,
    segments: 140,
    grass: 4600,
    grassArea: 52,
    poles: true,
    shadow: 24,
    seed: 303,
    height: steppeHeight,
    road: roadExpr,
    clear: (x, z) => Math.hypot(x, z) < 7.5 || Math.abs(x - roadX(z)) < 3.4
  })
  await env.breathe()

  const rig = makeRig(camera, { floor: steppeHeight, min: 0.03 })
  const clouds = makeCloudDeck(scene)

  // Основные 3D-модели главы
  const sunkar = makeSunkar()
  scene.add(sunkar.root)
  await env.breathe()

  const sapsan = makeSapsan()
  scene.add(sapsan.root)
  const catapult = makeCatapult()
  catapult.root.position.set(0, steppeHeight(0, 0), 0)
  catapult.root.rotation.y = PI // направляем на -Z, прямо в рассвет и долину!
  scene.add(catapult.root)
  contact(catapult.root, 2.2, 4.2, 0.48)
  const para = makeParachute()
  scene.add(para.root)
  para.root.visible = false
  await env.breathe()

  // Манекен (1,75 м), линейка, полевой пульт и робот-разведчик РК
  const mannequin = makeMannequin()
  scene.add(mannequin.root)
  contact(mannequin.root, 0.75, 0.75, 0.45)

  const padRuler = ruler(scene, 3)
  padRuler.position.set(-1.5, steppeHeight(-1.5, 2.2) + 0.01, 2.2)
  padRuler.rotation.y = 0

  const station = makeFieldStation(scene, -2.1, steppeHeight(-2.1, 1.5), 1.5)
  const kzscout = makeKzScout()
  kzscout.root.position.set(4.4, steppeHeight(4.4, 3.6), 3.6)
  kzscout.root.rotation.y = -2.4
  scene.add(kzscout.root)
  contact(kzscout.root, 1.2, 1.5, 0.5)

  const argo = makeArgo()
  argo.root.position.set(7.6, steppeHeight(7.6, 0.8), 0.8)
  argo.root.rotation.y = -2.65
  argo.root.visible = false
  scene.add(argo.root)
  contact(argo.root, 2.2, 3.6, 0.52)
  await env.breathe()

  // Тактические объекты в степной долине (колонна, КП, радар, макет танка, 5 щитов-меток)
  const convoyX = roadX(22)
  const convoyTruck = makeDummyTruck()
  convoyTruck.root.position.set(convoyX, steppeHeight(convoyX, 22), 22)
  convoyTruck.root.rotation.y = PI + 0.14
  scene.add(convoyTruck.root)
  contact(convoyTruck.root, 3.2, 7.6, 0.55)

  const cmdPost = makeCommandPost()
  cmdPost.root.position.set(34, steppeHeight(34, -24), -24)
  cmdPost.root.rotation.y = -0.6
  scene.add(cmdPost.root)
  contact(cmdPost.root, 5.6, 6.4, 0.55)

  const radar = makeDummyRadar()
  radar.root.position.set(-14, steppeHeight(-14, -42), -42)
  scene.add(radar.root)
  contact(radar.root, 4.4, 4.4, 0.52)

  const dummyTank = makeDummyTank()
  dummyTank.root.position.set(8, steppeHeight(8, -58), -58)
  dummyTank.root.rotation.y = 0.55
  scene.add(dummyTank.root)
  contact(dummyTank.root, 3.8, 7.8, 0.55)

  // Вынесенный пункт связи за гребнем (для задачи «Ретрансляция»)
  const outpost = makeFieldStation(scene, -46, steppeHeight(-46, -64), -64)

  // 5 щитов-меток с кольцами и вертикальными маячками для полигона и целеуказания
  const shields = SHIELD_COORDS.map(([x, z, num]) => {
    const sh = makeShield()
    const y = steppeHeight(x, z)
    sh.root.position.set(x, y, z)
    sh.root.rotation.y = 0.35
    scene.add(sh.root)
    contact(sh.root, 1.5, 1.2, 0.5)
    const r = ring(scene, ROBOT, 3.4, 0.24)
    r.position.set(x, y + 0.14, z)
    r.visible = false
    const b = beam(scene, ROBOT, 0.08, 0.42)
    b.set(V(x, y + 0.2, z), V(x, y + 18, z))
    b.mesh.visible = false
    const tag = sign('МЕТКА ' + num, { h: 0.9, color: '#e9ecef', bg: '#121417d0' })
    tag.position.set(x, y + 3.2, z)
    tag.visible = false
    scene.add(tag)
    return { sh, x, y, z, num, ring: r, beacon: b, tag, shot: false, tilt: 0 }
  })

  // Подсветка дороги колонны (истинный путь — белый пунктир / статус зелёный при успешной разведке)
  const roadPts = []
  for (let z = 24; z >= -82; z -= 4) roadPts.push([roadX(z), z])
  const roadLine = ribbon(scene, TRUTH, { width: 0.45, kind: 'dash', lift: 0.18, op: 0.72, height: steppeHeight })
  roadLine.set(roadPts)
  roadLine.mesh.visible = false

  // Эффекты: конус камеры, отпечатки снимков, пыль, лучи, кольца радара/РЭБ, траектория артиллерии
  const camCone = makeCameraCone(scene)
  camCone.hide()
  const footprints = makeFootprints(scene, 10)
  const dust = puffs(scene, 64, { color: 0xd9c29e, grow: 2.2, drag: 1.2, rise: 0.55 })

  const radarRing = ring(scene, ROBOT, 1, 0.06)
  radarRing.visible = false
  const jamRings = [0, 1, 2].map(() => {
    const r = ring(scene, HUMAN, 1, 0.08)
    r.visible = false
    return r
  })
  const reconRings = [cmdPost, dummyTank, radar].map(obj => {
    const r = ring(scene, ROBOT, 4.2, 0.22)
    r.position.set(obj.root.position.x, obj.root.position.y + 0.16, obj.root.position.z)
    r.visible = false
    return r
  })

  const linkA = beam(scene, HUMAN, 0.055, 0.85)
  const linkB = beam(scene, ROBOT, 0.055, 0.85)
  const linkBlocked = beam(scene, BAD, 0.04, 0.65)
  const laserBeam = beam(scene, ROBOT, 0.045, 0.9)
  linkA.mesh.visible = linkB.mesh.visible = linkBlocked.mesh.visible = laserBeam.mesh.visible = false

  // Дуга целеуказания артиллерии (3D Tube / Line)
  const arcPts = new Float32Array(41 * 3)
  const arcGeo = new T.BufferGeometry()
  arcGeo.setAttribute('position', new T.BufferAttribute(arcPts, 3))
  const arcLine = new T.Line(arcGeo, new T.LineBasicMaterial({ color: HUMAN, transparent: true, opacity: 0.92, toneMapped: false }))
  arcLine.frustumCulled = false; arcLine.visible = false
  scene.add(arcLine)
  const shellGlow = glow(scene, HUMAN, 1.1, 0.95)
  shellGlow.visible = false

  // 3D-таблички для шага «Четыре слова» (§ 1 RU / KZ / EN с проверкой казахских букв)
  const dictSigns = DICT_P1.map(([ru, kz, en]) => {
    const g = new T.Group(); g.visible = false; scene.add(g)
    const s1 = sign(ru, { h: 0.25, color: '#e9ecef', bg: '#121417eb' })
    const s2 = sign(kz, { h: 0.22, color: '#e9ecef', bg: '#121417eb' })
    const s3 = sign(en, { h: 0.18, color: '#b4bcc4', bg: '#121417df' })
    s1.position.y = 0.50; s2.position.y = 0.25; s3.position.y = 0.03
    g.add(s1, s2, s3)
    return g
  })

  // ---------- состояние шагов и интерактивности ----------
  let id = 'ch3-start', age = 0, stepOnce = marks()
  let explodeOn = false, explodeVal = 0
  let padElev = 350 // высота стартовой площадки над уровнем моря для шкалы высоты (0..2000 м)
  let catapultFired = false, catTime = 0
  let handTime = 0, handShotIdx = 0
  let landTime = 0
  let sapsanParaOn = false, sapsanParaT = 0
  let advPhase = 0 // 0..3 (по 2 преимущества на пробел)
  let taskIdx = 0 // 0..3 (разведка, РЭБ, ретрансляция, целеуказание)
  let taskAge = 0
  let dictIdx = 0 // 0..3 (четыре слова § 1)
  let quizReact = { mode: '', age: 0 }

  // ---------- состояние Полигона (полёт на «Сункаре» от 3-го лица) ----------
  const fl = {
    active: false,
    pos: V(10, 18, 22),
    yaw: PI, pitch: 0, roll: 0, speed: 18,
    time: 0, done: false, shots: 0, hudT: 0, warnT: 0,
    camAt: V(), camPos: V()
  }

  // Предварительно выделенные векторы (0 аллокаций в update!)
  const _p0 = V(), _p1 = V(), _p2 = V(), _p3 = V(), _at = V(), _v = V(), _fwd = V()
  const _q1 = new T.Quaternion(), _q2 = new T.Quaternion(), _e1 = new T.Euler(0, 0, 0, 'YXZ')

  // Ортофотоплан: 6 кадров вдоль дороги
  const ORTHO_Z = [8, -4, -16, -28, -40, -52]

  // Вспомогательные функции установки поз и эффектов
  function resetEffects() {
    camCone.hide(); footprints.clear(); dust.clear()
    para.root.visible = false
    radarRing.visible = false
    for (const r of jamRings) r.visible = false
    for (const r of reconRings) r.visible = false
    linkA.mesh.visible = linkB.mesh.visible = linkBlocked.mesh.visible = laserBeam.mesh.visible = false
    arcLine.visible = shellGlow.visible = false
    roadLine.mesh.visible = false
    for (const ds of dictSigns) ds.visible = false
    for (const sh of shields) {
      sh.ring.visible = false; sh.beacon.mesh.visible = false; sh.tag.visible = false
      sh.tilt = 0; sh.sh.update(0, 0, { tilt: 0 })
    }
    sunkar.root.visible = true; sapsan.root.visible = true
    sunkar.explode(0); sapsan.explode(0)
    catapult.root.visible = true; padRuler.visible = false
    mannequin.root.visible = true; station.root.visible = true; kzscout.root.visible = false; argo.root.visible = false
    convoyTruck.root.visible = true; cmdPost.root.visible = true; radar.root.visible = true; dummyTank.root.visible = true; outpost.root.visible = true
    for (const sh of shields) sh.sh.root.visible = true
  }

  // Привязать Sapsan на тележку катапульты в мировых координатах
  function placeSapsanOnCatapult(cartPos01) {
    catapult.update(0, 0, { pos: cartPos01 })
    catapult.root.updateMatrixWorld(true)
    const cart = catapult.nodes.cart
    cart.updateMatrixWorld(true)
    _p0.set(0, 0.255, 0.04).applyMatrix4(cart.matrixWorld)
    sapsan.root.position.copy(_p0)
    cart.getWorldQuaternion(sapsan.root.quaternion)
  }

  // Подтексты этапов миссии «8 преимуществ» (по 2 на пробел)
  const ADV_TEXT = [
    '*1. Нет потерь экипажа.* Пилота на борту нет, рискует только машина.<br>*2. Невысокая цена.* Потерять её дешевле, чем самолёт с лётчиком [уч. 126].',
    '*3. Не нужны поиск и спасение.* Аппарат упал — спасать некого.<br>*4. Малые затраты.* Обслуживать БПЛА и готовить расчёт дешевле [уч. 126].',
    '*5. Высокие перегрузки.* На резком вираже человеку было бы плохо, а машине всё равно.<br>*6. Малые размеры и малая [[ЭПР]].* Радар почти не замечает аппарат [уч. 126–127] [доп. epr].',
    '*7. Работа с малых расстояний.* Аппарат подлетает близко и видит подробности.<br>*8. Смена операторов.* Один устал — за пульт сел другой, а полёт продолжается [уч. 127].'
  ]
  const ADV_LOGS = [
    'МИССИЯ 1/4 · ЭКИПАЖ В БЕЗОПАСНОСТИ',
    'МИССИЯ 2/4 · СПАСАТЕЛИ НЕ НУЖНЫ',
    'МИССИЯ 3/4 · КРУТОЙ ВИРАЖ · МАЛАЯ ЭПР',
    'МИССИЯ 4/4 · СМЕНА ОПЕРАТОРОВ БЕЗ ПОСАДКИ'
  ]

  const TASK_TEXT = [
    '*1. Разведка* [уч. 127]. БПЛА осматривает долину и отмечает, где стоят макеты техники. Колонна ждёт в укрытии.',
    '*2. Радиоэлектронная борьба ([[РЭБ]])* [уч. 127]. Аппарат создаёт помехи, и учебный радар перестаёт видеть.',
    '*3. Ретрансляция радиосигнала* [уч. 127]. Холм закрывает связь. БПЛА сверху ловит сигнал и передаёт его за холм.',
    '*4. Целеуказание артиллерии* [уч. 127]. БПЛА показывает лучом, где цель. Здесь это учебный щит. Ударных аппаратов тоже становится больше.'
  ]
  const TASK_LOGS = [
    'ЗАДАЧА 1/4 · ВОЗДУШНАЯ РАЗВЕДКА',
    'ЗАДАЧА 2/4 · ПОМЕХИ РЭБ · РАДАР ПОДАВЛЕН',
    'ЗАДАЧА 3/4 · РЕТРАНСЛЯЦИЯ ЧЕРЕЗ ГРЕБЕНЬ',
    'ЗАДАЧА 4/4 · ЦЕЛЕУКАЗАНИЕ ПО ЩИТУ'
  ]

  function setAdvPhase(k, announce = true) {
    advPhase = clamp(k, 0, 3)
    age = 0
    if (announce) {
      env.api.text(ADV_TEXT[advPhase])
      env.api.log(ADV_LOGS[advPhase])
      env.api.sfx(advPhase === 2 ? 'whoosh' : 'relay')
    }
    if (advPhase === 0) {
      rig.go({ at: () => sunkar.root.position, az: -32, el: 15, d: 8.6, fov: 44, x: 0.02, y: 0.02, sway: 2, m: { x: -0.22, d: 10.5 } }, 1.1)
    } else if (advPhase === 1) {
      rig.go({ at: [-1.1, steppeHeight(-1.1, 1.0) + 1.4, 1.0], az: 24, el: 12, d: 7.4, fov: 42, x: 0.02, y: 0.02, sway: 1.5, m: { x: -0.22, d: 9.5 } }, 1.1)
    } else if (advPhase === 2) {
      rig.go({ at: () => sunkar.root.position, az: 38, el: 12, d: 6.8, fov: 46, x: 0.02, y: 0.02, sway: 2, m: { x: -0.22, d: 8.8 } }, 1.0)
    } else {
      rig.go({ at: [shields[0].x, shields[0].y + 2.4, shields[0].z], az: 32, el: 16, d: 11.5, fov: 44, x: 0.02, y: 0.02, sway: 2, m: { x: -0.22, d: 14.5 } }, 1.1)
    }
  }

  function setTask(k, announce = true) {
    taskIdx = clamp(k, 0, 3)
    taskAge = 0
    stepOnce.reset()
    for (const r of reconRings) r.visible = false
    for (const r of jamRings) r.visible = false
    linkA.mesh.visible = linkB.mesh.visible = linkBlocked.mesh.visible = laserBeam.mesh.visible = false
    arcLine.visible = shellGlow.visible = false
    camCone.hide()
    shields[2].tilt = 0; shields[2].sh.update(0, 0, { tilt: 0 })
    if (announce) {
      env.api.text(TASK_TEXT[taskIdx])
      env.api.log(TASK_LOGS[taskIdx])
      env.api.sfx(['lidar', 'lost', 'radio', 'relay'][taskIdx])
    }
    if (taskIdx === 0) {
      rig.go({ at: [14, 5, -42], az: 28, el: 28, d: 44, fov: 46, x: 0.1, y: 0.02, sway: 2 }, 1.2)
    } else if (taskIdx === 1) {
      rig.go({ at: [-14, steppeHeight(-14, -42) + 4.5, -42], az: 34, el: 18, d: 18, fov: 44, x: 0.11, y: 0.02, sway: 2 }, 1.2)
    } else if (taskIdx === 2) {
      rig.go({ at: [-6, 9, -44], az: 12, el: 22, d: 82, fov: 48, x: 0.06, y: 0.02, sway: 1.5 }, 1.3)
    } else {
      rig.go({ at: [shields[2].x + 2, shields[2].y + 6.2, shields[2].z + 2], az: 42, el: 18, d: 28, fov: 44, x: 0.11, y: 0.02, sway: 1.5 }, 1.2)
    }
  }

  function dictTarget(k) {
    if (k === 0) return { obj: argo.root.position, at: [7.6, steppeHeight(7.6, 0.8) + 1.25, 0.8], az: 36, el: 11, d: 7.4, sy: 1.72, sx: 0 }
    if (k === 1) return { obj: kzscout.root.position, at: [4.4, steppeHeight(4.4, 3.6) + 0.95, 3.6], az: 34, el: 13, d: 5.0, sy: 1.22, sx: 0 }
    if (k === 2) return { obj: sapsan.root.position, at: () => sapsan.root.position, az: 30, el: 13, d: 6.8, sy: 0.48, sx: 0, m: { d: 13.6, y: 0.15 } }
    return { obj: station.root.position, at: [-1.7, steppeHeight(-1.7, 1.5) + 1.55, 1.5], az: 24, el: 11, d: 8, sy: 2.38, sx: -0.35, y: -0.04, m: { d: 14.5, x: 0.1, y: 0.13 } }
  }

  function setDict(k, announce = true) {
    dictIdx = clamp(k, 0, 3)
    // В кадре активна только нужная машина (держим бюджет q=0 строго < 220к треуг. и < 110 вызовов)
    argo.root.visible = dictIdx === 0
    kzscout.root.visible = dictIdx === 1
    sapsan.root.visible = dictIdx >= 2
    mannequin.root.visible = dictIdx === 3
    station.root.visible = dictIdx === 3
    linkA.mesh.visible = dictIdx === 3
    for (let i = 0; i < 4; i++) dictSigns[i].visible = i === dictIdx
    const [ru, kz, en] = DICT_P1[dictIdx]
    if (announce) {
      env.api.text(`*${dictIdx + 1} из 4:* *${ru}* · *${kz}* · ${en} [уч. 127].`)
      env.api.sfx('tap')
    }
    const tgt = dictTarget(dictIdx)
    rig.go({ at: tgt.at, az: tgt.az, el: tgt.el, d: tgt.d, fov: 36, x: 0.11, y: tgt.y ?? 0.04, sway: 2, m: tgt.m || { d: tgt.d * 1.75, y: 0.15 } }, 1.1)
  }

  function startCatapult(instant = false) {
    catapultFired = true
    catTime = instant ? 2.1 : 0
    if (!instant) {
      env.api.sfx('launch')
      env.api.log('СТАРТ С КАТАПУЛЬТЫ')
      env.api.text('Жгут сократился, тележка разогналась, и крыло сошло с рельса. Дальше тянет винт, а полоса так и не понадобилась [уч. 126].')
      rig.kick(0.08)
      rig.go({ at: () => _at, az: 22, el: -4, d: 6.2, fov: 46, x: 0.08, y: 0.02, sway: 1.5, m: { d: 8.6 } }, 1.0)
    }
  }

  function resetFlight() {
    fl.pos.set(12, 18, 22)
    fl.yaw = PI
    fl.pitch = 0
    fl.roll = 0
    fl.speed = 18
    fl.time = 0
    fl.done = false
    fl.shots = 0
    fl.hudT = 0
    fl.warnT = 0
    footprints.clear()
    for (const sh of shields) {
      sh.shot = false
      sh.ring.visible = true
      sh.ring.material.color.setHex(ROBOT)
      sh.beacon.mesh.visible = true
      sh.beacon.mesh.material.color.setHex(ROBOT)
      sh.tag.visible = true
    }
    env.api.goal('Сфотографируй *5 щитов-меток* с высоты: *W/S* — тангаж, *A/D* — крен, *Пробел* — снимок.')
  }

  function takeFlightPhoto() {
    if (!fl.active) return
    const alt = Math.max(2, fl.pos.y - steppeHeight(fl.pos.x, fl.pos.z))
    const fx = fl.pos.x + Math.sin(fl.yaw) * 3.5
    const fz = fl.pos.z + Math.cos(fl.yaw) * 3.5
    const half = clamp(alt * 0.24, 3.2, 8.5)
    let hitAny = false
    for (const sh of shields) {
      if (sh.shot) continue
      const d = Math.hypot(sh.x - fx, sh.z - fz)
      if (d <= Math.max(7.5, half * 1.45) && alt >= 4 && alt <= 52) {
        sh.shot = true; fl.shots++; hitAny = true
        sh.ring.material.color.setHex(OK)
        sh.beacon.mesh.visible = false
        footprints.stamp(sh.x, sh.z, half * 1.8, half * 1.4, fl.yaw, steppeHeight, OK)
      }
    }
    if (!hitAny) {
      footprints.stamp(fx, fz, half * 1.6, half * 1.2, fl.yaw, steppeHeight, ROBOT)
      env.api.sfx('lidar')
      env.api.toast('Снимок сделан · наведи бирюзовую рамку на щит-метку')
      return
    }
    env.api.sfx('ok')
    if (fl.shots >= shields.length && !fl.done) {
      fl.done = true
      const sec = +fl.time.toFixed(1)
      const rec = env.api.record('ch3-sunkar-photo', sec, 'min')
      env.api.sfx('stamp')
      env.api.log(`ВСЕ 5 МЕТОК СНЯТЫ · ${sec.toFixed(1)} С`)
      env.api.goal(`*Готово!* 5/5 меток за *${sec.toFixed(1)} с*. Лучший результат: *${rec.best.toFixed(1)} с*${rec.win ? ' (новый рекорд!)' : ''}.`)
    } else {
      env.api.toast(`Метка снята! Осталось ${shields.length - fl.shots}`)
      env.api.goal(`Снято *${fl.shots} из 5* щитов-меток. Наводи бирюзовую рамку и жми *Пробел*.`)
    }
  }

  // ---------- вход в шаг ----------
  function enter(newId, { instant = false } = {}) {
    id = newId
    age = 0
    stepOnce.reset()
    resetEffects()
    explodeOn = false; explodeVal = 0
    quizReact = { mode: '', age: 0 }
    scene.fog.density = 0.0085

    // Дефолтные позиции объектов
    mannequin.root.position.set(-2.3, steppeHeight(-2.3, 0.2), 0.2)
    mannequin.root.rotation.set(0, 0.35, 0)
    mannequin.update(0, 0, { pose: 'stand' })

    const setPose = (p, dur = 1.3) => instant ? rig.snap(p) : rig.go(p, dur)

    if (id === 'ch3-start') {
      scene.fog.density = 0.0056
      roadLine.mesh.visible = true
      roadLine.uniforms.color.value.setHex(TRUTH)
      sapsan.root.visible = false
      catapult.root.visible = false
      mannequin.root.visible = false
      station.root.visible = false
      kzscout.root.visible = false
      setPose({ at: () => _at, az: 162, el: -6, d: 4.9, fov: 46, x: 0.11, y: 0.03, sway: 3, m: { d: 6.8, y: 0.14 } }, 1.2)
    } else if (id === 'ch3-sunkar') {
      scene.fog.density = 0.0052
      sapsan.root.visible = false
      catapult.root.visible = false
      mannequin.root.visible = false
      station.root.visible = false
      radar.root.visible = false; dummyTank.root.visible = false; cmdPost.root.visible = false
      sunkar.root.position.set(0, 27, -10)
      sunkar.root.rotation.set(0.04, 0.55, -0.06)
      setPose({ at: [0, 27, -10], az: 24, el: 6, d: 3.1, fov: 28, x: 0.13, y: 0.02, sway: 3, m: { d: 4.3, y: 0.14 } }, 1.2)
    } else if (id === 'ch3-sunkar-fly') {
      scene.fog.density = 0.0068
      handTime = instant ? 3.2 : 0
      handShotIdx = 0
      padRuler.visible = true
      sapsan.root.visible = false
      catapult.root.visible = false
      station.root.visible = false
      mannequin.root.position.set(0, steppeHeight(0, 0), 0)
      mannequin.root.rotation.set(0, PI, 0)
      roadLine.mesh.visible = true
      roadLine.uniforms.color.value.setHex(TRUTH)
      if (instant) {
        for (let i = 0; i < 3; i++) {
          const z = ORTHO_Z[i]
          footprints.stamp(roadX(z), z, 9.5, 8.2, 0.12 * Math.cos(z * 0.03), steppeHeight)
        }
        handShotIdx = 3
        setPose({ at: () => _at, az: 30, el: 17, d: 16.5, fov: 46, x: 0.02, y: 0.02, sway: 1.5, m: { x: -0.22, d: 21 } }, 1.0)
      } else {
        setPose({ at: () => _at, az: 48, el: 12, d: 5.4, fov: 42, x: 0.05, y: 0.02, sway: 1.2, m: { x: -0.18, d: 7.4 } }, 0.9)
      }
    } else if (id === 'ch3-sunkar-alt') {
      scene.fog.density = 0.0044
      sapsan.root.visible = false
      catapult.root.visible = false
      mannequin.root.visible = false
      station.root.visible = false
      setPose({ at: () => sunkar.root.position, az: 42, el: 6, d: 4.3, fov: 36, x: 0.02, y: 0.02, sway: 2.5, m: { x: -0.24, d: 5.8 } }, 1.2)
    } else if (id === 'ch3-sunkar-land') {
      scene.fog.density = 0.0076
      landTime = instant ? 2.4 : 0
      sapsan.root.visible = false
      catapult.root.visible = false
      station.root.visible = false
      para.root.visible = true
      setPose({ at: () => _at, az: 28, el: 9, d: 9.4, fov: 40, x: 0.12, y: 0.02, sway: 2, m: { d: 12.2 } }, 1.2)
    } else if (id === 'ch3-sapsan') {
      scene.fog.density = 0.0086
      padRuler.visible = true
      sunkar.root.visible = false
      station.root.visible = false
      placeSapsanOnCatapult(0)
      mannequin.root.position.set(-2.45, steppeHeight(-2.45, -0.55), -0.55)
      mannequin.root.rotation.set(0, 0.35, 0)
      setPose({ at: [-0.45, 0.95, -0.1], az: 30, el: 15, d: 7.6, fov: 28, x: 0.16, y: 0.06, sway: 2.5, m: { d: 9.8, y: 0.16 } }, 1.2)
    } else if (id === 'ch3-catapult') {
      scene.fog.density = 0.0082
      sunkar.root.visible = false
      station.root.visible = false
      catapultFired = false
      catTime = 0
      placeSapsanOnCatapult(0)
      mannequin.root.position.set(-1.55, steppeHeight(-1.55, 1.15), 1.15)
      mannequin.root.rotation.set(0, 1.25, 0)
      setPose({ at: () => _at, az: 62, el: 10, d: 5.6, fov: 42, x: 0.15, y: 0.02, sway: 1.2, m: { az: 44, el: 15, d: 7.8, y: 0.16 } }, 1.1)
    } else if (id === 'ch3-sapsan-topo') {
      scene.fog.density = 0.0052
      sunkar.root.visible = false
      sapsanParaOn = false; sapsanParaT = 0
      roadLine.mesh.visible = true
      setPose({ at: () => sapsan.root.position, az: -44, el: 14, d: 6.0, fov: 42, x: 0.02, y: 0.02, sway: 2, m: { x: -0.24, d: 8.2 } }, 1.2)
    } else if (id === 'ch3-adv') {
      scene.fog.density = 0.0062
      advPhase = 0
      sapsan.root.visible = false
      catapult.root.visible = false
      mannequin.root.position.set(-1.35, steppeHeight(-1.35, 1.4), 1.4)
      mannequin.root.rotation.set(0, -0.5, 0)
      sunkar.root.position.set(6, 14.5, -42)
      setAdvPhase(0, false)
      if (instant) rig.snap({ at: () => sunkar.root.position, az: -32, el: 15, d: 8.6, fov: 44, x: 0.02, y: 0.02, m: { x: -0.22, d: 10.5 } })
    } else if (id === 'ch3-tasks') {
      scene.fog.density = 0.0062
      taskIdx = 0
      sapsan.root.visible = false
      catapult.root.visible = false
      setTask(0, false)
      if (instant) rig.snap({ at: [14, 5, -42], az: 28, el: 28, d: 44, fov: 46, x: 0.1, y: 0.02 })
    } else if (id === 'ch3-kadex') {
      scene.fog.density = 0.0048
      catapult.root.visible = false
      mannequin.root.visible = false
      station.root.visible = false
      setPose({ at: () => _at, az: 34, el: 9, d: 5.8, fov: 36, x: 0.12, y: 0.02, sway: 3, m: { d: 8.2 } }, 1.2)
    } else if (id === 'ch3-quiz') {
      scene.fog.density = 0.006
      roadLine.mesh.visible = true
      roadLine.uniforms.color.value.setHex(TRUTH)
      setPose({ at: [6, 10, -28], az: 26, el: 22, d: 34, fov: 46, x: 0.14, y: 0.02, sway: 2 }, 1.2)
    } else if (id === 'ch3-stamp') {
      scene.fog.density = 0.0056
      roadLine.mesh.visible = true
      roadLine.uniforms.color.value.setHex(OK)
      setPose({ at: () => _at, az: -26, el: 10, d: 13.5, fov: 46, x: -0.14, y: 0.02, sway: 2.5, m: { d: 18, x: 0 } }, 1.2)
    } else if (id === 'ch3-dict') {
      scene.fog.density = 0.008
      dictIdx = 0
      catapult.root.visible = false
      argo.root.visible = true
      kzscout.root.visible = true
      // Скрываем далёкие объекты долины, чтобы на «Слабом» держаться строго < 110 вызовов и < 220к треуг.
      convoyTruck.root.visible = false; cmdPost.root.visible = false; radar.root.visible = false; dummyTank.root.visible = false; outpost.root.visible = false
      for (const sh of shields) sh.sh.root.visible = false
      sapsan.root.position.set(-1.5, 5.2, -5.5)
      sapsan.root.rotation.set(0.05, 0.6, -0.1)
      sunkar.root.visible = false
      mannequin.root.position.set(-1.3, steppeHeight(-1.3, 1.5), 1.5)
      mannequin.root.rotation.set(0, -0.5, 0)
      setDict(0, false)
      if (instant) {
        const t0 = dictTarget(0)
        rig.snap({ at: t0.at, az: t0.az, el: t0.el, d: t0.d, fov: 36, x: 0.11, y: 0.04 })
      }
    }
  }

  // ---------- анимация каждого кадра (0 аллокаций) ----------
  function update(t, dt, c) {
    age += dt
    clouds.update(t, c.q)
    footprints.update(dt)
    dust.update(dt)
    radar.update(0, t, { yaw: (id === 'ch3-tasks' && taskIdx === 1 && taskAge > 0.7) ? 0.6 : t * 0.9 })
    kzscout.update(0, t, { camYaw: Math.sin(t * 0.7) * 0.5 })

    // ---------- РЕЖИМ «ПОЛИГОН»: полёт на «Сункаре» от 3-го лица ----------
    if (c.free) {
      if (!fl.active) { fl.active = true; resetFlight() }
      sapsan.root.visible = false; para.root.visible = false; roadLine.mesh.visible = true
      roadLine.uniforms.color.value.setHex(TRUTH)
      const inp = c.input
      if (!fl.done) fl.time += dt
      const tgtRoll = clamp(inp.x * 0.85, -0.88, 0.88)
      const tgtPitch = clamp(-inp.y * 0.42, -0.42, 0.42) // W/Up -> нос вверх (rotation.x < 0)
      fl.roll = damp(fl.roll, tgtRoll, 5.5, dt)
      fl.pitch = damp(fl.pitch, tgtPitch, 5.0, dt)
      if (inp.up) fl.speed = clamp(fl.speed + 10 * dt, 13, 26)
      if (inp.down) fl.speed = clamp(fl.speed - 10 * dt, 13, 26)
      // Поворот курса по крену (+roll = правый крен -> уменьшаем yaw)
      fl.yaw -= Math.sin(fl.roll) * 1.15 * dt
      // Мягкий возврат при приближении к краю полигона
      const distOrg = Math.hypot(fl.pos.x, fl.pos.z + 25)
      if (distOrg > 98) {
        const toCenter = Math.atan2(-fl.pos.x, -25 - fl.pos.z)
        fl.yaw += angleTo(fl.yaw, toCenter) * dt * 1.4
        if (fl.warnT <= 0) { env.api.toast('Граница зоны полёта — плавный разворот'); fl.warnT = 3.5 }
      }
      if (fl.warnT > 0) fl.warnT -= dt
      // Перемещение БПЛА
      const vx = Math.sin(fl.yaw) * Math.cos(fl.pitch) * fl.speed
      const vy = -Math.sin(fl.pitch) * fl.speed * 0.72
      const vz = Math.cos(fl.yaw) * Math.cos(fl.pitch) * fl.speed
      fl.pos.x += vx * dt; fl.pos.y += vy * dt; fl.pos.z += vz * dt
      const gnd = steppeHeight(fl.pos.x, fl.pos.z)
      if (fl.pos.y < gnd + 5.5) { fl.pos.y = gnd + 5.5; fl.pitch = Math.min(fl.pitch, -0.08) }
      if (fl.pos.y > 48) { fl.pos.y = 48; fl.pitch = Math.max(fl.pitch, 0.05) }

      sunkar.root.visible = true
      sunkar.root.position.copy(fl.pos)
      _e1.set(fl.pitch, fl.yaw, fl.roll, 'YXZ')
      sunkar.root.quaternion.setFromEuler(_e1)
      sunkar.update(fl.time * fl.speed, t, { thrust: 1.2, roll: fl.roll, pitch: -fl.pitch })

      // Бирюзовая проекция кадра камеры на земле
      const alt = Math.max(2, fl.pos.y - gnd)
      const fx = fl.pos.x + Math.sin(fl.yaw) * 3.5
      const fz = fl.pos.z + Math.cos(fl.yaw) * 3.5
      const half = clamp(alt * 0.24, 3.2, 8.5)
      camCone.set(fl.pos, fx, fz, half, half * 0.78, fl.yaw, steppeHeight, 0.85)
      for (const sh of shields) sh.tag.lookAt(camera.position)

      // Плавная камера преследования от третьего лица
      const back = 5.4
      _p0.set(fl.pos.x - Math.sin(fl.yaw) * back, fl.pos.y + 1.85 - fl.pitch * 1.4, fl.pos.z - Math.cos(fl.yaw) * back)
      const camGnd = steppeHeight(_p0.x, _p0.z) + 1.2
      if (_p0.y < camGnd) _p0.y = camGnd
      if (fl.time < 0.06) fl.camPos.copy(_p0); else fl.camPos.lerp(_p0, 1 - Math.exp(-7 * dt))
      _p1.set(fl.pos.x + Math.sin(fl.yaw) * 8, fl.pos.y - 1.2, fl.pos.z + Math.cos(fl.yaw) * 8)
      if (fl.time < 0.06) fl.camAt.copy(_p1); else fl.camAt.lerp(_p1, 1 - Math.exp(-9 * dt))
      camera.clearViewOffset()
      camera.position.copy(fl.camPos)
      camera.fov = 54; camera.aspect = innerWidth / innerHeight
      camera.near = 0.08; camera.far = 540
      camera.lookAt(fl.camAt)
      camera.updateProjectionMatrix(); camera.updateMatrixWorld()
      land.focus(fl.pos.x, fl.pos.z)
      land.update(t, c.q, camera)

      fl.hudT += dt
      if (fl.hudT >= 0.1) {
        fl.hudT = 0
        const deg = Math.round(((-fl.yaw / RAD) % 360 + 360) % 360)
        env.api.hud({
          'ВЫСОТА': Math.round(alt) + ' м',
          'СКОРОСТЬ': Math.round(fl.speed * 3.6) + ' км/ч',
          'КУРС': deg + '°',
          'КРЕН': Math.round(fl.roll / RAD) + '°',
          'СНИМКИ': fl.shots + ' / ' + shields.length,
          'ВРЕМЯ': fl.time.toFixed(1) + ' с'
        })
      }
      return
    }
    if (fl.active) { fl.active = false }

    // ---------- РЕЖИМ «УРОК» ----------
    explodeVal = damp(explodeVal, explodeOn ? 1 : 0, 5.5, dt)

    if (id === 'ch3-start') {
      // Кинематографичный проход «Сункара-3» над камерой вдоль рассветной дороги
      const loop = (age % 12) / 12
      const z = lerp(18, -46, loop)
      const x = roadX(z) - 2.2
      const y = 14.5 + Math.sin(loop * TAU) * 0.65
      const z2 = z - 2.4, x2 = roadX(z2) - 2.2
      const yaw = Math.atan2(x2 - x, z2 - z)
      sunkar.root.position.set(x, y, z)
      _e1.set(-0.04, yaw, Math.sin(t * 1.1) * 0.16, 'YXZ')
      sunkar.root.quaternion.setFromEuler(_e1)
      sunkar.update(t * 20, t, { thrust: 1.1, roll: Math.sin(t * 1.1) * 0.3 })
      _at.set(x, y - 0.35, z - 0.4)
      camCone.set(sunkar.root.position, x, z - 3, 5.5, 4.2, yaw, steppeHeight, 0.42)
      land.focus(x, z)
    } else if (id === 'ch3-sunkar') {
      // Витрина «Сункар-3» в воздухе (лёгкое живое покачивание)
      sunkar.root.position.set(0, 27 + Math.sin(t * 1.3) * 0.08, -10)
      _e1.set(0.03 + Math.sin(t * 0.7) * 0.025, 0.55 + Math.sin(t * 0.35) * 0.12, -0.07 + Math.cos(t * 0.9) * 0.03, 'YXZ')
      sunkar.root.quaternion.setFromEuler(_e1)
      sunkar.explode(explodeVal)
      sunkar.update(t * 16, t, { thrust: 0.9, roll: Math.sin(t * 1.2) * 0.4, pitch: Math.cos(t * 0.9) * 0.3, hatch: 0 })
      land.focus(0, -10)
    } else if (id === 'ch3-sunkar-fly') {
      // Старт с руки манекена (0..1.4 с) → набор высоты и аэросъёмка ортофотоплана (1.4..9 с)
      handTime += dt
      const throwT = clamp(handTime / 1.1, 0, 1)
      if (handTime < 1.1) {
        // Манекен делает шаг/замах и отпускает Сункар
        const a = smooth(throwT, 0.2, 0.95)
        sunkar.root.position.set(0.32, steppeHeight(0, 0) + 1.52 + a * 0.45, 0.25 - a * 1.1)
        _e1.set(-0.24 - a * 0.14, PI, 0.03, 'YXZ')
        sunkar.root.quaternion.setFromEuler(_e1)
        sunkar.update(t * 14, t, { thrust: 0.7 + a * 0.6 })
        _at.set(0.2, steppeHeight(0, 0) + 1.5, -0.4)
        camCone.hide()
        land.focus(0, 0)
      } else {
        const ft = handTime - 1.1
        const prog = clamp(ft / 7.5, 0, 1)
        const z = lerp(-0.9, -56, prog)
        const x = lerp(0.32, roadX(z), smooth(prog, 0, 0.28))
        const y = lerp(1.97, 15.5, ease(clamp(ft / 2.6, 0, 1))) + Math.sin(ft * 1.6) * 0.25
        const zN = lerp(-0.9, -56, Math.min(1, prog + 0.03))
        const xN = lerp(0.32, roadX(zN), smooth(Math.min(1, prog + 0.03), 0, 0.28))
        const yaw = Math.atan2(xN - x, zN - z)
        const pitch = ft < 2.2 ? -0.26 * (1 - ft / 2.2) : 0
        sunkar.root.position.set(x, y, z)
        _e1.set(pitch, yaw, Math.sin(ft * 1.4) * 0.07, 'YXZ')
        sunkar.root.quaternion.setFromEuler(_e1)
        sunkar.update(t * 22, t, { thrust: 1.2 })
        _at.set(x, y * 0.84, z)
        if (ft > 1.0) {
          camCone.set(sunkar.root.position, x, z, 4.8, 4.1, yaw, steppeHeight, 0.75)
          if (handShotIdx < ORTHO_Z.length && z <= ORTHO_Z[handShotIdx]) {
            const sz = ORTHO_Z[handShotIdx]
            footprints.stamp(roadX(sz), sz, 9.5, 8.2, yaw, steppeHeight)
            env.api.sfx('lidar')
            handShotIdx++
          }
        }
        land.focus(x, z)
      }
      stepOnce(handTime, 'toss', 0.9, () => {
        env.api.sfx('whoosh')
        rig.go({ at: () => _at, az: 30, el: 17, d: 16.5, fov: 46, x: 0.02, y: 0.02, sway: 1.5, m: { d: 20 } }, 1.4)
      })
    } else if (id === 'ch3-sunkar-alt') {
      // «Сункар-3» высоко в облачной дымке
      const ang = t * 0.14
      const R = 28
      const x = Math.cos(ang) * R, z = -30 + Math.sin(ang) * R
      const altY = 24 + (padElev / 2000) * 14 // наглядный сдвиг относительно облачной дымки
      const yaw = Math.atan2(-Math.sin(ang), Math.cos(ang))
      sunkar.root.position.set(x, altY, z)
      _e1.set(-0.03, yaw, -0.22, 'YXZ')
      sunkar.root.quaternion.setFromEuler(_e1)
      sunkar.update(t * 20, t, { thrust: 1.0, roll: -0.35 })
      land.focus(x, z)
    } else if (id === 'ch3-sunkar-land') {
      // Посадка на парашюте (0..1.2 с — сброс и раскрытие, 1.2..5.5 с — плавный спуск до травы)
      landTime += dt
      const open = smooth(landTime, 0.35, 1.55)
      const desc = ease(clamp((landTime - 0.6) / 4.6, 0, 1))
      const lz = -10, lx = 2.5, gnd = steppeHeight(lx, lz)
      const y = lerp(16.5, gnd + 0.18, desc)
      const sway = (1 - desc) * Math.sin(t * 1.8) * 0.45
      sunkar.root.position.set(lx + sway, y, lz)
      _e1.set(0.08 * (1 - desc), 0.7, -sway * 0.25, 'YXZ')
      sunkar.root.quaternion.setFromEuler(_e1)
      sunkar.update(0, t, { thrust: desc < 0.12 ? 0.5 : 0, hatch: clamp(landTime * 1.8, 0, 1) })
      para.root.visible = landTime > 0.25
      para.root.position.set(lx + sway, y + 0.08, lz)
      para.update(0, t, { open: desc > 0.98 ? Math.max(0.22, 1 - (landTime - 5.2) * 0.5) : open })
      stepOnce(landTime, 'chute', 0.4, () => { env.api.sfx('whoosh'); env.api.log('РАСКРЫТИЕ ПАРАШЮТА') })
      stepOnce(landTime, 'touch', 5.15, () => {
        env.api.sfx('tap')
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * TAU
          dust.emit(lx + Math.cos(a) * 0.5, gnd + 0.15, lz + Math.sin(a) * 0.5, { vx: Math.cos(a) * 1.4, vy: 0.45, vz: Math.sin(a) * 1.4, size: 1.1, life: 1.6, op: 0.32 })
        }
      })
      _at.set(lx, y + 1.48, lz)
      land.focus(lx, lz)
    } else if (id === 'ch3-sapsan') {
      // Витрина Sapsan 3000 на катапульте с манекеном 1,75 м
      placeSapsanOnCatapult(0)
      sapsan.explode(explodeVal)
      sapsan.update(t * 10, t, { thrust: 0.35, roll: Math.sin(t * 1.3) * 0.35, pitch: Math.cos(t * 0.9) * 0.25 })
      land.focus(0, 0)
    } else if (id === 'ch3-catapult') {
      // ПИК ЭМОЦИИ: натяжение амортизатора → рывок → взлёт!
      if (!catapultFired) {
        // Живое подрагивание от натяжения жгутов, винт выходит на стартовые обороты
        const vib = Math.sin(t * 42) * 0.003
        placeSapsanOnCatapult(0)
        sapsan.root.position.y += vib
        sapsan.update(t * 28, t, { thrust: 1.35 })
        _at.set(0, 1.0, 0.35)
        land.focus(0, 0)
      } else {
        catTime += dt
        const railDur = 0.34
        if (catTime < railDur) {
          const u = catTime / railDur
          const pos01 = u * u
          placeSapsanOnCatapult(pos01)
          sapsan.update(t * 38, t, { thrust: 1.8 })
          _at.copy(sapsan.root.position)
          if (Math.random() < 0.65) {
            dust.emit((Math.random() - 0.5) * 0.7, 0.2, -pos01 * 2.4, { vx: (Math.random() - 0.5) * 1.2, vy: 0.5, vz: 1.8, size: 0.9, life: 1.1, op: 0.35 })
          }
          land.focus(0, 0)
        } else {
          catapult.update(0, t, { pos: 1 })
          const ft = catTime - railDur
          // Крутой набор высоты в рассветное небо с переходом в вираж над степью
          const climb = clamp(ft / 3.2, 0, 1)
          const z = -1.35 - Math.min(ft, 4.5) * 13.0 - Math.max(0, ft - 4.5) * 6.0
          const x = -Math.pow(Math.max(0, ft - 0.7), 1.55) * 1.6
          const y = 1.65 + Math.min(ft, 3.6) * 4.8 + Math.max(0, ft - 3.6) * 0.5
          const pitch = lerp(-0.34, -0.05, climb)
          const roll = -clamp((ft - 0.7) * 0.25, 0, 0.42)
          const yaw = PI + clamp((ft - 0.7) * 0.16, 0, 0.55)
          sapsan.root.position.set(x, y, z)
          _e1.set(pitch, yaw, roll, 'YXZ')
          sapsan.root.quaternion.setFromEuler(_e1)
          sapsan.update(t * 42, t, { thrust: 1.6, roll: -roll, pitch: -pitch })
          _at.copy(sapsan.root.position)
          land.focus(x, z)
        }
      }
    } else if (id === 'ch3-sapsan-topo') {
      // Sapsan 3000 на топосъёмке рельефа (плюс опциональная кнопка парашюта)
      if (!sapsanParaOn) {
        const ang = t * 0.24
        const x = -14 + Math.cos(ang) * 34
        const z = -42 + Math.sin(ang) * 24
        const y = 19.5 + Math.sin(t * 1.1) * 0.6
        const dx = -Math.sin(ang) * 34, dz = Math.cos(ang) * 24
        const yaw = Math.atan2(dx, dz)
        sapsan.root.position.set(x, y, z)
        _e1.set(0.02, yaw, -0.32, 'YXZ')
        sapsan.root.quaternion.setFromEuler(_e1)
        sapsan.update(t * 36, t, { thrust: 1.4, roll: -0.35 })
        camCone.set(sapsan.root.position, x, z, 6.4, 5.2, yaw, steppeHeight, 0.72)
        land.focus(x, z)
      } else {
        sapsanParaT += dt
        const desc = ease(clamp(sapsanParaT / 4.2, 0, 1))
        const px = -12, pz = -28, gnd = steppeHeight(px, pz)
        const y = lerp(18, gnd + 0.18, desc)
        sapsan.root.position.set(px, y, pz)
        _e1.set(0.06, 0.5, Math.sin(t * 2) * 0.08 * (1 - desc), 'YXZ')
        sapsan.root.quaternion.setFromEuler(_e1)
        sapsan.update(0, t, { thrust: 0, hatch: 1 })
        para.root.visible = true
        para.root.position.set(px, y + 0.12, pz)
        para.update(0, t, { open: smooth(sapsanParaT, 0, 1.1) })
        camCone.hide()
        land.focus(px, pz)
      }
    } else if (id === 'ch3-adv') {
      // Одна миссия разведки — 4 фазы по 2 преимущества
      para.root.visible = false
      radarRing.visible = false
      camCone.hide()
      if (advPhase === 0) {
        // Вход в зону риска без пилота (радар внизу крутится)
        const ang = t * 0.28
        const x = -14 + Math.cos(ang) * 20, z = -42 + Math.sin(ang) * 20
        const y = 14.5 + Math.sin(t * 1.4) * 0.4
        const yaw = Math.atan2(-Math.sin(ang), Math.cos(ang))
        sunkar.root.position.set(x, y, z)
        _e1.set(0, yaw, -0.28, 'YXZ')
        sunkar.root.quaternion.setFromEuler(_e1)
        sunkar.update(t * 22, t, { thrust: 1.2, roll: -0.3 })
        radarRing.visible = true
        const rr = 3 + ((t * 14) % 24)
        radarRing.position.set(-14, steppeHeight(-14, -42) + 0.25, -42)
        radarRing.scale.setScalar(rr)
        radarRing.material.opacity = clamp(1 - rr / 27, 0.1, 0.85)
        land.focus(x, z)
      } else if (advPhase === 1) {
        // Посадка на парашюте рядом с техником у компактного кейса (без ПСС и без аэродрома)
        const desc = ease(clamp(age / 3.4, 0, 1))
        const lx = 0.8, lz = -0.6, gnd = steppeHeight(lx, lz)
        const y = lerp(6.8, gnd + 0.18, desc)
        sunkar.root.position.set(lx, y, lz)
        _e1.set(0.05, 0.4, Math.sin(t * 2) * 0.06 * (1 - desc), 'YXZ')
        sunkar.root.quaternion.setFromEuler(_e1)
        sunkar.update(0, t, { thrust: 0, hatch: 1 })
        para.root.visible = true
        para.root.position.set(lx, y + 0.08, lz)
        para.update(0, t, { open: 1 })
        land.focus(0, 0)
      } else if (advPhase === 2) {
        // Резкий вираж с высокими перегрузками (крен 62°) + малая ЭПР под импульсом радара
        const ang = t * 1.15
        const x = -14 + Math.cos(ang) * 14, z = -42 + Math.sin(ang) * 14
        const y = 13.5 + Math.sin(ang * 2) * 1.2
        const yaw = Math.atan2(-Math.sin(ang), Math.cos(ang))
        sunkar.root.position.set(x, y, z)
        _e1.set(-0.08, yaw, -1.08, 'YXZ') // 62° крен!
        sunkar.root.quaternion.setFromEuler(_e1)
        sunkar.update(t * 32, t, { thrust: 1.5, roll: -0.95, pitch: 0.45 })
        radarRing.visible = true
        const rr = 2 + ((t * 18) % 20)
        radarRing.position.set(-14, steppeHeight(-14, -42) + 0.25, -42)
        radarRing.scale.setScalar(rr)
        radarRing.material.opacity = clamp(1 - rr / 22, 0.1, 0.8)
        land.focus(x, z)
      } else {
        // Сближение с учебным щитом для крупного снимка + смена операторов
        const s0 = shields[0]
        const ang = t * 0.55
        const x = s0.x + Math.cos(ang) * 7.5, z = s0.z + Math.sin(ang) * 7.5
        const y = s0.y + 5.2 + Math.sin(t * 1.2) * 0.3
        const yaw = Math.atan2(-Math.sin(ang), Math.cos(ang))
        sunkar.root.position.set(x, y, z)
        _e1.set(0.05, yaw, -0.35, 'YXZ')
        sunkar.root.quaternion.setFromEuler(_e1)
        sunkar.update(t * 22, t, { thrust: 1.1, roll: -0.4 })
        camCone.set(sunkar.root.position, s0.x, s0.z, 2.4, 2.0, yaw, steppeHeight, 0.85)
        land.focus(s0.x, s0.z)
      }
    } else if (id === 'ch3-tasks') {
      // 4 задачи БПЛА — каждая видимым действием в 3D
      taskAge += dt
      if (taskIdx === 0) {
        // 1) Разведка долины: проход над КП, танком, радаром -> кольца обнаружения
        const ang = t * 0.35
        const x = 10 + Math.cos(ang) * 24, z = -42 + Math.sin(ang) * 18
        const y = 17
        const yaw = Math.atan2(-Math.sin(ang) * 24, Math.cos(ang) * 18)
        sunkar.root.position.set(x, y, z)
        _e1.set(0, yaw, -0.24, 'YXZ')
        sunkar.root.quaternion.setFromEuler(_e1)
        sunkar.update(t * 22, t, { thrust: 1.1 })
        const targets = [cmdPost.root.position, dummyTank.root.position, radar.root.position]
        const cur = Math.floor((t * 0.55) % 3)
        camCone.set(sunkar.root.position, targets[cur].x, targets[cur].z, 4.4, 3.8, yaw, steppeHeight, 0.82)
        for (let i = 0; i < 3; i++) {
          reconRings[i].visible = true
          reconRings[i].scale.setScalar(i === cur ? 1.05 + Math.sin(t * 6) * 0.08 : 0.9)
        }
        land.focus(10, -42)
      } else if (taskIdx === 1) {
        // 2) РЭБ: БПЛА над радаром излучает помехи -> антенна замирает
        const rx = radar.root.position.x, ry = radar.root.position.y, rz = radar.root.position.z
        const ang = t * 0.65
        const x = rx + Math.cos(ang) * 9, z = rz + Math.sin(ang) * 9, y = ry + 9.5
        const yaw = Math.atan2(-Math.sin(ang), Math.cos(ang))
        sunkar.root.position.set(x, y, z)
        _e1.set(0, yaw, -0.34, 'YXZ')
        sunkar.root.quaternion.setFromEuler(_e1)
        sunkar.update(t * 24, t, { thrust: 1.2 })
        linkB.mesh.visible = true
        linkB.set(sunkar.root.position, _p0.set(rx, ry + 3.2, rz))
        for (let i = 0; i < 3; i++) {
          const ph = ((t * 0.9 + i / 3) % 1)
          const r = jamRings[i]
          r.visible = true
          r.material.color.setHex(ROBOT)
          r.position.set(rx, ry + 3.2, rz)
          r.scale.setScalar(1.2 + ph * 8.5)
          r.material.opacity = (1 - ph) * 0.85
        }
        land.focus(rx, rz)
      } else if (taskIdx === 2) {
        // 3) Ретрансляция радиосигнала через степной гребень!
        const pA = _p0.set(cmdPost.root.position.x + 1.5, cmdPost.root.position.y + 4.8, cmdPost.root.position.z - 1.5)
        const pB = _p1.set(outpost.root.position.x + 0.95, outpost.root.position.y + 2.25, outpost.root.position.z - 0.15)
        const ang = t * 0.45
        const ux = -14 + Math.cos(ang) * 7, uz = -46 + Math.sin(ang) * 7, uy = 24.5
        const yaw = Math.atan2(-Math.sin(ang), Math.cos(ang))
        sunkar.root.position.set(ux, uy, uz)
        _e1.set(0, yaw, -0.26, 'YXZ')
        sunkar.root.quaternion.setFromEuler(_e1)
        sunkar.update(t * 22, t, { thrust: 1.1 })
        // Прямой луч упирается в гребень (красный пунктир/отрезок до гребня)
        linkBlocked.mesh.visible = true
        _p2.lerpVectors(pA, pB, 0.56); _p2.y = steppeHeight(_p2.x, _p2.z)
        linkBlocked.set(pA, _p2)
        // Восстановленный канал через БПЛА (оранжевый от КП оператора + бирюзовый ретрансляция)
        linkA.mesh.visible = linkB.mesh.visible = true
        linkA.set(pA, sunkar.root.position)
        linkB.set(sunkar.root.position, pB)
        land.focus(-14, -46)
      } else {
        // 4) Целеуказание артиллерии по учебному щиту №3 (лазер + баллистическая дуга + пыль, без взрывов и людей!)
        const sh = shields[2]
        const ang = t * 0.48
        const x = sh.x + Math.cos(ang) * 11, z = sh.z + Math.sin(ang) * 11, y = sh.y + 11.5
        const yaw = Math.atan2(-Math.sin(ang), Math.cos(ang))
        sunkar.root.position.set(x, y, z)
        _e1.set(0, yaw, -0.28, 'YXZ')
        sunkar.root.quaternion.setFromEuler(_e1)
        sunkar.update(t * 22, t, { thrust: 1.1 })
        laserBeam.mesh.visible = true
        laserBeam.set(sunkar.root.position, _p0.set(sh.x, sh.y + 1.2, sh.z))
        sh.ring.visible = true; sh.ring.material.color.setHex(ROBOT)

        // Баллистическая дуга от позиции у КП к щиту №3
        const startX = cmdPost.root.position.x, startY = cmdPost.root.position.y + 2.5, startZ = cmdPost.root.position.z
        for (let i = 0; i <= 40; i++) {
          const u = i / 40
          arcPts[i * 3] = lerp(startX, sh.x, u)
          arcPts[i * 3 + 1] = lerp(startY, sh.y + 1.1, u) + Math.sin(u * PI) * 15
          arcPts[i * 3 + 2] = lerp(startZ, sh.z, u)
        }
        arcGeo.attributes.position.needsUpdate = true
        arcLine.visible = true
        const cyc = (taskAge % 3.2) / 3.2
        if (cyc < 0.72) {
          const u = cyc / 0.72
          shellGlow.visible = true
          shellGlow.position.set(lerp(startX, sh.x, u), lerp(startY, sh.y + 1.1, u) + Math.sin(u * PI) * 15, lerp(startZ, sh.z, u))
        } else {
          shellGlow.visible = false
        }
        // Щит качается и поднимается пыль в момент прихода учебной метки
        const hitPhase = cyc >= 0.72 ? (cyc - 0.72) / 0.28 : 0
        sh.sh.update(0, t, { tilt: hitPhase > 0 ? Math.sin(hitPhase * PI * 3) * 0.24 * (1 - hitPhase) : 0 })
        if (cyc >= 0.72 && cyc < 0.76) {
          dust.emit(sh.x + (Math.random() - 0.5) * 0.8, sh.y + 0.4, sh.z + (Math.random() - 0.5) * 0.8, { vx: (Math.random() - 0.5) * 2, vy: 1.4, vz: (Math.random() - 0.5) * 2, size: 1.6, life: 1.4, op: 0.36 })
        }
        land.focus(sh.x, sh.z)
      }
    } else if (id === 'ch3-kadex') {
      // Пара казахстанских БПЛА («Сункар-3» и Sapsan 3000) в красивом пролёте строем на рассвете
      const ang = t * 0.16
      const cx = Math.cos(ang) * 26, cz = -24 + Math.sin(ang) * 22
      const yaw = Math.atan2(-Math.sin(ang) * 26, Math.cos(ang) * 22)
      const rightX = -Math.cos(yaw), rightZ = Math.sin(yaw)
      sapsan.root.position.set(cx + rightX * 1.4, 21 + Math.sin(t * 0.9) * 0.25, cz + rightZ * 1.4)
      _e1.set(0.02, yaw, -0.18, 'YXZ')
      sapsan.root.quaternion.setFromEuler(_e1)
      sapsan.update(t * 30, t, { thrust: 1.2 })

      sunkar.root.position.set(cx - rightX * 1.6 - Math.sin(yaw) * 1.1, 20.5 + Math.cos(t * 1.1) * 0.2, cz - rightZ * 1.6 - Math.cos(yaw) * 1.1)
      _e1.set(0.01, yaw, -0.16, 'YXZ')
      sunkar.root.quaternion.setFromEuler(_e1)
      sunkar.update(t * 24, t, { thrust: 1.1 })

      _at.set(cx, 20.8, cz)
      land.focus(cx, cz)
    } else if (id === 'ch3-quiz') {
      // Реакция сцены на ответ квиза
      quizReact.age += dt
      const ang = t * 0.35
      const x = 4 + Math.cos(ang) * 18, z = -30 + Math.sin(ang) * 18
      const y = 14 + (quizReact.mode === 'ok' ? Math.sin(quizReact.age * 2.5) * 1.5 : 0)
      const yaw = Math.atan2(-Math.sin(ang), Math.cos(ang))
      sunkar.root.position.set(x, y, z)
      const roll = quizReact.mode === 'bad' ? Math.sin(quizReact.age * 10) * 0.55 : -0.25
      _e1.set(0, yaw, roll, 'YXZ')
      sunkar.root.quaternion.setFromEuler(_e1)
      sunkar.update(t * 24, t, { thrust: quizReact.mode === 'bad' ? 0.3 : 1.2 })
      sapsan.root.visible = false
      if (quizReact.mode === 'ok') {
        roadLine.uniforms.color.value.setHex(OK)
        camCone.set(sunkar.root.position, roadX(-30), -30, 5.5, 4.5, yaw, steppeHeight, 0.8)
      } else if (quizReact.mode === 'bad') {
        roadLine.uniforms.color.value.setHex(BAD)
        radarRing.visible = true
        radarRing.position.set(-14, steppeHeight(-14, -42) + 0.25, -42)
        radarRing.scale.setScalar(4 + ((t * 18) % 24))
      }
      land.focus(4, -30)
    } else if (id === 'ch3-stamp') {
      // Финал: оба БПЛА над проверенной дорогой колонны
      const ang = t * 0.22
      const x = 14 + Math.cos(ang) * 14, z = -18 + Math.sin(ang) * 14
      const yaw = Math.atan2(-Math.sin(ang), Math.cos(ang))
      sunkar.root.position.set(x, 12.5, z)
      _e1.set(0, yaw, -0.2, 'YXZ'); sunkar.root.quaternion.setFromEuler(_e1)
      sunkar.update(t * 24, t, { thrust: 1.1 })
      sapsan.root.position.set(x + 2.6, 13.6, z - 2.2)
      _e1.set(0, yaw, -0.22, 'YXZ'); sapsan.root.quaternion.setFromEuler(_e1)
      sapsan.update(t * 32, t, { thrust: 1.2 })
      _at.set(x + 1.1, 11.8, z - 1.0)
      camCone.set(sunkar.root.position, roadX(z), z, 5.2, 4.4, yaw, steppeHeight, 0.55)
      land.focus(x, z)
    } else if (id === 'ch3-dict') {
      // Конец § 1 — «Четыре слова»: каждый термин над своим объектом
      sapsan.root.position.set(-1.5, 5.2 + Math.sin(t * 1.4) * 0.14, -5.5)
      _e1.set(0.05, 0.65 + Math.sin(t * 0.4) * 0.15, -0.08, 'YXZ'); sapsan.root.quaternion.setFromEuler(_e1)
      sapsan.update(t * 22, t, { thrust: 0.9 })
      sunkar.root.position.set(5.8, 4.4 + Math.cos(t * 1.3) * 0.12, 2.2)
      _e1.set(0.04, -2.1, 0.08, 'YXZ'); sunkar.root.quaternion.setFromEuler(_e1)
      sunkar.update(t * 20, t, { thrust: 0.9 })
      if (dictIdx >= 3) {
        linkA.mesh.visible = true
        station.antennaTip.getWorldPosition(_p0)
        linkA.set(_p0, sapsan.root.position)
      }
      for (let i = 0; i < 4; i++) {
        if (!dictSigns[i].visible) continue
        const tgt = dictTarget(i)
        dictSigns[i].position.set(tgt.obj.x + (tgt.sx || 0), tgt.obj.y + tgt.sy, tgt.obj.z)
        dictSigns[i].lookAt(camera.position)
      }
      land.focus(0, -10)
    }

    rig.update(dt, t)
    if (camera.far < 540) { camera.far = 540; camera.updateProjectionMatrix() }
    land.update(t, c.q, camera)
  }

  // ---------- 2D-холсты (ортофотоплан, шкала высоты, топосъёмка, 8 преимуществ) ----------
  function plot(g, w, h, beatId, t, pal) {
    const k = pal.k || 1
    const narrowPlot = w < 240
    const fSmall = Math.max(10, Math.min(14 * k, w / (narrowPlot ? 19 : 25), h / 19))
    const fMed = Math.max(11, Math.min(16 * k, w / (narrowPlot ? 17 : 21), h / 17))
    const pad = narrowPlot ? 8 : 12

    g.textAlign = 'left'; g.textBaseline = 'alphabetic'
    g.fillStyle = pal.bg
    g.fillRect(0, 0, w, h)

    if (beatId === 'ch3-sunkar-fly') {
      // Ортофотоплан: снимки с перекрытием складываются вдоль дороги колонны
      const mapX = pad, mapY = pad, mapW = w - pad * 2, mapH = h - pad * 2 - fMed - 10
      // Сетка координат
      g.strokeStyle = pal.line; g.lineWidth = 1
      for (let i = 1; i < 5; i++) {
        g.beginPath(); g.moveTo(mapX + mapW * i / 5, mapY); g.lineTo(mapX + mapW * i / 5, mapY + mapH); g.stroke()
        g.beginPath(); g.moveTo(mapX, mapY + mapH * i / 5); g.lineTo(mapX + mapW, mapY + mapH * i / 5); g.stroke()
      }
      // Дорога колонны на плане
      g.strokeStyle = pal.dim; g.lineWidth = Math.max(3, 4.5 * k); g.setLineDash([])
      g.beginPath()
      for (let i = 0; i <= 24; i++) {
        const u = i / 24, z = lerp(16, -60, u)
        const px = mapX + mapW * (0.5 + (roadX(z) - 14) / 36)
        const py = mapY + mapH * (1 - u)
        if (i === 0) g.moveTo(px, py); else g.lineTo(px, py)
      }
      g.stroke()

      // Отснятые кадры складываются в ортофотоплан (с перекрытием 30%)
      const nShots = Math.max(1, handShotIdx)
      for (let i = 0; i < nShots; i++) {
        const z = ORTHO_Z[i]
        const u = (16 - z) / 76
        const cx = mapX + mapW * (0.5 + (roadX(z) - 14) / 36)
        const cy = mapY + mapH * (1 - u)
        const tw = mapW * 0.34, th = mapH * 0.21
        g.fillStyle = pal.b + '26'
        g.fillRect(cx - tw / 2, cy - th / 2, tw, th)
        g.strokeStyle = pal.b; g.lineWidth = 1.4 * k
        g.strokeRect(cx - tw / 2, cy - th / 2, tw, th)
        g.fillStyle = pal.fg; g.font = `600 ${Math.round(fSmall * 0.9)}px "IBM Plex Mono",monospace`
        g.fillText('#' + (i + 1), cx - tw / 2 + 4, cy - th / 2 + fSmall + 1)
      }
      for (let i = 0; i < 3; i++) {
        const sh = shields[i], u = (16 - sh.z) / 76
        const sx = mapX + mapW * (0.5 + (sh.x - 14) / 36), sy = mapY + mapH * (1 - u)
        g.fillStyle = handShotIdx > i * 2 ? pal.ok : pal.dim
        g.beginPath(); g.arc(sx, sy, 3.2 * k, 0, TAU); g.fill()
      }
      g.fillStyle = pal.fg; g.font = `600 ${Math.round(fSmall)}px "IBM Plex Mono",monospace`
      g.fillText(narrowPlot ? `КАДРОВ: ${handShotIdx}/${ORTHO_Z.length} · С ПЕРЕКРЫТИЕМ` : `КАДРОВ: ${handShotIdx}/${ORTHO_Z.length} · С ПЕРЕКРЫТИЕМ`, pad, h - 6)
    } else if (beatId === 'ch3-sunkar-alt') {
      // Вертикальная шкала высоты: 0 м (уровень моря) -> площадка -> рабочая 100–500 м -> потолок 3000 м НАД УРОВНЕМ МОРЯ
      const topY = pad + fMed + 8, botY = h - pad - fSmall - 10, spanH = Math.max(60, botY - topY)
      const yOf = m => botY - (m / 3300) * spanH
      const barX = pad + (narrowPlot ? 32 : 42 * k), barW = Math.min(narrowPlot ? 16 : 32 * k, w * 0.14)

      g.font = `${Math.round(fSmall * 0.92)}px "IBM Plex Mono",monospace`
      for (let m = 0; m <= 3000; m += 500) {
        const y = yOf(m)
        g.strokeStyle = pal.line; g.lineWidth = 1
        g.beginPath(); g.moveTo(barX, y); g.lineTo(w - pad, y); g.stroke()
        g.fillStyle = pal.dim; g.textAlign = 'right'
        g.fillText(String(m), barX - 4, y + 3)
      }
      g.textAlign = 'left'

      const yGnd = yOf(padElev)
      g.fillStyle = pal.wall + '55'
      g.fillRect(barX, yGnd, w - pad - barX, botY - yGnd)
      g.strokeStyle = pal.fg; g.lineWidth = 1.5 * k
      g.beginPath(); g.moveTo(barX, yGnd); g.lineTo(w - pad, yGnd); g.stroke()

      const yWorkLo = yOf(Math.min(3000, padElev + 100))
      const yWorkHi = yOf(Math.min(3000, padElev + 500))
      g.fillStyle = pal.b + '38'
      g.fillRect(barX + 4, yWorkHi, barW, Math.max(4, yWorkLo - yWorkHi))
      g.strokeStyle = pal.b; g.lineWidth = 1.5 * k
      g.strokeRect(barX + 4, yWorkHi, barW, Math.max(4, yWorkLo - yWorkHi))

      const yCeil = yOf(3000)
      g.strokeStyle = pal.a; g.lineWidth = 2 * k; g.setLineDash([5, 4])
      g.beginPath(); g.moveTo(barX, yCeil); g.lineTo(w - pad, yCeil); g.stroke()
      g.setLineDash([])

      const lx = barX + barW + (narrowPlot ? 6 : 10)
      g.fillStyle = pal.a; g.font = `600 ${Math.round(narrowPlot ? fSmall : fMed)}px "IBM Plex Mono",monospace`
      g.fillText(narrowPlot ? '3000 м [уч.]' : '3000 м [уч. 126]', lx, yCeil - 4)
      g.fillStyle = pal.dim; g.font = `${Math.round(fSmall * 0.9)}px "Golos Text Variable",sans-serif`
      g.fillText(narrowPlot ? 'от ур. моря' : 'потолок от ур. моря', lx, yCeil + fSmall + 1)

      g.fillStyle = pal.b; g.font = `600 ${Math.round(fSmall * 0.92)}px "IBM Plex Mono",monospace`
      g.fillText('100–500 м [?]', lx, Math.max(yCeil + fSmall * 2.4, (yWorkHi + yWorkLo) * 0.5 + 3))

      const margin = Math.max(0, 3000 - padElev)
      g.fillStyle = pal.fg; g.font = `600 ${Math.round(fSmall * 0.92)}px "IBM Plex Mono",monospace`
      g.fillText(narrowPlot ? `ЗЕМЛЯ ${padElev} · +${margin} м` : `СТЕПЬ: ${padElev} м · ЗАПАС: ${margin} м`, pad, h - 6)
    } else if (beatId === 'ch3-sapsan-topo') {
      // Топографическая съёмка (горизонтали рельефа) + таймер батареи с [?]
      const topH = h * 0.56
      const mx = pad, my = pad, mw = w - pad * 2, mh = Math.max(48, topH - pad)
      g.strokeStyle = pal.line; g.strokeRect(mx, my, mw, mh)
      const cx = mx + mw * 0.42, cy = my + mh * 0.52
      const scanU = (t * 0.22) % 1
      for (let i = 1; i <= 5; i++) {
        g.strokeStyle = i <= 2 ? pal.b : pal.dim
        g.lineWidth = (i <= 2 ? 1.5 : 1) * k
        g.beginPath()
        g.ellipse(cx, cy, mw * (0.08 * i), mh * (0.092 * i), -0.25, 0, TAU)
        g.stroke()
      }
      g.strokeStyle = pal.fg; g.lineWidth = 1.6 * k; g.setLineDash([4, 4])
      g.beginPath(); g.moveTo(mx + mw * 0.72, my + mh); g.quadraticCurveTo(mx + mw * 0.8, my + mh * 0.5, mx + mw * 0.66, my); g.stroke()
      g.setLineDash([])
      const sy = my + mh * (1 - scanU)
      g.fillStyle = pal.b + '28'; g.fillRect(mx, sy, mw, 10)
      g.strokeStyle = pal.b; g.lineWidth = 2 * k
      g.beginPath(); g.moveTo(mx, sy); g.lineTo(mx + mw, sy); g.stroke()

      // Нижний блок с точным распределением высоты (не вылезает даже в проекторе!)
      const botH = h - topH - pad
      const by = topH + 6
      const fB = Math.min(fMed, botH * 0.19)
      const fS = Math.min(fSmall, botH * 0.165)
      const bat = Math.max(0.18, 1 - ((t * 0.03) % 0.75))
      g.fillStyle = pal.fg; g.font = `600 ${Math.round(fB)}px "IBM Plex Mono",monospace`
      const l1 = 'ЗАПАС: 4–5 ч '
      g.fillText(l1, pad, by + fB)
      g.fillStyle = pal.warn; g.fillText('[?]', pad + g.measureText(l1).width, by + fB)

      const barY = by + botH * 0.28, barH = Math.max(7, Math.min(11 * k, botH * 0.16)), barW = w - pad * 2
      g.strokeStyle = pal.line; g.lineWidth = 1.4 * k; g.strokeRect(pad, barY, barW, barH)
      g.fillStyle = bat > 0.3 ? pal.b : pal.warn; g.fillRect(pad + 2, barY + 2, (barW - 4) * bat, barH - 4)

      const y3 = by + botH * 0.70
      g.fillStyle = pal.fg; g.font = `600 ${Math.round(fS)}px "IBM Plex Mono",monospace`
      const l2 = 'ДО 120 км/ч '
      g.fillText(l2, pad, y3)
      g.fillStyle = pal.warn; g.fillText('[?]', pad + g.measureText(l2).width, y3)
      g.fillStyle = pal.dim; g.font = `${Math.round(fS * 0.92)}px "Golos Text Variable",sans-serif`
      g.fillText('тихий, но не бесшумный', pad, by + botH * 0.94)
    } else if (beatId === 'ch3-adv') {
      // Восемь преимуществ во всю панель: пройденные отмечены, текущая пара выделена
      const list=['Нет потерь экипажа','Невысокая цена','Не нужны спасатели','Дешёвое обслуживание','Высокие перегрузки','Плохо виден радару','Работа вблизи цели','Операторы меняются']
      const rowH=(h-pad)/8,fRow=Math.max(11,Math.min(rowH*.6,w/(narrowPlot?15:17),19*k))
      g.textBaseline='middle'
      for(let i=0;i<8;i++){
        const y=pad/2+(i+.5)*rowH,now=i>>1===advPhase,done=i>>1<advPhase
        if(now){g.fillStyle=pal.b+'2e';g.fillRect(pad/2,y-rowH*.46,w-pad,rowH*.92);g.fillStyle=pal.b;g.fillRect(pad/2,y-rowH*.46,3*k,rowH*.92)}
        g.font='600 '+fRow+'px "IBM Plex Mono",monospace';g.fillStyle=now?pal.b:done?pal.ok:pal.dim;g.fillText(done?'✓':String(i+1),pad+4,y)
        g.font=(now?'600 ':'400 ')+fRow+'px "Golos Text Variable",sans-serif';g.fillStyle=now||done?pal.fg:pal.dim;g.fillText(list[i],pad+4+fRow*1.5,y,w-pad*2-fRow*1.5)
      }
      g.textBaseline='alphabetic'
    }
  }

  // ---------- выноски (до 5 в кадре) ----------
  function labels(beatId) {
    if (beatId === 'ch3-sunkar') {
      return [
        { node: sunkar.nodes.prop, title: 'Толкающий винт', text: '2 лопасти сзади', c: 'r' },
        { node: sunkar.nodes.tail, offset: [0, 0.04, -0.25], title: 'Одна балка', text: 'несёт хвостовое оперение', c: 'r' },
        { node: sunkar.nodes.elevator, title: 'Т-оперение', text: 'устойчивость в полёте', c: 'r' },
        { node: sunkar.nodes.camera, title: 'Камера на подвесе', text: 'аэросъёмка и мониторинг', c: 'r' },
        { node: sunkar.nodes.hatch, title: 'Отсек парашюта', text: 'посадка без шасси и ВПП', c: 'r' }
      ]
    }
    if (beatId === 'ch3-sapsan') {
      return [
        { node: sapsan.nodes.cover, title: 'Летающее крыло', text: 'красная крышка центроплана', c: 'r' },
        { node: sapsan.nodes.prop, title: 'Толкающий винт', text: 'тихий электропривод', c: 'r' },
        { node: sapsan.nodes.hatch, title: 'Отсек парашюта', text: 'мягкая посадка на куполе', c: 'r' },
        { node: sapsan.nodes.camera, title: 'Окно камеры', text: 'топосъёмка и разведка', c: 'r' },
        { node: catapult.nodes.bungeeL, offset: [0, 0, -0.5], title: 'Катапульта', text: 'старт с амортизатора без ВПП', c: 'h' }
      ]
    }
    if (beatId === 'ch3-sunkar-land') {
      return [
        { node: para.nodes.apex, title: 'Купол парашюта', text: 'мягкая посадка на грунт', c: 'r' }
      ]
    }
    if (beatId === 'ch3-tasks') {
      if (taskIdx === 0) return [
        { node: dummyTank.root, offset: [0, 2.3, 0], title: 'Макет техники', text: 'координаты переданы', c: 'r' },
        { node: cmdPost.root, offset: [0, 4.2, 0], title: 'Командный пункт', text: 'обнаружен сверху', c: 'r' }
      ]
      if (taskIdx === 1) return [
        { node: radar.root, offset: [0, 3.8, 0], title: 'Условный радар', text: 'подавлен помехами РЭБ', c: 'r' }
      ]
      if (taskIdx === 2) return [
        { node: cmdPost.root, offset: [0, 4.6, 0], title: 'Пункт А', text: 'прямой луч закрыт гребнем', c: 'h' },
        { node: sunkar.root, offset: [0, 0.4, 0], title: 'БПЛА-ретранслятор', text: 'мост радиосвязи сверху', c: 'r' },
        { node: outpost.root, offset: [0, 2.5, 0], title: 'Пункт Б', text: 'связь восстановлена', c: 'r' }
      ]
      return [
        { node: shields[2].sh.root, offset: [0, 2.1, 0], title: 'Учебный щит', text: 'подсвечен лазером БПЛА', c: 'r' }
      ]
    }
    return []
  }

  // ---------- элементы управления в титре ----------
  function controls(beatId) {
    if (beatId === 'ch3-sunkar' || beatId === 'ch3-sapsan') {
      return [{ type: 'toggle', id: 'explode', label: 'Разнести узлы', value: explodeOn }]
    }
    if (beatId === 'ch3-sunkar-fly') {
      return [{ type: 'button', id: 'relaunch_hand', label: 'Повторить бросок' }]
    }
    if (beatId === 'ch3-sunkar-alt') {
      return [{ type: 'range', id: 'elev', label: 'Высота площадки', value: padElev, min: 0, max: 2000, step: 50, unit: 'м' }]
    }
    if (beatId === 'ch3-sunkar-land') {
      return [{ type: 'button', id: 'reland', label: 'Повторить посадку' }]
    }
    if (beatId === 'ch3-catapult') {
      return [{ type: 'button', id: 'fire_cat', label: catapultFired ? 'Зарядить снова' : 'Пуск с катапульты!' }]
    }
    if (beatId === 'ch3-sapsan-topo') {
      return [{ type: 'toggle', id: 'sapsan_para', label: 'Посадка на парашюте', value: sapsanParaOn }]
    }
    if (beatId === 'ch3-adv') {
      return [{
        type: 'choice', id: 'adv_phase', label: 'Этап миссии', value: advPhase,
        options: [{ v: 0, label: '1–2' }, { v: 1, label: '3–4' }, { v: 2, label: '5–6' }, { v: 3, label: '7–8' }]
      }]
    }
    if (beatId === 'ch3-tasks') {
      return [{
        type: 'choice', id: 'task_idx', label: 'Задача БПЛА', value: taskIdx,
        options: [{ v: 0, label: 'Разведка' }, { v: 1, label: 'РЭБ' }, { v: 2, label: 'Ретрансляция' }, { v: 3, label: 'Целеуказание' }]
      }]
    }
    if (beatId === 'ch3-dict') {
      return [{
        type: 'choice', id: 'dict_idx', label: 'Термин § 1', value: dictIdx,
        options: [{ v: 0, label: '1' }, { v: 1, label: '2' }, { v: 2, label: '3' }, { v: 3, label: '4' }]
      }]
    }
    return []
  }

  function control(cid, val, beatId) {
    if (cid === 'explode') { explodeOn = !!val; env.api.sfx('servo'); env.api.refresh() }
    else if (cid === 'relaunch_hand') { handTime = 0; handShotIdx = 0; footprints.clear(); stepOnce.reset() }
    else if (cid === 'elev') { padElev = +val }
    else if (cid === 'reland') { landTime = 0; stepOnce.reset(); dust.clear() }
    else if (cid === 'fire_cat') {
      if (catapultFired) { catapultFired = false; catTime = 0; placeSapsanOnCatapult(0); env.api.sfx('servo'); env.api.text('Жгут снова натянут, крыло на тележке. Можно пускать.') }
      else startCatapult(false)
      env.api.refresh()
    }
    else if (cid === 'sapsan_para') { sapsanParaOn = !!val; sapsanParaT = 0; para.root.visible = sapsanParaOn; env.api.sfx('whoosh'); env.api.refresh() }
    else if (cid === 'adv_phase') { setAdvPhase(+val, true); env.api.refresh() }
    else if (cid === 'task_idx') { setTask(+val, true); env.api.refresh() }
    else if (cid === 'dict_idx') { setDict(+val, true); env.api.refresh() }
    else if (cid === 'photo') { takeFlightPhoto() }
    else if (cid === 'reset_flight') { resetFlight(); env.api.sfx('tap') }
  }

  // Пробел съедается для подшагов (катапульта, 8 преимуществ по 2, 4 задачи, 4 слова)
  function space(beatId) {
    if (beatId === 'ch3-catapult' && !catapultFired) { startCatapult(false); return true }
    if (beatId === 'ch3-adv' && advPhase < 3) { setAdvPhase(advPhase + 1, true); return true }
    if (beatId === 'ch3-tasks' && taskIdx < 3) { setTask(taskIdx + 1, true); return true }
    if (beatId === 'ch3-dict' && dictIdx < 3) { setDict(dictIdx + 1, true); return true }
    return false
  }

  function hint(beatId) {
    if (beatId === 'ch3-catapult') return catapultFired ? 'К топосъёмке' : 'Пуск с катапульты!'
    if (beatId === 'ch3-adv') return advPhase < 3 ? `Дальше · плюсы ${advPhase * 2 + 3}–${advPhase * 2 + 4}` : 'К задачам БПЛА'
    if (beatId === 'ch3-tasks') return taskIdx < 3 ? `Задача ${taskIdx + 2} из 4` : 'Задание KADEX-2016'
    if (beatId === 'ch3-dict') return dictIdx < 3 ? `Слово ${dictIdx + 2} из 4` : 'К § 2 · Пульт оператора'
    return undefined
  }

  function answer(beatId, i, ok) {
    if (beatId !== 'ch3-quiz') return
    quizReact = { mode: ok ? 'ok' : 'bad', age: 0 }
    if (ok) {
      env.api.log('МАРШРУТ КОЛОННЫ ПРОВЕРЕН')
    } else if (i === 2) {
      rig.go({ at: [0, 1.2, 0], az: 45, el: 14, d: 6.5, fov: 38, x: 0.14, y: 0.02 }, 0.9)
    }
  }

  return {
    scene, camera,
    exposure: 1.12,
    enter, update,
    orbit(dx, dy) { rig.orbit(dx, dy) },
    zoom(k) { rig.zoom(k) },
    quality(q) { land.quality(q) },
    dispose() {},
    labels, controls, control, space, hint, answer, plot,
    free: () => true,
    goalText: () => 'Сфотографируй *5 щитов-меток* с высоты: *W/S* — тангаж, *A/D* — крен, *Пробел* — снимок.',
    setFree(on) {
      if (on) { fl.active = true; resetFlight() }
      else { fl.active = false }
    },
    freeControls: () => [
      { type: 'button', id: 'photo', label: 'Снимок [Пробел]' },
      { type: 'button', id: 'reset_flight', label: 'Заново' }
    ],
    press(code) {
      if (fl.active && code === 'Space') takeFlightPhoto()
    }
  }
}
