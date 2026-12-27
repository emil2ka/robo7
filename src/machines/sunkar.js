// БПЛА «Сункар-3» (код sunkar, рис. 7.5, РК) — процедурная 3D-модель.
// Авторская реконструкция по учебнику и открытым фото (семейство Иркут-3 / Сункар-3), не заводской чертёж.
// Оси: Y вверх, +Z вперёд, центр масс в (0,0,0), метры.
// Размах крыла ~2,00 м, длина ~1,08 м, высота ~0,32 м. Без шасси, одна балка, Т-оперение, толкающий 2-лопастный винт.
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
const cyl = (r, h, segs = 12, ch = 0) => lathe(
  ch ? [[0, -h / 2], [r - ch, -h / 2, 1], [r, -h / 2 + ch, 1], [r, h / 2 - ch, 1], [r - ch, h / 2, 1], [0, h / 2]]
     : [[0, -h / 2], [r, -h / 2, 1], [r, h / 2, 1], [0, h / 2]],
  segs
)

// Универсальный лофт по сечениям с автоматической гарантией внешних нормалей (по знаковому объёму)
function loft(rings, cap0 = true, cap1 = true, edgeFlags = null) {
  const nR = rings.length, nP = rings[0].length
  const centroid = ring => {
    const c = [0, 0, 0]
    for (const p of ring) { c[0] += p[0]; c[1] += p[1]; c[2] += p[2] }
    return [c[0] / nP, c[1] / nP, c[2] / nP]
  }
  // Определяем ориентацию обхода колец: сравниваем нормали стенок с вектором от центроида кольца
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
      const mx = (a[0] + b[0] + c[0]) / 3 - cm[0]
      const my = (a[1] + b[1] + c[1]) / 3 - cm[1]
      const mz = (a[2] + b[2] + c[2]) / 3 - cm[2]
      orientSum += nx * mx + ny * my + nz * mz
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

// Профиль NACA 2412: z_norm +0.5 (передняя кромка) .. -0.5 (задняя)
function airfoil2D(nHalf = 14, thick = 0.125, camber = 0.022, cutAft = 0) {
  const xEnd = 1 - cutAft
  const upper = [], lower = []
  for (let i = 0; i <= nHalf; i++) {
    const u = 0.5 * (1 - Math.cos(PI * i / nHalf)) * xEnd
    const yt = 5 * thick * (0.2969 * Math.sqrt(Math.max(0, u)) - 0.1260 * u - 0.3516 * u * u + 0.2843 * u * u * u - 0.1015 * u * u * u * u)
    const p = 0.4
    const yc = u < p ? (camber / (p * p)) * (2 * p * u - u * u) : (camber / ((1 - p) * (1 - p))) * ((1 - 2 * p) + 2 * p * u - u * u)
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
// Приглушённый авиационный светло-серый композит (читается объём и расшивка)
const Z = {
  body:    { color: C(0xa2aab2), mr: [0.06, 0.46] },
  bodyLt:  { color: C(0xb0b7be), mr: [0.05, 0.42] },
  bodyDk:  { color: C(0x666e76), mr: [0.10, 0.54] },
  radome:  { color: C(0x5a6169), mr: [0.06, 0.40] },   // носовой радиопрозрачный обтекатель
  lead:    { color: C(0x7d858d), mr: [0.14, 0.42] },   // противоабразивная полоса передней кромки
  trim:    { color: C(0x434950), mr: [0.14, 0.56] },
  carbon:  { color: C(0x1e2125), mr: [0.22, 0.36], weave: 1 },
  alu:     { color: C(0x989ea5), mr: [0.85, 0.28] },
  steelDk: { color: C(0x282c31), mr: [0.82, 0.38] },
  rubber:  { color: C(0x1a1b1d), mr: [0.02, 0.86], edge: 0 },
  hole:    { color: C(0x090a0c), mr: [0.00, 0.95], edge: 0 },
  pack:    { color: C(0x606753), mr: [0.02, 0.88] },
  glass:   { color: C(0x070a10) },
  ir:      { color: C(0x1c1522) }
}

const NOISE = `
float sk_h(vec3 p){p=fract(p*.3183099+vec3(.71,.113,.419));p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float sk_n(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
 return mix(mix(mix(sk_h(i),sk_h(i+vec3(1.,0.,0.)),f.x),mix(sk_h(i+vec3(0.,1.,0.)),sk_h(i+vec3(1.,1.,0.)),f.x),f.y),
  mix(mix(sk_h(i+vec3(0.,0.,1.)),sk_h(i+vec3(1.,0.,1.)),f.x),mix(sk_h(i+vec3(0.,1.,1.)),sk_h(i+vec3(1.,1.,1.)),f.x),f.y),f.z);}
`

function compositeMat() {
  const m = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.44, metalness: 0.06 })
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aMR;attribute float aEdge;varying vec3 sk_P,sk_N,sk_MR;varying float sk_E;\n')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nsk_P=position;sk_N=normal;sk_MR=aMR;sk_E=aEdge;')
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 sk_P,sk_N,sk_MR;varying float sk_E;\n' + NOISE)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float n1 = sk_n(sk_P * 14.0);
        float n2 = sk_n(sk_P * 52.0 + 3.1);
        diffuseColor.rgb *= 0.92 + 0.14 * n1;
        // Плетение углепластика на балке и лопастях винта
        float wv = sin(sk_P.z * 260.0) * sin((sk_P.x + sk_P.y) * 260.0);
        diffuseColor.rgb *= mix(1.0, 0.86 + 0.18 * step(0.0, wv), sk_MR.z);
        // Лёгкие эксплуатационные потёртости кромок и пыль на брюхе
        float wear = sk_E * smoothstep(0.42, 0.70, n2 * 0.7 + n1 * 0.3) * 0.38;
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(diffuseColor.rgb * 0.74, vec3(0.36, 0.38, 0.40), 0.38), wear);
        float belly = smoothstep(0.0, -0.85, sk_N.y) * smoothstep(0.32, 0.78, sk_n(sk_P * 9.0 + 1.7)) * 0.22;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.26, 0.23, 0.19), belly);
        float pR = clamp(sk_MR.y + (n2 - 0.5) * 0.10 + belly * 0.42 - wear * 0.08, 0.12, 0.96);
        float pM = sk_MR.x * (1.0 - belly * 0.7);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = pR;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = pM;')
  }
  m.customProgramCacheKey = () => 'sunkar-comp-v2'
  return m
}

