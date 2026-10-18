# Tutorial animation slots

The four intro-tutorial steps each show a short visual demonstration through
`src/ui/TutorialAnimation.ts`. **No recorded animations exist yet.** Until they are
added, each step shows a temporary built-in illustration: a real still of Munch
rendered from `assets/characters/munch/munch_rodin_gameplay_animated.glb`
(the `munch-*.webp` files here) plus simple CSS-animated props.

| Slot | Tutorial step | What the final animation should show | Suggested files |
|---|---|---|---|
| `walk`  | 1 · Explore the City   | Munch walking around the city; W A S D keys lighting up | `walk.webm`, `walk.mp4`, `walk-poster.webp` |
| `find`  | 2 · Find Items         | Cyan arrows leading Munch to an item; Space pressed when close | `find.webm`, `find.mp4`, `find-poster.webp` |
| `teach` | 3 · Teach Munch        | Training Lab: an item, its clues, Food / Not Food chosen | `teach.webm`, `teach.mp4`, `teach-poster.webp` |
| `think` | 4 · Watch Munch Decide | Munch comparing with 3 examples, the vote, the decision | `think.webm`, `think.mp4`, `think-poster.webp` |

## Adding an animation

1. Put the files in this folder (`public/assets/tutorial/`). Keep them short (3–6 s),
   looping, silent, about 640×400 (16:10), ideally under 1.5 MB each.
2. List them in `manifest.json`, for example:

   ```json
   "walk": { "webm": "walk.webm", "mp4": "walk.mp4", "poster": "walk-poster.webp" }
   ```

   Supported keys: `webm`, `mp4` (video), `webp` (animated WebP), `gif`, `poster` (static image).
   Only plain local file names are accepted, never URLs.
3. Reload. No code change is needed.

Order of preference: video → animated image → poster → built-in illustration.
With Reduce motion on (game setting or the device's preference), nothing autoplays:
videos show their poster with a Play button, animated images show the poster,
and the illustration is shown still. The text description of every slot is always
available to screen readers.
