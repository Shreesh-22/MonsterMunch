# Monster Munch City 3D: architecture (v0.2, full city)

**Stack:** Blender (assets) → glTF/GLB (Draco) → Three.js 0.170 + TypeScript + Vite. No game framework.

```
web3d/
  public/assets/city/       manifest, 9 district GLBs (Draco), Low-preset vegetation LOD, palette, collision grid
  public/draco/             Draco WASM decoder (from three/examples; no extra npm dependency)
  src/main.ts               bootstrap, loading screen, quality selector (UI integration points unchanged)
  src/core/Game.ts          renderer, orthographic iso camera, lights, loop, day/night, effect wiring
  src/core/Quality.ts       low / medium / high presets (saved in localStorage)
  src/core/Input.ts         keyboard → movement intent (WASD + arrows, Shift = run)
  src/core/PerfOverlay.ts   live FPS, draw calls, triangles, geometries, textures
  src/world/CityLoader.ts   manifest → parallel district loading, palette materials, LOD swap, tree sway,
                            optimizeCity() (instancing + merging in 24 m cells)
  src/world/Collision.ts    walkability + height grid, wall sliding, debug overlay (G)
  src/world/Ocean.ts        one-plane animated ocean shader (600 m, covers the whole archipelago)
  src/world/effects/        Fountain, WaterMaterials, LampGlow, CarAlarm (+ shared time uniform)
  src/player/…              CharacterView interface, capsule placeholder, PlayerController
  src/ml/…, src/telemetry/… unchanged
```

## Scene loading (full city)
1. **Manifest.** `Game.load()` fetches `assets/city/mmc_city_manifest.json`, which lists the districts, the palette, the collision grid, the LOD file and gameplay zones.
2. **Load in parallel.** `loadFullCity()` starts all nine district GLBs at once.
   - A single `DRACOLoader` decodes them in its worker pool.
   - The existing loading bar shows bytes received across all files. There is no separate loading screen, and nothing streams in during play.
   - On Low, the vegetation LOD file is loaded too.
3. **Materials.**
   - Every mesh gets one shared material per Blender material name. It is Lambert on Low/Medium and Standard on High, with metalness clamped because there is no environment map.
   - Water material names get the animated water shaders.
   - Tree and plant material names get the sway shader on Medium/High.
   - Terrain materials (`M_Cliff*`, `M_Grass*`) are two-sided, because parts of the cliff shell face inwards; Blender draws both sides.
4. **LOD (Low only).** Tree and bush geometry is replaced by the decimated prototype with the same Blender mesh and material name. Matching uses glTF parser associations.
5. **Effects** are created and read the meshes they need:
   - Fountain at the plaza origin.
   - LampGlow finds the 165 bulb centres in all districts. Light pools are placed at the collision-grid ground height under each post, so they sit correctly on plateaus.
   - CarAlarmSystem attaches to all 12 vehicles. The automatic loop uses the red, blue and white car nearest the spawn, all in the Lake Park car park.
6. **`optimizeCity()`** then rebatches the static world without changing how it looks:
   - **Swaying vegetation (Medium/High)** becomes an `InstancedMesh` per prototype × material × 24 m cell: 1,508 instances in 929 batches. The sway shader reads `instanceMatrix`, so each tree keeps its own phase.
   - **Everything else static** is merged per material × 24 m cell × shadow flag (1,104 meshes into 361 on Medium). That covers unique meshes and repeated props such as lamps, benches, signs, rocks and stalls.
   - **On Low,** where nothing sways, the vegetation is merged too (2,660 meshes into 657 batches).
   - **Left alone:** water, whose shaders need their own material.
   - **Never touched:** cars and vans (they animate during alarms), the hidden fountain jets, and effect helpers such as the alarm halo points.
   - **Cell size.** 24 m cells were chosen from measurements (PERFORMANCE.md), to balance draw calls against triangles drawn off-screen.
7. **Collision** loads, the parked cars are blocked, and the player spawns at Blender (0, −14), the same spot as before.

**Camera.**
- The camera is the same orthographic iso camera, with the same exponential follow, everywhere in the world. It never resets; there are no district triggers.
- The section cut-offs are gone, because the actual island edges and cliffs from Blender now bound the world.
- The 600 m ocean plane and the fog sit beyond any area the camera can reach at the maximum zoom (90 m).

**Global debug handle:** `window.__mmc` = { game, player, grid, alarms, lamps, fountain, audioState, city, optimizeStats }.

## Key decisions (unchanged from v0.1 unless noted)
- **Coordinates:** Blender (x, y, z-up) → Three.js (x, z, −y). The exporter applies this, and the grid converts it.
- **Materials:** procedural Blender shaders do not export. A flat-colour palette per material name is used instead, plus small shader effects.
- **Collision:** a precomputed grid (see COLLISION.md).
- **Munch swap-in:** PlayerController drives any `CharacterView`; no change.
- **UI:** the HTML/CSS integration points (`#loading`, `#hud`, `#quality`, `#help`, `#toast`) are unchanged for the separate interface project.

## Player character (Munch)
- `src/player/MunchCharacter.ts` is the `CharacterView` the game uses. It loads `assets/characters/munch/munch_rodin_gameplay_animated.glb` once per Game and falls back to `PlaceholderCharacter` if loading fails.
- `src/player/MunchAnimator.ts` owns the AnimationMixer:
  - movement picks Idle, Walk or Run from the player's speed, with hysteresis;
  - gameplay clips play as an override layer;
  - sequences and the item-grab timing advance on animation time only, so they pause with the game.
- `src/player/HandAttachment.ts` holds items on the `hand.L` bone. `src/player/MunchDevPanel.ts` is the developer-only preview panel.
- `PlayerController` is unchanged and still owns position, heading, collision and camera follow.
