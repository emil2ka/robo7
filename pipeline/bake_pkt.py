#!/usr/bin/env python3
"""
Blender 4.5 headless baking pipeline for Stage 0 (PKT and Section 8 assets).

Usage (from robo7/):
  "C:/Program Files/Blender Foundation/Blender 4.5/blender.exe" \
      --background pipeline/pkt.blend \
      --python pipeline/bake_pkt.py -- \
      --out-glb pipeline/pkt.uv.glb \
      --out-dir pipeline/.tmp/bake \
      --size 2048 \
      --samples 32

What it does:
  1. Preserves hierarchy, pivots, material slot names, and custom properties (extras).
  2. Detaches hero close-up bolt (`*__bolt_hero*`) to a single-user mesh if shared so it gets
     dedicated UV0 space and is never collapsed into an instance batch.
  3. Builds UV0 (unique non-overlapping atlas across unique meshes, 8px margin at 2048)
     and UV1 (exact cubic metric projection: 1 UV = 1 m).
  4. Exports `pipeline/pkt.uv.glb` (+Y up, +Z forward from Blender -Y, extras, clean slot
     materials, no embedded textures, shared meshes preserved for instancing).
  5. Bakes 2048x2048 maps on Cycles CPU (32 samples, deterministic seed, optional OIDN):
     - normal.png (tangent-space OpenGL +Y normal map with micro-bevel shading)
     - mask.png   (RGBA: R=AO, G=Edges 1-dot(Bevel,N), B=Cavity AO Only Local, A=Zone ID)
"""

import argparse
import json
import math
import os
import sys
import time

import bpy
import numpy as np


# Section 8 allowed material slots -> deterministic non-zero Zone ID (8-bit: 32..255).
# Never use 0 for valid painted zones to prevent lossy WebP alpha=0 RGB zeroing.
ZONE_ID_BY_MATERIAL = {
    "M_paint": 32,
    "M_steel_dark": 64,
    "M_steel_bare": 96,
    "M_alu": 128,
    "M_rubber": 160,
    "M_plastic": 192,
    "M_optics": 216,
    "M_emissive": 236,
    "M_decal": 255,
}
DEFAULT_ZONE_ID = 64


def parse_args():
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    else:
        argv = []

    p = argparse.ArgumentParser(description="Headless Cycles CPU UV + Normal + RGBA Mask baker")
    p.add_argument("--input", default="", help="Optional .blend file to open if not passed to blender")
    p.add_argument("--out-glb", default="pipeline/pkt.uv.glb", help="Output UV-ready GLB path")
    p.add_argument("--out-dir", default="pipeline/.tmp/bake", help="Intermediate baked PNG directory")
    p.add_argument("--size", type=int, default=2048, help="Bake texture resolution (default: 2048)")
    p.add_argument("--samples", type=int, default=32, help="Cycles CPU samples (default: 32)")
    p.add_argument("--ao-subsamples", type=int, default=4, help="ShaderNodeAmbientOcclusion internal samples")
    p.add_argument("--bevel-subsamples", type=int, default=4, help="ShaderNodeBevel internal samples")
    p.add_argument("--bevel-radius", type=float, default=0.004, help="Edge mask bevel radius in meters (3-5 mm)")
    p.add_argument("--normal-bevel-radius", type=float, default=0.002, help="Normal map micro-bevel radius in meters")
    p.add_argument("--edge-gain", type=float, default=3.0, help="Multiplier for (1 - dot(Bevel, N)) clamped to [0,1]")
    p.add_argument("--ao-distance", type=float, default=0.20, help="Global AO distance in meters")
    p.add_argument("--cavity-distance", type=float, default=0.035, help="Local cavity AO distance in meters")
    p.add_argument("--margin-px", type=int, default=8, help="UV0 island margin in pixels at target size")
    p.add_argument("--bake-margin-px", type=int, default=16, help="Bake dilation margin in pixels")
    p.add_argument("--denoise", action="store_true", default=True, help="Run OIDN compositor denoise on AO & Cavity")
    p.add_argument("--no-denoise", dest="denoise", action="store_false", help="Disable OIDN denoise pass")
    p.add_argument("--debug-channels", action="store_true", help="Also save individual AO/Edge/Cavity/Zone PNGs")
    p.add_argument("--skip-bake", action="store_true", help="Only build UV0/UV1 and export pkt.uv.glb")
    return p.parse_args(argv)


