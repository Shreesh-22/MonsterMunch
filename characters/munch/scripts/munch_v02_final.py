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
TORSO_C, TORSO_R = V((0, 0.02, 0.44)), V((0.38, 0.31, 0.32))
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
        el = SH_R + V((-0.11, -0.06, -0.14)); paw = SH_R + V((-0.14, -0.1, -0.28))
        tube(bm, curve(SH_R, (el - SH_R).normalized(), (paw - el).normalized(), (paw - SH_R).length, 7),
             [0.13, 0.125, 0.115, 0.11, 0.105, 0.105, 0.1], 16)
        ellipsoid(bm, paw + V((0, -0.015, -0.025)), V((0.12, 0.115, 0.1)), 18, 12)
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
    d = p - HEAD_C
    az = math.degrees(math.atan2(d.x, -d.y)); el = math.degrees(math.atan2(d.z, math.hypot(d.x, d.y)))
    return -4 < az < 112 and -30 < el < 64

BACK_PORT = V((0.17, 0.27, 0.62))

def back_zone(p):
    return (p - BACK_PORT).length < 0.17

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
        if plate_zone(p) or face_zone(p) or belly_zone(p) or back_zone(p): continue
        if p.y < -0.2 and p.z < 0.72: continue                                     # whole front below the face stays smooth
        if p.x > 0.22 and 0.42 < p.z < 0.7 and p.y < 0.12: continue                 # robotic shoulder socket
        if any((p - q).length < 0.085 for q in placed): continue
        top = p.z > 1.08
        L = random.uniform(0.13, 0.2) * (0.9 if top else 1.0)
        R = random.uniform(0.05, 0.072)
        if top:   # crown: tufts sweep up and back
            bend = V((p.x * 0.6, 0.7, 0.2))
        else:     # elsewhere: fur falls down and slightly outward, with variety
            bend = V((random.uniform(-0.25, 0.25) + p.x * 0.4, random.uniform(-0.1, 0.25), -0.9))
        tuft(p, n, L, R, bend, lift=random.uniform(0.35, 0.65))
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

def remesh_body(c, voxel=0.011, target_tris=8200, with_tufts=True):
    bm = anatomy_bm()
    bvh = surface_bvh(bm)
    n_tufts = len(add_tufts(bm, bvh)) if with_tufts else 0
    me = bpy.data.meshes.new('Munch_Body'); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new('Munch_Body', me); c.objects.link(o)
    apply_mod(o, 'REMESH', mode='VOXEL', voxel_size=voxel, adaptivity=0.0)
    apply_mod(o, 'SMOOTH', factor=0.7, iterations=3)
    tris = sum(len(p.vertices) - 2 for p in o.data.polygons)
    if target_tris and tris > target_tris:
        apply_mod(o, 'DECIMATE', decimate_type='COLLAPSE', ratio=target_tris / tris, use_collapse_triangulate=True)
    for p in o.data.polygons: p.use_smooth = True
    return o, n_tufts


# ================================================================== materials
def srgb(h):
    h = h.lstrip('#'); c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple((x / 12.92) if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)

def material(name, rgb=None, rough=0.6, metal=0.0, emit=0.0, ecol=None, vcol=False, sheen=0.0, coat=0.0):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree; p = nt.nodes.get('Principled BSDF')
    for l in list(nt.links):
        if l.to_node == p and l.to_socket.name == 'Base Color': nt.links.remove(l)
    if vcol:
        a = nt.nodes.get('VCol') or nt.nodes.new('ShaderNodeVertexColor'); a.name = 'VCol'; a.layer_name = 'Col'
        a.location = (-400, 200); nt.links.new(a.outputs['Color'], p.inputs['Base Color'])
        m.diffuse_color = (*(rgb or (0.1, 0.5, 0.5)), 1)
    else:
        p.inputs['Base Color'].default_value = (*rgb, 1); m.diffuse_color = (*rgb, 1)
    p.inputs['Roughness'].default_value = rough
    p.inputs['Metallic'].default_value = metal
    if sheen:
        p.inputs['Sheen Weight'].default_value = sheen; p.inputs['Sheen Roughness'].default_value = 0.45
    if coat:
        p.inputs['Coat Weight'].default_value = coat; p.inputs['Coat Roughness'].default_value = 0.08
    if emit:
        p.inputs['Emission Color'].default_value = (*(ecol or rgb), 1); p.inputs['Emission Strength'].default_value = emit
    return m

