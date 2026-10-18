import * as THREE from 'three';
import type { Input } from '../core/Input';
import type { CollisionGrid } from '../world/Collision';
import type { CharacterView } from './Character';

export interface MovementConfig {
  walkSpeed: number; // m/s
  runSpeed: number;
  turnSpeed: number; // rad/s smoothing
  radius: number;
}

/** +17.5% over the original 4.0 / 7.0 m/s (October 2026). Collision radius is independent of Munch's visual scale. */
export const DEFAULT_MOVEMENT: MovementConfig = { walkSpeed: 4.7, runSpeed: 8.2, turnSpeed: 12, radius: 0.35 };
/** Longest straight move tested against the grid in one go (well under one 0.5 m cell), so fast running or a long
 *  frame can never step over a thin boundary. */
export const MAX_SUBSTEP = 0.2;
/** Longest frame the controller integrates (a stalled tab must not teleport the player). */
export const MAX_FRAME_DT = 0.25;

/** Moves any CharacterView over the walkability grid, relative to the isometric camera. */
export class PlayerController {
  readonly position = new THREE.Vector3();
  private heading = 0;
  get facingRadians():number{return this.heading;}
  private speed = 0;
  // camera-relative axes on the ground plane (screen up / screen right)
  private forward = new THREE.Vector3();
  private right = new THREE.Vector3();
  private readonly dir = new THREE.Vector3();
  /** Times the player was recovered onto the nearest route (restored off-route save, etc.). */
  recoveries = 0;

  constructor(
    private view: CharacterView,
    private input: Input,
    private grid: CollisionGrid,
    camera: THREE.Camera,
    public config: MovementConfig = DEFAULT_MOVEMENT,
  ) {
    this.position.copy(grid.spawn);
    camera.getWorldDirection(this.forward);
    this.forward.y = 0; this.forward.normalize();
    this.right.crossVectors(this.forward, new THREE.Vector3(0, 1, 0)).normalize();
    this.sync();
  }

  update(dt: number): void {
    dt = Math.min(Math.max(dt, 0), MAX_FRAME_DT);
    this.ensureOnRoute();
    const axis = this.input.moveAxis();
    const moving = axis.x !== 0 || axis.y !== 0;
    const target = this.input.running() ? this.config.runSpeed : this.config.walkSpeed;
    this.speed = THREE.MathUtils.damp(this.speed, moving ? target : 0, 10, dt);

    if (moving) {
      // normalised: diagonal input is never faster than straight input
      const dir = this.dir.set(0, 0, 0).addScaledVector(this.forward, axis.y).addScaledVector(this.right, axis.x).normalize();
      const desired = Math.atan2(dir.x, dir.z);
      let delta = desired - this.heading;
      delta = Math.atan2(Math.sin(delta), Math.cos(delta));
      this.heading += delta * Math.min(1, this.config.turnSpeed * dt);
      const step = this.speed * dt;
      const r = this.config.radius;
      // sub-stepped, axis-separated moves: wall sliding for free, and no tunnelling at any speed or frame rate
      const n = Math.max(1, Math.ceil(step / MAX_SUBSTEP)), s = step / n;
      for (let i = 0; i < n; i++) {
        const nx = this.position.x + dir.x * s;
        if (this.grid.isWalkable(nx, this.position.z, r)) this.position.x = nx;
        const nz = this.position.z + dir.z * s;
        if (this.grid.isWalkable(this.position.x, nz, r)) this.position.z = nz;
      }
    }
    const ground = this.grid.heightAt(this.position.x, this.position.z);
    this.position.y = THREE.MathUtils.damp(this.position.y, ground, 15, dt);
    this.view.play(this.speed > 0.2 ? (this.speed > this.config.walkSpeed + 0.5 ? 'run' : 'walk') : 'idle');
    this.view.update(dt, this.speed);
    this.sync();
  }

  /** If the player stands where it cannot move (e.g. a save restored before routes existed), move it to the nearest
   *  designated route so it can never be trapped. */
  ensureOnRoute(): void {
    if (this.grid.isWalkable(this.position.x, this.position.z, this.config.radius)) return;
    const p = this.grid.nearestWalkable(this.position.x, this.position.z, this.config.radius) ?? this.grid.spawn;
    this.position.set(p.x, this.grid.heightAt(p.x, p.z), p.z); this.recoveries++;
  }

  private sync(): void {
    this.view.object.position.copy(this.position);
    this.view.object.rotation.y = this.heading;
  }
}
