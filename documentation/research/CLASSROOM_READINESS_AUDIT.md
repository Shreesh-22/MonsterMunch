# Classroom readiness audit — local candidate only

Production remains the pre-task deployment. This candidate was not pushed or deployed. Research approval,
Supabase provider approval, remote inventory, central ingestion and researcher authentication remain pending.
All browser records used for this audit were synthetic (`Item Tester`), not student records.

## Verification

- `npm test --prefix web3d`: **27/27 passed** (14 existing KNN/item tests + 13 research/security/database tests).
- `npm run typecheck --prefix web3d`: passed.
- `npm run build --prefix web3d`: passed; two non-blocking Rollup annotation warnings from Zod dependency comments.
- Production-preview game/research suite: **80/80 passed**.
- Local export/anonymous-mode/readiness suite: **22/22 passed**.
- SQL: both local migrations executed in a fresh disposable PGlite PostgreSQL engine; no remote Supabase SQL ran.
- Full command output: `verification.log`. Structured reports/screenshots: `screenshots/gameplay/` and `screenshots/exports/`.

The tests use headless installed Google Chrome on the development machine, desktop and emulated 390×844
mobile/touch. Game travel and time are accelerated through existing diagnostic hooks. No physical classroom
device/touchscreen, GPU/FPS benchmark, screen-reader evaluation or accessibility-compliance certification is
claimed. The in-app browser connection failed with a runtime configuration error; the existing Playwright
approach was used instead. Do not extrapolate synthetic test speed to real classroom performance.

## Requested experience checklist

| # | Area | Evidence / finding |
|---|---|---|
| 1 | Game loads | Production preview loads; source assets and no application console errors checked |
| 2 | Setup | New adventure/tutorial works |
| 3 | Nickname | Existing nickname flow works; separate disabled-name build also tested |
| 4 | IDs | Random session UUID in normal anonymous mode; stable associations across resume |
| 5 | Training start | Existing tutorial enters Training Lab |
| 6 | Ten training items | Ten presentations/actual labels; catalog loads all 33 GLBs; 3D viewer and clue cards checked |
| 7 | Choices | Keyboard 1/2 and mouse choices work; double clicks do not duplicate responses |
| 8 | Response saving | Actual labels/features/order/time recorded; research has ten label events |
| 9 | Completion | Training Complete reports actual count and continues |
| 10 | KNN fit | Student labels, model vectors, K and encoder version preserved; wrong labels influence predictions |
| 11 | Main game | Existing Continue flow enters city |
| 12 | Encounters | Four valid walkable positions; 23 unseen test items |
| 13 | Inspection | Space triggers Thinking and inspection events |
| 14 | KNN predictions | Exact distance/vote unit tests; all 23 live source predictions exercised locally |
| 15 | Eat/Leave | Automatic decisions, no manual food choice |
| 16 | Reactions | All four outcomes and actual robotic hand attachment exercised |
| 17 | Explanations | Actual votes, labels, distances and outcomes checked |
| 18 | Neighbors | Three neighbors per prediction; all 69 preserved in JSON and normalized CSV |
| 19 | Results | Actual counts/accuracy and confused examples; no silent retraining |
| 20 | Research completeness | Session associations, unique event IDs, ten label events, 23 generated-prediction events, 23 action-completion events and completion/results events |
| 21 | JSON | Actual browser download, validation, numerical fidelity and identity opt-in |
| 22 | CSV | Actual ZIP download; twelve related CSV files plus manifest; no fabricated empty-category rows |
| 23 | Resume | Mid-training, gameplay and completed results resume with identical model/history |
| 24 | Refresh | Tested multiple reloads with stable source and research records |
| 25 | Browser restart | Real browser process close/reopen with persistent profile preserved synthetic research session; limits below |
| 26 | Keyboard | Training, Space, pause/resume, maps, movement after Next, Q/E camera zoom and export tab focus |
| 27 | Mouse | Existing classify/Next and export buttons work |
| 28 | Touch | Export tap and responsive layout pass in emulation; physical touch/complete touch-only movement unverified |
| 29 | Skip Training | No unexpected player skip control in production build |
| 30 | Developer controls | Absent in normal production build; a dev URL flag is never researcher authentication |
| 31 | Maps | Existing minimap and full map work, without map-code changes |
| 32 | Camera | Actual Q/E keys change/restore zoom; movement/collision rules unchanged |
| 33 | Models | All 33 item models load and share existing caches; Munch asset unchanged |
| 34 | Console / network | No application console errors; final candidate gameplay/export audits have zero off-origin requests |
| 35 | Existing functionality | Full ten-training/23-encounter/results sequence, all reactions and saves remain functional |

Browser persistence is origin/profile specific. Browser restarts normally retain localStorage; private browsing,
storage clearing, quota failure, forced termination or a new origin/device may not. The recorder retains failed
writes in memory and warns once, but cannot guarantee durability after that tab/process is lost. Exact concurrent
active-time accounting across multiple game tabs is not supported. Use one game tab per session.

## Verified findings addressed

1. Existing response seconds included pauses/background time. New records now measure foreground-active
   training time; old numbers are preserved with `legacy-wall` provenance.
2. Malformed old item data could fall back to an empty source store. It now raises an error and preserves the
   source instead of allowing a replacement write. Research journal failures similarly preserve original bytes.
3. The old item store truncated encounter history above 500 entries. This pruning was removed; a 501-record
   regression test confirms history remains. Different adventures remain separate.
4. Existing Google Fonts CSS made off-origin requests. The same eight font subsets are now self-hosted with
   licenses/source hashes. The network audit passes. This local fix has not changed production.
5. Encounter prompt dismissal now explicitly restores the game canvas focus if a prompt button held focus.
   A regression check confirms W movement and Q/E zoom immediately after clicking Next.
6. Nickname wording now avoids asking for a student's real name, and the 3D preview's accessible instruction
   mentions its existing left/right-arrow rotation controls.

## Accessibility review and limits

The export tool has explicit labels, native select/checkbox controls, named buttons, a live status/error region,
visible keyboard focus, responsive layout and buttons at least 48 px tall (44 px test threshold). The existing
game's keyboard routes, named inspection controls, pause/maps and response buttons remain available. Export
contrast uses dark text on a light surface and white text on dark green; this is a limited visual review,
not a formal contrast/compliance audit across every game state.

Remaining: the 3D city communicates substantial visual information and has no full nonvisual equivalent;
physical touch-only movement and hardware performance are not established; not all game controls/touch targets
or all text-size/motion combinations have been audited. The existing reduce-motion preference reduces UI/item
motion but does not eliminate Munch clips/city effects. No game countdown is active; its timer stays hidden
rather than showing fabricated time. Real screen-reader users, keyboard-only classroom use, low-end school
laptops/Chromebooks and physical tablets need representative evaluation before classroom rollout.

## Readiness decision

Suitable as a **locally tested research foundation with synthetic data**. Not a claim of research approval,
remote Supabase readiness, secure researcher authentication, institutional provider approval, comprehensive
accessibility compliance or real-device classroom acceptance. Resolve the approval checklist and MCP inspection,
then separately authorize any migration, identity ingestion, server implementation or deployment.