function opticsMat() {
  return new T.MeshPhysicalMaterial({
    vertexColors: true, roughness: 0.05, metalness: 0.15,
    iridescence: 0.65, iridescenceIOR: 1.44, iridescenceThicknessMinimum: 240, iridescenceThicknessMaximum: 380,
    clearcoat: 0.7, clearcoatRoughness: 0.04
  })
}

let SCREW = null
function screws(B, m, pts, dir, s = 1, zone = Z.steelDk, rnd = Math.random) {
  const head = SCREW || (SCREW = lathe([[0, 0], [.0030, 0, 1], [.0030, .0013, 1], [.0020, .0020, 1], [0, .0020]], 6, true))
  const d = dir.clone().transformDirection(m)
  for (const p of pts) B.add(head, onto(V(...p).applyMatrix4(m), d, s, rnd() * 2), { zones: [zone] })
}

// ---------- 1. Фюзеляж-гондола ----------
function buildFuselage(B, rnd) {
  // Обтекаемая композитная гондола: от острого носа +0.47 до среза балки -0.175
  const stations = [
    [ 0.470, 0.004, -0.008, -0.015, 0.00],
    [ 0.456, 0.017,  0.004, -0.025, 0.10],
    [ 0.425, 0.034,  0.022, -0.040, 0.18],
    [ 0.375, 0.048,  0.040, -0.052, 0.25],
    [ 0.305, 0.058,  0.054, -0.058, 0.32],
    [ 0.205, 0.064,  0.062, -0.060, 0.36],
    [ 0.085, 0.064,  0.064, -0.059, 0.36],
    [-0.020, 0.058,  0.062, -0.054, 0.30],
    [-0.100, 0.045,  0.054, -0.047, 0.20],
    [-0.155, 0.028,  0.038, -0.041, 0.10],
    [-0.178, 0.015,  0.008, -0.038, 0.05]
  ]
  const N = 24
  const rings = stations.map(([z, rx, yt, yb, fb]) => {
    const yc = (yt + yb) * 0.5, ry = (yt - yb) * 0.5
    const r = []
    for (let i = 0; i < N; i++) {
      const a = i / N * TAU
      const ca = Math.cos(a), sa = Math.sin(a)
      let x = rx * ca
      let y = yc + ry * sa
      if (sa < -0.35 && fb > 0) {
        const k = (-sa - 0.35) / 0.65
        y += k * k * ry * 0.20 * fb
      }
      // Плоская врезка на спине в зоне люка парашюта
      if (sa > 0.68 && z < 0.27 && z > 0.11) {
        const k = (sa - 0.68) / 0.32
        y -= k * k * ry * 0.16
      }
      r.push([x, y, z])
    }
    return r
  })
  const fuseFn = (col, v) => {
    if (v.z > 0.422) return Z.radome.color
    if (Math.abs(v.z - 0.422) < 0.0022 || Math.abs(v.z - 0.10) < 0.002) return [col[0] * 0.72, col[1] * 0.72, col[2] * 0.72]
    return col
  }
  B.add(loft(rings, true, true), IDM, { zones: [Z.body], fn: fuseFn })

  // Усиленный нижний киль-лыжа для посадки без шасси
  B.add(prism([
    [-0.105, -0.060], [0.165, -0.063], [0.220, -0.059], [0.200, -0.052], [-0.115, -0.046]
  ], 0.032, 0.004), IDM, { zones: [Z.bodyDk] })
  B.add(box(0.018, 0.0035, 0.24, 0.0012), M(0, -0.0635, 0.035), { zones: [Z.rubber] })

  // Врезанный отсек парашюта (под крышкой nodes.hatch) — аккуратно вписан в ширину верхней грани
  B.add(box(0.056, 0.008, 0.132, 0.002), M(0, 0.057, 0.194), { zones: [Z.trim] })
  B.add(box(0.048, 0.008, 0.120, 0.0015), M(0, 0.058, 0.194), { zones: [Z.hole] })
  B.add(box(0.042, 0.013, 0.106, 0.005), M(0, 0.056, 0.194), { zones: [Z.pack] })
  B.add(box(0.044, 0.0025, 0.014, 0.001), M(0, 0.0625, 0.194), { zones: [Z.trim] })

  // Обтекаемый пилон-зализ крыла и мотогондолы (плавный лофт, без грубых выступов)
  const pylonStations = [
    [ 0.110, 0.038, 0.048, 0.072],
    [ 0.060, 0.046, 0.050, 0.088],
    [-0.030, 0.044, 0.050, 0.092],
    [-0.095, 0.034, 0.048, 0.112],
    [-0.168, 0.025, 0.064, 0.114]
  ]
  const pRings = pylonStations.map(([z, rx, yb, yt]) => {
    const yc = (yt + yb) * 0.5, ry = (yt - yb) * 0.5, ring = []
    for (let i = 0; i < 16; i++) {
      const a = i / 16 * TAU
      ring.push([rx * Math.cos(a), yc + ry * Math.sin(a), z])
    }
    return ring
  })
  B.add(loft(pRings, true, true), IDM, { zones: [Z.body] })

  // Воздухозаборник охлаждения электродвигателя сверху мотогондолы
  B.add(prism([[-0.120, 0.106], [-0.065, 0.106], [-0.075, 0.122], [-0.125, 0.118]], 0.022, 0.003), IDM, { zones: [Z.bodyDk] })
  B.add(box(0.016, 0.008, 0.004, 0.001), M(0, 0.114, -0.066), { zones: [Z.hole] })

  // Боковые детали фюзеляжа: воздухозаборники электроники + сервисные лючки + болты
  for (const s of [1, -1]) {
    B.add(prism([[-0.055, -0.004], [0.028, -0.001], [0.022, 0.014], [-0.055, 0.015]], 0.011, 0.0025), M(s * 0.060, 0.016, 0.03), { zones: [Z.bodyDk] })
    B.add(box(0.006, 0.010, 0.004, 0.001), M(s * 0.060, 0.021, 0.054), { zones: [Z.hole] })
    // Сервисный лючок заподлицо
    B.add(box(0.003, 0.036, 0.086, 0.0012), M(s * 0.063, -0.002, 0.165), { zones: [Z.bodyLt] })
    screws(B, IDM, [
      [s * 0.0645,  0.012, 0.130], [s * 0.0645,  0.012, 0.200],
      [s * 0.0645, -0.016, 0.130], [s * 0.0645, -0.016, 0.200]
    ], V(s, 0, 0), 0.8, Z.steelDk, rnd)
  }

  // Трубка Пито на правом борту носа
  B.add(box(0.012, 0.006, 0.016, 0.0015), M(0.038, 0.000, 0.372), { zones: [Z.alu] })
  B.add(cyl(0.0020, 0.068, 8, 0.0004), mul(M(0.046, 0.000, 0.404), AZ), { zones: [Z.alu] })
  B.add(cyl(0.0011, 0.008, 6), mul(M(0.046, 0.000, 0.440), AZ), { zones: [Z.hole] })

  // Хомут крепления хвостовой балки сзади гондолы
  B.add(lathe([[0, 0], [0.0195, 0, 1], [0.0195, 0.024, 1], [0.0160, 0.030, 1], [0, 0.030]], 16), mul(M(0, -0.026, -0.174), M(0, 0, 0, -PI / 2)), { zones: [Z.alu] })
  screws(B, IDM, [[-0.013, -0.012, -0.186], [0.013, -0.012, -0.186]], V(0, 1, 0), 0.85, Z.steelDk, rnd)
  // Болты крепления центроплана сверху
  screws(B, IDM, [[-0.026, 0.088, 0.04], [0.026, 0.088, 0.04], [-0.026, 0.090, -0.04], [0.026, 0.090, -0.04]], V(0, 1, 0), 0.85, Z.steelDk, rnd)
}

