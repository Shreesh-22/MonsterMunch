# Munch v02: static redesign (awaiting approval)

**Files**
- `Munch_v02.blend`: v01 is untouched.
- Source: `scripts/munch_v02_final.py`, which is also stored in the .blend as the text block `mmc_munch_v02`.
- Renders:
  - `renders/v02/`: 8 final views.
  - `renders/v02/blockout/`: clay anatomy pass.
  - Comparison sheet.

**How it is built**
- **Body.** One continuous sculpted mesh. The head, torso, belly, cheeks, muzzle, neck, legs, feet, organic arm, tail and about 100 fur locks are fused with a voxel remesh, relaxed, and then decimated to 8.2k triangles.
- **Belly and paw pads.** Vertex colours with a soft, ragged fur edge, so there is no flat decal and no extra material.
- **Mouth.** A real opening cut into the muzzle, with a dark interior, tongue and teeth. It is ready for future eating animation.
- **Robotic parts.** These follow the body:
  - The face plate is projected onto the head curvature.
  - The eye housing is sunk into the plate.
  - The back port sits on the shoulder blade, with its cables running into the arm.
  - The shin guard wraps the leg.

**Numbers**
- 19,728 triangles in 32 parts (target was 10–20k).
- 9 materials: Body, Metal, MetalDark, Accent, Horn, EyeWhite, Pupil, EyeGlow, Mouth.
- 1.42 m tall to the horn tips.

**Known gaps vs the sheet** (candidates for v02.1 if you want them):
1. The mechanical arm is simpler and less bulky than the illustration's plated arm.
2. The horns curve outward less.
3. The mouth is an open smile; the sheet's neutral front shows a closed grin with one fang.
4. The organic eye could be about 15% larger.
