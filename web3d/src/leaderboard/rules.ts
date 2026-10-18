// Monster Munch City — global leaderboard rules shared by the game and the server.
// KEEP IN SYNC: web3d/src/leaderboard/rules.ts must be byte-identical (a unit test checks this).
// The server re-validates everything; the browser copy only exists so the game never sends something the
// server would reject. The database CHECK constraints are the final word.

/** The challenge has 23 items; +100 per correct decision, −50 per wrong one (see web3d/src/items/Challenge.ts). */
export const LEADERBOARD_RULES = {
  maxItems: 23, correctPoints: 100, wrongPoints: -50,
  /** 80-second rounds; rounds saved under the old 2-minute limit can last 120 s. Slack for clock rounding. */
  maxDurationSeconds: 125,
  /** Every decision needs walking + thinking time: no more than one item per 2 s of play (plus one). */
  secondsPerItem: 2,
  maxFirstNameLength: 16,
} as const;

const LETTER = /\p{L}/u;
/**
 * Public leaderboard name: first name + last initial, e.g. "Shreesh K.".
 * Only letters, spaces, hyphens and apostrophes; trimmed, single-spaced, first letter capitalised, at most
 * 16 characters for the first name. The full last name is never part of the result. Returns null when either
 * part has no letter (e.g. nickname collection is off), so nothing is published.
 */
export function publicDisplayName(firstName: string | undefined | null, lastName: string | undefined | null): string | null {
  const clean = (s: string) => s.normalize('NFC').replace(/[^\p{L}\p{M}' -]/gu, '').replace(/\s+/g, ' ').trim().replace(/^[-' ]+|[-' ]+$/g, '');
  const first = clean(firstName ?? '').slice(0, LEADERBOARD_RULES.maxFirstNameLength).trim().replace(/[-' ]+$/g, '');
  const lastInitial = [...clean(lastName ?? '')].find((c) => LETTER.test(c));
  if (!first || !LETTER.test(first[0]) || !lastInitial) return null;
  const cap = (s: string) => s.charAt(0).toLocaleUpperCase() + s.slice(1);
  return `${cap(first)} ${lastInitial.toLocaleUpperCase()}.`;
}
/** Strict format check for a display name produced by {@link publicDisplayName}. */
export function isValidDisplayName(name: unknown): name is string {
  if (typeof name !== 'string' || name.length < 4 || name.length > 20 || name !== name.normalize('NFC')) return false;
  return /^\p{L}[\p{L}\p{M}' -]{0,15} [\p{Lu}\p{Lt}\p{Lo}]\.$/u.test(name) && !/ {2}/.test(name);
}

export interface LeaderboardSubmission {
  displayName: string; score: number; correct: number; wrong: number; items: number; durationSeconds: number;
  /** Random per finished round, created on the device; makes retries idempotent. Not an identity, not proof. */
  submissionKey: string;
}
export type Validation = { ok: true; value: LeaderboardSubmission } | { ok: false; error: string };

const int = (v: unknown, min: number, max: number) => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
export function validateSubmission(body: unknown): Validation {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { ok: false, error: 'body' };
  const b = body as Record<string, unknown>; const R = LEADERBOARD_RULES;
  const allowed = new Set(['displayName', 'score', 'correct', 'wrong', 'items', 'durationSeconds', 'submissionKey']);
  if (Object.keys(b).some((k) => !allowed.has(k))) return { ok: false, error: 'unexpected_field' };
  if (!isValidDisplayName(b.displayName)) return { ok: false, error: 'display_name' };
  if (typeof b.submissionKey !== 'string' || !/^[A-Za-z0-9-]{16,64}$/.test(b.submissionKey)) return { ok: false, error: 'submission_key' };
  if (!int(b.correct, 0, R.maxItems) || !int(b.wrong, 0, R.maxItems) || !int(b.items, 0, R.maxItems)) return { ok: false, error: 'counts' };
  const correct = b.correct as number, wrong = b.wrong as number, items = b.items as number;
  if (correct + wrong !== items) return { ok: false, error: 'counts' };
  if (!int(b.score, R.maxItems * R.wrongPoints, R.maxItems * R.correctPoints) || b.score !== correct * R.correctPoints + wrong * R.wrongPoints) return { ok: false, error: 'score' };
  if (!int(b.durationSeconds, 1, R.maxDurationSeconds)) return { ok: false, error: 'duration' };
  if (items > 1 + Math.floor((b.durationSeconds as number) / R.secondsPerItem)) return { ok: false, error: 'implausible' };
  return { ok: true, value: { displayName: b.displayName as string, score: b.score as number, correct, wrong, items, durationSeconds: b.durationSeconds as number, submissionKey: b.submissionKey } };
}
