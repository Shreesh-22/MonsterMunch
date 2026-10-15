import * as THREE from 'three';
import { radialTexture, type Effect } from './shared';

const haloTex = radialTexture(64);

export interface CarAlarmOptions {
  duration: number;       // seconds before the alarm stops by itself
  honkPeriod: number;     // seconds between honks
  flashPeriod: number;    // seconds for one hazard on/off cycle
  shake: number;          // metres of body shake
  sound: boolean;
  headlightMaterial: string; // material names on the vehicle model
  taillightMaterial: string;
}

export const DEFAULT_ALARM: CarAlarmOptions = {
  duration: 6, honkPeriod: 0.9, flashPeriod: 0.5, shake: 0.03, sound: true,
  headlightMaterial: 'M_LampGlow', taillightMaterial: 'M_Tomato',
};

let audioCtx: AudioContext | null = null;
let outputVolume = 0.56;
export function setAudioVolume(volume: number): void { outputVolume = Math.max(0, Math.min(1, volume)); }
/** Browsers only allow audio after a user gesture: call this from a key/click handler. */
export function unlockAudio(): void {
  try { audioCtx ??= new AudioContext(); if (audioCtx.state === 'suspended') void audioCtx.resume(); } catch { /* no audio */ }
}
export function audioState(): string { return audioCtx ? audioCtx.state : 'not-created'; }
function honk(duration = 0.35): void {
  if (!outputVolume || !audioCtx || audioCtx.state !== 'running') return;
  try {
    const t = audioCtx.currentTime;
    const gain = audioCtx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, 0.12 * outputVolume), t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    gain.connect(audioCtx.destination);
    for (const f of [392, 494]) { // two-tone car horn
      const o = audioCtx.createOscillator(); o.type = 'square'; o.frequency.value = f;
      o.connect(gain); o.start(t); o.stop(t + duration + 0.02);
    }
  } catch { /* audio unavailable: visual alarm still runs */ }
}

/**
 * Event-driven alarm attachable to ANY vehicle Object3D (placeholder cars now, final models later).
 * Costs nothing until triggered; while active it only touches this car's own (cloned) light materials.
 */
export class CarAlarm implements Effect {
  active = false;
  private elapsed = 0;
  private nextHonk = 0;
  private lights: { mesh: THREE.Mesh; slot: number; original: THREE.Material; flash: THREE.MeshLambertMaterial; kind: 'head' | 'tail' }[] = [];
  private basePos = new THREE.Vector3();
  private savedAutoUpdate = true;
  onStop?: () => void;
  private halos?: THREE.Points;
  private haloMat?: THREE.PointsMaterial;

  constructor(readonly car: THREE.Object3D, readonly opts: CarAlarmOptions = DEFAULT_ALARM) {
    car.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      mats.forEach((mat, slot) => {
        const kind = mat.name === opts.headlightMaterial ? 'head' : mat.name === opts.taillightMaterial ? 'tail' : null;
        if (!kind) return;
        const flash = new THREE.MeshLambertMaterial({ color: kind === 'head' ? 0xfff2c0 : 0xff8a1a, emissive: kind === 'head' ? 0xfff2c0 : 0xff7a00, emissiveIntensity: 0 });
        this.lights.push({ mesh: m, slot, original: mat, flash, kind });
      });
    });
    // halo sprites at each lamp cluster (car-local space, so they follow the shake)
    car.updateMatrixWorld(true);
    const inv = car.matrixWorld.clone().invert();
    const pts: THREE.Vector3[] = []; const cols: number[] = [];
    for (const l of this.lights) {
      const pos = l.mesh.geometry.getAttribute('position');
      const groups = l.mesh.geometry.groups.length ? l.mesh.geometry.groups : [{ start: 0, count: Infinity, materialIndex: 0 }];
      const index = l.mesh.geometry.getIndex();
      const buckets = new Map<string, { s: THREE.Vector3; n: number }>();
      const v = new THREE.Vector3();
      for (const g of groups) {
        if (Array.isArray(l.mesh.material) && g.materialIndex !== l.slot) continue;
        const end = Math.min(g.start + g.count, index ? index.count : pos.count);
        for (let i = g.start; i < end; i++) {
          v.fromBufferAttribute(pos, index ? index.getX(i) : i).applyMatrix4(l.mesh.matrixWorld).applyMatrix4(inv);
          const key = `${Math.round(v.x / 0.5)},${Math.round(v.y / 0.5)},${Math.round(v.z / 0.5)}`;
          const b = buckets.get(key) ?? { s: new THREE.Vector3(), n: 0 }; b.s.add(v); b.n++; buckets.set(key, b);
        }
      }
      buckets.forEach((b) => { pts.push(b.s.divideScalar(b.n)); cols.push(...(l.kind === 'head' ? [1, 0.95, 0.7] : [1, 0.5, 0.05])); });
    }
    if (pts.length) {
      const g = new THREE.BufferGeometry().setFromPoints(pts);
      g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
      this.haloMat = new THREE.PointsMaterial({ size: 34, sizeAttenuation: false, map: haloTex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
      this.halos = new THREE.Points(g, this.haloMat);
      this.halos.name = 'AlarmHalos';
      this.halos.visible = false;
      car.add(this.halos);
    }
  }

  trigger(): void {
    if (this.active) { this.elapsed = 0; return; }
    this.active = true; this.elapsed = 0; this.nextHonk = 0;
    this.basePos.copy(this.car.position);
    this.savedAutoUpdate = this.car.matrixAutoUpdate;
    this.car.matrixAutoUpdate = true;
    for (const l of this.lights) this.setMat(l, l.flash);
    if (this.halos) { this.halos.visible = true; this.halos.updateMatrixWorld(true); }
  }

  stop(): void {
    if (!this.active) return;
    this.active = false;
    this.car.position.copy(this.basePos);
    this.car.updateMatrix(); this.car.updateMatrixWorld(true);
    this.car.matrixAutoUpdate = this.savedAutoUpdate;
    for (const l of this.lights) this.setMat(l, l.original);
    if (this.halos) this.halos.visible = false;
    this.onStop?.();
  }

  update(_t: number, dt: number): void {
    if (!this.active) return;
    this.elapsed += dt;
    if (this.elapsed >= this.opts.duration) { this.stop(); return; }
    const on = Math.floor(this.elapsed / (this.opts.flashPeriod / 2)) % 2 === 0;
    for (const l of this.lights) l.flash.emissiveIntensity = on ? (l.kind === 'head' ? 3.0 : 2.5) : 0.05;
    if (this.haloMat) this.haloMat.opacity = on ? 1 : 0.0;
    if (this.elapsed >= this.nextHonk) {
      if (this.opts.sound) honk();
      this.nextHonk += this.opts.honkPeriod;
    }
    const k = this.opts.shake * (on ? 1 : 0.4);
    this.car.position.set(
      this.basePos.x + Math.sin(this.elapsed * 47) * k,
      this.basePos.y + Math.abs(Math.sin(this.elapsed * 31)) * k * 0.6,
      this.basePos.z + Math.cos(this.elapsed * 53) * k,
    );
  }

  private setMat(l: (typeof this.lights)[number], mat: THREE.Material): void {
    if (Array.isArray(l.mesh.material)) { const arr = l.mesh.material.slice(); arr[l.slot] = mat; l.mesh.material = arr; }
    else l.mesh.material = mat;
  }

  dispose(): void {
    this.stop(); for (const l of this.lights) l.flash.dispose();
    if (this.halos) { this.halos.geometry.dispose(); this.haloMat?.dispose(); this.car.remove(this.halos); }
  }
}

