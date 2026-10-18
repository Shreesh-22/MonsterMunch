import json, os, datetime
R = os.path.expanduser('~/mnt/Monster_Munch_City/characters/items/')
meta = json.load(open(R + 'metadata/items.json'))['items']
st = {r['id']: r for r in json.load(open(R + 'metadata/validation_structural.json'))['items']}
S = json.load(open(R + 'metadata/validation_structural.json'))
tj = {r['id']: r for r in json.load(open(R + 'metadata/validation_threejs.json'))['items']}
TJ = json.load(open(R + 'metadata/validation_threejs.json'))
def cm(v): return f'{v * 100:.1f}'
def tier(t): return 'simple' if t <= 1000 else 'medium' if t <= 2000 else 'detailed'
L = ['# Monster Munch City — Item Asset Catalog', '',
     f'Generated {datetime.date.today().isoformat()} from the exported GLBs (`metadata/validation_structural.json`).', '',
     '| # | Item | Food? | GLB path | Triangles | Size | Dimensions W×D×H (cm) | Materials | Description |', '|---|---|---|---|---:|---:|---|---:|---|']
for k, m in enumerate(meta, 1):
    s = st[m['id']]; d = s['dims_m_xyz_yup']
    L.append(f"| {k} | {m['displayName']} (`{m['id']}`) | {'Food' if m['isFood'] else 'Non-food'} | `{s['path']}` | {s['triangles']:,} | {s['bytes'] / 1024:.1f} KB | {cm(d[0])} × {cm(d[2])} × {cm(d[1])} | {s['materials']} | {m['visualDescription']} |")
tf = sum(st[m['id']]['triangles'] for m in meta if m['isFood']); tn = S['total_triangles'] - tf
bf = sum(st[m['id']]['bytes'] for m in meta if m['isFood']); bn = S['total_bytes'] - bf
L += ['', '## Totals', '', f"- Items: **{len(meta)}** (18 food, 15 non-food) — all exported and validated.",
      f"- Triangles: **{S['total_triangles']:,}** (food {tf:,} · non-food {tn:,}); per item {min(s['triangles'] for s in st.values()):,}–{max(s['triangles'] for s in st.values()):,}.",
      f"- File size: **{S['total_bytes'] / 1024 / 1024:.2f} MB** (food {bf / 1024:.0f} KB · non-food {bn / 1024:.0f} KB).", '',
      '## Deceptive pairs', '', '| Food | Non-food twin | Manufactured clues |', '|---|---|---|']
PAIRS = [('apple', 'plastic_apple', 'perfect symmetry, mould seam, straight glossy stem'), ('cheeseburger', 'toy_cheeseburger', 'flat uniform layers, rigid cheese, moulded seams, glossy plastic'),
 ('vanilla_ice_cream', 'vanilla_ice_cream_candle', 'wick, glass dish instead of cone, waxy finish'), ('chocolate_bar', 'chocolate_soap', 'soap dish, uniform glossy bar, no wrapper'),
 ('strawberry_cupcake', 'cupcake_bath_bomb', 'chalky matte powder, pressed (not piped) top, moulded base'), ('watermelon_slice', 'watermelon_sponge', 'flat foam faces, scrubber layer, pores'),
 ('wrapped_candy', 'candy_eraser', 'matte rubber, pastel, flat moulded ends, band'), ('lemon', 'lemon_soap', 'smooth glossy skin, perfect symmetry, band/seam'),
 ('butter', 'butter_candle', 'wick, different print colour'), ('potato', 'gray_rock', 'grey colour, mineral speckles, hard flat base'),
 ('chocolate_chip_cookie', 'cookies_cream_candle', 'glass jar, gold rim, label band, wick'), ('strawberry', 'strawberry_slime', 'glossy translucent goo, plastic tub and lid'),
 ('carrot', 'pencil', 'hexagonal painted wood, graphite tip, metal ferrule, eraser')]
