# Spatial car-horn audio

The original horn was a Web Audio pair of square-wave oscillators at 392 and 494 Hz, connected through one envelope directly to the destination. That routing made every honk global. The new implementation preserves those frequencies, the 0.35-second envelope, 0.9-second honk period and existing visual alarm logic.

`web3d/src/audio/SpatialAudioManager.ts` provides reusable world-position sources, a player-position listener, stereo panning, finite-range attenuation, SFX volume and resource cleanup. There are no new audio dependencies or additional environmental sounds. One shared AudioContext is created/resumed only after a pointer or accepted gameplay key gesture. Source gain/panner nodes are created lazily when needed. Graphics reconstruction disposes the old car sources while retaining the same context and master output.

Signal path: **oscillators → horn envelope → distance gain → stereo PannerNode → SFX/master gain → destination**. Oscillators/envelopes disconnect when finished; disposing a source stops and disconnects remaining voices. The panner has zero built-in rolloff because the finite-range curve owns attenuation. Equal-power panning keeps the graph lightweight.

Each alarm registers a source associated with its car Object3D's actual world position. Source position follows the vehicle, including its existing gentle shake. Listener position is the player's actual x/y/z, never the elevated camera. The camera's horizontal forward vector and world up provide the stereo orientation. The city uses Three.js world coordinates throughout; no Blender-to-world conversion is repeated in audio code.

## Attenuation and settings

The city spans roughly 200 world units and player walking speed is 4 units/second. A 30-unit range keeps the horns local to the Lake Park car park. Distance uses full world-space Euclidean separation.

For distance d ≤ 5, gain is 1. For d ≥ 30, gain is exactly 0. Between them, t=(d−5)/25 and gain=(1−t)³(1+3t). This has smooth endpoint slopes and fades quickly near the outer boundary.

| Distance | Distance gain |
| --- | ---: |
| 0–5 | 1.0000 |
| 8 | 0.9268 |
| 12 | 0.6868 |
| 20 | 0.1792 |
| 25 | 0.0272 |
| 29 | 0.000248 |
| 29.9 | 0.000000255 |
| 30+ | 0 |

Changed gain targets use 40ms linear ramps, including mute and exact zero. The distance gain applies to the entire source, so moving during one active honk changes its volume immediately without requiring another alarm or honk. Silent distant sources still maintain the alarm's normal envelope and schedule; approaching during a honk can reveal the current sound naturally.

The existing Settings controls apply `sound ? masterVolume × effects / 10000 : 0`. The final level combines the preserved base horn envelope (peak 0.12), distance gain, master volume, SFX volume and mute. A 50% SFX setting halves amplitude with other settings unchanged. Zero volume/mute fades to silence. Music remains unavailable, as before.

The three existing scheduled cars remain:

| Car | World position, approximately | Start | Duration | Repeat |
| --- | --- | --- | --- | --- |
| Prop_Car_Red_004 | (42.3, 0.09, 15.35) | 3s | 5s | 24s |
| Prop_Car_Blue_003 | (49.7, 0.09, 17.85) | 11s | 5s | 24s |
| Prop_Car_White_005 | (49.7, 0.09, 15.35) | 19s | 5s | 24s |

Headlights, hazards, shaking and alarm animation remain independent of distance. Existing policy is preserved: the environment/audio schedule continues under Menu, Pause and Settings while the player's position stays fixed. Sources do not restart when closing overlays, and their finite voices clean up normally.

## Adding a future source

Register with `spatialAudio.register(id, positionProvider, {nearDistance, maxDistance})`, where the provider returns current Three.js world x/y/z. A source's `playTone(frequencies, duration, baseVolume)` currently supports synthesized effects. Add a buffer/stream playback method through the same source gain/panner graph when actual sound assets exist. Dispose the returned source when removing its world object. The Game updates the listener and existing sources once per simulation step. Do not attach the listener to the isometric camera or multiply SFX gain again inside individual effects.

## Automated and manual validation

- `node web3d/tests/spatial-audio.mjs`: deterministic curve tests at 0,5,8,12,20,25,29,29.9,30,50,200; one active voice approaching/leaving, independent sources, volume/mute, context reuse and cleanup.
- `web3d/tests/polish-spatial-browser.mjs`: actual Chromium Web Audio signal sampled with an AnalyserNode after the master gain; verifies nearby output, declining medium/far RMS, zero across the city, proportional 50% volume, mute, approaching/leaving during one tone, no remaining voices, all three actual car positions, unchanged schedule, graphics rebuild cleanup and context reuse. Also verifies menu, saves, DEV/production gating, camera controls, day/night and minimap movement. Run with both the Vite dev server on localhost:5173 and production preview on 127.0.0.1:4173.
- `web3d/tests/spatial-performance.mjs`: optional comparison against a served pre-change backup (`MMC_BASELINE_URL`, default 127.0.0.1:4180), with current build (`MMC_TEST_URL`, default 127.0.0.1:4173). It compares identical renderer metrics and isolated simulation/effect CPU timings. Software WebGL is not a real GPU FPS benchmark.

Browser tests accept `MMC_PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs` for an externally installed Playwright. Reports and desktop/mobile screenshots are under [screenshots/polish-spatial](screenshots/polish-spatial/). The in-app browser connector was unavailable; standalone local Playwright was used. Audio assertions measure the signal, not screenshots or subjective listening.

Manual: run `npm run dev` in web3d, open `http://localhost:5173/?devSkip`, enter a nickname, finish Tutorial and choose **DEV: SKIP TO CITY**. Walk to the Lake Park cars (about x46,z16); listen through their 3/11/19-second alarm starts. Walk out past 12,20 and 30 units, and approach/leave while one alarm is honking. At 30+ the sound should be silent while the lights keep flashing. Test SFX 100%,50%,0% and Sound off; open/close Pause during an alarm. Refresh and Continue should return to Training without reporting completion. Build/preview production and verify the dev button is absent and Training still blocks city entry. A physical speaker/headphone listening check remains useful for preferred loudness/stereo tuning; automated tests cannot judge subjective sound quality.

## Milestone preservation and results

Backup: `backups/pre_polish_spatial_20261011_183742/`. All 66 protected asset/token hashes match, including approved city/export GLBs, Blender files, collision assets and precomputed minimap geometry. Source comparison also confirms collision, movement, camera controls, fountain, lamps, water and minimap implementations were preserved; Game only integrates listener updates and changes update ordering to sample the current player position before audio/effects.

The matching 960×600 medium-quality deterministic frame reports 353 draw calls, 645,617 triangles and 488 geometries both before and after. The isolated simulation test adds well below 0.5ms per step, with no second renderer. See [performance report](screenshots/polish-spatial/performance.json). Real GPU frame-rate and subjective listening quality remain device-dependent; this milestone verified software-rendered browser behavior, actual signal output and deterministic gain correctness.
