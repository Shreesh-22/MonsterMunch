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

export const DEFAULT_MOVEMENT: MovementConfig = { walkSpeed: 4.0, runSpeed: 7.0, turnSpeed: 12, radius: 0.35 };

/** Moves any CharacterView over the walkability grid, relative to the isometric camera. */
export class PlayerController {
  readonly position = new THREE.Vector3();
  private heading = 0;
  get facingRadians():number{return this.heading;}
  private speed = 0;
  // camera-relative axes on the ground plane (screen up / screen right)
  private forward = new THREE.Vector3();
  private right = new THREE.Vector3();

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
    const axis = this.input.moveAxis();
    const moving = axis.x !== 0 || axis.y !== 0;
    const target = this.input.running() ? this.config.runSpeed : this.config.walkSpeed;
    this.speed = THREE.MathUtils.damp(this.speed, moving ? target : 0, 10, dt);

    if (moving) {
      const dir = new THREE.Vector3().addScaledVector(this.forward, axis.y).addScaledVector(this.right, axis.x).normalize();
      const desired = Math.atan2(dir.x, dir.z);
      let delta = desired - this.heading;
      delta = Math.atan2(Math.sin(delta), Math.cos(delta));
      this.heading += delta * Math.min(1, this.config.turnSpeed * dt);
      const step = this.speed * dt;
      const r = this.config.radius;
      // axis-separated moves give wall sliding for free
      const nx = this.position.x + dir.x * step;
      if (this.grid.isWalkable(nx, this.position.z, r)) this.position.x = nx;
      const nz = this.position.z + dir.z * step;
      if (this.grid.isWalkable(this.position.x, nz, r)) this.position.z = nz;
    }
    const ground = this.grid.heightAt(this.position.x, this.position.z);
    this.position.y = THREE.MathUtils.damp(this.position.y, ground, 15, dt);
    this.view.play(this.speed > 0.2 ? (this.speed > this.config.walkSpeed + 0.5 ? 'run' : 'walk') : 'idle');
    this.view.update(dt, this.speed);
    this.sync();
  }

  private sync(): void {
    this.view.object.position.copy(this.position);
    this.view.object.rotation.y = this.heading;
  }
}
