# Status and next steps (after the full-city milestone)

## Done and verified (headless Chromium, software WebGL; see PERFORMANCE.md for the GPU caveat)
- **Build:** `tsc --noEmit` and `npm run build` pass (TypeScript strict, Vite production build).
- **Full city:** all 9 districts load from Draco GLBs through one manifest. Screenshots of every district are in `renders/web_previews/fullcity/`. No district is missing compared with the Blender scene (inventory in FULL_CITY_EXPORT.md).
- **Seams:** none visible. At the 32 m cell boundaries the terrain, roads and sidewalks share exact edge vertices and frozen normals; the x = 32 boundary close-up was checked.
- **Roads and bridges:** all 6 road bridges and 3 footbridges are present and walkable at deck height. The full walk crossed 4 of them.
- **Materials:** 81 palette materials. `M_WallRed` (Townhouses B / Apartments B brick) was missing from the palette and has been added. Terrain cliffs are now two-sided; they were invisible from the camera side before.
- **Effects:**
  - Tree sway works on Medium/High (5 % of pixels change in 0.7 s with all other effects hidden). It is off on Low by design.
  - The fountain (20 jets plus droplets, one instance at the plaza), the pond, the 3 canals and the 3 waterfalls animate.
  - 165 streetlight bulbs glow (68 before), and day/night (N) works.
  - The automatic alarms run on the same three cars as before (Red_004 at 3 s, Blue_003 at 11 s, White_005 at 19 s, every 24 s, 5 s each), with at most 1 active. Halos and flashing were verified.
- **Movement, collision and camera:** the 708 m route across every district completed with no stuck events. The camera follows everywhere, with no resets and no section cut-offs.
- **Console:** zero errors and zero warnings in every run (Low, Medium, High).
- **Memory:** no growth across repeated laps (see PERFORMANCE.md).

## Fixed during this milestone
- **Missing cliffs.** Island cliffs were invisible because their faces point inwards. Terrain materials are now two-sided.
- **Car-alarm halos.** The new optimisation pass deleted them by treating them as empty nodes; it now only removes plain transform nodes.
- **Lamp light pools.** They were hard-coded to height 0.2 m; they now sit on the collision ground height, which is correct on the plateaus.

## Known issues and limits
- **No real-GPU frame rate measured yet** for the full city. This is the most important next check, on the MacBook and on a school laptop.
- **Effects not ported** (they were Blender particles or volumes): waterfall spray and mist, drifting petals and leaves. These are listed in the Blender inventory as not exported.
- **Max zoom-out (90 m)** shows the whole island at about 850–1,200 draw calls. This may be heavy on school laptops; consider a lower limit on Low.
- **The shore foam ribbons** are the Blender `Shore_Foam` mesh (hidden in Blender renders, where an EXR shader made the foam). In-game they read as surf lines at the cliff base.
- **Small unreachable slivers:** about 0.5 % of walkable area, behind fences and between townhouses.
- **Draco decoder:** loaded from `public/draco/` (same origin). Offline use is fine; no CDN is involved.

## Remaining work (not started, per the milestone rules)
- The UI integration, done by the separate Claude Design project. The integration points (`#loading`, `#hud`, `#quality`, `#help`, `#toast`) are unchanged.
- Munch modelling and the `MunchCharacter` swap-in.
- Supabase (schema only; nothing is connected).
- Gameplay items and the ML training UI, using the gameplay zones from the manifest.

## Munch character integrated (Rodin model)
- The final Rodin Munch is the playable character: `web3d/public/assets/characters/munch/munch_rodin_gameplay_animated.glb`. See MUNCH_CHARACTER_INTEGRATION.md.
- Movement selects Idle/Walk/Run automatically. Gameplay clips (Thinking, Eating, Happy, CoughPuke, Confused) and the four decision-outcome sequences are ready through `game.characterAnimations`, but nothing triggers them yet; the ML decision flow is not started.
- Developer preview: open with `?devAnim=1` and press the backquote key (`).
- Open: real-GPU frame-rate check with Munch, and whether to slow walking (4 m/s) to reduce foot sliding.
