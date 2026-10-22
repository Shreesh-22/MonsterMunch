> Current defaults, October 21, 2026: new Training Labs last **20 seconds** and new gameplay rounds last **300 seconds (5:00)**. Saved rounds retain their original limits. Gameplay time continues through KNN explanations and decision animations; the existing in-progress-decision expiry gate remains. The material below includes historical implementation/test details and older limits. See [current diagnostic](research/RESEARCH_PIPELINE_DIAGNOSTIC_20261021.md).

# Two-minute challenge, scoring, leaderboard, scale and training (October 2026)

This work added to the existing game; it did not replace anything. These are unchanged:
- Spawning, navigation, the KNN engine (`KNN.ts`, K = 3), the thought-bubble timings (Learning ≈ 11 s, Fast ≈ 5 s) and replay.
- The research recorder.
- Supabase files. Upload is still disabled (`CENTRALIZED_COLLECTION_ENABLED = false`). Nothing is sent anywhere.

## 1. Scoring (`src/items/Challenge.ts`)

| Result | Points |
|---|---|
| Munch's prediction matches the item's real label | **+100** |
| Munch's prediction is wrong | **−50** |
| Encounter not finished | 0 |

- **Starting point:** the score starts at 0, and negative scores are allowed.
- **What counts as "correct":**
  - Each completed encounter saves one prediction record.
  - Its `correct` field compares Munch's actual KNN prediction with the item's answer-key label. It does not use the student's training labels.
  - The KNN algorithm was not changed.
- **No double counting:**
  - The score is never added up in a running counter. It is always recalculated from the saved prediction records, one per encounter (`scoreFromPredictions`).
  - So the score is deterministic and does not depend on the order items were taken.
  - Reloading, replaying, skipping or pressing keys twice cannot award points again.
- **Skip:** skipping the animation still saves the real prediction, so its points count.
- **Replay:** replay saves nothing, so it never scores.
- **On screen:**
  - The top-right chips show `⏱ 01:42` and `★ 250 ✓3 ✗1`, clear of the minimap at the top left.
  - After each encounter a pop shows `✓ +100 Correct!` or `✗ −50 Wrong`. It uses an icon, a word and a colour, and fades instead of moving when Reduce motion is on.

## 2. Two-minute active-play timer (`ChallengeClock`, `ChallengeController`)

**Counting.**
- The timer starts at 120 s when the main game starts and shows as MM:SS.
- It counts down only while the student has normal control of Munch.
- It is driven by the game's own frame time through one updater, so it can't count twice. A single frame adds at most 0.25 s.

**When it pauses.** The chip shows *PAUSED* during:
- Thinking, the KNN visualization (Learning or Fast), Skip, replays, Eat/Leave reactions and the explanation panel.
- The pause menu, settings, the city map and other overlays.
- Hidden tabs, and whenever the page is closed.

**Warnings.**
- At 30 s left: a yellow chip and a "30 seconds left" notice.
- At 10 s left: a red pulsing chip (static with Reduce motion) and "10 seconds left!".

**Ending.**

| When | What happens |
|---|---|
| Time reaches zero | The challenge ends once. Munch stops, no new items appear, the score is final and Results opens: *"Time's Up! The 2 minutes ran out."* |
| All 23 items are done first | The challenge ends early: *"All Items Done! You found every item!"* The time left is shown. |

- Students don't need to finish all 23 items within the two minutes.
- Because the clock only runs while no encounter is in progress, it can never run out in the middle of one.

**Saving.**
- Time used is saved about once a second, and again whenever play stops (pause or any screen change, hidden tab, `pagehide`).
- After a reload the remaining time is restored, never reset. The browser test measured a 0.15 s difference.
- The saved value never goes backwards. A finished challenge stays finished.

## 3. This Device's Leaderboard (`src/items/Leaderboard.ts`)

**Storage and privacy.**
- Stored only in this browser under `mmc.leaderboard.v1`. This is separate from the identity store (`mmc.sessions.v1`), the item store and the research journal.
- It is not online, has no Supabase link, and nothing is uploaded.
- Players appear under a pseudonym made from the random session ID, such as "Golden Narwhal 46". Real first and last names are never stored or shown here.

**Ranking.** Highest score, then most correct, then most items completed, then the earlier result.

**What is shown.**
- The top 10 rows: rank, player, score, correct, items.
- The current player's row is highlighted and marked **You**. If it falls outside the top 10, it is added under the list.

**Duplicates.** Each entry is keyed by session and round, so refreshing never adds it twice.

**Storage problems.** If local storage is blocked, full or corrupt, the game keeps working, keeps the result in memory for that visit, and shows a short message.

