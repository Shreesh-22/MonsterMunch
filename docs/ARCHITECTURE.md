# Monster Munch City 3D: Architecture (v0.1 vertical slice)

**Stack:** Blender (assets) → glTF/GLB → Three.js 0.170 + TypeScript + Vite 5. No game framework.

```
web3d/
  public/assets/            exported GLB, material palette, collision grid
  src/main.ts               bootstrap, loading screen, quality selector
  src/core/Game.ts          renderer, orthographic iso camera, lights, loop, resize
  src/core/Quality.ts       low / medium / high presets (saved in localStorage)
  src/core/Input.ts         keyboard → movement intent (WASD + arrows, Shift = run)
  src/core/PerfOverlay.ts   live FPS, draw calls, triangles, geometries, textures
  src/world/CityLoader.ts   GLB load, palette → shared Lambert/Standard materials, tree sway shader
  src/world/Collision.ts    walkability + height grid (from Blender), wall sliding, debug overlay (G)
  src/world/Ocean.ts        one-plane animated ocean shader
  src/player/Character.ts   CharacterView interface + PlaceholderCharacter (capsule)
  src/player/PlayerController.ts  camera-relative, delta-time movement over the grid
  src/ml/types.ts           Item, Label, Feature, TrainingExample, Prediction, Classifier
  src/ml/TrainingSession.ts transparent nearest-centroid classifier + train/evaluate/retrain loop
  src/telemetry/Telemetry.ts typed anonymous events; MemorySink mock (no network)
```

## Key decisions
- **Coordinates:** Blender (x, y, z-up) → Three.js (x, z, −y). The glTF exporter applies this, and Collision.ts converts the grid.
- **Camera:** OrthographicCamera along Blender ISO_Camera's direction (rotation 60°, 0, 45°). It shows 36 m across by default; Q/E zoom.
- **Materials:** Blender procedural shaders don't export. Each material name maps to a flat colour in `mmc_material_palette.json`, and the game creates one shared material per name.
- **Collision:** a precomputed 0.5 m grid (water, canals, buildings, fountain basin, tree trunks, lamps and props are blocked) with heights. The game uses no physics engine and does cheap O(1) lookups.
- **Swapping in Munch:** PlayerController drives any `CharacterView`. A `MunchCharacter` class will load `munch.glb`, create an `AnimationMixer`, and map the `CharacterClip` names (idle, walk, run, turn, eat, reject, think, growl, happy, confused, celebrate) to glTF clips. No gameplay code needs to change.
- **Machine learning:** the model is trained only from student-labelled examples. No pretrained model is shipped. `Classifier` is an interface, so a k-NN or a small perceptron can replace the centroid model.
