# mmc_munch_build — builds the static Munch character (first pass) in its own .blend.
# Character faces -Y, feet on z = 0. Character's LEFT side = +X (robotic side).
import bpy, bmesh, math, random
from mathutils import Vector, Matrix, noise

H = 1.0  # global scale knob (final height ~1.32 m to horn tips)

def col(name):
    c = bpy.data.collections.get(name)
    if not c:
        c = bpy.data.collections.new(name); bpy.context.scene.collection.children.link(c)
    return c

def mat(name, rgb, rough=0.8, metal=0.0, emit=0.0, ecol=None):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value = (*rgb, 1)
    p.inputs['Roughness'].default_value = rough
    p.inputs['Metallic'].default_value = metal
    if emit:
        p.inputs['Emission Color'].default_value = (*(ecol or rgb), 1)
        p.inputs['Emission Strength'].default_value = emit
    m.diffuse_color = (*rgb, 1)
    return m

def srgb(h):
    h = h.lstrip('#'); c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple((x / 12.92) if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)

MATS = {}
def build_materials():
    MATS['fur'] = mat('M_Munch_Fur', srgb('#0f7477'), 0.9)
    MATS['furdark'] = mat('M_Munch_FurDark', srgb('#0c6467'), 0.9)
    MATS['cream'] = mat('M_Munch_Cream', srgb('#f0d39c'), 0.85)
    MATS['horn'] = mat('M_Munch_Horn', srgb('#eda81a'), 0.45)
    MATS['metal'] = mat('M_Munch_Metal', srgb('#8b929c'), 0.38, 0.5)
    MATS['metaldark'] = mat('M_Munch_MetalDark', srgb('#3a3f4b'), 0.5, 0.4)
    MATS['accent'] = mat('M_Munch_Accent', srgb('#f09a1c'), 0.4, 0.3)
    MATS['glow'] = mat('M_Munch_EyeGlow', srgb('#0898c4'), 0.2, 0.0, 1.1, srgb('#00b8e8'))
    MATS['core'] = mat('M_Munch_EyeCore', srgb('#7ff6ff'), 0.2, 0.0, 5.0, srgb('#5ff2ff'))
    MATS['white'] = mat('M_Munch_EyeWhite', srgb('#fbfbf6'), 0.3)
    MATS['pupil'] = mat('M_Munch_Pupil', srgb('#141820'), 0.25)
    MATS['mouth'] = mat('M_Munch_Mouth', srgb('#6e1b22'), 0.6)

def new_obj(name, me, c, m=None):
    o = bpy.data.objects.new(name, me); c.objects.link(o)
    if m:
        for mm in (m if isinstance(m, list) else [m]): o.data.materials.append(mm)
    return o

def smooth(o):
    for p in o.data.polygons: p.use_smooth = True

# ---------------------------------------------------------------- body
BODY_C = Vector((0, 0, 0.63))
BODY_S = Vector((0.47, 0.41, 0.52))

def body_shape(v):
    """unit-sphere point -> body surface (egg: wide hips, slightly narrower crown)"""
    z = v.z
    taper = 1.0 + 0.10 * (-z) - 0.04 * z * z   # wider at the bottom
    return Vector((v.x * BODY_S.x * taper, v.y * BODY_S.y * taper, v.z * BODY_S.z)) + BODY_C

def on_body(dirv, out=0.0):
    """point on the (undisplaced) body surface in direction dirv from the centre, pushed out by `out`"""
    d = dirv.normalized(); p = body_shape(d)
    n = (p - BODY_C).normalized()
    return p + n * out, n

def fur_mask(p):
    """0 where fur must be calm: face front, belly"""
    face = max(0.0, 1 - ((p.x / 0.32) ** 2 + ((p.z - 0.84) / 0.2) ** 2)) if p.y < -0.2 else 0
    belly = max(0.0, 1 - ((p.x / 0.36) ** 2 + ((p.z - 0.44) / 0.32) ** 2)) if p.y < -0.12 else 0
    return 1 - min(1, 1.6 * max(face, belly))

