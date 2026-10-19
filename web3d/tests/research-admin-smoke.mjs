// Isolated sign-in callback smoke. No production email or records are sent.
import assert from 'node:assert/strict';import {spawn} from 'node:child_process';import {chromium} from 'playwright';
const port=5189,url=`http://127.0.0.1:${port}`;
const vite=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{stdio:['ignore','pipe','pipe'],env:{...process.env,VITE_SUPABASE_URL:'https://isolated.invalid',VITE_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_ISOLATED_FIXTURE_ONLY'}});
await new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(Error('Local sign-in page did not start')),20000);vite.stdout.on('data',d=>{if(/ready in|Local:/.test(String(d))){clearTimeout(timeout);resolve();}});vite.once('exit',()=>reject(Error('Local server exited')));});
const browser=await chromium.launch({channel:'chrome'});
try{
 const page=await browser.newPage();let issued;
 await page.route('https://isolated.invalid/**',route=>{const req=route.request();if(req.url().endsWith('/auth/v1/user'))return route.fulfill({json:{id:'isolated-admin',email:'isolated@example.invalid',email_confirmed_at:new Date().toISOString()}});issued=req.postDataJSON();return route.fulfill({json:{sessionId:'isolated-session',expiresAt:Date.now()+60000,capability:'isolated-capability'}});});
 await page.goto(url+'/research-access.html#access_token=isolated-token&expires_in=3600');await page.waitForSelector('#authorized:not([hidden])');assert.equal(new URL(page.url()).hash,'');assert.equal(new URL(page.url()).pathname,'/');assert.equal(new URL(page.url()).searchParams.get('research-test'),'1');
 await page.locator('#issue').click();await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Confirm your own'));assert.equal(issued,undefined);
 await page.locator('#consent').check();await page.locator('#issue').click();await page.waitForSelector('#game:not([hidden])');assert.equal(issued.selfTest,true);assert.equal(issued.consentVerified,true);assert.equal(issued.action,'issue');assert.ok((await page.locator('#game').getAttribute('href')).startsWith(url+'/#research='));
 console.log('PASS: callback clears fragments, verifies sign-in, requires own-test consent and sends a self-test-only request. All requests stayed isolated.');
}finally{await browser.close();vite.kill('SIGTERM');}
