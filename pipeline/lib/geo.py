"""Общая bmesh-геометрия конвейера robo7: примитивы с фасками, токарный профиль,
протяжка трубки, призма, слияние. Blender: Z вверх, метры. Примитивы строятся
вдоль +Z и ставятся матрицей place()."""
import math
import bmesh
from mathutils import Matrix, Vector

MATS = ["M_paint", "M_steel_dark", "M_steel_bare", "M_alu", "M_rubber",
        "M_plastic", "M_optics", "M_emissive", "M_decal"]
M = {n: i for i, n in enumerate(MATS)}


def place(loc=(0, 0, 0), axis=(0, 0, 1), spin=0.0):
    """Матрица: +Z примитива -> axis, сдвиг в loc, поворот вокруг оси на spin."""
    q = Vector((0, 0, 1)).rotation_difference(Vector(axis).normalized())
    return Matrix.Translation(Vector(loc)) @ q.to_matrix().to_4x4() @ Matrix.Rotation(spin, 4, 'Z')


def _finish(bm, mat):
    for f in bm.faces:
        f.material_index = M[mat] if isinstance(mat, str) else mat
        f.smooth = True
    return bm


def bevel_sharp(bm, offset, segs=2, angle=50.0):
    if offset <= 0:
        return bm
    lim = math.cos(math.radians(angle))
    edges = [e for e in bm.edges if len(e.link_faces) == 2 and
             e.link_faces[0].normal.dot(e.link_faces[1].normal) < lim]
    if edges:
        bmesh.ops.bevel(bm, geom=edges, offset=offset, offset_type='OFFSET',
                        segments=segs, profile=0.5, affect='EDGES', clamp_overlap=True)
    return bm


def box(size, mat="M_paint", bevel=0.002, segs=2):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co = Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2]))
    bm.normal_update()
    bevel_sharp(bm, bevel, segs)
    return _finish(bm, mat)


def box_mm(x0, x1, y0, y1, z0, z1, mat="M_paint", bevel=0.002, segs=2):
    """Коробка по пределам (мир). Возвращает (bm, matrix)."""
    b = box((x1 - x0, y1 - y0, z1 - z0), mat, bevel, segs)
    return b, Matrix.Translation(((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2))


def cyl(r, depth, segs=16, mat="M_steel_dark", bevel=0.0, bsegs=2, r2=None):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs,
                          radius1=r, radius2=r if r2 is None else r2, depth=depth)
    bm.normal_update()
    bevel_sharp(bm, bevel, bsegs, angle=40.0)
    return _finish(bm, mat)


def lathe(profile, segs=16, mat="M_steel_dark", closed=False, mats=None):
    """profile: [(r, z)], ось Z. Точки r=0 -> полюс. closed=True -> профиль-петля (кольцо).
    mats: список индексов материала на каждый отрезок профиля (необязательно)."""
    bm = bmesh.new()
    rings = []
    for r, z in profile:
        if r < 1e-7:
            rings.append([bm.verts.new((0, 0, z))])
        else:
            rings.append([bm.verts.new((r * math.cos(2 * math.pi * i / segs),
                                        r * math.sin(2 * math.pi * i / segs), z))
                          for i in range(segs)])
    n = len(rings)
    pairs = [(k, k + 1) for k in range(n - 1)] + ([(n - 1, 0)] if closed else [])
    for si, (a, b) in enumerate(pairs):
        A, B = rings[a], rings[b]
        fs = []
        for i in range(segs):
            j = (i + 1) % segs
            if len(A) == 1 and len(B) == 1:
                continue
            if len(A) == 1:
                fs.append(bm.faces.new((A[0], B[j], B[i])))
            elif len(B) == 1:
                fs.append(bm.faces.new((A[i], A[j], B[0])))
            else:
                fs.append(bm.faces.new((A[i], A[j], B[j], B[i])))
        m = (mats[si] if mats else mat)
        for f in fs:
            f.material_index = M[m] if isinstance(m, str) else m
            f.smooth = True
    bm.normal_update()
    # профиль задан против часовой -> нормали наружу; проверка по объёму
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return bm


