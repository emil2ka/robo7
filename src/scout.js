import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

const _m4 = new T.Matrix4()
const _pos = new T.Vector3()
const _quat = new T.Quaternion()
const _scl = new T.Vector3(1, 1, 1)
const _euler = new T.Euler()

function mulberry32(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// ---------- Procedural PBR DataTextures (DOM-free, works in browser & Node) ----------

function makeNormalAndRoughMaps() {
  const S = 128
  const rand = mulberry32(12107)
  const h = new Float32Array(S * S)
  const r = new Float32Array(S * S)

  // Tileable multi-frequency height & roughness field
  const g1 = new Float32Array(16 * 16)
  const g2 = new Float32Array(32 * 32)
  for (let i = 0; i < g1.length; i++) g1[i] = rand()
  for (let i = 0; i < g2.length; i++) g2[i] = rand()

  const sampleGrid = (grid, N, u, v) => {
    const fx = ((u % 1) + 1) % 1 * N
    const fy = ((v % 1) + 1) % 1 * N
    const x0 = Math.floor(fx) % N
    const y0 = Math.floor(fy) % N
    const x1 = (x0 + 1) % N
    const y1 = (y0 + 1) % N
    const tx = fx - Math.floor(fx)
    const ty = fy - Math.floor(fy)
    const sx = tx * tx * (3 - 2 * tx)
    const sy = ty * ty * (3 - 2 * ty)
    const a = grid[y0 * N + x0] * (1 - sx) + grid[y0 * N + x1] * sx
    const b = grid[y1 * N + x0] * (1 - sx) + grid[y1 * N + x1] * sx
    return a * (1 - sy) + b * sy
  }

  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const u = x / S
      const v = y / S
      const low = sampleGrid(g1, 16, u, v)
      const mid = sampleGrid(g2, 32, u, v)
      const fine = (rand() - 0.5) * 0.35
      // Subtle directional brush streak
      const streak = (sampleGrid(g2, 32, u * 0.5, v * 3.0) - 0.5) * 0.22
      h[y * S + x] = low * 0.45 + mid * 0.35 + fine + streak
      r[y * S + x] = Math.min(1, Math.max(0, 0.55 + (low - 0.5) * 0.36 + (mid - 0.5) * 0.24 + fine * 0.25))
    }
  }

  const norData = new Uint8Array(S * S * 4)
  const roughData = new Uint8Array(S * S * 4)
  const strength = 2.1

  for (let y = 0; y < S; y++) {
    const ym = (y + S - 1) % S
    const yp = (y + 1) % S
    for (let x = 0; x < S; x++) {
      const xm = (x + S - 1) % S
      const xp = (x + 1) % S
      const dx = (h[y * S + xp] - h[y * S + xm]) * strength
      const dy = (h[yp * S + x] - h[ym * S + x]) * strength
      const inv = 1 / Math.sqrt(dx * dx + dy * dy + 1)
      const idx = (y * S + x) * 4
      norData[idx] = Math.round((-dx * inv * 0.5 + 0.5) * 255)
      norData[idx + 1] = Math.round((-dy * inv * 0.5 + 0.5) * 255)
      norData[idx + 2] = Math.round((inv * 0.5 + 0.5) * 255)
      norData[idx + 3] = 255

      const rv = Math.round(r[y * S + x] * 255)
      roughData[idx] = rv
      roughData[idx + 1] = rv
      roughData[idx + 2] = rv
      roughData[idx + 3] = 255
    }
  }

  const normalMap = new T.DataTexture(norData, S, S, T.RGBAFormat)
  normalMap.colorSpace = T.NoColorSpace
  normalMap.wrapS = normalMap.wrapT = T.RepeatWrapping
  normalMap.repeat.set(3, 3)
  normalMap.needsUpdate = true

  const roughnessMap = new T.DataTexture(roughData, S, S, T.RGBAFormat)
  roughnessMap.colorSpace = T.NoColorSpace
  roughnessMap.wrapS = roughnessMap.wrapT = T.RepeatWrapping
  roughnessMap.repeat.set(2, 2)
  roughnessMap.needsUpdate = true

  // Woven canvas normal map for truck tarpaulin
  const CS = 64
  const cData = new Uint8Array(CS * CS * 4)
  for (let y = 0; y < CS; y++) {
    for (let x = 0; x < CS; x++) {
      const wx = Math.sin((x / CS) * Math.PI * 16)
      const wy = Math.sin((y / CS) * Math.PI * 16)
      const dr = Math.sin((x / CS) * Math.PI * 2 + Math.sin((y / CS) * Math.PI * 4) * 0.4) * 0.35
      const dx = (wx * 0.35 + dr) * 0.55
      const dy = wy * 0.25
      const inv = 1 / Math.sqrt(dx * dx + dy * dy + 1)
      const idx = (y * CS + x) * 4
      cData[idx] = Math.round((-dx * inv * 0.5 + 0.5) * 255)
      cData[idx + 1] = Math.round((-dy * inv * 0.5 + 0.5) * 255)
      cData[idx + 2] = Math.round((inv * 0.5 + 0.5) * 255)
      cData[idx + 3] = 255
    }
  }
  const canvasNormal = new T.DataTexture(cData, CS, CS, T.RGBAFormat)
  canvasNormal.colorSpace = T.NoColorSpace
  canvasNormal.wrapS = canvasNormal.wrapT = T.RepeatWrapping
  canvasNormal.repeat.set(8, 5)
  canvasNormal.needsUpdate = true

  return { normalMap, roughnessMap, canvasNormal }
}

// ---------- Shared PBR Material Bank with Procedural 3D Camo & Weathering ----------

function attachWeatheringShader(mat, opts) {
  const {
    key,
    camo = false,
    c1 = [0.22, 0.25, 0.16],
    c2 = [0.38, 0.34, 0.23],
    c3 = [0.14, 0.16, 0.11],
    camoScale = 3.2,
    dirtH = 0.42,
    dirtStrength = 0.45,
    dustStrength = 0.16,
    wearStrength = 0.14
  } = opts

  mat.onBeforeCompile = shader => {
    shader.vertexShader =
      'varying vec3 vObjPos;\nvarying vec3 vObjNorm;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vObjPos = (instanceMatrix * vec4(transformed, 1.0)).xyz;
          vObjNorm = normalize(mat3(instanceMatrix) * objectNormal);
        #else
          vObjPos = transformed;
          vObjNorm = normalize(objectNormal);
        #endif`
      )

    const noiseGLSL = `
varying vec3 vObjPos;
varying vec3 vObjNorm;
float scH3(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float scN3(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(scH3(i + vec3(0.0,0.0,0.0)), scH3(i + vec3(1.0,0.0,0.0)), f.x),
        mix(scH3(i + vec3(0.0,1.0,0.0)), scH3(i + vec3(1.0,1.0,0.0)), f.x), f.y),
    mix(mix(scH3(i + vec3(0.0,0.0,1.0)), scH3(i + vec3(1.0,0.0,1.0)), f.x),
        mix(scH3(i + vec3(0.0,1.0,1.0)), scH3(i + vec3(1.0,1.0,1.0)), f.x), f.y),
    f.z
  );
}
float scFbm3(vec3 p) {
  return scN3(p) * 0.56 + scN3(p * 2.07 + 1.3) * 0.29 + scN3(p * 4.31 + 2.7) * 0.15;
}
`
    const f3 = arr => `${arr[0].toFixed(3)}, ${arr[1].toFixed(3)}, ${arr[2].toFixed(3)}`
    const camoBlock = camo
      ? `
        vec3 cp = vObjPos * ${camoScale.toFixed(3)};
        float w1 = scFbm3(cp + vec3(0.4, 0.2, 0.7));
        float w2 = scFbm3(cp * 1.45 + vec3(4.1, 1.7, 2.9));
        vec3 baseC = mix(vec3(${f3(c1)}), vec3(${f3(c2)}), smoothstep(0.44, 0.58, w1));
        baseC = mix(baseC, vec3(${f3(c3)}), smoothstep(0.56, 0.68, w2));
        diffuseColor.rgb = baseC * (0.86 + 0.28 * scN3(vObjPos * 14.0));
      `
      : `
        diffuseColor.rgb *= (0.90 + 0.20 * scN3(vObjPos * 12.0));
      `

    shader.fragmentShader =
      noiseGLSL +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          {
            ${camoBlock}
            vec3 oNorm = normalize(vObjNorm);
            float splat = scFbm3(vObjPos * 7.5 + vec3(2.3, 0.0, 5.1));
            float lowGrad = clamp(1.0 - vObjPos.y / ${dirtH.toFixed(3)}, 0.0, 1.0);
            float dirtAmt = lowGrad * lowGrad * (0.55 + 0.7 * splat) * ${dirtStrength.toFixed(3)};
            vec3 steppeMud = vec3(0.115, 0.088, 0.056);
            diffuseColor.rgb = mix(diffuseColor.rgb, steppeMud, clamp(dirtAmt, 0.0, 0.72));

            float topMask = smoothstep(0.35, 0.88, oNorm.y);
            float dustAmt = topMask * (0.5 + 0.5 * splat) * ${dustStrength.toFixed(3)};
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.185, 0.155, 0.108), clamp(dustAmt, 0.0, 0.35));

            float scratch = smoothstep(0.76, 0.88, scN3(vObjPos * 26.0)) * ${wearStrength.toFixed(3)};
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.24, 0.23, 0.21), scratch);
          }`
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          {
            float lowR = clamp(1.0 - vObjPos.y / ${dirtH.toFixed(3)}, 0.0, 1.0);
            float topR = smoothstep(0.4, 0.9, normalize(vObjNorm).y);
            roughnessFactor = clamp(roughnessFactor + lowR * ${(dirtStrength * 0.4).toFixed(3)} + topR * 0.07, 0.18, 0.95);
          }`
        )
  }
  mat.customProgramCacheKey = () => key
  return mat
}

let _MATS = null
function getMaterials() {
  if (_MATS) return _MATS
  const { normalMap, roughnessMap, canvasNormal } = makeNormalAndRoughMaps()

  const std = (name, color, metalness, roughness, opts = null) => {
    const m = new T.MeshStandardMaterial({
      name,
      color,
      metalness,
      roughness,
      normalMap,
      normalScale: new T.Vector2(0.22, 0.22),
      roughnessMap
    })
    if (opts) attachWeatheringShader(m, opts)
    return m
  }

  // Scout 3-tone matte steppe/olive sprayed camo (linear working color space)
  const paintScout = std('M_paint', 0x4b5139, 0.26, 0.68, {
    key: 'scout_camo_v1',
    camo: true,
    c1: [0.058, 0.068, 0.040], // muted steppe olive
    c2: [0.125, 0.108, 0.066], // dusty khaki-sand
    c3: [0.024, 0.028, 0.020], // dark charcoal-olive
    camoScale: 3.6,
    dirtH: 0.32,
    dirtStrength: 0.56,
    dustStrength: 0.20,
    wearStrength: 0.14
  })

  // Elevated scout sensor head camo (no lower-wheel mud, light steppe dust on top)
  const paintScoutHead = std('M_paint', 0x4b5139, 0.26, 0.66, {
    key: 'scout_head_camo_v1',
    camo: true,
    c1: [0.058, 0.068, 0.040],
    c2: [0.125, 0.108, 0.066],
    c3: [0.024, 0.028, 0.020],
    camoScale: 4.2,
    dirtH: 0.10,
    dirtStrength: 0.0,
    dustStrength: 0.22,
    wearStrength: 0.12
  })

  // Sentry (page 121 anti-tank) deeper olive drab with subtle camo breakup
  const paintSentry = std('M_paint', 0x3f4931, 0.30, 0.66, {
    key: 'sentry_camo_v1',
    camo: true,
    c1: [0.046, 0.060, 0.032],
    c2: [0.088, 0.086, 0.048],
    c3: [0.020, 0.025, 0.017],
    camoScale: 2.9,
    dirtH: 0.42,
    dirtStrength: 0.52,
    dustStrength: 0.18,
    wearStrength: 0.16
  })

  // Sentry olive-green wheel rims & RPG launch tubes (distinct muted olive green, no bright color)
  const paintOlive = std('M_paint', 0x3b4b2e, 0.32, 0.60, {
    key: 'olive_rim_v1',
    camo: false,
    dirtH: 0.32,
    dirtStrength: 0.48,
    dustStrength: 0.16,
    wearStrength: 0.12
  })

  // Truck body subtle military steppe-drab camo
  const paintTruck = std('M_paint', 0x454c36, 0.24, 0.68, {
    key: 'truck_camo_v1',
    camo: true,
    c1: [0.052, 0.064, 0.036],
    c2: [0.102, 0.092, 0.056],
    c3: [0.026, 0.031, 0.021],
    camoScale: 0.72,
    dirtH: 1.05,
    dirtStrength: 0.56,
    dustStrength: 0.22,
    wearStrength: 0.12
  })

  // Truck woven canvas canopy (matte khaki-olive tarpaulin)
  const canvas = new T.MeshStandardMaterial({
    name: 'M_plastic',
    color: 0x5c5743,
    metalness: 0.02,
    roughness: 0.92,
    normalMap: canvasNormal,
    normalScale: new T.Vector2(0.45, 0.45),
    roughnessMap
  })
  attachWeatheringShader(canvas, {
    key: 'truck_canvas_v1',
    camo: false,
    dirtH: 1.5,
    dirtStrength: 0.28,
    dustStrength: 0.22,
    wearStrength: 0.04
  })

  // Dark parkerized / blued structural steel
  const steelDark = std('M_steel_dark', 0x2c3034, 0.74, 0.48, {
    key: 'steel_dark_v1',
    camo: false,
    dirtH: 0.36,
    dirtStrength: 0.45,
    dustStrength: 0.14,
    wearStrength: 0.18
  })

  // Bare / brushed light steel (sentry plate track links, hydraulic rods, pins, cleats)
  const steelBare = std('M_steel_bare', 0x8d8d86, 0.84, 0.38, {
    key: 'steel_bare_v1',
    camo: false,
    dirtH: 0.28,
    dirtStrength: 0.42,
    dustStrength: 0.10,
    wearStrength: 0.10
  })

  // Bead-blasted aluminum (heatsinks, sensor bezels, light alloy brackets)
  const alu = std('M_alu', 0x7e807a, 0.72, 0.44, {
    key: 'alu_v1',
    camo: false,
    dirtH: 0.32,
    dirtStrength: 0.32,
    dustStrength: 0.12,
    wearStrength: 0.08
  })

  // Matte vulcanized rubber (tires, track pads, mudflaps, cable jackets)
  const rubber = std('M_rubber', 0x222322, 0.04, 0.86, {
    key: 'rubber_v1',
    camo: false,
    dirtH: 0.42,
    dirtStrength: 0.56,
    dustStrength: 0.16,
    wearStrength: 0.05
  })

  // Dark coated optical glass / smoked truck cab glass (no bright colors or glow)
  const optics = new T.MeshStandardMaterial({
    name: 'M_optics',
    color: 0x0e1416,
    metalness: 0.18,
    roughness: 0.09
  })

  // Dark polymer / fiberglass (antennas, handles, trim, interior seats/deck slats)
  const plastic = std('M_plastic', 0x2b2c27, 0.12, 0.68, {
    key: 'plastic_v1',
    camo: false,
    dirtH: 0.24,
    dirtStrength: 0.16,
    dustStrength: 0.14,
    wearStrength: 0.06
  })

  _MATS = {
    paintScout,
    paintScoutHead,
    paintSentry,
    paintOlive,
    paintTruck,
    canvas,
    steelDark,
    steelBare,
    alu,
    rubber,
    optics,
    plastic
  }
  return _MATS
}

