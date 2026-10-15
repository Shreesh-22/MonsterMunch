# mmc_munch_v02 — sculpt-style rebuild of Munch.
# One continuous organic body (union of anatomy volumes + fur tufts -> voxel remesh -> relax -> decimate),
# vertex-colour fur/belly on a single material, robotic parts derived from the body surface so they conform.
# Character faces -Y, feet on z = 0, robotic side = character's LEFT = +X.
import bpy, bmesh, math, random
from mathutils import Vector, Matrix, noise
from mathutils.bvhtree import BVHTree

V = Vector

# ------------------------------------------------------------------ anatomy (metres)
HEAD_C, HEAD_R = V((0, 0.0, 0.88)), V((0.43, 0.37, 0.36))
TORSO_C, TORSO_R = V((0, 0.02, 0.43)), V((0.33, 0.29, 0.30))
BELLY_C, BELLY_R = V((0, -0.10, 0.41)), V((0.25, 0.21, 0.24))
CHEEKS = [(V((s * 0.25, -0.18, 0.73)), V((0.17, 0.15, 0.13))) for s in (-1, 1)]
MUZZLE_C, MUZZLE_R = V((0, -0.22, 0.76)), V((0.21, 0.16, 0.12))
HIP = [V((s * 0.17, 0.0, 0.22)) for s in (-1, 1)]
FOOT = [V((s * 0.19, -0.05, 0.065)) for s in (-1, 1)]
SH_L, SH_R = V((0.31, -0.01, 0.57)), V((-0.31, -0.01, 0.57))   # L = robotic (+X)

def col(name, parent=None):
    c = bpy.data.collections.get(name)
    if not c:
        c = bpy.data.collections.new(name); (parent or bpy.context.scene.collection).children.link(c)
    return c

def ellipsoid(bm, c, r, u=24, v=16, rot=None):
    res = bmesh.ops.create_uvsphere(bm, u_segments=u, v_segments=v, radius=1)
    M = Matrix.Translation(c) @ (rot.to_4x4() if rot else Matrix.Identity(4)) @ Matrix.Diagonal((r.x, r.y, r.z, 1))
    bmesh.ops.transform(bm, matrix=M, verts=res['verts'])
    return res['verts']

def tube(bm, pts, radii, seg=12, cap=True):
    rings = []
    for i, p in enumerate(pts):
        t = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        q = t.to_track_quat('Z', 'Y').to_matrix()
        ring = [bm.verts.new(p + q @ V((math.cos(2 * math.pi * k / seg) * radii[i], math.sin(2 * math.pi * k / seg) * radii[i], 0))) for k in range(seg)]
        rings.append(ring)
    for a, b in zip(rings, rings[1:]):
        for k in range(seg):
            bm.faces.new((a[k], a[(k + 1) % seg], b[(k + 1) % seg], b[k]))
    if cap:
        bm.faces.new(list(reversed(rings[0])))
        bm.faces.new(rings[-1])
    return rings

def curve(p0, d0, d1, L, n=7):
    """quadratic-ish curve starting at p0 heading d0, bending toward d1"""
    pts = []
    for i in range(n):
        t = i / (n - 1)
        d = (d0 * (1 - t) + d1 * t).normalized()
        pts.append(p0 + (d0 * (t - t * t / 2) + d1 * (t * t / 2)) * L)
    return pts

