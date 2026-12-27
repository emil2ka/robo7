#!/usr/bin/env node
/**
 * Stage 0 Asset Optimizer (Section 8):
 *   pipeline/pkt.uv.glb + pipeline/.tmp/bake/{normal.png,mask.png}
 *     -> packs/pkt.glb          (dedup, weld, hierarchy-safe GPU instancing, prune, pivot-safe quantize + meshopt)
 *     -> packs/normal.ktx2      (KTX2 UASTC + Zstandard supercompression, linear normal map + mipmaps)
 *     -> packs/mask.webp        (WebP q85, alphaQuality 100, exact RGB preservation, RGBA)
 *
 * Usage (from robo7/):
 *   node pipeline/optimize.mjs
 *   node pipeline/optimize.mjs --in pipeline/pkt.uv.glb --out packs/pkt.glb \
 *       --normal-in pipeline/.tmp/bake/normal.png --normal-out packs/normal.ktx2 \
 *       --mask-in pipeline/.tmp/bake/mask.png --mask-out packs/mask.webp
 */

import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { NodeIO, PropertyType, MathUtils } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshGPUInstancing } from '@gltf-transform/extensions';
import { dedup, weld, prune, meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';
import basis from '@gpu-tex-enc/basis';
import { read as readKtx2 } from 'ktx-parse';

const MOVABLE_OR_PROTECTED_RE =
  /(__bolt_hero\b|__lid\b|__hatch\b|__turret_yaw\b|__gun_pitch\b|__barrel\b|__wheel_|__sprocket_|__idler_|__road_|__flipper_|__elevon_|__aileron_|__rudder\b|__prop\b|__thruster_|__antenna_|__winch_drum\b|__charging|__feed)/i;

function parseArgs(argv) {
  const args = {
    in: 'pipeline/pkt.uv.glb',
    out: 'packs/pkt.glb',
    normalIn: 'pipeline/.tmp/bake/normal.png',
    normalOut: 'packs/normal.ktx2',
    maskIn: 'pipeline/.tmp/bake/mask.png',
    maskOut: 'packs/mask.webp',
    maxTexSize: 1024,
    instanceMin: 2,
    meshoptLevel: 'high',
    uastcLevel: 2,
    uastcRdo: 0.75,
    zstdLevel: 12,
    webpQuality: 85,
    noTextures: false,
    stripEmbeddedTextures: true,
    tmpDir: 'pipeline/.tmp',
  };

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => {
      if (i + 1 >= argv.length) throw new Error(`Missing value for ${a}`);
      return argv[++i];
    };
    switch (a) {
      case '--in': args.in = next(); break;
      case '--out': args.out = next(); break;
      case '--normal-in': args.normalIn = next(); break;
      case '--normal-out': args.normalOut = next(); break;
      case '--mask-in': args.maskIn = next(); break;
      case '--mask-out': args.maskOut = next(); break;
      case '--max-tex-size': args.maxTexSize = Number(next()); break;
      case '--instance-min': args.instanceMin = Number(next()); break;
      case '--meshopt-level': args.meshoptLevel = next(); break;
      case '--uastc-level': args.uastcLevel = Number(next()); break;
      case '--uastc-rdo': args.uastcRdo = Number(next()); break;
      case '--zstd-level': args.zstdLevel = Number(next()); break;
      case '--webp-quality': args.webpQuality = Number(next()); break;
      case '--tmp-dir': args.tmpDir = next(); break;
      case '--no-textures': args.noTextures = true; break;
      case '--keep-embedded-textures': args.stripEmbeddedTextures = false; break;
      case '-h':
      case '--help':
        console.log(`Usage: node pipeline/optimize.mjs [options]
  --in <path>             Input UV GLB (default: pipeline/pkt.uv.glb)
  --out <path>            Output optimized GLB (default: packs/pkt.glb)
  --normal-in <path>      Baked normal PNG (default: pipeline/.tmp/bake/normal.png)
  --normal-out <path>     Output normal KTX2 (default: packs/normal.ktx2)
  --mask-in <path>        Baked RGBA mask PNG (default: pipeline/.tmp/bake/mask.png)
  --mask-out <path>       Output mask WebP (default: packs/mask.webp)
  --max-tex-size <int>    Max texture dimension (default: 1024)
  --instance-min <int>    Min sibling duplicates per parent to GPU-instance (default: 2)
  --meshopt-level <str>   meshopt level: medium|high (default: high)
  --uastc-level <int>     basisu UASTC effort 0..4 (default: 2)
  --no-textures           Skip KTX2/WebP texture compression`);
        process.exit(0);
      default:
        throw new Error(`Unknown argument: ${a}`);
    }
  }
  return args;
}

