# Historical UI integration milestone

This document records the previous approved UI milestone. Its session-code, tutorial-to-exploration and training-preview flow has been superseded by [GAME_FLOW.md](GAME_FLOW.md), [SESSION_FOUNDATION.md](SESSION_FOUNDATION.md), and [MINIMAP.md](MINIMAP.md).

# Monster Munch City — Phase 1 UI integration

The application now starts at Main Menu. Loading the city does not start telemetry, gameplay, classification, a timer, or a student account. The approved city remains the decorative background. Play opens the local session form, followed by the tutorial and exploration preview.

## Launch and verification

```sh
cd ~/Documents/Monster_Munch_City/web3d
npm install
npm run dev -- --host localhost --port 5173 --strictPort
```

Open **http://localhost:5173**. If the existing Vite process is already running on that port, use it. Production: `npm run build`, then `npm run preview` (normally http://localhost:4173). TypeScript alone: `npx tsc --noEmit`.

The browser test uses Playwright as a development-only external runner; it adds no application dependency:

```sh
npm install --prefix /tmp/mmc-browser-check playwright
/tmp/mmc-browser-check/node_modules/.bin/playwright install chromium
MMC_PLAYWRIGHT_MODULE=/tmp/mmc-browser-check/node_modules/playwright/index.mjs \
  node tests/ui-integration.mjs
```

Set `MMC_TEST_URL=http://localhost:4173` to test the built preview. Captures and the report are in `documentation/screenshots/`. Test fixture data is supplied only by the test runner and never ships in the app.

## Files and component architecture

- Original kit extracted from `mmc-ui-kit.zip` into `ui-design/mmc-ui/`; its showcase does not replace the game page.
- `web3d/src/ui/components/`: original 38 HTML snippets, imported as static raw templates through Vite.
- `tokens.css`, `mmc-ui.css`, `icons.ts`, `mmc-ui.ts`: approved tokens, component styles, inline SVGs, and vanilla runtime. The integrated runtime has one correction: register Settings before recursively initializing its children.
- `templates.ts`: mount reusable menu, tutorial, Settings, Pause, HUD, training, completion, results, and dialogue markup once. Replace showcase sample counts, achievements, scores, and interaction instructions with truthful empty states and the actual controls. Only needed snippets mount; showcase variants remain reusable source.
- `Application.ts`: route kit events, manage focus and input, retain local session draft, apply preferences, and expose typed gameplay UI methods.
- `StateManager.ts`: typed navigation and overlay stack.
- `contracts.ts`: session, training, feedback, completion, results, HUD, and dialogue contracts.
- `preferences.ts`: validate and persist non-sensitive preferences; ignore unknown keys and invalid values.
- `application.css`: DOM layer positioning, session fields, viewport layouts, transitions, and text scaling using approved tokens.
- `main.ts`: initialize one game view and application; load assets before enabling exploration.
- `core/Game.ts`: input gate, FPS render cap independent of simulation updates, quality view snapshot/restore/disposal, preview position reset; no automatic telemetry session.
- `core/Input.ts`: clear held keys when blocking UI opens, ignore UI/editable targets, release on blur, dispose event listeners.
- `world/effects/CarAlarm.ts`: existing horn output gain accepts Sound × Master × Effects. No new audio system. Horns wait for an unlocked audio context.
- `index.html`: retain canvas/loading hosts; replace debug select/help/toast with the kit DOM host.
- `tests/ui-integration.mjs`: browser interactions, supplied contract fixtures, and screenshots.

Source/configuration backup: `backups/pre_ui_20261011_173622/web3d/`. `asset-hashes.json` alongside it records protected export hashes. Existing full-city backups are untouched. No Blender, GLB, terrain, road, district, collision, asset manifest, or loader changes were made.

## State management

```mermaid
stateDiagram-v2
    [*] --> MAIN_MENU
    MAIN_MENU --> SESSION_SETUP: Play
    SESSION_SETUP --> MAIN_MENU: Back
    SESSION_SETUP --> TUTORIAL: valid local fields
    TUTORIAL --> SESSION_SETUP: close / Escape
    TUTORIAL --> EXPLORATION: Finish / Skip
    MAIN_MENU --> STUDENT_DASHBOARD: Coming Soon
    EXPLORATION --> TRAINING: labeled UI preview
    TRAINING --> EXPLORATION: Back
    TRAINING --> TRAINING_COMPLETE: future real completion
    TRAINING_COMPLETE --> MAIN_GAME: future gameplay controller
    MAIN_GAME --> RESULTS: future real results
    RESULTS --> ASSESSMENT: future assessment controller
    ASSESSMENT --> STUDENT_DASHBOARD: future progress controller
```

