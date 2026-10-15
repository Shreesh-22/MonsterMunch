import * as THREE from 'three';
import { GLSL_NOISE, timeUniform } from './shared';

/**
 * Lightweight animated replacements for the Blender water shaders, keyed by the
 * exported material name. All motion is computed per-fragment from world position + time,
 * so no UVs or extra geometry are needed. One shader program per water type.
 */
type WaterKind = 'fountain' | 'pond' | 'canal' | 'waterfall' | 'foam';

const KIND_BY_MATERIAL: Record<string, WaterKind> = {
  M_FountainWater: 'fountain',
  M_Water: 'fountain',
  M_PondWater: 'pond',
  M_WaterCanal: 'canal',
  M_CanalFlow: 'canal',
  M_Waterfall: 'waterfall',
  M_WaterfallFlow: 'waterfall',
  M_SplashFoam: 'foam',
};

const VERT = /* glsl */ `
varying vec3 vW; varying vec3 vN;
void main(){
  vec4 w = modelMatrix * vec4(position,1.0);
  vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const FRAG_HEAD = /* glsl */ `
uniform float uTime; uniform float uNight; uniform float uDetail;
varying vec3 vW; varying vec3 vN;
${GLSL_NOISE}
// expanding rings from a jittered 3 m grid of drop points (rain/insect/leaf disturbances)
float ripples(vec2 p, float t, float cell){
  vec2 id = floor(p / cell);
  float h = 0.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 c = id + vec2(float(i), float(j));
    float ph = mmcHash(c) * 7.0;
    vec2 centre = (c + 0.25 + 0.5*vec2(mmcHash(c+3.1), mmcHash(c+7.7))) * cell;
    float age = fract((t + ph) / 3.2);
    float d = length(p - centre);
    float r = age * cell * 0.75;
    h += sin((d - r) * 18.0) * exp(-abs(d - r) * 6.0) * (1.0 - age);
  }
  return h;
}
vec3 finish(vec3 c){ return mix(c, c*vec3(0.35,0.42,0.6), uNight*0.6); }
`;

const FRAGS: Record<WaterKind, string> = {
  fountain: /* glsl */ `
void main(){
  float r = length(vW.xz);
  float t = uTime;
  float dA = abs(r - 2.5), dB = abs(r - 1.75);
  float ringA = sin(dA*20.0 - t*8.0) * exp(-dA*2.2);
  float ringB = sin(dB*24.0 - t*9.0) * exp(-dB*3.0);
  float n = mmcNoise(vW.xz*2.5 + vec2(t*0.6, -t*0.4));
  float h = ringA + ringB + (n-0.5)*0.8;
  vec3 c = mix(vec3(0.05,0.36,0.52), vec3(0.16,0.62,0.74), 0.5 + 0.25*h);
  float foam = (1.0 - smoothstep(0.0, 0.32, dA)) * smoothstep(0.35, 0.7, n + 0.25*sin(t*5.0 + atan(vW.z, vW.x)*12.0));
  foam += (1.0 - smoothstep(0.0, 0.22, dB)) * smoothstep(0.4, 0.75, n);
  c = mix(c, vec3(0.92,0.96,0.98), clamp(foam,0.0,1.0));
  float sparkle = step(0.985, mmcHash(floor(vW.xz*9.0) + floor(t*4.0))) * uDetail;
  c += sparkle * vec3(1.0,0.95,0.8) + smoothstep(0.7,1.4,h) * 0.18;
  gl_FragColor = vec4(finish(c), 1.0);
  #include <colorspace_fragment>
}`,
  pond: /* glsl */ `
void main(){
  float t = uTime;
  float n = mmcNoise(vW.xz*0.8 + vec2(t*0.15, t*0.1));
  float h = ripples(vW.xz, t, 3.0) * 0.8 + (n-0.5);
  vec3 c = mix(vec3(0.05,0.33,0.40), vec3(0.15,0.55,0.58), 0.5 + 0.3*h);
  c += smoothstep(0.6, 1.2, h) * vec3(0.25,0.28,0.26);
  gl_FragColor = vec4(finish(c), 1.0);
  #include <colorspace_fragment>
}`,
  canal: /* glsl */ `
void main(){
  float t = uTime;
  // flows toward +x (the park canal runs east to the waterfall)
  vec2 p = vec2(vW.x - t*0.9, vW.z*2.5);
  float n1 = mmcNoise(p*vec2(0.9,1.6));
  float n2 = mmcNoise(p*vec2(2.4,3.0) + 5.0);
  float streak = smoothstep(0.62, 0.82, n1*0.7 + n2*0.4);
  vec3 c = mix(vec3(0.05,0.36,0.44), vec3(0.12,0.55,0.60), n1);
  c = mix(c, vec3(0.75,0.9,0.92), streak*0.55);
  gl_FragColor = vec4(finish(c), 1.0);
  #include <colorspace_fragment>
}`,
  waterfall: /* glsl */ `
void main(){
  float t = uTime;
  float lane = mmcHash(vec2(floor((vW.x + vW.z)*5.0), 1.0));
  float f = fract(vW.y*0.9 + t*(1.8 + lane*0.8) + lane*5.0);
  float streak = smoothstep(0.0, 0.15, f) * smoothstep(0.65, 0.3, f);
  float n = mmcNoise(vec2((vW.x+vW.z)*3.0, vW.y*0.6 + t*2.5));
  vec3 c = mix(vec3(0.45,0.72,0.86), vec3(0.97,0.99,1.0), clamp(streak*0.8 + n*0.35, 0.0, 1.0));
  gl_FragColor = vec4(finish(c), 1.0);
  #include <colorspace_fragment>
}`,
  foam: /* glsl */ `
void main(){
  float n = mmcNoise(vW.xz*3.0 + vec2(uTime*1.5, -uTime*1.1)) * 0.6 + mmcNoise(vW.xz*7.0 - uTime*2.0) * 0.4;
  vec3 c = mix(vec3(0.72,0.84,0.9), vec3(0.98), smoothstep(0.35, 0.7, n));
  gl_FragColor = vec4(finish(c), 1.0);
  #include <colorspace_fragment>
}`,
};

export const waterUniforms = { uNight: { value: 0 }, uDetail: { value: 1 } };

const cache = new Map<WaterKind, THREE.ShaderMaterial>();

export function waterMaterialFor(materialName: string): THREE.Material | undefined {
  const kind = KIND_BY_MATERIAL[materialName];
  if (!kind) return undefined;
  let m = cache.get(kind);
  if (!m) {
    m = new THREE.ShaderMaterial({
      name: `${materialName}_Animated`,
      uniforms: { uTime: timeUniform, uNight: waterUniforms.uNight, uDetail: waterUniforms.uDetail },
      vertexShader: VERT,
      fragmentShader: FRAG_HEAD + FRAGS[kind],
    });
    cache.set(kind, m);
  }
  return m;
}

export function disposeWaterMaterials(): void {
  cache.forEach((m) => m.dispose());
  cache.clear();
}
