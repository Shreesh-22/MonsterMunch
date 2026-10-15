/**
 * Explicit developer opt-in for dev-only tools. Requires BOTH a Vite development build and a URL flag
 * (e.g. `?devSkip`), so running the game with `npm run dev` shows exactly the student experience.
 * Always guard call sites with `import.meta.env.DEV &&` first so production builds drop the tool entirely.
 */
export function devFlag(name: string): boolean {
  if (!import.meta.env.DEV) return false;
  try { return new URLSearchParams(location.search).has(name); } catch { return false; }
}
