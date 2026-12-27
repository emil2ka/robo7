// «Платформа-М» (код platm) — внешний облик ходового образца для главного кадра.
// Авторская реконструкция по открытым фото, не заводской чертёж. Только внешние силуэты,
// без внутренних устройств и без боевых функций (§4.2, §7, §11 ПРОМТа).
// Оси: Y вверх (0 — касание гусениц), +Z вперёд, центр следа по XZ, метры.
// Габариты ТТХ [доп.]: 1,6 × 1,2 × 1,2 м. Штатный модуль: слева пакет 4 труб 2×2, в центре ОЭБ, справа ПКТМ.
import * as T from 'three'

const PI = Math.PI, TAU = PI * 2
const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z)
const C = hex => { const c = new T.Color(hex); return [c.r, c.g, c.b] }
const IDM = new T.Matrix4()
const _q = new T.Quaternion(), _e = new T.Euler(), _v = new T.Vector3(), _n = new T.Vector3(), _m3 = new T.Matrix3()
const M = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) =>
  new T.Matrix4().compose(V(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), V(sx, sy, sz))
const mul = (...ms) => ms.reduce((a, b) => new T.Matrix4().multiplyMatrices(a, b))
const onto = (pos, dir, s = 1, spin = 0) => new T.Matrix4().compose(pos,
  new T.Quaternion().setFromUnitVectors(V(0, 1, 0), dir.clone().normalize()).multiply(new T.Quaternion().setFromAxisAngle(V(0, 1, 0), spin)), V(s, s, s))
const AX = M(0, 0, 0, 0, 0, -PI / 2) // ось токарной детали Y → +X
const AZ = M(0, 0, 0, PI / 2)        // ось Y → +Z
function rng(seed) { return () => ((seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296) }

// ---------- геометрия ----------
function geo(pos, edge, zone, nor) {
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  if (edge) g.setAttribute('aEdge', new T.Float32BufferAttribute(edge, 1))
  if (zone) g.setAttribute('aZone', new T.Float32BufferAttribute(zone, 1))
  if (nor) g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3)); else g.computeVertexNormals()
  return g
}
function inset(Q, d) {
  const n = Q.length, L = []
  for (let i = 0; i < n; i++) {
    const a = Q[i], b = Q[(i + 1) % n]; let dz = b[0] - a[0], dy = b[1] - a[1]; const l = Math.hypot(dz, dy) || 1; dz /= l; dy /= l
    L.push([a[0] - dy * d, a[1] + dz * d, dz, dy])
  }
  return Q.map((_, i) => {
    const A = L[(i + n - 1) % n], B = L[i], den = A[2] * B[3] - A[3] * B[2]
    if (Math.abs(den) < 1e-6) return [B[0], B[1]]
    const t = ((B[0] - A[0]) * B[3] - (B[1] - A[1]) * B[2]) / den
    return [A[0] + A[2] * t, A[1] + A[3] * t]
  })
}
// Призма с фасками: выпуклый профиль [[z,y]…] вытянут вдоль X на ширину w; c — фаска (кромки помечаются aEdge=1).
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
      const k1 = Math.min(c, l1 * .4) / l1, k2 = Math.min(c, l2 * .4) / l2
      Q.push([b[0] + (a[0] - b[0]) * k1, b[1] + (a[1] - b[1]) * k1]); F.push(1)
      Q.push([b[0] + (d[0] - b[0]) * k2, b[1] + (d[1] - b[1]) * k2]); F.push(0)
    }
  }
  const I = c > 0 ? inset(Q, c * .8) : Q, xo = w / 2, xi = c > 0 ? w / 2 - c : w / 2
  const pos = [], ed = [], pt = (x, q) => [x, q[1], q[0]]
  const tri = (a, b, d, h, e) => {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2]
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
// Тело вращения вокруг Y; профиль [[r,y,кромка,зона]…], наружу — справа от направления обхода. Жёсткие грани между отрезками.
function lathe(prof, segs, flat = false, a0 = 0) {
  const pos = [], nor = [], ed = [], zo = []
  for (let i = 0; i < prof.length - 1; i++) {
    const [r1, y1, f1 = 0, z1 = 0] = prof[i], [r2, y2, f2 = 0] = prof[i + 1], e1 = Math.min(f1, f2), e2 = e1 // кромка — только отрезок между двумя помеченными точками
    const dr = r2 - r1, dy = y2 - y1, l = Math.hypot(dr, dy); if (l < 1e-9) continue
    const nr = dy / l, ny = -dr / l
    const P = (r, y, t) => [r * Math.cos(t), y, r * Math.sin(t)], N = t => [nr * Math.cos(t), ny, nr * Math.sin(t)]
    for (let j = 0; j < segs; j++) {
      const t1 = a0 + j / segs * TAU, t2 = a0 + (j + 1) / segs * TAU, tm = (t1 + t2) / 2, h = N(tm)
      const n1 = flat ? h : N(t1), n2 = flat ? h : N(t2)
      const vs = [[P(r1, y1, t1), n1, e1], [P(r1, y1, t2), n2, e1], [P(r2, y2, t2), n2, e2], [P(r2, y2, t1), n1, e2]]
      for (const [a, b, c] of [[0, 1, 2], [0, 2, 3]]) {
        let A = vs[a], B = vs[b], D = vs[c]
        const u = [B[0][0] - A[0][0], B[0][1] - A[0][1], B[0][2] - A[0][2]], w = [D[0][0] - A[0][0], D[0][1] - A[0][1], D[0][2] - A[0][2]]
        const cr = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]
        const m2 = cr[0] * cr[0] + cr[1] * cr[1] + cr[2] * cr[2]; if (m2 < 1e-20) continue
        if (cr[0] * h[0] + cr[1] * h[1] + cr[2] * h[2] < 0) { const t = B; B = D; D = t }
        for (const q of [A, B, D]) { pos.push(...q[0]); nor.push(...q[1]); ed.push(q[2]); zo.push(z1) }
      }
    }
  }
  return geo(pos, ed, zo, nor)
}
const cyl = (r, h, segs = 8, ch = 0) => lathe(ch ? [[0, -h / 2], [r - ch, -h / 2, 1], [r, -h / 2 + ch, 1], [r, h / 2 - ch, 1], [r - ch, h / 2, 1], [0, h / 2]] : [[0, -h / 2], [r, -h / 2, 1], [r, h / 2, 1], [0, h / 2]], segs)
const mirrorProf = A => A.slice().reverse().map((p, k, arr) => { const i = A.length - 1 - k; return [p[0], -p[1], p[2] || 0, i > 0 ? (A[i - 1][3] || 0) : 0] })
const pairProf = A => [...A, ...mirrorProf(A)]
function tube(points, r, radial = 6, seg = 0) {
  const curve = new T.CatmullRomCurve3(points.map(p => V(...p)), false, 'centripetal')
  return new T.TubeGeometry(curve, seg || Math.max(4, points.length * 6), r, radial, false).toNonIndexed()
}
function ring(R, r, radial = 6, tubular = 12) { const g = new T.TorusGeometry(R, r, radial, tubular).toNonIndexed(); g.deleteAttribute('uv'); return g }

// Сборщик: сливает детали в один буфер (позиция, нормаль, цвет, кромка, металл/шероховатость/камуфляж, изгиб антенн).
class Bucket {
  constructor(bend = false) { this.P = []; this.N = []; this.C = []; this.E = []; this.R = []; this.B = bend ? [] : null }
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
      const mr = Z.mr || [0, .6]; this.R.push(mr[0], mr[1], Z.camo || 0)
      if (this.B) this.B.push(...(o.bend ? o.bend(_v) : [0, 0]))
    }
    return this
  }
  build() {
    const g = new T.BufferGeometry(), F = (a, k) => new T.Float32BufferAttribute(a, k)
    g.setAttribute('position', F(this.P, 3)); g.setAttribute('normal', F(this.N, 3)); g.setAttribute('color', F(this.C, 3))
    g.setAttribute('aEdge', F(this.E, 1)); g.setAttribute('aMR', F(this.R, 3)); if (this.B) g.setAttribute('aBend', F(this.B, 2))
    g.computeBoundingBox(); g.computeBoundingSphere(); return g
  }
}

