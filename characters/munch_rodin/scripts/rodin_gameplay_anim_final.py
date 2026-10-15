# Munch (Rodin) — gameplay clips: CoughPuke, Confused, Eating (one-shot rewrite), Thinking (seamless loop), Happy (neutral ends).
# Builds on mmc_rodin_anim helpers (new_action / finish / _fcurves). 30 fps. Feet stay planted (ik_foot never keyed here).
# Axis conventions (after roll normalisation): rot X + = forward pitch / nod down; up-bones rot Z + = lean toward -X (character's right);
# down-bones rot Z + = swing toward +X; rot Y = twist/turn. shoulder.R raise = Z -, shoulder.L raise = Z +. pelvis loc Y = up.
import bpy, math
D = math.radians
H = {}
exec(bpy.data.texts['mmc_rodin_anim'].as_string(), H)
new_action, finish = H['new_action'], H['finish']

def keyposes(arm, name, keys, end, loop=False, interp=None, scale=None):
    """keys: list of (frame, {bone: (rx, ry, rz)}, pelvis_up). Every bone used anywhere is keyed at every key (missing -> rest)."""
    act = new_action(arm, name)
    bones = sorted({b for _, p, _ in keys for b in p})
    for f, p, up in keys:
        for b in bones:
            pb = arm.pose.bones[b]; x, y, z = p.get(b, (0, 0, 0))
            if scale and b in scale: sx, sy, sz = scale[b]; x, y, z = x * sx, y * sy, z * sz
            pb.rotation_euler = (D(x), D(y), D(z)); pb.keyframe_insert('rotation_euler', frame=f, group=b)
        pb = arm.pose.bones['pelvis']; pb.location = (0, min(up, 0.0) * 0.7, 0); pb.keyframe_insert('location', frame=f, group='pelvis')   # never above rest: keeps knees off full extension (stable IK)
    finish(act, 0, end, loop=loop)
    return act

def delayed(keys, bones, d):
    """mechanical delay: re-time the given bones' poses d frames later (used for the robotic arm)"""
    out = []
    for i, (f, p, up) in enumerate(keys):
        q = dict(p)
        prev = keys[i - 1][1] if i > 0 else keys[0][1]
        for b in bones:
            # at frame f the robotic bone still holds the previous key's pose; it reaches this key's pose d frames later
            q[b] = prev.get(b, (0, 0, 0)) if (i > 0 and f - keys[i - 1][0] > d) else p.get(b, (0, 0, 0))
        out.append((f, q, up))
    extra = [(f + d, {b: p.get(b, (0, 0, 0)) for b in bones}, None) for i, (f, p, up) in enumerate(keys) if i > 0 and f - keys[i - 1][0] > d]
    return out, extra

NEUTRAL = {}
ROBO = ('upperarm.L', 'forearm.L', 'hand.L')