TEAL, TEAL_DARK, CREAM = srgb('#0b8088'), srgb('#075a60'), srgb('#f4d7a0')
M = {}
def build_materials():
    M['body'] = material('M_Munch_Body', TEAL, 0.75, vcol=True, sheen=0.15)
    M['metal'] = material('M_Munch_Metal', srgb('#8e96a2'), 0.34, 0.35, coat=0.15)
    M['metaldark'] = material('M_Munch_MetalDark', srgb('#3b4252'), 0.42, 0.35)
    M['accent'] = material('M_Munch_Accent', srgb('#f2a11c'), 0.33, 0.15, coat=0.2)
    M['horn'] = material('M_Munch_Horn', srgb('#f2a80a'), 0.38, coat=0.25)
    M['white'] = material('M_Munch_EyeWhite', srgb('#fbfaf5'), 0.18, coat=0.5)
    M['pupil'] = material('M_Munch_Pupil', srgb('#0f1318'), 0.12, coat=0.6)
    M['glow'] = material('M_Munch_EyeGlow', srgb('#00b4e0'), 0.2, emit=4.0, ecol=srgb('#00d0ff'))
    M['mouth'] = material('M_Munch_Mouth', srgb('#5c1720'), 0.5, vcol=True)

# ================================================================== helpers on the finished body
def body_bvh(o):
    bm = bmesh.new(); bm.from_mesh(o.data); bm.transform(o.matrix_world)
    return BVHTree.FromBMesh(bm), bm

def surf(bvh, dirv, centre):
    p, n = hit(bvh, dirv, centre)
    return p, n.normalized()

def new_obj(name, me, c, mats):
    o = bpy.data.objects.new(name, me); c.objects.link(o)
    for m in (mats if isinstance(mats, list) else [mats]): o.data.materials.append(m)
    for p in o.data.polygons: p.use_smooth = True
    return o

def from_bm(bm, name, c, mats):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); return new_obj(name, me, c, mats)

def lathe(bm, base, axis, profile, seg=16):
    """profile: list of (t along axis in m, radius)"""
    q = axis.normalized().to_track_quat('Z', 'Y').to_matrix()
    rings = []
    for t, r in profile:
        rings.append([bm.verts.new(base + q @ V((math.cos(2 * math.pi * k / seg) * r, math.sin(2 * math.pi * k / seg) * r, t))) for k in range(seg)])
    for a, b in zip(rings, rings[1:]):
        for k in range(seg): bm.faces.new((a[k], a[(k + 1) % seg], b[(k + 1) % seg], b[k]))
    c0 = bm.verts.new(base + q @ V((0, 0, profile[0][0]))); c1 = bm.verts.new(base + q @ V((0, 0, profile[-1][0])))
    for k in range(seg):
        bm.faces.new((c0, rings[0][(k + 1) % seg], rings[0][k])); bm.faces.new((c1, rings[-1][k], rings[-1][(k + 1) % seg]))
    return rings

def torus(bm, centre, normal, R, r, seg=24, rseg=8):
    q = normal.normalized().to_track_quat('Z', 'Y').to_matrix()
    rings = []
    for i in range(seg):
        a = 2 * math.pi * i / seg; ca, sa = math.cos(a), math.sin(a)
        rings.append([bm.verts.new(centre + q @ V(((R + r * math.cos(2 * math.pi * j / rseg)) * ca, (R + r * math.cos(2 * math.pi * j / rseg)) * sa, r * math.sin(2 * math.pi * j / rseg)))) for j in range(rseg)])
    for i in range(seg):
        a, b = rings[i], rings[(i + 1) % seg]
        for j in range(rseg): bm.faces.new((a[j], b[j], b[(j + 1) % rseg], a[(j + 1) % rseg]))

