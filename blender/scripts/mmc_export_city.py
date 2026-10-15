# mmc_export_city — full-city GLB + collision exporter (run ONLY in blender/Monster_Munch_City_export_work.blend)
# Never run in the approved master. Source objects are read, never modified; split copies live in EXPORT_City.
import bpy, bmesh, json, math, base64, os, re, time
import numpy as np
from mathutils.bvhtree import BVHTree

ROOT = '/Users/shreesh22/Documents/Monster_Munch_City'
OUT = ROOT + '/exports/full_city_v02'
CELL = 32.0                      # big meshes are cut into 32 m cells (culling granularity)
XS = (-32.0, 32.0); YS = (-32.0, 32.0)   # district boundaries (Blender x / y)
DISTRICTS = {('W', 'S'): 'maple_hill', ('C', 'S'): 'residential_south', ('E', 'S'): 'harbor',
             ('W', 'M'): 'wharf_food_street', ('C', 'M'): 'central_plaza', ('E', 'M'): 'lake_park',
             ('W', 'N'): 'learning_isle', ('C', 'N'): 'academy_labs', ('E', 'N'): 'observatory_heights'}
SRC_COLS = ['01_Terrain', '02_Roads', '03_Sidewalks', '04_Bridges', '05_Water', '06_Buildings',
            '07_Vegetation', '08_Street_Details', '09_Lighting', '12_Water_Animation']
EXCLUDE = {'Sea', 'Ocean_Surface'}          # the game draws its own animated ocean
FORCE_INCLUDE = {'Shore_Foam'}               # hidden in renders (EXR foam there) but needed in-game
SPLIT_EXTENT = 40.0
WATER_MATS = {'M_PondWater', 'M_WaterCanal', 'M_CanalFlow', 'M_Waterfall', 'M_WaterfallFlow', 'M_SplashFoam', 'M_FountainWater', 'M_Water'}


def district_of(x, y):
    c = 'W' if x < XS[0] else ('C' if x < XS[1] else 'E')
    r = 'S' if y < YS[0] else ('M' if y < YS[1] else 'N')
    return DISTRICTS[(c, r)]


def source_objects():
    seen = set(); out = []
    for cn in SRC_COLS:
        for o in bpy.data.collections[cn].all_objects:
            if o.name in seen or o.type != 'MESH' or o.name in EXCLUDE: continue
            if o.name.startswith('FX_') or o.name.startswith('Fountain_Jet_'): continue   # GPU effects replace these
            if o.hide_render and o.name not in FORCE_INCLUDE: continue                   # hidden templates
            if len(o.data.polygons) == 0: continue
            seen.add(o.name); out.append(o)
    return out


def world_bbox(o):
    ws = [o.matrix_world @ __import__('mathutils').Vector(v) for v in o.bound_box]
    return (min(w.x for w in ws), min(w.y for w in ws), min(w.z for w in ws)), (max(w.x for w in ws), max(w.y for w in ws), max(w.z for w in ws))


def needs_split(o):
    a, b = world_bbox(o)
    return max(b[0] - a[0], b[1] - a[1]) > SPLIT_EXTENT


def get_col():
    col = bpy.data.collections.get('EXPORT_City')
    if col is None:
        col = bpy.data.collections.new('EXPORT_City'); bpy.context.scene.collection.children.link(col)
    return col


def split_object(o, col):
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg), depsgraph=dg)
    me.transform(o.matrix_world)
    smooth = any(p.use_smooth for p in me.polygons)
    if smooth:  # freeze the original shading so cut edges show no normal seams
        cn = [tuple(n.vector) for n in me.corner_normals]
        me.normals_split_custom_set(cn)
    bm = bmesh.new(); bm.from_mesh(me)
    bm.faces.ensure_lookup_table()
    keys = {}
    for f in bm.faces:
        c = f.calc_center_median()
        keys.setdefault((math.floor(c.x / CELL), math.floor(c.y / CELL)), []).append(f.index)
    made = []
    for (i, j), idx in keys.items():
        b2 = bm.copy(); b2.faces.ensure_lookup_table()
        keep = set(idx)
        bmesh.ops.delete(b2, geom=[f for f in b2.faces if f.index not in keep], context='FACES')
        m2 = bpy.data.meshes.new(f'{o.name}__{i}_{j}')
        b2.to_mesh(m2); b2.free()
        for mat in me.materials: m2.materials.append(mat)
        ob = bpy.data.objects.new(f'{o.name}__{i}_{j}', m2)
        ob['mmc_district'] = district_of((i + 0.5) * CELL, (j + 0.5) * CELL)
        ob['mmc_source'] = o.name
        col.objects.link(ob); made.append(ob)
    bm.free(); bpy.data.meshes.remove(me)
    return made


