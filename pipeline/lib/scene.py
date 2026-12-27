"""Сцена: материалы-слоты, объекты с пивотами, extras, экспорт .blend + .raw.glb, отчёт."""
import math
import bpy
import bmesh
from mathutils import Vector
from . import geo

_PREVIEW = {  # только для просмотра в Blender; на сайте слоты подменяются
    "M_paint": ((0.23, 0.25, 0.17, 1), 0.0, 0.6),
    "M_steel_dark": ((0.035, 0.037, 0.04, 1), 0.85, 0.42),
    "M_steel_bare": ((0.55, 0.55, 0.53, 1), 1.0, 0.3),
    "M_alu": ((0.7, 0.7, 0.72, 1), 1.0, 0.35),
    "M_rubber": ((0.02, 0.02, 0.02, 1), 0.0, 0.85),
    "M_plastic": ((0.06, 0.06, 0.06, 1), 0.0, 0.5),
    "M_optics": ((0.01, 0.01, 0.02, 1), 0.0, 0.05),
    "M_emissive": ((1, 1, 1, 1), 0.0, 0.5),
    "M_decal": ((0.8, 0.8, 0.75, 1), 0.0, 0.7),
}


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.unit_settings.system = 'METRIC'
    s.unit_settings.scale_length = 1.0
    mats = {}
    for n in geo.MATS:
        m = bpy.data.materials.new(n)
        m.use_nodes = True
        p = m.node_tree.nodes.get("Principled BSDF")
        c, met, rough = _PREVIEW[n]
        p.inputs["Base Color"].default_value = c
        p.inputs["Metallic"].default_value = met
        p.inputs["Roughness"].default_value = rough
        mats[n] = m
    return mats


class Builder:
    def __init__(self, mats, code):
        self.mats = mats
        self.code = code
        self.world = {}          # имя -> мировая позиция пивота (поворот у всех узлов нулевой в покое)
        self.objs = {}
        self.shared = {}

    def _mesh_from_bm(self, name, bm):
        me = bpy.data.meshes.new(name)
        used = sorted({f.material_index for f in bm.faces})
        remap = {u: i for i, u in enumerate(used)}
        for f in bm.faces:
            f.material_index = remap[f.material_index]
        bm.normal_update()
        bm.to_mesh(me)
        bm.free()
        for u in used:
            me.materials.append(self.mats[geo.MATS[u]])
        for p in me.polygons:
            p.use_smooth = True
        me.set_sharp_from_angle(angle=math.radians(35))
        me.validate()
        return me

    def empty(self, name, pos, parent=None, extras=None, rot=(0, 0, 0), size=0.03):
        o = bpy.data.objects.new(name, None)
        o.empty_display_size = size
        bpy.context.scene.collection.objects.link(o)
        self._attach(o, name, pos, parent)
        o.rotation_euler = rot
        if extras:
            self._extras(o, extras)
        return o

    def part(self, name, bm, pivot, parent=None, extras=None):
        """bm в мировых координатах; объект получает начало в pivot."""
        bm.transform(__import__("mathutils").Matrix.Translation(-Vector(pivot)))
        me = self._mesh_from_bm(name, bm)
        o = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(o)
        self._attach(o, name, pivot, parent)
        if extras:
            self._extras(o, extras)
        return o

    def shared_mesh(self, key, bm_fn):
        if key not in self.shared:
            self.shared[key] = self._mesh_from_bm(key, bm_fn())
        return self.shared[key]

    def instance(self, name, key, pos, normal, parent, extras=None, spin=0.0, bm_fn=None):
        me = self.shared_mesh(key, bm_fn)
        o = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(o)
        self._attach(o, name, pos, parent)
        q = Vector((0, 0, 1)).rotation_difference(Vector(normal).normalized())
        from mathutils import Matrix
        rm = q.to_matrix().to_4x4() @ Matrix.Rotation(spin, 4, 'Z')
        o.rotation_euler = rm.to_euler()
        if extras:
            self._extras(o, extras)
        return o

    def instance_m(self, name, key, pos, rotmat, parent, extras=None, bm_fn=None):
        me = self.shared_mesh(key, bm_fn)
        o = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(o)
        self._attach(o, name, pos, parent)
        o.rotation_euler = rotmat.to_euler()
        if extras:
            self._extras(o, extras)
        return o

    def _attach(self, o, name, pos, parent):
        pos = Vector(pos)
        self.world[name] = pos.copy()
        if parent is not None:
            o.parent = parent
            o.location = pos - self.world[parent.name]
        else:
            o.location = pos
        self.objs[name] = o

    @staticmethod
    def _extras(o, ex):
        for k, v in ex.items():
            o[k] = v


def tri_count(objs):
    total = 0
    per = {}
    for o in objs:
        if o.type != 'MESH':
            continue
        me = o.data
        me.calc_loop_triangles()
        n = len(me.loop_triangles)
        total += n
        per[o.name] = n
    return total, per


def world_bbox(objs):
    lo = Vector((1e9, 1e9, 1e9))
    hi = Vector((-1e9, -1e9, -1e9))
    for o in objs:
        if o.type != 'MESH':
            continue
        mw = o.matrix_world
        for v in o.data.vertices:
            w = mw @ v.co
            lo = Vector((min(lo.x, w.x), min(lo.y, w.y), min(lo.z, w.z)))
            hi = Vector((max(hi.x, w.x), max(hi.y, w.y), max(hi.z, w.z)))
    return lo, hi


def export(blend_path, glb_path):
    bpy.context.view_layer.update()
    bpy.ops.wm.save_as_mainfile(filepath=blend_path, compress=True)
    bpy.ops.export_scene.gltf(
        filepath=glb_path, export_format='GLB', use_selection=False,
        export_yup=True, export_apply=True, export_extras=True,
        export_texcoords=False, export_normals=True, export_materials='EXPORT',
        export_cameras=False, export_lights=False, export_animations=False)
