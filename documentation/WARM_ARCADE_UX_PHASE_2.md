# Warm Arcade UX phase 2 + global leaderboard (October 2026)

## 1. Overview

This round is targeted polish on the installed Warm Arcade game, not a rebuild. It also adds a cross-device
leaderboard that is built and fully tested **locally** but **not yet deployed** to the hosted Supabase project
(see sections 14–15).

**Unchanged:** palette, fonts, the city, Munch, the 10-example Training Lab, the KNN model (K = 3, encoding,
distances, votes), four simultaneous items, the minimap and arrows, the practice tutorial's state machine, the
80-second real-time challenge clock, scoring, save/resume, local research recording and exports, and the
research database design. Research uploads remain disabled.

**What changed:**

| Part | Change |
|---|---|
| 1 | The tutorial's WATCH MUNCH THINK / YOU'RE READY! card moved to the lower centre-left and is more prominent |
| 2 | The KNN stages are slower and clearer: 9 s in Learning Mode, 5 s in Fast Mode, longer title cards, a bigger active-stage chip |
| 3 | A two-step explanation: the decision summary, then an optional "See the clues" view built from the real per-clue distance |
| 4 | A compact Results dashboard that fits a laptop screen without scrolling |
| 5 | A secure global leaderboard: additive migration, Edge Function, and an offline-safe client |

## 2. Files changed

**New**
- `web3d/src/items/ClueSimilarity.ts`: the exact per-clue breakdown of the real KNN distance.
- `web3d/src/leaderboard/GlobalLeaderboard.ts`: the game's client, with its offline queue.
- `web3d/src/leaderboard/rules.ts`: name and validation rules shared with the server (byte-identical copy).
- `supabase/migrations/202610180001_global_leaderboard.sql`: an additive migration.
- `supabase/functions/mmc-leaderboard-submit/index.ts`, `handler.ts` and `rules.ts`: the Edge Function.
- `supabase/tests/leaderboard_verification.sql`: read-only checks to run on the hosted project after applying the migration.

**New tests**
- `web3d/tests/clue-similarity.test.mjs`
- `web3d/tests/leaderboard.test.mjs`
- `web3d/tests/ux-phase2-browser.mjs`
- `web3d/tests/leaderboard-browser.mjs`
- `web3d/tests/helpers/local-supabase.mjs`

**Documentation:** `documentation/WARM_ARCADE_UX_PHASE_2.md` (this file) and `documentation/screenshots/ux-phase-2/`.

**Changed: game code**
- `web3d/src/items/KnnThoughtBubble.ts`: stage durations, title-card time and copy.
- `web3d/src/items/PredictionPanel.ts`: the two views.
- `web3d/src/items/ItemEncounterSystem.ts`: passes the model encoder and the Continue action; comment updates.
- `web3d/src/items/ItemIntegration.ts`: global leaderboard queueing and refreshing.
- `web3d/src/items/ItemSessionStore.ts`: comment updates.
- `web3d/src/items/GameplayTutorial.ts`: the THINK card copy.
- `web3d/src/ui/ArcadeScreens.ts`: global/device board, status lines and View more.
- `web3d/src/ui/Application.ts`: `setGlobalBoard`, leaderboard-open hook, and the keyboard fix below.
- `web3d/src/ui/contracts.ts`: `GlobalBoardView`.
- `web3d/src/ui/arcade/components/Leaderboard/Leaderboard.ts`: keeps host classes (bug fix).

**Changed: styles and config**
- `web3d/src/ui/application.css`: stage chips, clue view, See why link.
- `web3d/src/ui/arcade/integration.css`: tutorial card, Results dashboard.
- `web3d/.env.example`: leaderboard settings; secrets documented as server-only.
- `web3d/package.json`: new test scripts.

**Changed: tests (updated to the new rules)**
- `web3d/tests/learning-improvements.test.mjs`: new stage timings.
- `web3d/tests/ux-polish-browser.mjs`: new title copy and timing, card width, summary word budget.
- `web3d/tests/knn-browser.mjs`: stage sampling window.

**Bugs found and fixed along the way**
- **Keyboard:** the encounter prompt's Space/Enter shortcut was firing even when a button in the explanation
  panel had focus, so keyboard users pressing Back or Continue jumped to the next item. Focused panel buttons now
  keep their own Enter/Space.
- **Leaderboard component:** it overwrote its root `className` on every update, dropping classes the host had
  added. This silently disabled the results-specific leaderboard styling.

## 3. Tutorial positioning changes

WATCH MUNCH THINK and YOU'RE READY! use the same single card. Only one card is ever on screen.

