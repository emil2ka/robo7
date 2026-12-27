#!/usr/bin/env node
/**
 * Asset Gatekeeper ("Приёмщик") per docs/ПРОМТ-t3code.md Section 8 & Stage 0.
 *
 * Rejects a model if any of the following fail:
 *   1. gltf-validator reports errors (numErrors > 0)
 *   2. Dimensions deviate from TTX by more than 3%
 *   3. Triangle count exceeds tier/LOD budget
 *   4. Material is not in the Section 8 allowlist
 *   5. A movable node has non-unit scale or a pivot outside its hinge/part region
 *   6. A visible semantic node is missing extras.part.{ru,kz,en} or extras.system
 *   7. Embedded or external texture resolution exceeds tier limit
 *   8. Node name violates `<code_prefix>__<role>[_<side><num>]` convention
 *   9. UV0 (TEXCOORD_0) or UV1 (TEXCOORD_1) missing on mesh primitives
 *  10. Hero close-up node (e.g. pkt__bolt_hero) missing when required
 *
 * Prints a summary table: triangles, draw calls, GPU texture memory, package weight.
 *
 * Usage (from robo7/):
 *   node tools/validate_asset.mjs packs/pkt.glb
 *   node tools/validate_asset.mjs packs/pkt.glb --asset pkt --tier A --kind weapon --maps packs
 */

import fs from 'node:fs';
import path from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import validator from 'gltf-validator';
import { read as readKtx2 } from 'ktx-parse';
import sharp from 'sharp';

const ALLOWED_MATERIALS = new Set([
  'M_paint',
  'M_steel_dark',
  'M_steel_bare',
  'M_alu',
  'M_rubber',
  'M_plastic',
  'M_optics',
  'M_emissive',
  'M_decal',
]);

const ALLOWED_SYSTEMS = new Set(['control', 'sensor', 'actuator', 'comms']);

// Section 8 triangle budgets (LOD0, LOD1, LOD2)
const TRI_BUDGETS = {
  A: {
    vehicle: { 0: [150_000, 300_000], 1: [30_000, 60_000], 2: [3_000, 5_000] },
    weapon:  { 0: [30_000, 80_000],   1: [10_000, 25_000], 2: [1_500, 4_000] },
  },
  B: {
    vehicle: { 0: [60_000, 150_000],  1: [15_000, 40_000], 2: [2_000, 4_000] },
    weapon:  { 0: [15_000, 50_000],   1: [5_000, 15_000],  2: [1_000, 3_000] },
  },
  C: {
    vehicle: { 0: [30_000, 60_000],   1: [10_000, 20_000], 2: [1_000, 3_000] },
    weapon:  { 0: [10_000, 30_000],   1: [3_000, 10_000],  2: [500, 2_000] },
  },
};

const MAX_TEX_BY_TIER = { A: 2048, B: 1024, C: 1024 };

// TTX dimension presets in meters (X=width, Y=height, Z=length along +Z forward).
// Null means that axis is not constrained by a strict textbook/reference TTX value.
const TTX_PRESETS = {
  pkt:    { tier: 'A', kind: 'weapon',  dims: { z: 1.098 }, requireHero: 'pkt__bolt_hero' },
  rpg26:  { tier: 'A', kind: 'weapon',  dims: { z: 0.770 } },
  platm:  { tier: 'A', kind: 'vehicle', dims: { x: 1.20, y: 1.20, z: 1.60 } },
  argo:   { tier: 'A', kind: 'vehicle', dims: { x: 1.85, y: 1.65, z: 3.35 } },
  mrk002: { tier: 'B', kind: 'vehicle', dims: { x: 1.80, y: 1.40, z: 3.00 } },
};

// Movable node role patterns (Section 8)
const MOVABLE_ROLE_RE =
  /__((wheel|susp|sprocket|idler|road|flipper|elevon|aileron|thruster|antenna)_[A-Za-z0-9_]+|(turret_yaw|gun_pitch|rudder|prop|winch_drum|bolt_hero|barrel|charging[a-z0-9_]*)|(hatch|lid)(_[A-Za-z0-9_]+)?)$/i;

// Hinged/rotating roles where pivot MUST sit near/on the part geometry (not abandoned at world origin)
const PIVOT_CHECK_RE =
  /__((wheel|sprocket|idler|road|flipper|elevon|aileron|antenna)_[A-Za-z0-9_]+|(turret_yaw|gun_pitch|rudder|prop|winch_drum)|(hatch|lid)(_[A-Za-z0-9_]+)?)$/i;

