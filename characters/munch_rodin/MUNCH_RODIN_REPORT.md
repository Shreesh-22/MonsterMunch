# Munch (Rodin): optimization, rig and animation report

Workspace: `characters/munch_rodin/`. Nothing outside it was changed: v03 and v04, the city, the exports and web3d are all untouched.

## Files
| What | Where |
|---|---|
| Original ZIP contents (unchanged) | `source/base_basic_pbr.glb` (md5 96a4b131…), `source/texture_emissive.png` (pixel-identical to the ZIP) |
| 1. Original imported project | `blender/Munch_Rodin_00_original.blend` (model untouched). `01_inspect.blend` is an inspection copy with lights and camera. |
| 2. Optimized project | `blender/Munch_Rodin_02_optimized.blend`: `Munch_HP` (500k, scaled) + `Munch_LP` (30k) + baked normal |
| 3. Rigged and animated project | `blender/Munch_Rodin_03_rigged_animated.blend` |
| 4. Final GLB | `exports/munch_rodin_animated.glb` (**2.75 MB**) |
| 5. Comparison renders | `renders/Munch_Rodin_original_vs_optimized.png`, `renders/compare/*` |
| Animation previews | `renders/munch_{idle,walk,run,jump}.gif` (rendered in Three.js), `renders/sheet_*.png` (Blender frames for all 7 clips), `renders/threejs_check.png` |
| Scripts | `scripts/rodin_rig_final.py`, `scripts/rodin_anim_final.py` |
| Baked texture | `blender/textures/munch_normal_baked.png` |

## Inspection
- **Source:** one mesh, 500,000 triangles (250k unique vertices after merging the UV-seam duplicates). It is **watertight and manifold**, with a single connected component.
- **Material:** one PBR material with 2048 px textures: diffuse, normal and metal/roughness, plus a separate emissive map that the GLB did not connect.
- **Limbs:** both arms and both legs are clearly separated from the torso, so they can be rigged.
- **Body parts:** the organic and mechanical parts are fused into one surface. They are told apart from the diffuse texture: teal or cream is organic, grey, dark or orange is mechanical.
- **Limitation:** the **mouth is sculpted open with no separate jaw**. Opening and closing it would need new jaw geometry, which would change the design, so I didn't do it.

## Optimization
- The model was scaled to **1.45 m** (the established Munch game height), with the origin between the feet.
- **Reduction:** the duplicate vertices were merged, then a quadric-collapse decimation took it to **30,000 triangles**. Rodin's UV atlas survives this, so the original diffuse, metal/roughness and emissive textures map 1:1.
- **Normal map:** I baked a new tangent-space map from the 500k high-poly mesh onto the 30k mesh (Cycles, 2048 px, 16 px margin). It carries both the lost geometry and the original normal detail.
- **Emissive:** connected for the cyan eye and accent lights; it exports as an emissive texture.
- **Result:** in the identical-camera comparison (front, 3/4, back) the two are effectively indistinguishable. **30k is enough, so no larger budget is needed.**

## Rig (24 bones)
- **Bones:**
  - root, pelvis, spine, chest, neck, head
  - for each arm: shoulder, upper arm, forearm, hand
  - for each leg: thigh, shin, foot
  - controls: `ik_foot.L/R` and `pole_knee.L/R`
- **Legs:** two-bone IK keeps the feet planted during crouches and walking. The IK is baked into the exported animation, so Three.js needs no IK.
- **Weights (procedural):**
  - **Organic areas:** distance falloff along each limb, blended with the torso and relaxed over the surface for soft fur deformation.
  - **Mechanical areas:** every texel the texture reads as metal, on the robotic arm and robotic leg, is bound **100 % to a single bone**. The plates and forearm therefore rotate rigidly around the joints instead of bending.
  - **Head:** everything from the jaw up (face plate, eyes, horns) is rigid on the head bone.
- **Checked:** stress poses at ±25–45° show no tears, holes or detached pieces. Some fur stretching remains at the back of the organic leg at extreme angles; it is small at walk and run angles.

## Animations (30 fps, in place, separate named clips)
| Clip | Length | Loop | Notes |
|---|---|---|---|
| Idle | 2.0 s | yes | Breathing, sway, gentle head turn |
| Walk | 0.93 s | yes | Short-legged steps with bob, arm swing and pelvis twist |
| Run | 0.6 s | yes | Longer stride, forward lean, bigger arm pump |
| Jump | 1.47 s | no | Crouch, take-off, airborne tuck, landing absorb, recovery. Height comes from the clip, so the game should not move the character up as well. |
| Happy | 1.33 s | yes | Two small hops with both arms raised and waving |
| Thinking | 3.0 s | yes | Head tilt, organic paw lifts toward the chin, robotic fingers "tap" |
| Eating | 2.4 s | yes | Robotic hand brings food up twice, head dips and chews with small bobs |

All loops close: the maximum bone difference between the first and last frame is 0.0003.

**Eating limitation:** the jaw cannot open (see Inspection), so chewing is shown through head and body motion only. The mouth geometry was left as designed.

## Validation (Three.js r170, headless Chromium)
- **Loads with zero errors:** one SkinnedMesh with 24 bones, 30,000 triangles and 1 material.
- **Textures:** all 5 slots (map, normal, metalness, roughness, emissive) are present at 2048 px. No textures are missing.
- **Clips:** all 7 are present, play independently and loop.
- **Bounds:** 1.04 × 1.45 × 0.79 m, with the feet at y = 0.
- **File size:** 2.75 MB. Textures are JPEG q90; there is no Draco compression yet.

## Notes for game integration (not done yet)
- **Metal looks darker without an environment map:** the browser renderer has no environment map, so metal appears dark. Use `RoomEnvironment` / PMREM, or clamp metalness as the city does.
- **Influences:** some vertices had more than 4 bone influences, and the exporter kept the 4 strongest.
- **Optional size savings:** about 1.5 MB with Draco or meshopt plus KTX2 textures.
- **Fingers:** the robotic fingers are one rigid block with the hand, because they are fused into the mesh. Individual finger motion would need the fingers cut out and re-modelled.
