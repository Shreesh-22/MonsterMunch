# Accurate illustrated navigation

The map is generated from the playable city, with no landmark warping or geographic repainting. Every island, road, bridge, building, tree and shoreline comes from the existing district GLBs. The Library and Greenhouse remain northwest of the fountain; Harbor remains a separate southeast island with its road bridge; Observatory retains its northeast position.

## Artifacts and generation

- [4096px overhead reference](navigation-map/city-overhead-reference-4096.png)
- [4096px styled master](navigation-map/city-illustrated-4096.png)
- [2048px production render](navigation-map/city-illustrated-2048.png)
- Runtime asset: `web3d/public/assets/minimap/city-illustrated.webp`
- [Source hashes and transform](navigation-map/source-provenance.json)
- [Landmarks extracted from the GLBs](navigation-map/landmarks.json)
- [Browser results](screenshots/illustrated-navigation/report.json)
- [Before/after and desktop/mobile screenshots](screenshots/illustrated-navigation/README.md)

`web3d/scripts/render-navigation-map.mjs` uses the existing loader and the actual loaded city, forces Medium quality (full vegetation geometry), and renders a separate cloned scene. The camera is vertically overhead at Three.js `(2.5, 400, 4.5)`, looks straight down `(0, -1, 0)`, and uses up `(0, 0, -1)`. It is orthographic with a 296×296 world-unit square. There is no perspective or isometric projection. The camera and geometry are identical in the reference and styled render.

The deterministic illustrated pass changes palette saturation, lighting, rooftop edge outlines, and gentle turquoise ocean shading. It uses the existing modeled trees, gardens, roofs, paths, rocks and waterfront details. Roof shapes and feature positions are never replaced or moved. Wind, particles, halos and animated spray are omitted from this static navigation illustration; structural fountain and water geometry remain present. This geometry-based styling avoids an external artwork pass or AI-generated replacement geography.

All additional scene clones, edge geometry, materials, lights and render passes exist only in the offline generation script. The original integration used one cached 2D image URL for both navigation views and adds no Three.js geometry or draw calls. The production image is rendered directly at 2048px with the same camera, then WebP encoded without resampling. It is approximately 342KiB, with a decoded RGBA size of 16MiB. The high-resolution masters remain available separately.

Reproduce from the repository root with Vite running on localhost:5173:

```sh
node web3d/scripts/render-navigation-map.mjs
python3 web3d/scripts/encode-navigation-map.py
node web3d/scripts/map-landmarks.mjs
npm --prefix web3d run build
```

The export script requires Playwright (or set `MMC_PLAYWRIGHT_MODULE` to its installed module). Encoding requires Pillow. `MMC_MAP_SOURCE_URL` can override the Vite URL.

## World-to-map coordinates

North is Three.js −Z, corresponding to Blender +Y. East is Three.js +X. Elevation does not affect this directly overhead projection.

| Quantity | Value |
|---|---:|
| Image center X | 2.5 |
| Image center Z | 4.5 |
| Image world span | 296 |
| Left edge X | −145.5 |
| Top edge Z | −143.5 |
| Reference/master resolution | 4096×4096 |
| Runtime resolution | 2048×2048 |
| Minimap coverage diameter | 32 world units |

For image dimension `N`:

```text
pixelX = (worldX + 145.5) / 296 * N
pixelY = (worldZ + 143.5) / 296 * N

worldX = pixelX / N * 296 - 145.5
worldZ = pixelY / N * 296 - 143.5
```

`MapCoordinates.ts` supplies the shared image bounds, normalized full-city transform, inverse transform, and heading conversion. Existing local minimap tracking keeps the player at SVG `(50,50)` and translates the image beneath it. Its image scale remains `296 / 32 = 9.25`; Small/Medium/Large affect only the CSS diameter. Facing is `180 − heading × 180/π` degrees; the marker's position is always derived from the actual player X/Z.

