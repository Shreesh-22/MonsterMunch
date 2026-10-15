The circular minimap now follows the player at a fixed 32-unit local zoom: the arrow stays centered and the north-up map scrolls underneath. See [minimap behavior and validation](../documentation/MINIMAP.md).

Polish/spatial-audio milestone: returning names show full-size Continue/New Adventure actions. `npm run dev` includes DEV: SKIP TO CITY in Training; production does not. Horns now use player-relative spatial audio with a 30-unit maximum range. See [audio architecture and testing guide](../documentation/SPATIAL_AUDIO.md).

# Current application flow

Main Menu → required nickname → ordered Tutorial → Training Lab placeholder. Local progress is saved on this browser; matching names offer explicit resume. Real training completion remains future work. Gameplay HUD includes a mesh-derived circular minimap. See [game flow](../documentation/GAME_FLOW.md), [local sessions](../documentation/SESSION_FOUNDATION.md), and [minimap](../documentation/MINIMAP.md).

# Monster Munch City 3D — UI integration prototype

```sh
cd ~/Documents/Monster_Munch_City/web3d
npm install
npm run dev -- --host localhost --port 5173 --strictPort
```

Open **http://localhost:5173**. Startup displays Main Menu. Play → local session setup → tutorial → exploration. Use an anonymous display name and a sample code such as LOCAL; codes are not verified and no student account is created.

Controls: WASD/arrows move, Shift runs, Q/E zoom, N switches day/night, G toggles collision debug, Escape pauses/returns. Settings includes the existing graphics presets and measured FPS overlay. Player input is blocked under menus and forms.

Validation: `npx tsc --noEmit`, `npm run build`. Production preview: `npm run preview`.

Architecture, typed gameplay contracts, test runner instructions, limitations, and screenshot links: [UI_INTEGRATION.md](../documentation/UI_INTEGRATION.md). Future training, results, assessment, student progress, and Supabase are not implemented in this milestone.