`navigate` validates the transition graph. Main Menu is reachable from any screen. `open`/`close` push/pop temporary overlays (`PAUSED`, `SETTINGS`, help `TUTORIAL`, `DIALOGUE`). Screen navigation clears overlays. `snapshot` exposes the underlying screen, overlay list, visible state, and input eligibility. Subscribers update visibility only on state changes.

Pause → Settings → close returns to Pause, and Resume returns to the same exploration/gameplay state and position. Tutorial opened from Help returns to its caller; the session tutorial enters exploration. Future flow is a typed graph, not automatic gameplay advancement. Only exploration and future Main Game allow movement; training classification accepts mouse input and 1/2 when a real item is supplied.

## Input and focus

Blocking screens disable movement and Q/E/N/G shortcuts. Held movement keys clear at state transitions. Inputs, buttons, editable elements, and the UI layer never act as game input. Normal Arrow/Space navigation works in the kit. Modals trap Tab, remember the invoking element, and restore focus on close; underlying layers are inert. Blur/hidden-page automatically pauses exploration. Escape discards Settings drafts, closes the top overlay, pauses exploration/training, backs out of the session tutorial, or returns placeholder screens to Main Menu.

## Settings integration

All five tabs use the original Settings controller, draft state, Apply, Reset, and close/discard behavior. Reset edits the draft and requires Apply. Cancel and Escape discard drafts. Preferences use `mmc.preferences` and the existing `mmc.quality`; fullscreen is actual browser state and is not persisted.

| Setting | Implementation |
| --- | --- |
| Low / Medium / High | Existing preset constants, LOD, batching, material types, shadows, fountain, vegetation, water, lamps, and ocean behavior |
| 30 / 60 / Max FPS | Cap render calls; simulation/environment updates continue independently with the existing timestep behavior; the FPS counter uses wall time rather than the clamped simulation timestep |
| Show FPS | Existing measured performance overlay |
| Fullscreen | Browser fullscreen request/exit; report rejection and synchronize actual state |
| Sound / Master / Effects | Existing WebAudio horns only; multiplied output volume |
| Music | Disabled and marked unavailable |
| Hints | Hide/show preview control hints and gate `showHint` |
| Text speed | Disabled and marked unavailable; text currently appears in full |
| Reduce motion | Original kit flag plus lightweight screen transitions; does not alter approved environmental effects |
| Text size | Scale reading text and field/setting labels; responsive panels remain scrollable |
| Controls | WASD/arrows, Shift, Q/E, N, G, Escape; no invented pickup/backpack controls |

Normal screen and overlay transitions never reload the scene. Quality is the explicit exception: the existing presets choose geometry LOD and merged/instanced batching during loading, and MSAA requires a renderer created with its chosen setting. Changing quality recreates that view using the unchanged loader, retains application/session state and camera/player position, and does not reload the page. Old view resources and input listeners are disposed. A loading scrim blocks interaction during this operation. This replaces the original full-page quality reload.

## Session and future server integration

`LocalSessionDraft { displayName, sessionCode }` remains in memory and in the mounted form during navigation. Validation checks display name length (2–32) and code syntax (3–16 alphanumerics/hyphens); it does **not** verify a classroom code. Use names such as Anonymous Explorer and a local code such as LOCAL. `SessionContext` carries `mode: 'local-preview'` and `verified: false` explicitly. No names or codes go into localStorage, telemetry, URLs, permanent accounts, or network requests. Reload clears this draft. Exit clears the active preview context while preserving form values in the current application session.

A future server adapter should validate classroom membership and return a verified session contract before gameplay. It should replace the local Continue handoff; UI code should not contain credentials. The existing telemetry sink remains separate and inactive at startup. No Supabase client, authentication, database records, or final classifier orchestration were added.

## Gameplay event contracts

Use the `Application` instance (`window.__mmcUI` for local development inspection) or import its typed methods from a future controller:

