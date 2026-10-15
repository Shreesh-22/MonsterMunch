# Player-centered local minimap

The existing circular frame, colors, border, sizes, top-left placement and surrounding HUD are preserved. The map now shows **32 world units across its diameter**, instead of squeezing the entire 296-unit map into the circle. Nearby streets, intersections, paths, buildings, water and bridges retain their city-derived locations.

The player indicator remains exactly at SVG (50,50), the center, and only its arrow rotates. One cached, geometry-derived illustrated WebP image scrolls underneath it at a fixed 296/32 = 9.25 scale. The map stays north-up: Blender +Y / Three.js −Z points upward. The controller's real heading rotates the upward arrow by `180 − heading × 180/π`; heading zero faces +Z (south), π/2 east, π north, and −π/2 west.

## Following and map edges

`Minimap.ts` reads the existing `Game.playerPose` each visible animation frame. World coordinates directly determine translation; there is no camera-follow delay, extra interpolation, pixel rounding or CSS transition. The player's movement/controller already supplies continuous positions and smoothed heading. Using those values directly keeps the map accurate during walking and running.

The original image has center (2.5,4.5), span 296 and true city bounds x [−93,98], z [−99,108]. It is enlarged to 925% of the minimap's inner diameter, positioned at 50%/50%, then translated by:

- X percentage: `−50 + (2.5 − playerX)/296 × 100`
- Y percentage: `−50 + (4.5 − playerZ)/296 × 100`

Moving east shifts the image left; moving north shifts it down. The circle always covers playerX ±16 and playerZ ±16, independent of district, camera zoom or screen size. There is no edge clamping or map-section switch. Padded ocean in the image covers every 32-unit local view at the playable world boundaries, including island edges. Bridges use the same continuous world mapping.

`worldToMap(x,z,centerX,centerZ)` returns `50+(x−centerX)/32×100`, `50+(z−centerZ)/32×100`. This is a local-coordinate helper; it no longer returns whole-city coordinates. The player maps to (50,50) when the center arguments are its position.

## Original geometry projection (audit/fallback)

`web3d/scripts/build-minimap.mjs` reads the approved nine district GLBs, manifest and inventory from `exports/full_city_v02`, without writing source exports. Upward-facing terrain, asphalt, paths, water and bridge triangles are projected into a 0.5-unit grid and merged into vector spans. Canonical parent names preserve all nine bridges; all nine districts and the six-island layout come from the actual terrain.

Local zoom exposed a previous footprint error: decorative brass sign meshes near the city origin had been included in some distant buildings' convex hulls, creating long triangles across roads. Footprints now prefer each building's structural wall/roof meshes. Decoration-only inventory entries retain their own hulls as a fallback. This corrects the cached 38 footprints while preserving the palette, source coordinates and every terrain/path/road/water/bridge layer. No 3D city geometry was changed. Source hashes, coordinates and metadata remain in `public/assets/minimap/city-map.json` beside `city-map.svg`.

Regenerate the original blueprint/audit map with `node scripts/build-minimap.mjs` from web3d; use the illustrated-navigation export scripts for the runtime artwork. Generation is offline only; movement never regenerates the image or traverses city geometry.

## Future markers and lifecycle

`Application.setMapMarkers(readonly MapMarker[])` is the shared typed API for both map views: id, world x/z, label, and optional category, visibility, icon and tooltip. Marker positions are stored at the same fixed local scale and a shared overlay group scrolls with the environment. Icons retain constant screen size instead of enlarging with the cached map. No food locations or placeholder items are supplied; only the player and existing environment appear normally.

The image, marker group and player group mount once. Movement updates at most two transforms for scrolling and one for facing, only when values change. CSS `will-change: transform` lets the browser composite the cached image smoothly. There are no additional Three.js cameras, WebGL draw calls or per-frame geometry updates. The loop stops when hidden; `dispose()` cancels it and removes the element for future component teardown.

