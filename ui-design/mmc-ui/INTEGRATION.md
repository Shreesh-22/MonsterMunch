# Integration: Three.js + Vite

Add the Monster Munch City UI to the existing game without touching the renderer. The UI is plain HTML, CSS and TypeScript, it has no dependencies, and it lives in a DOM layer above the `<canvas>`.

## 1. Copy the kit into the project

From the `mmc-ui` export folder:

```
src/ui/mmc-ui.ts        ← ts/mmc-ui.ts
src/ui/icons.ts         ← ts/icons.ts
src/ui/tokens.css       ← css/tokens.css
src/ui/mmc-ui.css       ← css/mmc-ui.css
public/assets/items/placeholder.svg   ← assets/items/placeholder.svg
public/icons/*.svg      ← icons/*.svg   (optional: only if you want icons as files)
```

`components/**.html` holds one markup snippet per component. Paste the ones you need into templates.

## 2. Import once at startup

```ts
// src/main.ts
import './ui/tokens.css';
import './ui/mmc-ui.css';
import { initUI, createSettings, toast, setProgress, setRing, setStars, setItemImage } from './ui/mmc-ui';
```

## 3. Add a UI layer above the canvas

```html
<!-- index.html -->
<body>
  <canvas id="game"></canvas>
  <div id="ui" class="mmc-ui">
    <div class="mmc-hud" id="hud">…HUD markup…</div>
    <div class="mmc-scrim" id="settings-layer" hidden>…SettingsPanel markup…</div>
  </div>
</body>
```

```css
#game { position: fixed; inset: 0; }
#ui   { position: fixed; inset: 0; pointer-events: none; z-index: 1; }
#ui > * { pointer-events: auto; }
.mmc-hud { pointer-events: none; }       /* the HUD lets clicks through to the canvas … */
.mmc-hud > * > * { pointer-events: auto; } /* … except on its chips and buttons */
```

`.mmc-hud` is already `position: fixed` with corner slots: `.mmc-hud__tl`, `__tr`, `__bl`, `__br` and `__top`.

## 4. Wire it up

```ts
initUI(document.getElementById('ui')!);

const settingsEl = document.querySelector<HTMLElement>('[data-mmc="settings"]')!;
const settings = createSettings(settingsEl, {
  initial: JSON.parse(localStorage.getItem('mmc-settings') || '{}'),
  onApply(state) {
    localStorage.setItem('mmc-settings', JSON.stringify(state));
    renderer.setPixelRatio(state.quality === 'low' ? 1 : state.quality === 'medium' ? 1.5 : Math.min(devicePixelRatio, 2));
    game.setFpsCap(state.fps === 'max' ? 0 : Number(state.fps));
    game.showFpsCounter(state.showFps);
    audio.setMasterVolume(state.sound ? state.masterVolume / 100 : 0);
    if (state.fullscreen && !document.fullscreenElement) document.documentElement.requestFullscreen();
  },
});

document.addEventListener('mmc:action', (e) => {
  const { action } = (e as CustomEvent).detail;
  if (action === 'settings') settings.open();
  if (action === 'resume') game.resume();
  // play, how-to-play, dashboard, restart, exit …
});

document.addEventListener('mmc:choose', (e) => {
  const { group, value } = (e as CustomEvent).detail;   // group "classify", value "food" | "non-food"
  game.submitClassification(value);                      // game decides right / wrong
});
```

Example game-to-UI calls:

```ts
setProgress(document.querySelector('#examples')!, 3, 6);
setRing(document.querySelector('#accuracy')!, 92);
setStars(document.querySelector('#stars')!, 2);
setItemImage(document.querySelector('#current-item')!, '/assets/items/' + item.file, item.name);
toast('Munch learned a new food!', { tone: 'success' });
```

## 5. Rules that keep it fast on school computers

- Don't rebuild DOM every frame. Update text and the `--value` CSS variables only when a value changes, and throttle the timer chip to once a second.
- Toggle panels with the `hidden` attribute. Hidden panels cost nothing.
- Pause the render loop (or drop to 10 FPS) while Pause or Settings is open.
- No `backdrop-filter`: the scrim is a flat translucent fill on purpose.
- The Reduce Motion setting writes `data-mmc-reduce-motion="true"` on the element you pass as `reduceMotionTarget` (default `<html>`). Use the same flag to calm camera shake in the 3D scene.

## 6. Fonts offline

`mmc-ui.css` imports Fredoka and Nunito from Google Fonts. For networks that block it:

```bash
npm i @fontsource/fredoka @fontsource/nunito
```

```ts
import '@fontsource/fredoka/500.css'; import '@fontsource/fredoka/600.css'; import '@fontsource/fredoka/700.css';
import '@fontsource/nunito/600.css';  import '@fontsource/nunito/700.css';  import '@fontsource/nunito/800.css';
```

Then delete the `@import url(...)` line at the top of `mmc-ui.css`.

## Events

| event | fired by | detail |
|---|---|---|
| `mmc:change` | segmented, toggle, slider, tutorial | `{ name, value }` |
| `mmc:choose` | `[data-mmc="choices"]` groups (classify, dialogue) | `{ group, value }` |
| `mmc:action` | any `[data-action]` button | `{ action }` |
| `mmc:settings-change` | settings draft edits | `{ key, value, state, dirty }` |
| `mmc:settings-apply` | Apply Changes | `{ state }` |
| `mmc:settings-close` | close button / Esc | `{ state }` |

## Prompt for Codex

> Integrate the Monster Munch City UI kit in `src/ui/` into the game. Import `tokens.css` and `mmc-ui.css` in `main.ts`, add a `#ui.mmc-ui` layer above the canvas, and paste the HUD, Pause and Settings markup from `components/`. Call `initUI` and `createSettings`, then map the `mmc:action`, `mmc:choose` and `mmc:settings-apply` events to the existing game functions. Don't change class names or the Three.js scene, and don't add a framework.