// ---------- 2. Крышка отсека парашюта (nodes.hatch) ----------
function buildHatch(B, rnd) {
  // Обтекаемая выпуклая крышка вровень с контуром спины фюзеляжа (пивот на задней петле z=0)
  const hRings = [
    [0.000, 0.026, 0.004],
    [0.015, 0.027, 0.007],
    [0.065, 0.027, 0.008],
    [0.115, 0.025, 0.006],
    [0.130, 0.022, 0.003]
  ].map(([lz, hw, ht]) => [
    [-hw, 0.000, lz], [-hw * 0.92, ht * 0.72, lz], [-hw * 0.45, ht, lz],
    [ hw * 0.45, ht, lz], [ hw * 0.92, ht * 0.72, lz], [ hw, 0.000, lz],
    [ hw * 0.85, -0.002, lz], [-hw * 0.85, -0.002, lz]
  ])
  B.add(loft(hRings, true, true), IDM, { zones: [Z.bodyLt] })
  // Петли сзади и замок-защёлка спереди
  for (const s of [-1, 1]) B.add(cyl(0.0024, 0.011, 8), mul(M(s * 0.017, 0.002, 0.002), AX), { zones: [Z.steelDk] })
  B.add(box(0.013, 0.003, 0.010, 0.001), M(0, 0.0068, 0.118), { zones: [Z.steelDk] })
  screws(B, IDM, [[-0.018, 0.007, 0.018], [0.018, 0.007, 0.018], [-0.017, 0.0065, 0.112], [0.017, 0.0065, 0.112]], V(0, 1, 0), 0.65, Z.steelDk, rnd)
}

