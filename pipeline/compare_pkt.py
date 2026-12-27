"""Сверка облика ПКТ с фото (ПРОМТ §7 «Сверка облика», §8 конвейер «сверка силуэта с фото»).

Независимая проверка: геометрию не меняет, сборку и запекание не запускает.
Фото и все производные кадры остаются в refs/pkt/compare/ (refs/ вне git).

Два шага:
  1) Blender 4.5 (фон): выгрузка треугольников модели в мировых координатах
     blender -b pipeline/pkt.blend -t 4 --python pipeline/compare_pkt.py -- dump
     -> refs/pkt/compare/tris.npz  (gun = ствольная коробка и всё, что на ней; mount = установка, лента, короб)
  2) Python 3.12 + PIL + numpy/scipy: подбор камеры по опорным точкам фото,
     растеризация модели, наложение 50 % на фото, контурное сравнение.
     py -3.12 pipeline/compare_pkt.py fit
     -> refs/pkt/compare/{0,3,5}_overlay.png, _contour.png, sheet.png, report.json

Оси модели (Blender): Z вверх, перед (дуло) -Y, +X — левый борт оружия.
"""
import json
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
OUT = os.path.join(ROOT, "refs", "pkt", "compare")
REFS = os.path.join(ROOT, "refs", "pkt")


# --------------------------------------------------------------------------- Blender
def dump():
    import bpy
    import numpy as np

    dg = bpy.context.evaluated_depsgraph_get()
    rec = bpy.data.objects["pkt__receiver"]

    def on_gun(o):
        while o is not None:
            if o == rec:
                return True
            o = o.parent
        return False

    groups = {"gun": [], "mount": []}
    for inst in dg.object_instances:
        o = inst.object
        if o.type != "MESH":
            continue
        par = inst.parent.original if inst.is_instance and inst.parent else o.original
        key = "gun" if on_gun(par) or on_gun(o.original) else "mount"
        me = o.data if inst.is_instance else o.to_mesh()
        me.calc_loop_triangles()
        n = len(me.loop_triangles)
        if n == 0:
            continue
        co = np.empty(len(me.vertices) * 3, dtype=np.float32)
        me.vertices.foreach_get("co", co)
        co = co.reshape(-1, 3)
        idx = np.empty(n * 3, dtype=np.int32)
        me.loop_triangles.foreach_get("vertices", idx)
        M = np.array(inst.matrix_world, dtype=np.float64)
        w = co @ M[:3, :3].T + M[:3, 3]
        groups[key].append(w[idx.reshape(-1, 3)].astype(np.float32))
        if not inst.is_instance:
            o.to_mesh_clear()

    pts = {}
    for name in ("pkt__muzzle_1",):
        pts[name] = list(bpy.data.objects[name].matrix_world.translation)
    os.makedirs(OUT, exist_ok=True)
    np.savez_compressed(os.path.join(OUT, "tris.npz"),
                        gun=np.concatenate(groups["gun"]), mount=np.concatenate(groups["mount"]))
    with open(os.path.join(OUT, "points.json"), "w", encoding="utf-8") as f:
        json.dump(pts, f, indent=1)
    print("DUMP gun", sum(len(g) for g in groups["gun"]), "mount", sum(len(g) for g in groups["mount"]))


# --------------------------------------------------------------------------- Python
def look_rot(az, el, roll):
    """Камера смотрит на модель с азимута az (от -Y к +X, град), возвышения el, крен roll.
    Возвращает R (мир -> камера), ось камеры: x вправо, y вниз, z вперёд."""
    import numpy as np
    a, e, r = map(math.radians, (az, el, roll))
    # направление ОТ цели К камере
    d = np.array([math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)])
    fwd = -d
    up = np.array([0.0, 0.0, 1.0])
    right = np.cross(fwd, up)
    right /= np.linalg.norm(right)
    down = np.cross(fwd, right)
    R = np.stack([right, down, fwd])
    cr, sr = math.cos(r), math.sin(r)
    Rz = np.array([[cr, -sr, 0], [sr, cr, 0], [0, 0, 1]])
    return Rz @ R


def project(P, p, W, H, fov):
    """p = (az, el, roll, dist, cx, cy, s) ; цель — центр оружия; fov по ширине кадра."""
    import numpy as np
    az, el, roll, dist, cx, cy = p
    R = look_rot(az, el, roll)
    C = np.array([0.0, -0.18, 0.93])           # середина ПКТ (дуло -0.728 .. затыльник 0.37)
    a = math.radians(az); e = math.radians(el)
    eye = C + dist * np.array([math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)])
    Q = (P - eye) @ R.T
    f = (W / 2) / math.tan(math.radians(fov) / 2)
    z = np.maximum(Q[..., 2], 1e-4)
    return np.stack([cx + f * Q[..., 0] / z, cy + f * Q[..., 1] / z], -1), Q[..., 2]


