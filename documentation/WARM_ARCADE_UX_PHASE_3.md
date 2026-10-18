# Warm Arcade UX phase 3 (October 2026)

## Overview

This round is targeted work on the installed game, not a rebuild. It covers:
- A slow, one-idea-at-a-time first tutorial decision.
- A **required** clue explanation with a 3-second Continue lock.
- Tutorial cards and the practice panel that only show what is true right now.
- An interactive keycap guide.
- The Results screen reordered.

**Unchanged:**
- The KNN model, its six features, distances, votes and tie-breaking.
- Scoring and the 80-second real-time clock.
- Research recording and exports.
- Save/resume.
- The local leaderboard and the (not yet activated) global leaderboard code.
- Supabase: nothing was touched. Research uploads remain disabled.

## Files changed

**New**
- `web3d/src/items/KnnTutorialStages.ts`: the slow tutorial presentation.
- `web3d/src/ui/KeyboardGuide.ts`: the keycap guide.

**New tests**
- `web3d/tests/phase3.test.mjs`: unit tests.
- `web3d/tests/ux-phase3-browser.mjs`: browser test.

**Documentation:** `documentation/WARM_ARCADE_UX_PHASE_3.md` (this file) and `documentation/screenshots/ux-phase-3/`.

**Changed: game code**
- `web3d/src/items/KnnThoughtBubble.ts`: hosts the tutorial presentation and gains a `tutorial` option.
- `web3d/src/items/PredictionPanel.ts`: views controlled by the encounter system; lock display; "different" clues.
- `web3d/src/items/ItemEncounterSystem.ts`: summary → clues → Continue state machine, 3 s lock, double-press guard, tutorial events, `reviewInFlight`.
- `web3d/src/items/ChallengeController.ts`: time running out during clue review.
- `web3d/src/items/GameplayTutorial.ts`: new "SEE THE CLUES" step; ready only after review, never during a replay.
- `web3d/src/ui/Application.ts`: key repeat/held-key safety and the keyboard guide wired into the existing key handlers.
- `web3d/src/ui/templates.ts`: keyboard guide in place of the text key hint.
- `web3d/src/ui/contracts.ts`: disabled prompt actions.
- `web3d/src/ui/ArcadeScreens.ts`: Results order.

**Changed: styles and config**
- `web3d/src/ui/application.css`: tutorial bubble styles.
- `web3d/src/ui/arcade/integration.css`: guide, tutorial column, practice panel, Results.
- `web3d/package.json`: new test scripts.

**Changed: tests updated to the new intended rules** (each check was confirmed against the brief before changing it)
- `challenge.test.mjs`, `navigation-spawning.test.mjs`, `knn.test.mjs`: the clue review is required.
- `knn-browser.mjs`, `challenge-browser.mjs`, `tutorial-browser.mjs`, `ux-polish-browser.mjs`: Space now opens the clues; Continue after the lock.
- `ux-phase2-browser.mjs`: phase 2's "students can skip the explanation" check is replaced by phase 3's "Space cannot skip it".

## 1. The first tutorial KNN animation

This applies only to the first tutorial (practice) decision and its replays. Challenge decisions keep Fast (about 5 s) and Learning (about 9 s).

**What happens in every stage:**
1. **Clear:** the previous stage's content fades out of the thought bubble. The bubble keeps its place and style; the rest of the screen is untouched.
2. **Title:** a large centred "STEP n / WORD" and one short line, held for 1.7 s.
3. **Rise:** the title moves up into a compact header (0.45 s). Content waits until it has arrived.
4. **Content:** the stage's real content appears one piece at a time.
5. **Observe:** a short pause on the completed stage.

