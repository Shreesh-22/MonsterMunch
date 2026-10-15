import * as THREE from 'three';

/** Clip names exported from Blender (characters/munch_rodin/exports/munch_rodin_gameplay_animated.glb). */
export const MUNCH_CLIPS = ['Idle', 'Walk', 'Run', 'Thinking', 'Eating', 'Happy', 'CoughPuke', 'Confused', 'Jump'] as const;
export type MunchClip = typeof MUNCH_CLIPS[number];
type Locomotion = 'Idle' | 'Walk' | 'Run';

/** Clips that loop by default. Happy loops by default but gameplay plays it once. */
const LOOPING_DEFAULT: ReadonlySet<MunchClip> = new Set<MunchClip>(['Idle', 'Walk', 'Run', 'Thinking', 'Happy']);

const FADES: Partial<Record<`${MunchClip}>${MunchClip}`, number>> = {
  'Idle>Walk': 0.2, 'Walk>Idle': 0.25, 'Walk>Run': 0.2, 'Run>Walk': 0.2, 'Idle>Run': 0.2, 'Run>Idle': 0.25,
  'Idle>Thinking': 0.25, 'Thinking>Idle': 0.25, 'Thinking>Eating': 0.25, 'Thinking>Happy': 0.25, 'Thinking>Confused': 0.25,
  'Eating>Happy': 0.25, 'Eating>CoughPuke': 0.25, 'Confused>Idle': 0.25, 'CoughPuke>Idle': 0.3, 'Happy>Idle': 0.25,
};
const DEFAULT_FADE = 0.25;

/** Locomotion hysteresis (m/s). Separate enter/exit thresholds stop Idle/Walk and Walk/Run flicker near a boundary. */
export interface LocomotionTuning { walkEnter: number; walkExit: number; runMargin: number; runExitMargin: number }
const LOCOMOTION: LocomotionTuning = { walkEnter: 0.3, walkExit: 0.12, runMargin: 0.6, runExitMargin: 0.2 };

export interface PlayOptions { loop?: boolean; fade?: number; timeScale?: number }
export type SequenceStep = MunchClip | { clip: MunchClip; loop?: boolean; /** for looping steps: seconds of animation time to hold before moving on */ duration?: number };
/** Fires once when the given clip's local time passes `time` (seconds). */
export interface ClipMarker { clip: MunchClip; time: number; run: () => void }

/**
 * Single AnimationMixer + one reusable AnimationAction per clip.
 * - Locomotion (Idle/Walk/Run) is selected from the controller's actual speed, with hysteresis.
 * - Gameplay clips are an override layer: one-shots play to completion (LoopOnce + mixer 'finished'),
 *   loops play until replaced; when the override ends the character fades back to locomotion.
 * - Sequences run one step after another on mixer time only (pause-safe: no timers).
 * - Moving the player cancels any override/sequence, so animation never blocks movement.
 */
export class MunchAnimator {
  readonly mixer: THREE.AnimationMixer;
  readonly missing: MunchClip[] = [];
  private readonly actions = new Map<MunchClip, THREE.AnimationAction>();
  private current: MunchClip | null = null;
  private currentLoop = true;
  private locomotion: Locomotion = 'Idle';
  private override: { clip: MunchClip; loop: boolean } | null = null;
  private seq: { steps: SequenceStep[]; index: number; hold: number; resolve: (done: boolean) => void } | null = null;
  private pendingOnce: { action: THREE.AnimationAction; resolve: (done: boolean) => void } | null = null;
  private markers: (ClipMarker & { fired: boolean; action: THREE.AnimationAction })[] = [];
  private cleanups: (() => void)[] = [];
  /** Called whenever the playing clip changes (debug panel, tests). */
  onChange: (clip: MunchClip, loop: boolean) => void = () => {};