def is_hero_object(obj):
    name_l = obj.name.lower()
    if "__bolt_hero" in name_l or name_l.endswith("_hero"):
        return True
    if obj.get("hero") or obj.get("keep_separate"):
        return True
    return False


def ensure_object_mode():
    if bpy.context.mode != "OBJECT":
        try:
            bpy.ops.object.mode_set(mode="OBJECT")
        except Exception:
            pass


def collect_mesh_objects():
    """Return all visible MESH objects with polygons in deterministic name order."""
    objs = []
    for obj in sorted(bpy.context.view_layer.objects, key=lambda o: o.name):
        if obj.type != "MESH" or obj.data is None:
            continue
        if obj.hide_viewport or obj.hide_render:
            continue
        if len(obj.data.polygons) == 0:
            continue
        objs.append(obj)
    return objs


def isolate_hero_meshes(mesh_objs):
    """Ensure hero objects (e.g. pkt__bolt_hero) own a single-user Mesh datablock."""
    isolated = []
    for obj in mesh_objs:
        if is_hero_object(obj) and obj.data.users > 1:
            new_mesh = obj.data.copy()
            new_mesh.name = f"{obj.name}_mesh"
            obj.data = new_mesh
            isolated.append(obj.name)
    return isolated


def pick_unique_mesh_representatives(mesh_objs):
    """
    Pick exactly one representative object per unique bpy.data.meshes datablock.
    Only representatives are packed into UV0 and selected as Cycles bake targets so
    shared-mesh instances (bolts, belt links) never overwrite each other's UV0 texels.
    """
    by_mesh = {}
    for obj in mesh_objs:
        by_mesh.setdefault(obj.data, []).append(obj)

    reps = []
    for mesh_data, users in by_mesh.items():
        # Prefer hero object if present, otherwise first by sorted name.
        users_sorted = sorted(users, key=lambda o: (0 if is_hero_object(o) else 1, o.name))
        reps.append(users_sorted[0])

    reps.sort(key=lambda o: o.name)
    return reps, by_mesh


def ensure_uv_layers(reps):
    """Ensure every unique mesh has strictly two UV layers: [0]='UV0', [1]='UV1'."""
    for obj in reps:
        mesh = obj.data
        uvs = mesh.uv_layers
        while len(uvs) > 2:
            uvs.remove(uvs[-1])
        if len(uvs) == 0:
            uvs.new(name="UV0")
        else:
            uvs[0].name = "UV0"
        if len(uvs) == 1:
            uvs.new(name="UV1")
        else:
            uvs[1].name = "UV1"
        uvs.active_index = 0
        uvs[0].active = True
        uvs[0].active_render = True


def build_uv0_atlas(reps, size, margin_px):
    """Generate unique non-overlapping UV0 atlas across all unique meshes."""
    if not reps:
        raise RuntimeError("No valid mesh objects found for UV0 generation.")

    ensure_object_mode()
    bpy.ops.object.select_all(action="DESELECT")

    for obj in reps:
        obj.data.uv_layers.active_index = 0
        obj.data.uv_layers[0].active = True
        obj.select_set(True)
    bpy.context.view_layer.objects.active = reps[0]

    margin_uv = float(margin_px) / float(size)

    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_mode(type="FACE")
    bpy.ops.mesh.select_all(action="SELECT")

    bpy.ops.uv.smart_project(
        angle_limit=math.radians(66.0),
        margin_method="SCALED",
        island_margin=margin_uv,
        area_weight=0.0,
        correct_aspect=True,
        scale_to_bounds=False,
    )

    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.average_islands_scale()
    bpy.ops.uv.pack_islands(
        udim_source="CLOSEST_UDIM",
        rotate=True,
        rotate_method="CARDINAL",
        scale=True,
        merge_overlap=False,
        margin_method="FRACTION",
        margin=margin_uv,
        pin=False,
        pin_method="LOCKED",
        shape_method="CONCAVE",
    )

    bpy.ops.object.mode_set(mode="OBJECT")

    # Verify UV0 bounds across all unique meshes
    uv_min = [1e9, 1e9]
    uv_max = [-1e9, -1e9]
    total_loops = 0
    for obj in reps:
        uv_layer = obj.data.uv_layers[0]
        n = len(uv_layer.data)
        if n == 0:
            continue
        total_loops += n
        buf = np.empty(n * 2, dtype=np.float32)
        uv_layer.data.foreach_get("uv", buf)
        pts = buf.reshape(-1, 2)
        uv_min[0] = min(uv_min[0], float(pts[:, 0].min()))
        uv_min[1] = min(uv_min[1], float(pts[:, 1].min()))
        uv_max[0] = max(uv_max[0], float(pts[:, 0].max()))
        uv_max[1] = max(uv_max[1], float(pts[:, 1].max()))

    return {
        "margin_uv": margin_uv,
        "uv0_min": uv_min,
        "uv0_max": uv_max,
        "total_loops": total_loops,
    }


