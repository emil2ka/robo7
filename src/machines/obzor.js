// ТНПА «Обзор-600» (код obzor, рис. 7.3) и жёлто-чёрный кабель-трос makeTether(points).
// Авторская реконструкция по рис. 7.3 учебника и типовым признакам класса осмотровых ТНПА (габариты ~1 м условно).
// Оси: Y вверх, +Z вперёд, центр плавучести в (0,0,0), метры.
// Узлы: боковые пластины с овальными вырезами и болтами, зелёный поплавок, прозрачный гермоцилиндр с платами,
// 4 движителя в насадках (nodes.thruster1..4), светильники, гидролокатор кругового обзора (nodes.sonar), камера, гермоввод.
import * as T from 'three'

const PI = Math.PI, TAU = PI * 2
const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z)
const C = hex => { const c = new T.Color(hex); return [c.r, c.g, c.b] }
const IDM = new T.Matrix4()
const _q = new T.Quaternion(), _e = new T.Euler(), _v = new T.Vector3(), _n = new T.Vector3(), _m3 = new T.Matrix3()
const M = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) =>
  new T.Matrix4().compose(V(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), V(sx, sy, sz))
const mul = (...ms) => ms.reduce((a, b) => new T.Matrix4().multiplyMatrices(a, b))
const onto = (pos, dir, s = 1, spin = 0) => new T.Matrix4().compose(
  pos,
  new T.Quaternion().setFromUnitVectors(V(0, 1, 0), dir.clone().normalize())
    .multiply(new T.Quaternion().setFromAxisAngle(V(0, 1, 0), spin)),
  V(s, s, s)
)
const AX = M(0, 0, 0, 0, 0, -PI / 2)
const AZ = M(0, 0, 0, PI / 2)
function rng(seed) { return () => ((seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296) }

// ---------- геометрия ----------
function geo(pos, edge, zone, nor) {
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  if (edge) g.setAttribute('aEdge', new T.Float32BufferAttribute(edge, 1))
  if (zone) g.setAttribute('aZone', new T.Float32BufferAttribute(zone, 1))
  if (nor) g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3))
  else g.computeVertexNormals()
  return g
}

function inset(Q, d) {
  const n = Q.length, L = []
  for (let i = 0; i < n; i++) {
    const a = Q[i], b = Q[(i + 1) % n]
    let dz = b[0] - a[0], dy = b[1] - a[1]
    const l = Math.hypot(dz, dy) || 1
    dz /= l; dy /= l
    L.push([a[0] - dy * d, a[1] + dz * d, dz, dy])
  }
  return Q.map((_, i) => {
    const A = L[(i + n - 1) % n], B = L[i], den = A[2] * B[3] - A[3] * B[2]
    if (Math.abs(den) < 1e-6) return [B[0], B[1]]
    const t = ((B[0] - A[0]) * B[3] - (B[1] - A[1]) * B[2]) / den
    return [A[0] + A[2] * t, A[1] + A[3] * t]
  })
}

function prism(pts, w, c = 0) {
  let P = pts.map(p => [p[0], p[1]]), A = 0
  for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; A += a[0] * b[1] - b[0] * a[1] }
  if (A < 0) P.reverse()
  c = Math.min(c, w * .4)
  let Q = P, F = P.map(() => 0)
  if (c > 0) {
    Q = []; F = []; const n = P.length
    for (let i = 0; i < n; i++) {
      const a = P[(i + n - 1) % n], b = P[i], d = P[(i + 1) % n]
      const l1 = Math.hypot(a[0] - b[0], a[1] - b[1]), l2 = Math.hypot(d[0] - b[0], d[1] - b[1])
      const k1 = Math.min(c, l1 * .4) / (l1 || 1), k2 = Math.min(c, l2 * .4) / (l2 || 1)
      Q.push([b[0] + (a[0] - b[0]) * k1, b[1] + (a[1] - b[1]) * k1]); F.push(1)
      Q.push([b[0] + (d[0] - b[0]) * k2, b[1] + (d[1] - b[1]) * k2]); F.push(0)
    }
  }
  const I = c > 0 ? inset(Q, c * .8) : Q, xo = w / 2, xi = c > 0 ? w / 2 - c : w / 2
  const pos = [], ed = [], pt = (x, q) => [x, q[1], q[0]]
  const tri = (a, b, d, h, e) => {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2]
    const vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2]
    const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx
    if (cx * cx + cy * cy + cz * cz < 1e-18) return
    if (cx * h[0] + cy * h[1] + cz * h[2] < 0) { const t = b; b = d; d = t }
    pos.push(...a, ...b, ...d); ed.push(e, e, e)
  }
  const quad = (a, b, c2, d, h, e) => { tri(a, b, c2, h, e); tri(a, c2, d, h, e) }
  for (const s of [1, -1]) for (let i = 1; i < I.length - 1; i++) tri(pt(s * xo, I[0]), pt(s * xo, I[i]), pt(s * xo, I[i + 1]), [s, 0, 0], 0)
  for (let i = 0; i < Q.length; i++) {
    const j = (i + 1) % Q.length, a = Q[i], b = Q[j], dz = b[0] - a[0], dy = b[1] - a[1]
    quad(pt(-xi, a), pt(xi, a), pt(xi, b), pt(-xi, b), [0, -dz, dy], F[i])
    if (c > 0) for (const s of [1, -1]) quad(pt(s * xi, a), pt(s * xi, b), pt(s * xo, I[j]), pt(s * xo, I[i]), [s * .05, -dz, dy], 1)
  }
  return geo(pos, ed)
}
const box = (w, h, d, c = 0) => prism([[-d / 2, -h / 2], [d / 2, -h / 2], [d / 2, h / 2], [-d / 2, h / 2]], w, c)

