# Monster Munch City — item collection expansion (Oct 2026): 41 NEW items (19 food, 22 non-food).
# Exec'd AFTER the shared library part of items_build_r6.py (geometry helpers, mat(), Item, SUB1/SUB2/BEV/SOLID).
# Same conventions as the original 33: Blender 5.x, Z-up, metres, real-world size, an empty root at the bottom-centre,
# PBR colour materials only (no textures), modifiers applied on export, ≤ 4,000 triangles per item.
import bpy, bmesh, math, random
from mathutils import Vector as V, Matrix, noise

EXPANSION = []          # (id, category, builder)
def xitem(iid, category):
    def deco(fn):
        EXPANSION.append((iid, category, fn)); return fn
    return deco

def XF():
    return dict(
        pine=mat('XF_Pineapple', '#e8a43a', 0.6), pine_dark=mat('XF_PineappleDark', '#a8682a', 0.75), pine_leaf=mat('XF_PineLeaf', '#3f9a47', 0.55),
        grape=mat('XF_Grape', '#7b3b9e', 0.25, coat=0.5), grape_stem=mat('XF_GrapeStem', '#7a5a33', 0.8),
        broc=mat('XF_Broccoli', '#3d8f3a', 0.75), broc_dark=mat('XF_BroccoliDark', '#2c6f2e', 0.8), broc_stalk=mat('XF_BroccoliStalk', '#9fcd6b', 0.6),
        corn=mat('XF_Corn', '#ffd23f', 0.35, coat=0.2), husk=mat('XF_Husk', '#9cc95a', 0.65),
        croissant=mat('XF_Croissant', '#dd963c', 0.5, coat=0.25), croissant_dark=mat('XF_CroissantDark', '#b46f26', 0.6),
        pear=mat('XF_Pear', '#c4d34a', 0.45, coat=0.15), pear_blush=mat('XF_PearBlush', '#e0a43f', 0.5),
        stem=mat('XF_Stem', '#6b4527', 0.8), leaf=mat('XF_Leaf', '#4fae3a', 0.55, sheen=0.2),
        bun=mat('XF_HotDogBun', '#e2a35a', 0.6, coat=0.1), sausage=mat('XF_Sausage', '#c0472e', 0.35, coat=0.3), mustard=mat('XF_Mustard', '#f2c51b', 0.4),
        fry=mat('XF_Fry', '#f6c650', 0.6), fry_tip=mat('XF_FryTip', '#d99a35', 0.65), carton=mat('XF_CartonRed', '#d9262c', 0.45), carton_band=mat('XF_CartonYellow', '#ffd23a', 0.45),
        pancake=mat('XF_Pancake', '#e3a85a', 0.6), pancake_edge=mat('XF_PancakeEdge', '#c98a3f', 0.65), syrup=mat('XF_Syrup', '#8a4513', 0.08, coat=1.0, alpha=0.9),
        butter=mat('XF_ButterPat', '#f8e08c', 0.35), plate=mat('XF_Plate', '#f6f6f2', 0.2, coat=0.6),
        cherry=mat('XF_Cherry', '#b3121f', 0.15, coat=0.7),
        rice=mat('XF_Rice', '#f7f4ec', 0.75), nori=mat('XF_Nori', '#1f3a2a', 0.55), salmon=mat('XF_Salmon', '#ff8a5c', 0.35, coat=0.2), cucumber=mat('XF_Cucumber', '#79c255', 0.45),
        tortilla=mat('XF_Tortilla', '#ecd29b', 0.75), tortilla_spot=mat('XF_TortillaSpot', '#c99a57', 0.8), foil=mat('XF_Foil', '#cfd4d9', 0.25, metal=0.9),
        beans=mat('XF_Beans', '#6b3a2a', 0.6), lettuce=mat('XF_Lettuce', '#6cc240', 0.5), tomato=mat('XF_Tomato', '#e3352f', 0.35, coat=0.25), cheese=mat('XF_Cheese', '#ffb81e', 0.45),
        meat=mat('XF_TacoMeat', '#7a3f22', 0.85),
        waffle=mat('XF_Waffle', '#e0a24c', 0.6), waffle_dark=mat('XF_WaffleDark', '#bf7f30', 0.65),
        pretzel=mat('XF_Pretzel', '#9a5a26', 0.35, coat=0.35), salt=mat('XF_Salt', '#ffffff', 0.4),
        bucket_red=mat('XF_BucketRed', '#e0262f', 0.45), bucket_white=mat('XF_BucketWhite', '#fbf7ef', 0.5), popcorn=mat('XF_Popcorn', '#fff3d1', 0.8), popcorn_butter=mat('XF_PopcornButter', '#f7d77a', 0.75),
        avo_skin=mat('XF_AvocadoSkin', '#2e4a1f', 0.7), avo_flesh=mat('XF_AvocadoFlesh', '#c8de6a', 0.45), avo_rim=mat('XF_AvocadoRim', '#7fb83e', 0.5), pit=mat('XF_AvocadoPit', '#7b4a26', 0.35, coat=0.3),
        shell=mat('XF_TacoShell', '#f2b64a', 0.6),
        dough=mat('XF_Doughnut', '#dfa25a', 0.65), icing=mat('XF_IcingPink', '#ff8fbf', 0.25, coat=0.4), spr_a=mat('XF_SprinkleA', '#5ec8f2', 0.4), spr_b=mat('XF_SprinkleB', '#fff06a', 0.4), spr_c=mat('XF_SprinkleC', '#ffffff', 0.4),
        egg=mat('XF_EggShell', '#f6efe3', 0.55),
    )

def XN():
    return dict(
        sole=mat('XN_SoleWhite', '#f4f4f2', 0.6), upper=mat('XN_SneakerBlue', '#2f6fe0', 0.55), accent=mat('XN_SneakerOrange', '#ff8a2a', 0.5), lace=mat('XN_Lace', '#fdfdfd', 0.7),
        canopy=mat('XN_UmbrellaTeal', '#14a0a8', 0.45), canopy_band=mat('XN_UmbrellaBand', '#ffd23a', 0.45), shaft=mat('XN_Chrome', '#c9ccd1', 0.25, metal=1.0), handle=mat('XN_HandleBlack', '#1f1f22', 0.4),
        ball_w=mat('XN_BallWhite', '#f7f7f7', 0.45, coat=0.3), ball_b=mat('XN_BallBlack', '#1b1b1d', 0.45, coat=0.3),
        wood=mat('XN_Wood', '#c48a4e', 0.75), steel=mat('XN_Steel', '#a9afb6', 0.3, metal=1.0), steel_dark=mat('XN_SteelDark', '#6e747b', 0.35, metal=1.0),
        brush_handle=mat('XN_BrushHandle', '#2fb6e0', 0.25, coat=0.6), bristle=mat('XN_Bristle', '#ffffff', 0.6), bristle_b=mat('XN_BristleBlue', '#7fc7ff', 0.6), grip=mat('XN_GripLime', '#9fe04a', 0.6),
        frame=mat('XN_FrameBlack', '#18181b', 0.25, coat=0.6), lens=mat('XN_LensDark', '#203047', 0.05, coat=1.0, alpha=0.85),
        pack=mat('XN_BackpackRed', '#e2403a', 0.75), pack_dark=mat('XN_BackpackDark', '#2d3a4a', 0.75), zip=mat('XN_Zipper', '#c9ccd1', 0.3, metal=0.9),
        handle_or=mat('XN_HandleOrange', '#ff7a1a', 0.35, coat=0.4),
        phone=mat('XN_PhoneBody', '#2a2d34', 0.3, coat=0.6), screen=mat('XN_Screen', '#3c7cf0', 0.08, coat=1.0, emit='#3c7cf0', emit_strength=0.4), cam=mat('XN_CameraLens', '#0c0c0e', 0.1, coat=1.0),
        hp=mat('XN_HeadphoneBody', '#f2f2f4', 0.35, coat=0.4), hp_cush=mat('XN_HeadphoneCushion', '#3a3d45', 0.8), hp_accent=mat('XN_HeadphoneAccent', '#ff4f86', 0.4),
        torch=mat('XN_TorchBody', '#ffcd22', 0.4, coat=0.3), torch_head=mat('XN_TorchHead', '#2a2d34', 0.35), torch_lens=mat('XN_TorchLens', '#fff6c9', 0.05, coat=1.0, emit='#fff1a6', emit_strength=0.6),
        brass=mat('XN_Brass', '#d5a63c', 0.3, metal=1.0),
        car=mat('XN_ToyCarRed', '#e8262f', 0.2, coat=0.8), car_glass=mat('XN_ToyCarGlass', '#9fd6ef', 0.08, coat=1.0), tyre=mat('XN_Tyre', '#232325', 0.7), hub=mat('XN_Hub', '#d9dce0', 0.3, metal=0.9),
        clock=mat('XN_ClockBlue', '#2d7de0', 0.3, coat=0.5), clock_face=mat('XN_ClockFace', '#fbfaf5', 0.4), clock_hand=mat('XN_ClockHand', '#1b1b1d', 0.4),
        boot=mat('XN_BootYellow', '#ffcc1c', 0.25, coat=0.6), boot_sole=mat('XN_BootSole', '#3a3328', 0.8),
        line=mat('XN_FishingLine', '#e8f3ff', 0.3), bob_r=mat('XN_BobberRed', '#e3262f', 0.2, coat=0.6), bob_w=mat('XN_BobberWhite', '#fafafa', 0.2, coat=0.6),
        duck=mat('XN_DuckYellow', '#ffd21f', 0.2, coat=0.6), beak=mat('XN_DuckBeak', '#ff8a1a', 0.25, coat=0.6), eye=mat('XN_EyeBlack', '#121214', 0.1, coat=1.0),
        robot=mat('XN_RobotSilver', '#b9c2cc', 0.3, metal=0.6), robot_blue=mat('XN_RobotBlue', '#2f80ed', 0.3, coat=0.4), robot_light=mat('XN_RobotLight', '#ff4f4f', 0.2, emit='#ff4f4f', emit_strength=0.8),
        magnet=mat('XN_MagnetRed', '#d9232d', 0.3, coat=0.4),
        hairbrush=mat('XN_HairbrushPurple', '#8a5cf0', 0.3, coat=0.5), pad=mat('XN_BrushPad', '#2b2b30', 0.8), pin=mat('XN_BrushPin', '#f2f2f2', 0.5),
        tennis=mat('XN_TennisFelt', '#d6f03a', 1.0, sheen=1.0), tennis_seam=mat('XN_TennisSeam', '#ffffff', 0.9, sheen=0.6),
    )

