import type { Game } from '../core/Game';
import { StateManager, type StateSnapshot } from './StateManager';
import { createTemplates } from './templates';
import { createSettings, initUI, toast, setProgress, setRing, setStars, setItemImage, type SettingsState, type SettingsController } from './mmc-ui';
import { defaults, loadPreferences, savePreferences } from './preferences';
import { setAudioVolume } from '../world/effects/CarAlarm';
import type { SessionContext, TrainingView, ClassificationEvent, FeedbackEvent, TrainingCompletion, ResultsData, HudData, DialogueData, EncounterPromptView } from './contracts';
import { LocalSessionRepository, type SessionRepository, type Checkpoint } from './SessionRepository';
import { TutorialController } from './TutorialController';
import { FullMap } from './FullMap';
import { Minimap, type MapMarker } from './Minimap';
import { devFlag } from '../core/devFlags';
export class Application {
  readonly state = new StateManager();
  readonly sessionDraft = { displayName: '' };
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
  private encounterPrompt: EncounterPromptView | null = null;
  private ackTimer = 0;
  constructor(private root: HTMLElement, private getGame: () => Game, private changeQuality: (quality: SettingsState['quality']) => Promise<void>, private repository:SessionRepository=new LocalSessionRepository()) {
    this.layers = createTemplates(root);
    const settingsEl = this.layers.SETTINGS.querySelector<HTMLElement>('[data-mmc="settings"]')!;
    this.settings = createSettings(settingsEl, { defaults: defaults(), initial: this.preferences, onApply: s => void this.applySettings(s), onClose: () => { if(this.state.snapshot.current === 'SETTINGS') this.state.close(); } });
    this.tutorial=new TutorialController(this.layers.TUTORIAL,()=>void this.finishTutorial());
    this.fullMap=new FullMap(getGame,()=>this.state.close());this.layers.MAP=this.fullMap.element;root.append(this.fullMap.element);
    this.minimap=new Minimap(getGame,()=>{if(this.state.snapshot.gameplayEnabled)this.state.open('MAP');});this.layers.HUD.append(this.minimap.element);
    initUI(root);
    root.addEventListener('mmc:action', e => this.action((e as CustomEvent<{action:string}>).detail.action));
    if(import.meta.env.DEV&&devFlag('devSkip'))root.addEventListener('mmc:action',e=>{if((e as CustomEvent<{action:string}>).detail.action==='dev-skip-city'&&this.session?.tutorialComplete)this.state.developmentSkip?.();});
    root.addEventListener('mmc:choose', e => {
      const { group, value } = (e as CustomEvent).detail;
      if (group === 'classify' && this.state.snapshot.current === 'TRAINING' && this.training?.item && (value === 'food' || value === 'non-food')) {
        const event: ClassificationEvent = { itemId: this.training.item.id, choice: value };
        this.onClassification?.(event); for (const listener of this.classificationListeners) listener(event);
      }
    });
    this.layers.HUD.querySelector('.mmc-encounter__actions')!.addEventListener('click', e => {
      const id=(e.target as Element).closest<HTMLElement>('[data-encounter]')?.dataset.encounter; if(id&&this.state.snapshot.gameplayEnabled)this.onEncounterAction?.(id);
    });
    root.querySelector('#mmc-session')!.addEventListener('submit', e => { e.preventDefault(); void this.continueSession(); });
    root.querySelector('#mmc-name')!.addEventListener('input',e=>{
      this.sessionDraft.displayName=(e.target as HTMLInputElement).value;
      this.lookupVersion++;this.matches=[];this.renderMenuMatches();
      clearTimeout(this.lookupTimer);this.lookupTimer=window.setTimeout(()=>void this.lookupReturning(),250);
    });
    window.addEventListener('keydown', e => this.keydown(e), true);
    window.addEventListener('blur', () => { if (this.state.snapshot.gameplayEnabled) this.state.open('PAUSED'); });
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.state.snapshot.gameplayEnabled) this.state.open('PAUSED'); });
    document.addEventListener('fullscreenchange', () => { this.preferences.fullscreen=!!document.fullscreenElement; this.settings.set({fullscreen:this.preferences.fullscreen},{apply:true}); });
    this.state.subscribe(s => this.render(s));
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
    this.layers.HUD.querySelector('.mmc-hud__bl > .mmc-keyhint')!.toggleAttribute('hidden',!this.preferences.hints);
    this.updateHud(this.hudData);
    this.previous=s;
  }
  private action(action: string): void {
    if(this.busy) return;
    switch(action) {
      case 'play': void this.continueSession(); break;
      case 'leaderboard': this.state.navigate('LEADERBOARD'); break;
      case 'continue-adventure': if(this.matches.length===1)void this.begin(this.matches[0]); break;
      case 'new-adventure': if(!this.sessionBusy&&this.state.snapshot.current==='MAIN_MENU'&&this.matches.length){this.sessionBusy=true;void this.newSession().finally(()=>this.sessionBusy=false);} break;
      case 'return-training': void this.returnToTraining(); break;
      case 'begin-main-game': if(this.session?.trainingComplete)void this.advance('MAIN_GAME').catch(()=>this.notify('Progress could not be saved. Please try again.','warning')); break;
      case 'back-menu': case 'exit': this.session=null; this.state.navigate('MAIN_MENU'); break;
      case 'dashboard': this.state.navigate('STUDENT_DASHBOARD'); break;
      case 'settings': this.state.open('SETTINGS'); break;
      case 'pause': this.state.open('PAUSED'); break;
      case 'resume': this.state.close(); break;
      case 'how-to-play': this.tutorial.reset();this.state.open('TUTORIAL'); break;
      case 'restart': this.getGame().restartPreview(); this.state.close(); this.notify('City preview returned to its starting position.'); break;
      case 'dialogue-continue': { const callback=this.dialogue?.onContinue; this.dialogue=null; this.state.close(); callback?.(); break; }
    }
  }
  private renderMenuMatches():void{
    const found=this.matches.length>0;
    this.root.querySelector<HTMLElement>('#mmc-resume')!.hidden=!found;
    this.root.querySelector<HTMLElement>('#mmc-play')!.hidden=found;
    this.root.querySelector<HTMLElement>('#mmc-continue-wrap')!.hidden=this.matches.length!==1;
    this.root.querySelector('#mmc-resume-message')!.textContent=this.matches.length===1?'Welcome back!':"There’s more than one adventure with this name. Try a different nickname, or start a new adventure. Your other adventures will stay safe.";
  }
  private async lookupReturning():Promise<void>{
    const version=this.lookupVersion,name=this.sessionDraft.displayName.trim();
    if(!name||this.sessionBusy||this.state.snapshot.current!=='MAIN_MENU')return;
    try{
      const matches=await this.repository.findByName(name);
      if(version===this.lookupVersion&&this.state.snapshot.current==='MAIN_MENU'&&!this.sessionBusy){this.matches=matches;this.renderMenuMatches();}
    }catch{/* Submission displays storage failures; typing never replaces saved data. */}
  }
  private async continueSession():Promise<void>{
    if(this.sessionBusy||this.state.snapshot.current!=='MAIN_MENU')return;
    const name=this.sessionDraft.displayName.trim().normalize('NFC');
    const valid=name.length>0&&name.length<=32&&!/[\u0000-\u001f\u007f]/.test(name);
    const validation=this.root.querySelector('#mmc-validation')!;
    validation.textContent=valid?'':'Please enter a nickname, up to 32 characters.';
    this.root.querySelector('#mmc-name')!.setAttribute('aria-invalid',String(!valid));
    if(!valid)return;
    this.sessionDraft.displayName=name;(this.root.querySelector('#mmc-name') as HTMLInputElement).value=name;
    this.lookupVersion++;clearTimeout(this.lookupTimer);
    this.sessionBusy=true;
    try{
      this.matches=await this.repository.findByName(name);
      if(!this.matches.length)await this.newSession();
      else{
        this.renderMenuMatches();
        this.root.querySelector<HTMLButtonElement>('[data-action="continue-adventure"]')?.focus();
      }
    }catch{validation.textContent='Progress could not be read or saved on this browser. Check browser storage and try again. Existing progress has not been replaced.';}
    finally{this.sessionBusy=false;}
  }
  private async newSession():Promise<void>{
    const name=this.sessionDraft.displayName.trim();if(!name||name.length>32)return;
    const session:SessionContext={id:crypto.randomUUID(),displayName:name,checkpoint:'TUTORIAL',tutorialComplete:false,trainingComplete:false,lastSavedAt:new Date().toISOString()};
    try{await this.repository.save(session);await this.begin(session);}catch{this.notify('Your progress could not be saved. Check browser storage and try again.','warning');}
  }
  private async begin(session:SessionContext):Promise<void>{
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
    if (s.gameplayEnabled && this.encounterPrompt && !e.repeat && !(e.target instanceof Element && e.target.closest('input,textarea,select,[contenteditable]'))) {
      const action=this.encounterPrompt.actions.find(a=>a.key&&(a.key===e.code||(a.key==='Space'&&e.code==='Enter')));
      if(action){e.preventDefault();e.stopImmediatePropagation();this.onEncounterAction?.(action.id);return;}
    }
    if (s.current==='TRAINING' && this.training?.item && ['Digit1','Digit2'].includes(e.code) && !e.repeat && !(e.target instanceof Element && e.target.closest('input,textarea,select,[contenteditable]'))) {
      e.preventDefault(); this.layers.TRAINING.querySelector<HTMLButtonElement>(`[data-value="${e.code==='Digit1'?'food':'non-food'}"]`)?.click();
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
    setAudioVolume(s.sound?s.masterVolume*s.effects/10000:0);
    document.documentElement.setAttribute('data-mmc-reduce-motion',String(s.reduceMotion));
    this.root.style.setProperty('--mmc-text-scale',String(Number(s.textSize)/100));
    this.root.querySelectorAll('.mmc-hint').forEach(el=>(el as HTMLElement).hidden=!s.hints);
    this.layers.HUD.querySelector('.mmc-keyhint')!.toggleAttribute('hidden',!s.hints);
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
    this.training=data; const el=this.layers.TRAINING;
    el.querySelector('.mmc-prompt__text')!.textContent=data.instruction ?? (data.item ? 'Is this Food or Non-Food?' : 'Waiting for a training item.');
    const figure=el.querySelector<HTMLElement>('.mmc-item')!;
    setItemImage(figure,data.item?.imageUrl ?? null,data.item?.displayName ?? 'Item Image');
    figure.classList.toggle('has-stage',!!data.item&&!data.item.imageUrl);
    el.querySelector('.mmc-item-name')!.textContent=data.item?.displayName ?? '';
    const list=el.querySelector('.mmc-item-features__list')!; list.replaceChildren();
    for(const f of data.item?.features ?? []){
      const li=document.createElement('li'); li.className='mmc-feature-card'; li.dataset.feature=f.key;
      const icon=document.createElement('span'); icon.className='mmc-feature-card__icon'; icon.setAttribute('aria-hidden','true'); icon.textContent=f.icon ?? '•';
      const label=document.createElement('span'); label.className='mmc-feature-card__label'; label.textContent=f.label;
      const value=document.createElement('span'); value.className='mmc-feature-card__value'; value.textContent=f.value;
      li.append(icon,label,value); list.append(li);
    }
    el.querySelector<HTMLElement>('.mmc-item-features')!.hidden=!data.item?.features?.length;
    el.querySelectorAll<HTMLButtonElement>('.mmc-classify').forEach(b=>{b.disabled=!data.item;b.removeAttribute('aria-pressed');});
    this.setTrainingLoading(!!data.loading);
    const p=data.progress; el.querySelector('.mmc-counter__value')!.textContent=p?`${p.completed} / ${p.total}`:'No examples yet';
    const bars=el.querySelectorAll<HTMLElement>('.mmc-progress'); bars.forEach((bar,i)=>setProgress(bar,p?(i===0?p.completed:i===1?p.food:p.nonFood):0,Math.max(1,p?.total ?? 1)));
    const counters=el.querySelectorAll('.mmc-num'); counters.forEach((counter,i)=>counter.textContent=p?String(i===0?p.food:p.nonFood):'—');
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
  acknowledgeTrainingChoice(message:string):void{
    const el=this.layers.TRAINING; el.querySelectorAll<HTMLButtonElement>('.mmc-classify').forEach(b=>b.disabled=true);
    const hint=el.querySelector<HTMLElement>('.mmc-hint')!; hint.textContent=message; hint.classList.add('is-ack');
    clearTimeout(this.ackTimer); this.ackTimer=window.setTimeout(()=>{hint.classList.remove('is-ack');hint.textContent='Drag the item to turn it around. There are no trick questions — Munch learns from what you choose.';},1600);
  }
  /** Show / hide the main-game encounter prompt (HUD). */
  setEncounterPrompt(view:EncounterPromptView|null):void{
    this.encounterPrompt=view; const box=this.layers.HUD.querySelector<HTMLElement>('.mmc-encounter')!;
    box.hidden=!view; if(!view)return;
    box.querySelector('.mmc-encounter__name')!.textContent=view.itemName;
    box.querySelector('.mmc-encounter__text')!.textContent=view.text;
    const actions=box.querySelector('.mmc-encounter__actions')!; actions.replaceChildren();
    for(const a of view.actions){
      const b=document.createElement('button'); b.type='button'; b.className=`mmc-btn mmc-btn--${a.tone ?? 'primary'} mmc-btn--sm`; b.dataset.encounter=a.id;
      const label=document.createElement('span'); label.textContent=a.label; b.append(label);
      if(a.key){const k=document.createElement('kbd'); k.className='mmc-kbd'; k.textContent=a.key==='Space'?'Space':a.key.replace('Digit',''); b.append(k);}
      actions.append(b);
    }
  }
  setTrainingCompletion(data: TrainingCompletion): void {
    this.completion=data; this.layers.TRAINING_COMPLETE.querySelector('p')!.textContent=`Munch studied ${data.exampleCount} examples. ${data.completed?'Training is complete.':'Training is not complete yet.'}`;
    this.layers.TRAINING_COMPLETE.querySelector<HTMLButtonElement>('button')!.disabled=!data.completed;
    let retry=this.layers.TRAINING_COMPLETE.querySelector<HTMLButtonElement>('[data-action="return-training"]');
    if(!retry){retry=document.createElement('button');retry.type='button';retry.className='mmc-btn mmc-btn--primary';retry.dataset.action='return-training';retry.textContent='Return to Training Lab';this.layers.TRAINING_COMPLETE.querySelector('.mmc-panel')?.append(retry);}
    retry.hidden=data.completed;
  }
  async showTrainingCompletion():Promise<void>{
    if(!this.completion?.completed||!Number.isInteger(this.completion.exampleCount)||this.completion.exampleCount<1||!this.session?.tutorialComplete||this.state.snapshot.screen!=='TRAINING')throw new Error('Real completion data in the training stage is required.');
    const prior=this.session;this.session={...prior,trainingComplete:true};
    try{await this.advance('TRAINING_COMPLETE');}catch(error){this.session=prior;throw error;}
  }
  get predictionStage(): HTMLElement {
    let el=this.layers.HUD.querySelector<HTMLElement>('.mmc-knn-panel');
    if(!el){el=document.createElement('section');el.className='mmc-knn-panel';el.hidden=true;el.setAttribute('aria-label','Munch prediction explanation');this.layers.HUD.append(el);}
    return el;
  }
  get learningResultsStage(): HTMLElement {
    let el=this.layers.RESULTS.querySelector<HTMLElement>('.mmc-learning-results');
    if(!el){el=document.createElement('section');el.className='mmc-learning-results';this.layers.RESULTS.querySelector('.mmc-results__actions')!.before(el);}
    return el;
  }
  async showGameResults(data:ResultsData):Promise<void>{this.setResults(data);if(this.state.snapshot.screen==='MAIN_GAME')await this.advance('RESULTS');}
  async returnToTraining():Promise<void>{
    if(!this.session)return;
    const prior=this.session;this.session={...prior,trainingComplete:false};
    try{await this.advance('TRAINING');}catch{this.session=prior;this.notify('Could not return to training. Please try again.','warning');}
  }
  setResults(data: ResultsData | null): void {
    const el=this.layers.RESULTS; const title=el.querySelector('.mmc-celebrate__text')!;
    title.textContent=data?(data.completed?'Completed':'Results'):'No results yet'; title.setAttribute('data-text',title.textContent!);
    const stars=el.querySelector<HTMLElement>('.mmc-stars')!, ring=el.querySelector<HTMLElement>('.mmc-ring')!; stars.hidden=ring.hidden=!data;
    if(data) { setStars(stars,data.stars); setRing(ring,data.accuracy); }
    const values=data?[data.correctPredictions,data.incorrectPredictions,data.correctPredictions+data.incorrectPredictions]:['—','—','—']; el.querySelectorAll('.mmc-tally__num').forEach((n,i)=>n.textContent=String(values[i]));
    let score=el.querySelector<HTMLElement>('.mmc-results-score'); if(!score) { score=document.createElement('p'); score.className='mmc-body mmc-results-score'; el.append(score); } score.textContent=data?`Score: ${data.score}`:'';
    el.querySelector('.mmc-body.mmc-muted')!.textContent=data?'Results supplied by gameplay.':'Results will appear when real gameplay supplies them.';
  }
  updateHud(data: HudData): void {
    this.hudData={...data};
    if(data.objective!==undefined) this.root.querySelector('.mmc-objective__title')!.textContent=data.objective;
    if(data.instruction!==undefined) this.root.querySelector('.mmc-objective__text')!.textContent=data.instruction;
    for(const [id,value,label] of [['mmc-timer',data.remainingSeconds,'Time'],['mmc-score',data.score,'Score']] as const) {
      const el=this.root.querySelector<HTMLElement>(`#${id}`)!; el.hidden=value===undefined || this.state.snapshot.screen!=='MAIN_GAME'; if(value!==undefined) el.textContent=`${label}: ${value}`;
    }
  }
}