def raster(tris, p, W, H, fov, shade=True):
    """Растеризация: маска (L) и затенённый вид (RGB), алгоритм художника."""
    import numpy as np
    from PIL import Image, ImageDraw
    uv, z = project(tris.reshape(-1, 3), p, W, H, fov)
    uv = uv.reshape(-1, 3, 2); z = z.reshape(-1, 3).mean(1)
    n = np.cross(tris[:, 1] - tris[:, 0], tris[:, 2] - tris[:, 0])
    nl = np.linalg.norm(n, axis=1) + 1e-12
    n = n / nl[:, None]
    L = np.array([0.4, -0.5, 0.75]); L /= np.linalg.norm(L)
    lam = np.abs(n @ L)
    order = np.argsort(-z)
    mask = Image.new("L", (W, H), 0)
    img = Image.new("RGB", (W, H), (0, 0, 0))
    dm, di = ImageDraw.Draw(mask), ImageDraw.Draw(img)
    ok = (uv.min((1, 2)) > -4 * W) & (uv.max((1, 2)) < 5 * W)
    for i in order:
        if not ok[i]:
            continue
        pts = [tuple(v) for v in uv[i]]
        dm.polygon(pts, fill=255)
        if shade:
            c = int(40 + 200 * lam[i])
            di.polygon(pts, fill=(c, c, c))
    return mask, img


# Опорные точки (модель, Blender, м) — узнаваемые на фото места ПКТ
MODEL_KP = {
    "muzzle":      (0.0, -0.728, 0.930),   # дульный срез пламегасителя
    "rear_top":    (0.0, 0.370, 0.964),    # затыльник блока электроспуска, верх
    "rear_bot":    (0.0, 0.370, 0.855),    # затыльник, низ
    "cover_front": (0.0, -0.087, 1.000),   # передний верхний угол крышки коробки
    "gas_front":   None,                   # заполняется из геометрии при необходимости
}


