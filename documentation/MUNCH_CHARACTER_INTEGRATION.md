# Munch character integration (Rodin model)

Munch, the final Rodin character, is now the playable character. He only replaces how the player looks. `PlayerController` is unchanged and still controls movement, speed, heading, collision, camera follow, minimap position and the save/restore snapshot.

## Asset
- **In the game:** `web3d/public/assets/characters/munch/munch_rodin_gameplay_animated.glb`, a byte-identical copy (md5 `b5b2d279…`).
- **Source, untouched:** `characters/munch_rodin/exports/munch_rodin_gameplay_animated.glb`.
- **Model:** 30,000 triangles, 24 bones, one PBR material (base colour, normal, metalness, roughness and emissive maps), 9 clips, 2.81 MB.
- **Orientation:** authored 1.45 m tall with the feet at y = 0, facing +Z. That already matches `PlayerController` (heading 0 = +Z), so no rotation is applied. The visual scale (1.5× by default) is described below.

## Size (visual scale)
- **Default:** Munch is shown at **1.5×**, about **2.18 m** tall; the GLB is authored at 1.45 m. The scale sits on the model node inside the player entity (`MunchCharacter.setScale`). The GLB origin is between the feet, so scaling keeps him grounded at every size, and the player position and pivot never move.
- **Untouched:** the GLB, skeleton, clips, controller speeds, the 0.35 m collision radius, interaction distance and the camera.
- **Other adjustments:**
  - The default Eating grip size follows the scale.
  - The see-through sample heights for things in front of the player (`CharacterOcclusion.heightScale`) follow Munch's height, so his head is also checked.
- **Developer presets:** 1.25×, 1.5×, 1.75× and 2.0×, plus Reset, are in the dev panel's CHARACTER SIZE section. Selections apply immediately, are in memory only, are never saved, and reset to 1.5× on reload. To change the default permanently, edit `MUNCH_DEFAULT_SCALE` in `src/player/MunchCharacter.ts`.
- **Known effect:** the collision radius stays 0.35 m while the body is now about 1.56 m wide at 1.5×. Munch can therefore visually overlap walls, kerbs and lamp posts when he presses against them. Physics was deliberately not changed; enlarging the radius would also narrow some paths (see COLLISION.md).

## Code
| File | Role |
|---|---|
| `src/player/MunchCharacter.ts` | Loads the GLB once per `Game`, implements `CharacterView` and the gameplay animation API, adds a Munch-only reflection map, and handles day/night |
| `src/player/MunchAnimator.ts` | Reusable animation controller: one `AnimationMixer`, one reusable action per clip, crossfade table, one-shots, sequences, clip-time markers, movement hysteresis |
| `src/player/HandAttachment.ts` | Attaches items to the `hand.L` bone and undoes it exactly |
| `src/player/MunchDevPanel.ts` | Developer-only preview panel |
| `src/player/Character.ts` | Adds the optional `setLighting` / `setMovementConfig` hooks, the `CharacterAnimations` interface and the `NO_ANIMATIONS` fallback |
| `src/core/Game.ts` | Loads Munch (falls back to the placeholder), passes night to him, exposes `game.characterAnimations`, adds `munch` to `window.__mmc`, disposes him |
| `tests/munch-character.mjs`, `tests/munch-screenshots.mjs` | Browser test and visual captures |

### Loading
`Game.load()` loads the city, then calls `loadCharacter()`, which uses `GLTFLoader`. If the request or parse fails:
- it logs `[Munch] could not load the character GLB; using the placeholder character instead.`;
- the old `PlaceholderCharacter` capsule is used instead, and movement, camera, minimap and pause all keep working;
- `game.characterAnimations` becomes a safe no-op.

## How animation is chosen
- **Movement.** `PlayerController` passes its real ground speed to `MunchCharacter.update(dt, speed)` every frame. The animator picks Idle, Walk or Run with hysteresis:

  | Change | Threshold |
  |---|---|
  | Idle → Walk | above 0.30 m/s |
  | Walk → Idle | below 0.12 m/s |
  | Walk → Run | above walk speed + 0.6 m/s |
  | Run → Walk | below walk speed + 0.2 m/s |

  Run comes from the existing Shift mechanic, through speed rather than the key. A clip is never restarted while it is already playing.
- **Crossfades:**

  | Transition | Fade |
  |---|---|
  | Idle ↔ Walk, Walk ↔ Run | 0.20 s |
  | Walk → Idle, Thinking ↔ Idle, Eating → Happy / CoughPuke, Confused → Idle | 0.25 s |
  | CoughPuke → Idle | 0.30 s |
  | Anything else | 0.25 s |
