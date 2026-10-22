import {NormalResearch} from '../research/NormalResearch';
import { ResearchRecorder } from '../research/ResearchRecorder';
import { ResearchSync } from '../research/ResearchSync';
import { CENTRALIZED_COLLECTION_ENABLED } from '../research/upload';
import { ItemSessionStore } from '../items/ItemSessionStore';
import type { Game } from '../core/Game';
import { StateManager, type StateSnapshot } from './StateManager';
import { createTemplates } from './templates';
import { createSettings, initUI, toast, setProgress, setRing, setStars, setItemImage, type SettingsState, type SettingsController } from './mmc-ui';
import { defaults, loadPreferences, savePreferences } from './preferences';
import { gameAudio } from '../audio/AudioManager';
import type { SessionContext, TrainingView, ClassificationEvent, FeedbackEvent, TrainingCompletion, ResultsData, HudData, DialogueData, EncounterPromptView, LeaderboardRow, GlobalBoardView } from './contracts';
import type { ChallengeHudView } from '../items/ChallengeController';
import { LocalSessionRepository, NAME_PART_MAX, cleanNamePart, fullName, namePartProblem, type SessionRepository, type Checkpoint } from './SessionRepository';
import { TutorialController } from './TutorialController';
import { ArcadeScreens } from './ArcadeScreens';
import { KeyboardGuide, spaceLabelFor } from './KeyboardGuide';
import { FullMap } from './FullMap';
import { Minimap, type MapMarker } from './Minimap';
import { devFlag } from '../core/devFlags';
export class Application {
  readonly state = new StateManager();
  readonly research = new ResearchRecorder({getItem:k=>localStorage.getItem(k),setItem:(k,v)=>localStorage.setItem(k,v)});
  readonly researchSync:ResearchSync;
  private normalResearch:NormalResearch;
  readonly collectNicknames = import.meta.env.VITE_COLLECT_NICKNAMES !== 'false';
  /** On-screen keyboard guide (driven by this class's own key handlers). */
  keyGuide!: KeyboardGuide;
  /** Keys that already triggered an encounter action and have not been released yet (one press = one step). */
  private readonly keyLatch = new Set<string>();
  readonly sessionDraft = { displayName: '', firstName: '', lastName: '' };
  private matches: SessionContext[]=[];
  private tutorial:TutorialController;
  private minimap:Minimap;
  private fullMap:FullMap;
  private sessionBusy=false;
  private lookupVersion=0;
  private lookupTimer=0;
  session: SessionContext | null = null;
  readonly settings: SettingsController;
  preferences = loadPreferences();
  private layers: Record<string, HTMLElement>;
  private focusStack: (HTMLElement | null)[] = [];
  private previous: StateSnapshot | null = null;
  private training: TrainingView | null = null;
  private completion: TrainingCompletion | null = null;
  private dialogue: DialogueData | null = null;
  private feedbackTimer = 0;
  private hudData: HudData = {};
  private ready = false;
  private busy = false;
  onClassification: ((event: ClassificationEvent) => void) | null = null;
  private classificationListeners = new Set<(event: ClassificationEvent) => void>();
  /** Main-game encounter prompt button/shortcut handler (set by the item system). */
  onEncounterAction: ((actionId: string) => void) | null = null;
  /** Set by the item integration: start a new challenge from the results screen. */
  onPlayAgain: (() => void) | null = null;
  /** Set by the item integration: rows for "This Device's Leaderboard" (pseudonyms only). */
  leaderboardSource: (() => LeaderboardRow[]) | null = null;
  private challengeHud: ChallengeHudView | null | undefined = undefined;
  /** Warm Arcade screens (Claude Design UI package) — presentation over the game's existing state. */
  readonly arcade: ArcadeScreens;
  private encounterPrompt: EncounterPromptView | null = null;
  private ackTimer = 0;
  constructor(private root: HTMLElement, private getGame: () => Game, private changeQuality: (quality: SettingsState['quality']) => Promise<void>, private repository:SessionRepository=new LocalSessionRepository()) {
    this.layers = createTemplates(root);
    let researchWarningShown=false;this.research.onError=()=>{if(!researchWarningShown){researchWarningShown=true;this.notify('Research records could not be saved locally. Keep this tab open and tell the researcher.','warning');}};
    this.researchSync=new ResearchSync({enabled:CENTRALIZED_COLLECTION_ENABLED,url:import.meta.env.VITE_SUPABASE_URL??'',publishableKey:import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY??'',storage:localStorage,recorder:this.research,
      session:async sid=>this.session?.id===sid?this.session:(await new LocalSessionRepository().list()).find(s=>s.id===sid),data:sid=>new ItemSessionStore().get(sid),warn:message=>this.notify(message,'warning')});
    const researchFragment=new URLSearchParams(location.hash.slice(1));if(['research','access_token','refresh_token'].some(k=>researchFragment.has(k)))history.replaceState(null,'',location.pathname+location.search);
    this.research.onSaved=sid=>this.researchSync.saved(sid);window.addEventListener('online',()=>this.researchSync.online());
    this.normalResearch=new NormalResearch(this.researchSync,message=>this.notify(message,'warning'),CENTRALIZED_COLLECTION_ENABLED);this.researchSync.start();
    (window as unknown as {__mmcResearchDiagnostics:()=>unknown}).__mmcResearchDiagnostics=()=>({authorization:this.normalResearch.diagnostics(),synchronization:this.researchSync.diagnostics(this.session?.id)});
    const settingsEl = this.layers.SETTINGS.querySelector<HTMLElement>('[data-mmc="settings"]')!;
    this.settings = createSettings(settingsEl, { defaults: defaults(), initial: this.preferences, onApply: s => void this.applySettings(s), onClose: () => { if(this.state.snapshot.current === 'SETTINGS') this.state.close(); } });
    this.tutorial=new TutorialController(this.layers.TUTORIAL,()=>void this.finishTutorial());
    this.fullMap=new FullMap(getGame,()=>this.state.close());this.layers.MAP=this.fullMap.element;root.append(this.fullMap.element);
    this.minimap=new Minimap(getGame,()=>{if(this.state.snapshot.gameplayEnabled)this.state.open('MAP');});this.layers.HUD.append(this.minimap.element);
    initUI(root);
    // created after initUI so the package's own buttons (which carry data-action for tests/accessibility) are not double-bound
    this.arcade=new ArcadeScreens(this.layers,{action:a=>this.action(a),classify:c=>this.classifyChoice(c)});
    this.keyGuide=new KeyboardGuide(this.layers.HUD);
    root.addEventListener('mmc:action', e => this.action((e as CustomEvent<{action:string}>).detail.action));
    if(import.meta.env.DEV&&devFlag('devSkip'))root.addEventListener('mmc:action',e=>{if((e as CustomEvent<{action:string}>).detail.action==='dev-skip-city'&&this.session?.tutorialComplete)this.state.developmentSkip?.();});
    root.addEventListener('mmc:choose', e => {
      const { group, value } = (e as CustomEvent).detail;
      if (group === 'classify' && (value === 'food' || value === 'non-food')) this.classifyChoice(value);
    });
    this.layers.HUD.querySelector('.mmc-encounter__actions')!.addEventListener('click', e => {
      const id=(e.target as Element).closest<HTMLElement>('[data-encounter]')?.dataset.encounter; if(id&&this.state.snapshot.gameplayEnabled)this.onEncounterAction?.(id);
    });
    root.querySelector('#mmc-session')!.addEventListener('submit', e => { e.preventDefault(); void this.continueSession(); });
    for(const id of ['#mmc-first-name','#mmc-last-name'])root.querySelector(id)!.addEventListener('input',e=>{
      const input=e.target as HTMLInputElement;
      if(input.id==='mmc-first-name')this.sessionDraft.firstName=input.value;else this.sessionDraft.lastName=input.value;
      this.sessionDraft.displayName=fullName(this.sessionDraft.firstName,this.sessionDraft.lastName);
      if(input.getAttribute('aria-invalid')==='true'&&!namePartProblem(input.value,input.id==='mmc-first-name'?'first':'last')){input.setAttribute('aria-invalid','false');this.root.querySelector('#mmc-validation')!.textContent='';}
      this.lookupVersion++;this.matches=[];this.renderMenuMatches();
      clearTimeout(this.lookupTimer);this.lookupTimer=window.setTimeout(()=>void this.lookupReturning(),250);
    });
    window.addEventListener('keydown', e => this.keydown(e), true);
    // the same handler pair drives the on-screen keyboard guide and releases the one-press-one-step latch
    window.addEventListener('keyup', e => { this.keyGuide.release(e.code); this.keyLatch.delete(e.code); }, true);
    window.addEventListener('blur', () => { this.keyGuide.releaseAll(); this.keyLatch.clear(); });
    window.addEventListener('blur', () => { if (this.state.snapshot.gameplayEnabled) this.state.open('PAUSED'); });
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.state.snapshot.gameplayEnabled) this.state.open('PAUSED'); });
    document.addEventListener('fullscreenchange', () => { this.preferences.fullscreen=!!document.fullscreenElement; this.settings.set({fullscreen:this.preferences.fullscreen},{apply:true}); });
    this.state.subscribe(s => {this.render(s);this.research.transition(s.current,!document.hidden&&['TUTORIAL','TRAINING','TRAINING_COMPLETE','MAIN_GAME','EXPLORATION','RESULTS'].includes(s.current),document.hidden?'background':'screen_change');});
    document.addEventListener('visibilitychange',()=>{const s=this.state.snapshot;this.research.transition(s.current,!document.hidden&&['TUTORIAL','TRAINING','TRAINING_COMPLETE','MAIN_GAME','EXPLORATION','RESULTS'].includes(s.current),document.hidden?'background':'foreground');if(document.hidden)this.research.flush();});
    window.addEventListener('pagehide',()=>{this.research.transition(this.state.snapshot.current,false,'pagehide');this.research.flush();});
    if(!this.collectNicknames){
      this.sessionDraft.displayName='Anonymous Explorer';for(const input of this.root.querySelectorAll<HTMLInputElement>('#mmc-name-fields input'))input.required=false;this.root.querySelector<HTMLElement>('#mmc-name-fields')!.hidden=true;
      this.root.querySelector('#mmc-local-note')!.textContent='Nickname collection is disabled. Adventures use random session IDs on this browser.';void this.lookupReturning();
    }
    this.applyPreferences();
  }
  cityReady(): void { this.ready=true; this.applyPreferences(); this.getGame().setGameplayEnabled(this.state.snapshot.gameplayEnabled); }
  private render(s: StateSnapshot): void {
    this.getGame().setGameplayEnabled(this.ready && !this.busy && s.gameplayEnabled);
    const active = s.current;
    const added = s.overlays.length > (this.previous?.overlays.length ?? 0);
    const removed = s.overlays.length < (this.previous?.overlays.length ?? 0);
    if(added) this.focusStack.push(document.activeElement instanceof HTMLElement ? document.activeElement : null);
    for (const [name, el] of Object.entries(this.layers)) {
      const visible = name === 'HUD' ? s.gameplayEnabled : name === s.screen || s.overlays.includes(name as never);
      el.hidden = !visible; el.inert = visible && name !== active && name !== 'HUD';
      if(name !== 'HUD') el.style.zIndex=String(s.overlays.includes(name as never)?50+s.overlays.indexOf(name as never):40);
      if(name==='HUD') el.inert=!!s.overlays.length;
    }
    this.minimap.setVisible(s.gameplayEnabled);
    this.fullMap.setVisible(active==='MAP');
    this.root.dataset.state=active;
    if(active==='MAIN_MENU'&&this.previous&&this.previous.screen!=='MAIN_MENU'){
      this.lookupVersion++;this.matches=[];this.renderMenuMatches();void this.lookupReturning();
    }
    if (s.current === 'SETTINGS' && this.previous?.current !== 'SETTINGS') this.settings.open();
    const restored = removed ? this.focusStack.pop() : null;
    if (active !== this.previous?.current) {
      if (restored?.isConnected && !restored.closest('[hidden],[inert]')) restored.focus();
      else if (s.gameplayEnabled) { (document.activeElement as HTMLElement | null)?.blur(); this.getGame().renderer.domElement.focus(); }
      else { const layer=this.layers[active]; const focus=layer?.querySelector<HTMLElement>('input,button:not(:disabled)'); (focus ?? layer)?.focus({preventScroll:true}); if(layer)layer.scrollTop=0; }
    }
    this.keyGuide.setVisible(this.preferences.hints);
    this.updateHud(this.hudData);
    this.arcade.onCompleteShown(active==='TRAINING_COMPLETE');
    this.previous=s;
  }
  private action(action: string): void {
    if(this.busy) return;
    if(this.session)this.research.record(this.session.id,'ui_action',{metadata:{action}});
    switch(action) {
      case 'play': void this.continueSession(); break;
      case 'leaderboard': this.arcade.setMenuLeaderboard(this.leaderboardSource?.()??[]); this.onLeaderboardOpened?.(); this.state.navigate('LEADERBOARD'); break;
      case 'play-again': this.onPlayAgain?.(); break;
      case 'continue-adventure': {const recovery=this.root.querySelector<HTMLDetailsElement>('#mmc-resume')!;const selected=this.matches.find(s=>s.id===this.root.querySelector<HTMLSelectElement>('#mmc-resume-session')?.value);if(recovery.open&&selected&&!this.sessionBusy){this.sessionBusy=true;void this.begin(selected).finally(()=>this.sessionBusy=false);}break;}
      case 'new-adventure': if(!this.sessionBusy&&this.state.snapshot.current==='MAIN_MENU'&&this.matches.length){this.sessionBusy=true;void this.newSession().finally(()=>this.sessionBusy=false);} break;
      case 'return-training': void this.returnToTraining(); break;
      case 'begin-main-game': if(this.session?.trainingComplete)void this.advance('MAIN_GAME').catch(()=>this.notify('Progress could not be saved. Please try again.','warning')); break;
      case 'back-menu': case 'exit': this.research.end(); this.session=null; this.state.navigate('MAIN_MENU'); break;
      case 'dashboard': this.state.navigate('STUDENT_DASHBOARD'); break;
      case 'settings': this.state.open('SETTINGS'); break;
      case 'pause': this.state.open('PAUSED'); break;
      case 'resume': this.state.close(); break;
      case 'how-to-play': this.tutorial.reset();this.state.open('TUTORIAL'); break;
      case 'restart': this.getGame().restartPreview(); this.state.close(); this.notify('City preview returned to its starting position.'); break;
      case 'dialogue-continue': { const callback=this.dialogue?.onContinue; this.dialogue=null; this.state.close(); callback?.(); break; }
    }
  }
  /** The student's Food / Not Food choice in the Training Lab (buttons, 1 / 2, F / N). */
  private classifyChoice(value:'food'|'non-food'):void{
    if(this.state.snapshot.current!=='TRAINING'||!this.training?.item)return;
    const event: ClassificationEvent = { itemId: this.training.item.id, choice: value };
    this.onClassification?.(event); for (const listener of this.classificationListeners) listener(event);
  }
  private renderMenuMatches():void{
    const found=this.matches.length>0;
    const recovery=this.root.querySelector<HTMLDetailsElement>('#mmc-resume')!;
    recovery.hidden=!found;recovery.open=false;
    this.root.querySelector<HTMLElement>('#mmc-play')!.hidden=false;
    this.root.querySelector<HTMLElement>('[data-action="new-adventure"]')!.hidden=true;
    this.root.querySelector<HTMLElement>('#mmc-continue-wrap')!.hidden=!found;
    const resume=this.root.querySelector<HTMLButtonElement>('[data-action="continue-adventure"]')!;
    resume.disabled=true;
    let selector=this.root.querySelector<HTMLSelectElement>('#mmc-resume-session');
    if(!selector){selector=document.createElement('select');selector.id='mmc-resume-session';selector.style.cssText='width:100%;max-width:100%;min-width:0;box-sizing:border-box';selector.setAttribute('aria-label','Saved adventure to recover');this.root.querySelector('#mmc-continue-wrap')!.prepend(selector);selector.addEventListener('change',()=>{resume.disabled=!this.matches.some(s=>s.id===selector!.value);});}
    selector.hidden=false;selector.replaceChildren(new Option('Choose the exact session with your researcher',''));
    for(const s of this.matches)selector.append(new Option(`${new Date(s.lastSavedAt).toLocaleString()} · ${s.checkpoint} · ${s.id}`,s.id));
    this.root.querySelector('#mmc-resume-message')!.textContent='Play always starts a new adventure. Only recover a saved adventure with your researcher, after checking its full session ID.';

  }
  private async lookupReturning():Promise<void>{
    const version=this.lookupVersion,name=this.sessionDraft.displayName.trim();
    if(!name||this.sessionBusy||this.state.snapshot.current!=='MAIN_MENU')return;
    if(this.collectNicknames&&(namePartProblem(this.sessionDraft.firstName,'first')||namePartProblem(this.sessionDraft.lastName,'last')))return;
    try{
      const matches=await this.findReturning(name);
      if(version===this.lookupVersion&&this.state.snapshot.current==='MAIN_MENU'&&!this.sessionBusy){this.matches=(this.collectNicknames?matches:matches.filter(s=>s.identityCollected===false).sort((a,b)=>b.lastSavedAt.localeCompare(a.lastSavedAt)).slice(0,1)).filter(s=>s.checkpoint!=='RESULTS');this.renderMenuMatches();}
    }catch{/* Submission displays storage failures; typing never replaces saved data. */}
  }
  /** Returning-student lookup: first + last name (older single-name saves match by nickname = full or first name). */
  private findReturning(name:string):Promise<SessionContext[]>{
    const r=this.repository as SessionRepository;
    return this.collectNicknames&&r.findByPerson?r.findByPerson(this.sessionDraft.firstName,this.sessionDraft.lastName):r.findByName(name);
  }
  private async continueSession():Promise<void>{
    if(this.sessionBusy||this.state.snapshot.current!=='MAIN_MENU')return;
    const validation=this.root.querySelector('#mmc-validation')!;
    let name='Anonymous Explorer';
    if(this.collectNicknames){
      const first=this.root.querySelector<HTMLInputElement>('#mmc-first-name')!,last=this.root.querySelector<HTMLInputElement>('#mmc-last-name')!;
      const problems=[namePartProblem(first.value,'first'),namePartProblem(last.value,'last')];
      first.setAttribute('aria-invalid',String(!!problems[0]));last.setAttribute('aria-invalid',String(!!problems[1]));
      validation.textContent=problems[0]&&problems[1]&&!cleanNamePart(first.value)&&!cleanNamePart(last.value)?'Please enter your first name and last name.':problems.filter(Boolean).join(' ');
      if(problems[0]||problems[1]){(problems[0]?first:last).focus();return;}
      this.sessionDraft.firstName=cleanNamePart(first.value);this.sessionDraft.lastName=cleanNamePart(last.value);
      name=fullName(first.value,last.value);
    } else validation.textContent='';
    this.sessionDraft.displayName=name;
    this.lookupVersion++;clearTimeout(this.lookupTimer);
    this.sessionBusy=true;
    try{
      await this.newSession();
    }catch{validation.textContent='Progress could not be read or saved on this browser. Check browser storage and try again. Existing progress has not been replaced.';}
    finally{this.sessionBusy=false;}
  }
  private async newSession():Promise<void>{
    const name=this.sessionDraft.displayName.trim();if(!name||name.length>2*NAME_PART_MAX+1)return;
    const eligibleId=await this.normalResearch.prepareNew();
    const names=this.collectNicknames?{firstName:cleanNamePart(this.sessionDraft.firstName),lastName:cleanNamePart(this.sessionDraft.lastName)}:{};
    const enteredIdentity=this.collectNicknames?{firstName:this.root.querySelector<HTMLInputElement>('#mmc-first-name')!.value,lastName:this.root.querySelector<HTMLInputElement>('#mmc-last-name')!.value}:undefined;
    const session:SessionContext={id:eligibleId??this.researchSync.newSessionId()??crypto.randomUUID(),displayName:name,...names,...(enteredIdentity?{enteredIdentity}:{}),identityCollected:this.collectNicknames,checkpoint:'TUTORIAL',tutorialComplete:false,trainingComplete:false,lastSavedAt:new Date().toISOString()};
    try{await this.repository.save(session);await this.begin(session,true);}catch{this.notify('Your progress could not be saved. Check browser storage and try again.','warning');}
  }
  private async begin(session:SessionContext,isNew=false):Promise<void>{
    this.researchSync.begin(session.id,isNew);
    this.research.begin(session.id,isNew);
    this.session={...session};this.state.setProgress(session.tutorialComplete,session.trainingComplete);this.tutorial.reset();
    this.layers.TRAINING_COMPLETE.querySelector<HTMLButtonElement>('button')!.disabled=!session.trainingComplete;
    // Saves from the short-lived build that let any player skip training sit at EXPLORATION without finished
    // training. Training now exists, so those adventures resume in the Training Lab (nothing else changes).
    const checkpoint=session.checkpoint==='EXPLORATION'&&!session.trainingComplete?'TRAINING':session.checkpoint;
    this.state.resume(checkpoint);
  }
  private async advance(checkpoint:Checkpoint):Promise<void>{
    if(!this.session)return;
    const next={...this.session,checkpoint,lastSavedAt:new Date().toISOString()};
    await this.repository.save(next);this.session=next;this.state.setProgress(next.tutorialComplete,next.trainingComplete);this.state.navigate(checkpoint);
  }
  private async finishTutorial():Promise<void>{
    if(this.state.snapshot.current!=='TUTORIAL')return;
    if(this.state.snapshot.overlays.length){this.state.close();return;}
    if(!this.session||this.sessionBusy)return;
    this.sessionBusy=true;const prior=this.session;
    this.session={...prior,tutorialComplete:true};
    try{await this.advance('TRAINING');}catch{this.session=prior;this.notify('Progress could not be saved. Please try Finish again.','warning');}finally{this.sessionBusy=false;}
  }
  setMapMarkers(markers:readonly MapMarker[]):void{this.minimap.setMarkers(markers);this.fullMap.setMarkers(markers);}
  private keydown(e: KeyboardEvent): void {
    const s=this.state.snapshot;
    if(!e.repeat)this.keyGuide.press(e.code);
    if(e.code==='KeyM'&&!e.repeat&&!this.busy&&!(e.target instanceof Element&&e.target.closest('input,textarea,select,[contenteditable]'))&&(s.gameplayEnabled||s.current==='MAP')){
      e.preventDefault();e.stopImmediatePropagation();if(s.current==='MAP')this.state.close();else this.state.open('MAP');return;
    }
    if(e.key==='Escape') {
      e.preventDefault(); e.stopImmediatePropagation();
      if(this.busy) return;
      if(s.current==='SETTINGS') this.settings.close();
      else if(s.current==='DIALOGUE') this.action('dialogue-continue');
      else if(s.overlays.length) this.state.close();
      else if(s.gameplayEnabled || s.screen==='TRAINING') this.state.open('PAUSED');
      else if(s.screen==='TUTORIAL') this.state.navigate('MAIN_MENU');
      else if(s.screen!=='MAIN_MENU') this.state.navigate('MAIN_MENU');
      return;
    }
    // a focused button inside the explanation panel (See the clues / Back / Continue / See why) keeps Enter and Space for itself
    const panelButton=e.target instanceof Element&&!!e.target.closest('.mmc-knn-panel button')&&(e.code==='Enter'||e.code==='Space'||e.code==='NumpadEnter');
    if (s.gameplayEnabled && this.encounterPrompt && e.repeat && !panelButton && this.encounterPrompt.actions.some(a=>a.key===e.code||(a.key==='Space'&&e.code==='Enter'))) { e.preventDefault(); e.stopImmediatePropagation(); return; }   // held keys never repeat an action
    if (s.gameplayEnabled && this.encounterPrompt && !e.repeat && !panelButton && !(e.target instanceof Element && e.target.closest('input,textarea,select,[contenteditable]'))) {
      const action=this.encounterPrompt.actions.find(a=>a.key&&(a.key===e.code||(a.key==='Space'&&e.code==='Enter')));
      if(action){
        e.preventDefault();e.stopImmediatePropagation();
        // one press = one step: the key must be released before it can trigger the next action; locked actions do nothing
        if(action.disabled||this.keyLatch.has(e.code))return;
        this.keyLatch.add(e.code);this.onEncounterAction?.(action.id);return;
      }
    }
    if (s.current==='TRAINING' && this.training?.item && ['Digit1','Digit2','KeyF','KeyN'].includes(e.code) && !e.repeat && !(e.target instanceof Element && e.target.closest('input,textarea,select,[contenteditable]'))) {
      e.preventDefault(); this.layers.TRAINING.querySelector<HTMLButtonElement>(`[data-classify="${e.code==='Digit1'||e.code==='KeyF'?'food':'non-food'}"]:not(:disabled)`)?.click();
    }
    if(e.key==='Tab' && !s.gameplayEnabled) {
      const layer=this.layers[s.current];
      const items=Array.from(layer?.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),[tabindex="0"]') ?? []).filter(el=>el.getClientRects().length && !el.closest('[hidden],[inert]'));
      const first=items[0], last=items[items.length-1];
      if(e.shiftKey && (document.activeElement===first || !layer?.contains(document.activeElement))) { e.preventDefault(); last?.focus(); }
      else if(!e.shiftKey && (document.activeElement===last || !layer?.contains(document.activeElement))) { e.preventDefault(); first?.focus(); }
    }
  }
  private applyPreferences(): void {
    this.root.dataset.minimapSize=this.preferences.minimapSize;
    const s=this.preferences, game=this.getGame(); game.setFpsCap(s.fps==='max'?0:Number(s.fps)); game.showFpsCounter(s.showFps);
    gameAudio.setSettings({master:s.masterVolume/100,music:s.music/100,ambience:s.ambience/100,sfx:s.effects/100,muted:!s.sound});
    document.documentElement.setAttribute('data-mmc-reduce-motion',String(s.reduceMotion));
    this.root.style.setProperty('--mmc-text-scale',String(Number(s.textSize)/100));
    this.root.querySelectorAll('.mmc-hint').forEach(el=>(el as HTMLElement).hidden=!s.hints);
    this.keyGuide.setVisible(s.hints);
  }
  private async applySettings(s: SettingsState): Promise<void> {
    const qualityChanged=s.quality!==this.getGame().qualityLevel;
    this.preferences={...s}; savePreferences(s); this.applyPreferences();
    try {
      if(s.fullscreen && !document.fullscreenElement) await document.documentElement.requestFullscreen();
      else if(!s.fullscreen && document.fullscreenElement) await document.exitFullscreen();
    } catch { this.notify('Fullscreen is unavailable in this browser.', 'warning'); this.preferences.fullscreen=!!document.fullscreenElement; this.settings.set({fullscreen:this.preferences.fullscreen},{apply:true}); }
    if(qualityChanged) {
      this.busy=true; this.getGame().setGameplayEnabled(false); this.root.inert=true;
      try { await this.changeQuality(s.quality); this.applyPreferences(); this.notify('Graphics quality applied.'); }
      catch(error) { console.error(error); this.notify('Graphics quality could not load. Reload to retry.', 'danger'); }
      finally { this.busy=false; this.root.inert=false; this.getGame().setGameplayEnabled(this.ready && this.state.snapshot.gameplayEnabled); }
    }
  }
  notify(message: string, tone: 'info'|'success'|'warning'|'danger' = 'info'): void { toast(message,{tone,container:this.root.querySelector<HTMLElement>('.mmc-toast-stack')!}); }
  showDialogue(data: DialogueData): void { this.dialogue=data; const el=this.layers.DIALOGUE; el.querySelector('.mmc-nameplate')!.textContent=data.speaker; el.querySelector('.mmc-dialogue__text')!.textContent=data.text; this.state.open('DIALOGUE'); }
  showHint(message: string): void { if(this.preferences.hints) this.notify(message); }
  showFeedback(data: FeedbackEvent): void {
    const el=this.root.querySelector<HTMLElement>('#mmc-feedback')!; const pill=el.querySelector<HTMLElement>('.mmc-feedback')!;
    pill.className=`mmc-feedback mmc-feedback--${data.correct?'correct':'incorrect'}`; pill.textContent=data.message; el.hidden=false;
    clearTimeout(this.feedbackTimer); this.feedbackTimer=window.setTimeout(()=>el.hidden=true,3500);
    this.notify(data.message,data.correct?'success':'warning');
  }
  setTraining(data: TrainingView): void {
    this.training=data; this.arcade.setTraining(data); this.setTrainingLoading(!!data.loading);
  }
  /** Element the 3D item preview renders into (Training Lab item card). */
  get trainingStage(): HTMLElement { return this.layers.TRAINING.querySelector<HTMLElement>('[data-item-stage]')!; }
  addClassificationListener(listener:(event:ClassificationEvent)=>void):()=>void{this.classificationListeners.add(listener);return()=>this.classificationListeners.delete(listener);}
  setTrainingLoading(loading:boolean,message?:string):void{
    const box=this.layers.TRAINING.querySelector<HTMLElement>('.mmc-item-loading')!;
    box.hidden=!loading&&!message; box.lastChild!.textContent=loading?'Loading item…':(message ?? '');
    box.classList.toggle('is-message',!loading&&!!message);
  }
  /** Briefly confirm the student's own choice (it never says whether the choice was "right"). */
  /** Timed Training Lab: whole seconds left on the countdown (null hides it). */
  setTrainingTime(timeLeft:number|null):void{ this.arcade.setTrainingTime(timeLeft); }
  acknowledgeTrainingChoice(message:string,lock=true):void{ this.arcade.acknowledgeChoice(message,lock); }
  /** Show / hide the main-game encounter prompt (HUD). */
  setEncounterPrompt(view:EncounterPromptView|null):void{
    this.encounterPrompt=view; const box=this.layers.HUD.querySelector<HTMLElement>('.mmc-encounter')!;
    // hidden views keep their keyboard actions; the thought bubble / clue panel shows the visible controls
    box.hidden=!view||!!view.hidden; box.classList.toggle('mmc-encounter--practice',view?.variant==='practice');
    const space=view?.actions.find(a=>a.key==='Space'); const sl=spaceLabelFor(space); this.keyGuide.setSpace(sl.label,sl.state); this.keyGuide.setReplay(!!view?.actions.some(a=>a.key==='KeyR'));
    if(!view||view.hidden){if(box.contains(document.activeElement)&&this.state.snapshot.gameplayEnabled)this.getGame().renderer.domElement.focus();return;}
    box.querySelector('.mmc-encounter__name')!.textContent=view.itemName;
    {const tx=box.querySelector<HTMLElement>('.mmc-encounter__text')!; tx.textContent=view.text; tx.hidden=!view.text;}
    const actions=box.querySelector('.mmc-encounter__actions')!; actions.replaceChildren();
    for(const a of view.actions){
      const b=document.createElement('button'); b.type='button'; b.className=`mmc-btn mmc-btn--${a.tone ?? 'primary'} mmc-btn--sm`; b.dataset.encounter=a.id; if(a.disabled){b.disabled=true;b.setAttribute('aria-disabled','true');}
      const label=document.createElement('span'); label.textContent=a.label; b.append(label);
      if(a.key){const k=document.createElement('kbd'); k.className='mmc-kbd'; k.textContent=a.key==='Space'?'Space':a.key.replace(/^(Digit|Key)/,''); b.append(k);}
      actions.append(b);
    }
    requestAnimationFrame(()=>this.root.style.setProperty('--mmc-prompt-h',`${Math.round(box.offsetHeight)}px`));
    // keep the measurement current when the prompt re-wraps (window resize, rotation, a narrower panel): the tutorial
    // card is positioned from it and would otherwise overlap a taller panel
    if(!this.promptObserver&&typeof ResizeObserver==='function'){this.promptObserver=new ResizeObserver(()=>{if(box.offsetHeight)this.root.style.setProperty('--mmc-prompt-h',`${Math.round(box.offsetHeight)}px`);});this.promptObserver.observe(box);}
  }
  private promptObserver:ResizeObserver|null=null;
  setTrainingCompletion(data: TrainingCompletion): void { this.completion=data; this.arcade.setCompletion(data); }
  async showTrainingCompletion():Promise<void>{
    if(!this.completion?.completed||!Number.isInteger(this.completion.exampleCount)||this.completion.exampleCount<1||!this.session?.tutorialComplete||this.state.snapshot.screen!=='TRAINING')throw new Error('Real completion data in the training stage is required.');
    const prior=this.session;this.session={...prior,trainingComplete:true};
    try{await this.advance('TRAINING_COMPLETE');}catch(error){this.session=prior;throw error;}
  }
  /** HUD layer that hosts the KNN thought bubble (above the city, below overlays such as Pause). */
  get bubbleHost(): HTMLElement { return this.layers.HUD; }
  get predictionStage(): HTMLElement {
    let el=this.layers.HUD.querySelector<HTMLElement>('.mmc-knn-panel');
    if(!el){el=document.createElement('section');el.className='mmc-knn-panel';el.hidden=true;el.setAttribute('aria-label','Munch prediction explanation');this.layers.HUD.append(el);}
    return el;
  }
  /** Start the next challenge round (RESULTS → MAIN_GAME) for the current, already trained session. */
  async playAgain():Promise<void>{ if(this.session&&this.state.snapshot.screen==='RESULTS') await this.advance('MAIN_GAME'); }
  /** Timer + score HUD (null hides it): the package's arcade HUD fed by the challenge controller. */
  setChallengeHud(view: ChallengeHudView | null): void { this.challengeHud=view; this.arcade.setHud(view,['MAIN_GAME','EXPLORATION'].includes(this.state.snapshot.screen)); }
  /** "CORRECT! +100" / "WRONG! −50" verdict after an encounter (icon + word + colour). */
  showPoints(points:number,correct:boolean):void{ this.arcade.showPoints(points,correct); }
  announce(message:string,visible=true):void{
    let live=this.root.querySelector<HTMLElement>('#mmc-timer-live'); if(!live){live=document.createElement('div');live.id='mmc-timer-live';live.className='mmc-sr-only';live.setAttribute('aria-live','assertive');this.root.append(live);}
    live.textContent=message; if(visible) this.notify(message,'warning');
  }
  async showGameResults(data:ResultsData):Promise<void>{this.setResults(data);if(this.state.snapshot.screen==='MAIN_GAME')await this.advance('RESULTS');}
  async returnToTraining():Promise<void>{
    if(!this.session)return;
    const prior=this.session;this.session={...prior,trainingComplete:false};
    try{await this.advance('TRAINING');}catch{this.session=prior;this.notify('Could not return to training. Please try again.','warning');}
  }
  setResults(data: ResultsData | null): void { this.arcade.setResults(data); }
  /** Global leaderboard updates (loading → ready/error) for the Results screen or the main-menu leaderboard. */
  setGlobalBoard(target: 'results' | 'menu', view: GlobalBoardView): void { this.arcade.setGlobalBoard(target, view); }
  /** Set by the item integration: called when the main-menu leaderboard opens (fetches the global board). */
  onLeaderboardOpened: (() => void) | null = null;
  updateHud(data: HudData): void {
    this.hudData={...data};
    if(data.objective!==undefined) this.root.querySelector('.mmc-objective__title')!.textContent=data.objective;
    if(data.instruction!==undefined) this.root.querySelector('.mmc-objective__text')!.textContent=data.instruction;
    this.setChallengeHud(this.challengeHud ?? null);
  }
}