| API | Purpose |
| --- | --- |
| `setTraining(TrainingView)` | Supply current item and actual progress; null item keeps classification disabled; missing image keeps Item Image placeholder |
| `onClassification(ClassificationEvent)` | Receives item ID and `food` / `non-food`; does not run a classifier or award points |
| `setTrainingCompletion(TrainingCompletion)` | Render supplied example count and completion status |
| `showTrainingCompletion()` | Require real completed data before navigating |
| `setResults(ResultsData \| null)` | Render supplied score, accuracy percent, correct/incorrect counts, stars 0–3, and completion status; null restores empty state |
| `updateHud(HudData)` | Supply objective/instructions and optional remaining seconds/score; hide numerical chips until actual Main Game data exists |
| `showDialogue(DialogueData)` | Blocking portrait-placeholder dialogue with Continue callback; restore caller on dismiss |
| `showHint(message)` | Preference-aware hint notification |
| `notify(message, tone)` | Kit dismissible toast |
| `showFeedback(FeedbackEvent)` | Supplied correct/incorrect pill and toast; no invented score delta |

Classification and result data remain owned by future gameplay systems. HUD methods should be called when data changes, with timer updates at most once per second; they do not allocate per render frame. The current preview supplies no item dataset or prediction results. Training completion's gameplay Continue remains disabled until the future controller exists; Back returns to exploration. Assessment and Dashboard show Coming Soon without questions or student statistics.

## Verification and limits

TypeScript and production build passed. The browser suite passed **48 checks with zero console errors**. Six additional layout checks cover both viewports and 150% text. The reports and desktop/mobile screenshots record interaction validation. Protected asset checksums: **44 files checked, zero changed**.

A deterministic 960×600 Medium-preset frame at t=2 compared the timestamped source backup against the integrated build:

| Metric | Before | After |
| --- | ---: | ---: |
| Draw calls | 353 | 353 |
| Visible triangles | 645,617 | 645,617 |
| Geometries | 488 | 488 |
| Textures | 3 | 3 |
| Districts | 9 | 9 |
| Automatic alarm cars | 3 | 3 |

See `screenshots/performance-comparison.json`. Chromium uses **SwiftShader software WebGL**. Real GPU benchmarking is unavailable in this test environment; hardware FPS and classroom-device performance remain unverified. The app retains the measured FPS overlay for hardware checks. Fonts use the kit's Google Fonts import and fall back if blocked; self-hosting instructions remain in the kit INTEGRATION.md. No new production dependencies were added.

Main Game, final training mechanics, item assets, real results, educational assessment, student progress, authentication, and Supabase remain intentionally unimplemented. The kit’s narrow Settings pane scrolls independently of its footer; the FPS readout stays below blocking panels. Prototype restarting resets only player position; there is no implemented level, gameplay timer, or score to reset. City animations and automatic alarms continue as decorative environmental systems under menus and Pause; gameplay input is paused.

## Screenshot gallery

| Screen | Desktop | Smaller viewport (390×844) |
| --- | --- | --- |
| Main Menu | [Main Menu](screenshots/main-menu.png) | [Main Menu mobile](screenshots/main-menu-mobile.png) |
| Session Setup | [Session Setup](screenshots/session-setup.png) | [Session Setup mobile](screenshots/session-setup-mobile.png) |
| Settings | [Settings](screenshots/settings.png) | [Settings mobile](screenshots/settings-mobile.png) |
| Tutorial | [Tutorial](screenshots/tutorial.png) | [Tutorial mobile](screenshots/tutorial-mobile.png) |
| Gameplay HUD | [Gameplay HUD](screenshots/gameplay-hud.png) | [Gameplay HUD mobile](screenshots/gameplay-hud-mobile.png) |
| Pause Menu | [Pause Menu](screenshots/pause-menu.png) | [Pause Menu mobile](screenshots/pause-menu-mobile.png) |

Additional captures: [Training UI preview](screenshots/training-preview.png), [Dialogue](screenshots/dialogue.png). [Browser verification report](screenshots/verification.json).

Supplemental checks: `tests/ui-layout.mjs` refreshes captures and checks viewport/footer geometry at 100% and 150% text; `tests/fps-cap.mjs` isolates cap timing with a lightweight render-call counter. Run these using the same `MMC_PLAYWRIGHT_MODULE` and `MMC_TEST_URL` environment variables as the main suite. Their reports are [layout-verification.json](screenshots/layout-verification.json) and [fps-verification.json](screenshots/fps-verification.json); the latter is a timing correctness test, not a GPU benchmark.
