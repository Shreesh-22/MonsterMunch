import type { PredictionRecord } from './PredictionResults';
import type { ChallengeState } from './types';

/** Points for Munch's decisions: his actual KNN prediction compared with the item's real (answer-key) label. */
export const SCORE_RULES = { correct: 100, incorrect: -50 } as const;
/** 3:00 of real elapsed play (Oct 2026: was 1:20). The clock keeps running while Munch thinks and during clue review. */
export const CHALLENGE_SECONDS = 180;
export const TIMER_WARNINGS = { soft: 30, urgent: 10 } as const;

export interface ScoreSummary { score: number; correct: number; incorrect: number; completed: number }

/**
 * Score is DERIVED from the saved prediction records (one per completed encounter), never accumulated in a
 * counter. That makes it deterministic and order-independent, and means reloads, replays, skips or repeated
 * clicks can never award points twice. `correct` is set when the prediction is evaluated against the answer key.
 */
export function scoreFromPredictions(records: readonly Pick<PredictionRecord, 'itemId' | 'correct' | 'encounterId'>[]): ScoreSummary {
  const seen = new Set<string>(); let correct = 0, incorrect = 0;
  for (const r of records) {
    const key = r.encounterId ?? r.itemId; if (seen.has(key)) continue; seen.add(key);
    if (r.correct === true) correct++; else if (r.correct === false) incorrect++;
  }
  return { score: correct * SCORE_RULES.correct + incorrect * SCORE_RULES.incorrect, correct, incorrect, completed: correct + incorrect };
}
export const pointsFor = (correct: boolean) => (correct ? SCORE_RULES.correct : SCORE_RULES.incorrect);

export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds - 1e-6)); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

/** Why the clock is (not) running this frame. Only 'play' counts down. Munch's decisions are 'play' too:
 *  'interaction' is kept for older callers/tests but ChallengeController no longer returns it. */
export type ClockGate = 'play' | 'tutorial' | 'interaction' | 'paused' | 'hidden' | 'not-main-game' | 'ended';

/**
 * Active-play countdown. Driven only by the game's own frame deltas (one updater), so it is monotonic, frozen
 * while the game is closed, and cannot double-count. Persisted through `save` about once a second and on every
 * gate change, so a reload restores the exact remaining time (to within that last save).
 */
export class ChallengeClock {
  private active: number;
  private lastSaved: number;
  private sinceSave = 0;
  private warned = new Set<number>();
  private endedFlag: boolean;
  onWarning: ((secondsLeft: number) => void) | null = null;
  onExpired: (() => void) | null = null;

  constructor(readonly state: Readonly<ChallengeState>, private readonly save: (activeSeconds: number) => void) {
    this.active = state.activeSeconds; this.lastSaved = state.activeSeconds; this.endedFlag = !!state.endedAt;
    // warnings already passed before a reload are not repeated
    for (const w of [TIMER_WARNINGS.soft, TIMER_WARNINGS.urgent]) if (this.remaining <= w) this.warned.add(w);
  }
  get limit(): number { return this.state.limitSeconds; }
  get activeSeconds(): number { return this.active; }
  get remaining(): number { return Math.max(0, this.limit - this.active); }
  get ended(): boolean { return this.endedFlag; }
  get level(): 'normal' | 'soft' | 'urgent' { const r = this.remaining; return r <= TIMER_WARNINGS.urgent ? 'urgent' : r <= TIMER_WARNINGS.soft ? 'soft' : 'normal'; }

  /** Advance by `dt` seconds of game time if the gate allows it. Returns true if the clock moved. */
  tick(dt: number, gate: ClockGate): boolean {
    if (this.endedFlag || gate !== 'play' || !(dt > 0)) { if (this.active !== this.lastSaved) this.flush(); return false; }
    this.active = Math.min(this.limit, this.active + Math.min(dt, 0.25));
    this.sinceSave += dt; if (this.sinceSave >= 1) this.flush();
    for (const w of [TIMER_WARNINGS.soft, TIMER_WARNINGS.urgent]) if (this.remaining <= w && !this.warned.has(w)) { this.warned.add(w); this.onWarning?.(w); }
    if (this.remaining <= 0) { this.flush(); this.endedFlag = true; this.onExpired?.(); }
    return true;
  }
  flush(): void { this.sinceSave = 0; if (this.active === this.lastSaved) return; this.lastSaved = this.active; this.save(this.active); }
  /** Stop counting (all items done, or ended elsewhere). */
  stop(): void { this.flush(); this.endedFlag = true; }
}