/** Finds vehicles in the city and owns their alarms. Only active alarms are updated. */
export class CarAlarmSystem implements Effect {
  readonly alarms: CarAlarm[] = [];
  private active = new Set<CarAlarm>();

  constructor(city: THREE.Object3D, pattern = /^Prop_(Car|Van)/, opts: Partial<CarAlarmOptions> = {}) {
    city.traverse((o) => {
      if (pattern.test(o.name) && !(o.parent && pattern.test(o.parent.name))) {
        const a = new CarAlarm(o, { ...DEFAULT_ALARM, ...opts });
        a.onStop = () => this.active.delete(a);
        this.alarms.push(a);
      }
    });
  }

  nearest(to: THREE.Vector3): { alarm?: CarAlarm; distance: number } {
    let best: CarAlarm | undefined; let bd = Infinity;
    const p = new THREE.Vector3();
    for (const a of this.alarms) { a.car.getWorldPosition(p); const d = Math.hypot(p.x - to.x, p.z - to.z); if (d < bd) { bd = d; best = a; } }
    return { alarm: best, distance: bd };
  }

  trigger(alarm: CarAlarm | undefined): void { if (!alarm) return; alarm.trigger(); this.active.add(alarm); }

  /** Simple repeating schedule: each entry fires at (offset + k * period) seconds. */
  private schedule: { alarm: CarAlarm; offset: number; period: number; lastCycle: number }[] = [];

  /** Picks one car per name pattern and loops its alarm on a staggered timer. */
  autoLoop(entries: { match: RegExp; offset: number }[], period = 24, duration = 5, near?: THREE.Vector3): string[] {
    const picked: string[] = [];
    const p = new THREE.Vector3();
    const dist = (a: CarAlarm) => (near ? a.car.getWorldPosition(p).distanceTo(near) : 0);
    for (const e of entries) {
      const a = this.alarms.filter((x) => e.match.test(x.car.name) && !this.schedule.some((s) => s.alarm === x))
        .sort((x, y) => dist(x) - dist(y))[0];
      if (!a) continue;
      a.opts.duration = duration;
      this.schedule.push({ alarm: a, offset: e.offset, period, lastCycle: -1 });
      picked.push(a.car.name);
    }
    return picked;
  }

  update(t: number, dt: number): void {
    for (const s of this.schedule) {
      if (t < s.offset) continue;
      const cycle = Math.floor((t - s.offset) / s.period);
      if (cycle !== s.lastCycle) { s.lastCycle = cycle; this.trigger(s.alarm); }
    }
    for (const a of [...this.active]) a.update(t, dt);
  }

  dispose(): void { this.alarms.forEach((a) => a.dispose()); this.active.clear(); }
}
