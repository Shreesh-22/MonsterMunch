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

# ====================================================================================================
# v03 refinements — later definitions override the v02 versions above
# ====================================================================================================
HEAD_C, HEAD_R = V((0, 0.0, 0.87)), V((0.45, 0.38, 0.40))
TORSO_C, TORSO_R = V((0, 0.02, 0.42)), V((0.34, 0.29, 0.29))
BELLY_C, BELLY_R = V((0, -0.11, 0.40)), V((0.25, 0.2, 0.23))
CHEEKS = [(V((s * 0.27, -0.13, 0.73)), V((0.17, 0.16, 0.14))) for s in (-1, 1)]
SMILE = [(V((s * 0.13, -0.27, 0.745)), V((0.085, 0.07, 0.065))) for s in (-1, 1)]
MUZZLE_C, MUZZLE_R = V((0, -0.17, 0.73)), V((0.22, 0.19, 0.12))
HIP = [V((s * 0.16, 0.0, 0.2)) for s in (-1, 1)]
FOOT = [V((s * 0.18, -0.05, 0.065)) for s in (-1, 1)]
SH_L, SH_R = V((0.30, -0.01, 0.55)), V((-0.30, -0.01, 0.55))
PAW = SH_R + V((-0.13, -0.09, -0.27))
BACK_PORT = V((0.16, 0.26, 0.6))

def sph(az, el):
    a, e = math.radians(az), math.radians(el)
    return V((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)))

def angles_of(p, c):
    d = p - c
    return math.degrees(math.atan2(d.x, -d.y)), math.degrees(math.atan2(d.z, math.hypot(d.x, d.y)))

def plate_zone(p):
    az, el = angles_of(p, HEAD_C)
    return -4 < az < 112 and -30 < el < 58

def anatomy_bm(arm_organic=True):
    bm = bmesh.new()
    ellipsoid(bm, HEAD_C, HEAD_R, 32, 20)
    ellipsoid(bm, TORSO_C, TORSO_R, 28, 18)
    ellipsoid(bm, BELLY_C, BELLY_R, 24, 16)
    for c, r in CHEEKS + SMILE: ellipsoid(bm, c, r, 20, 14)
    ellipsoid(bm, MUZZLE_C, MUZZLE_R, 24, 14)
    ellipsoid(bm, V((0, 0.02, 0.63)), V((0.33, 0.28, 0.17)), 24, 12)       # neck: head flows into the torso
    for hp, ft in zip(HIP, FOOT):
        tube(bm, [hp, hp.lerp(ft, 0.5) + V((0, -0.01, 0)), ft + V((0, 0.01, 0.05))], [0.125, 0.115, 0.1], 16)
        ellipsoid(bm, ft, V((0.12, 0.15, 0.068)), 20, 12)
        for k in (-1, 0, 1):                                               # three rounded toes
            ellipsoid(bm, ft + V((k * 0.058, -0.115 + abs(k) * 0.015, -0.008)), V((0.048, 0.05, 0.045)), 12, 8)
    if arm_organic:
        el = SH_R + V((-0.10, -0.05, -0.14))
        tube(bm, curve(SH_R, (el - SH_R).normalized(), (PAW - el).normalized(), (PAW - SH_R).length, 7),
             [0.13, 0.12, 0.112, 0.105, 0.1, 0.098, 0.095], 16)
        ellipsoid(bm, PAW + V((0, -0.015, -0.02)), V((0.115, 0.11, 0.095)), 18, 12)
        for k in (-1, 0, 1):
            ellipsoid(bm, PAW + V((k * 0.045, -0.085, -0.055)), V((0.036, 0.04, 0.034)), 10, 8)
    ellipsoid(bm, V((0, 0.29, 0.26)), V((0.075, 0.07, 0.065)), 14, 10)
    return bm

# ------------------------------------------------------------------ fur: layered, directional, anatomy-led
def add_tufts(bm, bvh, seed=5):
    random.seed(seed)
    placed = []
    def lock(base, nrm, flow, L, R, lift=0.42):
        tdir = flow - nrm * flow.dot(nrm)
        tdir = tdir.normalized() if tdir.length > 1e-4 else V((0, 0, -1))
        d0 = (tdir * 0.82 + nrm * 0.24).normalized()
        d1 = (tdir * 0.72 + nrm * lift).normalized()
        n = 7
        pts = curve(base - nrm * 0.04, d0, d1, L, n)
        radii = [R * (0.9 + 0.12 * math.sin(math.pi * min(1, t * 1.7))) * (1 - t ** 2.0) + 0.006
                 for t in (i / (n - 1) for i in range(n))]
        tube(bm, pts, radii, 10)
        placed.append(base)
    def at(centre, az, el):
        p, n = hit(bvh, sph(az, el), centre)
        return (p, n.normalized()) if p is not None else (None, None)
    J = lambda a: random.uniform(-a, a)
    # HEAD: brick-laid rows, crown flows back/outward, lower rows fall downward; face + plate kept clear
    rows = [(76, 7, 0.24, 0.075), (56, 12, 0.32, 0.078), (36, 15, 0.32, 0.076), (14, 15, 0.3, 0.072), (-8, 14, 0.26, 0.066)]
    for ri, (el, count, L, R) in enumerate(rows):
        for k in range(count):
            az = -180 + 360 * (k + random.random()) / count
            e = el + J(7)
            if e < 56 and -78 < az < 112: continue                         # face (organic side) + plate
            p, n = at(HEAD_C, az, e)
            if p is None or plate_zone(p): continue
            radial = V((p.x - HEAD_C.x, p.y - HEAD_C.y, 0))
            flow = (radial.normalized() * (0.9 if e > 60 else 0.35) + V((0, 0, -1)) * (0.25 if e > 60 else 1.0))
            lock(p, n, flow, L * random.uniform(0.8, 1.15), R * random.uniform(0.85, 1.15), lift=random.uniform(0.18, 0.34))
    # FACE FRAME: fluffy cheek locks flaring outward + down (organic side full, robotic side under the plate)
    for s in (-1, 1):
        spots = [(-88, -2), (-98, -18), (-82, -30), (-104, 10)] if s < 0 else [(88, -36), (104, -30), (118, -12)]
        for az, el in spots:
            p, n = at(HEAD_C, az, el)
            if p is None or (s > 0 and plate_zone(p)): continue
            lock(p, n, V((s * 0.8, -0.15, -0.6)), 0.17, 0.07, lift=0.6)
    # brow lock over the organic eye (gives the curious / mischievous read)
    p, n = at(HEAD_C, -36, 40)
    if p is not None: lock(p, n, V((-0.5, -0.2, 0.6)), 0.11, 0.05, lift=0.5)
    # TORSO: back + sides in rows, belly front left clear
    for ri, (el, count, L, R) in enumerate([(36, 12, 0.28, 0.07), (8, 13, 0.27, 0.068), (-18, 12, 0.22, 0.062)]):
        for k in range(count):
            az = 70 + 220 * (k + random.random()) / count
            p, n = at(TORSO_C, az, el + J(4))
            if p is None or back_zone(p): continue
            if p.x > 0.2 and p.z > 0.42 and p.y < 0.14: continue            # robotic shoulder assembly
            lock(p, n, V((0, 0.15, -1)), L * random.uniform(0.8, 1.15), R, lift=random.uniform(0.18, 0.34))
    # organic shoulder + outer arm locks flowing down the limb
    for t, L in ((0.0, 0.17), (0.33, 0.15), (0.62, 0.13)):
        base = SH_R.lerp(PAW, t) + V((-0.1, 0.02, 0.03))
        lock(base, V((-1, 0.2, 0.15)).normalized(), V((-0.25, 0.05, -1)), L, 0.068)
    # small ankle fluff (back/outer side only)
    for ft in FOOT:
        sx = 1 if ft.x > 0 else -1
        for a in (40, 100, 160):
            if sx > 0 and a < 90: continue                                  # shin guard side
            d = V((math.sin(math.radians(a)) * sx, math.cos(math.radians(a)) * -1, 0))
            base = ft + V((0, 0.02, 0.1)) + d * 0.1
            lock(base, d, V((0, 0, -1)), 0.08, 0.05)
    return placed

def remesh_body(c, voxel=0.0105, target_tris=8400, with_tufts=True):
    bm = anatomy_bm()
    bvh = surface_bvh(bm)
    n_tufts = len(add_tufts(bm, bvh)) if with_tufts else 0
    me = bpy.data.meshes.new('Munch_Body'); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new('Munch_Body', me); c.objects.link(o)
    apply_mod(o, 'REMESH', mode='VOXEL', voxel_size=voxel, adaptivity=0.0)
    apply_mod(o, 'SMOOTH', factor=0.75, iterations=4)
    tris = sum(len(p.vertices) - 2 for p in o.data.polygons)
    if target_tris and tris > target_tris:
        apply_mod(o, 'DECIMATE', decimate_type='COLLAPSE', ratio=target_tris / tris, use_collapse_triangulate=True)
    for p in o.data.polygons: p.use_smooth = True
    return o, n_tufts

# ------------------------------------------------------------------ materials (glTF-friendly: base colour / vertex colour, roughness, metalness, emission)
def build_materials():
    M['body'] = material('M_Munch_Body', TEAL, 0.72, vcol=True, sheen=0.15)
    M['metal'] = material('M_Munch_Metal', srgb('#a2aab4'), 0.36, 0.45, coat=0.1)
    M['metaldark'] = material('M_Munch_MetalDark', srgb('#363d4c'), 0.46, 0.35)
    M['accent'] = material('M_Munch_Accent', srgb('#f39a14'), 0.34, 0.15, coat=0.15)
    M['horn'] = material('M_Munch_Horn', srgb('#f2a80a'), 0.34, vcol=True, coat=0.2)
    M['white'] = material('M_Munch_EyeWhite', srgb('#fbfaf5'), 0.16, coat=0.5)
    M['pupil'] = material('M_Munch_Pupil', srgb('#0e1216'), 0.1, coat=0.6)
    M['glow'] = material('M_Munch_EyeGlow', srgb('#00b4e0'), 0.2, emit=4.0, ecol=srgb('#00d0ff'))
    M['mouth'] = material('M_Munch_Mouth', srgb('#5c1720'), 0.5, vcol=True)

def set_vcol(o, fn):
    me = o.data
    ca = me.color_attributes.get('Col') or me.color_attributes.new('Col', 'BYTE_COLOR', 'CORNER')
    vc = [fn(v.co) for v in me.vertices]
    for poly in me.polygons:
        for li in poly.loop_indices:
            ca.data[li].color = (*vc[me.loops[li].vertex_index], 1)
    me.color_attributes.active_color = ca