def lumpy(bm, r, amp, seed, u=14, v=10, c=(0, 0, 0)):
    vs = bm_sphere(bm, r, u, v, c)
    cc = V(c)
    deform(bm, lambda p: cc + (p - cc) * (1 + amp * nz(p, 40, seed)), vs)
    return vs

def ring_tube(bm, R, r, z=0.0, seg=32, tseg=10, c=(0, 0, 0), start=0.0, end=TAU, closed=True):
    n = seg + (0 if closed else 1)
    pts = [V((c[0] + R * math.cos(start + (end - start) * i / seg), c[1] + R * math.sin(start + (end - start) * i / seg), c[2] + z)) for i in range(n)]
    if closed: pts.append(pts[0].copy())
    return bm_tube(bm, pts, [r] * len(pts), tseg, cap=not closed)

def rounded_rect(w, d, rr, n=6):
    """2D rounded rectangle polygon (x, y)."""
    pts = []
    for cx, cy, a0 in ((w / 2 - rr, d / 2 - rr, 0), (-w / 2 + rr, d / 2 - rr, 90), (-w / 2 + rr, -d / 2 + rr, 180), (w / 2 - rr, -d / 2 + rr, 270)):
        for k in range(n + 1):
            a = D(a0 + 90 * k / n); pts.append((cx + rr * math.cos(a), cy + rr * math.sin(a)))
    return pts


def open_tube(bm, r0, r1, z0, z1, seg=24, sx=1.0, sy=1.0, bottom=False):
    """open-ended (optionally bottom-capped) tapered tube along Z — for cartons, buckets, sleeves."""
    a = [bm.verts.new((r0 * math.cos(TAU * k / seg) * sx, r0 * math.sin(TAU * k / seg) * sy, z0)) for k in range(seg)]
    b = [bm.verts.new((r1 * math.cos(TAU * k / seg) * sx, r1 * math.sin(TAU * k / seg) * sy, z1)) for k in range(seg)]
    for k in range(seg): bm.faces.new((a[k], a[(k + 1) % seg], b[(k + 1) % seg], b[k]))
    if bottom: bm.faces.new(list(reversed(a)))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return a + b

# =============================================================================================== FOOD (19)
@xitem('pineapple', 'food')
def pineapple():
    it = Item('pineapple', 'food'); n = XF()
    bm = bmesh.new()
    bm_lathe(bm, [(0, 0), (0.035, 0.002), (0.05, 0.02), (0.057, 0.06), (0.056, 0.1), (0.047, 0.135), (0.032, 0.152), (0, 0.156)], 48,
             lambda th, h, r: 1 + 0.03 * (0.5 + 0.5 * math.cos(th * 9 + h * 120)) * (0.5 + 0.5 * math.cos(th * 9 - h * 120)))
    subdivide(bm, 1)
    def dia(f):   # diamond lattice: darker grooves between the raised "eyes"
        c = f.calc_center_median(); th = math.atan2(c.y, c.x); h = c.z
        u = math.cos(th * 9 + h * 120); v = math.cos(th * 9 - h * 120)
        return 1 if min(abs(u), abs(v)) < 0.22 and 0.008 < h < 0.15 else 0
    it.part('body', bm, [n['pine'], n['pine_dark']], [], face_mat=dia)
    bm = bmesh.new(); random.seed(31)
    for k in range(14):
        a = TAU * k / 14 + random.uniform(-0.1, 0.1); tilt = random.uniform(0.25, 0.75) if k % 2 else random.uniform(0.05, 0.35)
        L = random.uniform(0.07, 0.11); d = V((math.cos(a) * math.sin(tilt), math.sin(a) * math.sin(tilt), math.cos(tilt)))
        p0 = V((0, 0, 0.148)); pts = [p0 + d * L * t for t in (0, 0.33, 0.66, 1.0)]
        pts[3] += V((math.cos(a), math.sin(a), 0)) * 0.012
        bm_tube(bm, pts, [0.009, 0.008, 0.005, 0.0008], 6, ry=[0.0018, 0.0016, 0.0012, 0.0004])
    it.part('crown', bm, n['pine_leaf'], [])
    return it.finish()

@xitem('grapes', 'food')
def grapes():
    it = Item('grapes', 'food'); n = XF()
    bm = bmesh.new(); random.seed(5); placed = []
    for layer in range(6):
        z = 0.012 + layer * 0.016; R = 0.006 + layer * 0.0062; cnt = 1 + layer * 2
        for k in range(cnt):
            a = TAU * k / cnt + layer * 0.5; c = (R * math.cos(a) + random.uniform(-0.002, 0.002), R * math.sin(a) + random.uniform(-0.002, 0.002), z)
            bm_sphere(bm, (0.0105, 0.0105, 0.012), 12, 8, c); placed.append(c)
    it.part('grapes', bm, n['grape'], [], smooth=True)
    bm = bmesh.new()
    bm_tube(bm, curve_pts((0, 0, 0.09), (0.006, 0.002, 0.118), (0.004, 0, 0.004), 6), [0.0028, 0.0026, 0.0024, 0.0022, 0.002, 0.0018], 6)
    for k in range(4):
        a = k * TAU / 4; bm_tube(bm, [(0, 0, 0.09), (0.012 * math.cos(a), 0.012 * math.sin(a), 0.084)], [0.0016, 0.0012], 5)
    it.part('stem', bm, n['grape_stem'], [])
    bm = bmesh.new(); vs = bm_sphere(bm, (0.026, 0.02, 0.0016), 14, 6)
    deform(bm, lambda p: (p.x, p.y, p.z + 0.25 * (p.x * p.x + p.y * p.y) / 0.02), vs)
    it.part('leaf', bm, n['leaf'], [SUB1], loc=(0.02, 0.006, 0.112), rot=(D(12), D(-20), D(30)))
    return it.finish()

@xitem('broccoli', 'food')
def broccoli():
    it = Item('broccoli', 'food'); n = XF()
    bm = bmesh.new(); bm_lathe(bm, [(0, 0), (0.017, 0), (0.016, 0.03), (0.014, 0.055), (0.022, 0.075), (0, 0.08)], 20)
    it.part('stalk', bm, n['broc_stalk'], [SUB1])
    bm = bmesh.new(); random.seed(9)
    for k in range(13):
        a = random.uniform(0, TAU); rr = 0.0 if k == 0 else random.uniform(0.02, 0.042); r = random.uniform(0.018, 0.026)
        z = 0.095 - rr * 0.45 + random.uniform(-0.004, 0.004)
        lumpy(bm, r, 0.18, k * 3.1, 12, 9, (rr * math.cos(a), rr * math.sin(a), z))
    it.part('florets', bm, [n['broc'], n['broc_dark']], [], face_mat=lambda f: 1 if nz(f.calc_center_median(), 90) > 0.15 else 0)
    return it.finish()

@xitem('corn_cob', 'food')
def corn_cob():
    it = Item('corn_cob', 'food'); n = XF()
    bm = bmesh.new()
    bm_lathe(bm, [(0, 0.0), (0.019, 0.006), (0.024, 0.03), (0.024, 0.1), (0.02, 0.15), (0.012, 0.172), (0, 0.176)], 32,
             lambda th, h, r: 1 + 0.11 * max(0.0, math.cos(th * 16)) ** 0.6 * max(0.0, math.cos(h * 560)) ** 0.6)
    subdivide(bm, 1)
    for v in bm.verts: v.co = V((v.co.z, v.co.y, v.co.x))
    it.part('cob', bm, [n['corn'], n['husk']], [], loc=(0.0, 0, 0.026), face_mat=lambda f: 0)
    bm = bmesh.new(); bm_lathe(bm, [(0, -0.03), (0.009, -0.03), (0.011, 0.004), (0, 0.004)], 14)
    for v in bm.verts: v.co = V((v.co.z, v.co.y, v.co.x))
    it.part('stalk', bm, n['husk'], [SUB1], loc=(0, 0, 0.026))
    # three broad husk leaves peeled back from the stalk end, lying along the cob's base
    bm = bmesh.new()
    for k, a in enumerate((D(-130), D(-10), D(110))):
        rows = []
        for i in range(7):
            t = i / 6; x = -0.004 + 0.12 * t; R = 0.0255 + 0.024 * t * t; w = 1.5 * (1 - 0.7 * t ** 1.6)
            row = []
            for j in range(5):
                b = a + w * (j / 4 - 0.5); row.append(bm.verts.new((x, R * math.cos(b), R * math.sin(b))))
            rows.append(row)
        for r0, r1 in zip(rows, rows[1:]):
            for j in range(4): bm.faces.new((r0[j], r0[j + 1], r1[j + 1], r1[j]))
    it.part('husk', bm, n['husk'], [SOLID(0.0015), SUB1], loc=(0, 0, 0.026))
    return it.finish()

