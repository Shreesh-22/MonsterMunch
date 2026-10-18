import {chromium} from 'playwright';import assert from 'node:assert/strict';import {writeFile,mkdir} from 'node:fs/promises';import {completeTrainingForTest,skipGameplayTutorial} from './helpers/real-training.mjs';
const base=process.env.MMC_URL??'http://127.0.0.1:4173/?audioDebug',out=new URL('../../documentation/screenshots/audio/',import.meta.url);await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--autoplay-policy=document-user-activation-required']});const context=await browser.newContext({viewport:{width:1280,height:800}});const page=await context.newPage();page.setDefaultTimeout(120000);
const errors=[],requests=[],checks=[];page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(r.url().includes('/audio/'))requests.push(r.url());});
await context.route('**/*',route=>{const u=route.request().url();return /^https?:/.test(u)&&new URL(u).origin!==new URL(base).origin?route.abort():route.continue();}); // local-only test: no leaderboard/research traffic
const check=(name,ok,details)=>{checks.push({name,ok:!!ok,details});console.log((ok?'PASS ':'FAIL ')+name);assert.ok(ok,name+' '+JSON.stringify(details??''));};
const state=s=>page.waitForFunction(s=>document.querySelector('#ui').dataset.state===s,s);
const step=seconds=>page.evaluate(async seconds=>{const g=window.__mmc.game;for(let n=0;n<seconds;n+=1/30){g.step(g.time+1/30,1/30,false);await Promise.resolve();}},seconds);
const diag=()=>page.evaluate(()=>window.__mmcAudio.diagnostics);
async function phaseWait(id){await page.waitForFunction(id=>window.__mmcAudio.diagnostics.activeMusic.includes(id),id);await page.waitForTimeout(750);}
let watchdogPending=Promise.resolve();
const watchdog=setInterval(()=>{watchdogPending=(async()=>{try{console.log('STATE',await page.evaluate(()=>({screen:document.querySelector('#ui')?.dataset.state,n:window.__mmcItems?.training.trainingRecord?.responses.length,music:window.__mmcAudio?.diagnostics.music,context:window.__mmcAudio?.diagnostics.state})));}catch{}})();},15000);
try{
 await page.goto(base);await page.waitForFunction(()=>window.__mmcAudio&&window.__mmc&&window.__mmcItems&&document.querySelector('#loading').hidden);await page.evaluate(()=>window.__mmc.game.renderer.setAnimationLoop(null));
 check('autoplay locked before any gesture',(await diag()).unlocked===false&&requests.length===0);
 await page.locator('#mmc-first-name').click();await phaseWait('music_02_main_menu_loop');check('menu loop begins only after trusted pointer gesture',(await diag()).state==='running');
 const decoded=await page.evaluate(async()=>{const manifest=await fetch('audio/AUDIO_MANIFEST.json').then(r=>r.json()),context=new OfflineAudioContext(2,44100,44100),results=[];for(const a of manifest.assets){const response=await fetch('audio/'+a.relative_path),b=await context.decodeAudioData(await response.arrayBuffer());let peak=0;for(let ch=0;ch<b.numberOfChannels;ch++){const d=b.getChannelData(ch);for(let i=0;i<d.length;i+=31)peak=Math.max(peak,Math.abs(d[i]));}results.push({file:a.relative_path,seconds:b.duration,channels:b.numberOfChannels,sampleRate:b.sampleRate,peak,ok:Math.abs(b.duration-a.duration)<.12&&b.numberOfChannels===a.channels&&peak>0});}return results;});
 check('all 30 active files decode fully, with expected duration/channels and nonzero signal',decoded.length===30&&decoded.every(x=>x.ok),decoded.filter(x=>!x.ok));
 await page.evaluate(()=>{const m=window.__mmcAudio.manager;window.__audioAnalyser=m.context.createAnalyser();window.__audioAnalyser.fftSize=2048;m.master.connect(window.__audioAnalyser);});
 const rms=async()=>page.evaluate(async()=>{let max=0;const a=window.__audioAnalyser,d=new Float32Array(a.fftSize);for(let j=0;j<10;j++){await new Promise(r=>setTimeout(r,30));a.getFloatTimeDomainData(d);max=Math.max(max,Math.sqrt(d.reduce((n,x)=>n+x*x,0)/d.length));}return max;});
 check('real WebAudio music signal reaches master output',await rms()>1e-5);
 await page.evaluate(()=>{window.__mmcUI.settings.set({sound:false});window.__mmcUI.settings.apply();});await page.waitForTimeout(160);check('mute silences actual master signal',await rms()<1e-7);
 await page.evaluate(()=>{window.__mmcUI.settings.set({sound:true,masterVolume:70,music:30,ambience:15,effects:45});window.__mmcUI.settings.apply();});await page.waitForTimeout(160);check('unmute restores actual signal',await rms()>1e-5);
 check('audio settings persist without overwriting other preferences',await page.evaluate(()=>{const p=JSON.parse(localStorage.getItem('mmc.preferences'));return p.music===30&&p.ambience===15&&p.effects===45&&p.masterVolume===70&&p.quality;}));
 check('existing Settings has enabled music and accessible ambience controls',await page.evaluate(()=>!document.querySelector('[data-setting="music"]').disabled&&document.querySelector('[data-setting="ambience"]').getAttribute('aria-label')==='Ambience volume'));
 await page.fill('#mmc-first-name','Audio');await page.fill('#mmc-last-name','Tester');await page.press('#mmc-last-name','Enter');await state('TUTORIAL');
 const t=page.locator('[data-screen="TUTORIAL"]');for(let i=0;i<3;i++)await t.locator('[data-action="next"]').click();await t.getByRole('button',{name:'Finish',exact:true}).click();await state('TRAINING');await phaseWait('music_03_training_lab_loop');
 check('training theme plays during the real Training Lab',(await diag()).music==='music_03_training_lab_loop');
 await completeTrainingForTest(page);await page.locator('[data-screen="TRAINING_COMPLETE"] [data-action="begin-main-game"]').click();await state('MAIN_GAME');await skipGameplayTutorial(page);await phaseWait('music_01_main_gameplay_loop');await step(2);
 check('gameplay theme replaces training cleanly',(await diag()).activeMusic.length===1&&(await diag()).music==='music_01_main_gameplay_loop');
 const env=(await diag()).environment;check('cached real city water and tree geometry exists',env.waterPatches>0&&env.treePositions>0,env);
 const proximity=await page.evaluate(()=>{const a=window.__mmcAudio,e=a.environment,p=e.water[0].triangles[0].a;return {near:e.sample(p),far:e.sample({x:10000,z:10000})};});
 check('water and leaves fall off from actual geometry; distant city is quiet',proximity.near.water>0&&proximity.far.water===0&&proximity.far.leaves===0,proximity);
 const musicStarts=(await diag()).started.filter(x=>x==='music_01_main_gameplay_loop').length;
 await page.keyboard.press('Escape');await state('PAUSED');check('pause ducks music and disables ambience without restarting track',(await diag()).paused===true);await page.locator('[data-screen="PAUSED"] [data-action="resume"]').click();await state('MAIN_GAME');
 check('resume retains the same gameplay loop',(await diag()).started.filter(x=>x==='music_01_main_gameplay_loop').length===musicStarts);
 await step(1);const index=await page.evaluate(()=>window.__mmcItems.encounters.slots.findIndex(s=>s.item));assert.ok(index>=0);
 await page.evaluate(i=>{const s=window.__mmcItems.encounters.slots[i],g=window.__mmc.grid,p=g.nearestWalkable(s.position.x+1.2,s.position.z,.35,6)??s.position;window.__mmc.player.position.set(p.x,g.heightAt(p.x,p.z),p.z);},index);await step(.25);await page.keyboard.press('Space');
 for(let elapsed=0;elapsed<32;elapsed+=.1){await step(.1);await page.waitForTimeout(35);if(await page.evaluate(()=>window.__mmcItems.encounters.interactionState==='explaining'))break;}
 check('real KNN prediction reaches explanation without audio driving gameplay',await page.evaluate(()=>window.__mmcItems.encounters.interactionState==='explaining'));
 const names=['knn_01_look','knn_02_remember','knn_03_compare','knn_04_vote','knn_05_decide'],played=(await diag()).started;
 check('each of the five real visual stages plays its matching cue exactly once',names.every(id=>played.filter(x=>x===id).length===1),names.map(id=>[id,played.filter(x=>x===id).length]));
 check('all three real neighbor and vote sounds survive animation events',['knn_06_neighbor_appears','knn_07_vote_count'].every(id=>played.filter(x=>x===id).length===3));
 const saved=await page.evaluate(()=>window.__mmcItems.store.get(window.__mmcUI.session.id).predictions.length);
 await page.locator('.mmc-ps__next').click();await page.waitForTimeout(120);check('actual clue view opening plays clue reveal once',(await diag()).started.filter(x=>x==='knn_08_clue_reveal').length===1);
 await page.locator('.mmc-ps__cluesview button').first().click();
 await page.getByRole('button',{name:'Replay Munch’s thinking',exact:true}).click();
 for(let elapsed=0;elapsed<32;elapsed+=.1){await step(.1);await page.waitForTimeout(35);if(await page.evaluate(()=>!window.__mmcItems.encounters.interaction?.replaying))break;}
 check('replay replays cues and never creates another prediction',await page.evaluate(n=>window.__mmcItems.store.get(window.__mmcUI.session.id).predictions.length===n,saved));
 const replayPlayed=(await diag()).started;
 check('replay uses a new cue scope',names.every(id=>replayPlayed.filter(x=>x===id).length===2));
 // Advance the existing authoritative clock to the final-five boundary without DOM timer polling.
 await page.evaluate(()=>{const g=window.__mmc.game,c=window.__mmcItems.challenge.clock;for(let i=0;i<10000&&c.remaining>5.001+1e-7;i++)g.step(g.time+.03,Math.min(.03,c.remaining-5.001),false);});
 check('urgent timer above five seconds has no final countdown',(await diag()).started.filter(x=>x==='final_ticks').length===0);
 await page.evaluate(()=>{const g=window.__mmc.game;g.step(g.time+.002,.002,false);});
 check('fractional final-five boundary starts ticking',(await diag()).countdown.voice==='final_ticks');
 // phase 3: the round waits for the open clue review to be finished ("Last item") — finish it like a student would.
 if(!(await page.locator('.mmc-ps__cv-continue').isVisible()))await page.locator('.mmc-ps__next').click();await step(3.2);await page.locator('.mmc-ps__cv-continue').click();
 await step(90);await state('RESULTS');await phaseWait('music_05_results_loop');
 check('new buzzer plays once and results theme is selected',(await diag()).started.filter(x=>x==='final_buzzer').length===1&&(await diag()).music==='music_05_results_loop');
 check('Results transition retains the natural buzzer tail',(await diag()).countdown.voice==='final_buzzer'&&(await diag()).countdown.ducked);
 await page.locator('[data-screen="RESULTS"] [data-action="play-again"]').click();await state('MAIN_GAME');await phaseWait('music_01_main_gameplay_loop');check('Play Again transitions back without duplicate loops',(await diag()).activeMusic.length===1);
 const beforeSteps=(await diag()).started.filter(x=>x.startsWith('munch_0')&&x.includes('step')).length;await step(1);check('stationary Munch does not generate footsteps',(await diag()).started.filter(x=>x.startsWith('munch_0')&&x.includes('step')).length===beforeSteps);

 // Real keyboard locomotion remains silent with unchanged visual clips.
 let moved=false;
 for(const key of ['w','a','s','d']){
  const before=await page.evaluate(()=>({x:window.__mmc.player.position.x,z:window.__mmc.player.position.z}));
  await page.keyboard.down(key);for(let i=0;i<15;i++){await step(.1);await page.waitForTimeout(35);}await page.keyboard.up(key);
  moved=await page.evaluate(p=>Math.hypot(window.__mmc.player.position.x-p.x,window.__mmc.player.position.z-p.z)>1,before);if(moved)break;
 }
 check('actual keyboard movement remains silent',moved&&!(await diag()).started.some(x=>/walk_step|run_step/.test(x)));
 await page.keyboard.down('Shift');await page.keyboard.down('w');await step(.5);
 const runClip=await page.evaluate(()=>window.__mmc.game.munchCharacter.currentClip);
 await page.keyboard.up('w');await page.keyboard.up('Shift');
 check('running animation still plays without footsteps',runClip==='Run'&&!(await diag()).started.some(x=>/walk_step|run_step/.test(x)));
 await step(.3);const stopped=(await diag()).started.filter(x=>x.includes('step_')).length;await step(1);check('footfalls cease after movement stops',(await diag()).started.filter(x=>x.includes('step_')).length===stopped);
 await page.screenshot({path:new URL('gameplay-audio.png',out).pathname});
 check('all normal assets loaded without audio failures',(await diag()).missing.length===0,(await diag()).missing);check('no browser application errors',errors.length===0,errors);

 // Isolated audio-only stress workload, after all gameplay assertions and before reload.
 const stable=await page.evaluate(()=>{const m=window.__mmcAudio.manager;m.stopTransients();m.syncCountdown('stability-probe',10,true,false);const before=m.diagnostics.mixer.automationWrites;for(let i=0;i<600;i++)m.syncCountdown('stability-probe',10,true,false);return m.diagnostics.mixer.automationWrites-before;});
 check('600 unchanged snapshots schedule no new gain automation',stable===0,stable);
 const warm=await diag();
 for(let cycle=0;cycle<3;cycle++)for(const id of ['music_02_main_menu_loop','music_03_training_lab_loop','music_01_main_gameplay_loop','music_05_results_loop']){
  await page.evaluate(id=>window.__mmcAudio.manager.setMusic(id),id);await page.waitForFunction(id=>window.__mmcAudio.diagnostics.activeMusic.includes(id),id);
  assert.ok((await diag()).activeMusic.length<=2,'controlled crossfade budget');await page.waitForTimeout(700);
  assert.equal((await diag()).activeMusic.length,1,'faded sources cleaned up');
 }
 const afterCycles=await diag();
 check('three complete music cycles reuse decoded buffers',afterCycles.loads===warm.loads&&afterCycles.mixer.decodedBytes===warm.mixer.decodedBytes,{before:warm.loads,after:afterCycles.loads,decodedBytes:afterCycles.mixer.decodedBytes});
 check('all audio shares one context',afterCycles.spatial.createdContexts===1,afterCycles.spatial);
 check('ambience remains one loop per environment key',new Set(afterCycles.loops.map(x=>x.key)).size===afterCycles.loops.length&&afterCycles.loops.length<=3);
 await page.evaluate(()=>{const m=window.__mmcAudio.manager;m.setDucked(true);m.requestDuck('probe',.5);});
 check('overlapping duck requests select strongest reduction',(await diag()).mixer.duckFactor===.5);
 await page.evaluate(()=>window.__mmcAudio.manager.requestDuck('probe',null));
 check('ending one duck preserves the remaining educational mix',(await diag()).mixer.duckFactor===.75);
 await page.evaluate(()=>window.__mmcAudio.manager.setDucked(false));
 check('music restores after the final duck ends',(await diag()).mixer.duckFactor===1);
 const finalDiagnostics=await diag();
 await page.reload();await page.waitForFunction(()=>window.__mmcAudio&&window.__mmcItems&&document.querySelector('#loading').hidden);await page.evaluate(()=>window.__mmc.game.renderer.setAnimationLoop(null));
 check('preferences restore across page reload',await page.evaluate(()=>window.__mmcUI.preferences.ambience===15&&window.__mmcUI.preferences.music===30&&window.__mmcUI.preferences.effects===45));
 await page.evaluate(()=>window.__mmcUI.state.open('SETTINGS'));await page.getByRole('tab',{name:'Audio',exact:true}).click();await page.setViewportSize({width:390,height:844});
 check('audio settings remain usable on small screens',await page.getByLabel('Ambience volume').isVisible()&&await page.getByLabel('Master volume',{exact:true}).isVisible());
 await page.getByLabel('Ambience volume').scrollIntoViewIfNeeded();await page.getByLabel('Ambience volume').press('ArrowRight');await page.getByRole('button',{name:'Apply Changes',exact:true}).click();
 check('native keyboard ambience slider applies and saves',await page.evaluate(()=>window.__mmcUI.preferences.ambience===20&&JSON.parse(localStorage.getItem('mmc.preferences')).ambience===20));
 await page.waitForTimeout(700);await page.screenshot({path:new URL('audio-settings-mobile.png',out).pathname,fullPage:true});
 await writeFile(new URL('audio-browser-report.json',out),JSON.stringify({checks,decoded,errors,diagnostics:finalDiagnostics,listening:'Automated decoding and actual signal tests; no subjective listening approval.'},null,2));console.log(`${checks.length}/${checks.length} audio browser checks passed`);
}finally{clearInterval(watchdog);await watchdogPending;await context.close();await browser.close();}
