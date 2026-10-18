// Deterministic mixer workload, usable against the preserved pre-change source or current implementation.
import {build} from 'esbuild';import {mkdtemp,writeFile,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join,resolve} from 'node:path';import {pathToFileURL} from 'node:url';
export async function measure(entry=resolve('src/audio/AudioManager.ts')){
 const dir=await mkdtemp(join(tmpdir(),'mmc-mix-perf-'));await build({entryPoints:[entry],bundle:true,format:'esm',platform:'node',outfile:join(dir,'manager.mjs'),define:{'import.meta.env.BASE_URL':'"/"','import.meta.env.DEV':'true'}});
 const {AudioManager}=await import(pathToFileURL(join(dir,'manager.mjs')));let ramps=0,spatialWrites=0,resumes=0,requests=0;const nodes=[];
 class Param{value=1;cancelAndHoldAtTime(){}cancelScheduledValues(){}setValueAtTime(v){this.value=v;}linearRampToValueAtTime(v){ramps++;this.value=v;}}
 class Node{gain=new Param();pan=new Param();playbackRate=new Param();connections=[];loop=false;connect(n){this.connections.push(n);}disconnect(){this.connections=[];}start(when=0,offset=0){this.end=this.loop?Infinity:when+this.buffer.duration-offset;}stop(when=0){this.end=when;if(!when)this.onended?.();}}
 const c={state:'suspended',currentTime:0,destination:{},createGain:()=>new Node(),createBufferSource:()=>{const n=new Node();nodes.push(n);return n;},createStereoPanner:()=>new Node(),resume:async()=>{resumes++;c.state='running';},suspend:async()=>{c.state='suspended';},decodeAudioData:async()=>({duration:1,length:44100,numberOfChannels:2,sampleRate:44100})};
 const spatial={context:null,output:new Node(),unlock(){this.context=c;},setVolume(){spatialWrites++;},get diagnostics(){return{createdContexts:1,sources:[]};},dispose(){c.state='closed';}};
 const original=globalThis.fetch;globalThis.fetch=async()=>{requests++;return{ok:true,arrayBuffer:async()=>new ArrayBuffer(1)}};
 const flush=async()=>{for(let i=0;i<30;i++)await Promise.resolve();};const advance=seconds=>{c.currentTime+=seconds;for(const n of nodes)if(n.end<=c.currentTime&&n.onended)n.onended();};const m=new AudioManager(spatial,'/audio/');
 try{await m.unlock();await m.preloadCues();m.syncCountdown('perf',10,true,false);await flush();const before={ramps,spatialWrites};const t=performance.now();for(let i=0;i<600;i++){advance(1/60);m.syncCountdown('perf',10,true,false);}const snapshotMs=performance.now()-t;
 const steady={gainRamps:ramps-before.ramps,spatialWrites:spatialWrites-before.spatialWrites,snapshots:600,snapshotMs};
 m.setDucked(true);m.setPaused(true);m.syncCountdown('perf',4,true,false);const combinedDuckRatio=m.buses.music.gain.value/m.settings.music;m.cancelCountdown();m.setDucked(false);m.setPaused(false);advance(2);
 const musicBefore=requests;for(let i=0;i<3;i++)for(const id of ['music_02_main_menu_loop','music_03_training_lab_loop','music_01_main_gameplay_loop','music_05_results_loop']){m.setMusic(id);await flush();advance(1);}const musicRequests=requests-musicBefore;
 const cuesBefore=m.diagnostics.started.filter(id=>id==='knn_07_vote_count').length;await Promise.all([0,1,2].map(index=>m.cue('knn_07_vote_count',{group:'knn-detail',key:`vote-${index}`,priority:70})));const sameFrameVotes=m.diagnostics.started.filter(id=>id==='knn_07_vote_count').length-cuesBefore;
 const result={steady,combinedDuckRatio,musicRequests,sameFrameVotes,contextResumes:resumes,remainingVoices:m.diagnostics.voices,decodedBuffers:m.diagnostics.cached};m.dispose();result.voicesAfterDispose=m.diagnostics.voices;return result;
 }finally{m.dispose();globalThis.fetch=original;await rm(dir,{recursive:true,force:true});}
}
if(process.argv[1]&&resolve(process.argv[1])===resolve(new URL(import.meta.url).pathname)){const result=await measure(process.argv[2]);console.log(JSON.stringify(result,null,2));if(process.env.MMC_AUDIO_PERF_OUT)await writeFile(process.env.MMC_AUDIO_PERF_OUT,JSON.stringify(result,null,2)+'\n');}
