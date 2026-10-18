# Monster Munch City audio integration

Updated locally 2026-10-17: silent locomotion and the supplied final-five-second countdown.
No commit, push, deployment, Supabase operation, collection activation or student-data upload was performed.

## Preservation and scope

Before editing, git status and relevant source were inspected. Existing unfinished Phase 3 changes are
preserved. A copy of every affected source/test/audio file, including untracked files, and this document is at:

`/Users/shreesh22/Documents/Monster_Munch_City_audio_backups/before_countdown_20261017/`

The earlier complete project backup remains at
`/Users/shreesh22/Documents/Monster_Munch_City_audio_backups/before_audio_20261017_204803`.
No movement, animation, KNN, training, tutorial, clue-review, Results layout, scoring, research, leaderboard,
Supabase, timer duration or warning-threshold code was changed. ChallengeController gained audio-only
notifications; ChallengeClock itself remains unchanged. Generated dist is a local build, not a deployment.

## Silent movement

The six `munch_01_walk_step_a` through `munch_06_run_step_c` OGG files were removed from the active
`public/audio/munch/game_ready` directory and catalog/manifest. FootstepClock, displacement cadence,
walk/run sound arrays and movement-triggered playback were removed completely. They cannot be preloaded
or selected through the typed audio catalog. Source recordings remain in the original downloaded ZIP and
backups. Happy, confused and eating reactions remain. Walk/Run animations, speeds, controls and collisions
are unchanged; turning, collisions and replay do not introduce replacement movement noises.

The four original pack documents under public/audio are retained as historical source provenance. Their
original 34-file inventory and footstep recommendations are superseded by this document and the active
AUDIO_MANIFEST.json, which now has 30 playable assets (28 retained OGGs and two WAVs).

## Actual recording and derived assets

Original supplied file: `/Users/shreesh22/Downloads/timer-fixed.mp3`.
An unchanged copy is preserved at `public/audio/ui/game_ready/timer-fixed.mp3`. Its SHA-256 is recorded in
AUDIO_MANIFEST.json. macOS afconvert decoded the MP3 to stereo 44,100 Hz signed 16-bit PCM:

- 326,063 valid decoded frames: **7.393718821 seconds**. MP3 packet/container duration is approximately
  7.444898 seconds including encoder priming/remainder; it is not the playable PCM duration.
- First signal above 32/32768 (approximately -60.2 dBFS): sample 3,889, **0.088185941 seconds**.
- After the ticking decay and silent gap, the buzzer crosses that same threshold at sample 240,147,
  **5.445510204 seconds**. This is an explicit, reproducible amplitude-based onset definition, not a claim
  that MP3 pre-echo below the threshold is mathematically silent or a subjective listening judgment.
- Last above-threshold sample: 313,249, approximately 7.10315 seconds. Approximately **0.29054 seconds**
  of below-threshold tail remain at the end. The buzzer begins well before the recording ends.

Playing the original at five seconds remaining would therefore buzz about 445.5 ms late. It is preserved
for provenance and is not the runtime asset. Derived PCM WAVs avoid fresh lossy encoding and decoder padding:

| Active asset | Preparation | Runtime use |
| --- | --- | --- |
| ui/game_ready/final_ticks.wav | Source samples 3,889 through the decay at 5.06 s, linearly resampled into exactly 220,500 frames / 5 s | Seek to `5 - remaining` seconds |
| ui/game_ready/final_buzzer.wav | Source sample 240,147 through the original tail | Audible onset is sample zero; play at authoritative expiration |

The tick segment removes initial silence and the silent pre-buzzer gap. Fitting its approximately 4.9718 s
into five seconds changes speed/pitch by approximately 0.56%; there is no unrelated or synthesized audio.
The buzzer retains its natural approximately 1.9482-second tail. Its trimmed start amplitude is below
-60 dBFS, minimizing a discontinuity; the original decay is retained at the end.

## Authoritative clock and synchronization

The current timer is **ChallengeClock.remaining**, an exact floating-point active-play countdown. Its
80-second duration and warning thresholds (30 s soft / 10 s urgent) are unchanged. It advances only through
game frame deltas, clamped by existing game/clock rules. It does **not** expose a performance.now wall-clock
deadline. Paused, hidden, tutorial and non-game screens stop active time; decisions count as play.

