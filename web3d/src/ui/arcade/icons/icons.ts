/**
 * Monster Munch City — custom SVG icon set.
 * 24×24 grid, 2px rounded strokes, two-tone (stroke = currentColor, soft fill = currentColor @ 22%).
 * Every icon is a plain string so it can be injected with innerHTML or written to .svg files.
 */

const wrap = (body: string, title: string) =>
  `<svg class="mm-icon" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label="${title}" xmlns="http://www.w3.org/2000/svg"><title>${title}</title>${body}</svg>`;

const T = 'fill="currentColor" fill-opacity=".22"'; // two-tone fill

export const ICON_BODIES = {
  // Clues
  smell: `<path ${T} d="M9.5 21c-2 0-3.5-1.4-3.5-3.2 0-1.6 1.2-2.4 2.3-3.4L10 13V8.5a2 2 0 0 1 4 0V13l1.7 1.4c1.1 1 2.3 1.8 2.3 3.4 0 1.8-1.5 3.2-3.5 3.2"/><path d="M9 21h6"/><path d="M5 7c1-1 1-2 0-3"/><path d="M12 4.5c1-1 1-2 0-3" opacity=".7"/><path d="M19 7c1-1 1-2 0-3"/>`,
  texture: `<rect ${T} x="3" y="3" width="18" height="18" rx="5"/><circle cx="8" cy="8" r="1.2" fill="currentColor"/><circle cx="12" cy="10" r="1.2" fill="currentColor"/><circle cx="16" cy="8" r="1.2" fill="currentColor"/><circle cx="8" cy="14" r="1.2" fill="currentColor"/><circle cx="12" cy="16.5" r="1.2" fill="currentColor"/><circle cx="16" cy="14" r="1.2" fill="currentColor"/>`,
  firmness: `<path ${T} d="M3 20c0-4 2.5-6.5 6-6.5S15 16 15 20z"/><rect x="13" y="5" width="8" height="8" rx="1.5"/><path d="M9 4v6"/><path d="m6.5 7.5 2.5 2.5 2.5-2.5"/><path d="M3 20h18"/>`,
  color: `<path ${T} d="M12 3.5s6 6.3 6 10.5a6 6 0 0 1-12 0c0-4.2 6-10.5 6-10.5z"/><path d="M9.5 14.5a2.5 2.5 0 0 0 2.5 2.5"/>`,
  shape: `<circle ${T} cx="8" cy="8" r="4.5"/><rect x="12" y="12" width="8.5" height="8.5" rx="1.5"/><path d="M15.5 3 20 10h-9z"/><path d="M5 15.5 7.5 20h-5z" opacity=".7"/>`,
  size: `<rect x="2.5" y="8" width="19" height="8" rx="1.5"/><path d="M6.5 8v3M10.5 8v4.5M14.5 8v3M18.5 8v4.5"/>`,
  eye: `<path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle ${T} cx="12" cy="12" r="3"/>`,
  vote: `<rect x="4" y="11" width="16" height="9.5" rx="1.5"/><path d="M8 11V4.5h8V11"/><path d="m9.5 8 1.8 1.8L15 6"/>`,
  compare: `<circle ${T} cx="8.5" cy="12" r="5.5"/><circle cx="15.5" cy="12" r="5.5"/>`,
  decide: `<path ${T} d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H11l-4.5 4v-4h0A2.5 2.5 0 0 1 4 13.5z"/><path d="M12 6.5v4.5"/><path d="M12 13.2v.1"/>`,
  // HUD
  timer: `<circle ${T} cx="12" cy="13.5" r="7.5"/><path d="M12 9.5v4l2.5 2"/><path d="M10 2.5h4"/><path d="M12 2.5V6"/><path d="m18.5 6.5 1.5-1.5"/>`,
  points: `<path ${T} d="M12 2.8 20.2 8 17 20H7L3.8 8z"/><path d="M3.8 8h16.4"/><path d="M9 8l3 12 3-12"/><path d="M8.5 2.8 9 8m6.5-5.2L15 8" opacity=".6"/>`,
  correct: `<circle ${T} cx="12" cy="12" r="9"/><path d="m7.5 12.5 3 3 6-6.5"/>`,
  incorrect: `<circle ${T} cx="12" cy="12" r="9"/><path d="m8.5 8.5 7 7m0-7-7 7"/>`,
  help: `<circle ${T} cx="12" cy="12" r="9"/><path d="M9.5 9.3a2.6 2.6 0 0 1 5 .9c0 1.8-2.5 2.2-2.5 3.8"/><circle cx="12" cy="17" r=".6" fill="currentColor"/>`,
  pause: `<rect ${T} x="6" y="4.5" width="4" height="15" rx="1.5"/><rect ${T} x="14" y="4.5" width="4" height="15" rx="1.5"/>`,
  play: `<path ${T} d="M7 4.8v14.4a1 1 0 0 0 1.5.9l11.3-7.2a1 1 0 0 0 0-1.7L8.5 3.9A1 1 0 0 0 7 4.8z"/>`,
  settings: `<path ${T} d="M10.3 3h3.4l.6 2.4 1.9 1.1 2.4-.7 1.7 2.9-1.8 1.8v2.2l1.8 1.8-1.7 2.9-2.4-.7-1.9 1.1-.6 2.4h-3.4l-.6-2.4-1.9-1.1-2.4.7-1.7-2.9 1.8-1.8v-2.2L3.7 8.7l1.7-2.9 2.4.7 1.9-1.1z"/><circle cx="12" cy="12" r="2.8"/>`,
  // Labels / actions
  food: `<path ${T} d="M12 7.5c-3-2-7-.5-7 4.5 0 4.5 3 9 5.5 9 .8 0 1-.5 1.5-.5s.7.5 1.5.5c2.5 0 5.5-4.5 5.5-9 0-5-4-6.5-7-4.5z"/><path d="M12 7.5C12 5 13 3.5 15 3"/>`,
  notFood: `<path ${T} d="m12 3 8 4.5v9L12 21l-8-4.5v-9z"/><path d="m4 7.5 8 4.5 8-4.5M12 12v9"/>`,
  brain: `<path ${T} d="M9 4a3 3 0 0 0-3 3 3 3 0 0 0-2 5.2A3 3 0 0 0 6.5 17 3 3 0 0 0 12 18.5V5.5A3 3 0 0 0 9 4zm6 0a3 3 0 0 1 3 3 3 3 0 0 1 2 5.2 3 3 0 0 1-2.5 4.8 3 3 0 0 1-5.5 1.5V5.5A3 3 0 0 1 15 4z"/><path d="M8.5 10.5h1.5m4 3h1.5M12 5.5v13"/>`,
  arrow: `<path ${T} d="M12 3 20 12h-4.5v9h-7v-9H4z"/>`,
  move: `<rect ${T} x="9" y="3" width="6" height="6" rx="1.5"/><rect x="2.5" y="11" width="6" height="6" rx="1.5"/><rect ${T} x="9" y="11" width="6" height="6" rx="1.5"/><rect x="15.5" y="11" width="6" height="6" rx="1.5"/><path d="m11 6.5 1-1.2 1 1.2"/>`,
  space: `<rect ${T} x="2" y="8" width="20" height="9" rx="2.5"/><path d="M7 12v2h10v-2"/>`,
  skip: `<path ${T} d="M4 5.5v13l8-6.5zM12 5.5v13l8-6.5z"/><path d="M21 5v14" />`,
  trophy: `<path ${T} d="M7 3.5h10v5a5 5 0 0 1-10 0z"/><path d="M7 5.5H4a3 3 0 0 0 3 4m10-4h3a3 3 0 0 1-3 4"/><path d="M12 13.5V17m-4 3.5h8l-1-3.5h-6z"/>`,
  items: `<rect ${T} x="3.5" y="3.5" width="7" height="7" rx="2"/><rect x="13.5" y="3.5" width="7" height="7" rx="2"/><rect x="3.5" y="13.5" width="7" height="7" rx="2"/><rect ${T} x="13.5" y="13.5" width="7" height="7" rx="2"/>`,
  chevron: `<path d="m6 9 6 6 6-6"/>`,
  close: `<path d="m6 6 12 12M18 6 6 18"/>`,
  replay: `<path d="M4 12a8 8 0 1 0 2.4-5.7L4 8.5"/><path d="M4 3.5v5h5"/>`,
  user: `<circle ${T} cx="12" cy="8" r="4"/><path d="M4.5 20.5a7.5 7.5 0 0 1 15 0"/>`,
} as const;

export type IconName = keyof typeof ICON_BODIES;

const TITLES: Record<IconName, string> = {
  smell: 'Smell', texture: 'Texture', firmness: 'Soft or Hard', color: 'Color', shape: 'Shape',
  timer: 'Timer', points: 'Points', correct: 'Correct', incorrect: 'Incorrect', help: 'Help',
  pause: 'Pause', play: 'Resume', settings: 'Settings', food: 'Food', notFood: 'Not Food',
  brain: 'Munch is thinking', arrow: 'Arrow', move: 'Move', space: 'Space bar', skip: 'Skip',
  trophy: 'Leaderboard', items: 'Items', chevron: 'Expand', close: 'Close', replay: 'Play again',
  user: 'Player', size: 'Size', eye: 'Look', vote: 'Vote', compare: 'Compare', decide: 'Decide',
};

/** Returns the SVG markup for an icon. `decorative` hides it from screen readers. */
export function icon(name: IconName, decorative = true): string {
  const svg = wrap(ICON_BODIES[name], TITLES[name]);
  return decorative ? svg.replace('role="img"', 'aria-hidden="true" focusable="false"') : svg;
}

export function iconFile(name: IconName): string {
  return wrap(ICON_BODIES[name], TITLES[name]);
}
