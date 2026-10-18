import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { CharacterAnimations, CharacterClip, CharacterView } from './Character';
import { MunchAnimator, type MunchClip, type SequenceStep } from './MunchAnimator';
import { HandAttachment, type GripOptions } from './HandAttachment';

/** Final Rodin Munch (30k tris, 24 bones, 9 clips). Source: characters/munch_rodin/exports/munch_rodin_gameplay_animated.glb */
export const MUNCH_GLB_URL = `${import.meta.env.BASE_URL}assets/characters/munch/munch_rodin_gameplay_animated.glb`;

/** Eating timing from the Blender animation report: item in the robotic hand 0.33 s – 1.20 s. */
export const EATING_GRAB_TIME = 0.33;
export const EATING_CONSUME_TIME = 1.2;
/** Default grip in hand.L local space (bone points down the forearm toward the fingers). */
export const DEFAULT_GRIP: GripOptions = { offset: [0, 0.11, 0.03], rotation: [0, 0, 0], fitSize: 0.16 };

/** Authored height of the GLB (metres) and the visual scale presets. Scale is visual only: the controller,
 *  collision radius, speeds and camera are unchanged. */
export const MUNCH_BASE_HEIGHT = 1.45;
/** 1.5 ≈ 2.18 m tall: 50% of the previous 3.0× default (≈4.35 m), which looked too big next to houses, roads and
 *  items (Warm Arcade UX polish, Oct 2026). Visual only; see documentation/WARM_ARCADE_UX_POLISH.md. */
export const MUNCH_DEFAULT_SCALE = 1.5;
export const MUNCH_SCALE_PRESETS = [1.5, 3.0, 3.75, 4.5] as const;

export interface EatOptions { item?: THREE.Object3D; grip?: GripOptions; onConsumed?: (item: THREE.Object3D) => void }

/**
 * The playable Munch. A visual child of the player entity only: PlayerController stays authoritative for
 * position, heading, collision and camera; this class never moves the root (all clips are in place).
 */
export class MunchCharacter implements CharacterView, CharacterAnimations {
  readonly object = new THREE.Group();
  readonly model: THREE.Object3D;
  readonly animator: MunchAnimator;
  readonly hand: HandAttachment | null;
  private readonly materials: THREE.MeshStandardMaterial[] = [];
  private envTarget: THREE.WebGLRenderTarget | null = null;
  private walkSpeed = 4;
  private night = -1;
  private visualScale = 1;