@xitem('croissant', 'food')
def croissant():
    it = Item('croissant', 'food'); n = XF()
    pts = [V((0.065 * math.cos(a), 0.065 * math.sin(a) - 0.035, 0.022)) for a in [D(20 + 140 * i / 16) for i in range(17)]]
    radii = [0.006 + 0.024 * math.sin(math.pi * i / 16) ** 0.8 for i in range(17)]
    bm = bmesh.new()
    bm_tube(bm, pts, radii, 20, rmod=lambda th, u: 1 + 0.12 * max(0.0, math.sin(u * math.pi * 9)) , ry=[r * 0.8 for r in radii])
    deform(bm, lambda p: (p.x, p.y, max(p.z, 0.0)))
    it.part('pastry', bm, [n['croissant'], n['croissant_dark']], [SUB1],
            face_mat=lambda f: 1 if math.sin(math.atan2(f.calc_center_median().y + 0.035, f.calc_center_median().x) * 26) > 0.82 else 0)
    return it.finish()

@xitem('pear', 'food')
def pear():
    it = Item('pear', 'food'); n = XF()
    bm = bmesh.new()
    bm_lathe(bm, [(0, 0.004), (0.022, 0.0), (0.036, 0.016), (0.04, 0.036), (0.033, 0.06), (0.022, 0.08), (0.018, 0.098), (0.012, 0.11), (0, 0.114)], 32)
    deform(bm, lambda p: (p.x * (1 + 0.04 * nz(p, 30)), p.y * (1 + 0.04 * nz(p, 30, 2)), p.z))
    it.part('body', bm, n['pear'], [SUB1])
    bm = bmesh.new(); bm_tube(bm, curve_pts((0, 0, 0.108), (0.006, 0.002, 0.135), (0.004, 0, 0.003), 5), [0.0028, 0.0025, 0.0022, 0.002, 0.0018], 6)
    it.part('stem', bm, n['stem'], [])
    bm = bmesh.new(); vs = bm_sphere(bm, (0.018, 0.009, 0.0014), 12, 6)
    it.part('leaf', bm, n['leaf'], [SUB1], loc=(0.016, 0.0, 0.124), rot=(0, D(-25), D(10)))
    return it.finish()

@xitem('hot_dog', 'food')
def hot_dog():
    it = Item('hot_dog', 'food'); n = XF()
    for side in (-1, 1):
        bm = bmesh.new(); bm_lathe(bm, [(0, -0.075), (0.016, -0.072), (0.022, -0.055), (0.023, 0.0), (0.022, 0.055), (0.016, 0.072), (0, 0.075)], 20, axis='X')
        deform(bm, lambda p: (p.x, p.y * 0.85, p.z * 1.05))
        it.part(f'bun_{"l" if side < 0 else "r"}', bm, n['bun'], [SUB1], loc=(0, side * 0.014, 0.022), rot=(D(side * 14), 0, 0))
    bm = bmesh.new(); bm_lathe(bm, [(0, -0.088), (0.009, -0.085), (0.012, -0.075), (0.0125, 0.0), (0.012, 0.075), (0.009, 0.085), (0, 0.088)], 18, axis='X')
    it.part('sausage', bm, n['sausage'], [SUB1], loc=(0, 0, 0.034))
    pts = [V((-0.06 + 0.12 * i / 24, 0.006 * math.sin(i * 1.3), 0.0468 + 0.001 * math.cos(i))) for i in range(25)]
    bm = bmesh.new(); bm_tube(bm, pts, [0.0028] * 25, 8)
    it.part('mustard', bm, n['mustard'], [])
    return it.finish()

@xitem('french_fries', 'food')
def french_fries():
    it = Item('french_fries', 'food'); n = XF()
    bm = bmesh.new(); vs = open_tube(bm, 0.03, 0.039, 0.0, 0.075, 4, bottom=True)
    for v in vs: v.co = Matrix.Rotation(D(45), 3, 'Z') @ v.co; v.co.x *= 1.15; v.co.y *= 0.62
    it.part('carton', bm, n['carton'], [SOLID(0.0015)], smooth=False)
    bm = bmesh.new(); vs = open_tube(bm, 0.0335, 0.0365, 0.028, 0.05, 4)
    for v in vs: v.co = Matrix.Rotation(D(45), 3, 'Z') @ v.co; v.co.x *= 1.15 * 1.01; v.co.y *= 0.62 * 1.01
    it.part('band', bm, n['carton_band'], [SOLID(0.001)], smooth=False)
    bm = bmesh.new(); random.seed(17)
    for k in range(22):
        x = random.uniform(-0.03, 0.03); y = random.uniform(-0.015, 0.015); h = random.uniform(0.06, 0.1)
        tilt_x = random.uniform(-0.25, 0.25); tilt_y = random.uniform(-0.15, 0.15)
        vs = bm_box(bm, 0.0075, 0.0075, h, (0, 0, h / 2))
        R = Matrix.Rotation(tilt_x, 3, 'Y') @ Matrix.Rotation(tilt_y, 3, 'X') @ Matrix.Rotation(random.uniform(0, 1.5), 3, 'Z')
        for v in vs: v.co = R @ v.co + V((x, y, 0.02))
    it.part('fries', bm, [n['fry'], n['fry_tip']], [BEV(0.0012, 1)], smooth=False, face_mat=lambda f: 1 if f.calc_center_median().z > 0.105 else 0)
    return it.finish()

@xitem('pancake_stack', 'food')
def pancake_stack():
    it = Item('pancake_stack', 'food'); n = XF()
    bm = bmesh.new(); bm_lathe(bm, [(0, 0), (0.07, 0), (0.072, 0.004), (0.06, 0.008), (0, 0.008)], 40)
    it.part('plate', bm, n['plate'], [SUB1])
    random.seed(4)
    for k in range(4):
        bm = bmesh.new(); bm_lathe(bm, [(0, 0), (0.05, 0), (0.054, 0.006), (0.051, 0.012), (0, 0.0125)], 36, lambda th, h, r: 1 + 0.025 * nz(V((math.cos(th), math.sin(th), k)), 2))
        it.part(f'pancake_{k}', bm, [n['pancake'], n['pancake_edge']], [SUB1], loc=(random.uniform(-0.003, 0.003), random.uniform(-0.003, 0.003), 0.008 + k * 0.0118),
                face_mat=lambda f: 1 if abs(f.normal.z) < 0.6 else 0)
    bm = bmesh.new(); vs = bm_sphere(bm, (0.045, 0.045, 0.004), 28, 10)
    deform(bm, lambda p: (p.x * (1 + 0.12 * nz(p, 60)), p.y * (1 + 0.12 * nz(p, 60, 3)), p.z), vs)
    it.part('syrup', bm, n['syrup'], [SUB1], loc=(0, 0, 0.0572))
    bm = bmesh.new(); bm_tube(bm, curve_pts((0.044, 0.01, 0.056), (0.053, 0.014, 0.03), (0.006, 0, 0.004), 7), [0.004, 0.0042, 0.0042, 0.004, 0.0038, 0.0036, 0.004], 8)
    it.part('syrup_drip', bm, n['syrup'], [SUB1])
    bm = bmesh.new(); bm_box(bm, 0.018, 0.016, 0.007, (0.004, -0.004, 0.0625))
    it.part('butter', bm, n['butter'], [BEV(0.0015, 2)])
    return it.finish()

@xitem('cherries', 'food')
def cherries():
    it = Item('cherries', 'food'); n = XF()
    bm = bmesh.new()
    for c in ((-0.013, 0, 0.011), (0.013, 0.003, 0.011)):
        vs = bm_sphere(bm, (0.012, 0.0115, 0.011), 18, 12, c)
        deform(bm, lambda p, c=V(c): p - V((0, 0, 0.004 * math.exp(-((p.x - c.x) ** 2 + (p.y - c.y) ** 2) / 0.00003) * (1 if p.z > c.z else 0))), vs)
    it.part('cherries', bm, n['cherry'], [SUB1])
    bm = bmesh.new()
    for c in ((-0.013, 0, 0.02), (0.013, 0.003, 0.02)):
        bm_tube(bm, curve_pts(c, (0.0, 0.002, 0.07), (0.0, 0.0, 0.01), 7), [0.0012] * 7, 6)
    it.part('stems', bm, n['stem'], [])
    bm = bmesh.new(); vs = bm_sphere(bm, (0.017, 0.008, 0.0012), 12, 6)
    it.part('leaf', bm, n['leaf'], [SUB1], loc=(0.012, 0.002, 0.07), rot=(0, D(-30), D(15)))
    return it.finish()

