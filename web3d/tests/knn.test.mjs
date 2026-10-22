import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
import * as THREE from 'three';
import {parseHTML} from 'linkedom';
process.chdir(fileURLToPath(new URL('..',import.meta.url)));
const tmp=await mkdtemp(join(tmpdir(),'mmc-knn-'));
await build({stdin:{contents:['KNN','PredictionResults','ItemSessionStore','ItemCatalog','GroundTruth','TrainingSelection','ItemEncounterSystem','PredictionPanel'].map(m=>`export * from './src/items/${m}';`).join('')+"export * from './src/player/MunchCharacter';export * from './src/world/Collision';",resolveDir:process.cwd()},outfile:join(tmp,'test.mjs'),bundle:true,platform:'node',format:'esm',define:{'import.meta.env.BASE_URL':'"/"','import.meta.env.DEV':'false'}});
const {ItemKNN,FeatureEncoder,featureInput,distance,ItemSessionStore,ItemCatalog,GroundTruth,selectTrainingItems,evaluatePrediction,predictionResults,ItemEncounterSystem,MunchCharacter,renderLearningResults,CollisionGrid}=await import(pathToFileURL(join(tmp,'test.mjs')));
const catalog=ItemCatalog.fromJson(JSON.parse(await readFile('public/assets/items/catalog.json','utf8')));
const truth=GroundTruth.fromJson(JSON.parse(await readFile('public/assets/items/ground_truth.json','utf8')));
const features={smell:'sweet fresh',texture:'smooth',softness:'firm',color:'red',shape:'round'};
const example=(id,label,order=0,x=0)=>({itemId:id,studentLabel:label,order,features:{...features},numeric:{x}});
const memory=()=>{const map=new Map();return{getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v)}};
globalThis.document=parseHTML('<html><body></body></html>').document;
test.after(()=>rm(tmp,{recursive:true,force:true}));
test('Euclidean distance: exact values and invalid inputs',()=>{assert.equal(distance([0,0],[3,4]),5);assert.equal(distance([1,2],[1,2]),0);assert.throws(()=>distance([0],[0,1]));assert.throws(()=>distance([NaN],[1]));});
test('Training-only numeric normalization: midpoint, outlier and constant',()=>{
 const e=FeatureEncoder.fit([example('a','food',0,10),example('b','food',1,30)]);
 assert.equal(e.encode(example('q','food',0,20)).at(-1),0.5);assert.equal(e.encode(example('q','food',0,1000)).at(-1),1);
 assert.equal(FeatureEncoder.fit([example('a','food',0,10)]).encode(example('b','food',0,99)).at(-1),0);
});
test('Categorical encoding: case, ordering, unknown values, serialization',()=>{
 const e=FeatureEncoder.fit([example('a','food')]),q=example('b','food');q.features.smell='FRESH sweet';assert.deepEqual(e.encode(q),e.encode(example('a','food')));
 q.features.smell='unseen chemical';assert.deepEqual(e.encode(q),new FeatureEncoder(JSON.parse(JSON.stringify(e.state))).encode(q));assert.ok(distance(e.encode(q),e.encode(example('a','food')))>0);
});
test('K=3 majority and nearest distance ordering',()=>{
 const m=ItemKNN.train([example('a','food',0,0),example('b','non-food',1,10),example('c','food',2,20),example('d','non-food',3,100)]),p=m.predict('new',example('q','food',0,1));
 assert.equal(p.predictedLabel,'food');assert.equal(p.effectiveK,3);assert.deepEqual(p.neighbors.map(n=>n.itemId),['a','b','c']);assert.equal(p.votes.food,2);
});
test('Small samples, zero samples, deterministic ties by distance then training order',()=>{
 assert.throws(()=>ItemKNN.train([]));assert.throws(()=>ItemKNN.train([example('a','food')],0));
 assert.equal(ItemKNN.train([example('a','non-food')]).predict('new',example('q','food')).predictedLabel,'non-food');
 const p=ItemKNN.train([example('b','non-food',1),example('a','food',0)]).predict('new',example('q','food'));
 assert.equal(p.effectiveK,2);assert.equal(p.tied,true);assert.equal(p.predictedLabel,'food');assert.match(p.explanation,/vote tied/);
 assert.equal(ItemKNN.train([example('a','food',0,0),example('b','non-food',1,10)]).predict('new',example('q','food',0,9)).predictedLabel,'non-food');
});
test('Incorrect student labels influence predictions; ground truth is isolated',()=>{
 const examples=[example('a','food'),example('b','food',1),example('c','non-food',2)],q={...example('q','food'),groundTruthLabel:'food'};
 const p=ItemKNN.train(examples).predict('new',q);q.groundTruthLabel='not_food';assert.deepEqual(ItemKNN.train(examples).predict('new',q),p);
 assert.equal(ItemKNN.train(examples.map(e=>({...e,studentLabel:'non-food'}))).predict('new',q).predictedLabel,'non-food');assert.equal(p.predictedLabel,'food');assert.equal(evaluatePrediction(p.predictedLabel,'not_food').correct,false);
});
test('Ten actual labels -> model -> unseen prediction -> save/resume; legacy saves load',()=>{
 const storage=memory(),store=new ItemSessionStore(storage),order=selectTrainingItems(truth,new Set(catalog.ids),'test-session');assert.equal(order.length,10);assert.equal(order.filter(id=>truth.label(id)==='food').length,5);assert.ok(truth.lookalikePairs.filter(p=>order.includes(p.food)&&order.includes(p.lookalike)).length>=2);
 store.startTraining('session',order,'test');order.forEach((id,i)=>store.recordResponse('session',{itemId:id,order:i,studentLabel:i%2?'non-food':'food',featuresShown:catalog.get(id).features,shownAt:'x',answeredAt:'y',responseSeconds:1}));
 const model=store.trainModel('session',catalog);store.completeTraining('session');const unseen=catalog.items.find(i=>!order.includes(i.id)),p=model.predict(unseen.id,featureInput(unseen));assert.equal(p.neighbors.length,3);assert.equal(p.neighbors.some(n=>n.itemId===unseen.id),false);
 const reloaded=new ItemSessionStore(storage);assert.deepEqual(reloaded.trainModel('session',catalog).predict(unseen.id,featureInput(unseen)),p);assert.deepEqual(reloaded.get('session').training.responses.map(r=>r.studentLabel),order.map((_,i)=>i%2?'non-food':'food'));assert.deepEqual(reloaded.get('old'),{sessionId:'old',training:null,encounters:[]});
});
for(const [predicted,actual,outcome,clips] of [
 ['food','food','correct-eat',['Thinking','Eating','Happy']],['food','not_food','incorrect-eat',['Thinking','Eating','CoughPuke']],['non-food','not_food','correct-reject',['Thinking','Happy']],['non-food','food','incorrect-reject',['Thinking','Confused']]
])test(`Munch ${outcome}: evaluation and existing animation sequence`,()=>{
 const r=evaluatePrediction(predicted,actual);assert.equal(r.animationOutcome,outcome);let steps,prepared=false;
 MunchCharacter.prototype.playOutcome.call({animator:{sequence:s=>{steps=s;return Promise.resolve(true)}},prepareEating:()=>prepared=true},r.animationOutcome,{think:1});assert.deepEqual(steps.map(x=>typeof x==='string'?x:x.clip),clips);assert.equal(prepared,predicted==='food');
});
test('Actual results, confused items, zero predictions and idempotent persistence',()=>{
 const store=new ItemSessionStore(memory()),p={...ItemKNN.train([example('a','food')]).predict('test',example('q','food')),...evaluatePrediction('food','not_food'),features,numeric:{x:0},groundTruthLabel:'not_food',animationCompleted:true,trainedItem:false,recordedAt:'now'};
 store.savePrediction('x',p);store.savePrediction('x',p);store.completeGameplay('x');assert.equal(store.get('x').predictions.length,1);assert.equal(store.get('x').finalAccuracy,0);assert.ok(store.get('x').gameplayCompletedAt);
 const r=predictionResults([p,{...p,itemId:'correct',correct:true}],10);assert.equal(r.accuracy,50);assert.equal(r.incorrect,1);assert.equal(r.trainingExamples,10);assert.equal(r.confused[0].itemId,'test');assert.equal(predictionResults([],0).accuracy,0);
 const host=document.createElement('section');renderLearningResults(host,catalog,[],0);assert.match(host.textContent,/No predictions yet/);
});
test('Item integration (74 items since the Oct 2026 expansion): GLBs present and observable clues contain no answers',async()=>{
 assert.equal(catalog.items.length,74);for(const i of catalog.items){assert.equal('groundTruthLabel'in i,false);assert.equal('label'in i.features,false);assert.equal((await readFile('public/'+i.modelUrl)).subarray(0,4).toString(),'glTF');assert.ok(truth.label(i.id));}
});
const realGrid=new CollisionGrid(JSON.parse(await readFile('public/assets/city/mmc_city_full_collision.json','utf8')));realGrid.applyRouteMask(JSON.parse(await readFile('public/assets/city/mmc_city_route_mask.json','utf8')));
test('Automatic encounters: no manual feed, pause/resume, reaction, next, persistence, no retraining',async()=>{
 const store=new ItemSessionStore(memory()),training=catalog.items.slice(0,3).map((i,order)=>({itemId:i.id,...featureInput(i),studentLabel:'food',order})),model=ItemKNN.train(training),original=JSON.stringify(model.snapshot),events=[];let locked=false,playing=true;
 const prompt={predictionStage:document.createElement('section'),setEncounterPrompt:v=>prompt.view=v,onEncounterAction:null,notify:m=>events.push(m)};
 const game={scene:new THREE.Scene(),grid:realGrid,updaters:new Set(),playerPose:{position:realGrid.spawn.clone()},get isGameplayEnabled(){return playing},setEncounterLocked:v=>locked=v,munchCharacter:{playThinking:()=>Promise.resolve(true),playIdle:()=>{},hand:{release:()=>{}},playOutcome:async outcome=>{events.push(outcome);return true}}};
 const assets={createInstance:async()=>new THREE.Group()},system=new ItemEncounterSystem(game,catalog,assets,store,prompt,'encounters',model,truth);assert.equal(system.slots.length,4);assert.equal(system.remaining,23);system.setActive(true);
 const tick=dt=>{for(const u of game.updaters)u(0,dt)};tick(2);await new Promise(r=>setImmediate(r));const slot=system.slots.find(s=>s.itemId);assert.ok(slot);assert.equal(training.some(e=>e.itemId===slot.itemId),false);
 game.playerPose.position.copy(slot.position);tick(.1);prompt.onEncounterAction('inspect');assert.equal(locked,true);assert.equal(system.interactionState,'thinking');assert.equal(prompt.view.actions.length,0);
 playing=false;tick(10);assert.equal(system.interactionState,'thinking');assert.equal(store.get('encounters').predictions?.length??0,0);playing=true;tick(2);await new Promise(r=>setImmediate(r));assert.equal(system.interactionState,'explaining');assert.match(prompt.predictionStage.textContent,/nearest training examples/);
 const record=store.get('encounters').predictions[0];assert.equal(record.predictedLabel,'food');assert.equal(record.trainedItem,false);assert.equal(record.animationOutcome,truth.label(record.itemId)==='food'?'correct-eat':'incorrect-eat');assert.equal(JSON.stringify(model.snapshot),original);
 prompt.onEncounterAction('feed');assert.equal(store.get('encounters').predictions.length,1);prompt.onEncounterAction('continue');assert.equal(system.interactionState,'explaining','phase 3: the clue explanation is required before continuing');prompt.onEncounterAction('see-clues');tick(1);prompt.onEncounterAction('continue');assert.equal(system.interactionState,'explaining','Continue stays locked for 3 s');tick(2.2);prompt.onEncounterAction('continue');assert.equal(locked,false);assert.equal(system.interactionState,'idle');assert.equal(store.get('encounters').encounters.find(e=>e.itemId===record.itemId).outcome,'fed');system.dispose();const resumed=new ItemEncounterSystem(game,catalog,assets,store,prompt,'encounters',model,truth);assert.equal(resumed.remaining,22);resumed.dispose();
});
