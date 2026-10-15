import type { Game } from '../core/Game';
import {CITY_MAP,facingDegrees,markerColor,type MapMarker} from './MapCoordinates';
export type {MapMarker} from './MapCoordinates';
export {facingDegrees} from './MapCoordinates';
export const LOCAL_MAP_DIAMETER=32;
// Orthographic artwork retains the previous map bounds; size and 32-unit coverage stay independent.
const {centerX:imageCenterX,centerZ:imageCenterZ,span:imageSpan}=CITY_MAP;
const unitsToMap=100/LOCAL_MAP_DIAMETER;
export function worldToMap(x:number,z:number,centerX=0,centerZ=0):{x:number;y:number}{
 return {x:50+(x-centerX)*unitsToMap,y:50+(z-centerZ)*unitsToMap};
}
/** Cached city artwork scrolls beneath a centered player; north and zoom stay fixed. */
export class Minimap {
 readonly element=document.createElement('div');
 private environment:HTMLImageElement;
 private player:SVGGElement;
 private markers:SVGGElement;
 private frame=0;
 private visible=false;
 private lastMap='';
 private lastHeading='';
 constructor(private getGame:()=>Game,onOpenMap:()=>void=()=>{}){
  this.element.className='mmc-minimap';this.element.setAttribute('role','group');this.element.setAttribute('aria-label','Local city minimap, north up. You are at the center; your arrow shows facing.');
  this.element.innerHTML='<div class="mmc-minimap__clip"><img class="mmc-map-environment" src="'+CITY_MAP.asset+'" alt="" draggable="false"><span class="mmc-minimap__north" aria-hidden="true">N</span><svg viewBox="0 0 100 100" aria-hidden="true"><g class="mmc-map-markers"></g><g class="mmc-map-player" transform="translate(50 50)"><circle r="3.6" fill="#fffbf2" stroke="#3b2a20" stroke-width=".6"/><path d="M0 -4.8L2.6 2.5L0 1.5L-2.6 2.5Z" fill="#ff4f7b" stroke="#3b2a20" stroke-width=".6" stroke-linejoin="round"/></g></svg></div><button type="button" class="mmc-minimap__badge" aria-label="Open city map (M)" title="City map (M)">M</button>';
  this.element.querySelector('button')!.addEventListener('click',onOpenMap);
  this.environment=this.element.querySelector('.mmc-map-environment')!;
  const size=`${imageSpan/LOCAL_MAP_DIAMETER*100}%`;
  this.environment.style.width=size;this.environment.style.height=size;
  this.player=this.element.querySelector('.mmc-map-player')!;this.markers=this.element.querySelector('.mmc-map-markers')!;
 }
 setVisible(visible:boolean):void{this.element.hidden=!visible;if(this.visible===visible)return;this.visible=visible;if(visible)this.tick();else cancelAnimationFrame(this.frame);}
 setMarkers(markers:readonly MapMarker[]):void{
  this.markers.replaceChildren();
  // Store world coordinates in fixed-zoom map units. The whole layer follows the same origin as the image.
  for(const marker of markers){
   if(marker.visible===false)continue;
   const circle=document.createElementNS('http://www.w3.org/2000/svg','circle');circle.setAttribute('cx',String(marker.position.x*unitsToMap));circle.setAttribute('cy',String(marker.position.z*unitsToMap));circle.setAttribute('r','1.5');circle.setAttribute('fill',markerColor(marker));
   const title=document.createElementNS(circle.namespaceURI,'title');title.textContent=marker.tooltip??marker.label;circle.append(title);this.markers.append(circle);
  }
 }
 dispose():void{this.visible=false;cancelAnimationFrame(this.frame);this.element.remove();}
 private tick=():void=>{
  if(!this.visible)return;
  const pose=this.getGame().playerPose;
  if(pose){
   const {x,z}=pose.position;
   // CSS percentages refer to the enlarged image, so each world unit still moves 1/32 of the circle.
   const mapTransform=`translate(${(-50+(imageCenterX-x)/imageSpan*100).toFixed(6)}%, ${(-50+(imageCenterZ-z)/imageSpan*100).toFixed(6)}%)`;
   if(mapTransform!==this.lastMap){
    this.environment.style.transform=mapTransform;
    this.markers.setAttribute('transform',`translate(${(50-x*unitsToMap).toFixed(5)} ${(50-z*unitsToMap).toFixed(5)})`);
    this.lastMap=mapTransform;
   }
   const heading=`translate(50 50) rotate(${facingDegrees(pose.heading).toFixed(2)})`;
   if(heading!==this.lastHeading){this.player.setAttribute('transform',heading);this.lastHeading=heading;}
  }
  this.frame=requestAnimationFrame(this.tick);
 };
}