def build_uv1_cubic_meters(reps):
    """
    Generate deterministic box/cubic UV1 where 1.0 UV unit == 1.0 meter.
    Uses dominant polygon normal axis and scaled local vertex positions.
    """
    for obj in reps:
        mesh = obj.data
        uv1 = mesh.uv_layers[1]
        n_verts = len(mesh.vertices)
        n_loops = len(mesh.loops)
        n_polys = len(mesh.polygons)
        if n_verts == 0 or n_loops == 0 or n_polys == 0:
            continue

        scale = obj.matrix_world.to_scale()
        sx, sy, sz = abs(scale.x) or 1.0, abs(scale.y) or 1.0, abs(scale.z) or 1.0

        coords = np.empty(n_verts * 3, dtype=np.float32)
        mesh.vertices.foreach_get("co", coords)
        coords = coords.reshape(-1, 3)
        coords[:, 0] *= sx
        coords[:, 1] *= sy
        coords[:, 2] *= sz

        loop_verts = np.empty(n_loops, dtype=np.int32)
        mesh.loops.foreach_get("vertex_index", loop_verts)
        lpos = coords[loop_verts]  # (n_loops, 3) in meters

        poly_normals = np.empty(n_polys * 3, dtype=np.float32)
        mesh.polygons.foreach_get("normal", poly_normals)
        poly_normals = poly_normals.reshape(-1, 3)

        poly_counts = np.empty(n_polys, dtype=np.int32)
        mesh.polygons.foreach_get("loop_total", poly_counts)

        # Expand face normals to per-loop normals
        lnorm = np.repeat(poly_normals, poly_counts, axis=0)
        an = np.abs(lnorm)

        dom_x = (an[:, 0] >= an[:, 1]) & (an[:, 0] >= an[:, 2])
        dom_y = (~dom_x) & (an[:, 1] >= an[:, 2])
        dom_z = ~(dom_x | dom_y)

        uv = np.empty((n_loops, 2), dtype=np.float32)
        # X-facing: (Y, Z)
        uv[dom_x, 0] = np.where(lnorm[dom_x, 0] >= 0.0, lpos[dom_x, 1], -lpos[dom_x, 1])
        uv[dom_x, 1] = lpos[dom_x, 2]
        # Y-facing: (X, Z)
        uv[dom_y, 0] = np.where(lnorm[dom_y, 1] >= 0.0, -lpos[dom_y, 0], lpos[dom_y, 0])
        uv[dom_y, 1] = lpos[dom_y, 2]
        # Z-facing: (X, Y)
        uv[dom_z, 0] = lpos[dom_z, 0]
        uv[dom_z, 1] = np.where(lnorm[dom_z, 2] >= 0.0, lpos[dom_z, 1], -lpos[dom_z, 1])

        uv1.data.foreach_set("uv", uv.ravel())


