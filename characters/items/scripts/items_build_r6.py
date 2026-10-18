# Monster Munch City — item asset library: geometry helpers, materials, item assembly.
# Blender 5.x, Z-up, metres. Every item = an empty root at its bottom-centre + part meshes (modifiers kept live,
# applied on export). No textures: lightweight PBR colours that export cleanly to glTF.
import bpy, bmesh, math, random
from mathutils import Vector as V, Matrix, noise

D = math.radians
TAU = math.tau

def srgb(h):
    h = h.lstrip('#'); c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)

def mat(name, hexc, rough=0.5, metal=0.0, alpha=1.0, coat=0.0, sheen=0.0, emit=None, emit_strength=0.0):
    """Principled material; reused by name so the collection shares a consistent palette."""
    m = bpy.data.materials.get(name)
    if m: return m
    m = bpy.data.materials.new(name); m.use_nodes = True
    p = m.node_tree.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value = (*srgb(hexc), 1)
    p.inputs['Roughness'].default_value = rough
    p.inputs['Metallic'].default_value = metal
    if coat: p.inputs['Coat Weight'].default_value = coat; p.inputs['Coat Roughness'].default_value = 0.08
    if sheen: p.inputs['Sheen Weight'].default_value = sheen
    if emit: p.inputs['Emission Color'].default_value = (*srgb(emit), 1); p.inputs['Emission Strength'].default_value = emit_strength
    if alpha < 1:
        p.inputs['Alpha'].default_value = alpha
        try: m.surface_render_method = 'BLENDED'
        except Exception: pass
        try: m.blend_method = 'BLEND'
        except Exception: pass
        m.use_backface_culling = False
    m.diffuse_color = (*srgb(hexc), alpha)
    return m

# ---------------------------------------------------------------- bmesh geometry builders
def bm_sphere(bm, r, u=24, v=16, c=(0, 0, 0)):
    res = bmesh.ops.create_uvsphere(bm, u_segments=u, v_segments=v, radius=1)
    rx, ry, rz = (r, r, r) if isinstance(r, (int, float)) else r
    for vt in res['verts']: vt.co = V((vt.co.x * rx + c[0], vt.co.y * ry + c[1], vt.co.z * rz + c[2]))
    return res['verts']

def bm_ico(bm, r, sub=2):
    res = bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=r)
    return res['verts']

def bm_box(bm, sx, sy, sz, c=(0, 0, 0)):
    res = bmesh.ops.create_cube(bm, size=1)
    for vt in res['verts']: vt.co = V((vt.co.x * sx + c[0], vt.co.y * sy + c[1], vt.co.z * sz + c[2]))
    return res['verts']

def bm_lathe(bm, profile, seg=32, rmod=None, axis='Z', caps=True):
    """profile: [(radius, height)] bottom→top. rmod(theta, h, r) -> radius multiplier (fluting, ripples).
    A zero radius at either end collapses to a pole; otherwise the end is capped."""
    rings = []
    for (r, h) in profile:
        if r <= 1e-7:
            rings.append([bm.verts.new((0, 0, h))]); continue
        ring = []
        for k in range(seg):
            t = TAU * k / seg; rr = r * (rmod(t, h, r) if rmod else 1)
            ring.append(bm.verts.new((rr * math.cos(t), rr * math.sin(t), h)))
        rings.append(ring)
    for a, b in zip(rings, rings[1:]):
        if len(a) == 1 and len(b) == 1: continue
        if len(a) == 1:
            for k in range(seg): bm.faces.new((a[0], b[k], b[(k + 1) % seg]))
        elif len(b) == 1:
            for k in range(seg): bm.faces.new((a[k], b[0], a[(k + 1) % seg]))
        else:
            for k in range(seg): bm.faces.new((a[k], b[k], b[(k + 1) % seg], a[(k + 1) % seg]))
    if caps and len(rings[0]) > 1: bm.faces.new(list(reversed(rings[0])))
    if caps and len(rings[-1]) > 1: bm.faces.new(rings[-1])
    if not caps and len(rings[0]) > 1:
        for k in range(seg): bm.faces.new((rings[-1][k], rings[0][k], rings[0][(k + 1) % seg], rings[-1][(k + 1) % seg]))
    if axis != 'Z':
        allv = [v for r in rings for v in r]
        R = Matrix.Rotation(D(90), 3, 'Y' if axis == 'X' else 'X')
        for v in allv: v.co = R @ v.co
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return rings