// ---------- 3. Прямое крыло большого удлинения (размах ровно 2.00 м) ----------
const WING_Z_LEAD = 0.104
const WING_DIH = 0.036 // наклон V-образности (рад ≈ 2.06°)
const wingY = ax => 0.070 + ax * WING_DIH
// Прямое крыло постоянной хорды 0.204 м по зоне центроплана и элеронов, плавное сужение на законцовке
const wingChord = ax => ax <= 0.88 ? 0.204 : 0.204 - (ax - 0.88) / 0.12 * 0.112
const wingZLead = ax => ax <= 0.88 ? WING_Z_LEAD : WING_Z_LEAD - (ax - 0.88) / 0.12 * 0.082

function buildWingHalf(B, side, rnd) {
  const fullProf = airfoil2D(14, 0.125, 0.024, 0)
  const cutProf  = airfoil2D(14, 0.125, 0.024, 0.27)

  const ringAt = (x, prof, dyExtra = 0, scaleY = 1, rotZ = 0) => {
    const ax = Math.abs(x), c = wingChord(ax), y0 = wingY(ax) + dyExtra
    const zMid = wingZLead(ax) - c * 0.5
    const cr = Math.cos(rotZ), sr = Math.sin(rotZ)
    return prof.map(([zn, yn]) => {
      const lz = zn * c, ly = yn * c * scaleY
      return [x - ly * sr, y0 + ly * cr, zMid + lz]
    })
  }

  const wingColorFn = (col, v) => {
    const ax = Math.abs(v.x)
    const distFromLead = wingZLead(ax) - v.z
    if (distFromLead < 0.020 && ax > 0.055 && ax < 0.96) return Z.lead.color
    if (Math.abs(ax - 0.055) < 0.0025 || Math.abs(ax - 0.455) < 0.0018) return [col[0] * 0.72, col[1] * 0.72, col[2] * 0.72]
    return col
  }

  // Внутренняя секция |x| = 0.00 .. 0.455
  const xsIn = [0.00, 0.055, 0.24, 0.455]
  B.add(loft(xsIn.map(ax => ringAt(side * ax, fullProf)), true, true), IDM, { zones: [Z.bodyLt], fn: wingColorFn })

  // Средняя секция с прямым ровным вырезом под элерон |x| = 0.455 .. 0.875
  const xsMid = [0.455, 0.665, 0.875]
  B.add(loft(xsMid.map(ax => ringAt(side * ax, cutProf)), true, true), IDM, { zones: [Z.bodyLt], fn: wingColorFn })

  // Сужающаяся аэродинамическая законцовка (плавный винглет) |x| = 0.875 .. 1.000
  const tipStations = [
    [0.875, 0.000, 1.00, 0.00],
    [0.925, 0.002, 0.92, 0.06],
    [0.962, 0.011, 0.78, 0.30],
    [0.986, 0.027, 0.60, 0.68],
    [0.999, 0.044, 0.36, 1.05]
  ]
  B.add(loft(tipStations.map(([ax, dy, sy, rz]) => ringAt(side * ax, fullProf, dy, sy, side * rz)), true, true), IDM, { zones: [Z.bodyLt], fn: wingColorFn })

  // Обтекатель сервопривода элерона снизу крыла + стальная тяга к качалке элерона
  const sx = side * 0.65, axS = 0.65, cS = wingChord(axS)
  const sy = wingY(axS) - 0.007, sz = WING_Z_LEAD - cS * 0.56
  B.add(prism([[-0.026, -0.010], [0.024, -0.006], [0.028, 0.002], [-0.026, 0.002]], 0.015, 0.0025), M(sx, sy, sz), { zones: [Z.bodyDk] })
  B.add(cyl(0.0013, 0.044, 6), mul(M(sx, sy - 0.0055, sz - 0.036), AZ), { zones: [Z.alu] })

  // Петли элерона внутри щели
  for (const ax of [0.51, 0.82]) {
    const c = wingChord(ax), zH = WING_Z_LEAD - c * 0.74, yH = wingY(ax) + 0.003
    B.add(box(0.0035, 0.0045, 0.011, 0.0008), M(side * ax, yH, zH), { zones: [Z.steelDk] })
  }
  screws(B, IDM, [
    [sx - 0.014, sy - 0.001, sz + 0.015], [sx + 0.014, sy - 0.001, sz + 0.015],
    [sx - 0.014, sy - 0.001, sz - 0.015], [sx + 0.014, sy - 0.001, sz - 0.015]
  ], V(0, -1, 0), 0.55, Z.steelDk, rnd)
}

// ---------- 4. Элерон (пивот в оси петли, выровнен по V-образности крыла) ----------
function buildAileron(B, side) {
  const len = 0.412, c = 0.052, t = c * 0.165
  const mkRing = lx => [
    [lx,  t * 0.55,  0.0025],
    [lx,  t * 0.70, -0.003],
    [lx,  t * 0.42, -c * 0.45],
    [lx,  0.0012,   -c],
    [lx, -0.0012,   -c],
    [lx, -t * 0.25, -c * 0.45],
    [lx, -t * 0.50, -0.003],
    [lx, -t * 0.38,  0.0025]
  ]
  B.add(loft([mkRing(-len / 2), mkRing(len / 2)], true, true), IDM, { zones: [Z.body] })
  const hornX = side > 0 ? (0.65 - 0.665) : -(0.65 - 0.665)
  B.add(prism([[-0.015, -0.013], [-0.002, -0.013], [0.001, -0.003], [-0.018, -0.003]], 0.0028, 0.0006), M(hornX, 0, 0), { zones: [Z.steelDk] })
}