@xitem('sushi_roll', 'food')
def sushi_roll():
    it = Item('sushi_roll', 'food'); n = XF()
    for k, (x, y, ang) in enumerate(((-0.022, 0, 0), (0.022, 0.004, D(20)))):
        bm = bmesh.new(); bm_lathe(bm, [(0, 0), (0.021, 0), (0.021, 0.026), (0, 0.026)], 28)
        it.part(f'nori_{k}', bm, n['nori'], [BEV(0.0012, 2)], loc=(x, y, 0), rot=(0, 0, ang))
        bm = bmesh.new(); bm_lathe(bm, [(0, 0.026), (0.0195, 0.026), (0.019, 0.0285), (0, 0.029)], 28,
                                   lambda th, h, r: 1 + 0.03 * nz(V((math.cos(th) * 3, math.sin(th) * 3, h * 80)), 1))
        it.part(f'rice_{k}', bm, n['rice'], [SUB1], loc=(x, y, 0))
        bm = bmesh.new(); bm_lathe(bm, [(0, 0.028), (0.008, 0.028), (0.0075, 0.031), (0, 0.0315)], 16)
        it.part(f'salmon_{k}', bm, n['salmon'], [SUB1], loc=(x + 0.002, y, 0))
        bm = bmesh.new(); bm_box(bm, 0.0055, 0.006, 0.003, (0, 0, 0.0295))
        it.part(f'cucumber_{k}', bm, n['cucumber'], [BEV(0.001, 1)], loc=(x - 0.008, y + 0.004, 0))
    return it.finish()

@xitem('burrito', 'food')
def burrito():
    it = Item('burrito', 'food'); n = XF()
    prof = [(0, -0.085), (0.02, -0.08), (0.031, -0.06), (0.033, 0.0), (0.032, 0.05), (0.031, 0.072), (0.0, 0.073)]
    bm = bmesh.new(); bm_lathe(bm, prof, 28)
    for v in bm.verts: v.co = V((v.co.z, v.co.y, v.co.x * 0.86))
    deform(bm, lambda p: (p.x, p.y * (1 + 0.04 * nz(p, 30)), p.z * (1 + 0.04 * nz(p, 30, 5))))
    it.part('tortilla', bm, [n['tortilla'], n['tortilla_spot']], [SUB1], loc=(0, 0, 0.029),
            face_mat=lambda f: 1 if nz(f.calc_center_median(), 220) > 0.5 else 0)
    # crinkled foil around the back half (where you would hold it)
    bm = bmesh.new(); vs = open_tube(bm, 0.0345, 0.0355, -0.088, -0.005, 28, bottom=True)
    for v in vs: v.co = V((v.co.z, v.co.y, v.co.x * 0.88))
    subdivide(bm, 2)
    deform(bm, lambda p: (p.x, p.y * (1 + 0.06 * nz(p, 160)), p.z * (1 + 0.06 * nz(p, 160, 4))))
    it.part('foil', bm, n['foil'], [SOLID(0.0008)], smooth=False, loc=(0, 0, 0.029))
    # the bitten/open front end shows the filling
    bm = bmesh.new(); random.seed(3)
    for k in range(22):
        a = random.uniform(0, TAU); r = random.uniform(0.002, 0.024)
        bm_sphere(bm, (0.0055 if k % 4 == 0 else 0.0042), 8, 6, (0.072 + random.uniform(-0.002, 0.004), r * math.cos(a), r * math.sin(a) * 0.86))
    it.part('filling', bm, [n['rice'], n['beans'], n['lettuce'], n['tomato']], [], loc=(0, 0, 0.029),
            face_mat=lambda f: int(abs(f.calc_center_median().y * 977 + f.calc_center_median().z * 613)) % 4)
    return it.finish()

@xitem('waffle', 'food')
def waffle():
    it = Item('waffle', 'food'); n = XF()
    bm = bmesh.new(); bm_lathe(bm, [(0, 0), (0.058, 0), (0.06, 0.006), (0.058, 0.012), (0, 0.012)], 40)
    it.part('base', bm, n['waffle'], [SUB1])
    bm = bmesh.new()
    for i in range(-5, 6):
        x = i * 0.0105
        half = math.sqrt(max(0.0, 0.054 ** 2 - x * x))
        if half < 0.006: continue
        bm_box(bm, 0.0035, 2 * half, 0.006, (x, 0, 0.0135)); bm_box(bm, 2 * half, 0.0035, 0.006, (0, x, 0.0135))
    it.part('grid', bm, n['waffle_dark'], [BEV(0.0012, 1)])
    bm = bmesh.new(); bm_box(bm, 0.016, 0.014, 0.006, (0.006, 0.004, 0.0195)); it.part('butter', bm, n['butter'], [BEV(0.0015, 2)])
    return it.finish()

@xitem('pretzel', 'food')
def pretzel():
    it = Item('pretzel', 'food'); n = XF()
    # classic knot (top view): tail on the left of the loop → down to the twist → up to the loop's right foot →
    # around the top → the loop's left foot → back down through the twist → tail on the right of the loop
    ctrl = [(-0.024, -0.03), (-0.012, -0.012), (0.0, 0.004), (0.016, 0.022), (0.036, 0.042), (0.054, 0.025), (0.052, -0.012), (0.03, -0.04),
            (0.0, -0.048), (-0.03, -0.04), (-0.052, -0.012), (-0.054, 0.025), (-0.036, 0.042), (-0.016, 0.022), (0.0, 0.004), (0.012, -0.012), (0.024, -0.03)]
    from mathutils import geometry
    pts = []
    for i in range(len(ctrl) - 1):
        p0 = V((*ctrl[max(i - 1, 0)], 0)); p1 = V((*ctrl[i], 0)); p2 = V((*ctrl[i + 1], 0)); p3 = V((*ctrl[min(i + 2, len(ctrl) - 1)], 0))
        for t in (0, 0.34, 0.67):
            t2, t3 = t * t, t * t * t
            pts.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3))
    pts.append(V((*ctrl[-1], 0)))
    N_ = len(pts)
    for i, p in enumerate(pts):   # lift the rope where it crosses itself (over/under at the twist)
        u = i / (N_ - 1); p.z = 0.0105 + 0.0095 * math.exp(-((u - 0.125) / 0.045) ** 2) + 0.004 * math.exp(-((u - 0.06) / 0.05) ** 2) + 0.004 * math.exp(-((u - 0.94) / 0.05) ** 2)
    radii = [0.0075 + 0.0025 * math.sin(math.pi * i / (N_ - 1)) for i in range(N_)]
    bm = bmesh.new(); bm_tube(bm, pts, radii, 12, cap=True)
    it.part('dough', bm, n['pretzel'], [SUB1])
    bm = bmesh.new(); random.seed(8)
    for k in range(36):
        i = random.randrange(0, N_); p = pts[i]
        bm_box(bm, 0.0022, 0.0022, 0.0018, (p.x + random.uniform(-0.003, 0.003), p.y + random.uniform(-0.003, 0.003), p.z + radii[i] * 0.95))
    it.part('salt', bm, n['salt'], [], smooth=False)
    return it.finish()

@xitem('popcorn_bucket', 'food')
def popcorn_bucket():
    it = Item('popcorn_bucket', 'food'); n = XF()
    bm = bmesh.new(); bm_lathe(bm, [(0, 0), (0.038, 0), (0.05, 0.12)], 24, caps=False)
    bm.faces.new([v for v in bm.verts if v.co.z < 0.001 and v.co.length > 0.001][::-1]) if False else None
    it.part('bucket', bm, [n['bucket_red'], n['bucket_white']], [SOLID(0.0016)], smooth=False,
            face_mat=lambda f: (int((math.atan2(f.calc_center_median().y, f.calc_center_median().x) + math.pi) / TAU * 12)) % 2)
    bm = bmesh.new(); random.seed(12)
    for k in range(46):
        a = random.uniform(0, TAU); r = random.uniform(0, 0.044) ** 0.9; z = 0.112 + 0.03 * (1 - (r / 0.05) ** 2) + random.uniform(-0.004, 0.006)
        lumpy(bm, random.uniform(0.0075, 0.0105), 0.45, k * 1.7, 8, 6, (r * math.cos(a), r * math.sin(a), z))
    it.part('popcorn', bm, [n['popcorn'], n['popcorn_butter']], [], face_mat=lambda f: 1 if nz(f.calc_center_median(), 200) > 0.3 else 0)
    return it.finish()

@xitem('avocado', 'food')
def avocado():
    it = Item('avocado', 'food'); n = XF()
    # half an avocado lying cut-side up: a pear-shaped bowl of dark skin, pale-green flesh face, brown pit in the hollow
    prof = [(0, 0), (0.026, 0.004), (0.036, 0.022), (0.035, 0.045), (0.027, 0.07), (0.017, 0.085), (0, 0.093)]
    bm = bmesh.new(); bm_lathe(bm, prof, 32)
    for v in bm.verts: v.co = V((v.co.z - 0.046, v.co.y, -abs(v.co.x) * 0.95 if v.co.x < 0 else -abs(v.co.x) * 0.95))
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    it.part('skin', bm, n['avo_skin'], [SUB1], loc=(0, 0, 0.034))
    face = [(prof[i][1] - 0.046, prof[i][0]) for i in range(len(prof))] + [(prof[i][1] - 0.046, -prof[i][0]) for i in reversed(range(1, len(prof) - 1))]
    bm = bmesh.new(); bm_prism(bm, face, -0.002, 0.0)
    it.part('flesh', bm, [n['avo_flesh'], n['avo_rim']], [], smooth=False, loc=(0, 0, 0.034),
            face_mat=lambda f: 1 if abs(f.normal.z) < 0.5 else 0)
    bm = bmesh.new(); bm_lathe(bm, [(0, -0.0035), (0.0125, -0.0035), (0.0135, 0.0), (0.0125, 0.0035), (0, 0.0035)], 24)
    for v in bm.verts: v.co.z *= 1.0
    it.part('flesh_ring', bm, n['avo_rim'], [SUB1], loc=(0.004, 0, 0.0345))
    bm = bmesh.new(); bm_sphere(bm, (0.0145, 0.013, 0.0125), 18, 12)
    deform(bm, lambda p: (p.x, p.y, max(p.z, -0.004)))
    it.part('pit', bm, n['pit'], [SUB1], loc=(0.004, 0, 0.0365))
    return it.finish()

