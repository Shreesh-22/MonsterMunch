# Game flow correction

The initial screen on every load/refresh is Main Menu, with Student Name, Play, Leaderboard and Settings. The city loads once behind the UI; movement is disabled under every screen/overlay. Enter submits the trimmed required name. Typing a saved nickname also checks for returning adventures: one match shows Welcome back!, Continue Adventure and New Adventure instead of Play. All menu actions use matching large-button sizing; duplicate names keep Continue unavailable with a friendly explanation. New Adventure always creates a separate ID and never overwrites an older adventure. Session-code setup and the menu dashboard/help links are removed; dashboard source remains available for future integration.

Normal progression is **Main Menu → Tutorial → Training → Training Complete → Main Game**. The production student journey stops at Training Lab: real training scenarios and completion logic are not implemented. No production student control completes training or enters gameplay. In Vite development only, and only when the URL contains `?devSkip`, a temporary DEV: SKIP TO CITY control enters Main Game without changing checkpoints or completion flags. Plain `npm run dev` shows the student experience, with no skip control. Exploration remains a future completed-session state, used by isolated browser fixtures to verify the minimap.

`TutorialController.ts` owns the approved tutorial's four pages. Steps/dots are indicators, Previous is disabled initially, and Next becomes Finish only on the last page. There is no Skip or early Finish. Escape may return to Menu, but leaves the tutorial checkpoint incomplete. Finish saves tutorial completion before entering Training without reloading the city. Help opened from gameplay resets the tutorial and returns to its caller after Finish without altering progression.

`StateManager.ts` validates transitions and gates Training on tutorial completion and Training Complete/Main Game/Exploration/Results on both completion flags. Resume starts at Menu and uses the same gates. Settings and Pause use a caller-preserving overlay stack. Main Menu exits preserve saved checkpoints. HUD/minimap hide under overlays; input resumes only when all blocking layers close.

## Real training integration

- `Application.setTraining(TrainingView)`: render the real item, optional image, instruction and progress. Null items disable classification; absent images retain the approved placeholder.
- `onClassification(ClassificationEvent)`: receives item ID and Food/Non-Food choice; the future training controller owns validation, scenario ordering and learning.
- `showFeedback(FeedbackEvent)`: show supplied feedback; no predictions are generated here.
- `setTrainingCompletion(TrainingCompletion)`: render supplied completion data. Does not mark persistence complete.
- `await showTrainingCompletion()`: requires the Training stage, a tutorial-complete active session, completed=true and a positive integer actual example count. Persists Training Complete before navigation. The student can then Continue into Main Game, which saves that checkpoint.
- `updateHud`, `setResults`, `setMapMarkers`: typed future data interfaces. No default dataset, scores, rankings, food locations or timer is seeded.

Leaderboard displays Coming Soon with Back. Supabase, ML, final character/artwork, item placement, assessment questions and actual training/main-game controllers remain unfinished by design.

## Verification

`npm --prefix web3d run build` runs TypeScript checking and the production build. `web3d/tests/game-flow.mjs` checks menu, validation, Enter, tutorial sequence, Training, refresh/resume, duplicate identities, overlay restoration, guarded gameplay, coordinate mapping, heading, actual keyboard movement and responsive overlap. Run with Playwright installed externally:

```sh
MMC_PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs node web3d/tests/game-flow.mjs
```

Serve the production build on 127.0.0.1:4173 first. Future completed progress is created only inside the isolated test browser to exercise the otherwise unavailable gameplay HUD. No fixture data ships. Screenshots and report are in [screenshots/game-flow](screenshots/game-flow/). Historical tests/screenshots in the UI integration milestone describe the superseded session-preview flow.

Browser rendering uses Chromium software WebGL, so this is functional verification, not a real GPU FPS benchmark. Renderer counts remain 353 calls, 645,617 triangles and 488 geometries; no second renderer is added. Protected asset hashes were compared with `backups/pre_game_flow_20261011_182341/protected-hashes.json`. City meshes, exports, Blender files, collision assets, UI tokens and CarAlarm.ts remain unchanged.

## Temporary development access

`import.meta.env.DEV && devFlag('devSkip')` (see `src/core/devFlags.ts`) gates the Training button, action listener and state callback. Both are required: a dev build and the explicit `?devSkip` URL flag. Production builds eliminate the button/action registration and cannot call `state.developmentSkip`, even with the flag. There is no keyboard shortcut. (Before 2026-10-13 the control was gated by the dev build alone, so it appeared for anyone running `npm run dev`; that was the reported "Skip" bug.) The callback only works in Training after legitimate tutorial completion with no blocking overlays. It grants in-memory city navigation only, preserves the current session/name/tutorial flag, and never writes a save, marks training complete, supplies results or awards points. Returning to Menu clears that access; refresh starts at Menu and resumes the legitimate unfinished checkpoint. Settings and Pause still preserve the city caller. Remove this temporary tool when real training is available.

See [SPATIAL_AUDIO.md](SPATIAL_AUDIO.md) for the current horn implementation and manual checks. The former requirement to leave car audio untouched applied to the preceding milestone; this targeted milestone intentionally replaces global routing with spatial attenuation while preserving the sound and schedule.
