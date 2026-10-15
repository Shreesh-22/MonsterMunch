# mmc_munch_v02 — sculpt-style rebuild of Munch.
# One continuous organic body (union of anatomy volumes + fur tufts -> voxel remesh -> relax -> decimate),
# vertex-colour fur/belly on a single material, robotic parts derived from the body surface so they conform.
# Character faces -Y, feet on z = 0, robotic side = character's LEFT = +X.
import bpy, bmesh, math, random
from mathutils import Vector, Matrix, noise
from mathutils.bvhtree import BVHTree

V = Vector

# ------------------------------------------------------------------ anatomy (metres)
HEAD_C, HEAD_R = V((0, 0.0, 0.86)), V((0.43, 0.37, 0.39))
TORSO_C, TORSO_R = V((0, 0.02, 0.45)), V((0.35, 0.30, 0.32))
BELLY_C, BELLY_R = V((0, -0.10, 0.41)), V((0.25, 0.21, 0.24))
CHEEKS = [(V((s * 0.27, -0.12, 0.72)), V((0.17, 0.17, 0.14))) for s in (-1, 1)]
MUZZLE_C, MUZZLE_R = V((0, -0.17, 0.73)), V((0.24, 0.19, 0.13))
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
    ellipsoid(bm, V((0, 0.02, 0.66)), V((0.37, 0.31, 0.2)), 24, 12)        # neck fill: head flows into the torso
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
    """soft fur clumps scattered over head, shoulders, back and sides; varied size and bend, never on face/belly/plate"""
    random.seed(seed)
    placed = []
    def tuft(base, nrm, L, R, bend, lift=0.35):
        # a lock of fur lying ALONG the surface (downhill), tip lifting slightly away from the body
        tdir = (bend - nrm * bend.dot(nrm))
        tdir = tdir.normalized() if tdir.length > 1e-4 else V((0, 0, -1))
        d0 = (tdir * 0.85 + nrm * 0.2).normalized()
        d1 = (tdir * 0.7 + nrm * lift).normalized()
        n = 7
        pts = curve(base - nrm * 0.035, d0, d1, L, n)
        radii = [R * (0.85 + 0.15 * math.sin(math.pi * min(1, i / (n - 1) * 1.6))) * (1 - (i / (n - 1)) ** 2.2) + 0.007 for i in range(n)]
        tube(bm, pts, radii, 10)
        placed.append(base)
    tries = 0
    while len(placed) < 85 and tries < 4000:
        tries += 1
        dirv = V((random.uniform(-1, 1), random.uniform(-0.6, 1), random.uniform(-0.8, 1.0)))
        if dirv.length < 0.2: continue
        centre = HEAD_C if dirv.z > -0.2 and random.random() < 0.6 else TORSO_C
        p, n = hit(bvh, dirv, centre)
        if p is None or p.z < 0.25: continue
        if plate_zone(p) or face_zone(p) or belly_zone(p): continue
        if p.y < -0.2 and p.z < 0.72: continue                                     # whole front below the face stays smooth
        if p.x > 0.22 and 0.42 < p.z < 0.7 and p.y < 0.12: continue                 # robotic shoulder socket
        if any((p - q).length < 0.085 for q in placed): continue
        top = p.z > 1.08
        L = random.uniform(0.13, 0.2) * (0.9 if top else 1.0)
        R = random.uniform(0.055, 0.08)
        if top:   # crown: tufts sweep up and back
            bend = V((p.x * 0.6, 0.7, 0.2))
        else:     # elsewhere: fur falls down and slightly outward, with variety
            bend = V((random.uniform(-0.25, 0.25) + p.x * 0.4, random.uniform(-0.1, 0.25), -0.9))
        tuft(p, n, L, R, bend)
    # cheek tufts: the two signature fluffy cheek clumps, outward and down (organic side larger)
    for s in (-1, 1):
        for k in range(3):
            dirv = V((s * 1.0, -0.55 + 0.25 * k, -0.35 - 0.1 * k))
            p, n = hit(bvh, dirv, HEAD_C)
            if p is None or (s > 0 and p.z > 0.72): continue
            tuft(p, n, 0.15 - 0.02 * k, 0.07, V((s * 0.5, -0.1, -0.8)), lift=0.6)
    # organic arm fluff + ankle fluff
    for t in (0.3, 0.6):
        base = SH_R + V((-0.14, -0.06, -0.31)) * t + V((-0.09, 0.02, 0.0))
        tuft(base, V((-1, 0.25, 0.1)).normalized(), 0.1, 0.065, V((-0.2, 0.1, -0.9)))
    for ft in FOOT:
        for k in range(3):
            a = math.radians(-50 + 50 * k)
            sx = 1 if ft.x > 0 else -1
            base = ft + V((math.sin(a) * 0.11 * sx, 0.06 + math.cos(a) * 0.03, 0.11))
            tuft(base, (base - ft).normalized(), 0.07, 0.055, V((0, 0, -1)))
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