@xitem('taco', 'food')
def taco():
    it = Item('taco', 'food'); n = XF()
    bm = bmesh.new(); R = 0.065
    rows = []
    for i in range(17):
        a = math.pi * i / 16; ring = []
        for j in range(11):
            y = -0.045 + 0.09 * j / 10; rr = R * math.sqrt(max(0.0, 1 - (y / 0.05) ** 2))
            ring.append(bm.verts.new((rr * math.cos(a) * 0.55, y, rr * (1 - math.sin(a)) * 0.0 + rr * math.sin(a) * 0.0 + (R - rr) * 0 + rr * (1 - math.sin(a)) )))
        rows.append(ring)
    for a_, b_ in zip(rows, rows[1:]):
        for j in range(10): bm.faces.new((a_[j], a_[j + 1], b_[j + 1], b_[j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for v in bm.verts: v.co.z = max(v.co.z, 0.0)
    it.part('shell', bm, n['shell'], [SOLID(0.003), SUB1])
    bm = bmesh.new(); random.seed(14)
    for k in range(30):
        y = random.uniform(-0.035, 0.035); x = random.uniform(-0.016, 0.016); z = 0.045 + random.uniform(-0.004, 0.012) - 4 * y * y
        mi = k % 4; r = (0.006, 0.0065, 0.004, 0.0035)[mi]
        lumpy(bm, r, 0.3, k, 8, 6, (x, y, z))
    it.part('filling', bm, [n['meat'], n['lettuce'], n['tomato'], n['cheese']], [], face_mat=lambda f: int(abs(f.calc_center_median().y * 1777)) % 4)
    return it.finish()

@xitem('doughnut', 'food')
def doughnut():
    it = Item('doughnut', 'food'); n = XF()
    def torus(rr):
        bm = bmesh.new(); bmesh.ops.create_circle(bm, cap_ends=False, radius=rr, segments=18)
        for v in bm.verts: v.co = V((v.co.x + 0.03, 0.0, v.co.y))
        bmesh.ops.spin(bm, geom=bm.verts[:] + bm.edges[:], angle=TAU, steps=36, axis=(0, 0, 1), cent=(0, 0, 0))
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6); bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        return bm
    bm = torus(0.017); deform(bm, lambda p: (p.x, p.y, p.z * 0.85 + 0.0145))
    it.part('dough', bm, n['dough'], [SUB1])
    bm = torus(0.0176)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z < -0.003 - 0.0025 * math.sin(math.atan2(v.co.y, v.co.x) * 9)], context='VERTS')
    deform(bm, lambda p: (p.x, p.y, p.z * 0.85 + 0.0152))
    it.part('icing', bm, n['icing'], [SUB1])
    bm = bmesh.new(); random.seed(22)
    for k in range(40):
        a = random.uniform(0, TAU); r = 0.03 + random.uniform(-0.012, 0.012); h = 0.0152 + 0.0176 * 0.85 * math.sqrt(max(0.0, 1 - ((r - 0.03) / 0.0176) ** 2)) + 0.0006
        vs = bm_box(bm, 0.0045, 0.0013, 0.0012, (0, 0, 0)); Rm = Matrix.Rotation(random.uniform(0, TAU), 3, 'Z')
        for v in vs: v.co = Rm @ v.co + V((r * math.cos(a), r * math.sin(a), h))
    it.part('sprinkles', bm, [n['spr_a'], n['spr_b'], n['spr_c']], [], smooth=False, face_mat=lambda f: (f.index // 6) % 3)
    return it.finish()

@xitem('egg', 'food')
def egg():
    it = Item('egg', 'food'); n = XF()
    bm = bmesh.new(); bm_lathe(bm, [(0, 0), (0.014, 0.002), (0.0215, 0.012), (0.0225, 0.025), (0.019, 0.042), (0.012, 0.053), (0, 0.057)], 32)
    deform(bm, lambda p: (p.x, p.y, p.z))
    it.part('shell', bm, n['egg'], [SUB1])
    return it.finish()

# =============================================================================================== NON-FOOD (22)
@xitem('sneaker', 'non_food')
def sneaker():
    it = Item('sneaker', 'non_food'); n = XN()
    # footprint (x = heel→toe), thicker rubber sole, high padded collar at the heel, low rounded toe box
    def foot(t):   # t in [0, 1) around the outline
        a = TAU * t; x = 0.135 * math.cos(a); y = (0.046 if x > 0 else 0.038) * math.sin(a) * (1 - 0.15 * max(0.0, x / 0.135) ** 4)
        return x, y
    sole = [foot(i / 48) for i in range(48)]
    bm = bmesh.new(); bm_prism(bm, sole, 0.0, 0.024)
    deform(bm, lambda p: (p.x, p.y, p.z + (0.012 * max(0.0, (p.x - 0.09) / 0.045) ** 2 if p.z > 0.01 else 0.01 * max(0.0, (p.x - 0.1) / 0.035) ** 2)))
    it.part('sole', bm, n['sole'], [BEV(0.004, 3)])
    bm = bmesh.new(); rings = []
    for j in range(9):       # stacked outlines shrinking upward → the upper
        v = j / 8; ring = []
        for i in range(40):
            x, y = foot(i / 40)
            top = 0.024 + (0.09 - 0.06 * max(0.0, min(1.0, (x + 0.06) / 0.17))) * v      # tall at the heel, low at the toe
            sx = 1 - 0.18 * v * v * (1 if x > -0.02 else 0.4); sy = 1 - 0.35 * v * v
            ring.append(bm.verts.new((x * sx, y * sy, top)))
        rings.append(ring)
    for a_, b_ in zip(rings, rings[1:]):
        for i in range(40): bm.faces.new((a_[i], a_[(i + 1) % 40], b_[(i + 1) % 40], b_[i]))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    def collar(f):
        c = f.calc_center_median(); return 1 if c.x < -0.03 and c.z > 0.095 else (2 if abs(c.y) > 0.03 and -0.05 < c.x < 0.07 and 0.035 < c.z < 0.06 else 0)
    it.part('upper', bm, [n['upper'], n['sole'], n['accent']], [SUB1], face_mat=collar)
    bm = bmesh.new()
    for k in range(5):
        x = 0.05 - k * 0.019; z = 0.024 + (0.09 - 0.06 * max(0.0, min(1.0, (x + 0.06) / 0.17))) + 0.002
        bm_tube(bm, [(x, -0.018, z), (x + 0.004, 0.0, z + 0.003), (x, 0.018, z)], [0.0022] * 3, 6)
    it.part('laces', bm, n['lace'], [])
    return it.finish()

@xitem('umbrella', 'non_food')
def umbrella():
    it = Item('umbrella', 'non_food'); n = XN()
    # an open umbrella standing on its J-handle: eight scalloped panels in two colours, a tip and a chrome shaft
    R = 0.42; H0 = 0.62
    bm = bmesh.new()
    bm_lathe(bm, [(0, 0.2), (0.12, 0.185), (0.25, 0.15), (0.35, 0.095), (0.4, 0.04), (R, 0.0)], 64,
             lambda th, h, r: 1 - (0.06 * (1 - abs(math.cos(th * 4))) if h < 0.05 else 0.0), caps=False)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if len(f.verts) > 4], context='FACES')
    it.part('canopy', bm, [n['canopy'], n['canopy_band']], [SOLID(0.004), SUB1], loc=(0, 0, H0),
            face_mat=lambda f: int(((math.atan2(f.calc_center_median().y, f.calc_center_median().x) + math.pi) / TAU) * 8) % 2)
    bm = bmesh.new(); bm_tube(bm, [(0, 0, 0.06), (0, 0, H0 + 0.24)], [0.006, 0.006], 10); bm_sphere(bm, 0.012, 10, 6, (0, 0, H0 + 0.245))
    it.part('shaft', bm, n['shaft'], [])
    pts = [V((0, 0, 0.09))] + [V((0.035 - 0.035 * math.cos(a), 0, 0.045 - 0.035 * math.sin(a))) for a in [math.pi * i / 10 for i in range(11)]]
    bm = bmesh.new(); bm_tube(bm, pts, [0.011] * len(pts), 12)
    it.part('handle', bm, n['handle'], [SUB1])
    return it.finish()

@xitem('soccer_ball', 'non_food')
def soccer_ball():
    it = Item('soccer_ball', 'non_food'); n = XN()
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=3, radius=0.11)
    ico = [V(v) for v in ((0, 1, 1.618), (0, -1, 1.618), (0, 1, -1.618), (0, -1, -1.618), (1, 1.618, 0), (-1, 1.618, 0), (1, -1.618, 0), (-1, -1.618, 0), (1.618, 0, 1), (-1.618, 0, 1), (1.618, 0, -1), (-1.618, 0, -1))]
    ico = [p.normalized() for p in ico]
    for v in bm.verts: v.co = v.co.normalized() * 0.11
    def fm(f):
        c = f.calc_center_median().normalized()
        return 1 if max(c.dot(p) for p in ico) > 0.94 else 0
    it.part('ball', bm, [n['ball_w'], n['ball_b']], [SUB1], face_mat=fm, loc=(0, 0, 0.11))
    return it.finish()

