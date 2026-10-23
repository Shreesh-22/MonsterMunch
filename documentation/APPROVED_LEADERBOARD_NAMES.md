# Approved public leaderboard names

The team explicitly confirmed that public first-and-last-name display is permitted for participants checked in person before playing. That permission does not cover historical sessions. The website remains public: approved display names and scores are visible to anyone opening its leaderboard.

## One-time preparation on supervised computers

Open the private preparation link provided outside this repository once in each supervised game browser **before starting a new adventure**. There is no setup screen, login, checkbox, or collection-period control. The link removes its fragment immediately and stores only a write-only display permission. Afterwards use the normal game URL: enter name → play → finish.

Researchers must check participation and public-display permission in person before each student uses a prepared browser. Use an unprepared browser when full-name display is not permitted. Normal public/unprepared browsers retain generated aliases. Private research collection is unchanged.

This permission cannot read private records, modify identity mappings, choose a different student’s name, or authorize historical sessions. Keep the preparation file private. It is a bearer permission: someone with a copied link could prepare another browser. It is not embedded in the public build or committed to Git.

## Storage and UUID matching

- `mmc_identity.session_identity` remains the exact private identity source, unchanged.
- `mmc_leaderboard.entries` keeps scores, ranking fields, and its private verified session UUID/round association. Four nullable fields hold an approved public snapshot and its permission audit: `public_display_name`, `display_permission_id`, `display_permission_not_before`, `display_published_at`.
- The Edge Function validates the signed display permission and the existing session capability. The service-only `mmc_leaderboard_publish_name` RPC copies the exact first name + one separator space + exact last name for that UUID. No names are accepted from a leaderboard submission body.
- Earliest server enrollment must be after both permission issuance and browser preparation. Renewal cannot make a historical session eligible. No old entry is automatically backfilled.
- The public pagination RPC reads only the leaderboard snapshot, falling back to its existing alias. It never joins private identity storage and returns no session UUID, permission, capability, or identity metadata.

Scores remain idempotent by submission key and verified UUID/round. A delayed identity upload does not block a score: name publication retries independently using the same submission. Pending publication survives reload and is retained beyond the ordinary submitted-history window. Names with spaces, hyphens and Unicode retain their spelling. Matching names never merge sessions. Missing identity mappings retain aliases while retrying.

## Access and maintenance

All existing RLS, private-table grants, research reports, collection logic and leaderboard ranking rules are preserved. The deprecated top RPC retains its legacy pseudonym response; the current game uses complete paginated rankings with approved names. Existing open tabs running an older bundle should be reloaded after deployment.

The server-only `MMC_LEADERBOARD_DISPLAY_KEY` signs preparation links. The maintenance script `supabase/scripts/prepare-leaderboard-display.py --output /private/path/link.txt` reads that key from the operator environment and writes a new mode-0600 file outside Git; it prints no key or link. Only a trusted deployment operator needs that key. Students do not. Keep the signing key in your deployment secret manager for future computer preparation; do not distribute the signing key with the preparation link.

There is no automatic expiration or collection period. Rotate the server key to invalidate all old preparation links for future publications; issue replacements only for supervised computers. Rotation does not unpublish already approved names. Withdrawal/unpublication requires a separate targeted, approved change to the leaderboard snapshot; private research identity is never automatically deleted.

## Verification

Focused checks cover forged permissions, historical exclusion, exact UUID association, Unicode spelling, identical names, private access rejection, independent name retries, stable score keys, complete rankings, scrolling and cross-device refresh. See the accompanying verification evidence for hosted results and deployment status. Engineering verification identities are fictional and explicitly tagged, not participant records. No historical participant names are invented or backfilled.

## Applied database change

Local migration `202610230003_approved_leaderboard_names.sql` was recorded by Supabase as version `20261023182024`, name `approved_leaderboard_names`. Its SHA-256 is `fd3f2e7a1607c3c0db2a236d19540a795cd518d221415706960feb09fafe8cbf`. A protected, read-back-verified pre-change backup is stored outside Git under `~/Documents/Monster_Munch_City_Private_Backups/approved-leaderboard-names-*`. All 12 pre-existing leaderboard rows remained unchanged and received NULL display snapshots.

The only database objects changed are the additive leaderboard columns/constraint, the new service-only publisher, and the existing public pagination function. Ranking order and response columns are unchanged; its version hash now includes public display names. Existing research schemas, records, functions, reports, grants and policies were preserved.

Supabase MCP OAuth failed during this task. Authenticated Supabase CLI/Management API access verified the existing project and deployed the targeted function/migration; the MCP connection configuration was not changed.

## Verified production outcome — October 23, 2026

Production is READY at https://monster-munch-six.vercel.app/. Two **new fictional engineering sessions** completed natural five-minute rounds through the real Training Lab and gameplay controls in independent fresh Chrome processes:

| Session UUID | Approved engineering display name | Game score | Correct / items |
| --- | --- | ---: | --- |
| `1f3cecfd-32c9-45c0-8b4b-6105493a8733` | Verification Alpha Display-Élan A | -50 | 0 / 1 |
| `b62127bb-a9c9-4d6c-a88d-045e95421de3` | Verification Beta Display-林 B | 100 | 1 / 1 |

Both names were copied from their exact private UUID mappings. Both sessions were prospectively enrolled after preparation. Both final result records, all five simplified research views, training responses (4 and 5), KNN models, encounters, predictions, three nearest neighbors each, and activity events were verified in the hosted project. Scores/names matched on both devices after reload and 15-second refresh. Identical score submissions returned the same entries as duplicates. There are 14 leaderboard rows: all original 12 plus these two engineering rounds; all original fields and their pseudonymized display remain unchanged. Nothing was deleted.

The 23 focused automated tests and TypeScript/production build passed. A 57/58-row local PostgreSQL/browser fixture verified complete incremental rankings, fixed headers, medals, scroll retention and cross-device refresh without adding 57 hosted records. A separate unprepared production browser verified the public snapshots, exact Unicode name tooltips, and desktop/mobile layouts; it had zero research sessions and no display permission installed.

Browser attempts to invoke the publisher directly were denied (401); private identity schema access was denied (406). Catalog checks confirm neither `anon` nor `authenticated` can execute the publisher or use the identity schema. Existing policies/grants/reports were compared before and after migration. Supabase advisor returned **0 errors, 5 warnings and 1 informational item**: four warnings for the deliberately public ranking SECURITY DEFINER functions, the existing Auth leaked-password warning, and the intentionally policy-free private capability table. None requests public identity access. Existing zod build annotation warnings remain; the build succeeds.

The production browser assertions all passed and evidence was saved. Its original multi-browser harness retained a Node process during cleanup after Chrome exited; that process was stopped, and explicit context cleanup was added. The final separate read-only production layout check exited successfully.

Full counts and check results: `documentation/research/audit/APPROVED_LEADERBOARD_NAMES_VERIFICATION_20261023.json`. Only these fictional engineering names were published by this verification. Existing research computers are **not automatically prepared** by this deployment: open the private preparation link once on each intended browser, then reload any older open game tabs.
