# Learning improvements (instructor feedback, October 2026)

Three changes: a visual explanation of how Munch decides, movement restricted to the city's routes, and separate first/last name entry. The KNN engine (`src/items/KNN.ts`), its predictions, the Munch GLB, its animation clips, the city GLBs, the minimap and the Supabase migrations are unchanged.

## 1. Visual KNN decision-making

**Where:** `web3d/src/items/KnnThoughtBubble.ts`, wired in `ItemEncounterSystem.predictDecision()`; styles in `src/ui/application.css` (`.mmc-kb*`).

**Sequence (≈5 s, driven by game time so Pause freezes it):**

| t (s) | What appears |
|---|---|
| 0 – 0.8 | Munch plays *Thinking* (existing clip). |
| 0.8 | The KNN engine runs once (`ItemKNN.predict`) and the thought bubble opens beside Munch. |
| +0.3 | The new item's picture, its name and a bobbing "?" |
| +0.8 / 1.15 / 1.5 | The three nearest examples, closest first, each with a thumbnail, name, the student's own **Food / Not Food** label, and a similarity indicator. |
| +2.2 / 2.65 / 3.1 | Each neighbor's label flies into the Food or Not Food tally, which counts up. |
| +3.7 | The majority result appears as a large Food or Not Food stamp, and the winning tally is highlighted. |
| +4.9 – 5.2 | The bubble closes. Munch then runs his existing Eat or Leave reaction (Happy, CoughPuke or Confused). After that, the existing detailed explanation panel opens, unchanged. |

