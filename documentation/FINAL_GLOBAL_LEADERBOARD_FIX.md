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

Focused tests and production evidence will be recorded after the independent-browser checks. Existing completed test capabilities expired; two new real rounds are necessary to test the current session-scoped submission path without bypassing security. Their scores are genuine engineering observations, not participant records or fabricated high scores.
