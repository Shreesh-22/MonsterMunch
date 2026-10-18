import type { Game } from '../core/Game';
import type { Application } from '../ui/Application';
import type { StateSnapshot } from '../ui/StateManager';
import type { AudioId } from './assets';
import { gameAudio, type AudioManager } from './AudioManager';
import { onAudioEvent, type AudioEvent } from './events';
import { EnvironmentAudio } from './EnvironmentAudio';
const MUSIC={menu:'music_02_main_menu_loop',training:'music_03_training_lab_loop',city:'music_01_main_gameplay_loop',results:'music_05_results_loop'} as const;
const REACTIONS:Partial<Record<string,AudioId>>={Eating:'munch_10_eating',Happy:'munch_07_happy',Confused:'munch_08_confused',CoughPuke:'munch_08_confused'};
const STAGES:Record<string,AudioId>={observe:'knn_01_look',remember:'knn_02_remember',compare:'knn_03_compare',vote:'knn_04_vote',decide:'knn_05_decide'};
/** Presentation observer only. No callbacks into navigation, gameplay, clocks, research or scores. */
export class AudioIntegration {
  private game:Game|null=null;
  private environment:EnvironmentAudio|null=null;
  private lastClip:string|null=null;
  private sampling=0;
  private lastScreen='';
  private state:StateSnapshot;
  private scopes=new Map<string,Set<string>>();
  private abort=new AbortController();
  private unsubscribe:()=>void;
  private unbus:()=>void;
  private warming=false;
  private proximity={water:0,leaves:0,waterDistance:30,treeDistance:24};
  private frame=(_t:number,dt:number)=>this.update(dt);
  constructor(private ui:Application,readonly manager:AudioManager=gameAudio){
    this.state=ui.state.snapshot;
    this.unsubscribe=ui.state.subscribe(s=>this.onState(s));this.unbus=onAudioEvent(e=>this.onEvent(e));
    const opts={signal:this.abort.signal,capture:true};
    const unlock=()=>{void manager.unlock().then(()=>{if(!this.warming&&manager.isRunning){this.warming=true;void manager.preloadCues();}});};
    document.addEventListener('pointerdown',unlock,opts);
    document.addEventListener('keydown',e=>{if(!e.repeat&&!e.ctrlKey&&!e.metaKey&&!e.altKey)unlock();},opts);
    // One click observer covers native keyboard button activation too; no hover/keydown duplication.
    document.addEventListener('click',e=>this.click(e),{signal:this.abort.signal});
    document.addEventListener('visibilitychange',()=>manager.setHidden(document.hidden),{signal:this.abort.signal});
    window.addEventListener('pagehide',e=>{if((e as PageTransitionEvent).persisted)manager.setHidden(true);else this.dispose();},{signal:this.abort.signal});
    window.addEventListener('pageshow',()=>manager.setHidden(document.hidden),{signal:this.abort.signal});
    manager.setHidden(document.hidden);
  }
  attachGame(game:Game):void {
    this.detachGame();this.game=game;this.environment=game.city?new EnvironmentAudio(game.city.root):null;this.sampling=1;game.updaters.add(this.frame);
  }
  detachGame():void {this.game?.updaters.delete(this.frame);this.game=null;this.environment=null;this.lastClip=null;}
  private onState(s:StateSnapshot):void {
    const previous=this.state;this.state=s;
    const phase=['TRAINING','TRAINING_COMPLETE'].includes(s.screen)?'training':s.screen==='RESULTS'?'results':['TUTORIAL','EXPLORATION','MAIN_GAME'].includes(s.screen)?'city':'menu';
    if(s.screen!=='MAIN_GAME'&&s.screen!=='RESULTS')this.manager.cancelCountdown();
    if(s.screen==='MAIN_GAME'&&previous?.screen==='RESULTS')this.manager.cancelCountdown();
    this.manager.setMusic(MUSIC[phase]);
    this.manager.setPaused(s.overlays.length>0||!s.gameplayEnabled);
    if(s.screen!==this.lastScreen){
      if(s.screen==='MAIN_GAME'&&previous?.screen!=='MAIN_GAME')void this.manager.cue('music_09_game_start',{group:'ui',priority:90,volume:.6});
      this.lastScreen=s.screen;
      if(!s.gameplayEnabled){this.scopes.clear();this.manager.setDucked(false);}
    }
    if(previous&&s.current!==previous.current&&s.screen===previous.screen&&['PAUSED','SETTINGS','MAP'].includes(s.current))void this.manager.cue('ui_01_button_click',{key:'menu-open',group:'ui',cooldown:.18,volume:.4});
  }
  private click(e:MouseEvent):void {
    const target=e.target;if(!(target instanceof Element))return;
    const button=target.closest<HTMLButtonElement>('button');if(!button||button.disabled||button.closest('[inert],[hidden]'))return;
    if(button.closest('.mmc-kb')||button.closest('.mmc-ps'))return; // their real event hooks own these cues
    const action=button.dataset.action??button.dataset.encounter??'';
    if(['settings','pause','map','resume','begin-main-game','play-again','inspect','continue','skip','replay'].includes(action))return; // state transition owns it
    let id:AudioId=/back|close|cancel|quit/.test(action)?'ui_03_button_back':button.matches('[data-classify],.mmc-classify')?'ui_02_button_confirm':'ui_01_button_click';
    if(button.matches('[data-item-id]'))id='ui_09_item_select';
    void this.manager.cue(id,{group:'ui',priority:60,volume:.45});
  }
  private onEvent(event:AudioEvent):void {
    if(event.type==='knn-end'){this.scopes.delete(event.scope);this.manager.setDucked(this.scopes.size>0);return;}
    if(event.type==='knn-stage'||event.type==='knn-neighbor'||event.type==='knn-vote'){
      let seen=this.scopes.get(event.scope);if(!seen){seen=new Set();this.scopes.set(event.scope,seen);}this.manager.setDucked(true);
      const key=event.type==='knn-stage'?event.stage:event.type+event.index;if(seen.has(key))return;seen.add(key);
      if(event.skipped&&(event.type!=='knn-stage'||event.stage!=='decide'))return;
      const id=event.type==='knn-stage'?STAGES[event.stage]:event.type==='knn-neighbor'?'knn_06_neighbor_appears':'knn_07_vote_count';
      if(id)void this.manager.cue(id,{key:event.scope+key,group:event.type==='knn-stage'?'knn':'knn-detail',priority:event.type==='knn-stage'?100:70,volume:event.type==='knn-stage'?.8:.32});
      return;
    }
    if(event.type==='timer')this.manager.syncCountdown(event.scope,event.remaining,event.running,event.expired);
    if(event.type==='timer-cancel')this.manager.cancelCountdown(event.scope);
    if(event.type==='inspect')void this.manager.cue('ui_10_inspect',{group:'ui',priority:65,volume:.45});
    if(event.type==='training-item')void this.manager.cue('ui_09_item_select',{group:'ui',priority:40,volume:.3});
    if(event.type==='outcome')void this.manager.cue(event.correct?'music_07_success_jingle':'music_08_incorrect_jingle',{group:'ui',priority:85,volume:.55});
    if(event.type==='clue-open')void this.manager.cue('knn_08_clue_reveal',{group:'knn',priority:100,volume:.7});
    // Prepared for Phase 3's real countdown events; no independent countdown or gameplay timer is added.
    if(event.type==='clue-countdown'&&event.remaining>0)void this.manager.cue('ui_11_countdown_tick',{key:`clue-tick-${event.remaining}`,group:'ui',volume:.3});
    if(event.type==='clue-ready'||event.type==='clue-continue')void this.manager.cue('ui_02_button_confirm',{group:'ui',volume:.4});
  }
  private update(dt:number):void {
    const game=this.game,pose=game?.playerPose;if(!game||!pose)return;
    const active=this.state.gameplayEnabled&&game.isGameplayEnabled&&!document.hidden,clip=game.munchCharacter?.currentClip??null;
    if(active&&clip!==this.lastClip){if(clip&&REACTIONS[clip])void this.manager.cue(REACTIONS[clip]!,{group:'character',priority:50,volume:.5});}
    this.lastClip=clip;this.sampling+=dt;
    if(this.sampling<.2)return;this.sampling=0;
    this.proximity=this.environment?.sample(pose.position)??{water:0,leaves:.035,waterDistance:30,treeDistance:24};
    this.manager.setAmbience('wind','ambience_01_soft_wind_loop',active?.12:0);
    this.manager.setAmbience('water','ambience_03_water_loop',active?this.proximity.water:0);
    this.manager.setAmbience('leaves','ambience_02_tree_leaves_loop',active?this.proximity.leaves:0);
  }
  get diagnostics(){return {...this.manager.diagnostics,environment:this.environment?.diagnostics,proximity:{...this.proximity},activeKnnScopes:this.scopes.size};}
  dispose():void {this.abort.abort();this.unsubscribe();this.unbus();this.detachGame();this.scopes.clear();this.manager.dispose();}
}