def prepare():
    """(Re)builds EXPORT_City and returns {district: [objects]}."""
    col = get_col()
    for ob in list(col.objects):
        m = ob.data; bpy.data.objects.remove(ob)
        if m and m.users == 0: bpy.data.meshes.remove(m)
    plan = {d: [] for d in DISTRICTS.values()}
    splits = []
    for o in source_objects():
        if needs_split(o):
            for ob in split_object(o, col): plan[ob['mmc_district']].append(ob.name)
            splits.append(o.name)
        else:
            a, b = world_bbox(o)
            plan[district_of((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)].append(o.name)
    bpy.context.scene['mmc_export_plan'] = json.dumps(plan)
    return plan, splits


def tris(o):
    return sum(len(p.vertices) - 2 for p in o.data.polygons)


def export_districts(plan, draco=False):
    out = OUT + ('/draco' if draco else '')
    os.makedirs(out, exist_ok=True)
    stats = {}
    lc = bpy.context.view_layer.layer_collection.children.get('EXPORT_City')
    if lc: lc.exclude = False          # split copies must be selectable while exporting
    for d, names in plan.items():
        bpy.ops.object.select_all(action='DESELECT')
        objs = [bpy.data.objects[n] for n in names]
        restore = []
        for o in objs:
            if o.hide_get(): restore.append(o); o.hide_set(False)
            o.hide_select = False
            o.select_set(True)
        path = f'{out}/mmc_city_{d}.glb'
        extra = dict(export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=7,
                     export_draco_position_quantization=16, export_draco_normal_quantization=12) if draco else {}
        bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_yup=True,
                                  export_apply=True, export_animations=False, export_morph=False,
                                  export_texcoords=False, export_normals=True, export_cameras=False,
                                  export_lights=False, export_extras=False, **extra)
        for o in restore: o.hide_set(True)
        stats[d] = {'file': os.path.basename(path), 'bytes': os.path.getsize(path), 'objects': len(objs),
                    'triangles': sum(tris(o) for o in objs),
                    'meshes_unique': len({o.data.name for o in objs})}
    bpy.ops.object.select_all(action='DESELECT')
    if lc: lc.exclude = True           # keep the viewport free of the duplicated split copies
    return stats


def build_lod():
    """Low-preset vegetation: one decimated prototype per tree/bush mesh (originals untouched)."""
    col = get_col()
    protos = {}
    for o in bpy.data.collections['07_Vegetation'].all_objects:
        if o.hide_render or o.type != 'MESH': continue
        if not re.match(r'^(Veg_Tree_|Veg_Bush_|Plaza_Tree)', o.name): continue
        protos.setdefault(o.data.name, o)
    made = []
    for mname, o in protos.items():
        key = re.sub(r'_\d+$', '', o.name)
        ob = bpy.data.objects.new(f'LOD_{mname}', o.data)
        ob['mmc_lod_for_mesh'] = mname; ob['mmc_lod_prefix'] = key
        col.objects.link(ob)
        mod = ob.modifiers.new('Decimate', 'DECIMATE'); mod.ratio = 0.3; mod.use_collapse_triangulate = True
        made.append(ob)
    bpy.ops.object.select_all(action='DESELECT')
    for ob in made: ob.select_set(True)
    path = f'{OUT}/mmc_city_vegetation_lod_low.glb'
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_yup=True,
                              export_apply=True, export_animations=False, export_morph=False,
                              export_texcoords=False, export_normals=True, export_cameras=False,
                              export_lights=False, export_extras=True)
    dg = bpy.context.evaluated_depsgraph_get()
    info = {}
    for ob in made:
        ev = ob.evaluated_get(dg).data
        info[ob.name] = {'mesh': ob['mmc_lod_for_mesh'], 'prefix': ob['mmc_lod_prefix'], 'tris_full': tris(ob),
                         'tris_low': sum(len(p.vertices) - 2 for p in ev.polygons)}
    for ob in made: bpy.data.objects.remove(ob)
    return {'file': os.path.basename(path), 'bytes': os.path.getsize(path), 'prototypes': info}


