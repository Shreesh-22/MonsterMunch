import { AudioIntegration } from './audio/AudioIntegration';
import { Game } from './core/Game';
import { Application } from './ui/Application';
import { loadPreferences } from './ui/preferences';
import { ItemIntegration } from './items/ItemIntegration';
import './ui/tokens.css';
import './ui/mmc-ui.css';
import './ui/application.css';
import './ui/arcade/styles';
const app=document.getElementById('app')!, hud=document.getElementById('hud')!;
const loading=document.getElementById('loading')!, loadText=document.getElementById('loadText')!, fill=document.getElementById('loadFill')!;
let game=new Game(app,hud,loadPreferences().quality);
const progress=(f:number,label:string)=>{fill.style.width=`${Math.round(f*100)}%`;loadText.textContent=label;};
const ui=new Application(document.getElementById('ui')!,()=>game,async quality=>{
  // Presets select geometry LOD, batching and material types during loading. Preserve the
  // application and camera/player state while rebuilding only the quality-dependent view.
  const snapshot=game.snapshot(); audio.detachGame(); items?.detachGame(); game.dispose(); loading.hidden=false;
  game=new Game(app,hud,quality); game.renderer.domElement.tabIndex=-1; game.onMessage=text=>ui.notify(text);
  try { await game.load(progress); game.restore(snapshot); game.start(); items?.attachGame(game); audio.attachGame(game); }
  finally { loading.hidden=true; }
});
const audio=new AudioIntegration(ui);
if(import.meta.env.DEV||(import.meta.env.VITE_AUDIO_DEBUG==='true'&&new URLSearchParams(location.search).has('audioDebug')))
  (window as unknown as {__mmcAudio:AudioIntegration}).__mmcAudio=audio;
game.renderer.domElement.tabIndex=-1; game.onMessage=text=>ui.notify(text);
game.load(progress).then(async()=>{loading.hidden=true;ui.cityReady();game.start();(await itemsReady)?.attachGame(game);audio.attachGame(game);}).catch((err:unknown)=>{
  console.error(err);loadText.textContent=`Could not load the city: ${err instanceof Error?err.message:String(err)}. Check public/assets.`;fill.style.background='#ff8a8a';
});
// Items: shared catalog + GLB cache, Training Lab items and main-game encounters (src/items/). Loads in parallel with the city.
let items: ItemIntegration | null = null;
const itemsReady=ItemIntegration.create(ui).then(i=>{items=i;(window as unknown as {__mmcItems:ItemIntegration|null}).__mmcItems=i;return i;});
// UI integration API; ItemIntegration owns the student-trained KNN lifecycle.
(window as unknown as { __mmcUI: Application }).__mmcUI=ui;