function stableStringify(val) {
  if (val === null || typeof val !== 'object') return JSON.stringify(val);
  if (Array.isArray(val)) return '[' + val.map(stableStringify).join(',') + ']';
  const keys = Object.keys(val).sort();
  return '{' + keys.map((k) => JSON.stringify(k) + ':' + stableStringify(val[k])).join(',') + '}';
}

function isProtectedNode(node) {
  const name = node.getName() || '';
  const extras = node.getExtras() || {};
  if (extras.hero === true || extras.keep_separate === true) return true;
  if (MOVABLE_OR_PROTECTED_RE.test(name)) return true;
  return false;
}

function deriveBatchName(nodes, parent, usedNames) {
  const firstName = nodes[0].getName() || '';
  let base = '';
  if (/^[a-z0-9]+__[a-z0-9_]+$/i.test(firstName)) {
    // Strip trailing instance numbering like _01, _L1, _12 if common
    const stripped = firstName.replace(/(_\d+|\.\d+)$/, '');
    base = `${stripped}_inst`;
  } else {
    const parentName = parent && typeof parent.getName === 'function' ? parent.getName() : '';
    const prefixMatch = parentName.match(/^([a-z0-9]+)__/i);
    const prefix = prefixMatch ? prefixMatch[1].toLowerCase() : 'asset';
    const meshName = (nodes[0].getMesh()?.getName() || 'batch')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'batch';
    base = `${prefix}__${meshName}_inst`;
  }

  let candidate = base;
  let idx = 2;
  while (usedNames.has(candidate)) {
    candidate = `${base}_${idx++}`;
  }
  usedNames.add(candidate);
  return candidate;
}

/**
 * Normalize any pre-existing EXT_mesh_gpu_instancing nodes (e.g. exported by Blender's
 * export_gpu_instances=True or Geometry Nodes as `pkt__body.0` with empty extras).
 */
function sanitizeExistingInstancedNodes(doc) {
  const root = doc.getRoot();
  const usedNames = new Set(root.listNodes().map((n) => n.getName()).filter(Boolean));
  let fixed = 0;

  for (const node of root.listNodes()) {
    const batch = node.getExtension('EXT_mesh_gpu_instancing');
    if (!batch) continue;

    const oldName = node.getName() || '';
    if (/\.\d+$/.test(oldName) || !/^[a-z0-9]+__[a-z0-9_]+$/i.test(oldName)) {
      const cleaned = oldName.replace(/\.\d+$/, '').replace(/[^a-zA-Z0-9_]+/g, '_');
      const base = `${cleaned || 'asset__batch'}_inst`;
      let candidate = base;
      let idx = 2;
      while (usedNames.has(candidate)) candidate = `${base}_${idx++}`;
      usedNames.add(candidate);
      node.setName(candidate);
      fixed++;
    }

    const extras = { ...(node.getExtras() || {}) };
    const parent = node.listParents().find((p) => p.propertyType === PropertyType.NODE);
    if ((!extras.part || !extras.system) && parent) {
      const pExtras = parent.getExtras() || {};
      if (!extras.part && pExtras.part) extras.part = pExtras.part;
      if (!extras.system && pExtras.system) extras.system = pExtras.system;
      if (extras.heat === undefined && pExtras.heat !== undefined) extras.heat = pExtras.heat;
      if (!extras.source && pExtras.source) extras.source = pExtras.source;
      if (!extras.accuracy && pExtras.accuracy) extras.accuracy = pExtras.accuracy;
      if (!extras.explode) extras.explode = [0, 0, 0];
      extras.instanced = true;
      node.setExtras(extras);
    }
  }
  return fixed;
}

