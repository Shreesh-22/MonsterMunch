# Full-city export (milestone 3)

The whole approved Blender v5 city now runs in the browser game: all nine districts, the main island, the five satellite islands, every bridge, building, road, park, tree, lamp, parked vehicle and water feature.

**Masters**
- The approved master `Monster_Munch_City_Environment_v05.blend` was **not opened or modified**.
- All work was done in the export copy `blender/Monster_Munch_City_export_work.blend`.
- The source collections in that copy were only read. The script writes its cut copies into a separate collection, `EXPORT_City`, which is excluded from the view layer.

**Backups made before any change** are in `backups/pre_fullcity_20261011_2046/`:
- the previous section exports (`mmc_city_section_v01.*`, palette, collision);
- `web3d/src`, `web3d/index.html` and `web3d/public`.

## 1. Audit: what the Blender scene contains vs. what is exported

Measured in the export copy with `bpy`. Triangle counts are evaluated mesh triangles.

| Collection | Objects | Exported | Not exported (why) |
|---|---|---|---|
| 01_Terrain | 73 (island terrain 189k tris, 63 shore rocks, 8 sea stacks) | 72 | 1 hidden template (`Rock_Single`) |
| 02_Roads | 5 (asphalt 125k, kerbs, dashes, crosswalks, lot lines) | 5 | – |
| 03_Sidewalks | 5 (walks, walls, park paths, plaza paving) | 5 | – |
| 04_Bridges | 9 (6 road bridges, 3 footbridges) | 9 | – |
| 05_Water | 20 (3 ponds, 3 canals, 3 waterfalls, splash pools, lilies, walls, shore foam, sea) | 19 | `Sea`: the game draws its own animated ocean |
| 06_Buildings | 38 | 38 | – |
| 07_Vegetation | 551 (531 placed trees and bushes, 5 flower clusters, plaza and garden beds, 13 hidden templates) | 538 | 13 hidden templates |
| 08_Street_Details | 128 (benches, signs, bins, cafés, stalls, 9 cars, 3 vans, fountain, fences) | 95 | 32 hidden templates; `Statue_Pedestal_Anchor` is an empty marker (reserved pedestal) |
| 09_Lighting | 58 (47 streetlights, 8 plaza lamps, 3 lights) | 55 | Blender lights: the game uses its own lighting |
| 12_Water_Animation | 30 | 0 | Fountain jets and splash are replaced by the GPU fountain. **Waterfall spray particles and mist volumes have no equivalent yet (known gap).** |
| 16_Ambient_VFX | 5 (petal and leaf particles) | 0 | **No equivalent yet (known gap).** |
| 10/11/18 | cameras, controllers, gameplay-zone empties | 0 | Gameplay zones are copied into the manifest as data |

**The previous export covered only part of the city.**
- `mmc_city_section_v01.glb` was a crop of Blender x −24…64, y −24…36, about 175k triangles.
- That was roughly a quarter of the main island. It had no satellite islands, only one of nine bridges, and about a third of the buildings.
- The new export covers the full world: Blender x −93…98, y −108…99.
- The full list per district is in `exports/full_city_v02/mmc_city_inventory.json`.

## 2. Strategy: nine district GLBs (benchmarked against one combined file)

**District grid.** The world is cut on a fixed grid at Blender x = −32 / 32 and y = −32 / 32, which gives nine districts named after what they contain.
- Small objects go to the district that contains their bounding-box centre.
- The few huge objects are cut into 32 m cells: the terrain, road surface, kerbs, sidewalks, park paths, dashes, crosswalks, garden beds, yard fences and shore foam.
- Cells are cut **by whole faces** (no new vertices) after freezing the original smooth normals as custom normals. Neighbouring cells therefore share the same edge vertices and normals: exact in the raw export, under 1 mm apart after Draco. **There is no gap and no shading seam.**

**The nine districts**

| District | Contents | Objects | Triangles | Draco GLB | Raw GLB |
|---|---|---|---|---|---|
| maple_hill | Maple Hill island, Apartments A/B, Townhouses B, House K | 88 | 327k | 0.97 MB | 6.0 MB |
| residential_south | Houses G/I/J, Cottage H, South St and Maple Ln bridges | 117 | 370k | 0.67 MB | 4.1 MB |
| harbor | Harbor island, Community Center, Shopping Plaza, market | 137 | 424k | 0.71 MB | 3.8 MB |
| wharf_food_street | Wharf island, Food Street (Burger Diner, Pizza Shop, Fries Kiosk, Bakery, Café, Grocery, Ice Cream), Townhouses A, west canal, pond and waterfall, W Ave bridge, wharf footbridge | 163 | 490k | 1.30 MB | 6.9 MB |
| central_plaza | Plaza, fountain, 8 plaza lamps, Academy, Supermart, shops, Corner Store, Food Rd bridge | 157 | 469k | 1.28 MB | 8.6 MB |
| lake_park | Park pond, canal, waterfall, gazebo, greenhouse, park footbridge, parking lot (9 cars, 1 van) | 88 | 240k | 0.53 MB | 3.2 MB |
| learning_isle | Learning island, Library, Learning bridge | 65 | 185k | 0.53 MB | 2.9 MB |
| academy_labs | Research Lab, Greenhouse, Academy footbridge | 127 | 377k | 0.61 MB | 3.4 MB |
| observatory_heights | Observatory plateau, Observatory, Innovation Pavilion, Lab Annex, Research Annex 2, pond and waterfall | 99 | 264k | 0.53 MB | 2.6 MB |
| **Total** | | **1,041** | **3.15 M** | **7.1 MB** | **41.4 MB** |

