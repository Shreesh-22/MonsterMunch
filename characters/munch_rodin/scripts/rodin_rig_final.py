# Munch (Rodin) — armature + procedural weights. Faces -Y, +X = character's LEFT = robotic side. Height 1.45 m.
import bpy, math, numpy as np
from mathutils import Vector as V

BONES = {  # name: (head, tail, parent)
    'root':      ((0, 0, 0), (0, 0.25, 0), None),
    'pelvis':    ((0, 0.0, 0.26), (0, 0.0, 0.36), 'root'),
    'spine':     ((0, 0.0, 0.36), (0, 0.0, 0.52), 'pelvis'),
    'chest':     ((0, 0.0, 0.52), (0, 0.0, 0.68), 'spine'),
    'neck':      ((0, 0.0, 0.68), (0, 0.0, 0.78), 'chest'),
    'head':      ((0, 0.0, 0.78), (0, 0.0, 1.30), 'neck'),
    # organic arm (character's right, -X)
    'shoulder.R':((-0.12, 0.0, 0.64), (-0.37, 0.0, 0.645), 'chest'),
    'upperarm.R':((-0.37, 0.0, 0.645), (-0.45, 0.0, 0.45), 'shoulder.R'),
    'forearm.R': ((-0.45, 0.0, 0.45), (-0.475, -0.02, 0.30), 'upperarm.R'),
    'hand.R':    ((-0.475, -0.02, 0.30), (-0.475, -0.03, 0.19), 'forearm.R'),
    # robotic arm (character's left, +X)
    'shoulder.L':((0.12, 0.0, 0.66), (0.37, 0.04, 0.665), 'chest'),
    'upperarm.L':((0.37, 0.04, 0.665), (0.45, 0.05, 0.45), 'shoulder.L'),
    'forearm.L': ((0.45, 0.05, 0.45), (0.46, 0.04, 0.29), 'upperarm.L'),
    'hand.L':    ((0.46, 0.04, 0.29), (0.455, 0.03, 0.15), 'forearm.L'),
    # legs
    'thigh.R':   ((-0.17, 0.0, 0.27), (-0.185, -0.01, 0.135), 'pelvis'),
    'shin.R':    ((-0.185, -0.01, 0.135), (-0.19, 0.0, 0.06), 'thigh.R'),
    'foot.R':    ((-0.19, 0.0, 0.06), (-0.19, -0.17, 0.03), 'shin.R'),
    'thigh.L':   ((0.17, 0.0, 0.27), (0.185, -0.01, 0.135), 'pelvis'),
    'shin.L':    ((0.185, -0.01, 0.135), (0.19, 0.0, 0.06), 'thigh.L'),
    'foot.L':    ((0.19, 0.0, 0.06), (0.19, -0.17, 0.03), 'shin.L'),
}
DEFORM_EXCLUDE = {'root'}

def build_armature(col):
    arm = bpy.data.armatures.new('Munch_Rig'); ob = bpy.data.objects.new('Munch_Rig', arm); col.objects.link(ob)
    arm.display_type = 'STICK'; ob.show_in_front = True
    bpy.context.view_layer.objects.active = ob
    for o in bpy.context.view_layer.objects: o.select_set(False)
    ob.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    eb = arm.edit_bones
    for n, (h, t, p) in BONES.items():
        b = eb.new(n); b.head = h; b.tail = t; b.roll = 0
        b.use_deform = n not in DEFORM_EXCLUDE
    for n, (h, t, p) in BONES.items():
        if p:
            eb[n].parent = eb[p]
            eb[n].use_connect = (V(BONES[p][1]) - V(h)).length < 1e-4 and n not in ('shoulder.R', 'shoulder.L', 'thigh.R', 'thigh.L')
    bpy.ops.object.mode_set(mode='OBJECT')
    return ob

def smooth(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t)

def seg_dist(P, a, b):
    a = np.array(a); b = np.array(b); ab = b - a
    t = np.clip(((P - a) @ ab) / (ab @ ab), 0, 1)
    return np.linalg.norm(P - (a + t[:, None] * ab), axis=1)

def chain_weights(P, names, rigid_mask, power=6.0):
    D = np.stack([seg_dist(P, BONES[n][0], BONES[n][1]) for n in names], 1) + 1e-4
    W = 1.0 / D ** power; W /= W.sum(1, keepdims=True)
    if rigid_mask is not None and rigid_mask.any():                 # mechanical: 100 % to the closest bone -> plates rotate rigidly
        R = np.zeros_like(W); R[np.arange(len(P)), D.argmin(1)] = 1.0
        W[rigid_mask] = R[rigid_mask]
    return W

