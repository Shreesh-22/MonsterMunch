import * as THREE from 'three';
import { occlusionGeometry } from './Occlusion';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { QualitySettings } from '../core/Quality';
import { waterMaterialFor } from './effects/WaterMaterials';

interface PaletteEntry { color: [number, number, number]; roughness: number; metalness: number; emissive: number }
type Palette = Record<string, PaletteEntry>;

export interface DistrictInfo { id: string; label: string; file: string; bounds_blender_xy: [number, number, number, number]; triangles: number; bytes: number }
export interface CityManifest {
  version: number; compression: 'draco' | 'none'; palette: string; collision: string; vegetation_lod_low?: string;
  world_bounds_blender_xy: [number, number, number, number]; spawn_blender_xy: [number, number];
  districts: DistrictInfo[];
  gameplay_zones: { name: string; xyz: [number, number, number]; radius: number }[];
}

export const windUniforms = {
  uTime: { value: 0 },
  uWindStrength: { value: 1.0 },
  uWindDir: { value: new THREE.Vector2(Math.cos(0.61), Math.sin(0.61)) },
};

const SWAY_MATERIAL = /^(L_|M_Trunk|M_Blossom|M_Flower)/;
const DOUBLE_SIDED = /^(M_Cliff|M_Grass)/; // terrain shell: cliff walls + grass lip
const GROUND = /^(EXP_)?(Terrain_Island|Roads_|Road_Dashes|Crosswalks|Park_Paths|Park_Path_Walls|Shore_Foam|Central_Plaza_Paving|Lot_Lines)/;
/** Objects that effects animate or look up by name: never instanced or merged. */
export const DYNAMIC_OBJECT = /^(Prop_Car|Prop_Van|Fountain_Jet_)/;

/** Cheap vertex-shader sway (rooted at the object's / instance's origin). */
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
#ifdef USE_INSTANCING
  mat4 swayM = modelMatrix * instanceMatrix;
#else
  mat4 swayM = modelMatrix;