- **Gameplay clips** play over movement. One-shots use `LoopOnce` with `clampWhenFinished`, and completion comes from the mixer's `finished` event (no timers). When one finishes, Munch fades back to whatever his movement state is.
- **Moving always wins.** Starting to move cancels any gameplay clip or sequence, and their promises resolve `false`.
- **Pause.** The mixer only advances inside the player update, which the game skips while paused, so animation freezes with the game.
- **No root motion.** All clips are in place; the model never moves its parent.

## Gameplay API (for the upcoming decision flow)
```ts
const anim = game.characterAnimations;            // MunchCharacter, or a no-op if the placeholder is in use
anim.playIdle();
await anim.playThinking();                        // loops until something else plays
await anim.playEating({ item, onConsumed });      // true when finished, false if interrupted
await anim.playHappy();                           // once by default; { loop: true } to loop
await anim.playCoughPuke();
await anim.playConfused();
await anim.playOutcome('correct-eat', { item, think: 2 });   // Thinking → Eating → Happy → Idle
//                     'incorrect-eat'     Thinking → Eating → CoughPuke → Idle
//                     'correct-reject'    Thinking → Happy → Idle
//                     'incorrect-reject'  Thinking → Confused → Idle
anim.stopAnimation();
munch.playSequence(['Eating', { clip: 'Happy', loop: true, duration: 3 }]);   // any custom order
```
These only animate. They never touch scores, sessions, training data or saves.

### Food attachment
`playEating({ item })` handles the hand automatically. It uses clip-time markers rather than timers:
1. **0.33 s:** the item is attached to `hand.L` with the default grip (offset `[0, 0.11, 0.03]` in bone space, scaled so its largest side is 0.16 m).
2. **1.20 s:** the item is hidden and returned to its original parent, and `onConsumed(item)` is called.

You can pass `grip: { offset, rotation, fitSize, preserveWorld }` to change the hold. If Eating is interrupted, the item goes back to its original parent with its original transform and visibility. The skeleton is never changed, and nothing stays in the hand. `munch.hand` (a `HandAttachment`) can also be used directly.

## Developer animation panel
- **Where it exists:** only in `npm run dev`, or in any build opened with `?devAnim=1`.
- **Opening it:** it is always hidden at first. Press the **backquote key (`)**, or Ctrl+Shift+A, to show or hide it.
- **What it does:**
  - one button per clip, including optional Jump;
  - Stop, Return to Idle, and a loop toggle;
  - a live readout of the clip name, duration and whether it loops;
  - Correct Eat, Incorrect Eat, Correct Reject and Incorrect Reject buttons, which use a temporary test apple.
- **Safety:** buttons give keyboard focus back to the game straight away. The panel sits below the game's UI layers and touches no game state.

## Lighting
- The city has no environment map, so Munch's metal would look black. Only his own material gets a small neutral room reflection (`RoomEnvironment` through PMREM, about 0.55 intensity in daylight); the city's lights, background and materials are untouched.
- At night (N key) the reflection drops to 0.12 and the emissive eye is raised slightly, so he doesn't look lit in the dark while the cyan eye stays visible.
- Munch casts a shadow only on presets with shadows enabled (Medium and High). He doesn't receive shadows, which avoids self-shadow acne at his scale.

## Reverting to the old character
- **For one session:** open the game with `?character=placeholder`.
- **Permanently:** in `Game.loadCharacter()`, return `new PlaceholderCharacter()`.

No old assets were deleted. A pre-change backup is in `backups/pre_munch_rodin_integration_*/`.

## Known limitations
- **Foot sliding.** The game moves the player at 4 m/s walking and 7 m/s running, which is very fast for a 1.45 m character with short legs. Matching foot speed exactly would need about 10× playback, so Walk plays at 1.2–1.75× and Run at 1.15–1.5×, and some sliding remains. Lowering the walk speed (to about 2 m/s) would fix this, but that is a gameplay change and was not made.
- **No jaw.** The mouth is sculpted open, so eating and coughing are shown with the body. Puke effects and sound are still to be added.
- **One GLB load per `Game`.** Changing the quality preset rebuilds the whole scene (city included) by design, so the GLB is fetched again. The browser cache normally serves it.
- **Frame rate not measured on a real GPU.** Automated tests ran in headless Chromium with software rendering, which is far slower than real hardware.