def paint_body(body):
    """teal fur with baked cavity shading (deep between locks, lighter on tips), subtle tonal noise,
    warm cream belly with a soft ragged edge, cream paw pads — all in vertex colour (exports to glTF)"""
    me = body.data
    bm = bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table()
    cav = []
    for v in bm.verts:
        nb = [e.other_vert(v).co for e in v.link_edges]
        if not nb: cav.append(0.0); continue
        avg = sum(nb, V((0, 0, 0))) / len(nb)
        el = sum(((q - v.co).length for q in nb)) / len(nb) + 1e-6
        cav.append((avg - v.co).dot(v.normal) / el)                          # >0 concave, <0 convex
    for _ in range(3):                                                       # blur the cavity term
        cav = [0.5 * cav[v.index] + 0.5 * sum(cav[e.other_vert(v).index] for e in v.link_edges) / max(1, len(v.link_edges)) for v in bm.verts]
    bm.free()
    if 'Col' in me.color_attributes: me.color_attributes.remove(me.color_attributes['Col'])
    pads = [(f + V((0, 0.0, 0)), 0.075, 0.09) for f in FOOT] + [(f + V((k * 0.058, -0.12, 0)), 0.03, 0.03) for f in FOOT for k in (-1, 0, 1)]
    vals = []
    for i, v in enumerate(me.vertices):
        co = v.co
        e = (co.x / 0.255) ** 2 + ((co.z - 0.45) / 0.31) ** 2 + 0.12 * noise.noise(co * 14.0)
        front = max(0.0, min(1.0, (-co.y - 0.02) / 0.08))
        b = max(0.0, min(1.0, (1.0 - e) / 0.14)) * front
        if co.z < 0.03:
            for pc, rx, ry in pads:
                if ((co.x - pc.x) / rx) ** 2 + ((co.y - pc.y) / ry) ** 2 < 1: b = 1.0
        c = max(-1.0, min(1.0, cav[i] * 1.6))
        tone = 1.0 - 0.32 * max(0.0, c) + 0.08 * max(0.0, -c)               # cavities darker, tips lighter
        tone *= 0.9 + 0.1 * min(1.0, co.z / 1.1) + 0.035 * noise.noise(co * 5.0)
        fur = tuple(TEAL[k] * tone for k in range(3))
        cream = tuple(CREAM[k] * (0.97 + 0.03 * noise.noise(co * 30.0)) * (1 - 0.12 * max(0.0, c)) for k in range(3))
        vals.append(tuple(fur[k] * (1 - b) + cream[k] * b for k in range(3)))
    ca = me.color_attributes.new('Col', 'BYTE_COLOR', 'CORNER')
    for poly in me.polygons:
        for li in poly.loop_indices:
            ca.data[li].color = (*vals[me.loops[li].vertex_index], 1)
    me.color_attributes.active_color = ca

# ------------------------------------------------------------------ mouth: friendly crescent smile + fang
def cut_mouth(body, c, bvh):
    p, n = surf(bvh, V((0.0, -1, -0.32)), HEAD_C)
    mc = p - n * 0.012
    bm = bmesh.new()
    vs = ellipsoid(bm, mc, V((0.13, 0.075, 0.052)), 36, 16)
    for v in vs:
        d = v.co - mc
        if d.z > 0: v.co.z = mc.z + d.z * 0.45
        v.co.z += 1.6 * d.x * d.x - 0.006                                   # corners lift into a smile
    cut = from_bm(bm, 'MouthCutter', c, M['mouth'])
    m = body.modifiers.new('Mouth', 'BOOLEAN'); m.operation = 'DIFFERENCE'; m.object = cut; m.solver = 'EXACT'
    dg = bpy.context.evaluated_depsgraph_get(); dg.update()
    new = bpy.data.meshes.new_from_object(body.evaluated_get(dg), depsgraph=dg)
    body.modifiers.remove(m); old = body.data; body.data = new; new.name = 'Munch_Body'
    if old.users == 0: bpy.data.meshes.remove(old)
    bpy.data.objects.remove(cut)
    bm = bmesh.new()
    ellipsoid(bm, mc - n * 0.05, V((0.135, 0.085, 0.075)), 16, 10)
    tg = ellipsoid(bm, mc - n * 0.022 + V((0, 0, -0.03)), V((0.08, 0.055, 0.026)), 12, 8)
    bm.verts.index_update(); tongue_vi = set(v.index for v in tg)
    me = bpy.data.meshes.new('Munch_MouthInterior'); bm.to_mesh(me); bm.free()
    ca = me.color_attributes.new('Col', 'BYTE_COLOR', 'CORNER')
    for poly in me.polygons:
        for li in poly.loop_indices:
            vi = me.loops[li].vertex_index
            ca.data[li].color = (*(srgb('#e2717f') if vi in tongue_vi else srgb('#45101a')), 1)
    mi = new_obj('Munch_MouthInterior', me, c, M['mouth'])
    side = n.cross(V((0, 0, 1))).normalized()
    bm = bmesh.new()
    for sx in (-0.03, 0.03):                                                # two small rounded front teeth
        ellipsoid(bm, mc + side * sx + V((0, 0, 0.01)) + n * 0.018, V((0.022, 0.012, 0.016)), 8, 6)
    fb = mc + side * -0.075 + V((0, 0, 0.022)) + n * 0.018                  # one fang (reference), character's right
    tube(bm, [fb, fb + V((0, -0.004, -0.022)), fb + V((0.002, -0.006, -0.038))], [0.012, 0.009, 0.002], 8)
    teeth = from_bm(bm, 'Munch_Teeth', c, M['white'])
    return mc, n, [mi, teeth]

# ------------------------------------------------------------------ eyes
def build_eyes(c, bvh):
    parts = []
    # organic eye: big, slightly egg-shaped, pupil looking toward the centre (curious), tilted lids (mischievous)
    p, n = surf(bvh, sph(-25, 13), HEAD_C)
    R3 = n.to_track_quat('Z', 'Y').to_matrix()
    ec = p - n * 0.045
    bm = bmesh.new(); ellipsoid(bm, ec, V((0.148, 0.162, 0.1)), 20, 12, R3); parts.append(from_bm(bm, 'Munch_EyeWhite', c, M['white']))
    look = (n + V((0.32, 0, 0.06))).normalized()
    bm = bmesh.new(); ellipsoid(bm, ec + look * 0.083, V((0.094, 0.106, 0.034)), 18, 10, look.to_track_quat('Z', 'Y').to_matrix())
    parts.append(from_bm(bm, 'Munch_Pupil', c, M['pupil']))
    bm = bmesh.new()
    ellipsoid(bm, ec + look * 0.115 + V((-0.032, 0, 0.042)), V((0.034, 0.034, 0.014)), 12, 8, R3)
    ellipsoid(bm, ec + look * 0.112 + V((0.03, 0, -0.04)), V((0.014, 0.014, 0.007)), 8, 6, R3)
    parts.append(from_bm(bm, 'Munch_EyeHighlights', c, M['white']))
    up = V((0, 0, 1)); side = n.cross(up).normalized()                      # side points toward the nose
    for name, keep in (('Munch_EyelidUpper', lambda d: d.dot(up) > 0.095 - 0.22 * d.dot(side)),
                       ('Munch_EyelidLower', lambda d: d.dot(up) < -0.128)):
        bm = bmesh.new(); ellipsoid(bm, ec, V((0.163, 0.177, 0.112)), 28, 18, R3)
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if not keep(v.co - ec)], context='VERTS')
        lid = from_bm(bm, name, c, M['body'])
        set_vcol(lid, lambda co: tuple(k * 0.82 for k in TEAL))
        apply_mod(lid, 'SOLIDIFY', thickness=0.014, offset=1.0)
        parts.append(lid)
    # robotic eye: layered housing sunk into the plate, bezel, orange ring, recessed lens with an iris ring + core
    p, n = surf(bvh, sph(25, 13), HEAD_C)
    pc = p + n * 0.013; Rn = n.to_track_quat('Z', 'Y').to_matrix()
    bm = bmesh.new(); lathe(bm, pc - n * 0.035, n, [(0.0, 0.146), (0.035, 0.15), (0.05, 0.142), (0.056, 0.12), (0.05, 0.104)], 32)
    parts.append(from_bm(bm, 'Munch_RoboEyeHousing', c, M['metaldark']))
    bm = bmesh.new(); torus(bm, pc + n * 0.02, n, 0.133, 0.015, 28, 6); parts.append(from_bm(bm, 'Munch_RoboEyeBezel', c, M['metal']))
    bm = bmesh.new(); torus(bm, pc + n * 0.024, n, 0.108, 0.007, 24, 4); parts.append(from_bm(bm, 'Munch_RoboEyeAccentRing', c, M['accent']))
    bm = bmesh.new(); lathe(bm, pc - n * 0.012, n, [(0.0, 0.1), (0.028, 0.099), (0.032, 0.09), (0.036, 0.0)], 32)
    parts.append(from_bm(bm, 'Munch_RoboEyeLens', c, M['glow']))
    bm = bmesh.new(); torus(bm, pc + n * 0.026, n, 0.058, 0.0065, 20, 4); parts.append(from_bm(bm, 'Munch_RoboEyeIris', c, M['metaldark']))
    bm = bmesh.new(); ellipsoid(bm, pc + n * 0.03 + V((-0.03, 0, 0.032)), V((0.022, 0.022, 0.008)), 10, 6, Rn)
    parts.append(from_bm(bm, 'Munch_RoboEyeGlint', c, M['white']))
    return parts

# ------------------------------------------------------------------ horns: outward curve, warm gradient, seated in the fur
def build_horns(c, bvh):
    bm = bmesh.new()
    for s in (-1, 1):
        p, n = surf(bvh, V((s * 0.6, -0.06, 0.8)), HEAD_C)
        base = p - n * 0.06
        pts = curve(base, V((s * 0.3, -0.04, 1)).normalized(), V((s * 0.85, -0.08, 0.55)).normalized(), 0.3, 11)
        radii = [0.088 * (1 - (i / 10) ** 1.3) + 0.004 for i in range(11)]
        tube(bm, pts, radii, 12)
    o = from_bm(bm, 'Munch_Horns', c, M['horn'])
    zs = [v.co.z for v in o.data.vertices]; z0, z1 = min(zs), max(zs)
    lo, hi = srgb('#e08a00'), srgb('#ffd650')
    set_vcol(o, lambda co: tuple(lo[k] + (hi[k] - lo[k]) * ((co.z - z0) / (z1 - z0)) ** 1.3 for k in range(3)))
    return o

# ------------------------------------------------------------------ small mechanical helpers
def hexbolt(bm, p, n, r=0.012, h=0.008):
    lathe(bm, p - n * 0.004, n, [(0.0, r), (h, r), (h + 0.002, r * 0.7), (h + 0.003, 0.0)], 6)

def shell_cap(bm, c, r, rot, keep):
    vs = ellipsoid(bm, c, r, 18, 10, rot)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v in vs and not keep(v.co - c)], context='VERTS')