// ---------- материалы ----------
const Z = {
  camo: { camo: 1, mr: [0, .6] },
  olive: { color: C(0x4b5235), mr: [0, .62] },
  rubber: { color: C(0x1b1b1a), mr: [0, .88], edge: 0 },
  steelDk: { color: C(0x2e3033), mr: [.78, .42] },
  steel: { color: C(0x77736b), mr: [.9, .33] },
  alu: { color: C(0x8f8c85), mr: [.75, .4] },
  paintDk: { color: C(0x3e4130), mr: [0, .62] },
  plastic: { color: C(0x23241f), mr: [0, .58] },
  cable: { color: C(0x141414), mr: [0, .72] },
  hole: { color: C(0x040404), mr: [0, .95] },
  glass: { color: C(0x07090c) },
  germ: { color: C(0x1d1a22) },
  lamp: { color: C(0x34383a) },
  ir: { color: C(0x1a0d12) }
}
const NOISE = `
float pm_h(vec3 p){p=fract(p*.3183099+vec3(.71,.113,.419));p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float pm_n(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
 return mix(mix(mix(pm_h(i),pm_h(i+vec3(1.,0.,0.)),f.x),mix(pm_h(i+vec3(0.,1.,0.)),pm_h(i+vec3(1.,1.,0.)),f.x),f.y),
  mix(mix(pm_h(i+vec3(0.,0.,1.)),pm_h(i+vec3(1.,0.,1.)),f.x),mix(pm_h(i+vec3(0.,1.,1.)),pm_h(i+vec3(1.,1.,1.)),f.x),f.y),f.z);}
`
const VDECL = 'attribute vec3 aMR;attribute float aEdge;varying vec3 pm_P,pm_N,pm_MR;varying float pm_E;\n'
const VSET = '\npm_P=position;pm_N=normal;pm_MR=aMR;pm_E=aEdge;'
const FDECL = 'varying vec3 pm_P,pm_N,pm_MR;varying float pm_E;uniform float uOff,uWear,uDust,uDirt;\n' + NOISE

