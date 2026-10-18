import { AUDIO_ASSETS, type AudioId } from './assets';
import { spatialAudio, type SpatialAudioManager } from './SpatialAudioManager';
export type AudioBus='music'|'ambience'|'sfx'|'ui'|'knn'|'character'|'countdown';
export interface MixSettings { master:number; music:number; ambience:number; sfx:number; muted:boolean }
export const DEFAULT_MIX:MixSettings={master:.8,music:.35,ambience:.2,sfx:.55,muted:false};
interface Voice { source:AudioBufferSourceNode; gain:GainNode; panner?:StereoPannerNode; id:AudioId; group:string; priority:number; target:number; retiring:boolean }
export interface CueOptions { key?:string; group?:string; priority?:number; volume?:number; rate?:number; pan?:number; maxAge?:number; cooldown?:number }
const COUNTDOWN_IDS=['final_ticks','final_buzzer'] as const;
const clamp=(n:number)=>Number.isFinite(n)?Math.min(1,Math.max(0,n)):0;
/** WebAudio buffer loops are sample-contiguous. One shared context with the existing spatial horns. */
export class AudioManager {
  private context:AudioContext|null=null;
  private master:GainNode|null=null;
  private buses:Partial<Record<AudioBus,GainNode>>={};
  settings:MixSettings={...DEFAULT_MIX};
  private buffers=new Map<AudioId,Promise<AudioBuffer|null>>();
  // The four fixed music buffers are retained after first use: bounded, no replay decode churn.
  private automation=new WeakMap<AudioParam,{from:number;to:number;start:number;end:number}>();
  private automationWrites=0;
  private suppressions={duplicate:0,cooldown:0,priority:0,concurrency:0,stale:0};
  private peakVoices=0;
  private stingers=0;
  private spatialGain:number|null=null;
  private ducks=new Map<string,number>();
  private resumeRequest:Promise<void>|null=null;
  private decodedBytes=0;
  private cueTimes=new Map<AudioId,number>();
  private detailNext=0;
  private detailEpoch=0;
  private voices=new Set<Voice>();
  private loops=new Map<string,Voice>();
  private loopTargets=new Map<string,{id:AudioId;gain:number;bus:AudioBus}>();
  private loopPending=new Set<string>();
  private musicVoice:Voice|null=null;
  private musicRequest=0;
  private pendingMusic=0;
  private desiredMusic:AudioId|null=null;
  private dedupe=new Map<string,number>();
  private groupRequests=new Map<string,{serial:number;priority:number;until:number}>();
  private serial=0;
  private ducked=false;
  private paused=false;
  private hidden=false;
  private disposed=false;
  private failed=new Set<string>();
  private failureDetails=new Map<string,string>();
  private categoryLevels={ui:1,knn:1,character:1,countdown:1};
  setCategoryGain(category:keyof AudioManager["categoryLevels"],value:number):void {this.categoryLevels[category]=clamp(value);this.applyMix();}
  private started:AudioId[]=[];
  private loads=0;
  private countdownScope:string|null=null;
  private countdownDone=false;
  private retiredCountdowns=new Set<string>();
  private countdownDuck=false;
  private countdownVoice:Voice|null=null;
  private countdownAnchor=0;
  private countdownRemaining=0;
  private ready=new Map<AudioId,AudioBuffer>();
  cancelCountdown(scope?:string):void {
    if(scope&&scope!==this.countdownScope)return;
    if(this.countdownScope)this.retiredCountdowns.add(this.countdownScope);
    while(this.retiredCountdowns.size>64)this.retiredCountdowns.delete(this.retiredCountdowns.values().next().value!);
    if(this.countdownVoice)this.stop(this.countdownVoice);
    this.countdownVoice=null;this.countdownScope=null;this.countdownDone=false;this.countdownDuck=false;this.applyMix();
  }
  /** Frame-delta game clock owns expiry. No independent wall-clock expiry prediction.
   * Tick offsets follow exact remaining time; buzzer starts in the expiry audio quantum. */
  syncCountdown(scope:string,remaining:number,running:boolean,expired:boolean):void {
    if(this.retiredCountdowns.has(scope))return;
    if(this.countdownScope!==scope){this.cancelCountdown();this.countdownScope=scope;}
    const c=this.context;if(!c||this.disposed)return;
    for(const id of COUNTDOWN_IDS)if(!this.ready.has(id))void this.load(id);
    if(this.countdownDone)return;
    const wasDucked=this.countdownDuck;
    if(expired){
      this.countdownDone=true;
      if(this.countdownVoice)this.stop(this.countdownVoice);this.countdownVoice=null;
      const b=this.ready.get('final_buzzer');
      if(b&&!this.hidden&&!this.settings.muted&&c.state==='running'){
        this.countdownDuck=true;this.countdownVoice=this.makeVoice('final_buzzer',b,'countdown',.7,'countdown',110);
      }else this.countdownDuck=false;
      this.applyMix();return;
    }
    const audible=running&&remaining>0&&remaining<=5&&!this.hidden&&!this.settings.muted&&c.state==='running'&&this.ready.has('final_ticks');
    this.countdownDuck=audible;
    if(!audible){if(this.countdownVoice)this.stop(this.countdownVoice);this.countdownVoice=null;if(wasDucked!==this.countdownDuck)this.applyMix();return;}
    const expected=this.countdownRemaining-(c.currentTime-this.countdownAnchor);
    if(this.countdownVoice&&Math.abs(expected-remaining)>.075){this.stop(this.countdownVoice);this.countdownVoice=null;}
    if(!this.countdownVoice){const b=this.ready.get('final_ticks');if(b){
      this.countdownAnchor=c.currentTime;this.countdownRemaining=remaining;
      this.countdownVoice=this.makeVoice('final_ticks',b,'countdown',.7,'countdown',110,1,undefined,5-remaining);
    }}if(wasDucked!==this.countdownDuck)this.applyMix();
  }
  constructor(private spatial:SpatialAudioManager=spatialAudio, private base=import.meta.env.BASE_URL+'audio/'){}
  /** Called directly from a trusted pointer/key gesture; failures retry on the next gesture. */
  async unlock():Promise<void> {
    if(this.disposed||this.hidden)return;
    this.spatial.unlock(false);const context=this.spatial.context;if(!context)return;
    if(!this.context){
      this.context=context;this.master=context.createGain();this.master.connect(context.destination);
      for(const bus of ['music','ambience','sfx'] as const){const gain=context.createGain();gain.connect(this.master);this.buses[bus]=gain;}
      for(const bus of ['ui','knn','character','countdown'] as const){const gain=context.createGain();gain.connect(this.buses.sfx!);this.buses[bus]=gain;}
      // Existing positional car sounds now share master/mute/SFX controls, without a second context.
      this.spatial.output?.disconnect();this.spatial.output?.connect(this.buses.sfx!);this.spatial.setVolume(1);
      this.applyMix(0);
    }
    try{if(context.state!=='running'){if(!this.resumeRequest)this.resumeRequest=context.resume().finally(()=>{this.resumeRequest=null;});await this.resumeRequest;}}catch{return;}
    if(this.disposed||this.hidden)return;
    this.ensureMusic();this.ensureLoops();
  }
  get isRunning():boolean {return this.context?.state==='running';}
  setSettings(settings:MixSettings):void {const muteChanged=this.settings.muted!==!!settings.muted;this.settings={master:clamp(settings.master),music:clamp(settings.music),ambience:clamp(settings.ambience),sfx:clamp(settings.sfx),muted:!!settings.muted};this.applyMix(muteChanged?.08:.25);}
  private ramp(param:AudioParam,value:number,seconds=.12):void {
    const c=this.context;if(!c)return;const now=c.currentTime,previous=this.automation.get(param);
    if(previous?.to===value)return; // Do not cancel an in-progress ramp to the same target.
    const from=previous&&now<previous.end?previous.from+(previous.to-previous.from)*Math.max(0,(now-previous.start)/(previous.end-previous.start)):param.value;
    if(typeof param.cancelAndHoldAtTime==='function')param.cancelAndHoldAtTime(now);
    else{param.cancelScheduledValues(now);param.setValueAtTime(from,now);}
    param.linearRampToValueAtTime(value,now+seconds);
    this.automation.set(param,{from,to:value,start:now,end:now+seconds});this.automationWrites++;
  }
  /** Independent requests combine by strongest reduction, never by multiplication. */
  requestDuck(reason:string,factor:number|null):void {
    if(factor===null){if(!this.ducks.delete(reason))return;}
    else {const target=clamp(factor);if(this.ducks.get(reason)===target)return;this.ducks.set(reason,target);}
    this.applyMix(.3);
  }
  private get musicDuck():number {
    let factor=Math.min(this.ducked?.75:1,this.countdownDuck?.5:1,this.paused?.75:1,this.stingers?.8:1);
    for(const value of this.ducks.values())factor=Math.min(factor,value);return factor;
  }
  private applyMix(seconds=.25):void {
    if(!this.master)return;
    this.ramp(this.master.gain,this.hidden||this.settings.muted?0:this.settings.master,seconds);
    this.ramp(this.buses.music!.gain,this.settings.music*this.musicDuck,seconds);
    this.ramp(this.buses.ambience!.gain,this.settings.ambience*(this.paused?0:this.countdownDuck?.5:1),seconds);
    this.ramp(this.buses.sfx!.gain,this.settings.sfx,seconds);
    // Category trims share the SFX slider, but have independent mixer nodes.
    for(const bus of ['ui','knn','character','countdown'] as const)this.ramp(this.buses[bus]!.gain,this.categoryLevels[bus],seconds);
    const spatialGain=this.paused||this.hidden?0:this.countdownDuck?.5:1;
    if(spatialGain!==this.spatialGain){this.spatialGain=spatialGain;this.spatial.setVolume(spatialGain);}
  }
  setDucked(ducked:boolean):void {if(this.ducked===ducked)return;this.ducked=ducked;this.applyMix(.25);}
  setPaused(paused:boolean):void {if(this.paused===paused)return;if(paused&&this.countdownVoice?.id==='final_ticks'){this.stop(this.countdownVoice);this.countdownVoice=null;this.countdownDuck=false;}this.paused=paused;if(paused)this.stopTransients(true);this.applyMix(.2);}
  setHidden(hidden:boolean):void {
    if(this.hidden===hidden)return;
    this.hidden=hidden;this.applyMix(.08);
    if(hidden){if(this.countdownVoice)this.stop(this.countdownVoice);this.countdownVoice=null;this.countdownDuck=false;this.stopTransients();void this.context?.suspend().catch(()=>{});}else if(this.context)void this.unlock();
  }
  private async load(id:AudioId):Promise<AudioBuffer|null> {
    if(this.buffers.has(id))return this.buffers.get(id)!;
    const asset=AUDIO_ASSETS[id];if(!asset||!this.context||this.failed.has(id))return null;
    const context=this.context;this.loads++;
    const pending=(async()=>{try{const response=await fetch(this.base+asset.path);if(!response.ok)throw Error(`HTTP ${response.status??'error'}: ${asset.path}`);const b=await context.decodeAudioData(await response.arrayBuffer());if(!this.disposed){this.decodedBytes+=(b.length??0)*(b.numberOfChannels??0)*4;if(id.startsWith('final_'))this.ready.set(id,b);}return this.disposed?null:b;}catch(error){this.failed.add(id);this.failureDetails.set(id,error instanceof Error?error.message:'Audio decode failed');return null;}})();
    this.buffers.set(id,pending);return pending;
  }
  /** Warm short cues only, after unlock. Long loops remain lazy; requests and buffers are reused. */
  async preloadCues():Promise<void> {
    const ids=(Object.keys(AUDIO_ASSETS) as AudioId[]).filter(id=>!AUDIO_ASSETS[id].loop);
    let i=0;await Promise.all(Array.from({length:3},async()=>{while(i<ids.length&&!this.disposed)await this.load(ids[i++]);}));
  }
  setMusic(id:AudioId|null):void {if(this.desiredMusic===id)return;this.desiredMusic=id;this.musicRequest++;this.ensureMusic();}
  private ensureMusic():void {
    if(!this.context||this.context.state!=='running'||this.disposed)return;
    const id=this.desiredMusic,request=this.musicRequest;
    if(!id){for(const v of [...this.voices])if(v.group==='music')this.fadeStop(v,.5);this.musicVoice=null;return;}
    if(this.musicVoice?.id===id||this.pendingMusic===request+1)return;
    this.pendingMusic=request+1;
    void this.load(id).then(buffer=>{
      if(this.pendingMusic===request+1)this.pendingMusic=0;
      if(!buffer||this.disposed||request!==this.musicRequest||this.hidden||this.context?.state!=='running')return;
      // Rapid navigation may leave an old fade pending. Bound music voices to two.
      for(const v of [...this.voices])if(v.group==='music'&&v!==this.musicVoice)this.stop(v);
      if(this.musicVoice)this.fadeStop(this.musicVoice,.65);
      const voice=this.makeVoice(id,buffer,'music',0,'music',0);this.musicVoice=voice;
      this.ramp(voice.gain.gain,.72,.65);voice.target=.72;

    });
  }
  private makeVoice(id:AudioId,buffer:AudioBuffer,bus:AudioBus,volume:number,group:string,priority:number,rate=1,pan?:number,offset=0,when=this.context!.currentTime):Voice {
    const c=this.context!,source=c.createBufferSource(),gain=c.createGain();source.buffer=buffer;source.loop=AUDIO_ASSETS[id].loop;source.playbackRate.value=rate;gain.gain.value=volume;
    const voice:Voice={source,gain,id,group,priority,target:volume,retiring:false};source.connect(gain);
    if(pan!==undefined&&typeof c.createStereoPanner==='function'){voice.panner=c.createStereoPanner();voice.panner.pan.value=Math.max(-1,Math.min(1,pan));gain.connect(voice.panner);voice.panner.connect(this.buses[bus]!);}else gain.connect(this.buses[bus]!);
    source.onended=()=>this.release(voice);this.voices.add(voice);if(!source.loop&&id.startsWith('music_'))this.stingers++;this.peakVoices=Math.max(this.peakVoices,this.voices.size);source.start(when,offset);this.started.push(id);if(this.started.length>256)this.started.shift();this.applyMix(.15);return voice;
  }
  private release(v:Voice):void {if(!this.voices.has(v))return;if(!v.source.loop&&v.id.startsWith('music_'))this.stingers--;if(this.musicVoice===v)this.musicVoice=null;if(this.countdownVoice===v){this.countdownVoice=null;if(v.id==='final_buzzer')this.countdownDuck=false;}v.source.onended=null;v.source.disconnect();v.gain.disconnect();v.panner?.disconnect();this.voices.delete(v);for(const [key,value]of this.loops)if(value===v)this.loops.delete(key);this.applyMix(.25);}
  private stop(v:Voice):void {try{v.source.stop();}catch{/* ended */}this.release(v);}
  private fadeStop(v:Voice,seconds:number):void {if(v.retiring)return;v.retiring=true;this.ramp(v.gain.gain,0,seconds);try{v.source.stop(this.context!.currentTime+seconds);}catch{this.release(v);}}
  /** Transient requests expire rather than sounding late after their visual event. */
  async cue(id:AudioId,options:CueOptions={}):Promise<void> {
    const c=this.context;if(!c||c.state!=='running'||this.disposed||this.hidden||this.settings.muted)return;
    if(this.countdownDuck&&(options.group==='character'||id==='music_07_success_jingle'||id==='music_08_incorrect_jingle'))return;
    const group=options.group??'ui',priority=options.priority??50;if(this.paused&&group!=='ui')return;
    const now=c.currentTime,key=options.key??id,prev=this.dedupe.get(key);
    const detail=group==='knn-detail';
    if(prev!==undefined&&now-prev<.085){this.suppressions.duplicate++;return;}
    const cooldown=options.cooldown??(group==='character'?.45:group==='ui'?.08:0);
    if(cooldown&&now-(this.cueTimes.get(id)??-Infinity)<cooldown){this.suppressions.cooldown++;return;}
    const lock=this.groupRequests.get(group);if(lock&&lock.until>now&&lock.priority>priority){this.suppressions.priority++;return;}
    this.dedupe.set(key,now);while(this.dedupe.size>256)this.dedupe.delete(this.dedupe.keys().next().value!);
    this.cueTimes.set(id,now);
    const serial=++this.serial;this.groupRequests.set(group,{serial,priority,until:now+.15});
    // Detail cues have distinct educational keys; a later vote must not invalidate an earlier one.
    const epoch=this.detailEpoch;
    const buffer=await this.load(id);
    if(!buffer||this.disposed||this.hidden||c.state!=='running'||this.settings.muted||(this.paused&&group!=='ui')||
      (detail?epoch!==this.detailEpoch:this.groupRequests.get(group)?.serial!==serial)||c.currentTime-now>(options.maxAge??.4)){this.suppressions.stale++;return;}
    if(this.countdownDuck&&(group==='character'||id==='music_07_success_jingle'||id==='music_08_incorrect_jingle'))return;
    const active=[...this.voices].filter(v=>v.group===group),live=active.filter(v=>!v.retiring);
    if(live.some(v=>v.priority>priority)){this.suppressions.priority++;return;}
    // Per-category budgets, including fading tails. Countdown never competes with decorative/UI voices.
    const cap=detail?3:2;
    if(detail&&active.length>=cap){this.suppressions.concurrency++;return;}
    if(!detail){
      for(const v of live)this.fadeStop(v,priority>=100?.025:.06);
      for(const v of active.slice(0,Math.max(0,active.length-cap+1)))this.stop(v);
    }
    const bus:AudioBus=group==='knn'||detail?'knn':group==='character'?'character':'ui';
    const when=detail?Math.max(c.currentTime,this.detailNext):c.currentTime;
    if(detail)this.detailNext=when+.055; // Only catch-up events sharing a frame are staggered; ordinary animation events keep their timing.
    this.makeVoice(id,buffer,bus,options.volume??.65,group,priority,options.rate??1,options.pan,0,when);
  }
  setAmbience(key:string,id:AudioId,gain:number):void {
    const target=clamp(gain);this.loopTargets.set(key,{id,gain:target,bus:'ambience'});
    const voice=this.loops.get(key);if(voice){if(Math.abs(voice.target-target)>.002||target===0&&voice.target!==0){voice.target=target;this.ramp(voice.gain.gain,target,.4);}}else this.ensureLoop(key);
  }
  private ensureLoops():void {for(const key of this.loopTargets.keys())this.ensureLoop(key);}
  private ensureLoop(key:string):void {
    const target=this.loopTargets.get(key);if(!target||target.gain===0||this.loops.has(key)||this.loopPending.has(key)||this.context?.state!=='running'||this.hidden||this.disposed)return;
    this.loopPending.add(key);
    void this.load(target.id).then(buffer=>{this.loopPending.delete(key);const desired=this.loopTargets.get(key);if(!buffer||!desired||desired.gain===0||this.disposed||this.hidden||this.context?.state!=='running')return;
      const voice=this.makeVoice(desired.id,buffer,desired.bus,0,'ambience',0);this.loops.set(key,voice);voice.target=desired.gain;this.ramp(voice.gain.gain,desired.gain,.5);
    });
  }
  stopTransients(keepUI=false):void {this.detailEpoch++;this.detailNext=0;for(const key of this.groupRequests.keys())if(!keepUI||key!=='ui')this.groupRequests.delete(key);for(const v of [...this.voices])if(!v.source.loop&&v.group!=='countdown'&&(!keepUI||v.group!=='ui'))this.stop(v);}
  get diagnostics(){return {mixer:{failures:Object.fromEntries(this.failureDetails),automationWrites:this.automationWrites,suppressed:{...this.suppressions},peakVoices:this.peakVoices,decodedBytes:this.decodedBytes,duckFactor:this.musicDuck,ducking:[...(this.ducked?[{reason:'knn',factor:.75}]:[]),...(this.countdownDuck?[{reason:'countdown',factor:.5}]:[]),...(this.paused?[{reason:'pause',factor:.75}]:[]),...(this.stingers?[{reason:'feedback',factor:.8}]:[]),...[...this.ducks].map(([reason,factor])=>({reason,factor}))],categories:Object.fromEntries(Object.entries(this.buses).map(([key,gain])=>[key,{gain:gain.gain.value,target:this.automation.get(gain.gain)?.to}])),effects:[...this.voices].filter(v=>!v.source.loop).map(v=>({id:v.id,group:v.group,priority:v.priority,retiring:v.retiring}))},spatial:this.spatial.diagnostics,countdown:{scope:this.countdownScope,expired:this.countdownDone,voice:this.countdownVoice?.id??null,ducked:this.countdownDuck},unlocked:!!this.context,state:this.context?.state??'locked',music:this.desiredMusic,activeMusic:[...this.voices].filter(v=>v.group==='music').map(v=>v.id),voices:this.voices.size,loops:[...this.loops].map(([key,v])=>({key,id:v.id,target:v.target})),loads:this.loads,cached:this.buffers.size,missing:[...this.failed],started:[...this.started],settings:{...this.settings},ducked:this.ducked,paused:this.paused};
  }
  dispose():void {if(this.disposed)return;this.cancelCountdown();this.disposed=true;this.ready.clear();this.musicRequest++;for(const v of [...this.voices])this.stop(v);this.loops.clear();this.loopTargets.clear();this.buffers.clear();this.groupRequests.clear();this.loopPending.clear();this.musicVoice=null;this.desiredMusic=null;this.ducks.clear();this.cueTimes.clear();this.decodedBytes=0;for(const b of Object.values(this.buses))b.disconnect();this.master?.disconnect();this.spatial.dispose();this.context=null;this.master=null;this.buses={};}
}
export const gameAudio=new AudioManager();