**What the bubble shows, and where it comes from:**
- Every element is read from the single `KNNPrediction` the engine returns: `neighbors` (item, the student's label, distance, order), `votes`, `tied` and `predictedLabel`. The bubble does not import the answer key; a unit test fails if it ever does.
- The browser test checks that what the bubble showed matches the prediction stored afterwards: the same neighbors, labels, distances, votes and decision.

**Similarity indicator (1–3 dots):**
- The dots are fixed bands of the engine's actual Euclidean distance: up to 1.85 is *very similar* (●●●), up to 2.05 is *similar* (●●○), and anything larger is *a little similar* (●○○).
- The bands were calibrated once for encoding `item-clues-tokens-dimensions-v1`. Across random 10-example training sets, the nearest neighbor's distance runs from about 1.3 to 2.2. The bands are not rescaled for each prediction, so "very similar" always means the same thing.

**Fewer than three examples:**
- Missing neighbors appear as dashed "No example" slots, and only the real votes are counted.
- With two examples a tie is possible. The bubble then shows "Tie → closest" and rings the closest example, which is the engine's own tie-break rule.

**Correct and incorrect decisions:** the bubble shows Munch's decision without saying whether it was right. Munch's reaction (Happy, CoughPuke or Confused) and the detailed panel reveal the outcome, exactly as before.

**Accessibility and responsiveness:**
- Labels never rely on colour alone: each uses an icon (fork for Food, box for Not Food, matching the training buttons), a word, and an accessible name.
- Similarity is shown by the number of filled dots and has its own text alternative.
- A polite live region reads a one-sentence summary at the result.
- With *Reduce motion*, the movement animations are switched off but the information is unchanged.
- On wide screens the bubble sits to the right of Munch with its tail pointing to him. On phones it is full-width at the top, and the chip text collapses to icons while the accessible names remain.

**Timing controls:**
- *Skip* (the button in the bubble, the prompt button, or Space) jumps straight to the real result and closes about a second later.
- `ItemEncounterSystem.bubbleSpeed` (default 1) and `thinkSeconds` (default 0.8) can be changed in code.

**Item thumbnails:**
- 33 transparent 160 px WebP images, 121 KB in total, in `public/assets/items/thumbs/<id>.webp`.
- They were built by `scripts/build-item-thumbnails.py` from the unlabeled Blender renders.
- The URLs are flat and never encode food or non-food.

## 2. Road boundaries and navigation

**Route mask:**
- `scripts/build-route-mask.mjs` writes `public/assets/city/mmc_city_route_mask.json`, using the same 0.5 m grid as `mmc_city_full_collision.json`.
- Routes come from the mesh-derived layers already in `minimap/city-map.svg`: roads (`Roads_Asphalt__*`), sidewalks, paths and plaza paving, and the 9 bridges and footbridges.
- The manifest's gameplay zones and a pad around the spawn point are added.
- The mask is dilated by one cell so kerbs and narrow footbridges keep a full player width.

**Runtime rule:** `CollisionGrid.applyRouteMask()` makes a cell walkable only if the collision grid **and** the route mask both allow it. The mask can only take away walkable cells, never add them; a unit test checks this.

**No trapped pockets or invisible barriers:**
- The build script flood-fills from the spawn point. Any designated piece that cannot be reached (for example a footbridge that lands on lawn) gets the shortest corridor that is walkable in the original collision grid, two cells wide.
- Result: all 24,116 standable route cells are reachable from the spawn.
- Unit tests confirm this, and that every bridge deck and gameplay zone can be reached.

**Exploit protection:** `PlayerController` now checks movement in sub-steps of at most 0.2 m and clamps very long frames to 0.25 s, so neither fast running nor a slow frame rate can skip across a boundary. Diagonal input was already normalised, and a test confirms it.

**Never trapped:** if Munch stands somewhere unwalkable (for example a save restored from before routes existed), `ensureOnRoute()` moves him to the nearest route cell.

**Kept the same:** walk speed (4 m/s), run speed (7 m/s), player radius, camera, minimap and full map.

**Outlines:** `createRouteOutline()` draws soft cream lines (one mesh, one draw call) wherever a route meets lawn or terrain that the mask blocks. The lines are traced with marching squares for smooth 45° corners. Lamp posts and trees inside lawns get no rings, and building walls get no lines.

**Route guidance:**
- `RouteGuide` shows up to 9 gently pulsing dots along the walkable path, found by a search on the grid, toward the nearest waiting item.
- It appears only when no item is in reach and Munch is not busy, and hides within 3.5 m of the item.
- The path is recalculated twice a second inside a bounded window.

**Developer view:** in a dev build with `?devRoutes`, a coloured grid shows the route cells (teal) and the land the routes block (amber). Press **R** to toggle it. It does not exist in production builds. The existing **G** collision view is unchanged.

**Fallback:** if the mask file fails to load, the game logs a warning and uses the plain collision grid.

## 3. First and last name

**Form:** the menu now asks for **First Name** and **Last Name** (both required). This applies when name collection is on; the flag still defaults to on.

**Validation rules:**
- Each name is 1–30 characters.
- Allowed characters are letters in any script plus spaces, hyphens, apostrophes and periods, and each name must contain a letter.
- Spaces are trimmed and collapsed.

**Messages:**
- "Please enter your first name and last name."
- "Your last name can use letters, spaces, hyphens (-), apostrophes (') and periods."

The invalid field is marked `aria-invalid` and gets focus. The two fields stack on narrow phones.

### How names are stored, and how identity is kept separate

| Store (localStorage) | Contains names? | Purpose |
|---|---|---|
| `mmc.sessions.v1` | **Yes.** `firstName`, `lastName` and `displayName` (`"First Last"`) | Identity and progress record, used to find a returning student on this browser. The internal ID is still a random UUID. |
| `mmc.items.v1` | No | Training answers, KNN model, predictions. Keyed by session ID only. |
| `mmc.research.v1:<sessionId>` | No | Research activity journal. Keyed by session ID only. |

- Research records (activity events, training responses, encounters, predictions, neighbors, results) contain only the session ID. Tests check that no name appears in the item or research stores.
- **Default exports contain no names.** The local export tool (`research.html`) leaves *include identity* unchecked. Only when a researcher ticks it does `session_identity.csv` (or `identity` in JSON) contain `firstName` and `lastName`; older sessions show `nickname` there instead.
- **Nothing is sent to Supabase.** Upload is still a disabled stub (`CENTRALIZED_COLLECTION_ENABLED = false`), no automatic uploads were added, and the Supabase tables and migrations were not modified. The existing `identity.nickname` column (32 characters) is unaffected; for two-field sessions that export field is `not_applicable`.

### Older saves

- Sessions saved with a single nickname still load and validate.
- A returning student who types the nickname as the first name (or the whole nickname split across both fields) gets "Welcome back" and continues the same session ID.
- The old record is never rewritten by a lookup; tests check this. Older sessions keep `displayName` only and have no `firstName` or `lastName`.

## Tests added or updated

- `tests/learning-improvements.test.mjs`: 15 unit tests, now part of `npm test`. They cover:
  - bubble fidelity to the engine
  - Skip and timing
  - fewer than three examples and ties
  - the answer key is never read
  - the route mask only removes cells
  - reachability, bridges and zones
  - no tunnelling at any speed or frame rate
  - diagonal speed
  - recovery from off-route positions
  - outline and guidance
  - name validation
  - older saves
  - names kept out of research records and default exports
- `tests/routes-names-browser.mjs`: 17 checks on the production build.
- `tests/knn-browser.mjs`: now checks that the thought bubble matches the stored prediction, plus timing, thumbnails and the detailed panel, and allows longer reaction time.
- Browser tests that typed a nickname now fill in First and Last Name. `research-browser.mjs` now expects first/last name in opt-in exports.
