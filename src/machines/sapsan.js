// БПЛА Sapsan 3000 (код sapsan, рис. 7.6, РК), рельсовая катапульта и посадочный парашют.
// Авторская реконструкция по учебнику и открытым фото (СП «РобоАвиа»), не заводской чертёж.
// Оси: Y вверх, +Z вперёд, метры.
// Sapsan 3000: центр масс в (0,0,0), размах ~3,00 м, стреловидное летающее крыло тёмно-синего цвета с красной крышкой центроплана.
// Катапульта: касание земли Y=0, наклонная алюминиевая рельса, резиновый амортизатор, тележка nodes.cart.
// Парашют: точка крепления строп в (0,0,0), купол вверх по +Y, раскрытие update(dist,t,{open:0..1}).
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

// ---------- общие геометрические примитивы ----------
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

function strutGeo(a, b, r, segs = 8) {
  const va = V(...a), vb = V(...b), diff = vb.clone().sub(va), len = diff.length()
  if (len < 1e-5) return cyl(r, 0.001, segs)
  const g = cyl(r, len, segs, Math.min(r * 0.25, len * 0.08))
  const q = new T.Quaternion().setFromUnitVectors(V(0, 1, 0), diff.normalize())
  const m = new T.Matrix4().compose(va.clone().lerp(vb, 0.5), q, V(1, 1, 1))
  g.applyMatrix4(m)
  return g
}

function smoothLoftNormals(g, cosThresh = 0.52) {
  const p = g.attributes.position, n = p.count
  const fn = new Float32Array(n * 3)
  const map = new Map()
  const key = (x, y, z) => `${Math.round(x * 2000)},${Math.round(y * 2000)},${Math.round(z * 2000)}`
  for (let i = 0; i < n; i += 3) {
    const ax = p.getX(i), ay = p.getY(i), az = p.getZ(i)
    const bx = p.getX(i + 1), by = p.getY(i + 1), bz = p.getZ(i + 1)
    const cx = p.getX(i + 2), cy = p.getY(i + 2), cz = p.getZ(i + 2)
    const ux = bx - ax, uy = by - ay, uz = bz - az
    const vx = cx - ax, vy = cy - ay, vz = cz - az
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

function loft(rings, cap0 = true, cap1 = true, edgeFlags = null) {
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
      const e = edgeFlags ? edgeFlags[j] : 0
      pushTri(r0[j], r1[j], r1[jn], e)
      pushTri(r0[j], r1[jn], r0[jn], e)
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
      pos.push(...a, ...b, ...d); ed.push(0.5, 0.5, 0.5)
    }
  }
  const c0 = centroid(rings[0]), c1 = centroid(rings[1])
  const cN = centroid(rings[nR - 1]), cNm = centroid(rings[nR - 2])
  if (cap0) cap(rings[0], [c0[0] - c1[0], c0[1] - c1[1], c0[2] - c1[2]])
  if (cap1) cap(rings[nR - 1], [cN[0] - cNm[0], cN[1] - cNm[1], cN[2] - cNm[2]])
  return smoothLoftNormals(geo(pos, ed))
}