def frames(pts):
    tans = [(pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized() for i in range(len(pts))]
    ref = V((0, 0, 1)) if abs(tans[0].z) < 0.9 else V((1, 0, 0))
    n = (ref - tans[0] * ref.dot(tans[0])).normalized(); out = []
    for t in tans:
        n = (n - t * n.dot(t)).normalized(); out.append((t, n, t.cross(n)))
    return out

def bm_tube(bm, pts, radii, seg=12, rmod=None, cap=True, ry=None):
    """tube along points; rmod(theta, t) -> radius multiplier; ry: optional second radii list (elliptical)."""
    pts = [V(p) for p in pts]; F = frames(pts); rings = []
    for i, (p, (t, n, b)) in enumerate(zip(pts, F)):
        u = i / (len(pts) - 1); ring = []
        for k in range(seg):
            th = TAU * k / seg; m = rmod(th, u) if rmod else 1
            rx = radii[i] * m; ryy = (ry[i] if ry else radii[i]) * m
            ring.append(bm.verts.new(p + n * math.cos(th) * rx + b * math.sin(th) * ryy))
        rings.append(ring)
    for a, c in zip(rings, rings[1:]):
        for k in range(seg): bm.faces.new((a[k], a[(k + 1) % seg], c[(k + 1) % seg], c[k]))
    if cap:
        bm.faces.new(list(reversed(rings[0]))); bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return rings

def bm_prism(bm, poly, z0, z1, rings_in=0):
    """extrude a 2D polygon (list of (x,y)) between z0 and z1."""
    bot = [bm.verts.new((x, y, z0)) for x, y in poly]; top = [bm.verts.new((x, y, z1)) for x, y in poly]
    n = len(poly)
    bm.faces.new(list(reversed(bot))); bm.faces.new(top)
    for k in range(n): bm.faces.new((bot[k], bot[(k + 1) % n], top[(k + 1) % n], top[k]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bot + top

def deform(bm, fn, verts=None):
    for v in (verts if verts is not None else bm.verts): v.co = V(fn(V(v.co)))

def subdivide(bm, cuts=2):
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=cuts, use_grid_fill=True)

def nz(p, s=1.0, o=0.0):
    return noise.noise(V((p.x * s + o, p.y * s + o * 1.7, p.z * s - o)))

def curve_pts(p0, p1, bulge=(0, 0, 0), n=10):
    p0, p1, m = V(p0), V(p1), (V(p0) + V(p1)) / 2 + V(bulge)
    return [(p0 * (1 - t) ** 2 + m * 2 * t * (1 - t) + p1 * t * t) for t in (i / (n - 1) for i in range(n))]

# ---------------------------------------------------------------- items
ITEMS = {}           # id -> root empty
REGISTRY = []        # (id, builder)

class Item:
    def __init__(self, iid, category):
        self.id = iid; self.category = category
        name = f'ITEM_{iid}'
        old = bpy.data.collections.get(name)
        if old:
            for o in list(old.objects): bpy.data.objects.remove(o)
            bpy.data.collections.remove(old)
        self.col = bpy.data.collections.new(name)
        parent = bpy.data.collections.get('FOOD' if category == 'food' else 'NON_FOOD')
        parent.children.link(self.col)
        self.root = bpy.data.objects.new(iid, None); self.col.objects.link(self.root)
        self.root.empty_display_size = 0.03; self.root['item_id'] = iid; self.root['category'] = category
        self.parts = []

    def part(self, name, bm, mats, mods=(), smooth=True, face_mat=None, loc=(0, 0, 0), rot=(0, 0, 0)):
        """mats: material or list; face_mat(face)->index assigns per-face material slots."""
        mats = mats if isinstance(mats, (list, tuple)) else [mats]
        if face_mat:
            for f in bm.faces: f.material_index = face_mat(f)
        me = bpy.data.meshes.new(f'{self.id}_{name}'); bm.to_mesh(me); bm.free()
        for p in me.polygons: p.use_smooth = smooth
        o = bpy.data.objects.new(f'{self.id}_{name}', me); self.col.objects.link(o)
        for m in mats: me.materials.append(m)
        o.location = loc; o.rotation_euler = rot
        o.parent = self.root
        for typ, kw in mods:
            md = o.modifiers.new(typ.title(), typ)
            for k, v in kw.items(): setattr(md, k, v)
        self.parts.append(o)
        return o

    def finish(self):
        """re-centre: bottom-centre of the evaluated geometry at the root origin (natural resting position)."""
        dg = bpy.context.evaluated_depsgraph_get(); dg.update()
        mn = V((1e9, 1e9, 1e9)); mx = V((-1e9, -1e9, -1e9))
        for o in self.parts:
            ev = o.evaluated_get(dg); me = ev.to_mesh()
            M = self.root.matrix_world.inverted() @ o.matrix_world
            for v in me.vertices:
                p = M @ v.co; mn = V((min(mn.x, p.x), min(mn.y, p.y), min(mn.z, p.z))); mx = V((max(mx.x, p.x), max(mx.y, p.y), max(mx.z, p.z)))
            ev.to_mesh_clear()
        off = V(((mn.x + mx.x) / 2, (mn.y + mx.y) / 2, mn.z))
        for o in self.parts: o.location -= off
        self.root['dims_m'] = [round(mx.x - mn.x, 4), round(mx.y - mn.y, 4), round(mx.z - mn.z, 4)]
        ITEMS[self.id] = self.root
        return self.root

def item(iid, category):
    def deco(fn):
        REGISTRY.append((iid, category, fn)); return fn
    return deco

SUB1 = ('SUBSURF', {'levels': 1, 'render_levels': 1})
SUB2 = ('SUBSURF', {'levels': 2, 'render_levels': 2})
def BEV(w=0.002, seg=3): return ('BEVEL', {'width': w, 'segments': seg, 'limit_method': 'ANGLE', 'harden_normals': False})
def SOLID(t): return ('SOLIDIFY', {'thickness': t, 'offset': 0.0})
# Monster Munch City — 18 FOOD items (exec'd after items_lib.py).
random.seed(7)

# shared palette (food)
def M():
    return dict(
        apple=mat('F_AppleRed', '#d7262b', 0.32, coat=0.35), apple_blush=mat('F_AppleBlush', '#f0642e', 0.38, coat=0.3),
        stem=mat('F_Stem', '#6b4527', 0.8), leaf=mat('F_Leaf', '#4fae3a', 0.55, sheen=0.2),
        banana=mat('F_Banana', '#f7d23e', 0.5), banana_tip=mat('F_BananaTip', '#5a4122', 0.75), banana_green=mat('F_BananaStemGreen', '#a7b83b', 0.6),
        bun=mat('F_Bun', '#dd9a45', 0.55, coat=0.15), bun_base=mat('F_BunBase', '#e8b469', 0.6), sesame=mat('F_Sesame', '#f6e6c0', 0.5),
        patty=mat('F_Patty', '#6a3a1f', 0.85), cheese=mat('F_CheeseMelt', '#ffb51e', 0.35, coat=0.2), lettuce=mat('F_Lettuce', '#6cc240', 0.5),
        tomato=mat('F_Tomato', '#e3352f', 0.35, coat=0.25),
        crust=mat('F_Crust', '#e0a24d', 0.7), crust_dark=mat('F_CrustDark', '#c97c2f', 0.75), pz_cheese=mat('F_PizzaCheese', '#ffd45c', 0.4, coat=0.15),
        sauce=mat('F_Sauce', '#c8312a', 0.45), pepperoni=mat('F_Pepperoni', '#b8262a', 0.45, coat=0.15),
        cookie=mat('F_Cookie', '#d49b52', 0.85), cookie_edge=mat('F_CookieEdge', '#c3843d', 0.85), choc_chip=mat('F_ChocChip', '#3b2214', 0.45),
        cream=mat('F_VanillaCream', '#f8ecd2', 0.38, sheen=0.3), waffle=mat('F_Waffle', '#d9a35a', 0.7), waffle_dark=mat('F_WaffleDark', '#b97e3c', 0.7),
        frosting=mat('F_FrostingPink', '#f590b3', 0.4, sheen=0.2), cake=mat('F_Cake', '#d99e56', 0.8),
        liner=mat('F_LinerPink', '#f7c6d6', 0.6), liner_w=mat('F_LinerWhite', '#fdf5f7', 0.6),
        choc=mat('F_Chocolate', '#5b321f', 0.32, coat=0.25), wrap_red=mat('F_WrapperRed', '#d72f3a', 0.45), foil=mat('F_Foil', '#e2c26a', 0.25, metal=0.85),
        potato=mat('F_Potato', '#b07f4c', 0.9), potato_dark=mat('F_PotatoSpots', '#8d6236', 0.95),
        coco=mat('F_CoconutHusk', '#6b4426', 1.0), coco_dark=mat('F_CoconutHuskDark', '#4b2e18', 1.0), coco_flesh=mat('F_CoconutFlesh', '#f7f3ea', 0.55),
        carrot=mat('F_Carrot', '#f57c12', 0.6), carrot_top=mat('F_CarrotTop', '#d9640c', 0.7), carrot_leaf=mat('F_CarrotLeaf', '#3f9b3a', 0.6),
        bcheese=mat('F_BlueCheese', '#f2e2b4', 0.75), bcheese_rind=mat('F_BlueCheeseRind', '#e4cf97', 0.85), bvein=mat('F_BlueVein', '#5e8790', 0.8),
        mush_cap=mat('F_MushroomCap', '#d6bd98', 0.75), mush_gill=mat('F_MushroomGill', '#a88d6c', 0.85), mush_stem=mat('F_MushroomStem', '#f1e8da', 0.7),
        straw=mat('F_Strawberry', '#e3262f', 0.25, coat=0.45), seed=mat('F_StrawSeed', '#f7d158', 0.5), hull=mat('F_Hull', '#43a43a', 0.55),
        lemon=mat('F_Lemon', '#fbd534', 0.55), lemon_end=mat('F_LemonTip', '#e9c21f', 0.6),
        wm_red=mat('F_WatermelonRed', '#f2384a', 0.35, coat=0.2), wm_white=mat('F_WatermelonWhite', '#f3f6dc', 0.55), wm_green=mat('F_WatermelonRind', '#2f8f3f', 0.5),
        wm_seed=mat('F_WatermelonSeed', '#1d1512', 0.3),
        candy=mat('F_CandyRed', '#e3233a', 0.15, coat=0.6), candy_stripe=mat('F_CandyStripe', '#fff4f4', 0.15, coat=0.6),
        candy_wrap=mat('F_CandyWrapper', '#ff8fb0', 0.15, alpha=0.55, coat=0.5),
        butter=mat('F_Butter', '#f7df86', 0.38, sheen=0.2), paper=mat('F_ButterPaper', '#f7f2e4', 0.7), paper_print=mat('F_ButterPrint', '#2f63b5', 0.6),
    )

# ------------------------------------------------------------------ 01 apple
def apple_body(bm, smooth_only=False):
    vs = bm_sphere(bm, 1, 32, 20)
    def f(p):
        r = math.hypot(p.x, p.y)
        z = p.z
        s = 1 + 0.10 * z                                         # broader shoulders, narrower base
        if not smooth_only: s *= 1 + 0.035 * nz(p, 2.2, 3.1)     # natural unevenness
        x, y = p.x * s, p.y * s
        z = z * 0.92 - 0.30 * math.exp(-(r / 0.28) ** 2) * (1 if z > 0 else 0.55)   # top & bottom dimples
        return (x * 0.046, y * 0.046, z * 0.046)
    deform(bm, f, vs)

@item('apple', 'food')
def apple():
    it = Item('apple', 'food'); m = M()
    bm = bmesh.new(); apple_body(bm)
    it.part('body', bm, [m['apple'], m['apple_blush']], [SUB1],
            face_mat=lambda f: 1 if (f.calc_center_median().z < -0.012 and nz(f.calc_center_median(), 22, 5) > 0.1) else 0)
    bm = bmesh.new(); bm_tube(bm, curve_pts((0, 0, 0.028), (0.006, 0.002, 0.058), (0.004, 0, 0), 8), [0.0032, 0.0029, 0.0026, 0.0024, 0.0022, 0.002, 0.0019, 0.0017], 8)
    it.part('stem', bm, m['stem'])
    bm = bmesh.new(); vs = bm_sphere(bm, (0.019, 0.0085, 0.0016), 16, 8)
    deform(bm, lambda p: (p.x, p.y, p.z + 8.0 * p.x * p.x - abs(p.y) * 0.15), vs)    # curved leaf with midrib fold
    it.part('leaf', bm, m['leaf'], [SUB1], loc=(0.016, 0.004, 0.052), rot=(D(10), D(-28), D(20)))
    return it.finish()

# ------------------------------------------------------------------ 02 banana
@item('banana', 'food')
def banana():
    it = Item('banana', 'food'); m = M()
    n = 22; pts = []
    for i in range(n):
        a = D(-58 + 116 * i / (n - 1)); pts.append((0.085 * math.sin(a), 0, -0.085 * math.cos(a) + 0.085))
    radii = [0.0035 + 0.0165 * math.sin(math.pi * min(1, max(0, (i / (n - 1) - 0.02) / 0.96))) ** 0.6 for i in range(n)]
    bm = bmesh.new()
    bm_tube(bm, pts, radii, 15, rmod=lambda th, t: 1 + 0.07 * math.cos(5 * th) + 0.02 * math.sin(t * 9))   # 5 soft ridges
    it.part('peel', bm, [m['banana'], m['banana_tip']], [SUB1],
            face_mat=lambda f: 1 if abs(f.calc_center_median().x) > 0.071 else 0, rot=(D(90), 0, 0))
    bm = bmesh.new(); p0 = V(pts[-1]); bm_tube(bm, [p0, p0 + V((0.006, 0, 0.012)), p0 + V((0.01, 0, 0.022))], [0.004, 0.0035, 0.0033], 6)
    it.part('stem', bm, [m['banana_green']], rot=(D(90), 0, 0))
    return it.finish()

# ------------------------------------------------------------------ 03 cheeseburger
def burger_layers(it, m, toy=False):
    R = 0.058
    rm_bun = (lambda th, h, r: 1 + 0.012 * math.sin(3 * th)) if not toy else None
    bm = bmesh.new()
    bm_lathe(bm, [(0, 0), (R * 0.86, 0), (R * 0.97, 0.004), (R, 0.012), (R * 0.97, 0.019), (R * 0.9, 0.021), (0, 0.021)], 36, rm_bun)
    it.part('bun_bottom', bm, m['bun_base'], [SUB1])
    bm = bmesh.new()
    bm_lathe(bm, [(0, 0.021), (R * 1.02, 0.021), (R * 1.05, 0.028), (R * 1.02, 0.036), (0, 0.037)], 36,
             None if toy else (lambda th, h, r: 1 + 0.025 * noise.noise(V((math.cos(th) * 3, math.sin(th) * 3, h * 80)))))
    if not toy: deform(bm, lambda p: (p.x, p.y, p.z + 0.0012 * nz(p, 220)))
    it.part('patty', bm, m['patty'], [SUB1])
    # melted cheese: square slice draped with drooping corners
    bm = bmesh.new(); bm_box(bm, 0.104, 0.104, 0.003, (0, 0, 0.0385)); subdivide(bm, 8)
    def droop(p):
        r = math.hypot(p.x, p.y); d = max(0.0, r - R * 0.92)
        return (p.x, p.y, max(0.0245, p.z - (d * 0.9 + d * d * 10 if not toy else d * 0.5)))
    deform(bm, droop)
    it.part('cheese', bm, m['cheese'], [SUB1], rot=(0, 0, D(45 + 8)))
    if not toy:
        bm = bmesh.new()
        bm_lathe(bm, [(0, 0.041), (R * 0.99, 0.041), (R * 0.99, 0.046), (0, 0.046)], 32)
        it.part('tomato', bm, m['tomato'], [SUB1])
    # lettuce: thin ruffled ring sticking out
    bm = bmesh.new(); z0 = 0.046 if not toy else 0.0405
    ruff = (lambda th, h, r: 1 + (0.05 * math.sin(9 * th) + 0.03 * math.sin(17 * th + 1)) * (r / R)) if not toy else (lambda th, h, r: 1 + 0.04 * math.sin(6 * th) * (r / R))
    bm_lathe(bm, [(0, z0 + 0.003), (R * 1.12, z0 + 0.003), (R * 1.14, z0 + 0.0005), (0, z0)], 48, ruff)
    if not toy: deform(bm, lambda p: (p.x, p.y, p.z + 0.004 * math.sin(math.atan2(p.y, p.x) * 11) * (math.hypot(p.x, p.y) / R) ** 3))
    it.part('lettuce', bm, m['lettuce'], [SUB1])
    zt = z0 + 0.003
    bm = bmesh.new()
    bm_lathe(bm, [(0, zt), (R * 0.95, zt), (R * 1.02, zt + 0.006), (R * 1.0, zt + 0.018), (R * 0.82, zt + 0.032), (R * 0.5, zt + 0.041), (0, zt + 0.044)], 40,
             None if toy else (lambda th, h, r: 1 + 0.01 * math.sin(4 * th + 0.5)))
    it.part('bun_top', bm, m['bun'], [SUB1])
    # sesame seeds on the dome
    bm = bmesh.new(); random.seed(31 if not toy else 32)
    count = 26 if not toy else 12
    for k in range(count):
        a = random.uniform(0, TAU); u = math.sqrt(random.uniform(0.02, 0.8))
        rr = R * 0.92 * u
        h = zt + 0.044 * (1 - u ** 2.2) * 0.98 + 0.001
        n = V((math.cos(a) * u * 0.9, math.sin(a) * u * 0.9, 1)).normalized()
        q = n.to_track_quat('Z', 'Y').to_matrix() @ Matrix.Rotation(a + random.uniform(-0.6, 0.6), 3, 'Z')
        vs = bm_sphere(bm, (0.0034, 0.0016, 0.0012) if not toy else (0.003, 0.003, 0.0012), 8, 5)
        for v in vs: v.co = q @ v.co + V((rr * math.cos(a), rr * math.sin(a), h))
    it.part('seeds', bm, m['sesame'] if not toy else m['seed_toy'])

@item('cheeseburger', 'food')
def cheeseburger():
    it = Item('cheeseburger', 'food'); burger_layers(it, M()); return it.finish()

# ------------------------------------------------------------------ 04 pepperoni pizza slice
@item('pepperoni_pizza', 'food')
def pepperoni_pizza():
    it = Item('pepperoni_pizza', 'food'); m = M()
    L = 0.15; half = D(19)
    def sector(r_out, inset=0.0, n=14):
        pts = [(inset * 1.8, 0)]
        for k in range(n + 1):
            a = -half + 2 * half * k / n
            rr = r_out * (1 + 0.012 * math.sin(k * 2.3))
            pts.append((rr * math.cos(a), rr * math.sin(a)))
        return pts
    bm = bmesh.new(); bm_prism(bm, sector(L), 0, 0.007); subdivide(bm, 3)
    deform(bm, lambda p: (p.x, p.y, p.z - 0.004 * max(0, 1 - p.x / 0.06) ** 2 + 0.0006 * nz(p, 120)))   # tip droops a little
    it.part('base', bm, m['crust'], [BEV(0.0015, 2)])
    bm = bmesh.new(); bm_prism(bm, sector(L - 0.012, 0.004), 0.007, 0.0085); subdivide(bm, 2)
    deform(bm, lambda p: (p.x, p.y, p.z - 0.004 * max(0, 1 - p.x / 0.06) ** 2))
    it.part('sauce', bm, m['sauce'], [BEV(0.0008, 2)])
    bm = bmesh.new(); bm_prism(bm, sector(L - 0.016, 0.009), 0.0085, 0.011); subdivide(bm, 4)
    deform(bm, lambda p: (p.x + 0.0012 * nz(p, 90), p.y + 0.0012 * nz(p, 90, 5), p.z - 0.004 * max(0, 1 - p.x / 0.06) ** 2 + 0.0012 * max(0, nz(p, 140))))
    it.part('cheese', bm, m['pz_cheese'], [SUB1])
    # raised crust edge along the arc
    pts = [(L * 0.985 * math.cos(-half * 1.04 + 2 * half * 1.04 * k / 16), L * 0.985 * math.sin(-half * 1.04 + 2 * half * 1.04 * k / 16), 0.008) for k in range(17)]
    bm = bmesh.new(); bm_tube(bm, pts, [0.0085] * 17, 12, rmod=lambda th, t: 1 + 0.08 * math.sin(t * 31) + 0.05 * math.sin(th * 2))
    it.part('crust_edge', bm, [m['crust'], m['crust_dark']], [SUB1], face_mat=lambda f: 1 if f.calc_center_median().z > 0.013 else 0)
    bm = bmesh.new()
    for (x, y) in [(0.045, 0.0), (0.075, 0.014), (0.08, -0.016), (0.11, 0.024), (0.112, -0.012), (0.128, 0.007)]:
        if abs(math.atan2(y, x)) > half * 0.8: continue
        vs = bm_sphere(bm, (0.0105, 0.0105, 0.0016), 16, 6, (x, y, 0.0118 - 0.004 * max(0, 1 - x / 0.06) ** 2))
        deform(bm, lambda p, x=x, y=y: (p.x, p.y, p.z + 0.0011 * (math.hypot(p.x - x, p.y - y) / 0.0105) ** 2), vs)   # cupped
    it.part('pepperoni', bm, m['pepperoni'], [SUB1])
    return it.finish()

# ------------------------------------------------------------------ 05 chocolate chip cookie
@item('chocolate_chip_cookie', 'food')
def chocolate_chip_cookie():
    it = Item('chocolate_chip_cookie', 'food'); m = M()
    R = 0.042
    bm = bmesh.new()
    bm_lathe(bm, [(0, 0), (R * 0.9, 0), (R, 0.004), (R * 0.98, 0.009), (R * 0.85, 0.0125), (R * 0.45, 0.0148), (0, 0.0152)], 40,
             lambda th, h, r: 1 + 0.045 * noise.noise(V((math.cos(th) * 2, math.sin(th) * 2, 0.3))) + 0.015 * math.sin(7 * th))
    deform(bm, lambda p: (p.x, p.y, p.z + (0.0011 * nz(p, 160) + 0.0007 * nz(p, 420)) * (1 if p.z > 0.006 else 0.3)))
    it.part('dough', bm, [m['cookie'], m['cookie_edge']], [SUB1], face_mat=lambda f: 1 if f.calc_center_median().z < 0.007 else 0)
    bm = bmesh.new(); random.seed(5)
    chips = [(0.0, 0.0), (0.018, 0.012), (-0.02, 0.01), (0.008, -0.021), (-0.012, -0.017), (0.028, -0.006), (-0.03, -0.004), (0.012, 0.029), (-0.006, 0.026), (0.03, 0.022)]
    for (x, y) in chips:
        rr = math.hypot(x, y) / R; h = 0.0152 * (1 - 0.55 * rr ** 2) - 0.0005
        vs = bm_ico(bm, 0.0042, 1)
        k = random.uniform(0.8, 1.25)
        deform(bm, lambda p, x=x, y=y, h=h, k=k: (p.x * k + x, p.y * k * 0.9 + y, max(p.z, -0.002) * 1.1 + h), vs)
    it.part('chips', bm, m['choc_chip'], [SUB1], smooth=True)
    return it.finish()

# ------------------------------------------------------------------ 06 vanilla ice cream (waffle cup + soft-serve swirl)
def softserve(bm, base_z, r0=0.03, turns=2.6, height=0.055, tube0=0.014, n=90):
    pts, rad = [], []
    for i in range(n):
        t = i / (n - 1); a = TAU * turns * t
        rr = r0 * (1 - t) ** 0.85
        pts.append((rr * math.cos(a), rr * math.sin(a), base_z + height * t ** 0.9 + tube0 * 0.55))
        rad.append(tube0 * (1 - 0.72 * t) + 0.0012)
    pts.append((0.001, 0.0, base_z + height + tube0 * 0.9)); rad.append(0.0008)   # curled tip
    bm_tube(bm, pts, rad, 14, rmod=lambda th, t: 1 + 0.05 * math.cos(6 * th))     # soft piping ridges
    vs = bm_lathe(bm, [(0, base_z), (r0 * 1.04, base_z), (r0 * 1.02, base_z + tube0 * 0.8), (0, base_z + tube0 * 0.9)], 32)

@item('vanilla_ice_cream', 'food')
def vanilla_ice_cream():
    it = Item('vanilla_ice_cream', 'food'); m = M()
    def waffle_idx(f):
        c = f.calc_center_median(); th = math.atan2(c.y, c.x)
        a = math.floor(th * 9 / math.pi + c.z * 260); b = math.floor(th * 9 / math.pi - c.z * 260)
        return (a + b) % 2
    bm = bmesh.new()
    bm_lathe(bm, [(0, 0.0), (0.021, 0.0), (0.023, 0.003), (0.033, 0.036), (0.0355, 0.039), (0.0325, 0.0405), (0.0, 0.039)], 48)
    subdivide(bm, 2)
    it.part('waffle_cup', bm, [m['waffle'], m['waffle_dark']], [], face_mat=waffle_idx)
    bm = bmesh.new(); softserve(bm, 0.036, 0.031, 2.6, 0.056, 0.0145)
    it.part('soft_serve', bm, m['cream'], [SUB1])
    return it.finish()

# ------------------------------------------------------------------ 07 strawberry cupcake
def cupcake_base(it, mats, flutes=True, idxfn=None):
    prof = [(0, 0), (0.0235, 0), (0.0245, 0.002), (0.031, 0.031), (0.0315, 0.033)]
    bm = bmesh.new()
    bm_lathe(bm, prof + [(0.0, 0.033)], 48, (lambda th, h, r: 1 + 0.04 * math.cos(24 * th)) if flutes else None)
    it.part('liner', bm, mats, [], smooth=not flutes, face_mat=idxfn)

@item('strawberry_cupcake', 'food')
def strawberry_cupcake():
    it = Item('strawberry_cupcake', 'food'); m = M()
    cupcake_base(it, [m['liner'], m['liner_w']], True, lambda f: (int((math.atan2(f.calc_center_median().y, f.calc_center_median().x) + math.pi) / TAU * 24 * 2 + 0.5) // 1) % 2)
    bm = bmesh.new(); bm_lathe(bm, [(0, 0.03), (0.031, 0.03), (0.0335, 0.037), (0.028, 0.041), (0, 0.042)], 36)
    deform(bm, lambda p: (p.x, p.y, p.z + 0.0008 * nz(p, 200)))
    it.part('cake_top', bm, m['cake'], [SUB1])
    bm = bmesh.new(); softserve(bm, 0.038, 0.029, 2.2, 0.04, 0.0135, 70)
    it.part('frosting', bm, m['frosting'], [SUB1])
    bm = bmesh.new(); random.seed(12); cols = []
    for k in range(26):
        a = random.uniform(0, TAU); u = random.uniform(0.1, 0.95)
        rr = 0.031 * (1 - u) ** 0.85 + 0.008; h = 0.038 + 0.04 * u ** 0.9 + 0.012
        n = V((math.cos(a), math.sin(a), 0.6)).normalized()
        q = n.to_track_quat('Z', 'Y').to_matrix() @ Matrix.Rotation(random.uniform(0, TAU), 3, 'Z')
        vs = bm_sphere(bm, (0.0035, 0.0011, 0.0011), 8, 5)
        for v in vs: v.co = q @ v.co + V((rr * math.cos(a), rr * math.sin(a), h))
    sprinkle_mats = [mat('F_SprinkleYellow', '#ffd83d', 0.35), mat('F_SprinkleBlue', '#4fc3f7', 0.35), mat('F_SprinkleWhite', '#ffffff', 0.35), mat('F_SprinkleGreen', '#7bd36b', 0.35)]
    it.part('sprinkles', bm, sprinkle_mats, [], face_mat=lambda f: (f.index // 64) % 4)
    # small strawberry on top
    bm = bmesh.new(); bm_lathe(bm, [(0, 0), (0.0045, 0.0015), (0.0075, 0.006), (0.008, 0.0105), (0.006, 0.0135), (0, 0.0145)], 20)
    it.part('berry', bm, m['straw'], [SUB1], loc=(0.002, 0.0, 0.095), rot=(D(180), 0, 0))
    bm = bmesh.new()
    for k in range(5):
        a = TAU * k / 5; vs = bm_sphere(bm, (0.0045, 0.0018, 0.0006), 8, 4, (0.0035, 0, 0))
        deform(bm, lambda p, a=a: (p.x * math.cos(a) - p.y * math.sin(a), p.x * math.sin(a) + p.y * math.cos(a), p.z), vs)
    it.part('berry_hull', bm, m['hull'], loc=(0.002, 0.0, 0.0955))
    return it.finish()

# ------------------------------------------------------------------ 08 chocolate bar (partially unwrapped)
def choc_segments(bm, nx, ny, sx, sy, base_h, seg_h, gap):
    bm_box(bm, nx * sx + gap, ny * sy + gap, base_h, (0, 0, base_h / 2))
    for i in range(nx):
        for j in range(ny):
            cx = (i - (nx - 1) / 2) * sx; cy = (j - (ny - 1) / 2) * sy
            bm_box(bm, sx - gap, sy - gap, seg_h, (cx, cy, base_h + seg_h / 2 - 0.0005))

@item('chocolate_bar', 'food')
def chocolate_bar():
    it = Item('chocolate_bar', 'food'); m = M()
    bm = bmesh.new(); choc_segments(bm, 4, 2, 0.026, 0.024, 0.004, 0.0055, 0.0028)
    it.part('chocolate', bm, m['choc'], [BEV(0.0011, 3)])
    # wrapper sleeve over the right half: open-ended shell + gold foil peeking out + peeled flap
    bm = bmesh.new(); bm_box(bm, 0.058, 0.056, 0.0122, (0.031, 0, 0.0061)); subdivide(bm, 2)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.normal.x < -0.9], context='FACES')
    deform(bm, lambda p: (p.x, p.y * (1 + 0.04 * nz(p, 80)), p.z + 0.0004 * nz(p, 150)))
    it.part('wrapper', bm, m['wrap_red'], [SOLID(0.0009), BEV(0.0006, 2)])
    bm = bmesh.new(); bm_box(bm, 0.03, 0.054, 0.0118, (0.0035, 0, 0.0063)); subdivide(bm, 3)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if abs(f.normal.x) > 0.9], context='FACES')
    deform(bm, lambda p: (p.x + 0.0015 * nz(p, 140), p.y, p.z + 0.0008 * nz(p, 160, 2)))
    it.part('foil', bm, m['foil'], [SOLID(0.0005)])
    bm = bmesh.new(); grid = bmesh.ops.create_grid(bm, x_segments=6, y_segments=6, size=0.5)
    deform(bm, lambda p: (p.x * 0.03, p.y * 0.054, 0))
    deform(bm, lambda p: (p.x - 0.012 * (p.x / 0.015 + 1) ** 2 * 0.25, p.y, 0.0123 + 0.01 * ((p.x + 0.015) / 0.03) ** 2 + 0.0008 * nz(p, 120)))
    it.part('foil_flap', bm, m['foil'], [SOLID(0.0005), SUB1], loc=(-0.012, 0, 0.0))
    return it.finish()

# ------------------------------------------------------------------ 09 potato
def lumpy_ovoid(bm, size, lump=0.08, seed=0.0, dents=()):
    vs = bm_sphere(bm, 1, 32, 20)
    def f(p):
        d = 1 + lump * nz(p, 1.3, seed) + 0.03 * nz(p, 3.1, seed + 2)
        q = V((p.x * d * size[0], p.y * d * size[1], p.z * d * size[2]))
        for c, r, depth in dents:
            dist = (q - V(c)).length
            if dist < r: q -= q.normalized() * depth * (1 - dist / r) ** 2
        return q
    deform(bm, f, vs)

@item('potato', 'food')
def potato():
    it = Item('potato', 'food'); m = M()
    dents = [((0.04, 0.01, 0.018), 0.008, 0.0025), ((-0.02, 0.022, 0.016), 0.007, 0.002), ((0.005, -0.03, 0.01), 0.007, 0.002),
             ((-0.045, -0.005, 0.005), 0.007, 0.0022), ((0.02, 0.012, 0.028), 0.006, 0.0018)]
    bm = bmesh.new(); lumpy_ovoid(bm, (0.052, 0.034, 0.029), 0.09, 4.0, dents)
    deform(bm, lambda p: (p.x, p.y, max(p.z, -0.025 + (p.z + 0.025) * 0.35) if p.z < -0.022 else p.z))    # settles flat underneath
    it.part('body', bm, [m['potato'], m['potato_dark']], [SUB1], face_mat=lambda f: 1 if nz(f.calc_center_median(), 160, 9) > 0.32 else 0)
    return it.finish()

# ------------------------------------------------------------------ 10 coconut (opened: bottom half + top cap beside)
@item('coconut', 'food')
def coconut():
    it = Item('coconut', 'food'); m = M()
    R = 0.05; cut = 0.008
    def husk_mod(th, h, r): return 1 + 0.03 * noise.noise(V((math.cos(th) * 5, math.sin(th) * 5, h * 90))) + 0.012 * math.sin(th * 30 + h * 400)
    prof = [(0, -R)] + [(R * math.sin(math.acos(max(-1, min(1, z / R)))), z) for z in [(-R + (cut + R) * k / 12) for k in range(1, 13)]]
    bm = bmesh.new(); bm_lathe(bm, prof[:-1] + [(prof[-1][0], cut)], 40, husk_mod)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.calc_center_median().z > cut - 1e-4 and f.normal.z > 0.9], context='FACES')
    it.part('shell_bottom', bm, [m['coco'], m['coco_dark']], [SOLID(0.0045), SUB1], face_mat=lambda f: 1 if math.sin(f.calc_center_median().z * 700 + math.atan2(f.calc_center_median().y, f.calc_center_median().x) * 7) > 0.6 else 0)
    Ri = R - 0.0055
    prof2 = [(0, -Ri + 0.003)] + [(Ri * math.sin(math.acos(max(-1, min(1, z / Ri)))), z) for z in [(-Ri + (cut - 0.0005 + Ri) * k / 10) for k in range(1, 11)]]
    bm = bmesh.new(); bm_lathe(bm, prof2[:-1] + [(prof2[-1][0], cut - 0.0005)], 40)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.calc_center_median().z > cut - 0.0006 and f.normal.z > 0.9], context='FACES')
    bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
    it.part('flesh_bottom', bm, m['coco_flesh'], [SOLID(0.003)])
    # top cap lying beside, tilted to show the white inside
    capR = R * 0.93
    prof3 = [(0, capR)] + [(capR * math.sin(math.acos(z / capR)), z) for z in [capR - (capR - 0.022) * k / 8 for k in range(1, 9)]]
    bm = bmesh.new(); bm_lathe(bm, list(reversed(prof3)), 36, husk_mod)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.normal.z < -0.9], context='FACES')
    it.part('shell_top', bm, m['coco'], [SOLID(0.0045), SUB1], loc=(0.075, 0.01, 0.0), rot=(D(118), D(8), D(20)))
    bm = bmesh.new()
    for k in range(3):
        a = TAU * k / 3; bm_sphere(bm, (0.0035, 0.0035, 0.0012), 10, 6, (0.0065 * math.cos(a), 0.0065 * math.sin(a), capR + 0.0003))
    it.part('eyes', bm, m['coco_dark'], loc=(0.075, 0.01, 0.0), rot=(D(118), D(8), D(20)))
    bm = bmesh.new(); prof4 = [(0, capR - 0.006)] + [((capR - 0.006) * math.sin(math.acos(z / (capR - 0.006))), z) for z in [(capR - 0.006) - ((capR - 0.006) - 0.0225) * k / 8 for k in range(1, 9)]]
    bm_lathe(bm, list(reversed(prof4)), 36)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.normal.z < -0.9], context='FACES')
    bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
    it.part('flesh_top', bm, m['coco_flesh'], [SOLID(0.003)], loc=(0.075, 0.01, 0.0), rot=(D(118), D(8), D(20)))
    return it.finish()