// ---------- 5. Толкающий мотор и 2-лопастный винт ----------
function buildMotorPod(B, rnd) {
  const m = mul(M(0, 0.090, -0.168), M(0, 0, 0, -PI / 2))
  B.add(cyl(0.021, 0.006, 16, 0.0015), m, { zones: [Z.alu] })
  B.add(lathe([[0, 0.003], [0.018, 0.003, 1], [0.019, 0.007, 1], [0.019, 0.024, 1], [0.0165, 0.028, 1], [0.006, 0.028]], 18), m, { zones: [Z.steelDk] })
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * TAU
    B.add(box(0.0028, 0.015, 0.0028, 0.0005), mul(m, M(Math.cos(a) * 0.019, 0.015, Math.sin(a) * 0.019, 0, -a)), { zones: [Z.alu] })
  }
  B.add(cyl(0.0038, 0.020, 10), mul(m, M(0, 0.030, 0)), { zones: [Z.alu] })
  for (let i = 0; i < 4; i++) {
    const a = i / 4 * TAU + PI / 4
    screws(B, IDM, [[Math.cos(a) * 0.0155, 0.090 + Math.sin(a) * 0.0155, -0.171]], V(0, 0, -1), 0.7, Z.steelDk, rnd)
  }
}

function buildPropeller(B) {
  // Пивот nodes.prop в (0, 0.090, -0.200), ось вращения Z
  B.add(lathe([[0, 0], [0.0155, 0, 1], [0.015, 0.008], [0.011, 0.022], [0.0045, 0.032], [0, 0.034]], 18), M(0, 0, 0.005, -PI / 2), { zones: [Z.alu] })
  B.add(cyl(0.007, 0.015, 12, 0.0015), M(0, 0, 0.002, PI / 2), { zones: [Z.steelDk] })
  const bladeProf = [
    [-0.5, 0.00], [-0.2, 0.08], [0.15, 0.10], [0.45, 0.04], [0.5, 0.0],
    [0.45, -0.02], [0.15, -0.03], [-0.2, -0.03], [-0.5, -0.01]
  ]
  const stations = [
    [0.013, 0.012, 0.50],
    [0.030, 0.020, 0.42],
    [0.056, 0.023, 0.30],
    [0.082, 0.018, 0.21],
    [0.098, 0.012, 0.16],
    [0.102, 0.005, 0.14]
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

// ---------- 6. Одна хвостовая балка + Т-оперение ----------
function buildTailBoomAndFin(B, rnd) {
  const boom = lathe([
    [0, 0], [0.0140, 0, 1], [0.0132, 0.12], [0.0118, 0.25], [0.0104, 0.34, 1], [0, 0.34]
  ], 16)
  B.add(boom, mul(M(0, -0.026, -0.172), M(0, 0, 0, -PI / 2)), { zones: [Z.carbon] })

  // Зализ стыка балки и киля + нижний защитный гребень
  B.add(prism([[-0.515, -0.038], [-0.415, -0.038], [-0.400, -0.013], [-0.515, -0.013]], 0.022, 0.005), IDM, { zones: [Z.body] })
  B.add(prism([[-0.515, -0.062], [-0.462, -0.058], [-0.422, -0.034], [-0.515, -0.034]], 0.007, 0.002), IDM, { zones: [Z.bodyDk] })

  // Вертикальный киль: вертикальная ось петли руля ровно на z = -0.512 (без клиновидного зазора!)
  const finProf = airfoil2D(10, 0.11, 0, 0.34)
  const finZCut = -0.510
  const finStations = [
    [-0.020, 0.146],
    [ 0.045, 0.130],
    [ 0.115, 0.114],
    [ 0.170, 0.102]
  ]
  B.add(loft(finStations.map(([y, c]) => {
    // Задний срез профиля на u = 0.66 -> zn = -0.16, значит zCut = zMid - 0.16*c => zMid = finZCut + 0.16*c
    const zMid = finZCut + 0.16 * c
    return finProf.map(([zn, xn]) => [xn * c, y, zMid + zn * c])
  }), true, true), IDM, { zones: [Z.body] })

  // Верхний Т-образный обтекатель стыка киля и стабилизатора
  B.add(prism([[-0.542, 0.164], [-0.456, 0.164], [-0.464, 0.183], [-0.538, 0.183]], 0.018, 0.004), IDM, { zones: [Z.bodyLt] })

  // Горизонтальный стабилизатор: ровная линия петли руля высоты ровно на z = -0.534!
  const stabProf = airfoil2D(10, 0.10, 0, 0.34)
  const stabZCut = -0.534
  const stabStations = [
    [-0.230, 0.072],
    [-0.175, 0.092],
    [-0.015, 0.104],
    [ 0.015, 0.104],
    [ 0.175, 0.092],
    [ 0.230, 0.072]
  ]
  B.add(loft(stabStations.map(([x, c]) => {
    const zMid = stabZCut + 0.16 * c
    return stabProf.map(([zn, yn]) => [x, 0.175 + yn * c, zMid + zn * c])
  }), true, true), IDM, { zones: [Z.bodyLt] })

  // Петли рулей внутри щелей + сервопривод киля и тяга
  for (const y of [0.02, 0.13]) B.add(box(0.005, 0.004, 0.010, 0.0008), M(0, y, -0.512), { zones: [Z.steelDk] })
  for (const x of [-0.14, 0.14]) B.add(box(0.004, 0.004, 0.009, 0.0008), M(x, 0.175, -0.536), { zones: [Z.steelDk] })
  B.add(box(0.009, 0.014, 0.026, 0.002), M(0.010, 0.014, -0.454), { zones: [Z.bodyDk] })
  B.add(cyl(0.0011, 0.052, 6), mul(M(0.012, 0.014, -0.488), AZ), { zones: [Z.alu] })
  screws(B, IDM, [[-0.010, 0.183, -0.495], [0.010, 0.183, -0.495]], V(0, 1, 0), 0.6, Z.steelDk, rnd)
}

function buildRudder(B) {
  const mkRing = (ly, c) => [
    [ 0.0040, ly,  0.002],
    [ 0.0052, ly, -0.003],
    [ 0.0030, ly, -c * 0.55],
    [ 0.0010, ly, -c],
    [-0.0010, ly, -c],
    [-0.0030, ly, -c * 0.55],
    [-0.0052, ly, -0.003],
    [-0.0040, ly,  0.002]
  ]
  B.add(loft([mkRing(-0.088, 0.044), mkRing(0.082, 0.034)], true, true), IDM, { zones: [Z.body] })
  B.add(box(0.012, 0.0035, 0.011, 0.0008), M(0.008, -0.060, -0.006), { zones: [Z.steelDk] })
}

function buildElevator(B) {
  const mkRing = (x, c) => [
    [x,  0.0036,  0.002],
    [x,  0.0048, -0.003],
    [x,  0.0028, -c * 0.55],
    [x,  0.0009, -c],
    [x, -0.0009, -c],
    [x, -0.0028, -c * 0.55],
    [x, -0.0048, -0.003],
    [x, -0.0036,  0.002]
  ]
  B.add(loft([
    mkRing(-0.215, 0.025), mkRing(-0.15, 0.033), mkRing(0, 0.035), mkRing(0.15, 0.033), mkRing(0.215, 0.025)
  ], true, true), IDM, { zones: [Z.body] })
  B.add(box(0.0028, 0.011, 0.012, 0.0006), M(0.016, -0.007, -0.005), { zones: [Z.steelDk] })
}

// ---------- 7. Гиростабилизированная камера на подвесе снизу ----------
function buildCamera(B, O, rnd) {
  B.add(box(0.046, 0.005, 0.046, 0.0015), M(0, -0.003, 0), { zones: [Z.steelDk] })
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    B.add(cyl(0.005, 0.009, 8, 0.001), M(sx * 0.016, -0.0095, sz * 0.016), { zones: [Z.rubber] })
  }
  B.add(cyl(0.020, 0.006, 16, 0.0012), M(0, -0.016, 0), { zones: [Z.steelDk] })
  B.add(box(0.064, 0.006, 0.022, 0.002), M(0, -0.021, 0), { zones: [Z.steelDk] })
  for (const s of [-1, 1]) {
    B.add(prism([[-0.011, -0.045], [0.011, -0.045], [0.011, -0.020], [-0.011, -0.020]], 0.006, 0.0018), M(s * 0.029, 0, 0), { zones: [Z.steelDk] })
    B.add(cyl(0.0065, 0.005, 12, 0.001), mul(M(s * 0.033, -0.045, 0), AX), { zones: [Z.alu] })
  }
  const bm = M(0, -0.045, 0, 0.16)
  B.add(lathe([
    [0, -0.025], [0.015, -0.023], [0.023, -0.015], [0.0255, -0.004, 1],
    [0.0255, 0.009, 1], [0.022, 0.019], [0.013, 0.024], [0, 0.025]
  ], 18), bm, { zones: [Z.bodyDk] })
  const lm = mul(bm, M(0.006, -0.002, 0.022), AZ)
  B.add(lathe([[0, 0], [0.0125, 0, 1], [0.0125, 0.007, 1], [0.009, 0.009]], 16), lm, { zones: [Z.steelDk] })
  B.add(lathe([[0.0095, 0.008], [0.0085, 0.004]], 16), lm, { zones: [Z.hole] })
  O.add(lathe([[0.0088, 0.005], [0, 0.0075]], 16), lm, { zones: [Z.glass] })
  const im = mul(bm, M(-0.010, 0.003, 0.021), AZ)
  B.add(lathe([[0, 0], [0.006, 0, 1], [0.006, 0.0055, 1], [0.0042, 0.0065]], 12), im, { zones: [Z.steelDk] })
  O.add(lathe([[0.0045, 0.004], [0, 0.0055]], 12), im, { zones: [Z.ir] })
  screws(B, bm, [[-0.015, 0.013, 0.017], [0.015, 0.013, 0.017]], V(0, 0, 1), 0.5, Z.alu, rnd)
}

// ---------- 8. Антенны связи и навигации ----------
function buildComms(B) {
  B.add(prism([[-0.088, -0.051], [-0.054, -0.051], [-0.070, -0.102], [-0.082, -0.102]], 0.0038, 0.0009), IDM, { zones: [Z.carbon] })
  B.add(cyl(0.0075, 0.0045, 10, 0.001), M(0, -0.053, -0.071), { zones: [Z.alu] })
  B.add(lathe([[0, 0], [0.016, 0, 1], [0.016, 0.0038, 1], [0.012, 0.0085], [0, 0.0095]], 16), M(0, 0.051, 0.312), { zones: [Z.bodyLt] })
  B.add(cyl(0.0013, 0.088, 6), M(0.018, 0.132, -0.105, -0.18), { zones: [Z.carbon] })
}

// ---------- сборка ----------
export function makeSunkar(opts = {}) {
  const rnd = rng(75)
  const matComp = compositeMat()
  const matOpt = opticsMat()

  const root = new T.Group(); root.name = 'sunkar'
  const bodyG = new T.Group(); bodyG.name = 'sunkar__body'; root.add(bodyG)
  const wingLG = new T.Group(); wingLG.name = 'sunkar__wing_L'; root.add(wingLG)
  const wingRG = new T.Group(); wingRG.name = 'sunkar__wing_R'; root.add(wingRG)
  const tailG = new T.Group(); tailG.name = 'sunkar__tail'; root.add(tailG)
  const motorG = new T.Group(); motorG.name = 'sunkar__motor'; root.add(motorG)
  const commsG = new T.Group(); commsG.name = 'sunkar__comms'; root.add(commsG)

  const hatchG = new T.Group(); hatchG.name = 'sunkar__hatch'; hatchG.position.set(0, 0.060, 0.130); bodyG.add(hatchG)
  const camG = new T.Group(); camG.name = 'sunkar__camera'; camG.position.set(0, -0.051, 0.305); root.add(camG)
  const propG = new T.Group(); propG.name = 'sunkar__prop'; propG.position.set(0, 0.090, -0.200); motorG.add(propG)

  // Элероны на оси петли выреза крыла с учётом V-образности (статическая опора петли + чистый шарнир X)
  const ailAx = 0.665, ailC = wingChord(ailAx), ailZ = WING_Z_LEAD - ailC * 0.745, ailY = wingY(ailAx) + 0.0035
  const ailMountL = new T.Group(); ailMountL.name = 'sunkar__aileron_mount_L'; ailMountL.position.set( ailAx, ailY, ailZ); ailMountL.rotation.z =  WING_DIH; wingLG.add(ailMountL)
  const ailMountR = new T.Group(); ailMountR.name = 'sunkar__aileron_mount_R'; ailMountR.position.set(-ailAx, ailY, ailZ); ailMountR.rotation.z = -WING_DIH; wingRG.add(ailMountR)
  const ailLG = new T.Group(); ailLG.name = 'sunkar__aileron_L'; ailMountL.add(ailLG)
  const ailRG = new T.Group(); ailRG.name = 'sunkar__aileron_R'; ailMountR.add(ailRG)
  const rudG = new T.Group(); rudG.name = 'sunkar__rudder'; rudG.position.set(0, 0.074, -0.514); tailG.add(rudG)
  const elvG = new T.Group(); elvG.name = 'sunkar__elevator'; elvG.position.set(0, 0.175, -0.538); tailG.add(elvG)

  const meshes = []
  const mkMesh = (bucket, mat, parent, name, shadow = true) => {
    const m = new T.Mesh(bucket.build(), mat)
    m.name = name; m.castShadow = shadow; m.receiveShadow = true
    parent.add(m); meshes.push(m); return m
  }

  const bBody = new Bucket(); buildFuselage(bBody, rnd)
  const mBody = mkMesh(bBody, matComp, bodyG, 'sunkar__fuselage')

  const bHatch = new Bucket(); buildHatch(bHatch, rnd)
  const mHatch = mkMesh(bHatch, matComp, hatchG, 'sunkar__hatch_lid')

  const bWingL = new Bucket(); buildWingHalf(bWingL, 1, rnd)
  const mWingL = mkMesh(bWingL, matComp, wingLG, 'sunkar__wing_L_mesh')

  const bWingR = new Bucket(); buildWingHalf(bWingR, -1, rnd)
  const mWingR = mkMesh(bWingR, matComp, wingRG, 'sunkar__wing_R_mesh')

  const bAilL = new Bucket(); buildAileron(bAilL, 1)
  const mAilL = mkMesh(bAilL, matComp, ailLG, 'sunkar__aileron_L_mesh')

  const bAilR = new Bucket(); buildAileron(bAilR, -1)
  const mAilR = mkMesh(bAilR, matComp, ailRG, 'sunkar__aileron_R_mesh')

  const bMotor = new Bucket(); buildMotorPod(bMotor, rnd)
  const mMotor = mkMesh(bMotor, matComp, motorG, 'sunkar__motor_mesh')

  const bProp = new Bucket(); buildPropeller(bProp)
  const mProp = mkMesh(bProp, matComp, propG, 'sunkar__prop_mesh')

  const bTail = new Bucket(); buildTailBoomAndFin(bTail, rnd)
  const mTail = mkMesh(bTail, matComp, tailG, 'sunkar__tail_mesh')

  const bRud = new Bucket(); buildRudder(bRud)
  const mRud = mkMesh(bRud, matComp, rudG, 'sunkar__rudder_mesh')

  const bElv = new Bucket(); buildElevator(bElv)
  const mElv = mkMesh(bElv, matComp, elvG, 'sunkar__elevator_mesh')

  const bCam = new Bucket(), bCamOpt = new Bucket(); buildCamera(bCam, bCamOpt, rnd)
  const mCam = mkMesh(bCam, matComp, camG, 'sunkar__camera_mesh')
  const mCamOpt = mkMesh(bCamOpt, matOpt, camG, 'sunkar__camera_optics', false)

  const bComms = new Bucket(); buildComms(bComms)
  const mComms = mkMesh(bComms, matComp, commsG, 'sunkar__antenna_mesh', false)

  const ground = new T.Object3D(); ground.name = 'sunkar__ground'; ground.position.set(0, -0.123, 0); root.add(ground)
  const antAnchor = new T.Object3D(); antAnchor.name = 'sunkar__antenna_1'; antAnchor.position.set(0, -0.082, -0.071); commsG.add(antAnchor)
  const gpsAnchor = new T.Object3D(); gpsAnchor.name = 'sunkar__gps'; gpsAnchor.position.set(0, 0.060, 0.312); commsG.add(gpsAnchor)

  const explodeParts = [
    [bodyG,  [ 0.00,  0.00,  0.00]],
    [wingLG, [ 0.28,  0.14,  0.00]],
    [wingRG, [-0.28,  0.14,  0.00]],
    [tailG,  [ 0.00,  0.04, -0.34]],
    [motorG, [ 0.00,  0.12, -0.22]],
    [camG,   [ 0.00, -0.16,  0.14]],
    [commsG, [ 0.00, -0.10, -0.06]]
  ]
  const basePos = explodeParts.map(([g]) => g.position.clone())
  let expF = 0
  function explode(f = 0) {
    expF = Math.max(0, Math.min(1, f))
    for (let i = 0; i < explodeParts.length; i++) {
      const [g, d] = explodeParts[i], b = basePos[i]
      g.position.set(b.x + d[0] * expF, b.y + d[1] * expF, b.z + d[2] * expF)
    }
    hatchG.position.set(0, 0.060 + 0.14 * expF, 0.130 + 0.02 * expF)
    hatchG.rotation.x = -0.35 * expF
  }

  function update(dist = 0, t = 0, o = {}) {
    const thrust = o.thrust ?? 1
    const roll = o.roll ?? 0
    const pitch = o.pitch ?? 0
    const yaw = o.yaw ?? 0
    const hatchOpen = o.hatch ?? 0

    propG.rotation.z = (t * 42 * thrust + dist * 12) % TAU
    const maxAil = 0.38
    ailLG.rotation.x = Math.max(-maxAil, Math.min(maxAil, roll * maxAil))
    ailRG.rotation.x = Math.max(-maxAil, Math.min(maxAil, -roll * maxAil))
    const maxElv = 0.35, maxRud = 0.38
    elvG.rotation.x = Math.max(-maxElv, Math.min(maxElv, pitch * maxElv))
    rudG.rotation.y = Math.max(-maxRud, Math.min(maxRud, yaw * maxRud))
    camG.rotation.y = o.camYaw ?? 0
    if (!expF) hatchG.rotation.x = -Math.max(0, Math.min(1, hatchOpen)) * 1.15
  }
  update(0, 0)

  root.updateMatrixWorld(true)
  const bb = new T.Box3().setFromObject(root)
  const sz = bb.getSize(new T.Vector3())
  let tris = 0
  for (const m of meshes) tris += m.geometry.attributes.position.count / 3

  const nodes = {
    body: bodyG, wingL: wingLG, wingR: wingRG, tail: tailG, motor: motorG,
    prop: propG, hatch: hatchG, camera: camG,
    aileronL: ailLG, aileronR: ailRG, elevator: elvG, rudder: rudG,
    antenna: antAnchor, gps: gpsAnchor, ground
  }

  const systems = {
    control:  [mHatch, mTail],
    sensor:   [mCam, mCamOpt],
    actuator: [mMotor, mProp, mAilL, mAilR, mRud, mElv],
    comms:    [mComms],
    body:     [mBody, mWingL, mWingR]
  }

  const labels = [
    { node: camG,      title: 'Камера на подвесе',  text: 'съёмка и разведка местности', system: 'sensor',   kz: 'Аспалы камера',         en: 'Gimbaled camera' },
    { node: propG,     title: 'Толкающий винт',     text: 'тихий электропривод сзади',   system: 'actuator', kz: 'Итергіш винт',          en: 'Pusher propeller' },
    { node: hatchG,    title: 'Отсек парашюта',     text: 'посадка без полосы',          system: 'control',  kz: 'Парашют бөлімі',        en: 'Parachute bay' },
    { node: ailLG,     title: 'Элероны крыла',      text: 'управление креном в полёте',  system: 'actuator', kz: 'Қанат элерондары',      en: 'Wing ailerons' },
    { node: elvG,      title: 'Т-образное оперение', text: 'устойчивость и тангаж',      system: 'control',  kz: 'Т-тәрізді құйрық',      en: 'T-tail empennage' },
    { node: antAnchor, title: 'Антенна связи',      text: 'канал телеметрии и команд',   system: 'comms',    kz: 'Байланыс антеннасы',    en: 'Datalink antenna' }
  ]

  return {
    root, update, nodes, labels, explode, systems,
    size: [+sz.x.toFixed(3), +sz.y.toFixed(3), +sz.z.toFixed(3)],
    tris: Math.round(tris),
    draws: meshes.length,
    source: 'рис. 7.5 + Иркут-3 / Сункар-3 [доп.] (размах 2,0 м; детали подвеса и отсека условно)'
  }
}