@xitem('hammer', 'non_food')
def hammer():
    it = Item('hammer', 'non_food'); n = XN()
    # lying on its side: wooden handle with a rubber grip, steel head = round striking face + curved split claw
    bm = bmesh.new(); bm_lathe(bm, [(0, 0.0), (0.013, 0.0), (0.0145, 0.08), (0.012, 0.2), (0.011, 0.255), (0, 0.258)], 16)
    for v in bm.verts: v.co = V((v.co.z, v.co.y * 0.72, v.co.x))
    it.part('handle', bm, [n['wood'], n['grip']], [SUB1], loc=(0, 0, 0.015), face_mat=lambda f: 1 if f.calc_center_median().x < 0.1 else 0)
    bm = bmesh.new(); bm_box(bm, 0.032, 0.07, 0.028, (0.262, 0.012, 0.0)); it.part('head', bm, n['steel'], [BEV(0.005, 2)], loc=(0, 0, 0.015))
    bm = bmesh.new(); bm_lathe(bm, [(0, 0.0), (0.016, 0.0), (0.017, 0.03), (0.0175, 0.034), (0, 0.035)], 20)
    for v in bm.verts: v.co = V((v.co.x, v.co.z, v.co.y))
    it.part('face', bm, n['steel'], [BEV(0.0015, 2)], loc=(0.262, 0.04, 0.015))
    bm = bmesh.new()
    for s_ in (-1, 1):
        pts = curve_pts((0.262 + s_ * 0.006, -0.012, 0.0), (0.262 + s_ * 0.009, -0.07, -0.012), (0, -0.01, 0.016), 8)
        bm_tube(bm, pts, [0.008, 0.0075, 0.007, 0.006, 0.005, 0.004, 0.003, 0.0015], 8, ry=[0.006, 0.006, 0.0055, 0.005, 0.0045, 0.0035, 0.0025, 0.0012])
    it.part('claw', bm, n['steel_dark'], [], loc=(0, 0, 0.015))
    return it.finish()

@xitem('toothbrush', 'non_food')
def toothbrush():
    it = Item('toothbrush', 'non_food'); n = XN()
    pts = curve_pts((-0.09, 0, 0.006), (0.08, 0, 0.008), (0, 0, 0.008), 12)
    bm = bmesh.new(); bm_tube(bm, pts, [0.006, 0.0075, 0.008, 0.0075, 0.006, 0.0045, 0.004, 0.004, 0.0042, 0.0045, 0.0045, 0.004], 12, ry=[0.004] * 12)
    it.part('handle', bm, [n['brush_handle'], n['grip']], [SUB1], face_mat=lambda f: 1 if -0.07 < f.calc_center_median().x < -0.02 else 0)
    bm = bmesh.new()
    for i in range(6):
        for j in range(3):
            bm_box(bm, 0.003, 0.003, 0.011, (0.052 + i * 0.0045, -0.0035 + j * 0.0035, 0.0165))
    it.part('bristles', bm, [n['bristle'], n['bristle_b']], [], smooth=False, face_mat=lambda f: 1 if f.calc_center_median().x > 0.068 else 0)
    return it.finish()

@xitem('sunglasses', 'non_food')
def sunglasses():
    it = Item('sunglasses', 'non_food'); n = XN()
    for s in (-1, 1):
        bm = bmesh.new(); vs = bm_sphere(bm, (0.026, 0.0035, 0.021), 20, 8, (s * 0.034, 0, 0.024))
        it.part(f'lens_{s}', bm, n['lens'], [SUB1])
        bm = bmesh.new(); pts = [V((s * 0.034 + 0.0285 * math.cos(a), 0, 0.024 + 0.0235 * math.sin(a))) for a in [TAU * i / 28 for i in range(29)]]
        bm_tube(bm, pts, [0.0028] * 29, 8)
        it.part(f'rim_{s}', bm, n['frame'], [])
        bm = bmesh.new(); bm_tube(bm, [(s * 0.062, 0, 0.034), (s * 0.066, 0.03, 0.034), (s * 0.064, 0.11, 0.03), (s * 0.06, 0.13, 0.018)], [0.0022] * 4, 6, ry=[0.0035] * 4)
        it.part(f'temple_{s}', bm, n['frame'], [])
    bm = bmesh.new(); bm_tube(bm, curve_pts((-0.008, 0, 0.034), (0.008, 0, 0.034), (0, 0, 0.006), 6), [0.0024] * 6, 8)
    it.part('bridge', bm, n['frame'], [])
    return it.finish()

@xitem('backpack', 'non_food')
def backpack():
    it = Item('backpack', 'non_food'); n = XN()
    bm = bmesh.new(); bm_prism(bm, rounded_rect(0.28, 0.13, 0.05, 5), 0.0, 0.34)
    deform(bm, lambda p: (p.x * (1 - 0.15 * max(0.0, (p.z - 0.25) / 0.09)), p.y * (1 - 0.25 * max(0.0, (p.z - 0.22) / 0.12)), p.z))
    it.part('body', bm, n['pack'], [BEV(0.02, 3), SUB1])
    bm = bmesh.new(); bm_prism(bm, rounded_rect(0.2, 0.05, 0.025, 4), 0.03, 0.17)
    it.part('pocket', bm, n['pack_dark'], [BEV(0.008, 2), SUB1], loc=(0, -0.075, 0))
    bm = bmesh.new(); bm_tube(bm, [(-0.09, -0.102, 0.165), (0.09, -0.102, 0.165)], [0.003, 0.003], 6)
    it.part('zipper', bm, n['zip'], [])
    bm = bmesh.new()
    for s in (-1, 1): bm_tube(bm, curve_pts((s * 0.07, 0.066, 0.32), (s * 0.08, 0.066, 0.03), (0, 0.06, 0.05), 9), [0.008] * 9, 6, ry=[0.025] * 9)
    bm_tube(bm, curve_pts((-0.04, 0.0, 0.345), (0.04, 0.0, 0.345), (0, 0, 0.03), 7), [0.006] * 7, 8)
    it.part('straps', bm, n['pack_dark'], [])
    return it.finish()

@xitem('scissors', 'non_food')
def scissors():
    it = Item('scissors', 'non_food'); n = XN()
    for k, s in enumerate((-1, 1)):
        bm = bmesh.new(); bm_prism(bm, [(0.0, -0.005), (0.11, -0.0005 * s), (0.11, 0.0015 * s), (0.0, 0.007)], 0.0, 0.0025)
        it.part(f'blade_{k}', bm, n['steel'], [BEV(0.0006, 1)], loc=(0, 0, 0.008 + k * 0.0026), rot=(0, 0, D(6 * s)))
        bm = bmesh.new(); pts = [V((-0.03 + 0.022 * math.cos(a), s * 0.022 + 0.014 * math.sin(a), 0.0)) for a in [TAU * i / 24 for i in range(25)]]
        bm_tube(bm, pts, [0.0045] * 25, 8, ry=[0.0035] * 25)
        it.part(f'handle_{k}', bm, n['handle_or'], [], loc=(0, 0, 0.0045 + k * 0.0026))
        bm = bmesh.new(); bm_tube(bm, [(-0.009, s * 0.01, 0.0), (0.002, 0.0, 0.0)], [0.004, 0.0035], 8, ry=[0.003, 0.003])
        it.part(f'neck_{k}', bm, n['handle_or'], [], loc=(0, 0, 0.0045 + k * 0.0026))
    bm = bmesh.new(); bm_lathe(bm, [(0, 0), (0.003, 0), (0.003, 0.009), (0, 0.009)], 12)
    it.part('pivot', bm, n['steel_dark'], [], loc=(0.008, 0, 0.004))
    return it.finish()

@xitem('smartphone', 'non_food')
def smartphone():
    it = Item('smartphone', 'non_food'); n = XN()
    bm = bmesh.new(); bm_prism(bm, rounded_rect(0.072, 0.15, 0.011, 5), 0.0, 0.0085)
    it.part('body', bm, n['phone'], [BEV(0.0025, 3)], smooth=True)
    bm = bmesh.new(); bm_prism(bm, rounded_rect(0.066, 0.142, 0.009, 5), 0.0, 0.0006)
    it.part('screen', bm, n['screen'], [], smooth=False, loc=(0, 0, 0.0083))
    bm = bmesh.new(); bm_lathe(bm, [(0, 0), (0.0022, 0), (0.0022, 0.0004), (0, 0.0004)], 12)
    it.part('front_cam', bm, n['cam'], [], loc=(0, 0.066, 0.0089))
    return it.finish()

