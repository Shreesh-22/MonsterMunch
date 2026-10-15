# Blender → GLB export

- **Master (untouched):** `Monster_Munch_City_Environment_v05.blend`. A copy was saved before export as `blender_backups/Monster_Munch_City_Environment_v05_pre_export_backup.blend`.
- **Export workspace:** `blender/Monster_Munch_City_export_work.blend`. It has a collection `EXPORT_Section` holding cropped copies (EXP_*) of the terrain, roads, sidewalks, paths, markings, fences, beds and shore foam.
- **Section:** Blender x −24…64, y −24…36. It covers the central plaza and fountain, the ring road, the commercial district (Supermart, Corner Store, shops), the academy, the park pond with canal, waterfall and wooden bridge, and the parking lot.
- **Exporter settings:** GLB, selection only, +Y up, modifiers applied, no animations/morphs/cameras/lights, normals on, UVs off. The file is 9.4 MB. Instanced trees and props share meshes, so the file stays small.
- **Exports folder:**
  - `mmc_city_section_v01.glb`: the geometry.
  - `mmc_material_palette.json`: material name → colour/roughness/emissive.
  - `mmc_city_section_v01_collision.json`: a 176×120 grid at 0.5 m, with walkable bytes and heights in centimetres as int16, base64. The spawn point is Blender (0, −14).

## To re-export or extend
1. Open the export-work file, never the master.
2. Change the region bounds in the export script and crop the large meshes the same way.
3. Regenerate the collision grid from `mmc_city_layout` (FOOT rectangles, `sd_land`, `sd_canals`).

## Known gaps
- Shader-only effects are not exported: wind sway, water flow, ocean foam and the fountain pressure shape-key noise.
- The game recreates the tree sway and the ocean in its own shaders instead.