/**
 * Hierarchy-preserving EXT_mesh_gpu_instancing transform.
 * Unlike stock gltf-transform `instance()`, this:
 *  - Groups duplicates strictly within the SAME parent (so bolts on a hinged lid stay children of the lid!)
 *  - Uses LOCAL transforms relative to that parent
 *  - Preserves extras (groups by extras fingerprint; copies extras to batch node)
 *  - Never touches hero/protected/movable nodes (such as pkt__bolt_hero)
 */
function instanceByParent(doc, minCount) {
  const root = doc.getRoot();
  const usedNames = new Set(root.listNodes().map((n) => n.getName()).filter(Boolean));
  const batchExt = doc.createExtension(EXTMeshGPUInstancing);
  const buffer = root.listBuffers()[0] || doc.createBuffer();

  let batchesCreated = 0;
  let totalInstancedNodes = 0;

  const containers = [...root.listScenes(), ...root.listNodes()];
  for (const parent of containers) {
    const children = parent.listChildren();
    if (children.length < minCount) continue;

    // Group eligible leaf mesh children by (mesh, extrasFingerprint)
    const groups = new Map();
    for (const child of children) {
      const mesh = child.getMesh();
      if (!mesh) continue;
      if (child.listChildren().length > 0) continue;
      if (child.getSkin() || child.getCamera()) continue;
      if (child.getExtension('EXT_mesh_gpu_instancing')) continue;
      if (isProtectedNode(child)) continue;

      const extras = child.getExtras() || {};
      const keyObj = {
        part: extras.part || null,
        system: extras.system || null,
        explode: extras.explode || null,
        explode_order: extras.explode_order ?? null,
        heat: extras.heat ?? null,
      };
      const extrasKey = stableStringify(keyObj);

      let byExtras = groups.get(mesh);
      if (!byExtras) {
        byExtras = new Map();
        groups.set(mesh, byExtras);
      }
      let list = byExtras.get(extrasKey);
      if (!list) {
        list = [];
        byExtras.set(extrasKey, list);
      }
      list.push(child);
    }

    for (const [mesh, byExtras] of groups.entries()) {
      for (const nodes of byExtras.values()) {
        if (nodes.length < minCount) continue;

        const count = nodes.length;
        const tArr = new Float32Array(count * 3);
        const rArr = new Float32Array(count * 4);
        const sArr = new Float32Array(count * 3);
        let needsT = false;
        let needsR = false;
        let needsS = false;

        for (let i = 0; i < count; i++) {
          const t = nodes[i].getTranslation();
          const r = nodes[i].getRotation();
          const s = nodes[i].getScale();
          tArr.set(t, i * 3);
          rArr.set(r, i * 4);
          sArr.set(s, i * 3);
          if (!MathUtils.eq(t, [0, 0, 0])) needsT = true;
          if (!MathUtils.eq(r, [0, 0, 0, 1])) needsR = true;
          if (!MathUtils.eq(s, [1, 1, 1])) needsS = true;
        }

        const batch = batchExt.createInstancedMesh();
        if (needsT || (!needsR && !needsS)) {
          batch.setAttribute(
            'TRANSLATION',
            doc.createAccessor().setType('VEC3').setArray(tArr).setBuffer(buffer)
          );
        }
        if (needsR) {
          batch.setAttribute(
            'ROTATION',
            doc.createAccessor().setType('VEC4').setArray(rArr).setBuffer(buffer)
          );
        }
        if (needsS) {
          batch.setAttribute(
            'SCALE',
            doc.createAccessor().setType('VEC3').setArray(sArr).setBuffer(buffer)
          );
        }

        const batchName = deriveBatchName(nodes, parent, usedNames);
        const firstExtras = { ...(nodes[0].getExtras() || {}) };
        if (
          Object.keys(firstExtras).length === 0 &&
          parent.propertyType === PropertyType.NODE &&
          parent.getExtras()
        ) {
          Object.assign(firstExtras, parent.getExtras(), { explode: [0, 0, 0] });
        }
        firstExtras.instanced = true;
        firstExtras.instance_count = count;

        const batchNode = doc
          .createNode(batchName)
          .setMesh(mesh)
          .setExtension('EXT_mesh_gpu_instancing', batch)
          .setExtras(firstExtras);

        parent.addChild(batchNode);
        for (const node of nodes) {
          node.setMesh(null);
          node.dispose();
        }

        batchesCreated++;
        totalInstancedNodes += count;
      }
    }
  }

  if (batchExt.listProperties().length === 0) {
    batchExt.dispose();
  }

  return { batchesCreated, totalInstancedNodes };
}