def patch(bvh, centre, az_range, el_range, name, c, mat, offset=0.01, thick=0.02, nu=18, nv=12, bevel=True, ellipse=False):
    """clean-edged conforming plate: a (u,v) grid of rays shot at the body from around `centre`.
    az_range(v) -> (az0, az1) in degrees (0 = front/-Y, +90 = character's left/+X); el_range(u) -> (el0, el1)."""
    bm = bmesh.new(); grid = []
    for j in range(nv + 1):
        row = []
        for i in range(nu + 1):
            u, vv = i / nu, j / nv
            el0, el1 = el_range(u)
            el = math.radians(el0 + (el1 - el0) * vv)
            a0, a1 = az_range(vv)
            az = math.radians(a0 + (a1 - a0) * u)
            d = V((math.sin(az) * math.cos(el), -math.cos(az) * math.cos(el), math.sin(el)))
            pt, nn = hit(bvh, d, centre)
            if pt is None: pt, nn = centre + d * 0.3, d
            row.append(bm.verts.new(pt + nn.normalized() * offset))
        grid.append(row)
    for j in range(nv):
        for i in range(nu):
            if ellipse and ((i + 0.5) / nu - 0.5) ** 2 + ((j + 0.5) / nv - 0.5) ** 2 > 0.25: continue
            bm.faces.new((grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]))
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    o = from_bm(bm, name, c, mat)
    apply_mod(o, 'SMOOTH', factor=0.5, iterations=2)
    apply_mod(o, 'SOLIDIFY', thickness=thick, offset=-1.0, use_rim=True, use_even_offset=True)
    if bevel: apply_mod(o, 'BEVEL', width=0.005, segments=1, limit_method='ANGLE', angle_limit=math.radians(50))
    for p in o.data.polygons: p.use_smooth = True
    return o

def shell_from_body(body, keep, name, c, mat, offset=0.012, thick=0.02):
    """a conforming shell (plates/guards) cut from the body surface itself"""
    bm = bmesh.new(); bm.from_mesh(body.data)
    bm.faces.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if not keep(f.calc_center_median())], context='FACES')
    for v in bm.verts: v.co += v.normal * offset
    o = from_bm(bm, name, c, mat)
    apply_mod(o, 'SMOOTH', factor=0.6, iterations=4)
    apply_mod(o, 'SOLIDIFY', thickness=thick, offset=-1.0, use_rim=True)
    apply_mod(o, 'BEVEL', width=0.004, segments=1, limit_method='ANGLE')
    for p in o.data.polygons: p.use_smooth = True
    return o


# ================================================================== the head: mouth cavity, colours, face
def seam_x(z):
    return 0.012 * math.sin(z * 26.0) - 0.01           # gently wavy centre seam of the face plate

def in_plate(p):
    return p.x > seam_x(p.z) and p.y < 0.06 and 0.69 - 0.05 * max(0.0, p.x - 0.22) < p.z < 1.13

def cut_mouth(body, c, bvh):
    """boolean a smile-shaped opening into the muzzle and put a mouth interior behind it"""
    p, n = surf(bvh, V((0.02, -1, -0.33)), HEAD_C)
    mc = p - n * 0.01 + V((0, 0, -0.005))
    bm = bmesh.new()
    vs = ellipsoid(bm, mc, V((0.125, 0.075, 0.066)), 32, 16)                 # wide, friendly opening
    for v in vs:                                                            # smile: flatter top lip, rounder bottom
        d = v.co - mc
        if d.z > 0: v.co.z = mc.z + d.z * 0.55 - 0.18 * (d.x ** 2) * 0
        else: v.co.z = mc.z + d.z * 1.1
        v.co.z += 1.4 * d.x * d.x                                           # corners turn up
    cut = from_bm(bm, 'MouthCutter', c, M['mouth'])
    m = body.modifiers.new('Mouth', 'BOOLEAN'); m.operation = 'DIFFERENCE'; m.object = cut; m.solver = 'EXACT'
    dg = bpy.context.evaluated_depsgraph_get(); dg.update()
    new = bpy.data.meshes.new_from_object(body.evaluated_get(dg), depsgraph=dg)
    body.modifiers.remove(m); old = body.data; body.data = new; new.name = 'Munch_Body'
    if old.users == 0: bpy.data.meshes.remove(old)
    bpy.data.objects.remove(cut)
    # interior: dark mouth bag + tongue (vertex colours on one material)
    bm = bmesh.new()
    ellipsoid(bm, mc + n * -0.05, V((0.13, 0.085, 0.08)), 16, 10)
    tg = ellipsoid(bm, mc + n * -0.02 + V((0, 0, -0.04)), V((0.08, 0.055, 0.03)), 12, 8)
    bm.verts.index_update(); tongue_vi = set(v.index for v in tg)
    me = bpy.data.meshes.new('Munch_MouthInterior'); bm.to_mesh(me); bm.free()
    ca = me.color_attributes.new('Col', 'BYTE_COLOR', 'CORNER')
    for poly in me.polygons:
        for li in poly.loop_indices:
            vi = me.loops[li].vertex_index
            ca.data[li].color = (*(srgb('#e0707e') if vi in tongue_vi else srgb('#4a121a')), 1)
    mi = new_obj('Munch_MouthInterior', me, c, M['mouth'])
    # two small rounded upper teeth + a tiny fang (reference)
    bm = bmesh.new()
    side = n.cross(V((0, 0, 1))).normalized()
    for sx, w, h in ((-0.04, 0.027, 0.03), (0.04, 0.027, 0.03), (0.085, 0.013, 0.034)):
        t = mc + side * sx + V((0, 0, 0.034 - h * 0.5)) + n * 0.012
        ellipsoid(bm, t, V((w, 0.012, h * 0.6)), 8, 6)
    teeth = from_bm(bm, 'Munch_Teeth', c, M['white'])
    return mc, n, [mi, teeth]