def build_body(c):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=4, radius=1.0)
    random.seed(7)
    for v in bm.verts:
        p = body_shape(v.co.normalized())
        n = (p - BODY_C).normalized()
        q = p * 7.5
        (f1, f2, *_), _pts = noise.voronoi(q, distance_metric='DISTANCE', exponent=2.5)
        clump = 0.022 * noise.noise(p * 5.5) + 0.01 * noise.noise(p * 13.0) + 0.012
        v.co = p + n * clump * fur_mask(p)
    # cream belly + lower face painted onto the body itself (follows the curvature, no floating disc)
    me = bpy.data.meshes.new('Munch_Body'); bm.to_mesh(me); bm.free()
    o = new_obj('Munch_Body', me, c, [MATS['fur']]); smooth(o)
    return o

def build_belly(c):
    """cream belly: a patch that follows the body surface, with a gently tufted edge"""
    bm = bmesh.new(); RINGS, SEG = 7, 36
    ctr_dir = Vector((0, -1, -0.32))
    verts = []
    for r in range(RINGS + 1):
        ring = []
        for k in range(SEG if r else 1):
            a = 2 * math.pi * k / SEG
            edge = 1.0 + (0.06 * math.sin(a * 9) + 0.03 * math.sin(a * 5 + 1.3)) * (r / RINGS)
            t = (r / RINGS) * edge
            x = math.sin(a) * 0.30 * t; z = 0.44 + math.cos(a) * 0.27 * t
            # find the body surface point with this x / z on the front
            d = Vector((x, -1, z - BODY_C.z)); best = None
            for it in range(12):
                p, n = on_body(d)
                d = Vector((d.x + (x - p.x) * 2.2, d.y, d.z + (z - p.z) * 2.2))
            p, n = on_body(d, 0.012)
            ring.append(bm.verts.new(p))
        verts.append(ring)
    for k in range(SEG):
        bm.faces.new((verts[0][0], verts[1][k], verts[1][(k + 1) % SEG]))
    for r in range(1, RINGS):
        for k in range(SEG):
            bm.faces.new((verts[r][k], verts[r + 1][k], verts[r + 1][(k + 1) % SEG], verts[r][(k + 1) % SEG]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new('Munch_Belly'); bm.to_mesh(me); bm.free()
    o = new_obj('Munch_Belly', me, c, [MATS['cream']]); smooth(o)
    sol = o.modifiers.new('Thickness', 'SOLIDIFY'); sol.thickness = 0.01; sol.offset = -1
    return o

def build_fur_clumps(c):
    """chunky stylised fur tufts: low cones following the surface, pointing downward, avoiding face/belly/plate"""
    bm = bmesh.new(); random.seed(11)
    placed = 0
    for i in range(900):
        if placed >= 140: break
        d = Vector((random.uniform(-1, 1), random.uniform(-1, 1), random.uniform(-0.9, 1))).normalized()
        p, n = on_body(d)
        if fur_mask(p) < 0.95: continue
        if p.x > 0.05 and p.z > 0.66 and p.y < 0.2: continue          # robotic face plate area
        if p.z < 0.2: continue
        if p.x < -0.3 and p.y < 0.1 and 0.3 < p.z < 0.75: continue          # organic arm stays visible
        L = random.uniform(0.07, 0.11); W = random.uniform(0.05, 0.07)
        # soft clump: ellipsoid lying on the surface, long axis pointing down the body, tip lifted off
        down = Vector((0, 0, -1))
        along = (down - n * down.dot(n)).normalized() if abs(n.z) < 0.97 else Vector((1, 0, 0))
        along = (along * 0.85 + n * 0.25).normalized()
        side = n.cross(along).normalized(); nrm = along.cross(side).normalized()
        R3 = Matrix((side, along, nrm)).transposed()
        res = bmesh.ops.create_uvsphere(bm, u_segments=6, v_segments=4, radius=1)
        S = Matrix.Diagonal((W, L, 0.03, 1))
        ctr = p + along * (L * 0.45) + n * 0.005
        bmesh.ops.transform(bm, matrix=Matrix.Translation(ctr) @ R3.to_4x4() @ S, verts=res['verts'])
        placed += 1
    me = bpy.data.meshes.new('Munch_FurClumps'); bm.to_mesh(me); bm.free()
    o = new_obj('Munch_FurClumps', me, c, [MATS['fur']]); smooth(o)
    return o, placed

def tube(bm, pts, radii, seg=8, cap=True):
    """sweep a circle along points (horns, limbs, cables)"""
    rings = []
    for i, p in enumerate(pts):
        t = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        q = t.to_track_quat('Z', 'Y').to_matrix()
        ring = []
        for k in range(seg):
            a = 2 * math.pi * k / seg
            ring.append(bm.verts.new(p + q @ Vector((math.cos(a) * radii[i], math.sin(a) * radii[i], 0))))
        rings.append(ring)
    for a, b in zip(rings, rings[1:]):
        for k in range(seg):
            bm.faces.new((a[k], a[(k + 1) % seg], b[(k + 1) % seg], b[k]))
    if cap:
        if radii[0] > 0.002: bm.faces.new(list(reversed(rings[0])))
        if radii[-1] > 0.002: bm.faces.new(rings[-1])
        else:
            tipv = bm.verts.new(pts[-1] + (pts[-1] - pts[-2]).normalized() * 0.001)
    return rings

def build_horns(c):
    bm = bmesh.new()
    for s in (-1, 1):
        base, n = on_body(Vector((s * 0.52, -0.08, 0.85)), -0.03)
        pts = []; radii = []
        N = 9
        for i in range(N):
            t = i / (N - 1)
            pts.append(base + Vector((s * (0.09 * t - 0.07 * t * t), -0.02 * t, 0.25 * t)))
            radii.append(0.082 * (1 - t) ** 0.85 + 0.003)
        tube(bm, pts, radii, seg=10)
    me = bpy.data.meshes.new('Munch_Horns'); bm.to_mesh(me); bm.free()
    o = new_obj('Munch_Horns', me, c, [MATS['horn']]); smooth(o)
    return o

def build_face_plate(c):
    """asymmetrical robotic plating over the character's left half of the head (+X)"""
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=4, radius=1.0)
    keep = []
    for v in bm.verts:
        d = v.co.normalized(); p = body_shape(d)
        # jagged centre seam
        seam = 0.015 * math.sin(p.z * 60)
        inside = (p.x > -0.015 + seam) and (p.y < 0.06 - 0.25 * max(0.0, 0.8 - p.z)) and (p.z > 0.68 - 0.06 * max(0.0, p.x - 0.2))
        n = (p - BODY_C).normalized()
        v.co = p + n * 0.03
        v.tag = inside
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.tag], context='VERTS')
    me = bpy.data.meshes.new('Munch_FacePlate'); bm.to_mesh(me); bm.free()
    o = new_obj('Munch_FacePlate', me, c, [MATS['metal']]); smooth(o)
    sol = o.modifiers.new('Thickness', 'SOLIDIFY'); sol.thickness = 0.025; sol.offset = -1
    return o

