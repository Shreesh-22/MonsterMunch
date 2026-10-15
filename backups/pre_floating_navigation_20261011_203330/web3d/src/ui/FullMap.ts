import type {Game} from '../core/Game';
import {CITY_MAP,worldToCityMap,facingDegrees,markerColor,type MapMarker} from './MapCoordinates';
const NS='http://www.w3.org/2000/svg';
/** Cached 2D image and SVG markers. No Three.js rendering resources. */
export class FullMap {
 readonly element=document.createElement('section');
 private viewport:HTMLElement;
 private canvas:HTMLElement;
 private player:SVGGElement;
 private playerSymbol:SVGGElement;
 private markers:SVGGElement;
 private visible=false;
 private zoom=1;
 private panX=0;
 private panY=0;
 private size=0;
 private drag:{id:number;x:number;y:number}|null=null;
 private events=new AbortController();
 private resize:ResizeObserver;
 constructor(private getGame:()=>Game,close:()=>void){
  this.element.className='mmc-scrim mmc-app-screen mmc-app-overlay mmc-map-overlay';this.element.hidden=true;this.element.dataset.screen='MAP';this.element.tabIndex=-1;this.element.setAttribute('role','dialog');this.element.setAttribute('aria-modal','true');this.element.setAttribute('aria-labelledby','mmc-city-map-title');
  this.element.innerHTML=`<div class="mmc-panel mmc-city-map"><header class="mmc-city-map__header"><div><h2 id="mmc-city-map-title" class="mmc-panel__title">Monster Munch City</h2><p class="mmc-body mmc-muted">Drag to explore · Scroll to zoom · M or Esc to close</p></div><button type="button" class="mmc-icon-btn mmc-map-close" aria-label="Close city map">×</button></header><div class="mmc-city-map__viewport" tabindex="0" role="region" aria-label="City map. Use arrow keys to pan and plus or minus to zoom."><div class="mmc-city-map__canvas"><img src="${CITY_MAP.asset}" alt="Accurate north-up map of all playable islands" draggable="false"><svg viewBox="0 0 100 100" aria-label="Map locations"><g class="mmc-city-map__markers"></g><g class="mmc-city-map__player"><g class="mmc-city-map__player-symbol"><circle class="mmc-city-map__pulse" r="2" fill="none" stroke="#fffbf2" stroke-width=".35"/><circle r="1.05" fill="#fffbf2" stroke="#3b2a20" stroke-width=".15"/><path d="M0 -1.5L.85 .9L0 .45L-.85 .9Z" fill="#ff4f7b" stroke="#3b2a20" stroke-width=".15" stroke-linejoin="round"/></g></g></svg></div><span class="mmc-city-map__north" aria-hidden="true">↑ N</span></div><footer class="mmc-city-map__footer"><div class="mmc-city-map__tools"><button type="button" class="mmc-btn mmc-btn--secondary mmc-btn--sm" data-map-control="out" aria-label="Zoom out">−</button><output class="mmc-city-map__zoom" aria-live="polite">100%</output><button type="button" class="mmc-btn mmc-btn--secondary mmc-btn--sm" data-map-control="in" aria-label="Zoom in">+</button><button type="button" class="mmc-btn mmc-btn--secondary mmc-btn--sm" data-map-control="center">Center on Player</button><button type="button" class="mmc-btn mmc-btn--secondary mmc-btn--sm" data-map-control="reset">Reset Zoom</button></div><div class="mmc-city-map__legend"><span><b aria-hidden="true">▲</b> You Are Here</span><span>Food Locations <small>(Coming Soon)</small></span></div></footer></div>`;
  this.viewport=this.element.querySelector('.mmc-city-map__viewport')!;this.canvas=this.element.querySelector('.mmc-city-map__canvas')!;this.player=this.element.querySelector('.mmc-city-map__player')!;this.playerSymbol=this.element.querySelector('.mmc-city-map__player-symbol')!;this.markers=this.element.querySelector('.mmc-city-map__markers')!;
  const signal=this.events.signal;
  this.element.querySelector('.mmc-map-close')!.addEventListener('click',close,{signal});
  this.element.querySelectorAll<HTMLButtonElement>('[data-map-control]').forEach(button=>button.addEventListener('click',()=>{switch(button.dataset.mapControl){case'in':this.setZoom(this.zoom*1.25);break;case'out':this.setZoom(this.zoom/1.25);break;case'center':this.centerOnPlayer();break;case'reset':this.zoom=1;this.panX=this.panY=0;this.paint();break;}},{signal}));
  this.viewport.addEventListener('wheel',event=>{event.preventDefault();const r=this.viewport.getBoundingClientRect();this.setZoom(this.zoom*Math.exp(-Math.max(-200,Math.min(200,event.deltaY))*.002),event.clientX-r.left-r.width/2,event.clientY-r.top-r.height/2);},{passive:false,signal});
  this.viewport.addEventListener('pointerdown',event=>{if(event.button!==0)return;this.drag={id:event.pointerId,x:event.clientX,y:event.clientY};this.viewport.setPointerCapture(event.pointerId);this.viewport.classList.add('is-dragging');},{signal});
  this.viewport.addEventListener('pointermove',event=>{if(!this.drag||this.drag.id!==event.pointerId)return;this.panX+=event.clientX-this.drag.x;this.panY+=event.clientY-this.drag.y;this.drag.x=event.clientX;this.drag.y=event.clientY;this.paint();},{signal});
  const end=()=>{this.drag=null;this.viewport.classList.remove('is-dragging');};this.viewport.addEventListener('pointerup',end,{signal});this.viewport.addEventListener('pointercancel',end,{signal});this.viewport.addEventListener('lostpointercapture',end,{signal});
  this.viewport.addEventListener('keydown',event=>{const directions:Record<string,[number,number]>={ArrowLeft:[40,0],ArrowRight:[-40,0],ArrowUp:[0,40],ArrowDown:[0,-40]};if(directions[event.key]){event.preventDefault();event.stopPropagation();const [x,y]=directions[event.key];this.panX+=x;this.panY+=y;this.paint();}else if(['+','=','-'].includes(event.key)){event.preventDefault();event.stopPropagation();this.setZoom(this.zoom*(event.key==='-'?.8:1.25));}},{signal});
  this.resize=new ResizeObserver(()=>{if(this.visible)this.layout();});this.resize.observe(this.viewport);
 }
 setVisible(visible:boolean):void{if(this.visible===visible)return;this.visible=visible;this.element.hidden=!visible;if(visible){this.zoom=1;this.panX=this.panY=0;this.layout();this.updatePlayer();}else{if(this.drag&&this.viewport.hasPointerCapture(this.drag.id))this.viewport.releasePointerCapture(this.drag.id);this.drag=null;}}
 setMarkers(markers:readonly MapMarker[]):void{
  this.markers.replaceChildren();for(const marker of markers){if(marker.visible===false)continue;const position=worldToCityMap(marker.position.x,marker.position.z),group=document.createElementNS(NS,'g');group.setAttribute('transform',`translate(${position.x} ${position.y})`);group.dataset.itemId=marker.id;const circle=document.createElementNS(NS,'circle');circle.setAttribute('r','.7');circle.setAttribute('fill',markerColor(marker));circle.setAttribute('stroke','#fffbf2');circle.setAttribute('stroke-width','.2');group.append(circle);if(marker.icon){const text=document.createElementNS(NS,'text');text.setAttribute('font-size','1');text.setAttribute('text-anchor','middle');text.setAttribute('dy','.35');text.textContent=marker.icon;group.append(text);}const title=document.createElementNS(NS,'title');title.textContent=marker.tooltip??marker.label;group.append(title);this.markers.append(group);}
 }
 dispose():void{this.events.abort();this.resize.disconnect();this.element.remove();}
 private updatePlayer():void{const pose=this.getGame().playerPose;if(!pose)return;const p=worldToCityMap(pose.position.x,pose.position.z);this.player.setAttribute('transform',`translate(${p.x} ${p.y}) rotate(${facingDegrees(pose.heading)})`);this.player.setAttribute('aria-label','You Are Here');}
 private layout():void{const previous=this.size;this.size=Math.min(this.viewport.clientWidth,this.viewport.clientHeight)*CITY_MAP.span/CITY_MAP.fitSpan;if(previous){this.panX*=this.size/previous;this.panY*=this.size/previous;}this.canvas.style.width=this.canvas.style.height=`${this.size}px`;this.paint();}
 private setZoom(value:number,anchorX=0,anchorY=0):void{const next=Math.max(1,Math.min(4,value)),ratio=next/this.zoom;this.panX=anchorX-(anchorX-this.panX)*ratio;this.panY=anchorY-(anchorY-this.panY)*ratio;this.zoom=next;this.paint();}
 private centerOnPlayer():void{const pose=this.getGame().playerPose;if(!pose)return;const p=worldToCityMap(pose.position.x,pose.position.z);this.panX=-(p.x/100-.5)*this.size*this.zoom;this.panY=-(p.y/100-.5)*this.size*this.zoom;this.paint();}
 private paint():void{if(this.size)this.playerSymbol.setAttribute('transform',`scale(${100*16/2.4/(this.size*this.zoom)})`);const xLimit=Math.max(0,(this.size*this.zoom-this.viewport.clientWidth)/2),yLimit=Math.max(0,(this.size*this.zoom-this.viewport.clientHeight)/2);this.panX=Math.max(-xLimit,Math.min(xLimit,this.panX));this.panY=Math.max(-yLimit,Math.min(yLimit,this.panY));this.canvas.style.transform=`translate(calc(-50% + ${this.panX}px),calc(-50% + ${this.panY}px)) scale(${this.zoom})`;this.element.querySelector('output')!.textContent=`${Math.round(this.zoom*100)}%`;this.element.querySelector<HTMLButtonElement>('[data-map-control="out"]')!.disabled=this.zoom===1;this.element.querySelector<HTMLButtonElement>('[data-map-control="in"]')!.disabled=this.zoom===4;}
}