| Stage | Line | Content (all real) |
|---|---|---|
| 1 LOOK | Munch looks at the new item! | The item, its name, then its 5 clues and its size, one at a time (the model's six inputs) |
| 2 REMEMBER | Munch remembers what you taught him! | The student's 10 examples with **their own** Food / Not Food labels, one at a time, in teaching order |
| 3 COMPARE | Munch finds the closest matches! | The item, then the **actual** three nearest neighbours one at a time, each with a link line, real similarity dots and its real most-similar clue |
| 4 VOTE | Each close match gets one vote! | Each neighbour is highlighted and its vote moves into Food or Not Food; totals climb 0 → 1 → 2 → 3 to the real votes |
| 5 DECIDE | Munch makes his prediction! | Final counts, the winning side highlighted, and Munch's actual prediction; then his usual reaction and the summary |

**Exact timing (game seconds):** each stage is 0.25 s clear, 1.7 s title and 0.45 s rise, followed by its content:

| Stage | Content seconds |
|---|---|
| LOOK | 1.6 |
| REMEMBER | 1.7 |
| COMPARE | 1.7 |
| VOTE | 1.5 |
| DECIDE | 1.0 |

The total is **19.5 s**, plus a 0.3 s exit, giving **19.8 s**. Pausing freezes it.

**It costs no challenge time:** the tutorial runs before the 80-second clock exists, and the clock gate is "tutorial".

**Skip** jumps to the real decision with every real vote counted. **Replay** plays the same saved prediction through the same sequence.

**Reduced motion:** no slides, fades or bounces. The phases still play in order, so every stage stays readable.

## 2. The required clue explanation

The flow is: KNN animation → **Screen A, the prediction summary** → **Screen B, the shared clues** → continue playing.

**Screen A (the summary) is unchanged**, except that its main button now reads **"See how Munch compared the clues"** with a Space keycap. **Space opens the clues**; it never skips to the next item. The prompt offers only "See the clues" and Replay.

**Screen B** is the phase 2 view:
- The three real neighbours, each with its image, name and the student's label.
- Six bars from the real per-clue distance.
- "Similar …" tags only where the encoded values support them. Where it helps, a coral "Different …" tag marks the clue that kept that example furthest away (the clue with the lowest real similarity, when it is clearly low).

**Three-second Continue lock:**
- The first time Screen B opens, Continue reads **"Continue in 3… 2… 1…"** in both the panel and the prompt, and is disabled.
- During the lock, Space, repeated presses, clicks and taps do nothing.
- After 3 s it reads **"Continue →"**, and a **fresh** Space press or click continues.
- The countdown runs on game time, so Pause freezes it. It never pauses the challenge clock.
- Back → summary → clues again keeps it unlocked: there is no second wait, and nothing is recorded again.

**Input safety:**
- Key-repeat events never act. Holding Space through the unlock does not advance; a new press is needed.
- Any advancing action within 0.35 s (game time) of the previous step is ignored, which stops double clicks and double taps from skipping two screens.
- A focused button inside the panel keeps Enter and Space for itself (the phase 2 fix).
- Mouse, keyboard and touch all use the same actions.

**Practice:** the tutorial's practice item goes through the same summary → clues → lock → Continue. Only then is the tutorial complete ("YOU'RE READY!" and Start challenge).

## 3–4. Tutorial instructions and the practice panel

**Cards show only the current state:**

| When | Card |
|---|---|
| During the decision and during any replay | WATCH MUNCH THINK |
| On the summary and in the clue review | SEE THE CLUES |
| Only after the clue review is completed | YOU'RE READY! with Start challenge |

"YOU'RE READY!" is hidden again while a replay plays.

**Position (responsive):**
- **Tablet and desktop:** the card sits middle-left, directly above the practice panel. Both are 16 px from the left and the same width (`min(360px, 34vw)`); the card sits above the panel by the panel's measured height + 18 px.
- **Phones:** the card stays bottom-left, beside the controls. The practice panel is centred, 122 px from the bottom, so it clears Munch, the item, Skip Tutorial and the controls.

**The practice panel (encounter prompt, practice variant)** shows the same state as the card:
- During the decision: "Watch Munch think…" with Skip.
- On the summary: See the clues.
- During the lock: Continue in n… (disabled).
- When the tutorial is complete: Replay and Start challenge.

A glitch where its entrance animation briefly re-applied the old centring offset (it flashed 164 px off-screen) was fixed.

**Verified at 1920×1080, 1536×960, 1440×900, 1280×800, 1024×768 and phone:** no overlaps with the minimap, HUD, keyboard guide, thought bubble, Munch or the item. Munch and the item are projected from the real 3D scene.

## 5. Interactive keyboard guide

The keycap guide sits at the bottom centre:
- `[W] [A] [S] [D]` or `[↑] [←] [↓] [→]` — MOVE
- `[Shift]` — RUN
- `[Space]` — its current action
- `[R]` — REPLAY, shown only when a replay is possible
- `[Q] [E]` — ZOOM
- `[M]` — MAP

The keycaps have rounded corners, borders and depth.

**Live feedback:** pressed keys sink and light up while held, and spring back on release. Shift stays lit while held, and arrow keys light their own caps. The guide adds **no listeners of its own**: the game's existing key handlers call `press()` / `release()`, and window blur releases everything. Gameplay input is untouched; the test shows W + Shift still moved Munch.

**Space label:**

| State | Label |
|---|---|
| Near an item | INSPECT |
| During a decision | SKIP |
| On the summary | SEE CLUES |
| During the lock | WAIT 3 / 2 / 1 (dimmed) |
| Unlocked | CONTINUE |
| Tutorial complete | START |

With no Space action, the cap is dimmed.

**Responsive:**
- Compact on smaller laptops.
- Hidden on narrow keyboard windows.
- On touch-only devices it shows an honest note instead of keycaps: "This game needs a keyboard to move Munch. Tap the on-screen buttons for everything else." There is no touch movement control in the game.

The ordinary item prompt now sits just above the guide.

## 6. Results order

1. **Points.**
2. The **Correct / Wrong / Items** row.
3. The compact **Learning Summary**. The brief did not place it; it is kept with the round's own numbers.
4. **TIME'S UP!** (or CHALLENGE COMPLETE!), now a divider with rules on either side.
5. The **leaderboard**, the same width and centred.
6. **Play Again / Main Menu.**

**Fit:** no page scroll at 1920×1080, 1536×960, 1440×900, 1280×800 and 1024×768, and no clipping or horizontal overflow; the phone layout is compact and usable. Checked with this device's board and with an injected global board (no network), so both display modes fit.

## Timer behaviour

**Unchanged:**
- 1:20 of real time, running during decisions, summaries, clue review and replays.
- Pauses only for an explicit Pause, menus, a hidden tab or the tutorial.
- A decision in flight at 0:00 finishes and is scored once.
- The Continue lock never pauses the clock.

**New:** if time runs out **during the summary or the clue review**:
- The timer shows 00:00 and "LAST ITEM".
- The explanation stays open, and the student finishes it, including the lock.
- **Continue** then ends the round and opens Results.
- No new encounter can start.

Older saved rounds keep their own limit.

## Research integrity checks (tests)

**Unchanged:** training labels, neighbours, distances, votes, predictions and scores. The tests compare saved records byte for byte before and after every UI action.

**Never adds a prediction or research record:**
- Replay (logged only as a `ui_action`).
- Opening or reopening the clues.
- Back.
- The lock.
- Repeated presses.

The test checks this as one `prediction_generated` per saved prediction.

**Tutorial (practice) decisions:** they save nothing and record no prediction; tutorial events stay `ui_action` tutorial steps, now including `clues`.

**Exports and other checks:**
- The local JSON/CSV export suite passes.
- Supabase ingestion is still disabled, and the schema is untouched.
- No identity data was added to exports.

## Test results

Run on 17–18 October 2026 in the Linux copy (software rendering, no GPU):

| Check | Result |
|---|---|
| TypeScript, production build | pass |
| Unit + database tests (`npm test`, incl. new `phase3.test.mjs`) | 84/84 |
| **New** UX phase 3 browser (`tests/ux-phase3-browser.mjs`, 7 sizes incl. 1920×1080 and tablet) | 67/67 |
| UX phase 2 browser (updated to the phase 3 rules) | 54/54 |
| UX polish | 52/52 |
| Tutorial | 23/23 |
| Challenge | 35/35 |
| Warm Arcade layout | 39/39 |
| KNN | 89/89 |
| Training Lab / skip visibility | 29/29 |
| Game flow | passed |
| Routes and names | 17/17 |
| Research export | 21/21 (pre-existing keyboard-focus check skipped, as before) |
| Global leaderboard browser (local stand-in) | 17/17 |

**Not run:** `munch-scale` and `munch-character` (they time out under software rendering, as before).

**Real problems found by the tests and fixed:**
1. **Practice panel flash:** it briefly flashed 164 px off-screen when its text changed, because the shared entrance animation re-centred it.
2. **Practice panel on phones:** it covered Munch and the practice item, and then the Skip Tutorial button.
3. **Tutorial card vs panel:** the card overlapped the practice panel on tablets after a resize. The prompt height is now tracked with a ResizeObserver.
4. **Clue panel at 1024×768:** the explanation panel overlapped the item prompt. From 641 to 1180 px wide the prompt now sits in the left column.
5. **Phone prompt vs timer:** the phone prompt's two buttons wrapped onto two rows and reached the countdown. They now stay on one row.

**Earlier tests updated to the phase 3 rules** (the intended behaviour was confirmed first):
- Space opens the clues instead of skipping them.
- The tutorial now has 6 steps, and its card sits in the left column.
- The first tutorial decision uses the slow presentation.
- Focus stays on the panel, so Space means "next step".
- "Different …" tags are not counted as "Similar …" claims.
- The summary's word budget allows for the new button wording.
- Results appear only after the in-flight explanation is completed.

## Known limitations

- **Phones:** touch devices get no touch movement controls; the game needs a keyboard to move, as before, and the guide says so.
- **Learning Summary placement:** it sits above the TIME'S UP! divider (the brief did not place it).
- **Screenshots:** some show a plain sky because the tests turn off the game's continuous redraw. This is not a UI problem.
- **Not re-run:** the 3D Munch tests (`munch-scale`, `munch-character`) time out under software rendering, as before.
- **Global leaderboard:** still not activated (phase 2's hosted setup steps remain).

## Mac backup and installation

**Installed on 18 Oct 2026 (merged build).** An earlier install attempt found 13 files changed on the Mac since phase 2 (the Codex sound system, leaderboard hardening and two new migrations), so it stopped. Those changes were then merged 3-way with phase 3. The audio hooks, backend, Supabase and migration changes were kept unchanged.

- Backup: `_backups/pre_ux_phase3_20261018_050754/`, holding the 21 files that existed before the install.
- Pre-check: the Mac files matched the expected versions, with no new changes.
- Installed: 26 code, test and documentation files plus 26 phase 3 screenshots. All match by `md5sum -c` (`_sync/p3inst.md5`).
- Not overwritten: Codex audio, backend and Supabase files, migrations, and older screenshots.
- Final checks: `tsc --noEmit` passes on the Mac. A production build (`vite build`) passes in a clean Linux copy.
- Merged test results:
  - unit tests 134/134; phase 3 67; phase 2 54; UX polish 52; tutorial 23; challenge 35; warm arcade 39; KNN 89; training skip 29
  - game flow passed; leaderboard 17/17; research 21/21; routes and names 17/17
  - audio 41/41, run on a production build with `VITE_AUDIO_DEBUG=true`. `tests/audio-browser.mjs` now presses Continue on the open clue review before the timer runs out. Phase 3 lets the student finish that last item before results appear.
- Nothing was committed, pushed or deployed, and Supabase was not touched.