# ---------------------------------------------------------------- collision
def _mesh_arrays(objs):
    dg = bpy.context.evaluated_depsgraph_get()
    V = []; F = []; off = 0; owner = []
    for k, o in enumerate(objs):
        ev = o.evaluated_get(dg); me = ev.to_mesh()
        me.calc_loop_triangles()
        n = len(me.vertices)
        co = np.empty(n * 3, np.float32); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
        M = np.array(o.matrix_world, np.float32)
        co = co @ M[:3, :3].T + M[:3, 3]
        lt = np.empty(len(me.loop_triangles) * 3, np.int32); me.loop_triangles.foreach_get('vertices', lt)
        V.append(co); F.append(lt.reshape(-1, 3) + off); owner += [k] * len(me.loop_triangles); off += n
        ev.to_mesh_clear()
    return np.concatenate(V), np.concatenate(F), np.array(owner)


def _edges(objs):
    dg = bpy.context.evaluated_depsgraph_get(); out = []
    for o in objs:
        ev = o.evaluated_get(dg); me = ev.to_mesh()
        n = len(me.vertices); co = np.empty(n * 3, np.float32); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
        M = np.array(o.matrix_world, np.float32); co = co @ M[:3, :3].T + M[:3, 3]
        e = np.empty(len(me.edges) * 2, np.int32); me.edges.foreach_get('vertices', e); e = e.reshape(-1, 2)
        out.append((co[e[:, 0]], co[e[:, 1]])); ev.to_mesh_clear()
    a = np.concatenate([x[0] for x in out]); b = np.concatenate([x[1] for x in out])
    L = np.linalg.norm(b - a, axis=1); n = np.maximum(1, np.ceil(L / 0.2).astype(np.int32)) + 1
    idx = np.repeat(np.arange(len(a)), n)
    t = np.concatenate([np.linspace(0, 1, k, dtype=np.float32) for k in n]) if len(n) < 200000 else None
    if t is None:
        starts = np.cumsum(n) - n; local = np.arange(n.sum()) - np.repeat(starts, n)
        t = (local / np.repeat(n - 1, n)).astype(np.float32)
    return a[idx] + (b[idx] - a[idx]) * t[:, None]


