// БПЛА-разведчик (uav77), подвижный пункт управления на шасси грузовика (gcs) и рабочее место оператора (console) — рис. 7.7.
// Авторская реконструкция по рис. 7.7 учебника и типовым комплексам БПЛА, не заводской чертёж.
// Оси: Y вверх, +Z вперёд, метры.
// - makeUav77: самолётный разведчик, размах ~4,0 м, двухбалочная схема, толкающий винт, шар камеры снизу, центр масс в 0.
// - makeGcs: кунг на шасси грузовика 6×6 (касание земли Y=0), мачта с направленной антенной nodes.dish.
// - makeConsole: рабочее место оператора под рост 1,75 м (пол Y=0), 2 монитора nodes.screenL / nodes.screenR с UV 0..1 под CanvasTexture, джойстик nodes.stick, клавиатура, кресло.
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

// ---------- геометрические примитивы ----------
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
const cyl = (r, h, segs = 12, ch = 0) => lathe(
  ch ? [[0, -h / 2], [r - ch, -h / 2, 1], [r, -h / 2 + ch, 1], [r, h / 2 - ch, 1], [r - ch, h / 2, 1], [0, h / 2]]
     : [[0, -h / 2], [r, -h / 2, 1], [r, h / 2, 1], [0, h / 2]],
  segs
)

function tube(points, r, radial = 7, seg = 0) {
  const curve = new T.CatmullRomCurve3(points.map(p => V(...p)), false, 'centripetal')
  const g = new T.TubeGeometry(curve, seg || Math.max(8, points.length * 6), r, radial, false).toNonIndexed()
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

function smoothLoftNormals(g, cosThresh = 0.52) {
  const p = g.attributes.position, n = p.count
  const fn = new Float32Array(n * 3), map = new Map()
  const key = (x, y, z) => `${Math.round(x * 1500)},${Math.round(y * 1500)},${Math.round(z * 1500)}`
  for (let i = 0; i < n; i += 3) {
    const ax = p.getX(i), ay = p.getY(i), az = p.getZ(i)
    const bx = p.getX(i + 1), by = p.getY(i + 1), bz = p.getZ(i + 1)
    const cx = p.getX(i + 2), cy = p.getY(i + 2), cz = p.getZ(i + 2)
    const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
    const l = Math.hypot(nx, ny, nz) || 1
    nx /= l; ny /= l; nz /= l
    for (let k = 0; k < 3; k++) {
      const idx = i + k
      fn[idx * 3] = nx; fn[idx * 3 + 1] = ny; fn[idx * 3 + 2] = nz
      const ky = key(p.getX(idx), p.getY(idx), p.getZ(idx))
      let arr = map.get(ky); if (!arr) { arr = []; map.set(ky, arr) }
      arr.push(idx)
    }
  }
  const out = new Float32Array(n * 3)
  for (const arr of map.values()) {
    for (const idx of arr) {
      const nx0 = fn[idx * 3], ny0 = fn[idx * 3 + 1], nz0 = fn[idx * 3 + 2]
      let sx = 0, sy = 0, sz = 0
      for (const j of arr) {
        const nx1 = fn[j * 3], ny1 = fn[j * 3 + 1], nz1 = fn[j * 3 + 2]
        if (nx0 * nx1 + ny0 * ny1 + nz0 * nz1 >= cosThresh) { sx += nx1; sy += ny1; sz += nz1 }
      }
      const l = Math.hypot(sx, sy, sz) || 1
      out[idx * 3] = sx / l; out[idx * 3 + 1] = sy / l; out[idx * 3 + 2] = sz / l
    }
  }
  g.setAttribute('normal', new T.Float32BufferAttribute(out, 3))
  return g
}

function loft(rings, cap0 = true, cap1 = true) {
  const nR = rings.length, nP = rings[0].length
  const centroid = ring => {
    const c = [0, 0, 0]
    for (const p of ring) { c[0] += p[0]; c[1] += p[1]; c[2] += p[2] }
    return [c[0] / nP, c[1] / nP, c[2] / nP]
  }
  let orientSum = 0
  for (let i = 0; i < nR - 1; i++) {
    const r0 = rings[i], r1 = rings[i + 1], c0 = centroid(r0), c1 = centroid(r1)
    const cm = [(c0[0] + c1[0]) * 0.5, (c0[1] + c1[1]) * 0.5, (c0[2] + c1[2]) * 0.5]
    for (let j = 0; j < nP; j++) {
      const jn = (j + 1) % nP
      const a = r0[j], b = r1[j], c = r1[jn]
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2]
      const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2]
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
      orientSum += nx * ((a[0] + b[0] + c[0]) / 3 - cm[0]) + ny * ((a[1] + b[1] + c[1]) / 3 - cm[1]) + nz * ((a[2] + b[2] + c[2]) / 3 - cm[2])
    }
  }
  const flipWinding = orientSum < 0
  const pos = [], ed = []
  const pushTri = (a, b, c, e) => {
    if (flipWinding) { const t = b; b = c; c = t }
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2]
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2]
    const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx
    if (cx * cx + cy * cy + cz * cz < 1e-18) return
    pos.push(...a, ...b, ...c); ed.push(e, e, e)
  }
  for (let i = 0; i < nR - 1; i++) {
    const r0 = rings[i], r1 = rings[i + 1]
    for (let j = 0; j < nP; j++) {
      const jn = (j + 1) % nP
      pushTri(r0[j], r1[j], r1[jn], 0)
      pushTri(r0[j], r1[jn], r0[jn], 0)
    }
  }
  const cap = (ring, outDir) => {
    const c = centroid(ring)
    for (let j = 0; j < nP; j++) {
      const jn = (j + 1) % nP
      let a = c, b = ring[j], d = ring[jn]
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2]
      const vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2]
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
      if (nx * nx + ny * ny + nz * nz < 1e-18) continue
      if (nx * outDir[0] + ny * outDir[1] + nz * outDir[2] < 0) { const t = b; b = d; d = t }
      pos.push(...a, ...b, ...d); ed.push(0, 0, 0)
    }
  }
  const c0 = centroid(rings[0]), c1 = centroid(rings[1])
  const cN = centroid(rings[nR - 1]), cNm = centroid(rings[nR - 2])
  if (cap0) cap(rings[0], [c0[0] - c1[0], c0[1] - c1[1], c0[2] - c1[2]])
  if (cap1) cap(rings[nR - 1], [cN[0] - cNm[0], cN[1] - cNm[1], cN[2] - cNm[2]])
  return smoothLoftNormals(geo(pos, ed))
}

function airfoil2D(nHalf = 13, thick = 0.13, camber = 0.022, cutAft = 0) {
  const xEnd = 1 - cutAft
  const upper = [], lower = []
  for (let i = 0; i <= nHalf; i++) {
    const u = 0.5 * (1 - Math.cos(PI * i / nHalf)) * xEnd
    const yt = 5 * thick * (0.2969 * Math.sqrt(Math.max(0, u)) - 0.1260 * u - 0.3516 * u * u + 0.2843 * u * u * u - 0.1015 * u * u * u * u)
    const p = 0.4
    const yc = u < p ? (camber / (p * p)) * (2 * p * u - u * u) : (camber / ((1 - p) * (1 - p))) * ((1 - 2 * p) + 2 * p * u - u * u)
    const z = 0.5 - u
    upper.push([z, yc + yt]); lower.push([z, yc - yt])
  }
  const pts = []
  for (let i = nHalf; i >= 0; i--) pts.push(upper[i])
  for (let i = 1; i <= nHalf; i++) pts.push(lower[i])
  return pts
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
      const mr = Z.mr || [0, .5]; this.R.push(mr[0], mr[1], Z.camo || 0)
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
  // БПЛА-разведчик (приглушённый тактический серый)
  uavBody:  { color: C(0x8f97a0), mr: [0.06, 0.44] },
  uavWing:  { color: C(0x9ea6ae), mr: [0.05, 0.42] },
  uavDk:    { color: C(0x545c64), mr: [0.10, 0.52] },
  carbon:   { color: C(0x1f2226), mr: [0.20, 0.36] },
  // Кунг и шасси (армейский степной оливковый)
  olive:    { color: C(0x475138), mr: [0.06, 0.64], camo: 1 },
  oliveDk:  { color: C(0x363e2c), mr: [0.08, 0.66] },
  dish:     { color: C(0xadb2aa), mr: [0.14, 0.42] },
  // Металлы, резина, оптика
  alu:      { color: C(0x9ea4aa), mr: [0.84, 0.30] },
  steelDk:  { color: C(0x272a2f), mr: [0.80, 0.40] },
  chassis:  { color: C(0x1e2022), mr: [0.65, 0.52] },
  rubber:   { color: C(0x191a1b), mr: [0.02, 0.88], edge: 0 },
  lamp:     { color: C(0xc8ccd0), mr: [0.20, 0.14] },
  redLamp:  { color: C(0x6e1818), mr: [0.10, 0.25] },
  hole:     { color: C(0x08090b), mr: [0.00, 0.95], edge: 0 },
  glass:    { color: C(0x070a0f) },
  ir:       { color: C(0x1b1420) },
  // Консоль оператора (графитовый металл, пластик, тёмная ткань)
  desk:     { color: C(0x2a2e33), mr: [0.35, 0.54] },
  deskTop:  { color: C(0x373c42), mr: [0.15, 0.62] },
  rack:     { color: C(0x1d2024), mr: [0.45, 0.48] },
  bezel:    { color: C(0x22262b), mr: [0.22, 0.52] },
  keycap:   { color: C(0x191b1f), mr: [0.08, 0.60] },
  keyLt:    { color: C(0x52575e), mr: [0.08, 0.58] },
  ledOk:    { color: C(0x54a864), mr: [0.05, 0.30] },
  fabric:   { color: C(0x24272c), mr: [0.02, 0.86] }
}

const NOISE = `
float gc_h(vec3 p){p=fract(p*.3183099+vec3(.71,.113,.419));p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float gc_n(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
 return mix(mix(mix(gc_h(i),gc_h(i+vec3(1.,0.,0.)),f.x),mix(gc_h(i+vec3(0.,1.,0.)),gc_h(i+vec3(1.,1.,0.)),f.x),f.y),
  mix(mix(gc_h(i+vec3(0.,0.,1.)),gc_h(i+vec3(1.,0.,1.)),f.x),mix(gc_h(i+vec3(0.,1.,1.)),gc_h(i+vec3(1.,1.,1.)),f.x),f.y),f.z);}
`

