import * as THREE from 'three';

export interface GripOptions {
  /** Grip offset in the hand bone's local space (metres). */
  offset?: THREE.Vector3Tuple;
  /** Grip orientation in the hand bone's local space (radians, XYZ Euler). */
  rotation?: THREE.Vector3Tuple;
  /** Desired largest dimension of the held item in metres (uniform scale); omit to keep the item's own size. */
  fitSize?: number;
  /** Keep the item's current world transform when attaching instead of snapping to the grip pose. */
  preserveWorld?: boolean;
}

interface Held { item: THREE.Object3D; parent: THREE.Object3D | null; position: THREE.Vector3; quaternion: THREE.Quaternion; scale: THREE.Vector3; visible: boolean }

/**
 * Temporarily parents a scene object to a skeleton bone (Munch's robotic hand, `hand.L`).
 * The skeleton itself is never modified beyond adding/removing the held item as a child,
 * and every attach can be undone exactly (original parent, local transform and visibility restored).
 */
export class HandAttachment {
  private held: Held | null = null;
  private readonly box = new THREE.Box3();
  private readonly size = new THREE.Vector3();

  constructor(readonly bone: THREE.Bone) {}

  get item(): THREE.Object3D | null { return this.held?.item ?? null; }

  attach(item: THREE.Object3D, grip: GripOptions = {}): void {
    if (this.held?.item === item) return;
    this.release();
    this.held = { item, parent: item.parent, position: item.position.clone(), quaternion: item.quaternion.clone(), scale: item.scale.clone(), visible: item.visible };
    if (grip.preserveWorld) {
      this.bone.attach(item); // keeps the world transform
    } else {
      this.bone.add(item);
      item.position.set(...(grip.offset ?? [0, 0, 0]));
      item.rotation.set(...(grip.rotation ?? [0, 0, 0]));
      item.scale.copy(this.held.scale);
      if (grip.fitSize) {
        // fit in world units, independent of the bone's own scale
        this.box.setFromObject(item, true).getSize(this.size);
        const largest = Math.max(this.size.x, this.size.y, this.size.z);
        if (largest > 1e-6) item.scale.multiplyScalar(grip.fitSize / largest);
      }
    }
    item.visible = true;
  }

  /** Hide the held item (e.g. "eaten") and detach it, keeping its last world pose under its original parent. */
  consume(): THREE.Object3D | null {
    const h = this.held; if (!h) return null;
    this.restoreParent(h, true); h.item.visible = false; this.held = null;
    return h.item;
  }

  /** Detach and restore the item exactly as it was before attach (parent, local transform, visibility). */
  release(): THREE.Object3D | null {
    const h = this.held; if (!h) return null;
    this.restoreParent(h, false); this.held = null;
    return h.item;
  }

  private restoreParent(h: Held, keepWorld: boolean): void {
    const item = h.item;
    if (keepWorld && h.parent) { h.parent.attach(item); }
    else {
      item.removeFromParent();
      h.parent?.add(item);
      item.position.copy(h.position); item.quaternion.copy(h.quaternion); item.scale.copy(h.scale);
      item.visible = h.visible;
    }
    item.updateMatrixWorld(true);
  }
}