**Where it sits (responsive, never one fixed position):**

| Screen width | Position |
|---|---|
| Wider than 1100 px | Anchored to the screen centre line, not a corner: right edge at `50% − 236 px` (left of the centred item prompt and of Munch); bottom at `clamp(120px, 24vh, 260px)` (above the bottom controls and the prompt band) |
| 641–1100 px | Left side, just above the item prompt |
| Phones | Bottom-left beside Help / Pause / Settings, as before (the KNN bubble fills the top) |

**How it looks:**
- Cream background with a 4 px chocolate outline and a deeper drop shadow.
- A 56 px colourful icon, a 24 px heading, one line of text and five progress dots (4 of 5, then 5 of 5).
- A gentle 0.55 s pop-in followed by two slow bobs (4 px). Nothing flashes.
- No animation with reduced motion (the game setting or the device setting).
- The stray "thinking" dots that overflowed the card are hidden.

**Copy:** "WATCH MUNCH THINK / See how Munch makes a choice!" and "YOU'RE READY! / Press Space to start!"

**Verified at six sizes** (1536×960, 1440×900, 1280×800, 1024×768, tablet, phone): the card is on screen and
doesn't overlap the minimap, timer, points, KNN bubble, explanation, prompt, controls or Skip. It also doesn't
cover **Munch or the practice item**; the test projects their real 3D positions through the game camera.

The tutorial state machine (move → arrows → Space → think → ready) is unchanged.

## 4. KNN animation timing

| Stage | Learning (tutorial; one click in the challenge) | Fast (challenge default) |
|---|---|---|
| LOOK | 1.5 s | 0.9 s |
| REMEMBER | 2.0 s | 1.1 s |
| COMPARE | 2.0 s | 1.0 s |
| VOTE | 2.0 s | 1.1 s |
| DECIDE | 1.5 s | 0.9 s |
| **Total** | **9.0 s** (was 11) | **5.0 s** |
| Title card shown | 1.2 s (was 0.8) | 0.7 s (was 0.5) |

**Title cards:**
- The title card overlays the stage strip while the stage plays, so the durations include it. Nothing is added on top.
- Each card shows a large icon, the stage word and one line:

| Stage | Line |
|---|---|
| LOOK | Munch checks the new item! |
| REMEMBER | Munch remembers your examples! |
| COMPARE | Munch finds the closest matches! |
| VOTE | The three examples vote! |
| DECIDE | Munch makes its choice! |

**Active stage:** the current chip in the stage strip grows to 118% with an outline and shadow; finished stages
turn green.

**Unchanged:**
- Pause, Skip, Replay and reduced motion.
- The real neighbours, distances, labels and K = 3 votes (the bubble still throws if the displayed votes don't match the engine's).
- Timer rule: the 80-second clock keeps running during decisions and replays, and a decision in flight at 0:00 finishes and is scored once.

## 5. New two-step decision explanation

**View 1: Munch's decision.** This is the existing compact summary:
- The item picture and name.
- MUNCH SAYS: FOOD! or NOT FOOD!
- Right/wrong ("Munch guessed Food, but this is Not Food.").
- The three real nearest examples with the student's labels, the vote ("2 vs 1") and one sentence.

Its buttons:
- **Next: See the clues →** (primary, with a gentle nudge).
- **Replay**.
- **See why**, which opens the full detail kept for advanced users: exact names, labels, distances, vote counts,
  the correct answer, the normalisation note and the shared-words table.

**View 2: Why these examples?**
- The same three neighbours, in the same order.
- Under each example: up to three **"Similar …"** tags (for example Similar softness, Similar color, Similar size) and six tiny bars, one per clue (smell, texture, soft/hard, color, shape, size).
- Footer: "THESE WERE THE CLOSEST MATCHES!"
- **← Back** returns to View 1; **Continue →** goes on to the next item.

**Always optional:**
- The prompt's **Next item** (Space) works from either view.
- The clue view is never forced.
- The timer keeps running while it is open.
- Opening it changes nothing in the saved prediction.

**Keyboard:**
- Focus moves to Back when the clue view opens, and to Next when returning.
- Enter and Space activate the focused panel button (fixed in this round).

**Size:**
- At most about 470 px wide and ≤ 75% of the screen height.
- Never over the minimap, prompt, timer, points or controls at all six sizes.
- On phones the bars are hidden (the tags remain).

Munch never relearns: the note under the clues says the examples never change during the challenge.

## 6. Feature-similarity calculation

Checked against `web3d/src/items/KNN.ts` (encoding `item-clues-tokens-dimensions-v1`):