/**
 * Wrap non-batch mesh nodes into `<name>__geo` children BEFORE `meshopt()` (quantize)
 * so KHR_mesh_quantization's corrective scale & offset land ONLY on `<name>__geo`,
 * keeping every semantic & movable pivot node's translation, rotation, scale=[1,1,1],
 * and extras 100% untouched.
 */
function wrapMeshesForPivotSafeQuantize(doc) {
  const root = doc.getRoot();
  const usedNames = new Set(root.listNodes().map((n) => n.getName()).filter(Boolean));
  let wrapped = 0;

  // Snapshot existing nodes so newly created wrappers are not revisited
  const existingNodes = [...root.listNodes()];
  for (const node of existingNodes) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    if (node.getExtension('EXT_mesh_gpu_instancing')) continue;
    if (node.getSkin()) continue;

    const baseName = node.getName() || 'node';
    let geoName = `${baseName}__geo`;
    let idx = 2;
    while (usedNames.has(geoName)) {
      geoName = `${baseName}__geo_${idx++}`;
    }
    usedNames.add(geoName);

    const parentExtras = node.getExtras() || {};
    const geoExtras = {
      ...parentExtras,
      explode: [0, 0, 0],
      quantized_geo: true,
    };

    const geoNode = doc.createNode(geoName).setMesh(mesh).setExtras(geoExtras);
    node.setMesh(null);
    node.addChild(geoNode);
    wrapped++;
  }
  return wrapped;
}

function stripEmbeddedTextures(doc) {
  const root = doc.getRoot();
  for (const mat of root.listMaterials()) {
    mat.setBaseColorTexture(null);
    mat.setNormalTexture(null);
    mat.setOcclusionTexture(null);
    mat.setMetallicRoughnessTexture(null);
    mat.setEmissiveTexture(null);
  }
  for (const tex of root.listTextures()) {
    tex.dispose();
  }
}

