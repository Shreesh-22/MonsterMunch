import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
const source=await readFile(new URL('../src/audio/SpatialAudioManager.ts',import.meta.url),'utf8');
const js=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.ES2020}}).outputText;
const {distanceAttenuation,SpatialAudioManager}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
const distances=[0,5,8,12,20,25,29,29.9,30,50,200];
const samples=distances.map(distance=>({distance,gain:distanceAttenuation(distance)}));
assert.equal(samples[0].gain,1);assert.equal(samples[1].gain,1);
for(let i=1;i<samples.length;i++)assert.ok(samples[i].gain<=samples[i-1].gain);
assert.equal(distanceAttenuation(30),0);assert.equal(distanceAttenuation(200),0);assert.ok(distanceAttenuation(29.9)<1e-6);
assert.ok(Math.abs(distanceAttenuation(5.001)-1)<1e-6);
class Param {value=0;setValueAtTime(v){this.value=v;}exponentialRampToValueAtTime(v){this.value=v;}linearRampToValueAtTime(v){this.value=v;}cancelAndHoldAtTime(){} }
class Node {gain=new Param();connect(){}disconnect(){this.disconnected=true;} }
class Oscillator extends Node {frequency=new Param();start(){}stop(){this.stopped=true;} }
let contexts=0;
class FakeContext {currentTime=0;state='running';destination=new Node();listener=Object.fromEntries(['positionX','positionY','positionZ','forwardX','forwardY','forwardZ','upX','upY','upZ'].map(k=>[k,new Param()]));constructor(){contexts++;}createGain(){return new Node();}createPanner(){return Object.assign(new Node(),{positionX:new Param(),positionY:new Param(),positionZ:new Param()});}createOscillator(){return new Oscillator();}close(){this.state='closed';return Promise.resolve();} }
globalThis.AudioContext=FakeContext;
const manager=new SpatialAudioManager();manager.unlock();manager.unlock();assert.equal(contexts,1);
const a=manager.register('car-A',()=>({x:10,y:1,z:0}));const b=manager.register('car-B',()=>({x:100,y:1,z:0}));
const move=x=>manager.updateListener({x,y:1,z:0},{x:0,y:0,z:-1},{x:0,y:1,z:0});
move(10);a.playTone([392,494]);assert.equal(a.diagnostics.voices,1);assert.equal(a.diagnostics.targetGain,1);assert.equal(b.diagnostics.targetGain,0);
move(30);assert.ok(a.diagnostics.targetGain>0&&a.diagnostics.targetGain<0.2);assert.equal(a.diagnostics.voices,1);
move(40);assert.equal(a.diagnostics.currentGain,0);assert.equal(a.diagnostics.voices,1);
move(10);assert.equal(a.diagnostics.currentGain,1);assert.equal(a.diagnostics.voices,1);
manager.setVolume(0.5);assert.equal(manager.diagnostics.actualVolume,0.5);manager.setVolume(0);assert.equal(manager.diagnostics.actualVolume,0);
a.dispose();assert.equal(a.diagnostics.voices,0);b.dispose();assert.equal(manager.diagnostics.sources.length,0);manager.dispose();
console.log('Deterministic spatial attenuation, active-voice movement, independent sources, volume and cleanup passed.',samples);