def paint_body(body):
    me = body.data
    if 'Col' in me.color_attributes: me.color_attributes.remove(me.color_attributes['Col'])
    ca = me.color_attributes.new('Col', 'BYTE_COLOR', 'CORNER')
    def colour(co):
        # cream belly with a soft, slightly ragged fur edge reaching up to the chin
        e = (co.x / 0.255) ** 2 + ((co.z - 0.46) / 0.3) ** 2
        e += 0.12 * noise.noise(co * 14.0)
        front = max(0.0, min(1.0, (-co.y - 0.02) / 0.08))
        b = max(0.0, min(1.0, (1.0 - e) / 0.12)) * front
        sole = max(0.0, min(1.0, (0.03 - co.z) / 0.02))                      # cream paw pads under the feet
        b = max(b, sole)
        shade = 0.82 + 0.18 * min(1.0, co.z / 1.1)                          # gentle top-lit gradient
        t = tuple(TEAL[i] * shade for i in range(3))
        return tuple(t[i] * (1 - b) + CREAM[i] * b for i in range(3))
    vcols = [colour(v.co) for v in me.vertices]
    for poly in me.polygons:
        for li in poly.loop_indices:
            ca.data[li].color = (*vcols[me.loops[li].vertex_index], 1)
    me.color_attributes.active_color = ca

def build_eyes(c, bvh):
    parts = []
    # organic eye (character's right, -X): large, sunk into the face, with a soft upper lid
    p, n = surf(bvh, V((-0.43, -1, 0.2)), HEAD_C)
    R3 = n.to_track_quat('Z', 'Y').to_matrix()
    ec = p - n * 0.035
    bm = bmesh.new(); ellipsoid(bm, ec, V((0.125, 0.135, 0.095)), 24, 16, R3); parts.append(from_bm(bm, 'Munch_EyeWhite', c, M['white']))
    look = (n + V((0.25, 0, 0.05))).normalized()
    bm = bmesh.new(); ellipsoid(bm, ec + look * 0.075 + V((0.006, 0, -0.004)), V((0.078, 0.088, 0.03)), 20, 12, look.to_track_quat('Z', 'Y').to_matrix())
    parts.append(from_bm(bm, 'Munch_Pupil', c, M['pupil']))
    bm = bmesh.new()
    ellipsoid(bm, ec + look * 0.104 + V((-0.025, 0, 0.035)), V((0.026, 0.026, 0.012)), 10, 8, R3)
    ellipsoid(bm, ec + look * 0.1 + V((0.03, 0, -0.035)), V((0.012, 0.012, 0.006)), 8, 6, R3)
    parts.append(from_bm(bm, 'Munch_EyeHighlights', c, M['white']))
    # soft upper eyelid (same fur material, follows the eyeball)
    bm = bmesh.new()
    vs = ellipsoid(bm, ec, V((0.138, 0.148, 0.108)), 24, 16, R3)
    up = V((0, 0, 1))
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if (v.co - ec).dot(up) < 0.075 + 0.25 * abs((v.co - ec).dot(n.cross(up).normalized()))], context='VERTS')
    lid = from_bm(bm, 'Munch_Eyelid', c, M['body'])
    me = lid.data; ca = me.color_attributes.new('Col', 'BYTE_COLOR', 'CORNER')
    for d in ca.data: d.color = (*TEAL_DARK, 1)
    apply_mod(lid, 'SOLIDIFY', thickness=0.012, offset=1.0)
    parts.append(lid)
    # robotic eye (character's left, +X): housing ring sunk into the plate, recessed glowing lens
    p, n = surf(bvh, V((0.43, -1, 0.2)), HEAD_C)
    pc = p + n * 0.012
    bm = bmesh.new()
    lathe(bm, pc - n * 0.03, n, [(0.0, 0.13), (0.03, 0.135), (0.045, 0.128), (0.05, 0.11), (0.045, 0.098)], 32)
    parts.append(from_bm(bm, 'Munch_RoboEyeHousing', c, M['metaldark']))
    bm = bmesh.new(); torus(bm, pc + n * 0.016, n, 0.118, 0.012, 28, 6); parts.append(from_bm(bm, 'Munch_RoboEyeRim', c, M['metal']))
    bm = bmesh.new()
    lathe(bm, pc - n * 0.01, n, [(0.0, 0.098), (0.03, 0.097), (0.036, 0.085), (0.04, 0.0)], 32)
    parts.append(from_bm(bm, 'Munch_RoboEyeLens', c, M['glow']))
    bm = bmesh.new(); ellipsoid(bm, pc + n * 0.034 + V((-0.02, 0, 0.022)), V((0.02, 0.02, 0.008)), 10, 6, n.to_track_quat('Z', 'Y').to_matrix())
    parts.append(from_bm(bm, 'Munch_RoboEyeGlint', c, M['white']))
    return parts

