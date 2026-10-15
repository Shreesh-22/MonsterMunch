import type { Game } from '../core/Game';
import { StateManager, type StateSnapshot } from './StateManager';
import { createTemplates } from './templates';
import { createSettings, initUI, toast, setProgress, setRing, setStars, setItemImage, type SettingsState, type SettingsController } from './mmc-ui';
import { defaults, loadPreferences, savePreferences } from './preferences';
import { setAudioVolume } from '../world/effects/CarAlarm';
import type { LocalSessionDraft, SessionContext, TrainingView, ClassificationEvent, FeedbackEvent, TrainingCompletion, ResultsData, HudData, DialogueData } from './contracts';
export class Application {
  readonly state = new StateManager();
  readonly sessionDraft: LocalSessionDraft = { displayName: '', sessionCode: '' };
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
  constructor(private root: HTMLElement, private getGame: () => Game, private changeQuality: (quality: SettingsState['quality']) => Promise<void>) {
    this.layers = createTemplates(root);
    const settingsEl = this.layers.SETTINGS.querySelector<HTMLElement>('[data-mmc="settings"]')!;
    this.settings = createSettings(settingsEl, { defaults: defaults(), initial: this.preferences, onApply: s => void this.applySettings(s), onClose: () => { if(this.state.snapshot.current === 'SETTINGS') this.state.close(); } });
    initUI(root);
    root.addEventListener('mmc:action', e => this.action((e as CustomEvent<{action:string}>).detail.action));
    root.addEventListener('mmc:choose', e => {
      const { group, value } = (e as CustomEvent).detail;
      if (group === 'classify' && this.state.snapshot.current === 'TRAINING' && this.training?.item && (value === 'food' || value === 'non-food')) this.onClassification?.({ itemId: this.training.item.id, choice: value });
    });
    root.querySelector('#mmc-session')!.addEventListener('submit', e => { e.preventDefault(); this.continueSession(); });
    root.querySelector('#mmc-name')!.addEventListener('input', e => { this.sessionDraft.displayName = (e.target as HTMLInputElement).value; });
    root.querySelector('#mmc-code')!.addEventListener('input', e => { this.sessionDraft.sessionCode = (e.target as HTMLInputElement).value; });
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
      const visible = name === 'HUD' ? ['EXPLORATION','MAIN_GAME'].includes(s.screen) : name === s.screen || s.overlays.includes(name as never);
      el.hidden = !visible; el.inert = visible && name !== active && name !== 'HUD';
      if(name !== 'HUD') el.style.zIndex=String(s.overlays.includes(name as never)?50+s.overlays.indexOf(name as never):40);
      if(name==='HUD') el.inert=!!s.overlays.length;
    }
    this.root.dataset.state=active;
    if (s.current === 'SETTINGS' && this.previous?.current !== 'SETTINGS') this.settings.open();
    const restored = removed ? this.focusStack.pop() : null;
    if (active !== this.previous?.current) {
      if (restored?.isConnected && !restored.closest('[hidden],[inert]')) restored.focus();
      else if (s.gameplayEnabled) { (document.activeElement as HTMLElement | null)?.blur(); this.getGame().renderer.domElement.focus(); }
      else { const layer=this.layers[active]; const focus=layer?.querySelector<HTMLElement>('input,button:not(:disabled)'); (focus ?? layer)?.focus(); }
    }
    this.layers.HUD.querySelector('.mmc-hud__bl > .mmc-keyhint')!.toggleAttribute('hidden',!this.preferences.hints);
    this.layers.HUD.querySelector<HTMLElement>('[data-action="training-preview"]')!.hidden=s.screen!=='EXPLORATION';
    this.updateHud(this.hudData);
    this.previous=s;
  }
  private action(action: string): void {
    if(this.busy) return;
    switch(action) {
      case 'play': this.state.navigate('SESSION_SETUP'); break;
      case 'back-menu': case 'exit': this.session=null; this.state.navigate('MAIN_MENU'); break;
      case 'dashboard': this.state.navigate('STUDENT_DASHBOARD'); break;
      case 'settings': this.state.open('SETTINGS'); break;
      case 'pause': this.state.open('PAUSED'); break;
      case 'resume': this.state.close(); break;
      case 'how-to-play': this.state.open('TUTORIAL'); break;
      case 'tutorial-dismiss': if(this.state.snapshot.overlays.length) this.state.close(); else this.state.navigate('SESSION_SETUP'); break;
      case 'tutorial-finish': if(this.state.snapshot.overlays.length) this.state.close(); else this.state.navigate('EXPLORATION'); break;
      case 'restart': this.getGame().restartPreview(); this.state.close(); this.notify('City preview returned to its starting position.'); break;
      case 'training-preview': this.state.navigate('TRAINING'); break;
      case 'explore': this.state.navigate('EXPLORATION'); break;
      case 'dialogue-continue': { const callback=this.dialogue?.onContinue; this.dialogue=null; this.state.close(); callback?.(); break; }
    }
  }
  private continueSession(): void {
    const name=this.sessionDraft.displayName.trim(), code=this.sessionDraft.sessionCode.trim();
    const valid = name.length>=2 && name.length<=32 && /^[a-zA-Z0-9-]{3,16}$/.test(code);
    this.root.querySelector('#mmc-validation')!.textContent=valid?'':'Use a sample display name (2–32 characters) and a local code (3–16 letters, numbers, or hyphens). Codes are not verified.';
    this.root.querySelector('#mmc-name')!.setAttribute('aria-invalid',String(name.length<2));
    this.root.querySelector('#mmc-code')!.setAttribute('aria-invalid',String(!/^[a-zA-Z0-9-]{3,16}$/.test(code)));
    if(!valid) return;
    this.session={ displayName:name, sessionCode:code, mode:'local-preview', verified:false }; this.state.navigate('TUTORIAL');
  }
  private keydown(e: KeyboardEvent): void {
    const s=this.state.snapshot;
    if(e.key==='Escape') {
      e.preventDefault(); e.stopImmediatePropagation();
      if(this.busy) return;
      if(s.current==='SETTINGS') this.settings.close();
      else if(s.current==='DIALOGUE') this.action('dialogue-continue');
      else if(s.overlays.length) this.state.close();
      else if(s.gameplayEnabled || s.screen==='TRAINING') this.state.open('PAUSED');
      else if(s.screen==='TUTORIAL') this.state.navigate('SESSION_SETUP');
      else if(s.screen!=='MAIN_MENU') this.state.navigate('MAIN_MENU');
      return;
    }
    if (s.current==='TRAINING' && this.training?.item && ['Digit1','Digit2'].includes(e.code) && !(e.target instanceof Element && e.target.closest('input,textarea,button'))) {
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
    setItemImage(el.querySelector<HTMLElement>('.mmc-item')!,data.item?.imageUrl ?? null,data.item?.displayName ?? 'Item Image');
    el.querySelectorAll<HTMLButtonElement>('.mmc-classify').forEach(b=>b.disabled=!data.item);
    const p=data.progress; el.querySelector('.mmc-counter__value')!.textContent=p?`${p.completed} / ${p.total}`:'No examples yet';
    const bars=el.querySelectorAll<HTMLElement>('.mmc-progress'); bars.forEach((bar,i)=>setProgress(bar,p?(i===0?p.completed:i===1?p.food:p.nonFood):0,Math.max(1,p?.total ?? 1)));
    const counters=el.querySelectorAll('.mmc-num'); counters.forEach((counter,i)=>counter.textContent=p?String(i===0?p.food:p.nonFood):'—');
  }
  setTrainingCompletion(data: TrainingCompletion): void {
    this.completion=data; this.layers.TRAINING_COMPLETE.querySelector('p')!.textContent=`Munch studied ${data.exampleCount} examples. ${data.completed?'Training is complete.':'Training is not complete yet.'}`;
    // Future gameplay owns the transition into MAIN_GAME; there is no automatic advance.
  }
  showTrainingCompletion(): void { if(!this.completion?.completed) throw new Error('Real completion data is required.'); this.state.navigate('TRAINING_COMPLETE'); }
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
