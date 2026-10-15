# Character visibility and minimap size

The character previously disappeared because the ordinary opaque city depth buffer covered it. Buildings are merged by material/cell; vegetation is instanced by prototype/material/cell. A shared material opacity change would also fade unrelated objects.

## Visibility detection

`web3d/src/world/Occlusion.ts` prepares logical building and tree identities before `optimizeCity`. Building names come from the approved `exports/full_city_v02/mmc_city_inventory.json`; material names alone are unsafe because props, vehicles and paving reuse them. Tree objects supply canopy surfaces with `L_` materials; trunks remain opaque. Roads, bridges, terrain, water, lamps and cars are excluded.

At 15 Hz, three visibility rays test the head (1.15m), upper torso (0.85m), and body (0.55m) above the player's current position. Each sample is projected through the current orthographic camera, producing the correct parallel camera ray. Only intersections before the character count. World bounding boxes reject distant objects before source-mesh raycasts; all intersecting logical objects can fade together. Camera follow and zoom use the current camera matrices. Original CPU mesh geometry and transforms are retained for detection after rendering batches replace the original objects. Tree bounds allow for wind movement; detailed tests use the base canopy geometry.

A 100ms release hold stabilizes edge crossings. Each object's visibility moves linearly from 1 to 0.3, or back, over 250ms using elapsed seconds. Objects restore independently.

## Batch-safe transparency

Merged vertices carry `aOcclusionId`; instanced canopy batches carry one identity per instance. Lightweight geometry wrappers share original vertex/index buffers and add only the identity attribute. A shared RGBA lookup texture stores each object's current visibility; identity zero is always opaque.

Lambert/Standard shader hooks retain the existing wind hook and use stable ordered screen-door coverage to expose the character at approximately 30% opacity. This is coverage transparency, not conventional alpha blending: individual pixels are discarded, keeping depth writes, opaque render ordering, and existing batching. It avoids transparent-instance sorting artifacts and extra render passes. The fine stipple is visible in screenshots. At visibility 1, the shader discards nothing, restoring the original surface appearance. Material opacity, transparency, side and depth properties never need to change. Existing shadow materials remain intact.

There are no per-frame geometry/material allocations or shader recompilations. Temporary vectors, raycaster and intersection array are reused. Texture uploads occur only while visibility changes. Disposal releases the lookup texture and retained detection references; existing Game disposal releases rendering geometry/materials.

## Minimap

Gameplay Settings now provides Small, Medium (default), and Large using the approved segmented radio control, including keyboard navigation and focus styling. Draft changes apply only on Apply Changes; Cancel/closing discard them. Reset to Defaults selects Medium, also requiring Apply. Applied values persist in `mmc.preferences`; invalid saved sizes fall back to Medium.

| Size | Desktop diameter | Small-screen diameter |
|---|---:|---:|
| Small | 200px | 140px |
| Medium | 240px | 168px |
| Large | 280px | 196px |

The v2 Medium diameter equals the previous Large diameter. At widths below 640px, extremely narrow windows cap the selected diameter to leave room for the three HUD buttons (Large becomes 140px at a 320px viewport). The objective card uses the actual diameter for its position. The minimap stays visible and circular. Its fixed 32-world-unit diameter, cached image, north-up orientation, centered rotating arrow, colors, road/building footprints, and map scrolling remain unchanged.

## Validation and evidence

Run from the project root (install Playwright or set `MMC_PLAYWRIGHT_MODULE` to its existing module):

```sh
npm --prefix web3d run build
node web3d/tests/visibility-minimap.mjs
node web3d/tests/local-minimap.mjs
node web3d/tests/game-flow.mjs
node web3d/tests/spatial-audio.mjs
node web3d/tests/polish-spatial-browser.mjs
```

The visibility test uses actual walkable positions and camera rays, checks building/tree fades and restoration, several simultaneous occluders, three zoom widths, unchanged draw calls/triangles/program and geometry counts across fade/restore cycles, trunk exclusion, settings staging/cancellation/persistence/reset, keyboard radio navigation, and all three sizes at 1920×1080, 1366×768, 1280×720, 640×480, 390×844 and 320×640. The existing local-minimap test covers running, turning, scrolling, every district, bridges, markers, resume and cleanup. Existing game-flow and spatial audio tests cover protected behavior; real browser audio output is measured at near/far distances and volume levels.

Actual Chromium/Three.js screenshots and measured results are in `documentation/screenshots/visibility-minimap/`, including `report.json`. CPU timing is a headless-machine measurement of occlusion updates, not a hardware GPU FPS claim. Stable repeated fade/restore rendering checks allocations and program counts; long-duration device soak testing is outside that measurement.

Backup: `backups/pre_visibility_minimap_20261011_193414/`. All 65 protected asset hashes were verified unchanged. No GLB, Blender, collision, character, audio, session, tutorial, training or dataset changes are required.

Latest recorded visibility run: 38 building/decorative identities and 384 tree identities; 0.818ms per occlusion update on this headless machine. At the fixed obstruction pose, repeated fades/restoration stayed at 169 draw calls, 389438 triangles, 24 shader programs, and 918 renderer geometries. Counts depend on the camera pose. TypeScript/build, visibility/minimap, local-minimap, game-flow, deterministic spatial audio, browser spatial audio/development gates, and FPS-cap timing checks passed.

Current v2 presentation and validation: [floating navigation](FLOATING_NAVIGATION_V2.md). Earlier screenshot results below record the original milestone.
