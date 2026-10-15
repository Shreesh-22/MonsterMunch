import * as THREE from 'three';
import { GLSL_NOISE, timeUniform } from './effects/shared';

/**
 * Lightweight animated ocean: one plane. Gentle swell in the vertex shader (medium/high),
 * drifting ripple highlights, moving glints and soft swell bands in the fragment shader (all presets).
 */
export const oceanUniforms = { uNight: { value: 0 } };

export function createOcean(animated: boolean): { mesh: THREE.Mesh; update: (t: number) => void } {
  const geo = new THREE.PlaneGeometry(600, 600, animated ? 120 : 1, animated ? 120 : 1).rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: timeUniform, uNight: oceanUniforms.uNight, uWaves: { value: animated ? 1 : 0 } },
    vertexShader: /* glsl */ `
      uniform float uTime; uniform float uWaves; varying vec3 vW; varying float vH;
      void main(){
        vec3 p = position;
        vec4 w0 = modelMatrix * vec4(p,1.0);
        float h = sin(w0.x*0.11 + uTime*0.9)*0.16 + sin(w0.z*0.075 - uTime*0.65)*0.13 + sin((w0.x+w0.z)*0.23 + uTime*1.5)*0.05;
        p.y += h * uWaves; vH = h;
        vec4 w = modelMatrix * vec4(p,1.0); vW = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform float uNight; varying vec3 vW; varying float vH;
      ${GLSL_NOISE}
      void main(){
        float t = uTime;
        float r = length(vW.xz - vec2(20.0,-6.0));
        vec3 deep = vec3(0.015,0.13,0.30), shallow = vec3(0.04,0.30,0.44);
        vec3 c = mix(shallow, deep, smoothstep(25.0, 95.0, r));
        // two ripple layers drifting in different directions -> non-repeating, visibly moving surface
        float n1 = mmcNoise(vW.xz*0.35 + vec2(t*0.22, t*0.13));
        float n2 = mmcNoise(vW.xz*0.9 - vec2(t*0.35, -t*0.18));
        float rip = n1*0.6 + n2*0.4;
        c *= 0.82 + 0.36*rip;
        // swell bands catching the light
        c += smoothstep(0.12, 0.3, vH + (n2-0.5)*0.12) * vec3(0.10,0.16,0.18);
        // sun glints
        float g = step(0.992, mmcHash(floor(vW.xz*2.2) + floor(t*3.0 + n1*4.0)));
        c += g * vec3(0.55,0.55,0.5) * (1.0 - uNight);
        c = mix(c, c*vec3(0.35,0.4,0.65), uNight*0.65);
        gl_FragColor = vec4(c,1.0);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(20, -3.0, -6);
  mesh.name = 'Ocean';
  return { mesh, update: () => { /* time comes from the shared uniform */ } };
}