**Where it appears.** On the results screen, and as *Leaderboard* in the main menu (it replaces the old "Coming Soon").

**Play Again.**
- Saves the finished round inside the session's local item record (`pastRounds`) and starts a fresh 2-minute round with the same trained model, a new random layout and score 0.
- Research events for later rounds use round-specific dedupe keys, so the same item in a later round is still recorded.

## 4. Scale, speed and visibility

| | Before | Now |
|---|---|---|
| Item display size (largest dimension) | 0.75–1.25 m | **2.25–3.75 m** (exactly 3×, same size order) |
| Item float height / bob | 0.5 / 0.06 m | 0.9 / 0.15 m |
| Spawn clear radius | 0.9 m | **1.9 m** (≥ half the largest item), level footprint checked at ±1.2 m |
| Reach / notice distance | 1.9 + ½ size / 7 m | 2.6 + ½ size / 11 m |
| Munch visual scale | 1.5 (2.18 m) | **3.0 (4.35 m) = 2×** |
| Camera view width | 36 m | 44 m (Q/E zoom unchanged) |
| Walk / run speed | 4.0 / 7.0 m/s | **4.7 / 8.2 m/s (+17.5 %)** |
| Collision radius | 0.35 m | 0.35 m (independent of the visual scale) |

**Choosing Munch's size.** I compared 2× (3.0), 2.5× (3.75) and 3× (4.5) in screenshots at a street item and on the narrow park footbridge.
- At 2.5× and 3× he is much wider than the 1 m footbridge and covers the path and nearby items.
- 2× is the largest size that keeps bridges, items and his animations readable.
- The dev panel presets are now 1.5 / 3.0 / 3.75 / 4.5.

**Other size adjustments.**
- The arrow at his feet moved out to 2.0 m and is 1.45× larger.
- Chevrons are 1.7× larger and spaced 2.6 m apart, starting 3.4 m out.
- The held-item grip scales with Munch.
- The camera is orthographic, so the larger Munch can't clip the near plane. The existing building-occlusion dither still applies.

**Items.**
- No geometry problems were found, so there are no exceptions to the 3× rule.
- The model origin is at the bottom centre and the float height is positive, so items never sink into the road.
- The 1.9 m clearance keeps them off narrow paths and footbridges, and every spot is still reachable. All 23 items still spawn, with four active at a time.

**Visibility.** Every active item has two cues, in the same neutral colours for all items so nothing reveals Food / Not Food:
- A soft white-cyan light column (additive, unlit, so it shows day and night).
- A floating white "?" badge with a dark outline, drawn on top of buildings.
- With Reduce motion they don't pulse. They disappear with the item and appear on every replacement.

**Minimap.**
- Item markers are larger (radius 3.9, previously 3), with a darker 1.2 outline and a soft white halo.
- The nearest item's cyan ring is thicker.
- Overlapping markers spread further apart.
- Munch's marker is unchanged and drawn on top. Markers are SVG, so they scale with the minimap size setting.

## 5. Simpler training (`selectSimpleTrainingItems`, strategy `simple-v2`)

**Composition.** Ten items, five food and five not food:
- Shown first, shuffled together:
  - 4 clear food from: apple, banana, carrot, strawberry, watermelon slice, cheeseburger, pepperoni pizza, chocolate chip cookie.
  - 4 clear not-food: teddy bear, pencil, gray rock, kitchen sponge.
- Shown last:
  - 1 moderately tricky food: coconut, blue cheese, edible mushroom or potato.
  - 1 moderately tricky not-food look-alike: plastic apple, toy cheeseburger, lemon soap, chocolate soap, watermelon sponge or candy eraser. One whose food twin is not in the training set is preferred.

**Checks.**
- Every pool label is checked against the answer key at run time.
- The choice is deterministic per session.
- Every feature has at least 6 distinct values in each training set.
- The 23 encounters are the items not chosen for training, with no overlap.
- Student labels are stored exactly as given, and features were not changed.

**For instructor review.**
- **Not comparable with earlier data:** sessions before this change used `balanced-v1` (two complete look-alike pairs plus one twin). Their records keep that tag, so analyses must not pool the two strategies without accounting for it.
- **The main game gets harder:** with the clear items used for training, the 23 encounters now contain most of the look-alikes. Expect lower accuracy, and more negative scores, than before.
- **Fixed not-food set:** only four clear not-food items exist, so every new session teaches the same four.

## 6. Results screen