// ---------- Geometry Normalization & Material Batching ----------

function prepGeo(rawGeo) {
  const g = rawGeo.index ? rawGeo.toNonIndexed() : rawGeo.clone()
  if (!g.attributes.normal) g.computeVertexNormals()
  if (!g.attributes.uv) {
    const count = g.attributes.position.count
    const uvs = new Float32Array(count * 2)
    const p = g.attributes.position
    for (let i = 0; i < count; i++) {
      uvs[i * 2] = p.getX(i) + p.getZ(i)
      uvs[i * 2 + 1] = p.getY(i)
    }
    g.setAttribute('uv', new T.BufferAttribute(uvs, 2))
  }
  // Keep only standard attributes so mergeGeometries never rejects mismatches
  for (const attr of Object.keys(g.attributes)) {
    if (attr !== 'position' && attr !== 'normal' && attr !== 'uv') {
      g.deleteAttribute(attr)
    }
  }
  return g
}

class Batcher {
  constructor() {
    this.map = new Map()
  }
  add(mat, geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
    const g = prepGeo(geo)
    if (x || y || z || rx || ry || rz || sx !== 1 || sy !== 1 || sz !== 1) {
      _euler.set(rx, ry, rz)
      _quat.setFromEuler(_euler)
      _pos.set(x, y, z)
      _scl.set(sx, sy, sz)
      _m4.compose(_pos, _quat, _scl)
      g.applyMatrix4(_m4)
    }
    let arr = this.map.get(mat)
    if (!arr) {
      arr = []
      this.map.set(mat, arr)
    }
    arr.push(g)
  }
  rbox(mat, w, h, d, r, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, segs = 1) {
    const cr = Math.min(r, w * 0.45, h * 0.45, d * 0.45)
    const g = new RoundedBoxGeometry(w, h, d, segs, cr)
    this.add(mat, g, x, y, z, rx, ry, rz)
    g.dispose()
  }
  // Lightweight 28-triangle chamfered prism (beveled edges, ~4x leaner than RoundedBoxGeometry)
  cbox(mat, w, h, d, b, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    const ch = Math.min(b, w * 0.35, h * 0.35)
    const hw = w * 0.5
    const hh = h * 0.5
    const shape = new T.Shape()
    shape.moveTo(-hw + ch, -hh)
    shape.lineTo(hw - ch, -hh)
    shape.lineTo(hw, -hh + ch)
    shape.lineTo(hw, hh - ch)
    shape.lineTo(hw - ch, hh)
    shape.lineTo(-hw + ch, hh)
    shape.lineTo(-hw, hh - ch)
    shape.lineTo(-hw, -hh + ch)
    shape.closePath()
    const g = new T.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false })
    g.translate(0, 0, -d * 0.5)
    this.add(mat, g, x, y, z, rx, ry, rz)
    g.dispose()
  }
  cyl(mat, rt, rb, h, segs, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, openEnded = false) {
    const g = new T.CylinderGeometry(rt, rb, h, segs, 1, openEnded)
    this.add(mat, g, x, y, z, rx, ry, rz)
    g.dispose()
  }
  bevelCyl(mat, r, h, bev, segs, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    const b = Math.min(bev, r * 0.35, h * 0.35)
    const hh = h * 0.5
    const pts = [
      new T.Vector2(0, -hh),
      new T.Vector2(r - b, -hh),
      new T.Vector2(r, -hh + b),
      new T.Vector2(r, hh - b),
      new T.Vector2(r - b, hh),
      new T.Vector2(0, hh)
    ]
    const g = new T.LatheGeometry(pts, segs)
    this.add(mat, g, x, y, z, rx, ry, rz)
    g.dispose()
  }
  extrude(mat, shape, depth, bev, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, bevSegs = 1) {
    const g = new T.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: bev > 0,
      bevelThickness: bev,
      bevelSize: bev,
      bevelSegments: bevSegs,
      curveSegments: 8
    })
    g.translate(0, 0, -depth * 0.5)
    this.add(mat, g, x, y, z, rx, ry, rz)
    g.dispose()
  }
  tube(mat, points, radius, tubSegs = 10, radSegs = 6) {
    const curve = new T.CatmullRomCurve3(points.map(p => new T.Vector3(p[0], p[1], p[2])))
    const g = new T.TubeGeometry(curve, tubSegs, radius, radSegs, false)
    this.add(mat, g)
    g.dispose()
  }
  strut(mat, a, b, r, segs = 6) {
    const va = new T.Vector3(a[0], a[1], a[2])
    const vb = new T.Vector3(b[0], b[1], b[2])
    const diff = vb.clone().sub(va)
    const len = diff.length()
    if (len < 1e-5) return
    const mid = va.clone().lerp(vb, 0.5)
    const g = new T.CylinderGeometry(r, r, len, segs, 1, true)
    const q = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), diff.normalize())
    g.applyQuaternion(q)
    g.translate(mid.x, mid.y, mid.z)
    this.add(mat, g)
    g.dispose()
  }
  bolt(mat, r, h, x, y, z, rx = 0, ry = 0, rz = 0) {
    this.cyl(mat, r, r, h, 6, x, y, z, rx, ry, rz)
  }
  flush(parent, prefix) {
    let idx = 0
    for (const [mat, geos] of this.map.entries()) {
      const merged = mergeGeometries(geos, false)
      for (const g of geos) g.dispose()
      const mesh = new T.Mesh(merged, mat)
      mesh.name = `${prefix}__${mat.name}_${idx++}`
      mesh.castShadow = true
      mesh.receiveShadow = true
      parent.add(mesh)
    }
    this.map.clear()
  }
}

// ---------- Closed Arc-Length Parameterized Track Loop ----------

/**
 * Builds a closed 2D loop in the (z, y) plane moving:
 *   TOP (+Z forward) -> FRONT idler arc (down) -> BOTTOM (-Z backward) -> REAR sprocket arc (up)
 * Returns exact arc-length lookup (z, y, rotX) where rotX aligns local +Y outward & local +Z along tangent.
 */
function buildTrackLoop(cfg) {
  const {
    zRear, yRear, rRear,
    zFront, yFront, rFront,
    zBotRear, zBotFront, yBot,
    rBotCorner = 0.078,
    topSag = 0.004,
    returnRollers = [] // array of {z, yTop} sorted ascending by z
  } = cfg

  const raw = []
  const pushArc = (cz, cy, rad, aStart, aEnd, steps) => {
    for (let i = 0; i <= steps; i++) {
      const a = aStart + (aEnd - aStart) * (i / steps)
      raw.push([cz + Math.cos(a) * rad, cy + Math.sin(a) * rad])
    }
  }

  // Exact external tangent outward-normal angle from circle 1 -> circle 2 (clockwise loop)
  const extBotTangent = (z1, y1, r1, z2, y2, r2) => {
    const dz = z2 - z1
    const dy = y2 - y1
    const dist = Math.hypot(dz, dy)
    const base = Math.atan2(dy, dz)
    const off = Math.asin(T.MathUtils.clamp((r1 - r2) / dist, -0.99, 0.99))
    return base + Math.PI * 0.5 - off
  }

  const yCorner = yBot + rBotCorner
  const aFrontDiag = extBotTangent(zFront, yFront, rFront, zBotFront, yCorner, rBotCorner)
  const aRearDiag = extBotTangent(zBotRear, yCorner, rBotCorner, zRear, yRear, rRear)

  // 1. Rear sprocket top -> Upper run -> Front idler top
  const topNodes = [[zRear, yRear + rRear]]
  for (const rr of returnRollers) topNodes.push([rr.z, rr.yTop])
  topNodes.push([zFront, yFront + rFront])

  for (let i = 0; i < topNodes.length - 1; i++) {
    const [z0, y0] = topNodes[i]
    const [z1, y1] = topNodes[i + 1]
    const segs = 6
    for (let j = 0; j < segs; j++) {
      const u = j / segs
      const sag = Math.sin(u * Math.PI) * topSag
      raw.push([z0 + (z1 - z0) * u, y0 + (y1 - y0) * u - sag])
    }
  }

  // 2. Front idler wrap (pi/2 clockwise down to tangent aFrontDiag)
  const aFrontEnd = aFrontDiag > Math.PI * 0.5 ? aFrontDiag - Math.PI * 2 : aFrontDiag
  pushArc(zFront, yFront, rFront, Math.PI * 0.5, aFrontEnd, 14)

  // 3. Smooth wrap around front road wheel down to flat bottom (-pi/2)
  pushArc(zBotFront, yCorner, rBotCorner, aFrontEnd, -Math.PI * 0.5, 6)

  // 4. Flat bottom ground run from front road wheel to rear road wheel
  const botSegs = 10
  for (let i = 1; i <= botSegs; i++) {
    const u = i / botSegs
    raw.push([zBotFront + (zBotRear - zBotFront) * u, yBot])
  }

  // 5. Smooth wrap around rear road wheel from -pi/2 up to tangent aRearDiag
  let aRearEnd = aRearDiag
  while (aRearEnd > -Math.PI * 0.5) aRearEnd -= Math.PI * 2
  pushArc(zBotRear, yCorner, rBotCorner, -Math.PI * 0.5, aRearEnd, 6)

  // 6. Rear sprocket wrap from aRearEnd clockwise up to -3pi/2 (== +pi/2)
  pushArc(zRear, yRear, rRear, aRearEnd, -Math.PI * 1.5, 14)

  // Remove near-duplicate consecutive vertices
  const pts = [raw[0]]
  for (let i = 1; i < raw.length; i++) {
    const prev = pts[pts.length - 1]
    const dz = raw[i][0] - prev[0]
    const dy = raw[i][1] - prev[1]
    if (dz * dz + dy * dy > 1e-7) pts.push(raw[i])
  }
  // Drop closing duplicate if equal to pts[0]
  if (pts.length > 2) {
    const a = pts[0]
    const b = pts[pts.length - 1]
    if ((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 < 1e-7) pts.pop()
  }

  const N = pts.length
  const cum = new Float32Array(N + 1)
  let total = 0
  for (let i = 0; i < N; i++) {
    const p0 = pts[i]
    const p1 = pts[(i + 1) % N]
    total += Math.hypot(p1[0] - p0[0], p1[1] - p0[1])
    cum[i + 1] = total
  }

  function sample(s) {
    let d = s % total
    if (d < 0) d += total
    // Binary search segment
    let lo = 0
    let hi = N - 1
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (cum[mid + 1] < d) lo = mid + 1
      else hi = mid
    }
    const p0 = pts[lo]
    const p1 = pts[(lo + 1) % N]
    const segLen = cum[lo + 1] - cum[lo]
    const t = segLen > 1e-7 ? (d - cum[lo]) / segLen : 0
    const z = p0[0] + (p1[0] - p0[0]) * t
    const y = p0[1] + (p1[1] - p0[1]) * t
    const tz = (p1[0] - p0[0]) / segLen
    const ty = (p1[1] - p0[1]) / segLen
    const rotX = Math.atan2(-ty, tz)
    return { z, y, rotX }
  }

  return { length: total, sample }
}