def export_uv_glb(out_glb):
    """Export clean UV-ready GLB before attaching temporary bake shaders."""
    ensure_object_mode()
    os.makedirs(os.path.dirname(os.path.abspath(out_glb)), exist_ok=True)

    bpy.ops.export_scene.gltf(
        filepath=os.path.abspath(out_glb),
        export_format="GLB",
        export_yup=True,
        export_extras=True,
        export_texcoords=True,
        export_normals=True,
        export_tangents=False,
        export_materials="EXPORT",
        export_image_format="NONE",
        export_apply=False,
        export_gpu_instances=False,
        export_animations=False,
    )


def setup_cycles_cpu(scene, samples, bake_margin_px):
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.015
    scene.cycles.seed = 0
    scene.cycles.use_animated_seed = False
    scene.cycles.max_bounces = 2
    scene.cycles.diffuse_bounces = 1
    scene.cycles.glossy_bounces = 0
    scene.cycles.transmission_bounces = 0
    scene.cycles.volume_bounces = 0
    scene.cycles.transparent_max_bounces = 2
    scene.cycles.use_denoising = False

    # Keep raw linear data intact when saving baked images
    scene.view_settings.view_transform = "Raw"
    scene.view_settings.look = "None"
    scene.view_settings.exposure = 0.0
    scene.view_settings.gamma = 1.0

    bake = scene.render.bake
    bake.use_selected_to_active = False
    bake.use_clear = True
    bake.margin = bake_margin_px
    bake.margin_type = "ADJACENT_FACES"
    bake.target = "IMAGE_TEXTURES"
    bake.normal_space = "TANGENT"
    bake.normal_r = "POS_X"
    bake.normal_g = "POS_Y"
    bake.normal_b = "POS_Z"


def new_bake_image(name, size, float_buffer=True, alpha=True):
    img = bpy.data.images.new(name=name, width=size, height=size, alpha=alpha, float_buffer=float_buffer)
    img.colorspace_settings.name = "Non-Color"
    return img


def make_bake_material(name, builder_fn, target_img):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    out.location = (400, 0)

    builder_fn(nt, out)

    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = target_img
    tex.location = (0, -250)
    nt.nodes.active = tex
    return mat


def save_original_materials(reps):
    saved = {}
    for obj in reps:
        mesh = obj.data
        saved[mesh] = [m for m in mesh.materials]
    return saved


def restore_original_materials(saved):
    for mesh, mats in saved.items():
        mesh.materials.clear()
        for m in mats:
            mesh.materials.append(m)


def assign_uniform_material(reps, mat):
    for obj in reps:
        mesh = obj.data
        count = max(1, len(mesh.materials))
        mesh.materials.clear()
        for _ in range(count):
            mesh.materials.append(mat)


def select_representatives(reps):
    ensure_object_mode()
    bpy.ops.object.select_all(action="DESELECT")
    for obj in reps:
        obj.data.uv_layers.active_index = 0
        obj.data.uv_layers[0].active = True
        obj.data.uv_layers[0].active_render = True
        obj.select_set(True)
    bpy.context.view_layer.objects.active = reps[0]


def image_to_numpy(img):
    w, h = img.size[0], img.size[1]
    buf = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(buf)
    return buf.reshape((h, w, 4))


def save_numpy_png(arr_rgba, filepath, color_mode="RGBA"):
    """Save (H, W, 4) float32 array [0..1] as raw 8-bit PNG without view transform."""
    h, w, _ = arr_rgba.shape
    os.makedirs(os.path.dirname(os.path.abspath(filepath)), exist_ok=True)
    tmp_img = bpy.data.images.new(
        name="_tmp_save_png",
        width=w,
        height=h,
        alpha=(color_mode == "RGBA"),
        float_buffer=False,
    )
    tmp_img.colorspace_settings.name = "Non-Color"
    clipped = np.clip(arr_rgba, 0.0, 1.0).astype(np.float32)
    tmp_img.pixels.foreach_set(clipped.ravel())
    tmp_img.filepath_raw = os.path.abspath(filepath)
    tmp_img.file_format = "PNG"
    tmp_img.save()
    bpy.data.images.remove(tmp_img)


