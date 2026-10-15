import * as THREE from 'three';
import type { LoadedCity } from './CityLoader';

// Approved export inventory: palette materials are also reused by roads, cars and props.
const BUILDING_NAMES=new Set(["Academy", "Apartments_A", "Apartments_B", "Bakery", "Burger_Diner", "Burger_Diner_RoofBurger", "Cafe_Corner", "Community_Center", "Corner_Store", "Cottage_C", "Cottage_H", "Fries_Kiosk", "Gazebo", "Greenhouse", "Grocery_Market", "House_D", "House_G", "House_I", "House_J", "House_K", "Ice_Cream", "Innovation_Pavilion", "Lab_Annex", "Library", "Observatory", "Park_Greenhouse", "Pizza_Shop", "Pizza_Slice_Sign", "Research_Annex_2", "Research_Lab", "Shop_E2", "Shop_E3", "Shop_S1", "Shop_S2", "Shopping_Plaza", "Supermart", "Townhouses_A", "Townhouses_B"]);
const SAMPLE_HEIGHTS=[1.15,.85,.55];

interface Occluder { id:number; name:string; kind:'building'|'tree'; meshes:THREE.Mesh[]; bounds:THREE.Box3; opacity:number; blocked:boolean; hold:number }
/** Logical identities survive material merging and vegetation instancing. */
export class CharacterOcclusion {
  readonly objects:Occluder[]=[];
  private readonly raycaster=new THREE.Raycaster();
  private readonly point=new THREE.Vector3();
  private readonly projected=new THREE.Vector3();
  private readonly screen=new THREE.Vector2();
  private readonly boxHit=new THREE.Vector3();
  private readonly hits:THREE.Intersection[]=[];
  private readonly texture:THREE.DataTexture;
  private readonly pixels:Uint8Array;
  private elapsed=1;
  /** Character height multiplier (Munch's visual scale); sample points follow the visible body. */
  heightScale=1;
  constructor(city:LoadedCity) {
    const groups=new Map<THREE.Object3D,{kind:'building'|'tree';meshes:THREE.Mesh[]}>();
    for(const district of city.districts) district.root.traverse(o=>{
      const mesh=o as THREE.Mesh;if(!mesh.isMesh||!mesh.visible||Array.isArray(mesh.material))return;
      let owner:THREE.Object3D=mesh;while(owner.parent&&owner.parent!==district.root)owner=owner.parent;
      const material=mesh.material as THREE.Material;
      const kind=BUILDING_NAMES.has(owner.name)&&!/^L_|^M_(Trunk|Grass|Water)/.test(material.name)?'building':/^L_/.test(material.name)&&/Tree/i.test(owner.name)?'tree':null;
      if(kind){const group=groups.get(owner);if(group)group.meshes.push(mesh);else groups.set(owner,{kind,meshes:[mesh]});}
    });
    for(const [owner,group] of groups){
      // Include all structural surfaces of a building, but never landscaping or ground.
      if(group.kind==='building')owner.traverse(o=>{const m=o as THREE.Mesh;if(m.isMesh&&m.visible&&!Array.isArray(m.material)&&!/^L_|^M_(Trunk|Grass|Water)/.test((m.material as THREE.Material).name)&&!group.meshes.includes(m))group.meshes.push(m);});
      const id=this.objects.length+1,bounds=new THREE.Box3();
      for(const mesh of group.meshes){mesh.geometry.computeBoundingBox();mesh.geometry.computeBoundingSphere();bounds.union(mesh.geometry.boundingBox!.clone().applyMatrix4(mesh.matrixWorld));mesh.userData.occlusionId=id;}
      if(group.kind==='tree')bounds.expandByScalar(.6);
      this.objects.push({id,name:owner.name,kind:group.kind,meshes:group.meshes,bounds,opacity:1,blocked:false,hold:0});
    }
    this.pixels=new Uint8Array((this.objects.length+1)*4).fill(255);
    this.texture=new THREE.DataTexture(this.pixels,this.objects.length+1,1,THREE.RGBAFormat);this.texture.needsUpdate=true;
    const affected=new Set<THREE.Material>();for(const object of this.objects)for(const mesh of object.meshes)affected.add(mesh.material as THREE.Material);
    for(const material of affected){
      const compile=material.onBeforeCompile,cache=material.customProgramCacheKey.bind(material);
      material.onBeforeCompile=(shader,renderer)=>{
        compile.call(material,shader,renderer);
        shader.uniforms.uOcclusion={value:this.texture};shader.uniforms.uOcclusionWidth={value:this.objects.length+1};
        shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nattribute float aOcclusionId; varying float vOcclusionId;').replace('#include <begin_vertex>','#include <begin_vertex>\nvOcclusionId=aOcclusionId;');
        shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nuniform sampler2D uOcclusion; uniform float uOcclusionWidth; varying float vOcclusionId;').replace('#include <alphatest_fragment>',`#include <alphatest_fragment>
float visibility=texture2D(uOcclusion,vec2((vOcclusionId+.5)/uOcclusionWidth,.5)).r;
// Stable ordered coverage transparency preserves opaque depth ordering and batching.
vec2 cell=mod(floor(gl_FragCoord.xy),4.0);
float threshold=mod(cell.x*2.0+cell.y*3.0,4.0)*4.0+mod(cell.x+cell.y*2.0,4.0);
if(visibility<.999 && (threshold+.5)/16.0>visibility)discard;`);
      };
      material.customProgramCacheKey=()=>`${cache()}|character-occlusion-v1`;material.needsUpdate=true;
    }
  }
  update(camera:THREE.Camera,player:Readonly<THREE.Vector3>,dt:number,enabled=true):void {
    this.elapsed+=dt;
    if(this.elapsed>=1/15){
      this.elapsed=0;camera.updateMatrixWorld();for(const object of this.objects)object.blocked=false;
      if(enabled)for(const height of SAMPLE_HEIGHTS){
        this.point.copy(player);this.point.y+=height*this.heightScale;this.projected.copy(this.point).project(camera);this.screen.set(this.projected.x,this.projected.y);
        this.raycaster.setFromCamera(this.screen,camera);this.raycaster.far=this.raycaster.ray.origin.distanceTo(this.point)-.08;
        for(const object of this.objects){
          if(object.blocked||!this.raycaster.ray.intersectBox(object.bounds,this.boxHit)||this.boxHit.distanceTo(this.raycaster.ray.origin)>this.raycaster.far)continue;
          this.hits.length=0;this.raycaster.intersectObjects(object.meshes,false,this.hits);if(this.hits.length)object.blocked=true;
        }
      }
    }
    let changed=false;
    for(const object of this.objects){object.hold=object.blocked?.1:Math.max(0,object.hold-dt);const target=object.blocked||object.hold>0?.3:1;const next=THREE.MathUtils.clamp(target,object.opacity-dt*.7/.25,object.opacity+dt*.7/.25);if(next!==object.opacity){object.opacity=next;this.pixels[object.id*4]=Math.round(next*255);changed=true;}}
    if(changed)this.texture.needsUpdate=true;
  }
  dispose():void {this.texture.dispose();this.objects.length=0;this.hits.length=0;}
}

/** Share vertex buffers; only the inexpensive identity attribute belongs to this batch. */
export function occlusionGeometry(source:THREE.BufferGeometry,ids:Float32Array,instanced=false):THREE.BufferGeometry {
  const geometry=new THREE.BufferGeometry();geometry.index=source.index;
  for(const [name,attribute]of Object.entries(source.attributes))geometry.setAttribute(name,attribute);
  geometry.boundingBox=source.boundingBox;geometry.boundingSphere=source.boundingSphere;
  geometry.setAttribute('aOcclusionId',instanced?new THREE.InstancedBufferAttribute(ids,1):new THREE.BufferAttribute(ids,1));return geometry;
}
