# Warm Arcade UX polish (October 2026)

This round polishes the installed Warm Arcade UI; it is not a redesign. These are unchanged:
- Palette and fonts.
- Arcade buttons and cards, and the Training Complete screen.
- The city.
- The KNN model and its calculations.
- Four simultaneous items, the minimap and arrows.
- Name collection, save/resume and local research recording.
- The Supabase configuration (uploads still disabled).
- Game progression, the training set and the 23 challenge items.

## 1. Changes made

### Intro tutorial: visual demonstrations (Part 1)

The empty "Character portrait" placeholder is gone. A new reusable component, `TutorialAnimation` (`web3d/src/ui/TutorialAnimation.ts`), fills the tutorial's media area for each of the four steps.

**Steps and slots** (the steps are renamed to match the game):

| Step | Slot |
|---|---|
| Explore the City | `walk` |
| Find Items | `find` |
| Teach Munch | `teach` |
| Watch Munch Decide | `think` |

**Text:** one or two short sentences per step, all 130 characters or fewer.

**What the component supports:**
- WebM/MP4 video (muted, looping, inline).
- Animated WebP or GIF.
- A static poster image.
- A built-in fallback illustration.

**Rules it follows:**
- Every slot has a text description (an `aria-label` plus a screen-reader caption).
- Only local files are used. File names are validated, and URLs are rejected.
- Reduced motion (the game setting or the device setting) never autoplays. Video shows its poster with a Play button, animated images fall back to the poster, and illustrations are shown still.

**No recorded animations exist yet, and none are claimed.** Each step currently shows a temporary illustration:
- A still of Munch, rendered from his real game model (`munch_rodin_gameplay_animated.glb`, Walk/Happy/Idle/Thinking poses).
- Simple CSS-animated props: keycaps lighting up, cyan guide arrows, item thumbnails, Food / Not Food chips, vote chips.

### Training Lab (Parts 2–3)

- **Item name:** moved from the top of the 3D viewer to a large cream label with a dark-brown border and Fredoka type. It sits centred near the bottom of the viewer, just above "Drag to spin". On phones it sits at the bottom edge of the viewer.
- **3D model:** rotation and interaction are unchanged.
- **Clue card:**
  - Heading: **"LOOK AT THE CLUES!"**, with the line *"Munch uses clues like these to compare objects."*
  - The five clue rows are kept.
  - New **Size** row (see the mapping in section 5).
  - A small "Is it food?" above the Food / Not Food buttons.
- **Connection to the explanation:** the expanded explanation ("See why") reuses the same five clue icons and colours plus Size.

### Gameplay tutorial cards (Part 4)

**WATCH MUNCH THINK** and **YOU'RE READY!** are now one compact card (icon, title, one line, progress dots) in the **bottom-left** corner. Only one card is ever on screen.

| Screen width | Card position |
|---|---|
| Wider than 1100 px | Bottom-left corner |
| 641–1100 px | Just above the item prompt |
| Phones | Bottom-left, beside Help / Pause / Settings |

**What the card stays clear of:** the minimap, timer, points, KNN thought bubble and explanation, Munch and the item (the screen centre), the item prompt and the controls. A browser test checks this at all five sizes.

**Other changes:**
- The key-hint bar is hidden while the tutorial runs, because the tutorial teaches the keys.
- The ready line now reads "Press Space to start!"

**Unchanged:** the state machine, movement detection, the arrows step, Space, the real KNN demonstration, Skip, the practice item, zero points, the untimed tutorial and the absence of research encounter records.

### Munch's size (Part 5)

The default gameplay scale goes from **3.0× to 1.5×**, which is exactly 50%: about 2.18 m tall instead of 4.35 m.

**Why 50% is fine:** Munch's scale is purely visual (a uniform scale on the model node). None of these depend on it, so none needed adjusting:
- Player position and ground contact (the GLB origin is at the feet, so he stays grounded).
- Collision radius and walking/running speed.
- Animations (clips are in place).
- Camera framing, item interaction radius, navigation arrows and tutorial triggers.
- Shadows (from the scaled mesh).