def prism(poly, thick, mat="M_paint", bevel=0.0):
    """Плоский многоугольник poly [(u,v)] в плоскости XY, выдавлен по Z на thick (0..thick)."""
    bm = bmesh.new()
    lo = [bm.verts.new((u, v, 0)) for u, v in poly]
    hi = [bm.verts.new((u, v, thick)) for u, v in poly]
    bm.faces.new(lo[::-1])
    bm.faces.new(hi)
    k = len(poly)
    for i in range(k):
        j = (i + 1) % k
        bm.faces.new((lo[i], lo[j], hi[j], hi[i]))
    bm.normal_update()
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bevel_sharp(bm, bevel, 1, angle=40.0)
    _finish(bm, mat)
    for f in bm.faces:
        f.smooth = False
    return bm


def tube(points, radius, sides=8, mat="M_rubber", closed=False, cap=True):
    """Протяжка круга вдоль ломаной points (мировые координаты) с параллельным переносом рамки."""
    P = [Vector(p) for p in points]
    n = len(P)
    T = []
    for i in range(n):
        if closed:
            t = P[(i + 1) % n] - P[i - 1]
        else:
            t = (P[min(i + 1, n - 1)] - P[max(i - 1, 0)])
        T.append(t.normalized())
    up = Vector((0, 0, 1)) if abs(T[0].z) < 0.9 else Vector((1, 0, 0))
    N = (up - T[0] * up.dot(T[0])).normalized()
    bm = bmesh.new()
    rings = []
    for i in range(n):
        if i > 0:
            q = T[i - 1].rotation_difference(T[i])
            N = (q @ N)
            N = (N - T[i] * N.dot(T[i])).normalized()
        B = T[i].cross(N)
        rings.append([bm.verts.new(P[i] + radius * (math.cos(a) * N + math.sin(a) * B))
                      for a in [2 * math.pi * s / sides for s in range(sides)]])
    rng = range(n if closed else n - 1)
    for i in rng:
        A, Bq = rings[i], rings[(i + 1) % n]
        for s in range(sides):
            t = (s + 1) % sides
            bm.faces.new((A[s], A[t], Bq[t], Bq[s]))
    if cap and not closed:
        bm.faces.new(rings[0][::-1])
        bm.faces.new(rings[-1])
    bm.normal_update()
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return _finish(bm, mat)


def add(dst, src, matrix=None):
    """Скопировать геометрию src в dst (с материалами и сглаживанием), src освобождается."""
    if matrix is not None:
        src.transform(matrix)
    vm = {}
    for v in src.verts:
        vm[v] = dst.verts.new(v.co)
    for f in src.faces:
        nf = dst.faces.new([vm[v] for v in f.verts])
        nf.material_index = f.material_index
        nf.smooth = f.smooth
    src.free()
    return dst


def circle_pts(c, r, n, plane="XZ", a0=0.0, a1=2 * math.pi, endpoint=False):
    out = []
    cnt = n + (1 if endpoint else 0)
    for i in range(cnt):
        a = a0 + (a1 - a0) * i / n
        ca, sa = math.cos(a) * r, math.sin(a) * r
        if plane == "XZ":
            out.append((c[0] + ca, c[1], c[2] + sa))
        elif plane == "YZ":
            out.append((c[0], c[1] + ca, c[2] + sa))
        else:
            out.append((c[0] + ca, c[1] + sa, c[2]))
    return out


def bezier(p0, p1, p2, p3, steps=64):
    P = [Vector(p) for p in (p0, p1, p2, p3)]
    out = []
    for i in range(steps + 1):
        t = i / steps
        u = 1 - t
        out.append(P[0] * u ** 3 + P[1] * 3 * u * u * t + P[2] * 3 * u * t * t + P[3] * t ** 3)
    return out


def resample(pts, step):
    """Равномерные точки (и касательные) вдоль ломаной с шагом step."""
    out = []
    acc = 0.0
    nxt = 0.0
    for i in range(len(pts) - 1):
        a, b = pts[i], pts[i + 1]
        seg = (b - a).length
        while nxt <= acc + seg + 1e-9:
            t = (nxt - acc) / seg if seg > 0 else 0
            out.append((a.lerp(b, t), (b - a).normalized()))
            nxt += step
        acc += seg
    return out