// ---------- Shared Wheel & Track Link Geometry Builders ----------

function makeSprocketGeo(outerR, hubW, teethCount, toothH, toothW) {
  const geos = []
  // Twin toothed rings (left & right of center guide horn channel)
  for (const side of [-1, 1]) {
    const xo = side * (hubW * 0.34)
    const disc = new T.CylinderGeometry(outerR, outerR, hubW * 0.22, 14)
    disc.rotateZ(Math.PI * 0.5)
    disc.translate(xo, 0, 0)
    geos.push(prepGeo(disc))
    disc.dispose()

    for (let i = 0; i < teethCount; i++) {
      const a = (i / teethCount) * Math.PI * 2
      const tg = new T.BoxGeometry(hubW * 0.16, toothH, toothW)
      tg.translate(xo, outerR + toothH * 0.35, 0)
      tg.rotateX(a)
      geos.push(prepGeo(tg))
      tg.dispose()
    }
  }
  // Central drive drum & hub cap
  const drum = new T.CylinderGeometry(outerR * 0.62, outerR * 0.62, hubW * 0.96, 12, 1, true)
  drum.rotateZ(Math.PI * 0.5)
  geos.push(prepGeo(drum))
  drum.dispose()

  const cap = new T.CylinderGeometry(outerR * 0.36, outerR * 0.42, hubW * 1.18, 10)
  cap.rotateZ(Math.PI * 0.5)
  geos.push(prepGeo(cap))
  cap.dispose()

  const merged = mergeGeometries(geos, false)
  for (const g of geos) g.dispose()
  return merged
}

function makeIdlerGeo(r, w, segs = 14) {
  const geos = []
  for (const side of [-1, 1]) {
    const rim = new T.CylinderGeometry(r, r, w * 0.26, segs)
    rim.rotateZ(Math.PI * 0.5)
    rim.translate(side * w * 0.30, 0, 0)
    geos.push(prepGeo(rim))
    rim.dispose()
  }
  const hub = new T.CylinderGeometry(r * 0.56, r * 0.56, w * 0.88, 10, 1, true)
  hub.rotateZ(Math.PI * 0.5)
  geos.push(prepGeo(hub))
  hub.dispose()

  const cap = new T.CylinderGeometry(r * 0.28, r * 0.34, w * 1.08, 8)
  cap.rotateZ(Math.PI * 0.5)
  geos.push(prepGeo(cap))
  cap.dispose()

  const merged = mergeGeometries(geos, false)
  for (const g of geos) g.dispose()
  return merged
}

function makeReturnRollerGeo(r, w) {
  const geos = []
  for (const side of [-1, 1]) {
    const rim = new T.CylinderGeometry(r, r, w * 0.28, 10)
    rim.rotateZ(Math.PI * 0.5)
    rim.translate(side * w * 0.30, 0, 0)
    geos.push(prepGeo(rim))
    rim.dispose()
  }
  const hub = new T.CylinderGeometry(r * 0.52, r * 0.52, w * 0.72, 8, 1, true)
  hub.rotateZ(Math.PI * 0.5)
  geos.push(prepGeo(hub))
  hub.dispose()
  const merged = mergeGeometries(geos, false)
  for (const g of geos) g.dispose()
  return merged
}

function makeRoadWheelPairGeo(r, w, segs = 12) {
  // Returns { tireGeo, hubGeo } for twin-flanged road wheel (center channel accepts track guide horn)
  const tireGeos = []
  const hubGeos = []
  for (const side of [-1, 1]) {
    const xo = side * w * 0.29
    const band = new T.CylinderGeometry(r, r, w * 0.28, segs)
    band.rotateZ(Math.PI * 0.5)
    band.translate(xo, 0, 0)
    tireGeos.push(prepGeo(band))
    band.dispose()

    const disc = new T.CylinderGeometry(r * 0.78, r * 0.78, w * 0.30, segs)
    disc.rotateZ(Math.PI * 0.5)
    disc.translate(xo, 0, 0)
    hubGeos.push(prepGeo(disc))
    disc.dispose()
  }
  const axle = new T.CylinderGeometry(r * 0.34, r * 0.34, w * 0.96, 8, 1, true)
  axle.rotateZ(Math.PI * 0.5)
  hubGeos.push(prepGeo(axle))
  axle.dispose()

  const tireGeo = mergeGeometries(tireGeos, false)
  const hubGeo = mergeGeometries(hubGeos, false)
  for (const g of tireGeos) g.dispose()
  for (const g of hubGeos) g.dispose()
  return { tireGeo, hubGeo }
}

/**
 * Scout rubber-padded track link (local +Y = outward toward ground on bottom run, local +Z = travel tangent).
 * Outer face sits at local y = +0.015 so bottom run centerline at y = 0.015 contacts Y = 0.000 exactly!
 */
function makeScoutTrackLinkGeos(trackW, pitch) {
  const shoeGeos = []
  const metalGeos = []

  // Beveled trapezoidal rubber-clad track shoe cross-section in (z, y) extruded along X (28 tris!)
  const hz = pitch * 0.43
  const shape = new T.Shape()
  shape.moveTo(-hz, -0.006)
  shape.lineTo(hz, -0.006)
  shape.lineTo(hz, 0.007)
  shape.lineTo(hz * 0.74, 0.015)
  shape.lineTo(-hz * 0.74, 0.015)
  shape.lineTo(-hz, 0.007)
  shape.closePath()
  const base = new T.ExtrudeGeometry(shape, { depth: trackW, bevelEnabled: false })
  base.translate(0, 0, -trackW * 0.5)
  base.rotateY(-Math.PI * 0.5)
  shoeGeos.push(prepGeo(base))
  base.dispose()

  // Central inner guide horn (pyramid, points inward toward -Y, 4 tris)
  const horn = new T.ConeGeometry(0.009, 0.022, 4, 1, true)
  horn.rotateX(Math.PI)
  horn.rotateY(Math.PI * 0.25)
  horn.translate(0, -0.017, 0)
  metalGeos.push(prepGeo(horn))
  horn.dispose()

  // Hinge pin + outer steel end-connectors (open-ended 5-sided = 10 tris, catches grazing light!)
  const pin = new T.CylinderGeometry(0.0046, 0.0046, trackW + 0.014, 5, 1, true)
  pin.rotateZ(Math.PI * 0.5)
  pin.translate(0, 0.001, pitch * 0.45)
  metalGeos.push(prepGeo(pin))
  pin.dispose()

  // Central steel cleat rib on outer face (local y up to +0.015)
  const cleat = new T.BoxGeometry(trackW * 0.94, 0.0032, 0.0075)
  cleat.translate(0, 0.0134, -pitch * 0.06)
  metalGeos.push(prepGeo(cleat))
  cleat.dispose()

  const shoeGeo = mergeGeometries(shoeGeos, false)
  const metalGeo = mergeGeometries(metalGeos, false)
  for (const g of shoeGeos) g.dispose()
  for (const g of metalGeos) g.dispose()
  return { shoeGeo, metalGeo }
}

/**
 * Sentry (page 121) lighter steel plate-style track link (outer face at local y = +0.014).
 */
function makeSentryTrackLinkGeos(trackW, pitch) {
  const plateGeos = []
  const pinGeos = []

  // Chamfered light-steel stamped plate with raised outer grouser profile (28 tris!)
  const hz = pitch * 0.42
  const shape = new T.Shape()
  shape.moveTo(-hz, -0.004)
  shape.lineTo(hz, -0.004)
  shape.lineTo(hz, 0.008)
  shape.lineTo(hz * 0.72, 0.014)
  shape.lineTo(-hz * 0.72, 0.014)
  shape.lineTo(-hz, 0.008)
  shape.closePath()
  const plate = new T.ExtrudeGeometry(shape, { depth: trackW, bevelEnabled: false })
  plate.translate(0, 0, -trackW * 0.5)
  plate.rotateY(-Math.PI * 0.5)
  plateGeos.push(prepGeo(plate))
  plate.dispose()

  // Dark steel hinge pin (open-ended 5-sided = 10 tris) & inner guide horn (4 tris)
  const pin = new T.CylinderGeometry(0.005, 0.005, trackW + 0.016, 5, 1, true)
  pin.rotateZ(Math.PI * 0.5)
  pin.translate(0, 0.002, pitch * 0.46)
  pinGeos.push(prepGeo(pin))
  pin.dispose()

  const horn = new T.ConeGeometry(0.010, 0.022, 4, 1, true)
  horn.rotateX(Math.PI)
  horn.rotateY(Math.PI * 0.25)
  horn.translate(0, -0.015, 0)
  pinGeos.push(prepGeo(horn))
  horn.dispose()

  const plateGeo = mergeGeometries(plateGeos, false)
  const pinGeo = mergeGeometries(pinGeos, false)
  for (const g of plateGeos) g.dispose()
  for (const g of pinGeos) g.dispose()
  return { plateGeo, pinGeo }
}

// ============================================================================
// 1. makeScout() — Малый гусеничный разведчик со стр. 121 (kzscoutT)
// ============================================================================

