# Environmental effects: audit and restoration (milestone 2)

## Audit (checked against the GLB file, not assumed)
The GLB `mmc_city_section_v01.glb` contains **no animations, no morph targets, no UVs, no lights (KHR_lights_punctual) and no textures**. Anything Blender animated through shaders or shape keys could not travel through glTF.

| Effect | How Blender v5 did it | State in the GLB / browser before this milestone | Category |
|---|---|---|---|
| Tree / bush sway | Shader displacement (MMC_WindDisplacement) | Not exported; recreated earlier in `CityLoader.ts` | 4 → recreated |
| Fountain jets (20) | Static tubes + flowing UV shader + "Pressure" shape keys with noise | 20 static grey-blue tubes, no flow, no variation | 3 + 4 |
| Fountain splashes | Blender particle system | Missing | 3 |
| Fountain ripples and sparkles | Shader on M_FountainWater | Flat colour | 4 |
| Pond, canal, waterfall motion | Shaders (M_PondWater, M_CanalFlow, M_WaterfallFlow) | Flat colours | 4 |
| Ocean | Ocean modifier + shore-distance map shader | Not in section; simple browser ocean was too subtle | 4 / 5 |
| Streetlight glow | Emissive M_LampGlow + EEVEE bloom | Emissive colour only; no bloom or halo, so it read as unlit | 5 |
| Petals, leaves, spray, mist | Particles and volumes | Missing | 3 (not in scope this milestone) |

## Restored in Three.js
- **Fountain** (`src/world/effects/Fountain.ts`)
  - All 20 jets are one draw call. Each arc is computed in the vertex shader, and every jet's water pressure varies independently, which changes its height and landing point.
  - Bright pulses travel along each jet at different speeds.
  - Splash droplets are one `THREE.Points` draw call moved by the GPU: 320 on medium, 700 on high, off on low.
  - Basin ripples spread from both landing rings, with foam and sun sparkles. The static GLB jets are hidden.
- **Water** (`src/world/effects/WaterMaterials.ts`): animated shaders are swapped in by material name.
  - The pond has spreading ripple rings from random drops.
  - The canal has streaks flowing east toward the waterfall.
  - The waterfall has streaks travelling downward.
  - The splash pool has churning foam.
  - Each water type uses one shared shader.
- **Ocean** (`src/world/Ocean.ts`): two drifting ripple layers, swell highlights and sun glints. Vertex waves are on medium and high only.
- **Streetlights** (`src/world/effects/LampGlow.ts`)
  - 68 bulbs are found automatically from M_LampGlow and get warm additive halos in one draw call.
  - Warm light pools sit on the pavement in one instanced draw call (medium and high).
  - Bulb emissive is boosted. No real-time lights or shadows were added.
  - **N** toggles day and night; halos and pools get stronger at night.
- **Car alarm** (`src/world/effects/CarAlarm.ts`)
  - `CarAlarm` attaches to any vehicle `Object3D`; `CarAlarmSystem` finds the 7 parked cars.
  - **Event-driven:** nothing runs until it is triggered.
  - **While triggered:** a two-tone WebAudio horn honks every 0.9 s, the head- and tail-lights flash with halos (hazards), and the body shakes. It stops automatically after 6 s; this is configurable in `DEFAULT_ALARM`.
  - **Light materials:** only the triggered car's light materials are swapped, and they are restored on stop.
  - **Debug:** press **C** or click the button (nearest car to the player).
- **Collision:** parked cars are now solid.

## Not restored (later)
- Petals, drifting leaves, pollen, waterfall mist.
- A shoreline foam band on the ocean, which needs a shore-distance texture exported from Blender.
- Lamp-by-lamp flicker.

## Milestone 3: effects after the full-city integration
All effects stay attached to the same objects, and none are duplicated.
- **Fountain:** still one GPU fountain at the plaza origin. The 20 Blender jet meshes are no longer exported at all, and the loader would still hide any `Fountain_Jet_*`. Each district loads once, so nothing can create a second fountain.
- **Water:** the animated shaders now cover all three water systems: the Park pond, canal and waterfall; the West canal, pond and waterfall (Wharf); and the Observatory pond and waterfall. They are matched by material name, with one shared shader per water type.
- **Ocean:** unchanged. The 600 m plane covers the whole archipelago.
- **Tree sway:** all 531 trees and bushes. On Medium/High they are instanced, and the shader reads each instance's own origin, so every tree keeps its own phase. On Low, sway stays off and trees are merged.
- **Streetlights:** 165 bulb centres (47 street lamps and 8 plaza lamps across all districts), one halo draw call and one pool draw call. Pools are now placed at the ground height from the collision grid, so plateau lamps (Maple Hill, about 1 m) are correct.
- **Car alarms:** all 12 vehicles (9 cars, 3 vans) get an alarm component. The automatic loop keeps the same three cars as before (Red_004, Blue_003, White_005 in the Lake Park car park). If those names ever disappear, it falls back to the car of that colour nearest the spawn. A bug where the batching pass removed the alarm halos was found and fixed.
- **Still not ported:** waterfall spray and mist, petals and leaves.
