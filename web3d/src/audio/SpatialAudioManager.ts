export interface AudioPosition { x:number; y:number; z:number }
export interface SpatialSourceOptions { nearDistance?:number; maxDistance?:number }
/** Gentle quartic falloff: full at 5m, 0.69 at 12m, 0.18 at 20m, exactly zero at 30m. */
export function distanceAttenuation(distance:number, near=5, maximum=30):number {
  if(!Number.isFinite(distance)||maximum<=near)return 0;
  if(distance<=near)return 1;if(distance>=maximum)return 0;
  const t=(distance-near)/(maximum-near);
  return (1-t)**3*(1+3*t);
}
function ramp(param:AudioParam,target:number,context:AudioContext):void {
  const time=context.currentTime;
  if(typeof param.cancelAndHoldAtTime==='function')param.cancelAndHoldAtTime(time);
  else {const current=param.value;param.cancelScheduledValues(time);param.setValueAtTime(current,time);}
  param.linearRampToValueAtTime(target,time+0.04);
}
export class SpatialSoundSource {
  private context:AudioContext|null=null;
  private gain:GainNode|null=null;
  private panner:PannerNode|null=null;
  private voices=new Set<{oscillators:OscillatorNode[];envelope:GainNode}>();
  private desired=0;
  private distance=Infinity;
  private disposed=false;
  private position:AudioPosition={x:0,y:0,z:0};
  constructor(readonly id:string,private manager:SpatialAudioManager,private getPosition:()=>AudioPosition,private options:SpatialSourceOptions){}
  update(listener:AudioPosition):void {
    this.position=this.getPosition();
    this.distance=Math.hypot(this.position.x-listener.x,this.position.y-listener.y,this.position.z-listener.z);
    const target=distanceAttenuation(this.distance,this.options.nearDistance??5,this.options.maxDistance??30);
    if(this.panner){this.panner.positionX.value=this.position.x;this.panner.positionY.value=this.position.y;this.panner.positionZ.value=this.position.z;}
    if(target!==this.desired&&(target===0||target===1||Math.abs(target-this.desired)>0.000001)){this.desired=target;if(this.gain&&this.context)ramp(this.gain.gain,target,this.context);}
  }
  private connect():boolean {
    const context=this.manager.context;if(this.disposed||!context||context.state!=='running')return false;
    if(!this.context){
      this.context=context;this.gain=context.createGain();this.gain.gain.value=this.desired;
      this.panner=context.createPanner();this.panner.panningModel='equalpower';this.panner.distanceModel='inverse';this.panner.rolloffFactor=0;
      // Our finite-range curve owns attenuation; the panner only handles stereo direction.
      this.panner.positionX.value=this.position.x;this.panner.positionY.value=this.position.y;this.panner.positionZ.value=this.position.z;
      this.gain.connect(this.panner);this.panner.connect(this.manager.output!);
    }
    return true;
  }
  playTone(frequencies:readonly number[],duration=0.35,baseVolume=0.12):void {
    if(!this.connect())return;
    const context=this.context!,time=context.currentTime,envelope=context.createGain();
    envelope.gain.setValueAtTime(0.0001,time);envelope.gain.exponentialRampToValueAtTime(baseVolume,time+0.02);envelope.gain.exponentialRampToValueAtTime(0.0001,time+duration);envelope.connect(this.gain!);
    const voice={oscillators:[] as OscillatorNode[],envelope};this.voices.add(voice);let remaining=frequencies.length;
    for(const frequency of frequencies){
      const oscillator=context.createOscillator();oscillator.type='square';oscillator.frequency.value=frequency;oscillator.connect(envelope);voice.oscillators.push(oscillator);
      oscillator.onended=()=>{oscillator.disconnect();if(--remaining===0){envelope.disconnect();this.voices.delete(voice);}};
      oscillator.start(time);oscillator.stop(time+duration+0.02);
    }
  }
  get diagnostics(){return {id:this.id,position:{...this.position},distance:this.distance,targetGain:this.desired,currentGain:this.gain?.gain.value??this.desired,voices:this.voices.size};}
  dispose():void {
    if(this.disposed)return;this.disposed=true;
    for(const voice of this.voices){for(const oscillator of voice.oscillators){oscillator.onended=null;try{oscillator.stop();}catch{/* already stopped */}oscillator.disconnect();}voice.envelope.disconnect();}
    this.voices.clear();this.gain?.disconnect();this.panner?.disconnect();this.manager.unregister(this);
  }
}
/** One shared, gesture-unlocked context; sources have independent world positions and finite ranges. */
export class SpatialAudioManager {
  context:AudioContext|null=null;
  output:GainNode|null=null;
  private sources=new Set<SpatialSoundSource>();
  private listener:AudioPosition={x:0,y:0,z:0};
  private volume=0.56;
  private createdContexts=0;
  unlock(resume=true):void {
    try{
      if(!this.context){this.context=new AudioContext();this.createdContexts++;this.output=this.context.createGain();this.output.gain.value=this.volume;this.output.connect(this.context.destination);}
      if(resume&&this.context.state==='suspended')void this.context.resume().catch(()=>{});
    }catch{/* visuals remain available without audio */}
  }
  setVolume(value:number):void{const next=Math.max(0,Math.min(1,value));if(next===this.volume)return;this.volume=next;if(this.output&&this.context)ramp(this.output.gain,this.volume,this.context);}
  register(id:string,getPosition:()=>AudioPosition,options:SpatialSourceOptions={}):SpatialSoundSource{
    const source=new SpatialSoundSource(id,this,getPosition,options);this.sources.add(source);source.update(this.listener);return source;
  }
  unregister(source:SpatialSoundSource):void{this.sources.delete(source);}
  updateListener(position:AudioPosition,forward:AudioPosition,up:AudioPosition):void{
    this.listener={x:position.x,y:position.y,z:position.z};
    if(this.context){const listener=this.context.listener;
      listener.positionX.value=position.x;listener.positionY.value=position.y;listener.positionZ.value=position.z;
      listener.forwardX.value=forward.x;listener.forwardY.value=forward.y;listener.forwardZ.value=forward.z;
      listener.upX.value=up.x;listener.upY.value=up.y;listener.upZ.value=up.z;
    }
    for(const source of this.sources)source.update(this.listener);
  }
  get diagnostics(){return {contextState:this.context?.state??'not-created',createdContexts:this.createdContexts,volume:this.volume,actualVolume:this.output?.gain.value??this.volume,listener:{...this.listener},sources:[...this.sources].map(s=>s.diagnostics)};}
  dispose():void{for(const source of [...this.sources])source.dispose();this.output?.disconnect();void this.context?.close();this.context=null;this.output=null;}
}
export const spatialAudio=new SpatialAudioManager();
