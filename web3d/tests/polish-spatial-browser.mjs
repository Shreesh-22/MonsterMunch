import assert from 'node:assert/strict';
import {mkdir,writeFile,readFile,readdir} from 'node:fs/promises';
const {chromium}=await import(process.env.MMC_PLAYWRIGHT_MODULE??'playwright');
const output=new URL('../../documentation/screenshots/polish-spatial/',import.meta.url);await mkdir(output,{recursive:true});
const browser=await chromium.launch({headless:true});const report={};const errors=[];
try{
 const page=await browser.newPage({viewport:{width:1280,height:900}});page.on('pageerror',e=>errors.push(e.message));
 const state=s=>page.waitForFunction(s=>document.querySelector('#ui').dataset.state===s,s);
 const load=async url=>{await page.goto(url);await page.waitForFunction(()=>window.__mmc&&document.querySelector('#loading').hidden);await page.evaluate(()=>window.__mmc.game.renderAt(0));};
 const shot=async name=>{await page.waitForTimeout(220);await page.evaluate(()=>window.__mmc.game.renderAt(0));await page.screenshot({path:new URL(name+'.png',output).pathname});};
 await load('http://localhost:5173/?devSkip');await state('MAIN_MENU');await shot('new-student-desktop');
 await page.locator('#mmc-first-name').fill('Developer').then(()=>page.locator('#mmc-last-name').fill('Explorer'));await page.locator('#mmc-last-name').press('Enter');await state('TUTORIAL');for(let i=0;i<4;i++)await page.locator('[data-screen="TUTORIAL"] [data-action="next"]').click();await state('TRAINING');await shot('dev-training-desktop');
 const saved=await page.evaluate(()=>localStorage.getItem('mmc.sessions.v1'));
 await page.locator('[data-action="dev-skip-city"]').click();await state('MAIN_GAME');assert.equal(await page.evaluate(()=>localStorage.getItem('mmc.sessions.v1')),saved);assert.equal(await page.evaluate(()=>window.__mmcUI.session.trainingComplete),false);
 report.schedule=await page.evaluate(()=>window.__mmc.alarms.schedule.map(s=>({name:s.alarm.car.name,offset:s.offset,period:s.period,duration:s.alarm.opts.duration,position:s.alarm.car.getWorldPosition(s.alarm.car.position.clone()).toArray()})));assert.deepEqual(report.schedule.map(s=>s.offset),[3,11,19]);assert.ok(report.schedule.every(s=>s.period===24&&s.duration===5));
 // Real Web Audio output sampled before the physical destination, including oscillator envelope, attenuation and master volume.
 report.audio=await page.evaluate(async()=>{
  const {game,alarms,player,spatialAudio:audio}=window.__mmc;
  for(const alarm of alarms.alarms)alarm.stop();
  const red=alarms.schedule[0].alarm;const position=red.car.getWorldPosition(red.car.position.clone());
  player.position.copy(position);game.renderAt(3,0.001);
  const analyser=audio.context.createAnalyser();analyser.fftSize=2048;audio.output.connect(analyser);const buffer=new Float32Array(analyser.fftSize);
  const wait=ms=>new Promise(r=>setTimeout(r,ms));const rms=()=>{analyser.getFloatTimeDomainData(buffer);return Math.sqrt(buffer.reduce((s,v)=>s+v*v,0)/buffer.length);};
  await wait(450);
  const results=[];
  for(const [distance,volume] of [[2,1],[12,1],[20,1],[29,1],[30,1],[100,1],[2,.5],[2,0]]){
   player.position.copy(position);player.position.x+=distance;game.renderAt(3,0.001);audio.setVolume(volume);await wait(80);
   red.audioSource.playTone([392,494],.5);await wait(65);
   results.push({distance,volume,rms:rms(),...red.audioSource.diagnostics});await wait(500);
  }
  // Change listener distance during ONE active voice, without a retrigger.
  audio.setVolume(1);player.position.copy(position);player.position.x+=100;game.renderAt(3,0.001);await wait(80);red.audioSource.playTone([392,494],1);
  await wait(60);const far=rms();player.position.copy(position);player.position.x+=2;game.renderAt(3,0.001);await wait(80);const approaching=rms();
  player.position.x=position.x+100;game.renderAt(3,0.001);await wait(80);const leaving=rms();const active=red.audioSource.diagnostics.voices;
  await wait(1100);const remaining=red.audioSource.diagnostics.voices;
  audio.output.disconnect(analyser);analyser.disconnect();
  return {results,activeMove:{far,approaching,leaving,active,remaining},manager:audio.diagnostics};
 });
 const signals=report.audio.results;assert.ok(signals[0].rms>0.005);assert.ok(signals[1].rms<signals[0].rms);assert.ok(signals[2].rms<signals[1].rms);assert.ok(signals[3].rms<signals[2].rms);for(const i of [4,5,7])assert.ok(signals[i].rms<1e-7);
 assert.ok(Math.abs(signals[6].rms/signals[0].rms-.5)<.15);assert.ok(report.audio.activeMove.approaching>0.001);assert.ok(report.audio.activeMove.far<1e-7);assert.ok(report.audio.activeMove.leaving<1e-7);assert.equal(report.audio.activeMove.active,1);assert.equal(report.audio.activeMove.remaining,0);assert.equal(report.audio.manager.createdContexts,1);
 // Independently positioned sources and visuals even across the city.
 report.sources=await page.evaluate(()=>{const {game,alarms,player,spatialAudio}=window.__mmc;player.position.set(-85,1,85);for(const t of [11,19])game.renderAt(t,.01);return {audio:spatialAudio.diagnostics,visuals:alarms.schedule.map(s=>({name:s.alarm.car.name,active:s.alarm.active,halos:s.alarm.halos?.visible}))};});
 assert.equal(report.sources.audio.sources.length,3);assert.ok(report.sources.audio.sources.every(s=>s.targetGain===0));assert.ok(report.sources.visuals.some(s=>s.active&&s.halos));
 report.independent=await page.evaluate(()=>{const {game,alarms,player,spatialAudio}=window.__mmc;return alarms.schedule.map(s=>{player.position.copy(s.alarm.car.getWorldPosition(s.alarm.car.position.clone()));game.renderAt(19,.001);return {car:s.alarm.car.uuid,audio:spatialAudio.diagnostics.sources};});});
 for(const trial of report.independent){assert.equal(trial.audio.find(s=>s.id===trial.car).targetGain,1);for(const source of trial.audio)if(source.distance>=30)assert.equal(source.targetGain,0);}

 await page.evaluate(()=>{const {game,player,grid,alarms}=window.__mmc;alarms.alarms.forEach(a=>a.stop());player.position.copy(grid.spawn);game.camTarget.copy(grid.spawn);game.renderAt(0);});
 report.render=await page.evaluate(()=>({calls:window.__mmc.game.renderer.info.render.calls,triangles:window.__mmc.game.renderer.info.render.triangles}));
 await page.keyboard.press('KeyQ');const zoom=await page.evaluate(()=>window.__mmc.game.snapshot().viewWidth);await page.keyboard.press('KeyE');assert.equal(await page.evaluate(()=>window.__mmc.game.snapshot().viewWidth),zoom+4);
 await page.keyboard.press('KeyN');assert.equal(await page.evaluate(()=>window.__mmc.game.snapshot().night),1);await page.keyboard.press('KeyN');
 const markerBefore=await page.locator('.mmc-map-player').getAttribute('transform');await page.evaluate(()=>{window.__mmc.game.frozen=false;window.__mmc.game.start();});await page.keyboard.down('KeyW');await page.waitForTimeout(800);await page.keyboard.up('KeyW');await page.evaluate(()=>window.__mmc.game.renderAt(0));assert.notEqual(await page.locator('.mmc-map-player').getAttribute('transform'),markerBefore);
 await page.keyboard.press('Escape');await state('PAUSED');await page.locator('[data-screen="PAUSED"] [data-action="resume"]').click();await state('MAIN_GAME');await shot('dev-city-desktop');
 report.settings=await page.evaluate(async()=>{const ui=window.__mmcUI,values=[];for(const effects of [100,50,0]){await ui.applySettings({...ui.preferences,masterVolume:100,effects,sound:true});values.push(window.__mmc.spatialAudio.diagnostics.volume);}await ui.applySettings({...ui.preferences,effects:100,sound:false});values.push(window.__mmc.spatialAudio.diagnostics.volume);return values;});assert.deepEqual(report.settings,[1,.5,0,0]);
 report.quality=await page.evaluate(async()=>{const {game,spatialAudio}=window.__mmc;const before=game.snapshot(),oldIDs=spatialAudio.diagnostics.sources.map(s=>s.id);await window.__mmcUI.applySettings({...window.__mmcUI.preferences,quality:'low'});const current=window.__mmc;current.game.renderAt(0);return {quality:current.game.qualityLevel,before:before.position.toArray(),after:current.game.snapshot().position.toArray(),contexts:current.spatialAudio.diagnostics.createdContexts,staleSources:current.spatialAudio.diagnostics.sources.filter(s=>oldIDs.includes(s.id)).length};});
 assert.equal(report.quality.quality,'low');assert.deepEqual(report.quality.before,report.quality.after);assert.equal(report.quality.contexts,1);assert.equal(report.quality.staleSources,0);

 await load('http://localhost:5173/?devSkip');await state('MAIN_MENU');await page.locator('#mmc-first-name').fill('Developer').then(()=>page.locator('#mmc-last-name').fill('Explorer'));await page.waitForFunction(()=>!document.querySelector('#mmc-resume').hidden);assert.equal(await page.locator('#mmc-play').isVisible(),false);assert.equal(await page.locator('[data-action="continue-adventure"]').isVisible(),true);await shot('returning-student-desktop');
 report.buttons=await page.evaluate(()=>[...document.querySelectorAll('[data-screen="MAIN_MENU"] .mmc-btn')].filter(b=>b.getClientRects().length).map(b=>({label:b.innerText,width:b.getBoundingClientRect().width,height:b.getBoundingClientRect().height,padding:getComputedStyle(b).padding,borderRadius:getComputedStyle(b).borderRadius,fontSize:getComputedStyle(b).fontSize})));
 assert.equal(new Set(report.buttons.map(b=>b.width)).size,1);assert.equal(new Set(report.buttons.map(b=>b.height)).size,1);
 await page.setViewportSize({width:390,height:844});await shot('returning-student-mobile');
 await page.locator('[data-action="continue-adventure"]').click();await state('TRAINING');assert.equal(await page.evaluate(()=>window.__mmcUI.session.trainingComplete),false);await shot('dev-training-mobile');
 await page.locator('[data-screen="TRAINING"] [data-action="back-menu"]').click();await page.locator('[data-action="new-adventure"]').click();await state('TUTORIAL');assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('mmc.sessions.v1')).sessions.length),2);
 await page.keyboard.press('Escape');await state('MAIN_MENU');await page.locator('#mmc-first-name').fill('Developer').then(()=>page.locator('#mmc-last-name').fill('Explorer'));await page.waitForFunction(()=>document.querySelector('#mmc-continue-wrap').hidden&&!document.querySelector('#mmc-resume').hidden);assert.equal(await page.locator('[data-action="continue-adventure"]').isVisible(),false);await shot('duplicate-name-mobile');
 // Production has neither button nor callable navigation bypass. Dispatching the old dev action cannot enter gameplay.
 await load('http://127.0.0.1:4173');await page.locator('#mmc-first-name').fill('Production').then(()=>page.locator('#mmc-last-name').fill('Explorer'));await page.locator('#mmc-last-name').press('Enter');await state('TUTORIAL');for(let i=0;i<4;i++)await page.locator('[data-screen="TUTORIAL"] [data-action="next"]').click();await state('TRAINING');
 assert.equal(await page.locator('[data-action="dev-skip-city"]').count(),0);assert.equal(await page.evaluate(()=>typeof window.__mmcUI.state.developmentSkip),'undefined');
 await page.evaluate(()=>document.querySelector('#ui').dispatchEvent(new CustomEvent('mmc:action',{detail:{action:'dev-skip-city'}})));await state('TRAINING');assert.equal(await page.evaluate(()=>{try{window.__mmcUI.state.navigate('MAIN_GAME');return false;}catch{return true;}}),true);await shot('production-training-mobile');
 const assets=await readdir(new URL('../dist/assets/',import.meta.url));for(const asset of assets.filter(a=>a.endsWith('.js'))){const text=await readFile(new URL('../dist/assets/'+asset,import.meta.url),'utf8');assert.ok(!text.includes('DEV: SKIP TO CITY'));assert.ok(!text.includes('dev-skip-city'));}
 assert.deepEqual(errors,[]);report.errors=errors;report.passed=true;await writeFile(new URL('report.json',output),JSON.stringify(report,null,2));console.log('Menu, DEV/production gates, real audio output, movement, controls, schedule and screenshots passed.',JSON.stringify(report.audio.results.map(({distance,volume,rms,targetGain})=>({distance,volume,rms,targetGain}))));
}finally{await browser.close();}
