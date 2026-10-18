import * as THREE from 'three';

/**
 * Cinematic "decision" camera (Oct 2026). When Munch inspects an item the view travels from the isometric gameplay
 * camera to a low, frontal close-up of Munch, and back again when the decision (and its required clue review) ends.
 *
 * How it stays seamless: the gameplay camera is orthographic. At the start of the move a perspective camera is put
 * very far away along the same isometric direction with a tiny field of view that frames exactly the same visible
 * height, so the switch is invisible. From there the camera's yaw and pitch are interpolated separately (never through
 * straight-down, so no roll or flip), distance and visible height shrink geometrically, and the field of view is
 * derived from both — the camera genuinely moves through the world rather than zooming. The return is the same path
 * in reverse, ending on the orthographic framing, where the orthographic camera takes over again.
 *
 * The gameplay (orthographic) camera is never modified, so zoom, follow and movement controls are exactly as before.
 */
export interface CinematicFocus {
  /** Munch's feet (world). */
  position: Readonly<THREE.Vector3>;
  /** Munch's heading (radians, 0 = facing +Z, the PlayerController convention). */
  heading: number;
  /** Munch's height in metres (frames face + upper body). */
  height: number;
}
interface Pose { yaw: number; pitch: number; dist: number; visH: number; target: THREE.Vector3 }

export class CinematicCamera {
  /** Seconds for the move in and the move out (spec: about 0.8–1.2 s). */
  static readonly DURATION = 1.0;
  /** Close-up framing. */
  static readonly DIST = 12; static readonly PITCH = THREE.MathUtils.degToRad(10); static readonly VIS_H = 1.3; static readonly LOOK_AT = 0.6;
  /** Far start distance for the orthographic match (perspective ≈ orthographic at this range). */
  static readonly FAR_START = 420;
  readonly camera = new THREE.PerspectiveCamera(10, 1, 0.5, 900);
  private phase: 'off' | 'in' | 'hold' | 'out' = 'off';
  private t = 0;
  private from: Pose | null = null;
  private to: Pose | null = null;
  private readonly ray = new THREE.Raycaster();
  private readonly v = new THREE.Vector3();
  private readonly v2 = new THREE.Vector3();
  /** Diagnostics for tests: the yaw offset picked to avoid scenery (0 = straight in front). */
  lastYawOffset = 0;
  lastClearDistance = Infinity;

  constructor(private readonly isoDir: Readonly<THREE.Vector3>) { this.camera.name = 'CinematicCamera'; }

  /** True while the cinematic camera (not the gameplay camera) is the one being rendered. */
  get active(): boolean { return this.phase !== 'off'; }
  /** True while moving in or out (the KNN bubble waits for the move in to finish). */
  get moving(): boolean { return this.phase === 'in' || this.phase === 'out'; }
  get state(): 'off' | 'in' | 'hold' | 'out' { return this.phase; }
  get progress(): number { return this.t; }

  /** Start (or keep) the move in. Calling again while already in/holding does nothing (no stacking). */
  enter(focus: CinematicFocus, ortho: THREE.OrthographicCamera, orthoTarget: Readonly<THREE.Vector3>, aspect: number, occluders: THREE.Object3D[], ignore: (o: THREE.Object3D) => boolean): void {
    if (this.phase === 'in' || this.phase === 'hold') return;
    const start = this.phase === 'out' && this.from && this.to ? this.current() : this.orthoPose(ortho, orthoTarget);
    this.from = start; this.to = this.closeUp(focus, aspect, occluders, ignore);
    this.phase = 'in'; this.t = 0;
  }
  /** Start the move back to the gameplay camera. Does nothing when already off or leaving. */
  exit(ortho: THREE.OrthographicCamera, orthoTarget: Readonly<THREE.Vector3>): void {
    if (this.phase === 'off' || this.phase === 'out') return;
    this.from = this.current(); this.to = this.orthoPose(ortho, orthoTarget);
    this.phase = 'out'; this.t = 0;
  }
  /** Immediately back to the gameplay camera (new session, Play Again, dispose). */
  reset(): void { this.phase = 'off'; this.t = 0; this.from = this.to = null; }

  /** Advance and pose the perspective camera. `orthoTarget` keeps the return path aimed at the live follow target. */
  update(dt: number, ortho: THREE.OrthographicCamera, orthoTarget: Readonly<THREE.Vector3>, aspect: number): void {
    if (this.phase === 'off' || !this.from || !this.to) return;
    if (this.phase === 'out') this.to = this.orthoPose(ortho, orthoTarget);
    if (this.phase !== 'hold') {
      this.t = Math.min(1, this.t + dt / CinematicCamera.DURATION);
      if (this.t >= 1) { if (this.phase === 'in') this.phase = 'hold'; else { this.reset(); return; } }
    }
    this.apply(this.phase === 'hold' ? this.to : this.blend(ease(this.t)), aspect);
  }