function lathe(prof, segs, flat = false, a0 = 0) {
  const pos = [], nor = [], ed = [], zo = []
  for (let i = 0; i < prof.length - 1; i++) {
    const [r1, y1, f1 = 0, z1 = 0] = prof[i], [r2, y2, f2 = 0] = prof[i + 1], e1 = Math.min(f1, f2), e2 = e1
    const dr = r2 - r1, dy = y2 - y1, l = Math.hypot(dr, dy); if (l < 1e-9) continue
    const nr = dy / l, ny = -dr / l
    const P = (r, y, t) => [r * Math.cos(t), y, r * Math.sin(t)], N = t => [nr * Math.cos(t), ny, nr * Math.sin(t)]
    for (let j = 0; j < segs; j++) {
      const t1 = a0 + j / segs * TAU, t2 = a0 + (j + 1) / segs * TAU, tm = (t1 + t2) / 2, h = N(tm)
      const n1 = flat ? h : N(t1), n2 = flat ? h : N(t2)
      const vs = [[P(r1, y1, t1), n1, e1], [P(r1, y1, t2), n2, e1], [P(r2, y2, t2), n2, e2], [P(r2, y2, t1), n1, e2]]
      for (const [a, b, c] of [[0, 1, 2], [0, 2, 3]]) {
        let A = vs[a], B = vs[b], D = vs[c]
        const u = [B[0][0] - A[0][0], B[0][1] - A[0][1], B[0][2] - A[0][2]]
        const w = [D[0][0] - A[0][0], D[0][1] - A[0][1], D[0][2] - A[0][2]]
        const cr = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]
        const m2 = cr[0] * cr[0] + cr[1] * cr[1] + cr[2] * cr[2]; if (m2 < 1e-20) continue
        if (cr[0] * h[0] + cr[1] * h[1] + cr[2] * h[2] < 0) { const t = B; B = D; D = t }
        for (const q of [A, B, D]) { pos.push(...q[0]); nor.push(...q[1]); ed.push(q[2]); zo.push(z1) }
      }
    }
  }
  return geo(pos, ed, zo, nor)
}
const cyl = (r, h, segs = 14, ch = 0) => lathe(
  ch ? [[0, -h / 2], [r - ch, -h / 2, 1], [r, -h / 2 + ch, 1], [r, h / 2 - ch, 1], [r - ch, h / 2, 1], [0, h / 2]]
     : [[0, -h / 2], [r, -h / 2, 1], [r, h / 2, 1], [0, h / 2]],
  segs
)

function tube(points, r, radial = 8, seg = 0) {
  const curve = new T.CatmullRomCurve3(points.map(p => V(...p)), false, 'centripetal')
  const g = new T.TubeGeometry(curve, seg || Math.max(8, points.length * 6), r, radial, false).toNonIndexed()
  g.deleteAttribute('uv')
  return g
}

function ring(R, r, radial = 6, tubular = 16) {
  const g = new T.TorusGeometry(R, r, radial, tubular).toNonIndexed()
  g.deleteAttribute('uv')
  return g
}

function strutGeo(a, b, r, segs = 8) {
  const va = V(...a), vb = V(...b), diff = vb.clone().sub(va), len = diff.length()
  if (len < 1e-5) return cyl(r, 0.001, segs)
  const g = cyl(r, len, segs, Math.min(r * 0.25, len * 0.08))
  const q = new T.Quaternion().setFromUnitVectors(V(0, 1, 0), diff.normalize())
  g.applyMatrix4(new T.Matrix4().compose(va.clone().lerp(vb, 0.5), q, V(1, 1, 1)))
  return g
}

class Bucket {
  constructor() { this.P = []; this.N = []; this.C = []; this.E = []; this.R = [] }
  add(g, m = IDM, o = {}) {
    if (g.index) g = g.toNonIndexed()
    if (!g.attributes.normal) g.computeVertexNormals()
    const p = g.attributes.position, n = g.attributes.normal, e = g.attributes.aEdge, z = g.attributes.aZone
    _m3.getNormalMatrix(m); const flip = m.determinant() < 0, zones = o.zones || [o]
    for (let t = 0; t < p.count; t += 3) for (const i of flip ? [t, t + 2, t + 1] : [t, t + 1, t + 2]) {
      _v.fromBufferAttribute(p, i); const lx = _v.x, ly = _v.y, lz = _v.z
      _v.applyMatrix4(m); _n.fromBufferAttribute(n, i).applyMatrix3(_m3).normalize()
      const zi = z ? z.getX(i) : 0, Z = zones[Math.min(zi, zones.length - 1)]
      let col = Z.color || [1, 1, 1]
      if (o.fn) col = o.fn(col, _v, _n, [lx, ly, lz], zi)
      this.P.push(_v.x, _v.y, _v.z); this.N.push(_n.x, _n.y, _n.z); this.C.push(col[0], col[1], col[2])
      this.E.push(e ? e.getX(i) * (Z.edge ?? 1) : (o.edge ?? 0))
      const mr = Z.mr || [0, .5]; this.R.push(mr[0], mr[1], Z.foam || 0)
    }
    return this
  }
  build() {
    const g = new T.BufferGeometry(), F = (a, k) => new T.Float32BufferAttribute(a, k)
    g.setAttribute('position', F(this.P, 3)); g.setAttribute('normal', F(this.N, 3))
    g.setAttribute('color', F(this.C, 3)); g.setAttribute('aEdge', F(this.E, 1)); g.setAttribute('aMR', F(this.R, 3))
    g.computeBoundingBox(); g.computeBoundingSphere(); return g
  }
}

// ---------- материалы ----------
const Z = {
  floatGreen: { color: C(0x2d6a36), mr: [0.02, 0.56], foam: 1 }, // зелёный поплавок из синтактика (строго не бирюзовый!)
  floatDk:    { color: C(0x1f4c27), mr: [0.04, 0.64], foam: 1 },
  plate:      { color: C(0x282c31), mr: [0.12, 0.54] },          // боковые пластины (полиэтилен HDPE / анодированный каркас)
  alu:        { color: C(0xa2a8ae), mr: [0.86, 0.28] },          // нержавеющая сталь / фрезерованный алюминий
  aluDk:      { color: C(0x4c5259), mr: [0.76, 0.38] },
  steelDk:    { color: C(0x25292e), mr: [0.82, 0.36] },
  nozzle:     { color: C(0x1f2328), mr: [0.10, 0.48] },          // насадки движителей
  propBlade:  { color: C(0x9a8f32), mr: [0.10, 0.42] },          // латунно-жёлтые винты движителей (хорошо читаются в воде)
  rubber:     { color: C(0x151618), mr: [0.02, 0.88], edge: 0 }, // уплотнители, демпферы, кабель-ввод
  yellow:     { color: C(0xc8a422), mr: [0.05, 0.52] },          // жёлтая оплётка кабель-троса
  pcb:        { color: C(0x1b4d2a), mr: [0.15, 0.44] },          // печатные платы внутри гермоцилиндра
  copper:     { color: C(0xb8893a), mr: [0.85, 0.32] },          // контакты/дроссели на платах
  chip:       { color: C(0x18191c), mr: [0.12, 0.40] },          // микросхемы на платах
  cap:        { color: C(0x3a4a66), mr: [0.55, 0.34] },          // электролитические конденсаторы
  reflector:  { color: C(0xd2d6da), mr: [0.92, 0.16] },          // отражатели светильников
  sonarDome:  { color: C(0x14171c), mr: [0.15, 0.28] },          // акустически прозрачный купол гидролокатора
  hole:       { color: C(0x07080a), mr: [0.00, 0.95], edge: 0 },
  glass:      { color: C(0x070b10) }
}

