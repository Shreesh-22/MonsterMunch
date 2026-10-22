> Current defaults, October 21, 2026: new Training Labs last **20 seconds** and new gameplay rounds last **300 seconds (5:00)**. Saved rounds retain their original limits. Gameplay time continues through KNN explanations and decision animations; the existing in-progress-decision expiry gate remains. The material below includes historical implementation/test details and older limits. See [current diagnostic](research/RESEARCH_PIPELINE_DIAGNOSTIC_20261021.md).

# Item collection expansion (Oct 2026)

Monster Munch City grew from **33 to 74 unique items**: **37 food and 37 non-food**. 41 new hand-built cartoon models were added.

Nothing existing was renamed, modified or deleted. These are byte-for-byte unchanged:

- the 33 original GLBs
- `items.json`
- `Monster_Munch_Items_Master.blend`
- every original item id

**Status:** installed locally; not committed, pushed or deployed (waiting for model review).

## 1. Existing inventory (33 items, unchanged)

**Before the expansion:**

- **Training Lab:** used the simple-v2 selection, 10 items per session.
  - 8 clear items: 4 food and 4 non-food, from 12 clear originals.
  - 2 tricky items: 1 food and 1 non-food, from 10 tricky candidates.
- **Gameplay:** the other 23 items were the encounters.

"Pool now" is the new fixed assignment.

| Item | ID | Category | Role before | Pool now | Model (GLB) |
|---|---|---|---|---|---|
| Apple | `apple` | Food | Training (clear example) | Training | `characters/items/exports/food/apple.glb` |
| Banana | `banana` | Food | Training (clear example) | Training | `characters/items/exports/food/banana.glb` |
| Cheeseburger | `cheeseburger` | Food | Training (clear example) | Training | `characters/items/exports/food/cheeseburger.glb` |
| Pepperoni Pizza Slice | `pepperoni_pizza` | Food | Training (clear example) | Training | `characters/items/exports/food/pepperoni_pizza.glb` |
| Chocolate Chip Cookie | `chocolate_chip_cookie` | Food | Training (clear example) | Training | `characters/items/exports/food/chocolate_chip_cookie.glb` |
| Vanilla Ice Cream Cone | `vanilla_ice_cream` | Food | Gameplay | Gameplay | `characters/items/exports/food/vanilla_ice_cream.glb` |
| Strawberry Cupcake | `strawberry_cupcake` | Food | Gameplay | Gameplay | `characters/items/exports/food/strawberry_cupcake.glb` |
| Chocolate Bar | `chocolate_bar` | Food | Gameplay | Gameplay | `characters/items/exports/food/chocolate_bar.glb` |
| Potato | `potato` | Food | Gameplay (sometimes 1 of 2 tricky training items) | Gameplay | `characters/items/exports/food/potato.glb` |
| Coconut (opened) | `coconut` | Food | Gameplay (sometimes 1 of 2 tricky training items) | Gameplay | `characters/items/exports/food/coconut.glb` |
| Carrot | `carrot` | Food | Training (clear example) | Training | `characters/items/exports/food/carrot.glb` |
| Blue Cheese Wedge | `blue_cheese` | Food | Gameplay (sometimes 1 of 2 tricky training items) | Gameplay | `characters/items/exports/food/blue_cheese.glb` |
| Mushroom | `edible_mushroom` | Food | Gameplay (sometimes 1 of 2 tricky training items) | Gameplay | `characters/items/exports/food/edible_mushroom.glb` |
| Strawberry | `strawberry` | Food | Training (clear example) | Training | `characters/items/exports/food/strawberry.glb` |
| Lemon | `lemon` | Food | Gameplay | Gameplay | `characters/items/exports/food/lemon.glb` |
| Watermelon Slice | `watermelon_slice` | Food | Training (clear example) | Training | `characters/items/exports/food/watermelon_slice.glb` |
| Wrapped Candy | `wrapped_candy` | Food | Gameplay | Gameplay | `characters/items/exports/food/wrapped_candy.glb` |
| Butter Stick | `butter` | Food | Gameplay | Gameplay | `characters/items/exports/food/butter.glb` |
| Gray Rock | `gray_rock` | Non-food | Training (clear example) | Training | `characters/items/exports/non_food/gray_rock.glb` |
| Pencil | `pencil` | Non-food | Training (clear example) | Training | `characters/items/exports/non_food/pencil.glb` |
| Kitchen Sponge | `kitchen_sponge` | Non-food | Training (clear example) | Training | `characters/items/exports/non_food/kitchen_sponge.glb` |
| Teddy Bear | `teddy_bear` | Non-food | Training (clear example) | Training | `characters/items/exports/non_food/teddy_bear.glb` |
| Plastic Apple | `plastic_apple` | Non-food | Gameplay (sometimes 1 of 2 tricky training items) | Gameplay | `characters/items/exports/non_food/plastic_apple.glb` |
| Toy Cheeseburger | `toy_cheeseburger` | Non-food | Gameplay (sometimes 1 of 2 tricky training items) | Gameplay | `characters/items/exports/non_food/toy_cheeseburger.glb` |
| Vanilla Ice Cream Candle | `vanilla_ice_cream_candle` | Non-food | Gameplay | Gameplay | `characters/items/exports/non_food/vanilla_ice_cream_candle.glb` |
| Cookies & Cream Candle | `cookies_cream_candle` | Non-food | Gameplay | Gameplay | `characters/items/exports/non_food/cookies_cream_candle.glb` |
| Chocolate Soap | `chocolate_soap` | Non-food | Gameplay (sometimes 1 of 2 tricky training items) | Gameplay | `characters/items/exports/non_food/chocolate_soap.glb` |
| Cupcake Bath Bomb | `cupcake_bath_bomb` | Non-food | Gameplay | Gameplay | `characters/items/exports/non_food/cupcake_bath_bomb.glb` |
| Strawberry Slime | `strawberry_slime` | Non-food | Gameplay | Gameplay | `characters/items/exports/non_food/strawberry_slime.glb` |
| Watermelon Sponge | `watermelon_sponge` | Non-food | Gameplay (sometimes 1 of 2 tricky training items) | Gameplay | `characters/items/exports/non_food/watermelon_sponge.glb` |
| Candy Eraser | `candy_eraser` | Non-food | Gameplay (sometimes 1 of 2 tricky training items) | Gameplay | `characters/items/exports/non_food/candy_eraser.glb` |
| Lemon Soap | `lemon_soap` | Non-food | Gameplay (sometimes 1 of 2 tricky training items) | Gameplay | `characters/items/exports/non_food/lemon_soap.glb` |
| Butter Candle | `butter_candle` | Non-food | Gameplay | Gameplay | `characters/items/exports/non_food/butter_candle.glb` |