ChallengeController publishes best-effort audio snapshots after each real clock update and on pause/visibility
changes. At the real onExpired callback it publishes zero **before** end('time') can defer Results for an
in-flight prediction. Audio never expires the game, saves a record, stops an action or advances a screen.

AudioManager:

1. Preloads both short WAV buffers following the existing trusted-gesture audio unlock.
2. Remains silent above five seconds, including the existing urgent/red interval.
3. On the first authoritative snapshot at or below 5.00 s, starts ticks using
   `AudioBufferSourceNode.start(context.currentTime, 5 - remaining)`. A late-starting round seeks directly
   to its remaining position; it never replays a full missed five seconds.
4. Retains the source through ordinary snapshots/clue rerenders. If audio time diverges from game time
   by more than 75 ms (for example a clamped delayed frame), cancels it and seeks to the actual remaining time.
5. At the authoritative zero event, stops ticks and starts the already decoded, onset-trimmed buzzer at
   `context.currentTime`, exactly once per controller audio scope. No DOM integer, CSS timer, setInterval or
   setTimeout decides when this happens. The former round-end music_10_time_up trigger is removed.

**Precision limit:** this is synchronization to the actual frame-driven expiry event, not a claim of zero
physical speaker latency or subframe game time. WebAudio starts in the current render quantum; typically
128 samples (about 2.9 ms at 44.1 kHz), plus device/output latency. Five-second threshold detection is bounded
by the game update interval; offset seeking compensates a crossing between frames. Because the existing
clock clamps delayed frames, scheduling a future wall-clock buzzer would be wrong: it could sound before
actual game expiration. After a main-thread stall, ticks may have advanced ahead until the next snapshot;
they are then corrected. The buzzer never uses that speculative deadline. Guaranteed continuous subframe
wall-clock alignment would require changing the gameplay clock, explicitly outside this task's scope.

## Mixing, Results and lifecycle

The countdown uses the shared SFX and master settings. Music smoothly ducks to 50% of its current mix and
ambience to 50%; character reaction cues and correctness jingles are suppressed while it is foregrounded.
KNN/educational hooks remain unchanged. No audio changes prediction timing or mandatory clue behavior.

The buzzer has a dedicated countdown lane. Pausing or entering Results does not destroy that lane. Results
music uses the existing 650 ms crossfade and remains ducked while the buzzer finishes; its ended callback
restores normal mixing smoothly. The existing lower non-gameplay music trim still applies. Results are
never delayed to accommodate audio. Early all-items completion cancels ticks without a false time-up sound.

Pause stops ticking immediately; resume seeks to remaining game time. Hidden tabs stop the countdown voice
and suspend/mute the context; a missed expired buzzer is not replayed on return. Muting changes only audio.
Muted expiration is marked consumed and will not buzz late when unmuted. Play Again, main menu, a different
round scope and a nonexpired controller disposal cancel old sources and restore mixing. Expired controller
disposal preserves the buzzer tail across Results. Retired scope guards reject stale old-round notifications.
Missing/undecodable assets fail silently and appear in diagnostics; a late decode never schedules an expired
buzzer. Gesture unlock is still required by browser autoplay policy.

## Existing audio architecture

One gesture-unlocked AudioContext is shared with spatial car horns. Master/music/ambience/SFX buses retain
existing Settings → Audio controls and saved preferences. Music maps menu/training/city/results to the four
supplied loops. KNN stage, neighbor, vote, clue and UI notifications retain their existing guarded scopes.
EnvironmentAudio caches real city water triangles and tree positions and samples proximity at 5 Hz with
smooth attenuation. No per-frame scene traversal or new environmental noise is introduced.

Original source license/reference documents remain preserved; no additional rights claims are made.

## Files changed in this task

