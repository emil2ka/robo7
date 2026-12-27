"""ПКТ 7,62 мм на учебной установке (тумба + вилка + люлька), внешняя реконструкция для витрины.
Только внешний облик: без внутренних механизмов и без процедур разборки.

Запуск (из robo7):
  & 'C:/Program Files/Blender Foundation/Blender 4.5/blender.exe' -b -t 6 -P pipeline/build_pkt.py

Оси Blender: Z вверх, перед -Y, земля Z=0, метры. Экспорт glTF +Y вверх (перед -> +Z).
Выход: pipeline/pkt.blend, pipeline/pkt.raw.glb (без UV и текстур: их делает следующий шаг).
"""
import json
import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from lib import geo, parts, scene  # noqa: E402

C = "pkt"
SRC_GUN = "ТТХ ПКТ [доп.]: 1098 мм, ствол 722 мм; облик по открытым фото ПКТ/ПКТМ"
SRC_MOUNT = "условная учебная установка (тумба, вилка, люлька) по облику бронетанковых люлек; не заводской чертёж"
KZ_NOTE = "перевод деталей требует проверки учителем"

# ---------- главные размеры (до финального сдвига по Y на -0.10) ----------
ZB = 0.93            # ось канала ствола
YR = 0.47            # задний торец блока электроспуска
L = 1.098            # внешняя длина ПКТ
YM = YR - L          # дульный срез пламегасителя (-0.628)
YT = 0.10            # ось цапф и ось тумбы (после сдвига -> Y=0)
ZYAW = 0.72          # плоскость погона тумбы
SHIFT_Y = -0.10


def X(ru, kz, en, system, explode, order, heat, source, accuracy="reconstruction", **kw):
    d = {"part": {"ru": ru, "kz": kz, "en": en}, "system": system,
         "explode": list(explode), "explode_order": order, "heat": heat,
         "source": source, "accuracy": accuracy, "kz_note": KZ_NOTE}
    d.update(kw)
    return d


def EX_BOLT(src):
    return X("Болт", "Болт", "Bolt", "actuator", (0, 0, 0), 0, 0.2, src, "conventional")


def EX_RIVET():
    return X("Заклёпка", "Тойтарма", "Rivet", "actuator", (0, 0, 0), 0, 0.5, SRC_GUN, "conventional")


def bx(dst, x0, x1, y0, y1, z0, z1, mat="M_paint", bevel=0.002, segs=2):
    b, m = geo.box_mm(x0, x1, y0, y1, z0, z1, mat, bevel, segs)
    geo.add(dst, b, m)


def cy(dst, r, p0, p1, segs=16, mat="M_steel_dark", bevel=0.0, r2=None, bsegs=2):
    p0, p1 = Vector(p0), Vector(p1)
    d = p1 - p0
    b = geo.cyl(r, d.length, segs, mat, bevel=bevel, bsegs=bsegs, r2=r2)
    geo.add(dst, b, geo.place((p0 + p1) / 2, d))


