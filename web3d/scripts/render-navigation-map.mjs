/** Offline export only: captures the actual loaded city with a vertical orthographic camera.
 * Does not alter the live scene, exported GLBs, or Blender files.
 * Vite must be running. MMC_PLAYWRIGHT_MODULE can point to an existing Playwright installation.
 */
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const {chromium}=await import(process.env.MMC_PLAYWRIGHT_MODULE??'playwright');
const transparent=process.argv.includes('--transparent');
const output=new URL('../../documentation/navigation-map/',import.meta.url);await mkdir(output,{recursive:true});
const browser=await chromium.launch({headless:true});
try{
 const page=await browser.newPage({viewport:{width:1280,height:800}});
 await page.goto(process.env.MMC_MAP_SOURCE_URL??'http://localhost:5173');
 await page.waitForFunction(()=>window.__mmc&&document.querySelector('#loading').hidden,null,{timeout:90000});
 await page.evaluate(async()=>{if(window.__mmc.game.qualityLevel!=='medium')await window.__mmcUI.applySettings({...window.__mmcUI.preferences,quality:'medium'});window.__mmc.game.renderAt(2);});
 for(const illustrated of (transparent?[true]:[false,true])){
  const capture=await page.evaluate(async ({illustrated,transparent})=>{
   const THREE=await import('/node_modules/three/build/three.module.js');
   const centerX=2.5,centerZ=4.5,span=296,resolution=4096;
   const scene=new THREE.Scene();scene.background=transparent?null:new THREE.Color(illustrated?'#159fc0':'#168bb1');
   const city=window.__mmc.city.root.clone(true);scene.add(city);
   const originalOcean=window.__mmc.game.scene.getObjectByName('Ocean');
   const ocean=transparent?null:originalOcean?.clone();if(ocean){ocean.material=originalOcean.material.clone();if(illustrated)ocean.material.fragmentShader=ocean.material.fragmentShader.replace('c *= 0.82 + 0.36*rip;','c *= 0.96 + 0.08*rip;').replace('vec3(0.10,0.16,0.18)','vec3(0.01,0.02,0.025)').replace('vec3(0.55,0.55,0.5)','vec3(0.015,0.03,0.03)').replace('vec3 deep = vec3(0.015,0.13,0.30), shallow = vec3(0.04,0.30,0.44);','vec3 deep = vec3(0.012,0.26,0.40), shallow = vec3(0.025,0.43,0.51);');scene.add(ocean);}
   const materials=new Map(),edges=[];
   city.traverse(o=>{
    if(o.isPoints||o.isSprite||o.isLine){o.visible=false;return;}
    if(!o.isMesh)return;
    const convert=source=>{
     if(materials.has(source))return materials.get(source);
     const water=/Water|Canal|Flow/.test(source.name),color=source.color?.clone()??new THREE.Color('#4bc9d1');
     if(water)color.set(illustrated?'#42d5d4':'#34b9ca');
     else if(illustrated){const hsl={};color.getHSL(hsl);color.setHSL(hsl.h,Math.min(.82,hsl.s*1.12),Math.min(.82,hsl.l*1.06+.012));}
     const material=new THREE.MeshLambertMaterial({color,side:source.side});material.name=source.name;
     materials.set(source,material);return material;
    };
    o.material=Array.isArray(o.material)?o.material.map(convert):convert(o.material);
    o.castShadow=false;o.receiveShadow=false;
    if(illustrated&&!o.isInstancedMesh&&/^M_(Roof|Wall)/.test(o.material.name)){
     const geometry=new THREE.EdgesGeometry(o.geometry,35),line=new THREE.LineSegments(geometry,new THREE.LineBasicMaterial({color:'#554637',transparent:true,opacity:.22}));
     line.matrixAutoUpdate=false;line.matrix.copy(o.matrixWorld);edges.push(line);
    }
   });
   scene.add(...edges);
   scene.add(new THREE.HemisphereLight('#fff6e4','#8cb8a3',illustrated?1.4:1.65));
   const light=new THREE.DirectionalLight('#fff0d5',illustrated?1.4:2);light.position.set(-80,200,-60);scene.add(light);
   const camera=new THREE.OrthographicCamera(-span/2,span/2,span/2,-span/2,.1,1000);
   camera.position.set(centerX,400,centerZ);camera.up.set(0,0,-1);camera.lookAt(centerX,0,centerZ);camera.updateMatrixWorld();
   const renderer=new THREE.WebGLRenderer({alpha:transparent,antialias:true,preserveDrawingBuffer:true});renderer.setSize(resolution,resolution);renderer.setPixelRatio(1);renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=illustrated?1.02:1.05;
   renderer.render(scene,camera);
   const data=renderer.domElement.toDataURL('image/png');let production=null;if(illustrated){renderer.setSize(2048,2048);renderer.render(scene,camera);production=renderer.domElement.toDataURL('image/png');}const diagnostics={runtimeQuality:window.__mmc.game.qualityLevel,resolution,centerX,centerZ,span,cameraPosition:camera.position.toArray(),cameraUp:camera.up.toArray(),direction:camera.getWorldDirection(new THREE.Vector3()).toArray(),drawCalls:renderer.info.render.calls,transparent};
   renderer.dispose();ocean?.material.dispose();materials.forEach(m=>m.dispose());for(const edge of edges){edge.geometry.dispose();edge.material.dispose();}
   return {data,production,diagnostics};
  },{illustrated,transparent});
  if(capture.production)await writeFile(new URL(transparent?'city-floating-2048.png':'city-illustrated-2048.png',output),Buffer.from(capture.production.split(',')[1],'base64'));
  const name=transparent?'city-floating-4096.png':illustrated?'city-illustrated-4096.png':'city-overhead-reference-4096.png';
  await writeFile(new URL(name,output),Buffer.from(capture.data.split(',')[1],'base64'));await writeFile(new URL(transparent?'floating-render.json':illustrated?'illustrated-render.json':'reference-render.json',output),JSON.stringify(capture.diagnostics,null,2));console.log(name,capture.diagnostics);
 }
 if(transparent){console.log("Original map assets and metadata preserved.");}else{
 const runtimeManifest=JSON.parse(await readFile(new URL('../public/assets/city/mmc_city_manifest.json',import.meta.url)));const runtimeSources=[];for(const district of runtimeManifest.districts)runtimeSources.push({file:district.file,sha256:createHash('sha256').update(await readFile(new URL('../public/assets/city/'+district.file,import.meta.url))).digest('hex')});
 const metadata=JSON.parse(await readFile(new URL('../public/assets/minimap/city-map.json',import.meta.url)));
 await writeFile(new URL('source-provenance.json',output),JSON.stringify({runtimeSources,sources:metadata.sources,manifestSha256:metadata.manifestSha256,transform:{centerX:2.5,centerZ:4.5,span:296,north:'Three.js -Z / Blender +Y',pixelX:'4096 * (x + 145.5) / 296',pixelY:'4096 * (z + 143.5) / 296'},referenceSha256:createHash('sha256').update(await readFile(new URL('city-overhead-reference-4096.png',output))).digest('hex')},null,2));
}
}finally{await browser.close();}