# ------------------------------------------------------------------ 11 carrot
@item('carrot', 'food')
def carrot():
    it = Item('carrot', 'food'); m = M()
    n = 18; pts = [(0.15 * i / (n - 1), 0.006 * math.sin(i / (n - 1) * 2.4), 0.004 * math.sin(i / (n - 1) * 3)) for i in range(n)]
    radii = [0.0165 * (1 - (i / (n - 1)) ** 1.25) + 0.0012 for i in range(n)]
    radii[0] = 0.012
    bm = bmesh.new()
    bm_tube(bm, pts, radii, 16, rmod=lambda th, t: 1 - 0.07 * max(0.0, math.sin(t * 70 + math.sin(th * 3))) ** 6 + 0.03 * math.cos(3 * th))
    it.part('root', bm, [m['carrot'], m['carrot_top']], [SUB1], face_mat=lambda f: 1 if f.calc_center_median().x < 0.006 else 0)
    bm = bmesh.new(); random.seed(3)
    for k in range(6):
        a = TAU * k / 6 + random.uniform(-0.3, 0.3); spread = random.uniform(0.35, 0.6)
        tip = V((-0.06 - random.uniform(0, 0.02), math.cos(a) * 0.035 * spread * 2, math.sin(a) * 0.03 * spread * 2 + 0.01))
        stalk = curve_pts((0.002, 0, 0), tip, (0.0, 0.0, 0.01), 7)
        bm_tube(bm, stalk, [0.0022, 0.002, 0.0017, 0.0015, 0.0013, 0.0011, 0.0008], 6)
        for j in range(3, 7):
            p = stalk[j]
            for s in (-1, 1):
                q = V(p) + V((-0.002, s * 0.005, 0.002))
                vs = bm_sphere(bm, (0.0055, 0.0028, 0.0007), 8, 4, (q.x, q.y, q.z))
    it.part('leaves', bm, m['carrot_leaf'])
    return it.finish()