def sphere(bm, center, rx, ry, rz, u=16, v=10, rot=None):
    res = bmesh.ops.create_uvsphere(bm, u_segments=u, v_segments=v, radius=1)
    S = Matrix.Diagonal((rx, ry, rz, 1))
    R = (rot or Matrix.Identity(3)).to_4x4()
    bmesh.ops.transform(bm, matrix=Matrix.Translation(center) @ R @ S, verts=res['verts'])
    return res['verts']

def obj_from(bm, name, c, m):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = new_obj(name, me, c, [m]); smooth(o); return o

def face_frame(dirv, out):
    p, n = on_body(dirv, out)
    rot = (-n).to_track_quat('-Z', 'Z').to_matrix()   # local -Z faces outward... use n as +Z
    rot = n.to_track_quat('Z', 'Y').to_matrix()
    return p, n, rot

def build_eyes(c):
    parts = []
    # organic eye (character's right, -X): big white, black pupil looking slightly to centre, highlight
    p, n, R = face_frame(Vector((-0.4, -1, 0.6)), 0.0)
    bm = bmesh.new(); sphere(bm, p, 0.135, 0.135, 0.08, rot=R); parts.append(obj_from(bm, 'Munch_EyeWhite', c, MATS['white']))
    bm = bmesh.new(); sphere(bm, p + n * 0.06 + Vector((0.018, 0, -0.008)), 0.085, 0.095, 0.035, rot=R); parts.append(obj_from(bm, 'Munch_Pupil', c, MATS['pupil']))
    bm = bmesh.new(); sphere(bm, p + n * 0.093 + Vector((0.0, 0, 0.035)), 0.026, 0.026, 0.012, u=8, v=6, rot=R); parts.append(obj_from(bm, 'Munch_EyeHighlight', c, MATS['white']))
    # robotic eye (character's left, +X): dark socket, accent rim, glowing lens
    p, n, R = face_frame(Vector((0.4, -1, 0.6)), 0.03)
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=20, radius1=0.135, radius2=0.125, depth=0.04,
                          matrix=Matrix.Translation(p) @ R.to_4x4())
    parts.append(obj_from(bm, 'Munch_RoboSocket', c, MATS['metaldark']))
    bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=20, radius1=0.095, radius2=0.09, depth=0.02,
                                           matrix=Matrix.Translation(p + n * 0.03) @ R.to_4x4())
    parts.append(obj_from(bm, 'Munch_RoboEye', c, MATS['glow']))
    bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=16, radius1=0.05, radius2=0.045, depth=0.012,
                                           matrix=Matrix.Translation(p + n * 0.043) @ R.to_4x4())
    parts.append(obj_from(bm, 'Munch_RoboEyeCore', c, MATS['core']))
    return parts

