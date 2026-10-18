import { Tutorial, type TutorialStep } from '../ui/arcade';
import type { Game } from '../core/Game';
import type { ResearchRecorder } from '../research/ResearchRecorder';
import type { ItemEncounterSystem, PracticeEvent } from './ItemEncounterSystem';
import type { ItemSessionStore } from './ItemSessionStore';
import type { ItemId } from './types';

/** The five post-training steps (package Tutorial cards, game copy). Cards sit clear of the minimap, HUD and prompt. */
export const GAMEPLAY_TUTORIAL_STEPS: TutorialStep[] = [
  { id: 'move', title: 'MOVE', sub: 'Walk Munch with W A S D or the arrow keys', icon: 'move', keys: ['W', 'A', 'S', 'D'], position: 'bottom' },
  { id: 'arrows', title: 'FOLLOW THE ARROWS', sub: 'The glowing arrows lead to a practice item', icon: 'arrow', position: 'bottom' },
  { id: 'space', title: 'PRESS SPACE', sub: 'Show the item to Munch', icon: 'space', keys: ['SPACE'], position: 'bottom' },
  { id: 'think', title: 'WATCH MUNCH THINK', sub: 'See how Munch makes a choice!', icon: 'brain', position: 'bottom' },
  { id: 'clues', title: 'SEE THE CLUES', sub: 'Press Space to see how Munch compared them', icon: 'compare', keys: ['SPACE'], position: 'bottom' },
  { id: 'ready', title: "YOU'RE READY!", sub: 'Press Space to start!', icon: 'correct', position: 'bottom' },
];
const ORDER = GAMEPLAY_TUTORIAL_STEPS.map((s) => s.id);
const MOVE_METRES = 1.5;
/** If the practice item never appears (model failed to load), the tutorial ends itself instead of getting stuck. */
const PRACTICE_LOAD_TIMEOUT_S = 12;

/**
 * Interactive gameplay tutorial shown once, after the Training Lab and before the 80-second challenge.
 * Every step advances from a REAL event: Munch actually moves, the student reaches the practice item by following
 * the cyan guide, presses Space, and watches the real KNN visualization of a real prediction.
 *
 * The practice encounter uses one of the student's own training items, so none of the 23 challenge items is
 * consumed. Nothing about it is saved as an encounter or prediction, it scores no points, and the challenge
 * clock does not run (ChallengeController's 'tutorial' gate). Research gets only `ui_action` tutorial events.
 */
export class GameplayTutorial {
  readonly ui: Tutorial;
  private reached = -1;           // highest completed step index
  private start = { x: 0, z: 0 };
  private started = false;
  private finished = false;
  private waited = 0;
  private readonly update = (_t: number, dt: number) => this.tick(dt);
  private readonly keys = (e: KeyboardEvent, down: boolean) => {
    const k = e.code === 'Space' ? 'SPACE' : e.code.startsWith('Key') ? e.code.slice(3) : e.code === 'ArrowUp' ? 'W' : e.code === 'ArrowLeft' ? 'A' : e.code === 'ArrowDown' ? 'S' : e.code === 'ArrowRight' ? 'D' : '';
    if (k) this.ui.pressKey(k, down);
  };
  private readonly keydown = (e: KeyboardEvent) => this.keys(e, true);
  private readonly keyup = (e: KeyboardEvent) => this.keys(e, false);
  onFinish: ((how: 'completed' | 'skipped' | 'unavailable') => void) | null = null;

  constructor(private readonly game: Game, private readonly encounters: ItemEncounterSystem, private readonly store: ItemSessionStore,
    private readonly sessionId: string, host: HTMLElement, private readonly practiceItem: ItemId, private readonly research?: ResearchRecorder) {
    this.ui = new Tutorial({ steps: GAMEPLAY_TUTORIAL_STEPS, activeStep: null, showProgress: true, showSkip: true, skipLabel: 'Skip Tutorial', onSkip: () => this.finish('skipped') });
    this.ui.mount(host);
    this.ui.root.classList.add('mmc-gameplay-tutorial');
  }