- **Source and metadata:**
  - All 33 are built by `characters/items/scripts/items_build_r6.py` into `characters/items/blender/Monster_Munch_Items_Master.blend`.
  - Their feature data is in `characters/items/metadata/items.json`.
- **Game copies:**
  - models: `web3d/public/assets/items/models/<id>.glb`
  - thumbnails: `web3d/public/assets/items/thumbs/<id>.webp`
- **Asset checks:**
  - No duplicate or unused assets were found.
  - Every GLB maps to exactly one item id through `metadata/items.json` → `build-item-catalog.mjs`.
  - The 13 lookalike pairs are in `ground_truth.json`.

## 2. Suggested additions already present (excluded)

| Suggested | Already represented by |
|---|---|
| Strawberry | `strawberry` |
| Cheese wedge | `blue_cheese` (a wedge of blue cheese) |
| Ice cream cone | `vanilla_ice_cream` (a cone) |
| Cupcake | `strawberry_cupcake` |
| Mushroom | `edible_mushroom` |

- **Replacements:**
  - The 5 duplicate food suggestions were replaced by **doughnut, pear, cherries and egg**.
  - **Tennis ball** and **alarm clock** were added so the final collection is exactly 37 / 37.
- **Non-food list:** none of the 20 suggested non-food items existed, so all 20 were built.

## 3. New items (41)

