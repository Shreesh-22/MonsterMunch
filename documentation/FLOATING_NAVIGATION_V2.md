# Floating navigation v2

The full-screen map now shows the existing illustrated islands and bridges over the visible, dimmed gameplay scene. The blue ocean rectangle and inner card are gone. The circular minimap retains its original water artwork, player-centered 32-unit coverage, north-up orientation and attached M badge.

## Assets and generation

- Runtime full map: [`city-floating.webp`](../web3d/public/assets/minimap/city-floating.webp), 2048 × 2048, **276,204 bytes / 269.73 KiB**, alpha WebP.
- [Transparent 4096px master](navigation-map/city-floating-4096.png).
- [Transparent 2048px production render](navigation-map/city-floating-2048.png).
- [Projection, hash and alpha bounds](../web3d/public/assets/minimap/city-floating.json).
- [Offline render diagnostics](navigation-map/floating-render.json).
- The original 349,726-byte `city-illustrated.webp`, both illustrated PNGs, overhead reference, blueprint SVG, original coordinate metadata and source provenance remain unchanged.

The existing export script has an optional `--transparent` mode. It clones the loaded Medium-quality city and uses exactly the original illustrated material conversion, rooftop outlines, lighting and orthographic camera. It omits only the separate surrounding `Ocean` object, sets scene background to null, and enables WebGL alpha. Island geometry, shorelines, bridges, ponds, canals and fountain water remain. No color key, cropping, repainting, resampling or landmark relocation is used. Both 4096px and 2048px renders are direct camera renders. WebP encoding preserves the alpha channel losslessly, including 6,668 partly transparent antialias pixels. 97.79% of fully opaque PNG pixels are byte-identical to the original; the differences are confined to shoreline/edge antialias blending against the omitted ocean. The palette and source geometry are unchanged.

With Vite running at localhost:5173, reproduce from the repository root:

```sh
MMC_PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs node web3d/scripts/render-navigation-map.mjs --transparent
python3 web3d/scripts/encode-navigation-map.py --transparent
python3 web3d/tests/floating-map-asset.py
```

The optional Playwright path reuses an existing installation. Pillow is the existing image encoder. No runtime dependencies were added. The transparent command writes only new floating assets and diagnostics. Running the script without the flag retains the original reference/water-map generation workflow.

## Coordinates and framing

The original transformation remains:

```text
camera position: (2.5, 400, 4.5), direction (0, -1, 0), up (0, 0, -1)
orthographic span: 296 × 296 world units
image center: world X 2.5, Z 4.5
pixel X = (world X + 145.5) / 296 × image resolution
pixel Y = (world Z + 143.5) / 296 × image resolution
SVG X = 50 + (world X - 2.5) / 296 × 100
SVG Y = 50 + (world Z - 4.5) / 296 × 100
arrow angle = 180 - heading × 180 / π
```

The image is square and north-up. Its alpha bounds are pixels `[372,317,1679,1727]` at 2048px, including every source island, bridge and decorative islet. Those bounds are within two pixels of the original image center. Initial viewer scale remains `min(viewport width, viewport height) × 296 / 232`, placing the complete group comfortably inside the available area without stretching. This frames the geography in the viewer; it does not change the world transformation. Reset restores this framing. The header and footer occupy separate layout rows so the default map never overlaps them.

Panning works across the entire viewport, including transparent space. Pan bounds allow half the scaled image dimension in either direction; this permits Center on Player even when the map is narrower than the viewport. It never fakes or offsets the player marker. Zoom remains 100–400%, wheel zoom is pointer-anchored, and the player arrow remains approximately 16 CSS pixels tall. M, Escape, close, dragging, keyboard panning, ± buttons, percentage, Center on Player and Reset Zoom are preserved. Opening pauses movement/camera input without changing position, progress or saved checkpoint; closing resumes gameplay.

## Presentation and minimap sizes

The map container and viewport have transparent backgrounds, no border, no rounded inner box and no rectangular shadow. Only the image silhouette receives a subtle CSS drop shadow. The existing `rgba(34,34,27,.62)` gameplay dimming is preserved. A compact cream header centers MONSTER MUNCH CITY and the instruction line, with a 44px close target at the upper right. A centered cream footer contains a zoom row, an action row and the existing legend. Focus and hover states follow the existing UI theme. Mobile header text wraps within reserved close-button space and respects the text-size setting.

| Setting | Previous desktop | New desktop | Previous ≤640px | New ≤640px |
| --- | ---: | ---: | ---: | ---: |
| Small | 160px | **200px** | 112px | **140px** |
| Medium / default | 200px | **240px** | 140px | **168px** |
| Large | 240px | **280px** | 168px | **196px** |

Medium stays the default in settings. Existing saved `small`, `medium` and `large` values stay unchanged and receive the corresponding new dimensions. Apply, Cancel, Reset and persistence behavior are unchanged. At ≤640px the displayed diameter is capped to `viewport width - 180px` to leave space for HUD controls; at 320px all three sizes display at most 140px. The saved preference is never rewritten by this cap. The objective position follows the actual displayed size. The artwork scale remains 9.25 and the player marker remains centered.

## Files changed