The two values that do scale, the held-item grip size and the occlusion height, already follow `munch.scale` automatically. 1.5× was Munch's original size and stays easy to see.

**Unchanged:** the Training Lab and menu do not show Munch, and the developer size presets are still available.

### KNN stage title cards (Part 6)

At the start of each of the five stages, a large Warm Arcade title card pops up over the stage strip at the top of the thought bubble. It shows a big icon, the number, a word and one short line:

| Stage | Line |
|---|---|
| 1 LOOK | What is this object? |
| 2 REMEMBER | What did you teach Munch? |
| 3 COMPARE | Which examples are most similar? |
| 4 VOTE | What do the 3 closest examples say? |
| 5 DECIDE | Munch makes a prediction! |

- **One animation:** the card is part of the same bubble, not a separate screen, and the stage underneath keeps playing.
- **Timing:** each card stays up 0.8 s in Learning Mode and 0.5 s in Fast Mode, driven by game time (so it freezes on Pause).
- **Placement:** it covers the strip, not the item thumbnail or the neighbours.
- **Skip** hides it. Reduced motion shows it without animation.
- **Screen readers:** "Step N: …" is announced.
- **Unchanged:** the real neighbours, distances, labels, K = 3 voting and replay.

### Prediction explanation (Part 7)

**Default view: a visual summary** you can read in about 3 seconds:
- The item picture and name.
- **MUNCH SAYS: FOOD!** (or NOT FOOD!) in green or purple.
- The result:
  - Right: "Munch got it right!"
  - Wrong (coral box): "Munch guessed Food, but this is Not Food."
- The three real nearest examples as thumbnails, with the student's own Food / Not Food labels.
- The vote, e.g. "2 vs 1".
- One sentence: "Most examples say FOOD!", or, on a tie, "It's a tie, so Munch followed the closest example".
- **See why** and **Replay** buttons.

