import { Game } from './core/Game';
import { Application } from './ui/Application';
import { loadPreferences } from './ui/preferences';
import './ui/tokens.css';
import './ui/mmc-ui.css';
import './ui/application.css';
const app=document.getElementById('app')!, hud=document.getElementById('hud')!;
const loading=document.getElementById('loading')!, loadText=document.getElementById('loadText')!, fill=document.getElementById('loadFill')!;
let game=new Game(app,hud,loadPreferences().quality);
const progress=(f:number,label:string)=>{fill.style.width=`${Math.round(f*100)}%`;loadText.textContent=label;};
const ui=new Application(document.getElementById('ui')!,()=>game,async quality=>{
  // Presets select geometry LOD, batching and material types during loading. Preserve the
  // application and camera/player state while rebuilding only the quality-dependent view.
  const snapshot=game.snapshot(); game.dispose(); loading.hidden=false;
  game=new Game(app,hud,quality); game.renderer.domElement.tabIndex=-1; game.onMessage=text=>ui.notify(text);
  try { await game.load(progress); game.restore(snapshot); game.start(); }
  finally { loading.hidden=true; }
});
game.renderer.domElement.tabIndex=-1; game.onMessage=text=>ui.notify(text);
game.load(progress).then(()=>{loading.hidden=true;ui.cityReady();game.start();}).catch((err:unknown)=>{
  console.error(err);loadText.textContent=`Could not load the city: ${err instanceof Error?err.message:String(err)}. Check public/assets.`;fill.style.background='#ff8a8a';
});
// Typed integration API for future gameplay; no datasets, sessions, scores or ML runs start here.
(window as unknown as { __mmcUI: Application }).__mmcUI=ui;