function parseArgs(argv) {
  const opts = {
    glb: '',
    asset: '',
    tier: '',
    kind: '',
    lod: 0,
    maxTris: null,
    minTris: null,
    maxTex: null,
    tolerance: 0.03,
    dims: null, // { x?, y?, z? }
    mapsDir: null,
    normalPath: null,
    maskPath: null,
    requireHero: undefined,
    allowLowPoly: false,
    json: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => {
      if (i + 1 >= argv.length) throw new Error(`Missing value for ${a}`);
      return argv[++i];
    };
    if (!a.startsWith('-') && !opts.glb) {
      opts.glb = a;
      continue;
    }
    switch (a) {
      case '--asset': opts.asset = next().toLowerCase(); break;
      case '--tier': opts.tier = next().toUpperCase(); break;
      case '--kind': opts.kind = next().toLowerCase(); break;
      case '--lod': opts.lod = Number(next()); break;
      case '--max-tris': opts.maxTris = Number(next()); break;
      case '--min-tris': opts.minTris = Number(next()); break;
      case '--max-tex': opts.maxTex = Number(next()); break;
      case '--tolerance': opts.tolerance = Number(next()); break;
      case '--dims': {
        // Format: LxWxH (Z x X x Y) or X,Y,Z? Standard TTX order in prompt is LxWxH (e.g. 1.6x1.2x1.2)
        const parts = next().toLowerCase().split(/[x,]/).map((v) => (v === '-' || v === '' ? null : Number(v)));
        if (parts.length !== 3 || parts.some((v) => v !== null && (!Number.isFinite(v) || v <= 0))) {
          throw new Error('Invalid --dims format. Use positive LxWxH in meters (e.g. 1.098x-x- or 1.6x1.2x1.2).');
        }
        opts.dims = { z: parts[0], x: parts[1], y: parts[2] };
        break;
      }
      case '--length': {
        const v = Number(next());
        if (!Number.isFinite(v) || v <= 0) throw new Error('Invalid --length value (must be > 0).');
        opts.dims = { ...(opts.dims || {}), z: v };
        break;
      }
      case '--width': {
        const v = Number(next());
        if (!Number.isFinite(v) || v <= 0) throw new Error('Invalid --width value (must be > 0).');
        opts.dims = { ...(opts.dims || {}), x: v };
        break;
      }
      case '--height': {
        const v = Number(next());
        if (!Number.isFinite(v) || v <= 0) throw new Error('Invalid --height value (must be > 0).');
        opts.dims = { ...(opts.dims || {}), y: v };
        break;
      }
      case '--maps': opts.mapsDir = next(); break;
      case '--normal': opts.normalPath = next(); break;
      case '--mask': opts.maskPath = next(); break;
      case '--require-hero': opts.requireHero = next(); break;
      case '--no-require-hero': opts.requireHero = null; break;
      case '--allow-low-poly': opts.allowLowPoly = true; break;
      case '--json': opts.json = true; break;
      case '-h':
      case '--help':
        console.log(`Usage: node tools/validate_asset.mjs <model.glb> [options]
  --asset <code>        Asset code prefix (auto-detected from filename, e.g. pkt)
  --tier <A|B|C>        Detail tier (default from preset or A)
  --kind <vehicle|weapon> Asset kind for triangle budget
  --lod <0|1|2>         LOD level (default: 0)
  --max-tris <N>        Override max triangles
  --min-tris <N>        Override min triangles (warning threshold)
  --max-tex <px>        Override max texture resolution
  --dims <LxWxH>        Expected TTX dimensions in meters, '-' to omit axis (e.g. 1.098x-x-)
  --maps <dir>          Directory with external maps (default: same dir as GLB)
  --normal <path>       Explicit normal.ktx2 path
  --mask <path>         Explicit mask.webp path
  --require-hero <name> Require specific hero node (default: pkt__bolt_hero for pkt)
  --no-require-hero     Disable hero node requirement
  --allow-low-poly      Do not warn when below min-tris
  --json                Output JSON report`);
        process.exit(0);
      default:
        throw new Error(`Unknown argument: ${a}`);
    }
  }

  if (!opts.glb) {
    throw new Error('Missing <model.glb> argument. Run with --help for usage.');
  }

  if (!opts.asset) {
    const base = path.basename(opts.glb).replace(/(\.uv|\.raw)?\.glb$/i, '').toLowerCase();
    opts.asset = base.replace(/[^a-z0-9]/g, '');
  }

  const preset = TTX_PRESETS[opts.asset] || {};
  opts.tier = opts.tier || preset.tier || 'A';
  opts.kind = opts.kind || preset.kind || 'vehicle';
  opts.dims = opts.dims || preset.dims || null;
  if (opts.requireHero === undefined) {
    opts.requireHero = preset.requireHero || null;
  }
  if (opts.maxTex === null) {
    opts.maxTex = MAX_TEX_BY_TIER[opts.tier] || 2048;
  }
  const budgetPair = TRI_BUDGETS[opts.tier]?.[opts.kind]?.[opts.lod] || [0, 300_000];
  if (opts.minTris === null) opts.minTris = budgetPair[0];
  if (opts.maxTris === null) opts.maxTris = budgetPair[1];
  if (opts.mapsDir === null) opts.mapsDir = path.dirname(path.resolve(opts.glb));

  return opts;
}