  // ---------------------------------------------------------------------------------------------------------------
  private current(): Pose { return this.phase === 'hold' || !this.from ? clonePose(this.to!) : this.blend(ease(this.t)); }

  /** The perspective pose that frames exactly what the orthographic gameplay camera shows. */
  private orthoPose(ortho: THREE.OrthographicCamera, target: Readonly<THREE.Vector3>): Pose {
    const d = this.isoDir;
    return { yaw: Math.atan2(d.x, d.z), pitch: Math.asin(THREE.MathUtils.clamp(d.y, -1, 1)), dist: CinematicCamera.FAR_START, visH: (ortho.top - ortho.bottom) / ortho.zoom, target: target.clone() };
  }

  /** Low, frontal close-up of Munch: in front of him (along his heading), looking back at his face. */
  private closeUp(f: CinematicFocus, aspect: number, occluders: THREE.Object3D[], ignore: (o: THREE.Object3D) => boolean): Pose {
    const H = Math.max(0.5, f.height), eye = this.v.set(f.position.x, f.position.y + H * CinematicCamera.LOOK_AT, f.position.z);
    const pitch = CinematicCamera.PITCH, minDist = Math.max(3.2, H * 0.9);
    // try straight in front first, then progressively wider angles; keep the first one with a clear line of sight
    let best = { off: 0, clear: -1 };
    for (const off of [0, 25, -25, 50, -50, 80, -80].map(THREE.MathUtils.degToRad)) {
      const yaw = f.heading + off, dir = this.v2.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
      const clear = this.clearance(eye, dir, CinematicCamera.DIST + 1, occluders, ignore);
      if (clear >= CinematicCamera.DIST + 1) { best = { off, clear }; break; }
      if (clear > best.clear) best = { off, clear };
    }
    this.lastYawOffset = best.off; this.lastClearDistance = best.clear;
    const dist = Math.max(minDist, Math.min(CinematicCamera.DIST, best.clear - 0.8));
    const visH = H * CinematicCamera.VIS_H * (dist / CinematicCamera.DIST);
    const yaw = f.heading + best.off;
    // put Munch slightly left of centre on wide screens (the thought bubble sits on the right)
    const side = aspect > 1.1 ? visH * aspect * 0.16 : 0;
    const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));   // screen-right when looking back along -dir (look × up)
    const target = eye.clone().addScaledVector(right, side);
    return { yaw, pitch, dist, visH, target };
  }

  /** Distance from `from` along `dir` to the first solid, visible mesh (Infinity if none within `max`). */
  private clearance(from: THREE.Vector3, dir: THREE.Vector3, max: number, occluders: THREE.Object3D[], ignore: (o: THREE.Object3D) => boolean): number {
    if (!occluders.length) return Infinity;
    this.ray.set(from, dir); this.ray.near = 0.6; this.ray.far = max; this.ray.camera = this.camera;   // sprites need a camera
    let hits: THREE.Intersection[] = [];
    try { hits = this.ray.intersectObjects(occluders, true); } catch { return Infinity; }   // never let a pick error block the camera
    for (const h of hits) {
      let o: THREE.Object3D | null = h.object, skip = false;
      for (; o; o = o.parent) if (!o.visible || ignore(o)) { skip = true; break; }
      const m = (h.object as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      const mat = Array.isArray(m) ? m[0] : m;
      if (skip || !mat || (mat.transparent && mat.opacity < 0.5) || (h.object as THREE.Mesh).isMesh !== true) continue;
      return h.distance;
    }
    return Infinity;
  }

  private blend(t: number): Pose {
    const a = this.from!, b = this.to!;
    let dy = b.yaw - a.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));   // shortest way round
    return {
      // pitch eases late: the camera stays high over the rooftops and drops to eye level near the end (no flying through buildings)
      yaw: a.yaw + dy * t, pitch: a.pitch + (b.pitch - a.pitch) * (a.pitch > b.pitch ? Math.pow(t, 2.5) : 1 - Math.pow(1 - t, 2.5)),
      dist: a.dist * Math.pow(b.dist / a.dist, t), visH: a.visH * Math.pow(b.visH / a.visH, t),
      target: a.target.clone().lerp(b.target, t),
    };
  }
  private apply(p: Pose, aspect: number): void {
    const c = this.camera, cp = Math.cos(p.pitch);
    c.position.set(p.target.x + Math.sin(p.yaw) * cp * p.dist, p.target.y + Math.sin(p.pitch) * p.dist, p.target.z + Math.cos(p.yaw) * cp * p.dist);
    c.up.set(0, 1, 0); c.lookAt(p.target);
    c.fov = THREE.MathUtils.radToDeg(2 * Math.atan(p.visH / (2 * p.dist)));
    c.aspect = aspect; c.near = Math.max(0.1, p.dist * 0.05); c.far = p.dist + 600;
    c.updateProjectionMatrix(); c.updateMatrixWorld(true);
  }
}

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);   // ease-in-out cubic
const clonePose = (p: Pose): Pose => ({ ...p, target: p.target.clone() });