def cap(bm, c, r, axis, max_deg, seg=24, rings=8, squash=None):
    """clean spherical/ellipsoidal cap around `axis` (pole) down to `max_deg` from the pole — smooth circular rim"""
    q = axis.normalized().to_track_quat('Z', 'Y').to_matrix()
    top = bm.verts.new(c + q @ V((0, 0, r.z)))
    prev = None; ringsv = []
    for j in range(1, rings + 1):
        th = math.radians(max_deg) * j / rings
        ring = [bm.verts.new(c + q @ V((math.sin(th) * math.cos(2 * math.pi * k / seg) * r.x,
                                         math.sin(th) * math.sin(2 * math.pi * k / seg) * r.y, math.cos(th) * r.z))) for k in range(seg)]
        if prev is None:
            for k in range(seg): bm.faces.new((top, ring[k], ring[(k + 1) % seg]))
        else:
            for k in range(seg): bm.faces.new((prev[k], ring[k], ring[(k + 1) % seg], prev[(k + 1) % seg]))
        prev = ring; ringsv.append(ring)
    return ringsv

def solid(o, t, bevel=True):
    apply_mod(o, 'SOLIDIFY', thickness=t, offset=-1.0, use_rim=True, use_even_offset=True)
    if bevel: apply_mod(o, 'BEVEL', width=0.003, segments=1, limit_method='ANGLE', angle_limit=math.radians(40))
    for p in o.data.polygons: p.use_smooth = True
    return o