  constructor(root: THREE.Object3D, clips: readonly THREE.AnimationClip[], private readonly tuning: LocomotionTuning = LOCOMOTION) {
    this.mixer = new THREE.AnimationMixer(root);
    for (const name of MUNCH_CLIPS) {
      const clip = clips.find((c) => c.name === name);
      if (!clip) { this.missing.push(name); continue; }
      this.actions.set(name, this.mixer.clipAction(clip));
    }
    if (this.missing.length) console.warn(`[Munch] missing animation clip(s): ${this.missing.join(', ')} — falling back to Idle.`);
    this.mixer.addEventListener('finished', (e) => this.onFinished((e as unknown as { action: THREE.AnimationAction }).action));
    this.play('Idle', { loop: true, fade: 0 });
  }

  get clip(): MunchClip | null { return this.current; }
  get looping(): boolean { return this.currentLoop; }
  get busy(): boolean { return !!this.override; }
  has(clip: MunchClip): boolean { return this.actions.has(clip); }
  duration(clip: MunchClip): number { return this.actions.get(clip)?.getClip().duration ?? 0; }
  isLoopingByDefault(clip: MunchClip): boolean { return LOOPING_DEFAULT.has(clip); }
  action(clip: MunchClip): THREE.AnimationAction | undefined { return this.actions.get(clip); }

  /** Core transition. A no-op if the clip is already playing with the same loop mode (never restarts every frame). */
  private play(clip: MunchClip, opts: PlayOptions = {}): THREE.AnimationAction | null {
    let name = clip;
    if (!this.actions.has(name)) { if (!this.actions.has('Idle')) return null; name = 'Idle'; }
    const loop = opts.loop ?? LOOPING_DEFAULT.has(name);
    const action = this.actions.get(name)!;
    if (opts.timeScale !== undefined) action.timeScale = opts.timeScale;
    if (this.current === name && this.currentLoop === loop && action.isRunning()) return action;
    const prev = this.current ? this.actions.get(this.current) : undefined;
    const fade = opts.fade ?? (this.current ? FADES[`${this.current}>${name}`] ?? DEFAULT_FADE : 0);
    action.reset();
    action.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
    action.clampWhenFinished = !loop;
    action.setEffectiveWeight(1);
    if (opts.timeScale === undefined) action.timeScale = 1;
    action.play();
    if (prev && prev !== action) { if (fade > 0) prev.crossFadeTo(action, fade, false); else prev.stop(); }
    else if (fade > 0) action.fadeIn(fade);
    this.current = name; this.currentLoop = loop;
    this.onChange(name, loop);
    return action;
  }

  /** Called every frame by the character with the controller's real ground speed (m/s). */
  updateLocomotion(speed: number, walkSpeed: number): void {
    const t = this.tuning;
    let next: Locomotion = this.locomotion;
    if (this.locomotion === 'Idle') { if (speed > t.walkEnter) next = speed > walkSpeed + t.runMargin ? 'Run' : 'Walk'; }
    else if (speed < t.walkExit) next = 'Idle';
    else if (this.locomotion === 'Walk' && speed > walkSpeed + t.runMargin) next = 'Run';
    else if (this.locomotion === 'Run' && speed < walkSpeed + t.runExitMargin) next = 'Walk';
    this.locomotion = next;
    if (next !== 'Idle' && this.override) this.cancel(); // moving always wins over gameplay/preview clips
    if (this.override) return;
    // The game moves Munch at city-scale speeds (4–7 m/s), far faster than his short stride, so the cycles are
    // sped up within a believable range instead of matching foot speed exactly (see documentation).
    const scale = next === 'Walk' ? THREE.MathUtils.clamp(1.15 + speed / walkSpeed * 0.55, 1.2, 1.75)
      : next === 'Run' ? THREE.MathUtils.clamp(0.9 + speed / (walkSpeed * 1.75) * 0.55, 1.15, 1.5) : 1;
    this.play(next, { loop: true, timeScale: scale });
  }

