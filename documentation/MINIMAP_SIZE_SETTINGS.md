# Minimap size settings adjustment

Settings → Gameplay now displays **Small | Default | Large**. The new Default uses the exact previously assigned Large dimensions. Only on-screen size changes; the illustrated asset, circular frame, marker, tracking, north-up orientation, M badge, full-screen map, coordinate transform and 32-world-unit coverage remain unchanged.

| Option | Desktop (>640px) | Mobile (≤640px), before narrow-screen cap |
| --- | ---: | ---: |
| Small | 200 × 200px | 140 × 140px |
| Default | 280 × 280px | 196 × 196px |
| Large | 320 × 320px | 224 × 224px |

Small retains its existing dimensions. Default takes the old Large dimensions exactly. New Large adds the existing 40px desktop / 28px mobile step. The existing mobile cap remains `min(nominal diameter, viewport width - 180px)` to reserve HUD space. At 390px, actual diameters are 140/196/210px; at 320px they are all capped at 140px. The selected preference remains intact as the viewport changes.

Fresh installs and missing/invalid size preferences select Default. Existing unversioned `large` and `medium` migrate to `default`; `small` remains `small`. Migration preserves unrelated stored fields and writes `minimapSizeVersion: 2` beside `minimapSize`. This distinguishes a newly chosen `large` from the legacy `large` value, preventing repeated migration after refreshing. Subsequent saves consistently use `small | default | large` and the version marker. Storage failures retain the correctly loaded preferences in memory.

Modified runtime files:

- `web3d/src/ui/mmc-ui.ts`: size type and Default selection.
- `web3d/src/ui/templates.ts`: option labels/values and initial highlighted option.
- `web3d/src/ui/preferences.ts`: one-time migration and versioned saves.
- `web3d/src/ui/application.css`: Default and new Large dimensions; Small and coverage unchanged.

Tests: updated `visibility-minimap.mjs` and `illustrated-navigation.mjs` expectations; added `minimap-preferences.mjs` for default selection, all legacy mappings, repeat loads, new selections, unrelated fields, invalid values and read-only storage. Screenshots/report: `documentation/screenshots/minimap-default-settings/`.

Backup: `backups/pre_minimap_default_20261011_205659/`. No artwork, world, Blender, character, collision, audio or full-map files were modified.

Validation: TypeScript/production build and dedicated preference migration checks pass. Browser settings checks pass: exact Small/Default/Large labels, Default highlighted on a fresh session, exact dimensions, fixed 9.25 image scale, Apply/Cancel/Reset, saved Large after reload, and 18 responsive layouts without viewport overflow or HUD overlap. The original illustrated and transparent map artwork hashes still match their metadata.

Illustrated navigation regression also passes: 28 landmark alignments, 21 responsive size configurations, centered player tracking, badge positioning, full-map interactions and saved Small/Default/Large across refresh. Only the four UI runtime files listed above changed. Related docs: this report and `documentation/MINIMAP.md`.