const NOISE = `
float ob_h(vec3 p){p=fract(p*.3183099+vec3(.71,.113,.419));p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float ob_n(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
 return mix(mix(mix(ob_h(i),ob_h(i+vec3(1.,0.,0.)),f.x),mix(ob_h(i+vec3(0.,1.,0.)),ob_h(i+vec3(1.,1.,0.)),f.x),f.y),
  mix(mix(ob_h(i+vec3(0.,0.,1.)),ob_h(i+vec3(1.,0.,1.)),f.x),mix(ob_h(i+vec3(0.,1.,1.)),ob_h(i+vec3(1.,1.,1.)),f.x),f.y),f.z);}
`

function rovMat() {
  const m = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.46, metalness: 0.1 })
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aMR;attribute float aEdge;varying vec3 ob_P,ob_N,ob_MR;varying float ob_E;\n')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nob_P=position;ob_N=normal;ob_MR=aMR;ob_E=aEdge;')
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 ob_P,ob_N,ob_MR;varying float ob_E;\n' + NOISE)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float n1 = ob_n(ob_P * 38.0);
        float n2 = ob_n(ob_P * 88.0 + 4.2);
        diffuseColor.rgb *= 0.92 + 0.14 * n1;
        // Лёгкие потёртости на рёбрах и микрозерно синтактика (без белёсых пятен)
        float wear = ob_E * smoothstep(0.50, 0.76, n2 * 0.65 + n1 * 0.35) * 0.30;
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.38 + vec3(0.025), wear);
        float pR = clamp(ob_MR.y + (n2 - 0.5) * 0.09 + ob_MR.z * 0.06 - wear * 0.06, 0.10, 0.96);
        float pM = ob_MR.x;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = pR;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = pM;')
  }
  m.customProgramCacheKey = () => 'obzor-rov-v2'
  return m
}

function acrylicMat() {
  return new T.MeshPhysicalMaterial({
    color: 0xe2ecee,
    roughness: 0.05,
    metalness: 0.04,
    transparent: true,
    opacity: 0.21,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    reflectivity: 0.9,
    depthWrite: false,
    side: T.FrontSide
  })
}

function opticsMat() {
  return new T.MeshPhysicalMaterial({
    vertexColors: true, roughness: 0.04, metalness: 0.12,
    iridescence: 0.6, iridescenceIOR: 1.45, iridescenceThicknessMinimum: 240, iridescenceThicknessMaximum: 380,
    clearcoat: 0.8, clearcoatRoughness: 0.03
  })
}

let BOLT = null
function bolts(B, m, pts, dir, s = 1, zone = Z.alu, rnd = Math.random) {
  const head = BOLT || (BOLT = lathe([[0, 0], [.0068, 0, 1], [.0068, .0042, 1], [.0052, .0054, 1], [0, .0054]], 6, true))
  const d = dir.clone().transformDirection(m)
  for (const p of pts) B.add(head, onto(V(...p).applyMatrix4(m), d, s, rnd() * 2), { zones: [zone] })
}

// ---------- узлы ТНПА «Обзор-600» ----------

// 1. Боковые пластины с ОВАЛЬНЫМИ вырезами и болтами + нижние лыжи и стяжки
function buildFrame(B, rnd) {
  // Профиль боковой пластины в плоскости (z, y): длина 0.92 м (от -0.46 до +0.46), высота 0.34 м (от -0.25 до +0.09)
  const sh = new T.Shape()
  sh.moveTo(-0.43, -0.24)
  sh.lineTo( 0.42, -0.24)
  sh.lineTo( 0.46, -0.18)
  sh.lineTo( 0.46,  0.04)
  sh.lineTo( 0.39,  0.09)
  sh.lineTo(-0.39,  0.09)
  sh.lineTo(-0.46,  0.03)
  sh.lineTo(-0.46, -0.18)
  sh.closePath()

  // Три крупных ОВАЛЬНЫХ выреза облегчения и протока воды в каждой боковой пластине!
  const addOvalHole = (cz, cy, rz, ry) => {
    const pts = []
    for (let i = 0; i < 20; i++) {
      const a = -i / 20 * TAU
      // Вытянутый стадион/овал
      const ca = Math.cos(a), sa = Math.sin(a)
      const z = cz + Math.sign(ca) * Math.pow(Math.abs(ca), 0.78) * rz
      const y = cy + Math.sign(sa) * Math.pow(Math.abs(sa), 0.85) * ry
      pts.push(new T.Vector2(z, y))
    }
    sh.holes.push(new T.Path(pts))
  }
  addOvalHole( 0.25, -0.075, 0.105, 0.085) // передний овал (виден купол камеры и передняя часть цилиндра)
  addOvalHole( 0.00, -0.075, 0.115, 0.092) // центральный овал (виден прозрачный гермоцилиндр с платами и лаговый движитель!)
  addOvalHole(-0.25, -0.075, 0.105, 0.085) // кормовой овал (подходы кабелей и задняя часть корпуса)

  const plateRaw = new T.ExtrudeGeometry(sh, {
    depth: 0.014, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.003, bevelSegments: 1, curveSegments: 8
  })
  plateRaw.translate(0, 0, -0.007)
  // Поворачиваем из XY (где X=z, Y=y) в плоскость ZY (нормаль вдоль X)
  plateRaw.rotateY(-PI / 2)
  plateRaw.deleteAttribute('uv')
  const nn = plateRaw.attributes.normal, ed = new Float32Array(nn.count)
  for (let i = 0; i < nn.count; i++) ed[i] = Math.abs(nn.getX(i)) > 0.95 ? 0 : 1
  plateRaw.setAttribute('aEdge', new T.BufferAttribute(ed, 1))

  const PX = 0.215 // полуширина между боковыми пластинами (общая ширина рамы ~0.46 м, с движителями ~0.64 м)
  for (const s of [-1, 1]) {
    B.add(plateRaw, M(s * PX, 0, 0), { zones: [Z.plate] })
    // Нижние защитные лыжи-бамперы с балластными грузами
    B.add(prism([[-0.45, -0.268], [0.45, -0.268], [0.48, -0.238], [0.44, -0.232], [-0.44, -0.232], [-0.48, -0.238]], 0.028, 0.004), M(s * PX, 0, 0), { zones: [Z.aluDk] })
    // Боковые отбойные рейлинги (нержавеющая труба)
    B.add(tube([[s * (PX + 0.014), 0.06, 0.42], [s * (PX + 0.036), 0.05, 0.36], [s * (PX + 0.036), 0.05, -0.36], [s * (PX + 0.014), 0.06, -0.42]], 0.0085, 8, 22), IDM, { zones: [Z.alu] })

    // БОЛТЫ по периметру каждой боковой пластины (16 нержавеющих шестигранных болтов на борт!)
    const bPts = []
    for (const z of [-0.40, -0.25, -0.125, 0.0, 0.125, 0.25, 0.40]) {
      bPts.push([s * (PX + 0.010),  0.062, z])
      bPts.push([s * (PX + 0.010), -0.212, z])
    }
    bPts.push([s * (PX + 0.010), -0.075,  0.425], [s * (PX + 0.010), -0.075, -0.425])
    bolts(B, IDM, bPts, V(s, 0, 0), 1.0, Z.alu, rnd)
  }

  // Поперечные силовые стяжки-трубы из нержавейки, соединяющие левую и правую пластины
  for (const [y, z] of [
    [ 0.062,  0.40], [ 0.062, -0.40],
    [-0.212,  0.40], [-0.212,  0.14], [-0.212, -0.14], [-0.212, -0.40]
  ]) {
    B.add(cyl(0.012, PX * 2 + 0.014, 12, 0.002), mul(M(0, y, z), AX), { zones: [Z.alu] })
  }
  // Нижний перфорированный балластный поддон (регулировка дифферента и плавучести)
  B.add(box(0.38, 0.016, 0.46, 0.004), M(0, -0.236, -0.04), { zones: [Z.steelDk] })
  for (const sx of [-0.14, 0.14]) for (const sz of [-0.16, 0.08]) {
    B.add(box(0.055, 0.024, 0.095, 0.004), M(sx, -0.216, sz), { zones: [Z.aluDk] }) // свинцовые балластные блоки
  }
  // Передний защитный бампер-дуга вокруг камеры и светильников
  B.add(tube([[-0.22, -0.19, 0.45], [-0.20, -0.19, 0.505], [0.20, -0.19, 0.505], [0.22, -0.19, 0.45]], 0.010, 8, 22), IDM, { zones: [Z.alu] })
  B.add(tube([[-0.22,  0.05, 0.43], [-0.20,  0.05, 0.495], [0.20,  0.05, 0.495], [0.22,  0.05, 0.43]], 0.009, 8, 22), IDM, { zones: [Z.alu] })
  for (const s of [-1, 1]) B.add(strutGeo([s * 0.20, -0.19, 0.505], [s * 0.20, 0.05, 0.495], 0.009, 8), IDM, { zones: [Z.alu] })

  // Хомуты-ложементы крепления прозрачного гермоцилиндра внутри рамы
  for (const z of [-0.16, 0.16]) {
    B.add(box(0.41, 0.022, 0.026, 0.004), M(0, -0.115, z), { zones: [Z.aluDk] })
    B.add(ring(0.096, 0.007, 6, 20), M(0, -0.015, z), { zones: [Z.steelDk] })
  }
}

