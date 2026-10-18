import { emitAudio, audioScope } from '../audio/events';
import type { Game } from '../core/Game';
import { ChallengeClock, CHALLENGE_SECONDS, formatClock, scoreFromPredictions, type ClockGate, type ScoreSummary } from './Challenge';
import type { ItemEncounterSystem } from './ItemEncounterSystem';
import type { ItemSessionStore } from './ItemSessionStore';

export interface ChallengeHudView { clock: string; secondsLeft: number; level: 'normal' | 'soft' | 'urgent'; running: boolean; score: number; correct: number; incorrect: number; /** 'Practice' during the tutorial, 'Paused' when stopped. */ note?: string }
export interface ChallengeUi {
  setChallengeHud(view: ChallengeHudView | null): void;
  showPoints(points: number, correct: boolean): void;
  announce(message: string, visible?: boolean): void;
  readonly state: { readonly snapshot: { screen: string; current: string; gameplayEnabled: boolean }; subscribe?(fn: () => void): (() => void) | void };
}

/**
 * Runs the 3-minute (180 s) challenge for one round: one game updater (so it can never double-count), counting real
 * elapsed play — including Munch's decisions — and stopping only for an explicit pause, a menu or a hidden tab.
 * If time runs out mid-decision, that decision finishes and is saved before the round ends; no new one can start. Score is always re-derived from the saved
 * predictions. Ends once — on time-out or when every item is done — through `onEnd`.
 */
export class ChallengeController {
  readonly clock: ChallengeClock;
  private readonly audioId=audioScope();
  private audioSnapshot():void {emitAudio({type:"timer",scope:this.audioId,remaining:this.clock.remaining,running:this.gate()==="play",expired:this.clock.remaining<=0});}
  private readonly update = (_t: number, dt: number) => this.tick(dt);
  private lastHud = '';
  private ending = false;
  /** Time ran out while a prediction was still being made: end as soon as it is saved. */
  private pendingEnd = false;
  onEnd: ((reason: 'time' | 'all-items') => void) | null = null;

  constructor(private readonly game: Game, private readonly store: ItemSessionStore, private readonly sessionId: string,
    private readonly encounters: ItemEncounterSystem, private readonly ui: ChallengeUi, limitSeconds = CHALLENGE_SECONDS) {
    const state = store.challenge(sessionId, limitSeconds);
    this.clock = new ChallengeClock(state, (s) => { try { store.saveChallengeTime(sessionId, s); } catch { /* storage full: keep playing */ } });
    this.clock.onWarning = (w) => ui.announce(w <= 10 ? `${w} seconds left!` : `${w} seconds left`, w <= 10);
    this.clock.onExpired = () => { this.audioSnapshot(); this.end('time'); };
    // phase 3: the round no longer ends as soon as a late decision is saved — tick() ends it once the student has
    // finished that decision's explanation (summary → clues → Continue)
    encounters.onPredictionSaved = (record) => { ui.showPoints(record.correct ? 100 : -50, record.correct); this.render(true); };
    game.updaters.add(this.update);
    // save the exact time whenever play stops (pause/menus, hidden tab, closing the page)
    this.unsub = ui.state.subscribe?.(() => { this.clock.flush(); this.audioSnapshot(); this.render(true); }) ?? null;
    if (typeof window !== 'undefined') { window.addEventListener('pagehide', this.flush); document.addEventListener('visibilitychange', this.flush); }
    this.render(true);
  }
  private readonly flush = () => {this.clock.flush();this.audioSnapshot();};
  private readonly unsub: (() => void) | null;

  get score(): ScoreSummary { return scoreFromPredictions(this.store.get(this.sessionId).predictions ?? []); }
  get ended(): boolean { return this.clock.ended || this.ending; }
  /** A decision is being made, or a saved one is being reviewed (summary → clues → Continue). */
  private get busy(): boolean { return this.encounters.predictionInFlight || this.encounters.reviewInFlight; }

  gate(): ClockGate {
    if (this.ended) return 'ended';
    const s = this.ui.state.snapshot;
    if (s.screen !== 'MAIN_GAME') return 'not-main-game';
    if (typeof document !== 'undefined' && document.hidden) return 'hidden';
    if (!s.gameplayEnabled || !this.game.isGameplayEnabled) return 'paused';
    if (this.encounters.practiceActive) return 'tutorial';   // the challenge clock starts only after the tutorial
    // Munch's decisions count as play: the displayed 3:00 is the real length of the round
    return 'play';
  }

  private tick(dt: number): void {
    const gate = this.gate();
    this.clock.tick(dt, gate);
    this.audioSnapshot();
    if (this.pendingEnd && !this.busy) this.end('time');
    this.render(false);
  }

  /** Called when every item has been completed (before the clock ran out). */
  allItemsDone(): void { if (!this.ended) this.end('all-items'); }

  private end(reason: 'time' | 'all-items'): void {
    if (this.ending) return;
    if (reason === 'time' && this.busy) {
      // let the decision under way finish (its points and records are saved once, as usual) and, if the student is
      // reviewing its clue explanation, let them finish that; nothing new can start
      if (!this.pendingEnd) { this.pendingEnd = true; this.encounters.acceptingNew = false; this.render(true); }
      return;
    }
    this.ending = true; this.pendingEnd = false;
    if(reason==='all-items')emitAudio({type:'timer-cancel',scope:this.audioId});
    emitAudio({type:'round-end',reason});
    this.clock.stop();
    if (reason === 'time') { this.encounters.setActive(false); this.game.setEncounterLocked(true); }   // stop movement, no new encounters
    this.render(true);
    this.onEnd?.(reason);
  }

  private render(force: boolean): void {
    const s = this.score; const left = this.clock.remaining;
    const gate = this.gate();
    const view: ChallengeHudView = { clock: formatClock(left), secondsLeft: Math.ceil(left - 1e-6), level: this.clock.level, running: gate === 'play', score: s.score, correct: s.correct, incorrect: s.incorrect,
      note: gate === 'tutorial' ? 'Practice' : this.pendingEnd ? 'Last item' : gate === 'play' || gate === 'ended' ? '' : 'Paused' };
    const key = `${view.clock}|${view.level}|${view.running}|${view.score}|${view.note}`;
    if (!force && key === this.lastHud) return; this.lastHud = key; this.ui.setChallengeHud(view);
  }

  dispose(): void { if(this.clock.remaining>0)emitAudio({type:"timer-cancel",scope:this.audioId}); this.clock.flush(); this.unsub?.(); if (typeof window !== 'undefined') { window.removeEventListener('pagehide', this.flush); document.removeEventListener('visibilitychange', this.flush); } this.game.updaters.delete(this.update); this.encounters.onPredictionSaved = null; this.game.setEncounterLocked(false); this.ui.setChallengeHud(null); }
}