Plus `mmc_city_vegetation_lod_low.glb` (0.33 MB): 13 decimated tree and bush prototypes used only by the Low preset.

**Why districts and not one file** (measured, see PERFORMANCE.md):
- The nine files download in parallel.
- Draco runs in several decoder workers at once.
- Each file stays small enough to re-export alone when one area changes.
- All nine still load before play starts, behind the one existing loading bar. There are **no loading screens between districts**, and the player never sees a district appear.
- At runtime the district split does not matter: culling and batching use 24 m cells (see ARCHITECTURE.md).

**Exporter settings**
- glTF 2.0 binary, selected objects, +Y up, modifiers applied.
- Normals on; UVs, animations, morphs, cameras and lights off.
- Draco level 7, with position quantisation 16 bit and normal quantisation 12 bit.
- 16-bit positions are under 1 mm error for a 32 m cell, far below a pixel.
- Uncompressed copies are kept in `exports/full_city_v02/` for reference.

## 3. Files

```
exports/full_city_v02/
  mmc_city_<district>.glb          uncompressed reference exports (9)
  draco/mmc_city_<district>.glb    Draco-compressed exports used by the game (9)
  mmc_city_vegetation_lod_low.glb  Low-preset tree/bush prototypes
  mmc_city_full_collision.json     379 × 411 walkability + height grid, 0.5 m cells
  mmc_city_inventory.json          per-collection and per-district inventory
  _collision_cause.npy             debug: why each cell is blocked (1 void/water, 2 solid, 3 wall/rail edge, 4 tree, 5 step)
web3d/public/assets/city/          what the game loads (Draco GLBs, LOD, collision, palette, manifest)
web3d/public/draco/                Draco WASM decoder (copied from three/examples, no new dependency)
blender/scripts/mmc_export_city.py the export + collision script (also stored as text block "mmc_export_city")
```

## 4. Re-exporting after a Blender change (without breaking the game)

1. Make and approve changes in the **master**. Save a new numbered copy (v06…), and copy it to `blender/Monster_Munch_City_export_work.blend`. Never export from the master.
2. Open the work copy. In the Python console run:
   ```python
   g = {}; exec(bpy.data.texts['mmc_export_city'].as_string(), g)
   plan, splits = g['prepare']()          # rebuilds EXPORT_City from the source collections
   g['export_districts'](plan)            # raw GLBs
   g['export_districts'](plan, draco=True)
   g['build_lod']()                       # only if tree/bush meshes changed
   g['build_collision']()                 # always, after any layout change
   ```
3. Copy `draco/*.glb`, `mmc_city_vegetation_lod_low.glb` and `mmc_city_full_collision.json` into `web3d/public/assets/city/`. Update the byte sizes and triangle counts in `mmc_city_manifest.json`; the loader only uses `bytes` for the progress bar.
4. Run `npm run build` and test.

**Rules that keep the game working**
- **Names are an API.**
  - `Prop_Car_*` / `Prop_Van_*`: car alarms; red, blue and white are picked nearest the spawn.
  - `Fountain_Jet_*`: hidden and replaced by the GPU fountain.
  - Material names drive the palette, water shaders (`M_PondWater`, `M_CanalFlow`, `M_WaterfallFlow`, `M_SplashFoam`, `M_FountainWater`), lamp glow (`M_LampGlow`), tree sway (`L_*`, `M_Trunk`, `M_Blossom`, `M_Flower`) and two-sided terrain (`M_Cliff*`, `M_Grass*`).
- **A new material** needs an entry in `mmc_material_palette.json` (flat colour, roughness, metalness, emissive). Otherwise the exporter's base colour is used, which is usually grey for procedural materials.
- **Repeated objects must share mesh data** (linked duplicates, Alt+D). That is what lets the game instance them.
- **New ground or bridge objects** belong in 01–04, and **new solid objects** in 06/08/09. The collision builder classifies by collection.
- **Keep the district grid unless there is a reason to change it.** If it changes, update `DISTRICTS` in the script and regenerate the manifest.