@xitem('headphones', 'non_food')
def headphones():
    it = Item('headphones', 'non_food'); n = XN()
    W = 0.082
    pts = [V((W * math.cos(a), 0, 0.045 + 0.105 * math.sin(a))) for a in [math.pi * i / 24 for i in range(25)]]
    bm = bmesh.new(); bm_tube(bm, pts, [0.009] * 25, 10, ry=[0.004] * 25); it.part('band', bm, n['hp'], [SUB1])
    bm = bmesh.new(); bm_tube(bm, pts[6:19], [0.007] * 13, 8, ry=[0.004] * 13); it.part('band_pad', bm, n['hp_cush'], [], loc=(0, 0, -0.008))
    for s_ in (-1, 1):
        bm = bmesh.new(); bm_lathe(bm, [(0, 0), (0.036, 0), (0.038, 0.011), (0.036, 0.022), (0, 0.023)], 28)
        for v in bm.verts: v.co = V((s_ * v.co.z, v.co.y, v.co.x))      # cup axis along ±X, outer face outward
        it.part(f'cup_{s_}', bm, [n['hp'], n['hp_accent']], [SUB1], loc=(s_ * W, 0, 0.045),
                face_mat=lambda f: 1 if abs(f.calc_center_median().x) > 0.02 else 0)
        bm = bmesh.new(); bmesh.ops.create_circle(bm, cap_ends=False, radius=0.008, segments=10)
        for v in bm.verts: v.co = V((v.co.x + 0.024, 0, v.co.y))
        bmesh.ops.spin(bm, geom=bm.verts[:] + bm.edges[:], angle=TAU, steps=24, axis=(0, 0, 1), cent=(0, 0, 0)); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
        for v in bm.verts: v.co = V((v.co.z, v.co.x, v.co.y))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        it.part(f'cushion_{s_}', bm, n['hp_cush'], [SUB1], loc=(s_ * (W - 0.008), 0, 0.045))
    return it.finish()

@xitem('flashlight', 'non_food')
def flashlight():
    it = Item('flashlight', 'non_food'); n = XN()
    bm = bmesh.new(); bm_lathe(bm, [(0, 0.0), (0.016, 0.0), (0.017, 0.11), (0.017, 0.12)], 20, axis='X')
    it.part('body', bm, n['torch'], [BEV(0.002, 2)], loc=(0, 0, 0.0255))
    bm = bmesh.new(); bm_lathe(bm, [(0.0165, 0.118), (0.025, 0.15), (0.025, 0.165), (0.02, 0.166), (0, 0.166)], 24, axis='X')
    it.part('head', bm, n['torch_head'], [BEV(0.0015, 2)], loc=(0, 0, 0.0255))
    bm = bmesh.new(); bm_lathe(bm, [(0, 0), (0.0205, 0), (0.0205, 0.002), (0, 0.003)], 24, axis='X')
    it.part('lens', bm, n['torch_lens'], [], loc=(0.165, 0, 0.0255))
    bm = bmesh.new(); bm_box(bm, 0.016, 0.009, 0.005, (0.06, 0, 0.043)); it.part('switch', bm, n['torch_head'], [BEV(0.0015, 2)])
    bm = bmesh.new(); ring_tube(bm, 0.009, 0.0018, 0.0, 20, 6)
    for v in bm.verts: v.co = Matrix.Rotation(D(90), 3, 'X') @ v.co
    it.part('loop', bm, n['torch_head'], [], loc=(-0.006, 0, 0.0255))
    return it.finish()

@xitem('padlock', 'non_food')
def padlock():
    it = Item('padlock', 'non_food'); n = XN()
    bm = bmesh.new(); bm_prism(bm, rounded_rect(0.05, 0.022, 0.008, 4), 0.0, 0.045)
    it.part('body', bm, n['brass'], [BEV(0.003, 2)])
    pts = [V((0.0165, 0, 0.04))] + [V((0.0165 * math.cos(a), 0, 0.062 + 0.0165 * math.sin(a))) for a in [math.pi * i / 14 for i in range(15)]] + [V((-0.0165, 0, 0.044))]
    bm = bmesh.new(); bm_tube(bm, pts, [0.0045] * len(pts), 10); it.part('shackle', bm, n['shaft'], [SUB1])
    bm = bmesh.new(); bm_lathe(bm, [(0, 0), (0.004, 0), (0.004, 0.002), (0, 0.002)], 12, axis='Y')
    bm_box(bm, 0.0026, 0.002, 0.008, (0, 0.001, -0.005))
    it.part('keyhole', bm, n['handle'], [], loc=(0, -0.0115, 0.02))
    return it.finish()

@xitem('wrench', 'non_food')
def wrench():
    it = Item('wrench', 'non_food'); n = XN()
    bm = bmesh.new(); bm_prism(bm, [(-0.07, -0.007), (0.07, -0.0065), (0.07, 0.0065), (-0.07, 0.007)], 0.0, 0.006)
    it.part('shaft', bm, n['steel'], [BEV(0.0015, 2)])
    jaw = [(0.018 * math.cos(a), 0.018 * math.sin(a)) for a in [D(40 + 280 * i / 16) for i in range(17)]] + [(0.008, -0.006), (0.008, 0.006)]
    bm = bmesh.new(); bm_prism(bm, jaw[::-1], 0.0, 0.006); it.part('jaw', bm, n['steel'], [BEV(0.0015, 2)], loc=(0.082, 0, 0), rot=(0, 0, D(180)))
    bm = bmesh.new(); ring_tube(bm, 0.0115, 0.0042, 0.0, 24, 8); deform(bm, lambda p: (p.x, p.y, p.z * 0.8))
    it.part('ring', bm, n['steel'], [], loc=(-0.08, 0, 0.003))
    return it.finish()

@xitem('toy_car', 'non_food')
def toy_car():
    it = Item('toy_car', 'non_food'); n = XN()
    bm = bmesh.new(); bm_prism(bm, rounded_rect(0.11, 0.05, 0.012, 4), 0.012, 0.034); it.part('body', bm, n['car'], [BEV(0.006, 3), SUB1])
    bm = bmesh.new(); bm_prism(bm, rounded_rect(0.056, 0.044, 0.012, 4), 0.032, 0.055)
    deform(bm, lambda p: (p.x * (0.75 if p.z > 0.04 else 1.0), p.y * (0.9 if p.z > 0.04 else 1.0), p.z))
    it.part('cabin', bm, n['car'], [BEV(0.005, 3), SUB1], loc=(-0.006, 0, 0))
    bm = bmesh.new(); bm_prism(bm, rounded_rect(0.05, 0.046, 0.01, 4), 0.038, 0.05)
    deform(bm, lambda p: (p.x * (0.8 if p.z > 0.045 else 1.0), p.y, p.z))
    it.part('windows', bm, n['car_glass'], [BEV(0.004, 2), SUB1], loc=(-0.006, 0, 0))
    for x in (-0.034, 0.034):
        for y in (-0.024, 0.024):
            bm = bmesh.new(); bm_lathe(bm, [(0, -0.006), (0.013, -0.006), (0.0135, 0.0), (0.013, 0.006), (0, 0.006)], 18, axis='Y')
            it.part(f'tyre_{x}_{y}', bm, n['tyre'], [SUB1], loc=(x, y, 0.013))
            bm = bmesh.new(); bm_lathe(bm, [(0, 0), (0.0065, 0), (0, 0.0015)], 12, axis='Y')
            it.part(f'hub_{x}_{y}', bm, n['hub'], [], loc=(x, y + (0.0062 if y > 0 else -0.0077), 0.013))
    return it.finish()

@xitem('alarm_clock', 'non_food')
def alarm_clock():
    it = Item('alarm_clock', 'non_food'); n = XN()
    bm = bmesh.new(); bm_lathe(bm, [(0, -0.02), (0.045, -0.02), (0.048, 0.0), (0.045, 0.02), (0, 0.02)], 32, axis='Y')
    it.part('body', bm, n['clock'], [SUB1], loc=(0, 0, 0.058))
    bm = bmesh.new(); bm_lathe(bm, [(0, 0), (0.038, 0), (0.038, 0.001), (0, 0.001)], 32, axis='Y')
    it.part('face', bm, n['clock_face'], [], loc=(0, -0.0205, 0.058))
    bm = bmesh.new(); bm_box(bm, 0.0025, 0.0012, 0.026, (0.0, 0, 0.012)); bm_box(bm, 0.02, 0.0012, 0.0025, (0.009, 0, 0.0))
    it.part('hands', bm, n['clock_hand'], [], loc=(0, -0.0222, 0.058))
    for s in (-1, 1):
        bm = bmesh.new(); bm_lathe(bm, [(0, 0), (0.017, 0.0), (0.016, 0.01), (0.009, 0.016), (0, 0.017)], 20)
        it.part(f'bell_{s}', bm, n['shaft'], [SUB1], loc=(s * 0.033, 0, 0.098), rot=(0, D(s * 30), 0))
        bm = bmesh.new(); bm_tube(bm, [(s * 0.025, 0, 0.022), (s * 0.034, 0, 0.0)], [0.004, 0.0045], 8)
        it.part(f'leg_{s}', bm, n['shaft'], [])
    bm = bmesh.new(); bm_tube(bm, [(0, 0, 0.104), (0, 0, 0.114)], [0.0025, 0.0025], 8); bm_sphere(bm, 0.005, 10, 6, (0, 0, 0.117))
    it.part('hammer', bm, n['shaft'], [])
    return it.finish()

@xitem('rain_boot', 'non_food')
def rain_boot():
    it = Item('rain_boot', 'non_food'); n = XN()
    # glossy wellington: round shaft over the heel + a foot with a rounded toe, dark tread sole and rim, pull tab
    bm = bmesh.new(); bm_lathe(bm, [(0.0, 0.014), (0.046, 0.014), (0.048, 0.06), (0.05, 0.25), (0.053, 0.27), (0.0495, 0.271)], 32, caps=False)
    for v in bm.verts: v.co.y *= 0.88
    bm.faces.new([v for v in bm.verts if abs(v.co.z - 0.014) < 1e-6 and v.co.length > 0.01][::-1]) if False else None
    it.part('shaft', bm, n['boot'], [SOLID(0.003), SUB1])
    bm = bmesh.new(); vs = bm_sphere(bm, (0.085, 0.044, 0.05), 28, 16, (0.04, 0, 0.016))
    deform(bm, lambda p: (p.x, p.y * (1 - 0.15 * max(0.0, p.x - 0.06) / 0.07), max(p.z, 0.016)), vs)
    it.part('foot', bm, n['boot'], [SUB1])
    sole = [(0.04 + 0.088 * math.cos(a), 0.046 * math.sin(a)) for a in [TAU * i / 40 for i in range(40)]]
    bm = bmesh.new(); bm_prism(bm, sole, 0.0, 0.017); it.part('sole', bm, n['boot_sole'], [BEV(0.004, 2)])
    bm = bmesh.new(); bm_tube(bm, curve_pts((-0.047, 0, 0.245), (-0.047, 0, 0.29), (-0.012, 0, 0.0), 6), [0.004] * 6, 6, ry=[0.009] * 6)
    it.part('tab', bm, n['boot_sole'], [])
    return it.finish()

