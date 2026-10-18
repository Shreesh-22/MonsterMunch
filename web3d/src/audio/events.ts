/** Audio-only notifications. No score, persistence, navigation or research callbacks are allowed here. */
export type AudioEvent =
 | { type:'timer'; scope:string; remaining:number; running:boolean; expired:boolean }
 | { type:'timer-cancel'; scope:string }
 | { type:'knn-stage'; scope:string; stage:string; skipped:boolean }
 | { type:'knn-neighbor'|'knn-vote'; scope:string; index:number; skipped:boolean }
 | { type:'knn-end'; scope:string }
 | { type:'outcome'; correct:boolean }
 | { type:'inspect'|'training-item' }
 | { type:'round-end'; reason:'time'|'all-items' }
 | { type:'clue-open' }
 | { type:'clue-countdown'; remaining:number }
 | { type:'clue-ready' }
 | { type:'clue-continue' };
let serial=0;
export const audioScope=()=>`audio-${++serial}`;
const listeners=new Set<(event:AudioEvent)=>void>();
export function onAudioEvent(listener:(event:AudioEvent)=>void):()=>void {listeners.add(listener);return()=>listeners.delete(listener);}
export function emitAudio(event:AudioEvent):void {for(const listener of listeners){try{listener(event);}catch{/* Audio must never break gameplay. */}}}