def oidn_denoise_scalar(scene, arr_rgba, size, out_dir, tag):
    """
    Denoise a scalar baked pass (AO or Cavity) using Blender 4.5 CPU Compositor OIDN.
    Preserves the original alpha coverage mask untouched.
    """
    try:
        h, w, _ = arr_rgba.shape
        alpha_orig = arr_rgba[:, :, 3:4].copy()

        # Fill outside UV islands with neutral 1.0 so OIDN does not smear black background into seams
        filled = arr_rgba.copy()
        outside = alpha_orig[:, :, 0] < 0.5
        filled[outside, 0:3] = 1.0
        filled[:, :, 3] = 1.0

        src_img = bpy.data.images.new(name=f"_oidn_in_{tag}", width=w, height=h, alpha=False, float_buffer=True)
        src_img.colorspace_settings.name = "Non-Color"
        src_img.pixels.foreach_set(filled.ravel())

        comp_scene = bpy.data.scenes.new(name=f"_oidn_scene_{tag}")
        comp_scene.render.engine = "CYCLES"
        comp_scene.cycles.device = "CPU"
        comp_scene.cycles.samples = 1
        comp_scene.render.resolution_x = w
        comp_scene.render.resolution_y = h
        comp_scene.render.resolution_percentage = 100
        comp_scene.render.use_compositing = True
        if hasattr(comp_scene.render, "compositor_device"):
            comp_scene.render.compositor_device = "CPU"
        comp_scene.view_settings.view_transform = "Raw"
        comp_scene.view_settings.look = "None"
        comp_scene.render.image_settings.file_format = "OPEN_EXR"
        comp_scene.render.image_settings.color_mode = "RGB"
        comp_scene.render.image_settings.color_depth = "32"

        comp_scene.use_nodes = True
        nt = comp_scene.node_tree
        nt.nodes.clear()

        n_img = nt.nodes.new("CompositorNodeImage")
        n_img.image = src_img

        n_den = nt.nodes.new("CompositorNodeDenoise")
        n_den.use_hdr = True

        n_out = nt.nodes.new("CompositorNodeComposite")

        nt.links.new(n_img.outputs["Image"], n_den.inputs["Image"])
        nt.links.new(n_den.outputs["Image"], n_out.inputs["Image"])

        exr_path = os.path.abspath(os.path.join(out_dir, f"_oidn_{tag}.exr"))
        comp_scene.render.filepath = exr_path

        bpy.ops.render.render(write_still=True, scene=comp_scene.name)

        res_img = bpy.data.images.load(exr_path, check_existing=False)
        res_img.colorspace_settings.name = "Non-Color"
        denoised = image_to_numpy(res_img)
        denoised[:, :, 3:4] = alpha_orig

        bpy.data.images.remove(res_img)
        bpy.data.images.remove(src_img)
        bpy.data.scenes.remove(comp_scene)
        try:
            os.remove(exr_path)
        except OSError:
            pass
        return denoised, True
    except Exception as exc:
        print(f"[bake_pkt] WARN: OIDN denoise skipped for {tag}: {exc}")
        return arr_rgba, False