export function makeScout() {
  const M = getMaterials()
  const root = new T.Group()
  root.name = 'kzscoutT'

  const hullGroup = new T.Group()
  hullGroup.name = 'kzscoutT__body'
  root.add(hullGroup)

  const B = new Batcher()

  // Track geometry constants (XZ centered, Y=0 ground contact)
  const trackX = 0.305
  const trackW = 0.146
  const yBot = 0.015 // outer rubber pad sits at local y = +0.015 -> exact Y = 0.000
  const rRoad = 0.072
  const yRoad = yBot + 0.006 + rRoad // 0.093
  const roadZs = [-0.255, -0.085, 0.085, 0.255]

  const zRear = -0.420
  const yRear = 0.186
  const rSprocket = 0.100
  const rRearWrap = rSprocket + 0.010

  const zFront = 0.420
  const yFront = 0.194
  const rIdler = 0.094
  const rFrontWrap = rIdler + 0.010

  const rReturn = 0.030
  const yReturn = 0.254
  const returnZs = [-0.145, 0.145]

  const trackLoop = buildTrackLoop({
    zRear, yRear, rRear: rRearWrap,
    zFront, yFront, rFront: rFrontWrap,
    zBotRear: roadZs[0], zBotFront: roadZs[roadZs.length - 1], yBot,
    rBotCorner: rRoad + 0.006,
    topSag: 0.003,
    returnRollers: returnZs.map(z => ({ z, yTop: yReturn + rReturn + 0.006 }))
  })

  // Link count & exact matching sprocket tooth count
  const linksPerSide = Math.round(trackLoop.length / 0.052)
  const pitch = trackLoop.length / linksPerSide
  const sprocketTeeth = Math.max(10, Math.round((2 * Math.PI * rRearWrap) / pitch))

  // --- A. Armored Faceted Hull (viewed closely from rear & 3/4 side in prologue!) ---
  const hullW = 0.44
  // Side profile in (z, y) extruded along X
  const hullShape = new T.Shape()
  hullShape.moveTo(-0.37, 0.115) // lower rear belly bevel
  hullShape.lineTo(0.36, 0.115)  // flat armored belly
  hullShape.lineTo(0.455, 0.195) // lower nose glacis
  hullShape.lineTo(0.44, 0.275)  // upper nose lip
  hullShape.lineTo(0.28, 0.348)  // upper front glacis slope
  hullShape.lineTo(-0.29, 0.348) // top deck
  hullShape.lineTo(-0.445, 0.285) // sloped rear deck (radiator/louvers)
  hullShape.lineTo(-0.455, 0.175) // vertical rear transom
  hullShape.closePath()
  // Extrude along Z then rotate Y so profile X->Z, profile Y->Y, extrusion->X
  const hullGeo = new T.ExtrudeGeometry(hullShape, {
    depth: hullW - 0.024,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.012,
    bevelSegments: 2
  })
  hullGeo.translate(0, 0, -(hullW - 0.024) * 0.5)
  hullGeo.rotateY(-Math.PI * 0.5) // maps shape +X -> +Z! Wait: rotateY(-pi/2): (x,y,z)->(-z, y, x). Exact!
  B.add(M.paintScout, hullGeo)
  hullGeo.dispose()

  // Lower steel skid plate / belly armor
  B.cbox(M.steelDark, 0.38, 0.022, 0.72, 0.006, 0, 0.108, -0.005)

  // Side armored skirts & fenders over tracks
  for (const sx of [-1, 1]) {
    // Upper track fender deck
    B.cbox(M.paintScout, 0.162, 0.024, 0.86, 0.007, sx * trackX, 0.332, 0.0)
    // Sloped front mudguard nose
    B.cbox(M.paintScout, 0.162, 0.020, 0.17, 0.005, sx * trackX, 0.305, 0.475, 0.44, 0, 0)
    // Rear mudguard lip + flexible black rubber mudflap (prominent from behind!)
    B.cbox(M.paintScout, 0.162, 0.020, 0.13, 0.005, sx * trackX, 0.308, -0.468, -0.34, 0, 0)
    B.cbox(M.rubber, 0.152, 0.115, 0.010, 0.003, sx * trackX, 0.242, -0.525, 0.14, 0, 0)
    // Steel retainer bar & 3 bolts holding the rubber mudflap
    B.cbox(M.steelDark, 0.152, 0.016, 0.014, 0.002, sx * trackX, 0.296, -0.517, 0.14, 0, 0)
    for (const bx of [-0.052, 0, 0.052]) {
      B.bolt(M.steelBare, 0.005, 0.008, sx * trackX + bx, 0.296, -0.524, Math.PI * 0.5, 0, 0)
    }

    // Side structural skirt plate & bolt line
    B.cbox(M.paintScout, 0.024, 0.115, 0.78, 0.006, sx * (trackX + 0.072), 0.274, 0.0)
    B.cbox(M.steelDark, 0.018, 0.024, 0.72, 0.004, sx * (trackX + 0.080), 0.222, 0.0)
    for (let i = -3; i <= 3; i++) {
      B.bolt(M.steelBare, 0.0055, 0.008, sx * (trackX + 0.085), 0.312, i * 0.11, 0, 0, Math.PI * 0.5)
    }

    // Lower hull suspension mounting boxes & trailing torsion swing-arms
    B.cbox(M.steelDark, 0.042, 0.105, 0.72, 0.006, sx * 0.212, 0.145, 0.0)
    for (const rz of roadZs) {
      // Torsion housing boss + trailing arm to road wheel hub
      B.cyl(M.steelDark, 0.018, 0.018, 0.034, 8, sx * 0.232, 0.132, rz + 0.042, 0, 0, Math.PI * 0.5)
      B.strut(M.steelDark, [sx * 0.236, 0.132, rz + 0.042], [sx * (trackX - 0.04), yRoad, rz], 0.012, 6)
    }
    // Rear drive gearbox output housing & front idler tensioner arm
    B.cyl(M.steelDark, 0.042, 0.046, 0.068, 10, sx * 0.232, yRear, zRear, 0, 0, Math.PI * 0.5)
    B.cbox(M.steelDark, 0.036, 0.034, 0.085, 0.005, sx * 0.236, yFront, zFront - 0.025)
    // Return roller mounting stalks
    for (const rrz of returnZs) {
      B.cyl(M.steelDark, 0.011, 0.011, 0.085, 6, sx * 0.265, yReturn, rrz, 0, 0, Math.PI * 0.5, true)
    }

    // Side carrying/lifting handles (bent U-bars for 2-person carry)
    B.tube(M.steelDark, [
      [sx * 0.232, 0.352, -0.26],
      [sx * 0.265, 0.372, -0.25],
      [sx * 0.265, 0.372, -0.09],
      [sx * 0.232, 0.352, -0.08]
    ], 0.0075, 8, 5)
    B.tube(M.steelDark, [
      [sx * 0.232, 0.352, 0.10],
      [sx * 0.265, 0.372, 0.11],
      [sx * 0.265, 0.372, 0.25],
      [sx * 0.232, 0.352, 0.26]
    ], 0.0075, 8, 5)
  }

  // --- B. Hero Rear Detail (seen up close in prologue!) ---
  // Recessed rear service hatch panel
  B.cbox(M.steelDark, 0.34, 0.115, 0.018, 0.004, 0, 0.228, -0.462)
  B.cbox(M.paintScout, 0.30, 0.092, 0.014, 0.004, 0, 0.228, -0.468)
  // Perimeter hex bolts on rear service hatch
  for (const bx of [-0.132, -0.044, 0.044, 0.132]) {
    for (const by of [0.194, 0.262]) {
      B.bolt(M.steelBare, 0.0045, 0.007, bx, by, -0.476, Math.PI * 0.5, 0, 0)
    }
  }

  // Angled cooling louvers / radiator grille on rear upper deck slope
  B.cbox(M.steelDark, 0.30, 0.018, 0.125, 0.004, 0, 0.320, -0.365, -0.38, 0, 0)
  for (let i = 0; i < 5; i++) {
    const u = -0.044 + i * 0.022
    B.cbox(M.alu, 0.27, 0.006, 0.014, 0.0015, 0, 0.326 + u * 0.38, -0.365 + u, -0.14, 0, 0)
  }

  // Rear heavy tow shackles / clevises
  for (const sx of [-1, 1]) {
    B.cbox(M.steelDark, 0.026, 0.038, 0.040, 0.004, sx * 0.155, 0.160, -0.470)
    B.tube(M.steelBare, [
      [sx * 0.145, 0.162, -0.484],
      [sx * 0.145, 0.136, -0.506],
      [sx * 0.165, 0.136, -0.506],
      [sx * 0.165, 0.162, -0.484]
    ], 0.0065, 6, 5)
  }

  // Rear driving camera pod + protective steel brow + twin recessed dark lenses
  B.cbox(M.steelDark, 0.095, 0.040, 0.036, 0.006, 0, 0.285, -0.464)
  B.cyl(M.alu, 0.013, 0.014, 0.012, 10, 0, 0.285, -0.482, Math.PI * 0.5, 0, 0)
  B.cyl(M.optics, 0.010, 0.010, 0.006, 10, 0, 0.285, -0.487, Math.PI * 0.5, 0, 0)
  // Twin recessed rear marker/IR lamp housings (smoked dark glass, zero bright colors)
  for (const sx of [-1, 1]) {
    B.cbox(M.steelDark, 0.042, 0.022, 0.020, 0.004, sx * 0.165, 0.280, -0.458)
    B.cbox(M.optics, 0.030, 0.012, 0.006, 0.002, sx * 0.165, 0.280, -0.467)
  }

  // Waterproof MIL-spec circular bayonet connectors & braided cables on rear upper deck
  for (let i = 0; i < 2; i++) {
    const cx = -0.115 + i * 0.042
    B.cyl(M.alu, 0.011, 0.013, 0.024, 8, cx, 0.354, -0.255)
    B.cyl(M.steelDark, 0.0085, 0.0085, 0.018, 8, cx, 0.370, -0.255)
  }
  B.tube(M.rubber, [
    [-0.115, 0.374, -0.255],
    [-0.125, 0.392, -0.195],
    [-0.088, 0.372, -0.110],
    [-0.055, 0.365, -0.020]
  ], 0.0055, 8, 5)
  B.tube(M.rubber, [
    [-0.073, 0.374, -0.255],
    [-0.070, 0.388, -0.185],
    [-0.040, 0.368, -0.095],
    [-0.020, 0.365, -0.010]
  ], 0.0048, 8, 5)

  // Top battery hatch with hinges, gasket seam, and quick-release toggle clasps
  B.cbox(M.steelDark, 0.33, 0.010, 0.22, 0.003, 0, 0.354, -0.145)
  B.cbox(M.paintScout, 0.31, 0.016, 0.20, 0.005, 0, 0.360, -0.145)
  for (const sx of [-1, 1]) {
    B.cbox(M.steelBare, 0.018, 0.014, 0.032, 0.003, sx * 0.155, 0.365, -0.145)
    B.cyl(M.steelDark, 0.006, 0.006, 0.036, 6, sx * 0.095, 0.368, -0.042, 0, 0, Math.PI * 0.5)
  }

  // --- C. Front Brush Guard & Forward Driving Camera ---
  B.tube(M.steelDark, [
    [-0.21, 0.215, 0.455],
    [-0.21, 0.235, 0.505],
    [0.21, 0.235, 0.505],
    [0.21, 0.215, 0.455]
  ], 0.010, 9, 5)
  B.cbox(M.steelDark, 0.11, 0.044, 0.048, 0.007, 0, 0.300, 0.415, -0.22, 0, 0)
  B.cyl(M.alu, 0.014, 0.015, 0.014, 10, 0, 0.300, 0.438, Math.PI * 0.5, 0, 0)
  B.cyl(M.optics, 0.011, 0.011, 0.006, 10, 0, 0.300, 0.444, Math.PI * 0.5, 0, 0)
  for (const sx of [-1, 1]) {
    B.cbox(M.steelDark, 0.044, 0.026, 0.024, 0.004, sx * 0.145, 0.275, 0.448)
    B.cbox(M.optics, 0.032, 0.015, 0.006, 0.002, sx * 0.145, 0.275, 0.460)
  }

  // --- D. Protective Tubular Roll-Cage & Turret Base Pedestal ---
  B.bevelCyl(M.steelDark, 0.092, 0.042, 0.006, 14, 0, 0.370, 0.065)
  B.bevelCyl(M.alu, 0.072, 0.030, 0.004, 12, 0, 0.402, 0.065)
  // Twin protective roll-bar arches flanking the sensor head (iconic KZ scout silhouette)
  for (const sx of [-1, 1]) {
    B.tube(M.steelDark, [
      [sx * 0.175, 0.352, -0.055],
      [sx * 0.175, 0.515, -0.020],
      [sx * 0.155, 0.555, 0.065],
      [sx * 0.175, 0.515, 0.165],
      [sx * 0.175, 0.348, 0.215]
    ], 0.010, 10, 5)
  }
  // Crossbar bridging the two roll arches behind the head
  B.strut(M.steelDark, [-0.172, 0.520, -0.015], [0.172, 0.520, -0.015], 0.009, 5)

  // Whip antenna base spring mount on rear-left corner
  B.bevelCyl(M.steelDark, 0.019, 0.028, 0.004, 8, 0.175, 0.362, -0.285)
  B.cyl(M.steelBare, 0.011, 0.011, 0.036, 8, 0.175, 0.388, -0.285)

  B.flush(hullGroup, 'kzscoutT__hull')

  // --- E. Animated Pan-Tilt Sensor Head (2-4 draw calls: body + optics) ---
  const camHead = new T.Group()
  camHead.name = 'kzscoutT__cam_head'
  camHead.position.set(0, 0.420, 0.065)
  hullGroup.add(camHead)

  const HB = new Batcher()
  // Yoke arms & central armored optical housing
  HB.rbox(M.paintScoutHead, 0.175, 0.095, 0.145, 0.016, 0, 0.062, 0.005, 0, 0, 0, 1)
  HB.cbox(M.steelDark, 0.188, 0.024, 0.105, 0.006, 0, 0.012, 0.0)
  // Front protective lens hood / sunshade brow
  HB.cbox(M.steelDark, 0.168, 0.014, 0.042, 0.003, 0, 0.104, 0.088)
  // Main daylight camera bezel + thermal bezel + rangefinder bezel
  HB.cyl(M.alu, 0.030, 0.032, 0.022, 12, -0.036, 0.062, 0.078, Math.PI * 0.5, 0, 0)
  HB.cyl(M.alu, 0.023, 0.025, 0.020, 12, 0.040, 0.066, 0.077, Math.PI * 0.5, 0, 0)
  HB.cyl(M.alu, 0.012, 0.013, 0.016, 8, 0.040, 0.032, 0.076, Math.PI * 0.5, 0, 0)
  // Optical dark coated lenses
  HB.cyl(M.optics, 0.024, 0.024, 0.008, 12, -0.036, 0.062, 0.087, Math.PI * 0.5, 0, 0)
  HB.cyl(M.optics, 0.018, 0.018, 0.008, 12, 0.040, 0.066, 0.085, Math.PI * 0.5, 0, 0)
  HB.cyl(M.optics, 0.008, 0.008, 0.006, 8, 0.040, 0.032, 0.083, Math.PI * 0.5, 0, 0)
  // Compact 360° lidar puck on top of sensor head
  HB.bevelCyl(M.steelDark, 0.044, 0.018, 0.004, 14, 0, 0.118, -0.010)
  HB.cyl(M.optics, 0.040, 0.040, 0.032, 14, 0, 0.142, -0.010, 0, 0, 0, true)
  HB.bevelCyl(M.steelDark, 0.043, 0.014, 0.004, 14, 0, 0.163, -0.010)
  // Rear heat-sink fins on back of sensor pod (visible from behind!)
  for (let i = -3; i <= 3; i++) {
    HB.cbox(M.steelDark, 0.007, 0.068, 0.018, 0.0015, i * 0.020, 0.062, -0.072)
  }
  HB.flush(camHead, 'kzscoutT__head')

  // --- F. Flexible Whip Antenna (pivoted at spring base, 1 draw call) ---
  const antennaPivot = new T.Group()
  antennaPivot.name = 'kzscoutT__antenna_1'
  antennaPivot.position.set(0.175, 0.402, -0.285)
  hullGroup.add(antennaPivot)

  const AB = new Batcher()
  AB.cyl(M.plastic, 0.0022, 0.0052, 0.54, 5, 0, 0.27, 0)
  AB.cyl(M.plastic, 0.0055, 0.0040, 0.022, 5, 0, 0.545, 0)
  AB.flush(antennaPivot, 'kzscoutT__ant')

  // --- G. Rotating Wheels via InstancedMesh (5 draw calls total for all 16 wheels!) ---
  const sprocketGeo = makeSprocketGeo(rSprocket, trackW * 0.88, sprocketTeeth, 0.015, 0.013)
  const sprockets = new T.InstancedMesh(sprocketGeo, M.steelDark, 2)
  sprockets.name = 'kzscoutT__sprockets'
  sprockets.castShadow = sprockets.receiveShadow = true
  root.add(sprockets)

  const idlerGeo = makeIdlerGeo(rIdler, trackW * 0.84, 14)
  const idlers = new T.InstancedMesh(idlerGeo, M.paintScout, 2)
  idlers.name = 'kzscoutT__idlers'
  idlers.castShadow = idlers.receiveShadow = true
  root.add(idlers)

  const { tireGeo: roadTireGeo, hubGeo: roadHubGeo } = makeRoadWheelPairGeo(rRoad, trackW * 0.84, 12)
  const roadTires = new T.InstancedMesh(roadTireGeo, M.rubber, 8)
  const roadHubs = new T.InstancedMesh(roadHubGeo, M.paintScout, 8)
  roadTires.name = 'kzscoutT__road_tires'
  roadHubs.name = 'kzscoutT__road_hubs'
  roadTires.castShadow = roadTires.receiveShadow = true
  roadHubs.castShadow = roadHubs.receiveShadow = true
  root.add(roadTires, roadHubs)

  const returnGeo = makeReturnRollerGeo(rReturn, trackW * 0.72)
  const returnRollers = new T.InstancedMesh(returnGeo, M.steelDark, 4)
  returnRollers.name = 'kzscoutT__return_rollers'
  returnRollers.castShadow = returnRollers.receiveShadow = true
  root.add(returnRollers)

  // --- H. Animated Track Links via 2 InstancedMeshes (both sides = 2 draw calls!) ---
  const { shoeGeo, metalGeo } = makeScoutTrackLinkGeos(trackW, pitch)
  const totalLinks = linksPerSide * 2
  const trackShoes = new T.InstancedMesh(shoeGeo, M.rubber, totalLinks)
  const trackMetals = new T.InstancedMesh(metalGeo, M.steelBare, totalLinks)
  trackShoes.name = 'kzscoutT__track_shoes'
  trackMetals.name = 'kzscoutT__track_pins'
  trackShoes.castShadow = trackShoes.receiveShadow = true
  trackMetals.castShadow = trackMetals.receiveShadow = true
  root.add(trackShoes, trackMetals)

  // State for smooth antenna velocity response
  let lastDist = 0
  let lastTime = 0
  let smoothVel = 0

  function update(distanceMeters = 0, timeSeconds = 0) {
    const dist = Number.isFinite(distanceMeters) ? distanceMeters : 0
    const time = Number.isFinite(timeSeconds) ? timeSeconds : 0

    // Estimate velocity for realistic whip antenna flex & micro-chassis rumble
    const dt = time - lastTime
    if (dt > 1e-4 && dt < 0.5) {
      const instVel = (dist - lastDist) / dt
      smoothVel += (T.MathUtils.clamp(instVel, -6, 6) - smoothVel) * Math.min(1, dt * 7)
    } else if (Math.abs(dt) >= 0.5 || dt < 0) {
      smoothVel = 0
    }
    lastDist = dist
    lastTime = time

    // 1. Track links advancing smoothly along closed arc-length spline (zero slip!)
    let idx = 0
    for (const side of [-1, 1]) {
      const x = side * trackX
      for (let i = 0; i < linksPerSide; i++) {
        const s = i * pitch + dist
        const { z, y, rotX } = trackLoop.sample(s)
        _euler.set(rotX, 0, 0)
        _quat.setFromEuler(_euler)
        _pos.set(x, y, z)
        _m4.compose(_pos, _quat, _scl)
        trackShoes.setMatrixAt(idx, _m4)
        trackMetals.setMatrixAt(idx, _m4)
        idx++
      }
    }
    trackShoes.instanceMatrix.needsUpdate = true
    trackMetals.instanceMatrix.needsUpdate = true

    // 2. Rotating sprockets, idlers, road wheels, and return rollers (+rotX rolls forward toward +Z)
    const angSprocket = dist / rRearWrap
    const angIdler = dist / rFrontWrap
    const angRoad = dist / rRoad
    const angReturn = dist / rReturn

    for (let sIdx = 0; sIdx < 2; sIdx++) {
      const side = sIdx === 0 ? -1 : 1
      const x = side * trackX

      _euler.set(angSprocket, 0, 0)
      _quat.setFromEuler(_euler)
      _pos.set(x, yRear, zRear)
      _m4.compose(_pos, _quat, _scl)
      sprockets.setMatrixAt(sIdx, _m4)

      _euler.set(angIdler, 0, 0)
      _quat.setFromEuler(_euler)
      _pos.set(x, yFront, zFront)
      _m4.compose(_pos, _quat, _scl)
      idlers.setMatrixAt(sIdx, _m4)
    }
    sprockets.instanceMatrix.needsUpdate = true
    idlers.instanceMatrix.needsUpdate = true

    let rwIdx = 0
    for (const side of [-1, 1]) {
      const x = side * trackX
      for (const rz of roadZs) {
        _euler.set(angRoad, 0, 0)
        _quat.setFromEuler(_euler)
        _pos.set(x, yRoad, rz)
        _m4.compose(_pos, _quat, _scl)
        roadTires.setMatrixAt(rwIdx, _m4)
        roadHubs.setMatrixAt(rwIdx, _m4)
        rwIdx++
      }
    }
    roadTires.instanceMatrix.needsUpdate = true
    roadHubs.instanceMatrix.needsUpdate = true

    let rrIdx = 0
    for (const side of [-1, 1]) {
      const x = side * trackX
      for (const rrz of returnZs) {
        _euler.set(angReturn, 0, 0)
        _quat.setFromEuler(_euler)
        _pos.set(x, yReturn, rrz)
        _m4.compose(_pos, _quat, _scl)
        returnRollers.setMatrixAt(rrIdx++, _m4)
      }
    }
    returnRollers.instanceMatrix.needsUpdate = true

    // 3. Subtle chassis suspension micro-vibration when driving (tracks remain planted at Y=0)
    const speedMag = Math.min(1, Math.abs(smoothVel) * 0.5)
    hullGroup.position.y = speedMag * 0.0022 * Math.sin(dist * 32.0)
    hullGroup.rotation.x = -smoothVel * 0.004 + speedMag * 0.003 * Math.cos(dist * 19.0)
    hullGroup.rotation.z = speedMag * 0.0025 * Math.sin(dist * 13.0)

    // 4. Whip antenna realistic bend & steppe wind oscillation
    const windX = 0.035 * Math.sin(time * 2.3) + 0.018 * Math.sin(time * 5.7)
    const windZ = 0.028 * Math.cos(time * 1.9) + 0.015 * Math.sin(time * 4.9)
    const travelLag = -T.MathUtils.clamp(smoothVel * 0.055, -0.22, 0.22)
    antennaPivot.rotation.x = travelLag + windX + speedMag * 0.04 * Math.sin(dist * 21.0)
    antennaPivot.rotation.z = windZ + speedMag * 0.03 * Math.cos(dist * 17.0)

    // 5. Gentle reconnaissance sensor head stabilization / scan
    camHead.rotation.y = 0.14 * Math.sin(time * 0.55)
    camHead.rotation.x = 0.035 * Math.sin(time * 0.85 + 1.1)
  }

  // Initialize default pose at (0, 0)
  update(0, 0)

  return { root, update }
}