# ------------------------------------------------------------------ CoughPuke (2.7 s, one-shot)
def cough_puke(arm):
    k = []
    def P(f, up=0.0, **b): k.append((f, {n.replace('_', '.'): v for n, v in b.items()}, up))
    # 0.00 neutral
    P(0)
    # 0.00-0.25 freeze after swallowing: head pulls back, torso stiffens, arms pause
    P(5, 0.006, head=(-7, 0, 0), neck=(-3, 0, 0), chest=(-3, 0, 0), spine=(-1, 0, 0),
      upperarm_R=(4, 0, -3), upperarm_L=(4, 0, 3), forearm_R=(8, 0, 0), forearm_L=(8, 0, 0))
    P(8, 0.006, head=(-8, 0, 0), neck=(-3, 0, 0), chest=(-3, 0, 0), spine=(-1, 0, 0),
      upperarm_R=(4, 0, -3), upperarm_L=(4, 0, 3), forearm_R=(8, 0, 0), forearm_L=(8, 0, 0))
    # 0.25-0.65 realises: head tilts, shoulders rise, small recoil back
    P(14, 0.012, head=(-10, 8, 14), neck=(-4, 0, 4), chest=(-6, 0, 2), spine=(-4, 0, 0),
      shoulder_R=(0, 0, -9), shoulder_L=(0, 0, 9), upperarm_R=(-6, 0, -8), upperarm_L=(-6, 0, 8), forearm_R=(14, 0, 0), forearm_L=(12, 0, 0))
    P(19, 0.012, head=(-9, 6, 16), neck=(-4, 0, 4), chest=(-6, 0, 2), spine=(-4, 0, 0),
      shoulder_R=(0, 0, -10), shoulder_L=(0, 0, 10), upperarm_R=(-6, 0, -8), upperarm_L=(-6, 0, 8), forearm_R=(14, 0, 0), forearm_L=(12, 0, 0))
    # 0.65-1.20 two coughs: torso contracts forward, organic paw comes up to the mouth, robotic arm follows late
    paw = dict(upperarm_R=(62, 0, 22), forearm_R=(88, 0, 10), hand_R=(-10, 0, 0))
    P(23, -0.005, head=(14, 0, 4), neck=(6, 0, 0), chest=(12, 0, 0), spine=(8, 0, 0), shoulder_R=(0, 0, -6), shoulder_L=(0, 0, 6),
      upperarm_L=(10, 0, 10), forearm_L=(20, 0, 0), **paw)
    P(26, 0.004, head=(2, 0, 2), neck=(1, 0, 0), chest=(3, 0, 0), spine=(2, 0, 0), shoulder_R=(0, 0, -3), shoulder_L=(0, 0, 3),
      upperarm_L=(14, 0, 12), forearm_L=(26, 0, 0), **paw)
    P(30, -0.006, head=(16, 0, -2), neck=(7, 0, 0), chest=(14, 0, 0), spine=(9, 0, 0), shoulder_R=(0, 0, -7), shoulder_L=(0, 0, 7),
      upperarm_L=(16, 0, 14), forearm_L=(32, 0, 0), **paw)
    P(34, 0.003, head=(3, 0, 0), neck=(1, 0, 0), chest=(4, 0, 0), spine=(3, 0, 0), shoulder_R=(0, 0, -3), shoulder_L=(0, 0, 3),
      upperarm_L=(14, 0, 12), forearm_L=(28, 0, 0), **paw)
    # 1.20-1.65 exaggerated cartoon gag: big forward lean, head dips, shoulders hunch, arms spread for balance
    P(40, -0.02, head=(22, 0, 0), neck=(10, 0, 0), chest=(16, 0, 0), spine=(12, 0, 0), pelvis=(4, 0, 0),
      shoulder_R=(0, 0, -11), shoulder_L=(0, 0, 11), upperarm_R=(14, 0, -32), forearm_R=(22, 0, 0), upperarm_L=(14, 0, 30), forearm_L=(24, 0, 0))
    P(47, -0.024, head=(26, 0, 3), neck=(11, 0, 0), chest=(18, 0, 0), spine=(13, 0, 0), pelvis=(5, 0, 0),
      shoulder_R=(0, 0, -12), shoulder_L=(0, 0, 12), upperarm_R=(16, 0, -36), forearm_R=(24, 0, 0), upperarm_L=(16, 0, 34), forearm_L=(26, 0, 0))
    P(50, -0.02, head=(18, 0, 0), neck=(8, 0, 0), chest=(14, 0, 0), spine=(11, 0, 0), pelvis=(4, 0, 0),
      shoulder_R=(0, 0, -10), shoulder_L=(0, 0, 10), upperarm_R=(12, 0, -30), forearm_R=(20, 0, 0), upperarm_L=(12, 0, 28), forearm_L=(22, 0, 0))
    # 1.65-2.10 final cough / spit: gentle forward head snap, torso follow-through
    P(55, 0.01, head=(-6, 0, 0), neck=(-2, 0, 0), chest=(2, 0, 0), spine=(3, 0, 0),
      shoulder_R=(0, 0, -6), shoulder_L=(0, 0, 6), upperarm_R=(6, 0, -20), forearm_R=(14, 0, 0), upperarm_L=(6, 0, 18), forearm_L=(16, 0, 0))
    P(58, -0.015, head=(24, 0, 0), neck=(9, 0, 0), chest=(14, 0, 0), spine=(10, 0, 0), pelvis=(3, 0, 0),
      shoulder_R=(0, 0, -8), shoulder_L=(0, 0, 8), upperarm_R=(-10, 0, -24), forearm_R=(18, 0, 0), upperarm_L=(-10, 0, 22), forearm_L=(20, 0, 0))
    P(63, -0.006, head=(10, 0, 0), neck=(4, 0, 0), chest=(8, 0, 0), spine=(6, 0, 0), pelvis=(1, 0, 0),
      shoulder_R=(0, 0, -4), shoulder_L=(0, 0, 4), upperarm_R=(-2, 0, -12), forearm_R=(12, 0, 0), upperarm_L=(-2, 0, 12), forearm_L=(14, 0, 0))
    # 2.10-2.70 head shake ("blech!"), straighten, relax to neutral
    P(66, 0.0, head=(4, 16, 0), neck=(2, 4, 0), chest=(4, 0, 0), spine=(3, 0, 0), upperarm_R=(0, 0, -6), forearm_R=(8, 0, 0), upperarm_L=(0, 0, 6), forearm_L=(8, 0, 0))
    P(69, 0.0, head=(3, -16, 0), neck=(2, -4, 0), chest=(3, 0, 0), spine=(2, 0, 0), upperarm_R=(0, 0, -5), forearm_R=(7, 0, 0), upperarm_L=(0, 0, 5), forearm_L=(7, 0, 0))
    P(72, 0.0, head=(2, 12, 0), neck=(1, 3, 0), chest=(2, 0, 0), spine=(1, 0, 0), upperarm_R=(0, 0, -4), forearm_R=(6, 0, 0), upperarm_L=(0, 0, 4), forearm_L=(6, 0, 0))
    P(75, 0.0, head=(1, -6, 0), neck=(0, -1, 0), chest=(1, 0, 0), upperarm_R=(0, 0, -2), forearm_R=(5, 0, 0), upperarm_L=(0, 0, 2), forearm_L=(5, 0, 0))
    P(81)
    T = (0.5, 0.8, 0.6)
    return keyposes(arm, 'CoughPuke', k, 81, scale={'head': (0.6, 0.9, 0.6), 'neck': T, 'chest': T, 'spine': T, 'pelvis': T})