# ------------------------------------------------------------------ body volumes
def anatomy_bm(arm_organic=True):
    bm = bmesh.new()
    ellipsoid(bm, HEAD_C, HEAD_R, 32, 20)
    ellipsoid(bm, TORSO_C, TORSO_R, 28, 18)
    ellipsoid(bm, BELLY_C, BELLY_R, 24, 16)
    for c, r in CHEEKS: ellipsoid(bm, c, r, 20, 14)
    ellipsoid(bm, MUZZLE_C, MUZZLE_R, 24, 14)
    ellipsoid(bm, V((0, 0.02, 0.62)), V((0.30, 0.27, 0.16)), 24, 12)       # neck fill (soft waist under the head)
    for hp, ft in zip(HIP, FOOT):                                          # legs + feet
        tube(bm, [hp, hp.lerp(ft, 0.5) + V((0, -0.01, 0)), ft + V((0, 0.01, 0.05))], [0.13, 0.12, 0.105], 16)
        ellipsoid(bm, ft, V((0.125, 0.155, 0.07)), 20, 12)
    if arm_organic:                                                        # organic (right) arm: soft tapered
        el = SH_R + V((-0.11, -0.05, -0.15)); paw = SH_R + V((-0.14, -0.09, -0.31))
        tube(bm, curve(SH_R, (el - SH_R).normalized(), (paw - el).normalized(), (paw - SH_R).length, 7),
             [0.12, 0.11, 0.1, 0.095, 0.09, 0.09, 0.088], 16)
        ellipsoid(bm, paw + V((0, -0.01, -0.02)), V((0.105, 0.1, 0.09)), 18, 12)
    ellipsoid(bm, V((0, 0.30, 0.27)), V((0.075, 0.07, 0.065)), 14, 10)     # tail nub
    return bm

def surface_bvh(bm):
    return BVHTree.FromBMesh(bm)

def hit(bvh, origin_dir, centre):
    """outermost surface point along the ray from far outside toward `centre`"""
    d = origin_dir.normalized()
    loc, nor, idx, dist = bvh.ray_cast(centre + d * 3.0, -d, 6.0)
    return loc, nor

# ------------------------------------------------------------------ fur tufts (merged into the body before remesh)
def plate_zone(p):
    return p.x > 0.0 and p.z > 0.72 and p.y < 0.08

def face_zone(p):
    return p.y < -0.18 and abs(p.x) < 0.34 and 0.62 < p.z < 1.05

def belly_zone(p):
    return p.y < -0.12 and (p.x / 0.27) ** 2 + ((p.z - 0.42) / 0.27) ** 2 < 1