- **Each word clue** (smell, texture, softness, color, shape) is a multi-hot vector over the words in the student's 10 examples, plus an "unknown word" slot. Every set slot is `1/√(2n)`, so each clue's sub-vector has length `1/√2`.
- **Size** is width, height and depth, each min-max normalised over the training examples (unseen values clipped) and divided by `√3`.
- **The distance** is plain Euclidean over the concatenated vector.

**Consequence:** every one of the six groups can add **at most exactly 1** to the squared distance. So for each group

```
similarity(group) = 1 − (that group's part of the squared distance)        ∈ [0, 1]
Σ over the six groups of (1 − similarity) = distance²                     (exact)
```

This is a decomposition of the model's own distance. Nothing is weighted, re-ranked or invented, and the
model is not changed.

**Showing a clue as "similar"** (`SIMILAR_AT` in `ClueSimilarity.ts`):
- A **word clue** needs similarity ≥ 0.5 **and** at least one real shared word. For example, one word in common out of two each gives exactly 0.5; no shared word is never "similar".
- **Size** needs similarity ≥ 0.9.
- If no clue qualifies, the tag reads **"Closest overall match"**. When no neighbour has any similar clue, the footer reads "These were the closest overall matches."

**Proof in tests:**
- `clue-similarity.test.mjs` checks over 600 real neighbour comparisons across 40 random training sets. The sum equals distance² to 1e-9; every shared word is a real word of both items; no "similar" tag appears without one.
- `ux-phase2-browser.mjs` recomputes this in the running game from the saved prediction and the saved model.

## 7. Results screen redesign

One centred column, at most 680 px wide:
1. TIME'S UP! (smaller).
2. A points pill: about 60 px digits, ≤ 90 px tall in total.
3. One aligned row of Correct, Wrong and Items.
4. The Learning Summary: ring, headline, tricky item, Learn More (collapsible, unchanged content).
5. The leaderboard, the same width and left edge as the summary: top 3 plus the player's own row, and **View more (n)** for the rest, which scroll inside the list.
6. Play Again and Main Menu.

**Spacing** scales with the screen height (`vh`).

| Size | Result |
|---|---|
| ≥ 1280×800 | Fits with no page scroll and everything visible (verified at 1536×960, 1440×900 and 1280×800) |
| 1024×768, tablet, phone | Compact layouts with no horizontal overflow and an aligned stat row; the screen scrolls inside itself if needed, so the buttons are always reachable. Phones stack the stats as value/label tiles |

The column headers (Rank, Player, Score, Correct, Items) are kept in a compact size.

## 8. Supabase leaderboard architecture

```
Game (browser, publishable key only)
 ├─ read  → POST {SUPABASE_URL}/rest/v1/rpc/mmc_leaderboard_top   (anon EXECUTE; returns 6 approved columns)
 └─ write → POST {SUPABASE_URL}/functions/v1/mmc-leaderboard-submit
              Edge Function (server): origin allow-list, size/type checks, validation, hashing
              → public.mmc_leaderboard_submit(...) with the SERVICE ROLE (server-side secret)
                 → mmc_leaderboard.entries  (SECURITY DEFINER; checks; rate limit; idempotent)
```

**Data model** (`mmc_leaderboard.entries`):

| Column | Purpose |
|---|---|
| `id` | Entry id |
| `display_name` | "First L." |
| `score` | Points |
| `correct_count`, `wrong_count`, `items_completed` | Round counts |
| `duration_seconds` | Length of the round |
| `submission_key_hash` | SHA-256 of a random per-round key; unique (idempotency) |
| `client_hash` | HMAC of the caller's IP with a server secret; rate limiting only |
| `created_at` | Time of the result |

`mmc_leaderboard.rate_events` records attempts per hashed client (pruned after 2 days).

