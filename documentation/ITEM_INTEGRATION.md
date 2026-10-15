# Item Integration (33 food / non-food items)

All 33 items from `characters/items/` are live in the web game: in the Training Lab as real, rotatable 3D models with clue cards, and in the main game as floating encounters that Munch can inspect, eat or leave.

## Asset pipeline

| Step | Where |
|---|---|
| Source (unchanged) | `characters/items/exports/{food,non_food}/<id>.glb`, `characters/items/metadata/items.json` |
| Generator | `web3d/scripts/build-item-catalog.mjs` (`node scripts/build-item-catalog.mjs`) |
| Game models | `web3d/public/assets/items/models/<id>.glb` — byte-identical copies (md5 checked), flat folder so URLs never say food/non-food |
| Student-facing data | `web3d/public/assets/items/catalog.json` — id, name, model URL, real dimensions, triangles, smell/texture/softness/color/shape; sorted alphabetically |
| Answer key | `web3d/public/assets/items/ground_truth.json` — labels + look-alike pairs; read only by `src/items/GroundTruth.ts` |

Re-run the generator whenever the item collection is re-exported. Ids are the exact metadata/GLB ids.

## Code (`web3d/src/items/`)

| File | Role |
|---|---|
| `types.ts` | Item, feature, training-response, encounter and future-classifier types. Student labels (`'food' \| 'non-food'`) and ground truth (`'food' \| 'not_food'`) are separate types. |
| `ItemCatalog.ts` | Loads `catalog.json` once per page (failed loads retry). |
| `ItemAssetLibrary.ts` | Shared GLB cache: one request per GLB, in-flight promises shared, `clone(true)` instances share geometry/materials, missing assets resolve to `null` (logged), `dispose()` frees everything. |
| `ItemDisplay.ts` | Display sizing (main game 0.75–1.25 m largest side, size order preserved; training fits the viewer), per-item grip sizes/rotations, per-item animation phase. |
| `FloatingItem.ts` | Three.js-transform presentation: float, bob, slow spin, ease-out-back appear, shrink-away disappear, contact shadow, highlight ring (shared geometry/materials). |
| `ItemPreview.ts` | Training Lab 3D viewer: own small canvas/scene/camera (never touches the city camera, player or Munch), drag/touch/arrow-key turning, gentle auto-turntable, renders only while visible. |
| `TrainingSelection.ts` | Configurable balanced selection (default 10 items, 5 food / 5 non-food, ≥ 2 complete look-alike pairs + 1 extra twin, no repeats, pair members never back-to-back), seeded by the session id. |
| `TrainingController.ts` | Drives the existing Training Lab contracts (`setTraining`, classification events, `setTrainingCompletion`, `showTrainingCompletion`). |
| `ItemSessionStore.ts` | Persistence (`localStorage['mmc.items.v1']`, keyed by session id). |
| `ItemEncounterSystem.ts` | Main-game encounters + Munch interaction. |
| `ItemIntegration.ts` | Wiring: shared catalog/cache, training controller, one encounter system per Game instance (quality changes rebuild the Game). |

Hooks added to existing code (small, additive): `Game.updaters`, `Game.grid`, `Game.munchCharacter`, `Game.isGameplayEnabled`; `Application.trainingStage`, `addClassificationListener`, `setTrainingLoading`, `acknowledgeTrainingChoice`, `setEncounterPrompt`, `onEncounterAction`; `main.ts` attaches/detaches the item system around Game (re)loads.

## Current KNN gameplay

The original item integration is now extended with student-trained KNN. See [KNN_GAMEPLAY.md](KNN_GAMEPLAY.md)
for the algorithm, feature encoding, automatic encounters, reactions, local session fields, results and tests.

Training keeps its ten actual 3D items and five clue cards without showing the answer. The student's labels
fit the model. The main game tests normally 23 unseen items at the same four locations. Space starts Munch's
automatic prediction and reaction; manual Feed/Leave controls are superseded by the explanation's Next
encounter button. The answer key evaluates a fixed prediction; it never supplies training labels or votes.

Munch retains his existing 1.5× scale, robotic hand and unmodified clips. The developer-only skip remains
restricted to a development build with `?devSkip`; no public Skip Training button exists. A save without
usable student examples offers a return to the Training Lab rather than fabricating a model.

Existing local session saves are preserved; item sessions gain optional KNN model and prediction records.
No external analytics or Qualtrics transmission was added. Backups, original models, Blender assets, city,
movement speeds and map assets are unchanged.

## Tests

`npm test`, `npm run build`, then run `npm run preview` and `npm run test:knn-browser`.
`tests/item-integration.mjs` invokes the current automatic gameplay suite. Reports and screenshots are in
`documentation/screenshots/knn/`. See KNN_GAMEPLAY.md for test coverage and reproducible commands.