def add_tufts(bm, bvh, seed=3):
    random.seed(seed)
    placed = []
    def tuft(base, nrm, direction, L, R, bend=V((0, 0, -1)), n=6):
        d0 = (nrm * 0.55 + direction * 0.45).normalized()
        d1 = (d0 + bend * 0.9).normalized()
        pts = curve(base - nrm * 0.03, d0, d1, L, n)
        radii = [R * (1 - (i / (n - 1)) ** 1.15) + 0.004 for i in range(n)]
        tube(bm, pts, radii, 10)
        placed.append(base)
    # crown: a soft swirl of upward/backward tufts between and around the horns
    for k in range(9):
        a = -0.9 + 1.8 * k / 8
        dirv = V((math.sin(a) * 0.7, 0.15 + 0.1 * random.random(), 1.0))
        p, n = hit(bvh, dirv, HEAD_C)
        if p is None or plate_zone(p): continue
        tuft(p, n, V((math.sin(a) * 0.4, 0.5, 0.6)).normalized(), 0.13 + 0.05 * random.random(), 0.07, V((math.sin(a) * 0.3, 0.6, -0.2)))
    # cheek tufts: outward + down, both sides (robotic side only below the plate)
    for s in (-1, 1):
        for k in range(4):
            dirv = V((s * 1.0, -0.35 + 0.18 * k, -0.25 - 0.12 * k))
            p, n = hit(bvh, dirv, HEAD_C)
            if p is None or plate_zone(p): continue
            tuft(p, n, V((s, -0.2, -0.6)).normalized(), 0.12 + 0.03 * random.random(), 0.065, V((s * 0.3, 0, -0.8)))
    # head back + sides: layered fluffy rows (the back silhouette)
    for row, zc in enumerate((1.05, 0.92, 0.78)):
        for k in range(9):
            a = math.radians(-115 + 230 * k / 8 + random.uniform(-8, 8))
            dirv = V((math.sin(a), math.cos(a), (zc - HEAD_C.z) * 2.2))
            p, n = hit(bvh, dirv, HEAD_C)
            if p is None or plate_zone(p) or face_zone(p) or p.y < -0.12: continue
            tuft(p, n, V((0, 0, -1)), 0.11 + 0.05 * random.random(), 0.075 + 0.015 * random.random())
    # shoulders + upper back + torso sides
    for k in range(16):
        a = math.radians(-110 + 220 * k / 15 + random.uniform(-6, 6))
        for zc, L in ((0.58, 0.12), (0.40, 0.11)):
            dirv = V((math.sin(a), math.cos(a), (zc - TORSO_C.z) * 1.6))
            p, n = hit(bvh, dirv, TORSO_C)
            if p is None or belly_zone(p) or (abs(p.x) > 0.28 and p.y < -0.05 and zc > 0.5): continue
            if p.x > 0.2 and zc > 0.5 and p.y < 0.1: continue                # robotic shoulder socket
            tuft(p, n, V((0, 0, -1)), L + 0.04 * random.random(), 0.07)
    # belly rim: small tufts overlapping the cream edge
    for k in range(10):
        a = math.radians(-150 + 300 * k / 9)
        ex, ez = math.sin(a) * 0.27, 0.42 + math.cos(a) * 0.27
        p, n = hit(bvh, V((ex, -1.0, ez - TORSO_C.z)), V((0, 0, TORSO_C.z)))
        if p is None or ez < 0.22: continue
        tuft(p, n, V((-math.sin(a) * 0.3, -0.2, -0.7)).normalized(), 0.07, 0.045)
    # organic arm (elbow + forearm outer side) and ankle fluff
    for t in (0.35, 0.6):
        base = SH_R + V((-0.14, -0.06, -0.31)) * t + V((-0.1, 0.02, 0.0))
        tuft(base, V((-1, 0.2, 0)).normalized(), V((-0.3, 0.2, -1)).normalized(), 0.1, 0.06)
    for ft in FOOT:
        for k in range(4):
            a = math.radians(-60 + 120 * k / 3) + (math.pi if ft.x < 0 else 0) * 0
            base = ft + V((math.sin(a) * 0.12 * (1 if ft.x > 0 else -1), math.cos(a) * 0.1 + 0.02, 0.1))
            if ft.x > 0 and base.y < -0.02: continue                          # robotic shin plate in front
            tuft(base, (base - ft).normalized(), V((0, 0, -1)), 0.07, 0.05)
    return placed

# ------------------------------------------------------------------ build the sculpted body
def apply_mod(o, typ, **kw):
    """apply one modifier without operators (works in background / empty-window contexts)"""
    m = o.modifiers.new(typ.title(), typ)
    for k, v in kw.items(): setattr(m, k, v)
    dg = bpy.context.evaluated_depsgraph_get()
    new = bpy.data.meshes.new_from_object(o.evaluated_get(dg), depsgraph=dg)
    o.modifiers.remove(m)
    old = o.data; o.data = new; new.name = old.name
    if old.users == 0: bpy.data.meshes.remove(old)

def remesh_body(c, voxel=0.011, target_tris=9000, with_tufts=True):
    bm = anatomy_bm()
    bvh = surface_bvh(bm)
    n_tufts = len(add_tufts(bm, bvh)) if with_tufts else 0
    me = bpy.data.meshes.new('Munch_Body'); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new('Munch_Body', me); c.objects.link(o)
    apply_mod(o, 'REMESH', mode='VOXEL', voxel_size=voxel, adaptivity=0.0)
    apply_mod(o, 'SMOOTH', factor=0.8, iterations=6)
    tris = sum(len(p.vertices) - 2 for p in o.data.polygons)
    if target_tris and tris > target_tris:
        apply_mod(o, 'DECIMATE', decimate_type='COLLAPSE', ratio=target_tris / tris, use_collapse_triangulate=True)
    for p in o.data.polygons: p.use_smooth = True
    return o, n_tufts
