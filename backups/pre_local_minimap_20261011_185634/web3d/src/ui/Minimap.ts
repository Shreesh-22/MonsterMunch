import type { Game } from '../core/Game';
export interface MapMarker { id:string; position:{x:number;z:number}; label:string }
const centerX=2.5,centerZ=4.5,span=296;
export function worldToMap(x:number,z:number):{x:number;y:number}{return {x:50+(x-centerX)/span*100,y:50+(z-centerZ)/span*100};}
export const facingDegrees=(heading:number)=>180-heading*180/Math.PI;
/** One cached mesh-derived image; only the player transform changes each animation frame. */
export class Minimap {
 readonly element=document.createElement('div');
 private player:SVGGElement;
 private markers:SVGGElement;
 private frame=0;
 private visible=false;
 private last='';
 constructor(private getGame:()=>Game){
  this.element.className='mmc-minimap';this.element.setAttribute('role','img');this.element.setAttribute('aria-label','City minimap, north up. Your arrow shows position and facing.');
  this.element.innerHTML='<img src="/assets/minimap/city-map.svg" alt="" draggable="false"><span class="mmc-minimap__north" aria-hidden="true">N</span><svg viewBox="0 0 100 100" aria-hidden="true"><g class="mmc-map-markers"></g><g class="mmc-map-player"><circle r="3.6" fill="#fffbf2" stroke="#3b2a20" stroke-width=".6"/><path d="M0 -4.8L2.6 2.5L0 1.5L-2.6 2.5Z" fill="#ff4f7b" stroke="#3b2a20" stroke-width=".6" stroke-linejoin="round"/></g></svg>';
  this.player=this.element.querySelector('.mmc-map-player')!;this.markers=this.element.querySelector('.mmc-map-markers')!;
 }
 setVisible(visible:boolean):void{this.element.hidden=!visible;if(this.visible===visible)return;this.visible=visible;if(visible)this.tick();else cancelAnimationFrame(this.frame);}
 setMarkers(markers:readonly MapMarker[]):void{
  this.markers.replaceChildren();
  for(const marker of markers){const p=worldToMap(marker.position.x,marker.position.z),circle=document.createElementNS('http://www.w3.org/2000/svg','circle');circle.setAttribute('cx',String(p.x));circle.setAttribute('cy',String(p.y));circle.setAttribute('r','1.5');circle.setAttribute('fill','#6553db');const title=document.createElementNS(circle.namespaceURI,'title');title.textContent=marker.label;circle.append(title);this.markers.append(circle);}
 }
 private tick=():void=>{
  if(!this.visible)return;
  const pose=this.getGame().playerPose;
  if(pose){const p=worldToMap(pose.position.x,pose.position.z),transform=`translate(${p.x.toFixed(3)} ${p.y.toFixed(3)}) rotate(${facingDegrees(pose.heading).toFixed(2)})`;if(transform!==this.last){this.player.setAttribute('transform',transform);this.last=transform;}}
  this.frame=requestAnimationFrame(this.tick);
 };
}
