import * as THREE from 'three';

/**
 * Walkability grid exported from Blender (see documentation/BLENDER_EXPORT.md).
 * Grid is stored in Blender coordinates (x east, y north). Three.js uses x = bx, z = -by.
 */
interface CollisionFile {
  origin: [number, number];
  cell: number;
  nx: number;
  ny: number;
  walkable_b64: string;
  height_cm_int16_b64: string;
  spawn: [number, number];
}

function b64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export class CollisionGrid {
  private walk: Uint8Array;
  private heights: Int16Array;
  readonly ox: number; readonly oy: number; readonly cell: number; readonly nx: number; readonly ny: number;
  readonly spawn: THREE.Vector3;

  constructor(data: CollisionFile) {
    this.ox = data.origin[0]; this.oy = data.origin[1]; this.cell = data.cell; this.nx = data.nx; this.ny = data.ny;
    this.walk = b64ToBytes(data.walkable_b64);
    const hb = b64ToBytes(data.height_cm_int16_b64);
    this.heights = new Int16Array(hb.buffer, hb.byteOffset, hb.byteLength / 2);
    this.spawn = new THREE.Vector3(data.spawn[0], 0, -data.spawn[1]);
    this.spawn.y = this.heightAt(this.spawn.x, this.spawn.z);
  }

  static async load(url: string): Promise<CollisionGrid> {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Collision data failed to load (${res.status})`);
    return new CollisionGrid(await res.json());
  }

  private index(x: number, z: number): number {
    const bx = x, by = -z;
    const i = Math.floor((bx - this.ox) / this.cell);
    const j = Math.floor((by - this.oy) / this.cell);
    if (i < 0 || j < 0 || i >= this.nx || j >= this.ny) return -1;
    return j * this.nx + i;
  }

  /** True if a disc of the given radius centred at (x,z) is fully walkable. */
  isWalkable(x: number, z: number, radius = 0.35): boolean {
    const samples: Array<[number, number]> = [[0, 0], [radius, 0], [-radius, 0], [0, radius], [0, -radius]];
    for (const [dx, dz] of samples) {
      const k = this.index(x + dx, z + dz);
      if (k < 0 || this.walk[k] === 0) return false;
    }
    return true;
  }

  heightAt(x: number, z: number): number {
    const k = this.index(x, z);
    return k < 0 ? 0 : this.heights[k] / 100;
  }

  /** Marks an axis-aligned world-space box (Three.js x/z) as not walkable, e.g. parked vehicles. */
  blockBox(box: THREE.Box3, pad = 0.15): void {
    for (let z = box.min.z - pad; z <= box.max.z + pad; z += this.cell * 0.5)
      for (let x = box.min.x - pad; x <= box.max.x + pad; x += this.cell * 0.5) {
        const k = this.index(x, z); if (k >= 0) this.walk[k] = 0;
      }
  }

  /** Debug overlay of blocked cells (off by default). */
  createDebugMesh(): THREE.InstancedMesh {
    let blocked = 0;
    // only blocked cells on land / bridges / water features (not the open sea around the islands)
    const shown = (k: number) => !this.walk[k] && this.heights[k] > -80;
    for (let k = 0; k < this.walk.length; k++) if (shown(k)) blocked++;
    const geo = new THREE.PlaneGeometry(this.cell * 0.9, this.cell * 0.9).rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({ color: 0xff3355, transparent: true, opacity: 0.35, depthWrite: false });
    const mesh = new THREE.InstancedMesh(geo, mat, blocked);
    const m = new THREE.Matrix4(); let n = 0;
    for (let j = 0; j < this.ny; j++) for (let i = 0; i < this.nx; i++) {
      const k = j * this.nx + i; if (!shown(k)) continue;
      const bx = this.ox + (i + 0.5) * this.cell, by = this.oy + (j + 0.5) * this.cell;
      m.makeTranslation(bx, this.heights[k] / 100 + 0.05, -by); mesh.setMatrixAt(n++, m);
    }
    mesh.visible = false;
    return mesh;
  }
}