def build():
    mats = scene.reset()
    B = scene.Builder(mats, C)
    root = B.empty("pkt__root", (0, 0, 0), extras={
        "part": {"ru": "ПКТ на учебной установке", "kz": "Оқу қондырғысындағы ПКТ",
                 "en": "PKT on a training mount"},
        "system": "actuator", "source": SRC_GUN + "; " + SRC_MOUNT,
        "accuracy": "reconstruction", "kz_note": KZ_NOTE,
        "label": "Реконструкция по открытым фото, не заводской чертёж",
        "length_pkt_m": L, "hero_view": {"from": "+X, slightly -Y", "target": "pkt__bolt_hero"}},
        size=0.1)

    # ======================= ТУМБА (неподвижна) =======================
    bm = bmesh.new()
    bx(bm, -0.25, 0.25, YT - 0.25, YT + 0.25, 0.0, 0.025, "M_paint", 0.004)          # опорная плита
    bx(bm, -0.20, 0.20, YT - 0.20, YT + 0.20, 0.025, 0.032, "M_paint", 0.002, 1)      # накладка
    cy(bm, 0.068, (0, YT, 0.03), (0, YT, 0.69), 32, "M_paint", 0.003)                 # колонна
    cy(bm, 0.085, (0, YT, 0.03), (0, YT, 0.06), 32, "M_paint", 0.004)                 # нижний фланец
    cy(bm, 0.105, (0, YT, 0.685), (0, YT, ZYAW), 40, "M_paint", 0.004)                # верхний фланец
    cy(bm, 0.074, (0, YT, 0.50), (0, YT, 0.515), 32, "M_paint", 0.002)                # пояс жёсткости
    for k in range(4):                                                                # косынки
        a = k * math.pi / 2 + math.pi / 4
        g = geo.prism([(0.066, 0.032), (0.19, 0.032), (0.066, 0.26)], 0.012, "M_paint", 0.0015)
        m = (Matrix.Translation((0, YT, 0)) @ Matrix.Rotation(a, 4, 'Z') @
             Matrix.Rotation(math.pi / 2, 4, 'X') @ Matrix.Translation((0, 0, -0.006)))
        geo.add(bm, g, m)
    # сварные швы колонны (валик) — у плиты и у фланца
    geo.add(bm, geo.tube(geo.circle_pts((0, YT, 0.064), 0.069, 40, "XY"), 0.0035, 6,
                         "M_paint", closed=True))
    geo.add(bm, geo.tube(geo.circle_pts((0, YT, 0.683), 0.069, 40, "XY"), 0.0035, 6,
                         "M_paint", closed=True))
    # табличка-трафарет на тумбе (сторона +X)
    bx(bm, 0.0675, 0.0695, YT - 0.035, YT + 0.035, 0.30, 0.36, "M_decal", 0.0005, 1)
    base = B.part("pkt__base", bm, (0, YT, 0), root, X(
        "Тумба установки", "Қондырғы тұғыры", "Mount pedestal", "actuator",
        (0, -0.35, 0), 1, 0.1, SRC_MOUNT, "conventional"))
    src_b = SRC_MOUNT
    for i, (sx, sy) in enumerate([(1, 1), (1, -1), (-1, 1), (-1, -1)]):
        B.instance(f"pkt__bolt_base_{i + 1}", "pkt_bolt_M16", (sx * 0.215, YT + sy * 0.215, 0.025),
                   (0, 0, 1), base, EX_BOLT(src_b), bm_fn=lambda: parts.bolt_hex(0.024))
    for i in range(8):
        a = 2 * math.pi * (i + 0.5) / 8
        B.instance(f"pkt__bolt_flange_{i + 1}", "pkt_bolt_M10", (0.088 * math.cos(a), YT + 0.088 * math.sin(a), 0.06),
                   (0, 0, 1), base, EX_BOLT(src_b), spin=a, bm_fn=lambda: parts.bolt_hex(0.016))

    # ======================= ПОВОРОТНАЯ ВИЛКА =======================
    yaw = B.empty("pkt__turret_yaw", (0, YT, ZYAW), root, X(
        "Погон вилки (ось поворота)", "Айыр бұрылу осі", "Yoke slew axis", "actuator",
        (0, 0, 0), 0, 0.1, SRC_MOUNT, "conventional"))
    bm = bmesh.new()
    cy(bm, 0.105, (0, YT, ZYAW + 0.002), (0, YT, ZYAW + 0.026), 40, "M_paint", 0.004)  # поворотный круг
    cy(bm, 0.098, (0, YT, ZYAW - 0.001), (0, YT, ZYAW + 0.003), 40, "M_steel_dark", 0.0)  # зазор-подшипник
    bx(bm, -0.105, 0.105, YT - 0.075, YT + 0.075, ZYAW + 0.026, ZYAW + 0.052, "M_paint", 0.006)
    for sx in (1, -1):
        x0, x1 = (0.078, 0.098) if sx > 0 else (-0.098, -0.078)
        bx(bm, x0, x1, YT - 0.045, YT + 0.045, ZYAW + 0.05, ZB, "M_paint", 0.004)      # щека
        cy(bm, 0.045, (x0, YT, ZB), (x1, YT, ZB), 32, "M_paint", 0.004)               # скругление
        xo = x1 if sx > 0 else x0
        cy(bm, 0.034, (xo, YT, ZB), (xo + sx * 0.007, YT, ZB), 32, "M_steel_dark", 0.0015)  # корпус подшипника
        g = geo.prism([(0, 0), (0.05, 0), (0, 0.075)], 0.012, "M_paint", 0.0015)        # наружная косынка
        m = (Matrix.Translation((xo, YT - 0.006, ZYAW + 0.052)) @ Matrix.Rotation(math.pi / 2, 4, 'X') @
             Matrix.Scale(1, 4) @ (Matrix.Scale(-1, 4, (1, 0, 0)) if sx < 0 else Matrix()))
        gb = g
        if sx < 0:
            gb.transform(Matrix.Scale(-1, 4, (1, 0, 0)))
            bmesh.ops.reverse_faces(gb, faces=gb.faces[:])
            m = Matrix.Translation((xo, YT - 0.006, ZYAW + 0.052)) @ Matrix.Rotation(math.pi / 2, 4, 'X')
        geo.add(bm, gb, m @ Matrix.Translation((0, 0, 0)))
    # маховик (вертикальная наводка, внешний вид) на щеке +X
    bx(bm, 0.098, 0.124, YT + 0.03, YT + 0.10, ZYAW + 0.08, ZYAW + 0.14, "M_paint", 0.004)   # редуктор
    hw = Vector((0.165, YT + 0.065, ZYAW + 0.11))
    cy(bm, 0.0065, (0.124, hw.y, hw.z), (hw.x, hw.y, hw.z), 12, "M_steel_bare", 0.0)
    cy(bm, 0.013, (hw.x - 0.008, hw.y, hw.z), (hw.x + 0.006, hw.y, hw.z), 20, "M_steel_dark", 0.0015)
    geo.add(bm, geo.tube(geo.circle_pts((hw.x, hw.y, hw.z), 0.058, 36, "YZ"), 0.0062, 10,
                         "M_steel_dark", closed=True))
    for k in range(3):
        a = 2 * math.pi * k / 3 + 0.3
        p1 = hw + Vector((0, 0.056 * math.cos(a), 0.056 * math.sin(a)))
        geo.add(bm, geo.tube([hw, p1], 0.004, 8, "M_steel_dark"))
    a = 0.3 + math.pi / 3
    hp = hw + Vector((0, 0.058 * math.cos(a), 0.058 * math.sin(a)))
    cy(bm, 0.0085, hp, hp + Vector((0.045, 0, 0)), 14, "M_rubber", 0.002)              # рукоятка
    # стопор поворота (внешний вид): рычаг на круге
    bx(bm, -0.02, 0.02, YT - 0.118, YT - 0.098, ZYAW + 0.004, ZYAW + 0.024, "M_steel_dark", 0.002)
    cy(bm, 0.005, (0, YT - 0.11, ZYAW + 0.024), (0, YT - 0.11, ZYAW + 0.065), 10, "M_steel_bare")
    cy(bm, 0.009, (0, YT - 0.11, ZYAW + 0.065), (0, YT - 0.11, ZYAW + 0.085), 14, "M_rubber", 0.003)
    yoke = B.part("pkt__yoke", bm, (0, YT, ZYAW), yaw, X(
        "Вилка установки", "Қондырғы айыры", "Mount yoke", "actuator",
        (0, -0.15, 0), 2, 0.12, SRC_MOUNT, "conventional"))
    for i in range(8):
        a = 2 * math.pi * (i + 0.5) / 8
        if abs(math.cos(a)) > 0.5 and abs(math.sin(a)) < 0.5:
            continue
        B.instance(f"pkt__bolt_ring_{i + 1}", "pkt_bolt_M8", (0.092 * math.cos(a), YT + 0.092 * math.sin(a), ZYAW + 0.026),
                   (0, 0, 1), yoke, EX_BOLT(SRC_MOUNT), spin=a, bm_fn=lambda: parts.bolt_hex(0.013))
    for sx in (1, -1):
        xo = (0.105 if sx > 0 else -0.105)
        for k in range(4):
            a = math.pi / 4 + k * math.pi / 2
            B.instance(f"pkt__bolt_bearing_{'L' if sx > 0 else 'R'}{k + 1}", "pkt_bolt_M6",
                       (xo, YT + 0.028 * math.cos(a), ZB + 0.028 * math.sin(a)), (sx, 0, 0), yoke,
                       EX_BOLT(SRC_MOUNT), bm_fn=lambda: parts.bolt_hex(0.010, washer=False))

    # ======================= КАЧАЮЩАЯСЯ ЧАСТЬ =======================
    pitch = B.empty("pkt__gun_pitch", (0, YT, ZB), yaw, X(
        "Ось цапф люльки", "Бесік цапфаларының осі", "Cradle trunnion axis", "actuator",
        (0, 0, 0), 0, 0.2, SRC_MOUNT, "conventional"))

    # --- люлька ---
    bm = bmesh.new()
    for sx in (1, -1):
        x0, x1 = (0.031, 0.037) if sx > 0 else (-0.037, -0.031)
        bx(bm, x0, x1, -0.07, 0.40, 0.852, 0.936, "M_paint", 0.0015, 1)               # боковина
        bx(bm, x0 + sx * 0.006 if sx > 0 else x0 - 0.004, x1 + 0.004 if sx > 0 else x1 - 0.006,
           -0.065, 0.395, 0.852, 0.862, "M_paint", 0.0015, 1)                          # отбортовка
        xs, xe = (0.037, 0.096) if sx > 0 else (-0.096, -0.037)
        cy(bm, 0.022, (xs, YT, ZB), (xe, YT, ZB), 24, "M_paint", 0.002)                # цапфа-бобышка
        xc = 0.105 if sx > 0 else -0.105
        cy(bm, 0.024, (xc, YT, ZB), (xc + sx * 0.008, YT, ZB), 32, "M_steel_dark", 0.002)  # крышка цапфы
    bx(bm, -0.037, 0.037, -0.07, 0.40, 0.846, 0.854, "M_paint", 0.0015, 1)              # дно
    # передняя опора ствола с хомутом
    bx(bm, -0.026, 0.026, -0.145, -0.105, 0.884, 0.938, "M_paint", 0.003)
    bx(bm, -0.024, 0.024, -0.143, -0.107, 0.938, 0.952, "M_steel_dark", 0.003)         # хомут
    bx(bm, -0.012, 0.012, -0.11, -0.065, 0.852, 0.9, "M_paint", 0.002)                 # кронштейн
    # зубчатый сектор вертикальной наводки (внешний вид)
    poly = []
    r0, r1, rt = 0.095, 0.118, 0.126
    a0, a1, nt = math.radians(228), math.radians(312), 22
    for k in range(nt):
        aa = a0 + (a1 - a0) * k / nt
        da = (a1 - a0) / nt
        poly += [(r1 * math.cos(aa), r1 * math.sin(aa)),
                 (rt * math.cos(aa + da * 0.25), rt * math.sin(aa + da * 0.25)),
                 (rt * math.cos(aa + da * 0.5), rt * math.sin(aa + da * 0.5)),
                 (r1 * math.cos(aa + da * 0.75), r1 * math.sin(aa + da * 0.75))]
    poly.append((r1 * math.cos(a1), r1 * math.sin(a1)))
    poly += [(r0 * math.cos(a1 - (a1 - a0) * k / 12), r0 * math.sin(a1 - (a1 - a0) * k / 12)) for k in range(13)]
    sec = geo.prism(poly, 0.01, "M_steel_dark", 0.0)
    geo.add(bm, sec, Matrix.Translation((-0.005 + 0.066, YT, ZB)) @ Matrix(((0, 0, 1, 0), (1, 0, 0, 0), (0, 1, 0, 0), (0, 0, 0, 1))))
    bx(bm, 0.037, 0.066, YT - 0.06, YT + 0.06, 0.846, 0.856, "M_paint", 0.0015, 1)      # полка сектора
    # кронштейн короба (сторона -X, за щекой вилки)
    bx(bm, -0.285, -0.037, 0.205, 0.305, 0.772, 0.784, "M_paint", 0.002)
    g = geo.prism([(0, 0), (0.12, 0), (0, 0.07)], 0.008, "M_paint", 0.001)
    g.transform(Matrix.Scale(-1, 4, (1, 0, 0)))
    bmesh.ops.reverse_faces(g, faces=g.faces[:])
    geo.add(bm, g, Matrix.Translation((-0.037, 0.255 + 0.004, 0.784)) @ Matrix.Rotation(math.pi / 2, 4, 'X'))
    bx(bm, -0.043, -0.037, 0.205, 0.305, 0.784, 0.856, "M_paint", 0.0015, 1)
    # кабель электроспуска: разъём -> скоба -> распределительная коробка
    bx(bm, 0.037, 0.064, 0.18, 0.245, 0.824, 0.858, "M_paint", 0.003)                   # коробка
    cy(bm, 0.008, (0.064, 0.212, 0.841), (0.072, 0.212, 0.841), 14, "M_plastic", 0.001)
    cab = [Vector(p) for p in [(0.0, 0.44, 0.848), (0.004, 0.445, 0.826), (0.02, 0.43, 0.806),
                               (0.042, 0.40, 0.802), (0.06, 0.36, 0.808), (0.074, 0.30, 0.82),
                               (0.08, 0.25, 0.835), (0.076, 0.222, 0.841), (0.072, 0.212, 0.841)]]
    smooth = []
    for i in range(len(cab) - 1):
        for t in range(4):
            smooth.append(cab[i].lerp(cab[i + 1], t / 4))
    smooth.append(cab[-1])
    geo.add(bm, geo.tube(smooth, 0.0048, 8, "M_rubber"))
    for yy in (0.33, 0.285):  # скобы кабеля
        p = smooth[min(range(len(smooth)), key=lambda i: abs(smooth[i].y - yy))]
        geo.add(bm, geo.tube(geo.circle_pts(p, 0.0062, 10, "XZ"), 0.0012, 6, "M_steel_dark", closed=True))
    cradle = B.part("pkt__cradle", bm, (0, YT, ZB), pitch, X(
        "Люлька", "Бесік", "Cradle", "actuator", (0, -0.06, 0), 3, 0.3, SRC_MOUNT, "conventional"))
    # крепёж люльки
    n = 0
    for sx in (1, -1):
        for yy in (-0.045, 0.03, 0.18, 0.25, 0.34):
            for zz in (0.869,):
                n += 1
                B.instance(f"pkt__bolt_cradle_{'L' if sx > 0 else 'R'}{n}", "pkt_bolt_M8",
                           (sx * 0.037, yy, zz), (sx, 0, 0), cradle, EX_BOLT(SRC_MOUNT),
                           bm_fn=lambda: parts.bolt_hex(0.013))
    for i, xx in enumerate((-0.016, 0.016)):
        B.instance(f"pkt__bolt_clamp_{i + 1}", "pkt_bolt_M8", (xx, -0.125, 0.952), (0, 0, 1), cradle,
                   EX_BOLT(SRC_MOUNT), bm_fn=lambda: parts.bolt_hex(0.013))
    for k in range(3):
        a = math.pi / 2 + 2 * math.pi * k / 3
        B.instance(f"pkt__bolt_trunnion_L{k + 1}", "pkt_bolt_M6", (0.113, YT + 0.017 * math.cos(a), ZB + 0.017 * math.sin(a)),
                   (1, 0, 0), cradle, EX_BOLT(SRC_MOUNT), bm_fn=lambda: parts.bolt_hex(0.010, washer=False))
        B.instance(f"pkt__bolt_trunnion_R{k + 1}", "pkt_bolt_M6", (-0.113, YT + 0.017 * math.cos(a), ZB + 0.017 * math.sin(a)),
                   (-1, 0, 0), cradle, EX_BOLT(SRC_MOUNT), bm_fn=lambda: parts.bolt_hex(0.010, washer=False))
    # болт-герой: центр крышки цапфы +X, двигается вместе с люлькой
    B.instance("pkt__bolt_hero", "pkt_bolt_hero_M12", (0.113, YT, ZB), (1, 0, 0), cradle, X(
        "Болт крышки цапфы", "Цапфа қақпағының болты", "Trunnion cap bolt", "actuator",
        (0, 0, 0), 0, 0.3, SRC_MOUNT, "conventional", hero=True), bm_fn=parts.bolt_hero)

    # --- ствольная коробка ---
    bm = bmesh.new()
    bx(bm, -0.027, 0.027, 0.015, 0.385, 0.862, 0.94, "M_steel_dark", 0.003)            # корпус
    for sx in (1, -1):
        x0, x1 = (0.027, 0.0292) if sx > 0 else (-0.0292, -0.027)
        bx(bm, x0, x1, 0.035, 0.37, 0.904, 0.914, "M_steel_dark", 0.0008, 1)           # штампованное ребро
        bx(bm, x0, x1, 0.04, 0.36, 0.872, 0.876, "M_steel_dark", 0.0006, 1)            # нижнее ребро
    # верхние стенки с окнами: справа (-X) окно подачи, слева (+X) окно выброса
    for (y0, y1) in ((0.015, 0.18), (0.275, 0.385)):
        bx(bm, -0.027, -0.021, y0, y1, 0.934, 0.965, "M_steel_dark", 0.0015, 1)
    for (y0, y1) in ((0.015, 0.165), (0.255, 0.385)):
        bx(bm, 0.021, 0.027, y0, y1, 0.934, 0.965, "M_steel_dark", 0.0015, 1)
    bx(bm, -0.0206, 0.0206, 0.015, 0.385, 0.934, 0.958, "M_steel_dark", 0.001, 1)
    bx(bm, -0.044, -0.027, 0.18, 0.275, 0.933, 0.937, "M_steel_dark", 0.0008, 1)       # лоток подачи
    bx(bm, -0.044, -0.040, 0.18, 0.275, 0.937, 0.946, "M_steel_dark", 0.0008, 1)       # закраина лотка
    bx(bm, 0.027, 0.031, 0.163, 0.257, 0.931, 0.935, "M_steel_dark", 0.0008, 1)        # порог окна выброса
    # передний вкладыш (ствольная коробка спереди) и защёлка ствола
    bx(bm, -0.03, 0.03, -0.035, 0.02, 0.884, 0.966, "M_steel_dark", 0.004)
    bx(bm, 0.03, 0.039, -0.028, 0.002, 0.912, 0.948, "M_steel_dark", 0.002)
    cy(bm, 0.0042, (0.039, -0.013, 0.94), (0.046, -0.013, 0.94), 10, "M_steel_bare", 0.0008)
    # задний торец коробки
    bx(bm, -0.029, 0.029, 0.37, 0.386, 0.858, 0.97, "M_steel_dark", 0.002)
    # газовый цилиндр под стволом
    cy(bm, 0.0105, (0, -0.035, 0.902), (0, -0.295, 0.902), 20, "M_steel_dark", 0.0)
    for yy in (-0.09, -0.18, -0.26):
        cy(bm, 0.0115, (0, yy, 0.902), (0, yy - 0.006, 0.902), 20, "M_steel_dark", 0.0006, bsegs=1)
    # ручка перезаряжания (справа) — внешний вид
    bx(bm, -0.034, -0.027, 0.24, 0.34, 0.88, 0.888, "M_steel_dark", 0.001, 1)
    cy(bm, 0.0055, (-0.034, 0.305, 0.884), (-0.052, 0.305, 0.884), 12, "M_steel_dark", 0.0012)
    receiver = B.part("pkt__receiver", bm, (0, 0.2, 0.90), pitch, X(
        "Ствольная коробка", "Оқпан қорабы", "Receiver", "actuator", (0, 0.10, 0), 4, 0.6, SRC_GUN))
    # заклёпки на обеих сторонах
    k = 0
    for sx in (1, -1):
        for yy in (0.03, 0.05, 0.075, 0.33, 0.35):
            for zz in (0.869, 0.926):
                if sx > 0 and zz > 0.92 and 0.16 < yy < 0.26:
                    continue
                k += 1
                B.instance(f"pkt__rivet_{k}", "pkt_rivet", (sx * 0.027, yy, zz), (sx, 0, 0), receiver,
                           EX_RIVET(), bm_fn=parts.rivet_dome)
    for i, (yy, zz) in enumerate(((-0.01, 0.905), (0.36, 0.882))):
        B.instance(f"pkt__pin_{i + 1}", "pkt_pin", (0.037, yy, zz), (1, 0, 0), receiver, X(
            "Ось крепления к люльке", "Бесікке бекіту осі", "Mounting pin", "actuator",
            (0, 0, 0), 0, 0.3, SRC_MOUNT, "conventional"), bm_fn=parts.pin)

    # --- крышка ствольной коробки (пивот в петле) ---
    hinge = Vector((0, 0.02, 0.977))
    bm = bmesh.new()
    bx(bm, -0.0285, 0.0285, 0.026, 0.33, 0.963, 0.988, "M_steel_dark", 0.004)
    bx(bm, -0.019, 0.019, 0.037, 0.18, 0.986, 0.995, "M_steel_dark", 0.003)            # горб механизма подачи
    for yy in (0.05, 0.086, 0.122, 0.158):
        bx(bm, -0.0195, 0.0195, yy, yy + 0.006, 0.994, 0.9965, "M_steel_dark", 0.0006, 1)  # рёбра жёсткости
    bx(bm, -0.012, 0.012, 0.33, 0.352, 0.958, 0.985, "M_steel_dark", 0.002)            # защёлка
    cy(bm, 0.0072, (-0.026, hinge.y, hinge.z), (0.026, hinge.y, hinge.z), 16, "M_steel_dark", 0.001)
    cy(bm, 0.003, (-0.03, hinge.y, hinge.z), (0.03, hinge.y, hinge.z), 10, "M_steel_bare")  # ось петли
    lid = B.part("pkt__lid_cover", bm, hinge, receiver, X(
        "Крышка ствольной коробки", "Оқпан қорабының қақпағы", "Receiver top cover", "actuator",
        (0, 0.12, 0), 5, 0.4, SRC_GUN, hinge_axis="X"))
    B.instance("pkt__rivet_lid_1", "pkt_rivet", (0.0285, 0.06, 0.976), (1, 0, 0), lid, EX_RIVET(), bm_fn=parts.rivet_dome)
    B.instance("pkt__rivet_lid_2", "pkt_rivet", (-0.0285, 0.06, 0.976), (-1, 0, 0), lid, EX_RIVET(), bm_fn=parts.rivet_dome)

    # --- ствол (с газовым блоком и пламегасителем) ---
    yb = -0.035
    prof = [(0, yb), (0.0168, yb), (0.0168, -0.10), (0.0172, -0.104), (0.0172, -0.112),
            (0.0158, -0.116), (0.0155, -0.30), (0.0136, -0.42), (0.0132, -0.47), (0.013, -0.546),
            (0.0152, -0.548), (0.0152, -0.556), (0.0138, -0.558),
            (0.0182, YM + 0.012), (0.0192, YM + 0.006), (0.0192, YM + 0.0015), (0.0186, YM),
            (0.0095, YM), (0.0082, YM + 0.004), (0.0048, YM + 0.04), (0.0040, YM + 0.06), (0, YM + 0.06)]
    lb = geo.lathe([(r, -z) for r, z in prof], 28, "M_steel_dark")
    lb.transform(Matrix.Rotation(math.pi / 2, 4, 'X'))       # ось Z -> ось Y (z -> -y ... восстановлено знаком)
    lb.transform(Matrix.Translation((0, 0, ZB)))
    bm = bmesh.new()
    geo.add(bm, lb)
    # кольцевые проточки пламегасителя
    for yy in (YM + 0.022, YM + 0.034, YM + 0.046):
        rr = 0.0138 + (0.0182 - 0.0138) * (-0.558 - yy) / (-0.558 - (YM + 0.012))
        cy(bm, rr + 0.0008, (0, yy, ZB), (0, yy - 0.003, ZB), 28, "M_steel_dark")
    # газовый блок + регулятор
    bx(bm, -0.0175, 0.0175, -0.335, -0.295, 0.886, 0.948, "M_steel_dark", 0.004)
    cy(bm, 0.0105, (0, -0.335, 0.902), (0, -0.348, 0.902), 20, "M_steel_dark", 0.0015)
    cy(bm, 0.0045, (0.0175, -0.322, 0.902), (0.026, -0.322, 0.902), 10, "M_steel_bare", 0.001)
    bx(bm, 0.024, 0.028, -0.33, -0.314, 0.894, 0.91, "M_steel_dark", 0.0008, 1)
    barrel = B.part("pkt__barrel", bm, (0, 0.0, ZB), receiver, X(
        "Ствол с пламегасителем", "Жалын сөндіргішті оқпан", "Barrel with flash hider", "actuator",
        (0, 0, 0.45), 6, 0.9, SRC_GUN, length_barrel_m=0.722))

    # --- блок электроспуска ---
    bm = bmesh.new()
    bx(bm, -0.028, 0.028, 0.384, YR, 0.87, 0.964, "M_steel_dark", 0.005)
    bx(bm, -0.022, 0.022, YR - 0.004, YR, 0.885, 0.95, "M_steel_dark", 0.002)
    for yy in (0.40, 0.455):
        bx(bm, -0.0295, 0.0295, yy, yy + 0.004, 0.875, 0.96, "M_steel_dark", 0.001, 1)
    cy(bm, 0.0105, (0, 0.44, 0.872), (0, 0.44, 0.855), 18, "M_plastic", 0.0012)        # разъём
    cy(bm, 0.0118, (0, 0.44, 0.862), (0, 0.44, 0.856), 18, "M_steel_bare", 0.0008)
    cy(bm, 0.007, (0.028, 0.43, 0.94), (0.033, 0.43, 0.94), 14, "M_rubber", 0.0015)    # колпачок кнопки
    trig = B.part("pkt__trigger_block", bm, (0, 0.384, 0.92), receiver, X(
        "Блок электроспуска", "Электрлік түсіргіш блогы", "Electric trigger unit", "control",
        (0, 0, -0.25), 7, 0.3, SRC_GUN))
    for i, (sx, yy, zz) in enumerate(((1, 0.395, 0.95), (1, 0.395, 0.884), (-1, 0.395, 0.95), (-1, 0.395, 0.884))):
        B.instance(f"pkt__bolt_trigger_{i + 1}", "pkt_bolt_M5", (sx * 0.028, yy, zz), (sx, 0, 0), trig,
                   EX_BOLT(SRC_GUN), bm_fn=lambda: parts.bolt_hex(0.008, washer=False))

    # --- патронный короб на 250 ---
    bxl, bxr, by0, by1, bz0, bz1 = -0.28, -0.158, 0.055, 0.335, 0.785, 0.985
    bm = bmesh.new()
    bx(bm, bxl, bxr, by0, by1, bz0, bz1, "M_paint", 0.005)
    for sx, xx in ((-1, bxl), (1, bxr)):                                                # выштамповки
        for (y0, y1) in ((by0 + 0.03, by0 + 0.11), (by1 - 0.11, by1 - 0.03)):
            x0, x1 = (xx - 0.0025, xx) if sx < 0 else (xx, xx + 0.0025)
            bx(bm, x0, x1, y0, y1, bz0 + 0.03, bz1 - 0.04, "M_paint", 0.0012, 1)
    for yy, s in ((by0, -1), (by1, 1)):
        for zz in (bz0 + 0.05, bz1 - 0.06):
            bx(bm, bxl + 0.01, bxr - 0.01, yy if s > 0 else yy - 0.002, yy + 0.002 if s > 0 else yy,
               zz, zz + 0.012, "M_paint", 0.0008, 1)
    # крышка с горловиной у внутренней кромки
    bx(bm, bxl - 0.002, -0.184, by0 - 0.002, by1 + 0.002, bz1, bz1 + 0.014, "M_paint", 0.003)
    cy(bm, 0.0045, (bxl - 0.004, by0 + 0.01, bz1 + 0.006), (bxl - 0.004, by1 - 0.01, bz1 + 0.006), 12, "M_steel_dark")
    for (y0, y1) in ((by0, 0.17), (0.285, by1)):
        bx(bm, -0.186, bxr + 0.002, y0, y1, bz1, bz1 + 0.01, "M_paint", 0.002)
    for xx in (-0.186, bxr - 0.002):
        bx(bm, xx, xx + 0.004, 0.17, 0.285, bz1, bz1 + 0.016, "M_steel_dark", 0.001, 1)  # губы горловины
    # ручка переноски
    h = [Vector((-0.22, 0.13, bz1 + 0.014)), Vector((-0.22, 0.13, bz1 + 0.03)), Vector((-0.22, 0.15, bz1 + 0.04)),
         Vector((-0.22, 0.24, bz1 + 0.04)), Vector((-0.22, 0.26, bz1 + 0.03)), Vector((-0.22, 0.26, bz1 + 0.014))]
    geo.add(bm, geo.tube(h, 0.004, 8, "M_steel_dark"))
    for yy in (0.13, 0.26):
        bx(bm, -0.229, -0.211, yy - 0.008, yy + 0.008, bz1 + 0.013, bz1 + 0.019, "M_steel_dark", 0.001, 1)
    # защёлка на торце -Y и трафарет
    bx(bm, -0.236, -0.204, by0 - 0.008, by0, bz1 - 0.05, bz1 - 0.01, "M_steel_dark", 0.002)
    bx(bm, bxl + 0.015, bxr - 0.015, by0 - 0.0008, by0, bz0 + 0.075, bz0 + 0.115, "M_decal", 0.0, 1)
    box_o = B.part("pkt__ammo_box", bm, ((bxl + bxr) / 2, (by0 + by1) / 2, bz0), pitch, X(
        "Патронный короб", "Оқ-дәрі қорабы", "Ammunition box",
        "actuator", (-0.3, 0, 0), 8, 0.15, SRC_GUN + "; короб на 250 патр. [доп.]"))

    # --- лента: патроны и звенья (одна сетка на все копии) ---
    PITCH = 0.0175
    YBASE = 0.265                      # донце гильзы; пуля смотрит в -Y
    belt = B.empty("pkt__belt", (-0.03, YBASE, 0.951), pitch, X(
        "Пулемётная лента", "Пулемет таспасы", "Ammunition belt", "actuator",
        (-0.15, 0.1, 0), 9, 0.2, SRC_GUN + "; нерассыпная металлическая лента, шаг звена условный"))
    curve = geo.bezier((-0.171, 0.90, 0), (-0.171, 1.075, 0), (-0.07, 0.962, 0), (-0.012, 0.951, 0), 96)
    curve = [Vector((p.x, YBASE, p.y)) for p in curve]
    samples = geo.resample(curve, PITCH)
    ex_round = X("Патрон", "Патрон", "Cartridge", "actuator",
                 (0, 0, 0), 0, 0.2, SRC_GUN, "conventional")
    ex_link = X("Звено ленты", "Таспа буыны", "Belt link", "actuator", (0, 0, 0), 0, 0.2, SRC_GUN, "conventional")
    cnt = 0
    for p, t in samples:
        if p.z < 0.955 and p.x < -0.15:
            continue                     # внутри короба — не видно
        zl = Vector((0, -1, 0))
        xl = Vector((t.x, 0, t.z)).normalized()
        yl = zl.cross(xl)
        rm = Matrix((xl, yl, zl)).transposed().to_4x4()
        cnt += 1
        B.instance_m(f"pkt__round_{cnt:02d}", "pkt_round", p, rm, belt, ex_round, bm_fn=parts.cartridge)
        B.instance_m(f"pkt__link_{cnt:02d}", "pkt_link", p, rm, belt, ex_link,
                     bm_fn=lambda: parts.belt_link(PITCH))

    # --- пустышки дула и выброса ---
    B.empty("pkt__muzzle_1", (0, YM, ZB), barrel, {"part": {"ru": "Дульный срез", "kz": "Оқпан ұшы", "en": "Muzzle"},
                                                   "system": "actuator", "dir": "-Y blender / +Z three"})
    B.empty("pkt__eject_1", (0.031, 0.21, 0.945), receiver,
            {"part": {"ru": "Окно выброса", "kz": "Лақтыру терезесі", "en": "Ejection port"},
             "system": "actuator", "dir": "+X blender (left of gun)"}, rot=(0, 0, math.pi / 2))

    # ---------- финальный сдвиг: ось тумбы в начало координат ----------
    for o in (B.objs["pkt__base"], B.objs["pkt__turret_yaw"]):
        o.location.y += SHIFT_Y
    bpy.context.view_layer.update()
    return B, cnt