# ------------------------------------------------------------------ 12 blue cheese wedge
@item('blue_cheese', 'food')
def blue_cheese():
    it = Item('blue_cheese', 'food'); m = M()
    Rr = 0.09; half = D(21); H = 0.045
    pts = [(0, 0)] + [(Rr * math.cos(-half + 2 * half * k / 12), Rr * math.sin(-half + 2 * half * k / 12)) for k in range(13)]
    bm = bmesh.new(); bm_prism(bm, pts, 0, H)
    bmesh.ops.triangulate(bm, faces=[q for q in bm.faces if len(q.verts) > 4], quad_method='BEAUTY', ngon_method='BEAUTY'); subdivide(bm, 10)
    deform(bm, lambda p: (p.x + 0.0008 * nz(p, 90), p.y + 0.0008 * nz(p, 90, 3), p.z + 0.0008 * nz(p, 90, 6)))
    for (x, y, z, r) in [(0.03, 0.006, H, 0.004), (0.06, -0.01, H, 0.003), (0.05, 0.016, 0.02, 0.0035), (0.07, -0.006, H * 0.5, 0.003), (0.04, -0.012, 0.015, 0.003)]:
        deform(bm, lambda p, c=V((x, y, z)), r=r: (p - (p - c).normalized() * 0.002 * (1 - (p - c).length / r) ** 2) if (p - c).length < r else p)
    def fm(f):
        c = f.calc_center_median()
        if math.hypot(c.x, c.y) > Rr * 0.97: return 1
        return 2 if nz(c, 110, 1.3) + 0.45 * nz(c, 260, 4.2) > (0.7 if c.z > H - 0.002 else 0.5) else 0
    it.part('wedge', bm, [m['bcheese'], m['bcheese_rind'], m['bvein']], [BEV(0.0025, 3)], smooth=True, face_mat=fm)
    return it.finish()

