import * as THREE from 'three';
import { radialTexture, type Effect } from './shared';

/**
 * Streetlight glow without real-time lights:
 *  - halo sprites around every bulb (one THREE.Points draw call, additive)
 *  - warm light pools on the pavement (one InstancedMesh draw call, additive)
 * Bulb positions are found from meshes that use the exported M_LampGlow material.
 * Day/night is a single 0..1 value.
 */
export class LampGlow implements Effect {
  readonly group = new THREE.Group();
  readonly bulbCount: number;
  private haloMat: THREE.ShaderMaterial;
  private pool?: THREE.InstancedMesh;
  private poolMat?: THREE.MeshBasicMaterial;
  private tex = radialTexture(64);
  private uniforms = { uPx: { value: 30 }, uStrength: { value: 0.6 } };
  private night = 0;
  private bulbMats: THREE.Material[] = [];

  constructor(city: THREE.Object3D, withPools: boolean, groundAt?: (x: number, z: number) => number) {
    this.group.name = 'Lamp_Glow';
    const centres: THREE.Vector3[] = [];
    const lampMeshes: THREE.Mesh[] = [];
    city.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      if (!mats.some((x) => x.name === 'M_LampGlow')) return;
      // skip vehicle head-lights (handled by CarAlarm)
      let p: THREE.Object3D | null = m; let isCar = false;
      while (p) { if (/^Prop_Car|^Car_|^Prop_Van/.test(p.name)) { isCar = true; break; } p = p.parent; }
      if (isCar) return;
      lampMeshes.push(m);
      mats.forEach((x) => { if (x.name === 'M_LampGlow' && !this.bulbMats.includes(x)) this.bulbMats.push(x); });
      // cluster vertices (a lamp mesh may hold several globes) into bulb centres
      const pos = m.geometry.getAttribute('position');
      const buckets = new Map<string, { s: THREE.Vector3; n: number }>();
      const v = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
        const key = `${Math.round(v.x / 0.6)},${Math.round(v.y / 0.6)},${Math.round(v.z / 0.6)}`;
        const b = buckets.get(key) ?? { s: new THREE.Vector3(), n: 0 };
        b.s.add(v); b.n++; buckets.set(key, b);
      }
      buckets.forEach((b) => centres.push(b.s.divideScalar(b.n)));
    });
    // merge near-duplicate centres
    const merged: THREE.Vector3[] = [];
    for (const c of centres) if (!merged.some((m) => m.distanceTo(c) < 0.35)) merged.push(c);
    this.bulbCount = merged.length;

    const g = new THREE.BufferGeometry().setFromPoints(merged);
    this.haloMat = new THREE.ShaderMaterial({
      uniforms: { uPx: this.uniforms.uPx, uStrength: this.uniforms.uStrength, uTex: { value: this.tex } },
      vertexShader: /* glsl */ `
        uniform float uPx; void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_PointSize = uPx * 1.3; }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uTex; uniform float uStrength;
        void main(){ float a = texture2D(uTex, gl_PointCoord).a; gl_FragColor = vec4(vec3(1.0,0.78,0.42)*a*uStrength, 1.0); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const halos = new THREE.Points(g, this.haloMat);
    halos.name = 'Lamp_Halos';
    this.group.add(halos);

    if (withPools && merged.length) {
      // one pool per lamp post (group bulbs by xz), on the ground below the bulbs
      const posts: THREE.Vector3[] = [];
      for (const c of merged) if (!posts.some((p) => Math.hypot(p.x - c.x, p.z - c.z) < 1.2)) posts.push(c);
      this.poolMat = new THREE.MeshBasicMaterial({ map: this.tex, color: 0xffc070, transparent: true, opacity: 0.12, depthWrite: false, blending: THREE.AdditiveBlending });
      const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
      this.pool = new THREE.InstancedMesh(geo, this.poolMat, posts.length);
      const m4 = new THREE.Matrix4();
      posts.forEach((p, i) => {
        m4.compose(new THREE.Vector3(), new THREE.Quaternion(), new THREE.Vector3(5.5, 1, 5.5));
        // pool on the ground under the post (plateaus and bridges included), from the collision height map
        m4.setPosition(p.x, (groundAt ? groundAt(p.x, p.z) : 0.18) + 0.03, p.z);
        this.pool!.setMatrixAt(i, m4);
      });
      this.pool.name = 'Lamp_Light_Pools';
      this.pool.renderOrder = 1;
      this.group.add(this.pool);
    }
    this.setNight(0);
  }

  setPixelsPerMetre(ppm: number): void { this.uniforms.uPx.value = ppm; }

  setNight(n: number): void {
    this.night = n;
    this.uniforms.uStrength.value = 0.55 + n * 1.2;
    if (this.poolMat) this.poolMat.opacity = 0.1 + n * 0.55;
    for (const m of this.bulbMats) {
      const mm = m as THREE.MeshLambertMaterial;
      if (mm.emissive) { mm.emissive.setRGB(1.0, 0.78, 0.42); mm.emissiveIntensity = 1.6 + n * 2.0; }
    }
  }

  update(t: number): void {
    // very rare, soft, per-lamp-independent fluctuation is applied to the shared halo strength only at night
    if (this.night > 0.5) this.uniforms.uStrength.value = 0.55 + this.night * 1.2 + Math.sin(t * 0.7) * 0.03;
  }

  dispose(): void {
    this.group.traverse((o) => { const m = o as THREE.Mesh; if (m.geometry) m.geometry.dispose(); });
    this.haloMat.dispose(); this.poolMat?.dispose(); this.tex.dispose();
  }
}
