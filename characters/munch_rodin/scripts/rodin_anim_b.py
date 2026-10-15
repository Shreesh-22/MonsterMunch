# Munch (Rodin) — leg IK controls + seven animation clips (30 fps, in place).
# Axis conventions after roll normalisation:
#   FK bones: rot X + = swing/lean FORWARD, rot Z + = down-bones swing to +X / up-bones lean to -X, rot Y = twist.
#   pelvis location: local Y = up, local Z = backward(-Y global is +Z local? -> local Z = global -Y = forward), local X = +X.
#   ik_foot location: local Y = forward, local Z = up.
import bpy, math
from mathutils import Vector

FPS = 30
D = math.radians

def add_leg_ik(arm):
    bpy.context.view_layer.objects.active = arm
    for o in bpy.context.view_layer.objects: o.select_set(False)
    arm.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    eb = arm.data.edit_bones
    for s, x in (('R', -0.19), ('L', 0.19)):
        for n in ('ik_foot.' + s, 'pole_knee.' + s):
            if n in eb: eb.remove(eb[n])
        b = eb.new('ik_foot.' + s); b.head = (x, 0.0, 0.06); b.tail = (x, -0.17, 0.03); b.parent = eb['root']; b.use_deform = False
        b.align_roll(Vector((0, 0, 1)))
        p = eb.new('pole_knee.' + s); p.head = (x * 0.97, -0.45, 0.14); p.tail = (x * 0.97, -0.5, 0.14); p.parent = eb['root']; p.use_deform = False
        p.align_roll(Vector((0, 0, 1)))
    bpy.ops.object.mode_set(mode='OBJECT')
    pb = arm.pose.bones
    for s in ('R', 'L'):
        sh = pb['shin.' + s]
        for c in list(sh.constraints): sh.constraints.remove(c)
        ik = sh.constraints.new('IK'); ik.target = arm; ik.subtarget = 'ik_foot.' + s; ik.chain_count = 2
        ik.pole_target = arm; ik.pole_subtarget = 'pole_knee.' + s; ik.pole_angle = D(-90)
        ft = pb['foot.' + s]
        for c in list(ft.constraints): ft.constraints.remove(c)
        cr = ft.constraints.new('COPY_ROTATION'); cr.target = arm; cr.subtarget = 'ik_foot.' + s
        cr.target_space = 'WORLD'; cr.owner_space = 'WORLD'; cr.mix_mode = 'REPLACE'   # foot = controller orientation (same rest axes)

def pole_check(arm):
    """returns knee displacement at rest for several pole angles (pick the one ~0)."""
    pb = arm.pose.bones; res = {}
    for a in (-90, 0, 90, 180):
        for s in ('R', 'L'): pb['shin.' + s].constraints['IK'].pole_angle = D(a)
        bpy.context.view_layer.update()
        dg = bpy.context.evaluated_depsgraph_get(); ev = arm.evaluated_get(dg)
        d = sum((ev.pose.bones['thigh.' + s].tail - arm.data.bones['thigh.' + s].tail_local).length for s in ('R', 'L'))
        res[a] = round(d, 4)
    best = min(res, key=res.get)
    for s in ('R', 'L'): pb['shin.' + s].constraints['IK'].pole_angle = D(best)
    return res, best

# ------------------------------------------------------------------ keyframing helpers
CUR = {}
def new_action(arm, name):
    arm.animation_data_create()
    act = bpy.data.actions.get(name)
    if act: bpy.data.actions.remove(act)
    act = bpy.data.actions.new(name); act.use_fake_user = True
    arm.animation_data.action = act
    for b in arm.pose.bones:
        b.rotation_mode = 'XYZ'; b.rotation_euler = (0, 0, 0); b.location = (0, 0, 0); b.scale = (1, 1, 1)
    CUR['act'] = act
    return act

