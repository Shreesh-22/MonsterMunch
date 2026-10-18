import * as THREE from 'three';
import { distanceAttenuation } from './SpatialAudioManager';
interface WaterPatch { bounds:THREE.Box3; triangles:THREE.Triangle[] }
/** Scene-derived geometry cached once after load/quality rebuild. Never traverse the scene per frame. */
export class EnvironmentAudio {
  readonly trees:THREE.Vector3[]=[];
  readonly water:WaterPatch[]=[];
  private scratch=new THREE.Vector3();
  private closest=new THREE.Vector3();
  constructor(root:THREE.Object3D){
    root.updateMatrixWorld(true);const dedupe=new Set<string>();
    root.traverse(object=>{
      const mesh=object as THREE.Mesh;if(!mesh.isMesh)return;
      const materials=Array.isArray(mesh.material)?mesh.material:[mesh.material];
      if(materials.some(m=>/^(M_FountainWater|M_Water|M_PondWater|M_WaterCanal|M_CanalFlow|M_Waterfall|M_WaterfallFlow)(_Animated)?$/.test(m.name))){
        const geometry=mesh.geometry,positions=geometry.getAttribute('position'),index=geometry.index;const triangles:THREE.Triangle[]=[];
        const read=(i:number)=>new THREE.Vector3().fromBufferAttribute(positions,index?index.getX(i):i).applyMatrix4(mesh.matrixWorld).setY(0);
        for(let i=0;i<(index?.count??positions.count);i+=3)triangles.push(new THREE.Triangle(read(i),read(i+1),read(i+2)));
        const bounds=new THREE.Box3().setFromObject(mesh);bounds.min.y=0;bounds.max.y=0;this.water.push({bounds,triangles});
      }
      if(!/Tree|Pine|Willow|Oak|Birch|Blossom/i.test(mesh.name))return;
      const add=(p:THREE.Vector3)=>{const key=`${Math.round(p.x)},${Math.round(p.z)}`;if(!dedupe.has(key)){dedupe.add(key);this.trees.push(p.setY(0));}};
      if((mesh as THREE.InstancedMesh).isInstancedMesh){const instanced=mesh as THREE.InstancedMesh,matrix=new THREE.Matrix4();for(let i=0;i<instanced.count;i++){instanced.getMatrixAt(i,matrix);add(new THREE.Vector3().setFromMatrixPosition(matrix).applyMatrix4(mesh.matrixWorld));}}
      else add(mesh.getWorldPosition(new THREE.Vector3()));
    });
  }
  sample(position:{x:number;z:number}):{water:number;leaves:number;waterDistance:number;treeDistance:number}{
    this.scratch.set(position.x,0,position.z);let waterDistance=30,treeDistance=24;const closest=this.closest;
    for(const patch of this.water){if(patch.bounds.distanceToPoint(this.scratch)>=waterDistance)continue;
      for(const triangle of patch.triangles){triangle.closestPointToPoint(this.scratch,closest);waterDistance=Math.min(waterDistance,closest.distanceTo(this.scratch));}}
    for(const tree of this.trees)treeDistance=Math.min(treeDistance,tree.distanceTo(this.scratch));
    return {water:.33*distanceAttenuation(waterDistance,3,28),leaves:this.trees.length?.22*distanceAttenuation(treeDistance,3,24):.035,waterDistance,treeDistance};
  }
  get diagnostics(){return {treePositions:this.trees.length,waterPatches:this.water.length,waterTriangles:this.water.reduce((n,p)=>n+p.triangles.length,0)};}
}
