# Automatic student identity and session tracking

Current workflow: **ENTER NAME → PLAY → AUTOMATICALLY SAVE TO SUPABASE**.

The research team handles eligibility and participation/consent in person. No student login, email, collection-period setup, access code, participation checkbox or upload button is part of the game. The normal production URL works in a fresh browser.

- Play always creates a new random UUID, even if names match earlier saves. Researcher recovery requires expanding the saved-adventure option and explicitly selecting the full UUID (even for one match); it resumes that UUID; name search is only a convenience, never authentication or a unique identifier.
- Accepted raw first/last name inputs are preserved separately from normalized display/search names. Their exact mapping is saved to the existing restricted `mmc_identity.session_identity`, keyed by session UUID.
- Training, actual KNN datasets/vectors, encounters, predictions/votes/neighbors, activity, observed player control attempts, completion/results and timestamps use the same UUID.
- Names are excluded from research payloads and all five simplified views. They travel through a separate write-only identity channel after the first acknowledged research batch. The global leaderboard retains generated pseudonyms.
- Local recording starts immediately. Automatic enrollment and synchronization run in the background. Network errors retain the enrollment proof, UUID, research outbox and exact identity source for retries and refresh recovery. Completion schedules delivery immediately, including if a prior request is in flight.
- Only new adventures create automatic-enrollment entries. Existing historical journals are not scanned or silently enrolled. Earlier already-authorized sessions retain their original authorization rules.

## Hosted security

The existing ingestion Edge Function has a narrowly scoped, rate-limited `/enroll` endpoint. A fresh browser creates a random, per-session recovery proof automatically. The server returns a signed write capability for that UUID only. This requires no user account or manual action and grants no research reads, privileged SQL role or service-role credential. Renewals and lost-response retries require the same per-session proof. Another browser cannot adopt an existing UUID by guessing a name/session ID.

Enrollment validates UUIDs, body size/fields, origin, proof and a keyed hourly network budget. Ingestion retains strict schema validation, bounded payloads, scoped authorization, existing per-capability rate limits, sequence checks and idempotent receipts. Identity writes validate the same session and capability, preserve exact values, acknowledge without returning names, and reject conflicting overwrites. Anonymous/authenticated roles still cannot read private research or identity tables or execute privileged SQL RPCs. Existing RLS policies remain intact and forced RLS stays enabled.

The game URL intentionally permits new write-only enrollment without identifying a researcher computer. It therefore cannot independently distinguish a supervised participant from another website visitor, authenticate a real-world name, or verify face-to-face consent. The research team controls supervised use and the external participation process. No software-generated consent assertion or institutional approval reference is fabricated.

The earlier, unused collection-period draft was superseded. Its unused functions/metadata were removed by a follow-up migration; no period registrations or research records were deleted. The original migration file remains as accurate history, followed by `202610220002_automatic_session_enrollment.sql`. There is no active collection-period system.

## Find names and records

Authorized researchers can open the existing Supabase project's SQL Editor:

```sql
select i.session_id, i.first_name, i.last_name, i.recorded_at, s.data_origin
from mmc_identity.session_identity i
join mmc_research.research_sessions s on s.id = i.session_id
order by i.recorded_at desc;
```

Use the full UUID to filter `public.student_sessions`, `training_lab_results`, `knn_models_summary`, `gameplay_decisions`, and `final_game_results`. These remain restricted security-invoker views, despite their public-schema location. No public identity-lookup endpoint exists. SQL access to the mapping requires separately authorized identity privileges (the existing identity-reader role), not just ordinary research-reader permissions. Joining identity and research additionally requires research read permission.

`final_game_results.research_score` retains schema-v1 correct-count semantics. The appended `game_score` shows the actual arcade points captured at completion, separately; historical unrecorded values remain NULL. Independent student predictions and feedback/retraining cannot be invented: the current game records actual inspection, clue/replay/continue actions and KNN decisions; unsupported optional responses remain uncollected.

Local browser saves/exports contain sensitive names. RLS protects hosted data, not the contents of a browser profile controlled by someone at that computer. The team manages access to its supplied computers and local exports.

## Verification and engineering records

Focused checks cover fresh enrollment, no Auth calls, separate/repeated names, exact Unicode/whitespace, selected-UUID resume, offline retries, idempotency, conflicting identity rejection, historical exclusion, private reads, complete research payloads, timers and leaderboard validation. Full isolated-browser checks use actual game producers and migrated disposable PostgreSQL.

The separately authorized hosted verification uses a new browser profile, normal game URL, real Training Lab answers, actual KNN decisions and natural five-minute game clocks. Its names are clearly marked `Verification Monday One` / `Verification Monday Two`, and `research_sessions.data_origin='automated-verification'` distinguishes engineering checks from student observations. The test marker grants no extra permissions. Engineering test leaderboard submissions are suppressed to preserve public rankings. Existing hosted records are not deleted or rewritten.

For participant-only analysis, filter views by IDs from `mmc_research.research_sessions where data_origin='participant'`. Historical unknown source remains NULL; do not assume historical unknown/self-test data belongs in participant analysis. Both complete hosted rounds passed; exact session IDs, table counts, comparisons and limitations are in [the production verification report](AUTOMATIC_COLLECTION_PRODUCTION_VERIFICATION.md).

For the private names/results query, shared-computer recovery instructions and final Monday checks, see [Monday research readiness](MONDAY_RESEARCH_READINESS.md).
