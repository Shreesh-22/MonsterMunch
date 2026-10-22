> Current defaults, October 21, 2026: new Training Labs last **20 seconds** and new gameplay rounds last **300 seconds (5:00)**. Saved rounds retain their original limits. Gameplay time continues through KNN explanations and decision animations; the existing in-progress-decision expiry gate remains. The material below includes historical implementation/test details and older limits. See [current diagnostic](research/RESEARCH_PIPELINE_DIAGNOSTIC_20261021.md).

# Gameplay length: 3 minutes (Oct 2026)

The timed challenge now lasts **180 seconds** (HUD starts at **3:00**). Before this it was 80 seconds (1:20).

- **Where it's set:** `CHALLENGE_SECONDS` in `web3d/src/items/Challenge.ts`. Also updated: the default round limit in `ItemSessionStore.ts`, and the initial HUD values in `GameHUD.ts` and `ArcadeScreens.ts`.
- **Clock behaviour:** the clock runs in real elapsed time, including Munch's prediction, all five title screens (LOOK → REMEMBER → COMPARE → VOTE → DECIDE, about 19.8 s each decision) and the required clue review. It pauses only for the pause menu, settings, a hidden tab and the practice tutorial. No time is added per decision.
- **Expiry:** the five-second ticking starts at 0:05 and the buzzer plays once at 0:00. The clock stops at 0, and no new encounters start. If a decision or clue review is under way, it finishes ("Last item") before Results.
- **Rounds already in progress:** a round saved under the old 80-second limit keeps that limit when resumed, so the rules never change mid-round.
- **Global leaderboard:** the client already caps the reported round duration at 125 s, which the shared rules and the database check require, so 3-minute rounds still validate. The rules, Edge Function and migrations are unchanged. The global leaderboard and research uploads stay off.
- **Tests:**
  - unit tests 134/134
  - browser suites: challenge 35/35, UX phase 3 72/72, audio 41/41
  - TypeScript and production build pass

Older phase documents describe the 80-second round as it was at the time.
