# Test-data cleanup plan — approval required

**No hosted data or browser local storage has been deleted. Do not run a reset.**

This plan concerns session records only. It never proposes deleting tables, views, columns, indexes, roles, RLS policies, migrations or leaderboard records.

The final UUID/count inventory below is generated from [`research_cleanup_inventory.sql`](../../supabase/queries/research_cleanup_inventory.sql) after the current production checks complete. Counts are snapshots; refresh them immediately before an approved cleanup. The query returns no names or token hashes.

## Classification rules

- **Engineering verification:** explicitly marked `data_origin='automated-verification'`, tied to a documented controlled browser run. These can be proposed for deletion, but are not deleted without approval.
- **Historical / unclassified:** source marker is NULL. Age, zero rows or incomplete gameplay does not prove a record is disposable. The October 19 session was previously described as an old self-test, but its stored metadata alone cannot establish that classification. Retain it pending explicit confirmation of the full UUID and approval.
- **Production-origin records:** `data_origin='participant'` marks the normal production enrollment path; it does not independently verify consent or prove a real student produced the data. The team must reconcile this with its in-person research records.
- **Actual participant data:** established by the team's research records, not inferred from a name or technical source marker. Never silently include these in test cleanup.

## Protected backup instructions — before any later deletion

1. Obtain approval for the exact session UUIDs, row counts and scoped anti-reupload revocation described below. Recheck the linked project is `rkuwptrqfxgatnhyrnih`; stop if it differs.
2. Create a researcher-only folder outside Git, for example `~/Documents/Monster_Munch_City_Private_Backups/pre_cleanup_YYYYMMDD_HHMMSS/`, with directory mode 700 and files mode 600. Keep it off public/shared drives. Record the operator, UTC timestamp, approved UUID list and current inventory.
3. Using the existing secure Supabase CLI/database access, export schema, roles and complete data for `mmc_research`, `mmc_identity` and `mmc_ingestion`. Preserve every original column, including JSON and synchronization/receipt metadata. A beginner-facing summary CSV is **not** a full backup. Existing authenticated CLI dump flags were checked with the installed CLI's `db dump --help`; example read-only export commands are below. They are preparation instructions, not commands executed by this task.

```sh
umask 077
# Set mmc_backup_dir to the protected directory you created, outside this repository.
# First verify your existing CLI link points to rkuwptrqfxgatnhyrnih.
npx --yes supabase@2.121.0 db dump --linked --schema mmc_research,mmc_identity,mmc_ingestion --file "$mmc_backup_dir/schema.sql"
npx --yes supabase@2.121.0 db dump --linked --role-only --file "$mmc_backup_dir/roles.sql"
npx --yes supabase@2.121.0 db dump --linked --schema mmc_research,mmc_identity,mmc_ingestion --data-only --use-copy --file "$mmc_backup_dir/data.sql"
shasum -a 256 "$mmc_backup_dir/schema.sql" "$mmc_backup_dir/roles.sql" "$mmc_backup_dir/data.sql" > "$mmc_backup_dir/SHA256SUMS"
shasum -a 256 -c "$mmc_backup_dir/SHA256SUMS"
```

4. If authentication, linking, Docker/pg_dump dependencies or any export fails, stop. Do not put passwords or privileged keys into commands/logs and do not fall back to an unverified partial export.
5. Restore the backup into a **disposable local** database, verify every target UUID's per-table counts and complete row values/fingerprints against the hosted snapshot, and verify relationships/identity mappings. Record successful verification. Do not restore a whole dump over production.
6. Treat the backup as sensitive: it includes identity data, technical authorization hashes and possibly other participants. Store and retain it under the team's approved research handling rules.

## Prevent deleted test data from returning

Closing a tab or waiting for a signed token to expire is insufficient. A saved enrollment proof can renew a capability and a durable browser outbox can retry old records.

Before any deletion, separately approve revoking **only the listed test session UUIDs** using the existing private `mmc_ingestion.capability_budgets.revoked_at` mechanism. Preserve the revoked grant rows as deny records; do not delete them with the research data. The current enrollment function rejects any UUID with a revoked grant, including proof-based renewal. Verify current and renewed/replayed uploads are rejected for those UUIDs in a disposable test before proceeding. Check that legacy expired-budget cleanup cannot purge the deny records; if durability cannot be guaranteed, stop and resolve that specific gap before deletion. Do not change normal enrollment for new students.

