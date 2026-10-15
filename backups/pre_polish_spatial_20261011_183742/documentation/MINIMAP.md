# Circular city minimap

The minimap is a cached SVG generated from the approved full-city exports, not an invented illustration or a second Three.js scene. `web3d/scripts/build-minimap.mjs` reads the nine district GLBs, district metadata and building inventory from `exports/full_city_v02`. It never writes source assets. Regenerate with `node scripts/build-minimap.mjs` from web3d.

Upward-facing terrain, asphalt, paths, water and bridge triangles are projected into a 0.5 metre grid and merged into vector spans. Building meshes under inventory parent nodes are aggregated into 38 simplified convex footprints. Multi-material child meshes are resolved to their canonical bridge parent names, yielding nine bridges. Green terrain includes the actual six-island layout, parks and lawns; cream paths, brown roads, teal water, yellow bridges and lavender building blocks use the approved visual palette. All nine districts retain their real locations. The source hashes, bounds, district metadata and bridge list are recorded in `public/assets/minimap/city-map.json` beside `city-map.svg`.

## Coordinates and tracking

Blender `(x,y,z)` becomes Three.js `(x,z,-y)`. North is Blender +Y / Three -Z, displayed upward. Actual world bounds are x [-93,98], z [-99,108]. Center is (2.5,4.5), span 296 metres; padding fits the complete bounding rectangle inside the circular frame.

`worldToMap(x,z)` returns SVG coordinates `50 + (x-2.5)/296*100`, `50 + (z-4.5)/296*100`. This single global mapping applies through every district and bridge; there are no per-district offsets or camera-dependent rotations. The player's heading comes directly from `PlayerController.facingRadians`. Heading zero faces +Z (south), so the upward arrow rotates `180 - heading*180/π` degrees. Tests check south/east/north/west and multiple world positions, plus actual keyboard movement.

`Minimap.ts` mounts one cached image and a small overlay SVG. Its animation loop reads the existing player pose and updates one transform only when changed; it stops while hidden. The world geometry is never traversed or rendered for the map at runtime. Player position and controller-smoothed facing provide stable tracking. The map appears only during active Exploration/Main Game, hides under all blocking overlays and screens, and has no seeded food markers.

Desktop map is 160px with objective beside it; mobile is 112px with objective below it. Both keep top-right controls clear. `Application.setMapMarkers(readonly MapMarker[])` is the future integration API: id, x/z position and label. Marker DOM changes only when that method is called. Actual item locations/categories/artwork must come from the future placement system.

The SVG is a simplified small map: footprints are convex hulls and raster boundaries have 0.5m precision. It is a navigation aid, not collision geometry. Collision, camera, environment and source terrain are unchanged. No additional WebGL draw calls or geometries were introduced.