The full-city map uses the same normalized image coordinates. At Reset Zoom it fits a 232-world-unit square, trimming surplus ocean padding while including all playable bounds (`X -93…98`, `Z -99…108`). This is a viewer transform, not a different image/world mapping. Zoom is limited to 1–4×. Pan is clamped to the image boundaries, with undersized axes centered. Center on Player respects those boundaries: near a distant edge at low zoom, centering is limited; zooming in allows closer centering without empty image space. Wheel zoom anchors at the pointer. Arrow keys pan the focused map viewport; plus/minus keys and buttons zoom. Pointer dragging supports mouse and touch. Resize keeps the map bounded.

## Gameplay integration

There was no existing M shortcut or full-screen map in the repository: prior illustration work had stopped at the calibration review. This change implements them using a `MAP` overlay in the existing StateManager. `MAP` is excluded from saved screen/checkpoint types, preserving save/session semantics.

M during gameplay or the attached cream/gold M badge opens the map. M again, Escape or the close button closes it. The existing input gate pauses movement and gameplay shortcuts while open; it clears held keys when controls resume. Player position, camera, training gates and session state remain unchanged. Focus is trapped using the existing modal behavior and restored on close. The player arrow stays 16px tall across viewer sizes and zoom levels, with a CSS pulse and reduced-motion support. The badge is 44px for touch access, with approximately 25–30% radial overlap with the minimap border; the mobile objective card leaves room for it.

The full map uses no animation-frame loop. The player cannot move while open, so its SVG transform updates on opening. Minimap updates stop while hidden. ResizeObserver and event handlers have an explicit disposal method. The existing Application lives across graphics-quality rebuilds, avoiding duplicate map instances.

Future markers use the existing `Application.setMapMarkers` API, now shared by both views. Each `MapMarker` accepts `id`, world `position: {x,z}`, `category` (`food`, `non-food`, `location`), `visible`, optional `icon`, `tooltip`, and `label`. Hidden markers are omitted. Text/icons use safe SVG text content. No food locations ship; the legend says “Food Locations (Coming Soon).”

## Validation

`map-landmarks.mjs` extracts structural building centers and bridge bounds from the original unmodified GLBs, road-face centers from actual asphalt triangles, and shoreline extrema from terrain vertices. Main intersections are detected by four continuous 8m road arms in the existing geometry-derived asphalt raster (0.5m source precision). No positions are picked from the rejected illustrations.

`tests/illustrated-navigation.mjs` independently reconstructs the serialized overhead camera and compares its projection of every source location with the actual SVG player marker. Test fixtures set the controller's world position to the source coordinates; there is no special marker positioning or shipped test data. Some building-center/shoreline fixtures are deliberately outside normal walking routes to verify projection; ordinary collision remains unchanged.

The test checks all landmark projections, M/open/close/Escape/badge, drag and wheel zoom, zoom limits, centering, orientation, movement blocking/resumption, unchanged camera/session/draw calls while open, marker visibility, no fake food locations, and 15 combinations of map size and viewport (1920×1080, 1366×768, 1280×720, 390×844, 320×640). The existing local-minimap regression separately covers all nine districts, all bridges, cardinal movement, running, north-up orientation, arrow rotation, clipping/centering, markers, resume and RAF cleanup.

```sh
node web3d/tests/illustrated-navigation.mjs
node web3d/tests/local-minimap.mjs
node web3d/tests/game-flow.mjs
node web3d/tests/visibility-minimap.mjs
node web3d/tests/spatial-audio.mjs
```

Backup: `backups/pre_illustrated_map_20261011_195748/`. Protected source/assets are hash-checked against it. No Blender, character, collision, geometry, car alarm, fountain/water animation, lighting, training or session repository changes are needed.

## Recorded results

TypeScript and production build passed. Illustrated navigation passed all 28 source-location checks and 15 responsive configurations with no console errors. The maximum marker projection error was 0.00001009 world units (SVG floating-point precision; below 0.001). Local-minimap, game-flow, character-visibility/minimap-settings, and deterministic spatial-audio regressions also passed. All 47 protected asset/file hashes match the backup. Source changes are limited to navigation UI and its overlay state.

