# Performance (full city, v0.2)

> **GPU limitation, read first.** Every number below was measured in **headless Chromium with SwiftShader software WebGL**, on a cloud VM with **no GPU**.
> - Draw calls, triangles, geometry counts, file sizes and memory are exact. They are the same on any machine, because they depend on the scene, not the GPU.
> - Frame rates and load times are **not** representative. SwiftShader renders this scene at about 1–3 frames per second.
> - **No real-hardware FPS has been measured for the full city.** The MacBook Air 60 FPS on High figure is from the user's own test of the *section* build. The full city must be re-checked on the MacBook and on a school laptop with the overlay (top-left HUD) before any target can be claimed.

## Presets (`src/core/Quality.ts`; unchanged values, new behaviour marked ★)
| | Low | Medium | High |
|---|---|---|---|
| Pixel ratio cap | 1.0 | 1.25 | 2.0 |
| MSAA | off | on | on |
| Shadows | off | 1024 px, follows player | 2048 px |
| Materials | Lambert | Lambert | Standard (PBR) |
| Tree sway | off | on (instanced) | on (instanced) |
| ★ Vegetation geometry | decimated LOD (30 %) | full | full |
| ★ Vegetation batching | merged per 24 m cell | instanced per 24 m cell | instanced per 24 m cell |
| Ocean waves | flat | vertex waves | vertex waves |
| Fountain droplets | 0 | 320 | 700 |
| Lamp light pools | off | on | on |
| Water sparkles | off | on | on |

## Optimisations in this milestone
- **Draco-compressed district GLBs:** 7.1 MB instead of 41.4 MB raw (−83 %).
- **Instancing:** repeated swaying vegetation becomes one `InstancedMesh` per prototype × material × 24 m cell. The sway shader was updated to use each instance's own origin.
- **Merging:** all other static meshes, unique or repeated (props, lamps, rocks, benches, buildings), are merged per material × 24 m cell. On Low, where nothing sways, vegetation is merged too.
- **Culling:** 24 m batching cells keep frustum culling tight. Large meshes were already cut into 32 m cells at export.
- **Low-preset vegetation LOD:** 13 decimated tree and bush prototypes (about 4.5k → 1.35k triangles per tree), swapped in at load time.
- **Shared resources:** one shared material per Blender material name (81 materials), and shared geometry for instanced prototypes.
- **Two-sided materials only where needed:** terrain cliff and grass only.
- **Effects stay single-batch:** one fountain draw call, one halo draw call, one pool draw call, and no real-time lights.

## Measured: old section build vs. full city (same spawn view, 960×600, 36 m wide)
| Build | Preset | Draw calls | Triangles drawn | GPU geometries | Shader programs |
|---|---|---|---|---|---|
| Section v01 (backup) | Low | 301 | 346,212 | 139 | – |
| Section v01 (backup) | Medium | 303 | 375,078 | 197 | – |
| Section v01 (backup) | High | 303 | 375,078 | 197 | – |
| **Full city** | **Low** | **299** | **598,789** | 296 | 9 |
| **Full city** | **Medium** | **353** | **645,617** | 488 | 19 |
| **Full city** | **High** | **353** | **645,617** | 488 | 20 |

**Why there are more triangles at the same spawn view.**
- The old export ended at Blender y = −24, so the southern half of the default view was empty sea.
- The full city fills that view with the residential streets, the Food Rd bridge and the south lagoon.
- The world drawn grew from about 0.18 M to 3.15 M triangles in total (17×). Draw calls at the default view stayed about the same (299–353 vs. 301–303), because of batching.

**Draw calls along the full 708 m walkthrough** (Medium, 800×450, 507 sampled frames): average 214, maximum 314. Triangles maximum 636k.

**Batching cell size** (Medium, spawn view, measured):

| Cell | Calls at default zoom (36 m) | Triangles | Calls at max zoom-out (90 m) | Triangles |
|---|---|---|---|---|
| 16 m | 358 | 613k | 1,328 | 1.92 M |
| **24 m (chosen)** | **353** | **646k** | **1,189** | **1.99 M** |
| 32 m | 345 | 898k | 1,002 | 2.19 M |
| 48 m | 306 | 1,150k | – | – |

**Zoom-out cost.** At the maximum zoom-out (E key, 90 m wide), the whole main island is on screen and the cost rises to about 850 calls (Low) or 1,190 calls (Medium). If a school laptop struggles there, the simplest fix is a lower zoom-out limit on Low. That was not changed, to keep the existing controls.

## Load benchmark: districts vs. one combined file
Measured on localhost, so it shows parse and decode cost, not network time. Medium preset, 3 runs each; the values are the city-loader time.

| Variant | Download size | Loader time (median) |
|---|---|---|
| **9 Draco districts (shipped)** | **7.14 MB** | **1.10 s** |
| 9 raw districts | 41.4 MB | 0.62 s |
| 1 combined Draco file | 5.11 MB | 0.86 s |
| 1 combined raw file | 32.3 MB | 0.45 s |

**Honest reading.**
- A single combined file *is* smaller (−28 %) and decodes about 0.25 s faster.
- That is because repeated tree and prop meshes are stored once in a combined file, but once per district in the district files.
- At 20 Mbit/s school Wi-Fi the download difference is about 0.8 s on the first visit. After that the browser cache serves both.
- Districts were kept for maintainability: re-export one area, smaller diffs, and future streaming if the city grows.
- The loader needs no code change to switch. Point the manifest's `districts` list at one file; the combined files are kept in `exports/full_city_v02/benchmark/`.
- Raw files parse faster, but cost 5–6× the bytes. That is about 17 s at 20 Mbit/s versus about 3 s for Draco, so Draco is the right default.

## Memory
- **JS heap after load:** about 95–125 MB.
- **GPU geometries:** 296 (Low) and 488 (Medium/High) at spawn. This rises only as new areas are first drawn (up to the 1,378 / 2,059 batches that exist).
- **Leak check:**
  - Four laps of movement plus day/night switching gave 488 → 531 geometries after lap 2, and 531 after lap 4 (stable).
  - Textures stayed at 3 and shader programs at 19.
  - The heap fell back after GC (95 → 69 → 80 MB). No growth trend.
- **Moving between districts allocates nothing.** All districts are resident; there is no streaming.

## What to measure next on real hardware
1. Load once on the MacBook Air (High) and on a school laptop (Low). Walk the route in the walkthrough video, and note the overlay's FPS at the Central Plaza, Wharf/Food Street (the heaviest district) and at full zoom-out.
2. **If Medium/High falls below 60 FPS on the Mac,** these are the ordered next steps:
   - Bake vegetation sway pivots into vertex attributes, so trees can be merged instead of instanced. That would remove about 100 calls.
   - Lower the shadow-map update rate.
   - Decimate the 0.5 m terrain grid on flat ground.
3. **If Low falls below 30 FPS on a school laptop,** use these steps:
   - Lower the Low zoom-out limit.
   - Use a 2nd LOD for buildings.
   - Use a 0.75 pixel ratio.