- `web3d/src/ui/MapCoordinates.ts`: adds the separate full-map asset URL; original transformation unchanged.
- `web3d/src/ui/FullMap.ts`: transparent artwork, centered-title text, grouped toolbar rows and corrected pan bounds.
- `web3d/src/ui/application.css`: floating map presentation, responsive header/footer and enlarged minimap dimensions.
- `web3d/scripts/render-navigation-map.mjs`, `encode-navigation-map.py`: optional transparent generation/encoding and alpha metadata.
- `web3d/tests/illustrated-navigation.mjs`, `visibility-minimap.mjs`: new asset/layout/size/persistence checks and screenshot output support.
- `web3d/tests/floating-map-asset.py`: exact projection, decoded alpha and landmark-presence checks.
- `web3d/tests/floating-map-touch.mjs`: transparent-space touch drag, touch controls, keyboard pan and mobile text-size checks.
- New floating assets, verification reports, screenshots and this document; current-size notes updated in `MINIMAP.md`, `CHARACTER_VISIBILITY.md` and `ILLUSTRATED_NAVIGATION.md`.

## Validation and preservation

See [navigation report](screenshots/floating-navigation/report.json), [settings report](screenshots/floating-navigation/settings/report.json), [asset alpha verification](navigation-map/floating-alpha-verification.json), [asset preservation report](navigation-map/floating-asset-verification.json) and [original masters/source verification](navigation-map/floating-preservation-verification.json).

The navigation suite checks 28 source-derived landmarks against the original orthographic camera and the transparent map: fountain, Library, Greenhouse, Harbor, Harbor bridge, Observatory, other bridges, major intersections and shoreline edges. All 28 points also land on nontransparent pixels in the decoded WebP. It checks player heading, map-only controls, paused position/camera/session/draw-call invariance, M/Escape/close, dragging over transparent space, wheel/button zoom, Center on Player, Reset, marker API, saved preferences and real movement resumption.

Responsive verification covers 1920×1080, 1366×768, 1280×720, 768×1024, 640×480, 390×844 and 320×640: 21 minimap size combinations, complete alpha bounds visible at reset, centered title/toolbar, 44px targets, no horizontal overflow, and no HUD overlap. The settings suite additionally covers Apply/Cancel/Reset, keyboard selection, persistence and existing occlusion behavior.

No runtime Three.js camera, meshes, geometry or draw calls were added. Full-map presentation remains a cached 2D image and SVG overlay with no animation-frame loop. The original water map loads only for the minimap and the transparent image is cached for the full map. Each 2048px decoded image is approximately 16 MiB, so keeping both introduces one additional decoded texture-sized image in browser memory, not a Three.js texture or draw call. Physical-device GPU FPS is not inferred from software-rendered browser tests.

Backup: `backups/pre_floating_navigation_20261011_203330/`. At the initial asset check, all 64 protected files matched. At final verification, 63 of 64 matched: `characters/munch/Munch_v04.blend` was saved at 20:44:21 during the task by a concurrent process. Navigation commands never write this file; it was left untouched. All protected city/export/original-map files and other Blender masters still match. The original navigation masters/assets and non-UI game sources also match their prior backups. This task did not edit Blender city, character files/implementation, collision, movement, camera or spatial audio.

[Before/after comparisons and screenshot gallery](screenshots/floating-navigation/README.md).

## Recorded test results

| Check | Result |
| --- | --- |
| TypeScript and production build | Passed (`npm --prefix web3d run build`) |
| Transparent asset | Passed: original camera, lossless alpha, 28 retained landmark pixels |
| Illustrated navigation | Passed: 28 alignments, maximum error 0.00001009 world units; 21 minimap layouts and seven full-map viewports; no browser errors |
| Settings and visibility | Passed: Apply/Cancel/Reset, keyboard selection, persistence, 18 responsive layouts and existing building/tree fading |
| Touch and accessibility layout | Passed: transparent-space touch drag, touch controls, keyboard panning and six mobile layouts at 100/125/150% text size |
| Gameplay flow | Passed: session persistence, training gates, movement/map tracking and responsive screens |
| Local minimap | Passed: centered 32-unit coverage, cardinals, turning, all nine districts and bridges, boundaries, running, markers and resume |
| Deterministic spatial audio | Passed: distance attenuation, active voices, independent sources, volume and cleanup |
| Real browser audio and camera controls | Passed: audio output/attenuation/volume, Q/E zoom, day/night, movement, quality rebuild and development/production gates |

Game-flow and local-map scene counters remain 352 calls, 638,001 triangles and 581 geometries. Navigation also asserts equal render counters before/while the map is open. These are scene consistency checks, not device FPS benchmarks.

Re-run browser checks against the production preview at 127.0.0.1:4173:

```sh
MMC_PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs node web3d/tests/illustrated-navigation.mjs
MMC_SCREENSHOT_DIR=../../documentation/screenshots/floating-navigation/settings/ MMC_PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs node web3d/tests/visibility-minimap.mjs
MMC_PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs node web3d/tests/floating-map-touch.mjs
MMC_PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs node web3d/tests/game-flow.mjs
MMC_PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs node web3d/tests/local-minimap.mjs
node web3d/tests/spatial-audio.mjs
MMC_PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs node web3d/tests/polish-spatial-browser.mjs
```

Remaining implementation issues: none found in the tested layouts and interactions. Artwork, original projection and saved preference values are preserved. At 320px, responsive capping deliberately gives equal displayed diameters; the user's selected size is restored when more space is available.