// ============================================================================
// 2. makeSentry() — Противотанковый гусеничный робот со стр. 121 (kzat)
// ============================================================================

export function makeSentry() {
  const M = getMaterials()
  const root = new T.Group()
  root.name = 'kzat'

  const B = new Batcher()

  // Running gear dimensions (wider, heavier tracked platform with bogies & light plate tracks)
  const trackX = 0.385
  const trackW = 0.175
  const yBot = 0.014 // outer plate rib at local +0.014 -> exact Y = 0.000
  const rRoller = 0.066
  const yRoller = yBot + 0.004 + rRoller // 0.084
  const bogieCenters = [-0.215, 0.215]
  const rollerOffsets = [-0.105, 0.105]

  const zRear = -0.535
  const yRear = 0.218
  const rSprocket = 0.128
  const rRearWrap = rSprocket + 0.009

  const zFront = 0.535
  const yFront = 0.218
  const rIdler = 0.124
  const rFrontWrap = rIdler + 0.009

  const rReturn = 0.034
  const yReturn = 0.302
  const returnZs = [-0.18, 0.18]

  const trackLoop = buildTrackLoop({
    zRear, yRear, rRear: rRearWrap,
    zFront, yFront, rFront: rFrontWrap,
    zBotRear: -0.32, zBotFront: 0.32, yBot,
    rBotCorner: rRoller + 0.004,
    topSag: 0.006, // noticeable metallic track sag per §7!
    returnRollers: returnZs.map(z => ({ z, yTop: yReturn + rReturn + 0.004 }))
  })

  const linksPerSide = Math.round(trackLoop.length / 0.064)
  const pitch = trackLoop.length / linksPerSide
  const sprocketTeeth = Math.max(11, Math.round((2 * Math.PI * rRearWrap) / pitch))

  // --- A. Open Square-Profile Steel Frame (visible tube ends, corner gussets, L-brackets) ---
  const fx = 0.268 // half-width of open frame
  const fyBot = 0.195
  const fyTop = 0.445
  const fzFront = 0.475
  const fzRear = -0.475
  const sq = 0.036 // 36mm square steel profile

  // Longitudinal upper & lower rails
  for (const sx of [-1, 1]) {
    B.cbox(M.paintSentry, sq, sq, fzFront - fzRear + 0.04, 0.004, sx * fx, fyTop, 0)
    B.cbox(M.paintSentry, sq, sq, fzFront - fzRear - 0.04, 0.004, sx * fx, fyBot, 0)
    // Open dark recessed tube ends at front & rear of top rails ("видны торцы и уголки")
    for (const sz of [-1, 1]) {
      B.cbox(M.steelDark, sq * 0.70, sq * 0.70, 0.008, 0.001, sx * fx, fyTop, sz * (fzFront + 0.020))
    }

    // 4 vertical frame posts per side + diagonal corner braces + bolted L-gussets
    for (const pz of [-0.44, -0.15, 0.15, 0.44]) {
      B.cbox(M.paintSentry, sq * 0.92, fyTop - fyBot, sq * 0.92, 0.004, sx * fx, (fyTop + fyBot) * 0.5, pz)
      // Corner L-brackets & bolts
      B.cbox(M.steelDark, 0.046, 0.046, 0.012, 0.002, sx * (fx - 0.016), fyTop - 0.032, pz + (pz > 0 ? -0.022 : 0.022))
      B.bolt(M.steelBare, 0.005, 0.009, sx * (fx + 0.020), fyTop - 0.024, pz, 0, 0, Math.PI * 0.5)
    }
    // Diagonal stiffening struts
    B.strut(M.paintSentry, [sx * fx, fyBot + 0.02, -0.43], [sx * fx, fyTop - 0.02, -0.16], 0.014, 4)
    B.strut(M.paintSentry, [sx * fx, fyBot + 0.02, 0.43], [sx * fx, fyTop - 0.02, 0.16], 0.014, 4)

    // Outer track frame beam & bogie mounting brackets
    B.cbox(M.steelDark, 0.042, 0.056, 1.06, 0.005, sx * (trackX - 0.105), 0.218, 0)
    // Cross-beams tying track frame to main open chassis
    for (const tz of [-0.38, 0.0, 0.38]) {
      B.cbox(M.steelDark, 0.12, 0.046, 0.046, 0.004, sx * 0.275, 0.212, tz)
    }

    // Bogie carriages (2 articulated 2-roller trucks per side)
    for (const bz of bogieCenters) {
      // Rocker beam connecting twin rollers
      B.cbox(M.steelDark, 0.038, 0.034, 0.245, 0.005, sx * (trackX - 0.068), 0.108, bz)
      // Suspension shock / spring strut up to track frame
      B.cyl(M.steelBare, 0.011, 0.011, 0.105, 6, sx * (trackX - 0.075), 0.165, bz, 0, 0, 0, true)
      B.cyl(M.steelDark, 0.020, 0.020, 0.052, 8, sx * (trackX - 0.075), 0.160, bz)
    }

    // Return roller mounting brackets
    for (const rrz of returnZs) {
      B.cyl(M.steelDark, 0.013, 0.013, 0.095, 6, sx * (trackX - 0.048), yReturn, rrz, 0, 0, Math.PI * 0.5, true)
    }
  }

  // Transverse cross-bars of open frame (front, mid, rear)
  for (const cz of [fzRear, -0.15, 0.15, fzFront]) {
    B.cbox(M.paintSentry, fx * 2 + sq, sq, sq, 0.004, 0, fyTop, cz)
    B.cbox(M.paintSentry, fx * 2, sq * 0.9, sq * 0.9, 0.004, 0, fyBot, cz)
  }
  // Front sloped bumper guard & tow eyes
  B.cbox(M.steelDark, 0.54, 0.032, 0.036, 0.005, 0, 0.235, 0.535)
  for (const sx of [-1, 1]) {
    B.strut(M.steelDark, [sx * 0.22, 0.20, 0.47], [sx * 0.22, 0.235, 0.53], 0.014, 5)
    B.strut(M.steelDark, [sx * 0.22, 0.44, 0.47], [sx * 0.22, 0.245, 0.53], 0.012, 5)
  }

  // --- B. Internal Battery & Drive Electronics Enclosure (visible through open frame!) ---
  B.rbox(M.paintSentry, 0.44, 0.19, 0.62, 0.010, 0, 0.305, -0.04, 0, 0, 0, 1)
  // Finned aluminum motor controller heatsink on rear face
  B.cbox(M.alu, 0.26, 0.12, 0.022, 0.003, 0, 0.305, -0.358)
  for (let i = -4; i <= 4; i++) {
    B.cbox(M.alu, 0.007, 0.11, 0.016, 0.001, i * 0.026, 0.305, -0.372)
  }
  // Twin electric drive motor drums flanking rear sprocket axle
  for (const sx of [-1, 1]) {
    B.bevelCyl(M.steelDark, 0.068, 0.145, 0.008, 12, sx * 0.18, 0.220, zRear, 0, 0, Math.PI * 0.5)
  }
  // Braided power cables from electronics box to drive motors & turntable
  B.tube(M.rubber, [
    [-0.14, 0.29, -0.35],
    [-0.20, 0.27, -0.44],
    [-0.20, 0.23, -0.51]
  ], 0.008, 6, 5)
  B.tube(M.rubber, [
    [0.14, 0.29, -0.35],
    [0.20, 0.27, -0.44],
    [0.20, 0.23, -0.51]
  ], 0.008, 6, 5)

  // --- C. Rotating Turntable Platform (поворотный диск) ---
  const turZ = 0.03
  B.bevelCyl(M.steelDark, 0.265, 0.034, 0.005, 18, 0, 0.468, turZ)
  B.bevelCyl(M.paintSentry, 0.248, 0.028, 0.005, 18, 0, 0.496, turZ)
  // Slew-ring bolt circle around turntable edge
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2
    B.bolt(M.steelBare, 0.006, 0.009, Math.cos(a) * 0.228, 0.513, turZ + Math.sin(a) * 0.228)
  }

  // --- D. Mast with Dome Camera (мачта с купольной камерой) ---
  const mastZ = turZ - 0.095
  B.bevelCyl(M.steelDark, 0.048, 0.032, 0.004, 10, 0, 0.522, mastZ)
  // Tubular steel mast with angled bracing strut
  B.cyl(M.paintSentry, 0.025, 0.029, 0.39, 10, 0, 0.725, mastZ, 0, 0, 0, true)
  B.strut(M.steelDark, [0, 0.52, mastZ - 0.11], [0, 0.74, mastZ - 0.015], 0.012, 5)
  // Upper camera shelf & protective shroud collar
  B.bevelCyl(M.steelDark, 0.098, 0.024, 0.004, 14, 0, 0.922, mastZ)
  B.cyl(M.paintSentry, 0.090, 0.094, 0.062, 14, 0, 0.962, mastZ)
  // Dark optical dome camera hemisphere (smoked coated glass, no bright colors!)
  const domeGeo = new T.SphereGeometry(0.084, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.55)
  B.add(M.optics, domeGeo, 0, 0.985, mastZ)
  domeGeo.dispose()
  // Auxiliary forward sight block on mast collar
  B.cbox(M.steelDark, 0.064, 0.046, 0.056, 0.006, 0, 0.875, mastZ + 0.048)
  B.cyl(M.optics, 0.014, 0.014, 0.008, 10, 0, 0.875, mastZ + 0.076, Math.PI * 0.5, 0, 0)

  // Whip antenna at rear-right corner of frame
  B.bevelCyl(M.steelDark, 0.018, 0.030, 0.004, 8, -0.24, 0.472, -0.42)
  B.cyl(M.plastic, 0.0022, 0.0055, 0.78, 5, -0.24, 0.87, -0.42)

  // --- E. Two RPG-26-style Tubes on U-Shaped Stanchions (2 трубы на П-образных стойках) ---
  // Exterior silhouette only, strictly static, no combat/firing functionality
  const elev = -0.065 // gentle +3.7° upward pitch (in Three.js -rotX tilts +Z upward!)
  const cradleY = 0.675
  const cradleZ = turZ + 0.055

  // Central elevation pedestal & trunnion crossbar
  for (const sx of [-1, 1]) {
    B.cbox(M.steelDark, 0.022, 0.165, 0.052, 0.004, sx * 0.075, 0.585, cradleZ)
  }
  B.cyl(M.steelBare, 0.014, 0.014, 0.34, 8, 0, cradleY - 0.012, cradleZ, 0, 0, Math.PI * 0.5)

  // Twin U-shaped brackets ("П-образные стойки") & 2 launch tubes at x = ±0.145
  for (const sx of [-1, 1]) {
    const tx = sx * 0.145
    // Longitudinal sub-bar supporting front & rear U-brackets
    B.cbox(M.steelDark, 0.032, 0.022, 0.42, 0.003, tx, cradleY - 0.028, cradleZ, elev, 0, 0)

    // Front & rear inverted-U / U-shaped cradle clamps
    for (const bz of [-0.165, 0.165]) {
      const cz = cradleZ + bz * Math.cos(elev)
      const cy = cradleY - bz * Math.sin(elev)
      // Base of U-bracket + twin vertical arms + top clamping strap
      B.cbox(M.steelDark, 0.096, 0.014, 0.028, 0.002, tx, cy - 0.014, cz, elev, 0, 0)
      for (const arm of [-1, 1]) {
        B.cbox(M.steelDark, 0.012, 0.095, 0.026, 0.002, tx + arm * 0.044, cy + 0.032, cz, elev, 0, 0)
      }
      B.cbox(M.steelBare, 0.096, 0.010, 0.022, 0.002, tx, cy + 0.076, cz, elev, 0, 0)
    }

    // RPG-26-style single-piece tube (L = 0.77 m, OD = 0.078 m, olive drab)
    const tubeY = cradleY + 0.035
    B.cyl(M.paintOlive, 0.039, 0.039, 0.77, 14, tx, tubeY, cradleZ, Math.PI * 0.5 + elev, 0, 0, true)
    // Rubberized front & rear protective end-caps / bell rims
    for (const end of [-0.382, 0.382]) {
      const ez = cradleZ + end * Math.cos(elev)
      const ey = tubeY - end * Math.sin(elev)
      B.cyl(M.rubber, 0.045, 0.045, 0.028, 12, tx, ey, ez, Math.PI * 0.5 + elev, 0, 0)
      B.cyl(M.steelDark, 0.035, 0.035, 0.032, 10, tx, ey, ez, Math.PI * 0.5 + elev, 0, 0)
    }
    // Folded sight frame & cocking lever silhouette on top of tube
    B.cbox(M.steelDark, 0.022, 0.018, 0.095, 0.003, tx, tubeY + 0.045, cradleZ + 0.11, elev, 0, 0)
    B.cbox(M.steelDark, 0.018, 0.016, 0.060, 0.002, tx, tubeY + 0.044, cradleZ - 0.14, elev, 0, 0)
  }

  // --- F. Smoke Discharger Cups (пусковые дымовых гранат, 3 per front shoulder) ---
  for (const sx of [-1, 1]) {
    B.cbox(M.steelDark, 0.095, 0.020, 0.095, 0.003, sx * 0.255, 0.472, 0.435)
    for (let i = 0; i < 3; i++) {
      const yaw = sx * (0.14 + i * 0.17)
      const pitchCup = -0.58 // angled ~33° upward forward
      const ox = sx * (0.225 + i * 0.032)
      const oz = 0.435 + (i === 1 ? 0.020 : 0)
      B.cyl(M.steelDark, 0.041, 0.041, 0.205, 10, ox, 0.545, oz + 0.045, Math.PI * 0.5 + pitchCup, yaw, 0, true)
      // Rubber protective muzzle cap
      B.cyl(M.rubber, 0.043, 0.043, 0.018, 10, ox + Math.sin(yaw) * 0.088, 0.602, oz + 0.132, Math.PI * 0.5 + pitchCup, yaw, 0)
    }
  }

  // --- G. Static Wheels with Olive-Green Rims ("зелёные ободья колёс") ---
  const sprGeo = makeSprocketGeo(rSprocket, trackW * 0.86, sprocketTeeth, 0.016, 0.015)
  const idlGeo = makeIdlerGeo(rIdler, trackW * 0.84, 14)
  const { tireGeo: rolTire, hubGeo: rolHub } = makeRoadWheelPairGeo(rRoller, trackW * 0.82, 12)
  const retGeo = makeReturnRollerGeo(rReturn, trackW * 0.74)

  for (const side of [-1, 1]) {
    const x = side * trackX
    B.add(M.paintOlive, sprGeo, x, yRear, zRear)
    B.add(M.paintOlive, idlGeo, x, yFront, zFront)
    for (const bz of bogieCenters) {
      for (const ro of rollerOffsets) {
        B.add(M.rubber, rolTire, x, yRoller, bz + ro)
        B.add(M.paintOlive, rolHub, x, yRoller, bz + ro)
      }
    }
    for (const rrz of returnZs) {
      B.add(M.steelDark, retGeo, x, yReturn, rrz)
    }
  }
  sprGeo.dispose()
  idlGeo.dispose()
  rolTire.dispose()
  rolHub.dispose()
  retGeo.dispose()

  B.flush(root, 'kzat__static')

  // --- H. Light Plate-Style Steel Track Links via 2 InstancedMeshes ---
  const { plateGeo, pinGeo } = makeSentryTrackLinkGeos(trackW, pitch)
  const totalLinks = linksPerSide * 2
  const trackPlates = new T.InstancedMesh(plateGeo, M.steelBare, totalLinks)
  const trackPins = new T.InstancedMesh(pinGeo, M.steelDark, totalLinks)
  trackPlates.name = 'kzat__track_plates'
  trackPins.name = 'kzat__track_pins'
  trackPlates.castShadow = trackPlates.receiveShadow = true
  trackPins.castShadow = trackPins.receiveShadow = true

  let idx = 0
  for (const side of [-1, 1]) {
    const x = side * trackX
    for (let i = 0; i < linksPerSide; i++) {
      const { z, y, rotX } = trackLoop.sample(i * pitch)
      _euler.set(rotX, 0, 0)
      _quat.setFromEuler(_euler)
      _pos.set(x, y, z)
      _m4.compose(_pos, _quat, _scl)
      trackPlates.setMatrixAt(idx, _m4)
      trackPins.setMatrixAt(idx, _m4)
      idx++
    }
  }
  trackPlates.instanceMatrix.needsUpdate = true
  trackPins.instanceMatrix.needsUpdate = true
  root.add(trackPlates, trackPins)

  return root
}

