# Navigation, randomised spawning and the slower KNN visualization (October 2026)

The existing game, city, Munch GLB and animations, KNN engine (`src/items/KNN.ts`), research recorder and Supabase files are unchanged. Supabase upload is still disabled (`CENTRALIZED_COLLECTION_ENABLED = false`).

## 1. Road-constrained random spawning

**Files:** `src/world/NavGraph.ts` (new), `src/items/SpawnPlanner.ts` (new), `src/items/ItemEncounterSystem.ts`.

**Road graph (`NavGraph`).** Built once on the existing route-restricted collision grid (0.5 m cells, same coordinates). A cell is navigable when Munch's 0.35 m body fits at its centre or 0.2 m off-centre, so the 1 m park footbridge is included. Distances are real walking distances: 8-connected Dijkstra with no corner cutting.

**Valid spots.** A candidate spot must:
- be navigable and reachable from the city spawn;
- have a 0.9 m clear radius, so it is never in buildings, trees, lamps, props or water;
- be dry land on level ground (within 0.12 m across the item's footprint).

There are several thousand candidates.

**Choosing a spot (`SpawnPlanner.pick`).** Each new item samples 80 random candidates. It keeps the ones that meet the spacing rules, all measured as **path distance**:

| Level | Min distance to other active items | Distance from Munch |
|---|---|---|
| 0 | 30 m | 14–120 m |
| 1 | 22 m | 10–160 m |
| 2 | 14 m | ≥ 6 m |
| 3 | 7 m | ≥ 3 m |
| 4 | 2 m | ≥ 1.5 m |

- It picks randomly among the three most widely separated valid samples.
- If no sample passes, the rules relax one level at a time; the last level scans every candidate. Spawning never freezes.
- The spot must also be reachable from where Munch is now.

**Seeds and reproducibility.**
- Each session gets a random 8-byte layout seed, stored once in `mmc.items.v1` (`spawnLayout`), plus a persisted spawn counter.
- Spawn *n* uses `rng(seed:spawn:n)` for its spot and `rng(seed:item:n)` for which unused item appears.
- The same seed, counter, Munch position and active items always give the same choice.
- A new session gets a new seed, so a new layout. Positions vary, not just which item sits in a fixed spot.

**Game loop.**
- Four items are active at once and can be taken in any order.
- When an item is completed it is removed and the other three stay exactly in place. After 1.5 s a fresh unused item appears at a new spot.
- The active count shrinks to 3, 2, 1 as the pool of 23 runs out. Results open once all 23 are done.
- Training items never appear, and nothing repeats.

**Resume.**
- Every spawn is logged in the existing local encounter log (`mmc.items.v1`) with: `position`, `spawnIndex`, `layoutSeed`, `relaxLevel`, `pathFromPlayer`, `separation` and `playerAt`.
- On resume, unresolved logged items come back in the same slot and the same place, and are not logged again. Completed items stay completed.
- Encounters saved before this change have no position. Those items are not restored to a spot; they go back into the pool and get a new random spot.

**Research integrity.**
- No new tables, columns, policies or migrations.
- Spawn metadata lives only in the local item store's encounter entries. These are optional fields on the existing `EncounterLogEntry` type.
- The research journal's event schema is unchanged. Exporting spawn positions to the database would need a schema decision, so it was not done.

## 2. Minimap and map markers

**Files:** `src/ui/Minimap.ts`, `FullMap.ts`, `MapCoordinates.ts` (new neutral category `item`).

- Each active item shows as a white disc with a dark outline and "?". There is no colour, word or icon for Food / Not Food, and the tooltip says "An item to show Munch". Munch's marker (cream arrow) is unchanged and drawn on top.
- Markers update immediately on spawn, completion, replacement and restore.
- Items beyond the 32 m local view are clamped to the rim at 80% size, so the direction still shows.
- Overlapping markers fan out by 3 map units.
- The guide's current target has a pulsing cyan ring (static with Reduce motion).
- The full city map shows the same markers, and its legend now reads "? Items to find".

## 3. Cyan arrow and chevron trail

**File:** `src/world/RouteVisuals.ts` (`RouteGuide`).

**Targeting.**
- The target is the item nearest to Munch by walking distance.
- To avoid flip-flopping, it switches only when another item is closer than 80% of the current target's distance minus 3 m.
- The route is re-planned every 0.35 s, or after Munch moves 1.5 m.

**Arrow.** A cyan arrow with a dark outline, lying flat 1.25 m from Munch. It points 2.2 m ahead along the actual road route (not a straight line) and turns smoothly with damped rotation.

**Chevrons.**
- Glowing cyan chevrons every 1.7 m along the same route, pointing the way, with a gentle travelling pulse (static with Reduce motion).
- They replace the yellow dots.
- They use the same target and route as the arrow, in one instanced draw call plus an outline.

**Hidden** while an item is in reach, during Thinking, the visualization, reactions, explanations and replays, while paused, in menus and results, and when no items remain.

## 4. KNN visualization: five stages, Learning and Fast modes

**File:** `src/items/KnnThoughtBubble.ts`, CSS in `application.css`.

| Stage | Learning (default) | Fast | What happens |
|---|---|---|---|
| 1 Observe | 1.5 s | 0.7 s | The new item appears with a pulsing "?" |
| 2 Remember | 3 s | 1.3 s | The three nearest examples you taught appear one by one, with your labels |
| 3 Compare | 2 s | 0.9 s | Dashed lines link the item to each example; the similarity dots fill from the real distances |
| 4 Vote | 2.5 s | 1.2 s | Each label drops into the Food / Not Food tally |
| 5 Decide | 2 s | 0.9 s | The majority decision is stamped |
| Total | **11 s** (+0.3 s close) | **5 s** | |

- The header shows the five numbered stages, with the current one highlighted (`aria-current`).
- **Learning** and **Fast** buttons (`aria-pressed`) appear in every bubble. Switching keeps the current stage and progress.
- The choice is saved for the session (`knnMode` in `mmc.items.v1`), so it survives a resume.
- All five stages are shown in both modes.
- Time is game time, so Pause freezes the bubble. Skip (button or Space) jumps to the real decision.
- Reduce motion turns off movement but keeps all the information.
- Every value still comes from the single `KNNPrediction`. A test confirms the bubble never reads the answer key.

## 5. Replay

There are three ways to replay: the **↻ Replay Munch's thinking** button in the explanation panel, the **Replay** prompt button, or the **R** key. The developer route overlay toggle moved from R to **V**.

**What replay does.**
- Replays the **saved** prediction record: same neighbours, labels, distances, votes and decision.
- Does not re-run the model.
- Does not write to the store or change the score.
- Munch does not repeat Eat / Leave.
- Does not log a new encounter or `prediction_generated` event.
- *Next item* is blocked while a replay runs.
- Works after Skip and can repeat.
- The bubble shows a "Replay" badge.
- Each replay is logged once as a `ui_action` research event with metadata `{action: 'knn_replay', replay: true, encounterId, mode}`, so it can never be mistaken for a new prediction.

## 6. Instructions

- The HUD now reads: "Follow the glowing arrows to find an item! Press Space when you're close. Watch how Munch makes his decision!"
- The tutorial's last page, the keyboard help in Settings (adds *Replay Munch's thinking: R*, *Next item: Space*) and the bottom key hint were updated to match.

## 7. Tests

- `tests/navigation-spawning.test.mjs` (9 tests, part of `npm test`) covers:
  - candidate validity
  - seeded variety and path spacing
  - relaxation
  - path distance and the footbridge
  - a full 23-item game in non-slot order (4 active, replacement, no repeats, others unmoved, results once)
  - exact resume and a fresh layout for a new session
  - guide targeting, hysteresis and hiding
  - replay integrity
  - mode persistence
- `tests/learning-improvements.test.mjs` was updated for the five stages and modes.
- `tests/knn-browser.mjs` was updated for the timing and adds checks for minimap markers, the arrow, spacing, stages, lines, modes and replay.
- Older browser tests faked training with `setTrainingCompletion(...)`. That no longer unlocks the main game, because a real trained session is now required. They now train through the real UI with `tests/helpers/real-training.mjs`.