# ------------------------------------------------------------------ Confused (2.7 s, one-shot)
def confused(arm):
    k = []
    def P(f, up=0.0, **b): k.append((f, {n.replace('_', '.'): v for n, v in b.items()}, up))
    P(0)
    # 0.00-0.40 reacts: head back, shoulders lift
    P(8, 0.008, head=(-9, 0, 0), neck=(-3, 0, 0), chest=(-3, 0, 0), shoulder_R=(0, 0, -8), shoulder_L=(0, 0, 8),
      upperarm_R=(-4, 0, -4), upperarm_L=(-4, 0, 4), forearm_R=(10, 0, 0), forearm_L=(10, 0, 0))
    P(12, 0.008, head=(-8, 0, 2), neck=(-3, 0, 0), chest=(-3, 0, 0), shoulder_R=(0, 0, -8), shoulder_L=(0, 0, 8),
      upperarm_R=(-4, 0, -4), upperarm_L=(-4, 0, 4), forearm_R=(10, 0, 0), forearm_L=(10, 0, 0))
    # 0.40-1.00 head tilts to one side (toward the organic side), torso leans, organic hand starts up
    tilt = dict(head=(2, -8, 18), neck=(1, -2, 6), chest=(0, -3, 5), spine=(0, 0, 3))
    P(22, 0.004, shoulder_R=(0, 0, -5), shoulder_L=(0, 0, 4), upperarm_R=(30, 0, -60), forearm_R=(60, 0, 0), upperarm_L=(0, 0, 4), forearm_L=(8, 0, 0), **tilt)
    P(30, 0.004, shoulder_R=(0, 0, -7), shoulder_L=(0, 0, 3), upperarm_R=(32, 0, -100), forearm_R=(100, 0, 0), hand_R=(10, 0, 0),
      upperarm_L=(0, 0, 3), forearm_L=(6, 0, 0), head=(2, -8, 20), neck=(1, -2, 6), chest=(0, -3, 5), spine=(0, 0, 3))
    # 1.00-1.60 scratches the side of the head (three small scratches), robotic arm hangs
    for i, f in enumerate((34, 38, 42, 46)):
        s = 1 if i % 2 == 0 else -1
        P(f, 0.004, shoulder_R=(0, 0, -7), shoulder_L=(0, 0, 3), upperarm_R=(32, 0, -102 - 3 * s), forearm_R=(104 + 6 * s, 0, 0), hand_R=(14 + 10 * s, 0, 0),
          upperarm_L=(0, 0, 3), forearm_L=(6, 0, 0), head=(3, -9, 20 + 2 * s), neck=(1, -2, 6), chest=(0, -3, 5), spine=(0, 0, 3))
    P(48, 0.004, shoulder_R=(0, 0, -6), shoulder_L=(0, 0, 3), upperarm_R=(30, 0, -98), forearm_R=(100, 0, 0), hand_R=(10, 0, 0),
      upperarm_L=(0, 0, 3), forearm_L=(6, 0, 0), head=(4, -8, 18), neck=(1, -2, 6), chest=(0, -3, 5), spine=(0, 0, 3))
    # 1.60-2.20 head lowers, shoulders slump, organic arm comes back down
    P(58, -0.008, head=(14, -4, 8), neck=(5, 0, 3), chest=(7, 0, 2), spine=(4, 0, 1), shoulder_R=(0, 0, 5), shoulder_L=(0, 0, -5),
      upperarm_R=(8, 0, -16), forearm_R=(20, 0, 0), upperarm_L=(2, 0, 2), forearm_L=(6, 0, 0))
    P(64, -0.01, head=(15, -2, 4), neck=(5, 0, 2), chest=(7, 0, 1), spine=(4, 0, 0), shoulder_R=(0, 0, 6), shoulder_L=(0, 0, -6),
      upperarm_R=(2, 0, -2), forearm_R=(8, 0, 0), upperarm_L=(1, 0, 1), forearm_L=(6, 0, 0))
    # 2.20-2.70 straightens, settles to neutral (Idle start pose)
    P(72, 0.002, head=(-2, 0, 0), neck=(-1, 0, 0), chest=(-1, 0, 0), spine=(0, 0, 0), upperarm_R=(0, 0, -2), forearm_R=(6, 0, 0), upperarm_L=(0, 0, 2), forearm_L=(6, 0, 0))
    P(81)
    T = (0.8, 0.8, 0.45)
    return keyposes(arm, 'Confused', k, 81, scale={'head': (0.9, 0.9, 0.55), 'neck': T, 'chest': T, 'spine': T})

