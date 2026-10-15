# Performance

## Presets (`src/core/Quality.ts`)
| | low | medium | high |
|---|---|---|---|
| Pixel ratio cap | 1.0 | 1.25 | 2.0 |
| MSAA | off | on | on |
| Shadows | off | 1024 px, follows player | 2048 px |
| Materials | Lambert | Lambert | Standard (PBR) |
| Tree sway shader | off | on | on |
| Ocean waves | flat | 96×96 grid | 96×96 grid |

- **Other optimisations already in place:**
  - Static meshes have `matrixAutoUpdate` off.
  - Each material is shared per name.
  - Three.js frustum culling is left on.
  - No post-processing.
  - Two lights only (hemisphere + sun).
  - The shadow frustum stays tight around the player.
  - No particles yet.
- **Default preset:** low on devices reporting ≤ 4 GB RAM (`navigator.deviceMemory`), otherwise medium.

## Observed measurements
These were measured in **headless Chromium with SwiftShader software WebGL**, on a cloud VM with no GPU. They are not representative of a real laptop:
- **Low preset:** 319 draw calls, 342,244 triangles, 157 geometries, 0 textures.
- **Medium preset:** about 343 draw calls and 377k triangles, measured during the movement test.
- **Frame rate:** software rendering is about 2 frames per second; the overlay's "22 FPS" reading in this environment is not trustworthy. **No real-hardware FPS has been measured yet.**

## Biggest wins next (in order)
1. Merge static geometry by material: `BufferGeometryUtils.mergeGeometries` for buildings, roads and props. This should take about 340 draw calls down to fewer than 60.
2. Use `InstancedMesh` for trees, bushes, lamps and cars, which are shared meshes in the GLB already.
3. Decimate the tree templates (they are 2.5k–4.8k faces each) and the terrain, which has a 0.5 m grid on flat ground. The target is under 150k triangles.
4. Compress the GLB with meshopt (Blender has the library built in) or Draco.
5. Stream city sections as separate GLBs by district.
6. Test on a real Chromebook-class device with the overlay on.