// --- 4x4 column-major matrix math ---
function mat4FromTRS(t, r, s) {
  const [x, y, z, w] = r;
  const x2 = x + x, y2 = y + y, z2 = z + z;
  const xx = x * x2, xy = x * y2, xz = x * z2;
  const yy = y * y2, yz = y * z2, zz = z * z2;
  const wx = w * x2, wy = w * y2, wz = w * z2;
  const [sx, sy, sz] = s;
  return [
    (1 - (yy + zz)) * sx, (xy + wz) * sx,       (xz - wy) * sx,       0,
    (xy - wz) * sy,       (1 - (xx + zz)) * sy, (yz + wx) * sy,       0,
    (xz + wy) * sz,       (yz - wx) * sz,       (1 - (xx + yy)) * sz, 0,
    t[0],                 t[1],                 t[2],                 1,
  ];
}

function mat4Mul(a, b) {
  const out = new Array(16);
  for (let col = 0; col < 4; col++) {
    const b0 = b[col * 4], b1 = b[col * 4 + 1], b2 = b[col * 4 + 2], b3 = b[col * 4 + 3];
    out[col * 4 + 0] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3;
    out[col * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3;
    out[col * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
    out[col * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
  }
  return out;
}

function transformPoint(m, p) {
  return [
    m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
    m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
    m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14],
  ];
}

function emptyBox() {
  return { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity], valid: false };
}

function expandBoxPoint(box, p) {
  for (let i = 0; i < 3; i++) {
    if (p[i] < box.min[i]) box.min[i] = p[i];
    if (p[i] > box.max[i]) box.max[i] = p[i];
  }
  box.valid = true;
}

function mat4Scale(m) {
  return [
    Math.hypot(m[0], m[1], m[2]),
    Math.hypot(m[4], m[5], m[6]),
    Math.hypot(m[8], m[9], m[10]),
  ];
}

function expandBoxByMesh(box, mesh, worldMat, batch) {
  if (!batch) {
    // Transform actual vertices for exact world-space AABB (even under arbitrary rotations)
    const v = [0, 0, 0];
    for (const prim of mesh.listPrimitives()) {
      const pos = prim.getAttribute('POSITION');
      if (!pos) continue;
      const count = pos.getCount();
      for (let i = 0; i < count; i++) {
        pos.getElement(i, v);
        expandBoxPoint(box, transformPoint(worldMat, v));
      }
    }
    return;
  }

  // For GPU-instanced batches, compute mesh local AABB once and transform its 8 corners per instance
  const localBox = emptyBox();
  for (const prim of mesh.listPrimitives()) {
    const pos = prim.getAttribute('POSITION');
    if (!pos) continue;
    const minV = pos.getMinNormalized([]);
    const maxV = pos.getMaxNormalized([]);
    if (minV.length === 3 && maxV.length === 3) {
      expandBoxPoint(localBox, minV);
      expandBoxPoint(localBox, maxV);
    }
  }
  if (!localBox.valid) return;

  const corners = [];
  for (const x of [localBox.min[0], localBox.max[0]]) {
    for (const y of [localBox.min[1], localBox.max[1]]) {
      for (const z of [localBox.min[2], localBox.max[2]]) {
        corners.push([x, y, z]);
      }
    }
  }

  const tAttr = batch.getAttribute('TRANSLATION');
  const rAttr = batch.getAttribute('ROTATION');
  const sAttr = batch.getAttribute('SCALE');
  const count = (tAttr || rAttr || sAttr)?.getCount() || 0;
  const t = [0, 0, 0], r = [0, 0, 0, 1], s = [1, 1, 1];
  for (let i = 0; i < count; i++) {
    if (tAttr && i < tAttr.getCount()) tAttr.getElement(i, t); else { t[0] = 0; t[1] = 0; t[2] = 0; }
    if (rAttr && i < rAttr.getCount()) rAttr.getElement(i, r); else { r[0] = 0; r[1] = 0; r[2] = 0; r[3] = 1; }
    if (sAttr && i < sAttr.getCount()) sAttr.getElement(i, s); else { s[0] = 1; s[1] = 1; s[2] = 1; }
    const instMat = mat4Mul(worldMat, mat4FromTRS(t, r, s));
    for (const c of corners) expandBoxPoint(box, transformPoint(instMat, c));
  }
}

function pointToBoxDistance(p, box) {
  let d2 = 0;
  for (let i = 0; i < 3; i++) {
    if (p[i] < box.min[i]) d2 += (box.min[i] - p[i]) ** 2;
    else if (p[i] > box.max[i]) d2 += (p[i] - box.max[i]) ** 2;
  }
  return Math.sqrt(d2);
}

function primitiveTriangles(prim) {
  const mode = prim.getMode();
  const indices = prim.getIndices();
  const count = indices ? indices.getCount() : (prim.getAttribute('POSITION')?.getCount() || 0);
  if (mode === 4) return Math.floor(count / 3); // TRIANGLES
  if (mode === 5 || mode === 6) return Math.max(0, count - 2); // TRIANGLE_STRIP / FAN
  return 0;
}

function isNameValid(name, assetCode) {
  if (!name || typeof name !== 'string') return false;
  // Disallow Blender auto-duplicate suffixes like .001
  if (/\.\d{3}$/.test(name)) return false;
  // Allow root node `<code>` or `<code>__root`
  if (name === assetCode || name === `${assetCode}__root`) return true;
  // Standard Section 8 format: `<code>__<role>[_<side><num>]` (and optimizer `__geo` suffix)
  const escapedCode = assetCode.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`^${escapedCode}__[a-z0-9]+(?:_[a-zA-Z0-9]+)*(?:__geo(?:_\\d+)?)?$`);
  return re.test(name);
}