#endif
  vec3 wpos = (swayM * vec4(0.0,0.0,0.0,1.0)).xyz;
  float phase = dot(wpos.xz, vec2(0.37, 0.71));
  float h = clamp(position.y / 5.0, 0.0, 1.3);
  float k = h * h * ${amplitude.toFixed(3)} * uWindStrength;
  float gust = 1.0 + 0.8 * smoothstep(0.4, 1.0, sin(uTime * 0.35 + wpos.x * 0.05) * sin(uTime * 0.21 + wpos.z * 0.04));
  float s = sin(uTime * 2.1 + phase) * 0.7 + sin(uTime * 4.9 + phase * 1.7) * 0.25 + 0.3;
  vec3 local = vec3(uWindDir.x, 0.0, -uWindDir.y);
  // convert world wind direction into the object's local frame (ignoring scale)
  local = normalize((inverse(mat3(swayM)) * local));
  transformed += local * k * s * gust;
  transformed.xz += vec2(sin(uTime * 3.3 + position.y * 2.0 + phase), cos(uTime * 2.7 + position.x * 2.0)) * k * 0.15;
}`);
  };
  mat.customProgramCacheKey = () => `sway${amplitude}`;
}

export interface LoadedCity {
  root: THREE.Group;
  manifest: CityManifest;
  districts: { info: DistrictInfo; root: THREE.Object3D }[];
  materials: Map<string, THREE.Material>;
  stats: { meshes: number; materials: number; lodSwaps: number; loadMs: number };
}

function meshNameOf(gltf: GLTF, obj: THREE.Object3D): string | undefined {
  const a = gltf.parser.associations.get(obj) as { meshes?: number } | undefined;
  return a?.meshes !== undefined ? (gltf.parser.json.meshes[a.meshes]?.name as string | undefined) : undefined;
}

/**
 * Loads every district GLB listed in the manifest in parallel (one progress bar, no per-district loading screens),
 * replaces materials with shared palette materials and returns one root group in Blender world coordinates.
 */
export async function loadFullCity(
  manifestUrl: string,
  quality: QualitySettings,
  onProgress: (fraction: number, label: string) => void,
): Promise<LoadedCity> {
  const t0 = performance.now();
  const base = manifestUrl.slice(0, manifestUrl.lastIndexOf('/') + 1);
  const manifest: CityManifest = await (await fetch(manifestUrl)).json();
  const palRes = await fetch(base + manifest.palette);
  const palette: Palette = palRes.ok ? await palRes.json() : {};

  const loader = new GLTFLoader();
  let draco: DRACOLoader | undefined;
  if (manifest.compression === 'draco') {
    draco = new DRACOLoader().setDecoderPath(`${import.meta.env.BASE_URL}draco/`);
    draco.preload();
    loader.setDRACOLoader(draco);
  }

  const totalBytes = manifest.districts.reduce((s, d) => s + d.bytes, 0);
  const loaded = new Map<string, number>();
  let done = 0;
  const report = () => {
    const b = [...loaded.values()].reduce((s, v) => s + v, 0);
    onProgress(Math.min(1, b / totalBytes) * 0.9 + (done / manifest.districts.length) * 0.1, `Loading city districts… ${done}/${manifest.districts.length}`);
  };
  const gltfs = await Promise.all(manifest.districts.map((d) => loader.loadAsync(base + d.file, (e) => {
    loaded.set(d.id, e.loaded); report();
  }).then((g) => { done++; loaded.set(d.id, d.bytes); report(); return g; })));

  // Low preset: decimated vegetation prototypes, keyed by Blender mesh name + material name
  const lod = new Map<string, THREE.BufferGeometry>();
  if (!quality.vegetationSway && manifest.vegetation_lod_low) {
    const lg = await loader.loadAsync(base + manifest.vegetation_lod_low);
    lg.scene.traverse((o) => {
      const m = o as THREE.Mesh; if (!m.isMesh) return;
      const name = meshNameOf(lg, m); if (!name) return;
      lod.set(`${name}|${(m.material as THREE.Material).name}`, m.geometry);
    });
  }
  draco?.dispose();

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
    // the island cliff walls are modelled facing inwards in places (Blender draws both sides): keep them two-sided
    if (DOUBLE_SIDED.test(name)) mat.side = THREE.DoubleSide;
    if (quality.vegetationSway && SWAY_MATERIAL.test(name)) addSway(mat, name.startsWith('L_') ? 0.35 : 0.3);
    shared.set(key, mat);
    return mat;
  };

  const root = new THREE.Group();
  root.name = 'City';
  let meshes = 0; let lodSwaps = 0;
  const districts: LoadedCity['districts'] = [];
  gltfs.forEach((gltf, i) => {
    const info = manifest.districts[i];
    const droot = gltf.scene; droot.name = `District_${info.id}`;
    droot.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      meshes++;
      if (/^Fountain_Jet_/.test(mesh.name) || /^Fountain_Jet_/.test(mesh.parent?.name ?? '')) { mesh.visible = false; return; }
      const swap = (m: THREE.Material) => { const nm = makeMat(m.name, m); if (nm !== m) m.dispose(); return nm; };
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map(swap) : swap(mesh.material);
      if (lod.size) {
        const g = lod.get(`${meshNameOf(gltf, mesh)}|${(mesh.material as THREE.Material).name}`);
        if (g) { mesh.geometry = g; lodSwaps++; }
      }
      const isWater = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).some((m) => (m as THREE.ShaderMaterial).isShaderMaterial);
      const isGround = isWater || GROUND.test(mesh.name) || GROUND.test(mesh.parent?.name ?? '');
      mesh.castShadow = quality.shadows && !isGround;
      mesh.receiveShadow = quality.shadows;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
    });
    root.add(droot);
    districts.push({ info, root: droot });
  });
  root.updateMatrixWorld(true);
  return { root, manifest, districts, materials: shared, stats: { meshes, materials: shared.size, lodSwaps, loadMs: Math.round(performance.now() - t0) } };
}

export interface OptimizeStats { meshesBefore: number; instancedGroups: number; instances: number; mergedGroups: number; mergedMeshes: number; drawablesAfter: number }

/**
 * Draw-call reduction that keeps appearance identical:
 *  - swaying vegetation (Medium/High) -> one InstancedMesh per prototype/material per 32 m cell
 *    (the sway shader needs each tree's own origin, which instancing keeps)
 *  - everything else static (unique meshes, and repeated props such as lamps, benches, signs, rocks;
 *    plus vegetation on Low where nothing sways) -> merged per material per 32 m cell (world-space geometry)
 * The 32 m cells keep frustum culling effective. Dynamic objects (cars, fountain jets) are left untouched.
 * Call AFTER effects have read the meshes they need (lamp bulbs, car lights).
 */
export function optimizeCity(city: LoadedCity, opts: { bakeVegetation: boolean; cell?: number }): OptimizeStats {
  const cell = opts.cell ?? 32;
  const root = city.root;
  root.updateMatrixWorld(true);
  const isDynamic = (o: THREE.Object3D) => { for (let p: THREE.Object3D | null = o; p && p !== root; p = p.parent) if (DYNAMIC_OBJECT.test(p.name)) return true; return false; };
  const all: THREE.Mesh[] = [];
  root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && !(m as THREE.InstancedMesh).isInstancedMesh && m.visible && !Array.isArray(m.material) && !isDynamic(m)) all.push(m); });
  const byGeo = new Map<THREE.BufferGeometry, THREE.Mesh[]>();
  for (const m of all) { const l = byGeo.get(m.geometry); if (l) l.push(m); else byGeo.set(m.geometry, [m]); }
  const out = new THREE.Group(); out.name = 'City_Optimized';
  const cellKey = (v: THREE.Vector3) => `${Math.floor(v.x / cell)},${Math.floor(v.z / cell)}`;
  const tmp = new THREE.Vector3(); const box = new THREE.Box3();
  let instancedGroups = 0, instances = 0, mergedGroups = 0, mergedMeshes = 0;

  // 1) instancing
  const inst = new Map<string, THREE.Mesh[]>();
  const singles: THREE.Mesh[] = [];
  const mayBake = (m: THREE.Mesh) => opts.bakeVegetation || !SWAY_MATERIAL.test((m.material as THREE.Material).name);
  byGeo.forEach((list, geo) => {
    if (list.length < 2) { singles.push(...list); return; }
    if (mayBake(list[0])) { singles.push(...list); return; }
    for (const m of list) {
      tmp.setFromMatrixPosition(m.matrixWorld);
      const k = `${geo.uuid}|${(m.material as THREE.Material).uuid}|${cellKey(tmp)}|${m.castShadow}`;
      const l = inst.get(k); if (l) l.push(m); else inst.set(k, [m]);
    }
  });
  inst.forEach((list) => {
    const first = list[0];
    const geometry = occlusionGeometry(first.geometry, Float32Array.from(list,m=>m.userData.occlusionId??0), true);
    const im = new THREE.InstancedMesh(geometry, first.material as THREE.Material, list.length);
    list.forEach((m, i) => im.setMatrixAt(i, m.matrixWorld));
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere(); im.computeBoundingBox();
    im.castShadow = first.castShadow; im.receiveShadow = first.receiveShadow;
    im.name = `Inst_${first.name}`; im.matrixAutoUpdate = false; im.updateMatrix();
    out.add(im);
    for (const m of list) m.removeFromParent();
    instancedGroups++; instances += list.length;
  });

  // 2) merging unique static meshes (skip shader water and swaying vegetation, whose shaders use the object origin)
  const merge = new Map<string, THREE.Mesh[]>();
  for (const m of singles) {
    const mat = m.material as THREE.Material;
    if ((mat as THREE.ShaderMaterial).isShaderMaterial || !mayBake(m)) continue;
    box.setFromObject(m); box.getCenter(tmp);
    const attrs = Object.keys(m.geometry.attributes).sort().join(',') + (m.geometry.index ? '|i' : '|n');
    const k = `${mat.uuid}|${cellKey(tmp)}|${m.castShadow}|${attrs}`;
    const l = merge.get(k); if (l) l.push(m); else merge.set(k, [m]);
  }
  merge.forEach((list) => {
    if (list.length < 2) return;
    const geos = list.map((m) => { const g=m.geometry.clone().applyMatrix4(m.matrixWorld); g.setAttribute('aOcclusionId',new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count).fill(m.userData.occlusionId??0),1)); return g; });
    const g = mergeGeometries(geos, false);
    geos.forEach((x) => x.dispose());
    if (!g) return;
    g.computeBoundingSphere(); g.computeBoundingBox();
    const first = list[0];
    const mm = new THREE.Mesh(g, first.material);
    mm.castShadow = first.castShadow; mm.receiveShadow = first.receiveShadow;
    mm.name = `Merged_${(first.material as THREE.Material).name}`; mm.matrixAutoUpdate = false; mm.updateMatrix();
    out.add(mm);
    for (const m of list) { m.removeFromParent(); if (byGeo.get(m.geometry)?.length === 1) m.geometry.dispose(); }
    mergedGroups++; mergedMeshes += list.length;
  });
  root.add(out);
  root.traverse(o=>{const m=o as THREE.Mesh;if(m.isMesh&&!m.geometry.hasAttribute('aOcclusionId'))m.geometry=occlusionGeometry(m.geometry,new Float32Array(m.geometry.attributes.position.count).fill(m.userData.occlusionId??0));});
  // drop now-empty nodes
  const empties: THREE.Object3D[] = [];
  // (only plain transform nodes: effect helpers such as the alarm halo Points must survive)
  root.traverse((o) => { if (o !== root && o !== out && (o.type === 'Object3D' || o.type === 'Group') && o.children.length === 0) empties.push(o); });
  empties.forEach((o) => o.removeFromParent());
  root.updateMatrixWorld(true);
  let drawables = 0; root.traverse((o) => { if ((o as THREE.Mesh).isMesh && o.visible) drawables++; });
  return { meshesBefore: all.length, instancedGroups, instances, mergedGroups, mergedMeshes, drawablesAfter: drawables };
}