# ------------------------------------------------------------------ 13 edible mushroom (button / cremini)
@item('edible_mushroom', 'food')
def edible_mushroom():
    it = Item('edible_mushroom', 'food'); m = M()
    bm = bmesh.new()
    bm_lathe(bm, [(0, 0), (0.0115, 0), (0.0105, 0.012), (0.0098, 0.026), (0.0106, 0.032), (0, 0.033)], 24,
             lambda th, h, r: 1 + 0.03 * math.sin(th * 3 + h * 50))
    it.part('stem', bm, m['mush_stem'], [SUB1])
    bm = bmesh.new()
    bm_lathe(bm, [(0.0105, 0.03), (0.026, 0.029), (0.031, 0.031), (0.0335, 0.036), (0.032, 0.044), (0.025, 0.052), (0.013, 0.0565), (0, 0.0575)], 40,
             lambda th, h, r: 1 + 0.02 * noise.noise(V((math.cos(th) * 2, math.sin(th) * 2, h * 30))))
    it.part('cap', bm, m['mush_cap'], [SUB1])
    bm = bmesh.new()
    bm_lathe(bm, [(0.0102, 0.0318), (0.03, 0.0318), (0.03, 0.0326), (0.0102, 0.0336)], 64, lambda th, h, r: 1 if r < 0.012 else 1 + 0.02 * math.cos(th * 40), caps=False)
    deform(bm, lambda p: (p.x, p.y, p.z + 0.0012 * max(0.0, math.cos(math.atan2(p.y, p.x) * 40)) * (math.hypot(p.x, p.y) > 0.012)))
    it.part('gills', bm, m['mush_gill'], [], smooth=False)
    return it.finish()

# ------------------------------------------------------------------ 14 strawberry
def strawberry_body(bm):
    prof = [(0, 0), (0.006, 0.002), (0.0135, 0.008), (0.019, 0.017), (0.0215, 0.027), (0.0205, 0.036), (0.016, 0.042), (0.008, 0.0455), (0, 0.046)]
    bm_lathe(bm, prof, 28, lambda th, h, r: 1 + 0.05 * math.cos(2 * th) * (h / 0.046) + 0.02 * noise.noise(V((math.cos(th) * 3, math.sin(th) * 3, h * 60))))

@item('strawberry', 'food')
def strawberry():
    it = Item('strawberry', 'food'); m = M()
    rot = (D(-72), 0, D(15))
    bm = bmesh.new(); strawberry_body(bm)
    it.part('berry', bm, m['straw'], [SUB1], rot=rot)
    bm = bmesh.new(); random.seed(9)
    for k in range(46):
        h = random.uniform(0.005, 0.04); a = random.uniform(0, TAU)
        prof_r = [0.006, 0.0135, 0.019, 0.0215, 0.0205, 0.016]
        rr = 0.0215 * math.sin(math.pi * (h / 0.046) ** 0.8) * 1.02
        n = V((math.cos(a), math.sin(a), 0.25)).normalized()
        q = n.to_track_quat('Z', 'Y').to_matrix()
        vs = bm_sphere(bm, (0.0011, 0.0007, 0.0007), 6, 4)
        for v in vs: v.co = q @ v.co + V((rr * math.cos(a), rr * math.sin(a), h))
    it.part('seeds', bm, m['seed'], rot=rot)
    bm = bmesh.new()
    for k in range(7):
        a = TAU * k / 7; vs = bm_sphere(bm, (0.011, 0.0042, 0.0008), 10, 4, (0.009, 0, 0))
        deform(bm, lambda p, a=a: (p.x * math.cos(a) - p.y * math.sin(a), p.x * math.sin(a) + p.y * math.cos(a), p.z - 0.15 * max(0, math.hypot(p.x, p.y) - 0.008)), vs)
    bm_tube(bm, [(0, 0, 0), (0.001, 0, 0.006), (0.003, 0, 0.011)], [0.0018, 0.0016, 0.0014], 6)
    deform(bm, lambda p: (p.x, p.y, p.z + 0.0448))          # sits on the berry's crown (same local frame as the berry)
    it.part('hull', bm, m['hull'], [], rot=rot)
    return it.finish()

# ------------------------------------------------------------------ 15 lemon
def lemon_body(bm, pores=True):
    vs = bm_sphere(bm, 1, 32, 20)
    def f(p):
        x = p.x
        nip = 1 + 0.32 * max(0.0, abs(x) - 0.82) / 0.18              # little pointed nubs at both ends
        r = 0.0295 * (1 - 0.12 * x * x) * (1 + (0.025 * nz(p, 9) if pores else 0))
        return (x * 0.042 * nip, p.y * r, p.z * r * 0.97 + 0.0285)
    deform(bm, f, vs)

@item('lemon', 'food')
def lemon():
    it = Item('lemon', 'food'); m = M()
    bm = bmesh.new(); lemon_body(bm, True)
    it.part('body', bm, [m['lemon'], m['lemon_end']], [SUB1], face_mat=lambda f: 1 if abs(f.calc_center_median().x) > 0.045 else 0)
    bm = bmesh.new(); bm_tube(bm, [(0.053, 0, 0.0285), (0.058, 0, 0.0295), (0.0615, 0, 0.031)], [0.0024, 0.0021, 0.0019], 8)
    it.part('stem', bm, m['stem'])
    bm = bmesh.new(); vs = bm_sphere(bm, (0.016, 0.0075, 0.0012), 14, 6)
    deform(bm, lambda p: (p.x, p.y, p.z + 0.03 * p.x * p.x / 0.0002 * 0.0003 - abs(p.y) * 0.12), vs)
    it.part('leaf', bm, m['leaf'], [SUB1], loc=(0.05, 0.011, 0.045), rot=(D(-25), D(-15), D(35)))
    return it.finish()

# ------------------------------------------------------------------ 16 watermelon slice (lying flat)
def wedge_rings(Rr, half, nr=10, na=14, z0=0.0, z1=0.025):
    bm = bmesh.new(); grid_b = []; grid_t = []
    for i in range(nr + 1):
        rr = Rr * i / nr; rb, rt = [], []
        for k in range(na + 1):
            a = -half + 2 * half * k / na
            x, y = rr * math.cos(a), rr * math.sin(a)
            if i == 0: x, y = 0.0, 0.0
            rb.append(bm.verts.new((x, y, z0))); rt.append(bm.verts.new((x, y, z1)))
        grid_b.append(rb); grid_t.append(rt)
    for i in range(nr):
        for k in range(na):
            for g, flip in ((grid_t, False), (grid_b, True)):
                q = [g[i][k], g[i + 1][k], g[i + 1][k + 1], g[i][k + 1]]
                if i == 0: q = [g[0][0], g[1][k], g[1][k + 1]]
                q = list(dict.fromkeys(q))
                if len(q) >= 3:
                    try: bm.faces.new(list(reversed(q)) if flip else q)
                    except ValueError: pass
    for k in range(na):  # outer arc wall
        bm.faces.new((grid_b[nr][k], grid_b[nr][k + 1], grid_t[nr][k + 1], grid_t[nr][k]))
    for side in (0, na):  # straight walls
        for i in range(nr):
            q = [grid_b[i][side], grid_b[i + 1][side], grid_t[i + 1][side], grid_t[i][side]]
            q = list(dict.fromkeys(q));
            try: bm.faces.new(q)
            except ValueError: pass
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-7)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm

@item('watermelon_slice', 'food')
def watermelon_slice():
    it = Item('watermelon_slice', 'food'); m = M()
    Rr = 0.12; half = D(30)
    bm = wedge_rings(Rr, half, 14, 16, 0, 0.026)
    deform(bm, lambda p: (p.x, p.y, p.z + (0.0012 * nz(p, 60) if p.z > 0.02 and math.hypot(p.x, p.y) < Rr * 0.8 else 0)))
    def fm(f):
        c = f.calc_center_median(); r = math.hypot(c.x, c.y) / Rr
        if r > 0.93 or (f.normal.z < -0.5 and r > 0.88): return 2
        return 1 if r > 0.85 else 0
    it.part('slice', bm, [m['wm_red'], m['wm_white'], m['wm_green']], [BEV(0.003, 3)], smooth=True, face_mat=fm)
    bm = bmesh.new(); random.seed(21)
    for k in range(11):
        r = random.uniform(0.3, 0.75) * Rr; a = random.uniform(-half * 0.75, half * 0.75)
        vs = bm_sphere(bm, (0.0052, 0.0031, 0.0016), 10, 6)
        R2 = Matrix.Rotation(a, 3, 'Z')
        for v in vs: v.co = R2 @ v.co + V((r * math.cos(a), r * math.sin(a), 0.0262))
    it.part('seeds', bm, m['wm_seed'], [SUB1])
    return it.finish()

# ------------------------------------------------------------------ 17 wrapped candy (twist wrapper)
def candy_shapes(it, body_mats, wrap_mat, end_mat=None, eraser=False):
    bm = bmesh.new(); bm_sphere(bm, (0.022, 0.016, 0.0145), 28, 16)
    it.part('candy', bm, body_mats, [SUB1], loc=(0, 0, 0.0145),
            face_mat=(lambda f: 1 if math.sin(math.atan2(f.calc_center_median().z - 0.0, f.calc_center_median().y) * 3 + f.calc_center_median().x * 160) > 0.45 else 0) if len(body_mats) > 1 else None)
    for s in (-1, 1):
        prof = [(0.009, 0.0), (0.0042 if not eraser else 0.006, 0.006), (0.0048 if not eraser else 0.0065, 0.009), (0.011 if not eraser else 0.0105, 0.016),
                (0.016 if not eraser else 0.0135, 0.022), (0.0175 if not eraser else 0.014, 0.0245)]
        bm = bmesh.new()
        bm_lathe(bm, prof, 32, (lambda th, h, r: 1 + (0.22 if not eraser else 0.12) * math.sin(10 * th + h * 120) * min(1, h / 0.014)), axis='X')
        if not eraser:
            bmesh.ops.delete(bm, geom=[f for f in bm.faces if abs(f.normal.x) > 0.95], context='FACES')
        it.part(f'twist_{"L" if s < 0 else "R"}', bm, end_mat or wrap_mat, [SOLID(0.0006)] if not eraser else [SUB1],
                loc=(s * 0.0185, 0, 0.0145), rot=(0, 0, 0 if s > 0 else D(180)))
    if not eraser:
        bm = bmesh.new(); bm_sphere(bm, (0.0235, 0.0175, 0.0158), 28, 16)
        it.part('wrapper_body', bm, wrap_mat, [], loc=(0, 0, 0.0145))