def build_horns(c, bvh):
    bm = bmesh.new()
    for s in (-1, 1):
        p, n = surf(bvh, V((s * 0.62, -0.08, 0.78)), HEAD_C)
        base = p - n * 0.05
        N = 10; pts = []; radii = []
        for i in range(N):
            t = i / (N - 1)
            pts.append(base + V((s * (0.10 * t - 0.085 * t * t), -0.02 * t, 0.27 * t)))
            radii.append(0.082 * (1 - t ** 1.25) + 0.004)
        tube(bm, pts, radii, 12)
    return from_bm(bm, 'Munch_Horns', c, M['horn'])

def build_ear(c, bvh):
    p, n = surf(bvh, V((1, 0.12, -0.06)), HEAD_C)
    pc = p + n * 0.012
    bm = bmesh.new(); torus(bm, pc + n * 0.012, n, 0.07, 0.024, 22, 8); ring = from_bm(bm, 'Munch_EarRing', c, M['accent'])
    bm = bmesh.new(); lathe(bm, pc - n * 0.02, n, [(0.0, 0.06), (0.035, 0.058), (0.045, 0.045), (0.048, 0.0)], 24)
    cap = from_bm(bm, 'Munch_EarCap', c, M['metal'])
    bm = bmesh.new(); lathe(bm, pc + n * 0.026, n, [(0.0, 0.022), (0.006, 0.02), (0.008, 0.0)], 16)
    dot = from_bm(bm, 'Munch_EarLight', c, M['glow'])
    return [ring, cap, dot]

