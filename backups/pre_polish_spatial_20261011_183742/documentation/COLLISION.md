# Collision and walkability (full city)

**Model:** one precomputed walkability + height grid. There is no physics engine.
- **File:** `web3d/public/assets/city/mmc_city_full_collision.json`
- **Size:** 379 × 411 cells at 0.5 m, Blender origin (−90, −107). It covers every island plus a 3 m margin.
- **Data:** each cell holds one byte (walkable 0/1) and one int16 ground height in centimetres. Both are base64; the file is 0.62 MB.
- **Runtime:** `CollisionGrid` (`src/world/Collision.ts`) does O(1) lookups.
  - `isWalkable(x, z, r)` samples 5 points of the player's 0.35 m disc.
  - `heightAt(x, z)` gives the ground height the player is placed on.
  - Movement is axis-separated, so the player slides along walls.
- **World bounds:** anything outside the grid is not walkable, so the player cannot leave the islands. There are no extra invisible walls.

## How the grid is built (`build_collision()` in `blender/scripts/mmc_export_city.py`)
Objects are classified by their Blender collection:

| Class | Objects | Effect |
|---|---|---|
| Ground | 01_Terrain, 02_Roads, 03_Sidewalks, 04_Bridges | A ray cast straight down gives the top surface height. Bridge decks are on top of the canal water, so **bridge cells get the deck height**. |
| Water | ponds, canals, waterfalls, splash pools, lilies | Blocked (cause 1) |
| Void / sea | no ground hit, or ground below −0.8 m | Blocked (cause 1) |
| Solid | 06_Buildings, 08_Street_Details (incl. 9 cars, 3 vans, fountain, fences, benches, stalls, café sets), 09 lamps, pond walls, garden beds | 1. Ray up from 0.12 m to 1.8 m above the ground (cause 2) catches anything with volume. 2. Every mesh edge is sampled every 0.2 m; a sample between 0.08 m and 1.8 m above the local ground blocks its cell (cause 3). This catches thin fences, railings, lamp posts and sign poles. Awnings, canopies and lamp heads above 1.8 m do not block. |
| Trees / bushes | 531 instances | A disc at the trunk (r 0.3 m) or the bush centre (r 0.3 × width), cause 4. Canopies do not block. |
| Steps | any cell more than 0.45 m higher than a neighbour | Blocked (cause 5). This covers bridge parapets, cliff edges and plateau walls. Kerbs, ramps and road slopes stay walkable. |

At runtime the game also blocks each parked car's box (`grid.blockBox`). It already matches the grid, and is kept so a car moved in Blender stays solid even before the grid is rebuilt.

## Verification
- **Coverage:** 52,245 walkable cells (13,061 m²). Cause counts: 83,474 void/water, 12,663 solid, 3,055 thin edges, 1,410 trees, 2,922 steps.
- **Reachability**, using the same 5-sample player test on a 0.25 m lattice, flood-filled from the spawn:
  - **99.5 %** of all walkable positions are reachable on foot.
  - The unreachable rest are slivers of at most 13 m² behind fences or between townhouses and kerbs.
  - Every district is reachable: Central Plaza, Food Street, Wharf, Learning Isle, Academy & Labs, Observatory Heights, Lake Park, Harbor, Residential South and Maple Hill.
- **An earlier version** used 0.45 m trunk discs. That closed narrow lawns behind the Observatory and the Wharf (about 400 m² unreachable), so the discs were reduced to the trunk size.
- **Browser walk test:** a 708 m route across all nine districts was driven through the real `PlayerController` with collision on, at the game's normal 1/30 s step.
  - It completed in 97 s of game time with **no stuck events and no position ever on a blocked cell**.
  - It crossed the W Ave, Learning, Harbor and Maple Ln bridges at deck heights rising to 1.53 m (Learning bridge arch).
- **Recorded walkthrough** (`renders/web_previews/fullcity/fullcity_walkthrough.mp4`): this uses 0.1 s steps so it can be rendered. The simple follower script, steering straight at the next waypoint, hit a tree on the Academy lawn and skipped one waypoint.
- **Debug overlay:** press **G** for red tiles on blocked land cells. Open sea is skipped so the overlay stays small.