def mech_mask(ob):
    """grey/orange/dark texels = mechanical; teal fur + cream belly/claws = organic. Sampled from the diffuse map at each vertex UV."""
    me = ob.data
    mat = me.materials[0]
    img = [n.image for n in mat.node_tree.nodes if n.type == 'TEX_IMAGE' and n.image and 'diffuse' in n.image.name][0]
    w, h = img.size; px = np.empty(w * h * 4, np.float32); img.pixels.foreach_get(px); px = px.reshape(h, w, 4)
    uv = np.zeros(len(me.loops) * 2, np.float32); me.uv_layers.active.data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
    li = np.zeros(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', li)
    vuv = np.zeros((len(me.vertices), 2), np.float32); vuv[li] = uv
    x = np.clip((vuv[:, 0] * w).astype(int), 0, w - 1); y = np.clip((vuv[:, 1] * h).astype(int), 0, h - 1)
    c = px[y, x, :3]
    mx = c.max(1); mn = c.min(1); sat = (mx - mn) / (mx + 1e-5)
    r, g, b = c[:, 0], c[:, 1], c[:, 2]
    teal = (g > r * 1.4) & (b > r * 1.4) & (sat > 0.3)
    cream = (r > 0.45) & (g > 0.38) & (b > 0.22) & (sat < 0.45) & (r >= b)
    return ~(teal | cream)

def weights(ob):
    me = ob.data
    P = np.zeros(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', P); P = P.reshape(-1, 3)
    mech = mech_mask(ob)
    x, y, z = P[:, 0], P[:, 1], P[:, 2]
    names = [n for n in BONES if n not in DEFORM_EXCLUDE]; idx = {n: i for i, n in enumerate(names)}
    W = np.zeros((len(P), len(names)), np.float32)
    def put(cols, Wc, f):
        for k, n in enumerate(cols): W[:, idx[n]] += Wc[:, k] * f
    # torso column weights (by height)
    tor = ['pelvis', 'spine', 'chest', 'neck', 'head']
    Wt = chain_weights(P, tor, None, power=4.0)
    # head takes everything above the jaw crease completely (keeps face plate, eyes, horns rigid with the skull)
    hd = smooth(0.70, 0.80, z)
    Wt = Wt * (1 - hd)[:, None]; Wt[:, 4] += hd
    # arms
    aR = smooth(-0.34, -0.40, x) * smooth(0.74, 0.66, z)
    aL = smooth(0.34, 0.40, x) * smooth(0.76, 0.68, z)
    WaR = chain_weights(P, ['shoulder.R', 'upperarm.R', 'forearm.R', 'hand.R'], None)
    WaL = chain_weights(P, ['shoulder.L', 'upperarm.L', 'forearm.L', 'hand.L'], mech)
    # legs (short): below the belly, split by side
    ax = np.abs(x)
    lg = smooth(0.25, 0.15, z) * smooth(0.035, 0.09, ax) * smooth(0.40, 0.34, ax) * (1 - np.maximum(aR, aL))
    lg = np.maximum(lg, smooth(0.12, 0.08, z) * smooth(0.02, 0.05, ax))       # feet: fully on the leg chain
    sR = smooth(0.03, -0.03, x); sL = 1 - sR
    WlR = chain_weights(P, ['thigh.R', 'shin.R', 'foot.R'], None)
    WlL = chain_weights(P, ['thigh.L', 'shin.L', 'foot.L'], mech)
    body = 1 - np.clip(aR + aL + lg, 0, 1)
    put(tor, Wt, body)
    put(['shoulder.R', 'upperarm.R', 'forearm.R', 'hand.R'], WaR, aR)
    put(['shoulder.L', 'upperarm.L', 'forearm.L', 'hand.L'], WaL, aL)
    put(['thigh.R', 'shin.R', 'foot.R'], WlR, lg * sR)
    put(['thigh.L', 'shin.L', 'foot.L'], WlL, lg * sL)
    # top of the legs blends with the pelvis so the belly doesn't tear when stepping
    W /= W.sum(1, keepdims=True)
    # relax organic weights over the surface (mechanical verts stay rigid) -> softer fur deformation at joints
    E = np.zeros(len(me.edges) * 2, np.int32); me.edges.foreach_get('vertices', E); E = E.reshape(-1, 2)
    deg = np.bincount(E.ravel(), minlength=len(P)).astype(np.float32)[:, None] + 1e-6
    org = ~mech | (x < 0.3)
    for _ in range(6):
        acc = np.zeros_like(W); np.add.at(acc, E[:, 0], W[E[:, 1]]); np.add.at(acc, E[:, 1], W[E[:, 0]])
        Wn = 0.5 * W + 0.5 * acc / deg
        W[org] = Wn[org]
    W /= W.sum(1, keepdims=True)
    W[W < 0.01] = 0; W /= W.sum(1, keepdims=True)
    for vg in list(ob.vertex_groups): ob.vertex_groups.remove(vg)
    for n in names:
        vg = ob.vertex_groups.new(name=n); col = W[:, idx[n]]
        nz = np.nonzero(col)[0]
        for i in nz: vg.add([int(i)], float(col[i]), 'REPLACE')
    return int(mech.sum()), len(P)

def rig(mesh_name='Munch_LP'):
    ob = bpy.data.objects[mesh_name]
    col = ob.users_collection[0]
    old = bpy.data.objects.get('Munch_Rig')
    if old: bpy.data.objects.remove(old)
    arm = build_armature(col)
    nm, nv = weights(ob)
    for m in list(ob.modifiers):
        if m.type == 'ARMATURE': ob.modifiers.remove(m)
    md = ob.modifiers.new('Armature', 'ARMATURE'); md.object = arm
    ob.parent = arm
    return arm, nm, nv