| Item | ID | Category | Pool | Triangles | Features (smell · texture · softness · color · shape) |
|---|---|---|---|---|---|
| Pineapple | `pineapple` | Food | Training | 2920 | Sweet, tropical · Rough, bumpy, prickly skin · Firm · Golden yellow with green leaves · Tall oval with a leafy crown |
| Grapes | `grapes` | Food | Training | 3390 | Sweet, fruity · Smooth, juicy · Soft · Purple · Cluster of small spheres |
| Broccoli | `broccoli` | Food | Training | 3216 | Fresh, grassy · Bumpy florets, crunchy stalk · Firm · Dark and light green · Little tree shape |
| Corn on the Cob | `corn_cob` | Food | Training | 3192 | Sweet, grassy · Bumpy rows of kernels · Firm · Yellow with green husk · Long cylinder with leaves |
| Croissant | `croissant` | Food | Training | 2640 | Buttery, baked · Flaky, crispy outside, soft inside · Soft · Golden brown · Crescent |
| Pear | `pear` | Food | Training | 2504 | Sweet, fresh, fruity · Smooth skin, juicy inside · Firm · Light green · Teardrop / bell shape |
| Hot Dog | `hot_dog` | Food | Training | 2948 | Savory, smoky, bready · Soft bun, juicy sausage · Soft · Tan bun, red-brown sausage, yellow mustard · Long rounded bun |
| French Fries | `french_fries` | Food | Training | 1028 | Salty, fried potato · Crispy outside, soft inside · Medium · Golden fries, red carton · Bundle of sticks in a box |
| Pancake Stack | `pancake_stack` | Food | Training | 3388 | Sweet, buttery, maple · Soft, fluffy, sticky syrup · Soft · Golden brown with dark syrup · Stack of round discs |
| Cherries | `cherries` | Food | Training | 3392 | Sweet, fruity · Smooth, glossy, juicy · Soft · Deep red with green stems · Two small spheres on stems |
| Sushi Roll | `sushi_roll` | Food | Gameplay | 2520 | Fresh, mild, ocean-like · Sticky rice, soft fish · Soft · White rice, dark green seaweed, orange salmon · Short cylinders |
| Burrito | `burrito` | Food | Gameplay | 3392 | Savory, spicy · Soft tortilla, mixed fillings · Soft · Pale tortilla, silver foil, colourful filling · Long rounded roll |
| Waffle | `waffle` | Food | Gameplay | 2196 | Sweet, buttery, baked · Crispy grid, soft inside · Medium · Golden brown · Flat round disc with a grid |
| Pretzel | `pretzel` | Food | Gameplay | 3394 | Salty, baked bread · Smooth shiny crust, chewy · Firm · Dark brown with white salt · Twisted knot |
| Popcorn Bucket | `popcorn_bucket` | Food | Gameplay | 3394 | Buttery, salty · Light, fluffy, crunchy · Soft · White popcorn, red and white stripes · Tapered bucket heaped on top |
| Avocado (halved) | `avocado` | Food | Gameplay | 3076 | Mild, fresh, nutty · Creamy flesh, bumpy skin, hard pit · Soft flesh, hard pit · Dark green skin, light green flesh, brown pit · Pear-shaped half with a ball |
| Taco | `taco` | Food | Gameplay | 3392 | Savory, spicy · Crunchy shell, soft filling · Medium · Golden shell, colourful filling · Folded half-circle |
| Doughnut | `doughnut` | Food | Gameplay | 3393 | Sweet, sugary, fried dough · Soft, squishy, sticky icing · Soft · Pink icing, golden dough · Ring (torus) |
| Egg | `egg` | Food | Gameplay | 1408 | Neutral (none through the shell) · Smooth, hard shell · Hard shell · White · Oval |
| Sneaker | `sneaker` | Non-food | Training | 3392 | Rubber, fabric · Soft fabric, bendy rubber sole · Medium · Blue, white and orange · Long low shoe |
| Umbrella | `umbrella` | Non-food | Training | 3392 | No smell · Smooth nylon canopy, hard handle · Hard frame, flexible canopy · Teal and yellow · Dome on a stick |
| Soccer Ball | `soccer_ball` | Non-food | Training | 1920 | Rubber, leather · Smooth, firm, bouncy · Firm and bouncy · Black and white · Sphere |
| Hammer | `hammer` | Non-food | Training | 1212 | Wood, metal · Smooth wood, cold hard metal · Very hard · Brown, green and silver · Handle with a T-shaped head |
| Toothbrush | `toothbrush` | Non-food | Training | 1320 | Minty plastic · Smooth handle, stiff bristles · Hard handle, bristly head · Blue, lime green and white · Long thin stick with bristles |
| Sunglasses | `sunglasses` | Non-food | Training | 3500 | Plastic · Smooth, hard, glossy lenses · Hard · Black with dark blue lenses · Two circles joined by a bridge |
| Backpack | `backpack` | Non-food | Training | 2912 | Fabric · Soft woven fabric · Soft · Red and dark blue · Rounded box with straps |
| Scissors | `scissors` | Non-food | Training | 984 | Metal, plastic · Smooth, hard, sharp blades · Hard · Silver and orange · Two blades with two loops |
| Smartphone | `smartphone` | Non-food | Training | 520 | No smell · Smooth glass and metal · Hard · Black with a bright blue screen · Thin rounded rectangle |
| Headphones | `headphones` | Non-food | Training | 3388 | Plastic, foam · Smooth plastic, soft cushions · Medium · White, pink and grey · Arch with two round cups |
| Flashlight | `flashlight` | Non-food | Training | 1104 | Plastic, metal · Smooth, hard · Hard · Yellow and black · Cylinder with a wider head |
| Padlock | `padlock` | Non-food | Training | 1616 | Metal · Smooth, cold, heavy · Very hard · Gold and silver · Block with a U-shaped loop |
| Wrench | `wrench` | Non-food | Training | 780 | Metal, oil · Smooth, cold, hard · Very hard · Silver · Long flat bar with ends |
| Toy Car | `toy_car` | Non-food | Training | 3382 | Plastic · Smooth, glossy, hard · Hard · Bright red · Small car shape |
| Alarm Clock | `alarm_clock` | Non-food | Training | 2352 | Plastic, metal · Smooth, hard · Hard · Blue, white and silver · Round with two bells on top |
| Rain Boot | `rain_boot` | Non-food | Gameplay | 3392 | Rubber · Smooth, glossy, bendy rubber · Medium · Bright yellow with a dark sole · Tall boot |
| Fishing Hook | `fishing_hook` | Non-food | Gameplay | 2160 | Metal, plastic · Sharp hook, smooth bobber · Hard · Silver, red and white · J-shaped hook and a ball |
| Rubber Duck | `rubber_duck` | Non-food | Gameplay | 3390 | Rubber · Smooth, glossy, squishy · Slightly squishy · Bright yellow with orange beak · Duck shape |
| Toy Robot | `toy_robot` | Non-food | Gameplay | 908 | Metal, plastic · Smooth, hard · Hard · Silver and blue · Blocky figure |
| Magnet | `magnet` | Non-food | Gameplay | 564 | Metal · Smooth, cold, hard · Very hard · Red with silver tips · U-shape |
| Hairbrush | `hairbrush` | Non-food | Gameplay | 2300 | Plastic · Smooth handle, bristly pad · Hard handle, springy bristles · Purple, black and white · Oval head on a handle |
| Tennis Ball | `tennis_ball` | Non-food | Gameplay | 3394 | Rubber, felt · Fuzzy felt, bouncy · Firm and bouncy · Yellow-green · Sphere |

