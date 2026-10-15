import assert from 'node:assert/strict';import {writeFile} from 'node:fs/promises';
const {chromium}=await import(process.env.MMC_PLAYWRIGHT_MODULE || 'playwright');
const output=new URL('../../documentation/screenshots/',import.meta.url).pathname;
const browser=await chromium.launch({headless:true});const checks=[];
try {
 const page=await browser.newPage({viewport:{width:1280,height:800}});await page.goto(process.env.MMC_TEST_URL || 'http://localhost:5173');await page.locator('#loading').waitFor({state:'hidden',timeout:60000});
 await page.evaluate(()=>window.__mmc.game.renderAt(2));
 const capture=async name=>{await page.evaluate(()=>window.__mmc.game.renderAt(2));await page.screenshot({path:output+name+'.png',animations:'disabled'});};
 for(const [label,size] of [['',{width:1280,height:800}],['-mobile',{width:390,height:844}]]) {
  await page.setViewportSize(size);await page.evaluate(()=>window.__mmcUI.state.navigate('MAIN_MENU'));await capture('main-menu'+label);
  assert.ok(await page.locator('[data-screen="MAIN_MENU"] > .mmc-panel').evaluate(el=>{const r=el.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth}));checks.push('Menu fits '+size.width);
  await page.getByRole('button',{name:'Play',exact:true}).click();await page.getByLabel('Display name').fill('Anonymous Explorer');await page.getByLabel('Session code').fill('LOCAL');await capture('session-setup'+label);
  await page.getByRole('button',{name:'Continue',exact:true}).click();await capture('tutorial'+label);await page.getByRole('button',{name:'Finish',exact:true}).click();await capture('gameplay-hud'+label);
  await page.getByRole('button',{name:'Pause',exact:true}).click();await capture('pause-menu'+label);await page.locator('[data-screen="PAUSED"]').getByRole('button',{name:'Settings',exact:true}).click();await capture('settings'+label);
  assert.ok(await page.locator('.mmc-settings').evaluate(el=>{const r=el.getBoundingClientRect(),body=el.querySelector('.mmc-settings__body').getBoundingClientRect(),foot=el.querySelector('footer').getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&body.bottom<=foot.top+1}));checks.push('Settings body/footer fit without overlap '+size.width);
  await page.getByRole('tab',{name:'Accessibility',exact:true}).click();await page.getByRole('radio',{name:'150%',exact:true}).click();await page.getByRole('button',{name:'Apply Changes',exact:true}).click();
  assert.ok(await page.locator('.mmc-settings').evaluate(el=>{const body=el.querySelector('.mmc-settings__body').getBoundingClientRect(),foot=el.querySelector('footer').getBoundingClientRect();return body.bottom<=foot.top+1}));checks.push('150% text retains separate footer '+size.width);
  await page.getByRole('radio',{name:'100%',exact:true}).click();await page.getByRole('button',{name:'Apply Changes',exact:true}).click();await page.getByRole('tab',{name:'Graphics',exact:true}).click();
  await page.keyboard.press('Escape');await page.keyboard.press('Escape');
 }
 await writeFile(output+'layout-verification.json',JSON.stringify({checks},null,2));console.log(checks);
}finally{await browser.close();}
