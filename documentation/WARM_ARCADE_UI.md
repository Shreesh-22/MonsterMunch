# Warm Arcade UI (October 2026)

The Claude Design UI package (`monster-munch-ui-package.zip`) is integrated as the game's presentation layer for six screens, using the game's own warm palette instead of the package's dark-indigo defaults. A new post-training gameplay tutorial was also added.

These are unchanged:
- The 3D city, Munch and his animations.
- The KNN engine and its visualization stages.
- Training feature values and answer labels.
- Spawning, the road graph and the cyan guide.
- Minimap coordinates.
- Scoring and timer rules.
- Save/resume, the research recorder and Supabase. Uploads are still disabled.

## Where things live

| Path | What |
|---|---|
| `web3d/src/ui/arcade/` | The package's `core/`, `icons/` and `components/` copied as-is. Small, documented additions: a timer note, explicit leaderboard ranks, a configurable results button and note, a factual Learning Summary line, warm confetti colours and a Training Complete detail line. |
| `web3d/src/ui/arcade/warm-arcade.css` | The Warm Arcade tokens: every `--mm-*` token mapped onto the game's tokens in `src/ui/tokens.css`. |
| `web3d/src/ui/arcade/components.css`, `animations.css` | The package's styles with every indigo or hard-coded colour replaced by tokens. Motion also follows the in-game Reduce motion setting. |
| `web3d/src/ui/arcade/integration.css` | Fit with the game: minimap-aware HUD layout, tutorial card positions, layer resets, responsive rules. |
| `web3d/src/ui/ArcadeScreens.ts` | The bridge. It feeds components from existing game state and routes their buttons to the existing `Application` actions. |
| `web3d/src/items/GameplayTutorial.ts` | The event-driven tutorial. |
| `ItemEncounterSystem` practice mode | The practice encounter used by the tutorial. |

## Warm Arcade palette

All values come from the game's original `tokens.css` unless marked *new*.

| Role | Token | Value |
|---|---|---|
| Main surface (cream) | `--mm-surface` → `--surface-panel` | `#fffbf2` |
| Sunken / tan | `--mm-surface-2` / `--mm-surface-3` | `#fdf3e1` / `#f6e6c8` |
| Pale mint (3D preview, learning card) | `--mm-surface-mint` *(new)* | `#e9f8f2` |
| Soft peach (clue card) | `--mm-surface-peach` *(new)* | `#ffeedd` |
| Lines | `--mm-line` → `--line` | `#ecd8b4` |
| Toy outline / dark text | `--mm-ink-950` → `--logo-outline` | `#3b2a18` |
| Body text / muted | `--mm-text` / `--mm-text-muted` | `#3d2b1f` / `#6e5a48` |
| Munch teal (primary accent) | `--mm-teal-500` → `--teal-400` | `#45c4ba` (dark `#11706a`, light `#dcf5f2`) |
| Food (existing button) | `--mm-lime-600` → `--leaf-600` | `#2b8424` |
| Not Food (existing button) | `--mm-grape-500` → `--lavender-600` | `#6553db` |
| Navigation cyan (arrows) | `--mm-cyan-400` | `#3ff0ff` |
| Score gold | `--mm-sun-500` → `--sun-400` | `#ffc23d` (deep `#c86a00`) |
| Correct (bright green) | `--mm-mint-500` *(new)* | `#46c96b` |
| Wrong (warm coral) | `--mm-coral-500` *(new)* | `#f0625a` (deep `#cc3f38`) |
| Warning (orange) | `--mm-orange-500` → `--sun-500` | `#ff9f1c` |
| Decorative pink | `--mm-pink-400` *(new)* | `#ff8fc8` |
| Silver / bronze (ranks 2 and 3) | `--mm-silver` / `--mm-bronze` *(new)* | `#e3e6ee` / `#f2b27a` |
| Focus ring | `--mm-focus` → `--focus-ring` | `#4232a8` |
| Shadows | `--mm-shadow-rgb` | warm brown `43, 30, 20` |

**Fonts.** The game's self-hosted Fredoka (500–700) and Nunito (600–900) cover every weight the package uses. The package's Google Fonts `@import` was not used, so there is no external request.

**No indigo.** A browser check measures every element larger than 15% of the screen on every redesigned screen and fails if any has a dark, blue-dominant background.

## Screens

**Training Lab** (package layout)
- Large interactive preview. This is the game's real 3D GLB preview, still drag-to-spin, on soft mint instead of the package's blue.
- Big Food (green) and Not Food (purple) buttons. Shortcuts: 1 or F for Food, 2 or N for Not Food.
- "TRAIN MUNCH / IS THIS FOOD?" with five clue rows using the package's SVG icons (no emoji) and the real feature values.
- One progress indicator ("3 / 10"). Removed: "No progress yet", the duplicate food/non-food bars, and the long hint paragraph.