# ================================================================== robotic arm (follows the same anatomy as the organic arm)
def build_robot_arm(c, bvh):
    parts = []
    sh, n = surf(bvh, V((1, -0.05, 0.12)), TORSO_C + V((0, 0, 0.12)))
    el = SH_L + V((0.12, -0.04, -0.15)); wr = SH_L + V((0.15, -0.08, -0.29)); hd = wr + V((0.008, -0.02, -0.065))
    # shoulder cap: a rounded pauldron hugging the shoulder
    bm = bmesh.new(); ellipsoid(bm, sh + n * 0.0, V((0.135, 0.13, 0.12)), 24, 14); parts.append(from_bm(bm, 'Munch_MechShoulder', c, M['metal']))
    bm = bmesh.new(); torus(bm, sh + n * 0.07, n, 0.06, 0.016, 20, 6); parts.append(from_bm(bm, 'Munch_MechShoulderRing', c, M['accent']))
    # upper arm (dark core) and elbow joint
    bm = bmesh.new(); lathe(bm, sh + n * 0.03, (el - sh), [(0.0, 0.07), ((el - sh).length * 0.6, 0.064), ((el - sh).length, 0.06)], 16)
    parts.append(from_bm(bm, 'Munch_MechUpperArm', c, M['metaldark']))
    bm = bmesh.new(); ellipsoid(bm, el, V((0.07, 0.07, 0.07)), 14, 10); parts.append(from_bm(bm, 'Munch_MechElbow', c, M['accent']))
    # forearm gauntlet: chunky, tapered, one piece
    ax = wr - el; L = ax.length
    bm = bmesh.new(); lathe(bm, el + ax.normalized() * 0.03, ax, [(0.0, 0.07), (0.02, 0.088), (L * 0.45, 0.1), (L * 0.85, 0.092), (L - 0.02, 0.085), (L - 0.005, 0.07)], 20)
    parts.append(from_bm(bm, 'Munch_MechForearm', c, M['metal']))
    bm = bmesh.new(); torus(bm, wr - ax.normalized() * 0.01, ax, 0.078, 0.016, 20, 6); parts.append(from_bm(bm, 'Munch_MechWristBand', c, M['accent']))
    # hand: rounded palm + three chunky segmented fingers + thumb
    bm = bmesh.new(); ellipsoid(bm, hd, V((0.075, 0.065, 0.06)), 18, 12)
    fwd = V((0.05, -0.35, -1)).normalized(); side = V((1, 0, 0))
    for k in (-1, 0, 1):
        b0 = hd + side * 0.042 * k + fwd * 0.045
        tube(bm, curve(b0, fwd, (fwd + V((0, -0.5, 0.15))).normalized(), 0.085, 5), [0.027, 0.026, 0.024, 0.022, 0.016], 10)
    b0 = hd + V((-0.065, -0.03, 0.0))
    tube(bm, curve(b0, V((-0.5, -0.6, -0.5)).normalized(), V((0.1, -1, -0.3)).normalized(), 0.07, 4), [0.026, 0.024, 0.021, 0.015], 10)
    parts.append(from_bm(bm, 'Munch_MechHand', c, M['metal']))
    bm = bmesh.new()
    for k in (-1, 0, 1):
        ellipsoid(bm, hd + side * 0.042 * k + fwd * 0.05, V((0.022, 0.022, 0.022)), 8, 6)
    parts.append(from_bm(bm, 'Munch_MechKnuckles', c, M['metaldark']))
    return parts, sh

