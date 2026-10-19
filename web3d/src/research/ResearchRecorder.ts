import { ActivityEventSchema, FeedbackSchema, JournalSchema, RetrainingSchema, notCollected, notApplicable, recorded, randomRecordId, type ActivityEvent, type ActivityEventType, type FeedbackRecord, type ResearchJournal, type RetrainingEvent } from './schema';
export const RESEARCH_KEY_PREFIX='mmc.research.v1:';
export interface ResearchClock { iso():string; monotonic():number }
const realClock:ResearchClock={iso:()=>new Date().toISOString(),monotonic:()=>performance.now()};
type Metadata=ActivityEvent['metadata'];
export class ResearchRecorder {
 private journals=new Map<string,ResearchJournal>();private dirty=new Set<string>();private unreadable=new Set<string>();private timer:ReturnType<typeof setTimeout>|null=null;
 private current:string|null=null;private screen='MAIN_MENU';private active=false;private since=0;private visitActiveStart=0;
 onSaved:((sessionId:string)=>void)|null=null;
 lastError:string|null=null;onError:((message:string)=>void)|null=null;
 constructor(private storage:Pick<Storage,'getItem'|'setItem'>,private clock:ResearchClock=realClock,private makeId:()=>string=randomRecordId){}
 private fail(error:unknown):void{this.lastError=error instanceof Error?error.message:String(error);this.onError?.(this.lastError);}
 private journal(id:string):ResearchJournal{
  let result=this.journals.get(id);if(result)return result;
  result={schemaVersion:1,sessionId:id,firstObservedAt:this.clock.iso(),events:[],activeMs:0,screenActiveMs:{},feedback:[],retraining:[]};
  try{const raw=this.storage.getItem(RESEARCH_KEY_PREFIX+id);if(raw){const parsed=JournalSchema.parse(JSON.parse(raw));if(parsed.sessionId!==id)throw new Error('Research journal belongs to another session.');result=parsed;}}
  catch(e){this.unreadable.add(id);this.fail(new Error('Research journal could not be read; original data preserved. '+String(e)));}
  this.journals.set(id,result);return result;
 }
 private queue(id:string):void{this.dirty.add(id);if(this.timer===null)this.timer=setTimeout(()=>{this.timer=null;this.flush();},200);}
 private accrue():void{const now=this.clock.monotonic();if(this.current&&this.active){const elapsed=Math.max(0,now-this.since),j=this.journal(this.current);j.activeMs+=elapsed;j.screenActiveMs[this.screen]=(j.screenActiveMs[this.screen]??0)+elapsed;if(elapsed)this.dirty.add(this.current);}this.since=now;}
 record(sessionId:string,type:ActivityEventType,options:{itemId?:string;metadata?:Metadata;dedupeKey?:string;at?:string;screen?:string}={}):ActivityEvent|null{
  try{
   const j=this.journal(sessionId);
   if(options.dedupeKey&&j.events.some(e=>e.dedupeKey.status==='recorded'&&e.dedupeKey.value===options.dedupeKey))return null;
   const event=ActivityEventSchema.parse({id:this.makeId(),sessionId,type,at:options.at??this.clock.iso(),screen:options.screen??(sessionId===this.current?this.screen:'not_observed'),itemId:options.itemId?recorded(options.itemId):notApplicable('No item associated with this event.'),metadata:options.metadata??{},dedupeKey:options.dedupeKey?recorded(options.dedupeKey):notCollected('Repeatable activity event.')});
   if(j.events.some(e=>e.id===event.id))throw new Error('Duplicate event ID rejected.');
   j.events.push(event);this.queue(sessionId);return event;
  }catch(e){this.fail(e);return null;}
 }
 begin(sessionId:string,isNew:boolean):void{
  if(this.current)this.endVisit();this.current=sessionId;this.screen='MAIN_MENU';this.active=false;this.since=this.clock.monotonic();this.journal(sessionId);
  this.record(sessionId,isNew?'session_started':'session_resumed',{...(isNew?{dedupeKey:'session_started'}:{}),metadata:{reason:isNew?'new_adventure':'saved_adventure'}});
 }
 private endVisit():void{if(!this.current)return;this.accrue();this.record(this.current,'screen_exited',{metadata:{screenTotalActiveMs:this.journal(this.current).screenActiveMs[this.screen]??0,visitActiveMs:Math.max(0,(this.journal(this.current).screenActiveMs[this.screen]??0)-this.visitActiveStart),reason:'session_change'}});this.flush();this.active=false;}
 end():void{this.endVisit();this.current=null;}
 transition(screen:string,active:boolean,reason='screen_change'):void{
  if(!this.current)return;if(screen===this.screen&&active===this.active)return;
  this.accrue();const id=this.current,wasActive=this.active;
  this.record(id,'screen_exited',{screen:this.screen,metadata:{reason,screenTotalActiveMs:this.journal(id).screenActiveMs[this.screen]??0,visitActiveMs:Math.max(0,(this.journal(id).screenActiveMs[this.screen]??0)-this.visitActiveStart)}});
  this.screen=screen;this.active=active;this.since=this.clock.monotonic();this.visitActiveStart=this.journal(id).screenActiveMs[screen]??0;
  this.record(id,'screen_entered',{metadata:{active,reason}});
  if(wasActive&&!active)this.record(id,'session_paused',{metadata:{reason}});
  if(!wasActive&&active)this.record(id,'session_resumed',{metadata:{reason:'active_foreground'}});
  if(screen==='MAIN_GAME')this.record(id,'gameplay_started',{dedupeKey:'gameplay_started'});
  if(screen==='RESULTS')this.record(id,'results_viewed');
 }
 activeTime(sessionId:string,screen?:string):number{this.accrue();const j=this.journal(sessionId);return screen?j.screenActiveMs[screen]??0:j.activeMs;}
 snapshot(sessionId:string):ResearchJournal{this.accrue();return structuredClone(this.journal(sessionId));}
 hasCoverage(sessionId:string):boolean{return this.journal(sessionId).events.length>0;}
 addFeedback(record:FeedbackRecord):void{
  try{const r=FeedbackSchema.parse(record),j=this.journal(r.sessionId);if(j.feedback.some(f=>f.id===r.id))return;j.feedback.push(r);this.record(r.sessionId,r.kind,{at:r.at,metadata:{recordId:r.id},dedupeKey:'feedback:'+r.id});this.queue(r.sessionId);}catch(e){this.fail(e);}
 }
 addRetraining(record:RetrainingEvent):void{
  try{const r=RetrainingSchema.parse(record),j=this.journal(r.sessionId);const old=j.retraining.findIndex(e=>e.id===r.id);if(old<0)j.retraining.push(r);else j.retraining[old]=r;
   this.record(r.sessionId,'retraining_started',{at:r.startedAt,metadata:{recordId:r.id},dedupeKey:'retraining-start:'+r.id});
   if(r.completedAt.status==='recorded')this.record(r.sessionId,'retraining_completed',{at:r.completedAt.value,metadata:{recordId:r.id},dedupeKey:'retraining-end:'+r.id});this.queue(r.sessionId);
  }catch(e){this.fail(e);}
 }
 flush():boolean{
  if(this.timer!==null){clearTimeout(this.timer);this.timer=null;}this.accrue();let ok=true;
  for(const id of [...this.dirty]){
   if(this.unreadable.has(id)){ok=false;continue;}
   try{let j=JournalSchema.parse(this.journal(id));const raw=this.storage.getItem(RESEARCH_KEY_PREFIX+id);if(raw){const disk=JournalSchema.parse(JSON.parse(raw));if(disk.sessionId!==id)throw new Error('Stored journal belongs to a different session.');const merge=<T extends {id:string}>(remote:T[],local:T[])=>[...new Map([...remote,...local].map(x=>[x.id,x])).values()];j={...j,events:merge(disk.events,j.events),feedback:merge(disk.feedback,j.feedback),retraining:merge(disk.retraining,j.retraining),activeMs:Math.max(disk.activeMs,j.activeMs),screenActiveMs:Object.fromEntries([...new Set([...Object.keys(disk.screenActiveMs),...Object.keys(j.screenActiveMs)])].map(k=>[k,Math.max(disk.screenActiveMs[k]??0,j.screenActiveMs[k]??0)]))};this.journals.set(id,j);}this.storage.setItem(RESEARCH_KEY_PREFIX+id,JSON.stringify(j));this.dirty.delete(id);try{this.onSaved?.(id);}catch{/* Delivery errors cannot corrupt the saved journal. */}}
   catch(e){ok=false;this.fail(new Error('Research events remain in memory; local save failed. '+String(e)));}
  }
  if(ok)this.lastError=null;return ok;
 }
 dispose():void{this.flush();if(this.timer!==null)clearTimeout(this.timer);this.current=null;}
}