def fit():
    import numpy as np
    from PIL import Image, ImageChops, ImageDraw, ImageFilter
    from scipy.optimize import least_squares

    cfg = json.load(open(os.path.join(OUT, "views.json"), encoding="utf-8"))
    D = np.load(os.path.join(OUT, "tris.npz"))
    gun, mount = D["gun"].astype(np.float64), D["mount"].astype(np.float64)
    report = {}
    tiles = []
    for v in cfg["views"]:
        ph = Image.open(os.path.join(REFS, v["photo"])).convert("RGB")
        W, H = ph.size
        MK = cfg["model_kp"]
        names = [k for k in v["kp"] if k in MK]
        P3 = np.array([MK[k] for k in names])
        P2 = np.array([v["kp"][k] for k in names], dtype=float)
        p0 = np.array(v["init"], dtype=float)
        fov = v["fov"]

        # опорные точки почти на одной линии (ось оружия) -> азимут и возвышение
        # слабо определены; держим их у оценки «на глаз» мягким априорным членом
        wpr = v.get("prior_px_per_deg", 1.5) * W / 1000.0

        def res(p):
            uv, _ = project(P3, p, W, H, fov)
            return np.concatenate([(uv - P2).ravel(), [wpr * (p[0] - p0[0]), wpr * (p[1] - p0[1])]])
        lo = [p0[0] - 40, p0[1] - 30, -25, 0.4, -W, -H]
        hi = [p0[0] + 40, p0[1] + 30, 25, 30, 2 * W, 2 * H]
        sol = least_squares(res, p0, bounds=(lo, hi))
        p = sol.x
        r = res(p)[:-2].reshape(-1, 2)
        err = np.linalg.norm(r, axis=1)
        uvm, _ = project(np.array([[0, -0.728, 0.93], [0, 0.37, 0.93]]), p, W, H, fov)
        gun_px = float(np.linalg.norm(uvm[0] - uvm[1]))

        mg, ig = raster(gun, p, W, H, fov)
        layers = [(mg, ig)]
        if v.get("with_mount"):
            mm, im = raster(np.concatenate([gun, mount]), p, W, H, fov)
            layers = [(mm, im)]
        mask, shaded = layers[0]

        # 1) наложение 50 %: рендер модели поверх фото с прозрачностью 0,5 только там, где модель
        tint = Image.new("RGB", (W, H), (62, 230, 200))
        model_rgb = Image.blend(shaded, tint, 0.35)
        half = Image.blend(ph, model_rgb, 0.5)
        over = Image.composite(half, ph, mask)
        # 2) контур силуэта модели поверх фото
        edge = mask.filter(ImageFilter.FIND_EDGES).point(lambda x: 255 if x > 60 else 0)
        edge = edge.filter(ImageFilter.MaxFilter(3 if W < 1200 else 5))
        cont = ph.copy()
        cont.paste((62, 230, 200), mask=edge)
        dr = ImageDraw.Draw(cont)
        uvk, _ = project(P3, p, W, H, fov)
        rr = max(3, W // 220)
        for (x, y), (a, b) in zip(P2, uvk):
            dr.ellipse([x - rr, y - rr, x + rr, y + rr], outline=(255, 122, 26), width=2)
            dr.line([x, y, a, b], fill=(255, 122, 26), width=1)
            dr.ellipse([a - 2, b - 2, a + 2, b + 2], fill=(62, 230, 200))
        chk = {}
        for k, xy in v.get("check", {}).items():
            (a, b), = project(np.array([MK[k]]), p, W, H, fov)[0]
            dx = float(np.hypot(a - xy[0], b - xy[1]))
            chk[k] = {"px": round(dx, 1), "rel_gun_len": round(dx / gun_px, 3),
                      "m_along_gun": round(dx / gun_px * 1.098, 3)}
            dr.rectangle([xy[0] - rr, xy[1] - rr, xy[0] + rr, xy[1] + rr], outline=(230, 193, 74), width=2)
            dr.line([xy[0], xy[1], a, b], fill=(230, 193, 74), width=2)
        base = v["photo"].split(".")[0]
        over.save(os.path.join(OUT, f"{base}_overlay50.png"))
        cont.save(os.path.join(OUT, f"{base}_contour.png"))
        Image.blend(ph, Image.merge("RGB", [mask] * 3), 0.5).save(os.path.join(OUT, f"{base}_mask50.png"))
        report[v["photo"]] = {
            "view": v["note"], "fov_deg": fov,
            "camera": dict(zip(["az", "el", "roll", "dist_m", "cx", "cy"], [round(float(x), 3) for x in p])),
            "kp_err_px": {k: round(float(e), 1) for k, e in zip(names, err)},
            "kp_err_rel_to_gun_len": {k: round(float(e) / gun_px, 4) for k, e in zip(names, err)},
            "gun_len_px": round(gun_px, 1),
            "check_points_not_fitted": chk,
        }
        tiles.append(over)
    # лист: все три наложения по вертикали, ширина 1200
    tw = 1200
    ts = [t.resize((tw, int(t.height * tw / t.width))) for t in tiles]
    sheet = Image.new("RGB", (tw, sum(t.height for t in ts)), (18, 20, 23))
    y = 0
    for t in ts:
        sheet.paste(t, (0, y)); y += t.height
    sheet.save(os.path.join(OUT, "sheet_overlay50.png"))
    with open(os.path.join(OUT, "report.json"), "w", encoding="utf-8") as f:
        json.dump(report, f, ensure_ascii=False, indent=1)
    print(json.dumps(report, ensure_ascii=False, indent=1))


def side(view="side"):
    """Быстрый ортографический вид модели для выбора опорных точек."""
    import numpy as np
    from PIL import Image, ImageDraw
    D = np.load(os.path.join(OUT, "tris.npz"))
    for key in ("gun", "mount"):
        T = D[key].astype(np.float64)
        s = 1000
        W, H = 1300, 500 if view == "side" else 500
        if view == "side":
            u, w = T[..., 1], T[..., 2]
            uv = np.stack([(u + 0.8) * s, (1.1 - w) * s], -1)
        else:
            u, w = T[..., 1], T[..., 0]
            uv = np.stack([(u + 0.8) * s, (0.3 - w) * s], -1)
        img = Image.new("L", (W, H), 0)
        d = ImageDraw.Draw(img)
        for t in uv:
            d.polygon([tuple(x) for x in t], fill=255 if key == "gun" else 120)
        for k in range(-8, 5):
            d.line([((k / 10) + 0.8) * s, 0, ((k / 10) + 0.8) * s, 12], fill=200)
        img.save(os.path.join(OUT, f"_model_{view}_{key}.png"))


if __name__ == "__main__":
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
    cmd = argv[0] if argv else "fit"
    if cmd == "dump":
        dump()
    elif cmd == "side":
        side(argv[1] if len(argv) > 1 else "side")
    else:
        fit()
