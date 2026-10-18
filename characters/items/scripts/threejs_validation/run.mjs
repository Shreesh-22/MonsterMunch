import {chromium} from '/tmp/claude-0/pwshim2.mjs'; import fs from 'fs';
const b=await chromium.launch(); const p=await b.newPage(); const errs=[];
p.on('console',m=>{if(m.type()==='error')errs.push(m.text())}); p.on('pageerror',e=>errs.push(String(e)));
await p.goto('http://127.0.0.1:8765/index.html'); await p.waitForFunction(()=>window.__result,null,{timeout:240000});
const r=await p.evaluate(()=>window.__result); fs.writeFileSync('png.b64',r.png.split(',')[1]); delete r.png; r.consoleErrors=errs;
fs.writeFileSync('threejs_result.json',JSON.stringify(r,null,1)); console.log(r.items.filter(x=>x.ok).length,'loaded', errs.length,'errors'); await b.close();
