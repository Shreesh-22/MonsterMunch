# Item Export Validation

Date: 2026-10-15

Two independent checks were run on all 33 GLBs:

1. **Structural (Python, `scripts/validate_glbs.py`)** — parses each GLB (header, JSON chunk, binary chunk), walks the node tree and reads every vertex to compute exact world bounds.
2. **Runtime (Three.js r170 `GLTFLoader`, headless Chromium, `scripts/threejs_validation/`)** — loads every GLB the way the game does, counts meshes/materials/triangles, computes precise `Box3`, and renders a line-up (`renders/comparisons/threejs_gltfloader_lineup.png`).

**Result: 33/33 pass structural checks; 33/33 load in Three.js; 0 console errors; unlisted GLBs: 0.**

Checks per file: exists · valid GLB · has geometry · has materials · no textures/images · no animations · no cameras · no lights · triangles within 200–4,000 · plausible real-world scale (2–30 cm) · rests on y=0 (±2 mm) · centred in X/Z (±4 mm) · Y-up · single root named after the id with identity transform · filename = id · entry in items.json.

| Item | Exists | Bytes | Tris (py / three) | Meshes | Mats | Tex | Anim | Cam | Light | W×D×H cm | minY (mm) | Root | Pass |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---|---:|---|---|
| `apple` | ✔ | 67,756 | 3,488 / 3,488 | 3 | 4 | 0 | 0 | 0 | 0 | 9.2×9.2×11.2 | 0.0 | `apple` | ✔ |
| `banana` | ✔ | 20,828 | 922 / 922 | 2 | 3 | 0 | 0 | 0 | 0 | 15.9×8.1×3.8 | 0.0 | `banana` | ✔ |
| `cheeseburger` | ✔ | 71,228 | 3,486 / 3,486 | 7 | 7 | 0 | 0 | 0 | 0 | 14.0×14.0×9.3 | 0.0 | `cheeseburger` | ✔ |
| `pepperoni_pizza` | ✔ | 70,096 | 3,488 / 3,488 | 5 | 5 | 0 | 0 | 0 | 0 | 15.6×10.1×2.0 | 0.0 | `pepperoni_pizza` | ✔ |
| `chocolate_chip_cookie` | ✔ | 20,840 | 918 / 918 | 2 | 3 | 0 | 0 | 0 | 0 | 8.4×8.2×1.8 | 0.0 | `chocolate_chip_cookie` | ✔ |
| `vanilla_ice_cream` | ✔ | 73,588 | 3,490 / 3,490 | 2 | 3 | 0 | 0 | 0 | 0 | 8.4×7.8×10.5 | 0.0 | `vanilla_ice_cream` | ✔ |
| `strawberry_cupcake` | ✔ | 80,668 | 3,488 / 3,488 | 6 | 9 | 0 | 0 | 0 | 0 | 7.7×7.4×9.6 | 0.0 | `strawberry_cupcake` | ✔ |
| `chocolate_bar` | ✔ | 37,768 | 1,838 / 1,838 | 4 | 3 | 0 | 0 | 0 | 0 | 11.4×5.8×2.3 | 0.0 | `chocolate_bar` | ✔ |
| `potato` | ✔ | 42,100 | 1,842 / 1,842 | 1 | 2 | 0 | 0 | 0 | 0 | 10.4×7.0×5.5 | 0.0 | `potato` | ✔ |
| `coconut` | ✔ | 85,440 | 3,488 / 3,488 | 5 | 3 | 0 | 0 | 0 | 0 | 17.4×10.4×7.8 | 0.0 | `coconut` | ✔ |
| `carrot` | ✔ | 69,316 | 3,490 / 3,490 | 2 | 3 | 0 | 0 | 0 | 0 | 23.5×9.1×6.5 | 0.1 | `carrot` | ✔ |
| `blue_cheese` | ✔ | 40,540 | 1,842 / 1,842 | 1 | 3 | 0 | 0 | 0 | 0 | 9.0×6.5×4.6 | 0.0 | `blue_cheese` | ✔ |
| `edible_mushroom` | ✔ | 47,300 | 1,840 / 1,840 | 3 | 3 | 0 | 0 | 0 | 0 | 6.5×6.5×5.7 | 0.0 | `edible_mushroom` | ✔ |
| `strawberry` | ✔ | 39,300 | 1,838 / 1,838 | 3 | 3 | 0 | 0 | 0 | 0 | 4.6×5.3×4.7 | 0.1 | `strawberry` | ✔ |
| `lemon` | ✔ | 68,688 | 3,492 / 3,492 | 3 | 4 | 0 | 0 | 0 | 0 | 11.6×5.8×5.7 | 0.0 | `lemon` | ✔ |
| `watermelon_slice` | ✔ | 68,548 | 3,490 / 3,490 | 2 | 4 | 0 | 0 | 0 | 0 | 12.0×12.0×2.8 | 0.0 | `watermelon_slice` | ✔ |
| `wrapped_candy` | ✔ | 70,932 | 3,488 / 3,488 | 4 | 3 | 0 | 0 | 0 | 0 | 8.7×4.1×4.0 | 0.7 | `wrapped_candy` | ✔ |
| `butter` | ✔ | 20,916 | 916 / 916 | 3 | 3 | 0 | 0 | 0 | 0 | 14.1×5.0×3.3 | 0.0 | `butter` | ✔ |
| `gray_rock` | ✔ | 21,244 | 920 / 920 | 1 | 3 | 0 | 0 | 0 | 0 | 9.2×6.7×5.0 | 0.0 | `gray_rock` | ✔ |
| `pencil` | ✔ | 28,552 | 918 / 918 | 4 | 5 | 0 | 0 | 0 | 0 | 15.4×9.1×0.9 | 0.0 | `pencil` | ✔ |
| `kitchen_sponge` | ✔ | 18,644 | 920 / 920 | 2 | 2 | 0 | 0 | 0 | 0 | 9.2×6.2×3.0 | 0.0 | `kitchen_sponge` | ✔ |
| `teddy_bear` | ✔ | 78,992 | 3,480 / 3,480 | 18 | 4 | 0 | 0 | 0 | 0 | 7.0×6.6×11.5 | 0.0 | `teddy_bear` | ✔ |
| `plastic_apple` | ✔ | 67,736 | 3,488 / 3,488 | 4 | 4 | 0 | 0 | 0 | 0 | 9.1×9.2×11.0 | 0.0 | `plastic_apple` | ✔ |
| `toy_cheeseburger` | ✔ | 71,816 | 3,482 / 3,482 | 8 | 7 | 0 | 0 | 0 | 0 | 14.0×14.0×8.8 | 0.0 | `toy_cheeseburger` | ✔ |
| `vanilla_ice_cream_candle` | ✔ | 70,220 | 3,492 / 3,492 | 3 | 5 | 0 | 0 | 0 | 0 | 8.2×7.7×11.4 | 0.0 | `vanilla_ice_cream_candle` | ✔ |
| `cookies_cream_candle` | ✔ | 85,060 | 3,830 / 3,830 | 8 | 9 | 0 | 0 | 0 | 0 | 7.9×7.9×8.1 | 0.0 | `cookies_cream_candle` | ✔ |
| `chocolate_soap` | ✔ | 19,908 | 918 / 918 | 3 | 1 | 0 | 0 | 0 | 0 | 10.7×5.1×1.1 | 0.1 | `chocolate_soap` | ✔ |
| `cupcake_bath_bomb` | ✔ | 67,640 | 3,490 / 3,490 | 3 | 4 | 0 | 0 | 0 | 0 | 6.7×6.8×7.5 | 0.0 | `cupcake_bath_bomb` | ✔ |
| `strawberry_slime` | ✔ | 67,276 | 3,488 / 3,488 | 4 | 3 | 0 | 0 | 0 | 0 | 11.0×6.4×4.7 | 0.0 | `strawberry_slime` | ✔ |
| `watermelon_sponge` | ✔ | 70,600 | 3,488 / 3,488 | 4 | 4 | 0 | 0 | 0 | 0 | 12.0×12.0×3.1 | 0.0 | `watermelon_sponge` | ✔ |
| `candy_eraser` | ✔ | 62,104 | 3,488 / 3,488 | 4 | 3 | 0 | 0 | 0 | 0 | 8.6×3.2×2.9 | 0.0 | `candy_eraser` | ✔ |
| `lemon_soap` | ✔ | 67,264 | 3,488 / 3,488 | 4 | 4 | 0 | 0 | 0 | 0 | 10.8×6.3×6.1 | 0.0 | `lemon_soap` | ✔ |
| `butter_candle` | ✔ | 23,684 | 918 / 918 | 5 | 5 | 0 | 0 | 0 | 0 | 14.1×5.0×4.4 | 0.0 | `butter_candle` | ✔ |

## Issues found and fixed during validation

- Ring-shaped lathe parts (candle rim, candle label, plastic-apple and toy-burger mould seams, lemon-soap band, chocolate-soap emboss ring, ice-cream cone rim) were generated with end caps, producing solid discs (the cookies & cream candle looked lidded). Fixed with an uncapped lathe mode and those items rebuilt.
- The cookies & cream candle was re-tuned by hand after rebuild: bevel removed from the gold rim, subdivision removed from the glass jar (smooth shading kept), cookie crumbs left undecimated, wax/decorative cookie decimated, decorative cookie tilted flatter; glass alpha lowered from 0.28 to 0.14 (shared with the ice-cream candle dish). These changes live in the master .blend; the cookie tilt is also in `items_build_r6.py`.
- First validator version used transformed accessor min/max corners, which over-estimated bounds for rotated parts (coconut top half, strawberry hull). Replaced with exact per-vertex bounds; Three.js precise `Box3` agrees (all items rest on y=0, centred).

## Notes

- Headless Chromium uses SwiftShader software rendering; the line-up render confirms loading and materials, not real-device frame rate.
- Nothing in the game (Munch GLB/rig/animations/scale, city, maps, controller, training, classifier, Qualtrics) was modified; items are not yet wired into gameplay.
