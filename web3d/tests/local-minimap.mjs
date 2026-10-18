import assert from 'node:assert/strict';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {Box3} from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import { completeTrainingForTest, skipGameplayTutorial } from './helpers/real-training.mjs';
const {chromium}=await import(process.env.MMC_PLAYWRIGHT_MODULE??'playwright');
const output=new URL('../../documentation/screenshots/local-minimap/',import.meta.url);await mkdir(output,{recursive:true});
const manifest=JSON.parse(await readFile(new URL('../public/assets/city/mmc_city_manifest.json',import.meta.url)));
const inventory=JSON.parse(await readFile(new URL('../../exports/full_city_v02/mmc_city_inventory.json',import.meta.url)));
const bridges=[],buildings=[];const loader=new GLTFLoader();
for(const district of manifest.districts){
 const bytes=await readFile(new URL('../../exports/full_city_v02/'+district.file,import.meta.url));const gltf=await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');gltf.scene.updateMatrixWorld(true);
 for(const name of inventory.districts[district.id].bridges??[]){const object=gltf.scene.getObjectByName(name);if(object){const box=new Box3().setFromObject(object);bridges.push({name,min:box.min.toArray(),max:box.max.toArray()});}}
 for(const name of inventory.districts[district.id].buildings??[]){const object=gltf.scene.getObjectByName(name);if(object){const box=new Box3();object.traverse(mesh=>{if(!mesh.isMesh)return;const materials=Array.isArray(mesh.material)?mesh.material:[mesh.material];if(materials.some(m=>/^M_(Wall|Roof)/.test(m.name)))box.union(new Box3().setFromObject(mesh));});if(box.isEmpty())box.setFromObject(object);buildings.push({name,min:box.min.toArray(),max:box.max.toArray()});}}
}
const browser=await chromium.launch({headless:true});const report={bridges,errors:[]};
try{
 const page=await browser.newPage({viewport:{width:1280,height:800}});page.on('pageerror',e=>report.errors.push(e.message));
 const state=s=>page.waitForFunction(s=>document.querySelector('#ui').dataset.state===s,s);
 const ready=async()=>{await page.goto(process.env.MMC_TEST_URL??'http://127.0.0.1:4173');await page.waitForFunction(()=>window.__mmc&&document.querySelector('#loading').hidden);await page.evaluate(()=>window.__mmc.game.renderAt(2));};
 const shot=async name=>{await page.waitForTimeout(200);await page.evaluate(()=>window.__mmc.game.renderAt(2));await page.screenshot({path:new URL(name+'.png',output).pathname});};
 await ready();await page.locator('#mmc-first-name').fill('Map').then(()=>page.locator('#mmc-last-name').fill('Navigator'));await page.locator('#mmc-last-name').press('Enter');await state('TUTORIAL');for(let i=0;i<4;i++)await page.locator('[data-screen="TUTORIAL"] [data-action="next"]').click();await state('TRAINING');
 // Isolated future-completed-session fixture, never included in the game or its normal student flow.
 await completeTrainingForTest(page);await page.locator('[data-action="begin-main-game"]').click();await state('MAIN_GAME'); await skipGameplayTutorial(page);
 const sample=()=>page.evaluate(()=>{
  const map=document.querySelector('.mmc-minimap'),image=map.querySelector('img'),arrow=map.querySelector('.mmc-map-player'),svg=map.querySelector('svg');const screen=arrow.getCTM();const r=svg.getBoundingClientRect();
  return {position:window.__mmc.player.position.toArray(),heading:window.__mmc.player.facingRadians,transform:arrow.getAttribute('transform'),mapTransform:image.style.transform,center:{x:screen.e,y:screen.f},expectedCenter:{x:r.width/2,y:r.height/2},scale:image.getBoundingClientRect().width/map.clientWidth,src:image.getAttribute('src'),imageCount:map.querySelectorAll('img').length,markers:map.querySelector('.mmc-map-markers').childElementCount};
 });
 const verify=async(x,z,heading=0)=>{
  await page.evaluate(([x,z,heading])=>{const {player,grid}=window.__mmc;player.position.set(x,grid.heightAt(x,z),z);player.heading=heading;},[x,z,heading]);
  const expected=[-50+(2.5-x)/296*100,-50+(4.5-z)/296*100];
  await page.waitForFunction(expected=>{const match=document.querySelector('.mmc-map-environment').style.transform.match(/translate\(([-\d.]+)%, ([-\d.]+)%\)/);return match&&Math.abs(Number(match[1])-expected[0])<.0001&&Math.abs(Number(match[2])-expected[1])<.0001;},expected);
  await page.waitForFunction(t=>document.querySelector('.mmc-map-player').getAttribute('transform')===t,`translate(50 50) rotate(${(180-heading*180/Math.PI).toFixed(2)})`);
  const s=await sample();assert.equal(s.transform,`translate(50 50) rotate(${(180-heading*180/Math.PI).toFixed(2)})`);
  assert.ok(Math.abs(s.center.x-s.expectedCenter.x)<0.01&&Math.abs(s.center.y-s.expectedCenter.y)<0.01);assert.equal(s.scale,9.25);assert.equal(s.imageCount,1);return s;
 };
 report.cardinals=[];for(const [name,x,z,h] of [['north',0,10,Math.PI],['south',0,18,0],['east',4,14,Math.PI/2],['west',-4,14,-Math.PI/2]])report.cardinals.push({name,...await verify(x,z,h)});
 const turned=await verify(-4,14,Math.PI);assert.equal(turned.mapTransform,report.cardinals[3].mapTransform);assert.notEqual(turned.transform,report.cardinals[3].transform);
 // Every district uses the same origin/zoom; choose real walkable ground from existing collision data.
 report.districts=[];
 for(const district of manifest.districts){const p=await page.evaluate(bounds=>{const {grid}=window.__mmc;const [x0,y0,x1,y1]=bounds,cx=(x0+x1)/2,cz=-(y0+y1)/2;for(let radius=0;radius<36;radius+=.5)for(let dx=-radius;dx<=radius;dx+=.5)for(const dz of [-radius,radius])if(grid.isWalkable(cx+dx,cz+dz))return {x:cx+dx,z:cz+dz};throw new Error('No walkable district sample');},district.bounds_blender_xy);report.districts.push({name:district.id,...await verify(p.x,p.z)});}
 report.bridgeCrossings=[];assert.equal(bridges.length,9);
 for(const bridge of bridges){const points=await page.evaluate(bridge=>{const {grid}=window.__mmc;const cx=(bridge.min[0]+bridge.max[0])/2,cz=(bridge.min[2]+bridge.max[2])/2,xLong=bridge.max[0]-bridge.min[0]>bridge.max[2]-bridge.min[2],points=[];for(let d=-8;d<=8;d+=.5){const x=cx+(xLong?d:0),z=cz+(xLong?0:d);if(grid.isWalkable(x,z))points.push({x,z});}return points;},bridge);assert.ok(points.length>1);for(const point of points)await verify(point.x,point.z);report.bridgeCrossings.push({name:bridge.name,samples:points.length,first:points[0],last:points.at(-1)});}
 // Island edge/world boundary: no clamping, with surrounding water from the same padded SVG.
 report.boundaries=[];for(const [x,z] of [[-93,-99],[98,-99],[-93,108],[98,108]])report.boundaries.push(await verify(x,z));
 const building=buildings.sort((a,b)=>(b.max[0]-b.min[0])*(b.max[2]-b.min[2])-(a.max[0]-a.min[0])*(a.max[2]-a.min[2]))[0];report.largeBuilding={name:building.name,...await verify(building.min[0]-2,(building.min[2]+building.max[2])/2)};
 await verify(0,14,0);await page.evaluate(()=>{const {game,grid}=window.__mmc;game.camTarget.copy(grid.spawn);game.renderAt(2);});
 await shot('gameplay-desktop');report.render=await page.evaluate(()=>({calls:window.__mmc.game.renderer.info.render.calls,triangles:window.__mmc.game.renderer.info.render.triangles,geometries:window.__mmc.game.renderer.info.memory.geometries}));
 // Real controller movement: run through the spawn-area intersection and check every animation sample.
 report.motion=await page.evaluate(async()=>{
  const {game}=window.__mmc;const values=[];window.__mapOriginalRender=game.renderer.render;game.renderer.render=()=>{};game.frozen=false;game.start();
  window.__mapMotion=values;window.__mapSampler=()=>{const {player}=window.__mmc;const map=document.querySelector('.mmc-minimap'),image=map.querySelector('img'),arrow=map.querySelector('.mmc-map-player');values.push({x:player.position.x,z:player.position.z,heading:player.facingRadians,map:image.style.transform,arrow:arrow.getAttribute('transform')});window.__mapSamplerId=requestAnimationFrame(window.__mapSampler);};window.__mapSampler();return values;
 });
 await page.keyboard.down('Shift');await page.keyboard.down('KeyW');await page.keyboard.down('KeyD');await page.waitForTimeout(1500);await page.keyboard.up('KeyW');await page.keyboard.up('KeyD');await page.keyboard.up('Shift');
 report.motion=await page.evaluate(()=>{cancelAnimationFrame(window.__mapSamplerId);window.__mmc.game.renderer.render=window.__mapOriginalRender;window.__mmc.game.renderAt(2);return window.__mapMotion;});assert.ok(report.motion.length>=4);assert.ok(report.motion.every(s=>s.arrow.startsWith('translate(50 50)')));assert.ok(Math.hypot(report.motion.at(-1).x-report.motion[0].x,report.motion.at(-1).z-report.motion[0].z)>2);
 // Tracking error is bounded to one simulation step by browser RAF callback order; there is no follow filter/transition.
 let maxError=0;for(const s of report.motion){const match=s.map.match(/translate\(([-\d.]+)%, ([-\d.]+)%\)/);if(match){const x=2.5-(Number(match[1])+50)/100*296,z=4.5-(Number(match[2])+50)/100*296;maxError=Math.max(maxError,Math.hypot(x-s.x,z-s.z));}}report.maxSampleError=maxError;assert.ok(maxError<0.5);
 const beforeIdle=await sample();await page.waitForTimeout(150);const afterIdle=await sample();assert.equal(beforeIdle.mapTransform,afterIdle.mapTransform);
 // Test-only marker checks use world coordinates, then remove them before all delivered screenshots.
 await verify(0,14,0);await page.evaluate(()=>window.__mmcUI.setMapMarkers([{id:'test-only',position:{x:4,z:14},label:'Test integration'}]));report.marker=await page.evaluate(()=>{const marker=document.querySelector('.mmc-map-markers circle'),point=marker.getCTM();return {cx:marker.getAttribute('cx'),cy:marker.getAttribute('cy'),transform:marker.parentElement.getAttribute('transform'),matrix:{a:point.a,d:point.d,e:point.e,f:point.f}};});assert.equal(report.marker.cx,'12.5');assert.equal(report.marker.cy,'43.75');assert.equal(report.marker.transform,'translate(50.00000 6.25000)');await page.evaluate(()=>window.__mmcUI.setMapMarkers([]));
 for(const [name,width,height] of [['school-laptop',1024,768],['mobile',390,844]]){await page.setViewportSize({width,height});await shot('gameplay-'+name);assert.equal((await sample()).scale,9.25);const overlap=await page.evaluate(()=>{const a=document.querySelector('.mmc-minimap').getBoundingClientRect(),b=document.querySelector('.mmc-objective').getBoundingClientRect();return a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;});assert.equal(overlap,false);}
 await page.locator('[data-screen="HUD"] [data-action="settings"]').click();assert.equal(await page.locator('.mmc-minimap').isVisible(),false);await page.keyboard.press('Escape');await state('MAIN_GAME');
 await ready();await state('MAIN_MENU');await page.locator('#mmc-first-name').fill('Map').then(()=>page.locator('#mmc-last-name').fill('Navigator'));await page.waitForFunction(()=>!document.querySelector('#mmc-resume').hidden);await page.locator('[data-action="continue-adventure"]').click();await state('MAIN_GAME');await verify(0,14,0);assert.equal((await sample()).markers,0);
 report.lifecycle=await page.evaluate(async()=>{const Map=window.__mmcUI.minimap.constructor,pose={position:{x:0,z:0},heading:0},map=new Map(()=>({playerPose:pose}));map.setVisible(true);map.setVisible(false);const hidden=map.element.querySelector('img').style.transform;pose.position.x=10;await new Promise(r=>setTimeout(r,60));const stable=map.element.querySelector('img').style.transform===hidden;map.setVisible(true);map.dispose();const disposed=map.element.querySelector('img').style.transform;pose.position.x=20;await new Promise(r=>setTimeout(r,60));return {hiddenStable:stable,disposedStable:map.element.querySelector('img').style.transform===disposed,connected:map.element.isConnected,visible:map.visible};});assert.deepEqual(report.lifecycle,{hiddenStable:true,disposedStable:true,connected:false,visible:false});
 report.updateCost=await page.evaluate(()=>{const Map=window.__mmcUI.minimap.constructor,pose={position:{x:0,z:0},heading:0},map=new Map(()=>({playerPose:pose})),originalRAF=requestAnimationFrame,drawCalls=window.__mmc.game.renderer.info.render.calls;document.querySelector('.mmc-hud').append(map.element);window.requestAnimationFrame=()=>0;
  try{map.setVisible(true);const image=map.element.querySelector('img');const start=performance.now();for(let i=0;i<10000;i++){pose.position.x=Math.sin(i/100)*80;pose.position.z=Math.cos(i/100)*80;pose.heading=i/100;map.tick();}const milliseconds=(performance.now()-start)/10000;return {millisecondsPerUpdate:milliseconds,imageReused:map.element.querySelector('img')===image,imageCount:map.element.querySelectorAll('img').length,drawCallsUnchanged:drawCalls===window.__mmc.game.renderer.info.render.calls};}finally{map.dispose();window.requestAnimationFrame=originalRAF;}});assert.ok(report.updateCost.millisecondsPerUpdate<.1);assert.equal(report.updateCost.imageReused,true);assert.equal(report.updateCost.drawCallsUnchanged,true);assert.equal(report.updateCost.imageCount,1);
 assert.deepEqual(report.errors,[]);report.passed=true;await writeFile(new URL('report.json',output),JSON.stringify(report,null,2));console.log('Centered 32-unit minimap: cardinals, turning, 9 districts/bridges, boundaries, running, markers, resume and responsive layouts passed.',report.render,'max tracking sample error',maxError);
}finally{await browser.close();}
