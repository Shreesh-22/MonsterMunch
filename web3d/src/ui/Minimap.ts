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
 private items:SVGGElement;
 private itemMarkers:{marker:MapMarker;el:SVGGElement}[]=[];
 private lastItems='';
 private frame=0;
 private visible=false;
 private lastMap='';
 private lastHeading='';
 constructor(private getGame:()=>Game,onOpenMap:()=>void=()=>{}){
  this.element.className='mmc-minimap';this.element.setAttribute('role','group');this.element.setAttribute('aria-label','Local city minimap, north up. You are at the center; your arrow shows facing.');
  this.element.innerHTML='<div class="mmc-minimap__clip"><img class="mmc-map-environment" src="'+CITY_MAP.asset+'" alt="" draggable="false"><span class="mmc-minimap__north" aria-hidden="true">N</span><svg viewBox="0 0 100 100" aria-hidden="true"><g class="mmc-map-markers"></g><g class="mmc-map-items"></g><g class="mmc-map-player" transform="translate(50 50)"><circle r="3.6" fill="#fffbf2" stroke="#3b2a20" stroke-width=".6"/><path d="M0 -4.8L2.6 2.5L0 1.5L-2.6 2.5Z" fill="#ff4f7b" stroke="#3b2a20" stroke-width=".6" stroke-linejoin="round"/></g></svg></div><button type="button" class="mmc-minimap__badge" aria-label="Open city map (M)" title="City map (M)">M</button>';
  this.element.querySelector('button')!.addEventListener('click',onOpenMap);
  this.environment=this.element.querySelector('.mmc-map-environment')!;
  const size=`${imageSpan/LOCAL_MAP_DIAMETER*100}%`;
  this.environment.style.width=size;this.environment.style.height=size;
  this.player=this.element.querySelector('.mmc-map-player')!;this.markers=this.element.querySelector('.mmc-map-markers')!;this.items=this.element.querySelector('.mmc-map-items')!;
 }
 setVisible(visible:boolean):void{this.element.hidden=!visible;if(this.visible===visible)return;this.visible=visible;if(visible)this.tick();else cancelAnimationFrame(this.frame);}
 setMarkers(markers:readonly MapMarker[]):void{
  this.markers.replaceChildren();this.items.replaceChildren();this.itemMarkers=[];this.lastItems='';
  const NS='http://www.w3.org/2000/svg';
  for(const marker of markers){
   if(marker.visible===false)continue;
   if(marker.category==='item'){
    // Neutral item marker: white disc, dark outline, "?" — never reveals Food / Not Food. Placed per frame (rim-clamped).
    const g=document.createElementNS(NS,'g') as SVGGElement;g.setAttribute('class','mmc-map-item'+(marker.highlight?' is-target':''));g.dataset.markerId=marker.id;
    // soft white halo with a thin dark edge so the marker reads on light and dark map areas
    const halo=document.createElementNS(NS,'circle');halo.setAttribute('r','5.6');halo.setAttribute('class','mmc-map-item__halo');halo.setAttribute('fill','#ffffff');halo.setAttribute('fill-opacity','.45');halo.setAttribute('stroke','#1f1a17');halo.setAttribute('stroke-opacity','.35');halo.setAttribute('stroke-width','.5');g.append(halo);
    if(marker.highlight){const ring=document.createElementNS(NS,'circle');ring.setAttribute('r','6.3');ring.setAttribute('class','mmc-map-item__ring');ring.setAttribute('fill','none');ring.setAttribute('stroke','#06b6d4');ring.setAttribute('stroke-width','1.3');g.append(ring);}
    const c=document.createElementNS(NS,'circle');c.setAttribute('r','3.9');c.setAttribute('fill','#ffffff');c.setAttribute('stroke','#120d0b');c.setAttribute('stroke-width','1.2');g.append(c);
    const t=document.createElementNS(NS,'text');t.setAttribute('text-anchor','middle');t.setAttribute('dy','1.9');t.setAttribute('font-size','5.4');t.setAttribute('font-weight','800');t.setAttribute('fill','#120d0b');t.textContent='?';g.append(t);
    const title=document.createElementNS(NS,'title');title.textContent=marker.tooltip??marker.label;g.append(title);
    this.items.append(g);this.itemMarkers.push({marker,el:g});continue;
   }
   const circle=document.createElementNS(NS,'circle');circle.setAttribute('cx',String(marker.position.x*unitsToMap));circle.setAttribute('cy',String(marker.position.z*unitsToMap));circle.setAttribute('r','1.5');circle.setAttribute('fill',markerColor(marker));
   const title=document.createElementNS(circle.namespaceURI,'title');title.textContent=marker.tooltip??marker.label;circle.append(title);this.markers.append(circle);
  }
  // draw the ringed target last so it sits on top of any overlapping marker
  for(const m of this.itemMarkers)if(m.marker.highlight)this.items.append(m.el);
  if(this.visible)this.placeItems(true);
 }
 /** Item marker screen positions (map units, 0–100) for tests: x, y, clamped-to-rim flag. */
 get itemMarkerPositions():{id:string;x:number;y:number;clamped:boolean;highlight:boolean}[]{return this.itemMarkers.map(({marker,el})=>({id:marker.id,x:+(el.dataset.x??'NaN'),y:+(el.dataset.y??'NaN'),clamped:el.dataset.clamped==='1',highlight:!!marker.highlight}));}
 private placeItems(force=false):void{
  const pose=this.getGame().playerPose;if(!pose||!this.itemMarkers.length)return;
  const {x:px,z:pz}=pose.position;const key=`${px.toFixed(2)},${pz.toFixed(2)}`;if(!force&&key===this.lastItems)return;this.lastItems=key;
  const RIM=42;const placed:{x:number;y:number}[]=[];
  for(const {el} of this.itemMarkers)el.style.display='none';
  // highlighted target first so overlap nudging moves the others, not the target
  const order=[...this.itemMarkers].sort((a,b)=>(b.marker.highlight?1:0)-(a.marker.highlight?1:0));
  for(const {marker,el} of order){
   let dx=(marker.position.x-px)*unitsToMap,dy=(marker.position.z-pz)*unitsToMap;const r=Math.hypot(dx,dy);let clamped=false;
   if(r>RIM){dx*=RIM/r;dy*=RIM/r;clamped=true;}
   // overlapping markers fan out slightly so each "?" stays visible
   for(let n=0;n<6&&placed.some(p=>Math.hypot(p.x-(50+dx),p.y-(50+dy))<7);n++){const a=Math.atan2(dy,dx)+Math.PI/2;dx+=Math.cos(a)*4;dy+=Math.sin(a)*4;}
   const x=50+dx,y=50+dy;placed.push({x,y});
   el.setAttribute('transform',`translate(${x.toFixed(3)} ${y.toFixed(3)})${clamped?' scale(.8)':''}`);el.style.display='';
   el.dataset.x=x.toFixed(3);el.dataset.y=y.toFixed(3);el.dataset.clamped=clamped?'1':'0';el.classList.toggle('is-offscreen',clamped);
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
   this.placeItems();
   if(heading!==this.lastHeading){this.player.setAttribute('transform',heading);this.lastHeading=heading;}
  }
  this.frame=requestAnimationFrame(this.tick);
 };
}