function makePbrMat(key, opts = {}) {
  const { wear = 0.25, dust = 0.0, dirt = 0.0, dirtH = 0.65, camo = 0.0 } = opts
  const m = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.1 })
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aMR;attribute float aEdge;varying vec3 gc_P,gc_N,gc_MR;varying float gc_E;\n')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ngc_P=position;gc_N=normal;gc_MR=aMR;gc_E=aEdge;')
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 gc_P,gc_N,gc_MR;varying float gc_E;\n' + NOISE)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float n1 = gc_n(gc_P * 8.0);
        float n2 = gc_n(gc_P * 32.0 + 3.7);
        // Опциональный мягкий степной камуфляж на кунге/грузовике
        if (${camo.toFixed(2)} > 0.01 && gc_MR.z > 0.5) {
          float c1 = gc_n(gc_P * 0.9 + 1.2) * 0.65 + gc_n(gc_P * 2.2) * 0.35;
          float c2 = gc_n(gc_P * 0.75 + 8.4);
          vec3 cam = mix(vec3(0.064, 0.078, 0.044), vec3(0.115, 0.104, 0.068), smoothstep(0.46, 0.58, c1));
          cam = mix(cam, vec3(0.032, 0.038, 0.025), smoothstep(0.58, 0.70, c2));
          diffuseColor.rgb = mix(diffuseColor.rgb, cam, ${camo.toFixed(2)});
        }
        diffuseColor.rgb *= 0.92 + 0.14 * n1;
        float w = gc_E * smoothstep(0.48, 0.74, n2 * 0.65 + n1 * 0.35) * ${wear.toFixed(2)};
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(diffuseColor.rgb * 1.4 + 0.02, vec3(0.32, 0.31, 0.29), 0.40), w);
        float dTop = smoothstep(0.35, 0.95, gc_N.y) * smoothstep(0.38, 0.82, gc_n(gc_P * 3.5 + 2.1)) * ${dust.toFixed(2)};
        float low = (1.0 - smoothstep(0.08, ${dirtH.toFixed(2)}, gc_P.y + (n1 - 0.5) * 0.18)) * ${dirt.toFixed(2)};
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.22, 0.19, 0.14), dTop);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.07, 0.056, 0.038), low * 0.85);
        float pR = clamp(gc_MR.y + (n2 - 0.5) * 0.10 + dTop * 0.35 + low * 0.35 - w * 0.08, 0.10, 0.96);
        float pM = gc_MR.x * (1.0 - clamp(dTop + low, 0.0, 0.85));`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = pR;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = pM;')
  }
  m.customProgramCacheKey = () => key
  return m
}

function opticsMat() {
  return new T.MeshPhysicalMaterial({
    vertexColors: true, roughness: 0.05, metalness: 0.15,
    iridescence: 0.55, iridescenceIOR: 1.44, iridescenceThicknessMinimum: 240, iridescenceThicknessMaximum: 380,
    clearcoat: 0.75, clearcoatRoughness: 0.04
  })
}

let BOLT = null
function bolts(B, m, pts, dir, s = 1, zone = Z.steelDk, rnd = Math.random) {
  const head = BOLT || (BOLT = lathe([[0, 0], [.008, 0, 1], [.008, .005, 1], [.006, .0065, 1], [0, .0065]], 6, true))
  const d = dir.clone().transformDirection(m)
  for (const p of pts) B.add(head, onto(V(...p).applyMatrix4(m), d, s, rnd() * 2), { zones: [zone] })
}

// ============================================================================
// 1. БПЛА-РАЗВЕДЧИК РИС. 7.7 (makeUav77, размах ~4,0 м, шар камеры снизу)
// ============================================================================
export function makeUav77(opts = {}) {
  const rnd = rng(77)
  const matBody = makePbrMat('uav77-body-v1', { wear: 0.22, dust: 0.0, dirt: 0.0 })
  const matOpt = opticsMat()

  const root = new T.Group(); root.name = 'uav77'
  const fuseG = new T.Group(); fuseG.name = 'uav77__body'; root.add(fuseG)
  const wingLG = new T.Group(); wingLG.name = 'uav77__wing_L'; root.add(wingLG)
  const wingRG = new T.Group(); wingRG.name = 'uav77__wing_R'; root.add(wingRG)
  const tailG = new T.Group(); tailG.name = 'uav77__tail'; root.add(tailG)
  const motorG = new T.Group(); motorG.name = 'uav77__motor'; root.add(motorG)
  const propG = new T.Group(); propG.name = 'uav77__prop'; propG.position.set(0, 0.03, -0.52); motorG.add(propG)
  const camG = new T.Group(); camG.name = 'uav77__camera'; camG.position.set(0, -0.145, 0.50); root.add(camG)
  const gearG = new T.Group(); gearG.name = 'uav77__gear'; root.add(gearG)
  const commsG = new T.Group(); commsG.name = 'uav77__comms'; root.add(commsG)

  // Подвижные рулевые поверхности (пивоты точно по осям петель)
  const ailLG = new T.Group(); ailLG.name = 'uav77__aileron_L'; ailLG.position.set( 1.38, 0.155, -0.105); wingLG.add(ailLG)
  const ailRG = new T.Group(); ailRG.name = 'uav77__aileron_R'; ailRG.position.set(-1.38, 0.155, -0.105); wingRG.add(ailRG)
  const elvG = new T.Group(); elvG.name = 'uav77__elevator'; elvG.position.set(0, 0.455, -1.425); tailG.add(elvG)
  const rudLG = new T.Group(); rudLG.name = 'uav77__rudder_L'; rudLG.position.set( 0.56, 0.255, -1.425); tailG.add(rudLG)
  const rudRG = new T.Group(); rudRG.name = 'uav77__rudder_R'; rudRG.position.set(-0.56, 0.255, -1.425); tailG.add(rudRG)

  // 1) Обтекаемый центральный фюзеляж-гондола (от z = +1.14 до -0.38)
  const bFuse = new Bucket()
  const fStations = [
    [ 1.14, 0.010, -0.02, -0.04],
    [ 1.09, 0.055,  0.03, -0.08],
    [ 0.98, 0.110,  0.09, -0.12],
    [ 0.80, 0.150,  0.15, -0.14],
    [ 0.52, 0.165,  0.18, -0.15],
    [ 0.18, 0.168,  0.19, -0.15],
    [-0.12, 0.152,  0.17, -0.13],
    [-0.30, 0.115,  0.13, -0.08],
    [-0.40, 0.072,  0.09, -0.03]
  ]
  const N = 22
  const fRings = fStations.map(([z, rx, yt, yb]) => {
    const yc = (yt + yb) * 0.5, ry = (yt - yb) * 0.5, arr = []
    for (let i = 0; i < N; i++) {
      const a = i / N * TAU, ca = Math.cos(a), sa = Math.sin(a)
      arr.push([rx * ca, yc + ry * sa, z])
    }
    return arr
  })
  const fFn = (col, v) => {
    if (v.z > 0.96) return Z.uavDk.color
    if (Math.abs(v.z - 0.96) < 0.005 || Math.abs(v.z - 0.35) < 0.004) return [col[0] * 0.70, col[1] * 0.70, col[2] * 0.70]
    return col
  }
  bFuse.add(loft(fRings, true, true), IDM, { zones: [Z.uavBody], fn: fFn })
  // Верхний горб-обтекатель спутниковой/радио аппаратуры (характерен для разведчиков)
  bFuse.add(prism([[0.22, 0.15], [0.84, 0.12], [0.74, 0.22], [0.30, 0.24]], 0.16, 0.035), IDM, { zones: [Z.uavBody] })
  // Боковые воздухозаборники охлаждения двигателя и выхлопные патрубки
  for (const s of [-1, 1]) {
    bFuse.add(prism([[-0.32, 0.02], [-0.08, 0.02], [-0.10, 0.09], [-0.32, 0.09]], 0.038, 0.008), M(s * 0.148, 0, 0), { zones: [Z.uavDk] })
    bFuse.add(box(0.024, 0.050, 0.008, 0.002), M(s * 0.150, 0.055, -0.078), { zones: [Z.hole] })
    bFuse.add(cyl(0.014, 0.09, 10, 0.002), mul(M(s * 0.09, -0.06, -0.38, -0.3, s * 0.25), AZ), { zones: [Z.steelDk] })
    // Сервисные люки авионики по бортам с болтами
    bFuse.add(box(0.006, 0.11, 0.24, 0.002), M(s * 0.164, 0.015, 0.42), { zones: [Z.uavWing] })
    bolts(bFuse, IDM, [
      [s * 0.167,  0.06, 0.32], [s * 0.167,  0.06, 0.52],
      [s * 0.167, -0.03, 0.32], [s * 0.167, -0.03, 0.52]
    ], V(s, 0, 0), 0.75, Z.steelDk, rnd)
  }
  // Трубка Пито на носу
  bFuse.add(cyl(0.004, 0.14, 8, 0.001), mul(M(0.08, -0.02, 1.08), AZ), { zones: [Z.alu] })

  // 2) Высокое прямое крыло (размах ровно 4.00 м: X от -2.00 до +2.00)
  const fullProf = airfoil2D(13, 0.135, 0.024, 0)
  const cutProf  = airfoil2D(13, 0.135, 0.024, 0.26)
  const WZ_LEAD = 0.22
  const wChord = ax => ax <= 1.78 ? 0.42 : 0.42 - (ax - 1.78) / 0.22 * 0.16
  const wZLead = ax => ax <= 1.78 ? WZ_LEAD : WZ_LEAD - (ax - 1.78) / 0.22 * 0.12
  const buildUavWing = (B, side) => {
    const ringAt = (ax, prof) => {
      const c = wChord(ax), zM = wZLead(ax) - c * 0.5
      return prof.map(([zn, yn]) => [side * ax, 0.152 + yn * c, zM + zn * c])
    }
    const wFn = (col, v) => {
      const ax = Math.abs(v.x)
      if (wZLead(ax) - v.z < 0.038 && ax > 0.15 && ax < 1.92) return Z.uavDk.color
      return col
    }
    B.add(loft([0.0, 0.16, 0.56, 0.96].map(ax => ringAt(ax, fullProf)), true, true), IDM, { zones: [Z.uavWing], fn: wFn })
    B.add(loft([0.96, 1.38, 1.80].map(ax => ringAt(ax, cutProf)), true, true), IDM, { zones: [Z.uavWing], fn: wFn })
    B.add(loft([1.80, 1.92, 2.00].map(ax => ringAt(ax, fullProf)), true, true), IDM, { zones: [Z.uavWing], fn: wFn })
    // Законцовка крыла (обтекатель)
    B.add(prism([[-0.18, 0.135], [0.06, 0.135], [0.04, 0.195], [-0.19, 0.185]], 0.022, 0.006), M(side * 1.995, 0, 0), { zones: [Z.uavDk] })
    // Обтекатель сервопривода элерона снизу + тяга
    B.add(prism([[-0.045, -0.018], [0.04, -0.014], [0.045, 0.002], [-0.045, 0.002]], 0.026, 0.004), M(side * 1.36, 0.136, -0.01), { zones: [Z.uavDk] })
    B.add(strutGeo([side * 1.36, 0.125, -0.03], [side * 1.36, 0.128, -0.14], 0.0026, 6), IDM, { zones: [Z.alu] })
  }
  const buildUavAil = B => {
    const len = 0.825, c = 0.102, t = 0.018
    const r = lx => [[lx, t * 0.5, 0.004], [lx, t * 0.65, -0.005], [lx, t * 0.4, -c * 0.45], [lx, 0.002, -c], [lx, -0.002, -c], [lx, -t * 0.3, -c * 0.45], [lx, -t * 0.5, -0.005], [lx, -t * 0.38, 0.004]]
    B.add(loft([r(-len / 2), r(len / 2)], true, true), IDM, { zones: [Z.uavBody] })
  }

  // 3) Две хвостовые балки + П-образное (H) хвостовое оперение
  const bTail = new Bucket()
  for (const s of [-1, 1]) {
    const bx = s * 0.56
    // Балка от передней кромки крыла (z = +0.16) до киля (z = -1.42)
    bTail.add(lathe([[0, 0], [0.036, 0, 1], [0.034, 0.45], [0.028, 1.10], [0.024, 1.60, 1], [0, 1.60]], 14), mul(M(bx, 0.140, 0.16), M(0, 0, 0, -PI / 2)), { zones: [Z.uavBody] })
    // Зализ стыка балки с крылом
    bTail.add(prism([[-0.22, 0.10], [0.22, 0.10], [0.16, 0.20], [-0.22, 0.19]], 0.072, 0.016), M(bx, 0, 0), { zones: [Z.uavDk] })
    // Вертикальный киль на каждой балке (прямой задний срез на z = -1.42 под руль направления!)
    const finProf = airfoil2D(9, 0.11, 0, 0.34)
    const finSt = [[0.06, 0.32], [0.26, 0.28], [0.46, 0.24]]
    bTail.add(loft(finSt.map(([y, c]) => {
      const zM = -1.42 + 0.16 * c
      return finProf.map(([zn, xn]) => [bx + xn * c, y, zM + zn * c])
    }), true, true), IDM, { zones: [Z.uavBody] })
  }
  // Верхний горизонтальный стабилизатор между двумя килями (y = 0.455, z_cut = -1.42)
  const stabProf = airfoil2D(9, 0.10, 0, 0.34)
  bTail.add(loft([-0.57, 0, 0.57].map(x => {
    const c = 0.25, zM = -1.42 + 0.16 * c
    return stabProf.map(([zn, yn]) => [x, 0.455 + yn * c, zM + zn * c])
  }), true, true), IDM, { zones: [Z.uavWing] })

  const bElv = new Bucket()
  {
    const len = 1.09, c = 0.086, t = 0.015
    const r = x => [[x, t * 0.5, 0.003], [x, t * 0.65, -0.004], [x, t * 0.4, -c * 0.45], [x, 0.002, -c], [x, -0.002, -c], [x, -t * 0.3, -c * 0.45], [x, -t * 0.5, -0.004], [x, -t * 0.38, 0.003]]
    bElv.add(loft([r(-len / 2), r(len / 2)], true, true), IDM, { zones: [Z.uavBody] })
  }
  const makeRudBucket = () => {
    const B = new Bucket(), h = 0.37, c = 0.095, t = 0.015
    const r = ly => [[t * 0.5, ly, 0.003], [t * 0.65, ly, -0.004], [t * 0.4, ly, -c * 0.45], [0.002, ly, -c], [-0.002, ly, -c], [-t * 0.3, ly, -c * 0.45], [-t * 0.5, ly, -0.004], [-t * 0.38, ly, 0.003]]
    B.add(loft([r(-h / 2), r(h / 2)], true, true), IDM, { zones: [Z.uavBody] })
    return B
  }

  // 4) Толкающий двигатель и 2-лопастный винт (диаметр 0.66 м, зазор до балок > 0.20 м!)
  const bMotor = new Bucket()
  bMotor.add(lathe([[0, 0], [0.068, 0, 1], [0.068, 0.03, 1], [0.052, 0.08, 1], [0.044, 0.11, 1], [0, 0.11]], 18), mul(M(0, 0.03, -0.39), M(0, 0, 0, -PI / 2)), { zones: [Z.steelDk] })
  const bProp = new Bucket()
  bProp.add(lathe([[0, 0], [0.038, 0, 1], [0.036, 0.02], [0.024, 0.055], [0.009, 0.082], [0, 0.090]], 18), M(0, 0, 0.01, -PI / 2), { zones: [Z.alu] })
  const bProf = [[-0.5, 0], [-0.2, 0.085], [0.15, 0.105], [0.45, 0.04], [0.5, 0], [0.45, -0.02], [0.15, -0.03], [-0.2, -0.03], [-0.5, -0.01]]
  const pSt = [[0.035, 0.030, 0.52], [0.10, 0.052, 0.40], [0.20, 0.054, 0.27], [0.29, 0.038, 0.19], [0.33, 0.016, 0.14]]
  for (const s of [1, -1]) {
    bProp.add(loft(pSt.map(([r, ch, pi]) => {
      const cp = Math.cos(pi), sp = Math.sin(pi)
      return bProf.map(([u, v]) => { const lx = u * ch, lz = v * ch; return [s * (lx * cp - lz * sp), s * r, lx * sp + lz * cp] })
    }), true, true), IDM, { zones: [Z.carbon] })
  }

  // 5) Шар гиростабилизированной ОЭС-камеры снизу (nodes.camera)
  const bCam = new Bucket(), bCamOpt = new Bucket()
  bCam.add(cyl(0.085, 0.035, 20, 0.005), M(0, -0.018, 0), { zones: [Z.steelDk] })
  // Карданная вилка + крупный шар Ø 0.24 м
  bCam.add(lathe([
    [0, -0.12], [0.060, -0.112], [0.098, -0.082], [0.118, -0.038, 1],
    [0.120, 0.012, 1], [0.104, 0.062], [0.070, 0.098], [0, 0.110]
  ], 24), M(0, -0.14, 0), { zones: [Z.uavDk] })
  // Скошенная передняя лицевая панель шара с 3 оптическими окнами (ТВ, тепловизор, дальномер)
  const fm = M(0, -0.145, 0.098, 0.22)
  bCam.add(box(0.145, 0.098, 0.036, 0.010), fm, { zones: [Z.steelDk] })
  const lm = mul(fm, M(0.030, 0.004, 0.016), AZ)
  bCam.add(lathe([[0, 0], [0.034, 0, 1], [0.034, 0.012, 1], [0.026, 0.015]], 18), lm, { zones: [Z.alu] })
  bCam.add(cyl(0.025, 0.008, 16), mul(lm, M(0, 0.010, 0)), { zones: [Z.hole] })
  bCamOpt.add(lathe([[0.025, 0.012], [0, 0.016]], 18), lm, { zones: [Z.glass] })
  const im = mul(fm, M(-0.032, 0.010, 0.016), AZ)
  bCam.add(lathe([[0, 0], [0.024, 0, 1], [0.024, 0.010, 1], [0.018, 0.012]], 16), im, { zones: [Z.alu] })
  bCamOpt.add(lathe([[0.018, 0.010], [0, 0.013]], 16), im, { zones: [Z.ir] })
  bCamOpt.add(cyl(0.011, 0.006, 12), mul(fm, M(-0.032, -0.024, 0.020), AZ), { zones: [Z.glass] })

  // 6) Трёхопорное шасси (передняя стойка + композитная рессора основных стоек с колёсами)
  const bGear = new Bucket()
  // Передняя стойка
  bGear.add(strutGeo([0, -0.12, 0.88], [0, -0.44, 0.94], 0.013, 10), IDM, { zones: [Z.alu] })
  bGear.add(strutGeo([0, -0.12, 0.72], [0, -0.35, 0.92], 0.009, 8), IDM, { zones: [Z.steelDk] })
  bGear.add(lathe([[0, -0.024], [0.032, -0.024, 1], [0.036, -0.016], [0.036, 0.016], [0.032, 0.024, 1], [0, 0.024]], 14), mul(M(0, -0.455, 0.94), AX), { zones: [Z.alu] })
  bGear.add(lathe([[0.034, -0.026], [0.068, -0.026, 1], [0.075, -0.014], [0.075, 0.014], [0.068, 0.026, 1], [0.034, 0.026]], 18), mul(M(0, -0.455, 0.94), AX), { zones: [Z.rubber] })
  // Основные стойки шасси (рессора) + аэродинамические обтекатели колёс
  for (const s of [-1, 1]) {
    bGear.add(strutGeo([s * 0.11, -0.12, -0.06], [s * 0.38, -0.44, -0.12], 0.017, 10), IDM, { zones: [Z.uavDk] })
    bGear.add(prism([[-0.22, -0.45], [-0.02, -0.45], [-0.05, -0.34], [-0.18, -0.34]], 0.072, 0.018), M(s * 0.41, 0, 0), { zones: [Z.uavBody] })
    bGear.add(lathe([[0, -0.026], [0.038, -0.026, 1], [0.042, -0.016], [0.042, 0.016], [0.038, 0.026, 1], [0, 0.026]], 14), mul(M(s * 0.41, -0.445, -0.12), AX), { zones: [Z.alu] })
    bGear.add(lathe([[0.040, -0.030], [0.080, -0.030, 1], [0.088, -0.015], [0.088, 0.015], [0.080, 0.030, 1], [0.040, 0.030]], 18), mul(M(s * 0.41, -0.445, -0.12), AX), { zones: [Z.rubber] })
  }

  // 7) Антенны связи и навигации
  const bComms = new Bucket()
  bComms.add(prism([[-0.18, -0.12], [-0.04, -0.12], [-0.10, -0.29], [-0.16, -0.29]], 0.008, 0.002), IDM, { zones: [Z.carbon] })
  bComms.add(lathe([[0, 0], [0.032, 0, 1], [0.032, 0.008, 1], [0.024, 0.018], [0, 0.020]], 16), M(0, 0.228, 0.56), { zones: [Z.uavWing] })

  const meshes = []
  const mkMesh = (b, mat, parent, name, shadow = true) => {
    const m = new T.Mesh(b.build(), mat)
    m.name = name; m.castShadow = shadow; m.receiveShadow = true
    parent.add(m); meshes.push(m); return m
  }
  const mFuse = mkMesh(bFuse, matBody, fuseG, 'uav77__fuselage')
  const bWL = new Bucket(); buildUavWing(bWL, 1); const mWL = mkMesh(bWL, matBody, wingLG, 'uav77__wing_L_mesh')
  const bWR = new Bucket(); buildUavWing(bWR, -1); const mWR = mkMesh(bWR, matBody, wingRG, 'uav77__wing_R_mesh')
  const bAL = new Bucket(); buildUavAil(bAL); const mAL = mkMesh(bAL, matBody, ailLG, 'uav77__aileron_L_mesh', false)
  const bAR = new Bucket(); buildUavAil(bAR); const mAR = mkMesh(bAR, matBody, ailRG, 'uav77__aileron_R_mesh', false)
  const mTail = mkMesh(bTail, matBody, tailG, 'uav77__tail_mesh')
  const mElv = mkMesh(bElv, matBody, elvG, 'uav77__elevator_mesh', false)
  const mRudL = mkMesh(makeRudBucket(), matBody, rudLG, 'uav77__rudder_L_mesh', false)
  const mRudR = mkMesh(makeRudBucket(), matBody, rudRG, 'uav77__rudder_R_mesh', false)
  const mMotor = mkMesh(bMotor, matBody, motorG, 'uav77__motor_mesh', false)
  const mProp = mkMesh(bProp, matBody, propG, 'uav77__prop_mesh', false)
  const mCam = mkMesh(bCam, matBody, camG, 'uav77__camera_mesh')
  const mCamOpt = mkMesh(bCamOpt, matOpt, camG, 'uav77__camera_optics', false)
  const mGear = mkMesh(bGear, matBody, gearG, 'uav77__gear_mesh')
  const mComms = mkMesh(bComms, matBody, commsG, 'uav77__comms_mesh', false)

  const ground = new T.Object3D(); ground.name = 'uav77__ground'; ground.position.set(0, -0.533, 0); root.add(ground)
  const antAnchor = new T.Object3D(); antAnchor.name = 'uav77__antenna_1'; antAnchor.position.set(0, -0.22, -0.11); commsG.add(antAnchor)

  const explodeParts = [
    [fuseG,  [ 0.00,  0.00,  0.00]],
    [wingLG, [ 0.45,  0.18,  0.00]],
    [wingRG, [-0.45,  0.18,  0.00]],
    [tailG,  [ 0.00,  0.10, -0.48]],
    [motorG, [ 0.00,  0.00, -0.32]],
    [camG,   [ 0.00, -0.28,  0.18]],
    [gearG,  [ 0.00, -0.26,  0.00]]
  ]
  const basePos = explodeParts.map(([g]) => g.position.clone())
  function explode(f = 0) {
    const k = Math.max(0, Math.min(1, f))
    for (let i = 0; i < explodeParts.length; i++) {
      const [g, d] = explodeParts[i], b = basePos[i]
      g.position.set(b.x + d[0] * k, b.y + d[1] * k, b.z + d[2] * k)
    }
  }

  function update(dist = 0, t = 0, o = {}) {
    const thrust = o.thrust ?? 1, roll = o.roll ?? 0, pitch = o.pitch ?? 0, yaw = o.yaw ?? 0
    propG.rotation.z = (t * 32 * thrust + dist * 8) % TAU
    ailLG.rotation.x = Math.max(-0.36, Math.min(0.36, roll * 0.36))
    ailRG.rotation.x = Math.max(-0.36, Math.min(0.36, -roll * 0.36))
    elvG.rotation.x = Math.max(-0.34, Math.min(0.34, pitch * 0.34))
    rudLG.rotation.y = rudRG.rotation.y = Math.max(-0.36, Math.min(0.36, yaw * 0.36))
    camG.rotation.y = o.camYaw ?? 0.35 * Math.sin(t * 0.6)
  }
  update(0, 0)

  root.updateMatrixWorld(true)
  const bb = new T.Box3().setFromObject(root), sz = bb.getSize(new T.Vector3())
  let tris = 0
  for (const m of meshes) tris += m.geometry.attributes.position.count / 3

  const nodes = {
    body: fuseG, wingL: wingLG, wingR: wingRG, tail: tailG, motor: motorG, prop: propG,
    camera: camG, gear: gearG, antenna: antAnchor, aileronL: ailLG, aileronR: ailRG,
    elevator: elvG, rudderL: rudLG, rudderR: rudRG, ground
  }
  const systems = {
    control:  [mTail],
    sensor:   [mCam, mCamOpt],
    actuator: [mMotor, mProp, mAL, mAR, mElv, mRudL, mRudR],
    comms:    [mComms],
    body:     [mFuse, mWL, mWR, mGear]
  }
  const labels = [
    { node: camG,      title: 'Шар камеры ОЭС',    text: 'поиск, распознавание, координаты', system: 'sensor',   kz: 'ОЭЖ камера шары',   en: 'EO/IR camera ball' },
    { node: propG,     title: 'Толкающий винт',    text: 'силовая установка за гондолой',   system: 'actuator', kz: 'Итергіш винт',      en: 'Pusher propeller' },
    { node: wingLG,    title: 'Крыло размахом 4 м', text: 'длительное патрулирование',      system: 'body',     kz: '4 м қанат',         en: '4m patrol wing' },
    { node: tailG,     title: 'Двухбалочный хвост', text: 'устойчивость и защита винта',    system: 'control',  kz: 'Қос арқалық құйрық', en: 'Twin-boom tail' },
    { node: antAnchor, title: 'Радиоканал с НСУ',  text: 'передача видео и команд',         system: 'comms',    kz: 'Радиоарна антеннасы', en: 'GCS datalink antenna' }
  ]

  return {
    root, update, nodes, labels, explode, systems,
    size: [+sz.x.toFixed(3), +sz.y.toFixed(3), +sz.z.toFixed(3)],
    tris: Math.round(tris),
    draws: meshes.length,
    source: 'рис. 7.7 + типовой самолётный БПЛА-разведчик (размах 4,0 м условно)'
  }
}

// ============================================================================
// 2. ПОДВИЖНЫЙ ПУНКТ УПРАВЛЕНИЯ (КУНГ НА ШАССИ ГРУЗОВИКА 6×6 + МАЧТА nodes.dish)
// ============================================================================
const WHEEL_R = 0.56 // наружный радиус внедорожной шины 1120 мм (КамАЗ-43118)
function makeTruckWheelGeo(rnd) {
  const B = new Bucket()
  // Профиль шины (ширина 0.38 м, наружный радиус 0.56 м) + стальной обод с болтами (оптимизировано под бюджет <= 45 тыс. треуг.)
  const tireProf = [
    [0.27, -0.185], [0.42, -0.192, 1], [0.515, -0.182, 1], [0.542, -0.155],
    [0.544, 0.155], [0.515, 0.182, 1], [0.42, 0.192, 1], [0.27, 0.185]
  ]
  B.add(lathe(tireProf, 20), AX, { zones: [Z.rubber] })
  // Рельефный внедорожный протектор («ёлочка», 16 грунтозацепов, 12 треуг. на блок)
  const N_LUG = 16
  for (let i = 0; i < N_LUG; i++) {
    const a = i / N_LUG * TAU
    for (const s of [-1, 1]) {
      const lm = mul(M(0, 0, 0, a + (s > 0 ? 0.14 : 0), 0, 0), M(s * 0.088, 0.548, 0, 0, s * 0.34, 0))
      B.add(box(0.155, 0.024, 0.062, 0), lm, { zones: [Z.rubber] })
    }
  }
  const rimProf = [
    [0, -0.16], [0.11, -0.16, 1], [0.13, -0.12, 1], [0.22, -0.11], [0.275, -0.17, 1], [0.285, -0.17, 1],
    [0.285, 0.17, 1], [0.275, 0.17, 1], [0.22, 0.11], [0.13, 0.12, 1], [0.11, 0.16, 1], [0, 0.16]
  ]
  B.add(lathe(rimProf, 16), AX, { zones: [Z.oliveDk] })
  for (const s of [-1, 1]) {
    const pts = []
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * TAU
      pts.push([s * 0.125, Math.sin(a) * 0.165, Math.cos(a) * 0.165])
    }
    bolts(B, IDM, pts, V(s, 0, 0), 1.6, Z.steelDk, rnd)
  }
  return B.build()
}

export function makeGcs(opts = {}) {
  const rnd = rng(772)
  const matBody = makePbrMat('gcs-body-v1', { wear: 0.32, dust: 0.16, dirt: 0.45, dirtH: 1.15, camo: 0.55 })
  const matGear = makePbrMat('gcs-gear-v1', { wear: 0.22, dust: 0.12, dirt: 0.52, dirtH: 0.72, camo: 0.0 })
  const matOpt = opticsMat()

  const root = new T.Group(); root.name = 'gcs'
  const chassisG = new T.Group(); chassisG.name = 'gcs__body'; root.add(chassisG)
  const cabG = new T.Group(); cabG.name = 'gcs__cab'; root.add(cabG)
  const kungG = new T.Group(); kungG.name = 'gcs__kung'; root.add(kungG)
  const hvacG = new T.Group(); hvacG.name = 'gcs__hvac'; root.add(hvacG)
  const mastG = new T.Group(); mastG.name = 'gcs__mast'; root.add(mastG)
  const dishYawG = new T.Group(); dishYawG.name = 'gcs__dish'; dishYawG.position.set(0, 4.35, -2.55); mastG.add(dishYawG)
  const dishElG = new T.Group(); dishElG.name = 'gcs__dish_pitch'; dishYawG.add(dishElG)

  // Координаты 3 осей 6×6: передняя z = +2.35, задняя тележка z = -1.25 и -2.62, колея X = ±1.03
  const WX = 1.03, WZ = [2.35, -1.25, -2.62]

  // 1) Рама шасси, мосты, топливные баки, запаска, бампер
  const bCh = new Bucket()
  for (const s of [-1, 1]) {
    // Продольные швеллеры рамы (длина 7.35 м)
    bCh.add(box(0.11, 0.26, 7.35, 0.015), M(s * 0.44, 0.94, 0.02), { zones: [Z.chassis] })
    // Крылья и брызговики над передним колесом и задней тележкой
    bCh.add(prism([[1.62, 1.16], [2.00, 1.30], [2.72, 1.30], [3.02, 1.12], [2.98, 1.06], [2.68, 1.24], [2.02, 1.24], [1.66, 1.10]], 0.48, 0.01), M(s * 1.03, 0, 0), { zones: [Z.oliveDk] })
    bCh.add(prism([[-3.35, 1.12], [-3.05, 1.26], [-0.82, 1.26], [-0.56, 1.12], [-0.62, 1.07], [-0.86, 1.21], [-3.02, 1.21], [-3.30, 1.07]], 0.48, 0.01), M(s * 1.03, 0, 0), { zones: [Z.oliveDk] })
    bCh.add(box(0.44, 0.34, 0.024, 0.005), M(s * 1.03, 0.85, -3.38), { zones: [Z.rubber] })
    // Топливные баки с хомутами между передней и задней осью
    bCh.add(box(0.46, 0.44, 1.18, 0.045), M(s * 0.82, 0.84, 0.56), { zones: [Z.oliveDk] })
    for (const z of [0.22, 0.90]) bCh.add(box(0.48, 0.46, 0.045, 0.008), M(s * 0.82, 0.84, z), { zones: [Z.steelDk] })
    // Рессоры
    for (const z of [2.35, -1.94]) bCh.add(box(0.10, 0.11, z > 0 ? 1.30 : 1.55, 0.012), M(s * 0.54, 0.72, z), { zones: [Z.steelDk] })
  }
  // 3 ведущих моста с картерами редукторов и карданным валом
  for (const z of WZ) {
    bCh.add(cyl(0.085, WX * 2 - 0.12, 12, 0.01), mul(M(0, WHEEL_R, z), AX), { zones: [Z.chassis] })
    bCh.add(cyl(0.18, 0.24, 14, 0.025), mul(M(0.08, WHEEL_R, z), AX), { zones: [Z.chassis] })
  }
  bCh.add(cyl(0.048, 4.95, 10), mul(M(0.08, WHEEL_R + 0.08, -0.15), AZ), { zones: [Z.steelDk] })
  // Массивный передний силовой бампер с фарами, защитными решётками и буксирными крюками
  bCh.add(prism([[3.54, 0.72], [3.76, 0.74], [3.78, 1.08], [3.54, 1.10]], 2.38, 0.022), IDM, { zones: [Z.oliveDk] })
  for (const s of [-1, 1]) {
    bCh.add(box(0.24, 0.16, 0.04, 0.01), M(s * 0.86, 0.92, 3.77), { zones: [Z.steelDk] })
    bCh.add(box(0.18, 0.11, 0.02, 0.004), M(s * 0.86, 0.92, 3.785), { zones: [Z.lamp] })
    bCh.add(box(0.06, 0.10, 0.12, 0.012), M(s * 0.44, 0.84, 3.80), { zones: [Z.steelDk] })
    // Подножка входа в кабину позади переднего колеса (без задевания шины)
    bCh.add(box(0.28, 0.03, 0.36, 0.006), M(s * 1.06, 0.70, 1.62), { zones: [Z.steelDk] })
  }
  // Задний брус и фонари + запасное колесо за кабиной
  bCh.add(box(2.26, 0.16, 0.12, 0.015), M(0, 0.82, -3.62), { zones: [Z.chassis] })
  for (const s of [-1, 1]) bCh.add(box(0.26, 0.10, 0.04, 0.008), M(s * 0.86, 0.82, -3.68), { zones: [Z.redLamp] })
  bCh.add(cyl(0.48, 0.32, 18, 0.05), mul(M(0, 1.56, 1.12), AZ), { zones: [Z.rubber] })
  bCh.add(cyl(0.24, 0.34, 14, 0.02), mul(M(0, 1.56, 1.12), AZ), { zones: [Z.oliveDk] })

  // 2) Бескапотная военная кабина (стиль КамАЗ)
  const bCab = new Bucket(), bCabOpt = new Bucket()
  // Основной объём кабины с характерным наклоном лобового стекла и скосами углов
  bCab.add(prism([
    [1.46, 1.24], [3.58, 1.24], [3.62, 1.92], [3.40, 2.66], [3.16, 2.74], [1.48, 2.74]
  ], 2.34, 0.065), IDM, { zones: [Z.olive] })
  // Решётка радиатора с горизонтальными жалюзи
  bCab.add(box(1.66, 0.50, 0.04, 0.01), M(0, 1.58, 3.60), { zones: [Z.steelDk] })
  for (let i = 0; i < 6; i++) {
    bCab.add(box(1.56, 0.028, 0.03, 0.005), M(0, 1.39 + i * 0.075, 3.62), { zones: [Z.oliveDk] })
  }
  // Лобовое стекло (2 секции с центральной стойкой + стеклоочистители)
  const wsAng = Math.atan2(3.62 - 3.40, 2.66 - 1.92)
  for (const s of [-1, 1]) {
    bCabOpt.add(box(0.96, 0.56, 0.02, 0.005), M(s * 0.54, 2.28, 3.515, -wsAng), { zones: [Z.glass] })
    // Дворники
    bCab.add(box(0.022, 0.38, 0.018, 0.004), M(s * 0.56, 2.16, 3.57, -wsAng, 0, s * 0.28), { zones: [Z.steelDk] })
    // Боковые стёкла дверей, ручки, зеркала заднего вида на трубчатых кронштейнах
    bCabOpt.add(box(0.02, 0.52, 0.92, 0.005), M(s * 1.17, 2.28, 2.74), { zones: [Z.glass] })
    bCab.add(box(0.04, 0.04, 0.16, 0.006), M(s * 1.18, 1.82, 2.22), { zones: [Z.steelDk] })
    bCab.add(tube([[s * 1.17, 2.52, 3.22], [s * 1.38, 2.50, 3.26], [s * 1.38, 2.04, 3.26], [s * 1.17, 2.02, 3.22]], 0.013, 6, 16), IDM, { zones: [Z.steelDk] })
    bCab.add(box(0.05, 0.38, 0.19, 0.010), M(s * 1.39, 2.27, 3.27), { zones: [Z.steelDk] })
    // Поручни у двери
    bCab.add(tube([[s * 1.18, 2.38, 2.12], [s * 1.24, 2.36, 2.12], [s * 1.24, 1.56, 2.12], [s * 1.18, 1.54, 2.12]], 0.014, 6, 14), IDM, { zones: [Z.steelDk] })
  }
  // Солнцезащитный козырёк над лобовым + люк на крыше + выхлопная труба за кабиной
  bCab.add(box(2.14, 0.04, 0.24, 0.008), M(0, 2.68, 3.48, 0.35), { zones: [Z.oliveDk] })
  bCab.add(box(0.68, 0.05, 0.56, 0.012), M(0, 2.76, 2.45), { zones: [Z.oliveDk] })
  bCab.add(cyl(0.052, 1.75, 10, 0.008), M(-1.05, 1.98, 1.34), { zones: [Z.steelDk] })

  // 3) КУНГ (армейский изотермический кузов-фургон пункта управления, длина 4.46 м)
  const bKung = new Bucket(), bKungOpt = new Bucket()
  // Характерный профиль кунга со скошенными верхними рёбрами крыши (от z = -3.60 до +0.86, y = 1.12 .. 3.16)
  // Вытягиваем вдоль Z с помощью prism? Нет, prism вытягивает вдоль X, поэтому делаем профиль (x, y) -> повернём или loft!
  const kProf = [
    [-1.23, 1.12], [ 1.23, 1.12], [ 1.23, 2.72], [ 0.94, 3.14], [-0.94, 3.14], [-1.23, 2.72]
  ]
  const kRings = [-3.60, -3.54, 0.80, 0.86].map((z, idx) => {
    const s = (idx === 0 || idx === 3) ? 0.975 : 1.0
    const yc = 2.13
    return kProf.map(([x, y]) => [x * s, yc + (y - yc) * s, z])
  })
  bKung.add(loft(kRings, true, true), IDM, { zones: [Z.olive] })

  // Внешние силовые окантовки, рёбра жёсткости, бронированные окна со ставнями и ящики ЗИП по бортам кунга
  for (const s of [-1, 1]) {
    for (const y of [1.18, 1.98, 2.68]) bKung.add(box(0.025, 0.042, 4.42, 0.006), M(s * 1.235, y, -1.37), { zones: [Z.oliveDk] })
    // По 2 окна операторского отсека с бронированными ставнями и петлями
    for (const wz of [-0.55, -2.05]) {
      bKung.add(box(0.036, 0.56, 0.72, 0.008), M(s * 1.235, 2.34, wz), { zones: [Z.oliveDk] })
      bKungOpt.add(box(0.022, 0.44, 0.60, 0.005), M(s * 1.248, 2.34, wz), { zones: [Z.glass] })
      // Верхняя приподнятая бронекрышка-козырёк окна
      bKung.add(box(0.03, 0.03, 0.74, 0.005), M(s * 1.255, 2.63, wz), { zones: [Z.steelDk] })
    }
    // Нижний рундук-шкаф оборудования на борту + поручни на крыше
    bKung.add(box(0.035, 0.58, 0.88, 0.008), M(s * 1.235, 1.54, -0.35), { zones: [Z.oliveDk] })
    bKung.add(tube([[s * 0.88, 3.14, 0.65], [s * 0.88, 3.24, 0.65], [s * 0.88, 3.24, -3.35], [s * 0.88, 3.14, -3.35]], 0.015, 6, 20), IDM, { zones: [Z.steelDk] })
    bolts(bKung, IDM, [[s * 1.24, 2.68, 0.6], [s * 1.24, 2.68, -1.3], [s * 1.24, 2.68, -3.2]], V(s, 0, 0), 1.4, Z.steelDk, rnd)
  }
  // Задняя герметичная дверь кунга с иллюминатором, замком и откидной лестницей
  bKung.add(box(0.92, 1.72, 0.055, 0.012), M(0, 2.02, -3.61), { zones: [Z.oliveDk] })
  bKungOpt.add(box(0.46, 0.42, 0.025, 0.006), M(0, 2.48, -3.635), { zones: [Z.glass] })
  bKung.add(box(0.04, 0.14, 0.05, 0.008), M(0.36, 1.98, -3.65), { zones: [Z.steelDk] })
  // Стационарная лесенка на корме справа от двери
  for (const x of [0.68, 1.02]) bKung.add(cyl(0.016, 2.05, 8), M(x, 2.12, -3.68), { zones: [Z.steelDk] })
  for (let i = 0; i < 6; i++) bKung.add(cyl(0.012, 0.34, 8), mul(M(0.85, 1.28 + i * 0.34, -3.68), AX), { zones: [Z.steelDk] })

  // 4) Блок кондиционирования и автономного генератора на передней стенке кунга
  const bHvac = new Bucket()
  bHvac.add(box(1.26, 0.72, 0.44, 0.022), M(0, 2.60, 1.08), { zones: [Z.oliveDk] })
  bHvac.add(box(0.54, 0.46, 0.04, 0.008), M(-0.28, 2.60, 1.30), { zones: [Z.steelDk] })
  bHvac.add(cyl(0.18, 0.05, 16, 0.008), mul(M(0.32, 2.60, 1.30), AZ), { zones: [Z.steelDk] })

  // 5) Телескопическая мачта и направленная параболическая антенна слежения за БПЛА (nodes.dish)
  const bMast = new Bucket()
  // Основание мачты на корме крыши кунга (0, 3.14, -2.55)
  bMast.add(box(0.46, 0.08, 0.46, 0.012), M(0, 3.17, -2.55), { zones: [Z.steelDk] })
  bMast.add(lathe([
    [0, 0], [0.072, 0, 1], [0.072, 0.48, 1], [0.056, 0.50, 1], [0.056, 0.92, 1], [0.042, 0.94, 1], [0.042, 1.18, 1], [0, 1.18]
  ], 14), M(0, 3.18, -2.55), { zones: [Z.alu] })
  // Растяжки-укосины мачты на крышу кунга
  for (const [dx, dz] of [[-0.55, 0.48], [0.55, 0.48], [-0.55, -0.48], [0.55, -0.48]]) {
    bMast.add(strutGeo([0, 3.72, -2.55], [dx, 3.15, -2.55 + dz], 0.011, 6), IDM, { zones: [Z.steelDk] })
  }
  // Вспомогательные всенаправленные штыревые антенны радиосвязи на передних углах крыши кунга
  for (const s of [-1, 1]) {
    bMast.add(cyl(0.036, 0.08, 10, 0.006), M(s * 0.74, 3.18, 0.55), { zones: [Z.steelDk] })
    bMast.add(cyl(0.008, 1.45, 6), M(s * 0.74, 3.92, 0.55), { zones: [Z.carbon] })
  }

  // Направленная параболическая антенна (nodes.dish — пивот на вершине мачты!)
  const bDishYaw = new Bucket()
  bDishYaw.add(cyl(0.085, 0.14, 16, 0.01), M(0, 0, 0), { zones: [Z.oliveDk] })
  for (const s of [-1, 1]) bDishYaw.add(box(0.045, 0.24, 0.12, 0.008), M(s * 0.10, 0.12, 0), { zones: [Z.oliveDk] })
  const bDish = new Bucket()
  // Параболическое зеркало диаметром 1.08 м (радиус 0.54 м), направлено вперёд по +Z с углом места ~22°
  const dishProf = []
  for (let i = 0; i <= 10; i++) {
    const r = (i / 10) * 0.54
    const y = (r * r) * 0.58 // парабола
    dishProf.push([r, y, i === 10 ? 1 : 0])
  }
  for (let i = 10; i >= 0; i--) {
    const r = (i / 10) * 0.54
    const y = (r * r) * 0.58 - 0.022
    dishProf.push([r, y, i === 10 ? 1 : 0])
  }
  const dm = M(0, 0.16, 0.08, PI / 2 - 0.36)
  bDish.add(lathe(dishProf, 24), dm, { zones: [Z.dish] })
  // Тыльные силовые рёбра зеркала и поворотный редуктор
  bDish.add(cyl(0.14, 0.12, 14, 0.015), mul(dm, M(0, -0.07, 0)), { zones: [Z.steelDk] })
  // Облучатель (feedhorn) на 3 стойках в фокусе параболы!
  for (let i = 0; i < 3; i++) {
    const a = i / 3 * TAU
    bDish.add(strutGeo([Math.cos(a) * 0.44, 0.11, Math.sin(a) * 0.44], [0, 0.42, 0], 0.009, 6), dm, { zones: [Z.alu] })
  }
  bDish.add(lathe([[0, 0.38], [0.058, 0.38, 1], [0.058, 0.45, 1], [0.036, 0.48, 1], [0, 0.48]], 14), dm, { zones: [Z.steelDk] })

  const meshes = []
  const mkMesh = (b, mat, parent, name, shadow = true) => {
    const m = new T.Mesh(b.build(), mat)
    m.name = name; m.castShadow = shadow; m.receiveShadow = true
    parent.add(m); meshes.push(m); return m
  }
  const mCh = mkMesh(bCh, matGear, chassisG, 'gcs__chassis_mesh')
  const mCab = mkMesh(bCab, matBody, cabG, 'gcs__cab_mesh')
  const mCabOpt = mkMesh(bCabOpt, matOpt, cabG, 'gcs__cab_glass', false)
  const mKung = mkMesh(bKung, matBody, kungG, 'gcs__kung_mesh')
  const mKungOpt = mkMesh(bKungOpt, matOpt, kungG, 'gcs__kung_glass', false)
  const mHvac = mkMesh(bHvac, matBody, hvacG, 'gcs__hvac_mesh', false)
  const mMast = mkMesh(bMast, matGear, mastG, 'gcs__mast_mesh', false)
  const mDishYaw = mkMesh(bDishYaw, matGear, dishYawG, 'gcs__dish_gimbal', false)
  const mDish = mkMesh(bDish, matBody, dishElG, 'gcs__dish_mesh')

  // 6 колёс 6×6 через InstancedMesh (1 draw call на все 6 колёс!)
  const wheels = new T.InstancedMesh(makeTruckWheelGeo(rnd), matGear, 6)
  wheels.name = 'gcs__wheels'
  wheels.castShadow = wheels.receiveShadow = true
  wheels.instanceMatrix.setUsage(T.DynamicDrawUsage)
  chassisG.add(wheels)
  meshes.push(wheels)

  const m4 = new T.Matrix4(), qW = new T.Quaternion(), eW = new T.Euler()
  let first = true
  function update(dist = 0, t = 0, o = {}) {
    const steer = Math.max(-0.5, Math.min(0.5, o.steer ?? 0))
    const spin = dist / WHEEL_R
    let idx = 0
    for (let ax = 0; ax < 3; ax++) {
      const z = WZ[ax], st = ax === 0 ? steer : 0
      for (const s of [1, -1]) {
        eW.set(spin, st, 0, 'YXZ')
        qW.setFromEuler(eW)
        m4.compose(V(s * WX, WHEEL_R, z), qW, V(1, 1, 1))
        wheels.setMatrixAt(idx++, m4)
      }
    }
    wheels.instanceMatrix.needsUpdate = true
    if (first) { first = false; wheels.computeBoundingBox(); wheels.computeBoundingSphere() }
    // Наведение направленной антенны слежения на БПЛА
    dishYawG.rotation.y = o.dishYaw ?? 0.65 * Math.sin(t * 0.45)
    dishElG.rotation.x = o.dishPitch ?? 0.12 * Math.sin(t * 0.32)
  }
  update(0, 0)

  const explodeParts = [
    [chassisG, [0, 0.00,  0.00]],
    [cabG,     [0, 0.45,  0.90]],
    [kungG,    [0, 0.72, -0.55]],
    [hvacG,    [0, 0.72,  0.25]],
    [mastG,    [0, 1.35, -0.85]]
  ]
  const basePos = explodeParts.map(([g]) => g.position.clone())
  function explode(f = 0) {
    const k = Math.max(0, Math.min(1, f))
    for (let i = 0; i < explodeParts.length; i++) {
      const [g, d] = explodeParts[i], b = basePos[i]
      g.position.set(b.x + d[0] * k, b.y + d[1] * k, b.z + d[2] * k)
    }
  }

  root.updateMatrixWorld(true)
  const bb = new T.Box3().setFromObject(root), sz = bb.getSize(new T.Vector3())
  let tris = 0
  for (const m of meshes) tris += (m.geometry.attributes.position.count / 3) * (m.isInstancedMesh ? m.count : 1)

  const nodes = { body: chassisG, cab: cabG, kung: kungG, hvac: hvacG, mast: mastG, dish: dishYawG, dishPitch: dishElG, wheels }
  const systems = {
    control:  [mKung, mKungOpt, mHvac],
    sensor:   [],
    actuator: [wheels],
    comms:    [mMast, mDishYaw, mDish],
    body:     [mCh, mCab, mCabOpt]
  }
  const labels = [
    { node: dishYawG, title: 'Направленная антенна', text: 'сопровождение БПЛА по радиоканалу', system: 'comms',    kz: 'Бағытталған антенна', en: 'Tracking dish antenna' },
    { node: kungG,    title: 'Аппаратный кунг',      text: 'рабочие места расчёта БПЛА',       system: 'control',  kz: 'Аппараттық кунг',     en: 'GCS shelter (KUNG)' },
    { node: hvacG,    title: 'Блок питания и климат', text: 'автономная работа в поле',        system: 'control',  kz: 'Қорек және климат',   en: 'Power & HVAC unit' },
    { node: cabG,     title: 'Шасси 6×6',            text: 'высокая проходимость в степи',     system: 'actuator', kz: '6×6 шасси',           en: '6x6 truck chassis' }
  ]

  return {
    root, update, nodes, labels, explode, systems,
    size: [+sz.x.toFixed(3), +sz.y.toFixed(3), +sz.z.toFixed(3)],
    tris: Math.round(tris),
    draws: meshes.length,
    source: 'рис. 7.7 + подвижный пункт управления БПЛА на базе грузовика 6×6 (условно)'
  }
}

// ============================================================================
// 3. РАБОЧЕЕ МЕСТО ОПЕРАТОРА (makeConsole, масштаб под человека 1,75 м)
// ============================================================================
// Дефолтные процедурные текстуры мониторов (512×300, строго без оранжевого и бирюзового — нейтральный графит/зелёный),
// легко заменяются приложением через nodes.screenL.material.map = new CanvasTexture(...) с нормальными UV 0..1!
function makeDefaultScreenTex(mode) {
  const W = 512, H = 300
  if (typeof document === 'undefined') {
    const t = new T.DataTexture(new Uint8Array(W * H * 4), W, H, T.RGBAFormat)
    t.needsUpdate = true
    return t
  }
  const c = document.createElement('canvas'); c.width = W; c.height = H
  const g = c.getContext('2d')
  g.fillStyle = '#111518'; g.fillRect(0, 0, W, H)
  // Тонкая координатная сетка
  g.strokeStyle = 'rgba(180,195,185,0.16)'; g.lineWidth = 1
  for (let x = 32; x < W; x += 32) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke() }
  for (let y = 30; y < H; y += 30) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke() }

  g.fillStyle = '#c8d2cc'; g.font = 'bold 14px monospace'
  if (mode === 'map') {
    g.fillText('КАРТА МАРШРУТА · БПЛА-01', 16, 24)
    // Изолинии рельефа и пунктирный маршрут
    g.strokeStyle = 'rgba(150,175,155,0.45)'; g.lineWidth = 1.5
    g.beginPath(); g.ellipse(240, 155, 160, 82, 0.15, 0, TAU); g.stroke()
    g.beginPath(); g.ellipse(245, 155, 105, 52, 0.15, 0, TAU); g.stroke()
    g.strokeStyle = '#98c49e'; g.lineWidth = 2; g.setLineDash([7, 5])
    g.beginPath(); g.moveTo(75, 225); g.lineTo(185, 130); g.lineTo(340, 108); g.lineTo(430, 185); g.stroke()
    g.setLineDash([])
    for (const [px, py, lbl] of [[75, 225, 'СТАРТ'], [185, 130, 'П1'], [340, 108, 'П2'], [430, 185, 'П3']]) {
      g.fillStyle = '#d8e0da'; g.beginPath(); g.arc(px, py, 4.5, 0, TAU); g.fill()
      g.font = '12px monospace'; g.fillText(lbl, px + 8, py - 6)
    }
    g.fillStyle = '#98a69d'; g.font = '12px monospace'
    g.fillText('ВЫС 420 м · СКР 82 км/ч · АКБ 78 %', 16, H - 14)
  } else {
    g.fillText('ОЭС КАМЕРА · ШИРОКОЕ ПОЛЕ', 16, 24)
    // Условный силуэт местности и перекрестие дальномера
    g.fillStyle = '#1b2024'; g.fillRect(16, 40, W - 32, H - 72)
    g.strokeStyle = 'rgba(205,215,210,0.65)'; g.lineWidth = 1.5
    const cx = W / 2, cy = H / 2 + 4
    g.beginPath(); g.moveTo(cx - 46, cy); g.lineTo(cx - 12, cy); g.moveTo(cx + 12, cy); g.lineTo(cx + 46, cy)
    g.moveTo(cx, cy - 36); g.lineTo(cx, cy - 10); g.moveTo(cx, cy + 10); g.lineTo(cx, cy + 36); g.stroke()
    g.strokeRect(cx - 28, cy - 22, 56, 44)
    g.fillStyle = '#98a69d'; g.font = '12px monospace'
    g.fillText('АЗ 142° · ДАЛЬН 1840 м · ЗУМ ×4', 16, H - 14)
  }
  const tex = new T.CanvasTexture(c)
  tex.colorSpace = T.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

export function makeConsole(opts = {}) {
  const rnd = rng(773)
  const mat = makePbrMat('console-mat-v1', { wear: 0.16, dust: 0.0, dirt: 0.0 })

  const root = new T.Group(); root.name = 'console'
  const deskG = new T.Group(); deskG.name = 'console__desk'; root.add(deskG)
  const monG = new T.Group(); monG.name = 'console__monitors'; root.add(monG)
  const kbG = new T.Group(); kbG.name = 'console__keyboard'; root.add(kbG)
  const stickBaseG = new T.Group(); stickBaseG.name = 'console__stick_base'; deskG.add(stickBaseG)
  // Шарнир джойстика nodes.stick: пивот точно в центре кардана на столешнице!
  const stickG = new T.Group(); stickG.name = 'console__stick'; stickG.position.set(0.46, 0.785, 0.08); stickBaseG.add(stickG)
  const chairG = new T.Group(); chairG.name = 'console__chair'; chairG.position.set(0.06, 0, 0.64); chairG.rotation.y = -0.24; root.add(chairG)

  // 1) Стол оператора (высота столешницы 0.74 м, ширина 1.62 м, глубина 0.78 м — масштаб под рост 1,75 м!)
  const bDesk = new Bucket()
  // Столешница со скошенным мягким краем для запястий (z от -0.39 до +0.39)
  bDesk.add(box(1.62, 0.042, 0.78, 0.009), M(0, 0.740, 0), { zones: [Z.deskTop] })
  // Мягкий прорезиненный упор запястий по переднему краю
  bDesk.add(box(1.56, 0.018, 0.055, 0.008), M(0, 0.764, 0.355), { zones: [Z.rubber] })
  // Боковые тумбы с 19" аппаратными стойками (БЦВМ, блок телеметрии, ИБП) — строго касаются Y = 0!
  for (const s of [-1, 1]) {
    const bx = s * 0.56
    // Опорные виброизоляторы (ножки-амортизаторы касаются Y=0!)
    for (const dx of [-0.18, 0.18]) for (const dz of [-0.28, 0.28]) {
      bDesk.add(cyl(0.026, 0.028, 10, 0.004), M(bx + dx, 0.014, dz), { zones: [Z.rubber] })
    }
    // Стальной каркас тумбы
    bDesk.add(box(0.46, 0.695, 0.70, 0.012), M(bx, 0.375, -0.02), { zones: [Z.desk] })
    // 3 выдвижных 19" модуля (ЭВМ, приёмник видео, блок питания) с ручками и винтами на передней панели
    for (let k = 0; k < 3; k++) {
      const ry = 0.18 + k * 0.205
      bDesk.add(box(0.41, 0.175, 0.022, 0.004), M(bx, ry, 0.335), { zones: [Z.rack] })
      // Боковые П-образные ручки извлечения модуля
      for (const hs of [-1, 1]) {
        bDesk.add(tube([[bx + hs * 0.175, ry - 0.05, 0.345], [bx + hs * 0.175, ry - 0.05, 0.378], [bx + hs * 0.175, ry + 0.05, 0.378], [bx + hs * 0.175, ry + 0.05, 0.345]], 0.006, 6, 12), IDM, { zones: [Z.alu] })
      }
      // Вентиляционная решётка и пара нейтральных зелёных индикаторов питания
      bDesk.add(box(0.18, 0.055, 0.010, 0.002), M(bx - 0.05, ry, 0.348), { zones: [Z.hole] })
      bDesk.add(cyl(0.006, 0.008, 8), mul(M(bx + 0.11, ry + 0.04, 0.348), AZ), { zones: [Z.ledOk] })
      bDesk.add(cyl(0.006, 0.008, 8), mul(M(bx + 0.11, ry - 0.02, 0.348), AZ), { zones: [Z.alu] })
    }
  }
  // Задняя несущая стенка стола с сервисными панелями, кабель-каналами и разъёмами + верхний козырёк
  bDesk.add(box(1.56, 0.72, 0.04, 0.008), M(0, 0.38, -0.35), { zones: [Z.desk] })
  bDesk.add(box(1.60, 0.56, 0.04, 0.008), M(0, 1.04, -0.35), { zones: [Z.desk] })
  bDesk.add(box(1.62, 0.036, 0.34, 0.008), M(0, 1.32, -0.20), { zones: [Z.desk] })
  for (const s of [-1, 1]) {
    bDesk.add(prism([[-0.37, 0.76], [-0.14, 0.76], [-0.04, 1.32], [-0.37, 1.32]], 0.034, 0.007), M(s * 0.79, 0, 0), { zones: [Z.desk] })
    // Вентиляционные и коммутационные панели на тыльной стороне стола
    bDesk.add(box(0.38, 0.44, 0.016, 0.004), M(s * 0.44, 0.38, -0.375), { zones: [Z.rack] })
    bDesk.add(box(0.28, 0.14, 0.008, 0.002), M(s * 0.44, 0.48, -0.384), { zones: [Z.hole] })
    bDesk.add(cyl(0.018, 0.024, 10, 0.003), mul(M(s * 0.38, 0.26, -0.386), AZ), { zones: [Z.alu] })
    bDesk.add(cyl(0.018, 0.024, 10, 0.003), mul(M(s * 0.50, 0.26, -0.386), AZ), { zones: [Z.alu] })
  }
  bDesk.add(box(0.14, 0.64, 0.026, 0.005), M(0, 0.42, -0.376), { zones: [Z.steelDk] })
  // Блок управления связью (радиостанция с тангентой/гарнитурой) слева на столе
  bDesk.add(box(0.24, 0.075, 0.18, 0.008), M(-0.56, 0.798, 0.02), { zones: [Z.rack] })
  bDesk.add(cyl(0.016, 0.018, 10, 0.003), mul(M(-0.62, 0.80, 0.115), AZ), { zones: [Z.alu] })
  bDesk.add(cyl(0.016, 0.018, 10, 0.003), mul(M(-0.56, 0.80, 0.115), AZ), { zones: [Z.alu] })
  // Рычаг зума камеры / газа (РУД) слева от клавиатуры
  bDesk.add(box(0.11, 0.042, 0.18, 0.008), M(-0.36, 0.782, 0.14), { zones: [Z.bezel] })
  bDesk.add(box(0.078, 0.032, 0.036, 0.008), M(-0.36, 0.848, 0.13), { zones: [Z.rubber] })
  bDesk.add(box(0.016, 0.055, 0.020, 0.003), M(-0.36, 0.818, 0.14, -0.22), { zones: [Z.alu] })

  // Основание джойстика справа на столе
  const bStickBase = new Bucket()
  bStickBase.add(box(0.18, 0.046, 0.20, 0.010), M(0.46, 0.784, 0.08), { zones: [Z.bezel] })
  bStickBase.add(lathe([[0, 0], [0.052, 0, 1], [0.042, 0.018, 1], [0.032, 0.028, 1], [0, 0.028]], 14), M(0.46, 0.805, 0.08), { zones: [Z.rubber] })
  bolts(bStickBase, IDM, [[0.39, 0.808, 0.00], [0.53, 0.808, 0.00], [0.39, 0.808, 0.16], [0.53, 0.808, 0.16]], V(0, 1, 0), 0.75, Z.alu, rnd)

  // 2) Подвижная рукоятка джойстика (nodes.stick, пивот в шарнире (0.46, 0.785, 0.08))
  const bStick = new Bucket()
  bStick.add(cyl(0.012, 0.075, 10), M(0, 0.052, 0), { zones: [Z.steelDk] })
  // Эргономичная рукоятка управления (РУС) с упором ладони, хаткой и курком
  bStick.add(prism([[-0.028, 0.075], [0.026, 0.075], [0.034, 0.195], [-0.018, 0.215], [-0.032, 0.145]], 0.044, 0.010), IDM, { zones: [Z.rubber] })
  bStick.add(box(0.056, 0.014, 0.048, 0.005), M(0.012, 0.092, 0.010), { zones: [Z.bezel] }) // упор ребра ладони
  // Головка с кнюппелем (hat switch) и кнопками захвата цели
  bStick.add(box(0.054, 0.036, 0.058, 0.008), M(0, 0.205, 0.010, -0.2), { zones: [Z.bezel] })
  bStick.add(cyl(0.011, 0.014, 10, 0.003), M(0, 0.228, 0.012), { zones: [Z.alu] })
  bStick.add(cyl(0.006, 0.010, 8, 0.002), M(-0.016, 0.224, 0.022), { zones: [Z.redLamp] })
  bStick.add(box(0.010, 0.032, 0.018, 0.003), M(0, 0.165, -0.032, 0.3), { zones: [Z.alu] }) // курок

  // 3) Два защищённых военных монитора 24" с кронштейнами и плоскими мешами-экранами nodes.screenL / nodes.screenR
  const bMon = new Bucket()
  const MON_W = 0.56, MON_H = 0.34, SCR_W = 0.505, SCR_H = 0.295
  const MON_Y = 1.035, MON_Z = -0.185, MON_TILT_X = -0.06
  const monSpecs = [
    { side: -1, x: -0.325, ry:  0.14, name: 'screenL', mode: 'map' },
    { side:  1, x:  0.325, ry: -0.14, name: 'screenR', mode: 'cam' }
  ]
  const screenMeshes = {}
  for (const sp of monSpecs) {
    const mm = M(sp.x, MON_Y, MON_Z, MON_TILT_X, sp.ry, 0)
    // Кронштейн крепления к задней стенке
    bMon.add(strutGeo([sp.x * 0.92, MON_Y - 0.02, -0.34], [sp.x, MON_Y, MON_Z - 0.03], 0.024, 10), IDM, { zones: [Z.steelDk] })
    bMon.add(box(0.14, 0.14, 0.024, 0.005), mul(mm, M(0, 0, -0.038)), { zones: [Z.steelDk] })
    // Защищённый алюминиевый корпус монитора (задняя крышка + боковые рёбра + передняя рамка с утопленным окном)
    bMon.add(box(MON_W, MON_H, 0.044, 0.010), mul(mm, M(0, 0, -0.024)), { zones: [Z.bezel] })
    // 4 стороны передней рамки вокруг экрана (никакого z-fighting со стеклом экрана!)
    const bT = (MON_H - SCR_H) * 0.5, bS = (MON_W - SCR_W) * 0.5
    bMon.add(box(MON_W, bT + 0.004, 0.016, 0.004), mul(mm, M(0,  (SCR_H + bT) * 0.5, 0.002)), { zones: [Z.bezel] })
    bMon.add(box(MON_W, bT + 0.004, 0.016, 0.004), mul(mm, M(0, -(SCR_H + bT) * 0.5, 0.002)), { zones: [Z.bezel] })
    bMon.add(box(bS + 0.004, SCR_H, 0.016, 0.004), mul(mm, M( -(SCR_W + bS) * 0.5, 0, 0.002)), { zones: [Z.bezel] })
    bMon.add(box(bS + 0.004, SCR_H, 0.016, 0.004), mul(mm, M(  (SCR_W + bS) * 0.5, 0, 0.002)), { zones: [Z.bezel] })
    // Кнопки управления яркостью и питанием на нижней рамке + винты по углам
    for (let k = 0; k < 5; k++) {
      bMon.add(box(0.014, 0.008, 0.006, 0.0015), mul(mm, M(0.08 + k * 0.024, -MON_H * 0.5 + 0.012, 0.010)), { zones: [Z.keyLt] })
    }
    bMon.add(cyl(0.004, 0.006, 8), mul(mm, M(-0.22, -MON_H * 0.5 + 0.012, 0.010), AZ), { zones: [Z.ledOk] })
    bolts(bMon, mm, [
      [-MON_W * 0.47,  MON_H * 0.46, 0.010], [MON_W * 0.47,  MON_H * 0.46, 0.010],
      [-MON_W * 0.47, -MON_H * 0.46, 0.010], [MON_W * 0.47, -MON_H * 0.46, 0.010]
    ], V(0, 0, 1), 0.55, Z.alu, rnd)

    // ОТДЕЛЬНЫЙ ПЛОСКИЙ МЕШ-ЭКРАН С ЧИСТЫМИ UV 0..1 ПОД CanvasTexture!
    const scrGeo = new T.PlaneGeometry(SCR_W, SCR_H)
    const scrTex = makeDefaultScreenTex(sp.mode)
    const scrMat = new T.MeshStandardMaterial({
      map: scrTex,
      emissive: new T.Color(0xffffff),
      emissiveMap: scrTex,
      emissiveIntensity: 0.45,
      roughness: 0.22,
      metalness: 0.05
    })
    const scrMesh = new T.Mesh(scrGeo, scrMat)
    scrMesh.name = `console__${sp.name}`
    scrMesh.position.set(sp.x, MON_Y, MON_Z)
    scrMesh.rotation.set(MON_TILT_X, sp.ry, 0)
    // Слегка выдвинут перед задней стенкой (z = +0.001 в локальной системе монитора), ровно внутри рамки!
    scrMesh.translateZ(0.002)
    scrMesh.castShadow = false
    scrMesh.receiveShadow = false
    monG.add(scrMesh)
    screenMeshes[sp.name] = scrMesh
  }

  // 4) Защищённая клавиатура с трекболом по центру стола
  const bKb = new Bucket()
  const kbM = M(0.02, 0.775, 0.14, 0.09)
  bKb.add(box(0.48, 0.024, 0.19, 0.006), kbM, { zones: [Z.bezel] })
  // Ряды клавиш (5 рядов клавиш + пробел)
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 13; col++) {
      bKb.add(box(0.020, 0.010, 0.020, 0.002), mul(kbM, M(-0.205 + col * 0.025, 0.016, -0.058 + row * 0.026)), { zones: [(col === 0 || col === 12) ? Z.keyLt : Z.keycap] })
    }
  }
  bKb.add(box(0.14, 0.010, 0.020, 0.002), mul(kbM, M(-0.06, 0.016, 0.048)), { zones: [Z.keycap] })
  // Встроенный трекбол справа на клавиатуре
  bKb.add(cyl(0.026, 0.016, 14, 0.004), mul(kbM, M(0.175, 0.014, 0.005)), { zones: [Z.steelDk] })
  bKb.add(lathe([[0, -0.018], [0.014, -0.012], [0.019, 0], [0.014, 0.012], [0, 0.018]], 14), mul(kbM, M(0.175, 0.022, 0.005)), { zones: [Z.alu] })

  // 5) Эргономичное кресло оператора на 5-лучевой крестовине (высота сиденья 0.46 м под рост 1,75 м, ролики касаются Y=0!)
  const bChair = new Bucket()
  // 5 лучей крестовины + 5 роликов, нижняя точка роликов строго Y = 0.000!
  bChair.add(cyl(0.042, 0.065, 14, 0.008), M(0, 0.105, 0), { zones: [Z.steelDk] })
  for (let i = 0; i < 5; i++) {
    const a = i / 5 * TAU + 0.3
    const ex = Math.cos(a) * 0.30, ez = Math.sin(a) * 0.30
    bChair.add(strutGeo([0, 0.11, 0], [ex, 0.072, ez], 0.017, 8), IDM, { zones: [Z.alu] })
    bChair.add(cyl(0.014, 0.036, 8, 0.002), M(ex, 0.052, ez), { zones: [Z.steelDk] })
    // Ролик радиусом 0.026 м с центром на y = 0.026 -> низ ровно Y = 0.000!
    bChair.add(cyl(0.026, 0.034, 12, 0.004), mul(M(ex, 0.026, ez, 0, -a), AX), { zones: [Z.rubber] })
  }
  // Газлифт (пневмостойка) и механизм качания
  bChair.add(cyl(0.028, 0.28, 14, 0.004), M(0, 0.255, 0), { zones: [Z.steelDk] })
  bChair.add(box(0.18, 0.055, 0.22, 0.010), M(0, 0.405, 0), { zones: [Z.steelDk] })
  // Сиденье (высота верха 0.475 м)
  bChair.add(box(0.48, 0.072, 0.46, 0.022), M(0, 0.455, -0.01), { zones: [Z.fabric] })
  // Изогнутая спинка с поясничным упором и подголовником на стальных стойках
  bChair.add(tube([[0, 0.42, 0.12], [0, 0.46, 0.25], [0, 0.68, 0.27]], 0.018, 8, 12), IDM, { zones: [Z.steelDk] })
  bChair.add(prism([[0.21, 0.54], [0.27, 0.54], [0.29, 0.96], [0.23, 0.96]], 0.44, 0.024), IDM, { zones: [Z.fabric] })
  for (const s of [-1, 1]) bChair.add(cyl(0.008, 0.10, 8), M(s * 0.065, 0.985, 0.255), { zones: [Z.alu] })
  bChair.add(box(0.24, 0.13, 0.075, 0.022), M(0, 1.045, 0.255, -0.14), { zones: [Z.fabric] })
  // Подлокотники (высота 0.66 м — заходят под край столешницы 0.72 м)
  for (const s of [-1, 1]) {
    bChair.add(tube([[s * 0.22, 0.43, 0.02], [s * 0.28, 0.45, 0.02], [s * 0.28, 0.65, 0.02]], 0.014, 8, 12), IDM, { zones: [Z.steelDk] })
    bChair.add(box(0.068, 0.028, 0.26, 0.008), M(s * 0.28, 0.665, -0.01), { zones: [Z.rubber] })
  }

  const meshes = []
  const mkMesh = (b, parent, name, shadow = true) => {
    const m = new T.Mesh(b.build(), mat)
    m.name = name; m.castShadow = shadow; m.receiveShadow = true
    parent.add(m); meshes.push(m); return m
  }
  const mDesk = mkMesh(bDesk, deskG, 'console__desk_mesh')
  const mStickBase = mkMesh(bStickBase, stickBaseG, 'console__stick_base_mesh', false)
  const mStick = mkMesh(bStick, stickG, 'console__stick_mesh', false)
  const mMon = mkMesh(bMon, monG, 'console__monitors_mesh')
  const mKb = mkMesh(bKb, kbG, 'console__keyboard_mesh', false)
  const mChair = mkMesh(bChair, chairG, 'console__chair_mesh')
  meshes.push(screenMeshes.screenL, screenMeshes.screenR)

  function update(dist = 0, t = 0, o = {}) {
    const pitch = Math.max(-1, Math.min(1, o.pitch ?? 0.25 * Math.sin(t * 1.1)))
    const roll = Math.max(-1, Math.min(1, o.roll ?? 0.25 * Math.cos(t * 0.85)))
    stickG.rotation.x = pitch * 0.28
    stickG.rotation.z = -roll * 0.28
  }
  update(0, 0)

  const explodeParts = [
    [deskG,  [0,  0.00,  0.00]],
    [monG,   [0,  0.42,  0.16]],
    [kbG,    [0,  0.14,  0.18]],
    [chairG, [0,  0.00,  0.44]]
  ]
  const basePos = explodeParts.map(([g]) => g.position.clone())
  function explode(f = 0) {
    const k = Math.max(0, Math.min(1, f))
    for (let i = 0; i < explodeParts.length; i++) {
      const [g, d] = explodeParts[i], b = basePos[i]
      g.position.set(b.x + d[0] * k, b.y + d[1] * k, b.z + d[2] * k)
    }
    stickBaseG.position.set(0.12 * k, 0.18 * k, 0.10 * k)
  }

  root.updateMatrixWorld(true)
  const bb = new T.Box3().setFromObject(root), sz = bb.getSize(new T.Vector3())
  let tris = 0
  for (const m of meshes) {
    const idx = m.geometry.index
    tris += idx ? idx.count / 3 : m.geometry.attributes.position.count / 3
  }

  const nodes = {
    desk: deskG, monitors: monG, screenL: screenMeshes.screenL, screenR: screenMeshes.screenR,
    stick: stickG, keyboard: kbG, chair: chairG
  }
  const systems = {
    control:  [mStickBase, mStick, mKb],
    sensor:   [screenMeshes.screenL, screenMeshes.screenR, mMon],
    actuator: [],
    comms:    [mDesk],
    body:     [mChair]
  }
  const labels = [
    { node: screenMeshes.screenL, title: 'Монитор карты',      text: 'маршрут и телеметрия БПЛА',     system: 'sensor',  kz: 'Карта мониторы',       en: 'Map & telemetry monitor' },
    { node: screenMeshes.screenR, title: 'Монитор камеры',     text: 'поиск и распознавание целей',   system: 'sensor',  kz: 'Камера мониторы',      en: 'EO/IR camera monitor' },
    { node: stickG,               title: 'Джойстик оператора', text: 'наведение камеры и управление', system: 'control', kz: 'Оператор джойстигі',   en: 'Operator joystick' },
    { node: kbG,                  title: 'Клавиатура и трекбол', text: 'координаты и ввод команд ЭВМ', system: 'control', kz: 'Пернетақта мен трекбол', en: 'Keyboard & trackball' },
    { node: chairG,               title: 'Кресло оператора',   text: 'масштаб под рост 1,75 м',       system: 'body',    kz: 'Оператор орындығы',    en: 'Operator chair' }
  ]

  return {
    root, update, nodes, labels, explode, systems,
    size: [+sz.x.toFixed(3), +sz.y.toFixed(3), +sz.z.toFixed(3)],
    tris: Math.round(tris),
    draws: meshes.length,
    source: 'рис. 7.7 + типовое автоматизированное рабочее место оператора БПЛА (масштаб под 1,75 м, условно)'
  }
}