def build_mouth(c):
    p, n, R = face_frame(Vector((0.02, -1, 0.22)), 0.0)
    bm = bmesh.new(); sphere(bm, p, 0.13, 0.05, 0.03, rot=R @ Matrix.Rotation(0, 3, 'Z'))
    mo = obj_from(bm, 'Munch_Mouth', c, MATS['mouth'])
    bm = bmesh.new()
    for s, ln in ((-1, 0.045), (1, 0.04)):
        q = p + Vector((s * 0.06, 0, 0.022)) + n * 0.022
        bmesh.ops.create_cone(bm, cap_ends=True, segments=6, radius1=0.018, radius2=0.002, depth=ln,
                              matrix=Matrix.Translation(q - Vector((0, 0, ln / 2))) @ Matrix.Rotation(math.pi, 4, 'X'))
    fa = obj_from(bm, 'Munch_Fangs', c, MATS['white'])
    return mo, fa

def build_ears(c):
    # headphone-like accent ring on the robotic side, small fur ear nub on the organic side
    p, n, R = face_frame(Vector((1, 0.05, 0.42)), 0.02)
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=20, radius1=0.085, radius2=0.075, depth=0.05, matrix=Matrix.Translation(p) @ R.to_4x4())
    ring = obj_from(bm, 'Munch_EarRing', c, MATS['accent'])
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=16, radius1=0.05, radius2=0.045, depth=0.03, matrix=Matrix.Translation(p + n * 0.035) @ R.to_4x4())
    cap = obj_from(bm, 'Munch_EarCap', c, MATS['metal'])
    p, n, R = face_frame(Vector((-1, 0.02, 0.45)), -0.01)
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=8, radius1=0.05, radius2=0.008, depth=0.09, matrix=Matrix.Translation(p + n * 0.04) @ R.to_4x4())
    nub = obj_from(bm, 'Munch_Ear', c, MATS['fur'])
    return ring, cap, nub