// ============================================================================
// 3. makeTruck() — Статичный транспортный грузовик 6×6 с открытой рампой
//    Край задней рампы ровно в z = 0, остальное в z > 0, контакт с землёй Y = 0
// ============================================================================

function makeTruckWheelGeos() {
  // Heavy military off-road tire (OD = 1.04 m, width = 0.36 m, flattened contact patch at bottom Y)
  const R = 0.52
  const W = 0.36
  const tireGeos = []
  const rimGeos = []

  // Rounded tire carcass via LatheGeometry around Y, then rotateZ(pi/2) so axle is X
  const hw = W * 0.5
  const prof = [
    new T.Vector2(0.280, -hw * 0.86),
    new T.Vector2(0.455, -hw),
    new T.Vector2(0.506, -hw * 0.72),
    new T.Vector2(0.510, 0),
    new T.Vector2(0.506, hw * 0.72),
    new T.Vector2(0.455, hw),
    new T.Vector2(0.280, hw * 0.86)
  ]
  const carcass = new T.LatheGeometry(prof, 18)
  carcass.rotateZ(Math.PI * 0.5)
  tireGeos.push(prepGeo(carcass))
  carcass.dispose()

  // Staggered off-road military tread lugs (12 pairs, symmetrical for both left & right mounting)
  const lugCount = 12
  for (let i = 0; i < lugCount; i++) {
    const a = (i / lugCount) * Math.PI * 2
    for (const side of [-1, 1]) {
      const lug = new T.BoxGeometry(W * 0.42, 0.022, 0.082)
      lug.translate(side * W * 0.22, R - 0.011, 0)
      lug.rotateX(a + (side > 0 ? Math.PI / lugCount : 0))
      tireGeos.push(prepGeo(lug))
      lug.dispose()
    }
  }

  // Heavy military steel wheel rim (outer face on +X, oriented outward via rotY = 0 / pi)
  const drum = new T.CylinderGeometry(0.285, 0.285, W * 0.80, 14)
  drum.rotateZ(Math.PI * 0.5)
  rimGeos.push(prepGeo(drum))
  drum.dispose()

  const flange = new T.CylinderGeometry(0.295, 0.275, 0.036, 14)
  flange.rotateZ(Math.PI * 0.5)
  flange.translate(W * 0.36, 0, 0)
  rimGeos.push(prepGeo(flange))
  flange.dispose()

  const hub = new T.CylinderGeometry(0.115, 0.135, 0.095, 10)
  hub.rotateZ(Math.PI * 0.5)
  hub.translate(W * 0.34, 0, 0)
  rimGeos.push(prepGeo(hub))
  hub.dispose()

  for (let j = 0; j < 8; j++) {
    const a = (j / 8) * Math.PI * 2
    const lug = new T.CylinderGeometry(0.014, 0.014, 0.022, 5)
    lug.rotateZ(Math.PI * 0.5)
    lug.translate(W * 0.40, Math.cos(a) * 0.195, Math.sin(a) * 0.195)
    rimGeos.push(prepGeo(lug))
    lug.dispose()
  }

  const tireGeo = mergeGeometries(tireGeos, false)
  const rimGeo = mergeGeometries(rimGeos, false)
  for (const g of tireGeos) g.dispose()
  for (const g of rimGeos) g.dispose()

  // Realistic subtle weight flattening on bottom contact patch (when wheel center is at y = 0.512)
  const pos = tireGeo.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i)
    if (y < -0.512) pos.setY(i, -0.512)
  }
  tireGeo.computeVertexNormals()

  return { tireGeo, rimGeo, centerY: 0.512 }
}

