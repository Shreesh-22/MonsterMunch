# Owner self-test browser authorization recovery

October 21, 2026. Existing Supabase project: `rkuwptrqfxgatnhyrnih`.

## Confirmed root cause

The user's production diagnostic reports `local_only_no_browser_identity`, participation false, synchronization enabled, and eighteen local source sessions. This state means the normal game could not find an owner Auth credential in either its persistent store or the legacy tab store. It is distinct from a refresh-token rejection or an expired signed research capability. The diagnostic does not establish why that credential disappeared. The earlier implementation could migrate a login from a still-open former tab, but removing the separate sign-in launcher also removed the recovery entry point for browsers without that login. A closed tab's sessionStorage cannot be recovered by the website.

`currentSessionId = null` means no adventure was currently selected in the application's memory; it does not mean the eighteen saves were deleted. Source-session counts do not constitute authorization or consent. None of the eighteen historical sessions is adopted by this fix.

Read-only hosted inspection confirmed the existing designated Supabase Auth account is verified and active, and is the sole Auth account. Email authentication is enabled. The callback allowlist already includes `https://monster-munch-six.vercel.app/`. The configured default Site URL is localhost; the recovery request therefore explicitly supplies the allowed production-root redirect, rather than relying on that default. No Auth settings were changed.

## Additional browser-only delivery defect

The full isolated browser round exposed a second confirmed defect after successful enrollment: the upload transport stored native `Window.fetch` on a class and invoked it as `this.request(...)`. Chrome rejects that receiver with `TypeError: Failed to execute fetch on Window: Illegal invocation`, before any request reaches ingestion. The queue correctly retained batches but reported `network_or_receipt`, so Node tests alone did not expose this browser behavior. The transport now calls the function through a local variable, without a class receiver. Both a strict receiver regression test and the full real-browser/Edge-handler/PostgreSQL flow cover it. This defect would block an authorized browser too; it does not establish that the eighteen currently unenrolled saves were authorized in the past.

## Focused fix

The normal game menu now includes a collapsed **Owner self-test access** section when the browser has no usable authorized identity. It requests a passwordless email link through the existing Supabase Auth service, with `create_user: false`, and returns to the normal game root. It creates no accounts or research grants. No email is sent until the user enters their address and clicks the button. The email is not stored in research records or diagnostics.

The existing ingestion function's authenticated `/authorize` endpoint now supports a read-only `status` action. It verifies the same confirmed Auth identity and server-side UUID allowlist as issuance, without calling the grant-management RPC. Only an eligible owner is offered own-test participation. Verified non-owner identities remain local-only. Recovery after unusable/expired Auth is available through the same menu.

Returning email credentials are removed from the visible URL immediately and stored using the existing browser Auth mechanism. They are ordinary scoped user credentials, never service-role keys. Explicit participation remains separate from email verification. New adventures automatically obtain a fresh signed session capability before their first research event; enrollment is not retroactive. Existing authorized-session renewal, local-first recorder, retry queue, offline support, acknowledgments, idempotency and RLS are preserved. No research tables, grants, migrations, leaderboard behavior or gameplay mechanics changed.

## Exact owner steps

1. Open **https://monster-munch-six.vercel.app/** in the browser profile holding your saves. Reload after the new deployment. Do not clear storage.
2. Before starting a game, expand **Owner self-test access** beneath the normal name-entry controls.
3. Enter the same email address used for the existing invited research administrator Auth account. Click **Email sign-in link** once. This is the existing Supabase Auth identity; merely being logged into the Supabase Dashboard does not authenticate the game.
4. Open the latest email sign-in link **in this same browser profile**, not a private window or another browser. It returns to the normal game URL. Never copy its tokens into a ticket or chat.
5. Select **I consent to uploading my own test Training Lab and gameplay records**. If participation was already explicitly remembered in this authorized browser, verify it is selected.
6. Enter your name and choose **New Adventure** if an old save is offered. Do not choose Continue for an unenrolled historical adventure. Names remain excluded from research upload.
7. Complete Training Lab and gameplay. At results, stay online until the pending queue is empty and the acknowledged sequence advances. No upload/export button is necessary.
8. Run `window.__mmcResearchDiagnostics()` and share only its sanitized output. For the new session, expect `authorized_own_test`, participation true, a full current session ID, authorized true, recorded training/model/encounter/prediction counts, completed true, pending zero and a positive acknowledged sequence.

The eighteen historical saves remain local. Any proposed historical upload needs separate verification of original authorization and participation; this implementation deliberately does not infer either. Classroom collection remains disabled pending the approved consent/assent and eligibility process.

## Verification and production limits

**Results: 17 focused tests passed; 14 full-flow browser checks passed; TypeScript/production builds and Deno checks passed.** The browser flow verified actual rows in all five disposable-database views, four UI-recorded training responses, KNN neighbors, a completed result, and an acknowledged empty upload queue. The eighteen synthetic historical journals were unchanged and absent from the database.

Focused tests cover missing identity, expired refresh failure, passwordless recovery payload/root redirect without account creation, callback persistence without inferred consent, server allowlist denial, explicit participation/new issuance, renewal/revocation, privacy-safe diagnostics, and a no-write status probe. The real recorder, model, outbox, Edge handlers and disposable PostgreSQL are exercised through training, predictions/neighbors, completion, offline retry, duplicate prevention and all five restricted research views.

An isolated localhost browser test exercises the normal menu recovery request, a simulated verified email callback, explicit participation, fresh signed enrollment, actual UI Training Lab answers, an actual KNN encounter, timeout/results, automatic receipt acknowledgment and all five views in disposable PostgreSQL. It also checks eighteen historical journals remain unchanged and unuploaded. Only synthetic local data and fixture credentials are used; all external network requests are intercepted or blocked.

The connected production browser remains unavailable (`codex/sandbox-state-meta: missing field sandboxPolicy`). The Supabase MCP transport also fails OAuth refresh; existing CLI-authenticated Management API read-only inspection works. The agent has not received a real email link or played as the owner. Production email delivery, mailbox verification, and a completed round reaching the hosted database therefore still require the owner's steps above. Historical hosted ingestion is not substituted for this new production verification.

To inspect the resulting real session as an authorized researcher, open Supabase → SQL Editor and filter the five public views by the exact full session ID:

```sql
select * from public.student_sessions where session_id = '<new-full-session-id>';
select * from public.training_lab_results where session_id = '<new-full-session-id>' order by presentation_order;
select * from public.knn_models_summary where session_id = '<new-full-session-id>';
select * from public.gameplay_decisions where session_id = '<new-full-session-id>';
select * from public.final_game_results where session_id = '<new-full-session-id>';
```

These views remain unavailable to anonymous and ordinary authenticated API clients. The status check grants no research read access. No browser saves or hosted research records were deleted or modified for recovery.

Official passwordless flow reference: https://supabase.com/docs/guides/auth/auth-email-passwordless .
