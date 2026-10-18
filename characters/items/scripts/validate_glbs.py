"""Structural validation of every item GLB (pure Python, no deps). Usage: python3 validate_glbs.py <items_root> <out.json>"""
import json, struct, sys, os, math
root, out = sys.argv[1], sys.argv[2]
meta = json.load(open(os.path.join(root, 'metadata/items.json')))['items']
def read_glb(p):
    b = open(p, 'rb').read()
    magic, ver, length = struct.unpack_from('<III', b, 0)
    assert magic == 0x46546C67 and ver == 2 and length == len(b), 'bad GLB header'
    clen, ctype = struct.unpack_from('<II', b, 12); assert ctype == 0x4E4F534A
    j = json.loads(b[20:20 + clen]); return j, b, clen
def qmat(n):
    t = n.get('translation', [0, 0, 0]); s = n.get('scale', [1, 1, 1]); x, y, z, w = n.get('rotation', [0, 0, 0, 1])
    R = [[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]]
    M = [[R[i][k] * s[k] for k in range(3)] + [t[i]] for i in range(3)] + [[0, 0, 0, 1]]
    if 'matrix' in n: m = n['matrix']; M = [[m[c * 4 + r] for c in range(4)] for r in range(4)]
    return M
def mul(A, B): return [[sum(A[i][k] * B[k][j] for k in range(4)) for j in range(4)] for i in range(4)]
rows = []; tot_tris = 0; tot_bytes = 0
for it in meta:
    p = os.path.join(root, 'exports', it['category'], it['id'] + '.glb'); r = {'id': it['id'], 'path': os.path.relpath(p, root), 'checks': {}, 'issues': []}
    c = r['checks']; c['exists'] = os.path.exists(p)
    if not c['exists']: r['issues'].append('missing file'); rows.append(r); continue
    r['bytes'] = os.path.getsize(p); tot_bytes += r['bytes']
    try: j, b, clen = read_glb(p)
    except Exception as e: r['issues'].append('unreadable: %s' % e); rows.append(r); continue
    c['valid_glb'] = True
    meshes = j.get('meshes', []); mats = j.get('materials', [])
    r['meshes'] = len(meshes); r['materials'] = len(mats); r['nodes'] = len(j.get('nodes', []))
    r['textures'] = len(j.get('textures', [])); r['images'] = len(j.get('images', []))
    r['animations'] = len(j.get('animations', [])); r['cameras'] = len(j.get('cameras', []))
    r['lights'] = len(j.get('extensions', {}).get('KHR_lights_punctual', {}).get('lights', []))
    r['extensionsUsed'] = j.get('extensionsUsed', [])
    c['has_geometry'] = len(meshes) > 0; c['has_materials'] = len(mats) > 0
    c['no_animations'] = r['animations'] == 0; c['no_cameras'] = r['cameras'] == 0; c['no_lights'] = r['lights'] == 0
    c['no_textures'] = r['textures'] == 0 and r['images'] == 0
    # triangles + world bounds
    acc = j['accessors']; T = [0]; mn = [1e9] * 3; mx = [-1e9] * 3
    nodes = j['nodes']; scene = j['scenes'][j.get('scene', 0)]
    names = [nodes[i].get('name') for i in scene['nodes']]
    r['root_nodes'] = names
    def walk(ni, M):
        n = nodes[ni]; W = mul(M, qmat(n))
        if 'mesh' in n:
            for pr in meshes[n['mesh']]['primitives']:
                if pr.get('mode', 4) != 4: r['issues'].append('non-triangle primitive')
                T[0] += (acc[pr['indices']]['count'] if 'indices' in pr else acc[pr['attributes']['POSITION']]['count']) // 3
                a = acc[pr['attributes']['POSITION']]; bv = j['bufferViews'][a['bufferView']]
                off = 20 + clen + 8 + bv.get('byteOffset', 0) + a.get('byteOffset', 0); st = bv.get('byteStride', 12)
                for q in range(a['count']):
                    cx, cy, cz = struct.unpack_from('<fff', b, off + q * st)
                    v = [W[i][0] * cx + W[i][1] * cy + W[i][2] * cz + W[i][3] for i in range(3)]
                    for i in range(3):
                        if v[i] < mn[i]: mn[i] = v[i]
                        if v[i] > mx[i]: mx[i] = v[i]
        for ch in n.get('children', []): walk(ch, W)
    I = [[1 if i == k else 0 for k in range(4)] for i in range(4)]
    for ni in scene['nodes']: walk(ni, I)
    tris = T[0]; r['triangles'] = tris; tot_tris += tris
    dims = [mx[i] - mn[i] for i in range(3)]
    r['dims_m_xyz_yup'] = [round(d, 4) for d in dims]; r['bounds_min'] = [round(v, 4) for v in mn]; r['bounds_max'] = [round(v, 4) for v in mx]
    c['triangles_in_range'] = 200 <= tris <= 4000
    c['scale_plausible'] = 0.02 <= max(dims) <= 0.30
    c['origin_bottom'] = abs(mn[1]) < 0.002                      # rests on y=0 (glTF Y-up)
    c['origin_centered'] = abs((mn[0] + mx[0]) / 2) < 0.004 and abs((mn[2] + mx[2]) / 2) < 0.004
    c['y_up_orientation'] = mx[1] > 0 and mn[1] > -0.002
    c['root_named_by_id'] = names == [it['id']]
    root_n = nodes[scene['nodes'][0]]
    c['root_identity_transform'] = all(abs(v) < 1e-6 for v in root_n.get('translation', [0, 0, 0])) and root_n.get('rotation', [0, 0, 0, 1]) in ([0, 0, 0, 1],) and root_n.get('scale', [1, 1, 1]) == [1, 1, 1]
    c['metadata_entry'] = True
    c['filename_matches_id'] = os.path.basename(p) == it['id'] + '.glb'
    for k, v in c.items():
        if v is False: r['issues'].append('failed: ' + k)
    r['pass'] = not r['issues']; rows.append(r)
# GLBs on disk with no metadata entry
extra = []
for cat in ('food', 'non_food'):
    for f in os.listdir(os.path.join(root, 'exports', cat)):
        if f.endswith('.glb') and f[:-4] not in {m['id'] for m in meta}: extra.append(cat + '/' + f)
res = {'items': rows, 'total_triangles': tot_tris, 'total_bytes': tot_bytes, 'count': len(rows), 'passed': sum(1 for r in rows if r.get('pass')), 'unlisted_glbs': extra}
json.dump(res, open(out, 'w'), indent=1)
print(res['count'], res['passed'], tot_tris, tot_bytes, extra)
for r in rows:
    if not r.get('pass'): print(r['id'], r['issues'])
