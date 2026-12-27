#!/usr/bin/env node
/**
 * Automated test suite for tools/validate_asset.mjs ("Приёмщик")
 * per docs/ПРОМТ-t3code.md §8 & §10.
 *
 * Uses packs/pkt.glb (read-only) as the clean baseline and generates
 * mutated/corrupted GLBs and test maps in pipeline/.tmp/tests/.
 *
 * Usage (from robo7/):
 *   node tools/test-validator.mjs
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const BASELINE_GLB = path.join(ROOT, 'packs', 'pkt.glb');
const VALIDATOR_SCRIPT = path.join(ROOT, 'tools', 'validate_asset.mjs');
const TMP_DIR = path.join(ROOT, 'pipeline', '.tmp', 'tests');

function runValidator(glbPath, extraArgs = []) {
  const args = [VALIDATOR_SCRIPT, glbPath, '--asset', 'pkt', '--json', ...extraArgs];
  try {
    const stdout = execFileSync(process.execPath, args, {
      cwd: ROOT,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return { exitCode: 0, report: JSON.parse(stdout), raw: stdout, stderr: '' };
  } catch (err) {
    const stdout = (err.stdout || '').toString();
    const stderr = (err.stderr || '').toString();
    let report = null;
    try {
      report = JSON.parse(stdout);
    } catch {}
    return { exitCode: err.status ?? 1, report, raw: stdout, stderr };
  }
}

async function createIO() {
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
  return new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({
      'meshopt.decoder': MeshoptDecoder,
      'meshopt.encoder': MeshoptEncoder,
    });
}

async function mutateGlb(io, outName, mutator) {
  const doc = await io.read(BASELINE_GLB);
  await mutator(doc);
  const outPath = path.join(TMP_DIR, outName);
  await io.write(outPath, doc);
  return outPath;
}

function findNode(doc, name) {
  const n = doc.getRoot().listNodes().find((x) => x.getName() === name);
  if (!n) throw new Error(`Baseline node "${name}" not found in packs/pkt.glb`);
  return n;
}

function hasErrorMatching(res, pattern) {
  const errs = res.report?.errors || [];
  return errs.some((e) => (pattern instanceof RegExp ? pattern.test(e) : e.includes(pattern)));
}

async function main() {
  if (!fs.existsSync(BASELINE_GLB)) {
    throw new Error(`Baseline GLB not found: ${BASELINE_GLB}`);
  }
  fs.mkdirSync(TMP_DIR, { recursive: true });
  const io = await createIO();

  const results = [];
  const runCase = async (id, title, fn) => {
    const t0 = Date.now();
    try {
      await fn();
      results.push({ id, title, ok: true, ms: Date.now() - t0 });
      console.log(`  [PASS] ${id}: ${title} (${Date.now() - t0}ms)`);
    } catch (err) {
      results.push({ id, title, ok: false, ms: Date.now() - t0, error: err.message });
      console.error(`  [FAIL] ${id}: ${title} -> ${err.message}`);
    }
  };

  console.log(`\nRunning validate_asset.mjs test suite against baseline: ${path.relative(ROOT, BASELINE_GLB)}\n`);

  // T01: Clean baseline PASS + Stage 0 §8/§10 invariants
  await runCase('T01', 'Baseline packs/pkt.glb passes all §8/§10 checks', async () => {
    const res = runValidator(BASELINE_GLB);
    if (res.exitCode !== 0 || res.report?.verdict !== 'PASS') {
      throw new Error(`Expected PASS, got exit=${res.exitCode} errors=${JSON.stringify(res.report?.errors)}`);
    }
    const g = res.report.geometry;
    const d = res.report.dimensions_m;
    if (Math.abs(d.length_z - 1.098) / 1.098 > 0.03) {
      throw new Error(`Unexpected baseline length_z=${d.length_z}`);
    }
    if (g.renderedTris < 30000 || g.renderedTris > 80000) {
      throw new Error(`Baseline renderedTris=${g.renderedTris} outside [30k..80k]`);
    }
    if (g.instancedBatches <= 0 || g.totalInstances <= 0 || g.renderedTris <= g.uniqueTris) {
      throw new Error(`Instancing stats look wrong: ${JSON.stringify(g)}`);
    }
  });

  // T02: gltf-validator catches malformed GLB (bad accessor/schema error)
  await runCase('T02', 'Rejects GLB with gltf-validator schema error (broken JSON chunk)', async () => {
    const raw = Buffer.from(fs.readFileSync(BASELINE_GLB));
    // GLB header: 12 bytes, chunk0 length (u32le) at 12, chunk0 type at 16, JSON starts at 20
    const jsonLen = raw.readUInt32LE(12);
    const jsonStr = raw.subarray(20, 20 + jsonLen).toString('utf8');
    const gltf = JSON.parse(jsonStr);
    // Corrupt asset.version to trigger gltf-validator error while still parseable JSON
    gltf.materials[0].pbrMetallicRoughness = { metallicFactor: 2.5 };
    let newJsonBuf = Buffer.from(JSON.stringify(gltf), 'utf8');
    while (newJsonBuf.length % 4 !== 0) newJsonBuf = Buffer.concat([newJsonBuf, Buffer.from(' ')]);
    const rest = raw.subarray(20 + jsonLen);
    const header = Buffer.alloc(20);
    raw.copy(header, 0, 0, 20);
    header.writeUInt32LE(20 + newJsonBuf.length + rest.length, 8);
    header.writeUInt32LE(newJsonBuf.length, 12);
    const outPath = path.join(TMP_DIR, 't02_gltf_validator_err.glb');
    fs.writeFileSync(outPath, Buffer.concat([header, newJsonBuf, rest]));

    const res = runValidator(outPath);
    if (res.exitCode === 0 || !hasErrorMatching(res, /gltf-validator/)) {
      throw new Error(`Expected gltf-validator error, got exit=${res.exitCode} errors=${JSON.stringify(res.report?.errors)}`);
    }
  });

  // T03: Length +5.5% (> +3% tolerance)
  await runCase('T03', 'Rejects length (Z) > +3% TTX tolerance', async () => {
    const outPath = await mutateGlb(io, 't03_length_long.glb', (doc) => {
      const barrel = findNode(doc, 'pkt__barrel');
      const t = barrel.getTranslation();
      barrel.setTranslation([t[0], t[1], t[2] + 0.06]);
    });
    const res = runValidator(outPath);
    if (res.exitCode === 0 || !hasErrorMatching(res, /TTX dimension mismatch on length \(Z\)/)) {
      throw new Error(`Expected length mismatch error, got exit=${res.exitCode} errors=${JSON.stringify(res.report?.errors)}`);
    }
  });

  // T04: Length -5.5% (< -3% tolerance)
  await runCase('T04', 'Rejects length (Z) < -3% TTX tolerance', async () => {
    const outPath = await mutateGlb(io, 't04_length_short.glb', (doc) => {
      const barrel = findNode(doc, 'pkt__barrel');
      const t = barrel.getTranslation();
      barrel.setTranslation([t[0], t[1], t[2] - 0.06]);
    });
    const res = runValidator(outPath);
    if (res.exitCode === 0 || !hasErrorMatching(res, /TTX dimension mismatch on length \(Z\)/)) {
      throw new Error(`Expected length mismatch error, got exit=${res.exitCode} errors=${JSON.stringify(res.report?.errors)}`);
    }
  });

  // T05: Length +1.8% (within ±3% tolerance) -> PASS
  await runCase('T05', 'Accepts length (Z) within ±3% TTX tolerance (+1.8%)', async () => {
    const outPath = await mutateGlb(io, 't05_length_ok.glb', (doc) => {
      const barrel = findNode(doc, 'pkt__barrel');
      const t = barrel.getTranslation();
      barrel.setTranslation([t[0], t[1], t[2] + 0.02]);
    });
    const res = runValidator(outPath);
    if (res.exitCode !== 0 || res.report?.verdict !== 'PASS') {
      throw new Error(`Expected PASS, got exit=${res.exitCode} errors=${JSON.stringify(res.report?.errors)}`);
    }
  });

  // T06: Triangle budget exceeded via GPU instancing inflation
  await runCase('T06', 'Rejects triangle budget > 80k via instanced batch inflation', async () => {
    const outPath = await mutateGlb(io, 't06_tris_budget.glb', (doc) => {
      const instNode = doc.getRoot().listNodes().find((n) => n.getExtension('EXT_mesh_gpu_instancing'));
      const batch = instNode.getExtension('EXT_mesh_gpu_instancing');
      const count = 2000; // inflates renderedTris far above 80,000
      const tArr = new Float32Array(count * 3);
      const rAttr = batch.getAttribute('ROTATION');
      const sAttr = batch.getAttribute('SCALE');
      const buf = doc.getRoot().listBuffers()[0];
      batch.setAttribute('TRANSLATION', doc.createAccessor().setType('VEC3').setArray(tArr).setBuffer(buf));
      if (rAttr) {
        const rArr = new Float32Array(count * 4);
        for (let i = 0; i < count; i++) rArr[i * 4 + 3] = 1;
        batch.setAttribute('ROTATION', doc.createAccessor().setType('VEC4').setArray(rArr).setBuffer(buf));
      }
      if (sAttr) {
        const sArr = new Float32Array(count * 3);
        sArr.fill(0.01);
        batch.setAttribute('SCALE', doc.createAccessor().setType('VEC3').setArray(sArr).setBuffer(buf));
      }
    });
    const res = runValidator(outPath);
    if (res.exitCode === 0 || !hasErrorMatching(res, /Triangle budget exceeded/)) {
      throw new Error(`Expected triangle budget error, got exit=${res.exitCode} errors=${JSON.stringify(res.report?.errors)}`);
    }
  });

  // T07: Disallowed material name
  await runCase('T07', 'Rejects material outside Section 8 allowlist', async () => {
    const outPath = await mutateGlb(io, 't07_bad_material.glb', (doc) => {
      const mat = doc.getRoot().listMaterials()[0];
      mat.setName('M_forbidden_chrome');
    });
    const res = runValidator(outPath);
    if (res.exitCode === 0 || !hasErrorMatching(res, /not in Section 8 allowlist/)) {
      throw new Error(`Expected material allowlist error, got exit=${res.exitCode} errors=${JSON.stringify(res.report?.errors)}`);
    }
  });

  // T08: Missing material on primitive
  await runCase('T08', 'Rejects primitive with no material assigned', async () => {
    const outPath = await mutateGlb(io, 't08_no_material.glb', (doc) => {
      doc.getRoot().listMeshes()[0].listPrimitives()[0].setMaterial(null);
    });
    const res = runValidator(outPath);
    if (res.exitCode === 0 || !hasErrorMatching(res, /no material assigned/)) {
      throw new Error(`Expected missing material error, got exit=${res.exitCode} errors=${JSON.stringify(res.report?.errors)}`);
    }
  });

  // T09: Movable node with non-unit local scale
  await runCase('T09', 'Rejects movable node (pkt__lid_cover) with non-unit local scale', async () => {
    const outPath = await mutateGlb(io, 't09_movable_scale.glb', (doc) => {
      findNode(doc, 'pkt__lid_cover').setScale([1.05, 1, 1]);
    });
    const res = runValidator(outPath);
    if (res.exitCode === 0 || !hasErrorMatching(res, /has non-unit scale/)) {
      throw new Error(`Expected non-unit scale error, got exit=${res.exitCode} errors=${JSON.stringify(res.report?.errors)}`);
    }
  });

  // T10: Movable node inheriting non-unit world scale from parent (within 3% TTX!)
  await runCase('T10', 'Rejects movable node inheriting non-unit world scale from parent', async () => {
    const outPath = await mutateGlb(io, 't10_inherited_scale.glb', (doc) => {
      findNode(doc, 'pkt__receiver').setScale([1, 1.02, 1]);
    });
    const res = runValidator(outPath);
    if (res.exitCode === 0 || !hasErrorMatching(res, /inherits non-unit world scale/)) {
      throw new Error(`Expected inherited world scale error, got exit=${res.exitCode} errors=${JSON.stringify(res.report?.errors)}`);
    }
  });

  // T11: Hinge pivot of pkt__lid_cover displaced to receiver origin (~5.8cm below lid)
  await runCase('T11', 'Rejects hinged pkt__lid_cover with pivot left at receiver origin (5.8cm off)', async () => {
    const outPath = await mutateGlb(io, 't11_lid_pivot_receiver_origin.glb', (doc) => {
      const lid = findNode(doc, 'pkt__lid_cover');
      const oldT = lid.getTranslation(); // [0, 0.077, 0.18]
      lid.setTranslation([0, 0, 0]);
      // Shift children so world-space lid geometry stays identical, only pivot is wrong!
      for (const child of lid.listChildren()) {
        const batch = child.getExtension('EXT_mesh_gpu_instancing');
        if (batch) {
          const tAttr = batch.getAttribute('TRANSLATION');
          if (tAttr) {
            const arr = tAttr.getArray();
            for (let i = 0; i < tAttr.getCount(); i++) {
              arr[i * 3 + 0] += oldT[0];
              arr[i * 3 + 1] += oldT[1];
              arr[i * 3 + 2] += oldT[2];
            }
          }
        } else {
          const ct = child.getTranslation();
          child.setTranslation([ct[0] + oldT[0], ct[1] + oldT[1], ct[2] + oldT[2]]);
        }
      }
    });
    const res = runValidator(outPath);
    if (res.exitCode === 0 || !hasErrorMatching(res, /pivot likely not placed in hinge\/joint/)) {
      throw new Error(`Expected hinge pivot error, got exit=${res.exitCode} errors=${JSON.stringify(res.report?.errors)}`);
    }
  });

  // T12: Turret yaw pivot abandoned at world origin (0,0,0) while geometry stays at y=0.72m
  await runCase('T12', 'Rejects pkt__turret_yaw with pivot abandoned at world origin', async () => {
    const outPath = await mutateGlb(io, 't12_turret_pivot_origin.glb', (doc) => {
      const yaw = findNode(doc, 'pkt__turret_yaw');
      const oldT = yaw.getTranslation(); // [0, 0.72, 0]
      yaw.setTranslation([0, 0, 0]);
      for (const child of yaw.listChildren()) {
        const ct = child.getTranslation();
        child.setTranslation([ct[0] + oldT[0], ct[1] + oldT[1], ct[2] + oldT[2]]);
      }
    });
    const res = runValidator(outPath);
    if (res.exitCode === 0 || !hasErrorMatching(res, /pkt__turret_yaw.*pivot likely not placed in hinge\/joint/)) {
      throw new Error(`Expected turret_yaw pivot error, got exit=${res.exitCode} errors=${JSON.stringify(res.report?.errors)}`);
    }
  });

  // T13: Missing extras.part.kz (and whitespace extras.part.ru)
  await runCase('T13', 'Rejects visible node missing extras.part.kz or blank extras.part.ru', async () => {
    const outPath = await mutateGlb(io, 't13_missing_part_kz.glb', (doc) => {
      const rec = findNode(doc, 'pkt__receiver');
      const ex = structuredClone(rec.getExtras());
      ex.part.kz = '   ';
      rec.setExtras(ex);
    });
    const res = runValidator(outPath);
    if (res.exitCode === 0 || !hasErrorMatching(res, /missing required extras\.part\.\{ru,kz,en\}/)) {
      throw new Error(`Expected extras.part error, got exit=${res.exitCode} errors=${JSON.stringify(res.report?.errors)}`);
    }
  });

  // T14: Invalid extras.system
  await runCase('T14', 'Rejects visible node with invalid extras.system', async () => {
    const outPath = await mutateGlb(io, 't14_bad_system.glb', (doc) => {
      const rec = findNode(doc, 'pkt__receiver');
      const ex = structuredClone(rec.getExtras());
      ex.system = 'weaponry';
      rec.setExtras(ex);
    });
    const res = runValidator(outPath);
    if (res.exitCode === 0 || !hasErrorMatching(res, /missing or invalid extras\.system/)) {
      throw new Error(`Expected extras.system error, got exit=${res.exitCode} errors=${JSON.stringify(res.report?.errors)}`);
    }
  });

  // T15: Invalid node name (Blender .001 suffix)
  await runCase('T15', 'Rejects node name with Blender .001 duplicate suffix', async () => {
    const outPath = await mutateGlb(io, 't15_bad_name.glb', (doc) => {
      findNode(doc, 'pkt__ammo_box').setName('pkt__ammo_box.001');
    });
    const res = runValidator(outPath);
    if (res.exitCode === 0 || !hasErrorMatching(res, /Invalid node name "pkt__ammo_box\.001"/)) {
      throw new Error(`Expected invalid node name error, got exit=${res.exitCode} errors=${JSON.stringify(res.report?.errors)}`);
    }
  });

  // T16a: Missing UV1 (TEXCOORD_1)
  await runCase('T16a', 'Rejects mesh primitive missing TEXCOORD_1 (UV1)', async () => {
    const outPath = await mutateGlb(io, 't16a_no_uv1.glb', (doc) => {
      doc.getRoot().listMeshes()[0].listPrimitives()[0].setAttribute('TEXCOORD_1', null);
    });
    const res = runValidator(outPath);
    if (res.exitCode === 0 || !hasErrorMatching(res, /missing TEXCOORD_1/)) {
      throw new Error(`Expected missing TEXCOORD_1 error, got exit=${res.exitCode} errors=${JSON.stringify(res.report?.errors)}`);
    }
  });

  // T16b: UV0 out of [0,1] bounds
  await runCase('T16b', 'Rejects mesh primitive with TEXCOORD_0 outside [0,1]', async () => {
    const outPath = await mutateGlb(io, 't16b_uv0_oob.glb', (doc) => {
      const prim = doc.getRoot().listMeshes()[0].listPrimitives()[0];
      const uv0 = prim.getAttribute('TEXCOORD_0');
      const arr = new Float32Array(uv0.getCount() * 2);
      for (let i = 0; i < uv0.getCount(); i++) {
        arr[i * 2] = 1.5;
        arr[i * 2 + 1] = 0.5;
      }
      const newAcc = doc.createAccessor().setType('VEC2').setArray(arr).setBuffer(doc.getRoot().listBuffers()[0]);
      prim.setAttribute('TEXCOORD_0', newAcc);
    });
    const res = runValidator(outPath);
    if (res.exitCode === 0 || !hasErrorMatching(res, /TEXCOORD_0 out of \[0,1\] bounds/)) {
      throw new Error(`Expected UV0 out-of-bounds error, got exit=${res.exitCode} errors=${JSON.stringify(res.report?.errors)}`);
    }
  });

  // T17: Missing required hero close-up node (pkt__bolt_hero)
  await runCase('T17', 'Rejects model missing required hero node pkt__bolt_hero', async () => {
    const outPath = await mutateGlb(io, 't17_no_hero.glb', (doc) => {
      findNode(doc, 'pkt__bolt_hero').setName('pkt__bolt_ordinary');
    });
    const res = runValidator(outPath);
    if (res.exitCode === 0 || !hasErrorMatching(res, /Required hero close-up node "pkt__bolt_hero" not found/)) {
      throw new Error(`Expected missing hero error, got exit=${res.exitCode} errors=${JSON.stringify(res.report?.errors)}`);
    }
  });

  // T18a: Instancing AABB contribution (out-of-place instance breaks length_z)
  await runCase('T18a', 'Instanced batch geometry is included in TTX length (Z) AABB', async () => {
    const outPath = await mutateGlb(io, 't18a_inst_oob.glb', (doc) => {
      const instNode = doc.getRoot().listNodes().find((n) => n.getExtension('EXT_mesh_gpu_instancing'));
      const tAttr = instNode.getExtension('EXT_mesh_gpu_instancing').getAttribute('TRANSLATION');
      const arr = new Float32Array(tAttr.getArray());
      arr[2] = 2.0; // move first instance to Z=+2.0m
      tAttr.setArray(arr);
    });
    const res = runValidator(outPath);
    if (res.exitCode === 0 || !hasErrorMatching(res, /TTX dimension mismatch on length \(Z\)/)) {
      throw new Error(`Expected instanced AABB length error, got exit=${res.exitCode} errors=${JSON.stringify(res.report?.errors)}`);
    }
  });

  // T18b: Empty EXT_mesh_gpu_instancing batch (0 instances)
  await runCase('T18b', 'Rejects empty EXT_mesh_gpu_instancing batch (0 instances)', async () => {
    const outPath = await mutateGlb(io, 't18b_inst_empty.glb', (doc) => {
      const instNode = doc.getRoot().listNodes().find((n) => n.getExtension('EXT_mesh_gpu_instancing'));
      const batch = instNode.getExtension('EXT_mesh_gpu_instancing');
      batch.setAttribute('TRANSLATION', null);
      batch.setAttribute('ROTATION', null);
      batch.setAttribute('SCALE', null);
    });
    const res = runValidator(outPath);
    if (res.exitCode === 0 || !hasErrorMatching(res, /empty EXT_mesh_gpu_instancing batch/)) {
      throw new Error(`Expected empty instancing batch error, got exit=${res.exitCode} errors=${JSON.stringify(res.report?.errors)}`);
    }
  });

  // T19a: Oversized external mask texture (> 2048px for Tier A)
  await runCase('T19a', 'Rejects external mask WebP > 2048px for Tier A', async () => {
    const maskPath = path.join(TMP_DIR, 't19a_mask_2049.webp');
    await sharp({
      create: { width: 2049, height: 16, channels: 4, background: { r: 255, g: 0, b: 0, alpha: 1 } },
    }).webp({ quality: 85 }).toFile(maskPath);

    const res = runValidator(BASELINE_GLB, ['--mask', maskPath]);
    if (res.exitCode === 0 || !hasErrorMatching(res, /exceeds tier A max 2048px/)) {
      throw new Error(`Expected texture size error, got exit=${res.exitCode} errors=${JSON.stringify(res.report?.errors)}`);
    }
  });

  // T19b: Non-RGBA (3-channel RGB) external mask texture
  await runCase('T19b', 'Rejects 3-channel RGB external mask WebP (must be RGBA)', async () => {
    const maskPath = path.join(TMP_DIR, 't19b_mask_rgb.webp');
    await sharp({
      create: { width: 64, height: 64, channels: 3, background: { r: 128, g: 64, b: 32 } },
    }).webp({ quality: 85 }).toFile(maskPath);

    const res = runValidator(BASELINE_GLB, ['--mask', maskPath]);
    if (res.exitCode === 0 || !hasErrorMatching(res, /must be RGBA \(4 channels\)/)) {
      throw new Error(`Expected RGBA mask error, got exit=${res.exitCode} errors=${JSON.stringify(res.report?.errors)}`);
    }
  });

  // T19c: Oversized embedded texture (> 2048px)
  await runCase('T19c', 'Rejects oversized embedded PNG texture > 2048px', async () => {
    const pngBuf = await sharp({
      create: { width: 2049, height: 8, channels: 4, background: { r: 100, g: 100, b: 100, alpha: 1 } },
    }).png().toBuffer();

    const outPath = await mutateGlb(io, 't19c_embedded_tex_2049.glb', (doc) => {
      const tex = doc.createTexture('oversized_embedded')
        .setMimeType('image/png')
        .setImage(new Uint8Array(pngBuf));
      doc.getRoot().listMaterials()[0].setBaseColorTexture(tex);
    });
    const res = runValidator(outPath);
    if (res.exitCode === 0 || !hasErrorMatching(res, /Embedded texture.*exceeds max 2048px/)) {
      throw new Error(`Expected embedded texture size error, got exit=${res.exitCode} errors=${JSON.stringify(res.report?.errors)}`);
    }
  });

  // T19d: Valid external RGBA WebP mask passes and accounts for GPU memory
  await runCase('T19d', 'Accepts valid 256x256 RGBA external mask WebP and reports GPU memory', async () => {
    const maskPath = path.join(TMP_DIR, 't19d_mask_ok.webp');
    await sharp({
      create: { width: 256, height: 256, channels: 4, background: { r: 200, g: 50, b: 10, alpha: 0.5 } },
    }).webp({ quality: 85, alphaQuality: 100, exact: true }).toFile(maskPath);

    const res = runValidator(BASELINE_GLB, ['--maps', TMP_DIR, '--mask', maskPath]);
    if (res.exitCode !== 0 || res.report?.verdict !== 'PASS') {
      throw new Error(`Expected PASS, got exit=${res.exitCode} errors=${JSON.stringify(res.report?.errors)}`);
    }
    const foundMask = (res.report.textures || []).find((t) => t.name === 't19d_mask_ok.webp');
    if (!foundMask || foundMask.width !== 256 || res.report.memory.gpuTextureMB <= 0) {
      throw new Error(`Expected t19d_mask_ok.webp (256x256) with gpuTextureMB > 0, got ${JSON.stringify(res.report.textures)}`);
    }
  });

  // T20: Invalid CLI dimension value (--length 0) fails instead of NaN/Infinity silent pass
  await runCase('T20', 'Rejects invalid --length 0 CLI argument', async () => {
    const res = runValidator(BASELINE_GLB, ['--length', '0']);
    if (res.exitCode === 0) {
      throw new Error('Expected non-zero exit code for --length 0');
    }
  });

  // T21: Empty 0-triangle GLB is rejected even when no TTX dims are configured
  await runCase('T21', 'Rejects 0-triangle GLB even without TTX dims preset', async () => {
    const outPath = await mutateGlb(io, 't21_empty_meshes.glb', (doc) => {
      for (const n of doc.getRoot().listNodes()) {
        n.setMesh(null);
        n.setExtension('EXT_mesh_gpu_instancing', null);
      }
      for (const m of doc.getRoot().listMeshes()) m.dispose();
    });
    const res = runValidator(outPath, ['--asset', 'custom', '--no-require-hero']);
    if (res.exitCode === 0 || !hasErrorMatching(res, /0 rendered triangles/)) {
      throw new Error(`Expected 0 rendered triangles error, got exit=${res.exitCode} errors=${JSON.stringify(res.report?.errors)}`);
    }
  });

  const passed = results.filter((r) => r.ok).length;
  const failed = results.length - passed;
  console.log(`\nSummary: ${passed}/${results.length} passed, ${failed} failed.`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error('[test-validator] FATAL:', err);
  process.exit(1);
});