@item('wrapped_candy', 'food')
def wrapped_candy():
    it = Item('wrapped_candy', 'food'); m = M()
    candy_shapes(it, [m['candy'], m['candy_stripe']], m['candy_wrap'])
    return it.finish()

# ------------------------------------------------------------------ 18 butter (partially unwrapped stick)
def butter_stick(it, mat_block, mat_paper, mat_print, top_dent=True):
    bm = bmesh.new(); bm_box(bm, 0.1, 0.032, 0.03, (0, 0, 0.015)); subdivide(bm, 3)
    if top_dent: deform(bm, lambda p: (p.x, p.y, p.z - (0.0012 * max(0, 1 - ((p.x + 0.03) / 0.02) ** 2) if p.z > 0.029 else 0) + 0.0003 * nz(p, 200)))
    it.part('block', bm, mat_block, [BEV(0.0035, 3)])
    # paper: wraps the right 60% (bottom + sides + top), unfolded flap lying flat to the left
    bm = bmesh.new(); bm_box(bm, 0.062, 0.0336, 0.0316, (0.0195, 0, 0.0158)); subdivide(bm, 2)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.normal.x < -0.9 or f.normal.x > 0.9], context='FACES')
    deform(bm, lambda p: (p.x, p.y + 0.0004 * nz(p, 120), p.z + 0.0003 * nz(p, 140)))
    it.part('paper', bm, [mat_paper, mat_print], [SOLID(0.0007), BEV(0.0006, 2)],
            face_mat=lambda f: 1 if abs(f.calc_center_median().x - 0.0195) < 0.012 and f.calc_center_median().z > 0.031 else 0)
    bm = bmesh.new(); bmesh.ops.create_grid(bm, x_segments=5, y_segments=4, size=0.5)
    deform(bm, lambda p: (p.x * 0.04 - 0.07, p.y * 0.05, 0.0004 + 0.0025 * (0.5 - p.x) ** 2 + 0.0004 * nz(V((p.x * 3, p.y * 3, 0)), 2)))
    it.part('paper_flap', bm, mat_paper, [SOLID(0.0007)], loc=(0, 0, 0))

@item('butter', 'food')
def butter():
    it = Item('butter', 'food'); m = M()
    butter_stick(it, m['butter'], m['paper'], m['paper_print'])
    return it.finish()
# Monster Munch City — 15 NON-FOOD items (exec'd after items_lib.py and items_food.py).
# Deceptive look-alikes reuse the matching food silhouette, then add manufactured clues:
# mould seams, molded emblems, wicks, plastic gloss, powdery/porous finishes, packaging.
def N():
    return dict(
        rock=mat('N_Rock', '#8c8f93', 0.95), rock_dark=mat('N_RockDark', '#6d7074', 0.95), rock_light=mat('N_RockLight', '#a6a9ad', 0.9),
        pencil_y=mat('N_PencilYellow', '#f7bf26', 0.45), wood=mat('N_PencilWood', '#e9c79a', 0.8), graphite=mat('N_Graphite', '#2e2f33', 0.35, metal=0.3),
        ferrule=mat('N_Ferrule', '#c9ccd1', 0.28, metal=1.0), eraser_pink=mat('N_EraserPink', '#f49ab4', 0.9),
        sponge_y=mat('N_SpongeYellow', '#ffd54a', 1.0), scrub_g=mat('N_ScrubGreen', '#2f9e4a', 1.0),
        plush=mat('N_PlushBrown', '#a8743f', 1.0, sheen=0.8), plush_light=mat('N_PlushLight', '#e9c9a0', 1.0, sheen=0.8),
        bead=mat('N_BeadEye', '#151515', 0.08, coat=1.0), bow=mat('N_BowRed', '#e23a4b', 0.6, sheen=0.4),
        p_red=mat('N_PlasticRed', '#e0202c', 0.12, coat=1.0), p_seam=mat('N_PlasticSeam', '#b71824', 0.2, coat=0.8),
        p_stem=mat('N_PlasticStem', '#7a5a2e', 0.18, coat=0.8), p_leaf=mat('N_PlasticLeaf', '#3fbf4a', 0.15, coat=0.9),
        t_bun=mat('N_ToyBun', '#e8a24a', 0.22, coat=0.7), t_bun_base=mat('N_ToyBunBase', '#efb865', 0.22, coat=0.7),
        t_patty=mat('N_ToyPatty', '#7a4426', 0.3, coat=0.5), t_cheese=mat('N_ToyCheese', '#ffc21a', 0.18, coat=0.7),
        t_lettuce=mat('N_ToyLettuce', '#5fcc3c', 0.2, coat=0.7), seed_toy=mat('N_ToySeed', '#fbecc6', 0.2, coat=0.6), t_seam=mat('N_ToySeam', '#c98632', 0.25, coat=0.5),
        wax_vanilla=mat('N_WaxVanilla', '#f3e5c3', 0.62, sheen=0.25), ceramic=mat('N_CeramicCup', '#9fd4e8', 0.18, coat=0.8),
        ceramic_rim=mat('N_CeramicRim', '#ffffff', 0.18, coat=0.8), wick=mat('N_Wick', '#1d1a17', 0.9), wick_tip=mat('N_WickTip', '#3a2c22', 0.9),
        glass=mat('N_Glass', '#dff2f5', 0.04, alpha=0.28, coat=1.0), wax_cream=mat('N_WaxCookiesCream', '#efe5d4', 0.58, sheen=0.25),
        cookie_bits=mat('N_WaxCookieBits', '#2a1c16', 0.75), lid_gold=mat('N_LidGold', '#d9b25c', 0.28, metal=1.0),
        label_kraft=mat('N_LabelKraft', '#caa27a', 0.85), label_band=mat('N_LabelBand', '#3a2b25', 0.7), label_cream=mat('N_LabelCream', '#fbf3e3', 0.7),
        soap_choc=mat('N_SoapChocolate', '#7a4931', 0.18, coat=0.6),
        bomb_base=mat('N_BathBombBase', '#f6d6e5', 1.0), bomb_top=mat('N_BathBombTop', '#f7a6c4', 1.0), bomb_spr=mat('N_BathBombSprinkle', '#b9e7ff', 0.95),
        bomb_spr2=mat('N_BathBombSprinkle2', '#fff1a8', 0.95),
        slime=mat('N_SlimePink', '#ff4f86', 0.05, alpha=0.82, coat=1.0), tub=mat('N_TubClear', '#f3fbff', 0.08, alpha=0.32, coat=1.0), tub_lid=mat('N_TubLid', '#ff86ad', 0.3),
        sp_red=mat('N_SpongeRed', '#f2465a', 1.0), sp_white=mat('N_SpongeWhite', '#f4f6e4', 1.0), sp_green=mat('N_SpongeGreen', '#2a8f45', 1.0), sp_seed=mat('N_SpongeSeedPrint', '#262021', 1.0),
        rub_a=mat('N_RubberMint', '#7fd8c4', 0.85), rub_b=mat('N_RubberLilac', '#c7a8ef', 0.85), rub_c=mat('N_RubberPink', '#ff9cc0', 0.85),
        soap_lemon=mat('N_SoapLemon', '#f8de55', 0.2, coat=0.6), soap_leaf=mat('N_SoapLeaf', '#a9d466', 0.25, coat=0.5),
        band_kraft=mat('N_PaperBand', '#d7b88d', 0.8), twine=mat('N_Twine', '#8a6a46', 0.95),
        wax_butter=mat('N_WaxButter', '#f6e39a', 0.6, sheen=0.25), cpaper=mat('N_CandlePaper', '#f8f4ea', 0.75), cprint=mat('N_CandlePrint', '#b23a48', 0.6),
    )

def wick(it, z, x=0.0, y=0.0, h=0.012):
    n = N(); bm = bmesh.new()
    bm_tube(bm, [(x, y, z - 0.004), (x, y, z + h * 0.5), (x + 0.0012, y, z + h * 0.85), (x + 0.002, y, z + h)], [0.0011, 0.001, 0.00095, 0.0009], 8)
    it.part('wick', bm, [n['wick'], n['wick_tip']], [], face_mat=lambda f: 1 if f.calc_center_median().z > z + h * 0.75 else 0)

def seam_ring(it, name, radius, z_center, axis_rot, mat_, r=0.0007, scale=(1, 1, 1)):
    bm = bmesh.new(); vs = bm_lathe(bm, [(radius - r, -r), (radius + r, -r), (radius + r, r), (radius - r, r)], 48, caps=False)
    it.part(name, bm, mat_, [SUB1], loc=(0, 0, z_center), rot=axis_rot)

# ------------------------------------------------------------------ 01 gray rock (shares the potato's size/heft)
@item('gray_rock', 'non_food')
def gray_rock():
    it = Item('gray_rock', 'non_food'); n = N()
    bm = bmesh.new(); bm_ico(bm, 1, 2)
    def f(p):
        d = 1 + 0.16 * nz(p, 1.1, 7.0) + 0.05 * nz(p, 2.7, 1.0)
        q = V((p.x * 0.05 * d, p.y * 0.036 * d, p.z * 0.03 * d))
        if q.z < -0.02: q.z = -0.02 + (q.z + 0.02) * 0.25        # flat, stable underside
        return q
    deform(bm, f)
    it.part('stone', bm, [n['rock'], n['rock_dark'], n['rock_light']], [SUB2], smooth=True,
            face_mat=lambda fc: 1 if nz(fc.calc_center_median(), 140, 3) > 0.42 else (2 if nz(fc.calc_center_median(), 60, 9) > 0.5 else 0))
    return it.finish()

# ------------------------------------------------------------------ 02 pencil (vs carrot)
@item('pencil', 'non_food')
def pencil():
    it = Item('pencil', 'non_food'); n = N()
    r = 0.0045
    bm = bmesh.new(); bm_lathe(bm, [(r, 0.0), (r, 0.13)], 6, axis='Z')
    it.part('body', bm, n['pencil_y'], [BEV(0.0006, 2)], smooth=False, rot=(0, D(90), D(30)), loc=(0, 0, r * 0.87))
    bm = bmesh.new(); bm_lathe(bm, [(r * 0.98, 0.13), (r * 0.62, 0.142), (r * 0.3, 0.15), (0, 0.153)], 6)
    it.part('wood_tip', bm, [n['wood'], n['graphite']], [], smooth=False, face_mat=lambda fc: 1 if fc.calc_center_median().z > 0.1485 else 0,
            rot=(0, D(90), D(30)), loc=(0, 0, r * 0.87))
    bm = bmesh.new(); bm_lathe(bm, [(r * 1.02, -0.014), (r * 1.06, -0.012), (r * 1.06, -0.009), (r * 1.0, -0.0075), (r * 1.06, -0.006), (r * 1.06, -0.003), (r * 1.0, -0.0015), (r * 1.06, 0.0), (r * 1.04, 0.001)], 24)
    it.part('ferrule', bm, n['ferrule'], [], rot=(0, D(90), D(30)), loc=(0, 0, r * 0.87))
    bm = bmesh.new(); bm_lathe(bm, [(0, -0.024), (r * 0.8, -0.0238), (r * 0.97, -0.022), (r, -0.014)], 20)
    it.part('eraser', bm, n['eraser_pink'], [SUB1], rot=(0, D(90), D(30)), loc=(0, 0, r * 0.87))
    return it.finish()