  /** Show the first card and place the practice item. */
  begin(): void {
    if (this.started) return; this.started = true;
    const pose = this.game.playerPose; this.start = { x: pose?.position.x ?? 0, z: pose?.position.z ?? 0 };
    this.encounters.onPractice = (e) => this.onPractice(e);
    if (!this.encounters.startPractice(this.practiceItem)) { this.finish('unavailable'); return; }
    this.game.updaters.add(this.update);
    window.addEventListener('keydown', this.keydown); window.addEventListener('keyup', this.keyup);
    this.research?.record(this.sessionId, 'ui_action', { metadata: { action: 'tutorial_started', practiceItem: this.practiceItem }, dedupeKey: 'tutorial:started' });
    this.show('move');
  }

  get activeStep(): string | null { return this.finished ? null : (ORDER[this.reached + 1] ?? null); }
  get isFinished(): boolean { return this.finished; }

  private show(step: string | null): void { this.ui.update({ activeStep: step }); }
  /** Mark every step up to `step` as done (events can arrive out of order, e.g. Space before the arrows card). */
  private reach(step: string): void {
    const idx = ORDER.indexOf(step); if (idx <= this.reached || this.finished) return;
    for (let i = this.reached + 1; i <= idx; i++) this.research?.record(this.sessionId, 'ui_action', { metadata: { action: 'tutorial_step', step: ORDER[i] }, dedupeKey: `tutorial:step:${ORDER[i]}` });
    this.reached = idx;
    const next = ORDER[idx + 1] ?? null;
    this.ui.root.querySelector('.mm-tut__card')?.classList.add('is-success');
    window.setTimeout(() => { if (!this.finished && this.activeStep === next) this.show(next); }, 350);
  }

  private tick(dt: number): void {
    if (this.finished || !this.game.isGameplayEnabled) return;
    const pose = this.game.playerPose;
    if (pose && this.reached < 0 && Math.hypot(pose.position.x - this.start.x, pose.position.z - this.start.z) > MOVE_METRES) this.reach('move');
    if (!this.encounters.activeItems.some((a) => a.loaded) && this.encounters.interactionState === 'idle') {
      this.waited += dt; if (this.waited > PRACTICE_LOAD_TIMEOUT_S && this.reached < ORDER.indexOf('space')) this.finish('unavailable');
    } else this.waited = 0;
  }

  /** Only the card for what is happening NOW: "YOU'RE READY!" appears only after the clue explanation was completed,
   *  and never while the decision (or its replay) is playing. */
  private onPractice(e: PracticeEvent): void {
    if (this.finished) return;
    const at = (id: string) => ORDER.indexOf(id);
    if (e === 'noticed') { this.reach('move'); this.reach('arrows'); }
    else if (e === 'inspect') { this.reach('arrows'); this.reach('space'); }
    else if (e === 'visualizing') { this.reach('space'); this.show('think'); }
    else if (e === 'replay') this.show('think');
    else if (e === 'explaining') { if (this.reached >= at('clues')) this.show('ready'); else if (this.reached >= at('think')) this.show('clues'); else this.reach('think'); }
    else if (e === 'reviewed') { this.reach('think'); this.reach('clues'); }
    else if (e === 'done') { this.reach('think'); this.reach('clues'); this.reach('ready'); this.finish('completed'); }
  }

  /** Finish once: remove the practice item, start normal spawning (and with it the clock), remember for this session. */
  finish(how: 'completed' | 'skipped' | 'unavailable'): void {
    if (this.finished) return; this.finished = true;
    this.game.updaters.delete(this.update);
    window.removeEventListener('keydown', this.keydown); window.removeEventListener('keyup', this.keyup);
    if (this.encounters.onPractice) this.encounters.onPractice = null;
    this.encounters.endPractice();
    try { this.store.setTutorialDone(this.sessionId, how); } catch { /* storage full: tutorial may show again next time */ }
    this.research?.record(this.sessionId, 'ui_action', { metadata: { action: `tutorial_${how}`, stepsCompleted: this.reached + 1 }, dedupeKey: 'tutorial:end' });
    this.ui.destroy();
    this.onFinish?.(how);
  }

  /** Torn down with the round (e.g. leaving the game mid-tutorial): nothing is marked done, so it shows again. */
  dispose(): void {
    if (this.finished) return; this.finished = true;
    this.game.updaters.delete(this.update);
    window.removeEventListener('keydown', this.keydown); window.removeEventListener('keyup', this.keyup);
    this.ui.destroy();
  }
}