def build_collision(cell=0.5, margin=3.0):
    t0 = time.time()
    objs = source_objects()
    cat = {}
    for o in objs:
        cols = {c.name for c in o.users_collection}
        mats = {s.material.name for s in o.material_slots if s.material}
        if o.name.startswith(('Rock_Shore', 'Stack_')): continue
        if mats & WATER_MATS and not (mats - WATER_MATS - {'M_Lettuce', 'M_Blossom'}): cat[o.name] = 'water'
        elif o.name.endswith('_Walls') and cols & {'05_Water'}: cat[o.name] = 'obstacle'
        elif cols & {'01_Terrain', '02_Roads', '03_Sidewalks', '04_Bridges'}: cat[o.name] = 'ground'
        elif o.name == 'Shore_Foam' or o.name.startswith('Det_Flower'): continue
        elif re.match(r'^(Veg_Tree_|Veg_Bush_|Plaza_Tree)', o.name): cat[o.name] = 'tree'
        else: cat[o.name] = 'obstacle'
    ground = [o for o in objs if cat.get(o.name) in ('ground', 'water')]
    obst = [o for o in objs if cat.get(o.name) == 'obstacle']
    trees = [o for o in objs if cat.get(o.name) == 'tree']
    xs = []; ys = []
    for o in ground:
        a, b = world_bbox(o); xs += [a[0], b[0]]; ys += [a[1], b[1]]
    ox = math.floor(min(xs) - margin); oy = math.floor(min(ys) - margin)
    nx = int(math.ceil((max(xs) + margin - ox) / cell)); ny = int(math.ceil((max(ys) + margin - oy) / cell))
    # ground / water heights (top surface)
    V, F, own = _mesh_arrays(ground)
    is_water = np.array([cat[o.name] == 'water' for o in ground])[own]
    bvh = BVHTree.FromPolygons(V.tolist(), F.tolist(), all_triangles=True)
    H = np.full((ny, nx), -10.0, np.float32); W = np.zeros((ny, nx), np.uint8)
    from mathutils import Vector
    down = Vector((0, 0, -1))
    for j in range(ny):
        y = oy + (j + 0.5) * cell
        for i in range(nx):
            loc, nor, fi, d = bvh.ray_cast(Vector((ox + (i + 0.5) * cell, y, 60.0)), down, 200.0)
            if loc is None: continue
            H[j, i] = loc.z
            W[j, i] = 0 if is_water[fi] else 1
    W[H < -0.8] = 0
    C = np.where(W == 0, 1, 0).astype(np.uint8)   # cause codes (debug): 1 water/void 2 solid above 3 edge 4 tree 5 step
    t1 = time.time()
    # obstacles: upward ray from just above the ground (solid volumes) ...
    V2, F2, _ = _mesh_arrays(obst)
    bvh2 = BVHTree.FromPolygons(V2.tolist(), F2.tolist(), all_triangles=True)
    up = Vector((0, 0, 1)); blocked_up = 0
    for j in range(ny):
        y = oy + (j + 0.5) * cell
        for i in range(nx):
            if not W[j, i]: continue
            loc, _, _, _ = bvh2.ray_cast(Vector((ox + (i + 0.5) * cell, y, H[j, i] + 0.12)), up, 1.7)
            if loc is not None: W[j, i] = 0; blocked_up += 1; C[j, i] = 2
    # ... plus edge samples between ankle and head height (thin fences, poles, benches)
    P = _edges(obst)
    ci = np.floor((P[:, 0] - ox) / cell).astype(np.int64); cj = np.floor((P[:, 1] - oy) / cell).astype(np.int64)
    ok = (ci >= 0) & (cj >= 0) & (ci < nx) & (cj < ny)
    P = P[ok]; ci = ci[ok]; cj = cj[ok]
    rel = P[:, 2] - H[cj, ci]
    hit = (rel > 0.08) & (rel < 1.8)
    C[cj[hit], ci[hit]] = np.where(W[cj[hit], ci[hit]] == 1, 3, C[cj[hit], ci[hit]])
    W[cj[hit], ci[hit]] = 0
    # tree trunks / bushes as discs
    for o in trees:
        a, b = world_bbox(o)
        cx, cy = o.matrix_world.translation.x, o.matrix_world.translation.y
        r = 0.3 if 'Tree' in o.name else max(0.25, 0.3 * min(b[0] - a[0], b[1] - a[1]))
        for j in range(int((cy - r - oy) / cell) - 1, int((cy + r - oy) / cell) + 2):
            for i in range(int((cx - r - ox) / cell) - 1, int((cx + r - ox) / cell) + 2):
                if 0 <= i < nx and 0 <= j < ny and math.hypot(ox + (i + 0.5) * cell - cx, oy + (j + 0.5) * cell - cy) < r + 0.1:
                    if W[j, i]: C[j, i] = 4
                    W[j, i] = 0
    # steps taller than 0.45 m (bridge rails, cliff edges, plateau walls) block the higher cell
    Hp = np.pad(H, 1, mode='edge')
    nb = np.maximum.reduce([H - Hp[1:-1, :-2], H - Hp[1:-1, 2:], H - Hp[:-2, 1:-1], H - Hp[2:, 1:-1]])
    C[(nb > 0.45) & (W == 1)] = 5
    W[nb > 0.45] = 0
    np.save(f'{OUT}/_collision_cause.npy', C)
    hc = np.clip(np.round(H * 100), -32000, 32000).astype('<i2')
    data = {'origin': [ox, oy], 'cell': cell, 'nx': nx, 'ny': ny,
            'walkable_b64': base64.b64encode(W.tobytes()).decode(),
            'height_cm_int16_b64': base64.b64encode(hc.tobytes()).decode(),
            'spawn': [0.0, -14.0]}
    os.makedirs(OUT, exist_ok=True)
    with open(f'{OUT}/mmc_city_full_collision.json', 'w') as f: json.dump(data, f)
    si = int((0 - ox) / cell); sj = int((-14 - oy) / cell)
    return {'nx': nx, 'ny': ny, 'origin': [ox, oy], 'walkable_cells': int(W.sum()), 'blocked_by_ray': blocked_up,
            'spawn_walkable': int(W[sj, si]), 'secs': round(time.time() - t0, 1), 'ground_secs': round(t1 - t0, 1),
            'counts': {k: sum(1 for v in cat.values() if v == k) for k in ('ground', 'water', 'obstacle', 'tree')}}
