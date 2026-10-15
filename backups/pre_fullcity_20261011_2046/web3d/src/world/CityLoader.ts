import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { QualitySettings } from '../core/Quality';
import { waterMaterialFor } from './effects/WaterMaterials';

interface PaletteEntry { color: [number, number, number]; roughness: number; metalness: number; emissive: number }
type Palette = Record<string, PaletteEntry>;

export const windUniforms = {
  uTime: { value: 0 },
  uWindStrength: { value: 1.0 },
  uWindDir: { value: new THREE.Vector2(Math.cos(0.61), Math.sin(0.61)) },
};

const SWAY_MATERIAL = /^(L_|M_Trunk|M_Blossom|M_Flower)/;

/** Adds a cheap vertex-shader sway (rooted at the object's origin) to a material. */
function addSway(mat: THREE.Material, amplitude: number): void {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = windUniforms.uTime;
    shader.uniforms.uWindStrength = windUniforms.uWindStrength;
    shader.uniforms.uWindDir = windUniforms.uWindDir;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
uniform float uTime; uniform float uWindStrength; uniform vec2 uWindDir;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
{
  vec3 wpos = (modelMatrix * vec4(0.0,0.0,0.0,1.0)).xyz;
  float phase = dot(wpos.xz, vec2(0.37, 0.71));
  float h = clamp(position.y / 5.0, 0.0, 1.3);
  float k = h * h * ${amplitude.toFixed(3)} * uWindStrength;
  float gust = 1.0 + 0.8 * smoothstep(0.4, 1.0, sin(uTime * 0.35 + wpos.x * 0.05) * sin(uTime * 0.21 + wpos.z * 0.04));
  float s = sin(uTime * 2.1 + phase) * 0.7 + sin(uTime * 4.9 + phase * 1.7) * 0.25 + 0.3;
  vec3 local = vec3(uWindDir.x, 0.0, -uWindDir.y);
  // convert world wind direction into the object's local frame (ignoring scale)
  local = normalize((inverse(mat3(modelMatrix)) * local));
  transformed += local * k * s * gust;
  transformed.xz += vec2(sin(uTime * 3.3 + position.y * 2.0 + phase), cos(uTime * 2.7 + position.x * 2.0)) * k * 0.15;
}`);
  };
  mat.customProgramCacheKey = () => `sway${amplitude}`;
}

export interface LoadedCity {
  root: THREE.Group;
  materials: Map<string, THREE.Material>;
  stats: { meshes: number; materials: number };
}

export async function loadCity(
  glbUrl: string,
  paletteUrl: string,
  quality: QualitySettings,
  onProgress: (fraction: number) => void,
): Promise<LoadedCity> {
  const palRes = await fetch(paletteUrl);
  const palette: Palette = palRes.ok ? await palRes.json() : {};
  const gltf = await new GLTFLoader().loadAsync(glbUrl, (e) => {
    if (e.total) onProgress(e.loaded / e.total);
  });
  const root = gltf.scene;
  const shared = new Map<string, THREE.Material>();

  const makeMat = (name: string, original: THREE.Material): THREE.Material => {
    const key = name || original.uuid;
    const cached = shared.get(key);
    if (cached) return cached;
    const water = waterMaterialFor(name);
    if (water) { shared.set(key, water); return water; }
    const p = palette[name];
    const color = p ? new THREE.Color().setRGB(p.color[0], p.color[1], p.color[2], THREE.LinearSRGBColorSpace)
      : ((original as THREE.MeshStandardMaterial).color?.clone() ?? new THREE.Color(0xcccccc));
    const emissiveAmt = p?.emissive ?? 0;
    const params = { color, emissive: emissiveAmt > 0.05 ? color.clone().multiplyScalar(Math.min(emissiveAmt, 1)) : new THREE.Color(0) };
    const mat: THREE.Material = quality.standardMaterials
      ? new THREE.MeshStandardMaterial({ ...params, roughness: Math.max(p?.roughness ?? 0.7, 0.35), metalness: Math.min(p?.metalness ?? 0, 0.25) })
      // ^ no environment map is loaded (performance), and a fully metallic PBR surface with nothing to reflect renders black.
      : new THREE.MeshLambertMaterial(params);
    mat.name = name;
    if (quality.vegetationSway && SWAY_MATERIAL.test(name)) addSway(mat, name.startsWith('L_') ? 0.35 : 0.3);
    shared.set(key, mat);
    return mat;
  };

  let meshes = 0;
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    meshes++;
    // the Blender jets were animated by shaders + shape keys that glTF cannot carry; Fountain.ts replaces them
    if (/^Fountain_Jet_/.test(mesh.name) || /^Fountain_Jet_/.test(mesh.parent?.name ?? '')) { mesh.visible = false; return; }
    const swap = (m: THREE.Material) => {
      const nm = makeMat(m.name, m);
      if (nm !== m) m.dispose();
      return nm;
    };
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(swap) : swap(mesh.material);
    const isWater = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).some((m) => (m as THREE.ShaderMaterial).isShaderMaterial);
    const isGround = isWater || /^EXP_(Terrain|Roads|Park_Paths)/.test(mesh.name) || /^EXP_(Terrain|Roads|Park_Paths)/.test(mesh.parent?.name ?? '');
    mesh.castShadow = quality.shadows && !isGround;
    mesh.receiveShadow = quality.shadows;
    mesh.matrixAutoUpdate = false; // static world: skip per-frame matrix work
    mesh.updateMatrix();
  });
  root.updateMatrixWorld(true);
  return { root, materials: shared, stats: { meshes, materials: shared.size } };
}