// 2. Зелёный поплавок (цельный формованный синтактик с шахтой вертикального движителя и ручками переноски)
function buildFloat(B, rnd) {
  // Цельный профиль поплавка в виде ExtrudeGeometry с отверстием-шахтой в центре (никаких грубых стыков между блоками!)
  const fSh = new T.Shape()
  const W = 0.232, L = 0.445, rC = 0.045
  fSh.moveTo(-W + rC, -L); fSh.lineTo(W - rC, -L); fSh.quadraticCurveTo(W, -L, W, -L + rC)
  fSh.lineTo(W, L - rC); fSh.quadraticCurveTo(W, L, W - rC, L)
  fSh.lineTo(-W + rC, L); fSh.quadraticCurveTo(-W, L, -W, L - rC)
  fSh.lineTo(-W, -L + rC); fSh.quadraticCurveTo(-W, -L, -W + rC, -L)
  // Центральная круглая шахта для вертикального движителя (в (x=0, z=-0.02))
  const holePts = []
  for (let i = 0; i < 24; i++) {
    const a = -i / 24 * TAU
    holePts.push(new T.Vector2(Math.cos(a) * 0.100, -0.02 + Math.sin(a) * 0.100))
  }
  fSh.holes.push(new T.Path(holePts))
  const fGeo = new T.ExtrudeGeometry(fSh, {
    depth: 0.130, bevelEnabled: true, bevelThickness: 0.022, bevelSize: 0.020, bevelSegments: 2, curveSegments: 10
  })
  // Переводим из XY (X=x, Y=z, Z=высота) в XZ (Y вверх: y от +0.088 до +0.262)
  fGeo.rotateX(-PI / 2)
  // После rotateX(-PI/2): старый Y -> -Z, поэтому зеркалим Z нет — сдвигаем шахту (была Y=-0.02 -> Z=+0.02, компенсируем!)
  fGeo.rotateY(PI)
  fGeo.translate(0, 0.110, 0)
  fGeo.deleteAttribute('uv')
  const fN = fGeo.attributes.normal, fE = new Float32Array(fN.count)
  for (let i = 0; i < fN.count; i++) fE[i] = Math.abs(fN.getY(i)) > 0.92 ? 0 : 0.7
  fGeo.setAttribute('aEdge', new T.BufferAttribute(fE, 1))
  B.add(fGeo, IDM, { zones: [Z.floatGreen] })

  for (const s of [-1, 1]) {
    // Боковые отбойные молдинги и поручни переноски
    B.add(box(0.016, 0.032, 0.68, 0.005), M(s * 0.252, 0.165, 0), { zones: [Z.floatDk] })
    B.add(tube([[s * 0.228, 0.244, 0.16], [s * 0.258, 0.244, 0.14], [s * 0.258, 0.244, -0.14], [s * 0.228, 0.244, -0.16]], 0.008, 8, 16), IDM, { zones: [Z.alu] })
    // Крепёжные стальные ленты, притягивающие поплавок к раме
    for (const z of [-0.26, 0.24]) {
      B.add(box(0.012, 0.175, 0.022, 0.002), M(s * 0.250, 0.162, z), { zones: [Z.alu] })
      bolts(B, IDM, [[s * 0.256, 0.105, z]], V(s, 0, 0), 0.9, Z.alu, rnd)
    }
  }
  // Верхняя рым-скоба подъёма за борт судна + болты крепления на крыше поплавка
  B.add(box(0.11, 0.014, 0.075, 0.003), M(0, 0.264, -0.28), { zones: [Z.aluDk] })
  B.add(ring(0.032, 0.0085, 8, 16), M(0, 0.292, -0.28, 0, PI / 2), { zones: [Z.alu] })
  bolts(B, IDM, [[-0.04, 0.271, -0.305], [0.04, 0.271, -0.305], [-0.04, 0.271, -0.255], [0.04, 0.271, -0.255]], V(0, 1, 0), 0.85, Z.alu, rnd)
}

