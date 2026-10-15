import * as THREE from 'three';
import { timeUniform, radialTexture, type Effect } from './shared';

/**
 * GPU-animated fountain for the central plaza (replaces the 20 static jet meshes in the GLB).
 * - 20 arcing jets in ONE draw call; the arc shape is computed in the vertex shader,
 *   so each jet's pressure varies independently with no CPU work.
 * - Bright pulses travel along every jet (the "flowing water" read from the gameplay camera).
 * - Splash droplets: one THREE.Points draw call, motion computed on the GPU.
 * Jet layout mirrors the Blender build (mmc_fountain_v2 text block).
 */
interface JetSpec { angle: number; r0: number; r1: number; z0: number; z1: number; peak: number; rad0: number; rad1: number; phase: number }

function jetSpecs(): JetSpec[] {
  let seed = 21;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const Z = 0.18; const out: JetSpec[] = [];
  for (let i = 0; i < 12; i++) out.push({ angle: i * Math.PI / 6 + Math.PI / 12 + (rnd() - 0.5) * 0.08, r0: 3.95, r1: 2.5 + (rnd() - 0.5) * 0.16, z0: Z + 0.7, z1: Z + 0.88, peak: 1.0 * (0.9 + rnd() * 0.2), rad0: 0.11, rad1: 0.07, phase: rnd() });
  for (let i = 0; i < 8; i++) out.push({ angle: i * Math.PI / 4 + (rnd() - 0.5) * 0.08, r0: 2.2, r1: 1.75, z0: Z + 0.95, z1: Z + 1.06, peak: 0.62 * (0.9 + rnd() * 0.2), rad0: 0.085, rad1: 0.055, phase: rnd() });
  return out;
}

const JET_VERT = /* glsl */ `
attribute float aU; attribute float aTheta;
attribute vec4 aA; // angle, r0, r1, phase
attribute vec4 aB; // z0, z1, peak, radius0
attribute float aRad1;
uniform float uTime; uniform float uIntensity;
varying float vU; varying float vPhase; varying float vFacing;
void main(){
  float ph = aA.w;
  float pressure = 1.0 + uIntensity*(0.16*sin(uTime*(0.8+ph*0.7) + ph*6.283) + 0.07*sin(uTime*2.3 + ph*17.0));
  float peak = aB.z * pressure;
  float r1 = aA.z - (pressure - 1.0) * 0.9;
  float u = aU;
  float r = mix(aA.y, r1, u);
  float z = mix(aB.x, aB.y, u) + peak*4.0*u*(1.0-u);
  vec2 h = vec2(cos(aA.x), sin(aA.x));
  vec3 C = vec3(h*r, z);                                  // Blender space
  vec3 T = normalize(vec3(h*(r1 - aA.y), (aB.y - aB.x) + peak*4.0*(1.0 - 2.0*u)));
  vec3 S = vec3(-h.y, h.x, 0.0);
  vec3 U = normalize(cross(S, T));
  float rad = mix(aB.w, aRad1, u);
  vec3 off = (S*cos(aTheta) + U*sin(aTheta));
  vec3 P = C + off*rad;
  vec3 p3 = vec3(P.x, P.z, -P.y);                         // -> Three.js space
  vec3 n3 = normalize(vec3(off.x, off.z, -off.y));
  vFacing = clamp(n3.y*0.5 + 0.5, 0.0, 1.0);
  vU = u; vPhase = ph;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(p3, 1.0);
}`;

const JET_FRAG = /* glsl */ `
uniform float uTime; uniform float uNight;
varying float vU; varying float vPhase; varying float vFacing;
void main(){
  float flow = fract(vU*5.0 - uTime*(1.7 + vPhase*0.8) + vPhase*3.0);
  float band = smoothstep(0.0, 0.18, flow) * smoothstep(0.75, 0.35, flow);
  vec3 base = mix(vec3(0.40,0.70,0.92), vec3(0.70,0.88,1.0), vFacing);
  vec3 c = mix(base, vec3(1.0), band*0.85);
  c = mix(c, c*vec3(0.55,0.6,0.75) + vec3(0.12,0.1,0.05), uNight*0.5);
  gl_FragColor = vec4(c, 0.93);
  #include <colorspace_fragment>
}`;

const DROP_VERT = /* glsl */ `
attribute vec3 aSeed; // dir angle, speed, phase
uniform float uTime; uniform float uPx;
varying float vLife;
void main(){
  float life = fract(uTime*(1.5 + aSeed.z*0.6) + aSeed.z*9.0);
  float ts = life * 0.55;
  vec3 v = vec3(cos(aSeed.x)*0.7*aSeed.y, 1.2 + aSeed.y*1.1, sin(aSeed.x)*0.7*aSeed.y);
  vec3 p = position + v*ts + vec3(0.0, -4.9*ts*ts, 0.0);
  vLife = life;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(p, 1.0);
  gl_PointSize = uPx * 0.09 * (1.0 - life*0.4);
}`;

