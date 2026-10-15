# Blender → GLB export

**The current export is the full city** (milestone 3). See **FULL_CITY_EXPORT.md** for:
- the inventory;
- the district strategy and benchmarks;
- the exact re-export procedure.

**Masters and backups**
- **Master (never modified):** `Monster_Munch_City_Environment_v05.blend`.
- **Export workspace:** `blender/Monster_Munch_City_export_work.blend`. It contains:
  - collection `EXPORT_City`: cut copies of the large meshes, excluded from the view layer;
  - the text block `mmc_export_city`, also saved as `blender/scripts/mmc_export_city.py`;
  - the older `EXPORT_Section` collection (v01 crop), kept for reference.
- **Previous section export (v01):** backed up in `backups/pre_fullcity_20261011_2046/exports/`. It is no longer used by the game.

**Exporter settings:** GLB, selected objects, +Y up, modifiers applied, normals on. UVs, animations, morphs, cameras and lights are off. The game copies use Draco (level 7, 16-bit positions, 12-bit normals).