# ------------------------------------------------------------------ 03 kitchen sponge
def porous(bm, amp=0.0009, s=260):
    deform(bm, lambda p: (p.x, p.y, p.z) if False else (p - (p.normalized() * 0 + V((0, 0, 0)))) + V((0, 0, 0)))
    for v in bm.verts:
        d = max(0.0, nz(V(v.co), s)) ** 2
        v.co -= v.normal * amp * d * 3

@item('kitchen_sponge', 'non_food')
def kitchen_sponge():
    it = Item('kitchen_sponge', 'non_food'); n = N()
    bm = bmesh.new(); bm_box(bm, 0.092, 0.062, 0.022, (0, 0, 0.019)); subdivide(bm, 10); bm.normal_update(); porous(bm, 0.0008, 300)
    it.part('foam', bm, n['sponge_y'], [BEV(0.004, 3)])
    bm = bmesh.new(); bm_box(bm, 0.092, 0.062, 0.008, (0, 0, 0.004)); subdivide(bm, 8); bm.normal_update(); porous(bm, 0.0004, 520)
    it.part('scrubber', bm, n['scrub_g'], [BEV(0.0025, 2)])
    return it.finish()

# ------------------------------------------------------------------ 04 teddy bear (sitting toy)
@item('teddy_bear', 'non_food')
def teddy_bear():
    it = Item('teddy_bear', 'non_food'); n = N()
    def blob(name, r, c, mats=None, fm=None, rot=(0, 0, 0)):
        bm = bmesh.new(); bm_sphere(bm, r, 24, 14, c)
        deform(bm, lambda p: (p.x + 0.0004 * nz(p, 300), p.y + 0.0004 * nz(p, 300, 2), p.z))
        it.part(name, bm, mats or n['plush'], [SUB1], face_mat=fm)
    blob('body', (0.03, 0.026, 0.034), (0, 0, 0.034))
    bm = bmesh.new(); bm_sphere(bm, (0.02, 0.006, 0.024), 16, 10, (0, -0.023, 0.032)); it.part('tummy', bm, n['plush_light'], [SUB1])
    blob('head', (0.027, 0.025, 0.025), (0, -0.002, 0.084))
    blob('muzzle', (0.0115, 0.009, 0.0085), (0, -0.024, 0.079), n['plush_light'])
    for s in (-1, 1):
        blob(f'ear_{s}', (0.0095, 0.0055, 0.0095), (s * 0.02, 0.0, 0.106))
        bm = bmesh.new(); bm_sphere(bm, (0.006, 0.002, 0.006), 12, 8, (s * 0.02, -0.0052, 0.105)); it.part(f'ear_inner_{s}', bm, n['plush_light'], [SUB1])
        blob(f'arm_{s}', (0.0095, 0.0095, 0.019), (s * 0.026, -0.008, 0.044))
        blob(f'leg_{s}', (0.012, 0.019, 0.011), (s * 0.017, -0.02, 0.011))
        bm = bmesh.new(); bm_sphere(bm, (0.008, 0.002, 0.0075), 12, 8, (s * 0.017, -0.0385, 0.011)); it.part(f'foot_pad_{s}', bm, n['plush_light'], [SUB1])
        bm = bmesh.new(); bm_sphere(bm, 0.0032, 12, 8, (s * 0.0095, -0.0225, 0.091)); it.part(f'eye_{s}', bm, n['bead'], [])
    bm = bmesh.new(); bm_sphere(bm, (0.0045, 0.003, 0.0032), 12, 8, (0, -0.0325, 0.0815)); it.part('nose', bm, n['bead'], [SUB1])
    bm = bmesh.new()
    for s in (-1, 1):
        bm_sphere(bm, (0.009, 0.004, 0.006), 12, 8, (s * 0.008, -0.024, 0.061))
    bm_sphere(bm, 0.0035, 10, 8, (0, -0.0265, 0.061))
    it.part('bow', bm, n['bow'], [SUB1])
    return it.finish()

# ------------------------------------------------------------------ 05 plastic apple (vs apple)
@item('plastic_apple', 'non_food')
def plastic_apple():
    it = Item('plastic_apple', 'non_food'); n = N()
    bm = bmesh.new(); apple_body(bm, smooth_only=True)              # same silhouette, perfectly smooth/symmetric
    it.part('body', bm, n['p_red'], [SUB1])
    seam_ring(it, 'mould_seam', 0.0468, 0.0, (D(90), 0, D(25)), n['p_seam'], 0.00055)
    bm = bmesh.new(); bm_lathe(bm, [(0.0026, 0.026), (0.0026, 0.056), (0.0031, 0.0575), (0, 0.058)], 12)   # straight, glossy plastic stem
    it.part('stem', bm, n['p_stem'], [])
    bm = bmesh.new(); vs = bm_sphere(bm, (0.017, 0.0085, 0.0018), 14, 6)
    deform(bm, lambda p: (p.x, p.y, p.z + 2.0 * p.x * p.x), vs)      # stiffer, more regular leaf
    it.part('leaf', bm, n['p_leaf'], [SUB1], loc=(0.015, 0.004, 0.0535), rot=(D(5), D(-22), D(20)))
    return it.finish()

# ------------------------------------------------------------------ 06 toy cheeseburger (vs cheeseburger)
@item('toy_cheeseburger', 'non_food')
def toy_cheeseburger():
    it = Item('toy_cheeseburger', 'non_food'); n = N()
    tm = dict(bun_base=n['t_bun_base'], bun=n['t_bun'], patty=n['t_patty'], cheese=n['t_cheese'], lettuce=n['t_lettuce'], seed_toy=n['seed_toy'], tomato=None)
    burger_layers(it, tm, toy=True)
    seam_ring(it, 'bun_seam', 0.0586, 0.0605, (0, 0, 0), n['t_seam'], 0.0006)
    seam_ring(it, 'base_seam', 0.0583, 0.0125, (0, 0, 0), n['t_seam'], 0.0006)
    return it.finish()

# ------------------------------------------------------------------ 07 vanilla ice cream candle (vs vanilla ice cream)
@item('vanilla_ice_cream_candle', 'non_food')
def vanilla_ice_cream_candle():
    it = Item('vanilla_ice_cream_candle', 'non_food'); n = N()
    bm = bmesh.new()
    bm_lathe(bm, [(0, 0), (0.019, 0), (0.0195, 0.003), (0.012, 0.006), (0.0125, 0.01), (0.031, 0.034), (0.0345, 0.039), (0.0325, 0.0405), (0.0, 0.039)], 48)
    it.part('cup', bm, [n['ceramic'], n['ceramic_rim']], [SUB1], face_mat=lambda f: 1 if f.calc_center_median().z > 0.036 or f.calc_center_median().z < 0.0035 else 0)
    bm = bmesh.new(); softserve(bm, 0.036, 0.0305, 2.6, 0.054, 0.0142)
    it.part('wax_swirl', bm, n['wax_vanilla'], [SUB1])
    wick(it, 0.036 + 0.054 + 0.0142 * 0.9 - 0.002, 0.001, 0.0, 0.013)
    return it.finish()

# ------------------------------------------------------------------ 08 cookies-and-cream candle (vs chocolate chip cookie)
@item('cookies_cream_candle', 'non_food')
def cookies_cream_candle():
    it = Item('cookies_cream_candle', 'non_food'); n = N()
    R = 0.036; H = 0.078
    bm = bmesh.new()
    bm_lathe(bm, [(0, 0.0), (R * 0.88, 0.0), (R, 0.006), (R, H - 0.008), (R * 0.93, H - 0.003), (R * 0.93, H)], 48)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.calc_center_median().z > H - 0.0005 and f.normal.z > 0.9], context='FACES')
    it.part('jar', bm, n['glass'], [SOLID(0.0022), SUB1])
    bm = bmesh.new(); bm_lathe(bm, [(R * 0.94, H - 0.0045), (R * 0.97, H - 0.0045), (R * 0.97, H + 0.0015), (R * 0.94, H + 0.0015)], 48, caps=False)
    it.part('rim_band', bm, n['lid_gold'], [BEV(0.0005, 2)])
    # wax fill with a gently swirled top
    bm = bmesh.new()
    bm_lathe(bm, [(0, 0.0025), (R * 0.9, 0.0025), (R * 0.94, 0.008), (R * 0.94, 0.056), (R * 0.75, 0.058), (R * 0.4, 0.0615), (0, 0.063)], 40,
             lambda th, h, r: 1 + (0.03 * math.sin(3 * th + h * 200) if h > 0.057 else 0))
    deform(bm, lambda p: (p.x, p.y, p.z + (0.0012 * math.sin(math.atan2(p.y, p.x) * 3 + math.hypot(p.x, p.y) * 260) if p.z > 0.057 else 0)))
    it.part('wax', bm, n['wax_cream'], [SUB1])
    # dark cookie chunks: on the swirled top and pressed against the glass (visible through it)
    bm = bmesh.new(); random.seed(44)
    def chunk(c, s):
        vs = bm_ico(bm, s, 1)
        k = (random.uniform(0.7, 1.3), random.uniform(0.7, 1.3), random.uniform(0.45, 0.8))
        q = Matrix.Rotation(random.uniform(0, TAU), 3, 'Z') @ Matrix.Rotation(random.uniform(-0.6, 0.6), 3, 'X')
        for v in vs: v.co = q @ V((v.co.x * k[0], v.co.y * k[1], v.co.z * k[2])) + V(c)
    for k in range(10):
        a = random.uniform(0, TAU); rr = random.uniform(0.004, R * 0.7)
        chunk((rr * math.cos(a), rr * math.sin(a), 0.0612 - 0.004 * (rr / R)), random.uniform(0.0035, 0.0055))
    for k in range(16):
        a = random.uniform(0, TAU); z = random.uniform(0.012, 0.052)
        chunk((R * 0.925 * math.cos(a), R * 0.925 * math.sin(a), z), random.uniform(0.003, 0.0048))
    it.part('cookie_bits', bm, n['cookie_bits'], [SUB1])
    # decorative cookie half on top (cookie disc + cream filling), leaning on the swirl
    bm = bmesh.new(); bm_lathe(bm, [(0, 0), (0.0125, 0), (0.0132, 0.0018), (0.0125, 0.0036), (0, 0.0036)], 24,
                              lambda th, h, r: 1 + 0.03 * math.cos(16 * th))
    deform(bm, lambda p: (p.x, p.y, p.z + (0.0005 if math.cos(math.atan2(p.y, p.x) * 16) > 0.7 and p.z > 0.003 else 0)))
    it.part('deco_cookie', bm, n['cookie_bits'], [SUB1], loc=(0.008, -0.004, 0.0625), rot=(D(28), D(-10), D(20)))
    bm = bmesh.new(); bm_lathe(bm, [(0, 0), (0.0115, 0), (0.0115, 0.002), (0, 0.002)], 24)
    it.part('deco_cream', bm, n['label_cream'], [SUB1], loc=(0.0078, -0.0055, 0.0655), rot=(D(28), D(-10), D(20)))
    wick(it, 0.063, -0.002, 0.003, 0.014)
    # label band around the jar
    bm = bmesh.new(); bm_lathe(bm, [(R + 0.0024, 0.022), (R + 0.0034, 0.022), (R + 0.0034, 0.041), (R + 0.0024, 0.041)], 48, caps=False)
    it.part('label', bm, [n['label_kraft'], n['label_band']], [], face_mat=lambda f: 1 if 0.029 < f.calc_center_median().z < 0.034 else 0)
    return it.finish()