**See why** expands everything that was there before:
- Whether the item was a training example.
- The engine's explanation sentence.
- Neighbour names, the student's labels and the real distances (3 decimals).
- The vote counts and the note on normalisation.
- "This item is really …".
- A new **"Clues they share"** table, using the same five clue icons/colours plus Size. For each neighbour it lists the clue words that neighbour really shares with the item (the encoder's own tokens) and each neighbour's size.

Nothing is recalculated: everything comes from the saved prediction record.

**Phones:** while the explanation is open, the minimap is hidden (as before) and the item prompt shrinks to its buttons, so the summary, prompt, timer and controls never overlap.

**Also fixed:** the prompt's replay key chip showed "KeyR"; it now shows "R".

### Challenge timer (Part 8)

**The clock:**
- **80 seconds (1:20)**, shown as 01:20.
- **Real elapsed time.** It now keeps running during Munch's thinking, visualization, reaction, explanation and replays.
- It stops only for an explicit Pause, the Settings/Help/Map menus, a hidden browser tab, or the tutorial ("PRACTICE").
- The 30 s (orange) and 10 s (coral) warnings are unchanged.

**If time runs out during a decision:**
- That decision finishes: the reaction plays, the record is saved, and points are shown and counted once.
- The timer shows 00:00 with "LAST ITEM".
- No new item can be inspected.
- Results appear as soon as the record is saved. If the decision is aborted instead, Results appear on the next frame.

**Decision speed:**
- **Fast Mode (about 5 s) is the default in the timed challenge.**
- **Learning Mode (about 11 s) is still one click away** in the bubble, and the student's choice is remembered for the session.
- **The guided tutorial always uses Learning Mode.** Changing modes there does not change the challenge setting.
- The KNN calculations are untouched; only presentation timing changed.

**Save/resume:**
- The remaining time is saved as before.
- A round saved under the old 2-minute limit keeps its 120 s when resumed, so the rules never change mid-round. Every new round and Play Again gets 80 s.
- If the page is closed mid-decision at 0:00, that unsaved decision is lost, as before, and the round ends on resume.

**Text updates:** every in-game "2-minute" reference now says 80 seconds / 1 minute 20 seconds (HUD default, objective text, tutorial copy, code comments).

## 2. Files modified

**New**
- `web3d/src/ui/TutorialAnimation.ts`
- `web3d/public/assets/tutorial/`: `README.md`, `manifest.json`, `munch-walk.webp`, `munch-find.webp`, `munch-teach.webp`, `munch-think.webp`
- `web3d/tests/ux-polish-browser.mjs`
- `documentation/WARM_ARCADE_UX_POLISH.md` (this file)
- `documentation/screenshots/ux-polish/`

**Changed: game code**
- `web3d/src/ui/templates.ts`: tutorial titles and short text, placeholder removed.
- `web3d/src/ui/TutorialController.ts`: shows the slot for each step.
- `web3d/src/ui/ArcadeScreens.ts`: clue heading and sentence, Size row, "Is it food?", 80 s HUD default.
- `web3d/src/ui/contracts.ts`: `TrainingItem.size`.
- `web3d/src/items/TrainingController.ts`: passes the item's real size.
- `web3d/src/ui/arcade/icons/icons.ts`: new size, eye, vote, compare and decide icons.
- `web3d/src/items/KnnThoughtBubble.ts`: stage title cards.
- `web3d/src/items/PredictionPanel.ts`: visual summary plus See why.
- `web3d/src/items/ItemEncounterSystem.ts`:
  - `acceptingNew` flag and `predictionInFlight`.
  - Learning Mode for practice.
  - Practice prompt text.
- `web3d/src/items/ChallengeController.ts`: real elapsed time and the safe mid-prediction ending.
- `web3d/src/items/Challenge.ts`: `CHALLENGE_SECONDS = 80`.
- `web3d/src/items/ItemSessionStore.ts`: 80 s default, Fast as the default mode.
- `web3d/src/items/ItemIntegration.ts`: objective text.
- `web3d/src/items/GameplayTutorial.ts`: card copy and position, progress dots.
- `web3d/src/player/MunchCharacter.ts`: `MUNCH_DEFAULT_SCALE = 1.5`.
- `web3d/src/ui/Application.ts`: key chip label.

**Changed: styles**
- `web3d/src/ui/application.css`: title cards, prediction summary, tutorial illustrations, phone explanation layout.
- `web3d/src/ui/arcade/integration.css`: Training Lab label, tutorial cards, phone timer.

**Changed: tests (updated to the new rules)**
- `web3d/tests/challenge.test.mjs`
- `web3d/tests/navigation-spawning.test.mjs`
- `web3d/tests/challenge-browser.mjs`
- `web3d/tests/tutorial-browser.mjs`
- `web3d/tests/knn-browser.mjs`
- `web3d/tests/munch-scale.mjs`
- `web3d/tests/munch-character.mjs`
- `web3d/tests/warm-arcade-browser.mjs`
- `web3d/tests/training-skip-visibility.mjs`
- `web3d/package.json` (new `test:ux-polish-browser` script)

## 3. Tutorial animation asset locations

The folder is `web3d/public/assets/tutorial/`, and `README.md` there has the full instructions. To add an animation, put the files in that folder and list them in `manifest.json`, for example `"walk": { "webm": "walk.webm", "mp4": "walk.mp4", "poster": "walk-poster.webp" }`. No code change is needed.

| Slot | Step | What the final animation should show |
|---|---|---|
| `walk` | 1 Explore the City | Munch walking around the city; W A S D lighting up |
| `find` | 2 Find Items | Cyan arrows leading Munch to an item; Space when close |
| `teach` | 3 Teach Munch | Training Lab: item, clues, Food / Not Food chosen |
| `think` | 4 Watch Munch Decide | Munch comparing with 3 examples, the vote, the decision |

## 4. Missing animation assets

**All four animations are missing.** No GIF, WebP animation or video was created or claimed. The game shows the temporary illustrations described above.

To finish this part, record or produce four short loops (3–6 s, silent, about 640×400, ideally under 1.5 MB each), plus optional posters, and list them in `manifest.json`.

## 5. KNN feature mapping

Checked against `web3d/src/items/KNN.ts` (encoding `item-clues-tokens-dimensions-v1`):

| Training Lab row | KNN input | How it is encoded |
|---|---|---|
| Smell | `features.smell` | Multi-hot word tokens (vocabulary from the student's 10 examples), each feature group scaled to equal weight |
| Texture | `features.texture` | Same |
| Soft or Hard | `features.softness` | Same |
| Color | `features.color` | Same |
| Shape | `features.shape` | Same |
| **Size** (new row) | `dimensionsM.width`, `height`, `depth` | Min-max normalised over the student's training examples (unseen values clipped), divided by √3 |

**Findings:**
- All five displayed clues are real KNN inputs. None is purely descriptive.
- **Mismatch found:** size is a real KNN input but was never shown in the Training Lab.
- **Smallest fix:** a sixth, visually lighter **Size** line showing the item's real width × height × depth in centimetres. The five clue cards are kept.
- No weights, priorities or new features were invented. The model, encoding version and research data are unchanged.

**The "Clues they share" table** marks a clue as shared only when the item and that neighbour have a clue word in common, which is exactly what lowers their distance in the encoder. Size is shown as values only, with no "similar" claim.

## 6. New timer behaviour

See Part 8 above. In short:
- 1:20 of real elapsed time.
- It pauses only for an explicit pause, a menu, a hidden tab or the tutorial.
- A decision under way at 0:00 finishes and counts once, then Results appear.
- No new encounters after time is up.
- Fast Mode in the challenge, Learning Mode in the tutorial.

## 7. Testing results

Run on 17 Oct 2026 against the production build and dev servers (software rendering, no GPU):

| Check | Result |
|---|---|
| TypeScript (`tsc --noEmit`) | passes |
| Production build | passes |
| Unit tests (`npm test`) | 67/67 |
| New UX polish browser test (`tests/ux-polish-browser.mjs`) | 52/52 |
| Gameplay tutorial | 22/22 |
| Challenge (timer, scoring, save/resume) | 35/35 |
| Warm Arcade layout (5 viewports) | 39/39 |
| KNN | 88/88 |
| Research export | 21/21 (pre-existing keyboard-focus check skipped; it fails on the earlier version too) |
| Training Lab / skip visibility | 29/29 |
| Game flow (progression, persistence, responsive) | passed |
| Routes and names | 17/17 |

**Not run:** `munch-scale` and `munch-character` (they time out under software rendering, as before).

**Tests updated to the new rules (no game changes):** the 1:20 start time, Fast-mode-first timing in the KNN stage sequence, the new result wording, the "LOOK AT THE CLUES!" heading, and the replay check now ignores the challenge clock (which correctly keeps running during a replay).

## 8. Screenshots

All in `documentation/screenshots/ux-polish/`, at 1536×960, 1440×900, 1280×800, tablet (820×1180) and phone (390×844):

| Screen | Files |
|---|---|
| Intro tutorial | `intro-walk-*`, `intro-think-*` |
| Training Lab | `training-lab-*` |
| Training Complete | `training-complete-*` |
| Gameplay HUD with tutorial cards | `tutorial-think-*`, `tutorial-ready-*` |
| Thinking visualization (title card) | `thinking-title-1440x900` |
| Prediction summary | `prediction-summary-*` |
| Expanded explanation | `prediction-expanded-*` |
| Results | `results-*` |

## 9. Known limitations

- **The four tutorial animations themselves are not made:** placeholders are in place (section 4).
- **Some phone/menu screenshots show a plain sky:** the tests turn off the game's continuous redraw, so the 3D view is not repainted after a resize. This is a test artifact, not a UI problem.
- **The 3D Munch tests need real rendering:** `munch-scale` and `munch-character` were updated to 1.5× but time out under this machine's software rendering, as before.
- **On phones the KNN bubble still overlaps the top-right points pills while Munch thinks.** This is unchanged from before and lasts only a few seconds.
- **Resuming an old in-progress round keeps its 120 s limit** (by design, see Part 8).
