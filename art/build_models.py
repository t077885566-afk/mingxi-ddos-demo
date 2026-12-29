"""明希保全小遊戲：用 Blender 產生全部 3D 模型。

執行方式（二擇一）：
  blender --background --python art/build_models.py
  python art/build_models.py            # 需先 pip install bpy

輸出：
  art/mingxi-store.blend   可在 Blender 直接編輯的原始檔
  assets/models.glb        遊戲使用的模型
尺度：1 Blender 單位 = 遊戲座標 10 px；人物正面朝 -Y。
"""
import math
import os
import random

import bpy  # 以 pip 版 bpy 執行時必須最先匯入
import bmesh
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
random.seed(7)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def smooth(a, b, v):
    t = max(0.0, min(1.0, (v - a) / (b - a)))
    return t * t * (3 - 2 * t)


# ---------- 材質 ----------
PALETTE = {
    "tileA": "#8f9d9a", "tileB": "#9ba8a4", "slab": "#66736f",
    "wall": "#2c6457", "trim": "#eef2ea", "wood": "#d8a36c", "woodDark": "#a8754a",
    "white": "#f4f2ec", "metal": "#c3cccb", "dark": "#23312f", "mint": "#4fc793",
    "coral": "#e2674d", "amber": "#f2ad3d", "blue": "#3c83b6", "cream": "#f5e4bf",
    "plum": "#8b5b86", "leaf": "#4f9a63", "navy": "#1f3d66", "gold": "#f2c04f",
}
GLOW = {"glowMint": "#8df5c4", "glowCool": "#dff4fb"}
MATS = {}