- web3d/src/audio/AudioManager.ts: countdown playback, drift correction, scope/lifecycle guard and mix.
- web3d/src/audio/AudioIntegration.ts: remove movement sounds; observe timer events and screen cancellation.
- web3d/src/audio/EnvironmentAudio.ts: remove FootstepClock only.
- web3d/src/audio/events.ts: typed timer snapshot/cancel notifications.
- web3d/src/audio/assets.ts: remove six registrations; add two WAV registrations.
- web3d/src/items/ChallengeController.ts: isolated timer/expiry/disposal notifications only.
- web3d/public/audio/AUDIO_MANIFEST.json and assets described above.
- web3d/tests/audio.test.mjs and audio-browser.mjs: updated intentionally removed-feature assertions and
  focused countdown checks; unrelated assertions retained.
- This document and generated local build/test reports.

## Verification

- `npm test`: **100/100 passed**, including database/research exports, clock/scoring and focused audio cases.
- Production build (including TypeScript): passed. Two existing Zod PURE-comment annotation warnings remain nonblocking.
- Audio browser suite: **33/33 passed**; all 30 active assets decoded; exact fractional threshold, once-only buzzer,
  Results preserving its tail, Play Again, mute/preferences, KNN/replay and silent walking/running checked.
- Audio browser assertions completed and Chrome closed; its Node runner retained an idle handle and was
  terminated during cleanup after the 33/33 report was written. No application assertion failed.
- Existing challenge browser suite: **35/35 passed**, with unchanged assertions and external networking blocked.
- Source comparison against the fresh backup: only the six listed source files differ; movement, animations,
  clock calculations and protected Phase 3/research/game code remain byte-identical.
- Full git diff --check reports the pre-existing Application.ts trailing blank line, identical in the backup.

Browser automation uses real Chrome decoding and audio graphs;
it does not establish subjective speaker/headphone sound quality. The in-app browser connection fails with
`missing field sandboxPolicy`, so the project's existing standalone Playwright path is used. External network
requests are blocked in browser checks to prevent hosted leaderboard/research traffic.

Run normal checks from web3d: `npm test`, `npm run typecheck`, and `npm run build`.
For the instrumented audio browser suite, use the explicit debug-build commands in the stability section below.
No remote work is required. Physical-device listening, Safari/Firefox and output-latency calibration remain
manual follow-up checks.

## AUDIO STABILITY AND MIXING IMPROVEMENTS

Revision: 2026-10-17. This section supersedes earlier mixing/caching/test details above. The current
countdown assets, onset measurements and authoritative timer behavior remain unchanged.

### Confirmed causes and fixes

The pre-change source and working status are preserved at
`/Users/shreesh22/Documents/Monster_Munch_City_audio_backups/before_stability_20261017/`.
All affected existing files, including untracked source/tests, were backed up before edits. Protected
Phase 3 source was compared byte-for-byte afterward. These are confirmed implementation issues; they
are not a claim that every perceived speaker glitch had the same cause.

1. **Repeated gain automation:** every unchanged timer snapshot called applyMix, canceled all four bus
   ramps and rewrote the spatial output. A deterministic 600-snapshot workload made 2,400 gain ramps and
   600 spatial volume calls without a target change. Mixer ramps now remember their target and leave
   matching automation alone; stable clock snapshots bypass mixing work. Spatial output changes are
   also idempotent. The non-cancelAndHold fallback interpolates the existing envelope before replacing it.
2. **Compounded quietness:** the old 50% foreground duck multiplied a 35% pause/non-game trim, yielding
   17.5% music. One centralized target now combines requests using the strongest reduction (minimum),
   never multiplication. KNN and paused/non-game presentation request 75%, feedback 80%, final countdown
   or buzzer 50%. A remaining request continues to own the target when another ends. Ordinary changes
   ramp over 200–300 ms; explicit mute/unmute uses 80 ms and visibility mute uses 80 ms.
3. **Repeated long-track decoding:** the two-track eviction policy reloaded all four phases on every
   cycle. The four fixed music buffers are now lazily decoded once and retained until disposal. Pending
   requests share promises; stale transitions cannot create voices. The existing 650 ms crossfade remains,
   and fading music voices are cleaned up so normal playback has one track and transitions at most two.
4. **Lost educational detail cues:** a group-wide latest-request serial invalidated earlier same-frame
   votes, even though their event keys differed. Detail events now retain distinct keys and share a
   cancellation epoch. Three legitimate catch-up cues can play, separated by 55 ms only when their
   requests otherwise share audio time. Normal animation-spaced events keep their timing. Stage and
   per-event scope guards remain in place; no animation, classifier, score or research callback changed.
