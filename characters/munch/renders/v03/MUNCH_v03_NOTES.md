# Munch v03 — character quality refinement (static, not rigged)

**Files.** `characters/munch/Munch_v03.blend` and the build script `scripts/munch_v03_h.py`. The renders and sheets are in `renders/v03/`. No rigging or animation was done; the city, the exports, web3d and the Three.js game were not touched.

**Note on v02.** `Munch_v02.blend` was re-saved once, with its own unchanged content, before v03 was created as a new file. The v02 model is unchanged.

## Stats
- **Triangles:** 25,684. The body sculpt is about 9.2k; the arm, plate, eyes and details make up the rest. This is about 0.7k over the ~25k target.
- **Materials:** 9, all Principled/vertex-colour and glTF-compatible — Body, Metal, MetalDark, Accent, Horn, EyeWhite, Pupil, EyeGlow, Mouth.
- **Size:** about 1.44 m tall, with the feet at z = 0. Munch faces −Y, and the robotic side is his left (+X).

## Improvements over v02
- **Proportions:** the head is larger and the body smaller and rounder; the belly is cream with a ragged fur edge.
- **Robotic arm:**
  - layered pauldrons with orange trim and bolts;
  - armoured upper sleeve with an orange bicep band;
  - orange elbow hinge and elbow guard;
  - two overlapping gauntlet plates;
  - wrist ring;
  - three two-segment fingers and a thumb.
- **Face plate:** two curved panels with a seam, 8 hex bolts, vents, an orange temple light, and a layered eye housing (bezel, orange ring, recessed cyan lens, glint).
- **Organic eye and mouth:**
  - The organic eye is bigger, with tilted upper and lower lids and two highlights.
  - The mouth is a raised-corner smile with two front teeth, a fang and a tongue, so Munch reads as curious and mischievous.
- **Fur:** 78 long, directional locks in layered rows, plus cheek, brow, arm and ankle tufts. The fur has baked cavity shading and tonal variation, and no longer reads as scales.
- **Horns and details:**
  - Horns curve outward with an orange-to-yellow gradient.
  - Toes with cream claws.
  - Shin guard with an orange knee disc.
  - Back port with two clamped cables.

## Honest 12-point comparison with the reference
| # | Area | Result |
|---|---|---|
| 1 | Silhouette | Close: the horns, shaggy head and stubby body match. The fur outline is spikier than the reference's soft clumps. |
| 2 | Head proportions | Good match. |
| 3 | Body proportions | Good. The legs are slightly longer than the reference's. |
| 4 | Organic eye | Good, and the friendly read works. |
| 5 | Robotic eye | Good: a glowing cyan, layered housing. |
| 6 | Mouth and expression | Good, slightly more open and smiley than the reference. |
| 7 | Arm complexity | Much improved, but **still slimmer and less bulky** than the reference, with fewer orange joints. |
| 8 | Fur quality | Directional and layered. It reads as sculpted clay fur rather than soft fluffy fur, and the tone is fairly uniform. |
| 9 | Horns | Good. |
| 10 | Materials | Clean and exportable. Metal has no brushed or wear variation; that would need textures. |
| 11 | Personality | Curious and cheerful. Less mischievous than the reference. |
| 12 | Game-camera readability | At the default 36 m view Munch is small but readable through the teal mass, horns and cyan eye. Face details are lost at that distance; they show at 16 m. |

## Known gaps / not yet tested
- The arm bulk and orange joint count need to grow towards the reference.
- The robotic leg armour on the reference is only partly represented (shin guard only).
- No GLB export and no real-time (Three.js) look test yet; fur shading relies on vertex colours.
- The triangle count is slightly over budget. It could be decimated to about 22k if required.