def R(arm, bone, f, x=0, y=0, z=0):
    b = arm.pose.bones[bone]; b.rotation_euler = (D(x), D(y), D(z)); b.keyframe_insert('rotation_euler', frame=f, group=bone)

def L(arm, bone, f, x=0, y=0, z=0):
    b = arm.pose.bones[bone]; b.location = (x, y, z); b.keyframe_insert('location', frame=f, group=bone)

def cyc(n, f, period, phase=0.0):
    return math.sin(2 * math.pi * (f / period + phase))

def finish(act, start, end, loop=True):
    act.frame_range = (start, end); act.use_frame_range = True; act.use_cyclic = loop
    for fc in _fcurves(act):
        for k in fc.keyframe_points: k.interpolation = 'BEZIER'; k.handle_left_type = k.handle_right_type = 'AUTO_CLAMPED'
        fc.update()

def _fcurves(act):
    try:
        return list(act.fcurves)
    except Exception:
        out = []
        for layer in act.layers:
            for strip in layer.strips:
                for cb in strip.channelbags: out += list(cb.fcurves)
        return out

# ------------------------------------------------------------------ clips
def idle(arm):
    act = new_action(arm, 'Idle'); N = 60
    for f in range(0, N + 1, 5):
        br = cyc(0, f, N)                       # one breath per 2 s
        sw = cyc(0, f, N, 0.25)
        L(arm, 'pelvis', f, 0, 0.006 * (br + 1) / 2, 0)
        R(arm, 'spine', f, 1.0 * br, 0, 1.5 * sw)
        R(arm, 'chest', f, 1.8 * br, 0, 0.8 * sw)
        R(arm, 'head', f, -1.5 * br, 4.0 * cyc(0, f, N, 0.1), -1.2 * sw)
        R(arm, 'upperarm.R', f, 2 * br, 0, -2 - 1 * br)
        R(arm, 'upperarm.L', f, 2 * br, 0, 2 + 1 * br)
        R(arm, 'forearm.R', f, 6 + 2 * br); R(arm, 'forearm.L', f, 6 + 2 * br)
    finish(act, 0, N)