  /** Play a gameplay/preview clip. Resolves true when a one-shot completes, false if it was interrupted.
   *  Looping clips resolve immediately (they continue until something else plays). */
  playClip(clip: MunchClip, opts: PlayOptions = {}): Promise<boolean> {
    this.finishPending(false);
    const loop = opts.loop ?? LOOPING_DEFAULT.has(clip);
    this.override = { clip, loop };
    const action = this.play(clip, { ...opts, loop });
    if (!action || loop) return Promise.resolve(true);
    return new Promise((resolve) => { this.pendingOnce = { action, resolve }; });
  }

  /** Play steps in order; one-shots run to completion, looping steps hold for `duration` seconds (default: one cycle). */
  sequence(steps: readonly SequenceStep[]): Promise<boolean> {
    this.cancel();
    return new Promise((resolve) => { this.seq = { steps: [...steps], index: -1, hold: 0, resolve }; this.nextStep(); });
  }

  /** Register a one-time callback at a clip time (e.g. grab/consume an item during Eating) and a cleanup that runs
   *  if the clip is interrupted or finishes. */
  addMarker(marker: ClipMarker): void {
    const action = this.actions.get(marker.clip); if (!action) return;
    this.markers.push({ ...marker, fired: false, action });
  }
  addCleanup(fn: () => void): void { this.cleanups.push(fn); }

  /** Stop any gameplay clip/sequence and fade back to locomotion. */
  cancel(): void {
    const seq = this.seq; this.seq = null;
    this.finishPending(false);
    this.override = null;
    this.runCleanups();
    seq?.resolve(false);
    this.play(this.locomotion, { loop: true });
  }

  /** Hard stop for the debug panel: freezes on the current frame until something else plays. */
  stopAll(): void { this.cancel(); this.mixer.stopAllAction(); this.current = null; }
  returnToIdle(): void { this.cancel(); this.locomotion = 'Idle'; this.play('Idle', { loop: true }); }

  update(dt: number): void {
    this.mixer.update(dt);
    if (this.markers.length) {
      for (const m of this.markers) if (!m.fired && m.action.isRunning() && m.action.time >= m.time) { m.fired = true; m.run(); }
    }
    const s = this.seq;
    if (s && s.hold > 0) { s.hold -= dt; if (s.hold <= 0) this.nextStep(); }
  }

  private nextStep(): void {
    const s = this.seq; if (!s) return;
    s.index++;
    if (s.index >= s.steps.length) { this.seq = null; this.override = null; this.runCleanups(); this.play(this.locomotion, { loop: true }); s.resolve(true); return; }
    const step = s.steps[s.index];
    const clip = typeof step === 'string' ? step : step.clip;
    const loop = typeof step === 'string' ? false : step.loop ?? false;   // inside a sequence, clips play once unless asked
    s.hold = 0;
    if (loop) {
      void this.playClip(clip, { loop: true });
      s.hold = (typeof step === 'object' && step.duration) || this.duration(clip) || 1;
    } else {
      void this.playClip(clip, { loop: false }).then((done) => { if (done && this.seq === s) this.nextStep(); });
    }
  }

  private onFinished(action: THREE.AnimationAction): void {
    const p = this.pendingOnce;
    if (!p || p.action !== action) return;
    this.pendingOnce = null;
    this.clearMarkers(action);
    if (!this.seq) { this.override = null; this.runCleanups(); this.play(this.locomotion, { loop: true }); }
    p.resolve(true);
  }

  private finishPending(done: boolean): void {
    const p = this.pendingOnce; this.pendingOnce = null;
    if (p) { this.clearMarkers(p.action); p.resolve(done); }
  }
  private clearMarkers(action: THREE.AnimationAction): void { this.markers = this.markers.filter((m) => m.action !== action); }
  private runCleanups(): void { const c = this.cleanups; this.cleanups = []; for (const fn of c) fn(); }

  dispose(): void { this.cancel(); this.mixer.stopAllAction(); this.mixer.uncacheRoot(this.mixer.getRoot()); }
}