const DROP_FRAG = /* glsl */ `
uniform sampler2D uTex; varying float vLife;
void main(){
  float a = texture2D(uTex, gl_PointCoord).a * (1.0 - vLife);
  if (a < 0.02) discard;
  gl_FragColor = vec4(vec3(0.95,0.98,1.0), a);
  #include <colorspace_fragment>
}`;

export class Fountain implements Effect {
  readonly group = new THREE.Group();
  private jetMat: THREE.ShaderMaterial;
  private dropMat?: THREE.ShaderMaterial;
  private uniforms = { uIntensity: { value: 1 }, uNight: { value: 0 }, uPx: { value: 30 } };

  constructor(particleCount: number) {
    this.group.name = 'Fountain_Animated';
    const specs = jetSpecs();
    const SEG = 28, RING = 8;
    const perJet = (SEG + 1) * RING;
    const n = specs.length * perJet;
    const aU = new Float32Array(n), aTheta = new Float32Array(n), aRad1 = new Float32Array(n);
    const aA = new Float32Array(n * 4), aB = new Float32Array(n * 4);
    const idx: number[] = [];
    specs.forEach((s, j) => {
      for (let i = 0; i <= SEG; i++) for (let k = 0; k < RING; k++) {
        const v = j * perJet + i * RING + k;
        aU[v] = i / SEG; aTheta[v] = (k / RING) * Math.PI * 2; aRad1[v] = s.rad1;
        aA.set([s.angle, s.r0, s.r1, s.phase], v * 4); aB.set([s.z0, s.z1, s.peak, s.rad0], v * 4);
      }
      for (let i = 0; i < SEG; i++) for (let k = 0; k < RING; k++) {
        const a = j * perJet + i * RING + k, b = j * perJet + i * RING + (k + 1) % RING;
        const c = a + RING, d = b + RING;
        idx.push(a, c, b, b, c, d);
      }
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); // computed in shader
    geo.setAttribute('aU', new THREE.BufferAttribute(aU, 1));
    geo.setAttribute('aTheta', new THREE.BufferAttribute(aTheta, 1));
    geo.setAttribute('aRad1', new THREE.BufferAttribute(aRad1, 1));
    geo.setAttribute('aA', new THREE.BufferAttribute(aA, 4));
    geo.setAttribute('aB', new THREE.BufferAttribute(aB, 4));
    geo.setIndex(idx);
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.2, 0), 5);
    this.jetMat = new THREE.ShaderMaterial({
      uniforms: { uTime: timeUniform, uIntensity: this.uniforms.uIntensity, uNight: this.uniforms.uNight },
      vertexShader: JET_VERT, fragmentShader: JET_FRAG, transparent: true,
    });
    const jets = new THREE.Mesh(geo, this.jetMat);
    jets.name = 'Fountain_Jets_GPU';
    this.group.add(jets);

    if (particleCount > 0) {
      // impact points = jet landing positions (Three.js space)
      const impacts = specs.map((s) => {
        const r = s.r1;
        return new THREE.Vector3(r * Math.cos(s.angle), s.z1 - 0.05, -r * Math.sin(s.angle));
      });
      const pos = new Float32Array(particleCount * 3), seed = new Float32Array(particleCount * 3);
      for (let i = 0; i < particleCount; i++) {
        const p = impacts[i % impacts.length];
        pos.set([p.x + (Math.random() - 0.5) * 0.15, p.y, p.z + (Math.random() - 0.5) * 0.15], i * 3);
        seed.set([Math.random() * Math.PI * 2, Math.random(), Math.random()], i * 3);
      }
      const dg = new THREE.BufferGeometry();
      dg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      dg.setAttribute('aSeed', new THREE.BufferAttribute(seed, 3));
      dg.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 6);
      this.dropMat = new THREE.ShaderMaterial({
        uniforms: { uTime: timeUniform, uPx: this.uniforms.uPx, uTex: { value: radialTexture(32, 0.3) } },
        vertexShader: DROP_VERT, fragmentShader: DROP_FRAG, transparent: true, depthWrite: false,
      });
      const drops = new THREE.Points(dg, this.dropMat);
      drops.name = 'Fountain_Droplets';
      this.group.add(drops);
    }
  }

  /** pixelsPerMetre keeps droplet size stable when the orthographic camera zooms. */
  setPixelsPerMetre(ppm: number): void { this.uniforms.uPx.value = ppm; }
  setNight(n: number): void { this.uniforms.uNight.value = n; }
  setIntensity(v: number): void { this.uniforms.uIntensity.value = v; }
  update(): void { /* fully GPU driven by the shared time uniform */ }

  dispose(): void {
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
    });
    this.jetMat.dispose();
    if (this.dropMat) { (this.dropMat.uniforms.uTex.value as THREE.Texture).dispose(); this.dropMat.dispose(); }
  }
}
