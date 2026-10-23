# Complete global leaderboard

## Public names and disclosure

The project documentation and session instructions do not establish approval to publish students' first/last names on the publicly reachable game. Permission to collect names privately was not treated as publication permission. The requested privacy-safe alternative is implemented: **memorable game aliases**, such as `Brave Otter A12F`, generated from the random leaderboard entry UUID. The alias is stable across computers and reloads; it is not derived from a student's name or private research UUID. Players see their alias and rank in the results-board note after their score is acknowledged.

Actual entered names remain exclusively in the existing private identity/reporting system. No researcher login, allowlist, student login, setup screen, collection period, display-name input or upload button was added. Actual full-name display remains unavailable without an explicitly approved disclosure arrangement. This task makes no claim that such approval exists.

## Exact flow and association

1. The unchanged name-entry/session system creates a new research UUID and records entered names privately.
2. At game completion, existing scoring and `GlobalLeaderboard.enqueue` queue the score with a random, durable submission key. `generatedDisplayName` and `send` in `web3d/src/leaderboard/GlobalLeaderboard.ts` deliberately create/sanitize the old opaque public code. The existing Edge Function enforces pseudonyms and validated counts/scores.
3. The existing submission RPC stores one central leaderboard entry, with the existing capability-verified private session/round link when available. Missing research authority does not block public scores. Retries use the same key.
4. The new read-only `mmc_leaderboard_page` RPC returns the entry's memorable game alias, score, correct predictions, total items and rank. It never queries `mmc_identity` or `mmc_research`. No private names or research UUIDs are returned.
5. Both leaderboard displays render these server-provided values. Names are never identifiers or matching keys. Existing verified UUID associations are unchanged; identical-name sessions and repeated rounds stay separate under the existing ranking rules.

Historical entries receive game aliases from their own random entry IDs. No actual names or private UUID links are inferred. Stored opaque codes, all scores, timestamps, original records and existing reporting views remain unchanged. Game aliases are display labels, not unique identity keys.

## Every ranking is reachable

The initial display loads 25 ranked entries. **Load more players** increases the displayed prefix by 25 until every entry is loaded. The read API bounds individual responses to 100 rows; that is a page size, never an overall ranking limit. There is no top-3/top-10/top-50 limit in the new display. The old read RPC remains unchanged for older clients.

A fixed column header and scrollable viewport keep the interface compact. All five fields remain available on narrow screens by horizontal scrolling. Gold, silver and bronze styling remains for ranks 1–3. The old Show Top 3/View More collapse control is removed. The same complete component is available in the main-menu leaderboard and directly within final results.

The existing 15-second visible-board refresh is retained. Only the requested prefix is refreshed; loading does not fetch the entire database by default. Requests do not overlap. A version fingerprint prevents combining pages from different ranking snapshots; a changed snapshot restarts the bounded load. Scroll position is retained, and rows no longer briefly disappear in entrance animations on each poll. Existing retries, duplicate prevention, offline queue, ranking order and score validation are untouched.

Ranking remains: game points descending, correct predictions descending, completed items descending, creation time ascending, entry UUID ascending. Every round remains independently ranked; students are never merged by name.

## Verification and deployment

- 19 focused database/client/submission tests passed, plus TypeScript and production build. Existing Zod/Rollup comment-annotation warnings remain harmless.
- A disposable local PostgreSQL database supplied 57 ranked fixture entries. Tests traversed all pages and checked exact source ranking, stable aliases, historical unlinked entries, current-player rank outside the first page, unchanged source rows and private-access denials. A separate 126-row client case verified restart on concurrent changes across multiple pages.
- Two isolated browsers loaded 25 → 50 → 57 local fixture rows, then automatically synchronized a 58th fixture entry. All ranks were reachable; fixed headers, scrolling, medals, mobile access to five columns, retained scroll position, results-board loading and cross-device equality passed. These were **local fixtures only**: no synthetic hosted records or new game rounds.
- Hosted migration added only two read functions. A protected backup was verified. All 12 existing leaderboard entries retained their values at migration time. All original submission functions, read RPC, research/identity views, grants and RLS policies were unchanged.
- Hosted HTTP checks traverse real records in five-row pages, compare exact rank/score/count ordering with stored records, verify aliases and current-player metadata, reject stale pagination versions, and check private-read denial. The two previously completed engineering sessions retain their correct UUID/name/score associations. All 20 existing hosted research/report conservation and security checks pass.

Production commit `67ad2d8` reached Vercel READY at https://monster-munch-six.vercel.app/. Two independent browser processes verified identical complete hosted rankings, 15-second refresh, reload persistence and automatic recovery of the two original engineering submissions. All successful recovery responses were duplicate acknowledgments for the original entry IDs: no new scores or research sessions were created. All 12 hosted rows are reachable. The real results-board component also passed an explicit own-alias/rank note check in the local fixture. [Verification evidence](research/audit/COMPLETE_LEADERBOARD_VERIFICATION_20261022.json) distinguishes hosted records from local synthetic fixtures. No existing hosted record is deleted or backfilled. Refresh an already-open game once to load the updated frontend; active rounds are not forcibly reloaded.