def linear(hexa):
    c = [int(hexa[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c] + [1]


def mat(name):
    if name in MATS:
        return MATS[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    col = linear(PALETTE.get(name) or GLOW[name])
    b.inputs["Base Color"].default_value = col
    b.inputs["Roughness"].default_value = 0.35 if name in ("metal", "dark") else 0.72
    if name in GLOW:
        b.inputs["Emission Color"].default_value = col
        b.inputs["Emission Strength"].default_value = 0.85
    m.diffuse_color = col
    MATS[name] = m
    return m


def collection(name):
    c = bpy.data.collections.new(name)
    scene.collection.children.link(c)
    return c


STORE = collection("Store 商店")
PEOPLE = collection("People 小白人")
GEAR = collection("Gear 配件")


def obj_from_bm(name, bm, material, coll=STORE, shade=True):
    me = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(me)
    bm.free()
    if material:
        me.materials.append(mat(material))
    if shade:
        me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    o = bpy.data.objects.new(name, me)
    coll.objects.link(o)
    return o


def box_bm(sx, sy, sz, bevel=0.08, seg=2):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=(sx, sy, sz), verts=bm.verts)
    if bevel:
        r = min(bevel, min(sx, sy, sz) * 0.45)
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=r, segments=seg, profile=0.5,
                        affect="EDGES", harden_normals=False)
    return bm


def harden(o):
    """讓大平面維持平整，只有倒角圓滑。"""
    w = o.modifiers.new("WeightedNormal", "WEIGHTED_NORMAL")
    w.keep_sharp = False
    return o


def box(name, x, y, z, sx, sy, sz, material, bevel=0.08, rot=0, coll=STORE):
    """x, y 為遊戲座標 px；z 為底部高度 px；尺寸為 px。"""
    o = harden(obj_from_bm(name, box_bm(sx / 10, sy / 10, sz / 10, bevel), material, coll))
    o.location = ((x - 400) / 10, -(y - 275) / 10, (z + sz / 2) / 10)
    o.rotation_euler.z = rot
    return o


def lathe(name, profile, material, seg=14, coll=STORE):
    """profile: [(半徑, 高度)]，單位 px。"""
    bm = bmesh.new()
    rings = []
    for r, h in profile:
        rings.append([bm.verts.new((r / 10 * math.cos(2 * math.pi * i / seg),
                                    r / 10 * math.sin(2 * math.pi * i / seg), h / 10)) for i in range(seg)])
    for a, b in zip(rings, rings[1:]):
        for i in range(seg):
            j = (i + 1) % seg
            bm.faces.new((a[i], a[j], b[j], b[i]))
    bm.faces.new(rings[0][::-1])
    bm.faces.new(rings[-1])
    return obj_from_bm(name, bm, material, coll)


def at(o, x, y, z=0, rot=0, s=1):
    o.location = ((x - 400) / 10, -(y - 275) / 10, z / 10)
    o.rotation_euler.z = rot
    o.scale = (s, s, s)
    return o


# ---------- 商品 ----------
def chips(color):
    bm = bmesh.new()
    n, m = 6, 7
    w, h = 1.15, 1.7
    sides = []
    for sgn in (1, -1):
        g = [[None] * (m + 1) for _ in range(n + 1)]
        for i in range(n + 1):
            for j in range(m + 1):
                u, v = i / n * 2 - 1, j / m * 2 - 1
                puff = 0.34 * (1 - abs(u) ** 3) * (1 - v ** 4)
                g[i][j] = bm.verts.new((u * w / 2 * (1 - .07 * (1 - v * v)), -sgn * puff, (v + 1) * h / 2))
        for i in range(n):
            for j in range(m):
                q = (g[i][j], g[i + 1][j], g[i + 1][j + 1], g[i][j + 1])
                bm.faces.new(q if sgn > 0 else q[::-1])
        sides.append(g)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    return [obj_from_bm("chips", bm, color)]


def can(color):
    return [lathe("can", [(3.9, 0), (4.4, .7), (4.4, 9), (3.7, 10.2)], color, 12),
            lathe("canLid", [(3.6, 10.1), (3.6, 10.6)], "metal", 12)]


def bottle(color):
    return [lathe("bottle", [(4.2, 0), (4.6, .8), (4.6, 9), (3.2, 12), (1.7, 14), (1.7, 16)], color, 12),
            lathe("cap", [(2.1, 15.6), (2.1, 18), (1.7, 18.4)], "white", 10)]


def carton(color):
    a = harden(obj_from_bm("carton", box_bm(1.05, .8, 1.4, .06), color))
    b = harden(obj_from_bm("cartonLabel", box_bm(.75, .06, .6, .02, 1), "white"))
    return [a, b]


def place_product(kind, color, x, y, z):
    parts = {"chips": chips, "can": can, "bottle": bottle, "carton": carton}[kind](color)
    r = random.uniform(-.09, .09)
    for p in parts:
        at(p, x, y, z, r)
        if p.name.startswith("cartonLabel"):
            p.location.z += .75
            p.location.y -= .41
            p.rotation_euler.z = 0
        elif p.name.startswith("carton"):
            p.location.z += .7
            p.rotation_euler.z = 0


# ---------- 地板與外牆 ----------
box("底座", 400, 275, -14, 832, 582, 12, "slab", .4)
for tx in range(16):
    for ty in range(11):
        bm = bmesh.new()
        bmesh.ops.create_grid(bm, x_segments=4, y_segments=4, size=2.45)
        t = obj_from_bm("地磚", bm, "tileA" if (tx + ty) % 2 else "tileB", shade=False)
        at(t, 25 + tx * 50, 25 + ty * 50, 0)

box("後牆", 400, 2, -2, 816, 12, 74, "wall", .2)
box("後牆飾條", 400, 3, 70, 824, 18, 7, "trim", .2)
box("招牌", 400, 13, 44, 236, 12, 30, "dark", .35)
box("招牌燈上", 400, 18, 73, 224, 4, 3, "glowMint", .1)
box("招牌燈下", 400, 18, 42, 224, 4, 3, "glowMint", .1)
EXITS = [(122, 184), (436, 494)]
for sx in (-3, 803):
    y0 = -2
    for a, b in EXITS + [(556, 556)]:
        if a - y0 > 8:
            box("側牆", sx, (y0 + a) / 2, -2, 12, a - y0, 27, "wall", .2)
            box("側牆飾條", sx, (y0 + a) / 2, 24, 17, a - y0 + 1, 5, "trim", .15)
        y0 = b
    for a, b in EXITS:
        for yy in (a, b):
            box("出口門柱", sx, yy, 0, 14, 7, 46, "mint", .2)
        box("出口腳踏墊", 22 if sx < 0 else 778, (a + b) / 2, .1, 34, b - a - 12, 1.6, "mint", .1)
        box("出口門楣", sx, (a + b) / 2, 44, 14, b - a + 7, 7, "mint", .2)
box("前沿", 400, 553, -2, 816, 9, 9, "trim", .2)
box("起點地墊", 400, 519, .1, 152, 42, 1.8, "mint", .15)
box("結帳區地墊", 400, 122, .1, 162, 26, 1.8, "mint", .15)

# ---------- 結帳櫃台 ----------
box("櫃台本體", 400, 74, 0, 254, 42, 27, "wood", .25)
for i in range(13):
    box("櫃台木條", 285 + i * 19.2, 96, 3, 9, 3, 21, "woodDark", .08)
box("櫃台踢腳", 400, 95, 0, 256, 5, 3.5, "dark", .1)
box("櫃台檯面", 400, 75, 27, 268, 52, 5, "white", .25)
box("收銀機底座", 452, 66, 32, 34, 25, 7, "dark", .2)
s = box("收銀機螢幕", 452, 62, 43, 32, 4, 21, "dark", .2)
s.rotation_euler.x = -.22
s = box("收銀機畫面", 452, 64.6, 45.5, 27, 1, 16, "glowMint", .05)
s.rotation_euler.x = -.22
box("螢幕支架", 452, 62, 38, 6, 4, 8, "metal", .1)
box("輸送帶", 345, 76, 32, 104, 30, 1.6, "dark", .1)
box("刷卡機", 415, 88, 32, 11, 15, 4, "navy", .2)
box("刷卡機畫面", 415, 85.5, 35.8, 7.5, 5.5, .7, "glowMint", .03)
place_product("bottle", "coral", 318, 74, 33.6)
place_product("carton", "amber", 336, 78, 33.6)
place_product("chips", "blue", 357, 73, 33.6)
for i, c in enumerate(["coral", "amber", "blue", "mint", "plum"]):
    box("口香糖架", 499 + (i % 5) * 6.2, 88, 32, 5, 9, 6 + i % 2 * 2, c, .08)
bag = box("紙袋", 508, 66, 32, 17, 12, 21, "cream", .06)

# ---------- 冷藏櫃 ----------
for cx in (106, 694):
    box("冰箱外殼", cx, 38, 0, 168, 50, 66, "white", .35)
    box("冰箱燈箱", cx, 63.5, 55, 158, 3, 8, "glowMint", .1)
    box("冰箱內部", cx, 62.5, 5, 156, 3, 48, "glowCool", .1)
    for d in range(4):
        dx = cx - 58.5 + d * 39
        for lv in range(2):
            for k in range(3):
                place_product(["bottle", "can"][lv], ["coral", "blue", "amber", "mint", "plum"][(d * 2 + k + lv) % 5],
                              dx - 11 + k * 11, 67, 8 + lv * 25)
            box("冰箱層板", dx, 67, 6 + lv * 25, 36, 9, 1.6, "metal", .04)
        for e in (-18.5, 18.5):
            box("冰箱門框", dx + e, 73, 4, 2.6, 3, 51, "metal", .08)
        box("冰箱把手", dx + 13.5, 76, 20, 2.2, 3, 19, "dark", .1)
    box("冰箱下框", cx, 72, 0, 160, 6, 5, "metal", .1)

# ---------- 階梯式貨架（與 src/game.js 的 SHELVES 對應） ----------
KINDS = ["chips", "bottle", "carton", "can"]
COLORS = ["coral", "amber", "blue", "mint", "cream", "plum"]
n = 0
for sx, sy in ((32, 192), (587, 192), (32, 318), (587, 318)):
    cx = sx + 90.5
    box("貨架底", cx, sy + 43, 0, 181, 86, 6, "wood", .2)
    box("貨架背板", cx, sy + 5, 5, 177, 5, 46, "trim", .2)
    for side in (sx + 3.5, sx + 177.5):
        for k in range(3):
            box("貨架側板", side, sy + 18 + k * 26, 5, 5, 27, 28 - k * 9, "white", .15)
    for k in range(3):
        yy, zz = sy + 18 + k * 26, 24 - k * 9
        box("貨架層板", cx, yy, zz - 3, 172, 26, 3.4, "white", .1)
        box("價格條", cx, yy + 13, zz - 4, 172, 2, 5, "amber" if k != 1 else "mint", .05)
        kind = KINDS[(n + k) % 4]
        step = 13.4 if kind != "can" else 11.8
        count = int(160 // step)
        for i in range(count):
            if random.random() < .07:
                continue
            place_product(kind, COLORS[(i // 3 + n + k * 2) % 6], cx - (count - 1) * step / 2 + i * step, yy, zz + .5)
    n += 1

# ---------- 裝飾 ----------
for px, py in ((232, 34), (568, 34), (30, 532), (770, 532)):
    at(lathe("花盆", [(7, 0), (9.5, 1), (11, 15), (9.5, 15), (9, 12)], "white", 16), px, py)
    for i in range(9):
        bm = bmesh.new()
        bmesh.ops.create_uvsphere(bm, u_segments=8, v_segments=6, radius=1)
        bmesh.ops.scale(bm, vec=(.28, .12, 1.0), verts=bm.verts)
        bmesh.ops.translate(bm, vec=(0, 0, 1.0), verts=bm.verts)
        leaf = at(obj_from_bm("葉子", bm, "leaf"), px, py, 11)
        leaf.rotation_euler = (.25 + .5 * (i % 3) / 2, 0, i * 2.4)
for k in range(4):
    b = box("購物籃堆", 118, 536, 1 + k * 5, 34, 24, 8, "coral" if k % 2 else "amber", .25)
for i in range(3):
    for j in range(3 - i):
        box("促銷紙箱", 660 + j * 26 + i * 13, 536, 1 + i * 19, 24, 24, 18, ["amber", "wood", "coral"][(i + j) % 3], .1)

# ---------- 小白人 ----------
def blob_chain(points, step=.12):
    out = []
    for (a, ra), (b, rb) in zip(points, points[1:]):
        a, b = Vector(a), Vector(b)
        cnt = max(1, int((b - a).length / step))
        for i in range(cnt + 1):
            t = i / cnt
            out.append((a.lerp(b, t), tuple(ra[k] + (rb[k] - ra[k]) * t for k in range(3))))
    return out


def r3(r):
    return (r, r, r)


def sculpt(name, blobs, tris=1700):
    bm = bmesh.new()
    for c, r in blobs:
        bmesh.ops.create_icosphere(bm, subdivisions=3, radius=1,
                                   matrix=Matrix.Translation(c) @ Matrix.Diagonal((*r, 1)))
    o = obj_from_bm(name, bm, "white", PEOPLE)
    bpy.context.view_layer.objects.active = o
    m = o.modifiers.new("Remesh", "REMESH")
    m.mode = "VOXEL"
    m.voxel_size = .075
    m.use_smooth_shade = True
    s = o.modifiers.new("Smooth", "SMOOTH")
    s.factor, s.iterations = .5, 9
    dg = bpy.context.evaluated_depsgraph_get()
    count = sum(len(p.vertices) - 2 for p in o.evaluated_get(dg).data.polygons)
    d = o.modifiers.new("Decimate", "DECIMATE")
    d.ratio = min(1, tris / count)
    apply_mods(o)
    return o


def apply_mods(o):
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg), depsgraph=dg)
    o.modifiers.clear()
    o.data = me


def ao_values(o, reach, rays=48, ground=True):
    me = o.data
    bvh = BVHTree.FromPolygons([v.co for v in me.vertices], [p.vertices for p in me.polygons])
    dirs = []
    for i in range(rays):
        z = 1 - 2 * (i + .5) / rays
        a = i * 2.399963
        q = math.sqrt(1 - z * z)
        dirs.append(Vector((q * math.cos(a), q * math.sin(a), z)))
    res = []
    for v in me.vertices:
        nrm = v.normal
        start = v.co + nrm * .03
        hit = tot = 0.0
        for d in dirs:
            c = d.dot(nrm)
            if c <= .05:
                continue
            tot += c
            loc, _, _, dist = bvh.ray_cast(start, d, reach)
            if loc is not None:
                hit += c * (1 - dist / reach)
            elif ground and d.z < 0 and start.z / -d.z < reach:
                hit += c * (1 - start.z / -d.z / reach)
        res.append(1 - (hit / tot if tot else 0))
    return res


def paint(o, fn):
    me = o.data
    for a in list(me.color_attributes):
        me.color_attributes.remove(a)
    layer = me.color_attributes.new("Color", "FLOAT_COLOR", "POINT")
    for i, v in enumerate(me.vertices):
        layer.data[i].color = (*fn(i, v.co), 1)
    me.color_attributes.active_color = layer


HEAD = lambda z: [(Vector((0, 0, z)), r3(1.08))]

stand = []
for sg in (-1, 1):
    stand += blob_chain([((sg * .56, -.06, .5), (.5, .56, .5)), ((sg * .54, 0, 1.3), r3(.5)), ((sg * .5, 0, 2.3), r3(.54))])
    stand += blob_chain([((sg * .35, 0, 4.22), r3(.42)), ((sg * .95, 0, 3.98), r3(.5)), ((sg * 1.34, 0, 3.35), r3(.45)), ((sg * 1.5, -.05, 2.05), r3(.41))])
stand += blob_chain([((0, 0, 2.35), (.98, .62, .5)), ((0, 0, 3.1), (.92, .62, .5)), ((0, 0, 3.85), (1.0, .6, .5))])
stand += blob_chain([((0, 0, 4.2), r3(.5)), ((0, 0, 4.8), r3(.42))]) + HEAD(5.68)
human = sculpt("person_stand", stand)
ao = ao_values(human, 2.2)
paint(human, lambda i, p: (1 - smooth(1.75, 2.45, p.z),
                           smooth(.98, 1.2, abs(p.x)) * (1 - smooth(3.5, 4.1, p.z)) if p.z > 1.55 else 0, ao[i]))

sit = []
for sg in (-1, 1):
    sit += blob_chain([((sg * .54, .75, .56), r3(.56)), ((sg * .56, -.6, .52), r3(.54)), ((sg * .57, -2.0, .46), r3(.47))])
    sit += blob_chain([((sg * .35, .95, 2.55), r3(.42)), ((sg * .98, .95, 2.3), r3(.52)), ((sg * 1.42, .95, 1.6), r3(.47)), ((sg * 1.55, .9, .4), r3(.42))])
sit += blob_chain([((0, .95, .62), (.98, .66, .6)), ((0, .95, 1.4), (.94, .64, .5)), ((0, .95, 2.2), (1.02, .6, .5))])
sit += blob_chain([((0, .95, 2.5), r3(.5)), ((0, .95, 3.1), r3(.42))]) + [(Vector((0, .9, 3.98)), r3(1.08))]
sitter = sculpt("person_sit", sit)
ao2 = ao_values(sitter, 2.2)
paint(sitter, lambda i, p: (0, 0, ao2[i]))


# ---------- 配件（座標對齊站立小白人） ----------
def gear(name, parts):
    bpy.ops.object.select_all(action="DESELECT")
    for p in parts:
        apply_mods(p)
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    o = parts[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    o.name = o.data.name = name
    vals = ao_values(o, 1.0, 32, False)
    paint(o, lambda i, p: (vals[i],) * 3)
    return o


def local(o, x, y, z):
    o.location = (x, y, z)
    return o


cap = lathe("帽身", [(11, 0), (11.4, 2.2), (13.6, 6), (13, 8), (7, 9.4), (.5, 9.7)], "navy", 24, GEAR)
local(cap, 0, 0, 5.95)
band = local(lathe("帽圍", [(11.3, 0), (11.7, .3), (11.8, 2), (11.4, 2.3)], "dark", 24, GEAR), 0, 0, 5.93)
bm = bmesh.new()
bmesh.ops.create_uvsphere(bm, u_segments=20, v_segments=8, radius=1)
bmesh.ops.scale(bm, vec=(.98, .72, .1), verts=bm.verts)
brim = local(obj_from_bm("帽簷", bm, "dark", GEAR), 0, -.86, 5.98)
brim.rotation_euler.x = .2
badge = local(harden(obj_from_bm("帽徽", box_bm(.42, .12, .42, .1), "gold", GEAR)), 0, -1.27, 6.42)
badge.rotation_euler.y = math.pi / 4
chest = local(harden(obj_from_bm("胸章", box_bm(.36, .12, .42, .1), "gold", GEAR)), -.46, -.64, 3.7)
belt = lathe("腰帶", [(10.2, 0), (10.4, .3), (10.4, 2), (10.2, 2.3)], "dark", 24, GEAR)
belt.scale.y = .66
local(belt, 0, 0, 2.45)
buckle = local(harden(obj_from_bm("扣環", box_bm(.42, .12, .28, .06), "gold", GEAR)), 0, -.7, 2.57)
gear("gear_guard", [cap, band, brim, badge, chest, belt, buckle])

# 顧客：圍巾＋購物籃
bm = bmesh.new()
R, r, U, V = .66, .25, 22, 8
ring = [[bm.verts.new(((R + r * math.cos(2 * math.pi * j / V)) * math.cos(2 * math.pi * i / U),
                       (R + r * math.cos(2 * math.pi * j / V)) * math.sin(2 * math.pi * i / U) * .92,
                       r * .95 * math.sin(2 * math.pi * j / V))) for j in range(V)] for i in range(U)]
for i in range(U):
    for j in range(V):
        bm.faces.new((ring[i][j], ring[(i + 1) % U][j], ring[(i + 1) % U][(j + 1) % V], ring[i][(j + 1) % V]))
scarf = local(obj_from_bm("圍巾", bm, "amber", GEAR), 0, 0, 4.6)
tail = local(harden(obj_from_bm("圍巾尾", box_bm(.42, .2, 1.35, .09), "amber", GEAR)), .35, .68, 3.95)
tail.rotation_euler.x = .12
parts = [scarf, tail]
bx, by, bz = 1.62, -.62, 1.1
parts.append(local(harden(obj_from_bm("籃底", box_bm(1.0, 1.5, .1, .04), "coral", GEAR)), bx, by, bz))
for dx, dy, wx, wy in ((-.5, 0, .1, 1.6), (.5, 0, .1, 1.6), (0, -.75, 1.0, .1), (0, .75, 1.0, .1)):
    parts.append(local(harden(obj_from_bm("籃邊", box_bm(wx, wy, .75, .04), "coral", GEAR)), bx + dx, by + dy, bz + .36))
for dx, dy, wx, wy in ((-.5, 0, .2, 1.74), (.5, 0, .2, 1.74), (0, -.75, 1.2, .2), (0, .75, 1.2, .2)):
    parts.append(local(harden(obj_from_bm("籃緣", box_bm(wx, wy, .14, .05), "white", GEAR)), bx + dx, by + dy, bz + .76))
parts.append(local(harden(obj_from_bm("籃內商品", box_bm(.5, .5, .9, .06), "blue", GEAR)), bx - .15, by - .3, bz + .5))
parts.append(local(harden(obj_from_bm("籃內商品", box_bm(.45, .5, .7, .06), "cream", GEAR)), bx + .1, by + .32, bz + .5))
gear("gear_player", parts)

# ---------- 儲存可編輯原始檔（配件與人物排在商店前方方便檢視） ----------
show = [("person_stand", -6), ("person_sit", 0), ("gear_guard", 6), ("gear_player", 12)]
for nme, x in show:
    bpy.data.objects[nme].location = (x, -36, 0)
sun = bpy.data.objects.new("Sun", bpy.data.lights.new("Sun", "SUN"))
sun.data.energy, sun.data.angle = 2.6, .25
sun.rotation_euler = (.65, .35, .3)
scene.collection.objects.link(sun)
cam = bpy.data.objects.new("Camera", bpy.data.cameras.new("Camera"))
cam.location, cam.rotation_euler = (0, -95, 100), (.76, 0, 0)
cam.data.lens = 50
cam.data.clip_end = 1000
scene.collection.objects.link(cam)
scene.camera = cam
scene.world = bpy.data.worlds.new("World")
scene.world.use_nodes = True
scene.world.node_tree.nodes["Background"].inputs[0].default_value = (.75, .85, .85, 1)
scene.world.node_tree.nodes["Background"].inputs[1].default_value = .6
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT, "art", "mingxi-store.blend"), compress=True)

if os.environ.get("PREVIEW"):
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 24
    scene.render.resolution_x, scene.render.resolution_y = 1400, 1000
    scene.render.filepath = os.environ["PREVIEW"]
    bpy.ops.render.render(write_still=True)

# ---------- 匯出：合併商店並烘焙頂點 AO ----------
for nme, _ in show:
    bpy.data.objects[nme].location = (0, 0, 0)
objs = list(STORE.objects)
bpy.ops.object.select_all(action="DESELECT")
for o in objs:
    if o.modifiers or o.data.users > 1:
        apply_mods(o)
    o.select_set(True)
bpy.context.view_layer.objects.active = objs[0]
bpy.ops.object.join()
store = objs[0]
store.name = store.data.name = "store"
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
vals = ao_values(store, 4.0, 28, False)
paint(store, lambda i, p: (.25 + .75 * vals[i],) * 3)
bpy.ops.object.select_all(action="DESELECT")
for nme in ["store"] + [s[0] for s in show]:
    bpy.data.objects[nme].select_set(True)
bpy.ops.export_scene.gltf(filepath=os.path.join(ROOT, "assets", "models.glb"), export_format="GLB",
                          use_selection=True, export_yup=True, export_apply=True, export_texcoords=False,
                          export_vertex_color="ACTIVE", export_all_vertex_colors=False,
                          export_active_vertex_color_when_no_material=True, export_animations=False)
for nme in ["store"] + [s[0] for s in show]:
    me = bpy.data.objects[nme].data
    print(nme, "verts", len(me.vertices), "tris", sum(len(p.vertices) - 2 for p in me.polygons), "mats", len(me.materials))