def run_bakes(scene, reps, saved_mats, args):
    size = args.size
    out_dir = os.path.abspath(args.out_dir)
    os.makedirs(out_dir, exist_ok=True)
    timings = {}

    setup_cycles_cpu(scene, args.samples, args.bake_margin_px)

    # 1. Normal map (Tangent space, OpenGL +Y, micro-bevel shading)
    t0 = time.perf_counter()
    normal_img = new_bake_image("_bake_normal", size, float_buffer=True, alpha=True)

    def build_normal_nodes(nt, out):
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        bsdf.location = (100, 0)
        bevel = nt.nodes.new("ShaderNodeBevel")
        bevel.samples = args.bevel_subsamples
        bevel.inputs["Radius"].default_value = args.normal_bevel_radius
        bevel.location = (-160, -60)
        nt.links.new(bevel.outputs["Normal"], bsdf.inputs["Normal"])
        nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    mat_normal = make_bake_material("_bake_mat_normal", build_normal_nodes, normal_img)
    assign_uniform_material(reps, mat_normal)
    select_representatives(reps)
    scene.cycles.samples = args.samples
    bpy.ops.object.bake(type="NORMAL")
    normal_arr = image_to_numpy(normal_img)
    # Fill unused background with flat tangent normal (0.5, 0.5, 1.0)
    outside_n = normal_arr[:, :, 3] < 0.5
    normal_arr[outside_n, 0] = 0.5
    normal_arr[outside_n, 1] = 0.5
    normal_arr[outside_n, 2] = 1.0
    normal_arr[:, :, 3] = 1.0
    normal_png = os.path.join(out_dir, "normal.png")
    save_numpy_png(normal_arr, normal_png, color_mode="RGB")
    timings["normal_s"] = round(time.perf_counter() - t0, 2)
    print(f"[bake_pkt] Baked normal.png ({size}x{size}) in {timings['normal_s']}s")

    # 2. Mask R: Global AO (only_local=False)
    t0 = time.perf_counter()
    ao_img = new_bake_image("_bake_ao", size, float_buffer=True, alpha=True)

    def build_ao_nodes(nt, out):
        ao = nt.nodes.new("ShaderNodeAmbientOcclusion")
        ao.samples = args.ao_subsamples
        ao.only_local = False
        ao.inputs["Distance"].default_value = args.ao_distance
        emit = nt.nodes.new("ShaderNodeEmission")
        nt.links.new(ao.outputs["AO"], emit.inputs["Color"])
        nt.links.new(emit.outputs["Emission"], out.inputs["Surface"])

    mat_ao = make_bake_material("_bake_mat_ao", build_ao_nodes, ao_img)
    assign_uniform_material(reps, mat_ao)
    select_representatives(reps)
    scene.cycles.samples = args.samples
    bpy.ops.object.bake(type="EMIT")
    ao_arr = image_to_numpy(ao_img)
    oidn_used = {}
    if args.denoise:
        ao_arr, oidn_used["ao"] = oidn_denoise_scalar(scene, ao_arr, size, out_dir, "ao")
    timings["ao_s"] = round(time.perf_counter() - t0, 2)
    print(f"[bake_pkt] Baked AO (R) in {timings['ao_s']}s (oidn={oidn_used.get('ao', False)})")

    # 3. Mask G: Edges = clamp((1 - dot(Bevel.Normal, Geometry.Normal)) * edge_gain, 0, 1)
    t0 = time.perf_counter()
    edge_img = new_bake_image("_bake_edge", size, float_buffer=True, alpha=True)

    def build_edge_nodes(nt, out):
        geom = nt.nodes.new("ShaderNodeNewGeometry")
        bevel = nt.nodes.new("ShaderNodeBevel")
        bevel.samples = args.bevel_subsamples
        bevel.inputs["Radius"].default_value = args.bevel_radius

        dot = nt.nodes.new("ShaderNodeVectorMath")
        dot.operation = "DOT_PRODUCT"
        nt.links.new(bevel.outputs["Normal"], dot.inputs[0])
        nt.links.new(geom.outputs["Normal"], dot.inputs[1])

        sub = nt.nodes.new("ShaderNodeMath")
        sub.operation = "SUBTRACT"
        sub.use_clamp = True
        sub.inputs[0].default_value = 1.0
        nt.links.new(dot.outputs["Value"], sub.inputs[1])

        mul = nt.nodes.new("ShaderNodeMath")
        mul.operation = "MULTIPLY"
        mul.use_clamp = True
        mul.inputs[1].default_value = args.edge_gain
        nt.links.new(sub.outputs["Value"], mul.inputs[0])

        emit = nt.nodes.new("ShaderNodeEmission")
        nt.links.new(mul.outputs["Value"], emit.inputs["Color"])
        nt.links.new(emit.outputs["Emission"], out.inputs["Surface"])

    mat_edge = make_bake_material("_bake_mat_edge", build_edge_nodes, edge_img)
    assign_uniform_material(reps, mat_edge)
    select_representatives(reps)
    scene.cycles.samples = args.samples
    bpy.ops.object.bake(type="EMIT")
    edge_arr = image_to_numpy(edge_img)
    timings["edges_s"] = round(time.perf_counter() - t0, 2)
    print(f"[bake_pkt] Baked Edges (G) in {timings['edges_s']}s")

    # 4. Mask B: Cavity = AO Only Local
    t0 = time.perf_counter()
    cav_img = new_bake_image("_bake_cavity", size, float_buffer=True, alpha=True)

    def build_cav_nodes(nt, out):
        ao = nt.nodes.new("ShaderNodeAmbientOcclusion")
        ao.samples = args.ao_subsamples
        ao.only_local = True
        ao.inputs["Distance"].default_value = args.cavity_distance
        emit = nt.nodes.new("ShaderNodeEmission")
        nt.links.new(ao.outputs["AO"], emit.inputs["Color"])
        nt.links.new(emit.outputs["Emission"], out.inputs["Surface"])

    mat_cav = make_bake_material("_bake_mat_cavity", build_cav_nodes, cav_img)
    assign_uniform_material(reps, mat_cav)
    select_representatives(reps)
    scene.cycles.samples = args.samples
    bpy.ops.object.bake(type="EMIT")
    cav_arr = image_to_numpy(cav_img)
    if args.denoise:
        cav_arr, oidn_used["cavity"] = oidn_denoise_scalar(scene, cav_arr, size, out_dir, "cavity")
    timings["cavity_s"] = round(time.perf_counter() - t0, 2)
    print(f"[bake_pkt] Baked Cavity (B) in {timings['cavity_s']}s (oidn={oidn_used.get('cavity', False)})")

    # 5. Mask A: Zone ID per original material slot (1 sample, crisp & exact)
    t0 = time.perf_counter()
    zone_img = new_bake_image("_bake_zone", size, float_buffer=True, alpha=True)
    zone_mats_cache = {}

    def get_zone_mat(zone_byte):
        if zone_byte not in zone_mats_cache:
            val = float(zone_byte) / 255.0

            def build_zone(nt, out):
                emit = nt.nodes.new("ShaderNodeEmission")
                emit.inputs["Color"].default_value = (val, val, val, 1.0)
                nt.links.new(emit.outputs["Emission"], out.inputs["Surface"])

            zone_mats_cache[zone_byte] = make_bake_material(f"_bake_mat_zone_{zone_byte}", build_zone, zone_img)
        return zone_mats_cache[zone_byte]

    for obj in reps:
        mesh = obj.data
        orig_mats = saved_mats.get(mesh, [])
        obj_zone_override = obj.get("zone_id")
        mesh.materials.clear()
        if not orig_mats:
            zb = int(obj_zone_override) if obj_zone_override is not None else DEFAULT_ZONE_ID
            zb = max(32, min(255, zb))
            mesh.materials.append(get_zone_mat(zb))
        else:
            for orig_m in orig_mats:
                if obj_zone_override is not None:
                    zb = int(obj_zone_override)
                else:
                    mname = orig_m.name if orig_m else ""
                    zb = ZONE_ID_BY_MATERIAL.get(mname, DEFAULT_ZONE_ID)
                zb = max(32, min(255, zb))
                mesh.materials.append(get_zone_mat(zb))

    select_representatives(reps)
    scene.cycles.samples = 1
    prev_margin_type = scene.render.bake.margin_type
    scene.render.bake.margin_type = "EXTEND"
    bpy.ops.object.bake(type="EMIT")
    scene.render.bake.margin_type = prev_margin_type
    zone_arr = image_to_numpy(zone_img)
    timings["zone_s"] = round(time.perf_counter() - t0, 2)
    print(f"[bake_pkt] Baked Zone ID (A) in {timings['zone_s']}s")

    # Pack Mask RGBA
    mask_rgba = np.empty((size, size, 4), dtype=np.float32)
    mask_rgba[:, :, 0] = ao_arr[:, :, 0]
    mask_rgba[:, :, 1] = edge_arr[:, :, 0]
    mask_rgba[:, :, 2] = cav_arr[:, :, 0]
    mask_rgba[:, :, 3] = zone_arr[:, :, 0]

    outside_m = ao_arr[:, :, 3] < 0.5
    mask_rgba[outside_m, 0] = 1.0  # open AO
    mask_rgba[outside_m, 1] = 0.0  # no edge
    mask_rgba[outside_m, 2] = 1.0  # open cavity
    mask_rgba[outside_m, 3] = 1.0  # opaque alpha (prevents WebP RGB zeroing)

    mask_png = os.path.join(out_dir, "mask.png")
    save_numpy_png(mask_rgba, mask_png, color_mode="RGBA")

    if args.debug_channels:
        for cname, ch in [("ao", 0), ("edges", 1), ("cavity", 2), ("zone", 3)]:
            dbg = np.ones((size, size, 4), dtype=np.float32)
            dbg[:, :, 0] = mask_rgba[:, :, ch]
            dbg[:, :, 1] = mask_rgba[:, :, ch]
            dbg[:, :, 2] = mask_rgba[:, :, ch]
            save_numpy_png(dbg, os.path.join(out_dir, f"debug_{cname}.png"), color_mode="RGB")

    # Restore original materials cleanly
    restore_original_materials(saved_mats)

    return {
        "normal_png": normal_png,
        "mask_png": mask_png,
        "timings": timings,
        "oidn_used": oidn_used,
        "channels": {
            "R": "AO (0=occluded, 1=open)",
            "G": f"Edges clamp((1 - dot(Bevel({args.bevel_radius}m), N)) * {args.edge_gain}, 0, 1)",
            "B": f"Cavity AO Only Local (distance={args.cavity_distance}m, 0=crevice, 1=open)",
            "A": "Zone ID by material slot (32..255, never 0)",
        },
        "zone_id_table": ZONE_ID_BY_MATERIAL,
    }


