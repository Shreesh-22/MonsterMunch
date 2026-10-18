# Final gameplay cleanup and cinematic decision camera (Oct 2026)

## 1. Direction arrows always bright cyan

There were two root causes, both in `web3d/src/world/RouteVisuals.ts`.

- **Draw-order flip.** Each arrow and trail chevron is a dark outline mesh with a cyan fill mesh on top. Both are transparent and both had the same `renderOrder`, so three.js ordered them by depth (bounding-sphere centre). That order flipped as the camera moved, and the dark outline was sometimes painted over the cyan. The result was dark teal/green arrows. The fill now always draws after its outline: chevrons 4 → 5, ground arrow 6 → 7.
- **Buried arrow.** The ground arrow sits 2 m from Munch but used Munch's foot height. Next to a kerb or a lawn, the ground there is higher, so the arrow was partly or fully under the surface. It now sits on the ground height at its own position.
- **Colour:** the fill stays unlit (`MeshBasicMaterial`) and not tone-mapped. It is now also not fogged, so camera distance can't wash it out. The colour (`#3ff0ff`), shapes, positions, directions, pulse and navigation are unchanged.

## 2. One decision interface

The bottom encounter panel is now hidden while the decision runs:

- the thinking moment
- the five title-card stages
- Replay
- the decision summary
- the required clue review

Its keyboard actions stay active, so Space still drives exactly one control (the existing key latch prevents double actions). The thought bubble shows the only Skip, now with a **Space** keycap. The summary panel shows **See the clues**, and the clue panel shows **Back** and **Continue**, still locked for 3 s. The mandatory review is unchanged. The practice tutorial's "Start challenge" panel is unchanged.

The flag is `hidden` on `EncounterPromptView` (`contracts.ts`), applied in `Application.setEncounterPrompt` and set in `ItemEncounterSystem.refreshPrompt`.

## 3. Item discovery

The panel now shows only the item name and **Inspect [Space]**; "You found an item! Show it to Munch." is gone. The empty text line is hidden, and detection and interaction are unchanged. The practice item keeps its one tutorial instruction.

## 4. Local leaderboard shows the entered name

`Leaderboard.submit(…, displayName)` stores the name the player typed: first + last name, exact spelling and capitals, outer spaces trimmed, repeated inner spaces collapsed. `ItemIntegration.renderResults` passes the current session's name.

- **Replay:** Play Again uses the same session, so the name stays the same.
- **Separate players:** each player has their own session, so they get separate entries.
- **Old entries:** existing entries still show their old pseudonyms.
- **No name:** a session with no name (nickname collection off) still gets a generated pseudonym, never an empty name.
- **Privacy:**
  - The global leaderboard is unchanged: it still publishes only "First L." through its own rules, and stays off by default.
  - The research journal and item store still hold no names.
  - Nothing is uploaded, and Supabase is untouched.

## 5–7. Cinematic decision camera

The new file is `web3d/src/core/CinematicCamera.ts`. It is hooked up in `Game.ts` and `ItemEncounterSystem.ts`.

- **Seamless start:**
  - The gameplay camera is orthographic and is never modified, so zoom, follow and controls come back exactly as they were.
  - When Inspect is chosen, a perspective camera starts 420 m away along the same isometric direction. Its field of view frames exactly the same visible height, so the switch can't be seen.
- **The move (1.0 s, ease-in-out):**
  - Yaw and pitch are interpolated separately: no pass through straight-down, no roll, shortest way round.
  - Pitch drops late, so the camera stays above the rooftops and comes down to eye level at the end.
  - Distance and visible height shrink geometrically, and the field of view follows from both. The camera travels through the world; it doesn't zoom.
- **Framing:**
  - The camera finishes in front of Munch, using his actual heading.
  - It sits 12 m away at 10° above his face, looking at his upper body and face.
  - On wide screens Munch sits slightly left of centre so the thought bubble on the right stays clear.
- **Obstacles:**
  - Before moving, a ray from Munch toward the planned camera position checks the city and the encounter items.
  - If the view is blocked, it tries ±25°, ±50° and ±80° off his facing.
  - As a last resort it moves closer, but never nearer than 0.9 × Munch's height (outside his body).
- **Timing:**
  - The camera starts moving the moment Inspect is chosen.
  - The KNN thought bubble starts when the camera arrives: the 0.8 s "thinking" beat now waits up to the 1.0 s arrival.
  - The 19.8 s five-stage sequence, the clue review and the 180 s timer are unchanged. The timer keeps running through the camera moves.
- **Return:** when the encounter ends (after the required review), or is aborted, the same path plays in reverse in 1.0 s. It ends on the live gameplay framing, then hands back to the orthographic camera.
- **Edge cases:**
  - **No stacking:** repeated enter/exit calls never stack a second transition.
  - **Pause:** freezes a move in progress.
  - **Results:** a return finishes behind the Results screen.
  - **New round:** Play Again or a restored session snaps straight back to the gameplay camera.
  - **Window resize:** the aspect ratio is read every frame.
  - **Time up mid-decision:** the camera stays on Munch until the required review is done, then returns.
- **Other systems:** building fade-out (occlusion), shadows and the audio listener use whichever camera is rendering. Munch never moves for the camera.

## Tests

| Suite | Result |
| --- | --- |
| Unit: `tests/final-cleanup.test.mjs` (new, 6 tests) | Passed |
| Unit: `npm test` | 140/140 |
| Browser: `tests/final-cleanup-browser.mjs` (new) | See the completion report |
| Updated to the new rules: `ux-phase3-browser`, `ux-phase2-browser`, `challenge-browser`, `knn-browser`, `tutorial-browser` | Updated |

The new browser suite covers:

- the arrows (draw order, unlit, unfogged, plus on-screen cyan pixels at unobstructed spots)
- the name-only discovery panel
- a single Skip, See the clues and Continue, with the bottom panel hidden
- Space acting once
- the clue lock
- the camera: starts on Inspect, the bubble waits, arrives in about 1 s, frontal close-up from two locations, returns in about 1 s
- the timer running throughout
- time running out mid-decision, ending in Results
- the entered name on the local board, and no name in the global queue
- Play Again on the normal camera at 3:00
- a second player getting a separate entry

The knn-browser and tutorial-browser updates also fix checks that were left behind by the earlier title-card and 3-minute changes. Those suites hadn't been run after those changes.

Screenshots: `documentation/screenshots/final-cleanup/`.