// 3. Прозрачный гермоцилиндр с печатными платами внутри + отдельный гермоввод для systems.comms
function buildCylinderInternals(B, G, O, rnd) {
  const CY = -0.015, LEN = 0.56 // z от -0.29 до +0.27
  for (const [z, dir] of [[-0.29, -1], [0.27, 1]]) {
    B.add(lathe([
      [0, -0.018], [0.096, -0.018, 1], [0.096, 0.014, 1], [0.084, 0.022, 1], [0.084, 0.034], [0, 0.034]
    ], 24), mul(M(0, CY, z), M(0, 0, 0, dir > 0 ? -PI / 2 : PI / 2)), { zones: [Z.aluDk] })
    B.add(ring(0.084, 0.0045, 6, 22), M(0, CY, z - dir * 0.022), { zones: [Z.rubber] })
    B.add(ring(0.084, 0.0045, 6, 22), M(0, CY, z - dir * 0.034), { zones: [Z.rubber] })
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * TAU
      bolts(B, IDM, [[Math.cos(a) * 0.088, CY + Math.sin(a) * 0.088, z + dir * 0.018]], V(0, 0, dir), 0.75, Z.alu, rnd)
    }
  }
  for (let i = 0; i < 4; i++) {
    const a = i / 4 * TAU + PI / 4
    B.add(cyl(0.004, LEN + 0.04, 8), mul(M(Math.cos(a) * 0.096, CY + Math.sin(a) * 0.096, -0.01), AZ), { zones: [Z.alu] })
  }

  // ВНУТРЕННЕЕ ШАССИ С ПЕЧАТНЫМИ ПЛАТАМИ (видимы сквозь прозрачный гермоцилиндр и овалы пластин!)
  for (const s of [-1, 1]) B.add(box(0.008, 0.095, 0.44, 0.0015), M(s * 0.068, CY, -0.01), { zones: [Z.alu] })
  const boardsY = [CY + 0.032, CY - 0.005, CY - 0.042]
  for (let b = 0; b < boardsY.length; b++) {
    const by = boardsY[b]
    B.add(box(0.128, 0.005, 0.42, 0.001), M(0, by, -0.01), { zones: [Z.pcb] })
    // Яркие медные контактные шины вдоль бортов плат (хорошо читаются сбоку через овалы!)
    for (const sx of [-0.056, 0.056]) B.add(box(0.008, 0.003, 0.36, 0.0005), M(sx, by + 0.004, -0.01), { zones: [Z.copper] })
    for (const zc of [-0.12, -0.02, 0.08]) {
      B.add(box(0.030, 0.008, 0.030, 0.001), M((b - 1) * 0.022, by + 0.0065, zc), { zones: [Z.chip] })
    }
    for (let k = 0; k < 4; k++) {
      B.add(cyl(0.0085, 0.020, 10, 0.0015), M(-0.044 + k * 0.028, by + 0.012, -0.08 + b * 0.06), { zones: [Z.cap] })
    }
    B.add(cyl(0.012, 0.015, 10, 0.002), M(0.038, by + 0.010, 0.02), { zones: [Z.copper] })
  }
  for (let i = 0; i < 6; i++) {
    B.add(box(0.003, 0.020, 0.12, 0.0005), M(-0.025 + i * 0.010, CY + 0.047, -0.06), { zones: [Z.alu] })
  }
  B.add(box(0.095, 0.068, 0.085, 0.004), M(0, CY - 0.005, -0.19), { zones: [Z.steelDk] })

  // ГЕРМОВВОД (отдельный бакет G для systems.comms!)
  const gM = mul(M(0, CY + 0.015, -0.31), M(0, 0, 0, -PI / 2))
  G.add(lathe([[0, 0], [0.026, 0, 1], [0.026, 0.022, 1], [0.019, 0.030, 1], [0.019, 0.052, 1], [0, 0.052]], 14), gM, { zones: [Z.alu] })
  G.add(lathe([[0, 0.052], [0.018, 0.052, 1], [0.015, 0.095], [0.011, 0.145, 1], [0, 0.145]], 12), gM, { zones: [Z.rubber] })
  G.add(tube([[0, CY + 0.015, -0.45], [0, CY + 0.010, -0.495]], 0.0085, 8, 6), IDM, { zones: [Z.yellow] })
  G.add(ring(0.022, 0.0055, 6, 14), M(0, CY + 0.055, -0.365, PI / 2), { zones: [Z.alu] })
  for (const sx of [-0.048, 0.048]) {
    G.add(cyl(0.010, 0.030, 10, 0.002), mul(M(sx, CY - 0.032, -0.318), AZ), { zones: [Z.steelDk] })
    G.add(tube([[sx, CY - 0.032, -0.33], [sx * 2.2, CY - 0.04, -0.36], [sx * 5.2, -0.06, -0.33]], 0.005, 6, 14), IDM, { zones: [Z.rubber] })
  }

  O.add(lathe([[0, 0.02], [0.040, 0.02], [0.062, 0.008], [0.074, -0.006]], 22), mul(M(0, CY, 0.295), AZ), { zones: [Z.glass] })
}

// 4. Насадки и роторы 4 движителей (nodes.thruster1..4)
function buildThrusterShroud(B, m, r = 0.068, len = 0.105) {
  // Гидродинамическая кольцевая насадка Корта (ось вдоль Y в локальной системе, поворачивается матрицей m!)
  const nozzleProf = [
    [r + 0.008, -len / 2, 1], [r + 0.012, -len * 0.25], [r + 0.011, len * 0.25], [r + 0.007, len / 2, 1],
    [r + 0.001, len / 2, 1],  [r - 0.002, len * 0.15],  [r, -len * 0.30],        [r + 0.003, -len / 2, 1],
    [r + 0.008, -len / 2, 1]
  ]
  B.add(lathe(nozzleProf, 22), m, { zones: [Z.nozzle] })
  // Центральный корпус электродвигателя внутри насадки + 3 статорных стойки
  B.add(lathe([[0, -len * 0.42], [0.020, -len * 0.42, 1], [0.022, -len * 0.34, 1], [0.022, len * 0.26, 1], [0.016, len * 0.38], [0, len * 0.42]], 14), m, { zones: [Z.aluDk] })
  for (let i = 0; i < 3; i++) {
    const a = i / 3 * TAU
    B.add(box(0.005, 0.014, r - 0.016, 0.001), mul(m, M(Math.sin(a) * (r * 0.5 + 0.008), -len * 0.26, Math.cos(a) * (r * 0.5 + 0.008), 0, a)), { zones: [Z.steelDk] })
  }
  // Защитная решётка (крестовина от водорослей/тросов)
  B.add(box(r * 2.02, 0.005, 0.005, 0.001), mul(m, M(0, len * 0.48, 0)), { zones: [Z.steelDk] })
  B.add(box(0.005, 0.005, r * 2.02, 0.001), mul(m, M(0, len * 0.48, 0)), { zones: [Z.steelDk] })
}

function buildThrusterProp(B, r = 0.060) {
  // 4-лопастный гребной винт в локальных координатах узла thrusterN (ось вращения локальный Y!)
  B.add(lathe([[0, -0.016], [0.015, -0.016, 1], [0.016, 0.006, 1], [0.009, 0.020], [0, 0.024]], 14), IDM, { zones: [Z.alu] })
  for (let i = 0; i < 4; i++) {
    const a = i / 4 * TAU
    const bm = mul(M(0, 0, 0, 0, a), M(0, 0, r * 0.54, 0, 0, 0.52))
    B.add(box(0.026, 0.004, r * 0.78, 0.0015), bm, { zones: [Z.propBlade] })
  }
}