def main():
    t_total = time.perf_counter()
    args = parse_args()

    if args.input:
        in_path = os.path.abspath(args.input)
        if not os.path.exists(in_path):
            raise FileNotFoundError(f"Input .blend not found: {in_path}")
        bpy.ops.wm.open_mainfile(filepath=in_path)

    scene = bpy.context.scene
    mesh_objs = collect_mesh_objects()
    if not mesh_objs:
        raise RuntimeError("No visible MESH objects with polygons found in the scene.")

    isolated_heroes = isolate_hero_meshes(mesh_objs)
    reps, by_mesh = pick_unique_mesh_representatives(mesh_objs)
    ensure_uv_layers(reps)

    print(
        f"[bake_pkt] Mesh objects: {len(mesh_objs)}, unique meshes: {len(reps)}, "
        f"isolated heroes: {isolated_heroes}"
    )

    t_uv = time.perf_counter()
    uv0_stats = build_uv0_atlas(reps, args.size, args.margin_px)
    build_uv1_cubic_meters(reps)
    uv_time = round(time.perf_counter() - t_uv, 2)
    print(
        f"[bake_pkt] Built UV0 (bounds {uv0_stats['uv0_min']}..{uv0_stats['uv0_max']}) "
        f"& UV1 (1 UV = 1 m) in {uv_time}s"
    )

    # Export clean UV GLB BEFORE baking so no temporary bake shaders ever touch the GLB
    t_exp = time.perf_counter()
    export_uv_glb(args.out_glb)
    exp_time = round(time.perf_counter() - t_exp, 2)
    print(f"[bake_pkt] Exported {args.out_glb} in {exp_time}s")

    bake_info = None
    if not args.skip_bake:
        saved_mats = save_original_materials(reps)
        bake_info = run_bakes(scene, reps, saved_mats, args)

    os.makedirs(os.path.abspath(args.out_dir), exist_ok=True)
    report = {
        "blend_file": bpy.data.filepath,
        "out_glb": os.path.abspath(args.out_glb),
        "size": args.size,
        "samples": args.samples,
        "mesh_objects": len(mesh_objs),
        "unique_meshes": len(reps),
        "shared_mesh_groups": {
            m.name: len(users) for m, users in by_mesh.items() if len(users) > 1
        },
        "isolated_heroes": isolated_heroes,
        "uv0": uv0_stats,
        "uv_time_s": uv_time,
        "export_time_s": exp_time,
        "bake": bake_info,
        "total_time_s": round(time.perf_counter() - t_total, 2),
    }
    report_path = os.path.join(os.path.abspath(args.out_dir), "bake_report.json")
    with open(report_path, "w", encoding="utf-8") as f:
        json.dump(report, f, indent=2, ensure_ascii=False)

    print(f"[bake_pkt] Done in {report['total_time_s']}s. Report: {report_path}")


if __name__ == "__main__":
    main()
