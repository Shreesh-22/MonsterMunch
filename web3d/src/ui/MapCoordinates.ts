/** Shared by the offline orthographic export, minimap and full-city map. */
export const CITY_MAP={centerX:2.5,centerZ:4.5,span:296,fitSpan:232,asset:`${import.meta.env.BASE_URL}assets/minimap/city-illustrated.webp`,fullAsset:`${import.meta.env.BASE_URL}assets/minimap/city-floating.webp`} as const;
export function worldToCityMap(x:number,z:number):{x:number;y:number}{return {x:50+(x-CITY_MAP.centerX)/CITY_MAP.span*100,y:50+(z-CITY_MAP.centerZ)/CITY_MAP.span*100};}
export function cityMapToWorld(x:number,y:number):{x:number;z:number}{return {x:CITY_MAP.centerX+(x-50)/100*CITY_MAP.span,z:CITY_MAP.centerZ+(y-50)/100*CITY_MAP.span};}
export interface MapMarker {id:string;position:{x:number;z:number};label:string;category?:'food'|'non-food'|'location'|'item';visible?:boolean;icon?:string;tooltip?:string;/** Ring this marker (e.g. the guide's current target). */highlight?:boolean}
export const facingDegrees=(heading:number)=>180-heading*180/Math.PI;
export function markerColor(marker:MapMarker):string{return marker.category==='item'?'#ffffff':marker.category==='food'?'#e75d79':marker.category==='non-food'?'#557ac9':'#6553db';}