// 5. Гидролокатор кругового обзора (защитная клеть + вращающийся излучатель nodes.sonar)
function buildSonarHousing(B, O) {
  B.add(lathe([[0, 0], [0.052, 0, 1], [0.052, 0.022, 1], [0.044, 0.028, 1], [0, 0.028]], 20), M(0, 0.260, 0.29), { zones: [Z.aluDk] })
  B.add(lathe([[0, 0], [0.048, 0, 1], [0.048, 0.010, 1], [0.040, 0.016, 1], [0, 0.016]], 20), M(0, 0.352, 0.29), { zones: [Z.aluDk] })
  for (let i = 0; i < 4; i++) {
    const a = i / 4 * TAU + PI / 4
    B.add(cyl(0.0045, 0.095, 8), M(Math.cos(a) * 0.048, 0.312, 0.29 + Math.sin(a) * 0.048), { zones: [Z.alu] })
  }
  O.add(cyl(0.036, 0.068, 22), M(0, 0.318, 0.29), { zones: [Z.sonarDome] })
}

function buildSonarRotor(B) {
  // Внутренний излучатель строго внутри радиуса 0.036 м + верхняя вращающаяся акустическая головка
  B.add(cyl(0.012, 0.054, 12, 0.002), M(0, 0, 0), { zones: [Z.alu] })
  B.add(box(0.022, 0.034, 0.030, 0.003), M(0, 0.002, 0.008), { zones: [Z.copper] })
  // Верхний вращающийся обтекатель-сканер (над крышкой сонара, чётко виден при вращении)
  B.add(cyl(0.016, 0.010, 14, 0.002), M(0, 0.055, 0), { zones: [Z.steelDk] })
  B.add(box(0.018, 0.010, 0.072, 0.0025), M(0, 0.062, 0.005), { zones: [Z.alu] })
  B.add(box(0.014, 0.011, 0.020, 0.002), M(0, 0.064, 0.032), { zones: [Z.yellow] })
}

// 6. Светильники (2 мощных подводных прожектора) и поворотная видеокамера (nodes.camera)
function buildLights(B, O, rnd) {
  for (const s of [-1, 1]) {
    const lx = s * 0.145, ly = 0.005, lz = 0.452
    B.add(box(0.048, 0.028, 0.028, 0.003), M(s * 0.188, ly + 0.022, lz - 0.025), { zones: [Z.aluDk] })
    const lm = mul(M(lx, ly, lz, 0.10, -s * 0.10), AZ)
    B.add(lathe([
      [0, -0.046], [0.028, -0.046, 1], [0.034, -0.038, 1], [0.034, -0.026, 1], [0.029, -0.024],
      [0.035, -0.016, 1], [0.035, -0.004, 1], [0.030, -0.002], [0.038, 0.010, 1], [0.038, 0.038, 1], [0.031, 0.040], [0, 0.040]
    ], 18), lm, { zones: [Z.steelDk] })
    B.add(lathe([[0, 0.026], [0.030, 0.036], [0.031, 0.038], [0, 0.030]], 16), lm, { zones: [Z.reflector] })
    // 4 нейтральных светодиода на отражателе (видны сквозь прозрачное стекло)
    for (let k = 0; k < 4; k++) {
      const a = k / 4 * TAU + PI / 4
      B.add(cyl(0.0045, 0.004, 8), mul(lm, M(Math.cos(a) * 0.011, 0.031, Math.sin(a) * 0.011)), { zones: [Z.yellow] })
    }
    O.add(cyl(0.031, 0.004, 18), mul(lm, M(0, 0.040, 0)), { zones: [Z.reflector] })
    B.add(ring(0.037, 0.0034, 6, 16), mul(M(lx, ly, lz, 0.10, -s * 0.10), M(0, 0, 0.044)), { zones: [Z.alu] })
    bolts(B, IDM, [[s * 0.212, ly + 0.022, lz - 0.025]], V(s, 0, 0), 0.85, Z.alu, rnd)
  }
}

function buildCameraTilt(B, O) {
  // Поворотная передняя подводная видеокамера в П-образном подвесе (пивот nodes.camera в (0, -0.015, 0.365))
  // Внутренняя герметичная камера-объектив с кольцом ИК/диодов за куполом
  B.add(lathe([[0, -0.036], [0.042, -0.036, 1], [0.044, -0.028, 1], [0.044, 0.022, 1], [0.036, 0.030, 1], [0, 0.030]], 20), AZ, { zones: [Z.steelDk] })
  B.add(lathe([[0, 0.026], [0.028, 0.026, 1], [0.028, 0.040, 1], [0.020, 0.044]], 18), AZ, { zones: [Z.aluDk] })
  B.add(cyl(0.020, 0.008, 16), mul(M(0, 0, 0.040), AZ), { zones: [Z.hole] })
  O.add(lathe([[0.020, 0.042], [0.012, 0.047], [0, 0.049]], 18), AZ, { zones: [Z.glass] })
  // Защитная вилка-кронштейн по бокам
  for (const s of [-1, 1]) B.add(cyl(0.008, 0.022, 10, 0.0015), mul(M(s * 0.048, 0, 0), AX), { zones: [Z.alu] })
}

