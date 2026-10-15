/** Independent landmark extraction from approved, unmodified source GLBs. */
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import * as THREE from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
const source=new URL('../../exports/full_city_v02/',import.meta.url),output=new URL('../../documentation/navigation-map/',import.meta.url);
const manifest=JSON.parse(await readFile(new URL('mmc_city_manifest.json',source)));
const requested=new Set(['Central_Plaza_Fountain','Library','Greenhouse','Community_Center','Shopping_Plaza','Bridge_Harbor','Bridge_Learning','Footbridge_Academy','Observatory','Academy','Apartments_A','Bridge_Food_Rd','Bridge_South_St']);
const landmarks=[],loader=new GLTFLoader();
for(const district of manifest.districts){
 const bytes=await readFile(new URL(district.file,source)),gltf=await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');gltf.scene.updateMatrixWorld(true);
 gltf.scene.traverse(object=>{
  if(requested.has(object.name)){
   const structural=new THREE.Box3();object.traverse(mesh=>{if(!mesh.isMesh)return;const mats=Array.isArray(mesh.material)?mesh.material:[mesh.material];if(mats.some(m=>/^M_(Wall|Roof)/.test(m.name)))structural.union(new THREE.Box3().setFromObject(mesh));});
   const bounds=structural.isEmpty()?new THREE.Box3().setFromObject(object):structural,point=bounds.getCenter(new THREE.Vector3());
   landmarks.push({name:object.name,district:district.id,kind:/bridge/i.test(object.name)?'bridge':'landmark',world:{x:point.x,z:point.z},bounds:{min:bounds.min.toArray(),max:bounds.max.toArray()},source:district.file,sourceSha256:createHash('sha256').update(bytes).digest('hex')});
  }
 });
 // Actual asphalt center samples validate road pixels independently of building positions.
 let road=null;gltf.scene.traverse(mesh=>{if(road||!mesh.isMesh||!/^Roads_Asphalt/.test(mesh.name))return;const pos=mesh.geometry.attributes.position,index=mesh.geometry.index;
  for(let i=0;i<(index?index.count:pos.count);i+=3){const a=new THREE.Vector3().fromBufferAttribute(pos,index?index.getX(i):i).applyMatrix4(mesh.matrixWorld),b=new THREE.Vector3().fromBufferAttribute(pos,index?index.getX(i+1):i+1).applyMatrix4(mesh.matrixWorld),c=new THREE.Vector3().fromBufferAttribute(pos,index?index.getX(i+2):i+2).applyMatrix4(mesh.matrixWorld);if(new THREE.Vector3().crossVectors(b.clone().sub(a),c.clone().sub(a)).y<.1)continue;const center=a.add(b).add(c).divideScalar(3);road={name:`Road surface: ${district.id}`,district:district.id,kind:'road',world:{x:center.x,z:center.z},source:district.file};break;}
 });if(road)landmarks.push(road);
 // Terrain extrema give geometric shoreline checks, without assuming an illustrated coastline.
 if(['harbor','learning_isle','observatory_heights'].includes(district.id)){
  let edge=null;gltf.scene.traverse(mesh=>{if(!mesh.isMesh||!/^Terrain_Island/.test(mesh.name))return;const pos=mesh.geometry.attributes.position;for(let i=0;i<pos.count;i++){const point=new THREE.Vector3().fromBufferAttribute(pos,i).applyMatrix4(mesh.matrixWorld);if(point.y>.1&&(!edge||point.x>edge.x))edge=point;}});
  if(edge)landmarks.push({name:`Waterfront edge: ${district.id}`,district:district.id,kind:'waterfront',world:{x:edge.x,z:edge.z},source:district.file});
 }
}
// Four continuous 8m road arms identify main intersections in the existing source-derived raster.
const svg=await readFile(new URL('../public/assets/minimap/city-map.svg',import.meta.url),'utf8');
const roadPath=svg.match(/<path fill="#6e5a48" d="([^"]+)"/)[1];
const rectangles=[...roadPath.matchAll(/M([-\d.]+) ([-\d.]+)h([-\d.]+)v([-\d.]+)/g)].map(m=>m.slice(1).map(Number));
const roadAt=(x,z)=>rectangles.some(([rx,rz,w,h])=>x>=rx&&x<rx+w&&z>=rz&&z<rz+h);
const candidates=[];for(let z=-95;z<105;z++)for(let x=-90;x<95;x++){
 if(!roadAt(x,z))continue;let junction=true;
 for(const [dx,dz]of [[1,0],[-1,0],[0,1],[0,-1]])for(let distance=1;distance<=8;distance++){if(!roadAt(x+dx*distance,z+dz*distance)){junction=false;break;}}
 if(junction)candidates.push({x,z});
}
const junctions=[];for(const point of candidates){if(junctions.some(p=>Math.hypot(point.x-p.x,point.z-p.z)<8))continue;junctions.push(point);}
for(const [i,world]of junctions.slice(0,4).entries())landmarks.push({name:`Main road intersection ${i+1}`,kind:'intersection',world,source:'Approved source-derived asphalt raster: city-map.svg',rasterPrecisionWorldUnits:.5});
await mkdir(output,{recursive:true});await writeFile(new URL('landmarks.json',output),JSON.stringify(landmarks,null,2));console.log('Extracted',landmarks.length,'landmark, bridge, road and waterfront checks');