**Ranking** (same as the game's local board): score, then correct, then items (each descending), then the
earliest result, then id. It is deterministic and identical on every device.

**Game flow:**
1. When a round ends, it is added to this device's board as before.
2. If the global board is configured, the round is also queued once (`mmc.leaderboard.global.v1`) with a random submission key.
3. The queue uploads it in the background and fetches the top 10 plus the player's own row.
4. **Offline:** the result stays queued as *pending* (the same key on every retry, with back-off of 15 s / 1 min / 5 min / 15 min). The Results screen says "Couldn't reach the global leaderboard, so this device's results are shown. Your score is safe."
5. Opening the leaderboard (or starting the game) later uploads it **once**.

Pending results are never shown as global rows.

**Not configured:** the game shows "THIS DEVICE'S LEADERBOARD … the global leaderboard is not connected".
That is the state of the build installed today.

## 9. Privacy protections

- **Public name:** "First L." (first name ≤ 16 letters plus the last initial), formatted **on the device**. The full last name never leaves the device and is not in the queue. The server rejects anything else (for example "Maya Lopez").
- **No random nicknames:** new global entries don't get them. The *device* board keeps its nicknames, unchanged.
- **Nothing linkable to research:** no research session id, research data, identity record or raw IP is sent or stored. The submission accepts exactly seven fields: displayName, score, correct, wrong, items, durationSeconds, submissionKey.
- **Public reads** return only rank, display name, score, correct, items and is_you.
- **No full-name classroom view** was built. That would need separate access control and consent.
- **No name collected:** sessions without a name (nickname collection off) are not published, and the board says why.

## 10. Security controls

- **Browsers cannot write.** RLS is enabled **and forced** on both tables, with no browser policies, no table grants and no schema usage. The write function is EXECUTE-only for `service_role`, with Supabase's default function grants explicitly revoked.
- **Both functions** are `SECURITY DEFINER` with an empty `search_path`, and the Edge Function calls them through parameterised RPC.
- **The service-role key stays server-side** (Edge Function environment only). The game refuses to start the leaderboard with a secret or service-role key, and `.env.example` documents the leaderboard secrets as server-only.
- **Server validation** (shared rules, then the database CHECK constraints):
  - Score = 100 × correct − 50 × wrong.
  - correct + wrong = items, with items ≤ 23.
  - Duration 1–125 s.
  - Plausibility: items ≤ 1 + duration ÷ 2.
  - Name format.
  - No extra fields.
- **Request limits:** origin allow-list (`MMC_ALLOWED_ORIGINS`), POST only, JSON only, a 2 KB body limit, and generic error messages (no database details).
- **Abuse limits:**
  - At most 4 new submissions per client per minute and 20 per hour, plus a global cap of 300 per minute.
  - Duplicates are idempotent: a retry is answered with the original row, before the rate limit.
  - The function fails closed (503) without its `MMC_LEADERBOARD_SALT` secret.
- **Honest limitation: this is not cheat-proof.** The whole game runs in the browser, so the server cannot prove a score was earned. A determined person can send a *plausible* fake result (for example 8 correct in 80 s). The checks above block malformed, impossible and implausibly fast results and slow abuse; they do not prove gameplay. Stronger options would be signed server-issued round tokens with server-timed rounds, a CAPTCHA such as Turnstile, teacher moderation, or class codes. None is implemented.

## 11. Database migration details

- **File:** `supabase/migrations/202610180001_global_leaderboard.sql`, a single transaction.
- **It only creates:**
  - Schema `mmc_leaderboard`: two tables, three indexes and two owner-only policies.
  - `public.mmc_leaderboard_top` and `public.mmc_leaderboard_submit`.
  - The grants and revokes for those objects only.
- **It doesn't touch research:** nothing in `mmc_research`, `mmc_identity`, the research roles, grants or policies is read or altered. Neither original research migration was changed (hashes are listed in section 12).
- **Tests on a disposable PGlite:** applied after both research migrations, with Supabase-style `anon` / `authenticated` / `service_role` roles and Supabase's default privileges. A fingerprint of every research column, constraint, policy, grant, RLS flag, role and schema ACL is identical before and after.
- **Tests on a real local PostgreSQL 16:** also applied cleanly there after the research migrations.

## 12. Test results

Run on 17 October 2026 in the Linux copy (software rendering, no GPU), on the production build and dev servers.

| Check | Result |
|---|---|
| TypeScript (`tsc --noEmit`) | passes |
| Production build | passes |
| Unit + database tests (`npm test`, incl. new clue-similarity and leaderboard suites) | 80/80 |
| **New** UX phase 2 browser (`tests/ux-phase2-browser.mjs`; tutorial, KNN timing, two-step explanation, results at 6 sizes) | 56/56 |
| **New** global leaderboard browser (`tests/leaderboard-browser.mjs`; 2 devices, offline, abuse attempts; local stand-in) | 17/17 |
| UX polish | 52/52 |
| Tutorial | 22/22 |
| Challenge (80 s timer, scoring, save/resume) | 35/35 |
| Warm Arcade layout | 39/39 |
| KNN | 88/88 |
| Training Lab / skip visibility | 29/29 |
| Game flow | passed |
| Routes and names | 17/17 |
| Research export | 21/21 (pre-existing keyboard-focus check skipped; it fails on the earlier version too) |
| Migration on a real local PostgreSQL 16 | applied cleanly after the research migrations; anon denied table access and the write function |

**Not run:** `munch-scale`, `munch-character` (software-rendering timeouts, as before). **Not verified:** anything
on the hosted Supabase project (no access; see section 13).

**Tests updated to the new rules (no game changes):** new stage timings and title copy, the wider tutorial card,
the decision summary's word budget (it now has one more button), and a selector made specific after "View more" was
added to the leaderboard screen.

**Research migration hashes (unchanged):**

| File | MD5 |
|---|---|
| `202610150001_research_foundation.sql` | a724f327263c3dc6c12c1e7370d1c32b |
| `202610150002_research_access_design.sql` | 3bd4560835a970e1689063dd38de6f25 |

## 13. Known limitations

- **The global leaderboard is not deployed.** This session's Supabase connection belongs to a different account and has no access to project `rkuwptrqfxgatnhyrnih`, so nothing was applied or deployed there. Everything was verified against local stand-ins built from the real migration and the real handler.
- **Not cheat-proof** (see section 10).
- **Rate limits use a hash of the IP.** A whole classroom behind one school IP shares the per-client limit of 4 per minute and 20 per hour. If a class finishes at the same moment, some uploads wait and retry automatically, but limits may need raising for large classes.
- **Profanity:** first names are not filtered for profanity, only for format.
- **Screenshots:** some phone and menu screenshots show a plain sky because the tests turn off the game's continuous redraw. This is not a UI problem.
- **Not re-run:** the 3D Munch tests (`munch-scale`, `munch-character`) time out under software rendering, as before.

## 14. Deployment and setup status

| Step | Status |
|---|---|
| Implemented locally (game, migration, Edge Function, tests) | **Done** |
| Migration applied to hosted Supabase | **Not done** (no access from this session) |
| Edge Function deployed | **Not done** |
| Function secrets set | **Not done** |
| Game configured for the global board (`VITE_GLOBAL_LEADERBOARD`) | **Off** (shows this device's board) |
| Verified end-to-end against hosted Supabase | **Not done**; verified end-to-end against local stand-ins only |
| Research uploads | **Still disabled** |

## 15. Remaining manual steps (hosted setup)

Run these yourself, in your own Terminal, from `~/Documents/Monster_Munch_City`. You're already logged in to
the CLI from the earlier history repair. Never paste keys into chat.

1. **Check the history first (read-only).** `npx --yes supabase@2.121.0 migration list --linked`
   (link first if needed: `npx --yes supabase@2.121.0 link --project-ref rkuwptrqfxgatnhyrnih`).
   Expect only the two research versions. **Do not run `supabase db push`**: the local research file names
   differ from the hosted versions (see `documentation/research/SUPABASE_SETUP_REPORT.md`), and a push would try
   to replay them.
2. **Apply only the new migration.** In the Supabase dashboard's SQL editor, open
   `supabase/migrations/202610180001_global_leaderboard.sql`, paste it, and run it once. Then record it in history
   without re-running it: `npx --yes supabase@2.121.0 migration repair 20261018000001 --status applied --linked`.
   Use any unused version newer than the existing ones, and don't reuse the research versions.
3. **Verify (read-only).** Run each query in `supabase/tests/leaderboard_verification.sql` and compare with the
   expected results in its comments. Re-run `supabase/tests/hosted_verification.sql`; every research result must be
   unchanged.
4. **Set the function secrets.** Use a random salt you generate locally, for example `openssl rand -hex 32`:
   `npx --yes supabase@2.121.0 secrets set MMC_LEADERBOARD_SALT=<random> MMC_ALLOWED_ORIGINS=https://<your-game-origin>,http://localhost:5173`
5. **Deploy the function** without JWT verification (the game only sends the publishable key; the function does
   its own checks):
   `npx --yes supabase@2.121.0 functions deploy mmc-leaderboard-submit --no-verify-jwt`
6. **Turn it on in the game.** Create `web3d/.env.local` (git-ignored) with
   `VITE_GLOBAL_LEADERBOARD=true`, `VITE_SUPABASE_URL=https://rkuwptrqfxgatnhyrnih.supabase.co` and
   `VITE_SUPABASE_PUBLISHABLE_KEY=<the project's publishable key>`. Only the **publishable** key; never the
   secret or service-role key.
7. **Test without polluting the board.** Play one round locally and check that it appears, then remove that row
   in the SQL editor (`delete from mmc_leaderboard.entries where display_name = '<your test name>'`). Or run the
   whole check against a Supabase **branch** first.
8. **Deploy the website** only when you decide to. That is separate, and was not done.