// ---------- сборка ТНПА «Обзор-600» ----------
export function makeObzor(opts = {}) {
  const rnd = rng(73)
  const matRov = rovMat()
  const matAcrylic = acrylicMat()
  const matOpt = opticsMat()

  const root = new T.Group(); root.name = 'obzor'
  const frameG = new T.Group(); frameG.name = 'obzor__body'; root.add(frameG)
  const floatG = new T.Group(); floatG.name = 'obzor__float'; root.add(floatG)
  const cylG = new T.Group(); cylG.name = 'obzor__cylinder'; root.add(cylG)
  const shroudsG = new T.Group(); shroudsG.name = 'obzor__shrouds'; root.add(shroudsG)
  const lightsG = new T.Group(); lightsG.name = 'obzor__lights'; root.add(lightsG)
  const sonarBaseG = new T.Group(); sonarBaseG.name = 'obzor__sonar_housing'; root.add(sonarBaseG)
  const sonarG = new T.Group(); sonarG.name = 'obzor__sonar'; sonarG.position.set(0, 0.318, 0.29); sonarBaseG.add(sonarG)
  const camG = new T.Group(); camG.name = 'obzor__camera'; camG.position.set(0, -0.015, 0.375); cylG.add(camG)

  // 4 движителя в насадках:
  // thruster1, thruster2 — два кормовых маршевых (слева и справа, ось вдоль Z)
  // thruster3 — вертикальный погружения/всплытия (по центру в шахте поплавка, ось вдоль Y)
  // thruster4 — лаговый поперечный (в нижней части рамы, виден сквозь центральные овалы, ось вдоль X)
  const tSpecs = [
    { name: 'thruster1', pos: [ 0.298, -0.065, -0.320], rot: [PI / 2, 0, 0], r: 0.064, len: 0.105 },
    { name: 'thruster2', pos: [-0.298, -0.065, -0.320], rot: [PI / 2, 0, 0], r: 0.064, len: 0.105 },
    { name: 'thruster3', pos: [ 0.000,  0.180, -0.020], rot: [0, 0, 0],      r: 0.062, len: 0.100 },
    { name: 'thruster4', pos: [ 0.000, -0.152, -0.010], rot: [0, 0, PI / 2], r: 0.056, len: 0.095 }
  ]

  const meshes = []
  const mkMesh = (g, mat, parent, name, shadow = true) => {
    const m = new T.Mesh(g, mat)
    m.name = name; m.castShadow = shadow; m.receiveShadow = true
    parent.add(m); meshes.push(m); return m
  }

  const bFrame = new Bucket(); buildFrame(bFrame, rnd)
  const mFrame = mkMesh(bFrame.build(), matRov, frameG, 'obzor__frame_mesh')

  const bFloat = new Bucket(); buildFloat(bFloat, rnd)
  const mFloat = mkMesh(bFloat.build(), matRov, floatG, 'obzor__float_mesh')

  const bCyl = new Bucket(), bGland = new Bucket(), bCylOpt = new Bucket(); buildCylinderInternals(bCyl, bGland, bCylOpt, rnd)
  const mCyl = mkMesh(bCyl.build(), matRov, cylG, 'obzor__electronics_mesh')
  const mGland = mkMesh(bGland.build(), matRov, cylG, 'obzor__gland_mesh', false)
  const mCylOpt = mkMesh(bCylOpt.build(), matOpt, cylG, 'obzor__dome_optics', false)

  // Прозрачный акриловый цилиндр (обхватывает платы с зазором, отчётливо прозрачен)
  const acrylicGeo = new T.CylinderGeometry(0.090, 0.090, 0.525, 28, 1, true)
  acrylicGeo.rotateX(PI / 2)
  acrylicGeo.translate(0, -0.015, -0.010)
  const mAcrylic = mkMesh(acrylicGeo, matAcrylic, cylG, 'obzor__acrylic_tube', false)

  // Насадки всех 4 движителей сливаем в один меш, а вращающиеся винты thruster1..4 — отдельные узлы
  const bShrouds = new Bucket()
  // Кронштейны крепления маршевых движителей к боковым пластинам
  for (const s of [-1, 1]) {
    bShrouds.add(box(0.036, 0.036, 0.065, 0.004), M(s * 0.232, -0.065, -0.320), { zones: [Z.aluDk] })
  }
  const thrusters = {}
  const thrusterMeshes = []
  for (const sp of tSpecs) {
    const mShr = M(sp.pos[0], sp.pos[1], sp.pos[2], sp.rot[0], sp.rot[1], sp.rot[2])
    buildThrusterShroud(bShrouds, mShr, sp.r, sp.len)
    const mount = new T.Group(); mount.name = `obzor__${sp.name}_mount`
    mount.position.set(...sp.pos); mount.rotation.set(...sp.rot); shroudsG.add(mount)
    const rotor = new T.Group(); rotor.name = `obzor__${sp.name}`
    mount.add(rotor)
    const bProp = new Bucket(); buildThrusterProp(bProp, sp.r - 0.008)
    const mProp = mkMesh(bProp.build(), matRov, rotor, `obzor__${sp.name}_prop`, false)
    thrusters[sp.name] = rotor
    thrusterMeshes.push(mProp)
  }
  const mShrouds = mkMesh(bShrouds.build(), matRov, shroudsG, 'obzor__shrouds_mesh')

  const bLights = new Bucket(), bLightsOpt = new Bucket(); buildLights(bLights, bLightsOpt, rnd)
  const mLights = mkMesh(bLights.build(), matRov, lightsG, 'obzor__lights_mesh', false)
  const mLightsOpt = mkMesh(bLightsOpt.build(), matAcrylic, lightsG, 'obzor__lights_optics', false)

  const bSonarH = new Bucket(), bSonarO = new Bucket(); buildSonarHousing(bSonarH, bSonarO)
  const mSonarH = mkMesh(bSonarH.build(), matRov, sonarBaseG, 'obzor__sonar_cage_mesh', false)
  const mSonarO = mkMesh(bSonarO.build(), matOpt, sonarBaseG, 'obzor__sonar_dome', false)
  const bSonarR = new Bucket(); buildSonarRotor(bSonarR)
  const mSonarR = mkMesh(bSonarR.build(), matRov, sonarG, 'obzor__sonar_rotor', false)

  const bCam = new Bucket(), bCamOpt = new Bucket(); buildCameraTilt(bCam, bCamOpt)
  const mCam = mkMesh(bCam.build(), matRov, camG, 'obzor__camera_mesh', false)
  const mCamOpt = mkMesh(bCamOpt.build(), matOpt, camG, 'obzor__camera_optics', false)

  const cableStart = new T.Object3D(); cableStart.name = 'obzor__cable_start'; cableStart.position.set(0, 0.000, -0.495); cylG.add(cableStart)

  // Разнесённый вид по 6 крупным узлам
  const explodeParts = [
    [frameG,     [0.00, -0.04,  0.00]],
    [floatG,     [0.00,  0.28,  0.00]],
    [cylG,       [0.00,  0.00,  0.22]],
    [shroudsG,   [0.00, -0.06, -0.24]],
    [lightsG,    [0.00,  0.04,  0.26]],
    [sonarBaseG, [0.00,  0.38,  0.14]]
  ]
  const basePos = explodeParts.map(([g]) => g.position.clone())
  function explode(f = 0) {
    const k = Math.max(0, Math.min(1, f))
    for (let i = 0; i < explodeParts.length; i++) {
      const [g, d] = explodeParts[i], b = basePos[i]
      g.position.set(b.x + d[0] * k, b.y + d[1] * k, b.z + d[2] * k)
    }
  }

  // Чистая функция состояния: вращает 4 движителя и круговой гидролокатор
  function update(dist = 0, t = 0, o = {}) {
    const thrust = o.thrust ?? 1
    const yaw = o.yaw ?? 0
    const heave = o.heave ?? 0.35
    const sway = o.sway ?? 0.2
    const spin = t * 24 + dist * 10
    thrusters.thruster1.rotation.y = (spin * (thrust + yaw * 0.5)) % TAU
    thrusters.thruster2.rotation.y = -(spin * (thrust - yaw * 0.5)) % TAU
    thrusters.thruster3.rotation.y = (t * 16 * (0.4 + Math.abs(heave))) % TAU
    thrusters.thruster4.rotation.y = (t * 14 * (0.3 + Math.abs(sway))) % TAU
    // Круговой гидролокатор постоянно сканирует 360°
    sonarG.rotation.y = (t * 2.4 + dist * 1.5) % TAU
    camG.rotation.x = Math.max(-0.6, Math.min(0.6, o.camPitch ?? 0.12 * Math.sin(t * 0.7)))
  }
  update(0, 0)

  root.updateMatrixWorld(true)
  const bb = new T.Box3().setFromObject(root)
  const sz = bb.getSize(new T.Vector3())
  let tris = 0
  for (const m of meshes) {
    const idx = m.geometry.index
    tris += idx ? idx.count / 3 : m.geometry.attributes.position.count / 3
  }

  const nodes = {
    body: frameG, float: floatG, cylinder: cylG, camera: camG,
    sonar: sonarG, lights: lightsG, cableStart,
    thruster1: thrusters.thruster1, thruster2: thrusters.thruster2,
    thruster3: thrusters.thruster3, thruster4: thrusters.thruster4
  }

  const systems = {
    control:  [mCyl, mAcrylic],
    sensor:   [mCam, mCamOpt, mCylOpt, mSonarH, mSonarO, mSonarR, mLights, mLightsOpt],
    actuator: [mShrouds, ...thrusterMeshes],
    comms:    [mGland],
    body:     [mFrame, mFloat]
  }

  const labels = [
    { node: sonarG,              title: 'Гидролокатор',       text: 'круговой поиск в мутной воде', system: 'sensor',   kz: 'Гидролокатор',          en: 'Scanning sonar' },
    { node: camG,                title: 'Подводная камера',   text: 'видеосигнал на пост оператора', system: 'sensor',   kz: 'Су асты камерасы',      en: 'Underwater camera' },
    { node: cylG,                title: 'Гермоцилиндр',       text: 'электроника и платы под давлением', system: 'control', kz: 'Герметикалық цилиндр', en: 'Pressure housing' },
    { node: thrusters.thruster1, title: 'Движители в насадках', text: '4 винта: ход, глубина, лаг', system: 'actuator', kz: 'Қозғалтқыш винттер',    en: 'Shrouded thrusters' },
    { node: floatG,              title: 'Поплавок плавучести', text: 'нейтральная плавучесть ТНПА', system: 'body',     kz: 'Қалқыма блогы',         en: 'Buoyancy float' },
    { node: cableStart,          title: 'Гермоввод кабеля',   text: 'питание и связь по кабель-тросу', system: 'comms', kz: 'Кабель гермовводы',     en: 'Tether penetrator' }
  ]

  return {
    root, update, nodes, labels, explode, systems,
    size: [+sz.x.toFixed(3), +sz.y.toFixed(3), +sz.z.toFixed(3)],
    tris: Math.round(tris),
    draws: meshes.length,
    source: 'рис. 7.3 + типично для класса осмотровых ТНПА (габариты ~1 м условно; кабель-трос жёлто-чёрный)'
  }
}