nm = {m['id']: m['displayName'] for m in meta}
for a, b, c in PAIRS: L.append(f'| {nm[a]} | {nm[b]} | {c} |')
L += ['', 'Comparison renders: `renders/comparisons/pair_*.png`.', '',
 '## Source & export', '',
 '- Blender source: `characters/items/blender/Monster_Munch_Items_Master.blend` — collections `FOOD` / `NON_FOOD`, one sub-collection `ITEM_<id>` per item, each with an empty root named `<id>` at its bottom-centre and child part meshes (modifiers live; Decimate used to meet budgets).',
 '- Build script: `scripts/items_build_r6.py` (procedural builders for all 33 items; earlier r3–r5 and `items_build_all.py` kept as history). Manual post-build tweak to the cookies & cream candle (modifier stack + decorative cookie tilt) is recorded in EXPORT_VALIDATION.md.',
 '- Export: Blender glTF 2.0 exporter, GLB, selection only (root + its parts), `export_apply=True` (modifiers applied), `+Y up`, normals on, no UVs/textures, materials exported, animations/cameras/lights/extras off. Root moved to the world origin for export.',
 '- Metadata: `metadata/items.json` (33 entries; descriptive fields only — no classifier, predictions or hard-coded decisions).', '',
 '## Conventions', '',
 '- Units metres, real-world scale. Authored Z-up in Blender; GLBs are glTF Y-up.',
 '- Origin at the bottom-centre of each item; items rest naturally on y = 0.',
 '- File name = item id = root node name (`exports/<category>/<id>.glb`).',
 '- Lightweight PBR only: base colour, roughness, metalness, occasional clearcoat; transparency only for glass, wrappers, slime and tub (alpha blend).',
 '- Colour variation via per-face material slots; no texture images.',
 '- Triangle tiers: simple ≤ 1,000 · medium ≤ 2,000 · detailed ≤ 4,000.', '',
 '## Known limitations', '',
 '- No UVs or textures: surface detail (seeds, chips, veins, pores) is geometry or material slots, so very close inspection shows faceted colour boundaries.',
 '- Decimation to meet budgets leaves some faceting on curved surfaces (most visible on the blue cheese veins and rock speckles).',
 '- Transparent materials (glass, slime, candy wrapper, slime tub) use alpha blending; sorting artefacts are possible in Three.js when several transparent items overlap.',
 '- Slime is a static sculpted shape (no simulation), as requested.',
 '- Smell/texture/softness in items.json are descriptive metadata only; the models do not encode them.',
 '- The gray rock is the lightest model (≈900 tris) and is smoother/more pebble-like than a jagged rock by design, to keep the potato look-alike.']
open(R + 'documentation/ITEM_ASSET_CATALOG.md', 'w').write('\n'.join(L) + '\n')
# ---------------- validation report
V = ['# Item Export Validation', '', f'Date: {datetime.date.today().isoformat()}', '',
 'Two independent checks were run on all 33 GLBs:', '',
 '1. **Structural (Python, `scripts/validate_glbs.py`)** — parses each GLB (header, JSON chunk, binary chunk), walks the node tree and reads every vertex to compute exact world bounds.',
 '2. **Runtime (Three.js r170 `GLTFLoader`, headless Chromium, `scripts/threejs_validation/`)** — loads every GLB the way the game does, counts meshes/materials/triangles, computes precise `Box3`, and renders a line-up (`renders/comparisons/threejs_gltfloader_lineup.png`).', '',
 f"**Result: {S['passed']}/{S['count']} pass structural checks; {sum(1 for r in TJ['items'] if r['ok'])}/33 load in Three.js; {len(TJ['consoleErrors'])} console errors; unlisted GLBs: {len(S['unlisted_glbs'])}.**", '',
 'Checks per file: exists · valid GLB · has geometry · has materials · no textures/images · no animations · no cameras · no lights · triangles within 200–4,000 · plausible real-world scale (2–30 cm) · rests on y=0 (±2 mm) · centred in X/Z (±4 mm) · Y-up · single root named after the id with identity transform · filename = id · entry in items.json.', '',
 '| Item | Exists | Bytes | Tris (py / three) | Meshes | Mats | Tex | Anim | Cam | Light | W×D×H cm | minY (mm) | Root | Pass |', '|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---|---:|---|---|']
for m in meta:
    s = st[m['id']]; t = tj[m['id']]; d = s['dims_m_xyz_yup']
    V.append(f"| `{m['id']}` | ✔ | {s['bytes']:,} | {s['triangles']:,} / {int(t['triangles']):,} | {s['meshes']} | {s['materials']} | {s['textures']} | {s['animations']} | {s['cameras']} | {s['lights']} | {cm(d[0])}×{cm(d[2])}×{cm(d[1])} | {t['minY'] * 1000:.1f} | `{s['root_nodes'][0]}` | {'✔' if s['pass'] and t['ok'] else '✘'} |")
V += ['', '## Issues found and fixed during validation', '',
 '- Ring-shaped lathe parts (candle rim, candle label, plastic-apple and toy-burger mould seams, lemon-soap band, chocolate-soap emboss ring, ice-cream cone rim) were generated with end caps, producing solid discs (the cookies & cream candle looked lidded). Fixed with an uncapped lathe mode and those items rebuilt.',
 '- The cookies & cream candle was re-tuned by hand after rebuild: bevel removed from the gold rim, subdivision removed from the glass jar (smooth shading kept), cookie crumbs left undecimated, wax/decorative cookie decimated, decorative cookie tilted flatter; glass alpha lowered from 0.28 to 0.14 (shared with the ice-cream candle dish). These changes live in the master .blend; the cookie tilt is also in `items_build_r6.py`.',
 '- First validator version used transformed accessor min/max corners, which over-estimated bounds for rotated parts (coconut top half, strawberry hull). Replaced with exact per-vertex bounds; Three.js precise `Box3` agrees (all items rest on y=0, centred).', '',
 '## Notes', '',
 '- Headless Chromium uses SwiftShader software rendering; the line-up render confirms loading and materials, not real-device frame rate.',
 '- Nothing in the game (Munch GLB/rig/animations/scale, city, maps, controller, training, classifier, Qualtrics) was modified; items are not yet wired into gameplay.']
open(R + 'documentation/EXPORT_VALIDATION.md', 'w').write('\n'.join(V) + '\n')
print('docs ok')