// Краска: процедурный тёмный камуфляж в пространстве объекта, сколы по кромкам с грунтом и сталью, пыль сверху, грязь снизу, трафарет, микрорельеф слоя краски.
function paintMat(shared, off, stencil) {
  const m = new T.MeshStandardMaterial({ vertexColors: true, roughness: .6, metalness: 0 })
  const u = { ...shared, uOff: { value: off }, uStOn: { value: stencil ? 1 : 0 } }
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, u)
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + VDECL).replace('#include <begin_vertex>', '#include <begin_vertex>' + VSET)
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + FDECL + 'uniform vec3 uC0,uC1,uC2;uniform sampler2D uStencil;uniform vec4 uSt;uniform float uStOn;\n')
      .replace('#include <color_fragment>', `#include <color_fragment>
 vec3 Pp=pm_P+vec3(0.,uOff,0.);
 float cn=pm_n(Pp*vec3(2.3,3.3,1.6))*.62+pm_n(Pp*vec3(5.1,6.3,4.2)+3.7)*.27+pm_n(Pp*13.+9.1)*.11;
 float cn2=pm_n(Pp*vec3(1.8,2.9,2.1)+17.3)*.68+pm_n(Pp*7.7+5.)*.32;
 float aa=fwidth(cn)+.004,aa2=fwidth(cn2)+.004;
 vec3 camo=mix(uC0,uC1,smoothstep(.53-aa,.53+aa,cn));
 camo=mix(camo,uC2,smoothstep(.61-aa2,.61+aa2,cn2));
 diffuseColor.rgb=mix(diffuseColor.rgb,camo,pm_MR.z);
 float fade=pm_n(Pp*1.4+2.);
 diffuseColor.rgb*=.84+.3*fade;
 if(uStOn>.5&&abs(pm_N.x)>.9){
  vec2 su=vec2(.5+sign(Pp.x)*(uSt.x-Pp.z)/uSt.z,(Pp.y-uSt.y)/uSt.w);
  if(su.x>0.&&su.x<1.&&su.y>0.&&su.y<1.){float sm=texture2D(uStencil,su).r*smoothstep(.2,.55,pm_n(Pp*55.)+.25);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.40,.40,.36),sm*.9);}
 }
 float cf=pm_n(Pp*31.)*.6+pm_n(Pp*83.+1.3)*.4;
 float field=pm_n(Pp*2.7+21.);
 float cm=cf+pm_E*.4*uWear+(field-.5)*.26*uWear-(1.-uWear)*.3-.04;
 float aw=fwidth(cm)+.006;
 float chip=smoothstep(.71-aw,.71+aw,cm);
 float rim=smoothstep(.645-aw,.645+aw,cm)-chip;
 float bareK=smoothstep(.77,.84,cm);
 diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*1.25+.006,rim*.6);
 diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.05,.05,.043),vec3(.2,.19,.18),bareK),chip);
 float dn=pm_n(Pp*5.3+4.)*.6+pm_n(Pp*17.)*.4;
 float dust=uDust*smoothstep(.3,.95,pm_N.y)*smoothstep(.35,.8,dn)*.8+uDust*.1*smoothstep(.55,.85,dn);
 float low=1.-smoothstep(.1,.42,Pp.y+(pm_n(Pp*9.)-.5)*.14);
 float splat=smoothstep(.67,.72,pm_n(Pp*vec3(27.,41.,27.)))*(1.-smoothstep(.15,.62,Pp.y));
 float mud=clamp(low*.8+splat,0.,1.)*uDirt;
 diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.24,.21,.165),clamp(dust,0.,.75));
 diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.06,.048,.034),mud*.9);
 float pR=mix(.56-fade*.1,.36,chip);pR=mix(pR,.94,clamp(dust,0.,1.));pR=mix(pR,.82,mud);
 float pM=chip*bareK*.9*(1.-clamp(dust+mud,0.,1.));
 float pH=(1.-chip)*.0006+rim*.00012+mud*.0016*cf+(pm_n(Pp*140.)-.5)*.00016;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=pR;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=pM;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
 {vec3 sx=dFdx(-vViewPosition),sy=dFdy(-vViewPosition);float hx=dFdx(pH),hy=dFdy(pH);
  vec3 r1=cross(sy,normal),r2=cross(normal,sx);float det=dot(sx,r1)*faceDirection;
  normal=normalize(abs(det)*normal-sign(det)*(hx*r1+hy*r2));}`)
  }
  m.customProgramCacheKey = () => 'platm-paint'
  return m
}
// Железо, резина, кабели: цвет и металл/шероховатость из вершин, износ кромок, пыль, грязь; bend — изгиб антенн.
function hwMat(shared, off, mud, bend, dk = 1) {
  const m = new T.MeshStandardMaterial({ vertexColors: true, roughness: .6, metalness: 0 })
  const u = { ...shared, uOff: { value: off }, uMud: { value: mud }, uDK: { value: dk } }
  if (bend) u.uSway = bend
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, u)
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + VDECL + (bend ? 'attribute vec2 aBend;uniform vec4 uSway;\n' : ''))
      .replace('#include <begin_vertex>', '#include <begin_vertex>' + VSET + (bend ? '\n{vec2 sw=aBend.y<.5?uSway.xy:uSway.zw;float hh=aBend.x*aBend.x;transformed.x+=sw.x*hh;transformed.z+=sw.y*hh;transformed.y-=dot(sw,sw)*hh*aBend.x*.6;}' : ''))
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + FDECL + 'uniform float uMud,uDK;\n')
      .replace('#include <color_fragment>', `#include <color_fragment>
 vec3 Pp=pm_P+vec3(0.,uOff,0.);
 float g1=pm_n(Pp*9.1),g2=pm_n(Pp*37.);
 diffuseColor.rgb*=.8+.4*g1;
 float painted=1.-step(.5,pm_MR.x);
 float ew=pm_E*smoothstep(.5,.66,g2*.7+g1*.3)*uWear;
 diffuseColor.rgb=mix(diffuseColor.rgb,mix(diffuseColor.rgb*1.7+.02,vec3(.31,.30,.28),painted),ew);
 float pR=clamp(pm_MR.y+(g1-.5)*.2-ew*.2,.08,1.),pM=mix(pm_MR.x,.85,ew*painted);
 float dust=uDK*uDust*(smoothstep(.3,.95,pm_N.y)*smoothstep(.35,.75,pm_n(Pp*6.3+2.)+.1)*.8+.08);
 float low=(1.-smoothstep(.06,.34,Pp.y+(g1-.5)*.1))*uDirt*uMud;
 float k=clamp(dust+low,0.,1.);
 diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.24,.21,.165),clamp(dust,0.,.75));
 diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.06,.048,.034),low*.85);
 pR=mix(pR,.93,k);pM*=1.-k;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=pR;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=pM;')
  }
  m.customProgramCacheKey = () => 'platm-hw' + (bend ? 'b' : '')
  return m
}
// Оптика: тёмное стекло с отливом просветления (ИК-диоды тёмные, без свечения: в мире нет цветных огней).
function opticsMat() {
  const m = new T.MeshPhysicalMaterial({ vertexColors: true, roughness: .05, metalness: .15, iridescence: .7, iridescenceIOR: 1.42, iridescenceThicknessMinimum: 240, iridescenceThicknessMaximum: 380, clearcoat: .6, clearcoatRoughness: .04 })
  return m
}
function stencilTex() {
  if (typeof document === 'undefined') { const t = new T.DataTexture(new Uint8Array(4), 1, 1); t.needsUpdate = true; return t }
  const c = document.createElement('canvas'); c.width = 512; c.height = 96
  const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, 512, 96); g.fillStyle = '#fff'
  g.font = 'bold 78px monospace'; g.textBaseline = 'middle'; g.fillText('07', 18, 52)
  g.fillStyle = '#000'; for (const x of [44, 91]) g.fillRect(x, 0, 5, 96) // перемычки трафарета
  g.fillStyle = '#fff'; g.fillRect(150, 30, 6, 40); g.fillRect(166, 30, 150, 5); g.fillRect(166, 65, 150, 5)
  g.font = 'bold 22px monospace'; g.fillText('НЕ СТУПАТЬ', 172, 50)
  const t = new T.CanvasTexture(c); t.colorSpace = T.NoColorSpace; t.anisotropy = 4; return t
}

// ---------- ходовая: контур гусеницы ----------
const TX = .48, HP = .009, LUG = .014
const RW = { r: .0725, z: [-.4625, -.2775, -.0925, .0925, .2775, .4625] }; RW.y = LUG + 2 * HP + RW.r
const SP = { z: -.655, y: .232, N: 11 }, ID = { z: .69, y: .205, R: .095 }, RO = { r: .032, z: [-.2, .24] }
function beltPath(Rs) {
  const cs = [[RW.z[0], RW.y, RW.r + HP], [RW.z[5], RW.y, RW.r + HP], [ID.z, ID.y, ID.R], [SP.z, SP.y, Rs]], n = cs.length, nn = []
  for (let i = 0; i < n; i++) {
    const A = cs[i], B = cs[(i + 1) % n], dz = B[0] - A[0], dy = B[1] - A[1], L = Math.hypot(dz, dy), u = dz / L, v = dy / L
    const co = (A[2] - B[2]) / L, si = Math.sqrt(1 - co * co)
    nn.push([co * u + si * v, co * v - si * u])
  }
  const seg = []; let s = 0
  for (let i = 0; i < n; i++) {
    const A = cs[i], B = cs[(i + 1) % n], k = nn[i], a = [A[0] + A[2] * k[0], A[1] + A[2] * k[1]], b = [B[0] + B[2] * k[0], B[1] + B[2] * k[1]]
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]); seg.push({ s, len, a, d: [(b[0] - a[0]) / len, (b[1] - a[1]) / len] }); s += len
    const k2 = nn[(i + 1) % n], a0 = Math.atan2(k[1], k[0]); let da = Math.atan2(k2[1], k2[0]) - a0; da = ((da % TAU) + TAU) % TAU
    seg.push({ s, len: B[2] * da, c: B, a0, arc: (i + 1) % n }); s += B[2] * da
  }
  return { seg, L: s }
}
function sampler(seg, L) {
  return (s, out) => {
    s = ((s % L) + L) % L
    let g = seg[seg.length - 1]; for (const q of seg) if (s < q.s + q.len) { g = q; break }
    const t = s - g.s
    if (g.c) { const a = g.a0 + t / g.c[2], c = Math.cos(a), si = Math.sin(a); out[0] = g.c[0] + g.c[2] * c; out[1] = g.c[1] + g.c[2] * si; out[2] = -si; out[3] = c }
    else { out[0] = g.a[0] + g.d[0] * t; out[1] = g.a[1] + g.d[1] * t; out[2] = g.d[0]; out[3] = g.d[1] }
    return out
  }
}

// ---------- детали ходовой (инстансы) ----------
let HEAD = null
function bolts(B, m, pts, dir, s = 1, zone = Z.steelDk, rnd = Math.random) {
  const head = HEAD || (HEAD = lathe([[0, 0], [.0085, 0, 1], [.0085, .0055, 1], [.0068, .0068, 1], [0, .0068]], 6, true))
  const d = dir.clone().transformDirection(m)
  for (const p of pts) B.add(head, onto(V(...p).applyMatrix4(m), d, s, rnd() * 2), { zones: [zone] })
}
function mudFn(seed) {
  return (col, p, n, l, zi) => {
    const a = Math.atan2(l[2], l[0]), r = Math.hypot(l[0], l[2])
    const m = .5 + .5 * Math.sin(a * 3 + seed) * Math.cos(a * 5 - 1.7 + r * 30) + (zi === 1 ? .1 : 0)
    const k = m > .62 ? .7 : m > .5 ? .3 : 0, dust = zi === 1 ? .012 : 0
    return [col[0] * (1 - k) + .055 * k + dust, col[1] * (1 - k) + .045 * k + dust * .9, col[2] * (1 - k) + .032 * k + dust * .75]
  }
}
function roadWheel() {
  const B = new Bucket()
  const A = [[0, -.086, 0, 2], [.013, -.086, 1, 2], [.017, -.082, 1, 2], [.017, -.077, 0, 0], [.031, -.077, 1, 0], [.033, -.073, 0, 0], [.047, -.065, 0, 0], [.051, -.073, 1, 0], [.0555, -.075, 1, 1], [.066, -.075, 0, 1], [.0725, -.068, 0, 1], [.0725, -.027, 0, 1], [.067, -.022, 0, 1], [.055, -.022, 0, 0], [.04, -.026, 0, 0], [.024, -.024, 0, 0]]
  B.add(lathe(pairProf(A), 16), AX, { zones: [Z.paintDk, Z.rubber, Z.steel], fn: mudFn(1.3) })
  for (const s of [1, -1]) for (let i = 0; i < 5; i++) { const a = i / 5 * TAU; bolts(B, IDM, [[s * .077, Math.sin(a) * .024, Math.cos(a) * .024]], V(s, 0, 0), .8, Z.steel) }
  return B.build()
}
function idler() {
  const B = new Bucket()
  const A = [[0, -.084, 0, 2], [.016, -.084, 1, 2], [.02, -.08, 1, 2], [.02, -.074, 0, 0], [.068, -.068, 0, 0], [.074, -.075, 1, 0], [.082, -.075, 1, 0], [.086, -.071, 1, 2], [.086, -.026, 0, 2], [.081, -.022, 1, 0], [.06, -.022, 0, 0], [.026, -.026, 0, 0]]
  B.add(lathe(pairProf(A), 18), AX, { zones: [Z.paintDk, Z.steel, Z.steel], fn: mudFn(.4) })
  const hole = lathe([[.013, 0, 1], [.013, .002, 1], [0, .002]], 8)
  for (const s of [1, -1]) for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; B.add(hole, onto(V(s * .0712, Math.sin(a) * .046, Math.cos(a) * .046), V(s, 0, 0)), { zones: [Z.hole] }) }
  for (const s of [1, -1]) for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + .5; bolts(B, IDM, [[s * .074, Math.sin(a) * .029, Math.cos(a) * .029]], V(s, 0, 0), .75, Z.steel) }
  return B.build()
}
function roller() {
  const B = new Bucket()
  const A = [[0, -.07, 0, 2], [.012, -.07, 1, 2], [.014, -.066, 0, 0], [.026, -.064, 0, 0], [.032, -.058, 1, 1], [.032, -.026, 0, 1], [.027, -.022, 0, 1], [.016, -.022, 0, 0]]
  B.add(lathe(pairProf(A), 12), AX, { zones: [Z.paintDk, Z.rubber, Z.steel], fn: mudFn(2.2) })
  return B.build()
}
function sprocket(N, Rs) {
  const B = new Bucket(), rt = Rs - HP - .0035, rv = Rs - HP - .021, sh = new T.Shape(), pts = []
  for (let j = 0; j < N; j++) {
    const f = j / N * TAU, h = PI / N
    for (const [a, r] of [[f - .085, rv], [f + .085, rv], [f + h - .1, rt], [f + h + .1, rt]]) pts.push(new T.Vector2(-Math.cos(a) * r, Math.sin(a) * r))
  }
  sh.setFromPoints(pts)
  for (let k = 0; k < 5; k++) {
    const f = k / 5 * TAU + .3, cz = Math.cos(f) * .062, cy = Math.sin(f) * .062, hp = []
    for (let i = 0; i < 8; i++) { const a = -i / 8 * TAU; hp.push(new T.Vector2(-(cz + Math.cos(a) * .016), cy + Math.sin(a) * .016)) }
    sh.holes.push(new T.Path(hp))
  }
  const disc = new T.ExtrudeGeometry(sh, { depth: .009, bevelEnabled: true, bevelThickness: .0025, bevelSize: .0025, bevelSegments: 1, curveSegments: 2 })
  disc.translate(0, 0, -.0045); disc.rotateY(PI / 2); disc.deleteAttribute('uv')
  const nn = disc.attributes.normal, ed = new Float32Array(nn.count)
  for (let i = 0; i < nn.count; i++) ed[i] = Math.abs(nn.getX(i)) > .97 ? 0 : 1
  disc.setAttribute('aEdge', new T.BufferAttribute(ed, 1))
  for (const s of [1, -1]) B.add(disc, M(s * .03), { zones: [Z.steelDk], fn: mudFn(.9 + s) })
  const hub = [[0, -.07, 0, 2], [.02, -.07, 1, 2], [.024, -.066, 1, 2], [.024, -.058, 0, 0], [.05, -.058, 1, 0], [.054, -.054, 1, 0], [.054, -.038, 0, 0], [.04, -.03, 0, 0], [.04, .03, 0, 0], [.054, .038, 0, 0], [.054, .054, 1, 0], [.05, .058, 1, 0], [.024, .058, 0, 0], [.024, .066, 1, 2], [.02, .07, 1, 2], [0, .07]]
  B.add(lathe(hub, 16), AX, { zones: [Z.paintDk, Z.steel, Z.steel] })
  const pin = lathe([[.0075, -.026, 1], [.0075, .026, 1]], 8)
  const rp = (rt + rv) / 2 - .004
  for (let j = 0; j < N; j++) { const f = j / N * TAU; B.add(pin, mul(M(0, Math.sin(f) * rp, Math.cos(f) * rp), AX), { zones: [Z.steel] }) }
  for (const s of [1, -1]) for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; bolts(B, IDM, [[s * .058, Math.sin(a) * .038, Math.cos(a) * .038]], V(s, 0, 0), .85, Z.steel) }
  return B.build()
}
function trackLink(p) {
  const B = new Bucket(), q = p * .5
  const pad = prism([[-q, -HP], [q, -HP], [q, HP], [-q, HP]], .2)
  const hinge = lathe([[HP, -.1], [HP, .1]], 8) // валик на стыке: лента сплошная и на изгибе вокруг колёс
  const lug = prism([[-q * .42, HP - .001], [q * .42, HP - .001], [q * .26, HP + LUG], [-q * .26, HP + LUG]], .082)
  const horn = prism([[-.012, -HP + .001], [.012, -HP + .001], [.0075, -HP - .034], [-.0075, -HP - .034]], .028)
  const fn = (col, pp, nn, l, zi) => {
    if (zi) return col
    const k = Math.max(0, (pp.y - HP) / LUG), w = .006 + .04 * k * k
    return [col[0] + w, col[1] + w * .92, col[2] + w * .8]
  }
  B.add(pad, IDM, { zones: [Z.rubber], fn })
  B.add(hinge, mul(M(0, 0, q), AX), { zones: [Z.rubber], fn })
  for (const s of [1, -1]) B.add(lug, M(s * .052, 0, 0, 0, s * .2), { zones: [Z.rubber], fn, edge: 0 })
  B.add(horn, IDM, { zones: [{ color: C(0x55524b), mr: [.82, .48] }] })
  return B.build()
}

// ---------- корпус ----------
function buildBody(P, H, O, A, rnd) {
  const CAM = { zones: [Z.camo] }
  // короб корпуса с наклонным лобовым листом
  P.add(prism([[-.6, .115], [.56, .115], [.755, .27], [.52, .445], [-.735, .445], [-.735, .2]], .72, .014), IDM, CAM)
  // надгусеничные полки и бортовые экраны
  for (const s of [1, -1]) {
    P.add(prism([[-.74, .395], [.6, .395], [.6, .412], [.53, .447], [-.74, .447]], .232, .007), M(s * .47), CAM)
    P.add(prism([[.596, .397], [.722, .346], [.73, .358], [.602, .412]], .226, .004), M(s * .47), CAM)
    bolts(H, IDM, [[s * .39, .409, .61], [s * .55, .409, .61]], V(0, .6, .8), .7, Z.paintDk, rnd)
    P.add(prism([[-.5, .318], [.47, .318], [.555, .37], [.555, .405], [-.56, .405], [-.56, .365]], .012, .0045), M(s * .593), CAM)
    P.add(box(.006, .008, .92, .002), M(s * .6015, .336, -.02), CAM)
    const pts = []; for (let i = 0; i < 7; i++) pts.push([s * .6, .392, -.48 + i * .155])
    bolts(H, IDM, pts, V(s, 0, 0), 1, Z.paintDk, rnd)
    // бортовой ряд болтов над катками
    const side = []; for (let i = 0; i < 6; i++) side.push([s * .36, .2, RW.z[i]])
    bolts(H, IDM, side, V(s, 0, 0), 1.1, Z.paintDk, rnd)
    // бортовые редукторы, оси катков, натяжители ленивцев, кронштейны поддерживающих роликов
    H.add(lathe([[0, 0], [.064, 0, 1], [.064, .055, 1], [.056, .066, 1], [0, .066]], 18), mul(M(s * .36, SP.y, SP.z, 0, 0, s > 0 ? -PI / 2 : PI / 2)), { zones: [Z.paintDk] })
    for (const z of RW.z) H.add(cyl(.02, .05, 10, .003), mul(M(s * .385, RW.y, z), AX), { zones: [Z.steelDk] })
    H.add(prism([[.53, .14], [.7, .19], [.7, .22], [.53, .18]], .03, .004), M(s * .383), { zones: [Z.paintDk] })
    H.add(cyl(.024, .06, 12, .003), mul(M(s * .4, ID.y, ID.z), AX), { zones: [Z.steelDk] })
    H.add(cyl(.008, .12, 8), mul(M(s * .383, .195, .58, 0, 0, 0), AZ, M(0, 0, 0, 0, 0, 0)), { zones: [Z.steel] })
    for (const z of RO.z) H.add(cyl(.014, .06, 8, .002), mul(M(s * .39, 0, z), M(0, rollerY(z), 0), AX), { zones: [Z.steelDk] })
    // буксирные проушины спереди и сзади
    for (const x of [.24]) {
      for (const k of [-1, 1]) {
        P.add(prism([[.6, .12], [.71, .12], [.75, .17], [.72, .215], [.63, .2]], .012, .003), M(s * x + k * .024), CAM)
        P.add(prism([[-.735, .21], [-.735, .31], [-.765, .3], [-.78, .26], [-.765, .21]], .012, .003), M(s * x + k * .024), CAM)
      }
      H.add(cyl(.009, .07, 8), mul(M(s * x, .168, .728), AX), { zones: [Z.steel] })
      H.add(ring(.03, .0085, 6, 14), M(s * x, .135, .74, .35, PI / 2), { zones: [Z.steelDk], edge: 1 })
      H.add(cyl(.009, .07, 8), mul(M(s * x, .27, -.762), AX), { zones: [Z.steel] })
      H.add(ring(.03, .0085, 6, 14), M(s * x, .232, -.776, -.25, PI / 2), { zones: [Z.steelDk], edge: 1 })
    }
    // крышки лючков АКБ на болтах
    const hx = s * .17
    P.add(prism([[-.6, .445], [-.39, .445], [-.39, .458], [-.6, .458]], .22, .004), M(hx), CAM)
    const hb = []; for (const zz of [-.59, -.53, -.46, -.4]) for (const xx of [-.1, .1]) hb.push([hx + xx, .458, zz])
    for (const xx of [-.035, .035]) for (const zz of [-.59, -.4]) hb.push([hx + xx, .458, zz])
    bolts(H, IDM, hb, V(0, 1, 0), .9, Z.paintDk, rnd)
    H.add(tube([[hx - .045, .457, -.495], [hx - .04, .474, -.495], [hx + .04, .474, -.495], [hx + .045, .457, -.495]], .0045, 6, 16), IDM, { zones: [Z.steelDk] })
    // фары на верхнем лобовом листе
    const gn = V(0, .802, .597), gp = V(s * .27, .3575, .6375).addScaledVector(gn, .004)
    const lm = onto(gp, gn)
    P.add(lathe([[0, 0], [.034, 0, 1], [.034, .026, 1], [.029, .033, 1], [.024, .033]], 16), lm, CAM)
    O.add(lathe([[.024, .028], [0, .031]], 16), lm, { zones: [Z.lamp] })
    for (const k of [-1, 1]) H.add(cyl(.0028, .07, 5), mul(lm, M(k * .011, .04, 0), AX, M(0, 0, 0, 0, 0, 0)), { zones: [Z.steelDk] })
    // проушины для подъёма
    H.add(ring(.018, .005, 5, 10), M(s * .52, .462, -.71, 0, PI / 2), { zones: [Z.steelDk], edge: 1 })
    H.add(box(.02, .012, .05, .003), M(s * .52, .451, -.71), { zones: [Z.paintDk] })
  }
  // сервисная панель на лобовом листе
  const ga = Math.atan2(.597, .802), gm = M(0, .3575 + .802 * .004, .6375 + .597 * .004, ga)
  P.add(prism([[-.072, 0], [.072, 0], [.072, .008], [-.072, .008]], .4, .003), gm, CAM)
  const gb = []; for (const x of [-.18, -.06, .06, .18]) for (const z of [-.06, .06]) gb.push([x, .008, z])
  bolts(H, gm, gb, V(0, 1, 0), .9, Z.paintDk, rnd)
  // сварные швы на стыках лобовых листов
  P.add(tube([[-.352, .27, .752], [0, .27, .753], [.352, .27, .752]], .0045, 5, 18), IDM, { zones: [Z.camo], edge: 1 })
  for (const s of [1, -1]) P.add(tube([[s * .358, .118, .565], [s * .358, .27, .752], [s * .358, .44, .525]], .004, 5, 18), IDM, { zones: [Z.camo], edge: 1 })
  // неподвижный погон
  H.add(lathe([[.282, 0], [.316, 0, 1], [.316, .014, 1], [.306, .02, 1], [.282, .02]], 32), M(0, .445, -.06), { zones: [Z.steelDk] })
  // камеры движения спереди и сзади
  const cam = m => {
    P.add(prism([[-.045, 0], [.045, 0], [.045, .055], [.02, .075], [-.045, .075]], .12, .006), m, CAM)
    P.add(prism([[0, 0], [.03, 0], [.03, .006], [0, .006]], .13, .002), mul(m, M(0, .075, .03, -.5)), CAM)
    const lm = mul(m, M(0, .036, .045), AZ)
    H.add(lathe([[0, 0], [.03, 0, 1], [.03, .006, 1], [.017, .012]], 16), lm, { zones: [Z.steelDk] })
    H.add(lathe([[.019, .013], [.016, .004]], 16), lm, { zones: [Z.hole] })
    O.add(lathe([[.016, .005], [0, .009]], 16), lm, { zones: [Z.glass] })
    for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; O.add(lathe([[.0035, .006], [.0035, .01], [0, .011]], 6), mul(lm, M(Math.cos(a) * .024, 0, Math.sin(a) * .024)), { zones: [Z.ir] }) }
    bolts(H, m, [[-.035, .075, -.03], [.035, .075, -.03]], V(0, 1, 0), .8, Z.paintDk, rnd)
  }
  cam(M(0, .445, .475)); cam(M(0, .445, -.69, 0, PI))
  // корма: разъём зарядки, табличка, поручень
  H.add(lathe([[0, 0], [.024, 0, 1], [.024, .03, 1], [.02, .034, 1], [0, .034]], 14), M(.2, .33, -.735, -PI / 2), { zones: [Z.plastic] })
  H.add(tube([[.2, .33, -.77], [.24, .32, -.765], [.25, .29, -.745]], .0025, 4, 8), IDM, { zones: [Z.steelDk] })
  H.add(box(.14, .06, .004, .001), M(-.18, .34, -.737), { zones: [Z.alu] })
  bolts(H, IDM, [[-.24, .365, -.738], [-.12, .365, -.738], [-.24, .315, -.738], [-.12, .315, -.738]], V(0, 0, -1), .5, Z.steel, rnd)
  H.add(tube([[-.1, .4, -.736], [-.1, .4, -.77], [.08, .4, -.77], [.08, .4, -.736]], .0065, 6, 20), IDM, { zones: [Z.steelDk] })
  // антенны: за модулем длинный штырь, сзади слева короткий, и шайба спутниковой навигации
  for (const [x, z, Lw, idx] of [[-.42, -.62, 1.02, 0], [.42, -.64, .46, 1]]) {
    H.add(prism([[-.035, 0], [.035, 0], [.035, .018], [-.035, .018]], .06, .004), M(x, .447, z), { zones: [Z.paintDk] })
    bolts(H, IDM, [[x - .022, .465, z - .025], [x + .022, .465, z - .025], [x - .022, .465, z + .025], [x + .022, .465, z + .025]], V(0, 1, 0), .6, Z.steel, rnd)
    const y0 = .465, Lt = Lw + .1
    const bend = p => [Math.min(1, Math.max(0, (p.y - y0) / Lt)), idx]
    A.add(lathe([[0, 0], [.022, 0, 1], [.022, .012, 1], [.012, .02], [0, .02]], 12), M(x, y0, z), { zones: [Z.steelDk], bend })
    const spring = [[.0105, .02]]; for (let i = 0; i < 12; i++) spring.push([i % 2 ? .0105 : .0135, .025 + i * .0055])
    spring.push([.009, .095])
    A.add(lathe(spring, 8), M(x, y0, z), { zones: [Z.steelDk], bend })
    const whip = [[0, .09], [.0055, .09, 1]]; const n = Math.ceil(Lw / .08)
    for (let i = 0; i <= n; i++) { const t = i / n; whip.push([.0048 - .0029 * t, .1 + t * Lw]) }
    whip.push([0, .1 + Lw + .002])
    A.add(lathe(whip, 6), M(x, y0, z), { zones: [Z.cable], bend })
    A.add(lathe([[0, -.006], [.006, -.004], [.006, .004], [0, .006]], 6), M(x, y0 + .1 + Lw, z), { zones: [Z.cable], bend })
  }
  H.add(lathe([[0, 0], [.036, 0, 1], [.036, .006], [.028, .018], [.0, .022]], 16), M(.44, .447, -.5), { zones: [Z.plastic] })
}
let ROLL_Y = null
const rollerY = z => ROLL_Y(z)

// ---------- модуль: пакет труб, ОЭБ, ПКТМ ----------
function buildTurret(P, H, O, rnd) {
  const CAM = { zones: [Z.camo] }
  // поворотная плита-погон и основание модуля
  P.add(lathe([[0, 0], [.298, 0, 1], [.298, .022, 1], [.288, .03, 1], [0, .03]], 32), IDM, CAM)
  const rb = []; for (let i = 0; i < 16; i++) { const a = i / 16 * TAU + .1; rb.push([Math.cos(a) * .277, .03, Math.sin(a) * .277]) }
  bolts(H, IDM, rb, V(0, 1, 0), .85, Z.paintDk, rnd)
  P.add(prism([[-.3, .03], [.24, .03], [.27, .05], [.25, .07], [-.3, .07]], .8, .008), IDM, CAM)
  bolts(H, IDM, [[-.36, .07, .2], [-.2, .07, .22], [.2, .07, .22], [.36, .07, .2], [-.36, .07, -.27], [.36, .07, -.27]], V(0, 1, 0), .9, Z.paintDk, rnd)
  // ОЭБ — центральный бронекороб
  P.add(prism([[-.22, .07], [.17, .07], [.21, .12], [.21, .42], [.15, .54], [-.22, .54]], .25, .012), IDM, CAM)
  const ob = []; for (const s of [1, -1]) for (const y of [.16, .3, .44]) for (const z of [-.16, .07]) ob.push([s * .125, y, z])
  for (const p of ob) bolts(H, IDM, [p], V(Math.sign(p[0]), 0, 0), .9, Z.paintDk, rnd)
  // окна: ТВ-камера, тепловизор, дальномер
  const fm = (x, y) => mul(M(x, y, .21), AZ)
  H.add(lathe([[0, 0], [.046, 0, 1], [.046, .016, 1], [.03, .022]], 20), fm(.055, .31), { zones: [Z.steelDk] })
  H.add(lathe([[.036, .023], [.031, .012]], 20), fm(.055, .31), { zones: [Z.hole] })
  O.add(lathe([[.031, .012], [0, .018]], 20), fm(.055, .31), { zones: [Z.glass] })
  P.add(prism([[0, -.045], [.016, -.045], [.016, .045], [0, .045]], .09, .004), M(-.058, .31, .21), CAM)
  H.add(box(.068, .068, .004, .001), M(-.058, .31, .2275), { zones: [Z.hole] })
  O.add(box(.062, .062, .003, .001), M(-.058, .31, .229), { zones: [Z.germ] })
  for (const x of [-.032, .032]) {
    H.add(lathe([[0, 0], [.019, 0, 1], [.019, .012, 1], [.011, .016]], 14), fm(x, .19), { zones: [Z.steelDk] })
    O.add(lathe([[.012, .01], [0, .013]], 14), fm(x, .19), { zones: [Z.glass] })
  }
  // бронекозырёк над окнами
  P.add(prism([[0, 0], [.075, 0], [.075, .009], [0, .009]], .24, .003), M(0, .425, .205, .3), CAM)
  for (const s of [1, -1]) P.add(prism([[0, 0], [.068, -.022], [.068, 0]], .008, .002), M(s * .116, .425, .205, .3), CAM)
  H.add(cyl(.009, .25, 10, .002), mul(M(0, .428, .205), AX), { zones: [Z.steelDk] })
  // проушины, датчиковая головка, шайба навигации
  for (const s of [1, -1]) H.add(ring(.016, .0045, 5, 10), M(s * .08, .552, -.14, 0, PI / 2), { zones: [Z.steelDk], edge: 1 })
  H.add(cyl(.032, .04, 14, .004), M(0, .56, .01), { zones: [Z.steelDk] })
  P.add(prism([[-.07, .575], [.07, .575], [.095, .6], [.095, .69], [.06, .72], [-.07, .72]], .15, .008), IDM, CAM)
  H.add(box(.11, .066, .006, .002), M(0, .645, .096), { zones: [Z.hole] })
  O.add(box(.1, .056, .004, .001), M(0, .645, .098), { zones: [Z.glass] })
  H.add(lathe([[0, 0], [.028, 0, 1], [.028, .006], [.022, .016], [0, .02]], 14), M(0, .72, -.02), { zones: [Z.plastic] })
  // слева (+X): пакет 4 труб 2×2 в раме со стопорами
  const x0 = .3
  P.add(prism([[-.08, .07], [.08, .07], [.08, .155], [-.08, .155]], .1, .006), M(x0), CAM)
  P.add(prism([[-.31, .155], [.27, .155], [.27, .17], [-.31, .17]], .18, .004), M(x0), CAM)
  const tubeBody = lathe([[.0362, .045], [.0362, .29], [.0373, .293, 1], [.0373, .31, 1], [.0362, .313], [.0362, .5], [.0373, .503, 1], [.0373, .52, 1], [.0362, .523], [.0362, .725]], 18)
  const cap = lathe([[0, 0], [.033, 0, 1], [.0378, .006, 1], [.0378, .05, 1], [.0362, .052]], 18)
  const capF = lathe([[.0362, .718], [.0378, .72, 1], [.0378, .764, 1], [.033, .77, 1], [0, .77]], 18)
  for (const dx of [-.04, .04]) for (const y of [.215, .295]) {
    const tm = mul(M(x0 + dx, y, -.4), AZ)
    P.add(tubeBody, tm, { zones: [Z.olive] })
    H.add(cap, tm, { zones: [Z.rubber] }); H.add(capF, tm, { zones: [Z.rubber] })
  }
  for (const z of [.2, -.28]) {
    P.add(box(.177, .012, .035, .003), M(x0, .337, z), CAM)
    for (const s of [1, -1]) P.add(box(.012, .17, .035, .003), M(x0 + s * .0825, .255, z), CAM)
    P.add(box(.012, .15, .03, .003), M(x0, .255, z), CAM)
    // стопор: рычаг на шарнире
    H.add(cyl(.006, .05, 8), mul(M(x0 + .05, .35, z), AZ), { zones: [Z.steel] })
    H.add(prism([[-.015, 0], [.015, 0], [.012, .008], [-.012, .008]], .07, .002), M(x0 + .01, .346, z, 0, 0, .12), { zones: [Z.steelDk] })
    bolts(H, IDM, [[x0 - .07, .343, z], [x0 + .07, .343, z]], V(0, 1, 0), .8, Z.paintDk, rnd)
  }
  P.add(prism([[-.425, .18], [-.408, .18], [-.408, .335], [-.425, .335]], .17, .003), M(x0), CAM)
  bolts(H, IDM, [[x0 - .06, .2, -.426], [x0 + .06, .2, -.426], [x0 - .06, .318, -.426], [x0 + .06, .318, -.426]], V(0, 0, -1), .8, Z.paintDk, rnd)
  // справа (−X): ПКТМ на люльке, короб с лентой, гибкий рукав подачи
  const g0 = -.3
  P.add(prism([[-.12, .07], [.1, .07], [.1, .15], [-.12, .15]], .1, .006), M(g0), CAM)
  for (const s of [1, -1]) P.add(prism([[-.1, .15], [.08, .15], [.05, .255], [-.06, .255]], .012, .004), M(g0 + s * .058), CAM)
  H.add(cyl(.013, .15, 10, .002), mul(M(g0, .225, -.01), AX), { zones: [Z.steelDk] })
  P.add(prism([[-.22, .19], [.16, .19], [.16, .26], [-.22, .26]], .09, .006), M(g0), CAM)
  H.add(prism([[-.24, .26], [.1, .26], [.1, .35], [.085, .356], [-.24, .356]], .068, .005), M(g0), { zones: [Z.steelDk] })
  H.add(box(.066, .006, .27, .002), M(g0, .359, -.07), { zones: [Z.steelDk] })
  H.add(cyl(.006, .07, 8), mul(M(g0, .356, .085), AX), { zones: [Z.steel] })
  H.add(prism([[-.31, .27], [-.24, .27], [-.24, .34], [-.31, .34]], .06, .006), M(g0), { zones: [Z.steelDk] })
  H.add(box(.016, .012, .03, .002), M(g0 - .042, .3, -.02), { zones: [Z.steel] })
  H.add(lathe([[0, 0], [.007, 0, 1], [.007, .025, 1], [0, .025]], 8), mul(M(g0 - .05, .3, -.02), M(0, 0, 0, 0, 0, PI / 2)), { zones: [Z.steelDk] })
  const barrel = lathe([[0, 0], [.019, 0, 1], [.019, .045, 1], [.0135, .05], [.0128, .24], [.0122, .4], [.0118, .47], [.0118, .48, 1], [.0165, .535, 1], [.0165, .56, 1], [.0115, .562], [.0065, .56], [.0065, .545]], 14)
  H.add(barrel, mul(M(g0, .31, .1), AZ), { zones: [Z.steelDk] })
  H.add(lathe([[0, 0], [.0085, 0, 1], [.0085, .31, 1], [0, .31]], 10), mul(M(g0, .284, .1), AZ), { zones: [Z.steelDk] })
  H.add(box(.03, .04, .03, .004), M(g0, .295, .405), { zones: [Z.steelDk] })
  // короб с лентой и рукав подачи
  P.add(prism([[-.3, .07], [-.14, .07], [-.14, .24], [-.3, .24]], .16, .006), M(g0 - .02), CAM)
  for (const z of [-.26, -.18]) P.add(box(.164, .008, .01, .002), M(g0 - .02, .2, z), CAM)
  H.add(cyl(.006, .15, 8), mul(M(g0 - .02, .242, -.3), AX), { zones: [Z.steel] })
  bolts(H, IDM, [[g0 - .09, .24, -.15], [g0 + .05, .24, -.15]], V(0, 1, 0), .8, Z.paintDk, rnd)
  const chute = new T.CatmullRomCurve3([V(g0 - .055, .245, -.2), V(g0 - .1, .29, -.15), V(g0 - .095, .33, -.08), V(g0 - .045, .318, -.03)], false, 'centripetal')
  const link = box(.02, .046, .016, .003)
  for (let i = 0; i <= 13; i++) {
    const t = i / 13, p = chute.getPointAt(t), d = chute.getTangentAt(t)
    const m = new T.Matrix4().lookAt(V(), d, V(0, 1, 0)); m.setPosition(p)
    H.add(link, m, { zones: [Z.steelDk] })
  }
  // кабели вдоль модуля и распределительная коробка
  P.add(prism([[-.3, .07], [-.24, .07], [-.24, .15], [-.3, .15]], .24, .005), IDM, CAM)
  for (const x of [-.07, 0, .07]) H.add(lathe([[0, 0], [.011, 0, 1], [.011, .022, 1], [.008, .026], [0, .026]], 10), M(x, .11, -.3, -PI / 2), { zones: [Z.alu] })
  for (const [pts, r] of [
    [[[0, .3, -.22], [.03, .22, -.25], [.06, .14, -.3], [.07, .11, -.325]], .0075],
    [[[g0, .305, -.31], [g0 + .08, .25, -.3], [-.12, .16, -.31], [-.07, .11, -.325]], .007],
    [[[x0, .25, -.43], [x0 - .07, .2, -.4], [.16, .12, -.33], [0, .11, -.325]], .007],
    [[[0, .62, -.07], [.04, .6, -.17], [.07, .55, -.225], [.08, .4, -.226], [.06, .3, -.226]], .006]]) {
    H.add(tube(pts, r, 6, 22), IDM, { zones: [Z.cable] })
  }
  for (const y of [.36, .46]) H.add(box(.03, .014, .012, .002), M(.08, y, -.227), { zones: [Z.steelDk] })
}

// ---------- сборка ----------
export function makePlatform() {
  const rnd = rng(7)
  const shared = { uWear: { value: .6 }, uDust: { value: .4 }, uDirt: { value: .6 } }
  const pShared = { ...shared, uC0: { value: new T.Color(0x434733) }, uC1: { value: new T.Color(0x3a3329) }, uC2: { value: new T.Color(0x1f221c) }, uStencil: { value: stencilTex() }, uSt: { value: new T.Vector4(-.06, .33, .44, .066) } }
  const sway = { value: new T.Vector4() }
  const mats = {
    paintBody: paintMat(pShared, 0, true), paintTurret: paintMat(pShared, .465, false),
    hwBody: hwMat(shared, 0, 1), hwTurret: hwMat(shared, .465, 0), hwGear: hwMat(shared, 0, 0, null, .35), antenna: hwMat(shared, 0, 0, sway),
    optics: opticsMat()
  }
  // контур гусеницы: шаг траков кратен шагу зубьев ведущего колеса
  let p = .068, Rs = SP.N * p / TAU, path
  for (let i = 0; i < 8; i++) { path = beltPath(Rs); const n = Math.round(path.L / .068); p = path.L / n; Rs = SP.N * p / TAU }
  path = beltPath(Rs); const L = path.L, nLinks = Math.round(L / p); p = L / nLinks
  const sample = sampler(path.seg, L), tmp = [0, 0, 0, 0]
  const top = path.seg.find(q => !q.c && q.d[0] < -.9)
  ROLL_Y = z => { const t = (z - top.a[0]) / top.d[0]; return top.a[1] + top.d[1] * t - HP - RO.r }
  const spArc = path.seg.find(q => q.arc === 3)
  let k0 = Math.ceil(spArc.s / p); const phiB = spArc.a0 + (k0 * p - spArc.s) / Rs + PI / SP.N

  const root = new T.Group(); root.name = 'platm'
  const pivot = new T.Group(), PIV = .3; pivot.position.y = PIV; root.add(pivot)
  const body = new T.Group(); body.name = 'platm__body'; body.position.y = -PIV; pivot.add(body)
  const turret = new T.Group(); turret.name = 'platm__turret_yaw'; turret.position.set(0, .465, -.06); body.add(turret)

  const bP = new Bucket(), bH = new Bucket(), bO = new Bucket(), bA = new Bucket(true)
  buildBody(bP, bH, bO, bA, rnd)
  const tP = new Bucket(), tH = new Bucket(), tO = new Bucket()
  buildTurret(tP, tH, tO, rnd)
  const meshes = []
  const mesh = (g, m, parent, name) => { const o = new T.Mesh(g, m); o.name = name; o.castShadow = o.receiveShadow = true; parent.add(o); meshes.push(o); return o }
  mesh(bP.build(), mats.paintBody, body, 'platm__hull')
  mesh(bH.build(), mats.hwBody, body, 'platm__hull_hw')
  mesh(bO.build(), mats.optics, body, 'platm__cam_drive')
  const ant = mesh(bA.build(), mats.antenna, body, 'platm__antenna'); ant.castShadow = false
  mesh(tP.build(), mats.paintTurret, turret, 'platm__module')
  mesh(tH.build(), mats.hwTurret, turret, 'platm__module_hw')
  mesh(tO.build(), mats.optics, turret, 'platm__oeb_optics')

  const inst = (g, n, name) => { const o = new T.InstancedMesh(g, mats.hwGear, n); o.name = name; o.castShadow = o.receiveShadow = true; o.instanceMatrix.setUsage(T.DynamicDrawUsage); root.add(o); meshes.push(o); return o }
  const links = inst(trackLink(p), nLinks * 2, 'platm__track_link')
  const wheels = inst(roadWheel(), 12, 'platm__road')
  const sprockets = inst(sprocket(SP.N, Rs), 2, 'platm__sprocket')
  const idlers = inst(idler(), 2, 'platm__idler')
  const rollers = inst(roller(), 4, 'platm__roller')

  // пустышки для выносок и пыли (без вызовов отрисовки)
  const anchor = (parent, name, x, y, z) => { const o = new T.Object3D(); o.name = name; o.position.set(x, y, z); parent.add(o) }
  anchor(turret, 'platm__oeb', .055, .31, .235); anchor(turret, 'platm__rangefinder', 0, .19, .23); anchor(turret, 'platm__cam_top', 0, .645, .1)
  anchor(turret, 'platm__muzzle_1', -.3, .31, .662); anchor(turret, 'platm__rpg', .3, .255, .37)
  anchor(body, 'platm__cam_front', 0, .481, .54); anchor(body, 'platm__cam_rear', 0, .481, -.735); anchor(body, 'platm__antenna_1', -.42, .465, -.62)
  for (const [s, k] of [[1, 'L'], [-1, 'R']]) { anchor(root, 'platm__sprocket_' + k, s * TX, SP.y, SP.z); anchor(root, 'platm__track_contact_' + k, s * TX, 0, RW.z[0]) }

  // ---------- движение ----------
  const m4 = new T.Matrix4(), rx = new T.Matrix4()
  const ants = [{ w: TAU * 1.05, zeta: .07, x: 0, vx: 0, zz: 0, vz: 0, g: .035, lim: .16 }, { w: TAU * 2.1, zeta: .1, x: 0, vx: 0, zz: 0, vz: 0, g: .012, lim: .06 }]
  let lastT = null, lastD = 0, vel = 0, acc = 0, first = true
  function update(d = 0, t = 0) {
    if (lastT === null) { lastT = t; lastD = d }
    let dt = t - lastT; lastT = t; const dd = d - lastD; lastD = d
    if (!(dt > 0) || dt > .25) dt = 0
    if (dt > 0) {
      const vn = Math.max(-6, Math.min(6, dd / dt)), a = (vn - vel) / dt
      vel += (vn - vel) * Math.min(1, dt * 10); acc += (Math.max(-6, Math.min(6, a)) - acc) * Math.min(1, dt * 5)
    }
    // гусеница
    const off = -d
    for (let k = 0; k < nLinks; k++) {
      sample(k * p + off, tmp)
      const tz = tmp[2], ty = tmp[3]
      for (const s of [0, 1]) {
        m4.set(1, 0, 0, s ? -TX : TX, 0, -tz, -ty, tmp[1], 0, ty, -tz, tmp[0], 0, 0, 0, 1)
        links.setMatrixAt(k * 2 + s, m4)
      }
    }
    links.instanceMatrix.needsUpdate = true
    const aw = d / RW.r
    for (let i = 0; i < 6; i++) for (const s of [0, 1]) { rx.makeRotationX(aw + i * .9); rx.setPosition(s ? -TX : TX, RW.y, RW.z[i]); wheels.setMatrixAt(i * 2 + s, rx) }
    wheels.instanceMatrix.needsUpdate = true
    for (const s of [0, 1]) {
      rx.makeRotationX(-phiB + d / Rs); rx.setPosition(s ? -TX : TX, SP.y, SP.z); sprockets.setMatrixAt(s, rx)
      rx.makeRotationX(d / (ID.R - HP) + s); rx.setPosition(s ? -TX : TX, ID.y, ID.z); idlers.setMatrixAt(s, rx)
      for (let i = 0; i < 2; i++) { rx.makeRotationX(d / RO.r + i); rx.setPosition(s ? -TX : TX, ROLL_Y(RO.z[i]), RO.z[i]); rollers.setMatrixAt(s * 2 + i, rx) }
    }
    sprockets.instanceMatrix.needsUpdate = idlers.instanceMatrix.needsUpdate = rollers.instanceMatrix.needsUpdate = true
    if (first) { first = false; for (const o of [links, wheels, sprockets, idlers, rollers]) { o.computeBoundingSphere(); o.computeBoundingBox() } }
    // подрессоренный корпус: раскачка на ходу, приседание при разгоне, лёгкая дрожь привода
    const sp = Math.min(1, Math.abs(vel) / 1.5)
    pivot.position.y = PIV + .0024 * sp * (Math.sin(d * 8.3) + .5 * Math.sin(d * 13.1 + 1.3)) + .00025 * sp * Math.sin(t * 61)
    pivot.rotation.x = Math.max(-.008, Math.min(.008, -acc * .004)) + .0024 * sp * Math.sin(d * 3.7 + .4)
    pivot.rotation.z = .0018 * sp * Math.sin(d * 5.1 + 2)
    // антенны: пружина с затуханием, раскачка от разгона, кочек и ветра
    if (dt > 0) {
      const n = Math.ceil(dt / .012), h = dt / n
      for (let k = 0; k < n; k++) ants.forEach((A, i) => {
        const tt = t - dt + k * h, bump = sp * (Math.sin(d * 11.3 + i) * Math.sin(d * 3.1) * 1.2 + Math.sin(d * 17.7) * .5)
        const fz = -acc + bump * .5 + Math.sin(tt * 1.3 + i * 2) * .4, fx = bump * .7 + Math.sin(tt * 2.1 + i) * .35 + Math.sin(tt * .7) * .25
        A.vz += (-A.w * A.w * (A.zz - fz * A.g) - 2 * A.zeta * A.w * A.vz) * h; A.zz += A.vz * h
        A.vx += (-A.w * A.w * (A.x - fx * A.g) - 2 * A.zeta * A.w * A.vx) * h; A.x += A.vx * h
        const r = Math.hypot(A.x, A.zz); if (r > A.lim) { A.x *= A.lim / r; A.zz *= A.lim / r }
      })
    }
    sway.value.set(ants[0].x, ants[0].zz, ants[1].x, ants[1].zz)
  }
  update(0, 0)

  let tris = 0
  const bb = new T.Box3(), mm = new T.Matrix4(), vv = new T.Vector3(); root.updateMatrixWorld(true)
  for (const o of meshes) {
    if (o === ant) continue
    const pa = o.geometry.attributes.position, n = o.isInstancedMesh ? o.count : 1
    for (let j = 0; j < n; j++) { if (o.isInstancedMesh) { o.getMatrixAt(j, mm); mm.premultiply(o.matrixWorld) } else mm.copy(o.matrixWorld); for (let i = 0; i < pa.count; i += 3) bb.expandByPoint(vv.fromBufferAttribute(pa, i).applyMatrix4(mm)) }
  }
  const sz = bb.getSize(vv), size = { x: +sz.x.toFixed(3), y: +sz.y.toFixed(3), z: +sz.z.toFixed(3) } // замер без антенн, м
  for (const o of meshes) tris += o.geometry.attributes.position.count / 3 * (o.isInstancedMesh ? o.count : 1)
  root.userData = {
    code: 'platm', size, sizeWithAntenna: { ...size, y: +(.465 + .1 + 1.02 + .006).toFixed(3) }, ttx: { x: 1.2, y: 1.2, z: 1.6 }, tris: Math.round(tris), draws: meshes.length,
    note: 'Реконструкция по открытым фото, не заводской чертёж', paint: shared, body, turret,
    dispose() { for (const o of meshes) o.geometry.dispose(); for (const m of Object.values(mats)) m.dispose(); pShared.uStencil.value.dispose() }
  }
  return { root, update }
}