**Training Complete.** "TRAINING COMPLETE! / Munch is ready! / LET'S PLAY!"
- A cream card with a teal/green/yellow/pink top stripe and the package's badge, burst, confetti and button shine.
- It also shows the factual line "Munch learned from your N examples".
- The city stays visible behind a light warm blur.

**Gameplay HUD** (package layout, adapted because the minimap is top-left)
- Score pill (gold "POINTS") and correct/wrong tallies at the top right.
- Countdown at the top centre. It turns orange at 30 s and coral at 10 s with a slow scale pulse (no flashing, off with Reduce motion), and shows "PRACTICE" or "PAUSED" when the clock is stopped.
- Help, Pause and Settings at the bottom right.
- "CORRECT! +100" and "WRONG! -50" verdicts.
- All on warm translucent cream pills.
- The large "Find items for Munch" panel is hidden during play.

**Results** (package structure): "TIME'S UP!" or "CHALLENGE COMPLETE!", then:
- The gold score block, counting up.
- Green Correct, coral Wrong and teal Items cards.
- "0:42 left" when finished early.
- The Learning Summary.
- This device's leaderboard.
- Play Again and Main Menu.

The old three stars, accuracy ring card and paragraphs are gone. The city stays visible.

**Learning Summary**
- The headline "MUNCH GOT X OUT OF Y RIGHT!" with a ring.
- One "Tricky item": the first wrong prediction in the saved records, with what Munch thought and what it really is.
- **Learn More** expands to the real three neighbours from that prediction record (name, the student's label, the real distance), the K-nearest-neighbours explanation, and "Munch only learns in the Training Lab. During the challenge it never changes its mind about your examples."

**Leaderboard** (package ranking cards)
- A cream panel with light row cards; gold, silver and bronze for ranks 1–3; the current player in teal with a "YOU" tag.
- Pseudonyms only. The game's own ranking rules and ranks are used unchanged.
- It appears inside Results and as the main-menu Leaderboard screen.

## Post-training gameplay tutorial

The flow is now: name → (story intro, unchanged) → Training Lab → Training Complete → **gameplay tutorial** → 2-minute challenge → Results.

Every step advances only on a real event:

| Step | Advances when |
|---|---|
| MOVE (W A S D keycaps light up) | Munch has really moved more than 1.5 m |
| FOLLOW THE ARROWS | Munch reaches the practice item's notice distance. The real cyan guide points to it. |
| PRESS SPACE | The student inspects the item |
| WATCH MUNCH THINK | The real KNN thought bubble is running. Cards sit in the left column so they never cover it. |
| YOU'RE READY! | The real prediction is explained. Space ("Start challenge") ends the tutorial. |

If events arrive out of order, for example Space before the arrows card, the steps catch up.

**The practice encounter**
- **Item:** the student's own first training example. So none of the 23 challenge items is used: the pool stays at 23 and the normal four do not spawn until the tutorial ends.
- **Placement:** 22–40 m away by walking distance, using a separate seed. The session's spawn counter is never touched.
- **What it shows:** the real KNN prediction. Because the item is one of the student's own examples, its closest example is itself (distance 0). The existing explanation panel already labels it "An example you taught Munch before".
- **Not saved:** no encounter entry, no prediction record and no points. The research journal gets no `prediction_generated`, `item_encountered`, `item_inspected` or `monster_action_completed` events.
- **The clock:** the 2-minute clock does not run until the tutorial ends (a separate `tutorial` pause condition in `ChallengeController`). The timer rules themselves are unchanged.
- **Research:** only `ui_action` events: `tutorial_started`, `tutorial_step` for each step, and `tutorial_completed`, `tutorial_skipped` or `tutorial_unavailable`. Each is deduplicated.

**Skip and safety**
- **Skip Tutorial** (bottom right) removes the practice item and starts the normal challenge immediately.
- **Can't get stuck:** if the practice item can't be placed or loaded within 12 s, the tutorial ends itself as `unavailable`. Skip, Pause and Help always work.

**Shown once per session**
- Only in round 1, before any encounter or challenge time.
- The result is stored as `tutorial` in the local item record. Resuming after the tutorial never shows it again; reloading in the middle of it shows it again from the start.
- Play Again rounds don't show it.

## Remaining notes

- The pre-training story tutorial ("TUTORIAL" screen, 4 panes) is unchanged. It still comes before the Training Lab, as before.
- The thought bubble, explanation panel, main menu, pause and settings screens already used the game's cream style and were left as they were.
- The package's preview harness (`previews/`) and its mock data were not copied into the game.
