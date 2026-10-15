import * as THREE from 'three';

/**
 * Animation clip names the final Munch rig will provide (Three.js AnimationMixer clip names).
 * The placeholder implements the same interface so gameplay code never depends on it.
 */
export type CharacterClip =
  | 'idle' | 'walk' | 'run' | 'turn' | 'eat' | 'reject' | 'think'
  | 'growl' | 'happy' | 'confused' | 'celebrate';

export interface CharacterView {
  readonly object: THREE.Object3D;
  /** Request a clip; implementations cross-fade if they support it. */
  play(clip: CharacterClip, opts?: { loop?: boolean; fade?: number }): void;
  update(dt: number, speed: number): void;
  dispose(): void;
  /** Optional: 0 = day, 1 = night (lets a character dim its own reflections). */
  setLighting?(night: number): void;
  /** Optional: the controller's walk speed, for locomotion animation thresholds. */
  setMovementConfig?(walkSpeed: number): void;
}

type Outcome = 'correct-eat' | 'incorrect-eat' | 'correct-reject' | 'incorrect-reject';
/** Gameplay animation API (implemented by MunchCharacter; a safe no-op for the placeholder). Promises resolve
 *  true when a one-shot/sequence completes and false if it was interrupted (e.g. the player moved). */
export interface CharacterAnimations {
  readonly currentClip: string | null;
  playIdle(): void;
  playThinking(): Promise<boolean>;
  playEating(opts?: { item?: THREE.Object3D; onConsumed?: (item: THREE.Object3D) => void }): Promise<boolean>;
  playHappy(opts?: { loop?: boolean }): Promise<boolean>;
  playCoughPuke(): Promise<boolean>;
  playConfused(): Promise<boolean>;
  playOutcome(outcome: Outcome, opts?: { item?: THREE.Object3D; think?: number }): Promise<boolean>;
  stopAnimation(): void;
}

/** Fallback when the Munch GLB cannot load: same API, no animation, never throws. */
export const NO_ANIMATIONS: CharacterAnimations = {
  currentClip: null,
  playIdle() {}, stopAnimation() {},
  playThinking: async () => true, playEating: async () => true, playHappy: async () => true,
  playCoughPuke: async () => true, playConfused: async () => true, playOutcome: async () => true,
};

/** Temporary capsule placeholder (NOT Munch). */
export class PlaceholderCharacter implements CharacterView {
  readonly object = new THREE.Group();
  private body: THREE.Mesh;
  private bobT = 0;
  private current: CharacterClip = 'idle';

  constructor() {
    const mat = new THREE.MeshLambertMaterial({ color: 0x7a4fd6 });
    this.body = new THREE.Mesh(new THREE.CapsuleGeometry(0.35, 0.6, 4, 12), mat);
    this.body.position.y = 0.65;
    this.body.castShadow = true;
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const eyes = new THREE.Group();
    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), eyeMat);
      eye.position.set(s * 0.13, 0.95, 0.3);
      eyes.add(eye);
    }
    const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.42, 20).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.25, depthWrite: false }));
    shadow.position.y = 0.03;
    this.object.add(this.body, eyes, shadow);
    this.object.name = 'PlayerPlaceholder';
  }

  play(clip: CharacterClip): void { this.current = clip; }

  update(dt: number, speed: number): void {
    this.bobT += dt * (2 + speed * 2.2);
    const moving = this.current === 'walk' || this.current === 'run';
    this.body.position.y = 0.65 + (moving ? Math.abs(Math.sin(this.bobT)) * 0.08 : Math.sin(this.bobT * 0.5) * 0.02);
  }

  dispose(): void {
    this.object.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); }
    });
  }
}