# ------------------------------------------------------------------ 09 chocolate-shaped soap (vs chocolate bar)
@item('chocolate_soap', 'non_food')
def chocolate_soap():
    it = Item('chocolate_soap', 'non_food'); n = N()
    bm = bmesh.new(); choc_segments(bm, 4, 2, 0.026, 0.024, 0.0045, 0.006, 0.0032)
    it.part('soap', bm, n['soap_choc'], [BEV(0.0024, 4)])                 # softer, rounder moulded segments
    bm = bmesh.new(); bm_lathe(bm, [(0.0062, -0.0004), (0.0078, -0.0004), (0.0078, 0.0006), (0.0062, 0.0006)], 32, caps=False)
    for v in bm.verts: v.co.x *= 1.35
    it.part('emblem', bm, n['soap_choc'], [SUB1], loc=(-0.039, -0.012, 0.0105 + 0.0004))   # molded oval mark on one segment
    bm = bmesh.new(); bm_sphere(bm, (0.0032, 0.0022, 0.0008), 12, 6); it.part('emblem_dot', bm, n['soap_choc'], [SUB1], loc=(-0.039, -0.012, 0.0108))
    return it.finish()

# ------------------------------------------------------------------ 10 cupcake-shaped bath bomb (vs strawberry cupcake)
@item('cupcake_bath_bomb', 'non_food')
def cupcake_bath_bomb():
    it = Item('cupcake_bath_bomb', 'non_food'); n = N()
    bm = bmesh.new()   # moulded, ribbed solid base (no paper liner)
    bm_lathe(bm, [(0, 0), (0.0235, 0), (0.0245, 0.002), (0.031, 0.031), (0.0315, 0.033), (0, 0.033)], 48, lambda th, h, r: 1 + 0.025 * max(0.0, math.cos(16 * th)) ** 3)
    deform(bm, lambda p: (p + V((0, 0, 0))) if p.z < 0.0005 else (p.x * (1 + 0.004 * nz(p, 600)), p.y * (1 + 0.004 * nz(p, 600)), p.z))
    it.part('base', bm, n['bomb_base'], [SUB1])
    bm = bmesh.new()   # domed, stacked rings instead of a piped swirl
    bm_lathe(bm, [(0, 0.031), (0.0335, 0.031), (0.0345, 0.04), (0.028, 0.048), (0.0285, 0.054), (0.019, 0.062), (0.019, 0.067), (0.008, 0.074), (0, 0.075)], 40,
             lambda th, h, r: 1 + 0.02 * math.sin(6 * th))
    deform(bm, lambda p: (p.x * (1 + 0.006 * nz(p, 500)), p.y * (1 + 0.006 * nz(p, 500)), p.z + 0.0004 * nz(p, 700)))
    it.part('top', bm, n['bomb_top'], [SUB1])
    bm = bmesh.new(); random.seed(77)
    for k in range(18):
        a = random.uniform(0, TAU); u = random.uniform(0.0, 0.85)
        h = 0.04 + 0.034 * u; rr = 0.031 * (1 - u ** 1.2) + 0.006
        n_ = V((math.cos(a), math.sin(a), 0.8)).normalized(); q = n_.to_track_quat('Z', 'Y').to_matrix() @ Matrix.Rotation(random.uniform(0, TAU), 3, 'Z')
        vs = bm_sphere(bm, (0.0028, 0.0012, 0.0006), 8, 4)
        for v in vs: v.co = q @ v.co + V((rr * math.cos(a), rr * math.sin(a), h))
    it.part('sprinkles', bm, [n['bomb_spr'], n['bomb_spr2']], [], face_mat=lambda f: (f.index // 32) % 2)
    return it.finish()

# ------------------------------------------------------------------ 11 strawberry-scented slime (vs strawberry)
@item('strawberry_slime', 'non_food')
def strawberry_slime():
    it = Item('strawberry_slime', 'non_food'); n = N()
    bm = bmesh.new(); bm_lathe(bm, [(0, 0), (0.026, 0), (0.0275, 0.002), (0.029, 0.03), (0.0295, 0.031)], 40)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.calc_center_median().z > 0.0305], context='FACES')
    it.part('tub', bm, n['tub'], [SOLID(0.0012), SUB1])
    bm = bmesh.new(); bm_lathe(bm, [(0, 0), (0.0305, 0), (0.0305, 0.007), (0, 0.007)], 40)
    it.part('tub_lid', bm, n['tub_lid'], [BEV(0.0012, 2)], loc=(0.05, 0.004, 0.0), rot=(D(0), D(0), 0))
    bm = bmesh.new(); vs = bm_sphere(bm, 1, 32, 20)
    def blob(p):
        r = 1 + 0.12 * nz(p, 1.6, 2.0) + 0.04 * math.sin(math.atan2(p.y, p.x) * 5 + p.z * 4)
        q = V((p.x * 0.031 * r, p.y * 0.031 * r, p.z * 0.02 * r + 0.026))
        if q.z < 0.003: q.z = 0.003
        if math.hypot(q.x, q.y) > 0.0265 and q.z < 0.03: s = 0.0265 / math.hypot(q.x, q.y); q.x *= s; q.y *= s     # stays inside the tub walls
        return q
    deform(bm, blob, vs)
    it.part('slime', bm, n['slime'], [SUB1])
    # a soft overflow fold draping over the rim
    bm = bmesh.new(); bm_tube(bm, curve_pts((0.018, -0.012, 0.036), (0.034, -0.02, 0.022), (0.006, -0.002, 0.006), 9), [0.0062, 0.0066, 0.0064, 0.0058, 0.0052, 0.0047, 0.0042, 0.0038, 0.0034], 14)
    it.part('slime_drip', bm, n['slime'], [SUB1])
    return it.finish()

# ------------------------------------------------------------------ 12 watermelon-shaped sponge (vs watermelon slice)
@item('watermelon_sponge', 'non_food')
def watermelon_sponge():
    it = Item('watermelon_sponge', 'non_food'); n = N()
    Rr = 0.12; half = D(30)
    for name, z0, z1, mats, fm in (('scrub_rind', 0.0, 0.008, [n['sp_green']], None),
                                   ('pith', 0.008, 0.011, [n['sp_white']], None),
                                   ('flesh_foam', 0.011, 0.03, [n['sp_red'], n['sp_white'], n['sp_green']],
                                    lambda f: 2 if math.hypot(f.calc_center_median().x, f.calc_center_median().y) > Rr * 0.93 else (1 if math.hypot(f.calc_center_median().x, f.calc_center_median().y) > Rr * 0.87 else 0))):
        bm = wedge_rings(Rr, half, 14, 16, z0, z1); bm.normal_update()
        if name == 'flesh_foam': porous(bm, 0.0008, 260)
        it.part(name, bm, mats, [BEV(0.0035 if name == 'flesh_foam' else 0.002, 3)], face_mat=fm)
    bm = bmesh.new(); random.seed(21)           # printed (flat) seed marks, not 3D seeds
    for k in range(11):
        r = random.uniform(0.3, 0.75) * Rr; a = random.uniform(-half * 0.75, half * 0.75)
        vs = bm_sphere(bm, (0.0052, 0.003, 0.00035), 10, 4)
        R2 = Matrix.Rotation(a, 3, 'Z')
        for v in vs: v.co = R2 @ v.co + V((r * math.cos(a), r * math.sin(a), 0.0302))
    it.part('seed_print', bm, n['sp_seed'], [])
    return it.finish()

# ------------------------------------------------------------------ 13 candy-shaped eraser (vs wrapped candy)
@item('candy_eraser', 'non_food')
def candy_eraser():
    it = Item('candy_eraser', 'non_food'); n = N()
    candy_shapes(it, [n['rub_a']], None, end_mat=n['rub_b'], eraser=True)
    bm = bmesh.new(); bm_box(bm, 0.026, 0.0322, 0.004, (0, 0, 0.0145)); it.part('band', bm, n['rub_c'], [BEV(0.0012, 2)])
    return it.finish()

# ------------------------------------------------------------------ 14 lemon-scented soap (vs lemon)
@item('lemon_soap', 'non_food')
def lemon_soap():
    it = Item('lemon_soap', 'non_food'); n = N()
    bm = bmesh.new(); lemon_body(bm, pores=False)
    deform(bm, lambda p: (p.x, p.y, max(p.z, 0.004)))            # flat moulded base so it sits like a soap bar
    it.part('soap', bm, n['soap_lemon'], [SUB1])
    bm = bmesh.new(); vs = bm_sphere(bm, (0.013, 0.0065, 0.0012), 14, 6)
    it.part('leaf_emblem', bm, n['soap_leaf'], [SUB1], loc=(0.0, 0.0, 0.0565), rot=(0, 0, D(25)))       # molded leaf relief on top
    bm = bmesh.new(); bm_lathe(bm, [(0.0302, -0.006), (0.0312, -0.006), (0.0312, 0.006), (0.0302, 0.006)], 40, axis='X', caps=False)
    for v in bm.verts: v.co.z = v.co.z * 0.97 + 0.0285
    it.part('paper_band', bm, n['band_kraft'], [SUB1], loc=(-0.012, 0, 0))
    bm = bmesh.new(); bm_lathe(bm, [(0.0313, -0.0008), (0.0318, -0.0008), (0.0318, 0.0008), (0.0313, 0.0008)], 40, axis='X', caps=False)
    for v in bm.verts: v.co.z = v.co.z * 0.97 + 0.0285
    it.part('twine', bm, n['twine'], [SUB1], loc=(-0.012, 0, 0))
    return it.finish()

# ------------------------------------------------------------------ 15 butter-shaped candle (vs butter)
@item('butter_candle', 'non_food')
def butter_candle():
    it = Item('butter_candle', 'non_food'); n = N()
    butter_stick(it, n['wax_butter'], n['cpaper'], n['cprint'], top_dent=False)
    bm = bmesh.new(); bm_lathe(bm, [(0, 0.0298), (0.0075, 0.0298), (0.0078, 0.0302), (0, 0.0294)], 24)   # small melt pool around the wick
    it.part('melt_pool', bm, n['wax_butter'], [SUB1], loc=(-0.028, 0, 0))
    wick(it, 0.0302, -0.028, 0.0, 0.013)
    return it.finish()