The before/after captures compare the original SVG and new WebP at the same game pose; the new M badge remains present in both to isolate the artwork comparison.

| Location | World X | World Z | Runtime pixel X | Runtime pixel Y | Projection error (world units) |
|---|---:|---:|---:|---:|---:|
| Apartments_A | -37.500 | 43.000 | 747.243 | 1290.378 | 0.00000586 |
| Road surface: maple_hill | -63.873 | 59.646 | 564.771 | 1405.549 | 0.00000880 |
| Bridge_South_St | 14.650 | 34.000 | 1108.065 | 1228.108 | 0.00000362 |
| Road surface: residential_south | 10.601 | 48.906 | 1080.053 | 1331.242 | 0.00000842 |
| Bridge_Harbor | 35.203 | 65.100 | 1250.269 | 1443.286 | 0.00001009 |
| Community_Center | 47.000 | 79.135 | 1331.892 | 1540.394 | 0.00000908 |
| Shopping_Plaza | 59.950 | 78.475 | 1421.492 | 1535.827 | 0.00000259 |
| Road surface: harbor | 34.153 | 70.415 | 1243.005 | 1480.060 | 0.00000944 |
| Waterfront edge: harbor | 78.647 | 96.997 | 1550.857 | 1663.976 | 0.00000737 |
| Road surface: wharf_food_street | -58.707 | -2.680 | 600.512 | 974.321 | 0.00000275 |
| Academy | -18.600 | -30.275 | 878.011 | 783.395 | 0.00000474 |
| Bridge_Food_Rd | -22.000 | 17.950 | 854.486 | 1117.059 | 0.00000171 |
| Central_Plaza_Fountain | 0.000 | 0.000 | 1006.703 | 992.865 | 0.00000550 |
| Road surface: central_plaza | 13.311 | -15.709 | 1098.803 | 884.173 | 0.00000128 |
| Road surface: lake_park | 37.175 | -28.292 | 1263.914 | 797.118 | 0.00000348 |
| Bridge_Learning | -33.967 | -60.762 | 771.691 | 572.456 | 0.00000507 |
| Library | -41.870 | -78.500 | 717.008 | 449.730 | 0.00000171 |
| Road surface: learning_isle | -43.212 | -36.673 | 707.720 | 739.127 | 0.00000073 |
| Waterfront edge: learning_isle | -31.992 | -65.079 | 785.355 | 542.590 | 0.00000281 |
| Footbridge_Academy | -12.555 | -61.262 | 919.833 | 568.998 | 0.00000247 |
| Greenhouse | -18.500 | -78.780 | 878.703 | 447.792 | 0.00000483 |
| Road surface: academy_labs | -0.680 | -32.207 | 1001.997 | 770.026 | 0.00000453 |
| Observatory | 78.000 | -58.475 | 1546.378 | 588.281 | 0.00000872 |
| Road surface: observatory_heights | 38.074 | -33.209 | 1270.131 | 763.092 | 0.00000437 |
| Waterfront edge: observatory_heights | 94.265 | -57.496 | 1658.916 | 595.058 | 0.00000398 |
| Main road intersection 1 | -24.000 | -2.000 | 840.649 | 979.027 | 0.00000341 |
| Main road intersection 2 | 40.000 | 15.000 | 1283.459 | 1096.649 | 0.00000348 |
| Main road intersection 3 | -2.000 | 32.000 | 992.865 | 1214.270 | 0.00000602 |

## Floating navigation v2

The full-screen viewer now uses `city-floating.webp`, regenerated with the same city clone, styling and camera, with alpha enabled and only the surrounding Ocean plane/background omitted. The original water artwork and coordinate metadata above are preserved. See [v2 implementation and validation](FLOATING_NAVIGATION_V2.md) for current presentation, larger minimap dimensions, new transparent masters and screenshots.