# ------------------------------------------------------------------ Eating (one-shot rewrite, 2.8 s)
def eating(arm):
    k = []
    def P(f, up=0.0, **b): k.append((f, {n.replace('_', '.'): v for n, v in b.items()}, up))
    P(0)
    # notice / focus: head turns + dips toward the robotic hand, where the game places the item
    P(10, 0.0, head=(10, 12, -4), neck=(3, 2, 0), chest=(2, 0, 0), upperarm_L=(10, 0, 6), forearm_L=(25, 0, 0))
    # bring the item up to the mouth (robotic arm: smooth, no stretching — pure joint rotation)
    P(20, 0.004, head=(4, 8, -2), neck=(2, 2, 0), chest=(2, 0, 0), upperarm_L=(40, 0, -12), forearm_L=(65, 0, -6), hand_L=(6, -12, 0))
    P(28, 0.006, head=(2, 4, 0), neck=(1, 1, 0), chest=(3, 0, 0), upperarm_L=(56, 0, -22), forearm_L=(86, 0, -10), hand_L=(10, -20, 0))
    # head leans in to meet it, quick 'bite' dip
    P(33, 0.0, head=(12, 6, 0), neck=(5, 1, 0), chest=(5, 0, 0), spine=(2, 0, 0), upperarm_L=(57, 0, -23), forearm_L=(88, 0, -10), hand_L=(10, -20, 0))
    P(36, 0.006, head=(-4, 2, 0), neck=(-1, 0, 0), chest=(1, 0, 0), upperarm_L=(52, 0, -20), forearm_L=(80, 0, -9), hand_L=(8, -18, 0))
    # chew: small head/shoulder bobs while the robotic arm lowers back to rest
    chew = [(40, 5), (43, -1), (46, 5), (49, -1), (52, 4), (55, -1), (58, 3)]
    for i, (f, h) in enumerate(chew):
        t = min(1.0, (f - 40) / 18.0); s = 1 if i % 2 == 0 else -1
        P(f, 0.003 * (1 if h > 0 else 0), head=(h, 2 * s, 1.5 * s), neck=(h * 0.3, 0, 0), chest=(1, 0, 0),
          shoulder_R=(0, 0, -2 * (1 if h > 0 else 0)), shoulder_L=(0, 0, 2 * (1 if h > 0 else 0)),
          upperarm_L=(52 * (1 - t) + 2 * t, 0, -20 * (1 - t)), forearm_L=(80 * (1 - t) + 8 * t, 0, -9 * (1 - t)), hand_L=(8 * (1 - t), -18 * (1 - t), 0),
          upperarm_R=(0, 0, -2), forearm_R=(10, 0, 0))
    # swallow: chin down, chest compresses, then head lifts with a little satisfied rise
    P(63, -0.008, head=(10, 0, 0), neck=(6, 0, 0), chest=(5, 0, 0), spine=(2, 0, 0), upperarm_L=(2, 0, 0), forearm_L=(8, 0, 0), upperarm_R=(0, 0, -2), forearm_R=(10, 0, 0))
    P(69, 0.01, head=(-6, 0, 0), neck=(-3, 0, 0), chest=(-3, 0, 0), spine=(-1, 0, 0), upperarm_L=(1, 0, 1), forearm_L=(7, 0, 0), upperarm_R=(0, 0, -2), forearm_R=(8, 0, 0))
    P(76, 0.002, head=(-1, 0, 0), upperarm_L=(0, 0, 1), forearm_L=(5, 0, 0), upperarm_R=(0, 0, -1), forearm_R=(5, 0, 0))
    P(84)
    return keyposes(arm, 'Eating', k, 84)