async function optimizeGlb(args) {
  const t0 = performance.now();
  await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);

  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({
      'meshopt.encoder': MeshoptEncoder,
      'meshopt.decoder': MeshoptDecoder,
    });

  const inPath = path.resolve(args.in);
  const outPath = path.resolve(args.out);
  if (!fs.existsSync(inPath)) {
    throw new Error(`Input GLB not found: ${inPath}`);
  }

  const inSize = fs.statSync(inPath).size;
  const doc = await io.read(inPath);

  if (args.stripEmbeddedTextures) {
    stripEmbeddedTextures(doc);
  }

  // Track hero bolt presence before optimization
  const hadHeroBolt = doc
    .getRoot()
    .listNodes()
    .some((n) => /__bolt_hero\b/i.test(n.getName() || ''));

  // 1. Deduplicate identical accessors & meshes (keepUniqueNames: true for materials so M_paint != M_steel_dark!)
  await doc.transform(
    dedup({
      propertyTypes: [PropertyType.ACCESSOR, PropertyType.MESH],
      keepUniqueNames: false,
    }),
    dedup({
      propertyTypes: [PropertyType.MATERIAL, PropertyType.SKIN],
      keepUniqueNames: true,
    }),
    weld()
  );

  // 2. Sanitize any pre-existing GPU instance batches + hierarchy-safe GPU instancing
  sanitizeExistingInstancedNodes(doc);
  const instStats = instanceByParent(doc, args.instanceMin);

  // 3. Prune unused buffers/accessors while strictly keeping empty nodes, UV0/UV1 attributes, and extras
  await doc.transform(
    prune({
      keepLeaves: true,
      keepAttributes: true,
      keepExtras: true,
      keepIndices: false,
      keepSolidTextures: true,
    })
  );

  // 4. Protect semantic & movable node pivots/unit-scale before quantization
  const wrappedCount = wrapMeshesForPivotSafeQuantize(doc);

  // 5. Reorder + Quantize + EXT_meshopt_compression
  await doc.transform(
    meshopt({
      encoder: MeshoptEncoder,
      level: args.meshoptLevel,
      quantizationVolume: 'mesh',
      quantizePosition: 14,
      quantizeNormal: 10,
      quantizeTexcoord: 12,
    })
  );

  // Sanity assertions after transform
  const unnamedNodes = doc
    .getRoot()
    .listNodes()
    .filter((n) => !n.getName() || n.getName().trim() === '');
  if (unnamedNodes.length > 0) {
    throw new Error(`Optimizer produced ${unnamedNodes.length} unnamed node(s); check quantization wrappers.`);
  }

  if (hadHeroBolt) {
    const heroStillThere = doc
      .getRoot()
      .listNodes()
      .some((n) => /__bolt_hero\b/i.test(n.getName() || '') && (n.getMesh() || n.listChildren().some((c) => c.getMesh())));
    if (!heroStillThere) {
      throw new Error('Protected hero node (*__bolt_hero*) lost its mesh during optimization.');
    }
  }

  // Verify UV0 & UV1 survived on all mesh primitives
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      if (!prim.getAttribute('TEXCOORD_0')) {
        throw new Error(`Mesh "${mesh.getName()}" lost TEXCOORD_0 after optimization.`);
      }
      if (!prim.getAttribute('TEXCOORD_1')) {
        throw new Error(`Mesh "${mesh.getName()}" lost TEXCOORD_1 after optimization.`);
      }
    }
  }

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  await io.write(outPath, doc);

  const outSize = fs.statSync(outPath).size;
  const elapsed = ((performance.now() - t0) / 1000).toFixed(2);
  console.log(
    `[optimize] GLB: ${args.in} (${(inSize / 1024).toFixed(1)} KB) -> ${args.out} (${(outSize / 1024).toFixed(1)} KB) ` +
      `| batches=${instStats.batchesCreated} (instances=${instStats.totalInstancedNodes}) | wrapped=${wrappedCount} | ${elapsed}s`
  );
  return { inSize, outSize, ...instStats, wrappedCount };
}

async function prepareSourcePng(srcPath, maxTexSize, tmpPath, ensureAlpha) {
  const meta = await sharp(srcPath).metadata();
  const needsResize = (meta.width || 0) > maxTexSize || (meta.height || 0) > maxTexSize;
  if (!needsResize && (!ensureAlpha || meta.channels === 4)) {
    return { path: srcPath, width: meta.width, height: meta.height, tempCreated: false };
  }
  fs.mkdirSync(path.dirname(tmpPath), { recursive: true });
  let pipeline = sharp(srcPath);
  if (needsResize) {
    pipeline = pipeline.resize(maxTexSize, maxTexSize, {
      fit: 'inside',
      withoutEnlargement: true,
      kernel: 'lanczos3',
    });
  }
  if (ensureAlpha) {
    pipeline = pipeline.ensureAlpha();
  }
  const info = await pipeline.png({ compressionLevel: 6 }).toFile(tmpPath);
  return { path: tmpPath, width: info.width, height: info.height, tempCreated: true };
}