def claws(bm, base, fwd, count=3, spread=0.04, ln=0.04, r=0.014):
    side = fwd.cross(Vector((0, 0, 1))).normalized()
    for k in range(count):
        q = base + side * spread * (k - (count - 1) / 2)
        res = bmesh.ops.create_cone(bm, cap_ends=True, segments=6, radius1=r, radius2=0.002, depth=ln)
        rot = fwd.to_track_quat('Z', 'Y').to_matrix().to_4x4()
        bmesh.ops.transform(bm, matrix=Matrix.Translation(q + fwd * ln / 2) @ rot, verts=res['verts'])

def build_organic_arm(c):
    bm = bmesh.new()
    sh, _ = on_body(Vector((-1, -0.3, 0.12)), 0.0)
    hand = sh + Vector((-0.15, -0.08, -0.27))
    pts = [sh.lerp(hand, t) + Vector((-0.03 * math.sin(math.pi * t), 0, 0)) for t in (0, 0.25, 0.5, 0.75, 1.0)]
    tube(bm, pts, [0.1, 0.105, 0.1, 0.1, 0.09], seg=10)
    sphere(bm, hand + Vector((0, -0.01, -0.03)), 0.1, 0.1, 0.085)   # mitten paw
    arm = obj_from(bm, 'Munch_ArmR', c, MATS['fur'])
    bm = bmesh.new(); claws(bm, hand + Vector((0, -0.05, -0.08)), Vector((0, -0.4, -1)).normalized(), 3, 0.04, 0.035, 0.013)
    cl = obj_from(bm, 'Munch_ArmR_Claws', c, MATS['cream'])
    return arm, cl

def build_robot_arm(c):
    parts = []
    sh, n = on_body(Vector((1, -0.35, 0.12)), -0.02)
    el = sh + Vector((0.12, -0.04, -0.17))
    wr = el + Vector((0.03, -0.06, -0.17))
    bm = bmesh.new(); sphere(bm, sh, 0.13, 0.13, 0.115)                        # shoulder pauldron
    parts.append(obj_from(bm, 'Munch_MechShoulder', c, MATS['metal']))
    bm = bmesh.new(); tube(bm, [sh, el], [0.065, 0.065], seg=10)                 # upper arm
    tube(bm, [el + (wr - el) * 0.05, wr], [0.1, 0.085], seg=12)            # forearm (bulkier)
    parts.append(obj_from(bm, 'Munch_MechArm', c, MATS['metal']))
    bm = bmesh.new(); sphere(bm, el, 0.075, 0.075, 0.075); sphere(bm, sh + n * 0.11 + Vector((0, 0, -0.02)), 0.055, 0.055, 0.055)
    tube(bm, [wr + (el - wr).normalized() * 0.01, wr - (el - wr).normalized() * 0.03], [0.092, 0.092], seg=12)
    parts.append(obj_from(bm, 'Munch_MechJoints', c, MATS['accent']))
    # hand: palm + 3 chunky fingers + thumb
    hd = wr + Vector((0.005, -0.015, -0.08))
    bm = bmesh.new(); sphere(bm, hd, 0.085, 0.08, 0.07, u=12, v=8)
    fwd = Vector((0, -0.35, -1)).normalized(); side = Vector((1, 0, 0))
    for k in (-1, 0, 1):
        b = hd + side * 0.045 * k + fwd * 0.05
        tube(bm, [b, b + fwd * 0.05, b + fwd * 0.09 + Vector((0, -0.025, 0))], [0.027, 0.025, 0.021], seg=6)
    b = hd + Vector((-0.065, -0.04, 0)); tube(bm, [b, b + Vector((-0.025, -0.05, -0.035))], [0.026, 0.02], seg=6)
    parts.append(obj_from(bm, 'Munch_MechHand', c, MATS['metal']))
    # back plate + cables (recognisable back silhouette detail)
    bp, bn = on_body(Vector((0.75, 1, 0.15)), -0.005)
    bm = bmesh.new(); sphere(bm, bp, 0.08, 0.035, 0.1, rot=bn.to_track_quat('Y', 'Z').to_matrix())
    parts.append(obj_from(bm, 'Munch_BackPlate', c, MATS['metal']))
    bm = bmesh.new()
    for off in (-0.03, 0.03):
        a = bp + Vector((0.04, 0, off))
        tube(bm, [a, a + Vector((0.08, -0.02, -0.04)), sh + Vector((0.03, 0.06, -0.06 + off))], [0.012, 0.012, 0.012], seg=6)
    parts.append(obj_from(bm, 'Munch_Cables', c, MATS['accent']))
    return parts

