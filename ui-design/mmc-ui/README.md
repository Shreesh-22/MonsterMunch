# Monster Munch City UI Kit v1.0.0

A framework-free 2D UI component library for Monster Munch City. It contains HTML components, CSS styles, design tokens, SVG icons and a TypeScript runtime.

Open `index.html` in a browser to see the standalone interactive preview: every component, organized into 10 sections, plus a live Settings modal and toasts.

```
index.html            standalone interactive preview
INTEGRATION.md        step-by-step Three.js + Vite integration (plus a ready Codex prompt)
tokens.json           design tokens (source of truth)
css/tokens.css        tokens as CSS custom properties
css/mmc-ui.css        all component styles (prefixed .mmc-)
ts/mmc-ui.ts          runtime source: initUI, createSettings, toast, setProgress, setRing, setStars, setItemImage
ts/icons.ts           icon set as inline-SVG strings
ts/mmc-ui.d.ts        types
js/mmc-ui.js          prebuilt classic script (window.MMC)
js/mmc-ui.esm.js      prebuilt ES module
icons/*.svg           icons as standalone files (ink color)
assets/items/placeholder.svg   fallback item image
components/<section>/*.html    one markup snippet per component
```

No game logic, scenes, characters or item art are included. Interactive controls hold placeholder state and emit events for the game to handle.