5. **Rapid reaction/UI replacement:** general 85 ms dedupe alone did not protect a character sample
   requested with different event keys. Character samples now have a 450 ms cooldown; regular UI samples
   80 ms; overlay-open cues 180 ms. KNN detail events have no per-sample cooldown. Pending priorities,
   category voice budgets and bounded retiring tails replace the universal eight-effect eviction rule.
6. **Competing resume paths and cleanup:** Game's existing horn gesture helper independently resumed the
   spatial context. It now delegates to the central manager, which shares one pending resume promise.
   Visibility state changes are idempotent. Ended/released voices are removed exactly once, so stale
   callbacks cannot decrement feedback ducking twice. The legacy volume helper now uses central SFX settings.
7. **Small avoidable allocations:** reaction mappings are static; proximity sampling reuses its closest
   point vector. Existing scene geometry caching and 5 Hz environmental sampling remain intact.

No duplicate AudioContexts or duplicate stage-render hooks were found: those existing designs were kept.
No audio assets were removed, replaced or re-encoded in this revision. Footsteps remain absent.

### Mixer, concurrency and priorities

Routing is MASTER → MUSIC / AMBIENCE / SFX; SFX feeds separate UI, KNN, CHARACTER and COUNTDOWN gains.
Spatial horns also enter SFX. Existing master/music/ambience/effects preferences remain authoritative.
`setCategoryGain` allows independent category trims without another settings interface.

| Category | Playback budget and behavior |
| --- | --- |
| Music | One normally; at most two during a controlled 650 ms crossfade |
| Wind / water / leaves | One phase-continuous loop per key; three total |
| UI / prediction feedback | One foreground cue plus at most one retiring tail; higher priorities protect confirmations/feedback |
| KNN stages / clue | One foreground cue plus one retiring tail; priority 100 |
| KNN neighbors / votes | Up to three intentional detail cues; priority 70, distinct scoped keys |
| Character reactions | One foreground reaction plus one retiring tail; 450 ms per-sample cooldown |
| Countdown / buzzer | One dedicated source for the current round; priority 110, independent of UI budgets |

Replacement tails normally fade over 60 ms. Critical preemption retains the existing 25 ms fade; a retiring
voice is not repeatedly rescheduled. Decorative/UI playback cannot evict the countdown or educational lane.
Low-priority character/feedback cues remain suppressed during the final countdown, as before; ambience and
spatial decorative audio are reduced while the countdown is foregrounded. Missing countdown assets no
longer duck music when there is no countdown source available.

Ambience retains its existing source while proximity changes: no stop/start at thresholds. Four-hundred-ms
ramps smooth real changes; target jitter of 0.002 or less is ignored, while exact zero is honored. Loop
phases survive mute/pause. Explicit pause silences ambience according to existing game semantics.

### Countdown and Results

No changes to ChallengeClock, ChallengeController, expiration rules, warning thresholds, duration, results
layout or clue behavior were required. Exact float snapshots still position the five-second ticking buffer;
the trimmed buzzer still starts at the authoritative expiry event. Repeated snapshots no longer restart
mix automation. Pause/resume, hidden/muted expiration, stale-round cancellation and Play Again guards stay
covered by tests. The dedicated buzzer lane survives Results and restores the remaining mix target on end.
The render-quantum/device-latency and clamped-frame limitations documented above still apply.

### Diagnostics

In a Vite development session, inspect `window.__mmcAudio.diagnostics` in the console. It includes active
music/ambience/effects, groups/priorities/retiring tails, bus current and target gains, active duck requests,
strongest duck factor, suppression counters, peak source count, estimated decoded PCM bytes, asset failures,
AudioContext state and the spatial manager's context count. It contains no player identity and emits no
per-frame logs or normal-player debug UI.

A normal production build does not expose this audio diagnostic handle, even with `?audioDebug`.
For a deliberately instrumented **local** production test, build with `VITE_AUDIO_DEBUG=true` and use
`/?audioDebug`. Both the compile-time opt-in and query are required. The final ordinary build was rebuilt
without that flag and smoke-tested. Existing unrelated development handles were not modified.