**Deliberately challenging items.** The features are realistic, not tuned for the KNN.

- **Food that resembles non-food:**
  - egg: hard, smooth, oval, like a toy or a stone
  - corn cob, waffle and pretzel: firm, with grid or knot shapes
  - avocado: rough, dark skin
- **Non-food that resembles food:**
  - rubber duck: yellow, squishy, toy-like
  - tennis ball: fuzzy, round and yellow-green, like fruit
  - toy robot and magnet: bright red and silver
  - rain boot: rubbery
  - hairbrush: soft bristles

A test model trained on the *true* labels of the whole training pool gets most gameplay items right, but not all (see §6).

## 4. Totals and pools

| | Food | Non-food | Total |
|---|---|---|---|
| Original | 18 | 15 | 33 |
| New | 19 | 22 | 41 |
| **All** | **37** | **37** | **74** |
| Training pool | 18 | 19 | 37: the 12 clear originals + 25 new |
| Gameplay pool | 19 | 18 | 37: 21 originals (every tricky lookalike) + 16 new |

- **Separate pools:**
  - The pools are fixed and disjoint: `TRAINING_POOL` and `GAMEPLAY_POOL` in `web3d/src/items/TrainingSelection.ts`.
  - An item is never both a training example and an evaluation encounter.
- **Training Lab (`pool-v3-timed`):**
  - **Order:** the 30-second lab walks through the whole 37-item pool, with food and non-food alternating. The order is shuffled per session but deterministic for that session.
  - **No repeats:** every item is shown once before anything repeats. 37 answers in 30 s is not realistic, so in practice students never see a repeat.
  - **Unchanged:**
    - the timer
    - pause / resume and refresh behaviour
    - response recording
    - K=3
    - the "latest label per item, one vote" rule
  - **Older sessions:** sessions started before this change keep their simple-v2 set.
  - **Old catalogs:** a catalog without the expansion falls back to simple-v2 automatically.
- **Gameplay:**
  - **Round size:** each round draws **23** items from the gameplay pool. That's the same per-round count as before, so the leaderboard rules and the hosted database check (at most 23 items) still hold.
  - **Selection:**
    - Any item the student trained on is excluded.
    - Lookalike twins of trained items come first, and food and non-food stay balanced.
    - Items already logged in the round are kept on a resume.
    - Play Again draws a fresh set.
  - **Untouched:**
    - animations
    - the LOOK → REMEMBER → COMPARE → VOTE → DECIDE sequence
    - explanations and the nearest-neighbour calculations
    - scoring, the 3:00 duration and the UI
