# Student names and research results

Project: `rkuwptrqfxgatnhyrnih`. Production: https://monster-munch-six.vercel.app/.

## Open the named researcher report

1. Open [Supabase SQL Editor](https://supabase.com/dashboard/project/rkuwptrqfxgatnhyrnih/sql/new) with your existing authorized project access. Select the existing **postgres** role.
2. Paste [named_student_research_report.sql](../../supabase/queries/named_student_research_report.sql) and run it. Save it **privately** as **Student names and research results**.
3. The first four columns are **First Name, Last Name, Full Name, Session ID**. Each row then shows readable Training Lab answers, training accuracy, encounters, KNN/gameplay summaries, prediction accuracy, separate research score/game points, and completion.
4. For one adventure, uncomment the UUID `WHERE` filter and replace its placeholder. Always use the full session UUID. A name can occur in multiple sessions and is never an identifier.
5. Use the result grid's CSV download/export control. Remove any row limit before exporting all sessions. Keep named exports in restricted researcher storage.

For the shortest overview, run:

```sql
SELECT *
FROM mmc_identity.research_session_overview
ORDER BY session_started_at DESC NULLS LAST, session_id;
```

For complete training answers, model vectors, predictions, ranked neighbors/distances, actions and all results for one UUID:

```sql
SELECT *
FROM mmc_identity.research_session_details
WHERE session_id = 'REPLACE_WITH_FULL_SESSION_UUID';
```

The [reporting guide](SUPABASE_RESEARCH_REPORTING_GUIDE.md) and [workspace queries](../../supabase/queries/research_reporting_workspace.sql) explain every metric and provide item-level exports. SQL timestamps display in the current SQL session timezone; select UTC for consistent exports. The readable summaries retain all recorded attempts; raw values remain in the private details view. No report infers unanswered questions or missing names.

## Why public.student_sessions has no names

That view intentionally presents identity-excluded research data. Names are already stored in `mmc_identity.session_identity`; the existing four private researcher views join them using `session_identity.session_id = research_sessions.id`. The named query combines the existing overview/details using that same UUID. No new tables, database views, copies, migration, public grants or authentication screens are needed.

Use SQL Editor for these private reports. Do not expose `mmc_identity` through Data API settings or grant browser roles access. Access requires the existing SQL Editor role or a database role already authorized for **both** identity and research; either reader privilege alone is insufficient.

## Verified collection path

The existing Play handler captures the entered first/last name separately from the leaderboard display name, creates a fresh UUID, and starts automatic enrollment/synchronization. After the first research batch is acknowledged, the existing separate write-only identity endpoint saves the raw entered names for that UUID. The endpoint validates session-scoped authority, origin, rate and payload; it returns an acknowledgment, never a readable name record. Offline recording and retries remain unchanged.

Names are not saved atomically at the click itself: network availability and the first research receipt are required. They upload automatically without an extra action. A completed upload acknowledgment and the hosted private mapping are the verification signals.

## Verification results

Actual participant names are deliberately excluded from this repository report. The source audit confirms the existing private reports already start with the three name columns and full UUID. This change adds a convenient readable SELECT and instructions; it does not alter the application, database objects, records or permissions.


### Hosted results

Two consecutive new adventures were played through the normal production URL in one fresh, isolated browser, with the natural 20-second Training Lab and five-minute game clocks. They are explicitly marked `automated-verification`, not participant observations.

| Entered first name | Entered last name | Exact session UUID | Training answers | Encounters | Predictions / neighbors | Final result |
|---|---|---|---:|---:|---:|---|
| Verification Alpha | Identity One | `4c0c78fe-fdbc-4cf9-94b6-7e158c47fe60` | 4 | 5 | 1 / 3 | Completed |
| Verification Beta | Identity Two | `a9451bd0-880d-4c20-a2f3-126e44ce0918` | 6 | 5 | 1 / 3 | Completed |

Both exact first/last names were automatically acknowledged **before training started**, then independently compared with the hosted private mapping and named reports. Both sessions have a research session, training plan, responses, actual model/vectors, encounters, predictions/votes/neighbors/distances, activity and final result linked to the correct UUID. Source values match local records. All five existing public research views have their expected rows, without names. The private report's names, readable summaries and scores match the same source records; names-first CSV export round-tripped intact.

No Supabase Auth requests or rejected ingestion requests occurred. Final local upload queues were empty and identity acknowledged. Engineering leaderboard submissions were suppressed only in the isolated test browser; the production leaderboard code/data were unchanged, and its normal public read rendered successfully. No user browser storage was read, cleared or modified.

**Existing-session audit:** 10 hosted sessions, 9 identity mappings, zero completed sessions missing identity, zero orphan identities. Every report name matches its private source mapping. The sole missing identity is old, incomplete session `6ea5d949-665a-4afd-a0be-01cb1fbeb012`; its source is unclassified. No name is available to verify or backfill. It remains NULL in named reports. Presence and exact report/source equality are verified for existing mappings; the original entered spelling of historical non-test sessions cannot independently be reconstructed from database presence alone.

One preliminary engineering run was interrupted while strengthening the test's pre-training identity acknowledgment check: `1226e555-ff82-40a1-85e0-b440b1a9f590`. Its existing mapping/records were retained; no deletion or backfill occurred. It is distinct from the two completed checks above.

**Checks:** 8 focused automated tests passed, TypeScript/production build passed, 20 hosted source-conservation/security assertions passed, and 24 private-report role-denial probes passed. All 12 source tables retain forced RLS, with no browser grants. The build emitted the existing harmless Zod/Rollup comment-annotation warnings.

No gameplay, collection, KNN, name entry, session generation, database object, grant or policy changes were needed. The existing production reports already work; no application or database deployment is required for this query/documentation improvement.

[Sanitized engineering verification evidence](audit/STUDENT_NAMES_VERIFICATION_20261022.json) contains only engineering names plus aggregate audit findings; actual participant names are excluded.