async function compressNormalKtx2(args) {
  const srcPath = path.resolve(args.normalIn);
  const outPath = path.resolve(args.normalOut);
  if (!fs.existsSync(srcPath)) {
    console.warn(`[optimize] WARN: normal PNG not found (${args.normalIn}), skipping KTX2 compression.`);
    return null;
  }

  const t0 = performance.now();
  const tmpPng = path.resolve(args.tmpDir, '_normal_stage.png');
  const prepared = await prepareSourcePng(srcPath, args.maxTexSize, tmpPng, false);

  // NOTE: @gpu-tex-enc/basis defaults include '-ktx2_no_zstandard' and mutate the options array.
  // Passing a fresh options array WITHOUT '-ktx2_no_zstandard' enables UASTC + Zstandard supercompression.
  const basisOptions = [
    '-normal_map',
    '-linear',
    '-renorm',
    '-mipmap',
    '-mip_linear',
    '-mip_renorm',
    '-uastc_level',
    String(args.uastcLevel),
    '-uastc_rdo_l',
    String(args.uastcRdo),
    '-ktx2_zstandard_level',
    String(args.zstdLevel),
  ];

  const generatedPath = basis.generate(prepared.path, 'UASTC', true, basisOptions);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.copyFileSync(generatedPath, outPath);
  try { fs.unlinkSync(generatedPath); } catch {}
  if (prepared.tempCreated) {
    try { fs.unlinkSync(prepared.path); } catch {}
  }

  // Verify KTX2 header & Zstandard supercompression via ktx-parse
  const buf = fs.readFileSync(outPath);
  const ktx = readKtx2(buf);
  if (ktx.supercompressionScheme !== 2) {
    throw new Error(`Expected KTX2 Zstandard supercompressionScheme=2, got ${ktx.supercompressionScheme}`);
  }

  const elapsed = ((performance.now() - t0) / 1000).toFixed(2);
  console.log(
    `[optimize] Normal KTX2: ${args.normalOut} (${ktx.pixelWidth}x${ktx.pixelHeight}, ` +
      `mips=${ktx.levels.length}, UASTC+zstd, ${(buf.length / 1024).toFixed(1)} KB) in ${elapsed}s`
  );
  return { width: ktx.pixelWidth, height: ktx.pixelHeight, levels: ktx.levels.length, bytes: buf.length };
}

async function compressMaskWebp(args) {
  const srcPath = path.resolve(args.maskIn);
  const outPath = path.resolve(args.maskOut);
  if (!fs.existsSync(srcPath)) {
    console.warn(`[optimize] WARN: mask PNG not found (${args.maskIn}), skipping WebP compression.`);
    return null;
  }

  const t0 = performance.now();
  fs.mkdirSync(path.dirname(outPath), { recursive: true });

  let pipeline = sharp(srcPath).ensureAlpha();
  const meta = await sharp(srcPath).metadata();
  if ((meta.width || 0) > args.maxTexSize || (meta.height || 0) > args.maxTexSize) {
    pipeline = pipeline.resize(args.maxTexSize, args.maxTexSize, {
      fit: 'inside',
      withoutEnlargement: true,
      kernel: 'lanczos3',
    });
  }

  const info = await pipeline
    .webp({
      quality: args.webpQuality,
      alphaQuality: 100,
      exact: true,
      effort: 6,
    })
    .toFile(outPath);

  const elapsed = ((performance.now() - t0) / 1000).toFixed(2);
  console.log(
    `[optimize] Mask WebP: ${args.maskOut} (${info.width}x${info.height}, RGBA, q=${args.webpQuality}, ` +
      `${(info.size / 1024).toFixed(1)} KB) in ${elapsed}s`
  );
  return { width: info.width, height: info.height, bytes: info.size };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  await optimizeGlb(args);
  if (!args.noTextures) {
    await compressNormalKtx2(args);
    await compressMaskWebp(args);
  }
}

main().catch((err) => {
  console.error('[optimize] FAILED:', err.message || err);
  process.exit(1);
});