- **Research (Supabase):**
  - Item ids are free text everywhere they are recorded:
    - training responses
    - KNN model examples
    - encounters and predictions
    - nearest neighbours
    - final results
  - So the new ids are recorded with no schema change.
  - No migration, RLS or authorization change was made, and nothing was uploaded.
  - The recorded selection strategy is now `pool-v3-timed`, and `baseCount` is 37.

## 5. Files and locations

| What | Where |
|---|---|
| **Blender source for the new models** (all 74 items laid out in a grid; new ones carry the custom property `expansion_2026_10`) | `characters/items/blender/Monster_Munch_Items_Expansion.blend` |
| Build script for the 41 new models (reuses the r6 helper library) | `characters/items/scripts/items_build_r7_expansion.py` |
| Metadata generator → metadata | `characters/items/scripts/make_items_json_expansion.py` → `characters/items/metadata/items_expansion.json` |
| **GLB exports** | `characters/items/exports/food/<id>.glb`, `characters/items/exports/non_food/<id>.glb` |
| Raw 800 px renders → game thumbnails | `characters/items/renders/_raw/<id>.png` → `web3d/public/assets/items/thumbs/<id>.webp` |
| Game models, catalog, answer key | `web3d/public/assets/items/models/<id>.glb`, `catalog.json`, `ground_truth.json` (generated by `web3d/scripts/build-item-catalog.mjs`, which now also reads `items_expansion.json`) |
| Code | `web3d/src/items/TrainingSelection.ts` (pools, `selectTimedTrainingPool`, `selectChallengeItems`), `TrainingController.ts`, `ItemEncounterSystem.ts` |
| Backups of every changed file | `_backups/item-expansion-20261020/` |

**Model specs:**

- **Tooling:** built headless with Blender 5.2.2, the same version as the project, to the r6 style rules.
- **Materials:** colour-only toon materials.
- **Placement:** bottom-centred at the origin, exported Y-up, at real-world size. The game normalises the on-screen size.
- **Size:** 1,000–3,500 triangles each (budget 4,000). Items over 3,500 were decimated at export only. All 74 GLBs together are 4.1 MB.

## 6. Test results

All checks were run on a copy of the project. No research data was uploaded anywhere. Every test uses in-memory synthetic data, and the browser tests confirm no request leaves the page.

**Unit and build checks:**

| Check | Result |
|---|---|
| TypeScript (`tsc --noEmit`) | pass (on the copy and on the Mac) |
| Production build (`npm run build`) | pass; bundle size unchanged |
| `npm test` (now includes `tests/item-expansion.test.mjs`) | 167 pass / 1 fail |

The one failure is "Frontend has no privileged credentials…", which also fails on the untouched baseline and is unrelated to this change.

**New `item-expansion` tests (5/5 pass):**

- at least 70 unique ids, with no duplicate ids or names, and every original id kept
- 37 / 37 balance
- valid features for every item, at most 4,000 triangles each, and every GLB readable
- disjoint, balanced pools that cover the catalog
- the full 37-item pass before any repeat, alternating food and non-food
- 23 balanced challenge items per round, never a training item
- K=3 predictions with 3 distinct neighbours

**Updated unit tests:**

- `knn` and `challenge` tests now expect 74 items and the 23-item round.
- The simple-v2 fallback is still covered.

**Browser tests (headless Chromium, production build):**

| Test | Result |
|---|---|
| `knn-browser` | 88/88: all 74 GLBs load once, no missing materials, 37-item balanced first pass, responses recorded, K=3 model, predictions, resume |
| `timed-training-browser` | 24/24: 30 s timer, 13 different items with no repeats, pause / resume, hidden tab, refresh, time-up, zero-answer retry |
| `challenge-browser` | 36/36: 23 challenge items with none trained, scoring, 3:00 timer, explanations, Play Again |

**KNN sanity check:**

- **Setup:** a model trained on the true labels of all 37 training items.
- **Result:** it gets **30 of 37** gameplay items right.
- **Misses:**
  - coconut, edible mushroom, wrapped candy, avocado and egg (food that looks non-food)
  - watermelon sponge and tennis ball (non-food that looks food)
- **Conclusion:** the challenge stays real, and nothing is forced.

**Performance:**

- All 74 GLBs together are 4.1 MB, an average of 56 KB per item.
- Models are loaded on demand, and only 4 items are active at a time.
- Thumbnails are 160 px WebP, 271 KB in total.