- **Headline:** *Time's Up!* or *All Items Done!*.
- **Big numbers:** the final score, then Correct, Wrong, Items checked and, when finished early, Time left.
- **Below that:**
  - The scoring rule in one line.
  - This Device's Leaderboard.
  - The existing "What Munch learned" summary.
  - **Play Again** and **Main Menu**.
- **Layout:**
  - Unfinished encounters are not counted. The older accuracy card is hidden for challenge results, so each number appears once.
  - Text is short and every number has an icon and a word.
  - The leaderboard is a real table with a caption.
  - The 390 px phone layout has no horizontal scroll.

## 7. Save/resume and research

**Saved per session.** Everything below is stored locally:
- Unchanged: session ID; first and last name (identity store only); training labels; the KNN model; spawn seed and active item positions; completed encounters; prediction and replay data; the Learning/Fast preference.
- New: score (derived), the challenge timer (`challenge`), `round` and `pastRounds`.

**Research events.**
- The research journal gets two `ui_action` events: `challenge_ended` (reason, active seconds, round) and `challenge_play_again`.
- Both have dedupe keys, and no schema change was needed.
- No names are in research data or default exports.

**Fields worth adding in a future schema version** (not added; this would need a migration decision):
- `round` on every event.
- Challenge start, end, reason and active seconds.
- Score at the end.
- Per-encounter active time (seconds of play before the item was reached).
- Spawn position, seed and relax level (currently local only).
- The training selection strategy as a session column.
- Learning/Fast mode per prediction.
- Replay count per encounter.

## 8. Educational design review

1. **What students should learn:** a model is only as good as the examples it is given. KNN decides about a new thing by finding the most similar examples it remembers and letting their labels vote.
2. **How training shapes predictions:** Munch's votes come only from the student's own labels. If a student labels the toy burger as food, Munch will call similar-looking items food. Clear first examples give Munch a solid base; the two tricky ones show where similarity can mislead.
3. **How the visualization shows voting:** Observe → Remember (the 3 nearest examples with the student's labels) → Compare (lines and similarity dots from the real distances) → Vote (labels drop into tallies) → Decide. Each step uses the real prediction. Learning mode gives about 11 s to read it; Replay lets students look again.
4. **Why Munch makes mistakes:** look-alikes share smell, colour and shape clues with real food, so the nearest examples can be the wrong kind. Too few or inconsistent labels also mislead him. The −50 makes a mistake visible, and the explanation shows which neighbours caused it.
5. **Could scoring distract from learning?** It might:
   - **Risk:** students may race to collect items and skip the reasoning. The timer pauses during every educational moment, so watching costs no time, but Fast mode and Skip are still tempting.
   - **Risk:** scores depend on the training labels and on items the student can't control, which could feel unfair.
   - **Mitigation:** points go to Munch's correct decisions (rewarding good teaching rather than speed alone), the rule is shown on the results screen, and the explanation stays one key press away.
   - **Worth studying:** whether scores relate to the quality of training labels.
6. **Ideas for later:** before the vote, ask "What do you think Munch will decide?" and give a small bonus for predicting Munch's decision, rather than the true label. Let students relabel one example and replay to see the vote change. Add a "why was Munch wrong?" reflection after mistakes, and a round 2 where students choose their own training items.
7. **Pre/post surveys:** add short screens before training and after results, stored by session ID only. Include the same 3–4 concept questions on both, for example "Munch saw 3 examples labelled Food, Food, Not Food. What will he decide?". The existing local research export and `ui_action` events could record completion. The answers would need a new event type or schema version before any central collection.

## 9. Tests

- `tests/challenge.test.mjs` (14 unit tests): scoring (correct, incorrect, negative, duplicate, order, answer key, reload), clock (gates, warnings, expiry once, frame clamp, persistence, monotonic), controller (pauses, resume, time-out stops movement and spawning, all-items, no double updater after reload, points once, replay), Play Again archive, leaderboard (sorting, top 10, own entry, duplicates, persistence, pseudonyms, separate key, storage failures), training composition and coverage, 3× item and 2× Munch scale.
- `tests/challenge-browser.mjs` (35 checks on the production build), using real UI training and real key presses for Space, Escape and R:
  - Timer gating during the visualization, pause, explanation and replay; it resumes afterwards.
  - Points equal the real prediction against the answer key; replay doesn't score.
  - Reload restores time, score and items.
  - Warnings at 30 s and 10 s; the time-out leads to Results.
  - The leaderboard shows the result highlighted, with no duplicate after reload; Play Again works; the menu leaderboard works.
  - Scale, beacons and minimap halos; privacy; no external requests or console errors.
- Updated: `tests/knn-browser.mjs` (training strategy, all-items ending with time left), `tests/learning-improvements.test.mjs` (new speeds).