@xitem('fishing_hook', 'non_food')
def fishing_hook():
    it = Item('fishing_hook', 'non_food'); n = XN()
    # hook: straight shank, J bend, point and barb; an eye at the top — tied to a red-and-white bobber
    pts = [V((0, 0, 0.06)), V((0, 0, 0.03))] + [V((0.011 - 0.011 * math.cos(a), 0, 0.03 - 0.011 * math.sin(a))) for a in [math.pi * i / 10 for i in range(11)]] + [V((0.022, 0, 0.038))]
    bm = bmesh.new(); bm_tube(bm, pts, [0.0013] * (len(pts) - 1) + [0.0003], 8); it.part('hook', bm, n['shaft'], [], loc=(0.02, 0, 0.0))
    bm = bmesh.new(); bm_tube(bm, [(0.022, 0, 0.036), (0.0185, 0, 0.032)], [0.0009, 0.0003], 6); it.part('barb', bm, n['shaft'], [], loc=(0.02, 0, 0.0))
    bm = bmesh.new(); ring_tube(bm, 0.0028, 0.0009, 0.0, 14, 6)
    for v in bm.verts: v.co = Matrix.Rotation(D(90), 3, 'X') @ v.co
    it.part('eye', bm, n['shaft'], [], loc=(0.02, 0, 0.063))
    bm = bmesh.new(); bm_tube(bm, curve_pts((0.02, 0, 0.066), (-0.03, 0, 0.03), (-0.01, 0, 0.03), 9), [0.0004] * 9, 4); it.part('line', bm, n['line'], [])
    bm = bmesh.new(); bm_sphere(bm, 0.016, 18, 12, (-0.04, 0, 0.016))
    it.part('bobber', bm, [n['bob_r'], n['bob_w']], [SUB1], face_mat=lambda f: 0 if f.calc_center_median().z > 0.016 else 1)
    bm = bmesh.new(); bm_tube(bm, [(-0.04, 0, 0.031), (-0.04, 0, 0.04)], [0.0018, 0.0012], 8); it.part('bobber_tip', bm, n['bob_r'], [])
    return it.finish()

@xitem('rubber_duck', 'non_food')
def rubber_duck():
    it = Item('rubber_duck', 'non_food'); n = XN()
    bm = bmesh.new(); vs = bm_sphere(bm, (0.045, 0.034, 0.03), 24, 16, (0, 0, 0.03))
    deform(bm, lambda p: (p.x, p.y, max(p.z, 0.004) + (0.012 * max(0.0, -p.x / 0.045) ** 2 if p.z > 0.03 else 0)), vs)
    it.part('body', bm, n['duck'], [SUB1])
    bm = bmesh.new(); bm_sphere(bm, 0.025, 20, 14, (0.022, 0, 0.074)); it.part('head', bm, n['duck'], [SUB1])
    bm = bmesh.new(); vs = bm_sphere(bm, (0.016, 0.012, 0.005), 14, 8, (0.046, 0, 0.069))
    it.part('beak', bm, n['beak'], [SUB1])
    for s in (-1, 1):
        bm = bmesh.new(); bm_sphere(bm, 0.004, 10, 6, (0.04, s * 0.013, 0.082)); it.part(f'eye_{s}', bm, n['eye'], [])
        bm = bmesh.new(); bm_sphere(bm, (0.022, 0.006, 0.014), 12, 8, (-0.004, s * 0.032, 0.034)); it.part(f'wing_{s}', bm, n['duck'], [SUB1])
    return it.finish()

@xitem('toy_robot', 'non_food')
def toy_robot():
    it = Item('toy_robot', 'non_food'); n = XN()
    bm = bmesh.new(); bm_box(bm, 0.05, 0.034, 0.055, (0, 0, 0.068)); it.part('torso', bm, n['robot'], [BEV(0.004, 2)])
    bm = bmesh.new(); bm_box(bm, 0.03, 0.002, 0.022, (0, -0.0175, 0.07)); it.part('chest', bm, n['robot_blue'], [BEV(0.001, 1)])
    bm = bmesh.new(); bm_box(bm, 0.04, 0.032, 0.032, (0, 0, 0.115)); it.part('head', bm, n['robot'], [BEV(0.005, 2)])
    for s in (-1, 1):
        bm = bmesh.new(); bm_lathe(bm, [(0, 0), (0.0055, 0), (0.0055, 0.002), (0, 0.002)], 12, axis='Y')
        it.part(f'eye_{s}', bm, n['robot_light'], [], loc=(s * 0.009, -0.0165, 0.118))
        bm = bmesh.new(); bm_box(bm, 0.012, 0.012, 0.042, (s * 0.034, 0, 0.07)); it.part(f'arm_{s}', bm, n['robot_blue'], [BEV(0.003, 2)])
        bm = bmesh.new(); bm_box(bm, 0.016, 0.018, 0.04, (s * 0.013, 0, 0.02)); it.part(f'leg_{s}', bm, n['robot_blue'], [BEV(0.003, 2)])
    bm = bmesh.new(); bm_tube(bm, [(0, 0, 0.131), (0, 0, 0.148)], [0.0015, 0.0015], 6); bm_sphere(bm, 0.0045, 10, 6, (0, 0, 0.151))
    it.part('antenna', bm, n['robot_light'], [])
    return it.finish()

@xitem('magnet', 'non_food')
def magnet():
    it = Item('magnet', 'non_food'); n = XN()
    pts = [V((0.03, -0.04, 0.0))] + [V((0.03 * math.cos(a), 0.03 * math.sin(a), 0.0)) for a in [D(-90 + 180 * i / 16) for i in range(17)]]
    pts = [V((0.03, -0.035, 0))] + [V((0.03 * math.cos(a), 0.03 * math.sin(a) + 0.0, 0)) for a in [D(0 + 180 * i / 18) for i in range(19)]] + [V((-0.03, -0.035, 0))]
    bm = bmesh.new(); bm_tube(bm, pts, [0.011] * len(pts), 4, ry=[0.009] * len(pts))
    it.part('horseshoe', bm, [n['magnet'], n['shaft']], [BEV(0.002, 2)], loc=(0, 0, 0.011), smooth=False, face_mat=lambda f: 1 if f.calc_center_median().y < -0.022 else 0)
    return it.finish()

@xitem('hairbrush', 'non_food')
def hairbrush():
    it = Item('hairbrush', 'non_food'); n = XN()
    head = [(0.045 * math.cos(a), 0.032 * math.sin(a)) for a in [TAU * i / 32 for i in range(32)]]
    bm = bmesh.new(); bm_prism(bm, head, 0.0, 0.012); it.part('head', bm, n['hairbrush'], [BEV(0.004, 2)], loc=(0.05, 0, 0))
    bm = bmesh.new(); bm_tube(bm, [(-0.11, 0, 0.007), (-0.06, 0, 0.007), (0.01, 0, 0.007)], [0.009, 0.008, 0.006], 10, ry=[0.006, 0.0055, 0.005])
    it.part('handle', bm, n['hairbrush'], [SUB1])
    bm = bmesh.new(); bm_prism(bm, [(0.039 * math.cos(a), 0.026 * math.sin(a)) for a in [TAU * i / 28 for i in range(28)]], 0.012, 0.0145)
    it.part('pad', bm, n['pad'], [], loc=(0.05, 0, 0))
    bm = bmesh.new()
    for i in range(-3, 4):
        for j in range(-2, 3):
            x = i * 0.0095; y = j * 0.0095
            if (x / 0.035) ** 2 + (y / 0.023) ** 2 > 1: continue
            bm_tube(bm, [(x, y, 0.0145), (x, y, 0.027)], [0.0009, 0.0009], 5); bm_sphere(bm, 0.0018, 6, 4, (x, y, 0.0275))
    it.part('pins', bm, n['pin'], [], loc=(0.05, 0, 0))
    return it.finish()

@xitem('tennis_ball', 'non_food')
def tennis_ball():
    it = Item('tennis_ball', 'non_food'); n = XN()
    bm = bmesh.new(); bm_sphere(bm, 0.0335, 28, 18, (0, 0, 0.0335)); it.part('felt', bm, n['tennis'], [SUB1])
    pts = []
    for i in range(65):
        t = TAU * i / 64; a = 0.44
        p = V((math.cos(t) + a * math.cos(3 * t), math.sin(t) - a * math.sin(3 * t), 2 * math.sqrt(a * (1 - a)) * math.sin(2 * t) * 1.6))
        pts.append(p.normalized() * 0.0338 + V((0, 0, 0.0335)))
    bm = bmesh.new(); bm_tube(bm, pts, [0.0012] * 65, 6, cap=False); it.part('seam', bm, n['tennis_seam'], [])
    return it.finish()
