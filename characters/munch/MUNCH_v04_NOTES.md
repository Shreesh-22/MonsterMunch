# Munch v04: organic refinement (static model, no rig)

**Files**
- Model: `characters/munch/Munch_v04.blend` (collection `MUNCH_v04`).
- Build script: `scripts/munch_v04_final.py`. It is the v02 base, plus the v03 layer, plus a new v04 layer. Earlier attempts are kept as `munch_v04_a`–`h`.
- Renders: `renders/v04/`. Matched v03 renders are in `renders/v04/compare_v03/`.

**What was left untouched:** v01, v02 and v03 files and renders, the reference sheet, the city, the exports and web3d.
- v03 was opened once, read-only, to render the matched comparison shots. It was **not saved** that time.
- Earlier, `Munch_v03.blend` was saved once, immediately before "Save As v04", because Blender had flagged it as having unsaved changes. Its model content is unchanged.

## Stats
| | v03 | v04 |
|---|---|---|
| Triangles | 25,684 | **24,304** |
| Body sculpt | ~9.2k | ~9.2k |
| Materials | 9 | 9 (same names) |
| Size (W × D × H) | ~1.44 m tall | 1.14 × 0.93 × **1.46 m** |

All materials are Principled BSDF using vertex colour (COLOR_0), roughness, metalness and emission. There are no image textures and no Blender-only nodes. Coat and sheen are used only lightly, and the look does not depend on them.

## Organic sculpting
- **Head:** slightly larger, and seated on a slimmer neck so the head-to-torso break reads clearly. Cheeks, muzzle and smile volumes were moved up to match.
- **Shoulders:** new shoulder volumes on both sides.
- **Back:** a new upper-back volume lets the head flow into the shoulders, and a rounded rump closes the lower back. The back is now one intentional volume instead of an irregular mass.
- **Torso and belly:** the torso is a little narrower and lower. The belly is fuller and pushed forward.
- **Legs and feet:**
  - Legs are about 2 cm shorter, with a narrower ankle.
  - Feet are flatter, with three larger, separated toes.
  - Claws are larger, and so are the paw pads.
- **Organic arm:** slightly slimmer, with better paw toes.

## Fur
v03's direction is kept: hedgehog-style locks flowing down and back.
- **Shape:** locks are shorter (about 20–25 % on the head) with rounded, blunt tips, and use a fuller, slightly flattened cross-section.
- **Layout:** six brick-laid rows on the head (v03 had five), so each row overlaps the gaps of the one below.
- **Regions:**
  - The crown sweeps backward.
  - Forehead locks sweep up and back, so they don't hood the eye.
  - Signature cowlick and brow clump.
  - Five layered cheek tufts on the organic side.
  - Fringe behind the face plate.
  - Secondary tufts on both shoulders.
  - The bottom torso row is shorter, so there is no "skirt" over the legs.
- **Colour and shading:**
  - Each clump has its own teal tone and a slight blue/green hue shift.
  - The root of each clump is darker and the tip lighter.
  - Baked cavity shading deepens the gaps between layers.
  - There is a soft darker socket around the organic eye.

## Face
- **Organic eye:** sits deeper. Lids are rebuilt, highlights are larger, and there is soft socket shading.
- **Robotic eye:** recessed lens with a dark recess ring, an extra inner metal ring, a second iris ring and four bezel bolts.
- **Face plate:** three panels (temple, eye and cheek) with real seams. The bolts and vents now sit flush instead of floating.
- **Mouth:** deeper interior, a fuller shaded tongue, larger teeth and a longer fang. The expression is unchanged, and the mouth is still a separate cut, so it can be animated.
- **Horns:** same placement and gradient. They sweep slightly more outward and have subtle growth bands.

## Mechanical parts
The **v03 arm, shoulder, cables and back port geometry are preserved**. I tried a bulkier redesign and then reverted it, per your note.
- **Added:** brushed-metal streaks, darker crevices and lighter edge highlights on every metal part, baked into vertex colour so they export to glTF. Metal is now metallic 0.7 and roughness 0.3, so it looks shinier.

## Honest review against the reference
**Better than v03**
- The back is cohesive, with readable layered clumps.
- The fur is shorter, softer and less spiky.
- The head-to-torso break and the shoulders are clearer.
- The feet and toes are cleaner.
- The face is more finished.

**Still differs from the illustration**
- The back fur reads as sculpted clumps rather than the illustration's fine fluffy strokes. A normal or texture map would be needed to get closer.
- The belly boundary is soft but slightly blurry close up. Vertex colour is limited by the body's polygon density; a baked texture map would make it crisp.
- The robotic leg armour in the reference (thigh plates, knee joints) is still only a shin guard and a knee disc.
- The arm is still slimmer than in the illustration (it was kept as in v03 on purpose).
- The face plate covers the upper right of the head like a cap. The illustration's plate is rounder and more panelled.
- The organic eye is slightly heavier-lidded (sleepier) than the reference's wide-eyed look.

**At the game camera:** at the default 36 m view Munch is small, but it reads by the teal mass, the horns, the cyan eye and the cream belly. At 16 m the eyes, plate and arm are clearly readable.

## Performance and export notes
- 24.3k triangles, 9 materials and 104 mesh objects. The object count should be merged per material before GLB export, to give about 9 draw calls.
- Vertex colours carry all the shading, so make sure the exporter writes COLOR_0, and use vertex colours in the Three.js material.
- Emission (cyan lens and ear light) exports as `emissiveFactor`. The game will need bloom or a brighter emissive for the strong glow.
- No UVs exist yet. They would be needed before baking any normal or texture maps.

## Rigging considerations (for later)
- The body is one voxel-remeshed mesh with even, triangulated topology. It is fine for skinning, but would benefit from a retopo pass around the mouth and eye before facial animation.
- The robotic arm is rigid parts, so it can be parented per joint: shoulder, elbow, wrist and finger segments.
- The eyelids, pupil and mouth interior are separate objects, so they are ready for blinks and mouth shapes.