No revocations are performed now. Browser local storage stays intact; blocked old-session retries must not interfere with new UUIDs. The plan does not authorize deleting the shared browser profile or unrelated saves.

## Later approved execution and rollback

Re-inventory under a transaction, check the approved counts and live FK dependency graph, and delete only matching child records, private identity mapping and parent research session in safe dependency order. Retain the scoped revoked-grant deny records and all unrelated rows. Stop and roll back on any count mismatch, unexpected dependency or error. Do not drop constraints, disable RLS or use CASCADE to evade verification.

Verify that approved UUIDs disappear from all five views, unrelated-session fingerprints remain unchanged, denied reuploads cannot recreate them and new normal sessions remain functional. No cleanup is required for views themselves: they reflect source tables automatically.

Rollback requires the protected, locally verified backup: restore only the approved rows in FK-safe order, with a separately reviewed authorization state. Never bulk-restore or reset the hosted database. No destructive SQL is included or executed in this readiness task.

## Approval status

Pending. The inventory and proposed UUIDs below do not constitute permission to delete or revoke anything.

## Exact hosted inventory

Snapshot: **2026-10-22T15:51:32.807829+00:00**. Five sessions exist: four explicit engineering sessions; one historical/unclassified session; zero sessions marked `participant`. No actual participant status is inferred.

### Proposed candidates — NOT approved or deleted

| Key | Engineering session UUID | Research + identity rows | Operational grants retained |
|---|---|---:|---:|
| A | `3f519371-c908-4d48-a806-dc5636d5f3ff` | 63 | 2 |
| B | `db8ee26f-0b8b-4355-b199-4cadc992b8c9` | 65 | 1 |
| C | `d93aef51-4f06-4c75-9ed4-228cfb94680f` | 63 | 2 |
| D | `e8790b75-c5e1-40bb-a6c6-c2c11fdea8ba` | 65 | 1 |

A/B are the previous verified rounds; C/D are this readiness task's fresh-browser rounds. All have `data_origin=automated-verification` and completed status.

| Source table | A | B | C | D | Total proposed source rows |
|---|---:|---:|---:|---:|---:|
| `mmc_research.research_sessions` | 1 | 1 | 1 | 1 | 4 |
| `mmc_research.training_plans` | 1 | 1 | 1 | 1 | 4 |
| `mmc_research.training_responses` | 4 | 6 | 4 | 6 | 20 |
| `mmc_research.knn_models` | 1 | 1 | 1 | 1 | 4 |
| `mmc_research.encounters` | 5 | 5 | 5 | 5 | 20 |
| `mmc_research.prediction_explanations` | 1 | 1 | 1 | 1 | 4 |
| `mmc_research.prediction_neighbors` | 3 | 3 | 3 | 3 | 12 |
| `mmc_research.activity_events` | 45 | 45 | 45 | 45 | 180 |
| `mmc_research.session_results` | 1 | 1 | 1 | 1 | 4 |
| `mmc_research.feedback_records` | 0 | 0 | 0 | 0 | 0 |
| `mmc_research.retraining_events` | 0 | 0 | 0 | 0 | 0 |
| `mmc_identity.session_identity` | 1 | 1 | 1 | 1 | 4 |

**Total proposed deletion scope: 256 research/identity rows across these four exact UUIDs.** Six associated operational grant rows are outside the deletion count and must be retained as scoped deny records if revocation is later approved. No operational rows are revoked now. No view data is separately deleted or copied. Removing these sources would naturally remove 4 session-view rows, 20 training-view rows, 4 model-view rows, 20 decision-view rows and 4 results-view rows.

### Retain — historical/unclassified

- `6ea5d949-665a-4afd-a0be-01cb1fbeb012`: **71 research/identity rows**, 1 operational grant row. Source is NULL; incomplete, started October 19 UTC. Counts: 1 session, 1 training plan, 10 responses, 1 model, 4 encounters and 54 activity events; no identity, predictions, neighbors, feedback, retraining or results. Retain until its classification and any removal are explicitly approved.

[Complete nonidentifying inventory](audit/MONDAY_SESSION_INVENTORY_20261022.json). The 26 nonempty per-session/table fingerprints covering the three pre-existing sessions matched the pre-task snapshot; none of their research/identity rows changed. The SQL inventory is a read-only snapshot, not a cleanup command.