function nodeHasMeshInSubtree(node) {
  if (node.getMesh()) return true;
  for (const c of node.listChildren()) {
    if (nodeHasMeshInSubtree(c)) return true;
  }
  return false;
}

function collectSubtreeBox(node, worldMap) {
  const box = emptyBox();
  const walk = (n) => {
    const mesh = n.getMesh();
    if (mesh) {
      expandBoxByMesh(box, mesh, worldMap.get(n), n.getExtension('EXT_mesh_gpu_instancing'));
    }
    for (const c of n.listChildren()) walk(c);
  };
  walk(node);
  return box;
}

async function inspectExternalTextures(opts, errors) {
  const textures = [];
  const candidates = [];

  if (opts.normalPath) {
    candidates.push({ role: 'normal', file: path.resolve(opts.normalPath) });
  } else if (opts.mapsDir) {
    const defNormal = path.join(opts.mapsDir, 'normal.ktx2');
    if (fs.existsSync(defNormal)) candidates.push({ role: 'normal', file: defNormal });
  }

  if (opts.maskPath) {
    candidates.push({ role: 'mask', file: path.resolve(opts.maskPath) });
  } else if (opts.mapsDir) {
    const defMask = path.join(opts.mapsDir, 'mask.webp');
    if (fs.existsSync(defMask)) candidates.push({ role: 'mask', file: defMask });
  }

  for (const c of candidates) {
    if (!fs.existsSync(c.file)) {
      errors.push(`External texture not found: ${c.file}`);
      continue;
    }
    const ext = path.extname(c.file).toLowerCase();
    const diskBytes = fs.statSync(c.file).size;
    if (ext === '.ktx2') {
      const buf = fs.readFileSync(c.file);
      const ktx = readKtx2(buf);
      const w = ktx.pixelWidth;
      const h = ktx.pixelHeight;
      const mips = ktx.levels.length;
      const mipFactor = mips > 1 ? 1.3333 : 1.0;
      // UASTC transcodes to BC7/ASTC 4x4 (1 byte/px) on GPU
      const gpuBytes = Math.round(w * h * 1.0 * mipFactor);
      const supercomp = ktx.supercompressionScheme === 2 ? 'UASTC+zstd' : `scheme=${ktx.supercompressionScheme}`;
      if (w > opts.maxTex || h > opts.maxTex) {
        errors.push(`Texture "${path.basename(c.file)}" resolution ${w}x${h} exceeds tier ${opts.tier} max ${opts.maxTex}px.`);
      }
      textures.push({
        name: path.basename(c.file),
        role: c.role,
        format: `KTX2 (${supercomp}, ${mips} mips)`,
        width: w,
        height: h,
        diskBytes,
        gpuBytes,
      });
    } else {
      const meta = await sharp(c.file).metadata();
      const w = meta.width || 0;
      const h = meta.height || 0;
      const gpuBytes = Math.round(w * h * 4 * 1.3333); // RGBA8 + mipmaps in GPU memory
      if (w > opts.maxTex || h > opts.maxTex) {
        errors.push(`Texture "${path.basename(c.file)}" resolution ${w}x${h} exceeds tier ${opts.tier} max ${opts.maxTex}px.`);
      }
      if (c.role === 'mask' && meta.channels !== 4) {
        errors.push(`Mask texture "${path.basename(c.file)}" must be RGBA (4 channels), got ${meta.channels}.`);
      }
      textures.push({
        name: path.basename(c.file),
        role: c.role,
        format: `${(meta.format || ext.slice(1)).toUpperCase()} (${meta.channels}ch)`,
        width: w,
        height: h,
        diskBytes,
        gpuBytes,
      });
    }
  }
  return textures;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const glbPath = path.resolve(opts.glb);
  if (!fs.existsSync(glbPath)) {
    throw new Error(`GLB file not found: ${glbPath}`);
  }

  const errors = [];
  const warnings = [];
  const glbBytes = fs.readFileSync(glbPath);

  // 1. gltf-validator check
  const valReport = await validator.validateBytes(new Uint8Array(glbBytes), { maxIssues: 100 });
  const numValErrors = valReport.issues.numErrors || 0;
  const numValWarnings = valReport.issues.numWarnings || 0;
  if (numValErrors > 0) {
    for (const msg of valReport.issues.messages.filter((m) => m.severity === 0)) {
      errors.push(`gltf-validator [${msg.code}] ${msg.message} (${msg.pointer || 'root'})`);
    }
  }
  if (numValWarnings > 0) {
    for (const msg of valReport.issues.messages.filter((m) => m.severity === 1)) {
      warnings.push(`gltf-validator WARN [${msg.code}] ${msg.message}`);
    }
  }

  // 2. Load with @gltf-transform/core + MeshoptDecoder
  await MeshoptDecoder.ready;
  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  const doc = await io.read(glbPath);
  const root = doc.getRoot();

  // Compute world matrices for all nodes
  const worldMap = new Map();
  const buildWorld = (node, parentMat) => {
    const local = node.getMatrix();
    const world = mat4Mul(parentMat, local);
    worldMap.set(node, world);
    for (const c of node.listChildren()) buildWorld(c, world);
  };
  const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  for (const scene of root.listScenes()) {
    for (const child of scene.listChildren()) buildWorld(child, IDENTITY);
  }

  // 3. Materials check
  const usedMaterials = new Set();
  for (const mesh of root.listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const mat = prim.getMaterial();
      if (!mat) {
        errors.push(`Mesh "${mesh.getName()}" has a primitive with no material assigned.`);
      } else {
        usedMaterials.add(mat.getName());
        if (!ALLOWED_MATERIALS.has(mat.getName())) {
          errors.push(`Material "${mat.getName()}" is not in Section 8 allowlist (${[...ALLOWED_MATERIALS].join(', ')}).`);
        }
      }
      // UV0 & UV1 check
      const uv0 = prim.getAttribute('TEXCOORD_0');
      const uv1 = prim.getAttribute('TEXCOORD_1');
      if (!uv0) errors.push(`Mesh "${mesh.getName()}" primitive is missing TEXCOORD_0 (UV0).`);
      if (!uv1) errors.push(`Mesh "${mesh.getName()}" primitive is missing TEXCOORD_1 (UV1).`);
      if (uv0) {
        const min0 = uv0.getMinNormalized([]);
        const max0 = uv0.getMaxNormalized([]);
        if (min0[0] < -0.01 || min0[1] < -0.01 || max0[0] > 1.01 || max0[1] > 1.01) {
          errors.push(`Mesh "${mesh.getName()}" TEXCOORD_0 out of [0,1] bounds: min=${min0}, max=${max0}.`);
        }
      }
    }
  }

  // 4. Triangles, draw calls, instances, global AABB
  let uniqueTris = 0;
  for (const mesh of root.listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      uniqueTris += primitiveTriangles(prim);
    }
  }

  let renderedTris = 0;
  let drawCalls = 0;
  let instancedBatches = 0;
  let totalInstances = 0;
  const globalBox = emptyBox();

  for (const node of root.listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const batch = node.getExtension('EXT_mesh_gpu_instancing');
    let instCount = 1;
    if (batch) {
      const attr = batch.getAttribute('TRANSLATION') || batch.getAttribute('ROTATION') || batch.getAttribute('SCALE');
      instCount = attr ? attr.getCount() : 0;
      if (instCount === 0) {
        errors.push(`Instanced node "${node.getName()}" has empty EXT_mesh_gpu_instancing batch (0 instances).`);
      }
      instancedBatches++;
      totalInstances += instCount;
    }
    for (const prim of mesh.listPrimitives()) {
      renderedTris += primitiveTriangles(prim) * instCount;
      drawCalls += 1;
    }
    const wMat = worldMap.get(node) || IDENTITY;
    expandBoxByMesh(globalBox, mesh, wMat, batch);
  }

  if (renderedTris === 0) {
    errors.push('Model contains 0 rendered triangles.');
  } else if (renderedTris > opts.maxTris) {
    errors.push(
      `Triangle budget exceeded: ${renderedTris.toLocaleString()} rendered tris > max ${opts.maxTris.toLocaleString()} (tier ${opts.tier} ${opts.kind} LOD${opts.lod}).`
    );
  } else if (!opts.allowLowPoly && renderedTris < opts.minTris) {
    warnings.push(
      `Rendered triangles (${renderedTris.toLocaleString()}) below target range [${opts.minTris.toLocaleString()}..${opts.maxTris.toLocaleString()}] for tier ${opts.tier} ${opts.kind} LOD${opts.lod}.`
    );
  }

  // 5. Dimensions vs TTX (±3%)
  const sizeX = globalBox.valid ? globalBox.max[0] - globalBox.min[0] : 0;
  const sizeY = globalBox.valid ? globalBox.max[1] - globalBox.min[1] : 0;
  const sizeZ = globalBox.valid ? globalBox.max[2] - globalBox.min[2] : 0;

  if (opts.dims) {
    const axisInfo = [
      ['x', 'width (X)', sizeX, opts.dims.x],
      ['y', 'height (Y)', sizeY, opts.dims.y],
      ['z', 'length (Z)', sizeZ, opts.dims.z],
    ];
    for (const [, label, actual, expected] of axisInfo) {
      if (expected === null || expected === undefined) continue;
      const relErr = Math.abs(actual - expected) / expected;
      if (relErr > opts.tolerance) {
        errors.push(
          `TTX dimension mismatch on ${label}: actual ${actual.toFixed(4)}m vs expected ${expected.toFixed(4)}m ` +
            `(diff ${(relErr * 100).toFixed(2)}% > ${(opts.tolerance * 100).toFixed(1)}%).`
        );
      }
    }
  }

  // 6. Node names, extras, movable scale & pivot, hero node
  const allNodes = root.listNodes();
  let heroFound = false;

  for (const node of allNodes) {
    const name = node.getName() || '';
    const extras = node.getExtras() || {};
    const isQuantGeo = extras.quantized_geo === true && /__geo(?:_\d+)?$/.test(name);
    const isInstancedBatch = Boolean(node.getExtension('EXT_mesh_gpu_instancing')) || extras.instanced === true;
    const isRoot = name === opts.asset || name === `${opts.asset}__root`;

    if (opts.requireHero && name.toLowerCase() === opts.requireHero.toLowerCase()) {
      if (nodeHasMeshInSubtree(node)) heroFound = true;
    }

    // Name convention check
    if (!isNameValid(name, opts.asset)) {
      errors.push(`Invalid node name "${name}" (expected "${opts.asset}__<role>[_<side><num>]").`);
    }

    // Extras check for visible semantic nodes (skip pure root container if empty container)
    const isVisible = nodeHasMeshInSubtree(node);
    if (isVisible && !isRoot && !isQuantGeo) {
      const part = extras.part;
      const hasValidPart =
        part &&
        typeof part === 'object' &&
        typeof part.ru === 'string' && part.ru.trim().length > 0 &&
        typeof part.kz === 'string' && part.kz.trim().length > 0 &&
        typeof part.en === 'string' && part.en.trim().length > 0;
      if (!hasValidPart) {
        errors.push(`Node "${name}" missing required extras.part.{ru,kz,en}.`);
      }
      if (!extras.system || !ALLOWED_SYSTEMS.has(extras.system)) {
        errors.push(`Node "${name}" missing or invalid extras.system ("${extras.system}").`);
      }
      if (!Array.isArray(extras.explode) || extras.explode.length !== 3) {
        warnings.push(`Node "${name}" missing extras.explode [x,y,z].`);
      }
      if (typeof extras.heat !== 'number' || extras.heat < 0 || extras.heat > 1) {
        warnings.push(`Node "${name}" missing or out-of-range extras.heat (0..1).`);
      }
    }

    // Movable node scale & hinge pivot check (skip quantized_geo mesh carrier child & instanced fastener batches)
    const hasExplicitHinge = typeof extras.hinge_axis === 'string' && extras.hinge_axis.trim().length > 0;
    const isMovable = !isQuantGeo && !isInstancedBatch && (MOVABLE_ROLE_RE.test(name) || hasExplicitHinge);
    if (isMovable) {
      const s = node.getScale();
      const scaleDev = Math.max(Math.abs(s[0] - 1), Math.abs(s[1] - 1), Math.abs(s[2] - 1));
      if (scaleDev > 1e-3) {
        errors.push(
          `Movable node "${name}" has non-unit scale [${s.map((v) => v.toFixed(4)).join(', ')}] (must be [1,1,1]).`
        );
      } else {
        const wMat = worldMap.get(node) || IDENTITY;
        const ws = mat4Scale(wMat);
        const wScaleDev = Math.max(Math.abs(ws[0] - 1), Math.abs(ws[1] - 1), Math.abs(ws[2] - 1));
        if (wScaleDev > 1e-3) {
          errors.push(
            `Movable node "${name}" inherits non-unit world scale [${ws.map((v) => v.toFixed(4)).join(', ')}] (must be [1,1,1]).`
          );
        }
      }

      if ((PIVOT_CHECK_RE.test(name) || hasExplicitHinge) && isVisible) {
        const subBox = collectSubtreeBox(node, worldMap);
        if (subBox.valid) {
          const wMat = worldMap.get(node) || IDENTITY;
          const pivot = [wMat[12], wMat[13], wMat[14]];
          const maxExt = Math.max(
            subBox.max[0] - subBox.min[0],
            subBox.max[1] - subBox.min[1],
            subBox.max[2] - subBox.min[2]
          );
          const dist = pointToBoxDistance(pivot, subBox);
          const allowedMargin = Math.max(0.02, 0.08 * maxExt);
          if (dist > allowedMargin) {
            errors.push(
              `Movable node "${name}" pivot (${pivot.map((v) => v.toFixed(3)).join(', ')}) is ${dist.toFixed(3)}m away ` +
                `from its geometry AABB (allowed <= ${allowedMargin.toFixed(3)}m) — pivot likely not placed in hinge/joint.`
            );
          }
        }
      }
    }
  }

  if (opts.requireHero && !heroFound) {
    errors.push(`Required hero close-up node "${opts.requireHero}" not found (or has no mesh).`);
  }

  // 7. Embedded & external textures check
  const embeddedTextures = [];
  for (const tex of root.listTextures()) {
    const sz = tex.getSize();
    const img = tex.getImage();
    const diskBytes = img ? img.byteLength : 0;
    let w = sz ? sz[0] : 0;
    let h = sz ? sz[1] : 0;
    if ((!w || !h) && img && img.byteLength > 0) {
      try {
        if (tex.getMimeType() === 'image/ktx2') {
          const ktx = readKtx2(img);
          w = ktx.pixelWidth;
          h = ktx.pixelHeight;
        } else {
          const meta = await sharp(Buffer.from(img)).metadata();
          w = meta.width || 0;
          h = meta.height || 0;
        }
      } catch {
        errors.push(`Embedded texture "${tex.getName() || 'embedded'}" could not be decoded to verify resolution.`);
      }
    }
    if (w > opts.maxTex || h > opts.maxTex) {
      errors.push(`Embedded texture "${tex.getName()}" ${w}x${h} exceeds max ${opts.maxTex}px.`);
    }
    embeddedTextures.push({
      name: tex.getName() || 'embedded',
      role: 'embedded',
      format: tex.getMimeType() || 'unknown',
      width: w,
      height: h,
      diskBytes,
      gpuBytes: Math.round(w * h * 4 * 1.3333),
    });
  }

  const externalTextures = await inspectExternalTextures(opts, errors);
  const allTextures = [...embeddedTextures, ...externalTextures];
  const totalTexGpuBytes = allTextures.reduce((acc, t) => acc + t.gpuBytes, 0);
  const totalTexDiskBytes = allTextures.reduce((acc, t) => acc + t.diskBytes, 0);
  const totalPackageBytes = glbBytes.byteLength + totalTexDiskBytes;

  const passed = errors.length === 0;
  const summary = {
    verdict: passed ? 'PASS' : 'FAIL',
    asset: opts.asset,
    glb: opts.glb,
    tier: opts.tier,
    kind: opts.kind,
    lod: opts.lod,
    validator: { errors: numValErrors, warnings: numValWarnings },
    geometry: {
      renderedTris,
      uniqueTris,
      budget: [opts.minTris, opts.maxTris],
      drawCalls,
      instancedBatches,
      totalInstances,
      nodes: allNodes.length,
      materials: [...usedMaterials],
    },
    dimensions_m: {
      width_x: Number(sizeX.toFixed(4)),
      height_y: Number(sizeY.toFixed(4)),
      length_z: Number(sizeZ.toFixed(4)),
      expected: opts.dims,
      tolerance_pct: opts.tolerance * 100,
    },
    textures: allTextures,
    memory: {
      gpuTextureMB: Number((totalTexGpuBytes / (1024 * 1024)).toFixed(2)),
      glbKB: Number((glbBytes.byteLength / 1024).toFixed(1)),
      texturesKB: Number((totalTexDiskBytes / 1024).toFixed(1)),
      packageTotalKB: Number((totalPackageBytes / 1024).toFixed(1)),
    },
    errors,
    warnings,
  };

  if (opts.json) {
    console.log(JSON.stringify(summary, null, 2));
  } else {
    console.log(`\n=== ASSET VALIDATION: ${summary.verdict} (${opts.asset} | Tier ${opts.tier} ${opts.kind} LOD${opts.lod}) ===`);
    console.log(`File          : ${opts.glb}`);
    console.log(`gltf-validator: ${numValErrors} errors, ${numValWarnings} warnings`);
    console.log(
      `Dimensions (m): W(X)=${sizeX.toFixed(4)}  H(Y)=${sizeY.toFixed(4)}  L(Z)=${sizeZ.toFixed(4)}` +
        (opts.dims ? `  [TTX: ${JSON.stringify(opts.dims)}, ±${(opts.tolerance * 100).toFixed(0)}%]` : '')
    );
    console.log('------------------------------------------------------------------------');
    console.log(
      `${'Metric'.padEnd(28)} | ${'Value'.padEnd(24)} | Notes`
    );
    console.log('------------------------------------------------------------------------');
    console.log(
      `${'Triangles (rendered)'.padEnd(28)} | ${renderedTris.toLocaleString().padEnd(24)} | budget <= ${opts.maxTris.toLocaleString()} (unique: ${uniqueTris.toLocaleString()})`
    );
    console.log(
      `${'Draw calls'.padEnd(28)} | ${String(drawCalls).padEnd(24)} | batches=${instancedBatches}, instances=${totalInstances}`
    );
    console.log(
      `${'GPU texture memory'.padEnd(28)} | ${(summary.memory.gpuTextureMB.toFixed(2) + ' MB').padEnd(24)} | ${allTextures.length} map(s), max ${opts.maxTex}px`
    );
    console.log(
      `${'Package weight'.padEnd(28)} | ${(summary.memory.packageTotalKB.toFixed(1) + ' KB').padEnd(24)} | GLB ${summary.memory.glbKB} KB + maps ${summary.memory.texturesKB} KB`
    );
    console.log('------------------------------------------------------------------------');
    if (allTextures.length > 0) {
      for (const t of allTextures) {
        console.log(
          `  Map: ${t.name.padEnd(16)} ${String(t.width + 'x' + t.height).padEnd(10)} ` +
            `${t.format.padEnd(26)} disk=${(t.diskBytes / 1024).toFixed(1)}KB  gpu=${(t.gpuBytes / (1024 * 1024)).toFixed(2)}MB`
        );
      }
    }
    if (warnings.length > 0) {
      console.log(`\nWarnings (${warnings.length}):`);
      for (const w of warnings) console.log(`  [WARN] ${w}`);
    }
    if (errors.length > 0) {
      console.log(`\nErrors (${errors.length}):`);
      for (const e of errors) console.log(`  [FAIL] ${e}`);
    }
    console.log('');
  }

  process.exit(passed ? 0 : 1);
}

main().catch((err) => {
  console.error('[validate_asset] ERROR:', err.message || err);
  process.exit(1);
});