def build_body_details(body, c, bvh, sh):
    parts = []
    # face plate: the character's left half of the face and temple, from the centre seam back to the ear
    parts.append(patch(bvh, HEAD_C, lambda v: (2.0 + 2.5 * math.sin(v * 9.0), 104.0),
                       lambda u: (-24.0 + 14.0 * u, 60.0 - 12.0 * u), 'Munch_FacePlate', c, M['metal'], 0.012, 0.022, 18, 13))
    # rivets along the plate seam + a cheek bolt
    bm = bmesh.new()
    for el in (-12, 8, 28, 46):
        az = math.radians(9); e = math.radians(el)
        p, n = surf(bvh, V((math.sin(az) * math.cos(e), -math.cos(az) * math.cos(e), math.sin(e))), HEAD_C)
        if p is not None: ellipsoid(bm, p + n * 0.033, V((0.011, 0.011, 0.008)), 8, 6, n.to_track_quat('Z', 'Y').to_matrix())
    parts.append(from_bm(bm, 'Munch_Rivets', c, M['metaldark']))
    # robotic shin guard on the left leg + knee bolt
    # shin guard wrapping the front/outer side of the left lower leg
    hp, ft = HIP[1], FOOT[1] + V((0, 0.01, 0.05))
    axis = (hp - ft).normalized(); q = axis.to_track_quat('Z', 'Y').to_matrix()
    bm = bmesh.new(); rows = []
    for j, t in enumerate((0.05, 0.3, 0.55, 0.78)):
        cen = ft + (hp - ft) * t
        r = 0.112 + 0.018 * t + 0.013
        row = []
        for i in range(13):
            a = math.radians(-95 + 190 * i / 12)          # wraps the front and outer side (a=0 faces -Y)
            row.append(bm.verts.new(cen + q @ V((math.sin(a) * r * 1.02, -math.cos(a) * r, 0))))
        rows.append(row)
    for j in range(len(rows) - 1):
        for i in range(12): bm.faces.new((rows[j][i], rows[j][i + 1], rows[j + 1][i + 1], rows[j + 1][i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    shin = from_bm(bm, 'Munch_MechShin', c, M['metal'])
    apply_mod(shin, 'SOLIDIFY', thickness=0.016, offset=-1.0, use_rim=True)
    apply_mod(shin, 'BEVEL', width=0.004, segments=2, limit_method='ANGLE', angle_limit=math.radians(50))
    for pp in shin.data.polygons: pp.use_smooth = True
    parts.append(shin)
    p, n = surf(bvh, V((1, -0.25, 0)), HIP[1] + V((0, 0, -0.03)))
    bm = bmesh.new(); lathe(bm, p, n, [(0.0, 0.045), (0.02, 0.043), (0.026, 0.03), (0.028, 0.0)], 20); parts.append(from_bm(bm, 'Munch_MechKnee', c, M['accent']))
    # back plate on the upper-left back + two cables over the shoulder to the arm
    # back port: rounded mechanical housing on the upper-left back, with the cables feeding the arm
    bp, bn = surf(bvh, BACK_PORT - TORSO_C, TORSO_C + V((0, 0, 0.15)))
    Rb = bn.to_track_quat('Z', 'Y').to_matrix()
    bm = bmesh.new(); ellipsoid(bm, bp, V((0.12, 0.13, 0.05)), 20, 12, Rb); parts.append(from_bm(bm, 'Munch_BackPort', c, M['metal']))
    bm = bmesh.new(); torus(bm, bp + bn * 0.04, bn, 0.06, 0.014, 20, 6); parts.append(from_bm(bm, 'Munch_BackPortRing', c, M['accent']))
    bm = bmesh.new(); lathe(bm, bp + bn * 0.03, bn, [(0.0, 0.05), (0.02, 0.045), (0.024, 0.0)], 16); parts.append(from_bm(bm, 'Munch_BackPortCore', c, M['metaldark']))
    bm = bmesh.new()
    for off in (-0.03, 0.03):
        a = bp + bn * 0.03 + V((0.08, -0.02, off))
        b = sh + V((0.06, 0.06, off - 0.02))
        mid = (a + b) / 2 + (bn + V((0.6, 0, 0))).normalized() * 0.05
        tube(bm, [a, a.lerp(mid, 0.6), mid, mid.lerp(b, 0.6), b], [0.015] * 5, 8)
    parts.append(from_bm(bm, 'Munch_Cables', c, M['accent']))
    return parts

def build_claws(c, bvh):
    bm = bmesh.new()
    def claw(base, d, L=0.04, r=0.017):
        tube(bm, curve(base, d, (d + V((0, 0, -0.6))).normalized(), L, 4), [r, r * 0.8, r * 0.5, 0.003], 8)
    for ft in FOOT:
        for k in (-1, 0, 1):
            b = ft + V((k * 0.06, -0.13, 0.02))
            if ft.x > 0: b += V((0, 0.0, 0.0))
            claw(b, V((k * 0.15, -1, 0.1)).normalized(), 0.04, 0.02)
    paw = SH_R + V((-0.14, -0.1, -0.28))
    for k in (-1, 0, 1):
        claw(paw + V((k * 0.045, -0.1, -0.06)), V((k * 0.12, -0.75, -0.65)).normalized(), 0.045, 0.02)
    o = from_bm(bm, 'Munch_Claws', c, M['body'])
    ca = o.data.color_attributes.new('Col', 'BYTE_COLOR', 'CORNER')
    for d in ca.data: d.color = (*CREAM, 1)
    return o

# ================================================================== full build
def build(with_tufts=True):
    build_materials()
    c = col('MUNCH_v02')
    body, ntufts = remesh_body(c, with_tufts=with_tufts)
    body.data.materials.append(M['body'])
    bvh, _bm = body_bvh(body)
    mc, mn, mouth_parts = cut_mouth(body, c, bvh)
    bvh, _bm = body_bvh(body)
    paint_body(body)
    parts = [body] + mouth_parts
    parts += build_eyes(c, bvh)
    parts.append(build_horns(c, bvh))
    parts += build_ear(c, bvh)
    arm, sh = build_robot_arm(c, bvh); parts += arm
    parts += build_body_details(body, c, bvh, sh)
    parts.append(build_claws(c, bvh))
    root = bpy.data.objects.new('Munch', None); c.objects.link(root); root.empty_display_size = 0.4
    for o in parts: o.parent = root
    return root, parts, ntufts

def stats(parts):
    dg = bpy.context.evaluated_depsgraph_get(); tot = 0; mats = set(); rows = []
    for o in parts:
        ev = o.evaluated_get(dg); me = ev.to_mesh(); me.calc_loop_triangles(); t = len(me.loop_triangles); ev.to_mesh_clear()
        tot += t; mats |= {m.name for m in o.data.materials if m}; rows.append((o.name, t))
    return tot, sorted(mats), rows
