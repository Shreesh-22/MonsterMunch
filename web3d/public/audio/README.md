# Monster Munch City — Curated Audio Pack

This is a **lean starter selection** from the supplied 48-asset audio archive. It contains **34 OGG game-ready files**, with music, important UI cues, Munch movement/reactions, KNN instructional cues, and subtle environmental layers.

## What was removed and why
- WAV duplicates: large production masters, unnecessary for direct Vite/Three.js integration. The original archive retains them.
- Reference MP3, production scripts, analysis metrics, and previews: not needed at runtime. The previews in the original pack contain sounds that were removed from this edition.
- Dedicated tutorial and KNN background music: too many scene changes for short educational interactions. Keep the main gameplay track quiet under the KNN cues instead.
- City-atmosphere ambience: redundant with wind, water and leaves.
- Extra menu/toggle/error/countdown-complete cues: reduce UI noise and implementation overhead.
- Optional creature reactions (thinking, rejecting, surprised): minimize overlapping cartoon effects.
- Extra KNN prediction/explanation stingers: avoid stacking sounds with correctness jingles and stage cues.

## Suggested behavior
- Menu: `music_02_main_menu_loop`
- Exploring / tutorial / KNN: `music_01_main_gameplay_loop` (duck under instruction); optionally use `music_03_training_lab_loop` for a sustained training screen.
- Results: `music_05_results_loop`.
- Only play footsteps on actual footfall/movement events; avoid all sounds running continuously.
- Keep `ambience_01_soft_wind_loop` very quiet; fade water by proximity and leaves by nearby tree areas.
- Use KNN cues at actual LOOK/REMEMBER/COMPARE/VOTE/DECIDE visual events.

## Limitations
This is a **selection and repackaging**, not a new mastering pass. It is based on asset names, durations, provided QA reports and integration needs; no subjective listening approval or target-browser testing has been completed. The original creator's report says the short original main theme was not available when the music was synthesized; verify the new gameplay track matches the theme you liked before replacing it.

All source audio is from the user-provided ZIP. Keep the original ZIP as your full archive.
