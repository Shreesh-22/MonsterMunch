import * as THREE from 'three';
import { DISPLAY, phaseFor } from './ItemDisplay';
import type { ItemId } from './types';

/** Shared (never per-instance) resources for the ground marker under each floating item. */
let shared: { disc: THREE.CircleGeometry; ring: THREE.RingGeometry; shadow: THREE.MeshBasicMaterial; glow: THREE.MeshBasicMaterial } | null = null;
function sharedMarkers() {
  shared ??= {
    disc: new THREE.CircleGeometry(0.5, 32).rotateX(-Math.PI / 2),
    ring: new THREE.RingGeometry(0.46, 0.56, 48).rotateX(-Math.PI / 2),
    shadow: new THREE.MeshBasicMaterial({ color: 0x1b2a3a, transparent: true, opacity: 0.22, depthWrite: false }),
    glow: new THREE.MeshBasicMaterial({ color: 0xffe27a, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending }),
  };
  return shared;
}
export function disposeFloatingShared(): void {
  if (!shared) return; shared.disc.dispose(); shared.ring.dispose(); shared.shadow.dispose(); shared.glow.dispose(); shared = null;
}

const ease = (t: number) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); }; // easeOutBack

/**
 * Presentation wrapper for one item instance: gentle float, bob and slow spin driven by Three.js transforms
 * (nothing is baked into the GLB), plus smooth appear/disappear and a soft ground marker.
 *
 *  root (ground point) ─ shadow disc, highlight ring
 *     └ hover (float height + bob + spin) ─ display (uniform display scale) ─ model clone (bottom-centre origin)
 */
export class FloatingItem {
  readonly root = new THREE.Group();
  readonly hover = new THREE.Group();
  /** The node Munch holds: scaled display wrapper around the model. */
  readonly display = new THREE.Group();
  private readonly shadow: THREE.Mesh;
  private readonly ring: THREE.Mesh;
  private readonly phase: number;
  private appear = 0;          // 0..1
  private direction: 1 | 0 | -1 = 1;
  private t = 0;
  private highlight = 0;
  private highlightTarget = 0;
  private onHidden: (() => void) | null = null;
  /** When false the hover node is left alone (e.g. while the item is in Munch's hand). */
  animate = true;

  constructor(readonly itemId: ItemId, model: THREE.Object3D, displayScale: number, readonly displaySize: number) {
    const m = sharedMarkers();
    this.phase = phaseFor(itemId);
    this.root.name = `FloatingItem_${itemId}`;
    this.display.scale.setScalar(displayScale);
    this.display.add(model);
    this.hover.add(this.display);
    this.shadow = new THREE.Mesh(m.disc, m.shadow); this.shadow.renderOrder = 1; this.shadow.position.y = 0.02;
    this.ring = new THREE.Mesh(m.ring, m.glow); this.ring.renderOrder = 2; this.ring.position.y = 0.025; this.ring.visible = false;
    const footprint = Math.max(0.5, displaySize * 0.9);
    this.shadow.scale.setScalar(footprint); this.ring.scale.setScalar(footprint);
    this.root.add(this.shadow, this.ring, this.hover);
    this.hover.rotation.y = this.phase * Math.PI * 2;
    this.applyAppear();
  }

  get visible(): boolean { return this.appear > 0.001 || this.direction === 1; }
  get fullyShown(): boolean { return this.appear >= 1; }

  show(): void { this.direction = 1; this.root.visible = true; }
  /** Shrink away smoothly; `done` fires once it is fully hidden. */
  hide(done?: () => void): void { this.direction = -1; this.onHidden = done ?? null; }
  setHighlighted(on: boolean): void { this.highlightTarget = on ? 1 : 0; }
  /** Hide the contact shadow/ring (e.g. while the item is in Munch's hand). */
  setGroundMarkers(on: boolean): void { this.shadow.visible = on; if (!on) { this.highlightTarget = 0; this.highlight = 0; this.ring.visible = false; } }

  update(dt: number, reduceMotion = false): void {
    this.t += dt;
    if (this.direction !== 0) {
      this.appear = THREE.MathUtils.clamp(this.appear + this.direction * dt / (this.direction > 0 ? 0.45 : 0.35), 0, 1);
      if (this.direction > 0 && this.appear >= 1) this.direction = 0;
      if (this.direction < 0 && this.appear <= 0) { this.direction = 0; this.root.visible = false; const cb = this.onHidden; this.onHidden = null; cb?.(); }
      this.applyAppear();
    }
    this.highlight += (this.highlightTarget - this.highlight) * Math.min(1, dt * 8);
    this.ring.visible = this.shadow.visible && this.highlight > 0.02;
    if (this.ring.visible) this.ring.scale.setScalar(Math.max(0.5, this.displaySize * 0.9) * (1 + 0.06 * Math.sin(this.t * 4)));
    if (!this.animate) return;
    const f = DISPLAY.float, w = Math.PI * 2;
    const bob = reduceMotion ? 0 : Math.sin((this.t * f.bobHz + this.phase) * w) * f.bob;
    this.hover.position.y = f.height * this.appearEase() + bob + this.highlight * 0.08;
    this.hover.rotation.y += dt * f.spinRadPerSec * (reduceMotion ? 0.3 : 1) * (0.85 + this.phase * 0.3);
  }

  private appearEase(): number { return this.appear >= 1 ? 1 : this.appear <= 0 ? 0 : ease(this.appear); }
  private applyAppear(): void {
    const s = Math.max(0.0001, this.appearEase());
    this.hover.scale.setScalar(s);
    this.shadow.scale.setScalar(Math.max(0.5, this.displaySize * 0.9) * Math.min(1, s));
  }

  /** Detach from the scene. Geometry/materials are shared and are NOT disposed here. */
  remove(): void { this.root.removeFromParent(); }
}
