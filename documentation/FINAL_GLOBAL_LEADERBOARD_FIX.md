# Global leaderboard: private names, shared scores

The public game deliberately displays a generated per-round pseudonym. Public names must remain pseudonymized. Existing leaderboard rows had no research-session link, so joining them to identity by name, score or time would be unreliable and is not attempted.

New completed rounds retain the existing score/count validation, ranking order and random retry key. Their existing session write capability additionally authorizes a private exact UUID/round association. The server verifies its registered hash; the client never sends student names to the leaderboard endpoint. Public reads retain the same six pseudonym/score fields, with no UUID or identity access. Existing rows remain unchanged and unlinked unless an actual verified retry supplies the original submission proof.

One shared Supabase leaderboard remains authoritative. Visible results/leaderboard screens poll every 15 seconds without overlapping refreshes. Reads pause in hidden tabs or other game screens. A bounded retry loop runs pending submissions using the existing backoff, and reconnect/foreground events wake the loop. Polling does not reset the board to a loading screen. Opening the board still fetches current rankings.

## Researcher-only named leaderboard

Open https://supabase.com/dashboard/project/rkuwptrqfxgatnhyrnih/sql/new as the existing authorized postgres role. Run `supabase/queries/researcher_named_leaderboard.sql` and save it privately. It displays rank, exact first/last/full name, game points, exact session UUID/round and source entry ID. It reads the same central entries and existing private identity mapping, with the original ranking rules. Identical names are never merged, and repeated rounds retain separate entries. NULL means unlinked/missing identity; no names are guessed. SQL Editor result grids update when the query runs, not as a realtime subscription.

There is **no active researcher-display authentication boundary in the public game**. Therefore no names endpoint, hidden-URL switch, local-storage researcher flag or name-unmasking game control was added. A named browser leaderboard with automatic updates requires an agreed researcher-only access mechanism. Student logins or changes to gameplay are not required. Until that choice is made, the private SQL query is the named interface and the public game stays pseudonymized.

## Data and security

No research tables, reports, collection logic, scores or leaderboard entries were deleted/rebuilt. Nullable association fields and a service-role-only RPC were added to the existing leaderboard table. No new table or schema was created. Existing grants, RLS policies and public read RPC are unchanged. Deleting a research session through a future approved deletion procedure clears its private leaderboard FK, preserving only the pseudonymized score. Database access and existing session capability remain distinct: a session capability cannot read any participant names.

New queues retain required-link state and retry if session authority is temporarily unavailable. Existing legacy queues keep their prior public submission behavior. The normal enrollment renewal mechanism remains responsible for renewing valid saved-session authority. Historical saves are not adopted. Local backups are retained; local queued scores are never described as hosted scores.

## Verification

**Passed:** 22 focused automated tests; TypeScript and production build; two independent fresh browsers completing natural five-minute production rounds. The earlier completed sessions' capabilities had expired, so two new real rounds tested current session-scoped submission without bypassing security.

| Engineering session UUID | Points | Hosted rank at verification | Exact private name/UUID match |
|---|---:|---:|---|
| `7ba4f5c8-b799-42af-9c63-8fb4bd05d00e` | 100 | 9 | Yes |
| `3e7f7f04-5c6c-4563-a9e8-5c7159f95810` | -50 | 10 | Yes |

Both sessions are explicitly tagged engineering verification, not participant observations. Their exact entered names appear in the private SQL leaderboard and match existing identity mappings. Scores match actual KNN prediction outcomes and final research results. Each UUID/round has one leaderboard entry. Duplicate HTTP replays returned the original IDs. The first browser's intentionally interrupted delivery recovered automatically with no upload button or navigation needed. Both menus showed identical rankings after reload. Each browser made seven leaderboard reads; Computer A observed Computer B's new pseudonym arrive automatically while its board was open. Public calls returned only the original six allowed fields. A forged session capability and direct anonymous access to the new linking RPC were rejected; anonymous/authenticated roles cannot run the named query.

The existing nine leaderboard entries retain their original field values; their unverified UUID/name links remain NULL. No records were removed. The backend function is version 8, ACTIVE. Migration history records `20261023020047 / leaderboard_session_links`; the local file is `202610230001_leaderboard_session_links.sql`. The source checksum and verified protected backup are recorded in the [sanitized evidence](research/audit/GLOBAL_LEADERBOARD_VERIFICATION_20261022.json). Production commit `8521c52` reached READY and was tested at the normal URL. A follow-up caption correction removes outdated first-name/initial wording without altering layout or behavior.

Existing harmless Zod/Rollup comment-annotation warnings remain. No privileged credentials, real participant names or submission/capability keys are included in verification evidence. The public ranking now includes the two genuine engineering scores above; deletion requires separate approval and was not performed.