# ------------------------------------------------------------------ Thinking (seamless 2 s loop, held 'hmm' pose)
def thinking(arm):
    act = new_action(arm, 'Thinking'); N = 60; R = H['R']; L = H['L']; cyc = H['cyc']
    for f in range(0, N + 1, 3):
        nod = 2.5 * cyc(0, f, 30)
        R(arm, 'head', f, 6 + nod, -12 + 2 * cyc(0, f, N), 16 + 1.5 * cyc(0, f, N, 0.25))
        R(arm, 'neck', f, 2, 0, 4)
        R(arm, 'spine', f, 4, 6 + 1.0 * cyc(0, f, N), -3); R(arm, 'chest', f, 3 + 0.6 * cyc(0, f, N, 0.5), 4, 0)
        R(arm, 'upperarm.R', f, 70, 0, -18); R(arm, 'forearm.R', f, 75 + 3 * cyc(0, f, 20), 0, 12); R(arm, 'hand.R', f, -15, 0, 0)
        R(arm, 'upperarm.L', f, -6, 0, 6); R(arm, 'forearm.L', f, 30, 0, 0); R(arm, 'hand.L', f, 8 * cyc(0, f, 15), 0, 0)
        L(arm, 'pelvis', f, 0, -0.006 + 0.003 * cyc(0, f, N), 0)
    finish(act, 0, N, loop=True)

# ------------------------------------------------------------------ Happy: same celebration, but starts/ends neutral so it can play once
def happy(arm):
    act = new_action(arm, 'Happy'); N = 48; R = H['R']; L = H['L']; cyc = H['cyc']
    for f in range(0, N + 1, 2):
        e = min(1.0, f / 6.0, (N - f) / 6.0)                  # ease arms in/out
        hp = abs(cyc(0, f - 4, 40 / 2)) if 4 <= f <= 44 else 0.0
        L(arm, 'pelvis', f, 0, 0.07 * hp, 0)
        L(arm, 'ik_foot.R', f, 0, 0, 0.07 * hp); L(arm, 'ik_foot.L', f, 0, 0, 0.07 * hp)
        w = cyc(0, f, N / 4) * e
        R(arm, 'upperarm.R', f, 10 * e, 0, (-95 - 15 * w / max(e, 1e-3) * e) * e)
        R(arm, 'upperarm.L', f, 10 * e, 0, (95 + 15 * w / max(e, 1e-3) * e) * e)
        R(arm, 'forearm.R', f, (20 + 25 * w) * e, 0, 0); R(arm, 'forearm.L', f, (20 - 25 * w) * e, 0, 0)
        R(arm, 'hand.R', f, 0, 20 * w, 0); R(arm, 'hand.L', f, 0, -20 * w, 0)
        R(arm, 'spine', f, -4 * hp, 0, 5 * cyc(0, f, N) * e)
        R(arm, 'chest', f, -4 * hp, 6 * cyc(0, f, N) * e, 0)
        R(arm, 'head', f, -8 * hp, 10 * cyc(0, f, N, 0.1) * e, -8 * cyc(0, f, N) * e)
    finish(act, 0, N, loop=True)

def build_gameplay(arm):
    cough_puke(arm); confused(arm); eating(arm); thinking(arm); happy(arm)
    arm.animation_data.action = bpy.data.actions['Idle']
    return sorted(a.name for a in bpy.data.actions)
