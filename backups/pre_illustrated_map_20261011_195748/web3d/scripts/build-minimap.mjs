/** Build a cached north-up vector map from the approved uncompressed district exports.
 * Reads original meshes; never writes city exports, manifests, or Blender files.
 * Run from web3d: node scripts/build-minimap.mjs
 */
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
const project = new URL('../../', import.meta.url);
const source = new URL('exports/full_city_v02/', project);
const destination = new URL('../public/assets/minimap/', import.meta.url);
const manifestBytes = await readFile(new URL('mmc_city_manifest.json', source));
const manifest = JSON.parse(manifestBytes);
const inventory = JSON.parse(await readFile(new URL('mmc_city_inventory.json', source)));
const cell = 0.5;
const [minX,minBY,maxX,maxBY] = manifest.world_bounds_blender_xy;
const bounds = { minX, maxX, minZ:-maxBY, maxZ:-minBY };
const width = Math.ceil((maxX-minX)/cell), height = Math.ceil((bounds.maxZ-bounds.minZ)/cell);
const grids = Object.fromEntries(['land','paths','roads','water','bridges'].map(k=>[k,new Uint8Array(width*height)]));
const hulls=[], buildingPoints=new Map(), bridgeNames=new Set(), sources=[], counts={};
const a=new THREE.Vector3(), b=new THREE.Vector3(), c=new THREE.Vector3();
function raster(grid, ax,az,bx,bz,cx,cz) {
 const denominator=(bz-cz)*(ax-cx)+(cx-bx)*(az-cz); if(Math.abs(denominator)<1e-8) return;
 const x0=Math.max(0,Math.floor((Math.min(ax,bx,cx)-minX)/cell)), x1=Math.min(width-1,Math.floor((Math.max(ax,bx,cx)-minX)/cell));
 const y0=Math.max(0,Math.floor((Math.min(az,bz,cz)-bounds.minZ)/cell)), y1=Math.min(height-1,Math.floor((Math.max(az,bz,cz)-bounds.minZ)/cell));
 for(let y=y0;y<=y1;y++) for(let x=x0;x<=x1;x++) {
  const px=minX+(x+.5)*cell,pz=bounds.minZ+(y+.5)*cell;
  const u=((bz-cz)*(px-cx)+(cx-bx)*(pz-cz))/denominator, v=((cz-az)*(px-cx)+(ax-cx)*(pz-cz))/denominator;
  if(u>=-1e-6&&v>=-1e-6&&u+v<=1.000001) grid[y*width+x]=1;
 }
}
function hull(points) {
 const list=[...new Map(points.map(p=>[p.join(','),p])).values()].sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
 const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
 const lower=[],upper=[];
 for(const p of list) {while(lower.length>1&&cross(lower.at(-2),lower.at(-1),p)<=0) lower.pop();lower.push(p);}
 for(const p of [...list].reverse()) {while(upper.length>1&&cross(upper.at(-2),upper.at(-1),p)<=0) upper.pop();upper.push(p);}
 return lower.slice(0,-1).concat(upper.slice(0,-1));
}
const loader=new GLTFLoader();
for(const district of manifest.districts) {
 const bytes=await readFile(new URL(district.file,source)); sources.push({file:district.file,sha256:createHash('sha256').update(bytes).digest('hex')});
 const gltf=await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');gltf.scene.updateMatrixWorld(true);
 const buildingNames=new Set(inventory.districts[district.id].buildings);
 gltf.scene.traverse(object=>{
  const mesh=object; if(!mesh.isMesh) return;
  const name=mesh.name, materials=Array.isArray(mesh.material)?mesh.material:[mesh.material];
  let category=/^Terrain_Island/.test(name)?'land':/^Roads_Asphalt__/.test(name)?'roads':/^(Roads_Walks__|Park_Paths__|Central_Plaza_Paving)/.test(name)?'paths':/^(Bridge_|Footbridge_)/.test(name)?'bridges':materials.some(m=>/^(M_PondWater|M_CanalFlow|M_WaterCanal|M_FountainWater|M_Waterfall|M_Water|M_WaterfallFlow)$/.test(m.name))?'water':null;
  const pos=mesh.geometry.getAttribute('position'),index=mesh.geometry.getIndex();
  let buildingName=null,bridgeName=null;
  for(let parent=mesh;parent;parent=parent.parent){
   if(buildingNames.has(parent.name))buildingName=parent.name;
   if(/^(Bridge_|Footbridge_)/.test(parent.name))bridgeName=parent.name;
  }
  if(buildingName){
   const key=`${district.id}|${buildingName}`;
   let entry=buildingPoints.get(key);
   if(!entry){entry={name:buildingName,district:district.id,points:[],structural:[]};buildingPoints.set(key,entry);}
   const structural=materials.some(material=>/^M_(Wall|Roof)/.test(material.name));
   for(let i=0;i<pos.count;i++){a.fromBufferAttribute(pos,i).applyMatrix4(mesh.matrixWorld);const point=[+a.x.toFixed(2),+a.z.toFixed(2)];entry.points.push(point);if(structural)entry.structural.push(point);}
  }
  if(!category) return;
  if(category==='bridges') bridgeNames.add(bridgeName||name);
  counts[category]=(counts[category]||0)+1;
  for(let i=0;i<(index?index.count:pos.count);i+=3) {
   a.fromBufferAttribute(pos,index?index.getX(i):i).applyMatrix4(mesh.matrixWorld);
   b.fromBufferAttribute(pos,index?index.getX(i+1):i+1).applyMatrix4(mesh.matrixWorld);
   c.fromBufferAttribute(pos,index?index.getX(i+2):i+2).applyMatrix4(mesh.matrixWorld);
   const upward=(b.z-a.z)*(c.x-a.x)-(b.x-a.x)*(c.z-a.z);if(upward<=1e-8) continue;
   raster(grids[category],a.x,a.z,b.x,b.z,c.x,c.z);
  }
 });
}
for(const entry of buildingPoints.values()){const points=hull(entry.structural.length?entry.structural:entry.points);if(points.length>=3)hulls.push({name:entry.name,district:entry.district,points});}
function rectangles(grid) {
 const rows=[];for(let y=0;y<height;y++){for(let x=0;x<width;){if(!grid[y*width+x]){x++;continue;}const start=x;while(x<width&&grid[y*width+x])x++;rows.push([minX+start*cell,bounds.minZ+y*cell,(x-start)*cell,cell]);}}
 // Merge matching horizontal spans vertically. Boundaries remain tied to actual mesh raster cells.
 const active=new Map(),out=[];
 for(let y=0;y<height;y++){
  const row=rows.filter(r=>r[1]===bounds.minZ+y*cell),next=new Map();
  for(const r of row){const key=`${r[0]},${r[2]}`,old=active.get(key);if(old){old[3]+=cell;next.set(key,old);}else next.set(key,r);}
  for(const [key,r]of active)if(!next.has(key))out.push(r);
  active.clear();for(const [key,r]of next)active.set(key,r);
 }
 return out.concat([...active.values()]);
}
const layers=Object.fromEntries(Object.entries(grids).map(([k,g])=>[k,rectangles(g)]));
// Padding fits the entire world bounding rectangle inside a circle, including corner islands.
const centerX=(minX+maxX)/2,centerZ=(bounds.minZ+bounds.maxZ)/2,span=Math.ceil(Math.hypot(maxX-minX,bounds.maxZ-bounds.minZ)+14);
const palette={land:'#9fdc7c',paths:'#fffbf2',roads:'#6e5a48',water:'#45c4ba',bridges:'#ffc23d'};
const paths=Object.entries(layers).map(([key,rs])=>`<path fill="${palette[key]}" d="${rs.map(([x,y,w,h])=>`M${x} ${y}h${w}v${h}h${-w}z`).join('')}"/>`).join('');
const buildings=hulls.map(h=>`<polygon points="${h.points.map(p=>p.join(',')).join(' ')}" fill="#b9b0ff" stroke="#6553db" stroke-width="0.55" stroke-linejoin="round"/>`).join('');
const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${centerX-span/2} ${centerZ-span/2} ${span} ${span}"><title>Monster Munch City: actual district mesh projection, north up</title><rect x="${centerX-span/2}" y="${centerZ-span/2}" width="${span}" height="${span}" fill="#dcf5f2"/>${paths}${buildings}</svg>`;
const metadata={version:1,footprints:'Structural wall/roof hulls; decoration-only entries fall back to their own mesh hull',coordinates:'Three.js x/z; north = -Z = Blender +Y',bounds,centerX,centerZ,span,cell,districts:manifest.districts.map(({id,label,bounds_blender_xy})=>({id,label,bounds_blender_xy})),bridges:[...bridgeNames].sort(),buildings:hulls.length,counts,rectangles:Object.fromEntries(Object.entries(layers).map(([k,v])=>[k,v.length])),sources,manifestSha256:createHash('sha256').update(manifestBytes).digest('hex')};
await mkdir(destination,{recursive:true});await writeFile(new URL('city-map.svg',destination),svg);await writeFile(new URL('city-map.json',destination),JSON.stringify(metadata,null,2));console.log({bounds,span,bridges:metadata.bridges,buildings:hulls.length,counts,svgBytes:Buffer.byteLength(svg)});