def locomotion(arm, name, N, stride, lift, bob, lean, arm_swing, fore, sway, twist, head_c):
    act = new_action(arm, name)
    step = max(1, N // 16)
    for f in list(range(0, N, step)) + [N]:
        ph = f / N
        for s, off in (('R', 0.0), ('L', 0.5)):
            p = (ph + off) % 1.0
            # contact half (0..0.5): foot slides back on the ground; swing half (0.5..1): lifts and moves forward
            if p < 0.5:
                y = stride * (0.5 - p * 2) ; z = 0.0; rot = 0
            else:
                q = (p - 0.5) * 2
                y = stride * (-0.5 + q); z = lift * math.sin(math.pi * q); rot = -18 * math.sin(math.pi * q) if q < 0.5 else 12 * math.sin(math.pi * q)
            L(arm, 'ik_foot.' + s, f, 0, y, z)
            R(arm, 'ik_foot.' + s, f, rot, 0, 0)
        b = -abs(cyc(0, f, N)) * bob + bob * 0.5                # two bobs per cycle (high at passing)
        L(arm, 'pelvis', f, 0, b, 0)
        R(arm, 'pelvis', f, 0, twist * cyc(0, f, N), 0)
        R(arm, 'spine', f, lean * 0.5, -twist * 0.6 * cyc(0, f, N), sway * cyc(0, f, N, 0.25))
        R(arm, 'chest', f, lean * 0.5, -twist * 0.5 * cyc(0, f, N), 0)
        R(arm, 'head', f, -lean * 0.8 + head_c * cyc(0, f, N / 2, 0.25), 0, -sway * 0.7 * cyc(0, f, N, 0.25))
        # arms swing opposite to the legs: right arm forward with the left leg
        R(arm, 'upperarm.R', f, arm_swing * cyc(0, f, N, 0.25), 0, -4)
        R(arm, 'upperarm.L', f, -arm_swing * cyc(0, f, N, 0.25), 0, 4)
        R(arm, 'forearm.R', f, fore + 0.4 * fore * max(0, cyc(0, f, N, 0.25)))
        R(arm, 'forearm.L', f, fore + 0.4 * fore * max(0, -cyc(0, f, N, 0.25)))
    finish(act, 0, N)

def walk(arm):
    locomotion(arm, 'Walk', 28, stride=0.16, lift=0.05, bob=0.022, lean=3, arm_swing=20, fore=12, sway=3, twist=5, head_c=1.5)

def run(arm):
    locomotion(arm, 'Run', 18, stride=0.26, lift=0.10, bob=0.045, lean=12, arm_swing=38, fore=45, sway=4, twist=8, head_c=2.5)

def jump(arm):
    act = new_action(arm, 'Jump')
    # (frame, pelvis_up, spine_pitch, arm_pitch, fore, head, foot_up, foot_rot)
    keys = [(0, 0.0, 0, 0, 6, 0, 0.0, 0),
            (7, -0.045, 14, -35, 20, -8, 0.0, 0),        # anticipation crouch, arms back
            (11, -0.05, 18, -45, 25, -10, 0.0, 0),
            (14, 0.08, -6, 70, 10, 6, 0.04, 10),         # take-off: stretch, arms swing up
            (17, 0.28, -4, 95, 15, 4, 0.20, 25),          # airborne: legs tuck under
            (21, 0.36, 0, 100, 20, 0, 0.27, 20),          # apex
            (25, 0.26, 4, 70, 15, -2, 0.18, 10),
            (29, 0.04, 6, 30, 10, -4, 0.02, 0),           # touch-down
            (32, -0.05, 16, -10, 20, -10, 0.0, 0),        # landing absorb
            (37, -0.015, 6, 5, 10, -2, 0.0, 0),           # recovery
            (44, 0.0, 0, 0, 6, 0, 0.0, 0)]
    for f, up, sp, ap, fo, hd, fu, fr in keys:
        L(arm, 'pelvis', f, 0, up, 0)
        fz = max(0.0, up - 0.03) + 0.3 * fu                 # feet stay planted through the crouch, leave the ground after take-off, tuck slightly
        L(arm, 'ik_foot.R', f, 0, 0, fz); L(arm, 'ik_foot.L', f, 0, 0, fz)
        R(arm, 'ik_foot.R', f, fr); R(arm, 'ik_foot.L', f, fr)
        R(arm, 'spine', f, sp * 0.6); R(arm, 'chest', f, sp * 0.4)
        R(arm, 'head', f, hd)
        R(arm, 'upperarm.R', f, ap, 0, -6 - abs(ap) * 0.08); R(arm, 'upperarm.L', f, ap, 0, 6 + abs(ap) * 0.08)
        R(arm, 'forearm.R', f, fo); R(arm, 'forearm.L', f, fo)
    finish(act, 0, 44, loop=False)

def happy(arm):
    act = new_action(arm, 'Happy'); N = 40
    for f in range(0, N + 1, 2):
        h = abs(cyc(0, f, N / 2))                      # two little hops
        L(arm, 'pelvis', f, 0, 0.07 * h, 0)
        L(arm, 'ik_foot.R', f, 0, 0, 0.07 * h); L(arm, 'ik_foot.L', f, 0, 0, 0.07 * h)
        w = cyc(0, f, N / 4)
        R(arm, 'upperarm.R', f, 60, 0, -70 - 15 * w)    # both arms up, waving
        R(arm, 'upperarm.L', f, 60, 0, 70 + 15 * w)
        R(arm, 'forearm.R', f, 20 + 25 * w, 0, 0); R(arm, 'forearm.L', f, 20 - 25 * w, 0, 0)
        R(arm, 'hand.R', f, 0, 20 * w, 0); R(arm, 'hand.L', f, 0, -20 * w, 0)
        R(arm, 'spine', f, -4 * h, 0, 5 * cyc(0, f, N, 0.0))
        R(arm, 'chest', f, -4 * h, 6 * cyc(0, f, N), 0)
        R(arm, 'head', f, -8 * h, 10 * cyc(0, f, N, 0.1), -8 * cyc(0, f, N))
    finish(act, 0, N)

def thinking(arm):
    act = new_action(arm, 'Thinking'); N = 90
    # settle into a curious pose (organic paw to chin, head tilt), hold with small 'hmm' nods, return
    pose = lambda t: dict(tilt=14 * t, look=10 * t, paw=t)
    for f in range(0, N + 1, 3):
        t = min(1.0, f / 18) if f < 72 else max(0.0, 1 - (f - 72) / 18)
        nod = 2.5 * cyc(0, f, 30) * (1 if 18 < f < 72 else 0)
        R(arm, 'head', f, 6 * t + nod, -12 * t, 16 * t)               # head tilts toward the robotic side, looks up
        R(arm, 'neck', f, 2 * t, 0, 4 * t)
        R(arm, 'spine', f, 4 * t, 6 * t, -3 * t); R(arm, 'chest', f, 3 * t, 4 * t, 0)
        R(arm, 'upperarm.R', f, 70 * t, 0, -18 * t)                    # organic arm: paw up to the chin
        R(arm, 'forearm.R', f, 75 * t, 0, 12 * t)
        R(arm, 'hand.R', f, -15 * t, 0, 0)
        R(arm, 'upperarm.L', f, -6 * t, 0, 6 * t)                      # robotic arm rests, slight tap of the fingers
        R(arm, 'forearm.L', f, 30 * t, 0, 0)
        R(arm, 'hand.L', f, 8 * t * cyc(0, f, 15), 0, 0)
        L(arm, 'pelvis', f, 0, -0.006 * t, 0)
    finish(act, 0, N)

def eating(arm):
    act = new_action(arm, 'Eating'); N = 72
    # robotic hand brings food to the (fixed, sculpted-open) mouth twice: reach -> bring up -> 'chomp' with head/body
    for f in range(0, N + 1, 2):
        u = (f % 36) / 36.0
        up = math.sin(math.pi * min(1.0, u / 0.45)) if u < 0.45 else 0.0
        up = min(1.0, u / 0.3) if u < 0.3 else (1.0 if u < 0.6 else max(0.0, 1 - (u - 0.6) / 0.3))
        chomp = math.sin(math.pi * max(0.0, min(1.0, (u - 0.32) / 0.28))) if 0.32 < u < 0.6 else 0.0
        chew = 3.5 * math.sin(2 * math.pi * u * 6) * (1 if 0.35 < u < 0.6 else 0)
        R(arm, 'upperarm.L', f, 55 * up, 0, -22 * up)                   # robotic arm lifts toward the mouth
        R(arm, 'forearm.L', f, 85 * up, 0, -10 * up)
        R(arm, 'hand.L', f, 10 * up, -20 * up, 0)
        R(arm, 'head', f, 10 * chomp + chew, -6 * up, 0)                 # head dips onto the food + chewing bobs
        R(arm, 'neck', f, 4 * chomp, 0, 0)
        R(arm, 'chest', f, 3 * chomp, 0, 0); R(arm, 'spine', f, 2 * chomp, 0, 2 * cyc(0, f, N))
        R(arm, 'upperarm.R', f, 8 * chomp, 0, -6 * chomp)              # organic paw pats the belly happily
        R(arm, 'forearm.R', f, 25 + 15 * chomp)
        L(arm, 'pelvis', f, 0, 0.012 * chomp, 0)
    finish(act, 0, N)

def build_all(arm):
    for fn in (idle, walk, run, jump, happy, thinking, eating): fn(arm)
    arm.animation_data.action = bpy.data.actions['Idle']
    return [a.name for a in bpy.data.actions]