// ============================================================================
// ЖЁЛТО-ЧЁРНЫЙ КАБЕЛЬ-ТРОС (makeTether)
// ============================================================================
let _TETHER_TEX = null
function getTetherTexture() {
  if (_TETHER_TEX) return _TETHER_TEX
  const W = 256, H = 64
  const data = new Uint8Array(W * H * 4)
  // Спиральная жёлто-чёрная оплётка (строго жёлтый #d4b024 и чёрный #181a1d, без оранжевого!)
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const u = x / W, v = y / H
      const stripe = ((u * 8 + v * 2) % 1 + 1) % 1
      const isYellow = stripe < 0.62
      // Лёгкая фактура плетёной оболочки
      const weave = 0.90 + 0.14 * Math.sin(x * 0.8) * Math.cos(y * 0.8)
      const r = Math.min(255, Math.round((isYellow ? 214 : 26) * weave))
      const g = Math.min(255, Math.round((isYellow ? 178 : 28) * weave))
      const b = Math.min(255, Math.round((isYellow ? 34 : 32) * weave))
      const i = (y * W + x) * 4
      data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = 255
    }
  }
  const tex = new T.DataTexture(data, W, H, T.RGBAFormat)
  tex.colorSpace = T.SRGBColorSpace
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.needsUpdate = true
  _TETHER_TEX = tex
  return tex
}

export function makeTether(points) {
  const pts = (Array.isArray(points) && points.length >= 2)
    ? points.map(p => (p instanceof T.Vector3 ? p.clone() : V(p[0], p[1], p[2])))
    : [V(0, 0, 0), V(0.18, -0.08, -0.65), V(-0.14, 0.06, -1.45), V(0.12, 0.28, -2.35)]

  const curve = new T.CatmullRomCurve3(pts, false, 'centripetal')
  const len = curve.getLength()
  const segs = Math.max(24, Math.min(180, Math.round(len * 28)))
  const radius = 0.0095

  const tex = getTetherTexture().clone()
  tex.repeat.set(Math.max(2, len * 3.2), 1)
  tex.needsUpdate = true

  const matCable = new T.MeshStandardMaterial({
    map: tex,
    roughness: 0.58,
    metalness: 0.04
  })
  const matBoot = new T.MeshStandardMaterial({
    color: 0x24282d,
    roughness: 0.45,
    metalness: 0.65
  })

  const group = new T.Group()
  group.name = 'obzor__tether'

  const tubeGeo = new T.TubeGeometry(curve, segs, radius, 10, false)
  const cableMesh = new T.Mesh(tubeGeo, matCable)
  cableMesh.name = 'obzor__tether_cable'
  cableMesh.castShadow = true
  cableMesh.receiveShadow = true
  group.add(cableMesh)

  // Концевые герметичные разъёмы на обоих концах кабель-троса
  const bBoots = new Bucket()
  for (const tEnd of [0, 1]) {
    const p = curve.getPoint(tEnd), dir = curve.getTangent(tEnd)
    bBoots.add(cyl(radius * 1.45, 0.048, 12, 0.002), onto(p, dir), { zones: [Z.aluDk] })
  }
  const bootsMesh = new T.Mesh(bBoots.build(), matBoot)
  bootsMesh.name = 'obzor__tether_boots'
  group.add(bootsMesh)

  group.updateMatrixWorld(true)
  const bb = new T.Box3().setFromObject(group)
  const sz = bb.getSize(new T.Vector3())
  group.userData = {
    length: +len.toFixed(3),
    size: [+sz.x.toFixed(3), +sz.y.toFixed(3), +sz.z.toFixed(3)],
    source: 'рис. 7.3 + жёлто-чёрный кабель-трос (типично для класса ТНПА)'
  }
  return group
}