// S-образный (рефлексный) профиль летающего крыла: z_norm +0.5 (нос) .. -0.5 (хвост)
function reflexAirfoil2D(nHalf = 14, thick = 0.125, camber = 0.018, cutAft = 0) {
  const xEnd = 1 - cutAft
  const upper = [], lower = []
  for (let i = 0; i <= nHalf; i++) {
    const u = 0.5 * (1 - Math.cos(PI * i / nHalf)) * xEnd
    const yt = 5 * thick * (0.2969 * Math.sqrt(Math.max(0, u)) - 0.1260 * u - 0.3516 * u * u + 0.2843 * u * u * u - 0.1015 * u * u * u * u)
    // Лёгкий S-образный отгиб задней части (характерен для летающего крыла)
    const yc = camber * (Math.sin(u * PI) - 0.32 * Math.sin(u * TAU) * u)
    const z = 0.5 - u
    upper.push([z, yc + yt])
    lower.push([z, yc - yt])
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
      const mr = Z.mr || [0, .5]; this.R.push(mr[0], mr[1], Z.weave || 0)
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
  navy:    { color: C(0x132446), mr: [0.06, 0.34] },   // тёмно-синий композит Sapsan 3000
  navyDk:  { color: C(0x0c172e), mr: [0.08, 0.44] },   // тёмно-синие кромки/нижняя защита
  red:     { color: C(0x881418), mr: [0.05, 0.32] },   // глубокий красный цвет крышки центроплана
  redDk:   { color: C(0x5c0e11), mr: [0.08, 0.42] },
  gray:    { color: C(0x7c848d), mr: [0.12, 0.46] },   // противоабразивные полосы и лючки
  carbon:  { color: C(0x1b1e23), mr: [0.22, 0.34], weave: 1 },
  alu:     { color: C(0xa2a8ae), mr: [0.84, 0.28] },
  aluDk:   { color: C(0x525860), mr: [0.76, 0.40] },
  steelDk: { color: C(0x282c31), mr: [0.80, 0.38] },
  olive:   { color: C(0x464e37), mr: [0.08, 0.62] },   // армейская краска станины катапульты
  rubber:  { color: C(0x17181a), mr: [0.02, 0.88], edge: 0 },
  bungee:  { color: C(0x262925), mr: [0.04, 0.82], weave: 1 },
  hole:    { color: C(0x08090c), mr: [0.00, 0.95], edge: 0 },
  pack:    { color: C(0x606652), mr: [0.02, 0.88] },
  canopyA: { color: C(0x8a181c), mr: [0.02, 0.74] },   // панель купола А (глубокий красный)
  canopyB: { color: C(0xd4d0c4), mr: [0.02, 0.76] },   // панель купола Б (светло-кремовый)
  cord:    { color: C(0x888478), mr: [0.02, 0.85] },
  glass:   { color: C(0x06090f) }
}

const NOISE = `
float sp_h(vec3 p){p=fract(p*.3183099+vec3(.71,.113,.419));p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float sp_n(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
 return mix(mix(mix(sp_h(i),sp_h(i+vec3(1.,0.,0.)),f.x),mix(sp_h(i+vec3(0.,1.,0.)),sp_h(i+vec3(1.,1.,0.)),f.x),f.y),
  mix(mix(sp_h(i+vec3(0.,0.,1.)),sp_h(i+vec3(1.,0.,1.)),f.x),mix(sp_h(i+vec3(0.,1.,1.)),sp_h(i+vec3(1.,1.,1.)),f.x),f.y),f.z);}
`

function sapsanMat(key = 'sapsan-comp', groundDirt = 0, dustAmt = 0.04, wearAmt = 0.28) {
  const m = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.06 })
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aMR;attribute float aEdge;varying vec3 sp_P,sp_N,sp_MR;varying float sp_E;\n')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nsp_P=position;sp_N=normal;sp_MR=aMR;sp_E=aEdge;')
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 sp_P,sp_N,sp_MR;varying float sp_E;\n' + NOISE)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float n1 = sp_n(sp_P * 18.0);
        float n2 = sp_n(sp_P * 54.0 + 2.3);
        diffuseColor.rgb *= 0.94 + 0.10 * n1;
        float wv = sin(sp_P.z * 220.0) * sin((sp_P.x + sp_P.y) * 220.0);
        diffuseColor.rgb *= mix(1.0, 0.85 + 0.18 * step(0.0, wv), sp_MR.z);
        float wear = sp_E * smoothstep(0.50, 0.76, n2 * 0.65 + n1 * 0.35) * ${wearAmt.toFixed(2)};
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(diffuseColor.rgb * 1.35 + 0.03, vec3(0.42, 0.44, 0.46), 0.38), wear);
        float dust = smoothstep(0.35, 0.95, sp_N.y) * smoothstep(0.45, 0.88, sp_n(sp_P * 16.0 + 1.1)) * ${dustAmt.toFixed(2)};
        float mud = (1.0 - smoothstep(0.05, 0.36, sp_P.y + (n1 - 0.5) * 0.10)) * ${groundDirt.toFixed(2)};
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.24, 0.21, 0.16), dust);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.08, 0.065, 0.045), mud);
        float pR = clamp(sp_MR.y + (n2 - 0.5) * 0.08 + dust * 0.35 + mud * 0.4 - wear * 0.06, 0.12, 0.96);
        float pM = sp_MR.x * (1.0 - clamp(dust + mud, 0.0, 0.85));`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = pR;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = pM;')
  }
  m.customProgramCacheKey = () => key
  return m
}

function opticsMat() {
  return new T.MeshPhysicalMaterial({
    vertexColors: true, roughness: 0.05, metalness: 0.15,
    iridescence: 0.65, iridescenceIOR: 1.44, iridescenceThicknessMinimum: 240, iridescenceThicknessMaximum: 380,
    clearcoat: 0.75, clearcoatRoughness: 0.04
  })
}

let SCREW = null
function screws(B, m, pts, dir, s = 1, zone = Z.alu, rnd = Math.random) {
  const head = SCREW || (SCREW = lathe([[0, 0], [.0045, 0, 1], [.0045, .0020, 1], [.0032, .0030, 1], [0, .0030]], 6, true))
  const d = dir.clone().transformDirection(m)
  for (const p of pts) B.add(head, onto(V(...p).applyMatrix4(m), d, s, rnd() * 2), { zones: [zone] })
}

// ============================================================================
// 1. БПЛА SAPSAN 3000 (летающее крыло, размах ~3.00 м)
// ============================================================================
// План крыла:
// Центроплан: |x| = 0 .. 0.26, нос на z = +0.62, задняя кромка z = -0.44
// Стреловидная консоль: |x| = 0.26 .. 1.49
//   передняя кромка: от (0.26, +0.34) к (1.49, -0.35) — стреловидность ~29°
//   задняя кромка:   от (0.26, -0.38) к (1.49, -0.58) — стреловидность ~9.2°
const SAP_SWEEP_TE = Math.atan2(-0.58 - (-0.38), 1.49 - 0.26) // ≈ -0.161 rad (задняя кромка идёт в -Z при росте |x|)
const sapZLead = ax => {
  if (ax <= 0.26) {
    // Плавный носовой обтекатель центроплана (косинусная дуга)
    const u = ax / 0.26
    return 0.62 - 0.28 * (1 - Math.cos(u * PI * 0.5)) * 1.0 // от +0.62 до +0.34
  }
  return 0.34 + (ax - 0.26) / (1.49 - 0.26) * (-0.35 - 0.34)
}
const sapZTrail = ax => {
  if (ax <= 0.26) {
    const u = ax / 0.26
    return -0.44 + 0.06 * u * u // от -0.44 до -0.38
  }
  return -0.38 + (ax - 0.26) / (1.49 - 0.26) * (-0.58 - (-0.38))
}
const sapThick = ax => ax <= 0.26 ? 0.148 - 0.030 * (ax / 0.26) : 0.118 - 0.014 * ((ax - 0.26) / 1.23)
const sapY = ax => ax <= 0.26 ? 0.008 * (1 - ax / 0.26) : (ax - 0.26) * 0.022 // лёгкая V-образность

function buildSapsanCenter(B, O, rnd) {
  const prof = reflexAirfoil2D(15, 0.145, 0.015, 0)
  // Лофт центроплана от x = -0.265 до +0.265
  const xs = [-0.265, -0.21, -0.14, -0.07, 0.0, 0.07, 0.14, 0.21, 0.265]
  const rings = xs.map(x => {
    const ax = Math.abs(x)
    const zL = sapZLead(ax), zT = sapZTrail(ax), c = zL - zT, zM = (zL + zT) * 0.5
    const thK = sapThick(ax) / 0.145, y0 = sapY(ax)
    return prof.map(([zn, yn]) => {
      let y = y0 + yn * c * thK
      // Чуть более плоская верхняя палуба центроплана под люки
      if (yn > 0 && ax < 0.17 && zM + zn * c > -0.28 && zM + zn * c < 0.40) y *= 0.96
      return [x, y, zM + zn * c]
    })
  })
  const centerFn = (col, v) => {
    // Лёгкая тёмная нижняя лыжа и шов стыка консолей
    if (v.y < -0.032 && Math.abs(v.x) < 0.13 && v.z > -0.24 && v.z < 0.42) return Z.navyDk.color
    if (Math.abs(Math.abs(v.x) - 0.258) < 0.004) return [col[0] * 0.65, col[1] * 0.65, col[2] * 0.65]
    return col
  }
  B.add(loft(rings, true, true), IDM, { zones: [Z.navy], fn: centerFn })

  // Утопленные отсеки под люками (видны при разнесении/открытии, точно по высоте профиля центроплана)
  // Отсек АКБ спереди (z = 0.31, y_top ≈ 0.092)
  B.add(box(0.135, 0.012, 0.145, 0.003), M(0, 0.086, 0.31, 0.04), { zones: [Z.hole] })
  B.add(box(0.112, 0.018, 0.122, 0.005), M(0, 0.080, 0.31, 0.04), { zones: [Z.steelDk] })
  // Отсек авионики под красной крышкой центроплана (z = 0.02, y_top ≈ 0.078)
  B.add(box(0.21, 0.014, 0.31, 0.004), M(0, 0.072, 0.02, -0.07), { zones: [Z.hole] })
  B.add(box(0.18, 0.012, 0.27, 0.004), M(0, 0.068, 0.02, -0.07), { zones: [Z.aluDk] })
  // Отсек парашюта сзади (z = -0.24, y_top ≈ 0.044)
  B.add(box(0.120, 0.012, 0.135, 0.003), M(0, 0.042, -0.24, -0.14), { zones: [Z.hole] })
  B.add(box(0.104, 0.018, 0.116, 0.006), M(0, 0.038, -0.24, -0.14), { zones: [Z.pack] })

  // Окно камеры снизу (утоплено в переднее брюхо центроплана, с алюминиевой рамкой на винтах и стеклом)
  B.add(cyl(0.056, 0.014, 22, 0.002), M(0, -0.058, 0.22), { zones: [Z.aluDk] })
  B.add(cyl(0.044, 0.012, 20), M(0, -0.061, 0.22), { zones: [Z.hole] })
  O.add(cyl(0.043, 0.004, 20), M(0, -0.0655, 0.22), { zones: [Z.glass] })
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * TAU
    screws(B, IDM, [[Math.cos(a) * 0.050, -0.065, 0.22 + Math.sin(a) * 0.050]], V(0, -1, 0), 0.7, Z.alu, rnd)
  }

  // Крюк запуска с катапульты снизу + защитный кевларовый/резиновый киль посадки
  B.add(prism([[-0.18, -0.058], [0.06, -0.065], [0.09, -0.058], [-0.18, -0.044]], 0.042, 0.005), IDM, { zones: [Z.rubber] })
  B.add(prism([[-0.03, -0.088], [0.02, -0.088], [0.035, -0.062], [-0.015, -0.062]], 0.012, 0.002), M(0, 0, 0.02), { zones: [Z.steelDk] })

  // Трубка Пито на носу + охлаждающие воздухозаборники по бокам носовой части
  B.add(cyl(0.0032, 0.095, 8, 0.0008), mul(M(0.075, 0.012, 0.605), AZ), { zones: [Z.alu] })
  B.add(cyl(0.0018, 0.010, 6), mul(M(0.075, 0.012, 0.654), AZ), { zones: [Z.hole] })
  for (const s of [-1, 1]) {
    B.add(prism([[-0.05, -0.008], [0.04, -0.004], [0.035, 0.014], [-0.05, 0.016]], 0.014, 0.003), M(s * 0.165, 0.025, 0.26), { zones: [Z.navyDk] })
    B.add(box(0.009, 0.012, 0.005, 0.001), M(s * 0.165, 0.029, 0.296), { zones: [Z.hole] })
  }
  // Задняя вентиляционная решётка у моторамы
  for (const s of [-1, 1]) {
    B.add(box(0.036, 0.007, 0.055, 0.0015), M(s * 0.075, 0.024, -0.37), { zones: [Z.steelDk] })
  }
}

// Красная крышка центроплана (главная визуальная примета Sapsan 3000!)
function buildRedCover(B, rnd) {
  // Обтекаемая красная крышка центроплана (чистая посадка на верхнюю палубу без захода фюзеляжа внутрь)
  const rings = [
    [-0.155, 0.104, 0.000, 0.022],
    [-0.115, 0.122, 0.002, 0.032],
    [ 0.020, 0.128, 0.004, 0.036],
    [ 0.140, 0.118, 0.002, 0.031],
    [ 0.185, 0.092, 0.000, 0.021]
  ].map(([lz, hw, yB, yT]) => [
    [-hw, yB, lz], [-hw * 0.92, yT * 0.72, lz], [-hw * 0.48, yT, lz],
    [ hw * 0.48, yT, lz], [ hw * 0.92, yT * 0.72, lz], [ hw, yB, lz],
    [ hw * 0.88, yB - 0.006, lz], [-hw * 0.88, yB - 0.006, lz]
  ])
  B.add(loft(rings, true, true), IDM, { zones: [Z.red] })
  for (const s of [-1, 1]) {
    B.add(box(0.011, 0.005, 0.25, 0.002), M(s * 0.056, 0.0355, 0.015), { zones: [Z.redDk] })
  }
  screws(B, IDM, [
    [-0.098, 0.028, -0.10], [0.098, 0.028, -0.10],
    [-0.104, 0.031,  0.02], [0.104, 0.031,  0.02],
    [-0.096, 0.028,  0.13], [0.096, 0.028,  0.13]
  ], V(0, 1, 0), 0.95, Z.alu, rnd)
}

// Люк АКБ (впереди красной крышки, чётко виден с алюминиевой окантовкой и замком)
function buildBatteryHatch(B, rnd) {
  const rings = [
    [-0.080, 0.072, 0.000, 0.018],
    [-0.042, 0.076, 0.002, 0.022],
    [ 0.042, 0.068, 0.002, 0.019],
    [ 0.080, 0.050, 0.000, 0.013]
  ].map(([lz, hw, yB, yT]) => [
    [-hw, yB, lz], [-hw * 0.86, yT * 0.74, lz], [-hw * 0.42, yT, lz],
    [ hw * 0.42, yT, lz], [ hw * 0.86, yT * 0.74, lz], [ hw, yB, lz],
    [ hw * 0.85, yB - 0.005, lz], [-hw * 0.85, yB - 0.005, lz]
  ])
  B.add(loft(rings, true, true), IDM, { zones: [Z.gray] })
  // Внутренняя тёмно-синяя филёнка крышки АКБ + алюминиевая ручка-защёлка
  B.add(box(0.112, 0.006, 0.116, 0.002), M(0, 0.0195, -0.002), { zones: [Z.navyDk] })
  B.add(box(0.028, 0.005, 0.014, 0.0015), M(0, 0.0225, 0.048), { zones: [Z.alu] })
  screws(B, IDM, [[-0.054, 0.020, -0.050], [0.054, 0.020, -0.050], [-0.046, 0.019, 0.048], [0.046, 0.019, 0.048]], V(0, 1, 0), 0.85, Z.alu, rnd)
}

// Крышка отсека парашюта (за красной крышкой, с петлями и чекой)
function buildParachuteHatch(B, rnd) {
  const rings = [
    [-0.072, 0.062, 0.000, 0.016],
    [-0.030, 0.068, 0.002, 0.020],
    [ 0.045, 0.072, 0.003, 0.022],
    [ 0.076, 0.068, 0.002, 0.019]
  ].map(([lz, hw, yB, yT]) => [
    [-hw, yB, lz], [-hw * 0.86, yT * 0.74, lz], [-hw * 0.42, yT, lz],
    [ hw * 0.42, yT, lz], [ hw * 0.86, yT * 0.74, lz], [ hw, yB, lz],
    [ hw * 0.85, yB - 0.005, lz], [-hw * 0.85, yB - 0.005, lz]
  ])
  B.add(loft(rings, true, true), IDM, { zones: [Z.red] })
  for (const s of [-1, 1]) B.add(cyl(0.0035, 0.018, 8), mul(M(s * 0.036, 0.006, -0.068), AX), { zones: [Z.steelDk] })
  B.add(box(0.024, 0.0045, 0.013, 0.0012), M(0, 0.0215, 0.055), { zones: [Z.alu] })
  screws(B, IDM, [[-0.052, 0.018, -0.045], [0.052, 0.018, -0.045], [-0.055, 0.020, 0.045], [0.055, 0.020, 0.045]], V(0, 1, 0), 0.8, Z.alu, rnd)
}

// Стреловидная консоль летающего крыла + винглет + сервопривод элевона с тягой
function buildSapsanWing(B, side, rnd) {
  const fullProf = reflexAirfoil2D(14, 0.118, 0.015, 0)
  const cutProf  = reflexAirfoil2D(14, 0.118, 0.015, 0.23) // вырез 23% под элевон

  const ringAt = (ax, prof) => {
    const zL = sapZLead(ax), zT = sapZTrail(ax), c = zL - zT, zM = (zL + zT) * 0.5
    const thK = sapThick(ax) / 0.118, y0 = sapY(ax)
    return prof.map(([zn, yn]) => [side * ax, y0 + yn * c * thK, zM + zn * c])
  }

  const wingFn = (col, v) => {
    const ax = Math.abs(v.x)
    // Светло-серая защитная кромка по передней стреловидной кромке
    if (sapZLead(ax) - v.z < 0.024 && ax > 0.28 && ax < 1.46) return Z.gray.color
    // Тонкая полоса стыка разъёмного крыла на |x| = 0.28 и 0.92
    if (Math.abs(ax - 0.92) < 0.003) return [col[0] * 0.65, col[1] * 0.65, col[2] * 0.65]
    return col
  }

  // Внутренняя секция |x| = 0.26 .. 0.44
  B.add(loft([0.258, 0.35, 0.44].map(ax => ringAt(ax, fullProf)), true, true), IDM, { zones: [Z.navy], fn: wingFn })

  // Секция с вырезом под элевон |x| = 0.44 .. 1.30
  // Важно: задний срез выреза делаем ровно по прямой линии петли (от zCut(0.44) до zCut(1.30))!
  const zHinge = ax => {
    const zL = sapZLead(ax), zT = sapZTrail(ax)
    return zT + 0.088 // постоянная хорда элевона ~8.4 см, параллельная задней кромке!
  }
  const cutRingExact = ax => {
    const zL = sapZLead(ax), zH = zHinge(ax), cFull = zL - sapZTrail(ax), cCut = zL - zH
    const thK = sapThick(ax) / 0.118, y0 = sapY(ax)
    const xEnd = Math.min(0.95, cCut / cFull)
    const prof = reflexAirfoil2D(14, 0.118, 0.015, 1 - xEnd)
    const zM = (zL + sapZTrail(ax)) * 0.5
    return prof.map(([zn, yn]) => [side * ax, y0 + yn * cFull * thK, zM + zn * cFull])
  }
  B.add(loft([0.44, 0.72, 1.00, 1.30].map(cutRingExact), true, true), IDM, { zones: [Z.navy], fn: wingFn })

  // Концевая секция |x| = 1.30 .. 1.49
  B.add(loft([1.30, 1.40, 1.49].map(ax => ringAt(ax, fullProf)), true, true), IDM, { zones: [Z.navy], fn: wingFn })

  // Законцовка-винглет (вертикальный стреловидный стабилизатор на торце крыла, |x| = 1.49 -> 1.505)
  const wlProf = reflexAirfoil2D(9, 0.08, 0, 0)
  const wlStations = [
    [1.486, sapY(1.49) - 0.030, -0.35, -0.58],
    [1.494, sapY(1.49) + 0.025, -0.37, -0.59],
    [1.500, sapY(1.49) + 0.125, -0.45, -0.61],
    [1.504, sapY(1.49) + 0.210, -0.52, -0.62]
  ]
  B.add(loft(wlStations.map(([ax, y, zL, zT]) => {
    const c = zL - zT, zM = (zL + zT) * 0.5
    return wlProf.map(([zn, xn]) => [side * (ax + xn * c), y, zM + zn * c])
  }), true, true), IDM, { zones: [Z.navyDk] })
  // Красная полоса видимости на верхушке винглета
  B.add(prism([[-0.615, sapY(1.49) + 0.18], [-0.505, sapY(1.49) + 0.18], [-0.522, sapY(1.49) + 0.212], [-0.618, sapY(1.49) + 0.212]], 0.012, 0.002), M(side * 1.502, 0, 0), { zones: [Z.red] })

  // Обтекатель сервопривода элевона (сверху и снизу крыла) + стальная тяга к качалке элевона!
  for (const axS of [0.68, 1.06]) {
    const zH = zHinge(axS), y0 = sapY(axS)
    const sx = side * axS
    // Сервопривод снизу (обтекатель + лючок с винтами + вилка тяги)
    B.add(prism([[-0.042, -0.020], [0.036, -0.015], [0.042, 0.002], [-0.042, 0.002]], 0.024, 0.0035), M(sx, y0 - 0.014, zH + 0.085), { zones: [Z.navyDk] })
    // Стальная тяга (pushrod) с наконечниками, тянется от сервопривода к качалке элевона
    B.add(strutGeo([sx, y0 - 0.025, zH + 0.055], [sx, y0 - 0.022, zH - 0.028], 0.0022, 6), IDM, { zones: [Z.alu] })
    // Верхний обтекатель тяги (часто на Sapsan/летающих крыльях тяги видны и сверху!)
    B.add(prism([[-0.026, 0.000], [0.022, 0.000], [0.018, 0.012], [-0.026, 0.014]], 0.014, 0.0025), M(sx, y0 + 0.016, zH + 0.068), { zones: [Z.navyDk] })
    B.add(strutGeo([sx, y0 + 0.022, zH + 0.046], [sx, y0 + 0.019, zH - 0.026], 0.0020, 6), IDM, { zones: [Z.alu] })
    // Петля элевона
    B.add(box(0.005, 0.007, 0.016, 0.001), M(sx, y0, zH), { zones: [Z.steelDk] })
    screws(B, IDM, [
      [sx - 0.018, y0 + 0.020, zH + 0.09], [sx + 0.018, y0 + 0.020, zH + 0.09],
      [sx - 0.018, y0 + 0.016, zH + 0.045], [sx + 0.018, y0 + 0.016, zH + 0.045]
    ], V(0, 1, 0), 0.6, Z.alu, rnd)
  }
}

// Элевон летающего крыла (в локальных координатах шарнира вдоль стреловидной задней кромки)
function buildElevon(B, side) {
  // Длина по стреловидной линии петли: sqrt((1.30-0.44)^2 + (-0.549 - -0.410)^2) ≈ 0.871 м (с зазорами -> 0.854 м)
  const len = 0.854, c = 0.084, t = 0.016
  const mkRing = lx => [
    [lx,  t * 0.50,  0.003],
    [lx,  t * 0.66, -0.004],
    [lx,  t * 0.42, -c * 0.45],
    [lx,  0.0015,   -c],
    [lx, -0.0015,   -c],
    [lx, -t * 0.30, -c * 0.45],
    [lx, -t * 0.54, -0.004],
    [lx, -t * 0.40,  0.003]
  ]
  B.add(loft([mkRing(-len / 2), mkRing(len / 2)], true, true), IDM, { zones: [Z.navyDk] })
  // Качалки управления (верхние и нижние) на обоих узлах тяг
  for (const dx of [-0.19, 0.19]) {
    B.add(prism([[-0.028, 0.004], [-0.004, 0.004], [-0.008, 0.020], [-0.026, 0.018]], 0.0032, 0.0008), M(dx, 0, 0), { zones: [Z.alu] })
    B.add(prism([[-0.028, -0.022], [-0.006, -0.020], [-0.004, -0.004], [-0.028, -0.004]], 0.0032, 0.0008), M(dx, 0, 0), { zones: [Z.alu] })
  }
}

// Толкающая мотоустановка и 2-лопастный винт Sapsan 3000
function buildSapsanMotor(B, rnd) {
  const m = mul(M(0, 0.010, -0.440), M(0, 0, 0, -PI / 2))
  // Алюминиевая моторама-переходник на торце центроплана
  B.add(lathe([[0, 0], [0.044, 0, 1], [0.044, 0.012, 1], [0.034, 0.028, 1], [0.030, 0.042, 1], [0, 0.042]], 20), m, { zones: [Z.aluDk] })
  // Бесколлекторный электродвигатель с рёбрами охлаждения
  B.add(lathe([[0, 0.042], [0.029, 0.042, 1], [0.030, 0.048, 1], [0.030, 0.080, 1], [0.026, 0.086, 1], [0.008, 0.086]], 20), m, { zones: [Z.steelDk] })
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * TAU
    B.add(box(0.004, 0.026, 0.004, 0.0008), mul(m, M(Math.cos(a) * 0.030, 0.064, Math.sin(a) * 0.030, 0, -a)), { zones: [Z.alu] })
  }
  B.add(cyl(0.0055, 0.030, 10), mul(m, M(0, 0.092, 0)), { zones: [Z.alu] })
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * TAU
    screws(B, IDM, [[Math.cos(a) * 0.036, 0.010 + Math.sin(a) * 0.036, -0.450]], V(0, 0, -1), 0.85, Z.alu, rnd)
  }
}

function buildSapsanProp(B) {
  // Пивот nodes.prop в (0, 0.010, -0.542), диаметр винта 0.42 м (радиус 0.21 м)
  B.add(lathe([[0, 0], [0.026, 0, 1], [0.025, 0.012], [0.018, 0.035], [0.008, 0.052], [0, 0.058]], 20), M(0, 0, 0.008, -PI / 2), { zones: [Z.alu] })
  B.add(cyl(0.011, 0.024, 12, 0.002), M(0, 0, 0.002, PI / 2), { zones: [Z.steelDk] })
  const bladeProf = [
    [-0.5, 0.00], [-0.2, 0.085], [0.15, 0.105], [0.45, 0.04], [0.5, 0.0],
    [0.45, -0.02], [0.15, -0.03], [-0.2, -0.03], [-0.5, -0.01]
  ]
  const stations = [
    [0.022, 0.020, 0.54],
    [0.055, 0.034, 0.44],
    [0.108, 0.040, 0.30],
    [0.160, 0.032, 0.21],
    [0.198, 0.021, 0.15],
    [0.212, 0.009, 0.13]
  ]
  for (const s of [1, -1]) {
    const rings = stations.map(([r, ch, pitch]) => {
      const cp = Math.cos(pitch), sp = Math.sin(pitch)
      return bladeProf.map(([u, v]) => {
        const lx = u * ch, lz = v * ch
        return [s * (lx * cp - lz * sp), s * r, lx * sp + lz * cp]
      })
    })
    B.add(loft(rings, true, true), IDM, { zones: [Z.carbon] })
  }
}

function buildSapsanComms(B) {
  // Таблетка ГНСС на носовой части перед крышкой АКБ + нижняя ножевая антенна телеметрии
  B.add(lathe([[0, 0], [0.024, 0, 1], [0.024, 0.006, 1], [0.018, 0.012], [0, 0.014]], 16), M(0, 0.074, 0.465, 0.18), { zones: [Z.gray] })
  B.add(prism([[-0.195, -0.046], [-0.155, -0.046], [-0.175, -0.118], [-0.190, -0.118]], 0.005, 0.0012), IDM, { zones: [Z.carbon] })
  B.add(cyl(0.011, 0.006, 12, 0.001), M(0, -0.048, -0.175), { zones: [Z.alu] })
}

export function makeSapsan(opts = {}) {
  const rnd = rng(76)
  const matComp = sapsanMat('sapsan-comp-v3', 0, 0.0, 0.14)
  const matOpt = opticsMat()

  const root = new T.Group(); root.name = 'sapsan'
  const bodyG = new T.Group(); bodyG.name = 'sapsan__body'; root.add(bodyG)
  const wingLG = new T.Group(); wingLG.name = 'sapsan__wing_L'; root.add(wingLG)
  const wingRG = new T.Group(); wingRG.name = 'sapsan__wing_R'; root.add(wingRG)
  const coverG = new T.Group(); coverG.name = 'sapsan__cover'; coverG.position.set(0, 0.076, 0.02); coverG.rotation.x = -0.075; bodyG.add(coverG)
  const batG = new T.Group(); batG.name = 'sapsan__hatch_battery'; batG.position.set(0, 0.088, 0.31); batG.rotation.x = 0.045; bodyG.add(batG)
  const hatchG = new T.Group(); hatchG.name = 'sapsan__hatch'; hatchG.position.set(0, 0.044, -0.24); hatchG.rotation.x = -0.14; bodyG.add(hatchG)
  const motorG = new T.Group(); motorG.name = 'sapsan__motor'; root.add(motorG)
  const propG = new T.Group(); propG.name = 'sapsan__prop'; propG.position.set(0, 0.010, -0.542); motorG.add(propG)
  const commsG = new T.Group(); commsG.name = 'sapsan__comms'; root.add(commsG)

  // Шарниры элевонов выровнены ровно по стреловидной задней кромке и V-образности крыла!
  const elMidX = 0.87, elMidY = sapY(elMidX), elMidZ = sapZTrail(elMidX) + 0.088
  const elMountL = new T.Group(); elMountL.name = 'sapsan__elevon_mount_L'; elMountL.position.set( elMidX, elMidY, elMidZ); elMountL.rotation.set(0, -SAP_SWEEP_TE,  0.022); wingLG.add(elMountL)
  const elMountR = new T.Group(); elMountR.name = 'sapsan__elevon_mount_R'; elMountR.position.set(-elMidX, elMidY, elMidZ); elMountR.rotation.set(0,  SAP_SWEEP_TE, -0.022); wingRG.add(elMountR)
  const elevonLG = new T.Group(); elevonLG.name = 'sapsan__elevon_L'; elMountL.add(elevonLG)
  const elevonRG = new T.Group(); elevonRG.name = 'sapsan__elevon_R'; elMountR.add(elevonRG)

  const meshes = []
  const mkMesh = (bucket, mat, parent, name, shadow = true) => {
    const m = new T.Mesh(bucket.build(), mat)
    m.name = name; m.castShadow = shadow; m.receiveShadow = true
    parent.add(m); meshes.push(m); return m
  }

  const bCenter = new Bucket(), bCamOpt = new Bucket(); buildSapsanCenter(bCenter, bCamOpt, rnd)
  const mBody = mkMesh(bCenter, matComp, bodyG, 'sapsan__centerbody')
  const mCamOpt = mkMesh(bCamOpt, matOpt, bodyG, 'sapsan__camera_optics', false)

  const bCover = new Bucket(); buildRedCover(bCover, rnd)
  const mCover = mkMesh(bCover, matComp, coverG, 'sapsan__cover_red')

  const bBat = new Bucket(); buildBatteryHatch(bBat, rnd)
  const mBat = mkMesh(bBat, matComp, batG, 'sapsan__battery_lid')

  const bHatch = new Bucket(); buildParachuteHatch(bHatch, rnd)
  const mHatch = mkMesh(bHatch, matComp, hatchG, 'sapsan__hatch_lid')

  const bWingL = new Bucket(); buildSapsanWing(bWingL, 1, rnd)
  const mWingL = mkMesh(bWingL, matComp, wingLG, 'sapsan__wing_L_mesh')

  const bWingR = new Bucket(); buildSapsanWing(bWingR, -1, rnd)
  const mWingR = mkMesh(bWingR, matComp, wingRG, 'sapsan__wing_R_mesh')

  const bElL = new Bucket(); buildElevon(bElL, 1)
  const mElL = mkMesh(bElL, matComp, elevonLG, 'sapsan__elevon_L_mesh')

  const bElR = new Bucket(); buildElevon(bElR, -1)
  const mElR = mkMesh(bElR, matComp, elevonRG, 'sapsan__elevon_R_mesh')

  const bMotor = new Bucket(); buildSapsanMotor(bMotor, rnd)
  const mMotor = mkMesh(bMotor, matComp, motorG, 'sapsan__motor_mesh')

  const bProp = new Bucket(); buildSapsanProp(bProp)
  const mProp = mkMesh(bProp, matComp, propG, 'sapsan__prop_mesh')

  const bComms = new Bucket(); buildSapsanComms(bComms)
  const mComms = mkMesh(bComms, matComp, commsG, 'sapsan__antenna_mesh', false)

  const ground = new T.Object3D(); ground.name = 'sapsan__ground'; ground.position.set(0, -0.118, 0); root.add(ground)
  const camAnchor = new T.Object3D(); camAnchor.name = 'sapsan__camera'; camAnchor.position.set(0, -0.066, 0.22); bodyG.add(camAnchor)
  const antAnchor = new T.Object3D(); antAnchor.name = 'sapsan__antenna_1'; antAnchor.position.set(0, -0.092, -0.175); commsG.add(antAnchor)

  const explodeParts = [
    [bodyG,  [ 0.00,  0.00,  0.00]],
    [wingLG, [ 0.36,  0.04, -0.08]],
    [wingRG, [-0.36,  0.04, -0.08]],
    [motorG, [ 0.00,  0.00, -0.34]],
    [commsG, [ 0.00, -0.14,  0.00]]
  ]
  const basePos = explodeParts.map(([g]) => g.position.clone())
  let expF = 0
  function explode(f = 0) {
    expF = Math.max(0, Math.min(1, f))
    for (let i = 0; i < explodeParts.length; i++) {
      const [g, d] = explodeParts[i], b = basePos[i]
      g.position.set(b.x + d[0] * expF, b.y + d[1] * expF, b.z + d[2] * expF)
    }
    coverG.position.set(0, 0.076 + 0.22 * expF, 0.02)
    batG.position.set(0, 0.088 + 0.18 * expF, 0.31 + 0.06 * expF)
    hatchG.position.set(0, 0.044 + 0.16 * expF, -0.24 - 0.05 * expF)
  }

  function update(dist = 0, t = 0, o = {}) {
    const thrust = o.thrust ?? 1
    const roll = o.roll ?? 0
    const pitch = o.pitch ?? 0
    const hatchOpen = o.hatch ?? 0
    propG.rotation.z = (t * 36 * thrust + dist * 10) % TAU
    const maxEl = 0.38
    elevonLG.rotation.x = Math.max(-maxEl, Math.min(maxEl, (pitch + roll) * maxEl))
    elevonRG.rotation.x = Math.max(-maxEl, Math.min(maxEl, (pitch - roll) * maxEl))
    if (!expF) hatchG.rotation.x = Math.max(0, Math.min(1, hatchOpen)) * 1.15
  }
  update(0, 0)

  root.updateMatrixWorld(true)
  const bb = new T.Box3().setFromObject(root)
  const sz = bb.getSize(new T.Vector3())
  let tris = 0
  for (const m of meshes) tris += m.geometry.attributes.position.count / 3

  const nodes = {
    body: bodyG, wingL: wingLG, wingR: wingRG, cover: coverG,
    batteryHatch: batG, hatch: hatchG, motor: motorG, prop: propG,
    elevonL: elevonLG, elevonR: elevonRG, camera: camAnchor, antenna: antAnchor, ground
  }

  const systems = {
    control:  [mCover, mBat, mHatch],
    sensor:   [mCamOpt],
    actuator: [mMotor, mProp, mElL, mElR],
    comms:    [mComms],
    body:     [mBody, mWingL, mWingR]
  }

  const labels = [
    { node: coverG,    title: 'Крышка центроплана', text: 'доступ к автопилоту и узлам',  system: 'control',  kz: 'Орталық қақпақ',     en: 'Centerbody hatch' },
    { node: propG,     title: 'Толкающий винт',     text: 'тихий электродвигатель сзади', system: 'actuator', kz: 'Итергіш винт',       en: 'Pusher propeller' },
    { node: elevonLG,  title: 'Элевоны с тягами',   text: 'управление креном и тангажом', system: 'actuator', kz: 'Элевондар мен тартым', en: 'Elevons & linkages' },
    { node: camAnchor, title: 'Окно камеры',        text: 'съёмка и топоразведка снизу',  system: 'sensor',   kz: 'Камера терезесі',    en: 'Camera viewport' },
    { node: hatchG,    title: 'Отсек парашюта',     text: 'мягкая посадка на куполе',     system: 'control',  kz: 'Парашют бөлімі',     en: 'Parachute bay' },
    { node: batG,      title: 'Люк АКБ',            text: 'батарея питания до 4–5 ч',     system: 'control',  kz: 'АКБ люгі',           en: 'Battery bay' }
  ]

  return {
    root, update, nodes, labels, explode, systems,
    size: [+sz.x.toFixed(3), +sz.y.toFixed(3), +sz.z.toFixed(3)],
    tris: Math.round(tris),
    draws: meshes.length,
    source: 'рис. 7.6 + Sapsan 3000 [доп.] (размах 3,0 м условно; детали люков, тяг и винта реконструированы)'
  }
}

// ============================================================================
// 2. РЕЛЬСОВАЯ КАТАПУЛЬТА С РЕЗИНОВЫМ АМОРТИЗАТОРОМ (makeCatapult)
// ============================================================================
export function makeCatapult(opts = {}) {
  const rnd = rng(761)
  const mat = sapsanMat('sapsan-catapult-v2', 0.32, 0.06, 0.24)

  // Геометрия катапульты: рельса длиной 3.40 м под углом 16° (сзади y=0.36 м -> спереди y=1.30 м)
  const RAIL_LEN = 3.40
  const RAIL_ANG = 16 * PI / 180
  const cosA = Math.cos(RAIL_ANG), sinA = Math.sin(RAIL_ANG)
  // Точка на оси рельсы для параметра s ∈ [-1.70, +1.70] (задний конец -1.70, передний +1.70)
  const Y_MID = 0.84
  const railPt = (s, yOff = 0, xOff = 0) => [
    xOff,
    Y_MID + s * sinA + yOff * cosA,
    s * cosA - yOff * sinA
  ]

  const root = new T.Group(); root.name = 'catapult'
  const railG = new T.Group(); railG.name = 'catapult__rail'; root.add(railG)
  const legsG = new T.Group(); legsG.name = 'catapult__legs'; root.add(legsG)
  const winchG = new T.Group(); winchG.name = 'catapult__winch'; root.add(winchG)

  // Тележка nodes.cart: пивот на рельсе, наклонена на RAIL_ANG, двигается вдоль рельсы!
  const railPivot = new T.Group(); railPivot.name = 'catapult__rail_axis'; railPivot.position.set(0, Y_MID, 0); railPivot.rotation.x = -RAIL_ANG; railG.add(railPivot)
  const cartG = new T.Group(); cartG.name = 'catapult__cart'; railPivot.add(cartG)

  // Группа резиновых жгутов амортизатора (динамически растягиваются между передним шкивом и тележкой!)
  const bungeeLG = new T.Group(); bungeeLG.name = 'catapult__bungee_L'; bungeeLG.position.set( 0.088, 0.015,  1.62); railPivot.add(bungeeLG)
  const bungeeRG = new T.Group(); bungeeRG.name = 'catapult__bungee_R'; bungeeRG.position.set(-0.088, 0.015,  1.62); railPivot.add(bungeeRG)

  // 1) Направляющая алюминиевая рельса-ферма (в локальных координатах railPivot: вдоль Z от -1.70 до +1.70)
  const bRail = new Bucket()
  for (const s of [-1, 1]) {
    // Верхние и нижние продольные алюминиевые профили-направляющие
    bRail.add(box(0.028, 0.032, RAIL_LEN, 0.004), M(s * 0.072, 0.012, 0), { zones: [Z.alu] })
    bRail.add(box(0.022, 0.024, RAIL_LEN - 0.14, 0.003), M(s * 0.062, -0.078, 0), { zones: [Z.aluDk] })
    // Боковая ферма (укосины) вдоль всей длины
    const nBay = 9, z0 = -RAIL_LEN * 0.46, dz = (RAIL_LEN * 0.92) / nBay
    for (let i = 0; i <= nBay; i++) {
      const z = z0 + i * dz
      bRail.add(strutGeo([s * 0.070, 0.008, z], [s * 0.062, -0.078, z], 0.007, 6), IDM, { zones: [Z.aluDk] })
      if (i < nBay) {
        const zn = z + dz
        const a = i % 2 ? [s * 0.070, 0.008, z] : [s * 0.062, -0.078, z]
        const b = i % 2 ? [s * 0.062, -0.078, zn] : [s * 0.070, 0.008, zn]
        bRail.add(strutGeo(a, b, 0.006, 6), IDM, { zones: [Z.aluDk] })
      }
    }
    // Передние поворотные шкивы резинового амортизатора
    bRail.add(lathe([[0, -0.012], [0.036, -0.012, 1], [0.026, -0.005], [0.026, 0.005], [0.036, 0.012, 1], [0, 0.012]], 16), mul(M(s * 0.088, 0.015, 1.64), AX), { zones: [Z.steelDk] })
    bRail.add(box(0.014, 0.056, 0.10, 0.003), M(s * 0.088, -0.002, 1.65), { zones: [Z.olive] })
    // Задний упор-амортизатор и передний резиновый демпфер останова тележки
    bRail.add(box(0.036, 0.044, 0.045, 0.005), M(s * 0.072, 0.038, 1.54), { zones: [Z.rubber] })
    bRail.add(box(0.034, 0.040, 0.040, 0.005), M(s * 0.072, 0.036, -1.64), { zones: [Z.rubber] })
  }
  // Поперечины рельсы + стыковые фланцы (разборная на 2 секции катапульта)
  for (let i = 0; i <= 6; i++) {
    const z = -1.62 + i * 0.54
    bRail.add(box(0.165, 0.018, 0.032, 0.003), M(0, -0.078, z), { zones: [Z.aluDk] })
    bRail.add(box(0.145, 0.014, 0.026, 0.003), M(0, 0.005, z), { zones: [Z.aluDk] })
  }
  // Центральный стыковой хомут с болтами
  bRail.add(box(0.184, 0.118, 0.072, 0.005), M(0, -0.034, 0), { zones: [Z.olive] })
  screws(bRail, IDM, [[-0.092, 0.005, -0.02], [-0.092, 0.005, 0.02], [0.092, 0.005, -0.02], [0.092, 0.005, 0.02]], V(1, 0, 0), 1.1, Z.alu, rnd)
  // Неподвижная нижняя ветвь резинового жгута (от переднего шкива к задней точке натяжения под рельсой)
  for (const s of [-1, 1]) {
    bRail.add(cyl(0.0085, 3.16, 8), mul(M(s * 0.088, -0.042, 0.04), AZ), { zones: [Z.bungee] })
  }

  // 2) Складные опоры-треноги катапульты (строго касаются Y = 0!)
  const bLegs = new Bucket()
  const addFoot = (x, z) => {
    bLegs.add(box(0.14, 0.018, 0.16, 0.004), M(x, 0.009, z), { zones: [Z.steelDk] })
    // Грунтовые колья крепления на краю пяты
    bLegs.add(cyl(0.008, 0.055, 8, 0.0015), M(x + Math.sign(x || 1) * 0.045, 0.028, z), { zones: [Z.alu] })
  }
  // Передняя высокая А-образная опора (под узлом s = +1.05)
  const pFL = railPt(1.05, -0.08,  0.07), pFR = railPt(1.05, -0.08, -0.07)
  const fFL = [ 0.52, 0.018, 1.06], fFR = [-0.52, 0.018, 1.06]
  bLegs.add(strutGeo(pFL, fFL, 0.020, 10), IDM, { zones: [Z.olive] })
  bLegs.add(strutGeo(pFR, fFR, 0.020, 10), IDM, { zones: [Z.olive] })
  // Поперечная стяжка и диагональные подкосы передней опоры
  bLegs.add(strutGeo([0.34, 0.42, 1.04], [-0.34, 0.42, 1.04], 0.013, 8), IDM, { zones: [Z.steelDk] })
  bLegs.add(strutGeo(railPt(0.45, -0.08,  0.06), [ 0.34, 0.42, 1.04], 0.012, 8), IDM, { zones: [Z.olive] })
  bLegs.add(strutGeo(railPt(0.45, -0.08, -0.06), [-0.34, 0.42, 1.04], 0.012, 8), IDM, { zones: [Z.olive] })
  addFoot( 0.52, 1.06); addFoot(-0.52, 1.06)

  // Задняя низкая А-образная опора (под узлом s = -1.25)
  const pRL = railPt(-1.25, -0.08,  0.07), pRR = railPt(-1.25, -0.08, -0.07)
  const fRL = [ 0.44, 0.018, -1.28], fRR = [-0.44, 0.018, -1.28]
  bLegs.add(strutGeo(pRL, fRL, 0.018, 10), IDM, { zones: [Z.olive] })
  bLegs.add(strutGeo(pRR, fRR, 0.018, 10), IDM, { zones: [Z.olive] })
  bLegs.add(strutGeo([0.30, 0.19, -1.24], [-0.30, 0.19, -1.24], 0.012, 8), IDM, { zones: [Z.steelDk] })
  bLegs.add(strutGeo(railPt(-0.65, -0.08,  0.06), [ 0.30, 0.19, -1.24], 0.011, 8), IDM, { zones: [Z.olive] })
  bLegs.add(strutGeo(railPt(-0.65, -0.08, -0.06), [-0.30, 0.19, -1.24], 0.011, 8), IDM, { zones: [Z.olive] })
  addFoot( 0.44, -1.28); addFoot(-0.44, -1.28)
  // Шарнирные узлы крепления опор к рельсе
  for (const s of [1.05, -1.25]) {
    const c = railPt(s, -0.08, 0)
    bLegs.add(box(0.18, 0.044, 0.064, 0.005), M(c[0], c[1], c[2], -RAIL_ANG), { zones: [Z.steelDk] })
  }

  // 3) Механизм натяжения (лебёдка) и пусковая педаль сзади
  const bWinch = new Bucket()
  const wPos = railPt(-1.54, -0.08, 0)
  bWinch.add(box(0.17, 0.065, 0.11, 0.005), M(wPos[0], wPos[1], wPos[2], -RAIL_ANG), { zones: [Z.steelDk] })
  bWinch.add(cyl(0.032, 0.15, 14, 0.003), mul(M(wPos[0], wPos[1] - 0.01, wPos[2] - 0.02), AX), { zones: [Z.alu] })
  // Рукоятка натяжения сбоку
  bWinch.add(box(0.014, 0.095, 0.018, 0.003), M(wPos[0] + 0.115, wPos[1] + 0.02, wPos[2] - 0.02), { zones: [Z.steelDk] })
  bWinch.add(cyl(0.010, 0.065, 10, 0.002), mul(M(wPos[0] + 0.15, wPos[1] + 0.06, wPos[2] - 0.02), AX), { zones: [Z.rubber] })
  // Напольная пусковая педаль с тросиком к замку тележки
  bWinch.add(box(0.12, 0.022, 0.18, 0.004), M(0.28, 0.011, -1.55), { zones: [Z.steelDk] })
  bWinch.add(box(0.085, 0.014, 0.13, 0.003), M(0.28, 0.036, -1.56, 0.22), { zones: [Z.red] })
  bWinch.add(strutGeo([0.28, 0.024, -1.48], railPt(-1.42, -0.05, 0.05), 0.0035, 6), IDM, { zones: [Z.rubber] })

  // 4) Стартовая тележка (nodes.cart — в локальных координатах вдоль рельсы)
  const bCart = new Bucket()
  // Основная каретка, охватывающая рельсу с 4 роликами
  bCart.add(box(0.205, 0.030, 0.34, 0.005), M(0, 0.044, 0), { zones: [Z.olive] })
  for (const sx of [-1, 1]) {
    bCart.add(box(0.022, 0.072, 0.32, 0.004), M(sx * 0.098, 0.012, 0), { zones: [Z.steelDk] })
    for (const sz of [-0.11, 0.11]) {
      bCart.add(cyl(0.017, 0.022, 12, 0.002), mul(M(sx * 0.084, 0.012, sz), AX), { zones: [Z.alu] })
    }
    // Упоры-рога поддержки крыла БПЛА с мягкими резиновыми накладками
    bCart.add(prism([[-0.03, 0.056], [0.03, 0.056], [0.018, 0.165], [-0.018, 0.165]], 0.022, 0.003), M(sx * 0.078, 0, -0.08), { zones: [Z.alu] })
    bCart.add(box(0.030, 0.022, 0.055, 0.004), M(sx * 0.078, 0.172, -0.08), { zones: [Z.rubber] })
    // Боковые проушины зацепа резинового амортизатора
    bCart.add(cyl(0.012, 0.022, 10, 0.002), mul(M(sx * 0.112, 0.015, 0.12), AX), { zones: [Z.alu] })
  }
  // Центральный стартовый упор-штырь под крюк фюзеляжа БПЛА + замок спуска
  bCart.add(prism([[-0.025, 0.056], [0.035, 0.056], [0.022, 0.142], [-0.015, 0.142]], 0.020, 0.003), M(0, 0, 0.11), { zones: [Z.red] })
  screws(bCart, IDM, [[-0.07, 0.060, -0.14], [0.07, 0.060, -0.14], [-0.07, 0.060, 0.14], [0.07, 0.060, 0.14]], V(0, 1, 0), 0.9, Z.alu, rnd)

  // 5) Растяжимые резиновые жгуты (единичной длины 1 м от 0 до -1 вдоль Z, масштабируются по Z от переднего шкива до тележки!)
  const bBungee = new Bucket()
  bBungee.add(cyl(0.009, 1.0, 8), mul(M(0, 0, -0.5), AZ), { zones: [Z.bungee] })
  const bungeeGeo = bBungee.build()

  const meshes = []
  const mkMesh = (g, parent, name, shadow = true) => {
    const m = new T.Mesh(g, mat)
    m.name = name; m.castShadow = shadow; m.receiveShadow = true
    parent.add(m); meshes.push(m); return m
  }
  const mRail = mkMesh(bRail.build(), railPivot, 'catapult__rail_mesh')
  const mLegs = mkMesh(bLegs.build(), legsG, 'catapult__legs_mesh')
  const mWinch = mkMesh(bWinch.build(), winchG, 'catapult__winch_mesh')
  const mCart = mkMesh(bCart.build(), cartG, 'catapult__cart_mesh')
  const mBungL = mkMesh(bungeeGeo, bungeeLG, 'catapult__bungee_L_mesh', false)
  const mBungR = mkMesh(bungeeGeo, bungeeRG, 'catapult__bungee_R_mesh', false)

  // Ход тележки по рельсе: от -1.32 до +1.28 (ход 2.60 м)
  const Z_START = -1.32, Z_END = 1.28, TRAVEL = Z_END - Z_START
  function update(dist = 0, t = 0, o = {}) {
    const posM = o.pos !== undefined ? Math.max(0, Math.min(1, o.pos)) * TRAVEL : Math.max(0, Math.min(TRAVEL, dist))
    const cz = Z_START + posM
    cartG.position.set(0, 0, cz)
    // Длина растянутого жгута от переднего шкива (z=1.62) до проушины тележки (cz + 0.12)
    const len = Math.max(0.18, 1.62 - (cz + 0.12))
    mBungL.scale.set(1, 1, len)
    mBungR.scale.set(1, 1, len)
  }
  update(0, 0)

  // Разнесённый вид по 5 узлам
  const explodeParts = [
    [railG,  [0,  0.24,  0.00]],
    [legsG,  [0,  0.00,  0.00]],
    [winchG, [0,  0.02, -0.35]]
  ]
  const basePos = explodeParts.map(([g]) => g.position.clone())
  function explode(f = 0) {
    const k = Math.max(0, Math.min(1, f))
    for (let i = 0; i < explodeParts.length; i++) {
      const [g, d] = explodeParts[i], b = basePos[i]
      g.position.set(b.x + d[0] * k, b.y + d[1] * k, b.z + d[2] * k)
    }
    cartG.position.y = 0.24 * k
  }

  root.updateMatrixWorld(true)
  const bb = new T.Box3().setFromObject(root)
  const sz = bb.getSize(new T.Vector3())
  let tris = 0
  for (const m of meshes) tris += m.geometry.attributes.position.count / 3

  const pulleyAnchor = new T.Object3D(); pulleyAnchor.name = 'catapult__pulley'; pulleyAnchor.position.set(0, 0.02, 1.64); railPivot.add(pulleyAnchor)
  const nodes = { rail: railG, legs: legsG, winch: winchG, cart: cartG, pulley: pulleyAnchor, bungeeL: bungeeLG, bungeeR: bungeeRG }
  const systems = {
    control:  [mWinch],
    sensor:   [],
    actuator: [mCart, mBungL, mBungR],
    comms:    [],
    body:     [mRail, mLegs]
  }
  const labels = [
    { node: cartG,        title: 'Стартовая тележка',    text: 'разгоняет БПЛА по рельсе',     system: 'actuator', kz: 'Ұшыру арбашасы',      en: 'Launch carriage' },
    { node: bungeeLG,     title: 'Резиновый амортизатор', text: 'накопитель энергии разгона',  system: 'actuator', kz: 'Резеңке амортизатор', en: 'Bungee shock cord' },
    { node: railG,        title: 'Направляющая рельса',  text: 'задаёт угол взлёта без ВПП',  system: 'body',     kz: 'Бағыттаушы рельс',    en: 'Launch rail' },
    { node: winchG,       title: 'Натяжитель и спуск',   text: 'взведение и пуск педалью',    system: 'control',  kz: 'Тартқыш және іске қосу', en: 'Tension winch & trigger' }
  ]

  return {
    root, update, nodes, labels, explode, systems,
    size: [+sz.x.toFixed(3), +sz.y.toFixed(3), +sz.z.toFixed(3)],
    tris: Math.round(tris),
    draws: meshes.length,
    source: 'рис. 7.6 + типовая рельсовая катапульта БПЛА класса Sapsan 3000 (условно)'
  }
}

// ============================================================================
// 3. ПОСАДОЧНЫЙ ПАРАШЮТ (makeParachute)
// ============================================================================
export function makeParachute(opts = {}) {
  const mat = sapsanMat('sapsan-para-v2', 0, 0.0, 0.0)
  mat.side = T.DoubleSide // тонкая ткань купола видна и изнутри!

  const root = new T.Group(); root.name = 'parachute'
  const harnessG = new T.Group(); harnessG.name = 'parachute__harness'; root.add(harnessG)
  const linesG = new T.Group(); linesG.name = 'parachute__lines'; root.add(linesG)
  const canopyG = new T.Group(); canopyG.name = 'parachute__canopy'; root.add(canopyG)

  // Параметры полностью раскрытого купола (диаметр ~2.1 м, высота строп ~1.85 м)
  const N_GORES = 10
  const R_MAX = 1.05
  const H_LINES = 1.85
  const H_DOME = 0.68

  // 1) Узел крепления и вертлюг в (0, 0, 0)
  const bHarn = new Bucket()
  bHarn.add(lathe([[0.010, 0], [0.016, 0, 1], [0.016, 0.022, 1], [0.010, 0.022]], 12), IDM, { zones: [Z.steelDk] })
  bHarn.add(cyl(0.014, 0.042, 12, 0.003), M(0, 0.042, 0), { zones: [Z.alu] })
  bHarn.add(box(0.032, 0.14, 0.012, 0.003), M(0, 0.125, 0), { zones: [Z.olive] })

  // 2) Стропы (10 строп от вертлюга y=0.18 до кромки купола на радиусе R_MAX и высоте H_LINES)
  const bLines = new Bucket()
  for (let i = 0; i < N_GORES; i++) {
    const a = (i / N_GORES) * TAU
    const topP = [Math.cos(a) * R_MAX * 0.99, H_LINES, Math.sin(a) * R_MAX * 0.99]
    const botP = [Math.cos(a) * 0.018, 0.18, Math.sin(a) * 0.018]
    bLines.add(strutGeo(botP, topP, 0.0028, 5), IDM, { zones: [Z.cord] })
  }

  // 3) Купол парашюта: гладкие 10 фестонных клиньев (gores) с чередованием красных и светлых полос и полюсным отверстием
  const bCanopy = new Bucket()
  const RINGS = 10
  const subPerGore = 4
  const totalSegs = N_GORES * subPerGore
  const ringPts = [], ringNors = []
  for (let r = 0; r <= RINGS; r++) {
    const t = r / RINGS
    const phi = t * (PI * 0.46)
    const baseR = Math.cos(phi) * R_MAX
    const baseY = H_LINES + Math.sin(phi) * H_DOME
    const arr = [], narr = []
    for (let j = 0; j < totalSegs; j++) {
      const gorePhase = (j % subPerGore) / subPerGore
      const billow = Math.sin(gorePhase * PI) * 0.042 * (1 - t * 0.65)
      const a = (j / totalSegs) * TAU
      const rad = baseR + billow
      arr.push([Math.cos(a) * rad, baseY + billow * 0.32, Math.sin(a) * rad])
      // Плавная аналитическая нормаль купола
      const nx = Math.cos(a) * Math.cos(phi), ny = Math.sin(phi) * (R_MAX / H_DOME), nz = Math.sin(a) * Math.cos(phi)
      const nl = Math.hypot(nx, ny, nz) || 1
      narr.push([nx / nl, ny / nl, nz / nl])
    }
    ringPts.push(arr); ringNors.push(narr)
  }
  for (let r = 0; r < RINGS; r++) {
    const r0 = ringPts[r], r1 = ringPts[r + 1]
    const n0 = ringNors[r], n1 = ringNors[r + 1]
    for (let j = 0; j < totalSegs; j++) {
      const jn = (j + 1) % totalSegs
      const gore = Math.floor(j / subPerGore)
      const zCol = (gore % 2 === 0) ? Z.canopyA : Z.canopyB
      const p00 = r0[j], p01 = r0[jn], p10 = r1[j], p11 = r1[jn]
      const k00 = n0[j], k01 = n0[jn], k10 = n1[j], k11 = n1[jn]
      const g = geo(
        [...p00, ...p10, ...p11, ...p00, ...p11, ...p01],
        [0, 0, 0, 0, 0, 0],
        null,
        [...k00, ...k10, ...k11, ...k00, ...k11, ...k01]
      )
      bCanopy.add(g, IDM, { zones: [zCol] })
    }
  }
  // Нижняя усилительная лента (кромка юбки купола) и окантовка полюсного отверстия
  for (let i = 0; i < N_GORES; i++) {
    const a0 = (i / N_GORES) * TAU, a1 = ((i + 1) / N_GORES) * TAU
    bCanopy.add(strutGeo([Math.cos(a0) * R_MAX, H_LINES, Math.sin(a0) * R_MAX], [Math.cos(a1) * R_MAX, H_LINES, Math.sin(a1) * R_MAX], 0.008, 6), IDM, { zones: [Z.olive] })
    const rTop = Math.cos(PI * 0.46) * R_MAX, yTop = H_LINES + Math.sin(PI * 0.46) * H_DOME
    bCanopy.add(strutGeo([Math.cos(a0) * rTop, yTop, Math.sin(a0) * rTop], [Math.cos(a1) * rTop, yTop, Math.sin(a1) * rTop], 0.007, 6), IDM, { zones: [Z.olive] })
  }

  const meshes = []
  const mkMesh = (bucket, parent, name, shadow = true) => {
    const m = new T.Mesh(bucket.build(), mat)
    m.name = name; m.castShadow = shadow; m.receiveShadow = true
    parent.add(m); meshes.push(m); return m
  }
  const mHarn = mkMesh(bHarn, harnessG, 'parachute__harness_mesh', false)
  const mLines = mkMesh(bLines, linesG, 'parachute__lines_mesh', false)
  const mCanopy = mkMesh(bCanopy, canopyG, 'parachute__canopy_mesh', true)

  // Чистая функция состояния: open ∈ [0..1] плавно раскрывает стропы и наполняет купол!
  function update(dist = 0, t = 0, o = {}) {
    const open = Math.max(0, Math.min(1, o.open ?? 1))
    // Фаза вытягивания строп (0 -> 0.4) и фаза наполнения купола (0.2 -> 1.0)
    const stretch = Math.min(1, open / 0.42)
    const inflate = Math.max(0, Math.min(1, (open - 0.15) / 0.85))
    const smoothInf = inflate * inflate * (3 - 2 * inflate)

    const radScale = 0.07 + 0.93 * smoothInf
    const yScale = 0.16 + 0.84 * stretch
    // Лёгкое «дыхание» и маятниковое покачивание купола на спуске
    const breath = 1 + 0.018 * smoothInf * Math.sin(t * 2.4)
    linesG.scale.set(radScale * breath, yScale, radScale * breath)
    canopyG.scale.set(radScale * breath, yScale, radScale * breath)
    const sway = 0.05 * smoothInf
    root.rotation.z = sway * Math.sin(t * 1.15)
    root.rotation.x = sway * 0.6 * Math.cos(t * 0.85)
  }
  update(0, 0, { open: 1 })

  function explode(f = 0) {
    const k = Math.max(0, Math.min(1, f))
    canopyG.position.y = 0.42 * k
    linesG.position.y = 0.14 * k
    harnessG.position.y = -0.18 * k
  }

  root.updateMatrixWorld(true)
  const bb = new T.Box3().setFromObject(root)
  const sz = bb.getSize(new T.Vector3())
  let tris = 0
  for (const m of meshes) tris += m.geometry.attributes.position.count / 3

  const apexAnchor = new T.Object3D(); apexAnchor.name = 'parachute__apex'; apexAnchor.position.set(0, H_LINES + H_DOME, 0); canopyG.add(apexAnchor)
  const nodes = { harness: harnessG, lines: linesG, canopy: canopyG, apex: apexAnchor }
  const systems = {
    control:  [mHarn],
    sensor:   [],
    actuator: [mCanopy, mLines],
    comms:    [],
    body:     []
  }
  const labels = [
    { node: apexAnchor, title: 'Купол парашюта',  text: 'тормозит БПЛА при посадке', system: 'actuator', kz: 'Парашют күмбезі',   en: 'Parachute canopy' },
    { node: linesG,     title: 'Стропы подвески', text: 'распределяют нагрузку',     system: 'actuator', kz: 'Аспа стропалары',   en: 'Suspension lines' },
    { node: harnessG,   title: 'Вертлюг и фал',   text: 'крепление к фюзеляжу БПЛА', system: 'control',  kz: 'Бекіту торабы',     en: 'Swivel harness' }
  ]

  return {
    root, update, nodes, labels, explode, systems,
    size: [+sz.x.toFixed(3), +sz.y.toFixed(3), +sz.z.toFixed(3)],
    tris: Math.round(tris),
    draws: meshes.length,
    source: 'рис. 7.6 + типовой посадочный парашют БПЛА (условно)'
  }
}
