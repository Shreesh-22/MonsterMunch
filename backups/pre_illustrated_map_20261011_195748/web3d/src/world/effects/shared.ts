import * as THREE from 'three';

/** One shared clock uniform for every animated shader (seconds). */
export const timeUniform = { value: 0 };

/** Anything animated registers here; Game calls update once per frame. */
export interface Effect {
  update(t: number, dt: number): void;
  dispose(): void;
}

/** Blender (x, y, z-up) -> Three.js (x, z, -y). */
export function b2t(x: number, y: number, z: number): THREE.Vector3 {
  return new THREE.Vector3(x, z, -y);
}

export const GLSL_NOISE = /* glsl */ `
float mmcHash(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
float mmcNoise(vec2 p){
  vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(mmcHash(i),mmcHash(i+vec2(1,0)),f.x), mix(mmcHash(i+vec2(0,1)),mmcHash(i+vec2(1,1)),f.x), f.y);
}`;

/** Soft round sprite used by glows and droplets (generated, no image files). */
export function radialTexture(size = 64, inner = 0.0): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(size / 2, size / 2, size * inner * 0.5, size / 2, size / 2, size / 2);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.35, 'rgba(255,255,255,0.55)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