### Measurements and tests

`web3d/tests/audio-performance.mjs` runs the same deterministic workload against the preserved baseline
source or current manager. It records actual requests and automation calls using a fake context, not
speaker underruns or whole-game FPS. JSON results are under `documentation/screenshots/audio/`.

| Workload | Before | After |
| --- | ---: | ---: |
| New gain ramps for 600 unchanged timer snapshots | 2,400 | 0 |
| Spatial volume calls for those snapshots | 600 | 0 |
| Combined pause + educational + countdown music ratio | 17.5% | 50% |
| Music fetch/decode requests for three four-phase cycles | 12 | 4 |
| Three distinct same-frame vote events actually started | 1 | 3 |
| Shared-context resumes in that workload | 1 | 1 |
| Remaining manager voices after disposal | 0 | 0 |

The tiny snapshot-loop CPU timings are included in the raw JSON but are too short/noisy to establish a
whole-game frame-rate improvement. Source-count differences during the vote workload reflect preservation
of three intended votes instead of one, rather than leaked voices.

Real Chrome WebAudio checks decode all 30 assets and test actual master signal/mute/unmute, real training,
all five KNN stages, all three neighbor/vote events, replay, countdown/buzzer/Results, silent locomotion,
preferences, and repeated phase changes. After all assets were warm, three complete phase cycles caused
**no additional loads or decoded-byte growth**. The observed manager peak was **7 voices**, settling to
**4** (one music plus three ambience loops); only **one AudioContext** was created. Spatial oscillator
voices are reported separately and are not included in the manager voice total.

The retained decoded library measured **222,709,428 bytes (about 212.4 MiB)**, including the four long
stereo music buffers. This is an explicit bounded-memory tradeoff for avoiding decode churn. It is not a
whole-browser heap measurement or a claim of low-memory mobile suitability. Music remains lazy until its
first phase; short cues share the existing three-worker preload/cache. Failed loads are cached and shown
with an asset ID and error, while gameplay continues.

Final checks:

- `npm test`: **114/114 passed** (existing database/research/game tests plus audio regression tests).
- `npm run build`: TypeScript and ordinary production build passed. Existing third-party Zod PURE-comment
  warnings remain nonblocking.
- Instrumented local Chrome audio suite: **41/41 checks passed**, with clean runner exit. The watchdog's
  pending evaluation and browser context are explicitly cleaned up rather than leaving a test process alive.
- Ordinary production smoke: **2/2 passed** (diagnostics hidden even with query; repeated gestures use one context).
- Existing challenge browser suite: **35/35 passed** on the ordinary production build; assertions unchanged.
- External browser HTTP is blocked in all checks; no hosted leaderboard/research writes occur.
- Source audit: only AudioManager.ts, AudioIntegration.ts, EnvironmentAudio.ts, SpatialAudioManager.ts,
  main.ts (diagnostic gate only), and world/effects/CarAlarm.ts (audio helper routing only) differ from the
  fresh backup. Protected gameplay, timer, KNN, research and unfinished Phase 3 source are byte-identical.

Files changed additionally: audio.test.mjs, audio-browser.mjs, new audio-performance.mjs and
new audio-production-smoke.mjs; this document; generated local build/test artifacts. No dependency or
package changes, commit, push, deployment, reset, clean, Supabase operation or collection activation.

The in-app browser connector still fails with `missing field sandboxPolicy`; the existing standalone
Playwright/Chrome path was used. Automated signal/graph tests do not replace listening on actual speakers,
headphones, Safari/Firefox or mobile devices. Initial music decode cost, long-session whole-browser memory,
physical output latency and audible quality under arbitrary CPU stalls remain target-device checks.

To reproduce the instrumented local browser suite, from web3d:

```sh
npm test
VITE_AUDIO_DEBUG=true npm run build
npm run preview -- --host 127.0.0.1 --port 4173
# In another terminal:
npm run test:audio-browser
# Restore the normal build, then check that debug access is absent:
npm run build
node tests/audio-production-smoke.mjs
node tests/audio-performance.mjs
```

The existing development server was left untouched; the temporary preview process used for verification
is stopped after checks. Nothing was deployed.