  private constructor(gltf: { scene: THREE.Object3D; animations: THREE.AnimationClip[] }, renderer: THREE.WebGLRenderer, castShadow: boolean) {
    this.object.name = 'PlayerMunch';
    this.model = gltf.scene;
    this.model.name = 'MunchModel';
    // Orientation/scale live on this parent so the asset is never edited: the GLB is authored 1.45 m tall,
    // feet at y = 0, facing +Z — the same convention PlayerController uses (heading 0 = +Z).
    this.object.add(this.model);
    this.model.traverse((o) => {
      const mesh = o as THREE.SkinnedMesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = castShadow;
      mesh.receiveShadow = false;
      mesh.frustumCulled = false; // one character; avoids culling raised arms with a bind-pose bounding sphere
      for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
        if ((m as THREE.MeshStandardMaterial).isMeshStandardMaterial && !this.materials.includes(m as THREE.MeshStandardMaterial)) this.materials.push(m as THREE.MeshStandardMaterial);
      }
    });
    // The city has no environment map. Give only Munch's own material a small neutral room reflection so
    // metal reads as metal; scene lighting/background are untouched.
    const pmrem = new THREE.PMREMGenerator(renderer);
    this.envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    pmrem.dispose();
    for (const m of this.materials) { m.envMap = this.envTarget.texture; m.needsUpdate = true; }
    this.setLighting(0);
    this.setScale(MUNCH_DEFAULT_SCALE);
    this.animator = new MunchAnimator(this.model, gltf.animations);
    let bone: THREE.Bone | undefined;
    this.model.traverse((o) => { if (!bone && (o as THREE.Bone).isBone && (o.name === 'hand.L' || o.name === 'handL')) bone = o as THREE.Bone; });
    if (!bone) console.warn('[Munch] hand.L bone not found — item attachment disabled.');
    this.hand = bone ? new HandAttachment(bone) : null;
  }

  /** Load once per Game (quality changes rebuild the whole scene by design). */
  static async load(renderer: THREE.WebGLRenderer, castShadow: boolean, url = MUNCH_GLB_URL): Promise<MunchCharacter> {
    const gltf = await new GLTFLoader().loadAsync(url);
    return new MunchCharacter(gltf, renderer, castShadow);
  }

  // ---------------------------------------------------------------- CharacterView (driven by PlayerController)
  /** PlayerController requests idle/walk/run every frame; locomotion is chosen from real speed with hysteresis in update(). */
  play(_clip: CharacterClip): void { /* intentionally speed-driven, see update() */ }

  update(dt: number, speed: number): void {
    this.animator.updateLocomotion(speed, this.walkSpeed);
    this.animator.update(dt);
  }

  setMovementConfig(walkSpeed: number): void { this.walkSpeed = walkSpeed; }

  /** Day/night: dim the reflection with the sun so Munch doesn't look lit at night; the eye glow stays. */
  setLighting(night: number): void {
    const n = Math.round(night * 50) / 50; if (n === this.night) return; this.night = n;
    for (const m of this.materials) { m.envMapIntensity = 0.55 * (1 - n) + 0.12 * n; m.emissiveIntensity = 1.0 + 0.4 * n; }
  }

  /** Uniform visual scale on the model node. The GLB origin is between the feet, so scaling keeps the feet on
   *  the ground and the player pivot unchanged; skeleton, skinning and clips are untouched. */
  setScale(scale: number): void {
    const s = THREE.MathUtils.clamp(scale, 0.5, 4.5);
    this.visualScale = s;
    this.model.scale.setScalar(s);
    this.model.updateMatrixWorld(true);
  }
  get scale(): number { return this.visualScale; }
  get height(): number { return MUNCH_BASE_HEIGHT * this.visualScale; }

  // ---------------------------------------------------------------- gameplay animation API
  get currentClip(): MunchClip | null { return this.animator.clip; }
  playIdle(): void { this.animator.returnToIdle(); }
  playThinking(): Promise<boolean> { return this.animator.playClip('Thinking', { loop: true }); }
  playEating(opts: EatOptions = {}): Promise<boolean> { this.prepareEating(opts); return this.animator.playClip('Eating', { loop: false }); }
  playHappy(opts: { loop?: boolean } = {}): Promise<boolean> { return this.animator.playClip('Happy', { loop: opts.loop ?? false }); }
  playCoughPuke(): Promise<boolean> { return this.animator.playClip('CoughPuke', { loop: false }); }
  playConfused(): Promise<boolean> { return this.animator.playClip('Confused', { loop: false }); }
  playSequence(steps: readonly SequenceStep[]): Promise<boolean> { return this.animator.sequence(steps); }
  stopAnimation(): void { this.animator.cancel(); }

  /** The four decision outcomes (animation only — no scoring, data or ML). `think` = seconds of Thinking first. */
  playOutcome(outcome: 'correct-eat' | 'incorrect-eat' | 'correct-reject' | 'incorrect-reject', opts: EatOptions & { think?: number } = {}): Promise<boolean> {
    const think: SequenceStep = { clip: 'Thinking', loop: true, duration: opts.think ?? 2 };
    const steps: SequenceStep[] = outcome === 'correct-eat' ? [think, 'Eating', 'Happy']
      : outcome === 'incorrect-eat' ? [think, 'Eating', 'CoughPuke']
      : outcome === 'correct-reject' ? [think, 'Happy'] : [think, 'Confused'];
    const done = this.animator.sequence(steps);
    if (steps.includes('Eating')) this.prepareEating(opts);
    return done;
  }

  /** Grab the item at 0.33 s and consume it at 1.20 s of Eating; always released if Eating is interrupted. */
  private prepareEating(opts: EatOptions): void {
    const item = opts.item; const hand = this.hand;
    if (!item || !hand) return;
    // default grip size follows Munch's visual scale (offsets are in bone space and scale with him automatically)
    const grip = opts.grip ?? { ...DEFAULT_GRIP, fitSize: (DEFAULT_GRIP.fitSize ?? 0.16) * this.visualScale };
    this.animator.addMarker({ clip: 'Eating', time: EATING_GRAB_TIME, run: () => hand.attach(item, grip) });
    this.animator.addMarker({ clip: 'Eating', time: EATING_CONSUME_TIME, run: () => { if (hand.item === item) { hand.consume(); opts.onConsumed?.(item); } } });
    this.animator.addCleanup(() => { if (hand.item === item) hand.release(); });
  }

  dispose(): void {
    this.hand?.release();
    this.animator.dispose();
    this.envTarget?.dispose(); this.envTarget = null;
    this.model.traverse((o) => {
      const mesh = o as THREE.Mesh; if (!mesh.isMesh) return;
      mesh.geometry.dispose();
      for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
        for (const tex of Object.values(m)) if ((tex as THREE.Texture)?.isTexture) (tex as THREE.Texture).dispose();
        m.dispose();
      }
    });
  }
}