export function makeTruck() {
  const M = getMaterials()
  const root = new T.Group()
  root.name = 'truck'

  // Exact ramp & bed geometry specification
  const RAMP_LEN = 2.80      // horizontal projection z = 0.00 -> z = 2.80 m
  const BED_H = 1.12         // cargo bed deck top surface y = 1.12 m
  const RAMP_SLOPE = Math.hypot(RAMP_LEN, BED_H) // 3.0157 m
  const RAMP_ANGLE = Math.atan2(BED_H, RAMP_LEN) // 0.3805 rad (~21.80°)
  const RAMP_W = 2.16        // outer width of ramp
  const RAMP_CLEAR_W = 1.98  // usable track clearance between guide curbs

  root.userData.ramp = {
    height: BED_H,
    length: RAMP_LEN,
    slopeLength: Number(RAMP_SLOPE.toFixed(3)),
    angleDeg: Number(T.MathUtils.radToDeg(RAMP_ANGLE).toFixed(2)),
    width: RAMP_W,
    clearWidth: RAMP_CLEAR_W,
    surfaceYAtZ: z => T.MathUtils.clamp((z / RAMP_LEN) * BED_H, 0, BED_H)
  }

  const B = new Batcher()

  // --- A. Open Rear Loading Ramp (exact rear tip at z = 0.000, y = 0.000) ---
  // Side profile of the ramp deck in (z, y): top surface runs linearly from (0, 0) -> (2.80, 1.12)!
  // Underside runs parallel ~0.095 m below, tapering neatly to a 12 mm steel toe plate at z = 0.
  const rampShape = new T.Shape()
  rampShape.moveTo(0.0, 0.0)
  rampShape.lineTo(0.24, 0.0)
  rampShape.lineTo(RAMP_LEN, BED_H - 0.105)
  rampShape.lineTo(RAMP_LEN, BED_H)
  rampShape.lineTo(0.0, 0.012) // thin beveled approach lip at z = 0
  rampShape.closePath()
  const rampDeckGeo = new T.ExtrudeGeometry(rampShape, {
    depth: RAMP_W - 0.016,
    bevelEnabled: false
  })
  rampDeckGeo.translate(0, 0, -(RAMP_W - 0.016) * 0.5)
  rampDeckGeo.rotateY(-Math.PI * 0.5) // shape X -> +Z, shape Y -> +Y
  B.add(M.steelDark, rampDeckGeo)
  rampDeckGeo.dispose()

  // Ramp side guide curbs (keep tracked robots aligned) & structural side channels
  for (const sx of [-1, 1]) {
    const curbShape = new T.Shape()
    curbShape.moveTo(0.08, 0.032)
    curbShape.lineTo(RAMP_LEN - 0.02, BED_H - 0.008)
    curbShape.lineTo(RAMP_LEN - 0.02, BED_H + 0.075)
    curbShape.lineTo(0.18, 0.135)
    curbShape.lineTo(0.08, 0.055)
    curbShape.closePath()
    const curbGeo = new T.ExtrudeGeometry(curbShape, { depth: 0.085, bevelEnabled: false })
    curbGeo.translate(0, 0, -0.0425)
    curbGeo.rotateY(-Math.PI * 0.5)
    B.add(M.paintTruck, curbGeo, sx * (RAMP_W * 0.5 - 0.045), 0, 0)
    curbGeo.dispose()

    // Heavy rear hinge knuckles at z = 2.80, y = 1.07
    B.cyl(M.steelDark, 0.042, 0.042, 0.16, 10, sx * 0.72, BED_H - 0.055, RAMP_LEN + 0.01, 0, 0, Math.PI * 0.5)
    B.cyl(M.steelBare, 0.020, 0.020, 0.20, 8, sx * 0.72, BED_H - 0.055, RAMP_LEN + 0.01, 0, 0, Math.PI * 0.5)

    // Taut steel retention cables/chains from upper rear cargo portal to mid-ramp lugs
    const lugZ = 1.45
    const lugY = (lugZ / RAMP_LEN) * BED_H + 0.06
    B.cbox(M.steelDark, 0.04, 0.06, 0.08, 0.005, sx * (RAMP_W * 0.5 - 0.02), lugY, lugZ)
    B.strut(M.steelBare, [sx * 1.12, 2.28, 2.86], [sx * (RAMP_W * 0.5 - 0.02), lugY + 0.01, lugZ], 0.011, 5)

    // Under-bed hydraulic ramp actuator cylinder + bright bare-steel piston rod
    B.strut(M.steelDark, [sx * 0.88, 0.90, 3.45], [sx * 0.88, 0.98, 2.98], 0.034, 6)
    B.strut(M.steelBare, [sx * 0.88, 0.98, 2.98], [sx * 0.88, 1.02, 2.74], 0.018, 6)
  }

  // Longitudinal underside reinforcing stringers under the ramp
  for (const rx of [-0.62, -0.22, 0.22, 0.62]) {
    B.strut(M.steelDark, [rx, 0.03, 0.25], [rx, BED_H - 0.09, RAMP_LEN - 0.04], 0.026, 4)
  }

  // --- B. Cargo Bed & Open Rear Portal (z = 2.80 .. 7.04 m) ---
  const bedZ0 = RAMP_LEN
  const bedZ1 = 7.04
  const bedLen = bedZ1 - bedZ0 // 4.24 m
  const bedZc = (bedZ0 + bedZ1) * 0.5
  const bedW = 2.38

  // Main flat cargo deck (top at y = BED_H = 1.12 m)
  B.cbox(M.steelDark, bedW, 0.12, bedLen, 0.012, 0, BED_H - 0.06, bedZc)
  // Recessed interior wood/composite floor planking strip (flat at y = 1.12 m)
  B.cbox(M.plastic, bedW - 0.22, 0.014, bedLen - 0.14, 0.004, 0, BED_H - 0.007, bedZc)

  // Drop-side armored cargo walls (y = 1.12 .. 1.90 m) + vertical exterior ribs
  for (const sx of [-1, 1]) {
    B.cbox(M.paintTruck, 0.075, 0.78, bedLen, 0.012, sx * (bedW * 0.5 - 0.038), BED_H + 0.39, bedZc)
    // Top rail cap
    B.cbox(M.steelDark, 0.092, 0.045, bedLen + 0.02, 0.008, sx * (bedW * 0.5 - 0.038), BED_H + 0.79, bedZc)
    // Exterior stamped stiffening ribs & hinge lugs
    for (let i = 0; i <= 7; i++) {
      const rz = bedZ0 + 0.16 + i * ((bedLen - 0.32) / 7)
      B.cbox(M.paintTruck, 0.032, 0.70, 0.055, 0.005, sx * (bedW * 0.5 + 0.008), BED_H + 0.38, rz)
    }
    // Interior folded side bench & wheel-arch box (leaves 1.70 m wide central runway clear!)
    B.cbox(M.steelDark, 0.28, 0.16, 2.25, 0.012, sx * 0.96, BED_H + 0.08, 4.12)
    B.cbox(M.plastic, 0.06, 0.30, 3.60, 0.010, sx * 1.07, BED_H + 0.48, bedZc + 0.05)

    // Rear corner steel portal posts (frame the open rear canopy entrance)
    B.cbox(M.steelDark, 0.072, 1.88, 0.072, 0.008, sx * (bedW * 0.5 - 0.042), BED_H + 0.94, bedZ0 + 0.05)
    // Heavy steel mudflaps behind rear tandem wheels
    B.cbox(M.rubber, 0.42, 0.36, 0.016, 0.004, sx * 1.00, 0.38, 2.86, 0.08, 0, 0)
    // Recessed rear tail-light housing with dark smoked lenses & protective guard (no bright colors!)
    B.cbox(M.steelDark, 0.28, 0.10, 0.065, 0.008, sx * 0.90, 0.88, bedZ0 + 0.06)
    B.cbox(M.optics, 0.22, 0.065, 0.014, 0.003, sx * 0.90, 0.88, bedZ0 + 0.025)
  }

  // Front cargo bulkhead wall (separating cargo bed from cab)
  B.cbox(M.paintTruck, bedW, 1.82, 0.09, 0.012, 0, BED_H + 0.91, bedZ1 - 0.045)
  // Interior tied-down field equipment crate at front of cargo bed (adds depth when looking in from rear!)
  B.cbox(M.paintOlive, 0.82, 0.42, 0.56, 0.012, -0.32, BED_H + 0.21, bedZ1 - 0.42)
  B.cbox(M.steelDark, 0.48, 0.34, 0.48, 0.010, 0.42, BED_H + 0.17, bedZ1 - 0.40)

  // --- C. Arched Canvas Canopy with Rolled-Up Rear Flap (open portal for prologue!) ---
  // Arched roof cross-section in (x, y) extruded along Z (hollow shell: left wall, arched roof, right wall)
  const archW = bedW * 0.5 - 0.01
  const archBaseY = BED_H + 0.78 // 1.90 m
  const archShoulderY = 2.74
  const archPeakY = 3.12
  const archThick = 0.045

  const archShape = new T.Shape()
  archShape.moveTo(-archW, archBaseY)
  archShape.lineTo(-archW, archShoulderY)
  archShape.quadraticCurveTo(-archW * 0.92, archPeakY, -archW * 0.48, archPeakY)
  archShape.lineTo(archW * 0.48, archPeakY)
  archShape.quadraticCurveTo(archW * 0.92, archPeakY, archW, archShoulderY)
  archShape.lineTo(archW, archBaseY)
  // Inner face back
  archShape.lineTo(archW - archThick, archBaseY)
  archShape.lineTo(archW - archThick, archShoulderY - 0.02)
  archShape.quadraticCurveTo((archW - archThick) * 0.90, archPeakY - archThick, (archW - archThick) * 0.48, archPeakY - archThick)
  archShape.lineTo(-(archW - archThick) * 0.48, archPeakY - archThick)
  archShape.quadraticCurveTo(-(archW - archThick) * 0.90, archPeakY - archThick, -(archW - archThick), archShoulderY - 0.02)
  archShape.lineTo(-(archW - archThick), archBaseY)
  archShape.closePath()

  const canopyGeo = new T.ExtrudeGeometry(archShape, {
    depth: bedLen - 0.06,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.012,
    bevelSegments: 1,
    curveSegments: 6
  })
  canopyGeo.translate(0, 0, bedZ0 + 0.03)
  B.add(M.canvas, canopyGeo)
  canopyGeo.dispose()

  // Front canvas closure panel closing the front of the canopy
  B.cbox(M.canvas, bedW - 0.10, 1.15, 0.04, 0.012, 0, 2.50, bedZ1 - 0.05)

  // Internal & external canopy ribs (5 tubular steel bows visible inside)
  for (let i = 0; i < 5; i++) {
    const bz = bedZ0 + 0.14 + i * ((bedLen - 0.28) / 4)
    B.tube(M.steelDark, [
      [-archW + 0.06, archBaseY + 0.02, bz],
      [-archW + 0.06, archShoulderY - 0.04, bz],
      [-archW * 0.52, archPeakY - 0.06, bz],
      [archW * 0.52, archPeakY - 0.06, bz],
      [archW - 0.06, archShoulderY - 0.04, bz],
      [archW - 0.06, archBaseY + 0.02, bz]
    ], 0.022, 10, 5)
  }

  // Rolled-up rear tarpaulin curtain strapped across top of rear portal (authentic military look!)
  B.cyl(M.canvas, 0.115, 0.115, bedW - 0.18, 10, 0, 2.86, bedZ0 + 0.04, 0, 0, Math.PI * 0.5)
  for (const sx of [-0.72, 0, 0.72]) {
    B.cyl(M.steelDark, 0.122, 0.122, 0.032, 10, sx, 2.86, bedZ0 + 0.04, 0, 0, Math.PI * 0.5, true)
  }

  // --- D. Heavy 6×6 Ladder Chassis, Axles, Suspension & Under-Body Equipment ---
  const axleZs = [3.42, 4.70, 8.15] // rear tandem + front steering axle
  const wheelX = 0.99

  // Longitudinal C-channel steel frame rails
  for (const sx of [-1, 1]) {
    B.cbox(M.steelDark, 0.11, 0.24, 6.50, 0.012, sx * 0.44, 0.84, 6.12)
  }
  // Crossmembers & rear underrun bumper beam
  for (const cz of [2.94, 4.06, 5.55, 7.12, 9.25]) {
    B.cbox(M.steelDark, 0.94, 0.16, 0.14, 0.010, 0, 0.82, cz)
  }

  // 3 Live Axles + central differential housings + leaf spring packs
  for (const az of axleZs) {
    B.cyl(M.steelDark, 0.072, 0.072, wheelX * 2, 8, 0, 0.52, az, 0, 0, Math.PI * 0.5, true)
    B.bevelCyl(M.steelDark, 0.175, 0.24, 0.03, 10, 0, 0.52, az, Math.PI * 0.5, 0, 0)
  }
  // Rear tandem bogie balance leaf springs
  for (const sx of [-1, 1]) {
    B.cbox(M.steelDark, 0.10, 0.11, 1.48, 0.012, sx * 0.58, 0.68, 4.06)
    B.cbox(M.steelDark, 0.09, 0.08, 1.15, 0.010, sx * 0.54, 0.68, 8.15)
  }
  // Driveshaft linking transfer case to rear tandem
  B.cyl(M.steelDark, 0.042, 0.042, 4.65, 6, 0, 0.62, 5.78, Math.PI * 0.5, 0, 0, true)

  // Left-side armored fuel tank with mounting straps & boarding step
  B.rbox(M.paintTruck, 0.52, 0.44, 1.25, 0.035, 0.86, 0.72, 6.18, 0, 0, 0, 1)
  for (const sz of [5.80, 6.56]) {
    B.cbox(M.steelDark, 0.55, 0.47, 0.045, 0.006, 0.86, 0.72, sz)
  }
  // Right-side battery box & twin compressed-air brake tanks
  B.cbox(M.steelDark, 0.44, 0.36, 0.58, 0.018, -0.84, 0.74, 6.45)
  B.cyl(M.steelDark, 0.11, 0.11, 0.72, 8, -0.82, 0.62, 5.75, Math.PI * 0.5, 0, 0)
  B.cyl(M.steelDark, 0.11, 0.11, 0.72, 8, -0.82, 0.82, 5.75, Math.PI * 0.5, 0, 0)

  // Vertical exhaust muffler & stack behind right side of cab + spare tire rack behind left side of cab
  B.cyl(M.steelDark, 0.11, 0.11, 0.95, 8, -0.92, 1.65, 7.16)
  B.cyl(M.steelBare, 0.048, 0.048, 0.78, 8, -0.92, 2.48, 7.16, 0, 0, 0, true)
  // Spare wheel carrier frame between cab & cargo bed
  B.cbox(M.steelDark, 0.36, 0.96, 0.16, 0.010, 0.54, 1.56, 7.16)

  // --- E. Military Cab-Over-Engine Cab (z = 7.30 .. 9.48 m, completely logo-free) ---
  const cabW = 2.34
  // Side profile of cab in (z, y) extruded across X
  const cabShape = new T.Shape()
  cabShape.moveTo(7.32, 1.04) // lower rear corner
  cabShape.lineTo(9.38, 1.04) // lower front skirt
  cabShape.lineTo(9.46, 1.24) // lower front nose bevel
  cabShape.lineTo(9.46, 1.88) // front grille face
  cabShape.lineTo(9.38, 1.98) // windshield base ledge
  cabShape.lineTo(9.18, 2.74) // raked windshield line
  cabShape.lineTo(9.05, 2.86) // upper brow bevel
  cabShape.lineTo(7.42, 2.86) // flat cab roof
  cabShape.lineTo(7.32, 2.74) // upper rear cab corner
  cabShape.closePath()
  const cabGeo = new T.ExtrudeGeometry(cabShape, {
    depth: cabW - 0.10,
    bevelEnabled: true,
    bevelThickness: 0.05,
    bevelSize: 0.045,
    bevelSegments: 2
  })
  cabGeo.translate(0, 0, -(cabW - 0.10) * 0.5)
  cabGeo.rotateY(-Math.PI * 0.5)
  B.add(M.paintTruck, cabGeo)
  cabGeo.dispose()

  // Split military windshield (recessed smoked glass with center divider & rubber gasket)
  B.cbox(M.rubber, 2.04, 0.70, 0.05, 0.012, 0, 2.36, 9.28, -0.255, 0, 0)
  for (const sx of [-1, 1]) {
    B.cbox(M.optics, 0.94, 0.62, 0.03, 0.008, sx * 0.50, 2.36, 9.30, -0.255, 0, 0)
    // Windshield wiper blades
    B.cbox(M.steelDark, 0.016, 0.42, 0.016, 0.003, sx * 0.52, 2.24, 9.35, -0.255, 0, sx * 0.25)
    // Side door windows (dark smoked glass) + recessed door frame & handle
    B.cbox(M.rubber, 0.04, 0.62, 0.96, 0.010, sx * (cabW * 0.5 - 0.005), 2.35, 8.46)
    B.cbox(M.optics, 0.025, 0.54, 0.88, 0.006, sx * (cabW * 0.5 + 0.008), 2.35, 8.46)
    B.cbox(M.steelDark, 0.032, 0.045, 0.14, 0.006, sx * (cabW * 0.5 + 0.012), 1.84, 7.82)

    // Front wheel arches / mudguards & twin boarding steps
    B.cbox(M.steelDark, 0.24, 0.06, 1.30, 0.012, sx * 1.12, 1.12, 8.15)
    B.cbox(M.steelDark, 0.18, 0.035, 0.46, 0.006, sx * 1.13, 0.56, 8.85)
    B.cbox(M.steelDark, 0.18, 0.035, 0.46, 0.006, sx * 1.13, 0.82, 8.85)

    // Heavy wing mirrors on tubular steel brackets
    B.tube(M.steelDark, [
      [sx * 1.16, 2.58, 8.95],
      [sx * 1.32, 2.58, 9.02],
      [sx * 1.32, 2.08, 9.02],
      [sx * 1.16, 2.08, 8.95]
    ], 0.012, 8, 5)
    B.cbox(M.steelDark, 0.045, 0.36, 0.17, 0.008, sx * 1.32, 2.34, 9.03, 0, sx * 0.22, 0)
  }

  // Front radiator grille with horizontal armored louvers (completely clean, zero emblems!)
  B.cbox(M.steelDark, 1.56, 0.52, 0.06, 0.012, 0, 1.56, 9.48)
  for (let i = 0; i < 6; i++) {
    B.cbox(M.paintTruck, 1.48, 0.034, 0.045, 0.006, 0, 1.36 + i * 0.08, 9.50)
  }

  // Heavy welded steel front bumper + recessed headlamps + stone-guard bars + tow shackles
  B.rbox(M.steelDark, 2.38, 0.30, 0.24, 0.018, 0, 0.90, 9.42)
  for (const sx of [-1, 1]) {
    B.cyl(M.steelDark, 0.095, 0.095, 0.06, 12, sx * 0.86, 0.91, 9.52, Math.PI * 0.5, 0, 0)
    B.cyl(M.optics, 0.078, 0.078, 0.025, 12, sx * 0.86, 0.91, 9.545, Math.PI * 0.5, 0, 0)
    // Tow clevis loop
    B.cbox(M.steelBare, 0.048, 0.075, 0.095, 0.008, sx * 0.44, 0.88, 9.56)
  }

  // Cab roof escape/observation hatch + snorkel air intake + whip radio antenna
  B.cbox(M.paintTruck, 0.68, 0.075, 0.62, 0.014, -0.36, 2.93, 8.20)
  // Snorkel intake on right rear cab corner
  B.cyl(M.steelDark, 0.062, 0.062, 1.35, 8, -1.14, 2.25, 7.40, 0, 0, 0, true)
  B.bevelCyl(M.steelDark, 0.115, 0.16, 0.015, 10, -1.14, 2.98, 7.40)
  // Roof radio whip antenna
  B.cyl(M.steelDark, 0.020, 0.024, 0.06, 6, 0.86, 2.92, 7.52)
  B.cyl(M.plastic, 0.003, 0.0065, 0.58, 5, 0.86, 3.22, 7.52)

  B.flush(root, 'truck__body')

  // --- F. 6 Off-Road Military Wheels via 2 InstancedMeshes (tire + rim) ---
  const { tireGeo, rimGeo, centerY } = makeTruckWheelGeos()
  const tires = new T.InstancedMesh(tireGeo, M.rubber, 6)
  const rims = new T.InstancedMesh(rimGeo, M.paintTruck, 6)
  tires.name = 'truck__tires'
  rims.name = 'truck__rims'
  tires.castShadow = tires.receiveShadow = true
  rims.castShadow = rims.receiveShadow = true

  let wIdx = 0
  for (const az of axleZs) {
    for (const side of [-1, 1]) {
      _euler.set(0, side > 0 ? 0 : Math.PI, 0)
      _quat.setFromEuler(_euler)
      _pos.set(side * wheelX, centerY, az)
      _m4.compose(_pos, _quat, _scl)
      tires.setMatrixAt(wIdx, _m4)
      rims.setMatrixAt(wIdx, _m4)
      wIdx++
    }
  }
  tires.instanceMatrix.needsUpdate = true
  rims.instanceMatrix.needsUpdate = true
  root.add(tires, rims)

  // --- G. Ramp Anti-Slip Steel Traction Cleats via 1 InstancedMesh ---
  const cleatCount = 15
  const cleatShape = new T.Shape()
  cleatShape.moveTo(-0.014, -0.006)
  cleatShape.lineTo(0.014, -0.006)
  cleatShape.lineTo(0.010, 0.007)
  cleatShape.lineTo(-0.010, 0.007)
  cleatShape.closePath()
  const cleatGeo = new T.ExtrudeGeometry(cleatShape, { depth: RAMP_CLEAR_W - 0.06, bevelEnabled: false })
  cleatGeo.translate(0, 0, -(RAMP_CLEAR_W - 0.06) * 0.5)
  cleatGeo.rotateY(-Math.PI * 0.5)
  const cleats = new T.InstancedMesh(cleatGeo, M.steelBare, cleatCount)
  cleats.name = 'truck__ramp_cleats'
  cleats.castShadow = cleats.receiveShadow = true

  for (let i = 0; i < cleatCount; i++) {
    const u = (i + 0.8) / (cleatCount + 0.6)
    const cz = u * RAMP_LEN
    const cy = u * BED_H + 0.008
    _euler.set(-RAMP_ANGLE, 0, 0)
    _quat.setFromEuler(_euler)
    _pos.set(0, cy, cz)
    _m4.compose(_pos, _quat, _scl)
    cleats.setMatrixAt(i, _m4)
  }
  cleats.instanceMatrix.needsUpdate = true
  root.add(cleats)

  return root
}
