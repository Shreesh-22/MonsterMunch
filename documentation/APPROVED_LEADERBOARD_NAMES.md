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

The server-only `MMC_LEADERBOARD_DISPLAY_KEY` signs preparation links. The maintenance script `supabase/scripts/prepare-leaderboard-display.py --output /private/path/link.txt` reads that key from the operator environment and writes a new mode-0600 file outside Git; it prints no key or link. Only a trusted deployment operator needs that key. Students do not.

There is no automatic expiration or collection period. Rotate the server key to invalidate all old preparation links for future publications; issue replacements only for supervised computers. Rotation does not unpublish already approved names. Withdrawal/unpublication requires a separate targeted, approved change to the leaderboard snapshot; private research identity is never automatically deleted.

## Verification

Focused checks cover forged permissions, historical exclusion, exact UUID association, Unicode spelling, identical names, private access rejection, independent name retries, stable score keys, complete rankings, scrolling and cross-device refresh. See the accompanying verification evidence for hosted results and deployment status. Engineering verification identities are fictional and explicitly tagged, not participant records. No historical participant names are invented or backfilled.