# ------------------------------------------------------------------ robotic arm v03: engineered, articulated, cute
def build_robot_arm(c, bvh):
    parts = []; mt, dk, ac = M['metal'], M['metaldark'], M['accent']
    S = SH_L + V((0.05, 0.0, 0.0)); E = SH_L + V((0.14, -0.04, -0.15)); W = SH_L + V((0.18, -0.09, -0.29))
    up_ax = (E - S).normalized(); fo_ax = (W - E).normalized()
    lat = up_ax.cross(fo_ax); lat = lat.normalized() if lat.length > 1e-3 else V((0, 1, 0))
    out = V((1, 0, 0))
    # shoulder socket set into the body
    bm = bmesh.new(); ellipsoid(bm, S, V((0.075, 0.075, 0.075)), 14, 10); parts.append(from_bm(bm, 'Munch_MechShoulderBall', c, ac))
    # layered pauldron: upper plate + lower overlapping plate, orange trim, bolts
    Rz = Matrix.Rotation(math.radians(-14), 3, 'Y')
    bm = bmesh.new(); cap(bm, S + V((0.02, 0, 0.0)), V((0.165, 0.155, 0.13)), Rz @ V((0, 0, 1)), 98, 22, 7)
    parts.append(solid(from_bm(bm, 'Munch_MechPauldron', c, mt), 0.02))
    bm = bmesh.new(); cap(bm, S + V((0.06, 0, -0.05)), V((0.135, 0.13, 0.11)), (Rz @ V((0.55, 0, 1))).normalized(), 82, 18, 6)
    parts.append(solid(from_bm(bm, 'Munch_MechPauldronLower', c, mt), 0.018))
    bm = bmesh.new(); torus(bm, S + V((0.02, 0, -0.022)), Rz @ V((0, 0, 1)), 0.163, 0.012, 28, 6); parts.append(from_bm(bm, 'Munch_MechPauldronTrim', c, ac))
    bm = bmesh.new()
    for a in (-40, 0, 40):
        q = S + V((0.015, 0, 0.035)) + Rz @ (sph(90 + a, 52) * 0.13)
        hexbolt(bm, q, (q - S).normalized(), 0.011, 0.007)
    parts.append(from_bm(bm, 'Munch_MechBoltsShoulder', c, dk))
    # upper arm: dark core + armour sleeve with a groove, orange bicep band
    L1 = (E - S).length
    bm = bmesh.new(); lathe(bm, S, up_ax, [(0.0, 0.045), (L1, 0.042)], 14); parts.append(from_bm(bm, 'Munch_MechUpperCore', c, dk))
    bm = bmesh.new(); lathe(bm, S + up_ax * 0.06, up_ax, [(0.0, 0.058), (0.012, 0.066), (0.04, 0.066), (0.046, 0.06), (0.052, 0.066), (L1 - 0.115, 0.062), (L1 - 0.105, 0.054)], 20)
    parts.append(from_bm(bm, 'Munch_MechUpperArmor', c, mt))
    bm = bmesh.new(); torus(bm, S + up_ax * 0.108, up_ax, 0.064, 0.009, 24, 6); parts.append(from_bm(bm, 'Munch_MechBicepBand', c, ac))
    # elbow: orange hinge axle with dark caps + a small rear elbow guard
    bm = bmesh.new(); lathe(bm, E - lat * 0.065, lat, [(0.0, 0.05), (0.13, 0.05)], 20); parts.append(from_bm(bm, 'Munch_MechElbowHinge', c, ac))
    bm = bmesh.new()
    for s in (-1, 1):
        lathe(bm, E + lat * s * 0.064, lat * s, [(0.0, 0.054), (0.012, 0.052), (0.016, 0.03), (0.018, 0.0)], 20)
    parts.append(from_bm(bm, 'Munch_MechElbowCaps', c, dk))
    back = -((S - E).normalized() + (W - E).normalized()).normalized()
    bm = bmesh.new(); cap(bm, E + back * 0.0, V((0.075, 0.075, 0.075)), back, 70, 16, 5)
    parts.append(solid(from_bm(bm, 'Munch_MechElbowGuard', c, mt), 0.014))
    # forearm: one rounded gauntlet + two overlapping outer armour plates (scale-like) with fasteners
    L2 = (W - E).length; F0 = E + fo_ax * 0.04; LG = L2 - 0.03
    bm = bmesh.new(); lathe(bm, F0, fo_ax, [(0.0, 0.055), (0.012, 0.085), (0.035, 0.104), (LG * 0.45, 0.116), (LG * 0.8, 0.108), (LG - 0.015, 0.092), (LG, 0.07)], 24)
    parts.append(from_bm(bm, 'Munch_MechForearm', c, mt))
    outd = (out - fo_ax * out.dot(fo_ax)).normalized(); side2 = fo_ax.cross(outd)
    for name, t0, t1, rr in (('Munch_MechForearmPlateA', 0.08, 0.55, 0.128), ('Munch_MechForearmPlateB', 0.46, 0.92, 0.124)):
        bm = bmesh.new(); rows = []
        for t in [t0 + (t1 - t0) * k / 6 for k in range(7)]:
            cen = F0 + fo_ax * (LG * t); r = rr + 0.01 * math.sin(math.pi * (t - t0) / (t1 - t0))
            rows.append([bm.verts.new(cen + (outd * math.cos(math.radians(a)) + side2 * math.sin(math.radians(a))) * r) for a in range(-70, 71, 14)])
        for j in range(6):
            for i in range(len(rows[0]) - 1): bm.faces.new((rows[j][i], rows[j][i + 1], rows[j + 1][i + 1], rows[j + 1][i]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        parts.append(solid(from_bm(bm, name, c, mt), 0.014))
    bm = bmesh.new()
    for t, rr in ((0.16, 0.142), (0.62, 0.138)):
        for a in (-45, 45):
            d = (outd * math.cos(math.radians(a)) + side2 * math.sin(math.radians(a)))
            hexbolt(bm, F0 + fo_ax * (LG * t) + d * rr, d, 0.01, 0.006)
    parts.append(from_bm(bm, 'Munch_MechBoltsForearm', c, dk))
    # wrist assembly
    bm = bmesh.new(); lathe(bm, W - fo_ax * 0.03, fo_ax, [(0.0, 0.074), (0.045, 0.07)], 18); parts.append(from_bm(bm, 'Munch_MechWrist', c, dk))
    bm = bmesh.new(); torus(bm, W - fo_ax * 0.02, fo_ax, 0.082, 0.013, 22, 6); parts.append(from_bm(bm, 'Munch_MechWristBand', c, ac))
    # hand: palm + back plate, three 3-segment fingers with joint spheres, two-segment thumb
    H = W + fo_ax * 0.07
    hq = fo_ax.to_track_quat('Z', 'Y').to_matrix()
    bm = bmesh.new(); ellipsoid(bm, H, V((0.09, 0.074, 0.07)), 18, 12, hq); parts.append(from_bm(bm, 'Munch_MechPalm', c, dk))
    bm = bmesh.new(); cap(bm, H + outd * 0.012, V((0.096, 0.084, 0.082)), outd, 64, 16, 5)
    parts.append(solid(from_bm(bm, 'Munch_MechHandPlate', c, mt), 0.012))
    fing = bmesh.new(); joints = bmesh.new()
    fside = lat.normalized()
    for k in (-1, 0, 1):
        p0 = H + fo_ax * 0.06 + fside * (0.056 * k) + V((0, -0.02, 0))
        d = (fo_ax + V((0, -0.45, 0))).normalized()
        segs = ((0.055, 0.035), (0.05, 0.031))
        for si, (ln, r) in enumerate(segs):
            ellipsoid(joints, p0, V((r * 0.85, r * 0.85, r * 0.85)), 6, 5)
            p1 = p0 + d * ln
            lathe(fing, p0 + d * 0.004, d, [(0.0, r * 0.7), (0.006, r * 0.95), (ln * 0.5, r), (ln - 0.01, r * 0.92), (ln - 0.003, r * 0.6), (ln, 0.0)], 8)
            p0 = p1
            d = (d + V((0, -0.3, 0.1)) * 0.45).normalized()                  # gentle natural curl
    t0 = H + fside * -0.085 + fo_ax * 0.01
    d = (fside * -0.5 + V((0, -0.8, 0)) + fo_ax * 0.4).normalized()
    for ln, r in ((0.046, 0.029), (0.036, 0.025)):
        ellipsoid(joints, t0, V((r * 0.85, r * 0.85, r * 0.85)), 6, 5)
        lathe(fing, t0 + d * 0.004, d, [(0.0, r * 0.7), (0.006, r * 0.95), (ln - 0.01, r * 0.92), (ln - 0.003, r * 0.6), (ln, 0.0)], 8)
        t0 = t0 + d * ln; d = (d + fo_ax * 0.5).normalized()
    parts.append(from_bm(fing, 'Munch_MechFingers', c, mt))
    parts.append(from_bm(joints, 'Munch_MechFingerJoints', c, dk))
    return parts, S

# ------------------------------------------------------------------ face plate panels, shin guard, back port, cables
def build_body_details(body, c, bvh, sh):
    parts = []; mt, dk, ac = M['metal'], M['metaldark'], M['accent']
    # two panels with a real seam between them (temple panel + eye/cheek panel)
    parts.append(patch(bvh, HEAD_C, lambda v: (3.0, 104.0), lambda u: (21.0 - 3.0 * u, 54.0 - 8.0 * u),
                       'Munch_FacePlateUpper', c, mt, 0.012, 0.022, 14, 7))
    parts.append(patch(bvh, HEAD_C, lambda v: (3.0, 104.0), lambda u: (-24.0 + 14.0 * u, 18.0 - 3.0 * u),
                       'Munch_FacePlateLower', c, mt, 0.012, 0.022, 14, 9))
    # fasteners at panel corners/edges
    bm = bmesh.new()
    for az, el in ((9, 46), (9, 27), (9, 4), (9, -16), (60, 46), (98, 34), (98, 4), (64, -20)):
        p, n = surf(bvh, sph(az, el), HEAD_C)
        hexbolt(bm, p + n * 0.034, n, 0.011, 0.006)
    parts.append(from_bm(bm, 'Munch_FaceBolts', c, dk))
    # small orange temple light + vent slats
    p, n = surf(bvh, sph(52, 44), HEAD_C); Rn = n.to_track_quat('Z', 'Y').to_matrix()
    bm = bmesh.new(); ellipsoid(bm, p + n * 0.036, V((0.032, 0.012, 0.008)), 12, 6, Rn @ Matrix.Rotation(math.radians(30), 3, 'Z'))
    parts.append(from_bm(bm, 'Munch_TempleLight', c, ac))
    bm = bmesh.new()
    for k in range(3):
        q, qn = surf(bvh, sph(78 + k * 6, 30), HEAD_C)
        ellipsoid(bm, q + qn * 0.034, V((0.006, 0.026, 0.005)), 6, 4, qn.to_track_quat('Z', 'Y').to_matrix())
    parts.append(from_bm(bm, 'Munch_CheekVents', c, dk))
    # shin guard: wrap plate + knee joint + bolts
    hp, ft = HIP[1], FOOT[1] + V((0, 0.01, 0.05))
    axis = (hp - ft).normalized(); q = axis.to_track_quat('Z', 'Y').to_matrix()
    bm = bmesh.new(); rows = []
    for t in (0.05, 0.3, 0.55, 0.8):
        cen = ft + (hp - ft) * t; r = 0.11 + 0.018 * t + 0.014
        rows.append([bm.verts.new(cen + q @ V((math.sin(math.radians(a)) * r * 1.02, -math.cos(math.radians(a)) * r, 0))) for a in range(-90, 91, 15)])
    for j in range(3):
        for i in range(len(rows[0]) - 1): bm.faces.new((rows[j][i], rows[j][i + 1], rows[j + 1][i + 1], rows[j + 1][i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    parts.append(solid(from_bm(bm, 'Munch_MechShin', c, mt), 0.016))
    kp = hp.lerp(ft, 0.25) + V((0.13, -0.01, 0.0))
    bm = bmesh.new(); lathe(bm, kp, V((1, 0, 0)), [(0.0, 0.046), (0.018, 0.045), (0.024, 0.03), (0.026, 0.0)], 20); parts.append(from_bm(bm, 'Munch_MechKnee', c, ac))
    bm = bmesh.new(); lathe(bm, kp + V((0.024, 0, 0)), V((1, 0, 0)), [(0.0, 0.02), (0.006, 0.018), (0.008, 0.0)], 12)
    for t in (0.2, 0.6):
        bp_ = ft.lerp(hp, t); hexbolt(bm, bp_ + V((0, -0.14, 0.0)), V((0, -1, 0)), 0.01, 0.006)
    parts.append(from_bm(bm, 'Munch_MechKneeDetail', c, dk))
    # back port + cables with clamps feeding the shoulder
    bp, bn = surf(bvh, BACK_PORT - TORSO_C, TORSO_C + V((0, 0, 0.15)))
    Rb = bn.to_track_quat('Z', 'Y').to_matrix()
    bm = bmesh.new(); ellipsoid(bm, bp, V((0.12, 0.13, 0.05)), 20, 12, Rb); parts.append(from_bm(bm, 'Munch_BackPort', c, mt))
    bm = bmesh.new(); torus(bm, bp + bn * 0.04, bn, 0.06, 0.014, 22, 6); parts.append(from_bm(bm, 'Munch_BackPortRing', c, ac))
    bm = bmesh.new(); lathe(bm, bp + bn * 0.03, bn, [(0.0, 0.05), (0.02, 0.045), (0.024, 0.0)], 18)
    for a in (45, 135, 225, 315):
        hexbolt(bm, bp + Rb @ V((math.cos(math.radians(a)) * 0.085, math.sin(math.radians(a)) * 0.095, 0.045)), bn, 0.009, 0.005)
    parts.append(from_bm(bm, 'Munch_BackPortDetail', c, dk))
    cab = bmesh.new(); clamps = bmesh.new()
    for off in (-0.028, 0.028):
        a = bp + bn * 0.03 + V((0.08, -0.02, off)); b = sh + V((0.05, 0.08, off - 0.02))
        mid = (a + b) / 2 + (bn + V((0.6, 0, 0))).normalized() * 0.05
        pts = [a, a.lerp(mid, 0.6), mid, mid.lerp(b, 0.6), b]
        tube(cab, pts, [0.014] * 5, 8)
        for t in (0.35, 0.7):
            i = int(t * 4); pa, pb = pts[i], pts[i + 1]; cpt = pa.lerp(pb, t * 4 - i)
            torus(clamps, cpt, (pb - pa), 0.018, 0.006, 10, 4)
    parts.append(from_bm(cab, 'Munch_Cables', c, ac)); parts.append(from_bm(clamps, 'Munch_CableClamps', c, dk))
    return parts

def build_claws(c, bvh):
    bm = bmesh.new()
    def claw(base, d, L=0.04, r=0.017):
        tube(bm, curve(base, d, (d + V((0, 0, -0.7))).normalized(), L, 5), [r, r * 0.85, r * 0.6, r * 0.3, 0.002], 6)
    for ft in FOOT:
        for k in (-1, 0, 1):
            claw(ft + V((k * 0.058, -0.155 + abs(k) * 0.015, 0.0)), V((k * 0.12, -1, 0.2)).normalized(), 0.042, 0.019)
    for k in (-1, 0, 1):
        claw(PAW + V((k * 0.045, -0.115, -0.06)), V((k * 0.1, -0.7, -0.7)).normalized(), 0.044, 0.019)
    o = from_bm(bm, 'Munch_Claws', c, M['body'])
    set_vcol(o, lambda co: srgb('#f6e2b8'))
    return o

# ====================================================================================================
# v04 refinements — definition, material quality, reference fidelity (overrides v02/v03 definitions above)
# ====================================================================================================
from mathutils.kdtree import KDTree

HEAD_C, HEAD_R = V((0, 0.0, 0.88)), V((0.46, 0.385, 0.405))
TORSO_C, TORSO_R = V((0, 0.025, 0.40)), V((0.315, 0.275, 0.275))
BELLY_C, BELLY_R = V((0, -0.125, 0.385)), V((0.255, 0.215, 0.235))
CHEEKS = [(V((s * 0.27, -0.13, 0.74)), V((0.17, 0.16, 0.14))) for s in (-1, 1)]
SMILE = [(V((s * 0.13, -0.27, 0.755)), V((0.085, 0.07, 0.065))) for s in (-1, 1)]
MUZZLE_C, MUZZLE_R = V((0, -0.17, 0.74)), V((0.22, 0.19, 0.12))
HIP = [V((s * 0.155, 0.0, 0.18)) for s in (-1, 1)]
FOOT = [V((s * 0.175, -0.05, 0.06)) for s in (-1, 1)]
SH_L, SH_R = V((0.29, -0.01, 0.54)), V((-0.29, -0.01, 0.54))
PAW = SH_R + V((-0.13, -0.09, -0.26))
BACK_PORT = V((0.16, 0.25, 0.58))
LOCKS = []
EYE_C = []            # (point, t along lock, tone, hue) samples used to paint per-clump colour

def anatomy_bm(arm_organic=True):
    bm = bmesh.new()
    ellipsoid(bm, HEAD_C, HEAD_R, 32, 20)
    ellipsoid(bm, TORSO_C, TORSO_R, 28, 18)
    ellipsoid(bm, BELLY_C, BELLY_R, 24, 16)
    for c, r in CHEEKS + SMILE: ellipsoid(bm, c, r, 20, 14)
    ellipsoid(bm, MUZZLE_C, MUZZLE_R, 24, 14)
    ellipsoid(bm, V((0, 0.03, 0.61)), V((0.29, 0.25, 0.13)), 24, 12)       # slimmer neck -> readable head/torso break
    for s in (-1, 1):                                                       # defined shoulders
        ellipsoid(bm, V((s * 0.25, 0.0, 0.53)), V((0.12, 0.13, 0.11)), 16, 12)
    for hp, ft in zip(HIP, FOOT):                                           # short chubby legs with an ankle
        tube(bm, [hp, hp.lerp(ft, 0.55) + V((0, -0.01, 0)), ft + V((0, 0.01, 0.055))], [0.13, 0.108, 0.098], 16)
        ellipsoid(bm, ft + V((0, 0.005, 0)), V((0.118, 0.14, 0.062)), 20, 12)
        for k in (-1, 0, 1):                                                # three distinct toes
            ellipsoid(bm, ft + V((k * 0.06, -0.122 + abs(k) * 0.018, -0.006)), V((0.05, 0.056, 0.047)), 12, 8)
    if arm_organic:
        el = SH_R + V((-0.10, -0.05, -0.135))
        tube(bm, curve(SH_R, (el - SH_R).normalized(), (PAW - el).normalized(), (PAW - SH_R).length, 7),
             [0.125, 0.115, 0.106, 0.1, 0.097, 0.096, 0.094], 16)
        ellipsoid(bm, PAW + V((0, -0.015, -0.02)), V((0.112, 0.108, 0.092)), 18, 12)
        for k in (-1, 0, 1):
            ellipsoid(bm, PAW + V((k * 0.046, -0.088, -0.056)), V((0.038, 0.042, 0.035)), 10, 8)
    ellipsoid(bm, V((0, 0.28, 0.24)), V((0.075, 0.07, 0.065)), 14, 10)
    return bm

# ------------------------------------------------------------------ fur v04: rounded, flattened, overlapping clumps flowing back/down
def flat_tube(bm, pts, nrm, rx, ry, seg=10):
    rings = []
    for i, p in enumerate(pts):
        t = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        up = nrm - t * nrm.dot(t)
        up = up.normalized() if up.length > 1e-4 else t.orthogonal().normalized()
        b = t.cross(up)
        rings.append([bm.verts.new(p + b * (math.cos(2 * math.pi * k / seg) * rx[i]) + up * (math.sin(2 * math.pi * k / seg) * ry[i])) for k in range(seg)])
    for a, b2 in zip(rings, rings[1:]):
        for k in range(seg): bm.faces.new((a[k], a[(k + 1) % seg], b2[(k + 1) % seg], b2[k]))
    bm.faces.new(list(reversed(rings[0]))); bm.faces.new(rings[-1])

def add_tufts(bm, bvh, seed=11):
    random.seed(seed); LOCKS.clear()
    placed = []
    def lock(base, nrm, flow, L, R, lift=0.24, flat=0.8):
        tdir = flow - nrm * flow.dot(nrm)
        tdir = tdir.normalized() if tdir.length > 1e-4 else V((0, 0, -1))
        d0 = (tdir * 0.9 + nrm * 0.16).normalized(); d1 = (tdir * 0.82 + nrm * lift).normalized()
        n = 7; pts = curve(base - nrm * 0.035, d0, d1, L, n)
        prof = [(0.92 + 0.14 * math.sin(math.pi * min(1, t * 1.5))) * (1 - t ** 1.8) ** 0.9 for t in (i / (n - 1) for i in range(n))]
        flat_tube(bm, pts, nrm, [R * p + 0.012 for p in prof], [R * flat * p + 0.01 for p in prof], 10)
        tone, hue = random.uniform(0.9, 1.1), random.uniform(-1, 1)
        for i, q in enumerate(pts): LOCKS.append((q, i / (n - 1), tone, hue))
        placed.append(base)
    def at(centre, az, el):
        p, n = hit(bvh, sph(az, el), centre)
        return (p, n.normalized()) if p is not None else (None, None)
    J = lambda a: random.uniform(-a, a)
    # HEAD: six brick-laid rows of rounded clumps; crown flows back, sides flow down + back; face and plate clear
    rows = [(80, 6, 0.2, 0.085), (63, 11, 0.24, 0.088), (45, 14, 0.25, 0.088), (27, 16, 0.24, 0.084), (9, 16, 0.22, 0.078), (-9, 15, 0.2, 0.072)]
    for ri, (el, count, L, R) in enumerate(rows):
        off = random.random()
        for k in range(count):
            az = -180 + 360 * (k + off + J(0.25) + 0.5 * (ri % 2)) / count
            e = el + J(5)
            if e < 56 and -76 < az < 114 and not (e >= 40 and az < -4): continue
            p, n = at(HEAD_C, az, e)
            if p is None or plate_zone(p): continue
            radial = V((p.x - HEAD_C.x, p.y - HEAD_C.y, 0))
            radial = radial.normalized() if radial.length > 1e-3 else V((0, 1, 0))
            if e > 70: flow = radial * 0.4 + V((0, 0.9, -0.1))
            elif e < 58 and az < 0 and az > -80: flow = radial * 0.3 + V((0, 0.8, 0.5))   # forehead sweeps up/back, keeps the eye open
            else: flow = radial * 0.25 + V((0, 0.4, -1.0))
            lock(p, n, flow, L * random.uniform(0.82, 1.12), R * random.uniform(0.85, 1.15), lift=random.uniform(0.24, 0.4))
    # fur fringe overlapping the top / back edge of the face plate -> plate sits IN the fur, not on it like a helmet
    for el in (40, 18, -4):
        p, n = at(HEAD_C, 118, el)
        if p is not None: lock(p, n, V((0.2, 0.5, -1)), 0.15, 0.068, lift=0.2)
    # forehead tuft (signature little cowlick) + brow clump over the organic eye
    for az, L in ((-14, 0.15), (-2, 0.17), (10, 0.13)):
        p, n = at(HEAD_C, az, 66)
        if p is not None: lock(p, n, V((az * 0.01, -0.5, 1)), L, 0.06, lift=0.55)
    p, n = at(HEAD_C, -38, 41)
    if p is not None: lock(p, n, V((-0.55, -0.15, 0.55)), 0.12, 0.055, lift=0.45)
    # CHEEK tufts: layered fluffy clumps flaring out + down
    for az, el, L, R in ((-86, -2, 0.19, 0.08), (-96, -16, 0.2, 0.08), (-84, -28, 0.17, 0.072), (-104, 10, 0.16, 0.07), (-74, -36, 0.13, 0.06)):
        p, n = at(HEAD_C, az, el)
        if p is not None: lock(p, n, V((-0.85, -0.1, -0.55)), L, R, lift=0.5, flat=0.7)
    for az, el in ((90, -36), (106, -30), (120, -14)):
        p, n = at(HEAD_C, az, el)
        if p is not None and not plate_zone(p): lock(p, n, V((0.85, -0.05, -0.55)), 0.16, 0.07, lift=0.45, flat=0.7)
    # TORSO: back + sides, rows flowing down and slightly back
    for ri, (el, count, L, R) in enumerate([(38, 12, 0.25, 0.078), (12, 13, 0.25, 0.076), (-14, 12, 0.21, 0.068)]):
        off = random.random()
        for k in range(count):
            az = 70 + 220 * (k + off + 0.5 * (ri % 2)) / count
            p, n = at(TORSO_C, az, el + J(4))
            if p is None or back_zone(p): continue
            if p.x > 0.18 and p.z > 0.4 and p.y < 0.14: continue
            lock(p, n, V((0, 0.3, -1)), L * random.uniform(0.82, 1.12), R, lift=random.uniform(0.16, 0.28))
    # small secondary tufts around both shoulders
    for s, azs in ((-1, (-70, -95, -120, -145)), (1, (128, 150))):
        for az in azs:
            p, n = at(V((s * 0.25, 0.0, 0.53)), az, 30 + J(8))
            if p is not None: lock(p, n, V((s * 0.3, 0.3, -1)), 0.11, 0.05, lift=0.25)
    # organic arm locks flowing down the limb
    for t, L in ((0.0, 0.16), (0.3, 0.15), (0.58, 0.13)):
        base = SH_R.lerp(PAW, t) + V((-0.095, 0.02, 0.03))
        lock(base, V((-1, 0.2, 0.15)).normalized(), V((-0.25, 0.1, -1)), L, 0.07)
    # ankle fluff
    for ft in FOOT:
        sx = 1 if ft.x > 0 else -1
        for a in (40, 100, 160):
            if sx > 0 and a < 90: continue
            d = V((math.sin(math.radians(a)) * sx, -math.cos(math.radians(a)), 0))
            base = ft + V((0, 0.02, 0.095)) + d * 0.095
            lock(base, d, V((0, 0, -1)), 0.075, 0.05, lift=0.3)
    return placed

def remesh_body(c, voxel=0.0102, target_tris=6600, with_tufts=True):
    bm = anatomy_bm()
    bvh = surface_bvh(bm)
    n_tufts = len(add_tufts(bm, bvh)) if with_tufts else 0
    me = bpy.data.meshes.new('Munch_Body'); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new('Munch_Body', me); c.objects.link(o)
    apply_mod(o, 'REMESH', mode='VOXEL', voxel_size=voxel, adaptivity=0.0)
    apply_mod(o, 'SMOOTH', factor=0.5, iterations=2)
    tris = sum(len(p.vertices) - 2 for p in o.data.polygons)
    if target_tris and tris > target_tris:
        apply_mod(o, 'DECIMATE', decimate_type='COLLAPSE', ratio=target_tris / tris, use_collapse_triangulate=True)
    for p in o.data.polygons: p.use_smooth = True
    return o, n_tufts

# ------------------------------------------------------------------ materials v04 (all glTF: vertex colour x base colour, roughness, metalness, emission)
def build_materials():
    M['body'] = material('M_Munch_Body', TEAL, 0.82, vcol=True, sheen=0.3)
    M['metal'] = material('M_Munch_Metal', srgb('#a4acb6'), 0.3, 0.7, vcol=True)
    M['metaldark'] = material('M_Munch_MetalDark', srgb('#343b49'), 0.5, 0.4, vcol=True)
    M['accent'] = material('M_Munch_Accent', srgb('#f59a12'), 0.36, 0.1, coat=0.15)
    M['horn'] = material('M_Munch_Horn', srgb('#f2a80a'), 0.3, vcol=True, coat=0.3)
    M['white'] = material('M_Munch_EyeWhite', srgb('#fbfaf5'), 0.12, coat=0.6)
    M['pupil'] = material('M_Munch_Pupil', srgb('#0d1116'), 0.08, coat=0.7)
    M['glow'] = material('M_Munch_EyeGlow', srgb('#00b8e6'), 0.15, emit=5.0, ecol=srgb('#00d4ff'))
    M['mouth'] = material('M_Munch_Mouth', srgb('#5c1720'), 0.45, vcol=True)

def cavity_terms(me):
    bm = bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table(); cav = []
    for v in bm.verts:
        nb = [e.other_vert(v).co for e in v.link_edges]
        if not nb: cav.append(0.0); continue
        avg = sum(nb, V((0, 0, 0))) / len(nb); el = sum(((q - v.co).length for q in nb)) / len(nb) + 1e-6
        cav.append((avg - v.co).dot(v.normal) / el)
    for _ in range(2):
        cav = [0.5 * cav[v.index] + 0.5 * sum(cav[e.other_vert(v).index] for e in v.link_edges) / max(1, len(v.link_edges)) for v in bm.verts]
    bm.free(); return cav

def write_vcol(me, vals):
    if 'Col' in me.color_attributes: me.color_attributes.remove(me.color_attributes['Col'])
    ca = me.color_attributes.new('Col', 'BYTE_COLOR', 'CORNER')
    for poly in me.polygons:
        for li in poly.loop_indices: ca.data[li].color = (*vals[me.loops[li].vertex_index], 1)
    me.color_attributes.active_color = ca

def paint_metal(o, base_hex, edge=0.16, streak=0.07):
    """brushed-metal read without textures: fine directional streak noise, darker crevices, lighter convex edges"""
    me = o.data; base = srgb(base_hex); cav = cavity_terms(me); vals = []
    mw = o.matrix_world
    for i, v in enumerate(me.vertices):
        co = mw @ v.co
        c = max(-1.0, min(1.0, cav[i] * 2.0))
        t = 1.0 + streak * noise.noise(V((co.x * 6, co.y * 6, co.z * 90))) + 0.04 * noise.noise(co * 9)
        t *= 1.0 - 0.35 * max(0.0, c) + edge * max(0.0, -c)
        vals.append(tuple(min(1.0, base[k] * t) for k in range(3)))
    write_vcol(me, vals)

def paint_body(body):
    me = body.data; cav = cavity_terms(me)
    kd = KDTree(len(LOCKS))
    for i, (q, t, tone, hue) in enumerate(LOCKS): kd.insert(q, i)
    kd.balance()
    pads = [(f, 0.072, 0.088) for f in FOOT] + [(f + V((k * 0.06, -0.128, 0)), 0.032, 0.032) for f in FOOT for k in (-1, 0, 1)]
    vals = []
    for i, v in enumerate(me.vertices):
        co = v.co
        e = (co.x / 0.262) ** 2 + ((co.z - 0.43) / 0.3) ** 2 + 0.1 * noise.noise(co * 16.0) + 0.04 * noise.noise(co * 45.0)
        front = max(0.0, min(1.0, (-co.y - 0.02) / 0.1))
        b = max(0.0, min(1.0, (1.0 - e) / 0.1)) * front
        b = b * b * (3 - 2 * b)                                              # soft belly edge
        if co.z < 0.03:
            for pc, rx, ry in pads:
                if ((co.x - pc.x) / rx) ** 2 + ((co.y - pc.y) / ry) ** 2 < 1: b = 1.0
        c = max(-1.0, min(1.0, cav[i] * 1.7))
        tone = 1.0 - 0.36 * max(0.0, c) + 0.1 * max(0.0, -c)
        tone *= 0.88 + 0.12 * min(1.0, co.z / 1.1) + 0.03 * noise.noise(co * 5.0)
        hue = 0.0
        q, idx, d = kd.find(co)
        if idx is not None and d < 0.07:
            _, lt, ltone, lhue = LOCKS[idx]
            w = 1 - d / 0.07
            tone *= 1 + w * ((ltone - 1) + 0.16 * (lt - 0.45))               # clump root darker, tip lighter
            hue = w * lhue
        if EYE_C:
            de = (co - EYE_C[0]).length
            tone *= 1 - 0.22 * max(0.0, min(1.0, (0.24 - de) / 0.07))       # soft darker socket around the organic eye
        fur = (TEAL[0] * tone, TEAL[1] * tone * (1 + 0.07 * hue), TEAL[2] * tone * (1 - 0.07 * hue))
        ct = (0.9 + 0.1 * min(1.0, (co.z - 0.15) / 0.45)) * (1 - 0.16 * max(0.0, c)) * (0.98 + 0.02 * noise.noise(co * 30.0))
        cream = tuple(CREAM[k] * ct for k in range(3))
        vals.append(tuple(fur[k] * (1 - b) + cream[k] * b for k in range(3)))
    write_vcol(me, vals)

# ------------------------------------------------------------------ mouth v04: deeper interior, fuller tongue, crisper teeth + fang
def cut_mouth(body, c, bvh):
    p, n = surf(bvh, V((0.0, -1, -0.32)), HEAD_C)
    mc = p - n * 0.012
    bm = bmesh.new()
    vs = ellipsoid(bm, mc, V((0.132, 0.08, 0.054)), 36, 16)
    for v in vs:
        d = v.co - mc
        if d.z > 0: v.co.z = mc.z + d.z * 0.45
        v.co.z += 1.6 * d.x * d.x - 0.006
    cut = from_bm(bm, 'MouthCutter', c, M['mouth'])
    m = body.modifiers.new('Mouth', 'BOOLEAN'); m.operation = 'DIFFERENCE'; m.object = cut; m.solver = 'EXACT'
    dg = bpy.context.evaluated_depsgraph_get(); dg.update()
    new = bpy.data.meshes.new_from_object(body.evaluated_get(dg), depsgraph=dg)
    body.modifiers.remove(m); old = body.data; body.data = new; new.name = 'Munch_Body'
    if old.users == 0: bpy.data.meshes.remove(old)
    bpy.data.objects.remove(cut)
    bm = bmesh.new()
    ellipsoid(bm, mc - n * 0.065, V((0.138, 0.1, 0.08)), 14, 8)                 # deeper throat
    tg = ellipsoid(bm, mc - n * 0.03 + V((0, 0, -0.032)), V((0.088, 0.065, 0.03)), 14, 8)
    bm.verts.index_update(); tongue_vi = set(v.index for v in tg)
    me = bpy.data.meshes.new('Munch_MouthInterior'); bm.to_mesh(me); bm.free()
    vals = []
    for v in me.vertices:
        if v.index in tongue_vi:
            k = 0.85 + 0.15 * max(0.0, min(1.0, (v.co - mc).dot(n) / 0.02 + 1))
            vals.append(tuple(x * k for x in srgb('#e2717f')))
        else:
            vals.append(srgb('#3a0d16'))
    write_vcol(me, vals)
    mi = new_obj('Munch_MouthInterior', me, c, M['mouth'])
    side = n.cross(V((0, 0, 1))).normalized()
    bm = bmesh.new()
    for sx in (-0.031, 0.031):
        ellipsoid(bm, mc + side * sx + V((0, 0, 0.012)) + n * 0.017, V((0.024, 0.012, 0.018)), 10, 6)
    fb = mc + side * -0.078 + V((0, 0, 0.024)) + n * 0.018
    tube(bm, [fb, fb + V((0, -0.004, -0.018)), fb + V((0.002, -0.007, -0.034)), fb + V((0.004, -0.008, -0.046))], [0.015, 0.012, 0.007, 0.0015], 10)
    teeth = from_bm(bm, 'Munch_Teeth', c, M['white'])
    return mc, n, [mi, teeth]

# ------------------------------------------------------------------ eyes v04
def build_eyes(c, bvh):
    parts = []
    p, n = surf(bvh, sph(-25, 13), HEAD_C)
    R3 = n.to_track_quat('Z', 'Y').to_matrix()
    ec = p - n * 0.05                                                       # set deeper into the socket
    bm = bmesh.new(); ellipsoid(bm, ec, V((0.15, 0.164, 0.1)), 18, 12, R3); parts.append(from_bm(bm, 'Munch_EyeWhite', c, M['white']))
    look = (n + V((0.32, 0, 0.06))).normalized()
    bm = bmesh.new(); ellipsoid(bm, ec + look * 0.083, V((0.096, 0.108, 0.034)), 20, 10, look.to_track_quat('Z', 'Y').to_matrix())
    parts.append(from_bm(bm, 'Munch_Pupil', c, M['pupil']))
    bm = bmesh.new()
    ellipsoid(bm, ec + look * 0.115 + V((-0.032, 0, 0.044)), V((0.036, 0.036, 0.014)), 12, 8, R3)
    ellipsoid(bm, ec + look * 0.112 + V((0.03, 0, -0.04)), V((0.015, 0.015, 0.007)), 8, 6, R3)
    parts.append(from_bm(bm, 'Munch_EyeHighlights', c, M['white']))
    up = V((0, 0, 1)); side = n.cross(up).normalized()
    EYE_C[:] = [ec.copy()]
    for name, keep, th in (('Munch_EyelidUpper', lambda d: d.dot(up) > 0.092 - 0.22 * d.dot(side), 0.02),
                           ('Munch_EyelidLower', lambda d: d.dot(up) < -0.13 + 0.03 * d.dot(side), 0.016)):
        bm = bmesh.new(); ellipsoid(bm, ec, V((0.165, 0.179, 0.114)), 28, 18, R3)
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if not keep(v.co - ec)], context='VERTS')
        lid = from_bm(bm, name, c, M['body'])
        set_vcol(lid, lambda co: tuple(k * 0.8 for k in TEAL))
        apply_mod(lid, 'SOLIDIFY', thickness=th, offset=1.0)
        parts.append(lid)
    # robotic eye: deeper lens, three concentric rings, dark recess, bezel bolts
    p, n = surf(bvh, sph(25, 13), HEAD_C)
    pc = p + n * 0.013; Rn = n.to_track_quat('Z', 'Y').to_matrix()
    bm = bmesh.new(); lathe(bm, pc - n * 0.04, n, [(0.0, 0.15), (0.04, 0.154), (0.056, 0.146), (0.062, 0.124), (0.05, 0.11), (0.03, 0.104)], 32)
    o = from_bm(bm, 'Munch_RoboEyeHousing', c, M['metaldark']); paint_metal(o, '#343b49', 0.3); parts.append(o)
    bm = bmesh.new(); torus(bm, pc + n * 0.022, n, 0.136, 0.016, 32, 8); o = from_bm(bm, 'Munch_RoboEyeBezel', c, M['metal']); paint_metal(o, '#a4acb6', 0.2); parts.append(o)
    bm = bmesh.new(); torus(bm, pc + n * 0.024, n, 0.112, 0.0075, 28, 5); parts.append(from_bm(bm, 'Munch_RoboEyeAccentRing', c, M['accent']))
    bm = bmesh.new(); torus(bm, pc + n * 0.012, n, 0.1, 0.006, 28, 5); o = from_bm(bm, 'Munch_RoboEyeInnerRing', c, M['metal']); paint_metal(o, '#c4cad2', 0.1); parts.append(o)
    bm = bmesh.new(); lathe(bm, pc - n * 0.03, n, [(0.0, 0.096), (0.03, 0.095), (0.036, 0.0)], 32)
    o = from_bm(bm, 'Munch_RoboEyeRecess', c, M['metaldark']); paint_metal(o, '#1b2029', 0.0); parts.append(o)
    bm = bmesh.new(); lathe(bm, pc - n * 0.026, n, [(0.0, 0.088), (0.022, 0.086), (0.028, 0.07), (0.032, 0.0)], 32)
    parts.append(from_bm(bm, 'Munch_RoboEyeLens', c, M['glow']))
    bm = bmesh.new(); torus(bm, pc + n * 0.008, n, 0.055, 0.006, 22, 4); torus(bm, pc + n * 0.004, n, 0.03, 0.004, 18, 4)
    o = from_bm(bm, 'Munch_RoboEyeIris', c, M['metaldark']); paint_metal(o, '#2a303b', 0.2); parts.append(o)
    bm = bmesh.new()
    for a in (45, 135, 225, 315):
        d = Rn @ V((math.cos(math.radians(a)), math.sin(math.radians(a)), 0))
        hexbolt(bm, pc + n * 0.034 + d * 0.136, n, 0.008, 0.005)
    o = from_bm(bm, 'Munch_RoboEyeBolts', c, M['metaldark']); paint_metal(o, '#343b49'); parts.append(o)
    bm = bmesh.new(); ellipsoid(bm, pc + n * 0.016 + V((-0.03, 0, 0.032)), V((0.022, 0.022, 0.008)), 10, 6, Rn)
    parts.append(from_bm(bm, 'Munch_RoboEyeGlint', c, M['white']))
    return parts

# ------------------------------------------------------------------ horns v04: stronger outward sweep, growth bands
def build_horns(c, bvh):
    bm = bmesh.new()
    for s in (-1, 1):
        p, n = surf(bvh, V((s * 0.6, -0.06, 0.8)), HEAD_C)
        base = p - n * 0.06
        pts = curve(base, V((s * 0.25, -0.05, 1)).normalized(), V((s * 0.95, -0.12, 0.42)).normalized(), 0.32, 11)
        radii = [0.09 * (1 - (i / 10) ** 1.25) + 0.004 for i in range(11)]
        tube(bm, pts, radii, 12)
    o = from_bm(bm, 'Munch_Horns', c, M['horn'])
    zs = [v.co.z for v in o.data.vertices]; z0, z1 = min(zs), max(zs)
    lo, hi = srgb('#d97f00'), srgb('#ffdb5c')
    def hc(co):
        t = max(0.0, min(1.0, (co.z - z0) / (z1 - z0)))
        band = 1 - 0.07 * max(0.0, math.sin(t * 34))                           # subtle growth bands
        return tuple((lo[k] + (hi[k] - lo[k]) * t ** 1.2) * band for k in range(3))
    set_vcol(o, hc)
    return o

# ------------------------------------------------------------------ robotic arm v04: bulkier, more layered, segmented wrist, collar transition
def build_robot_arm(c, bvh):
    parts = []; mt, dk, ac = M['metal'], M['metaldark'], M['accent']
    def P(o, hexc=None):
        if o.data.materials[0] == mt: paint_metal(o, hexc or '#a4acb6')
        elif o.data.materials[0] == dk: paint_metal(o, hexc or '#343b49', 0.25)
        parts.append(o); return o
    S = SH_L + V((0.06, 0.0, 0.0)); E = SH_L + V((0.15, -0.04, -0.15)); W = SH_L + V((0.19, -0.09, -0.29))
    up_ax = (E - S).normalized(); fo_ax = (W - E).normalized()
    lat = up_ax.cross(fo_ax); lat = lat.normalized() if lat.length > 1e-3 else V((0, 1, 0))
    out = V((1, 0, 0))
    # organic -> mech transition: dark rubber collar set into the fur + orange socket ring
    sp, sn = surf(bvh, V((1, 0, 0.05)), V((0.15, 0.0, 0.53)))
    if sp is None: sp, sn = S - out * 0.04, out
    bm = bmesh.new(); torus(bm, sp + sn * 0.005, sn, 0.1, 0.026, 28, 8); P(from_bm(bm, 'Munch_MechCollar', c, dk))
    bm = bmesh.new(); torus(bm, sp + sn * 0.03, sn, 0.082, 0.011, 24, 6); parts.append(from_bm(bm, 'Munch_MechCollarRing', c, ac))
    bm = bmesh.new(); ellipsoid(bm, S, V((0.078, 0.078, 0.078)), 16, 10); parts.append(from_bm(bm, 'Munch_MechShoulderBall', c, ac))
    # three-layer pauldron + trim + bolts
    Rz = Matrix.Rotation(math.radians(-14), 3, 'Y')
    bm = bmesh.new(); cap(bm, S + V((0.02, 0, 0.005)), V((0.178, 0.168, 0.14)), Rz @ V((0, 0, 1)), 96, 20, 7)
    P(solid(from_bm(bm, 'Munch_MechPauldron', c, mt), 0.022))
    bm = bmesh.new(); cap(bm, S + V((0.065, 0, -0.05)), V((0.145, 0.14, 0.118)), (Rz @ V((0.55, 0, 1))).normalized(), 80, 20, 6)
    P(solid(from_bm(bm, 'Munch_MechPauldronLower', c, mt), 0.02))
    bm = bmesh.new(); cap(bm, S + V((0.0, 0, 0.03)), V((0.12, 0.115, 0.1)), (Rz @ V((-0.15, 0, 1))).normalized(), 55, 18, 5)
    P(solid(from_bm(bm, 'Munch_MechPauldronTop', c, mt), 0.016), '#b4bcc6')
    bm = bmesh.new(); torus(bm, S + V((0.02, 0, -0.022)), Rz @ V((0, 0, 1)), 0.176, 0.013, 30, 6); parts.append(from_bm(bm, 'Munch_MechPauldronTrim', c, ac))
    bm = bmesh.new()
    for a in (-60, -30, 0, 30, 60):
        q = S + V((0.015, 0, 0.035)) + Rz @ (sph(90 + a, 50) * 0.14)
        hexbolt(bm, q, (q - S).normalized(), 0.011, 0.007)
    P(from_bm(bm, 'Munch_MechBoltsShoulder', c, dk))
    # upper arm: core + armour sleeve with two grooves, orange band, side bolts
    L1 = (E - S).length
    bm = bmesh.new(); lathe(bm, S, up_ax, [(0.0, 0.048), (L1, 0.045)], 14); P(from_bm(bm, 'Munch_MechUpperCore', c, dk))
    bm = bmesh.new(); lathe(bm, S + up_ax * 0.06, up_ax, [(0.0, 0.062), (0.012, 0.072), (0.036, 0.072), (0.042, 0.064), (0.05, 0.072), (L1 - 0.12, 0.068), (L1 - 0.11, 0.058)], 22)
    P(from_bm(bm, 'Munch_MechUpperArmor', c, mt))
    bm = bmesh.new(); torus(bm, S + up_ax * 0.104, up_ax, 0.07, 0.01, 26, 6); parts.append(from_bm(bm, 'Munch_MechBicepBand', c, ac))
    # elbow: big orange hinge with orange side discs + dark hubs, guard
    bm = bmesh.new(); lathe(bm, E - lat * 0.07, lat, [(0.0, 0.046), (0.14, 0.046)], 18); parts.append(from_bm(bm, 'Munch_MechElbowHinge', c, ac))
    bm = bmesh.new()
    for s in (-1, 1):
        lathe(bm, E + lat * s * 0.07, lat * s, [(0.0, 0.066), (0.014, 0.064), (0.02, 0.05), (0.022, 0.0)], 22)
    parts.append(from_bm(bm, 'Munch_MechElbowDiscs', c, ac))
    bm = bmesh.new()
    for s in (-1, 1):
        lathe(bm, E + lat * s * 0.09, lat * s, [(0.0, 0.03), (0.008, 0.028), (0.012, 0.0)], 14)
        hexbolt(bm, E + lat * s * 0.102, lat * s, 0.012, 0.006)
    P(from_bm(bm, 'Munch_MechElbowHubs', c, dk))
    back = -((S - E).normalized() + (W - E).normalized()).normalized()
    bm = bmesh.new(); cap(bm, E, V((0.085, 0.085, 0.085)), back, 72, 18, 5)
    P(solid(from_bm(bm, 'Munch_MechElbowGuard', c, mt), 0.016))
    # forearm: ~22% bulkier gauntlet, segmented by a dark groove, three overlapping armour plates
    L2 = (W - E).length; F0 = E + fo_ax * 0.04; LG = L2 - 0.03; K = 1.22
    bm = bmesh.new(); lathe(bm, F0, fo_ax, [(0.0, 0.06), (0.012, 0.09 * K), (0.035, 0.104 * K), (LG * 0.45, 0.116 * K), (LG * 0.8, 0.108 * K), (LG - 0.015, 0.094 * K), (LG, 0.074)], 26)
    P(from_bm(bm, 'Munch_MechForearm', c, mt))
    bm = bmesh.new(); torus(bm, F0 + fo_ax * (LG * 0.5), fo_ax, 0.141, 0.007, 30, 4); P(from_bm(bm, 'Munch_MechForearmGroove', c, dk))
    outd = (out - fo_ax * out.dot(fo_ax)).normalized(); side2 = fo_ax.cross(outd)
    for name, t0, t1, rr, a0, a1 in (('Munch_MechForearmPlateA', 0.06, 0.52, 0.155, -75, 75), ('Munch_MechForearmPlateB', 0.44, 0.94, 0.15, -75, 75),
                                     ('Munch_MechForearmPlateC', 0.18, 0.78, 0.147, 105, 200)):
        bm = bmesh.new(); rows = []
        for t in [t0 + (t1 - t0) * k / 6 for k in range(7)]:
            cen = F0 + fo_ax * (LG * t); r = rr + 0.01 * math.sin(math.pi * (t - t0) / (t1 - t0))
            rows.append([bm.verts.new(cen + (outd * math.cos(math.radians(a)) + side2 * math.sin(math.radians(a))) * r) for a in range(a0, a1 + 1, 15)])
        for j in range(6):
            for i in range(len(rows[0]) - 1): bm.faces.new((rows[j][i], rows[j][i + 1], rows[j + 1][i + 1], rows[j + 1][i]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        P(solid(from_bm(bm, name, c, mt), 0.016))
    bm = bmesh.new()
    for t, rr in ((0.14, 0.17), (0.64, 0.165)):
        for a in (-50, 50):
            d = (outd * math.cos(math.radians(a)) + side2 * math.sin(math.radians(a)))
            hexbolt(bm, F0 + fo_ax * (LG * t) + d * rr, d, 0.011, 0.006)
    P(from_bm(bm, 'Munch_MechBoltsForearm', c, dk))
    # small orange status light on the forearm
    d = outd; bm = bmesh.new(); ellipsoid(bm, F0 + fo_ax * (LG * 0.3) + d * 0.172, V((0.022, 0.01, 0.007)), 10, 6, d.to_track_quat('Z', 'Y').to_matrix())
    parts.append(from_bm(bm, 'Munch_MechForearmLight', c, ac))
    # segmented wrist: dark ring / orange band / dark ring + flared metal cuff
    bm = bmesh.new(); lathe(bm, W - fo_ax * 0.05, fo_ax, [(0.0, 0.098), (0.012, 0.104), (0.03, 0.1), (0.036, 0.086)], 24); P(from_bm(bm, 'Munch_MechWristCuff', c, mt))
    bm = bmesh.new(); lathe(bm, W - fo_ax * 0.016, fo_ax, [(0.0, 0.078), (0.05, 0.074)], 20); P(from_bm(bm, 'Munch_MechWrist', c, dk))
    bm = bmesh.new(); torus(bm, W + fo_ax * 0.0, fo_ax, 0.083, 0.012, 24, 6); parts.append(from_bm(bm, 'Munch_MechWristBand', c, ac))
    bm = bmesh.new(); torus(bm, W + fo_ax * 0.026, fo_ax, 0.079, 0.009, 24, 5); P(from_bm(bm, 'Munch_MechWristRing', c, dk))
    # hand: bigger palm, back plate, three two-segment fingers + thumb with dark joints and rounded tips
    H = W + fo_ax * 0.08
    hq = fo_ax.to_track_quat('Z', 'Y').to_matrix()
    bm = bmesh.new(); ellipsoid(bm, H, V((0.1, 0.082, 0.077)), 20, 12, hq); P(from_bm(bm, 'Munch_MechPalm', c, dk))
    bm = bmesh.new(); cap(bm, H + outd * 0.014, V((0.106, 0.092, 0.09)), outd, 64, 18, 5)
    P(solid(from_bm(bm, 'Munch_MechHandPlate', c, mt), 0.013))
    fing = bmesh.new(); joints = bmesh.new()
    fside = lat.normalized()
    for k in (-1, 0, 1):
        p0 = H + fo_ax * 0.066 + fside * (0.06 * k) + V((0, -0.02, 0))
        d = (fo_ax + V((0, -0.45, 0))).normalized()
        for ln, r in ((0.062, 0.04), (0.054, 0.036)):
            ellipsoid(joints, p0, V((r * 0.9, r * 0.9, r * 0.9)), 7, 5)
            lathe(fing, p0 + d * 0.004, d, [(0.0, r * 0.72), (0.007, r * 0.97), (ln * 0.5, r), (ln - 0.012, r * 0.93), (ln - 0.004, r * 0.7), (ln, r * 0.25)], 8)
            p0 = p0 + d * ln
            d = (d + V((0, -0.3, 0.1)) * 0.45).normalized()
    t0 = H + fside * -0.095 + fo_ax * 0.012
    d = (fside * -0.5 + V((0, -0.8, 0)) + fo_ax * 0.4).normalized()
    for ln, r in ((0.05, 0.033), (0.04, 0.029)):
        ellipsoid(joints, t0, V((r * 0.9, r * 0.9, r * 0.9)), 7, 5)
        lathe(fing, t0 + d * 0.004, d, [(0.0, r * 0.72), (0.007, r * 0.97), (ln - 0.012, r * 0.93), (ln - 0.004, r * 0.7), (ln, r * 0.25)], 8)
        t0 = t0 + d * ln; d = (d + fo_ax * 0.5).normalized()
    P(from_bm(fing, 'Munch_MechFingers', c, mt))
    P(from_bm(joints, 'Munch_MechFingerJoints', c, dk))
    return parts, S

def build_body_details(body, c, bvh, sh):
    parts = []; mt, dk, ac = M['metal'], M['metaldark'], M['accent']
    def P(o, hexc=None, edge=0.16):
        if o.data.materials[0] == mt: paint_metal(o, hexc or '#a4acb6', edge)
        elif o.data.materials[0] == dk: paint_metal(o, hexc or '#343b49', 0.25)
        parts.append(o); return o
    # face plate: three panels (temple / eye / jaw) with real seams, slightly sunk so the fur fringe overlaps the top
    P(patch(bvh, HEAD_C, lambda v: (3.0, 106.0), lambda u: (24.0 - 3.0 * u, 56.0 - 8.0 * u), 'Munch_FacePlateUpper', c, mt, 0.008, 0.022, 13, 6), '#aab2bc')
    P(patch(bvh, HEAD_C, lambda v: (3.0, 58.0), lambda u: (-24.0 + 14.0 * u, 21.0 - 3.0 * u), 'Munch_FacePlateLower', c, mt, 0.008, 0.022, 8, 7), '#a0a8b2')
    P(patch(bvh, HEAD_C, lambda v: (61.0, 106.0), lambda u: (-26.0 + 10.0 * u, 21.0 - 3.0 * u), 'Munch_FacePlateCheek', c, mt, 0.008, 0.022, 7, 7), '#98a0aa')
    bm = bmesh.new()
    for az, el in ((9, 48), (9, 29), (9, 4), (9, -16), (62, 48), (100, 36), (100, 4), (66, -20), (54, -16)):
        p, n = surf(bvh, sph(az, el), HEAD_C)
        hexbolt(bm, p + n * 0.016, n, 0.011, 0.006)
    P(from_bm(bm, 'Munch_FaceBolts', c, dk))
    p, n = surf(bvh, sph(52, 45), HEAD_C); Rn = n.to_track_quat('Z', 'Y').to_matrix()
    bm = bmesh.new(); ellipsoid(bm, p + n * 0.016, V((0.034, 0.013, 0.008)), 12, 6, Rn @ Matrix.Rotation(math.radians(30), 3, 'Z'))
    parts.append(from_bm(bm, 'Munch_TempleLight', c, ac))
    bm = bmesh.new()
    for k in range(3):
        q, qn = surf(bvh, sph(80 + k * 6, 31), HEAD_C)
        ellipsoid(bm, q + qn * 0.016, V((0.006, 0.026, 0.005)), 6, 4, qn.to_track_quat('Z', 'Y').to_matrix())
    P(from_bm(bm, 'Munch_CheekVents', c, dk))
    # shin guard
    hp, ft = HIP[1], FOOT[1] + V((0, 0.01, 0.055))
    axis = (hp - ft).normalized(); q = axis.to_track_quat('Z', 'Y').to_matrix()
    bm = bmesh.new(); rows = []
    for t in (0.05, 0.3, 0.55, 0.8):
        cen = ft + (hp - ft) * t; r = 0.108 + 0.02 * t + 0.014
        rows.append([bm.verts.new(cen + q @ V((math.sin(math.radians(a)) * r * 1.02, -math.cos(math.radians(a)) * r, 0))) for a in range(-90, 91, 15)])
    for j in range(3):
        for i in range(len(rows[0]) - 1): bm.faces.new((rows[j][i], rows[j][i + 1], rows[j + 1][i + 1], rows[j + 1][i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    P(solid(from_bm(bm, 'Munch_MechShin', c, mt), 0.016))
    kp = hp.lerp(ft, 0.22) + V((0.128, -0.01, 0.0))
    bm = bmesh.new(); lathe(bm, kp, V((1, 0, 0)), [(0.0, 0.048), (0.018, 0.047), (0.024, 0.032), (0.026, 0.0)], 20); parts.append(from_bm(bm, 'Munch_MechKnee', c, ac))
    bm = bmesh.new(); lathe(bm, kp + V((0.024, 0, 0)), V((1, 0, 0)), [(0.0, 0.02), (0.006, 0.018), (0.008, 0.0)], 12)
    for t in (0.2, 0.6):
        bp_ = ft.lerp(hp, t); hexbolt(bm, bp_ + V((0, -0.135, 0.0)), V((0, -1, 0)), 0.01, 0.006)
    P(from_bm(bm, 'Munch_MechKneeDetail', c, dk))
    # back port + cables (unchanged design, follows new anatomy)
    bp, bn = surf(bvh, BACK_PORT - TORSO_C, TORSO_C + V((0, 0, 0.15)))
    Rb = bn.to_track_quat('Z', 'Y').to_matrix()
    bm = bmesh.new(); ellipsoid(bm, bp, V((0.12, 0.13, 0.05)), 20, 12, Rb); P(from_bm(bm, 'Munch_BackPort', c, mt))
    bm = bmesh.new(); torus(bm, bp + bn * 0.04, bn, 0.06, 0.014, 22, 6); parts.append(from_bm(bm, 'Munch_BackPortRing', c, ac))
    bm = bmesh.new(); lathe(bm, bp + bn * 0.03, bn, [(0.0, 0.05), (0.02, 0.045), (0.024, 0.0)], 18)
    for a in (45, 135, 225, 315):
        hexbolt(bm, bp + Rb @ V((math.cos(math.radians(a)) * 0.085, math.sin(math.radians(a)) * 0.095, 0.045)), bn, 0.009, 0.005)
    P(from_bm(bm, 'Munch_BackPortDetail', c, dk))
    cab = bmesh.new(); clamps = bmesh.new()
    for off in (-0.028, 0.028):
        a = bp + bn * 0.03 + V((0.08, -0.02, off)); b = sh + V((0.05, 0.08, off - 0.02))
        mid = (a + b) / 2 + (bn + V((0.6, 0, 0))).normalized() * 0.05
        pts = [a, a.lerp(mid, 0.6), mid, mid.lerp(b, 0.6), b]
        tube(cab, pts, [0.014] * 5, 8)
        for t in (0.35, 0.7):
            i = int(t * 4); pa, pb = pts[i], pts[i + 1]; cpt = pa.lerp(pb, t * 4 - i)
            torus(clamps, cpt, (pb - pa), 0.018, 0.006, 10, 4)
    parts.append(from_bm(cab, 'Munch_Cables', c, ac)); P(from_bm(clamps, 'Munch_CableClamps', c, dk))
    return parts

def build_claws(c, bvh):
    bm = bmesh.new()
    def claw(base, d, L=0.04, r=0.017):
        tube(bm, curve(base, d, (d + V((0, 0, -0.7))).normalized(), L, 5), [r, r * 0.88, r * 0.62, r * 0.3, 0.002], 6)
    for ft in FOOT:
        for k in (-1, 0, 1):
            claw(ft + V((k * 0.06, -0.168 + abs(k) * 0.018, 0.004)), V((k * 0.12, -1, 0.25)).normalized(), 0.048, 0.021)
    for k in (-1, 0, 1):
        claw(PAW + V((k * 0.046, -0.12, -0.058)), V((k * 0.1, -0.7, -0.7)).normalized(), 0.046, 0.02)
    o = from_bm(bm, 'Munch_Claws', c, M['body'])
    zs = [v.co.z for v in o.data.vertices]
    set_vcol(o, lambda co: srgb('#f8e6bf'))
    return o

def build_ear(c, bvh):
    p, n = surf(bvh, V((1, 0.12, -0.06)), HEAD_C)
    pc = p + n * 0.01
    bm = bmesh.new(); torus(bm, pc + n * 0.012, n, 0.07, 0.024, 24, 8); ring = from_bm(bm, 'Munch_EarRing', c, M['accent'])
    bm = bmesh.new(); lathe(bm, pc - n * 0.02, n, [(0.0, 0.06), (0.035, 0.058), (0.045, 0.045), (0.048, 0.0)], 24)
    cp = from_bm(bm, 'Munch_EarCap', c, M['metal']); paint_metal(cp, '#a4acb6')
    bm = bmesh.new(); lathe(bm, pc + n * 0.026, n, [(0.0, 0.022), (0.006, 0.02), (0.008, 0.0)], 16)
    dot = from_bm(bm, 'Munch_EarLight', c, M['glow'])
    return [ring, cp, dot]

def build(with_tufts=True):
    build_materials()
    c = col('MUNCH_v04')
    body, ntufts = remesh_body(c, with_tufts=with_tufts)
    body.data.materials.append(M['body'])
    bvh, _bm = body_bvh(body)
    mc, mn, mouth_parts = cut_mouth(body, c, bvh)
    bvh, _bm = body_bvh(body)
    parts = [body] + mouth_parts
    parts += build_eyes(c, bvh)
    paint_body(body)
    parts.append(build_horns(c, bvh))
    parts += build_ear(c, bvh)
    arm, sh = build_robot_arm(c, bvh); parts += arm
    parts += build_body_details(body, c, bvh, sh)
    parts.append(build_claws(c, bvh))
    # budget pass: thin out smooth round parts (collapse keeps vertex colours); hard-surface plates untouched
    LIGHT = ('Munch_Horns', 'Munch_Claws', 'Munch_EyeWhite', 'Munch_Pupil', 'Munch_MouthInterior', 'Munch_MechPalm',
             'Munch_MechFingerJoints', 'Munch_MechShoulderBall', 'Munch_BackPort', 'Munch_Teeth', 'Munch_EarRing', 'Munch_MechCollar',
             'Munch_MechPauldronTrim', 'Munch_MechBicepBand', 'Munch_MechWristBand', 'Munch_MechCollarRing', 'Munch_BackPortRing',
             'Munch_CableClamps', 'Munch_EyeHighlights', 'Munch_RoboEyeGlint', 'Munch_MechForearmGroove', 'Munch_MechWristRing')
    for o in parts:
        if o.name in LIGHT:
            apply_mod(o, 'DECIMATE', decimate_type='COLLAPSE', ratio=0.6, use_collapse_triangulate=True)
            for p in o.data.polygons: p.use_smooth = True
    root = bpy.data.objects.new('Munch', None); c.objects.link(root); root.empty_display_size = 0.4
    for o in parts: o.parent = root
    return root, parts, ntufts
