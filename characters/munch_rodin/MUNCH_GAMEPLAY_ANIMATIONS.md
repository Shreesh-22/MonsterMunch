# Munch gameplay animations (v04)

## Files
- **Blender:** `characters/munch_rodin/blender/Munch_Rodin_04_gameplay_animations.blend`
- **GLB:** `characters/munch_rodin/exports/munch_rodin_gameplay_animated.glb`, 2.81 MB (2,809,440 bytes)
- **Unchanged:** `munch_rodin_animated.glb` and `Munch_Rodin_03_rigged_animated.blend`, so the original clips are kept, including the original Eating, Thinking and Happy.
- **Scripts:** `scripts/rodin_gameplay_anim_final.py` (the clips), plus the earlier `rodin_anim_final.py` and `rodin_rig_final.py`.
- **Previews:**
  - `renders/munch_gameplay_{eating,coughpuke,confused,happy,thinking}.gif`, rendered in Three.js
  - `renders/sheet_gameplay_*.png`, Blender key-frame strips

## Model (unchanged)
30,000 triangles, the same 24-bone skeleton, 1 PBR material with 5 texture slots including the emissive eye, and 1.45 m tall.

## Clips (30 fps)
| Clip | Duration | Loops | Purpose |
|---|---|---|---|
| Idle | 2.00 s | yes | Neutral |
| Walk | 0.93 s | yes | In place |
| Run | 0.60 s | yes | In place |
| Thinking | 2.00 s | yes | **New seamless loop.** Held "hmm" pose: head tilt, paw toward chin, finger tap |
| Eating | 2.80 s | no | **Rewritten one-shot**, see below |
| Happy | 1.60 s | yes, or play once | Arms ease in and out, so it starts and ends neutral |
| CoughPuke | 2.70 s | no | **New**: wrong item eaten |
| Confused | 2.70 s | no | **New**: food wrongly rejected |
| Jump | 1.47 s | no | Optional, kept from before |

- **Eating:**
  1. Notices the item (head turns and dips toward the robotic hand).
  2. The robotic hand brings it up.
  3. The head leans in for a bite.
  4. Four chew bobs (head and shoulders) while the arm returns to rest.
  5. Swallow: chin down, then a small satisfied lift.
  6. Neutral.

  It is pure joint rotation, so the mechanical arm is never stretched. No object is attached; Three.js should parent the item to the `hand.L` bone during frames 10–36 (0.33–1.2 s).
- **CoughPuke:** follows the requested timing (freeze, realise, two coughs, gag lean, spit, head shake, recover).
  - The organic paw comes up to the mouth during the coughs.
  - The robotic arm follows a few frames later.
  - The feet stay planted.
- **Confused:**
  1. Head pulls back and the shoulders lift.
  2. Head tilts toward the organic side.
  3. Three scratch motions with the organic paw up beside the head.
  4. Slump, then straighten up to neutral.

## Three.js r170 validation (headless Chromium, SwiftShader)
1. **Loading:** no errors and no console messages. One SkinnedMesh, 24 bones, 30,000 triangles.
2. **Textures:** all 5 slots are present at 2048 px (map, normal, metalness, roughness, emissive). No textures are missing.
3. **Clips:** all 9 are present and named.
4. **One-shots:** with `LoopOnce` + `clampWhenFinished`, Eating, CoughPuke, Confused, Happy and Jump each fire `finished` at the end of the clip.
5. **Loop seams:** Idle, Walk, Run, Thinking and Happy all close within 0.0003 (quaternion/position difference between first and last frame).
6. **End poses:** every standing clip starts and ends in the same neutral pose. It is within 12° of Idle's first frame, mostly the Idle arm hang.
7. **Crossfades (0.25 s):** the largest single-frame joint change is 5–12° for Idle↔Thinking/Eating/CoughPuke/Confused and 21° for Eating→Happy, where the hop starts.
   - Idle→Walk and Walk→Run show 42° and 64° on the shins. That matches those clips' own stride speed, so it is not a snap.
8. **Mechanical parts:** they are bound rigidly to their bones and rotate without bending. No tearing appears in the previews.

**Fixed during validation:** in the standing clips the pelvis briefly rose above rest height, which straightened the legs fully and made the leg IK flick the knees (up to 18° in one frame). The pelvis is now capped at rest height in those clips. The largest per-frame change is now on arms and head, under 13°.

## Remaining limitations
- **No jaw.** The mouth is sculpted permanently open. Eating, coughing and chewing are therefore shown through head, neck and shoulder motion. Puke particles, the rejected object and sounds belong in Three.js.
- **Short arms.** The organic arm can't fully reach the top of the head or the mouth. In Confused the scratch happens beside the head and cheek, and in CoughPuke and Thinking the paw comes up toward the mouth or chin rather than covering it.
- **Robotic fingers** move as one rigid block with the hand.
- **Happy** includes small hops that also move the feet. They return exactly to the ground at the end.