def build_legs(c):
    parts = []
    bmf = bmesh.new(); bmc = bmesh.new(); bmp = bmesh.new()
    for s in (-1, 1):
        hip = Vector((s * 0.2, -0.02, 0.2))
        ft = Vector((s * 0.22, -0.06, 0.055))
        tube(bmf, [hip, ft + Vector((0, 0, 0.04))], [0.11, 0.1], seg=10)
        sphere(bmf, ft, 0.12, 0.15, 0.065)
        claws(bmc, ft + Vector((0, -0.13, -0.01)), Vector((0, -1, -0.25)).normalized(), 3, 0.055, 0.035, 0.017)
        sphere(bmp, ft + Vector((0, -0.02, -0.05)), 0.085, 0.1, 0.02)        # paw pad (bottom view)
    parts.append(obj_from(bmf, 'Munch_Legs', c, MATS['fur']))
    parts.append(obj_from(bmc, 'Munch_Toes', c, MATS['cream']))
    parts.append(obj_from(bmp, 'Munch_PawPads', c, MATS['cream']))
    # robotic plating on the left leg (+X): knee guard + accent joint
    k = Vector((0.24, -0.11, 0.17))
    bm = bmesh.new(); sphere(bm, k, 0.085, 0.045, 0.07, rot=Matrix.Rotation(math.radians(-12), 3, 'X'))
    sphere(bm, Vector((0.29, -0.06, 0.07)), 0.06, 0.1, 0.035)                  # shin/foot plate
    parts.append(obj_from(bm, 'Munch_MechLeg', c, MATS['metal']))
    bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=16, radius1=0.045, radius2=0.04, depth=0.03,
                                           matrix=Matrix.Translation(Vector((0.325, -0.03, 0.16))) @ Matrix.Rotation(math.pi / 2, 4, 'Y'))
    parts.append(obj_from(bm, 'Munch_MechLegJoint', c, MATS['accent']))
    return parts

def build_tail(c):
    p, n = on_body(Vector((0, 1, -0.55)), -0.03)
    bm = bmesh.new(); sphere(bm, p + n * 0.03, 0.07, 0.07, 0.065)
    return obj_from(bm, 'Munch_Tail', c, MATS['fur'])

def build_rivets(c):
    bm = bmesh.new()
    for d in (Vector((0.2, -1, 1.0)), Vector((0.55, -0.8, 0.95)), Vector((0.85, -0.4, 0.8)), Vector((0.75, -0.9, 0.42)), Vector((0.12, -1, 0.5))):
        p, n = on_body(d, 0.06)
        sphere(bm, p, 0.013, 0.013, 0.013, u=8, v=5)
    return obj_from(bm, 'Munch_Rivets', c, MATS['metaldark'])

def build():
    build_materials()
    c = col('MUNCH_Character')
    objs = []
    objs.append(build_body(c)); objs.append(build_belly(c))
    fc, n = build_fur_clumps(c); objs.append(fc)
    objs.append(build_horns(c)); objs.append(build_face_plate(c))
    objs += build_eyes(c); objs += list(build_mouth(c)); objs += list(build_ears(c))
    objs += list(build_organic_arm(c)); objs += build_robot_arm(c); objs += build_legs(c)
    objs.append(build_tail(c)); objs.append(build_rivets(c))
    root = bpy.data.objects.new('Munch', None); c.objects.link(root); root.empty_display_size = 0.3
    for o in objs: o.parent = root
    return root, objs, n
