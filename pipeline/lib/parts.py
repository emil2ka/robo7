"""Библиотека повторяемых деталей (крепёж, патрон, звено ленты).
Каждая деталь строится один раз как bmesh вдоль +Z (головка/основание на z=0)
и затем раздаётся одним mesh datablock на все копии (для instancing)."""
import math
import bmesh
from . import geo


def bolt_hex(af=0.013, washer=True, mat="M_steel_dark"):
    """Болт с шестигранной головкой. af — размер под ключ. Головка над z=0."""
    rc = af / math.sqrt(3)                 # радиус описанной окружности шестигранника
    h = af * 0.42
    bm = bmesh.new()
    z0 = 0.0
    if washer:
        w = geo.cyl(af * 0.75, af * 0.12, 16, mat, bevel=af * 0.02, bsegs=1)
        geo.add(bm, w, geo.place((0, 0, af * 0.06)))
        z0 = af * 0.12
    head = geo.cyl(rc, h, 6, mat, bevel=af * 0.05, bsegs=2)
    geo.add(bm, head, geo.place((0, 0, z0 + h / 2)))
    # выступающий конец резьбы с фаской (виден на силуэте)
    tip = geo.lathe([(0, z0 + h), (af * 0.36, z0 + h), (af * 0.36, z0 + h + af * 0.10),
                     (af * 0.28, z0 + h + af * 0.16), (0, z0 + h + af * 0.16)], 10, mat)
    geo.add(bm, tip)
    return bm


def bolt_hero(mat="M_steel_dark"):
    """Крупный болт M12 для макрокадра: шайба-гровер, головка с фасками,
    кольцо опорной поверхности, маркировочная лунка, конец резьбы."""
    af = 0.018
    rc = af / math.sqrt(3)
    bm = bmesh.new()
    flat = geo.cyl(af * 0.78, 0.0022, 80, "M_steel_bare", bevel=0.0004, bsegs=2)
    geo.add(bm, flat, geo.place((0, 0, 0.0011)))
    lock = geo.lathe([(af * 0.62, 0.0022), (af * 0.66, 0.0022), (af * 0.66, 0.0045),
                      (af * 0.62, 0.0045)], 64, "M_steel_dark", closed=True)
    geo.add(bm, lock)
    collar = geo.cyl(rc * 0.98, 0.0012, 64, mat, bevel=0.0003, bsegs=1)
    geo.add(bm, collar, geo.place((0, 0, 0.0051)))
    head = geo.cyl(rc, 0.0068, 6, mat, bevel=0.0009, bsegs=3)
    geo.add(bm, head, geo.place((0, 0, 0.0057 + 0.0034)))
    top = geo.lathe([(0, 0.0125), (0.0035, 0.0125), (0.0042, 0.0127), (0.0042, 0.0131),
                     (0.0030, 0.0133), (0.0018, 0.0128), (0, 0.0128)], 64, mat)
    geo.add(bm, top)
    return bm


def nut(af=0.013, mat="M_steel_dark"):
    rc = af / math.sqrt(3)
    bm = geo.cyl(rc, af * 0.6, 6, mat, bevel=af * 0.05, bsegs=2)
    bm.transform(geo.place((0, 0, af * 0.3)))
    return bm


def rivet_dome(r=0.0032, mat="M_steel_dark"):
    prof = [(0, 0)] + [(r * math.cos(a), r * 0.55 * math.sin(a))
                       for a in [math.pi / 2 * (1 - k / 3) for k in range(0, 3)]][::-1]
    prof = [(0, 0), (r, 0)] + [(r * math.cos(t), r * 0.55 * math.sin(t))
                                for t in (0.6, 1.1)] + [(0, r * 0.55)]
    return geo.lathe(prof, 10, mat)


def pin(r=0.0055, mat="M_steel_bare"):
    """Ось-штифт: головка с фаской и отверстие под шплинт (лунка)."""
    return geo.lathe([(0, 0), (r * 1.35, 0), (r * 1.35, r * 0.55), (r * 1.15, r * 0.75),
                      (r * 0.45, r * 0.75), (r * 0.35, r * 0.55), (0, r * 0.55)], 16, mat)


def cartridge():
    """Патрон 7,62x54R, основание на z=0, пуля к +Z. Габарит ~77 мм."""
    prof = [(0, 0), (0.0072, 0), (0.0072, 0.0016), (0.0059, 0.0019), (0.0059, 0.0030),
            (0.0062, 0.0034), (0.0060, 0.0400), (0.0043, 0.0448), (0.0043, 0.0536),
            (0.00395, 0.0537), (0.00395, 0.0600), (0.0034, 0.0670), (0.0022, 0.0730),
            (0.0008, 0.0768), (0, 0.0772)]
    mats = ["M_steel_bare"] * 8 + ["M_steel_dark"] * 6
    return geo.lathe(prof, 10, mats=mats)


def belt_link(pitch):
    """Звено нерассыпной ленты: две охватывающие петли и язычок к соседнему звену (+X)."""
    bm = bmesh.new()
    for z0, z1, r in ((0.007, 0.021, 0.00628), (0.028, 0.036, 0.00618)):
        band = geo.lathe([(r, z0), (r + 0.0006, z0), (r + 0.0006, z1), (r, z1)], 12,
                         "M_steel_dark", closed=True)
        geo.add(bm, band)
    tongue = geo.box((pitch - 0.011, 0.0042, 0.012), "M_steel_dark", bevel=0.0004, segs=1)
    geo.add(bm, tongue, geo.place((0.0065 + (pitch - 0.011) / 2, 0, 0.022)))
    return bm