def report(B, rounds):
    objs = list(bpy.context.scene.objects)
    tris, per = scene.tri_count(objs)
    lo, hi = scene.world_bbox(objs)
    gun = [B.objs[n] for n in ("pkt__barrel", "pkt__receiver", "pkt__trigger_block", "pkt__lid_cover")]
    glo, ghi = scene.world_bbox(gun)
    big = sorted(per.items(), key=lambda kv: -kv[1])[:8]
    meshes = {o.data.name for o in objs if o.type == 'MESH'}
    scales = [o.name for o in objs if any(abs(s - 1) > 1e-6 for s in o.scale)]
    names_bad = [o.name for o in objs if not o.name.startswith("pkt__")]
    mats = sorted({m.name for o in objs if o.type == 'MESH' for m in o.data.materials})
    info = {
        "triangles": tris, "objects": len(objs), "mesh_objects": sum(o.type == 'MESH' for o in objs),
        "unique_meshes": len(meshes), "rounds_in_belt": rounds,
        "bbox_min": [round(v, 4) for v in lo], "bbox_max": [round(v, 4) for v in hi],
        "size_xyz": [round(v, 4) for v in (hi - lo)],
        "pkt_length_y": round(ghi.y - glo.y, 4), "pkt_muzzle_y": round(glo.y, 4), "pkt_rear_y": round(ghi.y, 4),
        "bore_z": ZB, "trunnion": [0, round(YT + SHIFT_Y, 4), ZB],
        "hero_bolt_world": [round(v, 4) for v in B.objs["pkt__bolt_hero"].matrix_world.translation],
        "heaviest": big, "scaled_nodes": scales, "bad_names": names_bad, "materials": mats,
    }
    print("PKT_REPORT " + json.dumps(info, ensure_ascii=False))
    return info


if __name__ == "__main__":
    B, rounds = build()
    info = report(B, rounds)
    scene.export(os.path.join(HERE, "pkt.blend"), os.path.join(HERE, "pkt.raw.glb"))
    print("PKT_DONE")