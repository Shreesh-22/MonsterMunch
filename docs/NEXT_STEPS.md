# Status and next steps

## Done and verified (headless Chromium, software WebGL)
- **Build:** `npm run build` passes, with TypeScript strict and a Vite production build.
- **Loading:** the GLB, palette and collision grid load with no runtime or page errors. Screenshots show the real 3D city section at the iso angle.
- **Movement:** tested with a fixed 1/30 s step.
  - Walking for 3 s covered about 11.7 m, which is 4 m/s.
  - Shift runs faster.
  - Movement is camera-relative, and rotation is smooth.
- **Collision:**
  - The player stopped 4.9 m from the fountain centre (the basin edge is 4.7 m).
  - The player was stopped at the Supermart wall.
  - Walking toward the pond slid along its edge.
  - Every end position was on a walkable cell.
- **Graphics presets:** switching between low, medium and high works and is remembered.
- **Performance overlay:** shows measured draw calls and triangles.

## Not verified yet
- Frame rate on real hardware.
- Interactive key-driven play in a normal browser. Key input was registered in headless tests, but software rendering ran at about 2 fps.

## Not built yet
- Munch: the interface is ready.
- Gameplay items and the ML user interface: the domain code is ready but no UI yet.
- Supabase: the schema and interface are ready but nothing is connected.
- The other city districts.
- Fountain, waterfall and petal effects.
- Draw-call merging.

## Suggested tasks for Codex, in order
1. Merge static meshes by material and instance trees and props (see PERFORMANCE.md), then measure on a school laptop.
2. Add a "FoodItem" world object: load a small GLB, place it at spawn points on walkable cells, and show a proximity prompt. Feed it into `TrainingSession`.
3. Build the training UI: label Food / Not Food, toggle features, train, predict, show accuracy before and after.
4. Write `MunchCharacter implements CharacterView` with an AnimationMixer and clip cross-fading.
5. Write `SupabaseSink` behind a feature flag, plus an Edge Function, after the privacy review.
6. Export the remaining districts as separate GLBs and stream them in.
7. Port the fountain jets (scrolling UV shader) and petals (one instanced points system).
