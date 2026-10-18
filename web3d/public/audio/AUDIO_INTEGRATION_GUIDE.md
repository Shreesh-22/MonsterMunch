# Codex Integration Notes — Curated Edition

1. Place `music/game_ready`, `ui/game_ready`, `munch/game_ready`, `knn/game_ready`, and `ambience/game_ready` under `public/audio/` or remap the relative paths in `AUDIO_MANIFEST.json`.
2. Use a central WebAudio AudioContext with master, music, ambience, and SFX buses; unlock playback only after a user gesture. Add mute and separate volume sliders.
3. One music loop at a time; crossfade between menu, gameplay, optional lab, and results. During brief KNN sequences, duck gameplay music instead of starting a separate song.
4. Wind is a subtle bed. Water fades with actual player-to-water distance. Leaves fade with actual player-to-tree-cluster proximity; never play one loop per tree.
5. Footsteps use walk/run variations and trigger at actual animation footfalls or movement distance. Stop when stationary. Never run footsteps on an unrelated interval.
6. KNN stages LOOK, REMEMBER, COMPARE, VOTE, DECIDE trigger the corresponding knn_01–05 sounds on visual reveal. knn_06 on actual neighbor appearance, knn_07 on each vote, knn_08 on clue review. Debounce to avoid excessive overlap.
7. Correct/incorrect jingles should not overlap other stingers. Timer tick is optional and should only occur at a genuinely useful countdown point; do not tick continuously.
8. Do not alter the KNN model, game timer, scoring, research data, or Supabase. Test browser autoplay, looping, pause/resume, mute, volume persistence, scene transitions, and repeated events.
9. Keep audio optional for accessibility: every game outcome must remain understandable without sound.
10. Listen to all included files and test them in the actual game before release.
