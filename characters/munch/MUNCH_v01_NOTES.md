# Munch v01: first-pass static model

**Reference:** `reference/munch_reference_sheet.png`. It replaces the earlier purple-monster description.

**Editable file:** `Munch_v01.blend`
- Its own file: the city environment and `web3d` were not touched.
- The model is in collection `MUNCH_Character`, under the empty `Munch`. Render setup is in `MUNCH_Render`.
- The model is rebuilt by the text block `mmc_munch_build` (also `scripts/munch_build_v01f.py`).

**Size**
- 1.30 m tall to the horn tips, and about 0.9 m wide for the body (1.35 m including the arms).
- It faces −Y, feet at z = 0. That matches the existing 1.3 m placeholder capsule.
- The robotic side is the character's **left** (+X), as on the sheet.

**Budget:** 14,072 triangles in 31 parts, with 11 materials.
- Fur clumps: 5,040.
- Belly: 1,008.
- Body: 1,280.
- Legs and pads: 1,224.
- The mechanical parts: about 2,400.

**Materials:** Fur, Cream, Horn, Metal, MetalDark, Accent (orange), EyeGlow, EyeCore, EyeWhite, Pupil, Mouth.

**Stylisation choices**
- The fur is made of 140 low-poly clumps over a lightly lumpy body.
- The belly is a patch that follows the body surface, with a tufted edge.
- The mechanical details are simplified to plates, rivets, joints, a 3-finger hand, a knee guard, back cables and the ear ring.

**Not done yet (by request):** rigging, animation, game export.