Existing visibility rules remain: active Exploration/Main Game only, hidden under Menu, Tutorial, Training, Results, Pause, Settings, full-city Map and dialogue. Default is 280px desktop / 196px small screens; the objective adjusts to the selected size.

## Validation

`npm --prefix web3d run build` passes TypeScript and production build. `web3d/tests/local-minimap.mjs` verifies:

- North/south/east/west movement and arrow headings; turning at a fixed position leaves the image unchanged.
- Exact centered arrow, constant 32-unit diameter, and image scrolling in every sampled district.
- Continuous paths through all nine source-derived bridge locations and boundaries without clamping.
- A large building using its structural bounds, real Shift-run input through the spawn-area intersection, and stationary-map stability.
- Future world-position markers using an isolated test-only marker, removed before screenshots.
- Refresh → Menu → explicit Continue → valid saved Main Game, with no change to menu/session/training behavior.
- Desktop, 1024×768 laptop and 390×844 mobile screenshots, no HUD overlap, overlay hiding, and hidden/disposed loop cancellation. A 10,000-update DOM benchmark also verifies image reuse, negligible transform-update CPU cost and unchanged 3D draw calls.

Run a production preview on 127.0.0.1:4173, then:

```sh
MMC_PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs node web3d/tests/local-minimap.mjs
```

The optional module path uses an externally installed Playwright; omit it when Playwright is locally available. Browser checks use isolated completed-session fixtures only; no fake progress ships. The real-controller run temporarily omits costly software WebGL drawing while sampling simulation/map animation, then restores rendering for screenshots. This isolates following behavior from headless GPU emulation. It does not alter application code or claim physical-device FPS measurements.

[Gameplay screenshot](screenshots/local-minimap/gameplay-desktop.png), [laptop screenshot](screenshots/local-minimap/gameplay-school-laptop.png), [mobile screenshot](screenshots/local-minimap/gameplay-mobile.png) and [verification report](screenshots/local-minimap/report.json).

Backup: `backups/pre_local_minimap_20261011_185634/`. Protected source/assets are verified against its hashes; only the regenerated SVG and its metadata intentionally differ. Spatial audio, menus, training, movement, collisions, Blender files, GLBs and character assets remain unchanged. Renderer counts remain unchanged at the same viewport, quality and scene time; this map adds zero 3D draw calls. Real GPU FPS and subjective smoothness should additionally be checked on the target school laptop.

Historical local-map milestone report: 10,000 transform updates averaged approximately 0.0021ms each; the cached image was reused and draw calls did not change. The deterministic scene still reports 353 calls, 645,617 triangles and 488 geometries. All 131 unrelated protected source/assets match the backup; the two cached map files intentionally contain the footprint correction and metadata.

## Display size settings

Gameplay Settings now offers Small (200px desktop / 140px small screens), Default (280px / 196px), and Large (320px / 224px). Size is staged until Apply Changes and persists in `mmc.preferences`. Legacy Medium/Large values migrate to Default once; new saves use `small | default | large` with `minimapSizeVersion: 2`. Reset selects Default; Cancel discards pending changes. World coverage stays 32 units. See [character visibility and minimap size](CHARACTER_VISIBILITY.md) for responsive sizing, validation and screenshots.

## Accurate illustrated artwork and full-city map

The runtime artwork is now a directly overhead rendering of the actual playable city, with deterministic illustrated styling. The 296-unit image bounds, 32-unit local coverage, heading convention, and size settings remain unchanged. M or the attached badge opens the interactive full-city map; movement pauses until it closes. See [illustrated navigation](ILLUSTRATED_NAVIGATION.md) for the high-resolution reference, calibration, marker API and validation.

The v2 full-screen map uses a separate transparent asset; this circular minimap keeps the original water artwork. See [floating navigation v2](FLOATING_NAVIGATION_V2.md) for current sizes and validation.

Current labels, exact dimensions and preference migration: [minimap size settings](MINIMAP_SIZE_SETTINGS.md).
