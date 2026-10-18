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
/** Shared beacon resources: a soft neutral light column and a "?" badge (never food/non-food coloured). */
let beacon: { column: THREE.CylinderGeometry; columnMat: THREE.MeshBasicMaterial; badgeMat: THREE.SpriteMaterial; textures: THREE.Texture[] } | null = null;
function sharedBeacon() {
  if (beacon) return beacon;
  const canvas = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  // vertical fade for the light column (bright at the base, transparent at the top)
  const gc = canvas(4, 128), g = gc.getContext('2d');
  let columnTex: THREE.Texture;
  if (g) { const grad = g.createLinearGradient(0, 0, 0, 128); grad.addColorStop(0, 'rgba(255,255,255,0)'); grad.addColorStop(0.55, 'rgba(255,255,255,0.35)'); grad.addColorStop(1, 'rgba(255,255,255,0.9)'); g.fillStyle = grad; g.fillRect(0, 0, 4, 128); columnTex = new THREE.CanvasTexture(gc); }
  else columnTex = new THREE.Texture();
  const bc = canvas(128, 128), b = bc.getContext('2d');
  let badgeTex: THREE.Texture;
  if (b) {
    b.beginPath(); b.arc(64, 64, 54, 0, Math.PI * 2); b.fillStyle = '#ffffff'; b.fill(); b.lineWidth = 12; b.strokeStyle = '#1f1a17'; b.stroke();
    b.fillStyle = '#1f1a17'; b.font = 'bold 84px system-ui, sans-serif'; b.textAlign = 'center'; b.textBaseline = 'middle'; b.fillText('?', 64, 70);
    badgeTex = new THREE.CanvasTexture(bc); (badgeTex as THREE.CanvasTexture).colorSpace = THREE.SRGBColorSpace;
  } else badgeTex = new THREE.Texture();
  beacon = {
    column: new THREE.CylinderGeometry(0.45, 0.45, 1, 20, 1, true).translate(0, 0.5, 0),
    columnMat: new THREE.MeshBasicMaterial({ color: 0xc8f7ff, map: columnTex, transparent: true, opacity: 0.75, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false }),
    badgeMat: new THREE.SpriteMaterial({ map: badgeTex, transparent: true, depthWrite: false, depthTest: false, toneMapped: false }),
    textures: [columnTex, badgeTex],
  };
  return beacon;
}
export function disposeFloatingShared(): void {
  if (shared) { shared.disc.dispose(); shared.ring.dispose(); shared.shadow.dispose(); shared.glow.dispose(); shared = null; }
  if (beacon) { beacon.column.dispose(); beacon.columnMat.dispose(); beacon.badgeMat.dispose(); beacon.textures.forEach((t) => t.dispose()); beacon = null; }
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
  /** Visibility cue on every active item: a soft light column and a floating "?" badge (same for all items). */
  readonly beaconColumn: THREE.Mesh;
  readonly badge: THREE.Sprite;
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
    const b = sharedBeacon();
    this.beaconColumn = new THREE.Mesh(b.column, b.columnMat); this.beaconColumn.name = 'ItemBeacon'; this.beaconColumn.renderOrder = 3;
    this.beaconColumn.scale.set(Math.max(1.2, displaySize * 0.55), DISPLAY.float.height + displaySize + 4.5, Math.max(1.2, displaySize * 0.55));
    this.badge = new THREE.Sprite(b.badgeMat); this.badge.name = 'ItemBadge'; this.badge.renderOrder = 7; this.badge.scale.setScalar(1.4); this.badge.position.y = DISPLAY.float.height + displaySize + 0.9;
    this.root.add(this.shadow, this.ring, this.beaconColumn, this.badge, this.hover);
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
  setGroundMarkers(on: boolean): void { this.shadow.visible = on; this.beaconColumn.visible = on; this.badge.visible = on; if (!on) { this.highlightTarget = 0; this.highlight = 0; this.ring.visible = false; } }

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
    // badge floats above the item and gently pulses (static with Reduce motion); the column breathes slightly
    const top = f.height + this.displaySize + 0.9;
    this.badge.position.y = top + (reduceMotion ? 0 : Math.sin((this.t * 0.9 + this.phase) * w) * 0.12);
    this.badge.scale.setScalar(1.4 * (reduceMotion ? 1 : 1 + 0.06 * Math.sin(this.t * 3 + this.phase * 6)) * Math.max(0.0001, this.appearEase()));
    (this.beaconColumn.material as THREE.MeshBasicMaterial).opacity = reduceMotion ? 0.75 : 0.7 + 0.1 * Math.sin(this.t * 2);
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
